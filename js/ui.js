// ui.js — menu, HUD, speedometer, maps and notifications
import {
  CITIES, VEHICLES, WORLD, PALETTE, SPEED_KMH,
} from "./config.js";
import { roadSegs, railSegs, waterBlobs } from "./world.js";
import { drawVehiclePreview } from "./vehicles.js";
import { renderVehiclePreview } from "./preview3d.js";

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.max(0, Math.round(n)).toLocaleString("en-IN");

function overlay(el, visible) {
  if (!el) return;
  el.classList.toggle("hidden", !visible);
  el.classList.toggle("show", visible);
}

export class UI {
  constructor() {
    this.el = {
      loading: $("loading"), menu: $("menu"), grid: $("vehicle-grid"), start: $("start-btn"),
      hud: $("hud"), plate: $("hud-plate"), region: $("hud-region"), score: $("hud-score"),
      fuel: $("hud-fuel"), speedo: $("speedo"), minimap: $("minimap"),
      toast: $("toast"), objective: $("objective"), mission: $("mission"), progress: $("progress"),
      touch: $("touch"), pause: $("pause"), resume: $("resume-btn"), restart: $("restart-btn"),
      mapOverlay: $("map-overlay"), bigmap: $("bigmap"), mapClose: $("map-close"),
      win: $("win"), winTitle: $("win-title"), winStats: $("win-stats"),
      winRestart: $("win-restart"), winMenu: $("win-menu"), mute: $("mute-btn"),
    };
    this.selected = null;
    this.toastTimer = 0;
    this.objectiveTimer = 0;
    this.lastHud = {};
  }

