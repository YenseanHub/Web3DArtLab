/**
 * 《血脉》—— 主题契约 (唯一需要按项目修改的配置文件)
 * 手稿: 上下两层整体构架 —— 上层 X 形交叉粗臂如张开的手臂, 中心是心脏;
 *       一根竖直粗柱贯穿而下; 下层水平方形承台 + 4 根垂直削尖桩基。
 *       红色有机血管从心脏沿四臂发散分叉, 并向下贯穿承台、沿桩基垂流到柱尖。
 *       「刚壮不透明 / 用半透明看见内部血脉流动」: 冷硬外表之下是炽热血肉。
 *
 * 本文件只描述「参数」, 几何定义在 model-spec.json (Blender / Node 双轨共用)。
 */
export const THEME = {
  id: 'bloodline',
  title: '血脉',
  titleSpaced: '血 脉',
  subtitle: 'BLOODLINE',
  poem: '世人眼中，我们是冷酷的砖，是没有生命的一个个结构体<br>但在这外表之下，可见我们流动的血脉<br>我们是支撑起都市人们的血肉之躯',
  loadingText: '正 在 唤 醒 血 脉 …',
  hint: '拖动旋转 · 滚轮缩放',

  // 太阳方向 (落日低角度), 天空 / 海面 / 水面高光共用
  sunDirection: [-0.75, 0.16, -0.6],

  fog: { color: 0x0a1220, density: 0.0009 },

  // 压暗大气: 深蓝黑夜色 + 冷灰蓝地平线, 建立 CG 明暗层次
  sky: {
    sunColor: 0x9fb6c8,
    horizon:  0x33455a,
    mid:      0x14202e,
    top:      0x040810,
  },

  // 海面: focus = 水下透出的赤红心脏, 与冷蓝海面二元对立
  ocean: {
    sunColor:     0x9fb6c8,
    deepColor:    0x02050a,
    shallowColor: 0x071520,
    horizon:      0x33455a,
    mid:          0x14202e,
    top:          0x040810,
    focusColor:   0xff2a12,
    fogDensity:   0.0009,
    revealRadius: 7.0,
    footprint:    6.2,
    contactRadius: 4.5,
    focusStrength: 1.15,
  },

  // 收紧辉光, 让血管呈清晰细线而非发光云; 其余避免亮部扩散成灰雾
  post: {
    bloomStrength: 0.62, bloomRadius: 0.5, bloomThreshold: 0.82,
    aperture: 0.00011, maxblur: 0.0045,
    vignette: 1.05, grain: 0.020, aberration: 0.0009, split: 0.85,
    shadowTint: [0.80, 0.90, 1.12],
    highTint:   [1.12, 1.00, 0.90],
  },

  lights: {
    sun:   { color: 0xcddced, intensity: 1.75 },
    hemi:  { sky: 0x8ea9c8, ground: 0x050a12, intensity: 0.35 },
    rim:   { color: 0xdce9f7, intensity: 1.05 },
    focus: { color: 0xff2a12, base: 14, gain: 60, distance: 40 },
  },

  // 手稿式俯视轴测 (~30°): 上层 X 形四臂在画面里展开成 X, 同时看到下层承台与四根削尖桩基
  camera: {
    fov: 42,
    position: [30, 32, 40],
    target: [0, 13, 0],
    introFrom: [52, 50, 72],
    introTarget: [0, 13, 0],
    minDistance: 10,
    maxDistance: 180,
  },

  // Blender / Node 双轨生成, GLTFLoader 加载
  models: [
    { url: '/models/blood_frame.glb',   name: 'frame',   material: 'concrete' },
    { url: '/models/blood_vessels.glb', name: 'vessels', material: 'vessel' },
  ],

  focusPosition: [0, 12, 0],
  environmentIntensity: 0.55,

  debris: { enabled: true,  color: 0x46586b },
  snow:   { enabled: true,  color: 0xd6e6f2 },
  shafts: { enabled: true,  color: 0xdce9f7, intensity: 0.045 },
};
