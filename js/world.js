// world.js — generates and renders the Tamil Nadu map
import { CITIES, CITY_BY_ID, ROADS, RAIL_LINE, WORLD, PALETTE } from "./config.js";
import { makeRng, rRange, rInt, pick, distToSeg } from "./utils.js";

export const ROAD_W = 48;
export const RAIL_W = 30;
export const CITY_RADIUS = 360;   // distance at which a city counts as "visited"
export const CITY_TOWN_R = 210;   // visual town radius

const rng = makeRng(20240117);

// ---- derived geometry ----
export const roadSegs = ROADS.map(([a, b]) => {
  const A = CITY_BY_ID[a], B = CITY_BY_ID[b];
  return { ax: A.x, ay: A.y, bx: B.x, by: B.y };
});

export const railPts = RAIL_LINE.map((id) => {
  const c = CITY_BY_ID[id];
  return { x: c.x, y: c.y, city: c };
});
// Keep the railway beside (rather than exactly on top of) the road centreline.
// Averaged tangents make a continuous offset polyline through station nodes.
const RAIL_OFFSET = 58;
const railNodes = railPts.map((p, i) => {
  const prev = railPts[Math.max(0, i - 1)];
  const next = railPts[Math.min(railPts.length - 1, i + 1)];
  let tx, ty;
  if (i === 0) {
    tx = next.x - p.x; ty = next.y - p.y;
  } else if (i === railPts.length - 1) {
    tx = p.x - prev.x; ty = p.y - prev.y;
  } else {
    const inLen = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
    const outLen = Math.hypot(next.x - p.x, next.y - p.y) || 1;
    tx = (p.x - prev.x) / inLen + (next.x - p.x) / outLen;
    ty = (p.y - prev.y) / inLen + (next.y - p.y) / outLen;
  }
  const len = Math.hypot(tx, ty) || 1;
  return { x: p.x - (ty / len) * RAIL_OFFSET, y: p.y + (tx / len) * RAIL_OFFSET, city: p.city };
});
export const railSegs = [];
for (let i = 0; i < railNodes.length - 1; i++) {
  const a = railNodes[i], b = railNodes[i + 1];
  railSegs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, a: railPts[i], b: railPts[i + 1] });
}

// total rail length + cumulative (for train arc positioning)
export const railLength = railSegs.reduce(
  (s, seg) => s + Math.hypot(seg.bx - seg.ax, seg.by - seg.ay), 0
);
export const railCum = (() => {
  const arr = [0];
  for (const seg of railSegs) arr.push(arr[arr.length - 1] + Math.hypot(seg.bx - seg.ax, seg.by - seg.ay));
  return arr;
})();

// ---- water blobs (coast / lakes) ----
export const waterBlobs = [
  { cx: 10200, cy: 2500, rx: 1700, ry: 3200 },  // Bay of Bengal / Chennai coast
  { cx: 8800, cy: 7200, rx: 1300, ry: 1500 },   // Cauvery delta / east coast
  { cx: 8000, cy: 10300, rx: 1400, ry: 1000 },  // Palk Strait (Rameswaram)
  { cx: 6500, cy: 12600, rx: 2200, ry: 1000 },  // Gulf of Mannar (Thoothukudi)
  { cx: 4000, cy: 15000, rx: 3000, ry: 1300 },  // Kanyakumari southern sea
  { cx: 1300, cy: 3300, rx: 520, ry: 360 },     // inland lake (north)
  { cx: 3500, cy: 7600, rx: 600, ry: 420 },     // lake near Madurai plains
];

export function inWater(x, y) {
  for (const w of waterBlobs) {
    const dx = (x - w.cx) / w.rx, dy = (y - w.cy) / w.ry;
    if (dx * dx + dy * dy <= 1) return true;
  }
  return false;
}

// ---- Western Ghats hills (west, near Coimbatore) ----
const hills = [];
for (let i = 0; i < 26; i++) {
  const x = rRange(rng, 500, 2200);
  const y = rRange(rng, 4500, 6900);
  hills.push({ x, y, h: rRange(rng, 120, 300), w: rRange(rng, 130, 240) });
}

