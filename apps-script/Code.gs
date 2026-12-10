/**
 * Backend ของ "ระบบงาน การไฟฟ้าส่วนภูมิภาคสาขาจอมพระ" — เก็บข้อมูลพนักงานใน Google Sheet
 * วิธีติดตั้งดูที่ README ด้านล่างไฟล์นี้ หรือในหน้า Admin
 *
 * Sheet 3 แท็บ: พนักงาน / ลิงก์ระบบ / สิทธิ์
 * ผู้ใช้ทั่วไป: login (รหัสพนักงาน) และ register (สร้างครั้งแรก)
 * Admin: ส่งรหัสผ่านแอดมินมากับทุกคำสั่ง (เก็บเป็นแฮชใน Script Properties)
 */
const SHEET_ID = "1B1wus7l4NpB078BrDTLhjomxmOkBX3imgApG31OTSUY";
const T_EMP = "พนักงาน", T_LINK = "ลิงก์ระบบ", T_ACC = "สิทธิ์", T_LOG = "ประวัติ";
const LOG_HEAD = ["เวลา", "รหัสพนักงาน", "ชื่อ-สกุล", "เหตุการณ์", "รายละเอียด"];

/* ---------- ติดตั้งครั้งแรก: รันฟังก์ชันนี้หนึ่งครั้งใน Apps Script ---------- */
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty("ADMIN_HASH")) setAdminPassword_("Pea12345");
  const ss = SpreadsheetApp.openById(SHEET_ID);
  [[T_EMP, ["รหัสพนักงาน", "ชื่อ", "นามสกุล", "ตำแหน่ง", "สิทธิ์ (user/admin)", "สถานะ (active/blocked)", "ลงทะเบียนเมื่อ", "เข้าใช้ล่าสุด"]],
   [T_LINK, ["รหัสระบบ", "ชื่อระบบ", "คำอธิบาย", "ไอคอน", "ลิงก์ Web App", "ลำดับ"]],
   [T_ACC, ["รหัสพนักงาน", "รหัสระบบ"]],
   [T_LOG, LOG_HEAD]].forEach(([n, h]) => {
    const s = ss.getSheetByName(n) || ss.insertSheet(n);
    if (s.getLastRow() === 0) s.getRange(1, 1, 1, h.length).setValues([h]);
  });
}

/* รันครั้งเดียวเพื่อตั้งรหัสผ่าน Admin ของฐานข้อมูลเป็น Pea12345 */
function resetAdminPassword() { setAdminPassword_("Pea12345"); }

/* ---------- ช่วยเหลือ ---------- */
const sheet_ = n => SpreadsheetApp.openById(SHEET_ID).getSheetByName(n);
const now_ = () => Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
const out_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const hash_ = (salt, pw) => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ":" + pw, Utilities.Charset.UTF_8).map(b => ((b & 255) + 256).toString(16).slice(1)).join("");
function setAdminPassword_(pw) {
  const salt = Utilities.getUuid(), p = PropertiesService.getScriptProperties();
  p.setProperties({ ADMIN_SALT: salt, ADMIN_HASH: hash_(salt, pw) });
}
function isAdmin_(pw) {
  const p = PropertiesService.getScriptProperties(), salt = p.getProperty("ADMIN_SALT"), h = p.getProperty("ADMIN_HASH");
  if (!salt || !h || typeof pw !== "string") return false;
  if (hash_(salt, pw) === h) return true;
  Utilities.sleep(1500); return false; // หน่วงเวลากันเดารหัส
}
const normId_ = v => String(v == null ? "" : v).trim().toUpperCase();
const clean_ = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
function rows_(name) { const s = sheet_(name), n = s.getLastRow(); return n < 2 ? [] : s.getRange(2, 1, n - 1, s.getLastColumn()).getValues(); }
const emp_ = r => ({ id: String(r[0]), name: r[1], surname: r[2], position: r[3], role: r[4] === "admin" ? "admin" : "user", status: r[5] === "blocked" ? "blocked" : "active", created: String(r[6] || ""), last: String(r[7] || "") });
function links_() {
  return rows_(T_LINK).filter(r => r[0] !== "").map(r => ({ id: String(r[0]), name: r[1], desc: r[2], icon: r[3], url: r[4], order: Number(r[5]) || 0 })).sort((a, b) => a.order - b.order);
}
function accessOf_(id) { return rows_(T_ACC).filter(r => String(r[0]) === id).map(r => String(r[1])); }
function linksFor_(e) {
  const all = links_();
  if (e.role === "admin") return all;
  const ok = new Set(accessOf_(e.id));
  return all.filter(l => ok.has(l.id));
}
function findRow_(id) {
  const s = sheet_(T_EMP), v = rows_(T_EMP);
  for (let i = 0; i < v.length; i++) if (String(v[i][0]) === id) return { sheet: s, row: i + 2, data: v[i] };
  return null;
}
const session_ = e => ({ ok: true, employee: e, links: linksFor_(e) });

/* ---------- ประวัติการใช้งาน ---------- */
function log_(e, event, detail) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let s = ss.getSheetByName(T_LOG);
  if (!s) { s = ss.insertSheet(T_LOG); s.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]); }
  s.getRange(s.getLastRow() + 1, 1, 1, 5).setValues([[now_(), "'" + e.id, (e.name + " " + e.surname).trim(), event, detail || ""]]);
}

