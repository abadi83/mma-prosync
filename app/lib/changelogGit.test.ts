import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const REPO = path.resolve(__dirname, '..', '..');
const gitSync = require('../../scripts/sync-changelog-from-git.js');

describe('sync-changelog-from-git — helper murni', () => {
  it('classify: feat/fitur -> fitur, fix/perbaikan/bug -> perbaikan, lainnya update', () => {
    expect(gitSync.classify('feat: scan barcode')).toBe('fitur');
    expect(gitSync.classify('feat(inventory): scan')).toBe('fitur');
    expect(gitSync.classify('tambah fitur export')).toBe('fitur');
    expect(gitSync.classify('fix: absen pulang')).toBe('perbaikan');
    expect(gitSync.classify('fix(po): konfirmasi')).toBe('perbaikan');
    expect(gitSync.classify('perbaikan tampilan')).toBe('perbaikan');
    expect(gitSync.classify('chore: rapikan')).toBe('update');
  });

  it('stripPrefix membuang prefix conventional-commit', () => {
    expect(gitSync.stripPrefix('feat: scan barcode dan QR')).toBe('scan barcode dan QR');
    expect(gitSync.stripPrefix('fix(pricing): marker')).toBe('marker');
    expect(gitSync.stripPrefix('docs: catatan')).toBe('catatan');
    expect(gitSync.stripPrefix('tanpa prefix')).toBe('tanpa prefix');
  });

  it('isValidCommit menerima hash nyata & menolak yang tidak ada/salah format', () => {
    expect(gitSync.isValidCommit(REPO, 'HEAD')).toBe(false); // bukan hash
    expect(gitSync.isValidCommit(REPO, 'zzzzzzz')).toBe(false); // format salah
    expect(gitSync.isValidCommit(REPO, '0000000000000000000000000000000000000000')).toBe(false);
    expect(gitSync.isValidCommit(REPO, '2bff44a')).toBe(true);
  });
});
