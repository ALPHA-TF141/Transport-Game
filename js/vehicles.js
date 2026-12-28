// vehicles.js — vehicle physics + rendering
import { VEHICLES, WORLD, SPEED_KMH, CITY_BY_ID } from "./config.js";
import { clamp, makeRng } from "./utils.js";
import { sampleTerrain, railSegs, railCum, railLength } from "./world.js";

const rnd = makeRng(99173);
function plateSuffix() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return L[rnd() * 26 | 0] + L[rnd() * 26 | 0] + " " + (1000 + (rnd() * 8999 | 0));
}

function posOnRail(s) {
  // A little extrapolation keeps the carriages visible at the terminal stations.
  const raw = s;
  s = clamp(s, 0, railLength);
  let i = 0;
  while (i < railSegs.length - 1 && railCum[i + 1] < s) i++;
  const seg = railSegs[i];
  const segLen = railCum[i + 1] - railCum[i] || 1;
  let tt = (s - railCum[i]) / segLen;
  if (raw < 0 && i === 0) tt = raw / segLen;
  if (raw > railLength && i === railSegs.length - 1) tt = 1 + (raw - railLength) / segLen;
  return {
    x: seg.ax + (seg.bx - seg.ax) * tt,
    y: seg.ay + (seg.by - seg.ay) * tt,
    ang: Math.atan2(seg.by - seg.ay, seg.bx - seg.ax),
  };
}

export class Vehicle {
  constructor(kind) {
    const spec = VEHICLES[kind];
    this.spec = spec;
    this.kind = spec.kind; // 'road' | 'rail'
    this.fuel = 100;
    this.fuelMax = 100;
    this.score = 0;
    this.distance = 0;
    this.plate = (kind === "train" ? "TN RLY " : spec.platePrefix + " ") + plateSuffix();

    if (this.kind === "rail") {
      // Start just outside Chennai with the whole consist on land and on the first segment.
      this.s = (this.spec.length + 8) * this.spec.carriages;
      this.speed = 0;
      this.dir = 1;
      const p = posOnRail(this.s);
      this.x = p.x; this.y = p.y; this.angle = p.ang;
    } else {
      // start on a road near Chennai for truck/bus
      this.x = CITY_BY_ID.chennai.x; this.y = CITY_BY_ID.chennai.y;
      // Face along the Chennai–Vellore road, the first objective on the map.
      this.angle = Math.atan2(CITY_BY_ID.vellore.y - this.y, CITY_BY_ID.vellore.x - this.x);
      this.speed = 0;
    }
  }

  get speedKmh() { return Math.abs(this.speed) * SPEED_KMH; }
  refuel() { this.fuel = this.fuelMax; }

  update(dt, input) {
    if (this.kind === "rail") this._updateTrain(dt, input);
    else this._updateRoad(dt, input);
  }

  _updateRoad(dt, input) {
    const spec = this.spec;
    const outOfFuel = this.fuel <= 0;

    // steering (effective only while moving)
    const sf = clamp(Math.abs(this.speed) / (spec.maxSpeed * 0.45), 0, 1);
    const dirSign = this.speed >= 0 ? 1 : -1;
    if (input.left) this.angle -= spec.turn * dt * sf * dirSign;
    if (input.right) this.angle += spec.turn * dt * sf * dirSign;

    // throttle / brake
    if (input.up && !outOfFuel) {
      this.speed += spec.accel * dt;
    } else if (input.down) {
      if (this.speed > 5) this.speed -= spec.brake * dt;
      else if (!outOfFuel) this.speed -= spec.reverse * dt;
    } else {
      const d = spec.drag * dt;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - d);
      else this.speed = Math.min(0, this.speed + d);
    }

    // terrain limits
    let maxFwd = spec.maxSpeed;
    if (this.kind === "road") {
      const terr = sampleTerrain(this.x, this.y);
      if (!terr.onRoad) maxFwd *= spec.offRoadPenalty;
      // Roads crossing a lake are drawn as causeways/bridges, so keep full road speed.
      if (terr.inWater && !terr.onRoad) maxFwd *= 0.12;
    }
    if (outOfFuel) maxFwd = 0;
    this.speed = clamp(this.speed, -spec.reverse, maxFwd);

