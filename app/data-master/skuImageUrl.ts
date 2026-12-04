const maxBytes = 10 * 1024 * 1024;

export async function fetchSkuImage(urlText: string): Promise<File> {
  let url: URL;
  try { url = new URL(urlText.trim()); }
  catch { throw new Error('Masukkan URL langsung gambar yang valid.'); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Gunakan URL gambar HTTPS tanpa username atau password.');
  }

  let response: Response;
  try {
    response = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('Gambar tidak bisa diambil. Jika marketplace memblokir akses, unduh gambar lalu gunakan Upload Foto.');
  }
  if (!response.ok) throw new Error('Gambar tidak tersedia. Coba URL lain atau gunakan Upload Foto.');
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (!type || !/^image\/(jpeg|png|webp|avif|gif)$/.test(type)) {
    throw new Error('Gunakan URL langsung ke file gambar, bukan link halaman produk.');
  }
  if (!response.body) throw new Error('Gambar tidak dapat dibaca.');
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('Ukuran gambar melebihi 10 MB.');
      }
      chunks.push(new Uint8Array(value));
    }
  } finally { reader.releaseLock(); }
  if (!size) throw new Error('File gambar kosong.');
  return new File(chunks, `foto-marketplace.${type.split('/')[1]}`, { type });
}
