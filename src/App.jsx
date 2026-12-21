import React, { useEffect, useRef, useState } from "react";
import {
  Activity, Bell, MessageCircle, Heart, Palette, Settings, LayoutDashboard, TrendingUp, Users, Eye,
  Gamepad2, Radio, CircleDollarSign, Send, Volume2, VolumeX, Link2, BookmarkPlus,
  ChevronRight, Crown, Sparkles, CheckCircle2, Clock3, Menu, X, Newspaper
} from "lucide-react";

const API_URL = "https://e1ectr0-console-api.layero.app";
const PARTNER_API_URL = "https://e1ectr0-console.wispbyte.app";

function getDeviceId() {
  const key = "e1ectr0_device_id";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = window.crypto.randomUUID();
    window.localStorage.setItem(key, id);
  }
  return id;
}

const initialDonations = [];
const initialChat = [];

function TwitchMark() {
  return <span className="twitch-mark" aria-hidden="true">T</span>;
}

const nav = [
  ["overview", "Обзор", LayoutDashboard],
  ["analytics", "Аналитика", TrendingUp],
  ["moments", "Моменты эфира", BookmarkPlus],
  ["donations", "Донаты", Heart],
  ["chat", "Чат", MessageCircle],
  ["alerts", "Уведомления", Bell],
  ["overlays", "Оверлеи", Sparkles],
  ["appearance", "Оформление", Palette],
  ["settings", "Настройки", Settings],
  ["updates", "Что нового", Newspaper],
  ["partner", "Партнёрство", Users]
];

