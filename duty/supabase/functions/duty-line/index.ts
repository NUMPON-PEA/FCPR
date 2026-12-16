// LINE BOT "PEA จอมพระ" — ส่งรายงานเวรเข้ากลุ่ม LINE + จับ Group ID ผ่าน webhook
// Secrets ที่ต้องตั้ง: LINE_CHANNEL_TOKEN (Channel access token), LINE_CHANNEL_SECRET (Channel secret)
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const TOKEN = Deno.env.get("LINE_CHANNEL_TOKEN") ?? "";
const SECRET = Deno.env.get("LINE_CHANNEL_SECRET") ?? "";

async function verifySig(body: string, sig: string) {
  if (!SECRET || !sig) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  let bin = "";
  mac.forEach((b) => (bin += String.fromCharCode(b)));
  const exp = btoa(bin);
  if (exp.length !== sig.length) return false;
  let d = 0;
  for (let i = 0; i < exp.length; i++) d |= exp.charCodeAt(i) ^ sig.charCodeAt(i);
  return d === 0;
}

const line = (path: string, payload: unknown) =>
  fetch("https://api.line.me/v2/bot/message/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + TOKEN },
    body: JSON.stringify(payload),
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  const raw = await req.text();

  // ---------- Webhook จาก LINE ----------
  const sig = req.headers.get("x-line-signature");
  if (sig !== null) {
    if (!(await verifySig(raw, sig))) return json({ ok: false, error: "bad_signature" }, 401);
    const body = JSON.parse(raw || "{}");
    for (const ev of body.events ?? []) {
      const src = ev.source ?? {};
      if (src.type !== "group") continue;
      const t = ev.type === "message" && ev.message?.type === "text" ? String(ev.message.text).trim() : "";
      if (ev.type === "join" || t === "ตั้งกลุ่มรายงาน") {
        await db.from("duty_config").upsert({ key: "line_group", value: { id: src.groupId }, updated_at: new Date().toISOString() });
        if (ev.replyToken) await line("reply", { replyToken: ev.replyToken, messages: [{ type: "text", text: "🤖 PEA จอมพระ พร้อมส่งรายงานเวรเข้ากลุ่มนี้แล้วครับ" }] });
      }
    }
    return json({ ok: true });
  }

  // ---------- เรียกจากหน้าแอป: ส่งรายงานของเวรที่บันทึกไว้ ----------
  let p: { emp_id?: string; log_id?: string; force?: boolean };
  try { p = JSON.parse(raw); } catch { return json({ ok: false, error: "bad_json" }, 400); }
  if (!TOKEN) return json({ ok: false, error: "not_configured" });

  const { data: emp } = await db.from("fcpr_employees").select("id,status").eq("id", String(p.emp_id ?? "").trim().toUpperCase()).maybeSingle();
  if (!emp || emp.status !== "active") return json({ ok: false, error: "not_found" });

  const { data: log } = await db.from("duty_logs").select("*").eq("id", String(p.log_id ?? "")).maybeSingle();
  if (!log) return json({ ok: false, error: "log_not_found" });
  if (log.head_id !== emp.id && log.reporter_id !== emp.id) return json({ ok: false, error: "forbidden" });
  if (log.sent && !p.force) return json({ ok: false, error: "already_sent" });

  const { data: cfg } = await db.from("duty_config").select("value").eq("key", "line_group").maybeSingle();
  const group = cfg?.value?.id;
  if (!group) return json({ ok: false, error: "no_group" });

  // ส่งเฉพาะข้อความที่ระบบสร้างจากข้อมูลเวรในฐานข้อมูล ไม่รับข้อความจากหน้าเว็บ
  const res = await line("push", { to: group, messages: [{ type: "text", text: String(log.text).slice(0, 4900) }] });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    return json({ ok: false, error: res.status === 429 ? "quota" : "line_" + res.status, detail });
  }
  await db.from("duty_logs").update({ sent: true, sent_at: new Date().toISOString() }).eq("id", log.id);
  return json({ ok: true });
});