// ---- paddy / crop fields ----
const fields = [];
for (let i = 0; i < 120; i++) {
  const x = rRange(rng, 800, WORLD.w - 800);
  const y = rRange(rng, 1200, WORLD.h - 1200);
  if (inWater(x, y)) continue;
  fields.push({ x, y, w: rRange(rng, 220, 460), h: rRange(rng, 160, 320), c: pick(rng, [PALETTE.field, PALETTE.field2]) });
}

// ---- scenery objects ----
const OBJ_TYPES = ["palm", "tree", "tree", "house", "hut", "temple", "billboard", "bush"];
const HOUSE_COLORS = ["#e8dcc0", "#d9c9a3", "#efe6d2"];
const TAMIL_BOARDS = ["வணக்கம்", "தமிழ்நாடு", "உணவகம்", "பெட்ரோல்", "கோயில்", "நிறுத்தம்"];
const objects = [];
function farFromInfra(x, y, clearance) {
  for (const c of CITIES) if (Math.hypot(x - c.x, y - c.y) < CITY_TOWN_R + clearance) return false;
  for (const s of roadSegs) if (distToSeg(x, y, s.ax, s.ay, s.bx, s.by).d < ROAD_W / 2 + clearance) return false;
  for (const s of railSegs) if (distToSeg(x, y, s.ax, s.ay, s.bx, s.by).d < RAIL_W / 2 + clearance) return false;
  if (inWater(x, y)) return false;
  return true;
}
for (let i = 0; i < 2600; i++) {
  const x = rRange(rng, 200, WORLD.w - 200);
  const y = rRange(rng, 200, WORLD.h - 200);
  if (!farFromInfra(x, y, 24)) continue;
  // weight palms more in the south, trees more central
  const southBias = y > 8000 ? 0.5 : 0.18;
  const type = rng() < southBias ? pick(rng, ["palm", "palm", "tree", "house", "hut", "billboard", "bush"]) : pick(rng, OBJ_TYPES);
  const r = { palm: 16, tree: 18, house: 28, hut: 18, temple: 42, billboard: 14, bush: 13 }[type];
  objects.push({
    type, x, y, r, rot: rRange(rng, 0, Math.PI * 2), seed: rng(),
    // Store variation at generation time; never call the global RNG while drawing.
    color: type === "house" ? pick(rng, HOUSE_COLORS) : null,
    text: type === "billboard" ? pick(rng, TAMIL_BOARDS) : null,
  });
}

// ---- spatial grid for fast queries ----
const CELL = 380;
const grid = new Map();
function cellKey(cx, cy) { return cx + "," + cy; }
for (let i = 0; i < objects.length; i++) {
  const o = objects[i];
  const k = cellKey(Math.floor(o.x / CELL), Math.floor(o.y / CELL));
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
}
export function queryNear(x, y, radius) {
  const res = [];
  const c0 = Math.floor((x - radius) / CELL), c1 = Math.floor((x + radius) / CELL);
  const r0 = Math.floor((y - radius) / CELL), r1 = Math.floor((y + radius) / CELL);
  for (let cx = c0; cx <= c1; cx++)
    for (let cy = r0; cy <= r1; cy++) {
      const arr = grid.get(cellKey(cx, cy));
      if (arr) for (const idx of arr) res.push(objects[idx]);
    }
  return res;
}

// terrain sample for the player vehicle
export function sampleTerrain(x, y) {
  let minRoad = Infinity;
  for (const s of roadSegs) {
    const d = distToSeg(x, y, s.ax, s.ay, s.bx, s.by).d;
    if (d < minRoad) minRoad = d;
  }
  let minRail = Infinity;
  for (const s of railSegs) {
    const d = distToSeg(x, y, s.ax, s.ay, s.bx, s.by).d;
    if (d < minRail) minRail = d;
  }
  return {
    onRoad: minRoad < ROAD_W / 2,
    onRail: minRail < RAIL_W / 2 + 6,
    inWater: inWater(x, y),
    minRoad,
  };
}

