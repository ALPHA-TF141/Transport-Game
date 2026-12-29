// scene3d.js — Three.js world, detailed vehicles and third-person camera.
// The original map coordinates are retained; world units are scaled down for rendering.
import * as THREE from "../vendor/three.module.js";
import { mergeGeometries } from "../vendor/BufferGeometryUtils.js";
import { CITIES, CITY_BY_ID, VEHICLES, WORLD, PALETTE } from "./config.js";
import {
  roadSegs, railSegs, waterBlobs, hills, fields, objects,
  ROAD_W, RAIL_W, CITY_TOWN_R,
} from "./world.js";
import { makeRng } from "./utils.js";

export const WORLD_SCALE = 0.1;
const S = WORLD_SCALE;
const TAU = Math.PI * 2;

// ---------- small geometry helpers ----------
function material(color, options = {}) {
  const { pbr = false, ...rest } = options;
  if (!pbr) {
    // Lambert materials are much cheaper for the large static environment.
    const { roughness, metalness, ...lambertOptions } = rest;
    return new THREE.MeshLambertMaterial({ color, ...lambertOptions });
  }
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.65,
    metalness: 0.04,
    ...rest,
  });
}

function vehicleMaterial(color, options = {}, pbr = true) {
  return material(color, pbr ? { ...options, pbr: true } : options);
}

function addMesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
}

function cylinder(parent, rt, rb, height, segments, mat, x = 0, y = 0, z = 0) {
  return addMesh(parent, new THREE.CylinderGeometry(rt, rb, height, segments), mat, x, y, z);
}

function roundedRectShape(w, h, r) {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function roundedBox(parent, w, h, d, r, mat, x = 0, y = 0, z = 0) {
  const geometry = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), {
    depth: d,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -d / 2);
  geometry.computeVertexNormals();
  return addMesh(parent, geometry, mat, x, y, z);
}

function makeMaterials(spec, pbr = true) {
  const mat = (color, options) => vehicleMaterial(color, options, pbr);
  return {
    body: mat(spec.color, { roughness: 0.32, metalness: 0.28 }),
    bodyDark: mat(new THREE.Color(spec.color).multiplyScalar(0.62), { roughness: 0.42, metalness: 0.2 }),
    dark: mat("#151b24", { roughness: 0.82 }),
    glass: mat("#8fc9e8", {
      roughness: 0.12,
      metalness: 0.28,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    }),
    white: mat("#f1f0e8", { roughness: 0.48 }),
    accent: mat(spec.accent || "#f4c430", { roughness: 0.4, metalness: 0.15 }),
    tire: mat("#11151b", { roughness: 0.95 }),
    rim: mat("#aeb8c2", { roughness: 0.28, metalness: 0.8 }),
    light: mat("#fff1b0", { emissive: "#ffd56a", emissiveIntensity: 1.4, roughness: 0.25 }),
    redLight: mat("#d82e35", { emissive: "#a80000", emissiveIntensity: 0.8 }),
  };
}

// Text textures are generated locally; no image or font downloads are needed.
function textTexture(text, options = {}) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = options.width || 512;
  canvas.height = options.height || 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (options.background !== false) {
    ctx.fillStyle = options.background || "#0b1f3a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = options.border || "#f4c430";
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = options.color || "#ffffff";
  ctx.font = options.font || `700 ${Math.floor(canvas.height * 0.42)}px "Noto Sans Tamil", sans-serif`;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function textPlane(parent, text, w, h, x, y, z, rotationY = 0, options = {}) {
  const texture = textTexture(text, options);
  if (!texture) return null;
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = addMesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z);
  mesh.rotation.y = rotationY;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 4;
  return mesh;
}

function textSprite(title, subtitle) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "rgba(11,31,58,.94)";
  ctx.fillRect(8, 8, 496, 144);
  ctx.strokeStyle = "#f4c430";
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f4c430";
  ctx.font = '700 48px "Noto Sans Tamil", sans-serif';
  ctx.fillText(title, 256, 60);
  ctx.fillStyle = "#e5edf5";
  ctx.font = '600 25px "Rajdhani", sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 256, 116);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }));
  sprite.scale.set(10, 3.1, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function addWheel(parent, x, z, radius, mats, width = 0.34) {
  const tire = addMesh(parent, new THREE.CylinderGeometry(radius, radius, width, 18), mats.tire, x, radius + 0.04, z);
  tire.rotation.x = Math.PI / 2;
  const rim = addMesh(parent, new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width + 0.025, 14), mats.rim, x, radius + 0.04, z);
  rim.rotation.x = Math.PI / 2;
  const hub = addMesh(parent, new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 10), mats.dark, x, radius + 0.04, z);
  hub.rotation.x = Math.PI / 2;
}

function addWheels(parent, spec, mats, train = false) {
  const L = spec.length * S;
  const W = spec.width * S;
  const radius = train ? 0.38 : 0.55;
  const xs = train
    ? [-L * 0.34, -L * 0.12, L * 0.12, L * 0.34]
    : spec.id === "truck"
      ? [-L * 0.34, -L * 0.12, L * 0.32]
      : [-L * 0.32, L * 0.32];
  for (const x of xs) {
    addWheel(parent, x, -W / 2 - 0.04, radius, mats, train ? 0.25 : 0.34);
    addWheel(parent, x, W / 2 + 0.04, radius, mats, train ? 0.25 : 0.34);
  }
}

// ---------- detailed vehicle models (local forward is +X) ----------
export function createVehicleModel(kind, isLoco = true, pbr = true) {
  const spec = VEHICLES[kind];
  if (kind === "truck") return createTruck(spec, pbr);
  if (kind === "bus") return createBus(spec, pbr);
  return createTrainCar(spec, isLoco, pbr);
}

