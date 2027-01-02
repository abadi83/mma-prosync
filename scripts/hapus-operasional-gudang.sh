#!/bin/bash
# Hapus berulang data operasional gudang + tombstone sampai TIDAK dibuat ulang.
# Berjalan ~3 menit (36 siklus x 5 dtk), berhenti lebih awal bila 6 siklus berturut bersih.
cd /home/mma-prosync/data || exit 1
KEYS="mma_agregasi_rows mma_po_inventory_check mma_opname_saved mma_absensi_face mma_face_data"
BERSIH_BERUNTUN=0
SIKLUS=0
MAKS=36
LOG=/home/mma-prosync/logs/hapus-operasional.log
echo "=== mulai $(date '+%H:%M:%S') ===" > "$LOG"
while [ "$SIKLUS" -lt "$MAKS" ]; do
  SIKLUS=$((SIKLUS + 1))
  NOW=$(date +%s000)
  ADA=0
  for k in $KEYS; do
    if [ -f "$k.json" ]; then
      rm -f "$k.json"
      printf '{"deletedAt":%s}' "$NOW" > "$k.deleted"
      ADA=$((ADA + 1))
    else
      # tetap tulis/segarkan tombstone walau file sudah hilang
      printf '{"deletedAt":%s}' "$NOW" > "$k.deleted"
    fi
  done
  if [ "$ADA" -eq 0 ]; then
    BERSIH_BERUNTUN=$((BERSIH_BERUNTUN + 1))
  else
    BERSIH_BERUNTUN=0
  fi
  echo "siklus $SIKLUS -> file dibuat ulang: $ADA, berturut bersih: $BERSIH_BERUNTUN" >> "$LOG"
  if [ "$BERSIH_BERUNTUN" -ge 6 ]; then
    echo "SELESAI: 6 siklus berturut bersih pada $(date '+%H:%M:%S')" >> "$LOG"
    break
  fi
  sleep 5
done
echo "=== akhir $(date '+%H:%M:%S') ===" >> "$LOG"
