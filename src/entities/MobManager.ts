import * as THREE from 'three';
import { VILLAGE_GROUND_Y, WATER_LEVEL, WORLD_SEED } from '../config';
import { isPlayerInWater, moveWithCollisions, raycastWorld, type EntityHull } from '../player/Collision';
import type { Difficulty } from '../types';
import type { ChunkManager } from '../world/ChunkManager';
import { sampleBaseHeight } from '../world/terrainGen';
import { HOUSES, LANTERNS, isInsideStream } from '../world/villageLayout';

export type MobKind = 'stalker' | 'voidwalker' | 'zombie' | 'skeleton';
export type MobBehaviorState =
  | 'DORMANT'
  | 'WANDER'
  | 'STALK'
  | 'SWELL'
  | 'ROAM'
  | 'STARE_SHAKE'
  | 'TELEPORT_CHASE'
  | 'CHASE'
  | 'STRAFE_SHOOT';

export interface MobSnapshot {
  id: string;
  kind: MobKind;
  name: string;
  hostile: boolean;
  active: boolean;
  state: MobBehaviorState;
  hp: number;
  x: number;
  y: number;
  z: number;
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

function mergeBoxes(specs: BoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  let offset = 0;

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
      for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + offset);
    }
    offset += pa.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  out.setIndex(indices);
  return out;
}

export interface HitMobResult {
  hit: boolean;
  killed: boolean;
  kind?: MobKind;
  x: number;
  y: number;
  z: number;
}

export interface MobEntity {
  id: string;
  kind: MobKind;
  name: string;
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  active: boolean;
  state: MobBehaviorState;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  wanderYaw: number;
  timer: number;
  fuseTimer: number;
  stareAccum: number;
  attackCooldown: number;
  hitFlash: number;
  burnTimer: number;
  respawnTimer: number;
}

interface ArrowProjectile {
  mesh: THREE.Mesh;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export interface MobCallbacks {
  onMobSound?: (kind: 'hiss' | 'stare' | 'pop' | 'hit' | 'teleport' | 'arrow') => void;
  onPlayerHit?: (knockX: number, knockZ: number, amount: number, cause: string) => void;
  onBurstEffect?: (x: number, y: number, z: number, intensity: number) => void;
  onMobDefeated?: (kind: MobKind) => void;
}

export interface MobUpdateOptions {
  difficulty: Difficulty;
  targetable: boolean;
}

function getDamageMultiplier(difficulty: Difficulty): number {
  switch (difficulty) {
    case 'peaceful':
      return 0;
    case 'easy':
      return 0.6;
    case 'normal':
      return 1.0;
    case 'hard':
      return 1.5;
  }
}

export class MobManager {
  public readonly group = new THREE.Group();
  private readonly mobs: MobEntity[] = [];
  private readonly arrows: ArrowProjectile[] = [];
  private readonly chunks: ChunkManager;
  private readonly callbacks: MobCallbacks;
  private elapsed = 0;

