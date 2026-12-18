function peersHtml(){
  if(S.peers == null) return '<div class="empty">正在读取队友数据…</div>';
  const data = S.peers.filter(p => p.with_games > 0).slice(0, 60);
  if(!data.length) return '<div class="empty">没有找到一起玩过的玩家</div>';
  if(!S.sort.peers) data.sort((a, b) => b.with_games - a.with_games);
  return `<section class="pane"><header class="ph"><h3>常一起玩的人</h3><span class="aside">生涯数据</span></header>${table("peers", [
    {k:"n", l:"玩家", f:p => `<span class="hero">${p.avatar ? `<img class="hi" style="width:26px;height:26px;border-radius:5px" src="${esc(p.avatar)}" alt="" ${HIDE}>` : '<span class="hi" style="width:26px;height:26px;border-radius:5px"></span>'}${esc(p.personaname || "匿名")}</span>`, v:p => (p.personaname || "").toLowerCase()},
    {k:"wg", l:"一起玩", num:1, f:p => p.with_games, v:p => p.with_games},
    {k:"ww", l:"一起的胜率", num:1, f:p => wr(p.with_win, p.with_games), v:p => p.with_win / p.with_games},
    {k:"ag", l:"当对手", num:1, f:p => p.against_games || 0, v:p => p.against_games},
    {k:"aw", l:"当对手时我的胜率", num:1, f:p => p.against_games ? wr(p.against_win, p.against_games) : '<span class="mist">—</span>', v:p => p.against_games ? p.against_win / p.against_games : null},
    {k:"gpm", l:"一起时的 GPM", num:1, f:p => p.with_gpm_sum && p.with_games ? fmt(p.with_gpm_sum / p.with_games) : "—", v:p => p.with_games ? p.with_gpm_sum / p.with_games : null},
    {k:"l", l:"最近一起", num:1, f:p => p.last_played ? `<span class="mist">${ago(p.last_played)}</span>` : "—", v:p => p.last_played},
    {k:"go", l:"", f:p => `<button type="button" class="lnk" data-acc="${p.account_id}">查看他的战绩</button>`}], data)}</section>`;
}
