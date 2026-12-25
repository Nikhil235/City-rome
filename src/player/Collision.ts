import {
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_STEP_HEIGHT,
  STAIR_STEP_HEIGHT,
} from '../config';
import type { AABB } from '../types';
import { BlockId, isSolidBlock } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';
import { HOUSES, STAIRCASES } from '../world/villageLayout';

/**
 * Dynamic oriented bounding-box collider (vehicles). Stored with its ground-contact
 * centre and yaw; active colliders take part in every collision, ray and placement query.
 */
export interface ObbCollider {
  id: string;
  active: boolean;
  x: number;
  y: number;
  z: number;
  halfW: number;
  halfH: number;
  halfL: number;
  yaw: number;
}

const obbColliders: ObbCollider[] = [];

export function registerObbCollider(obb: ObbCollider): void {
  const idx = obbColliders.findIndex((o) => o.id === obb.id);
  if (idx >= 0) obbColliders[idx] = obb;
  else obbColliders.push(obb);
}

export function unregisterObbCollider(id: string): void {
  const idx = obbColliders.findIndex((o) => o.id === id);
  if (idx >= 0) obbColliders.splice(idx, 1);
}

export function getObbColliders(): readonly ObbCollider[] {
  return obbColliders;
}

/**
 * Dynamic character hull (feet-centred vertical cylinder approximated by an AABB/circle).
 * Synced every frame by main from the player and entity managers so every collision
 * query (movement, cars, rays, interaction, placement) sees the same bodies.
 */
export interface EntityHull {
  id: string;
  active: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

const entityHulls: EntityHull[] = [];

export function setEntityHulls(hulls: EntityHull[]): void {
  entityHulls.length = 0;
  for (const h of hulls) entityHulls.push(h);
}

export function getEntityHulls(): readonly EntityHull[] {
  return entityHulls;
}

export function hullToBox(h: EntityHull): AABB {
  return {
    minX: h.x - h.radius,
    maxX: h.x + h.radius,
    minY: h.y,
    maxY: h.y + h.height,
    minZ: h.z - h.radius,
    maxZ: h.z + h.radius,
  };
}

export function obbAxes(yaw: number): { rx: number; rz: number; fx: number; fz: number } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // Local +X (right) and local -Z (forward) in world XZ.
  return { rx: c, rz: -s, fx: -s, fz: -c };
}

/** SAT test between a yaw-rotated OBB (car, local -Z forward) and an axis-aligned box. */
export function obbOverlapsBox(o: ObbCollider, box: AABB): boolean {
  if (!o.active) return false;
  const minY = o.y;
  const maxY = o.y + o.halfH * 2;
  if (box.maxY <= minY || box.minY >= maxY) return false;

  const dx = (box.minX + box.maxX) * 0.5 - o.x;
  const dz = (box.minZ + box.maxZ) * 0.5 - o.z;
  const hx = (box.maxX - box.minX) * 0.5;
  const hz = (box.maxZ - box.minZ) * 0.5;
  const { rx, rz, fx, fz } = obbAxes(o.yaw);

  if (Math.abs(dx) > hx + o.halfW * Math.abs(rx) + o.halfL * Math.abs(fx)) return false;
  if (Math.abs(dz) > hz + o.halfW * Math.abs(rz) + o.halfL * Math.abs(fz)) return false;
  if (Math.abs(dx * rx + dz * rz) > o.halfW + hx * Math.abs(rx) + hz * Math.abs(rz)) return false;
  if (Math.abs(dx * fx + dz * fz) > o.halfL + hx * Math.abs(fx) + hz * Math.abs(fz)) return false;
  return true;
}

export function pointInObb(o: ObbCollider, x: number, y: number, z: number, margin = 0): boolean {
  if (!o.active) return false;
  if (y <= o.y + margin || y >= o.y + o.halfH * 2 - margin) return false;
  const dx = x - o.x;
  const dz = z - o.z;
  const { rx, rz, fx, fz } = obbAxes(o.yaw);
  return (
    Math.abs(dx * rx + dz * rz) < o.halfW - margin &&
    Math.abs(dx * fx + dz * fz) < o.halfL - margin
  );
}

export interface Mtv {
  nx: number;
  nz: number;
  depth: number;
}

/** Minimum translation vector pushing an OBB out of an axis-aligned XZ rectangle. */
export function obbAabbMtv(
  cx: number,
  cz: number,
  halfW: number,
  halfL: number,
  yaw: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): Mtv | null {
  const { rx, rz, fx, fz } = obbAxes(yaw);
  const bx = (minX + maxX) * 0.5;
  const bz = (minZ + maxZ) * 0.5;
  const bhx = (maxX - minX) * 0.5;
  const bhz = (maxZ - minZ) * 0.5;
  const dx = cx - bx;
  const dz = cz - bz;
  let best: Mtv | null = null;
  const test = (ax: number, az: number, oExt: number, bExt: number, dist: number): boolean => {
    const overlap = oExt + bExt - Math.abs(dist);
    if (overlap <= 0) return false;
    if (!best || overlap < best.depth) {
      const sgn = dist >= 0 ? 1 : -1;
      best = { nx: ax * sgn, nz: az * sgn, depth: overlap };
    }
    return true;
  };
  if (!test(1, 0, halfW * Math.abs(rx) + halfL * Math.abs(fx), bhx, dx)) return null;
  if (!test(0, 1, halfW * Math.abs(rz) + halfL * Math.abs(fz), bhz, dz)) return null;
  if (!test(rx, rz, halfW, bhx * Math.abs(rx) + bhz * Math.abs(rz), dx * rx + dz * rz)) return null;
  if (!test(fx, fz, halfL, bhx * Math.abs(fx) + bhz * Math.abs(fz), dx * fx + dz * fz)) return null;
  return best;
}