export default function App() {
  const [page, setPage] = useState(() => {
    const requested = window.location.hash.slice(1);
    return nav.some(([id]) => id === requested) ? requested : "overview";
  });
  const [workspaceMode, setWorkspaceMode] = useState(() => localStorage.getItem("e1ectr0_workspace_mode") || "studio");
  const [designEdition, setDesignEdition] = useState(() => localStorage.getItem("e1ectr0_design_edition") || "gaming");
  useEffect(() => { localStorage.setItem("e1ectr0_design_edition", designEdition); }, [designEdition]);
  const [chatSending, setChatSending] = useState(false);
  const [guestPreview, setGuestPreview] = useState(() => window.location.hash === "#partner");
  useEffect(() => {
    const syncPage = () => {
      const requested = window.location.hash.slice(1);
      if (nav.some(([id]) => id === requested)) {
        setPage(requested);
        if (requested === "partner") setGuestPreview(true);
      }
    };
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);
  useEffect(() => {
    if (page !== "overview" && window.location.hash !== "#" + page) window.history.replaceState(null, "", "#" + page);
    else if (page === "overview" && window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [page]);
  useEffect(() => { localStorage.setItem("e1ectr0_workspace_mode", workspaceMode); }, [workspaceMode]);
  const [overlayConfig, setOverlayConfig] = useState(() => { try { return { ...{template:"neon", position:"bottom-right", scale:100, duration:6, accent:"#a78bfa", donations:true, chat:true, showAmount:true, showMessage:true, showChatName:true}, ...JSON.parse(localStorage.getItem("e1ectr0_overlay_config") || "{}") }; } catch { return {template:"neon",position:"bottom-right",scale:100,duration:6,accent:"#a78bfa",donations:true,chat:true,showAmount:true,showMessage:true,showChatName:true}; } });
  const [overlayDemo, setOverlayDemo] = useState("donation");
  const [donations, setDonations] = useState(initialDonations);
  const [chat, setChat] = useState(initialChat);
  const [sound, setSound] = useState(() => localStorage.getItem("e1ectr0_sound") !== "false");
  const [chatAlerts, setChatAlerts] = useState(() => localStorage.getItem("e1ectr0_chat_alerts") !== "false");
  useEffect(() => { localStorage.setItem("e1ectr0_chat_alerts", String(chatAlerts)); }, [chatAlerts]);
  const [donationAlertsEnabled, setDonationAlertsEnabled] = useState(() => localStorage.getItem("e1ectr0_donation_alerts") !== "false");
  const [chatSound, setChatSound] = useState(() => localStorage.getItem("e1ectr0_chat_sound") || "arcade");
  const [donationSound, setDonationSound] = useState(() => localStorage.getItem("e1ectr0_donation_sound") || "bright");
  const [soundVolume, setSoundVolume] = useState(() => Number(localStorage.getItem("e1ectr0_sound_volume") || "65"));
  const [customSound, setCustomSound] = useState(() => {
    try { return JSON.parse(localStorage.getItem("e1ectr0_custom_sound") || "null"); } catch { return null; }
  });
  const lastChatMessageId = useRef(null);
  const lastDonationId = useRef(null);
  const [donationNotification, setDonationNotification] = useState(null);
  const audioContextRef = useRef(null);
  const [chatNotification, setChatNotification] = useState(null);
  const [toast, setToast] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("e1ectr0_theme") || "neon");
  const [accent, setAccent] = useState(() => localStorage.getItem("e1ectr0_accent") || "#9b72ff");
  const [wallpaper, setWallpaper] = useState(() => localStorage.getItem("e1ectr0_wallpaper") || "");
  const [motion, setMotion] = useState(() => localStorage.getItem("e1ectr0_motion") !== "false");
  useEffect(() => { try { localStorage.setItem("e1ectr0_overlay_config", JSON.stringify(overlayConfig)); } catch {} }, [overlayConfig]);
  useEffect(() => { try { localStorage.setItem("e1ectr0_theme", theme); localStorage.setItem("e1ectr0_sound", String(sound)); } catch {} }, [theme, sound]);
  useEffect(() => {
    try { if (wallpaper) localStorage.setItem("e1ectr0_wallpaper", wallpaper); else localStorage.removeItem("e1ectr0_wallpaper"); } catch {}
    document.documentElement.style.setProperty("--user-wallpaper", wallpaper ? `url("${wallpaper}")` : "none");
  }, [wallpaper]);
  useEffect(() => { localStorage.setItem("e1ectr0_motion", String(motion)); }, [motion]);
  useEffect(() => {
    localStorage.setItem("e1ectr0_accent", accent);
    document.documentElement.style.setProperty("--user-accent", accent);
  }, [accent]);
  const [settingsReady, setSettingsReady] = useState(false);
  const [twitchStatus, setTwitchStatus] = useState({ connected: false, configured: false, user: null });
  const [twitchLoading, setTwitchLoading] = useState(true);
  const [twitchUnavailable, setTwitchUnavailable] = useState(false);
  const [donationalertsStatus, setDonationalertsStatus] = useState({ connected: false, configured: false, user: null });
  const [donationalertsLoading, setDonationalertsLoading] = useState(true);
  const [donationalertsEventsStatus, setDonationalertsEventsStatus] = useState({ connected: false, phase: "not_started", error: null });
  const [analyticsHours, setAnalyticsHours] = useState(24);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [streamMarkers, setStreamMarkers] = useState([]);
  const [markersLoading, setMarkersLoading] = useState(false);
  const [markerNote, setMarkerNote] = useState("");
  const [markerSaving, setMarkerSaving] = useState(false);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  async function prepareAlertSound(enabled = true) {
    if (!enabled || typeof window === "undefined") return false;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
    try {
      if (audioContextRef.current.state === "suspended") await audioContextRef.current.resume();
      return audioContextRef.current.state === "running";
    } catch { return false; }
  }

  async function testAlertSound(kind = chatSound) {
    const ready = await prepareAlertSound(true);
    if (ready) playAlertSound(kind);
    else notify("Не удалось включить звук. Проверь громкость и разрешения сайта.");
  }

  function playAlertSound(kind = chatSound) {
    if (kind === "custom" && customSound?.dataUrl) {
      const audio = new Audio(customSound.dataUrl);
      audio.volume = Math.max(0, Math.min(1, soundVolume / 100));
      audio.play().catch(() => notify("Браузер заблокировал пользовательский звук. Нажми «Проверить звук»."));
      return;
    }
    const context = audioContextRef.current;
    if (!context || context.state !== "running") return;
    const patterns = {
      arcade: [[660, 0.11, "triangle"], [990, 0.16, "triangle"]],
      bright: [[880, 0.10, "sine"], [1175, 0.18, "sine"]],
      pulse: [[520, 0.12, "sawtooth"], [520, 0.12, "sawtooth"], [780, 0.16, "sawtooth"]],
      retro: [[440, 0.10, "square"], [660, 0.10, "square"], [880, 0.18, "square"]],
      soft: [[523, 0.22, "sine"], [659, 0.28, "sine"]]
    };
    const notes = patterns[kind] || patterns.arcade;
    let offset = 0;
    notes.forEach(([frequency, duration, wave]) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + offset;
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16 * soundVolume / 100, start + 0.018);
      gain.gain.setValueAtTime(0.16 * soundVolume / 100, start + Math.max(0.025, duration - 0.035));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
      offset += duration * 0.72;
    });
  }

  function importCustomSound(file) {
    if (!file) return;
    if (!file.type.startsWith("audio/")) return notify("Выбери аудиофайл.");
    if (file.size > 1500000) return notify("Файл слишком большой. Максимум — 1,5 МБ.");
    const reader = new FileReader();
    reader.onload = () => {
      const item = { name: file.name, dataUrl: reader.result };
      try {
        localStorage.setItem("e1ectr0_custom_sound", JSON.stringify(item));
        setCustomSound(item);
        notify("Свой звук загружен!");
      } catch {
        notify("Не удалось сохранить файл. Попробуй звук поменьше.");
      }
    };
    reader.onerror = () => notify("Не удалось прочитать аудиофайл.");
    reader.readAsDataURL(file);
  }

  useEffect(() => {
    localStorage.setItem("e1ectr0_donation_alerts", String(donationAlertsEnabled));
  }, [donationAlertsEnabled]);

  useEffect(() => {
    localStorage.setItem("e1ectr0_chat_sound", chatSound);
    localStorage.setItem("e1ectr0_donation_sound", donationSound);
    localStorage.setItem("e1ectr0_sound_volume", String(soundVolume));
  }, [chatSound, donationSound, soundVolume]);

  useEffect(() => {
    let cancelled = false;
    async function loadSettings() {
      try {
        const deviceId = getDeviceId();
        const response = await fetch(`${API_URL}/api/settings?deviceId=${encodeURIComponent(deviceId)}`);
        if (!response.ok) throw new Error("load_failed");
        const data = await response.json();
        if (!cancelled && data.ok) {
          const savedTheme = localStorage.getItem("e1ectr0_theme");
          const savedSound = localStorage.getItem("e1ectr0_sound");
          if (savedTheme === null) setTheme(["minimal", "forest", "winter", "cyberpunk", "tactical", "battle", "sunset"].includes(data.theme) ? data.theme : "neon");
          if (savedSound === null) setSound(data.sound !== false);
        }
      } catch {
        if (!cancelled) notify("Не удалось загрузить настройки с сервера");
      } finally {
        if (!cancelled) setSettingsReady(true);
      }
    }
    loadSettings();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadTwitchStatus() {
      try {
        const response = await fetch(`${API_URL}/api/twitch/status`, { credentials: "include" });
        if (!response.ok) throw new Error("status_failed");
        const data = await response.json();
        if (!cancelled) { setTwitchStatus(data); setTwitchUnavailable(false); }
      } catch {
        if (!cancelled) setTwitchUnavailable(true);
      } finally {
        if (!cancelled) setTwitchLoading(false);
      }
    }
    async function loadDonationAlertsStatus() {
      try {
        const response = await fetch(`${API_URL}/api/twitch/donationalerts/status`, { credentials: "include" });
        if (!response.ok) throw new Error("donationalerts_status_failed");
        const data = await response.json();
        if (!cancelled) setDonationalertsStatus(data);
      } catch {
        if (!cancelled) setDonationalertsStatus({ connected: false, configured: false, user: null });
      } finally {
        if (!cancelled) setDonationalertsLoading(false);
      }
    }
    const params = new URLSearchParams(window.location.search);
    const twitchResult = params.get("twitch");
    const daResult = params.get("donationalerts");
    if (twitchResult === "connected") notify("Аккаунт Twitch успешно подключён");
    if (twitchResult === "failed") notify("Не удалось завершить подключение Twitch");
    if (twitchResult === "state_error") notify("Проверка безопасности Twitch не прошла. Попробуй ещё раз");
    if (twitchResult === "not_configured") notify("Сначала заверши настройку OAuth в Twitch");
    if (daResult === "connected") notify("DonationAlerts успешно подключён");
    if (daResult === "failed") notify("Не удалось подключить DonationAlerts. Проверь настройки приложения.");
    if (daResult === "state_error") notify("Проверка безопасности DonationAlerts не прошла. Попробуй ещё раз");
    if (daResult === "not_configured") notify("Сначала добавь Client Secret DonationAlerts в настройки сервера");
    if (daResult === "twitch_required") notify("Сначала подключи Twitch");
    if (twitchResult || daResult) window.history.replaceState({}, "", window.location.pathname);
    loadTwitchStatus();
    loadDonationAlertsStatus();
    const statusTimer = window.setInterval(() => { loadTwitchStatus(); loadDonationAlertsStatus(); }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(statusTimer);
    };
  }, []);

  useEffect(() => {
    if (page !== "analytics" || !twitchStatus.connected) return;
    let cancelled = false;
    const loadAnalytics = async () => {
      setAnalyticsLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/twitch/analytics?hours=${analyticsHours}`, { credentials: "include" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
        if (!cancelled) { setAnalyticsData(data); setAnalyticsError(""); }
      } catch (error) {
        if (!cancelled) setAnalyticsError(error.message || "Не удалось загрузить аналитику");
      } finally {
        if (!cancelled) setAnalyticsLoading(false);
      }
    };
    loadAnalytics();
    const timer = window.setInterval(loadAnalytics, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [page, twitchStatus.connected, analyticsHours]);

  function connectTwitch() {
    window.location.assign(`${API_URL}/auth/twitch`);
  }

  function connectDonationAlerts() {
    window.location.assign(`${API_URL}/api/twitch/donationalerts/connect`);
  }

  async function addStreamMarker() {
    if (!twitchStatus.connected) return notify("Сначала подключи Twitch");
    setMarkerSaving(true);
    try {
      const response = await fetch(`${API_URL}/api/twitch/markers`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: markerNote, streamTitle: twitchStatus.stream?.title || "",
          gameName: twitchStatus.stream?.gameName || "", viewerCount: twitchStatus.stream?.viewerCount || 0 })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || "Не удалось сохранить момент");
      setStreamMarkers(previous => [data.marker, ...previous].slice(0, 50));
      setMarkerNote("");
      notify("Момент эфира сохранён");
    } catch (error) { notify(error.message || "Не удалось сохранить момент"); }
    finally { setMarkerSaving(false); }
  }

  useEffect(() => {
    if (page !== "moments" || !twitchStatus.connected) return;
    let active = true;
    setMarkersLoading(true);
    fetch(`${API_URL}/api/twitch/markers`, { credentials: "include" })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) throw new Error(data.error || "Не удалось загрузить моменты");
        if (active) setStreamMarkers(Array.isArray(data.markers) ? data.markers : []);
      })
      .catch(error => { if (active) notify(error.message || "Не удалось загрузить моменты"); })
      .finally(() => { if (active) setMarkersLoading(false); });
    return () => { active = false; };
  }, [page, twitchStatus.connected]);

  useEffect(() => {
    if (!twitchStatus.connected) return;
    let cancelled = false;
    const loadMessages = async () => {
      try {
        const response = await fetch(`${API_URL}/api/twitch/messages`, { credentials: "include" });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && data.ok) {
          const incoming = data.messages || [];
          const newest = incoming[0];
          if (newest?.id && lastChatMessageId.current && newest.id !== lastChatMessageId.current && chatAlerts) {
            setChatNotification({ name: newest.name, message: newest.message });
            window.setTimeout(() => setChatNotification(null), 5200);
            if (sound) playAlertSound(chatSound);
          }
          if (newest?.id) lastChatMessageId.current = newest.id;
          setChat(incoming.map(message => ({
            id: message.id,
            name: message.name,
            color: message.color || "#a78bfa",
            message: message.message,
            kind: message.kind || "message",
            time: message.time
          })));
        }
      } catch {
        // Keep the last received messages visible if the network is temporarily unavailable.
      }
    };
    loadMessages();
    const timer = window.setInterval(loadMessages, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [twitchStatus.connected, chatAlerts, sound, chatSound]);

  useEffect(() => {
    if (!donationalertsStatus.connected) return;
    let cancelled = false;
    const mapDonation = item => {
      const parsed = new Date(String(item.time || "").replace(" ", "T"));
      const dateKey = Number.isNaN(parsed.getTime()) ? "" : [parsed.getFullYear(), String(parsed.getMonth() + 1).padStart(2, "0"), String(parsed.getDate()).padStart(2, "0")].join("-");
      return {
        id: item.id,
        name: item.name || "Анонимный зритель",
        message: item.message || "",
        amount: `${item.amount} ${item.currency === "RUB" ? "₽" : item.currency}`,
        numericAmount: Number(item.amount || 0),
        currency: item.currency || "RUB",
        dateKey,
        time: Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
      };
    };
    const loadDonations = async () => {
      try {
        const response = await fetch(`${API_URL}/api/twitch/donationalerts/events`, { credentials: "include" });
        if (!response.ok) {
          if (!cancelled) setDonationalertsEventsStatus(previous => ({ ...previous, connected: false, error: `Сервер вернул HTTP ${response.status}` }));
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        if (!data.ok) {
          setDonationalertsEventsStatus(previous => ({ ...previous, connected: false, error: data.error || "Не удалось получить события донатов" }));
          return;
        }
        setDonationalertsEventsStatus({ connected: Boolean(data.connected), phase: data.phase || "unknown", error: data.error || null });
        const incoming = Array.isArray(data.events) ? data.events : [];
        if (lastDonationId.current === null) {
          lastDonationId.current = incoming[0]?.id || "";
          if (incoming.length) {
            const allMapped = incoming.map(mapDonation);
            setDonations(previous => [...allMapped, ...previous.filter(item => !allMapped.some(next => String(next.id) === String(item.id)))].slice(0, 50));
            const recent = incoming.filter(item => {
              const time = new Date(String(item.time || "").replace(" ", "T")).getTime();
              return Number.isFinite(time) && Date.now() - time >= 0 && Date.now() - time < 15 * 60 * 1000;
            });
            if (recent.length) {
              const newest = recent[0];
              const mappedNewest = mapDonation(newest);
              if (donationAlertsEnabled) {
                setDonationNotification({ name: mappedNewest.name, amount: mappedNewest.amount, message: mappedNewest.message });
                window.setTimeout(() => setDonationNotification(null), 6500);
              }
              if (sound) playAlertSound(donationSound);
            }
          }
        } else if (incoming.length) {
          const previousIndex = incoming.findIndex(item => String(item.id) === String(lastDonationId.current));
          const fresh = lastDonationId.current === ""
            ? incoming
            : previousIndex > 0 ? incoming.slice(0, previousIndex) : [];
          if (fresh.length) {
            const mapped = fresh.map(mapDonation);
            setDonations(previous => [...mapped, ...previous.filter(item => !mapped.some(next => String(next.id) === String(item.id)))].slice(0, 50));
            const newest = fresh[0];
            if (donationAlertsEnabled) {
              setDonationNotification({ name: newest.name || "Анонимный зритель", amount: `${newest.amount} ${newest.currency === "RUB" ? "₽" : newest.currency}`, message: newest.message || "" });
              window.setTimeout(() => setDonationNotification(null), 6500);
            }
            if (sound) playAlertSound(donationSound);
          }
          lastDonationId.current = incoming[0]?.id || lastDonationId.current;
        }
      } catch {
        if (!cancelled) setDonationalertsEventsStatus(previous => ({ ...previous, connected: false, error: "Не удалось связаться с сервером событий DonationAlerts" }));
      }
    };
    loadDonations();
    const timer = window.setInterval(loadDonations, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [donationalertsStatus.connected, sound, donationSound, donationAlertsEnabled]);

  useEffect(() => {
    if (!settingsReady) return;
    const controller = new AbortController();
    async function saveSettings() {
      try {
        const deviceId = getDeviceId();
        const response = await fetch(`${API_URL}/api/settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId, theme, sound }),
          signal: controller.signal
        });
        if (!response.ok) throw new Error("save_failed");
      } catch (error) {
        if (error.name !== "AbortError") notify("Не удалось сохранить настройки");
      }
    }
    saveSettings();
    return () => controller.abort();
  }, [theme, sound, settingsReady]);

  function addTestDonation() {
    const now = new Date();
    const item = { name: "E1ectr0_Fan", amount: "250 ₽", numericAmount: 250, currency: "RUB", dateKey: [now.getFullYear(), String(now.getMonth()+1).padStart(2,"0"), String(now.getDate()).padStart(2,"0")].join("-"), message: "Тестовое уведомление 💜", time: now.toLocaleTimeString("ru-RU", {hour:"2-digit", minute:"2-digit"}) };
    setDonations(prev => [item, ...prev]);
    notify("Добавлен тестовый донат");
    // A test donation is triggered by a click, so unlock audio in the user gesture.
    if (sound) {
      if (donationSound === "custom") {
        playAlertSound("custom");
      } else {
        prepareAlertSound(true).then(ready => {
          if (ready) playAlertSound(donationSound);
          else notify("Не удалось включить звук. Нажми «Проверить звук» и проверь громкость.");
        });
      }
    }
  }

  async function sendChatMessage(message) {
    const text = String(message || "").trim();
    if (!text || chatSending) return;
    if (!twitchStatus.connected) return notify("Подключи Twitch, чтобы писать в чат.");
    setChatSending(true);
    try {
      const response = await fetch(`${API_URL}/api/twitch/chat/send`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || `Не удалось отправить сообщение (HTTP ${response.status})`);
      notify("Сообщение отправлено в Twitch-чат");
      return true;
    } catch (error) { notify(error.message || "Ошибка отправки сообщения"); return false; }
    finally { setChatSending(false); }
  }

  function addTestChat() {
    setChat(prev => [{name:"ConsoleViewer", color:"#a78bfa", message:"Привет! Проверка чата 👋"}, ...prev]);
    notify("Добавлено тестовое сообщение");
  }

  const current = nav.find(n => n[0] === page);
  const PageIcon = current?.[2] || LayoutDashboard;

  if (!twitchLoading && !twitchStatus.connected && !guestPreview) {
    return (
      <div className="welcome-gate">
        <div className="welcome-gate-noise" aria-hidden="true"/>
        <header className="gate-header">
          <div className="gate-brand"><span className="gate-brand-mark"><Crown size={22}/></span><span><b>E1ectr0</b><small>CONSOLE</small></span></div>
          <span className="gate-beta">CREATOR PLATFORM · BETA</span>
        </header>
        <main className="gate-main">
          <section className="gate-copy">
            <span className="gate-kicker"><Radio size={14}/> STREAM CONTROL CENTER</span>
            <h1>Твой стрим.<br/><em>Твои правила.</em></h1>
            <p>Управляй чатом, донатами, уведомлениями и оверлеями в одном месте. Подключи Twitch, чтобы создать личное рабочее пространство.</p>
            <div className="gate-actions">
              <button className="gate-primary" onClick={connectTwitch}><TwitchMark/> Войти через Twitch <ChevronRight size={17}/></button>
              <button className="gate-secondary" onClick={() => setGuestPreview(true)}>Ознакомиться с платформой</button>
              <button className="gate-secondary" onClick={() => { setPage("partner"); setGuestPreview(true); }}>Подать заявку на партнёрство</button>
            </div>
            {twitchUnavailable && <p role="status">Сервер Twitch временно недоступен. Проверяем соединение автоматически; не нужно входить заново.</p>}
            <small className="gate-note">Вход использует авторизацию Twitch. Пароль от Twitch мы не получаем.</small>
          </section>
          <section className="gate-preview" aria-label="Предпросмотр панели управления">
            <div className="gate-preview-top"><span><i/> E1ECTR0 WORKSPACE</span><b>LIVE CONTROL</b></div>
            <div className="gate-preview-title"><small>CREATOR OVERVIEW</small><strong>Всё под контролем.</strong></div>
            <div className="gate-preview-stats"><div><small>ЧАТ</small><b>В реальном времени</b><span>Сообщения Twitch</span></div><div><small>ДОНАТЫ</small><b>Все события</b><span>DonationAlerts</span></div><div><small>ОВЕРЛЕИ</small><b>Твой стиль</b><span>Настройка без ПК</span></div></div>
            <div className="gate-preview-feed"><span className="gate-feed-dot"/><div><b>Твоё пространство готово</b><small>Подключи аккаунт, чтобы начать</small></div><Sparkles size={18}/></div>
          </section>
        </main>
        <footer className="gate-footer"><span>© E1ECTR0 CONSOLE</span><span>Создано для консольных стримеров</span></footer>
      </div>
    );
  }

  return (
    <div className={`app ${theme} edition-${designEdition} layout-${workspaceMode} ${wallpaper ? "has-wallpaper" : ""} ${motion ? "" : "motion-off"}`} style={{"--user-accent":accent}}>
      {theme === "winter" && <div className="snowfall" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div>}
      <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Crown size={24}/></div>
          <div><strong>E1ectr0</strong><span>CONSOLE</span></div>
          <button className="close-menu" onClick={() => setMobileMenu(false)} aria-label="Закрыть меню"><X size={20}/></button>
        </div>
        <div className="side-label">ПАНЕЛЬ СТРИМЕРА</div>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <button key={id} className={`nav-item ${page === id ? "active" : ""}`} onClick={() => {setPage(id); setMobileMenu(false);}}>
              <Icon size={18}/><span>{label}</span>{page === id && <ChevronRight className="nav-chevron" size={16}/>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection-dot"><span/> {settingsReady ? "Настройки синхронизируются" : "Загрузка настроек…"}</div>
          <p>Параметры оформления сохраняются в базе данных.</p>
        </div>
      </aside>

      {mobileMenu && <button className="scrim" onClick={() => setMobileMenu(false)} aria-label="Закрыть меню"/>}

      <main className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileMenu(true)} aria-label="Открыть меню"><Menu/></button>
          <div className="breadcrumb"><span>Рабочее пространство</span><b>/</b><strong>{current?.[1]}</strong></div>
          <div className="top-right">
            <div className="workspace-switch edition-switch" aria-label="Три варианта оформления">
              <button className={designEdition === "gaming" ? "selected" : ""} onClick={() => setDesignEdition("gaming")} title="Игровое оформление">Gaming</button>
              <button className={designEdition === "pro" ? "selected" : ""} onClick={() => setDesignEdition("pro")} title="Профессиональное оформление">Pro</button>
              <button className={designEdition === "minimal" ? "selected" : ""} onClick={() => setDesignEdition("minimal")} title="Минималистичное оформление">Minimal</button>
            </div>
            {!twitchStatus.connected && <button className="guest-login-button" onClick={connectTwitch}>Войти через Twitch</button>}
            <span className="status-pill"><i/> {twitchStatus.connected ? "АККАУНТ" : "ДЕМО"}</span>
            <div className="avatar">{twitchStatus.connected ? String(twitchStatus.user?.displayName || twitchStatus.user?.login || "E").slice(0,1).toUpperCase() : "G"}</div>
          </div>
        </header>

        <div className="content">
          {twitchUnavailable && <p role="status">Нет связи с сервером Twitch. Повторяем подключение автоматически.</p>}
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><Sparkles size={14}/> E1ECTR0 CREATOR HUB · VERSION 0.6.0</div>
              <h1>{page === "overview" ? "Привет, E1ectr0!" : current?.[1]}</h1>
              <p className="muted">{page === "overview" ? "Твоя панель управления стримом — всё важное в одном месте." : pageDescription(page)}</p>
            </div>
            <div className={`stream-state ${twitchStatus?.stream?.isLive ? "is-live" : ""}`}><span className="state-dot"/> {twitchStatus?.stream?.isLive ? `В ЭФИРЕ · ${Number(twitchStatus.stream.viewerCount || 0).toLocaleString("ru-RU")} зрителей` : twitchStatus?.stream?.error ? "Статус эфира недоступен" : "Сейчас не в эфире"}</div>
          </div>

          {page === "moments" && <MomentsPage markers={streamMarkers} loading={markersLoading} note={markerNote} setNote={setMarkerNote} onAdd={addStreamMarker} saving={markerSaving} twitchStatus={twitchStatus}/>}
          {page === "analytics" && <AnalyticsPage data={analyticsData} loading={analyticsLoading} error={analyticsError} hours={analyticsHours} setHours={setAnalyticsHours} connected={twitchStatus.connected}/>}
          {page === "overview" && <Overview donations={donations} chat={chat} twitchStatus={twitchStatus} donationalertsStatus={donationalertsStatus} onDonation={addTestDonation} onChat={addTestChat} sound={sound} setSound={setSound} setPage={setPage}/> }
          {page === "donations" && <Donations donations={donations} onTest={addTestDonation}/>}
          {page === "chat" && <Chat chat={chat} onTest={addTestChat} onSend={sendChatMessage} sending={chatSending} connected={twitchStatus.connected}/>}
          {page === "alerts" && <Alerts sound={sound} setSound={setSound} onTestSound={testAlertSound} chatAlerts={chatAlerts} setChatAlerts={setChatAlerts} donationAlertsEnabled={donationAlertsEnabled} setDonationAlertsEnabled={setDonationAlertsEnabled} chatSound={chatSound} setChatSound={setChatSound} donationSound={donationSound} setDonationSound={setDonationSound} soundVolume={soundVolume} setSoundVolume={setSoundVolume} customSound={customSound} onUploadSound={importCustomSound} onRemoveSound={()=>{localStorage.removeItem("e1ectr0_custom_sound");setCustomSound(null);if(chatSound==="custom")setChatSound("arcade");if(donationSound==="custom")setDonationSound("bright");}} onTest={addTestDonation}/>}
          {page === "overlays" && <OverlayStudio config={overlayConfig} setConfig={setOverlayConfig} demo={overlayDemo} setDemo={setOverlayDemo} chat={chat} donations={donations} onNotify={notify}/> }\n          {page === "appearance" && <Appearance theme={theme} setTheme={setTheme} accent={accent} setAccent={setAccent} wallpaper={wallpaper} setWallpaper={setWallpaper} motion={motion} setMotion={setMotion} overlayConfig={overlayConfig} setOverlayConfig={setOverlayConfig} deviceId={getDeviceId()} twitchConnected={twitchStatus.connected} twitchLogin={twitchStatus.user?.login}/>}
          {page === "settings" && <SettingsPage notify={notify} twitchStatus={twitchStatus} twitchLoading={twitchLoading} onConnectTwitch={connectTwitch} donationalertsStatus={donationalertsStatus} donationalertsLoading={donationalertsLoading} donationalertsEventsStatus={donationalertsEventsStatus} onConnectDonationAlerts={connectDonationAlerts}/>}
          {page === "updates" && <UpdatesPage/>}
          {page === "partner" && <PartnerApplicationPage/>}
          <footer>© 2026 E1ectr0 Console <span>Создано для консольных стримеров</span></footer>
        </div>
      </main>
      {toast && <div className="toast"><CheckCircle2 size={17}/>{toast}</div>}
      {chatNotification && <div className="game-alert" role="status">
        <div className="game-alert-top"><span className="game-alert-dot"/> LIVE CHAT <span className="game-alert-tag">TWITCH</span></div>
        <strong>{chatNotification.name}</strong>
        <p>{chatNotification.message}</p>
      </div>}
      {donationNotification && <div className="game-alert donation-game-alert" role="status">
        <div className="game-alert-top"><span className="game-alert-dot"/> НОВЫЙ ДОНАТ <span className="game-alert-tag">DONATIONALERTS</span></div>
        <strong>{donationNotification.name}</strong>
        <b>{donationNotification.amount}</b>
        {donationNotification.message && <p>{donationNotification.message}</p>}
      </div>}
    </div>
  );
}

