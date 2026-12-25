import { CHUNK_HEIGHT, CHUNK_SIZE, VILLAGE_GROUND_Y, WATER_LEVEL } from '../config';
import type { TreeAnchor } from '../types';
import { BlockId } from './blocks';
import { fbm2D, hash2D } from './noise';

export const METRO_GROUND_Y = VILLAGE_GROUND_Y; // 14 — zero-step seamless link from Old Town gate!
export const METRO_CELL = 32; // 32x32 infinite grid: 8-block avenues + 24x24 buildable parcels
export const METRO_ROAD_WIDTH = 8;

// ---------------------------------------------------------------------------
// GTA-6 / Vice City inspired 100x Megacity geography (2,073,600 m² authored region)
// Cell layout: cell c spans [c*32-4 .. c*32+27] (8-block avenue + 24x24 parcel).
// ---------------------------------------------------------------------------
export const MEGA_CELL_MIN_X = -22;
export const MEGA_CELL_MAX_X = 22;
export const MEGA_CELL_MIN_Z = 1;
export const MEGA_CELL_MAX_Z = 45;
export const MEGA_MIN_X = MEGA_CELL_MIN_X * METRO_CELL - 4; // -708
export const MEGA_MAX_X = MEGA_CELL_MAX_X * METRO_CELL + 27; // 731
export const MEGA_MIN_Z = MEGA_CELL_MIN_Z * METRO_CELL - 4; // 28
export const MEGA_MAX_Z = MEGA_CELL_MAX_Z * METRO_CELL + 27; // 1467
export const MEGA_WIDTH = 1440;
export const MEGA_DEPTH = 1440;
export const MEGA_AREA = MEGA_WIDTH * MEGA_DEPTH;

export const VICE_BAY_X0 = 284; // cellX 9
export const VICE_BAY_X1 = 539; // cellX 16
export const VICE_BEACH_X0 = 540; // cellX 17
export const VICE_BEACH_X1 = 731; // cellX 22
export const VICE_OCEAN_X0 = 732; // cellX 23+
export const VICE_BEACH_CELL_X0 = 17;
export const VICE_BEACH_CELL_X1 = 22;
export const VICE_BEACH_SAND_X0 = 708;
export const VICE_KEYS_Z0 = 1280;

// Vice Coast Highway (N-S) centred on the x=256 grid avenue: 16-wide corridor x 248..263
export const COAST_HWY_X0 = 248;
export const COAST_HWY_X1 = 263;
export const COAST_HWY_CENTER = 255.5;
// Leonida Turnpike (E-W) over the z=896 grid avenue, crossing the bay as a long bridge
export const TURNPIKE_Z0 = 888;
export const TURNPIKE_Z1 = 903;
export const TURNPIKE_CENTER = 895.5;
// Vice Beach Causeways / Bay Bridges (E-W), aligned to grid avenues at z multiples of 32
export const CAUSEWAY_CENTERS = [64, 384, 640, 1216] as const;
export const BAY_BRIDGE_X0 = 280;
export const BAY_BRIDGE_X1 = 543;
// Ocean pier + Ferris wheel platform on the east beach
export const PIER_WALK_X0 = 708;
export const PIER_WALK_X1 = 757;
export const PIER_WALK_Z0 = 120;
export const PIER_WALK_Z1 = 135;
export const PIER_PLATFORM_X0 = 758;
export const PIER_PLATFORM_X1 = 787;
export const PIER_PLATFORM_Z0 = 104;
export const PIER_PLATFORM_Z1 = 151;
export const FERRIS_CENTER = { x: 774, y: 28.5, z: 128 };
export const FERRIS_RADIUS = 10.5;
// Vice Port (south-east mainland + two concrete bay wharves)
export const PORT_CELL_X0 = 3;
export const PORT_CELL_X1 = 8;
export const PORT_CELL_Z0 = 25;
export const PORT_CELL_Z1 = 34;
export const PORT_MIN_X = PORT_CELL_X0 * METRO_CELL - 4; // 92
export const PORT_MAX_X = PORT_CELL_X1 * METRO_CELL + 27; // 283
export const PORT_MIN_Z = PORT_CELL_Z0 * METRO_CELL - 4; // 796
export const PORT_MAX_Z = PORT_CELL_Z1 * METRO_CELL + 27; // 1115
export const PORT_WHARF_X0 = 284;
export const PORT_WHARF_X1 = 335;
export const PORT_WHARF_1 = { z0: 992, z1: 1039 };
export const PORT_WHARF_2 = { z0: 1048, z1: 1095 };
// Escobar-inspired international airport (north-west mainland)
export const AIRPORT_CELL_X0 = -15;
export const AIRPORT_CELL_X1 = -9;
export const AIRPORT_CELL_Z0 = 19;
export const AIRPORT_CELL_Z1 = 26;
export const AIRPORT_MIN_X = AIRPORT_CELL_X0 * METRO_CELL - 4; // -484
export const AIRPORT_MAX_X = AIRPORT_CELL_X1 * METRO_CELL + 27; // -261
export const AIRPORT_MIN_Z = AIRPORT_CELL_Z0 * METRO_CELL - 4; // 604
export const AIRPORT_MAX_Z = AIRPORT_CELL_Z1 * METRO_CELL + 27; // 859
export const AIRPORT_RUNWAY = { x0: -476, x1: -269, z0: 740, z1: 757 };
// Emerald Central Park (east of airport)
export const CENTRAL_PARK_CELL_X0 = -8;
export const CENTRAL_PARK_CELL_X1 = -3;
export const CENTRAL_PARK_CELL_Z0 = 19;
export const CENTRAL_PARK_CELL_Z1 = 23;
// Vice Spire landmark parcel (cell 0,2 — directly south of the Downtown fast-travel stop)
export const VICE_SPIRE_CELL = { cx: 0, cz: 2 };
export const VICE_SPIRE_POS = { x: 16, z: 82 };
export const BAY_BED_Y = 8;
export const METRO_SEAWALL_TOP_Y = METRO_GROUND_Y + 1; // surface blocks live at y=14 -> top y=15

export type MetroDistrict =
  | 'old_town'
  | 'downtown'
  | 'neon_strip'
  | 'midtown'
  | 'park'
  | 'marina'
  | 'westside'
  | 'vice_beach'
  | 'vice_keys'
  | 'vice_port'
  | 'vice_airport'
  | 'vice_bay'
  | 'vice_ocean'
  | 'vice_coast_highway'
  | 'leonida_turnpike'
  | 'vice_causeway';

export function isInOldTownCore(wx: number, wz: number): boolean {
  return wx >= -62 && wx <= 68 && wz >= -62 && wz <= 31;
}

export function isMegaCityRegion(wx: number, wz: number): boolean {
  return wx >= MEGA_MIN_X && wx <= MEGA_MAX_X && wz >= MEGA_MIN_Z && wz <= MEGA_MAX_Z;
}

function posMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function cellOf(v: number): number {
  return Math.floor((v + 4) / METRO_CELL);
}

export function isVicePortZoneCell(cellX: number, cellZ: number): boolean {
  return (
    cellX >= PORT_CELL_X0 &&
    cellX <= PORT_CELL_X1 &&
    cellZ >= PORT_CELL_Z0 &&
    cellZ <= PORT_CELL_Z1
  );
}

export function isAirportCell(cellX: number, cellZ: number): boolean {
  return (
    cellX >= AIRPORT_CELL_X0 &&
    cellX <= AIRPORT_CELL_X1 &&
    cellZ >= AIRPORT_CELL_Z0 &&
    cellZ <= AIRPORT_CELL_Z1
  );
}

export function isCentralParkCell(cellX: number, cellZ: number): boolean {
  return (
    cellX >= CENTRAL_PARK_CELL_X0 &&
    cellX <= CENTRAL_PARK_CELL_X1 &&
    cellZ >= CENTRAL_PARK_CELL_Z0 &&
    cellZ <= CENTRAL_PARK_CELL_Z1
  );
}

export function isOnCoastHighway(wx: number, wz: number): boolean {
  return (
    wx >= COAST_HWY_X0 &&
    wx <= COAST_HWY_X1 &&
    wz >= MEGA_MIN_Z &&
    wz <= MEGA_MAX_Z
  );
}

export function isOnTurnpike(wx: number, wz: number): boolean {
  return (
    wx >= MEGA_MIN_X &&
    wx <= MEGA_MAX_X &&
    wz >= TURNPIKE_Z0 &&
    wz <= TURNPIKE_Z1
  );
}

export function getCausewayCenterAt(wz: number): number | null {
  for (const c of CAUSEWAY_CENTERS) {
    if (wz >= c - 8 && wz <= c + 7) return c;
  }
  return null;
}

export function isBayCauseway(wx: number, wz: number): boolean {
  if (wx < BAY_BRIDGE_X0 || wx > BAY_BRIDGE_X1) return false;
  return getCausewayCenterAt(wz) !== null;
}

export function isPortWharfAt(wx: number, wz: number): boolean {
  if (wx < PORT_WHARF_X0 || wx > PORT_WHARF_X1) return false;
  return (
    (wz >= PORT_WHARF_1.z0 && wz <= PORT_WHARF_1.z1) ||
    (wz >= PORT_WHARF_2.z0 && wz <= PORT_WHARF_2.z1)
  );
}

export function isViceBeachPierAt(wx: number, wz: number): boolean {
  const walk =
    wx >= PIER_WALK_X0 &&
    wx <= PIER_WALK_X1 &&
    wz >= PIER_WALK_Z0 &&
    wz <= PIER_WALK_Z1;
  const platform =
    wx >= PIER_PLATFORM_X0 &&
    wx <= PIER_PLATFORM_X1 &&
    wz >= PIER_PLATFORM_Z0 &&
    wz <= PIER_PLATFORM_Z1;
  return walk || platform;
}

export function isAirportZone(wx: number, wz: number): boolean {
  return wx >= AIRPORT_MIN_X && wx <= AIRPORT_MAX_X && wz >= AIRPORT_MIN_Z && wz <= AIRPORT_MAX_Z;
}

/** True when this column is open water (not bridge, pier, or wharf deck). */
export function isWaterDistrict(wx: number, wz: number): boolean {
  if (wx >= VICE_BAY_X0 && wx <= VICE_BAY_X1) {
    if (isPortWharfAt(wx, wz)) return false;
    if (isOnTurnpike(wx, wz)) return false;
    if (isBayCauseway(wx, wz)) return false;
    return true;
  }
  if (wx >= VICE_OCEAN_X0) {
    return !isViceBeachPierAt(wx, wz);
  }
  return false;
}

