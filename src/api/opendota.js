/* ---------- 接口 ---------- */
/* ---------- OpenDota 限速：所有请求排成一队，每分钟不超过上限，并参考服务器返回的剩余次数 ---------- */
const RL = {next:0, stamps:[], chain:Promise.resolve()};
const today = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
let USAGE = null;
function usage(){ if(!USAGE || USAGE.d !== today()){ const u = load(K.usage, null); USAGE = u && u.d === today() ? u : {d:today(), n:0, remMin:null, remDay:null}; } return USAGE; }
function rlSlot(){
  const run = async () => {
    const keyed = !!$("key").value.trim(), gap = keyed ? 120 : 1050, budget = keyed ? 1000 : 55;
    let at = Math.max(Date.now(), RL.next);
    RL.stamps = RL.stamps.filter(t => t > at - 60000);
    if(RL.stamps.length >= budget) at = Math.max(at, RL.stamps[RL.stamps.length - budget] + 60000);
    const u = usage();
    if(u.remMin != null && u.remMin <= 2 && RL.stamps.length) at = Math.max(at, RL.stamps[0] + 60000);
    RL.stamps.push(at); RL.next = at + gap;
    const wait = at - Date.now();
    if(wait > 8000) setStatus(`为了不触发 OpenDota 限流，自动放慢，${Math.ceil(wait / 1000)} 秒后继续…`);
    if(wait > 0) await sleep(wait);
  };
  return (RL.chain = RL.chain.then(run, run));
}
async function api(path, opts, tries){
  tries = tries || 0;
  const key = $("key").value.trim();
  const url = API + path + (key ? (path.includes("?") ? "&" : "?") + "api_key=" + encodeURIComponent(key) : "");
  if(usage().remDay != null && usage().remDay <= 0 && !key) throw new Error("今天的 OpenDota 免费请求次数已经用完，明天再来，或在「设置」里填 API Key");
  await rlSlot();
  let r;
  try{ r = await fetch(url, opts); }catch(e){ throw new Error("无法连接 OpenDota，请检查网络"); }
  const u = usage(); u.n++;
  const hv = k => { const v = r.headers && r.headers.get ? r.headers.get(k) : null; return v == null || v === "" || isNaN(+v) ? null : +v; };
  const rm = hv("x-rate-limit-remaining-minute"), rd = hv("x-rate-limit-remaining-day");
  if(rm != null) u.remMin = rm; if(rd != null) u.remDay = rd;
  u.t = Date.now(); save(K.usage, u);
  if(r.status === 429){
    if(tries >= 3) throw new Error("请求过于频繁（OpenDota 限流），请稍后再试");
    const ra = hv("retry-after");
    RL.next = Math.max(RL.next, Date.now() + (ra ? ra * 1000 : 60000));
    setStatus(`触发 OpenDota 限流，${ra || 60} 秒后自动继续…`);
    return api(path, opts, tries + 1);
  }
  if(!r.ok) throw new Error("OpenDota 返回错误 " + r.status);
  return r.json();
}
function normId(raw){
  let s = raw.trim();
  const m = s.match(/(?:players|profiles)\/(\d+)/); if(m) s = m[1];
  if(!/^\d+$/.test(s)) return null;
  if(s.length >= 16) return (BigInt(s) - 76561197960265728n).toString();
  return s;
}

