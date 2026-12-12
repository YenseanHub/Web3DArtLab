import * as THREE from 'three';

/**
 * 构件拾取: 点击柱 / 梁 / 悬挑 / 加腋 弹出 BIM 属性卡 (编号 / 截面 / 配筋 /
 * 体积 / 浇筑 / 养护 / 测温), 末尾附一句行内温暖语句; 选中构件以青色棱线高亮。
 */
export function createPick(renderer, camera, structure, T) {
  const card = document.getElementById('info');
  const body = document.getElementById('info-body');
  const closeBtn = document.getElementById('info-close');
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const down = new THREE.Vector2();
  let highlight = null;

  const warmExtra = [
    '钢筋绑得牢，觉也睡得牢',
    '坍落度刚好，心情也是',
    '振捣密实，幸福也密实',
    '焊缝探伤合格，真心也合格',
    '沉降观测稳定，你也稳定',
  ];
  const phrases = [...T.flow.warmText.split('·').map((s) => s.trim()).filter(Boolean), ...warmExtra];

  function clearHighlight() {
    if (!highlight) return;
    highlight.parent?.remove(highlight);
    highlight.geometry.dispose();
    highlight.material.dispose();
    highlight = null;
  }

  function hide() {
    card.classList.remove('is-on');
    clearHighlight();
  }

  function show(mesh) {
    const d = mesh.userData.info;
    clearHighlight();
    highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 28),
      new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.9, depthWrite: false })
    );
    highlight.position.copy(mesh.position);
    highlight.quaternion.copy(mesh.quaternion);
    highlight.scale.copy(mesh.scale);
    highlight.renderOrder = 19;
    mesh.parent.add(highlight);

    const rows = [
      ['类别', d.kind],
      ['截面', d.section],
      ['长度', `${d.length.toFixed(2)} m`],
      ['混凝土', 'C30 · 清水'],
      ['纵筋', d.rebar],
      ['箍筋', d.stirrup],
      ['体积', `${d.volume} m³`],
      ['浇筑', d.pour],
      ['养护', d.cure],
    ];
    if (d.temp) rows.push(['测温', d.temp]);
    if (d.note) rows.push(['备注', d.note]);
    const warm = phrases[(d.id.length * 7 + d.id.charCodeAt(0)) % phrases.length];
    body.innerHTML =
      `<div class="info-title">${d.id}</div>` +
      rows.map(([k, v]) => `<div class="info-row"><span>${k}</span><b>${v}</b></div>`).join('') +
      `<div class="info-warm">${warm}</div>`;
    card.classList.add('is-on');
  }

  renderer.domElement.addEventListener('pointerdown', (e) => down.set(e.clientX, e.clientY));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;  // 拖拽旋转不触发
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(structure.solids, false)[0];
    if (hit) show(hit.object);
    else hide();
  });
  closeBtn.addEventListener('click', hide);

  return { hide };
}
