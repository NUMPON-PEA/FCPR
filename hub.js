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

  /* o: { onLogin(), onError(msg), mount: element for the Google button }
     resolves { mode: "open"|"user", user, role: "admin"|"user"|null, config, users } */
  async function gate(o) {
    const config = await getJSON("config.json").catch(() => ({}));
    const users = ((await getJSON("users.json").catch(() => ({}))).users) || [];
    const id = String(config.googleClientId || "").trim();
    if (!id) return { mode: "open", user: null, role: null, config, users };
    let user = readSession(id);
    if (!user) {
      o.onLogin();
      try { await loadGsi(); } catch { o.onError("โหลด Google Sign-In ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วรีเฟรชหน้านี้"); return new Promise(() => {}); }
      user = await new Promise(resolve => {
        google.accounts.id.initialize({
          client_id: id, auto_select: false,
          callback: r => { const u = toUser(r.credential, id); if (!u) return o.onError("ล็อกอินไม่สำเร็จ ตรวจสอบ Client ID และบัญชี Gmail"); try { sessionStorage.setItem(SK, JSON.stringify(u)); } catch {} resolve(u); }
        });
        google.accounts.id.renderButton(o.mount, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", locale: "th", width: 260 });
      });
    }
    const h = await sha256(user.email), me = users.find(u => u.h === h);
    return { mode: "user", user, role: me ? me.role : null, config, users };
  }
  return { $, esc, okUrl, say, sha256, getJSON, gate, signOut };
})();
