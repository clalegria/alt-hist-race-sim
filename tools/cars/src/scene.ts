/** The light, the camera and the road: everything in the pictures but the cars. */

import {
  LANE_OFFSET_M,
  LEAN,
  PX_PER_M,
  ROAD_DEPTH_M,
  SCENE_LENGTH_M,
  TILT,
} from "@alt-hist/web/src/lib/track-view.js";
import * as THREE from "three";

/** Night under floodlights for the dark theme, a low sun for the light one. */
export type Theme = "dark" | "light";

/** How far back the camera stands. It sees parallel lines, so only clipping depends on it. */
const CAMERA_DISTANCE_M = 50;

/** What the shine on a car reflects: a sky, and the lamps or the sun in it. */
function sky(renderer: THREE.WebGLRenderer, theme: Theme): THREE.Texture {
  const night = theme === "dark";
  const scene = new THREE.Scene();
  const colour = (dark: [number, number, number], light: [number, number, number]) => ({
    value: new THREE.Color(...(night ? dark : light)),
  });
  const dome = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      high: colour([0.09, 0.1, 0.13], [0.5, 0.6, 0.76]),
      horizon: colour([0.18, 0.19, 0.22], [0.85, 0.86, 0.88]),
      low: colour([0.03, 0.032, 0.036], [0.16, 0.165, 0.17]),
    },
    vertexShader: `varying vec3 p;
      void main() {
        p = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 p;
      uniform vec3 high, horizon, low;
      void main() {
        vec3 c = p.y > 0.
          ? mix(horizon, high, smoothstep(0., .55, p.y))
          : mix(horizon * .45, low, smoothstep(0., .12, -p.y));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), dome));
  const lamp = (at: [number, number, number], size: [number, number], strength: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...size),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(strength, strength, strength * 0.97),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  if (night) {
    for (const x of [-9, -3, 3, 9]) {
      lamp([x, 9, 7], [2.2, 1.1], 16);
    }
    for (const x of [-6, 0, 6]) {
      lamp([x, 10, -7], [2.2, 1.1], 12);
    }
  } else {
    lamp([-5, 12, 6], [5, 4], 7);
  }
  return new THREE.PMREMGenerator(renderer).fromScene(scene, 0.01).texture;
}

/** An empty scene with a theme's light in it. */
export function litScene(renderer: THREE.WebGLRenderer, theme: Theme): THREE.Scene {
  const night = theme === "dark";
  const scene = new THREE.Scene();
  scene.environment = sky(renderer, theme);
  const sun = new THREE.DirectionalLight(night ? "#eaf1ff" : "#fff3df", night ? 1.9 : 1.75);
  sun.position.set(night ? -4 : -14, 26, night ? 9 : 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 9, bottom: -9, near: 1, far: 80 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = night ? 5 : 2.5;
  scene.add(sun, sun.target, new THREE.AmbientLight("#fff", night ? 0.5 : 0.12));
  return scene;
}

/**
 * The camera `track-view.ts` describes, looking at a picture `width` by
 * `height` CSS px in which the origin on the road is at `origin`.
 */
export function trackCamera(
  width: number,
  height: number,
  origin: { x: number; y: number },
): THREE.Camera {
  const camera = new THREE.OrthographicCamera(
    -origin.x / PX_PER_M,
    (width - origin.x) / PX_PER_M,
    origin.y / PX_PER_M,
    (origin.y - height) / PX_PER_M,
    1,
    120,
  );
  camera.position.set(0, Math.sin(TILT) * CAMERA_DISTANCE_M, Math.cos(TILT) * CAMERA_DISTANCE_M);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  // Slide each point across by LEAN times its z, worked out from the camera's own axes.
  const [up, away] = [-LEAN * Math.sin(TILT), LEAN * Math.cos(TILT)];
  const shear = new THREE.Matrix4();
  shear.set(1, up, away, away * CAMERA_DISTANCE_M, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  camera.projectionMatrix.multiply(shear);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return camera;
}

function pattern(
  [width, height]: readonly [number, number],
  [across, down]: readonly [number, number],
  draw: (g: OffscreenCanvasRenderingContext2D) => void,
): THREE.Texture {
  const canvas = new OffscreenCanvas(width, height);
  const g = canvas.getContext("2d");
  if (g === null) {
    throw new Error("No 2D canvas to draw on.");
  }
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(across, down);
  texture.anisotropy = 16;
  return texture;
}

/** The same grain every run, so a picture changes only when something in it did. */
function grain(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** The scenery is built this many pictures long, so nothing ends in the one that is kept. */
const REPEATS = 5;
const LENGTH_M = SCENE_LENGTH_M * REPEATS;

/** How many of each fit in one picture: whole numbers, or its ends would not meet. */
const DASHES = 8;
const KERB_PAIRS = 10;
const POSTS = 9;
const FLOODLIGHTS = 2;

const VERGE_M = 1.6;
/** The grass on the near side, which the footer stands on, and how deep its texture is. */
const NEAR_GRASS_M = 21;
const GRASS_M = 7;
const KERB_M = 0.8;

/** The road with its kerbs, verges and guard rail, and at night the pools of floodlight. */
export function addRoad(scene: THREE.Scene, theme: Theme): void {
  const night = theme === "dark";
  const surface = (options: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.55, ...options });
  const flat = (
    [long, deep]: readonly [number, number],
    material: THREE.Material,
    [x, y, z]: readonly [number, number, number],
  ) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(long, deep), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  const [w, h] = [1332, 512];
  const down = (z: number) => (z / ROAD_DEPTH_M + 0.5) * h;
  const road = pattern([w, h], [REPEATS, 1], (g) => {
    const random = grain(7);
    g.fillStyle = night ? "#34373b" : "#74787c";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34000; i++) {
      g.fillStyle =
        random() < 0.5 ? `rgba(255,255,255,${random() * 0.09})` : `rgba(0,0,0,${random() * 0.16})`;
      g.fillRect(random() * w, random() * h, 1.6, 1.6);
    }
    // The rubber laid where the cars' wheels run.
    for (const lane of [-LANE_OFFSET_M, LANE_OFFSET_M]) {
      for (const wheel of [-0.72, 0.72]) {
        const y = down(lane + wheel);
        const line = g.createLinearGradient(0, y - 24, 0, y + 24);
        line.addColorStop(0, "rgba(0,0,0,0)");
        line.addColorStop(0.5, "rgba(0,0,0,.26)");
        line.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = line;
        g.fillRect(0, y - 24, w, 48);
      }
    }
    // Skid marks, clear of the ends, where one would be cut in two.
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = `rgba(0,0,0,${0.12 + random() * 0.12})`;
      g.lineWidth = 6;
      const x = random() * (w - 380);
      const y = down((i % 2 === 0 ? -LANE_OFFSET_M : LANE_OFFSET_M) + (random() - 0.5) * 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 160 + random() * 200, y + (random() - 0.5) * 12);
      g.stroke();
    }
    g.fillStyle = "rgba(235,238,240,.75)";
    g.fillRect(0, 10, w, 7);
    g.fillRect(0, h - 17, w, 7);
    g.fillStyle = night ? "rgba(200,206,212,.5)" : "rgba(245,247,248,.7)";
    for (let i = 0; i < DASHES; i++) {
      g.fillRect((i / DASHES) * w, h / 2 - 3, w / DASHES / 2.2, 6);
    }
  });
  flat([LENGTH_M, ROAD_DEPTH_M], surface({ map: road, roughness: night ? 0.62 : 0.9 }), [0, 0, 0]);

  const grass = pattern([512, 128], [REPEATS * 3, 1], (g) => {
    const random = grain(3);
    g.fillStyle = night ? "#2f6b3a" : "#74ad74";
    g.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle =
        random() < 0.5
          ? `rgba(190,230,140,${random() * 0.16})`
          : `rgba(0,40,10,${random() * 0.24})`;
      g.fillRect(random() * 512, random() * 128, 1.4, 3.5);
    }
  });
  const edge = ROAD_DEPTH_M / 2;
  // Every patch at the same scale, however deep it is.
  const lawn = (deep: number) => {
    const map = grass.clone();
    map.repeat.y = deep / GRASS_M;
    return surface({ map });
  };
  flat([LENGTH_M, NEAR_GRASS_M], lawn(NEAR_GRASS_M), [0, -0.03, edge + 0.7 + NEAR_GRASS_M / 2]);
  flat([LENGTH_M, VERGE_M], lawn(VERGE_M), [0, -0.03, -(edge + 1.5)]);

  const stripes = pattern([256, 16], [REPEATS * KERB_PAIRS, 1], (g) => {
    g.fillStyle = "#cf2a22";
    g.fillRect(0, 0, 128, 16);
    g.fillStyle = "#eef0f1";
    g.fillRect(128, 0, 128, 16);
  });
  for (const side of [-1, 1]) {
    // A wedge, flush at the road and raised at the grass, so its outer face shows.
    const profile = [
      [0, 0],
      [KERB_M * 0.9, 0.11],
      [KERB_M, 0.1],
      [KERB_M, -0.05],
      [0, -0.05],
    ] as const;
    const shape = new THREE.Shape(profile.map(([out, y]) => new THREE.Vector2(out * side, y)));
    const kerb = new THREE.ExtrudeGeometry(shape, { depth: LENGTH_M, bevelEnabled: false });
    kerb.rotateY(Math.PI / 2);
    kerb.scale(1, 1, -1);
    kerb.translate(-LENGTH_M / 2, 0, 0);
    const position = kerb.getAttribute("position");
    const uvs = Array.from({ length: position.count }, (_, i) => [
      position.getX(i) / LENGTH_M,
      position.getZ(i),
    ]).flat();
    kerb.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    kerb.computeVertexNormals();
    const mesh = new THREE.Mesh(
      kerb,
      surface({ map: stripes, roughness: 0.6, side: THREE.DoubleSide }),
    );
    mesh.position.z = side * (edge - 0.02);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  const railZ = -(edge + 2.1);
  const steel = surface({
    color: night ? "#8d949b" : "#c3c9ce",
    metalness: 0.35,
    roughness: 0.45,
  });
  for (const y of [0.24, 0.56, 0.88]) {
    const rail = new THREE.CylinderGeometry(0.14, 0.14, LENGTH_M, 10);
    rail.rotateZ(Math.PI / 2);
    rail.scale(1, 1, 0.45);
    const mesh = new THREE.Mesh(rail, steel);
    mesh.position.set(0, y, railZ);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const post = surface({ color: night ? "#4b5157" : "#868d94" });
  for (let i = 0; i < POSTS * REPEATS; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.12), post);
    mesh.position.set((i / POSTS - REPEATS / 2) * SCENE_LENGTH_M, 0.5, railZ - 0.12);
    scene.add(mesh);
  }

  if (night) {
    const pool = pattern([256, 256], [1, 1], (g) => {
      const light = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      light.addColorStop(0, "rgba(215,228,255,.17)");
      light.addColorStop(0.5, "rgba(200,215,250,.08)");
      light.addColorStop(1, "rgba(200,215,250,0)");
      g.fillStyle = light;
      g.fillRect(0, 0, 256, 256);
    });
    const glow = new THREE.MeshBasicMaterial({
      map: pool,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < FLOODLIGHTS * REPEATS; i++) {
      flat([15, 11], glow, [(i / FLOODLIGHTS - REPEATS / 2) * SCENE_LENGTH_M, 0.012, 0]);
    }
  }
}

/** What a car does to the road around it: the shadow it throws, and the dark under it. */
export function addShadows(scene: THREE.Scene, theme: Theme, back: number, front: number): void {
  const flat = (long: number, deep: number, material: THREE.Material, y: number, order: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(long, deep), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((back + front) / 2, y, 0);
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };
  const thrown = new THREE.ShadowMaterial({ opacity: theme === "dark" ? 0.42 : 0.4 });
  thrown.depthWrite = false;
  flat(20, 14, thrown, 0, -2).receiveShadow = true;
  const under = pattern([256, 128], [1, 1], (g) => {
    g.filter = "blur(11px)";
    g.fillStyle = "rgba(0,0,0,.85)";
    g.beginPath();
    g.roundRect(26, 24, 256 - 52, 128 - 48, 26);
    g.fill();
  });
  const dark = new THREE.MeshBasicMaterial({ map: under, transparent: true, depthWrite: false });
  flat(front - back + 0.5, 2.3, dark, 0.015, -1);
}
