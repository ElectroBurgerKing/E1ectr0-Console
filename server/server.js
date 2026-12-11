import http from "node:http";
import pg from "pg";

const { Pool } = pg;
const PORT = Number(process.env.PORT || 3000);
const FRONTEND_ORIGIN = "https://e1ectr0-console.layero.app";
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 7000,
      idleTimeoutMillis: 10000
    })
  : null;

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function validDeviceId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function getOrCreateStreamer(deviceId) {
  const clientKey = `local:${deviceId}`;
  const result = await pool.query(
    `INSERT INTO streamer_accounts (twitch_user_id, display_name)
     VALUES ($1, 'E1ectr0 Console device')
     ON CONFLICT (twitch_user_id)
     DO UPDATE SET updated_at = NOW()
     RETURNING id`,
    [clientKey]
  );
  return result.rows[0].id;
}

async function readSettings(deviceId) {
  const streamerId = await getOrCreateStreamer(deviceId);
  const result = await pool.query(
    `INSERT INTO streamer_settings (streamer_id)
     VALUES ($1)
     ON CONFLICT (streamer_id) DO NOTHING`,
    [streamerId]
  );
  const settings = await pool.query(
    "SELECT theme, sound_enabled FROM streamer_settings WHERE streamer_id = $1",
    [streamerId]
  );
  return settings.rows[0] || { theme: "neon", sound_enabled: true };
}

async function saveSettings(deviceId, theme, soundEnabled) {
  const streamerId = await getOrCreateStreamer(deviceId);
  await pool.query(
    `INSERT INTO streamer_settings (streamer_id, theme, sound_enabled)
     VALUES ($1, $2, $3)
     ON CONFLICT (streamer_id)
     DO UPDATE SET theme = EXCLUDED.theme,
                   sound_enabled = EXCLUDED.sound_enabled,
                   updated_at = NOW()`,
    [streamerId, theme, soundEnabled]
  );
  return { theme, soundEnabled };
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin === FRONTEND_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", FRONTEND_ORIGIN);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const pathname = new URL(req.url, "http://localhost").pathname;

  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "E1ectr0 Console API",
      version: "0.3.0",
      message: "Серверная часть запущена."
    });
  }

  if (req.method === "GET" && pathname === "/api/db/health") {
    if (!pool) return sendJson(res, 503, { ok: false, database: "not_configured" });
    try {
      await pool.query("SELECT 1");
      return sendJson(res, 200, { ok: true, database: "connected" });
    } catch {
      return sendJson(res, 503, { ok: false, database: "unavailable" });
    }
  }

  if (pathname === "/api/settings" && (req.method === "GET" || req.method === "PUT")) {
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });

    try {
      if (req.method === "GET") {
        const deviceId = new URL(req.url, "http://localhost").searchParams.get("deviceId");
        if (!validDeviceId(deviceId)) return sendJson(res, 400, { ok: false, error: "Invalid device ID" });
        const settings = await readSettings(deviceId);
        return sendJson(res, 200, {
          ok: true,
          theme: settings.theme === "minimal-dark" ? "minimal" : "neon",
          sound: settings.sound_enabled
        });
      }

      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4096) return sendJson(res, 413, { ok: false, error: "Payload too large" });
      }
      const body = JSON.parse(raw || "{}");
      if (!validDeviceId(body.deviceId) ||
          !["neon", "minimal"].includes(body.theme) ||
          typeof body.sound !== "boolean") {
        return sendJson(res, 400, { ok: false, error: "Invalid settings" });
      }
      await saveSettings(body.deviceId, body.theme === "minimal" ? "minimal-dark" : "neon", body.sound);
      return sendJson(res, 200, { ok: true, saved: true });
    } catch {
      return sendJson(res, 500, { ok: false, error: "Settings operation failed" });
    }
  }

  return sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`E1ectr0 Console API listening on 0.0.0.0:${PORT}`);
});

async function shutdown() {
  server.close();
  if (pool) await pool.end().catch(() => {});
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
