import { CHUNK_HEIGHT, CHUNK_SIZE, VILLAGE_GROUND_Y, WATER_LEVEL } from '../config';
import type { TreeAnchor } from '../types';
import { BlockId } from './blocks';
import { isInOldTownCore, sampleMetroHeight, stampMetroChunk } from './metroGen';
import { fbm2D, hash2D, smoothstep } from './noise';
import {
  BELL_POS,
  BRIDGES,
  CASTLE_DEF,
  CITY_WALL,
  DOCKS,
  FARMS,
  HOUSES,
  MARKET_STALLS,
  PLAZA_CENTER_X,
  PLAZA_CENTER_Z,
  PLAZA_RADIUS,
  RED_BARN,
  SENTINEL_TREES,
  STAIRCASES,
  TOWN_HALL,
  WATCHTOWERS,
  WATERFALL_MID_POOL_Y,
  WATERFALL_POOL_Z_MAX,
  WATERFALL_TOP_Y,
  WATERFALL_UPPER_TOP_Y,
  WATERFALL_UPPER_Z,
  WATERFALL_X_MAX,
  WATERFALL_X_MIN,
  WATERFALL_Z,
  WINDMILLS,
  getCityTerraceY,
  getStreamBedY,
  isInsideStream,
  isOnVillagePath,
  isVillageExclusionZone,
  type HouseDef,
} from './villageLayout';

