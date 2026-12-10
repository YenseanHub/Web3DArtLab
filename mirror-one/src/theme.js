/**
 * 《镜面一 · 映射》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 单个封闭多边形体块 —— 上部尖顶五边形 + 下部矩形, 表面被棱线划分成
 *       多块镜面区域; 各镜面上映着不同姿态的平面简笔火柴人 (工作 / 生活缩影),
 *       内外反差、不同的反射; 外围 2 圈大椭圆弧线。
 *       「主体结构是一个多边镜面效果的体块…通过镜子一样的构件体, 来反射工程人的生活」
 *       标注: 内外反差 / 不同的反射 / 镜面周围 / 环境贴图 / 镜面效果、反应人生百态
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'mirror-one',
  title: '镜面一 · 映射',
  titleSpaced: '镜 面 一 · 映 射',
  subtitle: 'MIRROR I — REFLECTION',
  poem: '主体是一个多边镜面效果的体块<br>内外反射着工程人不同的工作与生活场景<br>通过镜子一样的构件体，反应人生百态',
  loadingText: '正 在 折 叠 镜 面 …',
  hint: '拖动旋转 · 滚轮缩放',

  // 太阳方向 (低角度侧光), 天空 / 海面 / 镜面高光共用
  sunDirection: [-0.75, 0.16, -0.6],

  fog: { color: 0x0a1220, density: 0.0012 },

  // 深蓝暗调: 压暗天穹, 半透镜面与暖白人影才有对比度
  sky: {
    sunColor: 0xa8c0d8,
    horizon:  0x50647c,
    mid:      0x1b2838,
    top:      0x070c16,
  },

  // 海面: sunColor / horizon / mid 与 sky 完全一致, 避免海天分层
  ocean: {
    sunColor:     0xa8c0d8,
    deepColor:    0x03060a,
    shallowColor: 0x101b26,
    horizon:      0x50647c,
    mid:          0x1b2838,
    top:          0x070c16,
    focusColor:   0xdfe9f5,
    fogDensity:   0.0009,
    revealRadius: 7.0,
    footprint:    6.2,
    contactRadius: 4.5,
    focusStrength: 1.15,
  },

  // 收紧辉光, 保持镜面反射锐利
  post: {
    bloomStrength: 0.56, bloomRadius: 0.5, bloomThreshold: 0.82,
    aperture: 0.00011, maxblur: 0.0045,
    vignette: 1.05, grain: 0.020, aberration: 0.0009, split: 0.85,
    shadowTint: [0.78, 0.92, 1.14],
    highTint:   [1.10, 1.02, 0.92],
  },

  lights: {
    sun:   { color: 0xdde8f4, intensity: 1.6 },
    hemi:  { sky: 0x9fb6cc, ground: 0x050a12, intensity: 0.30 },
    rim:   { color: 0xeaf2fb, intensity: 0.8 },
    focus: { color: 0xdfe9f5, base: 14, gain: 60, distance: 40 },
  },

  // 手稿式正面轴测: 同时看到五边形尖顶面、下部矩形正面与左右斜侧面上的镜面人影
  camera: {
    fov: 42,
    position: [24, 20, 42],
    target: [0, 9, 0],
    introFrom: [44, 34, 74],
    introTarget: [0, 9, 0],
    minDistance: 10,
    maxDistance: 180,
  },

  // Blender / Node 双轨生成, GLTFLoader 加载
  // 不用 concrete: 避免 main.js 覆盖镜面 / 人形的 PBR 参数
  models: [
    { url: '/models/mirror_cell.glb',    name: 'cell',    material: 'metal' },
    { url: '/models/mirror_figures.glb', name: 'figures', material: 'silhouette' },
  ],

  focusPosition: [0, 3, 2],
  environmentIntensity: 0.55,

  debris: { enabled: true,  color: 0x5a6b7d },
  snow:   { enabled: true,  color: 0xc9d8e8 },
  shafts: { enabled: true,  color: 0xd2e0ee, intensity: 0.040 },
};