/* 网址里记下玩家、页签和时间点，例如 #123456789/lane/20，分享或收藏后打开就是同一个画面 */
const TABS = ["overview", "matches", "heroes", "pos", "lane", "draft", "peers"];
function syncHash(){
  if(!S.acc) return;
  const h = "#" + S.acc + (S.tab !== "overview" ? "/" + S.tab : "") + (S.T !== 10 || S.tab==="matches" ? "/" + (S.T === ALL ? "all" : S.T) : "");
  if(location.hash !== h) try{ history.replaceState(null, "", h); }catch(e){}
}
function readHash(){
  const parts = (location.hash || "").slice(1).split("/").filter(Boolean);
  if(!parts.length || !/^\d+$/.test(parts[0])) return null;
  if(parts.includes("matches")) S.T=ALL;
  parts.slice(1).forEach(x => { if(TABS.includes(x)) S.tab = x; else if(x === "all") S.T = ALL; else if(+x === 10 || +x === 20) S.T = +x; });
  if(S.tab==="matches") S.matchTime=S.T;
  return parts[0];
}
window.addEventListener("hashchange", () => {
  const prev = {acc:S.acc, tab:S.tab, T:S.T}, id = readHash();
  if(!id) return;
  if(id !== prev.acc){ $("acc").value = id; S.intro = false; run(); }
  else if(S.tab !== prev.tab || S.T !== prev.T) render();
});
/* 最近查看的玩家：方便切换，不用再输入 ID */
function rememberPlayer(id, prof){
  const p = prof && prof.profile, list = load(K.recent, []).filter(x => x.acc !== id);
  list.unshift({acc:id, name:(p && p.personaname) || "", av:(p && p.avatarfull) || "", t:Date.now()});
  save(K.recent, list.slice(0, 8)); recentBar();
}
function recentBar(){
  const list = load(K.recent, []), el = $("recent"); if(!el) return;
  el.innerHTML = list.length ? `<span class="mist">最近查看</span>${list.map(x => `<button type="button" class="rc${x.acc === S.acc ? " on" : ""}" data-acc="${esc(x.acc)}" title="好友 ID ${esc(x.acc)}">${x.av ? `<img src="${esc(x.av)}" alt="" ${HIDE}>` : ""}<span>${esc(x.name || x.acc)}</span></button>`).join("")}<button type="button" class="lnk rcx" data-rcclear="1">清除</button>` : "";
}
/* 按玩家名搜索：OpenDota 的 /search，结果按最近一场比赛的时间排列 */
async function searchPlayers(q){
  const tok = ++S.run; if(pollT){ clearTimeout(pollT); pollT = null; }
  Object.assign(S, {acc:null, rows:[], profile:null, wl:null, peers:null, loading:false});
  $("go").disabled = true; setStatus(`正在搜索名字里有「${q}」的玩家…`);
  $("out").innerHTML = loadingSearchHtml(q);
  let list = [];
  try{ list = await api("/search?q=" + encodeURIComponent(q)); }catch(e){ if(tok === S.run){ $("go").disabled = false; setStatus(e.message, true); render(); } return; }
  if(tok !== S.run) return;
  $("go").disabled = false;
  list = (Array.isArray(list) ? list : []).filter(p => p && p.account_id).sort((a, b) => (b.last_match_time ? Date.parse(b.last_match_time) : 0) - (a.last_match_time ? Date.parse(a.last_match_time) : 0)).slice(0, 30);
  setStatus(list.length ? `找到 ${list.length} 个玩家，点一下查看战绩。名字可能重复，可以按头像和最近一场的时间分辨。` : `没有找到名字里有「${q}」的玩家，换个写法，或者直接输入好友 ID。`, !list.length);
  $("out").innerHTML = `<section class="pane srch"><header class="ph"><h3>名字里有「${esc(q)}」的玩家</h3><span class="aside">公开了比赛数据的玩家</span></header>
    ${list.length ? `<div class="srch-g">${list.map(p => `<button type="button" class="srch-i" data-acc="${p.account_id}">${p.avatarfull ? `<img src="${esc(p.avatarfull)}" alt="" loading="lazy" ${HIDE}>` : '<span class="ph0"></span>'}<span class="nm">${esc(p.personaname || "匿名")}</span><span class="mist">ID ${p.account_id}${p.last_match_time ? "，最近一场 " + ago(Date.parse(p.last_match_time) / 1000) : ""}</span></button>`).join("")}</div>` : `<p class="mist">没有结果。</p>`}</section>`;
}
const loadingSearchHtml = q => `<div class="loading">${mapSvg({}, {big:1})}<p>正在搜索「${esc(q)}」</p></div>`;
