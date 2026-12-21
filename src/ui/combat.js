function combatHero(m,slot){
  const player=m.players.find(p=>p.slot===slot);
  return player ? esc(hname(player.hero)) : "—";
}
function combatBreakdown(m,p,full=false){
  if(!p) return "";
  const hero=slot=>combatHero(m,slot);
  const prefix=m.players.find(q=>q.slot===p.slot)?.heroKey;
  const label=key=>{
    if(!key || key==="null") return "未标明来源";
    const name=prefix && String(key).startsWith(prefix+"_") ? key.slice(prefix.length+1) : String(key);
    return esc(name.replaceAll("_"," ").replace(/\b[a-z]/g,c=>c.toUpperCase()));
  };
  const list=(pairs,format)=>Array.isArray(pairs) ? pairs.filter(pair=>
    Array.isArray(pair) && Number.isFinite(pair[1])).map(([key,n])=>format(key)+" "+fmt(n)).join(" · ") : "";
  const groups=[];
  const add=(title,body)=>{if(body) groups.push(`<div><b>${title}</b> ${body}</div>`);};
  if(full){
    add("伤害去向",list(p.dealt,hero));
    add("承伤来源",list(p.taken,hero));
  }else add("击杀目标",list(p.kills,hero));
  add("技能使用",list(p.abilities,label));
  add("物品使用",list(p.items,label));
  for(const [title,sets] of [["技能目标",p.casts],["伤害明细",p.sources]]){
    if(!Array.isArray(sets)) continue;
    add(title,sets.filter(Array.isArray).map(([key,targets])=>
      label(key)+" → "+list(targets,hero)).join("<br>"));
  }
  if(!groups.length) return "";
  return `<details class="combat-log"><summary>${full?"全局伤害与技能":"技能与物品"}</summary>
    ${groups.join("")}${full?"<small>目标明细按单位记录，可能包含幻象，与终局伤害统计有差异。</small>":""}</details>`;
}

function combatReview(row,minute){
  const timeline=combatTimeline(row,minute);
  if(!timeline.length) return "";
  const fights=timeline.filter(e=>e.kind==="fight").length;
  const hero=slot=>combatHero(row.m,slot);
  const side=rad=>typeof rad!=="boolean"?"—":rad===row.rad?"己方":"敌方";
  const names={firstBlood:"一血",roshan:"击杀肉山",aegis:"拾取不朽盾",steal:"抢夺不朽盾"};
  function objective(e){
    let text=names[e.kind];
    if(e.kind==="building"){
      const [kind,lane]=String(e.building).split("_");
      const road=new Map([["top","上路"],["mid","中路"],["bot","下路"]]).get(String(e.building).split("_").at(-1)) || "";
      const type=kind==="fort"?"遗迹":lane==="rax"?(kind==="melee"?"近战兵营":"远程兵营"):
        /^tower[1-4]$/.test(kind)?"T"+kind.at(-1):"建筑";
      text=road+" "+type+" 被摧毁";
    }else if(e.slot!=null){
      text+=" · "+hero(e.slot)+(e.victim!=null?" → "+hero(e.victim):"");
    }
    return `<div class="combat-event"><time>${dur(e.time)}</time> ${side(e.rad)} · ${text}</div>`;
  }
  function teamRows(team,heading){
    return `<tr><th colspan="7">${heading}</th></tr>`+team.map(p=>`<tr>
      <td>${hero(p.slot)}${p.slot===row.slot?" · 我":""}${combatBreakdown(row.m,p)}</td>
      <td>${fmt(p.damage)}</td><td>${fmt(p.healing)}</td><td>${fmt(p.deaths)}</td>
      <td>${fmt(p.buybacks)}</td><td>${dv(p.gold)}</td><td>${sign(p.xp)}</td></tr>`).join("");
  }
  function fight(f){
    return `<details class="combat-fight"><summary><time>${dur(f.start)}–${dur(f.time)}</time>
      <span>阵亡 ${fmt(f.allyDeaths)} / ${fmt(f.enemyDeaths)}</span>
      <span>经济差变化 ${dv(f.goldSwing)}</span> <span>经验差变化 ${sign(f.xpSwing)}</span></summary>
      <div><table><thead><tr><th>英雄</th><th>伤害</th><th>治疗量</th><th>死亡</th><th>买活</th>
      <th>经济变化</th><th>经验变化</th></tr></thead><tbody>
      ${teamRows(f.allies,"己方")}${teamRows(f.enemies,"敌方")}</tbody></table></div></details>`;
  }
  return `<details class="combat-review" data-fold="combat-${esc(row.id)}">
    <summary>团战与关键目标 · <span>团战记录</span> ${fights} · <span>目标事件</span> ${timeline.length-fights}</summary>
    ${fights?"<small>己方在前，差值以己方为准。团战按结束时间归入阶段，时间可能重叠。</small>":""}
    ${timeline.map(e=>e.kind==="fight"?fight(e):objective(e)).join("")}</details>`;
}
