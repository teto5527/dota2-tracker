/* ---------- 状态：连输之后、一次打太多把、深夜 ----------
   「一次连打」：上一把结束到下一把开始不到 1 小时。连输、连赢只看同一次连打里的前两把。 */
const RIB_N = 20, CAUSE_N = 20;   // 顶部胜负条、「输赢原因」各看最近几场
const SESSION_GAP = 3600, TILT_RECENT = 2 * 3600;
function sessions(rows){
  const A = rows.filter(r => r.start).slice().sort((a, b) => a.start - b.start), out = [];
  let cur = null;
  A.forEach(r => { const p = cur && cur[cur.length - 1]; if(p && r.start - (p.start + (p.dur || 0)) < SESSION_GAP) cur.push(r); else out.push(cur = [r]); });
  return out;
}
function stateData(F){
  const inF = new Set(F), ss = sessions(S.rows);
  const mk = (k, label, ins, what) => ({k, label, ins, what, rs:[]});
  const by = [mk("s1", "第 1 把"), mk("s2", "第 2 把"), mk("s3", "第 3 把"), mk("s4", "第 4 把起", "一次打到第 4 把以后状态下滑", "一次连打里第 4 把起")];
  const L2 = mk("L2", "连输两把之后", "连输两把后容易上头", "连输两把后接着打的比赛"), W2 = mk("W2", "连赢两把之后"),
    night = mk("night", "凌晨 0–5 点", "凌晨打得更差", "凌晨 0–5 点开的比赛");
  ss.forEach(se => se.forEach((r, i) => {
    if(!inF.has(r)) return;
    by[Math.min(i, 3)].rs.push(r);
    if(i >= 2 && !se[i - 1].win && !se[i - 2].win) L2.rs.push(r);
    if(i >= 2 && se[i - 1].win && se[i - 2].win) W2.rs.push(r);
    if(new Date(r.start * 1000).getHours() < 5) night.rs.push(r);
  }));
  const fin = o => { o.n = o.rs.length; o.w = o.n ? o.rs.filter(r => r.win).length / o.n : null;
    const p = o.rs.filter(r => r.an && r.an.v); o.lg = p.length >= 3 ? p.filter(r => GOODV(r.an.v)).length / p.length : null; return o; };
  const all = F.filter(r => r.start), base = all.length ? all.filter(r => r.win).length / all.length : null;
  const mine = ss.map(se => se.filter(r => inF.has(r)).length).filter(n => n);
  return {base, n:all.length, by:by.map(fin), L2:fin(L2), W2:fin(W2), night:fin(night), ss, nS:mine.length, avgS:mine.length ? all.length / mine.length : 0, multi:mine.filter(n => n >= 2).length};
}
/* 正在上头：同一次连打里刚连输两把（或已经打到第 4 把），而且以往这种时候你明显打得更差 */
function tiltNow(){
  const ss = sessions(S.rows), se = ss[ss.length - 1]; if(!se) return null;
  const last = se[se.length - 1]; if(nowS() - (last.start + (last.dur || 0)) > TILT_RECENT) return null;
  const sd = stateData(S.rows), drop = o => o.n >= 5 && sd.base != null && sd.base - o.w >= .05;
  const pc = v => Math.round(v * 100) + "%";
  let losing = 0; for(let i = se.length - 1; i >= 0 && !se[i].win; i--) losing++;
  if(losing >= 2 && drop(sd.L2)) return {id:last.id, h:`刚刚连输 ${losing} 把`, d:`以往连输两把后接着打，你赢了 ${pc(sd.L2.w)}（${sd.L2.n} 场），平时是 ${pc(sd.base)}。歇一会儿再开？`};
  const s4 = sd.by[3];
  if(se.length >= 4 && drop(s4)) return {id:last.id, h:`这次已经连打 ${se.length} 把`, d:`以往一次打到第 4 把以后，你赢了 ${pc(s4.w)}（${s4.n} 场），平时是 ${pc(sd.base)}。歇一会儿再开？`};
  return null;
}
function stateInsight(F){
  const sd = stateData(F), b = v => `<b class="n">${Math.round(v * 100)}%</b>`;
  const c = sd.base == null ? null : [sd.L2, sd.by[3], sd.night].filter(o => o.n >= 6 && sd.base - o.w >= .1).sort((x, y) => x.w - y.w)[0];
  return c ? {t:"bad", h:c.ins, d:`${c.n} 场${c.what}只赢了 ${b(c.w)}，平时 ${b(sd.base)}`} : null;
}
function tiltHtml(){
  const t = tiltNow(); if(!t || S.tiltX === t.id) return "";
  return `<div class="tilt stackp" role="status"><div><b>${esc(t.h)}</b><p>${esc(t.d)}</p></div><button type="button" class="lnk" data-tiltx="${t.id}">知道了</button></div>`;
}
