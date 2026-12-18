/* ---------- 解析队列：自动向 OpenDota 请求解析，并在后台轮询结果 ---------- */
const REPLAY_DAYS = 14, PARSE_WAIT_MIN = 90, AUTO_MAX = 25;
let PQ = {};   // 比赛编号 -> {t: 提交时间(秒), n: 已轮询次数, next: 下次检查时间(秒), st: 未定义=等待中 | "timeout" | "refused"}
let pollT = null;
const nowS = () => Date.now() / 1000;
const savePQ = () => save(K.pq, PQ);
const isOld = r => nowS() - r.start > REPLAY_DAYS * 86400;
function parseState(r){
  if(r.m) return "done";
  if(r.parsed !== false) return "loading";
  const q = PQ[r.id];
  if(q) return q.st || "wait";
  return isOld(r) ? "expired" : "none";
}
function parseCounts(){
  const c = {done:0, wait:0, expired:0, bad:0, none:0, loading:0};
  S.rows.forEach(r => { const s = parseState(r); c[s === "timeout" || s === "refused" ? "bad" : s]++; });
  return c;
}
// 状态栏只说一句话；有没解析的比赛时，细节由下面的「解析进度」面板展示，避免重复
function parseSummary(){
  const c = parseCounts(), n = S.rows.length, d = new Date(), hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  return `共 ${n} 场，${c.done === n ? "都有详细数据" : c.done + " 场有详细数据"}，${hm} 更新。`;
}
async function submitParse(r){
  try{ await api("/request/" + r.id, {method:"POST"}); PQ[r.id] = {t:nowS(), n:0, next:nowS() + 60}; }
  catch(e){ if(/限流|连接/.test(e.message)) throw e; PQ[r.id] = {t:nowS(), n:0, next:0, st:"refused"}; }
  savePQ();
}
async function autoParse(tok){
  if(!S.auto) return 0;
  const todo = S.rows.filter(r => parseState(r) === "none").slice(0, AUTO_MAX);
  for(let i = 0; i < todo.length; i++){
    if(tok !== S.run) return i;
    setStatus(`正在向 OpenDota 提交解析请求 ${i + 1} / ${todo.length} …`); setBar(i / todo.length);
    try{ await submitParse(todo[i]); }catch(e){ setStatus(e.message, true); return i; }
    if(i % 5 === 4 || i === todo.length - 1) render();
  }
  return todo.length;
}
function schedulePoll(ms){ if(pollT) clearTimeout(pollT); pollT = setTimeout(pollParses, ms == null ? 20000 : ms); }
let polling = false;
async function pollParses(){
  if(pollT){ clearTimeout(pollT); pollT = null; }
  if(polling) return;
  if(S.loading){ schedulePoll(); return; }
  polling = true;
  try{ await pollOnce(); }finally{ polling = false; }
}
async function pollOnce(){
  const tok = S.run, waiting = S.rows.filter(r => !r.m && PQ[r.id] && !PQ[r.id].st);
  if(!waiting.some(r => PQ[r.id].next <= nowS())){ if(waiting.length) schedulePoll(); return; }
  // 用一次比赛列表请求检查所有等待中的比赛，只为已经解析好的比赛再取详情
  let done = new Set();
  try{
    const list = await api("/players/" + S.acc + "/matches?limit=" + $("limit").value + modeQuery() + "&project=match_id&project=version");
    if(Array.isArray(list)) list.forEach(x => { if(x.version != null) done.add(x.match_id); });
  }catch(e){ if(tok === S.run) schedulePoll(60000); return; }
  if(tok !== S.run) return;
  let got = 0;
  for(const r of waiting){
    if(tok !== S.run || S.loading) break;
    const q = PQ[r.id];
    if(done.has(r.id)){ try{ if(await fetchMatch(r)){ delete PQ[r.id]; got++; continue; } }catch(e){ break; } }
    q.n++;
    if(nowS() - q.t > PARSE_WAIT_MIN * 60) q.st = "timeout";
    else q.next = nowS() + Math.min(600, 45 * Math.pow(1.5, q.n));
  }
  if(tok !== S.run) return;
  savePQ(); if(got) saveCache(); render(); setStatus(parseSummary());
  if(S.rows.some(r => !r.m && PQ[r.id] && !PQ[r.id].st)) schedulePoll();
}
async function requestParse(id, btn){
  const r = S.rows.find(x => x.id === id); if(!r) return;
  btn.disabled = true; btn.textContent = "已提交…";
  delete PQ[r.id];
  try{ await submitParse(r); }catch(e){ setStatus(e.message, true); }
  render(); setStatus(parseSummary()); schedulePoll(30000);
}
function cleanPQ(){ const lim = nowS() - 3 * 86400; Object.keys(PQ).forEach(k => { if(!PQ[k] || PQ[k].t < lim) delete PQ[k]; }); savePQ(); }
