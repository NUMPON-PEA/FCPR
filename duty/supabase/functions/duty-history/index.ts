// ลิงก์ดึงประวัติการอยู่เวร (อ่านอย่างเดียว) — ตรวจ token ผ่าน RPC duty_history (duty_config.history_token)
// GET ?token=...&from=YYYY-MM-DD&to=YYYY-MM-DD&emp=รหัสพนักงาน&format=json|csv
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ITEMS: [string, string][] = [
  ["radio", "วิทยุสื่อสาร รับ-ส่ง"], ["carRadio", "วิทยุรถแก้ไฟ รับ-ส่ง"], ["tot", "โทรศัพท์พื้นฐาน TOT"],
  ["net", "Internet"], ["cctv", "กล้อง CCTV"], ["light", "ไฟส่องสว่างรอบสนง"],
];

const err = (status: number, error: string) =>
  new Response(JSON.stringify({ ok: false, error }), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET") return err(405, "method_not_allowed");
  const q = new URL(req.url).searchParams;
  const token = q.get("token") || "";
  const from = q.get("from") || "", to = q.get("to") || "", emp = (q.get("emp") || "").trim();
  if ((from && !DATE.test(from)) || (to && !DATE.test(to))) return err(400, "bad_date");
  const { data: res, error } = await db.rpc("duty_history", { p_token: token, p_from: from || null, p_to: to || null, p_emp: emp || null });
  if (error) return err(500, "db_error");
  if (!res?.ok) { await new Promise((r) => setTimeout(r, 800)); return err(401, res?.error || "bad_token"); }
  const data = res.rows as any[];
  const rows = (data || []).map((r: any) => ({
    id: r.id, date: r.date, dayType: r.day_type, dayTypeTh: r.day_type === "holiday" ? "วันหยุด" : "วันปกติ", shift: r.shift,
    headId: r.head_id, head: r.head, reporterId: r.reporter_id, reporter: r.reporter,
    assistants: Array.isArray(r.assistants) ? r.assistants : [], weather: r.weather,
    items: Object.fromEntries(ITEMS.map(([k]) => [k, r.items?.[k] ?? { ok: true, note: "" }])),
    createdAt: r.created_at, updatedAt: r.updated_at,
  }));

  if ((q.get("format") || "").toLowerCase() === "csv") {
    const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ["วันที่", "เวลา", "ประเภทวัน", "รหัส พชง.เวร", "พชง.เวร", "ผู้รายงาน", "ผู้ช่วยช่าง", ...ITEMS.map(([, l]) => l), "สภาพอากาศ"];
    const lines = [head, ...rows.map((r) => [r.date, r.shift, r.dayTypeTh, r.headId, r.head, r.reporter, r.assistants.join(", "),
      ...ITEMS.map(([k]) => { const it = (r.items as any)[k]; return it?.ok === false ? "ผิดปกติ" + (it.note ? ` (${it.note})` : "") : "ปกติ"; }), r.weather])];
    return new Response("\ufeff" + lines.map((l) => l.map(esc).join(",")).join("\r\n"), {
      headers: { ...cors, "content-type": "text/csv; charset=utf-8", "content-disposition": 'inline; filename="duty-history.csv"', "cache-control": "no-store" } });
  }
  return new Response(JSON.stringify({ ok: true, count: rows.length, from: from || null, to: to || null, emp: emp ? emp.toUpperCase() : null, rows }), {
    headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
});