export function getMetroDistrict(wx: number, wz: number, seed = 42197): MetroDistrict {
  if (isInOldTownCore(wx, wz)) return 'old_town';

  // Everything south/east of the Old Town core boundary follows authored coastal geography.
  if (wz >= MEGA_MIN_Z) {
    if (isViceBeachPierAt(wx, wz)) return 'vice_beach';
    if (isOnCoastHighway(wx, wz)) return 'vice_coast_highway';
    if (isOnTurnpike(wx, wz)) return 'leonida_turnpike';
    if (isBayCauseway(wx, wz)) return 'vice_causeway';
    if (isPortWharfAt(wx, wz)) return 'vice_port';
    if (wx >= VICE_BAY_X0 && wx <= VICE_BAY_X1) return 'vice_bay';
    if (wx >= VICE_OCEAN_X0) return 'vice_ocean';
    if (wx >= VICE_BEACH_X0 && wx <= VICE_BEACH_X1) {
      return wz >= VICE_KEYS_Z0 ? 'vice_keys' : 'vice_beach';
    }

    // Mainland authored regions
    const cellX = cellOf(wx);
    const cellZ = cellOf(wz);
    if (isAirportCell(cellX, cellZ)) return 'vice_airport';
    if (isCentralParkCell(cellX, cellZ)) return 'park';
    if (isVicePortZoneCell(cellX, cellZ)) return 'vice_port';

    // Iconic showcase districts directly south of Main South Gatehouse
    if (wz >= 32 && wz <= 140 && Math.abs(wx) <= 96) {
      if (wx >= -32 && wx <= 36) return 'downtown';
      if (wx < -32) return 'neon_strip';
      return wz <= 88 ? 'midtown' : 'marina';
    }

    // Vice Westside (west of the showcase)
    if (wx < -96) {
      if (wz < 608) {
        if (cellX < -17 && cellZ >= 8 && cellZ <= 17 && hash2D(cellX, cellZ, seed + 811) > 0.86) {
          return 'park';
        }
        const h = hash2D(cellX, cellZ, seed + 709);
        return h > 0.72 ? 'midtown' : 'westside';
      }
      // West of airport & beyond
      if (wx < -484) {
        if (hash2D(cellX, cellZ, seed + 811) > 0.9) return 'park';
        return hash2D(cellX, cellZ, seed + 709) > 0.76 ? 'midtown' : 'westside';
      }
      // South of airport / park
      if (wz > 864) {
        const macro = fbm2D(cellX * 0.11, cellZ * 0.11, seed + 404, 2);
        if (macro > 0.55) return 'downtown';
        if (cellZ >= 33 && hash2D(cellX, cellZ, seed + 811) > 0.9) return 'park';
        return macro > 0.42 ? 'midtown' : 'westside';
      }
      if (wz > 763) {
        return 'midtown';
      }
      return 'park';
    }

    // Central / east mainland (x -96..283)
    if (wx <= 96) {
      if (wz <= 480) return 'downtown';
      if (wz <= 960) return 'midtown';
      if (wz <= 1312) return 'downtown';
      return 'midtown';
    }

    // East waterfront / port surroundings (x 97..283)
    if (wz < 512) return 'downtown';
    if (wz < 800) return 'midtown';
    // vice_port zone already returned above; south of the port return Midtown
    if (wz > PORT_MAX_Z) {
      if (cellZ >= 37 && hash2D(cellX, cellZ, seed + 811) > 0.93) return 'park';
      return 'midtown';
    }
  }

  // Coastal waters & the barrier island continue north beyond the authored latitude
  if (wx >= VICE_OCEAN_X0) return 'vice_ocean';
  if (wx >= VICE_BAY_X0 && wx <= VICE_BAY_X1) return 'vice_bay';
  if (wx >= VICE_BEACH_X0 && wx <= VICE_BEACH_X1) return 'vice_beach';

  // Outside the authored megacity: legacy infinite procedural districts
  const cellX = Math.floor((wx + 4) / METRO_CELL);
  const cellZ = Math.floor((wz + 4) / METRO_CELL);
  const macro = fbm2D(cellX * 0.16, cellZ * 0.16, seed + 404, 2);
  const h = hash2D(cellX, cellZ, seed + 709);
  if (macro > 0.63) return 'downtown';
  if (macro > 0.51) return h > 0.45 ? 'neon_strip' : 'downtown';
  if (macro > 0.36) return h > 0.18 ? 'midtown' : 'park';
  if (macro > 0.24) return h > 0.5 ? 'park' : 'marina';
  return 'westside';
}

export function getMetroDistrictLabel(d: MetroDistrict): string {
  switch (d) {
    case 'old_town': return 'Historic Old Town';
    case 'downtown': return 'Downtown Vice Skyline';
    case 'neon_strip': return 'Vice Neon Strip';
    case 'midtown': return 'Midtown District';
    case 'park': return 'Emerald Metro Park';
    case 'marina': return 'Vice Canal Marina';
    case 'westside': return 'Vice Westside';
    case 'vice_beach': return 'Vice Beach — Ocean Drive';
    case 'vice_keys': return 'Coral Keys';
    case 'vice_port': return 'Vice Port Terminal';
    case 'vice_airport': return 'Vice International Airport';
    case 'vice_bay': return 'Vice Bay';
    case 'vice_ocean': return 'Atlantic Ocean';
    case 'vice_coast_highway': return 'Vice Coast Highway';
    case 'leonida_turnpike': return 'Leonida Turnpike';
    case 'vice_causeway': return 'Vice Beach Causeway';
  }
}

export function getDistrictMapColor(d: MetroDistrict): string {
  switch (d) {
    case 'old_town': return '#3f5f35';
    case 'downtown': return '#466178';
    case 'neon_strip': return '#6b3b64';
    case 'midtown': return '#6b5347';
    case 'park': return '#356b3d';
    case 'marina': return '#2e6e94';
    case 'westside': return '#5b5f7a';
    case 'vice_beach': return '#d8a98c';
    case 'vice_keys': return '#c7b07a';
    case 'vice_port': return '#5d6470';
    case 'vice_airport': return '#747b8c';
    case 'vice_bay': return '#1f6f9c';
    case 'vice_ocean': return '#155a86';
    case 'vice_coast_highway': return '#e0a93b';
    case 'leonida_turnpike': return '#d9773b';
    case 'vice_causeway': return '#f4d06f';
  }
}

export function isMetroRoad(wx: number, wz: number): {
  onRoad: boolean;
  isSidewalk: boolean;
  isStripe: boolean;
  isIntersection: boolean;
  axis: 'x' | 'z' | 'both' | 'none';
} {
  const mx = posMod(wx + 4, METRO_CELL);
  const mz = posMod(wz + 4, METRO_CELL);
  const inXBand = mx < METRO_ROAD_WIDTH;
  const inZBand = mz < METRO_ROAD_WIDTH;

  if (!inXBand && !inZBand) {
    return { onRoad: false, isSidewalk: false, isStripe: false, isIntersection: false, axis: 'none' };
  }
  const isXSide = mx === 0 || mx === 7;
  const isZSide = mz === 0 || mz === 7;

  if (inXBand && inZBand) {
    const onCrosswalk =
      ((mx === 1 || mx === 6) && mz % 2 === 1 && mz >= 1 && mz <= 6) ||
      ((mz === 1 || mz === 6) && mx % 2 === 1 && mx >= 1 && mx <= 6);
    const cornerSide = isXSide && isZSide;
    return { onRoad: !cornerSide, isSidewalk: cornerSide, isStripe: onCrosswalk, isIntersection: true, axis: 'both' };
  }

  if (inXBand) {
    const dashed = posMod(wz, 5) < 3;
    return { onRoad: !isXSide, isSidewalk: isXSide, isStripe: !isXSide && mx === 3 && dashed, isIntersection: false, axis: 'z' };
  }

  const dashed = posMod(wx, 5) < 3;
  return { onRoad: !isZSide, isSidewalk: isZSide, isStripe: !isZSide && mz === 3 && dashed, isIntersection: false, axis: 'x' };
}

export function sampleMetroHeight(wx: number, wz: number): number {
  if (isWaterDistrict(wx, wz)) return BAY_BED_Y;
  return METRO_GROUND_Y;
}

