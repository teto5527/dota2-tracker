// A missing delta invalidates later cumulative samples, not earlier ones.
function cumOf(values,limit=ROLE_MAX){
  if(!Array.isArray(values) || !values.length) return [];
  const result=[0];
  for(const v of values.slice(0,limit)){
    if(!Number.isFinite(v) || v<0) break;
    result.push(result[result.length-1]+v);
  }
  return result;
}
function szLevels(times,level){
  if(!Array.isArray(times) || !times.length || times[0]>0 || times.length>30 ||
     (Number.isInteger(level) && level!==times.length) ||
     times.some((t,i)=>!Number.isFinite(t) || (i && t<times[i-1]))) return [];
  return Array.from({length:ROLE_MAX+1},(_,i)=>times.filter(t=>t<=i*60).length);
}

function szEvents(p,players,duration,heroKey){
  const s=p.stats;
  const complete=(rows,total)=>Array.isArray(rows) && rows.length===total &&
    rows.every(e=>Number.isFinite(e?.time) && e.time<=duration);
  const kills=complete(s.killEvents,p.kills)?s.killEvents:null;
  const deaths=complete(s.deathEvents,p.deaths)?s.deathEvents:null;
  const assists=complete(s.assistEvents,p.assists)?s.assistEvents:null;
  // A target ID alone cannot establish identity. Require an opposing hero
  // and exactly one matching victim death at the logged second.
  const victim=e=>{
    if(!Number.isInteger(e.target)) return null;
    const targets=players.filter(q=>q.isRadiant!==p.isRadiant && q.hero?.id===e.target &&
      complete(q.stats.deathEvents,q.deaths) && q.stats.deathEvents.some(d=>d.time===e.time));
    return targets.length===1?targets[0]:null;
  };
  const links=[];
  for(const e of assists || []){
    const target=victim(e);
    if(!target) continue;
    const allies=players.filter(q=>q.isRadiant===p.isRadiant && complete(q.stats.killEvents,q.kills) &&
      q.stats.killEvents.some(k=>k.time===e.time && k.target===e.target));
    if(allies.length===1 && allies[0]!==p) links.push([e.time,target.slot]);
  }
  return {
    hasAssists:Number.isInteger(p.assists),hasKills:!!kills,hasDeaths:!!deaths,
    kl:(kills || []).map(e=>[e.time,victim(e) && heroKey(e.target)?"npc_dota_hero_"+heroKey(e.target):null]),
    dl:deaths?.map(e=>e.time),deathLoss:deaths?.map(e=>Number.isFinite(e.goldLost) && e.goldLost>=0?e.goldLost:null),
    assistTimes:assists?.map(e=>e.time),assistLog:assists?links:null
  };
}
function adaptStratz(sm, heroKey=()=>""){
  const ps = (sm && sm.players || []).filter(Boolean);
  if(!sm || !sm.parsedDateTime || ps.length!==10 || ps.filter(p=>p.isRadiant===true).length!==5 || ps.filter(p=>p.isRadiant===false).length!==5 || !ps.every(p => p.stats && Array.isArray(p.stats.networthPerMinute) && p.stats.networthPerMinute.length > 1)) return null;
  const LM = {SAFE_LANE:1, MID_LANE:2, OFF_LANE:3, JUNGLE:4, ROAMING:0}, idx = {r:0, d:0};
  const roster=ps.slice().sort((a,b)=>(a.playerSlot || 0)-(b.playerSlot || 0))
    .map(p=>({...p,slot:p.isRadiant?idx.r++:128+idx.d++}));
  const players=roster.map(p=>{
    const rad = !!p.isRadiant, lr = LM[p.lane] != null ? LM[p.lane] : 0, s = p.stats, pm = /POSITION_(\d)/.exec(p.position || "");
    return {slot:p.slot, rad, hero:p.hero && p.hero.id, name:(p.steamAccount && p.steamAccount.name) || "", acc:p.steamAccountId || null,
      lane:lr === 2 ? 2 : lr === 1 ? (rad ? 1 : 3) : lr === 3 ? (rad ? 3 : 1) : lr === 4 ? 4 : 0, lr, declaredPosition:pm ? +pm[1] : null,
      missing:["k","d","a","lh","dn"].filter((_,i)=>!Number.isFinite([p.kills,p.deaths,p.assists,p.numLastHits,p.numDenies][i])),
      k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.numLastHits | 0, dn:p.numDenies | 0, gpm:p.goldPerMinute, xpm:p.experiencePerMinute, nw:p.networth, hd:p.heroDamage, td:p.towerDamage,
      items:[p.item0Id, p.item1Id, p.item2Id, p.item3Id, p.item4Id, p.item5Id], nt:p.neutral0Id, rank:null, bm:null,
      g:s.networthPerMinute.slice(0,ROLE_MAX+1),nwt:s.networthPerMinute.slice(0,ROLE_MAX+1),
      x:cumOf(s.experiencePerMinute),lht:cumOf(s.lastHitsPerMinute),dnt:cumOf(s.deniesPerMinute),
      level:p.level,levels:szLevels(s.level,p.level),heal:p.heroHealing,
      hdt:cumOf(s.heroDamagePerMinute),tdt:cumOf(s.towerDamagePerMinute),healt:cumOf(s.healPerMinute,360),
      ...szEvents(p,roster,sm.durationSeconds,heroKey)};
  });
  return canonicalMatch({id:sm.id, start:sm.startDateTime, dur:sm.durationSeconds, rw:sm.didRadiantWin, parsed:true, src:"stratz", fixedPos:players.every(p => p.declaredPosition),
    ga:sm.radiantNetworthLeads || [], xa:sm.radiantExperienceLeads || [], players}, "stratz", heroKey);
}
