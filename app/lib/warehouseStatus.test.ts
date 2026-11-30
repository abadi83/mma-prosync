import { describe, expect, it } from 'vitest';
import { isTanpaProsesGudang } from './kurir';

describe('isTanpaProsesGudang', () => {
  it.each(['Dikirim', 'Batal', 'Selesai', 'Telah Dikirim', 'Belum Bayar', 'Belum dibayar', '  BELUM   DIBAYAR  '])('mengabaikan status %s', status => {
    expect(isTanpaProsesGudang(status)).toBe(true);
  });

  it.each(['Perlu Dikirim', 'Belum Dikirim', 'ready_to_ship', ''])('tidak mengecualikan status %s', status => {
    expect(isTanpaProsesGudang(status)).toBe(false);
  });
});
