(function(){
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const HIDS = [1,2,5,8,11,14,17,18,21,22,26,27,30,35,39,41,44,46,49,53,62,64,67,69,70,74,86,93,99,104,106,114,120,123,129,135,137,145];
  const ITEMIDS = [1,36,48,50,63,65,96,108,116,123,135,147,154,160,168,174,180,185,206,208,210,214,223,225,231,232,235,242,247,250,254,263];
  const ME = 123456789, now = Math.floor(Date.now() / 1000);
  const N = 40, matches = {}, list = [];
  const heroShort = id => (window.__HN && window.__HN[id]) || "x";
  // 比赛按「一次连打几把」排开：同一次里前后两把间隔 5 分钟，两次之间隔将近两天
  let tPrev = null, sIdx = 0, sLeft = 0; const SZ = [3, 5, 2, 4, 1, 6, 2, 3];
  for(let i = 0; i < N; i++){
    const id = 8000000000 - i * 1777, rw = rnd() < .5, parsed = i % 7 !== 3, used = new Set();
    const mySlot = rnd() < .5 ? Math.floor(rnd() * 5) : 128 + Math.floor(rnd() * 5);
    const players = [];
    for(let s = 0; s < 10; s++){
      const rad = s < 5, slot = rad ? s : 128 + s - 5, posi = s % 5; // 0 pos1,1 pos2,2 pos3,3 pos4,4 pos5
      let h; do{ h = pick(HIDS); }while(used.has(h)); used.add(h);
      const lr = [1, 2, 3, 3, 1][posi], lane = lr === 2 ? 2 : (lr === 1) === rad ? 1 : 3;
      const roam = posi === 3 && rnd() < .15;
      const base = [520, 540, 420, 280, 240][posi] * (0.75 + rnd() * .55) * (rad === rw ? 1.08 : .94);
      const g = [0]; for(let t = 1; t <= 45; t++) g.push(Math.round(g[t - 1] + base / 1 * (t < 10 ? .75 : 1) + (rnd() - .5) * 120));
      const x = g.map(v => Math.round(v * (0.9 + rnd() * .2)));
      const lh = g.map(v => Math.round(v / ([45, 42, 55, 140, 160][posi])));
      const k = Math.floor(rnd() * 14), d = Math.floor(rnd() * 11), a = Math.floor(rnd() * 22);
      const p = {player_slot: slot, hero_id: h, personaname: slot === mySlot ? "我自己" : "Player<" + s + ">", account_id: slot === mySlot ? ME : 1000 + s,
        kills: k, deaths: d, assists: a, last_hits: lh[30], denies: Math.floor(rnd() * 20), gold_per_min: Math.round(base), xp_per_min: Math.round(base * 1.1),
        net_worth: g[35], hero_damage: Math.round(5000 + rnd() * 40000), tower_damage: Math.round(rnd() * 8000), hero_healing: 0, rank_tier: pick([35, 44, 52, 61, 73, 80]),
        item_0: pick(ITEMIDS), item_1: pick(ITEMIDS), item_2: pick(ITEMIDS), item_3: rnd() < .8 ? pick(ITEMIDS) : 0, item_4: rnd() < .6 ? pick(ITEMIDS) : 0, item_5: 0, item_neutral: 1590 + Math.floor(rnd() * 10),
        benchmarks: Object.fromEntries(["gold_per_min","xp_per_min","kills_per_min","deaths_per_min","assists_per_min","last_hits_per_min","hero_damage_per_min","hero_healing_per_min","tower_damage"].map(k => [k, {raw: 1, pct: rnd()}])),
        lane: roam ? 4 : lane, lane_role: roam ? 4 : lr, is_roaming: roam};
      p.gold_t = g; p.xp_t = x; p.lh_t = lh; p.dn_t = lh.map(v => v >> 3);
      players.push(p);
    }
    players.forEach(p => { p.kills_log = []; for(let j = 0; j < p.kills; j++){ const e = players.filter(q => (q.player_slot < 128) !== (p.player_slot < 128)); p.kills_log.push({time: Math.floor(rnd() * 2400), key: "npc_dota_hero_" + heroShort(pick(e).hero_id)}); } p.kills_log.sort((a, b) => a.time - b.time); });
    const dur = 1500 + Math.floor(rnd() * 2400), adv = [0]; for(let t = 1; t <= dur / 60; t++) adv.push(adv[t - 1] + Math.round((rnd() - (rw ? .4 : .6)) * 900));
    let st; if(tPrev == null){ st = now - 600; sLeft = SZ[0] - 1; } else if(sLeft > 0){ st = tPrev - dur - 300; sLeft--; } else { sIdx++; st = tPrev - dur - 160000; sLeft = SZ[sIdx % SZ.length] - 1; } tPrev = st;
    matches[id] = {match_id: id, start_time: st, duration: dur, game_mode: i % 9 === 5 ? 23 : 22, lobby_type: i % 3 ? 7 : 0, radiant_win: rw,
      radiant_gold_adv: adv, radiant_xp_adv: adv.map(v => Math.round(v * 1.2)), players}; window.__pf = window.__pf || {}; window.__pf[id] = parsed;
    const me = players.find(p => p.player_slot === mySlot);
    list.push({match_id: id, player_slot: mySlot, radiant_win: rw, duration: dur, game_mode: matches[id].game_mode, lobby_type: matches[id].lobby_type, hero_id: me.hero_id,
      start_time: matches[id].start_time, average_rank: i===3?73:i===1?61:null, get version(){ return window.__pf[id] ? 21 : null; }, kills: me.kills, deaths: me.deaths, assists: me.assists, gold_per_min: me.gold_per_min, xp_per_min: me.xp_per_min,
      last_hits: me.last_hits, denies: me.denies, hero_damage: me.hero_damage, tower_damage: me.tower_damage, item_0: me.item_0, item_1: me.item_1, item_2: me.item_2, item_3: me.item_3,
      item_4: me.item_4, item_5: me.item_5, party_size: i % 4 === 0 ? 2 : 1});
  }
  if(window.__extraRows) list.unshift(...window.__extraRows);
  const peers = Array.from({length: 12}, (_, i) => ({account_id: 2000 + i, personaname: "好友<b>" + i, with_games: 80 - i * 6, with_win: Math.round((80 - i * 6) * (.4 + rnd() * .25)),
    against_games: i % 3, against_win: i % 2, with_gpm_sum: (80 - i * 6) * 450, last_played: now - i * 90000, avatar: ""}));

  window.__sz = {calls: 0, lhErr: 0};
  const LANE_ENUM = {1:"SAFE_LANE", 2:"MID_LANE", 3:"OFF_LANE", 4:"JUNGLE"};
  function szMatch(mid){
    const m = matches[mid]; if(!m) return null;
    const parsedAtStratz = (mid % 3) !== 0;   // 部分比赛 STRATZ 也没解析
    return {id: mid, didRadiantWin: m.radiant_win, durationSeconds: m.duration, startDateTime: m.start_time, parsedDateTime: parsedAtStratz ? 1 : null,
      radiantNetworthLeads: m.radiant_gold_adv, radiantExperienceLeads: m.radiant_xp_adv,
      players: m.players.map((p, i) => ({steamAccountId: p.account_id, playerSlot: p.player_slot, isRadiant: p.player_slot < 128, lane: LANE_ENUM[p.lane_role] || "ROAMING",
        position: "POSITION_" + ((i % 5) + 1), kills: p.kills, deaths: p.deaths, assists: p.assists, networth: p.net_worth, numLastHits: p.last_hits, numDenies: p.denies,
        goldPerMinute: p.gold_per_min, experiencePerMinute: p.xp_per_min, heroDamage: p.hero_damage, towerDamage: p.tower_damage,
        item0Id: p.item_0, item1Id: p.item_1, item2Id: p.item_2, item3Id: p.item_3, item4Id: p.item_4, item5Id: p.item_5, neutral0Id: p.item_neutral,
        hero: {id: p.hero_id}, steamAccount: {name: "SZ_" + p.personaname},
        stats: parsedAtStratz ? {networthPerMinute: p.gold_t.map(v => v + 600), experiencePerMinute: p.xp_t.slice(1).map((v, k) => v - p.xp_t[k]),
          killEvents: p.kills_log.map(e => ({time: e.time})), deathEvents: [{time: 300}, {time: 700}]} : {networthPerMinute: null, experiencePerMinute: null, killEvents: [], deathEvents: []}}))};
  }
  window.__calls = [];
  window.fetch = async (url, o) => {
    if(/(^|\/)VERSION\?/.test(url)){ window.__verCalls = (window.__verCalls || 0) + 1; return {ok: true, status: 200, text: async () => window.__ver || "0.0.0"}; }
    if(window.__offline) throw new TypeError("Failed to fetch");
    window.__calls.push(((o && o.method) || "GET") + " " + url.replace("https://api.opendota.com/api", ""));
    let b;
    if(url.includes("stratz.com")){
      window.__sz.calls++; window.__sz.headers = o.headers;
      const body = JSON.parse(o.body);
      if(window.__szMode === "403") return {ok:false, status:403, json: async () => ({})};
      if(/constants/.test(body.query)) b = {data: {constants: {gameVersions: [{id: 1}]}}};
      else if(/lastHitsPerMinute/.test(body.query)){ window.__sz.lhErr++; b = {errors: [{message: "The field `lastHitsPerMinute` does not exist on the type `MatchPlayerStatsType`."}]}; }
      else { const d = {}; Object.keys(body.variables).forEach((k, i) => d["m" + i] = szMatch(body.variables[k])); b = {data: d}; }
      return {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(b))};
    }
    if(/\/players\/\d+\/matches/.test(url) && window.__listDelay) await new Promise(r => st(r, window.__listDelay));
    if(/\/players\/\d+\/matches/.test(url)){ const cd = window.__cd || {}; Object.keys(cd).forEach(mid => { if(--cd[mid] <= 0){ window.__pf[mid] = true; delete cd[mid]; } }); b = list; }
    else if(/\/players\/\d+\/wl/.test(url)) b = {win: 812, lose: 790};
    else if(/\/players\/\d+\/peers/.test(url)) b = peers;
    else if(/\/players\/\d+$/.test(url.split("?")[0])) b = {rank_tier: 54, leaderboard_rank: null, profile: {personaname: "测试玩家<i>", avatarfull: ""}};
    else if(/\/request\//.test(url)){ const mid = +url.match(/request\/(\d+)/)[1]; if(mid === 7999982230) return {ok:false, status:400, json: async () => ({error:"bad"})}; window.__cd = window.__cd || {}; window.__cd[mid] = 2; b = {job: {jobId: 1}}; }
    else if(/\/matches\/(\d+)/.test(url)){ const mid = +url.match(/\/matches\/(\d+)/)[1]; const cd = window.__cd || {};
      if(cd[mid] != null){ cd[mid]--; if(cd[mid] <= 0){ window.__pf[mid] = true; delete cd[mid]; } }
      b = JSON.parse(JSON.stringify(matches[mid])); if(!window.__pf[mid]) b.players.forEach(p => { delete p.gold_t; delete p.xp_t; delete p.lh_t; delete p.dn_t; delete p.kills_log; }); }
    else if(/\/search\?q=/.test(url)){ const q = decodeURIComponent(url.split("q=")[1]); b = q === "无人" ? [] : [{account_id: 123456789, personaname: "测试玩家<i>", avatarfull: "", last_match_time: new Date().toISOString(), similarity: 9}, {account_id: 222, personaname: q + "二号", avatarfull: "", last_match_time: "2024-01-01T00:00:00Z", similarity: 5}]; }
    else if(/\/heroes/.test(url)) b = [];
    window.__left = window.__left == null ? 1999 : window.__left - 1;
    const hdr = {"x-rate-limit-remaining-minute": String(window.__remMin == null ? 50 : window.__remMin), "x-rate-limit-remaining-day": String(window.__left)};
    return {ok: true, status: 200, headers: {get: k => hdr[k.toLowerCase()] == null ? null : hdr[k.toLowerCase()]}, json: async () => JSON.parse(JSON.stringify(b))};
  };
  // 等待一律缩短到 5 毫秒，让测试跑得快；4001 毫秒是 IndexedDB 打开超时，保持原样
  const st = window.setTimeout; window.setTimeout = (f, ms) => st(f, ms === 4001 ? ms : Math.min(ms || 0, 5));
})();
