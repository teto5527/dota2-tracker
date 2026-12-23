function recentCauses(F){
  const out = [];
  const _push = out.push.bind(out); out.push = o => _push(Object.assign({grp:"why"}, o));
  const recent=overviewMatches(F);
  const R = recent.filter(r => r.an && knownResult(r)), Ls = R.filter(r => !r.win), Ws = R.filter(r => r.win);
  out.ctx = {total:recent.length,n:R.length, w:Ws.length, l:Ls.length};
  const b = v => `<b class="n">${v}</b>`, head = rs => `${rs === Ls ? "输" : "赢"}的 ${rs.length} 场里，`;
  const rated=Ls.filter(r=>Number.isFinite(r.an.score) && r.m.players.filter(p=>p.rad===r.rad &&
    p.slot!==r.slot && Number.isFinite(p.score)).length===4);
  const above=rated.filter(r=>{
    const mates=r.m.players.filter(p=>p.rad===r.rad && p.slot!==r.slot);
    return mates.length===4 &&
      r.an.score>=avg(mates.map(p=>p.score))+.5;
  });
  if(above.length>=3 && above.length>=rated.length/2)
    out.push({rows:above,t:"good",h:"败局中个人评分仍高于队友均值",
      d:`<span>已评分败局</span> ${b(rated.length)} · <span>高出其余队友均分至少 0.5 分</span> ${b(above.length)}`});
  if(Ls.length >= 3){
    const evidence={off:[],mid:[],safe:[]};
    const cnt = {off:0, mid:0, safe:0}, mine = {off:0, mid:0, safe:0};
    Ls.forEach(r => LANES.forEach(L => { const c = laneCompare(r.m, r.rad, L.id, 10); if(c.verdict === "stomped"){ const k = roleKey(L.id, r.rad); evidence[k].push(r); cnt[k]++; if(r.an.me.lane === L.id) mine[k]++; } }));
    const top = ROLES.slice().sort((x, y) => cnt[y] - cnt[x])[0];
    if(cnt[top] >= 2 && cnt[top] >= Ls.length * .4)
      out.push({rows:evidence[top],t:"bad", h:`败局中${ROLE_CN[top]}多次被碾压`, d:`${head(Ls)}${b(cnt[top])} 场${ROLE_CN[top]}在 10 分钟被碾压${mine[top] ? `，${b(mine[top])} 场是你走的这一路` : "，都不是你走的路"}`});
  }
  // 输的比赛通常在哪个时段被拉开
  if(Ls.length >= 3){
    const bk = [[0, 10, "前 10 分钟"], [10, 20, "10–20 分钟"], [20, 30, "20–30 分钟"], [30, 45, "30–45 分钟"], [45, 999, "45 分钟以后"]], cnt = bk.map(() => 0);
    let got = 0; const evidence=bk.map(()=>[]);
    Ls.forEach(r => { const sw = r.m.ga && r.m.ga.length ? keySwing(teamPerspective(r.m.ga,r.rad), false) : null; if(!sw) return; got++;
      const mid = (sw.a + sw.b) / 2, i = bk.findIndex(([a, z]) => mid >= a && mid < z); if(i >= 0){cnt[i]++; evidence[i].push(r);} });
    const i = cnt.indexOf(Math.max(...cnt));
    if(got >= 3 && cnt[i] >= 2 && cnt[i] >= got * .4)
      out.push({rows:evidence[i],t:"bad", h:`败局经济回落集中在${bk[i][2]}`, d:`有明显经济回落的 ${got} 场败局中，${b(cnt[i])} 场的回落时段中点在${bk[i][2]}`});
  }
  // 节奏：每场比赛里 20 分钟经济领先对位最多的那个位置
  const tempo = (rs, win) => { const c = {}, me = {}, evidence={};
    rs.forEach(r => { const pc = posCompare(r.m, r.rad, 20); let best = null;
      [1, 2, 3, 4, 5].forEach(k => { const x = pc[k]; if(!x || x.diff == null) return; const v = win ? x.diff : -x.diff; if(v > 300 && (!best || v > best.v)) best = {k, v}; });
      if(best){ (evidence[best.k]??=[]).push(r); c[best.k] = (c[best.k] || 0) + 1; if(r.an.me.pos === best.k) me[best.k] = (me[best.k] || 0) + 1; } });
    const k = Object.keys(c).sort((x, y) => c[y] - c[x])[0]; return k ? {rows:evidence[k], k:+k, n:c[k], me:me[k] || 0} : null; };
  if(Ws.length >= 3){ const t = tempo(Ws, true);
    if(t && t.n >= 2 && t.n >= Ws.length * .35) out.push({rows:t.rows,t:"good", h:`胜局中我方 ${t.k} 号位常有经济优势`,
      d:`${head(Ws)}${b(t.n)} 场是我方 ${t.k} 号位在 20 分钟领先对位最多${t.me ? `，${b(t.me)} 场就是你` : ""}`}); }
  if(Ls.length >= 3){ const t = tempo(Ls, false);
    if(t && t.n >= 2 && t.n >= Ls.length * .35) out.push({rows:t.rows,t:"bad", h:`败局中对方 ${t.k} 号位常有经济优势`,
      d:`${head(Ls)}${b(t.n)} 场是对方 ${t.k} 号位在 20 分钟领先对位最多${t.me ? `，${b(t.me)} 场你是同位置选手` : ""}`}); }
  return out;
}
/* 要点：从数据里挑出最值得注意的几条 */
function insights(F){
  const T = S.T, P = F.filter(r => r.an), out = recentCauses(F).slice(), MIN = 3;
  if(P.length < 6) return out;
  const b = v => `<b class="n">${v}</b>`, pc = v => Math.round(v * 100) + "%";
  // 最近一组比赛的前期节奏，和自己平时比
  { const rows=overviewMatches(F).filter(r=>r.an && paceAt(r,10)!=null), rec=rows.map(r=>paceAt(r,10));
    if(rec.length >= 6){ const md = median(rec), slow = rec.filter(v => v <= -.05).length, fast = rec.filter(v => v >= .05).length;
      if(md <= -.07) out.push({rows,t:"bad", h:"最近前期发育比平时慢", d:`最近 ${rec.length} 场里 ${b(slow)} 场 10 分钟经济低于你平时的水平，中位数慢 ${b(Math.round(-md * 100) + "%")}`});
      else if(md >= .07) out.push({rows,t:"good", h:"最近前期发育比平时快", d:`最近 ${rec.length} 场里 ${b(fast)} 场 10 分钟经济高于你平时的水平，中位数快 ${b(Math.round(md * 100) + "%")}`});
    } }
  // 状态：连输之后、一次打太多把、深夜，挑掉得最多的一条
  { const si = stateInsight(F); if(si) out.push(si); }
  // 1. 最稳和最难的路 / 位置
  const groups = laneMode() ? ROLES.map(k => ({nm:ROLE_CN[k], verb:"走", x:roleAgg(P)[k]})) : [1, 2, 3, 4, 5].map(k => ({nm:k + " 号位", verb:"打", x:posAgg(P)[k]}));
  const g = groups.filter(o => o.x.my.length >= MIN && o.x.lg != null).sort((a, b) => b.x.lg - a.x.lg);
  if(g.length >= 2 && g[0].x.lg - g[g.length - 1].x.lg >= .15){
    const hi = g[0], lo = g[g.length - 1];
    out.push({rows:[...hi.x.my,...lo.x.my],t:"good", h:`${hi.verb}${hi.nm}时${MU()}最稳`, d:`${hi.x.my.length} 场里占优 ${b(pc(hi.x.lg))}；${lo.verb}${lo.nm}时只有 ${b(pc(lo.x.lg))}（${lo.x.my.length} 场）`});
  }else if(g.length === 1 || (g.length && g[0].x.my.length >= P.length * .6)){
    const o = g[0]; out.push({rows:o.x.my,t:o.x.lg >= .5 ? "good" : "bad", h:`主要${o.verb}${o.nm}`, d:`${o.x.my.length} 场里${MU()}占优 ${b(pc(o.x.lg))}，平均经济差 ${b(sign(o.x.og))}`});
  }
  // 2. 最难对付的对位英雄
  const mu = [...groupBy(P.filter(r => r.an.opp && r.an.oppG != null), r => r.an.opp.hero)].map(([id, rs]) => ({id, n:rs.length, og:avg(rs.map(r => r.an.oppG))})).filter(o => o.n >= 2);
  const worst = mu.filter(o => o.og < -300).sort((a, b) => a.og - b.og)[0];
  if(worst) out.push({t:"bad", h:`最难对付：${esc(hname(worst.id))}`, d:`遇到 ${worst.n} 次，${tl(T)}平均比对位少 ${b(fmt(Math.abs(worst.og)))} 经济`, rows:P.filter(r=>r.an.opp?.hero===worst.id && r.an.oppG!=null),hero:worst.id});
  // 3. 前期阵亡和正补
  if(T !== ALL){
    const opp = P.filter(r => r.an.opp);
    const paired=metric=>opp.filter(r=>[r.an.me,r.an.opp].every(p=>Number.isFinite(metric(r.m,p,T))));
    const deaths=paired(vD),hits=paired(vLH);
    const md = avg(deaths.map(r => vD(r.m, r.an.me, T))), od = avg(deaths.map(r => vD(r.m, r.an.opp, T)));
    if(md != null && od != null && deaths.length >= MIN && Math.abs(md - od) >= .3)
      out.push({rows:deaths,t:md > od ? "bad" : "good", h:md > od ? `${T} 分钟前死得比对位多` : `${T} 分钟前比对位活得久`, d:`平均阵亡 ${b(md.toFixed(1))} 次，对位 ${b(od.toFixed(1))} 次`});
    const ld = avg(hits.map(r => { const a = vLH(r.m, r.an.me, T), c = vLH(r.m, r.an.opp, T); return a == null || c == null ? null : a - c; }));
    if(ld != null && Math.abs(ld) >= 3 && hits.length >= MIN)
      out.push({rows:hits,t:ld > 0 ? "good" : "bad", h:ld > 0 ? "补刀压过对位" : "补刀被对位压制", d:`${T} 分钟平均正补比对位${ld > 0 ? "多" : "少"} ${b(Math.abs(Math.round(ld)))} 个`});
  }
  // 4. 对线最稳的英雄
  const hs = [...groupBy(P.filter(r => r.an.v), r => r.hero)].map(([id, rs]) => ({id, n:rs.length, lg:rs.filter(r => GOODV(r.an.v)).length / rs.length})).filter(o => o.n >= MIN && o.lg >= .6).sort((a, b) => b.lg - a.lg || b.n - a.n)[0];
  if(hs) out.push({t:"good", h:`${MU()}最稳的英雄：${esc(hname(hs.id))}`, d:`${hs.n} 场里占优 ${b(pc(hs.lg))}`, rows:P.filter(r=>r.hero===hs.id && r.an.v),hero:hs.id});
  return out.slice(0, 6);
}
function reportEvidence(rows,key,label="相关比赛"){
  if(!rows?.length) return "";
  const links=rows.map(r=>{
    const date=new Date(r.start*1000).toLocaleDateString("en-GB",{day:"2-digit",month:"2-digit"});
    const outcome=r.m?.winnerKnown===false?"—":r.win?"胜":"负";
    return `<button type="button" data-review="${esc(r.id)}" title="#${esc(r.id)}"><span class="mist n">${date}</span>
      <span>${esc(hname(r.hero))}</span> <b class="${outcome==="—"?"mist":r.win?"up":"down"}">${outcome}</b> ›</button>`;
  }).join("");
  return `<details class="report-evidence" data-fold="report-${key}"><summary><span>${label}</span> · ${rows.length}</summary><div>${links}</div></details>`;
}

