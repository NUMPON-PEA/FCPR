# แบบฟอร์มถอนคืนค่าประกัน (กฟภ.สาขาจอมพระ)

หน้าเว็บกรอก "คำร้องขอถอนคืนค่าประกัน" 3 แบบฟอร์มจากข้อมูลชุดเดียว ส่งออก PDF/PNG ขนาด A4
เก็บข้อมูลใน Supabase (NUMPON-PEA Project) ตาราง `public.refund_docs` ไม่มี PIN

- `index.html` : หน้าเว็บทั้งหมด (รวมภาพพื้นหลังแบบฟอร์มไว้ในไฟล์แล้ว) เปิดที่ https://numpon-pea.github.io/FCPR/refund/
- `supabase/schema.sql` : คำสั่งสร้างตาราง (รันใน SQL Editor ถ้าต้องสร้างใหม่)

ข้อมูลเก็บแยกตาม `col` : records (ตามหมายเลขผู้ใช้ไฟ), history (สมุดประวัติ), agents (ผู้รับมอบอำนาจ), settings (รายชื่อ ผจก./พชง.)

- `tests/ui-test.js` : ทดสอบหน้าเว็บ (Playwright จำลอง Supabase) รัน `node refund/tests/ui-test.js`
