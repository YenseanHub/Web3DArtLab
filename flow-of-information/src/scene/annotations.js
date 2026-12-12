import * as THREE from 'three';

/**
 * 图纸标注层 (附加层, 不改主体):
 *  1. 上限 / 下限标高线 + 建筑标高符号 (▽), 含中间层标高;
 *  5. 结构轴网 + 轴号气泡 (1/2/3, A/B/C);
 *  6. 构件标签 + 引出线 (BIM 模型注释式, 循环淡入淡出, 偶有温暖标签)。
 */
export function createAnnotations(scene, structure, T) {
  const group = new THREE.Group();
  group.name = 'DrawAnnotations';
  scene.add(group);
  const cyan = new THREE.Color(T.flow.color);
  const warm = new THREE.Color(T.flow.warm);
  const updaters = [];

  const fmt = (y) => (y === 0 ? '±0.000' : (y > 0 ? '+' : '') + y.toFixed(3));

  // ---------- 1. 标高线 ----------
  const yTop = Math.max(...structure.beams.map((b) => b.y1), structure.core.y1);
  const yBot = Math.min(...structure.beams.map((b) => b.y0), structure.core.y0);
  const levels = [
    { y: yTop, note: '上限', op: 0.5, half: 24 },
    { y: yBot, note: '下限', op: 0.5, half: 24 },
    ...[0, 4, 10, 16].map((y) => ({ y, note: '', op: 0.15, half: 21 })),
  ];
  for (const lv of levels) {
    const h = lv.half;
    const pts = [
      -h, lv.y, -h, h, lv.y, -h,
      h, lv.y, -h, h, lv.y, h,
      h, lv.y, h, -h, lv.y, h,
      -h, lv.y, h, -h, lv.y, -h,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineDashedMaterial({
      color: cyan, transparent: true, opacity: lv.op,
      dashSize: 0.7, gapSize: 0.45, depthWrite: false,
    });
    const line = new THREE.LineSegments(geo, mat);
    line.computeLineDistances();
    group.add(line);
    const tag = makeLevelSprite(`${fmt(lv.y)}${lv.note ? '  ' + lv.note : ''}`, cyan);
    // 上限签在前边偏右 (画面左上), 其余在左边中点 (画面左中): 避开诗签 / 柱列 / 画缘
    if (lv.note === '上限') tag.position.set(12, lv.y, h);
    else if (lv.note === '下限') tag.position.set(-h, lv.y, 6);
    else tag.position.set(-h, lv.y, 0);
    tag.material.opacity = lv.op + 0.2;
    group.add(tag);
  }

  // ---------- 5. 轴网 + 轴号气泡 ----------
  const gy = 3.2;
  const ext = 14;
  const gridMat = new THREE.LineBasicMaterial({
    color: cyan, transparent: true, opacity: 0.14, depthWrite: false,
  });
  const axes = [-9, 0, 9];
  const bubbleChars = [['1', '2', '3'], ['A', 'B', 'C']];
  axes.forEach((a, i) => {
    for (const [dir, chars] of [[0, bubbleChars[0]], [1, bubbleChars[1]]]) {
      const p = dir === 0
        ? [-ext, gy, a, ext, gy, a]
        : [a, gy, -ext, a, gy, ext];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      group.add(new THREE.LineSegments(g, gridMat));
      for (const s of [-1, 1]) {
        const bx = dir === 0 ? s * (ext + 1) : a;
        const bz = dir === 0 ? a : s * (ext + 1);
        const circle = new THREE.LineLoop(
          new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
            Array.from({ length: 32 }, (_, k) => {
              const ang = (k / 32) * Math.PI * 2;
              return [Math.cos(ang) * 0.8, 0, Math.sin(ang) * 0.8];
            }).flat(), 3)),
          gridMat
        );
        circle.position.set(bx, gy, bz);
        group.add(circle);
        const ch = makeTagSprite(chars[i], cyan, false, 96);
        ch.sprite.position.set(bx, gy + 0.05, bz);
        ch.sprite.scale.set(1.1, 1.1, 1);
        ch.sprite.material.opacity = 0.5;
        group.add(ch.sprite);
      }
    }
  });

  // ---------- 6. 构件标签 + 引出线 ----------
  const pb = structure.portalBeams[0];
  const pb2 = structure.portalBeams[1];
  const q = structure.cantilevers[0];
  const tagDefs = [
    { kind: 'level', at: [pb2.x, pb2.topY, 6] },
    { at: [-9, 20, -9], off: [-4, 2.5, -3], text: 'Z-1 500x500', warm: false },
    { kind: 'level', at: [q.x + q.dirX * q.len, q.topY, q.z + q.dirZ * q.len] },
    { kind: 'level', at: [0, structure.frames[1].topY, structure.frames[1].c] },
    { at: [pb.x - 6, pb.y - 1.2, pb.z], off: [-3, -2, 4], text: '加腋2.4x1.8', warm: false },
    { at: [0, structure.core.y1, 0], off: [3.5, 2, -3], text: '穿心柱 C30', warm: false },
    { at: [4, structure.frames[1].topY, structure.frames[1].c], off: [4, 2.5, 4], text: '养护中，请勿打扰', warm: true },
    { at: [-9, 0, 9], off: [-4, 2, 4], text: '钢筋绑扎完成，待隐蔽验收', warm: true },
  ];
  tagDefs.forEach((d, i) => {
    const col = d.warm ? warm : cyan;
    const anchor = new THREE.Vector3(...d.at);
    if (d.kind === 'level') {
      // 水平构件顶面: 国标标高符号, 三角尖点落点即标高, 不拉引线
      const sym = makeLevelSprite(fmt(d.at[1]), col);
      sym.position.copy(anchor);
      sym.material.opacity = 0.8;
      group.add(sym);
      return;
    }
    const tagPos = anchor.clone().add(new THREE.Vector3(...d.off));
    const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
      [...anchor.toArray(), ...tagPos.toArray()], 3));
    const lm = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false });
    group.add(new THREE.LineSegments(lg, lm));
    const tag = makeTagSprite(d.text, col, true);
    tag.sprite.position.copy(tagPos);
    group.add(tag.sprite);
    const period = 24, win = 8, phase = i * 3.4;
    updaters.push((t) => {
      const u = ((t + phase) % period) / win;
      const op = u < 1 ? Math.sin(Math.PI * u) : 0;
      lm.opacity = op * 0.5;
      tag.sprite.material.opacity = op * 0.9;
    });
  });

  return {
    group,
    update(t) { for (const u of updaters) u(t); },
  };
}

