import * as THREE from 'three';
import { createStack, type ItemStack } from '../gameplay/Inventory';
import { ITEM_DEFS, type ItemId } from '../gameplay/Items';
import { raycastWorld } from '../player/Collision';
import type { ChunkManager } from '../world/ChunkManager';

interface DropSlot {
  active: boolean;
  stack: ItemStack | null;
  colorHex: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  pickupDelay: number;
}

interface XpOrbSlot {
  active: boolean;
  amount: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

export interface DropCallbacks {
  onCollectItem: (stack: ItemStack) => boolean;
  onCollectXp: (amount: number) => void;
}

const MAX_DROPS = 96;
const MAX_XP = 48;

function itemColorHex(itemId: ItemId): number {
  switch (itemId) {
    case 'dark_oak_log': return 0x6b4728;
    case 'oak_plank': return 0xa67844;
    case 'stick': return 0x8f6232;
    case 'cobblestone':
    case 'gravel': return 0x8e8e8a;
    case 'stone_brick': return 0x999996;
    case 'mossy_cobble': return 0x6e8554;
    case 'coal': return 0x2a2c30;
    case 'raw_iron':
    case 'iron_ingot': return 0xd2d6dc;
    case 'raw_gold':
    case 'gold_ingot': return 0xebc23e;
    case 'diamond': return 0x45dbe6;
    case 'wheat': return 0xe0bd48;
    case 'wheat_seeds':
    case 'sapling': return 0x6aa842;
    case 'apple': return 0xd6362c;
    case 'bread': return 0xc99142;
    case 'raw_meat': return 0xc95252;
    case 'cooked_meat': return 0x8f4e28;
    case 'leather': return 0x9e5e32;
    case 'wool': return 0xf2eee4;
    case 'torch_block':
    case 'lantern_block': return 0xffc852;
    default: {
      const cat = ITEM_DEFS[itemId].category;
      if (cat === 'tool') return 0xb8c0c8;
      if (cat === 'armor') return 0x76b8d4;
      return 0xb8a27a;
    }
  }
}

export class DropManager {
  public readonly group = new THREE.Group();
  private readonly drops: DropSlot[] = [];
  private readonly orbs: XpOrbSlot[] = [];
  private readonly dropInst: THREE.InstancedMesh;
  private readonly orbInst: THREE.InstancedMesh;
  private readonly chunks: ChunkManager;
  private readonly callbacks: DropCallbacks;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color(0xffffff);

  constructor(chunks: ChunkManager, callbacks: DropCallbacks) {
    this.chunks = chunks;
    this.callbacks = callbacks;

    const dropGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    this.dropInst = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
    this.dropInst.castShadow = false;
    this.dropInst.frustumCulled = false;
    this.dropInst.count = 0;
    this.dropInst.setColorAt(0, this.tmpColor);
    this.group.add(this.dropInst);

    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops.push({
        active: false,
        stack: null,
        colorHex: 0xffffff,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        pickupDelay: 0,
      });
    }

    const orbGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x92ff66,
      emissive: new THREE.Color(0x3ad43a),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    this.orbInst = new THREE.InstancedMesh(orbGeo, orbMat, MAX_XP);
    this.orbInst.frustumCulled = false;
    this.orbInst.count = 0;
    this.group.add(this.orbInst);

    for (let i = 0; i < MAX_XP; i++) {
      this.orbs.push({
        active: false,
        amount: 0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
      });
    }
  }

  private pickOldest<T extends { active: boolean; age: number }>(pool: T[]): T {
    const free = pool.find((s) => !s.active);
    if (free) return free;
    let oldest = pool[0];
    for (let i = 1; i < pool.length; i++) {
      if (pool[i].age > oldest.age) oldest = pool[i];
    }
    return oldest;
  }

  public spawnItemDrop(
    itemId: ItemId,
    count: number,
    x: number,
    y: number,
    z: number,
    meta?: Partial<ItemStack>,
    vx = 0,
    vz = 0,
    pickupDelay = 0.25,
  ): void {
    const slot = this.pickOldest(this.drops);
    slot.active = true;
    slot.stack = createStack(itemId, count, meta);
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx !== 0 ? vx : (Math.random() - 0.5) * 2.2;
    slot.vy = 2.6 + Math.random() * 1.4;
    slot.vz = vz !== 0 ? vz : (Math.random() - 0.5) * 2.2;
    slot.age = 0;
    slot.pickupDelay = pickupDelay;
    slot.colorHex = itemColorHex(itemId);
  }

  public spawnXpOrbs(amount: number, x: number, y: number, z: number): void {
    if (amount <= 0) return;
    const count = Math.min(4, Math.max(1, Math.ceil(amount / 3)));
    const each = Math.max(1, Math.round(amount / count));
    for (let i = 0; i < count; i++) {
      const slot = this.pickOldest(this.orbs);
      slot.active = true;
      slot.amount = each;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = (Math.random() - 0.5) * 2.6;
      slot.vy = 2.8 + Math.random() * 1.5;
      slot.vz = (Math.random() - 0.5) * 2.6;
      slot.age = 0;
    }
  }

