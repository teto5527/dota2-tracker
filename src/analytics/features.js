// Descriptive evidence. A fight is counted once even if its event windows overlap.
// An observed action is evidence of contribution, not proof of physical attendance.
function fightParticipation(match,p){
  const intervals=[];
  for(const f of match.events?.fights || []){
    const a=f.players.find(x=>x.slot===p.slot);
    const active=a?.damage>0 || a?.healing>0 || a?.deaths>0 || a?.abilities?.length>0;
    const known=active || [a?.damage,a?.healing,a?.deaths].every(Number.isFinite);
    const last=intervals.at(-1);
    if(last && f.start<=last.end){
      last.end=Math.max(last.end,f.end);
      last.active ||= active;
      last.known &&= known;
    }else intervals.push({end:f.end,active,known});
  }
  const observed=intervals.filter(f=>f.active || f.known);
  return observed.length ? observed.filter(f=>f.active).length/observed.length : null;
}

function matchFeatures(match,entry){
  const p=entry.player,w=entry.window;
  const team=match.players.filter(q=>q.rad===p.rad);
  const wealth=team.length===5 && team.every(q=>Number.isFinite(q.nw) && q.nw>=0) ?
    team.reduce((sum,q)=>sum+q.nw,0):null;
  const support=match.events?.support?.find(s=>s.slot===p.slot);
  return {resourceShare:wealth>0?p.nw/wealth:null,deathCost:w.goldLost??null,
    fightParticipation:fightParticipation(match,p),
    support:{stacks:support?.stacks??null,dewards:support?.obs?.kills??null,
      stuns:support?.stuns??null,healing:p.heal??null}};
}

// One exchange per 12s. Only look at deaths observable by the phase cutoff.
function controlOutcomes(match,p,plays,end){
  if(!plays?.length || !Number.isFinite(end) || match.players.length!==10 ||
    !match.players.every(q=>Array.isArray(q.dl) && q.dl.length===q.d && q.dl.every(Number.isFinite))) return null;
  const stages=new Set();
  let wins=0,even=0,count=0,multi=0,units=0,until=-Infinity;
  for(const e of [...plays].sort((a,b)=>a.t-b.t)){
    if(e.type===1 || e.t<=until || e.t+12>end) continue;
    const victim=match.players.find(q=>q.hero===e.hero && q.rad!==p.rad);
    if(!victim?.dl.includes(e.value)) continue;
    until=e.t+12;
    const linked=new Set([e.value]);
    for(const [t] of [...(p.assistLog??[]),...(p.kl??[])]){
      if(t>e.value && t<=until && match.players.some(q=>q.rad!==p.rad && q.dl.includes(t))) linked.add(t);
    }
    const losses=match.players.filter(q=>q.rad===p.rad)
      .reduce((n,q)=>n+q.dl.filter(t=>t>=e.t && t<=until).length,0);
    const net=linked.size-losses;
    if(linked.size>1) multi++;
    units+=(e.type===2?1:.75)+(linked.size>1?.75:0);
    count++;
    if(net>0){
      wins++;
      stages.add(e.t<600?0:e.t<1200?1:e.t<2100?2:3);
    }
    if(net===0) even++;
  }
  return count ? {wins,even,count,multi,units,stages:stages.size,score:100*(wins+.5*even)/(count+1)} : null;
}

// Aggregate control indicates sustained pressure, not who initiated a fight.
function sustainedControl(match,p,damageShare){
  if(p.positionConfidence==="low" || !(match.dur>0)) return null;
  const row=match.events?.support?.find(s=>s.slot===p.slot);
  if(!Number.isFinite(row?.stuns) || row.stuns<=0 ||
    match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field==="stuns")) return null;
  let fights=0,last=-Infinity;
  for(const f of match.events?.fights??[]){
    if(f.start<=last || !f.players.some(a=>a.slot===p.slot && a.abilities?.length)) continue;
    fights++;
    last=f.end;
  }
  if(fights<3) return null;
  const minutes=Math.max(20,match.dur/60);
  const healing=match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field==="heal") ? 0 : p.heal??0;
  const control=row.stuns/minutes;
  const breadth=Math.min(1,healing/(150*minutes))*Math.min(1,damageShare/.2);
  const score=roleClamp(40*control+40*breadth*Math.min(1,control/1.5))*Math.min(1,fights/6);
  return {score,fights,control};
}

