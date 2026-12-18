function parseBanner(){
  const c = parseCounts(), n = S.rows.length;
  if(!n || (c.done + c.loading === n && !S.szErr)) return "";
  const fromSz = S.rows.filter(r => r.m && r.m.src === "stratz").length, fromRp = S.rows.filter(r => r.m && r.m.src === "replay").length;
  const srcLine = fromSz || fromRp ? `，其中 ${[fromSz ? fromSz + " 场来自 STRATZ" : "", fromRp ? fromRp + " 场来自本地录像" : ""].filter(Boolean).join("、")}` : "";
  const seg = [["done", "有详细数据", "#57c99f"], ["wait", "等待解析", "#62a8dc"], ["none", "未请求", "#4a6577"], ["expired", "录像过期", "#34505f"], ["bad", "解析失败", "#e5654e"]];
  return `<section class="pbn"><div class="pbn-h"><b>${c.done} / ${n} 场有详细数据${srcLine}</b>${c.wait ? `<span class="pbn-s">${c.wait} 场等待解析</span>` : ""}<span class="mist">${c.wait ? `${c.wait} 场等待 OpenDota 解析，完成后自动更新` : S.auto ? "" : "可在「设置」里打开自动请求解析"}</span></div>
    <div class="pbn-bar">${seg.map(([k, , col]) => c[k] ? `<i class="${k === "wait" ? "run" : ""}" style="width:${(c[k] / n * 100).toFixed(2)}%;background:${col}"></i>` : "").join("")}</div>
    <div class="vkey">${seg.map(([k, l, col]) => c[k] ? `<span><i style="background:${col}"></i>${l} ${c[k]}</span>` : "").join("")}</div>
    ${S.szErr ? `<p class="szerr">STRATZ 没能补充数据：${esc(S.szErr)}</p>` : ""}
    <details class="why"><summary>为什么有些比赛没有详细数据</summary><p>每分钟经济、对线这些数据要等 OpenDota 解析录像后才有。它不会主动解析大多数比赛，需要有人提交请求；解析排队通常要几分钟到一小时，录像大约两周后从 Valve 服务器删除，之后就无法再解析。也可以在「设置」里填 STRATZ token，或者在电脑上导入录像。</p></details></section>`;
}
function importHtml(){
  const jobs = S.imp;
  return `<section class="imp${jobs.length ? "" : " idle"}"><div class="imp-h"><b>导入录像</b><span>把 .dem 文件拖到页面上，或<button type="button" class="lnk" data-import="1">选择录像文件</button></span><span class="path">Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\replays</span></div>
    ${jobs.length ? `<div class="jobs">${jobs.map(j => `<div class="job st-${j.st}" data-imp="${j.id}"><span class="nm">${esc(j.name)}</span>${j.st === "run" || j.st === "wait" ? `<span class="pb"><i style="width:${j.pct}%"></i></span><span class="pc">${j.st === "wait" ? "排队中" : j.pct + "%"}</span>` : `<span class="msg">${esc(j.msg)}</span>`}</div>`).join("")}${jobs.some(j => j.st === "ok" || j.st === "err") ? '<button type="button" class="lnk" data-impclear="1">清除已完成</button>' : ""}</div>` : ""}
    <p>只在本机解析，不上传。</p></section>`;
}
function welcomeHtml(){
  return `<section class="welcome">${mapSvg({off:{c:VCOL.win, dir:1}, mid:{c:VCOL.draw, me:1}, safe:{c:VCOL.stomped, dir:-1}}, {big:1, intro:1, label:"示意图"})}
    <div><h2>每一路是赢是输，<br>一张图看清</h2>
    <p>输入你的 Steam 好友 ID，查看最近比赛里上中下三路的对线结果、你和对位在 10 到 20 分钟的经济经验差距，以及英雄、位置和队友的统计。</p>
    <p class="mist">好友 ID 在游戏内个人资料页可以找到，也可以直接粘贴 OpenDota、STRATZ 或 Dotabuff 的个人页链接，或者输入玩家名搜索。查询前请在游戏设置里打开「公开比赛数据」。</p></div></section>`;
}
function loadingHtml(){
  return `<div class="loading">${mapSvg({}, {big:1})}<p>正在读取玩家 ${esc(S.acc)} 的比赛</p></div>`;
}
