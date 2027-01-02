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

## 1.9.12 — Task Harga: Jadikan Rekomendasi + Task Diskon

**Tipe:** fitur
**Oleh:** Tim MMA

Task Harga kini mendukung dua jenis tugas perubahan di marketplace:

- **🎯 Jadikan Rekomendasi** — di panel "Tayang di Marketplace" (Master SKU), tombol baru mengisi `harga_sistem` sebuah listing dengan **harga rekomendasi** (dihitung dari HPP + fee/pajak/operasional/target margin toko). Setelah itu listing muncul di **Perlu Harga** untuk dikonfirmasi menjadi task ubah harga.
- **🏷 Task Diskon** — untuk SKU yang sudah tayang, tetapkan **diskon target (%)** per SKU-toko. Diskon ini muncul di **Perlu Diskon**, dikonfirmasi jadi task "pasang diskon X% di MP". Saat user menyelesaikannya, diskon diterapkan & ditandai sinkron.
- **Margin per SKU per toko** tetap didukung (override `target_margin_override`) sehingga rekomendasi tiap toko bisa beda.
- Migrasi **`058_task_harga_rekomendasi_diskon.sql`** menambah `sku_price_task.jenis` (`harga`/`diskon`) & `diskon_target_persen`, serta `sku_toko_listing.diskon_sistem`. API `/api/task-harga` menambah aksi `jadikan-rekomendasi`, `set-diskon`, `konfirmasi-diskon`, dan `GET ?diskon=1` & `?rekomendasi=`.

<!-- key: rilis-1-9-12-task-harga-rekomendasi-diskon -->

## 1.9.11 — Task Harga pindah ke Database + alur konfirmasi & sinkron

**Tipe:** fitur
**Oleh:** Tim MMA

Task Perubahan Harga Jual kini **disimpan di database** (bukan lagi localStorage per-browser), sehingga semua user saling sinkron. Sumber kebenaran = harga per SKU per toko di `sku_toko_listing`.

- **Sumber toko baru:** Task Harga tidak lagi bergantung kolom teks lama `statusUploadToko`, melainkan data `sku_toko_listing` (harga MP vs harga sistem/rekomendasi).
- **Konfirmasi ke Task:** daftar SKU yang harganya **belum sinkron** (harga MP ≠ harga rekomendasi) tampil di tab **Perlu Update**. User mencentang lalu klik **Konfirmasi ke Task** untuk memasukkannya sebagai task.
- **Dua arah:** tombol **⚠ Konfirmasi ke Task** juga tersedia langsung di panel **Tayang di Marketplace** pada Master SKU.
- **Tanda Sinkron:** setelah user menyelesaikan task dengan harga final **sama** dengan rekomendasi sistem, task & listing ditandai **✅ Sinkron**; bila beda, harga final tetap dicatat (tidak sinkron).
- **Riwayat:** setiap perubahan harga dicatat di `sku_price_history` (siapa, kapan, lama → baru).
- Migrasi **`057_create_sku_price_task.sql`** menambah `sku_toko_listing.harga_sistem`, `sku_toko_listing.sinkron`, serta tabel `sku_price_task` & `sku_price_history`. API baru **`/api/task-harga`** (GET task/kandidat/riwayat, POST konfirmasi/start, PUT complete/skip, DELETE).

<!-- key: rilis-1-9-11-task-harga-database-sinkron -->

## 1.9.10 — Auto-tayang harga rekomendasi ke semua toko MP

**Tipe:** fitur
**Oleh:** Tim MMA

Saat membuat **SKU Bundling** atau menyimpan **SKU Varian**, harga jual per toko marketplace kini **terisi otomatis** dari rekomendasi sesuai setelan tiap toko (fee, pajak, operasional, target margin) — tidak perlu diisi manual satu per satu.

