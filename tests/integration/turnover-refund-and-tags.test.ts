// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import prisma from '@/lib/server/db'
import { signStaffToken } from '@/lib/server/auth'
import { POST as createTagHandler } from '@/app/api/staff/admin/tags/route'
import { getTurnoverReport } from '@/lib/server/report-service'
import { getCashflowSummary } from '@/lib/server/cashflow-service'
import { getJakartaTodayString } from '@/lib/server/timezone-utils'

describe('Integration: Turnover Cancellation, Refund, & Quiz Tags Creation', () => {
  let adminToken: string
  let tableId: string
  const createdOrderIds: string[] = []
  const createdTagIds: string[] = []

  beforeAll(async () => {
    const table = await prisma.table.findFirstOrThrow({ where: { tableNumber: '01' } })
    tableId = table.id

    const admin = await prisma.staffUser.findFirstOrThrow({ where: { role: 'ADMIN', isActive: true } })
    adminToken = await signStaffToken({
      sub: admin.id,
      username: admin.username,
      displayName: admin.displayName,
      role: admin.role,
    })
  })

  afterAll(async () => {
    // Bersihkan order uji
    if (createdOrderIds.length > 0) {
      await prisma.manualRefundRecord.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {})
      await prisma.auditLog.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {})
      await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {})
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {})
    }

    // Bersihkan tag uji
    for (const tagId of createdTagIds) {
      await prisma.menuItemTag.deleteMany({ where: { tagId } }).catch(() => {})
      await prisma.quizOptionTag.deleteMany({ where: { tagId } }).catch(() => {})
      await prisma.auditLog.deleteMany({ where: { details: { contains: tagId } } }).catch(() => {})
      await prisma.tag.delete({ where: { id: tagId } }).catch(() => {})
    }
  })

  describe('1. Quiz Tag Creation API (POST /api/staff/admin/tags)', () => {
    it('menolak pembuatan tag jika nama kurang dari 2 karakter', async () => {
      const req = new Request('http://localhost:3000/api/staff/admin/tags', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: 'A', dimension: 'FLAVOR' }),
      })
      const res = await createTagHandler(req)
      expect(res.status).toBe(400)
    })

    it('berhasil membuat tag preferensi baru dengan auto-slug dan menyimpannya di DB', async () => {
      const tagName = `UjiRasa-${Date.now()}`
      const req = new Request('http://localhost:3000/api/staff/admin/tags', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: tagName, dimension: 'FLAVOR' }),
      })
      const res = await createTagHandler(req)
      expect(res.status).toBe(201)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.data.name).toBe(tagName)
      expect(data.data.dimension).toBe('FLAVOR')
      expect(data.data.slug).toContain('ujirasa')

      createdTagIds.push(data.data.id)

      // Verifikasi tersimpan di database Postgres
      const savedInDb = await prisma.tag.findUnique({ where: { id: data.data.id } })
      expect(savedInDb).not.toBeNull()
      expect(savedInDb?.name).toBe(tagName)
    })

    it('idempoten: mengembalikan tag yang sudah ada jika membuat dengan nama yang sama', async () => {
      const tagName = `UjiIdempoten-${Date.now()}`
      const firstReq = new Request('http://localhost:3000/api/staff/admin/tags', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: tagName, dimension: 'MOOD' }),
      })
      const firstRes = await createTagHandler(firstReq)
      expect(firstRes.status).toBe(201)
      const firstData = await firstRes.json()
      createdTagIds.push(firstData.data.id)

      // Coba buat ulang dengan nama yang sama persis
      const secondReq = new Request('http://localhost:3000/api/staff/admin/tags', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: tagName, dimension: 'MOOD' }),
      })
      const secondRes = await createTagHandler(secondReq)
      expect(secondRes.status).toBe(200)
      const secondData = await secondRes.json()
      expect(secondData.data.id).toBe(firstData.data.id)
    })
  })

  describe('2. Turnover & Cashflow Cancellation Sync', () => {
    it('memastikan pesanan batal (CANCELLED) otomatis memotong net turnover dan tidak dihitung di item terjual', async () => {
      const today = getJakartaTodayString()
      const now = new Date()

      // Ambil baseline omzet sebelum transaksi uji
      const baselineReport = await getTurnoverReport(today, today)
      const baselineGross = baselineReport.summary.grossReceipts
      const baselineNet = baselineReport.summary.netTurnover
      const baselinePaidCount = baselineReport.summary.totalPaidOrders

      // Buat Pesanan A: LUNAS & SELESAI (Rp45.000)
      const orderA = await prisma.order.create({
        data: {
          orderNumber: `TEST-PAID-${Date.now()}`,
          orderSecretTokenHash: 'hash-test-paid',
          tableId,
          subtotalAmount: 45000,
          totalAmount: 45000,
          paymentMethod: 'CASH',
          paymentStatus: 'PAID',
          paidAt: now,
          orderStatus: 'COMPLETED',
          items: {
            create: {
              nameSnapshot: 'Kopi Susu Gula Aren Uji',
              priceSnapshot: 45000,
              quantity: 1,
              subtotal: 45000,
            },
          },
        },
        select: {
          id: true,
        },
      })
      createdOrderIds.push(orderA.id)

      // Buat Pesanan B: LUNAS namun DIBATALKAN (CANCELLED) (Rp60.000)
      const orderB = await prisma.order.create({
        data: {
          orderNumber: `TEST-CANC-${Date.now()}`,
          orderSecretTokenHash: 'hash-test-canc',
          tableId,
          subtotalAmount: 60000,
          totalAmount: 60000,
          paymentMethod: 'CASH',
          paymentStatus: 'PAID',
          paidAt: now,
          orderStatus: 'CANCELLED',
          items: {
            create: {
              nameSnapshot: 'Cold Brew Peach Uji Batal',
              priceSnapshot: 60000,
              quantity: 2,
              subtotal: 60000,
            },
          },
        },
        select: {
          id: true,
        },
      })
      createdOrderIds.push(orderB.id)

      // Ambil laporan omzet setelah transaksi
      const updatedReport = await getTurnoverReport(today, today)

      // Gross bertambah Rp45.000 + Rp60.000 = Rp105.000
      expect(updatedReport.summary.grossReceipts).toBe(baselineGross + 105000)

      // Total refunds / cancellations bertambah Rp60.000 dari orderB yang dibatalkan
      expect(updatedReport.summary.totalRefunds).toBeGreaterThanOrEqual(60000)

      // Net Turnover HANYA bertambah Rp45.000 dari orderA (orderB batal Rp60.000 terpotong bersih!)
      expect(updatedReport.summary.netTurnover).toBe(baselineNet + 45000)

      // Total Paid Orders HANYA bertambah 1 (hanya orderA, bukan orderB)
      expect(updatedReport.summary.totalPaidOrders).toBe(baselinePaidCount + 1)

      // Item dari orderB yang batal TIDAK boleh masuk ke top selling items
      const cancelledItem = updatedReport.topSellingItems.find((i) => i.name === 'Cold Brew Peach Uji Batal')
      expect(cancelledItem).toBeUndefined()

      // Verifikasi Arus Kas
      const cashflow = await getCashflowSummary(today, today)
      expect(cashflow.realized.realizedRevenue).toBe(updatedReport.summary.netTurnover)
      expect(cashflow.metrics.totalCashInflow).toBe(cashflow.profile.initialCapital + updatedReport.summary.netTurnover)
    })
  })
})