function lossBreakdownHtml(rows){
  const groups={self:[],ally:[],enemy:[],unassigned:[]}, byRole={};
  const add=(key,pos,row)=>(byRole[key+"-"+pos]??=[]).push(row);
  const {losses,scored,overlap,uncertain,allies,enemies}=lossBreakdown(rows,lossReview,(row,kind,pos,leader)=>{
    groups[kind].push(row);
    if(pos) add(kind,pos,row);
    if(leader){groups.enemy.push(row);add("enemy",leader,row);}
  });
  if(!losses) return "";
  const header=`<h4>败局归因 <span class="mist">已评估 ${scored} / ${losses} 场败局</span></h4>`;
  if(!scored) return `<div class="ins-grp">${header}<button class="lnk" type="button" data-tab="pos">查看复盘与解析进度 ›</button></div>`;
  const self=[1,2,3,4,5].map(pos=>byRole["self-"+pos]?.length||0);
  const panels=[];
  function line(key,label,counts){
    const peak=Math.max(...counts);
    const cells=counts.map((n,i)=>{
      if(!n) return "<td>0</td>";
      const id=key+"-"+(i+1), name=label+" · "+(i+1)+"号位";
      panels.push(reportEvidence(byRole[id],id,`<span>${label}</span> · <span>${i+1}号位</span>`));
      return `<td class="${n===peak?"peak":""}"><button type="button" data-loss-role="report-${id}" aria-label="${name} · ${n}">${n}</button></td>`;
    });
    return `<tr><th scope="row">${label}</th>${cells.join("")}<td>${groups[key].length}</td></tr>`;
  }
  return `<div class="ins-grp loss-summary">${header}
    <table aria-label="败局全局归因场次"><thead><tr><th scope="col">场次</th>${[1,2,3,4,5].map(pos=>`<th scope="col">${pos}号位</th>`).join("")}<th scope="col">合计</th></tr></thead>
    <tbody>${line("self","本人背锅",self)}${line("ally","队友背锅",allies)}${line("enemy","敌方掌控节奏",enemies)}</tbody></table>
    <div class="role-evidence">${panels.join("")}</div>
    <small class="mist"><span>己方无明确背锅位</span> ${groups.unassigned.length} · <span>未评估</span> ${losses-scored} · <span>敌方节奏可与己方责任重合</span>${overlap?` · <span>队友与敌方重合</span> ${overlap}`:""}${uncertain?` · <span>另有 ${uncertain} 场疑似队友背锅，未计入</span>`:""}</small>
    <div class="report-links">${[["self","本人背锅"],["ally","队友背锅"],["enemy","敌方掌控节奏"],["unassigned","己方无明确背锅位"]].map(([k,label])=>reportEvidence(groups[k],k,label)).join("")}</div></div>`;
}

