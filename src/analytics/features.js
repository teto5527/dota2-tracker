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
  const members=(q,t)=>q.engagements?.find(row=>row[0]===t)?.[3];
  let separate=0,openings=0;
  const stages=new Set();
  let wins=0,even=0,count=0,multi=0,units=0,until=-Infinity;
  const keyFights=[];
  for(const e of [...plays].sort((a,b)=>a.t-b.t)){
    if(e.type===1 || e.t<=until || e.t+12>end) continue;
    const victim=match.players.find(q=>q.hero===e.hero && q.rad!==p.rad);
    if(!victim?.dl.includes(e.value)) continue;
    until=e.t+12;
    const group=members(victim,e.value);
    const opened=victim.engagements?.some(row=>row[0]===e.value && row[1]===2 && row[2]===p.slot);
    if(opened) openings++;
    // Multiple victims may die on the same tick. Match both time and identity.
    const linked=new Set([victim]);
    let losses=0;
    for(const q of match.players){
      for(const t of q.dl){
        if(t<e.t || t>until) continue;
        if(q.rad!==p.rad){
          if(t>=e.value && (p.assistLog?.some(([at,slot])=>at===t && slot===q.slot) ||
            p.kl?.some(([at,key])=>at===t && key==="npc_dota_hero_"+q.heroKey))) linked.add(q);
          continue;
        }
        const other=members(q,t);
        if(group?.includes(p.slot) && other && !group.some(slot=>other.includes(slot))) separate++;
        else losses++;
      }
    }
    const net=linked.size-losses;
    if(linked.size>1) multi++;
    // Only credit a converted fight against a reliably identified core.
    // Use the last completed minute, never the lead after the takedown.
    const lead=match.ga?.[Math.ceil(e.t/60)-1];
    const behind=Number.isFinite(lead) && (p.rad?lead:-lead)<=-deficitThreshold(Math.ceil(e.t/60)-1);
    const fight=victim.engagements?.find(row=>row[0]===e.value && row[1]===2 && row[3]?.includes(p.slot));
    const key=fight && e.t>=1200 && net>0 && victim.pos<=3 && victim.positionConfidence!=="low" &&
      (behind || linked.size>=2);
    if(key) keyFights.push({t:e.t,hero:e.hero,behind,opened:!!opened,openerKnown:Number.isInteger(fight[2])});
    // Replace the ordinary chain premium rather than stacking both.
    units+=(opened?1.25:e.type===2?1:.75)+(key?1:linked.size>1?.75:0);
    count++;
    if(net>0){
      wins++;
      stages.add(e.t<600?0:e.t<1200?1:e.t<2100?2:3);
    }
    if(net===0) even++;
  }
  return count ? {wins,even,count,multi,units,separate,openings,keyFights,stages:stages.size,score:100*(wins+.5*even)/(count+1)} : null;
}

// Aggregate control indicates sustained pressure, not who initiated a fight.
function sustainedControl(match,p,damageShare){
  if(p.positionConfidence==="low" || !(match.dur>0)) return null;
  const row=match.events?.support?.find(s=>s.slot===p.slot);
  if(!Number.isFinite(row?.stuns) || row.stuns<=0 ||
    match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field==="stuns")) return null;
  let fights=0,converted=0,last=-Infinity;
  for(const f of [...(match.events?.fights??[])].sort((a,b)=>a.start-b.start)){
    const row=f.players.find(a=>a.slot===p.slot);
    if(f.start<=last || !row?.abilities?.length || !(f.end>f.start && f.end<=match.dur)) continue;
    fights++;
    last=f.end;
    // Spells and a positive exchange corroborate activity, not initiation.
    if(f.players.length!==10 || new Set(f.players.map(a=>a.slot)).size!==10 ||
      !f.players.every(a=>Number.isInteger(a.deaths) && a.deaths>=0)) continue;
    const net=f.players.reduce((sum,a)=>sum+((a.slot<128)===p.rad?-1:1)*a.deaths,0);
    if(net>0 && (row.damage>=300 || row.healing>=300)) converted++;
  }
  if(fights<3) return null;
  const minutes=Math.max(20,match.dur/60);
  const healing=match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field==="heal") ? 0 : (p.allyHeal??p.heal??0);
  const control=row.stuns/minutes;
  const breadth=Math.min(1,healing/(150*minutes))*Math.min(1,damageShare/.2);
  const score=roleClamp(40*control+40*breadth*Math.min(1,control/1.5))*Math.min(1,fights/6);
  return {score,fights,control,converted};
}

// A takedown is worth one unit. Evidence upgrades an assist, never
// stacks with it. Missing damage is not evidence of passive play.
const ASSIST_BASE=.8;
function takedowns(w,includeAssists=true){
  return w.k+(includeAssists ? w.assistUnits??ASSIST_BASE*(w.a??0) : 0);
}

function assistEvidence(match,p,w,end){
  const limit=end*60;
  const assists=p.assistTimes??p.assistLog?.map(x=>x[0])??[];
  const log=p.assistLog??[];
  const linked=new Map();
  for(const [time,slot] of log){
    if(!linked.has(time)) linked.set(time,[]);
    linked.get(time).push(slot);
  }
  const setups=supportPlays(match,p,limit).filter(e=>e.type!==1);
  const fights=(match.events?.fights??[]).filter(f=>f.end<=limit);
  const cutoff=Math.round(limit)===Math.round(match.dur)?limit+1:limit;
  return assists.filter(t=>t<=cutoff).map(time=>{
    const slot=linked.get(time)?.shift();
    const victim=slot==null?null:match.players?.find(q=>q.slot===slot && q.rad!==p.rad);
    const gank=victim && w.ganks?.find(g=>g.time===time && g.slot===slot);
    const opening=victim?.engagements?.some(([at,type,actor])=>
      type===2 && actor===p.slot && at<=time && time-at<=12);
    const setup=victim && setups.some(e=>e.hero===victim.hero && time>=e.t && time-e.t<=10);
    if(opening || setup || (gank && !gank.estimated)) return {time,slot,credit:1};
    const fight=fights.find(f=>f.start<=time && time<=f.end);
    const members=fight?.players?.filter(q=>match.players.some(a=>a.slot===q.slot && a.rad===p.rad));
    const self=members?.find(q=>q.slot===p.slot);
    // Teamfight damage is aggregate, so only use it for positive evidence.
    if(members?.length===5 && members.every(q=>q.damage>=0 && Number.isFinite(q.damage)) &&
       self?.damage>0 && self.damage>=.3*members.reduce((s,q)=>s+q.damage,0))
      return {time,slot,credit:1};
    return {time,slot,credit:gank?.estimated ? .9:ASSIST_BASE};
  });
}

