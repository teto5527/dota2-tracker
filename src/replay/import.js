/* ---------- 导入本地录像：在浏览器后台线程里解析 .dem ---------- */
const WORKER_JS = `
const D = self.deadem.dota2;
const TMAX = ${ROLE_MAX};
function clock(demo){
  const g = demo.getEntitiesByClassName("CDOTAGamerulesProxy")[0];
  if(!g || demo.server == null || demo.serverTick == null) return null;
  const horn = g.getField("m_pGameRules.m_nGameState") === 4 ? g.getField("m_pGameRules.m_flStateTransitionTime") : g.getField("m_pGameRules.m_flGameStartTime");
  if(!horn) return null;
  const end = g.getField("m_pGameRules.m_flGameEndTime");
  if(end > 0) return end - horn;
  const tick = g.getField("m_pGameRules.m_bGamePaused") ? g.getField("m_pGameRules.m_nPauseStartTick") : demo.serverTick;
  return (tick - g.getField("m_pGameRules.m_nTotalPausedTicks")) * demo.server.tickInterval - horn;
}
const PREFIX = ["CBodyComponent.m_sceneNode.m_vecOrigin.", "CBodyComponent.m_skeletonInstance.m_vecOrigin.", "CBodyComponent.m_skeletonInstance.", "CBodyComponent."];
function readPos(e){
  for(const cp of PREFIX) for(const vp of PREFIX){
    const cx = e.getField(cp + "m_cellX"), cy = e.getField(cp + "m_cellY"), vx = e.getField(vp + "m_vecX"), vy = e.getField(vp + "m_vecY");
    if(typeof cx === "number" && typeof cy === "number" && typeof vx === "number" && typeof vy === "number") return [(cx + vx / 128 - 128) / 72, (cy + vy / 128 - 128) / 72];
  }
  return null;
}
// Sample both ends of each interval. A death, buyback or missing entity
// leaves that interval unclassified rather than guessing when damage landed.
function sampleSiege(list,time,P){
  const defense=team=>{
    const enemies=list.filter(q=>q.team!==team).sort((a,b)=>a.pid-b.pid);
    if(enemies.length!==5) return null;
    const states=[];
    for(const q of enemies){
      const hp=q.hero?.getField("m_iHealth");
      const life=q.hero?.getField("m_lifeState");
      if(!Number.isFinite(hp) || !Number.isInteger(q.b.m_iDeaths)) return null;
      states.push([q.pid,q.b.m_iDeaths,hp>0 && (life==null || life===0)]);
    }
    return {key:JSON.stringify(states),alive:states.filter(s=>s[2]).length};
  };
  const teams={2:defense(2),3:defense(3)};
  for(const q of list){
    const o=P(q.pid),prev=o.lastSiege,def=teams[q.team],td=q.d?.m_flTowerDamage;
    o.lastSiege=def && Number.isFinite(td)?{time,key:def.key,td}:null;
    if(!prev || !o.lastSiege || prev.key!==def.key || time-prev.time>1.5 ||
       time<=prev.time || td<=prev.td) continue;
    o.siege ||= Array(6).fill(0);
    o.siege[def.alive]+=td-prev.td;
  }
}

// Keep a short rolling window in the worker. Only evidence survives import.
function observePlay(demo,sec,samples,history,P){
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)*9216;
  const point=e=>{
    const xy=readPos(e);
    return xy?.every(Number.isFinite)?{x:xy[0],y:xy[1]}:null;
  };
  const units=cls=>demo.getEntitiesByClassName(cls).filter(e=>e.active && e.getField("m_iHealth")>0)
    .map(e=>({e,...point(e)})).filter(v=>Number.isFinite(v.x));
  const now=samples.map(({q,hp,x,y,lane})=>({
    id:q.pid,slot:q.b.m_iTeamSlot+(q.team===2?0:128),team:q.team,hp,x,y,lane,
    gold:q.d?.m_iCreepKillGold,neutral:q.d?.m_iNeutralKillGold,damage:q.d?.m_flHeroDamage,
    tower:q.d?.m_flTowerDamage,k:q.b.m_iKills,a:q.b.m_iAssists,d:q.b.m_iDeaths
  })).sort((a,b)=>a.id-b.id);
  if(history.at(-1)?.sec!==sec-5 || now.some((u,i)=>history.at(-1)?.list[i]?.id!==u.id)) history.length=0;
  const evidence=u=>P(u.id).conduct ||= {farm:[],blocks:[],missed:[]};
  // Proximity is not proof of vision. Keep samples only until the kill log is available.
  for(const w of units("CDOTA_NPC_Observer_Ward")){
    const owner=now.find(u=>u.id===w.e.getField("m_nPlayerOwnerID") && u.team===w.e.getField("m_iTeamNum"));
    if(!owner) continue;
    for(const foe of now) if(foe.team!==owner.team && foe.hp>0 && dist(w,foe)<=1000)
      (P(owner.id).wardNear??=[]).push([sec,foe.slot]);
  }
  const before=history.at(-1)?.list;
  const camps=demo.getEntitiesByClassName("CDOTA_NeutralSpawner").filter(e=>e.active)
    .map(e=>({id:e.index,...point(e)})).filter(c=>Number.isFinite(c.x));
  const unchanged=(u,b,key)=>Number.isFinite(u[key]) && u[key]===b[key];
  const alive=(u,b)=>u.hp>0 && b.hp>0 && unchanged(u,b,"d");
  if(before && sec<=1800){
    for(const [i,u] of now.entries()){
      const b=before[i];
      if(!alive(u,b)) continue;
      const lane=u.gold-b.gold, jungle=u.neutral-b.neutral;
      if(!(lane>0 || jungle>0)) continue;
      for(const [j,v] of now.entries()){
        const old=before[j];
        if(i===j || u.team!==v.team || !alive(v,old) || dist(u,v)>950) continue;
        const shared=sec<=900 && lane>0 && u.lane===v.lane && ["bot","mid","top"].includes(u.lane)
          && dist(b,old)<=1000 && !now.some(e=>e.team!==u.team && e.hp>0 && dist(e,u)<1100);
        // A teammate was already farming this camp before the other hero arrived.
        const camp=jungle>0 && history.length>=3 && camps.find(c=>dist(c,u)<650 && dist(c,v)<650 &&
          dist(c,old)<650 && history.slice(-3).some((h,k,window)=>dist(c,h.list[i])>1000 &&
          window.slice(k).every(sample=>alive(sample.list[j],v) && dist(c,sample.list[j])<650 &&
            alive(sample.list[i],u)) && old.neutral>h.list[j].neutral));
        if(shared || camp) evidence(u).farm.push([sec,v.slot,shared?lane:0,camp?jungle:0]);
      }
    }
  }
  // Require a live ward bracketing the spawn tick, an empty camp and no other nearby blocker.
  const tick=sec%60;
  let blockers=[];
  if(camps.length && (tick>=55 || tick<5)){
    const wards=["CDOTA_NPC_Observer_Ward","CDOTA_NPC_Observer_Ward_TrueSight"].flatMap(units);
    const creeps=[...units("CDOTA_BaseNPC_Creep_Neutral"),...units("CDOTA_BaseNPC_Creep_Lane")];
    if(creeps.some(v=>v.e.getField("m_iTeamNum")===4)){
      for(const c of camps){
        const near=wards.filter(w=>dist(w,c)<650);
        if(near.length!==1 || dist(near[0],c)>260 || creeps.some(v=>dist(v,c)<650) ||
           now.some(v=>v.hp>0 && dist(v,c)<650)) continue;
        const ward=near[0].e;
        const u=now.find(v=>v.id===ward.getField("m_nPlayerOwnerID") && v.team===ward.getField("m_iTeamNum"));
        if(!u || (u.team===2?-1:1)*(c.y+c.x)<.22) continue;
        blockers.push([u.id,c.id,ward.handle]);
      }
    }
  }
  history.push({sec,list:now,blockers});
  if(history.length>7) history.shift();
  if(tick>=5 && tick<10 && history.length>=3){
    const prior=history.slice(-3,-1);
    if(prior[0].sec%60>=55 && prior[1].blockers.length){
      const creeps=units("CDOTA_BaseNPC_Creep_Neutral");
      if(creeps.length) for(const [id,cid,handle] of prior[1].blockers){
        const c=camps.find(c=>c.id===cid);
        if(c && prior[0].blockers.some(b=>b[2]===handle && b[1]===cid) && !creeps.some(v=>dist(v,c)<650))
          evidence(now.find(v=>v.id===id)).blocks.push([sec-tick,cid,handle]);
      }
    }
  }
  if(sec<1200 || history.length<7) return;
  // Centre a 30s window on a sustained 3v3+ with at least two allied deaths.
  const first=history[0].list, middle=history[3].list;
  for(const [i,u] of now.entries()){
    const b=first[i];
    if(!history.every(h=>alive(h.list[i],b) && ["k","a","tower","damage"].every(key=>unchanged(h.list[i],b,key)))
       || !(u.gold>b.gold || u.neutral>b.neutral)) continue;
    const missed=evidence(u).missed;
    if(sec-15-(missed.at(-1)??-100)<90) continue;
    for(const center of middle){
      if(center.team!==u.team || center.hp<=0 || history.some(h=>dist(h.list[i],center)<3200)) continue;
      const involved=middle.map((_,j)=>j).filter(j=>history.filter(h=>h.list[j].hp>0 &&
        dist(h.list[j],center)<1800).length>=2 && now[j].damage>first[j].damage);
      const allies=involved.filter(j=>now[j].team===u.team);
      if(allies.length>=3 && involved.length-allies.length>=3 &&
         allies.filter(j=>now[j].d>first[j].d && history.slice(1).some((h,k)=>
           h.list[j].d>history[k].list[j].d && dist(history[k].list[j],center)<2000)).length>=2){
        missed.push(sec-15);break;
      }
    }
  }
}
function classify(x, y){
  if((x < -.62 && y < -.62) || (x > .62 && y > .62)) return "base";
  if(Math.abs(x - y) < .24) return "mid";
  if(x < -.5 || y > .5) return "top";
  if(y < -.5 || x > .5) return "bot";
  return "jng";
}
self.onmessage = async ev => {
  const { id, file } = ev.data;
  try{
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    if(head.startsWith("BZh")) throw new Error("BZ2");
    if(!head.startsWith("PBDEMS2")) throw new Error("MAGIC");
    self.postMessage({ type: "done", id, res: await parseDemo(file, pct => self.postMessage({ type: "progress", id, pct }), ev.data.coach) });
  }catch(e){ self.postMessage({ type: "error", id, code: String(e && e.message || e) }); }
};
// One-second traces stay inside the worker. Persist only observed jumps and
// local fight summaries, not the full coordinate history.
function sampleTrace(q,sec,o){
  const h=q.hero;
  if(!h) return;
  const pos=readPos(h),hp=h.getField("m_iHealth");
  if(!pos?.every(Number.isFinite) || !Number.isFinite(hp)) return;
  const ratio=(n,max)=>Number.isFinite(n) && max>0 ? Math.min(100,Math.round(100*n/max)) : null;
  o.trace ||= [];
  o.trace[sec]={x:Math.round(pos[0]*9216),y:Math.round(pos[1]*9216),alive:hp>0,
    hp:ratio(hp,h.getField("m_iMaxHealth")),mana:ratio(h.getField("m_flMana"),h.getField("m_flMaxMana")),
    k:q.b.m_iKills,a:q.b.m_iAssists,d:q.b.m_iDeaths,damage:q.d?.m_flHeroDamage,
    tower:q.d?.m_flTowerDamage,lh:q.d?.m_iLastHitCount};
}
function replayMovement(roster,states,kills){
  const distance=(a,b)=>Math.round(Math.hypot(a.x-b.x,a.y-b.y));
  const traces=roster.map(p=>states.get(p.pid)?.trace || []);
  const change=(a,b,key)=>Number.isFinite(a?.[key]) && Number.isFinite(b?.[key]) && b[key]>=a[key] ?
    Math.round(b[key]-a[key]):null;
  const local=(pos,t,team)=>traces.filter((trace,j)=>roster[j].team===team &&
    trace[t]?.alive && distance(trace[t],pos)<=2000).length;
  for(const [i,p] of roster.entries()){
    const trace=traces[i];
    p.jumps=[]; p.clashes=[];
    let since=0;
    for(let t=1;t<trace.length;t++){
      const a=trace[t-1],b=trace[t];
      if(!a?.alive || !b?.alive || change(a,b,"d")!==0){ since=t; continue; }
      if(distance(a,b)<2200) continue;
      const next=trace[t+15];
      const k=change(b,next,"k"),assists=change(b,next,"a");
      p.jumps.push([t,distance(a,b),local(b,t,p.team)-1,local(b,t,5-p.team),
        k==null || assists==null ? null : k+assists,since]);
    }
  }
  // Anchor on the last living sample of a victim. Two nearby deaths and
  // a 3v3 presence distinguish a fight from an isolated pickoff.
  const deaths=[];
  for(const [time,,victim] of kills){
    const trace=traces[roster.findIndex(p=>p.pid===victim)];
    if(!trace || !Number.isFinite(time)) continue;
    const sec=Math.floor(time);
    const pos=[trace[sec],trace[sec-1],trace[sec-2]].find(v=>v?.alive);
    if(pos) deaths.push({sec,pos,victim});
  }
  deaths.sort((a,b)=>a.sec-b.sec);
  let last=-1;
  for(const {sec,pos,victim} of deaths){
    if(sec<last || sec<6 || !deaths.some(v=>v.sec>=sec && v.sec<=sec+12 &&
       v.victim!==victim && distance(pos,v.pos)<=2500)) continue;
    if(![2,3].every(team=>local(pos,sec-1,team)>=3)) continue;
    const start=sec-5,end=sec+15;
    if(!traces.every(trace=>trace[start] && trace[end])) continue;
    last=end+5;
    for(const [i,trace] of traces.entries()){
      const a=trace[start],b=trace[end],points=trace.slice(start,end+1).filter(v=>v?.alive);
      const complete=trace.slice(start,end+1).filter(Boolean).length===end-start+1;
      const closest=complete && points.length?Math.min(...points.map(v=>distance(v,pos))):null;
      const k=change(a,b,"k"),assists=change(a,b,"a");
      roster[i].clashes.push([sec,closest,a.hp,a.mana,change(a,b,"damage"),change(a,b,"tower"),
        change(a,b,"lh"),k==null || assists==null ? null:k+assists,change(a,b,"d")]);
    }
  }
}
// Death notifications can name a player even when their kill counter did
// not advance. Preserve the death, but never guess between nearby victims.
function reconcileKills(events,players,states){
  const teams=new Map(players.map(p=>[p.pid,p.team]));
  for(const p of players){
    const claims=events.filter(([,killer,victim])=>killer===p.pid &&
      teams.has(victim) && teams.get(victim)!==p.team);
    if(!Number.isInteger(p.k) || claims.length<=p.k) continue;
    const windows=states.get(p.pid)?.killWindows || [];
    const confirmed=new Set();
    for(const [from,to,count] of windows){
      const candidates=claims.filter(([time])=>time>=from-.15 && time<=to+.15);
      if(candidates.length===count) for(const e of candidates) confirmed.add(e);
    }
    for(const e of claims) if(confirmed.size>p.k || !confirmed.has(e)) e[1]=null;
  }
}
async function parseDemo(file, onPct, detailed=false){
  const parser = new D.Parser();
  const history = [], per = new Map(), kills = [], ga = [], xa = [], actions=[];
  const laneSamples=[],laneHits=[],exchanges=[],farmLog=[],statuses=[];
  let nextAssist = -Infinity;
  let nextActivity = 30, nextCoach = 0, info = null, nextMin = 0, nextPos = 60, lastPct = -1;
  const P = pid => { if(!per.has(pid)) per.set(pid, { killWindows: [], assistWindows: [], kda: [], hdt: [], levels: [], g: [], x: [], lht: [], dnt: [], pos: { top: 0, mid: 0, bot: 0, jng: 0, base: 0 } }); return per.get(pid); };
  const players = demo => {
    const res = demo.getEntitiesByClassName("CDOTA_PlayerResource")[0]; if(!res) return [];
    const pd = res.getField("m_vecPlayerData") || [], td = res.getField("m_vecPlayerTeamData") || [], out = [];
    const data = { 2: demo.getEntitiesByClassName("CDOTA_DataRadiant")[0], 3: demo.getEntitiesByClassName("CDOTA_DataDire")[0] };
    for(let pid = 0; pid < pd.length; pid++){
      const a = pd[pid], b = td[pid]; if(!a || !b) continue;
      const team = a.m_iPlayerTeam; if(team !== 2 && team !== 3) continue;
      const arr = data[team] ? data[team].getField("m_vecDataTeam") : null;
      out.push({ pid, team, a, b, d: arr ? arr[b.m_iTeamSlot] || null : null, hero: b.m_hSelectedHero != null ? demo.getEntityByHandle(b.m_hSelectedHero) : null });
    }
    return out;
  };
  parser.registerPostInterceptor(D.InterceptorStage.DEMO_PACKET, dp => {
    if(dp.type === D.DemoPacketType.DEM_FILE_INFO){ info = dp.data; return; }
    const demo = parser.getDemo(), s = clock(demo);
    if(s == null) return;
    if(s >= nextAssist){
      nextAssist = Math.floor(s)+1;
      const list=players(demo);
      if(!detailed && s>=0 && s<600 && list.length===10){
        const positions=list.map(q=>{
          const xy=q.hero && readPos(q.hero);
          if(!xy?.every(Number.isFinite)) return null;
          const name=classify(...xy);
          return [q.pid,name==="bot"?1:name==="top"?3:name==="mid"?2:0,q.hero.getField("m_iHealth")>0];
        });
        if(positions.every(Boolean)) laneSamples[Math.floor(s)]=positions;
      }
      if(s>=0) sampleSiege(list,s,P);
      for(const q of list){
        const state = P(q.pid), count = q.b.m_iAssists;
        if(s>=0 && !detailed) sampleTrace(q,Math.floor(s),state);
        const killsNow=q.b.m_iKills;
        if(Number.isInteger(killsNow)){
          if(killsNow>state.killCount && s-state.killAt<=1.5)
            state.killWindows.push([state.killAt,s,killsNow-state.killCount]);
          state.killAt=s;
          state.killCount=killsNow;
        }
        if(!Number.isInteger(count)) continue;
        if(count === state.assists+1 && s-state.at <= 1.5)
          state.assistWindows.push([state.at,s]);
        state.assists = count;
        state.at = s;
      }
    }
    if(s < 0) return;
    if(s <= 600 && s >= nextPos){
      while(nextPos <= s) nextPos += 5;
      for(const q of players(demo)){ const xy = q.hero && readPos(q.hero); if(xy) P(q.pid).pos[classify(xy[0], xy[1])]++; }
    }
    // Count living heroes only. Never bridge a missing sample or a respawn.
    if(s>=nextActivity){
      const sec=Math.floor(s);
      nextActivity=sec+5;
      const list=players(demo);
      const samples=list.map(q=>{
        try{
          const hp=q.hero?.getField("m_iHealth"), xy=q.hero && readPos(q.hero);
          if(!Number.isFinite(hp) || !xy?.every(Number.isFinite)) return null;
          return {q,hp,x:xy[0],y:xy[1],lane:classify(...xy)};
        }catch{return null;}
      });
      const complete=samples.length===10 && samples.every(Boolean);
      if(complete) observePlay(demo,sec,samples,history,P);
      for(const q of list){
        const o=P(q.pid), a=o.activity ||= {lane:0,solo:0,idle:0,start:0,peak:0,low:0};
        const u=samples.find(v=>v?.q===q), d=q.d;
        if(!u || !(u.hp>0)){o.anchor=null;continue;}
        if(sec<600 && complete && ["bot","top"].includes(u.lane)){
          const near=samples.filter(v=>v!==u && v.hp>0 && Math.hypot(u.x-v.x,u.y-v.y)*9216<=2200);
          const allies=near.filter(v=>v.q.team===q.team).reduce((mask,v)=>mask|(1<<v.q.b.m_iTeamSlot),0);
          const enemies=near.filter(v=>v.q.team!==q.team && v.lane===u.lane).length;
          (o.laneTrace ||= []).push([sec,u.lane==="bot"?1:3,allies,enemies,Math.round(u.hp)]);
          a.lane+=5;
          a.withAlly ||= [0,0,0,0,0];
          for(const v of near){
            const slot=v.q.b?.m_iTeamSlot;
            if(v.q.team===q.team && Number.isInteger(slot) && slot>=0 && slot<5) a.withAlly[slot]+=5;
          }
          if(!near.some(v=>v.q.team===q.team) && near.filter(v=>v.lane===u.lane).length>=2) a.solo+=5;
        }
        const nw=d?.m_iNetWorth;
        if(Number.isFinite(nw) && nw>=0){
          if(nw>a.peak){a.peak=nw;a.low=0;}
          a.low=nw<100 && a.peak>=5000 && o.lastLow===sec-5 ? a.low+5 :
            nw<100 && a.peak>=5000 ? 5 : 0;
          o.lastLow=a.low?sec:null;
        }
        const sign=q.team===2?-1:1;
        const stats=[d?.m_iLastHitCount,d?.m_flHeroDamage,d?.m_flTowerDamage,q.b.m_iKills,q.b.m_iAssists];
        if(sec<600 || u.x*sign<.62 || u.y*sign<.62 || !stats.every(Number.isFinite)){
          o.anchor=null;continue;
        }
        const b=o.anchor;
        if(!b || sec-b.last>5 || Math.hypot(u.x-b.x,u.y-b.y)*9216>150 ||
           stats.some((n,i)=>n!==b.stats[i])){
          o.anchor={x:u.x,y:u.y,start:sec,last:sec,stats};
        }else{
          b.last=sec;
          if(sec-b.start>a.idle){a.idle=sec-b.start;a.start=b.start;}
        }
      }
    }
    if(detailed && s >= nextCoach){
      const sec = Math.floor(s);
      nextCoach = sec + 1;
      const list = players(demo);
      const names = demo.stringTableContainer.getByType(D.StringTableType.ENTITY_NAMES);
      const positions = list.map(q=>{
        try{
          const xy = q.hero && readPos(q.hero), hp = q.hero && q.hero.getField("m_iHealth");
          return xy && hp > 0 ? [q.b.m_nSelectedHeroID,Math.round(xy[0]*100),Math.round(xy[1]*100),hp] : null;
        }catch{ return null; }
      }).filter(Boolean);
      for(const q of list){
        const o = P(q.pid);
        if(!o.coach){
          o.coach = { gear:[], cooldown:[], minutes:[], deaths:[] };
          o.seen = new Set(); o.cd = new Map(); o.history = [];
        }
        const c = o.coach, hd = q.d?.m_flHeroDamage;
        if(q.d && c.minutes.at(-1)?.[0] !== Math.floor(sec/60))
          c.minutes.push([Math.floor(sec/60),q.d.m_iNetWorth,q.d.m_iLastHitCount,hd]);
        if(!q.hero) continue;
        try{
          const hp = q.hero.getField("m_iHealth");
          if(hp <= 0 && o.hp > 0) c.deaths.push([sec,o.history.filter(a=>[1,5,10].includes(sec-a[0]))]);
          o.hp = hp;
          o.history.push([sec,hd,positions]);
          if(o.history.length>10) o.history.shift();
          const hs = q.hero.getField("m_Inventory.m_hItems") || q.hero.getField("m_hItems");
          for(let i=0;i<6;i++){
            if(hs?.[i]==null) continue;
            const item = demo.getEntityByHandle(hs[i]);
            if(!item) continue;
            const name = names?.getEntryById(item.getField("m_pEntity.m_nameStringTableIndex"))?.key;
            if(!name) continue;
            if(!o.seen.has(name)){ o.seen.add(name); c.gear.push([sec,name]); }
            const cd = item.getField("m_fCooldown");
            if(cd>2 && o.cd.has(name) && cd>o.cd.get(name)+2) c.cooldown.push([sec,name,Math.round(cd)]);
            if(Number.isFinite(cd)) o.cd.set(name,cd);
          }
        }catch{ /* A missing entity must not abort replay import. */ }
      }
    }
    while(s >= nextMin * 60){
      let rg = 0, dg = 0, rx = 0, dx = 0;
      for(const q of players(demo)){
        const gold = q.d ? (q.d.m_iTotalEarnedGold != null ? q.d.m_iTotalEarnedGold : q.d.m_iNetWorth) : null;
        const xp = q.d && q.d.m_iTotalEarnedXP != null ? q.d.m_iTotalEarnedXP : q.hero ? q.hero.getField("m_iCurrentXP") : null;
        if(nextMin <= TMAX){ const o = P(q.pid); o.hdt[nextMin] = q.d?.m_flHeroDamage ?? null;
          (o.nwt ||= [])[nextMin]=q.d?.m_iNetWorth ?? null;
          (o.tdt ||= [])[nextMin]=q.d?.m_flTowerDamage ?? null;
          o.levels[nextMin] = q.hero?.getField("m_iCurrentLevel") ?? q.b.m_iLevel ?? null;
          o.kda[nextMin] = [q.b.m_iKills, q.b.m_iDeaths, q.b.m_iAssists]; o.g[nextMin] = gold; o.x[nextMin] = xp; o.lht[nextMin] = q.d ? q.d.m_iLastHitCount : null; o.dnt[nextMin] = q.d ? q.d.m_iDenyCount : null; }
        if(nextMin<=360) (P(q.pid).healt ||= [])[nextMin]=q.d?.m_fHealing ?? null;
        const nw = q.d ? q.d.m_iNetWorth || 0 : 0;
        if(q.team === 2){ rg += nw; rx += xp || 0; } else { dg += nw; dx += xp || 0; }
      }
      ga[nextMin] = rg - dg; xa[nextMin] = rx - dx; nextMin++;
    }
  });
  parser.registerPostInterceptor(D.InterceptorStage.MESSAGE_PACKET, (dp, mp) => {
    if(!detailed && mp.is(D.MessagePacketType.DOTA_UM_COMBAT_LOG_DATA_HLTV)){
      const e=mp.data;
      if(!e || ![0,1,2,3,4,5,6].includes(e.type) || !e.isAttackerHero || e.isAttackerIllusion) return;
      const demo=parser.getDemo(),t=clock(demo);
      if(e.type===4 && !(Number.isFinite(t) && t>=0 && t<600 && !e.isTargetHero && e.attackerTeam!==e.targetTeam)) return;
      if(e.type===2 || e.type===3){
        const table=demo.stringTableContainer.getByType(D.StringTableType.COMBAT_LOG_NAMES);
        const name=id=>Number.isInteger(id)?table?.getEntryById(id)?.key:null;
        const actor=name(e.attackerName),target=name(e.targetName),modifier=name(e.inflictorName);
        if(Number.isFinite(t) && t>=0 && e.isTargetHero && !e.isTargetIllusion && actor && target && actor!==target && modifier)
          statuses.push([Math.round(t*100)/100,e.type,actor,target,modifier]);
        if(e.type===3) return;
      }
      if(e.type<=2 && !(Number.isFinite(t) && t>=0 && e.isTargetHero && !e.isTargetIllusion &&
        (e.type===2 ? e.stunDuration>0 : e.value>0) && !e.healFromRegen && !e.healFromLifesteal)) return;
      const table=demo.stringTableContainer.getByType(D.StringTableType.COMBAT_LOG_NAMES);
      const name=id=>Number.isInteger(id)?table?.getEntryById(id)?.key:null;
      const actor=name(e.attackerName),key=name(e.inflictorName);
      if(e.type===4){
        const target=name(e.targetName);
        if(!actor || !target) return;
        const kind=/^npc_dota_(creep_(goodguys|badguys)_|(?:goodguys|badguys)_siege)/.test(target)?1:
          target.startsWith("npc_dota_neutral_")?2:3;
        farmLog.push([Math.floor(t),actor,kind]);
        return;
      }
      if(e.type<=2){
        const target=name(e.targetName);
        if(!actor || !target || actor===target) return;
        exchanges.push([Math.round(t*100)/100,e.type,actor,target,e.type===2?e.stunDuration:e.value,e.health]);
        if(e.type===0 && t<600) laneHits.push([Math.floor(t),actor,target,e.value]);
        return;
      }
      if(Number.isFinite(t) && actor && key)
        actions.push([Math.round(t*10)/10,actor,key,e.isTargetHero && !e.isTargetIllusion?name(e.targetName):null,e.type]);
      return;
    }
    if(!mp.is(D.MessagePacketType.DOTA_UM_CHAT_EVENT)) return;
    const k = mp.data; if(!k || k.type !== 0) return;
    const s = clock(parser.getDemo());
    kills.push([s != null ? s : k.time, k.playerid2, k.playerid1]);
  });
  const total = file.size; let read = 0;
  const stream = file.stream().pipeThrough(new TransformStream({ transform(chunk, ctl){ read += chunk.byteLength; const p = Math.floor(read / total * 100); if(p !== lastPct){ lastPct = p; onPct(p); } ctl.enqueue(chunk); } }));
  await parser.parse(stream);
  const demo = parser.getDemo(), rules = demo.getEntitiesByClassName("CDOTAGamerulesProxy")[0];
  const names = demo.stringTableContainer.getByType(D.StringTableType.ENTITY_NAMES);
  const itemName = h => { try{ if(h == null) return null; const e = demo.getEntityByHandle(h); if(!e) return null; const n = names && names.getEntryById(e.getField("m_pEntity.m_nameStringTableIndex")); return n ? n.key : null; }catch(e){ return null; } };
  const gi = info && info.gameInfo && info.gameInfo.dota;
  const rf = f => { try{ return rules ? rules.getField(f) : undefined; }catch(e){ return undefined; } };
  const out = { matchId: gi && gi.matchId != null && String(gi.matchId) !== "0" ? String(gi.matchId) : rf("m_pGameRules.m_unMatchID") != null ? String(rf("m_pGameRules.m_unMatchID")) : null,
    endTime:gi?.endTime, gameMode:gi?.gameMode,
    winner: gi && gi.gameWinner ? gi.gameWinner : rf("m_pGameRules.m_nGameWinner"), dur: clock(demo), ga, xa, kills, players: [],
    info: gi && gi.playerInfo ? gi.playerInfo.map(p => ({ name: p.playerName, steam: p.steamid != null ? String(p.steamid) : null, team: p.gameTeam, hero: p.heroName })) : [] };
  for(const q of players(demo)){
    let items = [], nt = null;
    try{ const hs = q.hero ? (q.hero.getField("m_Inventory.m_hItems") || q.hero.getField("m_hItems")) : null; if(hs){ items = [0, 1, 2, 3, 4, 5].map(i => itemName(hs[i])); nt = itemName(hs[16]); } }catch(e){}
    const o = P(q.pid), steam = q.a.m_iPlayerSteamID != null ? q.a.m_iPlayerSteamID : q.a.m_steamID;
    out.players.push({ pid: q.pid, team: q.team, slot: q.b.m_iTeamSlot, hero: q.b.m_nSelectedHeroID, name: q.a.m_iszPlayerName || "", steam: steam != null ? String(steam) : null,
      k: q.b.m_iKills, d: q.b.m_iDeaths, a: q.b.m_iAssists, lh: q.d ? q.d.m_iLastHitCount : null, dn: q.d ? q.d.m_iDenyCount : null, nw: q.d ? q.d.m_iNetWorth : null,
      hd: q.d ? q.d.m_flHeroDamage : null, td: q.d ? q.d.m_flTowerDamage : null, gold: q.d ? q.d.m_iTotalEarnedGold : null, xp: q.d ? q.d.m_iTotalEarnedXP : null,
      items, nt, nwt:o.nwt,tdt:o.tdt,healt:o.healt,heal:q.d?.m_fHealing, siege:o.siege, activity:o.activity, laneTrace:o.laneTrace, conduct:o.conduct, wardNear:o.wardNear, coach:o.coach, assistWindows:o.assistWindows, kda: o.kda, hdt:o.hdt, levels:o.levels, g: o.g, x: o.x, lht: o.lht, dnt: o.dnt, pos: o.pos });
  }
  reconcileKills(kills,out.players,per);
  if(!detailed){ replayMovement(out.players,per,kills); out.actions=actions; out.laneSamples=laneSamples; out.laneHits=laneHits; out.exchanges=exchanges; out.statuses=statuses; out.farmLog=farmLog; }
  await parser.dispose();
  return out;
}`;
let demoWorker = null, impSeq = 0, ITEM_ID = null;
const IMP_ERR = {BZ2:"这是 .bz2 压缩包，请先用 7-Zip 等工具解压出 .dem 再导入", MAGIC:"这不是 Dota 2 录像文件（.dem）"};
function itemId(n){
  if(!n) return 0;
  if(!ITEM_ID){ ITEM_ID = {}; for(const id in ITEMS) ITEM_ID[ITEMS[id][0]] = +id; }
  return ITEM_ID[n.replace(/^item_/, "")] || 0;
}
function getWorker(){
  if(demoWorker) return demoWorker;
  const src = $("deadem-src").textContent + "\n" + WORKER_JS;
  demoWorker = new Worker(URL.createObjectURL(new Blob([src], {type:"text/javascript"})));
  demoWorker.onmessage = ev => onWorker(ev.data);
  demoWorker.onerror = e => { const j = S.imp.find(x => x.st === "run"); if(j){ j.st = "err"; j.msg = "解析器无法启动：" + (e.message || "未知错误"); } impBusy = false; demoWorker = null; render(); runImport(); };
  return demoWorker;
}
let impBusy = false;
function importFiles(list){
  const files = [...list].filter(f => /\.dem(\.bz2)?$/i.test(f.name) || f.size > 1e6);
  if(!files.length){ setStatus("没有找到 .dem 录像文件", true); return; }
  files.forEach(f => S.imp.push({id:++impSeq, name:f.name, file:f, st:"wait", pct:0, msg:""}));
  if(S.tab !== "matches" && S.tab !== "overview") S.tab = "matches";
  render(); runImport();
}
function runImport(){
  if(impBusy) return;
  const j = S.imp.find(x => x.st === "wait"); if(!j) return;
  impBusy = true; j.st = "run";
  try{ getWorker().postMessage({id:j.id, file:j.file}); }catch(e){ j.st = "err"; j.msg = "浏览器不支持后台解析：" + e.message; impBusy = false; }
  render();
}
async function onWorker(msg){
  const j = S.imp.find(x => x.id === msg.id); if(!j) return;
  if(msg.type === "progress"){ j.pct = msg.pct; const el = document.querySelector(`[data-imp="${j.id}"]`); if(el){ el.querySelector("i").style.width = j.pct + "%"; el.querySelector(".pc").textContent = j.pct + "%"; } return; }
  if(msg.type === "error"){ j.st = "err"; j.msg = IMP_ERR[msg.code] || "解析失败（" + msg.code + "）。文件可能不完整，或者解析器还不支持这个版本的录像"; }
  if(msg.type === "done"){ try{ await useReplay(j, msg.res); }catch(e){ j.st = "err"; j.msg = "处理结果时出错：" + e.message; } }
  j.file = null; impBusy = false; render(); runImport();
}
async function useReplay(j, res){
  const mid = res.matchId || (j.name.match(/(\d{9,})/) || [])[1];
  if(!mid){ j.st = "err"; j.msg = "录像里没有找到比赛编号"; return; }
  if(!res.players || res.players.length < 10){ j.st = "err"; j.msg = "录像里没有读到完整的十名玩家"; return; }
  res.matchId = mid;
  let base = null;
  try{ base = await api("/matches/" + mid); }catch(e){}
  const row = S.rows.find(r => String(r.id) === String(mid));
  const m = fromReplay(res, base, row, j.file);
  if(!m.players.some(p => p.g.length > 1 && p.g[p.g.length - 1])){ j.st = "err"; j.msg = "读完了，但没有拿到每分钟经济数据，解析器可能还不支持这个版本的录像"; return; }
  if(row) attach(row, m); else cache[m.id] = m;
  if(!await saveCache() || cache[m.id] !== m) throw new Error("录像未能持久保存，请保留原文件");
  const lanes = m.players.filter(p => p.lane >= 1 && p.lane <= 3).length;
  j.st = "ok"; j.mid = m.id;
  const local=!row && localReviewRow(m,S.acc,$("mode").value,S.rows.reduce((n,r)=>Math.max(n,Number(r.id)),0));
  if(local) S.tempoMatch=m.id;
  j.msg = (row ? "已加入比赛列表" : local ? "已加入复盘，线上列表尚未收录" : "已保存，这场不在当前列表里") + (lanes < 8 ? `；只识别出 ${lanes} 名玩家的分路` : "");
  const uncredited = (res.kills || []).filter(([,killer])=>killer===null).length;
  if(uncredited) j.msg += " · "+uncredited+" 次死亡未归入个人击杀";
  setStatus(parseSummary());
}