/** Minimum translation vector pushing OBB A out of OBB B (2D XZ separating-axis test). */
export function obbObbMtv(
  ax: number,
  az: number,
  aYaw: number,
  aHalfW: number,
  aHalfL: number,
  bx: number,
  bz: number,
  bYaw: number,
  bHalfW: number,
  bHalfL: number,
): Mtv | null {
  const A = obbAxes(aYaw);
  const B = obbAxes(bYaw);
  const dx = ax - bx;
  const dz = az - bz;
  let best: Mtv | null = null;
  const test = (ux: number, uz: number, aExt: number, bExt: number): boolean => {
    const dist = dx * ux + dz * uz;
    const overlap = aExt + bExt - Math.abs(dist);
    if (overlap <= 0) return false;
    if (!best || overlap < best.depth) {
      const sgn = dist >= 0 ? 1 : -1;
      best = { nx: ux * sgn, nz: uz * sgn, depth: overlap };
    }
    return true;
  };
  // A's local axes
  if (
    !test(
      A.rx,
      A.rz,
      aHalfW,
      bHalfW * Math.abs(A.rx * B.rx + A.rz * B.rz) + bHalfL * Math.abs(A.rx * B.fx + A.rz * B.fz),
    )
  ) {
    return null;
  }
  if (
    !test(
      A.fx,
      A.fz,
      aHalfL,
      bHalfW * Math.abs(A.fx * B.rx + A.fz * B.rz) + bHalfL * Math.abs(A.fx * B.fx + A.fz * B.fz),
    )
  ) {
    return null;
  }
  // B's local axes
  if (
    !test(
      B.rx,
      B.rz,
      aHalfW * Math.abs(B.rx * A.rx + B.rz * A.rz) + aHalfL * Math.abs(B.rx * A.fx + B.rz * A.fz),
      bHalfW,
    )
  ) {
    return null;
  }
  if (
    !test(
      B.fx,
      B.fz,
      aHalfW * Math.abs(B.fx * A.rx + B.fz * A.rz) + aHalfL * Math.abs(B.fx * A.fx + B.fz * A.fz),
      bHalfL,
    )
  ) {
    return null;
  }
  return best;
}

export function makePlayerBox(
  x: number,
  y: number,
  z: number,
  radius = PLAYER_RADIUS,
  height = PLAYER_HEIGHT,
): AABB {
  return {
    minX: x - radius,
    minY: y,
    minZ: z - radius,
    maxX: x + radius,
    maxY: y + height,
    maxZ: z + radius,
  };
}

export function collectSolidBoxes(chunks: ChunkManager, box: AABB): AABB[] {
  const boxes: AABB[] = [];
  const x0 = Math.floor(box.minX);
  const x1 = Math.floor(box.maxX);
  const y0 = Math.floor(box.minY);
  const y1 = Math.floor(box.maxY);
  const z0 = Math.floor(box.minZ);
  const z1 = Math.floor(box.maxZ);

  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (chunks.isSolid(x, y, z)) {
          boxes.push({
            minX: x,
            minY: y,
            minZ: z,
            maxX: x + 1,
            maxY: y + 1,
            maxZ: z + 1,
          });
        }
      }
    }
  }

  const propBoxes = chunks.getPropBoxesNear(box);
  for (const p of propBoxes) boxes.push(p);
  return boxes;
}

export function overlapsAnyObb(box: AABB, ignoreObbId?: string): boolean {
  for (const o of obbColliders) {
    if (!o.active || o.id === ignoreObbId) continue;
    if (obbOverlapsBox(o, box)) return true;
  }
  return false;
}

export function overlapsAnySolid(chunks: ChunkManager, box: AABB, ignoreObbId?: string): boolean {
  const solids = collectSolidBoxes(chunks, box);
  for (const s of solids) {
    if (
      s.maxX > box.minX &&
      s.minX < box.maxX &&
      s.maxY > box.minY &&
      s.minY < box.maxY &&
      s.maxZ > box.minZ &&
      s.minZ < box.maxZ
    ) {
      return true;
    }
  }
  return overlapsAnyObb(box, ignoreObbId);
}

