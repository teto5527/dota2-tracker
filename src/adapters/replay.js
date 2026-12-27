const steamAcc = s => { try{ return s && s !== "0" ? Number(BigInt(s) - 76561197960265728n) : null; }catch(e){ return null; } };
// Combat log identifiers are hero names, not player IDs. Never assign
// events when a hero is missing or represented by more than one player.
function replayTactics(res,players,heroKey){
  if(!Array.isArray(res.actions)) return;
  const byName=new Map(),groups=new Map();
  for(const p of players){
    const key=heroKey(p.hero);
    if(!key) continue;
    const name="npc_dota_hero_"+key;
    byName.set(name,byName.has(name)?null:p);
    groups.set(p,new Map());
  }
  // Match combat-log identities to the same-second positions. Missing data
  // and ambiguous hero names must not create a zero-damage support.
  // Preserve hero-to-hero totals independently of map sampling, including rotations.
  if(Array.isArray(res.laneHits) && players.length===10 && byName.size===10 && [...byName.values()].every(Boolean)){
    const totals=new Map(players.map(p=>[p,{}]));
    let observed=false;
    for(const [t,from,to,value] of res.laneHits){
      const a=byName.get(from),b=byName.get(to);
      if(!a || !b || a.rad===b.rad || !Number.isFinite(t) || t<0 || t>=600 || !Number.isFinite(value) || value<=0) continue;
      const row=totals.get(a);
      row[b.slot]=(row[b.slot]??0)+value;
      observed=true;
    }
    if(observed) for(const p of players) p.damage10=totals.get(p);
  }
  const samples=res.laneSamples;
  if(Array.isArray(samples) && Array.isArray(res.laneHits) && players.length===10 &&
     byName.size===10 && [...byName.values()].every(Boolean)){
    const pid=new Map(players.map((p,i)=>[p,res.players[i].pid]));
    const snapshots=samples.slice(0,600).map(rows=>Array.isArray(rows) && rows.length===10 && rows.every(Array.isArray)
      ? new Map(rows) : null);
    const hits=new Map();
    if(new Set(pid.values()).size===10 && snapshots.filter(s=>s?.size===10 && [...pid.values()].every(id=>s.has(id))).length>=480){
      for(const [t,from,to,value] of res.laneHits){
        const a=byName.get(from),b=byName.get(to),s=snapshots[t];
        if(!a || !b || a.rad===b.rad || s?.size!==10 || !Number.isFinite(value) || value<=0) continue;
        const lane=s.get(pid.get(a));
        if(![1,3].includes(lane) || lane!==s.get(pid.get(b))) continue;
        const bucket=Math.floor(t/120),id=[lane,a.slot,b.slot,bucket].join("/");
        if(!hits.has(id)) hits.set(id,[lane,a.slot,b.slot,0,bucket]);
        hits.get(id)[3]+=value;
      }
      if(hits.size) for(const p of players) p.laneHits=[...hits.values()].filter(h=>h[1]===p.slot);
    }
  }
  if(Array.isArray(res.farmLog) && byName.size===10 && [...byName.values()].every(Boolean)){
    for(const [t,name,kind] of res.farmLog){
      const p=byName.get(name);
      if(p && Number.isInteger(t) && t>=0 && t<600 && [1,2,3].includes(kind))
        (p.farmLog??=[]).push([t,kind]);
    }
  }
  for(const [i,owner] of players.entries()){
    const near=res.players[i].wardNear;
    if(!near?.length) continue;
    for(const foe of players.filter(q=>q.rad!==owner.rad)){
      for(const death of foe.dl){
        if(near.some(([time,slot])=>slot===foe.slot && death-time>=3 && death-time<=15))
          (owner.wardKills??=[]).push([death,foe.slot]);
      }
    }
  }
  replayEngagements(res,players,byName);
  replayLaneVisits(res,players,byName);
  replaySupportEvents(res,players,byName);
  for(const [t,actor,name,target,type] of res.actions){
    const p=byName.get(actor);
    if(!p || !Number.isFinite(t) || ![5,6].includes(type) || !/^[a-z0-9_]{1,100}$/i.test(name)) continue;
    const map=groups.get(p);
    if(!map.has(name)) map.set(name,[type,name,[]]);
    map.get(name)[2].push([t,byName.get(target)?.slot ?? null]);
  }
  for(const [i,p] of players.entries()){
    const raw=res.players[i],group=groups.get(p);
    const actions=group?[...group.values()]:[];
    const tps=group?.get("item_tpscroll")?.[2] || [];
    const jumps=raw.jumps || [],used=new Set();
    const teleports=tps.map(([t])=>{
      const candidates=jumps.filter(j=>!used.has(j) && j[5]<=t && j[0]-t>=2 && j[0]-t<=8);
      if(candidates.length!==1) return [t];
      const jump=candidates[0];
      if(tps.filter(([other])=>jump[0]-other>=2 && jump[0]-other<=8).length!==1) return [t];
      used.add(jump);
      return [t,...jump.slice(0,5)];
    });
    p.tactics={actions,teleports,clashes:raw.clashes || []};
  }
}

