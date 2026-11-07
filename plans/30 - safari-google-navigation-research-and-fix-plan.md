# Riset dan Rencana Diagnosis Safari Membuka Google

Tanggal: 5 November 2026 (WIB)

Status: riset awal selesai; penyebab pada iPhone pengguna belum terkonfirmasi. Dokumen ini merencanakan diagnosis dan perbaikan. Belum ada perubahan aplikasi atau deployment dalam tahap ini.

## 1. Masalah dan batas kesimpulan

Pengguna melaporkan bahwa mengetik atau menempel alamat website di Safari berakhir di Google, pada perangkat dalam rentang iPhone 13–17. URL yang diberikan adalah `https://craivo-theta.vercel.app/`. Screenshot sebelumnya memperlihatkan halaman `google.co.id` dengan alamat pemesanan sebagai kueri pencarian.

Gejala ini harus dibedakan dari website yang sudah terbuka lalu gagal menjalankan JavaScript. Perbaikan `crypto.randomUUID` pada checkout sebelumnya tidak membuktikan atau menjelaskan penyebab navigasi ke Google.

Nomor model iPhone belum menunjukkan versi iOS/Safari. Hasil mengetuk tautan langsung, versi iOS yang terpasang, dan jejak navigasi dari perangkat terdampak masih belum tersedia.

## 2. Bukti yang diperiksa pada sesi riset ini

### Respons website publik

Permintaan HTTP dilakukan tanpa mengikuti redirect secara otomatis, lalu setiap header `Location` ditelusuri. Tiga identitas browser digunakan: Safari iPhone iOS 15.1, Safari iPhone iOS 18.0, dan Chrome desktop.

| Permintaan | Hasil pada ketiga identitas browser |
|---|---|
| `https://craivo-theta.vercel.app/` | `200`, tidak ada header `Location` |
| `http://craivo-theta.vercel.app/order?table=01` | `308` ke URL HTTPS pada domain yang sama |
| `https://craivo-theta.vercel.app/order?table=01` | `307` ke `/quiz?table=01` pada domain yang sama |
| `https://craivo-theta.vercel.app/quiz?table=01` | `200`, tidak ada header `Location` |

Ini menguji respons server terhadap header browser, bukan menjalankan Safari 15/18 asli. Pemeriksaan HTML sederhana tidak menemukan pola navigasi ke Google, tetapi bukan audit lengkap seluruh JavaScript yang dieksekusi.

### DNS publik

| Resolver | Rekaman A | Rekaman AAAA |
|---|---|---|
| Google Public DNS melalui HTTPS | `64.29.17.195`, `216.198.79.195` | Respons sukses, tanpa jawaban AAAA |
| Cloudflare melalui HTTPS | `64.29.17.67`, `216.198.79.67` | Respons sukses, tanpa jawaban AAAA |

Domain ditemukan oleh kedua resolver pada waktu pemeriksaan. Perbedaan alamat CDN bukan bukti salah konfigurasi. Hasil ini tidak mewakili resolver atau jaringan iPhone pengguna. Tidak adanya AAAA juga belum membuktikan masalah IPv6 pada perangkat.

### Kode aplikasi

- `next.config.ts`: tidak ditemukan konfigurasi redirect ke Google.
- `src/middleware.ts`: pengalihan staf menuju halaman internal; tidak ditemukan cabang khusus Safari menuju Google.
- `src/app/(customer)/order/route.ts`: tujuan valid adalah kuis; tujuan meja tidak valid adalah halaman status internal.
- Pencarian kode sumber tidak menemukan navigasi eksplisit ke Google. Penyebutan Google yang ditemukan antara lain pemuatan font.
- URL staging di `src/lib/server/qr-service.ts` dan halaman cetak dirangkai dari konfigurasi dengan penghapusan garis miring akhir. Validasi skema dan karakter tersembunyi belum dipusatkan. Ini area yang perlu diuji bila sumber URL berasal dari aplikasi, bukan bukti penyebab untuk URL publik yang diberikan pengguna.

Kesimpulan terverifikasi: pengalihan ke Google belum dapat direproduksi melalui pemeriksaan server di lingkungan pengujian. Belum ada dasar untuk menyatakan Safari pengguna sudah berfungsi atau pengguna salah memasukkan alamat.

## 3. Temuan dokumentasi resmi

