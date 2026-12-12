import * as THREE from 'three';

/**
 * 清水混凝土材质: 程序化 color / normal / roughness 三贴图。
 * 贴图一幅 = 3m x 3m (两块 1.5m 模板): 模板拼缝 + 对拉螺栓孔 + 骨料斑驳。
 * worldUV 按世界坐标重铺 UV, 保证梁 / 柱 / 挑梁各面纹理比例一致。
 */
export const CONCRETE_SCALE = 3;

export function makeConcreteMaterial() {
  const { map, normalMap, roughnessMap } = makeConcreteMaps();
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap,
    roughness: 1.0, metalness: 0.0,
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
  // 菲涅尔边缘冷光: 科幻 CG 的材质轮廓, 极淡不破坏清水混凝土
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float fres = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
       totalEmissiveRadiance += vec3(0.10, 0.35, 0.45) * fres * 0.22;`
    );
  };
  return mat;
}

export function worldUV(geo, scale = CONCRETE_SCALE) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; }
    else if (nx >= nz) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function makeConcreteMaps() {
  const S = 512;
  const color = document.createElement('canvas');
  const height = document.createElement('canvas');
  const rough = document.createElement('canvas');
  for (const c of [color, height, rough]) { c.width = S; c.height = S; }
  const gc = color.getContext('2d');
  const gh = height.getContext('2d');
  const gr = rough.getContext('2d');

  // 底色: 暖灰清水混凝土
  gc.fillStyle = '#8b8881';
  gc.fillRect(0, 0, S, S);
  gh.fillStyle = '#808080';
  gh.fillRect(0, 0, S, S);
  gr.fillStyle = '#ebebeb';
  gr.fillRect(0, 0, S, S);

  // 骨料斑驳: 大块云斑 + 细 speckle
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 240; i++) {
    const x = rnd() * S, y = rnd() * S, r = 12 + rnd() * 60;
    const d = Math.floor((rnd() - 0.5) * 34);
    gc.fillStyle = `rgba(${150 + d},${148 + d},${141 + d},0.10)`;
    gc.beginPath(); gc.ellipse(x, y, r, r * (0.5 + rnd() * 0.8), rnd() * 3, 0, 7); gc.fill();
    gh.fillStyle = `rgba(${128 + d},${128 + d},${128 + d},0.16)`;
    gh.beginPath(); gh.ellipse(x, y, r, r * 0.7, 0, 0, 7); gh.fill();
    gr.fillStyle = `rgba(${225 + d},${225 + d},${225 + d},0.2)`;
    gr.beginPath(); gr.ellipse(x, y, r, r * 0.7, 0, 0, 7); gr.fill();
  }
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * S, y = rnd() * S, v = Math.floor(rnd() * 70);
    gc.fillStyle = `rgba(${90 + v},${90 + v},${86 + v},0.10)`;
    gc.fillRect(x, y, 1.4, 1.4);
    gh.fillStyle = `rgba(${100 + v},${100 + v},${100 + v},0.2)`;
    gh.fillRect(x, y, 1.4, 1.4);
  }

  // 模板拼缝 (1.5m 网格) 与对拉螺栓孔
  const seam = (g, style, w) => {
    g.strokeStyle = style; g.lineWidth = w;
    for (const t of [0, S / 2, S]) {
      g.beginPath(); g.moveTo(t, 0); g.lineTo(t, S); g.stroke();
      g.beginPath(); g.moveTo(0, t); g.lineTo(S, t); g.stroke();
    }
  };
  seam(gc, 'rgba(58,56,52,0.5)', 2.4);
  seam(gh, 'rgba(40,40,40,0.9)', 3.2);
  seam(gr, 'rgba(255,255,255,0.8)', 3.2);
  for (const [hx, hy] of [[S * 0.25, S * 0.25], [S * 0.75, S * 0.25], [S * 0.25, S * 0.75], [S * 0.75, S * 0.75]]) {
    gc.fillStyle = 'rgba(52,50,46,0.85)';
    gc.beginPath(); gc.arc(hx, hy, 6, 0, 7); gc.fill();
    gc.fillStyle = 'rgba(120,118,112,0.5)';
    gc.beginPath(); gc.arc(hx - 1.5, hy - 1.5, 2.4, 0, 7); gc.fill();
    gh.fillStyle = 'rgba(24,24,24,0.95)';
    gh.beginPath(); gh.arc(hx, hy, 6.5, 0, 7); gh.fill();
    gr.fillStyle = 'rgba(255,255,255,0.9)';
    gr.beginPath(); gr.arc(hx, hy, 6.5, 0, 7); gr.fill();
  }

  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rough);
  const normalMap = new THREE.CanvasTexture(normalFromHeight(height));
  for (const t of [map, roughnessMap, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  return { map, normalMap, roughnessMap };
}

// 高度图 -> 切线空间法线 (Sobel)
function normalFromHeight(src) {
  const S = src.width;
  const data = src.getContext('2d').getImageData(0, 0, S, S).data;
  const out = document.createElement('canvas');
  out.width = S; out.height = S;
  const g = out.getContext('2d');
  const img = g.createImageData(S, S);
  const h = (x, y) => data[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  const strength = 2.2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * S + x) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = inv * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return out;
}
