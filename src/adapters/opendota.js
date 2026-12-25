// Keep hero interactions by slot. Unit names can also refer to illusions,
// so target breakdowns stay separate from the official hero damage total.
function odCombatIndex(players,heroKey){
  const heroes=new Map();
  for(const p of players){
    const name=heroKey(p.hero_id);
    if(!name) continue;
    const key="npc_dota_hero_"+name;
    heroes.set(key,heroes.has(key)?null:p.player_slot);
  }
  const counts=map=>Object.entries(map || {}).filter(([key,n])=>
    /^[a-z0-9_]{1,90}$/i.test(key) && Number.isFinite(n) && n>0).sort((a,b)=>b[1]-a[1]);
  const targets=(map,slot)=>counts(map).map(([key,n])=>[heroes.get(key),n])
    .filter(([id])=>Number.isInteger(id) && (slot==null || (id<128)!==(slot<128)));
  const uses=x=>({
    abilities:counts(x?.ability_uses),items:counts(x?.item_uses),
    casts:Object.entries(x?.ability_targets || {}).filter(([key])=>/^[a-z0-9_]{1,90}$/i.test(key))
      .map(([key,map])=>[key,targets(map)]).filter(([,list])=>list.length)
  });
  const combat=players.map(p=>({
    slot:p.player_slot,...uses(p),dealt:targets(p.damage,p.player_slot),
    taken:targets(p.damage_taken,p.player_slot),
    sources:Object.entries(p.damage_targets || {}).filter(([key])=>/^[a-z0-9_]{0,90}$/i.test(key))
      .map(([key,map])=>[key,targets(map,p.player_slot)]).filter(([,list])=>list.length)
  }));
  return {combat,uses,targets,heroes};
}

// Match removals by handle and enemy hero. Expirations can name the owner.
function odSupport(m,heroes){
  const players=m.players || [];
  const valid=e=>Number.isInteger(e?.time) && e.time<=m.duration;
  const log=(events,accept,pack)=>Array.isArray(events) ? events.filter(e=>valid(e) && accept(e))
    .sort((a,b)=>a.time-b.time).map(pack) : null;
  const result=players.map(p=>({
    slot:p.player_slot,stuns:numeric(p.stuns),creeps:numeric(p.creeps_stacked),
    stacks:numeric(p.camps_stacked),stackTimeline:odMinutes(p,p.camps_stacked_t,ROLE_MAX),
    purchases:log(p.purchase_log,e=>typeof e.key==="string" && /^[a-z0-9_]{1,90}$/.test(e.key),e=>[e.time,e.key]),
    runes:log(p.runes_log,e=>/^\d{1,3}$/.test(e.key),e=>[e.time,+e.key])
  }));
  for(const [kind,counter] of [["obs","observer_kills"],["sen","sentry_kills"]]){
    const removed=new Map(players.map(p=>[p.player_slot,[]]));
    const seen=new Set();
    for(const [i,p] of players.entries()){
      const handles=new Map();
      const placed=log(p[kind+"_log"],()=>true,e=>{
        if(Number.isInteger(e.ehandle)) handles.set(e.ehandle,e.time);
        return e.time;
      });
      result[i][kind]={placed,count:numeric(p[kind+"_placed"]),kills:numeric(p[counter])};
      const left=p[kind+"_left_log"];
      if(!Array.isArray(left)) continue;
      for(const e of left){
        const slot=heroes.get(e?.attackername);
        if(!valid(e) || !Number.isInteger(slot) || (slot<128)===(p.player_slot<128) ||
          !handles.has(e.ehandle) || e.time<handles.get(e.ehandle) || seen.has(e.ehandle)) continue;
        seen.add(e.ehandle);
        removed.get(slot).push([e.time,p.player_slot,e.time-handles.get(e.ehandle)]);
      }
    }
    for(const s of result){
      const rows=removed.get(s.slot).sort((a,b)=>a[0]-b[0]);
      s[kind].removed=rows.length || s[kind].kills===0 ? rows : null;
    }
  }
  return result;
}

