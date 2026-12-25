function usageInfo(){
  const u = usage(), key = !!$("key").value.trim();
  $("usageinfo").textContent = `今天已向 OpenDota 发出 ${u.n} 次请求${u.remDay != null ? `，服务器显示今天还剩 ${u.remDay.toLocaleString("en-US")} 次` : ""}。${key ? "已填 API Key，按付费额度限速。" : "页面会自动把请求控制在每分钟 55 次以内。"}`;
}
document.querySelector("#form details").addEventListener("toggle", e => { if(e.target.open){ cacheInfo(); usageInfo(); } });
$("popdone").addEventListener("click", () => { document.querySelector("#form details").open = false; });
let wasNarrow = narrow(), rzT = null;
window.addEventListener("resize", () => { clearTimeout(rzT); rzT = setTimeout(() => { if(narrow() !== wasNarrow){ wasNarrow = narrow(); if(S.rows.length) render(); } else scrollHints(); }, 250); });
window.addEventListener("online", () => { if(S.offline && S.acc && !S.loading) run(); });
/* ---------- 新版本提示与离线缓存 ---------- */
const onWeb = /^https?:$/.test(location.protocol);
const verNewer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for(let i = 0; i < 3; i++) if(x[i] !== y[i]) return x[i] > y[i]; return false; };
let verAt = 0, verShown = "";
async function checkVersion(force){
  if(!onWeb || (!force && Date.now() - verAt < 5 * 60000)) return;
  verAt = Date.now();
  try{
    const r = await fetch("VERSION?t=" + Date.now(), {cache:"no-store"});
    const v = r.ok ? (await r.text()).trim() : "";
    if(/^\d+\.\d+\.\d+$/.test(v) && verNewer(v, VERSION) && v !== verShown) showUpdate(v);
  }catch(e){}
}
function showUpdate(v){
  verShown = v;
  let t = $("upd");
  if(!t){ t = document.createElement("div"); t.id = "upd"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = `<span><b>v${esc(v)}</b> 已发布，当前是 v${VERSION}</span><a href="https://github.com/teto5527/dota2-tracker/blob/main/CHANGELOG.md" target="_blank" rel="noopener">更新了什么</a><button type="button" class="btn sm" id="updgo">刷新</button><button type="button" class="x" id="updx" aria-label="关闭">×</button>`;
  $("updgo").onclick = async () => {
    $("updgo").disabled = true; $("updgo").textContent = "正在更新…";
    try{ const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if(reg) await reg.update(); }catch(e){}
    location.reload();
  };
  $("updx").onclick = () => t.remove();
}
if(onWeb){
  if("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  setTimeout(() => checkVersion(true), 4000);
  setInterval(checkVersion, 30 * 60000);
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") checkVersion(); });
}
recentBar();
setInterval(syncMmrCompanion,30000);
window.addEventListener("focus",syncMmrCompanion);
window.addEventListener("message",acceptMmrConnection);
$("recent").addEventListener("click", e => act(e.target));
/* 装到主屏幕后没有浏览器的下拉刷新，这里补一个：在页面顶部往下拉，松手就更新 */
if((window.matchMedia && matchMedia("(display-mode: standalone)").matches || navigator.standalone) && "ontouchstart" in window){
  const ind = document.createElement("div"); ind.id = "ptr"; ind.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v10m0 0-4-4m4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>下拉更新</span>';
  document.body.appendChild(ind);
  let y0 = null, d = 0;
  window.addEventListener("touchstart", e => { y0 = window.scrollY <= 0 && S.acc && !S.loading && e.touches.length === 1 ? e.touches[0].clientY : null; d = 0; }, {passive:true});
  window.addEventListener("touchmove", e => { if(y0 == null) return; d = e.touches[0].clientY - y0; if(d <= 0){ ind.style.transform = ""; return; }
    const k = Math.min(d, 110); ind.style.transform = `translate(-50%, ${k * .7}px)`; ind.classList.toggle("ready", d > 80); ind.lastChild.textContent = d > 80 ? "松手更新" : "下拉更新"; }, {passive:true});
  window.addEventListener("touchend", () => { if(y0 == null) return; const go = d > 80; y0 = null; ind.style.transform = ""; ind.classList.remove("ready"); if(go) run(); }, {passive:true});
}
S.compactMatches = load(K.compact,false)===true;
const f0 = load(K.form, null);
if(f0){ $("acc").value = f0.acc || ""; $("limit").value = f0.limit || "50"; $("mode").value = f0.mode || "all";
  if(TS.includes(f0.T)) S.T = f0.T; if(f0.win) S.win = f0.win; if(f0.stomp) S.stomp = f0.stomp; $("autoparse").checked = f0.auto !== false; }
render();
cacheReady = initCache();
cacheReady.then(() => {
  const h0 = readHash();
  if(h0){ $("acc").value = h0; run(); }
});
