import { createStack, type ItemStack } from './Inventory';
import { FUEL_VALUES, SMELTING_RECIPES } from './Items';
import { BlockId } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';

export interface FurnaceState {
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnRemaining: number;
  burnTotal: number;
  smeltProgress: number; // 0..1 (takes ~3.5s per item)
  storedXp: number;
}

export interface CropState {
  x: number;
  y: number;
  z: number;
  kind: 'wheat' | 'sapling';
  age: number;
}

export interface BlockEntitiesSerialized {
  chests: Array<[string, Array<ItemStack | null>]>;
  furnaces: Array<[string, FurnaceState]>;
  crops: CropState[];
}

export const CHEST_SLOTS = 27;

export class BlockEntities {
  private readonly chests = new Map<string, Array<ItemStack | null>>();
  private readonly furnaces = new Map<string, FurnaceState>();
  private readonly crops = new Map<string, CropState>();
  private readonly chunks: ChunkManager;
  private readonly changeListeners: Array<() => void> = [];
  private emitTimer = 0;

  constructor(chunks: ChunkManager) {
    this.chunks = chunks;
  }

  public onChange(cb: () => void): void {
    this.changeListeners.push(cb);
  }

  private emit(): void {
    for (const cb of this.changeListeners) cb();
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
  }

  public getChest(x: number, y: number, z: number): Array<ItemStack | null> {
    const k = this.key(x, y, z);
    let slots = this.chests.get(k);
    if (!slots) {
      slots = new Array(CHEST_SLOTS).fill(null);
      this.chests.set(k, slots);
    }
    return slots;
  }

  public getFurnace(x: number, y: number, z: number): FurnaceState {
    const k = this.key(x, y, z);
    let f = this.furnaces.get(k);
    if (!f) {
      f = {
        input: null,
        fuel: null,
        output: null,
        burnRemaining: 0,
        burnTotal: 0,
        smeltProgress: 0,
        storedXp: 0,
      };
      this.furnaces.set(k, f);
    }
    return f;
  }

  public registerCrop(x: number, y: number, z: number, kind: 'wheat' | 'sapling'): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    this.crops.set(this.key(ix, iy, iz), { x: ix, y: iy, z: iz, kind, age: 0 });
  }

  public onBlockBroken(x: number, y: number, z: number, block: BlockId): ItemStack[] {
    const k = this.key(x, y, z);
    const spilled: ItemStack[] = [];

    if (block === BlockId.CHEST) {
      const slots = this.chests.get(k);
      if (slots) {
        for (const s of slots) if (s) spilled.push(s);
        this.chests.delete(k);
      }
    } else if (block === BlockId.FURNACE) {
      const f = this.furnaces.get(k);
      if (f) {
        if (f.input) spilled.push(f.input);
        if (f.fuel) spilled.push(f.fuel);
        if (f.output) spilled.push(f.output);
        this.furnaces.delete(k);
      }
    } else if (
      block === BlockId.WHEAT_STAGE_0 ||
      block === BlockId.WHEAT_STAGE_1 ||
      block === BlockId.WHEAT_CROP ||
      block === BlockId.SAPLING
    ) {
      this.crops.delete(k);
    }
    return spilled;
  }

  private growSaplingToTree(x: number, y: number, z: number): void {
    const height = 6 + (Math.abs(x * 7 + z * 13) % 3);
    for (let dy = 0; dy < height; dy++) {
      this.chunks.setBlock(x, y + dy, z, BlockId.DARK_OAK_LOG);
    }
    for (let dy = height - 3; dy <= height + 1; dy++) {
      const r = dy >= height ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dz === 0 && dy < height) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && dy > height - 2) continue;
          if (this.chunks.getBlock(x + dx, y + dy, z + dz) === BlockId.AIR) {
            this.chunks.setBlock(x + dx, y + dy, z + dz, BlockId.CONIFER_LEAVES);
          }
        }
      }
    }
  }

  public update(dt: number): void {
    let anyChanged = false;

    // 1. Tick active furnaces
    for (const f of this.furnaces.values()) {
      const recipe = f.input ? SMELTING_RECIPES[f.input.itemId] : undefined;
      const canOutput =
        recipe &&
        (!f.output || (f.output.itemId === recipe.output && f.output.count < 64));

      if (f.burnRemaining > 0) {
        f.burnRemaining = Math.max(0, f.burnRemaining - dt);
        anyChanged = true;
      }

      if (canOutput && f.burnRemaining <= 0 && f.fuel && f.fuel.count > 0) {
        const fuelVal = FUEL_VALUES[f.fuel.itemId] ?? 0;
        if (fuelVal > 0) {
          f.burnRemaining = fuelVal;
          f.burnTotal = fuelVal;
          f.fuel.count -= 1;
          if (f.fuel.count <= 0) f.fuel = null;
          anyChanged = true;
        }
      }

      if (canOutput && f.burnRemaining > 0 && recipe) {
        f.smeltProgress += dt / 3.5;
        anyChanged = true;
        if (f.smeltProgress >= 1) {
          f.smeltProgress = 0;
          if (f.input) {
            f.input.count -= 1;
            if (f.input.count <= 0) f.input = null;
          }
          if (f.output) {
            f.output.count += 1;
          } else {
            f.output = createStack(recipe.output, 1);
          }
          f.storedXp += recipe.xp;
        }
      } else if (f.smeltProgress > 0) {
        f.smeltProgress = 0;
        anyChanged = true;
      }
    }

    // 2. Tick planted wheat & saplings
    for (const [k, c] of this.crops.entries()) {
      c.age += dt;
      if (c.kind === 'wheat') {
        const cur = this.chunks.getBlock(c.x, c.y, c.z);
        if (c.age >= 24 && cur === BlockId.WHEAT_STAGE_1) {
          this.chunks.setBlock(c.x, c.y, c.z, BlockId.WHEAT_CROP);
          this.crops.delete(k);
        } else if (c.age >= 12 && cur === BlockId.WHEAT_STAGE_0) {
          this.chunks.setBlock(c.x, c.y, c.z, BlockId.WHEAT_STAGE_1);
        }
      } else if (c.kind === 'sapling' && c.age >= 20) {
        this.growSaplingToTree(c.x, c.y, c.z);
        this.crops.delete(k);
      }
    }

    if (anyChanged) {
      this.emitTimer += dt;
      if (this.emitTimer >= 0.25) {
        this.emitTimer = 0;
        this.emit();
      }
    } else {
      this.emitTimer = 0;
    }
  }

  public clearAll(): void {
    this.chests.clear();
    this.furnaces.clear();
    this.crops.clear();
    this.emit();
  }

  public serialize(): BlockEntitiesSerialized {
    return {
      chests: Array.from(this.chests.entries()),
      furnaces: Array.from(this.furnaces.entries()),
      crops: Array.from(this.crops.values()),
    };
  }

  public deserialize(data?: BlockEntitiesSerialized): void {
    this.chests.clear();
    this.furnaces.clear();
    this.crops.clear();
    if (!data) return;
    for (const [k, slots] of data.chests ?? []) this.chests.set(k, slots);
    for (const [k, f] of data.furnaces ?? []) this.furnaces.set(k, f);
    for (const c of data.crops ?? []) this.crops.set(this.key(c.x, c.y, c.z), c);
    this.emit();
  }
}
