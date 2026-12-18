/* ---------- STRATZ：第二数据源 ---------- */
const STRATZ_URL = "https://api.stratz.com/graphql";
const SZ_PLAYER = "steamAccountId playerSlot isRadiant lane position kills deaths assists networth numLastHits numDenies goldPerMinute experiencePerMinute heroDamage towerDamage item0Id item1Id item2Id item3Id item4Id item5Id neutral0Id hero { id } steamAccount { name }";
const szFrag = lh => `fragment M on MatchType { id didRadiantWin durationSeconds startDateTime parsedDateTime radiantNetworthLeads radiantExperienceLeads players { ${SZ_PLAYER} stats { networthPerMinute experiencePerMinute${lh ? " lastHitsPerMinute deniesPerMinute" : ""} killEvents { time } deathEvents { time } } } }`;
let szLH = true;
const szToken = () => $("sztoken").value.trim();
async function stratz(query, variables){
  const tok = szToken();
  if(!tok) throw new Error("还没有填写 STRATZ token");
  let r;
  try{ r = await fetch(STRATZ_URL, {method:"POST", headers:{"Content-Type":"application/json", "Authorization":"Bearer " + tok, "User-Agent":"STRATZ_API"}, body:JSON.stringify({query, variables})}); }
  catch(e){ throw new Error("浏览器连不上 STRATZ，可能是被跨域限制拦截或网络不通。可以换 Firefox 再试"); }
  if(r.status === 401) throw new Error("token 无效或已过期，请到 stratz.com/api 重新获取");
  if(r.status === 403) throw new Error("STRATZ 拒绝了请求（403）。可能是浏览器发不出 STRATZ 要求的请求头（Chrome 会这样，可以换 Firefox），或同一个 token 刚在别的 IP 上用过（等一小时）");
  if(r.status === 429) throw new Error("请求太频繁，请稍后再试");
  if(!r.ok) throw new Error("STRATZ 返回错误 " + r.status);
  const j = await r.json();
  return {data:j.data || null, errors:j.errors || null};
}
async function stratzTest(){
  const out = $("szres"); out.className = ""; out.textContent = "正在测试…";
  try{
    const res = await stratz("query { constants { gameVersions { id } } }");
    if(res.data && res.data.constants){ out.textContent = "连接成功"; out.className = "ok"; }
    else throw new Error(res.errors ? res.errors.map(e => e.message).join("；") : "返回了意外的数据");
  }catch(e){ out.textContent = e.message; out.className = "err"; }
  saveSz();
}
async function stratzMatches(ids){
  const q = lh => `query(${ids.map((_, i) => `$a${i}: Long!`).join(", ")}) { ${ids.map((_, i) => `m${i}: match(id: $a${i}) { ...M }`).join(" ")} } ${szFrag(lh)}`;
  const vars = {}; ids.forEach((id, i) => vars["a" + i] = id);
  let res = await stratz(q(szLH), vars);
  if(szLH && res.errors && res.errors.some(e => /lastHitsPerMinute|deniesPerMinute/.test(e.message || ""))){ szLH = false; res = await stratz(q(false), vars); }
  if(!res.data) throw new Error("查询失败：" + (res.errors || []).map(e => e.message).join("；").slice(0, 160));
  return ids.map((_, i) => res.data["m" + i] || null);
}
const cumOf = a => { const o = [0]; let s = 0; (a || []).forEach(v => { s += v || 0; o.push(s); }); return o.slice(0, TMAX + 1); };
function asCum(a, total){
  if(!Array.isArray(a) || a.length < 2) return [];
  const mono = a.every((v, i) => i === 0 || (v || 0) >= (a[i - 1] || 0)), last = a[a.length - 1] || 0;
  return mono && Math.abs(last - (total || 0)) <= Math.max(5, (total || 0) * .1) ? a.slice(0, TMAX + 1) : cumOf(a);
}
function fromStratz(sm){
  const ps = (sm && sm.players || []).filter(Boolean);
  if(!sm || !sm.parsedDateTime || ps.length < 10 || !ps.every(p => p.stats && Array.isArray(p.stats.networthPerMinute) && p.stats.networthPerMinute.length > 1)) return null;
  const LM = {SAFE_LANE:1, MID_LANE:2, OFF_LANE:3, JUNGLE:4, ROAMING:0}, idx = {r:0, d:0};
  const players = ps.slice().sort((a, b) => (a.playerSlot || 0) - (b.playerSlot || 0)).map(p => {
    const rad = !!p.isRadiant, lr = LM[p.lane] != null ? LM[p.lane] : 0, i = rad ? idx.r++ : idx.d++, s = p.stats, pm = /POSITION_(\d)/.exec(p.position || "");
    return {slot:rad ? i : 128 + i, rad, hero:p.hero && p.hero.id, name:(p.steamAccount && p.steamAccount.name) || "", acc:p.steamAccountId || null,
      lane:lr === 2 ? 2 : lr === 1 ? (rad ? 1 : 3) : lr === 3 ? (rad ? 3 : 1) : lr === 4 ? 4 : 0, lr, pos:pm ? +pm[1] : null,
      k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.numLastHits | 0, dn:p.numDenies | 0, gpm:p.goldPerMinute, xpm:p.experiencePerMinute, nw:p.networth, hd:p.heroDamage, td:p.towerDamage,
      items:[p.item0Id, p.item1Id, p.item2Id, p.item3Id, p.item4Id, p.item5Id], nt:p.neutral0Id, rank:null, bm:null,
      g:s.networthPerMinute.slice(0, TMAX + 1), x:cumOf(s.experiencePerMinute), lht:asCum(s.lastHitsPerMinute, p.numLastHits), dnt:asCum(s.deniesPerMinute, p.numDenies),
      hasKills:Array.isArray(s.killEvents), hasDeaths:Array.isArray(s.deathEvents), kl:(s.killEvents || []).filter(e => e && e.time <= TMAX * 60).map(e => [e.time, null]), dl:(s.deathEvents || []).filter(e => e && e.time <= TMAX * 60).map(e => e.time)};
  });
  return {id:sm.id, start:sm.startDateTime, dur:sm.durationSeconds, rw:!!sm.didRadiantWin, parsed:true, src:"stratz", fixedPos:players.every(p => p.pos),
    ga:sm.radiantNetworthLeads || [], xa:sm.radiantExperienceLeads || [], players};
}
/* 把外部来源的比赛挂到列表行上：按账号找到「我」，保证我的位置编号和列表一致 */
function attach(r, m){
  const me = S.acc && m.players.find(p => p.acc && String(p.acc) === String(S.acc));
  if(me && me.slot !== r.slot){ const o = m.players.find(p => p.slot === r.slot); if(o) o.slot = me.slot; me.slot = r.slot; }
  r.m = m; cache[r.id] = m; if(PQ[r.id]){ delete PQ[r.id]; savePQ(); }
}
async function stratzFill(tok){
  if(!S.szUse) return;
  const todo = S.rows.filter(r => !r.m && r.parsed === false && !S.szMiss.has(r.id)).slice(0, 60);
  for(let i = 0; i < todo.length; i += 5){
    if(tok !== S.run) return;
    const batch = todo.slice(i, i + 5);
    setStatus(`正在从 STRATZ 补充数据 ${Math.min(i + 5, todo.length)} / ${todo.length} …`); setBar(i / todo.length);
    let res;
    try{ res = await stratzMatches(batch.map(r => r.id)); }catch(e){ S.szErr = e.message; return; }
    batch.forEach((r, j) => { const m = fromStratz(res[j]); if(m) attach(r, m); else S.szMiss.add(r.id); });
    saveCache(); render();
    if(i + 5 < todo.length) await sleep(800);
  }
  S.szErr = null;
}
function saveSz(){ save(K.sz, {token:szToken(), use:$("szuse").checked}); }
