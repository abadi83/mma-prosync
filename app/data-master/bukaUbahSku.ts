/**
 * Jembatan membuka form **✏️ Ubah SKU** (Master SKU) dari komponen lain.
 *
 * Dulu satu-satunya jalan mengubah produk adalah menggulir/ganti tab ke Master SKU,
 * mencari SKU-nya, lalu klik ✏️. Dengan event `data-master-ubah-sku` siapa pun bisa
 * membuka form ubah untuk satu SKU langsung — halaman Data Master yang memutuskan
 * (pindah ke tab 📦 SKU) dan SkuTab yang membuka formnya. Alur simpan tidak berubah.
 *
 * `detail.tabForm` (opsional) menentukan tab form yang langsung dibuka, mis.
 * `'harga'` dari daftar SKU marketplace saat yang perlu diperbaiki adalah harganya.
 */

/** Nama event global untuk membuka form Ubah SKU. */
export const EVENT_UBAH_SKU = 'data-master-ubah-sku';

/** Konfigurasi kejadian buka-form: identitas SKU + tab form awal. */
export interface DetailUbahSku {
  /** id SKU (uuid) — bentuk utama. */
  id?: string;
  /** Kode SKU; dipakai untuk mencari id bila `id` tidak tersedia. */
  sku?: string;
  /** Nama SKU; dipakai untuk mencari id bila `id` dan `sku` tidak tersedia. */
  nama?: string;
  /** Tab form yang langsung dibuka (default: Data Dasar). */
  tabForm?: string;
}

/** Kirim permintaan buka form Ubah SKU. Aman dipanggil di server (tidak melakukan apa pun). */
export function mintaUbahSku(detail: DetailUbahSku) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVENT_UBAH_SKU, { detail }));
  } catch {}
}
