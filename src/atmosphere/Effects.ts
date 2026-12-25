import * as THREE from 'three';
import type { QualityPreset } from '../types';
import {
  WATERFALL_MID_POOL_Y,
  WATERFALL_UPPER_Z,
  WATERFALL_X_MAX,
  WATERFALL_X_MIN,
  WATERFALL_Z,
} from '../world/villageLayout';

const SHAFT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHAFT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  float sideFade = sin(vUv.x * 3.14159265);
  sideFade = pow(max(sideFade, 0.0), 1.8);
  float topFade = smoothstep(1.0, 0.65, vUv.y);
  float botFade = smoothstep(0.0, 0.42, vUv.y);
  float viewFade = pow(abs(dot(vNormalW, vViewDir)), 0.75);
  float shimmer = 0.88 + 0.12 * sin(vUv.x * 9.0 + uTime * 0.45);
  float alpha = sideFade * topFade * botFade * viewFade * uOpacity * shimmer;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

const DUST_VERT = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uOrigin;
attribute float aSeed;
varying float vAlpha;

void main() {
  vec3 box = vec3(32.0, 14.0, 32.0);
  vec3 p = position;
  p.x += sin(uTime * 0.25 + aSeed * 19.0) * 1.4;
  p.y += sin(uTime * 0.35 + aSeed * 31.0) * 0.9;
  p.z += cos(uTime * 0.22 + aSeed * 23.0) * 1.4;

  vec3 rel = mod(p - uOrigin + box * 0.5, box) - box * 0.5;
  vec3 wp = uOrigin + rel;

  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((38.0 + aSeed * 26.0) / max(-mv.z, 1.0), 1.5, 6.0) * uPixelRatio;
  float dist = length(rel);
  vAlpha = (1.0 - smoothstep(10.0, 16.0, dist)) * (0.45 + 0.55 * sin(uTime * 1.2 + aSeed * 41.0));
}
`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float glow = pow(1.0 - d * 2.0, 2.0);
  gl_FragColor = vec4(uColor, glow * vAlpha * uOpacity);
}
`;

interface SplashParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const SHAFT_SPOTS = [
  { x: -3, y: 24, z: -2, w: 6.5, h: 32 },
  { x: 4, y: 25, z: -8, w: 7.5, h: 34 },
  { x: -10, y: 23, z: -14, w: 5.5, h: 30 },
  { x: 11, y: 24, z: -16, w: 6.5, h: 32 },
  { x: 2, y: 28, z: -28, w: 8.5, h: 38 },
  { x: 16, y: 23, z: 3, w: 5.5, h: 28 },
  { x: -7, y: 22, z: 6, w: 5.0, h: 28 },
  { x: 8, y: 25, z: 10, w: 6.0, h: 30 },
];

export class AtmosphereEffects {
  public readonly group = new THREE.Group();

  private readonly shaftMat: THREE.ShaderMaterial;
  private readonly shaftInst: THREE.InstancedMesh;
  private readonly dustMat: THREE.ShaderMaterial;
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustPoints: THREE.Points;

  private readonly mistGeo: THREE.BufferGeometry;
  private readonly mistPoints: THREE.Points;
  private readonly mistPositions: Float32Array;
  private readonly mistLife: Float32Array;

  private readonly splashMax = 64;
  private readonly splashes: SplashParticle[] = [];
  private readonly splashGeo: THREE.BufferGeometry;
  private readonly splashPositions: Float32Array;

  private shaftsEnabled = true;

  // Reusable math objects (zero per-frame allocations)
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();

