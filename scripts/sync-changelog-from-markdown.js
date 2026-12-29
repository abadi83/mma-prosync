#!/usr/bin/env node
/**
 * sync-changelog-from-markdown.js — catat entri changelog dari file Markdown
 * (CHANGELOG.md dan docs/*.md) ke tabel app_update_history.
 *
 * Format yang dikenali (heading level 2 memulai satu entri):
 *
 *   ## 1.5.0 — Judul perubahan        (atau: ## [1.5.0] - 2026-01-02)
 *   Tipe: fitur                        (opsional: fitur|perbaikan|update)
 *   Oleh: Tim MMA                      (opsional)
 *   Sisa baris paragraf/bullet jadi deskripsi.
 *   <!-- key: kunci-stabil-bebas -->   (opsional, untuk kunci idempotensi)
 *
 * Aman:
 *  - Default DRY-RUN (tidak menulis apa pun). Pakai --apply untuk benar-benar insert.
 *  - Anti-duplikat lewat kolom source_key (unique parsial) + cek judul/deskripsi.
 *
 * Usage:
 *   node scripts/sync-changelog-from-markdown.js                 # dry-run (default)
 *   node scripts/sync-changelog-from-markdown.js --apply         # tulis ke DB
 *   node scripts/sync-changelog-from-markdown.js --apply --file CHANGELOG.md
 *   node scripts/sync-changelog-from-markdown.js --json          # keluaran JSON
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');
const { saveMarkdownEntries } = require('../app/lib/changelogDb');

const REPO = path.join(__dirname, '..');
const DEFAULT_FILES = ['CHANGELOG.md'];
const DEFAULT_DIRS = ['docs'];

/* ── Koneksi DB (pola sama dengan script lain di folder ini) ─────────────── */

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString) {
    return new Pool({
      connectionString,
      ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    });
  }
  return new Pool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'mma_prosync',
    user: process.env.DB_USER || 'mma_admin',
    password: process.env.DB_PASSWORD || 'mma_prosync_2024!',
  });
}


/* ── Parsing ─────────────────────────────────────────────────────────────── */

const HEADING = /^##\s+(.+?)\s*$/;
const BULLET = /^[-*+]\s+/;
// Dukung "Tipe:" polos maupun "**Tipe:** nilai" (bold markdown).
const TIPE_LINE = /^(?:\*\*|\*|__)?\s*Tipe\s*(?:\*\*|\*|__)?\s*:\s*(?:\*\*|\*|__)?\s*(.+?)\s*$/i;
const OLEH_LINE = /^(?:\*\*|\*|__)?\s*Oleh\s*(?:\*\*|\*|__)?\s*:\s*(?:\*\*|\*|__)?\s*(.+?)\s*$/i;
const KEY_COMMENT = /^<!--\s*key\s*:\s*(.+?)\s*-->$/i;
const VERSI_LEAD = /^\[?v?(\d+\.\d+(?:\.\d+)?)\]?\s*(?:[—–\-:|]\s*)?/i;
// Pemisah versi/judul yang mungkin tersisa (em-dash, en-dash, hyphen, titik dua).
const SEPARATOR_LEAD = /^[—–\-:|]+\s*/;

function normalizeTipe(raw) {
  const t = String(raw || '').toLowerCase();
  if (/fitur|feature|feat|baru/.test(t)) return 'fitur';
  if (/perbaikan|fix|bug|repair/.test(t)) return 'perbaikan';
  return 'update';
}
/**
 * Heading yang jelas bukan judul rilis (kata umum pada dokumen teknis).
 * Lapisan kedua setelah penanda struktural di `isReleaseEntry`.
 */
function isPlaceholder(title) {
  const clean = String(title || '').trim();
  return /^(perubahan|perbaikan|batasan|catatan|riwayat|history|catatan rilis|unreleased|tbd|todo|contoh|contoh entri|pemakaian|instalasi|ringkasan|keterangan|daftar isi)$/i.test(clean);
}



/**
 * Entri hanya dicatat bila berbentuk catatan rilis yang jelas, yaitu minimal salah satu:
 *  - heading punya nomor versi   ->  "## 1.5.0 — Judul"
 *  - komentar kunci eksplisit    ->  "<!-- key: nama-key -->"
 *
 * Penanda `Tipe:` sengaja TIDAK dipakai: baris itu mudah muncul di contoh dokumentasi.
 * Tanpa salah satu penanda di atas, heading hanyalah judul bagian dokumen biasa
 * (mis. "## Sumber kebenaran", "## Format entri Markdown") dan tidak jadi changelog.
 */
function isReleaseEntry({ versi, sourceKeyComment, judul }) {
  if (!String(judul || '').trim()) return false;
  if (isPlaceholder(judul)) return false;
  return Boolean(versi) || Boolean(String(sourceKeyComment || '').trim());
}

