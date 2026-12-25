/* ---------- 事件 ---------- */
$("form").addEventListener("submit", e => { e.preventDefault(); S.intro = false; run(); });
const calm = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
function vt(f){
  if(!document.startViewTransition || calm()) return f();
  // A later navigation can skip the animation while the DOM update still runs.
  document.startViewTransition(f).ready.catch(error=>{
    if(error.name!=="AbortError") throw error;
  });
}
/* 大数字从 0 滚动到实际值，每个玩家只在第一次显示时播放 */
function countUp(root){
  if(calm() || !window.requestAnimationFrame) return;
  root.querySelectorAll(".ribbon").forEach(r => r.classList.add("grow"));
  root.querySelectorAll(".pf-stat > b, .tchip > b, .vs-sum b").forEach((el, k) => {
    const tn = [...el.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.nodeValue)); if(!tn) return;
    const src = tn.nodeValue, m = src.match(/\d[\d,]*(\.\d+)?/); if(!m) return;
    const target = parseFloat(m[0].replace(/,/g, "")), dec = m[1] ? m[1].length - 1 : 0, comma = m[0].includes(",");
    const show = v => src.replace(m[0], comma ? v.toLocaleString("en-US", {minimumFractionDigits:dec, maximumFractionDigits:dec}) : v.toFixed(dec));
    const t0 = performance.now() + k * 70, D = 1000;
    const step = now => { const p = Math.min(1, Math.max(0, (now - t0) / D)), e = 1 - Math.pow(1 - p, 4);
      if(p < 1){ tn.nodeValue = show(target * e); requestAnimationFrame(step); } else tn.nodeValue = src; };
    tn.nodeValue = show(0); requestAnimationFrame(step);
  });
}
function openPlayerTab(tab){
  if(tab===S.tab) return;
  if(tab==="matches"){
    S.beforeMatches=S.T;
    S.T=S.matchTime??ALL;
  }else if(S.tab==="matches" && S.beforeMatches!=null){
    S.T=S.beforeMatches;
    S.beforeMatches=null;
  }
  S.tab=tab;
}
function act(t){
  const q = s => t.closest(s);
  let el;
  if((el=q("[data-loss-role]"))){
    const panels=el.closest(".loss-summary").querySelectorAll(".role-evidence details");
    for(const panel of panels){
      panel.open=panel.dataset.fold===el.dataset.lossRole && !panel.open;
      if(panel.open) panel.querySelector("summary").focus({preventScroll:true});
    }
    return true;
  }
  const origin=S.reviewOrigin;
  if(origin && S.tab==="pos" && (q("[data-return-review]") || q("[data-tab]")?.dataset.tab===origin.tab)){
    S.tab=origin.tab;
    if(origin.time!=null) S.T=origin.time;
    S.reviewOrigin=null;
    const index=filtered().findIndex(r=>r.id===origin.id);
    if(S.tab==="matches") S.showN=Math.max(S.showN,index+1);
    render();
    const panel=origin.fold && Array.from(document.querySelectorAll(".report-evidence")).find(d=>d.dataset.fold===origin.fold);
    if(panel) panel.open=true;
    const source=panel?.querySelector(`[data-review="${origin.id}"]`) || document.querySelector(`[data-review="${origin.id}"],[data-locate="${origin.id}"]`);
    if(source){
      source.focus({preventScroll:true});
      const top=Math.min(Math.max(origin.top,100),window.innerHeight-60);
      window.scrollBy(0,source.getBoundingClientRect().top-top);
      // Restoring the previous row is navigation, not a downward swipe.
      lastY=window.scrollY;
      navHid=false;
      document.body.classList.remove("nav-hide");
    }else{
      document.querySelector(".tabs [aria-selected=true]")?.focus();
      window.scrollTo(0,$("out").offsetTop);
    }
    return true;
  }
  if(q("[data-density]")){
    S.compactMatches=!S.compactMatches;
    save(K.compact,S.compactMatches);
    render();
    document.querySelector("[data-density]")?.focus({preventScroll:true});
    return true;
  }
  if((el=q("[data-expand]"))){
    const id=Number(el.dataset.expand);
    S.open.has(id) ? S.open.delete(id) : S.open.add(id);
    render();
    document.querySelector(`[data-expand="${id}"]`)?.focus({preventScroll:true});
    return true;
  }
  if((el=q("[data-review],[data-locate]"))){
    const id=Number(el.dataset.review ?? el.dataset.locate);
    const rows=filtered(), index=rows.findIndex(r=>r.id===id);
    if(index<0) return false;
    const review=el.hasAttribute("data-review") && tempoRows(rows).some(r=>r.id===id && r.m?.parsed);
    if(review){
      S.reviewOrigin={id,tab:S.tab,time:S.T,fold:el.closest(".report-evidence")?.dataset.fold,top:el.getBoundingClientRect().top};
      S.tempoMatch=id;
      S.tab="pos";
    }else{
      openPlayerTab("matches");
      S.showN=Math.max(S.showN,index+1);
      if(rows[index].an || S.compactMatches) S.open.add(id);
    }
    render();
    const target=review ? $("tempo-list") : document.querySelector(`[data-expand="${id}"],.mr[data-id="${id}"]`);
    if(target){
      target.scrollIntoView({block:"center"});
      (target.querySelector("button") || target).focus({preventScroll:true});
    }
    return true;
  }
  if((el = q("[data-tab]"))){ if(S.tab !== el.dataset.tab) S.showN = 30; openPlayerTab(el.dataset.tab); vt(render); if(window.scrollY > $("out").offsetTop) window.scrollTo(0, $("out").offsetTop); return true; }
  if((el = q("[data-t]"))){
    const time=+el.dataset.t;
    S.tempoPeriod=TS.includes(time) ? null : time;
    if(TS.includes(time)){ S.T=time; if(S.tab==="matches") S.matchTime=time; saveForm(); }
    vt(render); return true;
  }
  if((el = q("[data-reset]"))){ S.f = {hero:"", pos:"", res:"", lane:""}; S.showN = 30; render(); return true; }
  if((el = q("[data-more]"))){ S.showN += 30; render(); return true; }
  if((el = q("[data-ftoggle]"))){ S.fOpen = !S.fOpen; render(); return true; }
  if((el = q("[data-parse]"))){ requestParse(+el.dataset.parse, el); return true; }
  if((el = q("[data-import]"))){ $("demfile").click(); return true; }
  if((el = q("[data-impclear]"))){ S.imp = S.imp.filter(j => j.st === "wait" || j.st === "run"); render(); return true; }
  if((el = q("[data-acc]"))){ $("acc").value = el.dataset.acc; S.tab = "overview"; S.intro = false; document.body.classList.remove("edit-form"); window.scrollTo(0, 0); run(); return true; }
  if((el = q("[data-rcclear]"))){ save(K.recent, []); recentBar(); return true; }
  if((el = q("[data-sort]"))){ const [k, c] = el.dataset.sort.split("|"), st = S.sort[k]; S.sort[k] = {k:c, d:st && st.k === c ? -st.d : -1}; render(); return true; }
  if((el = q("[data-dpick]"))){ S.draft = S.draft || []; const id = +el.dataset.dpick; if(!S.draft.includes(id) && S.draft.length < DRAFT_MAX) S.draft.push(id); save(K.draft, S.draft); const fromSearch = !!el.closest("#dres"); render(); if(fromSearch && !(window.matchMedia && matchMedia("(pointer:coarse)").matches) && $("dsearch")) $("dsearch").focus(); return true; }
  if((el = q("[data-drm]"))){ S.draft = (S.draft || []).filter(x => x !== +el.dataset.drm); save(K.draft, S.draft); render(); return true; }
  if((el = q("[data-dclear]"))){ S.draft = []; save(K.draft, S.draft); render(); return true; }
  if((el = q("[data-once]"))){ S.once = S.once || {}; S.once[el.dataset.once] = !S.once[el.dataset.once]; render(); return true; }
  if((el = q("[data-insmore]"))){ S.insAll = !S.insAll; render(); return true; }
  if((el = q("[data-tiltx]"))){ S.tiltX = +el.dataset.tiltx; render(); return true; }
  if((el = q("[data-copy]"))){ shareReport(el); return true; }
  if((el = q("[data-poster]"))){ showPoster(el); return true; }
  if((el = q("[data-card]"))){ openPoster(el, drawCard, `dota2-${S.acc}-card.png`, "Dota 2 战绩 " + S.acc, () => `Dota 2 战绩：最近 ${S.rows.length} 场`); return true; }
  if(q("[data-mmr-pair]")){
    const token=$("mmr-pair")?.value.trim();
    if(!/^[0-9a-f]{48}$/.test(token||"") || !save(MMR_PAIR,token)){
      mmrSyncMessage="配对码无效";render();return true;
    }
    mmrSyncMessage="等待本地同步";render();syncMmrCompanion();return true;
  }
  if(q("[data-mmr-unpair]")){save(MMR_PAIR,"");mmrSyncMessage="尚未配对";render();return true;}
  if(q("[data-mmr-save]")){
    const input=$("mmr-input"), feedback=$("mmr-feedback");
    if(!input || !storeMmrRecords(input.value)){
      if(feedback) feedback.textContent="保存失败：请核对比赛 ID、天梯模式及实际分数。";
      return true;
    }
    render(); return true;
  }
  if((el = q("[data-csv]"))){ csvExport(filtered()); return true; }
  if((el = q("[data-tip]"))){ const box = el.closest(".duo"), cap = box && box.querySelector(".kcap");
    if(cap){ box.querySelectorAll("[data-tip].on").forEach(e => e.classList.remove("on")); el.classList.add("on"); cap.textContent = el.dataset.tip; } return true; }
  if((el = q("[data-dtab]"))){ const [id, n] = el.dataset.dtab.split("|"); S.dtab[id] = n; render(); return true; }
  if((el = q("[data-hero]"))){ S.f.hero = el.dataset.hero; openPlayerTab("matches"); render(); window.scrollTo({top:$("out").offsetTop, behavior:"smooth"}); return true; }
  if((el = q("[data-posf]"))){ S.f.pos = el.dataset.posf; openPlayerTab("matches"); render(); window.scrollTo({top:$("out").offsetTop, behavior:"smooth"}); return true; }
  if(q("a") || q("button") || q("select") || q("input") || q("details") || q(".detail")) return false;
  if((el = q(".mr"))){ const id = +el.dataset.id, r = S.rows.find(x => x.id === id); if(!r || !r.an) return false;
    S.open.has(id) ? S.open.delete(id) : S.open.add(id); vt(render);
    const nel = document.querySelector(`.mr[data-id="${id}"]`); if(nel) nel.focus({preventScroll:true}); return true; }
  return false;
}
$("out").addEventListener("click", e => act(e.target));
$("out").addEventListener("keydown", e => {
  if((e.key === "Enter" || e.key === " ") && e.target.matches(".mr, .li.click, th[data-sort]")){ e.preventDefault(); act(e.target); }
});
$("out").addEventListener("input", e => { if(e.target.id === "dsearch") $("dres").innerHTML = draftSearchHtml(e.target.value); });
$("out").addEventListener("keydown", e => { if(e.target.id === "dsearch" && e.key === "Enter"){ e.preventDefault(); const b = $("dres").querySelector("[data-dpick]"); if(b) b.click(); } });
$("out").addEventListener("change", e => {
  const t = e.target;
  if(t.dataset.f != null){ S.f[t.dataset.f] = t.value; S.showN = 30; render(); }
  else if(t.dataset.set){ const v = Math.max(1, Math.min(80, +t.value || 0)); S[t.dataset.set] = v; if(S.stomp <= S.win) S.stomp = S.win + 1; saveForm(); render(); }
});

