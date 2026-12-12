import * as THREE from 'three';

// 倒影泄露记忆: 一座完整柱廊的剪影, 只存在于镜像相机的 layer 2,
// 主相机永远看不见它 —— 水上仍是断柱, 倒影偶尔泄露它曾经完整。
const MEMORY_LAYER = 2;
const PERIOD = 46;      // 泄露周期 (秒)
const WIN_START = 30;   // 窗口起点
const WIN_IN = 3;       // 慢入
const WIN_HOLD = 3;     // 停留
const WIN_OUT = 3;      // 慢出

export function createMemory(scene) {
  const group = new THREE.Group();
  group.name = 'MemoryGhost';

  const mat = new THREE.MeshBasicMaterial({
    color: 0x0b1520,
    transparent: true,
    opacity: 0,
    fog: true,
  });

  const add = (geo, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.layers.set(MEMORY_LAYER);
    group.add(m);
    return m;
  };

  // 完整厅堂: 两列五跨柱 + 额枋 + 横梁 + 顶板, 比现存板凳框架大一圈
  const pillarGeo = new THREE.BoxGeometry(1.8, 9, 1.8);
  const lintelGeo = new THREE.BoxGeometry(1.8, 1.1, 27);
  const crossGeo = new THREE.BoxGeometry(20, 0.9, 1.6);
  const roofGeo = new THREE.BoxGeometry(22, 0.8, 30);
  for (const x of [-9, 9]) {
    for (let i = 0; i < 5; i++) add(pillarGeo, x, 4.5, -12 + i * 6);
    add(lintelGeo, x, 9.5, 0);
  }
  for (let i = 0; i < 5; i++) add(crossGeo, 0, 10.3, -12 + i * 6);
  add(roofGeo, 0, 11.1, 0);

  group.visible = false;
  // 立于板凳后方的远海: 高物体的镜像落在近相机陡视角水面(菲涅尔弱)会看不见,
  // 推远后镜像恰落在海平线前的掠射水区, 剪影衬着亮天空倒影才读得出来
  group.position.set(0, 0, -70);
  scene.add(group);

  // 自有时间轴: 单帧 dt 钳制, 避免长 stall 一帧跳过整个泄露窗口
  let mt = 0;
  const dbg = { mt: 0, ph: -1, o: 0 };
  function update(dt) {
    mt += Math.min(dt, 0.25);
    const ph = mt % PERIOD;
    const o =
      smooth(WIN_START, WIN_START + WIN_IN, ph) *
      (1 - smooth(WIN_START + WIN_IN + WIN_HOLD, WIN_START + WIN_IN + WIN_HOLD + WIN_OUT, ph));
    // 柱廊只存在于镜像相机, 不透明度无需为"水上不抢戏"让步
    mat.opacity = o * 0.9;
    group.visible = o > 0.005;
    dbg.mt = mt; dbg.ph = ph; dbg.o = o;
  }

  // QA / 调试: 立即进入泄露窗口
  function force() { mt = WIN_START + WIN_IN + 0.5; }

  return { group, update, force, dbg };
}

function smooth(a, b, x) {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}
