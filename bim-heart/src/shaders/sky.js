import * as THREE from 'three';

/**
 * 落日天空穹顶 —— 自定义 GLSL
 * 关键: 与海面共用同一个大气色函数 atmosphere(viewDir),
 * 使地平线处天空与海面严格同色 —— 从数学上消除分层断层。
 */

// 大气色函数 —— 必须与 ocean.js 中的定义逐字一致
const ATMOSPHERE = /* glsl */`
  vec3 atmosphere(vec3 d) {
    float h = d.y;
    // 垂直渐变: 地平线冷灰蓝 -> 中空冷蓝灰 -> 高空深蓝黑
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
    c = mix(c, uTop, smoothstep(0.18, 0.80, h));
    // 视线向下(地平线以下): 冷灰蓝过渡到深海暗色
    c = mix(c, uTop * 0.55 + uHorizon * 0.45, smoothstep(0.0, -0.55, h));
    // 太阳圆盘 + 两级辉光: 小日轮 + 紧晕 + 极淡远晕 (避免过曝白球)
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    c += uSunColor * (smoothstep(0.99915, 0.99965, sd) * 1.45
                    + pow(sd, 160.0) * 0.22
                    + pow(sd, 20.0) * 0.055);
    return c;
  }
`;

export function createSky(sunDirection) {
  const uniforms = {
    uSunDir:   { value: sunDirection.clone() },
    uSunColor: { value: new THREE.Color(0x9fb6c8) },  // 苍白寒日 (压暗, 内敛)
    uHorizon:  { value: new THREE.Color(0x6b8296) },  // 冷灰蓝地平线 (压暗出层次)
    uMid:      { value: new THREE.Color(0x2c3c52) },  // 冷蓝灰中空
    uTop:      { value: new THREE.Color(0x060c18) },  // 深蓝黑高空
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
    uniform float uTime;
    varying vec3 vWorldPos;
    varying vec3 vDir;

    ${ATMOSPHERE}

    // 高空卷云: 方向域 FBM, 贴天顶方向拉伸成丝缕状, 缓慢漂移
    float skyHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float skyNoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(skyHash(i), skyHash(i+vec2(1.0,0.0)), u.x),
                 mix(skyHash(i+vec2(0.0,1.0)), skyHash(i+vec2(1.0,1.0)), u.x), u.y);
    }
    float skyFbm(vec2 p){
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * skyNoise(p); p = p * 2.13 + vec2(19.7, 7.3); a *= 0.5; }
      return v;
    }

    void main() {
      // 用从相机出发的视线方向: 与海面严格同色, 太阳位置物理正确
      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      vec3 col = atmosphere(viewDir);

      // 卷云层: 只出现在中高空, 地平线处淡出保证海天无缝
      float h = viewDir.y;
      float cirrusMask = smoothstep(0.06, 0.30, h) * (1.0 - smoothstep(0.55, 0.95, h));
      if (cirrusMask > 0.001) {
        // 投影到水平面再各向异性拉伸 -> 丝缕状卷云
        vec2 cp = viewDir.xz / max(h, 0.08);
        cp = cp * vec2(0.55, 1.6) + vec2(uTime * 0.006, uTime * 0.0022);
        float cn = skyFbm(cp * 1.35);
        float cirrus = smoothstep(0.52, 0.78, cn);
        // 云色: 冷灰上叠一丝太阳暖边 (靠近日光方位微微提亮)
        float sunSide = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0);
        vec3 cloudCol = mix(uMid * 1.35, uHorizon * 1.15, 0.5) + uSunColor * sunSide * 0.10;
        col = mix(col, cloudCol, cirrus * cirrusMask * 0.34);
      }

      // 高空稀疏星点 (固定在天球上, 用 vDir)
      float hs = vDir.y;
      if (hs > 0.25) {
        vec3 gp = floor(vDir * 220.0);
        float s = fract(sin(dot(gp, vec3(127.1,311.7,74.7))) * 43758.5453);
        if (s > 0.9975) col += vec3(0.7) * (s - 0.9975) * 400.0 * smoothstep(0.25, 0.6, hs);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  // 天球半径必须远大于海面半宽(700), 否则天球下半球会挡在海面远端边缘之前,
  // 在地平线露出一条暗色断层。相机 far=1000, 取 900 包住整个可见海面。
  const geo = new THREE.SphereGeometry(900, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkyDome';
  return { mesh, uniforms };
}