// ---------------------------------------------------------------------------
// Low-level voxel helpers
// ---------------------------------------------------------------------------
function lIdx(lx: number, ly: number, lz: number): number {
  return (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

function setMV(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  wx: number,
  wy: number,
  wz: number,
  id: BlockId,
): void {
  if (isInOldTownCore(wx, wz)) return;
  const lx = wx - startX;
  const lz = wz - startZ;
  if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
  if (wy < 0 || wy >= CHUNK_HEIGHT) return;
  voxels[lIdx(lx, wy, lz)] = id;
}

function fillMBox(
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
  if (x1 < startX || x0 >= startX + CHUNK_SIZE || z1 < startZ || z0 >= startZ + CHUNK_SIZE) return;
  const cx0 = Math.max(startX, x0);
  const cx1 = Math.min(startX + CHUNK_SIZE - 1, x1);
  const cz0 = Math.max(startZ, z0);
  const cz1 = Math.min(startZ + CHUNK_SIZE - 1, z1);
  const cy0 = Math.max(0, y0);
  const cy1 = Math.min(CHUNK_HEIGHT - 1, y1);
  for (let y = cy0; y <= cy1; y++) {
    for (let z = cz0; z <= cz1; z++) {
      for (let x = cx0; x <= cx1; x++) {
        if (isInOldTownCore(x, z)) continue;
        voxels[lIdx(x - startX, y, z - startZ)] = id;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Corridor road surfaces
// ---------------------------------------------------------------------------
function coastHighwaySurface(wx: number, wz: number): BlockId {
  const i = wx - COAST_HWY_X0; // 0..15
  if (i === 0 || i === 15) return BlockId.SIDEWALK;
  if (i === 7 || i === 8) return BlockId.ROAD_STRIPE; // double yellow median
  if (i === 3 || i === 12) return posMod(wz, 8) < 4 ? BlockId.ROAD_STRIPE : BlockId.ASPHALT;
  return BlockId.ASPHALT;
}

function turnpikeSurface(wx: number, wz: number): BlockId {
  const j = wz - TURNPIKE_Z0; // 0..15
  if (j === 0 || j === 15) return BlockId.SIDEWALK;
  if (j === 7 || j === 8) return BlockId.ROAD_STRIPE;
  if (j === 3 || j === 12) return posMod(wx, 8) < 4 ? BlockId.ROAD_STRIPE : BlockId.ASPHALT;
  return BlockId.ASPHALT;
}

function causewaySurface(wx: number, wz: number, center: number): BlockId {
  const j = wz - (center - 8); // 0..15
  if (j === 0 || j === 3 || j === 4 || j === 11 || j === 12 || j === 15) return BlockId.SIDEWALK;
  if ((j >= 1 && j <= 2) || (j >= 13 && j <= 14)) return BlockId.GRASS; // palm-lined median strips
  // Avenue band j=4..11: sidewalk rows 4/11, asphalt 5..10, dashed stripe j=7
  if (j === 7) return posMod(wx, 5) < 3 ? BlockId.ROAD_STRIPE : BlockId.ASPHALT;
  return BlockId.ASPHALT;
}

function portWharfSurface(wx: number, wz: number): BlockId {
  // Main wharf 1: z 992..1039, wharf 2: z 1048..1095, x 284..335
  if (wz >= PORT_WHARF_1.z0 && wz <= PORT_WHARF_1.z1) {
    // Keep the z=1024 avenue running cleanly onto the wharf
    if (wz >= 1020 && wz <= 1027) {
      if (wz === 1020 || wz === 1027) return BlockId.SIDEWALK;
      if (wz === 1024 && posMod(wx, 5) < 3) return BlockId.ROAD_STRIPE;
      return BlockId.ASPHALT;
    }
    if (wx >= 288 && wx <= 319 && wz >= 1000 && wz <= 1016) return BlockId.SIDEWALK;
    return BlockId.SIDEWALK;
  }
  // Wharf 2: central painted truck lane
  if (wz === 1068 || wz === 1075) return BlockId.ROAD_STRIPE;
  if (wz >= 1069 && wz <= 1074) return BlockId.ASPHALT;
  return BlockId.SIDEWALK;
}

function beachSandTopY(wx: number): number {
  if (wx >= 730) return 12;
  if (wx >= 726) return 13;
  return 14;
}

// ---------------------------------------------------------------------------
// Airport surface + terminal landmarks
// ---------------------------------------------------------------------------
function airportSurface(wx: number, wz: number): BlockId | null {
  const r = AIRPORT_RUNWAY;
  // Causeway boulevard z=632..647 crossing the airport precinct
  if (wz >= 632 && wz <= 647) {
    if (wz <= 636 || wz >= 643) return BlockId.SIDEWALK;
    if (wz === 637 || wz === 642) return BlockId.SIDEWALK;
    if (wz === 639 && posMod(wx, 5) < 3) return BlockId.ROAD_STRIPE;
    return BlockId.ASPHALT;
  }
  // Runway 09/27
  if (wx >= r.x0 && wx <= r.x1 && wz >= r.z0 && wz <= r.z1) {
    if (wz === r.z0 || wz === r.z1) return BlockId.ROAD_STRIPE;
    const nearEnd = wx <= r.x0 + 10 || wx >= r.x1 - 10;
    if (nearEnd) {
      const rel = Math.min(wx - r.x0, r.x1 - wx);
      if (rel <= 9 && (wz - r.z0) % 2 === 0 && wz >= r.z0 + 2 && wz <= r.z1 - 2) {
        return BlockId.ROAD_STRIPE;
      }
    }
    if (wz === 748 || wz === 749) return posMod(wx, 10) < 6 ? BlockId.ROAD_STRIPE : BlockId.ASPHALT;
    return BlockId.ASPHALT;
  }
  // Taxiway z=708..719
  if (wx >= -460 && wx <= -278 && wz >= 708 && wz <= 719) {
    if (wz === 708 || wz === 719) return BlockId.ROAD_STRIPE;
    if ((wz === 713 || wz === 714) && posMod(wx, 8) < 4) return BlockId.ROAD_STRIPE;
    return BlockId.ASPHALT;
  }
  // Taxiway connectors
  if (wz >= 720 && wz <= 739) {
    if ((wx >= -456 && wx <= -449) || (wx >= -298 && wx <= -291)) {
      if (wx === -456 || wx === -449 || wx === -298 || wx === -291) return BlockId.ASPHALT;
      return posMod(wz, 8) < 4 ? BlockId.ROAD_STRIPE : BlockId.ASPHALT;
    }
  }
  // Concrete apron
  if (wx >= -444 && wx <= -280 && wz >= 652 && wz <= 700) {
    if (wz === 676) return BlockId.ROAD_STRIPE;
    return BlockId.SIDEWALK;
  }
  // Terminal plaza
  if (wx >= -424 && wx <= -292 && wz >= 604 && wz <= 631) return BlockId.SIDEWALK;
  // West parking lot
  if (wx >= -478 && wx <= -430 && wz >= 650 && wz <= 700) {
    if (wz % 8 === 2 && wx > -474 && wx < -434) return BlockId.ROAD_STRIPE;
    return BlockId.ASPHALT;
  }
  // Perimeter service road
  if (wx >= -483 && wx <= -262 && (wz === 850 || wz === 851)) return BlockId.ASPHALT;
  return null;
}

function stampAirportStructures(voxels: Uint8Array, startX: number, startZ: number): void {
  const x0 = -414;
  const x1 = -304;
  const z0 = 608;
  const z1 = 628;
  const baseY = METRO_GROUND_Y;
  const topY = baseY + 9;
  if (!(x1 + 2 < startX || x0 - 2 >= startX + CHUNK_SIZE || z1 + 2 < startZ || z0 - 2 >= startZ + CHUNK_SIZE)) {
    // Terminal floor + shell (enterable glass concourse)
    fillMBox(voxels, startX, startZ, x0, baseY, z0, x1, baseY, z1, BlockId.SIDEWALK);
    fillMBox(voxels, startX, startZ, x0, baseY + 1, z0, x1, topY - 1, z1, BlockId.AIR);
    for (let y = baseY + 1; y <= topY - 1; y++) {
      for (let x = x0; x <= x1; x++) {
        const pier = (x - x0) % 9 === 0 || x === x1;
        for (const z of [z0, z1]) {
          setMV(voxels, startX, startZ, x, y, z, pier ? BlockId.CONCRETE_MODERN : BlockId.GLASS_CURTAIN);
        }
        if (y === baseY + 5 || y === baseY + 8) {
          setMV(voxels, startX, startZ, x, y, z0, y === baseY + 8 && pier ? BlockId.CONCRETE_MODERN : BlockId.CONCRETE_MODERN);
          setMV(voxels, startX, startZ, x, y, z1, BlockId.CONCRETE_MODERN);
        }
      }
      for (let z = z0; z <= z1; z++) {
        const pier = (z - z0) % 7 === 0 || z === z1;
        setMV(voxels, startX, startZ, x0, y, z, pier ? BlockId.CONCRETE_MODERN : BlockId.GLASS_CURTAIN);
        setMV(voxels, startX, startZ, x1, y, z, pier ? BlockId.CONCRETE_MODERN : BlockId.GLASS_CURTAIN);
      }
    }
    // Overhanging roof + neon roofline
    fillMBox(voxels, startX, startZ, x0 - 2, topY, z0 - 2, x1 + 2, topY, z1 + 2, BlockId.CONCRETE_MODERN);
    fillMBox(voxels, startX, startZ, x0 - 2, topY + 1, z1 + 1, x1 + 2, topY + 1, z1 + 2, BlockId.NEON_CYAN);
    fillMBox(voxels, startX, startZ, x0 - 2, topY + 1, z0 - 1, x1 + 2, topY + 1, z0, BlockId.NEON_CYAN);
    // Curbside canopies over the south drop-off entrance
    fillMBox(voxels, startX, startZ, x0 + 6, baseY + 4, z1 + 1, x1 - 6, baseY + 4, z1 + 4, BlockId.AWNING_BLUE);
    // Wide glass doors (south & north)
    const doors = [-390, -375, -360, -345, -330];
    for (const dx of doors) {
      fillMBox(voxels, startX, startZ, dx - 2, baseY + 1, z1, dx + 2, baseY + 4, z1, BlockId.AIR);
      fillMBox(voxels, startX, startZ, dx - 2, baseY + 1, z0, dx + 2, baseY + 4, z0, BlockId.AIR);
    }
    // Warm concourse ceiling lights
    for (let x = x0 + 6; x <= x1 - 6; x += 9) {
      fillMBox(voxels, startX, startZ, x, topY - 1, z0 + 5, x + 1, topY - 1, z1 - 5, BlockId.LANTERN_BLOCK);
    }
    // Rooftop neon sign pylon
    fillMBox(voxels, startX, startZ, -366, topY + 1, 614, -350, topY + 3, 622, BlockId.CONCRETE_MODERN);
    fillMBox(voxels, startX, startZ, -368, topY + 4, 614, -348, topY + 4, 615, BlockId.NEON_CYAN);
    fillMBox(voxels, startX, startZ, -368, topY + 4, 621, -348, topY + 4, 622, BlockId.NEON_PINK);
  }

  // Air traffic control tower beside the terminal
  const tx = -295;
  const tz = 610;
  const cabTop = 62;
  if (!(tx + 8 < startX || tx - 2 >= startX + CHUNK_SIZE || tz + 10 < startZ || tz - 2 >= startZ + CHUNK_SIZE)) {
    // Shaft
    fillMBox(voxels, startX, startZ, tx + 2, baseY, tz + 2, tx + 5, 56, tz + 3 + 4, BlockId.CONCRETE_MODERN);
    for (let y = baseY + 6; y <= 54; y += 9) {
      fillMBox(voxels, startX, startZ, tx + 1, y, tz + 1, tx + 6, y, tz + 6, BlockId.BRICK_URBAN);
      fillMBox(voxels, startX, startZ, tx + 2, y, tz + 2, tx + 5, y, tz + 5, BlockId.CONCRETE_MODERN);
    }
    // Observation cab
    fillMBox(voxels, startX, startZ, tx - 2, 56, tz - 2, tx + 9, 56, tz + 9, BlockId.CONCRETE_MODERN);
    fillMBox(voxels, startX, startZ, tx - 1, 57, tz - 1, tx + 8, 61, tz + 8, BlockId.AIR);
    for (let y = 57; y <= 61; y++) {
      for (let x = tx - 1; x <= tx + 8; x++) {
        for (const z of [tz - 1, tz + 8]) {
          const corner = x === tx - 1 || x === tx + 8;
          setMV(voxels, startX, startZ, x, y, z, corner ? BlockId.CONCRETE_MODERN : BlockId.GLASS_CURTAIN);
        }
      }
      for (let z = tz - 1; z <= tz + 8; z++) {
        for (const x of [tx - 1, tx + 8]) {
          const corner = z === tz - 1 || z === tz + 8;
          setMV(voxels, startX, startZ, x, y, z, corner ? BlockId.CONCRETE_MODERN : BlockId.GLASS_CURTAIN);
        }
      }
    }
    fillMBox(voxels, startX, startZ, tx - 2, cabTop, tz - 2, tx + 9, cabTop, tz + 9, BlockId.CONCRETE_MODERN);
    fillMBox(voxels, startX, startZ, tx, 63, tz + 2, tx + 7, 64, tz + 5, BlockId.IRON_BARS);
    for (let y = 65; y <= 71; y++) {
      setMV(voxels, startX, startZ, tx + 3, y, tz + 3, BlockId.IRON_BARS);
      setMV(voxels, startX, startZ, tx + 4, y, tz + 4, BlockId.IRON_BARS);
    }
    fillMBox(voxels, startX, startZ, tx + 2, 71, tz + 2, tx + 5, 72, tz + 5, BlockId.NEON_PINK);
    setMV(voxels, startX, startZ, tx + 3, 73, tz + 3, BlockId.NEON_CYAN);
    setMV(voxels, startX, startZ, tx + 4, 73, tz + 4, BlockId.NEON_CYAN);
  }
}

// ---------------------------------------------------------------------------
// Parcel trimming + skyscraper stamping
// ---------------------------------------------------------------------------
function parcelBounds(cellX: number, cellZ: number): { x0: number; z0: number; x1: number; z1: number } {
  let x0 = cellX * METRO_CELL + 4;
  let x1 = x0 + 23;
  let z0 = cellZ * METRO_CELL + 4;
  let z1 = z0 + 23;

  // Vice Coast Highway cuts through cells 7 & 8 across authored rows
  if (cellZ >= MEGA_CELL_MIN_Z && cellZ <= MEGA_CELL_MAX_Z) {
    if (cellX === 7) x1 = Math.min(x1, COAST_HWY_X0 - 1);
    if (cellX === 8) x0 = Math.max(x0, COAST_HWY_X1 + 1);
  }
  // Leonida Turnpike cuts through cell rows 27 & 28
  if (cellX >= MEGA_CELL_MIN_X && cellX <= MEGA_CELL_MAX_X) {
    if (cellZ === 27) z1 = Math.min(z1, TURNPIKE_Z0 - 1);
    if (cellZ === 28) z0 = Math.max(z0, TURNPIKE_Z1 + 1);
  }
  // Palm-lined causeway setbacks on adjacent parcels (both sides of each causeway)
  for (const c of CAUSEWAY_CENTERS) {
    const cz = c / METRO_CELL;
    if (cellZ === cz - 1) z1 = Math.min(z1, c - 9);
    if (cellZ === cz) z0 = Math.max(z0, c + 8);
  }
  return { x0, z0, x1, z1 };
}

function stampSkyscraper(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  x0: number,
  z0: number,
  w: number,
  d: number,
  height: number,
  neon: BlockId,
  accent: BlockId,
  roofBlock: BlockId = BlockId.CONCRETE_MODERN,
): void {
  const x1 = x0 + w - 1;
  const z1 = z0 + d - 1;
  const baseY = METRO_GROUND_Y;
  const topY = Math.min(CHUNK_HEIGHT - 6, baseY + height);
  if (x1 < startX || x0 >= startX + CHUNK_SIZE || z1 < startZ || z0 >= startZ + CHUNK_SIZE) return;

  for (let y = baseY + 1; y <= topY; y++) {
    const isBand = (y - baseY) % 4 === 0;
    const isMidNeon = y === baseY + Math.floor(height * 0.45);
    const isCrownNeon = y === topY - 1 || y === topY;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1;
        if (!edge) continue;
        const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
        const pier = x % 3 === 0 || z % 3 === 0;
        if (isCrownNeon) {
          setMV(voxels, startX, startZ, x, y, z, y === topY ? accent : neon);
        } else if (isMidNeon && !corner) {
          setMV(voxels, startX, startZ, x, y, z, neon);
        } else if (corner || isBand || pier) {
          setMV(voxels, startX, startZ, x, y, z, accent);
        } else {
          setMV(voxels, startX, startZ, x, y, z, BlockId.GLASS_CURTAIN);
        }
      }
    }
  }

  // Enterable ground-floor lobby, floor and doorway facing north/south
  fillMBox(voxels, startX, startZ, x0 + 1, baseY, z0 + 1, x1 - 1, baseY, z1 - 1, BlockId.SIDEWALK);
  fillMBox(voxels, startX, startZ, x0 + 1, baseY + 1, z0 + 1, x1 - 1, baseY + 4, z1 - 1, BlockId.AIR);
  // Upper shell interior clearance keeps the tower hollow for lighter meshing
  const doorX = Math.floor((x0 + x1) / 2);
  fillMBox(voxels, startX, startZ, doorX - 1, baseY + 1, z0, doorX + 1, baseY + 3, z0, BlockId.AIR);
  fillMBox(voxels, startX, startZ, doorX - 1, baseY + 1, z1, doorX + 1, baseY + 3, z1, BlockId.AIR);
  // Side doors when the footprint is wide enough for corner shops
  if (w >= 10 && d >= 10) {
    const doorZ = Math.floor((z0 + z1) / 2);
    fillMBox(voxels, startX, startZ, x0, baseY + 1, doorZ - 1, x0, baseY + 3, doorZ + 1, BlockId.AIR);
    fillMBox(voxels, startX, startZ, x1, baseY + 1, doorZ - 1, x1, baseY + 3, doorZ + 1, BlockId.AIR);
  }
  setMV(voxels, startX, startZ, doorX, baseY + 4, Math.floor((z0 + z1) / 2), BlockId.LANTERN_BLOCK);
  // Lobby ceiling / terrace floor above the lobby (a solid slab at baseY+5)
  fillMBox(voxels, startX, startZ, x0 + 1, baseY + 5, z0 + 1, x1 - 1, baseY + 5, z1 - 1, roofBlock);

  // Flat roof slab + glowing helipad on wide roofs
  fillMBox(voxels, startX, startZ, x0, topY, z0, x1, topY, z1, roofBlock);
  const cx = Math.floor((x0 + x1) / 2);
  const cz = Math.floor((z0 + z1) / 2);
  if (w >= 9 && d >= 9) {
    fillMBox(voxels, startX, startZ, cx - 2, topY, cz - 2, cx + 2, topY, cz + 2, BlockId.ASPHALT);
    setMV(voxels, startX, startZ, cx - 1, topY, cz - 1, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx - 1, topY, cz, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx - 1, topY, cz + 1, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx, topY, cz, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx + 1, topY, cz - 1, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx + 1, topY, cz, BlockId.ROAD_STRIPE);
    setMV(voxels, startX, startZ, cx + 1, topY, cz + 1, BlockId.ROAD_STRIPE);
  }
  // Upper setback spire on tall downtown towers
  if (height >= 36 && w >= 12 && d >= 12 && topY + 10 < CHUNK_HEIGHT - 2) {
    fillMBox(voxels, startX, startZ, x0 + 3, topY + 1, z0 + 3, x1 - 3, topY + 7, z1 - 3, BlockId.GLASS_CURTAIN);
    fillMBox(voxels, startX, startZ, x0 + 3, topY + 8, z0 + 3, x1 - 3, topY + 8, z1 - 3, neon);
    for (let y = topY + 9; y <= topY + 12; y++) {
      setMV(voxels, startX, startZ, cx, y, cz, BlockId.IRON_BARS);
    }
    setMV(voxels, startX, startZ, cx, topY + 13, cz, neon === BlockId.NEON_CYAN ? BlockId.NEON_PINK : BlockId.NEON_CYAN);
  }
}

// ---------------------------------------------------------------------------
// Vice Spire (signature supertall landmark)
// ---------------------------------------------------------------------------
function stampViceSpire(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
): void {
  const px0 = VICE_SPIRE_CELL.cx * METRO_CELL + 4; // 4
  const px1 = px0 + 23; // 27
  const pz0 = VICE_SPIRE_CELL.cz * METRO_CELL + 8; // trimmed parcel starts 72
  const pz1 = pz0 + 19; // 91
  if (px1 < startX || px0 >= startX + CHUNK_SIZE || pz1 < startZ || pz0 >= startZ + CHUNK_SIZE) return;

  const baseY = METRO_GROUND_Y;
  fillMBox(voxels, startX, startZ, px0, baseY, pz0, px1, baseY, pz1, BlockId.SIDEWALK);

  // Tier 1: grand art-deco podium (x 6..25, z 74..89), height 20
  const t1x0 = 6;
  const t1x1 = 25;
  const t1z0 = 74;
  const t1z1 = 89;
  const t1Top = baseY + 20;
  fillMBox(voxels, startX, startZ, t1x0 + 1, baseY + 1, t1z0 + 1, t1x1 - 1, t1Top - 6, t1z1 - 1, BlockId.AIR);
  for (let y = baseY + 1; y <= t1Top; y++) {
    for (let z = t1z0; z <= t1z1; z++) {
      for (let x = t1x0; x <= t1x1; x++) {
        const edge = x === t1x0 || x === t1x1 || z === t1z0 || z === t1z1;
        if (!edge) continue;
        const corner = (x === t1x0 || x === t1x1) && (z === t1z0 || z === t1z1);
        const band = (y - baseY) % 5 === 0;
        const winCol = ((x + z * 3) % 4 === 1) && !corner;
        let id = BlockId.PLASTER;
        if (band) id = BlockId.CONCRETE_MODERN;
        else if (corner) id = BlockId.CONCRETE_MODERN;
        else if (winCol) id = BlockId.GLASS_CURTAIN;
        setMV(voxels, startX, startZ, x, y, z, id);
      }
    }
  }
  // Lobby + stacked plinth slab
  fillMBox(voxels, startX, startZ, t1x0 + 1, baseY, t1z0 + 1, t1x1 - 1, baseY, t1z1 - 1, BlockId.SIDEWALK);
  fillMBox(voxels, startX, startZ, t1x0 + 1, baseY + 1, t1z0 + 1, t1x1 - 1, baseY + 4, t1z1 - 1, BlockId.AIR);
  fillMBox(voxels, startX, startZ, 14, baseY + 1, t1z1, 17, baseY + 4, t1z1, BlockId.AIR);
  fillMBox(voxels, startX, startZ, 14, baseY + 1, t1z0, 17, baseY + 4, t1z0, BlockId.AIR);
  fillMBox(voxels, startX, startZ, t1x0, baseY + 1, 80, t1x0, baseY + 4, 83, BlockId.AIR);
  fillMBox(voxels, startX, startZ, t1x1, baseY + 1, 80, t1x1, baseY + 4, 83, BlockId.AIR);
  // Pink neon vertical corner fins
  for (const [fx, fz] of [[t1x0, t1z0], [t1x1, t1z0], [t1x0, t1z1], [t1x1, t1z1]] as const) {
    for (let y = baseY + 5; y <= t1Top - 1; y++) {
      if ((y - baseY) % 5 !== 0) setMV(voxels, startX, startZ, fx, y, fz, BlockId.NEON_PINK);
    }
  }
  fillMBox(voxels, startX, startZ, t1x0, t1Top, t1z0, t1x1, t1Top, t1z1, BlockId.CONCRETE_MODERN);
  setMV(voxels, startX, startZ, 15, baseY + 5, 82, BlockId.LANTERN_BLOCK);
  setMV(voxels, startX, startZ, 16, baseY + 5, 82, BlockId.LANTERN_BLOCK);

  // Tier 2: glass shaft x 9..22, z 76..87, up to baseY+44
  const t2x0 = 9;
  const t2x1 = 22;
  const t2z0 = 76;
  const t2z1 = 87;
  const t2Top = baseY + 44;
  for (let y = t1Top + 1; y <= t2Top; y++) {
    for (let z = t2z0; z <= t2z1; z++) {
      for (let x = t2x0; x <= t2x1; x++) {
        const edge = x === t2x0 || x === t2x1 || z === t2z0 || z === t2z1;
        if (!edge) continue;
        const corner = (x === t2x0 || x === t2x1) && (z === t2z0 || z === t2z1);
        const pier = (x - t2x0) % 4 === 0 || (z - t2z0) % 4 === 0;
        const band = (y - t1Top) % 6 === 0;
        let id: BlockId = BlockId.GLASS_CURTAIN;
        if (corner) id = BlockId.CONCRETE_MODERN;
        else if (band) id = y === t1Top + 18 ? BlockId.NEON_CYAN : BlockId.CONCRETE_MODERN;
        else if (pier && y < t1Top + 17) id = BlockId.CONCRETE_MODERN;
        setMV(voxels, startX, startZ, x, y, z, id);
      }
    }
  }
  fillMBox(voxels, startX, startZ, t2x0, t2Top, t2z0, t2x1, t2Top, t2z1, BlockId.CONCRETE_MODERN);

  // Tier 3: stepped art-deco crown x 12..19, z 78..85, up to baseY+62
  const t3x0 = 12;
  const t3x1 = 19;
  const t3z0 = 78;
  const t3z1 = 85;
  const t3Top = baseY + 62;
  for (let y = t2Top + 1; y <= t3Top; y++) {
    for (let z = t3z0; z <= t3z1; z++) {
      for (let x = t3x0; x <= t3x1; x++) {
        const edge = x === t3x0 || x === t3x1 || z === t3z0 || z === t3z1;
        if (!edge) continue;
        const corner = (x === t3x0 || x === t3x1) && (z === t3z0 || z === t3z1);
        let id: BlockId = BlockId.PLASTER;
        if (corner) id = BlockId.CONCRETE_MODERN;
        else if ((y - t2Top) % 4 === 0) id = BlockId.CONCRETE_MODERN;
        else if ((x + z) % 3 === 0 && y < t3Top - 5) id = BlockId.GLASS_CURTAIN;
        else if (y >= t3Top - 3 && !corner) id = BlockId.NEON_CYAN;
        setMV(voxels, startX, startZ, x, y, z, id);
      }
    }
  }
  fillMBox(voxels, startX, startZ, t3x0, t3Top, t3z0, t3x1, t3Top, t3z1, BlockId.CONCRETE_MODERN);

  // Tier 4: needle fin & beacon up to y=88
  const fx0 = 14;
  const fx1 = 17;
  const fz0 = 80;
  const fz1 = 83;
  for (let y = t3Top + 1; y <= t3Top + 8; y++) {
    for (let z = fz0; z <= fz1; z++) {
      for (let x = fx0; x <= fx1; x++) {
        const edge = x === fx0 || x === fx1 || z === fz0 || z === fz1;
        if (!edge) continue;
        const id = y === t3Top + 6 ? BlockId.NEON_PINK : y === t3Top + 7 ? BlockId.NEON_CYAN : BlockId.GLASS_CURTAIN;
        setMV(voxels, startX, startZ, x, y, z, id);
      }
    }
  }
  fillMBox(voxels, startX, startZ, fx0, t3Top + 8, fz0, fx1, t3Top + 8, fz1, BlockId.CONCRETE_MODERN);
  setMV(voxels, startX, startZ, 15, t3Top + 9, 81, BlockId.IRON_BARS);
  setMV(voxels, startX, startZ, 16, t3Top + 9, 82, BlockId.IRON_BARS);
  setMV(voxels, startX, startZ, 15, t3Top + 10, 81, BlockId.IRON_BARS);
  setMV(voxels, startX, startZ, 16, t3Top + 10, 82, BlockId.IRON_BARS);
  setMV(voxels, startX, startZ, 15, t3Top + 11, 81, BlockId.NEON_PINK);
  setMV(voxels, startX, startZ, 16, t3Top + 11, 82, BlockId.NEON_PINK);
  // Sculpture plinth in the forecourt
  fillMBox(voxels, startX, startZ, 14, baseY + 1, 72, 17, baseY + 2, 72, BlockId.STONE_BRICK);
  setMV(voxels, startX, startZ, 15, baseY + 3, 72, BlockId.NEON_CYAN);
  setMV(voxels, startX, startZ, 16, baseY + 3, 72, BlockId.NEON_PINK);
}

// ---------------------------------------------------------------------------
// Pier decking, Central Park & surface classification
// ---------------------------------------------------------------------------
export const PARK_POND_CELL = { cx: -5, cz: 21 } as const;
export const PARK_POND_CENTER = { x: -144.5, z: 687.5 } as const;
export const PARK_POND_RX = 7.6;
export const PARK_POND_RZ = 7.6;

export function isParkPondColumn(wx: number, wz: number): boolean {
  const dx = (wx - PARK_POND_CENTER.x) / PARK_POND_RX;
  const dz = (wz - PARK_POND_CENTER.z) / PARK_POND_RZ;
  return dx * dx + dz * dz <= 1;
}

function pierSurface(wx: number, wz: number): BlockId {
  // Main wooden walkway
  if (wx <= PIER_WALK_X1 && wz >= PIER_WALK_Z0 && wz <= PIER_WALK_Z1) {
    if (wz === PIER_WALK_Z0 || wz === PIER_WALK_Z1) return BlockId.DARK_OAK_PLANK;
    if (wx % 6 === 0) return BlockId.DARK_OAK_PLANK;
    return BlockId.OAK_PLANK;
  }
  // Wide ocean platform
  if (
    wz === PIER_PLATFORM_Z0 ||
    wz === PIER_PLATFORM_Z1 ||
    wx === PIER_PLATFORM_X0 ||
    wx === PIER_PLATFORM_X1
  ) {
    return BlockId.DARK_OAK_PLANK;
  }
  if (wx % 8 === 0 || wz % 8 === 0) return BlockId.DARK_OAK_PLANK;
  return BlockId.OAK_PLANK;
}

function centralParkSurface(wx: number, wz: number, cellX: number, cellZ: number): BlockId {
  const px = wx - (cellX * METRO_CELL + 4) - 11.5;
  const pz = wz - (cellZ * METRO_CELL + 4) - 11.5;
  if (cellX === PARK_POND_CELL.cx && cellZ === PARK_POND_CELL.cz) {
    const d = Math.hypot(wx - PARK_POND_CENTER.x, wz - PARK_POND_CENTER.z);
    if (d <= 9.3) return BlockId.SAND;
    if (Math.abs(px) <= 1.0 || Math.abs(pz) <= 1.0) return BlockId.PATH_DIRT;
    return BlockId.GRASS;
  }
  const dc = Math.hypot(px, pz);
  if (dc <= 3.7) return BlockId.SIDEWALK;
  if (Math.abs(px) <= 0.9 || Math.abs(pz) <= 0.9) return BlockId.PATH_DIRT;
  return BlockId.GRASS;
}

function parkFountainWanted(cellX: number, cellZ: number, seed: number): boolean {
  if (cellX === PARK_POND_CELL.cx && cellZ === PARK_POND_CELL.cz) return false;
  return hash2D(cellX, cellZ, seed + 4241) > 0.52;
}

/**
 * Elevated decks supported on piers instead of solid columns:
 * bay causeway spans, the Leonida Turnpike bay crossing, and the ocean pier.
 */
export function isOverWaterDeckColumn(wx: number, wz: number): boolean {
  if (wx >= VICE_BAY_X0 && wx <= VICE_BAY_X1) {
    if (isBayCauseway(wx, wz)) return true;
    if (isOnTurnpike(wx, wz)) return true;
  }
  if (wx >= VICE_OCEAN_X0 && isViceBeachPierAt(wx, wz)) return true;
  return false;
}

function landSurfaceAt(
  wx: number,
  wz: number,
  cellX: number,
  cellZ: number,
): { topY: number; surf: BlockId } {
  const baseY = METRO_GROUND_Y;
  const inMegaZ = wz >= MEGA_MIN_Z && wz <= MEGA_MAX_Z;
  const inMega =
    inMegaZ &&
    cellX >= MEGA_CELL_MIN_X &&
    cellX <= MEGA_CELL_MAX_X &&
    cellZ >= MEGA_CELL_MIN_Z &&
    cellZ <= MEGA_CELL_MAX_Z;

  // 1. Port wharves (concrete quays)
  if (isPortWharfAt(wx, wz)) return { topY: baseY, surf: portWharfSurface(wx, wz) };
  // 2. Causeways crossing Vice Bay
  const cc = getCausewayCenterAt(wz);
  if (cc !== null && wx >= BAY_BRIDGE_X0 && wx <= BAY_BRIDGE_X1) {
    return { topY: baseY, surf: causewaySurface(wx, wz, cc) };
  }
  // 3. Vice Beach Pier
  if (isViceBeachPierAt(wx, wz)) return { topY: baseY, surf: pierSurface(wx, wz) };
  // 4. Vice Coast Highway
  if (isOnCoastHighway(wx, wz)) return { topY: baseY, surf: coastHighwaySurface(wx, wz) };
  // 5. Leonida Turnpike
  if (isOnTurnpike(wx, wz)) return { topY: baseY, surf: turnpikeSurface(wx, wz) };
  // 6. Beach sand strip (cellX 22 parcel columns, incl. E-W street ends)
  if (inMega && wx >= VICE_BEACH_SAND_X0 && wx <= VICE_BEACH_X1) {
    return { topY: beachSandTopY(wx), surf: BlockId.SAND };
  }
  // 7. Vice International Airport dedicated surfaces
  if (inMega && isAirportZone(wx, wz)) {
    const a = airportSurface(wx, wz);
    if (a !== null) return { topY: baseY, surf: a };
  }
  // 8. Outside the authored megacity: open green farland
  if (!inMega) return { topY: baseY, surf: BlockId.GRASS };
  // 9. Standard 32-grid avenues, sidewalks and crosswalks
  const road = isMetroRoad(wx, wz);
  if (road.onRoad) {
    return { topY: baseY, surf: road.isStripe ? BlockId.ROAD_STRIPE : BlockId.ASPHALT };
  }
  if (road.isSidewalk) return { topY: baseY, surf: BlockId.SIDEWALK };
  // 10. Palm-lined boulevard strips flanking the causeway corridors
  if (cc !== null) return { topY: baseY, surf: BlockId.GRASS };
  // 11. Emerald Central Park
  if (isCentralParkCell(cellX, cellZ)) {
    return { topY: baseY, surf: centralParkSurface(wx, wz, cellX, cellZ) };
  }
  // 12. Vice Port apron paving
  if (isVicePortZoneCell(cellX, cellZ)) return { topY: baseY, surf: BlockId.ASPHALT };
  // 13. Beach city parcels
  if (cellX >= VICE_BEACH_CELL_X0 && cellX <= VICE_BEACH_CELL_X1) {
    return { topY: baseY, surf: BlockId.SIDEWALK };
  }
  // 14. Generic mainland parcels
  return { topY: baseY, surf: BlockId.SIDEWALK };
}

// ---------------------------------------------------------------------------
// Art-deco / Miami Vice building generator (beach hotels, strip, marina, westside)
// ---------------------------------------------------------------------------
const DECO_ACCENTS: BlockId[] = [
  BlockId.AWNING_BLUE,
  BlockId.AWNING_RED,
  BlockId.AWNING_YELLOW,
  BlockId.AWNING_GREEN,
];

function stampDecoHotel(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  bx0: number,
  bz0: number,
  bx1: number,
  bz1: number,
  height: number,
  body: BlockId,
  accent: BlockId,
  neon: BlockId,
  sign: boolean,
): void {
  const baseY = METRO_GROUND_Y;
  if (bx1 - bx0 < 7 || bz1 - bz0 < 7) return;
  const topY = Math.min(CHUNK_HEIGHT - 14, baseY + height);
  if (topY <= baseY + 6) return;
  const cx = (bx0 + bx1) >> 1;
  const cz = (bz0 + bz1) >> 1;

  for (let y = baseY + 1; y <= topY; y++) {
    const fy = y - baseY;
    const ground = fy <= 4;
    const band = fy === 4 || fy === 5 || (fy > 5 && (fy - 5) % 6 === 0);
    for (let x = bx0; x <= bx1; x++) {
      const corner = x === bx0 || x === bx1;
      const along = x - bx0;
      let mat: BlockId;
      if (ground) {
        mat = corner || along % 6 === 0 ? BlockId.CONCRETE_MODERN : fy === 4 ? accent : BlockId.GLASS_CURTAIN;
      } else if (corner) {
        mat = BlockId.CONCRETE_MODERN;
      } else if (band) {
        mat = accent;
      } else {
        mat = along % 3 === 0 ? body : BlockId.GLASS_CURTAIN;
      }
      setMV(voxels, startX, startZ, x, y, bz0, mat);
      setMV(voxels, startX, startZ, x, y, bz1, mat);
    }
    for (let z = bz0 + 1; z <= bz1 - 1; z++) {
      const along = z - bz0;
      let mat: BlockId;
      if (ground) {
        mat = along % 6 === 0 ? BlockId.CONCRETE_MODERN : fy === 4 ? accent : BlockId.GLASS_CURTAIN;
      } else if (band) {
        mat = accent;
      } else {
        mat = along % 3 === 0 ? body : BlockId.GLASS_CURTAIN;
      }
      setMV(voxels, startX, startZ, bx0, y, z, mat);
      setMV(voxels, startX, startZ, bx1, y, z, mat);
    }
  }

  // Dotted neon corner fins — signature Miami art-deco glow
  for (const [fx, fz] of [[bx0, bz0], [bx1, bz0], [bx0, bz1], [bx1, bz1]] as const) {
    for (let y = baseY + 7; y <= topY - 1; y++) {
      if ((y - baseY) % 2 === 0) setMV(voxels, startX, startZ, fx, y, fz, neon);
    }
  }

  // Lobby ceiling slab + warm lights
  fillMBox(voxels, startX, startZ, bx0 + 1, baseY + 5, bz0 + 1, bx1 - 1, baseY + 5, bz1 - 1, BlockId.CONCRETE_MODERN);
  setMV(voxels, startX, startZ, cx, baseY + 4, cz, BlockId.LANTERN_BLOCK);
  setMV(voxels, startX, startZ, cx - 3, baseY + 4, cz, BlockId.LANTERN_BLOCK);
  setMV(voxels, startX, startZ, cx + 3, baseY + 4, cz, BlockId.LANTERN_BLOCK);

  // Wide glass lobby entrances on all four faces
  for (let y = baseY + 1; y <= baseY + 3; y++) {
    for (const d of [-1, 0, 1]) {
      setMV(voxels, startX, startZ, cx + d, y, bz0, BlockId.AIR);
      setMV(voxels, startX, startZ, cx + d, y, bz1, BlockId.AIR);
      setMV(voxels, startX, startZ, bx0, y, cz + d, BlockId.AIR);
      setMV(voxels, startX, startZ, bx1, y, cz + d, BlockId.AIR);
    }
  }

  // Roof slab + accent parapet
  fillMBox(voxels, startX, startZ, bx0, topY, bz0, bx1, topY, bz1, BlockId.CONCRETE_MODERN);
  for (let x = bx0; x <= bx1; x++) {
    if (Math.abs(x - cx) <= 1) continue;
    setMV(voxels, startX, startZ, x, topY + 1, bz0, accent);
    setMV(voxels, startX, startZ, x, topY + 1, bz1, accent);
  }
  for (let z = bz0 + 1; z <= bz1 - 1; z++) {
    if (Math.abs(z - cz) <= 1) continue;
    setMV(voxels, startX, startZ, bx0, topY + 1, z, accent);
    setMV(voxels, startX, startZ, bx1, topY + 1, z, accent);
  }

  // Central stepped art-deco penthouse crown
  const cw = Math.min(5, ((bx1 - bx0) >> 1) - 2);
  const cd = Math.min(4, ((bz1 - bz0) >> 1) - 2);
  if (cw >= 2 && cd >= 2 && topY + 7 < CHUNK_HEIGHT) {
    fillMBox(voxels, startX, startZ, cx - cw, topY + 1, cz - cd + 1, cx + cw, topY + 3, cz + cd - 1, body);
    fillMBox(voxels, startX, startZ, cx - cw, topY + 4, cz - cd + 1, cx + cw, topY + 4, cz + cd - 1, accent);
    setMV(voxels, startX, startZ, cx - cw, topY + 2, cz, neon);
    setMV(voxels, startX, startZ, cx + cw, topY + 2, cz, neon);
    if (cw >= 3) {
      fillMBox(voxels, startX, startZ, cx - cw + 2, topY + 5, cz - cd + 2, cx + cw - 2, topY + 5, cz + cd - 2, neon);
    }
  }

  // Rooftop neon hotel sign facing north and south
  if (sign && topY + 8 < CHUNK_HEIGHT) {
    const sw = Math.min(6, ((bx1 - bx0) >> 1) - 1);
    if (sw >= 3) {
      for (const zSign of [bz0 + 2, bz1 - 2]) {
        const sy = topY + 4;
        for (const sx of [cx - sw, cx + sw]) {
          for (let y = topY + 1; y <= topY + 3; y++) {
            setMV(voxels, startX, startZ, sx, y, zSign, BlockId.IRON_BARS);
          }
        }
        for (let x = cx - sw; x <= cx + sw; x++) {
          setMV(voxels, startX, startZ, x, sy, zSign, x === cx ? neon : accent);
          setMV(voxels, startX, startZ, x, sy + 1, zSign, x % 2 === 0 ? neon : accent);
        }
      }
    }
  }
}

function stampNeonPylon(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  px: number,
  pz: number,
  neonA: BlockId,
  neonB: BlockId,
): void {
  const baseY = METRO_GROUND_Y;
  const topY = Math.min(CHUNK_HEIGHT - 6, baseY + 28);
  fillMBox(voxels, startX, startZ, px - 1, baseY + 1, pz - 1, px + 1, baseY + 2, pz + 1, BlockId.STONE_BRICK);
  for (let y = baseY + 3; y <= topY; y++) {
    setMV(voxels, startX, startZ, px, y, pz, BlockId.CONCRETE_MODERN);
  }
  for (let y = baseY + 9; y <= topY - 2; y++) {
    const mat = (y - baseY) % 4 === 0 ? neonB : neonA;
    setMV(voxels, startX, startZ, px + 1, y, pz, mat);
    setMV(voxels, startX, startZ, px - 1, y, pz, mat);
    if ((y - baseY) % 4 === 1 || (y - baseY) % 4 === 2) {
      setMV(voxels, startX, startZ, px, y, pz + 1, mat);
      setMV(voxels, startX, startZ, px, y, pz - 1, mat);
    }
  }
  fillMBox(voxels, startX, startZ, px - 1, topY - 1, pz - 1, px + 1, topY, pz + 1, neonB);
  setMV(voxels, startX, startZ, px, topY + 1, pz, neonA);
  setMV(voxels, startX, startZ, px, topY + 2, pz, BlockId.IRON_BARS);
}

// ---------------------------------------------------------------------------
// Vice Port parcels: warehouses, container yards, fuel tank farms
// ---------------------------------------------------------------------------
const CONTAINER_BLOCKS: BlockId[] = [
  BlockId.AWNING_RED,
  BlockId.AWNING_BLUE,
  BlockId.AWNING_GREEN,
  BlockId.AWNING_YELLOW,
  BlockId.BRICK_URBAN,
  BlockId.CONCRETE_MODERN,
  BlockId.PLASTER,
];

function stampWarehouse(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  bx0: number,
  bz0: number,
  bx1: number,
  bz1: number,
  height: number,
): void {
  const baseY = METRO_GROUND_Y;
  const topY = Math.min(CHUNK_HEIGHT - 10, baseY + height);
  const cx = (bx0 + bx1) >> 1;
  const midZ = (bz0 + bz1) >> 1;
  // Walls (hollow interior for loading bays)
  for (let y = baseY + 1; y <= topY; y++) {
    const fy = y - baseY;
    for (let x = bx0; x <= bx1; x++) {
      const pier = (x - bx0) % 6 === 0 || x === bx1;
      let mat: BlockId;
      if (fy <= 4) mat = pier ? BlockId.CONCRETE_MODERN : BlockId.STONE_BRICK;
      else if (fy === 5) mat = BlockId.AWNING_BLUE;
      else if (fy === topY - baseY) mat = BlockId.CONCRETE_MODERN;
      else mat = pier ? BlockId.CONCRETE_MODERN : BlockId.BRICK_URBAN;
      setMV(voxels, startX, startZ, x, y, bz0, mat);
      setMV(voxels, startX, startZ, x, y, bz1, mat);
    }
    for (let z = bz0 + 1; z <= bz1 - 1; z++) {
      const pier = (z - bz0) % 6 === 0;
      let mat: BlockId;
      if (fy <= 4) mat = pier ? BlockId.CONCRETE_MODERN : BlockId.STONE_BRICK;
      else if (fy === 5) mat = BlockId.AWNING_BLUE;
      else if (fy === topY - baseY) mat = BlockId.CONCRETE_MODERN;
      else mat = pier ? BlockId.CONCRETE_MODERN : BlockId.BRICK_URBAN;
      setMV(voxels, startX, startZ, bx0, y, z, mat);
      setMV(voxels, startX, startZ, bx1, y, z, mat);
    }
  }
  // Clerestory windows
  for (let x = bx0 + 3; x <= bx1 - 3; x += 4) {
    for (const z of [bz0, bz1]) {
      setMV(voxels, startX, startZ, x, topY - 3, z, BlockId.GLASS_CURTAIN);
      setMV(voxels, startX, startZ, x + 1, topY - 3, z, BlockId.GLASS_CURTAIN);
    }
  }
  // Big roll-up loading doors (north & south)
  for (const z of [bz0, bz1]) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      for (let y = baseY + 1; y <= baseY + 4; y++) setMV(voxels, startX, startZ, x, y, z, BlockId.AIR);
    }
    if (bx1 - bx0 >= 18) {
      for (let x = bx0 + 3; x <= bx0 + 5; x++) {
        for (let y = baseY + 1; y <= baseY + 3; y++) setMV(voxels, startX, startZ, x, y, z, BlockId.AIR);
      }
      for (let x = bx1 - 5; x <= bx1 - 3; x++) {
        for (let y = baseY + 1; y <= baseY + 3; y++) setMV(voxels, startX, startZ, x, y, z, BlockId.AIR);
      }
    }
  }
  // Side loading door
  for (let z = midZ - 1; z <= midZ + 1; z++) {
    for (let y = baseY + 1; y <= baseY + 3; y++) setMV(voxels, startX, startZ, bx0, y, z, BlockId.AIR);
  }
  // Ceiling slab, roof slab + glass skylight strips
  fillMBox(voxels, startX, startZ, bx0, topY, bz0, bx1, topY, bz1, BlockId.CONCRETE_MODERN);
  if (topY + 2 < CHUNK_HEIGHT) {
    for (const zr of [bz0 + 4, bz0 + 5, bz1 - 5, bz1 - 4]) {
      fillMBox(voxels, startX, startZ, bx0 + 2, topY + 1, zr, bx1 - 2, topY + 1, zr, zr % 2 === 0 ? BlockId.GLASS_CURTAIN : BlockId.CONCRETE_MODERN);
    }
  }
  setMV(voxels, startX, startZ, cx, baseY + 5, midZ, BlockId.LANTERN_BLOCK);
  setMV(voxels, startX, startZ, bx0 + 6, baseY + 5, midZ, BlockId.LANTERN_BLOCK);
  setMV(voxels, startX, startZ, bx1 - 6, baseY + 5, midZ, BlockId.LANTERN_BLOCK);
}

function stampPortParcel(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  cellX: number,
  cellZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  seed: number,
): void {
  const baseY = METRO_GROUND_Y;
  const w = x1 - x0 + 1;
  const d = z1 - z0 + 1;
  const v = hash2D(cellX, cellZ, seed + 3301);
  const v2 = hash2D(cellX + 9, cellZ - 5, seed + 3319);

  if (v < 0.32 && w >= 14 && d >= 14) {
    // Warehouse with loading apron
    const inset = 1;
    stampWarehouse(
      voxels,
      startX,
      startZ,
      x0 + inset,
      z0 + inset + 1,
      x1 - inset,
      z1 - inset - 1,
      9 + Math.floor(v2 * 3),
    );
    // Painted keep-clear apron hatch
    for (let x = x0 + 3; x <= x1 - 3; x += 4) {
      setMV(voxels, startX, startZ, x, baseY, z0, BlockId.ROAD_STRIPE);
    }
    return;
  }

  if (v < 0.72) {
    // Colorful container yard
    const depthRows = [z0 + 2, z0 + 9, z0 + 16];
    for (let zi = 0; zi < depthRows.length; zi++) {
      const cz = depthRows[zi];
      if (cz + 4 > z1 - 1) continue;
      for (let i = 0; i < 10; i++) {
        const cx = x0 + 2 + i * 2;
        if (cx + 1 > x1 - 1) break;
        const h = hash2D(cellX * 13 + i, cellZ * 17 + zi, seed + 3323);
        if (h < 0.3) continue;
        const stack = 1 + Math.floor(hash2D(cx, cz, seed + 3331) * 3);
        for (let k = 0; k < stack; k++) {
          const c = CONTAINER_BLOCKS[Math.floor(hash2D(cx + k * 3, cz - k * 5, seed + 3347) * CONTAINER_BLOCKS.length) % CONTAINER_BLOCKS.length];
          fillMBox(voxels, startX, startZ, cx, baseY + 1 + k * 2, cz, cx + 1, baseY + 2 + k * 2, cz + 4, c);
        }
      }
    }
    return;
  }

  // Fuel tank farm + pipes
  const tank = (tx0: number, tz0: number, tw: number, td: number, th: number): void => {
    if (tx0 + tw - 1 > x1 - 1 || tz0 + td - 1 > z1 - 1) return;
    for (let y = baseY + 1; y <= baseY + th; y++) {
      const isBand = y === baseY + 1 || y === baseY + th || y === baseY + Math.floor(th / 2);
      fillMBox(voxels, startX, startZ, tx0, y, tz0, tx0 + tw - 1, y, tz0 + td - 1, isBand ? BlockId.CONCRETE_MODERN : BlockId.PLASTER);
    }
    // Domed cap
    fillMBox(voxels, startX, startZ, tx0 + 1, baseY + th + 1, tz0 + 1, tx0 + tw - 2, baseY + th + 1, tz0 + td - 2, BlockId.CONCRETE_MODERN);
    // Ladder
    for (let y = baseY + 1; y <= baseY + th + 1; y++) {
      setMV(voxels, startX, startZ, tx0 - 1, y, tz0 + 1, BlockId.IRON_BARS);
    }
  };
  tank(x0 + 3, z0 + 3, 7, 7, 6);
  tank(x0 + 13, z0 + 3, 7, 7, 6);
  tank(x0 + 6, z0 + 13, 10, 7, 5);
  // Connecting pipe rack
  for (let x = x0 + 3; x <= x1 - 4; x++) {
    setMV(voxels, startX, startZ, x, baseY + 2, z0 + 11, BlockId.AWNING_YELLOW);
    if (x % 6 === 0) setMV(voxels, startX, startZ, x, baseY + 1, z0 + 11, BlockId.IRON_BARS);
  }
}

// ---------------------------------------------------------------------------
// Wharves, bridge substructure, park fountains
// ---------------------------------------------------------------------------
function stampWharfContainers(voxels: Uint8Array, startX: number, startZ: number, seed: number): void {
  const baseY = METRO_GROUND_Y;
  const zones: Array<{ zRows: number[] }> = [
    { zRows: [995, 1004, 1013, 1031] },
    { zRows: [1050, 1061, 1079, 1089] },
  ];
  for (let zi = 0; zi < zones.length; zi++) {
    for (const cz of zones[zi].zRows) {
      if (cz < startZ - 4 || cz > startZ + CHUNK_SIZE + 4) continue;
      for (let i = 0; i < 15; i++) {
        const cx = PORT_WHARF_X0 + 2 + i * 2; // 286..314
        if (cx < startX - 1 || cx > startX + CHUNK_SIZE) continue;
        const h = hash2D(cx, cz, seed + 1409 + zi * 31);
        if (h < 0.34) continue;
        const stack = 1 + Math.floor(hash2D(cx + 5, cz + 3, seed + 1423) * 3);
        for (let k = 0; k < stack; k++) {
          const c = CONTAINER_BLOCKS[Math.floor(hash2D(cx + k * 7, cz + k * 11, seed + 1439) * CONTAINER_BLOCKS.length) % CONTAINER_BLOCKS.length];
          fillMBox(voxels, startX, startZ, cx, baseY + 1 + k * 2, cz, cx + 1, baseY + 2 + k * 2, cz + 4, c);
        }
      }
    }
  }
}

function stampBridgeSubstructure(voxels: Uint8Array, startX: number, startZ: number): void {
  const xMin = startX;
  const xMax = startX + CHUNK_SIZE - 1;
  const zMin = startZ;
  const zMax = startZ + CHUNK_SIZE - 1;

  // Causeway piers across Vice Bay
  for (const c of CAUSEWAY_CENTERS) {
    if (zMax < c - 7 || zMin > c + 6) continue;
    for (let px = 300; px <= 524; px += 24) {
      if (xMax < px - 1 || xMin > px + 3) continue;
      fillMBox(voxels, startX, startZ, px, 11, c - 7, px + 2, 12, c + 6, BlockId.CONCRETE_MODERN);
      fillMBox(voxels, startX, startZ, px, 5, c - 7, px + 1, 10, c - 4, BlockId.STONE_BRICK);
      fillMBox(voxels, startX, startZ, px, 5, c + 3, px + 1, 10, c + 6, BlockId.STONE_BRICK);
    }
  }

  // Leonida Turnpike bay crossing piers
  if (zMax >= TURNPIKE_Z0 && zMin <= TURNPIKE_Z1) {
    for (let px = 300; px <= 524; px += 24) {
      if (xMax < px - 1 || xMin > px + 3) continue;
      fillMBox(voxels, startX, startZ, px, 11, TURNPIKE_Z0, px + 2, 12, TURNPIKE_Z1, BlockId.CONCRETE_MODERN);
      fillMBox(voxels, startX, startZ, px, 5, TURNPIKE_Z0, px + 1, 10, TURNPIKE_Z0 + 3, BlockId.STONE_BRICK);
      fillMBox(voxels, startX, startZ, px, 5, TURNPIKE_Z1 - 3, px + 1, 10, TURNPIKE_Z1, BlockId.STONE_BRICK);
    }
  }
}

function stampParkFountain(voxels: Uint8Array, startX: number, startZ: number, cellX: number, cellZ: number): void {
  const cx = cellX * METRO_CELL + 4 + 11;
  const cz = cellZ * METRO_CELL + 4 + 11;
  const baseY = METRO_GROUND_Y;
  fillMBox(voxels, startX, startZ, cx - 3, baseY + 1, cz - 3, cx + 3, baseY + 1, cz + 3, BlockId.STONE_BRICK);
  fillMBox(voxels, startX, startZ, cx - 2, baseY + 1, cz - 2, cx + 2, baseY + 1, cz + 2, BlockId.WATER);
  fillMBox(voxels, startX, startZ, cx - 1, baseY + 1, cz - 1, cx + 1, baseY + 1, cz + 1, BlockId.CONCRETE_MODERN);
  for (let y = baseY + 2; y <= baseY + 4; y++) setMV(voxels, startX, startZ, cx, y, cz, BlockId.CONCRETE_MODERN);
  setMV(voxels, startX, startZ, cx, baseY + 5, cz, BlockId.NEON_CYAN);
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]] as const) {
    setMV(voxels, startX, startZ, cx + dx, baseY + 2, cz + dz, BlockId.STONE_BRICK);
    setMV(voxels, startX, startZ, cx + dx, baseY + 3, cz + dz, BlockId.LANTERN_BLOCK);
  }
}

