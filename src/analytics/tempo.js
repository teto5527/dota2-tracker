// Cumulative XP approximation. https://dota2-tools.com/gpm-xpm-calculator/
const TEMPO_XP = [0,250,650,1200,2000,2850,3775,4825,5975,7200,8500,9875,11325,12850,14450,
  16125,17875,19700,21600,23600,25800,28200,30800,33600,36600,40600,45600,51600,58600,66600];

function tempoRows(rows){
  return [...rows].sort((a,b) => b.start - a.start).slice(0,50);
}

// Recover counts only. A death can be a deny or neutral kill, and a
// simultaneous assist may overlap a teammate's kill. Never infer targets.
function stratzKillBounds(match,p,start,end){
  if(match?.src!=="stratz" || p.hasKills!==false || p.missing?.includes("k") ||
     !Number.isInteger(p.k) || p.k<0 ||
     match.provenance?.conflicts?.some(c=>["k","d","a","kl","dl","assistTimes"].includes(c.field))) return;
  if(!p.k) return {min:0,max:0};
  const allies=match.players.filter(q=>q.rad===p.rad && q!==p);
  const foes=match.players.filter(q=>q.rad!==p.rad);
  if(allies.length!==4 || foes.length!==5) return;
  const seconds=new Map();
  function add(time,key){
    if(!Number.isFinite(time) || time>match.dur) return false;
    if(!seconds.has(time)) seconds.set(time,{deaths:0,kills:0,assists:0});
    seconds.get(time)[key]++;
    return true;
  }
  for(const q of foes){
    if(!q.hasDeaths || q.missing?.includes("d") || q.dl?.length!==q.d ||
       !q.dl.every(t=>add(t,"deaths"))) return;
  }
  for(const q of allies){
    if(!q.hasKills || q.missing?.includes("k") || q.kl?.length!==q.k ||
       !q.kl.every(([t])=>add(t,"kills"))) return;
  }
  if(p.assistTimes && !p.assistTimes.every(t=>add(t,"assists"))) return;
  let inside=0,outside=0;
  for(const [time,{deaths,kills,assists}] of seconds){
    const possible=deaths-Math.max(kills,assists);
    if(possible<0) return;
    if((!start || time>start*60) && time<=end*60) inside+=possible;
    else outside+=possible;
  }
  const min=Math.max(0,p.k-outside),max=Math.min(inside,p.k);
  if(min<=max) return {min,max};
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
    else {
      const bounds=stratzKillBounds(match,player,0,minute);
      if(bounds && bounds.min===bounds.max) k=bounds.min;
    }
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
function tempoPair(left,right,entries=[],minute=10){
  if(!left || !right || ![left.gold,right.gold].every(Number.isFinite)) return;
  const duration=Math.max(1,minute/10),scale=Math.sqrt(duration);
  const parts=[];
  // Use the other four players so an exceptional performance never subtracts itself.
  function add(label,key,weight,spread,direction=1){
    if(![left[key],right[key]].every(Number.isFinite)) return;
    const peers=e=>entries.filter(q=>q.player!==e.player && q.player.rad===e.player.rad).map(q=>q[key]);
    const a=peers(left),b=peers(right);
    const team=a.length===4 && b.length===4 && [...a,...b].every(Number.isFinite)
      ? (a.reduce((s,n)=>s+n,0)-b.reduce((s,n)=>s+n,0))/4 : 0;
    const gap=left[key]-right[key];
    const shared=gap*team>0?Math.sign(gap)*Math.min(Math.abs(gap),Math.abs(team)):0;
    const delta=Math.tanh(direction*(gap-.6*shared)/spread);
    parts.push({label,weight,delta});
  }
  add("经济","gold",30,Math.max(1200*scale,(left.gold+right.gold)*.18));
  add("等级","level",20,2.5*scale);
  add("击杀","k",25,3.5*scale);
  add("生存","d",15,3.5*scale,-1);
  add("助攻","a",10,5*scale);
  const weight=parts.reduce((s,p)=>s+p.weight,0);
  const delta=parts.reduce((s,p)=>s+p.weight*p.delta,0)/weight;
  for(const side of [left,right]){
    const sign=side===left?1:-1;
    side.rating=Math.round(500+500*sign*delta)/100;
    side.reasons=parts.filter(p=>sign*p.delta>0)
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
      tempoPair(left,right,entries,10);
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

    return {pos,ally,enemy};
  });
  const roster=pairs.flatMap(({ally,enemy})=>[ally,enemy]).filter(Boolean);
  for(const pair of pairs) tempoPair(pair.ally,pair.enemy,roster,end);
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
  const openings=!m.players.some(q=>Array.isArray(q.engagements)) ? null : m.players.reduce((n,q)=>n+(q.engagements?.filter(row=>row[1]===2 &&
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

// Evidence of participation in building the current lead, not a share of
// team gold. Each minute counts once and is confirmed one sample later.
// A phase can use prior history, never its own future to discount a kill.
function tempoOwnership(match,p,end,evidence){
  const ga=match.ga;
  if(!ga?.length || !impactClean(match,null,"ga")) return [];
  const credit=new Map(),sign=p.rad?1:-1;
  function record(t,value){
    if(!(t>0 && t<=end*60)) return;
    const i=Math.ceil(t/60);
    credit.set(i,Math.max(value,credit.get(i)??0));
  }
  if(p.kl?.length<=p.k) for(const [t] of p.kl) record(t,1);
  const assists=p.assistTimes??p.assistLog?.map(x=>x[0]);
  if(assists?.length<=p.a){
    if(evidence) for(const e of evidence) record(e.time,e.credit);
    else for(const t of assists) record(t,ASSIST_BASE);
  }
  const history=[0,0];
  let earned=0;
  for(let i=2;i<=Math.min(end,ga.length-1);i++){
    const samples=[ga[i-2],ga[i-1],ga[i]];
    if(!samples.every(Number.isFinite)){ earned=0; history[i]=0; continue; }
    const [before,after,now]=samples.map(x=>Math.max(0,sign*x));
    const gain=Math.max(0,Math.min(after,now)-before);
    const threshold=deficitThreshold(i-2);
    const weight=1/(1+(before/threshold)**2);
    // Losing the lead erases the protection. Repeated cleanup in an
    // established lead supplies little new evidence.
    earned*=after>0 ? .96*Math.min(1,now/after) : 0;
    earned+=Math.min(.5,gain/threshold)*weight*(credit.get(i-1)??0);
    history[i]=Math.min(1,earned);
  }
  return history;
}

// The last completed minute establishes the stakes. Only completed
// samples inside the review window may confirm a swing.
function tempoStakes(match,rad,time,end,history=[]){
  const i=Math.ceil(time/60)-1,ga=match.ga;
  if(i<0 || !Number.isFinite(ga?.[i]) || !impactClean(match,null,"ga")) return null;
  const sign=rad?1:-1,lead=sign*ga[i],threshold=deficitThreshold(i);
  const base=1/(1+Math.pow(Math.max(0,lead)/threshold,2));
  // A single shared kill is weak evidence. Repeated contributions
  // progressively protect more of the value of subsequent play.
  const ownership=history[i]??0;
  const discount=base+(1-base)*.8*ownership**2;
  const after=ga[i+1],held=ga[i+2];
  if(i+2>end || !Number.isFinite(after) || !Number.isFinite(held)) return {weight:discount,swing:null};
  const gain=Math.min(after*sign-lead,held*sign-lead);
  // Credit a local stop, but reserve full comeback value for gains
  // still visible four minutes later or a sustained return to parity.
  let retention=1;
  if(lead<=-threshold && gain>0){
    // Use the last observed minute only when the game itself ends early.
    const last=end===match.dur/60?Math.min(i+4,Math.floor(end)):i+4;
    const later=last<=end?ga[last]:null;
    const kept=Number.isFinite(later)?Math.max(0,Math.min(1,(sign*later-lead)/gain)):0;
    retention=gain>=-lead?1:.25+.75*kept;
  }
  // Repeated smaller gains while building a lead can matter as much as
  // one large fight. Compare the two signals rather than adding them.
  const burst=Math.max(0,gain-800)/Math.max(1200,threshold*.5);
  const extension=Math.max(0,gain-250)/(threshold*.5)*Math.min(1,2*ownership);
  // A negligible extension must not activate a 25-point dimension
  // for all ten players when the phase otherwise has no swing evidence.
  const swing=Math.min(1,Math.max(burst,extension>=.05?extension:0))*base*retention;
  return {weight:discount+.5*Math.min(1,burst)*base*retention,swing};
}

// Use a single attribution factor per fight. Missing evidence stays neutral.
function fightCredit(match,p,w,f,plays){
  const inside=t=>t>=f.start && t<=f.end;
  const team=match.players.filter(q=>q.rad===p.rad);
  const allies=f.players.filter(x=>team.some(q=>q.slot===x.slot));
  const self=allies.find(x=>x.slot===p.slot);
  if(!self || allies.length!==5) return 1;
  const linked=w.assistEvidence.filter(e=>inside(e.time));
  const kills=(p.kl??[]).filter(([t])=>inside(t));
  const opened=w.moves?.some(x=>x.kind==="opening" && inside(x.time) &&
    team.some(q=>q!==p && q.kl?.some(([t,key])=>inside(t) && t>=x.time && t-x.time<=12 &&
      match.players.some(v=>v.slot===x.slot && key==="npc_dota_hero_"+v.heroKey))));
  if(opened && f.players.every(x=>Number.isInteger(x.deaths)) &&
     f.players.reduce((n,x)=>n+(allies.includes(x)?-1:1)*x.deaths,0)>0) return 1.10;
  if(plays.some(x=>inside(x.t) && (x.type!==1 || x.recovery || x.rescue))) return 1.05;
  const total=allies.reduce((n,x)=>n+x.damage,0);
  if(!(total>0) || self.damage>=.05*total || !Array.isArray(p.supportEvents) || self.items?.length ||
     !Array.isArray(self.abilities) || self.abilities.length || self.healing!==0) return 1;
  if(!kills.length && linked.length) return .90;
  if(kills.length===1 && !linked.length && kills[0][0]>=f.end-3 &&
     team.filter(q=>q!==p).flatMap(q=>q.kl??[]).filter(([t])=>inside(t) && t<kills[0][0]-3).length>=3 &&
     match.players.some(v=>v.rad!==p.rad && v.pos>=4 && kills[0][1]==="npc_dota_hero_"+v.heroKey)) return .85;
  return 1;
}

// One conservative signal per fight with an enemy death, never an inferred assist.
function tempoFightEvidence(match,p,w,fights,support){
  if(Number.isFinite(w.a) || (w.k>0 && p.kl?.length!==p.k)) return 0;
  let count=0,last=-Infinity;
  for(const f of fights){
    if(f.start<=last || (p.kl??[]).some(([t])=>t>=f.start && t<=f.end)) continue;
    const self=f.players.find(q=>q.slot===p.slot);
    const team=f.players.filter(q=>(q.slot<128)===p.rad);
    if(!self || team.length!==5 || !f.players.some(q=>(q.slot<128)!==p.rad && q.deaths>0)) continue;
    const damage=team.reduce((n,q)=>n+q.damage,0);
    const control=support.some(x=>x.t>=f.start && x.t<=f.end && (x.type!==1 || x.recovery || x.rescue));
    if(!(self.damage>=Math.max(150,.1*damage) || self.healing>=200 || control)) continue;
    count++;
    last=f.end;
  }
  return count;
}

function tempoContext(match,entries,start,end){
  // Some providers timestamp the final kill one second past the game clock.
  const inside=t=>t>start*60 && t<=end*60+(Math.round(end*60)===match.dur?1:0);
  const fights=(match.events?.fights??[]).filter(f=>f.start>=start*60 && inside(f.end) &&
    f.players?.length===10 && f.players.every(q=>Number.isFinite(q.damage)));
  for(const {player:p,window:w} of entries){
    const evidence=assistEvidence(match,p,w,end);
    const linked=evidence.filter(e=>inside(e.time));
    if(linked.length<=w.a) for(const g of w.ganks){
      const assist=linked.find(e=>e.time===g.time && e.slot===g.slot);
      if(assist) g.credit=assist.credit;
    }
    w.gankImpact=gankImpact(match,p,w.ganks,end);
    const history=tempoOwnership(match,p,end,evidence);
    const stakes=t=>tempoStakes(match,p.rad,t,end,history);
    // Preserve a sustained spell of lead creation in the full review.
    // Phase ratings never inherit points for actions in an earlier phase.
    w.creation=0;
    if(!start && end===match.dur/60){
      for(let i=3;i<history.length;i++){
        w.creation=Math.max(w.creation,Math.min(history[i-2],history[i-1],history[i]));
      }
    }
    const kills=(p.kl??[]).map(x=>x[0]).filter(inside);
    w.assistEvidence=linked.length<=w.a?linked:[];
    const units=factor=>Number.isFinite(w.a) ?
      ASSIST_BASE*(w.a-w.assistEvidence.length)+w.assistEvidence.reduce((n,e)=>n+e.credit*factor(e.time),0) : null;
    w.assistUnits=units(()=>1);
    const weighted=(times,n)=>Number.isFinite(n) && times.length<=n ?
      n-times.length+times.reduce((s,t)=>s+(stakes(t)?.weight??1),0):n;
    w.effectiveKills=weighted(kills,w.k);
    w.effectiveAssists=units(t=>stakes(t)?.weight??1);
    const support=supportPlays(match,p,end*60);
    // Replay-only data may have linked engagements without teamfight summaries.
    const openings=(w.moves??[]).filter(x=>x.kind==="opening" && match.players.some(q=>
      q!==p && q.rad===p.rad && q.kl?.some(([t,key])=>Math.abs(t-x.time)<=1 &&
      match.players.some(v=>v.slot===x.slot && key==="npc_dota_hero_"+v.heroKey))));
    w.confirmedFights=tempoFightEvidence(match,p,w,fights,support);
    const factors=fights.map(f=>fightCredit(match,p,w,f,support));
    const plays=new Map();
    const record=(time,credit)=>{
      const value=stakes(time)?.swing;
      if(value==null) return;
      const index=Math.ceil(time/60);
      const fight=fights.findIndex(f=>time>=f.start && time<=f.end);
      const factor=factors[fight]??(
        openings.some(x=>Math.abs(x.time-time)<=1) && value>0 ? 1.10 :
        support.some(x=>x.t>=start*60 && x.t<=time && time-x.t<=10 &&
          (x.type!==1 || x.recovery || x.rescue)) ? 1.05 : 1);
      // Don't discount a low-credit assist or damage share twice.
      const adjusted=factor<1?Math.min(credit,factor):credit*factor;
      plays.set(index,Math.max(plays.get(index)??0,value*adjusted));
    };
    if(kills.length<=w.k) for(const t of kills) record(t,1);
    for(const e of w.assistEvidence) record(e.time,e.credit);
    let damage=0,raw=0;
    for(const f of fights){
      const self=f.players.find(q=>q.slot===p.slot);
      if(!self) continue;
      const impact=stakes(f.start);
      raw+=self.damage;
      damage+=self.damage*(impact?.weight??1);
      const peak=Math.max(...f.players.map(q=>q.damage));
      if(peak>0 && self.damage>0) record(f.start,Math.sqrt(self.damage/peak));
    }
    if(Number.isFinite(w.heroDamage)) w.effectiveDamage=Math.max(0,w.heroDamage-raw)+damage;
    else if(fights.length) w.effectiveDamage=damage;
    const push=end===match.dur/60 && !start?siegeValue(p):null;
    w.swingUnits=[...plays.values()].reduce((sum,n)=>sum+n,0);
    w.pushUnits=push?Math.max(0,push.credit-push.unknown)/5000:0;
  }
}

// Use verified outcomes, never impute a save or opener from a teamfight assist.
function tempoSupport(match,p,w,start,end){
  const plays=supportPlays(match,p,end*60).filter(x=>!start || x.t>start*60);
  const statuses=beneficialStatusPlays(match,p,start*60,end*60,plays);
  const saves=plays.filter(x=>x.type===1 && (x.recovery || x.rescue)).map(x=>x.t)
    .concat(statuses.map(x=>x.end)).sort((a,b)=>a-b);
  w.saves=Array.isArray(p.supportEvents)||Array.isArray(p.beneficialEvents) ? 0 : null;
  let last=-Infinity;
  for(const time of saves) if(time-last>=15){w.saves++;last=time;}
  const minutes=end-start;
  const controls=plays.filter(x=>x.type!==1 && !w.moves.some(m=>m.kind==="opening" &&
    m.time>=x.t && m.time-x.t<=12)).reduce((n,x)=>n+supportPlayUnits(x),0);
  const terms=[];
  if(controls>0) terms.push(controls*5/minutes);
  // Match totals must never leak into a phase. Only count verified allied healing.
  if(!start && end===match.dur/60){
    const stuns=match.events?.support?.find(x=>x.slot===p.slot)?.stuns;
    const clean=field=>!match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field===field);
    if(Number.isFinite(stuns) && clean("stuns")) terms.push(stuns/(2*Math.max(20,minutes)));
    if(Number.isFinite(p.allyHeal) && clean("heal")) terms.push(supportHealingScore(p.allyHeal,Math.max(20,minutes))/100);
  }
  w.utility=terms.length?Math.min(1,Math.max(0,...terms)):null;
}

function participationCurve(rate){
  const x=Math.max(0,Math.min(1,(rate-.5)/.4));
  return (x+x*x)/2;
}

// Interpolate through the first support death, then use the core curve
// shifted by one death per ten minutes from the second death onward.
function tempoRetention(deathsPerTen,support,initiative=false){
  const slope=initiative ? .65 : 1;
  if(!support) return 1/(1+slope*deathsPerTen);
  if(deathsPerTen>=2) return 1/(1+slope*(deathsPerTen-1));
  const first=initiative ? .8 : .7;
  if(deathsPerTen<=1) return 1-(1-first)*deathsPerTen;
  return first+(deathsPerTen-1)*(1/(1+slope)-first);
}

function rankTempo(match,players,minute,events){
  const entries = players.filter(Boolean);
  const {start,end,period}=tempoRange(match,minute);
  for(const entry of entries){
    const w=entry.window=windowStats(match,entry,minute);
    if([4,5].includes(entry.player.pos) && entry.player.positionConfidence!=="low")
      tempoSupport(match,entry.player,w,start,end);
  }
  tempoContext(match,entries,start,end);
  return scoreTempoEntries(entries,period,events);
}

// Give the first effective moves more credit without changing the saturation point.
function initiativeRatio(moves,scale,deathsPerTen,support=false){
  const share=Math.min(1,moves/scale);
  return (2*share/(1+share))*tempoRetention(deathsPerTen,support,true);
}
function scoreTempoEntries(entries,period,events){
  const complete = key => entries.length===10 && entries.every(e=>Number.isFinite(e.window[key]));
  const best = {};
  for(const key of ["gpm","xpm"]){
    if(complete(key)) best[key] = Math.max(...entries.map(e=>e.window[key]));
  }
  const active=w=>w.cross>0 || w.openings>0 || w.saves>0;
  const crossKnown=complete("cross") && (entries.some(e=>active(e.window)) ||
    !entries.some(e=>e.window.unknown>0));
  if(!complete("k") || !complete("d") || entries.some(e=>e.window.k<0 || e.window.d<0)
     || !complete("gpm") || !complete("xpm")){
    return {best,crossKnown,note:"数据不足"};
  }
  const ratio = (value,maximum) => maximum>0 ? Math.max(0,value)/maximum : 0;

  const actionCount=w=>(w.cross??0)*(w.gankImpact?.weight??1);
  const crossScale=Math.max(2*period,...entries.map(e=>actionCount(e.window)+(e.window.openings??0)));
  // Separate scales preserve everyone else's assists when one log is incomplete.
  const hasAssists=w=>Number.isInteger(w.a) && w.a>=0;
  const killPeak=Math.max(3*period,...entries.map(e=>e.window.k));
  const takedownPeak=Math.max(killPeak,...entries.map(({window:w})=>hasAssists(w)?w.k+w.a:0));
  const teamKills=[false,true].map(rad=>entries.filter(e=>e.player?.rad===rad).reduce((n,e)=>n+e.window.k,0));
  const damageKnown=entries.some(e=>e.window.effectiveDamage>0);
  const peakDamage=damageKnown?Math.max(...entries.map(e=>e.window.effectiveDamage).filter(Number.isFinite)):0;
  // Use one comparison group for both supports. Retain global floors in
  // resource-starved games and fall back to global peaks if roles are uncertain.
  const supports=entries.filter(e=>[4,5].includes(e.player?.pos) && e.player.positionConfidence!=="low");
  const benchmark=(key,peak,floor)=>supports.length===4 && supports.every(e=>Number.isFinite(e.window[key]))
    ? Math.max(peak*floor,...supports.map(e=>e.window[key])) : peak;
  const supportGold=benchmark("gpm",best.gpm,.7),supportXp=benchmark("xpm",best.xpm,.7);
  const supportDamage=benchmark("effectiveDamage",peakDamage,.5);
  const swingPeak=Math.max(period*.75,...entries.map(e=>e.window.swingUnits??0));
  const swingKnown=entries.some(e=>e.window.swingUnits>0 || e.window.creation>=.5);
  for(const e of entries){
    const w=e.window;
    const role=e.player?.positionConfidence==="low"?0:e.player?.pos??0;
    const support=role===4 || role===5;
    const assistsKnown=hasAssists(w);
    const volume=n=>assistsKnown ? Math.log1p(n/(3*period)) : n;
    const killScale=volume(assistsKnown?takedownPeak:killPeak);
    const total=teamKills[Number(e.player?.rad)];
    const kp=support && assistsKnown && total>=5 && w.k+w.a<=total ? (w.k+w.a)/total : null;
    const initiativeKnown=active(w) || (Number.isFinite(w.cross) && !w.unknown && !w.partial);
    const measured=damageKnown && Number.isFinite(w.effectiveDamage);
    const weights=support ? [14,24,measured?14:0,initiativeKnown?19:0,swingKnown?24:0,kp==null?0:5]
      : [21,21,measured?16:0,initiativeKnown?18:0,swingKnown?24:0];
    // Keep the participation award within five points even with missing dimensions.
    const available=weights.slice(0,5).reduce((a,b)=>a+b,0);
    const scale=(100-(weights[5]??0))/available;
    w.tempoParticipation=kp;
    w.assistsKnown=assistsKnown;
    w.initiativeKnown=initiativeKnown;
    const survival=tempoRetention(w.d/period,support);
    const base=(w.effectiveKills??w.k)+(assistsKnown ? (w.effectiveAssists??ASSIST_BASE*w.a)
      : Math.min(period,.5*(w.confirmedFights??0)));
    const actions=initiativeKnown?Math.max(base,.75*actionCount(w)):base;
    const kills=Math.min(1,volume(actions)/killScale)*survival;
    w.rotationCredit=Math.round((kills-Math.min(1,volume(base)/killScale)*survival)*weights[1]*scale*10)/10;
    const moves=actionCount(w)+(w.openings??0)+(support?Math.min(period,w.saves??0):0);
    const cross=initiativeKnown?initiativeRatio(moves,crossScale,w.d/period,support):0;
    const growth=.55*ratio(w.gpm,support?supportGold:best.gpm)+.45*ratio(w.xpm,support?supportXp:best.xpm);
    const rawDamage=measured?ratio(w.effectiveDamage,support?supportDamage:peakDamage):0;
    const damage=support && measured && Number.isFinite(w.utility)
      ? rawDamage+.4*Math.max(0,w.utility-rawDamage) : rawDamage;
    const conversion=((w.swingUnits??0)+Math.min(.25*swingPeak,w.pushUnits??0))/swingPeak;
    const swing=Math.min(1,Math.max(w.creation??0,conversion));
    const values=[growth,kills,damage,cross,swing];
    if(support) values.push(kp==null?0:participationCurve(kp));
    const scaled=weights.map((n,i)=>i===5?n:n*scale);
    const points=values.map((v,i)=>v*scaled[i]);
    w.tempoWeights=scaled.map(n=>Math.round(n*10)/10);
    w.tempoPoints=points.map(n=>Math.round(n*10)/10);
    w.score=Math.round(points.reduce((a,b)=>a+b,0)*10)/10;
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
