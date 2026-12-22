# Private Sheets

**Fast, privacy-first event check-in kiosk and attendee roster powered directly by your own Google Sheets.**

Private Sheets turns any Google Sheet into a live event check-in desk—with instant search, QR code scanning, printable badges, locked attendee self-check-in, real-time analytics, and multi-desk sync. No AI API keys required; all backend assistance runs locally in pure Python 3.

---

## Features

- **Live Google Sheets Sync** — Connect an existing attendee spreadsheet or create a new check-in roster. Reads guest rows and writes confirmed arrival timestamps directly back to your sheet via in-memory Google OAuth.
- **Persistent Local Sandbox** — Click **Try local sandbox** to rehearse check-in flows without connecting a Google account. Edits persist in `localStorage` across refreshes, with a one-click reset.
- **Keyboard-First Check-In** — Pinned search bar with instant filtering across thousands of guests, fast-lane toggle with Undo toast, and confirmation dialogs for mutating actions.
- **QR Code Scanning & Printable Badges** — Scan attendee QR badges with the device camera and print badges using **Standard sheet**, **Lanyard (3×4")**, or **Thermal (4×6")** presets.
- **Locked Self-Check-In Kiosk Mode** — Switch to a PIN-protected guest-facing kiosk with privacy-safe name lookup, camera QR scan, and auto-resetting welcome splash.
- **Inline Editing & CSV Import** — Edit guest details directly inside the attendee drawer, or import CSV/TSV rosters with quoted parsing, duplicate detection, and preview.
- **Analytics & Report Export** — Dedicated Analytics tab featuring cumulative arrival curves, 30-minute velocity bars, ticket-tier conversion breakdowns, org turnout, data-quality checks, and CSV report export.
- **Multi-Desk Sync & Activity Feed** — Real-time WebSocket room sync (`/ws`) broadcasts check-ins, edits, presence, and team activity logs across connected devices.
- **Audio Feedback & Offline Caching** — Synthesized Web Audio arrival chimes (with VIP/Speaker alerts and mute toggle) plus PWA offline roster caching.
- **Themes & Custom Accent** — Multiple built-in color palettes plus a custom accent color picker with automatic contrast-safe text.
- **Zero-API-Key Python Backend** — Built-in assistant (`backend/app.py`) uses Python 3 standard library only—no `pip` packages and no API keys required.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4, `lucide-react`, `qrcode`, `jsqr`, `vite-plugin-pwa`
- **Auth & Data:** Firebase Google Auth (client-side, in-memory OAuth token) + Google Sheets REST API
- **Server:** Node.js + Express + `ws` (`server.ts`) for static serving, `/ws` multi-device sync, and proxying `/api/ai/assist` to Python
- **Python Engine:** `backend/app.py` (Python 3 stdlib only, zero external dependencies, zero API keys)

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+
- Python 3.10+ (stdlib only, no `pip install` needed)

### Setup

```bash
git clone https://github.com/AKULAHEMANTH44/private-sheets.git
cd private-sheets
npm install
npm run dev
```

Open `http://localhost:3000`.

### Optional Standalone Python Server (No Node Runtime)

After building the frontend (`npm run build`), you can serve `dist/` and `/api/*` using Python alone (note: multi-device WebSocket `/ws` sync requires the Node server):

```bash
python3 backend/app.py
```

---

## Deployment on Render

Create a **Web Service** on Render connected to your GitHub repository:

- **Build Command:**
  ```bash
  npm install --include=dev && npm run build
  ```
- **Start Command (full features including `/ws` multi-device sync + Python assistant):**
  ```bash
  npm run start
  ```
- **Alternative Start Command (Python-only, serves `dist/` + `/api/*`, no `/ws` sync):**
  ```bash
  python3 backend/app.py
  ```

No API keys are required in your Render environment variables. Render sets `PORT` automatically.

---

## Firebase Authorized Domains Setup (Required for Google Sign-In)

When deploying to a new domain (such as `*.onrender.com` or a custom domain), Google sign-in will fail with `auth/unauthorized-domain` until you allowlist that hostname in Firebase:

1. Open your Firebase project's **Authentication → Settings → Authorized domains**.
2. Click **Add domain**.
3. Add your exact deployed hostname (for example, `private-sheets.onrender.com`—without `https://` or a trailing `/`).
4. Save and retry signing in.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start development server (`tsx server.ts`) on port `3000` |
| `npm run build` | Build frontend (`vite build`) and bundle server (`dist/server.js`) |
| `npm run start` | Start production server (`node dist/server.js`) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run clean` | Remove build artifacts (`dist/`) |

---

## API & Realtime Endpoints

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Server health check |
| `/api/ai/status` | `GET` | Local Python engine availability status |
| `/api/ai/assist` | `POST` | Zero-API-key arrival briefs & message drafts via `backend/app.py` |
| `/ws` | `WebSocket` | Multi-device roster sync, presence, and team activity relay (Node server only) |

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `/` or `Cmd/Ctrl + K` | Focus guest search bar |
| `↑` / `↓` | Move selection through results |
| `Enter` | Open attendee drawer / check-in confirmation |
| `B` | Print badge for selected guest |
| `D` | Toggle attendee drawer |
| `Q` | Open QR scanner |
| `Esc` | Close modal, drawer, or clear search |

---

## Project Structure

```text
├── backend/
│   ├── app.py                 # Zero-API-key Python 3 assistant & standalone HTTP server
│   └── requirements.txt       # Empty (stdlib only)
├── public/                    # Static assets & PWA icons
├── server.ts                  # Express server, /ws sync relay, Python bridge
├── vite.config.ts             # Vite + Tailwind v4 + PWA manifest config
├── index.html                 # App entry & metadata
├── firebase-applet-config.json # Client Firebase configuration
└── src/
    ├── App.tsx                # Main check-in console & state orchestration
    ├── index.css              # Tailwind v4 styles & badge print CSS
    ├── types.ts               # Shared TypeScript types
    ├── components/            # Kiosk, QR scanner, badges, analytics, CSV import, drawers
    ├── hooks/                 # Realtime WebSocket sync hook
    └── lib/                   # Auth, Sheets API, audio chimes, sandbox data, storage
```

---

## Privacy & Security Notes

- **OAuth tokens stay in memory only** — access tokens are never written to `localStorage` or `sessionStorage`.
- **No AI API keys** — backend summaries and drafts run locally inside `backend/app.py`.
- **Self-check-in privacy** — locked kiosk mode limits lookup results and hides guest emails and private notes.
- my live app url is : https://private-sheets.onrender.com
