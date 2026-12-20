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
  for(const file of ['domain/rules','core/state','core/helpers','storage/cache','domain/positions','domain/model',
    'domain/match','domain/comparison','domain/analysis','adapters/opendota','adapters/stratz',
    'adapters/replay','ui/status','app/matches','analytics/roles','analytics/tempo','analytics/ratings']){
    run(read('src/'+file+'.js'));
  }
  context.setStatus = ()=>{};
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
    kda:{10:[1,1,1],20:[2,1,3]},g:Array.from({length:21},(_,t)=>300*t),x:Array.from({length:21},(_,t)=>285*t)
  }));
  context.row={rad:false,m:{src:"replay",parsed:true,dur:1800,players}};
  return {players,run,context};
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
  players[5].kda[20]=[6,1,5];
  players[0].kda[20]=[9,1,8];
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

test('second period ranks new growth, excluding earlier kills and most cumulative gold',()=>{
  const {run,players}=tempoFixture();
  players[0].g[10]=9000;
  players[0].g[20]=11000;
  players[1].g[20]=10000;
  players[1].x[20]=9850;
  const f=run('tempoFrame(row,20)');
  assert.equal(f.leader.player.hero,2);
  assert.equal(f.leader.window.gpm,700);
  assert.equal(f.leader.window.xpm,700);
  assert.equal(f.leader.window.k,1);
});
test('zero deaths and killing heroes from other lanes win otherwise equal windows',()=>{
  const {run,players}=tempoFixture();
  players.forEach((p,i)=>{
    p.heroKey='h'+i;
    p.lane=i===6?2:1;
    p.kda[10]=[0,0,0];
    p.kda[20]=[0,0,0];
    p.kl=[];
  });
  for(const i of [0,1,2]){
    players[i].kda[20]=[3,i===2?1:0,0];
    players[i].kl=[600,601,800,1200].map(t=>[t,'npc_dota_hero_h'+(i===0?5:6)]);
  }
  const f=run('tempoFrame(row,20)');
  assert.equal(f.crossKnown,true);
  assert.equal(f.leader.player.hero,2);
  assert.equal(f.leader.window.cross,3);
  assert.equal(f.pairs[0].enemy.window.cross,0);
  assert.ok(f.leader.window.score>f.pairs[2].enemy.window.score);
  players[1].kl[1][1]=null;
  assert.equal(run('tempoFrame(row,20).crossKnown'),false);
});
test('full game compares reported rates and incomplete legacy logs disable cross-lane scoring',()=>{
  const {run,players}=tempoFixture();
  players.forEach((p,i)=>{p.gpm=i===8?790:410;p.xpm=i===8?860:390;});
  const f=run('tempoFrame(row,ALL)');
  assert.equal(f.leader.player.hero,9);
  assert.equal(f.crossKnown,false);
  assert.equal(f.best.xpm,860);
});
test('missing samples or backwards cumulative deaths do not manufacture an advantage',()=>{
  const {run,players}=tempoFixture();
  players[1].kda[20]=[12,0,9];
  assert.equal(run('tempoFrame(row,20).note'),'数据不足');
  players[1].kda[20]=[12,1,9];
  players[2].x[10]=null;
  assert.equal(run('tempoFrame(row,20).note'),'数据不足');
});

test('Gank credit for a support with no last hit, excluding own lane and duplicate events',()=>{
  const {players,run}=tempoFixture();
  players.forEach((p,i)=>{
    p.slot=i<5?i:128+i-5;
    p.lane=i===6?2:1;
    p.heroKey='h'+i;
    p.kl=[];
    p.kda[10]=[0,0,0];
    p.kda[20]=[0,0,0];
  });
  const support=players[4];
  support.kda[20]=[0,0,2];
  support.assistLog=[[600,129],[601,129],[601,129],[800,128],[1201,129]];
  const f=run('tempoFrame(row,20)');
  const w=f.pairs[4].enemy.window;
  assert.equal(w.gankKills,0);
  assert.equal(w.gankAssists,1);
  assert.equal(w.cross,1);
  assert.equal(w.partial,false);
  assert.ok(w.score>f.pairs[0].enemy.window.score);
  support.kl=[[601,'npc_dota_hero_h6']];
  support.kda[20]=[1,0,1];
  assert.equal(run('tempoFrame(row,20).pairs[4].enemy.window.cross'),1);
});
test('ordinary assists without victims never count as Ganks',()=>{
  const {players,run}=tempoFixture();
  players[3].kda[10]=[0,0,9];
  const w=run('tempoFrame(row,10).pairs[3].enemy.window');
  assert.equal(w.gankAssists,null);
  assert.equal(w.partial,true);
  assert.equal(w.cross,0);
});
test('Replay adapter rejects ambiguous, own and repeated kill matches',()=>{
  const {context,run}=environment();
  context.replay={matchId:1,dur:1800,players:[0,1,2,3].map(pid=>({
    pid,team:pid<2?2:3,slot:pid%2,hero:pid+1,pos:{mid:4},
    assistWindows:pid===0?[[99,100],[99,100],[199,200],[299,300]]:[]
  })),kills:[[99.5,1,2],[199.2,1,2],[199.7,1,3],[299.4,0,2]]};
  const log=run('adaptReplay(replay,null,null,{lastModified:1000},id=>"h"+id,()=>0).players[0].assistLog');
  assert.equal(JSON.stringify(log),'[[99.5,128]]');
});

function pressureFixture(){
  const {players,run}=tempoFixture();
  players[0].kda[10]=[0,3,0];
  players[0].g[10]=1600;
  players[0].x[10]=1500;
  players[5].kda[10]=[4,0,0];
  return {players,run};
}
test('pressure requires a dominant counterpart, low growth, repeated deaths and zero participation',()=>{
  const {players,run}=pressureFixture();
  const pick=run('tempoFrame(row,10).pressure');
  assert.equal(pick.entry.player.hero,1);
  assert.equal(pick.rival.player.hero,6);
  assert.equal(pick.provisional,false);
  for(const stats of [[0,3,1],[1,3,0],[0,1,0]]){
    players[0].kda[10]=stats;
    assert.equal(run('tempoFrame(row,10).pressure'),undefined);
  }
  players[0].kda[10]=[0,3,0];
  players[5].kda[10]=[1,0,1];
  assert.equal(run('tempoFrame(row,10).pressure'),undefined);
  players[5].kda[10]=[5,0,1];
  players[0].x[10]=2750;
  assert.equal(run('tempoFrame(row,10).pressure'),undefined);
  players[0].x[10]=1500;
  players[5].g[10]=1700;
  assert.equal(run('tempoFrame(row,10).pressure'),undefined);
});
test('unknown assists are provisional, prior kills and assists do not protect the second window',()=>{
  const {players,run}=pressureFixture();
  players[0].kda[10]=[0,3];
  assert.equal(run('tempoFrame(row,10).pressure.provisional'),true);
  players[0].kda[10]=[2,0,3];
  players[0].kda[20]=[2,3,3];
  players[0].g[20]=3100;players[0].x[20]=3000;
  players[5].kda[20]=[7,0,1];
  assert.equal(run('tempoFrame(row,20).pressure.entry.player.hero'),1);
  players[0].kda[20][2]++;
  assert.equal(run('tempoFrame(row,20).pressure'),undefined);
});
test('full game pressure scales by match duration',()=>{
  const {players,run}=pressureFixture();
  for(const p of players){p.gpm=450;p.xpm=500;}
  Object.assign(players[0],{gpm:210,xpm:220,k:0,a:0,d:5});
  players[5].k=8;
  assert.equal(run('tempoFrame(row,ALL).pressure'),undefined);
  players[0].d=6;
  assert.equal(run('tempoFrame(row,ALL).pressure.entry.player.hero'),1);
});

