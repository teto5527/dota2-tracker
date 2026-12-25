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
