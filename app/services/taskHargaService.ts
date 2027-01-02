import { query, queryRow } from '@/lib/db';

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

export interface TaskHarga {
  id: string;
  listingId: string | null;
  skuId: string | null;
  sku: string;
  namaProduk: string;
  tokoMpId: string | null;
  marketplace: string;
  tokoNama: string;
  hargaMp: number;
  hargaSistem: number;
  hargaRekomendasi: number;
  jenis: 'harga' | 'diskon';
  diskonTargetPersen: number;
  status: 'todo' | 'doing' | 'done' | 'skipped';
  assignedTo: string;
  assignedId: string | null;
  completedAt: string | null;
  completedBy: string | null;
  hargaFinal: number | null;
  sinkron: boolean;
  catatan: string;
  buktiUrl: string;
  createdAt: string;
}

const SELECT_TASK = `SELECT id, listing_id, sku_id, sku, nama_produk, toko_mp_id, marketplace, toko_nama,
  COALESCE(harga_mp,0) AS harga_mp, COALESCE(harga_sistem,0) AS harga_sistem,
  COALESCE(harga_rekomendasi,0) AS harga_rekomendasi, jenis, COALESCE(diskon_target_persen,0) AS diskon_target_persen,
  status, COALESCE(assigned_to,'') AS assigned_to,
  assigned_id, completed_at, completed_by, harga_final, sinkron, COALESCE(catatan,'') AS catatan,
  COALESCE(bukti_url,'') AS bukti_url, created_at
  FROM sku_price_task`;