function stampPierPilings(voxels: Uint8Array, startX: number, startZ: number): void {
  // Wooden piles supporting the walkway over the ocean
  for (let wx = VICE_OCEAN_X0 + 2; wx <= PIER_WALK_X1; wx += 8) {
    for (const wz of [PIER_WALK_Z0 + 1, PIER_WALK_Z1 - 1]) {
      fillMBox(voxels, startX, startZ, wx, 7, wz, wx, 12, wz, BlockId.DARK_OAK_LOG);
    }
  }
  // Platform piles (perimeter + interior grid)
  for (let wx = PIER_PLATFORM_X0; wx <= PIER_PLATFORM_X1; wx += 8) {
    for (const wz of [PIER_PLATFORM_Z0, PIER_PLATFORM_Z1]) {
      fillMBox(voxels, startX, startZ, wx, 7, wz, wx, 12, wz, BlockId.DARK_OAK_LOG);
    }
  }
  for (let wz = PIER_PLATFORM_Z0 + 8; wz <= PIER_PLATFORM_Z1 - 7; wz += 8) {
    for (let wx = PIER_PLATFORM_X0; wx <= PIER_PLATFORM_X1; wx += 8) {
      if ((wx - PIER_PLATFORM_X0) % 16 === 0 && wz !== 128) continue;
      // Skip the dense interior except structural perimeter rows
      if (wx !== PIER_PLATFORM_X0 && wx !== PIER_PLATFORM_X1 && wz % 16 !== 0) continue;
      fillMBox(voxels, startX, startZ, wx, 7, wz, wx, 12, wz, BlockId.DARK_OAK_LOG);
    }
  }
}

