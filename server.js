const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_DOMAIN = (process.env.BASE_DOMAIN || "titan.tx.me").toLowerCase();
const SIMULATION_MODE = (process.env.SIMULATION_MODE || "true") === "true";
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 100);
const DATA_DIR = path.join(__dirname, "data");
const UPLOAD_DIR = path.join(__dirname, "uploads");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "titan-x.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS servers (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  edition TEXT NOT NULL,
  software TEXT NOT NULL,
  version TEXT NOT NULL,
  hostname TEXT NOT NULL UNIQUE,
  port INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'offline',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id TEXT NOT NULL,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(server_id) REFERENCES servers(id)
);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA_DIR }),
  secret: process.env.SESSION_SECRET || "dev-only-change-this-secret-before-deploying",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000 * 60 * 60 * 24 }
}));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

const serverTypes = {
  "java-paper": { edition: "Java", software: "Paper" },
  "java-purpur": { edition: "Java", software: "Purpur" },
  "java-vanilla": { edition: "Java", software: "Vanilla" },
  "bedrock": { edition: "Bedrock", software: "Bedrock Dedicated Server" },
  "crossplay": { edition: "Java + Bedrock", software: "Paper + Geyser/Floodgate" }
};
const versions = [
  "Latest", "1.21.11", "1.21.10", "1.21.8", "1.21.4", "1.20.6",
  "1.20.4", "1.20.1", "1.19.4", "1.18.2", "1.16.5", "1.12.2", "1.8.8"
];

function auth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Please login first." });
  next();
}
function cleanName(s) {
  return String(s || "").trim().replace(/[^a-zA-Z0-9 _-]/g, "").replace(/\s+/g, " ").slice(0, 32);
}
function slugify(s) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "server";
}
function ownedServer(req, res, next) {
  const server = db.prepare("SELECT * FROM servers WHERE id=? AND user_id=?").get(req.params.id, req.session.userId);
  if (!server) return res.status(404).json({ error: "Server not found." });
  req.server = server;
  next();
}
function serverStorage(serverId) {
  return db.prepare("SELECT COALESCE(SUM(size_bytes),0) AS used FROM uploads WHERE server_id=?").get(serverId).used;
}

app.get("/api/config", (req, res) => res.json({
  baseDomain: BASE_DOMAIN, simulationMode: SIMULATION_MODE,
  storageLimitBytes: 20 * 1024 * 1024 * 1024,
  maxUploadMB: MAX_UPLOAD_MB, versions, serverTypes
}));

app.post("/api/signup", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username))
    return res.status(400).json({ error: "Username must be 3-20 characters (letters, numbers, underscore)." });
  if (password.length < 10)
    return res.status(400).json({ error: "Use a password with at least 10 characters." });
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users(username,password_hash) VALUES(?,?)").run(username, hash);
    req.session.userId = Number(result.lastInsertRowid);
    req.session.username = username;
    res.json({ ok: true, username });
  } catch (e) {
    if (String(e.code).includes("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "That username is already taken." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }), async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT * FROM users WHERE username=?").get(username);
  if (!user || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ error: "Incorrect username or password." });
  req.session.userId = user.id;
  req.session.username = user.username;
  res.json({ ok: true, username: user.username });
});

app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", (req, res) => res.json(req.session.userId
  ? { loggedIn: true, username: req.session.username }
  : { loggedIn: false }));

app.get("/api/servers", auth, (req, res) => {
  const servers = db.prepare("SELECT * FROM servers WHERE user_id=? ORDER BY created_at DESC").all(req.session.userId)
    .map(s => ({ ...s, usedBytes: serverStorage(s.id), storageLimitBytes: 20 * 1024 ** 3 }));
  res.json(servers);
});