function createTruck(spec, pbr = true) {
  const group = new THREE.Group();
  const m = makeMaterials(spec, pbr);
  const L = spec.length * S;
  const W = spec.width * S;
  box(group, L * 0.94, 0.34, W * 0.82, m.dark, 0, 0.65, 0);
  // Cargo container with side ribs and a Tamil Nadu livery.
  roundedBox(group, L * 0.62, 3.0, W, 0.18, m.body, -L * 0.18, 2.25, 0);
  box(group, L * 0.64, 0.16, W * 0.94, m.bodyDark, -L * 0.18, 3.78, 0);
  for (let i = 0; i < 6; i++) {
    const x = -L * 0.45 + i * L * 0.105;
    box(group, 0.055, 2.75, 0.055, m.bodyDark, x, 2.25, -W / 2 - 0.035);
    box(group, 0.055, 2.75, 0.055, m.bodyDark, x, 2.25, W / 2 + 0.035);
  }
  textPlane(group, "தமிழ்நாடு", L * 0.37, 0.68, -L * 0.18, 2.35, W / 2 + 0.07, 0, {
    background: false, color: "#fff4c2", font: '700 54px "Noto Sans Tamil", sans-serif',
  });
  textPlane(group, "தமிழ்நாடு", L * 0.37, 0.68, -L * 0.18, 2.35, -W / 2 - 0.07, Math.PI, {
    background: false, color: "#fff4c2", font: '700 54px "Noto Sans Tamil", sans-serif',
  });
  // Cab, windshield, grille, mirrors and lights.
  roundedBox(group, L * 0.36, 2.3, W * 0.94, 0.16, m.body, L * 0.31, 1.85, 0);
  box(group, L * 0.25, 0.16, W * 0.88, m.bodyDark, L * 0.31, 3.03, 0);
  box(group, 0.07, 1.0, W * 0.78, m.glass, L * 0.495, 2.28, 0);
  box(group, L * 0.22, 0.82, 0.055, m.glass, L * 0.32, 2.28, -W * 0.48);
  box(group, L * 0.22, 0.82, 0.055, m.glass, L * 0.32, 2.28, W * 0.48);
  box(group, 0.08, 0.55, W * 0.55, m.dark, L * 0.505, 1.2, 0);
  for (let i = 0; i < 4; i++) box(group, 0.09, 0.045, W * 0.48, m.rim, L * 0.55, 1.02 + i * 0.12, 0);
  box(group, 0.14, 0.25, W * 0.96, m.rim, L * 0.51, 0.72, 0);
  for (const z of [-W * 0.32, W * 0.32]) {
    box(group, 0.09, 0.28, 0.46, m.light, L * 0.515, 1.28, z);
    box(group, 0.12, 0.34, 0.18, m.dark, L * 0.36, 2.65, z * 1.85);
    box(group, 0.28, 0.06, 0.06, m.dark, L * 0.36, 2.65, z * 1.55);
  }
  box(group, 0.12, 0.25, W * 0.95, m.rim, -L * 0.505, 0.72, 0);
  // Rear container doors, seams, lights and registration plate.
  box(group, 0.07, 2.55, W * 0.86, m.bodyDark, -L * 0.495, 2.25, 0);
  box(group, 0.08, 2.55, 0.07, m.rim, -L * 0.535, 2.25, 0);
  box(group, 0.08, 0.07, W * 0.82, m.rim, -L * 0.535, 2.25, 0);
  for (const z of [-W * 0.32, W * 0.32]) {
    box(group, 0.09, 0.26, 0.38, m.redLight, -L * 0.535, 1.18, z);
  }
  textPlane(group, "TN 01", W * 0.48, 0.34, -L * 0.55, 1.55, 0, -Math.PI / 2, {
    background: false, color: "#ffffff", font: '700 54px "Rajdhani", sans-serif',
  });
  addWheels(group, spec, m);
  optimizeGroup(group, true);
  return group;
}

function createBus(spec, pbr = true) {
  const group = new THREE.Group();
  const m = makeMaterials(spec, pbr);
  const L = spec.length * S;
  const W = spec.width * S;
  box(group, L * 0.94, 0.3, W * 0.8, m.dark, 0, 0.58, 0);
  roundedBox(group, L, 3.0, W, 0.25, m.body, 0, 1.95, 0);
  box(group, L * 0.9, 0.16, W * 0.86, m.white, 0, 3.52, 0);
  // TNSTC-style white lower panels and navy pinstripe.
  for (const z of [-W / 2 - 0.035, W / 2 + 0.035]) {
    box(group, L * 0.96, 0.72, 0.045, m.white, 0, 1.15, z);
    box(group, L * 0.96, 0.11, 0.05, m.bodyDark, 0, 1.57, z);
    for (let i = 0; i < 6; i++) {
      const x = -L * 0.38 + i * L * 0.152;
      box(group, L * 0.105, 0.86, 0.05, m.glass, x, 2.55, z);
    }
    // Passenger door outlines.
    box(group, 0.72, 1.95, 0.055, m.dark, L * 0.28, 1.72, z);
    box(group, 0.54, 1.45, 0.06, m.glass, L * 0.28, 2.05, z);
  }
  box(group, 0.07, 0.95, W * 0.8, m.glass, L / 2 + 0.035, 2.55, 0);
  box(group, 0.07, 0.85, W * 0.76, m.glass, -L / 2 - 0.035, 2.55, 0);
  box(group, 0.07, 0.42, W * 0.65, m.dark, L / 2 + 0.07, 3.15, 0);
  textPlane(group, "TNSTC", W * 0.58, 0.3, L / 2 + 0.115, 3.15, 0, Math.PI / 2, {
    background: false, color: "#ffd34d", font: '700 54px "Rajdhani", sans-serif',
  });
  for (const z of [-W * 0.32, W * 0.32]) {
    box(group, 0.09, 0.28, 0.42, m.light, L / 2 + 0.07, 1.18, z);
    box(group, 0.09, 0.25, 0.38, m.redLight, -L / 2 - 0.07, 1.18, z);
  }
  box(group, 0.14, 0.24, W * 0.96, m.rim, L / 2 + 0.06, 0.72, 0);
  box(group, 0.14, 0.24, W * 0.96, m.rim, -L / 2 - 0.06, 0.72, 0);
  addWheels(group, spec, m);
  optimizeGroup(group, true);
  return group;
}

