/* ---------- 视觉组件 ---------- */
const roleKey = (laneId, rad) => laneId === 2 ? "mid" : (laneId === 1) === rad ? "safe" : "off";
const ROLE_CN = {off:"劣势路", mid:"中路", safe:"优势路"};
const ROLES = ["off", "mid", "safe"];
const LANE_OF = (k, rad) => k === "mid" ? 2 : (k === "safe") === rad ? 1 : 3;
const posB = p => p ? `<span class="pos p${p}" title="${p}号位，${POSN[p]}（估算）">${p}号位</span>` : "";
const vPill = v => v ? `<span class="vp v-${v}">${V[v][0]}</span>` : '<span class="vp v-none">无对线</span>';
const scB = s => s == null ? '<span class="mist">—</span>' : `<span class="sc ${s >= 7 ? "s1" : s >= 4.5 ? "s2" : "s3"}">${s.toFixed(1)}</span>`;
const modeName = r => MODES[r.mode] || "其他模式";
const sideB = rad => `<span class="side ${rad ? "r" : "d"}">${rad ? "天辉" : "夜魇"}</span>`;
const pct100 = v => bad(v) ? "—" : Math.round(v * 100) + "%";
function rankHtml(rt, lb){
  if(!rt) return '<span class="rank">未定级</span>';
  const t = Math.floor(rt / 10), s = rt % 10;
  return `<span class="rank r${t}" title="${RANKS[t] || ""}${t < 8 && s ? " " + s + " 星" : ""}">${RANKS[t] || "?"}${t < 8 && s ? `<span class="pips">${"<i></i>".repeat(s)}</span>` : ""}${lb ? `<span class="lb">#${lb}</span>` : ""}</span>`;
}
function ring(v, size){
  if(v == null) return "";
  const r = 15, c = 2 * Math.PI * r, col = v >= 7 ? "#dcaa4a" : v >= 4.5 ? "#e9e4d6" : "#f08a76";
  return `<svg class="ring" viewBox="0 0 36 36" width="${size || 40}" height="${size || 40}" role="img" aria-label="表现评分 ${v.toFixed(1)}"><title>表现评分（0–10）</title>` +
    `<circle cx="18" cy="18" r="${r}" fill="none" stroke="#29404f" stroke-width="3"/>` +
    `<circle cx="18" cy="18" r="${r}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(c * v / 10).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 18 18)"/>` +
    `<text x="18" y="22.5" text-anchor="middle" style="font-family:var(--num);font-size:12px;font-weight:700;fill:${col}">${v.toFixed(1)}</text></svg>`;
}
/* 领先条：我在左、对手在右。v > 0 我领先，从中线向左伸（绿）；v < 0 对手领先，向右伸（红）；scale 为满格对应的值 */
function tug(v, scale, cls, title){
  if(bad(v)) return `<span class="tug ${cls || ""}"></span>`;
  const w = Math.min(1, Math.abs(v) / scale) * 50;
  return `<span class="tug ${cls || ""}"${title ? ` title="${esc(title)}"` : ""}><i class="${v >= 0 ? "pos" : "neg"}" style="width:${w.toFixed(1)}%"></i></span>`;
}
const mini = (v, scale) => bad(v) ? "" : `<span class="mini"><i class="${v >= 0 ? "pos" : "neg"}" style="width:${(Math.min(1, Math.abs(v) / scale) * 50).toFixed(1)}%"></i></span>`;
const rel = (a, b) => bad(a) || bad(b) ? null : (a - b) / Math.max(Math.abs(a), Math.abs(b), 1);

