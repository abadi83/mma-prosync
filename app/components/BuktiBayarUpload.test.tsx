import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import BuktiBayarUpload, { parseKlikBcaReceipt } from './BuktiBayarUpload';

it('membaca label KlikBCA tanpa memakai tanggal header atau nomor rekening', () => {
  const ref = '123456789012345678901234567890ABCDEF';
  const text = `Date : 05/12/2026 Time : 16:38:08\nFUND TRANSFER - TRANSFER TO BCA ACCOUNT\nDATE : 04/12/2026\nREFERENCE NUMBER :\n${ref}\nTRANSFER TO ACCOUNT : 1234567890\nAMOUNT | Rp. 29.280,00\nSEQUENCE NUMBER : 123456`;
  expect(parseKlikBcaReceipt(text)).toMatchObject({ nomorRef: ref, jumlah: 29280, tanggal: '2026-12-04', namaBank: 'BCA' });
});

it('tidak menebak nilai KlikBCA yang tidak terbaca dan melewatkan format lain', () => {
  expect(parseKlikBcaReceipt('FUND TRANSFER TO BCA\nREFERENCE NUMBER :\nTRANSFER TO ACCOUNT : 1234567890\nSEQUENCE NUMBER : 123456')).toMatchObject({ nomorRef: '', jumlah: null });
  expect(parseKlikBcaReceipt('Transfer Rp 50.000\nBCA')).toBeNull();
});

// Mock tesseract.js agar tidak benar-benar load worker di test
vi.mock('tesseract.js', () => ({
  default: {
    recognize: vi.fn().mockResolvedValue({
      data: {
        text: 'Transfer Rp 500.000\nREF: ABC123XYZ\nTANGGAL: 06/08/2026\nBCA',
      },
    }),
  },
}));

describe('BuktiBayarUpload', () => {
  const onOcrResult = vi.fn();
  const onImageReady = vi.fn();

  beforeEach(() => {
    onOcrResult.mockClear();
    onImageReady.mockClear();
  });

  it('merender area upload', () => {
    render(<BuktiBayarUpload onOcrResult={onOcrResult} onImageReady={onImageReady} />);
    expect(screen.getByText(/Klik.*Drag.*Drop/i)).toBeDefined();
    expect(screen.getByText('📁 Pilih File')).toBeDefined();
    expect(screen.getByText('📷 Kamera')).toBeDefined();
  });

  it('menampilkan tips OCR', () => {
    render(<BuktiBayarUpload onOcrResult={onOcrResult} onImageReady={onImageReady} />);
    expect(screen.getByText(/Screenshot halaman konfirmasi transfer/i)).toBeDefined();
  });
});