export function localIndex(lx: number, ly: number, lz: number): number {
  return (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

export function sampleBaseHeight(wx: number, wz: number, seed: number): number {
  if (!isInOldTownCore(wx, wz)) {
    return sampleMetroHeight(wx, wz);
  }
  const terraceY = getCityTerraceY(wx, wz);
  if (terraceY !== null) {
    return terraceY;
  }

  // Rolling hills outside the walled city
  const dist = Math.hypot(wx, wz);
  const flatFactor = smoothstep(42, 85, dist);
  const n1 = fbm2D(wx * 0.015, wz * 0.015, seed, 4);
  const n2 = fbm2D(wx * 0.045, wz * 0.045, seed + 511, 2);
  let h = VILLAGE_GROUND_Y + ((n1 - 0.32) * 18 + (n2 - 0.5) * 4) * flatFactor;

  // Dramatic voxel mountain peaks framing the castle behind (z <= -52)
  if (wz < -42) {
    const northRise = smoothstep(-42, -58, wz);
    const lateral = 1 - smoothstep(32, 84, Math.abs(wx - 12));
    const ridge = fbm2D(wx * 0.042, wz * 0.042, seed + 777, 3);
    // Double peaks flanking the twin waterfall valley
    const valleyNotch = 1 - smoothstep(4, 16, Math.abs(wx - 12.5)) * 0.45;
    h = Math.max(h, 28 + northRise * lateral * (24 + ridge * 26) * (1 - (1 - valleyNotch) * 0.55));

    // Carve clean upper waterfall channel at top of mountain
    if (wx >= WATERFALL_X_MIN - 1 && wx <= WATERFALL_X_MAX + 1 && wz <= WATERFALL_UPPER_Z) {
      h = Math.min(h, WATERFALL_UPPER_TOP_Y);
    }
  }

  // Flatten farm terraces gently on West & East hills outside walls
  for (const f of FARMS) {
    if (wx >= f.x0 - 3 && wx <= f.x1 + 3 && wz >= f.z0 - 3 && wz <= f.z1 + 3) {
      return f.y;
    }
  }
  if (
    wx >= RED_BARN.x0 - 3 &&
    wx <= RED_BARN.x0 + RED_BARN.w + 3 &&
    wz >= RED_BARN.z0 - 3 &&
    wz <= RED_BARN.z0 + RED_BARN.d + 3
  ) {
    return RED_BARN.floorY;
  }
  for (const wm of WINDMILLS) {
    if (Math.hypot(wx - wm.x, wz - wm.z) <= 6) return wm.baseY;
  }

  return Math.max(4, Math.min(CHUNK_HEIGHT - 12, Math.round(h)));
}

function setV(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  wx: number,
  wy: number,
  wz: number,
  id: BlockId,
): void {
  const lx = wx - startX;
  const lz = wz - startZ;
  if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
  if (wy < 0 || wy >= CHUNK_HEIGHT) return;
  voxels[localIndex(lx, wy, lz)] = id;
}

function overlapsChunk(
  startX: number,
  startZ: number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
): boolean {
  return !(
    x1 < startX ||
    x0 >= startX + CHUNK_SIZE ||
    z1 < startZ ||
    z0 >= startZ + CHUNK_SIZE
  );
}

function fillBox(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  id: BlockId,
): void {
  if (!overlapsChunk(startX, startZ, x0, x1, z0, z1)) return;
  const cx0 = Math.max(startX, x0);
  const cx1 = Math.min(startX + CHUNK_SIZE - 1, x1);
  const cz0 = Math.max(startZ, z0);
  const cz1 = Math.min(startZ + CHUNK_SIZE - 1, z1);
  const cy0 = Math.max(0, y0);
  const cy1 = Math.min(CHUNK_HEIGHT - 1, y1);
  for (let y = cy0; y <= cy1; y++) {
    for (let z = cz0; z <= cz1; z++) {
      for (let x = cx0; x <= cx1; x++) {
        voxels[localIndex(x - startX, y, z - startZ)] = id;
      }
    }
  }
}

function stampCrenellations(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y: number,
): void {
  if (!overlapsChunk(startX, startZ, x0, x1, z0, z1)) return;
  for (let x = x0; x <= x1; x++) {
    if ((x - x0) % 2 === 0) {
      setV(voxels, startX, startZ, x, y, z0, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, x, y, z1, BlockId.STONE_BRICK);
    }
  }
  for (let z = z0; z <= z1; z++) {
    if ((z - z0) % 2 === 0) {
      setV(voxels, startX, startZ, x0, y, z, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, x1, y, z, BlockId.STONE_BRICK);
    }
  }
}

function stampTwinWaterfall(voxels: Uint8Array, startX: number, startZ: number): void {
  if (!overlapsChunk(startX, startZ, WATERFALL_X_MIN - 3, WATERFALL_X_MAX + 3, WATERFALL_UPPER_Z - 6, WATERFALL_POOL_Z_MAX + 2)) {
    return;
  }

  for (let x = WATERFALL_X_MIN; x <= WATERFALL_X_MAX; x++) {
    // Upper feed channel
    for (let z = WATERFALL_UPPER_Z - 4; z <= WATERFALL_UPPER_Z - 1; z++) {
      setV(voxels, startX, startZ, x, WATERFALL_UPPER_TOP_Y - 1, z, BlockId.STONE);
      setV(voxels, startX, startZ, x, WATERFALL_UPPER_TOP_Y, z, BlockId.WATER);
      for (let y = WATERFALL_UPPER_TOP_Y + 1; y < CHUNK_HEIGHT; y++) {
        setV(voxels, startX, startZ, x, y, z, BlockId.AIR);
      }
    }
    // Upper vertical cascade (58 -> 40)
    for (let y = WATERFALL_MID_POOL_Y; y <= WATERFALL_UPPER_TOP_Y; y++) {
      setV(voxels, startX, startZ, x, y, WATERFALL_UPPER_Z - 1, BlockId.MOSSY_COBBLE);
      setV(voxels, startX, startZ, x, y, WATERFALL_UPPER_Z, BlockId.WATER);
      setV(voxels, startX, startZ, x, y, WATERFALL_UPPER_Z + 1, BlockId.AIR);
    }
    // Mid-cliff basin flowing forward under the Castle Bridge (z = -50..-42)
    for (let z = WATERFALL_UPPER_Z + 1; z <= WATERFALL_Z - 1; z++) {
      setV(voxels, startX, startZ, x, WATERFALL_MID_POOL_Y - 2, z, BlockId.STONE);
      setV(voxels, startX, startZ, x, WATERFALL_MID_POOL_Y - 1, z, BlockId.SAND);
      setV(voxels, startX, startZ, x, WATERFALL_MID_POOL_Y, z, BlockId.WATER);
      for (let y = WATERFALL_MID_POOL_Y + 1; y < 48; y++) {
        setV(voxels, startX, startZ, x, y, z, BlockId.AIR);
      }
    }
    // Lower grand cascade (39 -> WATER_LEVEL)
    for (let y = WATER_LEVEL; y <= WATERFALL_TOP_Y; y++) {
      setV(voxels, startX, startZ, x, y, WATERFALL_Z - 1, BlockId.MOSSY_COBBLE);
      setV(voxels, startX, startZ, x, y, WATERFALL_Z, BlockId.WATER);
      setV(voxels, startX, startZ, x, y, WATERFALL_Z + 1, BlockId.AIR);
    }
  }

  // Mossy rocky ledges framing both waterfalls
  for (const fx of [WATERFALL_X_MIN - 1, WATERFALL_X_MAX + 1]) {
    for (let y = WATER_LEVEL; y <= WATERFALL_UPPER_TOP_Y; y++) {
      const mat =
        y % 5 === 0 ? BlockId.MOSS : hash2D(fx, y, 55) > 0.5 ? BlockId.MOSSY_COBBLE : BlockId.STONE;
      if (y <= WATERFALL_TOP_Y + 1) setV(voxels, startX, startZ, fx, y, WATERFALL_Z, mat);
      if (y >= WATERFALL_MID_POOL_Y) setV(voxels, startX, startZ, fx, y, WATERFALL_UPPER_Z, mat);
    }
  }
}

function stampUpperCastle(voxels: Uint8Array, startX: number, startZ: number): void {
  const { west, east, bridge, baseY } = CASTLE_DEF;
  if (!overlapsChunk(startX, startZ, west.x0 - 2, east.x1 + 2, west.z0 - 2, east.z1 + 2)) return;

  // --- West Citadel Bastion ---
  const buildTower = (x0: number, z0: number, x1: number, z1: number, topY: number, banner: BlockId) => {
    fillBox(voxels, startX, startZ, x0, baseY, z0, x1, topY, z1, BlockId.STONE_BRICK);
    // Hollow upper lookout windows
    for (let x = x0 + 2; x <= x1 - 2; x += 2) {
      setV(voxels, startX, startZ, x, topY - 3, z1, BlockId.WINDOW_GLASS);
      setV(voxels, startX, startZ, x, topY - 7, z1, BlockId.WINDOW_GLASS);
    }
    stampCrenellations(voxels, startX, startZ, x0, z0, x1, z1, topY + 1);
    // Heraldic banner on front facade
    const mx = Math.floor((x0 + x1) / 2);
    for (let by = topY - 5; by <= topY - 2; by++) {
      setV(voxels, startX, startZ, mx, by, z1 + 1, banner);
    }
  };

  // West front curtain wall
  fillBox(voxels, startX, startZ, west.x0, baseY, west.z1 - 1, west.x1, baseY + 10, west.z1, BlockId.STONE_BRICK);
  stampCrenellations(voxels, startX, startZ, west.x0, west.z1 - 1, west.x1, west.z1, baseY + 11);
  // West towers
  buildTower(west.x0, west.z0, west.x0 + 7, west.z0 + 7, baseY + 19, BlockId.BANNER_RED);
  buildTower(west.x1 - 7, west.z0, west.x1, west.z0 + 7, baseY + 17, BlockId.BANNER_BLUE);
  buildTower(west.x0, west.z1 - 5, west.x0 + 5, west.z1, baseY + 15, BlockId.BANNER_RED);
  // West inner keep roof hall
  fillBox(voxels, startX, startZ, west.x0 + 8, baseY, west.z0 + 2, west.x1 - 9, baseY + 12, west.z1 - 3, BlockId.PLASTER);
  fillBox(voxels, startX, startZ, west.x0 + 7, baseY + 13, west.z0 + 1, west.x1 - 8, baseY + 14, west.z1 - 2, BlockId.ROOF_SLATE);

  // --- East Royal Keep (tallest landmark!) ---
  fillBox(voxels, startX, startZ, east.x0, baseY, east.z1 - 1, east.x1, baseY + 10, east.z1, BlockId.STONE_BRICK);
  stampCrenellations(voxels, startX, startZ, east.x0, east.z1 - 1, east.x1, east.z1, baseY + 11);
  buildTower(east.x0, east.z0 + 1, east.x0 + 7, east.z0 + 8, baseY + 21, BlockId.BANNER_BLUE);
  buildTower(east.x1 - 7, east.z0, east.x1, east.z0 + 8, baseY + 24, BlockId.BANNER_RED);
  buildTower(east.x1 - 6, east.z1 - 5, east.x1, east.z1, baseY + 16, BlockId.BANNER_RED);
  // Tall Royal Spire Keep
  buildTower(east.x0 + 5, east.z0 + 2, east.x0 + 13, east.z0 + 10, baseY + 27, BlockId.BANNER_RED);

  // --- Arched Castle Bridge spanning across the twin waterfall ---
  fillBox(voxels, startX, startZ, bridge.x0, bridge.deckY, bridge.z0, bridge.x1, bridge.deckY, bridge.z1, BlockId.STONE_BRICK);
  for (let x = bridge.x0; x <= bridge.x1; x++) {
    // Stone arch underside carving
    const mid = (bridge.x0 + bridge.x1) / 2;
    const span = (bridge.x1 - bridge.x0) / 2;
    const norm = Math.abs(x - mid) / span;
    const archBottom = bridge.deckY - Math.round((1 - norm * norm * 0.85) * 4);
    for (let y = archBottom; y < bridge.deckY; y++) {
      setV(voxels, startX, startZ, x, y, bridge.z0, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, x, y, bridge.z1, BlockId.STONE_BRICK);
    }
    if ((x - bridge.x0) % 2 === 0) {
      setV(voxels, startX, startZ, x, bridge.deckY + 1, bridge.z0, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, x, bridge.deckY + 1, bridge.z1, BlockId.STONE_BRICK);
    }
  }
}

function stampCityWallsAndGate(voxels: Uint8Array, startX: number, startZ: number): void {
  const { westX, eastX, southZ, gateXMin, gateXMax } = CITY_WALL;

  // West & East perimeter walls stepping smoothly with terrace elevation
  for (let z = -36; z <= southZ; z++) {
    const baseY = getCityTerraceY(westX + 1, z) ?? VILLAGE_GROUND_Y;
    const topY = baseY + 7;
    fillBox(voxels, startX, startZ, westX - 1, baseY - 1, z, westX + 1, topY, z, BlockId.STONE_BRICK);
    if (Math.abs(z) % 2 === 0) {
      setV(voxels, startX, startZ, westX - 1, topY + 1, z, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, westX + 1, topY + 1, z, BlockId.STONE_BRICK);
    }

    const eBase = getCityTerraceY(eastX - 1, z) ?? VILLAGE_GROUND_Y;
    const eTop = eBase + 7;
    fillBox(voxels, startX, startZ, eastX - 1, eBase - 1, z, eastX + 1, eTop, z, BlockId.STONE_BRICK);
    if (Math.abs(z) % 2 === 0) {
      setV(voxels, startX, startZ, eastX - 1, eTop + 1, z, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, eastX + 1, eTop + 1, z, BlockId.STONE_BRICK);
    }
  }

  // South fortified wall (open across river & open across Main Gatehouse archway)
  for (let x = westX; x <= eastX; x++) {
    if (isInsideStream(x, southZ, -0.5)) continue;
    if (x >= gateXMin && x <= gateXMax) continue;
    const baseY = VILLAGE_GROUND_Y;
    fillBox(voxels, startX, startZ, x, baseY - 1, southZ, x, baseY + 6, southZ + 1, BlockId.STONE_BRICK);
    if (Math.abs(x) % 2 === 0) {
      setV(voxels, startX, startZ, x, baseY + 7, southZ, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, x, baseY + 7, southZ + 1, BlockId.STONE_BRICK);
    }
  }

  // Main South Gatehouse (twin towers + open 5-block archway + raised iron portcullis!)
  if (overlapsChunk(startX, startZ, -9, 9, southZ - 2, southZ + 4)) {
    fillBox(voxels, startX, startZ, -7, VILLAGE_GROUND_Y, southZ - 1, -3, VILLAGE_GROUND_Y + 12, southZ + 3, BlockId.STONE_BRICK);
    fillBox(voxels, startX, startZ, 3, VILLAGE_GROUND_Y, southZ - 1, 7, VILLAGE_GROUND_Y + 12, southZ + 3, BlockId.STONE_BRICK);
    // Archway bridge connecting towers (leaves x=-2..2, y=15..20 completely clear!)
    fillBox(voxels, startX, startZ, -2, VILLAGE_GROUND_Y + 7, southZ - 1, 2, VILLAGE_GROUND_Y + 10, southZ + 3, BlockId.STONE_BRICK);
    fillBox(voxels, startX, startZ, -2, VILLAGE_GROUND_Y + 1, southZ - 1, 2, VILLAGE_GROUND_Y + 6, southZ + 3, BlockId.AIR);
    // Raised iron portcullis bars at top of archway
    for (let x = -2; x <= 2; x++) {
      setV(voxels, startX, startZ, x, VILLAGE_GROUND_Y + 6, southZ + 1, BlockId.IRON_BARS);
    }
    stampCrenellations(voxels, startX, startZ, -7, southZ - 1, -3, southZ + 3, VILLAGE_GROUND_Y + 13);
    stampCrenellations(voxels, startX, startZ, 3, southZ - 1, 7, southZ + 3, VILLAGE_GROUND_Y + 13);
  }

  // 6 corner & mid watchtowers
  for (const wt of WATCHTOWERS) {
    if (!overlapsChunk(startX, startZ, wt.x, wt.x + wt.w - 1, wt.z, wt.z + wt.d - 1)) continue;
    fillBox(voxels, startX, startZ, wt.x, wt.baseY - 1, wt.z, wt.x + wt.w - 1, wt.topY, wt.z + wt.d - 1, BlockId.STONE_BRICK);
    stampCrenellations(voxels, startX, startZ, wt.x, wt.z, wt.x + wt.w - 1, wt.z + wt.d - 1, wt.topY + 1);
  }
}

function stampTownHall(voxels: Uint8Array, startX: number, startZ: number): void {
  const th = TOWN_HALL;
  const x0 = th.x;
  const x1 = th.x + th.w - 1;
  const z0 = th.z;
  const z1 = th.z + th.d - 1;
  const f1 = th.floorY;
  if (!overlapsChunk(startX, startZ, x0 - 2, x1 + 2, z0 - 2, z1 + 2)) return;

  // Stone foundation & oak floor
  fillBox(voxels, startX, startZ, x0, f1 - 2, z0, x1, f1 - 1, z1, BlockId.STONE_BRICK);
  fillBox(voxels, startX, startZ, x0, f1, z0, x1, f1, z1, BlockId.OAK_PLANK);
  // Hollow interior
  fillBox(voxels, startX, startZ, x0 + 1, f1 + 1, z0 + 1, x1 - 1, f1 + 8, z1 - 1, BlockId.AIR);

  // Outer grand stone-brick walls with white-framed windows
  for (let y = f1 + 1; y <= f1 + 7; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1;
        if (!edge) continue;
        const win = (y === f1 + 2 || y === f1 + 5) && ((x - x0) % 3 === 2) && (z === z0 || z === z1);
        setV(voxels, startX, startZ, x, y, z, win ? BlockId.WINDOW_GLASS : BlockId.STONE_BRICK);
      }
    }
  }
  // Open arched entrance doorway facing Plaza
  fillBox(voxels, startX, startZ, th.doorX - 1, f1 + 1, z1, th.doorX + 1, f1 + 3, z1, BlockId.AIR);

  // Hanging red & blue civic banners flanking doorway
  for (let by = f1 + 3; by <= f1 + 6; by++) {
    setV(voxels, startX, startZ, th.doorX - 3, by, z1 + 1, BlockId.BANNER_RED);
    setV(voxels, startX, startZ, th.doorX + 3, by, z1 + 1, BlockId.BANNER_BLUE);
  }

  // Pitched dark timber roof
  for (let step = 0; step <= 4; step++) {
    const ry = f1 + 8 + step;
    fillBox(voxels, startX, startZ, x0 - 1, ry, z0 - 1 + step, x1 + 1, ry, z0 - 1 + step, BlockId.ROOF_SLATE);
    fillBox(voxels, startX, startZ, x0 - 1, ry, z1 + 1 - step, x1 + 1, ry, z1 + 1 - step, BlockId.ROOF_SLATE);
  }

  // Central Square Clocktower rising to y = 39!
  const tx0 = -3;
  const tx1 = 1;
  const tz0 = z0 + 2;
  const tz1 = z0 + 6;
  fillBox(voxels, startX, startZ, tx0, f1 + 8, tz0, tx1, th.towerTopY - 4, tz1, BlockId.STONE_BRICK);
  // Clock faces on all 4 sides!
  const clockY = th.towerTopY - 6;
  setV(voxels, startX, startZ, -1, clockY, tz1, BlockId.CLOCK_FACE);
  setV(voxels, startX, startZ, -1, clockY, tz0, BlockId.CLOCK_FACE);
  setV(voxels, startX, startZ, tx0, clockY, tz0 + 2, BlockId.CLOCK_FACE);
  setV(voxels, startX, startZ, tx1, clockY, tz0 + 2, BlockId.CLOCK_FACE);
  // Pointed spire roof
  fillBox(voxels, startX, startZ, tx0 - 1, th.towerTopY - 3, tz0 - 1, tx1 + 1, th.towerTopY - 2, tz1 + 1, BlockId.ROOF_SLATE);
  fillBox(voxels, startX, startZ, tx0, th.towerTopY - 1, tz0, tx1, th.towerTopY, tz1, BlockId.ROOF_SLATE);
  fillBox(voxels, startX, startZ, -2, th.towerTopY + 1, tz0 + 1, 0, th.towerTopY + 2, tz1 - 1, BlockId.ROOF_SLATE);
  setV(voxels, startX, startZ, -1, th.towerTopY + 3, tz0 + 2, BlockId.BELL_GOLD);
}

