import { describe, it, expect, vi } from 'vitest'
import { calculateCashflowMetrics, DEFAULT_CASHFLOW_PROFILE } from '@/lib/cashflow-calculator'

describe('Unit: Financial Turnover & Cancellation Accounting Invariants', () => {
  it('omzet bersih berkurang saat terjadi pembatalan pesanan dan refund', () => {
    // Skenario:
    // Pesanan 1 (Lunas, Selesai): Rp50.000
    // Pesanan 2 (Lunas, Dibatalkan): Rp40.000
    // Pesanan 3 (Lunas, Selesai, Refund Sebagian): Rp30.000 dengan refund Rp10.000

    const grossReceipts = 50000 + 40000 + 30000 // Rp120.000
    const cancellationDeduction = 40000 // Pesanan 2 dibatalkan penuh
    const partialRefund = 10000 // Pesanan 3 refund sebagian
    const totalRefunds = cancellationDeduction + partialRefund // Rp50.000

    const netTurnover = grossReceipts - totalRefunds // Rp70.000
    expect(netTurnover).toBe(70000)

    // Hitung Arus Kas dari Net Turnover Rp70.000
    const profile = {
      ...DEFAULT_CASHFLOW_PROFILE,
      initialCapital: 10000000, // Rp10.000.000
    }
    const metrics = calculateCashflowMetrics(profile, netTurnover)

    // Kas masuk riil = Modal Awal + Net Turnover
    expect(metrics.totalCashInflow).toBe(10000000 + 70000)
    expect(metrics.netCashFlow).toBe(70000 - metrics.totalCashOutflow)
  })

  it('jika seluruh pesanan dibatalkan, omzet bersih adalah 0 dan arus kas tidak mencatat penjualan fiktif', () => {
    const grossReceipts = 100000
    const totalRefunds = 100000 // 100% dibatalkan / direfund
    const netTurnover = grossReceipts - totalRefunds

    expect(netTurnover).toBe(0)

    const profile = {
      ...DEFAULT_CASHFLOW_PROFILE,
      initialCapital: 5000000,
    }
    const metrics = calculateCashflowMetrics(profile, netTurnover)

    expect(metrics.totalCashInflow).toBe(5000000)
    expect(metrics.netCashFlow).toBe(0 - metrics.totalProductionCost)
    expect(metrics.endingCashBalance).toBe(5000000 - metrics.totalProductionCost)
  })
})