// ---------------------------------------------------------------------------
// Parcel dispatch — district-driven city blocks
// ---------------------------------------------------------------------------
function pickAccent(h: number): BlockId {
  const i = Math.min(DECO_ACCENTS.length - 1, Math.floor(h * DECO_ACCENTS.length));
  return DECO_ACCENTS[i];
}

function stampParcel(
  voxels: Uint8Array,
  startX: number,
  startZ: number,
  cellX: number,
  cellZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  seed: number,
): void {
  const pw = x1 - x0 + 1;
  const pd = z1 - z0 + 1;
  if (pw < 10 || pd < 10) return;
  if (cellX === VICE_SPIRE_CELL.cx && cellZ === VICE_SPIRE_CELL.cz) return;
  if (cellX >= 9 && cellX <= 16) return; // Vice Bay water & wharves
  if (cellX === 22) return; // beach sand strip
  if (isAirportCell(cellX, cellZ)) return;
  if (isCentralParkCell(cellX, cellZ)) return;

  if (isVicePortZoneCell(cellX, cellZ)) {
    stampPortParcel(voxels, startX, startZ, cellX, cellZ, x0, z0, x1, z1, seed);
    return;
  }

  const centerX = cellX * METRO_CELL + 16;
  const centerZ = cellZ * METRO_CELL + 16;
  const district = getMetroDistrict(centerX, centerZ, seed);
  const H = (k: number): number => hash2D(cellX * 5 + k, cellZ * 7 - k, seed + 1103 + k * 37);
  const baseY = METRO_GROUND_Y;

  if (district === 'park') {
    // Pocket park: grass pad + low hedge ring
    fillMBox(voxels, startX, startZ, x0 + 2, baseY, z0 + 2, x1 - 2, baseY, z1 - 2, BlockId.GRASS);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      setMV(voxels, startX, startZ, x, baseY + 1, z0 + 1, BlockId.MOSS);
      setMV(voxels, startX, startZ, x, baseY + 1, z0 + 2, BlockId.GRASS);
    }
    return;
  }

  if (district === 'vice_beach' || district === 'vice_keys') {
    const keys = district === 'vice_keys';
    const inset = keys ? 2 + (H(1) < 0.35 ? 1 : 0) : H(1) < 0.26 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    if (bx1 - bx0 < 8 || bz1 - bz0 < 8) return;
    const bodyRoll = H(2);
    const body = bodyRoll < 0.6 ? BlockId.PLASTER : bodyRoll < 0.86 ? BlockId.CONCRETE_MODERN : BlockId.BRICK_URBAN;
    const accent = pickAccent(H(3));
    const neon = H(4) < 0.5 ? BlockId.NEON_PINK : BlockId.NEON_CYAN;
    const h = keys ? 8 + Math.floor(H(5) * 6) : 11 + Math.floor(H(5) * 13);
    // Twin-tower deco hotel on wide lots
    if (!keys && pw >= 21 && pd >= 21 && H(6) > 0.7) {
      const mid = (bx0 + bx1) >> 1;
      const body2 = body === BlockId.PLASTER ? BlockId.CONCRETE_MODERN : BlockId.PLASTER;
      const neon2 = neon === BlockId.NEON_PINK ? BlockId.NEON_CYAN : BlockId.NEON_PINK;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, mid - 1, bz1, h, body, accent, neon, false);
      stampDecoHotel(voxels, startX, startZ, mid + 1, bz0, bx1, bz1, h + 4, body2, pickAccent(H(7)), neon2, true);
      return;
    }
    stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, h, body, accent, neon, H(8) > 0.25);
    return;
  }

  if (district === 'downtown') {
    const inset = H(1) < 0.4 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    if (H(2) < 0.86) {
      const neon = H(3) < 0.5 ? BlockId.NEON_PINK : BlockId.NEON_CYAN;
      const accentRoll = H(4);
      const accent = accentRoll < 0.45 ? BlockId.CONCRETE_MODERN : accentRoll < 0.78 ? BlockId.BRICK_URBAN : BlockId.PLASTER;
      const height = 28 + Math.floor(H(5) * 25);
      stampSkyscraper(voxels, startX, startZ, bx0, bz0, bx1 - bx0 + 1, bz1 - bz0 + 1, height, neon, accent, BlockId.CONCRETE_MODERN);
    } else {
      const neon = H(3) < 0.5 ? BlockId.NEON_PINK : BlockId.NEON_CYAN;
      const body = H(6) < 0.5 ? BlockId.PLASTER : BlockId.CONCRETE_MODERN;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, 20 + Math.floor(H(5) * 10), body, pickAccent(H(7)), neon, true);
    }
    return;
  }

  if (district === 'neon_strip') {
    const inset = H(1) < 0.5 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    const neonA = H(5) < 0.5 ? BlockId.NEON_PINK : BlockId.NEON_CYAN;
    const neonB = neonA === BlockId.NEON_PINK ? BlockId.NEON_CYAN : BlockId.NEON_PINK;
    if (H(2) < 0.7) {
      const body = H(3) < 0.55 ? BlockId.BRICK_URBAN : BlockId.CONCRETE_MODERN;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, 13 + Math.floor(H(6) * 12), body, pickAccent(H(4)), neonA, true);
    } else {
      const accent = H(3) < 0.5 ? BlockId.PLASTER : BlockId.BRICK_URBAN;
      stampSkyscraper(voxels, startX, startZ, bx0, bz0, bx1 - bx0 + 1, bz1 - bz0 + 1, 16 + Math.floor(H(6) * 16), neonA, accent, BlockId.CONCRETE_MODERN);
    }
    if (H(7) > 0.32) {
      const px = H(8) < 0.5 ? x0 + 1 : x1 - 1;
      const pz = H(9) < 0.5 ? z0 + 1 : z1 - 1;
      stampNeonPylon(voxels, startX, startZ, px, pz, neonA, neonB);
    }
    return;
  }

  if (district === 'midtown') {
    const inset = H(1) < 0.5 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    const neon = H(4) < 0.5 ? BlockId.NEON_CYAN : BlockId.NEON_PINK;
    if (H(2) < 0.5) {
      const accentRoll = H(3);
      const accent = accentRoll < 0.4 ? BlockId.BRICK_URBAN : accentRoll < 0.75 ? BlockId.PLASTER : BlockId.CONCRETE_MODERN;
      stampSkyscraper(voxels, startX, startZ, bx0, bz0, bx1 - bx0 + 1, bz1 - bz0 + 1, 12 + Math.floor(H(5) * 16), neon, accent, BlockId.CONCRETE_MODERN);
    } else {
      const body = H(3) < 0.5 ? BlockId.BRICK_URBAN : BlockId.PLASTER;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, 10 + Math.floor(H(5) * 9), body, pickAccent(H(6)), neon, H(7) > 0.45);
    }
    return;
  }

  if (district === 'marina') {
    const inset = H(1) < 0.5 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    const neon = H(4) < 0.5 ? BlockId.NEON_CYAN : BlockId.NEON_PINK;
    if (H(2) < 0.68) {
      const body = H(3) < 0.55 ? BlockId.PLASTER : BlockId.CONCRETE_MODERN;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, 11 + Math.floor(H(5) * 11), body, pickAccent(H(6)), neon, true);
    } else {
      stampSkyscraper(voxels, startX, startZ, bx0, bz0, bx1 - bx0 + 1, bz1 - bz0 + 1, 12 + Math.floor(H(5) * 12), neon, BlockId.PLASTER, BlockId.CONCRETE_MODERN);
    }
    return;
  }

  // Westside + remaining mainland neighborhoods
  {
    const inset = H(1) < 0.5 ? 1 : 2;
    const bx0 = x0 + inset;
    const bz0 = z0 + inset;
    const bx1 = x1 - inset;
    const bz1 = z1 - inset;
    const neon = H(4) < 0.5 ? BlockId.NEON_CYAN : BlockId.NEON_PINK;
    if (H(2) < 0.6) {
      const body = H(3) < 0.55 ? BlockId.BRICK_URBAN : BlockId.PLASTER;
      stampDecoHotel(voxels, startX, startZ, bx0, bz0, bx1, bz1, 8 + Math.floor(H(5) * 9), body, pickAccent(H(6)), neon, H(7) > 0.5);
    } else {
      stampSkyscraper(voxels, startX, startZ, bx0, bz0, bx1 - bx0 + 1, bz1 - bz0 + 1, 9 + Math.floor(H(5) * 11), neon, H(3) < 0.5 ? BlockId.BRICK_URBAN : BlockId.CONCRETE_MODERN, BlockId.CONCRETE_MODERN);
    }
  }
}

