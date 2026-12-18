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
