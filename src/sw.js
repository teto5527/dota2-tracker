/* Dota 2 战绩追踪 离线缓存 v__VERSION__
   页面：先走网络，4 秒没响应或断网时用缓存；图标等静态文件：先用缓存；字体：长期缓存。
   OpenDota、STRATZ 等接口请求不经过这里。 */
const V = "__VERSION__", C = "d2t-" + V + "-preview-guard", FONTS = "d2t-fonts";
const CORE = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(CORE.map(u => new Request(u, {cache: "reload"})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("d2t-") && k !== C && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if(r.method !== "GET") return;
  const u = new URL(r.url);
  if(u.origin === location.origin){
    const previewPath = new URL("preview/", self.location.href).pathname;
    if(u.pathname === previewPath.slice(0,-1) || u.pathname.startsWith(previewPath)) return;
    if(u.pathname.endsWith("/VERSION") || u.pathname.endsWith("/sw.js")) return;
    if(r.mode === "navigate" || /\/(index\.html)?$/.test(u.pathname)) e.respondWith(page(r, e));
    else e.respondWith(cached(r, C));
  }else if(u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com") e.respondWith(cached(r, FONTS));
});

// 页面统一存成 "./"，忽略 ?参数，这样从任何入口打开都能离线
async function page(r, e){
  const key = new URL("./", location).href;
  const net = fetch(r.url, {cache: "no-cache", credentials: "same-origin"}).then(res => {
    if(res.ok && res.type === "basic"){ const copy = res.clone(); e.waitUntil(caches.open(C).then(c => c.put(key, copy))); }
    return res;
  });
  const slow = new Promise(ok => setTimeout(ok, 4000));
  try{
    const res = await Promise.race([net, slow.then(() => caches.match(key).then(c => c || net))]);
    if(res) return res;
  }catch(err){}
  const c = await caches.match(key);
  if(c) return c;
  return net;
}
async function cached(r, name){
  const hit = await caches.match(r);
  if(hit) return hit;
  const res = await fetch(r);
  if(res.ok && (res.type === "basic" || res.type === "cors")){ const copy = res.clone(); caches.open(name).then(c => c.put(r, copy)); }
  return res;
}
