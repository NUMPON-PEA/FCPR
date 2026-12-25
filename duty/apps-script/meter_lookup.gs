/**
 * เพิ่มลงในโปรเจ็กต์ Apps Script "PEA Smart Meter Planner - กฟส.จอมพระ"
 * ให้หน้า Standby (numpon-pea.github.io/FCPR/duty/) ค้นตำแหน่งอุปกรณ์จากฐานข้อมูลนี้ได้
 *
 * วิธีติดตั้ง
 * 1. เปิดโปรเจ็กต์ Apps Script เดิม > เพิ่มไฟล์ใหม่ (สคริปต์) วางโค้ดนี้ทั้งหมด
 * 2. แก้ฟังก์ชัน doGet(e) เดิม ให้บรรทัดแรกเป็น
 *      if (e && e.parameter && e.parameter.action === 'meter') return meterLookup_(e.parameter.q);
 *    (ส่วนที่เหลือของ doGet เดิมไม่ต้องแก้)
 * 3. ทำให้ใช้งานได้ > จัดการการทำให้ใช้งานได้ > แก้ไข (ไอคอนดินสอ) > เวอร์ชัน: เวอร์ชันใหม่ > ทำให้ใช้งานได้
 *    (ใช้ URL เดิม ไม่ต้องสร้างการทำให้ใช้งานได้ใหม่)
 * 4. ทดสอบ: เปิด .../exec?action=meter&q=6700555159 ต้องเห็นข้อความ JSON
 *
 * ความเป็นส่วนตัว: ส่งกลับเฉพาะเลขมิเตอร์ ประเภทอุปกรณ์ หมู่บ้าน/ตำบล กระแส และพิกัด
 * ไม่ส่งชื่อ เบอร์โทร หรือบ้านเลขที่ของผู้ใช้ไฟ และต้องพิมพ์เลขตรงทั้งหมด (ไม่ส่งรายการทั้งฐานข้อมูล)
 */
function meterLookup_(q) {
  q = String(q || '').replace(/\D/g, '');
  var out = { ok: true, q: q, locations: [] };
  if (q.length >= 4) {
    var digits = function (v) { return String(v || '').replace(/\D/g, ''); };
    var data = getMeterData() || [];
    for (var i = 0; i < data.length && out.locations.length < 5; i++) {
      var x = data[i];
      if (digits(x.meter) !== q && digits(x.ca) !== q) continue;
      var lat = parseFloat(x.lat), lng = parseFloat(x.lng);
      if (!isFinite(lat) || !isFinite(lng)) continue;
      out.locations.push({
        meter: String(x.meter || ''),
        eqType: String(x.eqType || ''),
        village: String(x.village || ''),
        moo: String(x.moo || ''),
        tumbon: String(x.tumbon || ''),
        ampere: String(x.ampere || ''),
        lat: lat,
        lng: lng
      });
    }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
