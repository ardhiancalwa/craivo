import { describe, it, expect } from 'vitest'
import {
  sanitizeCsvCell,
  generateTransactionsCsv,
  generateHppCsv,
  type TransactionCsvRow,
  type HppExportData,
} from '@/lib/server/csv-exporter'

describe('Unit: CSV Exporter & Formula Injection Protection (CWE-1236)', () => {
  describe('sanitizeCsvCell', () => {
    it('mengapit teks biasa dengan tanda petik ganda RFC 4180', () => {
      expect(sanitizeCsvCell('Es Kopi Susu')).toBe('"Es Kopi Susu"')
      expect(sanitizeCsvCell('Meja 05')).toBe('"Meja 05"')
    })

    it('mengekspor angka sebagai nilai numerik bersih tanpa kutip untuk kalkulasi Excel', () => {
      expect(sanitizeCsvCell(25000)).toBe('25000')
      expect(sanitizeCsvCell(0)).toBe('0')
      expect(sanitizeCsvCell('15000', { isNumeric: true })).toBe('15000')
    })

    it('menangani nilai null dan undefined dengan string kosong aman', () => {
      expect(sanitizeCsvCell(null)).toBe('""')
      expect(sanitizeCsvCell(undefined)).toBe('""')
    })

    it('melakukan escaping ganda pada tanda kutip di dalam nilai (" -> "")', () => {
      expect(sanitizeCsvCell('Kopi "Signature" SELA')).toBe('"Kopi ""Signature"" SELA"')
    })

    it('tidak mengotori tanda strip tunggal (-) atau N/A dengan petik tunggal', () => {
      expect(sanitizeCsvCell('-')).toBe('"-"')
      expect(sanitizeCsvCell(' - ')).toBe('" - "')
      expect(sanitizeCsvCell('N/A')).toBe('"N/A"')
    })

    it('mencegah Formula Injection (CWE-1236) pada ekspresi formula aktual', () => {
      // Simbol formula spreadsheet berbahaya: =, @, +cmd, -cmd, dsb.
      expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe('"\'=SUM(A1:A10)"')
      expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe('"\'=cmd|""/C calc""!A0"')
      expect(sanitizeCsvCell('+cmd|test')).toBe('"\'+cmd|test"')
      expect(sanitizeCsvCell('-cmd|test')).toBe('"\'-cmd|test"')
      expect(sanitizeCsvCell('@SUM(1+1)')).toBe('"\'@SUM(1+1)"')
      expect(sanitizeCsvCell('\tmalicious_tab')).toBe('"\'\tmalicious_tab"')
      expect(sanitizeCsvCell('\rmalicious_cr')).toBe('"\'\rmalicious_cr"')
      expect(sanitizeCsvCell('%username%')).toBe('"\'%username%"')
    })
  })

  describe('generateTransactionsCsv', () => {
    const mockRows: TransactionCsvRow[] = [
      {
        orderNumber: 'ORD-20261029-0001',
        createdAtJakarta: '29 Okt 2026, 10:15 WIB',
        tableNumber: '04',
        paymentMethod: 'QRIS',
        paymentStatus: 'PAID',
        orderStatus: 'COMPLETED',
        subtotal: 50000,
        service: 0,
        tax: 0,
        totalGross: 50000,
        refundAmount: 0,
        totalNet: 50000,
        itemSummary: '2x Kopi Susu Sela',
        customerNotes: 'Kurang manis',
        refundReason: null,
      },
      {
        orderNumber: 'ORD-20261029-0002',
        createdAtJakarta: '29 Okt 2026, 11:30 WIB',
        tableNumber: '12',
        paymentMethod: 'CASH',
        paymentStatus: 'REFUNDED',
        orderStatus: 'CANCELLED',
        subtotal: 35000,
        service: 0,
        tax: 0,
        totalGross: 35000,
        refundAmount: 35000,
        totalNet: 0,
        itemSummary: '1x Manual Brew V60',
        customerNotes: null,
        refundReason: 'Salah input kasir',
      },
    ]

    it('menghasilkan berkas CSV diawali UTF-8 BOM dan direktif sep=, untuk Excel', () => {
      const csv = generateTransactionsCsv(mockRows)
      expect(csv.startsWith('\uFEFFsep=,\r\n')).toBe(true)
    })

    it('memuat seluruh kolom header finansial dan operasional yang disyaratkan', () => {
      const csv = generateTransactionsCsv(mockRows)
      const lines = csv.replace('\uFEFFsep=,\r\n', '').split('\r\n')
      const headerLine = lines[0]

      expect(headerLine).toContain('No')
      expect(headerLine).toContain('Nomor Order')
      expect(headerLine).toContain('Waktu Transaksi (WIB)')
      expect(headerLine).toContain('Nomor Meja')
      expect(headerLine).toContain('Metode Bayar')
      expect(headerLine).toContain('Status Pembayaran')
      expect(headerLine).toContain('Status Dapur')
      expect(headerLine).toContain('Subtotal (IDR)')
      expect(headerLine).toContain('Biaya Layanan (IDR)')
      expect(headerLine).toContain('Pajak PB1 (IDR)')
      expect(headerLine).toContain('Total Kotor (IDR)')
      expect(headerLine).toContain('Total Refund (IDR)')
      expect(headerLine).toContain('Total Bersih (IDR)')
      expect(headerLine).toContain('Rincian Menu')
      expect(headerLine).toContain('Catatan Pelanggan')
      expect(headerLine).toContain('Alasan Refund / Void')
    })

    it('memformat baris data dengan nomor meja rapi, angka numerik unquoted, dan baris total', () => {
      const csv = generateTransactionsCsv(mockRows)
      const lines = csv.replace('\uFEFFsep=,\r\n', '').split('\r\n')

      // 1 header + 2 data rows + 1 summary total row = 4 lines
      expect(lines.length).toBe(4)

      // Baris 1: ORD-0001
      expect(lines[1]).toContain('"ORD-20261029-0001"')
      expect(lines[1]).toContain('"Meja 04"') // Preserved leading zero table format
      expect(lines[1]).toContain(',50000,') // Unquoted numeric IDR
      expect(lines[1]).toContain('"Kurang manis"')
      expect(lines[1]).toContain('"-"') // Clean dash without ugly apostrophe

      // Baris 2: ORD-0002
      expect(lines[2]).toContain('"ORD-20261029-0002"')
      expect(lines[2]).toContain('"Meja 12"')
      expect(lines[2]).toContain('"REFUNDED"')
      expect(lines[2]).toContain('"Salah input kasir"')

      // Baris 3: TOTAL KESELURUHAN
      const totalLine = lines[3]
      expect(totalLine).toContain('"TOTAL KESELURUHAN"')
      expect(totalLine).toContain(',85000,') // Total subtotal (50k + 35k)
      expect(totalLine).toContain(',35000,') // Total refund
      expect(totalLine).toContain(',50000,') // Total net
      expect(totalLine).toContain('"2 Transaksi"')
    })
  })

  describe('generateHppCsv', () => {
    const mockHppData: HppExportData = {
      periodName: 'Operasional November 2026',
      startDateJakarta: '2026-11-01',
      endDateJakarta: '2026-11-30',
      isProjection: false,
      initialCapital: 50000000,
      rawMaterialCost: 15000000,
      shareLossPercentage: 5,
      shareLossNominal: 750000,
      totalMaterialWithLoss: 15750000,
      salaryStaff: 8000000,
      salaryOwner: 4000000,
      totalSalary: 12000000,
      operationalCost: 4500000,
      overheadCost: 6000000,
      totalProductionCost: 38250000,
      targetProductionQty: 1500,
      sellingPricePerUnit: 28000,
      hppBahanPerUnit: 10500,
      hppFullCostingPerUnit: 25500,
      grossProfitPerUnit: 17500,
      grossMarginPercent: 62.5,
      netProfitPerUnit: 2500,
      netMarginPercent: 8.9,
      realizedRevenue: 42000000,
      realizedPaidOrders: 500,
      realizedItemsSold: 1500,
      averageSellingPriceReal: 28000,
      totalCashInflow: 92000000,
      totalCashOutflow: 38250000,
      netCashFlow: 3750000,
      endingCashBalance: 53750000,
      notes: 'Catatan pengujian unit HPP',
    }

    it('menghasilkan CSV diawali UTF-8 BOM dan direktif sep=, untuk kompatibilitas Excel', () => {
      const csv = generateHppCsv(mockHppData)
      expect(csv.startsWith('\uFEFFsep=,\r\n')).toBe(true)
    })

    it('memiliki struktur 4 kolom simetris pada setiap baris data', () => {
      const csv = generateHppCsv(mockHppData)
      const lines = csv.replace('\uFEFFsep=,\r\n', '').split('\r\n')

      for (const line of lines) {
        // Setiap baris harus memiliki tepat 4 kolom (3 tanda koma pemisah di luar tanda kutip)
        // Hitung koma dengan regex parsing CSV
        const cells = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
        expect(cells.length).toBe(4)
      }
    })

    it('memuat judul, periode, dan seluruh komponen HPP numerik yang dapat dihitung', () => {
      const csv = generateHppCsv(mockHppData)
      expect(csv).toContain('"LAPORAN ARUS KAS & HARGA POKOK PENJUALAN (HPP)"')
      expect(csv).toContain('"Operasional November 2026"')
      expect(csv).toContain('"2026-11-01 s/d 2026-11-30"')
      expect(csv).toContain('"Biaya Bahan Baku (Raw Material)"')
      expect(csv).toContain(',15000000,')
      expect(csv).toContain('"HPP Bahan Baku Pokok (Food Cost Only)"')
      expect(csv).toContain(',10500,')
      expect(csv).toContain('"HPP Penuh (Full Costing)"')
      expect(csv).toContain(',25500,')
      expect(csv).toContain(',62.5,')
      expect(csv).toContain(',42000000,')
      expect(csv).toContain('"Catatan pengujian unit HPP"')
    })
  })
})