// One award per coordinated play. An objective is a team outcome, not proof
// that the player secured it. Never use events beyond the selected phase.
function gankImpact(match,p,ganks,end){
  if(!ganks?.length) return null;
  const limit=Math.min(match.dur,Math.round(end*60)),events=[];
  const ordered=[...ganks].filter(g=>g.time>0 && g.time<=limit).sort((a,b)=>a.time-b.time);
  const objectives=match.events?.objectives??[],used=new Set();
  for(let i=0;i<ordered.length;){
    const first=ordered[i].time,group=[];
    while(i<ordered.length && ordered[i].time-first<=45) group.push(ordered[i++]);
    const until=Math.min(limit,first+60);
    const targets=group.map(g=>match.players.find(q=>q.slot===g.slot && q.rad!==p.rad)).filter(Boolean);
    if(!targets.length) continue;
    const linked=objectives.filter(o=>o.time>first && o.time<=until && !used.has(o) &&
      (o.kind==="roshan" && o.rad===p.rad || o.kind==="building" && o.rad===!p.rad &&
       /^(tower[1-4]|.*_rax_)/.test(o.building) && (o.slot==null || (o.slot<128)===p.rad)));
    const objective=linked[0];
    for(const o of linked) used.add(o);
    const minute=Math.ceil(first/60)-1;
    const sign=p.rad?1:-1;
    const gold=[minute,minute+1,minute+2].map(t=>match.ga?.[t]);
    const observed=(minute+2)*60<=limit && gold.every(Number.isFinite) &&
      !match.provenance?.conflicts?.some(c=>c.field==="ga");
    // Discount a swing already visible before the play and short-lived gains.
    const fraction=((minute+1)*60-first)/60;
    const change=observed?sign*(gold[1]-gold[0]):0;
    const held=observed?sign*(gold[2]-gold[0]):0;
    const swing=observed?Math.min(change,held)*fraction+Math.min(0,held)*(1-fraction):0;
    const economy=Math.tanh(swing/Math.max(800,minute*60));
    // Estimate current threat from pre-play observations, never the final scoreboard.
    const roster=match.players.filter(q=>q.rad!==p.rad);
    const field=["nwt","g"].find(k=>roster.length===5 && roster.every(q=>sampleAt(match,q[k],minute)>0));
    const mean=field?roster.reduce((sum,q)=>sum+q[field][minute],0)/roster.length:0;
    const threat=q=>{
      const recent=q.kl?.filter(([t])=>t<first && t>=first-300).length??0;
      const farm=mean?Math.min(2,q[field][minute]/mean):1;
      const buyback=match.events?.buybacks?.find(b=>b.slot===q.slot && b.time>=first && b.time<=until);
      const downtime=buyback?Math.max(0,(buyback.time-first)/60):1;
      return (.65*farm+.35*Math.tanh(recent/2))*downtime;
    };
    const pressure=Math.tanh(targets.reduce((sum,q)=>sum+threat(q),0)/1.5);
    const fallen=match.players.filter(q=>q.dl?.some(t=>t>=first-10 && t<=Math.min(limit,first+30)));
    const deaths=fallen.filter(q=>q.rad===p.rad).length;
    const kills=Math.max(fallen.length-deaths,new Set(targets.map(q=>q.slot)).size);
    const exchange=(kills-deaths)/(kills+deaths);
    const traded=exchange<=0;
    // The same objective contributes less as the gap to the play increases.
    const conversion=objective?Math.exp(-(objective.time-first)/45):0;
    const estimated=group.every(g=>g.estimated);
    const quality=Math.max(0,pressure*(.25+.35*exchange)+.5*economy+.6*conversion);
    const involvement=Math.max(...group.map(g=>g.credit??1));
    const points=quality*(estimated ? .5 : 1)*involvement;
    const result=objective?.kind??(swing>0 && held>0?"gold":"pick");
    events.push({time:first,result,points,traded,estimated,targets:targets.map(q=>q.hero),
      at:objective?.time,held:observed?held:null,kills,deaths});
  }
  // Each play contributes once, with progressively less additional relief.
  const total=events.reduce((sum,e)=>sum+e.points,0);
  const weight=events.reduce((sum,e)=>sum+Math.min(e.targets.length,.45+e.points),0)/ganks.length;
  return {events,weight,relief:Math.round(120*(1-Math.exp(-total/3)))/10};
}

// Follow each independent mid move for up to 60s. A downstream objective
// is a team result. Minute gold swings are weaker evidence of attribution.
function midConversions(match,p,moves){
  if(!moves?.length || p.pos!==2 || p.positionConfidence==="low") return null;
  const events=[];
  for(const move of [...moves].sort((a,b)=>a.time-b.time)){
    const {time,slot,kind}=move;
    if(!(time>0 && time<=Math.min(1800,match.dur)) || time-events.at(-1)?.time<=60) continue;
    const victim=match.players.find(q=>q.slot===slot && q.rad!==p.rad);
    if(!victim || victim.hasDeaths && !victim.dl?.includes(time)) continue;
    const end=Math.min(time+60,match.dur);
    if(match.events?.absences?.some(a=>a.start<=end && a.end>=time)) continue;
    const objective=match.events?.objectives?.find(e=>e.time>time && e.time<=end &&
      ((e.kind==="roshan" && e.rad===p.rad) || (e.kind==="building" && e.rad===!p.rad &&
       /^tower[1-4]/.test(e.building) && (e.slot==null || (e.slot<128)===p.rad))));
    const minute=Math.ceil(time/60);
    const before=match.ga?.[minute-1],after=match.ga?.[minute];
    const swing=minute*60<=match.dur && Number.isFinite(before) && Number.isFinite(after)
      ? (after-before)*(p.rad?1:-1) : null;
    if(!objective && !(swing>=1000 && minute*60-time>=15)) continue;
    const core=[1,2,3].includes(victim.pos) && victim.positionConfidence!=="low";
    const units=(objective?1:.5)*(core?1:.75)*(kind==="estimated"?.75:1);
    events.push({time,hero:victim.hero,kind,core,swing,objective:objective?.kind??null,at:objective?.time??null,units});
  }
  if(!events.length) return null;
  return {events,credit:Math.min(.35,events.reduce((n,e)=>n+e.units,0)*.1)};
}