function pageDescription(page) {
  return ({
    donations:"Все поступившие донаты и тестовые события.",
    chat:"Сообщения зрителей из подключённого Twitch-чата.",
    alerts:"Настрой уведомления, звук и предпросмотр.",
    overlays:"Собери собственный стиль уведомлений для трансляции.",
    appearance:"Выбери внешний вид своей панели.",
    settings:"Подключения и параметры проекта.",
    updates:"История новых функций и улучшений E1ectr0 Console.",
    analytics:"Статистика зрителей и динамика аудитории твоих эфиров.",
    partner:"Подай заявку, чтобы стать партнёром E1ectr0 Console."
  })[page];
}

function Stat({label, value, note, icon:Icon, color}) {
  return <div className="stat-card"><div className={`stat-icon ${color}`}><Icon size={19}/></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}

function Overview({donations, chat, twitchStatus, donationalertsStatus, onDonation, onChat, sound, setSound, setPage}) {
  const now = new Date();
  const todayKey = [now.getFullYear(), String(now.getMonth()+1).padStart(2,"0"), String(now.getDate()).padStart(2,"0")].join("-");
  const todayDonations = donations.filter(item => item.dateKey === todayKey);
  const todayRub = todayDonations.filter(item => item.currency === "RUB" || !item.currency).reduce((sum,item) => sum + Number(item.numericAmount || 0), 0);
  const integrationsOnline = Number(Boolean(twitchStatus?.connected)) + Number(Boolean(donationalertsStatus?.connected));
  return <>
    <section className="hero-panel">
      <div className="hero-copy">
        <div className="hero-kicker"><span className="hero-live-dot"/> {twitchStatus?.stream?.isLive ? "LIVE · TWITCH CONNECTED" : "YOUR STREAM. YOUR CONTROL."}</div>
        <h2>Твой эфир.<br/><em>Твои правила.</em></h2>
        <p>{twitchStatus?.stream?.isLive ? `Ты в эфире${twitchStatus.stream.title ? `: «${twitchStatus.stream.title}»` : ""}. Следи за зрителями, чатом и поддержкой в одном месте.` : "Всё, что происходит на стриме, собрано в одной стильной консоли."}</p>
        <div className="hero-actions"><button className="primary-button" onClick={() => setPage("settings")}><Link2 size={16}/> Управление подключениями</button><button className="hero-quiet" onClick={() => setPage("alerts")}><Volume2 size={16}/> Настроить звук</button></div>
      </div>
      <div className="hero-orbit"><div className="orbit-ring orbit-ring-one"/><div className="orbit-ring orbit-ring-two"/><div className="orbit-core"><Crown size={34}/><span>E1</span></div><div className="orbit-chip chip-top"><Radio size={13}/> CONSOLE</div><div className="orbit-chip chip-bottom"><Sparkles size={13}/> CREATOR HUB</div></div>
      <div className="hero-footer"><span><i className={twitchStatus?.stream?.isLive ? "hero-dot online" : "hero-dot"}/>{twitchStatus?.stream?.isLive ? `LIVE · ${Number(twitchStatus.stream.viewerCount || 0).toLocaleString("ru-RU")} зрителей` : `${integrationsOnline}/2 сервиса подключено`}</span><span>{twitchStatus?.stream?.isLive ? `${twitchStatus.stream.gameName || "TWITCH"} · ` : ""}E1ECTR0 CONSOLE <b>·</b> CONTROL CENTER</span></div>
    </section>
    <div className="stats-grid">
      <Stat label="Донаты сегодня" value={todayDonations.length} note={`Сумма: ${todayRub.toLocaleString("ru-RU")} ₽ · за сегодня`} icon={Heart} color="purple"/>
      <Stat label="Всего донатов" value={donations.length} note="Сохранено в истории" icon={CircleDollarSign} color="blue"/>
      <Stat label="Зрители сейчас" value={twitchStatus?.stream?.isLive ? Number(twitchStatus.stream.viewerCount || 0).toLocaleString("ru-RU") : "—"} note={twitchStatus?.stream?.isLive ? "Смотрят трансляцию" : "Появятся во время эфира"} icon={Radio} color="pink"/>
      <Stat label="Сообщения чата" value={chat.length} note="Последние полученные сообщения" icon={MessageCircle} color="blue"/>
      <Stat label="Подключения" value={`${integrationsOnline}/2`} note={integrationsOnline === 2 ? "Все сервисы на связи" : "Проверь раздел подключений"} icon={Activity} color="green"/>
    </div>
    <div className="quick-actions">
      <button className="primary-button" onClick={onDonation}><CircleDollarSign size={17}/> Тестовый донат</button>
      <button className="secondary-button" onClick={onChat}><MessageCircle size={17}/> Тестовое сообщение</button>
      <button className="secondary-button sound-button" onClick={() => setSound(!sound)}>{sound ? <Volume2 size={17}/> : <VolumeX size={17}/>} Звук {sound ? "включён" : "выключен"}</button>
    </div>
    <section className="connection-hub">
      <div className="connection-hub-heading">
        <div><div className="eyebrow"><Activity size={13}/> SYSTEM STATUS</div><h2>Центр подключений</h2><p>Все сервисы трансляции — под контролем.</p></div>
        <button className="text-button" onClick={() => setPage("settings")}>Настроить <ChevronRight size={15}/></button>
      </div>
      <div className="connection-hub-grid">
        <button className={`connection-tile ${twitchStatus?.connected ? "is-connected" : ""}`} onClick={() => setPage("settings")}>
          <span className="connection-tile-icon twitch"><Radio size={19}/></span>
          <span className="connection-tile-copy"><strong>Twitch</strong><small>{twitchStatus?.connected ? (twitchStatus?.user?.displayName || twitchStatus?.user?.login || "Аккаунт подключён") : "Чат и данные трансляции"}</small></span>
          <span className="connection-tile-state"><i/>{twitchStatus?.connected ? "Подключён" : "Подключить"}</span>
          <ChevronRight className="connection-tile-arrow" size={16}/>
        </button>
        <button className={`connection-tile ${donationalertsStatus?.connected ? "is-connected" : ""}`} onClick={() => setPage("settings")}>
          <span className="connection-tile-icon donations"><Heart size={19}/></span>
          <span className="connection-tile-copy"><strong>DonationAlerts</strong><small>{donationalertsStatus?.connected ? (donationalertsStatus?.user?.name || "Получение донатов включено") : "Донаты и уведомления"}</small></span>
          <span className="connection-tile-state"><i/>{donationalertsStatus?.connected ? "Подключён" : "Подключить"}</span>
          <ChevronRight className="connection-tile-arrow" size={16}/>
        </button>
      </div>
      <div className="control-shortcuts">
        <button onClick={() => setPage("overlays")}><Sparkles size={15}/> Студия оверлеев</button>
        <button onClick={() => setPage("alerts")}><Volume2 size={15}/> Звуки и уведомления</button>
        <button onClick={() => setPage("chat")}><MessageCircle size={15}/> Управление чатом</button>
      </div>
    </section>
    <ActivityWidget chat={chat} donations={donations} setPage={setPage}/>
    <div className="two-columns">
      <section className="panel">
        <div className="panel-heading"><div><h2>Последние донаты</h2><p>Недавняя поддержка зрителей</p></div><button className="text-button" onClick={() => setPage("donations")}>Все <ChevronRight size={15}/></button></div>
        <div className="event-list">{donations.slice(0,3).map((d,i)=><div className="event-row" key={i}><div className="event-avatar"><Heart size={16}/></div><div className="event-info"><strong>{d.name}</strong><span>{d.message}</span></div><div className="event-meta"><b>{d.amount}</b><small>{d.time}</small></div></div>)}</div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Последние сообщения</h2><p>Активность Twitch-чата</p></div><button className="text-button" onClick={() => setPage("chat")}>Открыть <ChevronRight size={15}/></button></div>
        <div className="chat-list">{chat.slice(0,4).map((m,i)=><div className="chat-row" key={i}><strong style={{color:m.color}}>{m.name}</strong><span>{m.message}</span></div>)}</div>
      </section>
    </div>
    <div className="notice"><div className="notice-icon"><Radio size={19}/></div><div><strong>Подключения E1ectr0 Console</strong><p>Twitch-чат работает в реальном времени. Донаты поступают из DonationAlerts в реальном времени.</p></div></div>
  </>;
}