function createTrainCar(spec, isLoco, pbr = true) {
  const group = new THREE.Group();
  const m = makeMaterials(spec, pbr);
  const L = spec.length * S;
  const W = spec.width * S;
  box(group, L * 0.95, 0.3, W * 0.8, m.dark, 0, 0.62, 0);
  roundedBox(group, L, 2.8, W, 0.18, m.body, 0, 2.0, 0);
  box(group, L * 0.92, 0.18, W * 0.86, m.bodyDark, 0, 3.48, 0);
  for (const z of [-W / 2 - 0.035, W / 2 + 0.035]) {
    box(group, L * 0.96, 0.16, 0.045, m.accent, 0, 1.62, z);
    if (isLoco) {
      box(group, L * 0.22, 0.82, 0.05, m.glass, L * 0.27, 2.55, z);
      box(group, L * 0.18, 0.82, 0.05, m.glass, -L * 0.25, 2.55, z);
    } else {
      for (let i = 0; i < 4; i++) {
        box(group, L * 0.15, 0.82, 0.05, m.glass, -L * 0.33 + i * L * 0.22, 2.55, z);
      }
    }
  }
  if (isLoco) {
    roundedBox(group, L * 0.3, 2.15, W * 0.9, 0.14, m.bodyDark, L * 0.32, 2.05, 0);
    box(group, 0.07, 0.88, W * 0.72, m.glass, L / 2 + 0.04, 2.55, 0);
    box(group, 0.5, 0.35, W * 0.9, m.redLight, L / 2 + 0.22, 0.72, 0);
    for (const z of [-W * 0.28, W * 0.28]) {
      box(group, 0.09, 0.28, 0.38, m.light, L / 2 + 0.08, 1.35, z);
    }
    // Roof equipment gives the locomotive a distinct silhouette.
    box(group, L * 0.28, 0.22, W * 0.42, m.dark, -L * 0.12, 3.68, 0);
    cylinder(group, 0.12, 0.12, 0.7, 8, m.rim, -L * 0.12, 4.05, 0);
  } else {
    box(group, 0.07, 0.82, W * 0.74, m.glass, L / 2 + 0.035, 2.55, 0);
    box(group, 0.07, 0.82, W * 0.74, m.glass, -L / 2 - 0.035, 2.55, 0);
  }
  for (const z of [-W * 0.3, W * 0.3]) {
    box(group, 0.08, 0.22, 0.32, isLoco ? m.light : m.redLight, isLoco ? L / 2 + 0.08 : -L / 2 - 0.08, 1.25, z);
  }
  addWheels(group, spec, m, true);
  optimizeGroup(group, true);
  return group;
}

// ---------- instancing and world construction ----------
function makeInstances(geometry, mat, items, castShadow = false) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, mat, items.length);
  const hasColors = items.some((item) => item.color);
  const dummy = new THREE.Object3D();
  items.forEach((item, index) => {
    dummy.position.set(item.x, item.y, item.z);
    dummy.rotation.set(item.rx || 0, item.ry || 0, item.rz || 0);
    const scale = item.scale || [item.sx ?? 1, item.sy ?? 1, item.sz ?? 1];
    dummy.scale.set(scale[0], scale[1], scale[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (hasColors) mesh.setColorAt(index, new THREE.Color(item.color || "#ffffff"));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
  return mesh;
}

function materialKey(mat) {
  return [
    mat.type,
    mat.color?.getHexString?.() || "",
    mat.emissive?.getHexString?.() || "",
    mat.transparent,
    mat.opacity,
    mat.side,
    mat.depthWrite,
    mat.depthTest,
    mat.blending,
    mat.roughness ?? "",
    mat.metalness ?? "",
    mat.emissiveIntensity ?? "",
    mat.vertexColors,
    mat.alphaTest,
    mat.map?.uuid || "",
  ].join("|");
}

// Merge compatible parts by material. Instanced meshes stay independent;
// transparent details are merged only when explicitly requested for a vehicle.
function optimizeGroup(group, includeTransparent = false) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const groups = new Map();
  group.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.isSprite) return;
    if (!object.geometry || !object.material || !object.geometry.getAttribute("position")) return;
    if (object.material.transparent && (!includeTransparent || object.material.map)) return;
    const key = materialKey(object.material);
    if (!groups.has(key)) groups.set(key, { material: object.material, objects: [] });
    groups.get(key).objects.push(object);
  });
  for (const { material: mat, objects } of groups.values()) {
    if (objects.length < 2) continue;
    const geometries = [];
    for (const object of objects) {
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      const relative = new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld);
      geometry.applyMatrix4(relative);
      if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
      const position = geometry.getAttribute("position");
      if (!position) continue;
      if (!geometry.getAttribute("uv")) {
        geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
      }
      for (const name of Object.keys(geometry.attributes)) {
        if (!["position", "normal", "uv", "color"].includes(name)) geometry.deleteAttribute(name);
      }
      if (mat.vertexColors) {
        if (!geometry.getAttribute("color")) {
          const colors = new Float32Array(position.count * 3).fill(1);
          geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        }
      } else {
        geometry.deleteAttribute("color");
      }
      geometries.push(geometry);
    }
    const merged = mergeGeometries(geometries, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const object of objects) object.parent?.remove(object);
  }
}