function stampStaircases(voxels: Uint8Array, startX: number, startZ: number): void {
  for (const st of STAIRCASES) {
    const zMin = Math.min(st.startZ, st.endZ);
    const zMax = Math.max(st.startZ, st.endZ);
    if (!overlapsChunk(startX, startZ, st.x0 - 1, st.x1 + 1, zMin, zMax)) continue;
    const steps = st.endY - st.startY;
    for (let i = 0; i <= steps; i++) {
      const z = st.startZ - i;
      const y = st.startY + i;
      // Clear headroom above steps
      fillBox(voxels, startX, startZ, st.x0, y + 1, z, st.x1, y + 5, z, BlockId.AIR);
      // Solid stone step base down to lower terrace
      fillBox(voxels, startX, startZ, st.x0, st.startY, z, st.x1, y, z, BlockId.COBBLESTONE);
      // Balustrade rails
      setV(voxels, startX, startZ, st.x0 - 1, y + 1, z, BlockId.STONE_BRICK);
      setV(voxels, startX, startZ, st.x1 + 1, y + 1, z, BlockId.STONE_BRICK);
    }
  }
}

function stampBridge(voxels: Uint8Array, startX: number, startZ: number): void {
  for (const b of BRIDGES) {
    const half = Math.floor(b.widthZ / 2);
    if (!overlapsChunk(startX, startZ, b.startX - 1, b.endX + 1, b.centerZ - half - 1, b.centerZ + half + 1)) {
      continue;
    }

    const midX = (b.startX + b.endX) / 2;
    const span = (b.endX - b.startX) / 2;

    for (let z = b.centerZ - half; z <= b.centerZ + half; z++) {
      const edge = z === b.centerZ - half || z === b.centerZ + half;
      for (let x = b.startX; x <= b.endX; x++) {
        // Clear walking headroom
        for (let y = b.deckY + 1; y <= b.deckY + 5; y++) {
          setV(voxels, startX, startZ, x, y, z, BlockId.AIR);
        }
        // Cobblestone road deck
        setV(voxels, startX, startZ, x, b.deckY, z, edge ? BlockId.STONE_BRICK : BlockId.COBBLESTONE);

        // Carved stone arches underneath edge walls!
        const norm = Math.abs(x - midX) / span;
        const archBottom = b.deckY - Math.round(1 + (norm * norm) * 4);
        if (edge) {
          for (let y = archBottom; y < b.deckY; y++) {
            setV(voxels, startX, startZ, x, y, z, BlockId.STONE_BRICK);
          }
          // Stone piers into riverbed near ends & sides
          if (x <= b.startX + 2 || x >= b.endX - 2) {
            for (let y = WATER_LEVEL - 4; y < b.deckY; y++) {
              setV(voxels, startX, startZ, x, y, z, BlockId.STONE_BRICK);
            }
          }
          // Wooden railing & lantern posts
          if (x === b.startX || x === b.endX) {
            setV(voxels, startX, startZ, x, b.deckY + 1, z, BlockId.STONE_BRICK);
            setV(voxels, startX, startZ, x, b.deckY + 2, z, BlockId.DARK_OAK_LOG);
          } else {
            setV(voxels, startX, startZ, x, b.deckY + 1, z, BlockId.DARK_OAK_PLANK);
          }
        }
      }
    }
  }
}

