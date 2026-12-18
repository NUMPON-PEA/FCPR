/* Shared helpers + Google Sign-In gate. Loaded by index.html and admin.html.
   Login is a front door on a public static site: it identifies the viewer by Gmail and checks a list of
   SHA-256 hashes in users.json. It does not hide files in the repo; real write protection is GitHub's own. */
const Hub = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const okUrl = u => /^https:\/\//.test(String(u || "").trim());
  let tt;
  const say = m => { const t = $("toast"); if (!t) return; t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); };
  const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s).trim().toLowerCase())))].map(b => b.toString(16).padStart(2, "0")).join("");
  const getJSON = async f => { const r = await fetch(f, { cache: "no-cache" }); if (!r.ok) throw new Error(f + " " + r.status); return r.json(); };
  const SK = "hub.session";
  const readSession = id => { try { const j = JSON.parse(sessionStorage.getItem(SK) || "null"); if (j && j.aud === id && j.exp * 1000 > Date.now()) return j; } catch {} return null; };
  const payload = jwt => { const b = atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")); return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)))); };
  const toUser = (cred, id) => {
    try {
      const p = payload(cred);
      if (p.aud !== id || !p.email || p.email_verified === false || !/accounts\.google\.com$/.test(p.iss || "")) return null;
      return { email: String(p.email).toLowerCase(), name: p.name || "", picture: p.picture || "", aud: id, exp: Math.floor(Date.now() / 1000) + 8 * 3600 };
    } catch { return null; }
  };
  const loadGsi = () => new Promise((ok, no) => {
    if (window.google && google.accounts && google.accounts.id) return ok();
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok; s.onerror = no; document.head.appendChild(s);
  });
  const signOut = () => { try { sessionStorage.removeItem(SK); } catch {} try { google.accounts.id.disableAutoSelect(); } catch {} location.reload(); };

  const ICONS = { bolt:'<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>', gauge:'<path d="M4 17a8 8 0 1 1 16 0M12 17l4-5"/>', plug:'<path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5"/>', bulb:'<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>', pulse:'<path d="M2 12h4l3-7 4 14 3-7h6"/>', doc:'<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>', cart:'<path d="M3 4h3l2 12h11l2-8H7M9 20h.01M18 20h.01"/>', tool:'<path d="M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 1-2-2z"/>', home:'<path d="M3 11 12 3l9 8M5 10v10h14V10"/>', users:'<path d="M16 20v-2a4 4 0 0 0-8 0v2M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 20v-2a3 3 0 0 0-3-3M17 6a3 3 0 0 1 0 6"/>', chart:'<path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/>', wallet:'<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M16 14h2"/>', truck:'<path d="M2 6h11v10H2zM13 10h5l3 3v3h-8M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01"/>', phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', cal:'<path d="M4 6h16v14H4zM4 11h16M8 3v4M16 3v4"/>', shield:'<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/>', chat:'<path d="M4 5h16v11H9l-5 4z"/>', map:'<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-.01"/>' };
  const ICON_KEYS = Object.keys(ICONS);
  /* key from ICONS, or a short emoji/text; falls back to a rotating default */
  const icon = (k, i = 0) => {
    const key = ICONS[k] ? k : (!k ? ICON_KEYS[i % 5] : null);
    return key ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[key]}</svg>` : `<span class="emo">${esc(String(k).slice(0, 4))}</span>`;
  };
  /* รหัสเครื่องแบบสุ่ม (ไม่ใช่รหัสเครื่องจริง) ใช้ร่วมกับแอปบันทึกเวร/Standby ผ่าน localStorage key peaDuty.dev
     ส่งเป็น header x-device-id ทุกคำขอ ฐานข้อมูลเติมลงประวัติเอง (trigger set_device) */
  const device = (() => { const K = "peaDuty.dev"; let d = ""; try { d = JSON.parse(localStorage.getItem(K) || '""'); } catch {}
    if (!/^[0-9a-f-]{16,40}$/.test(d)) { d = crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join(""); try { localStorage.setItem(K, JSON.stringify(d)); } catch {} }
    return d; })();
  /* Supabase: เรียกฟังก์ชัน fcpr_* ผ่าน REST (ใช้ publishable key ซึ่งเปิดเผยได้ ตารางถูกปิดด้วย RLS) */
  let cfgP = null;
  const cfg = () => (cfgP = cfgP || getJSON("config.json").catch(() => ({})));
  async function rpc(fn, args, opts) {
    const c = await cfg();
    if (!c.supabaseUrl || !c.supabaseKey) throw new Error("no_db");
    const r = await fetch(c.supabaseUrl + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: c.supabaseKey, "Content-Type": "application/json", "x-device-id": device }, body: JSON.stringify(args || {}), keepalive: !!(opts && opts.keepalive) });
    if (!r.ok) throw new Error("http " + r.status);
    return r.json();
  }
  /* วันที่ปัจจุบันตามเวลาไทย (ใช้บังคับให้ล็อกอินใหม่ทุกวัน) */
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  /* Apps Script backend: POST text/plain (no CORS preflight) */
  async function api(url, body) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error("http " + r.status);
    return r.json();
  }
  /* config + user list; id = Google Client ID ("" = sign-in switched off) */
  async function load() {
    const config = await getJSON("config.json").catch(() => ({}));
    const users = ((await getJSON("users.json").catch(() => ({}))).users) || [];
    return { config, users, id: String(config.googleClientId || "").trim() };
  }
  /* shows the Google button in `mount`; resolves with the signed-in user */
  async function signIn(id, mount, onError) {
    try { await loadGsi(); } catch { onError("โหลด Google Sign-In ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วรีเฟรชหน้านี้"); return new Promise(() => {}); }
    return new Promise(resolve => {
      google.accounts.id.initialize({
        client_id: id, auto_select: false,
        callback: r => { const u = toUser(r.credential, id); if (!u) return onError("ล็อกอินไม่สำเร็จ ตรวจสอบ Client ID และบัญชี Gmail"); try { sessionStorage.setItem(SK, JSON.stringify(u)); } catch {} resolve(u); }
      });
      mount.innerHTML = "";
      google.accounts.id.renderButton(mount, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", locale: "th", width: 260 });
    });
  }
  const roleOf = async (user, users) => { const h = await sha256(user.email), me = users.find(u => u.h === h); return me ? me.role : null; };

  /* o: { onLogin(), onError(msg), mount }; resolves { mode: "open"|"user", user, role: "admin"|"user"|null, config, users } */
  async function gate(o) {
    const { config, users, id } = await load();
    if (!id) return { mode: "open", user: null, role: null, config, users };
    let user = readSession(id);
    if (!user) { o.onLogin(); user = await signIn(id, o.mount, o.onError); }
    return { mode: "user", user, role: await roleOf(user, users), config, users };
  }
  return { device, cfg, rpc, today, api, ICONS, ICON_KEYS, icon, $, esc, okUrl, say, sha256, getJSON, load, session: readSession, signIn, roleOf, gate, signOut };
})();
