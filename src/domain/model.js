// Average rank tier is a medal code, not an MMR value.
function validAverageRank(v){return Number.isFinite(v) && v>=11 && v<=80?v:null;}
function validMedal(v){return Number.isInteger(v) && (v===80 || (v>=11 && v<=75 && v%10>=1 && v%10<=5));}
function matchMedal(row){
  const match=row.m??row.scoreboard;
  const average=validAverageRank(row.averageRank)??validAverageRank(match?.averageRank)??validAverageRank(row.scoreboard?.averageRank);
  if(average!=null){
    const codes=[80,...Array.from({length:7},(_,i)=>Array.from({length:5},(_,j)=>(i+1)*10+j+1)).flat()];
    return {tier:codes.sort((a,b)=>Math.abs(a-average)-Math.abs(b-average)||a-b)[0],source:"average",count:null};
  }
  const knownPlayers=m=>(m?.players??[]).filter(p=>validMedal(p.rank));
  const eligible=ps=>ps.length>=6 && [true,false].every(rad=>ps.filter(p=>p.rad===rad).length>=3);
  const primary=knownPlayers(match), secondary=knownPlayers(row.scoreboard);
  const known=eligible(primary)?primary:secondary;
  if(!eligible(known)) return null;
  const sorted=known.map(p=>p.rank).sort((a,b)=>a-b);
  return {tier:sorted[Math.floor((sorted.length-1)/2)],source:"median",count:known.length};
}
// Persist the compact v1 field names used by existing exports.
// Event absence is distinct from a present but empty event stream.
const MATCH_SCHEMA = 1;
const numeric = value => Number.isFinite(value) ? value : null;
const series = values => Array.isArray(values) ? Array.from(values,numeric) : [];

