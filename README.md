# LocalSrv Status

Portable, auto-adapting Linux server telemetry and public service status web app built with **Node.js (JavaScript ESM)**, **Fastify**, built-in **`node:sqlite`**, and **React + Tailwind CSS**.

Designed for single-host portability: run it on **AWS EC2, GCP, Azure**, or clone/merge directly to your **local Linux server** when VPS credits expire — environment detection, runtime collectors, and SQLite uptime history adapt automatically.

## Key Features

- **Auto-Adapting Environment Detection**: Identifies AWS EC2, GCP Compute Engine, Microsoft Azure, Container, WSL, or Local Linux automatically and logs host migration events.
- **Public-Safe by Default (Read-Only)**: Zero unauthenticated mutation endpoints. Masks IP addresses, raw hostnames, internal mount paths, process args, and probe credentials by default.
- **Full Service & Runtime Coverage**:
  - `HTTP/HTTPS` probes (latency, status code, keyword check, TLS certificate expiry countdown)
  - `TCP` socket probes (databases, caches, custom ports)
  - `DNS` resolution probes
  - `systemd` allowlisted units (automatically skips units not installed on the current host)
  - `Docker` containers (denylist/allowlist + `localsrv.public=true` label support + CPU/RAM)
  - `PM2` Node.js processes (cluster aggregation + CPU/RAM/restarts)
- **Live SSE Telemetry**: Real-time CPU, Memory, Swap, Load Average, Storage Volumes, and Network RX/TX streaming with pause/resume and tab-visibility throttling.
- **Optional Outbound Alerts (Should-Have)**: Configure `ALERT_WEBHOOK_URL` (`generic` / `discord`) in `.env` for state-transition notifications with cooldown protection.

## Quick Start

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3080` in your browser.

## Migrating Between VPS (EC2/GCP/Azure) and Local Server

1. Copy or customize `config/monitors.example.json` to `config/monitors.json` (uses `${PORT:-3080}`-style env interpolation).
2. Copy `.env.example` to `.env` if you want custom branding, port, or webhook alerts.
3. Clone/pull the repo on the new host (optionally bringing `data/status.db` to preserve historical uptime).
4. Run `npm install && npm run build && npm start` — the app automatically records the environment transition in the Host Portability Log and enables only the collectors present on the new host.
