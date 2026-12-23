// Closing events take precedence over an earlier farm lead when the base was exposed.
function closingEvidence(m){
  const log=m.events;
  if(!log || m.winnerKnown===false || typeof m.rw!=="boolean") return null;
  const targets=log.buildings.filter(b=>b.rad!==m.rw);
  const fort=targets.find(b=>b.kind==="fort" && Math.abs(m.dur-b.time)<=10);
  if(!fort) return null;
  const towers=targets.filter(b=>b.kind==="tower4" && b.time<=fort.time);
  const rax=targets.filter(b=>b.kind.includes("_rax_") && b.time<=fort.time);
  const mega=new Set(rax.map(b=>b.kind)).size===6 ? rax.at(-1).time : null;
  const exposed=towers.length===2?towers[1].time:null;
  const end=Math.floor(fort.time/60);
  const gold=(m.ga||[]).slice(0,end+1).map(g=>Number.isFinite(g)?g*(m.rw?1:-1):null);
  const last=gold[end];
  const reversed=gold.some(g=>g>0);
  const openBase=mega!=null && exposed!=null && fort.time-exposed>=300 && last<=-deficitThreshold(end,5000);
  const kills=[];
  for(const p of m.players){
    if(p.rad!==m.rw || !p.hasKills) continue;
    for(const [time,key] of p.kl){
      if(time<fort.time-120 || time>fort.time || (exposed!=null && time>exposed)) continue;
      const victim=m.players.filter(v=>v.rad!==m.rw && v.heroKey && key==="npc_dota_hero_"+v.heroKey);
      if(victim.length===1) kills.push({time,slot:p.slot,victim:victim[0].slot});
    }
  }
  kills.sort((a,b)=>a.time-b.time);
  let burst=[];
  for(const k of kills){
    const group=kills.filter(x=>x.time>=k.time && x.time<=k.time+30);
    if(new Set(group.map(x=>x.victim)).size>=3) burst=group;
  }
  const until=burst.length?Math.floor(burst[0].time/60):end;
  const recent=gold.slice(Math.max(0,end-10),until+1);
  const deficit=Math.min(0,...recent.filter(Number.isFinite));
  const finish=exposed!=null && towers[0].time>=fort.time-120 && burst.length &&
    burst.at(-1).time<=exposed && recent.some((g,i)=>g<=-deficitThreshold(Math.max(0,end-10)+i,5000));
  if(!openBase && !finish) return null;
  return {openBase,mega,exposed,end,last,deficit,reversed,minute:gold.lastIndexOf(deficit,until),
    fort:fort.time,burst};
}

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
  const closing=closingEvidence(m);
  const impact=tied?null:best;
  const absences=(m.events?.absences || []).map(x=>({...x,entry:full.ranked.find(e=>e.player.slot===x.slot)}))
    .filter(x=>x.entry).sort((a,b)=>(b.end-b.start)-(a.end-a.start));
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
    else if(r.siege?.five>=2000 || (buildings>=35 && (r.siege?.credit??p.td)>=2000 &&
      (!r.siege || r.siege.factor>=.65))) focus="push";
    else if(damage>=30 && p.hd>=5000) focus="damage";
    else if(kp>=65 && teamKills>=10) focus="fight";
    else if(e===full.leader) focus="tempo";
    else if(r.activity?.ratio>=.25 && farmGap<0) focus="outnumbered";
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
  const {opening,recoveries,losses:leadLosses,fight:critical}=full.events??ratingEvents(m);
  const victory=victoryContributions(m,opening,recoveries,critical);
  return {opening,recoveries,leadLosses,critical,victory,known,won,closing,absences,me:profile(me),impact:profile(impact),tied,pressure,midLoss,midGap,swing};
}

