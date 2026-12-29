// main.js — game state, input and the Three.js animation loop
import { CITIES, CITY_BY_ID, RAIL_LINE, VEHICLES } from "./config.js";
import { clamp, lerp, dist, makeRng, TAU } from "./utils.js";
import { CITY_RADIUS, roadSegs, railSegs } from "./world.js";
import { Vehicle } from "./vehicles.js";
import { UI } from "./ui.js";
import { GameAudio } from "./audio.js";
import { GameScene3D } from "./scene3d.js";

const canvas = document.getElementById("game");
const ui = new UI();
const audio = new GameAudio();
let scene3d = null;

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
let lastFrame = 0;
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
  if (scene3d) {
    scene3d.syncPlayer(game.vehicle);
    scene3d.cameraSnap = true;
  }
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
  if (scene3d) {
    scene3d.syncPlayer(null);
    scene3d.cameraSnap = true;
  }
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

  if (v.fuel <= 0 && Math.abs(v.speed) < 8) {
    game.rescueTimer += dt;
    if (game.rescueTimer > 4) rescue();
  } else game.rescueTimer = 0;

  ui.updateHUD(game);
}

// ---------- rendering ----------
function loop(now) {
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
  lastFrame = now;
  if (state === "playing" && !mapOpen) update(dt);
  if (scene3d) {
    try {
      scene3d.render(game, dt, state);
      if (game.vehicle) {
        ui.drawSpeedo(game.vehicle);
        ui.drawMinimap(game.vehicle, game.visited, false);
        if (mapOpen) ui.drawMinimap(game.vehicle, game.visited, true);
      }
    } catch (err) {
      console.error(err);
      ui.showError("The 3D renderer could not continue. Please reload.");
      return;
    }
  }
  requestAnimationFrame(loop);
}

function resize() {
  scene3d?.resize();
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
async function boot() {
  try {
    // Canvas textures are created after the local fonts are ready, so Tamil
    // labels never fall back to missing glyphs on offline devices.
    if (document.fonts) {
      await Promise.all([
        document.fonts.load('400 16px "Noto Sans Tamil"'),
        document.fonts.load('600 16px "Noto Sans Tamil"'),
        document.fonts.load('700 16px "Noto Sans Tamil"'),
        document.fonts.load('500 16px "Rajdhani"'),
        document.fonts.load('600 16px "Rajdhani"'),
        document.fonts.load('700 16px "Rajdhani"'),
      ]);
    }
    ui.buildVehicleGrid((kind) => { selected = kind; });
    ui.setMuted(false);
    scene3d = new GameScene3D(canvas);
    resize();
    setTimeout(() => {
      if (state === "loading") { state = "menu"; ui.showMenu(); }
    }, 350);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    ui.showError("Unable to start the 3D game. Please use a WebGL-capable browser and reload.");
  }
}
boot();
