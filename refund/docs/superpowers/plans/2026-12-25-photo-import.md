# นำเข้าข้อมูลจากรูปถ่าย Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** ปุ่ม "ถ่ายรูป / เลือกรูป" อ่านบัตรประชาชน/ทะเบียนบ้านด้วย Tesseract.js ในเครื่อง แล้วกรอกช่องผ่าน `parseCard`
**Architecture:** ไฟล์ OCR อยู่ใน `refund/ocr/` (tesseract.min.js, worker.min.js, tesseract-core-simd-lstm.wasm.js, tha.traineddata.gz — Tesseract.js 7, Apache-2.0); โหลดสคริปต์เมื่อกดใช้ครั้งแรก; worker สร้างครั้งเดียวแล้วใช้ซ้ำ
**Tech Stack:** HTML/JS, Tesseract.js 7 (`createWorker('tha',1,{workerPath,corePath:<simd-lstm file>,langPath,gzip:true})`), Playwright
**Spec:** `refund/docs/superpowers/specs/2026-12-25-photo-import-design.md`

## Global Constraints
- ไม่มี request ออกนอกโดเมนของหน้าเว็บตอนอ่านรูป; ไม่เก็บรูป (ไม่ลง localStorage/Supabase), ล้างรูปย่อ+input หลังอ่าน
- ภาพ A4 เหมือนเดิม (canvasHashes); การวางข้อความเดิมยังทำงาน (importCA)
- การทดสอบใช้รูปบัตร/ทะเบียนบ้านจำลองที่สร้างเอง ไม่ใช้ข้อมูลคนจริง

## Review Focus
- รูปที่อ่านไม่ออกเลย (รูปว่าง) → ข้อความ "อ่านรูปไม่ได้" ไม่ค้าง ปุ่มกลับมากดได้ (ocrBlank)
- เลือกรูปซ้ำไฟล์เดิมสองครั้ง → อ่านได้ทั้งสองครั้ง (input ถูกล้าง) (ocrIdCard รันสองรอบ)
- ทะเบียนบ้าน: เลขรหัสประจำบ้านต้องไม่ไปลงเลขบัตรหรือใบเสร็จเงินประกัน (ocrHouseReg)
- วันเกิดบนบัตรต้องไม่ถูกใช้เป็นวันออกบัตร (ocrIdCard)
- ไฟล์ไม่ใช่รูป → แจ้ง "เลือกไฟล์รูปภาพ" (ocrNotImage)

---
### Task 1: กฎตัวอ่านข้อความจากบัตร/ทะเบียนบ้าน (`parseCard`)
**Files:** Modify `refund/index.html`; Test `refund/tests/ui-test.js`; test server เปลี่ยนจาก file:// เป็น http (worker ต้องการ)
- [ ] ทดสอบ `parseIdText`/`parseHouseText`: วางข้อความ OCR ตัวอย่าง (มี "ํา" แยก, วันที่อยู่บรรทัดเหนือ "วันออกบัตร  วันบัตรหมดอายุ", ที่อยู่สองบรรทัด) → g_agName="นายสมชาย ทดสอบดี", g_agId="1-1037-00123-45-6", agNo="123/4", agMoo="5", agTambon/agAmphoe="จอมพระ", agProv="สุรินทร์", agIssue="2020-01-10", agExp="2029-01-09"; ทะเบียนบ้าน → agNo="88", agMoo="7", agTambon="บุแกรง", agProv="สุรินทร์", agId และ depRcpt ว่าง
- [ ] RED → แก้ parseCard (normalize ํา→ำ, ป้าย "ชื่อตัวและชื่อสกุล", วันที่เหนือป้าย, ที่อยู่ต่อบรรทัด จ./อ./ต., ข้าม fallback ใบเสร็จเมื่อเป็นบัตร/ทะเบียนบ้าน) → GREEN, suite ผ่าน → commit
### Task 2: ปุ่มถ่ายรูป + OCR ในเครื่อง
**Files:** Create `refund/ocr/*`; Modify `refund/index.html`; Test ui-test.js
**Interfaces:** `#photoBtn`, `#photoFile` (input file accept image/*), `#ocrStatus`, `#ocrThumb`; `ocrFile(file: File): Promise<void>`
- [ ] ทดสอบ `ocrIdCard`, `ocrHouseReg`, `ocrBlank`, `ocrNotImage`, `ocrPrivacy` (ทุก request ระหว่างอ่านเป็น localhost) → RED
- [ ] ใช้งาน: ย่อรูป ≤2000px + ขาวดำ + ยืดคอนทราสต์ใน canvas; แถบ % จาก logger; ข้อความลง `#cardText` แล้ว `importCard()`; ลากวาง/Ctrl+V รูปในกล่องนำเข้า → GREEN → commit, merge main, push, ตรวจหน้าจริง
