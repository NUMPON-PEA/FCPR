// ทดสอบหน้าเว็บด้วย Playwright โดยจำลอง Supabase: node tests/ui-test.js [--baseline] [ชื่อการทดสอบ ...]
const {chromium}=require('playwright'), fs=require('fs'), path=require('path'), crypto=require('crypto');
const ROOT=path.join(__dirname,'..'), URL='file://'+path.join(ROOT,'index.html'), BASE=path.join(__dirname,'canvas-baseline.json');
const args=process.argv.slice(2), MAKE_BASE=args.includes('--baseline'), only=args.filter(a=>!a.startsWith('--'));
async function open(b,vp){
  const store={}, p=await b.newPage({viewport:vp||{width:1366,height:768}}); p.errors=[];
  p.on('pageerror',e=>p.errors.push(e.message));
  await p.route('**/fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await p.route('**/rest/v1/**',async r=>{
    const u=new (require('url').URL)(r.request().url()), m=r.request().method();
    if(u.pathname.endsWith('/rpc/refund_staff')) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{kind:'mgr',full_name:'นายอำนาจ เกษรบัว'},{kind:'emp',full_name:'นายนำพล บุญมีมาก'}])});
    if(m==='GET'){const c=(u.searchParams.get('col')||'').slice(3);return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(Object.entries(store).filter(([k])=>!c||k.startsWith(c+'|')).map(([,v])=>v))})}
    if(m==='POST'){const d=JSON.parse(r.request().postData());store[d.col+'|'+d.id]={id:d.id,updated:d.updated,data:d.data};return r.fulfill({status:201,body:''})}
    if(m==='DELETE'){delete store[u.searchParams.get('col').slice(3)+'|'+u.searchParams.get('id').slice(3)];return r.fulfill({status:204,body:''})}
  });
  await p.goto(URL); await p.waitForTimeout(1500); p.store=store; return p;
}
async function fillCust(p,v){await p.fill('#f_cust',v); await p.dispatchEvent('#f_cust','input');}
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
    if(!(await m.$eval('#cv',e=>e.getBoundingClientRect().height>0))) throw new Error('มือถือ: ดูแบบฟอร์มไม่ขึ้น');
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
    const r=await p.evaluate(()=>{const g=id=>document.getElementById(id).getBoundingClientRect();return {main:document.querySelector('main').getBoundingClientRect().width,form:g('formcol').width,cv:g('cv'),bar:g('actionBar').top}});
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
  async staff(b){const p=await open(b); if(!(await p.textContent('#people')).includes('นายอำนาจ เกษรบัว')) throw new Error('ไม่มีรายชื่อจากฐาน'); return 'ok'},
};
(async()=>{
  const b=await chromium.launch(); let fail=0;
  for(const [n,f] of Object.entries(T)){ if(only.length&&!only.includes(n)) continue;
    try{console.log('PASS',n,await f(b))}catch(e){fail++;console.log('FAIL',n,e.message.split('\n')[0])} }
  await b.close(); console.log(fail?fail+' failed':'all passed'); process.exit(fail?1:0);
})();
