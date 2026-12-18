function statePane(F){
  const sd = stateData(F); if(sd.multi < 3 || sd.base == null) return "";
  const pc = v => Math.round(v * 100);
  const row = o => { const w = Math.round(o.w * o.n);
    return `<div class="wl"><span>${o.label} <span class="mist n">${o.n}</span></span><span class="wbar st-bar">${o.n ? `<i style="width:${(o.w * 100).toFixed(1)}%"></i>` : ""}<b class="base" style="left:${(sd.base * 100).toFixed(1)}%"></b></span><span class="n" style="text-align:right;font-size:16px">${wr(w, o.n)}</span></div>`; };
  const seq = sd.by.filter(o => o.n), cond = [sd.L2, sd.W2, sd.night].filter(o => o.n >= 4);
  const block = (t, rs) => rs.length ? `<div><div class="wl wl-h"><span>${t}</span><span></span><span>胜率</span></div>${rs.map(row).join("")}</div>` : "";
  return `<section class="pane stackp state"><details data-fold="sessions"><summary>连打状态 <span class="mist">${sd.nS} 次 · 平均 ${sd.avgS.toFixed(1)} 局</span></summary>
    <p class="mist">竖线为平时胜率 ${pc(sd.base)}%</p>
    <div class="st2">${block("一次连打的第几把", seq)}${block(sd.night.n >= 4 ? "连输、连赢和深夜" : "连输、连赢之后", cond)}</div></details></section>`;
}
/* 最近的输赢是怎么来的：哪一路在 10 分钟被打爆，哪个位置在 20 分钟掌握了节奏 */
