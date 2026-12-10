# 流动的信息 · Flow of Information

手稿《流动的信息》的独立 Three.js CG 项目。一稿一夹，与基准项目 `bim-heart` 共用同一套 CG 渲染底座。

> 2026-12-09 第二轮返工：用户反馈「建模都不对」。把横放手稿转正 90° 放大重读后，
> 按手稿真实构造重建主体几何（逐项对照见工作区 `docs/manuscript-geometry-audit.md`）。

## 手稿构造（按手稿重建）

手稿画的不是悬浮散件，而是一整套双层立方框架建筑：

- **中央双层框架**：上下叠置的两个水平方形中空框架（`frame`）+ 内嵌小方环 + 一根穿心竖柱 + 四角连接柱 + 斜向连杆。
- **6 根削尖长柱**：长短不一、顶端削尖/斜切（`blade`），柱身刻 `1·2·3…` 数字刻度（CanvasTexture plane 贴在柱身）。
- **一个水平大椭圆环流**：`torus` 缩放后环绕主体中部，对应手稿「地平线 圆环 环流」。
- **机位**：手稿式俯视轴测，让上下双层、框架顶面、四角柱都可读；`focusPosition` 同步抬到主体中心。
- 手稿标注原文：`有长短不一的框架`、`流动的信息`、`川流不息`、`地平线 圆环 环流`。

片头文案与题记均取自手稿原句。

## 建模 → 渲染链路

```
model-spec.json (几何单一事实源)
   ├─ blender/build.py        (bpy 建模, 正式链路)
   └─ scripts/build-models.mjs (Node 等效兜底, 本机 GLB 由此生成)
            ↓ public/models/*.glb  →  flow_bars.glb / flow_ring.glb
        GLTFLoader → src/main.js → Three.js 场景
```

本机未安装 Blender；装有 Blender 的机器执行 `blender -b -P blender/build.py` 可一键重建，几何与 Node 生成器完全一致（同一份 spec）。生成器与 bpy 端对称支持 `frame / blade / extrude / polyhedron / curve / plane` 六类手稿构造几何。

## 运行

```bash
npm install
npm run models     # 改 model-spec.json 后重新生成 GLB
npm run dev        # 开发预览
npm run build      # 生产构建
npm run shot       # Playwright 截图 QA
```

## 目录

- `model-spec.json` —— 几何单一事实源（双层框架 / 削尖长柱 / 椭圆环）
- `src/theme.js` —— 本项目的调色 / 机位 / 模型清单 / 焦点参数（唯一配置入口）
- `src/scene/motif.js` —— 主题特效层（柱身数字刻度贴图、沿柱轴与环轨流动的数据光点、脉动）
- `src/main.js`、`src/shaders/`、`src/scene/` 其余文件 —— 4 项目共享底座，请勿单独修改
- `docs/manuscript.jpg` —— 手稿原图；`docs/manuscript-projects.md`（工作区 docs/）—— 全局交付说明

## 画质底座

AgX + PMREM 天空 IBL；自定义天空/六层 Gerstner 海面 GLSL（共用大气色函数，海天无缝）；镜像相机平面倒影；Bokeh 景深 → UnrealBloom → 分离色调/暗角/颗粒/色差；2600 粒子飘雪、体积漏光、随波起伏的残骸。本轮只重做主体几何，保留已验收的海面 CG 氛围。

## 验收口径

构建通过、`window.__diag.models` 全部为 true、控制台零报错、终稿截图 `qa-final.png` 中主体构造与手稿逐项对照一致（双层方框 / 削尖长柱 / 柱身刻度 / 水平椭圆环）。
注意：无头浏览器静置时 `requestAnimationFrame` 会暂停，截图只验首屏；粒子流动与脉动请在真实 GPU 浏览器中查看。
