// main.js — game state, input, camera and the animation loop
import {
  CITIES, CITY_BY_ID, RAIL_LINE, VEHICLES, WORLD,
} from "./config.js";
import { clamp, lerp, dist, makeRng, TAU } from "./utils.js";
import {
  drawTerrain, drawRoads, drawRails, drawScenery, drawCities,
  CITY_RADIUS, roadSegs, railSegs,
} from "./world.js";
import { Vehicle } from "./vehicles.js";
import { UI } from "./ui.js";
import { GameAudio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const ui = new UI();
const audio = new GameAudio();

const game = {
  vehicle: null,
  visited: new Set(),
  required: [],
  pickups: [],
  score: 0,
  elapsed: 0,
  currentCity: null,
  mission: "",
  lastRefuel: new Map(),
  rescueTimer: 0,
};

let state = "loading"; // loading | menu | playing | paused | won
let selected = null;
let mapOpen = false;
let cssW = window.innerWidth;
let cssH = window.innerHeight;
let dpr = 1;
let lastFrame = 0;
const camera = { x: CITY_BY_ID.chennai.x, y: CITY_BY_ID.chennai.y, zoom: 1 };
const keys = new Set();
const touchInput = { up: false, down: false, left: false, right: false };
const isTouch = window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

// ---------- pickups ----------
function makePickups(kind) {
  const rng = makeRng(kind === "train" ? 7781 : kind === "bus" ? 6612 : 5521);
  const segments = kind === "train" ? railSegs : roadSegs;
  const result = [];
  segments.forEach((s, si) => {
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const count = Math.max(1, Math.floor(len / 1700));
    for (let j = 0; j < count; j++) {
      const t = (j + 1) / (count + 1) + (rng() - 0.5) * 0.12;
      const x = lerp(s.ax, s.bx, clamp(t, 0.12, 0.88));
      const y = lerp(s.ay, s.by, clamp(t, 0.12, 0.88));
      result.push({
        x, y,
        type: (si + j) % 3 === 0 ? "fuel" : "reward",
        phase: rng() * TAU,
        collected: false,
        r: kind === "train" ? 58 : 44,
      });
    }
  });
  return result;
}

// ---------- helpers ----------
function computeZoom() {
  return clamp(Math.min(cssW / 1100, cssH / 760), 0.62, 1.18);
}

function resize() {
  cssW = window.innerWidth;
  cssH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  camera.zoom = computeZoom();
}

function saveBest() {
  try {
    const old = Number(localStorage.getItem("tn-transport-best") || 0);
    if (game.score > old) localStorage.setItem("tn-transport-best", String(Math.round(game.score)));
  } catch (_) { /* storage can be disabled in private browsing */ }
}

function startGame(kind) {
  if (!VEHICLES[kind]) return;
  selected = kind;
  audio.ensure();
  audio.startEngine();
  game.vehicle = new Vehicle(kind);
  game.visited = new Set(["chennai"]);
  game.required = kind === "train" ? [...RAIL_LINE] : CITIES.map((c) => c.id);
  game.pickups = makePickups(kind);
  game.score = 0;
  game.elapsed = 0;
  game.currentCity = CITY_BY_ID.chennai;
  game.lastRefuel = new Map();
  game.rescueTimer = 0;
  game.mission = kind === "train"
    ? "சென்னை → கன்னியாகுமரி · Follow the rail line"
    : "தமிழ்நாட்டின் அனைத்து நகரங்களையும் அடைவோம் · Visit every city";
  camera.x = kind === "train" ? CITY_BY_ID.chennai.x : game.vehicle.x;
  camera.y = kind === "train" ? CITY_BY_ID.chennai.y : game.vehicle.y;
  camera.zoom = computeZoom();
  mapOpen = false;
  state = "playing";
  ui.showGame();
  ui.setTouchVisible(isTouch);
  ui.updateHUD(game);
  ui.toast(`${VEHICLES[kind].t} தயார்! · ${VEHICLES[kind].en} ready — drive safely!`);
  ui.objective(kind === "train" ? "ரயில் பாதையில் பயணிக்கவும்" : "நகரங்களை அடைந்து புள்ளிகள் பெறுங்கள்", 3200);
}

function changeVehicle() {
  state = "menu";
  game.vehicle = null;
  mapOpen = false;
  audio.stopEngine();
  ui.setTouchVisible(false);
  ui.showMenu();
}

function finishGame() {
  if (state !== "playing") return;
  state = "won";
  if (game.vehicle) game.vehicle.speed = 0;
  audio.stopEngine();
  audio.sfx("win");
  saveBest();
  ui.showWin(game);
}

function rescue() {
  if (!game.vehicle || game.vehicle.fuel > 0) return;
  game.vehicle.fuel = 55;
  game.vehicle.speed = 0;
  game.rescueTimer = 0;
  audio.sfx("fuel");
  ui.toast("மீட்பு குழு எரிபொருள் நிரப்பியது · Rescue crew refuelled you");
}

// ---------- simulation ----------
function update(dt) {
  const v = game.vehicle;
  if (!v) return;
  game.elapsed += dt;
  const input = {
    up: keys.has("up") || touchInput.up,
    down: keys.has("down") || touchInput.down,
    left: keys.has("left") || touchInput.left,
    right: keys.has("right") || touchInput.right,
  };
  v.update(dt, input);
  game.score += Math.abs(v.speed) * dt * 0.018;
  audio.setEngine(Math.abs(v.speed) / v.spec.maxSpeed, v.spec.id, true);

  // Pickups are placed on the road/rail so they are useful without a separate mission system.
  for (const p of game.pickups) {
    if (p.collected || dist(v.x, v.y, p.x, p.y) > p.r) continue;
    p.collected = true;
    if (p.type === "fuel") {
      v.fuel = Math.min(v.fuelMax, v.fuel + 28);
      game.score += 100;
      audio.sfx("fuel");
      ui.toast("எரிபொருள் +28 · Fuel +28  |  +100 points");
    } else {
      game.score += 250;
      audio.sfx("collect");
      ui.toast(v.spec.id === "train" ? "அஞ்சல் சேகரிப்பு · Mail collected  |  +250 points" : "சரக்கு சேகரிப்பு · Cargo collected  |  +250 points");
    }
  }

  // Cities are both checkpoints and fuel stations.
  let nearby = null;
  for (const c of CITIES) {
    const d = dist(v.x, v.y, c.x, c.y);
    if (d < CITY_RADIUS && (!nearby || d < nearby.d)) nearby = { city: c, d };
    if (d >= CITY_RADIUS) continue;
    if (!game.visited.has(c.id)) {
      game.visited.add(c.id);
      game.score += 500;
      v.refuel();
      game.lastRefuel.set(c.id, game.elapsed);
      audio.sfx("city");
      ui.toast(`${c.t} · ${c.en} visited!  +500 points  |  Fuel filled`);
      ui.objective(`${game.visited.size} / ${CITIES.length} cities visited`, 2200);
    } else if (v.fuel < 92 && game.elapsed - (game.lastRefuel.get(c.id) || -100) > 8) {
      v.refuel();
      game.lastRefuel.set(c.id, game.elapsed);
      audio.sfx("fuel");
      ui.toast(`${c.en} fuel station · Fuel filled`);
    }
  }
  game.currentCity = nearby ? nearby.city : null;

  const remaining = game.required.filter((id) => !game.visited.has(id));
  if (remaining.length) {
    let next = CITY_BY_ID[remaining[0]], nextD = Infinity;
    for (const id of remaining) {
      const c = CITY_BY_ID[id];
      const d = dist(v.x, v.y, c.x, c.y);
      if (d < nextD) { next = c; nextD = d; }
    }
    game.mission = `Next: ${next.t} · ${next.en}  |  ${remaining.length} stop${remaining.length === 1 ? "" : "s"} left`;
  } else {
    game.mission = "கண்ணியாகுமரி reached! · Kanyakumari reached!";
  }

  if (game.visited.has("kanyakumari") && remaining.length === 0) finishGame();

  // A short rescue prevents a fuel-empty run from becoming a soft lock.
  if (v.fuel <= 0 && Math.abs(v.speed) < 8) {
    game.rescueTimer += dt;
    if (game.rescueTimer > 4) rescue();
  } else game.rescueTimer = 0;

  updateCamera(dt);
  ui.updateHUD(game);
}

function updateCamera(dt) {
  const v = game.vehicle;
  if (!v) return;
  const look = clamp(Math.abs(v.speed) * 0.32, 0, 125);
  const tx = v.x + Math.cos(v.angle) * look;
  const ty = v.y + Math.sin(v.angle) * look;
  const k = 1 - Math.exp(-dt * 4.8);
  camera.x = lerp(camera.x, tx, k);
  camera.y = lerp(camera.y, ty, k);
  const halfW = cssW / (2 * camera.zoom), halfH = cssH / (2 * camera.zoom);
  camera.x = WORLD.w > halfW * 2 ? clamp(camera.x, halfW, WORLD.w - halfW) : WORLD.w / 2;
  camera.y = WORLD.h > halfH * 2 ? clamp(camera.y, halfH, WORLD.h - halfH) : WORLD.h / 2;
}

// ---------- rendering ----------
function roundedRect(context, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawPickups(context, now, view) {
  for (const p of game.pickups) {
    if (p.collected || p.x < view.x - 60 || p.x > view.x + view.w + 60 || p.y < view.y - 60 || p.y > view.y + view.h + 60) continue;
    const pulse = 1 + Math.sin(now / 260 + p.phase) * 0.12;
    context.save();
    context.translate(p.x, p.y);
    context.scale(pulse, pulse);
    context.fillStyle = p.type === "fuel" ? "rgba(244,196,48,.22)" : "rgba(255,255,255,.18)";
    context.beginPath(); context.arc(0, 0, 31, 0, TAU); context.fill();
    context.strokeStyle = p.type === "fuel" ? "#f4c430" : "#fff";
    context.lineWidth = 3; context.setLineDash([7, 6]);
    context.beginPath(); context.arc(0, 0, 25, 0, TAU); context.stroke(); context.setLineDash([]);
    if (p.type === "fuel") {
      context.fillStyle = "#f4c430"; roundedRect(context, -11, -15, 22, 29, 4); context.fill();
      context.fillStyle = "#16263f"; context.fillRect(-5, -20, 10, 6);
      context.fillStyle = "#fff"; context.fillRect(-2, -9, 4, 15); context.fillRect(-7, -4, 14, 4);
    } else {
      context.rotate(Math.PI / 4);
      context.fillStyle = game.vehicle?.spec.id === "train" ? "#f4c430" : "#fff";
      context.fillRect(-12, -12, 24, 24);
      context.fillStyle = "#c1272d"; context.fillRect(-3, -12, 6, 24);
    }
    context.restore();
  }
}

function drawPlayer(context) {
  const v = game.vehicle;
  if (!v) return;
  if (v.kind === "road") {
    context.save();
    context.translate(v.x, v.y);
    context.rotate(v.angle);
    v.drawBody(context, true);
    context.restore();
    return;
  }
  const poses = v.poses();
  for (let i = poses.length - 1; i >= 0; i--) {
    const p = poses[i];
    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.angle);
    v.drawBody(context, i === 0);
    context.restore();
  }
}

function drawNextMarker(context, now) {
  if (!game.vehicle || state !== "playing") return;
  const remaining = game.required.filter((id) => !game.visited.has(id));
  if (!remaining.length) return;
  let next = CITY_BY_ID[remaining[0]], best = Infinity;
  for (const id of remaining) {
    const c = CITY_BY_ID[id];
    const d = dist(game.vehicle.x, game.vehicle.y, c.x, c.y);
    if (d < best) { next = c; best = d; }
  }
  context.save();
  context.translate(next.x, next.y);
  context.strokeStyle = "rgba(244,196,48,.8)";
  context.lineWidth = 4; context.setLineDash([18, 14]);
  context.lineDashOffset = -now / 45;
  context.beginPath(); context.arc(0, 0, 92 + Math.sin(now / 300) * 7, 0, TAU); context.stroke();
  context.setLineDash([]);
  context.fillStyle = "#f4c430"; context.font = "700 18px Rajdhani, sans-serif";
  context.textAlign = "center"; context.fillText("NEXT", 0, -105);
  context.restore();
}

function render(now) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = "#0b1f3a";
  ctx.fillRect(0, 0, cssW, cssH);

  const zoom = camera.zoom;
  const view = {
    x: camera.x - cssW / (2 * zoom) - 100,
    y: camera.y - cssH / (2 * zoom) - 100,
    w: cssW / zoom + 200,
    h: cssH / zoom + 200,
  };
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);
  ctx.beginPath(); ctx.rect(0, 0, WORLD.w, WORLD.h); ctx.clip();
  drawTerrain(ctx, view);
  drawScenery(ctx, view);
  drawCities(ctx, view, now, game.visited, false);
  drawRoads(ctx, view);
  drawRails(ctx, view);
  drawCities(ctx, view, now, game.visited, true);
  drawPickups(ctx, now, view);
  drawNextMarker(ctx, now);
  drawPlayer(ctx);
  ctx.restore();

  // A subtle frame makes the canvas feel like a game rather than a bare map.
  const vignette = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.25, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.72);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(3,10,22,.24)");
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, cssW, cssH);

  if (game.vehicle) {
    ui.drawSpeedo(game.vehicle);
    ui.drawMinimap(game.vehicle, game.visited, false);
    if (mapOpen) ui.drawMinimap(game.vehicle, game.visited, true);
  }
}

