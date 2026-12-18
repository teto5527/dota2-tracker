function parseBanner(){
  const c = parseCounts(), n = S.rows.length;
  if(!n || (c.done + c.loading === n && !S.szErr)) return "";
  const fromSz = S.rows.filter(r => r.m && r.m.src === "stratz").length, fromRp = S.rows.filter(r => r.m && r.m.src === "replay").length;
  const sources = [fromSz && `STRATZ ${fromSz}`, fromRp && `本地录像 ${fromRp}`].filter(Boolean);
  const seg = [["done","已解析","var(--positive)"],["loading","读取中","#a2adbc"],["wait","排队","var(--info)"],["none","未请求","#4a6577"],["expired","可能过期","var(--ridge2)"],["bad","失败","var(--ember)"]];
  const active = seg.filter(([key])=>c[key]);
  return `<section class="pbn">
    <details class="parse-info" data-fold="parse">
      <summary><b>已解析 ${c.done}/${n}</b>${c.wait ? `<span class="queue-count">排队 ${c.wait}</span>` : ""}${c.bad ? `<span class="szerr">失败 ${c.bad}</span>` : ""}<span class="parse-toggle">解析详情</span></summary>
      <div class="vkey">${active.map(([k,l,col])=>`<span><i style="background:${col}"></i>${l} ${c[k]}</span>`).join("")}</div>
      ${sources.length ? `<p>补充来源 · ${sources.join(" · ")}</p>` : ""}
      <p>${c.wait ? "OpenDota 解析完成后自动更新，请保持页面打开。" : ""}${!S.auto ? "可在设置中开启自动请求解析。" : ""}录像通常保留约 ${REPLAY_DAYS} 天。缺少数据时，可在比赛页请求解析或导入录像，也可在设置中配置 STRATZ token。</p>
    </details>
    <div class="pbn-bar" aria-hidden="true">${active.map(([k,,col])=>`<i class="${k==="wait"?"run":""}" style="width:${(c[k]/n*100).toFixed(2)}%;background:${col}"></i>`).join("")}</div>
    ${S.szErr ? `<p class="szerr">STRATZ 没能补充数据：${esc(S.szErr)}</p>` : ""}
  </section>`;
}
function importHtml(){
  const jobs = S.imp;
  return `<section class="imp"><div class="imp-h">
    <button type="button" class="lnk" data-import="1">导入录像</button>
    <span class="mist">.dem · 仅本机解析</span>
    <details data-fold="import"><summary>录像在哪？</summary>
      <p>拖入 .dem 文件，或从 Steam 安装目录选择。录像不会上传。</p>
      <code class="path">steamapps/common/dota 2 beta/game/dota/replays</code>
    </details></div>
    ${jobs.length ? `<div class="jobs">${jobs.map(j => `<div class="job st-${j.st}" data-imp="${j.id}"><span class="nm">${esc(j.name)}</span>${j.st === "run" || j.st === "wait" ? `<span class="pb"><i style="width:${j.pct}%"></i></span><span class="pc">${j.st === "wait" ? "排队中" : j.pct + "%"}</span>` : `<span class="msg">${esc(j.msg)}</span>`}</div>`).join("")}${jobs.some(j => j.st === "ok" || j.st === "err") ? '<button type="button" class="lnk" data-impclear="1">清除已完成</button>' : ""}</div>` : ""}
    </section>`;
}
function welcomeHtml(){
  return `<section class="welcome">${mapSvg({off:{c:VCOL.win, dir:1}, mid:{c:VCOL.draw, me:1}, safe:{c:VCOL.stomped, dir:-1}}, {big:1, intro:1, label:"示意图"})}
    <div><h2>每一路是赢是输，<br>一张图看清</h2>
    <p>输入你的 Steam 好友 ID，查看最近比赛里上中下三路的对线结果、你和对位在 10 到 20 分钟的经济经验差距，以及英雄、位置和队友的统计。</p>
    <p class="mist">好友 ID 在游戏内个人资料页可以找到，也可以直接粘贴 OpenDota、STRATZ 或 Dotabuff 的个人页链接，或者输入玩家名搜索。查询前请在游戏设置里打开「公开比赛数据」。</p></div></section>`;
}
function loadingHtml(){
  return `<div class="loading" role="status"><p>正在读取玩家 ${esc(S.acc)} 的比赛…</p><div class="skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>`;
}
