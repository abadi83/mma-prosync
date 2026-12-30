# ================================================================
# MMA ProSync - Deploy 1-klik ke VPS (erp-mma.tech)
# Cara pakai:  .\deploy.ps1 "pesan commit (opsional)"
#
# PERLINDUNGAN OTOMATIS (sejak v2):
#   1. BACKUP       -> kode + git bundle + DB dump ke /root/backup-deploy-<waktu>/
#   2. STASH        -> perubahan lokal VPS disimpan sebelum pull (tidak hilang)
#   3. FAST-FORWARD -> git pull --ff-only; bila branch DIVERGEN, berhenti dengan
#                      pesan jelas (production tidak diubah)
#   4. ROLLBACK     -> bila migrasi/build gagal, kode otomatis kembali ke commit lama
#   5. VERIFIKASI   -> cek HTTP + status PM2 setelah restart
#
# Alur changelog otomatis (setelah deploy):
#   1. scripts/sync-changelog-from-git.js      -> catat commit baru ke app_update_history
#   2. scripts/sync-changelog-from-markdown.js -> catat entri dari CHANGELOG.md / docs/*.md
#
# Catatan .env.local: file ini TIDAK di-source dengan `set -a; . ./.env.local`
# karena bisa berisi nilai multi-baris yang membuat shell gagal. Variabel dibaca
# baris-per-baris saja.
# ================================================================

param(
  [string]$Message = "deploy: update",
  [ValidateSet('patch','minor','major','')] [string]$Bump = '',
  [string]$Changelog = '',
  # Lewati backup DB (lebih cepat; hanya untuk perubahan yang jelas tidak menyentuh data)
  [switch]$TanpaBackupDb,
  # Jangan rollback otomatis bila build gagal
  [switch]$TanpaRollback
)

$ErrorActionPreference = "Stop"

$VPS_HOST = "root@72.62.196.129"
$VPS_PATH = "/home/mma-prosync"
$APP_NAME = "mma-prosync"

function Tulis($teks, $warna = "White") { Write-Host $teks -ForegroundColor $warna }
function Langkah($n, $dari, $teks) { Write-Host "[$n/$dari] $teks" -ForegroundColor Yellow }

# Git & npx menulis progress/informasi ke stderr. Dengan ErrorActionPreference=Stop,
# PowerShell menganggap itu error fatal padahal exit code 0. Jalankan lewat pembungkus
# ini supaya hanya exit code yang menentukan berhasil/gagal.
function Jalankan($exe, [string[]]$argumen) {
  $sebelum = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $exe @argumen 2>&1 | ForEach-Object { Write-Host "      $_" -ForegroundColor DarkGray }
    return $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $sebelum
  }
}

Tulis ""
Tulis "==============================================" "Cyan"
Tulis "  MMA ProSync - Deploy ke VPS" "Cyan"
Tulis "==============================================" "Cyan"
Tulis ""

# --- 0. Bump version (opsional) ---
if ($Bump) {
  Langkah 0 5 "Bump versi ($Bump)..."
  $rc = Jalankan "node" @("scripts/bump-version.js", $Bump)
  if ($rc -ne 0) { Tulis "Gagal bump versi." "Red"; exit 1 }
}

# --- 1. Git lokal: add, commit, push ---
Langkah 1 5 "Commit + push ke GitHub..."
$null = Jalankan "git" @("add", "-A")
git status --porcelain 2>&1 | Out-Null
$changes = git status --porcelain
if ($changes) {
  $rc = Jalankan "git" @("commit", "-m", $Message)
  if ($rc -ne 0) { Tulis "Gagal commit." "Red"; exit 1 }
} else {
  Tulis "      Tidak ada perubahan - skip commit." "DarkGray"
}
$rc = Jalankan "git" @("push", "origin", "main")
if ($rc -ne 0) { Tulis "Gagal push." "Red"; exit 1 }
Tulis "      Pushed OK" "Green"

# --- 2. Bangun skrip remote ---
Langkah 2 5 "Menyiapkan skrip deploy di VPS..."

$flagBackupDb = if ($TanpaBackupDb) { "0" } else { "1" }
$flagRollback = if ($TanpaRollback) { "0" } else { "1" }

$remoteScript = @'
#!/bin/bash
# ===== Deploy MMA ProSync di VPS (dibuat otomatis oleh deploy.ps1) =====
set -u
APP="@APP_NAME@"
DIR="@VPS_PATH@"
BACKUP_DB="@BACKUP_DB@"
ROLLBACK="@ROLLBACK@"

