import http from "node:http";
import pg from "pg";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Wispbyte stores server variables in .env but does not export them to Node automatically.
for (const envPath of [resolve(process.cwd(), ".env"), "/home/container/.env"]) {
  try {
    const rawEnv = readFileSync(envPath, "utf8");
    for (const line of rawEnv.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match || (process.env[match[1]] && process.env[match[1]].trim())) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  } catch (error) {
    if (error?.code !== "ENOENT") console.error("Could not read server .env file:", error?.code || "read_error");
  }
}


const { Pool } = pg;
const PORT = 16207;
const FRONTEND_ORIGINS = new Set([
  "https://e1ectr0-console.layero.app",
  "https://electroburgerking.github.io"
]);
const SESSION_COOKIE = "e1ectr0_twitch_session";
const STATE_COOKIE = "e1ectr0_twitch_state";
const DA_STATE_COOKIE = "e1ectr0_da_state";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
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

function redirect(res, url, cookies = []) {
  res.writeHead(302, {
    Location: url,
    "Cache-Control": "no-store",
    "Set-Cookie": cookies
  });
  res.end();
}

function parseCookies(req) {
  const result = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && timingSafeEqual(left, right);
}

function sign(value) {
  const secret = process.env.TWITCH_OAUTH_STATE_SECRET;
  if (!secret) throw new Error("OAuth signing secret is not configured");
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function makeSessionCookie(user) {
  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    twitchUserId: user.twitchUserId,
    login: user.login,
    displayName: user.displayName,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE
  })).toString("base64url");
  const value = payload + "." + sign(payload);
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=None; Path=/api/twitch; Max-Age=${SESSION_MAX_AGE}`;
}

function readSession(req) {
  try {
    const value = parseCookies(req)[SESSION_COOKIE];
    if (!value) return null;
    const [payload, signature] = value.split(".");
    if (!payload || !signature || !safeEqual(signature, sign(payload))) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.sub || !data.twitchUserId || !data.exp || data.exp < Date.now() / 1000) return null;
    return data;
  } catch {
    return null;
  }
}

function encryptToken(token) {
  const key = Buffer.from(process.env.TWITCH_TOKEN_ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new Error("Token encryption key is not configured correctly");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64")
  };
}

function decryptToken(row, prefix) {
  const key = Buffer.from(process.env.TWITCH_TOKEN_ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new Error("Token encryption key is not configured correctly");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(row[prefix + "_iv"], "base64")
  );
  decipher.setAuthTag(Buffer.from(row[prefix + "_tag"], "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(row[prefix + "_ciphertext"], "base64")),
    decipher.final()
  ]).toString("utf8");
}

const chatConnections = new Map();
const chatMessages = new Map();
const chatMessagesLoaded = new Set();
let twitchChatTablePromise = null;

async function ensureTwitchChatTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!twitchChatTablePromise) {
    twitchChatTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS twitch_chat_messages (
        streamer_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'message',
        name TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#a78bfa',
        message TEXT NOT NULL DEFAULT '',
        event_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (streamer_id, message_id)
      )
    `).then(() => pool.query(`
      CREATE INDEX IF NOT EXISTS twitch_chat_messages_streamer_time_idx
      ON twitch_chat_messages (streamer_id, event_time DESC)
    `)).catch(error => { twitchChatTablePromise = null; throw error; });
  }
  return twitchChatTablePromise;
}

async function persistTwitchChatMessage(streamerId, item) {
  if (!pool || !item?.id) return;
  await ensureTwitchChatTable();
  await pool.query(`
    INSERT INTO twitch_chat_messages (streamer_id, message_id, kind, name, color, message, event_time, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
    ON CONFLICT (streamer_id, message_id) DO UPDATE SET
      kind=EXCLUDED.kind, name=EXCLUDED.name, color=EXCLUDED.color,
      message=EXCLUDED.message, event_time=EXCLUDED.event_time, updated_at=NOW()
  `, [String(streamerId), String(item.id), item.kind || "message", item.name || "", item.color || "#a78bfa", item.message || "", item.time || new Date().toISOString()]);
}

const donationConnections = new Map();

let partnerApplicationsTablePromise = null;
async function ensurePartnerApplicationsTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!partnerApplicationsTablePromise) {
    partnerApplicationsTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS partner_applications (
        id BIGSERIAL PRIMARY KEY,
        applicant_name VARCHAR(100) NOT NULL,
        email VARCHAR(254) NOT NULL,
        channel_url VARCHAR(500) NOT NULL,
        platform VARCHAR(40) NOT NULL,
        audience_size INTEGER NOT NULL DEFAULT 0,
        message TEXT NOT NULL DEFAULT '',
        status VARCHAR(20) NOT NULL DEFAULT 'new'
          CHECK (status IN ('new', 'approved', 'rejected')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).then(() => pool.query(`
      CREATE INDEX IF NOT EXISTS partner_applications_created_at_idx
      ON partner_applications (created_at DESC)
    `)).catch(error => { partnerApplicationsTablePromise = null; throw error; });
  }
  return partnerApplicationsTablePromise;
}
const donationEvents = new Map();
const donationRestSyncAt = new Map();
let donationEventsTablePromise = null;

async function ensureDonationEventsTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!donationEventsTablePromise) {
    donationEventsTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS donationalerts_events (
        streamer_id TEXT NOT NULL,
        donation_id TEXT NOT NULL,
        donor_name TEXT NOT NULL,
        message TEXT NOT NULL DEFAULT '',
        amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'RUB',
        event_time TEXT,
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (streamer_id, donation_id)
      )
    `).catch(error => {
      donationEventsTablePromise = null;
      throw error;
    });
  }
  return donationEventsTablePromise;
}

let streamAnalyticsTablePromise = null;
const streamAnalyticsLastSampleAt = new Map();

async function ensureStreamAnalyticsTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!streamAnalyticsTablePromise) {
    streamAnalyticsTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS twitch_viewer_samples (
        id BIGSERIAL PRIMARY KEY,
        streamer_id TEXT NOT NULL,
        stream_started_at TIMESTAMPTZ,
        sampled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        viewer_count INTEGER NOT NULL DEFAULT 0,
        stream_title TEXT NOT NULL DEFAULT '',
        game_name TEXT NOT NULL DEFAULT ''
      )
    `).then(() => pool.query(`
      CREATE INDEX IF NOT EXISTS twitch_viewer_samples_streamer_time_idx
      ON twitch_viewer_samples (streamer_id, sampled_at DESC)
    `)).catch(error => {
      streamAnalyticsTablePromise = null;
      throw error;
    });
  }
  return streamAnalyticsTablePromise;
}

async function recordViewerSample(streamerId, stream) {
  if (!pool || !stream?.isLive) return;
  const key = String(streamerId);
  const last = streamAnalyticsLastSampleAt.get(key) || 0;
  if (Date.now() - last < 60_000) return;
  streamAnalyticsLastSampleAt.set(key, Date.now());
  try {
    await ensureStreamAnalyticsTable();
    await pool.query(`
      INSERT INTO twitch_viewer_samples
        (streamer_id, stream_started_at, viewer_count, stream_title, game_name)
      VALUES ($1,$2,$3,$4,$5)
    `, [key, stream.startedAt, Math.max(0, Math.floor(Number(stream.viewerCount) || 0)),
      String(stream.title || "").slice(0, 500), String(stream.gameName || "").slice(0, 160)]);
  } catch (error) {
    streamAnalyticsLastSampleAt.delete(key);
    console.error("Could not save Twitch viewer sample:", String(error?.message || error));
  }
}

async function rememberDonation(streamerId, raw) {
  const donation = raw?.data && typeof raw.data === "object" ? raw.data : raw;
  if (!donation || donation.id == null) return;
  const key = String(streamerId);
  const item = {
    id: String(donation.id),
    name: String(donation.username || donation.name || "Анонимный зритель").slice(0, 100),
    message: String(donation.message || "").slice(0, 1000),
    amount: Number(donation.amount || 0),
    currency: String(donation.currency || "RUB").slice(0, 8),
    time: String(donation.created_at || new Date().toISOString())
  };
  try {
    await ensureDonationEventsTable();
    const saved = await pool.query(`
      INSERT INTO donationalerts_events
        (streamer_id, donation_id, donor_name, message, amount, currency, event_time)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (streamer_id, donation_id) DO NOTHING
      RETURNING donation_id
    `, [key, item.id, item.name, item.message, item.amount, item.currency, item.time]);
    if (!saved.rowCount) return;
  } catch (error) {
    console.error("Could not persist DonationAlerts event:", String(error?.message || error));
  }
  const list = donationEvents.get(key) || [];
  if (!list.some(entry => String(entry.id) === item.id)) {
    list.unshift(item);
    donationEvents.set(key, list.slice(0, 50));
  }
}

