/* ---------- 导入本地录像：在浏览器后台线程里解析 .dem ---------- */
const WORKER_JS = `
const D = self.deadem.dota2;
const TMAX = ${TMAX};
function clock(demo){
  const g = demo.getEntitiesByClassName("CDOTAGamerulesProxy")[0];
  if(!g || demo.server == null || demo.serverTick == null) return null;
  const horn = g.getField("m_pGameRules.m_nGameState") === 4 ? g.getField("m_pGameRules.m_flStateTransitionTime") : g.getField("m_pGameRules.m_flGameStartTime");
  if(!horn) return null;
  const end = g.getField("m_pGameRules.m_flGameEndTime");
  if(end > 0) return end - horn;
  const tick = g.getField("m_pGameRules.m_bGamePaused") ? g.getField("m_pGameRules.m_nPauseStartTick") : demo.serverTick;
  return (tick - g.getField("m_pGameRules.m_nTotalPausedTicks")) * demo.server.tickInterval - horn;
}
const PREFIX = ["CBodyComponent.m_skeletonInstance.m_vecOrigin.", "CBodyComponent.m_skeletonInstance.", "CBodyComponent."];
function readPos(e){
  for(const cp of PREFIX) for(const vp of PREFIX){
    const cx = e.getField(cp + "m_cellX"), cy = e.getField(cp + "m_cellY"), vx = e.getField(vp + "m_vecX"), vy = e.getField(vp + "m_vecY");
    if(typeof cx === "number" && typeof cy === "number" && typeof vx === "number" && typeof vy === "number") return [(cx + vx / 128 - 128) / 72, (cy + vy / 128 - 128) / 72];
  }
  return null;
}
function classify(x, y){
  if((x < -.62 && y < -.62) || (x > .62 && y > .62)) return "base";
  if(Math.abs(x - y) < .24) return "mid";
  if(x < -.5 || y > .5) return "top";
  if(y < -.5 || x > .5) return "bot";
  return "jng";
}
self.onmessage = async ev => {
  const { id, file } = ev.data;
  try{
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    if(head.startsWith("BZh")) throw new Error("BZ2");
    if(!head.startsWith("PBDEMS2")) throw new Error("MAGIC");
    self.postMessage({ type: "done", id, res: await parseDemo(file, pct => self.postMessage({ type: "progress", id, pct })) });
  }catch(e){ self.postMessage({ type: "error", id, code: String(e && e.message || e) }); }
};
async function parseDemo(file, onPct){
  const parser = new D.Parser();
  const per = new Map(), kills = [], ga = [], xa = [];
  let info = null, nextMin = 0, nextPos = 60, lastPct = -1;
  const P = pid => { if(!per.has(pid)) per.set(pid, { kda: [], g: [], x: [], lht: [], dnt: [], pos: { top: 0, mid: 0, bot: 0, jng: 0, base: 0 } }); return per.get(pid); };
  const players = demo => {
    const res = demo.getEntitiesByClassName("CDOTA_PlayerResource")[0]; if(!res) return [];
    const pd = res.getField("m_vecPlayerData") || [], td = res.getField("m_vecPlayerTeamData") || [], out = [];
    const data = { 2: demo.getEntitiesByClassName("CDOTA_DataRadiant")[0], 3: demo.getEntitiesByClassName("CDOTA_DataDire")[0] };
    for(let pid = 0; pid < pd.length; pid++){
      const a = pd[pid], b = td[pid]; if(!a || !b) continue;
      const team = a.m_iPlayerTeam; if(team !== 2 && team !== 3) continue;
      const arr = data[team] ? data[team].getField("m_vecDataTeam") : null;
      out.push({ pid, team, a, b, d: arr ? arr[b.m_iTeamSlot] || null : null, hero: b.m_hSelectedHero != null ? demo.getEntityByHandle(b.m_hSelectedHero) : null });
    }
    return out;
  };
  parser.registerPostInterceptor(D.InterceptorStage.DEMO_PACKET, dp => {
    if(dp.type === D.DemoPacketType.DEM_FILE_INFO){ info = dp.data; return; }
    const demo = parser.getDemo(), s = clock(demo);
    if(s == null || s < 0) return;
    if(s <= 600 && s >= nextPos){
      while(nextPos <= s) nextPos += 5;
      for(const q of players(demo)){ const xy = q.hero && readPos(q.hero); if(xy) P(q.pid).pos[classify(xy[0], xy[1])]++; }
    }
    while(s >= nextMin * 60){
      let rg = 0, dg = 0, rx = 0, dx = 0;
      for(const q of players(demo)){
        const gold = q.d ? (q.d.m_iTotalEarnedGold != null ? q.d.m_iTotalEarnedGold : q.d.m_iNetWorth) : null;
        const xp = q.d && q.d.m_iTotalEarnedXP != null ? q.d.m_iTotalEarnedXP : q.hero ? q.hero.getField("m_iCurrentXP") : null;
        if(nextMin <= TMAX){ const o = P(q.pid); o.kda[nextMin] = [q.b.m_iKills, q.b.m_iDeaths, q.b.m_iAssists]; o.g[nextMin] = gold; o.x[nextMin] = xp; o.lht[nextMin] = q.d ? q.d.m_iLastHitCount : null; o.dnt[nextMin] = q.d ? q.d.m_iDenyCount : null; }
        const nw = q.d ? q.d.m_iNetWorth || 0 : 0;
        if(q.team === 2){ rg += nw; rx += xp || 0; } else { dg += nw; dx += xp || 0; }
      }
      ga[nextMin] = rg - dg; xa[nextMin] = rx - dx; nextMin++;
    }
  });
  parser.registerPostInterceptor(D.InterceptorStage.MESSAGE_PACKET, (dp, mp) => {
    if(!mp.is(D.MessagePacketType.DOTA_UM_CHAT_EVENT)) return;
    const k = mp.data; if(!k || k.type !== 0) return;
    const s = clock(parser.getDemo());
    kills.push([s != null ? s : k.time, k.playerid2, k.playerid1]);
  });
  const total = file.size; let read = 0;
  const stream = file.stream().pipeThrough(new TransformStream({ transform(chunk, ctl){ read += chunk.byteLength; const p = Math.floor(read / total * 100); if(p !== lastPct){ lastPct = p; onPct(p); } ctl.enqueue(chunk); } }));
  await parser.parse(stream);
  const demo = parser.getDemo(), rules = demo.getEntitiesByClassName("CDOTAGamerulesProxy")[0];
  const names = demo.stringTableContainer.getByType(D.StringTableType.ENTITY_NAMES);
  const itemName = h => { try{ if(h == null) return null; const e = demo.getEntityByHandle(h); if(!e) return null; const n = names && names.getEntryById(e.getField("m_pEntity.m_nameStringTableIndex")); return n ? n.key : null; }catch(e){ return null; } };
  const gi = info && info.gameInfo && info.gameInfo.dota;
  const rf = f => { try{ return rules ? rules.getField(f) : undefined; }catch(e){ return undefined; } };
  const out = { matchId: gi && gi.matchId != null && String(gi.matchId) !== "0" ? String(gi.matchId) : rf("m_pGameRules.m_unMatchID") != null ? String(rf("m_pGameRules.m_unMatchID")) : null,
    winner: gi && gi.gameWinner ? gi.gameWinner : rf("m_pGameRules.m_nGameWinner"), dur: clock(demo), ga, xa, kills, players: [],
    info: gi && gi.playerInfo ? gi.playerInfo.map(p => ({ name: p.playerName, steam: p.steamid != null ? String(p.steamid) : null, team: p.gameTeam, hero: p.heroName })) : [] };
  for(const q of players(demo)){
    let items = [], nt = null;
    try{ const hs = q.hero ? (q.hero.getField("m_Inventory.m_hItems") || q.hero.getField("m_hItems")) : null; if(hs){ items = [0, 1, 2, 3, 4, 5].map(i => itemName(hs[i])); nt = itemName(hs[16]); } }catch(e){}
    const o = P(q.pid), steam = q.a.m_iPlayerSteamID != null ? q.a.m_iPlayerSteamID : q.a.m_steamID;
    out.players.push({ pid: q.pid, team: q.team, slot: q.b.m_iTeamSlot, hero: q.b.m_nSelectedHeroID, name: q.a.m_iszPlayerName || "", steam: steam != null ? String(steam) : null,
      k: q.b.m_iKills, d: q.b.m_iDeaths, a: q.b.m_iAssists, lh: q.d ? q.d.m_iLastHitCount : null, dn: q.d ? q.d.m_iDenyCount : null, nw: q.d ? q.d.m_iNetWorth : null,
      hd: q.d ? q.d.m_flHeroDamage : null, td: q.d ? q.d.m_flTowerDamage : null, gold: q.d ? q.d.m_iTotalEarnedGold : null, xp: q.d ? q.d.m_iTotalEarnedXP : null,
      items, nt, kda: o.kda, g: o.g, x: o.x, lht: o.lht, dnt: o.dnt, pos: o.pos });
  }
  await parser.dispose();
  return out;
}`;
let demoWorker = null, impSeq = 0, ITEM_ID = null;
const IMP_ERR = {BZ2:"这是 .bz2 压缩包，请先用 7-Zip 等工具解压出 .dem 再导入", MAGIC:"这不是 Dota 2 录像文件（.dem）"};
function itemId(n){
  if(!n) return 0;
  if(!ITEM_ID){ ITEM_ID = {}; for(const id in ITEMS) ITEM_ID[ITEMS[id][0]] = +id; }
  return ITEM_ID[n.replace(/^item_/, "")] || 0;
}
const dense = (a, n) => { const o = []; let last = null; for(let i = 0; i < Math.min(a.length, n); i++){ if(a[i] != null) last = a[i]; o.push(last); } return o; };
const steamAcc = s => { try{ return s && s !== "0" ? Number(BigInt(s) - 76561197960265728n) : null; }catch(e){ return null; } };
function fromReplay(res, base, row, file){
  const b = base ? slim(base) : null, durMin = Math.max(1, (res.dur || (b && b.dur) || 0) / 60), byPid = new Map();
  const players = res.players.map(p => {
    const rad = p.team === 2, slot = rad ? p.slot : 128 + p.slot, bp = b && b.players.find(x => x.slot === slot);
    let steam = p.steam; if(!steam || steam === "0"){ const f = (res.info || []).find(x => x.name === p.name && x.team === p.team); steam = f && f.steam; }
    const c = p.pos || {}, ln = {top:c.top | 0, mid:c.mid | 0, bot:c.bot | 0}, tot = ln.top + ln.mid + ln.bot + (c.jng | 0);
    const best = Object.keys(ln).sort((x, y) => ln[y] - ln[x])[0];
    const lane = !tot ? 0 : ln[best] / tot >= .4 ? {top:3, mid:2, bot:1}[best] : 4;
    const o = {slot, rad, hero:p.hero || (bp && bp.hero), name:(bp && bp.name) || p.name, acc:(bp && bp.acc) || steamAcc(steam),
      lane, lr:lane === 2 ? 2 : lane === 4 ? 4 : lane === 0 ? 0 : (lane === 1) === rad ? 1 : 3,
      k:bp ? bp.k : p.k | 0, d:bp ? bp.d : p.d | 0, a:bp ? bp.a : p.a | 0, lh:bp ? bp.lh : p.lh | 0, dn:bp ? bp.dn : p.dn | 0,
      gpm:bp ? bp.gpm : p.gold != null ? Math.round(p.gold / durMin) : null, xpm:bp ? bp.xpm : p.xp != null ? Math.round(p.xp / durMin) : null,
      kda:p.kda, level:bp?.level, totalXp:p.xp, nw:bp ? bp.nw : p.nw, hd:bp ? bp.hd : p.hd, td:bp ? bp.td : p.td,
      items:bp ? bp.items : (p.items || []).map(itemId), nt:bp ? bp.nt : itemId(p.nt), rank:bp ? bp.rank : null, bm:bp ? bp.bm : null,
      g:dense(p.g, TMAX + 1), x:dense(p.x, TMAX + 1), lht:dense(p.lht, TMAX + 1), dnt:dense(p.dnt, TMAX + 1), kl:[], dl:[]};
    byPid.set(p.pid, o); return o;
  });
  (res.kills || []).forEach(([t, killer, victim]) => { if(t == null || t > TMAX * 60) return; const v = byPid.get(victim), k = byPid.get(killer);
    if(v) v.dl.push(t); if(k && v && k.rad !== v.rad) k.kl.push([t, "npc_dota_hero_" + hero(v.hero)[2]]); });
  const fullGa = res.ga || [], n = fullGa.length;
  return {id:+res.matchId, start:(b && b.start) || (row && row.start) || Math.round(file.lastModified / 1000), dur:res.dur || (b && b.dur) || 0,
    rw:res.winner ? res.winner === 2 : !!(b && b.rw), parsed:true, src:"replay", ga:dense(fullGa, n), xa:dense(res.xa || [], n), players};
}
function getWorker(){
  if(demoWorker) return demoWorker;
  const src = $("deadem-src").textContent + "\n" + WORKER_JS;
  demoWorker = new Worker(URL.createObjectURL(new Blob([src], {type:"text/javascript"})));
  demoWorker.onmessage = ev => onWorker(ev.data);
  demoWorker.onerror = e => { const j = S.imp.find(x => x.st === "run"); if(j){ j.st = "err"; j.msg = "解析器无法启动：" + (e.message || "未知错误"); } impBusy = false; demoWorker = null; render(); runImport(); };
  return demoWorker;
}
let impBusy = false;
function importFiles(list){
  const files = [...list].filter(f => /\.dem(\.bz2)?$/i.test(f.name) || f.size > 1e6);
  if(!files.length){ setStatus("没有找到 .dem 录像文件", true); return; }
  files.forEach(f => S.imp.push({id:++impSeq, name:f.name, file:f, st:"wait", pct:0, msg:""}));
  if(S.tab !== "matches" && S.tab !== "overview") S.tab = "matches";
  render(); runImport();
}
function runImport(){
  if(impBusy) return;
  const j = S.imp.find(x => x.st === "wait"); if(!j) return;
  impBusy = true; j.st = "run";
  try{ getWorker().postMessage({id:j.id, file:j.file}); }catch(e){ j.st = "err"; j.msg = "浏览器不支持后台解析：" + e.message; impBusy = false; }
  render();
}
async function onWorker(msg){
  const j = S.imp.find(x => x.id === msg.id); if(!j) return;
  if(msg.type === "progress"){ j.pct = msg.pct; const el = document.querySelector(`[data-imp="${j.id}"]`); if(el){ el.querySelector("i").style.width = j.pct + "%"; el.querySelector(".pc").textContent = j.pct + "%"; } return; }
  if(msg.type === "error"){ j.st = "err"; j.msg = IMP_ERR[msg.code] || "解析失败（" + msg.code + "）。文件可能不完整，或者解析器还不支持这个版本的录像"; }
  if(msg.type === "done"){ try{ await useReplay(j, msg.res); }catch(e){ j.st = "err"; j.msg = "处理结果时出错：" + e.message; } }
  j.file = null; impBusy = false; render(); runImport();
}
async function useReplay(j, res){
  const mid = res.matchId || (j.name.match(/(\d{9,})/) || [])[1];
  if(!mid){ j.st = "err"; j.msg = "录像里没有找到比赛编号"; return; }
  if(!res.players || res.players.length < 10){ j.st = "err"; j.msg = "录像里没有读到完整的十名玩家"; return; }
  res.matchId = mid;
  let base = null;
  try{ base = await api("/matches/" + mid); }catch(e){}
  const row = S.rows.find(r => String(r.id) === String(mid));
  const m = fromReplay(res, base, row, j.file);
  if(!m.players.some(p => p.g.length > 1 && p.g[p.g.length - 1])){ j.st = "err"; j.msg = "读完了，但没有拿到每分钟经济数据，解析器可能还不支持这个版本的录像"; return; }
  if(row) attach(row, m); else cache[m.id] = m;
  if(!await saveCache() || cache[m.id] !== m) throw new Error("录像未能持久保存，请保留原文件");
  const lanes = m.players.filter(p => p.lane >= 1 && p.lane <= 3).length;
  j.st = "ok"; j.mid = m.id;
  j.msg = (row ? "已加入比赛列表" : "已保存，这场不在当前列表里") + (lanes < 8 ? `；只识别出 ${lanes} 名玩家的分路` : "");
  setStatus(parseSummary());
}