// ---------------------------------------------------------------------------
// Main chunk stamper for the megacity (called from terrainGen.generateChunkData)
// ---------------------------------------------------------------------------
export function stampMetroChunk(
  voxels: Uint8Array,
  _trees: TreeAnchor[],
  startX: number,
  startZ: number,
  seed: number,
): void {
  // 1) Base terrain, water and surface pass
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = startZ + lz;
    const cellZ = cellOf(wz);
    const mz = posMod(wz + 4, METRO_CELL);
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = startX + lx;
      if (isInOldTownCore(wx, wz)) continue;
      const cellX = cellOf(wx);
      const mx = posMod(wx + 4, METRO_CELL);
      const colBase = lz * CHUNK_SIZE + lx;
      const at = (y: number): number => y * CHUNK_SIZE * CHUNK_SIZE + colBase;

      if (isWaterDistrict(wx, wz)) {
        const ocean = wx >= VICE_OCEAN_X0;
        const bedY = ocean ? 6 : BAY_BED_Y;
        for (let y = 0; y < bedY; y++) voxels[at(y)] = BlockId.STONE;
        voxels[at(bedY)] =
          !ocean && hash2D(wx, wz, seed + 2003) > 0.84 ? BlockId.GRAVEL : BlockId.SAND;
        for (let y = bedY + 1; y <= WATER_LEVEL; y++) voxels[at(y)] = BlockId.WATER;
        continue;
      }

      // Central Park ornamental pond (shallow sunken lake inside cell -5,21)
      if (
        cellX === PARK_POND_CELL.cx &&
        cellZ === PARK_POND_CELL.cz &&
        mx >= 8 &&
        mz >= 8 &&
        isParkPondColumn(wx, wz)
      ) {
        for (let y = 0; y <= 10; y++) voxels[at(y)] = BlockId.STONE;
        voxels[at(11)] = BlockId.SAND;
        voxels[at(12)] = BlockId.WATER;
        voxels[at(13)] = BlockId.WATER;
        continue;
      }

      const { topY, surf } = landSurfaceAt(wx, wz, cellX, cellZ);

      // Elevated decks over water: only deck slab, supports are stamped separately
      if (isOverWaterDeckColumn(wx, wz)) {
        const deckMat = wx >= VICE_OCEAN_X0 ? BlockId.DARK_OAK_PLANK : BlockId.CONCRETE_MODERN;
        voxels[at(topY - 1)] = deckMat;
        voxels[at(topY)] = surf;
        continue;
      }
      // Concrete wharf quays
      if (isPortWharfAt(wx, wz)) {
        for (let y = 0; y < topY; y++) {
          voxels[at(y)] = y >= topY - 2 ? BlockId.CONCRETE_MODERN : BlockId.STONE_BRICK;
        }
        voxels[at(topY)] = surf;
        continue;
      }
      for (let y = 0; y <= topY; y++) {
        if (y === topY) voxels[at(y)] = surf;
        else if (y >= topY - 3) voxels[at(y)] = BlockId.DIRT;
        else voxels[at(y)] = BlockId.STONE;
      }
    }
  }

  // 2) Structures
  stampBridgeSubstructure(voxels, startX, startZ);
  stampPierPilings(voxels, startX, startZ);
  stampWharfContainers(voxels, startX, startZ, seed);
  stampViceSpire(voxels, startX, startZ);
  stampAirportStructures(voxels, startX, startZ);

  // 3) Parcel buildings / park fountains for cells overlapping this chunk
  const cx0 = cellOf(startX);
  const cx1 = cellOf(startX + CHUNK_SIZE - 1);
  const cz0 = cellOf(startZ);
  const cz1 = cellOf(startZ + CHUNK_SIZE - 1);
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      if (cx < MEGA_CELL_MIN_X || cx > MEGA_CELL_MAX_X || cz < MEGA_CELL_MIN_Z || cz > MEGA_CELL_MAX_Z) continue;
      const b = parcelBounds(cx, cz);
      if (b.x1 < startX || b.x0 >= startX + CHUNK_SIZE || b.z1 < startZ || b.z0 >= startZ + CHUNK_SIZE) continue;
      if (isCentralParkCell(cx, cz)) {
        if (parkFountainWanted(cx, cz, seed) && b.x1 - b.x0 >= 14 && b.z1 - b.z0 >= 14) {
          stampParkFountain(voxels, startX, startZ, cx, cz);
        }
        continue;
      }
      stampParcel(voxels, startX, startZ, cx, cz, b.x0, b.z0, b.x1, b.z1, seed);
    }
  }
}

