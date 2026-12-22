// Node 22+. Run one process per replay to release the parser heap.
require('node:net').Socket.prototype.connect=()=>{throw Error('Offline parser')};
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const dir=path.join(root,'data/calibration/replay');
const file=process.argv[2];
const id=path.basename(file,'.dem');
if(!/^\d+$/.test(id)) throw Error('Expected <match_id>.dem');
const dest=path.join(dir,id+'.json');
if(fs.existsSync(dest)) process.exit(0);
const tpl=fs.readFileSync(path.join(root,'src/replay/import.js'),'utf8');
const marker='const WORKER_JS = `';
const src=tpl.slice(tpl.indexOf(marker)+marker.length,tpl.indexOf('`;\nlet demoWorker')).replace('${ROLE_MAX}','35');
globalThis.self={deadem:{dota2:require('../../vendor/deadem-dota2.min.js')},postMessage(){}};
const parseDemo=new Function(src+'\nreturn parseDemo;')();
(async()=>{
  const raw=await parseDemo(await fs.openAsBlob(file),()=>{});
  if(String(raw.matchId)!==id||raw.players.length!==10) throw Error('Invalid replay '+id);
  raw.info=[];
  raw.players=raw.players.map(({name,steam,coach,...p})=>p);
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(dest+'.part',JSON.stringify(raw));
  fs.renameSync(dest+'.part',dest);
  console.log('cached',id);
})().catch(e=>{console.error(id,e.message);process.exitCode=1});
