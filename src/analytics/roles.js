// UI-independent role evaluation. Scores are heuristics, not win probabilities.
const ROLE_PHASES = {
  1:[15,20,30,35], 2:[25,40,20,15], 3:[30,30,25,15],
  4:[30,35,20,15], 5:[35,25,23,17]
};
const roleClamp = n => Math.max(0,Math.min(100,n));
const roleEntry = (frame,player) => frame?.ranked?.find(e=>e.player===player);
function weighted(parts){
  let total=0, weight=0;
  for(const [value,w] of parts){
    if(!Number.isFinite(value) || !(w>0)) continue;
    total+=value*w;
    weight+=w;
  }
  return weight ? total/weight : null;
}
function relativeRole(a,b){
  if(!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return roleClamp(50+100*(a-b)/Math.max(1,a,b));
}

// Only share credit with a core actually observed in the same lane.
function laneEvidence(early,player){
  const own=roleEntry(early,player);
  if(!own || ![1,2,3].includes(player.lane)) return {};
  const side=(rad,pos)=>early.ranked.find(e=>e.player.rad===rad && e.player.pos===pos);
  const pos=player.pos===5?1:player.pos===4?3:player.pos;
  const core=side(player.rad,pos), mirror=side(!player.rad,pos);
  if(!core || core.player.lane!==player.lane || !mirror) return {};
  const facing=side(!player.rad,pos===1?3:pos===3?1:2);
  const direct=facing?.player.lane===player.lane ? facing : null;
  const farm=(a,b)=>weighted([[relativeRole(a.gold,b.gold),4],
    [relativeRole(a.player.x?.[10],b.player.x?.[10]),3],
    [relativeRole(a.player.lht?.[10],b.player.lht?.[10]),3]]);
  const advantage=weighted([[farm(core,mirror),4],[direct?farm(core,direct):null,4],
    [roleClamp(80-20*core.d),2]]);
  const enemyCarry=pos===3 && direct ? side(player.rad,1) : null;
  const denial=enemyCarry ? farm(enemyCarry,direct) : null;
  const shared=player.pos>=4 ? roleClamp((advantage-55)*.42) : 0;
  // Team slots 0–4 are local to each side. Only attribute a positive lane
  // result to a support for time spent near the living core.
  const a=core.player.activity, seconds=a?.withAlly?.[player.slot%128];
  const presence=player.pos>=4 && [1,3].includes(player.lane) && a?.lane>=180 && a.lane<=570 &&
    Number.isFinite(seconds) && seconds>=0 && seconds<=a.lane && seconds+a.solo<=a.lane
    ? {seconds,lane:a.lane,credit:Math.min(1,2*seconds/a.lane)} : null;
  return {advantage,denial,shared,presence,core:core.player.hero,coreDeaths:core.d};
}

// Index by live defenders. Unobserved damage keeps its original value.
const SIEGE_WEIGHTS=[.05,.10,.20,.45,.90,1.30];
function siegeValue(p){
  const raw=p.td, buckets=p.siege;
  if(!(raw>0) || !Array.isArray(buckets) || buckets.length!==6 ||
     !buckets.every(n=>Number.isFinite(n) && n>=0)) return null;
  const known=buckets.reduce((sum,n)=>sum+n,0);
  if(!known || known>raw+1) return null;
  const unknown=Math.max(0,raw-known);
  const credit=buckets.reduce((sum,n,i)=>sum+n*SIEGE_WEIGHTS[i],unknown);
  const five=buckets[5], depleted=buckets.slice(0,4).reduce((s,n)=>s+n,0);
  // Mid and support have no regular building component in their role weights.
  const bonus=[2,4,5].includes(p.pos) && five>=2000 ? Math.min(5,Math.floor(five/1000)) : 0;
  return {credit,factor:credit/raw,five,four:buckets[4],depleted,unknown,bonus};
}

function conversion(entry,entries,metric){
  const team=entries.filter(e=>e.player.rad===entry.player.rad);
  if(!team.every(e=>Number.isFinite(e.player[metric]) && Number.isFinite(e.player.nw))) return null;
  const output=team.reduce((sum,e)=>sum+e.player[metric],0);
  const wealth=team.reduce((sum,e)=>sum+e.player.nw,0);
  if(!output || !wealth || !entry.player.nw) return null;
  const baseline=roleClamp(50*entry.player[metric]*wealth/(output*entry.player.nw));
  // Keep the raw denominator so a team wipe cannot normalize back to full credit.
  return metric==="td" ? roleClamp(baseline*(siegeValue(entry.player)?.factor??1)) : baseline;
}

// Team tower damage is a proxy for access to buildings, not a count of pushes.
function carryContext(match,entry,entries){
  const rad=entry.player.rad, sign=rad?1:-1;
  const samples=(match.ga || []).slice(20,Math.floor(match.dur/60)+1);
  const behind=samples.filter((g,i)=>Number.isFinite(g) && sign*g<=-deficitThreshold(i+20)).length;
  const underPressure=behind>=5 && behind*2>=samples.filter(Number.isFinite).length;
  const total=side=>entries.filter(e=>e.player.rad===side).reduce((n,e)=>n+e.player.td,0);
  const complete=entries.every(e=>Number.isFinite(e.player.td) && e.player.td>=0);
  const limited=underPressure && complete && total(!rad)>0 && total(rad)<=total(!rad)*.2;
  return {underPressure,limited,behind};
}

// Only reweight a lost lane when repeated deaths have no nearby team trade.
// Missing logs, a successful rotation or a verified recovery leave the usual paths intact.
function supportLaneLoss(entry,context){
  const {player:p,window:w}=entry,{match,lane,plays}=context;
  if(!context.opening || ![4,5].includes(p.pos) || p.positionConfidence==="low" ||
    !Number.isFinite(lane.advantage) || lane.advantage>=45 || !(w.d>=2) ||
    w.cross>0 || lane.visits?.some(v=>v.targets.length) || plays?.some(e=>e.recovery) ||
    !p.hasDeaths || !Array.isArray(p.dl)) return null;
  const deaths=p.dl.filter(t=>Number.isFinite(t) && t>=0 && t<=600);
  const team=match.players.filter(q=>q.rad===p.rad);
  if(deaths.length!==w.d || team.length!==5 ||
    team.some(q=>!q.hasKills || q.kl?.length!==q.k)) return null;
  const lost=deaths.filter(t=>!team.some(q=>q.kl.some(([at])=>Math.abs(at-t)<=12))).length;
  if(lost<2) return null;
  const severity=Math.min(1,(45-lane.advantage)/10)*Math.min(1,(lost-1)/2);
  return {lost,severity};
}

function rolePerformance(entry,rival,frame,context){
  const {lane}=context,pos=entry.player.pos;
  const features=roleFeatures(entry,rival,frame,context);
  const {farm,damage,tower,participation,roam,laneResult}=features;
  const carry=context.carry;
  const weights={
    1:carry?.underPressure
      ? {farm:30,damage:30,tower:carry.limited?5:15,survival:10,participation:carry.limited?25:15}
      : {farm:45,damage:20,tower:15,survival:10,participation:10},
    2:{farm:20,initiative:50,pressure:20,survival:10},
    3:{denial:30,farm:15,participation:35,tower:10,survival:10},
    4:context.opening
      ? {laneResult:25,laneTrade:20,supportCare:10,supportPath:15,participation:15,survival:15}
      : {participation:25,supportPath:30,supportCare:15,damage:15,survival:15},
    5:context.opening
      ? {laneResult:30,laneTrade:20,supportCare:20,supportPath:5,participation:10,survival:15}
      : {participation:25,supportPath:15,supportCare:30,damage:10,survival:20}
  };
  if(pos>=4){
    if(!context.final) features.damage=features.phaseDamage;
    const w=weights[pos];
    const loss=supportLaneLoss(entry,context);
    if(loss && Number.isFinite(laneResult)){
      features.laneLoss=loss;
      const shift=participation>laneResult ? (pos===4?10:6)*loss.severity : 0;
      w.participation-=shift;
      w.laneResult+=shift;
      if(features.survival<laneResult){
        const risk=(pos===4?5:3)*loss.severity;
        w.laneResult-=risk;
        w.survival+=risk;
      }
    }
    if(context.opening && features.laneTrade==null){
      w.laneResult+=w.laneTrade;
      delete w.laneTrade;
    }
    if(features.controlWeight && context.final){
      const shift=15*features.controlWeight;
      w.supportPath+=shift;
      w.damage-=shift;
    }
  }
  const source=[null,"damage","initiative","participation"][pos];
  if(features.fights && Number.isFinite(features[source])){
    const shift=[0,10,6,3][pos];
    weights[pos][source]-=shift;
    weights[pos].fightOutput=shift;
  }
  const breakdown=Object.entries(weights[pos]).map(([key,weight])=>({key,weight,value:features[key]}));
  // Partial assist timelines make a low rotation rate unreliable. Keep raw weights
  // for coverage, then redistribute only the uncertain share among known metrics.
  const partialPath=pos>=4 && !context.opening && entry.window.partial &&
    !features.playUnits && !features.controlWeight;
  const effective=x=>x.weight*(x.key==="supportCare" ? features.careConfidence??1 :
    partialPath && x.key==="supportPath" ? .25 : 1);
  const available=breakdown.reduce((s,x)=>s+(Number.isFinite(x.value)?effective(x):0),0);
  const coverage=breakdown.reduce((n,x)=>n+(Number.isFinite(x.value)?x.weight:0),0);
  const eligible=breakdown.some(x=>x.key!=="survival" && Number.isFinite(x.value));
  // Avoid giving participation the majority of the score when only survival is known.
  const capKP=pos>=4 && participation!=null && available>weights[pos].participation &&
    weights[pos].participation/available>.45;
  const kpShare=.45;
  let base=eligible?0:null;
  for(const x of breakdown){
    x.share=eligible && Number.isFinite(x.value)?effective(x)/available:0;
    if(capKP && x.share) x.share=x.key==="participation" ? kpShare:(1-kpShare)*effective(x)/(available-weights[pos].participation);
    x.points=x.share?x.value*x.share:0;
    if(eligible) base+=x.points;
  }
  const shared=lane.trading?.quiet || entry.player.positionConfidence==="low" || !eligible || (pos>=4 && !context.opening) ? 0 : Math.round(Math.min(2,(lane.shared || 0)/4)*(lane.presence?.credit??1));
  return {features,breakdown,coverage,base,shared,farm,damage,tower,participation,score:eligible?roleClamp(base+shared):null};
}

// Use the last completed minute before each kill, never the post-kill lead.
function comebackImpact(match,p,mid){
  if(!match.ga?.length || !p.hasKills || p.kl?.length!==p.k) return null;
  const sign=p.rad?1:-1;
  const leader=mid?.leader?.player;
  let kills=0,converted=0,shutdowns=0,chains=0,last=-Infinity,best=null;
  for(const [time,key] of [...p.kl].sort((a,b)=>a[0]-b[0])){
    if(time<=1200) continue;
    const minute=Math.ceil(time/60)-1,lead=match.ga[minute];
    if(!Number.isFinite(lead) || sign*lead>-deficitThreshold(minute)) continue;
    kills++;
    const swing=recoveryWindow(match,p.rad,time);
    if(!swing || !impactClean(match,p,"k","kl")) continue;
    converted++;
    if(!best || swing.held-swing.before>best.held-best.before) best=swing;
    if(leader?.heroKey && leader.rad!==p.rad && key==="npc_dota_hero_"+leader.heroKey) shutdowns++;
    if(time-last<=15) chains++;
    last=time;
  }
  return {kills,converted,shutdowns,chains,best,bonus:Math.min(12,converted+2*shutdowns+chains)};
}

function battleScore(e,entries){
  const share=key=>{
    if(!entries.every(x=>Number.isFinite(x.player[key]))) return null;
    const max=Math.max(...entries.map(x=>x.player[key]));
    const value=key==="td" ? siegeValue(e.player)?.credit??e.player.td : e.player[key];
    return max>0 ? roleClamp(100*value/max) : null;
  };
  return Math.round(roleClamp(weighted([[share("hd"),30],[share("td"),20],
    [e.window.score,25],[e.role.damage,10],[e.role.performance,15]])+(e.role.comeback?.bonus||0)));
}

// Only compare actions both sources can report. One successful rotation
// cannot cancel an entire window of sustained pressure.
function midPressure(entry,rival,early,mid,full,match){
  if(entry.player.pos!==2 || rival.player.pos!==2) return null;
  // A missing side-lane log prevents ranking, but both mids may still have
  // complete windows. Never publish a partial roster as a tempo ranking.
  const roster=frame=>frame?.ranked ?? frame?.pairs?.flatMap(pair=>[pair.ally,pair.enemy]).filter(Boolean) ?? [];
  const first=roster(early), second=roster(mid);
  const a=first.find(e=>e.player===entry.player), own=second.find(e=>e.player===entry.player);
  let b=first.find(e=>e.player===rival.player), enemy=second.find(e=>e.player===rival.player);
  // If only the opponent's kill log is missing, test each interval at
  // its independent minimum. Do not put estimates on the scoreboard.
  let upper20;
  if(full && b && enemy && (b.window.k==null || enemy.window.k==null)){
    const opening=stratzKillBounds(match,rival.player,0,10);
    const middle=stratzKillBounds(match,rival.player,10,20);
    const total=stratzKillBounds(match,rival.player,0,20);
    if(!opening || !middle || !total || !middle.min) return null;
    b={...b,window:{...b.window,k:opening.min}};
    enemy={...enemy,window:{...enemy.window,k:middle.min}};
    upper20=total.max;
  }
  if(![a,b,own,enemy].every(e=>["k","d","gpm","xpm"].every(key=>{
    const value=e?.window?.[key];
    return Number.isFinite(value) && (key==="gpm" || key==="xpm" || value>=0);
  })) || a.player.lane!==2 || b.player.lane!==2) return null;
  const gold=b.gold>0 && Number.isFinite(a.gold) && a.gold<=b.gold*.75, levels=difference(b.level,a.level)>=2;
  // Pressure on other roles is independent of whether the kill was a pickoff.
  const sideKills=actor=>new Set((actor.player.kl||[]).filter(([t,key])=>t>600 && t<=1200 &&
    second.some(e=>e.player.rad!==actor.player.rad && [1,3].includes(e.player.lane) &&
      e.player.heroKey && key==="npc_dota_hero_"+e.player.heroKey)).map(([t,key])=>t+key)).size;
  const sideTakedowns=actor=>sideKills(actor)+(actor.window.assistEvidence??[]).filter(e=>
    second.some(q=>q.player.rad!==actor.player.rad && q.player.slot===e.slot && [1,3].includes(q.player.lane))).length;
  const pressure=actor=>Math.max(actor.window.cross??0,sideTakedowns(actor),actor.window.openings??0);
  // Pressure describes where the lead spread. A rotation already counted
  // as a kill or assist must not also count as another takedown.
  const assists=[own,enemy].every(e=>Number.isFinite(e.window.a) && e.window.a>=0);
  const actions=actor=>takedowns(actor.window,assists);
  const advantage=actions(enemy)-actions(own);
  const spread=pressure(enemy)>=3;
  const collapse=!gold && !levels && actions(enemy)>=5 && enemy.window.d<=1 &&
    spread && own.window.d>=3 && advantage>=4;
  if(!(gold || levels || collapse) || actions(enemy)<3 || advantage<2 ||
     actions(enemy)<=enemy.window.d || (!spread && actions(enemy)<5 && advantage<3)) return null;
  const ratio=Math.min(1,actions(own)/actions(enemy));
  const counter=Math.round(20*ratio);
  // Check direct lane kills even when another lane leads the early scoreboard.
  const target=a.player.heroKey;
  const reliable=target && first.filter(e=>e.player.heroKey===target).length===1 &&
    b.player.hasKills!==false && b.player.kl?.length===b.player.k;
  const laneKills=reliable ? new Set(b.player.kl.filter(([t,key])=>
    t<=600 && key==="npc_dota_hero_"+target).map(([t])=>t)).size : 0;
  const direct=(gold || levels) && laneKills>=2 && laneKills<=a.window.d && laneKills<=b.window.k;
  const decisive=advantage>=4 && (spread || actions(enemy)>=5);
  const earlyLead=b.window.k>a.window.k && b.window.d===0 && a.window.d>=1 &&
    Number.isFinite(a.gold) && b.gold>=a.gold*1.5;
  const consecutive=(earlyLead || direct) && decisive;
  // Subtract the largest possible pre-20 total to avoid overstating late kills.
  const late=full ? midContinuation(entry,rival,own,upper20==null?enemy:{...enemy,k:upper20}) : null;
  const continued=late?.continued??false;
  const streak=consecutive ? (continued ? 20 : 10) : 0;
  const gap=enemy.gold>0 && Number.isFinite(own.gold) && own.gold<=enemy.gold*.5 ? 10 : 0;
  const base=(collapse?10:0)+(gold?10:0)+(levels?8:0)+(decisive?15:10)+
    (spread && !collapse?10:0);
  // Continuity belongs to the 20-point persistence component only.
  const penalty=Math.max(0,Math.min(40,base+gap)-counter);
  if(upper20!=null && !continued) return null;
  return {bounded:upper20!=null,missingOwnAssists:own.window.a==null,direct,laneKills,collapse,penalty,counter,streak,gap,continued,ratio,
    ownActions:actions(own),enemyActions:actions(enemy),spread,late,
    candidate:(penalty>=28 || (collapse && penalty>=20)) && (!full || continued)};
}

// Compare only events after 20 minutes. Missing or inconsistent totals
// cannot establish that the opposing mid kept extending the lead.
function midContinuation(entry,rival,own,enemy){
  const delta=(last,at20)=>({
    k:difference(last.k,at20.k),d:difference(last.d,at20.d),a:difference(last.a,at20.a)
  });
  const left=delta(entry,own),right=delta(rival,enemy);
  const valid=n=>Number.isFinite(n) && n>=0;
  if(![left.k,left.d,right.k,right.d].every(valid)) return null;
  const assists=valid(left.a) && valid(right.a);
  const net=(x,entry)=>{
    const late=entry.window?.assistEvidence?.filter(e=>e.time>1200)??[];
    if(assists && late.length===x.a) x.assistUnits=late.reduce((s,e)=>s+e.credit,0);
    return takedowns(x,assists)-x.d;
  };
  const lead=net(right,rival),response=net(left,entry);
  return {left,right,continued:lead>=2 && lead-response>=2};
}

// Do not infer a cause of death from the scoreboard. Require a matching
// victim key, complete kill logs and one uniquely identified hero.
function deathSource(entry,frame,minute){
  const p=entry.player, deaths=entry.window.d;
  if(!p.heroKey || !deaths || frame.ranked.filter(x=>x.player.heroKey===p.heroKey).length!==1) return null;
  const sources=[];
  for(const other of frame.ranked){
    const q=other.player;
    if(q.rad===p.rad) continue;
    if(q.hasKills===false || !Array.isArray(q.kl) || (minute===ALL && q.kl.length!==q.k)) return null;
    const times=new Set(q.kl.filter(([t,key])=>key==="npc_dota_hero_"+p.heroKey &&
      (minute===ALL || (minute===LATE ? t>2100 : minute===AFTER20 ? t>1200 : t<=minute*60 && (minute===10 || t>(minute===35?1200:600))))).map(e=>e[0]));
    if(times.size) sources.push({other,count:times.size});
  }
  if(sources.reduce((sum,x)=>sum+x.count,0)>deaths) return null;
  const [top,next]=sources.sort((a,b)=>b.count-a.count);
  if(!top || top.count===next?.count) return null;
  const killer=top.other;
  const dominant=killer.player.pos===2 && killer===frame.leader && p.pos!==2 &&
    top.count>=3 && top.count/deaths>=.6 && killer.window.score-entry.window.score>=20;
  return {hero:killer.player.hero,count:top.count,deaths,relief:dominant?Math.round(12*top.count/deaths):0};
}

// Compare the two offlaners during the first sustained post-lane farm window.
// Stop before a prolonged absence. A disconnect itself earns no liability points.
function offlanePressure(match,p,q){
  const log=match.events, start=900;
  if(p.pos!==3 || q.pos!==3 || !log?.fights?.length || !p.heroKey ||
    ![p,q].every(x=>x.hasKills && x.kl.length===x.k && [1,3].includes(x.lane))) return null;
  const end=Math.min(match.dur,1800,...log.absences.filter(a=>
    (a.slot===p.slot || a.slot===q.slot) && a.end>start).map(a=>a.start));
  if(end-start<600) return null;
  const minute=Math.floor(end/60), length=minute-15;
  const lead=match.ga.slice(15,minute+1).filter(Number.isFinite).map(v=>p.rad?v:-v);
  if(lead.length!==length+1 || lead.filter(v=>v>=2000).length<lead.length*.7) return null;
  const farm=x=>difference(x.lht[minute],x.lht[15]);
  const ownFarm=farm(p), rivalFarm=farm(q);
  if(!Number.isFinite(p.g[15]) || !Number.isFinite(q.g[15]) || p.g[15]<q.g[15]*.9 ||
     ownFarm==null || rivalFarm==null || rivalFarm<0 || ownFarm<4*length || ownFarm-rivalFarm<2*length) return null;
  const inside=([t])=>t>start && t<end;
  const own=p.kl.filter(inside), enemy=q.kl.filter(inside);
  const direct=enemy.filter(([,key])=>key==="npc_dota_hero_"+p.heroKey).length;
  const otherLaneKills=enemy.filter(([,key])=>match.players.some(v=>v.rad===p.rad &&
    [1,2,3].includes(v.lane) && v.lane!==q.lane && key==="npc_dota_hero_"+v.heroKey)).length;
  if(enemy.length<5 || enemy.length-own.length<4 || direct<1 || otherLaneKills<2) return null;
  // Require repeated weak fights, not simply a low kill count for a utility hero.
  const fights=log.fights.filter(f=>f.start>=start && f.end<end);
  let deaths=0, damage=0, rivalDamage=0, losses=0, last=-1;
  for(const fight of fights){
    if(fight.start<=last) continue;
    const a=fight.players.find(x=>x.slot===p.slot), b=fight.players.find(x=>x.slot===q.slot);
    if(!a || !b || ![a.damage,b.damage,a.deaths,b.deaths].every(Number.isFinite)) continue;
    last=fight.end;
    deaths+=a.deaths;
    damage+=a.damage;
    rivalDamage+=b.damage;
    if(a.deaths>0 && !b.deaths && b.damage>a.damage) losses++;
  }
  if(losses<2 || rivalDamage<=0 || damage>rivalDamage*.75) return null;
  const assists=p.assistLog && new Set(p.assistLog.filter(inside).map(([time,slot])=>time+":"+slot)).size;
  if(assists!=null && assists+own.length>=enemy.length) return null;
  return {start,end,minute,ownFarm,rivalFarm,kills:own.length,rivalKills:enemy.length,
    direct,otherLaneKills,losses,deaths,damage,rivalDamage,lead:Math.min(...lead)};
}

// Repeated direct losses and low impact after laning are independent of
// which opponent leads the second phase. Require complete team context.
function persistentMidDeficit(match,p,opp,teamKills,kp){
  if(!match.winnerKnown || match.rw===p.rad || match.dur<1800 ||
     p.pos!==2 || opp.pos!==2 || p.lane!==2 || opp.lane!==2 ||
     !p.heroKey || match.players.filter(x=>x.heroKey===p.heroKey).length!==1 ||
     !p.hasAssists || teamKills<15 || !(kp<=.22) || p.d<6 ||
     !opp.hasKills || opp.kl?.length!==opp.k || !(opp.hd>=12000) ||
     !Number.isFinite(p.hd) || p.hd>opp.hd*.35 || !(p.td>=0 && (siegeValue(p)?.credit??p.td)<1000) || p.td==null) return null;
  const kills=new Set(opp.kl.filter(([t,key])=>t>=0 && t<=600 && key==="npc_dota_hero_"+p.heroKey)
    .map(([t])=>t)).size;
  const late=p.kda?.[10];
  if(kills<3 || !(late?.[1]>=kills) || !Number.isFinite(late[0]) ||
     !Number.isFinite(late[2]) || p.k+p.a-late[0]-late[2]>Math.floor((match.dur/60-10)/4)) return null;
  return {kills,damageRatio:Math.round(100*p.hd/opp.hd)};
}

const LIABILITY_MIN = 60;

// A phase can explain residual responsibility, never qualify a player alone.
function phaseFloor(phases){
  let floor=0;
  for(const phase of phases){
    if(!(phase.length>=8 && phase.rating<=40 && phase.liability>=75)) continue;
    const later=phases.filter(x=>x.i>phase.i && x.length>0);
    if(!later.length) continue;
    const score=weighted(later.map(x=>[x.rating,x.length]));
    if(!Number.isFinite(score)) continue;
    const factor=score>=75 ? .4 : score>=60 ? .55 : score>=45 ? .65 : .75;
    floor=Math.max(floor,Math.round(phase.liability*factor));
  }
  return Math.min(LIABILITY_MIN-2,floor);
}

function selectResponsibility(candidates){
  candidates.sort((a,b)=>b.responsibility-a.responsibility);
  const [first,second]=candidates;
  if(!first || first.responsibility<LIABILITY_MIN) return {pressureNote:"无人符合条件"};
  if(second && first.responsibility-second.responsibility<8) return {pressureNote:"责任接近"};
  return {pressure:first};
}

// Replay position and farm evidence establishes absence. Minute series only
// qualify that observation, never infer an absence from a blank API row.
function carryFarmWindows(match,p,times){
  const opponents=match.players.filter(q=>q.rad!==p.rad && q.pos===1);
  if(opponents.length!==1 || p.positionConfidence==="low" || opponents[0].positionConfidence==="low") return [];
  const rival=opponents[0];
  if(match.provenance?.conflicts?.some(c=>(c.slot===p.slot && ["nwt","tdt","hdt"].includes(c.field)) ||
    (c.slot===rival.slot && c.field==="nwt"))) return [];
  const windows=[];
  for(const t of times){
    const start=Math.floor((t-15)/60),end=Math.ceil((t+15)/60)+2;
    if(start<20 || end*60>match.dur || start<windows.at(-1)?.end ||
       match.events?.absences?.some(a=>a.start<=end*60 && a.end>=start*60)) continue;
    const own=p.nwt?.[start],enemy=rival.nwt?.[start],lead=match.ga?.[start];
    if(![own,enemy,lead].every(Number.isFinite) || enemy<=0 || own-enemy<Math.max(1500,.1*enemy) ||
       lead*(p.rad?1:-1)<=-deficitThreshold(start)) continue;
    const delta=series=>{
      const rows=series?.slice(start,end+1);
      if(rows?.length!==end-start+1 || !rows.every((n,i)=>Number.isFinite(n) && n>=0 && (!i || n>=rows[i-1]))) return null;
      return rows.at(-1)-rows[0];
    };
    const tower=delta(p.tdt),damage=delta(p.hdt);
    if(tower==null || damage==null || tower>=500 || damage>=1000) continue;
    windows.push({t,start,end,lead:own-enemy,tower,damage});
  }
  return windows;
}


// Evidence is replay-only. Do not infer refusal or intent from missing events.
function replayConduct(match,p){
  if(match.src!=="replay" || !p.conduct) return null;
  const {farm,blocks,missed}=p.conduct;
  const valid=t=>Number.isInteger(t) && t>=0 && t<=match.dur;
  const separated=(times,gap)=>[...new Set(times.filter(valid))].sort((a,b)=>a-b)
    .reduce((out,t)=>{if(!out.length || t-out.at(-1)>=gap) out.push(t);return out;},[]);
  const signals=[];
  const add=(kind,times,cost,extra={})=>signals.push({kind,times,cost,...extra});
  const reliable=q=>q.positionConfidence!=="low";
  for(const core of match.players.filter(q=>q.rad===p.rad && q.slot!==p.slot && q.pos<=3)){
    const paired=(farm||[]).filter(([t,slot])=>slot===core.slot && valid(t));
    const verified=reliable(p) && reliable(core);
    const rows=paired.filter(([t,,g])=>t<=900 && g>0 && g<500);
    const times=separated(rows.map(r=>r[0]),5);
    if(p.pos>=4 && times.length>=8 && times.at(-1)-times[0]>=240 &&
       new Set(times.map(t=>Math.floor(t/60))).size>=4){
      const gold=rows.reduce((s,r)=>s+r[2],0);
      const other=(core.conduct?.farm||[]).filter(([t,id,g])=>id===p.slot && t<=900 && valid(t) && g>0)
        .reduce((s,r)=>s+r[2],0);
      if(gold>=350 && gold>=other*.8) add("lane",times,verified?10:0,{hero:core.hero,gold});
    }
    const camps=paired.filter(([t,,,g])=>t>=420 && t<=1800 && g>0 && g<500);
    const visits=separated(camps.map(r=>r[0]),45);
    const gold=camps.reduce((s,r)=>s+r[3],0);
    if(visits.length>=3 && gold>=150 && p.pos>core.pos)
      add("jungle",visits,verified?7:0,{hero:core.hero,gold});
  }
  const wardRows=(blocks||[]).filter(([t])=>valid(t) && t>=60 && t%60===0);
  const ticks=separated(wardRows.map(r=>r[0]),60);
  const wards=new Set(wardRows.map(r=>r[2])).size;
  if(ticks.length>=2) add("block",ticks,wards>=2 && ticks.length>=3?6:0,{wards});
  const absent=match.events?.absences||[];
  const fights=separated((missed||[]).filter(t=>t>=1185 && t+15<=match.dur &&
    !absent.some(a=>a.slot===p.slot && a.start<=t+15 && a.end>=t-15)),90);
  if(fights.length>=2){
    const windows=p.pos===1 ? carryFarmWindows(match,p,fights) : [];
    const cost=p.pos===1 ? Math.min(8,Math.max(0,windows.length-1)*3) : fights.length>=3?10:0;
    add("fight",fights,cost,{windows});
  }
  if(!signals.length) return null;
  // A single wave can be near two allies, never charge twice for the same category.
  const penalty=Math.min(20,["lane","jungle","block","fight"].reduce((s,k)=>
    s+Math.max(0,...signals.filter(x=>x.kind===k).map(x=>x.cost)),0));
  return {signals,penalty};
}

function participationContext(p,minute,duration){
  const a=p.activity, full=minute===ALL;
  const valid=a && a.lane>=180 && a.lane<=570 && a.solo>=90 && a.solo<=a.lane;
  const ratio=valid && (full || minute===10) && [1,3].includes(p.pos) ? a.solo/a.lane : 0;
  const idle=full && a?.idle>=120 && a.start>=600 && a.start+a.idle<=duration+1 ? a.idle : 0;
  const collapse=!!idle && a.peak>=5000 && a.low>=30 && a.low<=duration;
  const penalty=idle ? Math.min(25,Math.floor(idle/30)*3+(collapse?5:0)) : 0;
  return {ratio,idle,collapse,penalty};
}

// Require two distinct windows of deaths and lost tempo. A single bad
// fight or low support income cannot qualify a player on its own.
function recurringDeficit(p,lane,features,phases,frames,rival){
  const kp=features.killParticipation;
  if(p.pos===2 || p.positionConfidence==="low" || rival.positionConfidence==="low" ||
    !(features.teamKills>=10) || !Number.isFinite(kp) || kp>=(p.pos===1 ? .35 : .4)) return null;
  const support=p.pos>=4;
  if(support && (!(lane.advantage<35) || lane.advantage==null || !(lane.coreDeaths>=2) ||
    features.playUnits>0 || lane.trading?.adjustment>0 || lane.protection?.credit>0)) return null;
  const gaps=[];
  for(const {i,d,rating,weight} of phases){
    const other=roleEntry(frames[i],rival);
    const own=roleEntry(frames[i],p)?.window, opp=other?.window;
    if(!own || !opp || !(weight>=10 && d>=2 && rating<=45)) continue;
    const gap=support ? other.role?.performance-rating : opp.score-own.score;
    const active=support ? (opp.cross>=2 || (Number.isFinite(opp.a) && opp.k+opp.a>=3)) : opp.k>=2;
    if(active && gap>=20) gaps.push({i,gap,deaths:d});
  }
  if(gaps.length<2 || (support && !gaps.some(x=>x.i===0))) return null;
  const gap=gaps.reduce((n,x)=>n+x.gap,0)/gaps.length;
  const deaths=gaps.reduce((n,x)=>n+x.deaths,0);
  return {gaps,kp,deaths,impact:roleClamp(2*gap),exposure:roleClamp(15*deaths)};
}

function evaluateRoles(match,frame,minute,early,mid,previousFrames){
  const full=minute===ALL, duration=match.dur/60, period=tempoRange(match,minute).period;
  const severe=severeDeficits(frame.ranked,period);
  const sustained=full && duration>20 && mid ? sustainedPressure(frame,early,mid) : [];
  const phaseAt=(index,t)=>previousFrames?.[index] ??
    tempoFrame({m:match,rad:frame.pairs[0].ally.player.rad},t,[early]);
  const third=full && duration>20 ? phaseAt(2,35) : null;
  const fourth=full && duration>35 ? phaseAt(3,LATE) : null;
  const candidates=[],comparisons=[],events=frame.events;
  for(const pair of frame.pairs){
    for(const [entry,rival] of [[pair.ally,pair.enemy],[pair.enemy,pair.ally]]){
      const p=entry.player, w=entry.window, v=rival.window;
      const lane=minute===35 || minute===AFTER20 || minute===LATE ? {} : laneEvidence(early,p);
      if(minute===10 || full){
        lane.visits=supportRotations(early,p);
        lane.protection=laneProtection(early,p);
        lane.trading=laneTrading(early,p,lane.protection);
        lane.access=laneAccess(early,p);
      }
      const carry=full && p.pos===1 ? carryContext(match,entry,frame.ranked) : null;
      const activity=participationContext(p,minute,match.dur);
      const conduct=full?replayConduct(match,p):null;
      const disruption=Math.min(conduct?.penalty||0,25-activity.penalty);
      if(conduct) conduct.penalty=disruption;
      const range=tempoRange(match,minute);
      const plays=supportPlays(match,p,range.end*60).filter(e=>!range.start ||
        (e.type===1?e.t+10:e.value)>range.start*60);
      const context={match,lane,period,opening:minute===10,final:full,carry,plays,start:range.start*60,end:range.end*60,
        farmFactor:minute===10 ? 1-Math.max(.35*activity.ratio,p.pos<=3?lane.trading?.eased??0:0) : 1};
      const metrics=rolePerformance(entry,rival,frame,context);
      const weights=ROLE_PHASES[p.pos];
      const phases=[];
      if(full){
        for(const [i,phase] of [early,mid,third,fourth].entries()){
          if(!phase?.ranked) continue;
          const length=i<2 ? 10 : i===2 ? Math.min(duration,35)-20 : duration-35;
          const me=roleEntry(phase,p);
          if(!me || length<=0) continue;
          const rating=me.role?.performance;
          // Thin post-lane windows can lack both phase damage and healing.
          const thin=p.pos>=4 && i>0 && me.role?.features.phaseDamage==null && me.role?.features.supportCare==null;
          if(Number.isFinite(rating)) phases.push({i,length,liability:me.role.responsibility,rating,base:me.role.base,shared:me.role.shared,coverage:me.role.coverage,breakdown:me.role.breakdown,k:me.window.k,d:me.window.d,weight:weights[i]*Math.min(1,length/10)*(thin?.65:1)});
        }
      }
      const phaseScore=weighted(phases.map(x=>[x.rating,x.weight]));
      const mix=phases.reduce((sum,x)=>sum+x.weight,0)*(.006-.004*metrics.features.controlWeight);
      if(metrics.score==null && phaseScore==null) continue;
      const teamKills=metrics.features.teamKills,kp=metrics.features.killParticipation??0;
      metrics.features.plays=plays;
      const playCredit=full && p.pos===5 && p.positionConfidence!=="low" ? Math.min(3,Math.floor(metrics.features.playUnits)) : 0;
      const participationCredit=full && p.positionConfidence!=="low" && p.pos===5 && w.a>=8 && kp>=.55 && w.a>=4*Math.max(1,w.d)
        ? Math.min(2,Math.round(1+(kp-.55)*5)) : 0;
      const exchange=full && p.pos>=4 && p.positionConfidence!=="low" ? supportExchange(metrics.features) : null;
      if(exchange?.events.length) metrics.features.exchange=exchange;
      // Core players use the existing bounded teamwork adjustment; supports
      // already receive status evidence through their utility/action path.
      const statusCredit=full && p.pos<=3 && p.positionConfidence!=="low" ? Math.min(2,(metrics.features.statusUnits??0)+plays.reduce((n,e)=>n+(e.statusUnits??0),0)) : 0;
      const teamwork=Math.max(participationCredit,playCredit,statusCredit);
      const phaseWeight=metrics.score==null?1:phaseScore==null?0:mix;
      const base=metrics.score==null ? phaseScore : phaseScore==null ? metrics.score :
        metrics.score*(1-mix)+phaseScore*mix;
      const comeback=full ? comebackImpact(match,p,mid) : null;
      const siege=full?siegeValue(p):null;
      if(siege) siege.bonus=Math.min(siege.bonus,(p.pos>=4?3:10)-teamwork);
      // Count opportunities created without assuming the camp was cleared.
      const camps=full && p.pos>=4 && p.positionConfidence!=="low"
        ? match.events?.support?.find(s=>s.slot===p.slot)?.stacks : null;
      const stacks=Number.isSafeInteger(camps) && camps>0
        ? Math.min(3-teamwork-(siege?.bonus??0),1.5,.25*Math.min(camps,4)+.1*Math.max(0,camps-4)) : 0;
      const adjustments={teamwork,stacks,siege:siege?.bonus??0,inactivity:-activity.penalty,conduct:-disruption};
      let beforePenalty=base+teamwork+adjustments.siege+stacks;
      if(exchange?.credit){
        // Replace overlapping teamwork credit and respect the existing support cap.
        adjustments.exchange=Math.min(Math.max(0,3-teamwork-adjustments.siege-stacks),
          Math.max(0,exchange.credit-teamwork));
        beforePenalty+=adjustments.exchange;
      }
      const aggregate=metrics.features.aggregate;
      if(aggregate){
        const plain=rolePerformance(entry,rival,frame,{...context,skipAggregate:true});
        const weight=phaseScore==null?0:phases.reduce((sum,x)=>sum+x.weight,0)*.006;
        const floor=plain.score==null?phaseScore:plain.score*(1-weight)+(phaseScore??0)*weight;
        if(Number.isFinite(floor)){
          const limit=6+3*Math.min(6,aggregate.converted);
          const bounded=Math.max(floor,Math.min(base,floor+limit));
          aggregate.baseline=floor;
          aggregate.limit=limit;
          adjustments.controlBalance=bounded-base;
          beforePenalty+=adjustments.controlBalance;
        }
      }
      const advantage=full ? coreAdvantage(match,p,rival.player,metrics.features) : null;
      if(advantage){
        metrics.features.advantageContext=advantage;
        const {creation,conversion,closing}=advantage;
        Object.assign(adjustments,{creation,conversion,closing});
      }
      const impactDelta=advantage ? advantage.creation+advantage.conversion+advantage.closing : 0;
      const changes=events?eventAdjustments(events,p,metrics.features,adjustments):{};
      const discount=events?sharedFarmDiscount(events.opening,p,phases,phaseWeight,{...adjustments,...changes}):0;
      if(discount) changes.sharedFarm=-discount;
      if(full){
        const resource=resourceEfficiency(match,p,metrics.features,{...adjustments,...changes});
        metrics.features.resource=resource;
        if(resource?.points) changes.resource=resource.points;
      }
      Object.assign(adjustments,changes);
      const delta=Object.values(changes).reduce((n,x)=>n+x,0);
      const performance=Math.round(roleClamp(beforePenalty+impactDelta+delta-activity.penalty-disruption));
      if(metrics.features.resource){
        metrics.features.resource.baseline=Math.round(roleClamp(beforePenalty+impactDelta+
          (delta-(changes.resource??0))-activity.penalty-disruption));
      }
      const midCase=midPressure(entry,rival,early,mid,full?frame:null,match);
      const deficit=full && persistentMidDeficit(match,p,rival.player,teamKills,kp);
      const penalty=midCase?.penalty ?? 0;
      const source=deathSource(entry,frame,minute);
      // The generic early-gap signal feeds three components. Do not reuse
      // the same early windows when the dedicated mid evidence is present.
      const previous=midCase ? null : sustained.find(c=>c.entry===entry);
      const strict=midCase ? null : severe.find(c=>c.entry===entry);
      const helper=p.pos>=4, badLane=lane.advantage!=null && lane.advantage<35;
      const supportFailure=helper && badLane && lane.coreDeaths>=2 && w.d>=2*period &&
        w.a===0 && w.k===0 && !(w.cross>0) && minute!==20;
      const offlane=full ? offlanePressure(match,p,rival.player) : null;
      const relieved=(helper && metrics.shared>0) ||
        (p.pos===3 && lane.denial>=70 && !offlane);
      const wastedFarm=p.pos===1 && full && metrics.damage!=null && metrics.tower!=null &&
        metrics.damage<25 && metrics.tower<25 && entry.gold>=rival.gold && w.d>=2*period &&
        (!carry.limited || (teamKills>=5 && Number.isFinite(w.a) && kp<.35));
      const recurring=full && !offlane && !previous && !strict && !wastedFarm && !supportFailure &&
        recurringDeficit(p,lane,metrics.features,phases,[early,mid,third,fourth],rival.player);
      const recovery=full && ((!midCase && frame.leader===entry) || (third || fourth) &&
        phases.some(x=>x.i>=2 && x.rating>=75 && x.weight>=10 && x.k>=3 && x.k/(1+x.d)>=2));
      const snowball=midCase?.candidate && !recovery;
      const coreGap=full && !recovery && !relieved && !snowball && !activity.idle && disruption<10 &&
        !recurring && !offlane && !previous && !strict && !wastedFarm && !deficit &&
        sustainedCoreGap(match,p,rival.player,metrics.features,phases,[early,mid,third,fourth]);
      // Once kills/assists enter mid pressure, measure the separate XP growth
      // gap instead of charging for those takedowns again through tempo.
      const xpGap=v.xpm>0 && Number.isFinite(w.xpm) ? roleClamp(100*(1-w.xpm/v.xpm)) : 0;
      const impact=midCase ? xpGap : offlane ? roleClamp(20*(offlane.rivalKills-offlane.kills)) : roleClamp(((v.baseTempo??v.score)-(w.baseTempo??w.score))*1.6);
      // Both flags already require farm without corresponding combat impact.
      const failure=offlane || wastedFarm ? 100 : roleClamp((60-Math.round(beforePenalty+(changes.resource??0)))*2);
      const persistence=previous || recurring ? 100 : offlane ? roleClamp(35*offlane.losses) : coreGap ? Math.max(75,(midCase?.streak??0)*5) : midCase ? midCase.streak*5 :
        strict || supportFailure || wastedFarm ? 75 : 0;
      const exposure=offlane ? roleClamp(25*offlane.deaths) :
        helper ? roleClamp((50-(lane.advantage??50))*2) :
        roleClamp(20*w.d/period);
      const efficient=p.pos===1 && metrics.damage>=75 && metrics.tower>=50;
      const gankRelief=!relieved && !midCase && !offlane ? w.gankImpact?.relief??0 : 0;
      const mitigation=Math.round(20*activity.ratio)+(efficient?15:0)+(recovery?30:0)+(relieved?25:gankRelief)+(source?.relief ?? 0);
      // Keep the independently observed first two windows when late assists
      // would otherwise erase a sustained deficit in the final averages.
      const earlyGap=previous ? roleClamp(previous.severity*1.5) : 0;
      const sustainedGap=deficit ? 100-deficit.damageRatio : 0;
      // Keep the winning signal alongside its points so review never guesses from role alone.
      const signals=[
        [exposure,offlane?["fights",offlane.deaths,offlane.direct]:
          helper?["lane",lane.advantage]:["deaths",w.d/period]],
        [roleClamp(20*(metrics.features.laneLoss?.lost??0)),["untraded",metrics.features.laneLoss?.lost]],
        [recurring?.exposure??0,["repeated",recurring?.deaths]],
        [earlyGap,["early",previous?.severity]],
        [deficit?Math.min(100,25*deficit.kills):0,["direct",deficit?.kills]]
      ];
      const [exposureScore,exposureEvidence]=signals.reduce((best,item)=>item[0]>best[0]?item:best);
      const components=[.35*Math.max(failure,recurring ? 100*(1-kp) : 0,earlyGap,sustainedGap,activity.penalty*4),.25*Math.max(impact,recurring?.impact??0,earlyGap,sustainedGap),
        .20*(deficit || activity.idle?100:persistence),.20*exposureScore,penalty,-mitigation,disruption];
      if(events) components.push(-(changes.erosion??changes.caught??0)-(recovery?0:(changes.fightback??0)));
      const responsibility=Math.round(roleClamp(components.reduce((sum,n)=>sum+n,0)));
      const conflicts=match.provenance?.conflicts?.filter(c=>c.slot===p.slot).map(c=>c.field)??[];
      const limited=metrics.coverage<100 || w.partial || w.cross==null || p.positionConfidence==="low" || conflicts.length>0;
      entry.role={gankRelief,exposureEvidence,recurring,playCredit,participationCredit,limited,conflicts,adjustments,phaseWeight,blendedBase:base,phaseScore,mix,activity,conduct,siege,deficit,offlane,components,carry,comeback,performance,responsibility,penalty,midCase,source,teamwork,kp,phases,lane,...metrics};
      if((!midCase && entry===frame.leader) || relieved || recovery) continue;
      if(full) comparisons.push({entry,rival});
      if(!coreGap && !recurring && !activity.idle && disruption<10 && (helper ? !supportFailure : !(deficit || strict || previous || snowball || wastedFarm || offlane))) continue;
      const reason=recurring?"\u591a\u9636\u6bb5\u53cd\u590d\u9635\u4ea1\uff0c\u53c2\u6218\u7387\u504f\u4f4e":activity.idle?"长时间停留基地，参与受限":disruption>=10?"资源分配或关键团战参与异常":deficit?"中路多次阵亡，后续贡献偏低":offlane?"三号位发育未转化为战斗优势":helper?"同路核心受压":snowball?(midCase.collapse?"中期失控":"中单对位失控"):wastedFarm?"经济未转化为输出":previous?"前中期持续受压":"发育与参战落后";
      candidates.push({...previous,entry,rival,coreGap,reason:coreGap?"核心连续受压，输出偏低":reason,responsibility,
        provisional:!!(coreGap || recurring || conflicts.length || disruption>=10 || previous?.provisional || w.a==null || p.positionConfidence==="low" ||
          rival.player.positionConfidence==="low" || (snowball && midCase.missingOwnAssists))});
    }
  }
  for(const {entry,rival} of comparisons){
    const existing=candidates.find(c=>c.entry===entry);
    // A weaker mid case must not hide independently sufficient
    // multi-phase evidence. Select one breakdown, never add the two.
    const fallback=existing && entry.role.midCase;
    if(existing && !fallback && !entry.role.recurring && !existing.coreGap) continue;
    const extra=comparativePressure(match,frame,[early,mid,third,fourth],entry,rival);
    if(!extra || (fallback && (extra.responsibility<LIABILITY_MIN || extra.responsibility<=existing.responsibility))) continue;
    if(fallback) candidates.splice(candidates.indexOf(existing),1);
    if(existing && !fallback){
      if(!extra.provisional && extra.responsibility>=LIABILITY_MIN && entry.window.a!=null){
        existing.provisional=false;
        existing.comparison=extra.comparison;
      }
      continue;
    }
    entry.role.components=extra.components;
    entry.role.exposureEvidence=extra.exposureEvidence;
    entry.role.outputRelief=extra.comparison.outputRelief;
    entry.role.responsibility=extra.responsibility;
    candidates.push(extra);
  }
  if(full) for(const entry of frame.ranked){
    const r=entry.role;
    if(!r || r.activity.ratio>0 || r.conflicts.length || entry.player.positionConfidence==="low" ||
       frame.ranked.some(x=>x!==entry && x.player.rad===entry.player.rad && x.role?.conduct?.signals.some(s=>s.cost>0 && (s.hero===entry.player.hero || s.kind==="block")))) continue;
    const floor=phaseFloor(r.phases);
    if(floor<=r.responsibility) continue;
    r.inherited=floor-r.responsibility;
    r.components[8]=r.inherited;
    r.responsibility=floor;
    const candidate=candidates.find(c=>c.entry===entry);
    if(candidate) candidate.responsibility=floor;
  }
  Object.assign(frame,selectResponsibility(candidates));
  const qualified=frame.ranked.filter(e=>e.role && e!==frame.pressure?.entry && e.role.performance>=65);
  const strongest=pool=>{
    const [winner,next]=pool.sort((a,b)=>b.role.performance-a.role.performance);
    return next && next.role.performance===winner.role.performance ? null : winner;
  };
  frame.helper=strongest(qualified.filter(e=>e.player.pos>=4 &&
    ((e.role.shared>=2 || e.window.cross>=2) && (e.window.a>=2 || e.window.cross>=2) || e.role.participationCredit>0 || e.role.playCredit>=2 || e.role.features.playUnits>=2 || (full && e.window.a>=8 && e.role.kp>=.55 && e.window.a>=4*Math.max(1,e.window.d)))));
  if(full){
    const cores=frame.ranked.filter(e=>e.player.pos<=3 && e.role?.performance>=55 &&
      e.role.damage!=null && (e.role.tower>=50 || e.window.k>=5) &&
      e.window.k>e.window.d && e!==frame.pressure?.entry);
    for(const e of cores) e.role.battle=battleScore(e,frame.ranked);
    cores.sort((a,b)=>b.role.battle-a.role.battle);
    if(cores[0]?.role.battle>=50 && cores[0].role.battle!==cores[1]?.role.battle)
      frame.dominator=cores[0];
  }
}
