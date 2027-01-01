const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function environment(){
  const context = vm.createContext({setTimeout, console, document:{documentElement:{lang:"zh-CN"},addEventListener(){}},
    localStorage:{setItem(){},getItem(){return null}}, setStatus(){}});
  context.window = context;
  const run = source => vm.runInContext(source, context);
  for(const file of ['domain/rules','core/state','core/helpers','storage/cache','domain/positions','domain/fusion','domain/model',
    'domain/match','domain/comparison','domain/analysis','adapters/opendota','adapters/stratz',
    'adapters/replay','ui/status','app/matches','analytics/features','analytics/impact','analytics/roles','analytics/tempo','analytics/ratings','analytics/combat','ui/combat','analytics/support','ui/support','ui/tactics']){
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
    players[i].kda[10]=[3,i===2?1:0,0];
    players[i].kl=[60,180,500].map(t=>[t,'npc_dota_hero_h'+(i===0?5:6)]);
  }
  const f=run('tempoFrame(row,10)');
  assert.equal(f.crossKnown,true);
  assert.equal(f.leader.player.hero,2);
  assert.equal(f.leader.window.cross,3);
  assert.equal(f.pairs[0].enemy.window.cross,0);
  assert.ok(f.leader.window.score>f.pairs[2].enemy.window.score);
  players[1].kl[1][1]=null;
  assert.equal(run('tempoFrame(row,10).crossKnown'),false);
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
  support.kda[10]=[0,0,2];
  support.assistLog=[[301,129],[301,129],[400,128],[601,129]];
  const f=run('tempoFrame(row,10)');
  const w=f.pairs[4].enemy.window;
  assert.equal(w.gankKills,0);
  assert.equal(w.gankAssists,1);
  assert.equal(w.cross,1);
  assert.equal(w.partial,false);
  // Compare the same support with identical KDA but no cross-lane event.
  const log=support.assistLog;
  support.assistLog=[[301,128],[400,128]];
  assert.ok(w.score>run('tempoFrame(row,10).pairs[4].enemy.window.score'));
  support.assistLog=log;
  support.kl=[[301,'npc_dota_hero_h6']];
  support.kda[10]=[1,0,1];
  assert.equal(run('tempoFrame(row,10).pairs[4].enemy.window.cross'),1);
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

test('9162729788 pattern: one heal cannot replace a losing lane after repeated untraded deaths',()=>{
  const {run,players}=roleFixture();
  const p=players[3];
  for(const q of players.slice(0,5)) Object.assign(q,{hasKills:true,kl:[[12],[209]]});
  Object.assign(p,{hasDeaths:true,dl:[123,229,373]});
  run(`const me={player:row.m.players[3],window:{d:3,cross:0}},
    ctx={opening:true,match:row.m,lane:{advantage:37.43},plays:[{type:1,value:125}]};
    roleFeatures=()=>({supportPath:200/3,laneResult:39.07,participation:200/3,survival:19});
    const laneScore=()=>rolePerformance(me,null,null,ctx)`);
  const losing=run('laneScore().score');
  assert.ok(losing<50);
  assert.equal(run('laneScore().features.laneLoss.lost'),3);
  assert.equal(run('Math.round(laneScore().breakdown.reduce((n,x)=>n+x.share,0)*100)'),100);
  assert.ok(run('ctx.opening=false;laneScore().score')>losing);
  assert.ok(run('ctx.opening=true;me.window.cross=1;laneScore().score')>losing);
  assert.equal(run('me.window.cross=0;ctx.plays[0].recovery=true;laneScore().features.laneLoss'),undefined);
  run('ctx.plays=[]');
  players[0].kl=[[120],[235]];
  assert.equal(run('laneScore().features.laneLoss'),undefined);
  players[0].kl=[[12],[209]];
  p.pos=5;
  assert.ok(run('laneScore().score')<run('ctx.opening=false;laneScore().score'));
  assert.equal(run('ctx.opening=true;me.player.hasDeaths=false;laneScore().features.laneLoss'),undefined);
});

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
  assert.equal(run('selectResponsibility([{responsibility:59}]).pressure'),undefined);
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
test('9151153252: two kills only partly offset a nine-kill enemy mid',()=>{
  const run=realFixture();
  const mid=run('tempoFrame(game,20)'), full=run('tempoFrame(game,ALL)');
  const tiny=mid.pairs[1].ally;
  assert.equal(tiny.player.hero,19);
  assert.equal(tiny.window.cross,0);
  assert.equal(tiny.window.unknown,2);
  assert.equal(mid.pairs[1].enemy.window.k,9);
  assert.equal(mid.leader.player.hero,7);
  assert.equal(tiny.role.midCase.counter,Math.round(20*2/9));
  assert.equal(tiny.role.midCase.streak,10);
  assert.equal(full.pairs[1].ally.role.midCase.streak,20);
  assert.equal(full.pressure.entry.player.hero,19);
  assert.equal(full.pressure.provisional,true);
  assert.equal(full.helper,undefined);
  assert.ok(full.ranked.filter(e=>e.player.pos>=4).every(e=>e.role.performance<65));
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
test('position four receives no additional participation bonus',()=>{
  const run=realFixture();
  assert.equal(run('tempoFrame(game,ALL).pairs[3].enemy.role.teamwork'),0);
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
    assert.equal(c.kills,7);
    assert.equal(c.shutdowns,1);
    assert.equal(f.dominator.player.heroKey,'phantom_assassin');
    assert.equal(c.converted,4);
    assert.equal(c.bonus,8);
    assert.deepEqual([c.best.start,c.best.before,c.best.end,c.best.after,c.best.held],[36,-8516,38,-1850,-1197]);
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
  assert.equal(run('comebackImpact(m,p).bonus'),0);
  run('m.dur=1800;m.ga[19]=-3600;m.ga[20]=-4000;m.ga[22]=-2000;m.ga[23]=-2800');
  assert.equal(run('comebackImpact(m,p).bonus'),1);
  assert.equal(run('m.ga[23]=-2801;comebackImpact(m,p).bonus'),0);
  assert.equal(run('m.ga[23]=-1500;m.ga[22]=-2900;comebackImpact(m,p).bonus'),0);
  assert.equal(run('m.ga[22]=-1000;m.ga[21]=null;comebackImpact(m,p).bonus'),0);
  run('m.ga[21]=500');
  assert.equal(run('recoveryWindow({...m,dur:1379},true,1260)'),null);
  assert.equal(run('recoveryWindow({...m,provenance:{conflicts:[{field:"ga"}]}},true,1260)'),null);
  assert.equal(run('recoveryWindow({...m,ga:m.ga.map(n=>-n)},false,1260).held'),-1500);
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

test('hero history aggregates the selected minute and uses existing stage performance ratings',()=>{
  const run=replayFixture();
  run(read('src/analytics/aggregate.js'));
  run('const me=m.players.find(p=>p.slot===game.slot); const row={...game,k:me.k,d:me.d,a:me.a,gpm:me.gpm,xpm:me.xpm,win:true,an:{me,score:9.9,oppG:321,v:"win"}}');
  for(const T of [10,20]){
    const a=run('heroAggregate([row],'+T+')');
    assert.equal(a.gold,run('me.g['+T+']'));
    assert.equal(a.xp,run('me.x['+T+']'));
    assert.equal(a.score,run('rating10(roleEntry(tempoFrame(row,'+T+'),me).role.performance)'));
    assert.equal(a.oppG,321);
    if(T===10){
      assert.equal(a.lh,run('me.lht[10]??null'));
      assert.equal(a.dn,run('me.dnt[10]??null'));
    }else{
      const stats=run('tempoPlayer(m,me,20)');
      assert.equal(a.k,stats.k??null); assert.equal(a.d,stats.d??null); assert.equal(a.a,stats.a??null);
    }
  }
  const full=run('heroAggregate([row],ALL)');
  assert.equal(full.score,9.9);assert.equal(full.k,run('me.k'));
  const missing=run('heroAggregate([{...row,m:{...m,dur:1199}}],20)');
  assert.equal(missing.n,1);assert.equal(missing.gold,null);assert.equal(missing.score,null);assert.equal(missing.kda,null);
  const unparsed=run('heroAggregate([{...row,an:null,m:null}],20)');
  assert.equal(unparsed.k,null);assert.equal(unparsed.oppG,null);
});
test('9147168490: preserve both uncredited deaths without personal kill credit',()=>{
  const run=replayFixture();
  assert.equal(run('m.players.reduce((n,p)=>n+p.dl.length,0)'),52);
  assert.equal(run('m.players.reduce((n,p)=>n+p.kl.length,0)'),50);
  assert.ok(run('m.players.every(p=>p.kl.length===p.k && p.dl.length===p.d)'));
});

test('9147168490: repeated lane kills count when another player leads early',()=>{
  const run=replayFixture();
  assert.notEqual(run('tempoFrame(game,10).leader?.player.hero'),13);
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
  run(read('src/ui/maps.js'));
  run(read('src/ui/positions.js').split('function changeTempoMatch')[0]);
  run('Object.assign(game,{id:m.id,hero:6,dur:m.dur,start:1});m.players[0].name="<unsafe>";S.tempoPeriod=null');
  for(const t of [10,20,35,99]){
    const html=run('S.T='+t+';posHtml([game])');
    assert.match(html,/review-overview[\s\S]*review-phase[\s\S]*tempo-cards[\s\S]*review-matchups[\s\S]*tempo-duel[\s\S]*review-sources/);
    assert.equal((html.match(/data-t="/g)||[]).length,4);
    assert.equal((html.match(/<details class="duel-more" data-fold="duel-/g)||[]).length,5);
    assert.equal((html.match(/class="window-kda"/g)||[]).length,t===10||t===99?0:10);
    assert.ok(!html.includes('<unsafe>'));
    assert.match(html,/&lt;unsafe&gt;/i);
    assert.doesNotMatch(html,/undefined|NaN/);
  }
  const opening=run(`S.tempoPeriod=10;
    for(const player of m.players) player.damage10={};
    const attacker=m.players.find(p=>p.pos===1 && !p.rad);
    const defender=m.players.find(p=>p.pos===3 && p.rad);
    const helper=m.players.find(p=>p.pos===4 && p.rad);
    attacker.damage10[defender.slot]=321;
    defender.damage10[attacker.slot]=456;
    helper.damage10[attacker.slot]=333;
    posHtml([game])`);
  assert.match(opening,/三路对线/);
  assert.match(opening,/1 vs 3/);
  assert.match(opening,/321<\/b> \/ 456/);
  assert.match(opening,/英雄总承伤<\/span> <b>789/);
  const roam=run(`helper.lane=4;posHtml([game])`);
  assert.match(roam,/游走或分路未确定/);
  assert.match(roam,/其他交手英雄/);
  assert.match(roam,/游走或分路未确定[\s\S]*?<b>333<\/b> \/ 0/);
  assert.doesNotMatch(run('S.tempoPeriod=20;posHtml([game])'),/lane-damage/);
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
  const detail=run('responsibilityBars({components:[0,0,0,16],exposureEvidence:["deaths",2],responsibility:16},16)');
  assert.match(detail,/死亡/);
  assert.match(detail,/每十分钟死亡<\/span> 2/);
  assert.doesNotMatch(detail,/敌方击杀|对手每十分钟击杀/);
  assert.doesNotMatch(detail,/风险|NaN|undefined/);
  assert.match(html,/class="cost" style="--points:25%"/);
  assert.match(html,/class="credit" style="--points:12.5%"/);
});

test('responsibility breakdown reproduces each displayed score',()=>{
  const run=replayFixture();
  for(const t of [10,20,35,99]){
    const players=run('tempoFrame(game,'+t+').ranked');
    assert.equal(players.length,10);
    for(const {role} of players){
      if(role.components[3]>0) assert.ok(role.exposureEvidence?.[0]);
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

test('compact games show final rating and only earned team MVP marks',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js'));
  run(read('src/ui/matchList.js'));
  run('S.tab="matches"; S.T=10; const row={id:1,hero:1,k:2,d:3,a:4,dur:1800,start:1,win:true,an:{score:8.26,mvp:"MVP"}}');
  const win=run('gameLine(row,true,true)');
  assert.match(win,/compact-score[^>]*>.*data-rating="green"[^>]*>8\.3/);
  assert.match(win,/compact-mvp winning">胜方 MVP/);
  assert.ok(win.indexOf('compact-mvp') < win.indexOf('compact-score'));
  assert.ok(win.indexOf('compact-score') < win.indexOf('<b class="up compact-result">胜</b>'));
  assert.match(win,/class="compact-main"|class="game-main compact-main"/);
  assert.match(win,/class="compact-rank"/);
  const loss=run('gameLine({...row,win:false,an:{score:6.7,mvp:"败方MVP"}},true,true)');
  assert.match(loss,/compact-mvp losing">败方MVP/);
  const ordinary=run('gameLine({...row,an:{score:6.7}},true,true)');
  assert.match(ordinary,/data-rating="neutral"[^>]*>6\.7/);
  assert.doesNotMatch(ordinary,/compact-mvp/);
  assert.match(ordinary,/<span class="compact-award-slot"><\/span><span class="compact-score"/);
  const missing=run('gameLine({...row,an:null},false,true)');
  assert.match(missing,/compact-score[^>]*><span class="mist">—/);
  assert.doesNotMatch(missing,/compact-mvp|NaN|undefined/);
  assert.match(missing,/<span class="compact-award-slot"><\/span>/);
  assert.match(missing,/<span class="compact-rank"><\/span>/);
  assert.doesNotMatch(run('gameLine(row,true)'),/compact-awards/);
});

test('compact list defers pending cards until opened and preserves the parse controls',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js'));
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
  assert.match(win.join(' '),/中路 10 分钟 被碾压.*经济落后 2,000/);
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
  for(const f of ['ui/maps','analytics/attribution','ui/attribution','ui/review']) run(read('src/'+f+'.js'));
  run(`const match=adaptOpenDota(payload,id=>names[id][2]), row={m:match,slot,rad:false};
    const frames=reviewFrames(row), a=matchAttribution(row,frames);`);
  return run;
}

test('opening: Viper creates the lead while Alchemist farms behind it',()=>{
  const run=closingFixture('9157081621-od',0);
  const o=run('a.opening');
  assert.equal(o.minute,10);
  assert.equal(o.lead,2977);
  assert.equal(o.drivers[0].slot,2);
  assert.equal(o.growth[0].slot,0);
  assert.equal(o.laterKills,9);
  assert.equal(run('frames[4].ranked.find(e=>e.player.slot===2).window.eventTempo'),3);
  assert.equal(run('frames[1].ranked.some(e=>e.window.eventTempo!=null)'),false);
  assert.equal(run('const carry=frames[4].ranked.find(e=>e.player.slot===0);carry.role.adjustments.sharedFarm'),-2);
  assert.match(run('attributionHtml({...row,rad:true},frames)'),/后续参战 5\/9 · 借势发育折减 -0.2/);
  run(`const farmTest=(da,conversion=0)=>sharedFarmDiscount({...a.opening,
    growth:[{...a.opening.growth[0],da}]},carry.player,carry.role.phases,carry.role.phaseWeight,{conversion})`);
  assert.equal(run('farmTest(null)'),0);
  assert.equal(run('farmTest(7)'),0);
  assert.equal(run('farmTest(3,-2)'),0);
  assert.equal(run('openingImpact({...match,ga:[]})'),null);
});

test('victory separates farm, creation and fight participation',()=>{
  const run=closingFixture('9157081621-od',0);
  assert.equal(run('a.victory.find(x=>x.slot===0).early'),'growth');
  assert.equal(run('a.victory.find(x=>x.slot===2).early'),'drivers');
  assert.equal(run('a.victory.find(x=>x.slot===0).linked'),2);
  assert.equal(run('a.victory.find(x=>x.slot===2).buildingShare'),48);
  assert.match(run('attributionHtml({...row,rad:true},frames)'),/个人胜利贡献.*借势发育 · 关键团战/s);
  assert.doesNotMatch(run('attributionHtml({...row,slot:128},frames)'),/个人胜利贡献/);
  assert.equal(run('victoryContributions({...match,winnerKnown:false},null,[],null).length'),0);
  assert.equal(run('JSON.stringify(victoryContributions({...match,events:null},a.opening,a.recoveries,a.critical))===JSON.stringify(a.victory)'),true);
});

test('two deaths before both T4s and Ancient with OpenDota end rounding',()=>{
  const run=closingFixture('9157081621-od',128);
  assert.equal(run('a.critical.fort'),2373);
  assert.equal(run('a.critical.exposed'),2364);
  assert.equal(run('a.critical.fallen.map(d=>d.time).join()'),'2326,2336');
  assert.equal(run('payload.objectives.at(-1).time'),2374);
  assert.match(run('attributionHtml(row,frames)'),/关键阵亡.*38:46/s);
  assert.equal(run('criticalFight({...match,events:{...match.events,buildings:match.events.buildings.slice(0,-1)}})'),null);
  assert.equal(run('criticalFight({...match,events:{...match.events,buybacks:[{time:2330,slot:128}]}}).buybacks.length'),1);
  assert.equal(run('criticalFight({...match,winnerKnown:false})'),null);
});

test('Luna siege and Shaman fightback remain distinct from the Ancient last hit',()=>{
  const run=closingFixture('9158433684-od',1);
  assert.equal(run('rateMatch(match).players.find(p=>p.slot===130).evidence.adjustments.erosion'),-4);
  assert.equal(run('rateMatch(match).players.find(p=>p.slot===130).evidence.adjustments.fightback'),4);
  assert.equal(run('a.victory.find(x=>x.slot===1).buildingShare'),47);
  assert.equal(run('a.victory.find(x=>x.slot===2).response.assists'),3);
  assert.doesNotMatch(run('attributionHtml({...row,rad:true,slot:2},frames)'),/最后一击/);
  assert.match(run('attributionHtml({...row,rad:true},frames)'),/建筑伤害[^。]*47%/);
  assert.equal(run(`victoryContributions(match,null,a.recoveries,
    {rad:false,fallen:[{slot:130,time:1363}]}).find(x=>x.slot===3).linked`),0);
});

test('lead erosion and fightback are independent of winner and player',()=>{
  const run=closingFixture('9158433684-od',1);
  assert.match(run('attributionHtml(row,frames)'),/22:43 \/ 26:41/);
  assert.equal(run('JSON.stringify(leadLossImpact({...match,rw:false}))===JSON.stringify(a.leadLosses)'),true);
  assert.equal(run('JSON.stringify(recoveryImpact({...match,rw:false}))===JSON.stringify(a.recoveries)'),true);
  for(const change of [
    'm.ga[24]=null','m.ga[33]=-4923','p.dl.pop()','p.g[32]=null',
    'p.g[32]=q.g[32]+2808','p.positionConfidence="low"',
    'm.provenance={conflicts:[{slot:p.slot,field:"g"}]}','p.dl=[1363];p.d=1'
  ]){
    assert.equal(run('(()=>{const m=JSON.parse(JSON.stringify(match)),p=m.players.find(x=>x.slot===130),q=m.players.find(x=>x.hero===48);'+change+';return leadLossImpact(m).length})()'),0,change);
  }
});

test('replay, API and fused sources agree on Spectre losing a lead',()=>{
  const {context,run}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  context.od=JSON.parse(read('tests/fixtures/9158433684-od.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run(`const replay=canonicalMatch(raw,"replay",id=>names[id][2]);
    const api=adaptOpenDota(od,id=>names[id][2]);`);
  for(const input of ['replay','fuseMatches(replay,api)','api']){
    const loss=run('leadLossImpact('+input+')[0]');
    assert.equal(loss.start,22);
    assert.equal(loss.actors.map(x=>x.slot).join(','),'130');
    assert.equal(loss.actors[0].gap,2808);
    assert.ok(loss.actors[0].next<0);
    const first=run('recoveryImpact('+input+')[0]');
    assert.equal(first.actors.find(r=>r.slot===3).kills,3);
    if(input==='api')continue;
    const control=run('firstDeathControl('+input+',{slot:130,time:'+first.first+'})');
    assert.equal(control.slot,0);
    assert.equal(control.time,1360.73);
    const shaman=first.actors.find(r=>r.slot===2);
    assert.equal(shaman.follow,1);
    assert.equal(shaman.linked,shaman.assists);
  }
});

test('critical fight needs verified opener, losing exchange and sustained reversal',()=>{
  const run=closingFixture('9157081621-od',128);
  run(`const sample={...match,events:null,ga:Array(40).fill(2000).fill(-2500,22),
    players:match.players.map((p,i)=>({...p,rad:i<5,hasDeaths:true,d:i<3?1:0,dl:i<3?[1205+i*10]:[]}))}`);
  assert.equal(run('criticalFight(sample).after'),-2500);
  run(`const victim=sample.players[0],opener=sample.players[5];
    victim.engagements=[[1205,2,opener.slot,[victim.slot,opener.slot]]];
    opener.frontline=[[1205,victim.slot,true,0,0,1201]]`);
  assert.equal(run('ratingEvents(sample).caught'),0);
  assert.equal(run('ratingEvents({...sample,events:{buybacks:[{slot:0,time:1208}]}}).caught'),null);
  assert.equal(run('opener.frontline[0][1]=sample.players[1].slot;criticalFight(sample).control'),null);
  for(const change of ['m.ga[23]=200','m.ga[22]=null','m.players[0].dl=[]',
    'm.players[2].dl=[1260]','m.players[5].dl=[1210];m.players[5].d=1;m.players[6].dl=[1212];m.players[6].d=1',
    'm.provenance={conflicts:[{field:"ga"}]}']){
    assert.equal(run('(()=>{const m=JSON.parse(JSON.stringify(sample));'+change+';return criticalFight(m)})()'),null,change);
  }
});

test('9152020331: exposed Ancient explains the ending independently of last hits',()=>{
  const run=closingFixture(9152020331,130);
  assert.equal(run('a.closing.mega'),2400);
  assert.equal(run('a.closing.exposed'),3012);
  assert.equal(run('a.closing.last'),-31477);
  assert.ok(run('match.events.buybacks.some(b=>b.time===4235)'));
  assert.equal(run('a.absences.length'),0);
  assert.doesNotMatch(run('attributionHtml(row,frames)'),/买活后终结比赛/);
  assert.equal(run('const oldHtml=attributionHtml(row,frames);match.events.buildings.forEach(b=>b.slot=null);attributionHtml(row,frames)===oldHtml'),true);
  assert.equal(run('match.events.buildings.pop(); closingEvidence(match)'),null);
});

test('9153367662: distinguish extended disconnect, final deaths and tower takedowns',()=>{
  const run=closingFixture(9153367662,132);
  assert.equal(run('a.closing.deficit'),-17236);
  assert.equal(run('a.closing.burst.length'),3);
  assert.equal(run('const oldHtml=attributionHtml(row,frames);match.events.buildings.forEach(b=>b.slot=1);attributionHtml(row,frames)===oldHtml'),true);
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
  assert.equal(pick.responsibility,84);
  const o=pick.entry.role.offlane;
  assert.deepEqual([o.start,o.end,o.ownFarm,o.rivalFarm],[900,1569,84,28]);
  assert.deepEqual([o.kills,o.rivalKills,o.otherLaneKills,o.direct],[1,7,3,2]);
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
  run('Object.assign(HEROES,'+JSON.stringify(JSON.parse(read('src/consts.json')).h)+')');
  context.addEventListener=()=>{};
  context.Event=class{};
  const picker={querySelectorAll:()=>[],dispatchEvent(){},addEventListener(event,fn){change=fn;}};
  const original=['复盘','上一场','下一场','已评估 16 / 19 场败局','1号位','42',
    '共 50 场，都有详细数据，10:48 更新。','共 50 场，36 场有详细数据，10:48 更新。',
    '对位和胜负','全场','全场正补','对位占优率'];
  const labels=original.map(data=>({nodeType:3,data}));
  context.document={documentElement:{},getElementById:()=>picker,
    body:{nodeType:1,matches:()=>false,hasAttribute:()=>false,childNodes:labels}};
  context.localStorage={getItem:()=>stored,setItem:(key,v)=>{stored=v;}};
  context.MutationObserver=class{observe(){} disconnect(){}};
  run(read('src/ui/language.js').replace('/*@EN@*/{}',()=>read('src/ui/en.json')));
  assert.deepEqual(labels.map(n=>n.data),['Review','Previous','Next','Reviewed 16 / 19 losses','Pos 1','42',
    '50 matches · All parsed · Updated at 10:48','50 matches · 36 parsed · Updated at 10:48',
    'Matchups and results','Full match','Total last hits','Matchup win rate']);
  const detailLabels=[
    ['10 分钟 K/D/A','10 min K/D/A'],['20 分钟 K/D/A','20 min K/D/A'],['0–10 分钟','0–10 min'],['35+ 分钟','35+ min'],
    ['12 分钟 03 秒','12 min 03 s'],['伤害量','Damage'],
    ['复制战报','Copy report'],['正 / 反补','LH / DN'],['身价','Net worth'],['装备','Items'],
    ['我 齐天大圣 对 ','You (Monkey King) vs '],
    ['前 20 分钟，向上为我领先','First 20 min · Above zero means you lead'],
    ['参照：你平时打 1 号位，47 场每分钟经济的中位数','Median gold at each minute across 47 Pos 1 games'],
    ['10 分钟比平时慢 21%，20 分钟比平时慢 5%；第 26 分钟起落后于平时。',
     '10 min: 21% below baseline, 20 min: 5% below baseline; fell behind baseline at 26 min.'],
    ['我阵亡，被敌法师击杀','You died to Anti-Mage']
  ];
  for(const [cn,en] of detailLabels) assert.equal(context.window.translateDisplay(cn),en);
  change({target:{closest:()=>({dataset:{lang:'zh-CN'}})}});
  for(const [cn] of detailLabels) assert.equal(context.window.translateDisplay(cn),cn);
  assert.equal(stored,'zh-CN');
  assert.equal(picker.value,'zh-CN');
  assert.equal(context.document.documentElement.lang,'zh-CN');
  assert.deepEqual(labels.map(n=>n.data),original);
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
  const mirror=run('mirrorStats(a,b,false,"opendota",false,{gpm:620,xpm:750})');
  assert.equal(mirror.match(/pace-first/g).length,1);
  assert.match(mirror,/GPM/);
  assert.match(mirror,/XPM/);
  const fallback=run('a.player.gpm=521;b.player.gpm=457;mirrorStats(a,b,false,"stratz",false,{gpm:521})');
  assert.match(fallback,/521<.*GPM（全局）.*457</);
  assert.doesNotMatch(fallback,/净值|620|590|pace-first/);
  assert.match(run('mirrorStats(a,b,true,"stratz",true)'),/<small>GPM<\/small>/);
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

test('minute cards and compact rows use selected replay samples, never final totals',()=>{
  const {run,context}=environment();
  run(read('src/ui/matchList.js'));
  const p={k:11,d:4,a:16,hd:30000,level:23,kda:[],g:[],levels:[],x:[],hdt:[],lht:[],dnt:[]};
  context.row={m:{src:'replay',dur:2000},an:{me:p}};
  p.kda[10]=[0,2,3];p.g[10]=2163;p.levels[10]=6;p.hdt[10]=3261;
  p.lht[10]=24;p.dnt[10]=6;p.x[10]=3000;
  p.kda[20]=[5,3,7];p.g[20]=8000;p.levels[20]=12;p.hdt[20]=10000;
  p.lht[20]=95;p.dnt[20]=9;p.x[20]=10000;
  const html=(minute=10)=>run('minuteHtml(row,'+minute+')');
  for(const expected of ['20 分钟 K/D/A','5<i>/</i>','95/9','8,000','10,000','等级</span><b>12']) assert.ok(html(20).includes(expected));
  assert.doesNotMatch(html(20),/30,000|>23<|>11</);
  run(read('src/ui/maps.js'));
  run('S.tab="matches"; S.T=20; Object.assign(row,{hero:1,id:1,start:1,win:true,dur:2000,k:11,d:4,a:16})');
  assert.match(run('gameLine(row,false,true)'),/5\/3\/7/);
  assert.doesNotMatch(run('gameLine(row,false,true)'),/11\/4\/16/);
  run('S.T=ALL');
  assert.match(run('gameLine(row,false,true)'),/11\/4\/16/);
  context.row.m.dur=1199;
  assert.doesNotMatch(html(20),/8,000|95\/9|10,000/);
  context.row.m.dur=2000;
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
  assert.match(run('matchWhy(row)[0]'),/中路 10 分钟 被碾压 · 人均经济落后 750 · 人均经验落后 2,000/);
  assert.doesNotMatch(run('matchMap(row)'),/lane-marker|◆/);
  assert.match(run('matchMap(row)'),/ln me/);
  for(const lane of Object.values(lanes)) lane.verdict='draw';
  assert.equal(run('matchWhy(row).length'),0);
  assert.match(run('S.T=20; matchWhy(row)[0]'),/1号位（你） 20 分钟 碾压 · 经济领先 3,200$/);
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

function phaseLogFixture(){
  const {run}=environment();
  run(`const key="npc_dota_hero_h3", kill={time:600,key};
    const source={match_id:10,duration:2481,players:[
      {player_slot:0,hero_id:1,lane:1,kills:0,kills_log:[],deaths:2,assists:3,
       times:[-60,0,600,1200,2100,2460],gold_t:[0,0,3200,6800,12000,14200],
       networth_t:[0,600,3000,2700,9500,11000],net_worth:11200,
       hero_damage_t:[0,0,1000,1800,3200,3700],hero_damage:3900,
       tower_damage_t:[0,0,0,150,200,400],tower_damage:450,
       hero_healing_t:[0,0,120,210,300,420],hero_healing:270,
       deaths_log:[{time:600,gold_lost:0},{time:1200,gold_lost:180}],
       assists_log:[kill,{time:601,key},{time:2100,key}]},
      {player_slot:1,hero_id:2,lane:1,kills:2,kills_log:[kill,{time:2100,key}]},
      {player_slot:128,hero_id:3,lane:3}
    ]};
    for(const player of source.players){
      player.times=source.players[0].times;
      player.gold_t=source.players[0].gold_t;
      player.xp_t=[0,0,2800,6500,11000,12500];
    }
    const build=()=>adaptOpenDota(source,id=>"h"+id);
    const match=build(), p=match.players[0];
    const stage=t=>windowStats(match,tempoPlayer(match,p,t===LATE?ALL:t),t);`);
  return run;
}

test('OpenDota phase boundaries preserve unmatched assists and count only verified ganks',()=>{
  const run=phaseLogFixture();
  const [early,mid,third,late,full]=run('[10,20,35,LATE,ALL].map(stage)');
  assert.deepEqual([early,mid,third,late].map(w=>[w.a,w.d,w.goldLost]),
    [[1,1,0],[1,1,180],[1,0,0],[0,0,0]]);
  assert.equal(early.gankAssists,1);
  assert.equal(mid.gankAssists,null);
  assert.equal(mid.partial,true);
  assert.equal(full.gankAssists,1);
  assert.equal(full.a,3);
  assert.equal(full.goldLost,180);
  run('source.players[1].kills_log.push(kill)');
  assert.equal(run('build().players[0].assistLog.length'),1);
});

test('minute deltas preserve net worth losses and use separate terminal healing',()=>{
  const run=phaseLogFixture();
  const mid=run('stage(20)'),late=run('stage(LATE)');
  assert.equal(mid.netWorthDelta,-300);
  assert.equal(mid.heroDamage,800);
  assert.equal(mid.towerDamage,150);
  assert.equal(mid.healing,90);
  assert.equal(late.heroDamage,700);
  assert.equal(late.healingThrough,41);
  assert.equal(late.healing,120);
  assert.equal(run('stage(ALL).healing'),270);
  assert.equal(run('p.hdt[9]'),null);
  assert.equal(run('p.hdt[10]'),1000);
  assert.equal(run('p.hdt[10]=null;stage(20).heroDamage'),null);
});

test('incomplete logs never fabricate assists or death costs',()=>{
  const run=phaseLogFixture();
  run('source.players[0].assists_log.pop();delete source.players[0].deaths_log[1].gold_lost;const badMatch=build(),incompletePlayer=badMatch.players[0]');
  assert.equal(run('incompletePlayer.assistTimes'),null);
  assert.equal(run('tempoPlayer(badMatch,incompletePlayer,10).a'),undefined);
  assert.equal(run('phaseTotals(incompletePlayer,10,20,false,false).goldLost'),null);
  assert.equal(run('phaseTotals(incompletePlayer,0,10,false,false).goldLost'),0);
  run('source.players[0].deaths_log.pop();source.players[0].kills=2;const incomplete=build()');
  assert.equal(run('tempoPlayer(incomplete,incomplete.players[0],10).d'),undefined);
  assert.equal(run('tempoPlayer(incomplete,incomplete.players[0],10).k'),undefined);
});

test('legacy cache refresh fills phase data once and survives canonical round trip',()=>{
  const run=phaseLogFixture();
  run(read('src/app/query.js'));
  run(`const old=JSON.parse(JSON.stringify(match));
    for(const q of old.players) for(const key of ['phaseData','dl','deathLoss','assistLog','assistTimes','nwt','hdt','healt','tdt','heal']) delete q[key];
    old.players[0].score=9;
    const repaired=supplementMinutes(old,match);
    const saved=canonicalMatch(JSON.parse(JSON.stringify(repaired)),'opendota');`);
  assert.ok(run('needsReviewData(old) && !needsReviewData(repaired)'));
  assert.equal(run('repaired.players[0].score'),null);
  assert.equal(run('saved.players[0].assistLog.length'),2);
  assert.equal(run('saved.players[0].deathLoss[1]'),180);
  assert.equal(run('saved.players[0].nwt[20]'),2700);
  assert.equal(run('saved.players[0].healt[41]'),420);
});

function combatFixture(){
  const {run}=environment();
  run(`const players=Array.from({length:10},(_,i)=>({player_slot:i<5?i:i+123,hero_id:i+1}));
    const actions={ability_uses:{test_spell:2},item_uses:{blink:1},
      ability_targets:{test_spell:{npc_dota_hero_h6:1,npc_dota_hero_h2:2}}};
    Object.assign(players[0],actions,{
      damage:{npc_dota_hero_h6:250,npc_dota_hero_h1:110,npc_dota_hero_h2:55,npc_dota_creep:1},
      damage_taken:{npc_dota_hero_h7:90},damage_targets:{test_spell:{npc_dota_hero_h6:250}}});
    const fightPlayers=players.map((_,i)=>({damage:i*100,deaths:i===1?1:0,gold_delta:i<5?25:-10,
      xp_delta:i<5?100:75,buybacks:0,healing:50}));
    Object.assign(fightPlayers[0],actions,{killed:{npc_dota_hero_h6:1}});
    const raw={match_id:42,duration:2300,players,teamfights:[
      {start:590,end:600,players:fightPlayers},{start:595,end:640,players:fightPlayers}],
      objectives:[{type:"CHAT_MESSAGE_ROSHAN_KILL",time:600,team:3},
        {type:"CHAT_MESSAGE_AEGIS",time:601,player_slot:128},
        {type:"CHAT_MESSAGE_FIRSTBLOOD",time:210,player_slot:0,victim_player_slot:128},
        {type:"building_kill",time:650,key:"npc_dota_badguys_tower1_bot"},
        {type:"CHAT_MESSAGE_AEGIS",time:2700,player_slot:128}]};
    const match=adaptOpenDota(raw,id=>"h"+id);
    const view=(t,rad=true)=>combatTimeline({m:match,rad},t);
    const first=(rad=true)=>view(10,rad).find(e=>e.kind==="fight");`);
  return run;
}

test('D2 assigns overlapping fights once and flips team swings with perspective',()=>{
  const run=combatFixture();
  assert.equal(run('view(10).filter(e=>e.kind==="fight").length'),1);
  assert.equal(run('view(20).find(e=>e.kind==="fight").start'),595);
  assert.equal(run('view(ALL).length'),6);
  assert.equal(run('first().goldSwing'),175);
  assert.equal(run('first(false).goldSwing'),-175);
  assert.equal(run('first(false).xpSwing'),-125);
  assert.equal(run('first(false).enemyDeaths'),1);
  assert.equal(run('first(false).allies[0].slot'),128);
  assert.equal(run('first().allies[0].kills[0][0]'),128);
  run('match.events.fights[0].players[0].gold=null');
  assert.equal(run('first().goldSwing'),null);
});

test('D2 filters self, allied and creep damage while retaining friendly spell targets',()=>{
  const run=combatFixture();
  const p=run('match.events.combat[0]');
  assert.equal(p.dealt.length,1);
  assert.equal(p.dealt[0][0],128);
  assert.equal(p.taken[0][0],129);
  assert.equal(p.sources[0][1][0][1],250);
  assert.equal(p.casts[0][1].length,2);
  assert.equal(p.abilities[0][1],2);
  assert.equal(p.items[0][0],'blink');
  assert.equal(run('adaptOpenDota(raw,()=>"h6").events.combat[0].dealt.length'),0);
});

test('D2 events preserve objective ownership, slot zero and building side through backups',()=>{
  const run=combatFixture();
  const events=run('canonicalMatch(JSON.parse(JSON.stringify(match)),"opendota").events');
  assert.equal(events.objectives.length,4);
  assert.equal(events.objectives[0].slot,0);
  assert.equal(events.objectives[1].rad,false);
  assert.equal(events.objectives[2].slot,128);
  assert.equal(events.objectives[3].building,'tower1_bot');
  assert.equal(events.objectives[3].rad,false);
  assert.equal(events.buildings.length,0);
  assert.equal(events.fights[0].players[0].healing,50);
  assert.equal(events.combat[0].dealt[0][1],250);
});

test('D2 refreshes D1 caches and escapes skill names in the review',()=>{
  const run=combatFixture();
  run(read('src/app/query.js'));
  run(`const old=JSON.parse(JSON.stringify(match)); delete old.events.combat;
    delete old.events.objectives;delete old.events.fights[0].players[0].gold;
    old.parsed=true;match.parsed=true;
    const repaired=supplementMinutes(old,match);
    match.events.fights[0].players[0].abilities.push(["<unsafe>",3]);`);
  assert.equal(run('repaired.events.fights[0].players[0].gold'),25);
  assert.equal(run('repaired.events.objectives.length'),4);
  const html=run('combatReview({m:match,rad:true,slot:0},10)');
  assert.match(html,/&lt;unsafe&gt;/i);
  assert.doesNotMatch(html,/<unsafe>/);
  assert.match(html,/击杀肉山/);
  assert.doesNotMatch(html,/拾取不朽盾/);
});

function supportFixture(){
  const {run}=environment();
  run(`const players=[
    {player_slot:0,hero_id:1,observer_kills:1,sentry_kills:0,obs_placed:1,obs_log:[{time:-35,ehandle:7}],
      obs_left_log:[{time:325,ehandle:7,attackername:"npc_dota_hero_h1"}],
      camps_stacked:4,creeps_stacked:11,stuns:16.5,
      times:[0,600,1200,2100],camps_stacked_t:[0,1,3,3],
      runes_log:[{time:601,key:"8"},{time:600,key:"5"},{time:0,key:"0"}],
      purchase_log:[{time:1200,key:"blink"},{time:-30,key:"boots"},{time:700,key:"<unsafe>"}]},
    {player_slot:128,hero_id:2,obs_log:[{time:599,ehandle:10},{time:620,ehandle:11}],
      obs_left_log:[{time:601,ehandle:10,attackername:"npc_dota_hero_h1"},
        {time:601,ehandle:10,attackername:"npc_dota_hero_h1"},
        {time:980,ehandle:11,attackername:"npc_dota_hero_h2"},
        {time:1200,ehandle:999,attackername:"npc_dota_hero_h1"}]}];
    for(const p of players){
      p.times=[0,600,1200,2100];
      p.gold_t=[0,2500,7200,13000];
      p.xp_t=[0,2800,6300,14500];
    }
    const build=()=>adaptOpenDota({match_id:3,duration:2440,players},id=>"h"+id);
    const m=build(),s=m.events.support[0],get=t=>supportStats(m,s,t);`);
  return run;
}

test('D3 matches enemy ward handles once, excludes expirations and preserves pregame setup',()=>{
  const run=supportFixture();
  assert.equal(run('get(10).obs.count'),1);
  assert.equal(run('get(10).obs.kills'),0);
  assert.equal(run('get(20).obs.kills'),1);
  assert.equal(run('JSON.stringify(get(20).obs.removed)'),'[[601,128,2]]');
  assert.equal(run('m.events.support[1].obs.removed'),null);
  assert.equal(run('get(20).sen.kills'),0);
  assert.equal(run('get(20).sen.count'),null);
  assert.equal(run('s.obs.kills=2;get(20).obs.kills'),null);
  assert.equal(run('get(ALL).obs.kills'),2);
});

test('D3 keeps stack deltas, wisdom runes, item timestamps and match totals distinct',()=>{
  const run=supportFixture();
  assert.equal(run('JSON.stringify([10,20,35,LATE,ALL].map(t=>get(t).stacks))'),'[1,2,0,1,4]');
  assert.equal(run('get(20).creeps'),null);
  assert.equal(run('get(ALL).creeps'),11);
  assert.equal(run('get(10).pickups'),2);
  assert.equal(run('get(20).pickups'),0);
  assert.equal(run('get(20).wisdom'),1);
  assert.equal(run('get(20).stuns'),null);
  assert.equal(run('get(ALL).stuns'),16.5);
  assert.equal(run('JSON.stringify(get(20).purchases)'),'[[1200,"blink"]]');
  assert.equal(run('get(10).purchases[0][0]'),-30);
  assert.equal(run('s.stackTimeline[10]=null;get(20).stacks'),null);
});

test('D3 survives cache enrichment and backup restore without changing D2 events',()=>{
  const run=supportFixture();
  run(read('src/app/query.js'));
  run(`const old=JSON.parse(JSON.stringify(m));delete old.events.support;
    const updated=supplementMinutes(old,m);
    const restored=canonicalMatch(JSON.parse(JSON.stringify(updated)),"opendota");`);
  assert.ok(run('needsReviewData(old) && !needsReviewData(updated)'));
  assert.ok(run('updated.events.combat===old.events.combat && !old.events.support'));
  assert.equal(run('restored.events.support[0].obs.removed[0][2]'),2);
  assert.equal(run('restored.events.support[0].runes.length'),3);
});

test('D3 review respects selected phase and hides empty sources',()=>{
  const run=supportFixture();
  const html=run('supportReview({m,slot:0,rad:true},20)');
  assert.match(html,/10:01/);
  assert.match(html,/20:00/);
  assert.match(html,/blink/);
  assert.doesNotMatch(html,/unsafe|boots|眩晕时长/);
  assert.equal(run('supportReview({m:{events:null}},ALL)'),'');
});

function fusionFixture(){
  const run=replayFixture();
  run(`const od=canonicalMatch({id:m.id,dur:Math.floor(m.dur),parsed:true,
    events:{buildings:[],buybacks:[],absences:[],fights:[],support:[{slot:0,stuns:12}]},
    players:m.players.map((p,i)=>({slot:p.slot,hero:p.hero,k:p.k,d:p.d,a:p.a,hd:p.hd+100,
      td:0,heal:12,phaseData:true,level:20,g:Array(11).fill(4000),nwt:Array(11).fill(3200),
      assistTimes:Array(p.a).fill(150),dl:Array(p.d).fill(300),deathLoss:Array(p.d).fill(25)}))},"opendota");
    const sz=canonicalMatch({id:m.id,dur:m.dur,parsed:true,players:m.players.map(p=>({
      slot:p.slot,hero:p.hero,declaredPosition:p.pos,k:p.k,d:p.d,a:p.a,g:Array(21).fill(9999)
    }))},"stratz");`);
  return run;
}

test('D4 merges by identity, preserves replay evidence and tracks conflicting final stats',()=>{
  const run=fusionFixture();
  run(`m.players[0].g[10]=null;
    const before=JSON.stringify([m,od]);
    const merged=fuseMatches(od,m),p=merged.players[0];
    const info=(key,t)=>fieldQuality(merged,p,key,t);`);
  assert.equal(run('JSON.stringify([m,od])===before'),true);
  assert.equal(run('merged.src'),'replay');
  assert.equal(run('JSON.stringify(p.kda)===JSON.stringify(m.players[0].kda)'),true);
  assert.equal(run('info("hd").status'),'conflicting');
  assert.equal(run('info("hd").source'),'opendota');
  assert.equal(run('info("k").status'),'verified');
  assert.equal(run('info("td").value'),0);
  assert.equal(run('info("g",10).source'),'opendota');
  assert.equal(run('info("g",9).source'),'replay');
  assert.equal(run('info("g",120).status'),'missing');
  assert.equal(run('p.deathLoss.length===p.d && merged.events.support[0].stuns===12'),true);
  assert.ok(run('merged.players.every(p=>p.score===rating10(roleEntry(reviewFrames({m:merged,rad:true})[4],p)?.role?.performance))'));
});

test('healing scope requires a complete curve and unique allied targets, excluding self and illusions',()=>{
  const run=fusionFixture();
  run(`const ps=m.players.map(p=>({player_slot:p.slot,hero_id:p.hero}));
    const key=id=>"npc_dota_hero_h"+id, healer=ps[0], ally=ps.find(q=>q!==healer && q.player_slot<128);
    healer.hero_healing=7336;
    healer.healing={[key(healer.hero_id)]:17400,["illusion_"+key(ally.hero_id)]:123};
    const observed=series=>odAllyHealing(healer,ps,120,id=>"h"+id,series).allyHeal;`);
  assert.equal(run('observed([0,0,0])'),0);
  assert.equal(run('observed([0,null,0])'),undefined);
  assert.equal(run('observed([0,0,2])'),undefined);
  assert.equal(run('healer.healing[key(ally.hero_id)]=125;observed([0,0,125])'),125);
  assert.equal(run('ally.hero_id=healer.hero_id;observed([0,0,125])'),undefined);
});

test('fusion reconciles verified ally healing in either order and on refresh, preserving real conflicts',()=>{
  const run=fusionFixture();
  run(`const rp=m.players[0], api=od.players[0];
    rp.heal=0; api.heal=7336;
    const prior=fuseMatches(m,od);
    const quality=match=>fieldQuality(match,match.players[0],"heal").status;
    api.allyHeal=0;`);
  assert.equal(run('quality(prior)'),'conflicting');
  for(const expr of ['fuseMatches(od,m)','fuseMatches(m,od)','fuseMatches(prior,od)']){
    const result=run('('+expr+').players[0]');
    assert.equal(result.heal,0);
    assert.equal(result.reportedHeal,7336);
    assert.equal(run('quality('+expr+')'),'verified');
  }
  assert.equal(run('api.allyHeal=125;quality(fuseMatches(m,od))'),'conflicting');
  assert.equal(run('api.heal'),7336);
  assert.equal(run('rp.heal'),0);
});

test('replay rate rounding preserves observed API rates and genuine conflicts on cache refresh',()=>{
  const run=fusionFixture();
  run(`Object.assign(m.players[0],{gpm:410,xpm:828});
    Object.assign(od.players[0],{gpm:409,xpm:824});
    const merged=fuseMatches(m,od),p=merged.players[0];
    const status=k=>fieldQuality(merged,p,k).status;`);
  assert.equal(run('status("gpm")'),"observed");
  assert.equal(run('status("xpm")'),"observed");
  assert.equal(run('status("hd")'),"conflicting");
  run(`merged.ratingVersion=33;
    merged.provenance.conflicts.push({slot:p.slot,field:"gpm",source:"replay",value:410},
      {slot:p.slot,field:"xpm",source:"replay",value:840});
    readMatch(merged);`);
  assert.equal(run('status("gpm")'),"observed");
  assert.equal(run('status("xpm")'),"conflicting");
});

test('D4 rejects unrelated matches, differing teams, duplicate slots and account conflicts',()=>{
  const run=fusionFixture();
  assert.ok(run('fuseMatches(m,{...od,id:1})===null && fuseMatches(m,{...od,dur:m.dur+30})===null'));
  assert.equal(run('fuseMatches({...m,rw:true,winnerKnown:true},{...od,rw:false,winnerKnown:true})'),null);
  assert.equal(run('od.players[0].acc=77;m.players[0].acc=55;fuseMatches(m,od)'),null);
  assert.ok(run('od.players[0].acc=4294967295;!!fuseMatches(m,od)'));
  assert.equal(run('od.players[0].slot=1;fuseMatches(m,od)'),null);
  assert.equal(run('sz.players[0].rad=!sz.players[0].rad;fuseMatches(m,sz)'),null);
});

test('D4 never treats STRATZ net worth as earned gold, even with different slot order',()=>{
  const run=fusionFixture();
  run(`m.players[0].g[10]=null;
    [sz.players[0].slot,sz.players[1].slot]=[sz.players[1].slot,sz.players[0].slot];
    const merged=fuseMatches(m,sz),p=merged.players[0]`);
  assert.equal(run('p.g[10]'),null);
  assert.equal(run('p.nwt[10]'),9999);
  assert.equal(run('fieldQuality(merged,p,"nwt",10).source'),'stratz');
  assert.equal(run('p.declaredPosition'),run('sz.players[0].declaredPosition'));
  assert.equal(run('fieldQuality(merged,p,"gpm").status'),'estimated');
});

test('D4 source evidence survives backups, repeated fusion and three sources',()=>{
  const run=fusionFixture();
  run(`const merged=fuseMatches(fuseMatches(m,od),sz);
    const restored=canonicalMatch(JSON.parse(JSON.stringify(merged)),merged.src);
    const again=fuseMatches(restored,od);`);
  assert.equal(run('restored.provenance.sources.length'),3);
  assert.ok(run('JSON.stringify(merged.provenance)===JSON.stringify(restored.provenance)'));
  assert.equal(run('again.provenance.conflicts.length'),run('merged.provenance.conflicts.length'));
  assert.equal(run('fieldQuality(again,again.players[0],"hd").source'),'opendota');
});

test('D4 rejects an unrelated OpenDota response before applying any replay overrides',()=>{
  const run=replayFixture();
  assert.ok(run(`adaptReplay(demo,{match_id:1,players:[{player_slot:0,kills:300}]},null,
    {lastModified:0},id=>names[id][2],()=>0).players[0].k===m.players[0].k`));
});

test('D4 preserves replay death timestamps while accounting for OpenDota losses independently',()=>{
  const run=fusionFixture();
  run(`const index=m.players.findIndex(p=>p.d>0);
    const merged=fuseMatches(m,od),p=merged.players[index];`);
  assert.ok(run('JSON.stringify(p.dl)===JSON.stringify(m.players[index].dl)'));
  assert.equal(run('phaseTotals(p,0,10,false,false).goldLost'),run('p.d*25'));
  assert.equal(run('fieldQuality(merged,p,"lossTimes",0).source'),'opendota');
});

test('D4 selected replay refresh merges once and leaves the source object unchanged',async()=>{
  const run=fusionFixture();
  run(read('src/app/query.js'));
  run(`const row={id:m.id,m};cache[m.id]=m;S.offline=false;S.run=42;S.tab="matches";
    let requests=0;const api=async()=>{requests++;return od};
    adaptOpenDota=x=>x;saveCache=async()=>true;`);
  await run('refreshPhaseData(row)');
  await run('refreshPhaseData(row)');
  assert.equal(run('requests'),1);
  assert.ok(run('row.m!==m && row.m===cache[row.id] && row.m.src==="replay"'));
  assert.equal(run('m.provenance.sources.length'),1);
});

function szFixture(){
  const {context,run}=environment();
  run(`const raw={id:77,parsedDateTime:1,durationSeconds:2520,players:Array.from({length:10},(_,i)=>({
    isRadiant:i<5,playerSlot:i,hero:{id:i+11},lane:"SAFE_LANE",position:"POSITION_"+(1+i%5),
    kills:0,deaths:0,assists:0,networth:16000,level:4,heroHealing:400,heroDamage:4000,
    goldPerMinute:400,experiencePerMinute:500,towerDamage:360,
    stats:{networthPerMinute:[600,...Array(42).fill(5000)],experiencePerMinute:Array(42).fill(500),
      heroDamagePerMinute:Array(42).fill(90),towerDamagePerMinute:Array(42).fill(8),
      healPerMinute:Array(42).fill(9),level:[-88,60,600,645],lastHitsPerMinute:[1,2,3,4],
      assistEvents:[],deathEvents:[],killEvents:[]}
  }))};
  const [killer,helper,,,,victim]=raw.players;
  killer.kills=helper.assists=victim.deaths=2;
  for(const time of [600,2200]){
    killer.stats.killEvents.push({time,target:16});
    helper.stats.assistEvents.push({time,target:16});
    victim.stats.deathEvents.push({time,goldLost:77});
  }
  const build=()=>adaptStratz(raw,id=>"h"+id);
  const m=build(),row={m,rad:true},frames=reviewFrames(row);`);
  return {context,run};
}

test('D5 STRATZ keeps late ganks, death costs, actual levels and minute deltas',()=>{
  const {run}=szFixture();
  assert.equal(run('tempoPlayer(m,m.players[1],10).a'),1);
  assert.equal(run('tempoPlayer(m,m.players[1],10).level'),3);
  assert.equal(run('tempoPlayer(m,m.players[1],10).estimated'),false);
  assert.equal(run('m.players[0].lht[4]'),10);
  assert.equal(run('roleEntry(frames[3],m.players[1]).window.gankAssists'),1);
  assert.equal(run('roleEntry(frames[4],m.players[0]).window.gankKills'),2);
  assert.equal(run('roleEntry(frames[3],m.players[5]).window.goldLost'),77);
  assert.equal(run('roleEntry(frames[1],m.players[0]).window.heroDamage'),900);
  assert.equal(run('roleEntry(frames[1],m.players[0]).window.healing'),90);
  assert.equal(run('roleEntry(frames[1],m.players[0]).window.towerDamage'),80);
  assert.equal(run('m.players[0].nwt[0]'),600);
});

test('D5 STRATZ gaps and ambiguous victims stay unknown',()=>{
  const {run}=szFixture();
  run(`victim.stats.deathEvents.pop();
    helper.stats.heroDamagePerMinute[4]=null;
    helper.stats.level=[1,2,3,4];
    const badMatch=build();`);
  assert.equal(run('badMatch.players[1].assistLog.length'),0);
  assert.equal(run('badMatch.players[1].assistTimes.length'),2);
  assert.equal(run('badMatch.players[5].hasDeaths'),false);
  assert.equal(run('badMatch.players[0].kl[0][1]'),null);
  assert.equal(run('badMatch.players[1].levels.length'),0);
  assert.equal(run('sampleAt(badMatch,badMatch.players[1].hdt,10)'),null);
});

test('D5 STRATZ enrichment translates victim slots and preserves native death clocks',()=>{
  const {run}=szFixture();
  run(`const native=canonicalMatch({...m,players:m.players.map(p=>({...p,slot:p.slot===128?129:p.slot===129?128:p.slot,
      dl:p.d?[590,2190]:[],deathLoss:[],assistLog:null,assistTimes:null}))},"opendota");
    const result=fuseMatches(native,m);`);
  assert.equal(run('result.players[1].assistLog[0][1]'),129);
  assert.equal(run('result.players[5].dl[0]'),590);
  assert.equal(run('result.players[5].lossTimes[0]'),600);
  assert.equal(run('fieldQuality(result,result.players[1],"assistTimes").source'),'stratz');
});

function szApi(){
  const {context,run}=environment();
  context.document.getElementById=()=>({value:"test"});
  run(read('src/api/stratz.js'));
  run(`const calls=[],queue=[];
    async function fetch(url,init){
      calls.push(JSON.parse(init.body));
      const {status=200,...body}=queue.shift();
      return {status,ok:status===200,json:async()=>body};
    }`);
  return run;
}

test('D5 introspection only enables advertised extensions and preserves required fields',async()=>{
  const run=szApi();
  run('queue.push({data:{MatchPlayerStatsType:{fields:[{name:"healPerMinute"},{name:"assistEvents"}]}}})');
  await run('szDiscover()');
  assert.match(run('szFrag()'),/healPerMinute/);
  assert.doesNotMatch(run('szFrag()'),/heroDamagePerMinute/);
  assert.match(run('szFrag()'),/networthPerMinute/);
});

test('D5 drops rejected fields on GraphQL 400 and remembers the decision across batches',async()=>{
  const run=szApi();
  run(`queue.push({status:400,errors:[{message:"Cannot query field 'target' on type 'MatchPlayerStatsAssistEventType'."}]},
    {data:{m0:{id:1},m1:null}},{data:{m0:{id:2}}});`);
  const first=await run('stratzMatches([1,2])');
  assert.equal(first[0].id,1);
  assert.equal(first[1],null);
  await run('stratzMatches([2])');
  assert.equal(run('calls.length'),3);
  assert.match(run('calls[2].query'),/killEvents \{ time target/);
  assert.doesNotMatch(run('calls[2].query'),/assistEvents \{ time target/);
});

test('D5 never retries HTTP authorization or rate failures',async()=>{
  for(const status of [401,403,429]){
    const run=szApi();
    run('queue.push({status:'+status+'})');
    await assert.rejects(run('stratzMatches([1])'));
    assert.equal(run('calls.length'),1);
  }
});

test('D5 repeated validation failures fall back to the basic query and preserve partial data',async()=>{
  const run=szApi();
  run(`queue.push({errors:[{message:"Cannot query field 'level' on type 'MatchPlayerType'"}]},
    {errors:[{message:"Cannot query field 'healPerMinute'"}]},
    {data:{m0:{id:1},m1:null},errors:[{message:"Unavailable"}]});`);
  const result=await run('stratzMatches([1,2])');
  assert.equal(run('calls.length'),3);
  assert.doesNotMatch(run('calls[2].query'),/heroHealing|assistEvents|goldLost|heroDamagePerMinute/);
  assert.match(run('calls[2].query'),/killEvents/);
  assert.equal(result[0].id,1);
  assert.equal(result[1],null);
});

test('D5 refreshes the selected legacy STRATZ match once even when OpenDota fails',async()=>{
  const {run}=szFixture();
  run(read('src/app/query.js'));
  run(`const old=JSON.parse(JSON.stringify(m));
    for(const p of old.players){delete p.nwt;delete p.hdt;p.kl.forEach(e=>e[1]=null)}
    const selected={id:m.id,m:old};
    cache[m.id]=old; S.szUse=true; S.offline=false; S.tab="matches";
    const szToken=()=>"test",api=async()=>{throw Error("offline")};
    let requests=0;
    const stratzMatches=async()=>{requests++;return [raw]};
    saveCache=async()=>true;HEROES[16]=["","","h16"];`);
  await run('refreshPhaseData(selected)');
  await run('refreshPhaseData(selected)');
  assert.equal(run('requests'),1);
  assert.equal(run('selected.m.players[0].hdt[10]'),900);
  assert.equal(run('selected.m.players[0].kl[0][1]'),'npc_dota_hero_h16');
});

function movementFixture(){
  const code=read('src/replay/import.js');
  const movement=new Function(code.slice(code.indexOf('function replayMovement('),
    code.indexOf('function reconcileKills('))+';return replayMovement')();
  const players=Array.from({length:10},(_,pid)=>({pid,team:pid<5?2:3}));
  const states=new Map(players.map(({pid})=>[pid,{trace:Array.from({length:46},(_,t)=>({
    x:pid===4 && t<15?6000:0,y:0,hp:90,mana:70,alive:true,k:0,d:0,a:t>16?1:0,
    damage:t*5,tower:0,lh:t
  }))}]));
  return {players,states,movement};
}

test('D6 movement records 15-second follow-up and a single local fight without retaining traces',()=>{
  const {players,states,movement}=movementFixture();
  movement(players,states,[[20,0,5],[22,1,6],[24,2,7]]);
  assert.deepEqual(players[4].jumps,[[15,6000,4,5,1,0]]);
  assert.ok(players.every(p=>p.clashes.length===1 && !p.trace));
  assert.deepEqual(players[0].clashes[0],[20,0,90,70,100,0,20,1,0]);
});

test('D6 rejects respawns, missing samples, isolated deaths and distant second deaths',()=>{
  for(const mode of ['respawn','gap']){
    const {players,states,movement}=movementFixture();
    if(mode==='respawn') states.get(4).trace[14].alive=false;
    else delete states.get(4).trace[14];
    states.get(6).trace[22].x=7000;
    movement(players,states,[[20,0,5],[22,1,6]]);
    assert.equal(players[4].jumps.length,0);
    assert.equal(players[0].clashes.length,0);
  }
});

test('D6 scrolls require one continuous matching jump and unresolved targets remain unknown',()=>{
  const {run}=environment();
  run(`const ps=[{slot:0,hero:1},{slot:128,hero:2}];
    const actions=[10,40,70,100].map(t=>[t,"npc_dota_hero_h1","item_tpscroll",null,6]);
    actions.push([600,"npc_dota_hero_h1","h1_spell","npc_dota_hero_h2",5],
      [601,"npc_dota_hero_h1","h1_spell","unknown",5]);
    const jumps=[[14,4000,2,1,2,0],[44,3000,1,0,1,42],[73,2400,0,0,0,45],[75,2500,1,0,0,45]];
    replayTactics({actions,players:[{jumps},{}]},ps,id=>"h"+id);
    const player=canonicalPlayer(ps[0],false,()=>"");
    const phase=t=>tacticsPeriod({dur:1800},player,t);`);
  assert.equal(run('phase(10).arrivals'),1);
  assert.equal(run('phase(10).teleports.length'),4);
  assert.equal(run('phase(10).teleports[0][5]'),2);
  assert.equal(run('phase(10).skills'),1);
  assert.equal(run('phase(20).skills'),1);
  assert.equal(run('phase(20).actions[0][2][0][1]'),null);
  assert.equal(run('player.tactics.actions[1][2][0][1]'),128);
});

test('D6 replay evidence survives backups, fusion and older replays render without the panel',()=>{
  const run=fusionFixture();
  assert.equal(run('tacticsReview({m},ALL)'),"");
  run(`m.players[0].tactics={actions:[[5,"test_spell",[[140,null]]],[6,"<unsafe>",[[41,null]]]],
    teleports:[[25]],clashes:[[92,750,92,75,800,0,1,1,0]]};
    const merged=fuseMatches(od,m);
    const restored=canonicalMatch(JSON.parse(JSON.stringify(merged)),"replay");`);
  const html=run('tacticsReview({m:restored,slot:0,rad:true},10)');
  assert.match(html,/Test Spell/);
  assert.match(html,/未确认位移/);
  assert.doesNotMatch(html,/unsafe|NaN|undefined/);
  assert.equal(run('tacticsReview({m:restored},20)'),"");
});

test('R1 overlapping fights count once and missing activity stays unknown',()=>{
  const run=closingFixture(9153367662,129);
  run(`const f=(start,damage)=>({start,end:start+20,players:[{slot:0,damage,deaths:0,healing:0}]});
    const observed=fights=>fightParticipation({events:{fights}},{slot:0});`);
  assert.equal(run('observed([f(1,300),f(15,400),f(50,0)])'),.5);
  assert.equal(run('observed([f(1,null)])'),null);
  assert.equal(run('observed([])'),null);
  assert.ok(run('rateMatch(match).players.every(p=>p.evidence.features.resourceShare>0)'));
});

test('rating weights reconcile across phases, including omitted fields',()=>{
  for(const id of [9153367662,9152020331]){
    const run=closingFixture(id,130);
    for(const {evidence:e} of run('rateMatch(match).players')){
      for(const part of [e,...e.phases]){
        if(part.base==null) continue;
        const sum=key=>part.breakdown.reduce((n,x)=>n+x[key],0);
        assert.equal(sum('weight'),100);
        assert.ok(Math.abs(sum('share')-1)<1e-8);
        assert.equal(sum('points'),part.base);
        assert.equal(part.coverage,part.breakdown.filter(x=>x.share).reduce((n,x)=>n+x.weight,0));
      }
      assert.ok(e.adjustments.teamwork+e.adjustments.siege<=10);
      assert.ok(e.adjustments.inactivity+e.adjustments.conduct>=-25);
    }
  }
});

test('unknown assists exclude initiative, confirmed zero assists retain it',()=>{
  const run=closingFixture(9153367662,130);
  const evaluate=missing=>run(`(()=>{
    const p=match.players.find(q=>q.pos===2);
    Object.assign(p,{a:0,hasAssists:true,missing:${JSON.stringify(missing)},assistLog:[]});
    return rateMatch(match).players.find(q=>q.slot===p.slot).evidence.breakdown.find(x=>x.key==="initiative");
  })()`);
  assert.equal(evaluate(['a']).share,0);
  assert.equal(evaluate([]).share,.5);
});

test('frozen sample retains tempo leaders and responsibility decisions',()=>{
  const baseline=require('./ratings-v1.48.0.json');
  const current=require('./rating-baseline')();
  for(const [id,m] of Object.entries(baseline)){
    assert.equal(current[id].leader,id==="9153367662"?7:m.leader,id);
    // 9154403947: two estimated picks no longer erase the carry deficit.
    assert.equal(current[id].pressure,id==="9154403947"?6:m.pressure,id);
    for(const p of m.players){
      const after=current[id].players.find(q=>q.slot===p.slot);
      const tempoByRole={
        9147168490:[44.8,45.3,53.1,72.3,41.8,33.6,25.8,27.2,33.1,43.5],
        9147270603:[57.2,34.4,67.4,49.1,20.6,39.2,75.4,47,38.3,38.2],
        9151153252:[37.8,58.2,43.7,32.4,33.2,29.6,33,26.3,39,26.4],
        9152020331:[45.9,51.1,38,35,44.4,47.8,60.5,73.8,31.6,45.2],
        9153367662:[43,56.8,41.2,55.5,45.6,36.6,46.8,37,72.4,64.8],
        9154403947:[26.5,25.4,25.9,23.4,33.8,51.6,72.8,58.5,65.1,66.4]
      };
      assert.ok(after.eventTempo>=-2 && after.eventTempo<=3);
      assert.equal(Math.round((after.tempo-after.eventTempo)*10)/10,tempoByRole[id][m.players.indexOf(p)],id+" slot "+p.slot);
      assert.equal(after.overall==null,p.overall==null);
    }
  }
});

test('support impact requires distinct observed contributions and respects role confidence',()=>{
  const run=closingFixture(9153367662,130);
  run(`const supportPlayer={slot:1,pos:5,heal:0};
    const utilityTest={dur:1800,events:{support:[{slot:1,stuns:120}]}};
    const impact=()=>supportImpact(utilityTest,supportPlayer);`);
  assert.equal(run('impact()'),null);
  assert.equal(run('supportPlayer.heal=2500;impact().score'),75+2500/240);
  assert.equal(run('supportPlayer.positionConfidence="low";impact()'),null);
  assert.equal(run('supportPlayer.positionConfidence="high";supportPlayer.pos=3;impact()'),null);
});

test('observed support utility stays within its own allocation and leaves core ratings unchanged',()=>{
  let gains=0;
  for(const [id,rows] of Object.entries(require('./fixtures/support-impact.json'))){
    const run=closingFixture(id,130);
    const before=run('rateMatch(match).players');
    const after=run(`payload.players.forEach(p=>Object.assign(p,${JSON.stringify(rows)}.find(q=>q.player_slot===p.player_slot)));
      rateMatch(adaptOpenDota(payload,id=>names[id][2])).players`);
    for(const p of after){
      const old=before.find(q=>q.slot===p.slot);
      const delta=p.overall-old.overall;
      if(p.position<4) assert.equal(delta,0);
      else {
        assert.ok(Math.abs(delta)<=(p.position===4?15:30));
        const parts=p.evidence.breakdown;
        assert.ok(parts.some(x=>x.key==='damage'));
        assert.ok(parts.some(x=>x.key==='supportCare'));
        if(delta>0) gains++;
      }
    }
  }
  assert.ok(gains>0);
});

test('R5 fight efficiency uses pre-fight resources and counts separate observed fights only',()=>{
  const run=closingFixture(9152020331,130);
  run(`const group=Array.from({length:10},(_,slot)=>({slot,pos:1,rad:slot<5,g:Array(40).fill(5000)}));
    const fightAt=start=>({start,end:start+20,players:group.map(p=>({slot:p.slot,damage:500}))});
    const sample={players:group,dur:2400,events:{fights:[fightAt(1200),fightAt(1210),fightAt(1320),fightAt(1440)]}};
    const output=()=>coreFightOutput(sample,group[0]);`);
  assert.equal(run('output().samples.length'),3);
  assert.equal(run('output().score'),50);
  assert.equal(run('group[0].nw=50000;output().score'),50);
  assert.equal(run('group[0].g.fill(10000);output().score'),30);
  assert.equal(run('sample.events.absences=[{start:1320,end:1350}];output()'),null);
  assert.equal(run('sample.events.absences=[];sample.events.fights[2].players[0].damage=0;output()'),null);
  assert.equal(run('sample.events.fights[2].players[0].deaths=1;output().score'),20);
  assert.equal(run('group[1].g[22]=null;output()'),null);
});

test('v17 reallocates core combat weights without adding points',()=>{
  const run=closingFixture(9152020331,130);
  const ratings=run('rateMatch(match).players');
  let counted=0;
  for(const p of ratings){
    const e=p.evidence, term=e.breakdown.find(t=>t.key==='fightOutput');
    if(p.position>3 || !e.features.fights) assert.equal(term,undefined);
    else {
      assert.equal(term.weight,[0,10,6,3][p.position]);
      const source=[null,"damage","initiative","participation"][p.position];
      assert.equal(term.weight+e.breakdown.find(t=>t.key===source).weight,[0,e.breakdown.find(t=>t.key==="farm").weight===30?30:20,50,35][p.position]);
      assert.ok(e.features.fights.samples.length>=3);
      counted++;
    }
  }
  assert.ok(counted>0);
});

test('R6 favorable trades require personal output, reliable deaths and a decisive exchange',()=>{
  const run=closingFixture(9152020331,130);
  run(`const roster=Array.from({length:10},(_,slot)=>({slot,rad:slot<5,d:1}));
    const event={start:700,end:730,players:roster.map(({slot})=>({slot,damage:500,deaths:+[0,5,6,7].includes(slot)}))};
    const sample={dur:1800,players:roster,events:{fights:[event]}};
    const trades=()=>favorableTrades(sample,roster[0]);`);
  assert.equal(run('trades().discount'),.25);
  assert.equal(run('roster[0].d=4;trades().discount'),.5);
  assert.equal(run('event.players[0].damage=0;trades()'),null);
  assert.equal(run('event.players[0].healing=500;trades().discount'),.5);
  assert.equal(run('event.players[5].deaths=0;trades()'),null);
  assert.equal(run('event.players[5].deaths=null;trades()'),null);
  assert.equal(run('event.players[5].deaths=1;sample.events.fights.push({...event,start:720});trades()'),null);
  assert.equal(run('sample.events.fights.pop();sample.events.absences=[{start:720,end:800}];trades()'),null);
  assert.equal(run('sample.events.absences=[];roster[0].missing=["d"];trades()'),null);
});

test('R6 only adjusts full-game survival and preserves actual deaths and tempo',()=>{
  const run=closingFixture(9152020331,130);
  const changes=run(`rateMatch(match).players.filter(p=>p.evidence.features.trades).map(p=>{
    const e=p.evidence, player=match.players.find(q=>q.slot===p.slot);
    return [p.slot,player.d,e.features.trades.discount,e.features.survival,
      roleEntry(frames[4],player).window.d,p.tempo,roleEntry(frames[4],player).window.score];
  })`);
  assert.ok(changes.length>0);
  const duration=run('match.dur');
  for(const [,d,discount,survival,actual,tempo,oldTempo] of changes){
    assert.equal(actual,d);
    assert.equal(tempo,oldTempo);
    assert.equal(survival,Math.max(0,85-22*(d-discount)/(duration/60/10)));
  }
});

test('R7 confirmed gank assists compete with kills without stacking or bypassing survival',()=>{
  const {run}=environment();
  run(`function rotation(k,cross,d=0,known=true){
    const entries=Array.from({length:10},()=>({window:{gpm:500,xpm:500,k:0,d:0,cross:0}}));
    Object.assign(entries[0].window,{k,cross,d});
    if(!known) entries[1].window.cross=null;
    scoreTempoEntries(entries,1);
    return entries[0].window;
  }`);
  assert.equal(run('rotation(0,2).rotationCredit'),17.5);
  assert.equal(run('rotation(0,2,1).rotationCredit'),8.8);
  assert.equal(run('rotation(2,2).rotationCredit'),0);
  assert.equal(run('rotation(0,2,0,false).rotationCredit'),17.5);
  assert.equal(run('rotation(0,10).score'),100);
  assert.equal(run('rotation(0,0).score'),35);
});

test('R7 inconsistent assist counts cannot inflate gank totals',()=>{
  const {players,run}=tempoFixture();
  players.forEach((p,i)=>{
    p.slot=i<5?i:128+i-5;
    p.lane=i>=5?2:1;
    p.heroKey='h'+i;
    p.kl=[];
    p.kda[10]=[0,0,0];
  });
  players[4].kda[10]=[0,0,1];
  players[4].assistLog=[[100,128],[200,129]];
  const w=run('tempoFrame(row,10).pairs[4].enemy.window');
  assert.equal(w.cross,0);
  assert.equal(w.rotationCredit,0);
  assert.equal(w.partial,true);
  assert.equal(w.victims.length,0);
});

test('R8 support lane credit follows proximity to the correct core on either team',()=>{
  for(const side of [0,5]){
    const {players,run}=tempoFixture();
    players.forEach((p,i)=>{p.lane=1;p.slot=i%5+(i>=5?128:0);});
    const core=players[side];
    core.g[10]=6000;
    core.x[10]=6000;
    core.kda[10]=[0,0,0];
    const role=()=>run('tempoFrame(row,10).pairs[4].'+(side?'ally':'enemy')+'.role');
    const original=role();
    assert.equal(original.shared,2);
    core.activity={lane:400,solo:150,withAlly:[0,200,0,0,0]};
    assert.equal(role().shared,0);
    assert.equal(role().features.laneResult,50);
    core.activity.withAlly[4]=100;
    assert.equal(role().shared,1);
    assert.equal(role().features.laneResult,(original.features.laneResult+50)/2);
    core.activity.withAlly[4]=200;
    assert.equal(role().score,original.score);
    core.activity.withAlly[4]=300;
    assert.equal(role().lane.presence,null);
    players[side+4].lane=2;
    assert.equal(role().shared,0);
  }
});

test('R9 lane trading uses the actual opponent, bounds soaking and protects non-damage support',()=>{
  const {players,run}=tempoFixture();
  players.forEach((p,i)=>{
    p.slot=i<5?i:128+i-5;
    p.lane=[0,4,7,8].includes(i)?1:3;
    p.laneHits=[];
    p.positionConfidence='high';
  });
  const [carry,,,,support,,,off,enemy]=players;
  carry.activity={lane:500,solo:0,withAlly:[0,0,0,0,400]};
  carry.g[10]=2200;
  off.laneHits=[[1,130,0,1200,1]];
  enemy.laneHits=[[1,131,0,800,0],[1,131,0,900,1]];
  const readRoles=()=>run('tempoFrame(row,10).pairs.map(pair=>pair.enemy.role)');
  let roles=readRoles();
  const passive=roles[4], pressure=roles[0].lane.trading;
  assert.equal(pressure.enemy.onCore,1700);
  assert.equal(pressure.windows.length,2);
  assert.ok(pressure.eased>0 && pressure.eased<=.2);
  assert.equal(passive.lane.trading.quiet,true);
  assert.ok(passive.lane.trading.adjustment<0);
  assert.equal(passive.shared,0);
  support.healt=Array(11).fill(500);
  assert.equal(readRoles()[4].lane.trading.adjustment,0);
  delete support.healt;
  support.laneHits=[[1,4,130,1800,0],[1,4,131,1000,1]];
  const active=readRoles();
  assert.ok(active[0].farm<roles[0].farm);
  assert.ok(active[4].score>passive.score);
  off.laneHits.push([1,130,4,1500,0]);
  const covering=readRoles()[4];
  assert.ok(covering.lane.trading.adjustment>active[4].lane.trading.adjustment);
  support.kda[10]=[0,4,0];
  const repeated=readRoles()[4];
  assert.equal(repeated.features.laneTrade,covering.features.laneTrade);
  assert.ok(repeated.features.survival<covering.features.survival);
  assert.ok(repeated.lane.trading.adjustment<=0);
  support.laneHits=[];
  assert.ok(readRoles()[4].lane.trading.adjustment<=0);
  delete enemy.laneHits;
  assert.equal(readRoles()[0].lane.trading,null);
});

test('R9 replay damage requires matched teams, names and same-second side lane samples',()=>{
  const {run}=environment();
  run(`const team=Array.from({length:10},(_,i)=>({hero:i+1,slot:i<5?i:128+i-5,rad:i<5}));
    const replay={players:team.map((_,pid)=>({pid})),actions:[],
      laneSamples:Array.from({length:600},()=>team.map((_,pid)=>[pid,pid===6?3:1])),
      laneHits:[[10,'npc_dota_hero_h1','npc_dota_hero_h6',125],
        [20,'npc_dota_hero_h1','npc_dota_hero_h6',75],
        [120,'npc_dota_hero_h1','npc_dota_hero_h6',50],
        [50,'npc_dota_hero_h1','npc_dota_hero_h7',200],
        [10,'npc_dota_hero_h1','npc_dota_hero_h2',300]]};
    function parseHits(){
      const out=team.map(p=>({...p}));
      replayTactics(replay,out,n=>'h'+n);
      return out[0].laneHits;
    }`);
  assert.equal(run('JSON.stringify(parseHits())'),'[[1,0,128,200,0],[1,0,128,50,1]]');
  assert.equal(run('team[2].hero=1;parseHits()'),undefined);
  assert.equal(run('team[2].hero=3;replay.laneSamples.length=479;parseHits()'),undefined);
});

test('R10 resolves first stun, distinct ally follow-up and confirmed kill only once',()=>{
  const {run}=environment();
  run(`const setup=(events,kills=[[107,1,5]])=>{
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i<5?i:128+i-5,rad:i<5,hero:i+1,d:0,dl:[]}));
    replaySupportEvents({players:ps,exchanges:events,kills,dur:1800},ps,new Map(ps.map(q=>[q.pid,q])));
    return supportPlays({players:ps},ps[0],1800);
  };
  const start=[100,2,0,5,1],hit=[102,0,1,5,100],ok=[start,hit];`);
  assert.equal(run('setup(ok).length'),1);
  assert.equal(run('setup([[100,0,0,5,100],start,start,hit]).length'),1);
  assert.equal(run('setup([[99,0,2,5,100],...ok]).length'),0);
  assert.equal(run('setup([start,[102,0,0,5,100]]).length'),0);
  assert.equal(run('setup([start,[105,0,1,5,100]]).length'),0);
  assert.equal(run('setup(ok,[[109,1,5]]).length'),0);
  assert.equal(run('setup(ok,[[107,1,6]]).length'),0);
  assert.equal(run('setup(ok,[]).length'),0);
});

test('R10 low HP heal requires recent enemy damage and complete survival evidence',()=>{
  const {run}=environment();
  run(`function heal(deaths=[],hp=400,d=deaths.length,end=1800){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1,d,dl:deaths}));
    replaySupportEvents({players:ps,dur:1800,kills:[],exchanges:[[95,0,5,1,800],[97,1,0,1,200,hp],
      [97,1,0,1,200,hp]]},ps,new Map(ps.map(q=>[q.pid,q])));
    return supportPlays({players:ps},ps[0],end).length;
  }`);
  assert.equal(run('heal()'),1);
  assert.equal(run('heal([104])'),0);
  assert.equal(run('heal([],400,1)'),0);
  assert.equal(run('heal([],800)'),0);
  assert.equal(run('heal([],400,0,105)'),0);
});

test('R10 setup credit is capped, excludes cores and never stacks with participation',()=>{
  const run=closingFixture(9153367662,130);
  run(`const credit=pos=>{
    const p=match.players.find(q=>q.rad && q.pos===pos);
    const foe=match.players.find(q=>!q.rad),ally=match.players.find(q=>q.rad && q!==p);
    p.positionConfidence="high";
    p.supportEvents=Array.from({length:6},(_,i)=>[100+i*15,2,foe.slot,105+i*15,ally.slot]);
    return roleEntry(reviewFrames(row)[4],p).role;
  }`);
  assert.equal(run('credit(1).playCredit'),0);
  assert.equal(run('credit(4).playCredit'),0);
  assert.equal(run('credit(5).playCredit'),3);
  assert.equal(run('credit(4).teamwork'),0);
});

test('R10 9158433684 preserves opening and follow-up controls on both teams',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  const players=run(`const game=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    rateMatch(game).players`);
  for(const [slot,open,follow] of [[2,4,12],[4,4,7],[129,0,6],[131,0,7]]){
    const p=players.find(x=>x.slot===slot);
    const plays=p.evidence.features.plays;
    assert.equal(plays.filter(x=>x.type===2).length,open);
    assert.equal(plays.filter(x=>x.type===3).length,follow);
    assert.equal(p.evidence.adjustments.teamwork,p.position===4?0:3);
    if(p.position===4) assert.ok(p.evidence.features.controlPath>0);
    assert.ok(p.evidence.shared+p.evidence.adjustments.teamwork+p.evidence.adjustments.siege<=5);
  }
});

test('R10 follow-up control requires a prompt kill and cannot duplicate opening credit',()=>{
  const {run}=environment();
  run(`function scenario(t){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1,d:0,dl:[]}));
    replaySupportEvents({players:ps,dur:1800,kills:[[t,1,5]],
      exchanges:[[98,0,1,5,200],[100,2,0,5,1],[101,2,0,5,1],[102,0,1,5,100]]},
      ps,new Map(ps.map(q=>[q.pid,q])));
    return supportPlays({players:ps},ps[0],1800);
  }`);
  assert.equal(run('scenario(104).length'),1);
  assert.equal(run('scenario(104)[0].type'),3);
  assert.equal(run('scenario(106).length'),0);
});

test('9158433684 lane access separates wave kills from neutrals and reports both Luna deaths',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  const a=run(`const game=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    const access=()=>rateMatch(game).players[1].evidence.features.access;
    access()`);
  assert.deepEqual([...a.core],[7,8,9,4,3]);
  assert.equal(a.neutral,11);
  assert.deepEqual([...a.support],[0,0,1,4,2]);
  assert.deepEqual([...a.enemy],[8,8,7,9,15]);
  assert.ok(a.enemyPartial);
  assert.equal(a.responses.length,2);
  assert.ok(a.responses.every(e=>e.nearby));
  assert.ok(a.responses[0].delay>5 && !a.responses[0].control);
  assert.ok(a.responses[1].delay<1 && a.responses[1].control);
  assert.equal(run('game.players[1].farmLog.pop();access()'),null);
});

test('R10 pressure episodes include survivals, failures and unobserved responses',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  const results=run(`const game=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    const result=rateMatch(game);result.players`);
  const a=results[1].evidence.features.protection;
  assert.equal(a.episodes.length,5);
  assert.equal(a.defended,2);
  assert.equal(a.held,1);
  assert.equal(a.episodes.filter(e=>e.outcome===1).length,2);
  assert.equal(a.episodes.filter(e=>!e.responded).length,1);
  assert.equal(a.episodes[3].wave,2);
  assert.equal(a.episodes[4].control,true);
  assert.equal(a.episodes[4].outcome,1);
  assert.equal(results[4].overall,69);
  assert.equal(run('game.players[1].dl=[];rateMatch(game).players[4].evidence.features.protection.held'),0);
  assert.equal(run('delete game.players[1].pressureLog;rateMatch(game).players[4].evidence.features.protection'),null);
});

test('R10 repeated hits count once, unrelated stuns and late interventions do not qualify',()=>{
  const {run}=environment();
  const log=run(`(()=>{
    const ps=Array.from({length:10},(_,i)=>({slot:i,pid:i,rad:i<5,d:0,dl:[]}));
    const samples=Array.from({length:600},()=>ps.map(p=>[p.pid,1]));
    const exchanges=[[60,0,5,0,150],[64,0,5,0,100],[65,0,5,0,300],
      [66,2,1,6,2],[70,2,1,5,2],[90,0,5,0,280],[91,1,1,0,110,450],[590,0,5,0,500]];
    replaySupportEvents({players:ps,laneSamples:samples,exchanges,kills:[],dur:800},ps,new Map(ps.map(p=>[p.pid,p])));
    return ps[0].pressureLog;
  })()`);
  assert.equal(log.length,2);
  assert.equal(log[0][5].length,0);
  assert.equal(log[1][5][0][3],110);
});

test('R10 protection relief is bounded by actual trading deduction and never creates a bonus',()=>{
  const {players,run}=tempoFixture();
  players.forEach((p,i)=>{
    p.slot=i<5?i:128+i-5;
    p.lane=[0,4,7,8].includes(i)?1:3;
    p.laneHits=[];
    p.positionConfidence='high';
  });
  players[0].activity={lane:400,solo:30,withAlly:[0,0,0,0,300]};
  players[8].laneHits=[[1,131,0,900,0],[1,131,0,900,1]];
  players[4].laneHits=[[1,4,130,400,0]];
  const trade=held=>run('laneTrading(tempoFrame(row,10),row.m.players[4],{credit:true,held:'+held+'})');
  assert.equal(trade(1).relief,3);
  assert.equal(trade(2).relief,5);
  assert.ok(trade(2).adjustment<=0);
  players[4].laneHits=[[1,4,130,4000,0]];
  assert.equal(trade(2).relief,0);
});

test('R10 verified rotations require living samples, local contact and linked participation',()=>{
  const {run}=environment();
  run(`const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1}));
    const positions=Array.from({length:600},(_,t)=>ps.map(p=>[p.pid,t>=100?2:1,t!==130]));
    const replay={players:ps,laneSamples:positions,kills:[[110,1,5],[110,1,5],[125,1,6]],
      exchanges:[[109,2,0,5,1],[124,0,0,6,50]]};
    ps[0].assistLog=[[110,5]];
    const visits=()=>replayLaneVisits(replay,ps,new Map(ps.map(p=>[p.pid,p])));
    visits();`);
  assert.equal(run('ps[0].laneRuns.length'),3);
  assert.equal(run('JSON.stringify(ps[0].laneRuns[1])'),'[100,130,2,[[110,5,0]]]');
  assert.equal(run('positions[109][5][1]=3;visits();ps[0].laneRuns[1][3].length'),0);
});

test('R10 visitor killed on home lane is not a rotation, same-lane opponent killed away is',()=>{
  const {run,players}=tempoFixture();
  players.forEach((p,i)=>{
    p.lane=i===6?2:1;
    p.heroKey='h'+i;
    p.slot=i<5?i:128+i-5;
    p.kl=[];
    p.kda[10]=[0,0,0];
  });
  const p=players[4];
  p.kda[10]=[1,0,1];
  p.kl=[[80,'npc_dota_hero_h6']];
  p.assistLog=[[115,128]];
  p.laneRuns=[[30,100,1,[[80,129,1]]],[100,140,2,[[115,128,0]]]];
  const w=run('tempoFrame(row,10).pairs[4].enemy.window');
  assert.equal(w.gankKills,0);
  assert.equal(w.gankAssists,1);
  assert.equal(w.located,1);
  delete p.laneRuns;
  const legacy=run('tempoFrame(row,10).pairs[4].enemy.window');
  assert.equal(legacy.gankKills,1);
  assert.equal(legacy.gankAssists,0);
  assert.equal(legacy.located,0);
});

test('9158433684 preserves observed support visits and separates unconfirmed outcomes',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  const results=run(`const m=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    rateMatch(m).players`);
  const visits=slot=>results.find(p=>p.slot===slot).evidence.features.visits;
  assert.equal(visits(4),null);
  assert.equal(visits(129)[0].lane,2);
  assert.equal(visits(129)[0].targets.length,2);
  assert.equal(visits(2)[0].targets.length,0);
  assert.equal(visits(2)[0].solo,25);
});

test('v13 stacks earn small diminishing credit without unlocking utility',()=>{
  const run=closingFixture(9153367662,130);
  const scores=run(`[0,1,2,4,5,9,20,null,-1,1.5].map(stacks=>{
    const p=match.players.find(p=>p.pos===4);
    p.positionConfidence="high";
    match.events.support=[{slot:p.slot,stuns:100,stacks}];
    p.heal=0;
    const r=rateMatch(match).players.find(x=>x.slot===p.slot);
    return [r.overall,r.evidence.features.utility,r.evidence.adjustments.stacks];
  })`);
  for(const [i,[overall,utility,stacks]] of scores.entries()){
    assert.equal(utility,null);
    assert.ok(overall>=scores[0][0] && overall<=scores[0][0]+2);
    assert.equal(stacks,[0,.25,.5,1,1.1,1.5,1.5,0,0,0][i]);
  }
});

test('v13 stack credit requires a reliable support assignment and respects the shared cap',()=>{
  const run=closingFixture(9153367662,130);
  const rows=run(`match.events.support=match.players.map(p=>({slot:p.slot,stacks:12}));
    match.players.forEach(p=>p.positionConfidence=p.pos===4?'low':'high');
    rateMatch(match).players.map(p=>[p.position,p.evidence.adjustments])`);
  for(const [pos,a] of rows){
    if(pos!==5) assert.equal(a.stacks,0);
    else assert.equal(a.stacks,Math.min(1.5,3-a.teamwork-a.siege));
  }
});

test('v13 position 4 KP stays below full credit even with perfect participation and missing damage',()=>{
  const {run,players}=tempoFixture();
  players.forEach((p,i)=>{p.kda[10]=[i===0?8:0,0,i===3?8:0];p.kl=[];p.lane=1;});
  const r=run('tempoFrame(row,10).pairs[3].enemy.role');
  assert.equal(r.participation,800/9);
  assert.ok(r.breakdown.find(x=>x.key==='participation').share<=.25);
  assert.equal(r.teamwork,0);
  assert.ok(r.shared<=2);
});

test('v13 separates a coordinated pickoff, a connected 3v3 opener and follow-up takedowns',()=>{
  const {run}=environment();
  const groups=run(`(()=>{
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1}));
    const exchanges=[[696,0,0,5,100],[698,0,1,5,200],[698,0,2,6,100],
      [794,2,1,5,1],[795,0,2,5,100],[796,0,6,2,100],[797,0,0,6,100],[798,0,7,0,100],
      [801,2,1,6,1],[802,0,2,6,100],[899,0,1,5,100]];
    replayEngagements({players:ps,dur:1200,kills:[[700,1,5],[800,2,5],[804,2,6],[900,1,5]],exchanges},
      ps,new Map(ps.map(p=>[p.pid,p])));
    return [ps[5].engagements,ps[6].engagements];
  })()`);
  assert.equal(JSON.stringify(groups[0][1][3]),'[0,1,2,5,6,7]');
  assert.equal(JSON.stringify(groups.map(rows=>rows.map(row=>row.slice(0,3)))),'[[[700,1,null],[800,2,1],[900,0,null]],[[804,2,null]]]');
});

test('v13 same-lane pickoffs count after ten minutes while teamfight kills do not',()=>{
  const {players,run}=tempoFixture();
  players.forEach((p,i)=>{
    p.slot=i<5?i:128+i-5;p.heroKey='h'+i;p.lane=1;p.kl=[];
    p.kda[10]=[0,0,0];p.kda[20]=[0,0,0];
  });
  players[0].kda[20]=[2,0,0];
  players[0].kl=[[700,'npc_dota_hero_h5'],[800,'npc_dota_hero_h6']];
  players[5].engagements=[[700,1,null]];
  players[6].lane=2;
  players[6].engagements=[[800,2,1]];
  const f=run('tempoFrame(row,20)');
  const w=f.pairs[0].enemy.window;
  assert.deepEqual([w.rotations,w.picks,w.fights,w.cross,w.openings],[0,1,1,1,0]);
  assert.equal(f.pairs[1].enemy.window.openings,1);
});

test('v14 OpenDota distinguishes frequent assists from sustained control',()=>{
  const roles=id=>{
    const run=closingFixture(id+'-od',0);
    return run('Object.fromEntries(frames[4].ranked.map(e=>[e.player.heroKey,e.role]))');
  };
  const {dazzle}=roles(9157081621);
  const {ogre_magi:ogre,antimage,batrider}=roles(9156961399);
  const {rubick,shadow_shaman:shaman}=roles(9158433684);
  for(const r of [dazzle,ogre]){
    assert.equal(r.features.controlWeight,0);
    assert.equal(r.teamwork,0);
    assert.ok(r.performance<75);
  }
  assert.ok(ogre.performance<Math.min(batrider.performance,antimage.performance));
  for(const r of [shaman,rubick]){
    assert.ok(r.performance>70 && r.performance>dazzle.performance);
    assert.ok(r.features.aggregate.fights>=6);
    assert.equal(r.features.outcomes,null);
  }
});

test('v14 control outcomes deduplicate, exclude unlinked kills and respect incomplete logs',()=>{
  const {run}=environment();
  const result=run(`(()=>{
    const players=Array.from({length:10},(_,hero)=>({hero,slot:hero,rad:hero<5,dl:[],d:0}));
    for(const [i,t] of [[1,105],[5,103],[6,107],[7,108]]) Object.assign(players[i],{dl:[t],d:1});
    const p=players[0],plays=[{t:100,type:2,hero:5,value:103},{t:104,type:3,hero:6,value:107}];
    const check=()=>controlOutcomes({players},p,plays,120);
    const solo=check();
    p.assistLog=[[107,6]];
    const linked=check();
    players[7].dl=[];
    return [solo,linked,check()];
  })()`);
  assert.equal(result[0].count,1);
  assert.equal(result[0].even,1);
  assert.equal(result[1].wins,1);
  assert.equal(result[1].multi,1);
  assert.equal(result[2],null);
});

test('v15 distinguishes concurrent disjoint engagements and counts simultaneous victims by identity',()=>{
  const {run}=environment();
  const rows=run(`(()=>{
    const players=Array.from({length:10},(_,slot)=>({slot,hero:slot,rad:slot<5,dl:[],d:0}));
    for(const i of [1,5,6]) Object.assign(players[i],{dl:[710],d:1});
    const p=players[0],check=()=>controlOutcomes({players},p,[{t:706,type:2,hero:5,value:710}],730);
    players[5].engagements=[[710,2,0,[0,2,3,5,6,7]]];
    const unknown=check();
    players[1].engagements=[[710,0,null,[1,8]]];
    const separate=check();
    players[1].engagements=[[710,0,null,[1,7]]];
    p.assistLog=[[710,5],[710,5]];
    const overlap=check();
    p.assistLog.push([710,6]);
    return [unknown,separate,overlap,check()];
  })()`);
  assert.equal(rows[0].even,1);
  assert.equal(rows[1].separate,1);
  assert.equal(rows[1].wins,1);
  assert.equal(rows[1].openings,1);
  assert.equal(rows[2].even,1);
  assert.equal(rows[2].multi,0);
  assert.equal(rows[3].multi,1);
  assert.equal(rows[3].wins,1);
});

test('v16 only confirmed surviving cores with linked post-heal takedowns upgrade rescue credit',()=>{
  const {run}=environment();
  run(`const healer={slot:0,hero:1,rad:true,supportEvents:[[90,1,1,200,null]]};
    const core={slot:1,hero:2,rad:true,pos:1,dl:[],d:0,assistLog:[[100,128]]};
    const victim={slot:128,hero:3,rad:false,dl:[100]};
    const saves=end=>supportPlays({players:[healer,core,victim]},healer,end);
    const units=()=>supportPlayUnits(saves(100)[0]);`);
  assert.equal(run('saves(99).length'),0);
  assert.equal(run('units()'),1.5);
  assert.equal(run('core.pos=5;units()'),1);
  assert.equal(run('core.pos=1;core.assistLog=[[100,129]];units()'),1);
  assert.equal(run('core.assistLog=[[100,128]];core.d=1;units()'),1);
  assert.equal(run('core.dl=[99];units()'),1);
});

test('v16 key control requires a positive linked fight, core victim and pre-fight lead evidence',()=>{
  const {run}=environment();
  run(`const roster=Array.from({length:10},(_,slot)=>({slot,hero:slot+1,rad:slot<5,dl:[],d:0}));
    const ga=Array(25).fill(0);
    ga[21]=-3000;
    const target=roster[5];
    Object.assign(target,{pos:1,dl:[1263],d:1,engagements:[[1263,2,0,[0,1,2,5,6,7]]]});
    const result=()=>controlOutcomes({players:roster,ga},roster[0],[{t:1260,type:2,hero:6,value:1263}],1300);`);
  assert.equal(run('result().keyFights.length'),0);
  assert.equal(run('ga[21]=0;ga[20]=-4000;result().units'),2.25);
  assert.equal(run('result().keyFights[0].openerKnown'),true);
  assert.equal(run('target.engagements[0][2]=1;result().units'),2);
  assert.equal(run('result().keyFights[0].opened'),false);
  assert.equal(run('target.engagements[0][2]=null;result().keyFights[0].openerKnown'),false);
  assert.equal(run('target.engagements[0][2]=0;target.pos=4;result().keyFights.length'),0);
  assert.equal(run('target.pos=1;target.engagements[0][1]=1;result().keyFights.length'),0);
  assert.equal(run('target.engagements[0][1]=2;roster[1].dl=[1265];roster[1].d=1;result().keyFights.length'),0);
  assert.equal(run('ga[20]=0;roster[6].dl=[1266];roster[6].d=1;roster[0].assistLog=[[1266,6]];result().units'),2.25);
});

test('v17 uses one economic basis per fight and weights core losses on either side',()=>{
  const run=closingFixture(9152020331,130);
  run(`const roster=Array.from({length:10},(_,slot)=>({slot,pos:slot%5+1,rad:slot<5,
      g:Array(30).fill(5000),nwt:Array(30).fill(slot===0?10000:5000)}));
    const battles=[1200,1320,1440].map(start=>({start,end:start+25,
      players:roster.map(q=>({slot:q.slot,damage:500,deaths:0}))}));
    const sample={dur:2000,players:roster,events:{fights:battles}};
    const output=()=>coreFightOutput(sample,roster[0]);`);
  assert.equal(run('output().score'),30);
  assert.equal(run('roster[2].nwt[20]=null;output().samples[0].basis'),'g');
  assert.equal(run('output().samples[1].basis'),'nwt');
  assert.equal(run('battles[0].players[0].deaths=2;output().samples[0].key'),false);
  assert.equal(run('battles[0].players[1].deaths=1;output().score'),135/3.5);
  assert.equal(run('battles[0].players[5].deaths=1;battles[0].players[6].deaths=1;output().samples[0].key'),false);
  assert.equal(run('battles[0].players[0].deaths=0;battles[0].players[1].deaths=0;output().score'),135/3.5);
  assert.equal(run('sample.provenance={conflicts:[{slot:0,field:"nwt"}]};output().score'),50);
  assert.equal(run('sample.provenance.conflicts.push({slot:0,field:"g"});output()'),null);
});

test('R18 requires repeated independent farm windows with an actual carry lead and low conversion',()=>{
  const {run}=environment();
  run(`const farmSeries=n=>Array(50).fill(n);
    const carry={slot:0,pos:1,rad:true,nwt:farmSeries(13000),tdt:farmSeries(0),hdt:farmSeries(0),
      conduct:{missed:[1215,1335,1515,1815,2115,2415]}};
    const rival={slot:128,pos:1,rad:false,nwt:farmSeries(10000)};
    const game={players:[carry,rival],dur:2800,ga:farmSeries(0),src:"replay"};
    const report=()=>replayConduct(game,carry);
    const charge=()=>report().penalty;`);
  assert.equal(run('charge()'),8);
  assert.equal(run('report().signals[0].windows.length'),5);
  assert.equal(run('carry.conduct.missed=[1215,1335,1515];charge()'),3);
  assert.equal(run('game.ga[25]=-3000;charge()'),3);
  assert.equal(run('game.ga[25]=-5000;charge()'),0);
  assert.equal(run('game.ga[25]=0;rival.nwt[25]=12500;charge()'),0);
  assert.equal(run('rival.nwt[25]=10000;carry.tdt.fill(500,26);charge()'),0);
  assert.equal(run('carry.tdt.fill(0);carry.hdt.fill(1000,27);charge()'),0);
  assert.equal(run('carry.hdt.fill(0);carry.hdt[26]=null;charge()'),0);
  assert.equal(run('carry.hdt[26]=0;game.events={absences:[{slot:128,start:1520,end:1600}]};charge()'),0);
  assert.equal(run('game.events={};rival.positionConfidence="low";charge()'),0);
  assert.equal(run('game.src="opendota";report()'),null);
});

test('R19 mid windows use correct objective ownership, no double counting and bounded credit',()=>{
  const run=closingFixture('9156961399-od',0);
  run(`const actor={rad:false,pos:2,slot:128};
    const foe={rad:true,pos:1,slot:0,hero:7};
    const sample={dur:2400,players:[actor,foe],events:{objectives:[]},ga:Array(41).fill(0)};
    const action=time=>({time,slot:0,kind:"pick"});
    const convert=(moves=[action(730)])=>midConversions(sample,actor,moves);`);
  assert.equal(run('convert()'),null);
  assert.equal(run('sample.ga[13]=-1200;convert().events[0].swing'),1200);
  assert.equal(run('convert([action(770)])'),null);
  assert.equal(run('sample.ga[13]=0;sample.events.objectives=[{time:750,kind:"building",building:"tower1_mid",rad:false}];convert()'),null);
  assert.equal(run('sample.events.objectives[0].rad=true;convert([action(730),action(740)]).events.length'),1);
  assert.equal(run('sample.events.objectives[0].slot=0;convert()'),null);
  assert.equal(run('sample.events.objectives=[{time:790,kind:"roshan",rad:false}];convert().events[0].objective'),"roshan");
  assert.equal(run('sample.events.objectives[0].time=791;convert()'),null);
  assert.equal(run('sample.events.objectives=Array.from({length:6},(_,i)=>({time:750+i*90,kind:"roshan",rad:false}));convert(sample.events.objectives.map(x=>action(x.time-10))).credit'),.35);
  assert.equal(run('actor.positionConfidence="low";convert()'),null);
});

test('R19 Batrider smoke kill links to the tower without inflating Gank count',()=>{
  const run=closingFixture('9156961399-od',0);
  const result=run(`const mid=frames[4].ranked.find(e=>e.player.heroKey==="batrider");
    const f=mid.role.features;
    [mid.window.cross,f.midConversion.events.find(e=>e.time===1095),f.initiative,f.baseInitiative,
      frames[1].ranked.find(e=>e.player===mid.player).role.features.midConversion]`);
  assert.equal(result[0],9);
  assert.equal(result[1].kind,"smoke");
  assert.equal(result[1].at,1129);
  assert.ok(result[2]>result[3] && result[2]<=100);
  assert.equal(result[4],null);
});

test('R20 frontline pressure requires multiple attackers, sufficient damage and teammate follow-up',()=>{
  const {run}=environment();
  run(`function focus(amount=300,second=6,follow=698){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,hero:i+1,rad:i<5}));
    const exchanges=[[694,0,5,0,amount],[695,0,second,0,amount],[696,0,7,2,300],
      [697,0,2,6,50],[follow,0,1,5,100]];
    replayEngagements({players:ps,dur:800,kills:[[700,1,5]],exchanges},ps,new Map(ps.map(p=>[p.pid,p])));
    return ps[0].frontline?.[0]??null;
  }`);
  assert.equal(run('focus()[3]'),600);
  assert.equal(run('focus()[4]'),67);
  assert.equal(run('focus(100)'),null);
  assert.equal(run('focus(300,5)'),null);
  assert.equal(run('focus(300,6,693)'),null);
});

test('R20 positive trades must repeat, overlapping windows and failed trades do not add credit',()=>{
  const {run}=environment();
  run(`const roster=Array.from({length:10},(_,slot)=>({slot,hero:slot+1,pos:3,rad:slot<5,dl:[],d:0}));
    const p=roster[0],target=roster[5];
    const check=()=>frontlineImpact({players:roster,dur:1000},p);
    const times=[700,708,800];
    p.frontline=times.map(t=>[t,5,true,0,0,t-4]);
    target.dl=times;target.d=3;
    target.engagements=times.map(t=>[t,2,0,[0,1,2,5,6,7]]);`);
  assert.equal(run('check().events.length'),2);
  assert.equal(run('check().credit'),.2);
  assert.equal(run('p.d=1;p.dl=[799];check().credit'),0);
  assert.equal(run('p.d=2;check()'),null);
  assert.equal(run('p.d=1;p.pos=4;check()'),null);
});

test('R20 replay 9158433684 preserves frontline outcomes across canonical adaptation',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  const rows=run(`const m=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    rateMatch(m).players.filter(p=>p.position===3).map(p=>p.evidence.features.frontline)`);
  assert.equal(rows.length,2);
  assert.equal(rows[0].events.length,5);
  assert.equal(rows[0].wins,3);
  assert.equal(rows[1].events.length,6);
  assert.equal(rows[1].wins,4);
  for(const row of rows) assert.ok(row.credit>0 && row.credit<=.35);
});

test('R21 counters require an actual threat, survival, and interrupted damage or a kill',()=>{
  const {run}=environment();
  run(`function respond(extra=[],deaths=[],plays=[],end=800,amount=300){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,hero:i+1,pos:i===0?4:1,rad:i<5,d:0,dl:[]}));
    Object.assign(ps[1],{d:deaths.length,dl:deaths});
    Object.assign(ps[5],{d:extra.length,dl:extra});
    const exchanges=[[698,0,5,1,amount],[700,2,0,5,1.5],[701,2,0,5,1.5]];
    if(amount===301) exchanges.push([703,0,5,1,100]);
    replaySupportEvents({players:ps,exchanges,kills:[],dur:800},ps,new Map(ps.map(p=>[p.pid,p])));
    return supportProtection({players:ps},ps[0],plays,0,end);
  }`);
  assert.equal(run('respond().units'),.25);
  assert.equal(run('respond([707]).units'),.75);
  assert.equal(run('respond([707],[],[{t:700,hero:6,type:3}]).units'),.25);
  assert.equal(run('respond([707],[],[{t:700,hero:6,type:2}]).units'),0);
  assert.equal(run('respond([],[710])'),null);
  assert.equal(run('respond([],[],[],709)'),null);
  assert.equal(run('respond([],[],[],800,249)'),null);
  assert.equal(run('respond([],[],[],800,301)'),null);
});

test('R21 ward proximity remains descriptive and never changes ratings',()=>{
  const {run,context}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  run(`const m=canonicalMatch(raw,"replay",id=>raw.players.find(p=>p.hero===id).heroKey);
    const scored=()=>rateMatch(m).players.map(x=>x.overall);
    const before=scored();`);
  assert.ok(run('m.players.some(p=>p.wardKills?.length)'));
  assert.ok(run('m.players.filter(p=>p.pos===4).every(p=>p.counters?.length)'));
  assert.equal(run('m.players.forEach(p=>delete p.wardKills);JSON.stringify(scored())'),run('JSON.stringify(before)'));
});

test('R22 requires a continuous terminal lead and does not rewrite earlier stages',()=>{
  const {run}=environment();
  run(`const team=Array.from({length:5},()=>({rad:true,k:0,kl:[]}));
    const actor=team[0];
    Object.assign(actor,{k:2,kl:[[1380,"a"],[1390,"b"]],assistTimes:[1400]});
    Object.assign(team[1],{k:1,kl:[[1400,"c"]]});
    const game={players:team,ga:Array(26).fill(0),rw:true,winnerKnown:true,dur:1510};
    game.ga.fill(15000,21);
    const stats={k:2,a:1,gankTimes:{kills:[1390],assists:[1400]}};
    const check=()=>matchLeverage(game,actor,stats,0,1510);`);
  assert.equal(run('check().closing'),1380);
  assert.equal(run('check().reduced'),2);
  assert.equal(run('check().team'),2);
  assert.equal(run('check().gankKills'),.5);
  assert.equal(run('check().gankAssists'),.5);
  assert.equal(run('matchLeverage(game,actor,stats,0,1440)'),null);
  assert.equal(run('game.ga[24]=null;check()'),null);
  assert.equal(run('game.ga[24]=1000;check()'),null);
  assert.equal(run('game.ga[24]=16000;game.rw=false;check()'),null);
  assert.equal(run('game.rw=true;actor.assistTimes=[];check()'),null);
});

test('R22 recovery requires a sustained deficit and a lasting swing on the correct side',()=>{
  const {run}=environment();
  run(`const team=Array.from({length:5},()=>({rad:false,k:0,kl:[]}));
    const actor=team[0];
    Object.assign(actor,{k:1,kl:[[1330,"x"]]});
    const game={players:team,ga:Array(26).fill(6000),dur:1500};
    const check=()=>matchLeverage(game,actor,{k:1,a:0},0,1500);`);
  assert.equal(run('game.ga[23]=4500;check()'),null);
  assert.equal(run('game.ga[24]=5200;check().k'),1.2);
  assert.equal(run('check().team'),1);
  assert.equal(run('game.ga[21]=null;check()'),null);
  assert.equal(run('game.ga[21]=6000;actor.kl[0][0]=1370;check()'),null);
});

test('recurring deficits require independent windows and role-specific evidence',()=>{
  const {run}=roleFixture();
  const check=change=>run(`(()=>{
    const p={pos:5},rival={pos:5},lane={advantage:25,coreDeaths:2};
    const features={teamKills:20,killParticipation:.25,playUnits:0};
    const phases=[0,1].map(i=>({i,d:2,rating:30,weight:20}));
    const frames=phases.map(()=>({ranked:[
      {player:p,window:{score:25,cross:0}},
      {player:rival,role:{performance:65},window:{score:60,k:0,a:4}}
    ]}));
    ${change}
    return recurringDeficit(p,lane,features,phases,frames,rival);
  })()`);
  assert.equal(check('').gaps.length,2);
  assert.equal(check('frames[1].ranked[0].window.cross=2').gaps.length,2);
  for(const change of ['phases.pop()', 'lane.advantage=50','lane.protection={credit:1}',
    'lane.trading={adjustment:5}','features.killParticipation=null','features.playUnits=1',
    'frames[0].ranked[1].window.a=null','p.positionConfidence="low"','p.pos=2',
    'p.pos=1','phases[1].d=1']){
    assert.equal(check(change),null,change);
  }
  assert.equal(check('p.pos=1; for(const f of frames) f.ranked[1].window.k=3').gaps.length,2);
});

test('R24 quiet windows limit position five participation without reducing low contributions',()=>{
  const {run}=roleFixture();
  assert.ok(Math.abs(run('participationValue(5,1,1,1)')-(50+50/6))<1e-9);
  assert.equal(run('participationValue(5,6,6,1)'),100);
  assert.equal(run('participationValue(5,1,4,1)'),32.5);
  assert.equal(run('participationValue(5,0,0,1)'),null);
  assert.equal(run('participationValue(4,2,3,1)'),50);
  assert.equal(run('participationValue(1,1,1,1)'),100);
});

test('support lane result is only scored in the opening and each breakdown sums to one',()=>{
  const run=closingFixture('9158433684-od',0);
  const rows=run('frames.map(f=>f.ranked?.filter(e=>e.player.pos>=4).map(e=>e.role)??[])');
  for(const [i,roles] of rows.entries()) for(const r of roles){
    assert.equal(r.breakdown.some(x=>x.key==='laneResult'),i===0);
    assert.ok(Math.abs(r.breakdown.reduce((s,x)=>s+x.share,0)-1)<1e-8);
    if(i>0) assert.equal(r.shared,0);
    if(r.features.supportPath!=null) assert.ok(r.features.supportPath<=100);
  }
});

test('healing uses the same diminishing returns at different durations and survives extra evidence',()=>{
  const {run}=environment();
  assert.equal(run('supportHealingScore(1500,10)'),75);
  assert.equal(run('supportHealingScore(4500,30)'),75);
  assert.equal(run('supportHealingScore(2100,10)'),85);
  assert.equal(run('supportHealingScore(4000,10)'),100);
  run('const healer={pos:5,slot:2,heal:7500}, stateCare={dur:1800,events:{support:[]}}');
  const solo=run('supportImpact(stateCare,healer).score');
  assert.ok(run('stateCare.events.support.push({slot:2,obs:{kills:1}});supportImpact(stateCare,healer).score')>=solo);
});

test('hard supports receive sustained control credit only with corroborated fights',()=>{
  const run=closingFixture('9158433684-od',0);
  const verified=run('frames[4].ranked.filter(e=>e.player.pos===5 && e.role.features.aggregate?.converted>=3)');
  assert.ok(verified.length>0);
  assert.ok(verified.some(e=>e.role.features.supportPath>e.role.features.roam));
  const unverified=run('match.events.fights=[];reviewFrames(row)[4].ranked.filter(e=>e.player.pos===5)');
  assert.ok(unverified.every(e=>e.role.features.aggregate==null));
});

test('a single reliable healing signal survives without ward or stun data',()=>{
  const {run}=environment();
  assert.equal(run('supportImpact({dur:1800},{pos:5,heal:9000}).score'),100);
  assert.equal(run('supportImpact({dur:1800},{pos:5,heal:0})'),null);
  assert.equal(run('supportImpact({dur:1800,provenance:{conflicts:[{slot:2,field:"heal"}]}},{pos:5,slot:2,heal:5000})'),null);
});

test('paired Dazzle replays preserve the stronger midgame and include late healing',t=>{
  const files=[9162729788,9164779989].map(id=>'data/calibration/replay/'+id+'.json');
  if(!files.every(file=>fs.existsSync(path.join(__dirname,'..',file)))) return t.skip('Local replay pair unavailable');
  const {context,run}=environment();
  const {h,i}=JSON.parse(read('src/consts.json'));
  context.heroName=id=>h[id][2];
  context.itemKey=n=>+Object.keys(i).find(k=>i[k][0]===n?.replace(/^item_/,''))||0;
  const [first,second]=files.map(file=>{
    context.demo=JSON.parse(read(file));
    return run(`reviewFrames({m:adaptReplay(demo,null,null,{lastModified:0},heroName,itemKey),rad:true})
      .map(f=>f.ranked?.find(e=>e.player.hero===50)?.role)`);
  });
  assert.ok(second[1].performance>first[1].performance);
  assert.ok(second[4].performance>first[4].performance);
  assert.ok(second[3].features.supportCare>0);
  assert.ok(first[1].features.controlPath<50);
  assert.ok(second[1].breakdown.some(x=>x.key==='damage' && x.share>0));
});

test('support phase damage compares the same window and skips missing timelines',()=>{
  const {run}=environment();
  run('const teamDamage=Array.from({length:5},()=>({window:{gpm:300,heroDamage:1000}}))');
  assert.equal(run('supportPhaseDamage(teamDamage[0],teamDamage)'),50);
  assert.equal(run('teamDamage[0].window.heroDamage=0;supportPhaseDamage(teamDamage[0],teamDamage)'),0);
  assert.equal(run('teamDamage[1].window.heroDamage=null;supportPhaseDamage(teamDamage[0],teamDamage)'),null);
});

test('R25 shared deficits only offset part of a demonstrated core shortfall',()=>{
  const {run}=roleFixture();
  const relief=change=>run(`(()=>{
    const rows=Array.from({length:10},(_,i)=>({
      player:{rad:i<5},window:{gpm:i<5?300:500,xpm:i<5?400:500}
    }));
    const fights={score:70,samples:[{score:80},{score:80},{score:50}]};
    let farm=20;
    ${change}
    return sharedFarmRelief(rows[0],rows[5],rows,farm,fights);
  })()`);
  assert.ok(Math.abs(relief('')-10)<1e-8);
  assert.equal(relief('farm=48'),1);
  assert.equal(relief('rows[0].window.gpm=900; rows[5].window.xpm=100'),relief(''));
  for(const change of ['farm=51','farm=null','rows[1].window.gpm=null',
    'rows[2].window.xpm=900','rows[5].player.positionConfidence="low"',
    'fights.score=50','fights.samples=[{score:100},{score:40},{score:40}]']){
    assert.equal(relief(change),0,change);
  }
});

test('R24 creation needs an early direct swing, sustained lead and subsequent spread',()=>{
  const {run}=roleFixture();
  const evaluate=change=>run(`(()=>{
    const ga=Array(41).fill(3000);
    ga[1]=0; ga[2]=500; ga[3]=700;
    const p={rad:true,pos:2,g:{10:5000,20:10000},k:5,
      kl:[110,250,650,710,820].map(t=>[t,'npc_dota_hero_'+(t<600?'one':'two')])};
    const q={rad:false,pos:2,g:{10:3200,20:6900},heroKey:'one'};
    const m={ga,dur:2400};
    ${change}
    return coreAdvantage(m,p,q,{})?.creation;
  })()`);
  assert.equal(evaluate(''),7);
  for(const change of ['ga[1]=2000','ga[2]=null','ga[3]=0','p.k=6','q.g[20]=11000',
    'p.kl[1][1]="npc_dota_hero_two"','p.kl.splice(2);p.k=2']){
    assert.equal(evaluate(change),0,change);
  }
  assert.equal(evaluate('q.positionConfidence="low"'),undefined);
});

test('R24 farm discount requires a pre-existing team lead and two weak conversion signals',()=>{
  const {run}=roleFixture();
  const value=change=>run(`(()=>{
    const p={pos:1,rad:true,g:{10:4000,20:11000}},q={pos:1,rad:false,g:{10:3500,20:8000}};
    const players=[p,q,...Array.from({length:8},(_,i)=>({rad:i<4,g:{10:i<4?3000:2200}}))];
    const f={rawFarm:90,tower:20,fights:{score:30,samples:[{score:10},{score:20},{score:60}]}};
    ${change}
    return coreAdvantage({players,dur:1800,ga:{10:3700}},p,q,f).conversion;
  })()`);
  assert.equal(value(''),-4);
  for(const change of ['f.tower=null','f.tower=65','f.fights=null','players[2].g[10]=null',
    'players[2].g[10]=1000','f.fights.samples[1].score=60']) assert.equal(value(change),0);
});

test('R24 closing exchange is symmetric and excludes terminal stomps and incomplete logs',()=>{
  const {run}=roleFixture();
  const value=change=>run(`(()=>{
    const p={pos:1,rad:true,k:1,kl:[[2300,'npc_dota_hero_target']],dl:[],d:0};
    const q={pos:1,rad:false,heroKey:'target',dl:[2100,2300],d:2};
    const ga=Array(41).fill(2000);ga[40]=5100;
    ${change}
    return [coreAdvantage({dur:2400,ga},p,q,{}).closing,coreAdvantage({dur:2400,ga},q,p,{}).closing].join();
  })()`);
  assert.equal(value(''),'3,-3');
  for(const change of ['ga[39]=null','ga[40]=2100','ga.fill(16000);ga[40]=21000',
    'q.d=3','q.dl[1]=2305','p.d=1;p.dl=[2350]']) assert.equal(value(change),'0,0');
});

test('R24 only the strongest confirmed intervention counts per exchange',()=>{
  const {run}=roleFixture();
  const value=code=>run(`(()=>{
    const f={outcomes:{keyFights:[{t:100,opened:false,openerKnown:true}]},
      plays:[{t:101,type:1,recovery:8}],counterProtection:{events:[{t:102,killed:false}]}};
    ${code}
    return supportExchange(f).credit;
  })()`);
  assert.equal(value(''),1.5);
  assert.equal(value('f.outcomes.keyFights[0].opened=true'),2);
  assert.equal(value('f.plays=[];f.outcomes.keyFights[0].openerKnown=false'),.5);
  assert.equal(value('f.plays=[];f.counterProtection.events[0].t=113'),1.5);
  assert.equal(value('f.plays[0].t=120;f.counterProtection.events[0].t=150'),3);
  assert.equal(value('f.plays[0].recovery=null;f.outcomes=null;f.counterProtection=null'),0);
});

test('R24 aggregate control is bounded against the same match with the control path disabled',()=>{
  for(const id of ['9158433684-od','9156961399-od','9157081621-od']){
    const run=closingFixture(id,0);
    const pairs=run(`(()=>{
      const before=rateMatch(match).players;
      const original=sustainedControl;
      try{
        sustainedControl=()=>null;
        return rateMatch(match).players.map((p,i)=>[before[i],p]);
      }finally{sustainedControl=original;}
    })()`);
    for(const [observed,plain] of pairs){
      const a=observed.evidence.features.aggregate;
      if(!a) assert.equal(observed.overall,plain.overall);
      else {
        assert.ok(a.converted<=a.fights);
        assert.ok(observed.overall>=plain.overall);
        assert.ok(observed.overall-plain.overall<=a.limit);
      }
    }
  }
});

test('9157081621: two deaths before both T4s and Ancient, with OpenDota end rounding',()=>{
  const run=closingFixture('9157081621-od',128);
  assert.equal(run('a.critical.fort'),2373);
  assert.equal(run('a.critical.exposed'),2364);
  assert.equal(run('a.critical.fallen.map(d=>d.time).join()'),'2326,2336');
  assert.equal(run('payload.objectives.at(-1).time'),2374);
  assert.match(run('attributionHtml(row,frames)'),/关键阵亡.*38:46/s);
  assert.equal(run('criticalFight({...match,events:{...match.events,buildings:match.events.buildings.slice(0,-1)}})'),null);
  assert.equal(run('criticalFight({...match,events:{...match.events,buybacks:[{time:2330,slot:128}]}}).buybacks.length'),1);
  assert.equal(run('criticalFight({...match,winnerKnown:false})'),null);
});

test('critical fight requires a sustained reversal, complete deaths and a losing exchange',()=>{
  const run=closingFixture('9157081621-od',128);
  run(`const sample={...match,events:null,ga:Array(40).fill(2000).fill(-2500,22),
    players:match.players.map((p,i)=>({...p,rad:i<5,hasDeaths:true,d:i<3?1:0,dl:i<3?[1205+i*10]:[]}))}`);
  assert.equal(run('criticalFight(sample).after'),-2500);
  run(`const victim=sample.players[0],opener=sample.players[5];
    victim.engagements=[[1205,2,opener.slot,[victim.slot,opener.slot]]];
    opener.frontline=[[1205,victim.slot,true,0,0,1201]]`);
  assert.equal(run('criticalFight(sample).control.time'),1201);
  assert.equal(run('ratingEvents(sample).caught'),0);
  assert.equal(run('ratingEvents({...sample,events:{buybacks:[{slot:0,time:1208}]}}).caught'),null);
  assert.equal(run('opener.frontline[0][1]=sample.players[1].slot;criticalFight(sample).control'),null);
  assert.equal(run('ratingEvents(sample).caught'),null);
  assert.equal(run('opener.frontline[0][1]=victim.slot;sample.players[1].dl=[1205];criticalFight(sample).control'),null);
  run('sample.players[1].dl=[1215]');
  for(const change of ['m.ga[23]=200','m.ga[22]=null','m.players[0].dl=[]',
    'm.players[2].dl=[1260]','m.players[5].dl=[1210];m.players[5].d=1;m.players[6].dl=[1212];m.players[6].d=1',
    'm.provenance={conflicts:[{field:"ga"}]}']){
    assert.equal(run('(()=>{const m=JSON.parse(JSON.stringify(sample));'+change+';return criticalFight(m)})()'),null,change);
  }
});

test('rating events distinguish separate deaths and respect support and farm adjustments',()=>{
  const {run}=environment();
  run(`const player={slot:0,rad:true,pos:1},prior={teamwork:0,stacks:0,siege:0};
    const ev={caught:0,caughtAt:1250,recoveries:[],losses:[]};
    const changes=(f={},a={})=>eventAdjustments(ev,player,f,{...prior,...a})`);
  assert.equal(run('changes().caught'),-2);
  run('ev.losses=[{rad:true,start:20,end:30,actors:[{slot:0,next:-1}]}]');
  assert.equal(run('JSON.stringify(changes())'),'{"erosion":-4}');
  assert.equal(run('changes({advantageContext:{time:1250}},{closing:-3}).erosion'),-1);
  assert.equal(run('changes({advantageContext:{time:2100}},{closing:-3}).erosion'),-4);
  run(`ev.caught=null;ev.losses=[];ev.opening={later:20,growth:[{slot:0}]};
    const low={tower:30,rawFarm:70,fights:{score:30,samples:[{start:1220,score:20},{start:1600,score:30}]}}`);
  assert.equal(run('changes(low,{conversion:-2}).lowReturn'),-1);
  assert.equal(run('changes({...low,tower:70}).lowReturn'),undefined);
  run('player.pos=4;ev.recoveries=[{rad:true,first:1230,last:1240,actors:[{slot:0,linked:4}]}]');
  assert.equal(run('changes({}, {teamwork:2}).fightback'),1);
  assert.equal(run('changes({}, {teamwork:2,stacks:1}).fightback'),undefined);
});

test('victory evidence separates farm, creation and closing participation by slot',()=>{
  const run=closingFixture('9157081621-od',0);
  assert.equal(run('a.opening.laterKills'),9);
  assert.equal(run('frames[4].ranked.find(e=>e.player.slot===2).window.eventTempo'),3);
  assert.equal(run('frames[1].ranked.some(e=>e.window.eventTempo!=null)'),false);
  assert.equal(run('const carry=frames[4].ranked.find(e=>e.player.slot===0);carry.role.adjustments.sharedFarm'),-2);
  assert.match(run('attributionHtml({...row,rad:true},frames)'),/后续参战 5\/9 · 借势发育折减 -0.2/);
  run(`const farmTest=(da,conversion=0)=>sharedFarmDiscount({...a.opening,
    growth:[{...a.opening.growth[0],da}]},carry.player,carry.role.phases,carry.role.phaseWeight,{conversion})`);
  assert.equal(run('farmTest(null)'),0);
  assert.equal(run('farmTest(7)'),0);
  assert.equal(run('farmTest(3,-2)'),0);
  assert.equal(run('a.victory.find(x=>x.slot===0).early'),'growth');
  assert.equal(run('a.victory.find(x=>x.slot===2).early'),'drivers');
  assert.equal(run('a.victory.find(x=>x.slot===0).linked'),2);
  assert.equal(run('a.victory.find(x=>x.slot===2).buildingShare'),48);
  assert.match(run('attributionHtml({...row,rad:true},frames)'),/个人胜利贡献.*借势发育 · 关键团战/s);
  assert.doesNotMatch(run('attributionHtml({...row,slot:128},frames)'),/个人胜利贡献/);
  assert.equal(run('victoryContributions({...match,winnerKnown:false},null,[],null).length'),0);
  assert.equal(run('JSON.stringify(victoryContributions({...match,events:null},a.opening,a.recoveries,a.critical))===JSON.stringify(a.victory)'),true);
  assert.equal(run('victoryContributions({...match,provenance:{conflicts:[{field:"td",slot:0}]}},null,[],null)[0].buildingShare'),null);
});

test('opening impact separates early pressure and subsequent farm without using the winner',()=>{
  const run=closingFixture('9157081621-od',0);
  assert.equal(run('a.opening.minute'),10);
  assert.equal(run('a.opening.lead'),2977);
  assert.equal(run('a.opening.drivers[0].slot'),2);
  assert.equal(run('a.opening.drivers[0].gap'),1754);
  assert.equal(run('a.opening.growth[0].slot'),0);
  assert.equal(run('a.opening.growth[0].next'),3755);
  assert.equal(run('JSON.stringify(openingImpact({...match,rw:false}))===JSON.stringify(a.opening)'),true);
  const html=run('attributionHtml({...row,rad:true},frames)');
  assert.match(html,/优势创造/);
  assert.match(html,/借势发育/);
  assert.match(html,/前期参战 1\/9/);
  assert.equal(run('match.players[0].assistTimes=null; match.players[0].assistLog=null; match.players[0].kda=[]; openingImpact(match).growth.length'),0);
});

test('opening impact excludes temporary leads, missing intervals and conflicting evidence',()=>{
  const run=closingFixture('9157081621-od',0);
  assert.equal(run('openingImpact({...match,ga:[...Array(10).fill(0),3000]})'),null);
  assert.equal(run('openingImpact({...match,provenance:{conflicts:[{field:"ga"}]}})'),null);
  assert.equal(run('match.ga[13]=null;openingImpact(match).growth.length'),0);
  assert.equal(run('match.ga[13]=-100;openingImpact(match).growth.length'),0);
  assert.equal(run('match.ga[13]=3500;match.players[0].positionConfidence="low";openingImpact(match).growth.length'),0);
});

test('the team that eventually lost can create the first sustained lead',()=>{
  const run=closingFixture('9158433684-od',1);
  assert.equal(run('a.opening.rad!==match.rw'),true);
  assert.equal(run('a.opening.drivers.some(x=>x.slot===130)'),true);
  assert.equal(run('a.opening.growth.length'),0);
});

test('replay, OpenDota and combined evidence agree on 9158433684 opening drivers',()=>{
  const {context,run}=environment();
  context.od=JSON.parse(read('tests/fixtures/9158433684-od.json'));
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run(read('src/analytics/attribution.js'));
  run(`const replay=canonicalMatch(raw,"replay",id=>names[id][2]);
    const api=adaptOpenDota(od,id=>names[id][2]);`);
  for(const src of ['replay','api','fuseMatches(replay,api)']){
    const opening=run('openingImpact('+src+')');
    assert.equal(opening.minute,20);
    assert.equal(opening.drivers.map(x=>x.slot).join(','),'128,130,129');
    const loss=run('leadLossImpact('+src+')[0]');
    assert.equal(loss.start,22);
    assert.equal(loss.actors.map(x=>x.slot).join(','),'130');
    assert.equal(loss.actors[0].gap,2808);
    assert.ok(loss.actors[0].next<0);
  }
});

test('9158433684: lead erosion needs two deaths, sustained team decline and a verified personal gap',()=>{
  const run=closingFixture('9158433684-od',1);
  const html=run('attributionHtml(row,frames)');
  assert.match(html,/优势流失/);
  assert.match(html,/22:43 \/ 26:41/);
  assert.equal(run('JSON.stringify(leadLossImpact({...match,rw:false}))===JSON.stringify(a.leadLosses)'),true);
  for(const change of [
    'm.ga[24]=null','m.ga[33]=-4923','p.dl.pop()','p.g[32]=null',
    'p.g[32]=q.g[32]+2808','p.positionConfidence="low"',
    'm.provenance={conflicts:[{slot:p.slot,field:"g"}]}',
    'p.dl=[1363];p.d=1'
  ]){
    assert.equal(run('(()=>{const m=JSON.parse(JSON.stringify(match)),p=m.players.find(x=>x.slot===130),q=m.players.find(x=>x.hero===48);'+change+';return leadLossImpact(m).length})()'),0,change);
  }
});

test('9158433684: both sides fight back and the match result does not decide credit',()=>{
  const run=closingFixture('9158433684-od',1);
  const windows=run('a.recoveries');
  assert.equal(windows.length,2);
  const [first,second]=windows;
  assert.equal(first.start,22);
  assert.equal(first.before,-4923);
  assert.equal(first.after,-824);
  assert.equal(first.held,-997);
  assert.equal(first.actors.find(r=>r.slot===3).kills,3);
  assert.equal(first.actors.find(r=>r.slot===2).assists,3);
  assert.equal(second.start,36);
  assert.equal(second.rad,false);
  assert.equal(run('JSON.stringify(recoveryImpact({...match,rw:false}))===JSON.stringify(a.recoveries)'),true);
  const html=run('attributionHtml(row,frames)');
  assert.match(html,/逆风反打/);
  assert.match(html,/22:43–22:55/);
  assert.match(html,/协同反打/);
});

test('recovery evidence needs a sustained deficit, separate targets and retained gains',()=>{
  const run=closingFixture('9158433684-od',1);
  run(`const hasFirst=()=>recoveryImpact(match).some(r=>r.start===22)`);
  assert.equal(run('match.ga[25]=-4400;hasFirst()'),false);
  assert.equal(run('match.ga[25]=-997;match.ga[23]=null;hasFirst()'),false);
  assert.equal(run('match.ga[23]=-2272;match.ga[21]=0;hasFirst()'),false);
  assert.equal(run('match.ga[21]=-3863;match.ga[22]=1000;hasFirst()'),false);
  assert.equal(run('match.ga[22]=-4923;match.provenance.conflicts.push({field:"ga"});hasFirst()'),false);
  assert.equal(run(`match.provenance.conflicts=[];
    match.players[3].kl=match.players[3].kl.filter(([t])=>t<=1363 || t>1375);hasFirst()`),false);
});

test('replay and fused logs preserve linked control without counting an assist twice',()=>{
  const {context,run}=environment();
  context.raw=JSON.parse(read('tests/fixtures/9158433684.json'));
  context.od=JSON.parse(read('tests/fixtures/9158433684-od.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  run(read('src/analytics/attribution.js'));
  run(`const replay=canonicalMatch(raw,"replay",id=>names[id][2]);
    const api=adaptOpenDota(od,id=>names[id][2]);`);
  for(const input of ['replay','fuseMatches(replay,api)']){
    const first=run('recoveryImpact('+input+')[0]');
    const control=run('firstDeathControl('+input+',{slot:130,time:'+first.first+'})');
    assert.equal(control.slot,0);
    assert.equal(control.time,1360.73);
    const shaman=first.actors.find(r=>r.slot===2);
    assert.equal(first.actors.find(r=>r.slot===0).setup,1);
    assert.equal(shaman.follow,1);
    assert.equal(shaman.linked,shaman.assists);
    assert.ok(shaman.linked>=2);
  }
});

test('9152020331: exposed Ancient explains the ending without promoting a buyback last hit',()=>{
  const run=closingFixture(9152020331,130);
  assert.equal(run('a.closing.mega'),2400);
  assert.equal(run('a.closing.exposed'),3012);
  assert.equal(run('a.closing.last'),-31477);
  assert.ok(run('match.events.buybacks.some(b=>b.time===4235)'));
  assert.equal(run('a.absences.length'),0);
  assert.doesNotMatch(run('attributionHtml(row,frames)'),/买活后终结比赛/);
  assert.equal(run(`const beforeHtml=attributionHtml(row,frames);
    match.events.buildings.forEach(b=>b.slot=null);attributionHtml(row,frames)===beforeHtml`),true);
  assert.equal(run('match.events.buildings.pop(); closingEvidence(match)'),null);
});

test('lone deaths require ten complete logs and distinct windows without nearby trades',()=>{
  const {run}=roleFixture();
  run(`const roster=Array.from({length:10},(_,slot)=>({slot,rad:slot<5,hasDeaths:true,d:0,dl:[]}));
    const m={dur:1800,players:roster},actor=roster[0];
    Object.assign(actor,{d:5,dl:[-5,120,360,800,1790]})`);
  assert.equal(run('loneDeathWindows(m,actor).join()'),'120,360,800');
  assert.equal(run('roster[1].hasDeaths=false;loneDeathWindows(m,actor)'),null);
  assert.equal(run('Object.assign(roster[1],{hasDeaths:true,d:1,dl:[820]});loneDeathWindows(m,actor)'),null);
  assert.equal(run('roster[1].dl=[108];loneDeathWindows(m,actor)'),null);
  assert.equal(run('roster[1].dl=[900];actor.dl[3]=500;loneDeathWindows(m,actor)'),null);
});

test('comparative pressure needs independent phase, team and counterpart evidence',()=>{
  const {run}=roleFixture();
  const check=change=>run(`(()=>{
    const role={performance:28,conflicts:[],features:{teamKills:20,killParticipation:.3},
      adjustments:{},components:Array(8).fill(0),kp:.3,lane:{advantage:25},
      phases:[0,1].map(i=>({i,rating:25,d:3,k:1,weight:15}))};
    const player={pos:1,rad:true,positionConfidence:"high",td:0};
    const entry={player,window:{k:2,d:8,a:4},role};
    const rival={player:{...player,rad:false},window:{d:2},role:{performance:74,conflicts:[]}};
    const team=[2,3,4,5].map(pos=>({player:{...player,pos},window:{d:5},role:{performance:52}}));
    const frames=[0,1].map(()=>({ranked:[rival]})),match={dur:1800};
    ${change}
    return comparativePressure(match,{ranked:[entry,rival,...team]},frames,entry,rival);
  })()`);
  assert.ok(check('').responsibility>=70);
  assert.ok(check('role.adjustments.fightback=2;role.components[7]=-2').responsibility>=70);
  assert.equal(check('match.rw=true').responsibility,check('match.rw=false').responsibility);
  for(const change of ['team.forEach(x=>x.role.performance=32)','role.phases.pop()',
    'rival.role.performance=42','entry.window.a=null',
    'player.td=7500','role.conflicts=["hd"]','match.events={absences:[{start:10,end:200}]}']){
    assert.equal(check(change),null,change);
  }
  const support='team[3].player.pos=1;player.pos=rival.player.pos=5;';
  const output='player.hd=30000;team.forEach(x=>x.player.hd=15000);role.features.fights={score:70};';
  assert.equal(check(output).comparison.outputRelief,10);
  assert.equal(check(output+'role.features.fights.score=55').comparison.outputRelief,0);
  const logs=`match.players=[player,...Array.from({length:9},()=>({}))];
    match.players.forEach((x,slot)=>Object.assign(x,{slot,rad:slot<5,d:0,dl:[],hasDeaths:true}));
    Object.assign(player,{d:8,dl:[120,250,320,440,790,950,1050,1250]});`;
  assert.equal(check(output+logs).comparison.outputRelief,0);
  const relative=support+'role.damage=80;role.tower=100;player.td=1500;';
  assert.equal(check(relative),null);
  assert.ok(check(relative+logs));
  assert.equal(check(relative+logs+'player.td=2500'),null);
  assert.ok(check(support));
  assert.equal(check(support+'role.lane.protection={credit:1}'),null);
  assert.equal(check(support+'role.lane.advantage=65'),null);
});

test('sustained core gaps need active rivals, low output and two meaningful windows',()=>{
  const {run}=roleFixture();
  const check=change=>run(`(()=>{
    const p={pos:1,rad:true,k:1,a:1,d:6,hd:6235,td:0},q={pos:1,rad:false,k:9,d:0,hd:11659};
    const match={players:[p,q],dur:1342},features={teamKills:13,killParticipation:2/13};
    const phases=[{i:0,rating:31,d:1},{i:1,rating:8,d:4},{i:2,rating:10,d:1}];
    const frames=phases.map(()=>({ranked:[
      {player:p,window:{score:26,cross:0}},
      {player:q,role:{performance:78},window:{score:75,k:4}}
    ]}));
    ${change}
    return sustainedCoreGap(match,p,q,features,phases,frames);
  })()`);
  assert.equal(check('').gaps.length,2);
  assert.equal(check('match.rw=true').gaps.length,2);
  for(const change of ['p.pos=q.pos=4','p.pos=q.pos=5','p.td=1200','p.hd=null','p.a=null',
    'p.hd=10000','p.positionConfidence="low"','features.killParticipation=.5',
    'frames[0].ranked[1].window.k=1','phases[0].rating=null','phases[1].d=3',
    'match.events={absences:[{start:600,end:780}]}','match.provenance={conflicts:[{slot:0}]} ; p.slot=0',
    'p.pos=q.pos=2;p.lane=q.lane=2']){
    assert.equal(check(change),null,change);
  }
  assert.equal(check('p.pos=q.pos=2;p.lane=q.lane=2;p.hd=3500').gaps.length,2);
});

test('rating colors follow displayed precision across badges and rings',()=>{
  const run=source=>vm.runInContext(source,context);
  const context=vm.createContext({});
  run(read('src/ui/maps.js'));
  for(const [score,tone] of [[3.9,'red'],[4,'amber'],[5,'neutral'],[6.99,'teal'],[8,'green'],[9,'gold'],[10,'gold']]){
    for(const fn of ['scB','ring']){
      assert.ok(run(fn+'('+score+')').includes('data-rating="'+tone+'"'));
    }
  }
  assert.equal(run('ring(null)'),'');
  assert.doesNotMatch(run('scB(NaN)'),/data-rating|NaN/);
});

test('review filters distinguish self, teammate and opponent and ignore provisional picks',()=>{
  const {run}=environment();
  run(read('src/analytics/attribution.js'));
  run(read('src/analytics/aggregate.js'));
  run(`const row={m:{parsed:true},slot:1,rad:true,an:{mvp:"MVP"},win:true};
    const pressure={entry:{player:{slot:2,rad:true}}};
    const prime=()=>cacheLossReview(row.m,{ranked:Array(10),pressure});
    const hit=review=>filterRows([row],{review}).length;
    prime()`);
  assert.equal(run('hit("mvp")+hit("ally")'),2);
  assert.equal(run('hit("self")+hit("enemy")'),0);
  assert.equal(run('row.slot=2; hit("self")'),1);
  assert.equal(run('row.slot=128; row.rad=false; hit("enemy")'),1);
  assert.equal(run('pressure.provisional=true; prime(); hit("enemy")'),0);
  assert.equal(run('row.an.mvp="败方MVP"; hit("mvp")'),0);
  assert.equal(run('row.m.parsed=false; hit("ally")'),0);
});

test('comeback filters use the winning side and require uninterrupted in-game samples',()=>{
  const {run}=environment();
  run(read('src/analytics/attribution.js'));
  run(`const m={parsed:true,rw:false,ga:[0,5200,5000,6100],dur:1800};
    const hit=(key,rad=false)=>matchesReviewFilter({m,rad},key)`);
  assert.equal(run('hit("comeback") && hit("thrown",true)'),true);
  assert.equal(run('hit("thrown") || hit("comeback",true)'),false);
  assert.equal(run('m.dur=179; hit("comeback")'),false);
  assert.equal(run('m.dur=1800; m.ga[2]=null; hit("comeback")'),false);
  assert.equal(run('m.ga=[-5100,-5000,-5900]; m.rw=true; hit("comeback",true)'),true);
  assert.equal(run('m.winnerKnown=false; hit("comeback",true)'),false);
});

test('review timeline follows exact phase boundaries, including merged late data',()=>{
  const {run}=environment();
  run(read('src/ui/review.js'));
  assert.deepEqual(Array.from(run('[600,601,1200,1201,2100,2101].map(t=>eventPeriod(t,false))')),[10,20,20,35,35,-1]);
  assert.equal(run('eventPeriod(2101,true)'),run('AFTER20'));
  const html=run(`timelineHtml([{minute:1,second:60,label:"<hero>",priority:5}],[100,null,300],false)`);
  assert.match(html,/&lt;hero&gt;/);
  assert.doesNotMatch(html,/→/);
});

test('timeline keeps events without gold and labels opening from the reviewed side',()=>{
  const {run}=environment();
  run(read('src/ui/review.js'));
  run('const row={rad:false,m:{parsed:true,dur:1200,players:[]}}, frames=[{},{},{},{},{events:{opening:{minute:10,rad:true}}}]');
  assert.match(run('reviewGraph(row,frames,99)'),/敌方建立经济优势/);
  assert.doesNotMatch(run('reviewGraph(row,frames,99)'),/data-cursor|最大领先/);
  assert.match(run('row.rad=true;reviewGraph(row,frames,99)'),/己方建立经济优势/);
});

test('personal report preserves chronology and handles partial rating coverage',()=>{
  const {run}=environment();
  run(read('src/analytics/aggregate.js'));
  run(`const rows=Array.from({length:50},(_,start)=>({start,slot:1,rad:true,win:start>=25,
    m:{parsed:true},an:{score:start>=25?7:6,mvp:start>=25?"MVP":"败方MVP"}}));
    const report=()=>personalReport(rows,{},r=>({pressure:{slot:1,rad:true},provisional:r.start>=25}));`);
  assert.deepEqual(Array.from(run('report().map(m=>m.delta)')),[100,1,25,-25,null]);
  assert.equal(run('rows[49].an=null; report()[1].n'),24);
  assert.equal(run('report()[2].delta'),null);
  assert.equal(run('rows.slice(-6).forEach(r=>r.an=null); report()[1].delta'),null);
  assert.equal(run('rows[49].m.winnerKnown=false; report()[0].n'),24);
  assert.equal(run('report()[4].value'),null);
  assert.equal(run('rows.shift();report()[0].delta'),null);
});

test('loss report separates personal, teammate and unassigned games without losing overlaps',()=>{
  const {run}=environment();
  run(read('src/analytics/attribution.js'));
  run(`const row={win:false,rad:true,slot:1,m:{parsed:true}};
    const pressure={rad:true,slot:1,pos:3}, leader={rad:false,pos:2}, links=[];
    const result=lossBreakdown([{...row,pressure,leader},{...row,slot:2,pressure,leader},
      {...row,pressure,provisional:true},{...row,m:{parsed:false}}],r=>r,
      (_,kind,pos,enemy)=>links.push([kind,pos,enemy]));`);
  assert.deepEqual(JSON.parse(run('JSON.stringify(links)')),[['self',3,2],['ally',3,2],['unassigned',null,null]]);
  assert.equal(run('result.losses-result.scored'),1);
});

test('automatic language follows browser preference order until explicitly overridden',()=>{
  const {context,run}=environment();
  let click,languageChange,stored='invalid';
  context.navigator={languages:['de-DE','zh-Hant','en-AU']};
  context.Event=class{};
  context.addEventListener=(key,fn)=>{if(key==='languagechange') languageChange=fn;};
  const picker={querySelectorAll:()=>[],dispatchEvent(){},addEventListener:(_,fn)=>{click=fn;}};
  context.document={documentElement:{lang:'zh-CN'},getElementById:()=>picker,
    body:{nodeType:1,matches:()=>false,hasAttribute:()=>false,childNodes:[]}};
  context.localStorage={getItem:()=>stored,setItem:(_,v)=>{stored=v;},removeItem:()=>{stored=null;}};
  context.MutationObserver=class{observe(){} disconnect(){}};
  run(read('src/ui/language.js').replace('/*@EN@*/{}',()=>read('src/ui/en.json')));
  const select=lang=>click({target:{closest:()=>({dataset:{lang}})}});
  const active=()=>context.document.documentElement.lang;
  assert.equal(active(),'zh-CN');
  context.navigator.languages=['en-AU','zh-CN'];
  languageChange();
  assert.equal(active(),'en');
  select('zh-CN');
  languageChange();
  assert.equal(active(),'zh-CN');
  context.navigator.languages=['fr-FR'];
  select('auto');
  assert.equal(stored,null);
  assert.equal(active(),'en');
  context.navigator.languages=[];
  context.navigator.language='zh-TW';
  languageChange();
  assert.equal(active(),'zh-CN');
  context.localStorage.setItem=()=>{throw Error('blocked');};
  select('en');
  assert.equal(active(),'en');
});

test('overview uses two non-overlapping 25-match windows and never backfills missing results',()=>{
  const {run}=environment();
  run(read('src/analytics/aggregate.js'));
  run(read('src/ui/insights.js'));
  run(read('src/ui/trends.js'));
  run(`const rows=Array.from({length:60},(_,start)=>({start,win:start>=35,m:{winnerKnown:true}}));
    const rate=(rs,f)=>rs.length?rs.filter(f).length/rs.length:null;
    const laneRs=()=>[], pct100=x=>Math.round(x*100)+"%",tl=()=>"Full";
    rows[34].an={};rows[59].an={};`);
  assert.deepEqual(Array.from(run('overviewMatches(rows,2).map(r=>r.start)')).slice(0,2),[59,58]);
  assert.equal(run('overviewMatches(rows,2).length'),50);
  assert.equal(run('recentCauses(rows).ctx.n'),1);
  assert.equal(run('recentCauses(rows).ctx.total'),25);
  assert.equal(run('rows[59].m.winnerKnown=false;recentCauses(rows).ctx.n'),0);
  assert.equal(run('overviewMatches(rows.slice(-49),2).length'),49);
  assert.equal(run('overviewMatches(rows.slice(-25),2).length'),25);
});

test('full match swing summary spells out minutes on both card and review',()=>{
  const run=closingFixture('9158433684-od',0);
  run('matchAttribution=()=>({known:true,won:true,swing:{start:30,end:35,a:100,b:3500,delta:3400},victory:[],absences:[],recoveries:[],leadLosses:[]})');
  assert.equal(run('attributionHtml(row,frames,true).result'),'30–35 分钟 己方扩大经济优势');
  assert.match(run('attributionHtml(row,frames)'),/30–35 分钟 己方扩大经济优势/);
});

test('opening review pairs actual lanes once and preserves cached role comparisons',()=>{
  const {run}=environment();
  run(`
    const entry=(pos,slot,lane)=>({player:{pos,slot,lane},gold:2000+slot,rating:9});
    const pairs=[1,2,3,4,5].map(pos=>({pos,ally:entry(pos,pos,[0,1,2,3,3,1][pos]),
      enemy:entry(pos,pos+10,[0,3,2,1,1,3][pos])}));
    const order=()=>openingDuels(pairs).map(r=>[r.lane,r.ally?.player.pos,r.enemy?.player.pos].join(':')).join(',');
  `);
  assert.equal(run('order()'),'3:3:1,3:4:5,2:2:2,1:1:3,1:5:4');
  assert.equal(run('pairs[0].ally.rating'),9);
  assert.equal(run('openingDuels(pairs.map(({ally,enemy})=>({ally:{...ally,player:{...ally.player,rad:true,lane:0}},enemy:{...enemy,player:{...enemy.player,rad:false,lane:0}}}))).every(r=>r.inferred && r.ally && r.enemy)'),true);
  assert.equal(run('pairs[3].enemy.player.lane=3;order()'),'3:3:1,3:4:5,3::4,2:2:2,1:1:3,1:5:');
});

test('opening damage separates targets, includes mid, excludes allies and the next phase',()=>{
  const {run}=environment();
  run(`
    const team=Array.from({length:10},(_,i)=>({hero:i+1,slot:i<5?i:128+i-5,rad:i<5}));
    const hit=(t,a,b,d)=>[t,'npc_dota_hero_h'+a,'npc_dota_hero_h'+b,d];
    replayTactics({players:team,actions:[],laneHits:[hit(1,1,6,120),hit(599,1,6,180),hit(90,1,7,40),
      hit(400,2,8,210),hit(600,1,6,700),hit(-1,1,6,900),hit(1,1,2,90)]},team,n=>'h'+n);
  `);
  assert.equal(run('JSON.stringify(team[0].damage10)'),'{"128":300,"129":40}');
  assert.equal(run('team[1].damage10[130]'),210);
  assert.equal(run('Object.keys(team[2].damage10).length'),0);
});

test('deficit scales with match time and requires pre-fight confirmation',()=>{
  const {run}=environment();
  assert.equal(run('[10,20,30,40,60,80].map(t=>deficitThreshold(t)).join()'),'3000,4000,6000,8000,12000,12000');
  run('function checkSwing(t,g,prior){const ga=Array(t+4).fill(0);ga[t-1]=-prior;ga[t]=-g;return recoveryWindow({dur:(t+3)*60,ga},true,t*60+1)}');
  for(const minute of [20,30,40]){
    const threshold=minute*200;
    assert.equal(run('checkSwing('+minute+',2000,10000)'),null);
    assert.equal(run('checkSwing('+minute+','+(threshold-1)+',10000)'),null);
    assert.equal(run('checkSwing('+minute+','+threshold+',2000)'),null);
    assert.ok(run('checkSwing('+minute+','+threshold+',10000)'));
  }
});

test('gank relief respects target, objectives, attribution window and trade cost',()=>{
  const {run}=environment();
  run(`const actor={slot:0,rad:true};
    const game={dur:2400,players:[actor,...[1,4,5].map((pos,i)=>({slot:128+i,hero:10+i,pos,rad:false}))],
      events:{objectives:[]},ga:Array(41).fill(0)};
    const pick=(slot,time=1210)=>({slot,time});
    const result=(list=[pick(128)],end=40)=>gankImpact(game,actor,list,end);
    const rs={time:1250,kind:"roshan",rad:true};`);
  const base=run('result().relief');
  assert.ok(base>0);
  assert.equal(run('result([pick(129)]).relief'),base);
  assert.ok(run('result([pick(129),pick(130,1220)]).relief')>base);
  assert.equal(run('result([pick(129),pick(130,1220)]).events.length'),1);
  const secured=run('game.events.objectives=[rs];result().relief');
  assert.ok(secured>base);
  assert.equal(run('result([pick(128)],20.5).relief'),base);
  assert.ok(run('result([{...pick(128),estimated:true}]).relief')<secured);
  assert.ok(run('game.events.objectives=[{...rs,time:1220}];result().relief')>secured);
  assert.equal(run('game.events.objectives=[{...rs,rad:false}];result().relief'),base);
  assert.equal(run('game.events.objectives=[{...rs,time:1271}];result().relief'),base);
  assert.ok(run('game.events.objectives=[{...rs,kind:"building",building:"tower2",rad:false}];result().relief')>base);
  assert.ok(run('game.events.objectives=[];actor.dl=[1215];result().relief')<base);
  assert.ok(run('actor.dl=[];game.ga[21]=1100;game.ga[22]=900;result().relief')>base);
  assert.equal(run('game.ga[22]=0;result().relief'),base);
  assert.ok(run('game.players[1].kl=[[1200,"victim"],[1150,"victim"]];result().relief')>base);
  assert.ok(run('game.events.buybacks=[{slot:128,time:1211}];result().relief')<base);
  const two=run('game.events.buybacks=[];game.players[1].kl=[];game.ga.fill(0);game.events.objectives=[rs,{...rs,time:1390}];result([pick(128),pick(128,1350)]).relief');
  assert.ok(two>secured && two<2*secured && two<=12);
  run("game.events.objectives=[];game.players.push({slot:131,rad:false},{slot:132,rad:false});for(const q of game.players) q.nwt=Array(21).fill(5000);game.players[2].nwt[20]=14000");
  assert.ok(run('result([pick(129)]).relief>result([pick(128)]).relief'));
  assert.equal(run('game.players[2].nwt[21]=0;result([pick(129)]).relief>result([pick(128)]).relief'),true);
});

test('rival kills never add death points to a surviving carry',()=>{
  const run=closingFixture('9157081621-od',0);
  run(`const pair=frames[1].pairs.find(x=>x.ally.player.pos===1);
    pair.ally.window.d=0;
    pair.enemy.window.k=4;
    evaluateRoles(match,frames[1],20,frames[0]);`);
  assert.equal(run('pair.ally.role.components[3]'),0);
  assert.equal(run('pair.ally.role.exposureEvidence[0]'),'deaths');
});

test('initiative rewards early actions, keeps a softer death discount and caps full credit',()=>{
  const {run}=environment();
  assert.equal(run('initiativeRatio(0,2,0)'),0);
  assert.equal(run('initiativeRatio(1,2,0)'),2/3);
  assert.equal(run('initiativeRatio(3,2,0)'),1);
  assert.equal(run('initiativeRatio(2,2,1)'),1/1.65);
});

test('tempo counts openings equally, discounts passive assists and accounts for saves',()=>{
  const {run}=environment();
  run(`function measure(data){
    const entries=Array.from({length:10},(_,i)=>({player:{pos:i%5+1},window:{gpm:500,xpm:500,k:0,d:0,a:0,cross:0,...data}}));
    scoreTempoEntries(entries,1);
    return entries.map(e=>e.window.score);
  }`);
  const farm=run('measure({})'),open=run('measure({openings:1})'),save=run('measure({saves:1})');
  assert.equal(farm[3],farm[4]);
  assert.ok(open.every((n,i)=>n>farm[i]));
  assert.ok(save[4]>farm[4]);
  assert.equal(save[3],save[4]);
  assert.equal(save[2],farm[2]);
  const early=run('measure({a:2})'),later=run('measure({a:4})');
  assert.ok(early[4]-farm[4]>later[4]-early[4]);
  assert.equal(early[4]-farm[4],early[3]-farm[3]);
  assert.ok(run('measure({cross:2,gankImpact:{weight:.9}})[3]>measure({cross:2,gankImpact:{weight:.3}})[3]'));
});

test('9162678428: sustained combat beats cleanup kills, with symmetric matchup scores',()=>{
  const {context,run}=environment();
  context.payload=JSON.parse(read('tests/fixtures/9162678428-od.json'));
  context.names=JSON.parse(read('src/consts.json')).h;
  const f=run('const m=adaptOpenDota(payload,id=>names[id][2]); reviewFrames({m,rad:true})[4]');
  const am=f.ranked.find(e=>e.player.hero===1).window;
  assert.equal(f.leader.player.hero,42);
  assert.ok(am.effectiveKills<am.k*.6);
  assert.ok(f.leader.window.score>am.score+10);
  assert.deepEqual([...am.tempoWeights],[21,21,16,18,24]);
  for(const {ally,enemy} of f.pairs){
    assert.equal(ally.rating+enemy.rating,10);
    assert.ok(ally.rating>0 && ally.rating<10);
  }
});

test('tempo discounts a lead and requires sustained gains inside the window',()=>{
  const {run}=environment();
  run('const game={ga:Array(32).fill(0)}, weight=end=>tempoStakes(game,true,1210,end).weight');
  assert.equal(run('weight(22)'),1);
  assert.equal(run('game.ga[21]=4000; weight(22)'),1);
  assert.equal(run('game.ga[22]=4000; weight(21)'),1);
  assert.ok(run('weight(22)')>1);
  assert.ok(run('game.ga.fill(14000); weight(22)')<.5);
});

test('9177748619 regression: a missing side log cannot erase valid mid evidence',()=>{
  const run=realFixture();
  run(`// Model independent death logs as supplied by STRATZ.
    for(const p of real.players.filter(p=>p.pos===2)){
      p.dl=real.players.filter(q=>q.rad!==p.rad).flatMap(q=>q.kl)
        .filter(([,victim])=>victim==="npc_dota_hero_"+p.heroKey).map(([time])=>time);
      p.hasDeaths=true;
    }
    const before=reviewFrames(game), expected=before[4].pairs[1].ally.role.midCase;
    const loseLog=p=>{ p.hasKills=false; p.kl=[]; };
    loseLog(before[0].pairs[3].ally.player);
    const partial=reviewFrames(game), midRole=partial[4].pairs[1].ally.role;`);
  assert.ok(run('expected.candidate'));
  assert.equal(run('partial[1].ranked'),undefined);
  assert.equal(run('midRole.midCase?.penalty'),run('expected.penalty'));
  assert.ok(run('midRole.midCase.candidate'));
  assert.equal(run('loseLog(before[0].pairs[1].ally.player); reviewFrames(game)[4].pairs[1].ally.role.midCase'),null);
});

test('mid collapse ignores tempo ranks, leadership and score scale',()=>{
  const run=realFixture();
  run(`const stages=reviewFrames(game);
    const evidence=()=>midPressure(stages[4].pairs[1].ally,stages[4].pairs[1].enemy,stages[0],stages[1],stages[4]);
    const original=evidence();`);
  assert.equal(run('original.candidate'),true);
  run(`for(const frame of stages){
    if(!frame.ranked) continue;
    frame.leader=frame.pairs[1].ally;
    frame.ranked.reverse();
    for(const e of frame.ranked) e.window.score=e.player.hero===19?100:0;
  }`);
  assert.deepEqual(run('evidence()'),run('original'));
  assert.equal(run('stages[1].pairs[1].enemy.window.cross=9;evidence().counter'),4);
  assert.equal(run('evidence().enemyActions'),9);
});

test('mid continuation excludes early totals and respects late counterplay and missing data',()=>{
  const {run}=environment();
  run(`const self={k:0,d:4,a:1},opp={k:9,d:0,a:4};
    const late=(own,enemy)=>midContinuation(own,enemy,self,opp);`);
  assert.equal(run('late(self,opp).continued'),false);
  assert.equal(run('late(self,{...opp,k:12}).continued'),true);
  assert.equal(run('late({...self,a:7},{...opp,k:12}).continued'),false);
  assert.equal(run('late(self,{...opp,k:12,d:3}).continued'),false);
  assert.equal(run('late(self,{...opp,k:null})'),null);
  assert.equal(run('late(self,{...opp,k:8})'),null);
});

test('cached rating v33 migrates in one batch and leaves saved snapshots untouched',async()=>{
  const run=closingFixture(9153367662,130);
  run(`let saves=0;
    const writes=[];
    idb={transaction(){
      saves++;
      const tx={objectStore:()=>({put(value,key){writes.push([key,value.ratingVersion]);}})};
      setTimeout(()=>tx.oncomplete(),0);
      return tx;
    }};
    const stale={...match,ratingVersion:33,players:match.players.map(p=>({...p,score:99,mvp:"old"}))};
    cache[match.id]=stale; idbSaved.set(String(match.id),stale);
    const list=[{match_id:match.id},{match_id:123}];
    const refreshed=rowsFromCache(list)[0].m;`);
  assert.ok(await run('pendingWrite'));
  assert.ok(run('writes.length===1 && writes[0][0]===String(match.id) && writes[0][1]===RATING_VERSION'));
  assert.equal(run('saves'),1);
  assert.ok(run('refreshed===cache[match.id] && refreshed!==stale && refreshed.ratingVersion===RATING_VERSION'));
  assert.ok(run('stale.players.every(p=>p.score===99 && p.mvp==="old")'));
  assert.ok(run('refreshed.players.every(p=>p.score!==99 && p.mvp!=="old")'));
  assert.ok(run('rowsFromCache(list)[0].m===refreshed'));
  assert.ok(await run('pendingWrite'));
  assert.equal(run('saves'),1);
});

test('lead creation credits prior involvement once per minute and resets on a reversal',()=>{
  const {run}=environment();
  run(`const game={ga:[0,1500,3000,6000,6000,0,6000]};
    const history=(kl,assistTimes=[])=>tempoOwnership(game,{rad:true,k:kl.length,kl,a:assistTimes.length,assistTimes},6);
    const lead=history([[40],[90],[150]]);
    const late=history([[210]]);
    const assist=history([],[40,90,150]);`);
  assert.equal(run('tempoStakes({ga:[0,300,350]},true,40,2,[.01]).swing'),0);
  assert.equal(run('lead[1]'),0);
  assert.equal(run('lead[2]'),.5);
  assert.deepEqual(run('history([[40],[41],[90],[150]],[40])'),run('lead'));
  assert.ok(run('lead[3]>assist[3] && assist[3]>late[3]'));
  assert.ok(run('tempoStakes(game,true,210,4,lead).weight>tempoStakes(game,true,210,4,late).weight'));
  assert.equal(run('lead[5]'),0);
  assert.equal(run('lead[6]'),0);
  assert.equal(run('tempoOwnership({ga:[],players:[]},{},6).length'),0);
});

test('comeback value depends on retention without reading past the phase boundary',()=>{
  const {run}=environment();
  run(`const ga=Array(25).fill(-8000);ga[21]=ga[22]=ga[23]=-5500;
    const swing=end=>tempoStakes({ga},true,1210,end).swing;
    const stop=swing(24),partial=swing(22);`);
  assert.ok(run('stop>0 && (ga[24]=-5500,swing(24)>stop)'));
  assert.equal(run('swing(22)'),run('partial'));
});

test('a mid rotation keeps its value when the carry takes the last hit',()=>{
  const {players,run}=roleFixture();
  players.forEach((p,i)=>{
    Object.assign(p,{slot:i<5?i:i+123,heroKey:'h'+i,hasKills:true,hasAssists:true,
      k:0,a:0,d:0,kl:[],assistLog:[],assistTimes:[]});
    p.kda[10]=[0,0,0];
  });
  const play=(killer,assistant)=>{
    Object.assign(killer,{k:1,a:0,kl:[[480,'npc_dota_hero_h7']],assistLog:[],assistTimes:[]});
    Object.assign(assistant,{k:0,a:1,kl:[],assistLog:[[480,130]],assistTimes:[480]});
    killer.kda[10]=[1,0,0]; assistant.kda[10]=[0,0,1];
    const e=run('tempoFrame(row,10).pairs[1].enemy');
    assert.equal(e.window.cross,1);
    return [e.window.score,e.role.performance,e.role.features.initiative,e.window.gankImpact.relief];
  };
  assert.deepEqual(play(players[1],players[0]),play(players[0],players[1]));
});

test('fight damage and verified initiation upgrade the linked assist once, with a neutral fallback',()=>{
  const {run}=environment();
  run(`const team=Array.from({length:5},(_,slot)=>({slot,rad:true}));
    const victim={slot:128,rad:false,hero:22},p=team[1];
    p.assistTimes=[100];p.assistLog=[[100,128]];
    const fight={start:90,end:105,players:team.map(q=>({slot:q.slot,damage:q===p?850:40}))};
    const match={players:[...team,victim],events:{fights:[fight]}};
    const credit=end=>assistEvidence(match,p,{},end)[0].credit;`);
  assert.equal(run('credit(2)'),1);
  assert.equal(run('credit(1.7)'),.8);
  assert.equal(run('fight.players[1].damage=0;credit(2)'),.8);
  assert.equal(run('victim.engagements=[[94,2,1]];credit(2)'),1);
  assert.equal(run('victim.engagements=[[94,2,2]];credit(2)'),.8);
});

test('9157081621: a weaker mid case cannot suppress a stronger independent comparison',()=>{
  const run=closingFixture('9157081621-od',0);
  assert.equal(run('frames[4].pressure.entry.player.hero'),137);
  assert.ok(run('frames[4].pressure.comparison.gaps.length>=2'));
  assert.equal(run('frames[4].pressure.entry.role.components[4]'),0);
});

test('grave and observed healing form one rescue sequence, never self-healing or a cast-only bonus',()=>{
  const {run}=environment();
  run(`function rescue({hp=112,death=false,cast=true,wrong=false,self=false}={}){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1,d:0,dl:[]}));
    if(death){ps[1].d=1;ps[1].dl=[105];}
    const actions=cast?[[95,0,"dazzle_shallow_grave",wrong?2:1,5]]:[];
    replaySupportEvents({players:ps,dur:1800,kills:[],actions,exchanges:[
      [96.9,0,5,1,50,1],[97,1,self?1:0,1,111,hp],
      [97,1,self?1:0,1,111,hp]]},ps,new Map(ps.map(q=>[q.pid,q])));
    return supportPlays({players:ps},ps[0],1800);
  }`);
  assert.equal(run('rescue().length'),1);
  assert.equal(run('rescue()[0].rescue'),'death_prevention');
  assert.equal(run('rescue()[0].value'),111);
  assert.equal(run('supportPlayUnits(rescue()[0])'),1.5);
  assert.equal(run('rescue({cast:false})[0].rescue'),undefined);
  assert.equal(run('rescue({wrong:true})[0].rescue'),undefined);
  assert.equal(run('rescue({death:true}).length'),0);
  assert.equal(run('rescue({self:true}).length'),0);
  assert.equal(run('rescue({hp:99}).length'),0);
});
test('scoped allied healing takes precedence over the ambiguous scoreboard in support utility',()=>{
  const {run}=environment();
  assert.equal(run('supportImpact({dur:1800},{pos:5,heal:7336,allyHeal:0})'),null);
  assert.equal(run('supportImpact({dur:1800},{pos:5,heal:7336,allyHeal:1500}).terms[0].value'),1500);
  assert.equal(run('supportImpact({dur:1800,events:{support:[{slot:1,stuns:30}]}},{pos:5,slot:1,heal:7336,allyHeal:0}).score'),50);
});


test('local 9164779989 replay identifies Dazzle saving Legion at 12:56 once',t=>{
  const file='data/calibration/replay/9164779989.json';
  if(!fs.existsSync(path.join(__dirname,'..',file))) return t.skip('Local replay unavailable');
  const {context,run}=environment();
  const {h}=JSON.parse(read('src/consts.json'));
  context.heroName=id=>h[id][2];
  context.demo=JSON.parse(read(file));
  const plays=run(`(()=>{const m=adaptReplay(demo,null,null,{lastModified:0},heroName,()=>0);
    return supportPlays(m,m.players.find(p=>p.hero===50),m.dur)
      .filter(p=>p.hero===104 && p.t>=775 && p.t<780)})()`);
  assert.equal(plays.length,1);
  assert.equal(plays[0].rescue,'death_prevention');
  assert.equal(plays[0].cast,775);
  assert.equal(plays[0].value,111);
});

test('beneficial status registry evaluates allied abilities and items using shared evidence rules',()=>{
  const {run}=environment();
  run(`function statusCase(key="item_glimmer_cape",modifier="modifier_item_glimmer_cape",options={}){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1,d:0,dl:[]}));
    const target=options.self?0:options.enemy?5:1;
    if(options.death){ps[target].d=1;ps[target].dl=[108];}
    const statuses=options.castOnly?[]:[[100,2,0,target,modifier],[100,2,0,target,modifier]];
    if(options.removed) statuses.push([100.1,3,0,target,modifier]);
    if(options.overlap) statuses.push([100,2,2,target,modifier]);
    const exchanges=options.noPressure?[]:[[99,0,6,target,300,400],[101,0,6,target,350,50]];
    if(options.heal) exchanges.push([101.1,1,0,target,150,200]);
    if(options.offense){exchanges.push([102,0,target,5,200,10]);ps[5].d=1;ps[5].dl=[103];}
    replaySupportEvents({players:ps,dur:1800,actions:[[100,0,key,target,key.startsWith("item_")?6:5]],statuses,exchanges,kills:[]},ps,new Map(ps.map(q=>[q.pid,q])));
    const m={players:ps};
    return {ps,events:ps[0].beneficialEvents??[],units:beneficialStatusPlays(m,ps[0],0,1800,supportPlays(m,ps[0],1800)),plays:supportPlays(m,ps[0],1800),early:beneficialStatusPlays(m,ps[0],0,105)};
  }`);
  assert.equal(run('statusCase().events.length'),1);
  assert.equal(run('statusCase().units[0].units'),.5);
  assert.equal(run('statusCase().early.length'),0);
  assert.equal(run('statusCase("abaddon_aphotic_shield","modifier_abaddon_aphotic_shield").units[0].family'),'protection');
  assert.equal(run('statusCase("ogre_magi_bloodlust","modifier_ogre_magi_bloodlust",{offense:true}).units[0].family'),'offense');
  assert.equal(run('statusCase("ogre_magi_bloodlust","modifier_ogre_magi_bloodlust").events.length'),0);
  for(const option of ['castOnly','noPressure','death','self','enemy','removed','overlap'])
    assert.equal(run(`statusCase(undefined,undefined,{${option}:true}).events.length`),0,option);
  assert.equal(run('statusCase("item_lotus_orb","modifier_item_lotus_orb_active").events.length'),0);
  assert.equal(run('statusCase("unknown_item","modifier_unknown_item").events.length'),0);
  assert.equal(run('statusCase(undefined,undefined,{heal:true}).units.length'),0);
  assert.equal(run('statusCase(undefined,undefined,{heal:true}).plays[0].statusUnits'),.5);
  assert.equal(run('validBeneficialEvent([100,111,1,"item_glimmer_cape","modifier_survival",101])'),true);
  assert.equal(run('validBeneficialEvent([100,101,1,"item_glimmer_cape","modifier_survival",101])'),false);
  assert.equal(run('validBeneficialEvent([100,111,1,"item_glimmer_cape","critical_hp",101])'),false);
});

test('beneficial status escape needs confirmed application and actual cessation of pressure',()=>{
  const {run}=environment();
  run(`function escapeCase(chased){
    const ps=Array.from({length:10},(_,i)=>({pid:i,slot:i,rad:i<5,hero:i+1,d:0,dl:[]}));
    const exchanges=[[99,0,5,1,300,150]];
    if(chased) exchanges.push([103,0,5,1,100,50]);
    replaySupportEvents({players:ps,dur:1800,actions:[],statuses:[[100,2,0,1,"modifier_item_forcestaff_active"]],exchanges,kills:[]},ps,new Map(ps.map(q=>[q.pid,q])));
    return beneficialStatusPlays({players:ps},ps[0],0,1800);
  }`);
  assert.equal(run('escapeCase(false)[0].family'),'escape');
  assert.equal(run('escapeCase(true).length'),0);
});

test('match-level rank is preserved and sparse player ranks are not a match estimate',()=>{
  const {run}=environment();
  assert.equal(run('adaptRow({match_id:1,player_slot:0,average_rank:55.5},null).averageRank'),55.5);
  assert.equal(run('matchMedal({averageRank:61}).tier'),61);
  assert.equal(run('matchMedal({m:{players:[{rad:true,rank:80}]}})'),null);
  assert.equal(run('matchMedal({m:{players:Array.from({length:6},(_,i)=>({rad:i<3,rank:51+i%3}))}}).source'),'median');
});

test('match rank uses public summary before cached match estimates and does not invent coverage',()=>{
  const {run}=environment();
  assert.equal(run('matchMedal({averageRank:73,m:{averageRank:55}}).tier'),73);
  assert.equal(run('matchMedal({averageRank:73}).count'),null);
  assert.equal(run('matchMedal({averageRank:0,m:{players:[]}})'),null);
  assert.equal(run('matchMedal({m:{players:[]},scoreboard:{players:Array.from({length:6},(_,i)=>({rad:i<3,rank:73}))}}).tier'),73);
  assert.equal(run('matchMedal({m:{players:Array.from({length:6},(_,i)=>({rad:i<5,rank:73}))}})'),null);
});

test('matchup stats show level, K/D/A, and hero damage from the selected snapshot',()=>{
  const {run}=environment();
  run(read('src/ui/maps.js'));
  run(read('src/ui/matchDetail.js'));
  run(`const p={k:12,d:4,a:20,level:26,nw:34200,hd:53920,xpm:700,score:7.3,lh:300,dn:12,
    kda:[],levels:[],g:[],x:[],hdt:[]};
    const q={...p,level:24}; const row={m:{src:"replay",dur:2400,players:[p,q]}};
    p.kda[10]=[0,1,2];p.levels[10]=7;p.g[10]=3600;p.hdt[10]=4200;p.x[10]=5000;
    S.T=ALL;`);
  const h=()=>run('duelStats(row,p,false)');
  assert.match(h(),/>26<.*<small>等级<\/small>/);
  assert.match(h(),/>12\/4\/20<.*<small>K\/D\/A<\/small>/);
  assert.match(h(),/>53,920<.*<small>伤害量<\/small>/);
  assert.doesNotMatch(h(),/正\/反补|经验|杀\/死\/助/);
  assert.match(run('duelLevelGap(row.m,p,q,ALL)'),/\+2/);
  run('S.T=10');
  assert.match(h(),/>7<.*<small>等级<\/small>/);
  assert.match(h(),/>0\/1\/2<.*<small>K\/D\/A<\/small>/);
  assert.match(h(),/>4,200<.*<small>伤害量<\/small>/);
  run('p.hdt=[];p.kda=[];p.levels=[]');
  assert.match(h(),/≈8/);
  assert.match(h(),/>—<.*<small>伤害量<\/small>/);
  assert.doesNotMatch(h(),/53,920|12\/4\/20/);
  run('row.m.dur=500');
  assert.match(h(),/>—<.*<small>等级<\/small>/);
});
test('UI sources and localization no longer use prime characters for minutes',()=>{
  const files=fs.readdirSync(path.join(__dirname,'..','src','ui')).filter(f=>/\.(js|json)$/.test(f));
  for(const file of files) assert.doesNotMatch(read('src/ui/'+file),/[\u2032\u2033\u2018]/,file);
});

test('liability threshold and lead apply to all windows',()=>{
  const {run}=environment();
  assert.equal(run('selectResponsibility([{responsibility:60},{responsibility:52}]).pressure.responsibility'),60);
  assert.equal(run('selectResponsibility([{responsibility:60},{responsibility:53}]).pressure'),undefined);
  assert.equal(run('selectResponsibility([{responsibility:59}]).pressure'),undefined);
});
test('severe multi-phase deficits allow a smaller team gap with relief',()=>{
  const {run}=environment();
  for(const [gap,duel,count,value] of [[8,20,2,0],[6.75,47,3,2.5],[6,30,2,4],[6,29,3,null],
    [4,40,3,8],[4,40,2,null],[5,39,3,null],[3.99,50,3,null],[8,20,1,null]]){
    assert.equal(run('comparisonRelief('+[gap,duel,count]+')'),value);
  }
});
test('phase floor uses elapsed time and cannot award full liability alone',()=>{
  const {run}=environment();
  run('const badPhase={length:10,i:1,liability:91,rating:9},late={length:15,i:2,rating:38},tail={length:4,i:3,rating:73}');
  assert.equal(run('phaseFloor([badPhase,late,tail])'),58);
  assert.equal(run('phaseFloor([badPhase,{...late,rating:75}])'),36);
  assert.equal(run('phaseFloor([{...badPhase,length:7},late])'),0);
  assert.equal(run('phaseFloor([{...badPhase,liability:74},late])'),0);
  assert.equal(run('phaseFloor([badPhase])'),0);
});
test('swing attribution takes only the strongest supported action',()=>{
  const {run}=environment();
  run(`const players=Array.from({length:10},(_,slot)=>({slot,rad:slot<5,heroKey:'h'+slot,kl:[],pos:5}));
    const match={players},p=players[0],w={moves:[],assistEvidence:[]};
    const f={start:90,end:110,players:players.map(({slot})=>({slot,damage:100,deaths:slot===5?1:0}))};
    const rescue=[{type:1,t:99,recovery:true}];`);
  assert.equal(run('fightCredit(match,p,w,f,[])'),1);
  assert.equal(run('fightCredit(match,p,w,f,rescue)'),1.05);
  assert.equal(run('w.moves.push({kind:"opening",time:98,slot:5});players[1].kl=[[100,"npc_dota_hero_h5"]];fightCredit(match,p,w,f,rescue)'),1.1);
  assert.equal(run('f.players[0].deaths=1;fightCredit(match,p,w,f,[])'),1);
  assert.equal(run('Object.assign(f.players[0],{damage:1,abilities:[],healing:0});p.supportEvents=[];w.assistEvidence=[{time:100}];fightCredit(match,p,w,f,[])'),.9);
  assert.equal(run('w.assistEvidence=[];p.kl=[[109,"npc_dota_hero_h6"]];players[1].kl.push([102,"x"],[103,"y"]);fightCredit(match,p,w,f,[])'),.85);
});

test('a temporary recovery retains a quarter, with shorter observation at game end',()=>{
  const {run}=environment();
  run('const recoveryMatch={dur:1440,ga:[...Array(21).fill(-20000),-10000,-10000,-10000,-20000]}');
  assert.equal(run('tempoStakes(recoveryMatch,true,1210,24).swing'),.25);
  assert.equal(run('tempoStakes({...recoveryMatch,dur:1380},true,1210,23).swing'),1);
  assert.equal(run('tempoStakes(recoveryMatch,true,1210,21).swing'),null);
});

test('review can supplement a delayed feed without importing other accounts or duplicates',()=>{
  const {run}=environment();
  run(`const delayed={src:"replay",parsed:true,id:9171784777,start:1798340296,dur:2320,
    rw:true,winnerKnown:true,mode:22,players:[{acc:140621564,rad:true,slot:2,hero:47}]};
    const local=(account=140621564,mode="all",latest=9170110192)=>localReviewRow(delayed,account,mode,latest)`);
  assert.equal(run('local().win'),true);
  assert.equal(run('local().hero'),47);
  assert.equal(run('local(12)'),null);
  assert.equal(run('local(undefined,"ranked")'),null);
  assert.equal(run('local(undefined,"turbo")'),null);
  assert.equal(run('local(undefined,"all",9171784777)'),null);
  assert.equal(run('local(undefined,"all",9171784778)'),null);
});

test('support tempo shares weights, caps participation and preserves all roles death discount',()=>{
  const {run}=environment();
  run(`function sample94(d=0,missing=-1,a=6){
    const entries=Array.from({length:10},(_,i)=>({player:{pos:i%5+1,rad:i<5},
      window:{gpm:400,xpm:500,k:2,a:i===missing?null:a,d,cross:1,effectiveDamage:100,swingUnits:1}}));
    scoreTempoEntries(entries,1);
    return entries.map(e=>e.window);
  }`);
  assert.deepEqual([...run('sample94()[3].tempoWeights')],[14,24,14,19,24,5]);
  assert.equal(run('sample94()[3].score'),run('sample94()[4].score'));
  assert.equal(run('sample94(0,-1,3)[4].tempoPoints[5]'),0);
  assert.equal(run('sample94(0,-1,4)[4].tempoPoints[5]'),.8);
  assert.equal(run('sample94()[4].tempoPoints[5]'),3.3);
  assert.equal(run('sample94(0,-1,8)[3].tempoPoints[5]'),5);
  assert.ok(run('sample94(1).every((w,i)=>w.score<sample94()[i].score)'));
  assert.equal(run('sample94(0,2)[3].score'),run('sample94()[3].score'));
  assert.equal(run('sample94(0,4)[4].tempoWeights[5]'),0);
  assert.equal(run('sample94(0,4)[4].a'),null);
});
test('fallback fight evidence requires an enemy death and never stacks with known assists or own kills',()=>{
  const {run}=environment();
  run(`const team94=Array.from({length:10},(_,i)=>({slot:i<5?i:i+123,damage:200,deaths:i===5?1:0}));
    const f94={start:80,end:100,players:team94}, p94={slot:0,rad:true,k:1,kl:[[90,"x"]]};
    const check94=w=>tempoFightEvidence({},p94,w,[f94,f94],[])`);
  assert.equal(run('check94({k:1,a:null})'),0);
  assert.equal(run('p94.kl=[];check94({k:0,a:0})'),0);
  assert.equal(run('check94({k:0,a:null})'),1);
  assert.equal(run('team94[5].deaths=0;check94({k:0,a:null})'),0);
});

test('support death relief is continuous, monotone and shifts the core curve by one death per ten',()=>{
  const {run}=environment();
  for(const initiative of [false,true]){
    const keep=(d,support)=>run('tempoRetention('+[d,support,initiative]+')');
    assert.equal(keep(0,true),1);
    assert.equal(keep(1,true),initiative?.8:.7);
    for(const d of [0,.5,1,1.5,2,2.5,3,4,5,6,7]){
      assert.equal(keep(d,false),1/(1+d*(initiative?.65:1)));
      if(d>=2) assert.equal(keep(d,true),keep(d-1,false));
      if(d>0 && d<2) assert.ok(keep(d,true)>keep(d,false));
    }
    for(const d of [1,2]){
      assert.ok(keep(d-.001,true)>keep(d,true) && keep(d,true)>keep(d+.001,true));
      assert.ok(keep(d-.001,true)-keep(d+.001,true)<.001);
    }
  }
  assert.equal(run('initiativeRatio(2,2,1,true)'),.8);
  assert.equal(run('initiativeRatio(2,2,2,true)'),run('initiativeRatio(2,2,1,false)'));
});
test('participation grows gently above half and caps at five',()=>{
  const {run}=environment();
  for(const [rate,points] of [[.4,0],[.5,0],[.6,.78125],[.7,1.875],[.75,2.5390625],[.8,3.28125],[.9,5],[.95,5],[1,5]])
    assert.ok(Math.abs(run('5*participationCurve('+rate+')')-points)<1e-8);
});

test('resource efficiency requires simultaneous high investment, low KP and low output on supports',()=>{
  const {run}=environment();
  run(`const p={slot:0,pos:4,rad:true,nw:20000,hd:6000,td:50,heal:0,lh:80,positionConfidence:'high'};
    const match={players:[p,...Array.from({length:4},()=>({rad:true,nw:20000,hd:30000}))],
      events:{support:[{slot:0,stuns:10}]},dur:2100};
    const raw={teamKills:30,killParticipation:.3,damage:15};
    const check=(features={},adjustments={})=>resourceEfficiency(match,p,{...raw,...features},adjustments)?.points;`);
  for(const pos of [4,5]){
    assert.equal(run('p.pos='+pos+';check()'),-16);
    for(const f of ['killParticipation:.75','damage:60','supportCare:80','playUnits:3','statusUnits:3','supportPath:75'])
      assert.equal(run('check({'+f+'})'),0);
    assert.equal(run('check({},{lowReturn:-3,sharedFarm:-2})'),-11);
    assert.equal(run('p.nw=10000; check()'),0);
    assert.equal(run('p.nw=20000; p.lh=260; check()'),-4);
    assert.equal(run('p.lh=80; p.td=4000;check()'),0);
    assert.equal(run('p.td=50;match.events.support[0].stuns=95;check()'),0);
    assert.equal(run('match.events.support[0].stuns=null;check()'),0);
    run('match.events.support[0].stuns=10');
  }
  assert.equal(run('check({killParticipation:null})'),undefined);
  assert.equal(run('check({teamKills:4})'),undefined);
  assert.equal(run('match.players[2].nw=null; check()'),undefined);
});

test('resource efficiency requires fight evidence for core upside and offsets existing awards',()=>{
  const {run}=environment();
  run(`const p={slot:0,pos:1,rad:true,nw:28000,hd:60000,td:2600};
    const m={dur:2400,players:[p,...Array.from({length:4},()=>({rad:true,nw:18000,hd:18000}))]};
    const f={teamKills:39,killParticipation:.9,damage:80,fightOutput:80};
    const points=prior=>resourceEfficiency(m,p,f,prior)?.points;`);
  assert.equal(run('points({})'),12);
  assert.equal(run('points({fightback:2,conversion:3})'),7);
  assert.equal(run('f.fightOutput=null;points({})'),0);
  assert.equal(run('p.positionConfidence="low";points({})'),undefined);
});
