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
    [k,d,a] = ["k","d","a"].map(key=>player.missing?.includes(key)?null:player[key]);
  }else if(match.src === "replay"){
    [k,d,a] = player.kda?.[minute] ?? [];
    if(k==null && player.kl?.length===player.k) k=killsAt(player,minute);
    if(d==null && player.dl?.length===player.d) d=deathsAt(match,player,minute);
    if(a==null && player.assistTimes?.length===player.a)
      a=player.assistTimes.filter(t=>t<=minute*60).length;
  }else{
    if(player.assistTimes) a=player.assistTimes.filter(t=>t<=minute*60).length;
    if(player.hasKills !== false && Array.isArray(player.kl)) k = killsAt(player,minute);
    if(player.hasDeaths !== false && (player.dl || match.players.every(p => p.hasKills !== false && Array.isArray(p.kl)))){
      d = deathsAt(match,player,minute);
    }
  }
  const xp = end ? (player.totalXp ?? vX(match,player,minute)) : vX(match,player,minute);
  const observed=end?player.level:sampleAt(match,player.levels,minute);
  const exact=Number.isInteger(observed) && observed>0 && observed<=30;
  const level = exact ? observed : Number.isFinite(xp) && xp >= 0 ? TEMPO_XP.filter(t => t <= xp).length : null;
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

const LATE = -1, AFTER20 = -2;

// Only the opening review uses lane opponents. Keep cached role comparisons intact.
function openingDuels(pairs){
  const entries=pairs.flatMap(({ally,enemy})=>[ally,enemy]).filter(Boolean);
  const bySlot=new Map(entries.map(e=>[e.player.slot,e]));
  const side=key=>pairs.map(pair=>pair[key]?.player).filter(Boolean);
  const ours=side("ally"),theirs=side("enemy");
  const inferred=entries.every(e=>!e.player.lane);
  const lane=p=>{
    if(!inferred) return [1,2,3].includes(p.lane)?p.lane:0;
    if(p.pos===2) return 2;
    return [1,5].includes(p.pos)===p.rad?1:3;
  };
  const rows=[];
  for(const id of [3,2,1,0]){
    const A=ours.filter(p=>lane(p)===id),B=theirs.filter(p=>lane(p)===id);
    const {paired,remaining}=pairLanePlayers(A,id?B:[]);
    const add=(a,b)=>{
      const ally=bySlot.get(a?.slot),enemy=bySlot.get(b?.slot);
      const copy=e=>e?{...e,rating:null,reasons:[]}:null;
      const left=copy(ally),right=copy(enemy);
      tempoPair(left,right);
      rows.push({lane:id,inferred,ally,enemy,left:left?.rating,right:right?.rating,ours:A,theirs:B});
    };
    for(const p of A) add(p,paired.get(p));
    for(const q of id?remaining:B) add(null,q);
  }
  return rows;
}

// A merged window is a display fallback. It never contributes twice to the full-match rating.
function reviewFrames(row){
  const frames=[];
  for(const t of [10,20,35,LATE,ALL]) frames.push(tempoFrame(row,t,frames));
  if(row.m?.dur>=2100 && !frames[2].ranked && !frames[3].ranked){
    const combined=tempoFrame(row,AFTER20,frames);
    if(combined.ranked || !frames[2].pairs.some(pair=>pair.ally?.rating!=null)){
      frames[2]=combined;
      frames[3]={pairs:[]};
    }
  }
  return frames;
}
function needsPhaseData(m){
  if(!m?.parsed || m.src!=="opendota" || m.dur<600) return false;
  return [10,20,35].some(t=>m.dur>=t*60 && m.players.some(p=>
    !Number.isFinite(p.g[t]) || !Number.isFinite(p.x[t])));
}

function tempoRange(m,t){
  const start=t===LATE ? 35 : t===35 || t===AFTER20 ? 20 : t===20 ? 10 : 0;
  const end=t===ALL || t===LATE || t===AFTER20 ? m.dur/60 : Math.min(t,m.dur/60);
  return {start,end,period:Math.max(t===ALL?1:.1,(end-start)/10)};
}

