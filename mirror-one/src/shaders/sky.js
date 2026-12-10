import * as THREE from 'three';

/**
 * 落日天空穹顶 —— 自定义 GLSL (共享底座 v2)
 * 与海面共用同一个大气色函数 atmosphere(viewDir), 数学上消除海天分层断层。
 * 颜色由 theme.js 注入, 4 个项目共用本文件。
 */

// 大气色函数 —— 必须与 ocean.js 中的定义逐字一致
const ATMOSPHERE = /* glsl */`
  vec3 atmosphere(vec3 d) {
    float h = d.y;
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
    c = mix(c, uTop, smoothstep(0.18, 0.80, h));
    c = mix(c, uTop * 0.55 + uHorizon * 0.45, smoothstep(0.0, -0.55, h));
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    c += uSunColor * (smoothstep(0.9985, 0.9995, sd) * 1.6 + pow(sd, 48.0) * 0.3);
    return c;
  }
`;

export function createSky(sunDirection, options = {}) {
  const p = {
    sunColor: 0x9fb6c8,   // 苍白寒日
    horizon:  0x6b8296,   // 冷灰蓝地平线
    mid:      0x2c3c52,   // 冷蓝灰中空
    top:      0x060c18,   // 深蓝黑高空
    ...options,
  };

  const uniforms = {
    uSunDir:   { value: sunDirection.clone() },
    uSunColor: { value: new THREE.Color(p.sunColor) },
    uHorizon:  { value: new THREE.Color(p.horizon) },
    uMid:      { value: new THREE.Color(p.mid) },
    uTop:      { value: new THREE.Color(p.top) },
    uTime:     { value: 0 },
  };

  const vertexShader = /* glsl */`
    varying vec3 vWorldPos;
    varying vec3 vDir;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vDir = normalize(position);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */`
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uHorizon;
    uniform vec3 uMid;
    uniform vec3 uTop;
    varying vec3 vWorldPos;
    varying vec3 vDir;

    ${ATMOSPHERE}

    void main() {
      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      vec3 col = atmosphere(viewDir);

      // 高空稀疏星点 (固定在天球上)
      float h = vDir.y;
      if (h > 0.25) {
        vec3 gp = floor(vDir * 220.0);
        float s = fract(sin(dot(gp, vec3(127.1,311.7,74.7))) * 43758.5453);
        if (s > 0.9975) col += vec3(0.7) * (s - 0.9975) * 400.0 * smoothstep(0.25, 0.6, h);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  // 天球半径 >> 海面半宽(700); 相机 far=1000, 取 900 包住整个可见海面
  const geo = new THREE.SphereGeometry(900, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkyDome';
  return { mesh, uniforms };
}
