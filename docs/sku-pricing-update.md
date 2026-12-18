# Pricing SKU — simulasi dampak perubahan modal

## Perubahan
- Simpan patokan modal, harga jual, harga diskon, dan persentase diskon dari database saat **Simpan setelan saja**.
- Bandingkan laba pada patokan dengan estimasi memakai modal dan harga formulir sekarang.
- Pilih rekomendasi mempertahankan laba rupiah, keuntungan terhadap modal, atau margin penjualan.
- Patokan SKU lama tanpa harga tidak direkonstruksi; pengguna perlu mencatat setelan baru.

## Alur yang dipertahankan
Purchasing memperbarui modal SKU melalui jalur lama. Simulasi hanya membaca modal itu; tidak menulis modal, stok, harga jual, atau transaksi pembelian. Setelan baru mengganti patokan terakhir secara eksplisit. Rekomendasi tidak diterapkan otomatis dan belum membuat Task Harga.

## Batasan
Tahap ini masih per SKU, bukan harga per toko. Harga per toko, riwayat patokan lengkap, dan integrasi Task Harga belum diimplementasikan. Perubahan modal pada editor yang sedang terbuka tidak otomatis mengganti draft; buka ulang SKU setelah pembelian tersinkron. Biaya tetap diasumsikan per unit; biaya per pesanan harus diperiksa terpisah.

## History Aplikasi
Gunakan isi commit sebagai catatan Markdown melalui skrip sinkronisasi changelog saat deploy. Berkas ini bukan bukti sudah ter-deploy atau sudah tercatat di database History.
