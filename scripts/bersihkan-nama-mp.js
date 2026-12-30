#!/usr/bin/env node
/**
 * bersihkan-nama-mp.js — perbaiki `nama_mp` pada sku_toko_listing yang berisi
 * ID angka (bukan nama produk), akibat parser versi lama.
 *
 * Sumber nama pengganti (berurutan):
 *   1. sku_master.nama  (nama produk di Master SKU)
 *   2. NULL             (dikosongkan bila master tidak punya nama)
 *
 * AMAN:
 *  - Default DRY-RUN: tidak mengubah apa pun.
 *  - Hanya menyentuh baris yang namanya HANYA berisi angka (regex ^[0-9]+$).
 *  - Tidak menyentuh SKU, harga, laba, atau status tayang.
 *
 * Usage:
 *   node scripts/bersihkan-nama-mp.js              # dry-run (lihat dampak)
 *   node scripts/bersihkan-nama-mp.js --apply      # benar-benar ubah
 */
const { Pool } = require('pg');

const DEFAULT_TOKO = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';
const APPLY = process.argv.includes('--apply');

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString) {
    return new Pool({ connectionString, ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined });
  }
  return new Pool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'mma_prosync',
    user: process.env.DB_USER || 'mma_admin',
    password: process.env.DB_PASSWORD || 'mma_prosync_2024!',
  });
}

async function main() {
  const tokoId = DEFAULT_TOKO;
  const pool = createPool();

  try {
    // Ringkasan dampak per toko
    const ringkas = await pool.query(
      `SELECT k.marketplace, k.nama AS toko,
              COUNT(*)::int AS kotor,
              COUNT(sm.nama) FILTER (WHERE COALESCE(sm.nama,'') <> '')::int AS bisa_diperbaiki
         FROM sku_toko_listing l
         JOIN marketplace_toko k ON k.id = l.toko_mp_id
         LEFT JOIN sku_master sm ON sm.id = l.sku_id
        WHERE l.toko_id = $1 AND l.nama_mp ~ '^[0-9]+$'
        GROUP BY k.marketplace, k.nama
        ORDER BY k.marketplace, k.nama`,
      [tokoId]
    );

    if (ringkas.rows.length === 0) {
      console.log('✅ Tidak ada nama_mp yang hanya berisi angka. Tidak ada yang perlu dibersihkan.');
      return;
    }

    console.log('');
    console.log('=== DAMPAK PEMBERSIHAN ===');
    let totalKotor = 0;
    let totalBisa = 0;
    for (const r of ringkas.rows) {
      totalKotor += r.kotor;
      totalBisa += r.bisa_diperbaiki;
      console.log(`  ${r.marketplace} - ${r.toko}: ${r.kotor} baris | bisa diperbaiki: ${r.bisa_diperbaiki}`);
    }
    console.log(`  ─────────────────────────────────────────────`);
    console.log(`  TOTAL: ${totalKotor} baris | bisa diperbaiki: ${totalBisa}`);

    // Contoh 5 baris
    const contoh = await pool.query(
      `SELECT l.sku_mp, l.nama_mp, sm.nama AS nama_baru
         FROM sku_toko_listing l
         LEFT JOIN sku_master sm ON sm.id = l.sku_id
        WHERE l.toko_id = $1 AND l.nama_mp ~ '^[0-9]+$'
        LIMIT 5`,
      [tokoId]
    );
    console.log('');
    console.log('=== CONTOH ===');
    contoh.rows.forEach(x => {
      console.log(`  ${x.sku_mp}: "${x.nama_mp}" → "${x.nama_baru || '(kosongkan)'}"`);
    });

    if (!APPLY) {
      console.log('');
      console.log('🧪 DRY-RUN — tidak ada yang diubah.');
      console.log('   Jalankan ulang dengan --apply untuk memperbaiki.');
      return;
    }

    // Jalankan perbaikan
    console.log('');
    const hasil = await pool.query(
      `UPDATE sku_toko_listing l
          SET nama_mp = COALESCE(NULLIF(sm.nama, ''), ''),
              updated_at = NOW()
         FROM sku_master sm
        WHERE l.sku_id = sm.id
          AND l.toko_id = $1
          AND l.nama_mp ~ '^[0-9]+$'
        RETURNING l.id`,
      [tokoId]
    );
    console.log(`✅ DIPERBAIKI: ${hasil.rowCount} baris nama_mp`);

    // Verifikasi
    const sisa = await pool.query(
      `SELECT COUNT(*)::int n FROM sku_toko_listing
        WHERE toko_id = $1 AND nama_mp ~ '^[0-9]+$'`,
      [tokoId]
    );
    console.log(`   Sisa yang masih hanya angka: ${sisa.rows[0].n}`);
  } finally {
    await pool.end();
  }
}

main().catch(e => { console.error('Gagal:', e.message); process.exit(1); });
