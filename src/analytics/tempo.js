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
  const ranked = pairs.flatMap(p=>[p.ally,p.enemy]).filter(p=>p?.rating!=null).sort((a,b)=>b.rating-a.rating);
  if(ranked.length!==10 || ranked.some(p=>!Number.isFinite(p.k) || !Number.isFinite(p.d)))
    return {pairs,note:"数据不足"};
  const [first,second] = ranked;
  if(first.rating<6 || Math.round((first.rating-second.rating)*100)<30)
    return {pairs,note:"无明显主导"};
  return {pairs,leader:first};
}
