import { useEffect, useRef, useState } from "react";
import { readQr } from "./readQr";

function cameraError(name: string): string {
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "カメラへのアクセスが拒否されました。このサイトとブラウザアプリの両方でカメラを許可してください。";
    case "NotFoundError":
    case "OverconstrainedError":
      return "使えるカメラが見つかりません。";
    case "NotReadableError":
    case "AbortError":
      return "カメラを起動できませんでした。ほかのタブやアプリでカメラを使っている場合は閉じてください。";
    case "InvalidStateError":
      return "このタブを開いた状態で、もう一度お試しください。";
    default:
      return "カメラに接続できません。このURLをSafariやChromeで直接開いてお試しください。";
  }
}

export function useCamera(
  active: boolean,
  scanning: boolean,
  onCode: (code: string) => Promise<void>,
  readImage?: (video: HTMLVideoElement) => boolean | Promise<boolean>,
) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  const scanEnabled = useRef(scanning);
  const imageReader = useRef(readImage);
  const resumePlayback = useRef<(() => Promise<void>) | null>(null);
  const restorePlayback = useRef<(() => void) | null>(null);
  const reconnectAttempted = useRef(false);
  handler.current = onCode;
  scanEnabled.current = scanning;
  imageReader.current = readImage;
  const [enabled, setEnabled] = useState(false);
  const [live, setLive] = useState(false);
  const [needsPlayback, setNeedsPlayback] = useState(false);
  const [error, setError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const available = window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function";

  useEffect(() => {
    if (!scanning) reconnectAttempted.current = false;
    if (scanning && reconnecting && active && enabled) {
      reconnectAttempted.current = true;
      setReconnecting(false);
      setConnectionAttempt(attempt => attempt + 1);
    }
  }, [scanning, reconnecting, active, enabled]);

  useEffect(() => {
    if (scanning && !needsPlayback) restorePlayback.current?.();
  }, [scanning, needsPlayback]);

  useEffect(() => {
    if (!active || !enabled || !available) {
      setLive(false);
      setNeedsPlayback(false);
      setReconnecting(false);
      return;
    }

    const element = video.current;
    if (!element) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number;
    let pending = false;
    let playing = false;
    let lastCode = "";
    let lastRead = 0;
    const context = document.createElement("canvas").getContext("2d");

    const read = async () => {
      if (stopped || !scanEnabled.current || pending || !context || !element.videoWidth || element.readyState < 2) return;
      const detect = imageReader.current;
      pending = true;
      try {
        const code = detect
          ? await detect(element) ? "image" : null
          : readQr(context, element, element.videoWidth, element.videoHeight, 640);
        if (stopped || !scanEnabled.current || imageReader.current !== detect) return;
        if (!code || (code === lastCode && Date.now() - lastRead < 2000)) return;
        lastCode = code;
        lastRead = Date.now();
        await handler.current(code);
      } finally {
        pending = false;
      }
    };

    const onStreamEnded = () => {
      if (stopped) return;
      setLive(false);
      setNeedsPlayback(false);
      resumePlayback.current = null;
      restorePlayback.current = null;
      if (!reconnectAttempted.current) {
        setError("");
        setReconnecting(true);
      } else {
        setEnabled(false);
        setError("カメラとの接続が切れました。もう一度ひらいてください。");
      }
    };

    const release = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach(track => {
        track.removeEventListener("ended", onStreamEnded);
        track.stop();
      });
      element.srcObject = null;
    };

    const play = async () => {
      if (stopped || playing) return;
      playing = true;
      try {
        element.muted = true;
        element.playsInline = true;
        await element.play();
        if (stopped) return;
        resumePlayback.current = null;
        setNeedsPlayback(false);
        setError("");
        setLive(true);
        window.clearInterval(timer);
        timer = window.setInterval(read, 300);
      } catch (failure) {
        if (stopped) return;
        if (failure.name === "NotAllowedError") {
          setLive(false);
          resumePlayback.current = play;
          setNeedsPlayback(true);
          setError("カメラには接続できました。「映像を表示する」を押して再生してください。");
          return;
        }
        release();
        setError("カメラには接続できましたが、映像を再生できませんでした。");
        setEnabled(false);
      } finally {
        playing = false;
      }
    };

    const recoverPause = () => {
      if (scanEnabled.current && !resumePlayback.current && element.paused && stream?.active) {
        play();
      }
    };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
      } catch (failure) {
        if (!stopped) {
          setError(cameraError(failure.name));
          setEnabled(false);
        }
        return;
      }
      if (stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      stream.getVideoTracks().forEach(track => track.addEventListener("ended", onStreamEnded));
      element.srcObject = stream;
      restorePlayback.current = recoverPause;
      element.addEventListener("pause", recoverPause);
      await play();
    };

    start();
    return () => {
      stopped = true;
      resumePlayback.current = null;
      restorePlayback.current = null;
      element.removeEventListener("pause", recoverPause);
      release();
    };
  }, [active, enabled, available, connectionAttempt]);

  return {
    video,
    live,
    available,
    needsPlayback,
    opening: active && enabled && !live && !needsPlayback,
    error,
    open: () => {
      reconnectAttempted.current = false;
      setError("");
      setEnabled(true);
    },
    resume: () => resumePlayback.current?.(),
    close: () => {
      const source = video.current?.srcObject;
      if (source && "getTracks" in source) source.getTracks().forEach(track => track.stop());
      setEnabled(false);
    },
  };
}
