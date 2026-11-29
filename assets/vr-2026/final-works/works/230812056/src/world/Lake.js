import * as THREE from 'three';

/**
 * 湖面：Gerstner 波 + 菲涅尔 + 太阳高光 + 涟漪
 * 用自定义 ShaderMaterial，不依赖 Reflector，移动端也能跑。
 */
export class Lake {
  constructor() {
    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.4, 0.55, -0.72).normalize() },
      uSunColor: { value: new THREE.Color(1, 0.86, 0.68) },
      uDeep: { value: new THREE.Color(0x1e4650) },
      uShallow: { value: new THREE.Color(0x69a09a) },
      uSkyTop: { value: new THREE.Color(0x9dc0d4) },
      uSkyLow: { value: new THREE.Color(0xe8ded0) },
      uFogColor: { value: new THREE.Color(0xe8eeee) },
      uFogDensity: { value: 0.006 },
      uCamPos: { value: new THREE.Vector3() },
      uRipples: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
      uWind: { value: 0.55 },
      uExposure: { value: 1 }
    };

    const geo = new THREE.PlaneGeometry(440, 440, 150, 150);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: true,
      side: THREE.FrontSide,
      vertexShader: /* glsl */`
        uniform float uTime;
        uniform float uWind;
        varying vec3 vWorld;
        varying vec3 vNormalW;
        varying float vWaveH;

        // 四组方向波叠加
        float wave(vec2 p, vec2 dir, float freq, float speed, float amp, float t) {
          return sin(dot(p, dir) * freq + t * speed) * amp;
        }

        void main() {
          vec3 pos = position;
          vec2 p = pos.xz;
          float t = uTime;

          float h = 0.0;
          h += wave(p, normalize(vec2(1.0, 0.28)), 0.22, 1.1, 0.085, t);
          h += wave(p, normalize(vec2(-0.45, 1.0)), 0.35, 1.45, 0.052, t);
          h += wave(p, normalize(vec2(0.8, -0.6)), 0.72, 2.05, 0.026, t);
          h += wave(p, normalize(vec2(-0.2, -1.0)), 1.55, 2.9, 0.011, t);
          h *= uWind;

          pos.y += h;

          // 解析法线
          vec3 n = vec3(0.0, 1.0, 0.0);
          {
            vec2 d1 = normalize(vec2(1.0, 0.28));
            vec2 d2 = normalize(vec2(-0.45, 1.0));
            vec2 d3 = normalize(vec2(0.8, -0.6));
            vec2 d4 = normalize(vec2(-0.2, -1.0));
            float dx = d1.x * 0.22 * cos(dot(p,d1)*0.22 + t*1.1) * 0.085
                     + d2.x * 0.35 * cos(dot(p,d2)*0.35 + t*1.45) * 0.052
                     + d3.x * 0.72 * cos(dot(p,d3)*0.72 + t*2.05) * 0.026
                     + d4.x * 1.55 * cos(dot(p,d4)*1.55 + t*2.9) * 0.011;
            float dz = d1.y * 0.22 * cos(dot(p,d1)*0.22 + t*1.1) * 0.085
                     + d2.y * 0.35 * cos(dot(p,d2)*0.35 + t*1.45) * 0.052
                     + d3.y * 0.72 * cos(dot(p,d3)*0.72 + t*2.05) * 0.026
                     + d4.y * 1.55 * cos(dot(p,d4)*1.55 + t*2.9) * 0.011;
            n = normalize(vec3(-dx * uWind * 1.55, 1.0, -dz * uWind * 1.55));
          }

          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorld = wp.xyz;
          vNormalW = n;
          vWaveH = h;

          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyLow;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uCamPos;
        uniform vec4 uRipples[6];
        uniform float uWind;

        varying vec3 vWorld;
        varying vec3 vNormalW;
        varying float vWaveH;

        vec3 skyColor(vec3 dir) {
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 c = mix(uSkyLow, uSkyTop, smoothstep(0.42, 0.95, h));
          // 地平线附近再亮一点
          c = mix(c, uSkyLow * 1.05, smoothstep(0.52, 0.46, h));
          return c;
        }

        void main() {
          vec3 V = normalize(uCamPos - vWorld);
          vec3 N = normalize(vNormalW);

          // 涟漪：环形波扰动法线
          float ripStrength = 0.0;
          for (int i = 0; i < 6; i++) {
            vec4 r = uRipples[i];
            if (r.w <= 0.001) continue;
            float age = uTime - r.z;
            if (age < 0.0 || age > 3.2) continue;
            float d = length(vWorld.xz - r.xy);
            float ring = age * 1.7;
            float band = exp(-pow((d - ring) * 2.6, 2.0));
            float fade = (1.0 - age / 3.2);
            ripStrength += band * fade * r.w;
            vec2 dirR = normalize(vWorld.xz - r.xy + 0.0001);
            N = normalize(N + vec3(dirR.x, 0.0, dirR.y) * band * fade * r.w * 0.55);
          }

          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
          fres = mix(0.03, 1.0, fres);

          // 反射方向取天空
          vec3 R = reflect(-V, N);
          vec3 refl = skyColor(R);

          // 水体颜色：按视角深度混合
          float depthMix = smoothstep(0.0, 0.55, dot(N, V));
          vec3 water = mix(uDeep, uShallow, depthMix * 0.65);

          // 太阳高光：法线水平分量压缩 → 拉出竖向光路
          vec3 H = normalize(uSunDir + V);
          vec3 Ns = normalize(vec3(N.x * 0.42, N.y, N.z * 0.42));
          float spec = pow(max(dot(Ns, H), 0.0), 260.0);
          float specWide = pow(max(dot(Ns, H), 0.0), 52.0) * 0.045;

          vec3 col = mix(water, refl, fres);
          col += uSunColor * (spec * 2.1 + specWide);
          col += uSunColor * ripStrength * 0.14;

          // 远处水色偏天光
          float dist = length(uCamPos - vWorld);
          col = mix(col, uSkyLow * 0.96, smoothstep(30.0, 210.0, dist) * 0.55);

          // 雾
          float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

          // 波峰微亮
          col += vec3(0.9, 0.95, 1.0) * smoothstep(0.06, 0.16, vWaveH) * 0.035;

          gl_FragColor = vec4(col, 0.985);
        }
      `
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = 0;
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;

    this._rippleIdx = 0;
  }

  ripple(x, z, strength = 1) {
    const i = this._rippleIdx % 6;
    this.uniforms.uRipples.value[i].set(x, z, this.uniforms.uTime.value, strength);
    this._rippleIdx++;
  }

  setTimeOfDay(cfg) {
    const c = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    this.uniforms.uDeep.value.copy(c(cfg.water.deep));
    this.uniforms.uShallow.value.copy(c(cfg.water.shallow));
    this.uniforms.uSkyTop.value.copy(c(cfg.sky.top));
    this.uniforms.uSkyLow.value.copy(c(cfg.sky.low));
    this.uniforms.uSunColor.value.copy(c(cfg.sun.color));
    this.uniforms.uFogColor.value.copy(c(cfg.fog.color));
    this.uniforms.uFogDensity.value = cfg.fog.density;
    this.uniforms.uWind.value = cfg.wind ?? (cfg.key === 'night' ? 0.38 : 0.55);
  }

  update(dt, time, camera) {
    this.uniforms.uTime.value = time;
    // VR 下相机挂在 rig 里，本地坐标不是真实站位，取世界坐标
    camera.getWorldPosition(this.uniforms.uCamPos.value);
    void dt;
  }
}