- Centang **"Auto-tayang ke semua toko MP"** (default aktif): sistem mengisi harga rekomendasi tiap toko ke listing marketplace (tabel `sku_toko_listing`) sehingga langsung siap dibandingkan naik/turun di Master SKU.
- Bila kolom **Harga Jual Baru** diisi, harga itu dipakai **seragam** untuk semua toko; bila dikosongkan, tiap toko memakai rekomendasinya sendiri.
- Rekomendasi harga per toko kini diambil dari **server** (membaca setelan `marketplace_toko` langsung), sehingga selalu tampil walau data toko belum termuat di halaman.
- Layar sukses menampilkan jumlah toko yang otomatis ditayangkan beserta harga rekomendasinya.

API `/api/sku-bundling` & `/api/sku-varian` menerima `autoTayang` (default true) dan mengembalikan `ditayangkan` (jumlah toko).

<!-- key: rilis-1-9-10-auto-tayang-harga-rekomendasi-mp -->

## 1.9.9 — SKU Bundling: buat SKU baru dari gabungan beberapa SKU komponen

**Tipe:** fitur
**Oleh:** Tim MMA

Tab baru **🎁 SKU Bundling** di Data Master untuk membuat **SKU BARU** dari gabungan beberapa SKU existing (mis. "PAKET Hemat Tukang Bangunan").

- **Kode SKU otomatis** berformat `BNDL-<kode1>+<kode2>+<kode3>` (prefix `BNDL-` + kode tiap komponen digabung `+`).
- **Pilih SKU komponen** — ketik/cari SKU existing; HPP tiap komponen mengikuti Harga Modal (harga beli) SKU tersebut otomatis.
- **Rekomendasi harga per toko** memakai setelan fee, pajak, operasional, dan target keuntungan tiap toko marketplace; bisa dipakai/diketik manual.
- **Task upload MP otomatis** — setelah SKU bundling dibuat, Task Harga untuk upload ke marketplace ikut dibuat agar muncul di tab 💲 Task Harga.
- **Tandai "sudah tayang"** per toko (mengisi `sku_toko_listing`) agar harga MP bisa dibandingkan dengan rekomendasi (naik/turun).
- **Badge 🎁 Bundling** menandai SKU ini di Daftar SKU (beda dengan 🔧 Produksi & 🔗 Varian).
- **Stok mengikuti induk** — SKU bundling memakai `tipe_stok = 'share'` dengan induk = komponen pertama; stok tidak dihitung per komponen.
- Migrasi **`056_create_sku_bundling.sql`** menambah kolom `sku_bundling`, `bundling_hash`. API baru **`/api/sku-bundling`** (GET daftar/rekomendasi, POST buat bundling, PUT tandai tayang).

<!-- key: rilis-1-9-9-sku-bundling -->

## 1.9.8 — SKU Varian: rekalkulasi HPP presisi & perbandingan harga jual lama vs baru

**Tipe:** fitur
**Oleh:** Tim MMA

Tab baru **🔗 SKU Varian** di Data Master untuk SKU yang merupakan **gabungan beberapa SKU** (mis. `DYT-003+MUYA-049+AO-4-B`). Fitur ini menghitung ulang HPP SKU yang sudah berlabel *share* menjadi lebih presisi, lalu membandingkan **harga jual lama vs baru** per toko marketplace.