function stampMarketStallsAndDocks(voxels: Uint8Array, startX: number, startZ: number): void {
  const awningMap = {
    red: BlockId.AWNING_RED,
    green: BlockId.AWNING_GREEN,
    yellow: BlockId.AWNING_YELLOW,
    blue: BlockId.AWNING_BLUE,
  };

  for (const s of MARKET_STALLS) {
    if (!overlapsChunk(startX, startZ, s.x, s.x + s.w - 1, s.z, s.z + s.d - 1)) continue;
    const awning = awningMap[s.awning];
    // Wooden counter
    fillBox(voxels, startX, startZ, s.x, s.floorY + 1, s.z, s.x + s.w - 1, s.floorY + 1, s.z + s.d - 1, BlockId.OAK_PLANK);
    // Corner posts
    for (const px of [s.x, s.x + s.w - 1]) {
      setV(voxels, startX, startZ, px, s.floorY + 2, s.z, BlockId.DARK_OAK_LOG);
      setV(voxels, startX, startZ, px, s.floorY + 2, s.z + s.d - 1, BlockId.DARK_OAK_LOG);
    }
    // Colorful striped awning canopy
    fillBox(voxels, startX, startZ, s.x, s.floorY + 3, s.z, s.x + s.w - 1, s.floorY + 3, s.z + s.d - 1, awning);
  }

  // Wooden harbor docks along the wide river
  for (const d of DOCKS) {
    if (!overlapsChunk(startX, startZ, d.x0, d.x1, d.z0, d.z1)) continue;
    fillBox(voxels, startX, startZ, d.x0, d.deckY, d.z0, d.x1, d.deckY, d.z1, BlockId.OAK_PLANK);
    for (let z = d.z0; z <= d.z1; z += 4) {
      for (const px of [d.x0, d.x1]) {
        fillBox(voxels, startX, startZ, px, WATER_LEVEL - 4, z, px, d.deckY, z, BlockId.DARK_OAK_LOG);
      }
    }
  }
}

