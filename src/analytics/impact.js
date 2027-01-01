// Shared match observations. Scores never depend on the selected account.
function impactClean(m,p,...fields){
  return !m.provenance?.conflicts?.some(c=>(!p || c.slot===p.slot) && fields.includes(c.field));
}
function completeRoster(m){
  return Number.isFinite(m.dur) && m.players?.length===10 && new Set(m.players.map(p=>p.slot)).size===10 &&
    [true,false].every(rad=>m.players.filter(p=>p.rad===rad).length===5);
}
function openingImpact(m){
  if(!completeRoster(m)||!Array.isArray(m.ga)||!impactClean(m,null,"ga")) return null;
  const minute=[10,15,20].find(t=>t*60<=m.dur && Number.isFinite(m.ga[t]) && Math.abs(m.ga[t])>=2000 &&
    [t-1,t-2].every(i=>Number.isFinite(m.ga[i]) && Math.sign(m.ga[t])*m.ga[i]>=1000));
  if(!minute) return null;
  const rad=m.ga[minute]>0,team=m.players.filter(p=>p.rad===rad),later=minute+10;
  function count(p,t,kill){
    const total=kill?p.k:p.a,times=kill?p.kl?.map(x=>x[0]):p.assistTimes??p.assistLog?.map(x=>x[0]);
    if(!impactClean(m,p,...(kill?["k","kl","kda"]:["a","assistTimes","assistLog","kda"]))) return null;
    const direct=p.kda?.[t]?.[kill?0:2];
    if(Number.isInteger(direct)&&direct>=0) return direct;
    if((kill&&!p.hasKills)||!Array.isArray(times)||times.length!==total||
      !times.every(x=>Number.isFinite(x)&&x<=m.dur)) return null;
    return times.filter(x=>x<=t*60).length;
  }
  const records=team.map(p=>{
    const rivals=m.players.filter(q=>q.rad!==rad&&q.pos===p.pos),q=rivals[0];
    const gap=t=>rivals.length===1 && team.filter(x=>x.pos===p.pos).length===1 && t*60<=m.dur &&
      [p,q].every(x=>x.positionConfidence!=="low"&&impactClean(m,x,"g")&&Number.isFinite(x.g?.[t])&&x.g[t]>0)
      ?p.g[t]-q.g[t]:null;
    const k=count(p,minute,true),a=count(p,minute,false);
    const diff=(x,y)=>x!=null&&y!=null&&y>=x?y-x:null;
    return {slot:p.slot,pos:p.pos,k,a,dk:diff(k,count(p,later,true)),da:diff(a,count(p,later,false)),gap:gap(minute),next:gap(later)};
  });
  const sum=key=>records.every(x=>x[key]!=null)?records.reduce((n,x)=>n+x[key],0):null;
  const kills=sum("k"),laterKills=sum("dk");
  const drivers=records.filter(r=>r.gap>=800&&r.k!=null&&r.k+(r.a??0)>=Math.max(2,kills*.3))
    .sort((a,b)=>b.gap-a.gap||a.slot-b.slot);
  const partners=records.filter(r=>!drivers.includes(r)&&kills>=5&&r.a>=3&&r.k!=null&&r.k+r.a>=kills*.6)
    .sort((a,b)=>b.k+b.a-a.k-a.a||a.slot-b.slot);
  const growth=records.filter(r=>r.pos<=3&&r.gap!=null&&r.next>=1500&&r.gap<800&&r.next-r.gap>=1000&&
    kills>=5&&r.a!=null&&r.k+r.a<=kills*.25&&records.every(x=>x.gap!=null)&&
    records.reduce((n,x)=>n+(x===r?0:x.gap),0)>=1500&&
    Array.from({length:10},(_,i)=>m.ga[minute+1+i]).every(g=>Number.isFinite(g)&&(rad?g:-g)>0))
    .sort((a,b)=>b.next-b.gap-(a.next-a.gap)||a.slot-b.slot);
  return {rad,minute,later,lead:Math.abs(m.ga[minute]),kills,laterKills,drivers,partners,growth};
}

