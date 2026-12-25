import { VILLAGE_GROUND_Y, WATER_LEVEL } from '../config';

export type CardinalDir = 'N' | 'S' | 'E' | 'W';

export interface HouseDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  floorY: number;
  facing: CardinalDir;
  doorX: number;
  doorZ: number;
  roofMoss: number;
  hasChimney: boolean;
  label?: string;
}

export interface BridgeDef {
  id: string;
  name: string;
  centerZ: number;
  widthZ: number;
  startX: number;
  endX: number;
  deckY: number;
  arched: boolean;
}

export interface StaircaseDef {
  id: string;
  x0: number;
  x1: number;
  startZ: number; // lower end Z
  endZ: number; // upper end Z (usually north, smaller Z)
  startY: number;
  endY: number;
}

export interface MarketStallDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  floorY: number;
  awning: 'red' | 'green' | 'yellow' | 'blue';
}

export interface DockDef {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  deckY: number;
}

export interface BoatDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

export interface CartDef {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WaterwheelDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  axis: 'x' | 'z';
}

export interface WindmillDef {
  id: string;
  x: number;
  z: number;
  baseY: number;
  height: number;
  facingYaw: number;
}

export interface FarmDef {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
}

export interface BenchDef {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
}

export interface PlanterDef {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface FenceDef {
  id: string;
  x: number;
  y: number;
  z: number;
  axis: 'x' | 'z';
}

export interface LanternDef {
  id: string;
  x: number;
  y: number;
  z: number;
  hangingFromY?: number;
}

export interface SentinelTreeDef {
  x: number;
  z: number;
  height: number;
  seed: number;
}

export interface WatchtowerDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  baseY: number;
  topY: number;
}

export const PLAZA_CENTER_X = 0;
export const PLAZA_CENTER_Z = 0;
export const PLAZA_RADIUS = 10;

export const BELL_POS = {
  x: 0,
  y: VILLAGE_GROUND_Y + 1,
  z: 2,
  hangingX: 0.5,
  hangingY: VILLAGE_GROUND_Y + 4.3,
  hangingZ: 2.5,
};

// Twin-tiered grand cliff waterfall
export const WATERFALL_X_MIN = 10;
export const WATERFALL_X_MAX = 15;
export const WATERFALL_UPPER_Z = -51;
export const WATERFALL_UPPER_TOP_Y = 58;
export const WATERFALL_MID_POOL_Y = 40;
export const WATERFALL_Z = -41; // Lower waterfall main sheet
export const WATERFALL_TOP_Y = 39;
export const WATERFALL_POOL_Z_MIN = -40;
export const WATERFALL_POOL_Z_MAX = -31;

// City fortified wall perimeter
export const CITY_WALL = {
  westX: -36,
  eastX: 43,
  southZ: 25,
  northZ: -38,
  gateXMin: -2,
  gateXMax: 2,
};

// Upper stone castle flanking the twin waterfall
export const CASTLE_DEF = {
  baseY: 32,
  west: { x0: -25, x1: 5, z0: -53, z1: -40 },
  east: { x0: 18, x1: 38, z0: -53, z1: -40 },
  bridge: { x0: 4, x1: 19, z0: -45, z1: -42, deckY: 42 },
};

// Clocktower Town Hall overlooking the Central Plaza
export const TOWN_HALL = {
  x: -6,
  z: -21,
  w: 11,
  d: 8,
  floorY: 19,
  doorX: -1,
  doorZ: -14,
  towerTopY: 39,
};

// Grand stone watchtowers along city walls
export const WATCHTOWERS: WatchtowerDef[] = [
  { id: 'wt_sw', x: -38, z: 23, w: 6, d: 6, baseY: 14, topY: 27 },
  { id: 'wt_w_mid', x: -38, z: -6, w: 6, d: 6, baseY: 14, topY: 28 },
  { id: 'wt_nw', x: -38, z: -38, w: 6, d: 6, baseY: 24, topY: 37 },
  { id: 'wt_se', x: 41, z: 23, w: 6, d: 6, baseY: 14, topY: 27 },
  { id: 'wt_e_mid', x: 41, z: -6, w: 6, d: 6, baseY: 14, topY: 28 },
  { id: 'wt_ne', x: 41, z: -38, w: 6, d: 6, baseY: 24, topY: 37 },
];

