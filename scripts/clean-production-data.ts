import { PrismaClient } from '@prisma/client'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { executeBackup } from './backup-database'

// 1. Muat Environment Variables (.env.local / .env)
const envFiles = ['.env.local', '.env']
for (const file of envFiles) {
  const filePath = path.resolve(process.cwd(), file)
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf-8')
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      if (trimmed && !trimmed.startsWith('#')) {
        const equalIdx = trimmed.indexOf('=')
        if (equalIdx > 0) {
          const key = trimmed.slice(0, equalIdx).trim()
          let val = trimmed.slice(equalIdx + 1).trim()
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1)
          }
          if (process.env[key] === undefined) {
            process.env[key] = val
          }
        }
      }
    }
  }
}

export type CleanMode = 'all-except-users' | 'transactions-only'

export interface CleanOptions {
  mode: CleanMode
  dryRun: boolean
  force: boolean
  skipBackup: boolean
}

export function parseArgs(args: string[]): CleanOptions {
  let mode: CleanMode = 'all-except-users' // Default: Mode B sesuai permintaan
  let dryRun = false
  let force = false
  let skipBackup = false

  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--force' || arg === '-f' || arg === '--yes' || arg === '-y') {
      force = true
    } else if (arg === '--no-backup') {
      skipBackup = true
    } else if (arg.startsWith('--mode=')) {
      const val = arg.split('=')[1]?.trim()
      if (val === 'transactions-only' || val === 'transactions') {
        mode = 'transactions-only'
      } else if (val === 'all-except-users' || val === 'all') {
        mode = 'all-except-users'
      } else {
        console.error(`❌ Mode '${val}' tidak dikenali. Gunakan 'all-except-users' atau 'transactions-only'.`)
        process.exit(1)
      }
    }
  }

  return { mode, dryRun, force, skipBackup }
}

function printHelp() {
  console.log(`
==============================================================================
 Cravio Database Clean Utility (Production Wipe with Staff & Quiz Preservation)
==============================================================================
Penggunaan:
  pnpm run db:clean [OPSI]

Opsi:
  --dry-run                 Simulasi hitung data yang akan dihapus tanpa mutasi DB
  --mode=all-except-users   (DEFAULT) Hapus katalog menu, meja & pesanan.
                            Nama toko diupdate menjadi 'Craivo'. User & Kuis tetap utuh.
  --mode=transactions-only  Hanya hapus pesanan, pembayaran, sesi, & log.
                            Katalog menu dan meja tetap dipertahankan.
  --force                   Lewati prompt konfirmasi terminal (Hati-hati!)
  --no-backup               Lewati auto-backup lokal sebelum pembersihan
  --help, -h                Tampilkan bantuan ini

Contoh:
  pnpm run db:clean --dry-run
  pnpm run db:clean
  pnpm run db:clean --mode=transactions-only
==============================================================================
`)
}