cd "$DIR" || { echo "FATAL: folder $DIR tidak ada"; exit 1; }

line() { echo ""; echo "---------- $1 ----------"; }

# Baca satu variabel dari .env.local TANPA source (aman untuk nilai multi-baris).
envget() {
  grep -m1 "^$1=" .env.local 2>/dev/null | cut -d= -f2- | tr -d '\r' | sed "s/^[\"']//; s/[\"']$//"
}

COMMIT_LAMA=$(git rev-parse HEAD)
echo "Commit sekarang : $(git rev-parse --short $COMMIT_LAMA)"

# ============ [1] BACKUP ============
line "[1/7] BACKUP"
TS=$(date +%Y%m%d-%H%M%S)
BK="/root/backup-deploy-$TS"
mkdir -p "$BK"
tar -czf "$BK/kode.tar.gz" --exclude='node_modules' --exclude='.next' --exclude='.next.*' \
  --exclude='logs' --exclude='.git' . 2>/dev/null
echo "  kode      : $(du -h "$BK/kode.tar.gz" | cut -f1)"
git bundle create "$BK/repo.bundle" --all >/dev/null 2>&1
echo "  git bundle: $(du -h "$BK/repo.bundle" | cut -f1)"
if [ "$BACKUP_DB" = "1" ]; then
  DBURL=$(envget DATABASE_URL)
  if [ -n "$DBURL" ]; then
    if pg_dump "$DBURL" -Fc -f "$BK/db.dump" 2>/dev/null; then
      echo "  database  : $(du -h "$BK/db.dump" | cut -f1)"
    else
      echo "  database  : GAGAL (backup kode tetap ada)"
    fi
  else
    echo "  database  : DATABASE_URL tidak ditemukan, dilewati"
  fi
else
  echo "  database  : dilewati (-TanpaBackupDb)"
fi
echo "$COMMIT_LAMA" > "$BK/COMMIT_LAMA.txt"
echo "$BK" > /root/.deploy-terakhir
echo "  LOKASI    : $BK"

# ============ [2] SIMPAN PERUBAHAN LOKAL VPS ============
line "[2/7] SIMPAN PERUBAHAN LOKAL VPS"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git stash push -m "deploy-$TS-auto" || true
  echo "  -> perubahan lokal disimpan di stash"
else
  echo "  -> tidak ada perubahan lokal"
fi

# ============ [3] AMBIL KODE BARU ============
line "[3/7] AMBIL KODE BARU (fast-forward)"
if ! git fetch origin main; then
  echo "FATAL: git fetch gagal (cek koneksi/kredensial VPS)"
  exit 1
fi

if git merge-base --is-ancestor origin/main HEAD; then
  echo "  -> sudah di commit terbaru, tidak ada yang perlu diambil"
elif git merge-base --is-ancestor HEAD origin/main; then
  if ! git merge --ff-only origin/main; then
    echo "FATAL: fast-forward gagal"
    exit 1
  fi
  echo "  -> fast-forward OK"
else
  echo ""
  echo "##############################################################"
  echo "#  BERHENTI: branch VPS dan GitHub BERBEDA (divergen).       #"
  echo "#  Kode di VPS TIDAK diubah. Production tetap jalan.         #"
  echo "#                                                            #"
  echo "#  Commit yang HANYA ada di VPS:                             #"
  git log --oneline HEAD --not origin/main | sed 's/^/    /'
  echo "#                                                            #"
  echo "#  Selesaikan di lokal (merge/rebase) lalu deploy lagi.      #"
  echo "#  Backup kode+DB: $BK"
  echo "##############################################################"
  exit 2
fi
COMMIT_BARU=$(git rev-parse HEAD)
echo "Commit baru     : $(git rev-parse --short $COMMIT_BARU)"
'@

# Sisipkan nilai parameter
$remoteScript = $remoteScript.Replace('@APP_NAME@', $APP_NAME).Replace('@VPS_PATH@', $VPS_PATH)
$remoteScript = $remoteScript.Replace('@BACKUP_DB@', $flagBackupDb).Replace('@ROLLBACK@', $flagRollback)

$remoteScript += @'

# ============ [4] INSTALL + MIGRASI ============
line "[4/7] INSTALL & MIGRASI"
npm install --no-audit --no-fund 2>&1 | tail -3
if ! node scripts/run-migrations.js; then
  echo ""
  echo "FATAL: MIGRASI GAGAL. Kode tidak di-build, app lama tetap jalan."
  if [ "$ROLLBACK" = "1" ]; then
    git reset --hard "$COMMIT_LAMA" >/dev/null 2>&1
    echo "       Kode dikembalikan ke $(git rev-parse --short $COMMIT_LAMA)"
  fi
  echo "       Backup: $BK"
  exit 3
