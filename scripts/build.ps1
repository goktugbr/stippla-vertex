<#
  Stippla Vertex - Windows derlemesi. SPDX-License-Identifier: GPL-3.0-or-later
  Kurulum dosyasını Vertex-builds\test içine koyar. Denenince bir üst klasöre taşınır; Studio oradakileri önerir.
#>
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path "$PSScriptRoot\..").Path
. (Join-Path (Split-Path $Root) '_toolchain\env.ps1')
$env:RUSTUP_TOOLCHAIN = '1.99.1'
$env:CARGO_TARGET_DIR = Join-Path $Root 'target'
Push-Location $Root
try {
    if (-not (Test-Path node_modules)) { npm ci; if ($LASTEXITCODE) { throw 'npm ci' } }
    npm test -- --run; if ($LASTEXITCODE) { throw 'test' }
    npx tauri build --bundles nsis; if ($LASTEXITCODE) { throw 'tauri build' }
} finally { Pop-Location }
$out = Join-Path (Split-Path $Root) 'Vertex-builds\test'
New-Item -ItemType Directory -Force $out | Out-Null
$exe = Get-ChildItem (Join-Path $env:CARGO_TARGET_DIR 'release\bundle\nsis\*.exe') | Sort-Object LastWriteTime | Select-Object -Last 1
Copy-Item -Force $exe.FullName $out
Write-Host "Tamam: $(Join-Path $out $exe.Name)"