/** True when the solid is one of the explicit 1-block staircase steps (not walls, rails or props). */
function isStairStepBox(s: AABB): boolean {
  if (
    Math.abs(s.maxX - s.minX - 1) > 1e-4 ||
    Math.abs(s.maxZ - s.minZ - 1) > 1e-4 ||
    Math.abs(s.maxY - s.minY - 1) > 1e-4
  ) {
    return false;
  }
  const bx = Math.round(s.minX);
  const bz = Math.round(s.minZ);
  const by = Math.round(s.maxY - 1);

  for (const st of STAIRCASES) {
    if (bx < st.x0 || bx > st.x1) continue;
    const i = st.startZ - bz;
    const steps = st.endY - st.startY;
    if (i < 0 || i > steps) continue;
    if (by === st.startY + i) return true;
  }
  for (const h of HOUSES) {
    const z0 = h.z;
    const z1 = h.z + h.d - 1;
    const stairZ = h.facing === 'S' ? z0 + 1 : z1 - 1;
    if (bz !== stairZ) continue;
    const sIdx = bx - (h.x + 2);
    if (sIdx < 0 || sIdx > 3) continue;
    if (bx >= h.x + h.w - 1) continue;
    if (by === h.floorY + 1 + sIdx) return true;
  }
  return false;
}

/**
 * Push a character horizontally out of other character hulls (circle vs circle), never
 * leaving it inside static geometry. Returns the adjusted XZ.
 */
export function separateFromEntityHulls(
  chunks: ChunkManager | null,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  selfId?: string,
): { x: number; z: number; moved: boolean } {
  if (entityHulls.length === 0) return { x, z, moved: false };
  const eps = 0.002;
  let px = x;
  let pz = z;
  let moved = false;

  for (let iter = 0; iter < 4; iter++) {
    let best: { nx: number; nz: number; depth: number } | null = null;
    for (const h of entityHulls) {
      if (!h.active || h.id === selfId) continue;
      // Require meaningful vertical overlap so standing on a car roof / ledge doesn't shove.
      const overlapY = Math.min(y + height, h.y + h.height) - Math.max(y, h.y);
      if (overlapY < 0.45) continue;
      const dx = px - h.x;
      const dz = pz - h.z;
      const minDist = radius + h.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minDist * minDist) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      const depth = minDist - d;
      if (!best || depth > best.depth) best = { nx, nz, depth };
    }
    if (!best) break;

    const step = best.depth + eps;
    let tx = px + best.nx * step;
    let tz = pz + best.nz * step;
    if (chunks) {
      const free = (cx: number, cz: number) =>
        !overlapsAnySolid(chunks, makePlayerBox(cx, y, cz, radius, height));
      if (!free(tx, tz)) {
        // Slide around the body instead of being wedged into a wall.
        const tanX = -best.nz;
        const tanZ = best.nx;
        const candidates: Array<[number, number]> = [
          [px + tanX * step, pz + tanZ * step],
          [px - tanX * step, pz - tanZ * step],
          [px + best.nx * step, pz],
          [px, pz + best.nz * step],
        ];
        let found = false;
        for (const [cx, cz] of candidates) {
          if (free(cx, cz)) {
            tx = cx;
            tz = cz;
            found = true;
            break;
          }
        }
        if (!found) break;
      }
    }
    px = tx;
    pz = tz;
    moved = true;
  }
  return { x: px, z: pz, moved };
}

export interface MoveResult {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  hitCeiling: boolean;
  hitHorizontal: boolean;
  steppedUp: boolean;
}

/** Horizontal-only push-out (never changes Y) for OBB and AABB overlap. */
export function depenetrateHorizontally(
  chunks: ChunkManager,
  x: number,
  y: number,
  z: number,
  radius = PLAYER_RADIUS,
  height = PLAYER_HEIGHT,
  ignoreObbId?: string,
): { x: number; z: number; moved: boolean } {
  const eps = 0.002;
  let px = x;
  let pz = z;
  let moved = false;

  for (let iter = 0; iter < 6; iter++) {
    const box = makePlayerBox(px, y, pz, radius, height);
    let pushed = false;

    // 1) Oriented vehicle/entity colliders
    for (const o of obbColliders) {
      if (!o.active || o.id === ignoreObbId) continue;
      if (!obbOverlapsBox(o, box)) continue;
      if (o.y + o.halfH * 2 <= y + eps || o.y >= y + height - eps) continue;

      const dx = px - o.x;
      const dz = pz - o.z;
      const { rx, rz, fx, fz } = obbAxes(o.yaw);
      const lr = dx * rx + dz * rz;
      const lf = dx * fx + dz * fz;
      const ext = radius * (Math.abs(rx) + Math.abs(rz));
      const overlapR = o.halfW + ext - Math.abs(lr);
      const overlapF = o.halfL + ext - Math.abs(lf);
      if (overlapR <= 0 || overlapF <= 0) continue;

      if (overlapR <= overlapF) {
        const dir = lr >= 0 ? 1 : -1;
        px += rx * dir * (overlapR + eps);
        pz += rz * dir * (overlapR + eps);
      } else {
        const dir = lf >= 0 ? 1 : -1;
        px += fx * dir * (overlapF + eps);
        pz += fz * dir * (overlapF + eps);
      }
      pushed = true;
      moved = true;
      break;
    }
    if (pushed) continue;

    // 2) Voxel + prop boxes
    const solids = collectSolidBoxes(chunks, box);
    for (const s of solids) {
      if (
        s.maxX <= box.minX + 1e-4 ||
        s.minX >= box.maxX - 1e-4 ||
        s.maxY <= box.minY + 1e-4 ||
        s.minY >= box.maxY - 1e-4 ||
        s.maxZ <= box.minZ + 1e-4 ||
        s.minZ >= box.maxZ - 1e-4
      ) {
        continue;
      }
      const pushNegX = s.minX - box.maxX;
      const pushPosX = s.maxX - box.minX;
      const pushNegZ = s.minZ - box.maxZ;
      const pushPosZ = s.maxZ - box.minZ;
      const ax = Math.abs(pushNegX) <= Math.abs(pushPosX) ? pushNegX : pushPosX;
      const az = Math.abs(pushNegZ) <= Math.abs(pushPosZ) ? pushNegZ : pushPosZ;
      if (Math.abs(ax) <= Math.abs(az)) {
        px += ax + (ax >= 0 ? eps : -eps);
      } else {
        pz += az + (az >= 0 ? eps : -eps);
      }
      pushed = true;
      moved = true;
      break;
    }
    if (!pushed) break;
  }

  return { x: px, z: pz, moved };
}

