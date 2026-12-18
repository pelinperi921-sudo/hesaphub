import { createClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, useCallback } from "react";

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = Boolean(URL_ && KEY);
export const sb = configured ? createClient(URL_, KEY, { auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true } }) : null;

export const tl = (n) => "₺" + Number(n || 0).toLocaleString("tr-TR", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const date = (d) => new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });

/* ---------- basit hash yönlendirici ---------- */
export function useRoute() {
  const get = () => {
    const h = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = h.split("?");
    return { path, parts: path.split("/").filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || "")) };
  };
  const [r, setR] = useState(get);
  useEffect(() => {
    const on = () => { setR(get()); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return r;
}
export const go = (p) => { location.hash = p; };

/* ---------- oturum ---------- */
const AuthCtx = createContext(null);
export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const loadProfile = useCallback(async (uid) => {
    if (!uid) return setProfile(null);
    const { data } = await sb.from("profiles").select("*").eq("id", uid).single();
    setProfile(data);
  }, []);
  useEffect(() => {
    if (!sb) { setSession(null); return; }
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session); loadProfile(data.session?.user.id);
      const sp = new URLSearchParams(location.search);
      if (sp.has("code") || sp.has("reset")) {
        history.replaceState(null, "", location.pathname + (sp.has("reset") && data.session ? "#/sifre-yenile" : location.hash));
        if (sp.has("reset") && data.session) dispatchEvent(new HashChangeEvent("hashchange"));
      }
    });
    const { data: sub } = sb.auth.onAuthStateChange((ev, s) => {
      setSession(s); loadProfile(s?.user.id);
      if (ev === "PASSWORD_RECOVERY") go("/sifre-yenile");
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);
  const refresh = () => loadProfile(session?.user.id);
  return <AuthCtx.Provider value={{ session, user: session?.user, profile, refresh }}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

/* ---------- veri çekme kancası ---------- */
export function useQuery(fn, deps = []) {
  const [state, set] = useState({ data: null, loading: true, error: null });
  const run = useCallback(async () => {
    if (!sb) return set({ data: null, loading: false, error: null });
    set((s) => ({ ...s, loading: true }));
    try {
      const { data, error, count } = await fn();
      set({ data, count, loading: false, error });
    } catch (e) { set({ data: null, loading: false, error: e }); }
    // eslint-disable-next-line
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}

/* ---------- bildirim ---------- */
let toastFn = () => {};
export const toast = (msg, type = "ok") => toastFn(msg, type);
export function Toaster() {
  const [list, setList] = useState([]);
  toastFn = (msg, type) => {
    const id = Math.random();
    setList((l) => [...l, { id, msg, type }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3800);
  };
  return <div className="toasts">{list.map((t) => <div key={t.id} className={"toast " + t.type}>{t.msg}</div>)}</div>;
}

export function useNotifications(user, admin = false) {
  const [items, setItems] = useState([]);
  const load = useCallback(async () => {
    if (!user) return setItems([]);
    let q = sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(40);
    q = admin ? q.eq("for_admin", true) : q.eq("user_id", user.id);
    const { data } = await q;
    setItems(data || []);
  }, [user, admin]);
  useEffect(() => {
    load();
    if (!user) return;
    const ch = sb.channel("notif-" + (admin ? "admin" : user.id))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications",
        filter: admin ? "for_admin=eq.true" : `user_id=eq.${user.id}` }, (p) => {
        setItems((l) => [p.new, ...l]);
        toast("🔔 " + p.new.title);
        showSystemNotification(p.new);
      }).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [user, admin, load]);
  const markAll = async () => {
    const ids = items.filter((n) => !n.read).map((n) => n.id);
    if (ids.length) await sb.from("notifications").update({ read: true }).in("id", ids);
    setItems((l) => l.map((n) => ({ ...n, read: true })));
  };
  return { items, unread: items.filter((n) => !n.read).length, markAll, reload: load };
}

async function showSystemNotification(n) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body: n.body || "", icon: "/img/icon-192.png", data: { url: location.pathname + (n.link || "") } };
  if (reg) reg.showNotification(n.title, opts); else new Notification(n.title, opts);
}
export const askNotificationPermission = () => "Notification" in window && Notification.permission === "default" && Notification.requestPermission();

export function registerSW(path) {
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    addEventListener("load", () => navigator.serviceWorker.register(path));
  }
}

/* ---------- PWA kur düğmesi ---------- */
export function useInstallPrompt() {
  const [ev, setEv] = useState(null);
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setEv(e); };
    addEventListener("beforeinstallprompt", h);
    return () => removeEventListener("beforeinstallprompt", h);
  }, []);
  return ev ? () => { ev.prompt(); setEv(null); } : null;
}