async function getDonationAlertsAccessToken(streamerId) {
  if (!pool) throw new Error("Database unavailable");
  const result = await pool.query(
    `SELECT access_token_ciphertext, access_token_iv, access_token_tag,
            refresh_token_ciphertext, refresh_token_iv, refresh_token_tag,
            token_expires_at
     FROM donationalerts_credentials
     WHERE streamer_id = $1`,
    [String(streamerId)]
  );
  const row = result.rows[0];
  if (!row) return null;

  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (expiresAt > Date.now() + 60_000) {
    return decryptToken(row, "access_token");
  }

  const clientId = process.env.DONATIONALERTS_CLIENT_ID;
  const clientSecret = process.env.DONATIONALERTS_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("DonationAlerts OAuth credentials are not configured");
  }

  const refreshToken = decryptToken(row, "refresh_token");
  const response = await fetch("https://www.donationalerts.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret
    }),
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    console.error("DonationAlerts token refresh failed:", response.status, details.slice(0, 300));
    throw new Error("DonationAlerts token refresh failed (" + response.status + ")");
  }

  const tokens = await response.json();
  if (!tokens.access_token) throw new Error("DonationAlerts refresh response did not contain an access token");
  const access = encryptToken(tokens.access_token);
  const refresh = encryptToken(tokens.refresh_token || refreshToken);
  const expiresIn = Number(tokens.expires_in || 0);
  await pool.query(
    `UPDATE donationalerts_credentials
     SET access_token_ciphertext=$2, access_token_iv=$3, access_token_tag=$4,
         refresh_token_ciphertext=$5, refresh_token_iv=$6, refresh_token_tag=$7,
         token_expires_at=$8, updated_at=NOW()
     WHERE streamer_id=$1`,
    [
      String(streamerId),
      access.ciphertext, access.iv, access.tag,
      refresh.ciphertext, refresh.iv, refresh.tag,
      new Date(Date.now() + Math.max(expiresIn, 60) * 1000)
    ]
  );
  return tokens.access_token;
}

async function syncDonationAlertsRest(streamerId) {
  const key = String(streamerId);
  const lastSync = donationRestSyncAt.get(key) || 0;
  if (Date.now() - lastSync < 10000) return;
  donationRestSyncAt.set(key, Date.now());

  try {
    const accessToken = await getDonationAlertsAccessToken(key);
    if (!accessToken) throw new Error("DonationAlerts credentials not found");
    const response = await fetch("https://www.donationalerts.com/api/v1/alerts/donations?page=1", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      const details = await response.text().catch(() => "");
      throw new Error("DonationAlerts donations request failed (" + response.status + "): " + details.slice(0, 180));
    }
    const payload = await response.json();
    const items = Array.isArray(payload.data) ? payload.data : [];
    for (const donation of items.slice().reverse()) {
      await rememberDonation(key, donation);
    }
  } catch (error) {
    donationRestSyncAt.delete(key);
    console.error("DonationAlerts REST sync failed:", String(error?.message || error).slice(0, 300));
  }
}

async function startDonationAlertsConnection(streamerId) {
  const key = String(streamerId);
  const existing = donationConnections.get(key);
  if (existing?.connecting || (existing?.connected && existing.ws?.readyState === WebSocket.OPEN)) return existing;
  if (existing?.retryAfter && existing.retryAfter > Date.now()) return existing;

  const state = { ws: null, connected: false, connecting: true, phase: "starting", error: null, retryAfter: 0 };
  donationConnections.set(key, state);

  try {
    await ensureDonationEventsTable();
    const accessToken = await getDonationAlertsAccessToken(key);
    if (!accessToken) throw new Error("DonationAlerts credentials not found");
    const profileResponse = await fetch("https://www.donationalerts.com/api/v1/user/oauth", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12000)
    });
    if (!profileResponse.ok) throw new Error("DonationAlerts profile request failed (" + profileResponse.status + ")");
    const profile = (await profileResponse.json()).data;
    if (!profile?.id || !profile?.socket_connection_token) throw new Error("DonationAlerts did not return its connection token");

    const ws = new WebSocket("wss://centrifugo.donationalerts.com/connection/websocket");
    state.ws = ws;
    state.phase = "websocket_connecting";

    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(new Error("DonationAlerts WebSocket handshake timed out")), 15000);
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        error ? reject(error) : resolve();
      };
      ws.addEventListener("open", () => {
        state.phase = "authorizing";
        ws.send(JSON.stringify({ params: { token: profile.socket_connection_token }, id: 1 }));
      });
      ws.addEventListener("message", async event => {
        let packet;
        try { packet = JSON.parse(String(event.data)); } catch { return; }
        if (packet.id === 1) {
          if (packet.error || !packet.result?.client) {
            finish(new Error("DonationAlerts WebSocket authorization failed"));
            return;
          }
          try {
            const channel = `$alerts:donation_${profile.id}`;
            const subscribeResponse = await fetch("https://www.donationalerts.com/api/v1/centrifuge/subscribe", {
              method: "POST",
              headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
              body: JSON.stringify({ channels: [channel], client: packet.result.client }),
              signal: AbortSignal.timeout(12000)
            });
            if (!subscribeResponse.ok) throw new Error("DonationAlerts channel authorization failed (" + subscribeResponse.status + ")");
            const subscription = await subscribeResponse.json();
            const channelInfo = subscription.channels?.find(item => item.channel === channel) || subscription.channels?.[0];
            if (!channelInfo?.channel || !channelInfo?.token) throw new Error("DonationAlerts did not return a channel token");
            state.phase = "subscribing";
            ws.send(JSON.stringify({ params: { channel: channelInfo.channel, token: channelInfo.token }, method: 1, id: 2 }));
          } catch (error) {
            finish(error);
          }
          return;
        }
        if (packet.id === 2) {
          if (packet.error) {
            finish(new Error("DonationAlerts channel subscription was rejected"));
            return;
          }
          state.connected = true;
          state.connecting = false;
          state.phase = "connected";
          state.error = null;
          finish();
          return;
        }
        if (packet.push?.pub?.data) {
          const publication = packet.push.pub.data;
          if (!publication.reason || publication.reason === "new") {
            rememberDonation(key, publication.data || publication);
          }
        } else if (packet.push?.pub) {
          const publication = packet.push.pub;
          if (!publication.data?.reason || publication.data.reason === "new") {
            rememberDonation(key, publication.data?.data || publication.data || publication);
          }
        } else if (packet.ping || Object.keys(packet).length === 0) {
          try { if (ws.readyState === WebSocket.OPEN) ws.send("{}"); } catch {}
        }
      });
      ws.addEventListener("error", () => finish(new Error("DonationAlerts WebSocket connection error")));
      ws.addEventListener("close", () => {
        state.connected = false;
        state.connecting = false;
        if (!state.error) state.phase = "disconnected";
        state.retryAfter = Date.now() + 15000;
      });
    });
    return state;
  } catch (error) {
    state.connected = false;
    state.connecting = false;
    state.phase = "error";
    state.error = String(error?.message || error).slice(0, 220);
    state.retryAfter = Date.now() + 15000;
    try { state.ws?.close(); } catch {}
    console.error("DonationAlerts connection error:", state.error);
    return state;
  }
}

const twitchTokenValidationCache = new Map();
const twitchTokenRefreshLocks = new Map();