  /** True when no voxel, prop box or vehicle OBB blocks the straight line to the player's chest. */
  private hasClearPickupLine(
    ox: number,
    oy: number,
    oz: number,
    playerPos: THREE.Vector3,
    dist: number,
  ): boolean {
    if (dist < 0.45) return true;
    const tx = playerPos.x;
    const ty = playerPos.y + 0.9;
    const tz = playerPos.z;
    const hit = raycastWorld(
      this.chunks,
      { x: ox, y: oy, z: oz },
      { x: tx - ox, y: ty - oy, z: tz - oz },
      dist - 0.3,
      { includeProps: true, includeObbs: true },
    );
    return !hit;
  }

  public update(dt: number, playerPos: THREE.Vector3, canCollect: boolean): void {
    const clampedDt = Math.min(dt, 0.05);

    let activeDrops = 0;
    for (const d of this.drops) {
      if (!d.active || !d.stack) continue;
      d.age += clampedDt;
      if (d.pickupDelay > 0) d.pickupDelay -= clampedDt;
      if (d.age > 180) {
        d.active = false;
        d.stack = null;
        continue;
      }

      // Magnet pull toward player
      const dx = playerPos.x - d.x;
      const dy = playerPos.y + 0.9 - d.y;
      const dz = playerPos.z - d.z;
      const dist = Math.hypot(dx, dy, dz);
      if (
        canCollect &&
        d.pickupDelay <= 0 &&
        dist < 2.8 &&
        this.hasClearPickupLine(d.x, d.y, d.z, playerPos, dist)
      ) {
        const pull = 9.5 * clampedDt;
        d.x += (dx / Math.max(0.05, dist)) * pull;
        d.y += (dy / Math.max(0.05, dist)) * pull;
        d.z += (dz / Math.max(0.05, dist)) * pull;
        if (dist < 0.95) {
          if (this.callbacks.onCollectItem(d.stack)) {
            d.active = false;
            d.stack = null;
            continue;
          }
        }
      } else {
        // Gravity + voxel floor bounce
        d.vy -= 14.0 * clampedDt;
        d.vx *= Math.exp(-3.0 * clampedDt);
        d.vz *= Math.exp(-3.0 * clampedDt);
        d.x += d.vx * clampedDt;
        d.z += d.vz * clampedDt;
        const nextY = d.y + d.vy * clampedDt;
        if (this.chunks.isSolid(Math.floor(d.x), Math.floor(nextY - 0.14), Math.floor(d.z))) {
          d.vy = Math.abs(d.vy) > 1.2 ? -d.vy * 0.25 : 0;
          d.y = Math.floor(nextY - 0.14) + 1.18;
        } else {
          d.y = nextY;
        }
      }

      this.tmpPos.set(d.x, d.y + Math.sin(d.age * 3.5) * 0.08, d.z);
      this.tmpEuler.set(0, d.age * 2.1, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.dropInst.setMatrixAt(activeDrops, this.tmpMat);
      this.tmpColor.setHex(d.colorHex);
      this.dropInst.setColorAt(activeDrops, this.tmpColor);
      activeDrops++;
    }
    this.dropInst.count = activeDrops;
    if (activeDrops > 0) {
      this.dropInst.instanceMatrix.needsUpdate = true;
      if (this.dropInst.instanceColor) this.dropInst.instanceColor.needsUpdate = true;
    }

    let activeOrbs = 0;
    for (const o of this.orbs) {
      if (!o.active) continue;
      o.age += clampedDt;
      if (o.age > 90) {
        o.active = false;
        continue;
      }

      const dx = playerPos.x - o.x;
      const dy = playerPos.y + 0.9 - o.y;
      const dz = playerPos.z - o.z;
      const dist = Math.hypot(dx, dy, dz);
      if (canCollect && dist < 4.5 && this.hasClearPickupLine(o.x, o.y, o.z, playerPos, dist)) {
        const pull = 12.0 * clampedDt;
        o.x += (dx / Math.max(0.05, dist)) * pull;
        o.y += (dy / Math.max(0.05, dist)) * pull;
        o.z += (dz / Math.max(0.05, dist)) * pull;
        if (dist < 0.85) {
          this.callbacks.onCollectXp(o.amount);
          o.active = false;
          continue;
        }
      } else {
        o.vy -= 12.0 * clampedDt;
        o.x += o.vx * clampedDt;
        o.z += o.vz * clampedDt;
        const nextY = o.y + o.vy * clampedDt;
        if (this.chunks.isSolid(Math.floor(o.x), Math.floor(nextY - 0.08), Math.floor(o.z))) {
          o.vy = 0;
          o.y = Math.floor(nextY - 0.08) + 1.25;
        } else {
          o.y = nextY;
        }
      }

      this.tmpPos.set(o.x, o.y + Math.sin(o.age * 5.0) * 0.06, o.z);
      this.tmpEuler.set(0, o.age * 3.0, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.orbInst.setMatrixAt(activeOrbs, this.tmpMat);
      activeOrbs++;
    }
    this.orbInst.count = activeOrbs;
    if (activeOrbs > 0) {
      this.orbInst.instanceMatrix.needsUpdate = true;
    }
  }
}
