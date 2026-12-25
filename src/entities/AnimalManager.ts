import * as THREE from 'three';
import { VILLAGE_GROUND_Y, WATER_LEVEL, WORLD_SEED } from '../config';
import { moveWithCollisions, raycastWorld } from '../player/Collision';
import type { ChunkManager } from '../world/ChunkManager';
import { sampleBaseHeight } from '../world/terrainGen';
import { isInsideStream } from '../world/villageLayout';

export type AnimalKind = 'cow' | 'sheep' | 'pig' | 'chicken';

interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  color: number;
}

function mergeAnimalBoxes(specs: BoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  let off = 0;
  for (const s of specs) {
    const g = new THREE.BoxGeometry(s.w, s.h, s.d);
    g.translate(s.x, s.y, s.z);
    c.setHex(s.color);
    const pa = g.attributes.position;
    const na = g.attributes.normal;
    for (let i = 0; i < pa.count; i++) {
      positions.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      normals.push(na.getX(i), na.getY(i), na.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + off);
    }
    off += pa.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  out.setIndex(indices);
  return out;
}

interface AnimalEntity {
  id: string;
  kind: AnimalKind;
  root: THREE.Group;
  body: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  active: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  timer: number;
  fleeTimer: number;
  hitFlash: number;
  respawnTimer: number;
}

export interface HitAnimalResult {
  hit: boolean;
  killed: boolean;
  kind?: AnimalKind;
  x: number;
  y: number;
  z: number;
}

export class AnimalManager {
  public readonly group = new THREE.Group();
  private readonly animals: AnimalEntity[] = [];
  private readonly chunks: ChunkManager;
  private elapsed = 0;

  constructor(chunks: ChunkManager) {
    this.chunks = chunks;

    const cowGeo = mergeAnimalBoxes([
      { w: 0.22, h: 0.55, d: 0.22, x: -0.24, y: 0.27, z: -0.4, color: 0x4b3324 },
      { w: 0.22, h: 0.55, d: 0.22, x: 0.24, y: 0.27, z: -0.4, color: 0x4b3324 },
      { w: 0.22, h: 0.55, d: 0.22, x: -0.24, y: 0.27, z: 0.4, color: 0x4b3324 },
      { w: 0.22, h: 0.55, d: 0.22, x: 0.24, y: 0.27, z: 0.4, color: 0x4b3324 },
      { w: 0.72, h: 0.62, d: 1.15, x: 0, y: 0.82, z: 0, color: 0x5c3e2c },
      { w: 0.48, h: 0.48, d: 0.46, x: 0, y: 1.12, z: -0.72, color: 0x6e4b36 },
      { w: 0.34, h: 0.22, d: 0.1, x: 0, y: 1.0, z: -0.96, color: 0xd9c2b2 },
    ]);

    const sheepGeo = mergeAnimalBoxes([
      { w: 0.18, h: 0.5, d: 0.18, x: -0.2, y: 0.25, z: -0.35, color: 0xc9b8a6 },
      { w: 0.18, h: 0.5, d: 0.18, x: 0.2, y: 0.25, z: -0.35, color: 0xc9b8a6 },
      { w: 0.18, h: 0.5, d: 0.18, x: -0.2, y: 0.25, z: 0.35, color: 0xc9b8a6 },
      { w: 0.18, h: 0.5, d: 0.18, x: 0.2, y: 0.25, z: 0.35, color: 0xc9b8a6 },
      { w: 0.72, h: 0.62, d: 1.02, x: 0, y: 0.78, z: 0, color: 0xf2efe6 },
      { w: 0.38, h: 0.38, d: 0.44, x: 0, y: 1.02, z: -0.64, color: 0xd9cbb8 },
    ]);

    const pigGeo = mergeAnimalBoxes([
      { w: 0.18, h: 0.35, d: 0.18, x: -0.2, y: 0.18, z: -0.32, color: 0xe695a0 },
      { w: 0.18, h: 0.35, d: 0.18, x: 0.2, y: 0.18, z: -0.32, color: 0xe695a0 },
      { w: 0.18, h: 0.35, d: 0.18, x: -0.2, y: 0.18, z: 0.32, color: 0xe695a0 },
      { w: 0.18, h: 0.35, d: 0.18, x: 0.2, y: 0.18, z: 0.32, color: 0xe695a0 },
      { w: 0.62, h: 0.52, d: 0.92, x: 0, y: 0.6, z: 0, color: 0xf0a6b0 },
      { w: 0.42, h: 0.4, d: 0.42, x: 0, y: 0.76, z: -0.58, color: 0xf0a6b0 },
      { w: 0.22, h: 0.16, d: 0.12, x: 0, y: 0.7, z: -0.82, color: 0xd97d8a },
    ]);

    const chickenGeo = mergeAnimalBoxes([
      { w: 0.08, h: 0.26, d: 0.08, x: -0.1, y: 0.13, z: 0, color: 0xe0b63e },
      { w: 0.08, h: 0.26, d: 0.08, x: 0.1, y: 0.13, z: 0, color: 0xe0b63e },
      { w: 0.38, h: 0.36, d: 0.46, x: 0, y: 0.44, z: 0, color: 0xf5f2eb },
      { w: 0.26, h: 0.28, d: 0.26, x: 0, y: 0.72, z: -0.24, color: 0xf5f2eb },
      { w: 0.12, h: 0.08, d: 0.12, x: 0, y: 0.7, z: -0.4, color: 0xe6a832 },
    ]);

    const spawns: Array<{ kind: AnimalKind; geo: THREE.BufferGeometry; hp: number; x: number; z: number }> = [
      { kind: 'cow', geo: cowGeo, hp: 5, x: -46, z: -12 },
      { kind: 'cow', geo: cowGeo, hp: 5, x: -50, z: -4 },
      { kind: 'cow', geo: cowGeo, hp: 5, x: 46, z: -16 },
      { kind: 'sheep', geo: sheepGeo, hp: 4, x: 44, z: -6 },
      { kind: 'sheep', geo: sheepGeo, hp: 4, x: 52, z: -10 },
      { kind: 'sheep', geo: sheepGeo, hp: 4, x: -42, z: -2 },
      { kind: 'pig', geo: pigGeo, hp: 5, x: -24, z: 16 },
      { kind: 'pig', geo: pigGeo, hp: 5, x: 18, z: 18 },
      { kind: 'chicken', geo: chickenGeo, hp: 3, x: -16, z: 15 },
      { kind: 'chicken', geo: chickenGeo, hp: 3, x: 12, z: 16 },
    ];

    spawns.forEach((s, i) => {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
      const root = new THREE.Group();
      const body = new THREE.Mesh(s.geo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      root.add(body);
      const hy = sampleBaseHeight(s.x, s.z, WORLD_SEED);
      const y = Math.max(WATER_LEVEL + 1, hy + 1);
      root.position.set(s.x, y, s.z);
      this.group.add(root);

      this.animals.push({
        id: `${s.kind}_${i}`,
        kind: s.kind,
        root,
        body,
        mat,
        active: true,
        hp: s.hp,
        maxHp: s.hp,
        x: s.x,
        y,
        z: s.z,
        yaw: i * 1.1,
        timer: 2 + i * 0.5,
        fleeTimer: 0,
        hitFlash: 0,
        respawnTimer: 0,
      });
    });
  }

  public getCount(): number {
    return this.animals.filter((a) => a.active).length;
  }

  /** Character hulls for world collision, rays and placement occupancy. */
  public getHulls(): Array<{
    id: string;
    active: boolean;
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
  }> {
    return this.animals.map((a) => ({
      id: `animal_${a.id}`,
      active: a.active,
      x: a.x,
      y: a.y,
      z: a.z,
      radius: 0.36,
      height: 1.2,
    }));
  }

  public tryHitAnimal(
    eyePos: THREE.Vector3,
    forward: THREE.Vector3,
    damage: number,
    maxDist = 4.2,
  ): HitAnimalResult {
    let best: AnimalEntity | null = null;
    let bestDist = maxDist;
    for (const a of this.animals) {
      if (!a.active) continue;
      const dx = a.x - eyePos.x;
      const dy = a.y + 0.65 - eyePos.y;
      const dz = a.z - eyePos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > bestDist) continue;
      const dot = (dx * forward.x + dy * forward.y + dz * forward.z) / Math.max(0.001, dist);
      if (dot > 0.88) {
        const blockHit = raycastWorld(this.chunks, eyePos, forward, dist, {
          includeProps: true,
          includeObbs: true,
        });
        if (blockHit && blockHit.dist < dist - 0.35) continue;
        best = a;
        bestDist = dist;
      }
    }
    if (!best) return { hit: false, killed: false, x: 0, y: 0, z: 0 };

    best.hp -= Math.max(1, damage);
    best.hitFlash = 0.25;
    best.fleeTimer = 4.5;
    const hitX = best.x;
    const hitY = best.y + 0.7;
    const hitZ = best.z;

    if (best.hp <= 0) {
      best.active = false;
      best.root.visible = false;
      best.respawnTimer = 45.0;
      return { hit: true, killed: true, kind: best.kind, x: hitX, y: hitY, z: hitZ };
    }
    return { hit: true, killed: false, kind: best.kind, x: hitX, y: hitY, z: hitZ };
  }

  public update(dt: number, playerPos: THREE.Vector3, holdingWheat: boolean): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (!a.active) {
        a.respawnTimer -= clampedDt;
        if (a.respawnTimer <= 0) {
          a.active = true;
          a.hp = a.maxHp;
          a.root.visible = true;
          a.y = Math.max(VILLAGE_GROUND_Y + 1, sampleBaseHeight(Math.floor(a.x), Math.floor(a.z), WORLD_SEED) + 1);
        }
        continue;
      }
      if (!this.chunks.isAreaLoaded(a.x, a.z, 1.0)) continue;

      if (a.hitFlash > 0) {
        a.hitFlash = Math.max(0, a.hitFlash - clampedDt);
        a.mat.emissive.setHex(a.hitFlash > 0 ? 0x882a22 : 0x000000);
      }

      const dxP = playerPos.x - a.x;
      const dzP = playerPos.z - a.z;
      const distP = Math.hypot(dxP, dzP);
      let moveX = 0;
      let moveZ = 0;
      let speed = 0.9;

      if (a.fleeTimer > 0) {
        a.fleeTimer -= clampedDt;
        moveX = -dxP / Math.max(0.05, distP);
        moveZ = -dzP / Math.max(0.05, distP);
        speed = 3.2;
      } else if (holdingWheat && distP < 12 && distP > 2.2) {
        moveX = dxP / Math.max(0.05, distP);
        moveZ = dzP / Math.max(0.05, distP);
        speed = 1.6;
      } else {
        a.timer -= clampedDt;
        if (a.timer <= 0) {
          a.yaw += (Math.random() - 0.5) * 2.4;
          a.timer = 2.8 + Math.random() * 4.0;
        }
        moveX = -Math.sin(a.yaw);
        moveZ = -Math.cos(a.yaw);
        speed = Math.sin(this.elapsed * 0.4 + i) > 0.2 ? 0.95 : 0;
      }

      if (speed > 0 && !isInsideStream(a.x + moveX * 1.2, a.z + moveZ * 1.2, 1.2)) {
        a.yaw = Math.atan2(-moveX, -moveZ);
        const res = moveWithCollisions(
          this.chunks,
          a.x,
          a.y,
          a.z,
          moveX * speed * clampedDt,
          -9.0 * clampedDt,
          moveZ * speed * clampedDt,
          true,
          0.32,
          1.2,
          `animal_${a.id}`,
        );
        a.x = res.x;
        a.y = res.y;
        a.z = res.z;
        if (res.hitHorizontal) a.yaw += Math.PI * 0.6;
        a.body.position.y = Math.abs(Math.sin(this.elapsed * 6 + i)) * 0.03;
      }

      a.root.position.set(a.x, a.y, a.z);
      a.root.rotation.y = a.yaw;
    }
  }
}