function adaptReplay(res, base, row, file, heroKey, itemId){
  const durMin = Math.max(1, (res.dur || 0) / 60), byPid = new Map();
  const players = res.players.map(p => {
    const rad = p.team === 2, slot = rad ? p.slot : 128 + p.slot;
    let steam = p.steam; if(!steam || steam === "0"){ const f = (res.info || []).find(x => x.name === p.name && x.team === p.team); steam = f && f.steam; }
    const c = p.pos || {}, ln = {top:c.top | 0, mid:c.mid | 0, bot:c.bot | 0}, tot = ln.top + ln.mid + ln.bot + (c.jng | 0);
    const best = Object.keys(ln).sort((x, y) => ln[y] - ln[x])[0];
    const lane = !tot ? 0 : ln[best] / tot >= .4 ? {top:3, mid:2, bot:1}[best] : 4;
    const o = {siege:p.siege,activity:p.activity,laneTrace:p.laneTrace,conduct:p.conduct,slot, rad, hero:p.hero, name:p.name, acc:steamAcc(steam),
      missing:["k","d","a","lh","dn"].filter(key=>!Number.isFinite(p[key])),
      lane, lr:lane === 2 ? 2 : lane === 4 ? 4 : lane === 0 ? 0 : (lane === 1) === rad ? 1 : 3,
      k:p.k | 0, d:p.d | 0, a:p.a | 0, lh:p.lh | 0, dn:p.dn | 0,
      gpm:p.gold != null ? Math.round(p.gold / durMin) : null, xpm:p.xp != null ? Math.round(p.xp / durMin) : null,
      nwt:p.nwt,tdt:p.tdt,healt:p.healt,heal:p.heal,
      hasAssists:Number.isInteger(p.a), kda:p.kda,hdt:p.hdt,levels:p.levels, level:p.level, totalXp:p.xp, nw:p.nw, hd:p.hd, td:p.td,
      items:(p.items || []).map(itemId), nt:itemId(p.nt), rank:null, bm:null,
      g:(p.g || []).slice(0, ROLE_MAX + 1), x:(p.x || []).slice(0, ROLE_MAX + 1), lht:(p.lht || []).slice(0, ROLE_MAX + 1), dnt:(p.dnt || []).slice(0, ROLE_MAX + 1), kl:[], dl:[]};
    byPid.set(p.pid, o); return o;
  });
  (res.kills || []).forEach(([t, killer, victim]) => { if(!Number.isFinite(t)) return; const v = byPid.get(victim), k = byPid.get(killer);
    if(v) v.dl.push(t); if(k && v && k.rad !== v.rad) k.kl.push([t, "npc_dota_hero_" + heroKey(v.hero)]); });
  // A counter change alone has no victim. Require one unambiguous enemy death
  // credited to a teammate in the sample interval (allow 150 ms packet skew).
  for(const raw of res.players){
    const player = byPid.get(raw.pid);
    if(!Array.isArray(raw.assistWindows)) continue;
    player.assistLog = [];
    const used = new Set();
    for(const [from,to] of raw.assistWindows){
      const nearby = (res.kills || []).filter(([time,,victim])=>{
        const target = byPid.get(victim);
        return target && target.rad!==player.rad && Number.isFinite(time) &&
          time>=from-.15 && time<=to+.15;
      });
      if(nearby.length!==1) continue;
      const [time,killer,victim] = nearby[0];
      const key = time+":"+victim;
      if(used.has(key) || killer===raw.pid || byPid.get(killer)?.rad!==player.rad) continue;
      used.add(key);
      player.assistLog.push([time,byPid.get(victim).slot]);
    }
  }
  replayTactics(res,players,heroKey);
  const fullGa = res.ga || [];
  const estimatedStart=Number.isFinite(res.endTime) && res.endTime>res.dur ?
    Math.round(res.endTime-res.dur) : Math.round(file.lastModified / 1000);
  const replay=canonicalMatch({id:+res.matchId, start:row?.start || estimatedStart, dur:res.dur || 0,
    mode:row?.mode??res.gameMode, lobby:row?.lobby,
    rw:[2,3].includes(res.winner) ? res.winner === 2 : null, parsed:true, ga:fullGa, players}, "replay", heroKey);
  if(!base || base.match_id!==replay.id) return replay;
  return fuseMatches(replay,adaptOpenDota(base,heroKey)) ?? replay;
}

