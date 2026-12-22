// Compare identical source bytes, including the six local replay references.
const fs=require('node:fs'),path=require('node:path');
const {evaluateFile,withoutAggregate,model}=require('./evaluate');
const base=path.resolve(__dirname,'../../data/calibration');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const baseline='1.69.0-r22-67f7fbaf40de';

function compare(before,after,ablation){
  if(before.hash!==after.hash || before.id!==after.id || before.source!==after.source ||
     (ablation && ablation.id!==after.id))
    throw Error('Different inputs: '+after.id);
  const rows=[];
  for(const p of after.players){
    const old=before.players.find(q=>q.slot===p.slot);
    const alt=ablation?.players.find(q=>q.slot===p.slot);
    if(!old || old.hero!==p.hero || old.role!==p.role ||
       (ablation && (alt?.hero!==p.hero || alt.role!==p.role))) throw Error('Roster changed: '+after.id);
    const c=p.contribution;
    rows.push({id:after.id,source:after.source,slot:p.slot,hero:p.hero,role:p.role,
      before:old.score,after:p.score,withoutAggregate:alt?.score,
      won:p.won,losingMVPBefore:old.loserMvp,losingMVPAfter:p.loserMvp,
      pressureBefore:old.pressure,pressureAfter:p.pressure,
      stuns:c.stuns,aggregate:c.aggregate,controls:c.controlCount,openings:c.openings,
      keyOpenings:c.keyFights?.filter(x=>x.opened).length,
      keyFollowups:c.keyFights?.filter(x=>x.openerKnown && !x.opened).length,
      keyUnknown:c.keyFights?.filter(x=>!x.openerKnown).length});
  }
  return rows;
}

if(require.main===module){
  const frozen=read(path.join(base,'frozen-500.json'));
  const rows=[];
  function add(source,id){
    const file=path.join(base,source,id+'.json');
    const old=read(path.join(base,'ratings',baseline,source+'-'+id+'.json'));
    const current=evaluateFile(file,source);
    if(source==='opendota' && frozen[id][1]!==current.hash) throw Error('Sample drift: '+id);
    rows.push(...compare(old,current,source==='opendota'?withoutAggregate(read(file)):null));
  }
  for(const id of Object.keys(frozen)) add('opendota',id);
  for(const name of fs.readdirSync(path.join(base,'ratings',baseline))){
    const id=/^replay-(\d+)\.json$/.exec(name)?.[1];
    if(id) add('replay',id);
  }
  const out=path.join(base,'stratified',model);
  fs.mkdirSync(out,{recursive:true});
  const keys=Object.keys(rows[0]);
  fs.writeFileSync(path.join(out,'comparison.csv'),[keys.join(','),...rows.map(r=>keys.map(k=>r[k]).join(','))].join('\n')+'\n');
  const sample=rows.filter(r=>r.source==='opendota');
  for(let role=1;role<=5;role++){
    const group=sample.filter(r=>r.role===role);
    const count=k=>group.filter(r=>r[k]>=8).length;
    console.log({role,before:count('before'),after:count('after'),withoutAggregate:count('withoutAggregate')});
  }
}
module.exports={compare};
