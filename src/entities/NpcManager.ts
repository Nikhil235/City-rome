import * as THREE from 'three';
import { VILLAGE_GROUND_Y } from '../config';
import { moveWithCollisions } from '../player/Collision';
import { PlayerModel, type CharacterPose, type HumanoidColors } from '../player/PlayerModel';
import type { ChunkManager } from '../world/ChunkManager';
import type { PropsManager } from '../world/PropsManager';
import { BENCHES, HOUSES, type HouseDef } from '../world/villageLayout';
import { findVoxelPath, type PathNode } from './VoxelPathfinder';

export type NpcActionType =
  | 'WORK_AT_SITE'
  | 'SOCIALIZE'
  | 'GREET_PLAYER'
  | 'SIT_ON_BENCH'
  | 'PATROL_VILLAGE'
  | 'GO_HOME_AND_REST'
  | 'FLEE_INDOORS';

export interface NpcSnapshot {
  id: string;
  name: string;
  role: string;
  personality: string;
  homeId: string;
  questId: string;
  action: NpcActionType;
  thought: string;
  speech: string;
  x: number;
  y: number;
  z: number;
  indoors: boolean;
  recentMemory: string[];
}

interface NpcPreset {
  id: string;
  name: string;
  role: string;
  personality: string;
  homeId: string;
  questId: string;
  badgeColor: string;
  startX: number;
  startZ: number;
  workSpot: { x: number; z: number; label: string };
  patrolSpots: Array<{ x: number; z: number }>;
  workLines: string[];
  greetLines: string[];
  nightLines: string[];
  colors: HumanoidColors;
}

interface NpcAgent {
  preset: NpcPreset;
  home: HouseDef;
  model: PlayerModel;
  bubbleCanvas: HTMLCanvasElement;
  bubbleCtx: CanvasRenderingContext2D;
  bubbleTex: THREE.CanvasTexture;
  bubbleSprite: THREE.Sprite;
  lastBubbleKey: string;

  x: number;
  y: number;
  z: number;
  yaw: number;
  baseSpeed: number;

  action: NpcActionType;
  thought: string;
  speech: string;
  speechTimer: number;
  actionTimer: number;

  path: PathNode[];
  pathIdx: number;
  goalX: number;
  goalZ: number;
  repathCooldown: number;
  stuckTimer: number;
  lastProgressX: number;
  lastProgressZ: number;

  seatedBenchId: string | null;
  patrolCursor: number;
  lookOffset: number;
  recentMemory: string[];
}

export interface NpcWorldContext {
  playerPos: THREE.Vector3;
  timeOfDay: number;
  nightFactor: number;
  mobs: Array<{ x: number; z: number; hostile: boolean }>;
}

