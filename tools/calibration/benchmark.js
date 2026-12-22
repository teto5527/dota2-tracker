// Offline, deliberately independent of the ranked-only calibration cohort.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const fixtures=['9158433684-od','9158433684','9157081621-od','9156961399-od'];
const versions={'1.51.0':'305f52930cacf1d2690ba1e040fd7b241238d1d4',
  '1.70.0':'2e8d3691126ee15a2546531cfb13c5363813db15'};
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');

function snapshot(version){
  const ref=versions[version];
  if(version && !ref) throw Error('Unknown baseline');
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
  const source=ref?f=>git('show',ref+':'+f):read;
  if(ref && source('VERSION').trim()!==version) throw Error('Version mismatch');
  const heroes=JSON.parse(source('src/consts.json')).h;
  const ctx=vm.createContext({heroKey:id=>heroes[id]?.[2]});
  const run=code=>vm.runInContext(code,ctx);
  for(const dir of ['src/domain','src/adapters','src/analytics']){
    const files=ref?git('ls-tree','--name-only',ref+':'+dir).trim().split(/\r?\n/):
      fs.readdirSync(path.join(root,dir));
    for(const f of files.sort()) if(f.endsWith('.js')) run(source(dir+'/'+f));
  }
  const rate=run(`(raw,od)=>{
    const m=od?adaptOpenDota(raw,heroKey):canonicalMatch(raw,"replay",heroKey);
    const ratings=rateMatch(m).players;
    return m.players.map(p=>{
      const r=ratings.find(x=>x.slot===p.slot);
      const phases=r.evidence.phases;
      return [p.heroKey,p.slot,p.pos,r.overall,...[0,1,2,3].map(i=>phases.find(x=>x.i===i)?.rating??null)];
    });
  }`);
  return Object.fromEntries(fixtures.map(key=>{
    const text=read('tests/fixtures/'+key+'.json'),raw=JSON.parse(text);
    const rows=rate(raw,key.endsWith('-od'));
    if(String(raw.match_id??raw.id)!==key.split('-')[0] || rows.length!==10 ||
       new Set(rows.map(x=>x[0])).size!==10 || rows.some(x=>!x[0] || !Number.isFinite(x[3])))
      throw Error('Invalid fixture '+key);
    return [key,{hash:createHash('sha256').update(text).digest('hex'),rows}];
  }));
}

// Provisional review labels, never consumed by the production scorer.
function evaluate(key,sample,reference){
  const {rows}=sample;
  if(sample.hash!==reference.hash || rows.length!==10 || reference.rows.some(([hero,slot,role])=>
    !rows.some(r=>r[0]===hero && r[1]===slot && r[2]===role)))
    throw Error('Input or role drift: '+key);
  const row=name=>rows.find(r=>r[0]===name);
  const score=(name,index=3)=>{
    const value=row(name)[index];
    if(!Number.isFinite(value)) throw Error('Missing evidence: '+key+' '+name);
    return value;
  };
  const topTwo=name=>rows.filter(r=>(r[1]<128)===(row(name)[1]<128) && r[3]>score(name)).length<2;
  if(key.startsWith('9158433684')) return {
    'Spectre ahead at 10':score('spectre',4)>score('luna',4),
    'Spectre ahead in 10-20':score('spectre',5)>score('luna',5),
    'Luna ahead overall':score('luna')>score('spectre'),
    'Shaman team top two':topTwo('shadow_shaman'),
    'Rubick team top two':topTwo('rubick')
  };
  if(key==='9157081621-od') return {
    'Viper above Alchemist':score('viper')>score('alchemist'),
    'Viper above Oracle':score('viper')>score('oracle'),
    'Dazzle below Viper':score('dazzle')<score('viper')
  };
  if(key==='9156961399-od') return {
    'Batrider above Ogre':score('batrider')>score('ogre_magi'),
    'Anti-Mage above Ogre':score('antimage')>score('ogre_magi')
  };
  throw Error('Unlabelled fixture: '+key);
}

function report(current){
  const baselines=require('./baselines.json');
  const checks=[],scores=[];
  for(const key of fixtures){
    const ref=baselines['1.70.0'][key],old=baselines['1.51.0'][key];
    const a=evaluate(key,old,ref),b=evaluate(key,ref,ref),c=evaluate(key,current[key],ref);
    for(const label of Object.keys(c)){
      const status=c[label]?(b[label]?'pass':'improved'):(b[label]?'regression':'open');
      checks.push({key,label,legacy:a[label],baseline:b[label],current:c[label],status});
    }
    for(const [hero,,,value,...phases] of current[key].rows){
      const prior=set=>set.rows.find(r=>r[0]===hero)[3]/10;
      scores.push({key,hero,legacy:prior(old),baseline:prior(ref),current:value/10,
        phases:phases.map(n=>n==null?null:n/10)});
    }
  }
  return {checks,scores};
}

if(require.main===module){
  const result=report(snapshot());
  if(process.argv.includes('--json')) console.log(JSON.stringify(result,null,2));
  else {
    console.table(result.checks);
    console.table(result.scores.filter(r=>r.legacy!==r.current || r.baseline!==r.current));
  }
  if(result.checks.some(c=>c.status==='regression')) process.exitCode=1;
}
module.exports={snapshot,versions,fixtures,evaluate,report};
