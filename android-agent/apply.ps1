# Memasang "Mode Penghubung TV" (android-agent) ke proyek Android NEXBILL (folder ..\android).
#
# Kenapa skrip terpisah: 'bubblewrap update' (dijalankan android\build.ps1) menghapus lalu menulis ulang
# proyek Android dari twa-manifest.json, sehingga kode Java tambahan & perubahan manifest akan hilang.
# Sumber aslinya disimpan di android-agent\ dan dipasang ulang oleh skrip ini SETIAP kali sebelum build.
# Aman dijalankan berkali-kali (bagian yang sudah terpasang dikenali dari penanda NEXBILL-AGENT).
#
#   powershell -ExecutionPolicy Bypass -File .\apply.ps1            # biasanya dipanggil oleh android\build.ps1
param(
  [string]$AndroidDir = (Join-Path $PSScriptRoot "..\android")
)
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding $false

$app = Join-Path $AndroidDir "app"
$manifestPath = Join-Path $app "src\main\AndroidManifest.xml"
$gradlePath = Join-Path $app "build.gradle"
if (-not (Test-Path $manifestPath) -or -not (Test-Path $gradlePath)) {
  throw "Proyek Android belum ada di $AndroidDir (jalankan dulu android\build.ps1 agar Bubblewrap membuatnya)."
}

# 1) Kode Java
$javaDest = Join-Path $app "src\main\java\id\nexbill\app\agent"
New-Item -ItemType Directory -Force -Path $javaDest | Out-Null
Get-ChildItem (Join-Path $javaDest "*.java") -ErrorAction SilentlyContinue | Remove-Item -Force
Copy-Item (Join-Path $PSScriptRoot "src\id\nexbill\app\agent\*.java") $javaDest -Force
Write-Host "Mode Penghubung TV: kode Java disalin ($((Get-ChildItem $javaDest -Filter *.java).Count) berkas)." -ForegroundColor DarkGray

# 2) Teks 6 bahasa
Get-ChildItem (Join-Path $PSScriptRoot "res") -Directory | ForEach-Object {
  $dest = Join-Path $app ("src\main\res\" + $_.Name)
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  Copy-Item (Join-Path $_.FullName "agent_strings.xml") $dest -Force
}

# 3) AndroidManifest.xml
$manifest = [IO.File]::ReadAllText($manifestPath)
if ($manifest -notmatch "NEXBILL-AGENT:BEGIN permissions") {
  $perms = @"
    <!-- NEXBILL-AGENT:BEGIN permissions (android-agent\apply.ps1) -->
    <uses-permission android:name="android.permission.INTERNET"/>
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>
    <uses-permission android:name="android.permission.CHANGE_NETWORK_STATE"/>
    <uses-permission android:name="android.permission.CHANGE_WIFI_STATE"/>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE"/>
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
    <uses-permission android:name="android.permission.WAKE_LOCK"/>
    <!-- NEXBILL-AGENT:END permissions -->

"@
  $idx = $manifest.IndexOf("<application")
  if ($idx -lt 0) { throw "Tag <application> tidak ditemukan di AndroidManifest.xml." }
  $manifest = $manifest.Insert($idx, $perms)
}
if ($manifest -notmatch "NEXBILL-AGENT:BEGIN components") {
  $components = @"
        <!-- NEXBILL-AGENT:BEGIN components (android-agent\apply.ps1) -->
        <activity
            android:name="id.nexbill.app.agent.AgentActivity"
            android:exported="true"
            android:label="@string/agent_title"
            android:launchMode="singleTask"
            android:theme="@android:style/Theme.Material.NoActionBar">
            <intent-filter>
                <action android:name="android.intent.action.VIEW"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <category android:name="android.intent.category.BROWSABLE"/>
                <data android:scheme="nexbill" android:host="agent"/>
            </intent-filter>
        </activity>
        <service
            android:name="id.nexbill.app.agent.AgentService"
            android:exported="false"
            android:foregroundServiceType="connectedDevice"/>
        <receiver
            android:name="id.nexbill.app.agent.AgentBootReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED"/>
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED"/>
                <action android:name="android.intent.action.QUICKBOOT_POWERON"/>
            </intent-filter>
        </receiver>
        <!-- NEXBILL-AGENT:END components -->

"@
  $idx = $manifest.LastIndexOf("</application>")
  if ($idx -lt 0) { throw "Tag </application> tidak ditemukan di AndroidManifest.xml." }
  $manifest = $manifest.Insert($idx, $components)
}
[IO.File]::WriteAllText($manifestPath, $manifest, $utf8)

# 4) build.gradle — OkHttp untuk WebSocket ke hub
$gradle = [IO.File]::ReadAllText($gradlePath)
if ($gradle -notmatch "NEXBILL-AGENT") {
  $m = [regex]::Match($gradle, "(?m)^dependencies\s*\{")
  if (-not $m.Success) { throw "Blok dependencies { } tidak ditemukan di app\build.gradle." }
  $insert = "`n    // NEXBILL-AGENT (android-agent\apply.ps1): WebSocket ke hub relay.nexbill.id`n    implementation 'com.squareup.okhttp3:okhttp:4.12.0'"
  $gradle = $gradle.Insert($m.Index + $m.Length, $insert)
  [IO.File]::WriteAllText($gradlePath, $gradle, $utf8)
}

Write-Host "Mode Penghubung TV terpasang ke proyek Android (manifest, build.gradle, teks 6 bahasa)." -ForegroundColor Green
