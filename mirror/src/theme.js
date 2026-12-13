/**
 * 《镜面一 · 映射》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 水平五边形棱柱镜面体块 (顶面水平正五边形 + 竖直侧面镜面),
 *       内外反差 / 不同的反射 / 相机切换 / 环境贴图 / 镜面效果、反应人生百态。
 * 用户 2026-12-12 指定: 不要海水、月光、飘雪、弧环 —— 干净棚拍环境,
 * 镜面靠 CubeCamera 实时反射 (渐变背景 + 地面 + 仅镜内可见的柔光箱)。
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'mirror',
  title: '镜面一 · 映射',
  titleSpaced: '镜 面 一 · 映 射',
  subtitle: 'MIRROR I — REFLECTION',
  poem: '外面是光鲜的工程现场<br>里面是不为人知的深夜与心酸<br>一面透视镜，照见真实的工程人',
  loadingText: '正 在 折 叠 镜 面 …',
  hint: '拖动旋转 · 滚轮缩放 · 点击相机切换内外',

  // 棚拍主光 (中性白, 高机位), 无月光氛围
  sunDirection: [-0.5, 0.75, 0.4],

  fog: { color: 0x14161a, density: 0 },

  // 关闭天空穹顶 (含月轮) 与海面
  sky: { enabled: false },
  ocean: { enabled: false },
  depth: { snow: false, roots: false, shafts: false },
  debris: { enabled: false, color: 0x5a6b7d },
  shafts: { enabled: false, color: 0xd2e0ee, intensity: 0 },

  // 棚拍: 石墨渐变背景 + 哑光地面 + 仅镜内可见柔光箱 (layer 1)
  studio: {
    top: '#22262c',
    bottom: '#565c64',
    ground: 0x24282d,
    softboxes: [
      { pos: [-26, 22, 14], size: [26, 14], color: 0xb9c2cc },
      { pos: [24, 18, -12], size: [22, 12], color: 0xb9c2cc },
      { pos: [4, 26, -24], size: [30, 10], color: 0xb9c2cc },
      // 落在顶面反射方向上的窄柔光箱 (顶面局部光带, 不过曝)
      { pos: [0, 14, -30], size: [18, 1.6], color: 0xb9c2cc },
      // 地面环形灯带: 落在各侧面反射方向上 (侧面水平亮带)
      { ring: true, inner: 8, outer: 15, color: 0xcfd6dd },
    ],
  },

  post: {
    bloomStrength: 0.30, bloomRadius: 0.5, bloomThreshold: 0.9,
    aperture: 0.00006, maxblur: 0.003,
    vignette: 0.85, grain: 0.010, aberration: 0.0006, split: 0.6,
    shadowTint: [0.92, 0.96, 1.04],
    highTint:   [1.04, 1.01, 0.97],
  },

  lights: {
    sun:   { color: 0xf4f6f8, intensity: 1.6 },
    hemi:  { sky: 0x9aa0a8, ground: 0x14161a, intensity: 0.4 },
    rim:   { color: 0xdfe4ea, intensity: 0.6 },
    focus: { color: 0xdfe9f5, base: 0, gain: 0, distance: 40 },
  },

  // 手稿式俯视轴测: 水平五边形顶面 + 前 / 左前 / 右前三个竖直侧面同时可读
  camera: {
    fov: 42,
    position: [0, 24, 44],
    target: [0, 4.5, 0],
    introFrom: [0, 36, 64],
    introTarget: [0, 4.5, 0],
    minDistance: 12,
    maxDistance: 120,
  },

  // 手稿「相机切换」: 外部 = 对外镜面 (反射环境), 内部 = 真实写照 (暖色生活场景)
  interior: {
    position: [0, 5.2, -4.6],
    target: [0, 4.8, 0],
    fov: 55,
    minDistance: 1.0,
    maxDistance: 5.5,
    minPolarAngle: Math.PI * 0.3,
    maxPolarAngle: Math.PI * 0.7,
    transition: 1.5,
    light: { color: 0xffd7a8, intensity: 120, distance: 26, pos: [0, 7.5, 0] },
    hintIn:  '内心 · 不为人知的一面 · 右下按钮返回外部',
    hintOut: '拖动旋转 · 滚轮缩放 · 右下按钮进入内心',
  },

  models: [
    { url: '/models/mirror_cell.glb',    name: 'cell',    material: 'metal' },
    { url: '/models/mirror_figures.glb', name: 'figures', material: 'silhouette' },
  ],

  focusPosition: [0, 5, 0],
  environmentIntensity: 1.0,
};
