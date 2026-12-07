import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

export function useCamera(active: boolean, onCode: (code: string) => Promise<void>) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  handler.current = onCode;
  const [enabled, setEnabled] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active || !enabled) {
      setLive(false);
      return;
    }

    const element = video.current;
    if (!element) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number;
    let pending = false;
    let lastCode = "";
    let lastRead = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    const read = async () => {
      if (pending || !context || !element.videoWidth || element.readyState < 2) return;
      const scale = Math.min(1, 640 / Math.max(element.videoWidth, element.videoHeight));
      const width = Math.round(element.videoWidth * scale);
      const height = Math.round(element.videoHeight * scale);
      canvas.width = width;
      canvas.height = height;
      context.drawImage(element, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const code = jsQR(pixels.data, width, height);
      if (!code || (code.data === lastCode && Date.now() - lastRead < 2000)) return;
      lastCode = code.data;
      lastRead = Date.now();
      pending = true;
      try {
        await handler.current(code.data);
      } finally {
        pending = false;
      }
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("カメラを使うには、このページをHTTPSで開いてください。");
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment" } });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        element.srcObject = stream;
        await element.play();
        if (stopped) return;
        setLive(true);
        timer = window.setInterval(read, 300);
      } catch (failure) {
        stream?.getTracks().forEach(track => track.stop());
        element.srcObject = null;
        if (!stopped) {
          setLive(false);
          setEnabled(false);
          setError(failure.name === "Error" ? failure.message : "カメラを開けません。ブラウザのカメラ許可を確認してください。");
        }
      }
    };

    start();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      element.srcObject = null;
    };
  }, [active, enabled]);

  return {
    video,
    live,
    opening: active && enabled && !live,
    error,
    open: () => {
      setError("");
      setEnabled(true);
    },
  };
}