function linkedAction(m,p,time,victim){
  const same=t=>Number.isFinite(t)&&Math.abs(t-time)<=1;
  const kill=p.hasKills && impactClean(m,p,"k","kl") && victim.heroKey &&
    p.kl?.some(([t,key])=>same(t)&&key==="npc_dota_hero_"+victim.heroKey);
  const assist=!kill && impactClean(m,p,"a","assistLog") &&
    p.assistLog?.some(([t,slot])=>same(t)&&slot===victim.slot);
  return {kill:!!kill,assist:!!assist};
}

// Anchor on the last complete minute before the play, then check the gain
// two samples later and its retention one minute after that.
function recoveryWindow(m,rad,time){
  const start=Math.ceil(time/60)-1,end=start+2;
  if(!Number.isFinite(time)||start<1||!((end+1)*60<=m.dur)||!impactClean(m,null,"ga")) return null;
  const samples=[start-1,start,start+1,end,end+1].map(t=>m.ga?.[t]);
  if(!samples.every(Number.isFinite)) return null;
  const [prior,before,,after,held]=samples.map(g=>rad?g:-g);
  const gain=after-before;
  if(prior>-.8*deficitThreshold(start-1)||before>-deficitThreshold(start)||gain<2000||held-before<.6*gain) return null;
  return {start,end,before,after,held};
}
function recoveryImpact(m){
  if(!completeRoster(m)||!Array.isArray(m.ga)||!impactClean(m,null,"ga")) return [];
  const results=[];
  for(const rad of [true,false]){
    const team=m.players.filter(p=>p.rad===rad),events=[];
    for(const p of team){
      if(!p.hasKills||!impactClean(m,p,"k","kl")) continue;
      for(const [time,key] of p.kl??[]){
        if(!Number.isFinite(time)||time<=0||time>m.dur) continue;
        const victims=m.players.filter(q=>q.rad!==rad&&q.heroKey&&key==="npc_dota_hero_"+q.heroKey);
        if(victims.length===1&&!events.some(e=>e.time===time&&e.victim===victims[0]))
          events.push({time,victim:victims[0],killer:p.slot});
      }
    }
    events.sort((a,b)=>a.time-b.time);
    const plays=new Map(team.map(p=>[p,impactClean(m,p,"supportEvents")?supportPlays(m,p,m.dur):[]]));
    let best=null;
    for(let i=0;i<events.length;){
      const first=events[i].time,group=[];
      while(i<events.length&&events[i].time-first<=45) group.push(events[i++]);
      if(new Set(group.map(e=>e.victim)).size<2) continue;
      const swing=recoveryWindow(m,rad,first);
      if(!swing) continue;
      const {start,end,before,after,held}=swing;
      if(best&&(before>best.before||(before===best.before&&after<=best.after))) continue;
      const actors=[];
      for(const p of team){
        let kills=0,assists=0,setup=0,follow=0,linked=0;
        for(const e of group){
          const kill=e.killer===p.slot,assist=!kill&&linkedAction(m,p,e.time,e.victim).assist;
          const control=plays.get(p).find(x=>x.type!==1&&x.hero===e.victim.hero&&x.value===e.time);
          if(kill) kills++;
          if(assist) assists++;
          if(control?.type===2) setup++;
          if(control?.type===3) follow++;
          if(kill||assist||control) linked++;
        }
        if(linked>=2||setup||follow) actors.push({slot:p.slot,kills,assists,setup,follow,linked});
      }
      actors.sort((a,b)=>b.linked-a.linked||b.setup-a.setup||b.kills-a.kills||a.slot-b.slot);
      if(actors.length) best={rad,start,end,first,last:group.at(-1).time,before,after,held,actors};
    }
    if(best) results.push(best);
  }
  return results.sort((a,b)=>a.start-b.start);
}