// Wide winding river flowing from the twin waterfall south past the harbor & bridges
export function streamCenterX(wz: number): number {
  if (wz < -38) return 13.0;
  return 16.5 + Math.sin(wz * 0.045) * 2.4 + Math.cos(wz * 0.022) * 1.4;
}

export function streamHalfWidth(wz: number): number {
  if (wz >= WATERFALL_POOL_Z_MIN && wz <= WATERFALL_POOL_Z_MAX) {
    return 7.2;
  }
  if (wz >= -10 && wz <= 28) {
    return 5.4 + Math.sin(wz * 0.08) * 0.4;
  }
  return 4.2 + Math.sin(wz * 0.08) * 0.4;
}

export function isInsideStream(wx: number, wz: number, margin = 0): boolean {
  if (wz < WATERFALL_Z + 1) return false;
  const cx = streamCenterX(wz);
  const hw = streamHalfWidth(wz) + margin;
  return Math.abs(wx + 0.5 - cx) <= hw;
}

export function getStreamBedY(wx: number, wz: number): number {
  const cx = streamCenterX(wz);
  const hw = streamHalfWidth(wz);
  const t = Math.min(1, Math.abs(wx + 0.5 - cx) / hw);
  if (wz >= WATERFALL_POOL_Z_MIN && wz <= WATERFALL_POOL_Z_MAX) {
    return WATER_LEVEL - 4 + Math.round(t * 2);
  }
  return WATER_LEVEL - 3 + Math.round(t * 1.2);
}

/**
 * Multi-tier terraced elevation matching the 4 reference images:
 * - Lower Market & East Riverfront (y = 14)
 * - Mid Terrace (y = 19) with Clocktower Town Hall
 * - Upper Residential Terrace (y = 24)
 * - Castle Cliff Plateau (y = 32)
 */
export function getCityTerraceY(wx: number, wz: number): number | null {
  if (wx < -38 || wx > 45 || wz < -55 || wz > 28) return null;

  if (wz <= -38) return 32; // Upper castle cliff plateau
  if (wz <= -25) return 24; // Upper residential terrace
  if (wz <= -10) return 19; // Mid terrace (Town Hall)
  return VILLAGE_GROUND_Y; // y = 14 lower market square & harbor bank
}

// 3 grand arched stone bridges spanning the wide river
export const BRIDGES: BridgeDef[] = [
  {
    id: 'bridge_north',
    name: 'Waterfall Arch Bridge',
    centerZ: -20,
    widthZ: 4,
    startX: 7,
    endX: 25,
    deckY: 19,
    arched: true,
  },
  {
    id: 'bridge_center',
    name: 'Market Stone Bridge',
    centerZ: 2,
    widthZ: 5,
    startX: 9,
    endX: 26,
    deckY: VILLAGE_GROUND_Y,
    arched: true,
  },
  {
    id: 'bridge_south',
    name: 'Harbor Stone Bridge',
    centerZ: 18,
    widthZ: 4,
    startX: 9,
    endX: 26,
    deckY: VILLAGE_GROUND_Y,
    arched: true,
  },
];