// A cast is not a contribution. Only specific, corroborated outcomes
// qualify; missing telemetry stays missing rather than becoming zero output.
function replayBeneficialStatuses(res,players,byName,targets){
  const modifiers=new Map();
  for(const [key,def] of Object.entries(BENEFICIAL_STATUS))
    for(const modifier of def[2]) modifiers.set(modifier,key);
  const apps=[],removals=new Map();
  const add=(t,actor,target,key,observed)=>{
    const p=byName.get(actor),ally=byName.get(target),def=beneficialDefinition(key);
    if(!p || !ally || p===ally || p.rad!==ally.rad || !def ||
       !Object.hasOwn(BENEFICIAL_UNITS,def[0]) || !Number.isFinite(t) || t<0 || t>res.dur) return;
    apps.push({t,p,ally,key,def,observed});
  };
  for(const [t,type,actor,target,modifier] of res.statuses??[]){
    const key=modifiers.get(modifier);
    if(!key || !Number.isFinite(t)) continue;
    if(type===2) add(t,actor,target,key,true);
    if(type===3){
      const id=[actor,target,key].join("/");
      if(!removals.has(id)) removals.set(id,[]);
      removals.get(id).push(t);
    }
  }
  // Older replay exports have no modifiers. The critical-HP family
  // can still be corroborated by a targeted cast and subsequent HP=1.
  for(const [t,actor,key,target,type] of res.actions??[]){
    if([5,6].includes(type) && beneficialDefinition(key)?.[0]==="death_prevention" &&
       !apps.some(a=>a.p===byName.get(actor) && a.ally===byName.get(target) &&
         a.key===key && Math.abs(a.t-t)<=.5)) add(t,actor,target,key,false);
  }
  const names=new Map([...byName].map(([name,p])=>[p,name]));
  const candidates=[];
  for(const a of apps){
    const {t,p,ally,key,def,observed}=a, [family,horizon]=def;
    const removed=(removals.get([names.get(p),names.get(ally),key].join("/"))??[])
      .filter(x=>x>=t).sort((x,y)=>x-y)[0];
    const until=Math.min(t+horizon,removed??Infinity);
    const incoming=targets.get(ally).filter(h=>h.type===0);
    const hits=incoming.filter(h=>h.t>=t && h.t<=until);
    const threat=incoming.filter(h=>h.t>=t-3 && h.t<=until);
    let outcome=null,evidence=null,end=null;
    if(family==="death_prevention"){
      outcome=hits.find(h=>h.hp===1)?.t;
      evidence="critical_hp";
    }else if(observed && (family==="protection" || family==="escape")){
      const pressure=threat.reduce((n,h)=>n+h.value,0);
      // Protection needs incoming combat while active. Escape needs
      // pre-existing pressure and no further hits after application.
      if(pressure>=250 && (family==="protection"?hits.length>0:
          threat.some(h=>h.t<t) && !incoming.some(h=>h.t>t+1 && h.t<=t+5)))
        outcome=family==="protection"?hits.at(-1).t:t;
      evidence="modifier_survival";
    }else if(observed && family==="offense"){
      for(const foe of players.filter(q=>q.rad!==ally.rad)){
        const damage=targets.get(foe).filter(h=>h.type===0 && h.a===ally && h.t>=t && h.t<=until);
        const death=(foe.dl??[]).find(x=>x>=t && x<=until && damage.some(h=>h.t<=x));
        if(Number.isFinite(death) && damage.reduce((n,h)=>n+h.value,0)>=150)
          outcome=outcome==null?death:Math.min(death,outcome);
      }
      evidence="modifier_conversion";
    }
    if(!Number.isFinite(outcome)) continue;
    end=outcome+10;
    if(end>res.dur || !Array.isArray(ally.dl) || ally.dl.length!==ally.d ||
       ally.missing?.includes("d") || ally.dl.some(x=>x>=t && x<=end)) continue;
    candidates.push({...a,event:[t,end,ally.slot,key,evidence,outcome],units:BENEFICIAL_UNITS[family]});
  }
  // Same target/effect episode: never reward overlapping casts twice.
  // Equal evidence from different players is ambiguous, so withhold it.
  const groups=[];
  for(const a of candidates.sort((x,y)=>x.t-y.t)){
    let group=groups.find(g=>g.ally===a.ally && g.kind===(a.def[0]==="offense"?"offense":"defense") && a.t<g.until);
    if(!group){group={ally:a.ally,kind:a.def[0]==="offense"?"offense":"defense",until:a.event[1],rows:[]};groups.push(group);}
    group.rows.push(a);
  }
  for(const group of groups){
    const max=Math.max(...group.rows.map(a=>a.units));
    const best=group.rows.filter(a=>a.units===max);
    if(new Set(best.map(a=>a.p)).size!==1) continue;
    const a=best[0];
    (a.p.beneficialEvents??=[]).push(a.event);
  }
}

