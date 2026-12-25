import type { GameSettings } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 96;
export const WATER_LEVEL = 10;
export const VILLAGE_GROUND_Y = 14;
export const WORLD_SEED = 42197;

export const ATLAS_GRID = 8; // 8x8 tiles
export const TILE_PX = 16; // 16x16 pixels per tile -> 128x128 atlas

export const PLAYER_RADIUS = 0.34;
export const PLAYER_HEIGHT = 1.75;
export const PLAYER_EYE_HEIGHT = 1.55;
// Generic auto-step is a half-slab curb/planter lip; full 1-block rises only count on
// explicit staircase steps (see Collision.ts) so walls, railings and fence posts block.
export const PLAYER_STEP_HEIGHT = 0.6;
export const STAIR_STEP_HEIGHT = 1.0;

export const DEFAULT_SETTINGS: GameSettings = {
  renderDistance: 6,
  shadows: true,
  quality: 'medium',
  gameMode: 'survival',
  difficulty: 'normal',
};

export const WORLD_SPAWN = {
  x: 0.5,
  y: VILLAGE_GROUND_Y + 0.1,
  z: 10.5,
};