- **Pilih SKU existing** — cari/filter SKU yang sudah berlabel `share` atau kodenya memuat `+` untuk diedit sebagai SKU Varian.
- **Komponen penyusun** — setiap komponen bisa berupa SKU induk maupun SKU Produksi; HPP-nya mengikuti harga beli terbaru SKU tersebut (dengan penanda ⚠️ bila harga bahan berubah sejak HPP dihitung).
- **Grup biaya lengkap** — SKU Komponen, **Packaging** (kardus/lakban/bubble wrap), Bahan Manual, dan Biaya Jasa.
- **Rekomendasi harga jual per toko** memakai setelan fee, pajak, operasional, dan target keuntungan tiap toko marketplace.
- **Perbandingan harga** — tampil **harga jual lama → baru** beserta **kenaikan/penurunan (Rp & %)** dan **laba bersih** untuk setiap toko.
- **Badge 🔗 Varian** menandai SKU Varian di Daftar SKU (bedakan dengan badge 🔧 Produksi).
- **Stok mengikuti induk** — SKU Varian memakai `tipe_stok = 'share'`, sehingga stok komponen tidak dihitung satu per satu di inventory.
- Migrasi **`055_create_sku_varian.sql`** menambah kolom `sku_varian`, `hpp_varian`, `varian_hash`, `harga_jual_lama`, dan `harga_jual_baru` pada `sku_master`. API baru **`/api/sku-varian`** (GET daftar/komponen/rekomendasi/existing, POST simpan).

<!-- key: rilis-1-9-8-sku-varian-rekalkulasi-hpp -->

## 1.9.7 — Tab Kategori: kelola Kategori & Sub Kategori + tandai resmi vs mentah

**Tipe:** fitur
**Oleh:** Tim MMA

Kategori & Sub Kategori kini punya **tab sendiri** di Data Master (**🏷️ Kategori**) supaya bisa dirapikan, bukan lagi hanya lewat form SKU.

- **Kategori Resmi** ditampilkan sebagai kartu dengan **penanda merah** (`● Resmi`) — inilah 14 kategori & 80 sub kategori dari database yang dipakai dropdown form SKU.
- **Tambah Kategori** baru dan **+ Sub Kategori** per kategori — langsung tersimpan ke database dan langsung ikut muncul di dropdown form SKU.
- **Hapus** kategori atau sub kategori lewat tombol 🗑️ / ✕ dengan konfirmasi. SKU yang memakai nama itu **tidak dihapus** (kategori tetap tersimpan sebagai teks), jadi aman.
- Bagian **⚠️ Kategori Mentah** menampilkan nilai kolom kategori hasil **upload Excel** yang belum terdaftar resmi (mis. `TOOLS`, `WATERING`, `DOORING`, `nan`), lengkap dengan **jumlah SKU**-nya. Tombol **Daftarkan** memindahkannya menjadi kategori resmi.
- Kolom **Kategori di tabel Master SKU** kini ikut menandai: kategori resmi tampil dengan latar **merah muda**, kategori mentah tampil biasa — memudahkan melihat mana yang belum dirapikan.
- API **`/api/kategori-sub`** diperluas: `GET ?mentah=1` (daftar kategori mentah), `POST` (tambah kategori / sub kategori), `DELETE ?id=…&jenis=sub` (hapus). `GET` & `PUT` lama tetap sama.

Untuk analisa barang nantinya: kategori & sub kategori resmi bisa dipakai sebagai acuan pengelompokan yang seragam.

<!-- key: rilis-1-9-7-tab-kategori-kelola-dan-tandai-resmi-mentah -->

## 1.9.6 — Filter Kategori di Master SKU

**Tipe:** fitur
**Oleh:** Tim MMA

**Master SKU** kini punya dropdown **Filter Kategori** di baris filter, supaya katalog ribuan SKU bisa dipersempit per kategori tanpa harus mengetik.

- Dropdown **Semua Kategori / <nama kategori>** berisi kategori yang benar-benar terpakai di data SKU (bukan seluruh 14 kategori baku), diurutkan menurut abjad.
- Pilihan kategori **digabung tanpa peka huruf besar/kecil** — nilai lama seperti `material dasar` dan `Material Dasar` tampil sebagai satu pilihan, dan penyaringan tetap mencocokkan keduanya.
- Pencarian teks (SKU / nama) dan filter lain (Relasi, Data MP, Tipe SKU, Harga) bisa dikombinasikan dengan filter kategori.
- Baris ringkasan di atas tabel ikut menyesuaikan, mis. **"12 dari 4700 SKU"**, dan halaman kembali ke halaman 1 setiap kali kategori diganti.
- Filter kategori **tidak menyentuh** data maupun alur simpan SKU — hanya menyaring tampilan tabel.