// ---------------------------------------------------------------------------
// Static prop anchors, landmarks & fast-travel stops (exported for PropsManager / UI)
// ---------------------------------------------------------------------------
export interface MetroCausewayDef {
  centerZ: number;
  x0: number;
  x1: number;
  deckTopY: number;
  towerXs: number[];
}

export const METRO_CAUSEWAYS: MetroCausewayDef[] = CAUSEWAY_CENTERS.map((centerZ) => ({
  centerZ,
  x0: VICE_BAY_X0,
  x1: VICE_BAY_X1,
  deckTopY: METRO_GROUND_Y + 1,
  towerXs: [VICE_BAY_X0 + 42, VICE_BAY_X1 - 42],
}));

export const METRO_TURNPIKE_BRIDGE = {
  z0: TURNPIKE_Z0,
  z1: TURNPIKE_Z1,
  x0: VICE_BAY_X0,
  x1: VICE_BAY_X1,
  deckTopY: METRO_GROUND_Y + 1,
  towerXs: [VICE_BAY_X0 + 68, VICE_BAY_X1 - 68],
  towerTopY: 66,
} as const;

export interface MetroCraneDef {
  x: number;
  z: number;
  baseY: number;
}

export const METRO_CRANES: MetroCraneDef[] = [
  { x: 322, z: 1000, baseY: METRO_GROUND_Y + 1 },
  { x: 322, z: 1012, baseY: METRO_GROUND_Y + 1 },
  { x: 322, z: 1034, baseY: METRO_GROUND_Y + 1 },
  { x: 322, z: 1056, baseY: METRO_GROUND_Y + 1 },
  { x: 322, z: 1086, baseY: METRO_GROUND_Y + 1 },
];

