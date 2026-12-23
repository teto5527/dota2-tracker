function reportText(r){
  const an = r.an, m = r.m, me = an.me, op = an.opp, T = S.T, L = [];
  L.push(`Dota 2 比赛 ${r.id}：${r.win ? "胜" : "负"}，${dur(r.dur)}，${modeName(r)}，${dateCN(r.start)}`);
  const lane = me.lane >= 1 && me.lane <= 3 ? "，" + ROLE_CN[roleKey(me.lane, r.rad)] : "";
  L.push(`我：${hname(me.hero)}，${me.pos ? me.pos + " 号位" : "位置未知"}${lane}，${me.k}/${me.d}/${me.a}，GPM ${nz(me.gpm)}，XPM ${nz(me.xpm)}${an.score != null ? "，表现评分 " + an.score.toFixed(1) : ""}`);
  if(an.u) L.push(`${tl(T)}${MU()}：${V[an.v][0]}，经济差 ${sign(an.u.diff)}，经验差 ${sign(an.u.xdiff)}`);
  if(op) L.push(`对位 ${hname(op.hero)}（${op.pos ? op.pos + " 号位" : "位置未知"}）：${tl(T)}经济 ${nz(vG(m, me, T))} 对 ${nz(vG(m, op, T))}，经验 ${nz(vX(m, me, T))} 对 ${nz(vX(m, op, T))}，正补 ${nz(vLH(m, me, T))} 对 ${nz(vLH(m, op, T))}`);
  if(laneMode()) L.push(`三路 ${T} 分钟：` + ROLES.map(k => { const c = an.lanes[LANE_OF(k, r.rad)]; return ROLE_CN[k] + " " + (c && c.verdict ? V[c.verdict][0] + " " + sign(c.diff) : "—"); }).join("；"));
  else L.push(`五个位置 ${tl(T)}：` + [1, 2, 3, 4, 5].map(k => { const c = an.pc[k]; return k + " 号位 " + (c && c.verdict ? V[c.verdict][0] + " " + sign(c.diff) : "—"); }).join("；"));
  const why = matchWhy(r); if(why.length) L.push(`战况：${why.join("；")}`);
  L.push(`全队${T === ALL ? "" : " "}${tl(T)}经济差 ${sign(an.teamG)}，参战率 ${an.kp == null ? "—" : Math.round(an.kp * 100) + "%"}`);
  L.push(`https://www.opendota.com/matches/${r.id}`);
  if(typeof window!=="undefined" && window.translateDisplay && document.documentElement.lang==="en"){
    const tr=window.translateDisplay;
    const lines=[
      "Dota 2 Match "+r.id+" · "+(r.win?"Victory":"Defeat")+" · "+dur(r.dur)+" · "+tr(modeName(r))+" · "+dateCN(r.start),
      ["You: "+tr(hname(me.hero)),me.pos?"Pos "+me.pos:"Unknown role",lane?tr(lane.slice(1)):"",
        [me.k,me.d,me.a].join("/"),"GPM "+nz(me.gpm),"XPM "+nz(me.xpm),an.score!=null?"Rating "+an.score.toFixed(1):""].filter(Boolean).join(" · ")
    ];
    if(an.u) lines.push(tr(tl(T))+" "+tr(MU())+": "+tr(V[an.v][0])+" · Gold diff "+sign(an.u.diff)+" · XP diff "+sign(an.u.xdiff));
    if(op) lines.push(["Opponent: "+tr(hname(op.hero))+(op.pos?" (Pos "+op.pos+")":""),
      ...[["Gold",vG],["XP",vX],["LH",vLH]].map(([name,get])=>name+" "+nz(get(m,me,T))+" vs "+nz(get(m,op,T)))].join(" · "));
    const lanes=laneMode();
    lines.push((lanes?ROLES:[1,2,3,4,5]).map(k=>{
      const c=lanes?an.lanes[LANE_OF(k,r.rad)]:an.pc[k];
      return (lanes?tr(ROLE_CN[k]):"Pos "+k)+" "+(c?.verdict?tr(V[c.verdict][0])+" "+sign(c.diff):"—");
    }).join(" · "));
    if(why.length) lines.push("Summary: "+why.map(tr).join(" · "));
    lines.push("Team gold diff "+sign(an.teamG)+" · KP "+(an.kp==null?"—":Math.round(an.kp*100)+"%"),L.at(-1));
    return lines.join("\n");
  }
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
  if(canShare()){ try{ await navigator.share({title:t.split("\n")[0], text:t}); return; }catch(e){ if(e && e.name === "AbortError") return; } }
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
