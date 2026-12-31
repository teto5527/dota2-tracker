// 自动测试：用模拟的 OpenDota / STRATZ 接口跑一遍主要功能。
// 用法：cd tests && npm install && node test.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock.js'), 'utf8');
const HEROES = JSON.parse(PAGE.match(/const HEROES = (\{.*?\});/)[1]);
const SHORT = {}; for (const k in HEROES) SHORT[k] = HEROES[k][2];
const ANCHOR = '<script>\n"use strict";';

let failed = 0, passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (detail ? '：' + detail : '')); }
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// Wait for the mocked fetch queue to drain even on slower CI runners.
async function ready(p){
  const deadline=Date.now()+15000;
  do{
    await wait(100);
    if(/共 40 场/.test(p.text('#status'))) return;
  }while(Date.now()<deadline);
}
const { IDBFactory } = require('fake-indexeddb');
function open({ hash = '#123456789', stratz = null, szMode = 'ok', extra = '', idb = true, ls = null } = {}) {
  if (!PAGE.includes(ANCHOR)) throw new Error('找不到主脚本的位置');
  const html = PAGE.replace(ANCHOR, '<script>window.__HN=' + JSON.stringify(SHORT) + ';' + extra + MOCK + '</script>' + ANCHOR);
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://x.test/' + hash, pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w.navigator,'languages',{value:['zh-CN']});
      w.__szMode = szMode; w.scrollTo = () => {};
      if (idb) w.indexedDB = idb === true ? new IDBFactory() : idb;
      if (ls) for (const k in ls) w.localStorage.setItem(k, ls[k]);
      if (stratz) w.localStorage.setItem('d2t_stratz_v1', JSON.stringify({ token: stratz, use: true }));
    } });
  const w = dom.window, errs = [];
  w.addEventListener('error', e => errs.push(e.message));
  const d = w.document;
  return { w, d, errs,
    $: s => d.querySelector(s), $$: s => [...d.querySelectorAll(s)],
    text: s => (d.querySelector(s) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(),
    click: async (s, ms = 20) => { const el = d.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); await wait(ms); },
    broken: () => { const t = d.getElementById('out').textContent; const i = t.search(/NaN|undefined|\bnull\b|Infinity|\[object/); return i < 0 ? '' : t.slice(Math.max(0, i - 60), i + 20); } };
}

