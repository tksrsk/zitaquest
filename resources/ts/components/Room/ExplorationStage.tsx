import React, { useEffect, useRef, useState } from "react";

const vertexSource = "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";

const fragmentSource = `
precision mediump float;
uniform vec2 resolution;
uniform float time;
uniform float reveal;
uniform float camera;
uniform float mode;

float glow(float distance, float width) {
    return exp(-abs(distance) / width);
}

float expandingRing(float radius, float elapsed, float delay, float duration, float spread) {
    float progress = clamp((elapsed - delay) / duration, 0., 1.);
    float edge = .15 + spread * (1. - pow(1. - progress, 2.));
    return glow(radius - edge, .013) * step(delay, elapsed) * (1. - progress);
}

void main() {
    vec2 p = (2. * gl_FragCoord.xy - resolution) / resolution.y;
    vec2 q = p - vec2(0., .11);
    vec3 cyan = vec3(.22, .94, .91);
    vec3 gold = vec3(1., .68, .28);
    vec3 color = vec3(.032, .055, .13);
    vec3 lights = vec3(0.);
    float horizon = max(.055, p.y + .85);

    if (p.y < -.15) {
        vec2 grid = vec2(p.x / horizon, 1. / horizon + time * .13);
        float lines = max(glow(fract(grid.x * 3.) - .5, .022),
                          glow(fract(grid.y * 1.7) - .5, .024));
        lights += vec3(.10, .25, .41) * lines * clamp(horizon, 0., 1.);
    }

    if (mode < .5) {
        vec2 offset = abs(q) - vec2(.25);
        float edge = length(max(offset, 0.)) + min(max(offset.x, offset.y), 0.);
        float corner = step(.15, min(abs(q.x), abs(q.y)));
        lights += cyan * glow(edge, .008) * (.21 + .66 * corner);
        lights += cyan * glow(q.y - .21 * cos(time * 2.), .009) * step(abs(q.x), .24) * .4;
    } else if (mode < 1.5) {
        float elapsed = clamp(reveal, 0., 1.5);
        float radius = .21 + .22 * smoothstep(.08, .74, elapsed);
        float angle = atan(q.y, q.x);
        float distance = length(vec2(q.x * 1.13, q.y));
        float ring = distance - radius + .009 * cos(angle * 12. + time * 1.8);
        lights += cyan * (.77 * glow(ring, .013) + .24 * glow(ring, .055));
        lights += gold * glow(distance - radius - .045, .008) * step(.13, fract(angle * 3.82));
        lights += cyan * .52 * glow(length(q) - (.21 + elapsed * .59), .018)
                  * (1. - smoothstep(.28, 1.03, elapsed));

        for (int i = 0; i < 24; i++) {
            float j = float(i);
            float a = j * 2.39996 + time * .09;
            float d = .24 + fract(j * .387) * .35 + elapsed * .15;
            vec2 spot = vec2(cos(a), sin(a)) * d;
            lights += mix(cyan, gold, step(.62, fract(j * .73)))
                      * glow(length(q - spot), .009) * .8
                      * (1. - smoothstep(.65, 1.5, elapsed));
        }
    } else if (mode > 2.5 && mode < 3.5) {
        float elapsed = reveal;
        float radius = length(q);
        float angle = atan(q.y, q.x);
        float corners = smoothstep(.16, .48, abs(sin(angle * 2.)));
        float lock = glow(radius - (.25 + .035 * smoothstep(.08, .46, elapsed)), .014) * corners;
        float charge = .55 + .45 * smoothstep(0., .32, elapsed);
        lights += cyan * (lock * charge * (1. - smoothstep(.47, 1.24, elapsed))
                        + expandingRing(radius, elapsed, .24, 1.12, .56));
        lights += gold * .62 * expandingRing(radius, elapsed, .49, .91, .47);
        lights += cyan * .19 * exp(-abs(elapsed - .32) * 5.) * exp(-radius * 3.);
        for (int i = 0; i < 16; i++) {
            float j = float(i);
            float direction = j * 2.39996;
            float travel = .16 + max(0., elapsed - .24) * (.22 + fract(j * .618) * .52);
            vec2 point = vec2(cos(direction), sin(direction)) * travel;
            lights += mix(cyan, gold, step(.74, fract(j * .61))) * glow(length(q - point), .007)
                    * smoothstep(.12, .32, elapsed) * (1. - smoothstep(.5, 1.43, elapsed));
        }
    } else if (mode > 3.5) {
        vec2 center = (p - vec2(0., .12)) / min(1., resolution.x / resolution.y);
        float radius = length(center);
        float angle = atan(center.y, center.x);
        float elapsed = reveal;
        float afterglow = smoothstep(.23, 2.75, elapsed);
        float burst = smoothstep(0., .13, elapsed) * (1. - smoothstep(.22, 1.7, elapsed));
        float rays = pow(max(0., cos((angle - time * .18) * 12.)), 10.);
        float column = exp(-abs(center.x) * (18. - min(1., abs(center.y)) * 7.));
        vec3 warm = vec3(1., .91, .65);
        lights += burst * (gold * rays * .62 * exp(-radius * 1.5) + warm * column * .76);
        lights += warm * .93 * expandingRing(radius, elapsed, 0., 1.48, 1.37);
        lights += gold * .81 * expandingRing(radius, elapsed, .23, 1.32, 1.57);

        if (elapsed < 3.4) for (int i = 0; i < 48; i++) {
            float j = float(i);
            float progress = clamp((elapsed - fract(j * .37) * .32) / 3., 0., 1.);
            float direction = j * 2.39996;
            float distance = (.28 + fract(j * .618) * 1.29) * (1. - pow(1. - progress, 3.));
            vec2 position = vec2(cos(direction), sin(direction)) * distance;
            position.y -= progress * progress * 1.45;
            float rotation = direction + progress * 9.;
            vec2 offset = center - position;
            vec2 spin = vec2(cos(rotation), sin(rotation));
            vec2 piece = abs(vec2(dot(offset, spin), dot(offset, vec2(-spin.y, spin.x))));
            float edge = max(piece.x - (.008 + fract(j * .23) * .007), piece.y - .021);
            float alpha = (1. - smoothstep(-.002, .004, edge)) * smoothstep(0., .055, progress)
                        * (1. - smoothstep(.65, 1., progress));
            vec3 paper = mix(gold, warm, step(.47, fract(j * .81)));
            lights += mix(paper, cyan, step(.79, fract(j * .81))) * alpha;
        }
        lights += afterglow * gold * (.32 + .13 * rays) * exp(-radius * 1.8);
        lights += afterglow * gold * .21 * glow(radius - (.42 + .022 * sin(time * 1.2)), .075);

        float aspect = resolution.x / resolution.y;
        for (int i = 0; i < 20; i++) {
            float j = float(i);
            float phase = fract(time / 12. + j * .618);
            float drift = sin(time * .7 + j) * .08;
            vec2 position = vec2((fract(j * .733) * 2. - 1.) * aspect + drift, 1.12 - phase * 2.24);
            vec2 offset = p - position;
            float spin = .008 + abs(cos(time * 1.6 + j)) * .011;
            float edge = max(abs(offset.x + offset.y * .38) - spin, abs(offset.y) - .018);
            float visibility = smoothstep(0., .13, phase) * (1. - smoothstep(.81, 1., phase));
            vec3 paper = mix(gold, vec3(.98, .92, .72), step(.58, fract(j * .417)));
            lights += afterglow * paper * .72 * visibility * (1. - smoothstep(-.003, .005, edge));
        }
    }

    float cameraMix = mode > 3.5 ? camera * (1. - smoothstep(1.3, 3.45, reveal)) : camera;
    float opacity = mix(1., clamp(.10 + max(lights.r, max(lights.g, lights.b)), .10, .94), cameraMix);
    gl_FragColor = vec4(color + lights, opacity);
}
`;

