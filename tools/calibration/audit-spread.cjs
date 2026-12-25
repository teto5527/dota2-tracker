// Usage: node tools/calibration/audit-spread.cjs <repo> <calibration-data> <git-ref|working> <output.json>
// Frozen manifest hashes are checked; classification is an economic proxy.
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto'),cp=require('child_process'),assert=require('assert/strict');
const [root,data,ref,out]=process.argv.slice(2);
const read=p=>ref==='working'?fs.readFileSync(path.join(root,p),'utf8'):cp.execFileSync('git',['-C',root,'show',ref+':'+p],{encoding:'utf8',maxBuffer:10000000});
const heroes=JSON.parse(read('src/consts.json')).h;
const ctx=vm.createContext({heroKey:id=>heroes[id]?.[2]});
for(const d of ['domain','adapters','analytics'])for(const f of fs.readdirSync(path.join(root,'src',d)).sort())if(f.endsWith('.js'))vm.runInContext(read('src/'+d+'/'+f),ctx);
const evalMatch=vm.runInContext(`raw=>{const m=adaptOpenDota(raw,heroKey); const r=rateMatch(m); return r.players.map(x=>{const p=m.players.find(p=>p.slot===x.slot);if(!Number.isFinite(x.overall)||!x.evidence)throw Error('unrated player');const e=x.evidence;return {pos:p.pos,hero:p.hero,won:p.rad===m.rw,score:x.overall/10,base:e.roleScore/10,phase:e.phaseScore==null?null:e.phaseScore/10,blend:e.blendedBase/10,weight:e.phaseWeight,adjust:e.adjustments,features:e.breakdown.map(b=>[b.key,b.value,b.share]),low:p.positionConfidence==='low'}})}`,ctx);
let rows=[];
const manifest=JSON.parse(fs.readFileSync(path.join(data,'frozen-500.json')));
for(const [id,[group,hash]] of Object.entries(manifest)){
 const buf=fs.readFileSync(path.join(data,'opendota',id+'.json'));assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),hash);
 const raw=JSON.parse(buf);assert.equal(String(raw.match_id),id);
 const players=evalMatch(raw);assert.equal(players.length,10);assert(players.every(p=>Number.isFinite(p.score)));for(const won of [true,false])assert.equal(players.filter(p=>p.won===won).map(p=>p.pos).sort().join(''),'12345');
 const sign=raw.radiant_win?1:-1, g=(raw.radiant_gold_adv||[]).map(x=>sign*x), last=g.at(-1);
 const type=g.slice(10).some((x,i)=>x<=-Math.max(3000,150*(i+10)))?'comeback':last>=15000?'stomp':'other';
 rows.push({id,group,type,players});
}
assert.equal(rows.length,500);
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length, median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)], range=a=>Math.max(...a)-Math.min(...a),sd=a=>Math.sqrt(avg(a.map(x=>(x-avg(a))**2)));
const summarize=(matches,won)=>{const teams=matches.map(m=>m.players.filter(p=>p.won===won));const r=teams.map(t=>range(t.map(p=>p.score)));const n=teams.length;return {n,mean:avg(r),median:median(r),sd:avg(teams.map(t=>sd(t.map(p=>p.score)))),under05:r.filter(x=>x<.5-1e-8).length,under1:r.filter(x=>x<1-1e-8).length,target:r.filter(x=>x>=1-1e-8&&x<=2+1e-8).length,above2:r.filter(x=>x>2+1e-8).length,fourWithin05:teams.filter(t=>{const s=t.map(p=>p.score).sort((a,b)=>a-b);return Math.min(s[3]-s[0],s[4]-s[1])<=.5+1e-8}).length,near65:teams.filter(t=>t.filter(p=>p.score>=6.2&&p.score<=6.8).length>=4).length,topGap:avg(teams.map(t=>{const s=t.map(p=>p.score).sort((a,b)=>b-a);return s[0]-s[1]})),ranges:Object.fromEntries(['base','phase','blend','score'].map(k=>[k,avg(teams.map(t=>range(t.map(p=>p[k]??p.base))))])),roles:[1,2,3,4,5].map(pos=>{const ps=teams.flatMap(t=>t.filter(p=>p.pos===pos));return {pos,mean:avg(ps.map(p=>p.score)),top:teams.reduce((s,t)=>{const best=t.filter(p=>p.score===Math.max(...t.map(q=>q.score)));return s+best.filter(p=>p.pos===pos).length/best.length},0)}})}};
const summary={ref,win:summarize(rows,true),loss:summarize(rows,false),types:Object.fromEntries(['comeback','stomp','other'].map(k=>[k,{win:summarize(rows.filter(m=>m.type===k),true),loss:summarize(rows.filter(m=>m.type===k),false)}]))};
fs.writeFileSync(out,JSON.stringify({summary,rows}));console.log(JSON.stringify(summary));