function stampFarmsAndBarn(voxels: Uint8Array, startX: number, startZ: number): void {
  // Golden wheat fields outside west & east walls
  for (const f of FARMS) {
    if (!overlapsChunk(startX, startZ, f.x0, f.x1, f.z0, f.z1)) continue;
    for (let z = f.z0; z <= f.z1; z++) {
      for (let x = f.x0; x <= f.x1; x++) {
        setV(voxels, startX, startZ, x, f.y, z, BlockId.DIRT);
        setV(voxels, startX, startZ, x, f.y + 1, z, BlockId.WHEAT_CROP);
      }
    }
  }

  // Red barn on west farm hill
  const b = RED_BARN;
  if (overlapsChunk(startX, startZ, b.x0 - 1, b.x0 + b.w, b.z0 - 1, b.z0 + b.d)) {
    fillBox(voxels, startX, startZ, b.x0, b.floorY, b.z0, b.x0 + b.w - 1, b.floorY, b.z0 + b.d - 1, BlockId.OAK_PLANK);
    for (let y = b.floorY + 1; y <= b.floorY + 5; y++) {
      for (let z = b.z0; z <= b.z0 + b.d - 1; z++) {
        for (let x = b.x0; x <= b.x0 + b.w - 1; x++) {
          const edge = x === b.x0 || x === b.x0 + b.w - 1 || z === b.z0 || z === b.z0 + b.d - 1;
          if (!edge) continue;
          setV(voxels, startX, startZ, x, y, z, BlockId.RED_BARN);
        }
      }
    }
    fillBox(voxels, startX, startZ, b.x0 + 3, b.floorY + 1, b.z0 + b.d - 1, b.x0 + 5, b.floorY + 3, b.z0 + b.d - 1, BlockId.AIR);
    for (let step = 0; step <= 4; step++) {
      fillBox(voxels, startX, startZ, b.x0 - 1, b.floorY + 6 + step, b.z0 - 1 + step, b.x0 + b.w, b.floorY + 6 + step, b.z0 + b.d - step, BlockId.ROOF_SLATE);
    }
  }

  // Stone tower bases for the 2 spinning windmills (rotating wooden sails animated in PropsManager)
  for (const wm of WINDMILLS) {
    if (!overlapsChunk(startX, startZ, wm.x - 3, wm.x + 3, wm.z - 3, wm.z + 3)) continue;
    fillBox(voxels, startX, startZ, wm.x - 2, wm.baseY, wm.z - 2, wm.x + 2, wm.baseY + 4, wm.z + 2, BlockId.COBBLESTONE);
    fillBox(voxels, startX, startZ, wm.x - 1, wm.baseY + 5, wm.z - 1, wm.x + 1, wm.baseY + wm.height, wm.z + 1, BlockId.PLASTER);
    fillBox(voxels, startX, startZ, wm.x - 2, wm.baseY + wm.height + 1, wm.z - 2, wm.x + 2, wm.baseY + wm.height + 1, wm.z + 2, BlockId.DARK_OAK_PLANK);
    fillBox(voxels, startX, startZ, wm.x - 1, wm.baseY + wm.height + 2, wm.z - 1, wm.x + 1, wm.baseY + wm.height + 3, wm.z + 1, BlockId.ROOF_SLATE);
  }
}