function sustainedFixture(){
  const {players,run,context}=tempoFixture();
  context.row.win=false; // Radiant wins, viewed from Dire.
  for(const p of players){
    Object.assign(p,{gpm:450,xpm:490,k:3,d:2,a:8});
    p.kda[10]=[1,1,1];p.kda[20]=[2,2,2];
  }
  const weak=players[0], rival=players[5];
  weak.g[10]=weak.x[10]=1300;
  weak.g[20]=weak.x[20]=2800;
  weak.kda[10]=[0,3,0];weak.kda[20]=[0,4,1];
  Object.assign(weak,{k:1,d:5,a:18,gpm:420,xpm:480});
  rival.kda[10]=[4,0,0];rival.kda[20]=[8,0,1];
  Object.assign(rival,{k:9,d:6});
  Object.assign(players[1],{k:12,d:3});
  return {players,run,context};
}
test('winning and late teamfight assists do not erase sustained early pressure',()=>{
  const {players,run,context}=sustainedFixture();
  const pick=run('tempoFrame(row,ALL).pressure');
  assert.equal(pick.entry.player.hero,1);
  assert.equal(pick.teammate.late.k,10);
  assert.equal(pick.provisional,false);
  context.row.win=true;
  players[0].a=30;
  assert.equal(run('tempoFrame(row,ALL).pressure.entry.player.hero'),1);
});
test('a personal recovery, a quiet opponent or no teammate evidence prevents sustained attribution',()=>{
  for(const mutate of [
    ps=>{ps[0].k=6;},
    ps=>{ps[5].kda[20]=[5,0,1];},
    ps=>{ps[1].k=3;},
    ps=>{ps[0].kda[20]=[0,4,6];},
    ps=>{ps[0].g[10]=null;}
  ]){
    const {players,run}=sustainedFixture();
    mutate(players);
    assert.equal(run('tempoFrame(row,ALL).pressure'),undefined);
  }
});
test('missing early assists keep the full-game call provisional',()=>{
  const {players,run}=sustainedFixture();
  players[0].kda[10]=[0,3];
  assert.equal(run('tempoFrame(row,ALL).pressure.provisional'),true);
});

function roleFixture(){
  const f=tempoFixture();
  f.players.forEach((p,i)=>{
    p.lane=[1,2,3,3,1,3,2,1,1,3][i];
    p.gpm=400;p.xpm=450;p.hd=10000;p.td=1000;
    p.kda[20]=[2,2,2];p.d=3;
  });
  return f;
}

test('five shares a strong carry lane only when actually on the same lane',()=>{
  const {players,run}=roleFixture();
  const score=()=>run('tempoFrame(row,10).pairs[4].enemy.role');
  players[4].kda[10]=[0,3,4];
  const before=score();
  players[0].g[10]=5500;players[0].x[10]=4900;players[0].kda[10]=[4,0,0];
  const after=score();
  assert.ok(after.shared>0 && after.performance>before.performance);
  players[4].lane=3;
  assert.equal(score().shared,0);
});

test('passive supports cannot be blamed for low farm and no mid-game kills',()=>{
  for(const index of [3,4]){
    const {players,run}=roleFixture();
    players[index].kda[20]=[1,6,1];
    players[index].g[20]=3500;players[index].x[20]=3300;
    players[index+5].kda[20]=[7,1,1];
    assert.equal(run('tempoFrame(row,20).pressure'),undefined);
  }
});

test('snowballing mid punished even when the losing mid accumulates assists and wins',()=>{
  const {players,run}=roleFixture();
  const me=players[1], enemy=players[6];
  me.g[10]=1300;me.x[10]=1100;me.g[20]=2900;me.x[20]=2700;
  me.kda[10]=[0,2,0];me.kda[20]=[0,4,1];
  Object.assign(me,{k:4,d:8,a:15,gpm:330,xpm:340});
  enemy.kda[10]=[3,0,0];enemy.kda[20]=[10,0,4];
  Object.assign(enemy,{k:21,d:2,a:14,gpm:740,xpm:820});
  const mid=run('tempoFrame(row,20)');
  assert.ok(mid.pairs[1].enemy.role.penalty>=28);
  assert.equal(mid.pressure.entry.player.hero,2);
  assert.equal(run('tempoFrame(row,ALL).pressure.entry.player.hero'),2);
  me.kda[20]=[3,2,6];
  assert.ok(run('tempoFrame(row,20).pairs[1].enemy.role.penalty')<28);
  assert.equal(run('tempoFrame(row,20).pressure'),undefined);
});

test('a mid with a strong opponent but no prior lane deficit receives no snowball penalty',()=>{
  const {players,run}=roleFixture();
  players[6].kda[20]=[10,1,1];
  assert.equal(run('tempoFrame(row,20).pairs[1].enemy.role.penalty'),0);
});

test('offlane and four benefit from suppressing enemy carry, even without a rotation',()=>{
  const {players,run}=roleFixture();
  const early=()=>run('tempoFrame(row,10).pairs');
  const before=early();
  players[5].g[10]=1300;players[5].x[10]=1400;
  const after=early();
  for(const i of [2,3]) assert.ok(after[i].enemy.role.performance>before[i].enemy.role.performance);
});
test('damage conversion affects carry and only final data is used for final scores',()=>{
  const {players,run}=roleFixture();
  const score=t=>run('tempoFrame(row,'+t+').pairs[0].enemy.role.performance');
  const before=[score(10),score(99)];
  players[0].hd=60000;players[0].td=9000;
  assert.equal(score(10),before[0]);
  assert.ok(score(99)>before[1]);
});
test('responsibility requires 70 and an eight point lead',()=>{
  const {run}=roleFixture();
  assert.equal(run('selectResponsibility([{responsibility:69}]).pressure'),undefined);
  assert.equal(run('selectResponsibility([{responsibility:82},{responsibility:75}]).pressure'),undefined);
  assert.equal(run('selectResponsibility([{responsibility:82},{responsibility:74}]).pressure.responsibility'),82);
});

test('support credit is not based on proximity alone for the accolade',()=>{
  const {players,run}=roleFixture();
  players[0].g[10]=5600;players[0].x[10]=5400;players[0].kda[10]=[5,0,0];
  players[4].kda[10]=[0,2,0];
  assert.equal(run('tempoFrame(row,10).helper?.player.hero'),undefined);
  players[4].kda[10]=[0,2,4];
  assert.equal(run('tempoFrame(row,10).helper.player.hero'),5);
});
test('late phases use 35 minute evidence only when present',()=>{
  const {players,run,context}=roleFixture();
  context.row.m.dur=2400;
  const stages=()=>run('tempoFrame(row,ALL).pairs[0].enemy.role.phases.map(x=>x.i).join()');
  assert.equal(stages(),'0,1');
  for(const p of players){
    p.g[35]=12000;p.x[35]=13500;p.kda[35]=[3,3,3];
    p.k=5;p.d=4;
  }
  assert.equal(stages(),'0,1,2,3');
});
test('late carry with high resource conversion qualifies for dominator',()=>{
  const {players,run}=roleFixture();
  Object.assign(players[0],{hd:75000,td:8000,k:12,d:2,gpm:750,xpm:800});
  assert.equal(run('tempoFrame(row,ALL).dominator.player.hero'),1);
  assert.equal(run('tempoFrame(row,20).dominator'),undefined);
});

