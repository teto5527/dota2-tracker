function setStatus(msg, err){ const s = $("status"); s.textContent = msg || ""; s.className = err ? "err" : ""; }
function setBar(p){ const b = $("bar"); if(p == null){ b.style.display = "none"; return; } b.style.display = "block"; b.firstElementChild.style.width = Math.round(p * 100) + "%"; }

/* ---------- 英雄 / 物品 ---------- */
const hero = id => HEROES[id] || EXTRA[id] || ["英雄#" + id, "Hero " + id, ""];
const hname = id => hero(id)[0];
const HIDE = `onerror="this.style.visibility='hidden'"`;
function himg(id, c){
  const h = hero(id);
  const label=esc(h[0]+" / "+h[1]);
  const words=h[1].trim().split(/\s+/);
  const short=words.length===1 ? words[0].slice(0,3) : words.slice(0,3).map(word=>word[0]).join("");
  const initials=esc(short.toUpperCase() || "?");
  if(!h[2]) return `<span class="${c || "hi"} hero-fallback" title="${label}">${initials}</span>`;
  return `<img class="${c || "hi"}" loading="lazy" alt="" title="${label}" data-initials="${initials}" src="${CDN}heroes/${h[2]}.png">`;
}
const hcell = id => `<span class="hero">${himg(id)}<span>${esc(hname(id))}</span></span>`;
function iimg(id, nt){
  const it = id && ITEMS[id];
  if(!it) return `<span class="it${nt ? " nt" : ""}"></span>`;
  return `<img class="it${nt ? " nt" : ""}" loading="lazy" alt="" title="${esc(it[1])}" src="${CDN}items/${it[0]}.png" ${HIDE}>`;
}
const itemsHtml = (items, nt) => (items || []).map(i => iimg(i)).join("") + (nt ? iimg(nt, true) : "");
