import * as THREE from 'three';

export type CharacterPose = 'idle' | 'walk' | 'sprint' | 'jump' | 'swim' | 'sit';

export interface HumanoidColors {
  skin: number;
  hair: number;
  tunic: number;
  tunicAccent: number;
  pants: number;
  boots: number;
}

interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  color: number;
}

const SHARED_HUMANOID_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  metalness: 0.02,
});

function mergeColoredBoxes(specs: BoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  let vertOffset = 0;

  for (const s of specs) {
    const geo = new THREE.BoxGeometry(s.w, s.h, s.d);
    geo.translate(s.x, s.y, s.z);
    c.setHex(s.color);

    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      colors.push(c.r, c.g, c.b);
    }

    const idxAttr = geo.index;
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(idxAttr.getX(i) + vertOffset);
      }
    }
    vertOffset += posAttr.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);
  return merged;
}

export class PlayerModel {
  public readonly group = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private animTime = 0;

  constructor(
    colors: HumanoidColors = {
      skin: 0xdcb490,
      hair: 0x3b281c,
      tunic: 0x3d6346,
      tunicAccent: 0x6b4528,
      pants: 0x4b4238,
      boots: 0x2c2017,
    },
    castShadow = true,
  ) {
    const addPart = (parent: THREE.Object3D, specs: BoxSpec[]) => {
      const m = new THREE.Mesh(mergeColoredBoxes(specs), SHARED_HUMANOID_MAT);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Legs pivot at hip (y = 0.72) — 1 draw call per leg
    this.leftLeg.position.set(-0.13, 0.72, 0);
    this.rightLeg.position.set(0.13, 0.72, 0);
    this.body.add(this.leftLeg, this.rightLeg);

    const legSpecs: BoxSpec[] = [
      { w: 0.22, h: 0.56, d: 0.22, x: 0, y: -0.28, z: 0, color: colors.pants },
      { w: 0.23, h: 0.16, d: 0.24, x: 0, y: -0.64, z: -0.01, color: colors.boots },
    ];
    addPart(this.leftLeg, legSpecs);
    addPart(this.rightLeg, legSpecs);

    // Torso (1 draw call)
    addPart(this.body, [
      { w: 0.48, h: 0.56, d: 0.26, x: 0, y: 1.0, z: 0, color: colors.tunic },
      { w: 0.50, h: 0.09, d: 0.28, x: 0, y: 0.77, z: 0, color: colors.tunicAccent },
      { w: 0.11, h: 0.56, d: 0.28, x: -0.08, y: 1.0, z: 0, color: colors.tunicAccent },
    ]);

    // Arms pivot at shoulder (y = 1.24) — 1 draw call per arm
    this.leftArm.position.set(-0.35, 1.24, 0);
    this.rightArm.position.set(0.35, 1.24, 0);
    this.body.add(this.leftArm, this.rightArm);

    const armSpecs: BoxSpec[] = [
      { w: 0.18, h: 0.36, d: 0.18, x: 0, y: -0.18, z: 0, color: colors.tunic },
      { w: 0.16, h: 0.22, d: 0.16, x: 0, y: -0.46, z: 0, color: colors.skin },
    ];
    addPart(this.leftArm, armSpecs);
    addPart(this.rightArm, armSpecs);

    // Head pivots at neck (y = 1.32) — 1 draw call
    this.headPivot.position.set(0, 1.32, 0);
    this.body.add(this.headPivot);

    addPart(this.headPivot, [
      { w: 0.42, h: 0.42, d: 0.42, x: 0, y: 0.21, z: 0, color: colors.skin },
      { w: 0.45, h: 0.13, d: 0.45, x: 0, y: 0.38, z: 0.01, color: colors.hair },
      { w: 0.44, h: 0.24, d: 0.10, x: 0, y: 0.24, z: 0.18, color: colors.hair },
      { w: 0.08, h: 0.07, d: 0.02, x: -0.10, y: 0.21, z: -0.21, color: 0xf4f2ee },
      { w: 0.08, h: 0.07, d: 0.02, x: 0.10, y: 0.21, z: -0.21, color: 0xf4f2ee },
      { w: 0.045, h: 0.055, d: 0.025, x: -0.10, y: 0.205, z: -0.216, color: 0x1f1f24 },
      { w: 0.045, h: 0.055, d: 0.025, x: 0.10, y: 0.205, z: -0.216, color: 0x1f1f24 },
    ]);

    this.group.add(this.body);
  }

  public update(dt: number, pose: CharacterPose, speedNorm = 1, lookYawOffset = 0): void {
    this.animTime += dt;

    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, lookYawOffset, 0);

    if (pose === 'idle') {
      const breath = Math.sin(this.animTime * 2.2);
      this.body.position.y = breath * 0.015;
      this.leftArm.rotation.x = breath * 0.05;
      this.rightArm.rotation.x = -breath * 0.05;
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.leftArm.rotation.z = 0.04;
      this.rightArm.rotation.z = -0.04;
    } else if (pose === 'walk' || pose === 'sprint') {
      const freq = pose === 'sprint' ? 12.5 : 8.5;
      const amp = pose === 'sprint' ? 0.92 : 0.62;
      const phase = this.animTime * freq;
      const swing = Math.sin(phase) * amp * Math.max(0.35, speedNorm);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.85;
      this.rightArm.rotation.x = swing * 0.85;
      this.leftArm.rotation.z = 0.06;
      this.rightArm.rotation.z = -0.06;
      this.body.position.y = Math.abs(Math.cos(phase)) * (pose === 'sprint' ? 0.06 : 0.035);
      this.body.rotation.x = pose === 'sprint' ? -0.1 : -0.03;
    } else if (pose === 'jump') {
      this.leftLeg.rotation.x = 0.35;
      this.rightLeg.rotation.x = -0.25;
      this.leftArm.rotation.x = -0.8;
      this.rightArm.rotation.x = -0.8;
      this.leftArm.rotation.z = 0.16;
      this.rightArm.rotation.z = -0.16;
    } else if (pose === 'swim') {
      const p = this.animTime * 5.2;
      this.body.rotation.x = -0.85;
      this.body.position.y = 0.45 + Math.sin(p) * 0.05;
      this.leftArm.rotation.x = -1.6 + Math.sin(p) * 0.7;
      this.rightArm.rotation.x = -1.6 - Math.sin(p) * 0.7;
      this.leftArm.rotation.z = 0.25;
      this.rightArm.rotation.z = -0.25;
      this.leftLeg.rotation.x = Math.sin(p * 1.4) * 0.45;
      this.rightLeg.rotation.x = -Math.sin(p * 1.4) * 0.45;
      this.headPivot.rotation.x = 0.6;
    } else if (pose === 'sit') {
      this.body.position.y = -0.28;
      this.leftLeg.rotation.x = 1.42;
      this.rightLeg.rotation.x = 1.42;
      this.leftArm.rotation.x = 0.35;
      this.rightArm.rotation.x = 0.35;
      this.leftArm.rotation.z = 0.08;
      this.rightArm.rotation.z = -0.08;
      const sway = Math.sin(this.animTime * 1.5) * 0.03;
      this.headPivot.rotation.y = lookYawOffset + sway;
    }
  }
}
