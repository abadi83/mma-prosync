#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
exec 9>"$HOME/.mma-finkami-warehouse.lock"
flock -n 9 || exit 0
build=$(mktemp -d)
trap 'rm -rf -- "$build"' EXIT
node ./node_modules/typescript/bin/tsc --target es2022 --module commonjs --moduleResolution node --skipLibCheck --strict --outDir "$build" lib/finKamiWarehouseSync.ts
NODE_ENV=production node -e 'require("@next/env").loadEnvConfig(process.cwd()); require(process.argv[1]).syncWarehouse().then(r => { const failed = r.stores.filter(s => s.failed).length; console.log(JSON.stringify({ stores: r.stores.length, failed, discoveryFailed: r.discoveryFailed })); if (failed || r.discoveryFailed) process.exitCode = 1; }).catch(() => { console.error("Sinkronisasi gudang FinKami gagal."); process.exitCode = 1; });' "$build/lib/finKamiWarehouseSync.js"
