import { NextResponse } from 'next/server'
import { requireStaffRole, AuthError } from '@/lib/server/auth-guard'
import { getCashflowSummary } from '@/lib/server/cashflow-service'
import { generateHppCsv, type HppExportData } from '@/lib/server/csv-exporter'
import { getJakartaTodayString } from '@/lib/server/timezone-utils'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    await requireStaffRole(['ADMIN'], request)
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.code, message: err.message }, { status: err.status })
    }
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'Akses ditolak.' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const today = getJakartaTodayString()
  const startOfMonth = today.slice(0, 8) + '01'
  const startDate = searchParams.get('startDate') || startOfMonth
  const endDate = searchParams.get('endDate') || today

  try {
    const summary = await getCashflowSummary(startDate, endDate)

    const exportData: HppExportData = {
      periodName: summary.profile.periodName || 'Operasional Bulanan',
      startDateJakarta: summary.realized.startDateJakarta,
      endDateJakarta: summary.realized.endDateJakarta,
      isProjection: summary.realized.isProjection,
      initialCapital: summary.profile.initialCapital,
      rawMaterialCost: summary.profile.rawMaterialCost,
      shareLossPercentage: summary.profile.shareLossPercentage,
      shareLossNominal: summary.metrics.shareLossNominal,
      totalMaterialWithLoss: summary.metrics.totalMaterialWithLoss,
      salaryStaff: summary.profile.salaryStaff,
      salaryOwner: summary.profile.salaryOwner,
      totalSalary: summary.metrics.totalSalary,
      operationalCost: summary.profile.operationalCost,
      overheadCost: summary.profile.overheadCost,
      totalProductionCost: summary.metrics.totalProductionCost,
      targetProductionQty: summary.profile.targetProductionQty,
      sellingPricePerUnit: summary.profile.sellingPricePerUnit,
      hppBahanPerUnit: summary.metrics.hppBahanPerUnit,
      hppFullCostingPerUnit: summary.metrics.hppFullCostingPerUnit,
      grossProfitPerUnit: summary.metrics.grossProfitPerUnit,
      grossMarginPercent: summary.metrics.grossMarginPercent,
      netProfitPerUnit: summary.metrics.netProfitPerUnit,
      netMarginPercent: summary.metrics.netMarginPercent,
      realizedRevenue: summary.realized.realizedRevenue,
      realizedPaidOrders: summary.realized.realizedPaidOrders,
      realizedItemsSold: summary.realized.realizedItemsSold,
      averageSellingPriceReal: summary.realized.averageSellingPriceReal,
      totalCashInflow: summary.metrics.totalCashInflow,
      totalCashOutflow: summary.metrics.totalCashOutflow,
      netCashFlow: summary.metrics.netCashFlow,
      endingCashBalance: summary.metrics.endingCashBalance,
      notes: summary.profile.notes,
    }

    const csvContent = generateHppCsv(exportData)
    const filename = `cravio-hpp-${startDate}-sd-${endDate}.csv`

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache',
      },
    })
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Gagal mengekspor laporan HPP & Arus Kas.'
    console.error('Failed to export HPP CSV:', err)
    return NextResponse.json(
      { error: 'EXPORT_ERROR', message: errorMessage },
      { status: 400 }
    )
  }
}

