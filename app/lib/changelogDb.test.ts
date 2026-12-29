import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { saveMarkdownEntries, EXIST_SQL, INSERT_SQL } = require('./changelogDb');

const TOKO = 'a0a0a0a0-0000-0000-0000-000000000001';

function entry(overrides: Record<string, any> = {}) {
  return {
    versi: 'v1.5.0',
    tipe: 'fitur',
    judul: 'Fitur Export ZIP',
    deskripsi: 'Isi.',
    oleh: 'Tim MMA',
    sourceKey: 'md:CHANGELOG.md:rilis-1-5-0',
    file: 'CHANGELOG.md',
    line: 3,
    ...overrides,
  };
}

describe('saveMarkdownEntries (Markdown -> app_update_history)', () => {
  it('memasukkan entri baru dengan kolom otomatis=TRUE dan source_key', async () => {
    const calls: Array<{ sql: string; params: any[] }> = [];
    const runQuery = vi.fn(async (sql: string, params: any[]) => {
      calls.push({ sql, params });
      return { rows: [] };
    });

    const result = await saveMarkdownEntries([entry()], TOKO, runQuery);

    expect(result).toEqual({ added: 1, skippedDup: 0, failed: 0, errors: [] });
    expect(calls[0].sql).toBe(EXIST_SQL);
    expect(calls[1].sql).toBe(INSERT_SQL);
    expect(INSERT_SQL).toContain('otomatis, source_key');
    expect(calls[1].params).toEqual([
      TOKO, 'v1.5.0', 'fitur', 'Fitur Export ZIP', 'Isi.', 'Tim MMA', 'md:CHANGELOG.md:rilis-1-5-0',
    ]);
  });

  it('mengisi oleh default bila kosong', async () => {
    const runQuery = vi.fn(async (_sql: string, _params: any[]) => ({ rows: [] as any[] }));
    await saveMarkdownEntries([entry({ oleh: '' })], TOKO, runQuery);
    const insert = runQuery.mock.calls.find(([sql]) => sql === INSERT_SQL);
    expect(insert).toBeTruthy();
    expect(insert![1][5]).toBe('Sistem (markdown)');
  });

  it('melewati entri yang sudah ada (idempoten, tanpa INSERT)', async () => {
    const runQuery = vi.fn(async (_sql: string, _params: any[]) => ({ rows: [{ exists: 1 }] }));
    const result = await saveMarkdownEntries([entry()], TOKO, runQuery);

    expect(result.added).toBe(0);
    expect(result.skippedDup).toBe(1);
    expect(runQuery.mock.calls.some(([sql]) => sql === INSERT_SQL)).toBe(false);
  });

  it('unique violation 23505 dihitung duplikat, bukan gagal', async () => {
    const runQuery = vi.fn(async (sql: string) => {
      if (sql === EXIST_SQL) return { rows: [] };
      const err: any = new Error('duplicate key value violates unique constraint');
      err.code = '23505';
      throw err;
    });
    const onError = vi.fn();
    const result = await saveMarkdownEntries([entry()], TOKO, runQuery, onError);

    expect(result).toEqual({ added: 0, skippedDup: 1, failed: 0, errors: [] });
    expect(onError).not.toHaveBeenCalled();
  });

  it('kegagalan lain dicatat di errors dan lanjut ke entri berikutnya', async () => {
    let n = 0;
    const runQuery = vi.fn(async (_sql: string, _params: any[]) => {
      n++;
      if (n === 1) throw new Error('connection reset');
      return { rows: [] as any[] };
    });
    const onError = vi.fn();
    const result = await saveMarkdownEntries(
      [entry({ judul: 'Gagal' }), entry({ judul: 'Sukses', sourceKey: 'md:x:2' })],
      TOKO,
      runQuery,
      onError
    );

    expect(result.added).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors[0]).toContain('Gagal');
    expect(result.errors[0]).toContain('CHANGELOG.md:3');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('menerima daftar kosong tanpa menyentuh DB', async () => {
    const runQuery = vi.fn();
    const result = await saveMarkdownEntries([], TOKO, runQuery);
    expect(runQuery).not.toHaveBeenCalled();
    expect(result).toEqual({ added: 0, skippedDup: 0, failed: 0, errors: [] });
  });
});