function completeDeaths(p){
  return p.hasDeaths&&Array.isArray(p.dl)&&p.dl.length===p.d&&p.dl.every(Number.isFinite);
}
function leadLossImpact(m){
  if(!completeRoster(m)||!Array.isArray(m.ga)||!impactClean(m,null,"ga")) return [];
  const results=[],last=Math.min(Math.floor(m.dur/60),m.ga.length-1)-1;
  for(const rad of [true,false]){
    const team=m.players.filter(p=>p.rad===rad),lead=t=>rad?m.ga[t]:-m.ga[t];
    let best=null;
    for(let start=10;start+6<=last;start++){
      const end=Math.min(start+10,last);
      if(!Array.from({length:end-start+3},(_,i)=>m.ga[start-1+i]).every(Number.isFinite)) continue;
      const before=lead(start),after=lead(end),drop=before-after;
      if(before<3000||lead(start-1)<2000||lead(start-1)>before||lead(start+1)>=before||
        drop<Math.max(3000,before*.5)||before-lead(end+1)<drop*.6||
        m.ga.slice(start+1,end).some(v=>(rad?v:-v)>before)) continue;
      const actors=[];
      for(const p of team){
        const rivals=m.players.filter(q=>q.rad!==rad&&q.pos===p.pos),q=rivals[0];
        if(![1,2,3,4,5].includes(p.pos)||rivals.length!==1||team.filter(x=>x.pos===p.pos).length!==1||
          [p,q].some(x=>x.positionConfidence==="low"||!impactClean(m,x,"g")||
            ![start,end].every(t=>Number.isFinite(x.g?.[t])&&x.g[t]>0))||
          !completeDeaths(p)||!impactClean(m,p,"dl","d","hasDeaths")) continue;
        const gap=p.g[start]-q.g[start],next=p.g[end]-q.g[end];
        if(gap<1500||gap-next<Math.max(1500,gap*.5)) continue;
        const deaths=p.dl.filter(t=>{
          const i=Math.ceil(t/60)-1;
          return t>start*60&&t<=end*60&&lead(i)>0&&lead(i)-lead(i+1)>=500;
        }).sort((a,b)=>a-b);
        if(deaths.length>=2&&deaths.at(-1)-deaths[0]>60) actors.push({slot:p.slot,gap,next,deaths});
      }
      if(actors.length&&(!best||drop>best.drop)) best={rad,start,end,before,after,drop,actors};
    }
    if(best) results.push(best);
  }
  return results;
}

function firstDeathControl(m,first){
  const victim=m.players.find(p=>p.slot===first.slot);
  const fights=victim?.engagements?.filter(e=>e[0]===first.time);
  if(fights?.length!==1||fights[0][1]!==2) return null;
  const actor=m.players.find(p=>p.slot===fights[0][2]&&p.rad!==victim.rad);
  if(!actor||!fights[0][3]?.includes(actor.slot)||!impactClean(m,victim,"engagements")||
    !impactClean(m,actor,"frontline")) return null;
  const hit=actor.frontline?.find(e=>e[0]===first.time&&e[1]===victim.slot&&e[2]===true&&
    Number.isFinite(e[5])&&e[5]<first.time&&first.time-e[5]<=10);
  return hit?{slot:actor.slot,target:victim.slot,time:hit[5]}:null;
}

