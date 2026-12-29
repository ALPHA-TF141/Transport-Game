# தமிழ்நாடு டிரான்ஸ்போர்ட் · Tamil Nadu Transport

A Tamil Nadu-themed 3D driving game built with Three.js and vanilla JavaScript ES modules. Choose a Tamil-registered goods truck, an TNSTC-style bus, or the Chennai–Kanyakumari express train and explore a procedural Tamil Nadu world.

## Run locally

No build step or package install is required. Three.js, fonts, and all other runtime assets are bundled in this repository.

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Open `http://localhost:8000` (or use the live preview provided by the workspace). A WebGL-capable browser is required for the 3D world.

## Vehicles

- **லாரி · Goods Truck** — a detailed road carrier with a cargo container, cab, mirrors, lights, wheels, and Tamil Nadu livery.
- **பேருந்து · TNSTC Bus** — a state bus with passenger windows, doors, destination details, lights, and wheels.
- **ரயில் · Express Train** — a seven-car train with a distinct locomotive and passenger carriages, locked to the Chennai–Kanyakumari rail line.

The vehicle models are generated procedurally; no downloaded vehicle images or model files are needed.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W / ↑ | GAS |
| Brake / reverse | S / ↓ / Space | BRAKE |
| Steer | A D / ← → | ◀ ▶ |
| Horn | H | Horn button |
| Full map | M | Map button |
| Pause / resume | P / Esc | Pause button |

## Objective

- **Truck and bus:** visit all 14 cities and finish at Kanyakumari.
- **Train:** follow the rail line through Chennai, Vellore, Salem, Erode, Madurai, Tirunelveli and Kanyakumari.
- Cities act as checkpoints and fuel stations. Collect glowing fuel and cargo/mail pickups for extra points.
- The minimap and full map show visited cities, remaining stops, and the rail route.
- Pause, audio mute, touch controls, and the journey-complete flow are included.

## Rendering and offline assets

- Three.js `0.188.0` is bundled under `vendor/`; the game does not require a CDN.
- The world uses procedural terrain, roads, railways, water, fields, hills, buildings, landmarks, pickups, and vehicle geometry.
- Instancing and geometry merging keep the scene efficient. Hardware GPUs use full-detail scenery and PBR vehicle materials; software renderers automatically use a lighter quality mode.
- Noto Sans Tamil and Rajdhani WOFF2 files are bundled under `assets/fonts/` with their licenses, so Tamil text renders offline.
- HUD gauges, maps, and the legacy preview fallback use Canvas 2D. Menu vehicle previews use a shared Three.js renderer.
- Engine, horn, and interface sounds are generated with WebAudio; no audio downloads are required.

The map is a game world, not a navigation product. For a Play Store release, serve the game over HTTPS and wrap it with a native shell such as Capacitor, then complete the store's signing, privacy, icon and review requirements.
