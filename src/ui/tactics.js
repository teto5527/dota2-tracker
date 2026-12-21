function tacticsPeriod(m,p,minute){
  const {start,end}=tempoRange(m,minute);
  const inside=([t])=>(!start || t>start*60) && t<=end*60;
  const actions=p.tactics.actions.map(([type,key,uses])=>[type,key,uses.filter(inside)])
    .filter(([, ,uses])=>uses.length).sort((a,b)=>b[2].length-a[2].length);
  const count=kind=>actions.reduce((sum,[type,,uses])=>sum+(type===kind?uses.length:0),0);
  const teleports=p.tactics.teleports.filter(inside);
  return {actions,skills:count(5),items:count(6),teleports,
    arrivals:teleports.filter(e=>e.length===6).length,
    clashes:p.tactics.clashes.filter(inside)};
}

function tacticsReview(row,minute){
  const m=row.m;
  if(!m?.players.some(p=>p.tactics)) return "";
  const clock=t=>(t<0?"−":"")+dur(Math.floor(Math.abs(t)));
  const hero=id=>combatHero(m,id);
  const pct=v=>Number.isFinite(v)?fmt(v)+"%":"—";
  const clash=([t,distance,hp,mana,damage,tower,lh,ka,d])=>
    `<div><time>${clock(t)}</time> · 最近距离 ${fmt(distance)} · HP / MP ${pct(hp)} / ${pct(mana)}
     · 英雄伤害 ${fmt(damage)} · 击杀参与 ${fmt(ka)} · 死亡 ${fmt(d)}
     ${tower>0?" · 建筑伤害 "+fmt(tower):""}${lh>0?" · 正补 "+fmt(lh):""}</div>`;
  const tp=([t,arrived,distance,allies,enemies,ka])=>
    `<div><time>${clock(t)}</time> · ${arrived==null?"未确认位移":
      "位移 "+fmt(distance)+" · 附近友军 / 敌军 "+fmt(allies)+" / "+fmt(enemies)+" · 随后参与击杀 "+fmt(ka)}</div>`;
  function player(p){
    if(!p.tactics) return "";
    const s=tacticsPeriod(m,p,minute);
    if(!s.actions.length && !s.clashes.length && !s.teleports.length) return "";
    const prefix=p.heroKey+"_";
    const logs=s.actions.map(([type,key,uses])=>{
      const label=(key.startsWith(prefix)?key.slice(prefix.length):key.replace(/^item_/,""))
        .replaceAll("_"," ").replace(/\b[a-z]/g,c=>c.toUpperCase());
      const times=uses.map(([t,id])=>clock(t)+(id==null?"":" → "+hero(id)));
      return `<details><summary>${type===5?"技能":"物品"} · <span translate="no">${esc(label)}</span> × ${uses.length}</summary>
        <div>${times.join(" · ")}</div></details>`;
    });
    return `<details class="tactic-player"><summary>${hero(p.slot)}${p.slot===row.slot?" · 我":""}
      · 技能 ${s.skills} · 物品 ${s.items} · TP ${s.arrivals}/${s.teleports.length}</summary>
      ${s.teleports.length?"<b>TP 位移记录</b>"+s.teleports.map(tp).join(""):""}
      ${s.clashes.length?"<b>交战片段</b>"+s.clashes.map(clash).join(""):""}
      ${logs.length?"<b>施法与物品时间</b>"+logs.join(""):""}</details>`;
  }
  const team=rad=>m.players.filter(p=>p.rad===rad).sort((a,b)=>Number(b.slot===row.slot)-Number(a.slot===row.slot) || a.pos-b.pos)
    .map(player).join("");
  const allies=team(row.rad),enemies=team(!row.rad);
  if(!allies && !enemies) return "";
  return `<details class="combat-review tactics-review" data-fold="tactics-${esc(m.id)}">
    <summary>录像细节 · TP 与交战</summary>
    <small>TP 显示确认位移次数 / 卷轴使用次数。附近人数取位移后 2000 范围，击杀参与统计随后 15 秒。</small>
    <small>交战以多人聚集时的阵亡为中心，统计前 5 秒至后 15 秒。血蓝取片段起点，距离为存活时到该地点的最小值。片段内数据可能包含其他地点的行为。</small>
    ${allies?"<b>己方</b>"+allies:""}${enemies?"<b>敌方</b>"+enemies:""}</details>`;
}
