# 镜面三 · 折射 · Mirror III — Refraction

手稿《镜面三》的独立 Three.js CG 项目。一稿一夹，与基准项目 `bim-heart` 共用同一套 CG 渲染底座。

> 2026-12-09 第二轮返工：用户反馈「建模都不对」。把横放手稿转正 90° 放大重读后，
> 按手稿真实构造重建主体几何（逐项对照见工作区 `docs/manuscript-geometry-audit.md`）。

## 手稿构造（按手稿重建）

手稿主体是**竖向多层格子框架塔**，不是散乱长柱 + 独立晶体：

- **框架塔**：正面 2 列 × 3 层的矩形中空框格子（`frame`，每格由 4 根梁围成）+ 背面对应框 + 四角柱 / 中柱 / 顶部横梁 / 侧梁；四周长短、方向、粗细不同的错落竖柱；底部 2 根削尖长腿（`blade`）垂下。
- **镜面板**：每格一块斜置镜面板（`pane_*`），高反射 / 半透 PBR。
- **光线**：**一条**从底部中央小方块里**红色源点**发射的**连续 Z 字硬折线**（`polyline`），在格间来回折返上升到塔顶；拐点带冷暖色散光斑，配 `source_dot` 红点与 `ray_emit` 发射短线。不再是 5 条独立平行激光。
- **机位**：正面轴测。
- 手稿标注原文：`错落的场(构件)`、`长短 方向 粗细 错密度`、`不同构件`、`折线`（两处）、`源点 发射光线`。题记：一条信息的传递经过多个不同模型的构件，指人生中遇到不同类型的人。

## 建模 → 渲染链路

```
model-spec.json (几何单一事实源)
   ├─ blender/build.py        (bpy 建模, 正式链路)
   └─ scripts/build-models.mjs (Node 等效兜底, 本机 GLB 由此生成)
            ↓ public/models/*.glb  →  mirror_prisms.glb / mirror_rays.glb
        GLTFLoader → src/main.js → Three.js 场景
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

- `model-spec.json` —— 几何单一事实源（格子框架塔 / 斜置镜面板 / 单一连续 Z 字折线 / 源点）
- `src/theme.js` —— 深黑蓝 + 血红调色 / 机位 / 模型清单 / 赤红焦点参数
- `src/scene/motif.js` —— 主题特效层（沿单一 `ray_path` 折线流动的激光粒子、拐点色散光斑、源点光晕、镜面板 PBR 材质）
- `src/main.js`、`src/shaders/`、`src/scene/` 其余文件 —— 4 项目共享底座
- `docs/manuscript.jpg` —— 手稿原图

## 画质底座

AgX + PMREM 天空 IBL；自定义天空/六层 Gerstner 海面 GLSL；镜像相机平面倒影；Bokeh 景深 → 强化 UnrealBloom → 分离色调；飘雪粒子、体积漏光、漂浮残骸。本轮只重做主体几何，保留已验收的海面 CG 氛围。

## 验收口径

构建通过、`window.__diag.models` 全部为 true、控制台零报错、终稿截图 `qa-final.png` 中主体构造与手稿逐项对照一致（2 列 × 3 层格子塔 / 格内斜置镜面板 / 底部削尖长腿与红色源点 / 一条 Z 字折线折返上升到塔顶）、激光有冲击力但不过曝。
注意：无头浏览器静置时 `requestAnimationFrame` 会暂停，光线流动需在真实 GPU 浏览器中查看。
