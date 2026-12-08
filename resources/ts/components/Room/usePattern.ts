import { useEffect, useState } from "react";
import { loadPatternImage } from "./imagePattern";
import { prepareMindPattern } from "./mindPattern";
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
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);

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
      const { match } = detector;
      dispose = detector.dispose;
      setState({
        checkpoint,
        mode,
        match,
        async scan(video) {
          try {
            const found = await match(video, video.videoWidth, video.videoHeight);
            return !canceled && found;
          } catch {
            if (!canceled) setState({ checkpoint, mode, failed: true });
            return false;
          }
        },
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
    current: state?.checkpoint === checkpoint && state.mode === mode ? state : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}