function tempoFrame(row,minute,previous){
  const m = row.m;
  if(!m?.parsed) return {pairs:[],note:"等待解析"};
  const {start,end}=tempoRange(m,minute);
  const terminal=minute===LATE || minute===AFTER20 || (minute===35 && end<35);
  if(terminal && end-start<1) return {pairs:[],note:end<=start?"比赛已结束":"不足一分钟"};
  if(!terminal && minute !== ALL && (m.dur || row.dur) < minute*60) return {pairs:[],note:"比赛已结束"};
  const pairs = [1,2,3,4,5].map(pos=>{
    const side = rad => {
      const player = m.players.find(p=>p.pos===pos && p.rad===rad);
      return player ? tempoPlayer(m,player,terminal?ALL:minute) : null;
    };
    const ally=side(row.rad), enemy=side(!row.rad);
    tempoPair(ally,enemy);
    return {pos,ally,enemy};
  });
  const events=minute===ALL?ratingEvents(m):null;
  const frame = {minute,pairs,events,...rankTempo(m,pairs.flatMap(pair=>[pair.ally,pair.enemy]),minute,events)};
  if(frame.ranked){
    const early=minute===10 ? frame : previous?.[0] || tempoFrame(row,10);
    const mid=minute===20 ? frame : minute===ALL && m.dur>=1200
      ? previous?.[1] || tempoFrame(row,20,[early]) : null;
    evaluateRoles(m,frame,minute,early,mid,previous);
  }
  return frame;
}

// Intervals are open on the left except for the first window.
// Cumulative counters use final totals for the last partial minute. Healing
// timelines can differ from the final summary, so never subtract across them.
function phaseTotals(p,start,end,terminal,full){
  const final=terminal || full;
  const delta=(values,total,allowNegative=false)=>{
    const last=final ? total : values?.[end];
    const first=start || allowNegative ? values?.[start] : 0;
    const change=difference(last,first);
    return !allowNegative && change<0 ? null : change;
  };
  const healingEnd=Math.floor(end);
  const healing=full ? p.heal : healingEnd>start ?
    difference(p.healt?.[healingEnd],start ? p.healt?.[start] : 0) : null;
  let goldLost=null;
  const lossTimes=p.lossTimes ?? p.dl;
  if(lossTimes && lossTimes.length===p.d && p.deathLoss?.length===p.d){
    goldLost=0;
    for(const [i,t] of lossTimes.entries()){
      if((start && t<=start*60) || t>Math.round(end*60)) continue;
      if(!Number.isFinite(p.deathLoss[i])){ goldLost=null; break; }
      goldLost+=p.deathLoss[i];
    }
  }
  return {heroDamage:delta(p.hdt,p.hd),towerDamage:delta(p.tdt,p.td),
    netWorthDelta:delta(p.nwt,p.nw,true),goldLost,
    healing:Number.isFinite(healing) && healing>=0 ? healing : null,
    healingThrough:terminal && healingEnd<end ? healingEnd : null};
}

// After laning, victim lane is irrelevant. Without replay contacts, require
// a linked teammate and an isolated kill, excluding recorded teamfights.
function postLaneAction(m,time,target){
  const replay=target.engagements?.find(x=>x[0]===time);
  if(replay) return replay[1]===1?"pick":replay[1]===2?"fight":"other";
  const fight=m.events?.fights?.find(f=>f.start<=time && time<=f.end &&
    f.players.some(q=>q.slot===target.slot && q.deaths>0));
  if(fight){
    const active=fight.players.filter(q=>q.damage>0 || q.deaths>0 || q.healing>0);
    if([true,false].every(rad=>active.filter(q=>(q.slot<128)===rad).length>=3)) return "fight";
    return "other";
  }
  const linked=m.players.some(q=>q.rad!==target.rad &&
    q.assistLog?.some(([t,slot])=>t===time && slot===target.slot));
  if(!linked || !m.players.every(q=>q.hasKills!==false && Array.isArray(q.kl) && q.kl.length===q.k)) return "unknown";
  return m.players.some(q=>q.kl.some(([t,key])=>Math.abs(t-time)<=10 &&
    (t!==time || key!=="npc_dota_hero_"+target.heroKey)))?"other":"estimated";
}

