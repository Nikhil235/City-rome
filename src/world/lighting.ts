import { CHUNK_HEIGHT, CHUNK_SIZE } from '../config';
import { BlockId, getBlockLightEmission, isLightBlocking } from './blocks';

const VOLUME = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE;

function vIdx(lx: number, ly: number, lz: number): number {
  return (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/**
 * Computes packed per-voxel sky + block light (0..15 each).
 * Byte layout: high nibble = skyLight (0..15), low nibble = blockLight (0..15).
 */
export function computeChunkLight(voxels: Uint8Array): Uint8Array {
  const sky = new Uint8Array(VOLUME);
  const block = new Uint8Array(VOLUME);

  // Use flat circular queue arrays for GC-free BFS speed in Web Workers
  const skyQ: number[] = [];
  const blkQ: number[] = [];

  // Pass 1a: Top-down sky light column seed
  const colBottom = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      let light = 15;
      let bottom = CHUNK_HEIGHT;
      for (let ly = CHUNK_HEIGHT - 1; ly >= 0; ly--) {
        const i = vIdx(lx, ly, lz);
        const id = voxels[i];
        if (isLightBlocking(id)) {
          break;
        }
        if (id === BlockId.WATER) {
          light = Math.max(0, light - 2);
        }
        sky[i] = light;
        bottom = ly;
      }
      colBottom[lz * CHUNK_SIZE + lx] = bottom;
    }
  }

  // Pass 1b: Seed BFS only from open-sky boundary voxels adjacent to dimmer horizontal neighbors
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const bottom = colBottom[lz * CHUNK_SIZE + lx];
      if (bottom >= CHUNK_HEIGHT) continue;
      for (let ly = CHUNK_HEIGHT - 1; ly >= bottom; ly--) {
        const i = vIdx(lx, ly, lz);
        const cur = sky[i];
        if (cur <= 1) continue;
        const need =
          (lx + 1 < CHUNK_SIZE && !isLightBlocking(voxels[i + 1]) && sky[i + 1] < cur - 1) ||
          (lx - 1 >= 0 && !isLightBlocking(voxels[i - 1]) && sky[i - 1] < cur - 1) ||
          (lz + 1 < CHUNK_SIZE && !isLightBlocking(voxels[i + CHUNK_SIZE]) && sky[i + CHUNK_SIZE] < cur - 1) ||
          (lz - 1 >= 0 && !isLightBlocking(voxels[i - CHUNK_SIZE]) && sky[i - CHUNK_SIZE] < cur - 1);
        if (need) skyQ.push(i);
      }
    }
  }

  // BFS sky light horizontal/downward spread into overhangs & cave mouths
  let head = 0;
  const maxSkyOps = 32000;
  while (head < skyQ.length && head < maxSkyOps) {
    const idx = skyQ[head++];
    const cur = sky[idx];
    if (cur <= 1) continue;

    const lx = idx % CHUNK_SIZE;
    const tmp = (idx - lx) / CHUNK_SIZE;
    const lz = tmp % CHUNK_SIZE;
    const ly = (tmp - lz) / CHUNK_SIZE;

    for (let d = 0; d < 6; d++) {
      const nx = lx + DIRS[d][0];
      const ny = ly + DIRS[d][1];
      const nz = lz + DIRS[d][2];
      if (nx < 0 || nx >= CHUNK_SIZE || ny < 0 || ny >= CHUNK_HEIGHT || nz < 0 || nz >= CHUNK_SIZE) {
        continue;
      }
      const ni = vIdx(nx, ny, nz);
      if (isLightBlocking(voxels[ni])) continue;
      const next = cur - 1;
      if (next > sky[ni]) {
        sky[ni] = next;
        skyQ.push(ni);
      }
    }
  }

  // Pass 2: Seed emissive block light (Torches, Lanterns, Enchanting Tables)
  for (let i = 0; i < VOLUME; i++) {
    const emit = getBlockLightEmission(voxels[i]);
    if (emit > 0) {
      block[i] = emit;
      blkQ.push(i);
    }
  }

  head = 0;
  while (head < blkQ.length) {
    const idx = blkQ[head++];
    const cur = block[idx];
    if (cur <= 1) continue;

    const lx = idx % CHUNK_SIZE;
    const tmp = (idx - lx) / CHUNK_SIZE;
    const lz = tmp % CHUNK_SIZE;
    const ly = (tmp - lz) / CHUNK_SIZE;

    for (let d = 0; d < 6; d++) {
      const nx = lx + DIRS[d][0];
      const ny = ly + DIRS[d][1];
      const nz = lz + DIRS[d][2];
      if (nx < 0 || nx >= CHUNK_SIZE || ny < 0 || ny >= CHUNK_HEIGHT || nz < 0 || nz >= CHUNK_SIZE) {
        continue;
      }
      const ni = vIdx(nx, ny, nz);
      if (isLightBlocking(voxels[ni])) continue;
      const next = cur - 1;
      if (next > block[ni]) {
        block[ni] = next;
        blkQ.push(ni);
      }
    }
  }

  const packed = new Uint8Array(VOLUME);
  for (let i = 0; i < VOLUME; i++) {
    packed[i] = (sky[i] << 4) | block[i];
  }
  return packed;
}
