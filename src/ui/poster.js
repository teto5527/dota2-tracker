/* ---------- 战报海报：用 canvas 画一张 1080×1440 的竖图，可保存或分享 ---------- */
const PF = {num:'"Saira Condensed","Bahnschrift SemiCondensed","Arial Narrow",sans-serif', cn:'-apple-system,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif'};
function loadImg(src){ return new Promise(ok => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = () => ok(null); setTimeout(() => ok(null), 3000); im.src = src; }); }
function rrect(c, x, y, w, h, r){ c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function ptext(c, t, x, y, size, o){ o = o || {}; c.font = `${o.w || 400} ${size}px ${o.num ? PF.num : PF.cn}`; c.fillStyle = o.c || "#e9e4d6"; c.textAlign = o.a || "left"; c.textBaseline = o.b || "alphabetic"; c.fillText(t, x, y); return c.measureText(t).width; }
function pmap(c, x, y, size, st){
  c.save(); c.translate(x, y); c.scale(size / 108, size / 108); c.translate(4, 4);
  rrect(c, 1, 1, 98, 98, 12); c.fillStyle = "#163040"; c.fill(); c.lineWidth = .6; c.strokeStyle = "#2e4d5e"; c.stroke();
  [[0, 100, "87,201,159", .26], [100, 0, "229,101,78", .22]].forEach(([gx, gy, col, a]) => { const g = c.createRadialGradient(gx, gy, 0, gx, gy, 95); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.save(); rrect(c, 1, 1, 98, 98, 12); c.clip(); c.fillStyle = g; c.fillRect(0, 0, 100, 100); c.restore(); });
  c.lineCap = "round"; c.lineJoin = "round";
  const river = new Path2D("M8,19 C28,32 38,44 50,50 S72,68 92,81"); c.globalAlpha = .7; c.strokeStyle = "#234d66"; c.lineWidth = 8; c.stroke(river); c.globalAlpha = 1;
  ROLES.forEach(k => { c.strokeStyle = "#0d1a22"; c.lineWidth = 9; c.stroke(new Path2D(MAPP[k])); });
  ROLES.forEach(k => { const v = st[k] || {}; c.save(); c.strokeStyle = v.c || "#3a5466"; c.lineWidth = v.me ? 7.5 : 5; if(v.c){ c.shadowColor = v.c; c.shadowBlur = 6; } c.stroke(new Path2D(MAPP[k])); c.restore(); });
  ROLES.forEach(k => TOWERS[k].forEach((p, i) => { c.save(); c.translate(p[0], p[1]); c.rotate(Math.PI / 4); c.fillStyle = i < 3 ? "#3aa883" : "#c9533f"; c.strokeStyle = "#0c161d"; c.lineWidth = .8; rrect(c, -1.7, -1.7, 3.4, 3.4, .5); c.fill(); c.stroke(); c.restore(); }));
  [[14, 86, "#2e9c74"], [86, 14, "#b9402c"]].forEach(([bx, by, col]) => { c.save(); c.translate(bx, by); c.rotate(Math.PI / 4); c.fillStyle = col; c.strokeStyle = "#0c161d"; c.lineWidth = 1.2; rrect(c, -6.5, -6.5, 13, 13, 2.4); c.fill(); c.stroke(); c.fillStyle = "rgba(12,22,29,.45)"; rrect(c, -2.6, -2.6, 5.2, 5.2, 1); c.fill(); c.restore(); });
  ROLES.forEach(k => { const v = st[k]; if(!v || !v.t) return; c.font = `700 7px ${PF.num}`; c.textAlign = "center"; c.lineWidth = 2.6; c.strokeStyle = "#0d1a22"; c.strokeText(v.t, MAPT[k][0], MAPT[k][1]); c.fillStyle = "#e9e4d6"; c.fillText(v.t, MAPT[k][0], MAPT[k][1]); });
  c.restore();
}
async function drawPoster(r){
  const cv = document.createElement("canvas"), W = 1080, H = 1440; cv.width = W; cv.height = H;
  const c = cv.getContext && cv.getContext("2d"); if(!c) throw new Error("这个浏览器不支持生成图片");
  try{ if(document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, sleep(1500)]); }catch(e){}
  const an = r.an, m = r.m, me = an.me, op = an.opp, T = S.T, P = 72, win = r.win, acc = win ? "87,201,159" : "229,101,78", accH = win ? "#57c99f" : "#e5654e";
  // 背景
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#14252f"); bg.addColorStop(1, "#0b151c"); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(170, 250, 0, 170, 250, 760); glow.addColorStop(0, `rgba(${acc},.22)`); glow.addColorStop(1, `rgba(${acc},0)`); c.fillStyle = glow; c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(255,255,255,.035)"; for(let yy = 12; yy < H; yy += 22) for(let xx = (yy / 22 % 2) * 11 + 6; xx < W; xx += 22){ c.beginPath(); c.arc(xx, yy, 1.3, 0, 7); c.fill(); }
  // 页眉
  pmap(c, P, 58, 46, {off:{c:"#8fcdb2"}, mid:{c:"#e5654e"}, safe:{c:"#57c99f"}});
  ptext(c, "Dota 2 战绩追踪", P + 60, 90, 26, {w:600}); ptext(c, `${dateCN(r.start)}，比赛 ${r.id}`, W - P, 90, 24, {a:"right", c:"#8ea3ae"});
  // 胜负 + 英雄
  ptext(c, win ? "胜" : "负", P - 8, 380, 230, {w:800, c:accH});
  const hx = P + 270, hero_ = hero(me.hero), img = hero_[2] ? await loadImg(CDN + "heroes/" + hero_[2] + ".png") : null;
  c.save(); rrect(c, hx, 196, 192, 108, 14); c.clip();
  if(img){ c.drawImage(img, hx, 196, 192, 108); } else { c.fillStyle = "#1c303d"; c.fillRect(hx, 196, 192, 108); ptext(c, hname(me.hero).slice(0, 1), hx + 96, 266, 56, {w:700, a:"center", c:"#dcaa4a"}); }
  c.restore(); c.strokeStyle = "rgba(233,228,214,.18)"; c.lineWidth = 2; rrect(c, hx, 196, 192, 108, 14); c.stroke();
  ptext(c, hname(me.hero), hx + 216, 246, 56, {w:700});
  const lane = me.lane >= 1 && me.lane <= 3 ? ROLE_CN[roleKey(me.lane, r.rad)] : "";
  ptext(c, [me.pos ? me.pos + " 号位" : "", lane, (r.rad ? "天辉" : "夜魇")].filter(Boolean).join("，"), hx + 218, 292, 26, {c:"#8ea3ae"});
  let kx = hx; c.textBaseline = "alphabetic";
  [[me.k, "#e9e4d6"], [" / ", "#5d7381"], [me.d, "#e5654e"], [" / ", "#5d7381"], [me.a, "#e9e4d6"]].forEach(([t, col]) => kx += ptext(c, String(t), kx, 400, 84, {w:700, num:1, c:col}));
  ptext(c, `时长 ${dur(r.dur)}，${modeName(r)}${an.score != null ? `，评分 ${an.score.toFixed(1)}` : ""}`, kx + 26, 392, 26, {c:"#8ea3ae"});
  // 小地图 + 三路 / 五个位置
  const my = 452, ms = 400;
  const st = {}; LANES.forEach(L => { const cc = an.lanes[L.id], k = roleKey(L.id, r.rad); st[k] = {c:cc.verdict ? VCOL[cc.verdict] : null, me:me.lane === L.id, t:cc.verdict ? sign(cc.diff) : ""}; });
  c.save(); c.shadowColor = "rgba(0,0,0,.5)"; c.shadowBlur = 40; c.shadowOffsetY = 18; c.fillStyle = "#163040"; rrect(c, P + 12, my + 12, ms - 24, ms - 24, 40); c.fill(); c.restore();
  pmap(c, P, my, ms, st);
  const rx = P + ms + 50, rw = W - P - rx;
  ptext(c, laneMode() ? `三路对线，${T} 分钟` : `五个位置对位，${tl(T)}`, rx, my + 34, 28, {w:600, c:"#8ea3ae"});
  const rows = laneMode() ? ROLES.map(k => { const cc = an.lanes[LANE_OF(k, r.rad)]; return {l:ROLE_CN[k], v:cc && cc.verdict, d:cc ? cc.diff : null, me:me.lane === LANE_OF(k, r.rad)}; }).reverse()
    : [1, 2, 3, 4, 5].map(k => { const cc = an.pc[k]; return {l:k + " 号位", v:cc && cc.verdict, d:cc ? cc.diff : null, me:me.pos === k}; });
  const lm = laneMode(), rh = lm ? 108 : 64;
  rows.forEach((o, i) => {
    const yy = my + 62 + i * rh, col = o.v ? VCOL[o.v] : "#71838e";
    if(o.me){ c.fillStyle = "rgba(220,170,74,.10)"; rrect(c, rx - 18, yy - 6, rw + 18, rh - 8, 14); c.fill(); }
    const nw = ptext(c, o.l + (o.me ? "（我）" : ""), rx, yy + 36, lm ? 30 : 28, {w:600, c:o.me ? "#dcaa4a" : "#e9e4d6"});
    if(o.v){ c.font = `700 21px ${PF.cn}`; const pw = c.measureText(V[o.v][0]).width + 26, px = lm ? rx : rx + nw + 14, py = lm ? yy + 50 : yy + 11;
      c.fillStyle = col; rrect(c, px, py, pw, 34, 17); c.fill(); ptext(c, V[o.v][0], px + pw / 2, py + 24, 21, {w:700, a:"center", c:"#0d1a22"}); }
    ptext(c, o.d == null || !o.v ? "—" : sign(o.d), W - P, lm ? yy + 76 : yy + 40, lm ? 60 : 44, {w:700, num:1, a:"right", c:col});
  });
  // 我和对位
  let y2 = my + ms + 62;
  if(op){
    ptext(c, `我和对位 ${hname(op.hero)}（${op.pos ? op.pos + " 号位" : "位置未知"}），${tl(T)}`, P, y2, 30, {w:600});
    const items = [["经济", vG(m, me, T), vG(m, op, T)], ["经验", vX(m, me, T), vX(m, op, T)], ["正补", vLH(m, me, T), vLH(m, op, T)]];
    items.forEach(([l, a, b], i) => {
      const yy = y2 + 30 + i * 58, cx = W / 2, bw = 230;
      ptext(c, l, cx, yy + 30, 24, {a:"center", c:"#8ea3ae"});
      ptext(c, a == null ? "—" : fmt(a), P, yy + 34, 40, {w:700, num:1});
      ptext(c, b == null ? "—" : fmt(b), W - P, yy + 34, 40, {w:700, num:1, a:"right", c:"#8ea3ae"});
      if(a != null && b != null){ const mx = Math.max(1, a, b), la = Math.max(12, bw * a / mx), lb = Math.max(12, bw * b / mx);
        c.fillStyle = "#22394a"; rrect(c, cx - 60 - bw, yy + 14, bw, 12, 6); c.fill(); rrect(c, cx + 60, yy + 14, bw, 12, 6); c.fill();
        c.fillStyle = a >= b ? "#57c99f" : "#8ea3ae"; rrect(c, cx - 60 - la, yy + 14, la, 12, 6); c.fill();
        c.fillStyle = b > a ? "#e5654e" : "#5d7381"; rrect(c, cx + 60, yy + 14, lb, 12, 6); c.fill(); }
    });
    y2 += 30 + 3 * 58 + 58;
    // 经济差曲线
    const n = Math.min(TMAX, Math.min(me.g.length, op.g.length) - 1);
    if(n >= 2){
      const gd = []; for(let t = 0; t <= n; t++) gd.push(at(me.g, t) - at(op.g, t));
      const ch = 110, mx = Math.max(500, ...gd.map(Math.abs)), X = t => P + t / n * (W - 2 * P - 150), Y = v => y2 + ch / 2 - v / mx * (ch / 2 - 8);
      ptext(c, `前 ${n} 分钟经济差（我减对位）`, P, y2 - 10, 22, {c:"#8ea3ae"});
      c.strokeStyle = "#2a4252"; c.lineWidth = 2; c.beginPath(); c.moveTo(P, Y(0)); c.lineTo(X(n), Y(0)); c.stroke();
      const grad = c.createLinearGradient(0, y2, 0, y2 + ch); grad.addColorStop(0, "rgba(87,201,159,.45)"); grad.addColorStop(.5, "rgba(87,201,159,.03)"); grad.addColorStop(.5, "rgba(229,101,78,.03)"); grad.addColorStop(1, "rgba(229,101,78,.45)");
      c.beginPath(); c.moveTo(X(0), Y(0)); gd.forEach((v, t) => c.lineTo(X(t), Y(v))); c.lineTo(X(n), Y(0)); c.closePath(); c.fillStyle = grad; c.fill();
      c.beginPath(); gd.forEach((v, t) => t ? c.lineTo(X(t), Y(v)) : c.moveTo(X(t), Y(v))); c.strokeStyle = "#e9e4d6"; c.lineWidth = 3.5; c.lineJoin = "round"; c.stroke();
      c.fillStyle = gd[n] >= 0 ? "#57c99f" : "#e5654e"; c.beginPath(); c.arc(X(n), Y(gd[n]), 8, 0, 7); c.fill();
      ptext(c, sign(gd[n]), W - P, Y(gd[n]) + 13, 40, {w:700, num:1, a:"right", c:gd[n] >= 0 ? "#57c99f" : "#e5654e"});
    }
  }
  const why = matchWhy(r);
  if(why.length){ c.font = `400 22px ${PF.cn}`; let t = why.join("；"); while(c.measureText(t).width > W - 2 * P - 90 && t.length > 4) t = t.slice(0, -1);
    const bw2 = ptext(c, r.win ? "赢在" : "输在", P, H - 116, 22, {w:700, c:accH}); ptext(c, t === why.join("；") ? t : t + "…", P + bw2 + 14, H - 116, 22, {c:"#c9d2d4"}); }
  // 页脚
  c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(P, H - 96, W - 2 * P, 2);
  ptext(c, `数据来自 ${({stratz:"STRATZ", replay:"本地录像"})[m.src] || "OpenDota"}`, P, H - 50, 24, {c:"#8ea3ae"});
  ptext(c, "teto5527.github.io/dota2-tracker", W - P, H - 50, 24, {a:"right", c:"#8ea3ae"});
  return cv;
}
async function showPoster(btn){
  const r = S.rows.find(x => String(x.id) === btn.dataset.poster); if(!r || !r.an) return;
  openPoster(btn, () => drawPoster(r), `dota2-${r.id}.png`, "Dota 2 比赛 " + r.id, () => reportText(r));
}
async function openPoster(btn, draw, name, title, textFn){
  const old = btn.innerHTML; btn.textContent = "正在生成…"; btn.disabled = true;
  let cv;
  try{ cv = await draw(); }catch(e){ setStatus(e.message || "生成海报失败", true); btn.innerHTML = old; btn.disabled = false; return; }
  btn.innerHTML = old; btn.disabled = false;
  let url; try{ url = cv.toDataURL("image/png"); }catch(e){ setStatus("生成海报失败：图片被浏览器拦截", true); return; }
  const r = {id:title};
  const ov = document.createElement("div"); ov.id = "poster"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "战报海报");
  ov.innerHTML = `<div class="pst-in"><img src="${url}" alt="${esc(title)} 的海报"><div class="pst-bar"><span class="mist">手机上也可以长按图片保存</span><a class="btn sm" href="${url}" download="${name}">保存图片</a>${navigator.share ? '<button type="button" class="btn sm ghost" id="pstshare">分享</button>' : ""}<button type="button" class="x" id="pstx" aria-label="关闭">×</button></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener("keydown", esc_); };
  const esc_ = e => { if(e.key === "Escape") close(); };
  document.addEventListener("keydown", esc_);
  ov.addEventListener("click", e => { if(e.target === ov) close(); });
  $("pstx").onclick = close;
  if($("pstshare")) $("pstshare").onclick = async () => {
    try{ const blob = await (await fetch(url)).blob(), f = new File([blob], name, {type:"image/png"});
      if(navigator.canShare && navigator.canShare({files:[f]})) await navigator.share({files:[f], title});
      else await navigator.share({title, text:textFn()}); }catch(e){}
  };
}
/* 个人战绩海报：最近这些比赛的总览 */
async function drawCard(){
  const cv = document.createElement("canvas"), W = 1080, H = 1440; cv.width = W; cv.height = H;
  const c = cv.getContext && cv.getContext("2d"); if(!c) throw new Error("这个浏览器不支持生成图片");
  try{ if(document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, sleep(1500)]); }catch(e){}
  const F = filtered(), A = agg(F), P = 72, T = S.T, pr = S.profile || {}, pf = pr.profile || {};
  const name = pf.personaname || "玩家 " + S.acc, wrate = A.n ? A.w / A.n : 0;
  const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#152733"); bg.addColorStop(1, "#0a141a"); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  [[940, 180, "220,170,74", .16, 620], [120, 1300, "87,201,159", .14, 700]].forEach(([x, y, col, a, rr]) => { const g = c.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(0, 0, W, H); });
  c.strokeStyle = "rgba(255,255,255,.035)"; c.lineWidth = 1; for(let i = -H; i < W; i += 26){ c.beginPath(); c.moveTo(i, 0); c.lineTo(i + H * .6, H); c.stroke(); }
  pmap(c, P, 58, 46, {off:{c:"#8fcdb2"}, mid:{c:"#e5654e"}, safe:{c:"#57c99f"}});
  ptext(c, "Dota 2 战绩追踪", P + 60, 90, 26, {w:600});
  const ts = F.map(r => r.start).filter(Boolean), d0 = ts.length ? dateCN(Math.min(...ts)) : "", d1 = ts.length ? dateCN(Math.max(...ts)) : "";
  ptext(c, `${d0.slice(5)} 至 ${d1.slice(5)}，${A.n} 场`, W - P, 90, 24, {a:"right", c:"#8ea3ae"});
  // 头像 + 名字 + 段位
  const av = pf.avatarfull ? await loadImg(pf.avatarfull) : null;
  c.save(); rrect(c, P, 150, 150, 150, 30); c.clip();
  if(av) c.drawImage(av, P, 150, 150, 150); else { const g = c.createLinearGradient(P, 150, P + 150, 300); g.addColorStop(0, "#284556"); g.addColorStop(1, "#1a2e3a"); c.fillStyle = g; c.fillRect(P, 150, 150, 150); ptext(c, name.slice(0, 1), P + 75, 252, 76, {w:700, a:"center", c:"#dcaa4a"}); }
  c.restore(); c.strokeStyle = "rgba(220,170,74,.55)"; c.lineWidth = 3; rrect(c, P, 150, 150, 150, 30); c.stroke();
  c.font = `800 66px ${PF.cn}`; let nm = name; while(c.measureText(nm).width > W - P * 2 - 190 && nm.length > 2) nm = nm.slice(0, -1);
  ptext(c, nm === name ? nm : nm + "…", P + 186, 232, 66, {w:800});
  const rt = pr.rank_tier, rk = rt ? (RANKS[Math.floor(rt / 10)] || "") + (rt % 10 && rt < 80 ? " " + (rt % 10) + " 星" : "") : "未定级";
  ptext(c, `${rk}，好友 ID ${S.acc}`, P + 188, 284, 28, {c:"#8ea3ae"});
  // 四个大数字
  const big = [[Math.round(wrate * 100) + "%", "胜率", wrate >= .5 ? "#57c99f" : "#e5654e"], [A.laneGood == null ? "—" : Math.round(A.laneGood * 100) + "%", `${MU()}占优`, A.laneGood >= .5 ? "#57c99f" : "#e8a090"],
    [A.kda.toFixed(2), "KDA", "#e9e4d6"], [fmt(A.gpm), "场均 GPM", "#dcaa4a"]];
  const bw = (W - P * 2) / 4;
  big.forEach(([v, l, col], i) => { const x = P + i * bw; ptext(c, v, x, 440, 92, {w:700, num:1, c:col}); ptext(c, l, x + 4, 482, 26, {c:"#8ea3ae"}); });
  // 最近 20 场
  const rib = F.slice(0, RIB_N).reverse(), rx0 = P, rbw = (W - P * 2) / RIB_N;
  ptext(c, `最近 ${Math.min(RIB_N, rib.length)} 场`, P, 548, 24, {c:"#8ea3ae"});
  rib.forEach((r, i) => { const k = Math.min(8, kdaR(r.k, r.d, r.a)), h = 14 + k / 8 * 66; c.fillStyle = r.win ? "#57c99f" : "#e5654e"; c.globalAlpha = r.win ? 1 : .85; rrect(c, rx0 + i * rbw + 6, 656 - h, rbw - 12, h, 5); c.fill(); });
  c.globalAlpha = 1; c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(P, 658, W - 2 * P, 2);
  // 三路地图 + 常用英雄
  const Pp = F.filter(r => r.an), y3 = 704;
  if(Pp.length && laneMode()){
    const R = roleAgg(Pp), most = Math.max(...ROLES.map(k => R[k].my.length)), st = {};
    ROLES.forEach(k => { const x = R[k]; st[k] = {c:netColor(x.net), me:x.my.length > 0 && x.my.length === most, t:bad(x.d) ? "" : sign(x.d)}; });
    ptext(c, `我方三路，${T} 分钟，${Pp.length} 场叠在一起`, P, y3 + 6, 26, {w:600, c:"#8ea3ae"});
    pmap(c, P, y3 + 26, 390, st);
  }else if(Pp.length){
    const R = posAgg(Pp);
    ptext(c, `五个位置对位，${tl(T)}`, P, y3 + 6, 26, {w:600, c:"#8ea3ae"});
    c.fillStyle = "#163040"; rrect(c, P, y3 + 26, 390, 390, 40); c.fill();
    const mid = y3 + 221, sc = Math.max(.06, ...[1, 2, 3, 4, 5].map(k => Math.abs(R[k].pct || 0)));
    c.fillStyle = "#3a5466"; c.fillRect(P + 24, mid, 352, 2);
    [1, 2, 3, 4, 5].forEach((k, i) => { const v = R[k].pct || 0, h = Math.abs(v) / sc * 150, x = P + 40 + i * 68;
      c.fillStyle = netColor(R[k].net) || "#71838e"; rrect(c, x, v >= 0 ? mid - h : mid + 2, 44, Math.max(4, h), 8); c.fill();
      ptext(c, k + "", x + 22, y3 + 400, 28, {w:700, num:1, a:"center", c:"#8ea3ae"}); });
  }
  const hx = P + 450;
  ptext(c, "最常用的英雄", hx, y3 + 6, 26, {w:600, c:"#8ea3ae"});
  const tops = [...groupBy(F, r => r.hero)].map(([id, rs]) => ({id, n:rs.length, w:rs.filter(r => r.win).length})).sort((a, b) => b.n - a.n).slice(0, 4);
  for(let i = 0; i < tops.length; i++){
    const o = tops[i], yy = y3 + 36 + i * 94, h = hero(o.id), im = h[2] ? await loadImg(CDN + "heroes/" + h[2] + ".png") : null;
    c.save(); rrect(c, hx, yy, 128, 72, 10); c.clip(); if(im) c.drawImage(im, hx, yy, 128, 72); else { c.fillStyle = "#1c303d"; c.fillRect(hx, yy, 128, 72); ptext(c, hname(o.id).slice(0, 1), hx + 64, yy + 50, 36, {w:700, a:"center", c:"#dcaa4a"}); } c.restore();
    ptext(c, hname(o.id), hx + 148, yy + 32, 32, {w:700});
    ptext(c, `${o.n} 场，胜率 ${Math.round(o.w / o.n * 100)}%`, hx + 150, yy + 66, 24, {c:"#8ea3ae"});
  }
  // 要点：每条占一整行，标题一行、说明一行，放不下才在句末加省略号
  const ins = insights(F).slice(0, 3), strip = h => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const fit = (t, max) => { if(c.measureText(t).width <= max) return t; while(t.length > 1 && c.measureText(t + "…").width > max) t = t.slice(0, -1); return t + "…"; };
  let y4 = 1134;
  ins.forEach(o => {
    c.fillStyle = o.t === "good" ? "#57c99f" : o.t === "bad" ? "#e5654e" : "#71838e"; rrect(c, P, y4 + 6, 6, 50, 3); c.fill();
    c.font = `700 25px ${PF.cn}`; ptext(c, fit(strip(o.h), W - 2 * P - 24), P + 22, y4 + 28, 25, {w:700});
    c.font = `400 21px ${PF.cn}`; ptext(c, fit(strip(o.d), W - 2 * P - 24), P + 22, y4 + 56, 21, {c:"#9fb1bb"});
    y4 += 64;
  });
  c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(P, H - 96, W - 2 * P, 2);
  ptext(c, `数据来自 OpenDota${S.rows.some(r => r.m && r.m.src === "stratz") ? "、STRATZ" : ""}，按 ${tl(T)}统计`, P, H - 50, 24, {c:"#8ea3ae"});
  ptext(c, "teto5527.github.io/dota2-tracker", W - P, H - 50, 24, {a:"right", c:"#8ea3ae"});
  return cv;
}
/* 我和对位：前 20 分钟的差距曲线与击杀时间轴 */
let KEY2H = null;
const heroByKey = k => { if(!KEY2H){ KEY2H = {}; [HEROES, EXTRA].forEach(o => { for(const id in o) if(o[id][2]) KEY2H["npc_dota_hero_" + o[id][2]] = +id; }); } return KEY2H[k] || null; };
