// Browser boundary: inject preferences, hero metadata and local match lookup.
const heroKeyFor = id => hero(id)[2];
const slim = payload => adaptOpenDota(payload, heroKeyFor);
const fromStratz = payload => adaptStratz(payload, heroKeyFor);
function fromReplay(result,base,row,file){
  const replay=adaptReplay(result,base,row,file,heroKeyFor,itemId);
  const prior=readMatch(row?.m || cache[replay.id]);
  if(!prior) return replay;
  return fuseMatches(replay,prior) ?? replay;
}

function readMatch(raw){
  if(!raw) return null;
  if(raw.schemaVersion===MATCH_SCHEMA && raw._v!==0){
    if(!raw.provenance) raw.provenance=matchProvenance(null,raw.src);
    if(raw.ratingVersion!==RATING_VERSION) prepareMatch(raw);
    return raw;
  }
  return canonicalMatch(raw,raw.src || "opendota",heroKeyFor);
}
function rowFrom(summary){
  const id = summary.match_id;
  const raw=cache[id];
  // IndexedDB compares object identity. Never mutate the saved snapshot.
  const match=readMatch(Array.isArray(raw?.players) && raw.ratingVersion!==RATING_VERSION
    ? {...raw,players:raw.players.map(p=>({...p}))} : raw);
  if(match) cache[id] = match;
  return adaptRow(summary,match);
}
// A public match list can lag behind a downloaded replay. Keep these rows
// review-only so they never change the requested sample or trigger API jobs.
function localReviewRow(m,account,mode,newest){
  if(!m?.parsed || m.src!=="replay" || !account || !(m.id>newest) || !m.start ||
     m.winnerKnown===false || !Array.isArray(m.players)) return null;
  if((mode==="ranked" && m.lobby!==7) || (mode==="turbo" && m.mode!==23) ||
     (mode==="all" && m.mode===23)) return null;
  const mine=m.players.filter(p=>p.acc===Number(account));
  if(mine.length!==1) return null;
  const p=mine[0];
  return {id:m.id,slot:p.slot,hero:p.hero,rad:p.rad,win:p.rad===m.rw,start:m.start,
    dur:m.dur,mode:m.mode,lobby:m.lobby,k:p.k,d:p.d,a:p.a,lh:p.lh,dn:p.dn,
    gpm:p.gpm,xpm:p.xpm,hd:p.hd,td:p.td,items:p.items,parsed:true,localReplay:true,m};
}
function reviewRows(filteredRows){
  const newest=S.rows.reduce((n,r)=>Math.max(n,Number(r.id)),0);
  const mode=$("mode").value, extra=[];
  for(const raw of Object.values(cache)){
    if(raw?.src!=="replay" || !(raw.id>newest)) continue;
    const row=localReviewRow(readMatch(raw),S.acc,mode,newest);
    if(row){ row.an=analyse(row); extra.push(row); }
  }
  return extra.length ? [...filterRows(extra,S.f),...filteredRows] : filteredRows;
}
function rowsFromCache(list){
  let changed=false;
  const rows=list.map(summary=>{
    const before=cache[summary.match_id];
    const row=rowFrom(summary);
    if(cache[summary.match_id]!==before) changed=true;
    return row;
  });
  if(changed) saveCache();
  return rows;
}
const currentRules = () => ({win:S.win,stomp:S.stomp});
const laneMode = () => S.T === 10;
const verdict = pct => classify(pct,currentRules());
const laneCompare = (match,rad,lane,t) => compareLane(match,rad,lane,t,currentRules());
const posCompare = (match,rad,t) => comparePositions(match,rad,t,currentRules());
const myGap = (row,t) => t===10 ? laneGoldTrend(row.an?.myL,row.m) : null;
function analyse(row){
  return analyseMatch(row,{minute:S.T,accountId:S.acc,rules:currentRules()});
}
