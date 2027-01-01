// node tools/calibration/efficiency.cjs <baseline checkout> <calibration directory>
// Run both implementations against the same files. Do not export raw matches.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),crypto=require('node:crypto');
const [baseline,data]=process.argv.slice(2);
function scorer(root){
  const src=path.resolve(root,'src'),heroes=require(path.join(src,'consts.json')).h;
  const c=vm.createContext({heroKey:id=>heroes[id]?.[2]});
  for(const dir of ['domain','adapters','analytics']){
    const folder=path.join(src,dir);
    for(const name of fs.readdirSync(folder).sort()){
      if(name.endsWith('.js')) vm.runInContext(fs.readFileSync(path.join(folder,name),'utf8'),c);
    }
  }
  return vm.runInContext(`raw=>{
    const m=adaptOpenDota(raw,heroKey),fs=reviewFrames({m,rad:true}),f=fs[4];
    const pick=g=>[g.leader?.player.slot,g.pressure?.entry.player.slot,g.pressure?.provisional];
    const phase=g=>[...pick(g),g.ranked?.map(x=>[x.player.slot,x.window.score,x.role?.performance,x.role?.responsibility])];
    return {pick:pick(f),phases:JSON.stringify(fs.slice(0,4).map(phase)),rows:f.ranked.map(x=>{
      const {player:p,role:r,window:w}=x;
      return {slot:p.slot,pos:p.pos,hero:p.hero,score:r.performance,tempo:w.score,liability:r.responsibility,mvp:p.mvp};
    })};
  }`,c);
}
const before=scorer(baseline),after=scorer(path.resolve(__dirname,'../..'));
const manifest=JSON.parse(fs.readFileSync(path.join(data,'frozen-500.json')));
const folder=path.join(data,'opendota');
const extra=fs.readdirSync(folder).filter(n=>/^\d+\.json$/.test(n)).map(n=>n.split('.')[0]).filter(id=>!manifest[id]);
for(const [group,ids] of [['frozen',Object.keys(manifest)],['additional',extra]]){
  const summary={group,matches:ids.length,up:0,down:0,large:0,mvp:0,liabilityChanges:0,picks:[],positions:{}};
  for(const id of ids){
    const bytes=fs.readFileSync(path.join(folder,id+'.json'));
    if(manifest[id]) assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),manifest[id][1],id);
    const raw=JSON.parse(bytes);
    assert.equal(String(raw.match_id),id);
    const a=before(raw),b=after(JSON.parse(bytes));
    assert.equal(a.rows.length,10,id);assert.equal(b.rows.length,10,id);
    assert.equal(a.phases,b.phases,id);assert.equal(a.pick[0],b.pick[0],id);
    if(String(a.pick)!==String(b.pick)) summary.picks.push([id,a.pick[1],b.pick[1]]);
    let mvp=false;
    for(const p of a.rows){
      const q=b.rows.find(r=>r.slot===p.slot);
      for(const k of ['pos','hero','tempo']) assert.equal(q[k],p[k],id);
      assert.ok(Number.isFinite(q.score)&&q.score>=0&&q.score<=100,id);
      const delta=q.score-p.score;
      if(!delta) assert.equal(p.liability,q.liability,id);
      const pos=summary.positions[p.pos]??={up:0,down:0};
      if(delta>0){summary.up++;pos.up++;}
      if(delta<0){summary.down++;pos.down++;}
      summary.large+=Math.abs(delta)>=10;
      summary.liabilityChanges+=p.liability!==q.liability;
      mvp||=p.mvp!==q.mvp;
    }
    summary.mvp+=mvp;
  }
  console.log(JSON.stringify(summary));
}
