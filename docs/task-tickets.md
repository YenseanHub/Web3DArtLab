# 手稿四项目 · 任务单与契约冻结（2026-12-09）

## 需求确认

| 项 | 值 |
|---|---|
| 基准 | `bim-heart`（已存在，本轮不改动） |
| 范围 | 「流动的信息 / 血脉 / 镜面一 / 镜面三」各建一个独立文件夹项目 |
| 链路 | Blender 方式建模 → 导出 GLB → Three.js 渲染 |
| 画质 | 与基准同源 CG 底座，史诗级视觉，各自按手稿定制主题 |
| 环境事实 | 本机 Node 22 / Python 3.13 / Chrome 可用，**Blender 未安装** → bpy 脚本 + Node 等效生成器双轨，几何共用 `model-spec.json` |

手稿目录共 5 张图，其中「我的建筑心.jpg」对应基准项目；**没有「镜面二」**，故本轮只建 4 个新项目。

## 本轮范围

- 主线：4 个项目各自能 `npm run dev` / `npm run build`，GLB 加载成功，控制台零报错，截图达标。
- 本轮不做：玩法系统、后端 / 账号 / 多人 / 排行榜、设备分档工程、复杂 UI 面板。

## 任务分解（文件所有权互斥）

| # | 责任 | 文件所有权 | 交付物 | 验收标准 |
|---|---|---|---|---|
| T0 | 团长 | 共享底座：`src/main.js`、`src/shaders/*`、`src/scene/{postprocessing,cinematic,depth,debris,reflection}.js`、`scripts/*`、`blender/build.py` | 参数化 v2 底座 | 4 项目同名文件哈希一致 |
| T1 | 团长 | `flow-of-information/*` | 样板项目 | build 通过、截图达标、`__diag.models` 全 true、零报错 |
| T2 | bloodline-dev | `bloodline/` 下仅 5 个定制文件 | 血脉主题 | 同上 + 血管 GLB 生成 |
| T3 | mirror-one-dev | `mirror-one/` 下仅 5 个定制文件 | 镜面映射主题 | 同上 + 镜板/人影 GLB 生成 |
| T4 | mirror-three-dev | `mirror-three/` 下仅 5 个定制文件 | 折射激光主题 | 同上 + 晶体/光线 GLB 生成 |
| T5 | 团长 | `docs/*`、各项目 `README.md` | 交付说明 | 一稿一项目映射清晰 |

定制文件白名单：`package.json`（仅 name）、`index.html`、`src/theme.js`、`model-spec.json`、`src/scene/motif.js`。

## 契约冻结（实现方不得改签名）

- `createMotif(scene, ctx)` → `{ hidden: Object3D[], onModel(name, group), update(t, dt) -> pulse(0..1) }`
- `theme.models[].url` 必须逐项对应 `public/models/*.glb`
- `model-spec.json` 支持 `box / torus / cylinder / prism / sphere / octahedron / polyline`；颜色为线性 RGB 数组
- `pulse` 由主循环驱动海面涟漪与焦点光；不得修改 `main.js` 适配
- 禁止修改共享底座任何文件

## 验收口径

1. `node scripts/build-models.mjs` 成功产出 GLB
2. `npm run build` 通过、无 import / 语法错误
3. Playwright 截图：`window.__diag.models` 全 true、`ERRORS 0`、WebGL2 OK
4. 目检：主体清晰、明暗层次、雾与辉光不过曝、主题特效可见

## 本轮踩坑与结论（团队资产）

1. **端口**：5173 被既有 `bim-heart` 服务占用，Vite 自动跳到 5174；截图必须按 dev server 实际端口，否则截到的是旧项目（诊断字段 `frameLoaded/heartLoaded` 会露馅）。
2. **浏览器路径**：截图脚本硬编码 `C:/Program Files/Google/Chrome/...` 在本机不存在；改为自动探测系统 Chrome → 用户级 Chrome → Edge → Playwright 自带 Chromium。
3. **第一版偏灰**：主体浅白 + 雾重 + bloom 扩散导致「雾蒙蒙」。收敛手段：压暗天空/海面 horizon/mid、GLB 混凝土基色降到 [0.30,0.34,0.40]、bloom strength 0.80→0.62 / threshold→0.82、拉远机位、暖橙焦点与冷蓝海面形成二元对立。
4. **无头浏览器 rAF 暂停**：团队既有实测结论复现（BEAT SAMPLES 恒定）。截图只能验首屏与零报错；粒子流动、心跳、自转等动效须在真实 GPU 浏览器查看。
5. **glTF 不支持 CURVE**：bpy 里折线管道是曲线对象，导出前必须先 `convert(target='MESH')`，否则 Blender 链路丢几何。
6. **Node 生成 GLB 可行**：本机无 Blender，`three` 的 `GLTFExporter` 在 Node 下只需补一个最小 `FileReader` polyfill 即可产出合法 glTF 2.0 GLB（探针验证 magic=`glTF`, version=2）。

## 第二轮：视觉验收与返工（团队资产续）