function roleFeatures(entry,rival,frame,context){
  const {lane,period,final}=context;
  const w=entry.window, v=rival.window, pos=entry.player.pos;
  const expected=n=>Number.isFinite(n)?n*(context.farmFactor??1):null;
  const farm=weighted([[relativeRole(w.gpm,expected(v.gpm)),6],[relativeRole(w.xpm,expected(v.xpm)),4]]);
  const teamKills=frame.ranked.filter(e=>e.player.rad===entry.player.rad)
    .reduce((sum,e)=>sum+e.window.k,0);
  const participation=Number.isFinite(w.a) && teamKills>0 ? roleClamp(pos===4 ? 100*(w.k+w.a)/(teamKills+1) : 130*(w.k+w.a)/teamKills) : null;
  const trades=final?favorableTrades(context.match,entry.player):null;
  const survival=roleClamp(85-22*(w.d-(trades?.discount??0))/period);
  const proactive=w.cross==null?null:w.cross+(w.openings??0);
  const roam=proactive==null || (w.partial && !proactive) ? null :
    pos===4 ? 100*proactive/(proactive+.75*period) : roleClamp(50*proactive/period);
  const damage=final ? conversion(entry,frame.ranked,"hd") : null;
  const utility=final?supportImpact(context.match,entry.player):null;
  const outcomes=final && pos===4 && entry.player.positionConfidence!=="low"
    ? controlOutcomes(context.match,entry.player,context.plays,context.end) : null;
  const supportOutput=utility && (damage==null || utility.score>damage) ? utility.score : damage;
  const tower=final ? conversion(entry,frame.ranked,"td") : null;
  const rawLane=weighted([[lane.advantage,1],[lane.denial,1]]);
  const credited=lane.presence && rawLane>50 ? 50+(rawLane-50)*lane.presence.credit : rawLane;
  const laneResult=credited==null?null:roleClamp(credited+(lane.trading?.adjustment??0));
  const playUnits=(context.plays??[]).reduce((n,e)=>n+(e.type===3 ? .5:1),0);
  const controlPath=pos===4 && playUnits>0 && entry.player.positionConfidence!=="low"
    ? 100*playUnits/(playUnits+.5*period) : null;
  // Only the role path changes. Do not award the same control as damage.
  // Efficient damage can corroborate follow-up control, without unlocking
  // the path on damage or participation alone.
  const team=frame.ranked.filter(e=>e.player.rad===entry.player.rad);
  const total=pos===4 && team.length===5 && damage!=null ? team.reduce((s,e)=>s+e.player.hd,0) : 0;
  const damageShare=total>0 ? entry.player.hd/total : 0;
  const pressure=damage>=50 ? Math.min(1,Math.max(0,(damageShare-.15)/.1)):0;
  const aggregate=pos===4 && final && !outcomes ? sustainedControl(context.match,entry.player,damageShare) : null;
  const impact=outcomes ? 100*Math.min(1,outcomes.count/6)*
    (1-Math.exp(-(2+pressure)*outcomes.units/Math.max(1,period)))*Math.min(1,outcomes.score/65)*Math.min(1,outcomes.stages/3) : aggregate?.score??null;
  const paths=[laneResult,roam,controlPath,impact].filter(Number.isFinite);
  const supportPath=paths.length?Math.max(...paths):null;
  const killParticipation=Number.isFinite(w.a) && teamKills>0?Math.min(1,(w.k+w.a)/teamKills):null;
  // Count a takedown once. A confirmed rotation upgrades its value.
  const actions=.7*w.k+.35*(w.a??0)+.3*Math.min(w.k,w.gankKills??0)+.65*Math.min(w.a??0,w.gankAssists??0);
  const initiative=!Number.isFinite(w.a) ? null : roleClamp(100*actions/(actions+1.5*period));
  const fights=final?coreFightOutput(context.match,entry.player):null;
  const controlWeight=impact==null ? 0 : roleClamp((impact-75)*4)/100;
  return {outcomes,aggregate,impact,damageShare:total>0?damageShare:null,controlWeight,controlPath,playUnits,trades,fights,fightOutput:fights?.score??null,utility,supportOutput,initiative,farm,teamKills,killParticipation,participation,survival,roam,damage,tower,laneResult,supportPath,
    advantage:lane.advantage??null,denial:lane.denial??null,tempo:w.score,pressure:100-v.score};
}