function criticalFight(m){
  if(!completeRoster(m)||!impactClean(m,null,"dl","d","hasDeaths")||
    !m.players.every(p=>completeDeaths(p)&&p.dl.every(t=>t<=m.dur))) return null;
  const deaths=m.players.flatMap(p=>p.dl.map(time=>({time,slot:p.slot,rad:p.rad})))
    .sort((a,b)=>a.time-b.time||a.slot-b.slot);
  let best=null;
  for(const [i,first] of deaths.entries()){
    const {time,rad}=first;
    if(time<900||(i&&time-deaths[i-1].time<30)) continue;
    const group=deaths.slice(i).filter(d=>d.time<=time+45);
    const fallen=group.filter(d=>d.rad===rad),count=new Set(fallen.map(d=>d.slot)).size;
    const trades=group.length-fallen.length;
    if(count-trades<2) continue;
    const buildings=(m.events?.buildings??[]).filter(b=>b.rad===rad&&b.time>fallen.at(-1).time)
      .sort((a,b)=>a.time-b.time);
    const fort=buildings.find(b=>b.kind==="fort"&&Math.abs(b.time-m.dur)<=10&&b.time-time<=90);
    const towers=buildings.filter(b=>b.kind==="tower4"&&b.time<fort?.time);
    const finish=fort&&towers.length===2&&m.winnerKnown!==false&&m.rw===!rad&&impactClean(m,null,"buildings","rw");
    const start=Math.ceil(time/60)-1,end=Math.ceil(fallen.at(-1).time/60)+1;
    let before,after;
    if(!finish){
      if(count<3||(end+1)*60>m.dur||!impactClean(m,null,"ga")) continue;
      const samples=Array.from({length:end-start+2},(_,j)=>m.ga?.[start+j]);
      if(!samples.every(Number.isFinite)) continue;
      const gold=samples.map(v=>rad?v:-v);
      before=gold[0];after=gold.at(-2);
      if(before<1000||after>-1000||before-after<3000||gold.at(-1)>-500||
        (best&&best.before-best.after>=before-after)) continue;
    }
    const until=finish?fort.time:end*60;
    const buybacks=impactClean(m,null,"buybacks")?(m.events?.buybacks??[])
      .filter(b=>b.time<=until&&fallen.some(d=>d.slot===b.slot&&d.time<=b.time)):[];
    const control=group[1].time===time?null:firstDeathControl(m,first);
    best={rad,fallen,trades,buybacks,control,start,end,before,after,fort:finish?fort.time:null,exposed:finish?towers[1].time:null};
    if(finish) break;
  }
  return best;
}
function ratingEvents(m){
  const opening=openingImpact(m),fight=criticalFight(m),lead=fight&&m.ga?.[fight.start];
  const caught=fight?.control&&Number.isFinite(lead)&&(fight.rad?lead:-lead)>=-2000&&
    impactClean(m,null,"ga","buybacks")&&!fight.buybacks.some(b=>b.slot===fight.control.target)?fight.control.target:null;
  return {caught,caughtAt:fight?.fallen[0].time,opening,recoveries:recoveryImpact(m),losses:leadLossImpact(m),fight};
}
function eventTempo(events,p){
  const mine=x=>x.slot===p.slot,o=events.opening;
  const created=o?.drivers.find(mine);
  const opening=created&&created.next>=800&&o.kills>=5?3:o?.partners.some(mine)?1:0;
  const fight=events.recoveries.find(x=>x.rad===p.rad),rally=fight?.actors.find(mine);
  const response=rally?Math.round(Math.min(3,rally.linked)*Math.min(1,(fight.held-fight.before)/-fight.before)):0;
  const lost=events.losses.find(x=>x.rad===p.rad)?.actors.find(mine);
  return Math.max(opening,response)-(lost&&p.pos<=3?2:events.caught===p.slot?1:0);
}
function sharedFarmDiscount(opening,p,phases,phaseWeight,adjustments){
  const record=opening?.growth.find(x=>x.slot===p.slot);
  if(!record||!(opening.laterKills>=5)||record.dk==null||record.da==null) return 0;
  const missed=Math.max(0,1-(record.dk+record.da)/opening.laterKills);
  const total=phases.reduce((sum,x)=>sum+x.weight,0);
  if(!total) return 0;
  let premium=0;
  for(const phase of phases){
    if(phase.i!==1&&phase.i!==2) continue;
    const start=phase.i===1?10:20,end=phase.i===1?20:35;
    const overlap=Math.max(0,Math.min(end,opening.later)-Math.max(start,opening.minute));
    const farm=phase.breakdown.find(x=>x.key==="farm");
    if(farm?.value>50) premium+=(farm.value-50)*farm.share*phaseWeight*phase.weight/total*overlap/(end-start);
  }
  return Math.max(0,Math.min(3,Math.round(premium*Math.min(.6,missed)))+(adjustments.conversion??0)+(adjustments.lowReturn??0));
}
function eventAdjustments(events,p,features,prior){
  const changes={},mine=x=>x.slot===p.slot;
  const response=events.recoveries.find(x=>x.rad===p.rad),recovery=response?.actors.find(mine);
  const closingAt=features.advantageContext?.time;
  if(recovery&&!(prior.inactivity<0||prior.conduct<0)){
    const credit=Math.min(4,recovery.linked+(recovery.setup?1:0));
    const room=p.pos>=4?3-prior.teamwork-prior.stacks-prior.siege-(prior.exchange??0):4;
    const overlap=closingAt>=response.first-1&&closingAt<=response.last+1?Math.max(0,prior.closing??0):0;
    const bonus=Math.min(Math.floor(room),credit-(prior.exchange??0)-prior.teamwork-overlap);
    if(bonus>0) changes.fightback=bonus;
  }
  const decline=events.losses.find(x=>x.rad===p.rad),loss=decline?.actors.find(mine);
  const core=p.pos<=3&&p.positionConfidence!=="low";
  let penalty=0,key;
  if(loss&&core){penalty=loss.next<0?4:2;key="erosion";}
  if(events.caught===p.slot&&penalty<2){penalty=2;key="caught";}
  const opening=events.opening;
  if(!penalty&&core&&opening?.growth.some(mine)&&features.rawFarm>55&&
    Number.isFinite(features.tower)&&features.tower<50&&features.fights?.score<45&&
    features.fights.samples.filter(s=>s.start>=opening.later*60&&s.score<45).length>=2){
    penalty=3+Math.min(0,prior.conversion??0);key="lowReturn";
  }
  if((key==="erosion"&&closingAt>decline.start*60&&closingAt<=decline.end*60)||
    (key==="caught"&&Math.abs(closingAt-events.caughtAt)<=1)) penalty+=Math.min(0,prior.closing??0);
  if(penalty>0) changes[key]=-penalty;
  return changes;
}