// Walkable 1-block-step stone staircases linking terraces
export const STAIRCASES: StaircaseDef[] = [
  // Market (y=14) -> Mid Terrace Town Hall (y=19)
  { id: 'stair_w_mid', x0: -10, x1: -7, startZ: -6, endZ: -11, startY: 14, endY: 19 },
  { id: 'stair_c_mid', x0: 2, x1: 5, startZ: -6, endZ: -11, startY: 14, endY: 19 },
  // Mid Terrace (y=19) -> Upper Residential Terrace (y=24)
  { id: 'stair_w_up', x0: -19, x1: -16, startZ: -21, endZ: -26, startY: 19, endY: 24 },
  { id: 'stair_e_up', x0: 27, x1: 30, startZ: -21, endZ: -26, startY: 19, endY: 24 },
  // East Riverfront (y=14) -> East Mid Terrace (y=19)
  { id: 'stair_e_mid', x0: 28, x1: 31, startZ: -6, endZ: -11, startY: 14, endY: 19 },
];

// 19 enterable 2-story half-timbered houses across all terraces!
// NOTE: house_west & IDs house_nw, house_sw, house_north, house_east_north, house_east_center, house_se
// preserve exact coordinates/IDs for E2E wall collision tests & AI villager homes.
export const HOUSES: HouseDef[] = [
  // --- Lower West & Market Square (y = 14) ---
  {
    id: 'house_west',
    x: -20,
    z: -2,
    w: 9,
    d: 7,
    floorY: VILLAGE_GROUND_Y,
    facing: 'E',
    doorX: -12,
    doorZ: 1,
    roofMoss: 0.52,
    hasChimney: true,
    label: 'Mira (Herbalist)',
  },
  {
    id: 'house_sw',
    x: -16,
    z: 11,
    w: 9,
    d: 7,
    floorY: VILLAGE_GROUND_Y,
    facing: 'N',
    doorX: -12,
    doorZ: 11,
    roofMoss: 0.65,
    hasChimney: true,
    label: 'Elda (Elder)',
  },
  {
    id: 'house_far_w1',
    x: -33,
    z: -1,
    w: 9,
    d: 7,
    floorY: VILLAGE_GROUND_Y,
    facing: 'S',
    doorX: -29,
    doorZ: 5,
    roofMoss: 0.45,
    hasChimney: true,
  },
  {
    id: 'house_far_w2',
    x: -31,
    z: 12,
    w: 9,
    d: 7,
    floorY: VILLAGE_GROUND_Y,
    facing: 'N',
    doorX: -27,
    doorZ: 12,
    roofMoss: 0.58,
    hasChimney: true,
  },
  // --- Lower East Harbor & Mills (y = 14) ---
  {
    id: 'house_east_center',
    x: 27,
    z: -2,
    w: 9,
    d: 8,
    floorY: VILLAGE_GROUND_Y,
    facing: 'W',
    doorX: 27,
    doorZ: 2,
    roofMoss: 0.55,
    hasChimney: true,
    label: 'Bram (Warden)',
  },
  {
    id: 'house_se',
    x: 28,
    z: 12,
    w: 9,
    d: 7,
    floorY: VILLAGE_GROUND_Y,
    facing: 'W',
    doorX: 28,
    doorZ: 15,
    roofMoss: 0.62,
    hasChimney: true,
    label: 'Oren (Timberwright)',
  },
  {
    id: 'house_mill_s',
    x: 22,
    z: 7,
    w: 7,
    d: 6,
    floorY: VILLAGE_GROUND_Y,
    facing: 'E',
    doorX: 28,
    doorZ: 9,
    roofMoss: 0.48,
    hasChimney: false,
    label: 'River Mill',
  },
  // --- Mid Terrace (y = 19) flanking Clocktower Town Hall ---
  {
    id: 'house_nw',
    x: -22,
    z: -19,
    w: 9,
    d: 7,
    floorY: 19,
    facing: 'S',
    doorX: -18,
    doorZ: -13,
    roofMoss: 0.58,
    hasChimney: true,
    label: 'Alden (Mason)',
  },
  {
    id: 'house_mid_w2',
    x: -33,
    z: -19,
    w: 8,
    d: 7,
    floorY: 19,
    facing: 'S',
    doorX: -29,
    doorZ: -13,
    roofMoss: 0.5,
    hasChimney: true,
  },
  {
    id: 'house_east_north',
    x: 28,
    z: -19,
    w: 9,
    d: 7,
    floorY: 19,
    facing: 'W',
    doorX: 28,
    doorZ: -16,
    roofMoss: 0.6,
    hasChimney: true,
    label: 'Toma (Angler)',
  },
  // --- Upper Residential Terrace (y = 24) overlooking city ---
  {
    id: 'house_north',
    x: -10,
    z: -33,
    w: 9,
    d: 7,
    floorY: 24,
    facing: 'S',
    doorX: -6,
    doorZ: -27,
    roofMoss: 0.55,
    hasChimney: true,
    label: 'Lina (Bell Keeper)',
  },
  {
    id: 'house_up_w1',
    x: -22,
    z: -33,
    w: 9,
    d: 7,
    floorY: 24,
    facing: 'S',
    doorX: -18,
    doorZ: -27,
    roofMoss: 0.62,
    hasChimney: true,
  },
  {
    id: 'house_up_w2',
    x: -33,
    z: -33,
    w: 8,
    d: 7,
    floorY: 24,
    facing: 'S',
    doorX: -29,
    doorZ: -27,
    roofMoss: 0.48,
    hasChimney: true,
  },
  {
    id: 'house_up_e1',
    x: 24,
    z: -33,
    w: 8,
    d: 7,
    floorY: 24,
    facing: 'S',
    doorX: 28,
    doorZ: -27,
    roofMoss: 0.54,
    hasChimney: true,
  },
  {
    id: 'house_up_e2',
    x: 34,
    z: -33,
    w: 7,
    d: 7,
    floorY: 24,
    facing: 'S',
    doorX: 37,
    doorZ: -27,
    roofMoss: 0.66,
    hasChimney: true,
  },
];

