// Keep only objective and availability evidence needed for the review.
function openDotaEvents(m){
  const buildings=[], buybacks=[], absences=[];
  const valid=t=>Number.isInteger(t) && t>=0 && t<=m.duration;
  for(const e of m.objectives || []){
    if(e.type!=="building_kill" || !valid(e.time)) continue;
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
    const players=fight.players.map((x,i)=>({slot:i<5?i:128+i-5,damage:x?.damage,deaths:x?.deaths}));
    fights.push({start:fight.start,end:fight.end,players});
  }
  return {fights,buildings:buildings.sort((a,b)=>a.time-b.time),buybacks,absences};
}

/* ---------- 数据整理 ---------- */
function adaptOpenDota(m, heroKey){
  const cut = a => (a || []).slice(0, ROLE_MAX + 1);
  const bm = b => { if(!b) return null; const o = {}; for(const k in b) if(b[k] && b[k].pct != null) o[k] = Math.round(b[k].pct * 100) / 100; return o; };
  const ps = m.players || [];
  return canonicalMatch({events:openDotaEvents(m),id:m.match_id, start:m.start_time, dur:m.duration, mode:m.game_mode, lobby:m.lobby_type, rw:m.radiant_win,
    radiantScore:m.radiant_score,direScore:m.dire_score,
    parsed:ps.some(p => Array.isArray(p.gold_t) && p.gold_t.length > 1),
    ga:m.radiant_gold_adv || [], xa:m.radiant_xp_adv || [],
    players:ps.map(p => ({slot:p.player_slot, rad:p.player_slot < 128, hero:p.hero_id, name:p.personaname || "", acc:p.account_id || null,
      lane:p.lane || 0, lr:p.lane_role || 0, k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.last_hits | 0, dn:p.denies | 0,
      gpm:p.gold_per_min, xpm:p.xp_per_min, nw:p.net_worth, level:p.level, hasAssists:Number.isInteger(p.assists), hasKills:Array.isArray(p.kills_log), hd:p.hero_damage, td:p.tower_damage,
      items:[p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5], nt:p.item_neutral, rank:p.rank_tier,
      bm:bm(p.benchmarks), g:cut(p.gold_t), x:cut(p.xp_t), lht:cut(p.lh_t), dnt:cut(p.dn_t),
      kl:(p.kills_log || []).filter(e => Number.isFinite(e.time)).map(e => [e.time, e.key])}))}, "opendota", heroKey);
}

function adaptRow(x, match){
  const rad = x.player_slot < 128;
  return {id:x.match_id, slot:x.player_slot, rad, hero:x.hero_id, win:rad === !!x.radiant_win, k:x.kills | 0, d:x.deaths | 0, a:x.assists | 0,
    start:x.start_time, dur:x.duration | 0, mode:x.game_mode, lobby:x.lobby_type, gpm:x.gold_per_min, xpm:x.xp_per_min, lh:x.last_hits, dn:x.denies,
    hd:x.hero_damage, td:x.tower_damage, items:[x.item_0, x.item_1, x.item_2, x.item_3, x.item_4, x.item_5], party:x.party_size,
    parsed:x.version === undefined ? undefined : x.version != null, m:match ?? null};
}
