# Mode Penghubung TV — aplikasi Android NEXBILL

HP Android outlet menjadi penghubung TV (pengganti NexbillAgent/Termux) untuk **Android TV / Google TV**.
Samsung/LG belum (perintahnya ditolak dengan pesan jelas; tetap lewat NexbillAgent di PC).

- `src/id/nexbill/app/agent/` — AdbCrypto (kunci RSA + format kunci publik adb), AdbClient (protokol ADB lewat TCP 5555),
  TvCommands (port `buildCommandPlan`/parser dari `nexbill-agent-dist/index.js`), TvController, AgentService
  (foreground service + WebSocket ke `wss://relay.nexbill.id`), AgentActivity (layar setelan, deep link `nexbill://agent`),
  AgentBootReceiver.
- `res/values*/agent_strings.xml` — 6 bahasa.
- `apply.ps1` — menyalin kode ke `android/app/...`, menambal AndroidManifest (blok `NEXBILL-AGENT:BEGIN/END`) dan
  dependensi OkHttp. Dipanggil otomatis oleh `android/build.ps1`; aman dijalankan berulang.
- `test/run-tests.sh` — tes inti (JDK + Node, tanpa SDK Android) dengan adbd palsu.

Batasan: hanya "Network debugging" (adb TCP 5555). "Wireless debugging" (TLS/pairing Android 11+) belum didukung.
Token HP: tombol "Minta token untuk HP" di Kontrol Perangkat (`POST /api/devices/relay-agent-token-request {kind:"phone"}`).
