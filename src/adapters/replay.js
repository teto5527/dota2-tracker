const steamAcc = s => { try{ return s && s !== "0" ? Number(BigInt(s) - 76561197960265728n) : null; }catch(e){ return null; } };
function adaptReplay(res, base, row, file, heroKey, itemId){
  const b = base ? adaptOpenDota(base, heroKey) : null, durMin = Math.max(1, (res.dur || (b && b.dur) || 0) / 60), byPid = new Map();
  const players = res.players.map(p => {
    const rad = p.team === 2, slot = rad ? p.slot : 128 + p.slot, bp = b && b.players.find(x => x.slot === slot);
    let steam = p.steam; if(!steam || steam === "0"){ const f = (res.info || []).find(x => x.name === p.name && x.team === p.team); steam = f && f.steam; }
    const c = p.pos || {}, ln = {top:c.top | 0, mid:c.mid | 0, bot:c.bot | 0}, tot = ln.top + ln.mid + ln.bot + (c.jng | 0);
    const best = Object.keys(ln).sort((x, y) => ln[y] - ln[x])[0];
    const lane = !tot ? 0 : ln[best] / tot >= .4 ? {top:3, mid:2, bot:1}[best] : 4;
    const o = {siege:p.siege,activity:p.activity,conduct:p.conduct,slot, rad, hero:p.hero || (bp && bp.hero), name:(bp && bp.name) || p.name, acc:(bp && bp.acc) || steamAcc(steam),
      lane, lr:lane === 2 ? 2 : lane === 4 ? 4 : lane === 0 ? 0 : (lane === 1) === rad ? 1 : 3,
      k:bp ? bp.k : p.k | 0, d:bp ? bp.d : p.d | 0, a:bp ? bp.a : p.a | 0, lh:bp ? bp.lh : p.lh | 0, dn:bp ? bp.dn : p.dn | 0,
      gpm:bp ? bp.gpm : p.gold != null ? Math.round(p.gold / durMin) : null, xpm:bp ? bp.xpm : p.xp != null ? Math.round(p.xp / durMin) : null,
      hasAssists:bp?.hasAssists ?? Number.isInteger(p.a), kda:p.kda,hdt:p.hdt,levels:p.levels, level:bp?.level, totalXp:p.xp, nw:bp ? bp.nw : p.nw, hd:bp ? bp.hd : p.hd, td:bp ? bp.td : p.td,
      items:bp ? bp.items : (p.items || []).map(itemId), nt:bp ? bp.nt : itemId(p.nt), rank:bp ? bp.rank : null, bm:bp ? bp.bm : null,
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
  const fullGa = res.ga || [];
  return canonicalMatch({events:b?.id===+res.matchId?b.events:null,id:+res.matchId, start:(b && b.start) || (row && row.start) || Math.round(file.lastModified / 1000), dur:res.dur || (b && b.dur) || 0,
    radiantScore:b?.radiantScore,direScore:b?.direScore,
    rw:[2,3].includes(res.winner) ? res.winner === 2 : b?.winnerKnown ? b.rw : null, parsed:true, src:"replay", ga:fullGa, xa:res.xa || [], players}, "replay", heroKey);
}