    // integrate
    const nx = this.x + Math.cos(this.angle) * this.speed * dt;
    const ny = this.y + Math.sin(this.angle) * this.speed * dt;
    // keep inside map
    this.x = clamp(nx, 30, WORLD.w - 30);
    this.y = clamp(ny, 30, WORLD.h - 30);

    this.distance += Math.abs(this.speed) * dt;
    this.fuel = Math.max(0, this.fuel - Math.abs(this.speed) * dt * 0.0007 * spec.fuelUse);
  }

  _updateTrain(dt, input) {
    const spec = this.spec;
    const outOfFuel = this.fuel <= 0;
    if (input.up && !outOfFuel) this.speed += spec.accel * dt;
    else if (input.down) this.speed -= spec.brake * dt;
    else {
      const d = spec.drag * dt;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - d);
      else this.speed = Math.min(0, this.speed + d);
    }
    this.speed = clamp(this.speed, -spec.reverse, outOfFuel ? 0 : spec.maxSpeed);

    this.s += this.speed * dt;
    if (this.s <= 0) { this.s = 0; this.speed = Math.max(0, this.speed); }
    if (this.s >= railLength) { this.s = railLength; this.speed = Math.min(0, this.speed); }

    const p = posOnRail(this.s);
    this.x = p.x; this.y = p.y;
    this.dir = this.speed < -0.5 ? -1 : 1;
    this.angle = p.ang + (this.dir < 0 ? Math.PI : 0);

    this.distance += Math.abs(this.speed) * dt;
    this.fuel = Math.max(0, this.fuel - Math.abs(this.speed) * dt * 0.0005 * spec.fuelUse);
  }

  // poses for rendering (train = loco + carriages)
  poses() {
    if (this.kind !== "rail") return [{ x: this.x, y: this.y, angle: this.angle }];
    const spacing = this.spec.length + 8;
    const arr = [];
    for (let i = 0; i < this.spec.carriages + 1; i++) {
      const s = this.s - this.dir * (i * spacing);
      const p = posOnRail(s);
      arr.push({ x: p.x, y: p.y, angle: p.ang + (this.dir < 0 ? Math.PI : 0) });
    }
    return arr;
  }

  // ---------- drawing (ctx already translated+rotated for road; per-part for train) ----------
  drawBody(ctx, isLoco) {
    if (this.kind === "rail") return drawTrainCar(ctx, this.spec, isLoco);
    if (this.spec.id === "truck") return drawTruck(ctx, this.spec);
    return drawBus(ctx, this.spec);
  }
}

// ===== sprite drawing (facing +x) =====
function wheels(ctx, L, W) {
  ctx.fillStyle = "#15171c";
  const wr = 6;
  for (const sx of [-L * 0.32, L * 0.32]) {
    for (const sy of [-W / 2 - 2, W / 2 + 2]) {
      roundRect(ctx, sx - wr, sy - wr * 1.4, wr * 2, wr * 2.8, 2); ctx.fill();
    }
  }
}

