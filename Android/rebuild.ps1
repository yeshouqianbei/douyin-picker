param([string]$Aapt2 = 'aapt2.exe')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Force -Path ./build | Out-Null
if (!(Test-Path ./build/shiying-key.pk8)) { & ./signkey.ps1 }
& $Aapt2 compile --dir framework -o attr.zip
& $Aapt2 link -x --manifest framework.xml -o attr.apk attr.zip
& $Aapt2 compile --dir res -o res.zip
& $Aapt2 link --manifest manifest/AndroidManifest.xml -I attr.apk -A assets -o unaligned.apk res.zip
node --check assets/app.js
python dex.py
python pack.py
node sign.mjs
node verify.mjs
python check_dex.py
& $Aapt2 dump badging ./build/Shiying-Android-v1.0.1.apk