// Colorful striped market stalls in the Central Plaza
export const MARKET_STALLS: MarketStallDef[] = [
  { id: 'stall_red', x: 3, z: -2, w: 3, d: 2, floorY: VILLAGE_GROUND_Y, awning: 'red' },
  { id: 'stall_green', x: -6, z: -3, w: 3, d: 2, floorY: VILLAGE_GROUND_Y, awning: 'green' },
  { id: 'stall_yellow', x: 4, z: 5, w: 3, d: 2, floorY: VILLAGE_GROUND_Y, awning: 'yellow' },
  { id: 'stall_blue', x: -7, z: 5, w: 3, d: 2, floorY: VILLAGE_GROUND_Y, awning: 'blue' },
  { id: 'stall_red_s', x: 4, z: 12, w: 3, d: 2, floorY: VILLAGE_GROUND_Y, awning: 'red' },
];

// Wooden harbor piers / docks along the wide river
export const DOCKS: DockDef[] = [
  { id: 'dock_west_mid', x0: 8, x1: 14, z0: 6, z1: 14, deckY: WATER_LEVEL + 1 },
  { id: 'dock_east_mid', x0: 20, x1: 24, z0: 6, z1: 14, deckY: WATER_LEVEL + 1 },
  { id: 'dock_west_south', x0: 9, x1: 14, z0: 21, z1: 26, deckY: WATER_LEVEL + 1 },
];

// Moored river boats (rendered in PropsManager)
export const BOATS: BoatDef[] = [
  { id: 'boat_1', x: 15.2, z: 10.5, yaw: 0.08, scale: 1.15 },
  { id: 'boat_2', x: 18.8, z: 12.8, yaw: -0.15, scale: 1.0 },
  { id: 'boat_3', x: 16.5, z: 23.5, yaw: 0.12, scale: 1.1 },
];

// Wooden market cargo carts
export const CARTS: CartDef[] = [
  { id: 'cart_1', x: -3.2, y: VILLAGE_GROUND_Y + 1, z: 6.2, yaw: 0.45 },
  { id: 'cart_2', x: 6.2, y: VILLAGE_GROUND_Y + 1, z: -4.2, yaw: -0.6 },
];

