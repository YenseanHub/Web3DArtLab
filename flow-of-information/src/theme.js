/**
 * 《流动的信息》—— 主题契约 (唯一配置入口)
 * 手稿构造: 上下叠置的两个水平方形中空框架 + 穿心竖柱;
 *   框架四角与边中穿过若干长短不一的矩形长柱, 两端削尖, 柱身写满 1·2·3… 与字母;
 *   外圈一道水平椭圆环 (地平线 · 圆环 · 环流)。
 * 场景为纯黑空洞: 无海面 / 天空 / 月光, 数字与信息沿建筑流动 (Three.js 实现)。
 * 几何由 scene/structure.js 按本文件参数程序化搭建, 不再依赖 GLB。
 */
export const THEME = {
  id: 'flow-of-information',
  title: '流动的信息',
  titleSpaced: '流 动 的 信 息',
  subtitle: 'FLOW OF INFORMATION',
  loadingText: '正 在 建 立 通 道 …',
  hint: '拖动旋转 · 滚轮缩放',

  background: 0x000000,

  // 中性布光 (无月光): 主光 + 补光 + 冷色轮廓光, 让框架在黑洞中可读
  lights: {
    ambient: { color: 0x2a3138, intensity: 0.45 },
    key:     { color: 0xf2f5f7, intensity: 1.35, position: [18, 30, 14] },
    fill:    { color: 0x8fa2b5, intensity: 0.45, position: [-22, 8, -14] },
    rim:     { color: 0x6fd2ff, intensity: 0.9, position: [-12, 16, -26] },
  },

  structure: {
    edgeColor: 0x4a5f6a,
    edgeOpacity: 0.3,
    // 双层水平方形中空框架
    upper: { y: 10, half: 9,    t: 1.4, d: 1.2 },
    lower: { y: 4,  half: 10.5, t: 1.5, d: 1.3 },
    // 穿心竖柱
    core: { half: 0.9, y0: 1.5, y1: 13.5 },
    // 长短不一的长柱: 穿过上下两层, 两端削尖; dir 决定数字流向 (+1 向上 / -1 向下)
    beams: [
      { x: -9,    z: -9,    y0: 3,   y1: 27,   w: 0.70, dir:  1 },
      { x: 9,     z: -9,    y0: 5.5, y1: 21,   w: 0.65, dir: -1 },
      { x: -9,    z: 9,     y0: -14, y1: 14,   w: 0.70, dir: -1 },
      { x: 9,     z: 9,     y0: -10, y1: 12.5, w: 0.65, dir:  1 },
      { x: 0,     z: -10.5, y0: -6,  y1: 17.5, w: 0.60, dir:  1 },
      { x: 0,     z: 10.5,  y0: -18, y1: 8,    w: 0.70, dir: -1 },
      { x: -10.5, z: 0,     y0: -4,  y1: 10.5, w: 0.60, dir:  1 },
    ],
    // 一品平面框架: 利用现有长柱作柱, 梁柱刚接 + 节点加腋
    portals: [
      { plane: 'z', at: -9, y: 16, span: [-9, 9], w: 1.2, d: 1.5, colHalf: 0.7, haunchL: 2.4, haunchH: 1.8 },
      { plane: 'x', at: -9, y: 12, span: [-9, 9], w: 1.2, d: 1.5, colHalf: 0.7, haunchL: 2.4, haunchH: 1.8 },
    ],
    // 变截面悬挑梁: 自框架边 / 穿心柱挑出, 根部深、端部浅
    cantilevers: [
      { from: [0, 10.6, 9],      dir: [0, 1],  len: 7,   w: 1.1, d0: 1.7, d1: 0.55 },
      { from: [9, 10.6, 0],      dir: [1, 0],  len: 7,   w: 1.1, d0: 1.7, d1: 0.55 },
      { from: [-10.5, 4.65, 0],  dir: [-1, 0], len: 6.5, w: 1.2, d0: 1.8, d1: 0.6 },
      { from: [0, 4.65, 10.5],   dir: [0, 1],  len: 6.5, w: 1.2, d0: 1.8, d1: 0.6 },
      { from: [0.9, 12.9, 0],    dir: [1, 0],  len: 6,   w: 1.0, d0: 1.5, d1: 0.5 },
    ],
    // 地平线椭圆环
    ring: { radius: 17, y: 7, scale: [1.18, 0.96], tube: 0.05, opacity: 0.5 },
  },

  // 手稿式俯视轴测: 双层方框顶面与长短错落的长柱都可读
  camera: {
    fov: 42,
    position: [38, 32, 45],
    target: [0, 5.5, 0],
    introFrom: [58, 48, 70],
    introTarget: [0, 7, 0],
    minDistance: 8,
    maxDistance: 140,
  },

  post: {
    bloomStrength: 0.7, bloomRadius: 0.4, bloomThreshold: 0.62,
    aperture: 0.00012, maxblur: 0.006,
    vignette: 0.9, grain: 0.013, aberration: 0.0012, split: 0.7,
    shadowTint: [0.80, 0.92, 1.12],
    highTint:   [1.08, 1.00, 0.92],
  },

  // 流动的信息: 数字/字母沿柱身、框架顶面、椭圆环流动
  flow: {
    // BIM 构件数据流 (柱身竖排 / 梁面横排)
    techText: 'BIM · IFC4 · LOD300 · C30 · HRB400 · KL-3(2) 300x600 · Z-1 500x500 · ±0.000 · +3.600 · +16.000 · Φ12@100 · Q355B · M10 · 轴网A-1 · 保护层25 · 抗震二级 · 悬挑L=6.0 · 加腋2.4x1.8 · ',
    techFont: 'bold 62px "Courier New", monospace',
    // 有温度的信息: 只有 BIM / 建筑人才懂的语句 (框架回路循环 / 椭圆环单字环流)
    warmText: '传递每一份美好和鼓励 · 模型零碰撞，愿你今天也无冲突 · 标高对齐，心也对齐 · 保护层25，保护你也是 · 中心文件已同步，想念也是 · 保存了吗？记得保存自己 · 强制性条文：今天也要开心 · 比例尺1:100，关心1:1 · 后浇带终会封闭，等待终会团圆 · 安全网兜底，有人兜底 · 竣工交付的不是楼，是家 · 改图第十八版，依然热爱 · 养护到位，你也要被养护 · 净高足够，梦想也是 · 日照分析通过，你的冬天也暖 · ',
    warmFont: '56px "Songti SC", "SimSun", "Noto Serif SC", serif',
    ringChars: '砼筋模轴标高净跨家光暖',
    speed: 1.5,          // 文字流动速度 (米/秒)
    color: 0x9fe8ff,     // 数据流: 冷青
    warm: 0xffd9a0,      // 温暖语句: 暖琥珀
    opacity: 0.95,
    ringGlyphs: 160,
    ringSpeed: 0.22,
    dotsPerBeam: 22,
  },
};