function stampHouse(voxels: Uint8Array, startX: number, startZ: number, h: HouseDef): void {
  if (!overlapsChunk(startX, startZ, h.x - 2, h.x + h.w + 1, h.z - 2, h.z + h.d + 1)) return;

  const x0 = h.x;
  const x1 = h.x + h.w - 1;
  const z0 = h.z;
  const z1 = h.z + h.d - 1;
  const f1 = h.floorY;
  const f2 = f1 + 4;
  const roofBase = f2 + 4;
  const isAlongX = h.facing === 'N' || h.facing === 'S';

  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      setV(voxels, startX, startZ, x, f1 - 2, z, BlockId.COBBLESTONE);
      setV(voxels, startX, startZ, x, f1 - 1, z, BlockId.COBBLESTONE);
      setV(voxels, startX, startZ, x, f1, z, BlockId.OAK_PLANK);
      for (let y = f1 + 1; y < roofBase + 5; y++) {
        setV(voxels, startX, startZ, x, y, z, BlockId.AIR);
      }
      if (x > x0 && x < x1 && z > z0 && z < z1) {
        setV(voxels, startX, startZ, x, f2, z, BlockId.OAK_PLANK);
      }
    }
  }

  // Interior wooden stairs
  const stairZ = h.facing === 'S' ? z0 + 1 : z1 - 1;
  const stairStartX = x0 + 2;
  for (let s = 0; s < 4; s++) {
    const sx = stairStartX + s;
    if (sx < x1) {
      setV(voxels, startX, startZ, sx, f1 + 1 + s, stairZ, BlockId.OAK_PLANK);
      setV(voxels, startX, startZ, sx, f2, stairZ, s === 3 ? BlockId.OAK_PLANK : BlockId.AIR);
      if (s < 3) setV(voxels, startX, startZ, sx, f2 + 1, stairZ, BlockId.AIR);
    }
  }

  // Half-timbered walls
  for (let y = f1 + 1; y <= roofBase - 1; y++) {
    const isBeamRow = y === f2 || y === roofBase - 1;
    const isUpperFloor = y > f2;

    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const onXWall = x === x0 || x === x1;
        const onZWall = z === z0 || z === z1;
        if (!onXWall && !onZWall) continue;
        const isCorner = onXWall && onZWall;
        const isTimberPost =
          isCorner ||
          (onZWall && (x - x0 === 4 || x1 - x === 4) && h.w >= 9) ||
          (onXWall && z - z0 === 3 && h.d >= 7);

        let block: BlockId;
        if (isCorner || isBeamRow || isTimberPost) {
          block = BlockId.DARK_OAK_LOG;
        } else if (isUpperFloor) {
          block = BlockId.PLASTER;
        } else {
          block =
            y === f1 + 1
              ? hash2D(x, z, 31) > 0.65
                ? BlockId.MOSSY_COBBLE
                : BlockId.COBBLESTONE
              : BlockId.PLASTER;
        }

        const isWindowHeight = y === f1 + 2 || y === f2 + 2;
        if (isWindowHeight && !isCorner && !isTimberPost && !isBeamRow) {
          const midZ = Math.floor((z0 + z1) / 2);
          const midX = Math.floor((x0 + x1) / 2);
          const winOnZ = onZWall && (x === x0 + 2 || x === x1 - 2 || (isUpperFloor && x === midX));
          const winOnX = onXWall && (z === z0 + 2 || z === z1 - 2 || (isUpperFloor && z === midZ));
          if (winOnZ || winOnX) block = BlockId.WINDOW_GLASS;
        }
        setV(voxels, startX, startZ, x, y, z, block);
      }
    }
  }

  // Open 1x2 front doorway
  setV(voxels, startX, startZ, h.doorX, f1 + 1, h.doorZ, BlockId.AIR);
  setV(voxels, startX, startZ, h.doorX, f1 + 2, h.doorZ, BlockId.AIR);

  // Pitched mossy chestnut roof with 1-block overhang
  const span = isAlongX ? h.d : h.w;
  const maxStep = Math.floor(span / 2) + 1;
  for (let step = 0; step <= maxStep; step++) {
    const ry = roofBase + step;
    if (isAlongX) {
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        const za = z0 - 1 + step;
        const zb = z1 + 1 - step;
        if (za > zb) continue;
        const pick = (rx: number, rz: number): BlockId => {
          const r = hash2D(rx, rz, 713);
          if (step === 0 || step === maxStep) return BlockId.DARK_OAK_PLANK;
          if (r < h.roofMoss * 0.35) return BlockId.MOSS;
          if (r < h.roofMoss * 0.78) return BlockId.MOSSY_ROOF;
          return BlockId.ROOF_SLATE;
        };
        setV(voxels, startX, startZ, x, ry, za, pick(x, za));
        if (zb !== za) setV(voxels, startX, startZ, x, ry, zb, pick(x, zb));
        if (x === x0 || x === x1) {
          for (let gz = za + 1; gz < zb; gz++) {
            const gableMat =
              gz === Math.floor((z0 + z1) / 2) && step < maxStep - 1
                ? BlockId.WINDOW_GLASS
                : BlockId.PLASTER;
            setV(voxels, startX, startZ, x, ry, gz, gableMat);
          }
        }
      }
    } else {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        const xa = x0 - 1 + step;
        const xb = x1 + 1 - step;
        if (xa > xb) continue;
        const pick = (rx: number, rz: number): BlockId => {
          const r = hash2D(rx, rz, 719);
          if (step === 0 || step === maxStep) return BlockId.DARK_OAK_PLANK;
          if (r < h.roofMoss * 0.35) return BlockId.MOSS;
          if (r < h.roofMoss * 0.78) return BlockId.MOSSY_ROOF;
          return BlockId.ROOF_SLATE;
        };
        setV(voxels, startX, startZ, xa, ry, z, pick(xa, z));
        if (xb !== xa) setV(voxels, startX, startZ, xb, ry, z, pick(xb, z));
        if (z === z0 || z === z1) {
          for (let gx = xa + 1; gx < xb; gx++) {
            const gableMat =
              gx === Math.floor((x0 + x1) / 2) && step < maxStep - 1
                ? BlockId.WINDOW_GLASS
                : BlockId.PLASTER;
            setV(voxels, startX, startZ, gx, ry, z, gableMat);
          }
        }
      }
    }
  }

  if (h.hasChimney) {
    const chX = isAlongX ? x1 - 1 : x0 + 1;
    const chZ = z0 + 1;
    for (let y = f2; y <= roofBase + maxStep + 2; y++) {
      setV(voxels, startX, startZ, chX, y, chZ, BlockId.CHIMNEY_STONE);
    }
  }
}