// A kill can follow several frontline actions. Count a single exchange and
// require a positive trade before it can improve participation credit.
function frontlineImpact(match,p){
  if(p.pos!==3 || p.positionConfidence==="low" || !p.frontline?.length ||
    match.players.length!==10 || !match.players.every(q=>Array.isArray(q.dl) &&
      q.dl.length===q.d && q.dl.every(Number.isFinite))) return null;
  const events=[];
  let until=-Infinity;
  for(const [time,slot,opened,taken,share,start] of [...p.frontline].sort((a,b)=>a[0]-b[0])){
    if(start<=until || start<=600 || start+12>match.dur) continue;
    const victim=match.players.find(q=>q.slot===slot && q.rad!==p.rad);
    const fight=victim?.engagements?.find(row=>row[0]===time && row[1]===2 && row[3]?.includes(p.slot));
    if(!fight || !victim.dl.includes(time) || (opened && fight[2]!==p.slot)) continue;
    const end=start+12;
    if(match.events?.absences?.some(a=>a.start<=end && a.end>=start)) continue;
    let kills=0,losses=0;
    for(const q of match.players){
      if(!fight[3].includes(q.slot)) continue;
      for(const t of q.dl){
        if(t<start || t>end) continue;
        if(q.rad===p.rad) losses++;
        else kills++;
      }
    }
    events.push({time,start,hero:victim.hero,opened,taken,share,kills,losses});
    until=end;
  }
  if(!events.length) return null;
  const wins=events.filter(e=>e.kills>e.losses).length;
  return {events,wins,credit:wins>=2 ? Math.min(.35,.1*wins)*wins/events.length : 0};
}

function supportProtection(match,p,plays,start,end,statuses=[]){
  if(![4,5].includes(p.pos) || p.positionConfidence==="low" || !p.counters?.length) return null;
  const events=[];
  for(const [t,enemy,slot,stopped] of [...p.counters].sort((a,b)=>a[0]-b[0])){
    if(t+10>end || t+10<=start || t-(events.at(-1)?.t??-Infinity)<10) continue;
    const core=match.players.find(q=>q.slot===slot && q.rad===p.rad && q!==p);
    const attacker=match.players.find(q=>q.slot===enemy && q.rad!==p.rad);
    if(!attacker || !core || ![1,2,3].includes(core.pos) || core.positionConfidence==="low" ||
      !Array.isArray(core.dl) || core.dl.length!==core.d || core.dl.some(d=>d>=t && d<=t+10)) continue;
    const killed=attacker.dl?.length===attacker.d && attacker.dl?.some(d=>d>t && d<=t+10)===true;
    if(!stopped && !killed) continue;
    const existing=plays.filter(e=>Math.abs(e.t-t)<10 &&
      (e.type===1 ? e.hero===core.hero : e.hero===attacker.hero));
    const statusUnits=statuses.filter(e=>e.family!=="offense" && e.hero===core.hero && Math.abs(e.t-t)<10).reduce((n,e)=>n+e.units,0);
    const units=Math.max(0,(killed?.75:.25)-existing.reduce((n,e)=>n+supportPlayUnits(e),0)-statusUnits);
    events.push({t,core:core.hero,attacker:attacker.hero,killed,units});
  }
  return events.length?{events,units:Math.min(2,events.reduce((n,e)=>n+e.units,0))}:null;
}

// Only a finished window can establish that a lead persisted. A missing
// minute breaks the streak. All samples used for the lead precede the kill.
function matchLeverage(match,p,w,start,end){
  if(!match?.ga?.length || !Number.isFinite(end) || end<match.dur-.001 || end<1200 ||
    !Number.isFinite(w.a) || !Number.isFinite(w.k) ||
    match.provenance?.conflicts?.some(c=>c.field==="ga")) return null;
  const sign=p.rad?1:-1;
  const lead=i=>Number.isFinite(match.ga[i])?sign*match.ga[i]:null;
  const last=Math.floor(match.dur/60);
  let first=last+1;
  const winnerSign=p.rad===match.rw?1:-1;
  if(match.winnerKnown){
    while(first>21 && winnerSign*lead(first-1)>=15000) first--;
  }
  const terminal=last-first>=2 ? (first+2)*60 : null;
  const closing=winnerSign===1?terminal:null;
  const factor=t=>{
    if(t<=1200 || t>end || !Number.isFinite(t)) return 1;
    if(terminal!=null && t>terminal) return closing!=null ? .5 : 1;
    const i=Math.ceil(t/60)-1,before=lead(i),after=lead(i+1);
    return before!=null && before<=-deficitThreshold(i,5000) && lead(i-1)!=null && lead(i-1)<=-deficitThreshold(i-1,5000) &&
      i+2<=last && lead(i+2)!=null && lead(i+2)-before>=500 &&
      after!=null && after-before>=1000 && (i+1)*60-t>=15 ? 1.2 : 1;
  };
  const within=t=>Number.isFinite(t) && (!start || t>start) && t<=end;
  const team=match.players.filter(q=>q.rad===p.rad);
  if(team.length!==5 || team.some(q=>q.hasKills===false || !Array.isArray(q.kl) || q.kl.length!==q.k)) return null;
  const times=q=>q.kl.map(x=>x[0]).filter(within);
  const kills=times(p),assists=(p.assistTimes??p.assistLog?.map(x=>x[0])??[]).filter(within);
  if(kills.length!==w.k || assists.length!==w.a) return null;
  const all=team.flatMap(times);
  // An ally securing a comeback kill cannot lower another player's credit.
  const sum=list=>list.reduce((n,t)=>n+factor(t),0);
  const own=[...kills,...assists];
  const reduced=own.filter(t=>factor(t)<1).length,recovery=own.filter(t=>factor(t)>1).length;
  if(!reduced && !recovery && !all.some(t=>factor(t)<1)) return null;
  const gankKills=sum(w.gankTimes?.kills??[]),gankAssists=sum(w.gankTimes?.assists??[]);
  const assistUnits=w.assistEvidence?.length===assists.length
    ? w.assistEvidence.reduce((s,e)=>s+factor(e.time)*e.credit,0) : ASSIST_BASE*sum(assists);
  return {closing,reduced,recovery,k:sum(kills),a:sum(assists),assistUnits,gankKills,gankAssists,
    team:all.reduce((n,t)=>n+Math.min(1,factor(t)),0)};
}

