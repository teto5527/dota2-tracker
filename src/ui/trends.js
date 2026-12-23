function trendPane(F){
  const list=overviewMatches(F,2).reverse(), n=list.length;
  if(!n) return "";
  const N=Math.min(n,OVERVIEW_WINDOW), recent=list.slice(-N);
  const before=n===2*OVERVIEW_WINDOW ? list.slice(0,N) : [];
  const chip=(label,now,prior,metric)=>{
    const a=rate(now,metric), b=rate(prior,metric);
    const d=a!=null && b!=null && Math.min(now.length,prior.length)>=Math.ceil(.8*OVERVIEW_WINDOW)
      ? Math.round(a*100)-Math.round(b*100) : null;
    const note=d==null?`<span>有效场次</span> ${now.length}/${N}`:`<span>对比此前 25 场</span> · ${pct100(b)}`;
    return `<div class="tchip"><span class="l">${label}</span><b class="n">${pct100(a)}</b>${d==null?"":`<span class="d ${cls(d)}">${d?((d>0?"▲ ":"▼ ")+Math.abs(d)+" <span>百分点</span>"):"持平"}</span>`}<small>${note}</small></div>`;
  };
  const chips=chip(`最近 ${N} 场胜率`,recent.filter(knownResult),before.filter(knownResult),r=>r.win)+
    (laneRs(recent).length>=3?chip(`最近 ${N} 场${MU()}占优`,laneRs(recent),laneRs(before),r=>GOODV(r.an.v)):"");
  return `<section class="pane stackp"><header class="ph"><h3>走势</h3><span class="aside">${n>N?`最近 ${N} 场滚动 · `:""}${tl(S.T)}</span></header><div class="tchips">${chips}</div>${n>N?rollSvg(list,N):""}</section>`;
}
function rollSvg(list, N){
  const W = wideW(), H = narrow() ? 210 : 160, pl = 42, pr = 10, pt = 10, pb = 22, n = list.length;
  const i0 = N - 1, span = Math.max(1, n - 1 - i0);
  const x = i => pl + (i - i0) / span * (W - pl - pr);
  const series = [{n:"胜率", c:"#dcaa4a", f:rs => rate(rs.filter(knownResult), r => r.win)}, {n:MU() + "占优率", c:"#62a8dc", f:rs => { const l = laneRs(rs); return l.length >= Math.min(3, N) ? rate(l, r => GOODV(r.an.v)) : null; }}];
  for(const se of series){
    const pts = [];
    for(let i = N - 1; i < n; i++){ const v = se.f(list.slice(i - N + 1, i + 1)); if(v != null) pts.push([i, v]); }
    se.points = pts;
  }
  const values = series.flatMap(se => se.points.map(([, v]) => v * 100));
  // Keep 50% visible and allow at least a 20-point range for nearly flat series.
  const low = Math.max(0, Math.floor((Math.min(50, ...values) - 2) / 10) * 10);
  const high = Math.min(100, Math.ceil((Math.max(50, ...values) + 2) / 10) * 10);
  const y = v => pt + (high - v * 100) / (high - low) * (H - pt - pb);
  const ticks = [];
  for(let p = low; p <= high; p += 10){
    if(high - low <= 60 || p === low || p === high || p % 20 === 10) ticks.push(p / 100);
  }
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="滚动胜率和${MU()}占优率">`;
  ticks.forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${v === .5 ? "#405a6a" : "#1f3442"}"${v === .5 ? ' stroke-dasharray="4 4"' : ""}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`);
  const md = t => { const d = new Date(t * 1000); return (d.getMonth() + 1) + "/" + d.getDate(); };
  s += `<text x="${pl}" y="${H - 5}">${md(list[i0].start)}</text><text x="${W - pr}" y="${H - 5}" text-anchor="end">${md(list[n - 1].start)}</text>`;
  series.forEach(se => {
    const pts = se.points;
    if(!pts.length) return;
    s += `<polyline fill="none" stroke="${se.c}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(([i, v]) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ")}"/>`;
    const [li, lv] = pts[pts.length - 1];
    s += `<circle cx="${x(li).toFixed(1)}" cy="${y(lv).toFixed(1)}" r="3.4" fill="${se.c}" stroke="#14232d" stroke-width="1.5"><title>${se.n}：最近 ${N} 场 ${Math.round(lv * 100)}%</title></circle>`;
  });
  return s + `</svg><div class="legend">${series.map(se => `<span><i style="background:${se.c}"></i>${se.n}</span>`).join("")}</div>`;
}
function trendSvg(list){
  const pts = list.filter(r => r.an && r.an.v);
  if(!pts.length) return `<p class="mist">还没有可用的${MU()}数据</p>`;
  const W = wideW(), H = 170, pl = 50, pr = 6, pt = 10, pb = 10;
  const mx = Math.max(500, ...pts.map(r => Math.abs(r.an.u.diff)));
  const bw = (W - pl - pr) / pts.length, y = v => pt + (1 - (v + mx) / (2 * mx)) * (H - pt - pb);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="${MU()}经济差走势">`;
  [-mx, 0, mx].forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? "#1f3442" : "#405a6a"}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${kf(v)}</text>`);
  pts.forEach((r, i) => {
    const v = r.an.u.diff, top = Math.min(y(v), y(0)), hh = Math.max(2, Math.abs(y(v) - y(0)));
    s += `<rect x="${(pl + i * bw + bw * .18).toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1.5, bw * .64).toFixed(1)}" height="${hh.toFixed(1)}" rx="2" fill="${VCOL[r.an.v]}"><title>${esc(hname(r.hero))}：${sign(v)}，${V[r.an.v][0]}，${r.win ? "赢" : "输"}了比赛</title></rect>`;
    s += `<circle cx="${(pl + i * bw + bw / 2).toFixed(1)}" cy="${(v >= 0 ? top - 6 : top + hh + 6).toFixed(1)}" r="2.2" fill="${r.win ? "#57c99f" : "#e5654e"}" opacity=".8"/>`;
  });
  return s + `</svg>${vKey()}<div class="legend"><span><i class="dot w"></i>胜</span><span><i class="dot l"></i>负</span></div>`;
}

/* ---------- 表格（可排序） ---------- */