// Resolve identities once and persist only the evidence for qualifying sequences.
function replaySupportEvents(res,players,byName){
  if(!Array.isArray(res.exchanges) || byName.size!==10 || ![...byName.values()].every(Boolean)) return;
  const targets=new Map(players.map(p=>[p,[]]));
  const pid=new Map(players.map((p,i)=>[res.players[i].pid,p]));
  for(const [t,type,from,to,value,hp] of res.exchanges){
    const a=byName.get(from),b=byName.get(to);
    if(!a || !b || a===b || !Number.isFinite(t) || t<0 || t>res.dur ||
       !Number.isFinite(value) || value<=0 || (a.rad===b.rad)!==(type===1)) continue;
    targets.get(b).push({t,type,a,value,hp});
  }
  replayLanePressure(res,targets);
  // A disable must hit the actual aggressor within three seconds of a threat.
  const recent=new Map();
  const attacks=new Map();
  for(const [ally,rows] of targets){
    for(const h of rows){
      if(h.type===1) continue;
      if(!attacks.has(h.a)) attacks.set(h.a,new Map());
      const victims=attacks.get(h.a);
      if(!victims.has(ally)) victims.set(ally,[]);
      victims.get(ally).push(h);
    }
  }
  for(const [attacker,events] of targets){
    for(const e of events.filter(x=>x.type===2 && x.value>=1).sort((a,b)=>a.t-b.t)){
      if(e.t+10>res.dur) continue;
      for(const [ally,rows] of attacks.get(attacker)??[]){
        if(ally.rad!==e.a.rad || ally===e.a || ally.dl.length!==ally.d ||
          ally.dl.some(t=>t>=e.t && t<=e.t+10)) continue;
        const hits=rows.filter(h=>h.t>=e.t-3 && h.t<e.t);
        const damage=hits.reduce((n,h)=>n+(h.type===0?h.value:0),0);
        if(damage<250 && !hits.some(h=>h.type===2 && h.value>=1)) continue;
        const key=e.a.slot+"/"+attacker.slot+"/"+ally.slot;
        if(e.t-(recent.get(key)??-Infinity)<10) continue;
        recent.set(key,e.t);
        const stopped=!rows.some(h=>h.t>e.t && h.t<=e.t+5);
        (e.a.counters??=[]).push([e.t,attacker.slot,ally.slot,stopped]);
      }
    }
  }
  const candidates=[];
  // Preserve only short, target-specific response windows around lane deaths.
  for(const [victim,events] of targets){
    for(const death of victim.dl.filter(t=>t>=30 && t<=600)){
      const incoming=events.filter(e=>e.type===0 && e.t>=death-8 && e.t<=death);
      if(!incoming.length) continue;
      const start=Math.min(...incoming.map(e=>e.t));
      const threats=new Set(incoming.map(e=>e.a));
      const replies=[...threats].flatMap(q=>targets.get(q).filter(e=>e.type!==1 &&
        e.a.rad===victim.rad && e.a!==victim && e.t>=start-1 && e.t<=death));
      for(const ally of players.filter(q=>q!==victim && q.rad===victim.rad)){
        const acts=replies.filter(e=>e.a===ally);
        const heal=events.some(e=>e.a===ally && e.type===1 && e.t>=start && e.t<=death);
        (victim.laneResponses??=[]).push([death,ally.slot,start,acts.length?Math.min(...acts.map(e=>e.t)):null,
          acts.some(e=>e.type===2),heal]);
      }
    }
  }
  for(const [victim,events] of targets){
    events.sort((a,b)=>a.t-b.t || b.type-a.type);
    let lastContact=-Infinity,lastDamage=-Infinity,lastHeal=-Infinity,lastHp=null;
    for(const [i,e] of events.entries()){
      if(e.type===1){
        // When a nearby HP observation exists, cap the logged heal to the
        // observed gain. Older logs without HP retain the low-HP proxy.
        const observed=lastHp && e.t-lastHp.t<=.25 && Number.isFinite(e.hp)
          ? Math.max(0,Math.min(e.value,e.hp-lastHp.hp)) : null;
        const amount=observed??e.value;
        if(amount>=100 && e.hp>=e.value && e.hp-e.value<=300 && e.t-lastDamage<=3 &&
           e.t-lastHeal>=10 && e.t+10<=res.dur && victim.dl.length===victim.d &&
           !victim.missing?.includes("d") && !victim.dl.some(t=>t>=e.t && t<=e.t+10)){
          candidates.push({p:e.a,t:e.t,target:victim.slot,kind:1,value:amount});
          lastHeal=e.t;
        }
        if(Number.isFinite(e.hp) && e.hp>0) lastHp={t:e.t,hp:e.hp};
        continue;
      }
      if(e.type===2 && e.value>=.5){
        const opening=e.t-lastContact>=4;
        const kill=res.kills?.find(([t,k,v])=>pid.get(v)===victim && pid.get(k)?.rad===e.a.rad &&
          t>e.t && t<=e.t+(opening?8:4));
        if(kill){
          const follow=events.slice(i+1).find(x=>x.type===0 && x.a!==e.a && x.t>e.t &&
            x.t<=Math.min(e.t+4,kill[0]));
          if(follow) candidates.push({p:e.a,t:e.t,target:victim.slot,kind:opening?2:3,value:kill[0],ally:follow.a.slot});
        }
      }
      if(e.type===0){
        lastDamage=e.t;
        if(Number.isFinite(e.hp) && e.hp>0) lastHp={t:e.t,hp:e.hp};
      }
      lastContact=e.t;
    }
  }
  replayBeneficialStatuses(res,players,byName,targets);
  const last=new Map(),credited=new Set();
  for(const e of candidates.sort((a,b)=>a.t-b.t)){
    const id=[e.p.slot,e.target,e.value].join("/");
    if(e.kind!==1 && credited.has(id)) continue;
    if(e.kind!==1) credited.add(id);
    if(e.kind===2 && e.t-(last.get(e.p.rad)??-Infinity)<10) continue;
    if(e.kind===2) last.set(e.p.rad,e.t);
    (e.p.supportEvents??=[]).push([e.t,e.kind,e.target,e.value,e.ally??null]);
  }
}