export function moveWithCollisions(
  chunks: ChunkManager,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  wasGrounded: boolean,
  radius = PLAYER_RADIUS,
  height = PLAYER_HEIGHT,
  selfEntityId?: string,
): MoveResult {
  const eps = 1e-4;

  // Never leave an embedded actor inside geometry: push out horizontally only (no roof teleport).
  const depen = depenetrateHorizontally(chunks, x, y, z, radius, height);
  let px = depen.x;
  let py = y;
  let pz = depen.z;
  let hitHorizontal = depen.moved;
  let steppedUp = false;

  const tryStepUp = (targetX: number, targetZ: number): number | null => {
    const maxTop = py + STAIR_STEP_HEIGHT;
    const sweepBox = makePlayerBox(targetX, py, targetZ, radius, height + STAIR_STEP_HEIGHT);
    const solids = collectSolidBoxes(chunks, sweepBox);
    let highestTop = py;
    for (const s of solids) {
      if (
        s.maxX <= targetX - radius + eps ||
        s.minX >= targetX + radius - eps ||
        s.maxZ <= targetZ - radius + eps ||
        s.minZ >= targetZ + radius - eps
      ) {
        continue;
      }
      if (s.maxY <= py + eps || s.maxY > maxTop + eps) continue;
      // Full 1-block steps are only allowed on explicit staircase steps.
      if (s.maxY > py + PLAYER_STEP_HEIGHT + eps && !isStairStepBox(s)) continue;
      if (s.maxY > highestTop) highestTop = s.maxY;
    }
    if (highestTop <= py + eps) return null;
    const testBox = makePlayerBox(targetX, highestTop + eps, targetZ, radius, height);
    if (!overlapsAnySolid(chunks, testBox)) {
      return highestTop + eps;
    }
    return null;
  };

  // Resolve an axis sweep against OBBs with a binary search for the furthest free fraction.
  const resolveObbSweep = (
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    y: number,
  ): { x: number; z: number; blocked: boolean } => {
    if (fromX === toX && fromZ === toZ) return { x: toX, z: toZ, blocked: false };
    if (overlapsAnyObb(makePlayerBox(toX, y, toZ, radius, height))) {
      if (overlapsAnyObb(makePlayerBox(fromX, y, fromZ, radius, height))) {
        return { x: fromX, z: fromZ, blocked: true };
      }
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) * 0.5;
        const mx = fromX + (toX - fromX) * mid;
        const mz = fromZ + (toZ - fromZ) * mid;
        if (overlapsAnyObb(makePlayerBox(mx, y, mz, radius, height))) hi = mid;
        else lo = mid;
      }
      const pull = 0.002;
      return {
        x: fromX + (toX - fromX) * lo - Math.sign(toX - fromX) * pull,
        z: fromZ + (toZ - fromZ) * lo - Math.sign(toZ - fromZ) * pull,
        blocked: true,
      };
    }
    return { x: toX, z: toZ, blocked: false };
  };

  // X axis
  if (dx !== 0) {
    const startX = px;
    const nextX = px + dx;
    const swept = makePlayerBox(
      (px + nextX) * 0.5,
      py,
      pz,
      radius + Math.abs(nextX - px) * 0.5,
      height,
    );
    const solids = collectSolidBoxes(chunks, swept);
    let blocked = false;
    let resolvedX = nextX;

    for (const s of solids) {
      if (
        s.maxY <= py + eps ||
        s.minY >= py + height - eps ||
        s.maxZ <= pz - radius + eps ||
        s.minZ >= pz + radius - eps
      ) {
        continue;
      }
      if (dx > 0 && s.minX < resolvedX + radius && s.maxX > px - radius) {
        resolvedX = Math.min(resolvedX, s.minX - radius - eps);
        blocked = true;
      } else if (dx < 0 && s.maxX > resolvedX - radius && s.minX < px + radius) {
        resolvedX = Math.max(resolvedX, s.maxX + radius + eps);
        blocked = true;
      }
    }

    if (blocked && wasGrounded && !steppedUp) {
      const stepY = tryStepUp(nextX, pz);
      if (stepY !== null) {
        px = nextX;
        py = stepY;
        steppedUp = true;
      } else {
        px = resolvedX;
        hitHorizontal = true;
      }
    } else {
      px = resolvedX;
      if (blocked) hitHorizontal = true;
    }

    if (!steppedUp) {
      const obbRes = resolveObbSweep(startX, pz, px, pz, py);
      px = obbRes.x;
      if (obbRes.blocked) hitHorizontal = true;
    }
  }

  // Z axis
  if (dz !== 0) {
    const startZ = pz;
    const nextZ = pz + dz;
    const swept: AABB = {
      minX: px - radius,
      maxX: px + radius,
      minY: py,
      maxY: py + height,
      minZ: Math.min(pz, nextZ) - radius,
      maxZ: Math.max(pz, nextZ) + radius,
    };
    const solids = collectSolidBoxes(chunks, swept);
    let blocked = false;
    let resolvedZ = nextZ;

    for (const s of solids) {
      if (
        s.maxY <= py + eps ||
        s.minY >= py + height - eps ||
        s.maxX <= px - radius + eps ||
        s.minX >= px + radius - eps
      ) {
        continue;
      }
      if (dz > 0 && s.minZ < resolvedZ + radius && s.maxZ > pz - radius) {
        resolvedZ = Math.min(resolvedZ, s.minZ - radius - eps);
        blocked = true;
      } else if (dz < 0 && s.maxZ > resolvedZ - radius && s.minZ < pz + radius) {
        resolvedZ = Math.max(resolvedZ, s.maxZ + radius + eps);
        blocked = true;
      }
    }

    if (blocked && wasGrounded && !steppedUp) {
      const stepY = tryStepUp(px, nextZ);
      if (stepY !== null) {
        pz = nextZ;
        py = stepY;
        steppedUp = true;
      } else {
        pz = resolvedZ;
        hitHorizontal = true;
      }
    } else {
      pz = resolvedZ;
      if (blocked) hitHorizontal = true;
    }

    if (!steppedUp) {
      const obbRes = resolveObbSweep(px, startZ, px, pz, py);
      pz = obbRes.z;
      if (obbRes.blocked) hitHorizontal = true;
    }
  }

  // Separate from other characters (never pass through NPCs, agents, animals, mobs, player).
  if (selfEntityId) {
    const sep = separateFromEntityHulls(chunks, px, py, pz, radius, height, selfEntityId);
    if (sep.moved) {
      px = sep.x;
      pz = sep.z;
      hitHorizontal = true;
    }
  }

  // Y axis: land only on tops at/below the current feet; hit ceilings only above the head.
  let grounded = false;
  let hitCeiling = false;
  if (dy !== 0) {
    const nextY = py + dy;
    const minY = Math.min(py, nextY);
    const swept = makePlayerBox(px, minY, pz, radius, height + Math.abs(dy));
    const solids = collectSolidBoxes(chunks, swept);
    const rH = Math.max(0.05, radius - 0.02);
    let resolvedY = nextY;

    if (dy < 0) {
      let highestTop = -Infinity;
      for (const s of solids) {
        if (
          s.maxX <= px - rH + eps ||
          s.minX >= px + rH - eps ||
          s.maxZ <= pz - rH + eps ||
          s.minZ >= pz + rH - eps
        ) {
          continue;
        }
        if (s.maxY <= py + 0.02 && s.maxY > nextY && s.maxY > highestTop) {
          highestTop = s.maxY;
        }
      }
      // Vehicle / OBB roofs are landable surfaces too (never snap up from inside a body).
      for (const o of obbColliders) {
        if (!o.active) continue;
        const top = o.y + o.halfH * 2;
        if (top > py + 0.02 || top <= nextY || top <= highestTop) continue;
        const roofProbe: AABB = {
          minX: px - rH,
          maxX: px + rH,
          minY: top - 0.03,
          maxY: top,
          minZ: pz - rH,
          maxZ: pz + rH,
        };
        if (obbOverlapsBox(o, roofProbe)) highestTop = top;
      }
      if (highestTop > -Infinity) {
        resolvedY = highestTop;
        grounded = true;
      }
    } else {
      let lowestBottom = Infinity;
      for (const s of solids) {
        if (
          s.maxX <= px - rH + eps ||
          s.minX >= px + rH - eps ||
          s.maxZ <= pz - rH + eps ||
          s.minZ >= pz + rH - eps
        ) {
          continue;
        }
        if (s.minY >= py + height - 0.02 && s.minY < nextY + height && s.minY < lowestBottom) {
          lowestBottom = s.minY;
        }
      }
      if (lowestBottom < Infinity) {
        resolvedY = Math.min(resolvedY, lowestBottom - height - eps);
        hitCeiling = true;
      }
    }
    py = resolvedY;
  }

  // Also check if feet are resting on solid ground (voxels, props or a car roof).
  // Only when not moving upward, so a fresh jump near the ground is never re-grounded.
  if (!grounded && dy <= 0) {
    const footBox = makePlayerBox(px, py - 0.05, pz, radius * 0.92, 0.08);
    if (overlapsAnySolid(chunks, footBox)) {
      grounded = true;
    }
  }

  return { x: px, y: py, z: pz, grounded, hitCeiling, hitHorizontal, steppedUp };
}

