# Dota2 Tracker

[Dota2 Tracker — Live App](https://teto5527.github.io/dota2-tracker/)

A browser-based Dota 2 match review tool. Enter a public Steam account ID to explore match history, average match ranks, hero and role statistics, and phase-by-phase comparisons. Role-aware Performance, Tempo and Liability scores help explain individual contributions and team outcomes.

Data comes from [OpenDota](https://www.opendota.com), optional [STRATZ](https://stratz.com) integration, and local `.dem` replay parsing. The app runs on GitHub Pages; no Steam login is required. Data coverage varies by source, and missing evidence is not treated as fact.

**Development:** `python tools/build.py` to build; `cd tests && npm ci && npm test` to test. See [Changelog](CHANGELOG.md) and [Calibration](tools/calibration/README.md) for details.

---

## 中文

[打开 Dota2 Tracker](https://teto5527.github.io/dota2-tracker/)

一款基于浏览器的 Dota 2 赛后复盘工具。输入公开的 Steam 账号 ID，即可查看比赛记录、对局段位、英雄与位置统计，以及分阶段的对线和对位表现。根据各位置职责计算表现分、节奏分和责任分，帮助理解个人贡献及比赛胜负。

数据来自 OpenDota、可选的 STRATZ API 及本地 `.dem` 录像解析。无需登录 Steam，数据不足时不会虚构结论。

**开发：** 使用 `python tools/build.py` 构建，`cd tests && npm ci && npm test` 运行测试。详见[更新日志](CHANGELOG.md)和[评分校准文档](tools/calibration/README.md)。

**Credits / 致谢：** [@deademx/dota2](https://github.com/Igor-Losev/deadem) (MIT), [dotaconstants](https://github.com/odota/dotaconstants) (MIT).