export const FOUND_DURATION = 1450;
export const CLEAR_DURATION = 3600;
export const CLEAR_RESULT_DELAY = 1030;

type Mode = "search" | "gate" | "idle" | "found" | "clear";
const modes: Record<Mode, number> = { search: 0, gate: 1, idle: 2, found: 3, clear: 4 };

function initScene(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false });
  if (!gl) return null;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };

  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const dispose = () => {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
  };
  if (!vertex || !fragment || !program || !buffer) {
    dispose();
    return null;
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const resolution = gl.getUniformLocation(program, "resolution");
  const time = gl.getUniformLocation(program, "time");
  const reveal = gl.getUniformLocation(program, "reveal");
  const camera = gl.getUniformLocation(program, "camera");
  const mode = gl.getUniformLocation(program, "mode");

  return {
    draw(elapsed: number, progress: number, view: Mode, showCamera: boolean, reduced: boolean) {
      const pixels = canvas.clientWidth * canvas.clientHeight;
      const scale = view === "clear"
        ? Math.min(window.devicePixelRatio || 1, Math.sqrt(450000 / Math.max(1, pixels)))
        : Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(time, reduced ? 0 : elapsed);
      gl.uniform1f(reveal, progress);
      gl.uniform1f(camera, showCamera ? 1 : 0);
      gl.uniform1f(mode, modes[view]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose,
  };
}

interface StageProps {
  mode: Mode;
  camera?: boolean;
  animate?: boolean;
  video?: React.RefObject<HTMLVideoElement>;
  children: React.ReactNode;
}

export function ExplorationStage({ mode, camera = false, animate = false, video, children }: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [available, setAvailable] = useState(false);
  const sceneRef = useRef<ReturnType<typeof initScene>>(null);
  const cameraVisible = useRef(camera);
  cameraVisible.current = camera;
  const cameraChanged = mode !== "clear" && camera;

  useEffect(() => {
    const element = canvas.current!;
    const initialize = () => {
      sceneRef.current = initScene(element);
      setAvailable(Boolean(sceneRef.current));
    };
    const lost = (event: Event) => {
      event.preventDefault();
      sceneRef.current = null;
      setAvailable(false);
    };
    initialize();
    element.addEventListener("webglcontextlost", lost);
    element.addEventListener("webglcontextrestored", initialize);
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
      element.removeEventListener("webglcontextlost", lost);
      element.removeEventListener("webglcontextrestored", initialize);
    };
  }, []);

  useEffect(() => {
    if (!available) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const duration = (mode === "found" ? FOUND_DURATION : mode === "clear" ? CLEAR_DURATION : 1500) / 1000;
    const ambient = mode === "clear";
    const continuous = ambient || (mode === "search" && cameraChanged);
    const moving = !reduced && (animate || continuous);
    let frame: number;
    let lastDraw = -Infinity;
    const render = (now: number) => {
      const elapsed = moving ? (now - start) / 1000 : duration;
      const progress = ambient && !animate ? duration : elapsed;
      sceneRef.current?.draw(ambient ? elapsed % 120 : elapsed, progress, mode, cameraVisible.current, reduced);
      lastDraw = now;
    };
    const draw = (now: number) => {
      if (!ambient || now - start < 1700 || now - lastDraw >= 40) render(now);
      if (moving && (continuous || (now - start) / 1000 < duration)) {
        frame = requestAnimationFrame(draw);
      }
    };
    const resize = () => render(performance.now());
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [mode, cameraChanged, animate, available]);

  return (
    <div className={"room-stage" + (mode === "clear" ? " room-stage-clear-result" : "")}>
      {video && <video ref={video} autoPlay playsInline muted aria-hidden="true" />}
      <canvas ref={canvas} aria-hidden="true" />
      {!available && mode === "search" && <div className="room-scan-frame" aria-hidden="true" />}
      <div className="room-stage-content">{children}</div>
    </div>
  );
}
