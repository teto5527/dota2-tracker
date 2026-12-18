function gapPane(P){
  const st = gapStats(P, S.T); if(st.n < 3) return "";
  const row = (l, v, col) => `<div class="wl"><span>${l}</span><span class="wbar"><i style="width:${(v / st.n * 100).toFixed(1)}%;background:${col}"></i></span><span class="n" style="text-align:right">${v} 场</span></div>`;
  return `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>差多少能赢线</h3><span class="aside">${st.n} 场${MU()}劣势拉回均势需要</span></header>
    <div class="gap-g">${row("少死 1 次", st.d1, "var(--gilt)")}${row("再补 10 刀内", st.l10, "var(--river)")}${row("差距较大", st.big, "#4a6577")}</div>
    ${st.mid != null ? `<p class="mist gap-n">只靠补刀的话，一般要再补 <b class="n">${st.mid}</b> 刀</p>` : ""}</section>`;
}