<!-- key: rilis-1-9-6-filter-kategori-master-sku -->

## 1.9.5 — Kategori & Sub Kategori jadi dropdown di form SKU (Master SKU lebih rapi)

**Tipe:** fitur
**Oleh:** Tim MMA

Isian **Kategori** di form Tambah/Ubah SKU sebelumnya teks bebas sehingga banyak yang kosong dan penulisannya tidak seragam. Sekarang tersedia daftar **kategori & sub kategori baku** yang bisa dipilih langsung.

- **Dropdown Kategori** di form Tambah/Ubah SKU (Master SKU) dan form SKU Produksi, berisi 14 kategori baku: Material Dasar, Besi dan Baja, Kayu dan Papan, Atap dan Plafon, Cat dan Finishing, Pipa dan Sanitasi, Listrik dan Lampu, Keramik dan Lantai, Paku/Baut/Pengikat, Aksesoris Pintu-Jendela-Furnitur, Lem dan Bahan Kimia, Alat Tukang Manual, Alat Listrik, Keselamatan Kerja.
- **Dropdown Sub Kategori** (baru, total 78 pilihan) otomatis mengikuti kategori yang dipilih dan ikut tersimpan di Master SKU. Ganti kategori → sub kategori dikosongkan agar tetap konsisten.
- Nilai lama yang **tidak ada di daftar tetap ditampilkan** sebagai teks bebas — tidak ada data yang hilang. Tombol **➕ Tambah Baru...** tetap ada untuk mengisi kategori di luar daftar.
- Kolom **Kategori** di tabel Master SKU kini menampilkan `Kategori › Sub Kategori`, dan **Detail SKU** menambah baris **Sub Kategori**.
- **Upload/Download Excel Master SKU** mengenal kolom **Sub Kategori** tepat setelah Kategori. File lama (tanpa kolom itu) tetap terbaca, dan impor yang tidak mengirim sub kategori **tidak menimpa** isian yang sudah ada.
- Endpoint baru **`GET/PUT /api/kategori-sub`** (+ migrasi `053`, `054`) menyimpan daftar kategori & sub kategori per toko.

Alur simpan SKU, HPP, harga, stok, dan laporan tidak berubah: kategori tetap disimpan sebagai teks (bukan foreign key), jadi tidak ada constraint baru yang bisa menggagalkan penyimpanan.

<!-- key: rilis-1-9-5-kategori-sub-kategori-master-sku -->

## 1.9.4 — Laporan Stok lebih rapi: scroll di atas, urut Stok/Nilai terbanyak, badge SKU Produksi

**Tipe:** update
**Oleh:** Tim MMA

Tabel **📦 Stok** di menu Laporan dirapikan agar tidak meluber ke samping dan lebih cepat dipakai untuk mencari produk paling banyak stoknya atau paling bernilai.

- **Scrollbar di ATAS tabel** — kolom paling kanan (Nilai & Proporsi) bisa dijangkau tanpa menggulir ke dasar tabel. Batang atas dan bawah selalu sinkron, dan hanya muncul bila tabel memang meluber.
- Tabel kini memakai **lebar kolom tetap + tinggi baris lebih ringkas** dan **header menempel (sticky)** saat digulir, sehingga tidak ada lagi kolom yang melebar tak terkendali.
- **Urutan** lewat menu pilihan: `Nama A–Z`, **Stok Terbanyak**, Stok Tersedikit, **Nilai Terbanyak**, Nilai Tersedikit.
- Filter cepat berbentuk tombol ringkas: **Semua**, **🔧 N SKU produksi**, **📦 SKU biasa**, dan **⚠ Menipis (N)** — bisa dikombinasikan dengan pencarian SKU/nama/kategori, plus tombol **✕ Reset filter**.
- **Badge 🔧 Produksi** kini tampil di bawah nama produk untuk SKU rakitan (HPP hasil hitung komponen terlihat saat kursor diarahkan), plus badge **⚠ Menipis** untuk stok di bawah minimum.
- Tabel dirender maksimum **300 baris** sekaligus agar tetap ringan untuk katalog ribuan SKU; bila lebih, muncul keterangan jumlah baris yang ditampilkan.
- Ekspor CSV laporan Stok menambah kolom **Tipe SKU** (Produksi / kosong) mengikuti data di tabel.

