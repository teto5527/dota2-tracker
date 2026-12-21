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
  const tower=final ? conversion(entry,frame.ranked,"td") : null;
  const laneResult=weighted([[lane.advantage,1],[lane.denial,1]]);
  const supportPath=Math.max(laneResult??0,roam??0) || (laneResult??roam);
  const killParticipation=Number.isFinite(w.a) && teamKills>0?Math.min(1,(w.k+w.a)/teamKills):null;
  // Count a takedown once. A confirmed rotation upgrades its value.
  const actions=.7*w.k+.35*(w.a??0)+.3*Math.min(w.k,w.gankKills??0)+.65*Math.min(w.a??0,w.gankAssists??0);
  const initiative=!Number.isFinite(w.a) ? null : roleClamp(100*actions/(actions+1.5*period));
  return {initiative,farm,teamKills,killParticipation,participation,survival,roam,damage,tower,laneResult,supportPath,
    advantage:lane.advantage??null,denial:lane.denial??null,tempo:w.score,pressure:100-v.score};
}
