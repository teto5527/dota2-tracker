// Cumulative XP approximation. https://dota2-tools.com/gpm-xpm-calculator/
const TEMPO_XP = [0,250,650,1200,2000,2850,3775,4825,5975,7200,8500,9875,11325,12850,14450,
  16125,17875,19700,21600,23600,25800,28200,30800,33600,36600,40600,45600,51600,58600,66600];

function tempoRows(rows){
  return [...rows].sort((a,b) => b.start - a.start).slice(0,50);
}

function tempoPlayer(match, player, minute){
  const end = minute === ALL;
  let k, d, a;
  if(end){
    [k,d,a] = [player.k,player.d,player.a];
  }else if(match.src === "replay"){
    [k,d,a] = player.kda?.[minute] ?? [];
  }else{
    if(player.hasKills !== false && Array.isArray(player.kl)) k = killsAt(player,minute);
    if(player.hasDeaths !== false && (player.dl || match.players.every(p => p.hasKills !== false && Array.isArray(p.kl)))){
      d = deathsAt(match,player,minute);
    }
  }
  const xp = end ? (player.totalXp ?? vX(match,player,minute)) : vX(match,player,minute);
  const exact = end && Number.isInteger(player.level) && player.level > 0;
  const level = exact ? player.level : Number.isFinite(xp) && xp >= 0 ? TEMPO_XP.filter(t => t <= xp).length : null;
  return {player,k,d,a,level,estimated:!exact,gold:vG(match,player,minute),rating:null};
}

// Only compare metrics available to both players. Contributions are symmetric.
function tempoPair(left,right){
  if(!left || !right || ![left.gold,right.gold].every(Number.isFinite)) return;
  const both = key => [left[key],right[key]].every(Number.isFinite);
  const parts = [];
  const add = (label,weight,delta) => parts.push({label,weight,delta:Math.max(-1,Math.min(1,delta))});
  add("经济",30,(left.gold-right.gold)/Math.max(1,(left.gold+right.gold)*.2));
  if(both("level")) add("等级",20,(left.level-right.level)/4);
  if(both("k")) add("击杀",25,(left.k-right.k)/5);
  if(both("d")) add("生存",15,(right.d-left.d)/5);
  if(both("a")) add("助攻",10,(left.a-right.a)/8);
  const weight = parts.reduce((s,p)=>s+p.weight,0);
  const delta = parts.reduce((s,p)=>s+p.weight*p.delta,0)/weight;
  for(const side of [left,right]){
    const sign = side === left ? 1 : -1;
    side.rating = Math.round(500+500*sign*delta)/100;
    side.reasons = parts.filter(p=>sign*p.delta>0)
      .sort((a,b)=>Math.abs(b.weight*b.delta)-Math.abs(a.weight*a.delta))
      .map(p=>p.label).slice(0,2);
  }
}

function tempoFrame(row,minute){
  const m = row.m;
  if(!m?.parsed) return {pairs:[],note:"等待解析"};
  if(minute !== ALL && (m.dur || row.dur) < minute*60) return {pairs:[],note:"比赛已结束"};
  const pairs = [1,2,3,4,5].map(pos=>{
    const side = rad => {
      const player = m.players.find(p=>p.pos===pos && p.rad===rad);
      return player ? tempoPlayer(m,player,minute) : null;
    };
    const ally=side(row.rad), enemy=side(!row.rad);
    tempoPair(ally,enemy);
    return {pos,ally,enemy};
  });
  return {pairs,...rankTempo(m,pairs.flatMap(pair=>[pair.ally,pair.enemy]),minute)};
}

// Windows are [start of game,10], (10,20] and the entire match.
// Keep cumulative scoreboard numbers separate from window deltas.
function windowStats(m,side,minute){
  const p = side.player, full = minute===ALL, start = minute===20 ? 10 : 0;
  const before = start ? tempoPlayer(m,p,start) : null;
  const delta = key => start ? difference(side[key],before[key]) : side[key];
  const k = delta("k"), d = delta("d");
  const rate = series => {
    const value = difference(sampleAt(m,series,minute),sampleAt(m,series,start));
    return value==null ? null : value/(minute-start);
  };
  const gpm = full ? p.gpm : rate(p.g);
  const xpm = full ? p.xpm : rate(p.x);
  const events = (p.kl || []).filter(([time])=>full || (time<=minute*60 && (!start || time>start*60)));
  // Older cached logs end at minute 20. Never treat missing victims as same-lane kills.
  let cross = events.length===k && (k===0 || [1,2,3].includes(p.lane)) ? 0 : null;
  const victims = [];
  for(const [,key] of events){
    if(cross==null) break;
    const targets = m.players.filter(q=>q.rad!==p.rad && q.heroKey && key==="npc_dota_hero_"+q.heroKey);
    if(targets.length!==1 || ![1,2,3].includes(targets[0].lane)){
      cross=null;
      break;
    }
    if(targets[0].lane!==p.lane){ cross++; victims.push(targets[0].hero); }
  }
  return {gpm,xpm,k,d,cross,victims:cross==null?[]:victims};
}

function rankTempo(match,players,minute){
  const entries = players.filter(Boolean);
  for(const entry of entries) entry.window = windowStats(match,entry,minute);
  const complete = key => entries.length===10 && entries.every(e=>Number.isFinite(e.window[key]));
  const best = {};
  for(const key of ["gpm","xpm"]){
    if(complete(key)) best[key] = Math.max(...entries.map(e=>e.window[key]));
  }
  const crossKnown = complete("cross");
  if(!complete("k") || !complete("d") || entries.some(e=>e.window.k<0 || e.window.d<0)
     || !complete("gpm") || !complete("xpm")){
    return {best,crossKnown,note:"数据不足"};
  }
  const period = minute===ALL ? Math.max(1,match.dur/600) : 1;
  const ratio = (value,maximum) => maximum>0 ? Math.max(0,value)/maximum : 0;
  const killScale = Math.max(3*period,...entries.map(e=>e.window.k));
  const crossScale = Math.max(2*period,...entries.map(e=>e.window.cross ?? 0));
  for(const e of entries){
    const w = e.window;
    const survival = 1/(1+w.d/period);
    const kills = w.k/killScale*survival;
    const cross = crossKnown ? w.cross/crossScale*survival : 0;
    const total = 25*ratio(w.gpm,best.gpm)+20*ratio(w.xpm,best.xpm)+35*kills+20*cross;
    w.score = Math.round(total*1000/(crossKnown?100:80))/10;
  }
  const ranked = [...entries].sort((a,b)=>b.window.score-a.window.score);
  const [first,second] = ranked;
  const result = {best,crossKnown,ranked};
  if(first.window.score-second.window.score<1.99 || first.window.score<35)
    return {...result,note:"无明显主导"};
  return {...result,leader:first};
}
