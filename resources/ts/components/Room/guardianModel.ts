import * as THREE from "three";

const shieldOutline = [
  [-.94, .83], [-.6, 1.17], [0, 1.28], [.6, 1.17], [.94, .83],
  [.88, -.26], [.61, -.75], [0, -1.24], [-.61, -.75], [-.88, -.26],
];

function shieldDepth(x: number, y: number) {
  return .94 + .44 * Math.max(0, 1 - (x * x / .94 + .52 * y * y));
}

function insideShield(x: number, y: number) {
  let inside = false;
  for (let i = 0, previous = shieldOutline.length - 1; i < shieldOutline.length; previous = i++) {
    const [ax, ay] = shieldOutline[i];
    const [bx, by] = shieldOutline[previous];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function buildShield() {
  const group = new THREE.Group();
  const vertices: number[] = [];
  for (let i = 0; i < shieldOutline.length; i++) {
    const next = shieldOutline[(i + 1) % shieldOutline.length];
    for (const [x, y] of [[0, 0], shieldOutline[i], next]) vertices.push(x, y, shieldDepth(x, y));
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const panel = new THREE.MeshBasicMaterial({ color: 0x87caff, transparent: true, opacity: .25, side: THREE.DoubleSide, depthWrite: false });
  const face = new THREE.Mesh(surface, panel);
  face.renderOrder = 5;
  group.add(face);

  const perimeter = shieldOutline.map(([x, y]) => new THREE.Vector3(x, y, shieldDepth(x, y) + .018));
  const curve = new THREE.CatmullRomCurve3(perimeter, true, "catmullrom", .15);
  const rim = new THREE.MeshBasicMaterial({ color: 0xffc27f, transparent: true, opacity: .82 });
  const edge = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .025, 6, true), rim);
  edge.renderOrder = 6;
  group.add(edge);

  const segments: number[] = [];
  for (let row = -4; row <= 4; row++) {
    for (let column = -2; column <= 2; column++) {
      const x = column * .35 + (row % 2) * .175;
      const y = row * .255;
      const points = Array.from({ length: 6 }, (_, side) => {
        const angle = side * Math.PI / 3 + Math.PI / 6;
        return [x + .20 * Math.cos(angle), y + .20 * Math.sin(angle)];
      });
      for (let side = 0; side < points.length; side++) {
        const [ax, ay] = points[side];
        const [bx, by] = points[(side + 1) % points.length];
        if (insideShield(ax, ay) && insideShield(bx, by)) {
          segments.push(ax, ay, shieldDepth(ax, ay) + .025, bx, by, shieldDepth(bx, by) + .025);
        }
      }
    }
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
  const seams = new THREE.LineBasicMaterial({ color: 0xb9ecff, transparent: true, opacity: .47, depthWrite: false });
  const lattice = new THREE.LineSegments(grid, seams);
  lattice.renderOrder = 7;
  group.add(lattice);

  return { group, panel, rim, seams };
}

export function createGuardianModel(canvas: HTMLCanvasElement) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, .1, 40);
  camera.position.set(0, .26, 7.35);
  camera.lookAt(0, 0, 0);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  scene.add(new THREE.HemisphereLight(0xead9ff, 0x513f69, 2.5));

  for (const [color, intensity, x, y, z] of [
    [0xffd4a4, 3.2, -4, 5, 3],
    [0x7f94ff, 2.6, 4, 2, -4],
    [0xabffe8, 1.05, 1, -3, 4],
  ]) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const armor = new THREE.MeshStandardMaterial({ color: 0x493772, roughness: .33, metalness: .53, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: 0xd29955, roughness: .32, metalness: .72 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x171a37, roughness: .32, metalness: .34 });
  const crystal = new THREE.MeshStandardMaterial({ color: 0x7ee8df, roughness: .17, metalness: .26,
    emissive: 0x279b9f, emissiveIntensity: 1.15, flatShading: true });
  const energy = new THREE.MeshBasicMaterial({ color: 0x96fff0, transparent: true, opacity: .72 });
  const guardian = new THREE.Group();
  const anchor = new THREE.Group();
  anchor.add(guardian);
  scene.add(anchor);
  const rotationMatrix = new THREE.Matrix4();
  const orientation = new THREE.Quaternion();
  const localFacing = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const standing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

  function piece(geometry: THREE.BufferGeometry, material: THREE.Material,
    position: [number, number, number], scale: [number, number, number] = [1, 1, 1], group = guardian) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    group.add(mesh);
    return mesh;
  }

  piece(new THREE.IcosahedronGeometry(1, 1), inner, [0, .01, 0], [.68, .79, .57]);
  piece(new THREE.DodecahedronGeometry(.8), armor, [0, 0, 0], [.86, .98, .72]).rotation.z = .34;
  const gemstone = piece(new THREE.OctahedronGeometry(.62), crystal, [0, .02, .34], [.75, 1.16, .73]);
  const iris = piece(new THREE.OctahedronGeometry(.20), energy, [0, .03, .77], [.75, 1.28, .7]);
  piece(new THREE.IcosahedronGeometry(.54), armor, [0, .67, .02], [.88, .68, 1.08]).rotation.z = .52;
  piece(new THREE.ConeGeometry(.18, .53, 5), trim, [0, 1.02, .1]);

  const shoulders = [-1, 1].map(side => {
    const joint = new THREE.Group();
    joint.position.set(side * .69, .02, .04);
    joint.rotation.z = -side * .27;
    guardian.add(joint);
    piece(new THREE.IcosahedronGeometry(.52), armor, [side * .14, .19, 0], [1.04, 1.2, .82], joint);
    piece(new THREE.IcosahedronGeometry(.38), trim, [side * .17, .25, .13], [1.15, 1.04, .8], joint);
    piece(new THREE.IcosahedronGeometry(.35), armor, [side * .27, .27, .24], [1.27, .91, .72], joint);
    piece(new THREE.OctahedronGeometry(.17), crystal, [side * .37, .27, .43], undefined, joint);
    piece(new THREE.CylinderGeometry(.14, .25, .56, 5), inner, [side * .08, -.25, 0], undefined, joint);
    piece(new THREE.ConeGeometry(.24, .75, 5), armor, [side * .1, -.60, .08], undefined, joint).rotation.z = Math.PI + side * .16;
    return joint;
  });

  piece(new THREE.TorusGeometry(.49, .043, 9, 48), trim, [0, .01, .58], [1, 1.17, 1]).rotation.z = Math.PI / 4;
  piece(new THREE.ConeGeometry(.39, .84, 5), armor, [0, -.68, 0]).rotation.z = Math.PI;
  piece(new THREE.ConeGeometry(.15, .40, 5), crystal, [0, -1.04, 0]).rotation.z = Math.PI;
  const shield = buildShield();
  guardian.add(shield.group);
  const motes = Array.from({ length: 11 }, (_, i) => piece(
    new THREE.OctahedronGeometry(i % 3 === 0 ? .041 : .022), energy, [0, 0, 0],
  ));

  let attacking = false;
  let size = 0;
  return {
    draw(time: number, shielded: boolean, charging: boolean, blend: number, rotation?: number[][], bearing?: number | null) {
      const pixels = Math.min(512, Math.max(64, Math.ceil(canvas.clientWidth * (window.devicePixelRatio || 1) / 64) * 64));
      if (size !== pixels) {
        size = pixels;
        renderer.setSize(pixels, pixels, false);
      }
      shield.group.visible = shielded;
      if (attacking !== charging) {
        attacking = charging;
        crystal.color.setHex(attacking ? 0xff8f87 : 0x7ee8df);
        crystal.emissive.setHex(attacking ? 0xe33456 : 0x279b9f);
        energy.color.setHex(attacking ? 0xff9e8b : 0x96fff0);
        shield.rim.color.setHex(attacking ? 0xff8a79 : 0xffc27f);
        shield.panel.color.setHex(attacking ? 0xff8b8d : 0x87caff);
        shield.seams.color.setHex(attacking ? 0xffb6ac : 0xb9ecff);
      }
      if (rotation) {
        const [x, y, z] = rotation;
        // Convert from camera coordinates (+Y down, +Z away) to Three coordinates.
        rotationMatrix.set(x[0], -x[1], -x[2], 0, -y[0], y[1], y[2], 0, -z[0], z[1], z[2], 0, 0, 0, 0, 1);
        orientation.setFromRotationMatrix(rotationMatrix).normalize();
        // Stand on the marker plane, then turn around the guardian’s vertical axis.
        orientation.multiply(standing).multiply(localFacing.setFromAxisAngle(up, bearing ?? 0));
        anchor.quaternion.slerp(orientation, blend);
      }
      guardian.rotation.set(-.08, rotation ? 0 : .23 + Math.sin(time * .62) * .14, 0);
      guardian.position.y = Math.sin(time * 1.35) * .09;
      shield.panel.opacity = .23 + .06 * Math.sin(time * 2.2);
      gemstone.rotation.y = time * .65;
      iris.rotation.y = -time * 1.65;
      crystal.emissiveIntensity = attacking ? 1.65 + .65 * Math.sin(time * 6) : 1.13 + .18 * Math.sin(time * 2.1);
      shoulders.forEach((shoulder, i) => { shoulder.position.y = Math.sin(time * 1.8 + i * 1.4) * .08; });
      motes.forEach((mote, i) => {
        const phase = time * (.29 + i % 3 * .075) + i * 2.39996;
        mote.position.set(Math.cos(phase) * (1.22 + i % 3 * .14), Math.sin(time * .62 + i) * 1.02,
          Math.sin(phase) * (1.05 + i % 4 * .07));
        mote.rotation.set(time + i, phase, phase);
      });
      renderer.render(scene, camera);
    },
    dispose() {
      const materials = new Set<THREE.Material>();
      guardian.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry.dispose();
          materials.add(object.material as THREE.Material);
        }
      });
      materials.forEach(material => material.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
