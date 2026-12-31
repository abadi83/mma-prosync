import { query } from '@/lib/db';

interface StokItem {
  sku: string;
  nama: string;
  kategori: string;
  stok: number;
  hpp: number;
  nilai: number;
  stokMinimum: number;
  /** Nilai selisih opname TERAKHIR untuk SKU ini (0 bila belum pernah opname). */
  selisihOpnameTerakhir: number;
  /** TRUE bila SKU ini hasil produksi/rakitan (badge 🔧). */
  skuProduksi: boolean;
  /** HPP hasil hitung komponen + jasa (khusus SKU produksi). */
  hppProduksi: number;
}

export interface LaporanStokResponse {
  totalItem: number;
  totalNilai: number;
  totalStokMenipis: number;
  /** Jumlah SKU produksi/rakitan di laporan ini (untuk filter ringkas). */
  totalSkuProduksi: number;
  /** Tanggal sesi opname terakhir — penanda "seberapa segar" angka stok ini. */
  opnameTerakhir: string | null;
  /** Total nilai selisih dari sesi opname terakhir (shrinkage; minus = kurang). */
  nilaiSelisihOpnameTerakhir: number;
  items: StokItem[];
}

const DEFAULT_TOKO = 'a0a0a0a0-0000-0000-0000-000000000001';

/**
 * Laporan stok HARUS membaca sku_master (sumber yang sama dengan Inventory &
 * Stok Opname) supaya angka di tab Laporan benar-benar mengikuti hasil opname.
 *
 * Catatan: periode tidak memfilter stok (stok adalah posisi "saat ini"),
 * tetapi tanggal opname terakhir ikut ditampilkan sebagai konteks.
 */
export async function getLaporanStok(tokoId?: string, _periode?: string): Promise<LaporanStokResponse> {
  const tid = tokoId || DEFAULT_TOKO;

  const { rows: items } = await query(
    `SELECT sku, nama, COALESCE(kategori, '') AS kategori,
            COALESCE(stok, 0) AS stok, COALESCE(min_stok, 0) AS stok_minimum,
            COALESCE(NULLIF(harga_beli_baru, 0), NULLIF(harga_modal_lama, 0), 0) AS hpp,
            COALESCE(sku_produksi, FALSE) AS sku_produksi,
            COALESCE(hpp_produksi, 0) AS hpp_produksi
       FROM sku_master
      WHERE toko_id = $1 AND COALESCE(aktif, 1) = 1
      ORDER BY nama, sku`,
    [tid]
  );

  // Selisih opname terakhir per SKU + tanggal sesi terakhir
  const { rows: opnameRows } = await query(
    `SELECT i.sku, i.selisih, to_char(s.tanggal, 'YYYY-MM-DD') AS tanggal
       FROM stok_opname_item i
       JOIN stok_opname_sesi s ON s.id = i.sesi_id
      WHERE i.toko_id = $1
        AND s.id = (SELECT id FROM stok_opname_sesi WHERE toko_id = $1
                     ORDER BY tanggal DESC, created_at DESC LIMIT 1)`,
    [tid]
  ).catch(() => ({ rows: [] as any[] })); // tabel opname belum dimigrasi → laporan tetap jalan

  const selisihMap = new Map<string, number>();
  let opnameTerakhir: string | null = null;
  for (const r of opnameRows as any[]) {
    selisihMap.set(String(r.sku), Number(r.selisih || 0));
    if (!opnameTerakhir) opnameTerakhir = r.tanggal;
  }

  const mapped: StokItem[] = items.map((i: any) => {
    const stok = Number(i.stok || 0);
    const hpp = Number(i.hpp || 0);
    return {
      sku: i.sku,
      nama: i.nama || '',
      kategori: i.kategori || 'Umum',
      stok,
      hpp,
      nilai: stok * hpp,
      stokMinimum: Number(i.stok_minimum || 0),
      selisihOpnameTerakhir: selisihMap.get(String(i.sku)) || 0,
      skuProduksi: !!i.sku_produksi,
      hppProduksi: Number(i.hpp_produksi || 0),
    };
  });

  return {
    totalItem: mapped.length,
    totalNilai: mapped.reduce((sum, i) => sum + i.nilai, 0),
    totalStokMenipis: mapped.filter(i => i.stok < i.stokMinimum).length,
    totalSkuProduksi: mapped.filter(i => i.skuProduksi).length,
    opnameTerakhir,
    nilaiSelisihOpnameTerakhir: (opnameRows as any[]).reduce(
      (sum, r) => sum + Number(r.selisih || 0) * (mapped.find(m => m.sku === r.sku)?.hpp || 0),
      0,
    ),
    items: mapped,
  };
}
