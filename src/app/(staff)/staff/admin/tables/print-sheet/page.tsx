import { redirect } from 'next/navigation'
import { getAuthenticatedStaff } from '@/lib/server/auth-guard'
import prisma from '@/lib/server/db'
import { PrintSheetClientView } from './print-sheet-client-view'
import { ensureAbsoluteUrl } from '@/lib/server/qr-service'

export const dynamic = 'force-dynamic'

export default async function TablePrintSheetPage() {
  const staff = await getAuthenticatedStaff()

  if (!staff || staff.role !== 'ADMIN') {
    redirect('/login')
  }

  const [tables, config] = await Promise.all([
    prisma.table.findMany({
      where: { isActive: true },
      orderBy: { tableNumber: 'asc' },
    }),
    prisma.cravioConfig.findUnique({ where: { id: 'cravio-main-config' } }),
  ])

  const stagingBaseUrl = ensureAbsoluteUrl(
    process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL
  )

  const rawProdDomain = config?.productionDomain?.trim() || process.env.PRODUCTION_DOMAIN?.trim() || null
  const productionDomain = rawProdDomain ? ensureAbsoluteUrl(rawProdDomain) : null
  const isProductionReady = Boolean(
    productionDomain &&
      !productionDomain.includes('localhost') &&
      !productionDomain.includes('127.0.0.1')
  )

  return (
    <PrintSheetClientView
      tables={tables}
      cafeName={config?.name || 'SELA Artisanal Coffee & Bake'}
      stagingBaseUrl={stagingBaseUrl}
      productionDomain={productionDomain}
      isProductionReady={isProductionReady}
    />
  )
}

