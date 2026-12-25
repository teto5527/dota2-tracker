// Assign roles jointly. At most 5! candidates per side, including partial teams.
function assignPositions(roster){
  const team = [...roster].sort((a,b)=>a.slot-b.slot);
  if(!team.length || team.length>5) return;
  const roles = [1,2,3,4,5];
  const laneOf = [0,1,2,3,3,1];
  const unique = role => team.filter(p=>p.declaredPosition===role).length===1;
  function rank(player, field){
    const value = p => p[field]?.[10];
    const others = team.filter(p=>p!==player && Number.isFinite(value(p)));
    if(!others.length || !Number.isFinite(value(player))) return 0;
    return others.reduce((n,p)=>n+Math.sign(value(player)-value(p)),0)/others.length;
  }
  const relativeLane=p=>p.lr || (p.lane===2 ? 2 : [1,3].includes(p.lane)
    ? ((p.lane===1)===p.rad ? 1 : 3) : 0);
  // Prioritize sustained early lane farm over a brief lead at minute ten.
  // Only a clear, same-lane duo can provide this additional role evidence.
  const early=new Map(),ambiguous=new Set();
  for(const lane of [1,3]){
    const duo=team.filter(p=>relativeLane(p)===lane);
    if(duo.length!==2) continue;
    const [a,b]=duo;
    if(![a,b].every(p=>[5,7,10].every(t=>Number.isFinite(p.lht?.[t]) && p.lht[t]>=0))) continue;
    const d=[5,7,10].map(t=>a.lht[t]-b.lht[t]);
    if(Math.abs(d[0])<=3 && Math.abs(d[1])<=5 && Math.abs(d[2])<=8){
      ambiguous.add(a);ambiguous.add(b);
    }
    const direction=Math.sign(d[0]);
    if(direction && direction*d[0]>=5 && direction*d[1]>=8 && direction*d[2]>=-12){
      early.set(a,35*direction);early.set(b,-35*direction);
    }
  }
  const costs = team.map(player=>{
    const farm = 32*rank(player,"lht")+12*rank(player,"g");
    const lane = player.lr || (player.lane===2 ? 2 : [1,3].includes(player.lane)
      ? ((player.lane===1)===player.rad ? 1 : 3) : 0);
    return roles.map(role=>{
      const reported = player.declaredPosition===role;
      const source = reported ? (unique(role)?1000:60) : 0;
      const affinity = lane===laneOf[role] ? 50 : 0;
      const laneFarm=lane===laneOf[role] && role!==2 ? (early.get(player)??0)*(role<=3?1:-1) : 0;
      return source + affinity + (role<=3 ? farm : -farm)+laneFarm;
    });
  });
  const candidates = [];
  function visit(chosen,score){
    if(chosen.length===team.length){
      candidates.push({chosen,score});
      return;
    }
    for(const role of roles){
      if(!chosen.includes(role)) visit([...chosen,role],score+costs[chosen.length][role-1]);
    }
  }
  visit([],0);
  candidates.sort((a,b)=>b.score-a.score);
  const best = candidates[0];
  team.forEach((player,i)=>{
    const role = best.chosen[i];
    const reported = player.declaredPosition===role && unique(role);
    const alternative = candidates.find(c=>c.chosen[i]!==role);
    const margin = best.score-alternative.score;
    player.pos = role;
    player.positionMethod = reported ? "reported" : "inferred";
    player.positionConfidence = reported ? "reported" : margin<12 || (ambiguous.has(player) && [1,3,4,5].includes(role)) ? "low" : margin<36 ? "medium" : "high";
  });
}
