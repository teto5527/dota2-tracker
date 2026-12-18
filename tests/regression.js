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
  for(const file of ['core/state','core/helpers','storage/cache','domain/match','domain/comparison','domain/analysis','analytics/tempo']){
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

function tempoFixture(){
  const {context,run}=environment();
  const players=Array.from({length:10},(_,i)=>({
    rad:i<5,pos:i%5+1,hero:i+1,k:2,d:1,a:3,nw:5000,level:12,
    kda:{10:[1,1,1],20:[2,1,3]},g:Array(21).fill(3000),x:Array(21).fill(2850)
  }));
  context.row={rad:false,m:{src:"replay",parsed:true,dur:1800,players}};
  return {players,run};
}

test('latest 50 include pending matches and preserve original order',()=>{
  const {run}=environment();
  assert.equal(run('var rows=Array.from({length:60},(_,start)=>({start}));tempoRows(rows).length'),50);
  assert.equal(run('tempoRows(rows)[49].start'),10);
  assert.equal(run('rows[0].start'),0);
});
test('position pairs follow the selected team, snapshot stats never borrow final KDA',()=>{
  const {run,players}=tempoFixture();
  players[5].a=20;
  const p=run('tempoFrame(row,10).pairs[0].ally');
  assert.equal(p.player.hero,6);
  assert.equal(p.level,6);
  assert.equal(p.a,1);
  assert.equal(run('tempoFrame(row,ALL).pairs[0].ally.a'),20);
});
test('leader must clearly beat second place and can switch teams',()=>{
  const {run,players}=tempoFixture();
  assert.equal(run('tempoFrame(row,10).leader'),undefined);
  players[5].kda[10]=[6,0,5];
  players[0].kda[20]=[9,0,8];
  assert.equal(run('tempoFrame(row,10).leader.player.hero'),6);
  assert.equal(run('tempoFrame(row,20).leader.player.hero'),1);
  players[6].kda[10]=[6,0,5];
  assert.equal(run('tempoFrame(row,10).leader'),undefined);
});
test('short, incomplete and unparsed matches never produce false leaders',()=>{
  const {run,players}=tempoFixture();
  players[5].kda[10]=[6,0,5];
  players[2].g=[];
  assert.equal(run('tempoFrame(row,10).leader'),undefined);
  assert.equal(run('row.m.dur=900;tempoFrame(row,20).pairs.length'),0);
  assert.equal(run('row.m.parsed=false;tempoFrame(row,ALL).pairs.length'),0);
});
test('absent assists are not counted as zero and missing kills block leadership',()=>{
  const {run,players}=tempoFixture();
  players[5].kda[10]=[6,0,5];
  delete players[1].kda;
  assert.equal(run('tempoFrame(row,10).pairs[1].enemy.a'),undefined);
  assert.equal(run('tempoFrame(row,10).leader'),undefined);
});
