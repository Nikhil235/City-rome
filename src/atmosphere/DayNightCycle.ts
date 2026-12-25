import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunIntensity;
uniform float uNightFactor;

varying vec3 vWorldDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));

  // Soft blocky-inspired clouds high in the sky
  if (dir.y > 0.06) {
    vec2 cloudUv = dir.xz / (dir.y + 0.25) * 2.2;
    vec2 cell = floor(cloudUv);
    float c = step(0.68, hash(cell));
    float fade = smoothstep(0.06, 0.28, dir.y) * (1.0 - smoothstep(0.7, 1.0, dir.y));
    vec3 cloudCol = mix(vec3(1.0, 0.96, 0.88), vec3(0.28, 0.36, 0.52), uNightFactor);
    col = mix(col, cloudCol, c * fade * (0.42 - uNightFactor * 0.22));
  }

  // Sun disc + warm atmospheric halo
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(sunDot, 10.0) * 0.36 * uSunIntensity;
  col += uSunColor * smoothstep(0.9965, 0.9992, sunDot) * 1.9 * uSunIntensity;

  // Crisp 3D spherical pinpoint stars + clean moon disc at night
  if (uNightFactor > 0.05 && dir.y > 0.03) {
    vec3 sp = dir * 170.0;
    vec3 cell = floor(sp);
    vec3 f = fract(sp) - 0.5;
    float r = hash3(cell);
    if (r > 0.986) {
      float starDot = smoothstep(0.28, 0.04, length(f));
      float twinkle = 0.72 + 0.28 * fract(r * 97.3);
      col += vec3(0.86, 0.92, 1.0) * starDot * twinkle * uNightFactor * smoothstep(0.03, 0.22, dir.y);
    }
  }
  if (uNightFactor > 0.1) {
    vec3 moonDir = normalize(-uSunDir);
    float moonDot = max(dot(dir, moonDir), 0.0);
    col += vec3(0.58, 0.74, 0.96) * pow(moonDot, 48.0) * 0.16 * uNightFactor;
    col += vec3(0.92, 0.96, 1.0) * smoothstep(0.9986, 0.9993, moonDot) * 0.92 * uNightFactor;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const SHADOW_FRUSTUM_HALF = 58;

export class DayNightCycle {
  public readonly sun: THREE.DirectionalLight;
  public readonly hemi: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly sunDirection = new THREE.Vector3();

  // 0..1 where 0.25 is sunrise, 0.50 is noon, 0.75 is sunset, 0.0 is midnight
  // Start at 0.33 (warm golden low sun slanting across the village like Reference #1)
  public timeOfDay = 0.33;
  public cycleSpeed = 1 / 480; // full day/night cycle = 8 minutes
  public nightFactor = 0;
  public sunElevation = 0.4;

  private readonly skyMat: THREE.ShaderMaterial;
  private readonly fog: THREE.FogExp2;
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly lanternPositions: THREE.Vector3[];
  private readonly playerLight: THREE.PointLight;

  // Reusable colors to prevent per-frame allocations
  private readonly cDayTop = new THREE.Color(0x6db6ea);
  private readonly cDayHorizon = new THREE.Color(0xdbeeff);
  private readonly cDuskTop = new THREE.Color(0x364f7c);
  private readonly cDuskHorizon = new THREE.Color(0xf6b174);
  private readonly cNightTop = new THREE.Color(0x172b4d);
  private readonly cNightHorizon = new THREE.Color(0x325278);

  private readonly cSunDay = new THREE.Color(0xfff0cc);
  private readonly cSunLow = new THREE.Color(0xffbe73);
  private readonly cSunNight = new THREE.Color(0xbed8f7);

  private readonly cHemiDaySky = new THREE.Color(0xd4ebff);
  private readonly cHemiNightSky = new THREE.Color(0x7298c8);
  private readonly cHemiDayGround = new THREE.Color(0x6d7a4a);
  private readonly cHemiNightGround = new THREE.Color(0x3e544d);

  private readonly cPlayerTorch = new THREE.Color(0xffb454);
  private readonly cPlayerMoonFill = new THREE.Color(0xc6ddff);

  private readonly tmpTop = new THREE.Color();
  private readonly tmpHor = new THREE.Color();
  private readonly tmpSun = new THREE.Color();

  private readonly scoredLanterns: Array<{ pos: THREE.Vector3; d2: number }> = [];
  private shadowMapRes = 1024;

  constructor(
    scene: THREE.Scene,
    fog: THREE.FogExp2,
    lanternPositions: THREE.Vector3[],
  ) {
    this.fog = fog;
    this.lanternPositions = lanternPositions;

    this.hemi = new THREE.HemisphereLight(0xb8dcfa, 0x4b5c34, 0.85);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe2b0, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.shadowMapRes, this.shadowMapRes);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 190;
    const d = SHADOW_FRUSTUM_HALF;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.025;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: this.cDayTop.clone() },
        uHorizonColor: { value: this.cDayHorizon.clone() },
        uSunColor: { value: this.cSunDay.clone() },
        uSunDir: { value: new THREE.Vector3(0.6, 0.4, -0.5) },
        uSunIntensity: { value: 1.0 },
        uNightFactor: { value: 0.0 },
      },
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);

    // Dynamic warm lantern PointLight pool (nearest 4 to player; disabled in daylight for 0 shader cost)
    for (let i = 0; i < 4; i++) {
      const pt = new THREE.PointLight(0xffb357, 0, 22, 1.35);
      pt.castShadow = false;
      pt.visible = false;
      scene.add(pt);
      this.lanternLights.push(pt);
    }

    // Player local light: warm torch glow when holding torch/lantern, soft moonlit visibility fill at night
    this.playerLight = new THREE.PointLight(0xc6ddff, 0, 16, 1.4);
    this.playerLight.castShadow = false;
    this.playerLight.visible = false;
    scene.add(this.playerLight);

    this.update(0, new THREE.Vector3(0, 14, 0), 5);
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.sun.castShadow = enabled;
  }

  public setShadowQuality(size: number): void {
    if (this.shadowMapRes === size) return;
    this.shadowMapRes = size;
    this.sun.shadow.mapSize.set(size, size);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    renderDistance: number,
    holdingLight = false,
    headUnderwater = false,
  ): void {
    this.timeOfDay = (this.timeOfDay + dt * this.cycleSpeed) % 1;

    // Sun angle: rises in east (+X), arcs slightly north (-Z) so god-rays shine through the trees into the plaza!
    const angle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const rawY = Math.sin(angle);
    const rawX = Math.cos(angle);
    const sunZ = -0.48;

    this.sunElevation = rawY;
    this.sunDirection.set(rawX, Math.max(-0.2, rawY), sunZ).normalize();

    // Blend factors for golden hour & night
    const dayAmt = THREE.MathUtils.smoothstep(rawY, -0.05, 0.28);
    const duskAmt = 1.0 - Math.min(1, Math.abs(rawY - 0.08) / 0.26);
    this.nightFactor = 1.0 - dayAmt;

    // Sky colors
    this.tmpTop.copy(this.cNightTop).lerp(this.cDayTop, dayAmt).lerp(this.cDuskTop, duskAmt * 0.45);
    this.tmpHor.copy(this.cNightHorizon).lerp(this.cDayHorizon, dayAmt).lerp(this.cDuskHorizon, duskAmt * 0.72);
    this.tmpSun.copy(this.cSunDay).lerp(this.cSunLow, Math.max(duskAmt, 1 - THREE.MathUtils.clamp(rawY / 0.55, 0, 1)));

    this.skyMat.uniforms.uTopColor.value.copy(this.tmpTop);
    this.skyMat.uniforms.uHorizonColor.value.copy(this.tmpHor);
    this.skyMat.uniforms.uSunColor.value.copy(this.tmpSun);
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDirection);
    this.skyMat.uniforms.uSunIntensity.value = Math.max(0.1, dayAmt);
    this.skyMat.uniforms.uNightFactor.value = this.nightFactor;

    // Keep sky dome centered on player
    this.skyMesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    // Underwater murky teal fog when submerged; clear atmospheric sky haze above water
    if (headUnderwater) {
      this.fog.color.setHex(0x1b5c78);
      this.fog.density = 0.105;
    } else {
      this.fog.color.copy(this.tmpHor);
      const targetFar = Math.max(72, renderDistance * 19);
      this.fog.density = 0.56 / targetFar;
    }

    // Directional sun / moon light snapped to texel grid to prevent shadow shimmer
    const useMoon = rawY < -0.02;
    const texelSize = (SHADOW_FRUSTUM_HALF * 2) / this.shadowMapRes;
    const sx = Math.floor(playerPos.x / texelSize) * texelSize;
    const sz = Math.floor(playerPos.z / texelSize) * texelSize;
    this.sun.target.position.set(sx, playerPos.y, sz);

    if (useMoon) {
      this.sun.color.copy(this.cSunNight);
      this.sun.intensity = 1.15;
      const moonDirX = -rawX;
      const moonDirY = Math.max(0.28, -rawY);
      this.sun.position.set(
        sx + moonDirX * 92,
        playerPos.y + moonDirY * 92,
        sz - sunZ * 92,
      );
    } else {
      this.sun.color.copy(this.tmpSun);
      this.sun.intensity = THREE.MathUtils.lerp(0.85, 2.85, dayAmt);
      this.sun.position.set(
        sx + this.sunDirection.x * 92,
        playerPos.y + Math.max(18, this.sunDirection.y * 92),
        sz + this.sunDirection.z * 92,
      );
    }
    this.sun.target.updateMatrixWorld();

    // Smooth hemisphere bounce light so shadowed timber, characters & terrain stay readable at night
    this.hemi.color.copy(this.cHemiNightSky).lerp(this.cHemiDaySky, dayAmt);
    this.hemi.groundColor.copy(this.cHemiNightGround).lerp(this.cHemiDayGround, dayAmt);
    this.hemi.intensity = THREE.MathUtils.lerp(0.85, 1.18, dayAmt);

    // Move pooled lantern PointLights to the closest lanterns around the player
    const lightIntensity = THREE.MathUtils.smoothstep(this.nightFactor, 0.12, 0.8) * 9.0;
    if (lightIntensity < 0.05) {
      for (const pt of this.lanternLights) {
        pt.intensity = 0;
        pt.visible = false;
      }
    } else {
      this.scoredLanterns.length = 0;
      for (const pos of this.lanternPositions) {
        this.scoredLanterns.push({ pos, d2: pos.distanceToSquared(playerPos) });
      }
      this.scoredLanterns.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.lanternLights.length; i++) {
        const pt = this.lanternLights[i];
        const entry = this.scoredLanterns[i];
        if (entry) {
          pt.visible = true;
          pt.position.copy(entry.pos);
          pt.intensity = lightIntensity;
        } else {
          pt.intensity = 0;
          pt.visible = false;
        }
      }
    }

    // Player local light (torch/lantern in hand works anytime including caves; soft moonlit fill at night)
    if (holdingLight) {
      this.playerLight.visible = true;
      this.playerLight.color.copy(this.cPlayerTorch);
      this.playerLight.distance = 24;
      this.playerLight.intensity = 7.5;
      this.playerLight.position.set(playerPos.x, playerPos.y + 1.6, playerPos.z);
    } else if (this.nightFactor > 0.1) {
      this.playerLight.visible = true;
      this.playerLight.color.copy(this.cPlayerMoonFill);
      this.playerLight.distance = 16;
      this.playerLight.intensity = this.nightFactor * 2.8;
      this.playerLight.position.set(playerPos.x, playerPos.y + 1.6, playerPos.z);
    } else {
      this.playerLight.intensity = 0;
      this.playerLight.visible = false;
    }
  }
}
