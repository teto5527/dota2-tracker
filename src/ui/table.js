function table(key, cols, data, rowAttr){
  const st = S.sort[key];
  if(st){
    const c = cols.find(c => c.k === st.k);
    if(c && c.v) data = data.slice().sort((a, b) => { const x = c.v(a), y = c.v(b);
      if(bad(x) && bad(y)) return 0; if(bad(x)) return 1; if(bad(y)) return -1; return (x < y ? -1 : x > y ? 1 : 0) * st.d; });
  }
  let h = `<div class="sx"><div class="scroll"><table class="t"><thead><tr>${cols.map(c => `<th class="${c.num ? "num " : ""}${c.v ? "sortable" : ""}"${c.v ? ` data-sort="${key}|${c.k}" tabindex="0"` : ""}${st && st.k === c.k ? ` aria-sort="${st.d < 0 ? "descending" : "ascending"}"` : ""}>${c.l}${st && st.k === c.k ? `<span class="arr">${st.d < 0 ? " ↓" : " ↑"}</span>` : ""}</th>`).join("")}</tr></thead><tbody>`;
  data.forEach(d => h += `<tr${rowAttr ? rowAttr(d) : ""}>${cols.map(c => `<td${c.num ? ' class="num"' : ""}>${c.f(d)}</td>`).join("")}</tr>`);
  return h + "</tbody></table></div></div>";
}
/* 表格放不下时右侧渐隐并提示可以左右滑；滑到头就消失 */
function scrollHints(root){
  (root || document).querySelectorAll(".sx").forEach(sx => {
    const sc = sx.firstElementChild; if(!sc) return;
    if(!sx.querySelector(".sxh")) sx.insertAdjacentHTML("beforeend", '<span class="sxh" aria-hidden="true">左右滑动 ›</span>');
    const upd = () => { sx.classList.toggle("more-r", sc.scrollWidth - sc.clientWidth - sc.scrollLeft > 4); sx.classList.toggle("more-l", sc.scrollLeft > 4); };
    upd(); if(!sc.__hint){ sc.__hint = 1; sc.addEventListener("scroll", upd, {passive:true}); }
  });
}
