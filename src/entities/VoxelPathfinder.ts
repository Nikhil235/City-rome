import { BlockId } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';
import { HOUSES } from '../world/villageLayout';

export interface PathNode {
  x: number;
  y: number;
  z: number;
}

interface AStarCell {
  bx: number;
  by: number;
  bz: number;
  g: number;
  f: number;
  parent: AStarCell | null;
}

function isDoorBlock(bx: number, bz: number): boolean {
  for (const h of HOUSES) {
    if (h.doorX === bx && h.doorZ === bz) return true;
  }
  return false;
}

function resolveStandableY(
  chunks: ChunkManager,
  bx: number,
  nearY: number,
  bz: number,
): number | null {
  // Test same level, 1-block step-up, 1-block step-down
  const candidates = [nearY, nearY + 1, nearY - 1];
  const doorHere = isDoorBlock(bx, bz);

  for (const ny of candidates) {
    if (ny <= 1 || ny >= 88) continue;
    // Must have solid floor underneath
    if (!chunks.isSolid(bx, ny - 1, bz)) continue;
    // Must have 2 blocks of non-solid, non-water headroom
    if (chunks.isSolid(bx, ny, bz) || chunks.isSolid(bx, ny + 1, bz)) continue;
    if (
      chunks.getBlock(bx, ny, bz) === BlockId.WATER ||
      chunks.getBlock(bx, ny - 1, bz) === BlockId.WATER
    ) {
      continue;
    }

    // Check prop obstacles (trees, fences, planters) while allowing house doors!
    if (!doorHere) {
      const props = chunks.getPropBoxesNear({
        minX: bx + 0.18,
        minY: ny + 0.05,
        minZ: bz + 0.18,
        maxX: bx + 0.82,
        maxY: ny + 1.65,
        maxZ: bz + 0.82,
      });
      if (props.length > 0) continue;
    }

    return ny;
  }
  return null;
}

export function findVoxelPath(
  chunks: ChunkManager,
  startX: number,
  startY: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  maxIterations = 360,
): PathNode[] {
  const sbx = Math.floor(startX);
  const sby = Math.round(startY);
  const sbz = Math.floor(startZ);
  const gbx = Math.floor(goalX);
  const gbz = Math.floor(goalZ);

  if (sbx === gbx && sbz === gbz) {
    return [{ x: gbx + 0.5, y: sby, z: gbz + 0.5 }];
  }

  const key = (x: number, z: number) => `${x},${z}`;
  const heur = (x: number, z: number) => Math.hypot(x - gbx, z - gbz);

  const open: AStarCell[] = [
    {
      bx: sbx,
      by: sby,
      bz: sbz,
      g: 0,
      f: heur(sbx, sbz),
      parent: null,
    },
  ];
  const bestG = new Map<string, number>();
  bestG.set(key(sbx, sbz), 0);

  let closest: AStarCell = open[0];
  let closestDist = closest.f;

  const dirs: Array<[number, number, number]> = [
    [1, 0, 1.0],
    [-1, 0, 1.0],
    [0, 1, 1.0],
    [0, -1, 1.0],
    [1, 1, 1.42],
    [1, -1, 1.42],
    [-1, 1, 1.42],
    [-1, -1, 1.42],
  ];

  let iterations = 0;
  while (open.length > 0 && iterations < maxIterations) {
    iterations++;

    // Pop lowest-f cell
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    const distToGoal = heur(cur.bx, cur.bz);
    if (distToGoal < closestDist) {
      closestDist = distToGoal;
      closest = cur;
    }

    if (cur.bx === gbx && cur.bz === gbz) {
      closest = cur;
      break;
    }

    for (const [dx, dz, cost] of dirs) {
      const nx = cur.bx + dx;
      const nz = cur.bz + dz;

      // Prevent diagonal corner cutting across walls/doorframes
      if (dx !== 0 && dz !== 0) {
        if (
          resolveStandableY(chunks, cur.bx + dx, cur.by, cur.bz) === null ||
          resolveStandableY(chunks, cur.bx, cur.by, cur.bz + dz) === null
        ) {
          continue;
        }
      }

      const ny = resolveStandableY(chunks, nx, cur.by, nz);
      if (ny === null) continue;
      // Avoid stepping vertically through closed doorways diagonally
      if (ny > cur.by && chunks.isSolid(cur.bx, cur.by + 2, cur.bz)) continue;

      const stepPenalty = ny !== cur.by ? 0.35 : 0;
      const ng = cur.g + cost + stepPenalty;
      const nk = key(nx, nz);
      const prevG = bestG.get(nk);
      if (prevG !== undefined && ng >= prevG) continue;

      bestG.set(nk, ng);
      open.push({
        bx: nx,
        by: ny,
        bz: nz,
        g: ng,
        f: ng + heur(nx, nz) * 1.15,
        parent: cur,
      });
    }
  }

  const path: PathNode[] = [];
  let node: AStarCell | null = closest;
  while (node && node.parent !== null) {
    path.push({ x: node.bx + 0.5, y: node.by, z: node.bz + 0.5 });
    node = node.parent;
  }
  path.reverse();

  // Thin collinear intermediate points slightly for smoother natural walking
  if (path.length <= 2) return path;
  const thinned: PathNode[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const prev = thinned[thinned.length - 1];
    const cur = path[i];
    const next = path[i + 1];
    const sameDir =
      Math.sign(cur.x - prev.x) === Math.sign(next.x - cur.x) &&
      Math.sign(cur.z - prev.z) === Math.sign(next.z - cur.z) &&
      cur.y === prev.y &&
      next.y === cur.y &&
      !isDoorBlock(Math.floor(cur.x), Math.floor(cur.z));
    if (!sameDir || Math.hypot(cur.x - prev.x, cur.z - prev.z) > 2.5) {
      thinned.push(cur);
    }
  }
  thinned.push(path[path.length - 1]);
  return thinned;
}
