# line · 镜面三 · 折射 · Mirror III — Refraction

手稿《镜面三》的独立 Three.js CG 项目。一稿一夹，与基准项目 `bim-heart` 共用同一套 CG 渲染底座。

> 项目目录原名 `mirror-three`，2026-12-13 更名为 `line`。

> 2026-12-13 第三轮返工：按用户对手稿的重新阐释改造 ——
> 主体是**混凝土框架**（正常梁柱框格，无斜板），每个构件代表**一个人**；
> 毛线是**联系**，共六种：多股 / 脆弱 / 弯曲 / 失联 / 多向 / 将断未断。
> **去掉海水、月光、飘雪**。

## 手稿语义 → 实现

- **混凝土框架塔**：正面 2 列 × 3 层矩形中空框 + 背面对应框 + 四角柱 / 中柱 / 顶梁 / 侧梁；
  四周长短、方向、粗细错落的柱 / 斜撑 / 短梁（手稿「错落的场」「不同构件」）。
  全部构件为混凝土 PBR（程序化气孔法线 + 粗糙度），四档灰度区分个体；
  **格内不再放斜板**，都是正常框架结构。底部 2 根削尖长腿落在哑光混凝土地面上。
- **构件 = 人**：每个构件编号 P01…P42，悬停显示编号，点击高亮与它有关的红线，
  右下角列出它与谁密切 / 失联 / 错过 / 停留。
- **毛线 = 联系**：`motif.js` 按构件对编排六种关系（确定性种子）：
  - **多股联系 bundle**：两构件之间并排 6 根线（右中格口横排）；
  - **脆弱一线 fragile**：单根极细、发暗的线；
  - **弯曲牵连 curved**：明显自重下垂 + 侧弯的弧（左中格口）；
  - **失联 lost**：`THREE.Raycaster` 对真实梁柱镜面反射 `d' = d - 2(d·n)n` 后飞出结构，尾段渐隐；
  - **多向联系 multi**：中柱枢纽同时牵出 4 根线到不同构件；
  - **将断未断 fraying**：中段颈缩变细 + 散出碎纤维，快要断的样子。
  线体为**毛线质感**：3 股纤维沿中心线螺旋加捻（平行传输标架保证拐点不翻面），
  羊毛 sheen 哑光 PBR + 逐环纤维深浅不匀；外裹程序化绒毛壳（掠射角碎纤维光晕）。
  沿线流动的微光点 = 信息在传递。
- **机位**：正面轴测。
- 手稿标注原文：`错落的场(构件)`、`长短 方向 粗细 错密度`、`不同构件`、`折线`（两处）、`源点 发射光线`。
  题记：一条信息的传递经过多个不同模型的构件，指人生中遇到不同类型的人。

## 建模 → 渲染链路

```
model-spec.json (几何单一事实源: 混凝土构件 + 源点)
   ├─ blender/build.py        (bpy 建模, 正式链路)
   └─ scripts/build-models.mjs (Node 等效兜底, 本机 GLB 由此生成)
            ↓ public/models/*.glb  →  mirror_prisms.glb / mirror_rays.glb
        GLTFLoader → src/main.js → Three.js 场景
            ↓ motif.js: Raycaster 物理反射 → 四类关系红线 (运行时生成)
```

本机未安装 Blender；装有 Blender 的机器执行 `blender -b -P blender/build.py` 可一键重建，几何与 Node 生成器完全一致（同一份 spec）。折线光路在导出前会先由曲线转为网格（glTF 不支持 CURVE）；`frame` 在 Node 与 bpy 端用同一套顶点/面绕序对称实现。

## 运行

```bash
npm install
npm run models
npm run dev
npm run build
npm run shot
```

## 目录

- `model-spec.json` —— 几何单一事实源（混凝土框架塔 / 错落构件 / 斜置薄板 / 源点）
- `src/theme.js` —— 中性画廊光 + 血红关系线调色 / 机位 / 四类关系参数 / 海水雪月开关
- `src/scene/motif.js` —— 关系红线层（物理反射追踪、四类红线、流动光点、构件交互、混凝土地面）
- `src/main.js`、`src/shaders/`、`src/scene/` 其余文件 —— 4 项目共享底座
- `docs/manuscript.jpg` —— 手稿原图

## 画质底座

AgX + PMREM 天空 IBL（中性暗灰天穹，无月盘）；Bokeh 景深 → UnrealBloom → 分离色调。
海水 / 漂浮残骸 / 飘雪 / 水下光柱 / 体积月光本轮全部关闭（`theme.js` 开关），
改为哑光混凝土地面接影。红线为唯一发光体，HDR 顶点色 + 加色混合，失联尾段按弧长渐隐。

## 验收口径

构建通过、`window.__diag.models` 全部为 true、控制台零报错、
`window.__diag.threads` 六种齐全（bundle 6 / fragile 1 / curved 1 / lost 1 / fraying 3 段 / multi 4）、
截图 `qa-relations-v3.png`：纯混凝土框架 + 六种毛线关系清晰可辨；
点击构件后无关线压暗、右下角关系清单正确。
注意：无头浏览器静置时 `requestAnimationFrame` 会暂停，光线流动需在真实 GPU 浏览器中查看。
