// Run with node tests/rating-baseline.js. The frozen reference is never rewritten.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function snapshot(){
  const names=JSON.parse(read('src/consts.json')).h;
  const context=vm.createContext({heroKey:id=>names[id][2]});
  const run=s=>vm.runInContext(s,context);
  for(const dir of ['domain','adapters','analytics']){
    for(const file of fs.readdirSync(path.join(__dirname,'../src',dir))){
      if(file.endsWith('.js')) run(read('src/'+dir+'/'+file));
    }
  }
  const matches={};
  for(const id of [9147168490,9147270603,9151153252,9152020331,9153367662,9154403947]){
    context.raw=JSON.parse(read('tests/fixtures/'+id+'.json'));
    matches[id]=run(`(()=>{
      const m=raw.match_id?adaptOpenDota(raw,heroKey):adaptReplay(raw,null,null,{lastModified:0},heroKey,()=>0);
      const full=reviewFrames({m,rad:true})[4];
      return {pressure:full.pressure?.entry.player.hero??null,leader:full.leader?.player.hero??null,
        players:rateMatch(m).players.map(r=>({slot:r.slot,hero:m.players.find(p=>p.slot===r.slot).hero,
          position:r.position,overall:r.overall,responsibility:r.responsibility,tempo:r.tempo,eventTempo:full.ranked.find(e=>e.player.slot===r.slot).window.eventTempo}))};
    })()`);
  }
  return matches;
}
module.exports=snapshot;
if(require.main===module){
  const old=JSON.parse(read('tests/ratings-v1.48.0.json')),current=snapshot();
  for(const [id,m] of Object.entries(current)){
    const base=old[id];
    console.log(id,'pressure',base.pressure,'->',m.pressure,'leader',base.leader,'->',m.leader,
      'changes (hero: delta /100)',m.players.map(p=>{
        const before=base.players.find(q=>q.slot===p.slot);
        return before.overall===p.overall?'':p.hero+':'+(before.overall==null||p.overall==null?
          before.overall+'->'+p.overall:p.overall-before.overall);
      }).filter(Boolean).join(' '));
  }
}
