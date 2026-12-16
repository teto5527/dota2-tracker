# Dota 2 战绩追踪

在浏览器里查看自己的 Dota 2 比赛：三路对线结果、和对位的经济经验差距、10 分钟 / 20 分钟 / 全局表现，以及英雄、位置和队友统计。

打开网页，输入 Steam 好友 ID 即可使用。手机上可以用浏览器的「添加到主屏幕」。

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
- 发布新版本：修改 `VERSION`，在 `CHANGELOG.md` 写明改动，构建、测试后推送到 `main`。
