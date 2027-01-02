"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Satu kamera → WebRTC. Server NEXBILL hanya mengantar jabat tangan (POST /api/cctv/offer); gambarnya
 * langsung dari PC outlet ke browser ini. Lihat lib/cctv/protocol.ts.
 */

export type StreamPhase = "connecting" | "live" | "error";
/** server = pesan dari kamera/agent; p2p = jaringan memblokir video; codec = tersambung tanpa gambar. */
export type StreamProblem = { kind: "server"; message: string } | { kind: "p2p" } | { kind: "codec" };

const RETRY_MS = [3_000, 8_000, 20_000, 60_000];
const FIRST_FRAME_MS = 15_000;
const HIDDEN_PAUSE_MS = 60_000;

// Layar 16 kamera tidak boleh membuka 16 jabat tangan serentak: PC outlet dan DVR lama kewalahan.
const MAX_HANDSHAKES = 4;
let active = 0;
const waiting: (() => void)[] = [];
async function handshakeSlot(): Promise<() => void> {
  if (active >= MAX_HANDSHAKES) await new Promise<void>((r) => waiting.push(r));
  else active++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = waiting.shift();
    if (next) next(); // slot dipindahkan, jumlah aktif tetap
    else active--;
  };
}

/** Kandidat ICE dikumpulkan dulu (maks. 1,5 dtk) karena jabat tangannya sekali jalan. */
function iceReady(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => pc.iceGatheringState === "complete" && done();
    const timer = setTimeout(done, 1500);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export function useCctvStream(opts: { cameraId: string; quality: "main" | "sub"; iceServers: RTCIceServer[]; withAudio?: boolean }) {
  const { cameraId, quality, iceServers, withAudio = false } = opts;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<StreamPhase>("connecting");
  const [problem, setProblem] = useState<StreamProblem | null>(null);
  const [paused, setPaused] = useState(false);
  const [nonce, setNonce] = useState(0);
  const ice = useRef(iceServers);
  useEffect(() => {
    ice.current = iceServers;
  }, [iceServers]);

  // Tab disembunyikan lebih dari semenit → lepas kamera, hemat kuota internet outlet.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      if (document.hidden) timer = setTimeout(() => setPaused(true), HIDDEN_PAUSE_MS);
      else setPaused(false);
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    let attempt = 0;
    let useMain = quality === "main";
    let pc: RTCPeerConnection | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let frameTimer: ReturnType<typeof setTimeout> | undefined;
    let dropTimer: ReturnType<typeof setTimeout> | undefined;
    const video = videoRef.current;
    const abort = new AbortController();

    const closePc = () => {
      clearTimeout(frameTimer);
      clearTimeout(dropTimer);
      pc?.close();
      pc = null;
    };
    const fail = (p: StreamProblem, retry = true) => {
      if (stopped) return;
      closePc();
      setProblem(p);
      setPhase("error");
      if (retry) retryTimer = setTimeout(() => void open(), RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
    };

    const open = async (): Promise<void> => {
      setPhase("connecting");
      const release = await handshakeSlot();
      try {
        if (stopped) return;
        const conn = new RTCPeerConnection({ iceServers: ice.current, bundlePolicy: "max-bundle" });
        pc = conn;
        const media = new MediaStream();
        conn.addTransceiver("video", { direction: "recvonly" });
        if (withAudio) conn.addTransceiver("audio", { direction: "recvonly" });
        conn.ontrack = (e) => {
          media.addTrack(e.track);
          if (video && video.srcObject !== media) video.srcObject = media;
        };
        conn.onconnectionstatechange = () => {
          if (pc !== conn) return;
          clearTimeout(dropTimer);
          if (conn.connectionState === "failed") fail({ kind: "p2p" });
          // "disconnected" sering pulih sendiri (WiFi berkedip) — beri waktu dulu.
          else if (conn.connectionState === "disconnected") dropTimer = setTimeout(() => fail({ kind: "p2p" }), 6000);
        };
        await conn.setLocalDescription(await conn.createOffer());
        await iceReady(conn);
        if (stopped) return;
        const res = await fetch("/api/cctv/offer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cameraId, quality: useMain ? "main" : "sub", sdp: conn.localDescription?.sdp }),
          signal: abort.signal,
        });
        const out = (await res.json().catch(() => ({}))) as { sdp?: string; error?: string; code?: string };
        if (stopped || pc !== conn) return;
        if (!res.ok || !out.sdp) {
          if (out.code === "stream" && !useMain) {
            useMain = true;
            closePc();
            retryTimer = setTimeout(() => void open(), 0);
            return;
          }
          return fail({ kind: "server", message: out.error ?? `HTTP ${res.status}` }, out.code !== "auth");
        }
        await conn.setRemoteDescription({ type: "answer", sdp: out.sdp });
        frameTimer = setTimeout(() => {
          if (pc === conn && !video?.videoWidth) fail({ kind: conn.connectionState === "connected" ? "codec" : "p2p" });
        }, FIRST_FRAME_MS);
      } catch (err) {
        if (!stopped) fail({ kind: "server", message: (err as Error).message });
      } finally {
        release();
      }
    };

    // Gambar pertama benar-benar tampil — bukan sekadar "tersambung".
    const onFrame = () => {
      if (stopped || !video?.videoWidth) return;
      clearTimeout(frameTimer);
      attempt = 0;
      setProblem(null);
      setPhase("live");
    };
    video?.addEventListener("playing", onFrame);
    video?.addEventListener("resize", onFrame);
    void open();

    return () => {
      stopped = true;
      abort.abort();
      clearTimeout(retryTimer);
      closePc();
      video?.removeEventListener("playing", onFrame);
      video?.removeEventListener("resize", onFrame);
      if (video) video.srcObject = null;
    };
  }, [cameraId, quality, withAudio, paused, nonce]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { videoRef, phase, problem, retry };
}