// Spinning wooden waterwheels on riverside mills
export const WATERWHEELS: WaterwheelDef[] = [
  { id: 'ww_east_mid', x: 21.8, y: WATER_LEVEL + 1.8, z: 9.8, radius: 2.35, axis: 'x' },
  { id: 'ww_east_north', x: 22.8, y: WATER_LEVEL + 2.0, z: -12.0, radius: 2.5, axis: 'x' },
];

// Terraced outside golden wheat farms + red barn + spinning windmills
export const FARMS: FarmDef[] = [
  { id: 'farm_w1', x0: -56, x1: -42, z0: 2, z1: 16, y: 15 },
  { id: 'farm_w2', x0: -56, x1: -42, z0: -10, z1: 0, y: 16 },
  { id: 'farm_e1', x0: 49, x1: 63, z0: -8, z1: 10, y: 15 },
];

export const RED_BARN = {
  x0: -54,
  z0: -20,
  w: 9,
  d: 7,
  floorY: 16,
};

export const WINDMILLS: WindmillDef[] = [
  { id: 'wm_west', x: -48, z: 12, baseY: 16, height: 11, facingYaw: Math.PI / 2 },
  { id: 'wm_east', x: 55, z: 2, baseY: 16, height: 12, facingYaw: -Math.PI / 2 },
];

export const BENCHES: BenchDef[] = [
  { id: 'bench_plaza_w', x: -4.2, y: VILLAGE_GROUND_Y + 1, z: 2.5, yaw: Math.PI / 2, length: 2.0 },
  { id: 'bench_plaza_e', x: 5.2, y: VILLAGE_GROUND_Y + 1, z: 2.5, yaw: -Math.PI / 2, length: 2.0 },
  { id: 'bench_plaza_n', x: 0.5, y: VILLAGE_GROUND_Y + 1, z: -4.2, yaw: 0, length: 2.2 },
  { id: 'bench_south_walk', x: -4.5, y: VILLAGE_GROUND_Y + 1, z: 12.2, yaw: Math.PI, length: 2.0 },
  { id: 'bench_townhall', x: -0.5, y: 20, z: -12.0, yaw: Math.PI, length: 2.2 },
];

export const PLANTERS: PlanterDef[] = [
  { id: 'planter_1', x: -6, y: VILLAGE_GROUND_Y + 1, z: -6 },
  { id: 'planter_2', x: 6, y: VILLAGE_GROUND_Y + 1, z: -6 },
  { id: 'planter_3', x: -9, y: VILLAGE_GROUND_Y + 1, z: 8 },
  { id: 'planter_4', x: 7, y: VILLAGE_GROUND_Y + 1, z: 8 },
  { id: 'planter_5', x: -11, y: VILLAGE_GROUND_Y + 1, z: -5 },
  { id: 'planter_6', x: -11, y: VILLAGE_GROUND_Y + 1, z: 4 },
  { id: 'planter_7', x: 25, y: VILLAGE_GROUND_Y + 1, z: -1 },
  { id: 'planter_8', x: 25, y: VILLAGE_GROUND_Y + 1, z: 5 },
  { id: 'planter_9', x: -5, y: 20, z: -12 },
  { id: 'planter_10', x: 3, y: 20, z: -12 },
];

export const FENCES: FenceDef[] = [
  // Riverbank safety fences between bridges
  { id: 'fence_s1', x: 9, y: VILLAGE_GROUND_Y + 1, z: -5, axis: 'z' },
  { id: 'fence_s2', x: 9, y: VILLAGE_GROUND_Y + 1, z: -4, axis: 'z' },
  { id: 'fence_s3', x: 9, y: VILLAGE_GROUND_Y + 1, z: -3, axis: 'z' },
  // Farm borders
  { id: 'fence_f1', x: -42, y: 16, z: 3, axis: 'z' },
  { id: 'fence_f2', x: -42, y: 16, z: 4, axis: 'z' },
  { id: 'fence_f3', x: 49, y: 16, z: -2, axis: 'z' },
  { id: 'fence_f4', x: 49, y: 16, z: -1, axis: 'z' },
];

