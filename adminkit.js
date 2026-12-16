/* ส่วนกลางของหน้า Admin: ล็อกอิน (รหัสพนักงาน + รหัสผ่าน ตรวจที่ Supabase), เมนู, เรียกฟังก์ชันผู้ดูแล */
const Kit = (() => {
  const SK = "hub.admin", { $, esc } = Hub;
  let admin = null;

  const read = () => { try { const j = JSON.parse(sessionStorage.getItem(SK)); if (j && j.id && j.pw && j.day === Hub.today() && j.exp > Date.now()) return j; } catch {} return null; };
  const save = a => { try { sessionStorage.setItem(SK, JSON.stringify({ ...a, day: Hub.today(), exp: Date.now() + 8 * 3600e3 })); } catch {} };
  const signOut = () => { try { sessionStorage.removeItem(SK); } catch {} location.reload(); };

  /* เรียกฟังก์ชันผู้ดูแล: ใส่ p_admin / p_pw ให้เอง ถ้ารหัสผ่านไม่ถูกต้องให้ล็อกอินใหม่ */
  async function call(fn, args) {
    const r = await Hub.rpc(fn, { p_admin: admin.id, p_pw: admin.pw, ...(args || {}) });
    if (!r.ok && r.error === "bad_admin_password") { try { sessionStorage.removeItem(SK); } catch {} location.reload(); }
    return r;
  }

  const BOLT = '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>';
  const PAGES = [["dashboard.html", "แดชบอร์ด"], ["employees.html", "พนักงานและสิทธิ์เข้าถึง"], ["standby.html", "รายงานค่าอยู่เวร"], ["admin.html", "การ์ดระบบ / ลิงก์"], ["history.html", "ประวัติเข้าใช้งาน"]];

  function chrome(active, title, sub) {
    const here = PAGES.find(p => p[0] === active);
    document.body.insertAdjacentHTML("afterbegin", `<header class="hero slim"><div class="band"><div class="wrap">
      <div class="bar"><div class="brand"><i>${BOLT}</i>กฟภ. สาขาจอมพระ</div>
        <div class="ctl"><a class="btn" href="index.html">← หน้าระบบงาน</a><button class="btn" id="kitOut" hidden>ออกจากระบบ</button></div></div>
      <nav class="anav" aria-label="เมนูผู้ดูแล">${PAGES.map(p => `<a href="${p[0]}"${p[0] === active ? ' aria-current="page"' : ""}>${p[1]}</a>`).join("")}</nav>
      <h1>${esc(title || (here && here[1]) || "Admin")}</h1><p>${esc(sub || "")}</p></div></div></header>
      <section class="band gate" id="kitLogin" hidden><div class="gcard"><div class="gbolt">${BOLT}</div>
        <h2>เข้าสู่ระบบ Admin</h2><p>กรอกรหัสพนักงานและรหัสผ่านผู้ดูแล</p>
        <form class="gform" id="kitForm"><label>รหัสพนักงาน<input id="kitId" autocomplete="username" autocapitalize="off" required></label>
          <label>รหัสผ่าน<input id="kitPw" type="password" autocomplete="current-password" required></label>
          <button class="btn go big" type="submit" id="kitBtn">เข้าสู่ระบบ</button></form><p class="gerr" id="kitErr" role="alert"></p>
        <div class="acts"><a class="btn" href="index.html">← กลับหน้าหลัก</a></div></div></section>
      <section class="band gate" id="kitLoad"><div class="gcard"><div class="gbolt">${BOLT}</div><h2>กำลังโหลด…</h2></div></section>`);
    document.body.insertAdjacentHTML("beforeend", '<footer>ระบบงาน การไฟฟ้าส่วนภูมิภาคสาขาจอมพระ<br>พัฒนาโดย การไฟฟ้าจอมพระ นายนำพล บุญมีมาก</footer><div class="toast" id="toast" role="status"></div>');
    $("kitOut").addEventListener("click", signOut);
  }

  /* active = ชื่อไฟล์หน้านี้ ; คืนค่าเมื่อล็อกอินแล้ว */
  async function ready(active, title, sub) {
    chrome(active, title, sub);
    const app = $("app"); app.hidden = true;
    admin = read();
    if (!admin) {
      try { const h = sessionStorage.getItem("hub.adminHint"); if (h) $("kitId").value = h; } catch {}
      $("kitLoad").hidden = true; $("kitLogin").hidden = false;
      let fails = 0;
      await new Promise(resolve => $("kitForm").addEventListener("submit", async e => {
        e.preventDefault(); $("kitErr").textContent = ""; $("kitBtn").disabled = true;
        const id = $("kitId").value.trim().toUpperCase(), pw = $("kitPw").value;
        try {
          const r = await Hub.rpc("fcpr_admin_login", { p_admin: id, p_pw: pw });
          if (r.ok) { admin = { id, pw }; save(admin); resolve(); } else { fails++; $("kitErr").textContent = "รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง"; }
        } catch { $("kitErr").textContent = "เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง"; }
        $("kitBtn").disabled = false;
      }));
    }
    $("kitLogin").hidden = true; $("kitLoad").hidden = true; app.hidden = false; $("kitOut").hidden = false;
    return admin;
  }
  const say = Hub.say;
  const nameOf = () => admin && admin.id;
  return { ready, call, signOut, say, nameOf };
})();
