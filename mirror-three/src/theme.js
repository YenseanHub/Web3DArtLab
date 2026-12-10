/**
 * 《镜面三 · 折射》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 竖向多层格子框架塔 (2 列 × 3 层矩形框, 长短/方向/粗细不同的错落竖柱,
 *       格内斜置镜面板), 一条红色折线从底部源点发射, 在构件之间 Z 字折返、
 *       一次次折射上升, 最终延伸出去。指人生中遇到不同类型的人。
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'mirror-three',
  title: '镜面三 · 折射',
  titleSpaced: '镜 面 三 · 折 射',
  subtitle: 'MIRROR III — REFRACTION',
  poem: '多面体构成立体框架，一条信息的传递经过不同构件<br>有的人错过，有的人碰撞，有的人相遇了<br>人生，不也是这样一次次折转么',
  loadingText: '正 在 追 踪 光 路 …',
  hint: '拖动旋转 · 滚轮缩放',

  // 太阳方向 (落日低角度), 天空 / 海面 / 水面高光共用
  sunDirection: [-0.75, 0.16, -0.6],

  fog: { color: 0x0a1220, density: 0.0012 },

  // 压暗大气: 深黑蓝高空 + 冷灰蓝地平线 (较样板再暗一档)
  sky: {
    sunColor: 0x8396ab,
    horizon:  0x3a4b60,
    mid:      0x16202f,
    top:      0x03060d,
  },

  // 海面: focus = 水下透出的血红能量核, 与冷蓝海面二元对立
  ocean: {
    sunColor:     0x8396ab,
    deepColor:    0x010308,
    shallowColor: 0x07131e,
    horizon:      0x3a4b60,
    mid:          0x16202f,
    top:          0x03060d,
    focusColor:   0xff2a1f,
    fogDensity:   0.0009,
    revealRadius: 7.0,
    footprint:    6.2,
    contactRadius: 4.5,
    focusStrength: 1.15,
  },

  // 提高辉光, 让红色激光有冲击力; 略降阈值保留暗部层次
  post: {
    bloomStrength: 0.86, bloomRadius: 0.5, bloomThreshold: 0.78,
    aperture: 0.00011, maxblur: 0.0045,
    vignette: 1.05, grain: 0.020, aberration: 0.0009, split: 0.85,
    shadowTint: [0.72, 0.86, 1.14],
    highTint:   [1.14, 0.98, 0.92],
  },

  lights: {
    sun:   { color: 0xb9cde0, intensity: 1.6 },
    hemi:  { sky: 0x6f88a6, ground: 0x03060d, intensity: 0.30 },
    rim:   { color: 0xbcd2ea, intensity: 0.9 },
    focus: { color: 0xff2a1f, base: 14, gain: 60, distance: 40 },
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
  environmentIntensity: 0.50,

  debris: { enabled: true,  color: 0x3a4658 },
  snow:   { enabled: true,  color: 0xc9d8ea },
  shafts: { enabled: true,  color: 0xcbd9ec, intensity: 0.040 },
};
