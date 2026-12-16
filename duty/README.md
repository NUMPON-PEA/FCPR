# บันทึกเวรแก้ไฟ กฟส.จอมพระ

เว็บแอปมือถือสำหรับบันทึกเวรแก้ไฟและส่งรายงานเข้ากลุ่ม LINE เปิดที่ `/duty/` ของเว็บ FCPR

- **หน้าเว็บ:** `index.html` ไฟล์เดียว อ่านค่า Supabase จาก `../config.json` ของ FCPR
- **ฐานข้อมูล:** Supabase โปรเจ็กต์ NUMPON-PEA Project ใช้ตาราง `fcpr_employees` เดิมเป็นรายชื่อพนักงาน
  และเพิ่มตาราง `duty_logs`, `duty_config` (เปิด RLS ไม่มี policy เข้าถึงผ่านฟังก์ชัน `duty_*` เท่านั้น)
- **LINE BOT "PEA จอมพระ":** Edge Function `duty-line`

## สิทธิ์
- พนักงานทั่วไป: เข้าด้วยรหัสพนักงาน บันทึกเวรในชื่อตัวเอง ดูรายงาน แก้สถานะส่ง/ไม่ส่งของเวรตัวเอง
- ผู้ดูแล (role = admin ใน `fcpr_employees`): ยืนยันด้วยรหัสผ่านเดียวกับหน้า Admin ของ FCPR จึงเลือก พชง.เวร แทนคน แก้/ลบรายการ และตั้งตัวเลือกสภาพอากาศได้

## ติดตั้งฝั่ง Supabase
1. รัน `supabase/001_duty_log_app.sql` แล้วตามด้วย `002_head_phone.sql` ใน SQL Editor (ทำไปแล้วในโปรเจ็กต์ปัจจุบัน)
2. Deploy `supabase/functions/duty-line` โดยปิด **Verify JWT** (ฟังก์ชันตรวจสิทธิ์เอง)
3. ตั้ง Secrets ใน Edge Functions: `LINE_CHANNEL_TOKEN` และ `LINE_CHANNEL_SECRET`
   (ห้ามใส่ลงใน repo นี้ซึ่งเป็นสาธารณะ)

## ตั้งค่า LINE BOT
1. https://developers.line.biz/console/ สร้าง Channel แบบ Messaging API ชื่อ **PEA จอมพระ**
2. คัดลอก Channel secret และออก Channel access token (long-lived) ไปใส่เป็น Secrets ข้างต้น
3. Webhook URL = `https://<project-ref>.supabase.co/functions/v1/duty-line` แล้วเปิด Use webhook
4. เปิด Allow bot to join group chats ปิด Auto-reply / Greeting
5. เชิญ BOT เข้ากลุ่ม ถ้า BOT ไม่ตอบ ให้พิมพ์ `ตั้งกลุ่มรายงาน` ในกลุ่ม

โควตาข้อความฟรีของ LINE OA นับตาม จำนวนสมาชิกในกลุ่ม × จำนวนครั้งที่ส่ง ถ้าไม่พอ ใช้ปุ่ม "ส่งผ่าน LINE ของฉัน" ได้ ไม่ใช้โควตา

## ความปลอดภัย
- ระบบตรวจรหัสพนักงานอย่างเดียว (ไม่มีรหัสผ่าน) สำหรับผู้ใช้ทั่วไป เหมือนระบบ FCPR เดิม
- BOT ส่งเฉพาะข้อความที่ฐานข้อมูลสร้างจากข้อมูลเวร ไม่รับข้อความจากหน้าเว็บ และส่งได้เฉพาะเวรที่ผู้เรียกเป็น พชง.เวร หรือผู้รายงาน