/* 小地图：一律以我方基地在左下角来画 */
const MAPP = {off:"M14,86 L14,24 Q14,14 24,14 L86,14", mid:"M17,83 L83,17", safe:"M14,86 L76,86 Q86,86 86,76 L86,14"};
const MAPT = {off:[48, 25.5], mid:[62, 46], safe:[52, 79]};
const TOWERS = {off:[[7.5,72],[7.5,55],[7.5,38],[38,7.5],[56,7.5],[72,7.5]], mid:[[31.5,77.5],[39,70],[46.5,62.5],[62.5,46.5],[70,39],[77.5,31.5]], safe:[[28,92.5],[45,92.5],[62,92.5],[92.5,62],[92.5,45],[92.5,28]]};
let mapId = 0;
function mapSvg(st, o){
  o = o || {};
  const big = !!o.big, id = "m" + (++mapId);
  let s = `<svg viewBox="-4 -4 108 108" class="map${big ? " big" : ""}${o.intro ? " intro" : ""}" role="img" aria-label="${esc(o.label || "三路对线结果小地图")}">`;
  if(o.label) s += `<title>${esc(o.label)}</title>`;
  if(big){
    s += `<defs><pattern id="${id}t" width="4.6" height="4.6" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="1.2" cy="1.2" r=".7" fill="#2a5263"/></pattern>` +
      `<radialGradient id="${id}a" cx="0" cy="1" r=".95"><stop offset="0" stop-color="#57c99f" stop-opacity=".26"/><stop offset="1" stop-color="#57c99f" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}b" cx="1" cy="0" r=".95"><stop offset="0" stop-color="#e5654e" stop-opacity=".22"/><stop offset="1" stop-color="#e5654e" stop-opacity="0"/></radialGradient>` +
      `<filter id="${id}g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
    s += `<rect x="1" y="1" width="98" height="98" rx="12" fill="#163040" stroke="#2e4d5e" stroke-width=".6"/><rect x="1" y="1" width="98" height="98" rx="12" fill="url(#${id}t)" opacity=".6"/>` +
      `<rect x="1" y="1" width="98" height="98" rx="12" fill="url(#${id}a)"/><rect x="1" y="1" width="98" height="98" rx="12" fill="url(#${id}b)"/>`;
    s += `<path d="M8,19 C28,32 38,44 50,50 S72,68 92,81" class="m-river"/><path d="M8,19 C28,32 38,44 50,50 S72,68 92,81" class="m-river2"/>`;
  }else s += `<rect x="1" y="1" width="98" height="98" rx="16" class="m-ground"/><path d="M8,19 C28,32 38,44 50,50 S72,68 92,81" class="m-river"/>`;
  ROLES.forEach(k => s += `<path d="${MAPP[k]}" class="m-bed"/>`);
  ROLES.forEach((k, i) => { const x = st[k] || {}, c = x.c || "#3a5466", dl = `animation-delay:${(i * .16).toFixed(2)}s`;
    if(big && x.c) s += `<path d="${MAPP[k]}" pathLength="100" class="halo" style="stroke:${c};${dl}"/>`;
    s += `<path d="${MAPP[k]}" pathLength="100" class="ln${x.me ? " me" : ""}" style="stroke:${c};${dl}"/>`; });
  // 对线结果像能量一样沿路流动：占优从我方基地流向对面，劣势反过来
  if(big) ROLES.forEach((k, i) => { const x = st[k] || {}; if(!x.c || !x.dir) return;
    const rv = x.dir < 0 ? " rev" : "", dl = `animation-delay:${(1.1 + i * .55).toFixed(2)}s;animation-duration:${(3.2 + i * .35).toFixed(2)}s`;
    s += `<path d="${MAPP[k]}" pathLength="100" class="flow t${rv}" style="${dl}"/><path d="${MAPP[k]}" pathLength="100" class="flow h${rv}" filter="url(#${id}g)" style="${dl}"/>`; });
  if(big){
    ROLES.forEach((k, li) => TOWERS[k].forEach((p, i) => { const ord = i < 3 ? i : 5 - i;
      s += `<g transform="translate(${p[0]} ${p[1]}) rotate(45)"><rect x="-1.7" y="-1.7" width="3.4" height="3.4" rx=".5" class="tw ${i < 3 ? "a" : "b"}" style="animation-delay:${(.45 + ord * .11 + li * .04).toFixed(2)}s"/></g>`; }));
    s += `<circle cx="14" cy="86" r="7" class="pulse a"/><circle cx="86" cy="14" r="7" class="pulse b"/>`;
    [[14, 86, "m-home"], [86, 14, "m-away"]].forEach(([x, y, c]) => s += `<g transform="translate(${x} ${y}) rotate(45)"><rect x="-6.5" y="-6.5" width="13" height="13" rx="2.4" class="${c}" stroke="#0c161d" stroke-width="1.2"/><rect x="-2.6" y="-2.6" width="5.2" height="5.2" rx="1" fill="#0c161d" opacity=".45"/></g>`);
    ROLES.forEach(k => { const x = st[k]; if(x && x.t) s += `<text x="${MAPT[k][0]}" y="${MAPT[k][1]}" text-anchor="middle" class="m-t">${esc(x.t)}</text>`; });
  }else s += `<circle cx="14" cy="86" r="9" class="m-home"/><circle cx="86" cy="14" r="9" class="m-away"/>`;
  return s + "</svg>";
}
const netColor = net => net == null ? null : net >= .4 ? VCOL.stomp : net >= .12 ? VCOL.win : net <= -.4 ? VCOL.stomped : net <= -.12 ? VCOL.lose : VCOL.draw;
function matchMap(r, big){
  const an = r.an, st = {};
  LANES.forEach(L => { const c = an.lanes[L.id], k = roleKey(L.id, r.rad);
    st[k] = {c:c.verdict ? VCOL[c.verdict] : null, me:an.me.lane === L.id, t:c.verdict ? sign(c.diff) : "", dir:GOODV(c.verdict) ? 1 : BADV(c.verdict) ? -1 : 0}; });
  return mapSvg(st, {big, label:"本场三路对线结果（我方基地在左下）"});
}

/* 五个位置对位的小图：每个位置一根柱子，朝上我方领先，朝下对方领先 */
function posGlyph(pc, mine, o){
  o = o || {};
  const W = o.big ? 220 : 100, H = o.tall ? 250 : o.big ? 170 : 100, pad = o.big ? 14 : 9, bw = (W - pad * 2) / 5, mid = o.tall ? 114 : o.big ? 74 : 44, half = mid - (o.big ? 22 : 8), sc = o.scale || .4;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="pglyph" role="img" aria-label="${esc(o.label || "五个位置的对位结果")}"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${o.big ? 12 : 16}" class="m-ground"/>`;
  for(let k = 1; k <= 5; k++){
    const x = pad + (k - 1) * bw, cx = x + bw / 2;
    if(k === mine) s += `<rect x="${(x + 2).toFixed(1)}" y="5" width="${(bw - 4).toFixed(1)}" height="${H - 10}" rx="5" fill="rgba(220,170,74,.10)" stroke="rgba(220,170,74,.6)"/>`;
  }
  s += `<line x1="${pad}" x2="${W - pad}" y1="${mid}" y2="${mid}" stroke="#4a6577"/>`;
  for(let k = 1; k <= 5; k++){
    const c = pc[k] || {}, x = pad + (k - 1) * bw, cx = x + bw / 2, w = bw * .5;
    const v = c.pct == null ? null : Math.max(-1, Math.min(1, c.pct / sc)), h = v == null ? 0 : Math.max(2.5, Math.abs(v) * half);
    const col = c.col || (c.verdict ? VCOL[c.verdict] : "#3a5466");
    if(v != null) s += `<rect x="${(cx - w / 2).toFixed(1)}" y="${(v >= 0 ? mid - h : mid).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${col}"/>`;
    else s += `<circle cx="${cx.toFixed(1)}" cy="${mid}" r="2" fill="#3a5466"/>`;
    s += `<text x="${cx.toFixed(1)}" y="${H - (o.big ? 12 : 9)}" text-anchor="middle" class="pg-t${k === mine ? " me" : ""}">${k}</text>`;
    if(o.big && c.diff != null) s += `<text x="${cx.toFixed(1)}" y="${(v >= 0 ? mid - h - 5 : mid + h + 12).toFixed(1)}" text-anchor="middle" class="pg-v">${kf(c.diff)}</text>`;
  }
  return s + "</svg>";
}

/* ---------- 图表 ---------- */
let svgId = 0;
function lineSvg(series, o){
  o = o || {};
  const W = o.W || (narrow() ? 330 : 560), H = o.H || 200, pl = 42, pr = 8, pt = 10, pb = 22;
  const n = Math.max(...series.map(s => s.d.length)) - 1;
  if(n < 1) return '<p class="mist">数据不足</p>';
  const mx = Math.max(o.min || 500, ...series.flatMap(s => s.d.map(v => Math.abs(v || 0))));
  const x = t => pl + t / n * (W - pl - pr), y = v => pt + (1 - (v + mx) / (2 * mx)) * (H - pt - pb);
  const id = "c" + (++svgId), step = n > 45 ? 10 : 5;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="${esc(o.label || "")}">`;
  [-mx, -mx / 2, 0, mx / 2, mx].forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v ? "#1f3442" : "#405a6a"}"${v && Math.abs(v) < mx ? ' stroke-dasharray="2 4"' : ""}/>${Math.abs(v) === mx || !v ? `<text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${kf(v)}</text>` : ""}`);
  for(let t = 0; t <= n; t += step) s += `<text x="${x(t)}" y="${H - 5}" text-anchor="middle">${t}′</text>`;
  if(o.band) s += `<rect x="${x(o.band[0]).toFixed(1)}" y="${pt}" width="${(x(o.band[1]) - x(o.band[0])).toFixed(1)}" height="${H - pt - pb}" fill="${o.band[2]}" fill-opacity=".13"/><line x1="${x(o.band[0]).toFixed(1)}" x2="${x(o.band[0]).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="${o.band[2]}" stroke-opacity=".5"/><line x1="${x(o.band[1]).toFixed(1)}" x2="${x(o.band[1]).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="${o.band[2]}" stroke-opacity=".5"/>`;
  if(o.v != null && o.v <= n) s += `<line x1="${x(o.v)}" x2="${x(o.v)}" y1="${pt}" y2="${H - pb}" stroke="#dcaa4a" stroke-opacity=".55" stroke-dasharray="3 3"/>`;
  if(o.fill && series.length === 1){
    const d = series[0].d, pts = d.map((v, t) => x(t).toFixed(1) + "," + y(v || 0).toFixed(1));
    const area = `M${x(0)},${y(0)} L${pts.join(" L")} L${x(d.length - 1)},${y(0)} Z`;
    s += `<defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="${pt}" x2="0" y2="${H - pb}"><stop offset="0" stop-color="#57c99f" stop-opacity=".5"/><stop offset=".5" stop-color="#57c99f" stop-opacity=".04"/><stop offset=".5" stop-color="#e5654e" stop-opacity=".04"/><stop offset="1" stop-color="#e5654e" stop-opacity=".5"/></linearGradient></defs>`;
    s += `<path d="${area}" fill="url(#${id}g)"/>`;
  }
  series.forEach(o2 => s += `<polyline fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke="${o2.c}" points="${o2.d.map((v, t) => x(t).toFixed(1) + "," + y(v || 0).toFixed(1)).join(" ")}"/>`);
  series.forEach(o2 => { const l = o2.d.length - 1; if(l > 0) s += `<circle cx="${x(l).toFixed(1)}" cy="${y(o2.d[l] || 0).toFixed(1)}" r="3" fill="${o2.c}" stroke="#14232d" stroke-width="1.5"/>`; });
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
function trendPane(F){
  const list = F.slice().reverse(), n = list.length, N = n >= 30 ? 10 : n >= 12 ? 5 : 0;
  if(!N) return "";
  const recent = list.slice(-N), before = list.slice(0, -N);
  const chip = (l, a, b, note) => { const d = a != null && b != null ? Math.round(a * 100) - Math.round(b * 100) : null;
    return `<div class="tchip"><span class="l">${l}</span><b class="n">${pct100(a)}</b>${d == null ? "" : `<span class="d ${cls(d)}">${d > 0 ? "▲ " : d < 0 ? "▼ " : ""}${d ? Math.abs(d) + "%" : "持平"}</span>`}<small>${note}</small></div>`; };
  const L = laneRs(list), good = L.filter(r => GOODV(r.an.v)), badL = L.filter(r => BADV(r.an.v));
  const lw = rate(good, r => r.win), lb = rate(badL, r => r.win);
  const chips = chip(`最近 ${N} 场胜率`, rate(recent, r => r.win), rate(before, r => r.win), `之前 ${before.length} 场 ${pct100(rate(before, r => r.win))}`) +
    (L.length >= 5 ? chip(`最近 ${N} 场${MU()}占优`, rate(laneRs(recent), r => GOODV(r.an.v)), rate(laneRs(before), r => GOODV(r.an.v)), `之前 ${pct100(rate(laneRs(before), r => GOODV(r.an.v)))}，按 ${tl(S.T)}`) : "") +
    (false ? `<div class="tchip"><span class="l">${MU()}占优时胜率</span><b class="n up">${pct100(lw)}</b><small>${good.length} 场；${MU()}劣势时 <b class="n down">${pct100(lb)}</b>（${badL.length} 场）</small></div>` : "");
  return `<section class="pane stackp"><header class="ph"><h3>走势</h3><span class="aside">最近 ${N} 场滚动</span></header><div class="tchips">${chips}</div>${rollSvg(list, N)}</section>`;
}
function rollSvg(list, N){
  const W = wideW(), H = narrow() ? 210 : 160, pl = 42, pr = 10, pt = 10, pb = 22, n = list.length;
  const i0 = N - 1, span = Math.max(1, n - 1 - i0);
  const x = i => pl + (i - i0) / span * (W - pl - pr), y = v => pt + (1 - v) * (H - pt - pb);
  const series = [{n:"胜率", c:"#dcaa4a", f:rs => rate(rs, r => r.win)}, {n:MU() + "占优率", c:"#62a8dc", f:rs => { const l = laneRs(rs); return l.length >= Math.min(3, N) ? rate(l, r => GOODV(r.an.v)) : null; }}];
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="滚动胜率和${MU()}占优率">`;
  [0, .5, 1].forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${v === .5 ? "#405a6a" : "#1f3442"}"${v === .5 ? ' stroke-dasharray="4 4"' : ""}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`);
  const md = t => { const d = new Date(t * 1000); return (d.getMonth() + 1) + "/" + d.getDate(); };
  s += `<text x="${pl}" y="${H - 5}">${md(list[i0].start)}</text><text x="${W - pr}" y="${H - 5}" text-anchor="end">${md(list[n - 1].start)}</text>`;
  series.forEach(se => {
    const pts = [];
    for(let i = N - 1; i < n; i++){ const v = se.f(list.slice(i - N + 1, i + 1)); if(v != null) pts.push([i, v]); }
    if(!pts.length) return;
    s += `<polyline fill="none" stroke="${se.c}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(([i, v]) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ")}"/>`;
    const [li, lv] = pts[pts.length - 1];
    s += `<circle cx="${x(li).toFixed(1)}" cy="${y(lv).toFixed(1)}" r="3.4" fill="${se.c}" stroke="#14232d" stroke-width="1.5"><title>${se.n}：最近 ${N} 场 ${Math.round(lv * 100)}%</title></circle>`;
  });
  return s + `</svg><div class="legend">${series.map(se => `<span><i style="background:${se.c}"></i>${se.n}</span>`).join("")}<span>虚线是 50%</span></div>`;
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
function table(key, cols, data, rowAttr){
  const st = S.sort[key];
  if(st){
    const c = cols.find(c => c.k === st.k);
    if(c && c.v) data = data.slice().sort((a, b) => { const x = c.v(a), y = c.v(b);
      if(bad(x) && bad(y)) return 0; if(bad(x)) return 1; if(bad(y)) return -1; return (x < y ? -1 : x > y ? 1 : 0) * st.d; });
  }
  let h = `<div class="sx"><div class="scroll"><table class="t"><thead><tr>${cols.map(c => `<th class="${c.num ? "num " : ""}${c.v ? "sortable" : ""}"${c.v ? ` data-sort="${key}|${c.k}" tabindex="0"` : ""}${st && st.k === c.k ? ` aria-sort="${st.d < 0 ? "descending" : "ascending"}"` : ""}>${c.l}${st && st.k === c.k ? `<span class="arr">${st.d < 0 ? " ↓" : " ↑"}</span>` : ""}</th>`).join("")}</tr></thead><tbody>`;
  data.forEach(d => h += `<tr${rowAttr ? rowAttr(d) : ""}>${cols.map(c => `<td${c.num ? ' class="num"' : ""}>${c.f(d)}</td>`).join("")}</tr>`);
  return h + "</tbody></table></div></div>";
}
/* 表格放不下时右侧渐隐并提示可以左右滑；滑到头就消失 */
function scrollHints(root){
  (root || document).querySelectorAll(".sx").forEach(sx => {
    const sc = sx.firstElementChild; if(!sc) return;
    if(!sx.querySelector(".sxh")) sx.insertAdjacentHTML("beforeend", '<span class="sxh" aria-hidden="true">左右滑动 ›</span>');
    const upd = () => { sx.classList.toggle("more-r", sc.scrollWidth - sc.clientWidth - sc.scrollLeft > 4); sx.classList.toggle("more-l", sc.scrollLeft > 4); };
    upd(); if(!sc.__hint){ sc.__hint = 1; sc.addEventListener("scroll", upd, {passive:true}); }
  });
}
