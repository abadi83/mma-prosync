/**
 * changelogMarkdown.js — util murni untuk konversi baris app_update_history
 * menjadi dokumen Markdown (CHANGELOG.md). Dipakai oleh
 * scripts/sync-changelog-to-markdown.js dan diuji unit lewat vitest.
 */

const TIPE_LABEL = { fitur: 'fitur', perbaikan: 'perbaikan', update: 'update' };

function fmtTanggalID(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

/** Kunci stabil untuk sinkronisasi balik: pakai source_key/commit_hash bila ada. */
function stableKey(row) {
  if (row.source_key) return String(row.source_key).replace(/^md:/, '');
  if (row.commit_hash) return `commit-${String(row.commit_hash).slice(0, 12)}`;
  return `db-${row.id}`;
}

function renderMarkdown(rows, generatedAt = new Date().toISOString()) {
  const header = [
    '# Changelog — MMA ProSync',
    '',
    '> Berkas ini **dihasilkan otomatis** dari menu **Pengaturan → History Aplikasi**',
    '> (tabel `app_update_history`) oleh `scripts/sync-changelog-to-markdown.js`.',
    '> Jangan edit manual bila tidak perlu — perubahan manual akan disinkronkan balik',
    '> ke database oleh `scripts/sync-changelog-from-markdown.js` saat deploy.',
    '',
    `_Terakhir dibuat: ${generatedAt}_`,
    '',
  ].join('\n');

  const body = rows.map(row => {
    const versi = (row.versi || '').trim();
    const tanggal = fmtTanggalID(row.created_at);
    const judul = (row.judul || '').trim() || '(tanpa judul)';
    const heading = versi
      ? `## ${versi.replace(/^v/i, '')} — ${judul}`
      : `## ${judul}`;

    const lines = [heading, ''];
    if (tanggal) lines.push(`**Tanggal:** ${tanggal}`);
    lines.push(`**Tipe:** ${TIPE_LABEL[row.tipe] || 'update'}`);
    if (row.oleh) lines.push(`**Oleh:** ${row.oleh}`);
    lines.push('');
    lines.push(`<!-- key: ${stableKey(row)} -->`);
    const desk = (row.deskripsi || '').trim();
    if (desk) {
      lines.push('');
      lines.push(desk);
    }
    lines.push('');
    return lines.join('\n');
  }).join('\n---\n\n');

  return `${header}\n${body}`;
}

module.exports = { renderMarkdown, stableKey, fmtTanggalID, TIPE_LABEL };
