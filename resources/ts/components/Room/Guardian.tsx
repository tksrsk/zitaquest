import React, { useEffect, useRef } from "react";

type GuardianModule = typeof import("./guardianModel");

declare const require: NodeRequire & {
  ensure(dependencies: string[], load: (require: NodeRequire) => void,
    onError: (error: unknown) => void, chunkName: string): void;
};

function loadGuardianModel() {
  return new Promise<GuardianModule>((resolve, reject) => {
    require.ensure([], require => resolve(require("./guardianModel")), reject, "guardian-model");
  });
}

interface Props {
  element: React.RefObject<HTMLDivElement>;
  rotation?: number[][];
  bearing?: number | null;
  shield: boolean;
  attacking: boolean;
  onUnavailable: () => void;
}

export function Guardian(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  current.current = props;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let canceled = false;
    let frame: number;
    let dispose: (() => void) | undefined;
    const lost = (event: Event) => {
      event.preventDefault();
      current.current.onUnavailable();
    };
    element.addEventListener("webglcontextlost", lost);
    loadGuardianModel().then(({ createGuardianModel }) => {
      if (canceled) return;
      const scene = createGuardianModel(element);
      dispose = scene.dispose;
      const start = performance.now();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let lastDraw = -100;
      const draw = (now: number) => {
        if (now - lastDraw > 31) {
          const blend = lastDraw < 0 ? 1 : 1 - Math.exp(-(now - lastDraw) / 95);
          lastDraw = now;
          const { shield, attacking, rotation, bearing } = current.current;
          scene.draw(reduced ? 0 : ((now - start) / 1000) % 120, shield, attacking, blend, rotation, bearing);
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }).catch(() => {
      if (!canceled) current.current.onUnavailable();
    });
    return () => {
      canceled = true;
      cancelAnimationFrame(frame);
      element.removeEventListener("webglcontextlost", lost);
      dispose?.();
    };
  }, []);

  return <div className="room-guardian" ref={props.element} aria-hidden="true">
    <canvas ref={canvas} width={200} height={200} />
  </div>;
}