// Select episodes by incoming damage before looking at outcomes. Keep both
// deaths and survivals, including windows with no observable ally action.
function replayLanePressure(res,targets){
  if(!Array.isArray(res.laneSamples) || res.dur<600) return;
  const pid=new Map([...targets.keys()].map((p,i)=>[p,res.players[i].pid]));
  const samples=res.laneSamples.slice(0,600).map(rows=>Array.isArray(rows) && rows.length===10 &&
    rows.every(Array.isArray)?new Map(rows):null);
  if(samples.filter(s=>s?.size===10).length<480) return;
  for(const [core,events] of targets){
    const damage=events.filter(e=>e.type===0 && e.t>=30 && e.t<600).sort((a,b)=>a.t-b.t);
    const episodes=core.pressureLog=[];
    let next=30;
    for(const [i,hit] of damage.entries()){
      if(hit.t<next || hit.t>585) continue;
      const lane=samples[Math.floor(hit.t)]?.get(pid.get(core));
      if(![1,3].includes(lane)) continue;
      const burst=damage.slice(0,i+1).filter(x=>x.t>=Math.max(next,hit.t-5) &&
        samples[Math.floor(x.t)]?.get(pid.get(core))===lane);
      const amount=burst.reduce((n,x)=>n+x.value,0);
      if(amount<250) continue;
      const start=burst[0].t,end=hit.t+15;
      const death=core.dl.find(t=>t>=start && t<=end);
      const until=Math.min(hit.t+5,death??end);
      const replies=[];
      for(const [ally] of targets){
        if(ally===core || ally.rad!==core.rad) continue;
        const actions=[];
        for(const attacker of new Set(burst.map(x=>x.a))){
          const first=burst.find(x=>x.a===attacker).t;
          for(const e of targets.get(attacker)){
            if(e.a===ally && e.type!==1 && e.t>=first && e.t<=until) actions.push(e);
          }
        }
        const heal=events.filter(e=>e.type===1 && e.a===ally && e.t>=start && e.t<=until);
        if(actions.length || heal.length) replies.push([ally.slot,Math.min(...actions.concat(heal).map(e=>e.t)),
          actions.some(e=>e.type===2 && e.value>=.5),heal.reduce((n,e)=>n+e.value,0)]);
      }
      const outcome=death!=null?1:core.dl.length===core.d && !core.missing?.includes("d")?0:null;
      episodes.push([lane,start,hit.t,amount,outcome,replies]);
      next=end+.01;
    }
  }
}

