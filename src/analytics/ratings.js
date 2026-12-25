const RATING_VERSION=43;
const rating10=value=>Number.isFinite(value)?value/10:null;
const formatRating=value=>rating10(value)?.toFixed(1) ?? "—";

// API for prepared canonical matches. Internal scores use 0–100.
// Dimensions describe existing signals, not additional terms in overall.
function rateMatch(match){
  const frames=reviewFrames({m:match,rad:true});
  const full=frames[4];
  const expectedPhases=[600,1200,1260,2160].filter(end=>match.dur>=end).length;
  const players=match.players.map(player=>{
    const entry=roleEntry(full,player), role=entry?.role;
    const lane=role?.lane || laneEvidence(frames[0],player);
    const dimensions={
      laning:role?.features.laneResult??weighted([[lane.advantage,1],[lane.denial,1]]),
      farming:role?.farm ?? null,
      combat:role?.damage ?? null,
      tempo:entry?.window.score ?? null,
      teamwork:role?.participation ?? null,
      objective:role?.tower ?? null
    };
    const values=Object.values(dimensions);
    const available=values.filter(Number.isFinite).length;
    const observedPhases=role?.phases.length ?? 0;
    const limited=available<values.length || observedPhases<expectedPhases ||
      role?.limited;
    const pair=full.pairs.find(pair=>pair.pos===player.pos);
    const side=player.rad ? pair?.ally : pair?.enemy;
    return {
      slot:player.slot,position:player.pos,overall:role?.performance ?? null,
      ...dimensions,responsibility:role?.responsibility ?? null,
      // Coverage is descriptive, never a probability or a score multiplier.
      confidence:{level:!role?"unrated":limited?"limited":"complete",available,total:values.length,observedPhases,expectedPhases},
      benchmark10:score(player),matchup10:side?.player===player ? side.rating : null,
      evidence:role ? {
        features:{visits:role.lane.visits??null,protection:role.lane.protection??null,access:role.lane.access??null,trading:role.lane.trading??null,presence:lane.presence??null,...role.features,...matchFeatures(match,entry)},
        source:match.src,conflicts:role.conflicts,coverage:role.coverage,breakdown:role.breakdown,
        base:role.base,shared:role.shared,roleScore:role.score,
        phaseScore:role.phaseScore,phaseWeight:role.phaseWeight,
        phases:role.phases.map(phase=>({...phase})),blendedBase:role.blendedBase,
        adjustments:role.adjustments,
        responsibilityTerms:[...role.components],
        pressure:full.pressure?.entry===entry ? {reason:full.pressure.reason,provisional:full.pressure.provisional} : null
      } : null
    };
  });
  return {version:RATING_VERSION,players};
}

// Only persist the compact display fields. Detailed evidence stays on demand.
function applyMatchRatings(match){
  reconcileRateConflicts(match);
  const result=rateMatch(match);
  match.players.forEach((player,i)=>{
    player.score=rating10(result.players[i].overall);
    delete player.mvp;
  });
  match.ratingVersion=result.version;
  if(!match.winnerKnown) return;
  for(const rad of [true,false]){
    const team=match.players.filter(p=>p.rad===rad);
    if(team.length!==5 || team.some(p=>p.score==null)) continue;
    team.sort((a,b)=>b.score-a.score);
    if(team[0].score>team[1].score) team[0].mvp=rad===match.rw?"MVP":"败方MVP";
  }
}