/* ---------- 启动 ---------- */
bindHeroFallback(document);
bindMetricHelp($("out"));
EXTRA = load(K.extra, {}); PQ = load(K.pq, {}); cleanPQ();
const sz0 = load(K.sz, null); if(sz0){ $("sztoken").value = sz0.token || ""; $("szuse").checked = sz0.use !== false; }
$("sztest").addEventListener("click", stratzTest);
$("editForm").addEventListener("click", () => { document.body.classList.add("edit-form"); $("acc").focus(); });
$("refresh").addEventListener("click", () => run());
$("form").addEventListener("submit", () => document.body.classList.remove("edit-form"));
$("totop").addEventListener("click", () => window.scrollTo({top:0, behavior:"smooth"}));
let totopOn = false, lastY = 0, navHid = false;
window.addEventListener("scroll", () => {
  const y = window.scrollY, on = y > 1200;
  if(on !== totopOn){ totopOn = on; $("totop").classList.toggle("show", on); }
  // 手机上往下划时收起导航栏，往上划时再出现，给内容多留空间
  const nav = document.querySelector(".nav"), dy = y - lastY;
  if(nav && narrow() && Math.abs(dy) > 8){
    const hide = dy > 0 && y > $("out").offsetTop + 500 && !document.querySelector(".filters.open");
    if(hide !== navHid){ navHid = hide; document.body.classList.toggle("nav-hide", hide); }
    lastY = y;
  }else if(!narrow() && navHid){ navHid = false; document.body.classList.remove("nav-hide"); }
}, {passive:true});
$("sztoken").addEventListener("change", saveSz); $("szuse").addEventListener("change", saveSz);
$("demfile").addEventListener("change", e => { importFiles(e.target.files); e.target.value = ""; });
let dragN = 0;
document.addEventListener("dragenter", e => { if(e.dataTransfer && [...e.dataTransfer.types].includes("Files")){ dragN++; document.body.classList.add("dragging"); } });
document.addEventListener("dragleave", () => { if(--dragN <= 0){ dragN = 0; document.body.classList.remove("dragging"); } });
document.addEventListener("dragover", e => { if(document.body.classList.contains("dragging")) e.preventDefault(); });
document.addEventListener("drop", e => { if(!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); dragN = 0; document.body.classList.remove("dragging"); importFiles(e.dataTransfer.files); });
