const cumOf = a => { const o = [0]; let s = 0; (a || []).forEach(v => { s += v || 0; o.push(s); }); return o.slice(0, ROLE_MAX + 1); };
function asCum(a, total){
  if(!Array.isArray(a) || a.length < 2) return [];
  const mono = a.every((v, i) => i === 0 || (v || 0) >= (a[i - 1] || 0)), last = a[a.length - 1] || 0;
  return mono && Math.abs(last - (total || 0)) <= Math.max(5, (total || 0) * .1) ? a.slice(0, ROLE_MAX + 1) : cumOf(a);
}
function adaptStratz(sm, heroKey){
  const ps = (sm && sm.players || []).filter(Boolean);
  if(!sm || !sm.parsedDateTime || ps.length < 10 || !ps.every(p => p.stats && Array.isArray(p.stats.networthPerMinute) && p.stats.networthPerMinute.length > 1)) return null;
  const LM = {SAFE_LANE:1, MID_LANE:2, OFF_LANE:3, JUNGLE:4, ROAMING:0}, idx = {r:0, d:0};
  const players = ps.slice().sort((a, b) => (a.playerSlot || 0) - (b.playerSlot || 0)).map(p => {
    const rad = !!p.isRadiant, lr = LM[p.lane] != null ? LM[p.lane] : 0, i = rad ? idx.r++ : idx.d++, s = p.stats, pm = /POSITION_(\d)/.exec(p.position || "");
    return {slot:rad ? i : 128 + i, rad, hero:p.hero && p.hero.id, name:(p.steamAccount && p.steamAccount.name) || "", acc:p.steamAccountId || null,
      lane:lr === 2 ? 2 : lr === 1 ? (rad ? 1 : 3) : lr === 3 ? (rad ? 3 : 1) : lr === 4 ? 4 : 0, lr, declaredPosition:pm ? +pm[1] : null,
      k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.numLastHits | 0, dn:p.numDenies | 0, gpm:p.goldPerMinute, xpm:p.experiencePerMinute, nw:p.networth, hd:p.heroDamage, td:p.towerDamage,
      items:[p.item0Id, p.item1Id, p.item2Id, p.item3Id, p.item4Id, p.item5Id], nt:p.neutral0Id, rank:null, bm:null,
      g:s.networthPerMinute.slice(0, ROLE_MAX + 1), x:cumOf(s.experiencePerMinute), lht:asCum(s.lastHitsPerMinute, p.numLastHits), dnt:asCum(s.deniesPerMinute, p.numDenies),
      hasAssists:Number.isInteger(p.assists), hasKills:Array.isArray(s.killEvents), hasDeaths:Array.isArray(s.deathEvents), kl:(s.killEvents || []).filter(e => e && e.time <= ROLE_MAX * 60).map(e => [e.time, null]), dl:(s.deathEvents || []).filter(e => e && e.time <= ROLE_MAX * 60).map(e => e.time)};
  });
  return canonicalMatch({id:sm.id, start:sm.startDateTime, dur:sm.durationSeconds, rw:!!sm.didRadiantWin, parsed:true, src:"stratz", fixedPos:players.every(p => p.declaredPosition),
    ga:sm.radiantNetworthLeads || [], xa:sm.radiantExperienceLeads || [], players}, "stratz", heroKey);
}
