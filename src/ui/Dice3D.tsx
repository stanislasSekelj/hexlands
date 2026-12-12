// 3D physics dice. The engine decides the result; here we:
//  1. simulate a throw headlessly with cannon-es and record every frame,
//  2. see which face ended up on top,
//  3. rotate the *visual* die by a cube symmetry so the engine's value is the
//     face on top, then replay the recording.
// The dice look physical, but the outcome stays deterministic and fair.

import * as CANNON from 'cannon-es';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { diceHit } from './sound';

export interface DiceRoll {
  key: number;
  values: [number, number];
}

// BoxGeometry material order: +x, -x, +y, -y, +z, -z. Opposite faces sum to 7.
const FACE_VALUES = [1, 6, 2, 5, 3, 4];
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};

interface DieStyle {
  face: string;
  pip: string;
  glow: boolean;
}
const STYLES: DieStyle[] = [
  { face: '#d8cdb2', pip: '#5a0f0f', glow: false }, // bone with dried-blood pips
  { face: '#17131d', pip: '#ff6a2a', glow: true }, // obsidian with ember pips
];

function faceTexture(value: number, style: DieStyle): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  g.fillStyle = style.face;
  g.fillRect(0, 0, size, size);
  // Grain / wear
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${style.glow ? '255,255,255' : '40,25,10'},${Math.random() * 0.06})`;
    g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  for (const [x, y] of PIPS[value]) {
    const r = value === 1 ? 30 : 22;
    if (style.glow) {
      g.shadowColor = style.pip;
      g.shadowBlur = 18;
    }
    g.beginPath();
    g.arc(x * size, y * size, r, 0, Math.PI * 2);
    g.fillStyle = style.pip;
    g.fill();
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(x * size - 4, y * size - 4, r * 0.45, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface Bounds {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

interface Recording {
  frames: Float32Array[][]; // [die][frame] = [px,py,pz,qx,qy,qz,qw]
  hits: { frame: number; v: number }[];
  topFace: number[]; // face index that ended up on top, per die
}

function simulate(bounds: Bounds): Recording {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -50, 0) });
  world.allowSleep = true;
  const diceMat = new CANNON.Material('dice');
  const floorMat = new CANNON.Material('floor');
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, floorMat, { friction: 0.35, restitution: 0.35 }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, diceMat, { friction: 0.2, restitution: 0.5 }));

  const plane = (pos: CANNON.Vec3, axis: CANNON.Vec3, angle: number) => {
    const b = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    b.position.copy(pos);
    b.quaternion.setFromAxisAngle(axis, angle);
    world.addBody(b);
  };
  const X = new CANNON.Vec3(1, 0, 0);
  const Y = new CANNON.Vec3(0, 1, 0);
  plane(new CANNON.Vec3(0, 0, 0), X, -Math.PI / 2); // floor
  plane(new CANNON.Vec3(bounds.xMin, 0, 0), Y, Math.PI / 2); // left wall, faces +x
  plane(new CANNON.Vec3(bounds.xMax, 0, 0), Y, -Math.PI / 2); // right wall
  plane(new CANNON.Vec3(0, 0, bounds.zMin), Y, 0); // far wall, faces +z
  plane(new CANNON.Vec3(0, 0, bounds.zMax), Y, Math.PI); // near wall

  const hits: Recording['hits'] = [];
  let frame = 0;
  const dice = [0, 1].map((i) => {
    const body = new CANNON.Body({
      mass: 1,
      material: diceMat,
      shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)),
      linearDamping: 0.12,
      angularDamping: 0.12,
      sleepSpeedLimit: 0.25,
      sleepTimeLimit: 0.25,
    });
    body.position.set(bounds.xMin + 0.9 + i * 0.4, 2.5 + i * 1.1, bounds.zMax - 0.9 - i * 1.2);
    body.quaternion.setFromEuler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    body.velocity.set(11 + Math.random() * 5, 2 + Math.random() * 2, -(5 + Math.random() * 4));
    body.angularVelocity.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40);
    body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 1.5 && !hits.some((h) => Math.abs(h.frame - frame) < 3)) hits.push({ frame, v });
    });
    world.addBody(body);
    return body;
  });

  const frames: Float32Array[][] = [[], []];
  for (frame = 0; frame < 60 * 6; frame++) {
    world.step(1 / 60);
    dice.forEach((b, i) => {
      frames[i].push(
        new Float32Array([b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]),
      );
    });
    if (frame > 30 && dice.every((b) => b.sleepState === CANNON.Body.SLEEPING)) break;
  }

  const up = new THREE.Vector3(0, 1, 0);
  const topFace = dice.map((b) => {
    const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    let best = 0;
    let bestDot = -Infinity;
    FACE_NORMALS.forEach((n, i) => {
      const d = n.clone().applyQuaternion(q).dot(up);
      if (d > bestDot) {
        bestDot = d;
        best = i;
      }
    });
    return best;
  });
  return { frames, hits, topFace };
}

export function Dice3D({ roll, onSettled }: { roll: DiceRoll | null; onSettled: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    dice: THREE.Mesh[];
    bounds: Bounds;
  } | null>(null);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  const [visible, setVisible] = useState(false);

  // One-time three.js setup.
  useEffect(() => {
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 17, 8);
    camera.lookAt(0, 0, 0.6);

    scene.add(new THREE.HemisphereLight(0x8a7fa8, 0x120c08, 0.7));
    const key = new THREE.DirectionalLight(0xffd2a0, 2.4);
    key.position.set(-4, 12, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = key.shadow.camera.bottom = -10;
    key.shadow.camera.right = key.shadow.camera.top = 10;
    key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.PointLight(0x9a5cff, 30, 20);
    rim.position.set(5, 3, -4);
    scene.add(rim);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const geometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.12);
    const dice = STYLES.map((style) => {
      const materials = FACE_VALUES.map((v) => {
        const map = faceTexture(v, style);
        return new THREE.MeshStandardMaterial({
          map,
          roughness: style.glow ? 0.25 : 0.55,
          metalness: style.glow ? 0.3 : 0.0,
          emissive: style.glow ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
          emissiveMap: style.glow ? map : null,
          emissiveIntensity: style.glow ? 0.45 : 0,
        });
      });
      const mesh = new THREE.Mesh(geometry, materials);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });

    const bounds: Bounds = { xMin: -5, xMax: 5, zMin: -3, zMax: 3 };
    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // Fit the physics walls to what the camera can see on the floor.
      const ray = new THREE.Raycaster();
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = (x: number, y: number) => {
        ray.setFromCamera(new THREE.Vector2(x, y), camera);
        return ray.ray.intersectPlane(ground, new THREE.Vector3());
      };
      const topL = hit(-0.92, 0.9);
      const botL = hit(-0.92, -0.92);
      if (!topL || !botL) return;
      bounds.xMin = Math.max(topL.x, botL.x);
      bounds.xMax = -bounds.xMin;
      bounds.zMin = topL.z;
      bounds.zMax = botL.z;
      renderer.render(scene, camera);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    engineRef.current = { renderer, scene, camera, dice, bounds };
    return () => {
      ro.disconnect();
      // The renderer does not own what it drew: each geometry, material and texture is freed here,
      // and the WebGL context given back, or every game played would hold on to one more.
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      host.removeChild(renderer.domElement);
      engineRef.current = null;
    };
  }, []);

  // Play a roll whenever a new one arrives.
  useEffect(() => {
    const eng = engineRef.current;
    if (!roll || !eng) return;
    const rec = simulate(eng.bounds);

    // Rotation offsets that put the engine's value on the face that landed up.
    const offsets = roll.values.map((value, i) => {
      const want = FACE_NORMALS[FACE_VALUES.indexOf(value)];
      const landed = FACE_NORMALS[rec.topFace[i]];
      return new THREE.Quaternion().setFromUnitVectors(want, landed);
    });

    setVisible(true);
    eng.dice.forEach((d) => (d.visible = true));
    const total = rec.frames[0].length;
    // The clock starts on the first painted frame: a frame's timestamp can be
    // earlier than a performance.now() taken before requesting it, which would
    // give a negative frame index and stop the replay for good.
    let start = -1;
    let lastFrame = -1;
    let raf = 0;
    let settleTimer = 0;
    let hideTimer = 0;
    const q = new THREE.Quaternion();

    const tick = (now: number) => {
      if (start < 0) start = now;
      const f = Math.max(0, Math.min(total - 1, Math.floor(((now - start) / 1000) * 60)));
      for (const h of rec.hits) if (h.frame > lastFrame && h.frame <= f) diceHit(h.v);
      lastFrame = f;
      eng.dice.forEach((mesh, i) => {
        const d = rec.frames[i][f];
        mesh.position.set(d[0], d[1], d[2]);
        q.set(d[3], d[4], d[5], d[6]);
        mesh.quaternion.copy(q).multiply(offsets[i]);
      });
      eng.renderer.render(eng.scene, eng.camera);
      if (f < total - 1) {
        raf = requestAnimationFrame(tick);
      } else {
        // Let the dice lie still long enough to be read before the result
        // lands and any note (Omen, Wild Surge) covers them.
        settleTimer = window.setTimeout(() => settledRef.current(), 700);
        hideTimer = window.setTimeout(() => setVisible(false), 2200);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      clearTimeout(hideTimer);
    };
  }, [roll]);

  return <div ref={hostRef} className={`dice-layer ${visible ? 'shown' : ''}`} />;
}