function loop(now) {
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
  lastFrame = now;
  if (state === "playing" && !mapOpen) update(dt);
  render(now);
  requestAnimationFrame(loop);
}

// ---------- input ----------
const keyMap = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
};

window.addEventListener("keydown", (event) => {
  if (keyMap[event.code]) {
    keys.add(keyMap[event.code]);
    event.preventDefault();
  }
  if (event.repeat) return;
  if (event.code === "KeyH") { audio.ensure(); audio.horn(); }
  if (event.code === "KeyM" && (state === "playing" || mapOpen)) toggleMap();
  if (event.code === "KeyP") togglePause();
  if (event.code === "Escape") {
    if (mapOpen) toggleMap();
    else togglePause();
  }
  if (event.code === "Enter" && state === "menu") startGame(selected || "truck");
});
window.addEventListener("keyup", (event) => {
  if (keyMap[event.code]) keys.delete(keyMap[event.code]);
});
window.addEventListener("blur", () => {
  keys.clear();
  for (const k of Object.keys(touchInput)) touchInput[k] = false;
  if (state === "playing" && !mapOpen) togglePause(true);
});

function bindHold(id, property) {
  const el = document.getElementById(id);
  if (!el) return;
  const release = () => { touchInput[property] = false; };
  el.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    audio.ensure();
    touchInput[property] = true;
    try { el.setPointerCapture(event.pointerId); } catch (_) {}
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(name, release);
}
bindHold("t-left", "left");
bindHold("t-right", "right");
bindHold("t-gas", "up");
bindHold("t-brake", "down");

