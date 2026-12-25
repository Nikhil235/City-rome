export type QualityPreset = 'low' | 'medium' | 'high';
export type GameMode = 'survival' | 'hardcore' | 'creative' | 'adventure' | 'spectator';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';

export interface GameSettings {
  renderDistance: number;
  shadows: boolean;
  quality: QualityPreset;
  gameMode: GameMode;
  difficulty: Difficulty;
}

export type SurfaceType = 'grass' | 'wood' | 'stone' | 'water';

export interface MeshBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tiles: Float32Array;
  colors: Float32Array;
  emissives: Float32Array;
  indices: Uint32Array;
}

export interface TreeAnchor {
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
  seed: number;
}

export interface ChunkRequest {
  type: 'generate';
  cx: number;
  cz: number;
  seed: number;
  overrides?: Array<[number, number]>; // [localIndex, blockId]
}

export interface ChunkResponse {
  type: 'generated';
  cx: number;
  cz: number;
  voxels: Uint8Array;
  opaque: MeshBuffers;
  cutout: MeshBuffers;
  water: MeshBuffers;
  trees: TreeAnchor[];
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  id?: string;
}

export interface PropBox extends AABB {
  surface: SurfaceType;
  active: boolean;
}

export type AgentTaskType =
  | 'patrol'
  | 'follow'
  | 'chop_wood'
  | 'mine_stone'
  | 'harvest_crops'
  | 'light_area'
  | 'guard';

export interface AgentAvatarInfo {
  id: string;
  name: string;
  role: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  status: string;
  inWater: boolean;
  grounded: boolean;
  task: AgentTaskType;
  taskLabel: string;
  taskProgress: number;
  taskGoal: number;
}

export interface AgentStepInput {
  forward?: number;
  strafe?: number;
  sprint?: boolean;
  jump?: boolean;
  interact?: boolean;
  steps?: number;
  dt?: number;
}

export interface AgentStepResult {
  id: string;
  x: number;
  y: number;
  z: number;
  movedDist: number;
  hitHorizontal: boolean;
  steppedUp: boolean;
  grounded: boolean;
  inWater: boolean;
  surface: SurfaceType;
  interacted: string | null;
}

export interface GameDebugBridge {
  isReady(): boolean;
  getPlayerState(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    grounded: boolean;
    inWater: boolean;
    firstPerson: boolean;
    pointerLocked: boolean;
    paused: boolean;
    settingsOpen: boolean;
  };
  teleport(x: number, y: number, z: number, yaw?: number, pitch?: number): void;
  setRenderDistance(dist: number): void;
  setTimeOfDay(t: number): void;
  getRenderStats(): {
    drawCalls: number;
    triangles: number;
    chunksLoaded: number;
  };
  getAgentAvatars(): AgentAvatarInfo[];
  placeAgent(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw?: number,
    pitch?: number,
    status?: string,
  ): AgentAvatarInfo | null;
  setAgentStatus(id: string, status: string): void;
  talkToAgent(id: string): boolean;
  assignAgentTask(id: string, task: AgentTaskType): AgentAvatarInfo | null;
  stepAgent(id: string, input: AgentStepInput): AgentStepResult | null;
  followAgent(id: string | null, view?: 'first-person' | 'third-person'): void;
  getNpcs(): Array<{
    id: string;
    name: string;
    role: string;
    action: string;
    thought: string;
    speech: string;
    x: number;
    y: number;
    z: number;
    indoors: boolean;
  }>;
  getMobs(): Array<{
    id: string;
    kind: string;
    name: string;
    hostile: boolean;
    active: boolean;
    state: string;
    hp: number;
    x: number;
    y: number;
    z: number;
  }>;
  ringBell(): void;
  setGameMode(mode: GameMode): void;
  setDifficulty(diff: Difficulty): void;
  getSurvivalState(): {
    gameMode: GameMode;
    difficulty: Difficulty;
    health: number;
    hunger: number;
    dead: boolean;
    hardcoreDead: boolean;
    canSprint: boolean;
    flying: boolean;
  };
  setHunger(value: number): void;
  damagePlayer(amount: number, cause?: string): void;
  giveItem(itemId: string, count?: number): void;
  addXp(amount: number): void;
  getFullState(): {
    armorPoints: number;
    air: number;
    xpLevel: number;
    animalCount: number;
    spawnPoint: { x: number; y: number; z: number } | null;
    sneaking: boolean;
  };
  saveNow(): Promise<boolean>;
  clearSave(): Promise<boolean>;
  getDistrict(): string;
  getVehicleCount(): number;
}

declare global {
  interface Window {
    __GAME__?: GameDebugBridge;
  }
}
