function gapPane(P){
  const {n,worse}=gapStats(P,S.T);
  if(n<3) return "";
  return `<section class="pane stackp"><header class="ph"><h3>对线落后时的经济变化</h3><span class="aside">5–10 分钟</span></header>
    <p>10 分钟对线劣势且经济落后的比赛中，有 ${n} 场经济差变化至少 300。其中 <b class="down">${worse} 场经济差向敌方倾斜</b>，<b class="up">${n-worse} 场追回部分经济</b>。</p></section>`;
}
