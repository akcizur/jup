import * as THREE from 'three';

const PS1_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const PS1_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uColorSteps;
  uniform float uDitherStrength;
  uniform float uAberration;
  uniform float uGrainStrength;
  uniform float uLumenStrength;
  uniform float uDamageStrength;

  varying vec2 vUv;

  // Classic 4x4 Bayer ordered dithering matrix normalized to [0..1]
  float bayer4x4(vec2 p) {
    int x = int(mod(p.x, 4.0));
    int y = int(mod(p.y, 4.0));
    int index = y * 4 + x;
    if (index == 0)  return  0.0 / 16.0;
    if (index == 1)  return  8.0 / 16.0;
    if (index == 2)  return  2.0 / 16.0;
    if (index == 3)  return 10.0 / 16.0;
    if (index == 4)  return 12.0 / 16.0;
    if (index == 5)  return  4.0 / 16.0;
    if (index == 6)  return 14.0 / 16.0;
    if (index == 7)  return  6.0 / 16.0;
    if (index == 8)  return  3.0 / 16.0;
    if (index == 9)  return 11.0 / 16.0;
    if (index == 10) return  1.0 / 16.0;
    if (index == 11) return  9.0 / 16.0;
    if (index == 12) return 15.0 / 16.0;
    if (index == 13) return  7.0 / 16.0;
    if (index == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv = vUv;
    vec2 pixelPos = floor(uv * uResolution);

    // Subtle analog tape horizontal tracking wobble on a drifting band
    float bandPos = fract(uTime * 0.055);
    float bandMask = exp(-pow((uv.y - bandPos) * 26.0, 2.0));
    float wobbleLine = sin(uv.y * 210.0 + uTime * 19.0) * 0.0022 * bandMask * uDamageStrength;

    // Very occasional crisp analog micro-tear on random rows
    float rowSeed = hash12(vec2(floor(uv.y * 90.0), floor(uTime * 8.0)));
    float microTear = step(0.994, rowSeed) * (rowSeed - 0.994) * 0.95 * uDamageStrength;
    uv.x = clamp(uv.x + wobbleLine + microTear, 0.0, 1.0);

    // Radial edge chromatic aberration (subtle VHS/analog lens fringe)
    vec2 centered = uv - 0.5;
    float distSq = dot(centered, centered);
    float ca = uAberration * (0.35 + distSq * 2.2);

    vec3 col;
    col.r = texture2D(tDiffuse, clamp(uv + vec2(ca, 0.0), 0.0, 1.0)).r;
    col.g = texture2D(tDiffuse, uv).g;
    col.b = texture2D(tDiffuse, clamp(uv - vec2(ca, 0.0), 0.0, 1.0)).b;

    // Lightweight Lumen-style warm tungsten bounce/bloom bleed from bright lights/windows
    vec2 texel = 1.0 / uResolution;
    vec3 glow = vec3(0.0);
    float wSum = 0.0;
    for (int ox = -2; ox <= 2; ox += 2) {
      for (int oy = -2; oy <= 2; oy += 2) {
        vec3 s = texture2D(tDiffuse, clamp(uv + vec2(float(ox), float(oy)) * texel * 2.4, 0.0, 1.0)).rgb;
        float lum = dot(s, vec3(0.299, 0.587, 0.114));
        float hi = smoothstep(0.46, 0.98, lum);
        // Slightly warm amber tint mimicking indirect tungsten bounce
        glow += s * hi * vec3(1.12, 0.95, 0.78);
        wSum += 1.0;
      }
    }
    col += (glow / max(wSum, 1.0)) * uLumenStrength;

    // Gradient shadow tinting: push deep shadows softly toward cool slate-blue, highlights warm
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 shadowTint = vec3(0.025, 0.042, 0.072);
    vec3 highlightTint = vec3(1.04, 0.98, 0.89);
    col = mix(col + shadowTint, col * highlightTint, smoothstep(0.12, 0.78, luma));

    // Subtle analog film grain / phosphor dust
    float grain = (hash12(pixelPos + fract(uTime * 11.7) * 97.0) - 0.5) * uGrainStrength;
    col += grain;

    // Analog damage band dimming / snow tint
    col = mix(col, col * vec3(0.92, 0.9, 0.88) + grain * 1.4, bandMask * 0.45 * uDamageStrength);

    // Subtle horizontal scanlines (very light)
    float scan = 0.985 + 0.015 * sin(uv.y * uResolution.y * 3.14159);
    col *= scan;

    // Gentle corner vignette
    float vig = smoothstep(0.95, 0.25, distSq * 1.45);
    col *= mix(0.86, 1.0, vig);

    // Filmic tone rolloff + linear-to-sRGB conversion for offscreen render target output
    col = max(col, vec3(0.0));
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

    // PS1-style Bayer 4x4 ordered dithering + color quantization (crisp gradient shadow banding!)
    float dither = (bayer4x4(pixelPos) - 0.5) * uDitherStrength / uColorSteps;
    col = clamp(col + dither, 0.0, 1.0);
    col = floor(col * uColorSteps + 0.5) / uColorSteps;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface Ps1PostPass {
  render: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, timeSec: number) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

/**
 * Lightweight low-resolution PS1 + Analog Damage + Lumen glow post-process pass.
 * Renders the 3D scene into a NearestFilter low-res target (zero AA, crisp pixels)
 * then applies Bayer 4x4 dithering, color quantization, cool/warm shadow gradients,
 * warm tungsten bounce bleed, chromatic fringe, scanlines, and subtle tape damage.
 */
export interface Ps1TargetSize {
  targetW: number;
  targetH: number;
}

/**
 * Computes a bounded pixel-art render target without changing the viewport aspect ratio.
 * In particular, portrait mobile screens must not be forced to a landscape minimum width.
 */
export function computePs1TargetSize(width: number, height: number): Ps1TargetSize {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  // Keep the original crisp 420–720px vertical resolution, but derive width only from aspect.
  const targetH = Math.max(420, Math.min(720, Math.round(safeH * 0.82)));
  const targetW = Math.max(1, Math.round(targetH * (safeW / safeH)));
  return { targetW, targetH };
}

export function createPs1PostPass(width: number, height: number): Ps1PostPass {
  let { targetW, targetH } = computePs1TargetSize(width, height);

  const renderTarget = new THREE.WebGLRenderTarget(targetW, targetH, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0,
  });
  renderTarget.texture.generateMipmaps = false;

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: renderTarget.texture },
      uResolution: { value: new THREE.Vector2(targetW, targetH) },
      uTime: { value: 0 },
      uColorSteps: { value: 48.0 },      // Subtle gradient banding without harsh posterization
      uDitherStrength: { value: 0.30 },  // Light Bayer 4x4 dithering across shadow gradients
      uAberration: { value: 0.00045 },   // Minimal RGB edge fringe
      uGrainStrength: { value: 0.012 },  // Light film grain
      uLumenStrength: { value: 0.22 },   // Soft warm tungsten indirect bounce glow
      uDamageStrength: { value: 0.08 },  // Very faint analog tracking shimmer
    },
    vertexShader: PS1_VERTEX_SHADER,
    fragmentShader: PS1_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadMesh = new THREE.Mesh(quadGeo, material);
  quadScene.add(quadMesh);

  return {
    render(renderer, scene, camera, timeSec) {
      material.uniforms.uTime.value = timeSec;
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(renderTarget);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(prevTarget);
      renderer.render(quadScene, quadCamera);
    },
    resize(w, h) {
      const next = computePs1TargetSize(w, h);
      if (next.targetW === targetW && next.targetH === targetH) return;
      targetW = next.targetW;
      targetH = next.targetH;
      renderTarget.setSize(targetW, targetH);
      material.uniforms.uResolution.value.set(targetW, targetH);
    },
    dispose() {
      renderTarget.dispose();
      quadGeo.dispose();
      material.dispose();
    },
  };
}
