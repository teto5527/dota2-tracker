const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// Deliberately exclude the browser, app state, cache, UI and helper scripts.
function isolated(){
  const ctx = vm.createContext({});
  const run = code => vm.runInContext(code,ctx);
  for(const dir of ['domain','adapters']){
    const root=path.join(__dirname,'..','src',dir);
    for(const file of fs.readdirSync(root).filter(f=>f.endsWith('.js'))){
      const source=fs.readFileSync(path.join(root,file),'utf8');
      assert.doesNotMatch(source,/\b(S|cache|EXTRA|document|window|localStorage|indexedDB)\b/);
      run(source);
    }
  }
  for(const file of ['features','impact','roles','tempo','ratings'])
    run(fs.readFileSync(path.join(__dirname,'..','src','analytics',file+'.js'),'utf8'));
  return {ctx,run};
}
function team(){
  return [1,2,3,3,1].map((lr,i)=>({
    slot:i,hero:i+1,lr,lane:lr,g:Array(11).fill([4200,4600,2900,3500,1800][i]),
    lht:Array(11).fill([62,68,43,9,4][i]),x:Array(11).fill(3000)
  }));
}
test('farmed support does not displace the offlaner',()=>{
  const {run,ctx}=isolated();
  ctx.players=team();
  run('assignPositions(players)');
  assert.deepEqual(ctx.players.map(p=>p.pos),[1,2,3,4,5]);
});
test('unique source roles take priority, duplicate roles resolve deterministically',()=>{
  const {run,ctx}=isolated();
  ctx.players=team();
  ctx.players[0].declaredPosition=5;
  ctx.players[1].declaredPosition=2;
  ctx.players[2].declaredPosition=2;
  run('assignPositions(players)');
  assert.equal(ctx.players[0].pos,5);
  assert.equal(ctx.players[0].positionMethod,'reported');
  const first=ctx.players.map(p=>p.pos);
  assert.equal(new Set(first).size,5);
  run('players.reverse();assignPositions(players);players.reverse()');
  assert.deepEqual(ctx.players.map(p=>p.pos),first);
});
test('ambiguous partial team is flagged and never duplicates positions',()=>{
  const {run,ctx}=isolated();
  ctx.players=[{slot:2},{slot:1}];
  run('assignPositions(players)');
  assert.ok(ctx.players.every(p=>p.positionConfidence==='low'));
  assert.notEqual(ctx.players[0].pos,ctx.players[1].pos);
});
test('same match, separate analysis settings, no mutation or browser bindings',()=>{
  const {run,ctx}=isolated();
  const players=team();
  ctx.raw={parsed:true,dur:2000,players:[...players,...players.map(p=>({...p,slot:p.slot+128,g:Array(11).fill(p.g[0]*.8)}))]};
  run('const match=canonicalMatch(raw,"opendota");const row={slot:0,rad:true,m:match}');
  const before=run('JSON.stringify(match)');
  assert.equal(run('analyseMatch(row,{minute:10,rules:{win:5,stomp:50}}).v'),'win');
  assert.equal(run('analyseMatch(row,{minute:10,rules:{win:15,stomp:50}}).v'),'draw');
  assert.equal(run('JSON.stringify(match)'),before);
  assert.equal(ctx.raw.players[0].pos,undefined);
});
test('three adapters produce compatible players with source-specific timelines',()=>{
  const {ctx,run}=isolated();
  ctx.roster=Array.from({length:10},(_,i)=>i);
  const matches=run(`[
    adaptOpenDota({match_id:42,players:roster.map(i=>({player_slot:i<5?i:i+123,hero_id:i+1,gold_t:[0,100]}))}),
    adaptStratz({id:42,parsedDateTime:1,players:roster.map(i=>({playerSlot:i,isRadiant:i<5,position:"POSITION_"+(i%5+1),hero:{id:i+1},stats:{networthPerMinute:[0,100],experiencePerMinute:[20,30]}}))}),
    adaptReplay({matchId:42,dur:1800,players:roster.map(i=>({pid:i,slot:i%5,team:i<5?2:3,hero:i+1,g:[0,100,null,500],kda:[[0,0,0],[0,0,1]]}))},null,null,{lastModified:1000},()=>"",()=>0)
  ]`);
  for(const m of matches){
    assert.equal(m.schemaVersion,1);
    assert.equal(m.id,42);
    assert.equal(m.players[5].slot,128);
    assert.equal(m.players[5].rad,false);
    assert.deepEqual(Object.keys(m.players[0]).sort(),Object.keys(matches[0].players[0]).sort());
    assert.equal(m.players[0].g[1],100);
  }
  assert.equal(matches[1].players[0].x[2],50);
  assert.ok(matches[1].fixedPos);
  assert.equal(matches[2].players[0].g[2],null);
  assert.equal(matches[2].players[0].x.length,0);
  assert.equal(matches[2].players[0].kda[1][2],1);
});
test('legacy cached derived positions are recalculated, explicit positions survive',()=>{
  const {run,ctx}=isolated();
  ctx.raw={_v:3,players:team().map(p=>({...p,pos:5-p.slot}))};
  assert.equal(run('canonicalMatch(raw,"opendota").players[0].pos'),1);
  assert.equal(run('canonicalMatch({...raw,fixedPos:true},"stratz").players[0].pos'),5);
});

test('same-lane early farm distinguishes a kill-rich support from the core',()=>{
  const {run,ctx}=isolated();
  ctx.players=team();
  ctx.players[2].lht[5]=14;ctx.players[2].lht[7]=25;ctx.players[2].lht[10]=30;
  ctx.players[3].lht[5]=2;ctx.players[3].lht[7]=7;ctx.players[3].lht[10]=35;
  ctx.players[3].g[10]=6500;
  run('assignPositions(players)');
  assert.equal(ctx.players[2].pos,3);assert.equal(ctx.players[3].pos,4);
  ctx.players[3].declaredPosition=3;
  run('assignPositions(players)');
  assert.equal(ctx.players[3].pos,3);
});
test('similar duo farm is disclosed as low confidence rather than certain role assignment',()=>{
  const {run,ctx}=isolated();
  ctx.players=team();
  ctx.players[2].lht=Array(11).fill(18);ctx.players[3].lht=Array(11).fill(16);
  run('assignPositions(players)');
  assert.equal(ctx.players[2].positionConfidence,'low');
  assert.equal(ctx.players[3].positionConfidence,'low');
});
