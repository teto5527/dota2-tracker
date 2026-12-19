function laneHtml(F){
  const T = S.T, P = F.filter(r => r.an);
  if(!P.length) return recentGames(F) + `<div class="phase-coverage">分路对比需要时间轴。
    <button type="button" class="lnk" data-tab="pos">查看终局记分板</button>
    <button type="button" class="lnk" data-import="1">导入录像</button></div>`;
  let h;
  if(!laneMode()){
    const R = posAgg(P), rows5 = [1, 2, 3, 4, 5].map(k => R[k]);
    h = `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>五个位置对位，${tl(T)}</h3><span class="aside">${P.length} 场</span></header>${table("posmu", [
      {k:"p", l:"位置", f:d => posB(d.k) + ` <span class="mist">${POSN[d.k]}</span>`, v:d => d.k},
      {k:"v", l:"对位结果分布", f:d => `<div style="width:180px">${stackBar(d.vc)}</div>`},
      {k:"g", l:"占优", num:1, f:d => pct100(d.good), v:d => d.good},
      {k:"d", l:"平均经济差", num:1, f:d => dv(d.d) + mini(d.d, 2500), v:d => d.d},
      {k:"x", l:"平均经验差", num:1, f:d => dv(d.x), v:d => d.x},
      {k:"n", l:"我打这个位置", num:1, f:d => d.my.length, v:d => d.my.length},
      {k:"lg", l:"我的对位占优", num:1, f:d => pct100(d.lg), v:d => d.lg},
      {k:"og", l:"我的对位经济差", num:1, f:d => dv(d.og), v:d => d.og},
      {k:"w", l:"我打这个位置的胜率", num:1, f:d => wr(d.w, d.my.length), v:d => d.my.length ? d.w / d.my.length : null}], rows5)}${vKey()}</section>`;
  }else{
  const R = roleAgg(P), roles = ROLES.map(k => Object.assign({k}, R[k]));
  h = `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>我方三路，${T} 分钟</h3><span class="aside">${P.length} 场</span></header>${table("roles", [
    {k:"r", l:"分路", f:d => `<b>${ROLE_CN[d.k]}</b>`},
    {k:"v", l:"对线结果分布", f:d => `<div style="width:180px">${stackBar(d.vc)}</div>`},
    {k:"g", l:"占优", num:1, f:d => pct100(d.good), v:d => d.good},
    {k:"d", l:"平均经济差", num:1, f:d => dv(d.d) + mini(d.d, 2500), v:d => d.d},
    {k:"x", l:"平均经验差", num:1, f:d => dv(d.x), v:d => d.x},
    {k:"n", l:"我走这路", num:1, f:d => d.my.length, v:d => d.my.length},
    {k:"lg", l:"我的对线占优", num:1, f:d => pct100(d.lg), v:d => d.lg},
    {k:"og", l:"我的对位经济差", num:1, f:d => dv(d.og), v:d => d.og},
    {k:"w", l:"我走这路的胜率", num:1, f:d => wr(d.w, d.my.length), v:d => d.my.length ? d.w / d.my.length : null}], roles)}${vKey()}</section>`;
  }
  const mu = [...groupBy(P.filter(r => r.an.opp), r => r.an.opp.hero)].map(([id, rs]) => {
    const lv = rs.filter(r => r.an.v);
    return {id, n:rs.length, w:rs.filter(r => r.win).length, og:avg(rs.map(r => r.an.oppG)), ox:avg(rs.map(r => r.an.oppX)),
      lg:lv.length ? lv.filter(r => GOODV(r.an.v)).length / lv.length : null, mine:[...new Set(rs.map(r => r.hero))]};
  });
  if(!S.sort.mu) mu.sort((a, b) => b.n - a.n || a.og - b.og);
  const muR = onceRows("mu", mu);
  h += gapPane(P);
  h += `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>遇到的对位英雄</h3><span class="aside">${tl(T)}</span></header>${table("mu", [
    {k:"h", l:"对位英雄", f:d => hcell(d.id), v:d => hname(d.id)},
    {k:"n", l:"遇到", num:1, f:d => d.n, v:d => d.n},
    {k:"og", l:"平均经济差", num:1, f:d => dv(d.og) + mini(d.og, 1500), v:d => d.og},
    {k:"ox", l:"平均经验差", num:1, f:d => dv(d.ox), v:d => d.ox},
    {k:"lg", l:MU() + "占优", num:1, f:d => pct100(d.lg), v:d => d.lg},
    {k:"w", l:"比赛胜率", num:1, f:d => wr(d.w, d.n), v:d => d.w / d.n},
    {k:"m", l:"我用的英雄", f:d => `<span class="mist">${d.mine.slice(0, 4).map(id => esc(hname(id))).join("、")}</span>`}], muR.rows)}${muR.btn}</section>`;
  h += `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>${laneMode() ? "我所在路" : "我和对位"}的${tl(T)}经济差，按时间排列</h3><span class="aside">${tl(T)}</span></header>${trendSvg(F.slice().reverse())}</section>`;
  return h;
}