  constructor() {
    // 1. Single InstancedMesh for all 8 volumetric god-ray light shafts
    this.shaftMat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xffe1a8) },
        uOpacity: { value: 0.14 },
        uTime: { value: 0 },
      },
    });

    this.shaftInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      this.shaftMat,
      SHAFT_SPOTS.length,
    );
    this.shaftInst.renderOrder = 3;
    this.shaftInst.frustumCulled = false;
    this.group.add(this.shaftInst);

    // 2. Floating sunlit dust motes around the player
    const dustCount = 500;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3 + 0] = Math.random() * 32;
      dustPos[i * 3 + 1] = Math.random() * 14;
      dustPos[i * 3 + 2] = Math.random() * 32;
      dustSeed[i] = Math.random();
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));
    this.dustGeo.setDrawRange(0, 280);

    this.dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1.0 },
        uOrigin: { value: new THREE.Vector3(0, 16, 0) },
        uColor: { value: new THREE.Color(0xffe7b3) },
        uOpacity: { value: 0.6 },
      },
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.group.add(this.dustPoints);

    // 3. Waterfall mist rising at base of cliff waterfall
    const mistCount = 60;
    this.mistPositions = new Float32Array(mistCount * 3);
    this.mistLife = new Float32Array(mistCount);
    for (let i = 0; i < mistCount; i++) {
      this.mistLife[i] = Math.random();
      this.respawnMist(i);
    }
    this.mistGeo = new THREE.BufferGeometry();
    this.mistGeo.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    const mistMat = new THREE.PointsMaterial({
      color: 0xdff2ff,
      size: 2.1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(this.mistGeo, mistMat);
    this.mistPoints.frustumCulled = false;
    this.group.add(this.mistPoints);

    // 4. Pooled water splash droplets
    this.splashPositions = new Float32Array(this.splashMax * 3);
    for (let i = 0; i < this.splashMax; i++) {
      this.splashes.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
      });
      this.splashPositions[i * 3 + 1] = -100;
    }
    this.splashGeo = new THREE.BufferGeometry();
    this.splashGeo.setAttribute('position', new THREE.BufferAttribute(this.splashPositions, 3));
    const splashMat = new THREE.PointsMaterial({
      color: 0xcff0ff,
      size: 0.24,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const splashPts = new THREE.Points(this.splashGeo, splashMat);
    splashPts.frustumCulled = false;
    this.group.add(splashPts);
  }

  private respawnMist(i: number): void {
    const span = WATERFALL_X_MAX - WATERFALL_X_MIN + 1;
    if (i % 3 === 0) {
      // Upper mid-cliff waterfall basin mist
      this.mistPositions[i * 3 + 0] = WATERFALL_X_MIN + Math.random() * span;
      this.mistPositions[i * 3 + 1] = WATERFALL_MID_POOL_Y + 0.4 + Math.random() * 1.4;
      this.mistPositions[i * 3 + 2] = WATERFALL_UPPER_Z + 0.8 + Math.random() * 2.5;
    } else {
      // Lower grand waterfall splash pool mist
      this.mistPositions[i * 3 + 0] = WATERFALL_X_MIN + Math.random() * span;
      this.mistPositions[i * 3 + 1] = 10.6 + Math.random() * 1.6;
      this.mistPositions[i * 3 + 2] = WATERFALL_Z + 0.8 + Math.random() * 3.2;
    }
    this.mistLife[i] = 0.01 + Math.random() * 0.4;
  }

  public spawnSplash(x: number, y: number, z: number, intensity = 1.0): void {
    const count = Math.round(12 * intensity);
    let spawned = 0;
    for (const p of this.splashes) {
      if (p.life > 0) continue;
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.1 + Math.random() * 2.0) * intensity;
      p.pos.set(x + (Math.random() - 0.5) * 0.4, y + 0.2, z + (Math.random() - 0.5) * 0.4);
      p.vel.set(Math.cos(angle) * spd, (2.2 + Math.random() * 2.4) * intensity, Math.sin(angle) * spd);
      p.maxLife = 0.4 + Math.random() * 0.35;
      p.life = p.maxLife;
      spawned++;
      if (spawned >= count) break;
    }
  }

  public setPixelRatio(dpr: number): void {
    this.dustMat.uniforms.uPixelRatio.value = dpr;
  }

  public setGodRaysEnabled(enabled: boolean): void {
    this.shaftsEnabled = enabled;
    this.shaftInst.visible = enabled;
  }

  public setQuality(preset: QualityPreset): void {
    const count = preset === 'low' ? 150 : preset === 'medium' ? 280 : 500;
    this.dustGeo.setDrawRange(0, count);
    this.setGodRaysEnabled(preset !== 'low');
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    sunElevation: number,
    nightFactor: number,
  ): void {
    const inOldTownRange = Math.hypot(playerPos.x, playerPos.z) < 95;
    const lowSunPeak = Math.max(0, 1 - Math.abs(sunElevation - 0.28) / 0.55);
    const shaftOpacity = this.shaftsEnabled ? (1 - nightFactor) * (0.05 + lowSunPeak * 0.14) : 0;
    this.shaftMat.uniforms.uOpacity.value = shaftOpacity;
    this.shaftMat.uniforms.uTime.value = elapsed;

    this.shaftInst.visible = this.shaftsEnabled && inOldTownRange && shaftOpacity > 0.005;
    if (this.shaftInst.visible) {
      this.tmpDir.copy(sunDir).normalize();
      this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpDir);
      for (let i = 0; i < SHAFT_SPOTS.length; i++) {
        const s = SHAFT_SPOTS[i];
        this.tmpPos.set(s.x, s.y, s.z);
        this.tmpScale.set(s.w, s.h, 1);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.shaftInst.setMatrixAt(i, this.tmpMat);
      }
      this.shaftInst.instanceMatrix.needsUpdate = true;
    }

    this.dustMat.uniforms.uTime.value = elapsed;
    this.dustMat.uniforms.uOrigin.value.set(playerPos.x, playerPos.y + 3.0, playerPos.z);
    this.dustMat.uniforms.uOpacity.value = 0.62 * (1 - nightFactor * 0.72);

    this.mistPoints.visible = inOldTownRange;
    if (inOldTownRange) {
      for (let i = 0; i < this.mistLife.length; i++) {
        this.mistLife[i] += dt * 0.28;
        this.mistPositions[i * 3 + 1] += dt * 1.4;
        this.mistPositions[i * 3 + 2] += dt * 0.65;
        if (this.mistLife[i] > 1.0) this.respawnMist(i);
      }
      this.mistGeo.attributes.position.needsUpdate = true;
    }

    let dirty = false;
    for (let i = 0; i < this.splashes.length; i++) {
      const p = this.splashes[i];
      if (p.life <= 0) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        this.splashPositions[i * 3 + 1] = -100;
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.pos.addScaledVector(p.vel, dt);
      this.splashPositions[i * 3 + 0] = p.pos.x;
      this.splashPositions[i * 3 + 1] = p.pos.y;
      this.splashPositions[i * 3 + 2] = p.pos.z;
    }
    if (dirty) {
      this.splashGeo.attributes.position.needsUpdate = true;
    }
  }
}