// Small team kill totals make a single assist look like sustained involvement.
// Only the participation term changes. Verified saves and setups retain their paths.
function participationValue(pos,actions,total,period){
  if(!(total>0) || !Number.isFinite(actions)) return null;
  if(pos===4) return roleClamp(100*actions/(total+1));
  const value=roleClamp(130*actions/total);
  if(pos!==5 || value<=50) return value;
  // A high percentage alone is weak evidence in a quiet window.
  const volume=Math.min(1,actions/Math.max(1,6*period));
  return 50+(value-50)*volume;
}

// Estimate the shared resource deficit without either counterpart.
// Keep individual shortfalls and never lift farm above parity.
function sharedFarmRelief(entry,rival,ranked,farm,fights){
  if(!Number.isFinite(farm) || farm>=50 || !(fights?.score>50) ||
    fights.samples.filter(s=>s.score>=50).length<2 ||
    [entry,rival].some(e=>e.player.positionConfidence==="low")) return 0;
  const others=side=>ranked.filter(e=>e.player.rad===side.player.rad && e!==side);
  const own=others(entry), enemy=others(rival);
  if(own.length!==4 || enemy.length!==4) return 0;
  const gap=key=>{
    const sum=team=>team.reduce((n,e)=>n+e.window[key],0);
    if(![...own,...enemy].every(e=>Number.isFinite(e.window[key]) && e.window[key]>0)) return 0;
    return Math.max(0,1-sum(own)/sum(enemy));
  };
  const shared=Math.min(gap("gpm"),gap("xpm"));
  const conversion=Math.min(1,(fights.score-50)/20);
  return Math.min(15,(50-farm)/2,50*shared)*conversion;
}

// Evaluate phase output against the same window's resource share, never final wealth.
function supportPhaseDamage(entry,team){
  if(team.length!==5 || !team.every(({window:w})=>Number.isFinite(w.heroDamage) &&
    w.heroDamage>=0 && Number.isFinite(w.gpm) && w.gpm>0)) return null;
  const total=team.reduce((n,e)=>n+e.window.heroDamage,0);
  const income=team.reduce((n,e)=>n+e.window.gpm,0);
  return total>0 ? roleClamp(50*entry.window.heroDamage*income/(entry.window.gpm*total)) : null;
}

