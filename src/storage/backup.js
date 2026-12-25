/* ---------- 本机数据：备份、导入、清除 ---------- */
function cacheInfo(){
  const ids = Object.keys(cache), rp = ids.filter(i => cache[i] && cache[i].src === "replay").length;
  let n = 0; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith("d2t_")) n += k.length + (localStorage.getItem(k) || "").length; } }catch(e){}
  if(idb) try{ n += JSON.stringify(cache).length; }catch(e){}
  $("cacheinfo").textContent = `已缓存 ${ids.length} 场比赛的详细数据${rp ? `（其中 ${rp} 场来自录像）` : ""}，约占 ${Math.max(1, Math.round(n * 2 / 1024)).toLocaleString("en-US")} KB。${idb ? `最多保留 ${CACHE_MAX.toLocaleString("en-US")} 场。` : `这个浏览器只能用小容量存储，最多保留 ${CACHE_MAX_LS} 场。`}`;
}
function exportData(){
  const data = {app:"dota2-tracker", format:1, version:VERSION, exported:new Date().toISOString(),
    matches:cache, parseQueue:PQ, heroesExtra:EXTRA, lastList:load(K.snap, null), form:load(K.form, null), mmr:load(K.mmr,{})};
  const blob = new Blob([JSON.stringify(data)], {type:"application/json"}), d = new Date();
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = `dota2-tracker-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(`已导出 ${Object.keys(cache).length} 场比赛的数据。`);
}
function validBackup(data){
  const record = v => v && typeof v === "object" && !Array.isArray(v);
  const numericKeys = v => record(v) && Object.keys(v).every(k => /^[0-9]+$/.test(k));
  if(data?.app !== "dota2-tracker" || (data.format ?? 1) !== 1 || !numericKeys(data.matches)) return false;
  if(![data.parseQueue, data.heroesExtra].every(v => v == null || numericKeys(v))) return false;
  if(data.mmr!=null && (!numericKeys(data.mmr) || !Object.values(data.mmr).every(rows=>numericKeys(rows) &&
    Object.values(rows).every(v=>record(v) && Number.isSafeInteger(v.change) && Math.abs(v.change)<=1000)))) return false;
  return Object.entries(data.matches).every(([id, match]) =>
    record(match) && [undefined,"opendota","stratz","replay"].includes(match.src) && (match.id == null || String(match.id) === id) &&
    Array.isArray(match.players) && match.players.length > 0 &&
    match.players.every(player => record(player) && Number.isInteger(player.slot) &&
      ["g","x","lht","dnt"].every(key => Array.isArray(player[key]) &&
        player[key].every(n => n === null || Number.isFinite(n)))));
}

async function importData(file){
  if(cacheReady) await cacheReady;
  let data;
  try{ data = JSON.parse(await file.text()); }catch(e){ setStatus("这个文件不是有效的备份：无法读取 JSON", true); return; }
  if(!validBackup(data)){ setStatus("这个文件不是本工具导出的备份", true); return; }
  let added = 0, kept = 0;
  for(const id in data.matches){ const m = data.matches[id];
    if(!m || !Array.isArray(m.players) || !m.players.length) continue;
    if(cache[id]){ kept++; continue; }
    cache[id] = canonicalMatch(m,m.src || "opendota",heroKeyFor); added++; }
  for(const id in data.parseQueue || {}) if(!PQ[id] && !cache[id]) PQ[id] = data.parseQueue[id];
  for(const id in data.heroesExtra || {}) if(!EXTRA[id]) EXTRA[id] = data.heroesExtra[id];
  if(!await saveCache() || !savePQ() || !save(K.extra, EXTRA) ||
     Object.keys(data.matches).some(id => !cache[id])){
    setStatus("备份未能完整保存，请保留原文件并检查存储空间。", true);
    return;
  }
  if(data.mmr){
    const existing=load(K.mmr,{})??{};
    const merged={...existing};
    for(const [acc,records] of Object.entries(data.mmr)) merged[acc]={...records,...existing[acc]};
    if(!save(K.mmr,merged)){setStatus("MMR 记录保存失败",true);return;}
  }
  if(!load(K.form, null) && data.form) save(K.form, data.form);
  const snap = load(K.snap, null), sn = data.lastList;
  if(sn && Array.isArray(sn.list) && (!snap || (snap.acc === sn.acc && (snap.t || 0) < (sn.t || 0)) || (!S.acc && snap.acc !== sn.acc))) save(K.snap, sn);
  let hit = 0; S.rows.forEach(r => { if(!r.m && cache[r.id]){ attach(r, cache[r.id]); hit++; } });
  cacheInfo();
  const msg = `导入了 ${added} 场比赛的详细数据${kept ? `，另有 ${kept} 场本机已经有了` : ""}${hit ? `，当前列表里有 ${hit} 场补上了详细数据` : ""}。`;
  if(!S.acc && !S.loading && sn && sn.acc){ $("acc").value = sn.acc; await run(); setStatus(msg + " " + $("status").textContent); }
  else{ render(); setStatus(msg); }
}
function clearData(){
  if(!confirm("清除本机缓存的比赛数据？\n导入录像得到的数据也会一起删除，需要的话先导出备份。查询设置和 STRATZ token 会保留。")) return;
  try{ [K.cache, K.snap, K.pq, K.extra].forEach(k => localStorage.removeItem(k)); }catch(e){}
  cache = {}; PQ = {}; EXTRA = {}; S.rows.forEach(r => { r.m = null; r.parsed = undefined; });
  if(idb) try{ idb.transaction("matches", "readwrite").objectStore("matches").clear(); idbSaved.clear(); }catch(e){}
  cacheInfo(); setStatus("已清除缓存。");
  if(S.acc && !S.loading) run(); else render();
}
$("dexp").addEventListener("click", exportData);
$("dimp").addEventListener("click", () => $("datafile").click());
$("datafile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if(f) importData(f); });
$("dclr").addEventListener("click", clearData);
