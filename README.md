# Dota 2 战绩追踪

在浏览器里查看自己的 Dota 2 比赛：三路对线结果、和对位的经济经验差距、10 分钟 / 20 分钟 / 全局表现，以及英雄、位置和队友统计。

网址：https://teto5527.github.io/dota2-tracker/ ，输入 Steam 好友 ID 即可使用。手机上可以用浏览器的「添加到主屏幕」，之后像应用一样打开，没网时也能看上次的数据。

## 功能

- 三路对线和五个位置对位：10 分钟按分路比较（如优势路 1、5 号位对劣势路 3、4 号位），20 分钟和全局按位置比较（1 号位对 1 号位）。
- 比赛详情：对线、计分板、曲线（含我和对位前 20 分钟的经济、经验、正补差和击杀阵亡时间轴）、同英雄百分位表现。
- 对线结果综合经济和经验判定（两项领先比例取平均）。
- 概览：要点（强项、弱项，以及最近输赢是哪一路被打爆、哪个位置带走了节奏、通常在什么时段被拉开）、三路或五个位置汇总、我和对位的场均差距、滚动胜率和对线占优率走势。
- 战况摘要展示实际对线结果与位置经济差。曲线标记显著经济波动，缺失记录处断开。
- 和平时的你比：每一局的经济曲线和你同英雄（或同位置）平时的中位数对比，卡片上标出比平时快或慢多少。
- 状态：一次连打的第几把、连输两把之后、凌晨开的比赛各自的胜率；刚连输两把、以往这时容易输时提醒歇一会儿。
- 10 分钟对线按同路 1↔3、2↔2、4↔5 配对。仅在对线劣势且经济落后、5 至 10 分钟经济差变化至少 300 时展示变化。
- 选人助手：点对面亮出的英雄，按你自己的对线记录建议走哪一路、避开谁、用什么英雄。
- 英雄、位置、对线、队友统计，可按英雄、位置、胜负、分路筛选。
- 没解析的比赛：自动请求 OpenDota 解析并在后台等待，可选用 STRATZ 补充，也可以导入自己电脑上的录像在浏览器里解析。
- 生成单场战报海报图片，复制或分享文字战报，比赛列表导出 CSV。
- 本机数据备份与导入，可以把电脑上解析的录像数据带到手机上。
- 可以按玩家名搜索；最近查看的玩家一键切换；网址记住页签和时间点，方便收藏和分享。
- 手机优先：底部弹出的设置面板、下划收起导航、表格首列固定、主屏幕应用支持离线和下拉更新。


## 数据来源

