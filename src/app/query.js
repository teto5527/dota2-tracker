/* ---------- 加载流程 ---------- */
function saveForm(){ save(K.form, {acc:$("acc").value.trim(), limit:$("limit").value, mode:$("mode").value, T:S.T, win:S.win, stomp:S.stomp, auto:$("autoparse").checked}); }
function modeQuery(){ const m = $("mode").value; return m === "ranked" ? "&lobby_type=7" : m === "turbo" ? "&significant=0&game_mode=23" : m === "allt" ? "&significant=0" : ""; }
async function run(){
  const id = normId($("acc").value);
  if(!id){
    const q0 = $("acc").value.trim();
    if(q0.length >= 2 && !/^https?:/i.test(q0)) return searchPlayers(q0);
    setStatus("请输入 Steam 好友 ID、个人页链接或玩家名（自定义 Steam 个人主页网址无法识别）", true); return;
  }
  if(cacheReady) await cacheReady;
  const tok = ++S.run; S.auto = $("autoparse").checked; if(pollT){ clearTimeout(pollT); pollT = null; }
  Object.assign(S, {acc:id, reviewOrigin:null, profile:null, wl:null, peers:null, rows:[], f:{hero:"", pos:"", res:"", lane:""}, offline:0});
  S.open.clear(); saveForm();
  syncHash();
  $("go").disabled = true; setBar(0); S.loading = true; render();
  try{
    setStatus("正在读取玩家资料和比赛列表…");
    const q = "/players/" + id + "/matches?limit=" + $("limit").value + modeQuery() + PROJECT.map(p => "&project=" + p).join("");
    const sn0 = load(K.snap, null);
    if(sn0 && sn0.acc === id && sn0.q === q && Array.isArray(sn0.list) && sn0.list.length){   // 先显示上次的列表，联网结果回来后再替换
      S.profile = sn0.prof; S.wl = sn0.wl; S.rows = rowsFromCache(sn0.list); render();
      setStatus("正在更新比赛列表…（先显示上次查到的结果）");
    }
    let prof, wl, list, snapT = 0;
    try{
      list = await api(q);
      const fresh = sn0 && sn0.acc === id && sn0.prof && sn0.wl && Date.now() - sn0.t < 30 * 60000 && Array.isArray(list) && sn0.list && sn0.list[0] && list[0] && sn0.list[0].match_id === list[0].match_id;
      if(fresh){ prof = sn0.prof; wl = sn0.wl; }   // 半小时内查过、也没有新比赛，资料和胜负就不再请求
      else [prof, wl] = await Promise.all([api("/players/" + id).catch(() => null), api("/players/" + id + "/wl").catch(() => null)]);
    }
    catch(e){
      const sn = load(K.snap, null);
      if(!/连接/.test(e.message) || !sn || sn.acc !== id || sn.q !== q || !Array.isArray(sn.list)) throw e;
      ({prof, wl, list} = sn); snapT = sn.t;
    }
    if(tok !== S.run) return;
    S.profile = prof; S.wl = wl; S.offline = snapT;
    if(!Array.isArray(list) || !list.length) throw new Error("没有查到比赛。请确认 ID 正确，并已在游戏设置中打开「公开比赛数据」");
    if(!snapT) save(K.snap, {acc:id, t:Date.now(), q, prof, wl, list});
    rememberPlayer(id, prof);
    S.rows = rowsFromCache(list);
    if(snapT){
      const d = new Date(snapT), dd = `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      S.peers = []; throw new Error(`现在连不上网络，显示的是 ${dd} 保存的 ${list.length} 场比赛，其中 ${S.rows.filter(r => r.m).length} 场有详细数据。网络恢复后会自动更新。`);
    }
    if(S.rows.some(r => !HEROES[r.hero] && !EXTRA[r.hero])) try{
      (await api("/heroes")).forEach(h => { if(!HEROES[h.id]) EXTRA[h.id] = [h.localized_name, h.localized_name, (h.name || "").replace("npc_dota_hero_", "")]; });
      save(K.extra, EXTRA); }catch(e){}
    if(tok !== S.run) return;
    render();
    const pc0 = load(K.peers, null);
    if(pc0 && pc0.acc === id && Date.now() - pc0.t < 6 * 3600000 && Array.isArray(pc0.data)) S.peers = pc0.data;   // 队友数据 6 小时内不重复请求
    else api("/players/" + id + "/peers").then(p => { if(tok === S.run){ S.peers = Array.isArray(p) ? p : []; save(K.peers, {acc:id, t:Date.now(), data:S.peers.slice(0, 80)}); if(S.tab === "peers") render(); } })
      .catch(() => { if(tok === S.run){ S.peers = []; if(S.tab === "peers") render(); } });
    const todo = S.rows.filter(r => !r.m && r.parsed !== false);
    for(let i = 0; i < todo.length; i++){
      if(tok !== S.run) return;
      const left = Math.ceil((todo.length - i) * 1.25 / 60);
      setStatus("正在获取比赛详情 " + (i + 1) + " / " + todo.length + (todo.length - i > 30 ? `，大约还要 ${left} 分钟` : "") + " …"); setBar(i / todo.length);
      try{ await fetchMatch(todo[i]); }catch(e){ if(/限流|连接/.test(e.message)) throw e; }
      if(i % 5 === 4 || i === todo.length - 1){ saveCache(); render(); }
    }
    S.rows.forEach(r => { if(r.m && PQ[r.id]) delete PQ[r.id]; });
    S.szUse = $("szuse").checked && !!szToken(); S.szErr = null;
    await stratzFill(tok);
    if(tok !== S.run) return;
    const sent = await autoParse(tok);
    if(tok !== S.run) return;
    setStatus(parseSummary());
    if(S.rows.some(r => !r.m && PQ[r.id] && !PQ[r.id].st)) schedulePoll(sent ? 45000 : 3000);
  }catch(e){ if(tok === S.run) setStatus(e.message || String(e), !S.offline); }
  if(tok === S.run){ S.loading = false; setBar(null); $("go").disabled = false; render(); }
}
function attachDetails(r,m){
  if(!m || m.id!==r.id || r.m?.src==="replay") return false;
  if(m.parsed){
    const combined=r.m?.src==="stratz"?fuseMatches(m,r.m):m;
    if(!combined) return false;
    r.m=combined;
    cache[r.id]=combined;
    delete r.scoreboard;
    return true;
  }
  if(!r.m){
    r.parsed=false;
    if(m.players.length===10 && m.players.some(p=>p.slot===r.slot && p.hero===r.hero)) r.scoreboard=m;
  }
  return false;
}
async function fetchMatch(r){
  return attachDetails(r,slim(await api("/matches/"+r.id)));
}

async function loadScoreboard(row,retry=false){
  if(!row || row.m || row.scoreboard || S.offline || S.loading || !Number.isSafeInteger(row.id)) return;
  if(row.boardState==="loading" || (row.boardState && !retry)) return;
  const run=S.run;
  row.boardState="loading";
  try{
    const m=slim(await api("/matches/"+row.id));
    if(run!==S.run || row.m) return;
    if(attachDetails(row,m)) await saveCache();
    row.boardState=row.m || row.scoreboard ? "done" : "empty";
  }catch{ row.boardState="failed"; }
  if(run===S.run && S.tab==="pos" && $("tempo-list")?.dataset.match===String(row.id)) render();
}

// Retry only the match currently being reviewed, never the entire cached list.
const phaseRequests=new WeakMap();
function needsReviewData(m){
  return needsPhaseData(m) || (m?.parsed && m.src==="opendota" &&
    (!m.events?.fights || !m.events.combat || !m.events.support || m.players.some(p=>!p.phaseData)));
}
function supplementMinutes(old,fresh){
  if(!needsReviewData(old) || !fresh?.parsed || fresh.src!=="opendota" || old.id!==fresh.id || old.players.length!==fresh.players.length) return null;
  const enrich=!old.events?.combat && !!fresh.events?.combat;
  let improved=enrich || (!old.events?.support && !!fresh.events?.support) || (!old.events?.fights && !!fresh.events?.fights);
  const players=[];
  for(const p of old.players){
    const q=fresh.players.find(x=>x.slot===p.slot && x.hero===p.hero);
    if(!q) return null;
    const merged={...p};
    for(const field of ["g","x","lht","dnt","nwt","hdt","tdt","healt"]){
      const values=[...(p[field]||[])];
      q[field]?.forEach((v,i)=>{
        if(Number.isFinite(v) && !Number.isFinite(values[i])){
          values[i]=v;
          improved=true;
        }
      });
      merged[field]=values;
    }
    if(q.phaseData && !p.phaseData){
      merged.phaseData=true;
      improved=true;
    }
    if(p.heal==null && q.heal!=null){ merged.heal=q.heal; improved=true; }
    if(q.assistTimes?.length===p.a && !p.assistTimes){
      merged.hasAssists=q.hasAssists;
      merged.assistTimes=q.assistTimes;
      merged.assistLog=q.assistLog;
      improved=true;
    }
    if(q.dl?.length===p.d && !p.dl){
      merged.dl=q.dl;
      merged.hasDeaths=true;
      merged.deathLoss=q.deathLoss;
      improved=true;
    }
    if(q.hasKills && q.kl.length===p.k && q.kl.length>p.kl.length){
      merged.kl=q.kl;
      merged.hasKills=true;
      improved=true;
    }
    players.push(merged);
  }
  if(!improved) return null;
  // An older cached response may cover more fights than the refreshed one.
  const fights=old.events?.fights;
  const incoming=fresh.events?.fights;
  const upgrade=enrich && incoming && fights?.every(f=>incoming.some(g=>g.start===f.start && g.end===f.end));
  const updated={...old,players,events:old.events ?
    {...old.events,support:old.events.support ?? fresh.events?.support,
      combat:old.events.combat ?? fresh.events?.combat,
      objectives:old.events.objectives ?? fresh.events?.objectives,
      fights:upgrade ? incoming : fights ?? incoming}
    : fresh.events};
  applyMatchRatings(updated);
  return updated;
}

async function refreshPhaseData(row,retry=false){
  const old=row?.m;
  const crossSource=old?.parsed && ["replay","stratz"].includes(old.src) &&
    (!old.provenance?.sources.includes("opendota") || !old.events?.support);
  if((!crossSource && !needsReviewData(old)) || S.offline || !Number.isSafeInteger(row.id)) return;
  const state=phaseRequests.get(old);
  if(state==="loading" || (state && !retry)) return;
  phaseRequests.set(old,"loading");
  const run=S.run;
  try{
    const legacyStratz=old.src==="stratz" && S.szUse && szToken() &&
      old.players.every(p=>!p.nwt?.length);
    let fresh;
    try{ fresh=slim(await api("/matches/"+row.id)); }
    catch(error){ if(!legacyStratz) throw error; }
    let updated=crossSource ? (fresh?.parsed ? fuseMatches(old,fresh) : null) : supplementMinutes(old,fresh);
    // Upgrade only the selected legacy match, after the OpenDota fallback.
    if(!updated && legacyStratz && row.m===old && S.run===run && !S.offline && S.szUse && szToken()){
      const [payload]=await stratzMatches([row.id]);
      const richer=fromStratz(payload);
      if(richer) updated=fuseMatches(old,richer);
    }
    if(updated && row.m===old && cache[row.id]===old && S.run===run){
      phaseRequests.set(updated,"partial");
      cache[row.id]=updated;
      row.m=updated;
      await saveCache();
    }
    phaseRequests.set(old,"partial");
  }catch{
    phaseRequests.set(old,"failed");
  }
  if(run!==S.run){ phaseRequests.delete(old); return; }
  if(S.tab==="pos" && $("tempo-list")?.dataset.match===String(row.id)) render();
}