function mapTask(r: any): TaskHarga {
  return {
    id: r.id,
    listingId: r.listing_id || null,
    skuId: r.sku_id || null,
    sku: r.sku || '',
    namaProduk: r.nama_produk || '',
    tokoMpId: r.toko_mp_id || null,
    marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '',
    hargaMp: Number(r.harga_mp || 0),
    hargaSistem: Number(r.harga_sistem || 0),
    hargaRekomendasi: Number(r.harga_rekomendasi || 0),
    jenis: (r.jenis === 'diskon' ? 'diskon' : 'harga') as TaskHarga['jenis'],
    diskonTargetPersen: Number(r.diskon_target_persen || 0),
    status: (['todo', 'doing', 'done', 'skipped'].includes(r.status) ? r.status : 'todo') as TaskHarga['status'],
    assignedTo: r.assigned_to || '',
    assignedId: r.assigned_id || null,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    completedBy: r.completed_by || null,
    hargaFinal: r.harga_final === null || r.harga_final === undefined ? null : Number(r.harga_final),
    sinkron: !!r.sinkron,
    catatan: r.catatan || '',
    buktiUrl: r.bukti_url || '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  };
}

/** Daftar semua task untuk toko ini. */
export async function getTasks(tokoId?: string): Promise<TaskHarga[]> {
  const { rows } = await query(
    `${SELECT_TASK} WHERE toko_id = $1 ORDER BY created_at DESC`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(mapTask);
}

/** Kandidat listing yang harganya belum sinkron (harga MP != harga_sistem). */
export interface KandidatSinkron {
  listingId: string;
  skuId: string;
  sku: string;
  namaProduk: string;
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  hargaMp: number;
  hargaSistem: number;
  tayang: boolean;
  sumber: string;
}

/** Daftar listing yang perlu di-update harganya (belum sinkron dengan harga sistem). */
export async function getSkuPerluUpload(tokoId?: string): Promise<KandidatSinkron[]> {
  const { rows } = await query(
    `SELECT l.id AS listing_id, l.sku_id, sm.sku, sm.nama AS nama_produk,
            l.toko_mp_id, t.marketplace, t.nama AS toko_nama,
            COALESCE(NULLIF(l.harga_manual,0), l.harga_real, 0) AS harga_mp,
            COALESCE(l.harga_sistem, 0) AS harga_sistem,
            l.tayang, l.sumber
       FROM sku_toko_listing l
       JOIN sku_master sm ON sm.id = l.sku_id
       JOIN marketplace_toko t ON t.id = l.toko_mp_id
      WHERE l.toko_id = $1
        AND l.tayang = TRUE
        AND l.sinkron = FALSE
        AND l.harga_sistem > 0
      ORDER BY sm.nama, t.marketplace, t.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    listingId: r.listing_id,
    skuId: r.sku_id,
    sku: r.sku,
    namaProduk: r.nama_produk || '',
    tokoMpId: r.toko_mp_id,
    marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '',
    hargaMp: Number(r.harga_mp || 0),
    hargaSistem: Number(r.harga_sistem || 0),
    tayang: r.tayang !== false,
    sumber: r.sumber || 'upload',
  }));
}

/**
 * Buat task dari daftar listing (konfirmasi user) → insert ke sku_price_task.
 * Masing-masing listing menjadi satu task (todo) bila belum ada task todo/doing.
 */
export async function konfirmasiTask(
  listingIds: string[],
  actor: { nama?: string; id?: string | null },
  tokoId?: string
): Promise<number> {
  const owner = tokoId || DEFAULT_TOKO;
  const ids = Array.isArray(listingIds) ? listingIds.filter(Boolean) : [];
  if (ids.length === 0) return 0;

  const { rows } = await query(
    `SELECT l.id AS listing_id, l.sku_id, sm.sku, sm.nama AS nama_produk,
            l.toko_mp_id, t.marketplace, t.nama AS toko_nama,
            COALESCE(NULLIF(l.harga_manual,0), l.harga_real, 0) AS harga_mp,
            COALESCE(l.harga_sistem, 0) AS harga_sistem
       FROM sku_toko_listing l
       JOIN sku_master sm ON sm.id = l.sku_id
       JOIN marketplace_toko t ON t.id = l.toko_mp_id
      WHERE l.toko_id = $1 AND l.id = ANY($2::uuid[])`,
    [owner, ids]
  );

  let dibuat = 0;
  for (const r of rows) {
    const ada = await queryRow(
      `SELECT id FROM sku_price_task WHERE toko_id = $1 AND listing_id = $2 AND status IN ('todo','doing') AND jenis = 'harga' LIMIT 1`,
      [owner, r.listing_id]
    );
    if (ada) continue;

    await query(
      `INSERT INTO sku_price_task
         (toko_id, listing_id, sku_id, sku, nama_produk, toko_mp_id, marketplace, toko_nama,
          harga_mp, harga_sistem, harga_rekomendasi, jenis, status, assigned_to, assigned_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,'harga','todo',$11,$12)`,
      [owner, r.listing_id, r.sku_id, r.sku, r.nama_produk, r.toko_mp_id, r.marketplace, r.toko_nama,
       Number(r.harga_mp), Number(r.harga_sistem), actor.nama || '', actor.id || null]
    );
    dibuat++;
  }
  return dibuat;
}

/* ── Task Diskon ─────────────────────────────────────────────────────────── */

/** Kandidat diskon: listing yang punya diskon_sistem tapi belum terpasang di MP. */
export interface KandidatDiskon {
  listingId: string;
  skuId: string;
  sku: string;
  namaProduk: string;
  tokoMpId: string;
  marketplace: string;
  tokoNama: string;
  diskonSistem: number;
  diskonTerpasang: number;
}

export async function getSkuPerluDiskon(tokoId?: string): Promise<KandidatDiskon[]> {
  const { rows } = await query(
    `SELECT l.id AS listing_id, l.sku_id, sm.sku, sm.nama AS nama_produk,
            l.toko_mp_id, t.marketplace, t.nama AS toko_nama,
            COALESCE(l.diskon_sistem,0) AS diskon_sistem,
            COALESCE(l.diskon_persen,0) AS diskon_persen
       FROM sku_toko_listing l
       JOIN sku_master sm ON sm.id = l.sku_id
       JOIN marketplace_toko t ON t.id = l.toko_mp_id
      WHERE l.toko_id = $1
        AND l.tayang = TRUE
        AND l.diskon_sistem > 0
        AND COALESCE(l.diskon_persen,0) <> l.diskon_sistem
      ORDER BY sm.nama, t.marketplace, t.nama`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    listingId: r.listing_id,
    skuId: r.sku_id,
    sku: r.sku,
    namaProduk: r.nama_produk || '',
    tokoMpId: r.toko_mp_id,
    marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '',
    diskonSistem: Number(r.diskon_sistem || 0),
    diskonTerpasang: Number(r.diskon_persen || 0),
  }));
}

/** Buat task diskon dari daftar listing (konfirmasi user). */
export async function konfirmasiTaskDiskon(
  listingIds: string[],
  actor: { nama?: string; id?: string | null },
  tokoId?: string
): Promise<number> {
  const owner = tokoId || DEFAULT_TOKO;
  const ids = Array.isArray(listingIds) ? listingIds.filter(Boolean) : [];
  if (ids.length === 0) return 0;

  const { rows } = await query(
    `SELECT l.id AS listing_id, l.sku_id, sm.sku, sm.nama AS nama_produk,
            l.toko_mp_id, t.marketplace, t.nama AS toko_nama,
            COALESCE(l.diskon_sistem,0) AS diskon_sistem
       FROM sku_toko_listing l
       JOIN sku_master sm ON sm.id = l.sku_id
       JOIN marketplace_toko t ON t.id = l.toko_mp_id
      WHERE l.toko_id = $1 AND l.id = ANY($2::uuid[]) AND l.diskon_sistem > 0`,
    [owner, ids]
  );

  let dibuat = 0;
  for (const r of rows) {
    const ada = await queryRow(
      `SELECT id FROM sku_price_task WHERE toko_id = $1 AND listing_id = $2 AND status IN ('todo','doing') AND jenis = 'diskon' LIMIT 1`,
      [owner, r.listing_id]
    );
    if (ada) continue;

    await query(
      `INSERT INTO sku_price_task
         (toko_id, listing_id, sku_id, sku, nama_produk, toko_mp_id, marketplace, toko_nama,
          harga_mp, harga_sistem, harga_rekomendasi, jenis, diskon_target_persen, status, assigned_to, assigned_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,0,0,'diskon',$9,'todo',$10,$11)`,
      [owner, r.listing_id, r.sku_id, r.sku, r.nama_produk, r.toko_mp_id, r.marketplace, r.toko_nama,
       Number(r.diskon_sistem), actor.nama || '', actor.id || null]
    );
    dibuat++;
  }
  return dibuat;
}



/** Mulai task (status -> doing, catat siapa). */
export async function startTask(taskId: string, actor: { nama?: string; id?: string | null }, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    `UPDATE sku_price_task SET status='doing', assigned_to=$1, assigned_id=$2, started_at=COALESCE(started_at,NOW()), updated_at=NOW()
      WHERE id=$3 AND toko_id=$4 AND status='todo'`,
    [actor.nama || '', actor.id || null, taskId, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}

/**
 * Selesaikan task + catat sinkron + riwayat.
 * Bila hargaFinal == harga_sistem → sinkron = TRUE, dan update listing.sinkron.
 */
export async function completeTask(
  taskId: string,
  input: { hargaFinal: number; catatan?: string; buktiUrl?: string },
  actor: { nama?: string; id?: string | null },
  tokoId?: string
): Promise<boolean> {
  const owner = tokoId || DEFAULT_TOKO;
  const t = await queryRow('SELECT * FROM sku_price_task WHERE id=$1 AND toko_id=$2', [taskId, owner]);
  if (!t) return false;

  const hargaFinal = Math.max(0, Number(input.hargaFinal) || 0);
  // Task diskon: hargaFinal diabaikan; sinkron dianggap tercapai bila dikonfirmasi selesai.
  const adalahDiskon = String(t.jenis) === 'diskon';
  const sinkron = adalahDiskon ? true : (hargaFinal > 0 && Number(t.harga_sistem) > 0 && hargaFinal === Number(t.harga_sistem));

  await query(
    `UPDATE sku_price_task
        SET status='done', completed_at=NOW(), completed_by=$1, completed_by_id=$2,
            harga_final=$3, sinkron=$4, catatan=$5, bukti_url=$6, updated_at=NOW()
      WHERE id=$7 AND toko_id=$8`,
    [actor.nama || '', actor.id || null, hargaFinal, sinkron, input.catatan || '', input.buktiUrl || '', taskId, owner]
  );

  if (t.listing_id) {
    if (adalahDiskon) {
      // Terapkan diskon target ke listing → tanda diskon sudah dipasang.
      await query(
        `UPDATE sku_toko_listing SET diskon_persen=$1, diskon_sistem=$1, sinkron=TRUE, updated_at=NOW() WHERE id=$2 AND toko_id=$3`,
        [Number(t.diskon_target_persen) || 0, t.listing_id, owner]
      );
    } else if (sinkron) {
      await query(
        `UPDATE sku_toko_listing SET sinkron=TRUE, harga_manual=$1, harga_real=$1, sumber_harga='manual', updated_at=NOW() WHERE id=$2 AND toko_id=$3`,
        [hargaFinal, t.listing_id, owner]
      );
    } else {
      await query(
        `UPDATE sku_toko_listing SET harga_manual=$1, sumber_harga='manual', updated_at=NOW() WHERE id=$2 AND toko_id=$3`,
        [hargaFinal, t.listing_id, owner]
      );
    }
  }

  await query(
    `INSERT INTO sku_price_history
       (toko_id, sku_id, sku, nama_produk, toko_mp_id, marketplace, toko_nama,
        harga_lama, harga_baru, harga_beli_saat, diubah_oleh, diubah_oleh_id, tanggal, sumber, task_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CURRENT_DATE,'task',$13)`,
    [owner, t.sku_id, t.sku, t.nama_produk, t.toko_mp_id, t.marketplace, t.toko_nama,
     Number(t.harga_mp), hargaFinal, Number(t.harga_sistem), actor.nama || '', actor.id || null, taskId]
  );

  return true;
}

/** Lewati task (skipped). */
export async function skipTask(taskId: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query(
    `UPDATE sku_price_task SET status='skipped', catatan=COALESCE(catatan,'Dilewati'), updated_at=NOW() WHERE id=$1 AND toko_id=$2`,
    [taskId, tokoId || DEFAULT_TOKO]
  );
  return (rowCount || 0) > 0;
}

/** Hapus task. */
export async function deleteTask(taskId: string, tokoId?: string): Promise<boolean> {
  const { rowCount } = await query('DELETE FROM sku_price_task WHERE id=$1 AND toko_id=$2', [taskId, tokoId || DEFAULT_TOKO]);
  return (rowCount || 0) > 0;
}

/** Riwayat perubahan harga. */
export async function getHistory(tokoId?: string): Promise<any[]> {
  const { rows } = await query(
    `SELECT id, sku, nama_produk, marketplace, toko_nama, harga_lama, harga_baru,
            harga_beli_saat, diubah_oleh, tanggal, sumber, task_id, created_at
       FROM sku_price_history WHERE toko_id = $1 ORDER BY created_at DESC LIMIT 500`,
    [tokoId || DEFAULT_TOKO]
  );
  return rows.map(r => ({
    id: r.id, sku: r.sku, namaProduk: r.nama_produk || '', marketplace: r.marketplace || '',
    tokoNama: r.toko_nama || '', hargaLama: Number(r.harga_lama || 0), hargaBaru: Number(r.harga_baru || 0),
    hargaBeliSaat: Number(r.harga_beli_saat || 0), diubahOleh: r.diubah_oleh || '',
    tanggal: r.tanggal, sumber: r.sumber || 'task', taskId: r.task_id || null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));
}

