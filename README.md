# TITAN X FREE HOSTING

A responsive, browser-based Minecraft hosting **control-panel MVP** with username/password accounts, per-user server records, five server profiles, version selection, generated host labels/ports, file uploads, and a 20 GB per-server quota.

## Important: what works, and what is still a demo

This project is a working web application, but it is **not yet a public Minecraft hosting provider**.

- Signup/login, session persistence, server creation, dashboard, generated labels/ports, file uploads, quota accounting, and delete actions work.
- Start/stop/restart currently update a simulated status only. They do **not** launch a Minecraft process.
- `name.titan.tx.me` is a display label until you own/configure that domain and wildcard DNS.
- A port is allocated as a panel value. It is not opened on a public server.
- Uploads are stored in a private upload folder; this MVP does not install uploaded mods/plugins into a running game server.
- The 20 GB value is a per-server quota enforced by the application, not reserved physical disk. Real capacity depends on the host machine.

Do not expose this prototype directly to the public internet as a production hosting service.

## Browser access (no app installation for visitors)

The website UI is responsive and designed to open in a normal browser on Android phones, iPhones, Windows PCs, and laptops. Visitors do not need to install a mobile app, desktop app, Java, or Node.js.

The website owner still needs to deploy the web backend to an always-on cloud/web host. The current project is not a hosted public URL until that deployment is completed. The local development setup below requires Node.js 20+ and npm on the machine running the backend; ordinary visitors do not need them.

## Run locally

1. Extract the ZIP.
2. Open a terminal in the extracted `titan-x-free-hosting` folder.
3. Install packages:

   ```bash
   npm install
   ```

4. Copy `.env.example` to `.env` and change `SESSION_SECRET` to a long random value.
5. Start:

   ```bash
   npm start
   ```

6. Open `http://localhost:3000`.

SQLite database and uploaded files are created in `data/` and `uploads/`.

## Server profiles

1. Java Paper
2. Java Purpur
3. Java Vanilla
4. Bedrock Dedicated Server
5. Java + Bedrock (Paper + Geyser/Floodgate profile)

Version list is a curated starter list. "Latest" is a label, not an automatically resolved server binary version.

## Before real hosting launch

A production implementation needs:

1. A dedicated Linux host / game nodes with measured CPU, RAM, disk, and network capacity.
2. A secure provisioning integration (for example, a separately managed Pterodactyl Panel + Wings deployment or another provider API).
3. A trusted server-image catalogue and version resolver.
4. Per-server containers/VM isolation, resource limits, network policy, and port allocation for both TCP and UDP where required.
5. Domain ownership, wildcard DNS, TLS, and actual port routing.
6. Malware scanning and safe archive extraction before installing uploaded files.
7. Backups, monitoring, abuse controls, quotas at filesystem level, and an administrator console.

Never pass user-supplied file paths or console commands directly to the host operating system. Keep the game nodes isolated from the web application.

## Configuration

- `PORT`: web port (default 3000)
- `SESSION_SECRET`: session signing secret (must be changed)
- `BASE_DOMAIN`: display domain (default `titan.tx.me`)
- `SIMULATION_MODE`: keep `true` until a real provider adapter is implemented
- `MAX_UPLOAD_MB`: maximum single upload size (default 100 MB)

## Security notes

- Passwords are hashed with bcrypt.
- Sessions are stored in SQLite and use HTTP-only, SameSite cookies.
- Login/signup endpoints are rate-limited.
- Uploads are restricted to an allowlist of file extensions and are stored under generated filenames.
- This is an MVP, not a security-audited multi-tenant hosting platform. Add HTTPS, CSRF protection, admin controls, filesystem isolation, monitoring, and provider-side quotas before production.
