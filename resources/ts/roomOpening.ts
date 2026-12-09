import * as THREE from "three";
import { createGuardianModel } from "./components/Room/guardianModel";
import { drawEnergyOrb } from "./components/Room/energyOrb";

interface OpeningFrame {
  encounter: boolean;
  riddle: boolean;
  progress: number;
  reduced: boolean;
}

const film = document.querySelector<HTMLElement>(".film");
const guardian = film?.querySelector<HTMLCanvasElement>(".guardian");
const projectiles = film?.querySelector<HTMLCanvasElement>(".projectiles");
const context = projectiles?.getContext("2d");

if (film && guardian && projectiles && context) {
  const modelCanvas = guardian;
  const orbCanvas = projectiles;
  const orbContext = context;
  let model: ReturnType<typeof createGuardianModel> | null = null;
  let attempted = false;
  let visible = false;
  const clamp = (value: number) => Math.max(0, Math.min(1, value));

  film.addEventListener("openingframe", event => {
    const { encounter, progress, reduced } = (event as CustomEvent<OpeningFrame>).detail;
    if (!encounter) {
      if (visible) {
        modelCanvas.style.opacity = "0";
        orbContext.clearRect(0, 0, orbCanvas.clientWidth, orbCanvas.clientHeight);
        visible = false;
      }
      return;
    }

    if (!attempted) {
      attempted = true;
      try {
        model = createGuardianModel(modelCanvas);
      } catch (error) {
        console.warn("Opening guardian renderer unavailable", error);
      }
    }

    const width = orbCanvas.clientWidth;
    const height = orbCanvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (orbCanvas.width !== pixelWidth || orbCanvas.height !== pixelHeight) {
      orbCanvas.width = pixelWidth;
      orbCanvas.height = pixelHeight;
    }
    orbContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    orbContext.clearRect(0, 0, width, height);

    visible = true;
    const reveal = reduced ? 1 : clamp(progress / .16) * clamp((1 - progress) / .20);
    const impact = .68;
    modelCanvas.style.opacity = String(reveal);
    model?.draw(reduced ? 0 : progress * 3.4, progress < impact, progress > .18 && progress < .56, 1);
    if (reduced || progress < .25 || progress > .94) return;

    const x = width * .5;
    const y = height * .43;
    const scale = Math.min(width, height);
    const time = progress * 3400;
    const enemy = clamp((progress - .35) / (impact - .35));
    const player = clamp((progress - .48) / (impact - .48));
    const collisionX = x + scale * .09;
    const collisionY = y + scale * .13;

    if (progress < impact) {
      drawEnergyOrb(orbContext, time, x + (collisionX - x) * enemy, y + (collisionY - y) * enemy, scale * (.026 + enemy * .038), true);
      if (player > 0) {
        for (let i = 4; i >= 0; i--) {
          const travel = Math.max(0, player - i * .07);
          orbContext.globalAlpha = 1 - i / 5;
          drawEnergyOrb(orbContext, time, width * .72 + (collisionX - width * .72) * travel,
            height * .76 + (collisionY - height * .76) * travel, scale * (.04 - i * .005), false);
        }
      }
    } else {
      const burst = clamp((progress - impact) / .26);
      orbContext.globalAlpha = 1 - burst;
      drawEnergyOrb(orbContext, time, collisionX, collisionY, scale * (.08 + burst * .32), false);
      orbContext.strokeStyle = "#ffd793";
      orbContext.lineWidth = 2.5;
      for (let i = 0; i < 18; i++) {
        const angle = i * 2.39996;
        const radius = scale * (.04 + burst * (.14 + i % 5 * .022));
        orbContext.beginPath();
        orbContext.moveTo(collisionX + Math.cos(angle) * radius, collisionY + Math.sin(angle) * radius);
        orbContext.lineTo(collisionX + Math.cos(angle) * (radius + 8), collisionY + Math.sin(angle) * (radius + 8));
        orbContext.stroke();
      }
    }
    orbContext.globalAlpha = 1;
  });
}

const riddle = film?.querySelector<HTMLCanvasElement>(".riddle");

function createQuestionMark(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 30);
  camera.position.z = 7;
  const mark = new THREE.Group();
  scene.add(mark);
  scene.add(new THREE.HemisphereLight(0xf1e7ff, 0x413384, 2.6));
  const key = new THREE.DirectionalLight(0xb4fdff, 3.2);
  key.position.set(3, 4, 5);
  scene.add(key);
  const material = new THREE.MeshStandardMaterial({
    color: 0x5eb8e5, emissive: 0x205a9c, emissiveIntensity: .7, metalness: .47, roughness: .29,
  });
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.59, .62, 0), new THREE.Vector3(-.48, .97, 0),
    new THREE.Vector3(-.07, 1.14, 0), new THREE.Vector3(.46, .99, 0),
    new THREE.Vector3(.6, .61, 0), new THREE.Vector3(.4, .26, 0),
    new THREE.Vector3(.04, -.03, 0), new THREE.Vector3(0, -.38, 0),
  ]);
  mark.add(new THREE.Mesh(new THREE.TubeGeometry(path, 44, .175, 16), material));
  const ends = [path.getPoint(0), path.getPoint(1), new THREE.Vector3(0, -.95, 0)];
  ends.forEach((point, index) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(index === 2 ? .20 : .175, 20, 16), material);
    cap.position.copy(point);
    mark.add(cap);
  });
  let size = 0;
  return (progress: number, reduced: boolean) => {
    const pixels = Math.min(512, Math.max(1, Math.round(canvas.clientWidth * (devicePixelRatio || 1))));
    if (pixels !== size) {
      size = pixels;
      renderer.setSize(size, size, false);
    }
    mark.rotation.y = reduced ? 0 : (progress - .5) * 1.34;
    mark.position.y = reduced ? 0 : .1 * Math.sin(progress * Math.PI);
    renderer.render(scene, camera);
  };
}

if (film && riddle) {
  const canvas = riddle;
  let mark: ReturnType<typeof createQuestionMark> | undefined;
  let attempted = false;
  film.addEventListener("openingframe", event => {
    const { riddle: show, progress, reduced } = (event as CustomEvent<OpeningFrame>).detail;
    if (show && !attempted) {
      attempted = true;
      try {
        mark = createQuestionMark(canvas);
      } catch (error) {
        console.warn("Opening question mark renderer unavailable", error);
      }
    }
    canvas.style.opacity = !show ? "0" : reduced ? "1" : String(Math.min(1, progress * 7, (1 - progress) * 7));
    if (show) mark?.(progress, reduced);
  });
}
