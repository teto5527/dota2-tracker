/* ---------- 幽灵配速：和平时的自己比 ----------
   参照线 = 你同英雄其他各局每分钟经济的中位数；同英雄不到 3 场时改用同位置（至少 4 场）。 */
const median = a => { a = a.filter(x => !bad(x)).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
let GHOST = {key:"", map:new Map()};
function ghostOf(r){
  const me = r.an && r.an.me; if(!me || !me.g || me.g.length < 6) return null;
  const key = S.acc + "|" + S.rows.filter(x => x.m).length; if(GHOST.key !== key) GHOST = {key, map:new Map()};
  if(GHOST.map.has(r.id)) return GHOST.map.get(r.id);
  const pool = f => S.rows.filter(x => x !== r && x.m && x.an && x.an.me && x.an.me.g && x.an.me.g.length > 5 && f(x));
  let ref = pool(x => x.hero === r.hero), label = `你平时的${hname(r.hero)}`;
  if(ref.length < 3){ ref = me.pos ? pool(x => x.an.me.pos === me.pos) : []; label = `你平时打 ${me.pos} 号位`; if(ref.length < 4) ref = []; }
  let out = null;
  if(ref.length){
    const g = []; for(let t = 0; t < Math.min(me.g.length, 61); t++){ const v = ref.map(x => x.an.me.g[t]).filter(v => v != null); g.push(v.length >= 3 ? median(v) : null); }
    out = {g, label, n:ref.length};
  }
  GHOST.map.set(r.id, out); return out;
}
function paceAt(r, t){
  const gh = ghostOf(r), me = r.an && r.an.me;
  if(!gh || !me || me.g[t] == null || !gh.g[t]) return null;
  return me.g[t] / gh.g[t] - 1;
}
const paceT = () => laneMode() ? 10 : 20;
const paceWord = v => `比平时${v >= 0 ? "快" : "慢"} ${Math.round(Math.abs(v) * 100)}%`;
function ghostBlock(r){
  const gh = ghostOf(r), me = r.an.me; if(!gh) return "";
  const n = Math.min(me.g.length - 1, gh.g.length - 1, 60); if(n < 5) return "";
  const d = []; for(let t = 0; t <= n; t++) d.push(gh.g[t] == null || me.g[t] == null ? null : me.g[t] - gh.g[t]);
  while(d.length && d[d.length - 1] == null) d.pop();
  if(d.length < 6) return "";
  const at10 = paceAt(r, 10), at20 = paceAt(r, 20), parts = [];
  if(at10 != null) parts.push(`10 分钟${paceWord(at10)}`); if(at20 != null) parts.push(`20 分钟${paceWord(at20)}`);
  // 从哪一分钟开始掉队 / 反超
  let cross = null; for(let t = 6; t < d.length; t++) if(d[t] != null && d[t - 1] != null && Math.sign(d[t]) !== Math.sign(d[t - 1]) && d[t] !== 0){ cross = {t, up:d[t] > 0}; }
  return `<div class="duo ghost"><div class="duo-h"><h4>和平时的你比</h4><span class="mist">参照：${esc(gh.label)}，${gh.n} 场每分钟经济的中位数</span></div>
    ${parts.length ? `<p class="duo-sum">${parts.join("，")}${cross ? `；第 ${cross.t} 分钟起${cross.up ? "反超" : "落后于"}平时` : ""}。</p>` : ""}
    ${lineSvg([{n:"这一局减平时", c:"#dcaa4a", d:d.map(v => v == null ? 0 : v)}], {fill:1, min:300, v:S.T === ALL ? null : S.T, label:"这一局和平时的经济差", note:"向上为比平时快"})}</div>`;
}
/* 曲线里三路的颜色：避开经济（金）、经验（蓝）和胜负（绿红） */
const LANECOL = {off:"#f08cc8", mid:"#b48cf0", safe:"#5fd0d6"};
/* 分享：单场战报文字、比赛列表 CSV */
const canShare = () => !!navigator.share && window.matchMedia && matchMedia("(pointer:coarse)").matches;
const dateCN = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const nz = v => v == null || isNaN(v) ? "—" : fmt(v);
function reportText(r){
  const an = r.an, m = r.m, me = an.me, op = an.opp, T = S.T, L = [];
  L.push(`Dota 2 比赛 ${r.id}：${r.win ? "胜" : "负"}，${dur(r.dur)}，${modeName(r)}，${dateCN(r.start)}`);
  const lane = me.lane >= 1 && me.lane <= 3 ? "，" + ROLE_CN[roleKey(me.lane, r.rad)] : "";
  L.push(`我：${hname(me.hero)}，${me.pos ? me.pos + " 号位" : "位置未知"}${lane}，${me.k}/${me.d}/${me.a}，GPM ${nz(me.gpm)}，XPM ${nz(me.xpm)}${an.score != null ? "，表现评分 " + an.score.toFixed(1) : ""}`);
  if(an.u) L.push(`${tl(T)}${MU()}：${V[an.v][0]}，经济差 ${sign(an.u.diff)}，经验差 ${sign(an.u.xdiff)}`);
  if(op) L.push(`对位 ${hname(op.hero)}（${op.pos ? op.pos + " 号位" : "位置未知"}）：${tl(T)}经济 ${nz(vG(m, me, T))} 对 ${nz(vG(m, op, T))}，经验 ${nz(vX(m, me, T))} 对 ${nz(vX(m, op, T))}，正补 ${nz(vLH(m, me, T))} 对 ${nz(vLH(m, op, T))}`);
  if(laneMode()) L.push(`三路 ${T} 分钟：` + ROLES.map(k => { const c = an.lanes[LANE_OF(k, r.rad)]; return ROLE_CN[k] + " " + (c && c.verdict ? V[c.verdict][0] + " " + sign(c.diff) : "—"); }).join("；"));
  else L.push(`五个位置 ${tl(T)}：` + [1, 2, 3, 4, 5].map(k => { const c = an.pc[k]; return k + " 号位 " + (c && c.verdict ? V[c.verdict][0] + " " + sign(c.diff) : "—"); }).join("；"));
  const why = matchWhy(r); if(why.length) L.push(`${r.win ? "赢在" : "输在"}：${why.join("；")}`);
  L.push(`全队${T === ALL ? "" : " "}${tl(T)}经济差 ${sign(an.teamG)}，参战率 ${an.kp == null ? "—" : Math.round(an.kp * 100) + "%"}`);
  L.push(`https://www.opendota.com/matches/${r.id}`);
  return L.join("\n");
}
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); return true; }catch(e){}
  try{ const a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; }catch(e){ return false; }
}
async function shareReport(btn){
  const r = S.rows.find(x => String(x.id) === btn.dataset.copy); if(!r || !r.an) return;
  const t = reportText(r);
  if(canShare()){ try{ await navigator.share({title:"Dota 2 比赛 " + r.id, text:t}); return; }catch(e){ if(e && e.name === "AbortError") return; } }
  const ok = await copyText(t), sel = `[data-copy="${r.id}"]`;
  if(!ok){ setStatus("浏览器不允许复制，请换个浏览器再试", true); return; }
  S.copied = r.id; document.querySelectorAll(sel).forEach(b => b.textContent = "已复制");
  clearTimeout(shareReport.t);
  shareReport.t = setTimeout(() => { S.copied = null; document.querySelectorAll(sel).forEach(b => b.textContent = canShare() ? "分享战报" : "复制战报"); }, 1800);
}
function csvExport(F){
  const T = S.T, q = v => { const x = v == null || (typeof v === "number" && isNaN(v)) ? "" : String(v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  const head = ["比赛编号", "日期", "英雄", "结果", "时长（分钟）", "模式", "击杀", "死亡", "助攻", "GPM", "XPM", "正补", "反补", "位置", "分路",
    `${tlb(T)}经济`, `${tlb(T)}经验`, `${tlb(T)}正补`, `${MU()}结果`, `${MU()}经济差`, "对位英雄", "对位经济差", "对位经验差", "表现评分", "数据来源"];
  const rows = F.map(r => { const an = r.an, m = r.m, me = an && an.me, op = an && an.opp;
    return [r.id, dateCN(r.start), hname(r.hero), r.win ? "胜" : "负", Math.round(r.dur / 6) / 10, modeName(r), r.k, r.d, r.a, r.gpm, r.xpm, r.lh, r.dn,
      me && me.pos ? me.pos : "", me && me.lane >= 1 && me.lane <= 3 ? ROLE_CN[roleKey(me.lane, r.rad)] : "",
      me ? vG(m, me, T) : "", me ? vX(m, me, T) : "", me ? vLH(m, me, T) : "", an && an.v ? V[an.v][0] : "", an && an.u ? Math.round(an.u.diff) : "",
      op ? hname(op.hero) : "", an && an.oppG != null ? Math.round(an.oppG) : "", an && an.oppX != null ? Math.round(an.oppX) : "",
      an && an.score != null ? an.score : "", m ? ({stratz:"STRATZ", replay:"本地录像"})[m.src] || "OpenDota" : "未解析"]; });
  const text = "\uFEFF" + [head].concat(rows).map(x => x.map(q).join(",")).join("\r\n");
  const a = document.createElement("a"), d = new Date();
  a.href = URL.createObjectURL(new Blob([text], {type:"text/csv;charset=utf-8"}));
  a.download = `dota2-matches-${S.acc || "export"}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(`已导出 ${F.length} 场比赛（${tl(T)}的数据）。`);
}