fi

# ============ [5] BUILD ============
line "[5/7] BUILD PRODUCTION"
rm -rf .next
if ! npm run build; then
  echo ""
  echo "##############################################################"
  echo "#  BUILD GAGAL                                              #"
  if [ "$ROLLBACK" = "1" ]; then
    echo "#  Rollback ke $(git rev-parse --short $COMMIT_LAMA)"
    git reset --hard "$COMMIT_LAMA" >/dev/null 2>&1
    rm -rf .next
    if npm run build >/dev/null 2>&1; then
      echo "#  Build ulang versi LAMA berhasil. App tetap jalan.        #"
    else
      echo "#  PERINGATAN: build versi lama juga gagal!                 #"
    fi
  else
    echo "#  (-TanpaRollback: VPS dibiarkan di commit baru)           #"
  fi
  echo "#  Backup: $BK"
  echo "##############################################################"
  exit 4
fi

# ============ [6] RESTART ============
line "[6/7] RESTART PM2"
pm2 restart "$APP" >/dev/null 2>&1 || pm2 start ecosystem.config.js >/dev/null 2>&1
pm2 save >/dev/null 2>&1
sleep 4
STATUS=$(pm2 jlist 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const a=JSON.parse(d);const x=a.find(y=>y.name===process.argv[1]);console.log(x?x.pm2_env.status:'TIDAK ADA')}catch(e){console.log('GAGAL BACA')}})" "$APP")
echo "  status PM2: $STATUS"
if [ "$STATUS" != "online" ]; then
  echo "FATAL: PM2 tidak online. Cek: pm2 logs $APP --lines 60 --nostream"
  echo "       Backup: $BK"
  exit 5
fi

# ============ [7] CHANGELOG ============
line "[7/7] CATAT CHANGELOG"
DBURL=$(envget DATABASE_URL)
export DATABASE_URL="${DBURL:-${DATABASE_URL:-}}"
export DEFAULT_TOKO_ID="$(envget DEFAULT_TOKO_ID)"
export NODE_ENV=production
node scripts/sync-changelog-from-git.js || echo "  (changelog git gagal, lanjut)"
node scripts/sync-changelog-from-markdown.js --apply || echo "  (changelog markdown gagal, lanjut)"
if [ -n "${EXTRA_CHANGELOG:-}" ]; then
  UPDATE_JUDUL="$EXTRA_CHANGELOG" node scripts/log-app-update.js update || echo "  (changelog manual gagal)"
fi

echo ""
echo "=============================================="
echo " DEPLOY SELESAI"
echo "=============================================="
echo " commit : $(git rev-parse --short $COMMIT_BARU)"
echo " backup : $BK"
echo " stash  : $(git stash list | wc -l) entri"
'@

# --- 2b. Uji lokal dulu (typecheck) ---
Langkah 2 5 "Uji lokal sebelum kirim ke VPS..."
$rc = Jalankan "npx" @("tsc", "--noEmit", "-p", "tsconfig.json")
if ($rc -ne 0) {
  Tulis "      Typecheck GAGAL - deploy dibatalkan." "Red"
  exit 1
}
Tulis "      Typecheck OK" "Green"

# --- 3. Kirim & jalankan di VPS ---
Langkah 3 5 "Kirim & jalankan di VPS (ketik password root kalau diminta)..."
Tulis "      Menunggu SSH..." "DarkGray"

