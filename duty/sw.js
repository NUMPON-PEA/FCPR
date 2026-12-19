/* Service worker ของแอปบันทึกเวร: เก็บหน้าแอปไว้ในเครื่องให้เปิดเร็วและเปิดได้แม้สัญญาณไม่ดี
   - หน้าแอป/ไฟล์ในเว็บเดียวกัน: ใช้ของใหม่จากเน็ตก่อน ถ้าเน็ตล่มค่อยใช้ของที่เก็บไว้
   - ข้อมูลจาก Supabase และ LINE (ต่างโดเมน) ไม่เก็บ ส่งตรงทุกครั้ง */
const CACHE = "duty-v44";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "../config.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.endsWith(".mp4")) return; // วิดีโอ: ให้เบราว์เซอร์โหลดตรง ไม่เก็บแคช
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(r => r || caches.match("./index.html")))
  );
});