const NPC_PRESETS: NpcPreset[] = [
  {
    id: 'alden',
    name: 'Alden',
    role: 'Village Mason',
    personality: 'pragmatic, proud craftsman who loves stone & timber',
    homeId: 'house_nw',
    questId: 'quest_mason',
    badgeColor: '#e09f5a',
    startX: -2.5,
    startZ: -2.5,
    workSpot: { x: -4.5, z: -6.5, label: 'inspecting plaza stonework' },
    patrolSpots: [
      { x: -2.5, z: -2.5 },
      { x: -10.5, z: -7.5 },
      { x: 2.5, z: 4.5 },
    ],
    workLines: ['Solid stonework keeps the forest damp out.', 'Checking mortar along the plaza.'],
    greetLines: ['Good day, traveler! Need fresh bricks?', 'Fine timber and stone around here!'],
    nightLines: ['Heading home before the forest chills.', 'Locking up for the night.'],
    colors: {
      skin: 0xd9b08c,
      hair: 0x4a311f,
      tunic: 0x7c4632,
      tunicAccent: 0x472d1b,
      pants: 0x3f3c38,
      boots: 0x261c14,
    },
  },
  {
    id: 'mira',
    name: 'Mira',
    role: 'Herbalist',
    personality: 'curious, warm botanist tending moss and planters',
    homeId: 'house_west',
    questId: 'quest_herbalist',
    badgeColor: '#6fcf7c',
    startX: -8.5,
    startZ: 2.5,
    workSpot: { x: -8.5, z: 2.5, label: 'tending herb planters' },
    patrolSpots: [
      { x: -8.5, z: 2.5 },
      { x: -9.8, z: 3.5 },
      { x: 5.5, z: -5.2 },
    ],
    workLines: ['Roof moss thrives in this golden mist!', 'Watering the plaza planters.'],
    greetLines: ['Hello! The forest herbs smell lovely today.', 'Have you seen the moss by the stream?'],
    nightLines: ['Lanterns are glowing — time for warm tea.', 'Best stay near the lantern light!'],
    colors: {
      skin: 0xe4bf9e,
      hair: 0x6e3d23,
      tunic: 0x3f6e52,
      tunicAccent: 0xc2a978,
      pants: 0x473f36,
      boots: 0x2b1f17,
    },
  },
  {
    id: 'bram',
    name: 'Bram',
    role: 'Bridge Warden',
    personality: 'vigilant, brave protector watching the bridges and woods',
    homeId: 'house_east_center',
    questId: 'quest_watch',
    badgeColor: '#6ba8e5',
    startX: 15.5,
    startZ: 2.0,
    workSpot: { x: 14.5, z: 2.0, label: 'guarding center bridge' },
    patrolSpots: [
      { x: 14.5, z: 2.0 },
      { x: 15.5, z: 18.0 },
      { x: 3.5, z: 1.5 },
    ],
    workLines: ['All quiet across the eastern bridge.', 'Keeping watch over the stream crossing.'],
    greetLines: ['Stay sharp near the outer pines after dusk!', 'Ring the plaza bell if trouble stirs!'],
    nightLines: ['Night watch on duty — stick to the lanterns.', 'Eyes on the treeline...'],
    colors: {
      skin: 0xcfa37c,
      hair: 0x2d2420,
      tunic: 0x3b5875,
      tunicAccent: 0x8f7449,
      pants: 0x3b332b,
      boots: 0x241a13,
    },
  },
  {
    id: 'lina',
    name: 'Lina',
    role: 'Bell Keeper',
    personality: 'cheerful, expressive caretaker of the central bell & lanterns',
    homeId: 'house_north',
    questId: 'quest_bell',
    badgeColor: '#f2cb57',
    startX: 1.5,
    startZ: -1.5,
    workSpot: { x: 1.8, z: 2.5, label: 'polishing the village bell' },
    patrolSpots: [
      { x: 1.8, z: 2.5 },
      { x: 0.5, z: -12.5 },
      { x: -3.2, z: 2.5 },
    ],
    workLines: ['One ring of this bell warns the whole valley!', 'Checking the plaza lanterns.'],
    greetLines: ['Welcome! Give the bronze bell a test ring!', 'Isn’t the sunlight through the pines magic?'],
    nightLines: ['Heading in! Don’t forget to admire the lanterns.', 'Goodnight, plaza!'],
    colors: {
      skin: 0xe6c4a4,
      hair: 0x291e17,
      tunic: 0x997336,
      tunicAccent: 0x4b3822,
      pants: 0x3d3b38,
      boots: 0x261d16,
    },
  },
  {
    id: 'toma',
    name: 'Toma',
    role: 'Stream Angler',
    personality: 'calm, observant angler who watches the waterfall & river',
    homeId: 'house_east_north',
    questId: 'quest_waterfall',
    badgeColor: '#56c7d6',
    startX: 25.5,
    startZ: 1.5,
    workSpot: { x: 25.5, z: 1.5, label: 'watching the river docks' },
    patrolSpots: [
      { x: 25.5, z: 1.5 },
      { x: 11.5, z: 10.5 },
      { x: 24.5, z: -14.5 },
    ],
    workLines: ['Clear cold water straight from the cliff falls.', 'Trout love the shade under the bridge.'],
    greetLines: ['Follow the stream north to see the great waterfall!', 'Careful swimming — current’s brisk!'],
    nightLines: ['Stream sounds louder under the stars.', 'Retiring to the east bank cottage.'],
    colors: {
      skin: 0xd5a983,
      hair: 0x5c4633,
      tunic: 0x3d686e,
      tunicAccent: 0x3d2a22,
      pants: 0x383430,
      boots: 0x231912,
    },
  },
  {
    id: 'elda',
    name: 'Elda',
    role: 'Village Elder',
    personality: 'wise, gentle storyteller who remembers the giant conifers sprouting',
    homeId: 'house_sw',
    questId: 'quest_bell',
    badgeColor: '#c397e8',
    startX: -4.5,
    startZ: 8.5,
    workSpot: { x: -3.2, z: 2.5, label: 'resting by the plaza' },
    patrolSpots: [
      { x: -3.2, z: 2.5 },
      { x: -9.5, z: 9.5 },
      { x: 0.5, z: 6.5 },
    ],
    workLines: ['These giant redwoods have sheltered us for ages.', 'Peaceful afternoon in the square.'],
    greetLines: ['Blessings, traveler. Press E anytime to chat!', 'Our doors are always open to friends.'],
    nightLines: ['Old bones need a warm hearth at night.', 'Rest well, young one.'],
    colors: {
      skin: 0xdfba98,
      hair: 0x99928a,
      tunic: 0x62466e,
      tunicAccent: 0xb89a64,
      pants: 0x443d35,
      boots: 0x2b2017,
    },
  },
  {
    id: 'oren',
    name: 'Oren',
    role: 'Timberwright',
    personality: 'hardworking, friendly carpenter repairing bridges & fences',
    homeId: 'house_se',
    questId: 'quest_mason',
    badgeColor: '#d98a5f',
    startX: 25.5,
    startZ: 15.0,
    workSpot: { x: 25.5, z: 14.0, label: 'checking east timber fences' },
    patrolSpots: [
      { x: 25.5, z: 14.0 },
      { x: 25.5, z: 18.0 },
      { x: 4.5, z: 2.5 },
    ],
    workLines: ['Dark oak beams never rot, even in river mist.', 'Checking bridge planks for wear.'],
    greetLines: ['Got spare oak logs? I’m always trading timber!', 'Try building with dark oak and plaster!'],
    nightLines: ['Tools down — heading inside.', 'Safe behind sturdy oak doors.'],
    colors: {
      skin: 0xd1a47e,
      hair: 0x38281c,
      tunic: 0x634d36,
      tunicAccent: 0x8c6239,
      pants: 0x342f2a,
      boots: 0x211812,
    },
  },
];

