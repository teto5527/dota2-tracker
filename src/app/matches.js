// Browser boundary: inject preferences, hero metadata and local match lookup.
const heroKeyFor = id => hero(id)[2];
const slim = payload => adaptOpenDota(payload, heroKeyFor);
const fromStratz = payload => adaptStratz(payload, heroKeyFor);
const fromReplay = (result,base,row,file) => adaptReplay(result,base,row,file,heroKeyFor,itemId);

function readMatch(raw){
  if(!raw) return null;
  if(raw.schemaVersion===MATCH_SCHEMA && raw._v!==0) return raw;
  return canonicalMatch(raw,raw.src || "opendota",heroKeyFor);
}
function rowFrom(summary){
  const id = summary.match_id;
  const match = readMatch(cache[id]);
  if(match) cache[id] = match;
  return adaptRow(summary,match);
}
const currentRules = () => ({win:S.win,stomp:S.stomp});
const laneMode = () => S.T === 10;
const verdict = pct => classify(pct,currentRules());
const laneCompare = (match,rad,lane,t) => compareLane(match,rad,lane,t,currentRules());
const posCompare = (match,rad,t) => comparePositions(match,rad,t,currentRules());
const laneGap = (comparison,match,me,t) => estimateGap(comparison,match,me,t,currentRules());
const myGap = (row,t) => estimatePlayerGap(row,t,currentRules());
function analyse(row){
  return analyseMatch(row,{minute:S.T,accountId:S.acc,rules:currentRules()});
}