// Stacks receive separate, capped credit and cannot unlock utility.
function supportImpact(match,p){
  if(!match || p.pos<4 || p.positionConfidence==="low" || !(match.dur>0)) return null;
  const s=match.events?.support?.find(row=>row.slot===p.slot);
  const scale=Math.max(1200,match.dur)/1800;
  const targets={stuns:60,healing:5000,dewards:6};
  const values={stuns:s?.stuns,healing:p.heal,dewards:s?.obs?.kills};
  const terms=Object.keys(targets).filter(k=>Number.isFinite(values[k]) && values[k]>0 &&
    !match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field===(k==="healing"?"heal":k)))
    .map(key=>({key,value:values[key],score:roleClamp(100*values[key]/(targets[key]*scale))}))
    .sort((a,b)=>b.score-a.score).slice(0,2);
  if(terms.length<2) return null;
  return {terms,score:(terms[0].score+terms[1].score)/2};
}

// Compare damage share with the last pre-fight economic share, never end-game wealth.
// Skip overlaps, recorded absences and small skirmishes. A death alone is not damage.
function coreFightOutput(match,p){
  if(!match?.events?.fights?.length || ![1,2,3].includes(p.pos) || p.positionConfidence==="low") return null;
  const team=match.players.filter(q=>q.rad===p.rad);
  if(team.length!==5 || match.provenance?.conflicts?.some(c=>c.field==="g" && team.some(q=>q.slot===c.slot))) return null;
  const samples=[];
  let last=-1;
  for(const f of [...match.events.fights].sort((a,b)=>a.start-b.start)){
    const overlap=f.start<=last;
    last=Math.max(last,f.end);
    if(overlap || f.start<1200 || f.end>match.dur || f.end<=f.start) continue;
    if(match.events.absences?.some(a=>a.start<=f.end && a.end>=f.start)) continue;
    const minute=Math.floor(f.start/60);
    const gold=team.map(q=>q.g?.[minute]);
    const rows=team.map(q=>f.players.find(x=>x.slot===q.slot));
    if(!gold.every(n=>Number.isFinite(n) && n>0) ||
       !rows.every(x=>Number.isFinite(x?.damage) && x.damage>=0)) continue;
    const active=x=>x.damage>0 || x.healing>0 || x.abilities?.length>0 || x.deaths>0;
    const i=team.findIndex(q=>q.slot===p.slot);
    if(i<0 || !active(rows[i]) || rows.filter(active).length<3 ||
       f.players.filter(x=>!team.some(q=>q.slot===x.slot) && active(x)).length<3) continue;
    const total=rows.reduce((n,x)=>n+x.damage,0);
    if(total<2000) continue;
    const economy=gold[i]/gold.reduce((a,b)=>a+b,0), damage=rows[i].damage/total;
    samples.push({start:f.start,economy,damage,score:roleClamp(50*damage/economy)});
  }
  if(samples.length<3) return null;
  return {samples,score:samples.reduce((n,x)=>n+x.score,0)/samples.length};
}

