#!/usr/bin/env python3
"""สร้าง standby-template.xlsx จากไฟล์แบบฟอร์มจริง โดยล้างข้อมูลส่วนบุคคลออก
(ชื่อ รหัสพนักงาน เงินเดือน วันเวลาอยู่เวร ค่า cache ของสูตร ข้อมูลเมตา)
ใช้: python3 tools/make_standby_template.py <ไฟล์ต้นฉบับ.xlsx> standby-template.xlsx
ข้อมูลจริงจะถูกเติมตอนส่งออกในหน้า standby.html (เฉพาะ admin)"""
import sys, re, zipfile
from lxml import etree

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
N = {"m": NS}
RENAME = {  # ชื่อชีตเดิม (ตามไฟล์ต้นฉบับ) -> ชื่อกลาง
    "นายสยมภู ชื่อเพราะ": "พนักงาน1", "นายอรรถพล สติภา": "พนักงาน2", "นายกันตภณ เกษรจันทร์": "พนักงาน3",
    "นายนำพล บุญมีมาก ": "พนักงาน4", "นายนภกร งามจบ": "พนักงาน5", "นายพงษ์ศิริชัย": "พนักงาน6"}
EMP_SHEETS = ["sheet3", "sheet4", "sheet5", "sheet6", "sheet7", "sheet8"]

def col_row(ref):
    m = re.match(r"([A-Z]+)(\d+)$", ref); return m.group(1), int(m.group(2))

def clear_cell(c):
    for ch in list(c): c.remove(ch)
    if "t" in c.attrib: del c.attrib["t"]

def main(src, dst):
    zin = zipfile.ZipFile(src)
    files = {n: zin.read(n) for n in zin.namelist()}
    parse = lambda n: etree.fromstring(files[n])
    ser = lambda root: etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)

    # --- ลบข้อมูลเมตา/ส่วนเสริมที่อาจมีข้อมูลส่วนตัว
    for n in [n for n in files if n.startswith("customXml/") or n in ("docProps/custom.xml", "xl/calcChain.xml")]:
        del files[n]
    ct = files["[Content_Types].xml"].decode()
    ct = re.sub(r'<Override[^>]*(customXml|custom\.xml|calcChain)[^>]*/>', "", ct)
    ct = re.sub(r'<Default Extension="bin"[^>]*/>', lambda m: m.group(0), ct)
    files["[Content_Types].xml"] = ct.encode()
    rels = files["_rels/.rels"].decode()
    rels = re.sub(r'<Relationship [^>]*custom-properties[^>]*/>', "", rels)
    files["_rels/.rels"] = rels.encode()
    wr = files["xl/_rels/workbook.xml.rels"].decode()
    wr = re.sub(r'<Relationship [^>]*(customXml|calcChain)[^>]*/>', "", wr)
    files["xl/_rels/workbook.xml.rels"] = wr.encode()
    files["docProps/core.xml"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>ค่าอยู่เวร Standby</dc:title></cp:coreProperties>').encode()
    files["docProps/app.xml"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>').encode()

    # --- workbook.xml: ชื่อชีต, ช่วงพิมพ์, absPath, คำนวณใหม่เมื่อเปิดไฟล์
    wb = files["xl/workbook.xml"].decode()
    wb = re.sub(r'<mc:AlternateContent.*?</mc:AlternateContent>', "", wb, flags=re.S)
    wb = re.sub(r'<calcPr[^>]*/>', "", wb)
    wb = wb.replace("</workbook>", '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>') if "<calcPr" not in wb else wb
    # calcPr ต้องอยู่หลัง definedNames
    for old, new in RENAME.items(): wb = wb.replace(old, new)
    files["xl/workbook.xml"] = wb.encode()

    # --- sharedStrings
    sst = parse("xl/sharedStrings.xml")
    sis = sst.findall("m:si", N)

    sheets = {n: parse(f"xl/worksheets/{n}.xml") for n in ["sheet1", "sheet2"] + EMP_SHEETS}

    def clear(sheet, refs):
        for c in sheets[sheet].iterfind(".//m:c", N):
            if c.get("r") in refs and c.find("m:f", N) is None: clear_cell(c)

    clear("sheet1", {"B10", "G5", "A19", "A20", "A21", "A22", "A23", "A24", "A27", "D29", "A5"})
    clear("sheet2", {"D2", "D3", "G50", "J12", "E12"})
    day_cols = {"B", "C", "D", "F", "G"}
    for sh in EMP_SHEETS:
        refs = {"E3", "L3", "E4", "A50", "G50", "N2", "Q2", "M50"}
        for c in sheets[sh].iterfind(".//m:c", N):
            col, row = col_row(c.get("r"))
            if 11 <= row <= 41 and col in day_cols: refs.add(c.get("r"))
        clear(sh, refs)

    # --- สูตร: เปลี่ยนชื่อชีตอ้างอิง + ลบค่า cache
    def fix_formula(f):
        t = f.text or ""
        for old, new in RENAME.items():
            t = t.replace("'" + old + "'!", "'" + new + "'!").replace(old + "!", "'" + new + "'!")
        f.text = t
    for root in sheets.values():
        for c in root.iterfind(".//m:c", N):
            f = c.find("m:f", N)
            if f is not None:
                fix_formula(f)
                v = c.find("m:v", N)
                if v is not None: c.remove(v)
                if c.get("t") in ("str", "s", "e", "b"): del c.attrib["t"]

    # --- สร้าง sharedStrings ใหม่ เหลือเฉพาะข้อความที่ยังใช้
    used = []
    for root in sheets.values():
        for c in root.iterfind(".//m:c[@t='s']", N):
            v = c.find("m:v", N); i = int(v.text)
            if i not in used: used.append(i)
    remap = {old: new for new, old in enumerate(used)}
    for root in sheets.values():
        for c in root.iterfind(".//m:c[@t='s']", N):
            v = c.find("m:v", N); v.text = str(remap[int(v.text)])
    for si in sis: sst.remove(si)
    for i in used: sst.append(sis[i])
    sst.set("count", str(len(used))); sst.set("uniqueCount", str(len(used)))
    files["xl/sharedStrings.xml"] = ser(sst)
    for n, root in sheets.items(): files[f"xl/worksheets/{n}.xml"] = ser(root)

    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", files.pop("[Content_Types].xml"))
        for n, b in files.items(): z.writestr(n, b)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
