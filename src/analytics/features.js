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

function roleFeatures(entry,rival,frame,context){
  const {lane,period,final}=context;
  const w=entry.window, v=rival.window, pos=entry.player.pos;
  const expected=n=>Number.isFinite(n)?n*(context.farmFactor??1):null;
  const farm=weighted([[relativeRole(w.gpm,expected(v.gpm)),6],[relativeRole(w.xpm,expected(v.xpm)),4]]);
  const teamKills=frame.ranked.filter(e=>e.player.rad===entry.player.rad)
    .reduce((sum,e)=>sum+e.window.k,0);
  const participation=Number.isFinite(w.a) && teamKills>0 ? roleClamp(130*(w.k+w.a)/teamKills) : null;
  const survival=roleClamp(85-22*w.d/period);
  const roam=w.cross==null || (w.partial && !w.cross) ? null : roleClamp(50*w.cross/period);
  const damage=final ? conversion(entry,frame.ranked,"hd") : null;
  const utility=final?supportImpact(context.match,entry.player):null;
  const supportOutput=utility && (damage==null || utility.score>damage) ? utility.score : damage;
  const tower=final ? conversion(entry,frame.ranked,"td") : null;
  const laneResult=weighted([[lane.advantage,1],[lane.denial,1]]);
  const supportPath=Math.max(laneResult??0,roam??0) || (laneResult??roam);
  const killParticipation=Number.isFinite(w.a) && teamKills>0?Math.min(1,(w.k+w.a)/teamKills):null;
  // Count a takedown once. A confirmed rotation upgrades its value.
  const actions=.7*w.k+.35*(w.a??0)+.3*Math.min(w.k,w.gankKills??0)+.65*Math.min(w.a??0,w.gankAssists??0);
  const initiative=!Number.isFinite(w.a) ? null : roleClamp(100*actions/(actions+1.5*period));
  const fights=final?coreFightOutput(context.match,entry.player):null;
  return {fights,fightOutput:fights?.score??null,utility,supportOutput,initiative,farm,teamKills,killParticipation,participation,survival,roam,damage,tower,laneResult,supportPath,
    advantage:lane.advantage??null,denial:lane.denial??null,tempo:w.score,pressure:100-v.score};
}

// Two independent signals must corroborate support impact. Short games do
// not extrapolate a single early stack or deward to a full match.
function supportImpact(match,p){
  if(!match || p.pos<4 || p.positionConfidence==="low" || !(match.dur>0)) return null;
  const s=match.events?.support?.find(row=>row.slot===p.slot);
  const scale=Math.max(1200,match.dur)/1800;
  const targets={stuns:60,healing:5000,dewards:6,stacks:6};
  const values={stuns:s?.stuns,healing:p.heal,dewards:s?.obs?.kills,stacks:s?.stacks};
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
