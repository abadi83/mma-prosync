# Changelog & History Aplikasi

Dokumen ini menjelaskan bagaimana riwayat perubahan aplikasi dicatat, dan di mana
sumber kebenarannya.

## Sumber kebenaran

Riwayat perubahan tinggal di **tabel database `app_update_history`** dan ditampilkan
di **Pengaturan → History Aplikasi** (`HistoryAppTab` di `app/pengaturan/page.tsx`,
API `app/api/app-update-history/route.ts`). Entri ditandai `otomatis = TRUE` bila
dibuat oleh sistem, bukan oleh admin lewat form.

## Tiga jalur pencatatan

| Jalur | Skrip | Kapan berjalan | Anti-duplikat |
| --- | --- | --- | --- |
| Commit git | `scripts/sync-changelog-from-git.js` | otomatis di `deploy.ps1` setelah `git pull` | `commit_hash` (migrasi 032) |
| File Markdown | `scripts/sync-changelog-from-markdown.js` | otomatis di `deploy.ps1` (`--apply`) | `source_key` (migrasi 038) |
| Form admin | `POST /api/app-update-history` | saat admin menambah entri | – |

Sejak migrasi `038_add_app_update_history_source_key.sql`, entri dari Markdown memakai
`source_key` unik sehingga sinkronisasi berulang tidak pernah membuat data ganda.

## Sinkronisasi dua arah

```bash
# Markdown -> database (AMAN: default dry-run)
npm run changelog:preview          # lihat entri yang akan dicatat
npm run changelog:sync             # tulis ke app_update_history

# Database -> Markdown
npm run changelog:md               # cetak ke layar (tanpa menulis file)
npm run changelog:md:write         # tulis CHANGELOG.md (+ backup .bak)
```

`scripts/sync-changelog-to-markdown.js` **tidak mengubah file apa pun** bila database
tidak dapat diakses (keluar dengan kode 1), sehingga aman dipakai di lingkungan tanpa DB.

## Format entri Markdown

```markdown
## 1.6.0 — Judul perubahan
**Tipe:** fitur
**Oleh:** Tim MMA

Deskripsi bebas, boleh bullet.

<!-- key: rilis-1-6-0 -->
```

- Heading level 2 memulai satu entri; heading tanpa judul seperti `## Perubahan` dilewati,
  jadi dokumen catatan desain di `docs/*.md` tidak ikut tercatat.
- `Tipe` opsional: `fitur`, `perbaikan`, `update`. Bila kosong, ditebak dari judul.
- `<!-- key: ... -->` opsional namun disarankan agar kunci idempotensi stabil.

## Catatan penting

- Changelog dari git hanya membaca **commit**. Perubahan yang belum di-commit tidak
  akan pernah tercatat — komit dulu, lalu jalankan `deploy.ps1`.
- `.changelog-marker` dan `.changelog-markdown-marker` adalah file runtime (diabaikan git).
  Bila marker git menunjuk ke commit yang sudah tidak ada, skrip otomatis memakai
  `CHANGELOG_BOOTSTRAP_LIMIT` commit terakhir (default 50).
- Fitur ini **bukan** alasan untuk skip review kode: perubahan yang tidak diinginkan
  tetap tercatat sendiri bila di-commit.
