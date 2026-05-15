# QR Manager v2

Influencer campaign tool with branded QR generation, Trello sync, and click tracking.

---

## What's in this repo

```
├── app/        → Electron desktop app (Windows + Mac)
├── server/     → Click tracking server (deploy to Railway)
└── .github/    → Auto-build workflow for installers
```

---

## PART 1 — Deploy the Tracking Server (Railway)

### Step 1: Create a free Railway account
Go to https://railway.app and sign up (free tier is enough).

### Step 2: Deploy the server
1. Push this repo to GitHub (free at github.com)
2. In Railway → New Project → Deploy from GitHub repo
3. Select your repo → set **Root Directory** to `server`
4. Railway auto-detects Node.js and deploys

### Step 3: Set environment variables in Railway
In your Railway project → Variables tab, add:
```
API_KEY = your-secret-key-here   ← make this something random, e.g. "mY5ecretK3y2024"
```

### Step 4: Note your server URL
Railway gives you a URL like `https://qr-tracker-production.up.railway.app`
You'll enter this in the desktop app's Settings.

---

## PART 2 — Get the Desktop App Installer (no command line needed)

### Step 1: Push this project to GitHub
1. Go to github.com → New repository → create one
2. Upload this folder (drag & drop works in GitHub's web UI)

### Step 2: GitHub Actions builds the installers automatically
After you push:
1. Go to your repo on GitHub
2. Click the **Actions** tab
3. Click the latest workflow run → wait ~5 minutes for it to finish
4. Click **Artifacts** at the bottom of the run
5. Download **QR-Manager-Windows-Setup** (.exe) or **QR-Manager-Mac-DMG** (.dmg)

### Step 3: Install and distribute
- **Windows**: run the downloaded `.exe` → installs like any normal app, creates a desktop shortcut
- **Mac**: open the `.dmg` → drag QR Manager to Applications

That's it. Distribute the installer files to your team — they just double-click and install.

---

## First-Time App Setup

1. Open QR Manager → click the ⚙ gear icon
2. Fill in **Trello** credentials:
   - API Key: https://trello.com/app-key
   - Token: click "Generate token →" inside Settings
3. Fill in **Tracking Server**:
   - Server URL: your Railway URL from Part 1
   - API Key: the `API_KEY` value you set in Railway
4. Click **Test All** to verify → **Save Settings**

---

## How Click Tracking Works

```
User scans QR code
      ↓
https://your-railway-server.com/saily/dosawan
      ↓  (click logged + redirect)
https://saily.com/dosawan
```

1. When generating a QR code with "Enable click tracking" checked:
   - The app creates a redirect link on your server
   - The QR code points to your server, not directly to the client URL
2. Every scan hits your server → click is logged (timestamp, device type, referrer)
3. View stats in the **Analytics** tab of the desktop app

---

## Analytics Tab

Shows for each creator link:
- Total clicks
- 7-day sparkline chart
- Last click timestamp
- Mobile vs Desktop breakdown

---

## Trello Matching Logic

| Field | Source | Example |
|---|---|---|
| Client | URL domain | `saily.com` → `saily` |
| Creator | Last URL path segment | `/dosawan` → `dosawan` |
| Board | Board name contains client | "Saily Campaign" ✓ |
| Card | Card name contains creator | "dosawan" ✓ |
