# 建筑的心 · bim-heart

> 一品框架漂浮在平静的海洋，雪落满断柱，却在它身上落不住。
> 落日余晖中，水面之下，倒影出框架内心的真实。

源自作者 **大鸿** 的手稿：孤寂阴沉的混凝土框架漂浮于寒海，水面之下藏着一颗火热赤诚、
仍在跳动的心。表象与内心的二元对立，是整件作品的叙事轴。

Three.js 实时渲染，零外部美术资源：海面、天空、混凝土与血肉微表面、飘雪、生物光、
环境声全部程序化生成。

![建筑的心 · 初始机位](docs/screenshots/overview.png)

## 画面

| | |
|---|---|
| ![心脏机位](docs/screenshots/heart.png) | ![全景](docs/screenshots/wide.png) |
| 心脏机位：湿润血肉质感与水下红光 | 全景：残骸厚雪，中央建筑融雪无雪 |
| ![海平线](docs/screenshots/horizon.png) | ![倒影泄露记忆](docs/screenshots/memory.png) |
| 海平线：寒日、卷云与碎钻光路 | 记忆窗口：倒影里浮出曾经完整的柱廊 |
| ![生物光](docs/screenshots/bioluminescence.png) | |
| 点击心脏：深海以青蓝微光旋绕回应 | |

## 交互

- 拖动旋转 / 滚轮缩放 / 点击构件查看题注
- 点击心脏：触发一次额外搏动，环波推遍整片海，深海生物光旋绕数秒
- 预设机位：全景 / 心脏 / 海平线（右下角）
- 环境声开关（左下角，默认静音）：风、远浪、与心跳同步的低频 thump、偶发混凝土低吱
- 右上角竖排现代诗《建筑的心》，片头镜头结束后淡入

## 叙事要素

- **心跳环波**：每次收缩期从心口推出一圈涌浪，源处极轻、渐强铺满整片海；残骸随波同步起伏
- **厚雪 / 融雪**：散落构件积雪厚重，中央建筑不积雪——水线湿带与顶面融雪水膜，雪粒落到它上方即融（初心未变）
- **倒影泄露记忆**：每 46 秒约 9 秒窗口，水面倒影浮出完整柱廊剪影（水上仍是断柱），期间中环海面局部提反射
- **深海回应**：pulse 期间柱基周围青蓝生物光提亮旋绕，随后沉回黑暗
- **声音层**：程序化 WebAudio，默认关闭，尊重观者

## 技术要点

- 海面：七层 Gerstner 波 + 两级域扭曲 + 逐波方向抖动 + 门控碎浪；片元含菲涅尔、平面倒影采样、
  细碎 glitter、心脏涟漪与局部透出、距离雾与海天同色大气函数
- 平面倒影：镜像相机渲染到 RT；记忆柱廊仅存在于镜像相机 layer，主相机不可见
- 光照：PMREM 天空 IBL + 寒日主光 + 轮廓光 + 心跳点光；AgX 色调映射
- 后处理：景深（焦点锁心脏、光圈随焦距平方反比自适应）→ UnrealBloom → 分离色调/暗角/颗粒/色差 → OutputPass
- 材质：程序化混凝土与血肉微表面（法线+粗糙度）、残骸雪盖与建筑融雪注入（onBeforeCompile）
- 心脏几何：位置焊接 + 边界保护 Laplacian 圆滑 + 跨缝平滑法线，morph 心跳保持一致
- 帧率自适应：像素比 / 景深 /  bloom / 阴影分辨率三档自动升降
- 环境声：棕噪声浪与风、lub-dub 心跳、带通混凝土低吱，零音频资源

## 运行

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # 生产构建
```

## 视觉 QA

```sh
node scripts/qa-views.mjs     # 多机位 + 生物光 + 记忆窗口 + 声音开关
node scripts/qa-mobile.mjs    # 窄屏 UI 重叠检查
node scripts/qa-zoom.mjs      # 最大拉远天球裁剪检查
node scripts/screenshot.mjs   # 单帧 + 心跳采样 + 诊断
```

QA 截图（`qa-*.png`）与 `.npm-cache/` 不入库；正式截图存于 `docs/screenshots/`。

## 目录

```
src/
  main.js               场景组装 / 主循环 / 心跳检测 / 声音开关
  shaders/ocean.js      海面 GLSL（与天空共用大气函数）
  shaders/sky.js        天空穹顶 + 卷云 + 星点
  scene/heartbeat.js    心跳起跳共享状态与环波数学
  scene/memory.js       倒影记忆柱廊（镜像相机专属 layer）
  scene/audio.js        程序化环境声
  scene/smooth.js       几何焊接圆滑与跨缝法线
  scene/debris.js       残骸布局 / JS 波高镜像 / 雪盖
  scene/depth.js        飘雪 / 生物光 / 柱基深潜 / 水下光柱
  scene/reflection.js   平面倒影
  scene/cinematic.js    程序化贴图 / 雪盖融雪注入 / 大气体积光
  scene/postprocessing.js  后处理管线
  scene/quality.js      帧率自适应
  scene/interaction.js  拾取 / 题注 / 机位按钮
public/models/          框架与心脏 GLB（含心跳 morph）
```

许可随仓库根目录 LICENSE。
