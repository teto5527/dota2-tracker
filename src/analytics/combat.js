// OpenDota fight windows can overlap. Assign each fight once by end time;
// never add adjacent fights together or infer attendance from gold alone.
function combatTimeline(row,minute){
  const m=row.m, events=m?.events;
  if(!events) return [];
  const {start,end}=tempoRange(m,minute);
  const inside=t=>(!start || t>start*60) && t<=Math.round(end*60);
  const result=(events.objectives || []).filter(e=>inside(e.time));
  for(const f of events.fights || []){
    if(!inside(f.end)) continue;
    const side=rad=>f.players.filter(p=>(p.slot<128)===rad);
    const allies=side(row.rad), enemies=side(!row.rad);
    const total=(team,key)=>team.length===5 && team.every(p=>Number.isFinite(p[key])) ?
      team.reduce((n,p)=>n+p[key],0) : null;
    result.push({time:f.end,kind:"fight",start:f.start,allies,enemies,
      allyDeaths:total(allies,"deaths"),enemyDeaths:total(enemies,"deaths"),
      goldSwing:difference(total(allies,"gold"),total(enemies,"gold")),
      xpSwing:difference(total(allies,"xp"),total(enemies,"xp"))});
  }
  return result.sort((a,b)=>a.time-b.time);
}
