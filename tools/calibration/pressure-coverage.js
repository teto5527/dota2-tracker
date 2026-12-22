// Offline acceptance check. The model never sees the coverage target.
const fs=require('node:fs'),path=require('node:path');
const {evaluateFile,model}=require('./evaluate');
const base=path.resolve(__dirname,'../../data/calibration');
const read=name=>JSON.parse(fs.readFileSync(path.join(base,name+'.json'),'utf8'));
function select(args){
  if(args.length>(args[0]==='--patch'?2:1)) throw Error('Choose just one cohort');
  if(args[0]==='--patch'){
    const patch=Number(args[1]);
    if(!Number.isInteger(patch)||patch<1) throw Error('Supply an OpenDota patch ID');
    const ids=read('current-ids').map(String);
    if(new Set(ids).size!==ids.length) throw Error('Duplicate match IDs');
    return {ids,patch};
  }
  const frozen=Object.keys(read('frozen-500'));
  if(frozen.length!==500) throw Error('Incomplete frozen sample');
  if(!args.length) return {ids:frozen};
  const plan=fs.existsSync(path.join(base,'holdout-100.json'))?read('holdout-100'):{};
  if(args[0]==='--extra') return {ids:fs.readdirSync(path.join(base,'opendota')).filter(x=>/^\d+\.json$/.test(x))
    .map(x=>x.slice(0,-5)).filter(id=>!frozen.includes(id)&&!Object.hasOwn(plan,id)),extra:true};
  if(args[0]!=='--holdout'||Object.keys(plan).length!==100||Object.keys(plan).some(id=>frozen.includes(id))) throw Error('Invalid holdout');
  for(const [band,n] of [[1,10],[3,20],[5,30],[7,20],[8,20]]){
    if(Object.values(plan).filter(x=>x===band).length!==n) throw Error('Invalid rank allocation');
  }
  return {ids:Object.keys(plan),plan};
}
const {ids,patch,extra,plan}=select(process.argv.slice(2));
const totals={confirmed:0,provisional:0,noCandidates:0,belowThreshold:0,close:0};
const positions=[0,0,0,0,0],candidates=[0,0,0,0,0],excluded={};
const groups={};
for(const band of new Set(Object.values(plan||{}))){
  groups[band]={matches:0,confirmed:0,provisional:0,completeDeaths:0,twoPhasePlayers:0};
}
const cohort=plan?'holdout':extra?'other cached':patch?'patch':'frozen';
const byTimeline={complete:{matches:0,confirmed:0},partial:{matches:0,confirmed:0}};
const dates=[];
let legacy=0,unknown=0,completeDeaths=0,twoPhasePlayers=0;
for(const id of ids){
  if(!/^\d+$/.test(id)) throw Error('Invalid ID');
  const file=path.join(base,'opendota',id+'.json');
  if(patch){
    const m=read('opendota/'+id);
    if(!Number.isInteger(m.patch)){unknown++;continue;}
    if(m.patch<patch){legacy++;continue;}
    if(m.patch>patch) throw Error('Newer match in current sample');
  }
  let result;
  try{result=evaluateFile(file,'opendota');}catch(error){
    if(!['coverage','mode','timeline or roster','roles','unrated'].includes(error.message)) throw error;
    excluded[id]=error.message;
    continue;
  }
  const picks=result.players.filter(x=>x.pressure);
  if(picks.length>1) throw Error('Multiple primary candidates in '+id);
  const pick=picks[0],audit=result.audit;
  if(result.coverage.start>0) dates.push(result.coverage.start);
  const bucket=byTimeline[result.coverage.deaths?'complete':'partial'];
  bucket.matches++;
  if(pick && !pick.provisional) bucket.confirmed++;
  for(const [pos] of audit) candidates[pos-1]++;
  completeDeaths+=Number(result.coverage.deaths);
  twoPhasePlayers+=result.coverage.phases;
  if(plan){
    const g=groups[plan[id]];
    g.matches++;
    if(pick) g[pick.provisional?'provisional':'confirmed']++;
    g.completeDeaths+=Number(result.coverage.deaths);
    g.twoPhasePlayers+=result.coverage.phases;
  }
  if(pick){
    totals[pick.provisional?'provisional':'confirmed']++;
    positions[pick.role-1]++;
  }else if(!audit.length) totals.noCandidates++;
  else if(audit[0][1]<70) totals.belowThreshold++;
  else totals.close++;
}
const matches=Object.values(totals).reduce((n,t)=>n+t,0);
if(!matches) throw Error('No eligible matches');
console.log({model,cohort,patch,matches,legacy,unknown,excluded,...totals,positions,candidates,
  completeDeaths,twoPhasePlayers,byTimeline,groups,
  dates:dates.length?[Math.min(...dates),Math.max(...dates)].map(t=>new Date(t*1000).toISOString().slice(0,10)):null,
  confirmedPercent:Math.round(1000*totals.confirmed/matches)/10});
if(!extra&&(totals.confirmed<matches*.2||Object.keys(excluded).length||unknown)) process.exitCode=1;
