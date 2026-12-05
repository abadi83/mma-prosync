'use client';

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <main role="alert" className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-bold">Halaman tidak bisa ditampilkan</h1>
      <p className="text-sm text-slate-600">Coba buka kembali halaman. Jika sedang mencatat PO, cek Arsip Invoice sebelum menginput ulang.</p>
      <button type="button" onClick={reset} className="rounded-lg bg-slate-800 px-4 py-2 text-white">Coba lagi</button>
    </main>
  );
}
