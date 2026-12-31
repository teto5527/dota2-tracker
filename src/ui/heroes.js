function heroesHtml(F){
  const T=S.T;
  const data=[...groupBy(F,r=>r.hero)].map(([id,rs])=>({...heroAggregate(rs,T),id,last:Math.max(...rs.map(r=>r.start))}));
  const number=(k,l)=>({k,l,num:1,f:d=>fmt(d[k]),v:d=>d[k]});
  const kda={k:"kda",l:"K/D/A",num:1,f:d=>`${fmt1(d.k)} / ${fmt1(d.d)} / ${fmt1(d.a)}`,v:d=>d.kda};
  const ratio={k:"r",l:"KDA Rate",num:1,f:d=>Number.isFinite(d.kda)?d.kda.toFixed(2):"—",v:d=>d.kda};
  const gap={k:"og",l:"对位经济差",num:1,f:d=>dv(d.oppG)+mini(d.oppG,1500),v:d=>d.oppG};
  const good={k:"lg",l:T===10?"对线占优":"对位占优",num:1,f:d=>pct100(d.good),v:d=>d.good};
  const economy=[number("gold","经济"),number("xp","经验")];
  const win={k:"w",l:"胜率",num:1,f:d=>d.resultN?`${wr(d.w,d.resultN)} <span class="mist">${d.w}-${d.resultN-d.w}</span>`:"—",v:d=>d.resultN?d.w/d.resultN:null};
  const cols=[
    {k:"h",l:"英雄",f:d=>hcell(d.id),v:d=>hname(d.id)},
    {k:"n",l:"场次",num:1,f:d=>d.n,v:d=>d.n},
    ...(T===10?[{k:"lh",l:"正/反补",num:1,f:d=>`${fmt(d.lh)} / ${fmt(d.dn)}`,v:d=>d.lh},...economy,gap,good]
      :T===20?[kda,ratio,...economy,gap]
      :[win,kda,ratio,number("gpm","GPM"),number("xpm","XPM"),gap,good]),
    {k:"sc",l:T===10?"10 分钟评分":T===20?"10–20 分钟评分":"评分",num:1,f:d=>scB(d.score),v:d=>d.score},
    {k:"last",l:"最近一场",num:1,f:d=>`<span class="mist">${ago(d.last)}</span>`,v:d=>d.last}
  ];
  if(!cols.some(c=>c.k===S.sort.heroes?.k)) data.sort((a,b)=>b.n-a.n);
  const hr=onceRows("heroes",data);
  return `<section class="pane"><header class="ph"><h3>英雄</h3><span class="aside">${data.length} 个英雄</span></header>${table("heroes",cols,hr.rows,d=>` class="click" data-hero="${d.id}"`)}${hr.btn}</section>`;
}
