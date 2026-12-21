// Persist the compact v1 field names used by existing exports.
// Event absence is distinct from a present but empty event stream.
const MATCH_SCHEMA = 1;
const numeric = value => Number.isFinite(value) ? value : null;
const series = values => Array.isArray(values) ? Array.from(values,numeric) : [];

function canonicalTactics(raw){
  if(!raw) return null;
  const rows=(values,length)=>Array.isArray(values) ? values.filter(v=>
    Array.isArray(v) && length.includes(v.length) && Number.isFinite(v[0]) &&
    v.every(n=>n===null || Number.isFinite(n))) : [];
  const actions=[];
  for(const entry of Array.isArray(raw.actions)?raw.actions:[]){
    if(!Array.isArray(entry)) continue;
    const [type,key,uses]=entry;
    if(![5,6].includes(type) || typeof key!=="string" || !/^[a-z0-9_]{1,100}$/i.test(key)) continue;
    actions.push([type,key,rows(uses,[2])]);
  }
  return {actions,teleports:rows(raw.teleports,[1,6]),clashes:rows(raw.clashes,[9])};
}

function canonicalPlayer(raw, fixed, heroKey){
  if(!Number.isInteger(raw?.slot)) throw new TypeError("Invalid player slot");
  const position = raw.declaredPosition ?? (fixed ? raw.pos : null);
  return {
    ...(raw.conduct ? {conduct:{
      farm:(Array.isArray(raw.conduct.farm)?raw.conduct.farm:[]).filter(v=>Array.isArray(v) && v.length===4 && v.every(Number.isInteger)),
      blocks:(Array.isArray(raw.conduct.blocks)?raw.conduct.blocks:[]).filter(v=>Array.isArray(v) && v.length===3 && v.every(Number.isInteger)),
      missed:series(raw.conduct.missed).filter(Number.isInteger)
    }} : {}),
    ...(Array.isArray(raw.siege) && raw.siege.length===6 && raw.siege.every(n=>Number.isFinite(n) && n>=0)
      ? {siege:[...raw.siege]} : {}),
    ...(raw.activity ? {activity:Object.fromEntries(["lane","solo","idle","start","peak","low"]
      .map(k=>[k,numeric(raw.activity[k])]))} : {}),
    tactics:canonicalTactics(raw.tactics),
    missing:Array.isArray(raw.missing)?[...raw.missing]:[],
    slot:raw.slot, rad:raw.slot<128, hero:raw.hero, heroKey:heroKey(raw.hero) || raw.heroKey || "",
    name:raw.name || "", acc:raw.acc ?? null, lane:raw.lane || 0, lr:raw.lr || 0,
    declaredPosition:Number.isInteger(position) && position>=1 && position<=5 ? position : null,
    k:raw.k ?? 0, d:raw.d ?? 0, a:raw.a ?? 0, lh:raw.lh ?? 0, dn:raw.dn ?? 0,
    gpm:numeric(raw.gpm), xpm:numeric(raw.xpm), nw:numeric(raw.nw), totalXp:numeric(raw.totalXp),
    level:numeric(raw.level), hd:numeric(raw.hd), td:numeric(raw.td), rank:raw.rank ?? null,
    items:Array.isArray(raw.items) ? [...raw.items] : [], nt:raw.nt ?? null, bm:raw.bm ?? null,
    g:series(raw.g), x:series(raw.x), lht:series(raw.lht), dnt:series(raw.dnt),
    hdt:series(raw.hdt), levels:series(raw.levels),
    phaseData:raw.phaseData===true,nwt:series(raw.nwt),tdt:series(raw.tdt),healt:series(raw.healt),heal:numeric(raw.heal),
    deathLoss:series(raw.deathLoss),
    lossTimes:Array.isArray(raw.lossTimes) && raw.lossTimes.every(Number.isFinite) ? [...raw.lossTimes] : null,
    assistTimes:Array.isArray(raw.assistTimes) && raw.assistTimes.length===raw.a &&
      raw.assistTimes.every(Number.isFinite) ? [...raw.assistTimes] : null,
    kda:Array.isArray(raw.kda) ? raw.kda.map(v=>Array.isArray(v)?series(v):null) : [],
    hasAssists:raw.hasAssists, hasKills:raw.hasKills ?? Array.isArray(raw.kl), hasDeaths:raw.hasDeaths ?? (Array.isArray(raw.dl) ? true : undefined),
    assistLog:Array.isArray(raw.assistLog) ? raw.assistLog.filter(e=>
      Array.isArray(e) && Number.isFinite(e[0]) && Number.isInteger(e[1])) : null,
    kl:Array.isArray(raw.kl) ? raw.kl.filter(e=>Array.isArray(e) && Number.isFinite(e[0])) : [],
    dl:Array.isArray(raw.dl) ? raw.dl.filter(Number.isFinite) : null
  };
}

function canonicalMatch(raw, source, heroKey=()=>""){
  if(!Array.isArray(raw?.players) || !["opendota","stratz","replay"].includes(source))
    throw new TypeError("Invalid match or source");
  const match = {
    provenance:matchProvenance(raw.provenance,source),
    events:raw.events && ["buildings","buybacks","absences"].every(k=>Array.isArray(raw.events[k])) ?
      {fights:Array.isArray(raw.events.fights)?raw.events.fights.filter(f=>
         Number.isInteger(f?.start) && Number.isInteger(f.end) && Array.isArray(f.players) &&
         f.players.every(p=>Number.isInteger(p?.slot))).sort((a,b)=>a.start-b.start):null,
       support:Array.isArray(raw.events.support)?raw.events.support.filter(p=>Number.isInteger(p?.slot)):null,
       combat:Array.isArray(raw.events.combat)?raw.events.combat.filter(p=>Number.isInteger(p?.slot)):null,
       objectives:Array.isArray(raw.events.objectives)?raw.events.objectives.filter(e=>
         Number.isInteger(e?.time) && e.time>=0 && e.time<=raw.dur &&
         ["firstBlood","roshan","aegis","steal","building"].includes(e.kind)).sort((a,b)=>a.time-b.time):null,
       buildings:raw.events.buildings.filter(b=>Number.isInteger(b?.time) && typeof b.kind==="string" && typeof b.rad==="boolean"),
       buybacks:raw.events.buybacks.filter(b=>Number.isInteger(b?.time) && Number.isInteger(b.slot)),
       absences:raw.events.absences.filter(a=>Number.isInteger(a?.slot) && Number.isInteger(a.start) && Number.isInteger(a.end) && a.end-a.start>=300)} : null,
    schemaVersion:MATCH_SCHEMA, src:source, id:raw.id, start:raw.start ?? null, dur:raw.dur ?? 0,
    mode:raw.mode ?? null, lobby:raw.lobby ?? null, rw:!!raw.rw, winnerKnown:raw.winnerKnown ?? (typeof raw.rw==="boolean"), parsed:!!raw.parsed,
    radiantScore:numeric(raw.radiantScore),direScore:numeric(raw.direScore),
    ga:series(raw.ga), xa:series(raw.xa),
    players:raw.players.map(p=>canonicalPlayer(p,raw.fixedPos,heroKey))
  };
  prepareMatch(match);
  match.fixedPos = match.players.length>0 && match.players.every(p=>p.positionMethod==="reported");
  return match;
}
