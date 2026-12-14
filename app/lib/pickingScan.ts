import { marketplaceKey } from './finKamiStores';
import { isPerluDikirim, isPerluProses } from './kurir';

export function resolvePickingScan<T extends {
  noPesanan: string; noResi: string; marketplace: string; namaToko: string;
  kurir: string; sku: string; kuantity: number; statusPesanan: string; statusProses?: string;
}>(rows: readonly T[], barcode: string, second = '') {
  const code = barcode.trim();
  const resi = second.trim();
  if (!code) return { error: 'Scan nomor pesanan atau resi terlebih dahulu.' } as const;
  const key = (r: T) => JSON.stringify([marketplaceKey(r.marketplace), r.namaToko.trim().toLowerCase(), r.noPesanan.trim(), r.noResi.trim()]);
  const candidates = new Set(rows.filter(r => resi
    ? r.noPesanan.trim() === code && r.noResi.trim() === resi
    : r.noPesanan.trim() === code || r.noResi.trim() === code).map(key));
  if (candidates.size !== 1) return { error: candidates.size ? 'Scan cocok dengan lebih dari satu pesanan.' : 'Pesanan dan resi tidak ditemukan atau tidak cocok.' } as const;
  const [target] = candidates;
  const matches = rows.filter(r => key(r) === target);
  if (matches.some(r => !isPerluDikirim(r.statusProses))) return { error: 'Pesanan sudah diproses atau tidak bisa mulai picking.' } as const;
  if (matches.some(r => !isPerluProses(r.statusPesanan))) return { error: 'Status marketplace bukan siap kirim.' } as const;
  if (matches.some(r => !marketplaceKey(r.marketplace) || !r.namaToko.trim() || !r.noPesanan.trim() || !r.noResi.trim() || !r.kurir.trim() || !r.sku.trim() || !Number.isInteger(r.kuantity) || r.kuantity <= 0)) {
    return { error: 'Lengkapi toko, nomor pesanan, resi, kurir, SKU dan qty di Agregasi.' } as const;
  }
  return { matches } as const;
}