function parseMarkdown(rawText, relFile) {
  const lines = String(rawText || '').split(/\r?\n/);
  const chunks = [];
  let current = null;
  // Heading di dalam blok kode (``` atau ~~~) adalah contoh dokumentasi, bukan entri.
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue; // penanda fence & isi blok kode tidak pernah jadi bagian entri
    }
    if (inFence) continue;
    const h = line.match(HEADING);
    if (h) {
      if (current) chunks.push(current);
      current = { heading: h[1], line: i + 1, body: [] };
      continue;
    }
    if (current) current.body.push(line);
  }
  if (current) chunks.push(current);

  const entries = [];
  let skipped = 0;

  for (const chunk of chunks) {
    const heading = chunk.heading.replace(/^#+\s*/, '').trim();
    let versi = '';
    let judul = heading;
    const vm = heading.match(VERSI_LEAD);
    if (vm && vm[0]) {
      versi = vm[1];
      const rest = heading.slice(vm[0].length).trim();
      judul = rest
        .replace(SEPARATOR_LEAD, '')
        .replace(/^\[?\d{4}-\d{2}-\d{2}\]?\s*/, '')
        .replace(SEPARATOR_LEAD, '')
        .trim();
    }

    let tipe = '';
    let oleh = '';
    let sourceKeyComment = '';
    const descLines = [];

    for (const raw of chunk.body) {
      const line = raw.trim();
      if (!line) { descLines.push(''); continue; }
      const km = line.match(KEY_COMMENT);
      if (km) { sourceKeyComment = km[1]; continue; }
      if (line.startsWith('<!--')) continue;
      const tm = line.match(TIPE_LINE);
      if (tm) { tipe = tm[1]; continue; }
      const om = line.match(OLEH_LINE);
      if (om) { oleh = om[1]; continue; }
      descLines.push(line);
    }

    const judulFinal = (judul || '').trim();
    if (!isReleaseEntry({ versi, sourceKeyComment, judul: judulFinal })) { skipped++; continue; }

    const deskripsi = descLines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
    const sourceKey = sourceKeyComment
      ? `md:${relFile}:${sourceKeyComment}`
      : `md:${relFile}:${crypto.createHash('sha1').update(`${judulFinal}|${deskripsi}`).digest('hex').slice(0, 16)}`;

    entries.push({
      versi: versi ? `v${versi.replace(/^v/i, '')}` : '',
      tipe: normalizeTipe(tipe || judulFinal),
      judul: judulFinal.slice(0, 255),
      deskripsi,
      oleh: (oleh || '').slice(0, 100),
      sourceKey: sourceKey.slice(0, 160),
      file: relFile,
      line: chunk.line,
    });
  }

  return { entries, skipped };
}

function collectFiles(explicitFile) {
  const files = [];
  if (explicitFile) {
    const abs = path.resolve(REPO, explicitFile);
    if (fs.existsSync(abs)) files.push(abs);
    return files;
  }
  for (const f of DEFAULT_FILES) {
    const abs = path.join(REPO, f);
    if (fs.existsSync(abs)) files.push(abs);
  }
  for (const d of DEFAULT_DIRS) {
    const absDir = path.join(REPO, d);
    if (!fs.existsSync(absDir)) continue;
    for (const name of fs.readdirSync(absDir)) {
      if (name.toLowerCase().endsWith('.md')) files.push(path.join(absDir, name));
    }
  }
  return files;
}

/* ── Main ────────────────────────────────────────────────────────────────── */

async function main() {
  const argv = process.argv.slice(2);
  const apply = argv.includes('--apply');
  const asJson = argv.includes('--json');
  const fileIdx = argv.indexOf('--file');
  const explicitFile = fileIdx !== -1 ? argv[fileIdx + 1] : '';

  const files = collectFiles(explicitFile);
  if (files.length === 0) {
    console.log('Tidak ada file Markdown changelog yang ditemukan (CHANGELOG.md / docs/*.md).');
    return;
  }

  const parsed = [];
  for (const abs of files) {
    const rel = path.relative(REPO, abs).replace(/\\/g, '/');
    let text = '';
    try { text = fs.readFileSync(abs, 'utf-8'); } catch (e) {
      console.error(`⚠ Gagal baca ${rel}: ${e.message}`);
      continue;
    }
    const { entries, skipped } = parseMarkdown(text, rel);
    if (skipped && !asJson) console.log(`· ${rel}: ${entries.length} entri, ${skipped} heading dilewati`);
    parsed.push(...entries);
  }

  if (parsed.length === 0) {
    console.log('Tidak ada entri changelog yang bisa dicatat dari Markdown.');
    return;
  }

  const tokoId = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';

  if (!apply) {
    console.log('');
    console.log(`🧪 DRY-RUN — ${parsed.length} entri terbaca, TIDAK ada yang ditulis ke DB.`);
    for (const e of parsed) {
      console.log(`  [${e.tipe}] ${e.versi || '(tanpa versi)'} ${e.judul}  <- ${e.file}:${e.line}`);
    }
    console.log('');
    console.log('Jalankan ulang dengan --apply untuk menulis ke tabel app_update_history.');
    if (asJson) console.log(JSON.stringify({ apply: false, entries: parsed }, null, 2));
    return;
  }

  const pool = createPool();
  let result;
  try {
    result = await saveMarkdownEntries(
      parsed,
      tokoId,
      (sql, params) => pool.query(sql, params),
      (msg) => console.error(`✖ ${msg}`)
    );
  } finally {
    await pool.end();
  }

  const { added, skippedDup, failed } = result;
  console.log(`✅ Markdown -> History: ${added} baru, ${skippedDup} duplikat dilewati, ${failed} gagal.`);
  if (asJson) console.log(JSON.stringify({ apply: true, added, skippedDup, failed, errors: result.errors }, null, 2));
  if (failed) throw new Error('Sebagian entri gagal dicatat; jalankan ulang.');
}

module.exports = { parseMarkdown, collectFiles, normalizeTipe, isPlaceholder, isReleaseEntry, main };

if (require.main === module) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}

