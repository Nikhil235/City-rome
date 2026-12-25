import { CHUNK_HEIGHT } from '../config';
import { BlockId } from './blocks';
import type { ChunkManager } from './ChunkManager';

interface FluidTask {
  x: number;
  y: number;
  z: number;
  depth: number;
}

/**
 * Lightweight bounded voxel physics:
 * - Sand & Gravel fall when unsupported underneath.
 * - Water flows down and up to 4 blocks horizontally from modified openings.
 */
export class BlockPhysics {
  private readonly gravityQueue: Array<{ x: number; y: number; z: number }> = [];
  private readonly fluidQueue: FluidTask[] = [];
  private readonly queuedKeys = new Set<string>();
  private readonly flowedWater = new Set<string>();
  private readonly chunks: ChunkManager;
  private accum = 0;

  constructor(chunks: ChunkManager) {
    this.chunks = chunks;
  }

  private enqueueGravity(x: number, y: number, z: number): void {
    if (y <= 1 || y >= CHUNK_HEIGHT) return;
    const id = this.chunks.getBlock(x, y, z);
    if (id !== BlockId.SAND && id !== BlockId.GRAVEL) return;
    const k = `g:${x},${y},${z}`;
    if (this.queuedKeys.has(k)) return;
    this.queuedKeys.add(k);
    this.gravityQueue.push({ x, y, z });
  }

  private enqueueFluid(x: number, y: number, z: number, depth: number): void {
    if (depth > 4 || y <= 1 || y >= CHUNK_HEIGHT - 1) return;
    const k = `f:${x},${y},${z}`;
    if (this.queuedKeys.has(k)) return;
    this.queuedKeys.add(k);
    this.fluidQueue.push({ x, y, z, depth });
  }

  public notifyNeighbors(wx: number, wy: number, wz: number): void {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);

    // Check vertical column above for falling Sand/Gravel
    for (let dy = 0; dy <= 4; dy++) {
      this.enqueueGravity(x, y + dy, z);
    }

    // Only treat natural/source water (NOT previously flowed cells) as depth=0 to prevent infinite spread
    const adj: Array<[number, number, number]> = [
      [x, y, z],
      [x + 1, y, z],
      [x - 1, y, z],
      [x, y, z + 1],
      [x, y, z - 1],
      [x, y + 1, z],
    ];
    for (const [ax, ay, az] of adj) {
      if (this.chunks.getBlock(ax, ay, az) === BlockId.WATER && !this.flowedWater.has(`${ax},${ay},${az}`)) {
        this.enqueueFluid(ax, ay, az, 0);
      }
    }
  }

  public update(dt: number): void {
    this.accum += dt;
    if (this.accum < 0.14) return;
    this.accum = 0;

    let budget = 8;

    while (budget > 0 && this.gravityQueue.length > 0) {
      const t = this.gravityQueue.shift()!;
      this.queuedKeys.delete(`g:${t.x},${t.y},${t.z}`);
      const id = this.chunks.getBlock(t.x, t.y, t.z);
      if (id !== BlockId.SAND && id !== BlockId.GRAVEL) continue;
      const below = this.chunks.getBlock(t.x, t.y - 1, t.z);
      if (below === BlockId.AIR || below === BlockId.WATER) {
        this.chunks.setBlock(t.x, t.y, t.z, BlockId.AIR);
        this.chunks.setBlock(t.x, t.y - 1, t.z, id);
        this.enqueueGravity(t.x, t.y - 1, t.z);
        this.enqueueGravity(t.x, t.y + 1, t.z);
        budget--;
      }
    }

    while (budget > 0 && this.fluidQueue.length > 0) {
      const t = this.fluidQueue.shift()!;
      this.queuedKeys.delete(`f:${t.x},${t.y},${t.z}`);
      if (this.chunks.getBlock(t.x, t.y, t.z) !== BlockId.WATER) continue;

      // Prefer flowing straight down first
      if (t.y > 1 && this.chunks.getBlock(t.x, t.y - 1, t.z) === BlockId.AIR) {
        this.chunks.setBlock(t.x, t.y - 1, t.z, BlockId.WATER);
        this.flowedWater.add(`${t.x},${t.y - 1},${t.z}`);
        this.enqueueFluid(t.x, t.y - 1, t.z, t.depth);
        budget--;
        continue;
      }

      if (t.depth >= 4) continue;
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dz] of dirs) {
        const nx = t.x + dx;
        const nz = t.z + dz;
        if (this.chunks.getBlock(nx, t.y, nz) === BlockId.AIR) {
          this.chunks.setBlock(nx, t.y, nz, BlockId.WATER);
          this.flowedWater.add(`${nx},${t.y},${nz}`);
          this.enqueueFluid(nx, t.y, nz, t.depth + 1);
          budget--;
          if (budget <= 0) break;
        }
      }
    }
  }
}