/* ---------- ทางเข้า ---------- */
function doGet() { return out_({ ok: true, service: "employee-hub" }); }
function doPost(ev) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const q = JSON.parse(ev.postData.contents || "{}"), a = q.action;
    if (a === "login") return out_(login_(q));
    if (a === "register") return out_(register_(q));
    if (a === "log") return out_(userLog_(q));
    if (!isAdmin_(q.pw)) return out_({ ok: false, error: "bad_admin_password" });
    return out_(admin_(a, q));
  } catch (err) { return out_({ ok: false, error: "server_error" }); }
  finally { lock.releaseLock(); }
}

function login_(q) {
  const id = normId_(q.id); if (!id) return { ok: false, error: "empty_id" };
  const f = findRow_(id); if (!f) return { ok: false, error: "not_found" };
  const e = emp_(f.data); if (e.status === "blocked") return { ok: false, error: "blocked" };
  f.sheet.getRange(f.row, 8).setValue(now_());
  if (!q.silent) log_(e, "เข้าสู่ระบบ", "");
  return session_(e);
}
function register_(q) {
  const id = normId_(q.id), name = clean_(q.name, 60), surname = clean_(q.surname, 60), position = clean_(q.position, 80);
  if (!/^[A-Z0-9]{3,20}$/.test(id)) return { ok: false, error: "bad_id" };
  if (!name || !surname || !position) return { ok: false, error: "missing_fields" };
  if (findRow_(id)) return { ok: false, error: "exists" };
  const s = sheet_(T_EMP), t = now_();
  s.getRange(s.getLastRow() + 1, 1, 1, 8).setValues([[id, name, surname, position, "user", "active", t, t]]);
  const e = { id, name, surname, position, role: "user", status: "active", created: t, last: t };
  log_(e, "ลงทะเบียน", position);
  return session_(e);
}

function userLog_(q) {
  const f = findRow_(normId_(q.id)); if (!f) return { ok: false, error: "not_found" };
  const e = emp_(f.data); if (e.status === "blocked") return { ok: false, error: "blocked" };
  if (q.event === "logout") { log_(e, "ออกจากระบบ", ""); return { ok: true }; }
  if (q.event === "open") {
    const l = links_().find(x => x.id === String(q.linkId));
    if (!l || (e.role !== "admin" && accessOf_(e.id).indexOf(l.id) < 0)) return { ok: false, error: "no_access" };
    log_(e, "เปิดระบบ", l.name); return { ok: true };
  }
  return { ok: false, error: "bad_event" };
}

function admin_(a, q) {
  if (a === "check") return { ok: true };
  if (a === "list") {
    const acc = {}; rows_(T_ACC).forEach(r => { (acc[String(r[0])] = acc[String(r[0])] || []).push(String(r[1])); });
    return { ok: true, employees: rows_(T_EMP).filter(r => r[0] !== "").map(emp_), access: acc, links: links_() };
  }
  if (a === "history") {
    const s = SpreadsheetApp.openById(SHEET_ID).getSheetByName(T_LOG), n = s ? s.getLastRow() : 0;
    if (n < 2) return { ok: true, rows: [] };
    const lim = Math.min(Number(q.limit) || 300, 1000), from = Math.max(2, n - 1999);
    let r = s.getRange(from, 1, n - from + 1, 5).getValues().map(x => ({ time: String(x[0]), id: String(x[1]).replace(/^'/, ""), name: x[2], event: x[3], detail: x[4] }));
    if (q.filterId) r = r.filter(x => x.id === normId_(q.filterId));
    if (q.event) r = r.filter(x => x.event === q.event);
    return { ok: true, rows: r.reverse().slice(0, lim) };
  }
  if (a === "setLinks") {
    const list = Array.isArray(q.links) ? q.links.slice(0, 200) : [];
    const s = sheet_(T_LINK), n = s.getLastRow();
    if (n > 1) s.getRange(2, 1, n - 1, 6).clearContent();
    if (list.length) s.getRange(2, 1, list.length, 6).setValues(list.map((l, i) => [clean_(l.id, 30), clean_(l.name, 120), clean_(l.desc, 200), clean_(l.icon, 20), clean_(l.url, 500), i + 1]));
    return { ok: true };
  }
  if (a === "changePassword") {
    if (typeof q.newPw !== "string" || q.newPw.length < 8) return { ok: false, error: "weak_password" };
    setAdminPassword_(q.newPw); return { ok: true };
  }
  const id = normId_(q.id), f = findRow_(id); if (!f) return { ok: false, error: "not_found" };
  if (a === "setAccess") {
    const keep = rows_(T_ACC).filter(r => String(r[0]) !== id);
    const ids = (Array.isArray(q.linkIds) ? q.linkIds : []).map(String);
    const all = keep.concat(ids.map(l => [id, l]));
    const s = sheet_(T_ACC), n = s.getLastRow();
    if (n > 1) s.getRange(2, 1, n - 1, 2).clearContent();
    if (all.length) s.getRange(2, 1, all.length, 2).setValues(all);
    return { ok: true };
  }
  if (a === "update") {
    f.sheet.getRange(f.row, 2, 1, 5).setValues([[clean_(q.name, 60) || f.data[1], clean_(q.surname, 60) || f.data[2], clean_(q.position, 80) || f.data[3], q.role === "admin" ? "admin" : "user", q.status === "blocked" ? "blocked" : "active"]]);
    return { ok: true };
  }
  if (a === "delete") {
    f.sheet.deleteRow(f.row);
    const keep = rows_(T_ACC).filter(r => String(r[0]) !== id), s = sheet_(T_ACC), n = s.getLastRow();
    if (n > 1) s.getRange(2, 1, n - 1, 2).clearContent();
    if (keep.length) s.getRange(2, 1, keep.length, 2).setValues(keep);
    return { ok: true };
  }
  return { ok: false, error: "unknown_action" };
}
