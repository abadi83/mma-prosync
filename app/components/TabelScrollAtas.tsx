'use client';

import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Pembungkus tabel lebar dengan **scrollbar di ATAS** tabel.
 *
 * Tabel dengan banyak kolom (mis. Master SKU & Laporan Stok) meluber ke samping;
 * tanpa scrollbar di atas, pengguna harus menggulir ke dasar tabel dulu untuk
 * melihat kolom kanan. Komponen ini menampilkan batang gulir tipis di atas tabel
 * yang posisinya selalu sinkron dengan batang gulir bawah (dua arah).
 *
 * Batang atas hanya muncul bila tabel memang meluber; bila tidak, tidak ada
 * ruang tambahan yang terbuang. Memakai ResizeObserver supaya tetap akurat saat
 * jendela diubah ukurannya.
 */
export default function TabelScrollAtas({
  children,
  label = 'Gulir horizontal tabel',
  paddingY = 'py-3',
}: {
  children: ReactNode;
  /** Nama aksesibel batang gulir (role="region"). */
  label?: string;
  /** Padding vertikal sel tabel — dipakai agar lebar minimum bisa dihitung seimbang. */
  paddingY?: string;
}) {
  const tableId = useId();
  const topRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflowWidth, setOverflowWidth] = useState(0);

  useEffect(() => {
    const viewport = tableRef.current!;
    const measure = () => {
      const width = viewport.scrollWidth;
      setOverflowWidth(width > viewport.clientWidth ? width : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    if (contentRef.current) observer.observe(contentRef.current);
    const table = contentRef.current?.firstElementChild;
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (topRef.current && tableRef.current) topRef.current.scrollLeft = tableRef.current.scrollLeft;
  }, [overflowWidth]);

  return (
    <div className={`min-w-0 ${paddingY}`}>
      {overflowWidth > 0 && (
        <>
          <p className="mb-1 text-xs text-slate-500">Geser ke kanan atau kiri untuk melihat semua kolom.</p>
          <div
            ref={topRef}
            className="mb-2 overflow-x-auto rounded-md bg-slate-100 focus-visible:outline focus-visible:outline-brand-500"
            role="region"
            aria-label={label}
            aria-controls={tableId}
            tabIndex={0}
            onScroll={e => {
              const viewport = tableRef.current;
              if (viewport && viewport.scrollLeft !== e.currentTarget.scrollLeft) viewport.scrollLeft = e.currentTarget.scrollLeft;
            }}
          >
            <div aria-hidden="true" className="h-3" style={{ width: overflowWidth }} />
          </div>
        </>
      )}
      <div
        id={tableId}
        ref={tableRef}
        className="overflow-x-auto rounded-xl border border-slate-100"
        onScroll={e => {
          const top = topRef.current;
          if (top && top.scrollLeft !== e.currentTarget.scrollLeft) top.scrollLeft = e.currentTarget.scrollLeft;
        }}
      >
        <div ref={contentRef}>{children}</div>
      </div>
    </div>
  );
}
