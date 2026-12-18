function heroesHtml(F){
  const T = S.T;
  const data = [...groupBy(F, r => r.hero)].map(([id, rs]) => Object.assign(agg(rs), {id, last:Math.max(...rs.map(r => r.start))}));
  if(!S.sort.heroes) data.sort((a, b) => b.n - a.n);
  const hr = onceRows("heroes", data);
  return `<section class="pane"><header class="ph"><h3>英雄</h3><span class="aside">${data.length} 个英雄</span></header>${table("heroes", [
    {k:"h", l:"英雄", f:d => hcell(d.id), v:d => hname(d.id)},
    {k:"n", l:"场次", num:1, f:d => d.n, v:d => d.n},
    {k:"w", l:"胜率", num:1, f:d => `${wr(d.w, d.n)} <span class="mist">${d.w}-${d.n - d.w}</span>`, v:d => d.w / d.n},
    {k:"kda", l:"场均击杀 / 死亡 / 助攻", num:1, f:d => `${fmt1(d.k)} / ${fmt1(d.d)} / ${fmt1(d.a)}`, v:d => d.kda},
    {k:"r", l:"KDA", num:1, f:d => d.kda.toFixed(2), v:d => d.kda},
    {k:"gpm", l:"GPM", num:1, f:d => fmt(d.gpm), v:d => d.gpm},
    {k:"lh", l:`${tl(T)}正补`, num:1, f:d => fmt(d.lhT), v:d => d.lhT},
    {k:"og", l:`${tl(T)}对位经济差`, num:1, f:d => dv(d.oppG) + mini(d.oppG, 1500), v:d => d.oppG},
    {k:"lg", l:MU() + "占优", num:1, f:d => pct100(d.laneGood), v:d => d.laneGood},
    {k:"sc", l:"评分", num:1, f:d => scB(d.score), v:d => d.score},
    {k:"last", l:"最近一场", num:1, f:d => `<span class="mist">${ago(d.last)}</span>`, v:d => d.last}], hr.rows, d => ` class="click" data-hero="${d.id}"`)}${hr.btn}</section>`;
}
/* 位置 */
/* 对线 */