function insightsHtml(F){
  const L = insights(F), losses=lossBreakdownHtml(F);
  if(!L.length && !losses) return "";
  const why = L.filter(o => o.grp === "why"), tr = L.filter(o => o.grp !== "why"), cx = recentCauses(F).ctx, nP = F.filter(r => r.an).length;
  L.forEach((o, i) => o._i = i);
  const item = o => `<div class="ins-i ${o.t}${o._i >= 3 ? " cut" : ""}"><b class="ins-h">${o.hero ? himg(o.hero) : ""}<span>${o.h}</span></b><p>${o.d}</p>${reportEvidence(o.rows,"ins-"+o._i)}</div>`;
  const grp = (title, note, arr) => arr.length ? `<div class="ins-grp${arr.every(o => o._i >= 3) ? " allcut" : ""}"><h4>${title}<span class="mist">${note}</span></h4><div class="ins-g">${arr.map(item).join("")}</div></div>` : "";
  const clip = L.length > 3 && !S.insAll;
  return `<section class="pane stackp ins${clip ? " clip" : ""}"><header class="ph"><h3>要点</h3></header>
    ${grp("胜负局对比", cx ? `<span>最近场次</span> ${cx.total} · <span>已解析</span> <span>${cx.n}</span> · ${cx.w} 胜 ${cx.l} 负` : "", why)}${grp("强项和弱项", `已解析 ${nP} 场 · ${tl(S.T)}`, tr)}
    ${L.length>3 ? `<button type="button" class="lnk insmore" data-insmore="1" aria-expanded="${!clip}">${clip ? "再看 "+(L.length-3)+" 条" : "收起更多"}</button>` : ""}
    ${losses}</section>`;
}