// 国标标高符号: 45° 开口三角 (尖点向下) + 水平尾线, 数值书于尾线上方;
// sprite.center 锚在三角尖点, 落点即构件顶面标高
function makeLevelSprite(text, color) {
  const fontPx = 56;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = `${fontPx}px "Songti SC", "SimSun", "Noto Serif SC", serif`;
  g.font = font;
  const tw = Math.ceil(g.measureText(text).width);
  const W = tw + 96, H = 112;
  cv.width = W; cv.height = H;
  const gg = cv.getContext('2d');
  const css = `#${color.getHexString()}`;
  gg.strokeStyle = css;
  gg.lineWidth = 3;
  gg.beginPath();
  gg.moveTo(2, H - 34);
  gg.lineTo(24, H - 12);
  gg.lineTo(46, H - 34);
  gg.moveTo(24, H - 12);
  gg.lineTo(W - 6, H - 12);
  gg.stroke();
  gg.font = font;
  gg.fillStyle = css;
  gg.textBaseline = 'alphabetic';
  gg.textAlign = 'left';
  gg.fillText(text, 54, H - 24);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 });
  const sprite = new THREE.Sprite(mat);
  const hWorld = 1.5;
  sprite.scale.set(hWorld * (W / H), hWorld, 1);
  sprite.center.set(24 / W, 12 / H);
  return sprite;
}

// 文字标签 sprite: border=true 为构件标签框, 否则纯文字 (标高 / 轴号)
export function makeTagSprite(text, color, border, fontPx = 56) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = `${fontPx}px "Songti SC", "SimSun", "Noto Serif SC", serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + (border ? 56 : 24);
  cv.width = w;
  cv.height = fontPx + 40;
  const gg = cv.getContext('2d');
  gg.font = font;
  gg.textBaseline = 'middle';
  gg.textAlign = 'left';
  const css = `#${color.getHexString()}`;
  if (border) {
    gg.strokeStyle = css;
    gg.lineWidth = 3;
    gg.strokeRect(4, 4, w - 8, cv.height - 8);
  }
  gg.fillStyle = css;
  gg.fillText(text, border ? 28 : 12, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, opacity: 0.9,
  });
  const sprite = new THREE.Sprite(mat);
  const hWorld = 1.3;
  sprite.scale.set(hWorld * (w / cv.height), hWorld, 1);
  return { sprite, canvas: cv };
}