// Keep cumulative scoreboard numbers separate from window deltas.
function windowStats(m,side,minute){
  const p = side.player, full = minute===ALL;
  const {start,end}=tempoRange(m,minute);
  const terminal=minute===LATE || minute===AFTER20 || (minute===35 && end<35);
  const before = start ? tempoPlayer(m,p,start) : null;
  const delta = key => start ? difference(side[key],before[key]) : side[key];
  const k = delta("k"), d = delta("d");
  const rate = series => {
    const avg=series===p.g ? p.gpm : p.xpm;
    const last=!terminal ? sampleAt(m,series,minute) :
      series===p.g && m.src==="stratz" ? p.nw :
      Number.isFinite(avg) ? avg*end : null;
    const value=difference(last,sampleAt(m,series,start));
    return value==null || (value<0 && !(series===p.g && m.src==="stratz")) ? null : value/(end-start);
  };
  const gpm = full ? p.gpm : rate(p.g);
  const xpm = full ? p.xpm : rate(p.x);
  const inWindow = ([time])=>full || (time<=Math.round(end*60) && (!start || time>start*60));
  const events = (p.kl || []).filter(inWindow);
  const knownLane = q => [1,2,3].includes(q?.lane);
  // Same-lane counterkills and away rotations are distinct. Only override
  // inferred victim lanes when a first-ten-minute replay contact is linked.
  const location=(time,target)=>time>=600?null:p.laneRuns?.find(([start,end,lane,events])=>
    time>=start && time<end && events.some(([t,slot])=>t===time && slot===target.slot))?.[2];
  const home=knownLane(p)?p.lane:[4,5].includes(p.pos)?m.players.find(q=>
    q.rad===p.rad && q.pos===(p.pos===5?1:3) && [1,3].includes(q.lane) &&
    p.laneRuns?.some(([a,b,l])=>l===q.lane && b-a>=30))?.lane:null;
  const seen=new Set(),victims=[],moves=[],counts={rotations:0,located:0,picks:0,estimated:0,fights:0,unknown:0};
  const gankTimes={kills:[],assists:[]},ganks=[];
  const record=(time,target)=>{
    const mark=kind=>moves.push({time,slot:target.slot,kind});
    const smoke=p.smokeKills?.some(([t,key])=>t===time && key==="npc_dota_hero_"+target.heroKey);
    if(smoke) mark("smoke");
    if(time<=600){
      const actual=location(time,target);
      const lane=actual??(knownLane(p)&&knownLane(target)?target.lane:null);
      if(home==null || lane==null){counts.unknown++;return false;}
      if(lane===home) return false;
      counts.rotations++;
      if(!smoke) mark("rotation");
      if(actual!=null) counts.located++;
    }else{
      const kind=postLaneAction(m,time,target);
      if(kind==="fight") counts.fights++;
      if(kind==="unknown") counts.unknown++;
      if(kind!=="pick" && kind!=="estimated") return false;
      counts.picks++;
      if(!smoke) mark(kind);
      if(kind==="estimated") counts.estimated++;
    }
    ganks.push({time,slot:target.slot,estimated:!smoke && moves.at(-1)?.kind==="estimated"});
    victims.push(target.hero);
    return true;
  };
  let kills=events.length===k ? 0 : null;
  const killTargets=[];
  for(const [time,key] of events){
    if(kills==null) break;
    const targets=m.players.filter(q=>q.rad!==p.rad && q.heroKey && key==="npc_dota_hero_"+q.heroKey);
    if(targets.length!==1){kills=null;break;}
    const id=time+":"+targets[0].slot;
    if(seen.has(id)) continue;
    seen.add(id);
    killTargets.push([time,targets[0]]);
  }
  if(kills!=null) for(const [time,target] of killTargets) if(record(time,target)){kills++;gankTimes.kills.push(time);}
  // A confirmed zero over the whole match is also zero in any subwindow.
  const assists = p.missing?.includes("a") || p.hasAssists===false ? null : (delta("a") ?? (p.a===0 && p.hasAssists===true ? 0 : null));
  const assistTargets=[];
  for(const [time,slot] of (p.assistLog || []).filter(inWindow)){
    const id=time+":"+slot;
    const target=m.players.find(q=>q.slot===slot && q.rad!==p.rad);
    if(seen.has(id) || !target) continue;
    seen.add(id);
    assistTargets.push([time,target]);
  }
  const linked=assistTargets.length;
  let assisted=0;
  if(!Number.isFinite(assists) || linked<=assists)
    for(const [time,target] of assistTargets) if(record(time,target)){assisted++;gankTimes.assists.push(time);}
  const partial = !Number.isFinite(assists) || linked!==assists || counts.unknown>0;
  const gankAssists = assisted || !partial ? assisted : null;
  const cross=kills==null || (counts.unknown && !kills && !assisted && end<=10) ? null : kills+assisted;
  const located=cross==null?null:counts.located;
  const openings=m.players.reduce((n,q)=>n+(q.engagements?.filter(row=>row[1]===2 &&
    row[2]===p.slot && q.rad!==p.rad && inWindow(row)).length??0),0);
  if(openings) for(const q of m.players) for(const row of q.engagements??[]){
    if(q.rad!==p.rad && row[1]===2 && row[2]===p.slot && inWindow(row))
      moves.push({time:row[0],slot:q.slot,kind:"opening"});
  }
  return {gpm,xpm,k,d,a:assists,cross,moves,gankTimes,ganks,...counts,located,openings,gankKills:kills,gankAssists,partial,victims,
    ...phaseTotals(p,start,end,terminal,full)};
}