export interface StandSearchOptions {
  radius?: number;
  height?: number;
  searchRadius?: number;
  minDrop?: number;
  maxRise?: number;
  ignoreObbId?: string;
  preferDir?: { x: number; z: number };
}

/**
 * Find a supported, non-overlapping standing height at (x, z) near `refY`.
 * Probes the voxel column under the player's core plus prop tops / car roofs under the centre.
 */
export function findStandYAt(
  chunks: ChunkManager,
  x: number,
  z: number,
  refY: number,
  radius = PLAYER_RADIUS,
  height = PLAYER_HEIGHT,
  minDrop = 4,
  maxRise = 1.1,
  ignoreObbId?: string,
): number | null {
  const eps = 1e-3;
  const yLo = refY - minDrop;
  const yHi = refY + maxRise;
  const tops: number[] = [];

  // Voxel columns overlapping the player's core (handles standing on ledges/boundaries).
  const probeCols = new Set<string>();
  const core = 0.14;
  for (const ox of [-core, 0, core]) {
    for (const oz of [-core, 0, core]) {
      if (Math.abs(ox) === core && Math.abs(oz) === core) continue;
      const bx = Math.floor(x + ox);
      const bz = Math.floor(z + oz);
      const key = `${bx},${bz}`;
      if (probeCols.has(key)) continue;
      probeCols.add(key);
      for (let by = Math.floor(yHi); by >= Math.floor(yLo); by--) {
        if (chunks.isSolid(bx, by, bz)) {
          const top = by + 1;
          if (top >= yLo - eps && top <= yHi + eps) tops.push(top);
          break;
        }
      }
    }
  }

  // Prop boxes / crates / benches / cars under the centre point.
  const areaBox: AABB = {
    minX: x - radius - 0.1,
    minY: yLo - 0.5,
    minZ: z - radius - 0.1,
    maxX: x + radius + 0.1,
    maxY: yHi + 0.5,
    maxZ: z + radius + 0.1,
  };
  for (const p of chunks.getPropBoxesNear(areaBox)) {
    if (x > p.minX + eps && x < p.maxX - eps && z > p.minZ + eps && z < p.maxZ - eps) {
      if (p.maxY >= yLo - eps && p.maxY <= yHi + eps) tops.push(p.maxY);
    }
  }
  for (const o of obbColliders) {
    if (!o.active || o.id === ignoreObbId) continue;
    if (!pointInObb(o, x, o.y + o.halfH, z, eps)) continue;
    const top = o.y + o.halfH * 2;
    if (top >= yLo - eps && top <= yHi + eps) tops.push(top);
  }

  if (tops.length === 0) return null;
  tops.sort((a, b) => b - a);

  let last = Number.NaN;
  for (const top of tops) {
    if (Math.abs(top - last) < 1e-3) continue;
    last = top;
    const testBox = makePlayerBox(x, top + eps, z, radius, height);
    if (!overlapsAnySolid(chunks, testBox, ignoreObbId)) {
      return top + eps;
    }
  }
  return null;
}