$extraEnv = ""
if ($Changelog) {
  $esc = $Changelog.Replace('\', '\\').Replace('"', '\"').Replace('$', '\$').Replace('`', '\`')
  $extraEnv = "EXTRA_CHANGELOG=`"$esc`" "
}

$tmpFile = Join-Path $env:TEMP ("mma-deploy-" + [guid]::NewGuid().ToString('N') + ".sh")
$isi = ($remoteScript -replace "`r`n", "`n")
[IO.File]::WriteAllText($tmpFile, $isi, (New-Object Text.UTF8Encoding $false))
Tulis ("      Skrip remote siap (" + [math]::Round((Get-Item $tmpFile).Length / 1KB, 1) + " KB)") "DarkGray"

# SSH juga menulis info ke stderr -> jalankan tanpa ErrorActionPreference=Stop.
$sebelum = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  Get-Content -LiteralPath $tmpFile -Raw | ssh $VPS_HOST "cat > /tmp/mma-deploy.sh && $extraEnv bash /tmp/mma-deploy.sh; rc=`$?; rm -f /tmp/mma-deploy.sh; exit `$rc"
  $kode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $sebelum
}
Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue

if ($kode -eq 2) {
  Tulis ""
  Tulis "DEPLOY DIBATALKAN: branch VPS divergen dari GitHub." "Red"
  Tulis "Production TIDAK diubah. Lihat daftar commit di atas." "Red"
  exit 2
}
if ($kode -ne 0) {
  Tulis ""
  Tulis "Deploy gagal (kode $kode). Lihat pesan di atas." "Red"
  Tulis "Cek log : ssh $VPS_HOST `"pm2 logs $APP_NAME --lines 60 --nostream`"" "Yellow"
  Tulis "Backup  : ssh $VPS_HOST `"cat /root/.deploy-terakhir`"" "Yellow"
  exit $kode
}

# --- 4. Verifikasi ---
Langkah 4 5 "Verifikasi website..."
Start-Sleep -Seconds 3
$ok = $false
$code = "000"
for ($i = 1; $i -le 3; $i++) {
  $code = curl.exe -s -o NUL -w "%{http_code}" --max-time 20 "https://erp-mma.tech/login"
  if ($code -eq "200") { $ok = $true; break }
  Tulis "      percobaan $i : HTTP $code, ulangi..." "DarkGray"
  Start-Sleep -Seconds 4
}
if ($ok) {
  Tulis "      erp-mma.tech online (HTTP 200)" "Green"
} else {
  Tulis "      Website merespon HTTP $code - cek: pm2 logs $APP_NAME" "Yellow"
}

# --- 5. Ringkasan ---
Langkah 5 5 "Ringkasan"
$head = (git rev-parse --short HEAD) 2>&1
Tulis "      Commit : $head" "Gray"

Tulis ""
Tulis "Deploy selesai!" "Green"
Tulis "  https://erp-mma.tech" "Cyan"
if (-not $ok) {
  Tulis "  PERINGATAN: verifikasi HTTP belum 200 - periksa manual." "Yellow"
}
Tulis ""

# --- 2. SSH ke VPS: pull + install + build + restart ---
Write-Host "[2/4] SSH ke VPS (ketik password root kalau diminta)..." -ForegroundColor Yellow
Write-Host "      Menunggu password SSH..." -ForegroundColor DarkGray

$remoteCmd = "set -e; cd $VPS_PATH; git pull origin main; npm install --no-audit --no-fund; node scripts/run-migrations.js; rm -rf .next; npm run build; pm2 restart $APP_NAME; pm2 save"

# Catat changelog otomatis dari commit baru (selalu, tanpa perlu flag manual)
$remoteCmd += "; set -a; . ./.env.local; set +a; node scripts/sync-changelog-from-git.js"

# Catat changelog dari file Markdown (CHANGELOG.md / docs/*.md) — idempoten.
# Non-fatal: bila gagal, deploy tetap dianggap sukses (entri bisa disusulkan nanti).
$remoteCmd += "; node scripts/sync-changelog-from-markdown.js --apply || echo 'PERINGATAN: sinkron changelog Markdown gagal (deploy tetap lanjut)'"

# Catat changelog tambahan manual bila diminta (opsional)
if ($Changelog) {
  $esc = $Changelog.Replace('`', '``').Replace('"', '`"').Replace('$', '`$')
  $remoteCmd += "; UPDATE_JUDUL=`"$esc`" node scripts/log-app-update.js update"
}

ssh $VPS_HOST $remoteCmd
if ($LASTEXITCODE -ne 0) { Write-Host "SSH gagal." -ForegroundColor Red; exit 1 }

# --- 3. Verifikasi ---
Write-Host "[3/4] Verifikasi website..." -ForegroundColor Yellow
Start-Sleep -Seconds 3
$code = curl.exe -s -o NUL -w "%{http_code}" --max-time 20 "https://erp-mma.tech/login"
if ($code -eq "200") {
  Write-Host "      erp-mma.tech online (HTTP $code)" -ForegroundColor Green
} else {
  Write-Host "      Website merespon HTTP $code - cek: pm2 logs $APP_NAME" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Deploy selesai!" -ForegroundColor Green
Write-Host "  https://erp-mma.tech" -ForegroundColor Cyan
Write-Host ""
