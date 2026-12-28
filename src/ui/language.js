// Keep localized display text separate from match data, form values and filter keys.
(function setupLanguage(){
  const picker=document.getElementById("language");
  const strings=/*@EN@*/{};
  const source=new WeakMap();
  const names=Object.fromEntries(Object.values({...HEROES,...EXTRA}).map(([cn,en])=>[cn,en]));
  const words={...names,...strings};
  const tokens=new RegExp(Object.keys(words).filter(Boolean).sort((a,b)=>b.length-a.length)
    .map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"g");
  function english(text){
    const key=text.trim();
    if(!/[一-龥]/.test(key)) return text;
    if(Object.hasOwn(words,key)) return text.replace(key,words[key]);
    const duel=key.match(/^我 (.+?) 对$/);
    if(duel) return "You ("+english(duel[1])+") vs ";
    if(key==="次。") return ".";
    const status=key.match(/^共 (\d+) 场，(都有详细数据|(\d+) 场有详细数据)，(\d{1,2}:\d{2}) 更新。$/);
    if(status) return text.replace(key,status[1]+" matches · "+(status[3]?status[3]+" parsed":"All parsed")+" · Updated at "+status[4]);
    const s=text
      .replace(/（变化 /g," (change ")
      .replace(/(\d+) 打 (\d+)，按人均算/g,"$1 vs $2 · Per player")
      .replace(/^和 (.+) 比$/,"vs $1")
      .replace(/^在野区或游走、没有算进三路的：/,"Jungling or roaming outside the lanes: ")
      .replace(/（(\d+) 分钟经济 ([\d,]+)）/g," ($2 gold at $1 min)")
      .replace(/(\d+) 分钟 K\/D\/A/g,"$1 min K/D/A")
      .replace(/前 (\d+) 分钟，向上为我领先/g,"First $1 min · Above zero means you lead")
      .replace(/前 (\d+) 分钟击杀和阵亡时间轴/g,"Kills and deaths in the first $1 min")
      .replace(/我击杀对位 /g,"Kills vs opponent: ")
      .replace(/次，被对位击杀 /g," · Deaths to opponent: ")
      .replace(/(我|对位)阵亡，被(.+)击杀$/g,(_,who,hero)=>(who==="我"?"You":"Opponent")+" died to "+hero)
      .replace(/(我|对位)(阵亡|击杀)/g,(_,who,event)=>(who==="我"?"You":"Opponent")+(event==="阵亡"?" died":" killed"))
      .replace(/参照：你平时打 (\d) 号位，(\d+) 场每分钟经济的中位数/g,"Median gold at each minute across $2 Pos $1 games")
      .replace(/参照：你平时的(.+?)，(\d+) 场每分钟经济的中位数/g,"Median gold at each minute across $2 games as $1")
      .replace(/(\d+) 分钟比平时(快|慢) (\d+)%/g,(_,t,dir,v)=>t+" min: "+v+"% "+(dir==="快"?"above":"below")+" baseline")
      .replace(/第 (\d+) 分钟起(反超|落后于)平时/g,(_,t,dir)=>(dir==="反超"?"moved ahead of":"fell behind")+" baseline at "+t+" min")
      .replace(/全队经济 (.+?)，变化 (.+)$/,"Team gold diff $1, change $2")
      .replace(/第 (\d+)–(\d+) 分钟/g,"$1–$2 min")
      .replace(/三路(经济|经验)差，前 (\d+) 分钟/g,(_,stat,t)=>(stat==="经济"?"Gold":"XP")+" difference by lane · First "+t+" min")
      .replace(/参与 Gank (\d+) 次/g,"Joined $1 ganks")
      .replace(/Gank (≥?\d+) 次/g,"Ganks $1")
      .replace(/中路失控净加 ([+\d.]+) 分（反制减免 ([\d.]+)）/g,"Mid lane collapse: net +$1 points (mitigation: $2)")
      .replace(/最近 (\d+) 场胜负/g,"Last $1 results")
      .replace(/最近 (\d+) 场滚动/g,"Rolling $1-game window")
      .replace(/五个位置 (.+?) 对位结果汇总/g,"Matchups by role · $1")
      .replace(/全场，(\d+) 场平均/g,"Full match · Average over $1 games")
      .replace(/(\d+) 分钟经济和你平时打 (\d) 号位相比/g,"Gold at $1 min vs your Pos $2 average")
      .replace(/(\d+) 分钟后有 (\d+) 个整分钟达到逆风门槛，侧重伤害与参战/g,"Deficit threshold met for $2 minutes after $1 min, prioritizing damage and fight participation")
      .replace(/(\d+) 分钟后，/g,"After $1 min, ")
      .replace(/(\d+) 星/g,"$1 stars")
      .replace(/(\d+) 杀 (\d+) 死/g,"$1 kills, $2 deaths")
      .replace(/(\d+) 秒内至少三杀/g,"3+ kills in $1s")
      .replace(/(\d+) 秒内双方阵亡/g,"Deaths in $1s")
      .replace(/^被(.+?)击杀 /g,"Killed by $1 ")
      .replace(/我所在路的(\d+) 分钟经济差，按时间排列/g,"My lane gold diff at $1 min over time")
      .replace(/实现经济反超/g," took the gold lead").replace(/建立经济优势/g," established a gold lead").replace(/扩大经济优势/g," extended the gold lead")
      .replace(/经济差从 (.+?) 变为 (.+?)，5 分钟净增 ([0-9,]+)/g," gold difference moved from $1 to $2, a gain of $3 in 5 minutes")
      .replace(/战前领先对位 /g,"Pre-fight net worth lead over counterpart ")
      .replace(/分钟 英雄伤害 /g,"min hero damage ")
      .replace(/(\d+) 分钟 (\d+) 秒/g,"$1 min $2 s")
      .replace(/ · 建筑伤害 /g," · building damage ")
      .replace(/与(.+)同线近距离收兵，(\d+) 个采样段获得 (\d+) 兵线经济/g,"Near $1: $3 lane gold across $2 intervals")
      .replace(/进入(.+)正在打的野点后获得 (\d+) 野怪经济，共 (\d+) 次/g,"$2 neutral gold across $3 visits to camps already being farmed by $1")
      .replace(/(\d+) 个己方眼位靠近空野点，(\d+) 次整分钟未见刷新/g,"$1 allied wards near empty camps, $2 missed spawns")
      .replace(/(\d+) 次关键团战期间远离战场且有打钱记录，未记录击杀、助攻、英雄或建筑伤害/g,"Farmed away from $1 major fights without kills, assists, hero or building damage")
      .replace(/全局表现 -([\d.]+)，责任 \+(\d+)（同类不叠加）/g,"Impact -$1, liability +$2 (once per category)")
      .replace(/(\d+) 月 (\d+) 日/g,(_,m,d)=>d+" "+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m-1])
      .replace(/(\d+) 年 /g,"$1 ")
      .replace(/，按 /g,", at ")
      .replace(/己方(.+)的职责表现突出/g,"$1 stood out for your team")
      .replace(/职责表现 ([0-9.]+) 分/g,"Role performance $1")
      .replace(/敌方(.+)的职责表现突出/g,"$1 stood out for the enemy team")
      .replace(/胜方表现最高，([\d.]+) 分。没有足够证据定位决定性时段。/g,"Top winning impact ($1). No decisive phase identified.")
      .replace(/查看(.+)的全局对位/g,"View $1 matchup")
      .replace(/全局表现 ([\d.]+) 分，KDA/g," impact $1, KDA")
      .replace(/分钟时，同路的(.+)领先对线核心 ([\d,]+) 经济。/g," min: lane partner $1 led the opposing core by $2 gold.")
      .replace(/，同位置的(.+)为 /g,", vs $1 at ")
      .replace(/(\d+) 分钟对线劣势且经济落后的比赛中，有 (\d+) 场经济差变化至少 (\d+)。其中/g,"In $2 games behind in lane and gold at $1 min, the gap changed by at least $3.")
      .replace(/按你 (\d+) 场比赛的 (\d+) 分钟对线/g,"Based on $1 matches at $2 min")
      .replace(/今天已向 OpenDota 发出 (\d+) 次请求/g,"OpenDota requests today: $1")
      .replace(/，服务器显示今天还剩 ([\d,]+) 次/g,", $1 remaining")
      .replace(/页面会自动把请求控制在每分钟 55 次以内。/g,"Limit: 55 requests per minute.")
      .replace(/已填 API Key，按付费额度限速。/g,"Paid API limits apply.")
      .replace(/已缓存 ([\d,]+) 场比赛的详细数据/g,"Cached matches: $1")
      .replace(/（其中 (\d+) 场来自录像）/g," ($1 from replays)")
      .replace(/，约占 /g,", approximately ")
      .replace(/最多保留 ([\d,]+) 场。/g,"Capacity: $1 matches.")
      .replace(/(\d)\s*号位/g," Pos $1 ")
      .replace(/第 (\d+) 把起/g,"Game $1+").replace(/第 (\d+) 把/g,"Game $1")
      .replace(/再看 (\d+) 条/g,"Show $1 more")
      .replace(/再显示 (\d+) 个只出现 (\d+) 次的/g,"Show $1 more (played $2 times)")
      .replace(/(\d+) 个英雄/g,"$1 heroes")
      .replace(/输的 (\d+) 场里，/g,"Of $1 losses, ").replace(/赢的 (\d+) 场里，/g,"Of $1 wins, ")
      .replace(/败局中(.+)多次被碾压/g,"Repeated stomps in losses: $1")
      .replace(/场(.+)在 10 分钟被碾压/g,"had a crushed $1 by 10 min")
      .replace(/有明显经济回落的 (\d+) 场败局中，/g,"Of $1 losses with major gold swings, ")
      .replace(/场的回落时段中点在/g,"peaked at ")
      .replace(/(胜局中我方|败局中对方)\s*Pos (\d)\s*常有经济优势/g,(_,side,pos)=>side[0]==="胜"?"Our Pos "+pos+" often leads in wins":"Enemy Pos "+pos+" often leads in losses")
      .replace(/场是(我方|对方)\s*Pos (\d)\s*在 20 分钟领先对位最多/g,"had the largest 20-min gold lead on $1 Pos $2")
      .replace(/走(.+)时对线最稳/g,"Best lane: $1").replace(/；走(.+)时只有/g," vs $1 at ")
      .replace(/近 (\d+) 场已解析/g,"Last $1 parsed")
      .replace(/(\d+) 次 · 平均 (.+) 局/g,"$1 sessions · $2 games on average")
      .replace(/(\d+) 场比赛的 (\d+) 分钟对线/g,"$1 games at $2 min")
      .replace(/另有 (\d+) 场疑似队友背锅，未计入/g,"$1 uncertain cases excluded")
      .replace(tokens,k=>" "+words[k]+" ");
    // Leave untranslated sentences intact instead of mixing two languages.
    if(/[一-龥]/.test(s)) return text;
    const result=s.replace(/，|、/g,", ").replace(/：/g,": ").replace(/；/g,"; ")
      .replace(/。/g,".").replace(/（/g," (").replace(/）/g,")")
      .replace(/ +/g," ").replace(/ +([,.:;)])/g,"$1").trim();
    return text.replace(key,()=>result);
  }
  window.translateDisplay=value=>document.documentElement.lang==="en"?english(String(value)):String(value);
  const attrs=["title","placeholder","aria-label","aria-valuetext","alt"];
  function localize(node,attr){
    const value=attr?node.getAttribute(attr):node.data;
    if(!value) return;
    const record=source.get(node)||{};
    const raw=record[attr]?.display===value?record[attr].raw:value;
    const display=document.documentElement.lang==="en"?english(raw):raw;
    if(display===value) return;
    record[attr]={raw,display};
    source.set(node,record);
    if(attr) node.setAttribute(attr,display);
    else node.data=display;
  }
  const skip="script,style,textarea,[translate=no],.pf-id h2,.av,#whoName,#recent [data-acc],body[data-view=peers] td .hero";
  function apply(root){
    if(!root.isConnected || (root.nodeType===3?root.parentElement:root)?.closest?.(skip)) return;
    if(root.nodeType===1 || root.nodeType===3) visit(root);
  }
  function visit(node){
    if(node.nodeType===3) localize(node,null);
    else if(!node.matches(skip)){
      for(const a of attrs) if(node.hasAttribute(a)) localize(node,a);
      for(const child of node.childNodes) if(child.nodeType===1 || child.nodeType===3) visit(child);
    }
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes){
      if(change.type==="childList") change.addedNodes.forEach(apply);
      else if(change.type==="characterData") apply(change.target);
      else if(!change.target.closest(skip)) localize(change.target,change.attributeName);
    }
    observer.takeRecords();
  });
  function preferredLanguage(){
    const nav=window.navigator;
    const preferences=nav?.languages?.length ? nav.languages : [nav?.language];
    for(const tag of preferences){
      const base=String(tag).toLowerCase().split(/[-_]/)[0];
      if(base==="zh") return "zh-CN";
      if(base==="en") return "en";
    }
    return "en";
  }
  let mode="auto";
  try{
    const saved=localStorage.getItem("dota.language");
    if(saved==="en" || saved==="zh-CN") mode=saved;
  }catch{}
  function updateLanguage(){
    const lang=mode==="auto"?preferredLanguage():mode;
    // Preserve the language value consumed by existing review panels.
    picker.value=lang;
    for(const button of picker.querySelectorAll("[data-lang]")){
      const key=button.dataset.lang;
      button.setAttribute("aria-pressed",String(key==="auto"?mode==="auto":key===lang));
    }
    if(document.documentElement.lang===lang) return;
    observer.disconnect();
    document.documentElement.lang=lang;
    document.title=lang==="en"?"Dota 2 Tracker":"Dota 2 战绩追踪";
    visit(document.body);
    if(lang==="en") observer.observe(document.body,{
      subtree:true,childList:true,characterData:true,attributeFilter:attrs
    });
    picker.dispatchEvent(new Event("change"));
  }
  picker.addEventListener("click",event=>{
    const choice=event.target.closest("[data-lang]")?.dataset.lang;
    if(!choice) return;
    mode=choice;
    try{
      if(mode==="auto") localStorage.removeItem("dota.language");
      else localStorage.setItem("dota.language",mode);
    }catch{}
    updateLanguage();
  });
  window.addEventListener("languagechange",()=>{if(mode==="auto") updateLanguage();});
  updateLanguage();
})();