function sustainedCoreGap(match,p,q,features,phases,frames){
  const kp=features.killParticipation;
  if(![1,2,3].includes(p.pos)||!(match.dur>=1200)||!(features.teamKills>=10)||
    !Number.isFinite(kp)||p.d<5||p.k>p.d/2||
    [p,q].some(x=>x.positionConfidence==="low"||x.pos!==p.pos||
      !Number.isFinite(x.hd)||x.hd<0||!Number.isInteger(x.k)||!Number.isInteger(x.d)||
      match.players.filter(y=>y.rad===x.rad&&y.pos===x.pos).length!==1||
      match.provenance?.conflicts?.some(c=>c.slot===x.slot))||
    !Number.isInteger(p.a)||p.missing?.some(k=>["k","a","d","hd","td"].includes(k))||
    !(q.hd>=10000&&p.hd<=q.hd*.6)||!Number.isFinite(p.td)||p.td<0||p.td>=1000||
    match.events?.absences?.some(x=>x.end-x.start>=120)) return null;
  if(p.pos===2){
    if(p.lane!==2||q.lane!==2||p.hd>q.hd*.4||kp>.55) return null;
  }else if(kp>=(p.pos===1 ? .35 : .4)) return null;
  const gaps=[];
  for(const {i,rating,d} of phases){
    const start=[0,10,20,35][i],end=Math.min([10,20,35,Infinity][i],match.dur/60);
    const other=roleEntry(frames[i],q),own=roleEntry(frames[i],p);
    if(!own||!other||end-start<8||!Number.isFinite(rating)||!(rating<=35&&d>=1&&other.window.k>=2)||
      !Number.isFinite(other.window.score)||!Number.isFinite(own.window.score)||
      own.window.cross>0||!(other.role?.performance-rating>=25)) continue;
    if(other.window.score-own.window.score>=20) gaps.push({i,start,end:Math.floor(end),rating,other:other.role.performance,deaths:d});
  }
  if(gaps.length<2||gaps.reduce((n,x)=>n+x.deaths,0)<5||
    !gaps.some(x=>x.i===1)||(p.pos===2&&!gaps.some(x=>x.i===0))) return null;
  return {gaps};
}

function loneDeathWindows(match,p){
  if(!completeRoster(match)||!match.players.includes(p)||!impactClean(match,null,"d","dl","hasDeaths")||
    match.players.some(q=>!completeDeaths(q)||new Set(q.dl).size!==q.d||q.dl.some(t=>t>match.dur))) return null;
  const times=p.dl.filter(t=>t>=60&&t+20<=match.dur&&
    !match.players.some(q=>q.dl.some(d=>(q!==p||d!==t)&&d>=t-12&&d<=t+20))).sort((a,b)=>a-b);
  return times.length>=3&&new Set(times.map(t=>Math.ceil(t/600))).size>=2?times:null;
}

// Compare after all ten roles have been scored. Keep the scoring and the
// selection threshold independent of the observed frequency of labels.
function comparisonRelief(gap,duel,count){
  if(count<2 || duel<20) return null;
  if(gap>=8) return 0;
  if((gap>=6 && duel>=30) || (gap>=4 && duel>=40 && count>=3)) return 2*(8-gap);
  return null;
}

