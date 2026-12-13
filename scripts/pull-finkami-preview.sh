#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
exec 9>"$HOME/.mma-finkami-preview.lock"
flock -n 9 || exit 0
build=$(mktemp -d)
trap 'rm -rf -- "$build"' EXIT
NODE_ENV=production node -e 'require("@next/env").loadEnvConfig(process.cwd()); const result = require("node:child_process").spawnSync(process.execPath, process.argv.slice(1), {stdio:"inherit"}); process.exit(result.status ?? 1)' ./node_modules/typescript/bin/tsc --target es2022 --module commonjs --moduleResolution node --skipLibCheck --strict --outDir "$build" lib/finKamiScheduled.ts
NODE_ENV=production node -e 'require("@next/env").loadEnvConfig(process.cwd()); require(process.argv[1]).pullScheduledPreview().then(r => { console.log(JSON.stringify({date:r.date, stores:r.stores.length, done:r.stores.filter(s=>s.status==="done").length, skippedRows:r.stores.reduce((n,s)=>n+(s.skipped||0),0), error:r.error})); if (r.error || r.stores.some(s=>s.status!=="done")) process.exitCode=1; }).catch(()=>{ console.error("Gagal menyimpan preview FinKami."); process.exitCode=1; });' "$build/lib/finKamiScheduled.js"