function openDotaEvents(m,heroKey=()=>""){
  const {combat,uses,targets,heroes}=odCombatIndex(m.players || [],heroKey);
  const support=odSupport(m,heroes);
  const objectives=[];
  const types=new Map([["CHAT_MESSAGE_ROSHAN_KILL","roshan"],["CHAT_MESSAGE_AEGIS","aegis"],
    ["CHAT_MESSAGE_FIRSTBLOOD","firstBlood"],["CHAT_MESSAGE_AEGIS_STOLEN","steal"]]);
  const buildings=[], buybacks=[], absences=[];
  const valid=t=>Number.isInteger(t) && t>=0 && t<=m.duration;
  for(let e of m.objectives || []){
    if(e?.type==="building_kill" && /^npc_dota_(goodguys|badguys)_fort$/.test(e.key) &&
      e.time===m.duration+1) e={...e,time:m.duration};
    if(!valid(e?.time)) continue;
    const slot=Number.isInteger(e.player_slot)?e.player_slot:null;
    if(types.has(e.type)){
      const rad=e.team===2?true:e.team===3?false:slot==null?null:slot<128;
      objectives.push({time:e.time,kind:types.get(e.type),slot,rad,
        victim:Number.isInteger(e.victim_player_slot)?e.victim_player_slot:null});
    }
    if(e.type!=="building_kill") continue;
    const tower=/^npc_dota_(goodguys|badguys)_(tower[1-4](?:_top|_mid|_bot)?|(?:range|melee)_rax_(?:top|mid|bot)|fort)$/.exec(e.key);
    if(tower) objectives.push({time:e.time,kind:"building",building:tower[2],rad:tower[1]==="goodguys",slot});
    const key=/^npc_dota_(goodguys|badguys)_(fort|tower4|(?:range|melee)_rax_(?:top|mid|bot))$/.exec(e.key);
    if(!key) continue;
    buildings.push({time:e.time,rad:key[1]==="goodguys",kind:key[2],slot:Number.isInteger(e.player_slot)?e.player_slot:null});
  }
  for(const p of m.players || []){
    const slot=p.player_slot;
    for(const e of p.buyback_log || []) if(valid(e.time)) buybacks.push({slot,time:e.time});
    let start=null;
    const record=end=>{
      if(start!==null && end-start>=300)
        absences.push({slot,start,end,returned:end<m.duration,abandon:p.abandons===1});
      start=null;
    };
    for(const e of [...(p.connection_log || [])].sort((a,b)=>a.time-b.time)){
      if(!valid(e.time)) continue;
      if(e.event==="disconnect" && start===null) start=e.time;
      if(e.event==="reconnect") record(e.time);
    }
    record(m.duration);
  }
  const fights=[];
  for(const fight of m.teamfights || []){
    if(!valid(fight.start) || !valid(fight.end) || fight.end<fight.start || fight.players?.length!==10) continue;
    const players=fight.players.map((x,i)=>{
      const slot=i<5?i:128+i-5;
      return {slot,damage:numeric(x?.damage),deaths:numeric(x?.deaths),
        gold:numeric(x?.gold_delta),xp:numeric(x?.xp_delta),healing:numeric(x?.healing),
        buybacks:numeric(x?.buybacks),kills:targets(x?.killed,slot),...uses(x)};
    });
    fights.push({start:fight.start,end:fight.end,players});
  }
  return {fights,combat,support,objectives,buildings:buildings.sort((a,b)=>a.time-b.time),buybacks,absences};
}

/* ---------- 数据整理 ---------- */
// Preserve minute indices when a parser skips a sample or includes pregame time.
function odMinutes(p,values,limit){
  if(!Array.isArray(values)) return [];
  const result=[];
  for(let i=0;i<values.length;i++){
    const seconds=p.times?.length ? p.times[i] : i*60;
    if(!Number.isInteger(seconds) || seconds<0 || seconds%60 || seconds>limit*60) continue;
    const v=values[i];
    result[seconds/60]=Number.isFinite(v) && v>=0 ? v : null;
  }
  return result;
}

// A second event at the same time against the same hero makes the link ambiguous.
function odKillIndex(players){
  const index=new Map();
  for(const p of players){
    for(const e of Array.isArray(p.kills_log) ? p.kills_log : []){
      if(!Number.isFinite(e?.time) || !e.key) continue;
      const id=e.time+":"+e.key;
      index.set(id,index.has(id) ? null : p.player_slot);
    }
  }
  return index;
}

// The scoreboard can include healing that is absent from both the target
// breakdown and the allied healing timeline. Keep the original for audit.
function odAllyHealing(p,players,duration,heroKey,series){
  const reported=p.hero_healing, byTarget=p.healing;
  if(!(reported>0) || !Number.isFinite(reported) || !byTarget ||
    !Object.keys(byTarget).length || players.length!==10 || !(duration>=60)) return {};
  const names=players.map(q=>heroKey(q.hero_id));
  if(names.some(n=>!n) || new Set(names).size!==10) return {};
  const team=players.filter(q=>(q.player_slot<128)===(p.player_slot<128) && q.player_slot!==p.player_slot);
  if(team.length!==4) return {};
  const ownKey="npc_dota_hero_"+heroKey(p.hero_id);
  if(!Object.hasOwn(byTarget,ownKey) && !team.some(q=>Object.hasOwn(byTarget,"npc_dota_hero_"+heroKey(q.hero_id)))) return {};
  let total=0;
  for(const ally of team){
    const key="npc_dota_hero_"+heroKey(ally.hero_id);
    if(!Object.hasOwn(byTarget,key)) continue;
    const n=byTarget[key];
    if(!Number.isFinite(n) || n<0) return {};
    total+=n;
  }
  const last=Math.floor(duration/60);
  if(total>=reported || series[last]!==total) return {};
  for(let i=0;i<=last;i++) if(!Number.isFinite(series[i]) || (i && series[i]<series[i-1])) return {};
  const self=byTarget[ownKey];
  return {allyHeal:total,...(Number.isFinite(self) && self>=0?{reportedSelfHeal:self}:{})};
}