function roleFeatures(entry,rival,frame,context){
  const {lane,period,final}=context;
  const w=entry.window, v=rival.window, pos=entry.player.pos;
  const expected=n=>Number.isFinite(n)?n*(context.farmFactor??1):null;
  const rawFarm=weighted([[relativeRole(w.gpm,expected(v.gpm)),6],[relativeRole(w.xpm,expected(v.xpm)),4]]);
  const teamKills=frame.ranked.filter(e=>e.player.rad===entry.player.rad)
    .reduce((sum,e)=>sum+e.window.k,0);
  const leverage=matchLeverage(context.match,entry.player,w,context.start,context.end);
  const k=leverage?.k??w.k,a=leverage?.a??w.a,totalKills=leverage?.team??teamKills;
  const rawParticipation=Number.isFinite(a) ? participationValue(pos,k+a,totalKills,period) : null;
  const frontline=final && pos===3 ? frontlineImpact(context.match,entry.player) : null;
  const participation=frontline && rawParticipation!=null
    ? rawParticipation+(100-rawParticipation)*frontline.credit : rawParticipation;
  const trades=final?favorableTrades(context.match,entry.player):null;
  const survival=roleClamp(85-22*(w.d-(trades?.discount??0))/period);
  const gankKills=leverage?.gankKills??w.gankKills??0,gankAssists=leverage?.gankAssists??w.gankAssists??0;
  const gankWeight=w.gankImpact?.weight??1;
  const proactive=w.cross==null?null:(leverage?gankKills+gankAssists:w.cross)*gankWeight+(w.openings??0);
  const roam=proactive==null || (w.partial && !proactive) ? null :
    pos===4 ? 100*proactive/(proactive+.75*period) : roleClamp(50*proactive/period);
  const damage=final ? conversion(entry,frame.ranked,"hd") : null;
  const utility=final?supportImpact(context.match,entry.player):null;
  const outcomes=final && pos>=4 && entry.player.positionConfidence!=="low"
    ? controlOutcomes(context.match,entry.player,context.plays,context.end) : null;
  const tower=final ? conversion(entry,frame.ranked,"td") : null;
  const rawLane=weighted([[lane.advantage,1],[lane.denial,1]]);
  const credited=lane.presence && rawLane>50 ? 50+(rawLane-50)*lane.presence.credit : rawLane;
  const laneTrade=context.opening && pos>=4 ? lane.trading?.score??null : null;
  const laneResult=credited==null?null:roleClamp(credited+(laneTrade==null?lane.trading?.adjustment??0:0));
  const statuses=beneficialStatusPlays(context.match,entry.player,context.start,context.end,context.plays??[]);
  const protection=final?supportProtection(context.match,entry.player,context.plays??[],0,context.end,statuses):null;
  const statusUnits=statuses.reduce((n,e)=>n+e.units,0);
  const playUnits=statusUnits+(context.plays??[]).reduce((n,e)=>n+supportPlayUnits(e),0)+(protection?.units??0);
  // Only the role path changes. Do not award the same control as damage.
  // Efficient damage can corroborate follow-up control, without unlocking
  // the path on damage or participation alone.
  const team=frame.ranked.filter(e=>e.player.rad===entry.player.rad);
  const total=pos>=4 && team.length===5 && damage!=null ? team.reduce((s,e)=>s+e.player.hd,0) : 0;
  const damageShare=total>0 ? entry.player.hd/total : 0;
  const pressure=damage>=50 ? Math.min(1,Math.max(0,(damageShare-.15)/.1)):0;
  const aggregate=pos>=4 && final && !outcomes && !context.skipAggregate ? sustainedControl(context.match,entry.player,damageShare) : null;
  const impact=outcomes ? 100*Math.min(1,outcomes.count/6)*
    (1-Math.exp(-(2+pressure)*outcomes.units/Math.max(1,period)))*Math.min(1,outcomes.score/65)*Math.min(1,outcomes.stages/3) : aggregate?.score??null;
  // A heal without subsequent combat evidence is weaker than an opening disable.
  const baseUnits=(context.plays??[]).reduce((n,e)=>n+(e.type===1 && !e.recovery && !e.rescue ? Math.max(.25,e.statusUnits??0) : supportPlayUnits(e)),0)+(protection?.units??0);
  const units=statusUnits+baseUnits;
  const actionScore=pos>=4 && units>0 && entry.player.positionConfidence!=="low"
    ? 100*units/(units+1.25*period) : null;
  // Sustained, verified setups are stronger evidence than estimated rotations.
  // A weak aggregate alone cannot dilute directly observed actions.
  const directWithStatus=weighted([[roam,1],[actionScore,1]]);
  const directBeforeStatus=statusUnits>0 ? weighted([[roam,1],[baseUnits>0 && pos>=4 && entry.player.positionConfidence!=="low" ? 100*baseUnits/(baseUnits+1.25*period):null,1]]) : null;
  const direct=directBeforeStatus==null?directWithStatus:Math.max(directBeforeStatus,directWithStatus??0);
  // On hard supports the aggregate stun count also informs utility. Only
  // extend action credit with evidence of positive teamfight conversions.
  const confirmation=pos===5 && aggregate ? Math.min(1,aggregate.converted/3) : 1;
  const evidence=impact==null ? 0 : Math.min(.95,impact/90)*confirmation;
  const supportPath=evidence>0 && (direct==null || impact>direct)
    ? weighted([[direct,1-evidence],[impact,evidence]]) : direct;
  const phaseDamage=pos>=4 && !final ? supportPhaseDamage(entry,team) : null;
  const minutes=w.healingThrough==null ? 10*period : w.healingThrough-context.start/60;
  const phaseHealing=pos>=4 && !final && minutes>0 && w.healing>0
    ? supportHealingScore(w.healing,Math.max(3,minutes)) : null;
  const episodes=context.opening && pos>=4 ? lane.protection?.episodes : null;
  // Responses and actual protection are separate evidence. A failed rescue
  // deserves less credit than a response that kept the core alive.
  const response=episodes?.length>=2 ? 100*episodes.reduce((sum,e)=>
    sum+(e.responded ? .5 : 0)+(e.outcome===0 && (e.control || e.heal>=100) ? .5 : 0),0)/episodes.length : null;
  // Small incidental heals provide little evidence of a healing role.
  const healScore=final ? utility?.terms.find(t=>t.key==="healing")?.score : phaseHealing;
  const healConfidence=Math.min(1,(healScore??0)/50);
  const supportCare=final ? utility?.score??null : weighted([[response,2],[phaseHealing,healConfidence]]);
  const careConfidence=final ? (utility?.single ? utility.confidence??healConfidence : 1) :
    response==null && phaseHealing!=null ? healConfidence : 1;
  // Healing proxy from qualifying combat sequences, not the full
  // match healing statistic. No evidence means unknown, not zero.
  const healingPlays=(context.plays??[]).filter(e=>e.type===1);
  const effectiveHealing=healingPlays.length ? {amount:healingPlays.reduce((n,e)=>n+e.value,0),
    rescues:healingPlays.filter(e=>e.rescue).length,events:healingPlays.length}:null;
  const killParticipation=Number.isFinite(w.a) && teamKills>0?Math.min(1,(w.k+w.a)/teamKills):null;
  // Count a takedown once. A confirmed rotation upgrades its value.
  const assistUnits=leverage?.assistUnits??w.assistUnits??ASSIST_BASE*(a??0);
  // Participation already counts every assist. Initiative requires evidence
  // of creating the play, so ordinary assists retain half the base credit.
  const upgraded=Math.max(0,assistUnits-ASSIST_BASE*(a??0))/(1-ASSIST_BASE);
  const initiativeAssists=.5*((a??0)+Math.min(a??0,upgraded));
  const actions=.7*(k+initiativeAssists)+.3*gankWeight*(Math.min(k,gankKills)+Math.min(assistUnits,gankAssists));
  const baseInitiative=!Number.isFinite(w.a) ? null : roleClamp(100*actions/(actions+1.5*period));
  const midConversion=final && pos===2 && baseInitiative!=null ? midConversions(context.match,entry.player,w.moves) : null;
  const initiative=midConversion ? baseInitiative+(100-baseInitiative)*midConversion.credit : baseInitiative;
  const fights=final?coreFightOutput(context.match,entry.player):null;
  const controlWeight=pos!==4 || impact==null ? 0 : roleClamp((impact-75)*4)/100;
  const farmRelief=fights ? sharedFarmRelief(entry,rival,frame.ranked,rawFarm,fights) : 0;
  const farm=rawFarm==null ? null : rawFarm+farmRelief;
  return {rawFarm,farmRelief,leverage,counterProtection:protection,frontline,rawParticipation,midConversion,baseInitiative,outcomes,aggregate,impact,damageShare:total>0?damageShare:null,controlWeight,controlPath:actionScore,phaseDamage,response,supportCare,careConfidence,effectiveHealing,playUnits,statusUnits,beneficialStatuses:statuses,trades,fights,fightOutput:fights?.score??null,utility,laneTrade,initiative,farm,teamKills,killParticipation,participation,survival,roam,damage,tower,laneResult,supportPath,
    advantage:lane.advantage??null,denial:lane.denial??null,tempo:w.score,pressure:100-v.score};
}

// 150 healing per minute earns 75. The last quarter takes another 150.
// Use the same curve for complete minutes and the match total.
function supportHealingScore(healing,minutes){
  const rate=healing/minutes;
  return roleClamp(Math.min(rate/2,50+rate/6));
}

