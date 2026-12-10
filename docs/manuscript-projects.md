# 手稿 → 独立 CG 项目 · 交付说明

来源：`E:\BIMOne\手稿`（5 张手绘手稿）。
要求：「除了建筑的心，其他的都根据建筑心一样」——以已有的 `bim-heart` 为基准，一稿一项目、一夹一工程，Blender 建模 → 导入 Three.js 渲染，史诗级 CG 画质；**主体几何要尽可能与手稿一致**。

> 2026-12-09 第二轮返工：用户反馈「建模都不对」。把手稿转正放大逐张重读后确认，
> 旧版把「意象」做成了漂浮散件＋光效，而手稿画的都是**一整套有构造逻辑的建筑整体**。
> 四张手稿与基准《建筑的心》同属一套设计语言（中空方框、垂直粗腿、削尖端头、封闭体块）。
> 已按构造全部重建。逐张核对见 `docs/manuscript-geometry-audit.md`。

## 一稿一项目映射

| 手稿 | 项目目录 | 状态 |
|---|---|---|
| 我的建筑心.jpg | `bim-heart/` | 基准（已存在，两轮均未改动） |
| 流动的信息.jpg | `flow-of-information/` | 按手稿重建 |
| 血脉.jpg | `bloodline/` | 按手稿重建 |
| 镜面一.jpg | `mirror-one/` | 按手稿重建 |
| 镜面三.jpg | `mirror-three/` | 按手稿重建 |

注：手稿目录中没有「镜面二」，因此只建上述 4 个新项目。每个项目的 `docs/manuscript.jpg` 存有对应手稿原图。

## 按手稿重建后的主体构造

| 项目 | 手稿构造 → 几何实现 |
|---|---|
| 流动的信息 | **中央上下叠置的两个水平方形中空框架** + 内嵌小方环 + 穿心竖柱 + 四角连接柱 + 斜向连杆（`frame`）→ **6 根长短不一、顶端削尖的竖直长柱**（`blade`）→ 柱身贴 `1·2·3…` 数字刻度（CanvasTexture plane）→ **一个水平大椭圆环流**（`torus` + scale） |
| 血脉 | **上下两层整体**：上层 X 形四臂从中心空腔发散（`box`，中心留空让心脏球可见）、中层一根竖直贯穿柱、下层水平方形承台 + **4 根垂直削尖桩基**（`blade` 翻转）→ **红色有机平滑曲线血管**（`curve`）从心脏沿四臂发散分叉，向下贯穿承台、沿 4 根桩基垂流到柱尖；整体抬离水面让削尖端可见 |
| 镜面一 | **单个封闭多边形体块**：正面「尖顶五边形 + 矩形身」轮廓挤出成实心体（`extrude`），表面用细棱线划分成多块镜面区 → **7 个平面简笔火柴人**（`plane` + CanvasTexture，站/挥手/坐/躺/走 5 种姿态）映在各镜面表面 → 中部「相机切换」小方块与圆圈 → 外围 2 圈大椭圆弧线 |
| 镜面三 | **竖向多层格子框架塔**：正面 2 列 × 3 层矩形中空框（`frame`）+ 背面对应框 + 四角/中柱 + 长短方向粗细不同的错落竖柱 + 底部 2 根削尖长腿 → 每格一块斜置镜面板 → **一条**从底部红色源点发射、在格间 Z 字折返上升到塔顶的连续红色硬折线（`polyline`）+ 源点小球与色散光斑 |

## 统一工程结构

```
<project>/
├── package.json              # 独立依赖与脚本
├── index.html                # 片头文案（手稿原句）/ 主题配色
├── model-spec.json           # 几何单一事实源（Blender 与 Node 双轨共用）
├── blender/build.py          # 正式建模链路：bpy 建模 → 导出 GLB
├── scripts/
│   ├── build-models.mjs      # 等效兜底：three.js 几何 → GLTFExporter → GLB
│   └── screenshot.mjs        # Playwright 截图 QA（自动探测浏览器）
├── public/models/*.glb       # 交付的 GLB 资产
├── src/
│   ├── main.js               # 共享主循环（4 项目一致）
│   ├── theme.js              # 项目专属参数（调色/机位/模型清单/文案）
│   ├── scene/                # 共享渲染底座 + motif.js 主题特效层
│   └── shaders/              # 共享天空 / 海面 GLSL
└── docs/                     # 手稿原图 + 场景契约
```

## 建模 → 渲染链路

`model-spec.json` 是几何的单一事实源，两种建模器读同一份 spec 生成同名 GLB：

- **正式链路**：`blender -b -P blender/build.py`（bpy 程序化建模，曲线折线先转网格再导出，glTF +Y up 与 Three.js 一致）
- **等效兜底**：`npm run models`（本机未安装 Blender，交付的 GLB 由此生成）
- **渲染**：Three.js `GLTFLoader` 加载 `public/models/*.glb`，由 `main.js` 统一接管材质、阴影与 IBL

支持几何类型（Node 与 bpy **逐顶点对称实现**，保证双轨几何一致）：

