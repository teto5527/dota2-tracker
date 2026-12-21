// Count a boundary event in the earlier window only, including pregame setup.
function supportStats(m,s,minute){
  const {start,end}=tempoRange(m,minute);
  const full=minute===ALL;
  const terminal=full || minute===LATE || minute===AFTER20 || (minute===35 && end<35);
  const inside=t=>Number.isFinite(t) && (!start || t>start*60) && t<=Math.round(end*60);
  const select=rows=>Array.isArray(rows) ? rows.filter(e=>Array.isArray(e) && inside(e[0])) : null;
  const ward=w=>{
    const placed=Array.isArray(w?.placed) ? w.placed.filter(inside) : null;
    const removed=select(w?.removed);
    const count=(summary,log,part)=>{
      if(full && Number.isFinite(summary)) return summary;
      if(summary===0 && !log?.length) return 0;
      if(Number.isFinite(summary) && summary!==log?.length) return null;
      return part?.length ?? null;
    };
    return {placed,removed,count:count(w?.count,w?.placed,placed),kills:count(w?.kills,w?.removed,removed)};
  };
  const stacks=difference(terminal?s.stacks:s.stackTimeline?.[end],start?s.stackTimeline?.[start]:0);
  const runes=select(s.runes);
  return {obs:ward(s.obs),sen:ward(s.sen),stacks:Number.isFinite(stacks) && stacks>=0 ? stacks : null,
    stuns:full?s.stuns:null,creeps:full?s.creeps:null,purchases:select(s.purchases),runes,
    pickups:runes?.filter(([,key])=>key!==8).length ?? null,
    wisdom:runes?.filter(([,key])=>key===8).length ?? null};
}
