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
  const costs = team.map(player=>{
    const farm = 32*rank(player,"lht")+12*rank(player,"g");
    const lane = player.lr || (player.lane===2 ? 2 : [1,3].includes(player.lane)
      ? ((player.lane===1)===player.rad ? 1 : 3) : 0);
    return roles.map(role=>{
      const reported = player.declaredPosition===role;
      const source = reported ? (unique(role)?1000:60) : 0;
      const affinity = lane===laneOf[role] ? 50 : 0;
      return source + affinity + (role<=3 ? farm : -farm);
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
    player.positionConfidence = reported ? "reported" : margin<12 ? "low" : margin<36 ? "medium" : "high";
  });
}