// A favorable exchange is contextual evidence, not proof that a death was necessary.
function favorableTrades(match,p){
  if(!match?.events?.fights?.length || !(p.d>0) || p.missing?.includes("d") ||
    match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field==="d")) return null;
  const fights=[...match.events.fights].sort((a,b)=>a.start-b.start);
  const exchanges=[];
  let last=-1,observed=0;
  for(const [i,f] of fights.entries()){
    const overlap=f.start<=last || fights[i+1]?.start<=f.end;
    last=Math.max(f.end,last);
    if(overlap || f.start<600 || f.end>match.dur || f.end<=f.start ||
      match.events.absences?.some(a=>a.start<=f.end && a.end>=f.start)) continue;
    const bySlot=new Map(f.players.map(x=>[x.slot,x]));
    const side=rad=>match.players.filter(q=>q.rad===rad).map(q=>bySlot.get(q.slot));
    const own=side(p.rad),enemy=side(!p.rad),me=bySlot.get(p.slot);
    if(own.length!==5 || enemy.length!==5 || !own.includes(me) ||
      ![...own,...enemy].every(x=>Number.isInteger(x?.deaths) && x.deaths>=0)) continue;
    observed+=me.deaths;
    if(me.deaths!==1 || !own.every(x=>Number.isFinite(x.damage) && x.damage>=0)) continue;
    const deaths=rows=>rows.reduce((s,x)=>s+x.deaths,0);
    const losses=deaths(own),kills=deaths(enemy);
    if(kills-losses<2 || own.filter(x=>x.damage>0 || x.healing>0).length<3) continue;
    const total=own.reduce((s,x)=>s+x.damage,0);
    if(total<2000 || !(me.damage>=.1*total || me.healing>=500)) continue;
    exchanges.push({start:f.start,kills,losses,damage:me.damage,healing:me.healing??null});
  }
  return observed>p.d || !exchanges.length ? null : {exchanges,discount:Math.min(p.d*.25,exchanges.length*.5)};
}

// Only compare observed hero exchanges on the core's side lane. A support
// soaking damage without trading back must not improve its own rating.
function laneTrading(early,p,protection){
  if(!early?.ranked || p.pos===2 || p.positionConfidence==="low") return null;
  const players=early.ranked.map(e=>e.player);
  if(players.length!==10 || !players.every(q=>Array.isArray(q.laneHits))) return null;
  const corePos=p.pos===5?1:p.pos===4?3:p.pos;
  const core=players.find(q=>q.rad===p.rad && q.pos===corePos);
  if(!core || ![1,3].includes(core.lane) || core.positionConfidence==="low") return null;
  const lane=core.lane;
  const opponent=players.find(q=>q.rad!==p.rad && q.lane===lane && q.pos===(corePos===1?3:1));
  if(!opponent || opponent.positionConfidence==="low") return null;
  const hits=players.flatMap(q=>q.laneHits).filter(h=>h[0]===lane);
  const share=(a,b)=>a/Math.max(1,a+b);
  const soak=t=>share(Math.min(t.taken,2*t.dealt),t.coreTaken);
  const sum=(rows,filter)=>rows.reduce((n,[,a,b,v])=>n+(filter(a,b)?v:0),0);
  const side=(rows,rad,c)=>{
    const supports=players.filter(q=>q.rad===rad && q.pos>=4).map(q=>q.slot);
    const dealt=sum(rows,a=>supports.includes(a)),taken=sum(rows,(a,b)=>supports.includes(b));
    const coreTaken=sum(rows,(a,b)=>b===c.slot);
    const onCore=sum(rows,(a,b)=>supports.includes(a) && b===(rad===p.rad?opponent:core).slot);
    return {dealt,taken,coreTaken,onCore};
  };
  const own=side(hits,p.rad,core),enemy=side(hits,!p.rad,opponent);
  if(own.dealt+enemy.dealt<800 || own.coreTaken+enemy.coreTaken<1000) return null;
  const windows=[];
  for(let i=0;i<5;i++){
    const rows=hits.filter(h=>h[4]===i);
    const a=side(rows,p.rad,core),b=side(rows,!p.rad,opponent);
    if(a.coreTaken<160 || b.onCore<80) continue;
    const gap=(b.dealt-a.dealt)/Math.max(300,b.dealt+a.dealt);
    const focus=(b.onCore-a.onCore)/Math.max(200,b.onCore+a.onCore);
    const pressure=Math.max(0,Math.min(1,.45*gap+.35*focus+.2*(soak(b)-soak(a))));
    if(pressure>0) windows.push({start:i*120,pressure});
  }
  const eased=windows.reduce((s,w)=>s+.04*w.pressure,0);
  const dealt=sum(hits,a=>a===p.slot),taken=sum(hits,(a,b)=>b===p.slot);
  const presence=core.activity?.withAlly?.[p.slot%128];
  const reliable=p.pos>=4 && p.lane===lane && presence>=90 && core.activity.lane>=180 &&
    presence<=core.activity.lane && presence+core.activity.solo<=core.activity.lane;
  const active=dealt>=300 && dealt>=taken*.25 && roleEntry(early,p).d<=2;
  const traded=active?Math.min(taken,2*dealt):0;
  // Compare an individual with one opposing support, not both rotating players.
  const rival=players.find(q=>q.rad!==p.rad && q.pos===(corePos===1?4:5));
  const opposing=sum(hits,a=>a===rival?.slot);
  const output=(dealt-opposing)/Math.max(1500,dealt+opposing);
  const cover=share(traded,own.coreTaken)-soak(enemy);
  const protectedCore=p.healt?.[10]>=400 || roleEntry(early,p).a>=3 ||
    supportPlays({players},p,600).some(e=>e.type===1?e.hero===core.hero:e.hero===opponent.hero);
  const quiet=(!protectedCore && windows.length>=2 && own.coreTaken>=1200 && enemy.onCore>=600 && dealt<300 && taken<300 && presence>=180);
  const rawAdjustment=reliable && rival?.lane===lane && rival.positionConfidence!=="low"
    ? Math.round(Math.max(protectedCore?0:-20,Math.min(active?15:0,15*output+8*cover-(quiet?5:0)))) : 0;
  // A single intervention cannot erase a whole lane of weak trading.
  const relief=protection?.credit ? Math.min(Math.max(0,-rawAdjustment),5,3*protection.held) : 0;
  return {own,enemy,dealt,taken,eased,windows,relief,adjustment:rawAdjustment+relief,quiet:reliable && quiet};
}