function odPhaseData(p,players,duration,heroKey,killIndex){
  const limit=duration>0 ? Math.min(360,Math.floor(duration/60)) : ROLE_MAX;
  const samples=values=>odMinutes(p,values,limit);
  const healt=samples(p.hero_healing_t);
  const complete=(log,total)=>Array.isArray(log) && log.length===total &&
    log.every(e=>Number.isFinite(e?.time) && e.time<=duration);
  const deaths=complete(p.deaths_log,p.deaths) ? p.deaths_log : null;
  const assists=complete(p.assists_log,p.assists) ? p.assists_log : null;
  const assistLog=[];
  // Unmatched assists still count toward KDA. Credit a gank only on a unique allied kill.
  const rad=p.player_slot<128;
  for(const {time,key} of assists || []){
    const killer=killIndex.get(time+":"+key);
    if(!key || killer==null || killer===p.player_slot || (killer<128)!==rad) continue;
    const targets=players.filter(q=>(q.player_slot<128)!==rad && heroKey(q.hero_id) &&
      key==="npc_dota_hero_"+heroKey(q.hero_id));
    if(targets.length===1) assistLog.push([time,targets[0].player_slot]);
  }
  return {
    hasKills:complete(p.kills_log,p.kills),
    hasDeaths:Array.isArray(p.deaths_log) ? deaths!==null : undefined,
    smokeKills:(Array.isArray(p.kills_log)?p.kills_log:[]).filter(e=>e?.smoke===true).map(e=>[e.time,e.key]),
    phaseData:true,nwt:samples(p.networth_t),hdt:samples(p.hero_damage_t),
    tdt:samples(p.tower_damage_t),healt,heal:p.hero_healing,
    ...odAllyHealing(p,players,duration,heroKey,healt),
    dl:deaths?.map(e=>e.time),deathLoss:deaths?.map(e=>e.gold_lost>=0 ? e.gold_lost : null),
    assistTimes:assists?.map(e=>e.time),assistLog:assists ? assistLog : null
  };
}

function adaptOpenDota(m, heroKey=()=>""){
  const bm = b => { if(!b) return null; const o = {}; for(const k in b) if(b[k] && b[k].pct != null) o[k] = Math.round(b[k].pct * 100) / 100; return o; };
  const ps = m.players || [];
  const killIndex=odKillIndex(ps);
  return canonicalMatch({events:openDotaEvents(m,heroKey),id:m.match_id, start:m.start_time, dur:m.duration, mode:m.game_mode, lobby:m.lobby_type, rw:m.radiant_win,
    radiantScore:m.radiant_score,direScore:m.dire_score,averageRank:validAverageRank(m.average_rank)??validAverageRank(m.avg_rank_tier),
    parsed:ps.some(p => Array.isArray(p.gold_t) && p.gold_t.length > 1),
    ga:m.radiant_gold_adv || [], xa:m.radiant_xp_adv || [],
    players:ps.map(p => ({slot:p.player_slot, rad:p.player_slot < 128, hero:p.hero_id, name:p.personaname || "", acc:p.account_id || null,
      missing:["k","d","a","lh","dn"].filter((_,i)=>!Number.isFinite([p.kills,p.deaths,p.assists,p.last_hits,p.denies][i])),
      lane:p.lane || 0, lr:p.lane_role || 0, k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.last_hits | 0, dn:p.denies | 0,
      gpm:p.gold_per_min, xpm:p.xp_per_min, nw:p.net_worth, level:p.level, hasAssists:Number.isInteger(p.assists), hd:p.hero_damage, td:p.tower_damage,
      items:[p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5], nt:p.item_neutral, rank:p.rank_tier,
      bm:bm(p.benchmarks), g:odMinutes(p,p.gold_t,ROLE_MAX), x:odMinutes(p,p.xp_t,ROLE_MAX),
      lht:odMinutes(p,p.lh_t,ROLE_MAX), dnt:odMinutes(p,p.dn_t,ROLE_MAX),
      ...odPhaseData(p,ps,m.duration,heroKey,killIndex),
      kl:(Array.isArray(p.kills_log) ? p.kills_log : []).filter(e => Number.isFinite(e?.time)).map(e => [e.time, e.key])}))}, "opendota", heroKey);
}

function adaptRow(x, match){
  const rad = x.player_slot < 128;
  return {id:x.match_id, slot:x.player_slot, rad, hero:x.hero_id, win:rad === !!x.radiant_win, k:x.kills | 0, d:x.deaths | 0, a:x.assists | 0,
    start:x.start_time, averageRank:validAverageRank(x.average_rank)??validAverageRank(x.avg_rank_tier), dur:x.duration | 0, mode:x.game_mode, lobby:x.lobby_type, gpm:x.gold_per_min, xpm:x.xp_per_min, lh:x.last_hits, dn:x.denies,
    hd:x.hero_damage, td:x.tower_damage, items:[x.item_0, x.item_1, x.item_2, x.item_3, x.item_4, x.item_5], party:x.party_size,
    parsed:x.version === undefined ? undefined : x.version != null, m:match ?? null};
}
