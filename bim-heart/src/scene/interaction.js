import * as THREE from 'three';

// 现状: 只有 layer 1 的标记网格参与射线, 海面/天空/雪/光柱留在 layer 0 不参与拾取.
const PICK_LAYER = 1;
const CLICK_SLOP = 5;
const PICK_INTERVAL = 16;

const INFO = {
  heart:  { title: '赤诚之心', desc: '水面之下，仍有温度' },
  frame:  { title: '沉默的框架', desc: '四柱围合，守着一场未落座的等待' },
  debris: { title: '漂散的残骸', desc: '曾属于整体，如今各自浮沉' },
};

// 现状: wide=拉远全景, heart=推近水下心脏, horizon=贴水面看海平线.
const VIEWS = [
  { id: 'view-wide', name: 'wide', label: '全景' },
  { id: 'view-heart', name: 'heart', label: '心脏' },
  { id: 'view-horizon', name: 'horizon', label: '海平线' },
];

function classify(object) {
  let n = object;
  while (n) {
    const name = String(n.name || '').toLowerCase();
    if (name.indexOf('heart') !== -1) return 'heart';
    if (name.indexOf('debris') !== -1) return 'debris';
    if (name.indexOf('frame') !== -1 || name.indexOf('slab') !== -1 ||
        name.indexOf('bench') !== -1 || name.indexOf('pillar_') !== -1) return 'frame';
    n = n.parent;
  }
  // 现状: 心脏材质为红色自发光 Physical, 作为命名之外的兜底.
  const m = object.material;
  if (m && m.isMeshPhysicalMaterial && m.emissive &&
      m.emissive.r > 0.6 && m.emissive.g < 0.25 && m.transmission > 0) return 'heart';
  return null;
}

// 现状: 结构由 index.html 提供; 缺失时自建并登记, dispose 只移除自建节点.
function ensureUI() {
  const owned = [];
  const make = (tag, id, parent) => {
    const el = document.createElement(tag);
    el.id = id;
    parent.appendChild(el);
    owned.push(el);
    return el;
  };

  let info = document.getElementById('info');
  let infoTitle, infoDesc;
  if (!info) {
    info = make('div', 'info', document.body);
    info.setAttribute('role', 'status');
    infoTitle = make('div', 'info-title', info);
    infoDesc = make('div', 'info-desc', info);
  } else {
    infoTitle = document.getElementById('info-title') || make('div', 'info-title', info);
    infoDesc = document.getElementById('info-desc') || make('div', 'info-desc', info);
  }

  let views = document.getElementById('views');
  if (!views) views = make('div', 'views', document.body);

  const buttons = VIEWS.map((v) => {
    let el = document.getElementById(v.id);
    if (!el) {
      el = make('button', v.id, views);
      el.type = 'button';
      el.textContent = v.label;
      el.dataset.view = v.name;
    }
    return { el, name: v.name };
  });

  info.style.display = '';
  views.style.display = '';
  return { info, infoTitle, infoDesc, views, buttons, owned };
}

export function createInteraction({ scene, camera, renderer, controls, onPulse, onView }) {
  const canvas = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(PICK_LAYER);
  const ndc = new THREE.Vector2();
  const ui = ensureUI();
  const marked = [];

  // 现状: 逐个登记标记网格, dispose 时连同已移出 scene 的对象一并还原.
  function markPickable() {
    scene.traverse((o) => {
      if (!o.isMesh || o.userData.__pickKind) return;
      const kind = classify(o);
      if (!kind) return;
      o.layers.enable(PICK_LAYER);
      o.userData.__pickKind = kind;
      marked.push(o);
    });
  }

  let targetAlpha = 0;
  let alpha = 0;
  let lastT = null;
  let lastPickAt = 0;
  let currentKind = null;
  let activePointer = null;
  let disposed = false;

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    markPickable();
    const hits = raycaster.intersectObject(scene, true);
    for (const h of hits) {
      const kind = h.object.userData.__pickKind || classify(h.object);
      if (kind && INFO[kind]) return kind;
    }
    return null;
  }

  function showInfo(kind) {
    if (!kind) { targetAlpha = 0; return; }
    if (currentKind !== kind) {
      ui.infoTitle.textContent = INFO[kind].title;
      ui.infoDesc.textContent = INFO[kind].desc;
      currentKind = kind;
    }
    targetAlpha = 1;
  }

  function onPointerMove(e) {
    if (disposed || (activePointer && e.pointerId !== activePointer.id)) return;
    const now = performance.now();
    if (now - lastPickAt < PICK_INTERVAL) return;
    lastPickAt = now;
    showInfo(pick(e.clientX, e.clientY));
  }

  function onPointerDown(e) {
    // 现状: 新指针可接管, 避免丢失 pointerup 后交互卡死.
    if (disposed || (activePointer && e.pointerId === activePointer.id)) return;
    if (controls && controls.enabled === false) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    lastPickAt = performance.now();
    showInfo(pick(e.clientX, e.clientY));
  }

  function onPointerUp(e) {
    if (disposed || !activePointer || e.pointerId !== activePointer.id) return;
    const dx = e.clientX - activePointer.x;
    const dy = e.clientY - activePointer.y;
    activePointer = null;
    // 现状: 位移 >= 5px 视为 OrbitControls 拖拽, 不触发任何交互.
    if (dx * dx + dy * dy >= CLICK_SLOP * CLICK_SLOP) return;
    const kind = pick(e.clientX, e.clientY);
    showInfo(kind);
    if (kind === 'heart' && typeof onPulse === 'function') onPulse();
  }

  function onPointerCancel(e) {
    if (activePointer && e.pointerId === activePointer.id) activePointer = null;
  }

  function onPointerLeave(e) {
    if (!disposed && e.pointerType === 'mouse' && !activePointer) targetAlpha = 0;
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onViewClick(name, el) {
    if (disposed) return;
    for (const b of ui.buttons) b.el.classList.toggle('is-active', b.el === el);
    if (typeof onView === 'function') onView(name);
  }

  const viewHandlers = ui.buttons.map(({ el, name }) => {
    const h = () => onViewClick(name, el);
    el.addEventListener('click', h);
    return { el, h };
  });

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  ui.views.addEventListener('contextmenu', onContextMenu);

  function update(t) {
    if (disposed) return;
    const time = typeof t === 'number' ? t : performance.now() / 1000;
    const dt = lastT === null ? 1 / 60 : Math.min(Math.max(time - lastT, 0), 0.1);
    lastT = time;
    alpha += (targetAlpha - alpha) * (1 - Math.exp(-dt * 9));
    if (Math.abs(alpha - targetAlpha) < 0.002) alpha = targetAlpha;
    ui.info.style.opacity = String(alpha);
    ui.info.style.visibility = alpha < 0.01 ? 'hidden' : 'visible';
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    ui.views.removeEventListener('contextmenu', onContextMenu);
    for (const v of viewHandlers) v.el.removeEventListener('click', v.h);
    for (const v of ui.buttons) v.el.classList.remove('is-active');
    for (const o of marked) {
      o.layers.disable(PICK_LAYER);
      delete o.userData.__pickKind;
    }
    marked.length = 0;
    for (const el of ui.owned) el.remove();
    ui.infoTitle.textContent = '';
    ui.infoDesc.textContent = '';
    ui.info.style.display = 'none';
    ui.views.style.display = 'none';
    activePointer = null;
  }

  return { update, dispose };
}