// Keep event evidence separate from participation. All counters use the
// effect time so a later kill or survival check cannot leak into minute ten.
function supportPlays(match,p,end){
  if(!Array.isArray(p.supportEvents)) return [];
  const seen=new Set(),plays=[];
  const team=slot=>match.players.find(q=>q.slot===slot);
  for(const [t,type,slot,value,ally] of p.supportEvents){
    const target=team(slot),follow=team(ally),key=type+"/"+t+"/"+slot;
    if(!target || target===p || seen.has(key) || t<0) continue;
    if(type===2 || type===3){
      if(target.rad===p.rad || follow?.rad!==p.rad || follow===p || value<=t || value>t+(type===2?8:4) || value>end) continue;
    }else if(type!==1 || target.rad!==p.rad || value<100 || t+10>end) continue;
    seen.add(key);
    plays.push({t,type,hero:target.hero,value,ally:type!==1?follow.hero:null});
  }
  return plays;
}

// Total last hits include neutrals and summons. Only reconcile a wave count
// when the direct kill log agrees with the scoreboard.
function laneAccess(early,p){
  const team=early?.ranked?.map(e=>e.player);
  if(!team || ![1,3,4,5].includes(p.pos)) return null;
  const pos=p.pos===5?1:p.pos===4?3:p.pos;
  const core=team.find(q=>q.rad===p.rad && q.pos===pos);
  if(!core || ![1,3].includes(core.lane)) return null;
  const support=team.find(q=>q.rad===p.rad && q.pos===(pos===1?5:4));
  const enemy=team.find(q=>q.rad!==p.rad && q.pos===(pos===1?3:1) && q.lane===core.lane);
  const verified=q=>Array.isArray(q?.farmLog) && q.farmLog.length===q.lht?.[10];
  if(!verified(core) || !support || !enemy) return null;
  const count=(q,start,end,kind=1)=>q.farmLog.filter(([t,k])=>k===kind && t>=start && t<end).length;
  const waves=q=>Array.isArray(q.farmLog) && q.farmLog.length<=q.lht?.[10]?Array.from({length:5},(_,i)=>count(q,i*120,i*120+120)):null;
  const responses=[];
  for(const [death,slot,start,first,control,heal] of core.laneResponses??[]){
    if(slot!==support.slot) continue;
    const trace=core.laneTrace?.filter(x=>x[0]<=death && x[0]>=death-10 && x[1]===core.lane && x[3]>0);
    if(!trace?.length) continue;
    const nearby=trace.some(x=>x[2]&(1<<(slot%128)));
    responses.push({death,nearby,delay:first===null?null:Math.max(0,first-start),control,heal});
  }
  return {core:waves(core),enemy:waves(enemy),enemyPartial:!verified(enemy),support:verified(support)?waves(support):null,neutral:count(core,0,600,2),responses};
}