// ===================== RENDERING =====================
// ctx is already transformed so world coords map to screen.
export function drawTerrain(ctx, view) {
  ctx.fillStyle = PALETTE.land;
  ctx.fillRect(view.x, view.y, view.w, view.h);

  // crop-fields
  for (const f of fields) {
    if (f.x + f.w < view.x || f.x > view.x + view.w || f.y + f.h < view.y || f.y > view.y + view.h) continue;
    ctx.fillStyle = f.c;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = "rgba(60,80,30,.25)";
    ctx.lineWidth = 3;
    ctx.strokeRect(f.x, f.y, f.w, f.h);
  }

  // Western Ghats
  for (const h of hills) {
    if (h.x + h.w < view.x || h.x - h.w > view.x + view.w) continue;
    drawHill(ctx, h);
  }

  // water bodies
  for (const w of waterBlobs) {
    const ex = w.cx + w.rx, wx = w.cx - w.rx;
    if (ex < view.x || wx > view.x + view.w) continue;
    drawWater(ctx, w);
  }
}

function drawHill(ctx, h) {
  const baseY = h.y;
  const topY = h.y - h.h;
  ctx.fillStyle = PALETTE.hill;
  ctx.beginPath();
  ctx.moveTo(h.x - h.w / 2, baseY);
  ctx.lineTo(h.x, topY);
  ctx.lineTo(h.x + h.w / 2, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.hillDark;
  ctx.beginPath();
  ctx.moveTo(h.x, topY);
  ctx.lineTo(h.x + h.w / 2, baseY);
  ctx.lineTo(h.x + h.w / 4, baseY);
  ctx.closePath();
  ctx.fill();
}

function drawWater(ctx, w) {
  ctx.save();
  ctx.translate(w.cx, w.cy);
  ctx.scale(w.rx, w.ry);
  const g = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1);
  g.addColorStop(0, PALETTE.water);
  g.addColorStop(1, PALETTE.waterDeep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // shoreline
  ctx.strokeStyle = "rgba(255,255,255,.35)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(w.cx, w.cy, w.rx, w.ry, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function segmentVisible(s, view, margin = 100) {
  if (!view) return true;
  return Math.max(s.ax, s.bx) >= view.x - margin && Math.min(s.ax, s.bx) <= view.x + view.w + margin
    && Math.max(s.ay, s.by) >= view.y - margin && Math.min(s.ay, s.by) <= view.y + view.h + margin;
}

export function drawRoads(ctx, view) {
  const visible = roadSegs.filter((s) => segmentVisible(s, view));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = PALETTE.road;
  ctx.lineWidth = ROAD_W;
  ctx.beginPath();
  for (const s of visible) { ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); }
  ctx.stroke();
  // Batch the centre dashes as well; this keeps mobile frame times low.
  ctx.strokeStyle = PALETTE.roadLine;
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 26]);
  ctx.beginPath();
  for (const s of visible) { ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); }
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawRails(ctx, view) {
  const visible = railSegs.filter((s) => segmentVisible(s, view));
  ctx.lineCap = "butt";
  ctx.strokeStyle = PALETTE.rail;
  ctx.lineWidth = RAIL_W + 10;
  ctx.beginPath();
  for (const s of visible) { ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); }
  ctx.stroke();

  // All sleepers share one path instead of issuing hundreds of draw calls.
  ctx.strokeStyle = "rgba(40,30,20,.8)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (const s of visible) {
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
    const ux = (s.bx - s.ax) / len, uy = (s.by - s.ay) / len;
    const nx = -uy, ny = ux;
    for (let d = 8; d < len; d += 22) {
      const px = s.ax + ux * d, py = s.ay + uy * d;
      ctx.moveTo(px - nx * (RAIL_W / 2 + 4), py - ny * (RAIL_W / 2 + 4));
      ctx.lineTo(px + nx * (RAIL_W / 2 + 4), py + ny * (RAIL_W / 2 + 4));
    }
  }
  ctx.stroke();

  // Two steel rails, batched across the visible route.
  ctx.strokeStyle = "#cfd3d8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const s of visible) {
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
    const nx = -(s.by - s.ay) / len, ny = (s.bx - s.ax) / len;
    for (const off of [-RAIL_W / 4, RAIL_W / 4]) {
      ctx.moveTo(s.ax + nx * off, s.ay + ny * off);
      ctx.lineTo(s.bx + nx * off, s.by + ny * off);
    }
  }
  ctx.stroke();
}