- 比赛数据来自 [OpenDota](https://www.opendota.com) 公开接口。
- 可选：[STRATZ](https://stratz.com) API（需要自己的 token）。
- 可选：导入本地 `.dem` 录像，在浏览器里解析，不会上传。

所有设置、token 和缓存只保存在各自的浏览器里，这个页面不收集任何数据。

## 使用的开源项目

- [@deademx/dota2](https://github.com/Igor-Losev/deadem)（MIT）：浏览器内录像解析
- [dotaconstants](https://github.com/odota/dotaconstants)（MIT）：英雄与物品数据

## 开发

- 页面布局和样式在 `src/template.html`，英雄和物品常量在 `src/consts.json`。
- 构建：`python3 tools/build.py`，生成根目录的 `index.html` 和离线缓存脚本 `sw.js`（GitHub Pages 直接使用这两个文件，源码是 `src/sw.js`）。
- 测试：`cd tests && npm install && npm test`；录像解析测试：`node tests/replay.js 录像.dem`。
- 发布新版本：修改 `VERSION`，在 `CHANGELOG.md` 写明改动，然后运行 `tools/release.sh "改动说明"`：它会构建、跑完整测试，全部通过才提交并推送到 `main`。

### 源码与验证

`src/template.html` 中的 include 顺序决定脚本加载顺序。构建后仍为单页，脚本共享作用域。使用 Python 3.10+ 和 Node.js 20+。

- `core` 放配置、共享状态和通用函数，`app` 负责初始化、查询和解析队列。
- `api` 和 `replay` 处理外部数据，`storage` 管理持久化和备份。
- `domain` 计算单局表现，`analytics` 负责跨局分析，`ui` 负责页面、事件和导出。
- `node --test tests/domain.js tests/regression.js` 可离线执行。修改源码后运行 `python3 tools/build.py` 再执行完整测试。

10、20 分钟的经济比较要求双方有对应分钟的样本。经验不完整时只比较经济。全局经济统一取 Net Worth，缺失时不参与经济对比。

### 数据流和兼容性

`api/` 请求数据，`replay/` 负责录像解码。三个 `adapters/` 分别转换 OpenDota、STRATZ 和 Replay。统一入口 `canonicalMatch` 生成 schemaVersion 1，保留旧备份字段。比赛包含来源 src、比赛编号 id、时长 dur（秒）、阵营胜负 rw 和 players。玩家以 slot 区分，天辉 0–4，夜魇 128–132。g、x、lht、dnt 以分钟为下标，依次表示来源经济、累计经验、累计补刀和反补。缺失采样用 null，未提供序列用空数组。nw 专指最终净资产。

旧缓存按需转换，旧备份导入时重新推断位置。来源明确给出的角色存为 declaredPosition，推断结果存为 pos。重复标注只作为倾向。算法枚举每队最多 120 种组合，匹配分路加 50，补刀和经济按第 10 分钟的队内相对排名分别赋予 32、12 的权重。低置信度表示存在得分接近的备选位置，不能解释为准确率。

`app/matches.js` 注入当前账号、分钟和胜负阈值。`analyseMatch(row, {minute, accountId, rules: {win, stomp}})` 只读取标准化数据，阈值单位为百分数。修改 DOM 和文案时优先查看 `ui/`，样式顺序由模板中的 `styles/` 引用决定。

### 本地录像交战细节

重新导入 .dem 后，可按阶段查看技能、物品、可识别的英雄目标和 TP 记录。技能与物品的使用事件不代表命中。TP 卷轴使用后 2–8 秒内，若每秒采样保持存活且唯一一次位移至少 2200 单位，记录位移后的附近人数和随后 15 秒内的击杀与助攻。未匹配不代表传送被打断。

交战片段使用阵亡前的最后存活位置。双方至少各三人在 2000 范围内，12 秒内有另一名英雄在 2500 范围内死亡时，截取首次阵亡前 5 秒至后 15 秒。片段归入首次阵亡所在阶段，保留窗口内最近距离和统计变化。位置轨迹留在本地 Worker，仅保存摘要。此信息与 OpenDota 团战分开展示，不因距离、TP 或技能记录额外扣分。

### STRATZ 扩展数据

设置中的「测试连接」尝试通过 GraphQL Introspection 识别支持的扩展字段。服务端关闭 Introspection 时仍可查询。批量请求只对字段校验错误重试，先移除被拒字段，再退回基础查询。鉴权和限流失败直接返回。仅在启用 STRATZ 且有 Token 时，打开仍未解析的旧 STRATZ 复盘会尝试更新当前场次。

逐分钟伤害、治疗、补刀和经验按增量累计，遇到缺失采样停止累计。净资产保留原始曲线，升级时间转换为整分钟等级。击杀、死亡和助攻日志需与终局数量一致。Gank 助攻还要求与队友击杀、敌方英雄和同秒死亡记录匹配。字段可用性取决于服务端 Schema 和实际比赛记录。

### 多来源复盘

导入录像时合并已缓存的同场数据。在线打开缺少 OpenDota 明细的录像或 STRATZ 复盘时，仅补取当前比赛。合并要求比赛编号相同、双方各十条玩家记录一一匹配、已知胜方一致，且已知时长相差不超过五秒。账号冲突或英雄身份不明确时跳过合并。

录像保留分路、行为和阶段记录。可核对的终局统计优先使用 OpenDota，STRATZ 的净资产不会补入累计收入。通过来源标记、逐分钟补值记录和原始差异值追踪选择，旧缓存只能追溯到已有来源。复盘中的「数据来源」列出终局字段覆盖和差异，不把差异本身计入评分。

### 视野、叠野与装备

复盘按阶段展示侦查及岗哨守卫的放置和反眼次数，开局前的眼位计入首段。反眼使用同一眼位的放置和消失记录，并核对敌方英雄。括号内是眼位被反时的存活时长。明细与全局计数不一致时，保留可核实事件，阶段次数显示为「—」。

叠野按营地累计值计算阶段增量。全局另列堆叠野怪数量及眩晕时长。神符日志将智慧符单列。装备展示常见关键装备和终局持有装备的购买或合成记录，时间不能证明装备已送达或已使用。

### 团战与关键目标

复盘按团战结束时间归入阶段。展开单场可查看十人伤害、治疗、死亡、买活、经济和经验变化，以及有记录的技能与物品使用。经济差变化等于己方五人的经济变化之和减去对方五人的变化之和。缺少任一玩家的数据时对应差值显示为「—」。团战区间可能重叠，不跨场累计。

时间线还标记一血、Roshan、不朽盾和建筑损失。建筑标注所属方。全局对位详情按英雄展示伤害去向、承伤来源和技能目标。目标统计排除自伤、友军伤害及无法唯一定位的英雄，仍可能包含幻象。D2 数据仅用于复盘，不增加评分项。

### OpenDota 阶段数据

复盘的「对位详情」显示阶段净资产变化、英雄与建筑伤害、治疗量和死亡经济损失。净资产变化包含初始资产的扣除，允许负值，独立于 GPM。末段治疗截至最后一个整分钟，终局治疗单独读取，避免混用两种统计口径。

阶段助攻使用与终局计数一致的日志。只有时间与目标能唯一匹配队友击杀的助攻才参与 Gank 判定。旧缓存仅在打开对应复盘时尝试补取，不批量刷新。

### 位置职责评分

比赛列表、计分板、复盘、统计和导出共用全局职责表现分。下文算法按百分制计算，表现分及其加减项在页面换算为十分制。节奏与责任仍为百分制，对位分单独按十分制计算。缺少评分时显示「—」，不使用同英雄百分位补分。胜负已知时，队内五人均有评分且第一名无并列才标记 MVP 或败方 MVP。

`src/analytics/roles.js` 处理五个位置的职责、同路收益、中单失控、责任判定和称号。所有分数均为启发式指标，未用胜负训练或校准。

| 位置 | 表现分权重 | 阶段相对权重（0–10 / 10–20 / 20–35 / 35+） |
| --- | --- | --- |
| 1 | 发育 45、英雄伤害转化 20、建筑伤害转化 15、生存 10、参战 10 | 15 / 20 / 30 / 35 |
| 2 | 发育 20、节奏 25、Gank 20、限制对位 20、生存 10、参战 5 | 25 / 40 / 20 / 15 |
| 3 | 限制对方一号位 30、发育 15、参战 35、推进 10、生存 10 | 30 / 30 / 25 / 15 |
| 4 | 同路表现或游走取高 40、参战 40、伤害转化 10、生存 10 | 30 / 35 / 20 / 15 |
| 5 | 保护一号位 35、同路表现 20、参战 25、伤害转化 10、生存 10 | 40 / 25 / 20 / 15 |

缺少指标时仅在可用指标间分配权重。实际同路有额外共享奖励，上限约 19 分。全局最多 60% 来自分阶段表现，按有效时长权重折算，其他部分使用整场表现。20 分钟后没有可靠快照的阶段不计，部分终场数据由每分钟平均值估算。新比赛保留至第 35 分钟的时间序列，旧缓存不补造数据。

责任分综合职责缺口、对位差距、持续性和风险，分别占 35、25、20、20 分。中单失控额外加重最多 40 分，有反制证据时减轻。仅在符合位置条件、至少 70 分且领先其他候选至少 8 分时显示唯一背锅位。辅助在 10–20 分钟不单独评为背锅位。现有数据不能可靠判断救人、先手、视野或实际胜负责任。

中期独立检查失控。对手中单至少 5 杀、至多 1 死、至少 3 次可比较的 Gank 参与、阶段节奏领先至少 40 分且本人至少死亡 3 次时，即使对线接近也会进入责任评估。反制和个人恢复仍可减免。战场主宰综合实际英雄伤害、建筑伤害、节奏、转化和表现。20 分钟后落后至少 3000 经济时，击杀、击杀中期领跑者及连续击杀贡献最多 12 分。按击杀前的整分钟快照判断，缺少记录不推算。

录像导入会核对死亡通知与个人击杀计数。有多余击杀归属时，只保留能与计数增长窗口明确匹配的归属。死亡仍计入死亡者记录。旧录像缓存需要重新导入源文件才能获得新事件。

中路对线明显落后、前十分钟被对位击杀至少两次且对位在中期领跑时，持续项为 10 分。若对位全局领跑且 20 分钟后至少再获两杀，则计 20 分。与前期领跑路径不叠加。

一号位从第 20 分钟起，至少 5 个整分钟落后 3000 经济且占有效采样一半以上时，全局发育、英雄伤害、推塔、生存、参战权重调整为 30/30/15/10/15。全队建筑伤害不超过对方两成时，推塔降为 5，参战升至 25。建筑伤害只能间接反映推进机会。

### 真实样本回归

`tests/fixtures/9147168490.json` 为去除账号、昵称和物品的录像解析样本，用于核对未归属死亡、中路连续压制和逆风核心评分。

`tests/fixtures/9147270603.json` 保留匿名化对局统计和击杀事件，验证中期失控、逆风贡献和分段结算。

`tests/fixtures/9151153252.json` 是从 https://api.opendota.com/api/matches/9151153252 提取的公开比赛字段，仅保留计算所需的比赛、时间序列和英雄事件，不包含玩家账号、昵称或聊天。比赛编号仍可用于查找公开原始记录。

10–20 分钟中单反制按双方击杀、双方都有的助攻及可比的 Gank 参与加权计算，减免上限 20 分。连续领跑只计入持续项，前两段 10 分，三榜领跑且 20 分钟后至少再拿 2 杀才计 20 分。死亡来源按英雄事件交叉核对，相关性只用于有限减免，不直接将责任转给中单。高参战、低阵亡的辅助可获得 4–8 分协作奖励。这些阈值尚未跨样本校准。

### 界面样式

- 在 `src/styles/tokens.css` 维护颜色、文字层级、间距、圆角和面板边框。正负差值同时使用符号和颜色，金色强调最佳数据，紫色标识逆风贡献。
- 通用状态和交互样式见 `src/styles/components.css`。在 `src/ui/components.js` 中使用 `metricHelp` 添加指标说明，每个视图使用唯一的提示 ID。
- 英雄图加载失败时使用英文缩写。位置徽章使用 `.pos-badge`，避免给表示正差值的 `.pos` 条形图添加宽度。
- 修改后运行 `python tools/build.py`，检查窄屏、键盘焦点、触屏和减少动画模式。

## 复盘

比赛按时间倒序排列。「上一场」查看更早的比赛，「下一场」查看更新的比赛。概览要点按当前筛选的败局统计各位置队友背锅和敌方全局节奏掌控场次，排除本人及疑似背锅，两个类别可以重合。

选择比赛后，按 0–10、10–20、20–35、35 分钟以后或全局切换。点击荣誉标签可以展开对应玩家的对位明细，查看双方数据与责任分的加减项。

经济曲线以己方为正。移动鼠标、触摸曲线或用方向键逐分钟查看，点击关键节点可以定位到对应分钟。缺失的经济数据会留空。比分优先采用数据源记录，缺少正式比分时会标明按对方死亡数估算。

### 全局复盘

复盘页的四项结论使用同一场比赛的全局和分阶段数据。展开可查看依据，点击英雄可定位全局对位。

- 胜负关键优先说明有持续领跑证据的中路失衡。否则检查胜方经济差在连续 5 分钟内改善至少 2,000、期末领先至少 1,500 的区间，选取净增最多的一段。这是复盘线索，无法单独证明胜负原因。
- 胜方关键贡献按职责表现评选，排除主要责任人，要求至少 65 分且单独领先。胜负未知时仅比较个人表现。
- 主要责任沿用全局责任判定。获胜不会清除前中期责任，数据不确定时单独标注。
- 个人作用根据查询玩家的职责及同路、参战、输出、推进、逆风击杀等记录展示。切换查询玩家不会改变评分。

### 比赛记录不完整时

- 打开复盘页时，仅为当前选中的 OpenDota 比赛检查 10、20、35 分钟记录。缺失时自动补取一次，可手动重试。已有分钟数据优先保留，不覆盖本地录像或 STRATZ 数据。
- 长局无法按 35 分钟拆分后半场时，优先使用 20 分钟至终局的实际差值。合并窗口不参与全局分阶段加权，也不推算缺失的助攻。
- 分段数据无法支持十人排名时，保留基础统计。未解析比赛先展示个人战绩，取得十名玩家的终局数据后再展示记分板，仍可请求解析或导入录像。

### 终局事件归因

OpenDota 记录可用时，以下终局证据优先于前中期的经济变化。经济曲线采用累计经济差，不等同于终局净资产差。

- 三路六座兵营已全部失守、双四塔被拆至少 5 分钟，且败方最后一个整分钟累计经济领先至少 5,000。展示兵营、四塔与遗迹失守时间。
- 最后 10 分钟内败方曾领先至少 5,000，最后两分钟内 30 秒内至少三名不同英雄被击杀，双四塔和遗迹相继失守。展示阵亡及推进时间。
- 若有明确的买活后摧毁遗迹或同一人拆除双四塔记录，单独标识终局关键贡献。保留全局评分，不根据终局事件直接指定责任人。
- 断线至少 5 分钟时记录阵容影响，弃赛标记来自数据源。没有重连记录时只统计至比赛结束，不推测离线原因。

### 三号位发育与战斗贡献

检查 15–30 分钟，遇任一三号位长时间断线则提前截止，至少观察 10 分钟。要求至少七成整分钟队伍领先 2,000，15 分钟本人经济达到对手九成，随后每分钟至少 4 刀且比对方多 2 刀。对手须至少 5 杀、领先 4 杀、至少 2 次 Gank 击杀，并直接击杀本人。还需至少两场本人阵亡、对手存活且伤害更高的团战，期间本人团战总伤害不超过对手的 75%。有可核实的助攻时，若本人参与击杀达到对手击杀数则不触发。断线本身不加分，保留后期反制减免和原有候选人门槛。

### 本地录像的参与与资源复盘（1.39）

重新导入 .dem 后，复盘页在全局评价中展示时间点。旧缓存和只有 API 数据的对局不补推行为。每 5 秒采样，以下阈值用于筛选可复查的片段，不判断玩家意图。

- 兵线：前 15 分钟，辅助与同一核心近距离同线且身旁无敌人，至少 8 个收兵采样段，跨度至少 4 分钟，获得至少 350 兵线经济且不低于该核心对应记录的 80%。调整 10 分。
- 野区：7–30 分钟，较低资源优先级的玩家进入核心已在获得野怪经济的野点，双方仍在附近。至少 3 次、间隔至少 45 秒、累计至少 150 野怪经济。调整 7 分。位置可信度低时两类资源记录均不扣分。
- 眼位：己方半区空野点中心附近有可归属的己方眼，跨刷新时点且未观察到刷新。至少 2 次才展示，至少 2 个眼和 3 次未刷新才调整 6 分。野点范围为估计，无法排除其他阻挡单位。
- 团战：第 20 分钟起检查过去 30 秒。至少双方各 3 人交战、己方至少 2 人阵亡，玩家全程存活且远离战场、有打钱收入、无击杀助攻和英雄或建筑伤害。事件间隔至少 90 秒，排除已知断线时段。2 次展示，其他位置 3 次调整 10 分。一号位按下文 R18 的独立窗口判断。
- 同类只计一次，合计最多 20 分，从全局表现扣除并加入责任分。仍需达到原有门槛才能入选背锅位，因上述异常入选时标记为疑似。

### 推进贡献（1.40）

重新解析本地录像后，按秒记录建筑伤害增量。敌方存活 5 / 4 / 3 / 2 / 1 / 0 人时分别计入 130% / 90% / 45% / 20% / 10% / 5%。相邻采样间阵亡、复活、数据中断或缺失的部分保留原值。旧录像缓存及只有赛后统计的比赛沿用原算法。

原始建筑伤害用于战报和团队推进机会评估。个人推进转化和战场评分保留原始团队基准，按个人的伤害时机调整，避免全队一起拆塔时抵消折扣。中单和辅助没有常规推塔权重，敌方五人存活时打出至少 2,000 建筑伤害，每满 1,000 点加 1 分，最多 5 分。存活人数衡量潜在防守能力，无法单独证明是分推、正面推进或无人回防。

### Rating v3 (1.49.0)

Run `node tests/rating-baseline.js` to compare six fixtures with the frozen v1.48.0 results. Scores use 0–100 internally and 0–10 for display.

- Mid initiative accounts for 50% of the base. A kill counts as 0.7 and an assist as 0.35. A confirmed Gank upgrades either to 1. The response reaches half credit at 1.5 weighted actions per ten minutes.
- Position 5 uses one lane term (40%). Shared lane credit is capped at 8 points. Teamwork plus siege adds at most 10, inactivity plus conduct deducts at most 25.
- Missing terms are excluded and remaining weights normalized. Survival alone cannot produce a base. Missing assists exclude initiative. Missing K/D or GPM/XPM still prevents a ten-player tempo comparison.
- `rateMatch` exposes per-term weights, phase scores, adjustments and conflicts. Coverage measures available weight, not accuracy. The UI rounds each displayed value separately.

### Rating v4 (1.50.0)

At full time, positions 4 and 5 use the stronger of damage efficiency and observed support utility within their existing 10% and 15% output weights. Low-confidence assignments keep damage efficiency. Utility averages the two strongest distinct positive signals, excluding conflicting values. Initial 100-point targets per 30 minutes are 60 stun seconds, 5,000 healing, six observer dewards or six camp stacks. Targets scale with duration with a 20-minute floor. These are heuristic thresholds. The support fixture supplements two frozen matches without changing the original baseline.

### Rating v5 (1.51.0)

Core fight efficiency compares team damage share with economic share at the minute a fight begins. Equal shares score 5/10, capped at 10 per fight before averaging. Require at least three observed fights after 20 minutes, three active players per side and 2,000 team damage. Skip overlapping repeats, recorded absences and incomplete team inputs. For position 1 only, move five percentage points from full-match damage to this metric when both are available. Positions 2 and 3 see it for context. No attendance penalty applies.

### Rating v6 (1.52.0)

After minute 10, a single death in a fight with at least two more enemy deaths than allied deaths can reduce the full-game survival deduction. Require three allied contributors, 2,000 team damage and either 10% personal damage share or 500 healing. Exclude overlapping windows, known absences and inconsistent death totals. Discount half a death per qualifying exchange, capped at 25% of deaths. Actual KDA, phase inputs and tempo remain unchanged. The exchange is an observed team result, not an inference of intent.

### Rating v7 (1.53.0)

Tempo keeps its 35-point combat budget. Use the greater of kills and 75% of confirmed Gank takedowns, capped at the higher of the leading kill count and three kills per ten minutes. The existing death adjustment still applies. The separate 20-point Gank term counts confirmed kills and assists equally. When cross-lane kills cannot be compared across all ten players, combat falls back to kills. Contradictory assist logs are excluded. The 0.75 factor is an initial heuristic.

### Rating v8 (1.54.0)

New replay imports sample living teammates within 2,200 units of a side-lane core every five seconds from 0:30 to 10:00. With at least 180 seconds of valid lane samples, a same-lane support receives the full positive lane adjustment at 50% proximity, scaled linearly below that threshold. This affects the above-neutral portion of lane performance and shared credit only. Proximity cannot establish intent. Older recordings need reimporting for this evidence. Missing snapshots preserve the previous evaluation.

### Rating v9 (1.55.0)

New replay imports pair direct hero damage with same-second side-lane positions in minutes 0–10. Require unique hero identities and at least 480 seconds of complete position samples. Exclude illusions and friendly damage. These figures cover observed lane exchanges only. Old imports and API records without this evidence retain earlier scoring.

- For positions 1 and 3, compare support output (45%), damage to opposing cores (35%) and damage absorbed by supports (20%) across five two-minute intervals. The ten-minute farm expectation uses the larger of the trading adjustment (up to 20%) and the existing outnumbered adjustment.
- For positions 4 and 5, adjust the lane component by −20 to +15 points out of 100. Reward absorbing damage only alongside return damage with at most two deaths. Early healing or three assists prevent a trading deduction. Low exchanges while nearby under repeated core pressure can remove shared credit. This does not establish intent.
- These initial thresholds are heuristic. Reimport the original replay to populate lane damage data.

### Rating v10 (1.56.0)

New replay imports detect target-specific opening disables and low-health heals. Require a recorded stun of at least 0.5 seconds after four seconds without observed hero damage or a stun on the target. Another teammate must damage that target within four seconds and the team must kill it within eight. Credit one opener per side per ten seconds. This identifies an opening on a target, not necessarily the first move of an entire teamfight.

A low-health heal must restore at least 100 HP to another ally at 300 HP or below within three seconds of enemy damage. Require ten subsequent seconds of survival with a complete death log. Early plays involving the lane core can protect a support from the trading deduction. For supports with reliable positions, each qualifying opener or heal earns 0.2 points. Follow-up stuns with teammate damage and a kill within four seconds earn 0.1. Each target death counts once per player. Total credit is capped at 0.8, taking the higher of this and the existing teamwork bonus. Missing event logs preserve previous scores.

### Lane access (1.57.0)

New replay imports split direct lane-creep kills into two-minute buckets. The core log must reconcile with the 10-minute scoreboard. A partial opponent log is a lower bound. For a lane death, show sampled support proximity within 2,200 units and the time from the first recorded incoming hero damage in the preceding eight seconds to the first observed damage or stun against those attackers. This descriptive evidence does not imply a missed save or assign an automatic penalty.

### Rating v11 (1.58.0)

New replay imports track side-lane bursts from 0:30 through 9:45, requiring at least 250 direct enemy hero damage within five seconds. Observe the next 15 seconds without overlapping episodes. Show retaliation, disables of recorded attackers, healing, survival and subsequent wave kills. A response is observed through five seconds after the threshold or death, whichever comes first. The paired support can offset up to three points of an existing trading deduction per surviving episode with a disable of at least 0.5s or healing of at least 100, capped at five points out of 100. Unknown death coverage, low-confidence roles and missing logs earn no relief. No additional deduction applies for a missing response or a death. These observations do not establish whether a save was possible.

### Rating v12 (1.59.0)

Replay imports sample live lane positions every second from 0:30 to 10:00. With at least 480 complete position samples, a kill or linked assist can override the victim's usual lane if a hit or stun against that target occurred on the same lane within six seconds and the player stayed there through the kill. Unlocated events retain lane-based estimation. The breakdown separates these sources.

After 30 observed seconds on the paired core's lane, show visits to other lanes lasting at least 15 continuous seconds or containing a verified takedown. Show the core's concurrent home-lane last hits and sampled outnumbered time where available. A visit without a verified kill or assist incurs no penalty. It may have created space, provided vision or covered another lane.

### Rating v13 (1.60.0)

Support lane credit is capped at 2/100. Teamwork, stacks and siege share a 3/100 cap. Position 4 has no additional participation or setup bonus. Its role path uses the strongest of lane performance, proactive plays and control/rescue evidence. Participation is takedowns divided by (team kills + 1), with a maximum weight of 25% even when damage is missing. Position 5 uses the stronger of play and participation credit. Confirmed support stack counts earn 0.25/100 per camp for the first four and 0.10/100 thereafter, capped at 1.5/100 within the remaining budget after teamwork and siege. This full-match credit never unlocks utility or assumes realized income.

Through minute 10, Ganks measure rotations. Afterwards, replay combat contacts within 12 seconds of each kill define the group connected to that victim. Pickoffs need two attackers and a single opposing hero. A fight needs at least three on each side. The scoring side's early disable with prompt teammate follow-up can earn initiation credit once per 12 seconds. Teamfight kills keep their normal kill credit but receive no pickoff bonus. With no replay contact graph, isolated kills with linked assists and complete kill logs outside recorded fights are estimates. Unclassified takedowns get no extra Gank credit. Side-lane victim counts remain distinct evidence in mid/offlane liability analysis.

### v1.61.0 — Position 4 control evidence

Control competes with lane and rotation in the role path. Replay samples group converted disables into 12-second windows and require complete death logs. Additional kills require a linked takedown. As of v1.62, fresh replay parses retain the participants of connected post-lane encounters. Allied deaths with disjoint participant sets are excluded. Missing links retain the conservative team-wide fallback. Additional takedowns are matched by victim and timestamp. Confirmed teamfight openers receive 1.25 control units versus 1 for an ordinary setup and 0.75 for follow-up control. When no such windows are available, aggregate stun time, healing, damage share and logged spell use can indicate sustained contribution but cannot identify an initiator.
Above 75/100 control impact, up to 15 percentage points shift from output to the role path and the phase blend drops from at most 60% to 20%. Participation keeps its 25% weight. These are heuristic weights.
The three -od fixtures are reduced OpenDota match responses without player identities.

### v1.63.0 — Key fights and post-heal participation

For position 4, a confirmed replay teamfight from minute 20 qualifies when the controlled victim is a core, the exchange is positive, and the team was at least 3,000 gold behind before contact or the player participated in multiple kills in the window. The extra control unit replaces the usual 0.75 multi-kill premium. It is not a direct rating point.

A recorded low-HP heal counts as 1.5 play units instead of 1 when a core survives ten seconds and a kill or assist within that interval matches an enemy death. Position 4 uses these units in the control path. Position 5 still awards only whole units under the existing cap. The evidence shows subsequent participation, not that the heal was necessary for survival.

### v1.64.0 — Core fight efficiency

With at least three eligible fights after minute 20, transfer 10, 6 and 3 percentage points respectively from carry damage, mid initiative and offlane participation to fight efficiency when the original metric is available. Use the latest pre-fight minute sample for all five teammates, preferring net worth and falling back to cumulative income for the entire team. Missing both series excludes that fight. A damage share matching the player's resource share scores 50/100. Where core assignments and death counts are complete, a gap of two or more distinct dead cores weights that fight 1.5 times on both teams. The winner receives no automatic bonus.

### v1.65.0 — R18 一号位团战期间打钱

只使用录像已验证的远离团战打钱记录。战前同位置净资产领先至少 1,500 且达到对手净资产的 10%，同时己方经济落后不足 3,000 才继续判断。以 30 秒交战区间向外取整到整分钟，并向后延长两分钟。只有窗口内英雄伤害不足 1,000 且建筑伤害不足 500 才纳入。重叠区间不重复计算，排除已知断线、数据缺失和低可信位置。第二次起每个独立窗口扣表现 0.3 分，封顶 0.8 分，替代原缺团次数扣分。该指标无法证明主观意图或判断当时是否具备传送条件。

### v1.66.0 — R19 中单行动与团队收益

全局评分检查前 30 分钟的对线游走、抓人、开雾击杀和录像确认的开团。行动后 60 秒内拿塔或肉山记一次团队收益，优先于经济变化。没有目标记录时，若距下一整分钟至少 15 秒且该分钟己方经济差改善至少 1,000，按半权重计算。该分钟可以包含行动前的收益，不能据此认定个人因果贡献。

同一 60 秒窗口只记一次。非明确核心目标和推测抓人分别乘 0.75。每单位填补主动参战子项剩余分值的 10%，最多填补 35%。不会增加 Gank 次数或追溯修改阶段评分。低可信位置或缺少助攻数据时不启用。

### v1.67.0 — R20 三号位先手与承伤

新导入的录像在 10 分钟后，从至少 3 对 3、有击杀的交战中识别两类事件。其一是对被击杀者先手控制并由队友跟进。其二是受到至少两名敌人的集火，承担不少于 400 点且占关联交战己方承伤至少 35% 的伤害，首次受击后 6 秒内有队友伤害被击杀者。

按先手或首次受击起算 12 秒，仅比较关联英雄的击杀与阵亡，重叠窗口只计一次。至少两次净击杀为正，才按正收益次数和占比填补全局参战子项的剩余分值，上限为剩余部分的 35%。没有完整阵亡记录、缺乏可靠位置或只有 API 数据时不调整。未发生击杀的牵制不在统计范围内，不能据此推断开团成功率。

### v1.68.0 — R21 辅助反手与眼位线索

新导入录像中，敌人对核心在 3 秒内造成至少 250 伤害或施加至少 1 秒控制，辅助随后控制该敌人至少 1 秒，核心存活 10 秒，才检查后续结果。攻击者 5 秒内没有再次伤害或控制该核心计 0.25 协作点，攻击者 10 秒内阵亡则改计 0.75 点。10 秒内只记一次，并扣除关联治疗和控制已得的协作点。全局最多增加 2 协作点，沿用原辅助评分上限。这是观察到的时间关联，无法确认控制是否直接救下核心。

每 5 秒采样一次存活的假眼。敌方英雄阵亡前 3–15 秒曾出现在己方假眼 1,000 范围内，复盘会列出阵亡时间和英雄。距离不能确认实际视野、隐身或地形遮挡，因此该线索不影响评分。

### v1.69.0 — R22 顺逆风与终局事件权重

仅在全局或覆盖比赛终点的阶段使用完整时间线。第 20 分钟后，胜方连续三个整分钟领先至少 15,000 且此后每个整分钟均保持该优势，第三个采样点之后的胜方击杀、助攻和 Gank 在表现评分中按 50% 计，团队参战分母同步折算。中途优势回落或采样缺失会中断连续记录。未进入该终局时段时，若行动前连续两个整分钟落后至少 5,000，行动距下一分钟至少 15 秒，当分钟经济差改善至少 1,000，且再过一分钟仍保留至少 500 的改善，个人该次击杀或助攻权重提高 20%。团队经济变化只是背景证据。

原始 KDA、参战率、Gank 次数及节奏榜统计口径不变。该调整仅针对表现评分内的参战、游走及主动行动，未调整经济、建筑、控制或伤害原值。缺少完整事件时间时保留原始权重。

## Steam MMR 自动同步（实验性）

Windows 用户可使用本地 [MMR Sync Companion](tools/mmr-sync/README.md)，扫码授权后从本人 Game Coordinator 获取真实 Rank Change。该功能需要首次真实账号验收；公开 API 和估算值不作为真实 MMR。