app.post("/api/servers", auth, (req, res) => {
  const name = cleanName(req.body.name);
  const type = serverTypes[req.body.type];
  const version = versions.includes(req.body.version) ? req.body.version : null;
  if (name.length < 3) return res.status(400).json({ error: "Server name must be at least 3 characters." });
  if (!type || !version) return res.status(400).json({ error: "Choose a valid server type and version." });
  const slug = slugify(name);
  const id = crypto.randomUUID();
  let hostname = `${slug}.${BASE_DOMAIN}`;
  if (db.prepare("SELECT 1 FROM servers WHERE hostname=?").get(hostname)) hostname = `${slug}-${id.slice(0,5)}.${BASE_DOMAIN}`;
  let port = 25000 + Math.floor(Math.random() * 30000);
  while (db.prepare("SELECT 1 FROM servers WHERE port=?").get(port)) port = 25000 + Math.floor(Math.random() * 30000);
  db.prepare(`INSERT INTO servers(id,user_id,name,slug,edition,software,version,hostname,port)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(id, req.session.userId, name, slug, type.edition, type.software, version, hostname, port);
  res.json(db.prepare("SELECT * FROM servers WHERE id=?").get(id));
});

app.get("/api/servers/:id", auth, ownedServer, (req, res) => {
  res.json({ ...req.server, usedBytes: serverStorage(req.server.id), storageLimitBytes: 20 * 1024 ** 3 });
});

app.post("/api/servers/:id/action", auth, ownedServer, (req, res) => {
  const action = req.body.action;
  if (!["start", "stop", "restart"].includes(action)) return res.status(400).json({ error: "Invalid action." });
  // Demo mode only changes panel state. Connect a secure provisioning provider before public launch.
  const status = action === "stop" ? "offline" : "online";
  db.prepare("UPDATE servers SET status=? WHERE id=?").run(status, req.server.id);
  res.json({ ok: true, status, message: SIMULATION_MODE
    ? `Demo mode: ${req.server.name} marked ${status}. No Minecraft process was started.`
    : "Provider adapter must be configured to execute this action." });
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).slice(0, 12))
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (![".jar", ".zip", ".mcpack", ".mcaddon", ".json", ".yml", ".yaml", ".properties", ".txt"].includes(ext))
      return cb(new Error("File type not allowed."));
    cb(null, true);
  }
});

app.get("/api/servers/:id/files", auth, ownedServer, (req, res) => {
  const rows = db.prepare("SELECT id,original_name,size_bytes,created_at FROM uploads WHERE server_id=? ORDER BY id DESC").all(req.server.id);
  res.json(rows);
});

app.post("/api/servers/:id/files", auth, ownedServer, (req, res) => {
  upload.single("file")(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: "Choose a file." });
    const used = serverStorage(req.server.id);
    if (used + req.file.size > 20 * 1024 ** 3) {
      fs.unlinkSync(req.file.path);
      return res.status(413).json({ error: "This server's 20 GB storage limit would be exceeded." });
    }
    db.prepare("INSERT INTO uploads(server_id,original_name,stored_name,size_bytes) VALUES(?,?,?,?)")
      .run(req.server.id, path.basename(req.file.originalname), req.file.filename, req.file.size);
    res.json({ ok: true, message: "File uploaded to the hosting panel's file area." });
  });
});

app.delete("/api/servers/:id/files/:fileId", auth, ownedServer, (req, res) => {
  const file = db.prepare("SELECT * FROM uploads WHERE id=? AND server_id=?").get(req.params.fileId, req.server.id);
  if (!file) return res.status(404).json({ error: "File not found." });
  const p = path.join(UPLOAD_DIR, path.basename(file.stored_name));
  if (fs.existsSync(p)) fs.unlinkSync(p);
  db.prepare("DELETE FROM uploads WHERE id=?").run(file.id);
  res.json({ ok: true });
});

app.delete("/api/servers/:id", auth, ownedServer, (req, res) => {
  const files = db.prepare("SELECT stored_name FROM uploads WHERE server_id=?").all(req.server.id);
  for (const f of files) {
    const p = path.join(UPLOAD_DIR, path.basename(f.stored_name));
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  db.prepare("DELETE FROM uploads WHERE server_id=?").run(req.server.id);
  db.prepare("DELETE FROM servers WHERE id=?").run(req.server.id);
  res.json({ ok: true });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Unexpected server error." });
});

app.listen(PORT, () => console.log(`TITAN X FREE HOSTING running at http://localhost:${PORT}`));
