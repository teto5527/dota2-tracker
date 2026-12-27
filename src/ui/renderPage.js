/* ---------- 渲染 ---------- */
function render(){
  const out = $("out");
  if(S.tab!=="pos") S.reviewOrigin=null;
  document.body.classList.toggle("has-data", S.rows.length > 0);
  document.body.dataset.view = S.tab;
  const pf = S.profile && S.profile.profile;
  $("whoName").textContent = S.acc ? (pf && pf.personaname ? pf.personaname : "玩家") + "（" + S.acc + "）" : "";
  if(!S.rows.length){ out.innerHTML = S.acc ? loadingHtml() : welcomeHtml(); return; }
  baselineCache.clear();
  S.rows.forEach(r => r.an = analyse(r));
  const F = S.tab==="pos" ? reviewRows(filtered()) : filtered();
  const views = {overview:overviewHtml, matches:matchesHtml, heroes:heroesHtml, pos:posHtml, lane:laneHtml, draft:draftHtml, peers:peersHtml};
  let h = profileHtml() + navHtml(F);
  if(S.tab === "overview" || S.tab === "matches" || S.tab === "pos") h += parseBanner();
  if(S.tab === "matches" || (S.tab === "overview" && S.imp.length)) h += importHtml();
  if(!F.length && S.tab !== "peers" && S.tab !== "draft") h += '<div class="empty">没有符合筛选条件的比赛。<button type="button" class="lnk" data-reset="1">清除筛选</button></div>';
  else h += views[S.tab](F);
  // Keep expanded explanations open across asynchronous data refreshes.
  const opened = new Set(Array.from(out.querySelectorAll("details[data-fold][open]"), el=>el.dataset.fold));
  const previous=out.querySelector("input[data-cursor][data-inspected]");
  const focused=previous && previous===document.activeElement;
  out.innerHTML = h;
  if(previous){
    const next=out.querySelector("input[data-cursor]");
    if(next && previous.dataset.cursor===next.dataset.cursor && +previous.value<=+next.max){
      next.value=previous.value;
      next.dispatchEvent(new Event("input",{bubbles:true}));
      if(focused) next.focus({preventScroll:true});
    }
  }
  for(const el of out.querySelectorAll("details[data-fold]")) el.open = opened.has(el.dataset.fold);
  if(S.tab==="pos" && $("tempo-list")){
    const id=$("tempo-list").dataset.match;
    const row=F.find(r=>String(r.id)===id);
    if(row?.m) refreshPhaseData(row);
    else loadScoreboard(row);
  }
  scrollHints(out);
  syncHash();
  if(S.cu !== S.acc && S.rows.length && S.profile){ S.cu = S.acc; countUp(out); }
}
