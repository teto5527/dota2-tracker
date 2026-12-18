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