function comparativePressure(match,frame,frames,entry,rival){
  const p=entry.player,q=rival.player,r=entry.role,v=rival.role;
  const team=frame.ranked.filter(e=>e!==entry&&e.player.rad===p.rad);
  if(team.length!==4||!v||!r||!(match.dur>=1200)||
    match.events?.absences?.some(x=>x.end-x.start>=120)||
    [entry,rival,...team].some(e=>!Number.isFinite(e.role?.performance)||!Number.isInteger(e.window.d))||
    [p,q].some(x=>x.positionConfidence==="low"||frame.ranked.filter(e=>
      e.player.rad===x.rad&&e.player.pos===x.pos).length!==1)||
    r.conflicts.length||v.conflicts.length||r.performance>45||entry.window.d<4||
    !(r.features.teamKills>=10)||!Number.isFinite(r.features.killParticipation)||
    !Number.isInteger(entry.window.a)||r.adjustments.siege) return null;
  const buildings=r.siege?.credit??p.td;
  if(buildings>=5000&&team.every(e=>Number.isFinite(e.player.td))&&
    buildings>=.35*(p.td+team.reduce((sum,e)=>sum+e.player.td,0))) return null;
  // A teammate's efficiency adjustment must not change another player's liability.
  const reference=role=>role.features?.resource?.baseline??role.performance;
  const average=team.reduce((sum,e)=>sum+reference(e.role),0)/4;
  const gap=average-r.performance,duel=reference(v)-r.performance;
  if(gap<4||duel<20) return null;
  const deaths=entry.window.d/(entry.window.d+team.reduce((sum,e)=>sum+e.window.d,0));
  const support=p.pos>=4,lone=loneDeathWindows(match,p);
  if(r.damage>=75&&r.tower>=50&&!(support&&lone&&Number.isFinite(buildings)&&buildings>=0&&buildings<2000)) return null;
  const top=p.pos===1&&p.hd>0&&team.every(e=>Number.isFinite(e.player.hd)&&e.player.hd>=0&&e.player.hd<p.hd)&&
    p.hd>=.28*(p.hd+team.reduce((s,e)=>s+e.player.hd,0));
  const outputRelief=top&&r.features.fights?.score>=65&&!lone?10:0;
  const last=r.phases.at(-1);
  if(last?.i>=2&&last.rating>=75&&last.k>=3&&last.k>last.d) return null;
  if(support){
    if(!Number.isFinite(r.lane.advantage)||r.lane.advantage>=45||r.kp>.45||
      r.shared||r.playCredit||r.features.playUnits>0||r.lane.protection?.credit>0||
      r.lane.trading?.adjustment>0) return null;
  }else if((r.kp>.55&&deaths<.24&&!(r.damage!=null&&r.damage<45&&r.tower!=null&&r.tower<45&&
    entry.window.k<=entry.window.d))||(entry.window.k>entry.window.d&&deaths<.2&&r.kp>.35)) return null;
  const gaps=[];
  for(const {i,rating,d,weight} of r.phases){
    const other=roleEntry(frames[i],q)?.role?.performance;
    const start=[0,10,20,35][i],end=Math.min([10,20,35,Infinity][i],Math.floor(match.dur/60));
    if(end-start>=6&&weight>0&&d>=1&&Number.isFinite(rating)&&rating<=45&&
      Number.isFinite(other)&&other-rating>=15) gaps.push({i,start,end,rating,other});
  }
  const gapRelief=comparisonRelief(gap,duel,gaps.length);
  if(gapRelief==null||(support&&!gaps.some(g=>g.i===0))) return null;
  const deathShare=deaths/.3,lowParticipation=(.65-r.kp)/.45;
  const exposureEvidence=deathShare>=lowParticipation?["share",deaths]:["participation",r.kp];
  const components=[35*Math.min(1,(gap+50-r.performance)/40),25*Math.min(1,duel/40),
    gaps.length>=3?20:16,20*Math.min(1,Math.max(deathShare,lowParticipation)),
    0,r.components[5]-outputRelief-gapRelief,r.components[6],r.components[7]??0];
  const responsibility=Math.round(roleClamp(components.reduce((sum,n)=>sum+n,0)));
  const provisional=p.positionConfidence!=="high"||q.positionConfidence!=="high"||
    (gaps.length<3&&(gap<12||duel<25));
  return {entry,rival,components,exposureEvidence,responsibility,provisional,comparison:{average,deaths,gaps,lone,outputRelief,gapRelief},
    reason:support?"对线受压，后续支援有限":"多阶段表现落后同位置对手"};
}
