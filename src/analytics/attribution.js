// Match-wide interpretation only. Never feed the selected account into scoring.
function matchAttribution(row,frames){
  const m=row.m, full=frames[4];
  if(!m?.parsed || full?.ranked?.length!==10) return null;
  const known=m.winnerKnown!==false && typeof m.rw==="boolean";
  const won=known && row.rad===m.rw;
  const me=full.ranked.find(e=>e.player.slot===row.slot && e.player.rad===row.rad);
  const pressure=full.pressure;
  const pool=full.ranked.filter(e=>e.role?.performance>=65 && e!==pressure?.entry &&
    (!known || e.player.rad===m.rw)).sort((a,b)=>b.role.performance-a.role.performance);
  const best=pool[0], tied=!!best && best.role.performance===pool[1]?.role.performance;
  const impact=tied?null:best;
  const share=(entry,key)=>{
    const team=full.ranked.filter(e=>e.player.rad===entry.player.rad);
    if(team.length!==5 || team.some(e=>!Number.isFinite(e.player[key]))) return null;
    const sum=team.reduce((n,e)=>n+e.player[key],0);
    return sum>0 ? Math.round(100*entry.player[key]/sum) : null;
  };
  function profile(e){
    if(!e?.role) return null;
    const p=e.player, w=e.window, r=e.role;
    const early=frames[0]?.ranked || [];
    const mid=roleEntry(frames[1],p)?.window;
    const core=early.find(x=>x.player.rad===p.rad && x.player.lane===p.lane &&
      x.player.pos===(p.pos===5?1:3));
    const opponent=early.find(x=>x.player.rad!==p.rad && x.player.lane===p.lane &&
      x.player.pos===(p.pos===5?3:1));
    const gap=core && opponent ? difference(core.gold,opponent.gold) : null;
    const teamKills=full.ranked.filter(x=>x.player.rad===p.rad).reduce((n,x)=>n+x.window.k,0);
    const kp=teamKills>0 && Number.isFinite(w.a)?Math.round(r.kp*100):null;
    const damage=share(e,"hd"), buildings=share(e,"td");
    const other=full.ranked.find(x=>x.player.pos===p.pos && x.player.rad!==p.rad);
    const farmGap=difference(w.gpm,other?.window.gpm);
    const laneRival=early.find(x=>x.player.rad!==p.rad && x.player.pos===1 && x.player.lane===p.lane);
    const laneGap=difference(roleEntry(frames[0],p)?.gold,laneRival?.gold);
    let focus="performance";
    if(pressure?.entry===e) focus="pressure";
    else if(r.comeback?.shutdowns>0) focus="recovery";
    else if(p.pos>=4 && r.shared>0 && gap>=500 && p.positionConfidence!=="low") focus="lane";
    else if(p.pos===2 && mid?.k>=5 && Number.isFinite(mid.d) && mid.d<=1) focus="mid";
    else if(p.pos===3 && r.lane.denial>=70 && laneGap>=500) focus="denial";
    else if(p.pos>=3 && w.cross>=3) focus="roam";
    else if(p.pos>=4 && kp>=55 && w.a>=8) focus="support";
    else if(buildings>=35 && p.td>=2000) focus="push";
    else if(damage>=30 && p.hd>=5000) focus="damage";
    else if(kp>=65 && teamKills>=10) focus="fight";
    else if(e===full.leader) focus="tempo";
    else if(p.pos<=3 && Math.abs(farmGap)>=50) focus="farm";
    return {e,focus,kp,damage,buildings,mid,core,gap,other,farmGap,laneGap,laneRival};
  }
  // Look for a five-minute change that actually established a winner's lead.
  const gold=(m.ga || []).slice(0,Math.floor(m.dur/60)+1)
    .map(v=>Number.isFinite(v)?(m.rw?v:-v):null);
  let swing=null;
  if(known) for(let end=5;end<gold.length;end++){
    const start=end-5, a=gold[start], b=gold[end];
    if(b<1500 || !gold.slice(start,end+1).every(Number.isFinite) || b-a<2000) continue;
    if(!swing || b-a>swing.delta) swing={start,end,a,b,delta:b-a};
  }
  const midLoss=pressure && !pressure.provisional && known && pressure.entry.player.rad!==m.rw &&
    pressure.entry.player.pos===2 && pressure.entry.role?.midCase?.streak &&
    pressure.rival.player===frames[1]?.leader?.player ? pressure : null;
  const midGap=midLoss ? difference(roleEntry(frames[0],midLoss.rival.player)?.gold,
    roleEntry(frames[0],midLoss.entry.player)?.gold) : null;
  return {known,won,me:profile(me),impact:profile(impact),tied,pressure,midLoss,midGap,swing};
}