export function drawScenery(ctx, view) {
  const near = queryNear(view.x + view.w / 2, view.y + view.h / 2, Math.max(view.w, view.h) / 2 + 60);
  for (const o of near) {
    if (o.x < view.x - 40 || o.x > view.x + view.w + 40 || o.y < view.y - 40 || o.y > view.y + view.h + 40) continue;
    drawObject(ctx, o);
  }
}

function drawObject(ctx, o) {
  switch (o.type) {
    case "palm": return drawPalm(ctx, o);
    case "tree": return drawTree(ctx, o);
    case "bush": return drawBush(ctx, o);
    case "house": return drawHouse(ctx, o);
    case "hut": return drawHut(ctx, o);
    case "temple": return drawTemple(ctx, o);
    case "billboard": return drawBillboard(ctx, o);
  }
}

function drawPalm(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.beginPath(); ctx.ellipse(4, 6, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
  // trunk
  ctx.strokeStyle = PALETTE.trunk;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -22); ctx.stroke();
  // fronds
  ctx.strokeStyle = PALETTE.tree;
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + o.rot;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(Math.cos(a) * 14, -22 + Math.sin(a) * 14, Math.cos(a) * 24, -22 + Math.sin(a) * 6);
    ctx.stroke();
  }
  ctx.fillStyle = "#6b4a2b";
  ctx.beginPath(); ctx.arc(0, -22, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawTree(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = "rgba(0,0,0,.16)";
  ctx.beginPath(); ctx.ellipse(3, 5, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.trunk;
  ctx.fillRect(-3, -8, 6, 12);
  ctx.fillStyle = PALETTE.tree;
  ctx.beginPath(); ctx.arc(0, -16, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.12)";
  ctx.beginPath(); ctx.arc(-5, -20, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBush(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = "#3f8f3a";
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(7, 2, 8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawHouse(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.rot * 0.2);
  ctx.fillStyle = "rgba(0,0,0,.16)";
  ctx.beginPath(); ctx.ellipse(3, 18, 26, 10, 0, 0, Math.PI * 2); ctx.fill();
  // walls
  ctx.fillStyle = o.color || "#e8dcc0";
  ctx.fillRect(-22, -10, 44, 28);
  // roof
  ctx.fillStyle = "#a23b2e";
  ctx.beginPath(); ctx.moveTo(-26, -10); ctx.lineTo(0, -28); ctx.lineTo(26, -10); ctx.closePath(); ctx.fill();
  // door
  ctx.fillStyle = "#5a3c22";
  ctx.fillRect(-6, 4, 12, 14);
  ctx.restore();
}

function drawHut(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = "rgba(0,0,0,.15)";
  ctx.beginPath(); ctx.ellipse(2, 14, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#cdb892";
  ctx.fillRect(-15, -4, 30, 18);
  ctx.fillStyle = "#7a5230";
  ctx.beginPath(); ctx.moveTo(-19, -4); ctx.lineTo(0, -18); ctx.lineTo(19, -4); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTemple(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.beginPath(); ctx.ellipse(4, 34, 40, 12, 0, 0, Math.PI * 2); ctx.fill();
  // base
  ctx.fillStyle = "#d9a441";
  ctx.fillRect(-34, 6, 68, 30);
  // gopuram tiers
  ctx.fillStyle = "#c8772b";
  for (let i = 0; i < 4; i++) {
    const w = 44 - i * 9;
    ctx.fillRect(-w / 2, 6 - (i + 1) * 12, w, 12);
  }
  // top
  ctx.fillStyle = "#7a3b1e";
  ctx.beginPath(); ctx.moveTo(-8, -42); ctx.lineTo(0, -56); ctx.lineTo(8, -42); ctx.closePath(); ctx.fill();
  // arch
  ctx.fillStyle = "#5a2d12";
  ctx.fillRect(-8, 18, 16, 18);
  ctx.restore();
}

function drawBillboard(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.rot);
  // posts
  ctx.strokeStyle = "#6b4a2b";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-10, 18); ctx.lineTo(-10, -6); ctx.moveTo(10, 18); ctx.lineTo(10, -6); ctx.stroke();
  // board
  ctx.fillStyle = "#11406b";
  ctx.fillRect(-26, -26, 52, 30);
  ctx.strokeStyle = "#f4c430"; ctx.lineWidth = 2; ctx.strokeRect(-26, -26, 52, 30);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 16px 'Noto Sans Tamil', sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(o.text || "தமிழ்நாடு", 0, -10);
  ctx.restore();
}

// ---- cities ----
// Bases are drawn before the transport lines; labels are drawn afterwards. This
// keeps roads and rails visibly connected through town centres.
export function drawCities(ctx, view, t, visited, labelsOnly = false) {
  for (const c of CITIES) {
    if (c.x + CITY_TOWN_R < view.x || c.x - CITY_TOWN_R > view.x + view.w) continue;
    if (c.y + CITY_TOWN_R < view.y || c.y - CITY_TOWN_R > view.y + view.h) continue;
    const isVisited = visited && visited.has(c.id);
    if (labelsOnly) drawCityLabel(ctx, c, t, isVisited);
    else drawCity(ctx, c);
  }
}

function drawCity(ctx, c) {
  // town footprint
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.fillStyle = "rgba(0,0,0,.12)";
  ctx.beginPath(); ctx.ellipse(6, 10, CITY_TOWN_R, CITY_TOWN_R * 0.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#cdbf95";
  ctx.beginPath(); ctx.ellipse(0, 0, CITY_TOWN_R, CITY_TOWN_R * 0.8, 0, 0, Math.PI * 2); ctx.fill();
  // little houses
  const hr = makeRng(c.x * 13 + c.y * 7);
  for (let i = 0; i < 14; i++) {
    const a = hr() * Math.PI * 2, rr = hr() * (CITY_TOWN_R - 40);
    const hx = Math.cos(a) * rr, hy = Math.sin(a) * rr * 0.8;
    ctx.fillStyle = pick(hr, ["#e8dcc0", "#d9c9a3", "#efe6d2"]);
    ctx.fillRect(hx - 12, hy - 8, 24, 16);
    ctx.fillStyle = "#a23b2e";
    ctx.beginPath(); ctx.moveTo(hx - 15, hy - 8); ctx.lineTo(hx, hy - 20); ctx.lineTo(hx + 15, hy - 8); ctx.closePath(); ctx.fill();
  }
  // landmark
  drawLandmark(ctx, c.landmark, 0, -30);
  ctx.restore();
}

function drawCityLabel(ctx, c, t, isVisited) {
  // name label (always screen-upright because the camera is north-up)
  ctx.save();
  ctx.translate(c.x, c.y - CITY_TOWN_R - 28);
  ctx.textAlign = "center";
  const pulse = isVisited ? 0.9 + 0.1 * Math.sin(t / 250) : 0.85;
  ctx.fillStyle = `rgba(11,31,58,${pulse})`;
  const bw = 150;
  roundRect(ctx, -bw / 2, -22, bw, 46, 10);
  ctx.fill();
  ctx.strokeStyle = isVisited ? "#1b8a4b" : "rgba(244,196,48,.6)";
  ctx.lineWidth = 2; roundRect(ctx, -bw / 2, -22, bw, 46, 10); ctx.stroke();
  ctx.fillStyle = "#f4c430";
  ctx.font = "bold 22px 'Noto Sans Tamil', sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(c.t, 0, -6);
  ctx.fillStyle = "#dfe6f0";
  ctx.font = "600 12px 'Rajdhani', sans-serif";
  ctx.fillText(c.en.toUpperCase(), 0, 12);
  ctx.restore();
}

export function drawLandmark(ctx, kind, x, y) {
  ctx.save();
  ctx.translate(x, y);
  switch (kind) {
    case "marina": // lighthouse / beach gate
      ctx.fillStyle = "#fff"; ctx.fillRect(-10, -40, 20, 48);
      ctx.fillStyle = "#c1272d"; ctx.fillRect(-10, -40, 20, 10);
      ctx.fillStyle = "#f4c430"; ctx.fillRect(-6, -48, 12, 8);
      break;
    case "fort":
      ctx.fillStyle = "#b9a36a"; ctx.fillRect(-26, -30, 52, 38);
      ctx.fillStyle = "#8c7740"; ctx.fillRect(-26, -30, 52, 8);
      for (const sx of [-26, -8, 10]) { ctx.fillRect(sx, -42, 14, 14); }
      break;
    case "meenakshi": // tall gopuram
      ctx.fillStyle = "#d98b2b";
      for (let i = 0; i < 5; i++) ctx.fillRect(-(40 - i * 8) / 2, -10 - i * 13, 40 - i * 8, 13);
      ctx.fillStyle = "#7a3b1e"; ctx.beginPath(); ctx.moveTo(-6, -70); ctx.lineTo(0, -84); ctx.lineTo(6, -70); ctx.closePath(); ctx.fill();
      break;
    case "rockfort":
      ctx.fillStyle = "#9a7b4a"; ctx.beginPath(); ctx.moveTo(-26, 20); ctx.lineTo(0, -54); ctx.lineTo(26, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#caa86a"; ctx.beginPath(); ctx.moveTo(0, -54); ctx.lineTo(14, 20); ctx.lineTo(4, 20); ctx.closePath(); ctx.fill();
      break;
    case "bigtemple": // Thanjavur big temple tower
      ctx.fillStyle = "#caa15a";
      for (let i = 0; i < 6; i++) ctx.fillRect(-(36 - i * 6) / 2, -8 - i * 11, 36 - i * 6, 11);
      ctx.fillStyle = "#5a3c22"; ctx.beginPath(); ctx.moveTo(-5, -78); ctx.lineTo(0, -92); ctx.lineTo(5, -78); ctx.closePath(); ctx.fill();
      break;
    case "seatip": // Kanyakumari monument
      ctx.fillStyle = "#d9d9d9"; ctx.beginPath(); ctx.moveTo(-6, 20); ctx.lineTo(0, -50); ctx.lineTo(6, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#c1272d"; ctx.fillRect(-10, -8, 20, 6);
      break;
    case "port": // dock crane
      ctx.strokeStyle = "#c0392b"; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-14, 20); ctx.lineTo(-14, -30); ctx.lineTo(20, -30); ctx.lineTo(20, -16); ctx.stroke();
      break;
    case "corridor": // Rameswaram pillar corridor
      ctx.fillStyle = "#e8dcc0";
      for (let i = -3; i <= 3; i++) { ctx.fillRect(i * 9 - 3, -24, 6, 40); }
      ctx.fillStyle = "#a23b2e"; ctx.fillRect(-30, -28, 60, 6);
      break;
    case "ooty": // hills + toy train hint
      ctx.fillStyle = "#6f8f4a"; ctx.beginPath(); ctx.moveTo(-28, 20); ctx.lineTo(-6, -34); ctx.lineTo(16, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#5a7a3a"; ctx.beginPath(); ctx.moveTo(8, 20); ctx.lineTo(24, -20); ctx.lineTo(40, 20); ctx.closePath(); ctx.fill();
      break;
    case "steel": // Salem steel plant
      ctx.fillStyle = "#9aa0a6"; ctx.fillRect(-22, -26, 12, 36); ctx.fillRect(6, -34, 12, 44);
      ctx.fillStyle = "#c0392b"; ctx.beginPath(); ctx.arc(-16, -26, 6, 0, Math.PI * 2); ctx.fill();
      break;
    case "textile": // Tiruppur spool
      ctx.fillStyle = "#caa86a"; ctx.beginPath(); ctx.arc(0, -6, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, -6, 8, 0, Math.PI * 2); ctx.fill();
      break;
    case "turmeric": // Erode sack
      ctx.fillStyle = "#e8b53a"; ctx.fillRect(-16, -18, 32, 30);
      ctx.fillStyle = "#b98a1e"; ctx.fillRect(-16, -18, 32, 6);
      break;
    case "hill": // Hosur
      ctx.fillStyle = "#7a9a52"; ctx.beginPath(); ctx.moveTo(-24, 18); ctx.lineTo(0, -30); ctx.lineTo(24, 18); ctx.closePath(); ctx.fill();
      break;
    case "temple": // Tirunelveli
      ctx.fillStyle = "#c8772b"; for (let i = 0; i < 3; i++) ctx.fillRect(-(28 - i * 6) / 2, -6 - i * 12, 28 - i * 6, 12);
      break;
    default:
      ctx.fillStyle = "#caa86a"; ctx.fillRect(-14, -14, 28, 28);
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The 3D renderer uses the same deterministic geometry and scenery data.
export { hills, fields, objects };
