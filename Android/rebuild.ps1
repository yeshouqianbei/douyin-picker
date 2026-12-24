param([string]$AndroidJar="$env:ANDROID_HOME/platforms/android-34/android.jar",
      [string]$BuildTools="$env:ANDROID_HOME/build-tools/34.0.0")
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location $PSScriptRoot
$Aapt2=Join-Path $BuildTools 'aapt2.exe'
$Apk='./build/Shiying-Android-v1.3.0-beta.1.apk'
$classes=Join-Path $PSScriptRoot ("build/classes-"+[guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $classes | Out-Null
if (!(Test-Path ./build/shiying-key.pk8)) { & ./signkey.ps1 }
node --check assets/app.js
node --check assets/stickers.js
javac -encoding UTF-8 --release 8 -d build/tests src/Transfer.java test/TransferTest.java
java -cp build/tests cn.shiying.picker.TransferTest
& $Aapt2 compile --dir res -o build/res.zip
& $Aapt2 link --manifest manifest/AndroidManifest.xml -I $AndroidJar -A assets -o build/resources.apk build/res.zip
javac -encoding UTF-8 --release 8 -classpath $AndroidJar -d $classes src/Transfer.java src/Stickers.java src/MainActivity.java
jar cf build/app.jar -C $classes .
java -cp "$BuildTools/lib/d8.jar" com.android.tools.r8.D8 --lib $AndroidJar --min-api 29 --output build build/app.jar
Copy-Item build/resources.apk build/unsigned.apk -Force
jar uf build/unsigned.apk -C build classes.dex
& "$BuildTools/zipalign.exe" -f 4 build/unsigned.apk build/aligned.apk
java -jar "$BuildTools/lib/apksigner.jar" sign --key build/shiying-key.pk8 --cert build/shiying-cert.der --out $Apk build/aligned.apk
java -jar "$BuildTools/lib/apksigner.jar" verify --verbose --print-certs $Apk
& "$BuildTools/zipalign.exe" -c 4 $Apk
& $Aapt2 dump badging $Apk
