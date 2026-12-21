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
    const o = {siege:p.siege,activity:p.activity,conduct:p.conduct,slot, rad, hero:p.hero, name:p.name, acc:steamAcc(steam),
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
  const replay=canonicalMatch({id:+res.matchId, start:row?.start || Math.round(file.lastModified / 1000), dur:res.dur || 0,
    rw:[2,3].includes(res.winner) ? res.winner === 2 : null, parsed:true, ga:fullGa, players}, "replay", heroKey);
  if(!base || base.match_id!==replay.id) return replay;
  return fuseMatches(replay,adaptOpenDota(base,heroKey)) ?? replay;
}