function stampBellFrame(voxels: Uint8Array, startX: number, startZ: number): void {
  const bx = BELL_POS.x;
  const bz = BELL_POS.z;
  const by = VILLAGE_GROUND_Y;
  fillBox(voxels, startX, startZ, bx - 1, by + 1, bz - 1, bx + 1, by + 1, bz + 1, BlockId.STONE_BRICK);
  for (let y = by + 2; y <= by + 4; y++) {
    setV(voxels, startX, startZ, bx - 1, y, bz, BlockId.STONE_BRICK);
    setV(voxels, startX, startZ, bx + 1, y, bz, BlockId.STONE_BRICK);
  }
  fillBox(voxels, startX, startZ, bx - 2, by + 5, bz, bx + 2, by + 5, bz, BlockId.DARK_OAK_LOG);
}

export function sampleWorldBlock(wx: number, wy: number, wz: number, seed: number): BlockId {
  if (wy < 0) return BlockId.STONE;
  if (wy >= CHUNK_HEIGHT) return BlockId.AIR;

  if (isInsideStream(wx, wz)) {
    const bedY = getStreamBedY(wx, wz);
    if (wy > WATER_LEVEL) return BlockId.AIR;
    if (wy > bedY) return BlockId.WATER;
    if (wy === bedY) return BlockId.SAND;
    return BlockId.STONE;
  }

  const h = sampleBaseHeight(wx, wz, seed);
  if (wy > h) return wy <= WATER_LEVEL ? BlockId.WATER : BlockId.AIR;
  if (wy === h) {
    if (wy <= WATER_LEVEL) return BlockId.SAND;
    if (wz <= -38 && wy >= 30) return hash2D(wx, wz, 223) > 0.68 ? BlockId.MOSS : BlockId.STONE;
    return BlockId.GRASS;
  }
  if (wy >= h - 3) return wz <= -38 && wy >= 30 ? BlockId.STONE : BlockId.DIRT;
  return BlockId.STONE;
}