/**
 * Safe spawn/teleport/stand-up placement: exact spot first, then outward rings over
 * supported, non-overlapping spots. Returns null when nothing is free within searchRadius.
 */
export function findSafeStandPosition(
  chunks: ChunkManager,
  x: number,
  z: number,
  refY: number,
  opts: StandSearchOptions = {},
): { x: number; y: number; z: number } | null {
  const radius = opts.radius ?? PLAYER_RADIUS;
  const height = opts.height ?? PLAYER_HEIGHT;
  const searchRadius = opts.searchRadius ?? 3;
  const minDrop = opts.minDrop ?? 4;
  const maxRise = opts.maxRise ?? 1.1;
  const ignoreObbId = opts.ignoreObbId;

  const direct = findStandYAt(chunks, x, z, refY, radius, height, minDrop, maxRise, ignoreObbId);
  if (direct !== null) return { x, y: direct, z };

  const startAngle = opts.preferDir ? Math.atan2(opts.preferDir.z, opts.preferDir.x) : 0;
  const step = 0.35;
  for (let r = step; r <= searchRadius + 1e-6; r += step) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.4));
    for (let i = 0; i < n; i++) {
      // Alternate around the preferred direction so the nearest side is tried first.
      const offset = Math.ceil(i / 2) * (i % 2 === 1 ? 1 : -1) * ((2 * Math.PI) / n);
      const a = startAngle + offset;
      const cx = x + Math.cos(a) * r;
      const cz = z + Math.sin(a) * r;
      const y = findStandYAt(chunks, cx, cz, refY, radius, height, minDrop, maxRise, ignoreObbId);
      if (y !== null) return { x: cx, y, z: cz };
    }
  }
  return null;
}

export function isPlayerInWater(chunks: ChunkManager, x: number, y: number, z: number): boolean {
  const feet = chunks.getBlock(x, y + 0.35, z);
  const waist = chunks.getBlock(x, y + 0.9, z);
  return feet === BlockId.WATER || waist === BlockId.WATER;
}

export function isHeadInWater(chunks: ChunkManager, x: number, y: number, z: number): boolean {
  return chunks.getBlock(x, y + 1.48, z) === BlockId.WATER;
}