async function getTwitchAccessTokenUnlocked(streamerId) {
  const result = await pool.query(
    'SELECT access_token_ciphertext, access_token_iv, access_token_tag, refresh_token_ciphertext, refresh_token_iv, refresh_token_tag FROM streamer_credentials WHERE streamer_id = $1',
    [String(streamerId)]
  );
  const row = result.rows[0];
  if (!row) throw new Error('Не найдены сохранённые данные Twitch.');
  let accessToken = decryptToken(row, 'access_token');
  const cached = twitchTokenValidationCache.get(String(streamerId));
  if (cached && cached.until > Date.now()) return accessToken;
  const validate = token => fetch('https://id.twitch.tv/oauth2/validate', {
    headers: { Authorization: 'OAuth ' + token },
    signal: AbortSignal.timeout(10000)
  });
  const validation = await validate(accessToken);
  if (validation.ok) {
    twitchTokenValidationCache.set(String(streamerId), { until: Date.now() + 45000 });
    return accessToken;
  }
  if (validation.status !== 401) throw new Error('Не удалось проверить Twitch OAuth (' + validation.status + ').');
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('Не настроены Twitch OAuth credentials.');
  const refreshToken = decryptToken(row, 'refresh_token');
  const refreshResponse = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(12000)
  });
  if (!refreshResponse.ok) {
    const details = await refreshResponse.text().catch(() => '');
    console.error('Twitch token refresh failed:', refreshResponse.status, details.slice(0, 250));
    throw new Error('Twitch не смог обновить OAuth-токен (' + refreshResponse.status + '). Требуется повторная авторизация.');
  }
  const tokens = await refreshResponse.json();
  if (!tokens.access_token || !tokens.refresh_token) throw new Error('Twitch вернул неполный набор токенов. Переподключи аккаунт.');
  const access = encryptToken(tokens.access_token);
  const refresh = encryptToken(tokens.refresh_token);
  await pool.query(
    'UPDATE streamer_credentials SET access_token_ciphertext=$2, access_token_iv=$3, access_token_tag=$4, refresh_token_ciphertext=$5, refresh_token_iv=$6, refresh_token_tag=$7, token_expires_at=$8, scopes=$9::jsonb, updated_at=NOW() WHERE streamer_id=$1',
    [String(streamerId), access.ciphertext, access.iv, access.tag, refresh.ciphertext, refresh.iv, refresh.tag, new Date(Date.now() + Number(tokens.expires_in || 0) * 1000), JSON.stringify(tokens.scope || [])]
  );
  twitchTokenValidationCache.set(String(streamerId), { until: Date.now() + 45000 });
  return tokens.access_token;
}

async function getTwitchAccessToken(streamerId) {
  const key = String(streamerId);
  const pending = twitchTokenRefreshLocks.get(key);
  if (pending) return pending;
  const task = getTwitchAccessTokenUnlocked(key).finally(() => {
    if (twitchTokenRefreshLocks.get(key) === task) twitchTokenRefreshLocks.delete(key);
  });
  twitchTokenRefreshLocks.set(key, task);
  return task;
}

