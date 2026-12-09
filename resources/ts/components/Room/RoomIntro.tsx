import React, { useState } from "react";
import { RoomState } from "../../service/Room";

interface Props {
  timing: NonNullable<RoomState["intro"]>;
  busy: boolean;
  error?: string;
  onSkip: () => void;
}

export function RoomIntro({ timing, busy, error, onSkip }: Props) {
  const [source] = useState(() => {
    const start = Date.now() - (timing.durationMs - timing.remainingMs);
    return "/opening.html?room=1&start=" + start + "&duration=" + timing.durationMs;
  });

  return (
    <main className="room-intro" aria-label="探索開始のオープニング">
      <iframe src={source} title="探索開始のオープニング" tabIndex={-1} />
      <div className="room-intro-actions">
        <button type="button" onClick={onSkip} disabled={busy}>
          {busy ? "切り替え中…" : "全員でスキップ"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
