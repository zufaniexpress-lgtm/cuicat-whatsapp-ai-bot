# CUICAT WhatsApp AI Bot

A local-first WhatsApp AI assistant powered by **Baileys** (WhatsApp Web multi-device) and **Google Gemini AI**. Open the dashboard, scan the real QR code from your phone, and start receiving intelligent replies in **Kiswahili and English** with zero hosting subscriptions.

## Features

- **Real WhatsApp QR pairing (Baileys)** with persistent credentials saved in `auth_info_baileys/` — normal restarts reconnect automatically without rescanning.
- **Auto-reconnect & manual controls** — Connect, Reconnect, Disconnect (keeps session), Reset & New QR, and send a real test message to your own phone.
- **Google Gemini AI (`@google/genai`)** running strictly server-side:
  - Automatic **Kiswahili / English / mixed** language detection and response matching.
  - Multi-turn conversation memory persisted across restarts.
  - Multimodal support for **images, PDFs, text/CSV files, and voice notes** (up to 12 MB).
  - Live connection test button in the dashboard.
- **Premium light-theme real-time dashboard** streamed via WebSocket (`/ws`):
  - WhatsApp QR Connection screen
  - Live Conversations with manual reply composer & per-contact AI ON/OFF
  - Message History with search, filters, and CSV / JSON export
  - Bot Settings (model, language mode, personality, welcome message, contact allowlist/blocklist, group filter)
  - System Logs & live Server Diagnostics
- **Zero paid hosting required** — runs directly on your Windows 11 PC using `START.bat` and `STOP.bat`.

---

## Quick Start on Windows 11 (One Click)

1. Install **Node.js 22 LTS** from https://nodejs.org/ (once only).
2. Extract or clone this project folder (for example to `C:\cuicat-whatsapp-bot`).
3. Double-click **`START.bat`**.
   - Checks Node.js.
   - Creates `.env` automatically and asks you to paste your free **`GEMINI_API_KEY`** from https://aistudio.google.com/apikey.
   - Runs `npm install` automatically on first launch.
   - Starts the server and opens **`http://localhost:3000`** in your browser.
4. Scan the live QR code using **WhatsApp > Menu (or Settings) > Linked devices > Link a device**.
5. To stop the bot cleanly, double-click **`STOP.bat`**. Your WhatsApp session and message history stay safely preserved.

---

## Exact Windows PowerShell Commands

If you prefer running CUICAT from PowerShell:

```powershell
# 1. Navigate to the project folder
cd C:\path\to\cuicat-whatsapp-bot

# 2. Check Node.js version (Node 20+ or 22 LTS recommended)
node -v

# 3. Create your local .env file
Copy-Item .env.example .env
notepad .env   # Paste your GEMINI_API_KEY and save

# 4. Install dependencies
npm install

# 5. Start CUICAT (Express + WebSocket + Baileys + Dashboard)
npm run dev
```

Open **http://localhost:3000** in your browser and scan the QR code.

To verify the TypeScript check and production frontend build:

```powershell
npm run lint
npm run build
```

To run the production build locally:

```powershell
$env:NODE_ENV="production"
npm start
```

---

## Persistent Data & Backups

These two folders hold everything you need to keep:

- `auth_info_baileys/` — Your linked WhatsApp Web credentials. Back this up privately and never share or commit it.
- `data/` — Saved `settings.json`, `conversations.json`, `logs.json`, and `welcomed.json`.

Deleting `data/` clears chat history and resets settings. Using **Reset & new QR** in the dashboard clears `auth_info_baileys/` and immediately generates a fresh QR code.

---

## Honest Note About Free Hosting

WhatsApp Web via Baileys maintains a **continuous live WebSocket connection** and writes session keys to disk continuously. Because of that:

| Option | Cost | Keeps WhatsApp Session? | Notes |
| :--- | :--- | :--- | :--- |
| **Windows 11 PC (`START.bat`)** | Free | Yes (permanent disk) | Simplest option. Runs whenever your PC is on and connected to the internet. |
| **Spare Laptop / Raspberry Pi** | Free hosting | Yes (permanent disk) | Best 24/7 home setup with low power consumption. |
| **Oracle Cloud Always Free VM** | Free (requires card verification) | Yes (persistent VM) | Real 24/7 cloud VM, but requires Linux CLI setup. |
| **Free ephemeral PaaS (Render free, etc.)** | Free | **No** | Free web tiers sleep when idle and reset disk storage, breaking WhatsApp sessions. |

---

## Environment Variables

See `.env.example`:

- `GEMINI_API_KEY` — Server-side Google Gemini API key (never exposed to the browser).
- `PORT` — HTTP & WebSocket port (default `3000`).
- `APP_URL` — Base URL (default `http://localhost:3000`).

---

## Important Note on WhatsApp Terms

Baileys connects via the unofficial WhatsApp Web multi-device protocol. Avoid sending unsolicited bulk messages or spam so your account remains in good standing. Use Contact Restrictions and the Ignore Groups option when running on a personal number.