  buildVehicleGrid(onSelect) {
    this.el.grid.innerHTML = "";
    for (const spec of Object.values(VEHICLES)) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "vcard";
      card.dataset.kind = spec.id;
      card.setAttribute("aria-label", `Select ${spec.en}`);
      card.innerHTML = `
        <canvas width="300" height="140" aria-hidden="true"></canvas>
        <div class="vname">${spec.t}</div>
        <div class="ven">${spec.en}</div>
        <div class="vdesc">${spec.desc}</div>
        <div class="vstat"><span>MAX ${Math.round(spec.maxSpeed * SPEED_KMH)} km/h</span><span>${spec.kind === "rail" ? "RAIL ROUTE" : "ROAD ROUTE"}</span></div>`;
      const canvas = card.querySelector("canvas");
      try {
        renderVehiclePreview(canvas, spec.id);
      } catch (_) {
        drawVehiclePreview(canvas.getContext("2d"), spec.id, canvas.width, canvas.height);
      }
      card.addEventListener("click", () => {
        this.select(spec.id);
        onSelect(spec.id);
      });
      this.el.grid.appendChild(card);
    }
  }

  select(kind) {
    this.selected = kind;
    for (const card of this.el.grid.querySelectorAll(".vcard")) {
      const selected = card.dataset.kind === kind;
      card.classList.toggle("selected", selected);
      card.setAttribute("aria-pressed", selected ? "true" : "false");
    }
    const spec = VEHICLES[kind];
    this.el.start.disabled = !spec;
    this.el.start.textContent = spec ? `தொடங்கு / START ${spec.t}` : "தேர்ந்தெடு / SELECT VEHICLE";
  }

  showMenu() {
    overlay(this.el.loading, false);
    overlay(this.el.menu, true);
    overlay(this.el.pause, false);
    overlay(this.el.mapOverlay, false);
    overlay(this.el.win, false);
    this.el.hud.classList.add("hidden");
    this.el.touch.classList.add("hidden");
  }

  showGame() {
    overlay(this.el.loading, false);
    overlay(this.el.menu, false);
    overlay(this.el.pause, false);
    overlay(this.el.mapOverlay, false);
    overlay(this.el.win, false);
    this.el.hud.classList.remove("hidden");
  }

  showPause(visible) { overlay(this.el.pause, visible); }
  showMap(visible) { overlay(this.el.mapOverlay, visible); }

  showWin(game) {
    this.el.winTitle.textContent = "பயணம் நிறைவு! · Journey complete!";
    this.el.winStats.innerHTML = `
      <div><b>${fmt(game.score)}</b><span>SCORE</span></div>
      <div><b>${game.visited.size}</b><span>CITIES VISITED</span></div>
      <div><b>${Math.floor(game.elapsed / 60)}:${String(Math.floor(game.elapsed % 60)).padStart(2, "0")}</b><span>TIME</span></div>`;
    overlay(this.el.win, true);
    this.el.touch.classList.add("hidden");
  }

  setTouchVisible(visible) { this.el.touch.classList.toggle("hidden", !visible); }

  setMuted(muted) {
    if (!this.el.mute) return;
    this.el.mute.dataset.muted = String(muted);
    this.el.mute.setAttribute("aria-label", muted ? "Unmute audio" : "Mute audio");
    this.el.mute.title = muted ? "Unmute" : "Mute";
  }

  updateHUD(game) {
    const v = game.vehicle;
    if (!v) return;
    const city = game.currentCity;
    const region = city ? `${city.t} · ${city.en}` : "தமிழ்நாடு · Tamil Nadu";
    const score = fmt(game.score);
    const requiredDone = game.required.filter((id) => game.visited.has(id)).length;
    const mission = game.mission || "கன்னியாகுமரியை நோக்கிப் பயணிக்கவும் · Drive to Kanyakumari";
    const progress = `${requiredDone} / ${game.required.length} STOPS`;
    if (this.lastHud.region !== region) { this.el.region.textContent = region; this.lastHud.region = region; }
    if (this.lastHud.score !== score) { this.el.score.textContent = score; this.lastHud.score = score; }
    if (this.lastHud.plate !== v.plate) { this.el.plate.textContent = v.plate; this.lastHud.plate = v.plate; }
    if (this.lastHud.mission !== mission) { this.el.mission.textContent = mission; this.lastHud.mission = mission; }
    if (this.lastHud.progress !== progress) { this.el.progress.textContent = progress; this.lastHud.progress = progress; }
    const fuel = Math.max(0, Math.min(100, v.fuel));
    this.el.fuel.style.width = `${fuel}%`;
    this.el.fuel.style.background = fuel < 20
      ? "linear-gradient(90deg,#c1272d,#f4c430)"
      : "linear-gradient(90deg,#1b8a4b,#f4c430)";
  }

  drawSpeedo(vehicle) {
    const canvas = this.el.speedo;
    if (!canvas || !vehicle) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2 + 5, r = 65;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = "rgba(6,18,34,.88)";
    ctx.beginPath(); ctx.arc(cx, cy, 78, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(244,196,48,.55)"; ctx.lineWidth = 3; ctx.stroke();
    const start = Math.PI * 0.75, end = Math.PI * 2.25;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,.13)"; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(cx, cy, r, start, end); ctx.stroke();
    const max = Math.max(1, vehicle.spec.maxSpeed * SPEED_KMH);
    const ratio = Math.min(1, vehicle.speedKmh / max);
    ctx.strokeStyle = ratio > 0.82 ? "#c1272d" : "#f4c430";
    ctx.beginPath(); ctx.arc(cx, cy, r, start, start + (end - start) * ratio); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const a = start + (end - start) * (i / 10);
      const inner = i % 2 === 0 ? r - 15 : r - 10;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    const needle = start + (end - start) * ratio;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(needle) * (r - 20), cy + Math.sin(needle) * (r - 20)); ctx.stroke();
    ctx.fillStyle = "#f4c430"; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff"; ctx.font = "700 29px Rajdhani, sans-serif";
    ctx.fillText(String(Math.round(vehicle.speedKmh)), cx, cy + 30);
    ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.font = "600 11px Rajdhani, sans-serif";
    ctx.fillText("km/h", cx, cy + 50);
    ctx.restore();
  }

  drawMinimap(vehicle, visited, big = false) {
    const canvas = big ? this.el.bigmap : this.el.minimap;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = big ? "#0b1f3a" : "#0d2236";
    ctx.fillRect(0, 0, w, h);
    const pad = big ? 28 : 10;
    const scale = Math.min((w - pad * 2) / WORLD.w, (h - pad * 2) / WORLD.h);
    const ox = (w - WORLD.w * scale) / 2, oy = (h - WORLD.h * scale) / 2;
    const X = (x) => ox + x * scale, Y = (y) => oy + y * scale;

    ctx.fillStyle = PALETTE.land;
    ctx.fillRect(X(0), Y(0), WORLD.w * scale, WORLD.h * scale);
    // Water bodies give the minimap the same coastline silhouette as the game.
    for (const b of waterBlobs) {
      ctx.fillStyle = PALETTE.waterDeep;
      ctx.beginPath(); ctx.ellipse(X(b.cx), Y(b.cy), b.rx * scale, b.ry * scale, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#303740"; ctx.lineWidth = big ? 3 : 1.4;
    for (const s of roadSegs) {
      ctx.beginPath(); ctx.moveTo(X(s.ax), Y(s.ay)); ctx.lineTo(X(s.bx), Y(s.by)); ctx.stroke();
    }
    ctx.strokeStyle = "#d7b36a"; ctx.lineWidth = big ? 2 : 1;
    ctx.setLineDash(big ? [7, 5] : [3, 3]);
    for (const s of railSegs) {
      ctx.beginPath(); ctx.moveTo(X(s.ax), Y(s.ay)); ctx.lineTo(X(s.bx), Y(s.by)); ctx.stroke();
    }
    ctx.setLineDash([]);

    for (const c of CITIES) {
      const isVisited = visited && visited.has(c.id);
      ctx.fillStyle = isVisited ? "#1b8a4b" : "#f4c430";
      ctx.strokeStyle = "#07111f"; ctx.lineWidth = big ? 3 : 1.5;
      ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), big ? 7 : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (big) {
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.font = "600 15px 'Noto Sans Tamil', sans-serif";
        ctx.fillStyle = "#fff";
        ctx.fillText(c.t, X(c.x), Y(c.y) + 10);
        ctx.font = "500 11px Rajdhani, sans-serif";
        ctx.fillStyle = "#dfe6f0";
        ctx.fillText(c.en.toUpperCase(), X(c.x), Y(c.y) + 28);
      }
    }

    if (vehicle) {
      ctx.save();
      ctx.translate(X(vehicle.x), Y(vehicle.y));
      ctx.rotate(vehicle.angle);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#c1272d"; ctx.lineWidth = big ? 2 : 1;
      const size = big ? 10 : 6;
      ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size * 0.7, -size * 0.65); ctx.lineTo(-size * 0.7, size * 0.65); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (big) {
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.font = "600 13px Rajdhani, sans-serif"; ctx.fillStyle = "#f4c430";
      ctx.fillText("● VISITED   ● REMAINING   --- RAIL", 20, h - 22);
    }
  }

  toast(text, duration = 2600) {
    if (!this.el.toast) return;
    clearTimeout(this.toastTimer);
    this.el.toast.textContent = text;
    this.el.toast.classList.add("show");
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove("show"), duration);
  }

  objective(text, duration = 2800) {
    if (!this.el.objective) return;
    clearTimeout(this.objectiveTimer);
    this.el.objective.textContent = text;
    this.el.objective.classList.add("show");
    this.objectiveTimer = setTimeout(() => this.el.objective.classList.remove("show"), duration);
  }

  showError(message) {
    overlay(this.el.loading, true);
    const sub = this.el.loading.querySelector(".loading-sub");
    if (sub) sub.textContent = message;
    const spinner = this.el.loading.querySelector(".spinner");
    if (spinner) spinner.style.display = "none";
  }
}
