import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { storageGetRaw, storageSetRaw } from '@/app/lib/idbStorage';
import { useSyncedStorage } from './useSyncedStorage';

vi.mock('@/app/lib/idbStorage', () => ({
  storageGetRaw: vi.fn(),
  storageSetRaw: vi.fn().mockResolvedValue(true),
}));

it('loads and refreshes PO without rewriting storage, but persists explicit edits', async () => {
  const read = vi.mocked(storageGetRaw);
  read.mockResolvedValue('["PO-1"]');
  const { result } = renderHook(() => useSyncedStorage<string[]>('mma_hpp_purchases', []));
  await waitFor(() => expect(result.current[0]).toEqual(['PO-1']));

  read.mockResolvedValue('["PO-1","PO-2"]');
  await act(async () => { window.dispatchEvent(new CustomEvent('shared-data-updated', { detail: { key: 'mma_hpp_purchases' } })); });
  expect(result.current[0]).toEqual(['PO-1', 'PO-2']);
  expect(storageSetRaw).not.toHaveBeenCalled();

  read.mockResolvedValue('["PO-1","PO-2","PO-3"]');
  await act(async () => { window.dispatchEvent(new Event('sync-status-updated')); });
  expect(result.current[0]).toEqual(['PO-1', 'PO-2', 'PO-3']);
  expect(storageSetRaw).not.toHaveBeenCalled();

  // Initial sync memakai event global (tanpa key), sehingga cache lokal tetap
  // dimuat ulang setelah provider selesai merge semua key.
  read.mockResolvedValue('["PO-1","PO-2","PO-3"]');
  await act(async () => { window.dispatchEvent(new CustomEvent('shared-data-updated')); });
  expect(result.current[0]).toEqual(['PO-1', 'PO-2', 'PO-3']);
  expect(storageSetRaw).not.toHaveBeenCalled();

  act(() => result.current[1](prev => [...prev, 'PO-4']));
  await waitFor(() => expect(storageSetRaw).toHaveBeenCalledWith('mma_hpp_purchases', '["PO-1","PO-2","PO-3","PO-4"]'));
});
