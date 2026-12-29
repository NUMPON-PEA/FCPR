// ทดสอบหน้าเว็บด้วย Playwright โดยจำลอง Supabase: node tests/ui-test.js [--baseline] [ชื่อการทดสอบ ...]
const {chromium}=require('playwright'), fs=require('fs'), path=require('path'), crypto=require('crypto');
const ROOT=path.join(__dirname,'..'), BASE=path.join(__dirname,'canvas-baseline.json');
let URL='';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.gz':'application/gzip','.wasm':'application/wasm','.json':'application/json','.png':'image/png'};
const server=require('http').createServer((q,r)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
  r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);});
const args=process.argv.slice(2), MAKE_BASE=args.includes('--baseline'), only=args.filter(a=>!a.startsWith('--'));
async function open(b,vp,ctxOpt){
  const store={}, p=ctxOpt?await (await b.newContext(Object.assign({viewport:vp||{width:1366,height:768}},ctxOpt))).newPage():await b.newPage({viewport:vp||{width:1366,height:768}}); p.errors=[];
  p.on('pageerror',e=>p.errors.push(e.message));
  await p.route('**/fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await p.route('**/rest/v1/**',async r=>{
    const u=new (require('url').URL)(r.request().url()), m=r.request().method();
    if(u.pathname.endsWith('/rpc/duty_ca_find')){ const q=JSON.parse(r.request().postData()||'{}').p_q; p.caCalls=(p.caCalls||0)+1;
      const rows=q==='020099990001'?[{ca:'020099990001',name:'นายทดสอบ ฐานข้อมูล',address_no:'65',address:'',moo:'ม.12',village:'บ.เสียงชัย',tumbol:'ต.บุแกรง',amphoe:'อ.จอมพระ',changwat:'จ.สุรินทร์'}]:[];
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,staff:true,rows})}); }
    if(u.pathname.endsWith('/rpc/refund_staff')) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{kind:'mgr',full_name:'นายอำนาจ เกษรบัว'},{kind:'emp',full_name:'นายนำพล บุญมีมาก'}])});
    if(m==='GET'){const c=(u.searchParams.get('col')||'').slice(3);return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(Object.entries(store).filter(([k])=>!c||k.startsWith(c+'|')).map(([,v])=>v))})}
    if(m==='POST'){const d=JSON.parse(r.request().postData());store[d.col+'|'+d.id]={id:d.id,updated:d.updated,data:d.data};return r.fulfill({status:201,body:''})}
    if(m==='DELETE'){delete store[u.searchParams.get('col').slice(3)+'|'+u.searchParams.get('id').slice(3)];return r.fulfill({status:204,body:''})}
  });
  await p.goto(URL); await p.waitForTimeout(1500); p.store=store; return p;
}
async function fillCust(p,v){await p.fill('#f_cust',v); await p.dispatchEvent('#f_cust','input');}
async function pasteImport(p,txt){await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(200);
  await p.fill('#cardText',txt); await p.$eval('#cardGo',e=>e.click()); await p.waitForTimeout(300);}
async function expectFields(p,want){
  const got=await p.evaluate(ks=>{const o={};ks.forEach(k=>{const e=document.getElementById('g_'+k)||document.getElementById('f_'+k);o[k]=e?e.value:'(ไม่มีช่อง)'});return o},Object.keys(want));
  const bad=Object.keys(want).filter(k=>got[k]!==want[k]).map(k=>k+'='+JSON.stringify(got[k])+' (ต้องเป็น '+JSON.stringify(want[k])+')');
  if(bad.length) throw new Error(bad.join(', '));
}
// เอกสารจำลอง (ข้อมูลสมมติ ไม่ใช่บุคคลจริง) วาดด้วยฟอนต์ไทยในเครื่อง แล้วถ่ายภาพเป็น PNG
const ID_CARD=`<div style="width:1000px;height:630px;background:#e9f1f7;font-family:Loma;color:#123;padding:30px 40px;box-sizing:border-box;line-height:1.5">
 <div style="font-size:32px;font-weight:bold">บัตรประจำตัวประชาชน &nbsp; Thai National ID Card</div>
 <div style="font-size:28px">เลขประจำตัวประชาชน &nbsp; 1 1037 00123 45 6</div>
 <div style="font-size:34px;font-weight:bold">ชื่อตัวและชื่อสกุล &nbsp; นาย สมชาย ทดสอบดี</div>
 <div style="font-size:24px;padding-left:110px">Name Mr. Somchai<br>Last name Thodsobdee</div>
 <div style="font-size:28px;padding-left:110px">เกิดวันที่ &nbsp;15 มี.ค. 2520<br>ศาสนา พุทธ</div>
 <div style="font-size:28px">ที่อยู่ &nbsp;123/4 หมู่ที่ 5 ต.จอมพระ อ.จอมพระ<br><span style="padding-left:110px">จ.สุรินทร์</span></div>
 <div style="display:flex;justify-content:space-between;width:640px;font-size:24px;margin-top:20px"><span>10 ม.ค. 2563</span><span>9 ม.ค. 2572</span></div>
 <div style="display:flex;justify-content:space-between;width:640px;font-size:20px"><span>วันออกบัตร</span><span>วันบัตรหมดอายุ</span></div></div>`;
const HOUSE=`<div style="width:900px;height:520px;background:#fffdf6;font-family:Loma;color:#222;padding:30px 40px;box-sizing:border-box;font-size:28px;line-height:1.8">
 <div style="font-size:32px;font-weight:bold;text-align:center">ทะเบียนบ้าน (ท.ร.14)</div>
 <div>เลขรหัสประจำบ้าน &nbsp; 32010123456</div><div>ที่อยู่ &nbsp; บ้านเลขที่ 88 &nbsp; หมู่ที่ 7</div>
 <div>ตำบล บุแกรง &nbsp; อำเภอ จอมพระ &nbsp; จังหวัด สุรินทร์</div><div>ชื่อหมู่บ้าน -</div></div>`;
async function makeDoc(b,html){const p=await b.newPage({viewport:{width:1100,height:700}}); await p.setContent('<body style="margin:0">'+html+'</body>'); const buf=await p.locator('body>div').screenshot(); await p.close(); return buf}
async function cropGo(p){ await p.waitForSelector('#cropDlg:not([hidden])',{timeout:10000}); await p.click('#cropGo'); }
const inView=(p,sel)=>p.$eval(sel,e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth});
const T={
  async canvasHashes(b){
    const p=await open(b); await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300); await fillCust(p,'020011112222');
    const h={}; for(const d of [1,2,3]){await p.click('#doc'+d); await p.waitForTimeout(500);
      h[d]=crypto.createHash('sha256').update(await p.$eval('#cv',c=>c.toDataURL())).digest('hex').slice(0,16);}
    if(MAKE_BASE){fs.writeFileSync(BASE,JSON.stringify(h,null,1));return 'baseline '+JSON.stringify(h)}
    const want=JSON.parse(fs.readFileSync(BASE,'utf8')); for(const d in want) if(want[d]!==h[d]) throw new Error('แบบที่ '+d+' ภาพเปลี่ยน '+h[d]+' != '+want[d]);
    return JSON.stringify(h);
  },
  async htmlForms(b){
    const src=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
    if(/data:image\/jpeg;base64/.test(src)) throw new Error('ยังมีภาพพื้นหลังฝังในหน้า');
    const p=await open(b); await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await fillCust(p,'020011112222');
    const long='นางสาวสมศรีวิไลวรรณ ประเสริฐศักดิ์สิทธิ์ยิ่งใหญ่';
    await p.evaluate(v=>{const set=(k,x)=>document.querySelectorAll('[data-k="'+k+'"]').forEach(e=>{e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}))});
      set('name',v); set('agName',v); set('houseAddr','999/99 หมู่ 12 ต.เมืองลีง อ.จอมพระ จ.สุรินทร์ 32180'); set('agId','3-3204-00169-00-8'); set('wo','110020325622');},long);
    await p.waitForTimeout(300);
    const bad=[];
    for(const d of [1,2,3]){
      await p.click('#doc'+d); await p.waitForTimeout(400);
      const r=await p.evaluate(()=>{const pv=document.getElementById('pv'), pg=pv.querySelector('.pg'), R=pg.getBoundingClientRect(), u=841.9/R.height;
        let bottom=0; [...pg.children].forEach(c=>{if(!c.classList.contains('ft')) bottom=Math.max(bottom,c.getBoundingClientRect().bottom)});
        const ft=pg.querySelector('.ft'); const limit=ft?ft.getBoundingClientRect().top:R.bottom;
        const cv=document.getElementById('cv'), x=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data; let ink=0; for(let i=0;i<x.length;i+=40) if(x[i]<128) ink++;
        let wide=0; pg.querySelectorAll('.frow,.p').forEach(e=>{if(e.getBoundingClientRect().right>R.right+1) wide++});
        const cs=getComputedStyle(pg), cm=parseFloat(cs.width)/96*2.54, cmh=parseFloat(cs.height)/96*2.54;
        const broken=[...pg.querySelectorAll('.frow')].filter(r=>{const ks=[...r.children].filter(c=>c.textContent.trim()||c.classList.contains('ld'));
          if(!ks.length) return false; const lh=parseFloat(getComputedStyle(r).lineHeight);
          return r.classList.contains('wrap')||r.getBoundingClientRect().height>lh*1.5}).map(r=>r.textContent.trim().slice(0,30));
        const tiny=[...pg.querySelectorAll('.ld .v')].filter(e=>e.textContent.trim()&&parseFloat(getComputedStyle(e).fontSize)<14*4/3*0.84).map(e=>e.textContent.trim());
        return {text:pv.textContent, fits:bottom<=limit+1, wide, tiny, cm, cmh, broken, ink, w:cv.width, h:cv.height, ticks:pg.querySelectorAll('.cb svg').length, ring:[...pg.querySelectorAll('.ring')].map(e=>e.parentNode.textContent)}});
      if(r.w!==2480||r.h!==3508) bad.push('แบบ '+d+' canvas '+r.w+'x'+r.h);
      if(!r.fits) bad.push('แบบ '+d+' ล้นหน้า');
      if(r.wide) bad.push('แบบ '+d+' มี '+r.wide+' บรรทัดล้นขอบขวา');
      if(r.ink<500) bad.push('แบบ '+d+' canvas ว่าง');
      if(r.tiny.length) bad.push('แบบ '+d+' ข้อมูลตัวเล็กเกิน: '+r.tiny.join(', '));
      if(Math.abs(r.cm-21)>0.01||Math.abs(r.cmh-29.7)>0.01) bad.push('แบบ '+d+' กระดาษ '+r.cm.toFixed(2)+'x'+r.cmh.toFixed(2)+' ซม.');
      if(r.broken.length) bad.push('แบบ '+d+' ตัดบรรทัด: '+r.broken.join(' | '));
      const want={1:['คำร้องขอถอนคืนค่าประกัน','020011112222','110020325622',long],2:['หนังสือรับรองใบเสร็จรับเงินประกันการใช้ไฟฟ้าสูญหาย',long,'3-3204-00169-00-8','999/99'],3:['ขอให้จ่ายเงินโดยโอนเข้าบัญชีเงินฝาก',long,'020011112222','หมายเหตุ']}[d];
      want.forEach(t=>{if(!r.text.includes(t)) bad.push('แบบ '+d+' ไม่มีข้อความ "'+t+'"')});
      if(d===1&&r.ticks!==2) bad.push('แบบ 1 เครื่องหมายติ๊ก '+r.ticks+' (ควร 2: ประเภทคำร้อง + สภาพมิเตอร์)');
      if(d>1&&JSON.stringify(r.ring)!=='["บัตรประจำตัวประชาชน"]') bad.push('แบบ '+d+' วงกลมประเภทบัตร '+JSON.stringify(r.ring));
    }
    if(p.errors.length) bad.push('JS error: '+p.errors[0]);
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async caLookup(b){
    // หมายเลขผู้ใช้ไฟ 12 หลัก → ค้นจาก DATA_CA_FCPR (duty_ca_find): ช่องว่างเติมให้, ช่องที่กรอกแล้วไม่ทับ
    const p=await open(b), bad=[]; await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await fillCust(p,'020099990001'); await p.waitForTimeout(900);
    const v=await p.evaluate(()=>({name:document.getElementById('f_name').value, ag:(document.querySelector('[data-k="agName"]')||{}).value, house:(document.querySelector('[data-k="houseAddr"]')||{}).value}));
    if(v.name!=='นายทดสอบ ฐานข้อมูล') bad.push('ชื่อ '+JSON.stringify(v.name));
    if(v.ag!=='นายทดสอบ ฐานข้อมูล') bad.push('ชื่อผู้ร้องขอไม่ตาม '+JSON.stringify(v.ag));
    if(v.house!=='65 ม.12 บ.เสียงชัย ต.บุแกรง อ.จอมพระ จ.สุรินทร์') bad.push('สถานที่ใช้ไฟ '+JSON.stringify(v.house));
    // กรอกชื่อเองแล้ว → ไม่ทับ แต่มีปุ่มให้ใช้ข้อมูลจากฐานข้อมูล
    await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await p.fill('#f_name','นางพิมพ์เอง'); await p.dispatchEvent('#f_name','input');
    await fillCust(p,'020099990001'); await p.waitForTimeout(900);
    if(await p.$eval('#f_name',e=>e.value)!=='นางพิมพ์เอง') bad.push('ทับชื่อที่กรอกเอง');
    const btn=await p.$('#useCa'); if(!btn) bad.push('ไม่มีปุ่มใช้ข้อมูลจากฐานข้อมูล');
    else { await btn.click(); await p.waitForTimeout(300); if(await p.$eval('#f_name',e=>e.value)!=='นายทดสอบ ฐานข้อมูล') bad.push('กดปุ่มแล้วชื่อไม่เปลี่ยน'); }
    // ไม่พบ → ไม่เปลี่ยนอะไร, หมายเลขไม่ครบ 12 หลัก → ไม่ค้น
    const calls=p.caCalls; await fillCust(p,'02009999'); await p.waitForTimeout(900); if(p.caCalls!==calls) bad.push('ค้นทั้งที่หมายเลขไม่ครบ');
    await fillCust(p,'020011112222'); await p.waitForTimeout(900);
    if(!(await p.textContent('#custResult')).includes('ไม่พบ')) bad.push('ไม่บอกว่าไม่พบในฐานข้อมูล');
    if(p.errors.length) bad.push('JS error: '+p.errors[0]);
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async multiDeposit(b){
    // เงินประกันมีใบเสร็จมากกว่า 1 ใบ: ปุ่มเพิ่มใบเสร็จ, แบบฟอร์มพิมพ์เลขที่ทุกใบ + ยอดรวม, ลบได้, นำเข้าจากหน้า CA ได้ทุกใบ
    const p=await open(b), bad=[]; await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await fillCust(p,'020011112222');
    const set=async(sel,v)=>{await p.fill(sel,v); await p.dispatchEvent(sel,'input'); await p.press(sel,'Tab')};
    await set('#f_depRcpt','892423'); await set('#f_depDate','4/11/2554'); await set('#f_depAmt','300');
    const add=await p.$('#sections [data-depadd]'); if(!add) throw new Error('ไม่มีปุ่มเพิ่มใบเสร็จเงินประกัน');
    await add.click(); await p.waitForTimeout(300);
    if(!(await p.$('#f_depRcpt2'))) throw new Error('กดเพิ่มแล้วไม่มีช่องใบเสร็จที่ 2');
    await set('#f_depRcpt2','892500'); await set('#f_depDate2','5/1/2555'); await set('#f_depAmt2','200');
    await p.waitForTimeout(400);
    const txt=async d=>{await p.click('#doc'+d); await p.waitForTimeout(400); return p.$eval('#pv',e=>e.textContent)};
    const t1=await txt(1), t2=await txt(2), t3=await txt(3);
    // แบบที่ 1: ใบละ 1 ชุด "มีประวัติเงินประกัน… ตามใบเสร็จเลขที่ … / ลงวันที่ … จำนวนเงิน … บาท"
    const n1=(t1.match(/มีประวัติเงินประกันตามระบบทะเบียนเงินประกัน/g)||[]).length;
    if(n1!==2) bad.push('แบบ 1 ชุดเงินประกัน '+n1+' ชุด (ควร 2)');
    for(const x of ['892423','892500','300.00','200.00','4 พฤศจิกายน 2554','5 มกราคม 2555']) if(!t1.includes(x)) bad.push('แบบ 1 ไม่มี '+x);
    if(t1.includes('892423, 892500')) bad.push('แบบ 1 ยังรวมเลขที่ไว้บรรทัดเดียว');
    // แบบที่ 2: ใบละ 1 บรรทัด "ตามใบเสร็จรับเงิน เลขที่ … ลงวันที่ … เดือน … ปี …", จำนวนเงิน = ยอดรวม
    const n2=(t2.match(/ตามใบเสร็จรับเงิน เลขที่/g)||[]).length;
    if(n2!==2) bad.push('แบบ 2 บรรทัดใบเสร็จ '+n2+' บรรทัด (ควร 2)');
    for(const x of ['892423','892500','พฤศจิกายน','มกราคม','2554','2555']) if(!t2.includes(x)) bad.push('แบบ 2 ไม่มี '+x);
    if(!t2.includes('500.00')) bad.push('แบบ 2 ไม่มียอดรวม');
    if(!t3.includes('500.00')) bad.push('แบบ 3 ไม่มียอดรวม');
    if(await p.$eval('#g_depRcpt2',e=>e.value).catch(()=>'')!=='892500') bad.push('ช่องใบเสร็จที่ 2 ในแบบที่ 2 ไม่ตรงกัน');
    // 4 ใบ: ทุกแบบยังอยู่ในหน้าเดียว ไม่ตัดบรรทัด
    await p.click('#doc1'); await p.waitForTimeout(200);
    for(const n of [3,4]){ await p.click('#sections [data-depadd]'); await p.waitForTimeout(300); await set('#f_depRcpt'+n,'89'+n+'000'); await set('#f_depDate'+n,n+'/2/2556'); await set('#f_depAmt'+n,'100'); }
    for(const d of [1,2]){ await p.click('#doc'+d); await p.waitForTimeout(400);
      const r=await p.evaluate(()=>{const pg=document.querySelector('#pv .pg'), R=pg.getBoundingClientRect(); let bottom=0; [...pg.children].forEach(c=>{if(!c.classList.contains('ft')) bottom=Math.max(bottom,c.getBoundingClientRect().bottom)});
        const ft=pg.querySelector('.ft'), lim=ft?ft.getBoundingClientRect().top:R.bottom; return {fits:bottom<=lim+1, text:pg.textContent}});
      if(!r.fits) bad.push('แบบ '+d+' 4 ใบแล้วล้นหน้า'); if(!r.text.includes('894000')) bad.push('แบบ '+d+' ไม่มีใบที่ 4'); }
    if(!(await txt(2)).includes('700.00')) bad.push('แบบ 2 ยอดรวม 4 ใบไม่ใช่ 700.00');
    await p.click('#doc1'); await p.waitForTimeout(200);
    await p.$eval('#sections [data-depdel="4"]',e=>e.click()); await p.waitForTimeout(300);
    await p.$eval('#sections [data-depdel="3"]',e=>e.click()); await p.waitForTimeout(300);
    // ลบใบที่ 2
    await p.click('#doc1'); await p.waitForTimeout(300);
    await p.$eval('#sections [data-depdel="2"]',e=>e.click()); await p.waitForTimeout(400);
    const t1b=await p.$eval('#pv',e=>e.textContent);
    if(await p.$('#f_depRcpt2')) bad.push('ลบแล้วช่องยังอยู่');
    if(t1b.includes('892500')||!t1b.includes('300.00')) bad.push('ลบแล้วแบบฟอร์มไม่เปลี่ยน');
    // นำเข้าจากหน้า CA 2 ใบ
    await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await p.fill('#cardText','หมายเลข CA : 020027391654\nรายละเอียดเงินประกัน\n1  1100012345  04/11/2554  300.00\n2  1100067890  05/01/2555  200.00');
    await p.$eval('#cardGo',e=>e.click()); await p.waitForTimeout(400);
    const v=await p.evaluate(()=>['f_depRcpt','f_depRcpt2','f_depAmt2'].map(i=>(document.getElementById(i)||{}).value));
    if(v[0]!=='1100012345'||v[1]!=='1100067890'||v[2]!=='200.00') bad.push('นำเข้าจากหน้า CA '+JSON.stringify(v));
    if((await p.textContent('#cardResult')).includes('ใช้รายการแรก')) bad.push('ยังบอกว่าใช้รายการแรก');
    if(p.errors.length) bad.push('JS error: '+p.errors[0]);
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async custTop(b){
    // กล่อง "ข้อมูลผู้ใช้ไฟ" อยู่บนสุด (ทุกแบบ) มีปุ่มค้นหา ไม่พบ → หน้าต่างแจ้งเด้งขึ้น
    const p=await open(b), bad=[]; await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    const first=await p.$eval('#formcol',e=>{const f=[...e.querySelectorAll('fieldset')].find(x=>x.offsetParent!==null); return f&&f.id});
    if(first!=='custBox') bad.push('กล่องแรกคือ '+first);
    for(const d of [1,2,3]){ await p.click('#doc'+d); await p.waitForTimeout(200);
      if(!(await p.$eval('#custBox',e=>e.offsetParent!==null&&!!e.querySelector('#f_cust')&&!!e.querySelector('#custSearch')))) bad.push('แบบ '+d+' ไม่เห็นกล่องข้อมูลผู้ใช้ไฟ/ปุ่มค้นหา');
      const dup=await p.$$eval('[data-k="cust"]',es=>es.filter(e=>e.offsetParent!==null).length); if(dup!==1) bad.push('แบบ '+d+' ช่องหมายเลขผู้ใช้ไฟ '+dup+' ช่อง'); }
    await p.click('#doc1');
    const dlg=()=>p.$eval('#msgDlg',e=>e.hidden?'':e.textContent).catch(()=>'');
    // ไม่ครบ 12 หลัก
    await p.fill('#f_cust','0200'); await p.dispatchEvent('#f_cust','input'); await p.click('#custSearch'); await p.waitForTimeout(400);
    if(!(await dlg()).includes('12 หลัก')) bad.push('หมายเลขสั้นไม่แจ้ง');
    await p.click('#msgOk'); await p.waitForTimeout(200); if(await dlg()) bad.push('กดตกลงแล้วไม่ปิด');
    // ไม่พบทั้งในข้อมูลที่บันทึกและฐานข้อมูล
    await p.fill('#f_cust','020055556666'); await p.dispatchEvent('#f_cust','input'); await p.click('#custSearch'); await p.waitForTimeout(900);
    const t=await dlg(); if(!t.includes('ไม่พบ')||!t.includes('020055556666')) bad.push('ไม่พบแล้วไม่เด้งแจ้ง '+JSON.stringify(t.slice(0,60)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); if(await dlg()) bad.push('Esc ไม่ปิด');
    // พบในฐานข้อมูลผู้ใช้ไฟ (กด Enter ในช่องก็ค้น)
    await p.fill('#f_cust','020099990001'); await p.press('#f_cust','Enter'); await p.waitForTimeout(900);
    if(await p.$eval('#f_name',e=>e.value)!=='นายทดสอบ ฐานข้อมูล') bad.push('พบในฐานข้อมูลแต่ชื่อไม่ขึ้น'); if(await dlg()) bad.push('พบแล้วยังเด้งแจ้ง');
    // พบในข้อมูลที่บันทึก → เปิดข้อมูลนั้น
    await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await fillCust(p,'020011112222'); await p.fill('#f_name','นางบันทึก ไว้แล้ว'); await p.dispatchEvent('#f_name','input'); await p.click('#saveBtn'); await p.waitForTimeout(1200);
    await p.fill('#f_cust','020011112222'); await p.dispatchEvent('#f_cust','input'); await p.click('#custSearch'); await p.waitForTimeout(600);
    if(await p.$eval('#f_name',e=>e.value)!=='นางบันทึก ไว้แล้ว') bad.push('ไม่เปิดข้อมูลที่บันทึกไว้');
    if(p.errors.length) bad.push('JS error: '+p.errors[0]);
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async exportName(b){
    // ชื่อไฟล์ส่งออก = หมายเลขผู้ใช้ไฟ_ชื่อผู้ใช้ไฟ (แบบเดียวเติม _แบบที่N)
    const p=await open(b,null,{acceptDownloads:true}), bad=[]; await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await fillCust(p,'020011112222'); await p.fill('#f_name','นายสมทศ  ดวงศรี/ทดสอบ'); await p.dispatchEvent('#f_name','input'); await p.waitForTimeout(300);
    const get=async sel=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:15000}),p.click(sel)]); return d.suggestedFilename()};
    const want={'#bothBtn':'020011112222_นายสมทศ ดวงศรี ทดสอบ.pdf','#pdfBtn':'020011112222_นายสมทศ ดวงศรี ทดสอบ_คำร้องขอถอนคืนค่าประกัน.pdf','#pngBtn':'020011112222_นายสมทศ ดวงศรี ทดสอบ_คำร้องขอถอนคืนค่าประกัน.png'};
    for(const [sel,w] of Object.entries(want)){ const got=await get(sel); if(got!==w) bad.push(sel+' → '+got+' (ควร '+w+')'); await p.waitForTimeout(500) }
    for(const [d,t] of [[2,'หนังสือรับรองใบเสร็จรับเงินประกันการใช้ไฟฟ้าสูญหาย'],[3,'ขอให้จ่ายเงินโดยโอนเข้าบัญชีเงินฝาก']]){ await p.click('#doc'+d); await p.waitForTimeout(300); const g=await get('#pdfBtn'); if(g!=='020011112222_นายสมทศ ดวงศรี ทดสอบ_'+t+'.pdf') bad.push('แบบ '+d+' → '+g); await p.waitForTimeout(400) }
    await p.click('#doc1'); await p.fill('#f_name',''); await p.dispatchEvent('#f_name','input'); await p.waitForTimeout(300);
    const g0=await get('#bothBtn'); if(g0!=='020011112222.pdf') bad.push('ไม่มีชื่อ → '+g0);
    if(p.errors.length) bad.push('JS error: '+p.errors[0]);
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async saveDelete(b){
    const p=await open(b); await fillCust(p,'020011112222'); await p.click('#saveBtn'); await p.waitForTimeout(1200);
    if(!p.store['records|020011112222']) throw new Error('ไม่ได้บันทึกขึ้น Supabase');
    if(!(await p.textContent('#saved')).includes('020011112222')) throw new Error('ไม่เห็นในรายการ');
    await p.$eval('#saved button[data-del]',e=>e.click()); await p.$eval('#saved button[data-del]',e=>e.click()); await p.waitForTimeout(1200);
    if(p.store['records|020011112222']) throw new Error('ลบไม่สำเร็จ'); return 'ok';
  },
  async layout(b){
    const p=await open(b);
    for(const s of ['#appbar','#topSearch','#mainTabs','#actionBar']) if(!(await p.$(s))) throw new Error('ไม่มี '+s);
    for(const s of ['#saveBtn','#pdfBtn','#bothBtn','#newBtn']) if(!(await inView(p,s))) throw new Error(s+' ไม่อยู่ในจอ 1366x768');
    if(!(await p.$eval('#actionBar',e=>e.contains(document.getElementById('saveBtn'))))) throw new Error('saveBtn ไม่อยู่ในแถบปุ่มล่าง');
    const m=await open(b,{width:390,height:844}); await m.click('#tabView'); await m.waitForTimeout(300);
    if(!(await m.$eval('#pv',e=>e.getBoundingClientRect().height>0))) throw new Error('มือถือ: ดูแบบฟอร์มไม่ขึ้น');
    if(!(await inView(m,'#saveBtn'))) throw new Error('มือถือ: ปุ่มบันทึกไม่อยู่ในจอ');
    if(p.errors.length||m.errors.length) throw new Error('JS error: '+p.errors.concat(m.errors)[0]);
    return 'ok';
  },
  async tabs(b){
    const p=await open(b); const vis=id=>p.$eval(id,e=>!e.hidden&&e.getBoundingClientRect().height>0);
    await p.click('[data-main=records]'); if(!(await vis('#paneRecords'))||(await vis('#paneForm'))) throw new Error('แท็บข้อมูลไม่แสดง');
    await p.click('[data-main=settings]'); if(!(await vis('#paneSettings'))) throw new Error('แท็บตั้งค่าไม่แสดง');
    if(await p.$eval('[data-main=settings]',e=>e.getAttribute('aria-pressed'))!=='true') throw new Error('aria-pressed');
    await p.click('[data-main=form]'); if(!(await vis('#paneForm'))) throw new Error('กลับแท็บกรอกไม่ได้'); return 'ok';
  },
  async topSearch(b){
    const p=await open(b); await fillCust(p,'020011112222'); await p.click('#saveBtn'); await p.waitForTimeout(1200);
    await p.click('[data-main=settings]');
    await p.fill('#topSearch','0200111'); await p.waitForTimeout(200);
    if(!(await p.isVisible('#topResults button'))) throw new Error('ไม่มีผลค้นหา');
    await p.click('#topResults button'); await p.waitForTimeout(400);
    if(!(await p.isVisible('#paneForm'))) throw new Error('ไม่กลับไปแท็บกรอก');
    if(await p.inputValue('#f_cust')!=='020011112222') throw new Error('ไม่ได้เปิดข้อมูล');
    if(await p.isVisible('#topResults')) throw new Error('ผลค้นหาไม่ปิด');
    await p.fill('#topSearch','999999'); await p.waitForTimeout(200);
    if(!(await p.textContent('#topResults')).includes('ไม่พบ')) throw new Error('ไม่แสดงไม่พบ');
    await p.press('#topSearch','Escape'); if(await p.isVisible('#topResults')) throw new Error('Esc ไม่ปิด');
    if(p.errors.length) throw new Error(p.errors[0]); return 'ok';
  },
  async openFromRecords(b){
    const p=await open(b); await fillCust(p,'020011112222'); await p.click('#saveBtn'); await p.waitForTimeout(1200);
    await p.click('[data-main=records]'); await p.click('#saved button[data-open]'); await p.waitForTimeout(400);
    if(!(await p.isVisible('#paneForm'))) throw new Error('ไม่กลับไปแท็บกรอก');
    if(await p.inputValue('#f_cust')!=='020011112222') throw new Error('ไม่ได้เปิดข้อมูล'); return 'ok';
  },
  async collapse(b){
    const p=await open(b); const box='#importBox';
    await p.click(box+'>legend'); if(!(await p.$eval(box,e=>e.classList.contains('collapsed')))) throw new Error('ไม่พับ');
    await p.click(box+'>legend'); if(await p.$eval(box,e=>e.classList.contains('collapsed'))) throw new Error('ไม่กาง');
    const fs="fieldset:has(#f_cust)"; await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    await p.click(fs+'>legend'); if(!(await p.$eval(fs,e=>e.classList.contains('collapsed')))) throw new Error('กล่อง f_cust ไม่พับ');
    await p.click('#saveBtn'); await p.waitForTimeout(300);
    if(await p.$eval(fs,e=>e.classList.contains('collapsed'))) throw new Error('กล่องที่มี f_cust ยังพับอยู่หลังกดบันทึก');
    if(await p.evaluate(()=>document.activeElement&&document.activeElement.id)!=='f_cust') throw new Error('ไม่ focus f_cust');
    return 'ok';
  },
  async doneMark(b){
    const p=await open(b); await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300);
    const fs="fieldset:has(#f_cust)", has=()=>p.$eval(fs,e=>!!e.querySelector(':scope>legend .done'));
    if(await has()) throw new Error('มี ✓ ทั้งที่ยังไม่กรอก');
    for(const el of await p.$$(fs+' input:not([type=checkbox]), '+fs+' select')){ if(!(await el.inputValue())) await el.fill('ทดสอบ').catch(()=>{}); }
    await p.waitForTimeout(400); if(!(await has())) throw new Error('กรอกครบแล้วไม่มี ✓');
    await p.fill('#f_cust',''); await p.waitForTimeout(400); if(await has()) throw new Error('ลบค่าแล้ว ✓ ไม่หาย'); return 'ok';
  },
  async mobileSaveHint(b){
    const m=await open(b,{width:390,height:844}); await fillCust(m,'020011112222'); await m.click('#saveBtn'); await m.waitForTimeout(1200);
    await fillCust(m,'020011112222'); await m.waitForTimeout(300);
    if(!(await m.isVisible('#saveHint'))) throw new Error('มือถือ: ไม่เห็นคำเตือนข้อมูลซ้ำ');
    if(!(await m.isVisible('#openSame'))) throw new Error('มือถือ: ไม่เห็นปุ่มเปิดข้อมูลเดิม'); return 'ok';
  },
  async saveFromOtherTab(b){
    const p=await open(b); await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click());
    await p.click('[data-main=settings]'); await p.click('#saveBtn'); await p.waitForTimeout(300);
    if(!(await p.isVisible('#paneForm'))) throw new Error('ไม่กลับไปแท็บกรอก');
    if(await p.evaluate(()=>document.activeElement&&document.activeElement.id)!=='f_cust') throw new Error('ไม่ focus f_cust'); return 'ok';
  },
  async singleSheet(b){const p=await open(b); const n=await p.$$eval('.sheet .sheet',e=>e.length); if(n) throw new Error('.sheet ซ้อนกัน'); return 'ok'},
  async legendKeyboard(b){
    const p=await open(b), lg='#importBox>legend';
    if(await p.$eval(lg,e=>e.tabIndex)!==0) throw new Error('legend โฟกัสด้วย Tab ไม่ได้');
    if(await p.$eval(lg,e=>e.getAttribute('aria-expanded'))!=='true') throw new Error('ไม่มี aria-expanded');
    await p.focus(lg); await p.keyboard.press('Enter');
    if(!(await p.$eval('#importBox',e=>e.classList.contains('collapsed')))||await p.$eval(lg,e=>e.getAttribute('aria-expanded'))!=='false') throw new Error('Enter ไม่พับ');
    await p.keyboard.press(' ');
    if(await p.$eval('#importBox',e=>e.classList.contains('collapsed'))) throw new Error('Space ไม่กาง'); return 'ok';
  },
  async wideScreen(b){
    const p=await open(b,{width:1920,height:1000});
    const r=await p.evaluate(()=>{const g=id=>document.getElementById(id).getBoundingClientRect();return {main:document.querySelector('main').getBoundingClientRect().width,form:g('formcol').width,cv:g('pv'),bar:g('actionBar').top}});
    if(r.main<1820) throw new Error('main กว้างแค่ '+r.main);
    if(r.form<750) throw new Error('ฟอร์มกว้างแค่ '+r.form);
    const sc=await p.$eval('#sheetcol',e=>e.getBoundingClientRect().bottom); if(sc>r.bar+1) throw new Error('กรอบพรีวิวล้นใต้แถบปุ่ม '+sc+'>'+r.bar);
    if(r.cv.width<850) throw new Error('A4 เล็กไป '+r.cv.width);
    return JSON.stringify({form:Math.round(r.form),a4:Math.round(r.cv.width)});
  },
  async importCA(b){
    const p=await open(b);
    for(const txt of ['หมายเลข CA :\t020027391654','หมายเลข CA : 020027391654\nชื่อผู้ใช้ไฟ : นายทดสอบ ระบบ','CA: 020027391654']){
      await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(200);
      await p.fill('#cardText',txt); await p.$eval('#cardGo',e=>e.click()); await p.waitForTimeout(300);
      const cust=await p.inputValue('#f_cust'), dep=await p.$eval('#f_depRcpt',e=>e.value).catch(()=>'');
      if(cust!=='020027391654') throw new Error(JSON.stringify(txt)+' → หมายเลขผู้ใช้ไฟ = '+JSON.stringify(cust));
      if(dep==='020027391654') throw new Error(JSON.stringify(txt)+' → ไปลงช่องใบเสร็จเงินประกัน');
    }
    return 'ok';
  },
  async parseIdText(b){
    const p=await open(b);
    const txt=['บัตรประจําตัวประชาชน Thai National ID Card','เลขประจําตัวประชาชน 1 1037 00123 45 6','ชื่อตัวและชื่อสกุล นาย สมชาย ทดสอบดี','Name Mr. Somchai',
      'เกิดวันที่ 15 มี.ค. 2520','ศาสนา พุทธ','ที่อยู่  123/4 หมู่ที่ 5 ต.จอมพระ อ.จอมพระ','จ.สุรินทร์','10 ม.ค. 2563                9 ม.ค. 2572','วันออกบัตร                วันบัตรหมดอายุ'].join('\n');
    await pasteImport(p,txt);
    await expectFields(p,{agName:'นายสมชาย ทดสอบดี',agId:'1-1037-00123-45-6',agNo:'123/4',agMoo:'5',agTambon:'จอมพระ',agAmphoe:'จอมพระ',agProv:'สุรินทร์',agIssue:'2020-01-10',agExp:'2029-01-09',depRcpt:''});
    return 'ok';
  },
  async parseHouseText(b){
    const p=await open(b);
    const txt=['ทะเบียนบ้าน (ท.ร.14)','เลขรหัสประจําบ้าน 32010123456','ที่อยู่ บ้านเลขที่ 88 หมู่ที่ 7','ตำบล บุแกรง อำเภอ จอมพระ จังหวัด สุรินทร์','ชื่อหมู่บ้าน -'].join('\n');
    await pasteImport(p,txt);
    await expectFields(p,{agNo:'88',agMoo:'7',agTambon:'บุแกรง',agAmphoe:'จอมพระ',agProv:'สุรินทร์',agId:'',depRcpt:''});
    return 'ok';
  },
  async ocrIdCard(b){
    const img=await makeDoc(b,ID_CARD), p=await open(b), ext=[];
    p.on('request',r=>{if(!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.url())) ext.push(r.url())});
    for(const round of [1,2]){
      await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(200);
      await p.evaluate(()=>{document.getElementById('cardResult').textContent=''});
      await p.setInputFiles('#photoFile',{name:'card.png',mimeType:'image/png',buffer:img}); await cropGo(p);
      await p.waitForFunction(()=>/กรอกให้แล้ว|อ่านรูปไม่ได้/.test(document.getElementById('cardResult').textContent),null,{timeout:90000});
      await expectFields(p,{agName:'นายสมชาย ทดสอบดี',agId:'1-1037-00123-45-6',agNo:'123/4',agMoo:'5',agProv:'สุรินทร์',agIssue:'2020-01-10',agExp:'2029-01-09',depRcpt:''});
      if(await p.$eval('#photoFile',e=>e.value)) throw new Error('input ไฟล์ไม่ถูกล้าง');
      if(await p.$('#ocrThumb img')) throw new Error('รูปย่อยังค้างอยู่');
    }
    const out=ext.filter(u=>!/fonts\.googleapis|supabase\.co/.test(u)); if(out.length) throw new Error('มี request ออกนอกเครื่อง: '+out[0]);
    if(await p.evaluate(()=>/data:image|blob:/.test(JSON.stringify(localStorage)))) throw new Error('มีรูปใน localStorage');
    return 'ok';
  },
  async ocrHouseReg(b){
    const img=await makeDoc(b,HOUSE), p=await open(b);
    await p.setInputFiles('#photoFile',{name:'house.png',mimeType:'image/png',buffer:img}); await cropGo(p);
    await p.waitForFunction(()=>/กรอกให้แล้ว|อ่านรูปไม่ได้/.test(document.getElementById('cardResult').textContent),null,{timeout:90000});
    await expectFields(p,{agNo:'88',agMoo:'7',agTambon:'บุแกรง',agAmphoe:'จอมพระ',agProv:'สุรินทร์',agId:'',depRcpt:''}); return 'ok';
  },
  async ocrBlank(b){
    const img=await makeDoc(b,'<div style="width:800px;height:500px;background:#fff"></div>'), p=await open(b);
    await p.setInputFiles('#photoFile',{name:'blank.png',mimeType:'image/png',buffer:img}); await cropGo(p);
    await p.waitForFunction(()=>/อ่านรูปไม่ได้/.test(document.getElementById('cardResult').textContent),null,{timeout:90000});
    if(await p.$eval('#photoBtn',e=>e.disabled)) throw new Error('ปุ่มยังถูกปิด'); return 'ok';
  },
  async ocrNotImage(b){
    const p=await open(b); await p.setInputFiles('#photoFile',{name:'a.txt',mimeType:'text/plain',buffer:Buffer.from('hello')});
    await p.waitForTimeout(300); if(!(await p.textContent('#cardResult')).includes('เลือกไฟล์รูปภาพ')) throw new Error('ไม่แจ้งเตือนไฟล์ไม่ใช่รูป'); return 'ok';
  },
  async caWithIdType(b){
    const p=await open(b);
    await pasteImport(p,'หมายเลข CA : 020027391654\nประเภทบัตร: บัตรประจำตัวประชาชน\nเลขประจำตัวประชาชน 3320100123456\nเลขที่ใบเสร็จเงินประกัน\n1234567890 01/02/2560 500.00');
    await expectFields(p,{cust:'020027391654',depRcpt:'1234567890'}); return 'ok';
  },
  async caAddrHeader(b){
    const p=await open(b);
    await pasteImport(p,'ชื่อผู้ใช้ไฟ : นายก ข\tที่อยู่\tสถานะ\nxx\n12 หมู่ 3 ตำบลจอมพระ อำเภอจอมพระ จังหวัดสุรินทร์');
    await expectFields(p,{agMoo:'3',agTambon:'จอมพระ',agProv:'สุรินทร์'}); return 'ok';
  },
  async pasteTextWithImage(b){
    const p=await open(b);
    const prevented=await p.evaluate(()=>{const dt=new DataTransfer(); dt.setData('text/plain','a\tb'); dt.items.add(new File([new Uint8Array([137,80,78,71])],'x.png',{type:'image/png'}));
      const ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}); document.getElementById('cardText').dispatchEvent(ev); return ev.defaultPrevented});
    await p.waitForTimeout(200);
    if(prevented||!(await p.$eval('#ocrStatus',e=>e.hidden))) throw new Error('วางข้อความ (มีรูปติดมาด้วย) ถูกเปลี่ยนเป็นอ่านรูป'); return 'ok';
  },
  async parseIdTextLostVowels(b){
    const p=await open(b);
    await pasteImport(p,['เลขประจําตัวประชาชน 1 1037 00123 45 6','','ชื่อตัวและชื่อสกุล นาย สมชาย ทดสอบดี','','10 ม.ค. 2563                9 ม.ค. 2572','จนออกบตร                วนบตรหมดอายุ'].join('\n'));
    await expectFields(p,{agIssue:'2020-01-10',agExp:'2029-01-09'}); return 'ok';
  },
  async cardAddrOcrVariants(b){
    const p=await open(b), H='ชื่อตัวและชื่อสกุล นาย สมชาย ทดสอบดี\n', bad=[];
    const cases=[
      [H+'ทีอยู 99/1 หมูที 3 ต.บุแกรง\n\nอ.จอมพระ จ.สุรินทร์',{agNo:'99/1',agMoo:'3',agTambon:'บุแกรง',agAmphoe:'จอมพระ',agProv:'สุรินทร์'}],
      [H+'ทออย 12 ม.4 ต.จอมพระอ.จอมพระ\nจ.สุรินทร์',{agNo:'12',agMoo:'4',agTambon:'จอมพระ',agAmphoe:'จอมพระ',agProv:'สุรินทร์'}],
      [H+'ที่อยู่123 หมู่ที่ 5 ต. จอมพระ อ. จอมพระ จ. สุรินทร์',{agNo:'123',agMoo:'5',agTambon:'จอมพระ',agAmphoe:'จอมพระ',agProv:'สุรินทร์'}],
      [H+'ศาสนา พุทธ\nที่อยู่ 45 หมู่ที่ 10 ตําบลเมืองลีง\nอําเภอจอมพระ จังหวัดสุรินทร์',{agNo:'45',agMoo:'10',agTambon:'เมืองลีง',agAmphoe:'จอมพระ',agProv:'สุรินทร์'}]];
    for(const [txt,want] of cases){ await pasteImport(p,txt); try{await expectFields(p,want)}catch(e){bad.push(txt.split('\n')[1]+' → '+e.message)} }
    if(bad.length) throw new Error(bad.join(' || ')); return 'ok';
  },
  async cardAddrGeoSnap(b){
    // ข้อความจากรูปถ่ายสำเนาบัตรจริง (อ่านเพี้ยน): ต้องเทียบกับรายชื่อตำบล/อำเภอ/จังหวัดแล้วได้ที่อยู่ถูก
    const p=await open(b), H='ชื่อตัวและชื่อสกุล นาย สมชาย ทดสอบดี\n', bad=[];
    const want={agNo:'14',agMoo:'8',agTambon:'บ้านผือ',agAmphoe:'จอมพระ',agProv:'สุรินทร์'};
    const cases=[
      [H+'คื่อยู่ 14 หมู่ที่ อ ด.บ้านฝือ อ.จออมพระงง\n- จสรินทร์',want],
      [H+'" สื่อย 14 หมู่ที่ อ ต.บ้านผือ อ. จอมพระ',want],                 // ไม่มีบรรทัดจังหวัด → รู้จากอำเภอ
      [H+'5. คี่ยู 14 หมู่ที่ 8 ตบ้านผือ อ.จอมพระ |.',want],                // ต. ไม่มีจุด
      [H+'ดี่เย 14 หมู่ที่ ๘ ต.บานผอ อจอมพระ ร',want],                      // เลขไทย, สระหาย, อ. ไม่มีจุด
      [H+'ที่อยู่ 7 หมู่ที่ 2 ต.ในเมือง อ.เมืองขอนแก่น จ.ขอนแก่น',{agNo:'7',agMoo:'2',agTambon:'ในเมือง',agAmphoe:'เมืองขอนแก่น',agProv:'ขอนแก่น'}] // ต่างจังหวัด ไม่แตะ
    ];
    for(const [txt,w] of cases){ await pasteImport(p,txt); try{await expectFields(p,w)}catch(e){bad.push(txt.split('\n')[1]+' → '+e.message)} }
    if(bad.length) throw new Error(bad.join(' || ')); return 'ok';
  },
  async cardNameOcr(b){
    // ชื่อจากรูปถ่ายสำเนาบัตร: วรรณยุกต์เกิน/ขยะหน้า ป้าย "ชื่อตัวและชื่อสกุล" อ่านไม่ออก
    const p=await open(b), H='Thai National ID Card\n', bad=[];
    const cases=[[H+', รั่งดังแลเจ็งก น่าย คูณ ขุมทอง','นายคูณ ขุมทอง'],[H+'6 0 59 นาย คุณ ขุมทอง','นายคุณ ขุมทอง'],[H+'ซีจี นางสาว สมใจ ใจดี','นางสาวสมใจ ใจดี']];
    for(const [t,w] of cases){ await pasteImport(p,t); try{await expectFields(p,{agName:w})}catch(e){bad.push(t.split('\n')[1]+' → '+e.message)} }
    if(bad.length) throw new Error(bad.join(' || ')); return 'ok';
  },
  async idChecksum(b){
    // เลขบัตรประชาชนไม่ผ่านการตรวจหลักสุดท้าย → เตือนสีแดง; เลขถูก → ไม่เตือน
    const p=await open(b);
    await pasteImport(p,'ชื่อตัวและชื่อสกุล นาย ทดสอบ ดีมาก\nเลขประจำตัวประชาชน 3 3204 00536 93 1');
    const msg=await p.textContent('#cardResult');
    if(!/เลขบัตร.*ไม่ผ่าน/.test(msg)) throw new Error('ไม่เตือนในผลนำเข้า: '+msg);
    await p.click('#doc2'); await p.waitForTimeout(300);
    const inv=()=>p.$eval('#g_agId',e=>e.getAttribute('aria-invalid'));
    if(await inv()!=='true') throw new Error('ช่องเลขบัตรไม่ขึ้นสีแดง');
    await p.fill('#g_agId','3-3204-00535-93-1'); await p.press('#g_agId','Tab'); await p.waitForTimeout(200);
    if(await inv()==='true') throw new Error('เลขถูกแล้วยังเตือน');
    return 'ok';
  },
  async ocrPhotocopy(b){
    // บัตรเล็กบนกระดาษ (เหมือนถ่ายรูปสำเนาบัตร) มีเม็ดหมึก ตัวหนังสือเล็ก และลายมือ "สำเนาถูกต้อง" ด้านล่าง
    const html=`<div style="width:1100px;height:1480px;background:#fbfbfa;position:relative;overflow:hidden">
      <div style="position:absolute;left:100px;top:340px;transform:scale(.62);transform-origin:0 0;filter:contrast(.85) blur(.5px)">${ID_CARD}</div>
      <div style="position:absolute;left:100px;top:340px;width:620px;height:391px;background:radial-gradient(rgba(0,0,0,.22) 1px,transparent 1.4px) 0 0/4px 4px"></div>
      <div style="position:absolute;left:160px;top:1150px;font:italic 70px Loma;color:#22a">สำเนาถูกต้อง</div></div>`;
    const img=await makeDoc(b,html), p=await open(b);
    await p.setInputFiles('#photoFile',{name:'copy.png',mimeType:'image/png',buffer:img}); await cropGo(p);
    await p.waitForFunction(()=>/กรอกให้แล้ว|อ่านรูปไม่ได้/.test(document.getElementById('cardResult').textContent),null,{timeout:90000});
    await expectFields(p,{agId:'1-1037-00123-45-6',agMoo:'5',agTambon:'จอมพระ',agAmphoe:'จอมพระ'});
    // "/" ในบ้านเลขที่ของสำเนาเบลอมักอ่านเป็น "7" — ยอมรับได้ เจ้าหน้าที่ตรวจแก้
    if(!/^123[\/7]4$/.test(await p.$eval('#g_agNo',e=>e.value))) throw new Error('บ้านเลขที่ผิด'); return 'ok';
  },
  async cropDrag(b){
    // ลากกรอบเองรอบบัตรบนรูปกระดาษ A4 ที่มีลายมือด้านล่าง
    const html=`<div style="width:1100px;height:1480px;background:#fbfbfa;position:relative;overflow:hidden">
      <div style="position:absolute;left:100px;top:340px;transform:scale(.62);transform-origin:0 0">${ID_CARD}</div>
      <div style="position:absolute;left:160px;top:1150px;font:italic 70px Loma;color:#22a">สำเนาถูกต้อง</div></div>`;
    const img=await makeDoc(b,html), p=await open(b);
    await p.setInputFiles('#photoFile',{name:'a4.png',mimeType:'image/png',buffer:img});
    await p.waitForSelector('#cropDlg:not([hidden])');
    const r=await p.$eval('#cropImg',e=>{const q=e.getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height}});
    const fx=v=>r.x+r.w*v/1100, fy=v=>r.y+r.h*v/1480;
    await p.mouse.move(fx(90),fy(330)); await p.mouse.down(); await p.mouse.move(fx(400),fy(500),{steps:4}); await p.mouse.move(fx(735),fy(740),{steps:4}); await p.mouse.up();
    const sel=await p.$eval('#cropSel',e=>e.getBoundingClientRect().width);
    if(sel<r.w*.5) throw new Error('กรอบที่ลากไม่ขึ้น');
    await p.click('#cropGo');
    await p.waitForFunction(()=>/กรอกให้แล้ว|อ่านรูปไม่ได้/.test(document.getElementById('cardResult').textContent),null,{timeout:90000});
    await expectFields(p,{agName:'นายสมชาย ทดสอบดี',agId:'1-1037-00123-45-6',agMoo:'5',agTambon:'จอมพระ',agAmphoe:'จอมพระ'});
    if(!(await p.$eval('#cropDlg',e=>e.hidden))||await p.$('#cropImg[src^="blob:"]')) throw new Error('หน้าต่างกรอบ/รูปยังค้าง');
    return 'ok';
  },
  async cropCancel(b){
    const img=await makeDoc(b,ID_CARD), p=await open(b);
    await p.setInputFiles('#photoFile',{name:'c.png',mimeType:'image/png',buffer:img});
    await p.waitForSelector('#cropDlg:not([hidden])'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    const st=await p.evaluate(()=>({dlg:document.getElementById('cropDlg').hidden,ocr:document.getElementById('ocrStatus').hidden,btn:document.getElementById('photoBtn').disabled,inp:document.getElementById('photoFile').value,name:document.getElementById('g_agName').value,img:!!document.querySelector('#cropImg[src^="blob:"]')}));
    if(!st.dlg||!st.ocr||st.btn||st.inp||st.name||st.img) throw new Error(JSON.stringify(st));
    // เลือกรูปใหม่ได้อีก
    await p.setInputFiles('#photoFile',{name:'c.png',mimeType:'image/png',buffer:img}); await p.waitForSelector('#cropDlg:not([hidden])',{timeout:5000});
    return 'ok';
  },
  async beDate(b){
    const p=await open(b), shown=sel=>p.$eval(sel,e=>Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').get.call(e)), bad=[];
    const t=await p.$eval('#f_depDate',e=>e.type+'|'+e.placeholder); if(!/^text\|.*พ\.ศ/.test(t)) bad.push('ช่องไม่ใช่แบบ พ.ศ.: '+t);
    await p.fill('#f_depDate','1/2/2560'); await p.press('#f_depDate','Tab');
    if(await p.$eval('#f_depDate',e=>e.value)!=='2017-02-01') bad.push('พิมพ์ 1/2/2560 ได้ค่า '+await p.$eval('#f_depDate',e=>e.value));
    if(await shown('#g_depDate')!=='1/2/2560') bad.push('ช่องในแบบที่ 2 แสดง '+await shown('#g_depDate'));
    await p.fill('#f_depDate','5/3/2017'); await p.press('#f_depDate','Tab');
    if(await shown('#f_depDate')!=='5/3/2560') bad.push('พิมพ์ ค.ศ. แล้วแสดง '+await shown('#f_depDate'));
    await p.fill('#f_depDate','32/13/2560'); await p.press('#f_depDate','Tab');
    if(await p.$eval('#f_depDate',e=>e.getAttribute('aria-invalid'))!=='true') bad.push('วันที่ผิดไม่เตือน');
    await pasteImport(p,'หมายเลข CA : 020027391654\nเลขที่ใบเสร็จเงินประกัน\n1234567890 01/02/2560 500.00');
    if(await shown('#f_depDate')!=='1/2/2560') bad.push('นำเข้าแล้วแสดง '+await shown('#f_depDate'));
    await p.$eval('#f_depDate',e=>{const n=e.parentNode.querySelector('input[type=date]'); n.value='2024-12-31'; n.dispatchEvent(new Event('change',{bubbles:true}))});
    if(await shown('#f_depDate')!=='31/12/2567'||await p.$eval('#f_depDate',e=>e.value)!=='2024-12-31') bad.push('เลือกจากปฏิทินแล้วแสดง '+await shown('#f_depDate'));
    if(bad.length) throw new Error(bad.join(' · ')); if(p.errors.length) throw new Error(p.errors[0]); return 'ok';
  },
  async formFont(b){
    // เนื้อความทุกแบบ: TH SarabunPSK 14 pt (1 pt = 4/3 px)
    const p=await open(b); await p.waitForTimeout(800); const bad=[]; await fillCust(p,'020011112222'); await p.waitForTimeout(300);
    const faces=await p.evaluate(()=>[...document.fonts].filter(f=>f.family.replace(/"/g,'')==='TH SarabunPSK').map(f=>f.weight+':'+f.status).sort().join(','));
    if(faces!=='400:loaded,700:loaded') bad.push('ฟอนต์ '+faces);
    for(const [d,pt] of [[1,14],[2,14],[3,14]]){ await p.click('#doc'+d); await p.waitForTimeout(300);
      const r=await p.$eval('#pv .pg',e=>{const c=getComputedStyle(e);return [c.fontFamily,parseFloat(c.fontSize)]});
      if(!/^"?TH SarabunPSK/.test(r[0])||Math.abs(r[1]-pt*4/3)>0.05) bad.push('แบบ '+d+' '+r[0]+' '+r[1]+'px'); 
      // ข้อมูลที่กรอก = 14 pt ทุกแบบ (ไม่นับบรรทัดที่ถูกย่อเพราะยาวเกิน)
      const v=await p.$$eval('#pv .pg .ld .v',es=>es.filter(e=>e.textContent.trim()&&!e.closest('.frow[style*="--rs"]')&&!e.style.getPropertyValue('--vs')).map(e=>parseFloat(getComputedStyle(e).fontSize)));
      if(!v.length) bad.push('แบบ '+d+' ไม่มีข้อมูลให้ตรวจ'); v.forEach(x=>{if(Math.abs(x-14*4/3)>0.05) bad.push('แบบ '+d+' ข้อมูลที่กรอก '+(x*0.75).toFixed(1)+'pt')}); }
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async beDateBangkok(b){
    // เครื่องในไทย (UTC+7): วันที่ที่ถูกต้องต้องไม่ขึ้นกรอบแดง และต้องลงแบบฟอร์ม
    const p=await open(b,null,{timezoneId:'Asia/Bangkok'}), bad=[]; await p.click('#doc2'); await p.waitForTimeout(300);
    for(const [sel,txt,iso] of [['#g_agIssue','24/11/2563','2020-11-24'],['#g_agExp','13/03/2572','2029-03-13'],['#g_depDate','1/1/2560','2017-01-01']]){
      await p.fill(sel,txt); await p.press(sel,'Tab');
      const r=await p.$eval(sel,e=>[e.value,e.getAttribute('aria-invalid')]);
      if(r[0]!==iso||r[1]==='true') bad.push(sel+' '+txt+' → '+JSON.stringify(r));
    }
    if(bad.length) throw new Error(bad.join(' · ')); return 'ok';
  },
  async beYearInStoredData(b){
    // ข้อมูลที่บันทึกจากช่องวันที่แบบเก่า (พิมพ์ปี พ.ศ. ลงช่อง ค.ศ.) ต้องแสดงปีถูก ไม่บวก 543 ซ้ำ
    const p=await open(b,null,{timezoneId:'Asia/Bangkok'});
    await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('pea_refund_draft')||'{}'); d.state=Object.assign(d.state||{},{cust:'020013026320',woDate:'2569-12-25',depDate:'2554-11-04',agIssue:'2020-11-24'}); d.sample=false; localStorage.setItem('pea_refund_draft',JSON.stringify(d))});
    await p.reload(); await p.waitForTimeout(800);
    const shown=sel=>p.$eval(sel,e=>Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').get.call(e));
    const r=[await shown('#f_woDate'),await p.$eval('#f_woDate',e=>e.value),await shown('#f_depDate'),await shown('#g_agIssue')];
    if(r.join('|')!=='25/12/2569|2026-12-25|4/11/2554|24/11/2563') throw new Error(r.join(' | ')); return 'ok';
  },
  async bankList(b){
    const p=await open(b); await p.click('#doc3'); await p.waitForTimeout(300);
    const r=await p.$eval('#h_bank',e=>({list:e.list?[...e.list.options].map(o=>o.value):[]}));
    for(const n of ['กรุงไทย','กรุงเทพ','กสิกรไทย','ไทยพาณิชย์','กรุงศรีอยุธยา','ออมสิน','เพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)'])
      if(!r.list.includes(n)) throw new Error('ไม่มี '+n+' ในรายการ: '+r.list.join(','));
    if(r.list.some(n=>/^ธนาคาร/.test(n))) throw new Error('ชื่อซ้ำคำว่า ธนาคาร');
    await p.fill('#h_bank','กรุงไทย'); await p.waitForTimeout(200);
    if(await p.evaluate(()=>JSON.parse(localStorage.getItem('pea_refund_draft')).state.bank)!=='กรุงไทย') throw new Error('ไม่บันทึกค่าที่เลือก');
    await p.fill('#h_bank','ธนาคารพิมพ์เอง'); if(await p.$eval('#h_bank',e=>e.value)!=='ธนาคารพิมพ์เอง') throw new Error('พิมพ์เองไม่ได้');
    return 'ok';
  },
  async acctSameName(b){
    const p=await open(b); await p.click('#doc3'); await p.waitForTimeout(300);
    await p.fill('#h_agName','นางสาวทดสอบ บัญชีดี'); await p.fill('#h_acctName','');
    const box=p.locator('#paneForm input[data-acctsame]'); if(!(await box.count())) throw new Error('ไม่มีช่องติ๊ก');
    await box.check(); await p.waitForTimeout(300);
    if(await p.$eval('#h_acctName',e=>e.value)!=='นางสาวทดสอบ บัญชีดี') throw new Error('ติ๊กแล้วชื่อบัญชีไม่ตาม');
    await p.fill('#h_agName','นายเปลี่ยน ชื่อใหม่'); await p.waitForTimeout(300);
    if(await p.$eval('#h_acctName',e=>e.value)!=='นายเปลี่ยน ชื่อใหม่') throw new Error('แก้ชื่อผู้ร้องขอแล้วชื่อบัญชีไม่เปลี่ยนตาม');
    await box.uncheck(); await p.fill('#h_acctName','ชื่ออื่น'); await p.fill('#h_agName','นายสาม คน'); await p.waitForTimeout(300);
    if(await p.$eval('#h_acctName',e=>e.value)!=='ชื่ออื่น') throw new Error('เอาติ๊กออกแล้วยังเปลี่ยนตาม');
    return 'ok';
  },
  async exportSavesRecord(b){
    // ส่งออก PDF แล้ว ข้อมูลล่าสุดของหมายเลขนั้นต้องถูกบันทึกลงฐานข้อมูลด้วย (ไม่ล้างฟอร์ม)
    const p=await open(b); await fillCust(p,'020013026320'); await p.fill('#f_name','นายทดสอบ ส่งออก');
    const dl=p.waitForEvent('download',{timeout:20000}); await p.click('#pdfBtn'); await dl; await p.waitForTimeout(1200);
    const r=p.store['records|020013026320']; if(!r) throw new Error('ส่งออกแล้วไม่บันทึกลงฐานข้อมูล');
    const st=(r.data||r).state||{}; if(st.name!=='นายทดสอบ ส่งออก') throw new Error('ข้อมูลไม่ใช่ฉบับล่าสุด: '+JSON.stringify(st).slice(0,120));
    if(await p.$eval('#f_cust',e=>e.value)!=='020013026320') throw new Error('ส่งออกแล้วฟอร์มถูกล้าง');
    if(!(await p.textContent('#saved')).includes('020013026320')) throw new Error('ไม่เห็นในรายการข้อมูลที่บันทึก');
    if(!p.store['settings|last']) throw new Error('ส่งออกแล้วไม่จำ ผจก./พชง. แบบปุ่มบันทึก');
    // ส่งออกซ้ำหลังแก้ข้อมูล: เก็บเฉพาะฉบับล่าสุด หนึ่งหมายเลขหนึ่งรายการ
    await p.fill('#f_name','นายแก้ ล่าสุด'); const dl2=p.waitForEvent('download',{timeout:20000}); await p.click('#pdfBtn'); await dl2; await p.waitForTimeout(1200);
    const keys=Object.keys(p.store).filter(k=>k.startsWith('records|020013026320'));
    if(keys.length!==1||((p.store[keys[0]].data||p.store[keys[0]]).state||{}).name!=='นายแก้ ล่าสุด') throw new Error('ไม่ได้เก็บเฉพาะฉบับล่าสุด: '+keys.length);
    if(!/(บันทึก|อัปเดต)ข้อมูลหมายเลข 020013026320/.test(await p.textContent('#toast'))) throw new Error('ไม่แจ้งว่าบันทึกแล้ว: '+await p.textContent('#toast'));
    return 'ok';
  },
  async histOneVersion(b){
    // ไม่แยกเวอร์ชัน: สมุดประวัติเก็บหมายเลขละ 1 รายการ (ฉบับล่าสุด) ส่งออกซ้ำก็ทับ
    const p=await open(b); await fillCust(p,'020013026320');
    for(const n of ['นายหนึ่ง','นายสอง']){ await p.fill('#f_name',n); const d=p.waitForEvent('download',{timeout:20000}); await p.click('#pdfBtn'); await d; await p.waitForTimeout(1000) }
    const h=Object.keys(p.store).filter(k=>k.startsWith('history|')).map(k=>p.store[k].data||p.store[k]).filter(x=>x.cust==='020013026320');
    if(h.length!==1) throw new Error('ประวัติมี '+h.length+' รายการ');
    if(h[0].state.name!=='นายสอง') throw new Error('ไม่ใช่ฉบับล่าสุด: '+h[0].state.name);
    return 'ok';
  },
  async appVersion(b){
    // หน้าเว็บแสดงเวอร์ชัน ตรงกับ version.json; ถ้ามีเวอร์ชันใหม่ขึ้นเว็บ ขึ้นแถบให้กดอัปเดต
    const fs=require('fs'), path=require('path');
    const vj=JSON.parse(fs.readFileSync(path.join(__dirname,'..','version.json'),'utf8'));
    const p=await open(b); const shown=await p.textContent('#appVer');
    if(!shown.includes(vj.label)) throw new Error('เวอร์ชันบนหน้าไม่ตรง version.json: '+shown+' / '+vj.label);
    if(!/^V\d+\.\d+ · \d{1,2} \S+ 25\d\d$/.test(vj.label)) throw new Error('รูปแบบเวอร์ชันควรเป็น "V1.32 · 29 ธ.ค. 2569": '+vj.label);
    if(!(await p.$eval('#updBar',e=>e.hidden))) throw new Error('ขึ้นแถบอัปเดตทั้งที่เป็นเวอร์ชันล่าสุด');
    await p.route('**/version.json*',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({v:'9999-99-99.9',label:'ทดสอบ'})}));
    await p.evaluate(()=>window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(800);
    if(await p.$eval('#updBar',e=>e.hidden)) throw new Error('มีเวอร์ชันใหม่แต่ไม่ขึ้นแถบอัปเดต');
    return 'ok';
  },
  async staff(b){const p=await open(b); if(!(await p.textContent('#people')).includes('นายอำนาจ เกษรบัว')) throw new Error('ไม่มีรายชื่อจากฐาน'); return 'ok'},
};
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r)); URL='http://127.0.0.1:'+server.address().port+'/index.html';
  const b=await chromium.launch({env:Object.assign({},process.env,{LANG:'C.UTF-8',LC_ALL:'C.UTF-8'})}) /* ชื่อไฟล์ดาวน์โหลดภาษาไทย ต้องมี locale UTF-8 */; let fail=0;
  for(const [n,f] of Object.entries(T)){ if(only.length&&!only.includes(n)) continue;
    try{console.log('PASS',n,await f(b))}catch(e){fail++;console.log('FAIL',n,e.message.split('\n')[0])} }
  await b.close(); server.close(); console.log(fail?fail+' failed':'all passed'); process.exit(fail?1:0);
})();