- 基础：`box / torus / cylinder / prism / sphere / octahedron / polyline`
- 手稿构造扩展（第二轮新增）：
  - `frame` —— 矩形中空方框（4 根梁，`size / thickness / depth`）
  - `blade` —— 削尖方柱（方柱身 + 四棱锥尖，`size / height / tip / tipOffset`）
  - `extrude` —— 2D 轮廓沿 Z 拉伸成封闭体块（`shape / depth`）
  - `polyhedron` —— 自定义顶点/面（`vertices / faces`，兜底）
  - `curve` —— 平滑曲线管道（均匀 Catmull-Rom 采样成折线，两端实现同一公式）
  - `plane` —— 贴花平面（标准 0..1 UV，供数字刻度与简笔人影贴图使用）
- 材质增强：`emissiveIntensity / opacity / doubleSided / transmission / ior / thickness`
- 约定：所有 part 必须给 `pos`；`curve` / `polyline` 的 `points` 为绝对世界坐标、pos 恒为 `[0,0,0]`；自定义几何一律带 UV，供混凝土贴图与人影贴图使用。

本机环境：Node 22、Python 3.13、Chrome/Edge 可用，**Blender 未安装**；因此 GLB 由 Node 生成器产出，bpy 脚本保证装了 Blender 的机器可一键重建且几何一致。

## 共享 CG 画质底座（4 项目逐字一致）

抽取自 `bim-heart`，参数由 `theme.js` 注入：

- AgX tone mapping + PMREM 天空 IBL
- 自定义天空穹顶 / 六层 Gerstner 海面 GLSL，二者共用同一大气色函数（海天无缝）
- 镜像相机平面倒影、FogExp2 + 海面距离雾
- 后期链：Bokeh 景深 → UnrealBloom → 分离色调/暗角/颗粒/色差 → OutputPass
- 氛围层：粒子飘雪、体积漏光、随波起伏的漂浮残骸、柱基深潜

各项目只通过 `theme.js`（调色/机位/模型清单/焦点/文案）与 `motif.js`（主题特效）区分，保证画质同源而面貌各异。
**本轮只重做主体几何与依附于几何的特效层，保留已验收的海面 CG 氛围**；相机统一改为手稿式俯视轴测，让上下分层、框架顶面与多个侧面可读。

## 运行

```bash
cd <project>
npm install             # 或复用工作区内已有 node_modules
npm run models          # 重新生成 GLB（改 model-spec.json 后必跑）
npm run dev             # 开发预览
npm run build           # 生产构建
npm run shot            # Playwright 截图（可用 URL/OUT/WAIT 环境变量）
```

## 验收口径

- 构建通过、`window.__diag` 里所有 GLB 加载成功、浏览器控制台零报错
- 截图目检：**主体构造与手稿一致**、明暗层次、雾与辉光不过曝、主题特效依附几何
- **已知限制**：团队实测无头浏览器静置时 `requestAnimationFrame` 完全暂停，截图只能验首屏与零报错；粒子流动、心跳脉动等动效必须在真实 GPU 浏览器中查看

## 验收结果（2026-12-09 第二轮重建，全部通过）

| 项目 | 手稿 | GLB（各 2 个） | 构建 | 终稿截图 | 浏览器 |
|---|---|---|---|---|---|
| `flow-of-information` | 流动的信息.jpg | `flow_bars.glb` / `flow_ring.glb` | ✓ | `qa-final.png` | WebGL2 / 零报错 |
| `bloodline` | 血脉.jpg | `blood_frame.glb` / `blood_vessels.glb` | ✓ | `qa-final.png` | WebGL2 / 零报错 |
| `mirror-one` | 镜面一.jpg | `mirror_cell.glb` / `mirror_figures.glb` | ✓ | `qa-final.png` | WebGL2 / 零报错 |
| `mirror-three` | 镜面三.jpg | `mirror_prisms.glb` / `mirror_rays.glb` | ✓ | `qa-final.png` | WebGL2 / 零报错 |

统一校验：`window.__diag.models` 全部为 true、控制台 `ERRORS 0`、4 项目共享底座 12 个文件哈希逐字节一致（含新生成器）、每项目 `package.json` / `model-spec.json` / `theme.js` 命名一致、各项目 `dist/models/` 均已包含 GLB。

视觉目检结论：
- **流动的信息**：中央双层中空方框 + 内嵌小方环 + 穿心柱完整可读，6 根削尖长柱高低错落且柱身 `1·2·3…` 刻度清晰，水平大椭圆环流环绕主体，数据流光点沿柱轴与环轨流动。
- **血脉**：X 形四臂展开成 X、中心心脏球可见、一根竖柱贯穿到下层承台、4 根削尖桩基，红色有机曲线血管从上层分叉贯穿到桩基垂流，水面赤红涟漪随心跳。
- **镜面一**：单个封闭五边形尖顶体块、表面棱线分区、上部 3 个 / 下部 1 个躺姿 / 侧面 2 个平面简笔火柴人映在镜面上、中部相机切换小方块、外围两道弧环。
- **镜面三**：竖向 2 列 × 3 层格子框架塔 + 格内斜置镜面板 + 底部削尖长腿与红色源点，一条红色 Z 字折线从源点在格间折返上升到塔顶，拐点带冷暖色散。

迭代留档：重建过程截图 `qa-*-rebuilt-v*.png`；构造核对表 `docs/manuscript-geometry-audit.md`；两轮返工的根因与结论见 `docs/task-tickets.md`。
