# Dota 2 战绩追踪

在浏览器里查看自己的 Dota 2 比赛：三路对线结果、和对位的经济经验差距、10 分钟 / 20 分钟 / 全局表现，以及英雄、位置和队友统计。

网址：https://teto5527.github.io/dota2-tracker/ ，输入 Steam 好友 ID 即可使用。手机上可以用浏览器的「添加到主屏幕」，之后像应用一样打开，没网时也能看上次的数据。

## 功能

- 三路对线和五个位置对位：10 分钟按分路比较（如优势路 1、5 号位对劣势路 3、4 号位），20 分钟和全局按位置比较（1 号位对 1 号位）。
- 比赛详情：对线、计分板、曲线（含我和对位前 20 分钟的经济、经验、正补差和击杀阵亡时间轴）、同英雄百分位表现。
- 概览：三路或五个位置汇总、我和对位的场均差距、滚动胜率和对线占优率走势。
- 英雄、位置、对线、队友统计，可按英雄、位置、胜负、分路筛选。
- 没解析的比赛：自动请求 OpenDota 解析并在后台等待，可选用 STRATZ 补充，也可以导入自己电脑上的录像在浏览器里解析。
- 生成单场战报海报图片，复制或分享文字战报，比赛列表导出 CSV。
- 本机数据备份与导入，可以把电脑上解析的录像数据带到手机上。


## 数据来源

- 比赛数据来自 [OpenDota](https://www.opendota.com) 公开接口。
- 可选：[STRATZ](https://stratz.com) API（需要自己的 token）。
- 可选：导入本地 `.dem` 录像，在浏览器里解析，不会上传。

所有设置、token 和缓存只保存在各自的浏览器里，这个页面不收集任何数据。

## 使用的开源项目

- [@deademx/dota2](https://github.com/Igor-Losev/deadem)（MIT）：浏览器内录像解析
- [dotaconstants](https://github.com/odota/dotaconstants)（MIT）：英雄与物品数据

## 开发

- 页面源码在 `src/template.html`，英雄和物品常量在 `src/consts.json`。
- 构建：`python3 tools/build.py`，生成根目录的 `index.html` 和离线缓存脚本 `sw.js`（GitHub Pages 直接使用这两个文件，源码是 `src/sw.js`）。
- 测试：`cd tests && npm install && node test.js`；录像解析测试：`node tests/replay.js 录像.dem`。
- 发布新版本：修改 `VERSION`，在 `CHANGELOG.md` 写明改动，然后运行 `tools/release.sh "改动说明"`：它会构建、跑完整测试，全部通过才提交并推送到 `main`。