// Approximate position medians from the frozen 500-match OpenDota sample.
// Capital is final net worth, not total farm or time spent farming.
const RESOURCE_REFERENCE=[null,
  {share:.27,kp:.55,damage:43}, {share:.23,kp:.61,damage:54},
  {share:.21,kp:.59,damage:47}, {share:.14,kp:.62,damage:53},
  {share:.14,kp:.63,damage:52}
];
function resourceEfficiency(match,p,f,prior){
  const ref=RESOURCE_REFERENCE[p.pos], support=p.pos>=4;
  const team=match.players.filter(q=>q.rad===p.rad);
  const kp=f.killParticipation, damage=f.damage;
  if(!ref || !(match.dur>=1200) || team.length!==5 || p.positionConfidence==="low" ||
     !(f.teamKills>=12) || !Number.isFinite(kp) || !Number.isFinite(damage) ||
     team.some(q=>!Number.isFinite(q.nw) || !(q.nw>0) || !Number.isFinite(q.hd) || q.hd<0 ||
       q.missing?.some(k=>["k","hd","nw"].includes(k))) ||
     match.provenance?.conflicts?.some(c=>team.some(q=>q.slot===c.slot) &&
       ["nw","hd","k","a","td","heal","stuns"].includes(c.field)) ||
     match.events?.absences?.some(a=>a.end-a.start>=120) || prior.inactivity || prior.conduct) return null;
  const share=p.nw/team.reduce((n,q)=>n+q.nw,0);
  const unit=x=>Math.max(0,Math.min(1,x));
  // When a second farmer was inferred as a support, only penalise a
  // shortfall that also holds under carry participation/output targets.
  const ambiguousFarm=support && p.positionConfidence!=="reported" &&
    p.lh>=5*match.dur/60 && team.filter(q=>q.lh>p.lh).length<2;
  const target=ambiguousFarm?RESOURCE_REFERENCE[1]:ref;
  const evidence={share,kp,damage,ref:ambiguousFarm?{...target,share:ref.share}:ref,ambiguousFarm,points:0};
  if(support && share<=ref.share && kp>ref.kp+.10 && f.playUnits>=2 && f.supportCare>=60){
    const room=3-["teamwork","stacks","siege","exchange","fightback"]
      .reduce((sum,key)=>sum+Math.max(0,prior[key]??0),0);
    evidence.points=Math.max(0,Math.min(Math.floor(room),Math.round(3*unit((kp-ref.kp-.10)/.15))));
    return evidence;
  }
  // Reward only simultaneous outliers. Damage alone overvalues low-cost poke.
  const high=Math.min(unit((kp-ref.kp-.10)/.20),unit((damage-ref.damage-10)/22));
  if(high>0 && !support && share>=ref.share*.75 && f.fightOutput>=60){
    const earned=Math.round(12*high*unit((f.fightOutput-50)/25));
    evidence.points=Math.max(0,earned-Math.max(0,prior.fightback??0)-Math.max(0,prior.conversion??0));
    return evidence;
  }
  // Require excess wealth on supports. A low-resource support is never
  // expected to compete with a carry for damage.
  const capital=unit((share-ref.share+(support?-.015:.04))/.045);
  const low=Math.min(unit((target.kp-.06-kp)/.16),unit((target.damage-8-damage)/18));
  if(!capital || !low || !Number.isFinite(p.td)) return evidence;
  const control=match.events?.support?.find(x=>x.slot===p.slot)?.stuns;
  const healing=p.allyHeal??p.heal;
  if(p.td>=2000 || (p.td>=800 && f.tower>=65) || prior.siege || prior.exchange ||
     f.frontline?.credit>0 || f.fightOutput>=55 || f.supportCare>=60 ||
     f.supportPath>=65 || f.playUnits>=2 || f.statusUnits>=2 ||
     control>=match.dur/30 || healing>=match.dur*1.5 ||
     (support && (!Number.isFinite(control) || !Number.isFinite(healing)))) return evidence;
  const cost=Math.round((ambiguousFarm?4:p.pos===3?8:16)*capital*low);
  const overlap=["lowReturn","sharedFarm","conversion","erosion","caught","closing"]
    .reduce((sum,key)=>sum+Math.max(0,-(prior[key]??0)),0);
  evidence.points=-Math.max(0,cost-overlap);
  return evidence;
}

// Stacks receive separate, capped credit and cannot unlock utility.
function supportImpact(match,p){
  if(!match || p.pos<4 || p.positionConfidence==="low" || !(match.dur>0)) return null;
  const s=match.events?.support?.find(row=>row.slot===p.slot);
  const scale=Math.max(1200,match.dur)/1800;
  const targets={stuns:60,dewards:6};
  const values={stuns:s?.stuns,healing:p.allyHeal??p.heal,dewards:s?.obs?.kills};
  const terms=Object.keys(values).filter(k=>Number.isFinite(values[k]) && values[k]>0 &&
    !match.provenance?.conflicts?.some(c=>c.slot===p.slot && c.field===(k==="healing"?"heal":k)))
    .map(key=>({key,value:values[key],score:key==="healing" ? supportHealingScore(values[key],30*scale) : roleClamp(100*values[key]/(targets[key]*scale))}))
    .sort((a,b)=>b.score-a.score).slice(0,2);
  if(terms.length===1 && terms[0].key==="healing") return {terms,score:terms[0].score,single:true};
  // A verified zero allied-heal total must not erase a measured stun/deward
  // signal and suddenly increase KP weight. Keep the remaining observation at
  // reduced confidence, without treating self healing as utility.
  if(terms.length===1 && p.allyHeal===0) return {terms,score:terms[0].score,single:true,confidence:.75};
  if(terms.length<2) return null;
  // Healers already have a standalone rating. Additional observed utility
  // must not lower it. Other specialists retain credit for their primary skill.
  const healing=terms.find(t=>t.key==="healing")?.score??0;
  return {terms,score:Math.max(healing,.75*terms[0].score+.25*terms[1].score)};
}

