# Radar — home trainer speed via camera

Local web app for Android phones (Pixel/Chrome): count **cassette revolutions** with the phone camera, convert to **speed** using wheel circumference + gearing, and save sessions offline.

100% local — data stays in the browser (`IndexedDB`). No cloud.

## Features

- Camera marker detection (ROI + threshold + auto-calibration)
- Cassette-based measurement (optional crank/cadence mode)
- Gear settings: chainring / cassette cog
- Live speed, RPM, distance, quality score
- Smoothing, training zones, goals, haptics/beeps
- Session history, weekly dashboard, sparklines
- Export **CSV / JSON / TCX / FIT**
- Windows launcher with **QR code** for phone access over LAN HTTPS

## Requirements

- PC with Node.js 18+ (NVM supported)
- Android phone + Chrome on the same Wi‑Fi
- Indoor trainer / bike
- Bright tape marker on a **cassette cog** (recommended)

## Quick start

```bash
npm install
npm run dev
```

Open the Network HTTPS URL shown by Vite (example: `https://192.168.x.x:5173`).

On the phone:

1. Accept the self-signed certificate warning (Advanced → Continue)
2. Allow camera access
3. Place the green ROI on the marker path
4. Run **Auto-calibrate 8s**, then start a session

> Camera requires HTTPS. Plain `http://192.168…` will not work.

### USB alternative

```bash
adb reverse tcp:5173 tcp:5173
```

Then open `https://localhost:5173` on the phone.

## Windows launcher (no terminal)

```bash
npm run launch
```

Or double-click:

- `Lancer-Radar.vbs` — start server + open launcher page (QR)
- `Arreter-Radar.vbs` — stop process on port 5173

Build a standalone `.exe`:

```bash
npm run build:exe
```

Output: `dist/RadarLauncher.exe`  
Keep the repo locally (`npm install` once). The exe discovers the project folder automatically and remembers it in `%USERPROFILE%\.radar-launcher\project-root.txt`.

## Measurement model

Default mode counts **cassette revolutions**:

- 1 cassette rev = 1 wheel rev
- `speed_kmh = cassette_rpm × (circumference_mm / 1000) × 60 / 1000`

Optional **crank** mode:

- `wheel_rpm = cadence × (chainring_teeth / cassette_teeth)`

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | HTTPS Vite server on LAN |
| `npm run build` | Typecheck + production build |
| `npm run launch` | Launcher page + QR + server |
| `npm run build:exe` | Package Windows exe launcher |

## Privacy

Sessions and settings stay on-device in IndexedDB. Exports are generated locally.

## License

MIT
