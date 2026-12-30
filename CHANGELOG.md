# Changelog — MMA ProSync

> Berkas ini berisi riwayat perubahan aplikasi dalam format Markdown.
> **Sumber kebenaran tetap menu Pengaturan → History Aplikasi** (tabel `app_update_history`).
>
> Dua arah sinkronisasi (keduanya idempoten — aman dijalankan berulang):
> - **History Aplikasi → Markdown:** `npm run changelog:md:write` (menulis `CHANGELOG.md` dari DB).
> - **Markdown → History Aplikasi:** `npm run changelog:preview` (dry-run) lalu `npm run changelog:sync` (tulis ke DB).
>
> Menambah versi baru: salin blok di bawah, ganti nomor versi & isinya. Minimal satu
> heading `##` dengan judul. Baris `**Tipe:**` boleh `fitur`, `perbaikan`, atau `update`.
> Komentar `<!-- key: ... -->` dipakai agar tidak terjadi duplikat saat sinkron ulang —
> biarkan apa adanya bila tidak perlu.

## 1.7.0 — SKU Produksi siap dipakai

**Tipe:** fitur
**Oleh:** Tim MMA

Tab **🔧 SKU Produksi** di Data Master kini berfungsi penuh: produk rakitan dihitung HPP-nya dari komponen bahan (Master SKU atau bahan manual) ditambah biaya jasa, lalu direkomendasikan harga jual per toko marketplace sesuai setelan fee & target margin.

- Form SKU Produksi bisa dibuka, disimpan, dan diubah — sebelumnya form tidak pernah tampil sehingga data tidak bisa dibuat sama sekali.
- Membuat SKU produksi tidak lagi berisiko menimpa SKU lama: kode yang sudah dipakai ditolak (HTTP 409), bukan di-upsert. Ini mencegah harga jual dan stok SKU lama terhapus menjadi 0.
- Hapus SKU produksi kini benar untuk semua toko (sebelumnya hanya berhasil pada toko default), lengkap dengan dialog konfirmasi.
- SKU yang masih dipakai sebagai bahan SKU produksi lain tidak bisa dihapus — HPP produksi tetap punya acuan harga.
- Badge ⚠️ menandai SKU produksi yang HPP-nya perlu ditinjau karena harga atau jumlah bahan berubah sejak terakhir dihitung (dideteksi lewat `komponen_hash`).
- Saran kode alternatif saat kode SKU bentrok tidak lagi menumpuk suffix (mis. `X-RAKIT` tidak lagi menghasilkan `X-RAKIT-COATING`), dan karakter `%` / `_` pada kode tidak lagi diperlakukan sebagai wildcard pencarian.
- Tab **SKU** menampilkan badge 🔧 beserta HPP produksi dan menyediakan filter tipe SKU (Produksi / Biasa).
- Migrasi `049_create_sku_komponen.sql` dan `050_add_sku_produksi_kolom.sql` menambah tabel komponen serta kolom `sku_produksi`, `hpp_produksi`, dan `komponen_hash`.

<!-- key: rilis-1-7-0-sku-produksi -->

## 1.5.0 — History Aplikasi tercatat otomatis

**Tipe:** fitur
**Oleh:** Sistem (markdown)

- Sinkronisasi changelog dari commit git kini menulis marker ke commit terbaru (sebelumnya marker bisa tertinggal di commit lama sehingga rentang commit diperiksa berulang).
- Marker yang sudah tidak ada di repo (repo di-clone ulang / history ditulis ulang) terdeteksi otomatis dan diganti rentang `n` commit terakhir, bukan gagal.
- Tersedia sinkronisasi dua arah Markdown ↔ History Aplikasi:
  - `scripts/sync-changelog-from-markdown.js` — membaca `CHANGELOG.md` dan `docs/*.md`, default **dry-run**, `--apply` untuk menulis ke database. Anti-duplikat lewat kolom `source_key` (migrasi 038) serta cek judul+deskripsi.
  - `scripts/sync-changelog-to-markdown.js` — menghasilkan `CHANGELOG.md` dari tabel `app_update_history`, backup otomatis ke `CHANGELOG.md.bak`, dan aman bila DB tidak dapat diakses (tidak mengubah file).
- `deploy.ps1` menjalankan sinkronisasi Markdown setelah sinkronisasi commit; kegagalannya tidak menggagalkan deploy (hanya peringatan).
- Marker runtime `.changelog-marker` dan `.changelog-markdown-marker` diabaikan git.

<!-- key: rilis-1-5-0-history-otomatis -->

## 1.4.1 — Kalkulator Harga Jual memperhitungkan Diskon

**Tipe:** update
**Oleh:** Tim MMA

Kalkulator harga jual kini punya input Diskon (%): harga jual otomatis dinaikkan supaya setelah diskon keuntungan bersih tetap sesuai target (potongan marketplace + biaya tetap diperhitungkan). Ada info peringatan berapa sisa keuntungan jika harga jual tidak dinaikkan.

<!-- key: rilis-1-4-1-kalkulator-diskon -->

## 1.4.0 — Harga Discount di Master Data SKU

**Tipe:** fitur
**Oleh:** Tim MMA

Kolom Diskon (%) dan Harga Discount di master data SKU. Harga discount otomatis dihitung dari Harga Jual − Diskon%, dan tetap bisa di-override manual. Tampil di form, tabel, dan detail SKU.

<!-- key: rilis-1-4-0-harga-discount -->

## 1.3.0 — Scan barcode dan QR di Inventory

**Tipe:** fitur
**Oleh:** Tim MMA

Pemindaian barcode/QR untuk pencarian SKU cepat di halaman Inventory.

<!-- key: scan-barcode-inventory -->