function AnalyticsPage({data, loading, error, hours, setHours, connected}) {
  const samples = data?.samples || [];
  const summary = data?.summary || {};
  const width = 760, height = 220, pad = 24;
  const max = Math.max(1, ...samples.map(item => item.viewerCount));
  const points = samples.map((item, index) => {
    const x = samples.length < 2 ? width / 2 : pad + (index / (samples.length - 1)) * (width - pad * 2);
    const y = height - pad - (item.viewerCount / max) * (height - pad * 2);
    return {x, y, item};
  });
  const line = points.map(point => `${point.x},${point.y}`).join(" ");
  const firstTime = samples[0]?.sampledAt ? new Date(samples[0].sampledAt).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}) : "";
  const lastTime = samples.at(-1)?.sampledAt ? new Date(samples.at(-1).sampledAt).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}) : "";
  return <div className="analytics-page">
    <section className="analytics-hero panel">
      <div><div className="eyebrow"><TrendingUp size={14}/> CREATOR ANALYTICS</div><h2>Аудитория в движении</h2><p>История зрителей записывается автоматически, пока панель подключена к Twitch.</p></div>
      <div className="analytics-range">{[[1,"1 час"],[24,"24 часа"],[168,"7 дней"]].map(([value,label])=><button key={value} className={hours===value?"selected":""} onClick={()=>setHours(value)}>{label}</button>)}</div>
    </section>
    {!connected ? <div className="empty-state">Сначала подключи Twitch в разделе «Настройки», чтобы собирать статистику.</div> : <>
      <div className="analytics-stats">
        <Stat label="Пик зрителей" value={summary.peakViewers ?? "—"} note="Максимум за выбранный период" icon={Crown} color="purple"/>
        <Stat label="Среднее зрителей" value={summary.averageViewers ?? "—"} note="Среднее по сохранённым замерам" icon={Users} color="blue"/>
        <Stat label="Последний замер" value={summary.latestViewers ?? "—"} note="Последнее значение Twitch" icon={Eye} color="green"/>
        <Stat label="Замеры" value={summary.sampleCount ?? 0} note="Один замер примерно в минуту" icon={Activity} color="pink"/>
      </div>
      <section className="panel analytics-chart-panel">
        <div className="panel-heading"><div><h2>Динамика зрителей</h2><p>{hours===1?"Последний час":hours===24?"Последние 24 часа":"Последние 7 дней"}</p></div><span className="activity-count">{samples.length} точек</span></div>
        {loading && !data ? <div className="empty-state">Загружаю статистику…</div> : error ? <div className="empty-state">{error}</div> : samples.length ? <>
          <div className="analytics-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="График количества зрителей">
            {[0,1,2,3].map(n=><g key={n}><line x1={pad} x2={width-pad} y1={pad+n*(height-pad*2)/3} y2={pad+n*(height-pad*2)/3} stroke="rgba(170,160,205,.16)" strokeDasharray="4 6"/><text x={pad} y={pad+n*(height-pad*2)/3-6} fill="#89839f" fontSize="10">{Math.round(max*(1-n/3))}</text></g>)}
            {samples.length>1 && <polygon points={`${pad},${height-pad} ${line} ${width-pad},${height-pad}`} fill="rgba(139,92,246,.13)"/>}
            {samples.length>1 && <polyline points={line} fill="none" stroke="#a78bfa" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>}
            {points.length===1 && <circle cx={points[0].x} cy={points[0].y} r="5" fill="#a78bfa"/>}
            {points.length>1 && <circle cx={points.at(-1).x} cy={points.at(-1).y} r="5" fill="#65e5b3" stroke="#101323" strokeWidth="3"/>}
          </svg></div>
          <div className="chart-axis"><span>{firstTime}</span><span>{lastTime}</span></div>
        </> : <div className="empty-state">{loading?"Загружаю статистику…":"Пока нет замеров. Оставь панель открытой во время эфира — график начнёт собираться автоматически."}</div>}
      </section>
      <p className="analytics-footnote">Важно: замеры сохраняются, когда сервер получает статус Twitch от открытой панели. Это не официальная статистика Twitch по уникальным зрителям.</p>
    </>}
  </div>;
}