// Captured public match. No account IDs, chat, player names or result-specific
// code paths in production. Keep event attribution tests separate from awards.
function realFixture(){
  const {run,context}=environment();
  context.payload=JSON.parse(read('tests/fixtures/9151153252.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run('const real=adaptOpenDota(payload,id=>names[id][2]);const game={m:real,rad:false,slot:128,win:false}');
  return run;
}
test('9151153252: two rotations only partly offset a nine-kill enemy mid',()=>{
  const run=realFixture();
  const mid=run('tempoFrame(game,20)'), full=run('tempoFrame(game,ALL)');
  const tiny=mid.pairs[1].ally;
  assert.equal(tiny.player.hero,19);
  assert.equal(tiny.window.cross,2);
  assert.equal(mid.pairs[1].enemy.window.k,9);
  assert.equal(mid.leader.player.hero,7);
  assert.equal(tiny.role.midCase.counter,5);
  assert.equal(tiny.role.midCase.streak,10);
  assert.equal(full.pairs[1].ally.role.midCase.streak,20);
  assert.equal(full.pressure.entry.player.hero,19);
  assert.equal(full.pressure.provisional,true);
  assert.equal(full.helper.player.hero,74);
  assert.equal(full.dominator.player.hero,7);
  assert.equal(run('game.win=true;game.rad=true;tempoFrame(game,ALL).pressure.entry.player.hero'),19);
});
test('9151153252: 6 of 7 PA deaths to the same mid, incomplete log removes relief',()=>{
  const run=realFixture();
  const source=run('tempoFrame(game,ALL).pairs[0].ally.role.source');
  assert.equal(source.hero,7);
  assert.equal(source.count,6);
  assert.equal(source.deaths,7);
  assert.equal(source.relief,10);
  assert.equal(run('real.players.find(p=>p.hero===7).kl.pop();tempoFrame(game,ALL).pairs[0].ally.role.source'),null);
});
test('9151153252: late kills, not cumulative leadership alone, sustain the extra penalty',()=>{
  const run=realFixture();
  run('const es=real.players.find(p=>p.hero===7);es.kl=es.kl.filter(([t])=>t<=1200);es.k=es.kl.length');
  assert.equal(run('tempoFrame(game,ALL).pairs[1].ally.role.midCase.continued'),false);
  assert.equal(run('tempoFrame(game,ALL).pairs[1].ally.role.midCase.streak'),10);
});
test('support bonus needs both participation and survival',()=>{
  const run=realFixture();
  assert.equal(run('tempoFrame(game,ALL).pairs[3].enemy.role.teamwork'),5);
  assert.equal(run('real.players.find(p=>p.hero===74).d=12;tempoFrame(game,ALL).pairs[3].enemy.role.teamwork'),0);
});

function comebackFixture(){
  const {run,context}=environment();
  context.payload=JSON.parse(read('tests/fixtures/9147270603.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run('const real=adaptOpenDota(payload,id=>names[id][2]), game={m:real,rad:false,slot:129,win:true}');
  return run;
}
test('9147270603: a close lane can collapse in midgame without deciding the final award',()=>{
  const run=comebackFixture();
  const mid=run('tempoFrame(game,20)');
  assert.equal(mid.pressure.entry.player.hero,14);
  assert.equal(mid.pressure.entry.role.midCase.collapse,true);
  assert.equal(mid.pressure.provisional,true);
  assert.equal(mid.leader.player.hero,74);
  assert.equal(run('tempoFrame(game,ALL).pressure'),undefined);
  assert.equal(run('real.players.forEach(p=>p.lane=0);tempoFrame(game,20).pressure'),undefined);
});
test('9147270603: personal comeback credit and battle score do not depend on victory',()=>{
  const run=comebackFixture();
  for(const win of [true,false]){
    const f=run('game.win=real.rw='+win+';tempoFrame(game,ALL)');
    assert.equal(f.dominator.player.hero,44);
    assert.equal(f.helper.player.hero,5);
    const c=f.dominator.role.comeback;
    assert.equal(c.kills,8);
    assert.equal(c.shutdowns,2);
    assert.equal(c.bonus,12);
  }
  assert.equal(run('real.ga=[];tempoFrame(game,ALL).pairs[0].ally.role.comeback'),null);
});
test('9147270603: non-overlapping windows reconcile kills and deaths across both teams',()=>{
  const run=comebackFixture();
  const frames=run('[10,20,35,LATE,ALL].map(t=>tempoFrame(game,t))');
  assert.equal(frames[3].leader.player.hero,44);
  assert.equal(frames[3].leader.window.k,18);
  for(const e of frames[4].ranked){
    for(const key of ['k','d']){
      const sum=frames.slice(0,4).reduce((n,f)=>n+f.ranked.find(x=>x.player===e.player).window[key],0);
      assert.equal(sum,e.window[key]);
    }
  }
  assert.equal(run('real.dur=2100;tempoFrame(game,LATE).pairs.length'),0);
});
test('comeback uses pre-kill snapshots and a complete log',()=>{
  const {run}=environment();
  run('const p={hasKills:true,k:1,rad:true,kl:[[1260,"x"]]}, m={ga:[]};m.ga[20]=-3000;m.ga[21]=500');
  assert.equal(run('comebackImpact(m,p).bonus'),1);
  assert.equal(run('p.rad=false;comebackImpact(m,p).bonus'),0);
  assert.equal(run('p.k=2;comebackImpact(m,p)'),null);
});

function replayFixture(){
  const {run,context}=environment();
  context.demo=JSON.parse(read('tests/fixtures/9147168490.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run('const m=adaptReplay(demo,null,null,{lastModified:0},id=>names[id][2],()=>0), game={m,rad:false,slot:131}');
  return run;
}

test('reconcile kill counters without dropping deaths or guessing between simultaneous targets',()=>{
  const source=read('src/replay/import.js');
  const reconcile=vm.runInNewContext('('+source.slice(source.indexOf('function reconcileKills('),
    source.indexOf('async function parseDemo('))+')');
  const players=[{pid:0,team:2,k:1},{pid:1,team:3,k:0},{pid:2,team:3,k:0}];
  const events=[[11.5,0,1],[13.5,0,2]];
  const states=new Map([[0,{killWindows:[[13,14,1]]}]]);
  reconcile(events,players,states);
  assert.deepEqual(events,[[11.5,null,1],[13.5,0,2]]);
  const ambiguous=[[13.3,0,1],[13.5,0,2]];
  reconcile(ambiguous,players,states);
  assert.deepEqual(ambiguous,[[13.3,null,1],[13.5,null,2]]);
  const unchanged=[[2,0,1]];
  reconcile(unchanged,players,states);
  assert.equal(unchanged[0][1],0);
});

test('9147168490: preserve both uncredited deaths without personal kill credit',()=>{
  const run=replayFixture();
  assert.equal(run('m.players.reduce((n,p)=>n+p.dl.length,0)'),52);
  assert.equal(run('m.players.reduce((n,p)=>n+p.kl.length,0)'),50);
  assert.ok(run('m.players.every(p=>p.kl.length===p.k && p.dl.length===p.d)'));
});

test('9147168490: repeated lane kills count even without an early global leader',()=>{
  const run=replayFixture();
  assert.equal(run('tempoFrame(game,10).leader'),undefined);
  const mid=run('tempoFrame(game,20)'), full=run('tempoFrame(game,ALL)');
  assert.equal(mid.pressure.entry.player.hero,75);
  assert.equal(mid.pressure.entry.role.midCase.streak,10);
  assert.equal(full.pressure.entry.player.hero,75);
  assert.equal(full.pressure.entry.role.midCase.laneKills,3);
  assert.equal(full.pressure.entry.role.midCase.streak,20);
  assert.equal(full.dominator.player.hero,13);
  assert.equal(full.helper.player.hero,26);
  assert.equal(run('m.players.find(p=>p.hero===13).kl.pop();tempoFrame(game,ALL).pairs[1].ally.role.midCase.streak'),0);
});

test('carry pressure needs sustained deficit and limited team push evidence',()=>{
  const run=replayFixture();
  const carry=()=>run('tempoFrame(game,ALL).pairs[0].ally.role.carry');
  assert.equal(carry().limited,true);
  run('m.players[0].td=null');
  assert.equal(carry().limited,false);
  run('m.players[0].td=3000; m.ga.fill(0); m.ga.fill(5000,20,24)');
  assert.equal(carry().underPressure,false);
  run('m.ga.fill(-5000)');
  assert.equal(carry().underPressure,false);
});

test('position UI hides unreachable phases, hides breakdowns and avoids repeating cumulative KDA',()=>{
  const run=replayFixture();
  run(read('src/ui/labels.js'));
  run(read('src/ui/components.js'));
  run(read('src/ui/review.js'));
  run(read('src/analytics/attribution.js'));
  run(read('src/ui/attribution.js'));
  run('document.getElementById=()=>({value:1,addEventListener(){}})');
  run(read('src/ui/coach.js'));
  run(read('src/ui/positions.js').split('function changeTempoMatch')[0]);
  run('Object.assign(game,{id:m.id,hero:6,dur:m.dur,start:1});m.players[0].name="<unsafe>";S.tempoPeriod=null');
  for(const t of [10,20,35,99]){
    const html=run('S.T='+t+';posHtml([game])');
    assert.equal((html.match(/data-t="/g)||[]).length,4);
    assert.equal((html.match(/<details class="duel-more" data-fold="duel-/g)||[]).length,5);
    assert.equal((html.match(/class="window-kda"/g)||[]).length,t===10||t===99?0:10);
    assert.ok(!html.includes('<unsafe>'));
    assert.match(html,/&lt;unsafe&gt;/);
    assert.doesNotMatch(html,/undefined|NaN/);
  }
  const fallback=run('S.tempoPeriod=LATE;posHtml([game])');
  assert.doesNotMatch(fallback,/data-t="-1"/);
  assert.match(fallback,/data-t="99"[^>]*aria-pressed="true"/);
});

test('compact parse summary keeps failures visible and source details expandable',()=>{
  const {run}=environment();
  run(read('src/ui/loading.js'));
  run('const REPLAY_DAYS=14; function parseCounts(){return {done:1,wait:1,bad:1,loading:0,expired:0,none:0}}');
  const banner=run('S.rows=[{m:{src:"replay"}},{},{}];S.szErr="<offline>";parseBanner()');
  assert.match(banner,/<summary>.*排队 1.*失败 1.*<\/summary>/);
  assert.match(banner,/本地录像 1/);
  assert.ok(banner.indexOf('&lt;offline&gt;')>banner.indexOf('</details>'));
  const panel=run('S.imp=[];importHtml()');
  assert.ok(panel.indexOf('data-import=')>=0 && panel.indexOf('data-import=')<panel.indexOf('<details'));
  assert.match(panel,/仅本机解析/);
});

test('shared UI components escape labels and keep loading placeholders out of the accessibility tree',()=>{
  const {run}=environment();
  run(read('src/ui/components.js'));
  run(read('src/ui/loading.js'));
  const hint=run('metricHelp("sample","<name>","<input>")');
  assert.match(hint,/aria-describedby="hint-sample"/);
  assert.match(hint,/role="tooltip" id="hint-sample" hidden/);
  assert.doesNotMatch(hint,/<name>|<input>/);
  const loading=run('S.acc="<player>";loadingHtml()');
  assert.match(loading,/role="status"/);
  assert.match(loading,/class="skeleton" aria-hidden="true"/);
  assert.match(loading,/&lt;player&gt;/);
});

test('comparison bars never inherit the position badge class',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js').split('function rankHtml')[0]);
  assert.match(run('posB(1)'),/pos-badge/);
  const maps=read('src/ui/maps.js');
  run(maps.slice(maps.indexOf('function tug('),maps.indexOf('const rel =')));
  assert.doesNotMatch(run('tug(0,1)+mini(.01,1)'),/pos-badge/);
});

test('review uses our gold perspective and never infers a reversal across a gap',()=>{
  const run=replayFixture();
  run(read('src/ui/review.js'));
  const result=run('reviewSeries({rad:false,m:{dur:360,players:[],ga:[100,50,0,-5,null,88,120]}},[{}, {}, {}, {}])');
  assert.equal(result.high,5);
  assert.equal(result.low,-120);
  assert.equal(result.values[4],null);
  assert.deepEqual(Array.from(result.events.filter(e=>e.label.includes('反超')),e=>e.minute),[3]);
  assert.equal(run('reviewGraph({m:{parsed:true,dur:120,players:[]}},[{},{},{},{}],99)'),'');
});

test('review distinguishes an unknown winner from a Dire victory',()=>{
  const run=replayFixture();
  run(read('src/ui/review.js'));
  run('const withoutWinner=adaptReplay({...demo,winner:0},null,null,{lastModified:0},id=>names[id][2],()=>0)');
  assert.equal(run('withoutWinner.winnerKnown'),false);
  assert.match(run('reviewHeader({m:withoutWinner},{})'),/胜负未知/);
  assert.match(run('reviewHeader({m:{...m,winnerKnown:true,rw:false,radiantScore:0,direScore:2}},{})'),/夜魇胜.*终场比分/);
});

test('risk bars share a scale and separate costs from mitigation',()=>{
  const run=replayFixture();
  run(read('src/ui/review.js'));
  const html=run('responsibilityBars({components:[20,0,0,0,0,-10],responsibility:10},40)');
  assert.match(html,/class="cost" style="--points:25%"/);
  assert.match(html,/class="credit" style="--points:12.5%"/);
});

test('responsibility breakdown reproduces each displayed score',()=>{
  const run=replayFixture();
  for(const t of [10,20,35,99]){
    const players=run('tempoFrame(game,'+t+').ranked');
    assert.equal(players.length,10);
    for(const {role} of players){
      const total=role.components.reduce((a,b)=>a+b,0);
      assert.equal(role.responsibility,Math.round(Math.min(100,Math.max(0,total))));
    }
  }
});

test('overview shows newest five filtered games and routes missing data to the match list',()=>{
  const {run}=environment();
  run(read('src/ui/matchList.js'));
  run('const rows=Array.from({length:7},(_,i)=>({id:i+1,start:i,hero:1,dur:1800,k:2,d:1,a:3,win:true,m:{parsed:i!==5}}))');
  const html=run('recentGames(rows)');
  assert.deepEqual([...html.matchAll(/data-(?:review|locate)="(\d+)"/g)].map(m=>m[1]),['7','6','5','4','3']);
  assert.match(html,/data-locate="6"/);
  assert.match(html,/data-review="7"/);
  assert.equal(run('recentGames([])'),'');
  assert.doesNotMatch(run('gameLine(rows[0],false)'),/data-review/);
});

test('compact list defers pending cards until opened and preserves the parse controls',()=>{
  const {run}=environment();
  run(read('src/ui/matchList.js'));
  run('S.compactMatches=true; const pending=[{id:17,start:1,hero:1,k:2,d:3,a:4,dur:1800,win:true}]; cardHtml=()=>"<button data-parse>parse</button>"');
  const html=run('withDays(pending,1)');
  assert.match(html,/data-expand="17" aria-expanded="false"/);
  assert.match(html,/data-locate="17"/);
  assert.doesNotMatch(html,/data-parse/);
  assert.match(run('S.open.add(17); withDays(pending,1)'),/data-parse/);
});

test('lane matchup follows roles even when Mirana has more gold than Earthshaker',()=>{
  const {run}=environment();
  run(`const player=(pos,rad,gold,xp)=>({pos,rad,slot:pos+(rad?0:128),lane:3,g:{5:1400,10:gold},x:{10:xp}});
    const players=[player(1,false,3810,4388),player(5,false,2701,4139),
      player(4,true,3059,2558),player(3,true,3084,2342)];
    const match={players,dur:1800,parsed:true}, rules={win:8,stomp:20};
    const lane=rad=>compareLane(match,rad,3,10,rules);
    const pairMap=rad=>lane(rad).pairs.map(([a,b])=>a.pos+'-'+b.pos).join(',');
    const personal=analyseMatch({m:match,rad:false,slot:129},{minute:10,rules});`);
  assert.equal(run('pairMap(false)'),'1-3,5-4');
  assert.equal(run('pairMap(true)'),'3-1,4-5');
  assert.equal(run('personal.opp.pos'),3);
  assert.equal(run('personal.oppG'),726);
  assert.equal(run('personal.oppX'),2046);
  assert.equal(run('lane(false).diff'),368);
  run('players.splice(2,1)');
  assert.equal(run('pairMap(false)'),'1-3,5-3');
  assert.equal(run('lane(false).perHead'),true);
});

test('even lanes and unsupported or minor changes never produce advice',()=>{
  const {run}=environment();
  run(`const laneHero=(pos,rad,gold,xp)=>({pos,rad,lane:3,g:{5:1500,10:gold},x:{10:xp}});
    const m={dur:2400,players:[laneHero(1,false,3100,3369),laneHero(5,false,1294,2481),
      laneHero(3,true,2824,3069),laneHero(4,true,1682,2922)]};
    const c=compareLane(m,false,3,10,{win:8,stomp:20}), row={m,an:{myL:c}};`);
  assert.equal(run('c.diff'),-112);
  assert.equal(run('c.xdiff'),-141);
  assert.equal(run('c.verdict'),'draw');
  assert.equal(run('myGap(row,10)'),null);
  run('c.verdict="lose"');
  assert.equal(run('myGap(row,10)'),null);
  run('c.diff=-700');
  assert.equal(run('myGap(row,10).change'),-700);
  assert.equal(run('myGap(row,20)'),null);
  assert.equal(run('myGap(row,ALL)'),null);
  run('delete m.players[0].g[5]');
  assert.equal(run('myGap(row,10)'),null);
});

test('missing team gold splits the curve and cannot create a swing',()=>{
  const {run}=environment();
  run('let svgId=0');
  run(read('src/ui/charts.js'));
  run(read('src/ui/curves.js'));
  run('const sample=teamPerspective([3000,3000,3000,3000,null,3000,3000,3000,3000],false)');
  assert.equal(run('sample[4]'),null);
  assert.equal(run('sample[0]'),-3000);
  assert.equal(run('keySwing(sample,true)'),null);
  assert.equal(run('keySwing([0,0,0,0,null,3000,3000,3000,3000],true)'),null);
  const html=run('lineSvg([{d:sample,c:"red"}],{fill:true})');
  assert.equal((html.match(/<polyline/g)||[]).length,2);
  assert.equal((html.match(/<path /g)||[]).length,2);
  assert.doesNotMatch(html,/NaN|undefined/);
  assert.match(run('lineSvg([{d:[null,null]}])'),/数据不足/);
});

test('match highlights retain a lost lane even when the team wins',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js'));
  run(read('src/ui/matchList.js'));
  run(`const mid=(rad,gold)=>({rad,pos:2,lane:2,g:Array(21).fill(gold),x:Array(21).fill(gold)});
    const row={rad:true,m:{players:[mid(true,2000),mid(false,4000)]},an:{me:{pos:2}}};`);
  const win=run('matchWhy({...row,win:true})');
  assert.deepEqual(win,run('matchWhy({...row,win:false})'));
  assert.match(win.join(' '),/中路 10′ 被碾压.*经济落后 2,000/);
});

test('attribution stays consistent for all ten viewpoints and explains mid pressure',()=>{
  const run=replayFixture();
  run(read('src/analytics/attribution.js'));
  run(`function summary(p){
    const r={m,slot:p.slot,rad:p.rad}, frames=[];
    for(const t of [10,20,35,LATE,ALL]) frames.push(tempoFrame(r,t,frames));
    return matchAttribution(r,frames);
  }`);
  const views=run('m.players.map(summary)');
  assert.equal(views.length,10);
  assert.equal(views.filter(v=>v.won).length,5);
  for(const v of views){
    assert.equal(v.impact.e.player.slot,3);
    assert.equal(v.pressure.entry.player.slot,130);
    assert.equal(v.midLoss.rival.player.slot,3);
    assert.equal(v.impact.mid.k,6);
  }
  assert.equal(views.find(v=>v.me.e.player.slot===130).me.focus,'pressure');
  assert.equal(run('m.winnerKnown=false; summary(m.players[0]).midLoss'),null);
  assert.equal(run('summary(m.players[0]).swing'),null);
  assert.equal(run('matchAttribution(game,[{},{},{},{},{}])'),null);
});

test('attribution credits the support on a winning lane and identifies a comeback',()=>{
  const run=replayFixture();
  run(read('src/analytics/attribution.js'));
  run('const frames=[]; for(const t of [10,20,35,LATE,ALL]) frames.push(tempoFrame(game,t,frames))');
  run(`const support=frames[4].ranked.find(e=>e.player.pos===5 && !e.player.rad);
    const creditRow={m,slot:support.player.slot,rad:false};
    support.role.shared=10;
    support.role.comeback=null;
    support.player.positionConfidence="high";
    support.player.lane=3;
    const entry=(pos,rad)=>frames[0].ranked.find(e=>e.player.pos===pos && e.player.rad===rad);
    entry(1,false).player.lane=3; entry(1,false).gold=4000;
    entry(3,true).player.lane=3; entry(3,true).gold=3000;
    m.ga=[2500,2000,1000,0,-500,-2000]; m.rw=false;
    const result=matchAttribution(creditRow,frames);`);
  assert.equal(run('result.me.focus'),'lane');
  assert.equal(run('result.me.gap'),1000);
  assert.equal(run('result.swing.delta'),4500);
  assert.equal(run('m.ga[2]=null; matchAttribution(creditRow,frames).swing'),null);
  assert.notEqual(run('entry(1,false).player.lane=1; matchAttribution(creditRow,frames).me.focus'),'lane');
});

test('9147270603: a 20-minute cache yields a distinct 20-to-end window and restores both late phases',()=>{
  const run=comebackFixture();
  run(read('src/app/query.js'));
  run(`const old=JSON.parse(JSON.stringify(real));
    for(const p of old.players) for(const key of ["g","x","lht","dnt"]) p[key]=p[key].slice(0,21);
    const row={...game,m:old}, phases=reviewFrames(row);`);
  assert.equal(run('needsPhaseData(old)'),true);
  assert.equal(run('phases[2].minute===AFTER20'),true);
  assert.equal(run('phases[3].pairs.length'),0);
  assert.equal(run('phases[2].leader.window.k'),23);
  assert.equal(run('phases[2].leader.window.d'),3);
  assert.equal(run('phases[2].leader.window.a'),null);
  assert.equal(run('phases[4].leader.role.phases.length'),2);
  assert.equal(run('supplementMinutes(old,{...real,id:1})'),null);
  assert.equal(run('supplementMinutes({...old,src:"replay"},real)'),null);
  assert.equal(run('supplementMinutes({...old,src:"stratz"},real)'),null);
  run('old.players[0].g[10]=123; const repaired=supplementMinutes(old,real)');
  assert.equal(run('repaired.players[0].g[10]'),123);
  assert.equal(run('old.players[0].g.length'),21);
  assert.equal(run('needsPhaseData(repaired)'),false);
  assert.equal(run('reviewFrames({...game,m:repaired})[3].leader.window.k'),18);
});

test('phase refresh deduplicates requests and never overwrites an imported replay',async()=>{
  const run=comebackFixture();
  run(read('src/app/query.js'));
  run(`let resolveApi, requests=0;
    const api=()=>{ requests++;return new Promise(resolve=>resolveApi=resolve); };
    const old=JSON.parse(JSON.stringify(real)); old.players[0].g.length=21;
    const row={m:old,id:old.id}; cache[row.id]=old;
    const task=refreshPhaseData(row); refreshPhaseData(row);
    const replay={...real,src:"replay"}; cache[row.id]=row.m=replay; resolveApi(payload);`);
  await run('task');
  assert.equal(run('requests'),1);
  assert.ok(run('row.m===replay && cache[row.id]===replay'));
});

test('unparsed end scoreboard stays separate from parsed cache and is replaced on completion',()=>{
  const run=comebackFixture();
  run(read('src/app/query.js'));
  run('const row={id:real.id,slot:129,hero:44}, board={...real,parsed:false}');
  assert.equal(run('attachDetails(row,board)'),false);
  assert.ok(run('row.scoreboard===board && !row.m && !cache[row.id]'));
  assert.equal(run('attachDetails(row,real)'),true);
  assert.ok(run('row.m===real && !row.scoreboard && cache[row.id]===real'));
});

function closingFixture(id,slot){
  const {run,context}=environment();
  context.payload=JSON.parse(read('tests/fixtures/'+id+'.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  context.slot=slot;
  for(const f of ['analytics/attribution','ui/attribution','ui/review']) run(read('src/'+f+'.js'));
  run(`const match=adaptOpenDota(payload,id=>names[id][2]), row={m:match,slot,rad:false};
    const frames=reviewFrames(row), a=matchAttribution(row,frames);`);
  return run;
}

test('9152020331: exposed Ancient and buyback take precedence over an early gold swing',()=>{
  const run=closingFixture(9152020331,130);
  assert.equal(run('a.closing.mega'),2400);
  assert.equal(run('a.closing.exposed'),3012);
  assert.equal(run('a.closing.last'),-31477);
  assert.equal(run('a.closing.buyback.time'),4235);
  assert.equal(run('a.impact.e.player.slot'),2);
  assert.equal(run('a.absences.length'),0);
  assert.match(run('attributionHtml(row,frames)'),/买活后终结比赛/);
  assert.equal(run('matchAttribution({...row,rad:true,slot:2},frames).me.focus'),'closing');
  assert.equal(run('match.events.buildings.pop(); closingEvidence(match)'),null);
});

test('9153367662: distinguish extended disconnect, final deaths and tower takedowns',()=>{
  const run=closingFixture(9153367662,132);
  assert.equal(run('a.closing.deficit'),-17236);
  assert.equal(run('a.closing.burst.length'),3);
  assert.equal(run('a.closing.towerHero.slot'),3);
  assert.equal(run('a.closing.finisher'),undefined);
  assert.equal(run('a.absences[0].end-a.absences[0].start'),496);
  assert.equal(run('a.absences[0].entry.player.slot'),129);
  assert.equal(run('a.absences[0].abandon'),true);
  assert.match(run('attributionHtml(row,frames)'),/断线 8:16/);
  assert.match(run('attributionHtml(row,frames)'),/73 秒后己方遗迹/);
  assert.ok(run('reviewSeries(row,frames).events.some(e=>e.label.includes("重连"))'));
  assert.equal(run('closingEvidence({...match,winnerKnown:false})'),null);
  assert.equal(run('match.players.forEach(p=>p.kl=[]); closingEvidence(match)'),null);
});

test('legacy OpenDota cache gains event evidence without replacing player stats',()=>{
  const run=closingFixture(9153367662,132);
  run(read('src/app/query.js'));
  run('const old={...match,events:null};const updated=supplementMinutes(old,match)');
  assert.equal(run('needsReviewData(old)'),true);
  assert.equal(run('needsReviewData(updated)'),false);
  assert.equal(run('closingEvidence(updated).fort'),2481);
  assert.equal(run('needsReviewData({...old,src:"replay"})'),false);
});

test('9153367662: offlane liability uses pre-disconnect teamfights and respects both perspectives',()=>{
  const run=closingFixture(9153367662,132);
  const pick=run('a.pressure');
  assert.equal(pick.entry.player.slot,129);
  assert.equal(pick.rival.player.slot,2);
  assert.equal(pick.responsibility,85);
  const o=pick.entry.role.offlane;
  assert.deepEqual([o.start,o.end,o.ownFarm,o.rivalFarm],[900,1569,84,28]);
  assert.deepEqual([o.kills,o.rivalKills,o.ganks,o.direct],[1,7,3,2]);
  assert.deepEqual([o.losses,o.damage,o.rivalDamage],[2,2517,3946]);
  assert.match(run('attributionHtml(row,frames)'),/三号位发育未转化为战斗优势/);
  assert.equal(run('reviewFrames({...row,rad:true,slot:2})[4].pressure.entry.player.slot'),129);
  assert.equal(run('match.rw=false;reviewFrames(row)[4].pressure.entry.player.slot'),129);
});

test('offlane farming alone, missing records, strong participation or playing from behind do not qualify',()=>{
  const run=closingFixture(9153367662,132);
  run('const p=match.players[6], q=match.players[2], check=(m=match,x=p)=>offlanePressure(m,x,q)');
  for(const expr of [
    'check({...match,ga:match.ga.map(()=>4000)})',
    'check({...match,events:{...match.events,fights:[]}})',
    'check({...match,events:{...match.events,absences:[{slot:129,start:980,end:1900}]}})',
    'check(match,{...p,assistLog:Array.from({length:7},(_,i)=>[950+i,1])})',
    'check(match,{...p,pos:4})',
    'check(match,{...p,lht:[]})',
    'check({...match,ga:[]})'
  ]) assert.equal(run(expr),null,expr);
  run('for(const f of match.events.fights) f.players[6].damage=5000');
  assert.equal(run('check()'),null);
});

test('loss breakdown excludes the viewer and allied tempo leader in 9153367662',()=>{
  const run=closingFixture(9153367662,132);
  run('const lost={...row,win:false}');
  assert.equal(run('lossBreakdown([lost]).allies[2]'),1);
  assert.equal(run('lossBreakdown([lost]).enemies.reduce((x,y)=>x+y,0)'),0);
  assert.equal(run('lossBreakdown([{...lost,slot:129}]).allies[2]'),0);
  assert.equal(run('lossBreakdown([{...lost,win:true}]).losses'),0);
});

test('loss breakdown separates overlap, provisional calls and incomplete losses',()=>{
  const {run}=environment();
  run(read('src/analytics/attribution.js'));
  run(`const base={win:false,m:{parsed:true},rad:true,slot:0,
    pressure:{rad:true,slot:1,pos:2},leader:{rad:false,pos:4}};
    const counts=lossBreakdown([base,{...base,provisional:true},
      {...base,m:{parsed:false}},{...base,m:{winnerKnown:false}}],r=>r);`);
  assert.deepEqual(JSON.parse(run('JSON.stringify(counts)')),{
    losses:3,scored:2,overlap:1,uncertain:1,allies:[0,1,0,0,0],enemies:[0,0,0,2,0]
  });
});

test('language preference translates and restores text without replacing nodes',()=>{
  const {context,run}=environment();
  let change,stored='en';
  const picker={value:'zh-CN',addEventListener(event,fn){change=fn;}};
  const labels=['复盘','上一场','下一场','已评估 16 / 19 场败局','1号位','42'].map(data=>({nodeType:3,data}));
  context.document={documentElement:{},getElementById:()=>picker,
    body:{nodeType:1,matches:()=>false,hasAttribute:()=>false,childNodes:labels}};
  context.localStorage={getItem:()=>stored,setItem:(key,v)=>{stored=v;}};
  context.MutationObserver=class{observe(){} disconnect(){}};
  run(read('src/ui/language.js').replace('/*@EN@*/{}',()=>read('src/ui/en.json')));
  assert.deepEqual(labels.map(n=>n.data),['Review','Previous','Next','Reviewed 16 / 19 losses','Pos 1','42']);
  picker.value='zh-CN';
  change();
  assert.equal(stored,'zh-CN');
  assert.equal(context.document.documentElement.lang,'zh-CN');
  assert.equal(labels[0].data,'复盘');
  assert.equal(labels[3].data,'已评估 16 / 19 场败局');
});

test('AI review requires a manual key, a click and the matching replay',async()=>{
  const language={value:'en',addEventListener(){}};
  const input={value:'',focus(){}}, status={}, article={}, requests=[];
  let click,picker,parsed,readCount=0;
  const panel={isConnected:true,dataset:{matchId:'42',heroId:'6',report:'42-6-en'},
    querySelector:s=>s==='input'?input:s==='article'?article:status};
  const button={closest:()=>panel};
  const document={addEventListener:(name,fn)=>{click=()=>fn({target:{closest:()=>button}})},
    createElement:()=>picker={files:[],click(){}},querySelector:()=>panel};
  const context=vm.createContext({document,$:()=>language,hero:()=>['','Drow Ranger'],AbortSignal,
    fetch:async(url,init)=>{requests.push(init);return {ok:true,json:async()=>({choices:[{message:{content:'Review'}}]})}}});
  vm.runInContext(read('src/ui/coach.js'),context);
  context.coachRead=async()=>{readCount++;return parsed};
  click();
  assert.equal(picker,undefined);
  input.value='fake-test-key';
  click();
  await picker.onchange();
  assert.equal(readCount,0);
  const choose=async()=>{
    input.value='fake-test-key';
    click();
    picker.files=[{name:'match.dem'}];
    await picker.onchange();
  };
  parsed={matchId:'41'};
  await choose();
  assert.equal(requests.length,0);
  parsed={matchId:'42',ga:[0],kills:[],dur:60,players:Array.from({length:10},(_,i)=>({
    pid:i,hero:i+1,name:'private-name',steam:'private-steam',items:[],
    coach:{minutes:[[0,0,0,0]],gear:[],cooldown:[],deaths:[]}}))};
  await choose();
  assert.equal(requests.length,1);
  assert.doesNotMatch(requests[0].body,/private-name|private-steam|fake-test-key|match.dem/);
  assert.equal(input.value,'');
  assert.equal(article.textContent,'Review');
});

test('mid deficit requires direct deaths and continued low impact, even when another hero leads tempo',()=>{
  const {run,context}=environment();
  const p={rad:true,pos:2,lane:2,heroKey:'mid',k:3,d:9,a:2,hd:5917,td:0,hasAssists:true,kda:[]};
  p.kda[10]=[0,5,0];
  const opp={rad:false,pos:2,lane:2,k:5,hd:39621,hasKills:true,
    kl:[72,125,200,249,577].map(t=>[t,'npc_dota_hero_mid'])};
  context.m={players:[p,opp],winnerKnown:true,rw:false,dur:2504};
  const check=()=>run('persistentMidDeficit(m,m.players[0],m.players[1],35,5/35)');
  assert.equal(check().kills,5);
  p.hd=24000;assert.equal(check(),null);
  p.hd=5917;p.a=10;assert.equal(check(),null);
  p.a=2;opp.kl.pop();assert.equal(check(),null);
});

test('lane mitigation only applies to sustained outnumbered side cores and relevant phases',()=>{
  const {run,context}=environment();
  context.subject={pos:1,activity:{lane:525,solo:210,idle:20,start:1725}};
  const score=phase=>run('participationContext(subject,'+phase+',1772)');
  assert.equal(score(10).ratio,.4);
  assert.equal(score(20).ratio,0);
  assert.equal(score('ALL').penalty,0);
  context.subject.pos=5;
  assert.equal(score('ALL').ratio,0);
  context.subject.pos=1;
  context.subject.activity.solo=530;
  assert.equal(score(10).ratio,0);
  delete context.subject.activity;
  assert.equal(score('ALL').penalty,0);
});

test('base inactivity requires a valid sustained window, not just low net worth',()=>{
  const {run,context}=environment();
  context.a={start:1920,idle:119,peak:8746,low:45};
  const score=()=>run('participationContext({activity:a},ALL,2504)');
  assert.equal(score().penalty,0);
  context.a.idle=120;
  assert.equal(score().penalty,17);
  context.a.idle=200;
  assert.equal(score().penalty,23);
  context.a.low=0;
  assert.equal(score().penalty,18);
  assert.equal(run('participationContext({activity:a},10,2504).penalty'),0);
  context.a.start=2450;
  assert.equal(score().penalty,0);
});

test('replay farm signals need sustained, disproportionate income beside the same core',()=>{
  const {run,context}=environment();
  const p={slot:4,pos:5,rad:true,conduct:{farm:[],blocks:[],missed:[]}};
  const core={slot:0,pos:1,rad:true,hero:6,conduct:{farm:[]}};
  context.p=p;
  context.m={src:'replay',players:[p,core],dur:2000};
  const score=()=>run('replayConduct(m,p)');
  p.conduct.farm=Array.from({length:9},(_,i)=>[60+i*40,0,45,0]);
  assert.equal(score().penalty,10);
  core.conduct.farm=[[65,4,600,0]];
  assert.equal(score(),null);
  p.conduct.farm=[[480,0,0,60],[500,0,0,60],[560,0,0,60]];
  assert.equal(score(),null);
  p.conduct.farm.push([690,0,0,60]);
  assert.equal(score().penalty,7);
  p.positionConfidence='low';
  assert.equal(score().penalty,0);
  context.m.src='opendota';
  assert.equal(score(),null);
});

test('one ward, one prolonged fight and disconnected players cannot stack penalties',()=>{
  const {run,context}=environment();
  const p={slot:4,pos:4,conduct:{farm:[],blocks:[[60,1,2],[120,1,2],[180,1,2]],missed:[1200,1210,1220]}};
  context.p=p;
  context.m={src:'replay',players:[p],dur:2100};
  const score=()=>run('replayConduct(m,p)');
  assert.equal(score().penalty,0);
  p.conduct.blocks.push([300,2,3]);
  assert.equal(score().penalty,6);
  p.conduct.missed.push(1400,1600);
  assert.equal(score().penalty,16);
  p.pos=1;
  assert.equal(score().penalty,6);
  p.pos=4;
  context.m.events={absences:[{slot:4,start:1500,end:2000}]};
  assert.equal(score().penalty,6);
});

function playObserver(){
  const code=read('src/replay/import.js');
  const observe=new Function('readPos',code.slice(code.indexOf('function observePlay'),code.indexOf('function classify'))+';return observePlay')(e=>e.xy);
  return observe;
}

test('worker verifies ward ownership across spawn and ignores occupied camps',()=>{
  const observe=playObserver();
  const unit=(xy,team)=>({xy,active:true,index:7,handle:123,getField:k=>({m_iHealth:1,m_iTeamNum:team,m_nPlayerOwnerID:0})[k]});
  const camp=unit([0,-.6],0),ward=unit([0,-.6],2),creep=unit([.5,.5],4);
  const demo={getEntitiesByClassName:k=>({CDOTA_NeutralSpawner:[camp],CDOTA_NPC_Observer_Ward:[ward],CDOTA_BaseNPC_Creep_Neutral:[creep]})[k]||[]};
  const samples=[{q:{pid:0,team:2,b:{m_iTeamSlot:0}},hp:1,x:0,y:0}];
  const state={},history=[];
  for(const t of [55,60,65]) observe(demo,t,samples,history,()=>state);
  assert.deepEqual(state.conduct.blocks,[[60,7,123]]);
  creep.xy=camp.xy;
  for(const t of [115,120,125]) observe(demo,t,samples,history,()=>state);
  assert.equal(state.conduct.blocks.length,1);
});

test('jungle evidence requires earlier core income and continuous presence at the same camp',()=>{
  const observe=playObserver();
  const demo={getEntitiesByClassName:k=>k==='CDOTA_NeutralSpawner'?[{active:true,index:3,xy:[0,-.6]}]:[]};
  function simulate(earned,left){
    const history=[],states=[{},{}];
    for(let i=0;i<4;i++){
      const samples=[0,1].map(pid=>({
        q:{pid,team:2,b:{m_iTeamSlot:pid,m_iDeaths:0},d:{m_iNeutralKillGold:pid?(i===3?60:0):(i>=1?earned:0)}},
        hp:100,x:pid?(i<2?.2:0):(left && i===3?.2:0),y:-.6,lane:'bot'
      }));
      observe(demo,420+5*i,samples,history,id=>states[id]);
    }
    return states[1].conduct?.farm??[];
  }
  assert.deepEqual(simulate(40,false),[[435,0,0,60]]);
  assert.deepEqual(simulate(0,false),[]);
  assert.deepEqual(simulate(40,true),[]);
});

test('major fight requires nearby deaths and excludes split pushing, death and assist credit',()=>{
  const observe=playObserver(),demo={getEntitiesByClassName:()=>[]};
  function simulate(change){
    const states=Array.from({length:10},()=>({})),history=[];
    for(let i=0;i<7;i++){
      const samples=states.map((_,pid)=>{
        const died=pid>0 && pid<3 && i>=4;
        const q={pid,team:pid<5?2:3,b:{m_iTeamSlot:pid%5,m_iDeaths:+died,m_iKills:0,m_iAssists:0},
          d:{m_iCreepKillGold:pid?0:i*35,m_flHeroDamage:pid?i*50:0,m_flTowerDamage:0}};
        const u={q,hp:died?0:100,x:pid?0:.6,y:0,lane:'mid'};
        if(pid===0 && i>=3) change(u);
        return u;
      });
      observe(demo,1300+i*5,samples,history,id=>states[id]);
    }
    return states[0].conduct?.missed??[];
  }
  assert.deepEqual(simulate(()=>{}),[1315]);
  assert.deepEqual(simulate(u=>u.q.d.m_flTowerDamage=200),[]);
  assert.deepEqual(simulate(u=>u.q.b.m_iAssists=1),[]);
  assert.deepEqual(simulate(u=>u.hp=0),[]);
  assert.deepEqual(simulate(u=>u.x=0),[]);
});

test('building credit drops with each defender lost, even when everyone pushes together',()=>{
  const {run,context}=environment();
  context.team=Array.from({length:5},()=>({player:{rad:true,nw:15000,td:4000,hd:10000},
    role:{performance:60,damage:55},window:{score:60}}));
  const score=()=>run('conversion(team[0],team,"td")');
  const battle=()=>run('battleScore(team[0],team)');
  assert.equal(score(),50);
  const initial=battle();
  for(const [alive,expected] of [2.5,5,10,22.5,45,65].entries()){
    for(const e of context.team) e.player.siege=Array.from({length:6},(_,n)=>n===alive?4000:0);
    assert.equal(score(),expected);
    assert.equal(run('conversion(team[0],team,"hd")'),50);
    if(alive<=2) assert.ok(battle()<initial);
  }
  assert.equal(context.team[0].player.td,4000);
});

test('siege credit handles partial coverage, incompatible totals and role bonuses',()=>{
  const {run,context}=environment();
  context.p={pos:2,td:5000,siege:[0,0,1000,0,0,2000]};
  const value=()=>run('siegeValue(p)');
  assert.equal(value().credit,4800);
  assert.equal(value().unknown,2000);
  assert.equal(value().bonus,2);
  context.p.pos=1;
  assert.equal(value().bonus,0);
  context.p.td=500;
  assert.equal(value(),null);
  delete context.p.siege;
  assert.equal(value(),null);
});

test('siege sampling excludes transitions, buybacks, gaps and missing heroes',()=>{
  const code=read('src/replay/import.js');
  const sample=new Function(code.slice(code.indexOf('function sampleSiege'),code.indexOf('function observePlay'))+';return sampleSiege')();
  const state={},attacker={team:2,pid:0,d:{m_flTowerDamage:0}};
  const defenders=Array.from({length:5},(_,i)=>({team:3,pid:i+5,b:{m_iDeaths:0},
    hero:{hp:100,getField(key){return key==='m_iHealth'?this.hp:0;}}}));
  function step(time){
    attacker.d.m_flTowerDamage=time*100;
    sample([attacker,...defenders],time,id=>state[id]??={});
  }
  step(0);step(1);
  defenders[0].hero.hp=0;
  defenders[0].b.m_iDeaths++;
  step(2);step(3);
  defenders[0].hero.hp=100;
  step(4);step(7);
  defenders[1].hero=null;
  step(8);
  assert.deepEqual(state[0].siege,[0,0,0,0,100,100]);
});

test('review omits empty awards and preserves access to phase-leading rates',()=>{
  const {run}=environment();
  run(read('src/ui/review.js'));
  const html=run('reviewHeader({rad:true,m:{parsed:true,radiantScore:4,direScore:3,rw:true,dur:90}},{helper:{player:{slot:3,hero:12}}})');
  assert.match(html,/data-jump="3"/);
  assert.doesNotMatch(html,/背锅位|战场主宰/);
  run('const a={player:{hero:1},window:{gpm:620,xpm:580}},b={player:{hero:2},window:{gpm:590,xpm:650}}');
  const mirror=run('mirrorStats(a,b,false,"GPM",false,{gpm:620,xpm:750})');
  assert.equal(mirror.match(/pace-first/g).length,1);
  assert.match(mirror,/GPM/);
  assert.match(mirror,/XPM/);
});

test('match detail rates only the final snapshot and handles unavailable gold gaps',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js'));
  run(read('src/ui/matchDetail.js'));
  run('const sample={score:7.25,k:3,d:2,a:4,lh:100,dn:3,g:[0],x:[0],kl:[],dl:[]}; S.T=ALL');
  assert.match(run('duelStats({m:{players:[]}},sample,false)'),/7\.3/);
  assert.match(run('duelStats({m:{players:[]}},{...sample,score:null},true)'),/duel-rating.*—/);
  run('S.T=20');
  assert.doesNotMatch(run('duelStats({m:{players:[]}},sample,false)'),/duel-rating/);
  const html=run('positionGaps({1:{diff:-100},2:{diff:50},3:{diff:0},4:{diff:null}},2)');
  assert.equal(html.match(/class="gap-role/g).length,5);
  assert.match(html,/gap-role mine/);
  assert.match(html,/--width:25%/);
  assert.doesNotMatch(html,/NaN|undefined/);
});

test('ten-minute cards use replay samples, preserve zeroes and never substitute final totals',()=>{
  const {run,context}=environment();
  run(read('src/ui/matchList.js'));
  const p={k:11,d:4,a:16,hd:30000,level:23,kda:[],g:[],levels:[],x:[],hdt:[],lht:[],dnt:[]};
  context.row={m:{src:'replay',dur:2000},an:{me:p}};
  p.kda[10]=[0,2,3];p.g[10]=2163;p.levels[10]=6;p.hdt[10]=3261;
  p.lht[10]=24;p.dnt[10]=6;p.x[10]=3000;
  const html=()=>run('tenMinuteHtml(row)');
  for(const expected of ['0<i>/</i>','24/6','2,163','3,261','等级</span><b>6']) assert.ok(html().includes(expected));
  delete p.levels;delete p.hdt;delete p.kda;
  assert.match(html(),/≈6/);
  assert.doesNotMatch(html(),/30,000|NaN|undefined|>23<|>11</);
  context.row.m.dur=590;
  assert.doesNotMatch(html(),/2,163|24\/6|≈6/);
});

test('matches opens at full game and remembers its own selected time independently',()=>{
  const {run}=environment();
  const events=read('src/ui/events.js');
  run(events.slice(events.indexOf('function openPlayerTab'),events.indexOf('function act(')));
  assert.equal(run('S.T=10;openPlayerTab("matches");S.T'),99);
  assert.equal(run('S.matchTime=S.T=20;openPlayerTab("overview");S.T'),10);
  assert.equal(run('openPlayerTab("matches");S.T'),20);
});

test('match highlights use the selected time and strongest non-even comparison',()=>{
  const {run,context}=environment();
  run(read('src/ui/maps.js'));
  run(read('src/ui/matchList.js'));
  const lanes={
    1:{mix:.12,diff:900,xdiff:120,verdict:'win'},
    2:{mix:-.32,diff:-750,xdiff:-2000,verdict:'stomped',perHead:true},
    3:{mix:0,diff:500,xdiff:-500,verdict:'draw'}
  };
  context.row={rad:true,an:{me:{pos:1,lane:1},lanes,pc:{1:{k:1,mix:.22,diff:3200,xdiff:null,verdict:'stomp'}}}};
  assert.match(run('matchWhy(row)[0]'),/中路 10′ 被碾压 · 人均经济落后 750 · 人均经验落后 2,000/);
  assert.doesNotMatch(run('matchMap(row)'),/lane-marker|◆/);
  assert.match(run('matchMap(row)'),/ln me/);
  for(const lane of Object.values(lanes)) lane.verdict='draw';
  assert.equal(run('matchWhy(row).length'),0);
  assert.match(run('S.T=20; matchWhy(row)[0]'),/1号位（你） 20′ 碾压 · 经济领先 3,200$/);
  assert.match(run('S.T=ALL; matchWhy(row)[0]'),/全局 碾压/);
});

for(const id of [9153367662,9152020331]){
  test(id+' unified ratings preserve both teams and reconcile adjustments',()=>{
    const run=closingFixture(id,130);
    const before=run('JSON.stringify(match)');
    const result=run('const ratings=rateMatch(match); ratings');
    assert.equal(run('JSON.stringify(match)'),before);
    assert.equal(new Set(result.players.map(p=>p.slot)).size,10);
    assert.ok(result.players.every(p=>p.overall!=null));
    assert.ok(run(`ratings.players.every(r=>{
      const p=match.players.find(p=>p.slot===r.slot), e=roleEntry(frames[4],p);
      return r.overall===e.role.performance && r.responsibility===e.role.responsibility &&
        r.matchup10===e.rating && r.benchmark10===score(p) && r.tempo===e.window.score;
    })`));
    for(const p of result.players){
      const e=p.evidence;
      const sum=a=>a.reduce((s,v)=>s+v,0);
      const clamp=n=>Math.round(Math.min(100,Math.max(0,n)));
      assert.equal(clamp(e.blendedBase+sum(Object.values(e.adjustments))),p.overall);
      assert.equal(clamp(sum(e.responsibilityTerms)),p.responsibility);
    }
    assert.equal(run('JSON.stringify(rateMatch(match))'),JSON.stringify(result));
  });
}

test('missing match data never produces a zero or a benchmark-based overall',()=>{
  const {run}=environment();
  const p=run('rateMatch({parsed:false,players:[{slot:0,pos:1,bm:{gold_per_min:0.9}}]}).players[0]');
  assert.equal(p.confidence.level,'unrated');
  assert.equal(p.confidence.available,0);
  assert.equal(p.benchmark10,9);
  for(const key of ['overall','responsibility','tempo','matchup10','evidence']) assert.equal(p[key],null);
});

test('replay ratings retain phase weights without requiring benchmarks',()=>{
  const run=replayFixture();
  const players=run('rateMatch(m).players');
  assert.equal(players.length,10);
  for(const p of players){
    assert.equal(p.benchmark10,null);
    const e=p.evidence;
    assert.ok(e.phases.length>0);
    assert.equal(e.phaseWeight,e.phases.reduce((sum,x)=>sum+x.weight,0)*.006);
    assert.equal(e.blendedBase,e.roleScore*(1-e.phaseWeight)+e.phaseScore*e.phaseWeight);
  }
});

test('cached benchmarks and MVP labels are replaced with role ratings',()=>{
  const run=closingFixture(9153367662,130);
  run(`delete match.ratingVersion;
    match.players.forEach(p=>{p.score=10;p.mvp="old"});
    readMatch(match);`);
  assert.ok(run(`match.players.every(p=>p.score===roleEntry(frames[4],p).role.performance/10)`));
  assert.ok(run(`[true,false].every(rad=>{
    const team=match.players.filter(p=>p.rad===rad).sort((a,b)=>b.score-a.score);
    return team.slice(1).every(p=>!p.mvp) && team[0].mvp===(team[0].score===team[1].score?
      undefined:rad===match.rw?"MVP":"败方MVP");
  })`));
  run('match.winnerKnown=false;applyMatchRatings(match)');
  assert.ok(run('match.players.every(p=>!p.mvp)'));
});

test('replay scores agree with review across perspectives and display scales',()=>{
  const run=replayFixture();
  assert.ok(run(`[true,false].every(rad=>{
    const full=reviewFrames({m,rad})[4];
    return m.players.every(p=>p.score!=null && p.score.toFixed(1)===formatRating(roleEntry(full,p).role.performance));
  })`));
  assert.equal(run('formatRating(0)'),'0.0');
  assert.equal(run('formatRating(null)'),'—');
});

test('MVP requires a complete team with a unique highest rating',()=>{
  const {run}=environment();
  run(`const game={rw:true,winnerKnown:true,players:Array.from({length:10},(_,i)=>({rad:i<5}))};
    const scores=[90,90,70,60,50,95,80,70,60,null];
    rateMatch=()=>({players:scores.map(overall=>({overall}))});
    applyMatchRatings(game);`);
  assert.ok(run('game.players.every(p=>!p.mvp)'));
  run('scores[1]=89;scores[9]=0;applyMatchRatings(game)');
  assert.equal(run('game.players[0].mvp'),'MVP');
  assert.equal(run('game.players[5].mvp'),'败方MVP');
});

test('STRATZ full ratings work without OpenDota percentiles',()=>{
  const {run}=environment();
  assert.ok(run(`adaptStratz({id:42,parsedDateTime:1,durationSeconds:1800,
    players:Array.from({length:10},(_,i)=>({playerSlot:i,isRadiant:i<5,
      position:"POSITION_"+(i%5+1),hero:{id:i+1},goldPerMinute:400,experiencePerMinute:450,
      networth:11000,assists:5,kills:2,deaths:2,stats:{networthPerMinute:[0,100],experiencePerMinute:[20,30]}
    }))}).players.every(p=>!p.bm && Number.isFinite(p.score))`));
});
