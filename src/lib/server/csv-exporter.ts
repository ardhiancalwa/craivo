import 'server-only'

export interface TransactionCsvRow {
  orderNumber: string
  createdAtJakarta: string
  tableNumber: string
  paymentMethod: string
  paymentStatus: string
  orderStatus: string
  subtotal: number
  service: number
  tax: number
  totalGross: number
  refundAmount: number
  totalNet: number
  itemSummary: string
  customerNotes?: string | null
  refundReason?: string | null
}

/**
 * Sanitasi sebuah nilai sel CSV untuk mencegah serangan CSV Formula Injection (CWE-1236)
 * sekaligus memastikan angka murni diekspor sebagai numerik (unquoted) agar dapat
 * dihitung, disortir, dan di-SUM langsung di Microsoft Excel & Google Sheets.
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
  options?: { isNumeric?: boolean }
): string {
  if (value === null || value === undefined) {
    return '""'
  }

  // Jika berupa tipe number atau opsi isNumeric aktif dengan nilai angka valid
  if (typeof value === 'number' || (options?.isNumeric && !isNaN(Number(value)))) {
    const num = Number(value)
    if (!isNaN(num) && isFinite(num)) {
      return String(num)
    }
  }

  let str = String(value)

  // Nilai aman seperti dash tunggal "-", " - ", persentase "%", atau "N/A" tidak perlu diberi petik formula
  const isSafeDashOrPlaceholder =
    /^\s*[-–—]\s*$/.test(str) ||
    /^\s*%\s*$/.test(str) ||
    /^\s*N\/A\s*$/i.test(str)

  // Periksa apakah string berpotensi dieksekusi sebagai formula spreadsheet:
  // Diawali =, @, diawali + / - yang diikuti karakter bukan angka, atau variabel env %VAR%
  if (!isSafeDashOrPlaceholder) {
    const isFormula =
      str.startsWith('=') ||
      str.startsWith('@') ||
      /^[+\-][^0-9\s]/.test(str) ||
      /^%[^%]+%/.test(str) ||
      /^[\t\r]/.test(str)

    if (isFormula) {
      str = "'" + str
    }
  }

  // Escape tanda kutip ganda standar RFC 4180 (" -> "")
  const escaped = str.replace(/"/g, '""')
  return `"${escaped}"`
}

/**
 * Menghasilkan konten string CSV terstandar RFC 4180 lengkap dengan UTF-8 BOM (\uFEFF)
 * dan direktif Excel 'sep=,' agar saat dibuka di Microsoft Excel (khususnya Windows Indonesia)
 * otomatis terbagi ke kolom-kolom terpisah (tidak menumpuk di kolom A).
 * Angka keuangan diekspor sebagai numerik murni dan disertai baris ringkasan TOTAL di bagian bawah.
 */
export function generateTransactionsCsv(rows: TransactionCsvRow[]): string {
  const headers = [
    'No',
    'Nomor Order',
    'Waktu Transaksi (WIB)',
    'Nomor Meja',
    'Metode Bayar',
    'Status Pembayaran',
    'Status Dapur',
    'Subtotal (IDR)',
    'Biaya Layanan (IDR)',
    'Pajak PB1 (IDR)',
    'Total Kotor (IDR)',
    'Total Refund (IDR)',
    'Total Bersih (IDR)',
    'Rincian Menu',
    'Catatan Pelanggan',
    'Alasan Refund / Void',
  ]

  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',')

  let sumSubtotal = 0
  let sumService = 0
  let sumTax = 0
  let sumGross = 0
  let sumRefund = 0
  let sumNet = 0

  const dataLines = rows.map((r, idx) => {
    sumSubtotal += r.subtotal || 0
    sumService += r.service || 0
    sumTax += r.tax || 0
    sumGross += r.totalGross || 0
    sumRefund += r.refundAmount || 0
    sumNet += r.totalNet || 0

    // Format nomor meja rapi: e.g. "Meja 01" agar Excel tidak memotong nol di depan
    const cleanTable = r.tableNumber.toLowerCase().startsWith('meja')
      ? r.tableNumber
      : `Meja ${r.tableNumber}`

    return [
      idx + 1,
      sanitizeCsvCell(r.orderNumber),
      sanitizeCsvCell(r.createdAtJakarta),
      sanitizeCsvCell(cleanTable),
      sanitizeCsvCell(r.paymentMethod),
      sanitizeCsvCell(r.paymentStatus),
      sanitizeCsvCell(r.orderStatus),
      sanitizeCsvCell(r.subtotal, { isNumeric: true }),
      sanitizeCsvCell(r.service, { isNumeric: true }),
      sanitizeCsvCell(r.tax, { isNumeric: true }),
      sanitizeCsvCell(r.totalGross, { isNumeric: true }),
      sanitizeCsvCell(r.refundAmount, { isNumeric: true }),
      sanitizeCsvCell(r.totalNet, { isNumeric: true }),
      sanitizeCsvCell(r.itemSummary),
      sanitizeCsvCell(r.customerNotes || '-'),
      sanitizeCsvCell(r.refundReason || '-'),
    ].join(',')
  })

  // Baris Total Keseluruhan di bagian paling bawah
  const summaryLine = [
    '""', // No
    sanitizeCsvCell('TOTAL KESELURUHAN'),
    '""', // Waktu
    '""', // Meja
    '""', // Metode Bayar
    '""', // Status Pembayaran
    '""', // Status Dapur
    sanitizeCsvCell(sumSubtotal, { isNumeric: true }),
    sanitizeCsvCell(sumService, { isNumeric: true }),
    sanitizeCsvCell(sumTax, { isNumeric: true }),
    sanitizeCsvCell(sumGross, { isNumeric: true }),
    sanitizeCsvCell(sumRefund, { isNumeric: true }),
    sanitizeCsvCell(sumNet, { isNumeric: true }),
    sanitizeCsvCell(`${rows.length} Transaksi`),
    '""',
    '""',
  ].join(',')

  // UTF-8 Byte Order Mark (\uFEFF) + Direktif Excel 'sep=,'
  return '\uFEFFsep=,\r\n' + [headerLine, ...dataLines, summaryLine].join('\r\n')
}

