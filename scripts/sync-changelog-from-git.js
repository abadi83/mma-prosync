#!/usr/bin/env node
/**
 * sync-changelog-from-git.js — catat otomatis commit baru ke app_update_history.
 * Dipanggil di VPS setelah git pull. Membaca git log sejak marker terakhir,
 * mengklasifikasikan tipe dari prefix commit (feat:/fix:/lain), dan insert
 * entri changelog dengan `otomatis = true` + `commit_hash` (anti-duplikat).
 *
 * Usage: node scripts/sync-changelog-from-git.js
 * Env opsional:
 *   CHANGELOG_BOOTSTRAP_LIMIT  jumlah commit yang diproses bila marker belum ada (default 50)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { Pool } = require('pg');

const MARKER = path.join(__dirname, '..', '.changelog-marker');
const BOOTSTRAP_LIMIT = /^\d+$/.test(process.env.CHANGELOG_BOOTSTRAP_LIMIT || '')
  ? Number(process.env.CHANGELOG_BOOTSTRAP_LIMIT)
  : 50;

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

function readMarker() {
  try { return fs.readFileSync(MARKER, 'utf-8').trim(); } catch { return ''; }
}
function writeMarker(hash) {
  fs.writeFileSync(MARKER, hash + '\n');
}

/** Apakah sebuah hash commit valid & masih ada di repo ini. */
function isValidCommit(cwd, hash) {
  if (!/^[0-9a-f]{7,40}$/i.test(hash || '')) return false;
  try {
    execFileSync('git', ['cat-file', '-e', hash + '^{commit}'], { cwd, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function classify(msg) {
  const m = msg.toLowerCase();
  if (m.startsWith('feat:') || m.startsWith('feat(') || m.includes('fitur')) return 'fitur';
  if (m.startsWith('fix:') || m.startsWith('fix(') || m.includes('perbaikan') || m.includes('bug')) return 'perbaikan';
  return 'update';
}

function stripPrefix(msg) {
  return msg
    .replace(/^(feat|fix|chore|refactor|perf|docs|style|test)(\([^)]*\))?:\s*/i, '')
    .trim();
}


async function main() {
  const repo = path.join(__dirname, '..');
  const rawMarker = readMarker();
  // Marker bisa basi (repo di-clone ulang / history ditulis ulang). Bila hash-nya tidak
  // ada lagi di repo, mulai dari BOOTSTRAP_LIMIT commit terakhir agar tidak error.
  const markerValid = rawMarker ? isValidCommit(repo, rawMarker) : false;
  if (rawMarker && !markerValid) {
    console.log('Marker ' + rawMarker.slice(0, 7) + ' tidak ditemukan di repo; mulai dari ' + BOOTSTRAP_LIMIT + ' commit terakhir.');
  }

  const fmt = '%H%x00%s%x00%b';
  const args = markerValid
    ? ['log', rawMarker + '..HEAD', '--pretty=format:' + fmt, '-z', '--no-merges']
    : ['log', '-' + BOOTSTRAP_LIMIT, '--pretty=format:' + fmt, '-z', '--no-merges'];

  const out = execFileSync('git', args, { cwd: repo, encoding: 'utf-8' });

  const fields = out.split('\x00');
  const commits = [];
  for (let i = 0; i + 2 < fields.length; i += 3) {
    const hash = fields[i];
    const subject = fields[i + 1];
    const body = fields[i + 2];
    if (hash && subject) commits.push({ hash, subject, body: (body || '').trim() });
  }

  if (commits.length === 0) {
    console.log('Tidak ada commit baru untuk dicatat.');
    return;
  }

  // git log mengembalikan urutan terbaru -> terlama. Simpan HEAD (commit terbaru)
  // SEBELUM array di-reverse, supaya marker selalu menunjuk ke commit paling baru.
  const latest = commits[0].hash;

  const tokoId = process.env.DEFAULT_TOKO_ID || 'a0a0a0a0-0000-0000-0000-000000000001';
  let versi = '';
  try { versi = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf-8')).version || ''; } catch {}

  const pool = createPool();
  let added = 0;
  let failed = 0;
  // Kolom commit_hash baru ada setelah migrasi 032. Bila belum ada, fallback ke cek
  // judul+deskripsi supaya tidak gagal total namun tetap menghindari duplikat.
  let hasCommitHash = true;

  for (const c of commits.slice().reverse()) { // salin array; urutan lama -> baru agar tampil rapi
    const judul = stripPrefix(c.subject).slice(0, 255) || c.subject;
    const tipe = classify(c.subject);
    const deskripsi = (c.body || '').trim().slice(0, 1000);

    try {
      const exist = hasCommitHash
        ? await pool.query('SELECT 1 FROM app_update_history WHERE commit_hash = $1 LIMIT 1', [c.hash])
        : await pool.query(
            "SELECT 1 FROM app_update_history WHERE judul = $1 AND COALESCE(deskripsi, '') = $2 LIMIT 1",
            [judul, deskripsi]
          );

      if (exist.rows.length === 0) {
        await pool.query(
          'INSERT INTO app_update_history (toko_id, versi, tipe, judul, deskripsi, oleh, otomatis, commit_hash) ' +
          "VALUES ($1, $2, $3, $4, $5, 'Sistem (otomatis)', TRUE, $6)",
          [tokoId, versi, tipe, judul, deskripsi, c.hash]
        );
        added++;
      }
    } catch (e) {
      if (e.code === '42703' && hasCommitHash) {
        hasCommitHash = false;
        console.log('Kolom commit_hash belum ada (migrasi 032). Pakai cek judul+deskripsi.');
        continue;
      }
      failed++;
      console.error('Gagal catat ' + c.hash + ': ' + e.message);
    }
  }

  await pool.end();
  if (failed) throw new Error('Sinkronisasi changelog belum selesai; jalankan ulang.');

  // Tulis marker = hash commit terbaru yang sudah diproses
  writeMarker(latest);
  console.log('Changelog otomatis: ' + added + ' commit baru dicatat (marker -> ' + latest.slice(0, 7) + ')');
}

if (require.main === module) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}

module.exports = { classify, stripPrefix, isValidCommit, main };
