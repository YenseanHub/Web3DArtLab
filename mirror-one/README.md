# 镜面一 · 映射 · Mirror I — Reflection

手稿《镜面一》的独立 Three.js CG 项目。一稿一夹，与基准项目 `bim-heart` 共用同一套 CG 渲染底座。

> 2026-12-09 第二轮返工：用户反馈「建模都不对」。把横放手稿转正 90° 放大重读后，
> 按手稿真实构造重建主体几何（逐项对照见工作区 `docs/manuscript-geometry-audit.md`）。

## 手稿构造（按手稿重建）

手稿主体是**单个封闭的多边形镜面体块**，不是 6 块分离薄板围成的开放盒子：

- **体块**：正面轮廓为「上部尖顶五边形 + 下部矩形」的房屋形，沿 Z 挤出成**实心封闭体**（`extrude`）；表面用细棱线划分成多块镜面区域（上部五边形面 / 下部矩形正面 / 左右斜侧面）。
- **人影**：**映在镜面表面上的平面简笔火柴人**（`plane` + CanvasTexture），共 7 个——上部 3 个、左侧面 2 个、右侧面 1 个、下部 1 个躺姿；5 种姿态（站 / 挥手 / 坐 / 躺 / 走），暖白正面与冷蓝侧面。不是站在地上的立体小人。
- **其他构件**：中部「相机切换」小方块 + 圆圈箭头；体块外围 2 圈大椭圆弧线。
- **机位**：正面轴测，同时看到正面、左右侧面与顶面斜切。
- 手稿标注原文：`内外反差 / 不同的反射 / 镜面周围`、`环境贴图`、`相机切换`、`镜面效果、反应人生百态`。

## 建模 → 渲染链路

```
model-spec.json (几何单一事实源)
   ├─ blender/build.py        (bpy 建模, 正式链路)
   └─ scripts/build-models.mjs (Node 等效兜底, 本机 GLB 由此生成)
            ↓ public/models/*.glb  →  mirror_cell.glb / mirror_figures.glb
        GLTFLoader → src/main.js → Three.js 场景
```

本机未安装 Blender；装有 Blender 的机器执行 `blender -b -P blender/build.py` 可一键重建，几何与 Node 生成器完全一致（同一份 spec）。`extrude` 与 `plane` 在 Node 与 bpy 端用同一套顶点/面绕序对称实现；`plane` 使用标准 0..1 UV 专供人影贴图。

## 运行

```bash
npm install
npm run models
npm run dev
npm run build
npm run shot
```

## 目录

- `model-spec.json` —— 几何单一事实源（五棱柱体块 / 棱线分区 / 7 个平面人影 / 弧环）
- `src/theme.js` —— 冷银调色 / 机位 / 模型清单 / 冷白焦点参数
- `src/scene/motif.js` —— 主题特效层（`makeFigureTexture` 生成简笔人影、体块镜面 PBR 材质、暖白扫光、呼吸脉冲）
- `src/main.js`、`src/shaders/`、`src/scene/` 其余文件 —— 4 项目共享底座
- `docs/manuscript.jpg` —— 手稿原图

## 画质底座

AgX + PMREM 天空 IBL（镜面体块靠环境贴图产生真实反射）；自定义天空/海面 GLSL；镜像相机平面倒影；Bokeh 景深 → UnrealBloom → 分离色调；飘雪粒子、体积漏光、漂浮残骸。本轮只重做主体几何，保留已验收的海面 CG 氛围。

## 验收口径

构建通过、`window.__diag.models` 全部为 true、控制台零报错、终稿截图 `qa-final.png` 中主体构造与手稿逐项对照一致（单个封闭五边形尖顶体块 / 表面棱线分区 / 7 个平面火柴人 / 相机切换方块 / 两道弧环）、镜面高光锐利不过曝。
注意：无头浏览器静置时 `requestAnimationFrame` 会暂停，扫光与呼吸脉冲需在真实 GPU 浏览器中查看。
