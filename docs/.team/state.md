# bim-heart · 视觉深化迭代状态

## 契约冻结（2026-12-09）

| 项 | 值 |
|---|---|
| 项目形态 | 单页网页展示，纯视觉叙事场景，无玩法、无后端 |
| 目标设备 | 桌面浏览器优先；不建多档工程，仅做轻量自适应 |
| 视觉基调 | 保持冷寂：深蓝冷灰、低饱和、AgX、心脏赤红为唯一暖色 |
| 本轮范围 | 材质光照 / 后期精修 / 演出镜头 / 轻量交互 / 帧率自适应，五条串行贯通 |
| 本轮不做 | 玩法系统、账号与后端、排行榜、多人、复杂界面面板 |

## 问卷结论

用户答复：`html页面` / `全部优化` / `保持冷寂` / `加轻量交互`。
解读：不引入设备分档工程；"全部优化"按依赖顺序串行落地，每批截图验收，禁止并行改同一文件；基调不变；新增轻量交互。

## 任务单（文件所有权互斥）

| # | 责任 | 文件所有权 | 交付物 | 验收标准 |
|---|---|---|---|---|
| T1 | 交互界面 | `index.html`、`src/scene/interaction.js`（新建） | 光线投射信息浮层、点击脉冲、预设机位切换 | 点击与拖拽可区分，浮层不拦截环绕操作，触屏可用 |
| T2 | 性能工程 | `src/scene/quality.js`（新建） | 帧时间采样、三档滞回自适应、`window.__quality` | 掉帧自动降档，恢复后升档，绘制调用数可查 |
| T3 | 团长集成 | `src/main.js` | 接线 T1/T2、三点布光规范、自动运镜段落 | 一条可截图验收链路，运行时零报错 |
| T4 | 团长集成 | `src/scene/cinematic.js`、`src/scene/debris.js` | 混凝土微表面升级（多孔/水渍/边缘磨损） | 近景不塑料，保持冷灰 |
| T5 | 团长集成 | `src/scene/postprocessing.js` | 色彩脚本与分离色调精修 | 辉光在色调映射之前，零过曝 |

## 接口契约（实现方不得改签名）

- `createInteraction({ scene, camera, renderer, controls, onPulse, onView })` → `{ update(t), dispose() }`
- `createQuality({ renderer, composer })` → `{ update(dt), level, stats, dispose() }`
- 禁止修改 `src/main.js`、`package.json`、既有 shader 文件；禁止改动 `createConcreteMaps` / `createVolumetricShafts` 导出签名。

## 验收

截图基线：默认机位 / 拉远机位 / 近景机位，各一张；运行时零报错；`window.__diag`、`window.__beatValue`、`window.__quality` 可读。

## 进度

完成度 85% | 当前可看链路：进入 → 开场推进 → 自由环绕 → 三个预设机位切换 → 点击心脏搏动 → 悬停信息浮层 → 心跳、波浪、雪、漏光持续演出 → 帧率自适应。

## 验收

零报错；`window.__diag` 模型/动画/心跳正常；`window.__quality` 绘制调用 174~198、三角形约 96 万；模拟 60ms 帧时降 low、8ms 升回 high。截图基线：`qa-deep-high.png`（默认）、`qa-deep-heart.png`（心脏机位）、`qa-deep-qc.png`（自适应后）。

## 踩坑与结论

1. `renderer.info` 默认按 pass 自动重置，多 pass 后期下统计只剩最后一个全屏 quad（calls=1）。须由统计方设 `autoReset=false`，每帧先读再 reset。
2. 丢弃 >250ms 的尖峰帧会让重负载环境采不到样本、评估永不触发、档位纹丝不动。尖峰应钳到上限保留信号，并加样本数作为评估触发的第二条件。
3. 无头浏览器静置时 requestAnimationFrame 完全暂停（实测计数 0），动态帧率与降档只能在 Node 模拟帧时验证，浏览器只验首屏与零报错。
4. 方向光做轮廓光时强度过高会整面提亮，须压到主光约 1/3。
5. 子代理并行按文件所有权切分：新建模块归子代理，唯一集成点 main.js 归团长，可完全避免写冲突。

---

# 手稿四项目扩展 · 交付完成（2026-12-09 晚）

## 契约冻结（扩展轮）

| 项 | 值 |
|---|---|
| 范围 | 4 张手稿各建独立文件夹项目（`bim-heart` 为基准，不改动） |
| 链路 | `model-spec.json` → Blender(bpy) / Node 生成器 → GLB → `GLTFLoader` → Three.js |
| 画质 | 共享 v2 底座：AgX / PMREM IBL / 天空海面 GLSL / 镜像倒影 / Bokeh·Bloom·分级 / 雪·漏光·残骸 |
| 环境事实 | 本机无 Blender → bpy 脚本 + Node 等效生成器双轨，几何共用同一份 spec |
| 本轮不做 | 玩法、后端、账号、多人、设备分档 |

