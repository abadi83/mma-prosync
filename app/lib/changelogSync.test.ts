import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseMarkdown } = require('../../scripts/sync-changelog-from-markdown.js');
const { renderMarkdown, stableKey } = require('./changelogMarkdown');

describe('parseMarkdown (Markdown -> History Aplikasi)', () => {
  it('membaca versi, tipe, oleh, dan deskripsi dari heading level 2', () => {
    const md = [
      '# Changelog',
      '',
      '## 1.5.0 — Fitur Export ZIP',
      '',
      '**Tipe:** fitur',
      '**Oleh:** Tim MMA',
      '',
      'Bisa unduh arsip invoice sebagai ZIP.',
      '- poin satu',
      '',
      '## Perbaikan',
      'section tanpa judul, harus dilewati',
    ].join('\n');

    const { entries, skipped } = parseMarkdown(md, 'CHANGELOG.md');

    expect(entries).toHaveLength(1);
    expect(skipped).toBe(1);
    expect(entries[0]).toMatchObject({
      versi: 'v1.5.0',
      tipe: 'fitur',
      judul: 'Fitur Export ZIP',
      oleh: 'Tim MMA',
      file: 'CHANGELOG.md',
    });
    expect(entries[0].deskripsi).toContain('Bisa unduh arsip invoice sebagai ZIP.');
    expect(entries[0].deskripsi).toContain('- poin satu');
  });

  it('mendeteksi tipe dari judul dan wajib punya penanda rilis (versi/key)', () => {
    // Tanpa nomor versi atau komentar key: heading dianggap judul dokumen, bukan entri.
    const tanpaPenanda = parseMarkdown('## Fix: absen pulang terblokir\n\nDeskripsi.', 'docs/notes.md');
    expect(tanpaPenanda.entries).toHaveLength(0);

    // Dengan komentar key eksplisit → dicatat, tipe ditebak dari judul.
    const md = '## Fix: absen pulang terblokir\n\nDeskripsi.\n\n<!-- key: fix-absen-pulang -->';
    const { entries } = parseMarkdown(md, 'docs/notes.md');
    expect(entries).toHaveLength(1);
    expect(entries[0].tipe).toBe('perbaikan');
    expect(entries[0].versi).toBe('');
  });

  it('memakai komentar key sebagai source key stabil (idempoten)', () => {
    const md = '## 2.0.0 — Judul\n<!-- key: rilis-2-0-0 -->\nIsi.';
    const a = parseMarkdown(md, 'CHANGELOG.md').entries[0];
    const b = parseMarkdown(`${md}\n\nTambahan teks.`, 'CHANGELOG.md').entries[0];
    expect(a.sourceKey).toBe('md:CHANGELOG.md:rilis-2-0-0');
    expect(a.sourceKey).toBe(b.sourceKey);
  });

  it('menghasilkan source key berbeda bila isi berubah tanpa key eksplisit', () => {
    const a = parseMarkdown('## 1.0.0 — Judul A\nIsi A', 'CHANGELOG.md').entries[0];
    const b = parseMarkdown('## 1.0.0 — Judul A\nIsi B', 'CHANGELOG.md').entries[0];
    expect(a.sourceKey).not.toBe(b.sourceKey);
  });

  it('tidak mencatat heading placeholder pada dokumen catatan desain', () => {
    const md = [
      '# Pricing SKU',
      '',
      '## Perubahan',
      '- satu',
      '',
      '## Batasan',
      'teks',
      '',
      '## Alur yang dipertahankan',
      'teks',
    ].join('\n');
    const { entries, skipped } = parseMarkdown(md, 'docs/sku-pricing-update.md');
    expect(entries).toHaveLength(0);
    expect(skipped).toBe(3);
  });

  it('tidak mencatat heading dokumentasi biasa meski punya baris Tipe', () => {
    const md = [
      '# Panduan',
      '',
      '## Sumber kebenaran',
      'Tabel database.',
      '',
      '## Format entri Markdown',
      '',
      '**Tipe:** fitur',
      '**Oleh:** Tim MMA',
    ].join('\n');
    const { entries } = parseMarkdown(md, 'docs/changelog-history-aplikasi.md');
    expect(entries).toHaveLength(0);
  });

  it('mengabaikan heading & komentar key di dalam blok kode (contoh dokumentasi)', () => {
    const md = [
      '# Panduan',
      '',
      '## Format',
      '',
      '```markdown',
      '## 1.6.0 — Judul perubahan',
      '**Tipe:** fitur',
      '<!-- key: rilis-1-6-0 -->',
      '```',
      '',
      '## 1.7.0 — Rilis sungguhan',
      'Isi.',
    ].join('\n');
    const { entries } = parseMarkdown(md, 'docs/panduan.md');
    expect(entries).toHaveLength(1);
    expect(entries[0].judul).toBe('Rilis sungguhan');
    expect(entries[0].versi).toBe('v1.7.0');
  });
});

describe('renderMarkdown (History Aplikasi -> Markdown)', () => {
  it('membuat heading dengan versi + komentar key yang bisa dibaca balik', () => {
    const md = renderMarkdown(
      [{
        id: 'abc',
        versi: 'v1.5.0',
        tipe: 'fitur',
        judul: 'Fitur Export ZIP',
        deskripsi: 'Bisa unduh ZIP.',
        oleh: 'Tim MMA',
        created_at: '2026-01-02T03:04:05.000Z',
        source_key: 'md:CHANGELOG.md:rilis-1-5-0',
      }],
      '2026-01-02T00:00:00.000Z'
    );

    expect(md).toContain('# Changelog — MMA ProSync');
    expect(md).toContain('## 1.5.0 — Fitur Export ZIP');
    expect(md).toContain('**Tipe:** fitur');
    expect(md).toContain('**Oleh:** Tim MMA');
    expect(md).toContain('<!-- key: CHANGELOG.md:rilis-1-5-0 -->');

    // Round-trip: hasil render harus terbaca kembali sebagai satu entri yang sama.
    const { entries } = parseMarkdown(md, 'CHANGELOG.md');
    expect(entries).toHaveLength(1);
    expect(entries[0].judul).toBe('Fitur Export ZIP');
    expect(entries[0].versi).toBe('v1.5.0');
    expect(entries[0].tipe).toBe('fitur');
  });

  it('memakai db-<id> sebagai key bila source_key & commit_hash kosong', () => {
    expect(stableKey({ id: 'xyz' })).toBe('db-xyz');
    expect(stableKey({ id: 'xyz', commit_hash: '1234567890abcdef' })).toBe('commit-1234567890ab');
  });
});