document.getElementById("t-horn")?.addEventListener("pointerdown", (event) => {
  event.preventDefault(); audio.ensure(); audio.horn();
});
document.getElementById("t-pause")?.addEventListener("pointerdown", (event) => {
  event.preventDefault(); togglePause();
});

function togglePause(force) {
  if (state === "playing" && !mapOpen) {
    state = "paused";
    audio.stopEngine();
    ui.showPause(true);
    ui.setTouchVisible(false);
  } else if (state === "paused" && force !== true) {
    state = "playing";
    audio.startEngine();
    ui.showPause(false);
    ui.setTouchVisible(isTouch);
  }
}

function toggleMap() {
  if (state !== "playing" && !mapOpen) return;
  mapOpen = !mapOpen;
  ui.showMap(mapOpen);
  ui.setTouchVisible(isTouch && !mapOpen);
  if (mapOpen) audio.stopEngine();
  else if (state === "playing") audio.startEngine();
}

// ---------- buttons ----------
ui.el.start.addEventListener("click", () => startGame(selected || "truck"));
ui.el.resume.addEventListener("click", () => togglePause());
ui.el.restart.addEventListener("click", changeVehicle);
ui.el.mapClose.addEventListener("click", toggleMap);
document.getElementById("map-btn")?.addEventListener("click", toggleMap);
document.getElementById("pause-btn")?.addEventListener("click", () => togglePause());
ui.el.mute.addEventListener("click", () => {
  audio.ensure();
  ui.setMuted(audio.toggleMute());
});
ui.el.winRestart.addEventListener("click", () => startGame(game.vehicle?.spec.id || selected || "truck"));
ui.el.winMenu.addEventListener("click", changeVehicle);
window.addEventListener("resize", resize);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "playing" && !mapOpen) togglePause(true);
});

// ---------- boot ----------
try {
  resize();
  ui.buildVehicleGrid((kind) => { selected = kind; });
  ui.setMuted(false);
  // Let the loading card paint once, then reveal the vehicle selection.
  setTimeout(() => {
    if (state === "loading") { state = "menu"; ui.showMenu(); }
  }, 350);
  requestAnimationFrame(loop);
} catch (err) {
  console.error(err);
  ui.showError("Unable to start the game. Please reload.");
}