Perhitungan stok, HPP, dan nilai inventaris tidak berubah. API `GET /api/laporan-stok` hanya menambah kolom `skuProduksi`, `hppProduksi`, dan ringkasan `totalSkuProduksi`.

<!-- key: rilis-1-9-4-laporan-stok-rapi-urut-badge-produksi -->

## 1.9.3 — Laporan Stok: kode SKU tampil & bisa dicari

**Tipe:** update
**Oleh:** Tim MMA

Tab **📦 Stok** di menu **Laporan** kini menampilkan **kode SKU** dan bisa dicari langsung dari kode tersebut — sebelumnya kode SKU hanya dipakai untuk penyaringan di balik layar sehingga hasil filternya sulit dipastikan.

- Kolom **SKU** ditambahkan di kolom paling kiri tabel (huruf mono agar mudah dibaca, sama seperti Master SKU).
- Kotak pencarian kini berlabel **"🔍 Cari SKU / nama / kategori…"** dan menyaring ketiganya sekaligus (tidak peka huruf besar/kecil) — ketik sebagian kode pun langsung ketemu.
- Di samping kotak pencarian tampil jumlah hasil, mis. **"1 dari 2.500 SKU"**, dan tabel memberi pesan khusus bila kode SKU yang dicari tidak ada.
- Kolom baru **Selisih Opname** menampilkan selisih hasil stok opname terakhir per SKU (+ hijau = lebih, − merah = kurang) — data ini sudah tersedia tetapi belum pernah ditampilkan.
- SKU yang stoknya di bawah stok minimum diberi tanda **⚠ Menipis** dan angka stoknya berwarna merah.
- **Ekspor laporan Stok kini benar-benar berisi data** — dulu berkas ekspornya kosong. Header ekspor: `SKU, Produk, Kategori, Stok, HPP, Nilai (Rp), Selisih Opname`, sesuai baris yang tampil di tab Stok.

Tidak ada perubahan pada perhitungan stok, HPP, maupun nilai inventaris.

<!-- key: rilis-1-9-3-laporan-stok-sku-cari -->

## 1.9.2 — Form Ubah SKU tidak lagi freeze saat simpan / tutup

**Tipe:** perbaikan
**Oleh:** Tim MMA

Form **✏️ Ubah SKU** bisa terlihat *freeze*: tombol **Simpan/Update**, **Batal**, dan **✕** tidak bereaksi setelah produk diubah. Penyebabnya: saat form dibuka, foto SKU diambil lewat permintaan tanpa batas waktu; selama permintaan itu belum selesai, tombol-tombol tersebut dinonaktifkan — dan bila permintaannya menggantung, statusnya tidak pernah selesai.

- Tombol **Batal** dan **Simpan/Update** tidak lagi bergantung pada proses foto. Tombol Simpan langsung mengirim perubahan dan menampilkan **⏳ Menyimpan…** selama proses berjalan agar jelas sedang bekerja.
- Permintaan foto saat form dibuka kini punya **batas waktu** — bila lambat/gagal, data produk tetap tampil dan tombol langsung aktif kembali (tanpa pesan error yang mengganggu).
- Penyimpanan foto punya batas waktu sendiri dan **tidak menahan penutupan form**: data SKU sudah tersimpan lebih dulu, jadi form tetap tertutup walau foto gagal diunggah.
- Bila server menolak penyimpanan (mis. kode SKU sudah dipakai), pesan penyebabnya tampil di form dan tombol Simpan tetap bisa dipakai lagi — sebelumnya form hanya diam.
- Tombol Simpan dikunci saat proses berjalan agar tidak terkirim dua kali.

