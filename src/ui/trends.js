// Only observed per-match changes are plotted. Unknown is never zero.
function rankedMmrRows(rows,records){
  return [...rows].filter(r=>(r.lobby??r.m?.lobby)===7).sort((a,b)=>b.start-a.start || b.id-a.id)
    .filter((r,i,all)=>all.findIndex(q=>q.id===r.id)===i).slice(0,25).reverse()
    .map(r=>{const v=records?.[r.id];return {...r,change:Number.isInteger(v?.change)?v.change:null};});
}
function parseMmrRecords(text,rows){
  const out={},allowed=new Set(rows.filter(r=>(r.lobby??r.m?.lobby)===7).map(r=>String(r.id)));
  const lines=String(text).trim().split(/\r?\n/).filter(x=>x.trim());
  for(const line of lines){
    if(/^match_id\s*,\s*mmr_change$/i.test(line.trim())) continue;
    const m=/^(\d+)\s*[,\t ]\s*([+-]?\d+)\s*$/.exec(line.trim());
    if(!m || !allowed.has(m[1]) || !Number.isSafeInteger(+m[2]) || Math.abs(+m[2])>1000 || Object.hasOwn(out,m[1])) return null;
    out[m[1]]={change:+m[2]};
  }
  return Object.keys(out).length?out:null;
}
function mmrRecords(){return load(K.mmr,{})?.[String(S.acc)]??{};}
// The companion never gives the browser Steam credentials. Its read-only
// pairing capability is separate from account-scoped history and backups.
const MMR_PAIR="d2t_mmr_pair_v1", MMR_HISTORY="d2t_mmr_gc_v1";
const MMR_LOCAL="http://127.0.0.1:8765";
let mmrSyncBusy=false, mmrSyncMessage="",mmrConnectFlow=null;
function openMmrConnect(){
  const account=Number(S.acc);
  if(!Number.isInteger(account)||account<=0)return;
  const state=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
  const url=MMR_LOCAL+"/connect?"+new URLSearchParams({account:String(account),origin:location.origin,state});
  const popup=window.open(url,"d2t-steam-connect","popup,width=480,height=740");
  if(!popup){mmrSyncMessage="请允许打开 Steam 连接窗口";render();return;}
  mmrConnectFlow={popup,state,account};
  mmrSyncMessage="请在 Steam 连接窗口完成扫码";render();
}
function acceptMmrConnection(event){
  const flow=mmrConnectFlow,d=event.data;
  if(!flow||event.origin!==MMR_LOCAL||event.source!==flow.popup||d?.type!=="d2t-mmr-connected"||
    d.state!==flow.state||d.account!==flow.account||Number(S.acc)!==flow.account||! /^[a-f0-9]{48}$/.test(d.token||""))return false;
  mmrConnectFlow=null;
  if(!save(MMR_PAIR,d.token)){mmrSyncMessage="配对保存失败";render();return false;}
  mmrSyncMessage="等待本地同步";render();syncMmrCompanion();return true;
}
async function disconnectMmrCompanion(){
  const token=load(MMR_PAIR,""),account=S.acc;
  mmrConnectFlow=null;save(MMR_PAIR,"");mmrSyncMessage="尚未配对";render();
  if(!token||!account)return;
  try{
    const r=await fetch(MMR_LOCAL+"/mmr/v1/disconnect?account="+encodeURIComponent(account),
      {method:"POST",headers:{Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error("unavailable");
  }catch{if(!load(MMR_PAIR,"")){mmrSyncMessage="网页已断开；如需退出 Steam，请关闭本地 Companion";render();}}
}
function verifiedGcSnapshot(data,account){
  if(data?.version!==1 || data.source!=="steam-gc" || String(data.account)!==String(account) ||
    !["waiting","syncing","ready","error"].includes(data.status) || !Array.isArray(data.matches) ||
    data.matches.length>50 || !(data.updatedAt===null || Number.isSafeInteger(data.updatedAt)&&data.updatedAt>0)) return null;
  if(data.updatedAt===null && data.matches.length) return null;
  const seen=new Set(),matches=[];
  for(const m of data.matches){
    if(!Number.isSafeInteger(m.id)||m.id<=0||seen.has(m.id)||m.lobby!==7||!Number.isSafeInteger(m.start)||m.start<=0) return null;
    seen.add(m.id);
    if(m.change!==null && (!Number.isInteger(m.change)||Math.abs(m.change)>1000||!Number.isInteger(m.before)||m.before<=0||m.before>100000||m.before+m.change<=0)) return null;
    matches.push({id:m.id,start:m.start,lobby:7,change:m.change,before:m.change===null?null:m.before});
  }
  return {updatedAt:data.updatedAt,matches};
}
function gcMmrHistory(){return load(MMR_HISTORY,{})?.[String(S.acc)]??null;}
function mergeGcHistory(old,next){
  const byId=new Map((old?.matches??[]).map(m=>[m.id,m]));
  for(const m of next.matches){
    const prior=byId.get(m.id);
    byId.set(m.id,m.change===null && prior?.change!=null?{...m,change:prior.change,before:prior.before}:m);
  }
  return {updatedAt:next.updatedAt,matches:[...byId.values()].sort((a,b)=>b.start-a.start||b.id-a.id).slice(0,50)};
}
function actualRankedHistory(rows,manual,gc){
  const byId=new Map(rows.map(r=>[r.id,r])), records={...manual};
  for(const m of gc?.matches??[]){
    byId.set(m.id,{...byId.get(m.id),id:m.id,start:m.start,lobby:7});
    if(m.change!==null)records[m.id]={change:m.change,before:m.before};
  }
  return rankedMmrRows([...byId.values()],records);
}
async function syncMmrCompanion(){
  const token=load(MMR_PAIR,""),account=S.acc;
  if(!account || !/^[0-9a-f]{48}$/.test(token)||mmrSyncBusy)return;
  mmrSyncBusy=true;
  try{
    const response=await fetch(MMR_LOCAL+"/mmr/v1?account="+encodeURIComponent(account),
      {headers:{Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw Error("unavailable");
    const data=await response.json(),snapshot=verifiedGcSnapshot(data,account);
    if(!snapshot || String(S.acc)!==String(account) || token!==load(MMR_PAIR,""))return;
    const old=gcMmrHistory(), message=data.status==="ready"?"Steam MMR 已同步":data.status==="waiting"?"等待关闭 Dota 2":"Steam MMR 暂未更新";
    let changed=false;
    if(snapshot.updatedAt!==null && (!old || old.updatedAt<snapshot.updatedAt)){
      changed=save(MMR_HISTORY,{...(load(MMR_HISTORY,{})??{}),[account]:mergeGcHistory(old,snapshot)});
      if(!changed)throw Error("save failed");
    }
    if(mmrSyncMessage!==message||changed){mmrSyncMessage=message;if(S.tab==="overview")render();}
  }catch{
    if(String(S.acc)===String(account) && mmrSyncMessage!=="本地 MMR Companion 未连接"){
      mmrSyncMessage="本地 MMR Companion 未连接";if(S.tab==="overview")render();
    }
  }finally{mmrSyncBusy=false;}
}
function storeMmrRecords(text){
  const parsed=parseMmrRecords(text,S.rows);
  if(!parsed || !S.acc) return false;
  const all=load(K.mmr,{})??{},key=String(S.acc);
  return save(K.mmr,{...all,[key]:{...mmrRecords(),...parsed}});
}
function trendPane(F){
  // A player's real ranked trajectory is independent of hero/role filters.
  const list=actualRankedHistory(S.rows?.length?S.rows:F,mmrRecords(),gcMmrHistory()), known=list.filter(r=>r.change!=null);
  const sum=known.reduce((n,r)=>n+r.change,0);
  const paired=/^[0-9a-f]{48}$/.test(load(MMR_PAIR,"")), snapshot=gcMmrHistory();
  const pairing='<div class="mmr-connect"><div class="mmr-connect-head"><b>Steam MMR 自动同步</b><button type="button" class="btn sm" data-mmr-pair>'+(paired?"重新连接 Steam":"连接 Steam")+'</button>'+
    (paired?'<button type="button" class="lnk" data-mmr-unpair>断开连接</button>':'')+'</div>'+
    '<p class="mist" role="status">'+esc(mmrSyncMessage||(paired?"等待本地同步":"尚未配对"))+
    (snapshot?.updatedAt?' · '+esc(new Date(snapshot.updatedAt).toLocaleString()):'')+'</p>'+
    '<a class="lnk" href="https://github.com/teto5527/dota2-tracker/tree/feature/effective-support-rating/tools/mmr-sync" target="_blank" rel="noopener">首次使用：安装或启动本地 MMR Companion</a></div>';
  const importer='<details class="mmr-import"><summary>录入实际 MMR</summary><p class="mist">从 Dota 2 客户端战绩读取 Rank Change。每行填写比赛 ID 和实际加减分，用逗号分隔。再次录入同一比赛可更正记录。</p>'+
    '<textarea id="mmr-input" rows="4" aria-label="比赛 ID 和实际 MMR 变化" placeholder="match_id,mmr_change"></textarea><button type="button" class="lnk" data-mmr-save>保存 MMR 记录</button><p id="mmr-feedback" role="status"></p></details>';
  return '<section class="pane stackp"><header class="ph"><h3>走势 · MMR</h3><span class="aside">最近 25 场天梯</span></header>'+
    (list.length?'<div class="tchips"><div class="tchip"><span class="l">已记录 MMR 净变化</span><b class="'+(known.length?cls(sum):'mist')+'">'+(known.length?sign(sum):'—')+'</b><small>实际记录 '+known.length+'/'+list.length+' 场</small></div></div>'+
      mmrSvg(list)+(known.length===list.length && list.length>1?mmrCumulativeSvg(list):"")+(known.length<list.length?'<p class="mist">缺失比赛不计入净变化，不按胜负估算分数。</p>':''):'<p class="mist">暂无天梯比赛记录</p>')+pairing+importer+'</section>';
}
function mmrSvg(list){
  if(!list.length) return '';
  const W=wideW(), H=180, pl=42, pr=12, pt=12, pb=25, bw=(W-pl-pr)/list.length;
  const max=Math.max(10,...list.filter(r=>r.change!=null).map(r=>Math.abs(r.change)));
  const y=v=>pt+(max-v)/(2*max)*(H-pt-pb);
  let s='<svg viewBox="0 0 '+W+' '+H+'" width="100%" class="chart" role="img" aria-label="逐场实际 MMR 变化">';
  for(const v of [max,0,-max]) s+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="'+(v?'#1f3442':'#405a6a')+'"/><text x="'+(pl-5)+'" y="'+(y(v)+4)+'" text-anchor="end">'+sign(v)+'</text>';
  list.forEach((r,i)=>{
    const x=pl+(i+.5)*bw,v=r.change, title=String(r.id)+' · '+(v==null?'缺失':sign(v)+' MMR');
    if(v==null) s+='<circle cx="'+x+'" cy="'+y(0)+'" r="3" fill="none" stroke="#71838e"><title>'+esc(title)+'</title></circle>';
    else s+='<rect x="'+(x-bw*.31)+'" y="'+Math.min(y(v),y(0))+'" width="'+Math.max(1,bw*.62)+'" height="'+Math.max(2,Math.abs(y(v)-y(0)))+'" rx="2" fill="'+(v>=0?'#57c99f':'#e5654e')+'"><title>'+esc(title)+'</title></rect>';
  });
  return s+'<text x="'+pl+'" y="'+(H-5)+'">较早</text><text x="'+(W-pr)+'" y="'+(H-5)+'" text-anchor="end">最新</text></svg><div class="legend"><span><i style="background:#57c99f"></i>加分</span><span><i style="background:#e5654e"></i>减分</span><span>○ 缺失</span></div>';
}
function mmrCumulativeSvg(list){
  if(list.length<2 || list.some(r=>!Number.isInteger(r.change))) return "";
  let total=0;const values=[0,...list.map(r=>total+=r.change)];
  const W=wideW(),H=128,left=42,right=12,top=10,bottom=20;
  const low=Math.min(-10,...values),high=Math.max(10,...values),x=i=>left+i*(W-left-right)/list.length;
  const y=v=>top+(high-v)/(high-low)*(H-top-bottom);
  return '<p class="mist">累计 MMR 变化（从样本起点计）</p><svg viewBox="0 0 '+W+' '+H+'" width="100%" class="chart" role="img" aria-label="累计 MMR 变化">'+
    [low,0,high].map(v=>'<line x1="'+left+'" x2="'+(W-right)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#405a6a"/><text x="'+(left-5)+'" y="'+(y(v)+4)+'" text-anchor="end">'+sign(v)+'</text>').join("")+
    '<polyline fill="none" stroke="#62a8dc" stroke-width="2.2" points="'+values.map((v,i)=>x(i)+","+y(v)).join(" ")+'"/></svg>';
}
function rollSvg(list, N){
  const W = wideW(), H = narrow() ? 210 : 160, pl = 42, pr = 10, pt = 10, pb = 22, n = list.length;
  const i0 = N - 1, span = Math.max(1, n - 1 - i0);
  const x = i => pl + (i - i0) / span * (W - pl - pr);
  const series = [{n:"胜率", c:"#dcaa4a", f:rs => rate(rs.filter(knownResult), r => r.win)}, {n:MU() + "占优率", c:"#62a8dc", f:rs => { const l = laneRs(rs); return l.length >= Math.min(3, N) ? rate(l, r => GOODV(r.an.v)) : null; }}];
  for(const se of series){
    const pts = [];
    for(let i = N - 1; i < n; i++){ const v = se.f(list.slice(i - N + 1, i + 1)); if(v != null) pts.push([i, v]); }
    se.points = pts;
  }
  const values = series.flatMap(se => se.points.map(([, v]) => v * 100));
  // Keep 50% visible and allow at least a 20-point range for nearly flat series.
  const low = Math.max(0, Math.floor((Math.min(50, ...values) - 2) / 10) * 10);
  const high = Math.min(100, Math.ceil((Math.max(50, ...values) + 2) / 10) * 10);
  const y = v => pt + (high - v * 100) / (high - low) * (H - pt - pb);
  const ticks = [];
  for(let p = low; p <= high; p += 10){
    if(high - low <= 60 || p === low || p === high || p % 20 === 10) ticks.push(p / 100);
  }
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="滚动胜率和${MU()}占优率">`;
  ticks.forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${v === .5 ? "#405a6a" : "#1f3442"}"${v === .5 ? ' stroke-dasharray="4 4"' : ""}/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`);
  const md = t => { const d = new Date(t * 1000); return (d.getMonth() + 1) + "/" + d.getDate(); };
  s += `<text x="${pl}" y="${H - 5}">${md(list[i0].start)}</text><text x="${W - pr}" y="${H - 5}" text-anchor="end">${md(list[n - 1].start)}</text>`;
  series.forEach(se => {
    const pts = se.points;
    if(!pts.length) return;
    s += `<polyline fill="none" stroke="${se.c}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(([i, v]) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ")}"/>`;
    const [li, lv] = pts[pts.length - 1];
    s += `<circle cx="${x(li).toFixed(1)}" cy="${y(lv).toFixed(1)}" r="3.4" fill="${se.c}" stroke="#14232d" stroke-width="1.5"><title>${se.n}：最近 ${N} 场 ${Math.round(lv * 100)}%</title></circle>`;
  });
  return s + `</svg><div class="legend">${series.map(se => `<span><i style="background:${se.c}"></i>${se.n}</span>`).join("")}</div>`;
}
function trendSvg(list){
  const pts = list.filter(r => r.an && r.an.v);
  if(!pts.length) return `<p class="mist">还没有可用的${MU()}数据</p>`;
  const W = wideW(), H = 170, pl = 50, pr = 6, pt = 10, pb = 10;
  const mx = Math.max(500, ...pts.map(r => Math.abs(r.an.u.diff)));
  const bw = (W - pl - pr) / pts.length, y = v => pt + (1 - (v + mx) / (2 * mx)) * (H - pt - pb);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="chart" role="img" aria-label="${MU()}经济差走势">`;
  [-mx, 0, mx].forEach(v => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? "#1f3442" : "#405a6a"}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${kf(v)}</text>`);
  pts.forEach((r, i) => {
    const v = r.an.u.diff, top = Math.min(y(v), y(0)), hh = Math.max(2, Math.abs(y(v) - y(0)));
    s += `<rect x="${(pl + i * bw + bw * .18).toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1.5, bw * .64).toFixed(1)}" height="${hh.toFixed(1)}" rx="2" fill="${VCOL[r.an.v]}"><title>${esc(hname(r.hero))}：${sign(v)}，${V[r.an.v][0]}，${r.win ? "赢" : "输"}了比赛</title></rect>`;
    s += `<circle cx="${(pl + i * bw + bw / 2).toFixed(1)}" cy="${(v >= 0 ? top - 6 : top + hh + 6).toFixed(1)}" r="2.2" fill="${r.win ? "#57c99f" : "#e5654e"}" opacity=".8"/>`;
  });
  return s + `</svg>${vKey()}<div class="legend"><span><i class="dot w"></i>胜</span><span><i class="dot l"></i>负</span></div>`;
}

/* ---------- 表格（可排序） ---------- */