// A refreshed match is a new object. Cache only the outcome, never the selected player's perspective.
const lossReviewCache=new WeakMap();
function lossReview(row){
  if(lossReviewCache.has(row.m)) return lossReviewCache.get(row.m);
  return cacheLossReview(row.m,reviewFrames(row)[4]);
}
function cacheLossReview(match,full){
  const summary=full.ranked?.length===10 ? {
    pressure:full.pressure?.entry.player,
    provisional:!!full.pressure?.provisional,
    leader:full.leader?.player
  } : null;
  lossReviewCache.set(match,summary);
  return summary;
}

// A comeback requires three consecutive minute samples, with no interpolation.
function matchesReviewFilter(row,key){
  const m=row.m;
  if(key==="mvp") return row.an?.mvp==="MVP";
  if(!m?.parsed) return false;
  if(key==="comeback" || key==="thrown"){
    if(m.winnerKnown===false || typeof m.rw!=="boolean" || typeof row.rad!=="boolean" ||
      (row.rad===m.rw)!==(key==="comeback") || !Array.isArray(m.ga)) return false;
    let run=0;
    for(let i=0;i<m.ga.length && i*60<=m.dur;i++){
      const gold=m.ga[i];
      run=Number.isFinite(gold) && (m.rw?-gold:gold)>=deficitThreshold(i,5000) ? run+1 : 0;
      if(run>=3) return true;
    }
    return false;
  }
  const result=lossReview(row);
  const p=result?.pressure;
  if(!p || result.provisional) return false;
  if(p.rad!==row.rad) return key==="enemy";
  return key===(p.slot===row.slot?"self":"ally");
}

function lossBreakdown(rows,review=lossReview,collect=()=>{}){
  const counts={losses:0,scored:0,overlap:0,uncertain:0,allies:[0,0,0,0,0],enemies:[0,0,0,0,0]};
  for(const row of rows){
    if(row.win!==false || row.m?.winnerKnown===false) continue;
    counts.losses++;
    if(!row.m?.parsed) continue;
    const result=review(row);
    if(!result) continue;
    counts.scored++;
    const {pressure,leader,provisional}=result;
    const teammate=pressure && pressure.rad===row.rad && pressure.slot!==row.slot;
    const opposing=leader && leader.rad!==row.rad;
    const own=pressure && pressure.rad===row.rad && !provisional;
    collect(row,own ? (teammate?"ally":"self") : "unassigned",own?pressure.pos:null,opposing?leader.pos:null);
    if(teammate && provisional) counts.uncertain++;
    if(teammate && !provisional) counts.allies[pressure.pos-1]++;
    if(opposing) counts.enemies[leader.pos-1]++;
    if(teammate && !provisional && opposing) counts.overlap++;
  }
  return counts;
}

function victoryContributions(m,opening,recoveries,critical){
  if(m.winnerKnown===false||typeof m.rw!=="boolean"||!impactClean(m,null,"rw")||!completeRoster(m)) return [];
  const team=m.players.filter(p=>p.rad===m.rw),recovery=recoveries.find(r=>r.rad===m.rw);
  const total=team.every(p=>Number.isFinite(p.td)&&p.td>=0&&impactClean(m,p,"td"))?
    team.reduce((sum,p)=>sum+p.td,0):0;
  return team.map(p=>{
    const mine=r=>r.slot===p.slot;
    const early=opening?.rad===m.rw&&["drivers","partners","growth"].find(k=>opening[k].some(mine));
    const response=recovery?.actors.find(mine);
    let linked=0;
    if(critical?.rad===!m.rw) for(const d of critical.fallen){
      if(response&&d.time>=recovery.first-1&&d.time<=recovery.last+1) continue;
      const victim=m.players.find(v=>v.slot===d.slot);
      const action=linkedAction(m,p,d.time,victim);
      if(action.kill||action.assist) linked++;
    }
    return {slot:p.slot,early:early||null,openingRecord:early?opening[early].find(mine):null,
      response,linked,buildingShare:total?Math.round(p.td*100/total):null};
  });
}
