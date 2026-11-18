<#
Builds the folder that infra/modules/tagger zips into the EC2 user_data: build/worker

Only the worker's runtime modules (the import closure of worker.py): config, store, tagger, vocab.
Dev-only files (check_vocab.py, README.md, deploy/, __pycache__) and requirements.txt (passed to the
module as a variable, not unpacked from the zip) are left out, so the bundle stays inside EC2's 16 KB
user_data limit.

Run from anywhere:  ./scripts/build-worker.ps1
#>
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'build/worker'
$src = Join-Path $root 'worker'

# Start clean so a removed file cannot linger in the zip.
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null

# worker.py (the entrypoint) and the modules it imports. Keep this in step with the worker's imports.
$files = @('worker.py', 'config.py', 'store.py', 'tagger.py', 'vocab.py')
foreach ($f in $files) { Copy-Item -Path (Join-Path $src $f) -Destination $out }

Write-Host "Built $out with: $($files -join ', ')"