1. Safari memakai kolom yang menerima URL maupun istilah pencarian. Karena itu, halaman hasil pencarian dapat berasal dari cara browser memproses masukan; screenshot saja belum menunjukkan siapa yang memulai navigasi. [Panduan Apple](https://support.apple.com/en-gb/guide/iphone/iph6297b394b/ios).
2. Apple menyarankan membandingkan jaringan, VPN, JavaScript, dan Private Relay untuk masalah website tidak termuat. Panduan ini tidak menyatakan bahwa Private Relay otomatis mengarahkan URL ke Google. [Apple Support](https://support.apple.com/en-us/102456).
3. Vercel menjelaskan bahwa gangguan DNS, jaringan lokal, atau penyedia internet dapat menghalangi akses deployment. Belum ada bukti domain ini diblokir pada jaringan pengguna. [Panduan konektivitas Vercel](https://vercel.com/kb/guide/troubleshooting-connectivity-issues).
4. Jejak halaman pada iPhone dapat diperiksa dengan Web Inspector melalui Mac yang terhubung. Ini lebih sesuai untuk mencari pemicu navigasi daripada hanya mengganti header browser. [Apple Developer](https://developer.apple.com/documentation/safari-developer-tools/inspecting-ios).
5. Vercel membedakan log runtime dan catatan permintaan CDN. Tidak adanya log fungsi saja tidak cukup untuk menyatakan permintaan tidak mencapai Vercel. [Dokumentasi log Vercel](https://vercel.com/docs/cli/logs).

## 4. Hipotesis yang akan diuji

| Hipotesis | Dasar saat ini | Bukti penentu |
|---|---|---|
| Safari memproses masukan sebagai pencarian | Screenshot berisi kueri URL di Google | Jejak navigasi langsung menuju `/search?q=...` tanpa permintaan navigasi dokumen ke domain aplikasi |
| Teks yang ditempel berbeda dari URL yang dimaksud | Sumber dan karakter clipboard belum diperiksa | Teks mentah mengandung spasi internal, karakter tersembunyi, tanda baca tambahan, atau tautan pencarian |
| DNS/jaringan/Private Relay menghambat akses | Termasuk jalur diagnosis resmi Apple/Vercel | URL yang sama gagal pada satu kondisi jaringan dan berhasil pada kondisi pembanding; didukung error DNS/TLS atau jejak koneksi |
| Ekstensi atau data tersimpan mengubah perilaku | Belum diuji pada perangkat pengguna | Perilaku berbeda pada profil/kondisi bersih, dengan satu variabel diubah setiap kali |
| Redirect atau script dari deployment tertentu | Tidak terlihat pada pemeriksaan server saat ini | Jejak menunjukkan respons redirect atau eksekusi script yang mengirim navigasi ke Google |

Urutan pengujian mengikuti kemudahan memperoleh bukti, bukan kepastian penyebab. Jangan menganggap DNS, Private Relay, atau clipboard sebagai penyebab sebelum hasil pembanding tersedia.

## 5. Rencana pelaksanaan

### Tahap A — Reproduksi pada perangkat terdampak

Gunakan satu iPhone yang konsisten gagal terlebih dahulu. Catat model, versi iOS, waktu WIB, jaringan, serta apakah Private Relay, VPN, dan ekstensi aktif. Pertahankan kondisi awal sebelum membersihkan data.

Bandingkan tindakan berikut pada tab baru:

| Tindakan | URL |
|---|---|
| Ketuk tautan langsung | `https://craivo-theta.vercel.app/` |
| Ketik lengkap lalu tekan Go/Buka | `https://craivo-theta.vercel.app/` |
| Tempel teks URL yang sama lalu tekan Go/Buka | `https://craivo-theta.vercel.app/` |
| Ketuk tautan pemesanan langsung | `https://craivo-theta.vercel.app/order?table=01` |
| Ketik/tempel tautan pemesanan lengkap | `https://craivo-theta.vercel.app/order?table=01` |

Untuk masing-masing, catat alamat tujuan akhir dan apakah website sempat terlihat. Simpan teks yang benar-benar ditempel, bukan hanya alamat yang diniatkan. Jangan menyertakan token pesanan, cookie, atau data login dalam bukti yang dibagikan.

Keluaran tahap A: kasus yang dapat diulang beserta perbedaan antara mengetuk, mengetik, dan menempel URL.

### Tahap B — Tentukan tempat navigasi berubah

1. Rekam navigasi Safari melalui Web Inspector pada perangkat yang gagal bila perangkat dan Mac tersedia. Periksa permintaan dokumen utama, header `Location`, dan pemicu navigasi JavaScript.
2. Cocokkan waktu uji dengan catatan permintaan CDN/edge Vercel yang tersedia pada akun. Periksa status, domain, jalur, serta aturan redirect atau firewall di dashboard. Akses dashboard/log tersebut belum diperiksa pada sesi ini.
3. Jika hanya ada navigasi pencarian Google dan tidak ada upaya membuka dokumen aplikasi, fokuskan pemeriksaan pada pemrosesan masukan, teks sumber, dan ekstensi.
4. Jika ada upaya koneksi tetapi gagal sebelum memperoleh respons, periksa DNS, TLS, dan jaringan. Jangan menyimpulkan jalur ini hanya dari tidak adanya log runtime.
5. Jika aplikasi atau edge mengirim pengalihan ke Google, identifikasi respons atau script pertama yang melakukannya.

Keluaran tahap B: satu diagnosis dengan bukti pemicu, atau daftar singkat bukti yang masih kurang. Jika belum terkonfirmasi, hentikan perubahan spekulatif pada aplikasi.

### Tahap C — Uji pembanding sesuai hasil tahap B

- Bandingkan Wi-Fi dengan seluler menggunakan URL lengkap yang sama.
- Bandingkan kondisi normal dengan tab privat serta kondisi ekstensi nonaktif. Pastikan status ekstensi benar-benar dicatat; jangan menganggap tab privat selalu mematikan semuanya.
- Bila masih relevan, bandingkan Private Relay/VPN aktif dan nonaktif sementara, satu per satu, kemudian pulihkan pengaturan semula.
- Bersihkan data khusus website hanya setelah bukti awal tersimpan dan pengaruhnya terhadap sesi pengguna dipahami. Jangan memulai dengan penghapusan seluruh riwayat Safari.
- Tambahkan satu perangkat iPhone lain untuk menentukan apakah hasil mengikuti versi iOS, jaringan, sumber tautan, atau profil Safari.

### Tahap D — Perbaikan terkecil berdasarkan penyebab terkonfirmasi

| Hasil diagnosis | Tindakan yang direncanakan |
|---|---|
| URL dari aplikasi tidak valid | Satukan validasi URL publik, pastikan skema HTTP(S), tolak karakter yang tidak sah, dan gunakan hasil yang sama untuk salin tautan, QR, ekspor, serta lembar cetak |
| Safari menjalankan pencarian sebelum website dihubungi | Perbaiki sumber tautan/panduan pembukaan yang terbukti memicunya; sediakan tautan HTTPS yang dapat diketuk dan QR valid. Kode website tidak dapat menjalankan perbaikan sebelum navigasi mencapai website |
| DNS, TLS, atau aturan Vercel bermasalah | Koreksi konfigurasi yang terbukti salah; bila masalah ada pada penyedia jaringan, kumpulkan bukti untuk dukungan penyedia. Pertimbangkan perubahan domain hanya setelah relevansinya terbukti |
| Ekstensi atau kondisi profil Safari | Tangani pengaturan yang terbukti menyebabkan masalah; dokumentasikan langkah khusus tanpa mewajibkan semua pelanggan mematikan fitur privasi |
| Redirect/script aplikasi bermasalah | Perbaiki aturan atau pemanggil sumbernya dan tambahkan regresi yang mereproduksi jalur gagal |

Tidak merencanakan perubahan SEO, sitemap, pergantian framework, atau pembelian domain sebagai solusi awal. Belum ada bukti hal tersebut menyelesaikan gejala navigasi ini.

### Tahap E — Kriteria selesai

- Kasus yang sebelumnya gagal berhasil pada iPhone yang sama, versi iOS yang sama, serta kondisi jaringan awal yang sama.
- URL beranda dan meja dapat dibuka dengan ketuk, ketik, dan tempel tanpa berakhir di pencarian Google.
- Nomor meja tetap terbawa ke kuis, menu, dan keranjang.
- Satu iPhone pembanding dan satu browser lain tetap berfungsi.
- Pengujian otomatis, pemeriksaan tipe, lint, dan build dijalankan bila ada perubahan kode. Jika hanya konfigurasi/perangkat yang berubah, verifikasi sesuai perubahan tersebut.
- Untuk perubahan produksi, verifikasi diulang setelah deployment. Keberhasilan lokal atau WebKit desktop tidak dinyatakan sebagai keberhasilan Safari pada perangkat pengguna.

## 6. Batas pekerjaan saat ini

Sesi ini hanya melakukan riset, pembacaan kode, pemeriksaan HTTP/DNS publik, dan penulisan rencana. Belum ada inspeksi langsung Safari pada iPhone pengguna, akses log/aturan akun Vercel, perubahan aplikasi, atau deployment. Penyebab final tetap terbuka sampai bukti dari kondisi gagal tersedia.