<!-- key: rilis-1-9-2-form-ubah-sku-tidak-freeze -->

## 1.9.1 — Edit Produk langsung dari laporan & pindah SKU tanpa menutup form

**Tipe:** update
**Oleh:** Tim MMA

Mengubah satu produk tidak lagi harus lewat daftar Master SKU dan menggeser kursor. Dari laporan di tab **📥 Upload Produk MP**, tombol **✏️ Edit Produk** pada baris yang bermasalah langsung membuka form **Ubah SKU** untuk produk itu — dengan tab **Harga** sudah aktif.

- Tombol **✏️ Edit Produk** tersedia di **📋 popup Detail SKU (Preview)**, **📊 Laporan Harga vs Target Margin**, **🔀 Laporan Sinkron Harga Jual vs Usulan MP**, panel **🏪 Tayang di Marketplace** (tombol **✏️ Produk** di tiap toko), dan panel **⚠️ SKU ada di Marketplace tapi BELUM terdaftar** (muncul bila kode SKU-nya sudah ada di Master SKU).
- Di popup **Detail SKU** tombol **✏️ Edit** ada di pojok kanan atas dan **✏️ Edit Produk** di footer bersama tombol Tutup — preview langsung berganti ke form Ubah SKU produk yang sama.
- Form terbuka langsung di tab **💰 Harga**, jadi angka yang perlu disesuaikan (Harga Jual / Diskon) sudah terlihat tanpa berpindah tab lagi.
- Navigasi cepat **◀ ▶** di judul form Ubah SKU memindahkan form ke produk sebelumnya/berikutnya pada halaman yang sedang ditampilkan — tanpa menutup form lalu mencari SKU lagi. Bisa juga dengan **Alt + ← / Alt + →**; judul menampilkan posisi (`SKU` dan `x/y`) agar tidak salah produk.
- Alur simpan, harga, HPP, dan pencatatan aktivitas tidak berubah — hanya jalan pintas menuju form yang sudah ada.

<!-- key: rilis-1-9-1-edit-produk-langsung-dan-navigasi-sku -->

## 1.9.0 — Preview & Ubah SKU lebih ringkas, SKU Produksi ditandai hitam-putih

**Tipe:** update
**Oleh:** Tim MMA

Jendela **Preview (Detail SKU)** dan **Ubah SKU** di Master SKU kini **lebih lebar** sehingga isinya tidak terlalu panjang ke bawah — saat digulir, judul dan tombol aksi tetap terlihat di atas/bawah.

- Kedua jendela memakai lebar layar yang lebih besar (`max-w-4xl`) dengan **header dan footer tetap** (*sticky*): judul, tombol ✕, dan tombol **Tutup / Simpan** selalu terjangkau tanpa harus menggulir kembali ke atas.
- Isi yang bisa digulir hanya bagian tengahnya, jadi navigasi tab (Data Dasar / Harga / Toko MP / Konten) tetap menempel di atas saat form diubah.
- Data dasar di Preview kini tersusun **2–4 kolom** mengikuti lebar layar, bukan lagi 2 kolom panjang.
- Klik di luar jendela Preview ikut menutupnya (sama seperti jendela lain di aplikasi).

**Penanda SKU Produksi**

- SKU rakitan diberi label **⚫ "🔧 SKU Produksi"** dengan **latar hitam dan tulisan putih** di Preview (Detail SKU), di form Ubah SKU (tab Data Dasar), dan di form SKU Produksi — jadi langsung terlihat bedanya dengan SKU biasa. Arahkan kursor ke label untuk melihat HPP.
- Panel **🧱 Komponen & Bahan** menampilkan rincian bahan Master, bahan manual, dan biaya jasa beserta qty × harga, subtotal, serta **total HPP** — tersedia di Preview popup maupun di tab **Data Dasar** saat mengubah SKU.
- Dari panel tersebut tersedia tombol menuju tab **🔧 SKU Produksi** untuk mengubah komponen & jasa, plus tombol **🔧 SKU Produksi** di footer Preview untuk SKU rakitan.
- Bila rincian komponen tidak bisa dimuat, panel tetap menampilkan HPP tersimpan terakhir agar informasinya tidak hilang.