function houseInteriorCenter(h: HouseDef): { x: number; y: number; z: number } {
  return {
    x: h.x + h.w * 0.5,
    y: h.floorY + 1,
    z: h.z + h.d * 0.5,
  };
}

function isPointInsideHouse(x: number, z: number, h: HouseDef): boolean {
  return x > h.x + 0.8 && x < h.x + h.w - 0.8 && z > h.z + 0.8 && z < h.z + h.d - 0.8;
}

export class NpcManager {
  public readonly group = new THREE.Group();
  private readonly npcs: NpcAgent[] = [];
  private readonly chunks: ChunkManager;
  private readonly props: PropsManager;

  private bellAlarmTimer = 0;
  private brainPollTimer = 14.0; // First OpenRouter poll waits 14s after boot
  private brainInFlight = false;
  private elapsed = 0;
  private lastServedModel = 'utility-ai';

  constructor(chunks: ChunkManager, props: PropsManager) {
    this.chunks = chunks;
    this.props = props;

    NPC_PRESETS.forEach((preset, idx) => {
      const home = HOUSES.find((h) => h.id === preset.homeId) || HOUSES[idx % HOUSES.length];
      const model = new PlayerModel(preset.colors, true);
      model.group.position.set(preset.startX, VILLAGE_GROUND_Y + 1, preset.startZ);

      const bubbleCanvas = document.createElement('canvas');
      bubbleCanvas.width = 288;
      bubbleCanvas.height = 72;
      const bubbleCtx = bubbleCanvas.getContext('2d')!;
      const bubbleTex = new THREE.CanvasTexture(bubbleCanvas);
      bubbleTex.magFilter = THREE.NearestFilter;
      bubbleTex.minFilter = THREE.NearestFilter;
      bubbleTex.generateMipmaps = false;

      const bubbleSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: bubbleTex,
          transparent: true,
          depthWrite: false,
        }),
      );
      bubbleSprite.scale.set(2.5, 0.62, 1);
      bubbleSprite.position.set(0, 2.38, 0);
      bubbleSprite.visible = false;
      model.group.add(bubbleSprite);

      this.group.add(model.group);

      const npc: NpcAgent = {
        preset,
        home,
        model,
        bubbleCanvas,
        bubbleCtx,
        bubbleTex,
        bubbleSprite,
        lastBubbleKey: '',
        x: preset.startX,
        y: VILLAGE_GROUND_Y + 1,
        z: preset.startZ,
        yaw: 0,
        baseSpeed: 1.75 + (idx % 3) * 0.16,
        action: idx % 2 === 0 ? 'WORK_AT_SITE' : 'PATROL_VILLAGE',
        thought: preset.workSpot.label,
        speech: '',
        speechTimer: 0,
        actionTimer: 6 + idx * 2.3,
        path: [],
        pathIdx: 0,
        goalX: preset.workSpot.x,
        goalZ: preset.workSpot.z,
        repathCooldown: 0.4 + idx * 0.25,
        stuckTimer: 0,
        lastProgressX: preset.startX,
        lastProgressZ: preset.startZ,
        seatedBenchId: null,
        patrolCursor: 0,
        lookOffset: 0,
        recentMemory: [`Started day as ${preset.role}`],
      };