  constructor(chunks: ChunkManager, callbacks: MobCallbacks = {}) {
    this.chunks = chunks;
    this.callbacks = callbacks;

    // 1. Moss Stalkers (Creeper-style hostile night mobs — 3 pooled instances)
    const stalkerGeo = mergeBoxes([
      { w: 0.24, h: 0.34, d: 0.24, x: -0.15, y: 0.17, z: -0.18, color: 0x2f5428 },
      { w: 0.24, h: 0.34, d: 0.24, x: 0.15, y: 0.17, z: -0.18, color: 0x2f5428 },
      { w: 0.24, h: 0.34, d: 0.24, x: -0.15, y: 0.17, z: 0.18, color: 0x2b4d24 },
      { w: 0.24, h: 0.34, d: 0.24, x: 0.15, y: 0.17, z: 0.18, color: 0x2b4d24 },
      { w: 0.42, h: 0.76, d: 0.28, x: 0, y: 0.72, z: 0, color: 0x4b7d39 },
      { w: 0.46, h: 0.46, d: 0.46, x: 0, y: 1.33, z: 0, color: 0x598f44 },
      { w: 0.09, h: 0.09, d: 0.03, x: -0.11, y: 1.39, z: -0.23, color: 0x111710 },
      { w: 0.09, h: 0.09, d: 0.03, x: 0.11, y: 1.39, z: -0.23, color: 0x111710 },
      { w: 0.16, h: 0.11, d: 0.03, x: 0, y: 1.24, z: -0.23, color: 0x111710 },
    ]);

    for (let i = 0; i < 3; i++) {
      this.spawnPooledMob(`stalker_${i}`, 'stalker', 'Moss Stalker', stalkerGeo, 3, 0x000000, 0, i * 2.1 + 0.4, 30, 42, false);
    }

    // 2. Void Walkers (Enderman-style tall neutral forest mystics — 2 instances)
    const walkerGeo = mergeBoxes([
      { w: 0.12, h: 1.15, d: 0.12, x: -0.11, y: 0.57, z: 0, color: 0x17151f },
      { w: 0.12, h: 1.15, d: 0.12, x: 0.11, y: 0.57, z: 0, color: 0x17151f },
      { w: 0.38, h: 0.68, d: 0.2, x: 0, y: 1.48, z: 0, color: 0x1f1b2b },
      { w: 0.1, h: 1.1, d: 0.1, x: -0.26, y: 1.26, z: 0, color: 0x17151f },
      { w: 0.1, h: 1.1, d: 0.1, x: 0.26, y: 1.26, z: 0, color: 0x17151f },
      { w: 0.42, h: 0.42, d: 0.42, x: 0, y: 2.04, z: 0, color: 0x191624 },
      { w: 0.11, h: 0.05, d: 0.03, x: -0.11, y: 2.03, z: -0.215, color: 0xd97aff },
      { w: 0.11, h: 0.05, d: 0.03, x: 0.11, y: 2.03, z: -0.215, color: 0xd97aff },
    ]);

    for (let i = 0; i < 2; i++) {
      this.spawnPooledMob(`voidwalker_${i}`, 'voidwalker', 'Void Walker', walkerGeo, 4, 0x1a0929, 0.45, i * 3.1 + 1.2, 34, 46, true);
    }

    // 3. Zombies (Night melee hostiles — 3 pooled instances)
    const zombieGeo = mergeBoxes([
      { w: 0.22, h: 0.66, d: 0.22, x: -0.12, y: 0.33, z: 0, color: 0x2f3c7d },
      { w: 0.22, h: 0.66, d: 0.22, x: 0.12, y: 0.33, z: 0, color: 0x28346e },
      { w: 0.46, h: 0.64, d: 0.26, x: 0, y: 0.98, z: 0, color: 0x3b8ea5 },
      // Outstretched zombie arms facing -Z
      { w: 0.2, h: 0.2, d: 0.64, x: -0.33, y: 1.18, z: -0.26, color: 0x568247 },
      { w: 0.2, h: 0.2, d: 0.64, x: 0.33, y: 1.18, z: -0.26, color: 0x568247 },
      // Green head + dark eyes
      { w: 0.44, h: 0.44, d: 0.44, x: 0, y: 1.52, z: 0, color: 0x5b8a4b },
      { w: 0.08, h: 0.06, d: 0.03, x: -0.1, y: 1.54, z: -0.225, color: 0x162113 },
      { w: 0.08, h: 0.06, d: 0.03, x: 0.1, y: 1.54, z: -0.225, color: 0x162113 },
    ]);

    for (let i = 0; i < 3; i++) {
      this.spawnPooledMob(`zombie_${i}`, 'zombie', 'Zombie', zombieGeo, 4, 0x000000, 0, i * 2.0 + 0.9, 25, 38, false);
    }

    // 4. Skeletons (Night ranged archers — 2 pooled instances)
    const skeletonGeo = mergeBoxes([
      { w: 0.11, h: 0.72, d: 0.11, x: -0.12, y: 0.36, z: 0, color: 0xd9d5c5 },
      { w: 0.11, h: 0.72, d: 0.11, x: 0.12, y: 0.36, z: 0, color: 0xd9d5c5 },
      { w: 0.38, h: 0.6, d: 0.18, x: 0, y: 1.02, z: 0, color: 0xc8c4b4 },
      { w: 0.1, h: 0.1, d: 0.52, x: -0.26, y: 1.18, z: -0.2, color: 0xd9d5c5 },
      { w: 0.1, h: 0.1, d: 0.52, x: 0.26, y: 1.18, z: -0.2, color: 0xd9d5c5 },
      // Bow in left hand
      { w: 0.06, h: 0.68, d: 0.08, x: -0.32, y: 1.18, z: -0.45, color: 0x6b4728 },
      { w: 0.03, h: 0.62, d: 0.03, x: -0.32, y: 1.18, z: -0.38, color: 0xe6e0d2 },
      // Skull
      { w: 0.42, h: 0.42, d: 0.42, x: 0, y: 1.54, z: 0, color: 0xe6e2d5 },
      { w: 0.09, h: 0.08, d: 0.03, x: -0.1, y: 1.56, z: -0.215, color: 0x1d1d1b },
      { w: 0.09, h: 0.08, d: 0.03, x: 0.1, y: 1.56, z: -0.215, color: 0x1d1d1b },
    ]);

    for (let i = 0; i < 2; i++) {
      this.spawnPooledMob(`skeleton_${i}`, 'skeleton', 'Skeleton', skeletonGeo, 3, 0x000000, 0, i * 2.8 + 1.8, 28, 42, false);
    }

    // Pooled arrow projectiles for Skeletons
    const arrowGeo = new THREE.BoxGeometry(0.08, 0.08, 0.72);
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xc29e68, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(arrowGeo, arrowMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.arrows.push({
        mesh,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
      });
    }
  }

  private spawnPooledMob(
    id: string,
    kind: MobKind,
    name: string,
    geo: THREE.BufferGeometry,
    maxHp: number,
    emissiveHex: number,
    emissiveIntensity: number,
    angle: number,
    minR: number,
    maxR: number,
    startActive: boolean,
  ): void {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity,
    });
    const root = new THREE.Group();
    const bodyMesh = new THREE.Mesh(geo, mat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);
    root.visible = startActive;
    this.group.add(root);

