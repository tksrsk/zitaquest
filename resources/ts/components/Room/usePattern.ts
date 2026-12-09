import { useEffect, useRef, useState } from "react";
import { loadPatternImage } from "./imagePattern";
import { PatternAnchor, placeVideoAnchor, prepareMindPattern } from "./mindPattern";
import { roomService } from "./useRoom";

export const patternModeLabels = {
  standard: "MindAR 標準",
  color: "MindAR ＋ 色補助",
};

export type PatternMode = keyof typeof patternModeLabels;
type MatchPattern = (source: CanvasImageSource, width: number, height: number) => Promise<boolean>;

export function usePattern(id: string, token: string | undefined, checkpoint: number, searching: boolean, mode: PatternMode) {
  const [state, setState] = useState<{
    checkpoint: number;
    mode: PatternMode;
    match?: MatchPattern;
    scan?: (video: HTMLVideoElement) => Promise<boolean>;
    locate?: (video: HTMLVideoElement) => Promise<boolean>;
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  const anchor = useRef<PatternAnchor | null>(null);
  const [position, setPosition] = useState<{ checkpoint: number; anchor: PatternAnchor }>();
  const targetCheckpoint = useRef(checkpoint);
  if (targetCheckpoint.current !== checkpoint) {
    targetCheckpoint.current = checkpoint;
    anchor.current = null;
  }

  useEffect(() => {
    if (!searching || !token) return;
    let canceled = false;
    let dispose: (() => void) | undefined;
    setState(undefined);
    roomService.imageTarget(id, token, checkpoint).then(loadPatternImage).then(async image => {
      if (canceled) return;
      const detector = await prepareMindPattern(image, mode === "color");
      if (canceled) {
        detector.dispose();
        return;
      }
      dispose = detector.dispose;
      let misses = 0;
      const locate = async (video: HTMLVideoElement) => {
        if (!video.clientWidth || !video.clientHeight || video.readyState < 2) return false;
        try {
          const hit = await detector.locate(video, video.videoWidth, video.videoHeight);
          if (canceled) return false;
          if (!hit) {
            if (++misses >= 4 && anchor.current) {
              anchor.current = null;
              setPosition(undefined);
            }
            return false;
          }
          misses = 0;
          const projected = placeVideoAnchor(video, hit);
          const previous = anchor.current;
          const next = previous ? { x: previous.x * .3 + projected.x * .7, y: previous.y * .3 + projected.y * .7 } : projected;
          anchor.current = next;
          setPosition({ checkpoint, anchor: next });
          return true;
        } catch {
          if (!canceled) setState({ checkpoint, mode, failed: true });
          return false;
        }
      };
      setState({
        checkpoint,
        mode,
        match: async (source, width, height) => Boolean(await detector.locate(source, width, height)),
        scan: locate,
        locate,
      });
    }).catch(() => {
      if (!canceled) setState({ checkpoint, mode, failed: true });
    });
    return () => {
      canceled = true;
      dispose?.();
    };
  }, [searching, token, id, checkpoint, attempt, mode]);

  return {
    anchor: position?.checkpoint === checkpoint ? position.anchor : null,
    current: state?.checkpoint === checkpoint && state.mode === mode ? state : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}
