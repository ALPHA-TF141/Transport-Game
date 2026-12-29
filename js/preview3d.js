// preview3d.js — small Three.js renders for the vehicle-selection cards.
import * as THREE from "../vendor/three.module.js";
import { VEHICLES } from "./config.js";
import { createVehicleModel, WORLD_SCALE } from "./scene3d.js";
import { drawVehiclePreview } from "./vehicles.js";

const S = WORLD_SCALE;
let sharedRenderer = null;
let sharedCanvas = null;

function getSharedRenderer() {
  if (sharedRenderer) return sharedRenderer;
  sharedCanvas = document.createElement("canvas");
  sharedRenderer = new THREE.WebGLRenderer({
    canvas: sharedCanvas,
    antialias: false,
    alpha: true,
    powerPreference: "high-performance",
  });
  sharedRenderer.setPixelRatio(1);
  sharedRenderer.setClearColor(0x000000, 0);
  sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
  sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  sharedRenderer.toneMappingExposure = 1.15;
  return sharedRenderer;
}

export function renderVehiclePreview(canvas, kind) {
  try {
    const renderer = getSharedRenderer();
    renderer.setSize(canvas.width, canvas.height, false);

    const scene = new THREE.Scene();
    const model = new THREE.Group();
    if (kind === "train") {
      const spec = VEHICLES.train;
      const count = 3;
      const spacing = (spec.length + 8) * S;
      const total = (count - 1) * spacing + spec.length * S;
      for (let i = 0; i < count; i++) {
        const car = createVehicleModel("train", i === 0);
        car.position.x = total / 2 - spec.length * S / 2 - i * spacing;
        model.add(car);
      }
    } else {
      model.add(createVehicleModel(kind));
    }
    scene.add(model);

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxSize = Math.max(size.x, size.y, size.z, 1);
    const distance = maxSize * 1.35;
    const camera = new THREE.PerspectiveCamera(35, canvas.width / canvas.height, 0.1, 500);
    camera.position.set(center.x + distance * 0.78, center.y + distance * 0.52, center.z + distance * 0.95);
    camera.lookAt(center);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshLambertMaterial({ color: "#173b4b", transparent: true, opacity: 0.5 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(Math.max(2, size.x * 0.58), Math.max(2, size.z * 0.9), 1);
    ground.position.set(center.x, 0, center.z);
    scene.add(ground);

    scene.add(new THREE.HemisphereLight("#e6f3ff", "#263b32", 2.2));
    const sun = new THREE.DirectionalLight("#fff0d0", 3.2);
    sun.position.set(center.x - 10, 20, center.z + 12);
    scene.add(sun);
    renderer.render(scene, camera);

    // Copy immediately while the offscreen drawing buffer is still available.
    // The visible card then uses a 2D canvas, leaving only one WebGL context.
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D preview canvas is unavailable");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(sharedCanvas, 0, 0, canvas.width, canvas.height);
    return true;
  } catch (error) {
    // Some embedded browsers limit WebGL contexts. The menu remains usable
    // with the original lightweight illustration in that case.
    console.warn("3D vehicle preview unavailable; using fallback", error);
    drawVehiclePreview(canvas.getContext("2d"), kind, canvas.width, canvas.height);
    return false;
  }
}