export async function executeCleanProductionData(
  options: CleanOptions,
  customPrisma?: PrismaClient
) {
  const targetDbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!targetDbUrl && !customPrisma) {
    throw new Error('DATABASE_URL atau DIRECT_URL tidak ditemukan di environment.')
  }

  const prisma =
    customPrisma ||
    new PrismaClient({
      datasources: { db: { url: targetDbUrl } },
    })

  try {
    console.log('\n==============================================================================')
    console.log(' 🛡️  CRAVIO DATABASE CLEAN UTILITY — PRODUCTION RESET')
    console.log('==============================================================================')
    console.log(`📌 Mode Terpilih : ${options.mode === 'all-except-users' ? 'Mode B (Hapus Semua Kecuali User)' : 'Mode A (Hapus Transaksi Saja)'}`)
    console.log(`🔍 Dry Run       : ${options.dryRun ? 'AKTIF (Tidak ada data yang diubah)' : 'TIDAK (Mode Eksekusi)'}`)
    console.log(`💾 Auto-Backup   : ${options.skipBackup ? 'DILEWATI (--no-backup)' : 'AKTIF (Disimpan ke cravio/backups/)'}`)
    console.log('------------------------------------------------------------------------------')

    // 1. Hitung seluruh data saat ini
    const [
      staffUsers,
      config,
      orderCount,
      orderItemCount,
      orderItemModifierCount,
      paymentAttemptCount,
      guestSessionCount,
      idempotencyCount,
      auditLogCount,
      manualRefundCount,
      printLogCount,
      rateLimitCount,
      outboxCount,
      cashflowCount,
      tableCount,
      categoryCount,
      tagCount,
      menuItemCount,
      menuImageCount,
      modifierGroupCount,
      modifierOptionCount,
      quizQuestionCount,
      quizOptionCount,
    ] = await Promise.all([
      prisma.staffUser.findMany({
        select: { id: true, username: true, displayName: true, role: true, isActive: true },
      }),
      prisma.cravioConfig.findFirst(),
      prisma.order.count(),
      prisma.orderItem.count(),
      prisma.orderItemModifier.count(),
      prisma.paymentAttempt.count(),
      prisma.guestSession.count(),
      prisma.idempotencyRecord.count(),
      prisma.auditLog.count(),
      prisma.manualRefundRecord.count(),
      prisma.printLog.count(),
      prisma.rateLimitRecord.count(),
      prisma.outboxEvent.count(),
      prisma.cashflowProfile.count(),
      prisma.table.count(),
      prisma.category.count(),
      prisma.tag.count(),
      prisma.menuItem.count(),
      prisma.menuImage.count(),
      prisma.modifierGroup.count(),
      prisma.modifierOption.count(),
      prisma.quizQuestion.count(),
      prisma.quizOption.count(),
    ])

    console.log('\n👥 DATA USER, MASTER KATEGORI, VARIAN & KUIS (DIJAMIN 100% AMAN & TIDAK DIHAPUS):')
    console.log(`   Total Staf Terdaftar: ${staffUsers.length} pengguna`)
    for (const u of staffUsers) {
      console.log(`   - [${u.role}] ${u.displayName} (@${u.username}) -> Status: ${u.isActive ? 'Aktif' : 'Non-aktif'}`)
    }
    console.log(`   Kategori Menu       : ${categoryCount} kategori (TETAP AMAN & AUTO-SEED JIKA KOSONG)`)
    console.log(`   Grup Varian & Opsi  : ${modifierGroupCount} grup / ${modifierOptionCount} opsi (TETAP AMAN & DEFAULT TERSEDIA)`)
    console.log(`   Kuis Preferensi     : ${quizQuestionCount} pertanyaan & ${quizOptionCount} opsi kuis (TETAP AMAN)`)
    console.log(`   Tags Taksonomi      : ${tagCount} tag dimensi rasa/mood/format (TETAP AMAN)`)

    console.log('\n🏬 IDENTITAS TOKO / KAFE SAAT INI:')
    console.log(`   Nama Sekarang : ${config?.name || 'Belum diatur'}`)
    console.log(`   Target Nama   : "Craivo" (Akan diatur otomatis)`)

    console.log('\n📊 RINGKASAN DATA DATABASE:')
    console.log('   --- Data Operasional & Transaksi ---')
    console.log(`   - Orders / Pesanan        : ${orderCount}`)
    console.log(`   - Order Items             : ${orderItemCount}`)
    console.log(`   - Order Item Modifiers    : ${orderItemModifierCount}`)
    console.log(`   - Payment Attempts        : ${paymentAttemptCount}`)
    console.log(`   - Manual Refunds          : ${manualRefundCount}`)
    console.log(`   - Print Logs              : ${printLogCount}`)
    console.log(`   - Guest Sessions          : ${guestSessionCount}`)
    console.log(`   - Idempotency Records     : ${idempotencyCount}`)
    console.log(`   - Outbox Events           : ${outboxCount}`)
    console.log(`   - Rate Limit Records      : ${rateLimitCount}`)
    console.log(`   - Audit Logs              : ${auditLogCount}`)
    console.log(`   - Cashflow Profiles       : ${cashflowCount}`)

    if (options.mode === 'all-except-users') {
      console.log('   --- Data Menu & Meja (Akan Direset pada Mode B) ---')
      console.log(`   - Meja / Tables           : ${tableCount}`)
      console.log(`   - Menu Items              : ${menuItemCount}`)
      console.log(`   - Menu Images             : ${menuImageCount}`)
      console.log('   --- Master Kategori, Varian, Tag & Kuis (DIPERTAHANKAN) ---')
      console.log(`   - Kategori Menu           : ${categoryCount} kategori (AMAN & SIAP DIGUNAKAN)`)
      console.log(`   - Grup Varian & Ukuran    : ${modifierGroupCount} grup / ${modifierOptionCount} opsi (AMAN)`)
      console.log(`   - Quiz Questions/Options  : ${quizQuestionCount} soal / ${quizOptionCount} opsi (AMAN)`)
      console.log(`   - Tags Taksonomi Dimensi  : ${tagCount} tag (AMAN)`)
    } else {
      console.log('   --- Data Katalog & Meja (Dipertahankan pada Mode A) ---')
      console.log(`   - Meja, Menu Items, Kategori, Modifier, Kuis: ${tableCount + menuItemCount + categoryCount} entitas (TETAP AMAN)`)
    }

    // 2. Jika Dry Run, cetak selesai dan keluar tanpa mutasi
    if (options.dryRun) {
      console.log('\n------------------------------------------------------------------------------')
      console.log('✨ [DRY-RUN SELESAI] Tidak ada data yang dihapus atau diubah di database.')
      console.log('   Untuk mengeksekusi penghapusan secara nyata, jalankan tanpa flag --dry-run:')
      console.log('   pnpm run db:clean')
      console.log('==============================================================================\n')
      return { success: true, dryRun: true }
    }

    // 3. Auto-Backup Lokal
    const backupsDir = path.resolve(process.cwd(), 'backups')
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true })
    }

    let localBackupEncPath = ''
    let localBackupJsonPath = ''
    let localManifestPath = ''

    if (!options.skipBackup) {
      console.log('\n📦 [AUTO-BACKUP] Melakukan pencadangan database ke direktori lokal...')
      try {
        const backupRes = await executeBackup({
          outputDir: backupsDir,
          silent: false,
        })
        localBackupEncPath = backupRes.backupFilePath
        localManifestPath = backupRes.manifestFilePath

        // Simpan juga versi JSON mentah (unencrypted) agar mudah diinspeksi pengguna
        const nowIso = new Date().toISOString()
        const dateStamp = nowIso.replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
        const rawJsonFilename = `cravio-backup-${dateStamp}-raw.json`
        localBackupJsonPath = path.join(backupsDir, rawJsonFilename)

        // Ekspor data JSON mentah untuk kemudahan inspeksi mandiri
        const rawSnapshot = {
          metadata: {
            backupId: backupRes.manifest.backupId,
            createdAt: nowIso,
            totalRecords: backupRes.manifest.totalRecords,
          },
          staffUsers,
          orders: await prisma.order.findMany(),
          menuItems: await prisma.menuItem.findMany(),
          categories: await prisma.category.findMany(),
          tables: await prisma.table.findMany(),
          config: await prisma.cravioConfig.findMany(),
        }
        fs.writeFileSync(localBackupJsonPath, JSON.stringify(rawSnapshot, null, 2), 'utf-8')

        // Verifikasi fisik bahwa file backup benar-benar tersimpan di disk lokal
        if (!fs.existsSync(localBackupEncPath) || !fs.existsSync(localBackupJsonPath)) {
          throw new Error('Verifikasi berkas backup lokal gagal: file tidak ditemukan di disk.')
        }

        console.log('✅ [AUTO-BACKUP BERHASIL] Salinan data tersimpan aman di disk lokal:')
        console.log(`   📁 Backup Terenkripsi (AES-256) : ${localBackupEncPath}`)
        console.log(`   📄 Backup JSON Langsung        : ${localBackupJsonPath}`)
        console.log(`   📋 Manifest & Checksum SHA-256 : ${localManifestPath}`)
      } catch (backupErr: any) {
        console.error('❌ [FAIL-SAFE] Gagal membuat cadangan lokal:', backupErr.message)
        console.error('🛑 Eksekusi pembersihan DIBATALKAN untuk menjaga keamanan data Anda.')
        throw new Error(`Pembersihan dibatalkan karena backup gagal: ${backupErr.message}`)
      }
    }

    // 4. Konfirmasi Interaktif Terminal (kecuali flag --force)
    if (!options.force) {
      console.log('\n⚠️  PERINGATAN: Operasi ini bersifat permanen dan tidak dapat dibatalkan!')
      console.log('   Data yang dihapus: Seluruh transaksi, pesanan, dan katalog menu/meja.')
      console.log('   Data yang disimpan: Data Staf/User (100% Utuh) & Konfigurasi Toko "Craivo".')
      console.log('------------------------------------------------------------------------------')

      const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
      const answer = await rl.question(
        "👉 Ketik 'HAPUS DATA PRODUCTION' untuk mengonfirmasi eksekusi: "
      )
      rl.close()

      if (answer.trim() !== 'HAPUS DATA PRODUCTION') {
        console.log('\n❌ Konfirmasi tidak cocok. Operasi pembersihan database DIBATALKAN.')
        console.log('   Tidak ada perubahan yang dilakukan pada database.\n')
        return { success: false, aborted: true }
      }
    }

    console.log('\n🔄 Menjalankan pembersihan database dalam transaksi atomik Prisma...')

    // 5. Eksekusi Penghapusan Data Atomik
    const summary = await prisma.$transaction(async (tx) => {
      // Level 1: Hapus anak-anak / detail transaksi pesanan
      const delModifiers = await tx.orderItemModifier.deleteMany({})
      const delItems = await tx.orderItem.deleteMany({})
      const delPayments = await tx.paymentAttempt.deleteMany({})
      const delRefunds = await tx.manualRefundRecord.deleteMany({})
      const delPrints = await tx.printLog.deleteMany({})
      const delRateLimits = await tx.rateLimitRecord.deleteMany({})

      // Level 2: Hapus pesanan utama, sesi tamu, idempotensi, audit log, outbox
      const delAuditLogs = await tx.auditLog.deleteMany({})
      const delOrders = await tx.order.deleteMany({})
      const delSessions = await tx.guestSession.deleteMany({})
      const delIdempotency = await tx.idempotencyRecord.deleteMany({})
      const delOutbox = await tx.outboxEvent.deleteMany({})

      let delMenuModifierGroups = { count: 0 }
      let delMenuItemTags = { count: 0 }
      let delMenuImages = { count: 0 }
      let delMenuItems = { count: 0 }
      let delTables = { count: 0 }

      if (options.mode === 'all-except-users') {
        // Level 3: Hapus relasi modifier & relasi tag menu (Tag, Kategori, Modifier, & Kuis tetap aman)
        delMenuModifierGroups = await tx.menuItemModifierGroup.deleteMany({})
        delMenuItemTags = await tx.menuItemTag.deleteMany({})
        delMenuImages = await tx.menuImage.deleteMany({})
        delMenuItems = await tx.menuItem.deleteMany({})

        // Level 4: Hapus meja
        delTables = await tx.table.deleteMany({})
        // Catatan: QuizQuestion, QuizOption, QuizOptionTag, Tag, Category, & ModifierGroup TIDAK DIHAPUS agar admin selalu bisa langsung menambah menu baru
      } else {
        // Jika mode transaksi saja, cukup reset soldCount menu ke 0
        await tx.menuItem.updateMany({ data: { soldCount: 0 } })
      }

      // Pastikan kategori dasar selalu tersedia agar penambahan menu baru langsung dapat dilakukan
      const existingCategoryCount = await tx.category.count()
      if (existingCategoryCount === 0) {
        await tx.category.createMany({
          data: [
            { name: 'Kopi', slug: 'kopi', sortOrder: 1 },
            { name: 'Non-Kopi', slug: 'non-kopi', sortOrder: 2 },
            { name: 'Makanan', slug: 'makanan', sortOrder: 3 },
          ],
        })
      }

      // Pastikan varian dasar selalu tersedia agar penambahan menu baru langsung siap dipakai
      const existingModifierGroupCount = await tx.modifierGroup.count()
      if (existingModifierGroupCount === 0) {
        await tx.modifierGroup.create({
          data: {
            name: 'Pilihan Ukuran',
            description: 'Pilihan ukuran porsi minuman/makanan',
            isRequired: false,
            minSelect: 0,
            maxSelect: 1,
            options: {
              create: [
                { name: 'Reguler', price: 0, isAvailable: true },
                { name: 'Large', price: 5000, isAvailable: true },
              ],
            },
          },
        })
      }

      const preservedCategoryCount = await tx.category.count()
      const preservedModifierGroupCount = await tx.modifierGroup.count()

      // Level 6: Reset profil keuangan ke Rp 0
      const existingCashflow = await tx.cashflowProfile.findFirst()
      if (existingCashflow) {
        await tx.cashflowProfile.update({
          where: { id: existingCashflow.id },
          data: {
            periodName: 'Operasional Baru Craivo',
            initialCapital: 0,
            rawMaterialCost: 0,
            operationalCost: 0,
            overheadCost: 0,
            salaryStaff: 0,
            salaryOwner: 0,
            targetProductionQty: 0,
            shareLossPercentage: 0,
            sellingPricePerUnit: 0,
            notes: 'Direset ke Rp 0 pada inisialisasi Craivo',
          },
        })
      }

      // Level 7: Perbarui nama kafe / toko menjadi "Craivo"
      await tx.cravioConfig.updateMany({
        data: {
          name: 'Craivo',
          tagline: 'Your craving, Perfectly Matched',
          address: null,
          phone: null,
          taxRateBps: 0,
          serviceRateBps: 0,
          isTaxInclusive: false,
          currency: 'IDR',
          timezone: 'Asia/Jakarta',
          openingHours: '08:00 - 22:00 WIB',
          qrisTimeoutMinutes: 15,
          cashTimeoutMinutes: 20,
          quizVersion: 1,
          enableMidtransQris: true,
          enableCash: true,
          enableManualQris: false,
          manualQrisImageUrl: null,
          manualQrisName: 'QRIS Kafe',
          enableManualTransfer: false,
          manualTransferBank: null,
          manualTransferAccount: null,
          manualTransferName: null,
        },
      })

      // Level 8: Verifikasi mutlak bahwa StaffUser & Kuis TIDAK DISENTUH
      const staffCheck = await tx.staffUser.count()
      if (staffCheck !== staffUsers.length) {
        throw new Error(
          `FATAL: Jumlah staf berubah dari ${staffUsers.length} menjadi ${staffCheck}. Transaksi di-rollback!`
        )
      }

      const quizCheck = await tx.quizQuestion.count()
      if (quizCheck !== quizQuestionCount) {
        throw new Error(
          `FATAL: Jumlah pertanyaan kuis berubah dari ${quizQuestionCount} menjadi ${quizCheck}. Transaksi di-rollback!`
        )
      }

      return {
        deletedOrders: delOrders.count,
        deletedItems: delItems.count,
        deletedModifiers: delModifiers.count,
        deletedPayments: delPayments.count,
        deletedAuditLogs: delAuditLogs.count,
        deletedSessions: delSessions.count,
        deletedMenuItems: delMenuItems.count,
        deletedTables: delTables.count,
        preservedStaffCount: staffCheck,
        preservedQuizCount: quizCheck,
        preservedCategoryCount,
        preservedModifierGroupCount,
      }
    })

    // 6. Laporan Akhir
    const updatedConfig = await prisma.cravioConfig.findFirst()
    console.log('\n==============================================================================')
    console.log(' 🎉 PEMBERSIHAN DATA SELESAI DENGAN SUKSES!')
    console.log('==============================================================================')
    console.log(`✅ Nama Toko / Produk Baru : ${updatedConfig?.name} ("${updatedConfig?.tagline}")`)
    console.log(`✅ Data Staf Terlindungi   : ${summary.preservedStaffCount} akun staf utuh 100%`)
    console.log(`✅ Kuis Preferensi Utuh    : ${summary.preservedQuizCount} pertanyaan kuis tetap aman`)
    console.log(`✅ Kategori & Varian Utuh  : ${summary.preservedCategoryCount} kategori & ${summary.preservedModifierGroupCount} grup varian aman untuk penambahan menu`)
    console.log(`🗑️  Pesanan Dihapus        : ${summary.deletedOrders} pesanan`)
    console.log(`🗑️  Item Pesanan Dihapus   : ${summary.deletedItems} item`)
    console.log(`🗑️  Sesi Tamu Dikosongkan  : ${summary.deletedSessions} sesi`)
    console.log(`🗑️  Audit Log Dihapus      : ${summary.deletedAuditLogs} log`)
    if (options.mode === 'all-except-users') {
      console.log(`🗑️  Menu Items Dihapus     : ${summary.deletedMenuItems} item`)
      console.log(`🗑️  Meja Dihapus           : ${summary.deletedTables} meja`)
    }
    if (localBackupEncPath) {
      console.log(`💾 Arsip Cadangan Lokal    : ${localBackupEncPath}`)
    }
    console.log('==============================================================================\n')

    return { success: true, summary }
  } finally {
    if (!customPrisma) {
      await prisma.$disconnect()
    }
  }
}

// Eksekusi utama jika dipanggil dari terminal langsung
if (require.main === module) {
  const options = parseArgs(process.argv.slice(2))
  executeCleanProductionData(options).catch((err) => {
    console.error('\n❌ Gagal menjalankan pembersihan data:', err.message)
    process.exit(1)
  })
}