// Preserve continuous live position runs, not movement through fog or respawns.
// A takedown needs a direct interaction at the destination and a linked kill/assist.
function replayLaneVisits(res,players,byName){
  if(!Array.isArray(res.laneSamples) || !Array.isArray(res.exchanges) || players.length!==10 ||
    byName.size!==10 || ![...byName.values()].every(Boolean)) return;
  const byPid=new Map(players.map((p,i)=>[res.players[i].pid,p]));
  if(byPid.size!==10) return;
  const seconds=res.laneSamples.slice(0,600).map(rows=>{
    if(!Array.isArray(rows) || rows.length!==10 || !rows.every(r=>Array.isArray(r) &&
      byPid.has(r[0]) && typeof r[2]==="boolean")) return null;
    const positions=new Map(rows.map(([id,lane,alive])=>[byPid.get(id),alive?lane:0]));
    return positions.size===10?positions:null;
  });
  if(seconds.filter(Boolean).length<480) return;
  const contacts=new Map(players.map(p=>[p,[]]));
  for(const [t,type,from,to,value] of res.exchanges){
    if(t<30 || t>=600 || ![0,2].includes(type) || !(value>0)) continue;
    const a=byName.get(from),b=byName.get(to),sec=Math.floor(t),s=seconds[sec];
    if(!a || !b || a.rad===b.rad || !s?.get(a) || s.get(a)!==s.get(b)) continue;
    contacts.get(a).push([t,b.slot]);
  }
  for(const p of players){
    const runs=p.laneRuns=[];
    for(let t=30;t<600;t++){
      const lane=seconds[t]?.get(p);
      if(![1,2,3].includes(lane)) continue;
      const last=runs.at(-1);
      if(last && last[1]===t && last[2]===lane) last[1]++;
      else runs.push([t,t+1,lane,[]]);
    }
    for(const [time,k,v] of res.kills||[]){
      const killer=byPid.get(k),target=byPid.get(v);
      if(!target || target.rad===p.rad || killer?.rad!==p.rad || time<30 || time>=600) continue;
      if(killer!==p && !p.assistLog?.some(([t,slot])=>t===time && slot===target.slot)) continue;
      const hit=contacts.get(p).filter(([t,slot])=>slot===target.slot && t<=time && t>=time-6)
        .sort((a,b)=>b[0]-a[0])[0];
      if(!hit) continue;
      const run=runs.find(([start,end])=>hit[0]>=start && time<end);
      if(run && !run[3].some(x=>x[0]===time && x[1]===target.slot))
        run[3].push([time,target.slot,killer===p?1:0]);
    }
  }
}

