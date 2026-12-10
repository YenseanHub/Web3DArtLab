import * as THREE from 'three';

/**
 * 广漠海面 —— 自定义 GLSL ShaderMaterial (共享底座 v2)
 * 顶点: 六层 Gerstner 波 + 两级域扭曲 + 波群包络
 * 片元: 菲涅尔反射天空 + 落日 glitter + 深海水色 + 主题焦点涟漪/透出
 *
 * v2 泛化: 原「心脏」参数抽成 uFocus* / uPulse, 柱脚接触阴影由
 * uFootprint / uContactRadius 注入 —— 4 个项目共用本文件, 颜色由 theme.js 决定。
 */

// 大气色函数 —— 必须与 sky.js 中的定义逐字一致, 保证海天同色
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

export function createOcean(sunDirection, pulseUniform, options = {}) {
  const p = {
    sunColor:      0x9fb6c8,
    deepColor:     0x030911,
    shallowColor:  0x0e2632,
    horizon:       0x6b8296,
    mid:           0x2c3c52,
    top:           0x060c18,
    focusColor:    0xff2a1f,
    focusPos:      [0, -1.0, 0],
    fogDensity:    0.0010,
    revealRadius:  5.5,
    footprint:     6.2,
    contactRadius: 4.5,
    focusStrength: 0.9,
    ...options,
  };

  const uniforms = {
    uTime:          { value: 0 },
    uSunDir:        { value: sunDirection.clone() },
    uSunColor:      { value: new THREE.Color(p.sunColor) },
    uDeepColor:     { value: new THREE.Color(p.deepColor) },
    uShallowColor:  { value: new THREE.Color(p.shallowColor) },
    uHorizon:       { value: new THREE.Color(p.horizon) },
    uMid:           { value: new THREE.Color(p.mid) },
    uTop:           { value: new THREE.Color(p.top) },
    uFocusPos:      { value: new THREE.Vector3(...p.focusPos) },
    uFocusColor:    { value: new THREE.Color(p.focusColor) },
    uPulse:         pulseUniform,          // 外部驱动的脉动强度 0..1
    uFogDensity:    { value: p.fogDensity },
    uRevealRadius:  { value: p.revealRadius },
    uFootprint:     { value: p.footprint },
    uContactRadius: { value: p.contactRadius },
    uFocusStrength: { value: p.focusStrength },
    // 平面倒影: 镜像相机渲染的纹理 + 世界坐标 -> UV 矩阵
    uReflection:       { value: null },
    uReflectionMatrix: { value: new THREE.Matrix4() },
  };

  const vertexShader = /* glsl */`
    uniform float uTime;
    uniform mat4 uReflectionMatrix;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWaveHeight;
    varying vec4 vReflectUv;

    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * vnoise(p);
        p *= 2.03;
        a *= 0.5;
      }
      return v;
    }

    vec3 gerstner(vec2 dir, float steep, float wavelength, float speed,
                  float phase, float envelope, vec2 pos, float t,
                  inout vec3 tangent, inout vec3 binormal) {
      float k = 6.2831853 / wavelength;
      float c = sqrt(9.8 / k) * speed;
      vec2 d = normalize(dir);
      float f = k * (dot(d, pos) - c * t) + phase;
      float amp = (steep / k) * envelope;
      float s = sin(f), co = cos(f);
      float q = steep * envelope;
      tangent   += vec3(-d.x * d.x * q * s, d.x * q * co, -d.x * d.y * q * s);
      binormal  += vec3(-d.x * d.y * q * s, d.y * q * co, -d.y * d.y * q * s);
      return vec3(d.x * amp * co, amp * s, d.y * amp * co);
    }

    void main() {
      vec3 p = position;
      vec4 wp0 = modelMatrix * vec4(p, 1.0);
      vec2 pos = wp0.xz;

      // 两级域扭曲: 低频弯曲 + 中频破碎
      vec2 warpLo = vec2(
        fbm(pos * 0.011 + vec2(uTime * 0.03, 0.0)),
        fbm(pos * 0.011 + vec2(37.2, uTime * 0.026))
      ) - 0.5;
      vec2 warpHi = vec2(
        vnoise(pos * 0.048 + vec2(uTime * 0.06, 13.4)),
        vnoise(pos * 0.048 + vec2(8.9, -uTime * 0.055))
      ) - 0.5;
      vec2 wpos = pos + warpLo * 22.0 + warpHi * 7.0;

      // 波群包络
      float group = 0.40 + vnoise(pos * 0.0065 + vec2(uTime * 0.012, -uTime * 0.008));
      group = clamp(group, 0.3, 1.4);

      float phLo = (vnoise(pos * 0.018 + vec2(uTime * 0.02, 4.7)) - 0.5) * 3.4;
      float phHi = (vnoise(pos * 0.041 + vec2(11.3, -uTime * 0.026)) - 0.5) * 2.2;

      vec3 tangent = vec3(1.0, 0.0, 0.0);
      vec3 binormal = vec3(0.0, 0.0, 1.0);
      vec3 disp = vec3(0.0);
      disp += gerstner(vec2( 1.0,  0.3), 0.075, 52.0, 0.65, phLo *  1.00 + phHi *  0.35, group, wpos, uTime, tangent, binormal);
      disp += gerstner(vec2(-0.6,  1.0), 0.055, 33.0, 0.72, phLo * -0.80 + phHi *  0.60, group, wpos, uTime, tangent, binormal);
      disp += gerstner(vec2( 0.8, -0.7), 0.040, 21.0, 0.85, phLo *  0.65 + phHi * -0.90, group, wpos, uTime, tangent, binormal);
      disp += gerstner(vec2(-1.0, -0.2), 0.028, 13.0, 1.00, phLo * -0.55 + phHi *  1.00, group, wpos, uTime, tangent, binormal);
      disp += gerstner(vec2( 0.35, 1.0), 0.020, 12.0, 1.15, phLo *  0.90 + phHi *  0.75, group, wpos, uTime, tangent, binormal);
      disp += gerstner(vec2(-0.9, -0.45),0.014, 10.0, 1.30, phLo * -0.70 + phHi * -0.80, group, wpos, uTime, tangent, binormal);

      float swell = (fbm(pos * 0.018 + vec2(uTime * 0.02, uTime * 0.02)) - 0.5) * 0.9 * group;
      disp.y += swell;

      vec3 newPos = p + disp;
      vec3 n = normalize(cross(binormal, tangent));
      vNormal = normalize(mat3(modelMatrix) * n);
      vec4 wp = modelMatrix * vec4(newPos, 1.0);
      vWorldPos = wp.xyz;
      vWaveHeight = disp.y;
      vReflectUv = uReflectionMatrix * vec4(wp.xyz, 1.0);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */`
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uHorizon;
    uniform vec3 uMid;
    uniform vec3 uTop;
    uniform vec3 uFocusPos;
    uniform vec3 uFocusColor;
    uniform float uPulse;
    uniform float uFogDensity;
    uniform float uRevealRadius;
    uniform float uFootprint;
    uniform float uContactRadius;
    uniform float uFocusStrength;
    uniform sampler2D uReflection;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWaveHeight;
    varying vec4 vReflectUv;

    ${ATMOSPHERE}

    float fogHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float fogNoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(fogHash(i), fogHash(i+vec2(1.0,0.0)), u.x),
                 mix(fogHash(i+vec2(0.0,1.0)), fogHash(i+vec2(1.0,1.0)), u.x), u.y);
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uSunDir);

      float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      fres = mix(0.04, 1.0, fres);

      vec3 R = reflect(-V, N);
      vec3 sky = atmosphere(R);

      // 平面倒影: 波浪法线扰动 UV, 使倒影碎裂扭曲
      vec2 reflUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
      reflUv += N.xz * 0.018
              + vec2(fogNoise(vWorldPos.xz * 0.09 + uTime * 0.06),
                     fogNoise(vWorldPos.zx * 0.09 - uTime * 0.05)) * 0.02 - 0.01;
      vec2 reflClamp = clamp(reflUv, 0.002, 0.998);
      float reflInside = step(0.002, reflUv.x) * step(reflUv.x, 0.998) *
                         step(0.002, reflUv.y) * step(reflUv.y, 0.998);
      vec3 reflTex = texture2D(uReflection, reflClamp).rgb;
      float centerDist = length(vWorldPos.xz);
      float reflZone = 1.0 - smoothstep(18.0, 46.0, centerDist);
      float camDist = length(cameraPosition - vWorldPos);
      float reflFade = 1.0 - smoothstep(120.0, 240.0, camDist);
      float reflMix = reflInside * reflZone * reflFade * 0.68;

      // 落日高光带 (Blinn + 稀疏 glitter)
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 180.0);
      float glit = fogNoise(vWorldPos.xz * 0.32 + vec2(uTime * 0.12, -uTime * 0.09)) *
                   fogNoise(vWorldPos.xz * 0.17 - vec2(uTime * 0.07, uTime * 0.11));
      spec *= 0.10 + 1.7 * glit * glit;

      float waterN = fogNoise(vWorldPos.xz * 0.045 + vec2(uTime * 0.02, -uTime * 0.015));
      float depthMix = clamp(vWaveHeight * 0.42 + 0.5 + (waterN - 0.5) * 0.45, 0.0, 1.0);
      vec3 water = mix(uDeepColor, uShallowColor, depthMix * 0.7);

      vec3 reflDark = min(reflTex, sky * 0.75);
      vec3 skyRefl = mix(sky, reflDark, reflMix);
      vec3 color = mix(water, skyRefl, fres * 0.85);
      color += uSunColor * spec * 1.1;

      // 主体柱脚接触阴影 (位置由 theme 注入)
      vec2 cp = abs(vWorldPos.xz) - vec2(uFootprint);
      float contact = 1.0 - smoothstep(0.0, uContactRadius, length(cp));
      color *= 1.0 - contact * 0.42;

      // 主题焦点在水面的涟漪 + 局部透出
      vec2 toFocus = vWorldPos.xz - uFocusPos.xz;
      float d = length(toFocus);
      float ripple = exp(-d * 0.25) * (0.5 + 0.5 * sin(d * 1.8 - uTime * 3.0));
      color += uFocusColor * ripple * uPulse * uFocusStrength;

      float reveal = 1.0 - smoothstep(uRevealRadius * 0.1, uRevealRadius * 1.15, d);
      reveal = pow(reveal, 1.6);
      float alpha = mix(1.0, 0.22, reveal);

      // 远处雾气
      float dist = length(cameraPosition - vWorldPos);
      float fog = 1.0 - exp(-uFogDensity * dist);
      float viewY = abs(normalize(vWorldPos - cameraPosition).y);
      float horizonWeight = 1.0 - smoothstep(0.0, 0.28, viewY);
      fog += horizonWeight * 0.04;
      float fogN = fogNoise(vWorldPos.xz * 0.008 + vec2(uTime * 0.015, uTime * 0.01));
      fog *= 0.80 + 0.32 * fogN;
      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      vec3 farFog = atmosphere(viewDir);
      float toFar = smoothstep(40.0, 260.0, dist);
      vec3 nearFog = mix(uDeepColor, uShallowColor, 0.35);
      vec3 fogColor = mix(nearFog, farFog, toFar);

      float mistN = fogNoise(vWorldPos.xz * 0.014 + vec2(uTime * 0.02, -uTime * 0.012)) *
                    fogNoise(vWorldPos.xz * 0.006 - vec2(uTime * 0.008, uTime * 0.015));
      float inTrough = smoothstep(0.6, -1.2, vWaveHeight);
      float mistBand = mistN * (0.40 + 0.60 * inTrough) * horizonWeight * smoothstep(30.0, 120.0, dist);

      fog = clamp(fog + mistBand * 0.18, 0.0, 1.0);
      fog = max(fog, smoothstep(260.0, 500.0, dist));
      color = mix(color, fogColor, fog);

      gl_FragColor = vec4(color, alpha);
    }
  `;

  // 海面半宽 700, 天球半径 900 包住海面, 从几何上消除地平线黑线
  const geo = new THREE.PlaneGeometry(1400, 1400, 480, 480);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Ocean';
  mesh.position.y = 0;

  return { mesh, uniforms };
}
