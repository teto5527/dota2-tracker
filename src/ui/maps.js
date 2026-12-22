/* ---------- 视觉组件 ---------- */
const roleKey = (laneId, rad) => laneId === 2 ? "mid" : (laneId === 1) === rad ? "safe" : "off";
const ROLE_CN = {off:"劣势路", mid:"中路", safe:"优势路"};
const ROLES = ["off", "mid", "safe"];
const LANE_OF = (k, rad) => k === "mid" ? 2 : (k === "safe") === rad ? 1 : 3;
const posB = p => p ? `<span class="pos pos-badge p${p}" title="${p}号位，${POSN[p]}（估算）">${p}号位</span>` : "";
const vPill = v => v ? `<span class="vp v-${v}">${V[v][0]}</span>` : '<span class="vp v-none">无对线</span>';
// Use the displayed 0–10 value. This palette never assigns MVP or liability.
function ratingTone(score){
  if(!Number.isFinite(score)) return "missing";
  const v=Number(score.toFixed(1));
  return v>=9?"gold":v>=8?"green":v>=7?"teal":v>=5?"neutral":v>=4?"amber":"red";
}
const scB = s => !Number.isFinite(s) ? '<span class="mist">—</span>' :
  `<span class="sc" data-rating="${ratingTone(s)}" title="表现评分（0–10）">${s.toFixed(1)}</span>`;
const modeName = r => MODES[r.mode] || "其他模式";
const sideB = rad => `<span class="side ${rad ? "r" : "d"}">${rad ? "天辉" : "夜魇"}</span>`;
const pct100 = v => bad(v) ? "—" : Math.round(v * 100) + "%";
function rankHtml(rt, lb){
  if(!rt) return '<span class="rank">未定级</span>';
  const t = Math.floor(rt / 10), s = rt % 10;
  return `<span class="rank r${t}" title="${RANKS[t] || ""}${t < 8 && s ? " " + s + " 星" : ""}">${RANKS[t] || "?"}${t < 8 && s ? `<span class="pips">${"<i></i>".repeat(s)}</span>` : ""}${lb ? `<span class="lb">#${lb}</span>` : ""}</span>`;
}
function ring(v, size){
  if(!Number.isFinite(v)) return "";
  const r = 15, c = 2 * Math.PI * r, col = "currentColor";
  return `<svg class="ring" data-rating="${ratingTone(v)}" viewBox="0 0 36 36" width="${size || 40}" height="${size || 40}" role="img" aria-label="表现评分 ${v.toFixed(1)}"><title>表现评分（0–10）</title>` +
    `<circle cx="18" cy="18" r="${r}" fill="none" stroke="var(--edge)" stroke-width="3"/>` +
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
  const mine=ROLES.find(k=>st[k]?.me);
  const label="本场三路对线结果（我方基地在左下）"+(!big && mine?" · "+ROLE_CN[mine]:"");
  return mapSvg(st, {big, label});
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
