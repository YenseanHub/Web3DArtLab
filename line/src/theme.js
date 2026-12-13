/**
 * 《镜面三 · 折射》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 混凝土框架塔 (2 列 × 3 层矩形框, 长短/方向/粗细错落的柱/斜撑/短梁,
 *       格内斜置混凝土薄板)。每个构件 = 一个人。红线由 motif.js 运行时
 *       物理反射生成: 密切联系 / 失联 / 错过 / 停留 四类关系。
 * 本轮: 去掉海水、月光、飘雪 —— 中性画廊光 + 哑光混凝土地面。
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'line',
  title: '镜面三 · 折射',
  titleSpaced: '镜 面 三 · 折 射',
  subtitle: 'MIRROR III — REFRACTION',
  poem: '多面体构成立体框架，一条信息的传递经过不同构件<br>有的人错过，有的人碰撞，有的人相遇了<br>人生，不也是这样一次次折转么',
  loadingText: '正 在 追 踪 光 路 …',
  hint: '拖动旋转 · 滚轮缩放 · 点击构件查看它的联系',

  // 主光方向: 高位斜射的画廊键光 (不再是低角度落日/月光)
  sunDirection: [0.55, 0.72, 0.42],

  fog: { color: 0x0a0b0d, density: 0.0016 },

  // 中性暗灰天穹: sunColor 置黑 = 去掉月盘与光晕, 只留渐变与稀星
  sky: {
    sunColor: 0x000000,
    horizon:  0x23262b,
    mid:      0x121418,
    top:      0x050608,
  },

  // 海水关闭 (本轮手稿方向: 只要混凝土框架与红线)
  ocean: { enabled: false },

  // 辉光: 红线是唯一的发光体, 阈值放低让 HDR 红线起晕
  post: {
    bloomStrength: 0.9, bloomRadius: 0.55, bloomThreshold: 0.5,
    aperture: 0.00011, maxblur: 0.0045,
    vignette: 1.0, grain: 0.018, aberration: 0.0009, split: 0.45,
    shadowTint: [0.96, 0.98, 1.04],
    highTint:   [1.06, 1.00, 0.94],
  },

  lights: {
    sun:   { color: 0xffe9d2, intensity: 1.7 },
    hemi:  { sky: 0x8b929c, ground: 0x141517, intensity: 0.38 },
    rim:   { color: 0xcfd8e4, intensity: 0.5 },
    focus: { color: 0xff2a1f, base: 10, gain: 40, distance: 40 },
  },

  // 手稿式正面轴测 (~15° 俯): 竖向格子塔的高度、2 列 3 层与 Z 字折线都要完整入画
  camera: {
    fov: 42,
    position: [26, 24, 52],
    target: [0, 14, 0],
    introFrom: [46, 40, 88],
    introTarget: [0, 14, 0],
    minDistance: 10,
    maxDistance: 180,
  },

  // Blender / Node 双轨生成, GLTFLoader 加载
  models: [
    { url: '/models/mirror_prisms.glb', name: 'prisms', material: 'concrete' },
    { url: '/models/mirror_rays.glb',  name: 'rays',   material: 'metal' },
  ],

  focusPosition: [0, 6, 2],
  environmentIntensity: 0.42,

  // 漂浮残骸 / 飘雪 / 水下光柱 / 体积月光: 全部关闭
  debris: { enabled: false, color: 0x3a4658 },
  snow:   { enabled: false, color: 0xc9d8ea },
  depth:  { snow: false, roots: false, shafts: false },
  shafts: { enabled: false, color: 0xcbd9ec, intensity: 0.040 },

  // 关系毛线 (motif.js): 六种联系的颜色 / 流速 / 文案
  threads: {
    seed: 20261213,
    types: {
      bundle:  { color: [1.7, 0.12, 0.07], yarnColor: 0xa82418, speed: 4.2, label: '多股联系' },
      fragile: { color: [0.8, 0.08, 0.06], yarnColor: 0x6a1a12, speed: 2.2, label: '脆弱一线' },
      curved:  { color: [1.5, 0.12, 0.08], yarnColor: 0x9c2418, speed: 3.2, label: '弯曲牵连' },
      lost:    { color: [1.35, 0.10, 0.06], yarnColor: 0x8e1f14, speed: 5.0, label: '失联' },
      multi:   { color: [1.5, 0.13, 0.08], yarnColor: 0xa02a1c, speed: 3.8, label: '多向联系' },
      fraying: { color: [1.5, 0.12, 0.08], yarnColor: 0x9c2418, speed: 2.6, label: '将断未断' },
    },
    escapeLen: 36,
    maxBounces: 14,
  },
};