Tidak ada perubahan pada alur simpan, harga, maupun perhitungan HPP yang sudah berjalan — hanya tampilan dan informasi tambahan.

<!-- key: rilis-1-9-0-preview-ubah-sku-dan-penanda-produksi -->

## 1.8.0 — SKU Produksi mudah dikenali & bahan bisa dicari

**Tipe:** fitur
**Oleh:** Tim MMA

- **Badge 🔧 Produksi di Daftar SKU** — SKU hasil rakitan kini punya label ungu "🔧 Produksi" di bawah namanya, bukan lagi emoji kecil di kolom kode, sehingga langsung terlihat bedanya dengan SKU biasa. Arahkan kursor ke badge untuk melihat HPP hasil hitung komponen.
- Header **Master SKU** menampilkan tombol ringkas **"🔧 N SKU produksi"** yang langsung menyaring daftar ke SKU produksi saat diklik (klik lagi untuk kembali ke semua tipe).
- **Pemilihan bahan Master SKU kini bisa dicari dengan mengetik** — bukan lagi dropdown panjang berisi ribuan SKU. Ketik kode atau nama bahan (mis. `kayu` atau `SKR`), semua kata harus cocok, lalu pilih dengan klik atau Enter. Navigasi ↑/↓ untuk berpindah, Esc untuk menutup, dan tombol ✕ untuk mengosongkan pilihan.
- Harga satuan & nama bahan tetap terisi otomatis dari Master SKU saat bahan dipilih, jadi HPP produksi langsung ikut terhitung.

<!-- key: rilis-1-8-0-sku-produksi-badge-cari-bahan -->

## 1.7.1 — Edit SKU Produksi benar-benar tersimpan

**Tipe:** perbaikan
**Oleh:** Tim MMA

Tombol **✏️ Edit** pada tab 🔧 **SKU Produksi** kini menyimpan perubahan ke SKU yang sudah ada. Sebelumnya form terbuka dan bisa diisi, tetapi penyimpanannya gagal sehingga SKU existing tidak bisa diubah.

- Perubahan identitas SKU Produksi (kode, nama, kategori, satuan) tersimpan pada toko yang sedang login — API `PUT /api/sku-master` dulu memakai toko default sehingga SKU milik toko lain selalu dibalas "SKU tidak ditemukan" (404).
- Daftar SKU (`GET /api/sku-master`) juga dibaca dari toko sesi, jadi SKU yang tampil di tab produksi dan form konsisten dengan toko yang dipakai menyimpan.
- Form mode ubah mengambil identitas SKU dari endpoint khusus satu SKU (`GET /api/sku-master?cek=<id>`) — lebih cepat dan tidak lagi mengunduh seluruh katalog.
- Ganti kode SKU ke kode milik SKU lain ditolak dengan pesan jelas (HTTP 409), bukan error database. Kode milik SKU yang sedang diubah tetap boleh dipakai.
- Cek duplikat tidak lagi menandai kode sendiri sebagai bentrok saat mode ubah (`?abaikan=<id>`), dan saran kode alternatif tidak menawarkan kode yang sedang dipakai SKU itu.
- Simpan ditahan sebentar selama kode SKU masih diperiksa, agar tidak lolos dengan hasil cek yang usang (indikator "⏳ Memeriksa kode…").
- Bila SKU yang akan diubah tidak bisa dimuat, form menampilkan pesan kesalahan alih-alih diam saja dengan kolom kosong.

<!-- key: rilis-1-7-1-edit-sku-produksi -->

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