    const pos = this.pickPerimeterPoint(angle, minR, maxR);
    root.position.set(pos.x, pos.y, pos.z);
    this.mobs.push({
      id,
      kind,
      name,
      root,
      bodyMesh,
      mat,
      active: startActive,
      state: startActive ? 'ROAM' : 'DORMANT',
      hp: maxHp,
      maxHp,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: 0,
      wanderYaw: angle,
      timer: 2 + Math.random() * 2,
      fuseTimer: 0,
      stareAccum: 0,
      attackCooldown: 0,
      hitFlash: 0,
      burnTimer: 0,
      respawnTimer: 0,
    });
  }

  private pickPerimeterPoint(angle: number, minR: number, maxR: number): { x: number; y: number; z: number } {
    for (let attempt = 0; attempt < 10; attempt++) {
      const a = angle + attempt * 0.55;
      const r = minR + ((attempt * 3.7) % (maxR - minR));
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isInsideStream(x, z, 2.5)) continue;
      const h = sampleBaseHeight(Math.floor(x), Math.floor(z), WORLD_SEED);
      if (h > WATER_LEVEL + 1 && h < VILLAGE_GROUND_Y + 14) {
        return { x, y: h + 1, z };
      }
    }
    return { x: -30, y: VILLAGE_GROUND_Y + 2, z: 18 };
  }

  private isPlayerInsideAnyHouse(px: number, pz: number): boolean {
    for (const h of HOUSES) {
      if (px > h.x && px < h.x + h.w && pz > h.z && pz < h.z + h.d) return true;
    }
    return false;
  }

  private nearestLanternRepel(x: number, z: number): { rx: number; rz: number } | null {
    for (const l of LANTERNS) {
      const dx = x - l.x;
      const dz = z - l.z;
      const d = Math.hypot(dx, dz);
      if (d < 4.5 && d > 0.01) {
        return { rx: dx / d, rz: dz / d };
      }
    }
    return null;
  }

  public getHulls(): EntityHull[] {
    return this.mobs.map((m) => ({
      id: `mob_${m.id}`,
      active: m.active,
      x: m.x,
      y: m.y,
      z: m.z,
      radius: m.kind === 'stalker' ? 0.32 : 0.3,
      height: m.kind === 'voidwalker' ? 2.25 : m.kind === 'stalker' ? 1.6 : 1.75,
    }));
  }

  public getSnapshots(): MobSnapshot[] {
    return this.mobs.map((m) => ({
      id: m.id,
      kind: m.kind,
      name: m.name,
      hostile:
        m.kind !== 'voidwalker' ||
        m.state === 'TELEPORT_CHASE' ||
        m.state === 'STARE_SHAKE',
      active: m.active,
      state: m.state,
      hp: m.hp,
      x: Number(m.x.toFixed(2)),
      y: Number(m.y.toFixed(2)),
      z: Number(m.z.toFixed(2)),
    }));
  }

  public getActiveRadarDots(): Array<{ x: number; z: number; hostile: boolean }> {
    const out: Array<{ x: number; z: number; hostile: boolean }> = [];
    for (const m of this.mobs) {
      if (!m.active) continue;
      out.push({
        x: m.x,
        z: m.z,
        hostile:
          m.kind !== 'voidwalker' ||
          m.state === 'TELEPORT_CHASE' ||
          m.state === 'STARE_SHAKE',
      });
    }
    return out;
  }

  public tryHitMob(
    eyePos: THREE.Vector3,
    forward: THREE.Vector3,
    damage = 1,
    isCrit = false,
    maxDist = 4.2,
  ): HitMobResult {
    let best: MobEntity | null = null;
    let bestDist = maxDist;

    for (const m of this.mobs) {
      if (!m.active) continue;
      const centerY = m.y + (m.kind === 'voidwalker' ? 1.3 : 0.95);
      const dx = m.x - eyePos.x;
      const dy = centerY - eyePos.y;
      const dz = m.z - eyePos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > bestDist) continue;
      const dot = (dx * forward.x + dy * forward.y + dz * forward.z) / Math.max(0.001, dist);
      if (dot > 0.88) {
        // Walls/props/vehicles in front of the mob block the melee hit.
        const blockHit = raycastWorld(this.chunks, eyePos, forward, dist, {
          includeProps: true,
          includeObbs: true,
        });
        if (blockHit && blockHit.dist < dist - 0.5) continue;
        best = m;
        bestDist = dist;
      }
    }

    if (!best) return { hit: false, killed: false, x: 0, y: 0, z: 0 };

    const finalDmg = Math.max(1, Math.round(damage * (isCrit ? 1.5 : 1)));
    best.hp -= finalDmg;
    best.hitFlash = 0.25;
    this.callbacks.onMobSound?.('hit');

    const pushX = best.x - eyePos.x;
    const pushZ = best.z - eyePos.z;
    const len = Math.max(0.01, Math.hypot(pushX, pushZ));
    const moved = moveWithCollisions(
      this.chunks,
      best.x,
      best.y + 0.15,
      best.z,
      (pushX / len) * (isCrit ? 1.85 : 1.35),
      0.2,
      (pushZ / len) * (isCrit ? 1.85 : 1.35),
      false,
      0.34,
      best.kind === 'voidwalker' ? 2.2 : 1.7,
      `mob_${best.id}`,
    );
    best.x = moved.x;
    best.y = moved.y;
    best.z = moved.z;

    if (best.kind === 'stalker' && best.state === 'SWELL') {
      best.fuseTimer = Math.max(0, best.fuseTimer - 0.6);
    } else if (best.kind === 'voidwalker' && best.hp > 0) {
      this.teleportMobNear(best, best.x + (Math.random() - 0.5) * 10, best.z + (Math.random() - 0.5) * 10);
      best.state = 'TELEPORT_CHASE';
      best.timer = 9.0;
    }

    const hitX = best.x;
    const hitY = best.y + 0.8;
    const hitZ = best.z;
    const kind = best.kind;

    if (best.hp <= 0) {
      this.callbacks.onBurstEffect?.(hitX, hitY, hitZ, isCrit ? 1.6 : 1.2);
      this.callbacks.onMobDefeated?.(kind);
      best.active = false;
      best.root.visible = false;
      best.state = 'DORMANT';
      best.respawnTimer = 22.0;
      return { hit: true, killed: true, kind, x: hitX, y: hitY, z: hitZ };
    }

    return { hit: true, killed: false, kind, x: hitX, y: hitY, z: hitZ };
  }

  public damageMobById(
    mobId: string,
    damage: number,
    fromX: number,
    fromZ: number,
  ): { hit: boolean; killed: boolean; mobName?: string; kind?: MobKind; x: number; y: number; z: number } {
    const best = this.mobs.find((m) => m.id === mobId && m.active);
    if (!best) return { hit: false, killed: false, x: 0, y: 0, z: 0 };

    best.hp -= Math.max(1, Math.round(damage));
    best.hitFlash = 0.25;
    this.callbacks.onMobSound?.('hit');

    const pushX = best.x - fromX;
    const pushZ = best.z - fromZ;
    const len = Math.max(0.01, Math.hypot(pushX, pushZ));
    const moved = moveWithCollisions(
      this.chunks,
      best.x,
      best.y + 0.15,
      best.z,
      (pushX / len) * 1.2,
      0.18,
      (pushZ / len) * 1.2,
      false,
      0.34,
      best.kind === 'voidwalker' ? 2.2 : 1.7,
      `mob_${best.id}`,
    );
    best.x = moved.x;
    best.y = moved.y;
    best.z = moved.z;

    if (best.kind === 'voidwalker' && best.hp > 0) {
      best.state = 'TELEPORT_CHASE';
      best.timer = 9.0;
    }

    const hitX = best.x;
    const hitY = best.y + 0.8;
    const hitZ = best.z;
    const kind = best.kind;
    const mobName = best.name;

    if (best.hp <= 0) {
      this.callbacks.onBurstEffect?.(hitX, hitY, hitZ, 1.3);
      this.callbacks.onMobDefeated?.(kind);
      best.active = false;
      best.root.visible = false;
      best.state = 'DORMANT';
      best.respawnTimer = 22.0;
      return { hit: true, killed: true, mobName, kind, x: hitX, y: hitY, z: hitZ };
    }

    return { hit: true, killed: false, mobName, kind, x: hitX, y: hitY, z: hitZ };
  }

  private fireArrow(m: MobEntity, targetX: number, targetY: number, targetZ: number): void {
    const slot = this.arrows.find((a) => !a.active);
    if (!slot) return;
    const sx = m.x;
    const sy = m.y + 1.3;
    const sz = m.z;
    const dx = targetX - sx;
    const dy = targetY + 1.0 - sy;
    const dz = targetZ - sz;
    const d = Math.max(0.01, Math.hypot(dx, dy, dz));
    const speed = 16.0;

    slot.active = true;
    slot.x = sx;
    slot.y = sy;
    slot.z = sz;
    slot.vx = (dx / d) * speed;
    slot.vy = (dy / d) * speed + 0.6;
    slot.vz = (dz / d) * speed;
    slot.life = 2.4;
    slot.mesh.position.set(sx, sy, sz);
    slot.mesh.lookAt(sx + slot.vx, sy + slot.vy, sz + slot.vz);
    slot.mesh.visible = true;
    this.callbacks.onMobSound?.('arrow');
  }

  private updateArrows(
    dt: number,
    playerPos: THREE.Vector3,
    targetable: boolean,
    diffMult: number,
  ): void {
    const stepDt = Math.min(dt, 0.05);
    for (const a of this.arrows) {
      if (!a.active) continue;
      a.life -= stepDt;
      if (a.life <= 0) {
        a.active = false;
        a.mesh.visible = false;
        continue;
      }

      const ox = a.x;
      const oy = a.y;
      const oz = a.z;
      a.vy -= 4.2 * stepDt;
      const nx = ox + a.vx * stepDt;
      const ny = oy + a.vy * stepDt;
      const nz = oz + a.vz * stepDt;
      const sx = nx - ox;
      const sy = ny - oy;
      const sz = nz - oz;
      const segLen = Math.hypot(sx, sy, sz);

      // Swept segment against voxels + prop boxes + vehicle OBBs (blocks, fences, carts, cars).
      let hitDist = Infinity;
      if (segLen > 1e-6) {
        const worldHit = raycastWorld(
          this.chunks,
          { x: ox, y: oy, z: oz },
          { x: sx, y: sy, z: sz },
          segLen,
          { includeProps: true, includeObbs: true },
        );
        if (worldHit) hitDist = worldHit.dist;
      }

      // Swept segment vs the player's vertical capsule (radius 0.72, height 1.85).
      let playerHit = false;
      if (targetable && segLen > 1e-6) {
        const pyMin = playerPos.y;
        const pyMax = playerPos.y + 1.85;
        let tMin = 0;
        let tMax = 1;
        if (Math.abs(sy) < 1e-8) {
          if (oy < pyMin || oy > pyMax) tMin = 2;
        } else {
          let t1 = (pyMin - oy) / sy;
          let t2 = (pyMax - oy) / sy;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
        }
        if (tMin <= tMax) {
          const hLen2 = sx * sx + sz * sz;
          let tClosest = tMin;
          if (hLen2 > 1e-8) {
            tClosest = ((playerPos.x - ox) * sx + (playerPos.z - oz) * sz) / hLen2;
            tClosest = Math.max(tMin, Math.min(tMax, tClosest));
          }
          const hx = ox + sx * tClosest - playerPos.x;
          const hz = oz + sz * tClosest - playerPos.z;
          if (Math.hypot(hx, hz) < 0.72 && tClosest * segLen <= hitDist) {
            playerHit = true;
          }
        }
      }

      if (hitDist < Infinity) {
        a.active = false;
        a.mesh.visible = false;
        continue;
      }

      if (playerHit) {
        const len = Math.max(0.01, Math.hypot(a.vx, a.vz));
        const dmg = Math.max(1, Math.round(3 * diffMult));
        this.callbacks.onPlayerHit?.(
          (a.vx / len) * 4.5,
          (a.vz / len) * 4.5,
          dmg,
          'Shot by Skeleton',
        );
        a.active = false;
        a.mesh.visible = false;
        continue;
      }

      a.x = nx;
      a.y = ny;
      a.z = nz;
      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
    }
  }

  private teleportMobNear(m: MobEntity, targetX: number, targetZ: number): void {
    for (let i = 0; i < 8; i++) {
      const tx = targetX + (Math.random() - 0.5) * 8;
      const tz = targetZ + (Math.random() - 0.5) * 8;
      if (isInsideStream(tx, tz, 2.0)) continue;
      const h = sampleBaseHeight(Math.floor(tx), Math.floor(tz), WORLD_SEED);
      if (h > WATER_LEVEL) {
        this.callbacks.onBurstEffect?.(m.x, m.y + 1.0, m.z, 0.7);
        m.x = tx;
        m.y = h + 1;
        m.z = tz;
        m.root.position.set(m.x, m.y, m.z);
        this.callbacks.onMobSound?.('teleport');
        return;
      }
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    playerSpeed: number,
    nightFactor: number,
    options: MobUpdateOptions = { difficulty: 'normal', targetable: true },
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;
    const diffMult = getDamageMultiplier(options.difficulty);
    const peaceful = options.difficulty === 'peaceful';
    const playerIndoors = this.isPlayerInsideAnyHouse(playerPos.x, playerPos.z);

    this.updateArrows(clampedDt, playerPos, options.targetable && !peaceful, diffMult);

    for (let idx = 0; idx < this.mobs.length; idx++) {
      const m = this.mobs[idx];

      // Peaceful removes all hostile night mobs and pacifies Void Walkers
      if (peaceful && m.kind !== 'voidwalker') {
        if (m.active) {
          m.active = false;
          m.state = 'DORMANT';
          m.root.visible = false;
          m.bodyMesh.scale.set(1, 1, 1);
        }
        continue;
      }

      if (m.respawnTimer > 0) {
        m.respawnTimer -= clampedDt;
        if (m.respawnTimer <= 0) {
          const pos = this.pickPerimeterPoint(this.elapsed + idx * 2.3, 30, 44);
          m.x = pos.x;
          m.y = pos.y;
          m.z = pos.z;
          m.hp = m.maxHp;
          if (m.kind === 'voidwalker') {
            m.active = true;
            m.state = 'ROAM';
            m.root.visible = true;
          }
        } else {
          continue;
        }
      }

      // Hostile monsters spawn at dusk/night in dark areas (block light <= 7)
      if (m.kind !== 'voidwalker') {
        const spawnThresh = m.kind === 'stalker' ? 0.42 : 0.35;
        const shouldBeActive = nightFactor > spawnThresh;
        if (shouldBeActive && !m.active) {
          const pos = this.pickPerimeterPoint(this.elapsed + idx * 2.0, 24, 38);
          // Respect nearby torch/lantern block light protection
          if (this.chunks.getBlockLightAt(pos.x, pos.y, pos.z) > 7) continue;
          m.x = pos.x;
          m.y = pos.y;
          m.z = pos.z;
          m.hp = m.maxHp;
          m.active = true;
          m.state = 'WANDER';
          m.fuseTimer = 0;
          m.burnTimer = 0;
          m.mat.emissive.setHex(0x000000);
          m.mat.emissiveIntensity = 0;
          m.root.visible = true;
        } else if (!shouldBeActive && m.active) {
          // Daylight undead burning for Zombies & Skeletons during sunrise/day!
          if (m.kind === 'zombie' || m.kind === 'skeleton') {
            m.burnTimer += clampedDt;
            m.mat.emissive.setHex(0xd95212);
            m.mat.emissiveIntensity = 0.85;
            if (m.burnTimer >= 0.85) {
              m.burnTimer = 0;
              m.hp -= 1;
              if (m.hp <= 0) {
                this.callbacks.onBurstEffect?.(m.x, m.y + 0.8, m.z, 0.8);
                m.active = false;
                m.state = 'DORMANT';
                m.root.visible = false;
                m.mat.emissive.setHex(0x000000);
                m.mat.emissiveIntensity = 0;
                continue;
              }
            }
          } else {
            m.active = false;
            m.state = 'DORMANT';
            m.root.visible = false;
            m.bodyMesh.scale.set(1, 1, 1);
            m.mat.emissive.setHex(0x000000);
            m.mat.emissiveIntensity = 0;
            continue;
          }
        }
      }

      if (!m.active || !this.chunks.isAreaLoaded(m.x, m.z, 1.0)) continue;

      if (m.attackCooldown > 0) m.attackCooldown -= clampedDt;
      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - clampedDt);
        m.mat.emissive.setHex(
          m.hitFlash > 0 ? 0x883322 : m.kind === 'voidwalker' ? 0x1a0929 : 0x000000,
        );
      }

      const dxP = playerPos.x - m.x;
      const dzP = playerPos.z - m.z;
      const distP = Math.hypot(dxP, dzP);

      if (m.kind === 'stalker') {
        this.updateStalker(m, clampedDt, dxP, dzP, distP, playerSpeed, playerIndoors, options.targetable, diffMult);
      } else if (m.kind === 'zombie') {
        this.updateZombie(m, clampedDt, dxP, dzP, distP, playerIndoors, options.targetable, diffMult);
      } else if (m.kind === 'skeleton') {
        this.updateSkeleton(m, clampedDt, playerPos, dxP, dzP, distP, playerIndoors, options.targetable);
      } else {
        this.updateVoidWalker(
          m,
          clampedDt,
          playerPos,
          playerForward,
          dxP,
          dzP,
          distP,
          options.targetable && !peaceful,
          diffMult,
        );
      }
    }
  }

  private wanderStep(m: MobEntity, dt: number, speed: number, height: number): void {
    m.timer -= dt;
    if (m.timer <= 0) {
      m.wanderYaw += (Math.random() - 0.5) * 2.2;
      m.timer = 2.5 + Math.random() * 3.0;
    }
    let moveX = -Math.sin(m.wanderYaw);
    let moveZ = -Math.cos(m.wanderYaw);
    const repel = this.nearestLanternRepel(m.x, m.z);
    if (repel) {
      moveX = repel.rx;
      moveZ = repel.rz;
      m.wanderYaw = Math.atan2(-moveX, -moveZ);
    }
    m.yaw = Math.atan2(-moveX, -moveZ);
    const res = moveWithCollisions(
      this.chunks,
      m.x,
      m.y,
      m.z,
      moveX * speed * dt,
      -9.0 * dt,
      moveZ * speed * dt,
      true,
      0.32,
      height,
      `mob_${m.id}`,
    );
    m.x = res.x;
    m.y = res.y;
    m.z = res.z;
    if (res.hitHorizontal) m.wanderYaw += Math.PI * 0.65;
    m.bodyMesh.position.y = Math.abs(Math.sin(this.elapsed * 8)) * 0.04;
    m.root.position.set(m.x, m.y, m.z);
    m.root.rotation.y = m.yaw;
  }

  private updateZombie(
    m: MobEntity,
    dt: number,
    dxP: number,
    dzP: number,
    distP: number,
    playerIndoors: boolean,
    targetable: boolean,
    diffMult: number,
  ): void {
    const detectRadius = playerIndoors ? 5.0 : 16.0;
    if (!targetable || distP > detectRadius) {
      m.state = 'WANDER';
      this.wanderStep(m, dt, 1.25, 1.75);
      return;
    }

    m.state = 'CHASE';
    const nx = dxP / Math.max(0.01, distP);
    const nz = dzP / Math.max(0.01, distP);
    m.yaw = Math.atan2(-nx, -nz);

    const res = moveWithCollisions(
      this.chunks,
      m.x,
      m.y,
      m.z,
      nx * 2.35 * dt,
      -9.0 * dt,
      nz * 2.35 * dt,
      true,
      0.32,
      1.75,
      `mob_${m.id}`,
    );
    m.x = res.x;
    m.y = res.y;
    m.z = res.z;
    m.bodyMesh.position.y = Math.abs(Math.sin(this.elapsed * 9)) * 0.05;
    m.root.position.set(m.x, m.y, m.z);
    m.root.rotation.y = m.yaw;

    if (distP < 1.65 && m.attackCooldown <= 0 && !playerIndoors) {
      m.attackCooldown = 1.25;
      const dmg = Math.max(1, Math.round(3 * diffMult));
      this.callbacks.onPlayerHit?.(nx * 5.2, nz * 5.2, dmg, 'Slain by Zombie');
    }
  }

  private updateSkeleton(
    m: MobEntity,
    dt: number,
    playerPos: THREE.Vector3,
    dxP: number,
    dzP: number,
    distP: number,
    playerIndoors: boolean,
    targetable: boolean,
  ): void {
    const detectRadius = playerIndoors ? 6.0 : 18.0;
    if (!targetable || distP > detectRadius) {
      m.state = 'WANDER';
      this.wanderStep(m, dt, 1.2, 1.75);
      return;
    }

    m.state = 'STRAFE_SHOOT';
    const nx = dxP / Math.max(0.01, distP);
    const nz = dzP / Math.max(0.01, distP);
    m.yaw = Math.atan2(-nx, -nz);

    // Keep ideal bow range (7..13 blocks)
    let moveMag = 0;
    if (distP < 7.0) moveMag = -1.6;
    else if (distP > 13.0) moveMag = 1.9;
    const strafe = Math.sin(this.elapsed * 1.4 + m.x * 0.2) * 0.9;
    const vx = (nx * moveMag - nz * strafe) * dt;
    const vz = (nz * moveMag + nx * strafe) * dt;

    const res = moveWithCollisions(this.chunks, m.x, m.y, m.z, vx, -9.0 * dt, vz, true, 0.3, 1.75, `mob_${m.id}`);
    m.x = res.x;
    m.y = res.y;
    m.z = res.z;
    m.root.position.set(m.x, m.y, m.z);
    m.root.rotation.y = m.yaw;

    if (!playerIndoors && m.attackCooldown <= 0 && distP < 17.5) {
      m.attackCooldown = 2.35;
      this.fireArrow(m, playerPos.x, playerPos.y, playerPos.z);
    }
  }

  private updateStalker(
    m: MobEntity,
    dt: number,
    dxP: number,
    dzP: number,
    distP: number,
    playerSpeed: number,
    playerIndoors: boolean,
    targetable: boolean,
    diffMult: number,
  ): void {
    if (!targetable) {
      m.state = 'WANDER';
      m.fuseTimer = 0;
      m.bodyMesh.scale.set(1, 1, 1);
      m.mat.emissive.setHex(0x000000);
      this.wanderStep(m, dt, 1.25, 1.6);
      return;
    }

    const detectRadius = playerIndoors ? 4.0 : playerSpeed < 2.1 ? 7.5 : 14.5;

    if (m.state === 'SWELL') {
      if (distP > 6.5) {
        m.state = 'STALK';
        m.fuseTimer = 0;
        m.bodyMesh.scale.set(1, 1, 1);
        m.mat.emissive.setHex(0x000000);
      } else {
        m.fuseTimer += dt;
        const pulse = 1 + Math.sin(m.fuseTimer * 26) * 0.08 + (m.fuseTimer / 1.5) * 0.16;
        m.bodyMesh.scale.set(pulse, pulse, pulse);
        if (m.hitFlash <= 0) {
          m.mat.emissive.setHex(Math.sin(m.fuseTimer * 28) > 0 ? 0x6e5b1e : 0x162410);
        }

        if (m.fuseTimer >= 1.5) {
          this.callbacks.onMobSound?.('pop');
          this.callbacks.onBurstEffect?.(m.x, m.y + 0.8, m.z, 1.5);
          if (distP < 6.5) {
            const nx = dxP / Math.max(0.05, distP);
            const nz = dzP / Math.max(0.05, distP);
            const dmg = Math.max(1, Math.round(10 * diffMult));
            this.callbacks.onPlayerHit?.(nx * 7.5, nz * 7.5, dmg, 'Blown up by Moss Stalker');
          }
          m.bodyMesh.scale.set(1, 1, 1);
          m.mat.emissive.setHex(0x000000);
          m.active = false;
          m.root.visible = false;
          m.state = 'DORMANT';
          m.respawnTimer = 25.0;
          return;
        }
      }
    } else if (distP <= 3.0 && !playerIndoors) {
      m.state = 'SWELL';
      m.fuseTimer = 0;
      this.callbacks.onMobSound?.('hiss');
    } else if (distP <= detectRadius) {
      m.state = 'STALK';
    } else {
      m.state = 'WANDER';
    }

    if (m.state === 'STALK') {
      const moveX = dxP / Math.max(0.01, distP);
      const moveZ = dzP / Math.max(0.01, distP);
      m.yaw = Math.atan2(-moveX, -moveZ);
      const res = moveWithCollisions(
        this.chunks,
        m.x,
        m.y,
        m.z,
        moveX * 2.55 * dt,
        -9.0 * dt,
        moveZ * 2.55 * dt,
        true,
        0.32,
        1.6,
        `mob_${m.id}`,
      );
      m.x = res.x;
      m.y = res.y;
      m.z = res.z;
      m.bodyMesh.position.y = Math.abs(Math.sin(this.elapsed * 8)) * 0.04;
      m.root.position.set(m.x, m.y, m.z);
      m.root.rotation.y = m.yaw;
    } else if (m.state === 'WANDER') {
      this.wanderStep(m, dt, 1.25, 1.6);
    } else {
      m.root.position.set(m.x, m.y, m.z);
      m.root.rotation.y = m.yaw;
    }
  }

  private updateVoidWalker(
    m: MobEntity,
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    dxP: number,
    dzP: number,
    distP: number,
    targetable: boolean,
    diffMult: number,
  ): void {
    if (isPlayerInWater(this.chunks, m.x, m.y, m.z) || isInsideStream(m.x, m.z, 0.4)) {
      const safe = this.pickPerimeterPoint(this.elapsed * 1.7, 30, 44);
      m.x = safe.x;
      m.y = safe.y;
      m.z = safe.z;
      m.state = 'ROAM';
      this.callbacks.onMobSound?.('teleport');
    }

    if (!targetable) {
      m.state = 'ROAM';
      m.stareAccum = 0;
      m.bodyMesh.position.set(0, 0, 0);
    }

    if (targetable && m.state === 'ROAM' && distP < 36) {
      const headVecX = m.x - playerPos.x;
      const headVecY = m.y + 1.95 - (playerPos.y + 1.55);
      const headVecZ = m.z - playerPos.z;
      const d = Math.max(0.001, Math.hypot(headVecX, headVecY, headVecZ));
      const dot =
        (headVecX * playerForward.x + headVecY * playerForward.y + headVecZ * playerForward.z) / d;

      if (dot > 0.985) {
        m.stareAccum += dt;
        if (m.stareAccum > 0.45) {
          m.state = 'STARE_SHAKE';
          m.timer = 1.2;
          m.stareAccum = 0;
          this.callbacks.onMobSound?.('stare');
        }
      } else {
        m.stareAccum = Math.max(0, m.stareAccum - dt * 1.5);
      }
    }

    if (m.state === 'STARE_SHAKE') {
      m.yaw = Math.atan2(-dxP, -dzP);
      m.bodyMesh.position.x = (Math.random() - 0.5) * 0.09;
      m.bodyMesh.position.z = (Math.random() - 0.5) * 0.09;
      m.timer -= dt;
      if (m.timer <= 0) {
        m.bodyMesh.position.set(0, 0, 0);
        m.state = 'TELEPORT_CHASE';
        m.timer = 10.0;
        this.teleportMobNear(
          m,
          playerPos.x - (dxP / Math.max(1, distP)) * 4.5,
          playerPos.z - (dzP / Math.max(1, distP)) * 4.5,
        );
      }
    } else if (m.state === 'TELEPORT_CHASE') {
      m.timer -= dt;
      if (m.timer <= 0 || distP > 42) {
        m.state = 'ROAM';
        m.timer = 3.0;
      } else {
        const nx = dxP / Math.max(0.01, distP);
        const nz = dzP / Math.max(0.01, distP);
        m.yaw = Math.atan2(-nx, -nz);

        if (distP > 11 && Math.random() < dt * 0.7) {
          this.teleportMobNear(m, playerPos.x - nx * 4.0, playerPos.z - nz * 4.0);
        } else {
          const res = moveWithCollisions(
            this.chunks,
            m.x,
            m.y,
            m.z,
            nx * 4.1 * dt,
            -9.0 * dt,
            nz * 4.1 * dt,
            true,
            0.3,
            2.25,
            `mob_${m.id}`,
          );
          m.x = res.x;
          m.y = res.y;
          m.z = res.z;
        }

        if (distP < 1.85 && m.attackCooldown <= 0) {
          m.attackCooldown = 1.4;
          const dmg = Math.max(1, Math.round(4 * diffMult));
          this.callbacks.onMobSound?.('hit');
          this.callbacks.onPlayerHit?.(nx * 5.5, nz * 5.5, dmg, 'Slain by Void Walker');
        }
      }
    } else {
      m.timer -= dt;
      if (m.timer <= 0) {
        m.wanderYaw += (Math.random() - 0.5) * 2.0;
        m.timer = 3.0 + Math.random() * 4.0;
      }
      const wx = -Math.sin(m.wanderYaw);
      const wz = -Math.cos(m.wanderYaw);
      if (!isInsideStream(m.x + wx * 1.5, m.z + wz * 1.5, 1.5)) {
        m.yaw = m.wanderYaw;
        const res = moveWithCollisions(
          this.chunks,
          m.x,
          m.y,
          m.z,
          wx * 1.15 * dt,
          -9.0 * dt,
          wz * 1.15 * dt,
          true,
          0.3,
          2.25,
          `mob_${m.id}`,
        );
        m.x = res.x;
        m.y = res.y;
        m.z = res.z;
      } else {
        m.wanderYaw += Math.PI * 0.75;
      }
    }

    m.root.position.set(m.x, m.y, m.z);
    m.root.rotation.y = m.yaw;
  }
}