export interface HppExportData {
  periodName: string
  startDateJakarta: string
  endDateJakarta: string
  isProjection?: boolean
  initialCapital: number
  rawMaterialCost: number
  shareLossPercentage: number
  shareLossNominal: number
  totalMaterialWithLoss: number
  salaryStaff: number
  salaryOwner: number
  totalSalary: number
  operationalCost: number
  overheadCost: number
  totalProductionCost: number
  targetProductionQty: number
  sellingPricePerUnit: number
  hppBahanPerUnit: number
  hppFullCostingPerUnit: number
  grossProfitPerUnit: number
  grossMarginPercent: number
  netProfitPerUnit: number
  netMarginPercent: number
  realizedRevenue: number
  realizedPaidOrders: number
  realizedItemsSold: number
  averageSellingPriceReal: number
  totalCashInflow: number
  totalCashOutflow: number
  netCashFlow: number
  endingCashBalance: number
  notes?: string | null
}

/**
 * Menghasilkan konten CSV Laporan HPP & Analisis Arus Kas terstandar RFC 4180
 * dengan struktur 4 kolom yang seragam, rapi, dan simetris di Microsoft Excel & Google Sheets.
 * Diawali UTF-8 Byte Order Mark (\uFEFF) dan direktif 'sep=,'.
 */