export interface WorldRaycastOptions {
  blocks?: boolean;
  includeProps?: boolean;
  includeObbs?: boolean;
  includeEntities?: boolean;
  ignoreObbId?: string;
  ignoreEntityId?: string;
  ignoreProp?: (prop: AABB) => boolean;
}

export interface WorldRayHit {
  type: 'block' | 'prop' | 'obb' | 'entity';
  dist: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  block?: BlockId;
  bx?: number;
  by?: number;
  bz?: number;
  id?: string;
}

function isRayTargetBlock(b: BlockId): boolean {
  return (
    b !== BlockId.AIR &&
    b !== BlockId.WATER &&
    (isSolidBlock(b) ||
      b === BlockId.LANTERN_BLOCK ||
      b === BlockId.TORCH_BLOCK ||
      b === BlockId.WHEAT_STAGE_0 ||
      b === BlockId.WHEAT_STAGE_1 ||
      b === BlockId.SAPLING)
  );
}

function rayAabbHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number,
): { t: number; nx: number; ny: number; nz: number } | null {
  let tmin = 0;
  let tmax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  if (Math.abs(dx) < 1e-9) {
    if (ox < minX || ox > maxX) return null;
  } else {
    let t1 = (minX - ox) / dx;
    let t2 = (maxX - ox) / dx;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = sign;
      ny = 0;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-9) {
    if (oy < minY || oy > maxY) return null;
  } else {
    let t1 = (minY - oy) / dy;
    let t2 = (maxY - oy) / dy;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = sign;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-9) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    let t1 = (minZ - oz) / dz;
    let t2 = (maxZ - oz) / dz;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = 0;
      nz = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  return tmin <= maxDist ? { t: tmin, nx, ny, nz } : null;
}

function rayObbHit(
  o: ObbCollider,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): { t: number; nx: number; ny: number; nz: number } | null {
  const { rx, rz, fx, fz } = obbAxes(o.yaw);
  const relX = ox - o.x;
  const relZ = oz - o.z;
  const lox = relX * rx + relZ * rz;
  const loz = relX * fx + relZ * fz;
  const loy = oy - o.y;
  const ldx = dx * rx + dz * rz;
  const ldz = dx * fx + dz * fz;
  const hit = rayAabbHit(
    lox,
    loy,
    loz,
    ldx,
    dy,
    ldz,
    -o.halfW,
    0,
    -o.halfL,
    o.halfW,
    o.halfH * 2,
    o.halfL,
    maxDist,
  );
  if (!hit) return null;
  return {
    t: hit.t,
    nx: hit.nx * rx + hit.nz * fx,
    ny: hit.ny,
    nz: hit.nx * rz + hit.nz * fz,
  };
}