// Build only the combat component connected to a victim. A simultaneous fight
// elsewhere must not turn a pickoff into a teamfight. Never use post-kill data.
function replayEngagements(res,players,byName){
  if(!Array.isArray(res.exchanges) || byName.size!==10 || ![...byName.values()].every(Boolean)) return;
  const pid=new Map(players.map((p,i)=>[res.players[i].pid,p]));
  const contacts=[];
  for(const [t,type,from,to,value] of res.exchanges){
    const a=byName.get(from),b=byName.get(to);
    if(!a || !b || a.rad===b.rad || !Number.isFinite(t) || !(value>0) || ![0,2].includes(type)) continue;
    contacts.push({t,a,b,damage:type===0?value:0,disable:type===2 && value>=.5});
  }
  if(!contacts.length) return;
  contacts.sort((a,b)=>a.t-b.t);
  let left=0,lastOpen=new Map();
  for(const [time,k,v] of [...(res.kills||[])].sort((a,b)=>a[0]-b[0])){
    const killer=pid.get(k),victim=pid.get(v);
    if(!(time>600 && time<=res.dur) || !killer || !victim || killer.rad===victim.rad) continue;
    while(left<contacts.length && contacts[left].t<time-12) left++;
    const edges=[];
    for(let i=left;i<contacts.length && contacts[i].t<=time;i++) edges.push(contacts[i]);
    const group=new Set([victim]);
    let prev;
    do{
      prev=group.size;
      for(const e of edges) if(group.has(e.a)||group.has(e.b)){group.add(e.a);group.add(e.b);}
    }while(prev!==group.size);
    if(!group.has(killer)) continue;
    const linked=edges.filter(e=>group.has(e.a));
    const allies=[...group].filter(p=>p.rad===killer.rad).length,foes=group.size-allies;
    const fight=allies>=3 && foes>=3;
    const pick=foes===1 && new Set(linked.filter(e=>e.b===victim).map(e=>e.a)).size>=2;
    const first=linked[0];
    const opener=fight && first.t>600 && first.t>time-10 && first.t-(lastOpen.get(killer.rad)??-Infinity)>=12 &&
      linked.find(e=>e.disable && e.t<=first.t+2 && e.a.rad===killer.rad && e.a.rad===first.a.rad &&
        linked.some(x=>x.a!==e.a && x.a.rad===e.a.rad && x.b===e.b && x.t>e.t && x.t<=e.t+4));
    if(opener) lastOpen.set(killer.rad,opener.t);
    // Keep only the linked context of a converted fight. Roles are inferred later.
    if(fight){
      const incoming=linked.filter(e=>e.damage>0 && e.a.rad!==killer.rad);
      const total=incoming.reduce((s,e)=>s+e.damage,0);
      for(const actor of group){
        if(actor.rad!==killer.rad) continue;
        const hits=incoming.filter(e=>e.b===actor);
        const taken=hits.reduce((s,e)=>s+e.damage,0);
        const focus=taken>=400 && taken>=.35*total && new Set(hits.map(e=>e.a)).size>=2 &&
          linked.some(e=>e.a!==actor && e.a.rad===actor.rad && e.b===victim &&
            e.damage>0 && e.t>hits[0].t && e.t<=hits[0].t+6);
        const opened=opener?.a===actor && opener.b===victim;
        if(!focus && !opened) continue;
        (actor.frontline??=[]).push([time,victim.slot,opened,focus?Math.round(taken):0,
          focus?Math.round(100*taken/total):0,opened?opener.t:hits[0].t]);
      }
    }
    (victim.engagements??=[]).push([time,pick?1:fight?2:0,opener?opener.a.slot:null,
      [...group].map(p=>p.slot).sort((a,b)=>a-b)]);
  }
}