export function NotConfigured() {
  return (
    <div className="center-page"><div className="card pad" style={{ maxWidth: 520 }}>
      <h2>Kurulum bekleniyor</h2>
      <p className="muted">Supabase bağlantı bilgileri eklenmemiş. <code>VITE_SUPABASE_URL</code> ve <code>VITE_SUPABASE_ANON_KEY</code> değerlerini GitHub deposunun Secrets bölümüne ekleyin (KURULUM.md).</p>
    </div></div>
  );
}

export const Icon = ({ n, s = 20 }) => {
  const p = {
    home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    store: "M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6",
    support: "M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v5H4zM17 13h3v5h-3zM20 18a4 4 0 0 1-4 3h-3",
    info: "M12 8h.01M11 12h1v5h1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
    bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
    mail: "M3 6h18v12H3zM3 6l9 7 9-7",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
    cart: "M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01",
    heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
    bag: "M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2",
    wallet: "M3 7h16v12H3zM3 7l12-3v3M15 13h4",
    plus: "M12 5v14M5 12h14",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
    hand: "M7 11l3-3 4 1 3 3-5 5-5-6zM2 12l4-4M22 12l-4-4",
    chat: "M4 5h16v11H9l-5 4z",
    gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L5 9.5 3 9l-1 3 2 1v0l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3z",
    logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
    menu: "M4 6h16M4 12h16M4 18h16",
    x: "M6 6l12 12M18 6L6 18",
    chev: "M9 6l6 6-6 6",
    filter: "M4 6h16M7 12h10M10 18h4",
    swap: "M7 7h13l-3-3M17 17H4l3 3",
    list: "M4 5h16v14H4zM8 9h8M8 13h8M8 17h5",
    star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
    image: "M4 5h16v14H4zM4 15l5-5 5 5 2-2 4 4M15 9h.01",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
    bot: "M12 3v3M5 9h14v10H5zM9 13h.01M15 13h.01M9 17h6",
    edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
    check: "M5 12l5 5 9-10",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
    alert: "M12 3l10 18H2zM12 10v5M12 18v.5",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  }[n];
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={p} /></svg>;
};

export const STATUS = {
  paid: ["Ödendi — teslimat bekleniyor", "warn"], delivered: ["Teslim edildi", "ok"], completed: ["Tamamlandı", "ok"],
  disputed: ["Sorunlu", "bad"], refunded: ["İade edildi", "muted"],
  open: ["Açık", "warn"], answered: ["Yanıtlandı", "ok"], closed: ["Kapalı", "muted"],
  active: ["Satışta", "ok"], sold: ["Satıldı", "muted"], hidden: ["Gizli", "muted"], pending: ["Onay bekliyor", "warn"],
};
export const Badge = ({ s }) => { const [t, c] = STATUS[s] || [s, "muted"]; return <span className={"badge " + c}>{t}</span>; };

export const CATEGORIES = [
  { key: "oyun", name: "Oyun Hesapları", icon: "🎮" },
  { key: "sosyal", name: "Sosyal Medya Hesapları", icon: "📸" },
  { key: "eposta", name: "E-posta Hesapları", icon: "✉️" },
  { key: "yayin", name: "Yayın & İçerik Hesapları", icon: "🖥️" },
  { key: "premium", name: "Premium Hesaplar", icon: "💎" },
  { key: "diger", name: "Diğer Hesaplar", icon: "🧩" },
];