function segmentInfo(segment) {
  const dx = (segment.bx - segment.ax) * S;
  const dz = (segment.by - segment.ay) * S;
  const length = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  return {
    length,
    angle,
    x: (segment.ax + segment.bx) * S / 2,
    z: (segment.ay + segment.by) * S / 2,
    nx: -Math.sin(angle),
    nz: Math.cos(angle),
  };
}

function createLandmark(kind) {
  const group = new THREE.Group();
  const stone = material("#d7b36a", { roughness: 0.8 });
  const orange = material("#c8772b", { roughness: 0.72 });
  const dark = material("#6f4528", { roughness: 0.85 });
  const green = material("#567d3e", { roughness: 0.95 });
  const white = material("#f2f0e8", { roughness: 0.65 });
  const red = material("#c1272d", { roughness: 0.6 });
  const grey = material("#9aa0a6", { roughness: 0.75, metalness: 0.25 });
  switch (kind) {
    case "marina":
      cylinder(group, 0.65, 0.85, 4.2, 12, white, 0, 2.1, 0);
      cylinder(group, 0.68, 0.68, 0.55, 12, red, 0, 2.7, 0);
      cylinder(group, 0.4, 0.4, 0.6, 10, stone, 0, 4.45, 0);
      break;
    case "fort":
      box(group, 5.2, 2.0, 3.8, stone, 0, 1.0, 0);
      for (const x of [-2.1, 0, 2.1]) box(group, 0.75, 0.65, 0.75, stone, x, 2.3, -1.5);
      break;
    case "meenakshi":
    case "bigtemple":
    case "temple":
      for (let i = 0; i < 5; i++) {
        box(group, 4.2 - i * 0.55, 0.62, 3.2 - i * 0.4, i % 2 ? orange : stone, 0, 0.35 + i * 0.58, 0);
      }
      cylinder(group, 0.05, 0.65, 1.4, 4, dark, 0, 3.45, 0);
      break;
    case "rockfort":
      cylinder(group, 0.2, 3.0, 5.2, 7, stone, 0, 2.6, 0);
      break;
    case "seatip":
      cylinder(group, 0.35, 0.65, 4.8, 10, white, 0, 2.4, 0);
      box(group, 1.8, 0.35, 1.8, red, 0, 1.0, 0);
      break;
    case "port":
      box(group, 0.35, 4.5, 0.35, red, -1.4, 2.25, 0);
      box(group, 3.8, 0.35, 0.35, red, 0.3, 4.35, 0);
      box(group, 0.25, 1.5, 0.25, grey, 2.0, 3.6, 0);
      break;
    case "corridor":
      box(group, 5.5, 0.35, 1.0, red, 0, 2.7, 0);
      for (let i = -3; i <= 3; i++) box(group, 0.35, 2.5, 0.35, white, i * 0.72, 1.25, 0);
      break;
    case "ooty":
    case "hill":
      cylinder(group, 0.1, 3.0, 4.2, 6, green, -1.0, 2.1, 0);
      cylinder(group, 0.1, 2.3, 3.2, 6, green, 1.8, 1.6, 0);
      break;
    case "steel":
      cylinder(group, 0.45, 0.55, 3.8, 10, grey, -1.0, 1.9, 0);
      cylinder(group, 0.45, 0.55, 4.5, 10, grey, 1.1, 2.25, 0);
      box(group, 3.8, 1.2, 2.0, grey, 0, 0.6, 0);
      break;
    case "textile":
      const spool = cylinder(group, 1.3, 1.3, 1.8, 16, stone, 0, 1.3, 0);
      spool.rotation.z = Math.PI / 2;
      break;
    case "turmeric":
      box(group, 2.2, 1.5, 1.5, material("#e8b53a"), 0, 0.75, 0);
      box(group, 2.25, 0.25, 1.55, dark, 0, 1.5, 0);
      break;
    default:
      box(group, 2.5, 2.5, 2.5, stone, 0, 1.25, 0);
  }
  return group;
}

