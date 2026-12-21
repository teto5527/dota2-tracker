const REVIEW_RUNES=["双倍伤害","急速","幻象","隐身","恢复","赏金","奥术","圣水","智慧","护盾"];
const REVIEW_ITEMS=new Set(("boots power_treads phase_boots arcane_boots tranquil_boots travel_boots "+
  "blink force_staff glimmer_cape pavise solar_crest mekansm guardian_greaves pipe crimson_guard "+
  "black_king_bar ultimate_scepter aghanims_shard manta butterfly skadi satanic heart radiance "+
  "bfury maelstrom mjollnir desolator hand_of_midas orchid bloodthorn sheepstick refresher "+
  "shivas_guard blade_mail lotus_orb sphere hurricane_pike monkey_king_bar greater_crit").split(" "));

function supportReview(row,minute){
  const m=row.m;
  if(!m?.events?.support?.length) return "";
  const catalog=new Map(Object.entries(ITEMS).map(([id,[key,name]])=>[key,{id,name}]));
  const clock=t=>(t<0?"−":"")+dur(Math.abs(t));
  function details(p,s){
    const facts=[];
    const line=(label,text)=>{if(text) facts.push(`<div><b>${label}</b> ${text}</div>`);};
    if(Number.isFinite(s.stuns)) line("眩晕时长",fmt1(s.stuns)+" s");
    if(Number.isFinite(s.creeps)) line("堆叠野怪",fmt(s.creeps));
    for(const [kind,w] of [["侦查守卫",s.obs],["岗哨守卫",s.sen]]){
      line(kind,w.placed?.map(clock).join(" · "));
      line("反眼 · "+kind,w.removed?.map(([t,owner,life])=>
        clock(t)+" "+combatHero(m,owner)+" ("+dur(life)+")").join(" · "));
    }
    line("神符记录",s.runes?.map(([t,key])=>clock(t)+" "+(Number.isInteger(key) && REVIEW_RUNES[key] ? REVIEW_RUNES[key] : "#"+esc(key))).join(" · "));
    const finalItems=new Set((p.items || []).map(id=>ITEMS[id]?.[0]).filter(key=>
      key && !/^(ward_|recipe_|tpscroll$|tango$|dust$|smoke_of_deceit$|clarity$|flask$)/.test(key)));
    const purchases=[];
    for(const [t,key] of s.purchases || []){
      if(!REVIEW_ITEMS.has(key) && !finalItems.has(key)) continue;
      const item=catalog.get(key);
      purchases.push(`<span>${clock(t)} ${item?iimg(item.id):""}${esc(item?.name ?? key)}</span>`);
    }
    if(purchases.length) line("关键装备记录",`<div class="support-items">${purchases.join("")}</div>`);
    return facts.join("");
  }
  function team(rad){
    const members=m.players.filter(p=>p.rad===rad).sort((a,b)=>a.pos-b.pos);
    const lines=[];
    for(const p of members){
      const source=m.events.support.find(q=>q.slot===p.slot);
      if(!source) continue;
      const s=supportStats(m,source,minute);
      const metrics=[s.obs.count,s.sen.count,s.obs.kills,s.sen.kills,s.stacks,s.pickups,s.wisdom];
      const body=details(p,s);
      if(!body && !metrics.some(Number.isFinite)) continue;
      const pair=(a,b)=>fmt(a)+" / "+fmt(b);
      const cells=`<span>${combatHero(m,p.slot)}${p.slot===row.slot?" · 我":""}</span>
        <span>${pair(s.obs.count,s.sen.count)}</span><span>${pair(s.obs.kills,s.sen.kills)}</span>
        <span>${fmt(s.stacks)}</span><span>${pair(s.pickups,s.wisdom)}</span>`;
      lines.push(body?`<details><summary class="support-row">${cells}</summary><div class="support-data">${body}</div></details>`:
        `<div class="support-row">${cells}</div>`);
    }
    if(!lines.length) return "";
    return `<div class="support-row support-head"><b>${rad===row.rad?"己方":"敌方"}</b>
      <span>插眼</span><span>反眼</span><span>叠野</span><span>神符 / 智慧</span></div>${lines.join("")}`;
  }
  const body=team(row.rad)+team(!row.rad);
  if(!body) return "";
  return `<details class="combat-review support-review" data-fold="support-${esc(row.id)}">
    <summary>视野、叠野与装备</summary>
    <small>眼位按侦查 / 岗哨排列，智慧符单列。展开英雄查看时间，反眼括号内为该眼存活时间。</small>
    ${body}<small>装备时间来自购买日志，可能包含合成记录。叠野统计营地次数。</small></details>`;
}
