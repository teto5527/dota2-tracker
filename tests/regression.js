const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function environment(){
  const context = vm.createContext({setTimeout, console, document:{addEventListener(){}},
    localStorage:{setItem(){},getItem(){return null}}, setStatus(){}});
  context.window = context;
  const run = source => vm.runInContext(source, context);
  for(const file of ['core/state','core/helpers','storage/cache','domain/match','domain/comparison','domain/analysis']){
    run(read('src/'+file+'.js'));
  }
  const backup = read('src/storage/backup.js');
  run(backup.slice(backup.indexOf('function validBackup'),backup.indexOf('async function importData')));
  return {context, run};
}

function fixture(){
  const {context,run} = environment();
  context.match = {dur:1800,players:[true,false].map((rad,i)=>({
    rad,pos:1,lane:2,g:Array(21).fill(i?3000:6000),x:[],nw:9000,gpm:i?500:700
  }))};
  return {players:context.match.players,run};
}

test('missing gold cannot win a lane or position',()=>{
  const {players,run}=fixture();
  players[1].g=[];
  assert.equal(run('laneCompare(match,true,2,10).verdict'),null);
  assert.equal(run('posCompare(match,true,20)[1].verdict'),null);
});
test('short games do not participate at 20 minutes',()=>{
  const {run}=fixture();
  assert.equal(run('match.dur=900;posCompare(match,true,20)[1].verdict'),null);
  assert.equal(run('laneCompare(match,true,2,10).verdict'),'stomp');
});
test('distinguish a real zero from a missing observation',()=>{
  const {run}=fixture();
  assert.equal(run('sampleAt(match,[0],0)'),0);
  assert.equal(run('sampleAt(match,[0],1)'),null);
});
test('one missing XP series uses gold alone',()=>{
  const {players,run}=fixture();
  players[1].x=Array(21).fill(9000);
  assert.equal(run('posCompare(match,true,20)[1].verdict'),'stomp');
  assert.equal(run('laneCompare(match,true,2,10).xdiff'),null);
});
test('end game uses net worth regardless of GPM',()=>{
  const {run}=fixture();
  assert.equal(run('posCompare(match,true,ALL)[1].verdict'),'draw');
});
test('write failure preserves migration source',async()=>{
  const {context,run}=environment();
  let removed=false;
  context.localStorage={getItem:()=> '{"1":{"start":1}}',removeItem(){removed=true}};
  context.console={warn(){}};
  run('function request(){const rq={result:[]};Promise.resolve().then(()=>rq.onsuccess());return rq} idbOpen=async()=>({transaction:(_,mode)=>{if(mode)throw Error("quota");return {objectStore:()=>({getAllKeys:request,getAll:request})}}})');
  await run('initCache()');
  assert.equal(removed,false);
  assert.equal(run('cache[1].start'),1);
});
test('pending transaction cannot mark a newer object saved',async()=>{
  const {context,run}=environment();
  const writes=[];
  context.db={transaction(){
    const tx={objectStore:()=>({put(value){writes.push(value.start)}})};
    setImmediate(()=>tx.oncomplete());
    return tx;
  }};
  const first=run('idb=db;cache[1]={start:1};saveCache()');
  await Promise.resolve();
  assert.equal(writes.length,1);
  const second=run('cache[1]={start:2};saveCache()');
  assert.ok(await first);
  assert.ok(await second);
  assert.deepEqual(writes,[1,2]);
});
test('quota errors do not discard in-memory matches',async()=>{
  const {context,run}=environment();
  context.console={warn(){}};
  context.localStorage.setItem=()=>{throw Error('quota')};
  assert.equal(await run('cache[1]={start:1};saveCache()'),false);
  assert.equal(run('cache[1].start'),1);
});
test('malformed backup rejected before merge',()=>{
  const {run}=environment();
  assert.equal(run('validBackup({app:"dota2-tracker",matches:{1:{players:[{}]}}})'),false);
});
test('mock matches support analysis and backup round trip',async()=>{
  const {run,context}=environment();
  run(read('tests/mock.js'));
  const list=await run('fetch("/players/123456789/matches").then(r=>r.json())');
  assert.ok(list.length);
  let count=0;
  for(const row of list){
    context.row=row;
    context.raw=await run('fetch("/matches/"+row.match_id).then(r=>r.json())');
    if(!run('var m=slim(raw);m.parsed'))continue;
    count++;
    for(const minute of [10,20,99]){
      context.minute=minute;
      assert.ok(run('S.T=minute;cache[m.id]=m;analyse(rowFrom(row))'));
    }
  }
  assert.ok(count);
  assert.ok(run('validBackup(JSON.parse(JSON.stringify({app:"dota2-tracker",matches:cache})))'));
});