function drawTruck(ctx, spec) {
  const L = spec.length, W = spec.width;
  ctx.save();
  // shadow
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.beginPath(); ctx.ellipse(0, 4, L / 2, W / 2 + 2, 0, 0, Math.PI * 2); ctx.fill();
  wheels(ctx, L, W);
  // cargo box (rear)
  ctx.fillStyle = spec.color;
  roundRect(ctx, -L / 2, -W / 2, L * 0.62, W, 5); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = 2; ctx.stroke();
  // cargo Tamil label
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.92)";
  ctx.font = "bold 14px 'Noto Sans Tamil', sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.translate(-L * 0.18, 0); ctx.rotate(-Math.PI / 2);
  ctx.fillText("தமிழ்நாடு", 0, 0);
  ctx.restore();
  // cab (front)
  ctx.fillStyle = "#0f3d22";
  roundRect(ctx, L * 0.12, -W / 2 + 2, L * 0.38, W - 4, 5); ctx.fill();
  // windshield
  ctx.fillStyle = "#bfe3ff";
  roundRect(ctx, L * 0.30, -W / 2 + 5, L * 0.18, W - 10, 3); ctx.fill();
  // headlights
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath(); ctx.arc(L * 0.49, -W * 0.28, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(L * 0.49, W * 0.28, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBus(ctx, spec) {
  const L = spec.length, W = spec.width;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.beginPath(); ctx.ellipse(0, 4, L / 2, W / 2 + 2, 0, 0, Math.PI * 2); ctx.fill();
  wheels(ctx, L, W);
  // body
  ctx.fillStyle = spec.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 8); ctx.fill();
  // white lower stripe (TNSTC style)
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(-L / 2, W * 0.12, L, W * 0.28);
  ctx.fillStyle = "#0e2a5a";
  ctx.fillRect(-L / 2, W * 0.12, L, 3);
  // windows
  ctx.fillStyle = "#cfe9ff";
  const n = 6;
  const ww = (L - 14) / n;
  for (let i = 0; i < n; i++) {
    roundRect(ctx, -L / 2 + 7 + i * ww, -W / 2 + 5, ww - 3, W * 0.42, 2);
    ctx.fill();
  }
  // front destination box
  ctx.fillStyle = "#10131a";
  roundRect(ctx, L * 0.18, -W / 2 + 4, L * 0.28, W * 0.4, 3); ctx.fill();
  ctx.fillStyle = "#ffd34d";
  ctx.font = "bold 10px 'Noto Sans Tamil', sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("TNSTC", L * 0.32, 0);
  // headlights
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath(); ctx.arc(L * 0.49, -W * 0.3, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(L * 0.49, W * 0.3, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawTrainCar(ctx, spec, isLoco) {
  const L = spec.length, W = spec.width;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.beginPath(); ctx.ellipse(0, 4, L / 2, W / 2 + 2, 0, 0, Math.PI * 2); ctx.fill();
  // wheels
  ctx.fillStyle = "#15171c";
  for (const sx of [-L * 0.34, -L * 0.12, L * 0.12, L * 0.34])
    for (const sy of [-W / 2 - 1, W / 2 + 1]) { ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill(); }
  // body
  ctx.fillStyle = spec.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 6); ctx.fill();
  // yellow stripe
  ctx.fillStyle = spec.accent;
  ctx.fillRect(-L / 2, -2, L, 4);
  if (isLoco) {
    // cabin + cowcatcher at front (+x)
    ctx.fillStyle = "#0c2f6b";
    roundRect(ctx, L * 0.18, -W / 2 + 3, L * 0.3, W - 6, 4); ctx.fill();
    ctx.fillStyle = "#bfe3ff";
    roundRect(ctx, L * 0.34, -W / 2 + 6, L * 0.1, W - 12, 2); ctx.fill();
    ctx.fillStyle = "#e23b3b";
    ctx.beginPath(); ctx.moveTo(L / 2, -W / 2); ctx.lineTo(L / 2 + 8, 0); ctx.lineTo(L / 2, W / 2); ctx.closePath(); ctx.fill();
  } else {
    // passenger windows
    ctx.fillStyle = "#cfe9ff";
    const n = 4, ww = (L - 12) / n;
    for (let i = 0; i < n; i++) { roundRect(ctx, -L / 2 + 6 + i * ww, -W / 2 + 6, ww - 4, W * 0.4, 2); ctx.fill(); }
  }
  ctx.restore();
}

export function drawVehiclePreview(ctx, kind, w, h) {
  const spec = VEHICLES[kind];
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  if (kind === "train") {
    // Four cars keep the menu illustration readable; the playable train has seven.
    const count = Math.min(4, spec.carriages + 1);
    const spacing = spec.length + 8;
    const total = count * spec.length + (count - 1) * 8;
    const sc = Math.min((w - 28) / total, (h - 28) / (spec.width + 26));
    ctx.scale(sc, sc);
    const locoX = total / 2 - spec.length / 2;
    for (let i = count - 1; i >= 0; i--) {
      ctx.save();
      ctx.translate(locoX - i * spacing, 0);
      drawTrainCar(ctx, spec, i === 0);
      ctx.restore();
    }
  } else {
    const sc = Math.min((w - 28) / spec.length, (h - 28) / (spec.width + 24));
    ctx.scale(sc, sc);
    if (kind === "truck") drawTruck(ctx, spec);
    else drawBus(ctx, spec);
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
