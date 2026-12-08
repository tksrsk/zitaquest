import { useEffect, useState } from "react";
import { createPatternDetector, loadPatternImage } from "./imagePattern";
import { roomService } from "./useRoom";

export function usePattern(id: string, token: string | undefined, checkpoint: number, searching: boolean) {
  const [state, setState] = useState<{
    checkpoint: number;
    match?: ReturnType<typeof createPatternDetector>;
    scan?: (video: HTMLVideoElement) => boolean;
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!searching || !token) return;
    let canceled = false;
    setState(undefined);
    roomService.imageTarget(id, token, checkpoint).then(loadPatternImage).then(image => {
      if (canceled) return;
      const match = createPatternDetector(image);
      let hits = 0;
      setState({
        checkpoint,
        match,
        scan(video) {
          hits = match(video, video.videoWidth, video.videoHeight) ? hits + 1 : 0;
          return hits >= 2;
        },
      });
    }).catch(() => {
      if (!canceled) setState({ checkpoint, failed: true });
    });
    return () => { canceled = true; };
  }, [searching, token, id, checkpoint, attempt]);

  return {
    current: state?.checkpoint === checkpoint ? state : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}