async function startChatConnection(streamerId, twitchUserId) {
  const existing = chatConnections.get(streamerId);
  if (existing) {
    const socketOpen = existing.ws?.readyState === WebSocket.OPEN;
    if (existing.connecting || (existing.connected && existing.subscribed && socketOpen)) return;
    if (existing.retryAfter && Date.now() < existing.retryAfter) return;
    try { existing.ws?.close(); } catch {}
    chatConnections.delete(streamerId);
  }

  const state = { ws: null, connected: false, connecting: true, subscribed: false, phase: "loading_token", error: null, retryAfter: 0 };
  chatConnections.set(streamerId, state);

  try {
    const result = await pool.query(
      `SELECT scopes FROM streamer_credentials WHERE streamer_id = $1`,
      [streamerId]
    );
    const row = result.rows[0];
    if (!row) {
      state.connecting = false;
      state.phase = "missing_credentials";
      state.error = "Не найдены сохранённые данные Twitch. Переподключи аккаунт.";
      return;
    }

    const scopes = Array.isArray(row.scopes) ? row.scopes : [];
    if (!scopes.includes("user:read:chat")) {
      state.connecting = false;
      state.phase = "missing_scope";
      state.error = "Twitch не выдал разрешение user:read:chat. Переподключи аккаунт и подтверди доступ к чтению чата.";
      return;
    }

    const accessToken = await getTwitchAccessToken(streamerId);
    const ws = new WebSocket("wss://eventsub.wss.twitch.tv/ws");
    state.ws = ws;
    state.phase = "websocket_connecting";

    const welcomeTimer = setTimeout(() => {
      if (!state.connected && !state.error) {
        state.connecting = false;
        state.phase = "welcome_timeout";
        state.error = "Twitch не подтвердил WebSocket-подключение за 15 секунд.";
        try { ws.close(); } catch {}
      }
    }, 15000);

    ws.addEventListener("open", () => {
      state.phase = "websocket_open";
      console.log("Twitch EventSub WebSocket opened");
    });

    ws.addEventListener("message", async (message) => {
      let packet;
      try { packet = JSON.parse(String(message.data)); } catch { return; }
      const type = packet.metadata?.message_type;

      if (type === "session_welcome") {
        clearTimeout(welcomeTimer);
        state.connecting = false;
        state.connected = true;
        state.phase = "subscribing";
        const sessionId = packet.payload?.session?.id;
        if (!sessionId) {
          state.phase = "invalid_welcome";
          state.error = "Twitch прислал подтверждение без идентификатора сессии.";
          return;
        }

        const subscriptionTimer = setTimeout(() => {
          if (!state.subscribed && !state.error) {
            state.phase = "subscription_timeout";
            state.error = "Twitch не подтвердил подписку на сообщения чата за 15 секунд.";
          }
        }, 15000);

        try {
          const response = await fetch("https://api.twitch.tv/helix/eventsub/subscriptions", {
            method: "POST",
            headers: {
              "Client-ID": process.env.TWITCH_CLIENT_ID,
              "Authorization": `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              type: "channel.chat.message",
              version: "1",
              condition: { broadcaster_user_id: twitchUserId, user_id: twitchUserId },
              transport: { method: "websocket", session_id: sessionId }
            }),
            signal: AbortSignal.timeout(12000)
          });
          if (!response.ok) {
            clearTimeout(subscriptionTimer);
            const detail = await response.text();
            state.phase = "subscription_error";
            state.error = `Twitch отклонил подписку (${response.status}): ${detail.slice(0, 300)}`;
            state.retryAfter = Date.now() + 15000;
            console.error(state.error);
          } else {
            clearTimeout(subscriptionTimer);
            state.subscribed = true;
            state.phase = "connected";
            state.error = null;
            console.log("Twitch chat EventSub subscription enabled");
            if (scopes.includes("moderator:read:chat_messages")) {
              for (const eventType of ["channel.chat.message_delete", "channel.chat.clear", "channel.chat.clear_user_messages"]) {
                const modResponse = await fetch("https://api.twitch.tv/helix/eventsub/subscriptions", {
                  method: "POST",
                  headers: { "Client-ID": process.env.TWITCH_CLIENT_ID, "Authorization": `Bearer ${accessToken}`, "Content-Type": "application/json" },
                  body: JSON.stringify({ type: eventType, version: "1", condition: { broadcaster_user_id: twitchUserId, moderator_user_id: twitchUserId }, transport: { method: "websocket", session_id: sessionId } }),
                  signal: AbortSignal.timeout(12000)
                });
                if (!modResponse.ok) console.error("Twitch moderation subscription failed:", eventType, modResponse.status, (await modResponse.text()).slice(0,180));
              }
            }
          }
        } catch (error) {
          clearTimeout(subscriptionTimer);
          state.phase = "subscription_error";
          state.error = "Не удалось отправить запрос подписки Twitch: " + String(error?.message || error).slice(0, 180);
          state.retryAfter = Date.now() + 15000;
          console.error(state.error);
        }
      } else if (type === "notification" &&
                 ["channel.chat.message", "channel.chat.message_delete", "channel.chat.clear", "channel.chat.clear_user_messages"].includes(packet.payload?.subscription?.type)) {
        const event = packet.payload.event || {};
        const list = chatMessages.get(streamerId) || [];
        const eventType = packet.payload.subscription.type;
        if (eventType === "channel.chat.message") {
          list.unshift({
            id: event.message_id || `${Date.now()}-${Math.random()}`,
            kind: "message",
            name: event.chatter_user_name || event.chatter_user_login || "Twitch viewer",
            color: event.color || "#a78bfa",
            message: event.message?.text || "",
            time: new Date().toISOString()
          });
        } else if (eventType === "channel.chat.message_delete") {
          const target = list.find(item => item.id === event.message_id);
          if (target) { target.kind = "deleted"; target.deletedAt = new Date().toISOString(); }
          else list.unshift({ id: `deleted-${event.message_id || Date.now()}`, kind: "deleted", name: event.user_name || "Модерация", message: "Сообщение удалено модератором", time: new Date().toISOString() });
        } else if (eventType === "channel.chat.clear_user_messages") {
          for (const item of list) if (item.name === event.target_user_name && item.kind === "message") item.kind = "deleted";
          list.unshift({ id: `clear-user-${Date.now()}`, kind: "moderation", name: "Модерация", message: `Очищены сообщения пользователя ${event.target_user_name || "зрителя"}`, time: new Date().toISOString() });
        } else {
          for (const item of list) if (item.kind === "message") item.kind = "deleted";
          list.unshift({ id: `clear-all-${Date.now()}`, kind: "moderation", name: "Модерация", message: "История чата очищена", time: new Date().toISOString() });
        }
        chatMessages.set(streamerId, list.slice(0, 150));
        chatMessagesLoaded.add(String(streamerId));
        try {
          if (eventType === "channel.chat.message") await persistTwitchChatMessage(streamerId, list[0]);
          else if (eventType === "channel.chat.message_delete") {
            const target = list.find(item => item.id === event.message_id);
            if (target) await persistTwitchChatMessage(streamerId, target);
          } else if (eventType === "channel.chat.clear_user_messages") {
            await ensureTwitchChatTable();
            await pool.query("UPDATE twitch_chat_messages SET kind='deleted', updated_at=NOW() WHERE streamer_id=$1 AND name=$2 AND kind='message'", [String(streamerId), String(event.target_user_name || "")]);
          } else {
            await ensureTwitchChatTable();
            await pool.query("UPDATE twitch_chat_messages SET kind='deleted', updated_at=NOW() WHERE streamer_id=$1 AND kind='message'", [String(streamerId)]);
          }
          if (eventType === "channel.chat.message_delete" && !list.some(item => item.id === event.message_id)) {
            const moderation = list[0];
            if (moderation) await persistTwitchChatMessage(streamerId, moderation);
          }
          if (eventType === "channel.chat.clear_user_messages" || eventType === "channel.chat.clear") {
            const moderation = list[0];
            if (moderation) await persistTwitchChatMessage(streamerId, moderation);
          }
        } catch (error) {
          console.error("Could not persist Twitch chat message:", String(error?.message || error).slice(0, 200));
        }
      } else if (type === "session_reconnect") {
        state.phase = "reconnecting";
        state.reconnectUrl = packet.payload?.session?.reconnect_url;
        state.error = "Twitch запросил переподключение EventSub; автоматический переход ещё не реализован.";
      } else if (type === "session_revoke") {
        state.subscribed = false;
        state.phase = "revoked";
        state.error = "Twitch отозвал подписку на чат. Переподключи Twitch в настройках.";
      }
    });

    ws.addEventListener("close", (event) => {
      clearTimeout(welcomeTimer);
      if (chatConnections.get(streamerId) === state) {
        if (!state.error) {
          state.phase = "disconnected";
          state.error = `WebSocket Twitch закрыл соединение (код ${event.code || "не указан"}).`;
        }
        chatConnections.delete(streamerId);
        setTimeout(() => {
          if (!chatConnections.has(streamerId)) startChatConnection(streamerId, twitchUserId).catch(error => {
            console.error("Twitch chat reconnect failed:", String(error?.message || error));
          });
        }, 5000);
      }
    });

    ws.addEventListener("error", () => {
      state.connecting = false;
      state.phase = "websocket_error";
      state.error = "Ошибка WebSocket при подключении к Twitch EventSub.";
      state.retryAfter = Date.now() + 5000;
      console.error(state.error);
      try { ws.close(); } catch {}
    });
  } catch (error) {
    state.connecting = false;
    state.phase = "startup_error";
    state.error = "Не удалось запустить подключение Twitch: " + String(error?.message || error).slice(0, 180);
    console.error(state.error);
  }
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
  await pool.query(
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

async function finishTwitchOAuth(req, res, url) {
  const frontend = FRONTEND_ORIGIN + "/";
  const cookies = [
    `${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/auth/twitch/callback; Max-Age=0`
  ];
  const params = url.searchParams;
  const code = params.get("code");
  const returnedState = params.get("state");
  const savedState = parseCookies(req)[STATE_COOKIE];

  if (!code || !returnedState || !savedState || !safeEqual(returnedState, savedState)) {
    return redirect(res, frontend + "?twitch=state_error", cookies);
  }

  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  const redirectUri = process.env.TWITCH_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri || !pool) {
    return redirect(res, frontend + "?twitch=not_configured", cookies);
  }

  try {
    const tokenResponse = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!tokenResponse.ok) throw new Error("Twitch token exchange failed");
    const tokens = await tokenResponse.json();
    if (!tokens.access_token || !tokens.refresh_token) throw new Error("Twitch did not return required tokens");

    const userResponse = await fetch("https://api.twitch.tv/helix/users", {
      headers: {
        "Client-ID": clientId,
        "Authorization": `Bearer ${tokens.access_token}`
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!userResponse.ok) throw new Error("Twitch profile lookup failed");
    const userData = await userResponse.json();
    const twitchUser = userData.data?.[0];
    if (!twitchUser?.id || !twitchUser?.login) throw new Error("Twitch profile was empty");

    const accountResult = await pool.query(
      `INSERT INTO streamer_accounts (twitch_user_id, twitch_login, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (twitch_user_id)
       DO UPDATE SET twitch_login = EXCLUDED.twitch_login,
                     display_name = EXCLUDED.display_name,
                     updated_at = NOW()
       RETURNING id`,
      [twitchUser.id, twitchUser.login, twitchUser.display_name || twitchUser.login]
    );
    const streamerId = accountResult.rows[0].id;
    const access = encryptToken(tokens.access_token);
    const refresh = encryptToken(tokens.refresh_token);
    const expiresAt = new Date(Date.now() + Number(tokens.expires_in || 0) * 1000);

    await pool.query(
      `INSERT INTO streamer_credentials (
         streamer_id, access_token_ciphertext, access_token_iv, access_token_tag,
         refresh_token_ciphertext, refresh_token_iv, refresh_token_tag,
         token_expires_at, scopes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
       ON CONFLICT (streamer_id)
       DO UPDATE SET access_token_ciphertext = EXCLUDED.access_token_ciphertext,
                     access_token_iv = EXCLUDED.access_token_iv,
                     access_token_tag = EXCLUDED.access_token_tag,
                     refresh_token_ciphertext = EXCLUDED.refresh_token_ciphertext,
                     refresh_token_iv = EXCLUDED.refresh_token_iv,
                     refresh_token_tag = EXCLUDED.refresh_token_tag,
                     token_expires_at = EXCLUDED.token_expires_at,
                     scopes = EXCLUDED.scopes,
                     updated_at = NOW()`,
      [
        streamerId, access.ciphertext, access.iv, access.tag,
        refresh.ciphertext, refresh.iv, refresh.tag,
        expiresAt, JSON.stringify(tokens.scope || [])
      ]
    );
    await pool.query(
      `INSERT INTO streamer_settings (streamer_id)
       VALUES ($1) ON CONFLICT (streamer_id) DO NOTHING`,
      [streamerId]
    );

    const previousChatConnection = chatConnections.get(streamerId);
    if (previousChatConnection?.ws?.readyState === WebSocket.OPEN) {
      previousChatConnection.ws.close();
    }
    chatConnections.delete(streamerId);

    cookies.push(makeSessionCookie({
      id: streamerId,
      twitchUserId: twitchUser.id,
      login: twitchUser.login,
      displayName: twitchUser.display_name || twitchUser.login
    }));
    return redirect(res, frontend + "?twitch=connected", cookies);
  } catch {
    return redirect(res, frontend + "?twitch=failed", cookies);
  }
}


async function finishDonationAlertsOAuth(req, res, url) {
  const frontend = FRONTEND_ORIGIN + "/";
  const clearCookie = `${DA_STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/auth/donationalerts/callback; Max-Age=0`;
  const returnedState = url.searchParams.get("state");
  const savedState = parseCookies(req)[DA_STATE_COOKIE];
  const code = url.searchParams.get("code");
  if (!code || !returnedState || !savedState || !safeEqual(returnedState, savedState)) {
    return redirect(res, frontend + "?donationalerts=state_error", [clearCookie]);
  }
  try {
    const [payload, signature] = returnedState.split(".");
    if (!payload || !signature || !safeEqual(signature, sign(payload))) throw new Error("Invalid state signature");
    const stateData = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!stateData.streamerId || !stateData.exp || stateData.exp < Date.now()) throw new Error("Expired state");
    const clientId = process.env.DONATIONALERTS_CLIENT_ID;
    const clientSecret = process.env.DONATIONALERTS_CLIENT_SECRET;
    const redirectUri = process.env.DONATIONALERTS_REDIRECT_URI;
    if (!clientId || !clientSecret || !redirectUri || !pool) throw new Error("DonationAlerts is not configured");

    const tokenResponse = await fetch("https://www.donationalerts.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!tokenResponse.ok) throw new Error("DonationAlerts token exchange failed");
    const tokens = await tokenResponse.json();
    if (!tokens.access_token || !tokens.refresh_token) throw new Error("DonationAlerts did not return tokens");

    const profileResponse = await fetch("https://www.donationalerts.com/api/v1/user/oauth", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(12000)
    });
    if (!profileResponse.ok) throw new Error("DonationAlerts profile lookup failed");
    const profile = (await profileResponse.json()).data;
    if (!profile?.id) throw new Error("DonationAlerts profile was empty");

    await pool.query(`
      CREATE TABLE IF NOT EXISTS donationalerts_credentials (
        streamer_id TEXT PRIMARY KEY,
        donation_user_id TEXT NOT NULL,
        username TEXT,
        access_token_ciphertext TEXT NOT NULL,
        access_token_iv TEXT NOT NULL,
        access_token_tag TEXT NOT NULL,
        refresh_token_ciphertext TEXT NOT NULL,
        refresh_token_iv TEXT NOT NULL,
        refresh_token_tag TEXT NOT NULL,
        token_expires_at TIMESTAMPTZ,
        scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const access = encryptToken(tokens.access_token);
    const refresh = encryptToken(tokens.refresh_token);
    await pool.query(`
      INSERT INTO donationalerts_credentials (
        streamer_id, donation_user_id, username,
        access_token_ciphertext, access_token_iv, access_token_tag,
        refresh_token_ciphertext, refresh_token_iv, refresh_token_tag,
        token_expires_at, scopes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
      ON CONFLICT (streamer_id) DO UPDATE SET
        donation_user_id=EXCLUDED.donation_user_id,
        username=EXCLUDED.username,
        access_token_ciphertext=EXCLUDED.access_token_ciphertext,
        access_token_iv=EXCLUDED.access_token_iv,
        access_token_tag=EXCLUDED.access_token_tag,
        refresh_token_ciphertext=EXCLUDED.refresh_token_ciphertext,
        refresh_token_iv=EXCLUDED.refresh_token_iv,
        refresh_token_tag=EXCLUDED.refresh_token_tag,
        token_expires_at=EXCLUDED.token_expires_at,
        scopes=EXCLUDED.scopes,
        updated_at=NOW()
    `, [
      String(stateData.streamerId), String(profile.id), profile.name || "",
      access.ciphertext, access.iv, access.tag,
      refresh.ciphertext, refresh.iv, refresh.tag,
      new Date(Date.now() + Number(tokens.expires_in || 0) * 1000),
      JSON.stringify(tokens.scope || [])
    ]);
    return redirect(res, frontend + "?donationalerts=connected", [clearCookie]);
  } catch (error) {
    console.error("DonationAlerts OAuth failed:", String(error?.message || error));
    return redirect(res, frontend + "?donationalerts=failed", [clearCookie]);
  }
}


let overlayConfigTablePromise = null;
async function ensureOverlayConfigTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!overlayConfigTablePromise) {
    overlayConfigTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS overlay_public_configs (
        streamer_id TEXT PRIMARY KEY,
        public_token TEXT NOT NULL UNIQUE,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).catch(error => { overlayConfigTablePromise = null; throw error; });
  }
  return overlayConfigTablePromise;
}

let appearanceProfilesTablePromise = null;
async function ensureAppearanceProfilesTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!appearanceProfilesTablePromise) {
    appearanceProfilesTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS streamer_appearance_profiles (
        streamer_id TEXT PRIMARY KEY,
        profiles JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).catch(error => { appearanceProfilesTablePromise = null; throw error; });
  }
  return appearanceProfilesTablePromise;
}

let streamMarkersTablePromise = null;
async function ensureStreamMarkersTable() {
  if (!pool) throw new Error("Database unavailable");
  if (!streamMarkersTablePromise) {
    streamMarkersTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS twitch_stream_markers (
        id BIGSERIAL PRIMARY KEY,
        streamer_id TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        stream_title TEXT NOT NULL DEFAULT '',
        game_name TEXT NOT NULL DEFAULT '',
        viewer_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).then(() => pool.query(`
      CREATE INDEX IF NOT EXISTS twitch_stream_markers_streamer_time_idx
      ON twitch_stream_markers (streamer_id, created_at DESC)
    `)).catch(error => { streamMarkersTablePromise = null; throw error; });
  }
  return streamMarkersTablePromise;
}

async function readJsonBody(req, maxBytes = 8192) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxBytes) throw new Error("Payload too large");
  }
  return JSON.parse(raw || "{}");
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !FRONTEND_ORIGINS.has(origin)) {
    return sendJson(res, 403, { ok: false, error: "Origin not allowed" });
  }
  if (origin && FRONTEND_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, PATCH, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, "http://localhost");
  const pathname = url.pathname;

  // Public partner application form: only validated fields are stored; no secrets are accepted.
  if (req.method === "POST" && pathname === "/api/partner/applications") {
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    try {
      const body = await readJsonBody(req, 8192);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const channelUrl = typeof body.channelUrl === "string" ? body.channelUrl.trim() : "";
      const platform = typeof body.platform === "string" ? body.platform.trim().toLowerCase() : "";
      const audienceSize = Number(body.audienceSize);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (name.length < 2 || name.length > 100 ||
          email.split("@").length !== 2 || !email.includes(".") || email.length > 254 ||
          !channelUrl.startsWith("https://") || channelUrl.length > 500 ||
          !["twitch", "youtube", "other"].includes(platform) ||
          !Number.isSafeInteger(audienceSize) || audienceSize < 0 || audienceSize > 100000000 ||
          message.length > 2000) {
        return sendJson(res, 400, { ok: false, error: "Проверь поля формы и попробуй ещё раз." });
      }
      await ensurePartnerApplicationsTable();
      const saved = await pool.query(`
        INSERT INTO partner_applications
          (applicant_name, email, channel_url, platform, audience_size, message)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, created_at AS "createdAt"
      `, [name, email, channelUrl, platform, audienceSize, message]);
      return sendJson(res, 201, { ok: true, application: saved.rows[0] });
    } catch (error) {
      console.error("Partner application submission failed:", String(error?.message || error).slice(0, 180));
      return sendJson(res, 500, { ok: false, error: "Не удалось сохранить заявку. Попробуй позже." });
    }
  }

  // Private review API. Only the configured project Twitch account can view or update applications.
  if (pathname.startsWith("/api/twitch/partner/applications")) {
    const session = readSession(req);
    if (!session || session.login !== "e1ectr0_twitch") {
      return sendJson(res, 403, { ok: false, error: "Доступ только для администратора проекта." });
    }
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    try {
      await ensurePartnerApplicationsTable();
      if (req.method === "GET" && pathname === "/api/twitch/partner/applications") {
        const result = await pool.query(`
          SELECT id, applicant_name AS name, email, channel_url AS "channelUrl",
                 platform, audience_size AS "audienceSize", message, status,
                 created_at AS "createdAt", updated_at AS "updatedAt"
          FROM partner_applications ORDER BY created_at DESC LIMIT 200
        `);
        return sendJson(res, 200, { ok: true, applications: result.rows });
      }
      const applicationId = pathname.startsWith("/api/twitch/partner/applications/") ? pathname.slice("/api/twitch/partner/applications/".length) : "";
      if (req.method === "PATCH" && /^[0-9]+$/.test(applicationId)) {
        const body = await readJsonBody(req, 2048);
        if (!["new", "approved", "rejected"].includes(body.status)) {
          return sendJson(res, 400, { ok: false, error: "Недопустимый статус." });
        }
        const updated = await pool.query(`
          UPDATE partner_applications SET status=$2, updated_at=NOW()
          WHERE id=$1
          RETURNING id, status
        `, [applicationId, body.status]);
        if (!updated.rowCount) return sendJson(res, 404, { ok: false, error: "Заявка не найдена." });
        return sendJson(res, 200, { ok: true, application: updated.rows[0] });
      }
      return sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (error) {
      console.error("Partner application admin operation failed:", String(error?.message || error).slice(0, 180));
      return sendJson(res, 500, { ok: false, error: "Не удалось обработать заявки." });
    }
  }

  if (req.method === "GET" && pathname === "/auth/twitch") {
    if (!process.env.TWITCH_CLIENT_ID || !process.env.TWITCH_CLIENT_SECRET ||
        !process.env.TWITCH_REDIRECT_URI || !process.env.TWITCH_OAUTH_STATE_SECRET ||
        !process.env.TWITCH_TOKEN_ENCRYPTION_KEY || !pool) {
      return sendJson(res, 503, { ok: false, error: "Twitch OAuth is not configured" });
    }
    const state = randomBytes(32).toString("hex");
    const authorize = new URL("https://id.twitch.tv/oauth2/authorize");
    authorize.searchParams.set("client_id", process.env.TWITCH_CLIENT_ID);
    authorize.searchParams.set("redirect_uri", process.env.TWITCH_REDIRECT_URI);
    authorize.searchParams.set("response_type", "code");
    authorize.searchParams.set("scope", "user:read:chat user:write:chat moderator:read:chat_messages");
    authorize.searchParams.set("force_verify", "true");
    authorize.searchParams.set("state", state);
    return redirect(res, authorize.toString(), [
      `${STATE_COOKIE}=${encodeURIComponent(state)}; HttpOnly; Secure; SameSite=Lax; Path=/auth/twitch/callback; Max-Age=600`
    ]);
  }

  if (req.method === "GET" && pathname === "/auth/twitch/callback") {
    return finishTwitchOAuth(req, res, url);
  }


  if (req.method === "GET" && pathname === "/api/twitch/donationalerts/connect") {
    const session = readSession(req);
    if (!session) return redirect(res, FRONTEND_ORIGIN + "/?donationalerts=twitch_required");
    if (!process.env.DONATIONALERTS_CLIENT_ID || !process.env.DONATIONALERTS_CLIENT_SECRET ||
        !process.env.DONATIONALERTS_REDIRECT_URI || !process.env.TWITCH_OAUTH_STATE_SECRET ||
        !process.env.TWITCH_TOKEN_ENCRYPTION_KEY || !pool) {
      return redirect(res, FRONTEND_ORIGIN + "/?donationalerts=not_configured");
    }
    const payload = Buffer.from(JSON.stringify({
      streamerId: session.sub, exp: Date.now() + 10 * 60 * 1000, nonce: randomBytes(16).toString("hex")
    })).toString("base64url");
    const state = payload + "." + sign(payload);
    const authorize = new URL("https://www.donationalerts.com/oauth/authorize");
    authorize.searchParams.set("client_id", process.env.DONATIONALERTS_CLIENT_ID);
    authorize.searchParams.set("redirect_uri", process.env.DONATIONALERTS_REDIRECT_URI);
    authorize.searchParams.set("response_type", "code");
    authorize.searchParams.set("scope", "oauth-user-show oauth-donation-subscribe oauth-donation-index");
    authorize.searchParams.set("state", state);
    return redirect(res, authorize.toString(), [
      `${DA_STATE_COOKIE}=${encodeURIComponent(state)}; HttpOnly; Secure; SameSite=Lax; Path=/auth/donationalerts/callback; Max-Age=600`
    ]);
  }

  if (req.method === "GET" && pathname === "/auth/donationalerts/callback") {
    return finishDonationAlertsOAuth(req, res, url);
  }

  if (req.method === "GET" && pathname === "/api/twitch/donationalerts/events") {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    const connection = await startDonationAlertsConnection(session.sub);
    await syncDonationAlertsRest(session.sub);
    try {
      await ensureDonationEventsTable();
      const savedEvents = await pool.query(
        `SELECT donation_id AS id, donor_name AS name, message, amount, currency,
                COALESCE(event_time, received_at::text) AS time
         FROM donationalerts_events
         WHERE streamer_id = $1
         ORDER BY received_at DESC
         LIMIT 50`,
        [String(session.sub)]
      );
      const events = savedEvents.rows;
      donationEvents.set(String(session.sub), events);
      return sendJson(res, 200, {
        ok: true,
        connected: Boolean(connection?.connected),
        phase: connection?.phase || "not_started",
        error: connection?.error || null,
        events
      });
    } catch (error) {
      console.error("Could not load DonationAlerts events:", String(error?.message || error));
      return sendJson(res, 503, {
        ok: false,
        connected: Boolean(connection?.connected),
        phase: connection?.phase || "storage_error",
        error: "Не удалось загрузить историю донатов"
      });
    }
  }

  if (req.method === "GET" && pathname === "/api/twitch/donationalerts/status") {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    const configured = Boolean(process.env.DONATIONALERTS_CLIENT_ID &&
      process.env.DONATIONALERTS_CLIENT_SECRET && process.env.DONATIONALERTS_REDIRECT_URI && pool);
    if (!configured) return sendJson(res, 200, { ok: true, configured: false, connected: false });
    try {
      const result = await pool.query(
        "SELECT donation_user_id, username FROM donationalerts_credentials WHERE streamer_id = $1",
        [String(session.sub)]
      );
      const row = result.rows[0];
      return sendJson(res, 200, {
        ok: true, configured: true, connected: Boolean(row),
        user: row ? { id: row.donation_user_id, name: row.username } : null
      });
    } catch (error) {
      if (String(error?.message || "").includes("does not exist")) {
        return sendJson(res, 200, { ok: true, configured: true, connected: false });
      }
      return sendJson(res, 500, { ok: false, error: "DonationAlerts status unavailable" });
    }
  }

  if (pathname === "/api/twitch/appearance/profiles" && (req.method === "GET" || req.method === "PUT")) {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    try {
      await ensureAppearanceProfilesTable();
      if (req.method === "GET") {
        const result = await pool.query("SELECT profiles FROM streamer_appearance_profiles WHERE streamer_id = $1", [String(session.sub)]);
        return sendJson(res, 200, { ok: true, profiles: result.rows[0]?.profiles || [], account: session.login });
      }
      const body = await readJsonBody(req, 8000000);
      if (!Array.isArray(body.profiles) || body.profiles.length > 8) return sendJson(res, 400, { ok: false, error: "Invalid profiles payload" });
      const validThemes = ["neon", "minimal", "forest", "winter", "cyberpunk", "tactical", "battle", "sunset"];
      const profiles = [];
      for (const profile of body.profiles) {
        if (!profile || typeof profile !== "object" ||
            !(typeof profile.id === "string" || (typeof profile.id === "number" && Number.isFinite(profile.id))) || String(profile.id).length > 64 ||
            typeof profile.name !== "string" || !profile.name.trim() || profile.name.length > 24 ||
            !validThemes.includes(profile.theme) || typeof profile.accent !== "string" ||
            !/^#[0-9a-f]{6}$/i.test(profile.accent) || typeof profile.motion !== "boolean") {
          return sendJson(res, 400, { ok: false, error: "Invalid appearance profile" });
        }
        const wallpaper = typeof profile.wallpaper === "string" ? profile.wallpaper : "";
        if (wallpaper && (wallpaper.length > 900000 || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(wallpaper))) {
          return sendJson(res, 400, { ok: false, error: "Invalid profile wallpaper" });
        }
        profiles.push({ id: String(profile.id), name: profile.name.trim(), theme: profile.theme, accent: profile.accent, motion: profile.motion, wallpaper });
      }
      await pool.query(`INSERT INTO streamer_appearance_profiles (streamer_id, profiles)
        VALUES ($1, $2::jsonb) ON CONFLICT (streamer_id)
        DO UPDATE SET profiles = EXCLUDED.profiles, updated_at = NOW()`,
        [String(session.sub), JSON.stringify(profiles)]);
      return sendJson(res, 200, { ok: true, saved: true, count: profiles.length, account: session.login });
    } catch (error) {
      console.error("Twitch appearance profiles error:", String(error?.message || error));
      return sendJson(res, 500, { ok: false, error: "Не удалось синхронизировать профили Twitch" });
    }
  }

  if (pathname === "/api/twitch/markers" && (req.method === "GET" || req.method === "POST")) {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    try {
      await ensureStreamMarkersTable();
      if (req.method === "GET") {
        const result = await pool.query(`SELECT id, note, stream_title AS "streamTitle", game_name AS "gameName",
          viewer_count AS "viewerCount", created_at AS "createdAt"
          FROM twitch_stream_markers WHERE streamer_id = $1 ORDER BY created_at DESC LIMIT 50`, [String(session.sub)]);
        return sendJson(res, 200, { ok: true, markers: result.rows });
      }
      const body = await readJsonBody(req, 4096);
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 180) : "";
      const streamTitle = typeof body.streamTitle === "string" ? body.streamTitle.slice(0, 300) : "";
      const gameName = typeof body.gameName === "string" ? body.gameName.slice(0, 120) : "";
      const viewerCount = Math.max(0, Math.min(10000000, Math.floor(Number(body.viewerCount) || 0)));
      const result = await pool.query(`INSERT INTO twitch_stream_markers (streamer_id, note, stream_title, game_name, viewer_count)
        VALUES ($1,$2,$3,$4,$5)
        RETURNING id, note, stream_title AS "streamTitle", game_name AS "gameName",
        viewer_count AS "viewerCount", created_at AS "createdAt"`,
        [String(session.sub), note, streamTitle, gameName, viewerCount]);
      return sendJson(res, 201, { ok: true, marker: result.rows[0] });
    } catch (error) {
      console.error("Stream marker error:", String(error?.message || error));
      return sendJson(res, 500, { ok: false, error: "Не удалось сохранить момент эфира" });
    }
  }

  if (pathname === "/api/appearance/profiles" && (req.method === "GET" || req.method === "PUT")) {
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    try {
      if (req.method === "GET") {
        const deviceId = url.searchParams.get("deviceId");
        if (!validDeviceId(deviceId)) return sendJson(res, 400, { ok: false, error: "Invalid device ID" });
        const streamerId = await getOrCreateStreamer(deviceId);
        await ensureAppearanceProfilesTable();
        const result = await pool.query(
          "SELECT profiles FROM streamer_appearance_profiles WHERE streamer_id = $1",
          [streamerId]
        );
        return sendJson(res, 200, { ok: true, profiles: result.rows[0]?.profiles || [] });
      }
      const body = await readJsonBody(req, 8000000);
      if (!validDeviceId(body.deviceId) || !Array.isArray(body.profiles) || body.profiles.length > 8) {
        return sendJson(res, 400, { ok: false, error: "Invalid profiles payload" });
      }
      const validThemes = ["neon", "minimal", "forest", "winter", "cyberpunk", "tactical", "battle", "sunset"];
      const profiles = [];
      for (const profile of body.profiles) {
        if (!profile || typeof profile !== "object" ||
            !(typeof profile.id === "string" || (typeof profile.id === "number" && Number.isFinite(profile.id))) || String(profile.id).length > 64 ||
            typeof profile.name !== "string" || !profile.name.trim() || profile.name.length > 24 ||
            !validThemes.includes(profile.theme) ||
            typeof profile.accent !== "string" || !/^#[0-9a-f]{6}$/i.test(profile.accent) ||
            typeof profile.motion !== "boolean") {
          return sendJson(res, 400, { ok: false, error: "Invalid appearance profile" });
        }
        const wallpaper = typeof profile.wallpaper === "string" ? profile.wallpaper : "";
        if (wallpaper && (wallpaper.length > 900000 || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(wallpaper))) {
          return sendJson(res, 400, { ok: false, error: "Invalid profile wallpaper" });
        }
        profiles.push({
          id: String(profile.id), name: profile.name.trim(), theme: profile.theme,
          accent: profile.accent, motion: profile.motion, wallpaper
        });
      }
      const streamerId = await getOrCreateStreamer(body.deviceId);
      await ensureAppearanceProfilesTable();
      await pool.query(
        `INSERT INTO streamer_appearance_profiles (streamer_id, profiles)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (streamer_id)
         DO UPDATE SET profiles = EXCLUDED.profiles, updated_at = NOW()`,
        [streamerId, JSON.stringify(profiles)]
      );
      return sendJson(res, 200, { ok: true, saved: true, count: profiles.length });
    } catch (error) {
      console.error("Appearance profiles error:", String(error?.message || error));
      return sendJson(res, 500, { ok: false, error: "Appearance profiles operation failed" });
    }
  }

  if (pathname === "/api/twitch/overlay/config" && (req.method === "GET" || req.method === "PUT")) {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    try {
      await ensureOverlayConfigTable();
      if (req.method === "GET") {
        let result = await pool.query("SELECT public_token, config FROM overlay_public_configs WHERE streamer_id = $1", [String(session.sub)]);
        if (!result.rows[0]) {
          const token = randomBytes(24).toString("base64url");
          result = await pool.query(
            "INSERT INTO overlay_public_configs (streamer_id, public_token, config) VALUES ($1, $2, $3::jsonb) RETURNING public_token, config",
            [String(session.sub), token, JSON.stringify({template:"neon",position:"bottom-right",scale:100,duration:6,accent:"#a78bfa",donations:true,chat:true,showAmount:true,showMessage:true,showChatName:true})]
          );
        }
        return sendJson(res, 200, {ok:true, token:result.rows[0].public_token, config:result.rows[0].config});
      }
      const body = await readJsonBody(req);
      const config = body.config || {};
      const allowed = ["neon","minimal","arcade","glass","holo","compact"];
      const positions = ["top-left","top-center","top-right","bottom-left","bottom-center","bottom-right"];
      if (!allowed.includes(config.template) || !positions.includes(config.position) ||
          !Number.isFinite(Number(config.scale)) || Number(config.scale)<70 || Number(config.scale)>140 ||
          !Number.isFinite(Number(config.duration)) || Number(config.duration)<3 || Number(config.duration)>15 ||
          typeof config.accent !== "string" || !/^#[0-9a-fA-F]{6}$/.test(config.accent) ||
          typeof config.donations !== "boolean" || typeof config.chat !== "boolean" ||
          (config.showAmount !== undefined && typeof config.showAmount !== "boolean") ||
          (config.showMessage !== undefined && typeof config.showMessage !== "boolean") ||
          (config.showChatName !== undefined && typeof config.showChatName !== "boolean")) {
        return sendJson(res, 400, {ok:false,error:"Invalid overlay configuration"});
      }
      const result = await pool.query(
        "UPDATE overlay_public_configs SET config = $2::jsonb, updated_at = NOW() WHERE streamer_id = $1 RETURNING public_token",
        [String(session.sub), JSON.stringify(config)]
      );
      if (!result.rows[0]) return sendJson(res, 404, {ok:false,error:"Overlay not initialized"});
      return sendJson(res, 200, {ok:true, saved:true, token:result.rows[0].public_token});
    } catch (error) {
      console.error("Overlay config error:", String(error?.message || error));
      return sendJson(res, 500, {ok:false,error:"Не удалось сохранить настройки оверлея"});
    }
  }

  if (req.method === "GET" && pathname.startsWith("/api/overlay/extension/")) {
    const channelId = pathname.slice("/api/overlay/extension/".length);
    if (!/^\d{5,30}$/.test(channelId)) return sendJson(res, 404, {ok:false,error:"Channel not found"});
    try {
      await ensureOverlayConfigTable();
      const result = await pool.query("SELECT streamer_id, config FROM overlay_public_configs WHERE streamer_id = $1", [channelId]);
      const row = result.rows[0];
      if (!row) return sendJson(res, 200, {ok:true, config:{template:"neon",position:"bottom-right",scale:100,duration:6,accent:"#a78bfa",donations:true,chat:true}, donations:[], chat:[]});
      await ensureDonationEventsTable();
      const donations = await pool.query(
        "SELECT donation_id AS id, donor_name AS name, message, amount, currency, COALESCE(event_time, received_at::text) AS time FROM donationalerts_events WHERE streamer_id = $1 ORDER BY received_at DESC LIMIT 10",
        [String(row.streamer_id)]
      );
      return sendJson(res, 200, {
        ok:true, config:row.config, donations:donations.rows,
        chat:(chatMessages.get(String(row.streamer_id)) || []).slice(0,10)
      });
    } catch (error) {
      console.error("Extension component data error:", String(error?.message || error));
      return sendJson(res, 503, {ok:false,error:"Extension data unavailable"});
    }
  }

  if (req.method === "GET" && pathname.startsWith("/api/overlay/public/")) {
    const token = pathname.slice("/api/overlay/public/".length);
    if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return sendJson(res, 404, {ok:false,error:"Overlay not found"});
    try {
      await ensureOverlayConfigTable();
      const result = await pool.query("SELECT streamer_id, config FROM overlay_public_configs WHERE public_token = $1", [token]);
      const row = result.rows[0];
      if (!row) return sendJson(res, 404, {ok:false,error:"Overlay not found"});
      await ensureDonationEventsTable();
      const donations = await pool.query(
        "SELECT donation_id AS id, donor_name AS name, message, amount, currency, COALESCE(event_time, received_at::text) AS time FROM donationalerts_events WHERE streamer_id = $1 ORDER BY received_at DESC LIMIT 10",
        [String(row.streamer_id)]
      );
      return sendJson(res, 200, {
        ok:true, config:row.config, donations:donations.rows,
        chat:(chatMessages.get(String(row.streamer_id)) || []).slice(0,10)
      });
    } catch (error) {
      console.error("Public overlay error:", String(error?.message || error));
      return sendJson(res, 503, {ok:false,error:"Overlay data unavailable"});
    }
  }

  if (req.method === "GET" && pathname === "/api/twitch/status") {
    const configured = Boolean(
      process.env.TWITCH_CLIENT_ID &&
      process.env.TWITCH_CLIENT_SECRET &&
      process.env.TWITCH_REDIRECT_URI &&
      process.env.TWITCH_OAUTH_STATE_SECRET &&
      process.env.TWITCH_TOKEN_ENCRYPTION_KEY &&
      pool
    );
    const session = readSession(req);
    if (!session) return sendJson(res, 200, { ok: true, connected: false, configured });
    // EventSub connection is long-lived and may take several seconds to complete.
    // Start it in the background so the dashboard can receive the stream status
    // without waiting for the WebSocket handshake.
    void startChatConnection(session.sub, session.twitchUserId).catch(error => {
      console.error("Could not start Twitch chat connection", error);
    });
    let stream = { isLive: false, title: "", gameName: "", viewerCount: 0, startedAt: null, error: null };
    try {
      const accessToken = await getTwitchAccessToken(session.sub);
      const streamHeaders = { "Client-ID": process.env.TWITCH_CLIENT_ID, "Authorization": "Bearer " + accessToken };
      let streamResponse = await fetch("https://api.twitch.tv/helix/streams?user_id=" + encodeURIComponent(session.twitchUserId), {
        headers: streamHeaders,
        signal: AbortSignal.timeout(10000)
      });
      if (!streamResponse.ok) throw new Error("Twitch streams API returned " + streamResponse.status);
      let streamPayload = await streamResponse.json();
      // Twitch may briefly return no result for a freshly changed broadcaster identity;
      // retry by the authenticated login before declaring the channel offline.
      if (!streamPayload.data?.length && session.login) {
        streamResponse = await fetch("https://api.twitch.tv/helix/streams?user_login=" + encodeURIComponent(session.login), {
          headers: streamHeaders,
          signal: AbortSignal.timeout(10000)
        });
        if (!streamResponse.ok) throw new Error("Twitch streams API fallback returned " + streamResponse.status);
        streamPayload = await streamResponse.json();
      }
      const live = streamPayload.data?.[0];
      if (live) stream = {
        isLive: true, title: live.title || "", gameName: live.game_name || "",
        viewerCount: Number(live.viewer_count || 0), startedAt: live.started_at || null, error: null
      };
      if (stream.isLive) await recordViewerSample(session.sub, stream);
    } catch (error) {
      stream.error = String(error?.message || error).slice(0, 180);
      console.error("Could not load Twitch live status:", stream.error);
    }
    const chatState = chatConnections.get(session.sub);
    return sendJson(res, 200, {
      ok: true, configured, connected: true,
      chatConnected: Boolean(chatState?.connected && chatState?.subscribed),
      chatPhase: chatState?.phase || "not_started",
      chatError: chatState?.error || null,
      stream,
      user: { id: session.twitchUserId, login: session.login, displayName: session.displayName }
    });
  }

  if (req.method === "GET" && pathname === "/api/twitch/analytics") {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Twitch session required" });
    if (!pool) return sendJson(res, 503, { ok: false, error: "Database unavailable" });
    const requestedHours = Number(url.searchParams.get("hours") || 24);
    const hours = Math.min(168, Math.max(1, Number.isFinite(requestedHours) ? Math.floor(requestedHours) : 24));
    try {
      await ensureStreamAnalyticsTable();
      const result = await pool.query(`
        SELECT sampled_at, viewer_count, stream_title, game_name, stream_started_at
        FROM twitch_viewer_samples
        WHERE streamer_id = $1 AND sampled_at >= NOW() - ($2::text || ' hours')::interval
        ORDER BY sampled_at ASC
        LIMIT 2500
      `, [String(session.sub), hours]);
      const samples = result.rows.map(row => ({
        sampledAt: row.sampled_at,
        viewerCount: Number(row.viewer_count || 0),
        title: row.stream_title || "",
        gameName: row.game_name || "",
        streamStartedAt: row.stream_started_at
      }));
      const values = samples.map(item => item.viewerCount);
      const latest = values.length ? values[values.length - 1] : 0;
      return sendJson(res, 200, {
        ok: true, hours, samples,
        summary: {
          peakViewers: values.length ? Math.max(...values) : 0,
          averageViewers: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0,
          latestViewers: latest,
          sampleCount: values.length
        }
      });
    } catch (error) {
      console.error("Could not load Twitch analytics:", String(error?.message || error));
      return sendJson(res, 503, { ok: false, error: "Не удалось загрузить аналитику эфира" });
    }
  }

  if (req.method === "POST" && pathname === "/api/twitch/chat/send") {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Сначала подключи Twitch." });
    let body;
    try { body = await readJsonBody(req, 4096); }
    catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message === "Payload too large" ? "Сообщение слишком большое." : "Некорректный запрос." });
    }
    const message = String(body.message || "").trim();
    if (!message || message.length > 500) {
      return sendJson(res, 400, { ok: false, error: "Сообщение должно содержать от 1 до 500 символов." });
    }
    if (!process.env.TWITCH_CLIENT_ID || !pool) {
      return sendJson(res, 503, { ok: false, error: "Отправка чата сейчас не настроена." });
    }
    try {
      const accessToken = await getTwitchAccessToken(session.sub);
      const response = await fetch("https://api.twitch.tv/helix/chat/messages", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + accessToken,
          "Client-Id": process.env.TWITCH_CLIENT_ID,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          broadcaster_id: session.twitchUserId,
          sender_id: session.twitchUserId,
          message
        }),
        signal: AbortSignal.timeout(12000)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.error("Twitch chat send failed:", response.status, JSON.stringify(result).slice(0, 300));
        return sendJson(res, response.status === 401 || response.status === 403 ? 403 : 502, {
          ok: false,
          error: response.status === 401 || response.status === 403
            ? "Twitch не разрешил отправку. Переподключи аккаунт и подтверди разрешение на отправку сообщений."
            : "Twitch не принял сообщение. Попробуй ещё раз."
        });
      }
      const sent = Array.isArray(result.data) ? result.data[0] : null;
      if (!sent?.is_sent) return sendJson(res, 502, { ok: false, error: sent?.drop_reason?.message || "Twitch не подтвердил отправку сообщения." });
      return sendJson(res, 200, { ok: true, message: sent });
    } catch (error) {
      console.error("Could not send Twitch chat message:", String(error?.message || error).slice(0, 250));
      return sendJson(res, 503, { ok: false, error: "Не удалось связаться с Twitch. Проверь подключение и повтори попытку." });
    }
  }

  if (req.method === "GET" && pathname === "/api/twitch/messages") {
    const session = readSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: "Not connected" });
    try { await startChatConnection(session.sub, session.twitchUserId); } catch (error) {
      console.error("Could not start Twitch chat connection", error);
    }
    if (pool && !chatMessagesLoaded.has(String(session.sub))) {
      try {
        await ensureTwitchChatTable();
        const saved = await pool.query(
          "SELECT message_id AS id, kind, name, color, message, event_time AS time FROM twitch_chat_messages WHERE streamer_id=$1 ORDER BY event_time DESC LIMIT 150",
          [String(session.sub)]
        );
        chatMessages.set(session.sub, saved.rows.map(row => ({ ...row, time: row.time ? new Date(row.time).toISOString() : "" })));
        chatMessagesLoaded.add(String(session.sub));
      } catch (error) {
        console.error("Could not load saved Twitch chat:", String(error?.message || error).slice(0, 200));
      }
    }
    return sendJson(res, 200, {
      ok: true,
      connected: Boolean(chatConnections.get(session.sub)?.connected &&
                         chatConnections.get(session.sub)?.subscribed),
      messages: chatMessages.get(session.sub) || []
    });
  }

  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "E1ectr0 Console API",
      version: "0.6.0",
      message: "Серверная часть запущена."
    });
  }

  if (req.method === "GET" && pathname === "/api/db/debug") {
    const candidates = [resolve(process.cwd(), ".env"), "/home/container/.env"];
    const envFiles = candidates.map((path) => {
      try {
        const raw = readFileSync(path, "utf8");
        return { path, readable: true, hasDatabaseUrlKey: raw.split(/\\r?\\n/).some((line) => line.trimStart().startsWith("DATABASE_URL=") || line.trimStart().startsWith("export DATABASE_URL=")) };
      } catch {
        return { path, readable: false, hasDatabaseUrlKey: false };
      }
    });
    return sendJson(res, 200, {
      cwd: process.cwd(),
      databaseUrlInProcess: Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim()),
      envFiles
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
        const deviceId = url.searchParams.get("deviceId");
        if (!validDeviceId(deviceId)) return sendJson(res, 400, { ok: false, error: "Invalid device ID" });
        const settings = await readSettings(deviceId);
        return sendJson(res, 200, {
          ok: true,
          theme: settings.theme === "minimal-dark" ? "minimal" : ["forest", "winter", "cyberpunk", "tactical", "battle", "sunset"].includes(settings.theme) ? settings.theme : "neon",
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
          !["neon", "minimal", "forest", "winter", "cyberpunk", "tactical", "battle", "sunset"].includes(body.theme) ||
          typeof body.sound !== "boolean") {
        return sendJson(res, 400, { ok: false, error: "Invalid settings" });
      }
      await saveSettings(body.deviceId, body.theme === "minimal" ? "minimal-dark" : body.theme, body.sound);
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