export const LANTERNS: LanternDef[] = [
  // Plaza & bell
  { id: 'lantern_plaza_nw', x: -5.5, y: VILLAGE_GROUND_Y + 3.2, z: -5.5, hangingFromY: VILLAGE_GROUND_Y + 3.6 },
  { id: 'lantern_plaza_ne', x: 6.5, y: VILLAGE_GROUND_Y + 3.2, z: -5.5, hangingFromY: VILLAGE_GROUND_Y + 3.6 },
  { id: 'lantern_plaza_sw', x: -5.5, y: VILLAGE_GROUND_Y + 3.2, z: 7.5, hangingFromY: VILLAGE_GROUND_Y + 3.6 },
  { id: 'lantern_plaza_se', x: 6.5, y: VILLAGE_GROUND_Y + 3.2, z: 7.5, hangingFromY: VILLAGE_GROUND_Y + 3.6 },
  { id: 'lantern_bell_w', x: -1.5, y: VILLAGE_GROUND_Y + 4.4, z: 2.5, hangingFromY: VILLAGE_GROUND_Y + 4.8 },
  { id: 'lantern_bell_e', x: 2.5, y: VILLAGE_GROUND_Y + 4.4, z: 2.5, hangingFromY: VILLAGE_GROUND_Y + 4.8 },
  // Arched stone bridges
  { id: 'lantern_bc_w', x: 9.5, y: VILLAGE_GROUND_Y + 3.1, z: -0.2, hangingFromY: VILLAGE_GROUND_Y + 3.5 },
  { id: 'lantern_bc_e', x: 25.5, y: VILLAGE_GROUND_Y + 3.1, z: 4.2, hangingFromY: VILLAGE_GROUND_Y + 3.5 },
  { id: 'lantern_bs_w', x: 9.5, y: VILLAGE_GROUND_Y + 3.1, z: 16.5, hangingFromY: VILLAGE_GROUND_Y + 3.5 },
  { id: 'lantern_bs_e', x: 25.5, y: VILLAGE_GROUND_Y + 3.1, z: 19.5, hangingFromY: VILLAGE_GROUND_Y + 3.5 },
  { id: 'lantern_bn_w', x: 7.5, y: 22.1, z: -21.5, hangingFromY: 22.5 },
  { id: 'lantern_bn_e', x: 24.5, y: 22.1, z: -18.5, hangingFromY: 22.5 },
  // South gatehouse lanterns
  { id: 'lantern_gate_w', x: -2.5, y: VILLAGE_GROUND_Y + 4.2, z: 24.5 },
  { id: 'lantern_gate_e', x: 3.5, y: VILLAGE_GROUND_Y + 4.2, z: 24.5 },
  // Town Hall entrance lanterns
  { id: 'lantern_th_w', x: -3.5, y: 22.5, z: -12.5 },
  { id: 'lantern_th_e', x: 2.5, y: 22.5, z: -12.5 },
  // Selected house entrances
  ...HOUSES.slice(0, 10).map((h) => ({
    id: `lantern_${h.id}`,
    x: h.doorX + (h.facing === 'S' ? 1.5 : h.facing === 'N' ? -0.5 : h.facing === 'E' ? 1.5 : -0.5),
    y: h.floorY + 3.3,
    z: h.doorZ + (h.facing === 'S' ? 1.5 : h.facing === 'N' ? -0.5 : h.facing === 'E' ? 1.5 : -0.5),
  })),
];