// Compare damage share with the last pre-fight economic share, never end-game wealth.
// Skip overlaps, recorded absences and small skirmishes. A death alone is not damage.
function coreFightOutput(match,p){
  if(!match?.events?.fights?.length || ![1,2,3].includes(p.pos) || p.positionConfidence==="low") return null;
  const team=match.players.filter(q=>q.rad===p.rad);
  if(team.length!==5) return null;
  const clean=field=>!match.provenance?.conflicts?.some(c=>c.field===field && team.some(q=>q.slot===c.slot));
  const resources=(field,minute)=>{
    if(!clean(field)) return null;
    const values=team.map(q=>q[field]?.[minute]);
    return values.every(n=>Number.isFinite(n) && n>0)?values:null;
  };
  const samples=[];
  let last=-1;
  for(const f of [...match.events.fights].sort((a,b)=>a.start-b.start)){
    const overlap=f.start<=last;
    last=Math.max(last,f.end);
    if(overlap || f.start<1200 || f.end>match.dur || f.end<=f.start) continue;
    if(match.events.absences?.some(a=>a.start<=f.end && a.end>=f.start)) continue;
    const minute=Math.floor(f.start/60);
    // Use one basis for all five players. Never mix net worth and income.
    const wealth=resources("nwt",minute);
    const gold=wealth??resources("g",minute);
    const rows=team.map(q=>f.players.find(x=>x.slot===q.slot));
    if(!gold ||
       !rows.every(x=>Number.isFinite(x?.damage) && x.damage>=0)) continue;
    const active=x=>x.damage>0 || x.healing>0 || x.abilities?.length>0 || x.deaths>0;
    const i=team.findIndex(q=>q.slot===p.slot);
    if(i<0 || !active(rows[i]) || rows.filter(active).length<3 ||
       f.players.filter(x=>!team.some(q=>q.slot===x.slot) && active(x)).length<3) continue;
    const total=rows.reduce((n,x)=>n+x.damage,0);
    if(total<2000) continue;
    const economy=gold[i]/gold.reduce((a,b)=>a+b,0), damage=rows[i].damage/total;
    // Count distinct core deaths symmetrically. Losing a fight cannot
    // hide a poor conversion, and winning alone never awards points.
    const losses=rad=>{
      const cores=match.players.filter(q=>q.rad===rad && [1,2,3].includes(q.pos));
      const deaths=cores.map(q=>f.players.find(x=>x.slot===q.slot)?.deaths);
      if(new Set(cores.map(q=>q.pos)).size!==3 || cores.length!==3 ||
        cores.some(q=>q.positionConfidence==="low") || !deaths.every(n=>Number.isInteger(n) && n>=0)) return null;
      return deaths.filter(n=>n>0).length;
    };
    const own=losses(p.rad),enemy=losses(!p.rad);
    const key=own!=null && enemy!=null && Math.abs(own-enemy)>=2;
    samples.push({start:f.start,economy,damage,basis:wealth?"nwt":"g",key,
      weight:key?1.5:1,score:roleClamp(50*damage/economy)});
  }
  if(samples.length<3) return null;
  return {samples,score:weighted(samples.map(x=>[x.score,x.weight]))};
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
  // Deaths already reduce survival. Credited tanking still requires return damage.
  const contested=dealt>=300 && dealt>=taken*.25 ? Math.min(taken,2*dealt) : 0;
  const tradeCover=share(contested,own.coreTaken)-soak(enemy);
  const score=reliable && rival?.lane===lane && rival.positionConfidence!=="low"
    ? roleClamp(50+45*output+20*tradeCover-(quiet?10:0)+relief) : null;
  return {own,enemy,dealt,taken,eased,windows,relief,score,adjustment:rawAdjustment+relief,quiet:reliable && quiet};
}

// Keep event evidence separate from participation. All counters use the
// effect time so a later kill or survival check cannot leak into minute ten.
// Only the best verified outcome in each 12 second exchange upgrades
// ordinary support credit. Unknown openers cannot receive initiation credit.
function supportExchange(features){
  const actions=[];
  for(const f of features.outcomes?.keyFights??[]){
    if(f.openerKnown) actions.push({t:f.t,kind:f.opened?"opening":"follow",points:f.opened?2:1});
  }
  for(const e of features.plays??[]){
    if(e.type===1 && e.recovery) actions.push({t:e.t,kind:"rescue",points:1.5});
  }
  for(const e of features.counterProtection?.events??[]){
    actions.push({t:e.t,kind:"counter",points:e.killed?1.5:.5});
  }
  const best=[];
  let until=-Infinity;
  for(const a of actions.sort((x,y)=>x.t-y.t)){
    if(a.t>until){
      best.push(a);
      until=a.t+12;
    }else if(a.points>best.at(-1).points) best[best.length-1]=a;
  }
  return {events:best,credit:Math.min(3,best.reduce((n,a)=>n+a.points,0))};
}

function supportPlayUnits(e){
  return e.type===3 ? .5 : e.rescue ? 1.5 : e.recovery ? 1.5 : 1;
}

// A post-heal takedown is evidence of continued participation, not proof
// that the heal prevented a death. Require both sides of the same event.
function recoveryTarget(match,target,t){
  if(!(target.pos>=1 && target.pos<=3) || target.positionConfidence==="low" ||
    !Array.isArray(target.dl) || target.dl.length!==target.d ||
    target.dl.some(time=>time>=t && time<=t+10)) return null;
  for(const victim of match.players){
    if(victim.rad===target.rad) continue;
    for(const time of victim.dl??[]){
      if(!(time>t && time<=t+10)) continue;
      if(target.assistLog?.some(([at,slot])=>at===time && slot===victim.slot) ||
         target.kl?.some(([at,key])=>at===time && key==="npc_dota_hero_"+victim.heroKey))
        return victim.hero;
    }
  }
  return null;
}

function statusMatchesHeal(e,t,slot){
  if(!validBeneficialEvent(e) || e[2]!==slot) return false;
  const family=beneficialDefinition(e[3])[0];
  return family==="death_prevention" ? e[0]<=t && t-e[0]<=5 && e[5]<=t :
    family!=="offense" && Math.abs(t-e[5])<=5;
}

// Existing healing/control paths retain their shape. Status-only evidence
// is separate so it cannot be mistaken for an enemy disable elsewhere.
function beneficialStatusPlays(match,p,start,end,plays=[]){
  const seen=new Set(),out=[];
  for(const e of p.beneficialEvents??[]){
    if(!validBeneficialEvent(e)) continue;
    const [t,verified,slot,key,evidence,outcome]=e;
    const target=match.players.find(q=>q.slot===slot);
    if(!target || target===p || target.rad!==p.rad || verified>end || (start && verified<=start)) continue;
    const family=beneficialDefinition(key)[0],id=slot+"/"+t+"/"+family;
    if(seen.has(id)) continue;
    seen.add(id);
    // A recovery or rescue already credited in the healing path is not
    // a second utility play for the same beneficiary and outcome.
    if((p.supportEvents??[]).some(h=>h[1]===1 && h[3]>=100 && statusMatchesHeal(e,h[0],h[2]))) continue;
    out.push({t,end:verified,hero:target.hero,key,family,evidence,units:BENEFICIAL_UNITS[family]});
  }
  return out;
}

