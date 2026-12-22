// Run the production adapters and rating code unchanged, without browser state.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),base=path.join(root,'data/calibration');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const heroes=JSON.parse(read('src/consts.json')).h;
const ctx=vm.createContext({heroKey:id=>heroes[id]?.[2]});
const run=src=>vm.runInContext(src,ctx);
const digest=crypto.createHash('sha256').update(read('src/consts.json'));
for(const dir of ['domain','adapters','analytics']){
  for(const name of fs.readdirSync(path.join(root,'src',dir)).sort()){
    if(!name.endsWith('.js'))continue;
    const code=read('src/'+dir+'/'+name);
    digest.update(code);
    run(code);
  }
}
const model=read('VERSION').trim()+'-r'+run('RATING_VERSION')+'-'+digest.digest('hex').slice(0,12);
// Capture candidate counts before the application's own selection threshold.
run(`let audit=[];
  const selectOriginal=selectResponsibility;
  selectResponsibility=function(candidates){
    audit=candidates.map(c=>[c.entry.player.pos,c.responsibility]).sort((a,b)=>b[1]-a[1]);
    return selectOriginal(candidates);
  };`);
const evaluate=run(`(raw,source)=>{
  const m=source==='opendota'?adaptOpenDota(raw,heroKey):source==='stratz'?
    adaptStratz(raw,heroKey):adaptReplay(raw,null,null,{lastModified:0},heroKey,()=>0);
  if(!m?.parsed || !m.winnerKnown || m.players.length!==10 || !(m.dur>=1200))throw Error('coverage');
  if(source==='opendota' && (m.mode!==22 || m.lobby!==7)) throw Error('mode');
  const slots=new Set(m.players.map(p=>p.slot));
  if(slots.size!==10 || new Set(m.players.map(p=>p.hero)).size!==10 ||
    !m.players.every(p=>heroKey(p.hero)&&p.g?.[10]>0&&p.x?.[10]>0&&!p.missing?.some(k=>['k','d','a'].includes(k))))throw Error('timeline or roster');
  for(const rad of [true,false]){
    const roles=m.players.filter(p=>p.rad===rad).map(p=>p.pos).sort();
    if(roles.join('')!=='12345')throw Error('roles');
  }
  applyMatchRatings(m);
  audit=[];
  const ratings=rateMatch(m).players;
  const players=m.players.map(p=>{
    const r=ratings.find(x=>x.slot===p.slot);
    if(!Number.isFinite(p.score)||p.score<0||p.score>10)throw Error('unrated');
    const f=r.evidence?.features;
    const contribution={advantage:f?.advantageContext??null,keyFights:f?.outcomes?.keyFights,openings:f?.outcomes?.openings,
      controlCount:f?.outcomes?.count,aggregate:f?.aggregate?.score,laneResult:f?.laneResult??null,healing:f?.support?.healing,
      dewards:f?.support?.dewards,stuns:f?.support?.stuns,playUnits:f?.playUnits,
      fightParticipation:f?.fightParticipation,fightCount:f?.fights?.samples.length,
      fightOutput:f?.fights?.score,control:f?.impact,rawFarm:f?.rawFarm,farmRelief:f?.farmRelief};
    return {contribution,slot:p.slot,hero:p.hero,role:p.pos,won:p.rad===m.rw,score:p.score,
      mvp:p.mvp==='MVP',loserMvp:!!p.mvp&&p.mvp!=='MVP',
      pressure:!!r.evidence?.pressure,provisional:!!r.evidence?.pressure?.provisional,
      low:p.positionConfidence==='low',limited:r.confidence.level!=='complete',
      k:p.k,d:p.d,a:p.a,tempo:r.tempo};
  });
  const coverage={
    phases:ratings.filter(r=>r.confidence.observedPhases>=2).length,
    deaths:m.players.every(p=>p.hasDeaths && Array.isArray(p.dl) && p.dl.length===p.d),
    start:m.start
  };
  return {id:Number(m.id),duration:m.dur,players,audit,coverage};
}`);
// Run the ablation in this offline VM only. Never cache it as a model result.
const withoutAggregate=run(`evaluateForAudit=>raw=>{
  const original=sustainedControl;
  try{
    sustainedControl=()=>null;
    return evaluateForAudit(raw,"opendota");
  }finally{
    sustainedControl=original;
  }
}`)(evaluate);
function evaluateFile(file,source){
  const id=Number(path.basename(file,'.json'));
  const data=fs.readFileSync(file);
  const hash=crypto.createHash('sha256').update(data).digest('hex');
  const result=evaluate(JSON.parse(data),source);
  if(result.id!==id)throw Error('mismatched ID');
  return {...result,source,model,hash};
}
if(require.main===module){
  const out=path.join(base,'ratings',model);
  fs.mkdirSync(out,{recursive:true});
  for(const source of ['opendota','replay','stratz']){
    const dir=path.join(base,source);
    if(!fs.existsSync(dir))continue;
    for(const name of fs.readdirSync(dir).filter(x=>/^\d+\.json$/.test(x))){
      const dest=path.join(out,source+'-'+name);
      try{
        const input=path.join(dir,name);
        const cached=fs.existsSync(dest)?JSON.parse(fs.readFileSync(dest)):null;
        if(cached?.audit && cached.players?.every(p=>p.contribution && "laneResult" in p.contribution) && cached.hash===crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex'))continue;
        const result=evaluateFile(input,source);
        fs.writeFileSync(dest+'.part',JSON.stringify(result));
        fs.renameSync(dest+'.part',dest);
      }catch(e){
        fs.rmSync(dest,{force:true});
        console.error(source,name,e.message);
      }
    }
  }
  console.log(model);
}
module.exports={evaluateFile,model,withoutAggregate};