// A defensive action and subsequent survival are observations, not proof
// that a teammate caused the survival. Never deduct for an unobserved spell.
function laneProtection(early,p){
  if(!early?.ranked || ![1,3,4,5].includes(p.pos)) return null;
  const side=early.ranked.map(e=>e.player).filter(q=>q.rad===p.rad);
  const pos=p.pos===5?1:p.pos===4?3:p.pos;
  const core=side.find(q=>q.pos===pos),support=side.find(q=>q.pos===(pos===1?5:4));
  if(!support || !core?.pressureLog || ![1,3].includes(core.lane)) return null;
  const verified=Array.isArray(core.farmLog) && core.farmLog.length===core.lht?.[10];
  const episodes=[];
  let next=0;
  for(const [lane,start,at,damage,death,replies] of core.pressureLog){
    if(lane!==core.lane || start<=next) continue;
    next=at+15;
    const a=replies.find(x=>x[0]===support.slot);
    const control=a?.[2]===true,heal=a?.[3]??0;
    const outcome=core.missing?.includes("d") || !Array.isArray(core.dl) || core.dl.length!==core.d ||
      Number(core.dl.some(t=>t>=start && t<=at+15))!==death ? null : death;
    const wave=outcome===0 && verified ? core.farmLog.filter(([t,k])=>k===1 &&
      t>Math.max(at,a?.[1]??at) && t+1<=at+15).length : null;
    episodes.push({start,at,damage,outcome,responded:!!a,control,heal,wave});
  }
  if(!episodes.length) return null;
  const defended=episodes.filter(e=>e.control || e.heal>=100);
  const held=defended.filter(e=>e.outcome===0);
  return {episodes,defended:defended.length,held:held.length,
    credit:held.length>0 && support.lane===core.lane && core.positionConfidence!=="low" && support.positionConfidence!=="low"};
}

// Compare only the observed time on another lane. A neutral visit, a short
// transit or a missing sample is never classified as abandoning a teammate.
function supportRotations(early,p){
  const players=early?.ranked?.map(e=>e.player);
  if(!players || ![1,3,4,5].includes(p.pos)) return null;
  const pos=p.pos===5?1:p.pos===4?3:p.pos;
  const core=players.find(q=>q.rad===p.rad && q.pos===pos);
  const support=players.find(q=>q.rad===p.rad && q.pos===(pos===1?5:4));
  if(!core || ![1,3].includes(core.lane) || !support?.laneRuns || !core.laneRuns ||
    [core,support].some(q=>q.positionConfidence==="low")) return null;
  const visits=[];
  let home=0;
  for(const [start,end,lane,events] of support.laneRuns){
    if(lane===core.lane){home+=end-start;continue;}
    if(home<30 || (!events.length && end-start<15)) continue;
    const homeAt=t=>core.laneRuns.some(([a,b,l])=>l===core.lane && a<=t && t<b);
    const wave=Array.isArray(core.farmLog) && core.farmLog.length===core.lht?.[10] ?
      core.farmLog.filter(([t,k])=>k===1 && t>=start && t<end && homeAt(t)).length:null;
    const alone=core.laneTrace?.filter(([t,l,mask,n])=>t>=start && t+5<=end &&
      l===core.lane && !mask && n>=2).length;
    const targets=events.flatMap(([t,slot,kill])=>{
      const victim=players.find(q=>q.slot===slot && q.rad!==support.rad);
      return victim?[{t,hero:victim.hero,kill}]:[];
    });
    const seconds=core.laneRuns.reduce((n,[a,b,l])=>n+(l===core.lane?Math.max(0,Math.min(b,end)-Math.max(a,start)):0),0);
    if(targets.length || end-start>=15) visits.push({start,end,lane,targets,
      wave:seconds?wave:null,solo:alone==null || !seconds?null:alone*5,seconds});
  }
  return visits.length?visits:null;
}