function raycastBlocks(
  chunks: ChunkManager,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): WorldRayHit | null {
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;
  const tDeltaX = dx === 0 ? 1e9 : Math.abs(1 / dx);
  const tDeltaY = dy === 0 ? 1e9 : Math.abs(1 / dy);
  const tDeltaZ = dz === 0 ? 1e9 : Math.abs(1 / dz);

  let tMaxX = dx === 0 ? 1e9 : (stepX > 0 ? x + 1 - ox : ox - x) * tDeltaX;
  let tMaxY = dy === 0 ? 1e9 : (stepY > 0 ? y + 1 - oy : oy - y) * tDeltaY;
  let tMaxZ = dz === 0 ? 1e9 : (stepZ > 0 ? z + 1 - oz : oz - z) * tDeltaZ;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let dist = 0;
  const maxIter = Math.ceil(maxDist * 2.5) + 16;

  for (let i = 0; i < maxIter && dist <= maxDist; i++) {
    const b = chunks.getBlock(x, y, z);
    if (isRayTargetBlock(b)) {
      return {
        type: 'block',
        dist,
        x: ox + dx * dist,
        y: oy + dy * dist,
        z: oz + dz * dist,
        nx,
        ny,
        nz,
        block: b,
        bx: x,
        by: y,
        bz: z,
      };
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        dist = tMaxX;
        tMaxX += tDeltaX;
        x += stepX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else {
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        z += stepZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    } else if (tMaxY < tMaxZ) {
      dist = tMaxY;
      tMaxY += tDeltaY;
      y += stepY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      dist = tMaxZ;
      tMaxZ += tDeltaZ;
      z += stepZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}

/**
 * Shared world raycast used by block breaking/placement, station prompts, tree felling,
 * arrow sweeps, drop line-of-sight and camera occlusion. Returns the nearest hit in
 * voxels, solid props, vehicle OBBs and character hulls.
 */
export function raycastWorld(
  chunks: ChunkManager,
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  maxDist: number,
  opts: WorldRaycastOptions = {},
): WorldRayHit | null {
  const dl = Math.hypot(dir.x, dir.y, dir.z);
  if (dl < 1e-6 || maxDist <= 0) return null;
  const dx = dir.x / dl;
  const dy = dir.y / dl;
  const dz = dir.z / dl;
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;

  let best: WorldRayHit | null = null;
  let bestDist = maxDist;
  const consider = (hit: WorldRayHit) => {
    if (hit.dist < 0 || hit.dist > maxDist) return;
    if (!best || hit.dist < best.dist) {
      best = hit;
      bestDist = hit.dist;
    }
  };

  if (opts.blocks !== false) {
    const bh = raycastBlocks(chunks, ox, oy, oz, dx, dy, dz, maxDist);
    if (bh) consider(bh);
  }

  const area: AABB = {
    minX: Math.min(ox, ox + dx * maxDist) - 0.25,
    maxX: Math.max(ox, ox + dx * maxDist) + 0.25,
    minY: Math.min(oy, oy + dy * maxDist) - 0.25,
    maxY: Math.max(oy, oy + dy * maxDist) + 0.25,
    minZ: Math.min(oz, oz + dz * maxDist) - 0.25,
    maxZ: Math.max(oz, oz + dz * maxDist) + 0.25,
  };
  if (opts.includeProps) {
    const props = chunks.getPropBoxesNear(area);
    for (const p of props) {
      if (opts.ignoreProp?.(p)) continue;
      const limit = bestDist;
      const hit = rayAabbHit(
        ox, oy, oz, dx, dy, dz,
        p.minX, p.minY, p.minZ, p.maxX, p.maxY, p.maxZ,
        limit,
      );
      if (!hit) continue;
      consider({
        type: 'prop',
        dist: hit.t,
        x: ox + dx * hit.t,
        y: oy + dy * hit.t,
        z: oz + dz * hit.t,
        nx: hit.nx,
        ny: hit.ny,
        nz: hit.nz,
        id: p.id,
      });
    }
  }

  if (opts.includeObbs) {
    for (const o of obbColliders) {
      if (!o.active || o.id === opts.ignoreObbId) continue;
      const limit = bestDist;
      const hit = rayObbHit(o, ox, oy, oz, dx, dy, dz, limit);
      if (!hit) continue;
      consider({
        type: 'obb',
        dist: hit.t,
        x: ox + dx * hit.t,
        y: oy + dy * hit.t,
        z: oz + dz * hit.t,
        nx: hit.nx,
        ny: hit.ny,
        nz: hit.nz,
        id: o.id,
      });
    }
  }

  if (opts.includeEntities) {
    for (const h of entityHulls) {
      if (!h.active || h.id === opts.ignoreEntityId) continue;
      const limit = bestDist;
      const hit = rayAabbHit(
        ox, oy, oz, dx, dy, dz,
        h.x - h.radius, h.y, h.z - h.radius,
        h.x + h.radius, h.y + h.height, h.z + h.radius,
        limit,
      );
      if (!hit) continue;
      consider({
        type: 'entity',
        dist: hit.t,
        x: ox + dx * hit.t,
        y: oy + dy * hit.t,
        z: oz + dz * hit.t,
        nx: hit.nx,
        ny: hit.ny,
        nz: hit.nz,
        id: h.id,
      });
    }
  }

  return best;
}

/** True when a block cell is occupied by any prop, vehicle or character hull. */
export function isCellOccupied(
  chunks: ChunkManager,
  bx: number,
  by: number,
  bz: number,
  ignoreEntityId?: string,
): boolean {
  const cell: AABB = {
    minX: bx,
    minY: by,
    minZ: bz,
    maxX: bx + 1,
    maxY: by + 1,
    maxZ: bz + 1,
  };
  if (chunks.getPropBoxesNear(cell).length > 0) return true;
  if (overlapsAnyObb(cell)) return true;
  for (const h of entityHulls) {
    if (!h.active || h.id === ignoreEntityId) continue;
    if (
      h.x + h.radius > cell.minX &&
      h.x - h.radius < cell.maxX &&
      h.y + h.height > cell.minY &&
      h.y < cell.maxY &&
      h.z + h.radius > cell.minZ &&
      h.z - h.radius < cell.maxZ
    ) {
      return true;
    }
  }
  return false;
}

export function raycastCameraDistance(
  chunks: ChunkManager,
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  maxDist: number,
  ignoreObbId?: string,
): number {
  const step = 0.25;
  const area: AABB = {
    minX: Math.min(origin.x, origin.x + dir.x * maxDist) - 0.3,
    maxX: Math.max(origin.x, origin.x + dir.x * maxDist) + 0.3,
    minY: Math.min(origin.y, origin.y + dir.y * maxDist) - 0.3,
    maxY: Math.max(origin.y, origin.y + dir.y * maxDist) + 0.3,
    minZ: Math.min(origin.z, origin.z + dir.z * maxDist) - 0.3,
    maxZ: Math.max(origin.z, origin.z + dir.z * maxDist) + 0.3,
  };
  const props = chunks.getPropBoxesNear(area);
  let dist = 0.35;
  while (dist < maxDist) {
    const sx = origin.x + dir.x * dist;
    const sy = origin.y + dir.y * dist;
    const sz = origin.z + dir.z * dist;
    let blocked = chunks.isSolid(sx, sy, sz);
    if (!blocked) {
      for (const p of props) {
        if (sx >= p.minX && sx <= p.maxX && sy >= p.minY && sy <= p.maxY && sz >= p.minZ && sz <= p.maxZ) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      for (const o of obbColliders) {
        if (!o.active || o.id === ignoreObbId) continue;
        if (pointInObb(o, sx, sy, sz, -0.05)) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) return Math.max(0.45, dist - 0.28);
    dist += step;
  }
  return maxDist;
}
