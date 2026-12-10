# 血脉 · Bloodline

手稿《血脉》的独立 Three.js CG 项目。一稿一夹，与基准项目 `bim-heart` 共用同一套 CG 渲染底座。

> 2026-12-09 第二轮返工：用户反馈「建模都不对」。把横放手稿转正 90° 放大重读后，
> 按手稿真实构造重建主体几何（逐项对照见工作区 `docs/manuscript-geometry-audit.md`）。

## 手稿构造（按手稿重建）

手稿画的是**上下两层整体构架**，不是单层平躺十字：

- **上层**：X 形（轴测下的十字）交叉的 4 根粗方臂从中心发散（`box`），中心留空露出**球状心脏**；末端平切方形。
- **中层**：一根竖直粗柱从心脏向下贯穿到下层承台。
- **下层**：水平方形厚**承台**板 + 板下 **4 根垂直下垂、末端削尖的桩基**（`blade` 翻转）。整体抬离水面，让 4 个削尖桩尖在俯视里可见。
- **血管**：红色**有机平滑曲线**（`curve`，均匀 Catmull-Rom 采样成管道）从心脏沿 4 条上臂发散分叉，同时向下沿中柱贯穿承台、再沿 4 根桩基垂流到柱尖；不再是悬在构架上方的硬折线。
- **机位**：俯视轴测，上下两层与承台/桩基同时可读。
- 手稿标注原文：`粗柱（手臂）`、`柱中心 心脏`、`承台`、`桩基`、`有变化 刚壮不透明 / 触发透明看见 / 内部血脉流动 血液`。

片头诗取自手稿题记：世人眼中我们是冷酷的砖、没有生命的结构体；外表之下可见流动的血脉。

## 建模 → 渲染链路

```
model-spec.json (几何单一事实源)
   ├─ blender/build.py        (bpy 建模, 正式链路)
   └─ scripts/build-models.mjs (Node 等效兜底, 本机 GLB 由此生成)
            ↓ public/models/*.glb  →  blood_frame.glb / blood_vessels.glb
        GLTFLoader → src/main.js → Three.js 场景
```

本机未安装 Blender；装有 Blender 的机器执行 `blender -b -P blender/build.py` 可一键重建，几何与 Node 生成器完全一致（同一份 spec）。曲线血管在导出前会先由曲线转为网格（glTF 不支持 CURVE）。`curve` 的 Catmull-Rom 采样公式在 Node 生成器、bpy 脚本、`motif.js` 三处一致，保证血流粒子贴着血管实体走。

## 运行

```bash
npm install
npm run models     # 改 model-spec.json 后重新生成 GLB
npm run dev
npm run build
npm run shot
```

## 目录

- `model-spec.json` —— 几何单一事实源（上下两层构架 / 削尖桩基 / 曲线血管）
- `src/theme.js` —— 调色 / 机位 / 模型清单 / 赤红焦点参数
- `src/scene/motif.js` —— 主题特效层（沿 `curve` 采样点流动的血液粒子、心跳脉冲、血管自发光脉动）
- `src/main.js`、`src/shaders/`、`src/scene/` 其余文件 —— 4 项目共享底座
- `docs/manuscript.jpg` —— 手稿原图

## 画质底座

AgX + PMREM 天空 IBL；自定义天空/六层 Gerstner 海面 GLSL；镜像相机平面倒影；Bokeh 景深 → UnrealBloom → 分离色调；飘雪粒子、体积漏光、漂浮残骸。冷蓝海面与赤红血脉形成二元对立。本轮只重做主体几何，保留已验收的海面 CG 氛围。

## 验收口径

构建通过、`window.__diag.models` 全部为 true、控制台零报错、终稿截图 `qa-final.png` 中主体构造与手稿逐项对照一致（X 形四臂 / 心脏球 / 贯穿柱 / 承台 / 4 根削尖桩基 / 曲线血管垂流）。
注意：无头浏览器静置时 `requestAnimationFrame` 会暂停，心跳与血流需在真实 GPU 浏览器中查看。
