#!/usr/bin/env bash
# Uji inti Mode Penghubung TV (tanpa Android SDK): bash android-agent/test/run-tests.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mktemp -d)"
JAVAC="javac"
command -v javac >/dev/null 2>&1 || JAVAC="java -m jdk.compiler/com.sun.tools.javac.Main"
$JAVAC -d "$OUT" "$HERE"/../src/id/nexbill/app/agent/AdbCrypto.java "$HERE"/../src/id/nexbill/app/agent/AdbClient.java "$HERE"/../src/id/nexbill/app/agent/TvCommands.java "$HERE"/../src/id/nexbill/app/agent/TvController.java "$HERE"/AgentCoreTest.java
node "$HERE/fake-adbd.js" 15561 approve & P1=$!
node "$HERE/fake-adbd.js" 15562 deny & P2=$!
node "$HERE/fake-adbd.js" 15563 tls & P3=$!
trap 'kill $P1 $P2 $P3 2>/dev/null || true' EXIT
sleep 1
java -cp "$OUT" AgentCoreTest 15561 15562 15563
