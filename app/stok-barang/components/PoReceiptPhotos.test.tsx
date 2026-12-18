import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PoReceiptPhotos } from './PoReceiptPhotos';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('loads photos only when opened and offers a protected preview link', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ id: 'photo', actor: 'Inventory', createdAt: '2026-12-18T10:00:00Z' }] });
  vi.stubGlobal('fetch', fetch);
  render(<PoReceiptPhotos po="PO1" sku="SKU1" />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Foto bukti (opsional)' }));
  expect(await screen.findByAltText('Bukti penerimaan SKU1')).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute('href', '/api/po-receipt-photos?id=photo');
  expect(fetch).toHaveBeenCalledTimes(1);
});
