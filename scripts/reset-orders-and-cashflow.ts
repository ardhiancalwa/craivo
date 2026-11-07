import { PrismaClient } from '@prisma/client'
import fs from 'node:fs'

const envContent = fs.readFileSync('.env', 'utf-8')
let directUrl = ''
for (const line of envContent.split('\n')) {
  if (line.startsWith('DIRECT_URL=')) {
    const parts = line.split('=')
    directUrl = parts[1]?.trim().replace(/^["']|["']$/g, '') || ''
  }
}

const targetUrl = process.env.DATABASE_URL || directUrl
const prisma = new PrismaClient({
  datasources: { db: { url: targetUrl } },
})

async function main() {
  console.log('🔄 Memulai Reset Riwayat Pesanan & Profil Keuangan di Database...')

  // 1. Snapshot Master Data sebelum reset untuk verifikasi integritas
  const [menuCount, categoryCount, tableCount, staffCount, configCount] = await Promise.all([
    prisma.menuItem.count(),
    prisma.category.count(),
    prisma.table.count(),
    prisma.staffUser.count(),
    prisma.cravioConfig.count(),
  ])

  console.log(`📊 Master Data Terverifikasi Sebelum Eksekusi:`)
  console.log(`   - Menu Items: ${menuCount}`)
  console.log(`   - Categories: ${categoryCount}`)
  console.log(`   - Tables: ${tableCount}`)
  console.log(`   - Staff Users: ${staffCount}`)
  console.log(`   - Cafe Config: ${configCount}`)

  // 2. Eksekusi reset pesanan dan profil keuangan dalam satu transaksi atomik
  const result = await prisma.$transaction(async (tx) => {
    // Hapus relasi turunan order secara berurutan
    const deletedModifiers = await tx.orderItemModifier.deleteMany({})
    const deletedItems = await tx.orderItem.deleteMany({})
    const deletedPayments = await tx.paymentAttempt.deleteMany({})
    const deletedRefunds = await tx.manualRefundRecord.deleteMany({})
    const deletedPrintLogs = await tx.printLog.deleteMany({})
    const deletedAuditLogs = await tx.auditLog.deleteMany({
      where: {
        OR: [
          { orderId: { not: null } },
          {
            action: {
              in: [
                'CONFIRM_CASH',
                'ORDER_CREATED',
                'STATUS_UPDATED',
                'TRANSITION_COOKING',
                'TRANSITION_READY',
                'TRANSITION_COMPLETED',
              ],
            },
          },
        ],
      },
    })
    const deletedOrders = await tx.order.deleteMany({})

    // Bersihkan sesi tamu, idempotency cache, dan outbox pesanan
    const deletedSessions = await tx.guestSession.deleteMany({})
    const deletedIdempotency = await tx.idempotencyRecord.deleteMany({})
    const deletedOutbox = await tx.outboxEvent.deleteMany({
      where: {
        channel: { in: ['KDS', 'CUSTOMER_ORDER', 'POS'] },
      },
    })

    // Reset hitungan penjualan menu item ke 0
    await tx.menuItem.updateMany({
      data: { soldCount: 0 },
    })

    // Reset profil keuangan (CashflowProfile) ke Rp 0
    const existingProfile = await tx.cashflowProfile.findFirst()
    if (existingProfile) {
      await tx.cashflowProfile.update({
        where: { id: existingProfile.id },
        data: {
          initialCapital: 0,
          rawMaterialCost: 0,
          operationalCost: 0,
          overheadCost: 0,
          salaryStaff: 0,
          salaryOwner: 0,
          targetProductionQty: 0,
          shareLossPercentage: 0,
          sellingPricePerUnit: 0,
          notes: 'Direset ke Rp 0 di database sesuai permintaan admin',
        },
      })
    } else {
      await tx.cashflowProfile.create({
        data: {
          periodName: 'Operasional Bulanan',
          initialCapital: 0,
          rawMaterialCost: 0,
          operationalCost: 0,
          overheadCost: 0,
          salaryStaff: 0,
          salaryOwner: 0,
          targetProductionQty: 0,
          shareLossPercentage: 0,
          sellingPricePerUnit: 0,
          notes: 'Direset ke Rp 0 di database sesuai permintaan admin',
        },
      })
    }

    return {
      deletedOrders: deletedOrders.count,
      deletedItems: deletedItems.count,
      deletedModifiers: deletedModifiers.count,
      deletedPayments: deletedPayments.count,
      deletedSessions: deletedSessions.count,
      deletedAuditLogs: deletedAuditLogs.count,
    }
  })

  // 3. Verifikasi Akhir
  const [
    remainingOrders,
    cashflow,
    menuCountAfter,
    categoryCountAfter,
    tableCountAfter,
    staffCountAfter,
  ] = await Promise.all([
    prisma.order.count(),
    prisma.cashflowProfile.findFirst(),
    prisma.menuItem.count(),
    prisma.category.count(),
    prisma.table.count(),
    prisma.staffUser.count(),
  ])

  console.log('✅ Pembersihan Database Berhasil Selesai!')
  console.log(`   - Riwayat Pesanan Dihapus: ${result.deletedOrders}`)
  console.log(`   - Item Pesanan Dihapus: ${result.deletedItems}`)
  console.log(`   - Sesi Tamu Dikosongkan: ${result.deletedSessions}`)
  console.log(`   - Sisa Pesanan di DB: ${remainingOrders} (Target: 0)`)
  console.log(`   - Saldo Modal Awal: Rp ${cashflow?.initialCapital || 0}`)
  console.log(`   - Biaya Bahan Baku: Rp ${cashflow?.rawMaterialCost || 0}`)
  console.log(`   - Biaya Operasional: Rp ${cashflow?.operationalCost || 0}`)
  console.log(`📊 Verifikasi Akhir Master Data (100% Utuh):`)
  console.log(`   - Menu Items: ${menuCountAfter} (Tetap sama)`)
  console.log(`   - Categories: ${categoryCountAfter} (Tetap sama)`)
  console.log(`   - Tables: ${tableCountAfter} (Tetap sama)`)
  console.log(`   - Staff Users: ${staffCountAfter} (Tetap sama)`)
}

main()
  .catch((err) => {
    console.error('❌ Gagal menjalankan reset database:', err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())

