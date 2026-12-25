import * as THREE from 'three';
import { PLAYER_HEIGHT, PLAYER_RADIUS, WATER_LEVEL } from '../config';
import {
  findSafeStandPosition,
  findStandYAt,
  obbAabbMtv,
  obbAxes,
  obbObbMtv,
  raycastWorld,
  registerObbCollider,
  type Mtv,
  type ObbCollider,
} from '../player/Collision';
import type { AABB } from '../types';
import type { ChunkManager } from '../world/ChunkManager';
import { BlockId } from '../world/blocks';
import { METRO_CELL, METRO_GROUND_Y, isInOldTownCore } from '../world/metroGen';

interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  color: number;
}

function mergeCarBoxes(specs: BoxSpec[]): THREE.BufferGeometry {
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

interface CarEntity {
  id: string;
  name: string;
  colorHex: string;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  speed: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneOffset: 1 | -1;
  aiSpeed: number;
  aiWait: number;
  aiBlocked: number;
  lastCell: string;
  parked: boolean;
  obb: ObbCollider;
}

export interface CarMoveResult {
  contacted: boolean;
  headOn: boolean;
  nx: number;
  nz: number;
}

const CAR_HALF_W = 0.95;
const CAR_HALF_L = 1.95;
const CAR_HALF_H = 0.7; // body is 1.4 blocks tall
const CAR_BODY_H = CAR_HALF_H * 2;
const CAR_STEP_UP = 1.05;
const CAR_STEP_DOWN = 1.05;
const CAR_GRAVITY = 22;
const CAR_FLOAT_Y = WATER_LEVEL + 0.25;

// Ground-support sample points in car-local space (+X right, +Z rear, -Z forward).
// Wheels first, then bumper corners so the body reacts before its nose clips a curb.
const CAR_SAMPLE_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-0.82, -1.3],
  [0.82, -1.3],
  [-0.82, 1.3],
  [0.82, 1.3],
  [-0.74, -1.9],
  [0.74, -1.9],
  [-0.74, 1.9],
  [0.74, 1.9],
];

const CAR_PALETTE: Array<{ name: string; paint: number; trim: number; hex: string }> = [
  { name: 'Vice Coupe', paint: 0xff4da6, trim: 0x22d3ee, hex: '#ff4da6' },
  { name: 'Ocean GT', paint: 0x22d3ee, trim: 0xff4da6, hex: '#22d3ee' },
  { name: 'Sunset Turbo', paint: 0xfacc15, trim: 0x1e293b, hex: '#facc15' },
  { name: 'Pearl Cruiser', paint: 0xf8fafc, trim: 0x38bdf8, hex: '#f8fafc' },
  { name: 'Miami Spider', paint: 0xef4444, trim: 0xfef08a, hex: '#ef4444' },
];

const AI_YAW_FOR = (axis: 'x' | 'z', dir: 1 | -1): number =>
  axis === 'z'
    ? dir === -1 ? 0 : Math.PI
    : dir === -1 ? Math.PI / 2 : -Math.PI / 2;

export class VehicleManager {
  public readonly group = new THREE.Group();
  private readonly cars: CarEntity[] = [];
  private readonly chunks: ChunkManager;
  private drivenCar: CarEntity | null = null;
  private lastCamDist = 7.4;
  private readonly tmpCamTarget = new THREE.Vector3();
  private entityColliderProvider: (() => AABB[]) | null = null;