// Evaluate poor performance independently of the leader ranking.
// An unobserved assist can invalidate a candidate, so report it separately.
function severeDeficits(entries,period){
  const median = metric => {
    const rates = entries.map(e=>e.window[metric]).sort((a,b)=>a-b);
    return (rates[4]+rates[5])/2;
  };
  const gold = median("gpm"), xp = median("xpm");
  if(gold<=0 || xp<=0) return [];
  const candidates=[];
  for(const entry of entries){
    const w=entry.window;
    if(w.k!==0 || (w.a!=null && w.a!==0) || w.d<2*period) continue;
    if(w.gpm>gold*.85 || w.xpm>xp*.85) continue;
    const rival=entries.find(other=>other.player.rad!==entry.player.rad && other.player.pos===entry.player.pos);
    const v=rival?.window;
    if(!v || v.k<2*period || v.gpm<=0 || v.xpm<=0) continue;
    if(w.gpm>v.gpm*.75 || w.xpm>v.xpm*.75) continue;
    const deficit = (1-w.gpm/v.gpm + 1-w.xpm/v.xpm)/2;
    const severity = deficit*50 + 25*Math.min(1,w.d/(5*period)) + 25*Math.min(1,v.k/(5*period));
    candidates.push({entry,rival,severity,provisional:w.a==null});
  }
  return candidates;
}

function rankTempo(match,players,minute,events){
  const entries = players.filter(Boolean);
  const {start,end,period}=tempoRange(match,minute);
  for(const entry of entries){
    const w=entry.window=windowStats(match,entry,minute);
    w.gankImpact=gankImpact(match,entry.player,w.ganks,end);
    if(entry.player.pos===5 && entry.player.positionConfidence!=="low"){
      const saves=supportPlays(match,entry.player,end*60)
        .filter(e=>e.type===1 && e.recovery && e.t>=start*60).sort((a,b)=>a.t-b.t);
      let last=-Infinity;
      w.saves=0;
      for(const save of saves) if(save.t-last>=15){w.saves++;last=save.t;}
    }
  }
  return scoreTempoEntries(entries,period,events);
}