function supportPlays(match,p,end){
  if(!Array.isArray(p.supportEvents)) return [];
  const seen=new Set(),plays=[];
  const team=slot=>match.players.find(q=>q.slot===slot);
  for(const [t,type,slot,value,ally,grave] of p.supportEvents){
    const target=team(slot),follow=team(ally),key=type+"/"+t+"/"+slot;
    if(!target || target===p || seen.has(key) || t<0) continue;
    if(type===2 || type===3){
      if(target.rad===p.rad || follow?.rad!==p.rad || follow===p || value<=t || value>t+(type===2?8:4) || value>end) continue;
    }else if(type!==1 || target.rad!==p.rad || value<100 || t+10>end) continue;
    seen.add(key);
    const recovery=type===1 ? recoveryTarget(match,target,t) : null;
    const status=type===1 ? (p.beneficialEvents??[]).find(e=>statusMatchesHeal(e,t,slot) && e[1]<=end):null;
    const family=status?beneficialDefinition(status[3])[0]:null;
    // Legacy caches encoded critical-HP rescue as a sixth heal field.
    const rescue=type===1 && (family==="death_prevention" || (Number.isFinite(grave) && grave<=t && t-grave<=5));
    plays.push({t,type,hero:target.hero,value,ally:type!==1?follow.hero:null,...(recovery?{recovery}:{}),...(rescue?{rescue:"death_prevention",cast:status?.[0]??grave}:{}),...(status?{statusKey:status[3],statusUnits:BENEFICIAL_UNITS[family]}:{})});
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

// Full game only. No outcome flag, hero identity or future phase is used
// to revise earlier scores. Each term needs a separate observation window.
function coreAdvantage(match,p,q,features){
  if(![1,2,3].includes(p.pos) || q.pos!==p.pos || q.rad===p.rad ||
    [p,q].some(x=>x.positionConfidence==="low") || !(match.dur>=1200) ||
    !match.ga || match.provenance?.conflicts?.some(c=>c.field==="ga" ||
      ([p.slot,q.slot].includes(c.slot) && ["g","kl","dl"].includes(c.field)))) return null;
  const sign=p.rad?1:-1;
  const at=i=>Number.isFinite(match.ga[i])?sign*match.ga[i]:null;
  const gap=i=>[p,q].every(x=>x.g?.[i]>0 && Number.isFinite(x.g[i]))?p.g[i]-q.g[i]:null;
  const ten=gap(10),twenty=gap(20),lead=at(10);
  const kills=x=>x.hasKills!==false && Array.isArray(x.kl) && x.kl.length===x.k &&
    x.kl.every(([t,key])=>Number.isFinite(t) && t<=match.dur && typeof key==="string");
  const target=x=>"npc_dota_hero_"+x.heroKey;
  const result={ten,twenty,lead,creation:0,conversion:0,closing:0};
  // A substantial early differential must persist and be backed by
  // direct pressure on the counterpart and action against another hero.
  if(ten>0 && twenty>0 && lead>0 && at(20)>0 && kills(p) && q.heroKey){
    const early=p.kl.filter(([t])=>t>=0 && t<=1200);
    const direct=early.filter(([,key])=>key===target(q)).length;
    // Require a direct takedown before a comfortable lead, followed by
    // a sustained swing. Use the last completed minute before the event.
    const catalyst=early.find(([t,key])=>{
      if(t<=0 || t>600 || key!==target(q)) return false;
      const i=Math.ceil(t/60)-1, before=at(i), next=at(i+1), held=at(i+2);
      return before!=null && next!=null && held!=null && before<=1000 &&
        next-before>=300 && held-before>=300;
    });
    if(catalyst && direct>=2 && early.some(([t,key])=>t>600 && key!==target(q))){
      result.catalyst=catalyst[0];
      const share=Math.min(1,ten/Math.max(1500,lead*.5),twenty/3000);
      const reversed=match.dur>=2100 && gap(35)!=null && gap(35)<0 && at(35)<0;
      result.creation=Math.round(7*share*Math.min(1,early.length/5)*(reversed ? .5 : 1));
    }
  }
  // Only discount a farm premium when the rest of the team led first
  // and repeated fights AND objective output show poor conversion.
  const peers=match.players?.filter(x=>x!==p && x!==q);
  if(p.pos===1 && peers?.length===8 && peers.every(x=>Number.isFinite(x.g?.[10]) && x.g[10]>0)){
    result.peerLead=peers.reduce((sum,x)=>sum+(x.rad===p.rad?1:-1)*x.g[10],0);
  }
  if(p.pos===1 && lead>0 && result.peerLead>=2000 && ten!=null && twenty!=null && twenty>ten &&
    features.rawFarm>50 && Number.isFinite(features.fights?.score) && features.fights.score<50 &&
    features.fights.samples.filter(s=>s.score<50).length>=2 &&
    Number.isFinite(features.tower) && features.tower<50){
    result.conversion=-Math.round(Math.min(5,(features.rawFarm-50)*.1,
      (50-features.fights.score)*.25,(50-features.tower)*.25));
  }
  if(p.pos!==1 || match.dur<2100) return result;
  // One exchange per pair. Repeated late deaths alone are insufficient.
  const end=Math.floor(match.dur/60);
  for(const [actor,victim,direction] of [[p,q,1],[q,p,-1]]){
    if(!kills(actor) || !victim.heroKey || ![actor,victim].every(x=>
      Array.isArray(x.dl) && x.dl.length===x.d && x.dl.every(t=>Number.isFinite(t) && t<=match.dur))) continue;
    const late=victim.dl.filter(t=>t>=match.dur-360);
    if(new Set(late).size<2 || actor.dl.some(t=>t>=match.dur-180)) continue;
    const hit=actor.kl.find(([t,key])=>t>=match.dur-180 && t<=end*60-30 &&
      key===target(victim) && late.some(d=>Math.abs(t-d)<=1));
    if(!hit) continue;
    const before=at(Math.ceil(hit[0]/60)-1),after=at(end);
    const recent=Array.from({length:6},(_,i)=>at(end-5+i));
    if(recent.some(n=>n==null) || recent.every(n=>direction*n>=15000)) continue;
    if(before==null || after==null || direction*(after-before)<2000) continue;
    result.closing=direction*3;
    result.time=hit[0];
    break;
  }
  return result;
}