7. **镜面一 v1 白墙**：`metalness=1` 的不透明镜面板首尾相接围成闭合六边形，只反射 PMREM 天空 IBL → 呈现为一整面浅蓝白墙，盒内人影全被挡住。收敛手段：板改半透 `MeshPhysicalMaterial`（opacity 0.42 / clearcoat 0.9 / 亮边描线）、板宽 7.8→5.0 且高 10→13 留出大缝、天空 horizon 0x8fa7c0→0x50647c、机位拉近 25%、镜像副本从盒内移到画面两侧可见处并加深冷蓝以在亮天空前形成对比。
8. **血脉 v1 发光噪点云**：`depthTest:false` + `DENSITY 3.4` + `PointSize` 上限 22 + additive，约 768 个粒子不受遮挡叠在同一薄层，与半透血管 tube 一起糊成橙红云；且相机 y=9 几乎平视，十字交叉与树状分叉被投影成一条横带。收敛手段：`depthTest` 开回 true、密度 3.4→0.9（同步把每段粒子下限 8→3，否则下限会卡住密度）、光点收小、tube 改实心、心跳基线 0.05→0.26 保证静态帧有红光；**构图改斜俯视** `[30,22,40]` 看向 `[0,8,0]`，构架下移 2.4 与血管上下分层。
9. **静态截图与低谷**：心跳尖峰波形在 headless 静置首屏可能落在低谷（BEAT SAMPLES 六次同值）。脉动类表现必须给非零基线，不能只靠峰值，否则静态验收时红光不可见。
10. **子代理并行按白名单切分**：允许改 5 个定制文件、共享底座 11 个文件哈希校验 11/11 一致；两轮返工下来无任何写冲突。worker 自截图目检 + 团长独立复核的双层验收，能拦住「构建通过但视觉不达标」的问题。

## 第三轮：按手稿重建主体几何（用户反馈「建模都不对」，团队资产续）

11. **根因是「意象化」而非「构造化」**：第一轮把每张手稿拆成漂浮的散件 + 光效去「表达概念」，但手稿画的其实都是**一整套有构造逻辑的建筑整体**，且与基准《建筑的心》同属一套设计语言（中空方框、垂直粗腿、削尖端头、封闭体块）。画质/氛围没问题，问题在几何；因此本轮只重做主体，保留已验收的海面 CG 底座。
12. **手稿是横放速写本**：4096×3072 的 jpg 需**转正 90°** 才能读，文字是竖排的；直接看原图会把「竖直长柱」误读成「横躺长条」，把「上下两层」误读成「单层」。这是第一轮建模偏差的直接来源。核对方法：PIL 生成转正图 + 主体局部放大图，逐张抄录标注文字与构件数量，落 `docs/manuscript-geometry-audit.md`。
13. **几何能力不足会逼着走意象化**：原生成器只有 box/torus/cylinder/prism/sphere/octahedron/polyline，无法表达中空方框、削尖柱、五边形实心体块、有机曲线。本轮新增 `frame / blade / extrude / polyhedron / curve / plane` 6 类，**Node 与 bpy 用同一套顶点与面绕序对称实现**（自定义几何统一走「顶点数组 + 面数组 → 非索引几何 + computeVertexNormals」，bpy 端 `from_pydata`），并补 UV 供贴图使用。4 项目生成器同步更新，共享底座 12/12 仍逐字节一致。
14. **相机决定构造可读性**：贴水面平视会把上下两层、X 形四臂、框架顶面全部压成一条横带。四项目统一改手稿式俯视轴测（约 15°~30°），target 抬到主体中心，focusPosition 同步抬到主体（景深才不会虚）。
15. **特效必须依附几何**：数字刻度贴在削尖柱柱身（plane + 标准 0..1 UV）、简笔火柴人是映在镜面表面的平面人影（不是站地上的立体小人）、血流粒子沿 `curve` 的 Catmull-Rom 采样点流动、激光沿**一条**连续折线从源点推进。特效元素不再悬浮在空中。
16. **曲线双轨一致性**：`curve` 在 Node 端用均匀 Catmull-Rom（tension 0.5，端点复制）采样成折线后走 `PolylineCurve + TubeGeometry`；bpy 端用同一公式采样成 POLY spline；`motif.js` 也复制同一采样函数生成粒子，保证粒子贴着血管实体走。弧长重采样（spacing 1.15）避免采样点过密导致粒子爆炸。
17. **桩基入水会丢削尖端**：海面 y=0 会遮住水下部分。把《血脉》整体抬离水面、缩短桩基使尖端止于水面上方，4 根削尖桩基才在俯视里可见。
18. **屋顶斜棱要按轮廓算**：`mirror-one` 第一版斜棱长度/角度拍脑袋，伸出体块像天线。按五边形轮廓顶点重算（长度 12.8、角度 ±0.79）后才贴合斜边。参数化几何也要按实际轮廓数值验算，不能凭印象。
19. **验收升级**：除「构建/零报错/画质」外，增加「主体构造与手稿逐项对照」——用转正放大图与终稿并排目检。四项目终稿 `qa-final.png` 均达标，详见 `docs/manuscript-projects.md`。
