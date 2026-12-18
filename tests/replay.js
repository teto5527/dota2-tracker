// 用真实录像测试浏览器里的解析代码（在 Node 里运行同一段 worker 代码）。
// 用法：node tests/replay.js 路径/比赛编号.dem   需要 Node 20 以上
const fs = require('fs');
const path = require('path');
const dota2 = require('../vendor/deadem-dota2.min.js');
const tpl = fs.readFileSync(path.join(__dirname, '../src/replay/import.js'), 'utf8');
let src = tpl.slice(tpl.indexOf('const WORKER_JS = `') + 'const WORKER_JS = `'.length);
src = src.slice(0, src.indexOf('`;\nlet demoWorker')).replace('${ROLE_MAX}', '35');
globalThis.self = { deadem: { dota2 }, postMessage() {} };
const parseDemo = new Function(src + '\nreturn parseDemo;')();
(async () => {
  const file = process.argv[2];
  if (!file) { console.log('用法：node tests/replay.js 录像.dem'); process.exit(0); }
  const t0 = Date.now();
  const res = await parseDemo(await fs.openAsBlob(file), () => {});
  const ok = [
    ['读到比赛编号', !!res.matchId],
    ['十名玩家', res.players.length === 10],
    ['每人都有 10 分钟经济', res.players.every(p => p.g[10] > 0)],
    ['每人都有 10 分钟经验', res.players.every(p => p.x[10] > 0)],
    ['读到击杀记录', res.kills.length > 0],
    ['至少 8 人识别出分路', res.players.filter(p => { const c = p.pos; const t = c.top + c.mid + c.bot + c.jng; return t && Math.max(c.top, c.mid, c.bot) / t >= .4; }).length >= 8]
  ];
  console.log(`比赛 ${res.matchId}，用时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒，时长 ${Math.round(res.dur / 60)} 分钟，击杀 ${res.kills.length}`);
  ok.forEach(([n, v]) => console.log((v ? '  ✓ ' : '  ✗ ') + n));
  process.exit(ok.every(x => x[1]) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
