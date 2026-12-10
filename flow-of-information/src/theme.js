/**
 * 《流动的信息》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 中央上下叠置的两个方形中空框架 + 一根穿心竖柱, 构成双层立方框架;
 *       周围 6 根长短不一、顶端削尖的竖直长柱, 柱身刻 1·2·3… 的标尺;
 *       一个水平大椭圆环流环绕主体中部。信息沿框架与通道川流不息。
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'flow-of-information',
  title: '流动的信息',
  titleSpaced: '流 动 的 信 息',
  subtitle: 'FLOW OF INFORMATION',
  poem: '有长短不一的框架，串联起场地、信息、建筑<br>地平线上的圆环不息环流，沟通上下层<br>信息在建筑中流动，传播着每一份美好与鼓励',
  loadingText: '正 在 建 立 通 道 …',
  hint: '拖动旋转 · 滚轮缩放',

  // 太阳方向 (落日低角度), 天空 / 海面 / 水面高光共用
  sunDirection: [-0.75, 0.16, -0.6],

  fog: { color: 0x0a1220, density: 0.0012 },

  // 压暗大气: 深蓝黑高空 + 冷灰蓝地平线, 建立 CG 明暗层次
  sky: {
    sunColor: 0x9fb6c8,
    horizon:  0x4a5e73,
    mid:      0x1e2c40,
    top:      0x050a14,
  },

  // 海面: focus = 水下透出的主题焦点 (暖橙能量核, 与冷蓝海面二元对立)
  ocean: {
    sunColor:     0x9fb6c8,
    deepColor:    0x02060c,
    shallowColor: 0x0a1c28,
    horizon:      0x4a5e73,
    mid:          0x1e2c40,
    top:          0x050a14,
    focusColor:   0xffa63c,
    fogDensity:   0.0009,
    revealRadius: 7.0,
    footprint:    6.2,
    contactRadius: 4.5,
    focusStrength: 1.15,
  },

  // 收紧辉光, 避免亮部扩散成灰雾
  post: {
    bloomStrength: 0.62, bloomRadius: 0.5, bloomThreshold: 0.82,
    aperture: 0.00011, maxblur: 0.0045,
    vignette: 1.05, grain: 0.020, aberration: 0.0009, split: 0.85,
    shadowTint: [0.78, 0.92, 1.14],
    highTint:   [1.10, 1.02, 0.92],
  },

  lights: {
    sun:   { color: 0xcddced, intensity: 1.9 },
    hemi:  { sky: 0x8ea9c8, ground: 0x050a12, intensity: 0.35 },
    rim:   { color: 0xdce9f7, intensity: 1.0 },
    focus: { color: 0xff9a3c, base: 14, gain: 60, distance: 40 },
  },

  // 手稿式俯视轴测 (~28°): 中央双层中空方框的顶面与内嵌小方环可读, 6 根削尖柱高低错落
  camera: {
    fov: 42,
    position: [32, 34, 42],
    target: [0, 11, 0],
    introFrom: [58, 52, 76],
    introTarget: [0, 11, 0],
    minDistance: 10,
    maxDistance: 180,
  },

  // Blender / Node 双轨生成, GLTFLoader 加载
  models: [
    { url: '/models/flow_bars.glb', name: 'bars', material: 'concrete' },
    { url: '/models/flow_ring.glb', name: 'ring',  material: 'metal' },
  ],

  focusPosition: [0, 8, 0],
  environmentIntensity: 0.55,

  debris: { enabled: true,  color: 0x46586b },
  snow:   { enabled: true,  color: 0xd6e6f2 },
  shafts: { enabled: true,  color: 0xdce9f7, intensity: 0.045 },
};