  constructor(chunks: ChunkManager) {
    this.chunks = chunks;
    const sharedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.25,
    });

    const carGeoCache = CAR_PALETTE.map((p) =>
      mergeCarBoxes([
        // Lower chassis body (facing -Z)
        { w: 1.9, h: 0.52, d: 3.9, x: 0, y: 0.58, z: 0, color: p.paint },
        // Sleek cabin & tinted windshield
        { w: 1.62, h: 0.48, d: 1.95, x: 0, y: 1.06, z: 0.15, color: 0x1e293b },
        { w: 1.5, h: 0.1, d: 1.4, x: 0, y: 1.32, z: 0.15, color: p.paint },
        // Spoiler & neon underglow strip
        { w: 1.82, h: 0.1, d: 0.32, x: 0, y: 0.94, z: 1.75, color: p.paint },
        { w: 1.76, h: 0.08, d: 3.4, x: 0, y: 0.3, z: 0, color: p.trim },
        // 4 dark wheels
        { w: 0.32, h: 0.52, d: 0.62, x: -0.92, y: 0.28, z: -1.25, color: 0x111318 },
        { w: 0.32, h: 0.52, d: 0.62, x: 0.92, y: 0.28, z: -1.25, color: 0x111318 },
        { w: 0.32, h: 0.52, d: 0.62, x: -0.92, y: 0.28, z: 1.25, color: 0x111318 },
        { w: 0.32, h: 0.52, d: 0.62, x: 0.92, y: 0.28, z: 1.25, color: 0x111318 },
        // Warm headlights (-Z) & red taillights (+Z)
        { w: 0.42, h: 0.18, d: 0.08, x: -0.62, y: 0.62, z: -1.96, color: 0xfff5c2 },
        { w: 0.42, h: 0.18, d: 0.08, x: 0.62, y: 0.62, z: -1.96, color: 0xfff5c2 },
        { w: 0.48, h: 0.16, d: 0.08, x: -0.6, y: 0.64, z: 1.96, color: 0xff2a3a },
        { w: 0.48, h: 0.16, d: 0.08, x: 0.6, y: 0.64, z: 1.96, color: 0xff2a3a },
      ]),
    );

    // Parked cars sit on the flat plaza strips beside the avenues (never in a traffic lane)
    // so players exiting the Old Town south gate or fast-traveling can reliably hop in.
    const spawns: Array<{ x: number; z: number; axis: 'x' | 'z'; dir: 1 | -1; parked?: boolean }> = [
      { x: 1.5, z: 44, axis: 'z', dir: 1 },
      { x: -1.5, z: 76, axis: 'z', dir: -1 },
      { x: 16, z: 65.5, axis: 'x', dir: 1 },
      { x: -16, z: 62.5, axis: 'x', dir: -1 },
      { x: 33.5, z: 84, axis: 'z', dir: 1 },
      { x: -30.5, z: 54, axis: 'z', dir: -1 },
      { x: 12, z: 97.5, axis: 'x', dir: 1 },
      { x: -48, z: 94.5, axis: 'x', dir: -1 },
      { x: 65.5, z: 72, axis: 'z', dir: 1 },
      { x: -62.5, z: 80, axis: 'z', dir: -1 },
      // Curbside plaza parking: just outside the Main South Gatehouse
      { x: 5.0, z: 40.0, axis: 'z', dir: 1, parked: true },
      { x: -5.0, z: 40.0, axis: 'z', dir: -1, parked: true },
      // Downtown Vice avenue, a short walk south of the fast-travel stop
      { x: 5.0, z: 55.5, axis: 'z', dir: 1, parked: true },
      // Vice Neon Strip fast-travel corner
      { x: -69.0, z: 70.0, axis: 'z', dir: -1, parked: true },
      // Vice Beach: one on the flat sand beside the pier entrance, one on the pier platform
      { x: 718.5, z: 141.5, axis: 'z', dir: -1, parked: true },
      { x: 766.5, z: 112.5, axis: 'x', dir: 1, parked: true },
      // Vice Port wharf concrete apron (clear of container rows, crane legs & truck lane)
      { x: 324.5, z: 1018.5, axis: 'x', dir: -1, parked: true },
      // Vice Coast Highway shoulder beside the fast-travel pull-off
      { x: 250.5, z: 446.5, axis: 'z', dir: 1, parked: true },
      // Leonida Turnpike south shoulder just east of the fast-travel pull-off
      { x: 12.5, z: 901.5, axis: 'x', dir: 1, parked: true },
      // Vice International Airport terminal plaza south of the boulevard
      { x: -352.5, z: 645.0, axis: 'x', dir: 1, parked: true },
    ];

    const baseY = METRO_GROUND_Y + 1;
    spawns.forEach((sp, i) => {
      const pal = CAR_PALETTE[i % CAR_PALETTE.length];
      const grp = new THREE.Group();
      const mesh = new THREE.Mesh(carGeoCache[i % carGeoCache.length], sharedMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);

      const yaw = AI_YAW_FOR(sp.axis, sp.dir);
      const laneBase = Math.round((sp.axis === 'z' ? sp.x : sp.z) / METRO_CELL) * METRO_CELL;
      const laneCoord = sp.axis === 'z' ? sp.x : sp.z;
      const laneOffset: 1 | -1 = laneCoord >= laneBase ? 1 : -1;
      grp.position.set(sp.x, baseY, sp.z);
      grp.rotation.y = yaw;
      this.group.add(grp);

      const id = `car_${i}`;
      const obb: ObbCollider = {
        id,
        active: true,
        x: sp.x,
        y: baseY,
        z: sp.z,
        halfW: CAR_HALF_W,
        halfH: CAR_HALF_H,
        halfL: CAR_HALF_L,
        yaw,
      };
      registerObbCollider(obb);

      this.cars.push({
        id,
        name: pal.name,
        colorHex: pal.hex,
        group: grp,
        x: sp.x,
        y: baseY,
        z: sp.z,
        vy: 0,
        yaw,
        speed: 0,
        axis: sp.axis,
        dir: sp.dir,
        laneOffset,
        aiSpeed: sp.parked ? 0 : 7.5 + (i % 4) * 1.4,
        aiWait: 0,
        aiBlocked: 0,
        lastCell: '',
        parked: Boolean(sp.parked),
        obb,
      });
    });
  }

  /** Supplies solid entity hulls (player, NPCs, agents, animals, mobs) as car obstacles. */
  public setEntityColliderProvider(provider: (() => AABB[]) | null): void {
    this.entityColliderProvider = provider;
  }

  public getCount(): number {
    return this.cars.length;
  }

  public getPositions(): Array<{ x: number; z: number; yaw: number; color: string }> {
    return this.cars.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, color: c.colorHex }));
  }

  public isPlayerDriving(): boolean {
    return this.drivenCar !== null;
  }

  public getCarObb(id: string): ObbCollider | null {
    const c = this.cars.find((car) => car.id === id);
    return c ? c.obb : null;
  }

  public getDrivenInfo(): { name: string; speedKmh: number; x: number; y: number; z: number; yaw: number } | null {
    if (!this.drivenCar) return null;
    return {
      name: this.drivenCar.name,
      speedKmh: Math.round(Math.abs(this.drivenCar.speed) * 3.6),
      x: this.drivenCar.x,
      y: this.drivenCar.y,
      z: this.drivenCar.z,
      yaw: this.drivenCar.yaw,
    };
  }

  /**
   * Nearest car whose OBB body is within arm's reach of the player's eye, on roughly the same
   * floor, in clear line of sight, and not the car currently being driven.
   * Returns the closest point on the car body so prompts can be scored with facing like NPCs.
   */
  public findInteractableCar(
    eyeX: number,
    eyeY: number,
    eyeZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    playerY: number,
    maxReach = 2.4,
  ): { id: string; name: string; x: number; y: number; z: number } | null {
    let best: { id: string; name: string; x: number; y: number; z: number } | null = null;
    let bestScore = Infinity;
    const areaPad = CAR_HALF_L + 1.25;
    for (const c of this.cars) {
      if (c === this.drivenCar || !c.obb.active) continue;
      if (!this.chunks.isAreaLoaded(c.x, c.z, areaPad)) continue;
      // Same floor only: no prompts from an adjacent building or the floor above/below.
      if (Math.abs(playerY - c.y) > 0.9) continue;
      const { rx, rz, fx, fz } = obbAxes(c.yaw);
      const relX = eyeX - c.x;
      const relZ = eyeZ - c.z;
      const lx = relX * rx + relZ * rz;
      const lz = relX * fx + relZ * fz;
      const clx = THREE.MathUtils.clamp(lx, -CAR_HALF_W, CAR_HALF_W);
      const clz = THREE.MathUtils.clamp(lz, -CAR_HALF_L, CAR_HALF_L);
      const wx = c.x + rx * clx + fx * clz;
      const wz = c.z + rz * clx + fz * clz;
      // Horizontal distance from the player to the car's footprint (not its centre).
      const bodyDist = Math.hypot(eyeX - wx, eyeZ - wz);
      if (bodyDist > maxReach) continue;
      // Don't offer entry when the eye sits inside the footprint (e.g. glitch/inside car).
      if (Math.abs(lx) < CAR_HALF_W - 0.05 && Math.abs(lz) < CAR_HALF_L - 0.05) continue;

      const localY = THREE.MathUtils.clamp(eyeY - c.y, 0.35, CAR_BODY_H - 0.12);
      const ty = c.y + localY;
      const dx = wx - eyeX;
      const dy = ty - eyeY;
      const dz = wz - eyeZ;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.05) continue;

      const hit = raycastWorld(
        this.chunks,
        { x: eyeX, y: eyeY, z: eyeZ },
        { x: dx / dist, y: dy / dist, z: dz / dist },
        dist - 0.1,
        {
          includeProps: true,
          includeObbs: true,
          includeEntities: true,
          ignoreObbId: c.obb.id,
          ignoreEntityId: 'player',
        },
      );
      if (hit) continue;

      const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = { id: c.id, name: c.name, x: wx, y: ty, z: wz };
      }
    }
    return best;
  }

  public findNearestCar(px: number, py: number, pz: number, maxDist = 4.6): { id: string; name: string } | null {
    let best: CarEntity | null = null;
    let bestD = maxDist;
    for (const c of this.cars) {
      const d = Math.hypot(c.x - px, c.y - py, c.z - pz);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best ? { id: best.id, name: best.name } : null;
  }

  public enterVehicle(id: string): boolean {
    const found = this.cars.find((c) => c.id === id);
    if (!found) return false;
    this.drivenCar = found;
    this.lastCamDist = 7.4;
    found.speed = 0;
    found.vy = 0;
    return true;
  }

  private syncCollider(c: CarEntity): void {
    c.obb.x = c.x;
    c.obb.y = c.y;
    c.obb.z = c.z;
    c.obb.yaw = c.yaw;
    c.obb.active = true;
  }

  public exitVehicle(): { x: number; y: number; z: number } | null {
    if (!this.drivenCar) return null;
    const c = this.drivenCar;
    c.speed = 0;
    const cosY = Math.cos(c.yaw);
    const sinY = Math.sin(c.yaw);
    const refY = c.y;

    // Local (lx = right, lz = rear); the car's own OBB stays active so spots inside it are rejected.
    const candidates: Array<[number, number]> = [
      [2.05, 0.15],
      [-2.05, 0.15],
      [2.35, -0.7],
      [-2.35, -0.7],
      [2.35, 0.9],
      [-2.35, 0.9],
      [0, 2.75],
      [0, -2.75],
      [2.75, 0.15],
      [-2.75, 0.15],
      [1.4, 2.9],
      [-1.4, 2.9],
      [0, 3.3],
      [0, -3.3],
    ];
    for (const [lx, lz] of candidates) {
      const wx = c.x + lx * cosY + lz * sinY;
      const wz = c.z - lx * sinY + lz * cosY;
      const y = findStandYAt(this.chunks, wx, wz, refY, PLAYER_RADIUS, PLAYER_HEIGHT, 2.6, 1.1);
      if (y !== null) {
        this.drivenCar = null;
        return { x: wx, y, z: wz };
      }
    }

    // Wider fallback: ring search around the car, preferring the driver's (right) side.
    const spot = findSafeStandPosition(this.chunks, c.x, c.z, refY, {
      searchRadius: 3.4,
      minDrop: 2.6,
      maxRise: 1.1,
      preferDir: { x: cosY, z: -sinY },
    });
    if (spot) {
      this.drivenCar = null;
      return spot;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Ground support & collision
  // ---------------------------------------------------------------------------

  /** Highest voxel top under a sample point that the car can rest on or climb onto. */
  private probeCarColumn(x: number, z: number, refY: number): { top: number | null; blocked: boolean } {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const maxBy = Math.floor(refY + (CAR_STEP_UP - 1) + 1e-6);
    const minBy = Math.floor(refY - CAR_STEP_DOWN - 1e-6);
    for (let by = maxBy; by >= minBy; by--) {
      if (this.chunks.isSolid(bx, by, bz)) {
        return { top: by + 1, blocked: false };
      }
    }
    // Solid at body height above the climb limit means a cliff/wall column under this sample.
    if (this.chunks.isSolid(bx, maxBy + 1, bz)) return { top: null, blocked: true };
    return { top: null, blocked: false };
  }

  /** Sample ground under the car's wheels + bumpers. */
  private sampleCarGround(
    x: number,
    z: number,
    yaw: number,
    refY: number,
  ): { status: 'ok' | 'blocked' | 'unsupported'; y: number } {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    let maxTop = -Infinity;
    let blocked = false;
    let unsupported = 0;
    for (const [lx, lz] of CAR_SAMPLE_POINTS) {
      const wx = x + lx * cosY + lz * sinY;
      const wz = z - lx * sinY + lz * cosY;
      const res = this.probeCarColumn(wx, wz, refY);
      if (res.blocked) blocked = true;
      if (res.top !== null) {
        if (res.top > maxTop) maxTop = res.top;
      } else if (!res.blocked) {
        unsupported++;
      }
    }
    if (blocked) return { status: 'blocked', y: refY };
    if (unsupported > 0 || maxTop === -Infinity) return { status: 'unsupported', y: refY };
    return { status: 'ok', y: maxTop };
  }

  /** Settle car height on its wheels; falls and floats if left without support. */
  private settleCarY(c: CarEntity, dt: number): void {
    const g = this.sampleCarGround(c.x, c.z, c.yaw, c.y);
    if (g.status === 'ok') {
      c.y = g.y;
      c.vy = 0;
      return;
    }
    c.vy = Math.max(c.vy - CAR_GRAVITY * dt, -30);
    let ny = c.y + c.vy * dt;
    if (ny <= CAR_FLOAT_Y) {
      ny = CAR_FLOAT_Y;
      c.vy = 0;
    }
    c.y = ny;
    const g2 = this.sampleCarGround(c.x, c.z, c.yaw, c.y);
    if (g2.status === 'ok') {
      c.y = g2.y;
      c.vy = 0;
    }
  }

  /** Shallowest penetration of the car's OBB against voxels, props, other cars and entity hulls. */
  private carPenetration(
    selfId: string,
    x: number,
    z: number,
    yaw: number,
    y: number,
    entityBoxes: AABB[],
  ): Mtv | null {
    let best: Mtv | null = null;
    const consider = (m: Mtv | null) => {
      if (m && (!best || m.depth < best.depth)) best = m;
    };
    const bodyMinY = y + 0.02;
    const bodyMaxY = y + CAR_BODY_H - 0.02;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const extX = CAR_HALF_W * Math.abs(cosY) + CAR_HALF_L * Math.abs(sinY);
    const extZ = CAR_HALF_W * Math.abs(sinY) + CAR_HALF_L * Math.abs(cosY);

    // 1) Voxels that rise above the climbable step limit.
    const minBX = Math.floor(x - extX - 0.001);
    const maxBX = Math.floor(x + extX + 0.001);
    const minBZ = Math.floor(z - extZ - 0.001);
    const maxBZ = Math.floor(z + extZ + 0.001);
    const byMin = Math.floor(y);
    const byMax = Math.floor(y + CAR_BODY_H - 0.02);
    for (let by = byMin; by <= byMax; by++) {
      if (by + 1 <= y + CAR_STEP_UP + 1e-4) continue;
      if (by + 1 <= bodyMinY || by >= bodyMaxY) continue;
      for (let bz = minBZ; bz <= maxBZ; bz++) {
        for (let bx = minBX; bx <= maxBX; bx++) {
          if (!this.chunks.isSolid(bx, by, bz)) continue;
          consider(obbAabbMtv(x, z, CAR_HALF_W, CAR_HALF_L, yaw, bx, bx + 1, bz, bz + 1));
        }
      }
    }

    // 2) Prop boxes (fences, carts, crates, lanterns, trees, benches, planters, ...).
    const area: AABB = {
      minX: x - extX - 0.05,
      maxX: x + extX + 0.05,
      minY: bodyMinY,
      maxY: bodyMaxY,
      minZ: z - extZ - 0.05,
      maxZ: z + extZ + 0.05,
    };
    for (const p of this.chunks.getPropBoxesNear(area)) {
      if (p.maxY <= bodyMinY || p.minY >= bodyMaxY) continue;
      consider(obbAabbMtv(x, z, CAR_HALF_W, CAR_HALF_L, yaw, p.minX, p.maxX, p.minZ, p.maxZ));
    }

    // 3) Other vehicles (exact OBB vs OBB).
    for (const other of this.cars) {
      if (other.obb.id === selfId || !other.obb.active) continue;
      const oTop = other.y + CAR_BODY_H;
      if (oTop <= bodyMinY || other.y >= bodyMaxY) continue;
      consider(
        obbObbMtv(
          x,
          z,
          yaw,
          CAR_HALF_W,
          CAR_HALF_L,
          other.x,
          other.z,
          other.yaw,
          CAR_HALF_W,
          CAR_HALF_L,
        ),
      );
    }

    // 4) Entity hulls (player, NPCs, agents, animals, mobs).
    for (const h of entityBoxes) {
      if (h.maxY <= bodyMinY || h.minY >= bodyMaxY) continue;
      consider(obbAabbMtv(x, z, CAR_HALF_W, CAR_HALF_L, yaw, h.minX, h.maxX, h.minZ, h.maxZ));
    }

    return best;
  }

  /**
   * Move a car by a world-space delta using sub-steps, ground validation, OBB depenetration
   * (wall sliding) and optional scalar-speed tangent projection for the player-driven car.
   */
  private moveCarWithDelta(
    c: CarEntity,
    dx: number,
    dz: number,
    dt: number,
    entityBoxes: AABB[],
    dampSpeed: boolean,
    lateralOnly = false,
  ): CarMoveResult {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.min(8, Math.ceil(dist / 0.24)));
    const sdx = dx / steps;
    const sdz = dz / steps;
    let contacted = false;
    let headOn = false;
    let contactNx = 0;
    let contactNz = 0;
    let didAny = false;

    for (let s = 0; s < steps; s++) {
      const curG = this.sampleCarGround(c.x, c.z, c.yaw, c.y);
      const curOk = curG.status === 'ok';

      let tx = c.x + sdx;
      let tz = c.z + sdz;
      let ty = curOk ? curG.y : c.y;

      if (dist > 0) {
        const tgtG = this.sampleCarGround(tx, tz, c.yaw, c.y);
        if (curOk && tgtG.status !== 'ok') {
          contacted = true;
          headOn = true;
          // Oppose the requested motion direction.
          contactNx = -dx / dist;
          contactNz = -dz / dist;
          break;
        }
        if (tgtG.status === 'ok') ty = tgtG.y;
      }

      let pushed = false;
      let lastMtv: Mtv | null = null;
      for (let iter = 0; iter < 5; iter++) {
        const mtv = this.carPenetration(c.obb.id, tx, tz, c.yaw, ty, entityBoxes);
        if (!mtv) break;
        tx += mtv.nx * (mtv.depth + 0.003);
        tz += mtv.nz * (mtv.depth + 0.003);
        pushed = true;
        lastMtv = mtv;
        const pg = this.sampleCarGround(tx, tz, c.yaw, c.y);
        if (pg.status === 'ok') ty = pg.y;
      }

      if (pushed) {
        const pg = this.sampleCarGround(tx, tz, c.yaw, c.y);
        if (curOk && pg.status !== 'ok') {
          contacted = true;
          headOn = true;
          if (lastMtv) {
            contactNx = lastMtv.nx;
            contactNz = lastMtv.nz;
          }
          break;
        }
        if (pg.status === 'ok') ty = pg.y;
      }

      c.x = tx;
      c.z = tz;
      c.y = ty;
      didAny = true;

      if (pushed && lastMtv) {
        contacted = true;
        const ux = dist > 0 ? dx / dist : 0;
        const uz = dist > 0 ? dz / dist : 0;
        if (ux * lastMtv.nx + uz * lastMtv.nz < -0.35) headOn = true;
        if (!lateralOnly) {
          contactNx += lastMtv.nx;
          contactNz += lastMtv.nz;
        }
      }
      if (contacted) break;
    }

    if (contacted && dampSpeed && dist > 0) {
      const len = Math.hypot(contactNx, contactNz);
      if (len > 1e-4) {
        const nx = contactNx / len;
        const nz = contactNz / len;
        // Remove the into-wall component of the car's forward velocity (slide along the wall).
        const fx = -Math.sin(c.yaw);
        const fz = -Math.cos(c.yaw);
        const vn = fx * c.speed * nx + fz * c.speed * nz;
        if (vn < 0) {
          c.speed -= vn * (fx * nx + fz * nz);
        }
      } else {
        c.speed = 0;
      }
    }
    if (!didAny) {
      // Even a rotation-only step can create overlap; push out without moving.
      for (let iter = 0; iter < 5; iter++) {
        const mtv = this.carPenetration(c.obb.id, c.x, c.z, c.yaw, c.y, entityBoxes);
        if (!mtv) break;
        c.x += mtv.nx * (mtv.depth + 0.003);
        c.z += mtv.nz * (mtv.depth + 0.003);
      }
    }

    this.settleCarY(c, dt);
    return { contacted, headOn, nx: contactNx, nz: contactNz };
  }

  /** True when the top paved voxel at (x,z) is an asphalt road surface. */
  private isRoadColumn(x: number, z: number): boolean {
    const b = this.chunks.getBlock(Math.floor(x), METRO_GROUND_Y, Math.floor(z));
    return b === BlockId.ASPHALT || b === BlockId.ROAD_STRIPE;
  }

  /** Validate that an AI car can turn onto a lane: road ahead, flat ground, no water/old town. */
  private laneAheadGroundOk(
    x: number,
    z: number,
    axis: 'x' | 'z',
    dir: 1 | -1,
    y: number,
  ): boolean {
    const fx = axis === 'x' ? dir : 0;
    const fz = axis === 'z' ? dir : 0;
    const yaw = AI_YAW_FOR(axis, dir);
    for (const ahead of [2.2, 4.8, 8.0]) {
      const tx = x + fx * ahead;
      const tz = z + fz * ahead;
      if (isInOldTownCore(tx, tz)) return false;
      if (!this.chunks.isAreaLoaded(tx, tz, 2.0)) return false;
      if (!this.isRoadColumn(tx, tz)) return false;
      const g = this.sampleCarGround(tx, tz, yaw, y);
      if (g.status !== 'ok' || Math.abs(g.y - y) > 1.05) return false;
    }
    return true;
  }

  /** Validate recycled traffic spawn: drivable paved ground, clear of props/cars, away from Old Town. */
  private recycleCarNearPlayer(c: CarEntity, px: number, pz: number): boolean {
    const baseCellX = Math.round(px / METRO_CELL);
    const baseCellZ = Math.round(pz / METRO_CELL);
    for (let attempt = 0; attempt < 10; attempt++) {
      const offX = Math.floor(Math.random() * 5) - 2;
      const offZ = Math.floor(Math.random() * 5) - 2;
      const cx = (baseCellX + offX) * METRO_CELL;
      const cz = (baseCellZ + offZ) * METRO_CELL;
      const axis: 'x' | 'z' = Math.random() > 0.5 ? 'x' : 'z';
      const dir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
      const tx = axis === 'z' ? cx + (dir === 1 ? 1.5 : -1.5) : cx + 16;
      const tz = axis === 'x' ? cz + (dir === 1 ? 1.5 : -1.5) : cz + 16;
      if (isInOldTownCore(tx, tz)) continue;
      if (Math.hypot(tx - px, tz - pz) < 40) continue;
      // Never teleport a car into pending/unloaded terrain (no collision truth there yet).
      if (!this.chunks.isAreaLoaded(tx, tz, CAR_HALF_L + 1.25)) continue;
      const yaw = AI_YAW_FOR(axis, dir);
      if (!this.isRoadColumn(tx, tz)) continue;
      const g = this.sampleCarGround(tx, tz, yaw, METRO_GROUND_Y + 1);
      if (g.status !== 'ok') continue;
      if (this.carPenetration(c.obb.id, tx, tz, yaw, g.y, [])) continue;

      c.x = tx;
      c.z = tz;
      c.y = g.y;
      c.vy = 0;
      c.axis = axis;
      c.dir = dir;
      c.laneOffset = axis === 'x' ? (tz >= cz ? 1 : -1) : (tx >= cx ? 1 : -1);
      c.lastCell = '';
      c.yaw = yaw;
      c.speed = 0;
      c.aiWait = 0;
      c.aiBlocked = 0;
      this.syncCollider(c);
      return true;
    }
    return false;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    driveInput?: { throttle: number; steer: number; brake: boolean },
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    const entityBoxes = this.entityColliderProvider ? this.entityColliderProvider() : [];
    // Chunk area needed around a car so swept OBB collision + ground samples are authoritative.
    const carAreaPad = CAR_HALF_L + 1.25;

    for (const c of this.cars) {
      if (c === this.drivenCar) {
        if (!this.chunks.isAreaLoaded(c.x, c.z, carAreaPad)) {
          c.speed = 0;
          c.group.position.set(c.x, c.y, c.z);
          c.group.rotation.y = c.yaw;
          this.syncCollider(c);
          continue;
        }
        if (driveInput) {
          // Player GTA-style arcade driving physics
          if (driveInput.brake) {
            c.speed *= Math.exp(-6.5 * clampedDt);
          } else if (driveInput.throttle > 0) {
            c.speed = Math.min(24.0, c.speed + 16.0 * clampedDt);
          } else if (driveInput.throttle < 0) {
            c.speed = Math.max(-10.0, c.speed - 14.0 * clampedDt);
          } else {
            c.speed *= Math.exp(-1.9 * clampedDt);
          }

          if (Math.abs(c.speed) > 0.4) {
            const steerDir = c.speed >= 0 ? 1 : -1;
            c.yaw -=
              driveInput.steer * steerDir * Math.min(1, Math.abs(c.speed) / 6.5) * 2.1 * clampedDt;
          }

          const fx = -Math.sin(c.yaw);
          const fz = -Math.cos(c.yaw);
          const dist = c.speed * clampedDt;
          this.moveCarWithDelta(c, fx * dist, fz * dist, clampedDt, entityBoxes, true);
        } else {
          // No input supplied while driving: apply the rotation-only depenetration + settle.
          this.moveCarWithDelta(c, 0, 0, clampedDt, entityBoxes, false);
        }
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      // Parked cars stay put (even after the player steps out) until driven again.
      if (c.parked) {
        if (this.chunks.isAreaLoaded(c.x, c.z, carAreaPad)) this.settleCarY(c, clampedDt);
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      // Autonomous traffic cruising strictly outside Old Town
      const distP = Math.hypot(c.x - playerPos.x, c.z - playerPos.z);
      if (distP > 135 && !isInOldTownCore(playerPos.x, playerPos.z)) {
        if (!this.recycleCarNearPlayer(c, playerPos.x, playerPos.z)) {
          if (this.chunks.isAreaLoaded(c.x, c.z, carAreaPad)) this.settleCarY(c, clampedDt);
          this.syncCollider(c);
          continue;
        }
      }

      // Never integrate AI traffic against pending/unloaded chunks (they answer as solid,
      // and their terrain-only data is not authoritative). Wait until the car's area is ready.
      if (!this.chunks.isAreaLoaded(c.x, c.z, carAreaPad)) {
        c.speed = 0;
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      if (c.aiWait > 0) {
        c.aiWait = Math.max(0, c.aiWait - clampedDt);
        c.speed = 0;
        this.settleCarY(c, clampedDt);
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      // Turn cleanly at intersections on the 32x32 grid (no lane teleport: drift to the new lane).
      const cellX = Math.round(c.x / METRO_CELL);
      const cellZ = Math.round(c.z / METRO_CELL);
      const key = `${cellX},${cellZ}`;
      if (
        key !== c.lastCell &&
        Math.abs(c.x - cellX * METRO_CELL) < 2.4 &&
        Math.abs(c.z - cellZ * METRO_CELL) < 2.4
      ) {
        c.lastCell = key;
        if (Math.random() < 0.35) {
          const newAxis: 'x' | 'z' = c.axis === 'x' ? 'z' : 'x';
          const newDir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
          // Never turn off a bay bridge / into water, a wall, or back into Old Town.
          if (this.laneAheadGroundOk(c.x, c.z, newAxis, newDir, c.y)) {
            c.axis = newAxis;
            c.dir = newDir;
            c.yaw = AI_YAW_FOR(c.axis, c.dir);
            if (c.axis === 'x') {
              c.laneOffset = c.z - cellZ * METRO_CELL >= 0 ? 1 : -1;
            } else {
              c.laneOffset = c.x - cellX * METRO_CELL >= 0 ? 1 : -1;
            }
          }
        }
      }

      const fx = c.axis === 'x' ? c.dir : 0;
      const fz = c.axis === 'z' ? c.dir : 0;
      const step = c.aiSpeed * clampedDt;
      const nextX = c.x + fx * step;
      const nextZ = c.z + fz * step;

      if (isInOldTownCore(nextX, nextZ)) {
        c.dir = c.dir === 1 ? -1 : 1;
        c.yaw += Math.PI;
        c.aiWait = 0.35;
        c.aiBlocked = 0;
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      // Look-ahead: yield/brake for obstacles (cars, player, NPCs, props, walls, cliffs) ahead.
      const lookDist = CAR_HALF_L + 1.5;
      const ahead = this.carPenetration(
        c.obb.id,
        c.x + fx * lookDist,
        c.z + fz * lookDist,
        c.yaw,
        c.y,
        entityBoxes,
      );
      let obstacleAhead = false;
      if (ahead && ahead.nx * fx + ahead.nz * fz < -0.25) {
        obstacleAhead = true;
      } else if (distP < 30) {
        // Also stop for cliffs/water drops ahead of the bumper.
        const gAhead = this.sampleCarGround(c.x + fx * lookDist, c.z + fz * lookDist, c.yaw, c.y);
        if (gAhead.status !== 'ok') obstacleAhead = true;
      }

      if (obstacleAhead) {
        c.aiBlocked += 1;
        if (c.aiBlocked >= 2) {
          // Dead end or oncoming jam: turn around and back out along the lane.
          c.dir = c.dir === 1 ? -1 : 1;
          c.yaw += Math.PI;
          c.aiBlocked = 0;
          c.aiWait = 0.45;
        } else {
          c.aiWait = 0.6 + Math.random() * 0.6;
        }
        c.speed = 0;
        this.settleCarY(c, clampedDt);
        c.group.position.set(c.x, c.y, c.z);
        c.group.rotation.y = c.yaw;
        this.syncCollider(c);
        continue;
      }

      const res = this.moveCarWithDelta(c, fx * step, fz * step, clampedDt, entityBoxes, false);
      if (res.contacted) {
        c.aiBlocked += 1;
        if (c.aiBlocked >= 2) {
          c.dir = c.dir === 1 ? -1 : 1;
          c.yaw += Math.PI;
          c.aiBlocked = 0;
          c.aiWait = 0.45;
        } else {
          c.aiWait = 0.8 + Math.random() * 0.4;
        }
      } else {
        c.aiBlocked = 0;
      }

      // Gently drift onto the lane centre after a turn (no instant lane snap).
      const laneBase =
        Math.round((c.axis === 'x' ? c.z : c.x) / METRO_CELL) * METRO_CELL;
      const laneTarget = laneBase + c.laneOffset * 1.5;
      const latErr = c.axis === 'x' ? laneTarget - c.z : laneTarget - c.x;
      if (Math.abs(latErr) > 0.03) {
        const latStep =
          THREE.MathUtils.clamp(latErr, -1, 1) * Math.min(1, clampedDt * 1.8) * 1.4;
        if (c.axis === 'x') {
          this.moveCarWithDelta(c, 0, latStep, clampedDt, entityBoxes, false, true);
        } else {
          this.moveCarWithDelta(c, latStep, 0, clampedDt, entityBoxes, false, true);
        }
      }

      c.group.position.set(c.x, c.y, c.z);
      c.group.rotation.y = c.yaw;
      this.syncCollider(c);
    }
  }

  public applyChaseCamera(camera: THREE.PerspectiveCamera, lookYawOffset = 0): void {
    if (!this.drivenCar) return;
    const c = this.drivenCar;
    const camYaw = c.yaw + lookYawOffset;
    const dist = 7.4;
    const anchorX = c.x;
    const anchorY = c.y + 1.4;
    const anchorZ = c.z;
    const desiredX = c.x + Math.sin(camYaw) * dist;
    const desiredY = c.y + 3.2;
    const desiredZ = c.z + Math.cos(camYaw) * dist;
    const dx = desiredX - anchorX;
    const dy = desiredY - anchorY;
    const dz = desiredZ - anchorZ;
    const len = Math.max(0.001, Math.hypot(dx, dy, dz));

    // Sweep from the car (roof height) to the desired camera point against voxels, props,
    // other vehicles and characters; retract to the first hit minus a 0.3 safety margin.
    const hit = raycastWorld(
      this.chunks,
      { x: anchorX, y: anchorY, z: anchorZ },
      { x: dx / len, y: dy / len, z: dz / len },
      len,
      {
        includeProps: true,
        includeObbs: true,
        includeEntities: true,
        ignoreObbId: c.obb.id,
        ignoreEntityId: 'player',
      },
    );
    let safeDist = len;
    if (hit) safeDist = Math.max(1.35, hit.dist - 0.3);
    else if (!this.chunks.isAreaLoaded(c.x, c.z, CAR_HALF_L + 1.25)) safeDist = 2.2;
    const t = safeDist / len;
    this.tmpCamTarget.set(anchorX + dx * t, anchorY + dy * t, anchorZ + dz * t);

    // Retract quickly when an obstacle appears between the camera and the car, relax slowly.
    const changed = Math.abs(this.lastCamDist - safeDist) > 0.05;
    const retract = safeDist < this.lastCamDist - 0.05;
    this.lastCamDist = safeDist;
    const blend = retract ? 0.5 : changed ? 0.22 : 0.18;
    camera.position.lerp(this.tmpCamTarget, blend);
    camera.lookAt(c.x, c.y + 1.15, c.z);
  }
}