(async () => {
  console.log('基本流程');
  {
    const p = open();
    await ready(p);
    check('读取比赛列表', /共 40 场/.test(p.text('#status')), p.text('#status'));
    check('页面显示版本号', p.text('.verline').includes('v' + fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim()));
    {
      check('No standalone trends/MMR pane', !p.$$('.pane .ph h3').some(e => /^(走势|Trends|MMR trend)$/.test(e.textContent.trim())) && !p.$('.mmr-import'));
      check('Lane economic chart retained', p.$$('section.pane svg[aria-label]').some(e => e.getAttribute('aria-label').includes('经济差走势')));
    }
    check('概览小地图有沿路流动的能量和开场动画', p.$$('.mapwrap .map.big .flow').length >= 2 && !!p.$('.mapwrap .map.big .pulse'));
    check('大数字滚动结束后显示实际值', /^\d+%$/.test(p.text('.pf-stat b')) && p.text('.pf-stat b') === Math.round(p.w.eval('S.rows.filter(r => r.win).length / S.rows.length * 100')) + '%', p.text('.pf-stat b'));
    {
      const k = p.w.eval('keySwing([0,200,400,300,500,600,700,800,900,1000,-500,-2000,-3500,-4000,-4200,-4300,-4300,-4500,-4600,-4600], false)');
      check('找出整场经济被拉开最多的一段', k && k.a >= 8 && k.a <= 10 && k.b >= 13 && k.b <= 18 && k.flips === 1, JSON.stringify(k));
      check('变化太小时不标出关键时段', p.w.eval('keySwing([0,100,200,300,200,100,0,100,200,300,400], true)') === null);
    }
    {
      check('均势不评价', p.w.eval('laneGoldTrend({verdict:"draw",diff:-112}, {})') === null);
      p.w.__gs = p.w.eval('JSON.stringify(gapStats(filtered().filter(r => r.an), 10))'); console.log('    （劣势局：' + p.w.__gs + '）');
    }
    {
      const gi = p.w.eval(`(() => { const rs = S.rows.filter(r => ghostOf(r)); if(!rs.length) return null; const r = rs[0], g = ghostOf(r), me = r.an.me;
        const same = S.rows.filter(x => x !== r && x.m && x.hero === r.hero).length;
        return {n:rs.length, label:g.label, refN:g.n, same, pace:paceAt(r, 10), want:me.g[10] / g.g[10] - 1, med:median([3, 1, 2]), med2:median([4, 1, 3, 2])}; })()`);
      console.log('    （幽灵配速：' + JSON.stringify(gi) + '）');
      check('幽灵配速：有参照的比赛能算出和平时的差距', gi && gi.n > 5 && Math.abs(gi.pace - gi.want) < 1e-9 && gi.med === 2 && gi.med2 === 2.5, JSON.stringify(gi));
      const pi = p.w.eval(`(() => { const rec = overviewMatches(S.rows).filter(r => r.an).map(r => paceAt(r, 10)).filter(v => v != null); const md = median(rec); const it = insights(S.rows).find(o => /比平时/.test(o.h)); return {n:rec.length, md, h:it && it.h}; })()`);
      check('最近前期发育比平时慢时要点里会提示', pi.n < 6 || Math.abs(pi.md) < .07 || pi.h === (pi.md < 0 ? '最近前期发育比平时慢' : '最近前期发育比平时快'), JSON.stringify(pi));
      const tg = p.w.eval(`(() => { const d = document.createElement('div'); d.innerHTML = S.rows.slice(0, 40).map(r => cardHtml(r)).join(''); return [...d.querySelectorAll('.tag.pace')].map(e => e.textContent); })()`);
      check('卡片上标出比平时快或慢', tg.length > 0 && tg.every(t => /^比平时[快慢] \d+%$/.test(t)), JSON.stringify(tg.slice(0, 3)));
      check('同英雄不到 3 场时改用同位置做参照', gi && (gi.same >= 3 ? /平时的/.test(gi.label) : /号位/.test(gi.label)), gi && gi.label);
    }
    {
      // 状态：一次连打、连输之后、正在上头
      check('概览有「状态」：一次连打的第几把', !!p.$('section.state') && /第 1 把/.test(p.text('section.state')) && /平时胜率 \d+%/.test(p.text('section.state')), p.$('section.state') && p.text('section.state').slice(0, 60));
      const st = p.w.eval(`(() => {
        const keep = S.rows, keepX = S.tiltX, now = Math.floor(Date.now() / 1000), rows = []; let id = 1;
        const add = (start, wins) => wins.forEach((w, i) => rows.push({id:id++, start:start + i * 2400, dur:2100, win:w, an:null}));
        for(let d = 12; d >= 1; d--) add(now - d * 86400, d % 2 ? [false, false, false] : [true, true, true]);
        add(now - 3 * 2400 - 1200, [true, false, false]);
        S.rows = rows.slice().reverse(); S.tiltX = null;
        const ss = sessions(S.rows), sd = stateData(S.rows), t = tiltNow(), h1 = tiltHtml(), si = stateInsight(S.rows);
        S.tiltX = t && t.id; const h2 = tiltHtml();
        S.rows[0].start -= 4 * 3600; const late = tiltNow();
        S.rows = keep; S.tiltX = keepX;
        return {nS:ss.length, L2:[sd.L2.n, sd.L2.w], base:sd.base, t:t && t.h, h1:/刚刚连输 2 把/.test(h1), h2, si:si && si.h, late};
      })()`);
      console.log('    （状态：' + JSON.stringify(st) + '）');
      check('间隔不到 1 小时算同一次连打', st.nS === 13, st.nS);
      check('连输两把之后的胜率按同一次连打里的前两把算', st.L2[0] === 6 && st.L2[1] === 0, JSON.stringify(st.L2));
      check('刚连输两把、以往这时打得差会提醒歇一会儿', st.t === '刚刚连输 2 把' && st.h1, st.t);
      check('点「知道了」后不再提醒这一把', st.h2 === '', st.h2);
      check('隔了 2 小时以上不提醒', st.late === null, JSON.stringify(st.late));
      check('要点里提示连输两把后容易上头', st.si === '连输两把后容易上头', st.si);
    }
    check('经济领先 600、经验落后 620 判为均势', p.w.eval('verdict(mixPct(600 / 4600, -620 / 5200, 9800))') === 'draw' && p.w.eval('verdict(mixPct(1200 / 5000, 400 / 5000, 1))') === 'win');
    check('没有经验数据时只看经济', p.w.eval('verdict(mixPct(0.12, NaN, 0))') === 'win');
    p.w.__ins = p.w.eval('recentCauses(filtered()).map(o => o.h + "｜" + o.d.replace(/<[^>]+>/g, ""))');
    console.log('    （输赢原因：' + p.w.__ins.join(' ／ ') + '）');
    { const cx = p.w.eval('(() => { const o = recentCauses(filtered()); return o.ctx; })()'), want = p.w.eval('filtered().slice(0,25).filter(r=>r.an && r.m.winnerKnown!==false).length');
      check('输赢原因只看最近 25 场中有详细数据的比赛', cx && cx.n === want && cx.w + cx.l === cx.n, JSON.stringify(cx) + ' / ' + want); }
    {
      const bars = p.$$('.ribbon i'), oldest = p.w.eval('S.rows.slice(0, 20).pop()'), newest = p.w.eval('S.rows[0]');
      check('最近 20 场从左到右，右边最新', bars.length === 20 && bars[19].title.startsWith(p.w.eval('hname(S.rows[0].hero)')) && bars[0].title.startsWith(p.w.eval('hname(S.rows[19].hero)')) && /最近 20 场/.test(p.text('.pf-form')), bars.length && bars[19].title);
    }
    check('概览有要点（1 到 6 条）', p.$$('.ins-i').length >= 1 && p.$$('.ins-i').length <= 6 && !/undefined|NaN/.test(p.text('.ins')), p.text('.ins').slice(0, 80));
    check('时间点按钮为 10 分钟 / 20 分钟 / 全局', p.$$('.seg button').map(b => b.textContent).join('|') === '10 分钟|20 分钟|全局');
    for (const T of ['10', '20', '99']) {
      await p.click(`[data-t="${T}"]`);
      for (const tab of ['overview', 'matches', 'heroes', 'pos', 'lane', 'peers']) {
        await p.click(`[data-tab="${tab}"]`);
        const b = p.broken(); check(`T=${T} ${tab} 页没有异常数值`, !b, b);
        if(tab==='heroes'){
          await p.click(`[data-t="${T}"]`);
          const want=T==='10'?['h','n','lh','gold','xp','og','lg','sc','last']:T==='20'?['h','n','kda','r','gold','xp','og','sc','last']:['h','n','w','kda','r','gpm','xpm','og','lg','sc','last'];
          check(`T=${T} hero columns match selected snapshot`, p.$$('[data-sort^="heroes|"]').map(e=>e.dataset.sort.split('|')[1]).join(',')===want.join(','));
        }
      }
      await p.click('[data-tab="matches"]');
      await p.click(`[data-t="${T}"]`);
      if(T !== '99'){
        check(`T=${T} card shows selected snapshot`, p.$$('.mr').every(c=>c.querySelector('.minute-stats') && c.querySelector('.mr-kda small')?.textContent===T+' 分钟 K/D/A'));
        check(`T=${T} card KDA uses selected time`, p.$$('.mr[data-id]').every(c=>{
          const expected=p.w.eval(`(() => {const r=S.rows.find(r=>String(r.id)===${JSON.stringify(c.dataset.id)});const x=minuteStats(r,S.T);return [x.k,x.d,x.a].map(fmt).join('/')})()`);
          return c.querySelector('.mr-kda .k')?.textContent===expected;
        }));
      }else check('Full match cards retain final stats', !p.$('.minute-stats'));
      await p.click('.mr[tabindex]');
      for (const t of ['lane', 'board', 'curve']) {
        await p.click(`[data-dtab$="|${t}"]`);
        const b = p.broken(); check(`T=${T} 详情 ${t} 没有异常数值`, !b, b);
        if (t === 'lane' && T !== 99) {
          const gd = p.$('.gapd'), expected = p.w.eval('myGap(S.rows.find(r => String(r.id) === document.querySelector(".mr.open").dataset.id), S.T)');
          check(`T=${T} 仅在有实际经济变化时展示`, !!gd===!!expected && (!gd || /经济差/.test(gd.textContent)));
        }
        if (t === 'lane') {
          check('详情不再显示表现页', !p.$('[data-dtab$="|perf"]'));
          check('只在全局显示双方评分', p.$$('.duel-rating').length === (T==='99'?10:0));
        }
        if (t === 'curve' && p.w.eval('(() => { const r = S.rows.find(r => String(r.id) === document.querySelector(".mr.open").dataset.id); return !!(r && ghostOf(r)); })()')) {
          check(`T=${T} 曲线页有和平时的你比`, !!p.$('.duo.ghost svg') && /参照：/.test(p.text('.duo.ghost')) && !/undefined|NaN/.test(p.text('.duo.ghost')), p.text('.duo.ghost').slice(0, 60));
        }
        if (t === 'curve') {
          check(`T=${T} 曲线页有我和对位`, !!p.$('.duo') && p.$$('.duo svg.chart').length >= 1, p.text('.duo').slice(0, 60));
          const want = p.w.eval(`(() => { let tot = [0, 0]; S.rows.filter(r => r.m && r.an && r.an.opp).forEach(r => { const me = r.an.me, n = Math.min(TMAX, Math.min(me.g.length, r.an.opp.g.length) - 1); tot[0] += killsAt(me, n); tot[1] += deathsAt(r.m, me, n) || 0; }); return tot; })()`);
          const row = p.$('.mr.open'), mid = row && row.dataset.id;
          const r = p.w.eval(`(() => { const r = S.rows.find(r => r.m && r.an && r.an.opp && String(r.id) === ${JSON.stringify(String(mid))}) || null; if(!r) return null; const me = r.an.me, n = Math.min(TMAX, Math.min(me.g.length, r.an.opp.g.length) - 1); return [killsAt(me, n), deathsAt(r.m, me, n)]; })()`);
          if (r) check(`T=${T} 时间轴上我的击杀和阵亡数正确`, p.$$('.kr.me .kd').length === r[0] && p.$$('.kr.me .kx').length === r[1], JSON.stringify([r, p.$$('.kr.me .kd').length, p.$$('.kr.me .kx').length]));
          const tip = p.$('[data-tip]');
          if (tip) { tip.click(); await wait(10); check(`T=${T} 点时间轴标记显示说明`, p.text('.kcap') === tip.dataset.tip, p.text('.kcap')); }
        }
      }
      const pairs = p.w.eval('S.rows.filter(r => r.an && r.an.opp).map(r => [r.an.me.lane, r.an.opp.lane, r.an.me.pos, r.an.opp.pos])');
      if (T === '10') check('10 分钟：对位都在同一路', pairs.length > 0 && pairs.every(x => x[0] === x[1]));
      else check(`T=${T}：对位都是同一号位`, pairs.length > 0 && pairs.every(x => x[2] === x[3]));
      const open_ = p.$('.mr.open'); if (open_) open_.click();
    }
    await p.click('[data-t="10"]');
    await p.click('[data-tab="matches"]');
    const sel = p.$('[data-f="lane"]'); sel.value = 'good'; sel.dispatchEvent(new p.w.Event('change', { bubbles: true })); await wait(20);
    const good = p.w.eval('S.rows.filter(r => r.an && (r.an.v === "stomp" || r.an.v === "win")).length');
    check('对线占优筛选数量正确', p.$$('.mr').length === good, `${p.$$('.mr').length} vs ${good}`);
    await p.click('[data-reset]');
    check('比赛列表先显示 30 场', p.$$('.mr').length === 30, p.$$('.mr').length);
    check('比赛卡片不推算额外补刀或阵亡', p.$$('.gapl').every(e => /经济差/.test(e.textContent) && !/再补|少死/.test(e.textContent)));
    check('比赛卡片显示战况', p.$$('.mr-why').length > 0 && p.$$('.mr-why').every(e => /^战况/.test(e.textContent) && !/undefined|NaN/.test(e.textContent)), p.$$('.mr-why').length);
    {
      const rows = p.$$('.vsl').filter(v => v.querySelector('.tug i') && v.querySelector('.vn b'));
      const ok = rows.every(v => { const t = v.querySelector('.vn b').textContent.trim(), c = v.querySelector('.tug i').className; return t.startsWith('+') ? c === 'pos' : t.startsWith('−') || t.startsWith('-') ? c === 'neg' : true; });
      check('对位条：领先为绿色向左，落后为红色向右，和数字正负一致', rows.length > 5 && ok, rows.length);
    }
    const days = p.w.eval('new Set(filtered().slice(0, 30).map(r => dayKey(r.start))).size');
    check('比赛按天分组并显示当天胜负', p.$$('.dayh').length === days && /\d+ 胜 \d+ 负/.test(p.text('.dayh')), p.$$('.dayh').length + ' / ' + days);
    await p.click('[data-more]');
    check('点「再显示」后显示全部 40 场', p.$$('.mr').length === 40 && !p.$('[data-more]'), p.$$('.mr').length);
    await p.click('[data-ftoggle]');
    check('筛选按钮可以展开筛选栏', p.$('.filters').classList.contains('open'));
    await p.click('[data-ftoggle]');
    await p.click('[data-tab="heroes"]');
    const before = p.text('table.t tbody tr');
    await p.click('[data-sort="heroes|w"]');
    check('英雄表可以排序', p.text('table.t tbody tr') !== before);
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('解析队列');
  {
    const p = open();
    await wait(2500);
    const posts = p.w.__calls.filter(c => c.startsWith('POST')).length;
    check('自动提交解析请求', posts > 0, posts);
    const before = p.w.eval('S.rows.filter(r => r.m).length');
    for (let i = 0; i < 3; i++) { p.w.eval('Object.values(PQ).forEach(q => { if(!q.st) q.next = 0 }); pollParses()'); await wait(300); }
    const after = p.w.eval('S.rows.filter(r => r.m).length');
    check('解析完成后自动补上数据', after > before, `${before} → ${after}`);
    check('被拒绝的请求标为失败', p.w.eval('S.rows.some(r => parseState(r) === "refused")'));
    check('过期比赛不自动提交', p.w.eval('S.rows.some(r => parseState(r) === "expired")'));
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('选人助手');
  {
    const p = open();
    await wait(2800);
    await p.click('[data-tab="draft"]');
    check('有选人页签，列出常遇到的英雄', !!p.$('.draft') && p.$$('.dk-quick [data-dpick]').length >= 8 && !p.$('.seg'), p.$$('.dk-quick [data-dpick]').length);
    const target = p.$('.dk-quick [data-dpick]'), tid = target.dataset.dpick, tname = target.textContent.trim();
    const inp = p.$('#dsearch'); inp.value = tname.slice(0, 2); inp.dispatchEvent(new p.w.Event('input', { bubbles: true })); await wait(10);
    check('输入英雄名可以搜到', p.$$('#dres [data-dpick]').some(b => b.dataset.dpick === tid), p.text('#dres').slice(0, 60));
    p.$$('#dres [data-dpick]').find(b => b.dataset.dpick === tid).click(); await wait(20);
    check('选中后出现在已选里，并给出建议和对比表', p.$$('.dchip [data-drm]').length === 1 && !!p.$('.dadv .ins-i') && p.$$('table tbody tr').length === 1 && !p.broken(), p.text('.dadv').slice(0, 80));
    p.w.eval('heroMatch')(1, 'am') ; check('英文缩写也能搜（am = Anti-Mage）', p.w.eval('heroMatch(1, "am") && heroMatch(1, "敌法")'));
    for (let i = 0; i < 6; i++) { const b = p.$('.dk-quick [data-dpick]'); if (!b) break; b.click(); await wait(10); }
    check('最多选 5 个，选满后不再显示搜索框', p.$$('.dchip [data-drm]').length === 5 && !p.$('#dsearch'), p.$$('.dchip [data-drm]').length);
    check('5 个英雄都有对比行，没有异常数值', p.$$('table tbody tr').length === 5 && !p.broken() && !/undefined|NaN/.test(p.text('.draft') + p.text('.dadv')), p.broken());
    await p.click('[data-drm]');
    check('可以移除单个英雄', p.$$('.dchip [data-drm]').length === 4);
    check('已选的英雄会记住', JSON.parse(p.w.localStorage.getItem('d2t_draft_v1')).length === 4);
    await p.click('[data-dclear]');
    check('可以清空', p.$$('.dchip [data-drm]').length === 0 && !p.$('.dadv'));
    check('网址记住选人页签', p.w.location.hash === '#123456789/draft', p.w.location.hash);
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('网址');
  {
    const p = open({ hash: '#123456789/lane/20' });
    await ready(p);
    check('网址里的页签和时间点会被打开', p.w.eval('S.tab') === 'lane' && p.w.eval('S.T') === 20 && p.$('[data-tab="lane"]').className.includes('on'), p.w.eval('S.tab + " " + S.T'));
    await p.click('[data-tab="heroes"]'); await p.click('[data-t="99"]');
    check('切换后网址同步更新', p.w.location.hash === '#123456789/heroes/all', p.w.location.hash);
    await p.click('[data-tab="overview"]'); await p.click('[data-t="10"]');
    check('默认画面的网址只有好友 ID', p.w.location.hash === '#123456789', p.w.location.hash);
    p.w.location.hash = '#123456789/pos/20'; await wait(60);
    check('在地址栏改 # 后面的内容，页面跟着切换', p.w.eval('S.tab') === 'pos' && p.w.eval('S.T') === 20 && p.$('[data-tab="pos"]').className.includes('on'), p.w.eval('S.tab + " " + S.T'));
  }

  console.log('按名字搜索');
  {
    const p = open({ hash: '' });
    await wait(200);
    p.$('#acc').value = '测试';
    p.$('#form').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await wait(300);
    check('输入名字时搜索玩家', p.$$('.srch-i').length === 2 && /找到 2 个玩家/.test(p.text('#status')), p.text('#status'));
    check('搜索结果按最近比赛排序', p.$('.srch-i').dataset.acc === '123456789');
    check('搜索结果里的名字被转义', p.$('.srch-i .nm').textContent === '测试玩家<i>' && !p.$('.srch-i .nm i'));
    await p.click('.srch-i'); await ready(p);
    check('查过的玩家出现在「最近查看」', p.$$('#recent .rc').length === 1 && p.text('#recent .rc') === '测试玩家<i>', p.text('#recent'));
    check('点搜索结果查看这个玩家', /共 40 场/.test(p.text('#status')) && p.$('#acc').value === '123456789', p.text('#status'));
    p.$('#acc').value = '无人';
    p.$('#form').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await wait(300);
    check('没有结果时给出建议', /没有找到/.test(p.text('#status')) && p.$('#status').className === 'err');
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('少触发限流');
  {
    const p = open();
    await wait(2800);
    const st = p.w.eval('RL.stamps.slice()');
    let gapOk = true, winOk = true;
    for (let i = 1; i < st.length; i++) if (st[i] - st[i - 1] < 1049) gapOk = false;
    for (let i = 0; i < st.length; i++) if (st.filter(t => t >= st[i] && t < st[i] + 60000).length > 55) winOk = false;
    check('请求间隔不少于 1 秒', st.length > 20 && gapOk, st.length);
    check('任意一分钟内不超过 55 次', winOk);
    const calls0 = p.w.__calls.length;
    p.w.eval('Object.values(PQ).forEach(q => { if(!q.st) q.next = 0 }); pollParses()'); await wait(300);
    const pc = p.w.__calls.slice(calls0);
    check('等待解析的比赛用一次列表请求检查', pc.filter(c => /\/players\/\d+\/matches/.test(c)).length === 1 && pc.filter(c => /\/matches\/\d+$/.test(c)).length <= p.w.eval('Object.keys(PQ).length'), pc.join(' | '));
    p.w.__remMin = 1;
    await p.w.eval('api("/heroes")'); await p.w.eval('api("/heroes")');
    const s2 = p.w.eval('RL.stamps.slice(-2)'), first = p.w.eval('RL.stamps[0]');
    check('服务器提示本分钟快用完时自动等到下一分钟', s2[1] >= first + 60000, JSON.stringify([s2, first]));
    await p.click('#form details summary');
    check('设置里显示今天的请求次数和剩余次数', /今天已向 OpenDota 发出 \d+ 次请求，服务器显示今天还剩 [\d,]+ 次/.test(p.text('#usageinfo')), p.text('#usageinfo'));
    const snap = p.w.localStorage.getItem('d2t_last_list_v1'), peers = p.w.localStorage.getItem('d2t_peers_v1');
    const q = open({ ls: { d2t_last_list_v1: snap, d2t_peers_v1: peers } });
    await wait(1500);
    const qc = q.w.__calls.filter(c => c.startsWith('GET'));
    check('半小时内再次打开不重复请求资料、胜负和队友', !qc.some(c => /\/players\/123456789(\/wl|\/peers)?(\?|$)/.test(c)) && qc.some(c => /\/players\/123456789\/matches/.test(c)), qc.slice(0, 4).join(' | '));
    check('使用缓存的资料也能正常显示', q.text('.prof').includes('测试玩家') && /812 胜/.test(q.text('.prof')));
    const z = open({ ls: { d2t_usage_v1: JSON.stringify({ d: p.w.eval('today()'), n: 2000, remDay: 0 }) } });
    await wait(300);
    check('今天额度用完时给出明确提示', /用完/.test(z.text('#status')), z.text('#status'));
    check('没有脚本错误', [p, q, z].every(x => !x.errs.length), [p, q, z].flatMap(x => x.errs).join('; '));
  }

  console.log('STRATZ');
  {
    const p = open({ stratz: 'TOKEN' });
    await wait(300);
    await p.click('#sztest', 100);
    check('测试连接成功', p.$('#szres').className === 'ok', p.text('#szres'));
    await ready(p);
    check('补充了 STRATZ 数据', p.w.eval('S.rows.filter(r => r.m && r.m.src === "stratz").length') > 0);
    await p.click('[data-tab="matches"]');
    // Source badge is deliberately hidden in full-match mode; select opening view.
    await p.click('[data-t="10"]');
    check('Rank shows on match cards from summary without Steam login', p.$$('.match-rank[data-rank-source="average"]').some(e => e.dataset.rank === '73'));
    check('比赛行标出 STRATZ 来源', p.$$('.tag.src').some(e => e.textContent === 'STRATZ'));
    check('不支持的字段会自动退回', p.w.__sz.lhErr === 1, p.w.__sz.lhErr);
    const card = p.$$('.mr').find(c => c.querySelector('.tag.src'));
    if(card) card.click(); await wait(30);
    check('STRATZ 比赛详情没有异常数值', !!card && !p.broken(), p.broken());
    check('Compact switch is off in card mode', p.$('[data-density]').getAttribute('aria-checked')==='false');
    await p.click('[data-density]');
    check('Compact switch is on in list mode', p.$('[data-density]').getAttribute('aria-checked')==='true' && !!p.$('.density-track'));
    check('Compact list renders public rank medal', p.$$('.compact-game .match-rank[data-rank-source="average"]').some(e=>e.dataset.rank==='73'));
    check('Compact list displays final match ratings even in opening view', p.$$('.compact-game .compact-score .sc').some(e=>/^\d+\.\d$/.test(e.textContent)));
    check('Compact list shows score placeholders for every row', p.$$('.compact-game .compact-score').length === p.$$('.compact-game').length);
    check('Compact columns reserve award and rank slots even when empty', p.$$('.compact-main').length>0 && p.$$('.compact-main').every(c=>c.querySelector('.compact-award-slot') && c.querySelector('.compact-score') && c.querySelector('.compact-result') && c.querySelector('.compact-rank')));
    await p.click('[data-density]');
    check('Compact switch returns to off', p.$('[data-density]').getAttribute('aria-checked')==='false');
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }
  {
    const p = open({ stratz: 'TOKEN', szMode: '403' });
    await ready(p);
    check('STRATZ 拒绝时在进度条里说明原因', /STRATZ 没能补充数据/.test(p.text('.pbn')));
  }

  console.log('离线与新版本');
  {
    const ver = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    check('sw.js 写入了当前版本号', sw.includes('"' + ver + '"') && !sw.includes('__VERSION__'));
    const p = open();
    await ready(p);
    check('查询成功后保存比赛列表', !!p.w.localStorage.getItem('d2t_last_list_v1'));
    p.w.__offline = true;
    p.w.eval('run()'); await wait(300);
    check('断网时显示上次保存的比赛', /连不上网络/.test(p.text('#status')) && p.w.eval('S.rows.length') === 40, p.text('#status'));
    check('断网提示不是错误样式', p.$('#status').className !== 'err');
    await p.click('[data-tab="matches"]');
    check('断网时比赛列表可以浏览', p.$$('.mr').length === 30 && !p.broken(), p.broken());
    p.w.__offline = false;
    p.w.dispatchEvent(new p.w.Event('online')); await wait(2500);
    check('网络恢复后自动更新', /共 40 场/.test(p.text('#status')), p.text('#status'));
    p.w.__ver = ver; await p.w.eval('checkVersion(true)'); await wait(20);
    check('版本相同时不提示更新', !p.$('#upd'));
    p.w.__ver = '99.0.0'; await p.w.eval('checkVersion(true)'); await wait(20);
    check('有新版本时提示刷新', !!p.$('#upd') && /v99\.0\.0/.test(p.text('#upd')), p.text('#upd'));
    await p.click('#updx');
    check('更新提示可以关闭', !p.$('#upd'));
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('分享');
  {
    const p = open();
    await wait(2800);
    let clip = '', blob = '', name = '';
    Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async t => { clip = t; } }, configurable: true });
    p.w.Blob = class { constructor(parts) { blob = parts.join(''); } };
    p.w.URL.createObjectURL = () => 'blob:x'; p.w.URL.revokeObjectURL = () => {};
    p.w.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    await p.click('[data-tab="matches"]');
    await p.click('.mr[tabindex]');
    let label = '';
    const obs = new p.w.MutationObserver(() => { const b = p.$('[data-copy]'); if (b && b.textContent === '已复制') label = '已复制'; });
    obs.observe(p.d.getElementById('out'), { subtree: true, childList: true, characterData: true });
    await p.click('[data-copy]', 30); obs.disconnect();
    const id = p.$('[data-copy]').dataset.copy;
    check('复制战报', clip.includes('比赛 ' + id) && clip.includes('我：') && clip.includes('五个位置 全场') && !/undefined|NaN|null/.test(clip), clip.split('\n')[0]);
    check('复制后按钮提示「已复制」', label === '已复制');
    await p.click('[data-t="10"]');
    await p.click('[data-copy]', 30);
    check('复制战报', clip.includes('比赛 ' + id) && clip.includes('我：') && clip.includes('三路 10 分钟') && !/undefined|NaN|null/.test(clip), clip.split('\n')[0]);
    await p.click('[data-t="20"]');
    await wait(1900);
    await p.click('[data-copy]', 30);
    check('20 分钟的战报按位置比较', clip.includes('五个位置 20 分钟') && !/undefined|NaN|null/.test(clip), clip);
    p.w.HTMLCanvasElement.prototype.getContext = () => null;
    await p.click('[data-poster]', 60);
    await p.click('[data-card]', 60);
    check('个人战绩海报在不支持画布时同样给出说明', /不支持生成图片/.test(p.text('#status')) && p.text('[data-card]') === '生成战绩海报');
    check('不支持画布时说明无法生成海报', /不支持生成图片/.test(p.text('#status')) && p.text('[data-poster]') === '生成海报' && !p.$('#poster'), p.text('#status'));
    await p.click('[data-csv]');
    const lines = blob.replace(/^\uFEFF/, '').split('\r\n'), cols = lines[0].split(',').length;
    check('导出 CSV：表头加 40 场', blob.startsWith('\uFEFF') && lines.length === 41, lines.length);
    check('CSV 每行列数一致、没有异常值', lines.every(l => l.split(',').length === cols) && !/undefined|NaN|null/.test(blob), cols);
    check('CSV 文件名合规', /^dota2-matches-123456789-\d{8}\.csv$/.test(name), name);
    await p.click('[data-f="res"]').catch(() => {});
    const sel = p.$('[data-f="res"]'); sel.value = sel.options[1].value; sel.dispatchEvent(new p.w.Event('change', { bubbles: true })); await wait(20);
    await p.click('[data-csv]');
    check('CSV 只导出筛选后的比赛', blob.split('\r\n').length - 1 === p.w.eval('filtered().length') && p.w.eval('filtered().length') < 40, blob.split('\r\n').length - 1);
    check('没有脚本错误', p.errs.length === 0, p.errs.join('; '));
  }

  console.log('本机存储');
  {
    const f = new IDBFactory();
    const p = open({ idb: f });
    await ready(p); await p.w.eval('saveCache()');
    const n = p.w.eval('Object.keys(cache).length');
    check('比赛缓存存进 IndexedDB', p.w.eval('!!idb') && p.w.eval('idbSaved.size') === n && n > 0, n);
    check('IndexedDB 模式下不再占用 localStorage', !p.w.localStorage.getItem('d2t_matches_v3'));
    const dump = p.w.eval('JSON.stringify(cache)');
    const p2 = open({ idb: f, hash: '' });
    await wait(300);
    check('重新打开页面后缓存还在', p2.w.eval('Object.keys(cache).length') === n, p2.w.eval('Object.keys(cache).length'));
    const p3 = open({ hash: '', ls: { d2t_matches_v3: dump } });
    await wait(300);
    check('旧版本 localStorage 缓存自动搬到 IndexedDB', p3.w.eval('Object.keys(cache).length') === n && p3.w.eval('idbSaved.size') === n && !p3.w.localStorage.getItem('d2t_matches_v3'));
    const snap = p.w.localStorage.getItem('d2t_last_list_v1');
    const p5 = open({ idb: f, ls: { d2t_last_list_v1: snap }, extra: 'window.__listDelay = 400;' });
    await wait(150);
    check('再次打开时先显示上次的列表', p5.w.eval('S.rows.length') === 40 && /先显示上次/.test(p5.text('#status')), p5.text('#status'));
    await ready(p5);
    check('联网结果回来后正常更新', /共 40 场/.test(p5.text('#status')) && !p5.broken(), p5.text('#status'));
    const p4 = open({ idb: false });
    await ready(p4);
    check('没有 IndexedDB 时退回 localStorage', !p4.w.eval('idb') && !!p4.w.localStorage.getItem('d2t_matches_v3') && /共 40 场/.test(p4.text('#status')));
    await p4.click('#form details summary');
    check('退回时设置里说明容量较小', /最多保留 400 场/.test(p4.text('#cacheinfo')), p4.text('#cacheinfo'));
    check('没有脚本错误', [p, p2, p3, p4, p5].every(x => !x.errs.length), [p, p2, p3, p4, p5].flatMap(x => x.errs).join('; '));
  }

  console.log('备份与换设备');
  {
    const p = open({ stratz: 'SECRET-TOKEN' });
    await wait(2800);
    let blob = '', name = '';
    p.w.Blob = class { constructor(parts) { blob = parts.join(''); } };
    p.w.URL.createObjectURL = () => 'blob:x'; p.w.URL.revokeObjectURL = () => {};
    p.w.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    p.w.eval('exportData()');
    const data = JSON.parse(blob || '{}');
    const nCache = p.w.eval('Object.keys(cache).length');
    check('导出备份包含所有缓存的比赛', data.app === 'dota2-tracker' && Object.keys(data.matches || {}).length === nCache && nCache > 0, nCache);
    check('备份文件名合规', /^dota2-tracker-backup-\d{8}\.json$/.test(name), name);
    check('备份不包含 STRATZ token', !blob.includes('SECRET-TOKEN'));
    await p.click('#form details summary');
    check('设置里显示缓存数量', /已缓存 \d+ 场/.test(p.text('#cacheinfo')), p.text('#cacheinfo'));

    const q = open({ hash: '' });
    await wait(200);
    q.w.__offline = true;
    await q.w.eval('importData')({ text: async () => blob });
    await wait(300);
    check('新设备导入后不联网也能看到比赛', q.w.eval('S.rows.length') === 40 && q.w.eval('S.rows.filter(r => r.m).length') === nCache, q.text('#status'));
    check('导入后提示导入了多少场', /导入了 \d+ 场/.test(q.text('#status')), q.text('#status'));
    await q.click('[data-tab="matches"]');
    check('导入的数据可以正常显示', !q.broken() && q.$$('.mr').length === 30, q.broken());
    await q.w.eval('importData')({ text: async () => blob });
    check('重复导入不会重复添加', /导入了 0 场/.test(q.text('#status')), q.text('#status'));
    await q.w.eval('importData')({ text: async () => '{"x":1}' });
    check('拒绝不是备份的文件', /不是本工具导出的备份/.test(q.text('#status')) && q.$('#status').className === 'err');
    q.w.confirm = () => true; q.w.__offline = false;
    q.w.eval('clearData()');
    check('清除缓存', q.w.eval('Object.keys(cache).length') === 0 && !q.w.localStorage.getItem('d2t_matches_v3') && !q.w.localStorage.getItem('d2t_last_list_v1'));
    await ready(q);
    check('清除后重新联网读取', /共 40 场/.test(q.text('#status')), q.text('#status'));
    check('没有脚本错误', p.errs.length === 0 && q.errs.length === 0, p.errs.concat(q.errs).join('; '));
  }

  console.log(`\n${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