export function generateHppCsv(data: HppExportData): string {
  // Seluruh baris distandarkan memiliki tepat 4 kolom:
  // [Komponen / Parameter, Nilai / Nominal, Satuan / Format, Keterangan Operasional]
  const lines: (string | number)[][] = [
    // 1. Identitas & Metadata Dokumen
    ['LAPORAN ARUS KAS & HARGA POKOK PENJUALAN (HPP)', '', '', 'SELA Artisanal Coffee & Bake'],
    ['Nama Periode', data.periodName || 'Operasional Bulanan', '', 'Periode evaluasi keuangan'],
    ['Rentang Tanggal (WIB)', `${data.startDateJakarta} s/d ${data.endDateJakarta}`, '', 'Waktu transaksi pencatatan'],
    ['Status Data', data.isProjection ? 'Mode Proyeksi Masa Depan' : 'Realisasi Transaksi Riil', '', 'Berdasarkan transaksi kasir aktual'],
    ['Tanggal Dibuat', new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }), 'WIB', 'Waktu dokumen diekspor'],
    ['', '', '', ''],

    // 2. Komponen Biaya Produksi & HPP
    ['1. KOMPONEN BIAYA & PARAMETER PRODUKSI', 'NILAI / NOMINAL', 'SATUAN', 'KETERANGAN OPERASIONAL'],
    ['Modal Awal Kedai', data.initialCapital, 'IDR', 'Kas / modal operasional awal periode'],
    ['Biaya Bahan Baku (Raw Material)', data.rawMaterialCost, 'IDR', 'Pengadaan biji kopi, susu, sirup, cup'],
    ['Toleransi Susut Bahan Baku (%)', data.shareLossPercentage, '%', 'Persentase kalibrasi & spill'],
    ['Nominal Alokasi Susut Bahan', data.shareLossNominal, 'IDR', 'Nilai rupiah dari susut bahan baku'],
    ['Total Biaya Bahan + Susut', data.totalMaterialWithLoss, 'IDR', 'Bahan baku dasar + toleransi susut'],
    ['Biaya Gaji Staf (Barista & Waiter)', data.salaryStaff, 'IDR', 'Beban upah tenaga kerja langsung'],
    ['Gaji / Owner Draw', data.salaryOwner, 'IDR', 'Alokasi manajerial pemilik kedai'],
    ['Total Biaya Tenaga Kerja (Labor)', data.totalSalary, 'IDR', 'Total pengeluaran gaji'],
    ['Biaya Operasional Toko', data.operationalCost, 'IDR', 'Listrik, air, gas, internet, es batu'],
    ['Biaya Overhead & Sewa', data.overheadCost, 'IDR', 'Sewa tempat, izin operasional, servis alat'],
    ['Total Biaya Produksi Kedai', data.totalProductionCost, 'IDR', 'Bahan + Susut + Gaji + Ops + Overhead'],
    ['Target Volume Produksi', data.targetProductionQty, 'Cup / Porsi', 'Kapasitas produksi periode ini'],
    ['Rata-rata Harga Jual per Porsi', data.sellingPricePerUnit, 'IDR / Cup', 'Baseline harga menu rata-rata'],
    ['', '', '', ''],

    // 3. Hasil Perhitungan HPP & Unit Economics
    ['2. HASIL PERHITUNGAN HPP & UNIT ECONOMICS', 'NILAI', 'SATUAN', 'ANALISIS BISNIS'],
    ['HPP Bahan Baku Pokok (Food Cost Only)', data.hppBahanPerUnit, 'IDR / Cup', 'Hanya biaya bahan per porsi'],
    ['HPP Penuh (Full Costing)', data.hppFullCostingPerUnit, 'IDR / Cup', 'Total biaya per porsi termasuk overhead & gaji'],
    ['Laba Kotor per Porsi (Gross Profit)', data.grossProfitPerUnit, 'IDR / Cup', 'Harga jual dikurangi HPP bahan baku'],
    ['Margin Kotor (Gross Margin)', Number(data.grossMarginPercent.toFixed(1)), '%', 'Persentase margin kotor'],
    ['Laba Bersih per Porsi (Net Profit)', data.netProfitPerUnit, 'IDR / Cup', 'Harga jual dikurangi HPP penuh'],
    ['Margin Bersih (Net Margin)', Number(data.netMarginPercent.toFixed(1)), '%', 'Persentase margin bersih'],
    ['', '', '', ''],

    // 4. Realisasi Omzet & Rekonsiliasi Kas
    ['3. REALISASI OMZET PENJUALAN & REKONSILIASI KAS', 'NILAI / REALISASI', 'SATUAN', 'KETERANGAN TRANSAKSI'],
    ['Omzet Riil Penjualan (PAID)', data.realizedRevenue, 'IDR', 'Total penerimaan uang dari pesanan lunas'],
    ['Total Transaksi Pesanan Lunas', data.realizedPaidOrders, 'Nota / Transaksi', 'Jumlah transaksi sukses terbayar'],
    ['Total Porsi Fisik Terjual', data.realizedItemsSold, 'Porsi / Cup', 'Total fisik cup/makanan tersaji'],
    ['Rata-rata Harga Jual Aktual', data.averageSellingPriceReal, 'IDR / Cup', 'Omzet riil dibagi total item terjual'],
    ['Total Kas Masuk (Inflow)', data.totalCashInflow, 'IDR', 'Modal awal + Omzet riil'],
    ['Total Pengeluaran Kas (Outflow)', data.totalCashOutflow, 'IDR', 'Total biaya produksi yang dialokasikan'],
    ['Arus Kas Bersih (Net Cash Flow)', data.netCashFlow, 'IDR', 'Omzet riil dikurangi pengeluaran'],
    ['Saldo Kas Akhir (Ending Balance)', data.endingCashBalance, 'IDR', 'Posisi kas akhir periode evaluasi'],
    ['', '', '', ''],
    ['Catatan Tambahan', data.notes || '-', '', 'Catatan operasional admin'],
  ]

  const csvRows = lines.map((row) =>
    row
      .map((cell) =>
        typeof cell === 'number'
          ? sanitizeCsvCell(cell, { isNumeric: true })
          : sanitizeCsvCell(cell)
      )
      .join(',')
  )

  // UTF-8 Byte Order Mark (\uFEFF) + Direktif Excel 'sep=,'
  return '\uFEFFsep=,\r\n' + csvRows.join('\r\n')
}


