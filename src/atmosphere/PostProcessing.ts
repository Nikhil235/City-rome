import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityPreset } from '../types';

const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.26 },
    uWarmth: { value: 0.08 },
    uTealShadow: { value: 0.05 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uWarmth;
    uniform float uTealShadow;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float shadowMask = 1.0 - smoothstep(0.05, 0.52, luma);
      float highlightMask = smoothstep(0.45, 1.0, luma);

      col += vec3(-0.012, 0.010, 0.022) * shadowMask * (uTealShadow * 12.0);
      col += vec3(0.04, 0.02, -0.022) * highlightMask * (uWarmth * 10.0);

      col = max(vec3(0.0), (col - 0.5) * 1.04 + 0.5);

      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * (uVignette * 2.0);
      col *= clamp(vig, 0.68, 1.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export class PostProcessingPipeline {
  private readonly composer: EffectComposer;
  private readonly ssaoPass: SSAOPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
  private readonly renderer: THREE.WebGLRenderer;
  private quality: QualityPreset = 'medium';

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialQuality: QualityPreset,
  ) {
    this.renderer = renderer;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const halfW = Math.max(1, Math.floor(width * 0.5));
    const halfH = Math.max(1, Math.floor(height * 0.5));

    const rt = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
    });
    this.composer = new EffectComposer(renderer, rt);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    // SSAO is expensive — only enabled on High preset, rendered at half resolution
    this.ssaoPass = new SSAOPass(scene, camera, halfW, halfH);
    this.ssaoPass.kernelRadius = 5.0;
    this.ssaoPass.minDistance = 0.002;
    this.ssaoPass.maxDistance = 0.05;
    this.ssaoPass.enabled = false;
    this.composer.addPass(this.ssaoPass);

    // Half-resolution Bloom (4x fewer pixels, virtually identical glow)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(halfW, halfH), 0.24, 0.4, 0.88);
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.gradePass = new ShaderPass(COLOR_GRADE_SHADER);
    this.composer.addPass(this.gradePass);

    this.applyQuality(initialQuality);
  }

  private getPixelRatioCap(): number {
    if (this.quality === 'high') return 1.5;
    return 1.0; // Low & Medium render at crisp native 1x DPR for 60-80+ FPS
  }

  public applyQuality(preset: QualityPreset): void {
    this.quality = preset;
    if (preset === 'low') {
      this.ssaoPass.enabled = false;
      this.bloomPass.enabled = false;
    } else if (preset === 'medium') {
      // Baked 4-corner vertex AO in greedyMesher already handles voxel crevices fast
      this.ssaoPass.enabled = false;
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.22;
    } else {
      this.ssaoPass.enabled = true;
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.30;
    }
    this.setSize(window.innerWidth, window.innerHeight);
  }

  public setSize(width: number, height: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.getPixelRatioCap(), 2);
    const halfW = Math.max(1, Math.floor(width * 0.5));
    const halfH = Math.max(1, Math.floor(height * 0.5));
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.ssaoPass.setSize(halfW, halfH);
    this.bloomPass.setSize(halfW, halfH);
  }

  public render(): void {
    this.composer.render();
  }
}
