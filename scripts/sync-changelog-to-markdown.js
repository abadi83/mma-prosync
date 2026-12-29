#!/usr/bin/env node
/**
 * sync-changelog-to-markdown.js — hasilkan file CHANGELOG.md dari tabel
 * app_update_history (sumber kebenaran tetap database / History Aplikasi).
 *
 * Aman:
 *  - Default DRY-RUN: hanya mencetak hasil ke stdout. Pakai --apply untuk menulis file.
 *  - --apply membuat backup CHANGELOG.md lama ke CHANGELOG.md.bak sebelum menimpa.
 *  - Idempoten: setiap entri disertai komentar stabil <!-- key: ... --> sehingga
 *    sinkronisasi balik (sync-changelog-from-markdown.js) tidak membuat duplikat.
 *  - Bila DB tidak bisa diakses, skrip gagal tanpa menyentuh file apa pun.
 *
 * Usage:
 *   node scripts/sync-changelog-to-markdown.js            # dry-run, cetak ke layar
 *   node scripts/sync-changelog-to-markdown.js --apply    # tulis CHANGELOG.md
 *   node scripts/sync-changelog-to-markdown.js --apply --limit 100
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { renderMarkdown } = require('../app/lib/changelogMarkdown');

const REPO = path.join(__dirname, '..');
const OUT_FILE = path.join(REPO, 'CHANGELOG.md');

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
  const argv = process.argv.slice(2);
  const apply = argv.includes('--apply');
  const limitIdx = argv.indexOf('--limit');
  const limit = limitIdx !== -1 ? Math.max(1, parseInt(argv[limitIdx + 1], 10) || 200) : 200;
  const tokoId = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

  const pool = createPool();
  let rows = [];
  const buildSql = (withCommit) => `SELECT id, versi, tipe, judul, deskripsi, oleh, created_at, source_key${withCommit ? ', commit_hash' : ''}
         FROM app_update_history
        WHERE toko_id = $1
        ORDER BY created_at DESC, id DESC
        LIMIT $2`;
  try {
    try {
      const res = await pool.query(buildSql(true), [tokoId, limit]);
      rows = res.rows;
    } catch (err) {
      // 42703 = kolom tidak ada (mis. migrasi 032 belum dijalankan) → ulangi tanpa commit_hash.
      if (err.code !== '42703') throw err;
      const res = await pool.query(buildSql(false), [tokoId, limit]);
      rows = res.rows;
    }
  } catch (err) {
    console.error(`Gagal membaca app_update_history: ${err.message}`);
    console.error('Tidak ada file yang diubah.');
    process.exitCode = 1;
    return;
  } finally {
    await pool.end();
  }

  if (rows.length === 0) {
    console.log('Tidak ada entri history di database; file tidak diubah.');
    return;
  }

  const markdown = renderMarkdown(rows);

  if (!apply) {
    console.log(markdown);
    console.log(`\n🧪 DRY-RUN — ${rows.length} entri. Tidak ada file yang ditulis. Tambahkan --apply untuk menulis CHANGELOG.md.`);
    return;
  }

  if (fs.existsSync(OUT_FILE)) {
    fs.copyFileSync(OUT_FILE, `${OUT_FILE}.bak`);
    console.log(`🗄 Backup lama: ${path.basename(OUT_FILE)}.bak`);
  }
  fs.writeFileSync(OUT_FILE, markdown, 'utf-8');
  console.log(`✅ CHANGELOG.md dibuat dari ${rows.length} entri history.`);
}

if (require.main === module) {
  main();
}
module.exports = { main };