export function generateChunkData(
  cx: number,
  cz: number,
  seed: number,
  overrides?: Array<[number, number]>,
): { voxels: Uint8Array; trees: TreeAnchor[] } {
  const voxels = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const trees: TreeAnchor[] = [];
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = startZ + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = startX + lx;
      if (!isInOldTownCore(wx, wz)) continue;
      const inStream = isInsideStream(wx, wz);
      const terraceY = getCityTerraceY(wx, wz);
      const h = inStream ? getStreamBedY(wx, wz) : sampleBaseHeight(wx, wz, seed);
      const inPlaza = Math.hypot(wx - PLAZA_CENTER_X, wz - PLAZA_CENTER_Z) <= PLAZA_RADIUS;
      const onPath = isOnVillagePath(wx, wz);
      const cliffRock = wz <= -38 || (h >= 30 && wz < -30);
      const retainWall =
        terraceY !== null &&
        !inStream &&
        (wz === -10 || wz === -25 || wz === -38);

      const topY = Math.max(h, WATER_LEVEL);
      for (let ly = 0; ly <= topY; ly++) {
        if (ly > h) {
          voxels[localIndex(lx, ly, lz)] = BlockId.WATER;
          continue;
        }
        if (retainWall && ly >= h - 6) {
          voxels[localIndex(lx, ly, lz)] = BlockId.STONE_BRICK;
        } else if (ly === h) {
          if (inStream || ly <= WATER_LEVEL) {
            voxels[localIndex(lx, ly, lz)] = BlockId.SAND;
          } else if (inPlaza && ly === VILLAGE_GROUND_Y) {
            const r = hash2D(wx, wz, 409);
            voxels[localIndex(lx, ly, lz)] =
              r > 0.72 ? BlockId.MOSSY_COBBLE : r > 0.25 ? BlockId.COBBLESTONE : BlockId.STONE_BRICK;
          } else if (onPath && terraceY !== null) {
            const r = hash2D(wx, wz, 503);
            voxels[localIndex(lx, ly, lz)] =
              r > 0.5 ? BlockId.COBBLESTONE : r > 0.2 ? BlockId.STONE_BRICK : BlockId.PATH_DIRT;
          } else if (cliffRock) {
            const r = hash2D(wx, wz, 223);
            voxels[localIndex(lx, ly, lz)] =
              r > 0.76 ? BlockId.MOSS : r > 0.52 ? BlockId.MOSSY_COBBLE : BlockId.STONE;
          } else {
            voxels[localIndex(lx, ly, lz)] = BlockId.GRASS;
          }
        } else if (ly >= h - 3) {
          voxels[localIndex(lx, ly, lz)] = cliffRock ? BlockId.STONE : BlockId.DIRT;
        } else {
          // Underground caves (kept safely below y=9 and >=5 blocks beneath city surface!)
          const maxCaveY = Math.min(h - 5, 9);
          if (ly >= 2 && ly <= maxCaveY && !inStream) {
            const cn1 = fbm2D(wx * 0.085, wz * 0.085 + ly * 0.23, seed + 911, 2);
            const cn2 = Math.abs(Math.sin(wx * 0.07 + ly * 0.55) * Math.cos(wz * 0.07 - ly * 0.4));
            if (cn1 > 0.69 && cn2 > 0.26) {
              voxels[localIndex(lx, ly, lz)] = BlockId.AIR;
              continue;
            }
          }

          // Deterministic underground ore veins & gravel pockets
          const oh = hash2D(wx + ly * 19, wz - ly * 37, seed + 1301);
          if (ly >= 2 && ly <= 8 && oh > 0.991) {
            voxels[localIndex(lx, ly, lz)] = BlockId.DIAMOND_ORE;
          } else if (ly >= 2 && ly <= 14 && oh > 0.980) {
            voxels[localIndex(lx, ly, lz)] = BlockId.GOLD_ORE;
          } else if (ly >= 2 && ly <= 28 && oh > 0.955) {
            voxels[localIndex(lx, ly, lz)] = BlockId.IRON_ORE;
          } else if (ly >= 2 && ly <= 42 && oh > 0.922) {
            voxels[localIndex(lx, ly, lz)] = BlockId.COAL_ORE;
          } else if (ly >= 2 && ly <= 12 && oh < 0.032) {
            voxels[localIndex(lx, ly, lz)] = BlockId.GRAVEL;
          } else {
            voxels[localIndex(lx, ly, lz)] = BlockId.STONE;
          }
        }
      }
    }
  }

  stampTwinWaterfall(voxels, startX, startZ);
  stampUpperCastle(voxels, startX, startZ);
  stampCityWallsAndGate(voxels, startX, startZ);
  stampTownHall(voxels, startX, startZ);
  stampStaircases(voxels, startX, startZ);
  stampBridge(voxels, startX, startZ);
  stampMarketStallsAndDocks(voxels, startX, startZ);
  stampFarmsAndBarn(voxels, startX, startZ);
  stampBellFrame(voxels, startX, startZ);
  for (const house of HOUSES) {
    stampHouse(voxels, startX, startZ, house);
  }

  // Starter functional village stations on clear open cobbles (west-south plaza, clear of stalls/carts/E2E)
  setV(voxels, startX, startZ, -7, VILLAGE_GROUND_Y + 1, 9, BlockId.CRAFTING_TABLE);
  setV(voxels, startX, startZ, -7, VILLAGE_GROUND_Y + 2, 9, BlockId.TORCH_BLOCK);
  setV(voxels, startX, startZ, -6, VILLAGE_GROUND_Y + 1, 9, BlockId.FURNACE);
  setV(voxels, startX, startZ, -5, VILLAGE_GROUND_Y + 1, 9, BlockId.CHEST);
  setV(voxels, startX, startZ, -4, VILLAGE_GROUND_Y + 1, 9, BlockId.ENCHANT_TABLE);
  setV(voxels, startX, startZ, -3, VILLAGE_GROUND_Y + 1, 9, BlockId.BED_BLOCK);

  // Sentinel conifers framing the walls & mountain ridges
  for (const st of SENTINEL_TREES) {
    if (st.x >= startX && st.x < startX + CHUNK_SIZE && st.z >= startZ && st.z < startZ + CHUNK_SIZE) {
      const hy = sampleBaseHeight(st.x, st.z, seed);
      trees.push({
        x: st.x + 0.5,
        y: hy + 1,
        z: st.z + 0.5,
        height: st.height,
        radius: 1.0,
        seed: st.seed,
      });
    }
  }

  // Dense outer conifer forest surrounding the walled city & mountains
  const spacing = 8;
  for (let gz = Math.floor(startZ / spacing) * spacing; gz < startZ + CHUNK_SIZE; gz += spacing) {
    for (let gx = Math.floor(startX / spacing) * spacing; gx < startX + CHUNK_SIZE; gx += spacing) {
      const jx = Math.floor((hash2D(gx, gz, seed + 17) - 0.5) * 5);
      const jz = Math.floor((hash2D(gx, gz, seed + 31) - 0.5) * 5);
      const wx = gx + jx;
      const wz = gz + jz;
      if (wx < startX || wx >= startX + CHUNK_SIZE || wz < startZ || wz >= startZ + CHUNK_SIZE) continue;
      if (!isInOldTownCore(wx, wz)) continue;
      if (isVillageExclusionZone(wx, wz)) continue;
      if (hash2D(wx, wz, seed + 99) < 0.25) continue;

      const hy = sampleBaseHeight(wx, wz, seed);
      if (hy <= WATER_LEVEL + 1 || hy >= CHUNK_HEIGHT - 24) continue;

      trees.push({
        x: wx + 0.5,
        y: hy + 1,
        z: wz + 0.5,
        height: 18 + Math.floor(hash2D(wx, wz, seed + 131) * 14),
        radius: 1.0,
        seed: hash2D(wx, wz, seed + 211),
      });
    }
  }

  // Seamless South Gate Boulevard connector linking Old Town Main Gatehouse to Downtown Vice Avenue
  for (let z = 27; z <= 31; z++) {
    for (let x = -4; x <= 3; x++) {
      const isSide = x === -4 || x === 3;
      const isStripe = x === -1 && z % 2 === 0;
      setV(
        voxels,
        startX,
        startZ,
        x,
        VILLAGE_GROUND_Y,
        z,
        isSide ? BlockId.SIDEWALK : isStripe ? BlockId.ROAD_STRIPE : BlockId.ASPHALT,
      );
    }
  }

  // Infinite GTA-6-style procedural Megacity surrounding Historic Old Town
  stampMetroChunk(voxels, trees, startX, startZ, seed);

  if (overrides) {
    for (const [idx, id] of overrides) {
      if (idx >= 0 && idx < voxels.length) {
        voxels[idx] = id;
      }
    }
  }

  return { voxels, trees };
}
