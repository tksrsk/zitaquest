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
    }

    float opacity = mix(1., clamp(.10 + max(lights.r, max(lights.g, lights.b)), .10, .94), camera);
    gl_FragColor = vec4(color + lights, opacity);
}
`;

type Mode = "search" | "gate" | "idle";
const modes: Record<Mode, number> = { search: 0, gate: 1, idle: 2 };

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
    draw(elapsed: number, view: Mode, showCamera: boolean, reduced: boolean) {
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(time, reduced ? 0 : elapsed);
      gl.uniform1f(reveal, reduced ? 1.5 : elapsed);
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
    let frame: number;
    const draw = (now: number) => {
      const elapsed = (now - start) / 1000;
      sceneRef.current?.draw(animate || (mode === "search" && camera) ? elapsed : 1.5, mode, camera, reduced);
      if (!reduced && ((mode === "search" && camera) || (animate && elapsed < 1.5))) {
        frame = requestAnimationFrame(draw);
      }
    };
    const resize = () => {
      sceneRef.current?.draw(1.5, mode, camera, reduced);
    };
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [mode, camera, animate, available]);

  return (
    <div className="room-stage">
      {video && <video ref={video} autoPlay playsInline muted aria-hidden="true" />}
      <canvas ref={canvas} aria-hidden="true" />
      {!available && mode === "search" && <div className="room-scan-frame" aria-hidden="true" />}
      <div className="room-stage-content">{children}</div>
    </div>
  );
}
