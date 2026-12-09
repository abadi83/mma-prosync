# Pengaturan Integrasi FinKami

Sebelum mengaktifkan formulir produksi, tambahkan `FINKAMI_ENCRYPTION_KEY` pada `/home/mma-prosync/.env.local`. Nilainya harus 32 byte acak dalam format hex (64 karakter); buat sekali dengan `openssl rand -hex 32` di sesi admin privat. Jangan menimpa nilai yang sudah dipakai atau memasukkannya ke Git. Restart aplikasi setelah konfigurasi awal agar Next.js memuatnya.

Admin ERP dapat membuka **Pengaturan → Integrasi FinKami**, memasukkan kunci API **Baca saja**, lalu klik **Uji & Simpan**. Server memeriksa akses toko Shopee / Mitra Mulia Abadi sebelum menyimpan. Tes akses baca tidak membuktikan kunci tidak memiliki izin tulis; pilih cakupan Baca saja saat membuat kunci di FinKami.

Kredensial API disimpan dengan AES-256-GCM di `~/.mma-prosync-secrets/finkami.enc` milik pengguna proses aplikasi. Simpan cadangan file dan kunci enkripsinya secara aman dan terpisah. Pertahankan pengguna proses dan direktori home saat deploy. Jika belum ada file terenkripsi, pratinjau masih membaca `FINKAMI_API_KEY` lama dari environment. Penggantian kunci melalui formulir tidak memerlukan restart dan tidak mengubah pesanan atau laporan.
