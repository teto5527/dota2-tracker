function lineSvg(series, o){
  o = o || {};
  const W = o.W || (narrow() ? 330 : 560), H = o.H || 200, pl = 42, pr = 25, pt = 10, pb = 22;
  const n = Math.max(...series.map(s => s.d.length)) - 1;
  if(n < 1 || !series.some(s=>s.d.some(Number.isFinite))) return '<p class="mist">数据不足</p>';
  const mx = Math.max(o.min || 500, ...series.flatMap(s => s.d.map(v => Number.isFinite(v)?Math.abs(v):0)));
  const x = t => pl + t / n * (W - pl - pr), y = v => pt + (1 - (v + mx) / (2 * mx)) * (H - pt - pb);
  const id = "c" + (++svgId), step = n > 45 ? 10 : 5;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="${esc(o.label || "")}">`;
  [-mx, -mx / 2, 0, mx / 2, mx].forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v ? "#1f3442" : "#405a6a"}"${v && Math.abs(v) < mx ? ' stroke-dasharray="2 4"' : ""}/>${Math.abs(v) === mx || !v ? `<text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${kf(v)}</text>` : ""}`);
  for(let t = 0; t <= n; t += step) s += `<text x="${x(t)}" y="${H - 5}" text-anchor="middle">${t} 分钟</text>`;
  if(o.band) s += `<rect x="${x(o.band[0]).toFixed(1)}" y="${pt}" width="${(x(o.band[1]) - x(o.band[0])).toFixed(1)}" height="${H - pt - pb}" fill="${o.band[2]}" fill-opacity=".13"/><line x1="${x(o.band[0]).toFixed(1)}" x2="${x(o.band[0]).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="${o.band[2]}" stroke-opacity=".5"/><line x1="${x(o.band[1]).toFixed(1)}" x2="${x(o.band[1]).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="${o.band[2]}" stroke-opacity=".5"/>`;
  if(o.v != null && o.v <= n) s += `<line x1="${x(o.v)}" x2="${x(o.v)}" y1="${pt}" y2="${H - pb}" stroke="#dcaa4a" stroke-opacity=".55" stroke-dasharray="3 3"/>`;
  if(o.fill && series.length === 1){
    s += `<defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="${pt}" x2="0" y2="${H - pb}"><stop offset="0" stop-color="#57c99f" stop-opacity=".5"/><stop offset=".5" stop-color="#57c99f" stop-opacity=".04"/><stop offset=".5" stop-color="#e5654e" stop-opacity=".04"/><stop offset="1" stop-color="#e5654e" stop-opacity=".5"/></linearGradient></defs>`;
  }
  for(const {d,c} of series){
    let points=[];
    for(let t=0;t<=d.length;t++){
      if(Number.isFinite(d[t])){
        points.push(x(t).toFixed(1)+","+y(d[t]).toFixed(1));
        continue;
      }
      if(!points.length) continue;
      const end=t-1;
      if(points.length>1){
        if(o.fill && series.length===1)
          s+=`<path d="M${x(t-points.length)},${y(0)} L${points.join(" L")} L${x(end)},${y(0)} Z" fill="url(#${id}g)"/>`;
        s+=`<polyline fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke="${c}" points="${points.join(" ")}"/>`;
      }
      s+=`<circle cx="${x(end).toFixed(1)}" cy="${y(d[end]).toFixed(1)}" r="3" fill="${c}" stroke="#14232d" stroke-width="1.5"/>`;
      points=[];
    }
  }
  s += "</svg>";
  if(series.length > 1 || o.note) s += `<div class="legend">${series.length > 1 ? series.map(o2 => `<span><i style="background:${o2.c}"></i>${o2.n}</span>`).join("") : ""}${o.note ? `<span>${o.note}</span>` : ""}</div>`;
  return s;
}
function radarSvg(axes){
  const W = 320, H = 250, cx = 160, cy = 126, R = 86, n = axes.length;
  const pt = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
  const poly = r => axes.map((_, i) => pt(i, r).map(v => v.toFixed(1)).join(",")).join(" ");
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:330px;display:block;margin:0 auto" class="chart" role="img" aria-label="能力雷达图">`;
  [.25, .5, .75, 1].forEach(f => s += `<polygon points="${poly(R * f)}" fill="${f === .5 ? "rgba(255,255,255,.02)" : "none"}" stroke="${f === .5 ? "#3a5466" : "#22394a"}"${f === .5 ? ' stroke-dasharray="3 3"' : ""}/>`);
  axes.forEach((_, i) => { const p = pt(i, R); s += `<line x1="${cx}" y1="${cy}" x2="${p[0].toFixed(1)}" y2="${p[1].toFixed(1)}" stroke="#22394a"/>`; });
  s += `<polygon points="${axes.map((a, i) => pt(i, R * Math.max(.03, a.v || 0)).map(v => v.toFixed(1)).join(",")).join(" ")}" fill="rgba(87,201,159,.22)" stroke="#57c99f" stroke-width="2" stroke-linejoin="round"/>`;
  axes.forEach((a, i) => { const p = pt(i, R * Math.max(.03, a.v || 0)); s += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="#57c99f"/>`; });
  axes.forEach((a, i) => {
    const p = pt(i, R + 20), anc = Math.abs(p[0] - cx) < 5 ? "middle" : p[0] > cx ? "start" : "end";
    s += `<text x="${p[0].toFixed(1)}" y="${(p[1] + 4).toFixed(1)}" text-anchor="${anc}" style="fill:#e9e4d6;font-family:var(--sans);font-size:12px">${a.l} <tspan style="fill:#dcaa4a;font-family:var(--num);font-weight:700">${a.v == null ? "—" : Math.round(a.v * 100)}</tspan></text>`;
  });
  return s + "</svg>";
}
function donut(p, size){
  const r = 38, c = 2 * Math.PI * r, g = p > 0 && p < 1 ? 4 : 0, w = Math.max(0, c * p - g), l = Math.max(0, c * (1 - p) - g);
  return `<svg viewBox="0 0 96 96" width="${size || 104}" height="${size || 104}" role="img" aria-label="胜率 ${Math.round(p * 100)}%" style="flex:none">` +
    `<circle cx="48" cy="48" r="${r}" fill="none" stroke="#0c161d" stroke-width="10"/>` +
    `<circle cx="48" cy="48" r="${r}" fill="none" stroke="#e5654e" stroke-opacity=".8" stroke-width="7" stroke-dasharray="${l.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-(c * p + g / 2)).toFixed(1)}" transform="rotate(-90 48 48)"/>` +
    `<circle cx="48" cy="48" r="${r}" fill="none" stroke="#57c99f" stroke-width="7" stroke-dasharray="${w.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-g / 2).toFixed(1)}" transform="rotate(-90 48 48)"/>` +
    `<text x="48" y="52" text-anchor="middle" style="fill:#e9e4d6;font-family:var(--num);font-size:24px;font-weight:700">${Math.round(p * 100)}<tspan style="font-size:13px;fill:#8ea3ae">%</tspan></text>` +
    `<text x="48" y="66" text-anchor="middle" style="fill:#8ea3ae;font-family:var(--sans);font-size:9.5px">胜率</text></svg>`;
}
function stackBar(counts, tall){
  const tot = VORD.reduce((s, v) => s + (counts[v] || 0), 0);
  if(!tot) return `<span class="stack${tall ? " tall" : ""}"></span>`;
  return `<span class="stack${tall ? " tall" : ""}" role="img" aria-label="${VORD.map(v => V[v][0] + " " + (counts[v] || 0)).join("，")}">${VORD.map(v => counts[v] ? `<i style="width:${(counts[v] / tot * 100).toFixed(2)}%;background:${VCOL[v]}" title="${V[v][0]} ${counts[v]} 场"></i>` : "").join("")}</span>`;
}
const vKey = counts => `<div class="vkey">${VORD.map(v => `<span><i style="background:${VCOL[v]}"></i>${V[v][0]} ${counts ? counts[v] || 0 : ""}</span>`).join("")}</div>`;
/* 走势：最近 N 场的滚动胜率和对线占优率 */
const narrow = () => (window.innerWidth || 1200) < 700;
const wideW = () => narrow() ? 330 : 1100;
const rate = (rs, f) => rs.length ? rs.filter(f).length / rs.length : null;
const laneRs = rs => rs.filter(r => r.an && r.an.v);