export const COAST_HWY_GANTRY_Z: readonly number[] = [150, 430, 700, 990, 1240, 1430];
export const TURNPIKE_GANTRY_X: readonly number[] = [-480, -180, 70, 660];

export const METRO_AIRPLANE = { x: -372, y: METRO_GROUND_Y + 1, z: 686, yaw: 0.42 } as const;

export interface MetroPalm {
  x: number;
  y: number;
  z: number;
  scale: number;
  seed: number;
}

function groundTopAt(wx: number, wz: number): number {
  if (wx >= VICE_BEACH_SAND_X0 && wx <= VICE_BEACH_X1 && !isViceBeachPierAt(wx, wz)) {
    return beachSandTopY(wx) + 1;
  }
  return METRO_GROUND_Y + 1;
}

function buildMetroPalms(): MetroPalm[] {
  const palms: MetroPalm[] = [];
  // 1) Palm-lined causeway boulevards & bridge planter strips
  for (const c of CAUSEWAY_CENTERS) {
    for (let wx = -700; wx <= 724; wx += 16) {
      for (const row of [0, 1]) {
        const jitter = Math.floor((hash2D(wx, c + row, 7111) - 0.5) * 3);
        const px = wx + (row === 0 ? 0 : 8) + jitter;
        const pz = row === 0 ? c - 6 : c + 6;
        if (px < -704 || px > 724) continue;
        if (isAirportZone(px, pz)) continue;
        if (isViceBeachPierAt(px, pz)) continue;
        palms.push({
          x: px + 0.5,
          y: groundTopAt(px, pz),
          z: pz + 0.5,
          scale: 0.9 + hash2D(px, pz, 7121) * 0.35,
          seed: hash2D(px, pz, 7127),
        });
      }
    }
  }
  // 2) Vice Beach sand palms (kept off the wooden pier)
  for (let wz = 38; wz <= 1462; wz += 12) {
    for (let k = 0; k < 2; k++) {
      const px = 712 + k * 10 + Math.floor(hash2D(wz, k, 7131) * 4);
      const pz = wz + Math.floor(hash2D(wz, k + 4, 7133) * 5);
      if (px > 726) continue;
      if (pz >= 114 && pz <= 141) continue;
      palms.push({
        x: px + 0.5,
        y: groundTopAt(px, pz),
        z: pz + 0.5,
        scale: 0.95 + hash2D(px, pz, 7141) * 0.4,
        seed: hash2D(px, pz, 7147),
      });
    }
  }
  // 3) Emerald Central Park groves
  for (let cz = CENTRAL_PARK_CELL_Z0; cz <= CENTRAL_PARK_CELL_Z1; cz++) {
    for (let cx = CENTRAL_PARK_CELL_X0; cx <= CENTRAL_PARK_CELL_X1; cx++) {
      const x0 = cx * METRO_CELL + 4;
      const z0 = cz * METRO_CELL + 4;
      for (let i = 0; i < 8; i++) {
        const px = x0 + 1 + Math.floor(hash2D(cx * 7 + i, cz * 11, 7151) * 22);
        const pz = z0 + 1 + Math.floor(hash2D(cx * 13, cz * 5 + i, 7153) * 22);
        const lx = px - x0 - 11.5;
        const lz = pz - z0 - 11.5;
        if (Math.abs(lx) <= 2.6 || Math.abs(lz) <= 2.6) continue;
        if (Math.hypot(lx, lz) <= 6.5) continue;
        if (px >= 631 && pz >= 631 && pz <= 648) continue; // causeway corridor
        if (cx === PARK_POND_CELL.cx && cz === PARK_POND_CELL.cz) {
          if (Math.hypot(px - PARK_POND_CENTER.x, pz - PARK_POND_CENTER.z) <= 11.8) continue;
        }
        palms.push({
          x: px + 0.5,
          y: METRO_GROUND_Y + 1,
          z: pz + 0.5,
          scale: 0.85 + hash2D(px, pz, 7157) * 0.4,
          seed: hash2D(px, pz, 7159),
        });
      }
    }
  }
  return palms;
}

export const METRO_PALMS: readonly MetroPalm[] = buildMetroPalms();

export interface MetroLandmark {
  id: string;
  label: string;
  x: number;
  z: number;
  color: string;
}

export const METRO_LANDMARKS: readonly MetroLandmark[] = [
  { id: 'downtown', label: 'Downtown Vice', x: 16, z: 64, color: '#60a5fa' },
  { id: 'vice_spire', label: 'Vice Spire Tower', x: VICE_SPIRE_POS.x + 0.5, z: VICE_SPIRE_POS.z, color: '#f472b6' },
  { id: 'neon_strip', label: 'Vice Neon Strip', x: -64, z: 64, color: '#e879f9' },
  { id: 'marina', label: 'Vice Canal Marina', x: 64, z: 112, color: '#22d3ee' },
  { id: 'vice_beach', label: 'Vice Beach — Ocean Drive', x: 626, z: 110, color: '#fbbf24' },
  { id: 'vice_pier', label: 'Vice Beach Pier & Ferris Wheel', x: FERRIS_CENTER.x, z: FERRIS_CENTER.z, color: '#38bdf8' },
  { id: 'vice_keys', label: 'Coral Keys', x: 626, z: 1350, color: '#fda4af' },
  { id: 'vice_port', label: 'Vice Port Terminal & Cranes', x: 310, z: 1016, color: '#94a3b8' },
  { id: 'vice_airport', label: 'Vice International Airport', x: -358, z: 618, color: '#93c5fd' },
  { id: 'central_park', label: 'Emerald Central Park', x: PARK_POND_CENTER.x, z: PARK_POND_CENTER.z, color: '#4ade80' },
  { id: 'causeway_64', label: 'Vice Beach Causeway (Bay Bridge)', x: 412, z: 64, color: '#fde68a' },
  { id: 'turnpike_bridge', label: 'Leonida Turnpike Bay Bridge', x: 412, z: TURNPIKE_CENTER, color: '#fb923c' },
  { id: 'coast_hwy', label: 'Vice Coast Highway', x: COAST_HWY_CENTER, z: 430, color: '#facc15' },
];

export interface MetroFastTravelStop {
  label: string;
  x: number;
  y: number;
  z: number;
}

export const METRO_FAST_TRAVEL: readonly MetroFastTravelStop[] = [
  { label: 'Old Town Plaza', x: 0.5, y: 15.1, z: 10.5 },
  { label: 'Downtown Vice', x: 0.5, y: 15.1, z: 64.5 },
  { label: 'Vice Neon Strip', x: -64.5, y: 15.1, z: 64.5 },
  { label: 'Vice Marina', x: 64.5, y: 15.1, z: 98.5 },
  { label: 'Vice Beach', x: 572.5, y: 15.1, z: 92.5 },
  { label: 'Vice Beach Pier', x: 712.5, y: 15.1, z: 127.5 },
  { label: 'Vice Port', x: 324.5, y: 15.1, z: 1024.5 },
  { label: 'Vice Airport', x: -360.5, y: 15.1, z: 634.5 },
  { label: 'Central Park', x: -144.5, y: 15.1, z: 659.5 },
  { label: 'Vice Coast Hwy', x: 252.5, y: 15.1, z: 446.5 },
  { label: 'Leonida Turnpike', x: 16.5, y: 15.1, z: 903.5 },
];