      this.assignAction(npc, npc.action, '', preset.workSpot.label);
      this.npcs.push(npc);
    });
  }

  public getBrainStatus(): string {
    return this.lastServedModel;
  }

  public getPositions(): Array<{ x: number; z: number; name: string }> {
    return this.npcs.map((n) => ({ x: n.x, z: n.z, name: n.preset.name }));
  }

  public getSnapshots(): NpcSnapshot[] {
    return this.npcs.map((n) => ({
      id: n.preset.id,
      name: n.preset.name,
      role: n.preset.role,
      personality: n.preset.personality,
      homeId: n.home.id,
      questId: n.preset.questId,
      action: n.action,
      thought: n.thought,
      speech: n.speech,
      x: Number(n.x.toFixed(2)),
      y: Number(n.y.toFixed(2)),
      z: Number(n.z.toFixed(2)),
      indoors: isPointInsideHouse(n.x, n.z, n.home),
      recentMemory: [...n.recentMemory],
    }));
  }

  public getNpcById(id: string): NpcSnapshot | null {
    const found = this.npcs.find((n) => n.preset.id === id);
    if (!found) return null;
    return {
      id: found.preset.id,
      name: found.preset.name,
      role: found.preset.role,
      personality: found.preset.personality,
      homeId: found.home.id,
      questId: found.preset.questId,
      action: found.action,
      thought: found.thought,
      speech: found.speech,
      x: found.x,
      y: found.y,
      z: found.z,
      indoors: isPointInsideHouse(found.x, found.z, found.home),
      recentMemory: [...found.recentMemory],
    };
  }

  public recordNpcMemory(id: string, memory: string): void {
    const npc = this.npcs.find((n) => n.preset.id === id);
    if (!npc) return;
    this.pushMemory(npc, memory);
  }

  public setNpcSpeech(id: string, speech: string, action?: NpcActionType): void {
    const npc = this.npcs.find((n) => n.preset.id === id);
    if (!npc) return;
    if (action) {
      this.assignAction(npc, action, speech, 'responding to player');
    } else {
      npc.speech = speech;
      npc.speechTimer = 7.0;
    }
  }

  /**
   * Behavior Manual Rule #5: Ringing the village bell triggers all villagers to run indoors!
   */
  public notifyBellRung(): void {
    this.bellAlarmTimer = 18.0;
    const alarmLines = [
      'The bell! Everyone indoors!',
      'Alarm rung — head for shelter!',
      'To the houses, quick!',
      'Bell warning! Getting inside!',
    ];
    this.npcs.forEach((npc, i) => {
      this.pushMemory(npc, 'Heard the village alarm bell ring');
      this.assignAction(
        npc,
        'FLEE_INDOORS',
        alarmLines[i % alarmLines.length],
        'running indoors (bell alarm)',
      );
      npc.actionTimer = 16.0;
    });
  }

  private pushMemory(npc: NpcAgent, item: string): void {
    if (npc.recentMemory[npc.recentMemory.length - 1] === item) return;
    npc.recentMemory.push(item);
    if (npc.recentMemory.length > 5) npc.recentMemory.shift();
  }

  private assignAction(
    npc: NpcAgent,
    action: NpcActionType,
    speech = '',
    thought = '',
  ): void {
    npc.action = action;
    npc.seatedBenchId = null;
    if (thought) npc.thought = thought;
    if (speech) {
      npc.speech = speech;
      npc.speechTimer = 6.5;
    }

    if (action === 'FLEE_INDOORS' || action === 'GO_HOME_AND_REST') {
      const inside = houseInteriorCenter(npc.home);
      npc.goalX = inside.x;
      npc.goalZ = inside.z;
      npc.actionTimer = action === 'FLEE_INDOORS' ? 16.0 : 24.0;
    } else if (action === 'WORK_AT_SITE') {
      npc.goalX = npc.preset.workSpot.x;
      npc.goalZ = npc.preset.workSpot.z;
      npc.thought = thought || npc.preset.workSpot.label;
      npc.actionTimer = 14 + Math.random() * 10;
    } else if (action === 'PATROL_VILLAGE') {
      npc.patrolCursor = (npc.patrolCursor + 1) % npc.preset.patrolSpots.length;
      const pt = npc.preset.patrolSpots[npc.patrolCursor];
      npc.goalX = pt.x;
      npc.goalZ = pt.z;
      npc.thought = thought || 'patrolling village';
      npc.actionTimer = 12 + Math.random() * 8;
    } else if (action === 'SIT_ON_BENCH') {
      const bench = BENCHES[Math.floor(Math.random() * BENCHES.length)];
      npc.seatedBenchId = bench.id;
      npc.goalX = bench.x;
      npc.goalZ = bench.z;
      npc.thought = thought || 'resting on a bench';
      npc.actionTimer = 12 + Math.random() * 8;
    } else if (action === 'SOCIALIZE') {
      const partner = this.npcs.find(
        (other) => other !== npc && !isPointInsideHouse(other.x, other.z, other.home),
      );
      if (partner) {
        npc.goalX = partner.x + (Math.random() - 0.5) * 2.2;
        npc.goalZ = partner.z + (Math.random() - 0.5) * 2.2;
        npc.thought = thought || `chatting with ${partner.preset.name}`;
      } else {
        npc.goalX = 0.5 + (Math.random() - 0.5) * 5;
        npc.goalZ = 0.5 + (Math.random() - 0.5) * 5;
        npc.thought = thought || 'visiting the plaza';
      }
      npc.actionTimer = 10 + Math.random() * 7;
    } else if (action === 'GREET_PLAYER') {
      npc.thought = thought || 'greeting traveler';
      npc.actionTimer = 6.5;
    }

    npc.path = [];
    npc.pathIdx = 0;
    npc.repathCooldown = 0;
  }

  /**
   * Instant 0ms local Utility-AI fallback following the Character Behavior Manual.
   */
  private chooseLocalUtilityAction(npc: NpcAgent, ctx: NpcWorldContext): void {
    // 1. Emergency overrides: bell alarm or nearby hostile mob
    if (this.bellAlarmTimer > 0) {
      this.assignAction(npc, 'FLEE_INDOORS', 'Staying inside till it’s clear!', 'sheltering from alarm');
      return;
    }

    const mobNear = ctx.mobs.some((m) => m.hostile && Math.hypot(m.x - npc.x, m.z - npc.z) < 12.5);
    if (mobNear) {
      this.pushMemory(npc, 'Spotted a forest creature near the village');
      this.assignAction(npc, 'FLEE_INDOORS', 'Something’s out in the pines!', 'fleeing threat');
      return;
    }

    // 2. Nighttime schedule
    if (ctx.nightFactor > 0.48) {
      if (npc.preset.id === 'bram' && Math.random() < 0.55) {
        const line = npc.preset.nightLines[Math.floor(Math.random() * npc.preset.nightLines.length)];
        this.assignAction(npc, 'PATROL_VILLAGE', line, 'night bridge watch');
      } else {
        const line =
          !isPointInsideHouse(npc.x, npc.z, npc.home) && Math.random() < 0.65
            ? npc.preset.nightLines[Math.floor(Math.random() * npc.preset.nightLines.length)]
            : '';
        this.assignAction(npc, 'GO_HOME_AND_REST', line, 'resting indoors');
      }
      return;
    }

    // 3. Player nearby -> greet occasionally
    const playerDist = Math.hypot(ctx.playerPos.x - npc.x, ctx.playerPos.z - npc.z);
    if (playerDist < 6.2 && Math.random() < 0.42) {
      const line = npc.preset.greetLines[Math.floor(Math.random() * npc.preset.greetLines.length)];
      this.assignAction(npc, 'GREET_PLAYER', line, 'greeting player');
      npc.goalX = npc.x;
      npc.goalZ = npc.z;
      return;
    }

    // 4. Daytime / Evening routine mix
    const roll = Math.random();
    const isEvening = ctx.timeOfDay > 0.62 && ctx.timeOfDay < 0.77;
    if (isEvening && roll < 0.45) {
      this.assignAction(npc, 'SOCIALIZE', 'Lovely golden evening in the square.', 'evening chat');
    } else if (isEvening && roll < 0.72) {
      this.assignAction(npc, 'SIT_ON_BENCH', '', 'relaxing on bench');
    } else if (roll < 0.52) {
      const line =
        Math.random() < 0.55
          ? npc.preset.workLines[Math.floor(Math.random() * npc.preset.workLines.length)]
          : '';
      this.assignAction(npc, 'WORK_AT_SITE', line, npc.preset.workSpot.label);
    } else if (roll < 0.8) {
      this.assignAction(npc, 'PATROL_VILLAGE', '', 'strolling the paths');
    } else {
      this.assignAction(npc, 'SOCIALIZE', '', 'catching up with neighbors');
    }
  }

  private getTimePhaseLabel(timeOfDay: number, nightFactor: number): string {
    if (nightFactor > 0.5) return 'night';
    if (timeOfDay < 0.36) return 'morning';
    if (timeOfDay > 0.64) return 'evening';
    return 'day';
  }

  private async pollOpenRouterBrain(ctx: NpcWorldContext): Promise<void> {
    if (this.brainInFlight) return;
    this.brainInFlight = true;

    try {
      const timePhase = this.getTimePhaseLabel(ctx.timeOfDay, ctx.nightFactor);
      const mobsNearby = ctx.mobs.filter((m) => m.hostile).length;
      const payload = {
        timePhase,
        bellAlarm: this.bellAlarmTimer > 0,
        mobsNearby,
        villagers: this.npcs.map((n) => ({
          id: n.preset.id,
          name: n.preset.name,
          role: n.preset.role,
          personality: n.preset.personality,
          currentAction: n.action,
          indoors: isPointInsideHouse(n.x, n.z, n.home),
          distToPlayer: Number(Math.hypot(ctx.playerPos.x - n.x, ctx.playerPos.z - n.z).toFixed(1)),
          recentMemory: n.recentMemory,
        })),
      };

      const res = await fetch('/api/npc-brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        servedModel?: string;
        decisions?: Record<string, { action: NpcActionType; speech?: string; thought?: string }>;
      };
      if (!data.ok || !data.decisions) return;

      this.lastServedModel = data.servedModel || 'openrouter';
      for (const npc of this.npcs) {
        // Don't override active bell-alarm sprint indoors
        if (this.bellAlarmTimer > 0 && npc.action === 'FLEE_INDOORS') continue;
        const d = data.decisions[npc.preset.id];
        if (!d || !d.action) continue;
        this.pushMemory(npc, `Decided to ${d.action.toLowerCase().replace(/_/g, ' ')}`);
        this.assignAction(npc, d.action, d.speech || '', d.thought || '');
      }
    } catch {
      // Silent fallback to local Utility-AI (keeps browser console 100% warning/error free)
    } finally {
      this.brainInFlight = false;
    }
  }

  private handleDoorsNearNpc(npc: NpcAgent): void {
    const insideHome = isPointInsideHouse(npc.x, npc.z, npc.home);
    const wantsIndoors = npc.action === 'FLEE_INDOORS' || npc.action === 'GO_HOME_AND_REST';

    for (const h of HOUSES) {
      const doorCenterX = h.doorX + 0.5;
      const doorCenterZ = h.doorZ + 0.5;
      const dist = Math.hypot(npc.x - doorCenterX, npc.z - doorCenterZ);
      const isOpen = this.props.isDoorOpen(h.id);

      // Open a closed door when approaching to pass through
      if (dist < 1.85 && !isOpen) {
        const headingTowardDoor =
          Math.hypot(npc.goalX - doorCenterX, npc.goalZ - doorCenterZ) < 6.0 ||
          isPointInsideHouse(npc.x, npc.z, h) !== isPointInsideHouse(npc.goalX, npc.goalZ, h);
        if (headingTowardDoor) {
          this.props.toggleDoor(h.id);
        }
      }

      // Close own front door once safely inside for night / alarm
      if (h.id === npc.home.id && wantsIndoors && insideHome && isOpen && dist > 1.35) {
        this.props.toggleDoor(h.id);
      }
    }
  }

  private updateBubble(npc: NpcAgent, distToPlayer: number, camera?: THREE.Camera): void {
    const showSpeech = npc.speechTimer > 0 && npc.speech.length > 0;
    const showTag = distToPlayer < 13.5;

    if (!showSpeech && !showTag) {
      npc.bubbleSprite.visible = false;
      return;
    }

    npc.bubbleSprite.visible = true;
    if (camera) {
      // Fade the floating tag/speech bubble when the camera is right next to the villager.
      const d = Math.hypot(
        camera.position.x - npc.x,
        camera.position.y - (npc.y + 2.38),
        camera.position.z - npc.z,
      );
      npc.bubbleSprite.material.opacity = THREE.MathUtils.smoothstep(d, 1.4, 4.0);
    }
    const line1 = `${npc.preset.name} · ${npc.preset.role}`;
    const line2 = showSpeech ? `"${npc.speech}"` : npc.thought;
    const key = `${showSpeech ? 'S' : 'T'}|${line1}|${line2}`;
    if (key === npc.lastBubbleKey) return;
    npc.lastBubbleKey = key;

    const ctx = npc.bubbleCtx;
    const w = npc.bubbleCanvas.width;
    const h = npc.bubbleCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = showSpeech ? 'rgba(26, 22, 16, 0.9)' : 'rgba(18, 20, 22, 0.72)';
    ctx.fillRect(4, 4, w - 8, h - 8);
    ctx.strokeStyle = showSpeech ? '#f0c96b' : npc.preset.badgeColor;
    ctx.lineWidth = showSpeech ? 3 : 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.textAlign = 'center';
    ctx.fillStyle = npc.preset.badgeColor;
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(line1, w / 2, 27);

    ctx.fillStyle = showSpeech ? '#fff5dc' : '#dfd6c3';
    ctx.font = showSpeech
      ? 'italic 14px system-ui, -apple-system, sans-serif'
      : '13px system-ui, -apple-system, sans-serif';
    const clipped = line2.length > 34 ? `${line2.slice(0, 33)}…` : line2;
    ctx.fillText(clipped, w / 2, 50);

    npc.bubbleTex.needsUpdate = true;
  }

  public update(dt: number, worldCtx?: NpcWorldContext, camera?: THREE.Camera): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;
    if (this.bellAlarmTimer > 0) {
      this.bellAlarmTimer = Math.max(0, this.bellAlarmTimer - clampedDt);
    }

    const ctx: NpcWorldContext = worldCtx ?? {
      playerPos: new THREE.Vector3(0, 15, 10),
      timeOfDay: 0.33,
      nightFactor: 0,
      mobs: [],
    };

    // Periodic batched OpenRouter decision cycle
    this.brainPollTimer -= clampedDt;
    if (this.brainPollTimer <= 0) {
      this.brainPollTimer = 22.0;
      void this.pollOpenRouterBrain(ctx);
    }

    // Budget at most 1 A* path search per frame across all villagers to keep frame cost < 0.2ms
    let pathSearchesRemaining = 1;

    for (const npc of this.npcs) {
      if (!this.chunks.isAreaLoaded(npc.x, npc.z, 1.0)) continue;

      if (npc.speechTimer > 0) {
        npc.speechTimer = Math.max(0, npc.speechTimer - clampedDt);
      }

      // Immediate threat reaction check (Behavior Manual Rule #2 & #3)
      if (npc.action !== 'FLEE_INDOORS') {
        const hostileClose = ctx.mobs.some(
          (m) => m.hostile && Math.hypot(m.x - npc.x, m.z - npc.z) < 12.0,
        );
        if (hostileClose) {
          this.pushMemory(npc, 'Fled indoors from a forest stalker');
          this.assignAction(npc, 'FLEE_INDOORS', 'Watch out! In the trees!', 'fleeing indoors');
        } else if (ctx.nightFactor > 0.55 && npc.action !== 'GO_HOME_AND_REST' && npc.preset.id !== 'bram') {
          this.chooseLocalUtilityAction(npc, ctx);
        }
      }

      npc.actionTimer -= clampedDt;
      if (npc.actionTimer <= 0) {
        this.chooseLocalUtilityAction(npc, ctx);
      }

      this.handleDoorsNearNpc(npc);

      const distToPlayer = Math.hypot(ctx.playerPos.x - npc.x, ctx.playerPos.z - npc.z);
      const distToGoal = Math.hypot(npc.goalX - npc.x, npc.goalZ - npc.z);

      // Head tracking when player is within 8 blocks (Behavior Manual Rule #2)
      let targetLook = 0;
      if (distToPlayer < 8.0) {
        const yawToPlayer = Math.atan2(-(ctx.playerPos.x - npc.x), -(ctx.playerPos.z - npc.z));
        let rel = yawToPlayer - npc.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        if (Math.abs(rel) < 1.25) targetLook = THREE.MathUtils.clamp(rel, -0.75, 0.75);
      }
      npc.lookOffset += (targetLook - npc.lookOffset) * Math.min(1, clampedDt * 5.0);

      // Reached destination or greeting player in place
      if (npc.action === 'GREET_PLAYER' || distToGoal < 0.75) {
        if (npc.action === 'GREET_PLAYER') {
          const yawToPlayer = Math.atan2(-(ctx.playerPos.x - npc.x), -(ctx.playerPos.z - npc.z));
          let diff = yawToPlayer - npc.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          npc.yaw += diff * Math.min(1, clampedDt * 5.0);
        }

        let pose: CharacterPose = 'idle';
        if (npc.action === 'SIT_ON_BENCH' && npc.seatedBenchId) {
          const bench = BENCHES.find((b) => b.id === npc.seatedBenchId);
          if (bench) {
            npc.yaw = bench.yaw;
            pose = 'sit';
          }
        } else if (npc.action === 'WORK_AT_SITE') {
          // Subtle work motion
          pose = Math.sin(this.elapsed * 3.0) > 0.35 ? 'walk' : 'idle';
        }

        // Settle onto ground with gravity
        const settle = moveWithCollisions(
          this.chunks,
          npc.x,
          npc.y,
          npc.z,
          0,
          -6.0 * clampedDt,
          0,
          true,
          0.31,
          1.72,
          `npc_${npc.preset.id}`,
        );
        npc.x = settle.x;
        npc.y = settle.y;
        npc.z = settle.z;

        npc.model.group.position.set(npc.x, npc.y, npc.z);
        npc.model.group.rotation.y = npc.yaw;
        npc.model.update(clampedDt, pose, pose === 'walk' ? 0.45 : 0, npc.lookOffset);
        this.updateBubble(npc, distToPlayer, camera);
        continue;
      }

      // Compute or refresh Voxel A* path
      npc.repathCooldown -= clampedDt;
      if (
        (npc.path.length === 0 || npc.pathIdx >= npc.path.length) &&
        npc.repathCooldown <= 0 &&
        pathSearchesRemaining > 0
      ) {
        pathSearchesRemaining--;
        npc.path = findVoxelPath(this.chunks, npc.x, npc.y, npc.z, npc.goalX, npc.goalZ, 360);
        npc.pathIdx = 0;
        npc.repathCooldown = 2.0 + Math.random();
      }

      const wp =
        npc.path.length > 0 && npc.pathIdx < npc.path.length
          ? npc.path[npc.pathIdx]
          : { x: npc.goalX, y: npc.y, z: npc.goalZ };

      const dx = wp.x - npc.x;
      const dz = wp.z - npc.z;
      const wpDist = Math.hypot(dx, dz);

      if (wpDist < 0.42 && npc.pathIdx < npc.path.length) {
        npc.pathIdx++;
        continue;
      }

      const nx = dx / Math.max(0.001, wpDist);
      const nz = dz / Math.max(0.001, wpDist);
      const desiredYaw = Math.atan2(-nx, -nz);
      let diff = desiredYaw - npc.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      npc.yaw += diff * Math.min(1, clampedDt * 7.0);

      const isSprinting = npc.action === 'FLEE_INDOORS';
      const moveSpeed = isSprinting ? 3.5 : npc.baseSpeed;

      const move = moveWithCollisions(
        this.chunks,
        npc.x,
        npc.y,
        npc.z,
        nx * moveSpeed * clampedDt,
        -8.0 * clampedDt,
        nz * moveSpeed * clampedDt,
        true,
        0.31,
        1.72,
        `npc_${npc.preset.id}`,
      );

      npc.x = move.x;
      npc.y = move.y;
      npc.z = move.z;

      // Edge-case unstuck check (Behavior Manual Area #6)
      npc.stuckTimer += clampedDt;
      if (npc.stuckTimer > 1.5) {
        const progressed = Math.hypot(npc.x - npc.lastProgressX, npc.z - npc.lastProgressZ);
        npc.lastProgressX = npc.x;
        npc.lastProgressZ = npc.z;
        npc.stuckTimer = 0;
        if (progressed < 0.25) {
          npc.path = [];
          npc.repathCooldown = 0.2;
          if (move.hitHorizontal) {
            this.chooseLocalUtilityAction(npc, ctx);
          }
        }
      }

      npc.model.group.position.set(npc.x, npc.y, npc.z);
      npc.model.group.rotation.y = npc.yaw;
      npc.model.update(
        clampedDt,
        isSprinting ? 'sprint' : 'walk',
        isSprinting ? 0.95 : 0.75,
        npc.lookOffset,
      );
      this.updateBubble(npc, distToPlayer, camera);
    }
  }
}