// Tall framing spruce conifers around the walls & mountain ridges (never blocking castle/plaza)
export const SENTINEL_TREES: SentinelTreeDef[] = [
  { x: -42, z: -30, height: 30, seed: 0.14 },
  { x: -44, z: -18, height: 28, seed: 0.31 },
  { x: -43, z: 24, height: 29, seed: 0.58 },
  { x: -28, z: 32, height: 27, seed: 0.44 },
  { x: -12, z: 34, height: 26, seed: 0.72 },
  { x: 28, z: 34, height: 28, seed: 0.25 },
  { x: 48, z: 22, height: 30, seed: 0.63 },
  { x: 50, z: -20, height: 31, seed: 0.81 },
  { x: 49, z: -36, height: 32, seed: 0.39 },
  { x: -32, z: -48, height: 29, seed: 0.52 },
  { x: 44, z: -48, height: 31, seed: 0.19 },
];

export function isOnBridge(wx: number, wz: number): BridgeDef | null {
  for (const b of BRIDGES) {
    const half = Math.floor(b.widthZ / 2);
    if (wx >= b.startX && wx <= b.endX && wz >= b.centerZ - half && wz <= b.centerZ + half) {
      return b;
    }
  }
  return null;
}

export function isInHouseFootprint(wx: number, wz: number, padding = 0): boolean {
  for (const h of HOUSES) {
    if (
      wx >= h.x - padding &&
      wx < h.x + h.w + padding &&
      wz >= h.z - padding &&
      wz < h.z + h.d + padding
    ) {
      return true;
    }
  }
  return false;
}

export function isOnVillagePath(wx: number, wz: number): boolean {
  const pd = Math.hypot(wx - PLAZA_CENTER_X, wz - PLAZA_CENTER_Z);
  if (pd <= PLAZA_RADIUS - 0.5) return true;
  // Main South Road leading cleanly through Main Gatehouse (x=-2..2, z=-10..34)
  if (wx >= -2 && wx <= 2 && wz >= -12 && wz <= 36) return true;
  // Cross road to Center Bridge & West Houses
  if (wz >= 0 && wz <= 4 && wx >= -30 && wx <= 36) return true;
  // South Harbor road
  if (wz >= 16 && wz <= 20 && wx >= -26 && wx <= 34) return true;
  // Mid Terrace walkway in front of Town Hall
  if (wz >= -13 && wz <= -10 && wx >= -32 && wx <= 34) return true;
  // Upper Terrace walkway
  if (wz >= -27 && wz <= -25 && wx >= -34 && wx <= 40) return true;
  // East bank walkway
  if (wx >= 24 && wx <= 27 && wz >= -20 && wz <= 20) return true;
  return false;
}

export function isInFarmZone(wx: number, wz: number, padding = 0): boolean {
  for (const f of FARMS) {
    if (
      wx >= f.x0 - padding &&
      wx <= f.x1 + padding &&
      wz >= f.z0 - padding &&
      wz <= f.z1 + padding
    ) {
      return true;
    }
  }
  if (
    wx >= RED_BARN.x0 - 2 - padding &&
    wx <= RED_BARN.x0 + RED_BARN.w + 2 + padding &&
    wz >= RED_BARN.z0 - 2 - padding &&
    wz <= RED_BARN.z0 + RED_BARN.d + 2 + padding
  ) {
    return true;
  }
  for (const wm of WINDMILLS) {
    if (Math.hypot(wx - wm.x, wz - wm.z) <= 6 + padding) return true;
  }
  return false;
}

export function isVillageExclusionZone(wx: number, wz: number): boolean {
  // Inside or just outside the fortified walled city
  if (wx >= -41 && wx <= 48 && wz >= -58 && wz <= 31) return true;
  // Keep clear road exiting South Gatehouse
  if (wx >= -5 && wx <= 5 && wz >= 24 && wz <= 42) return true;
  // Keep farm fields, red barn, and windmills completely clear of forest trees
  if (isInFarmZone(wx, wz, 3)) return true;
  if (isInsideStream(wx, wz, 3.0)) return true;
  return false;
}

export function getWaterfallHeightAt(wx: number, wz: number): number | null {
  if (wx >= WATERFALL_X_MIN && wx <= WATERFALL_X_MAX && wz === WATERFALL_Z) {
    return WATERFALL_TOP_Y;
  }
  return null;
}
