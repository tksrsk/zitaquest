import React, { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "@material-ui/core";

import { assessPatternCapture } from "../Room/imagePattern";
import { useCamera } from "../Room/useCamera";

interface Props {
  onClose: () => void;
  onCapture: (image: string) => void;
}

const guidance = {
  sparse: "図柄の特徴が少なめです。もう少し近づくか、明るい場所で撮ってください。",
  clustered: "特徴が枠の一部に偏っています。図柄全体が枠に入るように合わせてください。",
  ready: "図柄を登録できる状態です。枠の内側だけを保存します。",
};

export function PatternCapture({ onClose, onCapture }: Props) {
  const camera = useCamera(true, false, async () => {});
  const start = useRef(camera.open);
  const frame = useRef<HTMLDivElement>(null);
  const context = useRef<CanvasRenderingContext2D | null>(null);
  const [quality, setQuality] = useState<ReturnType<typeof assessPatternCapture>>(null);

  const assess = () => {
    if (!frame.current || !camera.video.current || !context.current) return null;
    return assessPatternCapture(context.current, camera.video.current, frame.current);
  };

  useEffect(() => {
    context.current = document.createElement("canvas").getContext("2d");
    start.current();
  }, []);

  useEffect(() => {
    if (!camera.live) {
      setQuality(null);
      return;
    }
    const check = () => setQuality(assess());
    check();
    const timer = window.setInterval(check, 350);
    return () => window.clearInterval(timer);
  }, [camera.live]);

  const capture = () => {
    const current = assess();
    setQuality(current);
    if (current === "ready" && context.current) {
      onCapture(context.current.canvas.toDataURL("image/jpeg", 0.76));
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="pattern-capture-title"
      PaperProps={{ className: "room-pattern-dialog" }}>
      <h2 id="pattern-capture-title">図柄を撮影</h2>
      <div className="room-pattern-preview">
        <video ref={camera.video} autoPlay muted playsInline aria-hidden="true" />
        <div ref={frame} className={"room-pattern-guide" + (quality === "ready" ? " is-ready" : "")} aria-hidden="true" />
      </div>
      <p role={camera.error ? "alert" : "status"}>
        {camera.error || (!camera.available
          ? "この接続ではカメラを開けません。HTTPSで開くか、「画像を選ぶ」を使ってください。"
          : camera.opening ? "カメラを準備中…"
          : camera.needsPlayback ? "映像を表示して、図柄を枠に合わせてください。"
          : quality ? guidance[quality] : "背景がなるべく入らないよう、図柄を枠に合わせてください。")}
      </p>
      <div className="room-pattern-buttons">
        <Button type="button" onClick={onClose}>キャンセル</Button>
        {camera.available && !camera.live && !camera.opening && (
          <Button type="button" variant="contained" color="primary" onClick={camera.needsPlayback ? camera.resume : camera.open}>
            {camera.needsPlayback ? "映像を表示する" : "カメラを開く"}
          </Button>
        )}
        {camera.live && (
          <Button type="button" variant="contained" color="primary" onClick={capture} disabled={quality !== "ready"}>撮影する</Button>
        )}
      </div>
    </Dialog>
  );
}