// Status registry describes effects, never score overrides per skill.
// Windows are conservative evidence horizons, not patch-specific durations.
const BENEFICIAL_STATUS = Object.freeze({
  dazzle_shallow_grave:["death_prevention",5,["modifier_dazzle_shallow_grave"]],
  oracle_false_promise:["protection",5,["modifier_oracle_false_promise"]],
  abaddon_aphotic_shield:["protection",5,["modifier_abaddon_aphotic_shield"]],
  lich_frost_shield:["protection",5,["modifier_lich_frost_shield"]],
  omniknight_repel:["protection",5,["modifier_omniknight_repel"]],
  treant_living_armor:["protection",5,["modifier_treant_living_armor"]],
  item_glimmer_cape:["protection",4,["modifier_item_glimmer_cape_fade","modifier_item_glimmer_cape"]],
  item_pipe:["protection",5,["modifier_item_pipe_barrier"]],
  item_crimson_guard:["protection",5,["modifier_item_crimson_guard_extra"]],
  item_force_staff:["escape",2,["modifier_item_forcestaff_active"]],
  item_hurricane_pike:["escape",2,["modifier_item_hurricane_pike_force_staff"]],
  ogre_magi_bloodlust:["offense",5,["modifier_ogre_magi_bloodlust"]],
  magnataur_empower:["offense",5,["modifier_magnataur_empower"]],
  legion_commander_press_the_attack:["offense",5,["modifier_legion_commander_press_the_attack"]],
  item_lotus_orb:["unverified",5,["modifier_item_lotus_orb_active"]],
  item_solar_crest:["protection",5,["modifier_item_solar_crest_armor_addition"]]
});
const BENEFICIAL_UNITS={death_prevention:1.5,protection:.5,escape:.5,offense:.5};
function beneficialDefinition(key){
  return Object.hasOwn(BENEFICIAL_STATUS,key)?BENEFICIAL_STATUS[key]:null;
}
// [application, verification, ally slot, ability/item, evidence, outcome time]
function validBeneficialEvent(e){
  if(!Array.isArray(e) || e.length!==6) return false;
  const [t,end,slot,key,evidence,outcome]=e;
  const def=beneficialDefinition(key);
  return !!def && Object.hasOwn(BENEFICIAL_UNITS,def[0]) &&
    [t,end,outcome].every(Number.isFinite) && t>=0 && end===outcome+10 && outcome>=t &&
    outcome<=t+def[1] && end<=t+15 && Number.isInteger(slot) &&
    evidence===(def[0]==="death_prevention"?"critical_hp":def[0]==="offense"?"modifier_conversion":"modifier_survival");
}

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
    ...(raw.activity ? {activity:{
      ...(Array.isArray(raw.activity.withAlly) && raw.activity.withAlly.length===5 &&
        raw.activity.withAlly.every(t=>Number.isInteger(t) && t>=0 && t<=raw.activity.lane && t%5===0)
        ? {withAlly:[...raw.activity.withAlly]} : {}),
      ...Object.fromEntries(["lane","solo","idle","start","peak","low"]
      .map(k=>[k,numeric(raw.activity[k])]))}} : {}),
    ...(raw.damage10 && typeof raw.damage10==="object" && !Array.isArray(raw.damage10) &&
      Object.values(raw.damage10).every(v=>Number.isFinite(v) && v>=0) ? {damage10:{...raw.damage10}} : {}),
    ...(Array.isArray(raw.laneHits)?{laneHits:raw.laneHits.filter(h=>Array.isArray(h) &&
      [1,3].includes(h[0]) && h[1]===raw.slot && Number.isInteger(h[2]) && Number.isFinite(h[3]) && h[3]>0 && Number.isInteger(h[4]) && h[4]>=0 && h[4]<5)}:{}),
    ...(Array.isArray(raw.beneficialEvents)?{beneficialEvents:raw.beneficialEvents.filter(validBeneficialEvent).map(e=>e.slice())}:{}),
    ...(Array.isArray(raw.supportEvents)?{supportEvents:raw.supportEvents.filter(x=>Array.isArray(x) &&
      Number.isFinite(x[0]) && x[0]>=0 && [1,2,3].includes(x[1]) && Number.isInteger(x[2]) &&
      Number.isFinite(x[3]) && (x[1]===1 || Number.isInteger(x[4])))
      .map(x=>x[1]===1 && Number.isFinite(x[5]) && x[5]<=x[0] && x[0]-x[5]<=5 ? x.slice(0,6):x.slice(0,5))}:{}),
    ...(Array.isArray(raw.counters)?{counters:raw.counters.filter(x=>Array.isArray(x) && x.length===4 &&
      Number.isFinite(x[0]) && x[0]>=0 && Number.isInteger(x[1]) && Number.isInteger(x[2]) && typeof x[3]==="boolean")}:{}),
    ...(Array.isArray(raw.wardKills)?{wardKills:raw.wardKills.filter(x=>Array.isArray(x) && x.length===2 &&
      Number.isFinite(x[0]) && x[0]>0 && Number.isInteger(x[1]))}:{}),
    ...(Array.isArray(raw.frontline)?{frontline:raw.frontline.filter(x=>Array.isArray(x) &&
      x.length===6 && Number.isFinite(x[0]) && x[0]>600 && Number.isInteger(x[1]) &&
      typeof x[2]==="boolean" && Number.isInteger(x[3]) && x[3]>=0 &&
      Number.isInteger(x[4]) && x[4]>=0 && x[4]<=100 && Number.isFinite(x[5]) &&
      x[5]<=x[0] && x[5]>=x[0]-12 && (x[2] || (x[3]>=400 && x[4]>=35)))}:{}),
    smokeKills:Array.isArray(raw.smokeKills)?raw.smokeKills.filter(e=>Array.isArray(e) &&
      Number.isFinite(e[0]) && typeof e[1]==="string").map(e=>e.slice(0,2)):[],
    ...(Array.isArray(raw.engagements)?{engagements:raw.engagements.filter(x=>Array.isArray(x) &&
      Number.isFinite(x[0]) && x[0]>600 && [0,1,2].includes(x[1]) && (x[2]===null || Number.isInteger(x[2])))
      .map(x=>Array.isArray(x[3]) && x[3].includes(raw.slot) && x[3].length>=2 && x[3].length<=10 &&
        x[3].every(Number.isInteger) && new Set(x[3]).size===x[3].length ? x.slice(0,4):x.slice(0,3))}:{}),
    ...(Array.isArray(raw.laneRuns) && raw.laneRuns.every((r,i)=>Array.isArray(r) &&
      Number.isInteger(r[0]) && r[0]>=30 && Number.isInteger(r[1]) && r[1]>r[0] && r[1]<=600 &&
      (!i || r[0]>=raw.laneRuns[i-1][1]) && [1,2,3].includes(r[2]) && Array.isArray(r[3]) &&
      r[3].every(x=>Array.isArray(x) && Number.isFinite(x[0]) && x[0]>=r[0] && x[0]<r[1] &&
        Number.isInteger(x[1]) && [0,1].includes(x[2]))) ? {laneRuns:raw.laneRuns}:{}),
    ...(Array.isArray(raw.pressureLog)?{pressureLog:raw.pressureLog.filter(e=>Array.isArray(e) &&
      [1,3].includes(e[0]) && Number.isFinite(e[1]) && e[1]>=30 && Number.isFinite(e[2]) &&
      e[2]>=e[1] && e[2]<=585 && e[2]-e[1]<=5.001 && Number.isFinite(e[3]) && e[3]>=250 &&
      [0,1,null].includes(e[4]) && Array.isArray(e[5]) && e[5].every(a=>Array.isArray(a) &&
        Number.isInteger(a[0]) && Number.isFinite(a[1]) && a[1]>=e[1] && a[1]<=e[2]+5 &&
        typeof a[2]==="boolean" && Number.isFinite(a[3]) && a[3]>=0))}:{}),
    ...(Array.isArray(raw.laneResponses)?{laneResponses:raw.laneResponses.filter(x=>Array.isArray(x) &&
      x.length===6 && Number.isFinite(x[0]) && x[0]>=30 && x[0]<=600 && Number.isInteger(x[1]) &&
      Number.isFinite(x[2]) && x[2]<=x[0] && x[2]>=x[0]-8 && (x[3]===null ||
      Number.isFinite(x[3]) && x[3]>=x[2]-1 && x[3]<=x[0]) && typeof x[4]==="boolean" && typeof x[5]==="boolean")}:{}),
    ...(Array.isArray(raw.farmLog)?{farmLog:raw.farmLog.filter(x=>Array.isArray(x) && Number.isInteger(x[0]) &&
      x[0]>=0 && x[0]<600 && [1,2,3].includes(x[1]))}:{}),
    ...(Array.isArray(raw.laneTrace)?{laneTrace:raw.laneTrace.filter(x=>Array.isArray(x) && x.length===5 &&
      x.every(Number.isInteger) && x[0]>=30 && x[0]<600 && [1,3].includes(x[1]) &&
      x[2]>=0 && x[2]<32 && x[3]>=0 && x[3]<=5 && x[4]>0)}:{}),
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
    ...(Number.isFinite(raw.allyHeal) && raw.allyHeal>=0 ? {allyHeal:raw.allyHeal}:{}),
    ...(Number.isFinite(raw.reportedSelfHeal) && raw.reportedSelfHeal>=0 ? {reportedSelfHeal:raw.reportedSelfHeal}:{}),
    ...(Number.isFinite(raw.reportedHeal) && raw.reportedHeal>=0 ? {reportedHeal:raw.reportedHeal}:{}),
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
    averageRank:validAverageRank(raw.averageRank),
    ga:series(raw.ga), xa:series(raw.xa),
    players:raw.players.map(p=>canonicalPlayer(p,raw.fixedPos,heroKey))
  };
  prepareMatch(match);
  match.fixedPos = match.players.length>0 && match.players.every(p=>p.positionMethod==="reported");
  return match;
}