function ActivityWidget({chat, donations, setPage}) {
  const [filter, setFilter] = useState("all");
  const items = [
    ...chat.slice(0, 10).map((m, i) => ({key: `chat-${m.id || i}`, type: "chat", name: m.name, text: m.message, time: m.time})),
    ...donations.slice(0, 10).map((d, i) => ({key: `donation-${d.id || i}`, type: "donation", name: d.name, text: `${d.amount || ""} ${d.message || ""}`.trim(), time: d.time}))
  ].sort((a,b) => String(b.time || "").localeCompare(String(a.time || "")));
  const visible = items.filter(item => filter === "all" || item.type === filter).slice(0, 6);
  return <section className="panel activity-widget">
    <div className="panel-heading"><div><h2>Пульс трансляции</h2><p>Последние события твоего канала</p></div><span className="activity-count">{items.length} событий</span></div>
    <div className="activity-tabs">
      <button className={filter === "all" ? "selected" : ""} onClick={() => setFilter("all")}>Все</button>
      <button className={filter === "chat" ? "selected" : ""} onClick={() => setFilter("chat")}>Чат</button>
      <button className={filter === "donation" ? "selected" : ""} onClick={() => setFilter("donation")}>Донаты</button>
    </div>
    <div className="activity-stream">{visible.length ? visible.map(item => <button className="activity-item" key={item.key} onClick={() => setPage(item.type === "chat" ? "chat" : "donations")}>
      <span className={`activity-type ${item.type}`}>{item.type === "chat" ? <MessageCircle size={15}/> : <Heart size={15}/>}</span>
      <span className="activity-copy"><b>{item.name || "Зритель"}</b><small>{item.text || (item.type === "chat" ? "Сообщение в чате" : "Поддержка канала")}</small></span>
      <time>{item.time || "сейчас"}</time><ChevronRight size={14}/>
    </button>) : <div className="empty-state">Пока тихо. Новые сообщения и донаты появятся здесь автоматически.</div>}</div>
  </section>;
}
function Donations({donations, onTest}) {
  return <section className="panel full-panel"><div className="panel-heading"><div><h2>История донатов</h2><p>Поступления из подключённого DonationAlerts</p></div><button className="primary-button small" onClick={onTest}>+ Тестовый донат</button></div>
    {donations.length ? donations.map((d,i)=><div className="event-row large" key={i}><div className="event-avatar"><Heart size={16}/></div><div className="event-info"><strong>{d.name}</strong><span>{d.message}</span></div><div className="event-meta"><b>{d.amount}</b><small>{d.time}</small></div></div>) : <div className="empty-state">Пока нет донатов. Новые события появятся здесь автоматически.</div>}
  </section>;
}

function Chat({chat, onTest, onSend, sending, connected}) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const messages = chat.filter(m => {
    const kind = m.kind || "message";
    const matches = filter === "all" || (filter === "deleted" ? kind === "deleted" || kind === "moderation" : kind === filter);
    const query = search.trim().toLowerCase();
    return matches && (!query || String(m.name + " " + m.message).toLowerCase().includes(query));
  });
  const count = kind => chat.filter(m => (m.kind || "message") === kind).length;
  function exportHistory(format) {
    const rows = messages.map(m => ({
      time: m.time || "",
      author: m.name || "",
      type: m.kind || "message",
      message: m.message || ""
    }));
    const stamp = new Date().toISOString().slice(0, 10);
    let blob;
    let filename;
    if (format === "json") {
      blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), count: rows.length, messages: rows }, null, 2)], { type: "application/json;charset=utf-8" });
      filename = `e1ectr0-chat-${stamp}.json`;
    } else {
      const safe = value => {
        const text = String(value ?? "");
        const protectedText = /^[=+@\\-\\t\\r]/.test(text) ? "'" + text : text;
        return '"' + protectedText.replace(/"/g, '""') + '"';
      };
      const csv = [["Время","Автор","Тип","Сообщение"], ...rows.map(row => [row.time,row.author,row.type,row.message])]
        .map(row => row.map(safe).join(";")).join("\\r\\n");
      blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8" });
      filename = `e1ectr0-chat-${stamp}.csv`;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  async function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    const sent = await onSend(text);
    if (sent) setDraft("");
  }
  return <section className="panel full-panel chat-manager">
    <div className="panel-heading"><div><h2>Центр сообщений</h2><p>Читай и отправляй сообщения прямо из E1ectr0 Console</p></div><button className="primary-button small" onClick={onTest}>+ Тестовое сообщение</button></div>
    <div className="chat-manager-stats">
      <div><b>{count("message")}</b><span>Сообщений</span></div>
      <div><b>{count("deleted")}</b><span>Удалено</span></div>
      <div><b>{count("moderation")}</b><span>Модерация</span></div>
    </div>
    <form className="chat-composer" onSubmit={submit}>
      <div className="chat-composer-heading"><span className={connected ? "chat-online" : "chat-offline"}/><b>{connected ? "Отправка в Twitch-чат" : "Сначала подключи Twitch"}</b><small>{draft.length}/500</small></div>
      <textarea value={draft} onChange={event=>setDraft(event.target.value.slice(0,500))} maxLength={500} rows={2} placeholder={connected ? "Напиши сообщение зрителям…" : "Авторизуй Twitch, чтобы писать в чат."} disabled={!connected || sending}/>
      <div className="chat-composer-footer"><small>Сообщение отправится от имени подключённого Twitch-аккаунта.</small><button className="primary-button small" type="submit" disabled={!connected || !draft.trim() || sending}><Send size={14}/>{sending ? "Отправляем…" : "Отправить"}</button></div>
    </form>
    <div className="chat-toolbar">
      <div className="chat-filters">
        {[[ "all","Все" ],[ "message","Сообщения" ],[ "deleted","Удалённые" ],[ "moderation","Модерация" ]].map(([value,label])=><button type="button" key={value} className={filter===value?"selected":""} onClick={()=>setFilter(value)}>{label}</button>)}
      </div>
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Поиск по автору или тексту…"/>
      <div className="chat-export-actions">
        <button type="button" className="secondary-button small" onClick={()=>exportHistory("csv")} disabled={!messages.length}>Экспорт CSV</button>
        <button type="button" className="secondary-button small" onClick={()=>exportHistory("json")} disabled={!messages.length}>Экспорт JSON</button>
      </div>
    </div>
    <div className="chat-feed">{messages.length ? messages.map((m,i)=><div className={"chat-bubble " + ((m.kind==="deleted"||m.kind==="moderation")?"chat-removed":"")} key={m.id || i}>
      <div className="chat-message-head"><strong style={{color:m.color}}>{m.name}</strong><span className={"chat-kind "+(m.kind||"message")}>{m.kind==="deleted"?"УДАЛЕНО":m.kind==="moderation"?"МОДЕРАЦИЯ":"СООБЩЕНИЕ"}</span><time>{m.time ? new Date(m.time).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}) : ""}</time></div>
      <span>{m.message}</span><small>{m.kind==="deleted"?"Сообщение удалено в Twitch":m.kind==="moderation"?"Событие модерации Twitch":"Получено из Twitch"}</small>
    </div>) : <div className="empty-state">По этому фильтру сообщений пока нет.</div>}</div>
    <p className="safe-note">Экспорт сохраняет сообщения, которые сейчас загружены и проходят выбранный фильтр. Долговременное хранение истории потребует обновления API.</p>
  </section>;
}