任务单与冻结签名见 `docs/task-tickets.md`（含两轮返工的根因与结论）。

## 进度

完成度 **100%** | 当前可看链路：4 个项目各自 `npm run dev` 独立运行 → 开场推进 → 自由环绕 → 主题特效持续演出 → 截图零报错。

| 项目 | 手稿 | 终稿截图 | 状态 |
|---|---|---|---|
| `flow-of-information` | 流动的信息 | `qa-flow-v2.png` | 达标 |
| `bloodline` | 血脉 | `qa-blood-v3.png` | 达标 |
| `mirror-one` | 镜面一 | `qa-mirror1-v2.png` | 达标 |
| `mirror-three` | 镜面三 | `qa-mirror3-v1.png` | 达标 |

## 验收

4 项目各 2 个 GLB、build 全通过、`window.__diag.models` 全 true、控制台 `ERRORS 0`、共享底座 11 个文件哈希 11/11 一致、命名一致且无样板残留、`dist/models/` 均含 GLB。视觉经「worker 自截图目检 + 团长独立复核」双层验收，镜面一与血脉各经历返工后达标。

## 新增踩坑

见 `docs/task-tickets.md` 第 7~10 条：镜面板不透明围成白墙、血管粒子 `depthTest:false` 糊成噪点云 + 平视构图把十字压成横带、心跳尖峰在静态截图落低谷需非零基线、白名单并行 + 哈希校验避免写冲突。

---

# 第三轮：按手稿重建主体几何 · 交付完成（2026-12-09 夜）

## 触发

用户反馈「你这个建模的都不对，你再核对一下手稿，建模要尽可能的一致」。
根因：第一轮把「意象」做成了漂浮散件 + 光效，而手稿画的都是**一整套有构造逻辑的建筑整体**，
且与基准《建筑的心》同属一套设计语言（中空方框、垂直粗腿、削尖端头、封闭体块）。
画质/氛围没问题，问题在几何——本轮只重做主体，保留已验收的海面 CG 底座。

## 处理

- 5 张手稿**转正 90°**（横放速写本、文字竖排）+ 局部放大逐张重读，抄录标注原文与构件数量 → `docs/manuscript-geometry-audit.md`。
- 共享生成器扩展 6 类几何：`frame / blade / extrude / polyhedron / curve / plane`，Node 与 bpy 用同一套顶点/面绕序对称实现，4 项目同步（共享底座 12/12 逐字节一致）。
- 4 项目 `model-spec.json`、`motif.js`、`theme.js`、`index.html` 全部按手稿重建；相机统一改俯视轴测、focusPosition 抬到主体中心；特效改为依附几何（刻度贴柱身、人影贴镜面、血流沿 curve、激光沿单一折线）。
- 重新生成 8 个 GLB、4 项目统一 `npm run build`、统一 `qa-final.png`；4 项目 `README.md` 同步为按手稿重建版本。

## 进度

完成度 **100%（第三轮重建）** | 4 项目各自 `npm run dev` 独立运行，主体构造与手稿逐项对照一致。

| 项目 | 按手稿重建后的主体构造 | 终稿截图 | 状态 |
|---|---|---|---|
| `flow-of-information` | 双层中空方框 + 内嵌小方环 + 穿心柱 + 6 根削尖刻度长柱 + 水平椭圆环流 | `qa-final.png` | 达标 |
| `bloodline` | 上下两层 X 形四臂 + 心脏球 + 贯穿柱 + 承台 + 4 根削尖桩基 + 有机曲线血管 | `qa-final.png` | 达标 |
| `mirror-one` | 单个封闭五边形尖顶体块 + 棱线分区 + 7 个平面火柴人 + 相机切换方块 + 两道弧环 | `qa-final.png` | 达标 |
| `mirror-three` | 2 列 × 3 层格子框架塔 + 格内斜置镜面板 + 底部削尖长腿与红源点 + 一条连续 Z 字折线 | `qa-final.png` | 达标 |

## 验收

4 项目 WebGL2 OK、`window.__diag.models` 全 true、控制台 `ERRORS 0`、8 个 GLB 均同步进各项目 `dist/models/`、共享底座 12 文件哈希逐字节一致、命名一致。
**验收口径升级**：除构建/零报错/画质外，增加「主体构造与手稿逐项对照」——用转正放大图与终稿并排目检，四项目终稿均达标。
全局交付说明见 `docs/manuscript-projects.md`，逐张构造核对见 `docs/manuscript-geometry-audit.md`。

## 踩坑

见 `docs/task-tickets.md` 第 11~19 条：意象化 vs 构造化、手稿需转正 90°、几何能力不足会逼着走意象化、相机决定构造可读性、特效必须依附几何、曲线双轨（Node/bpy/motif）一致性、桩基入水会丢削尖端、屋顶斜棱要按轮廓算、验收升级为主体构造对照。
