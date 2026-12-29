/**
 * changelogDb.js — logika penyimpanan entri changelog Markdown ke app_update_history.
 *
 * Dipisah dari script CLI agar bisa diuji unit tanpa koneksi database:
 * seluruh akses DB lewat satu fungsi `runQuery` yang di-inject.
 */
'use strict';

const EXIST_SQL = `SELECT 1 FROM app_update_history
            WHERE source_key = $1
               OR (judul = $2 AND COALESCE(deskripsi, '') = $3)
            LIMIT 1`;

const INSERT_SQL = `INSERT INTO app_update_history (toko_id, versi, tipe, judul, deskripsi, oleh, otomatis, source_key)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)`;

/**
 * Simpan entri changelog secara idempoten.
 *  - Entri yang sudah ada (source_key sama, atau judul+deskripsi sama) dilewati.
 *  - Pelanggaran unique (23505) dianggap duplikat, bukan kegagalan.
 *  - Kegagalan lain dicatat di `errors` tanpa menghentikan entri berikutnya.
 *
 * @param {Array<{versi:string,tipe:string,judul:string,deskripsi:string,oleh:string,sourceKey:string,file:string,line:number}>} entries
 * @param {string} tokoId
 * @param {(sql: string, params: any[]) => Promise<{rows:any[]}>} runQuery
 * @param {(message: string) => void} [onError]
 * @returns {Promise<{added:number,skippedDup:number,failed:number,errors:string[]}>}
 */
async function saveMarkdownEntries(entries, tokoId, runQuery, onError) {
  const result = { added: 0, skippedDup: 0, failed: 0, errors: [] };

  for (const e of entries) {
    try {
      const { rows } = await runQuery(EXIST_SQL, [e.sourceKey, e.judul, e.deskripsi]);
      if (rows.length > 0) { result.skippedDup++; continue; }

      await runQuery(INSERT_SQL, [
        tokoId,
        e.versi,
        e.tipe,
        e.judul,
        e.deskripsi,
        e.oleh || 'Sistem (markdown)',
        e.sourceKey,
      ]);
      result.added++;
    } catch (err) {
      if (err && err.code === '23505') { result.skippedDup++; continue; }
      result.failed++;
      const msg = `Gagal catat "${e.judul}" (${e.file}:${e.line}): ${(err && err.message) || err}`;
      result.errors.push(msg);
      if (onError) onError(msg);
    }
  }

  return result;
}

module.exports = { saveMarkdownEntries, EXIST_SQL, INSERT_SQL };
