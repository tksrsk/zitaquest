import React, { useEffect, useRef } from "react";

interface Props {
  x: number;
  y: number;
  shield: boolean;
  attacking: boolean;
  onUnavailable: () => void;
}

const vertexCode = `
attribute vec2 vertex;
varying vec2 screen;
void main() {
    screen = vertex;
    gl_Position = vec4(vertex, 0.0, 1.0);
}
`;

const fragmentCode = `
precision mediump float;
varying vec2 screen;
uniform float time;
uniform bool shielded;
uniform bool attacking;

mat2 rotation(float a) {
    return mat2(cos(a), -sin(a), sin(a), cos(a));
}

vec2 model(vec3 p) {
    vec3 q = p;
    q.xz = rotation(time * .8) * q.xz;
    q.xy = rotation(.19) * q.xy;
    vec3 a = abs(q);
    float body = (a.x + a.y + a.z - .68) * .57735;
    float eye = length(p - vec3(0., .025, .45)) - .2;
    vec2 surface = body < eye ? vec2(body, 1.) : vec2(eye, 2.);

    vec3 orbit = p;
    orbit.yz = rotation(.71) * orbit.yz;
    orbit.xy = rotation(time * .31) * orbit.xy;
    float ring = length(vec2(length(orbit.xz) - .76, orbit.y)) - .025;
    if (shielded && ring < surface.x) surface = vec2(ring, 3.);

    for (int i = 0; i < 3; i++) {
        float angle = time * 1.2 + float(i) * 2.0944;
        vec3 point = vec3(cos(angle) * .62, sin(angle) * .25, sin(angle) * .62);
        vec3 shard = abs(q - point);
        float edge = (shard.x + shard.y + shard.z - .16) * .57735;
        if (edge < surface.x) surface = vec2(edge, 4.);
    }
    return surface;
}

void main() {
    vec3 origin = vec3(0., 0., 3.2);
    vec3 direction = normalize(vec3(screen * 1.1, -3.));
    float travel = 0.;
    vec2 hit = vec2(0.);
    vec3 point = origin;
    for (int i = 0; i < 40; i++) {
        point = origin + direction * travel;
        hit = model(point);
        if (hit.x < .004 || travel > 4.6) break;
        travel += hit.x;
    }

    if (hit.x >= .004 || travel > 4.6) {
        float glow = .20 * exp(-7. * dot(screen, screen));
        gl_FragColor = vec4(attacking ? vec3(1., .28, .46) : vec3(.53, .32, 1.), glow);
        return;
    }

    vec2 e = vec2(.005, 0.);
    vec3 normal = normalize(vec3(
        model(point + e.xyy).x - model(point - e.xyy).x,
        model(point + e.yxy).x - model(point - e.yxy).x,
        model(point + e.yyx).x - model(point - e.yyx).x
    ));
    float light = max(0., dot(normal, normalize(vec3(-.42, .8, 1.))));
    float rim = pow(1. - max(0., dot(normal, -direction)), 2.);
    vec3 material = vec3(.41, .2, .66);
    if (hit.y == 2.) material = attacking ? vec3(1., .3, .47) : vec3(.73, .58, 1.);
    if (hit.y == 3.) material = vec3(1., .72, .33);
    if (hit.y == 4.) material = vec3(.55, .88, .98);
    gl_FragColor = vec4(material * (.46 + light * .73) + rim * .19, 1.);
}
`;

function createGuardian(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false });
  if (!gl) return null;

  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  };
  if (!vertex || !fragment || !program || !buffer) {
    dispose();
    return null;
  }

  gl.shaderSource(vertex, vertexCode);
  gl.compileShader(vertex);
  gl.shaderSource(fragment, fragmentCode);
  gl.compileShader(fragment);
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
  const position = gl.getAttribLocation(program, "vertex");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const time = gl.getUniformLocation(program, "time");
  const shield = gl.getUniformLocation(program, "shielded");
  const attack = gl.getUniformLocation(program, "attacking");
  gl.viewport(0, 0, canvas.width, canvas.height);

  return {
    draw(elapsed: number, properties: Props) {
      gl.uniform1f(time, elapsed);
      gl.uniform1i(shield, Number(properties.shield));
      gl.uniform1i(attack, Number(properties.attacking));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose,
  };
}

export function Guardian(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  current.current = props;

  useEffect(() => {
    const element = canvas.current!;
    const scene = createGuardian(element);
    if (!scene) {
      current.current.onUnavailable();
      return;
    }
    const lost = (event: Event) => {
      event.preventDefault();
      current.current.onUnavailable();
    };
    element.addEventListener("webglcontextlost", lost);
    const start = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastDraw = -100;
    let frame: number;
    const draw = (now: number) => {
      if (now - lastDraw > 31) {
        lastDraw = now;
        scene.draw(reduced ? 0 : ((now - start) / 1000) % 120, current.current);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("webglcontextlost", lost);
      scene.dispose();
    };
  }, []);

  return <div className="room-guardian" style={{ left: props.x * 100 + "%", top: props.y * 100 + "%" }} aria-hidden="true">
    <canvas ref={canvas} width={200} height={200} />
  </div>;
}
