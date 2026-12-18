/* ---------- 幽灵配速：和平时的自己比 ----------
   参照线 = 你同英雄其他各局每分钟经济的中位数；同英雄不到 3 场时改用同位置（至少 4 场）。 */
const median = a => { a = a.filter(x => !bad(x)).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
function buildBaseline(r,rows,heroName){
  const me = r.an && r.an.me; if(!me || !me.g || me.g.length < 6) return null;
  const pool = f => rows.filter(x => x !== r && x.m && x.an && x.an.me && x.an.me.g && x.an.me.g.length > 5 && f(x));
  let ref = pool(x => x.hero === r.hero), label = `你平时的${heroName(r.hero)}`;
  if(ref.length < 3){ ref = me.pos ? pool(x => x.an.me.pos === me.pos) : []; label = `你平时打 ${me.pos} 号位`; if(ref.length < 4) ref = []; }
  let out = null;
  if(ref.length){
    const g = []; for(let t = 0; t < Math.min(me.g.length, 61); t++){ const v = ref.map(x => x.an.me.g[t]).filter(v => v != null); g.push(v.length >= 3 ? median(v) : null); }
    out = {g, label, n:ref.length};
  }
  return out;
}
function relativePace(r, t, gh){
  const me = r.an && r.an.me;
  if(!gh || !me || me.g[t] == null || !gh.g[t]) return null;
  return me.g[t] / gh.g[t] - 1;
}
