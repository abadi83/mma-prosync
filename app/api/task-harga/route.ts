import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyAuthToken } from '@/app/lib/authToken';
import {
  getTasks, getSkuPerluUpload, getSkuPerluDiskon, getHistory, konfirmasiTask,
  konfirmasiTaskDiskon, startTask, completeTask, skipTask, deleteTask,
} from '@/app/services/taskHargaService';
import {
  jadikanHargaSistemRekomendasi, setDiskonSistem, hitungRekomendasiListing,
} from '@/app/services/skuTokoListingService';

export const dynamic = 'force-dynamic';
const json = (data: any, status = 200) => NextResponse.json(data, { status });

function getPayload(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const token = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]*)`))?.[1];
  return verifyAuthToken(token);
}

/**
 * GET /api/task-harga
 *   ?kandidat=1   -> daftar listing yang perlu di-update (belum sinkron)
 *   ?history=1    -> riwayat perubahan harga
 *   (tanpa param) -> daftar task
 */
export async function GET(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const { searchParams } = new URL(request.url);
    if (searchParams.get('kandidat') === '1') return json(await getSkuPerluUpload(payload.tokoId));
    if (searchParams.get('diskon') === '1') return json(await getSkuPerluDiskon(payload.tokoId));
    if (searchParams.get('rekomendasi')) return json(await hitungRekomendasiListing(String(searchParams.get('rekomendasi')), payload.tokoId));
    if (searchParams.get('history') === '1') return json(await getHistory(payload.tokoId));
    return json(await getTasks(payload.tokoId));
  } catch (err: any) {
    console.error('GET /api/task-harga error:', err?.message);
    return json({ error: 'Gagal memuat task harga' }, 500);
  }
}

/**
 * POST /api/task-harga — konfirmasi (buat task dari listing) atau aksi lain.
 * Body: { aksi:'konfirmasi', listingIds:[] } | { aksi:'start', taskId }
 */
export async function POST(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const aksi = body?.aksi;
    const actor = { nama: payload.name || '', id: payload.pegawaiId || payload.sub || null };

    if (aksi === 'konfirmasi') {
      const dibuat = await konfirmasiTask(body?.listingIds || [], actor, payload.tokoId);
      return json({ success: true, dibuat });
    }
    if (aksi === 'konfirmasi-diskon') {
      const dibuat = await konfirmasiTaskDiskon(body?.listingIds || [], actor, payload.tokoId);
      return json({ success: true, dibuat });
    }
    if (aksi === 'jadikan-rekomendasi') {
      const harga = await jadikanHargaSistemRekomendasi(String(body?.listingId || ''), Number(body?.harga) || null, payload.tokoId);
      if (harga === null) return json({ error: 'Gagal menghitung rekomendasi.' }, 400);
      return json({ success: true, harga });
    }
    if (aksi === 'set-diskon') {
      const r = await setDiskonSistem(String(body?.listingId || ''), Number(body?.diskonPersen) || 0, payload.tokoId);
      if (!r) return json({ error: 'Listing tidak ditemukan.' }, 404);
      return json({ success: true, ...r });
    }
    if (aksi === 'start') {
      const ok = await startTask(String(body?.taskId || ''), actor, payload.tokoId);
      return json({ success: ok });
    }
    return json({ error: 'aksi tidak dikenal.' }, 400);
  } catch (err: any) {
    console.error('POST /api/task-harga error:', err?.message);
    return json({ error: 'Gagal memproses task' }, 500);
  }
}

/**
 * PUT /api/task-harga — selesaikan / lewati task.
 * Body: { aksi:'complete', taskId, hargaFinal, catatan, buktiUrl }
 *       | { aksi:'skip', taskId }
 */
export async function PUT(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);

    const body = await request.json();
    const actor = { nama: payload.name || '', id: payload.pegawaiId || payload.sub || null };
    const taskId = String(body?.taskId || '');

    if (body?.aksi === 'complete') {
      const ok = await completeTask(taskId, {
        hargaFinal: Number(body?.hargaFinal) || 0,
        catatan: body?.catatan,
        buktiUrl: body?.buktiUrl,
      }, actor, payload.tokoId);
      return json({ success: ok });
    }
    if (body?.aksi === 'skip') {
      const ok = await skipTask(taskId, payload.tokoId);
      return json({ success: ok });
    }
    return json({ error: 'aksi tidak dikenal.' }, 400);
  } catch (err: any) {
    console.error('PUT /api/task-harga error:', err?.message);
    return json({ error: 'Gagal memproses task' }, 500);
  }
}

/** DELETE /api/task-harga?id=<uuid> */
export async function DELETE(request: Request) {
  try {
    const payload = getPayload(request);
    if (!payload) return json({ error: 'Sesi berakhir. Silakan login ulang.' }, 401);
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'id wajib diisi.' }, 400);
    const ok = await deleteTask(id, payload.tokoId);
    return json({ success: ok });
  } catch (err: any) {
    console.error('DELETE /api/task-harga error:', err?.message);
    return json({ error: 'Gagal menghapus task' }, 500);
  }
}