// GPM, XPM, combat, initiative, assist credit, opening credit.
const TEMPO_ROLES=[
  [25,20,35,20,0,1],
  [28,20,37,15,.1,.7],
  [20,20,35,25,.25,1],
  [18,17,35,30,.4,1.35],
  [12,13,35,40,.5,1.25],
  [14,14,42,30,.45,1]
];
function scoreTempoEntries(entries,period,events){
  const complete = key => entries.length===10 && entries.every(e=>Number.isFinite(e.window[key]));
  const best = {};
  for(const key of ["gpm","xpm"]){
    if(complete(key)) best[key] = Math.max(...entries.map(e=>e.window[key]));
  }
  const crossKnown = complete("cross") && (entries.some(e=>e.window.cross>0 || e.window.openings>0 || e.window.saves>0) ||
    !entries.some(e=>e.window.unknown>0));
  if(!complete("k") || !complete("d") || entries.some(e=>e.window.k<0 || e.window.d<0)
     || !complete("gpm") || !complete("xpm")){
    return {best,crossKnown,note:"数据不足"};
  }
  const ratio = (value,maximum) => maximum>0 ? Math.max(0,value)/maximum : 0;
  const killScale = Math.max(3*period,...entries.map(e=>e.window.k));
  const actionCount=w=>(w.cross??0)*(w.gankImpact?.weight??1);
  const crossScale=Math.max(2*period,...entries.map(e=>actionCount(e.window)+(e.window.openings??0)));
  const assistsKnown=complete("a") && entries.every(e=>e.window.a>=0);
  for(const e of entries){
    const w=e.window;
    const role=e.player?.positionConfidence==="low"?0:e.player?.pos??0;
    const [farm,xp,combat,initiative,assist,opening]=TEMPO_ROLES[role]??TEMPO_ROLES[0];
    const survival=1/(1+w.d/period);
    // Diminishing returns keep passive assists from matching a run of solo kills.
    const base=w.k+(assistsKnown?assist*period*Math.log1p(w.a/period):0);
    const actions=crossKnown?Math.max(base,.75*actionCount(w)):base;
    const kills=Math.min(1,actions/killScale)*survival;
    w.rotationCredit=Math.round((kills-Math.min(1,base/killScale)*survival)*combat*10)/10;
    const moves=actionCount(w)+opening*(w.openings??0)+(role===5?Math.min(period,w.saves??0):0);
    const cross=crossKnown?Math.min(1,moves/crossScale)*survival:0;
    const total=farm*ratio(w.gpm,best.gpm)+xp*ratio(w.xpm,best.xpm)+combat*kills+initiative*cross;
    const available=crossKnown?100:100-initiative;
    w.tempoWeights=[farm,xp,combat,crossKnown?initiative:0].map(n=>Math.round(n*1000/available)/10);
    w.score=Math.round(total*1000/available)/10;
    if(events){
      w.baseTempo=w.score;
      w.score=roleClamp(w.score+eventTempo(events,e.player));
      w.eventTempo=Math.round((w.score-w.baseTempo)*10)/10;
    }
  }
  const ranked = [...entries].sort((a,b)=>b.window.score-a.window.score);
  const [first,second] = ranked;
  const result = {best,crossKnown,ranked};
  if(first.window.score-second.window.score<1.99 || first.window.score<35)
    return {...result,note:"无明显主导"};
  return {...result,leader:first};
}

// Use the player's identity across frames, never the match result or final assist count.
function sustainedPressure(full,early,mid){
  if(!early.ranked || !mid.ranked) return [];
  const lookup = (frame,entry) => frame.ranked.find(e=>e.player===entry.player);
  const late = entry => {
    const at20 = lookup(mid,entry);
    if(!at20) return null;
    const k = difference(entry.k,at20.k), d = difference(entry.d,at20.d);
    return k==null || d==null || k<0 || d<0 ? null : {k,d,impact:k/(1+d)};
  };
  const candidates=[];
  for(const entry of full.ranked){
    const rival=full.ranked.find(e=>e.player.rad!==entry.player.rad && e.player.pos===entry.player.pos);
    if(!rival || entry===full.leader) continue;
    const history=[early,mid].map(frame=>{
      const own=lookup(frame,entry)?.window, opp=lookup(frame,rival)?.window;
      if(!own || !opp || opp.gpm<=0 || opp.xpm<=0 || opp.k<2) return null;
      if(frame.ranked.filter(e=>e.window.score>opp.score).length>=3 || opp.score-own.score<20) return null;
      return {own,opp};
    });
    if(history.some(x=>!x)) continue;
    const [first,second]=history;
    if(first.own.d<2 || first.own.gpm>first.opp.gpm*.75 || first.own.xpm>first.opp.xpm*.75) continue;
    if(second.own.score>40 || second.own.k>1 || second.own.cross>0) continue;
    if(history.some(({own})=>own.k>1 || (own.a!=null && (own.a<0 || own.a>2)))) continue;
    const ownLate=late(entry);
    if(!ownLate) continue;
    const teammates=full.ranked.filter(e=>e.player.rad===entry.player.rad && e!==entry)
      .map(e=>({entry:e,late:late(e)})).filter(t=>t.late)
      .sort((a,b)=>b.late.impact-a.late.impact || b.late.k-a.late.k);
    const teammate=teammates[0];
    // Require positive evidence of a stronger teammate, not merely a weak lane.
    if(!teammate || teammate.late.k<2 || teammate.late.impact<=ownLate.impact) continue;
    if(ownLate.k>=3 && ownLate.impact>=2) continue;
    candidates.push({entry,rival,history,ownLate,teammate,
      provisional:history.some(({own})=>own.a==null),
      severity:history.reduce((sum,h)=>sum+h.opp.score-h.own.score,0)/2});
  }
  return candidates;
}
