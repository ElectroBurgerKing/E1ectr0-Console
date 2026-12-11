import http from "node:http";

const PORT = Number(process.env.PORT || 3000);
const FRONTEND_ORIGIN = "https://e1ectr0-console.layero.app";

const server = http.createServer((req, res) => {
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

  if (req.method === "GET" && req.url === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({
      ok: true,
      service: "E1ectr0 Console API",
      version: "0.1.0",
      message: "Серверная часть запущена. Авторизация Twitch ещё не подключена."
    }));
  }

  res.writeHead(404, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify({ ok: false, error: "Not found" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`E1ectr0 Console API listening on 0.0.0.0:${PORT}`);
});