export class GameScene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Lightweight blob shadows keep the scene fast on mobile GPUs.
    this.renderer.shadowMap.enabled = false;
    const gl = this.renderer.getContext();
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererName = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : "";
    this.lowQuality = /swiftshader|llvmpipe|software/i.test(rendererName);
    this.renderScale = this.lowQuality ? 0.5 : 1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#8fc5e8");
    this.scene.fog = new THREE.Fog("#9fc7d8", 170, 720);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2600);
    this.world = new THREE.Group();
    this.scene.add(this.world);

    const hemisphere = new THREE.HemisphereLight("#e3f2ff", "#4c6735", 2.0);
    this.scene.add(hemisphere);
    this.sun = new THREE.DirectionalLight("#fff0d0", 3.0);
    this.sun.castShadow = false;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -55;
    this.sun.shadow.camera.right = 55;
    this.sun.shadow.camera.top = 55;
    this.sun.shadow.camera.bottom = -55;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 220;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.cityLabels = [];
    this.playerGroup = null;
    this.playerKind = null;
    this.playerParts = [];
    this.pickupGroup = null;
    this.pickupSource = null;
    this.pickupMeshes = [];
    this.cameraSnap = true;
    this.menuTime = 0;
    this.buildWorld();
    this.buildTargetMarker();
    this.playerShadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.24, depthWrite: false }),
    );
    this.playerShadow.rotation.order = "YXZ";
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.playerShadow.visible = false;
    this.scene.add(this.playerShadow);
    this.resize();
    const chennai = CITY_BY_ID.chennai;
    this.camera.position.set(chennai.x * S - 35, 28, chennai.y * S - 40);
    this.camera.lookAt(chennai.x * S, 2, chennai.y * S);
  }

  buildWorld() {
    this.buildGround();
    this.buildWater();
    this.buildFields();
    this.buildHills();
    this.buildRoadsAndRails();
    this.buildScenery();
    this.buildCities();
    optimizeGroup(this.world);
  }

  buildGround() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.w * S, WORLD.h * S),
      material(PALETTE.land, { roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(WORLD.w * S / 2, -0.02, WORLD.h * S / 2);
    ground.receiveShadow = true;
    this.world.add(ground);
    const base = box(this.world, WORLD.w * S + 2, 1.2, WORLD.h * S + 2, material("#5b4935"), WORLD.w * S / 2, -0.65, WORLD.h * S / 2);
    base.castShadow = false;
  }

  buildWater() {
    for (const blob of waterBlobs) {
      const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 64), material(PALETTE.sand, { roughness: 1, side: THREE.DoubleSide }));
      shore.rotation.x = -Math.PI / 2;
      shore.scale.set((blob.rx + 100) * S, (blob.ry + 100) * S, 1);
      shore.position.set(blob.cx * S, 0.005, blob.cy * S);
      shore.receiveShadow = true;
      this.world.add(shore);
      const water = new THREE.Mesh(new THREE.CircleGeometry(1, 64), material(PALETTE.water, {
        roughness: 0.22,
        metalness: 0.18,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
      }));
      water.rotation.x = -Math.PI / 2;
      water.scale.set(blob.rx * S, blob.ry * S, 1);
      water.position.set(blob.cx * S, 0.025, blob.cy * S);
      water.receiveShadow = true;
      this.world.add(water);
    }
  }

  buildFields() {
    const source = this.lowQuality ? fields.filter((_, index) => index % 2 === 0) : fields;
    const items = source.map((field) => ({
      x: (field.x + field.w / 2) * S,
      y: 0.015,
      z: (field.y + field.h / 2) * S,
      scale: [field.w * S, 0.025, field.h * S],
      color: field.c,
    }));
    const mesh = makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#ffffff", { roughness: 1 }), items);
    if (mesh) this.world.add(mesh);
  }

  buildHills() {
    const hillItems = [];
    const capItems = [];
    const source = this.lowQuality ? hills.filter((_, index) => index % 2 === 0) : hills;
    for (const hill of source) {
      hillItems.push({
        x: hill.x * S,
        y: hill.h * S / 2,
        z: hill.y * S,
        ry: hill.w * 0.01,
        scale: [hill.w * S * 0.55, hill.h * S, hill.w * S * 0.55 * 0.72],
      });
      capItems.push({
        x: hill.x * S + hill.w * S * 0.12,
        y: hill.h * S * 0.72,
        z: hill.y * S,
        scale: [hill.w * S * 0.28, hill.h * S * 0.55, hill.w * S * 0.28 * 0.72],
      });
    }
    const hillMesh = makeInstances(new THREE.ConeGeometry(1, 1, 7), material(PALETTE.hill, { roughness: 1 }), hillItems);
    const capMesh = makeInstances(new THREE.ConeGeometry(1, 1, 7), material(PALETTE.hillDark, { roughness: 1 }), capItems);
    if (hillMesh) this.world.add(hillMesh);
    if (capMesh) this.world.add(capMesh);
  }

  buildRoadsAndRails() {
    const dashItems = [];
    const sleeperItems = [];
    for (const segment of roadSegs) {
      const info = segmentInfo(segment);
      const shoulder = box(this.world, info.length + 1.0, 0.08, ROAD_W * S + 1.2, material("#666b58"), info.x, 0.035, info.z);
      shoulder.rotation.y = -info.angle;
      shoulder.castShadow = false;
      const road = box(this.world, info.length, 0.07, ROAD_W * S, material(PALETTE.road, { roughness: 0.92 }), info.x, 0.075, info.z);
      road.rotation.y = -info.angle;
      road.castShadow = false;
      const lengthPx = Math.hypot(segment.bx - segment.ax, segment.by - segment.ay);
      for (let d = 18; d < lengthPx - 18; d += (this.lowQuality ? 96 : 52)) {
        const t = d / lengthPx;
        dashItems.push({
          x: (segment.ax + (segment.bx - segment.ax) * t) * S,
          y: 0.125,
          z: (segment.ay + (segment.by - segment.ay) * t) * S,
          ry: -info.angle,
        });
      }
    }
    const dashes = makeInstances(new THREE.BoxGeometry(2.6, 0.025, 0.4), material(PALETTE.roadLine, { roughness: 0.7 }), dashItems);
    if (dashes) this.world.add(dashes);

    for (const segment of railSegs) {
      const info = segmentInfo(segment);
      const ballast = box(this.world, info.length, 0.09, RAIL_W * S + 1.0, material(PALETTE.rail), info.x, 0.055, info.z);
      ballast.rotation.y = -info.angle;
      ballast.castShadow = false;
      const lengthPx = Math.hypot(segment.bx - segment.ax, segment.by - segment.ay);
      for (let d = 8; d < lengthPx; d += (this.lowQuality ? 34 : 22)) {
        const t = d / lengthPx;
        sleeperItems.push({
          x: (segment.ax + (segment.bx - segment.ax) * t) * S,
          y: 0.12,
          z: (segment.ay + (segment.by - segment.ay) * t) * S,
          ry: -info.angle,
        });
      }
      for (const offset of [-RAIL_W * S / 4, RAIL_W * S / 4]) {
        const rail = box(this.world, info.length, 0.1, 0.14, material("#c7ccd2", { metalness: 0.8, roughness: 0.25 }), info.x + info.nx * offset, 0.18, info.z + info.nz * offset);
        rail.rotation.y = -info.angle;
        rail.castShadow = false;
      }
    }
    const sleepers = makeInstances(new THREE.BoxGeometry(0.45, 0.06, RAIL_W * S + 1.0), material("#3d3026"), sleeperItems);
    if (sleepers) this.world.add(sleepers);
  }

  buildScenery() {
    const byType = (type) => objects.filter((object) => object.type === type);
    const trunkItems = [];
    const treeItems = [];
    const palmItems = [];
    const bushItems = [];
    const stride = this.lowQuality ? 2 : 1;
    const sampled = (list) => list.filter((_, index) => index % stride === 0);
    for (const object of sampled(byType("tree"))) {
      const size = object.r * S;
      const height = size * 1.8;
      trunkItems.push({ x: object.x * S, y: height * 0.35, z: object.y * S, scale: [size * 0.12, height * 0.7, size * 0.12] });
      treeItems.push({ x: object.x * S, y: height * 0.85, z: object.y * S, scale: [size * 0.75, size * 0.8, size * 0.75], ry: -object.rot });
    }
    for (const object of sampled(byType("palm"))) {
      const size = object.r * S;
      const height = size * 2.2;
      trunkItems.push({ x: object.x * S, y: height * 0.45, z: object.y * S, scale: [size * 0.1, height * 0.9, size * 0.1], rz: 0.08 });
      palmItems.push({ x: object.x * S, y: height, z: object.y * S, scale: [size * 1.15, size * 0.25, size * 1.15], ry: -object.rot });
    }
    for (const object of sampled(byType("bush"))) {
      const size = object.r * S;
      bushItems.push({ x: object.x * S, y: size * 0.45, z: object.y * S, scale: [size * 0.8, size * 0.55, size * 0.8], ry: -object.rot });
    }
    const add = (mesh) => { if (mesh) this.world.add(mesh); };
    const trunkGeometry = this.lowQuality
      ? new THREE.BoxGeometry(1, 1, 1)
      : new THREE.CylinderGeometry(1, 1, 1, 7);
    const treeGeometry = this.lowQuality
      ? new THREE.OctahedronGeometry(1, 0)
      : new THREE.IcosahedronGeometry(1, 1);
    const palmGeometry = this.lowQuality
      ? new THREE.OctahedronGeometry(1, 0)
      : new THREE.SphereGeometry(1, 8, 6);
    add(makeInstances(trunkGeometry, material(PALETTE.trunk), trunkItems));
    add(makeInstances(treeGeometry, material(PALETTE.tree), treeItems));
    add(makeInstances(palmGeometry, material("#3d8b3c"), palmItems));
    add(makeInstances(treeGeometry, material("#3f8f3a"), bushItems));

    const wallItems = [];
    const roofItems = [];
    for (const object of sampled([...byType("house"), ...byType("hut")])) {
      const size = object.r * S;
      wallItems.push({ x: object.x * S, y: size * 0.45, z: object.y * S, ry: -object.rot, scale: [size * 1.3, size * 0.8, size] });
      roofItems.push({ x: object.x * S, y: size * 0.98, z: object.y * S, ry: -object.rot + Math.PI / 4, scale: [size * 0.95, size * 0.55, size * 0.75] });
    }
    add(makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#e8dcc0"), wallItems));
    add(makeInstances(new THREE.ConeGeometry(1, 1, 4), material("#a23b2e"), roofItems));

    const templeBase = [];
    const templeTower = [];
    for (const object of sampled(byType("temple"))) {
      const size = object.r * S;
      templeBase.push({ x: object.x * S, y: size * 0.18, z: object.y * S, scale: [size * 1.5, size * 0.36, size * 1.1], ry: -object.rot });
      templeTower.push({ x: object.x * S, y: size * 0.9, z: object.y * S, scale: [size * 0.65, size * 1.35, size * 0.65], ry: -object.rot + Math.PI / 4 });
    }
    add(makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#d9a441"), templeBase));
    add(makeInstances(new THREE.ConeGeometry(1, 1, 4), material("#c8772b"), templeTower));

    const postItems = [];
    const boardItems = [];
    for (const object of sampled(byType("billboard"))) {
      const size = object.r * S;
      postItems.push({ x: object.x * S, y: size * 0.75, z: object.y * S, scale: [size * 0.12, size * 1.5, size * 0.12], ry: -object.rot });
      boardItems.push({ x: object.x * S, y: size * 1.45, z: object.y * S, scale: [size * 2.8, size * 1.2, size * 0.12], ry: -object.rot });
    }
    add(makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#6b4a2b"), postItems));
    add(makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#11406b"), boardItems));
  }

  buildCities() {
    this.cityLabels = [];
    const groundItems = [];
    const wallItems = [];
    const roofItems = [];
    for (const city of CITIES) {
      const group = new THREE.Group();
      group.position.set(city.x * S, 0, city.y * S);
      this.world.add(group);
      groundItems.push({
        x: city.x * S,
        y: 0.035,
        z: city.y * S,
        rx: -Math.PI / 2,
        scale: [CITY_TOWN_R * S, CITY_TOWN_R * S, 1],
      });
      const rng = makeRng(city.x * 13 + city.y * 7);
      const houseCount = this.lowQuality ? 3 : 6;
      for (let i = 0; i < houseCount; i++) {
        const angle = rng() * TAU;
        const radius = rng() * CITY_TOWN_R * S * 0.72;
        const hx = Math.cos(angle) * radius;
        const hz = Math.sin(angle) * radius * 0.8;
        wallItems.push({
          x: city.x * S + hx,
          y: 0.68,
          z: city.y * S + hz,
          ry: -angle,
          scale: [2.4, 1.35, 1.8],
          color: rng() > 0.5 ? "#e8dcc0" : "#d9c9a3",
        });
        roofItems.push({
          x: city.x * S + hx,
          y: 1.85,
          z: city.y * S + hz,
          ry: -angle + Math.PI / 4,
          scale: [1.65, 1.0, 1.65],
        });
      }
      const landmark = createLandmark(city.landmark);
      landmark.position.set(0, 0, -30 * S);
      group.add(landmark);
      const label = textSprite(city.t, city.en);
      if (label) {
        label.position.set(0, 7.5, 0);
        group.add(label);
        this.cityLabels.push({ sprite: label, city });
      }
    }
    const grounds = makeInstances(new THREE.CircleGeometry(1, 32), material("#cdbf95", { roughness: 1, side: THREE.DoubleSide }), groundItems);
    const walls = makeInstances(new THREE.BoxGeometry(1, 1, 1), material("#ffffff"), wallItems);
    const roofs = makeInstances(new THREE.ConeGeometry(1, 1, 4), material("#a23b2e"), roofItems);
    if (grounds) this.world.add(grounds);
    if (walls) this.world.add(walls);
    if (roofs) this.world.add(roofs);
  }

  buildTargetMarker() {
    this.targetMarker = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.18, 8, 48),
      material("#f4c430", { emissive: "#f4c430", emissiveIntensity: 1.2 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3;
    this.targetMarker.add(ring);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.0, 12), material("#f4c430", { emissive: "#f4c430", emissiveIntensity: 1.0 }));
    arrow.position.y = 6.5;
    arrow.rotation.z = Math.PI;
    this.targetMarker.add(arrow);
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);
  }

  syncPlayer(vehicle) {
    const kind = vehicle?.spec.id || null;
    if (this.playerKind === kind) return;
    if (this.playerGroup) this.scene.remove(this.playerGroup);
    this.playerGroup = new THREE.Group();
    this.scene.add(this.playerGroup);
    this.playerParts = [];
    this.playerKind = kind;
    if (vehicle) {
      if (vehicle.kind === "rail") {
        for (let i = 0; i < vehicle.spec.carriages + 1; i++) {
          const part = createVehicleModel("train", i === 0, !this.lowQuality);
          this.playerGroup.add(part);
          this.playerParts.push(part);
        }
      } else {
        const part = createVehicleModel(kind, true, !this.lowQuality);
        this.playerGroup.add(part);
        this.playerParts.push(part);
      }
    }
    this.cameraSnap = true;
  }

  updatePlayer(vehicle) {
    if (this.playerShadow) {
      this.playerShadow.visible = Boolean(vehicle);
      if (vehicle) {
        let length = vehicle.spec.length * S;
        let shadowX = vehicle.x * S;
        let shadowZ = vehicle.y * S;
        if (vehicle.kind === "rail") {
          length = (vehicle.spec.carriages * (vehicle.spec.length + 8) + vehicle.spec.length) * S;
          const centerOffset = vehicle.spec.carriages * (vehicle.spec.length + 8) * S / 2;
          shadowX -= Math.cos(vehicle.angle) * centerOffset;
          shadowZ -= Math.sin(vehicle.angle) * centerOffset;
        }
        this.playerShadow.position.set(shadowX, 0.14, shadowZ);
        this.playerShadow.rotation.y = -vehicle.angle;
        this.playerShadow.scale.set(length * 0.58, vehicle.spec.width * S * 0.72, 1);
      }
    }
    if (!this.playerGroup) return;
    this.playerGroup.visible = Boolean(vehicle);
    if (!vehicle) return;
    const poses = vehicle.poses();
    poses.forEach((pose, index) => {
      const part = this.playerParts[index];
      if (!part) return;
      part.position.set(pose.x * S, 0.04, pose.y * S);
      part.rotation.y = -pose.angle;
    });
  }

  syncPickups(pickups, time) {
    if (this.pickupSource !== pickups) {
      if (this.pickupGroup) {
        this.scene.remove(this.pickupGroup);
        this.pickupGroup.traverse((object) => {
          if (!object.isMesh) return;
          object.geometry?.dispose();
          if (Array.isArray(object.material)) object.material.forEach((mat) => mat.dispose());
          else object.material?.dispose();
        });
      }
      this.pickupGroup = new THREE.Group();
      this.scene.add(this.pickupGroup);
      this.pickupMeshes = [];
      this.pickupSource = pickups;
      const localMatrix = (x, y, z, rx = 0, ry = 0, rz = 0) => {
        const object = new THREE.Object3D();
        object.position.set(x, y, z);
        object.rotation.set(rx, ry, rz);
        object.updateMatrix();
        return object.matrix.clone();
      };
      const add = (geometry, mat, items, local) => {
        if (!items.length) return;
        const mesh = new THREE.InstancedMesh(geometry, mat, items.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        // The instances span the whole route; culling the group would hide some.
        mesh.frustumCulled = false;
        this.pickupGroup.add(mesh);
        this.pickupMeshes.push({ mesh, items, local });
      };
      const fuel = pickups.filter((pickup) => pickup.type === "fuel");
      const reward = pickups.filter((pickup) => pickup.type !== "fuel");
      const ringGeometry = this.lowQuality
        ? new THREE.TorusGeometry(1.35, 0.11, 4, 16)
        : new THREE.TorusGeometry(1.35, 0.11, 8, 28);
      add(ringGeometry, material("#f4c430", { emissive: "#f4c430", emissiveIntensity: 0.8 }), fuel, localMatrix(0, 0.35, 0, Math.PI / 2));
      add(ringGeometry, material("#f5f5f5", { emissive: "#f5f5f5", emissiveIntensity: 0.8 }), reward, localMatrix(0, 0.35, 0, Math.PI / 2));
      add(new THREE.BoxGeometry(0.72, 1.0, 0.52), material("#f4c430", { emissive: "#f4c430", emissiveIntensity: 0.35 }), fuel, localMatrix(0, 1.0, 0));
      add(new THREE.BoxGeometry(0.34, 0.18, 0.3), material("#16263f"), fuel, localMatrix(0, 1.58, 0));
      add(new THREE.BoxGeometry(0.85, 0.85, 0.85), material("#f5f5f5"), reward, localMatrix(0, 1.0, 0, 0, Math.PI / 4));
      add(new THREE.BoxGeometry(0.18, 0.88, 0.88), material("#c1272d"), reward, localMatrix(0, 1.0, 0, 0, Math.PI / 4));
    }
    const dummy = new THREE.Object3D();
    const component = new THREE.Object3D();
    for (const { mesh, items, local } of this.pickupMeshes) {
      items.forEach((pickup, index) => {
        const pulse = pickup.collected ? 0 : 1 + Math.sin(time * 3 + pickup.phase) * 0.1;
        dummy.position.set(pickup.x * S, 0.05, pickup.y * S);
        dummy.rotation.set(0, time * 1.4 + pickup.phase, 0);
        dummy.scale.setScalar(pulse);
        dummy.updateMatrix();
        component.matrix.multiplyMatrices(dummy.matrix, local);
        mesh.setMatrixAt(index, component.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateTarget(game, state, time) {
    const remaining = (game.required || []).filter((id) => !game.visited.has(id));
    if (!game.vehicle || state !== "playing" || !remaining.length) {
      this.targetMarker.visible = false;
      return;
    }
    let next = CITY_BY_ID[remaining[0]];
    let best = Infinity;
    for (const id of remaining) {
      const city = CITY_BY_ID[id];
      const distance = Math.hypot(game.vehicle.x - city.x, game.vehicle.y - city.y);
      if (distance < best) { next = city; best = distance; }
    }
    this.targetMarker.visible = true;
    this.targetMarker.position.set(next.x * S, 0, next.y * S);
    this.targetMarker.rotation.y = time * 0.5;
  }

  updateCamera(vehicle, dt, state) {
    if (!vehicle) {
      this.menuTime += dt;
      const center = new THREE.Vector3(CITY_BY_ID.chennai.x * S, 2, CITY_BY_ID.chennai.y * S);
      const angle = this.menuTime * 0.08;
      const desired = new THREE.Vector3(center.x + Math.cos(angle) * 42, 27, center.z + Math.sin(angle) * 42);
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * 2));
      this.camera.lookAt(center);
      this.cameraSnap = true;
      return;
    }
    const forward = new THREE.Vector3(Math.cos(vehicle.angle), 0, Math.sin(vehicle.angle));
    const target = new THREE.Vector3(vehicle.x * S, 1.4, vehicle.y * S);
    const distance = vehicle.kind === "rail" ? 22 : 20;
    const height = vehicle.kind === "rail" ? 20 : 12;
    const side = new THREE.Vector3(-forward.z, 0, forward.x);
    const desired = target.clone().addScaledVector(forward, -distance).addScaledVector(side, vehicle.kind === "rail" ? 24 : 3.5);
    desired.y = height;
    if (this.cameraSnap) {
      this.camera.position.copy(desired);
      this.cameraSnap = false;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * 4.5));
    }
    const look = target.clone().addScaledVector(forward, vehicle.kind === "rail" ? 4 : 5);
    look.y = 1.2;
    this.camera.lookAt(look);
  }

  updateLabels() {
    const position = new THREE.Vector3();
    for (const { sprite } of this.cityLabels) {
      sprite.getWorldPosition(position);
      // Close-up labels would cover the vehicle; show them only at a distance.
      const distance = this.camera.position.distanceTo(position);
      sprite.visible = distance > 28 && distance < 220;
    }
  }

  updateSun(vehicle) {
    const focus = vehicle
      ? new THREE.Vector3(vehicle.x * S, 0, vehicle.y * S)
      : new THREE.Vector3(CITY_BY_ID.chennai.x * S, 0, CITY_BY_ID.chennai.y * S);
    this.sun.position.set(focus.x - 45, 85, focus.z + 35);
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();
  }

  resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(Math.max(0.35, Math.min(window.devicePixelRatio || 1, 1.5) * (this.renderScale || 1)));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(game, dt, state) {
    this.syncPlayer(game.vehicle);
    this.updatePlayer(game.vehicle);
    this.syncPickups(game.pickups, game.elapsed);
    this.updateTarget(game, state, game.elapsed);
    this.updateCamera(game.vehicle, dt, state);
    this.updateLabels();
    this.updateSun(game.vehicle);
    this.renderer.render(this.scene, this.camera);
  }
}
