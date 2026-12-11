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

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (origin === FRONTEND_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", FRONTEND_ORIGIN);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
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
      version: "0.2.0",
      message: "Серверная часть запущена."
    });
  }

  if (req.method === "GET" && pathname === "/api/db/health") {
    if (!pool) {
      return sendJson(res, 503, {
        ok: false,
        database: "not_configured"
      });
    }

    try {
      await pool.query("SELECT 1");
      return sendJson(res, 200, {
        ok: true,
        database: "connected"
      });
    } catch {
      return sendJson(res, 503, {
        ok: false,
        database: "unavailable",
        message: "Не удалось подключиться к базе данных."
      });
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