function Alerts({sound, setSound, onTestSound, chatAlerts, setChatAlerts, donationAlertsEnabled, setDonationAlertsEnabled, chatSound, setChatSound, donationSound, setDonationSound, soundVolume, setSoundVolume, customSound, onUploadSound, onRemoveSound, onTest}) {
  const soundOptions = [{value:"arcade",label:"Arcade — игровой сигнал"},{value:"bright",label:"Bright — яркий двойной сигнал"},{value:"pulse",label:"Pulse — электронный пульс"},{value:"retro",label:"Retro — 8-bit"},{value:"soft",label:"Soft — мягкий сигнал"},...(customSound?[{value:"custom",label:"Мой звук — "+customSound.name}]:[])];
  return <div className="two-columns">
    <section className="panel"><div className="panel-heading"><div><h2>Настройки уведомлений</h2><p>Управление событиями</p></div><Bell size={20} className="heading-icon"/></div>
      <label className="toggle-row"><span><b>Звук уведомлений</b><small>Воспроизводить звук при новом событии</small></span><input type="checkbox" checked={sound} onChange={e=>setSound(e.target.checked)}/></label>
      <label className="toggle-row"><span><b>Уведомления о донатах</b><small>Показывать новые поступления</small></span><input type="checkbox" checked={donationAlertsEnabled} onChange={e=>setDonationAlertsEnabled(e.target.checked)}/></label>
      <label className="toggle-row"><span><b>Сообщения чата</b><small>Показывать новые сообщения</small></span><input type="checkbox" checked={chatAlerts} onChange={e=>setChatAlerts(e.target.checked)}/></label>
      <div className="sound-studio">
        <div className="sound-studio-title"><Volume2 size={17}/><div><b>Звуковая студия</b><small>Выбери сигнал для каждого события</small></div></div>
        <label className="sound-field"><span>Звук сообщения чата</span><select value={chatSound} onChange={e=>setChatSound(e.target.value)}>{soundOptions.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        <button className="secondary-button sound-preview-button" onClick={()=>onTestSound(chatSound)}><Volume2 size={15}/> Прослушать звук чата</button>
        <label className="sound-field"><span>Звук доната</span><select value={donationSound} onChange={e=>setDonationSound(e.target.value)}>{soundOptions.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        <button className="secondary-button sound-preview-button" onClick={()=>onTestSound(donationSound)}><Volume2 size={15}/> Прослушать звук доната</button>
        <label className="volume-field"><span>Громкость <b>{soundVolume}%</b></span><input type="range" min="0" max="100" value={soundVolume} onChange={e=>setSoundVolume(Number(e.target.value))}/></label>
        <div className="custom-sound-row"><div><b>Свой звук</b><small>{customSound ? "Загружен: "+customSound.name : "MP3, WAV, OGG и другие аудиофайлы · до 1,5 МБ"}</small></div><label className="secondary-button upload-sound-button">Загрузить<input type="file" accept="audio/*" onChange={e=>{onUploadSound(e.target.files?.[0]);e.target.value="";}}/></label></div>
        {customSound && <button className="remove-sound-button" onClick={onRemoveSound}>Удалить свой звук</button>}
      </div>
      <div className="alert-actions"><button className="primary-button" onClick={()=>onTestSound(chatSound)}><Volume2 size={17}/> Проверить звук</button><button className="secondary-button" onClick={onTest}><Bell size={17}/> Тестовый донат</button></div>
    </section>
    <section className="panel preview-panel"><div className="panel-heading"><div><h2>Предпросмотр</h2><p>Так будет выглядеть событие</p></div></div><div className="alert-preview"><div className="preview-crown"><Crown/></div><span className="preview-kicker">НОВАЯ ПОДДЕРЖКА</span><strong>DarkPhoenix</strong><b>задонатил 500 ₽</b><p>Спасибо за классный стрим! 💜</p></div><p className="preview-caption">Это только предпросмотр в панели, не оверлей в эфире.</p></section>
  </div>;
}


function OverlayStudio({config,setConfig,demo,setDemo,chat,donations,onNotify}) {
  const [publicToken,setPublicToken] = useState("");
  const [syncReady,setSyncReady] = useState(false);
  const [syncState,setSyncState] = useState("Загружаем настройки с сервера…");
  const overlayUrl = publicToken ? window.location.origin + "/overlay.html?token=" + encodeURIComponent(publicToken) : "";
  useEffect(() => {
    let active = true;
    fetch(API_URL + "/api/twitch/overlay/config", {credentials:"include"})
      .then(async response => { if(!response.ok) throw new Error(response.status===401?"Сначала подключи Twitch в настройках.":"Не удалось получить ссылку оверлея."); return response.json(); })
      .then(data => { if(!active)return; setPublicToken(data.token); if(data.config)setConfig(prev=>({...prev,...data.config})); setSyncReady(true); setSyncState("Настройки загружены"); })
      .catch(error => { if(active){setSyncReady(false);setSyncState(error.message);} });
    return () => {active=false;};
  }, []);
  useEffect(() => {
    if(!syncReady || !publicToken)return;
    const timer=setTimeout(()=>{
      fetch(API_URL + "/api/twitch/overlay/config", {method:"PUT",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({config})})
        .then(response=>{if(!response.ok)throw new Error("Сохранение не удалось");setSyncState("Сохранено на сервере");})
        .catch(()=>setSyncState("Не удалось сохранить — проверь подключение Twitch"));
    },450);
    return ()=>clearTimeout(timer);
  },[config,syncReady,publicToken]);
  const update = (key,value) => setConfig(prev => ({...prev,[key]:value}));
  const sample = demo === "chat"
    ? {label:"TWITCH CHAT",name:chat[0]?.name || "ConsoleViewer",text:chat[0]?.message || "Всем привет! Отличный стрим 💜",amount:""}
    : {label:"НОВЫЙ ДОНАТ",name:donations[0]?.name || "DarkPhoenix",text:donations[0]?.message || "Спасибо за классный стрим!",amount:donations[0]?.amount || "500 ₽"};
  const positionClass = config.position || "bottom-right";
  const scale = Number(config.scale || 100);
  return <div className="overlay-studio">
    <section className="panel overlay-controls">
      <div className="panel-heading"><div><h2>Настройка оверлея</h2><p>Параметры сохраняются на этом устройстве автоматически</p></div><Sparkles size={20} className="heading-icon"/></div>
      <label className="overlay-field"><span>Стиль уведомления</span><select value={config.template} onChange={e=>update("template",e.target.value)}><option value="neon">Neon Gaming</option><option value="minimal">Minimal Glass</option><option value="arcade">Arcade Frame</option><option value="glass">Crystal Glass</option><option value="holo">Hologram</option><option value="compact">Compact HUD</option></select></label>
      <label className="overlay-field"><span>Расположение</span><select value={config.position} onChange={e=>update("position",e.target.value)}><option value="top-left">Сверху слева</option><option value="top-center">Сверху по центру</option><option value="top-right">Сверху справа</option><option value="bottom-left">Снизу слева</option><option value="bottom-center">Снизу по центру</option><option value="bottom-right">Снизу справа</option></select></label>
      <label className="overlay-field"><span>Масштаб <b>{scale}%</b></span><input type="range" min="70" max="140" step="5" value={scale} onChange={e=>update("scale",Number(e.target.value))}/></label>
      <label className="overlay-field"><span>Длительность показа <b>{config.duration} сек.</b></span><input type="range" min="3" max="15" value={config.duration} onChange={e=>update("duration",Number(e.target.value))}/></label>
      <label className="overlay-field"><span>Акцентный цвет</span><div className="overlay-color-row"><input type="color" value={config.accent} onChange={e=>update("accent",e.target.value)}/><code>{config.accent}</code><button className="text-button" onClick={()=>update("accent","#a78bfa")}>Сбросить</button></div></label>
      <div className="overlay-switches">
        <label className="toggle-row"><span><b>Оповещения о донатах</b><small>Показывать поддержку зрителей</small></span><input type="checkbox" checked={config.donations} onChange={e=>update("donations",e.target.checked)}/></label>
        <label className="toggle-row"><span><b>Оповещения чата</b><small>Показывать новые сообщения</small></span><input type="checkbox" checked={config.chat} onChange={e=>update("chat",e.target.checked)}/></label>
      </div>
      <div className="overlay-detail-switches">
        <label className="toggle-row"><span><b>Сумма доната</b><small>Показывать размер поддержки</small></span><input type="checkbox" checked={config.showAmount!==false} onChange={e=>update("showAmount",e.target.checked)}/></label>
        <label className="toggle-row"><span><b>Текст сообщения</b><small>Показывать текст доната или чата</small></span><input type="checkbox" checked={config.showMessage!==false} onChange={e=>update("showMessage",e.target.checked)}/></label>
        <label className="toggle-row"><span><b>Имя автора чата</b><small>Показывать ник рядом с сообщением</small></span><input type="checkbox" checked={config.showChatName!==false} onChange={e=>update("showChatName",e.target.checked)}/></label>
      </div>
      <div className="overlay-test-actions"><button className="primary-button" onClick={()=>{setDemo("donation");onNotify("Тест доната показан в предпросмотре");}}><Heart size={16}/> Тест доната</button><button className="secondary-button" onClick={()=>{setDemo("chat");onNotify("Тест чата показан в предпросмотре");}}><MessageCircle size={16}/> Тест чата</button></div>
      <div className="public-overlay-box"><div><b>Публичная ссылка оверлея</b><small>{syncState}</small></div>{overlayUrl ? <><input readOnly value={overlayUrl}/><button className="secondary-button" onClick={()=>{navigator.clipboard?.writeText(overlayUrl).then(()=>onNotify("Ссылка оверлея скопирована")).catch(()=>onNotify("Не удалось скопировать ссылку"));}}>Копировать ссылку</button></> : <p className="safe-note">Подключи Twitch в разделе «Настройки», чтобы создать личную ссылку.</p>}</div><p className="safe-note">Ссылка открывает прозрачную страницу с уведомлениями. Не публикуй её открыто: любой, у кого есть ссылка, сможет просматривать события оверлея.</p>
    </section>
    <section className="panel overlay-preview-panel">
      <div className="panel-heading"><div><h2>Живой предпросмотр</h2><p>Проверь расположение и читаемость уведомления</p></div><span className="tag online">PREVIEW</span></div>
      <div className={"overlay-stage "+positionClass}>
        <div className={"overlay-sample "+config.template} style={{"--overlay-accent":config.accent,"--overlay-scale":scale/100}}>
          <div className="overlay-sample-kicker"><span className="overlay-live-dot"/>{sample.label}</div>
          <strong className={demo==="chat"&&config.showChatName===false?"hidden":""}>{sample.name}</strong>
          {sample.amount && config.showAmount!==false && <b>{sample.amount}</b>}
          <p className={config.showMessage===false?"hidden":""}>{sample.text}</p>
          <div className="overlay-progress"><span style={{animationDuration:config.duration+"s"}}/></div>
        </div>
        <div className="overlay-stage-watermark">E1ECTR0 · LIVE PREVIEW</div>
      </div>
      <div className="overlay-preview-foot"><span>Позиция: {({ "top-left":"сверху слева","top-center":"сверху по центру","top-right":"сверху справа","bottom-left":"снизу слева","bottom-center":"снизу по центру","bottom-right":"снизу справа"})[positionClass]}</span><span>{config.duration} сек. · {scale}%</span></div>
    </section>
  </div>;
}

function Appearance({theme, setTheme, accent, setAccent, wallpaper, setWallpaper, motion, setMotion, overlayConfig, setOverlayConfig, deviceId, twitchConnected, twitchLogin}) {
  const themes = [
    ["neon","Neon Gaming","Фиолетовый неон · универсальная тема","🎮"],
    ["minimal","Minimal Dark","Чистый интерфейс без лишнего шума","◼"],
    ["forest","Emerald Forest","Глубокий зелёный · спокойная атмосфера","🌿"],
    ["winter","Winter Snow","Лёд, мягкое свечение и снег","❄"],
    ["cyberpunk","Night City","Розовый неон и электрический синий","🌆"],
    ["tactical","Tactical FPS","Графит и тактический лайм","⌖"],
    ["battle","Battle Royale","Энергичный синий и фиолетовый","⚡"],
    ["sunset","Vice Sunset","Закат, розовый и бирюзовый","🌅"]
  ];
  const [presetName,setPresetName]=useState("");
  const [presets,setPresets]=useState(()=>{try{return JSON.parse(localStorage.getItem("e1ectr0_appearance_presets")||"[]")}catch{return[]}});
  const [profilesLoaded,setProfilesLoaded]=useState(false);
  const [profileSync,setProfileSync]=useState("Загружаем профили…");
  useEffect(()=>{
    let active=true;
    setProfilesLoaded(false);
    fetch(twitchConnected ? `${API_URL}/api/twitch/appearance/profiles` : `${API_URL}/api/appearance/profiles?deviceId=${encodeURIComponent(deviceId)}`, {credentials:"include"})
      .then(async response=>{if(!response.ok)throw new Error("Не удалось загрузить профили");return response.json()})
      .then(data=>{if(!active)return;if(data.ok&&Array.isArray(data.profiles)){setPresets(data.profiles.slice(0,8));localStorage.setItem("e1ectr0_appearance_presets",JSON.stringify(data.profiles.slice(0,8)));setProfileSync("Профили синхронизированы с сервером")}else setProfileSync("Локальные профили")})
      .catch(()=>{if(active)setProfileSync("Работаем с профилями этого устройства")})
      .finally(()=>{if(active)setProfilesLoaded(true)});
    return()=>{active=false};
  },[deviceId,twitchConnected]);
  useEffect(()=>{
    if(!profilesLoaded)return;
    const timer=window.setTimeout(()=>{
      fetch(twitchConnected ? API_URL+"/api/twitch/appearance/profiles" : API_URL+"/api/appearance/profiles",{method:"PUT",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(twitchConnected ? {profiles:presets} : {deviceId,profiles:presets})})
        .then(response=>{if(!response.ok)throw new Error("save failed");setProfileSync(twitchConnected ? `Синхронизировано с Twitch · ${twitchLogin || "аккаунт"}` : "Сохранено на этом устройстве")})
        .catch(()=>setProfileSync("Не удалось синхронизировать — сохранено локально"));
    },650);
    return()=>window.clearTimeout(timer);
  },[presets,profilesLoaded,deviceId,twitchConnected,twitchLogin]);
  const gameModes=[
    {name:"FORTNITE",theme:"battle",accent:"#54c9ff",symbol:"⚡"},
    {name:"COUNTER-STRIKE",theme:"tactical",accent:"#b5d65b",symbol:"⌖"},
    {name:"CYBERPUNK",theme:"cyberpunk",accent:"#f472d0",symbol:"✦"},
    {name:"GTA / VICE CITY",theme:"sunset",accent:"#ff9a9e",symbol:"☀"},
    {name:"WINTER MODE",theme:"winter",accent:"#78d8ff",symbol:"❄"},
    {name:"MINIMAL",theme:"minimal",accent:"#b6b3c7",symbol:"◈"}
  ];
  function savePreset(){
    const name=presetName.trim(); if(!name)return;
    const next=[{id:Date.now(),name,theme,accent,wallpaper,motion},...presets].slice(0,8);
    setPresets(next);localStorage.setItem("e1ectr0_appearance_presets",JSON.stringify(next));setPresetName("");
  }
  function applyPreset(p){setTheme(p.theme);setAccent(p.accent);setWallpaper(p.wallpaper||"");setMotion(p.motion!==false)}
  function removePreset(id){const next=presets.filter(p=>p.id!==id);setPresets(next);localStorage.setItem("e1ectr0_appearance_presets",JSON.stringify(next))}
  function uploadWallpaper(file){if(!file)return;if(!file.type.startsWith("image/"))return;if(file.size>650000){window.alert("Изображение должно быть не больше 650 КБ.");return;}const reader=new FileReader();reader.onload=()=>setWallpaper(String(reader.result||""));reader.onerror=()=>window.alert("Не удалось прочитать изображение.");reader.readAsDataURL(file)}
  return <div className="appearance-workspace">
    <section className="appearance-hero">
      <div className="appearance-hero-copy">
        <span className="eyebrow"><Sparkles size={13}/> E1ECTR0 CREATOR LAB · PERSONALIZATION</span>
        <h2>Сделай консоль <em>своей.</em></h2>
        <p>Один центр управления внешним видом: выбери атмосферу игры, настрой акцент и сохрани собственные профили.</p>
        <div className="appearance-hero-actions"><span className="appearance-live-dot"/> Изменения применяются сразу</div>
      </div>
      <div className="appearance-hero-art" aria-hidden="true"><div className="art-ring"/><div className="art-core">E1<span>CREATOR</span></div><i/><b/></div>
    </section>
    <section className="panel appearance-section">
      <div className="panel-heading"><div><h2>Игровые режимы</h2><p>Быстрые стили, вдохновлённые играми и жанрами</p></div><Gamepad2 size={20} className="heading-icon"/></div>
      <div className="game-mode-grid">{gameModes.map(m=><button key={m.name} className={`game-mode-card mode-${m.theme}`} onClick={()=>{setTheme(m.theme);setAccent(m.accent)}}><span className="mode-orb">{m.symbol}</span><strong>{m.name}</strong><small>{themes.find(t=>t[0]===m.theme)?.[1]}</small>{theme===m.theme&&<span className="mode-active"><CheckCircle2 size={13}/> Активен</span>}</button>)}</div>
    </section>
    <section className="panel appearance-section">
      <div className="panel-heading"><div><h2>Основные темы</h2><p>Выбери цветовую атмосферу панели</p></div><Palette size={20} className="heading-icon"/></div>
      <div className="theme-grid expanded-theme-grid">{themes.map(([id,name,description,mark])=><button key={id} className={`theme-option theme-${id} ${theme===id?"selected":""}`} onClick={()=>setTheme(id)}><div className="theme-swatch"><span>{mark}</span></div><strong>{name}</strong><small>{description}</small>{theme===id&&<span className="theme-selected"><CheckCircle2 size={15}/> Выбрана</span>}</button>)}</div>
    </section>
    <section className="panel appearance-section">
      <div className="panel-heading"><div><h2>Твой фирменный цвет</h2><p>Настрой акцент интерфейса под свой канал</p></div><Sparkles size={20} className="heading-icon"/></div>
      <div className="accent-editor">
        <div className="accent-preview"><span style={{background:accent,boxShadow:`0 0 28px ${accent}88`}}/><div><b>Персональный акцент</b><small>Кнопки, активные элементы и подсветка</small></div></div>
        <label className="accent-picker"><input type="color" value={accent} onChange={e=>setAccent(e.target.value)}/><span>Выбрать цвет</span><code>{accent.toUpperCase()}</code></label>
        <div className="accent-swatches">{["#9b72ff","#54c9ff","#f472d0","#b5d65b","#ff9a9e","#f5b942","#46d6b3","#f3f4f6"].map(color=><button key={color} aria-label={`Цвет ${color}`} className={accent.toLowerCase()===color?"active":""} style={{background:color}} onClick={()=>setAccent(color)}/>)}</div>
      </div>
    </section>
    <section className="panel appearance-section">
      <div className="panel-heading"><div><h2>Фон и эффекты</h2><p>Добавь собственную атмосферу и настрой движение интерфейса</p></div><Sparkles size={20} className="heading-icon"/></div>
      <div className="wallpaper-controls"><div className="wallpaper-info"><b>Собственный фон</b><small>Изображение до 650 КБ. Сохраняется в этом браузере.</small></div><label className="wallpaper-upload"><input type="file" accept="image/*" onChange={e=>uploadWallpaper(e.target.files?.[0])}/><span>Загрузить фон</span></label>{wallpaper&&<button className="secondary-button small" onClick={()=>setWallpaper("")}>Убрать фон</button>}</div>
      <label className="motion-toggle"><span><b>Анимации интерфейса</b><small>Мягкие переходы и декоративные эффекты</small></span><input type="checkbox" checked={motion} onChange={e=>setMotion(e.target.checked)}/></label>
      <div className="wallpaper-controls"><div className="wallpaper-info"><b>Цвет уведомлений</b><small>Применить фирменный цвет к студии оверлеев</small></div><button className="secondary-button small" onClick={()=>{setOverlayConfig(previous=>({...previous,accent}));localStorage.setItem("e1ectr0_overlay_config",JSON.stringify({...overlayConfig,accent}));}}>Применить к оверлею</button></div>
    </section>
    <section className="panel appearance-section">
      <div className="panel-heading"><div><h2>Мои профили оформления</h2><p>Сохраняй наборы и переключайся между ними в один клик</p></div><Crown size={20} className="heading-icon"/></div>
      <div className="preset-create"><input value={presetName} onChange={e=>setPresetName(e.target.value)} maxLength={24} placeholder="Название профиля, например «Мой Fortnite»"/><button className="primary-button" onClick={savePreset} disabled={!presetName.trim()}><CheckCircle2 size={16}/> Сохранить профиль</button></div>
      {presets.length?<div className="saved-presets">{presets.map(p=><div className="saved-preset" key={p.id}><span className="preset-color" style={{background:p.accent}}/><div><b>{p.name}</b><small>{themes.find(t=>t[0]===p.theme)?.[1]||p.theme} · {p.accent}</small></div><button className="secondary-button small" onClick={()=>applyPreset(p)}>Применить</button><button className="preset-delete" aria-label="Удалить профиль" onClick={()=>removePreset(p.id)}><X size={15}/></button></div>)}</div>:<div className="preset-empty"><Sparkles size={18}/><span>Пока нет сохранённых профилей. Настрой тему и цвет, затем сохрани первый набор.</span></div>}
      <p className="storage-note">{profileSync}. {twitchConnected ? "Профили привязаны к твоему Twitch-аккаунту и доступны после входа на другом устройстве." : "Без входа в Twitch профили сохраняются отдельно на этом устройстве."}</p>
    </section>
  </div>;
}
function SettingsPage({notify, twitchStatus, twitchLoading, onConnectTwitch, donationalertsStatus, donationalertsLoading, donationalertsEventsStatus, onConnectDonationAlerts}) {
  const connected = Boolean(twitchStatus?.connected);
  const configured = Boolean(twitchStatus?.configured);
  const twitchUser = twitchStatus?.user;
  return <div className="two-columns">
    <section className="panel"><div className="panel-heading"><div><h2>Подключения</h2><p>Статус внешних сервисов</p></div><Link2 size={20} className="heading-icon"/></div>
      <div className="integration"><div className="integration-logo da">DA</div><div><b>DonationAlerts</b><small>{donationalertsLoading ? "Проверяем подключение…" : donationalertsStatus?.connected ? `Подключён: ${donationalertsStatus.user?.name || "аккаунт"}` : "Получение событий о донатах"}</small></div><span className={`tag ${donationalertsStatus?.connected ? "online" : "offline"}`}>{donationalertsLoading ? "Проверка" : donationalertsStatus?.connected ? "Подключён" : "Не подключён"}</span></div>
      {!donationalertsStatus?.connected && !donationalertsLoading && <button className="primary-button" onClick={onConnectDonationAlerts}><Link2 size={17}/> Подключить DonationAlerts</button>}
      {!donationalertsStatus?.connected && !donationalertsStatus?.configured && <p className="safe-note">Если после нажатия появится сообщение о настройке, проверим переменные сервера. Client Secret не отправляй в чат и не добавляй в GitHub.</p>}
      {!donationalertsStatus?.connected && !connected && <p className="safe-note">Для авторизации сначала потребуется активное подключение Twitch.</p>}
      {donationalertsStatus?.connected && <p className="safe-note">Аккаунт DonationAlerts авторизован. Данные доступа хранятся на сервере в зашифрованном виде.</p>}
      {donationalertsStatus?.connected && <div className="integration-event-status">
        <div className={`tag ${donationalertsEventsStatus?.connected ? "online" : donationalertsEventsStatus?.error ? "offline" : "pending"}`}>
          {donationalertsEventsStatus?.connected ? "ПРИЁМ ДОНАТОВ РАБОТАЕТ" : donationalertsEventsStatus?.error ? "ОШИБКА ПРИЁМА ДОНАТОВ" : "ПОДКЛЮЧАЕМ ПРИЁМ ДОНАТОВ"}
        </div>
        <p className="safe-note">{donationalertsEventsStatus?.connected ? "События DonationAlerts поступают в E1ectr0 Console." : donationalertsEventsStatus?.error ? donationalertsEventsStatus.error : "Ожидаем соединение с каналом событий DonationAlerts. Статус обновляется автоматически."}</p>
      </div>}
      <div className="integration">
        <div className="integration-logo twitch">T</div>
        <div><b>Twitch</b><small>{twitchLoading ? "Проверяем подключение…" : connected ? `Подключён: ${twitchUser?.displayName || twitchUser?.login}` : "Авторизация аккаунта и профиль канала"}</small></div>
        <span className={`tag ${connected ? "online" : "offline"}`}>{twitchLoading ? "Проверка" : connected ? "Подключён" : "Не подключён"}</span>
      </div>
      {!connected && configured && <button className="primary-button" onClick={onConnectTwitch}><Link2 size={17}/> Подключить Twitch</button>}
      {!connected && !configured && <p className="safe-note">Почти готово: осталось зарегистрировать OAuth-приложение Twitch и добавить его Client ID и Client Secret в защищённые настройки сервера. Кнопка подключения появится после этого.</p>}
      {connected && <p className="safe-note">Аккаунт авторизован. Токены хранятся на сервере в зашифрованном виде.</p>}
      {connected && <p className="safe-note">Чат: {twitchStatus.chatConnected ? "подключён, ожидаем сообщения." : twitchStatus.chatError ? "ошибка подключения: " + twitchStatus.chatError : "подключаемся к Twitch…"}</p>}
      {connected && <div className="integration-event-status"><div className={`tag ${twitchStatus.stream?.isLive ? "online" : twitchStatus.stream?.error ? "offline" : "pending"}`}>{twitchStatus.stream?.isLive ? "В ЭФИРЕ" : twitchStatus.stream?.error ? "СТАТУС ЭФИРА НЕ ПОЛУЧЕН" : "НЕ В ЭФИРЕ"}</div><p className="safe-note">{twitchStatus.stream?.isLive ? `${twitchStatus.stream.title || "Трансляция запущена"}${twitchStatus.stream.gameName ? " · " + twitchStatus.stream.gameName : ""} · ${twitchStatus.stream.viewerCount} зрителей` : twitchStatus.stream?.error || "Twitch пока не показывает активную трансляцию."}</p></div>}
      <p className="safe-note">Не отправляй пароли, Client Secret или токены в чат и не добавляй их в GitHub.</p>
    </section>
    <section className="panel"><div className="panel-heading"><div><h2>Профиль проекта</h2><p>Информация о рабочем пространстве</p></div><Settings size={20} className="heading-icon"/></div>
      <div className="profile-line"><span>Название</span><b>E1ectr0 Console</b></div>
      <div className="profile-line"><span>Версия</span><b>0.7.0 · Beta</b></div>
      <div className="profile-line"><span>Устройство</span><b>PS4 · Direct stream</b></div>
      <div className="profile-line"><span>Режим</span><b>Beta · Twitch подключён</b></div>
      <button className="secondary-button" onClick={()=>notify("Дополнительные настройки появятся позже")}><Settings size={16}/> Дополнительные настройки</button>
    </section>
  </div>;
}

function MomentsPage({markers,loading,note,setNote,onAdd,saving,twitchStatus}) {
  const live = Boolean(twitchStatus?.stream?.isLive);
  return <div className="moments-workspace">
    <section className="moments-hero panel"><div className="moments-hero-copy">
      <span className="eyebrow"><BookmarkPlus size={13}/> STREAM TOOLKIT</span>
      <h2>Сохраняй важные моменты.</h2>
      <p>Отмечай интересные эпизоды прямо во время эфира, чтобы потом быстро найти их при просмотре записи и монтаже.</p>
      <div className={live ? "moments-live-status live" : "moments-live-status"}><i/>{live ? "Трансляция идёт" : "Сейчас нет активной трансляции"}</div>
    </div><div className="moments-orb"><BookmarkPlus size={38}/><span>MARK</span></div></section>
    <section className="panel moments-create"><div className="panel-heading"><div><h2>Новая отметка</h2><p>Оставь короткую заметку — можно и без текста</p></div><BookmarkPlus size={20} className="heading-icon"/></div>
      <textarea value={note} onChange={event=>setNote(event.target.value)} maxLength={180} placeholder="Например: удачный момент, смешной эпизод, важная победа…"/>
      <div className="moments-create-footer"><small>{note.length}/180 · {live ? `${twitchStatus.stream?.viewerCount || 0} зрителей сейчас` : "Можно отметить и вне эфира"}</small><button className="primary-button" onClick={onAdd} disabled={saving || !twitchStatus?.connected}>{saving ? "Сохраняем…" : <><BookmarkPlus size={15}/> Отметить момент</>}</button></div>
      {!twitchStatus?.connected && <p className="safe-note">Сначала подключи Twitch в разделе «Настройки».</p>}
    </section>
    <section className="panel moments-history"><div className="panel-heading"><div><h2>История моментов</h2><p>Последние 50 отметок твоего канала</p></div><span className="tag">{markers.length} СОХРАНЕНО</span></div>
      {loading ? <div className="empty-state">Загружаем историю…</div> : markers.length ? <div className="moment-list">{markers.map(marker=><article className="moment-row" key={marker.id}><div className="moment-icon"><BookmarkPlus size={16}/></div><div className="moment-main"><b>{marker.note || "Момент без заметки"}</b><small>{marker.streamTitle || "Без названия трансляции"}{marker.gameName ? ` · ${marker.gameName}` : ""}</small><small>{new Date(marker.createdAt).toLocaleString("ru-RU")} · {marker.viewerCount || 0} зрителей</small></div></article>)}</div> : <div className="moments-empty"><BookmarkPlus size={24}/><b>Пока нет отметок</b><span>Во время эфира нажми «Отметить момент», чтобы сохранить его здесь.</span></div>}
    </section><p className="safe-note">Отметка сохраняет время и контекст в E1ectr0 Console. Она не создаёт клип и не ставит официальный Twitch Stream Marker.</p>
  </div>;
}

function UpdatesPage() {
  const updates=[
    {version:"0.7.0",date:"13 декабря 2026",title:"Twitch-профили и моменты эфира",items:["Профили оформления синхронизируются с Twitch-аккаунтом после входа.","Добавлен инструмент «Моменты эфира» для сохранения важных моментов с заметками.","В отметку сохраняются название трансляции, категория и число зрителей на момент записи.","История хранится на сервере и доступна после повторного входа."]},
    {version:"0.6.0",date:"13 декабря 2026",title:"Профили стримера и новая студия оверлеев",items:["Добавлено серверное сохранение профилей оформления для этого устройства.","Добавлены три стиля оверлея: Crystal Glass, Hologram и Compact HUD.","Добавлены отдельные переключатели суммы доната, текста сообщения и имени автора чата.","Настройки видимости применяются к публичному оверлею.","Расширена серверная проверка и сохранение конфигурации оверлея."]},
    {version:"0.5.0",date:"13 декабря 2026",title:"Creator Lab — большая персонализация",items:["Полностью обновлена мастерская оформления.","Добавлены игровые режимы Fortnite, Counter-Strike, Cyberpunk и Vice City.","Добавлен выбор собственного акцентного цвета.","Добавлено сохранение и применение собственных профилей оформления.","Добавлена загрузка собственного фонового изображения.","Добавлено управление анимациями интерфейса и перенос фирменного цвета в оверлей.","Переработаны визуальные состояния и адаптация панели."]},
    {version:"0.4.0",date:"13 декабря 2026",title:"Большое обновление оформления",items:["Добавлена мастерская оформления с восемью темами.","Добавлена зимняя тема Winter Snow с анимированными снежинками.","Добавлены стили Cyberpunk, Tactical FPS, Battle Royale и Vice Sunset."]},
    {version:"0.3.0",date:"12 декабря 2026",title:"Звуковая студия",items:["Добавлены встроенные звуки уведомлений.","Можно отдельно выбрать звук для чата и донатов.","Добавлена загрузка пользовательского аудиофайла и настройка громкости."]},
    {version:"0.2.0",date:"12 декабря 2026",title:"Уведомления Twitch",items:["Добавлены уведомления о сообщениях чата.","Добавлены настройки оформления и звука."]},
    {version:"0.1.0",date:"11 декабря 2026",title:"Первое подключение Twitch",items:["Добавлена авторизация Twitch через OAuth.","Подключён приём сообщений через EventSub."]}
  ];
  return <section className="panel full-panel updates-panel">
    <div className="updates-hero"><span className="eyebrow"><Sparkles size={13}/> PRODUCT JOURNAL</span><h2>Каждое обновление — шаг вперёд.</h2><p>Следи за развитием E1ectr0 Console и новыми инструментами для авторов трансляций.</p><span className="updates-current">ТЕКУЩАЯ ВЕРСИЯ · 0.7.0</span></div>
    <div className="panel-heading"><div><h2>История обновлений</h2><p>Изменения платформы по версиям</p></div><Newspaper size={20} className="heading-icon"/></div>
    {updates.map((u,i)=><article className={`update-entry ${i===0?"latest-update":""}`} key={u.version}><div className="update-meta"><span>ВЕРСИЯ {u.version}</span><small>{u.date}</small></div><h3>{u.title}</h3><ul>{u.items.map(item=><li key={item}>{item}</li>)}</ul></article>)}
  </section>;
}


function PartnerApplicationPage() {
  const [form, setForm] = useState({ name: "", email: "", channelUrl: "", platform: "twitch", audienceSize: "0", message: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(null);

  function update(field, value) {
    setForm(previous => ({ ...previous, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitted(null);
    setSending(true);
    try {
      const response = await fetch(`${PARTNER_API_URL}/api/partner/applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          channelUrl: form.channelUrl.trim(),
          platform: form.platform,
          audienceSize: Number(form.audienceSize || 0),
          message: form.message.trim()
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || `Ошибка сервера: HTTP ${response.status}`);
      setSubmitted(data.application || { id: "—" });
      setForm({ name: "", email: "", channelUrl: "", platform: "twitch", audienceSize: "0", message: "" });
    } catch (err) {
      setError(err instanceof TypeError ? "Сервер заявок недоступен. Проверь соединение и попробуй позже. Данные формы сохранены на экране." : (err.message || "Не удалось отправить заявку. Попробуй позже."));
    } finally {
      setSending(false);
    }
  }

  return <section className="partner-page">
    <div className="partner-hero">
      <div className="partner-hero-icon"><Users size={25}/></div>
      <div>
        <span className="eyebrow">E1ECTR0 CONSOLE · CREATOR PROGRAM</span>
        <h2>Стань партнёром E1ectr0 Console</h2>
        <p>Расскажи о своём канале и о том, как ты используешь инструменты для стримов. Команда рассмотрит заявку и свяжется с тобой по указанной почте.</p>
      </div>
    </div>
    {submitted ? <div className="partner-success">
      <CheckCircle2 size={30}/>
      <h3>Заявка отправлена!</h3>
      <p>Мы сохранили её под номером <strong>#{submitted.id}</strong>. Спасибо за интерес к E1ectr0 Console.</p>
      <button type="button" className="primary-button" onClick={() => setSubmitted(null)}>Отправить ещё одну заявку</button>
    </div> : <form className="partner-form" onSubmit={submit}>
      <div className="partner-form-heading"><div><h3>Заявка партнёра</h3><p>Заполни основные данные о своём канале.</p></div><span>ЗАПОЛНЕНИЕ · 2–3 МИН</span></div>
      <div className="partner-fields">
        <label>Имя или псевдоним<input required minLength={2} maxLength={100} value={form.name} onChange={e => update("name", e.target.value)} placeholder="Как к тебе обращаться"/></label>
        <label>Контактная почта<input required type="email" maxLength={254} value={form.email} onChange={e => update("email", e.target.value)} placeholder="name@example.com"/></label>
        <label>Платформа<select value={form.platform} onChange={e => update("platform", e.target.value)}><option value="twitch">Twitch</option><option value="youtube">YouTube</option><option value="other">Другая</option></select></label>
        <label>Ссылка на канал<input required type="url" maxLength={500} value={form.channelUrl} onChange={e => update("channelUrl", e.target.value)} placeholder="https://..."/></label>
        <label>Размер аудитории<input type="number" min="0" max="100000000" step="1" value={form.audienceSize} onChange={e => update("audienceSize", e.target.value)} /></label>
        <label className="partner-message">Расскажи о своём канале<textarea maxLength={2000} rows={5} value={form.message} onChange={e => update("message", e.target.value)} placeholder="Какие игры или темы ты стримишь? Чем тебе интересен проект?"/></label>
      </div>
      <p className="partner-privacy">Не указывай пароли, коды подтверждения или секретные ключи. Для заявки они не нужны.</p>
      {error && <p className="partner-error" role="alert">{error}</p>}
      <div className="partner-submit"><span>Отправляя заявку, ты соглашаешься на связь по указанной почте.</span><button className="primary-button" type="submit" disabled={sending}>{sending ? "Отправляем…" : "Отправить заявку"} <Send size={16}/></button></div>
    </form>}
  </section>;
}
