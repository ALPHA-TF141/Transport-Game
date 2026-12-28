# தமிழ்நாடு டிரான்ஸ்போர்ட் · Tamil Nadu Transport

A Tamil Nadu-themed 2D driving game built with HTML5 Canvas and vanilla JavaScript ES modules. Choose a Tamil-registered goods truck, an TNSTC-style bus, or the Chennai–Kanyakumari express train and explore a stylised Tamil Nadu map.

## Run locally

No build step or package install is required.

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Open `http://localhost:8000` (or use the live preview provided by the workspace).

## Vehicles

- **லாரி · Goods Truck** — heavy road carrier with a slower, powerful feel.
- **பேருந்து · TNSTC Bus** — a quicker state-bus with Tamil destination details.
- **ரயில் · Express Train** — a seven-car train locked to the Chennai–Kanyakumari rail line.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W / ↑ | GAS |
| Brake / reverse | S / ↓ / Space | BRAKE |
| Steer | A D / ← → | ◀ ▶ |
| Horn | H | 🔊 |
| Full map | M | 🗺 button |
| Pause / resume | P / Esc | Ⅱ button |

## Objective

- **Truck and bus:** visit all 14 cities and finish at Kanyakumari.
- **Train:** follow the rail line through Chennai, Vellore, Salem, Erode, Madurai, Tirunelveli and Kanyakumari.
- Cities act as checkpoints and fuel stations. Collect glowing fuel and cargo/mail pickups for extra points.
- The full map shows visited cities, remaining stops and the rail route.

## Technology

- HTML5 Canvas rendering with a deterministic, generated environment.
- Responsive desktop and touch controls.
- WebAudio engine, horn and interface sounds; no audio downloads required.
- Tamil and English interface labels with Google Fonts fallbacks.

The map is a game world, not a navigation product. For a Play Store release, serve the game over HTTPS and wrap it with a native shell such as Capacitor, then complete the store's signing, privacy, icon and review requirements.
