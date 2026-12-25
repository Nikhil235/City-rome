import * as THREE from 'three';
import { PLAYER_EYE_HEIGHT, VILLAGE_GROUND_Y } from '../config';
import type { ItemId } from '../gameplay/Items';
import { isPlayerInWater, moveWithCollisions, raycastCameraDistance } from '../player/Collision';
import { PlayerModel, type CharacterPose, type HumanoidColors } from '../player/PlayerModel';
import type { AgentAvatarInfo, AgentStepInput, AgentStepResult, AgentTaskType } from '../types';
import { BlockId, isSolidBlock } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';
import type { PropsManager } from '../world/PropsManager';
import { BELL_POS, BENCHES } from '../world/villageLayout';

export const AGENT_TASK_DEFS: ReadonlyArray<{
  id: AgentTaskType;
  label: string;
  short: string;
  goal: number;
}> = [
  { id: 'follow', label: 'Follow Me', short: 'Following you', goal: 0 },
  { id: 'chop_wood', label: 'Gather Wood', short: 'Chopping wood', goal: 4 },
  { id: 'mine_stone', label: 'Mine Stone', short: 'Mining stone', goal: 4 },
  { id: 'harvest_crops', label: 'Harvest Crops', short: 'Harvesting wheat', goal: 4 },
  { id: 'light_area', label: 'Place Lanterns', short: 'Placing lanterns', goal: 4 },
  { id: 'guard', label: 'Guard Mobs', short: 'Guarding area', goal: 0 },
  { id: 'patrol', label: 'Patrol Village', short: 'Patrolling', goal: 0 },
];

const WORK_SPOTS: Record<'chop_wood' | 'mine_stone' | 'harvest_crops', Array<{ x: number; z: number }>> = {
  chop_wood: [
    { x: -10.5, z: 10.5 },
    { x: 8.5, z: 11.5 },
    { x: -11.5, z: -7.5 },
    { x: 8.5, z: -6.5 },
  ],
  mine_stone: [
    { x: 7.5, z: -8.5 },
    { x: -9.5, z: -9.5 },
    { x: 6.5, z: -12.5 },
    { x: -7.5, z: -12.5 },
  ],
  harvest_crops: [
    { x: -9.5, z: 7.5 },
    { x: 7.5, z: 7.5 },
    { x: -11.5, z: 3.5 },
    { x: -6.5, z: -6.5 },
  ],
};

const LIGHT_OFFSETS: ReadonlyArray<{ dx: number; dz: number }> = [
  { dx: 5, dz: 0 },
  { dx: -5, dz: 0 },
  { dx: 0, dz: 5 },
  { dx: 0, dz: -5 },
];

interface AgentPreset {
  id: string;
  name: string;
  role: string;
  badgeHex: string;
  beaconColor: number;
  spawn: { x: number; y: number; z: number; yaw: number };
  patrol: Array<{ x: number; z: number }>;
  colors: HumanoidColors;
}

interface AgentState {
  preset: AgentPreset;
  model: PlayerModel;
  beacon: THREE.Mesh;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D;
  labelTexture: THREE.CanvasTexture;
  labelSprite: THREE.Sprite;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  inWater: boolean;
  status: string;
  savedStatus: string;
  talking: boolean;
  externalControl: boolean;
  task: AgentTaskType;
  taskProgress: number;
  taskGoal: number;
  workTimer: number;
  travelTimer: number;
  workSpotIdx: number;
  attackCooldown: number;
  lightAnchorX: number;
  lightAnchorZ: number;
  patrolIdx: number;
  idleTimer: number;
  phase: number;
}

const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'scout',
    name: 'Scout',
    role: 'Movement & Physics',
    badgeHex: '#2dd4bf',
    beaconColor: 0x2dd4bf,
    spawn: { x: 6.5, y: VILLAGE_GROUND_Y + 1, z: 7.5, yaw: 0.45 },
    patrol: [
      { x: 6.5, z: 7.5 },
      { x: 0.5, z: 8.5 },
      { x: 8.5, z: 2.0 },
      { x: 6.5, z: -2.0 },
    ],
    colors: {
      skin: 0xdcb490,
      hair: 0x2a2018,
      tunic: 0x1d7a74,
      tunicAccent: 0xd9b055,
      pants: 0x353b42,
      boots: 0x1f1b17,
    },
  },
  {
    id: 'lumen',
    name: 'Lumen',
    role: 'Lighting & Visuals',
    badgeHex: '#fbbf24',
    beaconColor: 0xfbbf24,
    spawn: { x: -2.0, y: VILLAGE_GROUND_Y + 1, z: 4.5, yaw: -0.35 },
    patrol: [
      { x: -2.0, z: 4.5 },
      { x: -4.5, z: -2.5 },
      { x: 3.5, z: -5.5 },
      { x: 4.5, z: 5.5 },
    ],
    colors: {
      skin: 0xe6c3a3,
      hair: 0x5c361d,
      tunic: 0xb87e24,
      tunicAccent: 0xf2e3b6,
      pants: 0x3f372f,
      boots: 0x2a2016,
    },
  },
  {
    id: 'keeper',
    name: 'Keeper',
    role: 'World & UI',
    badgeHex: '#818cf8',
    beaconColor: 0x818cf8,
    spawn: { x: -8.5, y: VILLAGE_GROUND_Y + 1, z: 1.5, yaw: Math.PI / 2 },
    patrol: [
      { x: -8.5, z: 1.5 },
      { x: -3.5, z: 1.5 },
      { x: 0.5, z: -3.5 },
      { x: -7.5, z: -5.5 },
    ],
    colors: {
      skin: 0xd7ae8c,
      hair: 0x3a3245,
      tunic: 0x434a8a,
      tunicAccent: 0xd4dae8,
      pants: 0x2f313d,
      boots: 0x1d1b24,
    },
  },
];

export interface AgentAudioHooks {
  onBellRing?: () => void;
  onDoorToggle?: (open: boolean) => void;
  onDeliverItems?: (agentName: string, itemId: ItemId, count: number, progress: number, goal: number) => void;
  onWorkComplete?: (agentName: string, taskLabel: string) => void;
  onPlaceLight?: (agentName: string, x: number, y: number, z: number, progress: number, goal: number) => void;
  onGuardAttack?: (agentName: string, mobId: string, fromX: number, fromZ: number) => { hit: boolean; killed: boolean; mobName?: string };
}

export class AgentAvatarManager {
  public readonly group = new THREE.Group();
  private readonly agents = new Map<string, AgentState>();
  private readonly chunks: ChunkManager;
  private readonly props: PropsManager;
  private readonly hooks: AgentAudioHooks;

  private followId: string | null = null;
  private followView: 'first-person' | 'third-person' = 'third-person';
  private elapsed = 0;
  private readonly tmpLabelPos = new THREE.Vector3();

  /** Fade nameplates out when the camera gets close so they never block the view. */
  private updateLabelFade(s: AgentState, camera?: THREE.Camera): void {
    if (!camera) return;
    this.tmpLabelPos.set(s.x, s.y + 2.65, s.z);
    const dist = camera.position.distanceTo(this.tmpLabelPos);
    s.labelSprite.material.opacity = THREE.MathUtils.smoothstep(dist, 1.5, 4.2);
  }

  constructor(chunks: ChunkManager, props: PropsManager, hooks: AgentAudioHooks = {}) {
    this.chunks = chunks;
    this.props = props;
    this.hooks = hooks;

    AGENT_PRESETS.forEach((preset, idx) => {
      const model = new PlayerModel(preset.colors, true);
      model.group.position.set(preset.spawn.x, preset.spawn.y, preset.spawn.z);
      model.group.rotation.y = preset.spawn.yaw;

      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 0.18),
        new THREE.MeshBasicMaterial({ color: preset.beaconColor }),
      );
      beacon.position.set(0, 2.08, 0);
      model.group.add(beacon);

      const labelCanvas = document.createElement('canvas');
      labelCanvas.width = 256;
      labelCanvas.height = 68;
      const labelCtx = labelCanvas.getContext('2d')!;
      const labelTexture = new THREE.CanvasTexture(labelCanvas);
      labelTexture.magFilter = THREE.NearestFilter;
      labelTexture.minFilter = THREE.NearestFilter;
      labelTexture.generateMipmaps = false;

      const spriteMat = new THREE.SpriteMaterial({
        map: labelTexture,
        transparent: true,
        depthWrite: false,
      });
      const labelSprite = new THREE.Sprite(spriteMat);
      labelSprite.scale.set(2.4, 0.64, 1);
      labelSprite.position.set(0, 2.65, 0);
      model.group.add(labelSprite);

      const state: AgentState = {
        preset,
        model,
        beacon,
        labelCanvas,
        labelCtx,
        labelTexture,
        labelSprite,
        x: preset.spawn.x,
        y: preset.spawn.y,
        z: preset.spawn.z,
        vy: 0,
        yaw: preset.spawn.yaw,
        pitch: -0.08,
        grounded: true,
        inWater: false,
        status: 'Roaming village',
        savedStatus: 'Roaming village',
        talking: false,
        externalControl: false,
        task: 'patrol',
        taskProgress: 0,
        taskGoal: 0,
        workTimer: 0,
        travelTimer: 0,
        workSpotIdx: 0,
        attackCooldown: 0,
        lightAnchorX: preset.spawn.x,
        lightAnchorZ: preset.spawn.z,
        patrolIdx: 1 % preset.patrol.length,
        idleTimer: 0.8 + idx * 0.7,
        phase: idx * 1.9,
      };

      this.drawLabel(state);
      this.group.add(model.group);
      this.agents.set(preset.id, state);
    });
  }

  private drawLabel(state: AgentState): void {
    const ctx = state.labelCtx;
    const w = state.labelCanvas.width;
    const h = state.labelCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Dark timber pill background
    ctx.fillStyle = 'rgba(18, 20, 22, 0.84)';
    ctx.fillRect(6, 6, w - 12, h - 12);
    ctx.strokeStyle = state.preset.badgeHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.textAlign = 'center';
    ctx.fillStyle = state.preset.badgeHex;
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`[AI] ${state.preset.name}`, w / 2, 29);

    ctx.fillStyle = '#f3ead5';
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    const clipped = state.status.length > 28 ? `${state.status.slice(0, 27)}…` : state.status;
    ctx.fillText(clipped, w / 2, 50);

    state.labelTexture.needsUpdate = true;
  }

  private getTaskDef(task: AgentTaskType) {
    return AGENT_TASK_DEFS.find((d) => d.id === task) || AGENT_TASK_DEFS[AGENT_TASK_DEFS.length - 1];
  }

  private getTaskStatusLabel(s: AgentState): string {
    const def = this.getTaskDef(s.task);
    if (s.task === 'patrol') return 'Roaming village';
    if (def.goal > 0) return `${def.short} (${s.taskProgress}/${s.taskGoal})`;
    return def.short;
  }

  private toInfo(s: AgentState): AgentAvatarInfo {
    const def = this.getTaskDef(s.task);
    return {
      id: s.preset.id,
      name: s.preset.name,
      role: s.preset.role,
      color: s.preset.badgeHex,
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      pitch: s.pitch,
      status: s.status,
      inWater: s.inWater,
      grounded: s.grounded,
      task: s.task,
      taskLabel: def.label,
      taskProgress: s.taskProgress,
      taskGoal: s.taskGoal,
    };
  }

  public assignTask(
    id: string,
    task: AgentTaskType,
    anchorX?: number,
    anchorZ?: number,
  ): AgentAvatarInfo | null {
    const s = this.agents.get(id);
    if (!s) return null;
    const def = this.getTaskDef(task);
    s.task = task;
    s.taskProgress = 0;
    s.taskGoal = def.goal;
    s.workTimer = 0.4;
    s.travelTimer = 0;
    s.workSpotIdx = 0;
    s.idleTimer = 0;
    s.externalControl = false;
    s.lightAnchorX = anchorX !== undefined ? anchorX : s.x;
    s.lightAnchorZ = anchorZ !== undefined ? anchorZ : s.z;
    const label = this.getTaskStatusLabel(s);
    s.savedStatus = label;
    if (!s.talking) {
      s.status = label;
    }
    this.drawLabel(s);
    return this.toInfo(s);
  }

  public getAvatars(): AgentAvatarInfo[] {
    return Array.from(this.agents.values()).map((s) => this.toInfo(s));
  }

  public getPositions(): Array<{ x: number; z: number; name: string; color: string }> {
    return Array.from(this.agents.values()).map((s) => ({
      x: s.x,
      z: s.z,
      name: s.preset.name,
      color: s.preset.badgeHex,
    }));
  }

  public getAgentById(id: string): AgentAvatarInfo | null {
    const s = this.agents.get(id);
    return s ? this.toInfo(s) : null;
  }

  public setTalking(id: string, talking: boolean, lookAtX?: number, lookAtZ?: number): void {
    const s = this.agents.get(id);
    if (!s) return;
    if (talking) {
      if (!s.talking) s.savedStatus = s.status;
      s.talking = true;
      s.status = 'Talking with player';
      if (lookAtX !== undefined && lookAtZ !== undefined) {
        s.yaw = Math.atan2(-(lookAtX - s.x), -(lookAtZ - s.z));
        s.model.group.rotation.y = s.yaw;
      }
      this.drawLabel(s);
    } else {
      s.talking = false;
      s.status = s.savedStatus || 'Roaming village';
      this.drawLabel(s);
    }
  }

  public setAgentStatus(id: string, status: string): void {
    const s = this.agents.get(id);
    if (!s || s.status === status) return;
    if (s.talking) {
      s.savedStatus = status;
    } else {
      s.status = status;
      this.drawLabel(s);
    }
  }

  public placeAgent(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw?: number,
    pitch?: number,
    status?: string,
  ): AgentAvatarInfo | null {
    const s = this.agents.get(id);
    if (!s) return null;
    s.externalControl = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vy = 0;
    if (typeof yaw === 'number') s.yaw = yaw;
    if (typeof pitch === 'number') s.pitch = pitch;
    if (typeof status === 'string' && status !== s.status) {
      s.status = status;
      this.drawLabel(s);
    }
    s.inWater = isPlayerInWater(this.chunks, s.x, s.y, s.z);
    s.model.group.position.set(s.x, s.y, s.z);
    s.model.group.rotation.y = s.yaw;
    s.model.update(0.016, s.inWater ? 'swim' : 'idle', 0);
    return this.toInfo(s);
  }

  private tryInteract(s: AgentState): string | null {
    // 1. Check village bell
    const bellDist = Math.hypot(
      BELL_POS.hangingX - s.x,
      BELL_POS.hangingY - (s.y + PLAYER_EYE_HEIGHT),
      BELL_POS.hangingZ - s.z,
    );
    if (bellDist <= 4.6) {
      this.props.ringBell();
      this.hooks.onBellRing?.();
      return 'ring_bell';
    }

    // 2. Check house doors
    for (const door of this.props.getDoors()) {
      const dist = Math.hypot(door.x - s.x, door.y - (s.y + 1.0), door.z - s.z);
      if (dist <= 3.6) {
        const opened = this.props.toggleDoor(door.id);
        if (opened !== null) {
          this.hooks.onDoorToggle?.(opened);
          return `${opened ? 'open' : 'close'}_${door.id}`;
        }
      }
    }

    // 3. Check benches
    for (const bench of BENCHES) {
      const dist = Math.hypot(bench.x - s.x, bench.y - s.y, bench.z - s.z);
      if (dist <= 3.0) {
        return `bench_${bench.id}`;
      }
    }

    return null;
  }

  public stepAgent(id: string, input: AgentStepInput): AgentStepResult | null {
    const s = this.agents.get(id);
    if (!s) return null;
    s.externalControl = true;

    const startX = s.x;
    const startZ = s.z;
    const forward = input.forward ?? 0;
    const strafe = input.strafe ?? 0;
    const sprint = Boolean(input.sprint);
    const jump = Boolean(input.jump);
    const steps = Math.max(1, Math.min(240, input.steps ?? 1));
    const dt = Math.max(0.008, Math.min(0.05, input.dt ?? 1 / 60));

    let hitHorizontal = false;
    let steppedUp = false;

    const fwdX = -Math.sin(s.yaw);
    const fwdZ = -Math.cos(s.yaw);
    const rightX = Math.cos(s.yaw);
    const rightZ = -Math.sin(s.yaw);

    let wishX = fwdX * forward + rightX * strafe;
    let wishZ = fwdZ * forward + rightZ * strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    for (let i = 0; i < steps; i++) {
      s.inWater = isPlayerInWater(this.chunks, s.x, s.y, s.z);
      const speed = s.inWater ? (sprint ? 4.4 : 3.2) : sprint ? 8.2 : 5.0;
      const dx = wishX * speed * dt;
      const dz = wishZ * speed * dt;

      if (s.inWater) {
        s.vy *= Math.exp(-3.5 * dt);
        s.vy += (jump ? 14.5 : -5.2) * dt;
        s.vy = Math.max(-4.5, Math.min(4.2, s.vy));
      } else {
        s.vy -= 24.0 * dt;
        if (jump && s.grounded && i === 0) {
          s.vy = 8.4;
          s.grounded = false;
        }
      }

      const res = moveWithCollisions(
        this.chunks,
        s.x,
        s.y,
        s.z,
        dx,
        s.vy * dt,
        dz,
        s.grounded,
        0.34,
        1.75,
        `agent_${s.preset.id}`,
      );
      s.x = res.x;
      s.y = res.y;
      s.z = res.z;
      s.grounded = res.grounded;
      if (res.grounded && s.vy < 0) s.vy = 0;
      if (res.hitCeiling && s.vy > 0) s.vy = 0;
      if (res.hitHorizontal) hitHorizontal = true;
      if (res.steppedUp) steppedUp = true;
    }

    const interacted = input.interact ? this.tryInteract(s) : null;
    s.inWater = isPlayerInWater(this.chunks, s.x, s.y, s.z);

    let pose: CharacterPose = 'idle';
    if (s.inWater) pose = 'swim';
    else if (!s.grounded) pose = 'jump';
    else if (wishLen > 0.1) pose = sprint ? 'sprint' : 'walk';

    s.model.group.position.set(s.x, s.y, s.z);
    s.model.group.rotation.y = s.yaw;
    s.model.update(dt * Math.min(steps, 6), pose, Math.min(1, wishLen));

    const movedDist = Math.hypot(s.x - startX, s.z - startZ);
    const surface = s.inWater ? 'water' : this.chunks.getSurfaceTypeAt(s.x, s.y, s.z);

    return {
      id: s.preset.id,
      x: Number(s.x.toFixed(3)),
      y: Number(s.y.toFixed(3)),
      z: Number(s.z.toFixed(3)),
      movedDist: Number(movedDist.toFixed(3)),
      hitHorizontal,
      steppedUp,
      grounded: s.grounded,
      inWater: s.inWater,
      surface,
      interacted,
    };
  }

  public followAgent(id: string | null, view: 'first-person' | 'third-person' = 'third-person'): void {
    // Restore previously hidden agent visibility
    if (this.followId) {
      const prev = this.agents.get(this.followId);
      if (prev) {
        prev.model.group.visible = true;
        prev.labelSprite.visible = true;
        prev.beacon.visible = true;
      }
    }

    this.followId = id && this.agents.has(id) ? id : null;
    this.followView = view;

    if (this.followId) {
      const active = this.agents.get(this.followId)!;
      if (view === 'first-person') {
        active.model.group.visible = false;
      } else {
        active.labelSprite.visible = true;
        active.beacon.visible = true;
      }
    }
  }

  public isFollowingAgent(): boolean {
    return this.followId !== null;
  }

  public applyCameraOverride(camera: THREE.PerspectiveCamera): void {
    if (!this.followId) return;
    const s = this.agents.get(this.followId);
    if (!s) return;

    const eye = { x: s.x, y: s.y + PLAYER_EYE_HEIGHT, z: s.z };
    if (this.followView === 'first-person') {
      camera.position.set(eye.x, eye.y, eye.z);
      const euler = new THREE.Euler(s.pitch, s.yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      return;
    }

    const dirX = Math.sin(s.yaw) * Math.cos(s.pitch);
    const dirY = -Math.sin(s.pitch);
    const dirZ = Math.cos(s.yaw) * Math.cos(s.pitch);
    const dist = raycastCameraDistance(this.chunks, eye, { x: dirX, y: dirY, z: dirZ }, 4.6);

    camera.position.set(
      eye.x + dirX * dist,
      eye.y + dirY * dist + 0.25,
      eye.z + dirZ * dist,
    );
    camera.lookAt(eye.x, eye.y - 0.1, eye.z);
  }

  private moveAgentToward(
    s: AgentState,
    tx: number,
    tz: number,
    speed: number,
    dt: number,
  ): { dist: number; hitHorizontal: boolean } {
    const dx = tx - s.x;
    const dz = tz - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return { dist, hitHorizontal: false };
    const nx = dx / dist;
    const nz = dz / dist;
    const desiredYaw = Math.atan2(-nx, -nz);
    let diff = desiredYaw - s.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    s.yaw += diff * Math.min(1, dt * 6.5);

    const move = moveWithCollisions(
      this.chunks,
      s.x,
      s.y,
      s.z,
      nx * speed * dt,
      -6.0 * dt,
      nz * speed * dt,
      s.grounded,
      0.34,
      1.75,
      `agent_${s.preset.id}`,
    );
    s.x = move.x;
    s.y = move.y;
    s.z = move.z;
    s.grounded = move.grounded;
    s.inWater = isPlayerInWater(this.chunks, s.x, s.y, s.z);
    s.model.group.position.set(s.x, s.y, s.z);
    s.model.group.rotation.y = s.yaw;
    const pose: CharacterPose = s.inWater ? 'swim' : speed > 4.2 ? 'sprint' : 'walk';
    s.model.update(dt, pose, Math.min(1, speed / 3.0));
    return { dist, hitHorizontal: move.hitHorizontal };
  }

  private setLiveWorkStatus(s: AgentState, label: string): void {
    s.savedStatus = label;
    if (!s.talking && s.status !== label) {
      s.status = label;
      this.drawLabel(s);
    }
  }

  public update(
    dt: number,
    playerPos?: THREE.Vector3,
    activeMobs?: Array<{ id: string; x: number; y: number; z: number; hostile: boolean }>,
    camera?: THREE.Camera,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

    for (const s of this.agents.values()) {
      this.updateLabelFade(s, camera);
      s.beacon.position.y = 2.08 + Math.sin(this.elapsed * 3.0 + s.phase) * 0.08;
      s.beacon.rotation.y = this.elapsed * 1.4 + s.phase;
      if (s.attackCooldown > 0) s.attackCooldown -= clampedDt;

      if (s.externalControl) continue;

      // Keep following agents near player even across fast-travel or driving
      if (s.task === 'follow' && playerPos && !s.talking) {
        const distP = Math.hypot(playerPos.x - s.x, playerPos.z - s.z);
        if (distP > 28) {
          s.x = playerPos.x + 2.2;
          s.y = playerPos.y + 0.25;
          s.z = playerPos.z + 2.2;
          s.model.group.position.set(s.x, s.y, s.z);
          continue;
        }
      }

      if (!this.chunks.isAreaLoaded(s.x, s.z, 1.0)) continue;

      if (s.talking) {
        s.model.update(clampedDt, 'idle', 0, Math.sin(this.elapsed * 1.4 + s.phase) * 0.25);
        continue;
      }

      // 1. Follow Me
      if (s.task === 'follow' && playerPos) {
        const distP = Math.hypot(playerPos.x - s.x, playerPos.z - s.z);
        if (distP > 3.0) {
          this.moveAgentToward(s, playerPos.x, playerPos.z, distP > 7 ? 6.4 : 3.8, clampedDt);
        } else {
          const desiredYaw = Math.atan2(-(playerPos.x - s.x), -(playerPos.z - s.z));
          s.yaw += (desiredYaw - s.yaw) * Math.min(1, clampedDt * 4.0);
          s.model.group.rotation.y = s.yaw;
          s.model.update(clampedDt, 'idle', 0, Math.sin(this.elapsed * 1.1 + s.phase) * 0.2);
        }
        continue;
      }

      // 2. Gathering / Mining / Harvesting tasks
      if (s.task === 'chop_wood' || s.task === 'mine_stone' || s.task === 'harvest_crops') {
        const spots = WORK_SPOTS[s.task];
        const target = spots[s.workSpotIdx % spots.length];
        const dist = Math.hypot(target.x - s.x, target.z - s.z);

        if (dist > 1.3 && s.travelTimer < 4.0) {
          s.travelTimer += clampedDt;
          this.moveAgentToward(s, target.x, target.z, 2.75, clampedDt);
        } else {
          // Work swing animation + progress timer
          s.model.update(clampedDt, 'walk', 0.85, Math.sin(this.elapsed * 6.0) * 0.2);
          s.workTimer -= clampedDt;
          if (s.workTimer <= 0) {
            s.workTimer = 2.4;
            s.travelTimer = 0;
            s.taskProgress++;
            s.workSpotIdx++;

            if (s.task === 'chop_wood') {
              const item: ItemId = s.taskProgress % 2 === 1 ? 'dark_oak_log' : 'oak_plank';
              this.hooks.onDeliverItems?.(s.preset.name, item, 2, s.taskProgress, s.taskGoal);
            } else if (s.task === 'mine_stone') {
              this.hooks.onDeliverItems?.(s.preset.name, 'cobblestone', 2, s.taskProgress, s.taskGoal);
              if (s.taskProgress === s.taskGoal) {
                this.hooks.onDeliverItems?.(s.preset.name, 'raw_iron', 1, s.taskProgress, s.taskGoal);
              }
            } else {
              this.hooks.onDeliverItems?.(s.preset.name, 'wheat', 2, s.taskProgress, s.taskGoal);
              if (s.taskProgress === s.taskGoal) {
                this.hooks.onDeliverItems?.(s.preset.name, 'apple', 1, s.taskProgress, s.taskGoal);
              }
            }

            if (s.taskProgress >= s.taskGoal) {
              const finishedLabel = this.getTaskDef(s.task).label;
              s.task = 'patrol';
              s.taskProgress = 0;
              s.taskGoal = 0;
              this.setLiveWorkStatus(s, 'Done! Roaming');
              this.hooks.onWorkComplete?.(s.preset.name, finishedLabel);
            } else {
              this.setLiveWorkStatus(s, this.getTaskStatusLabel(s));
            }
          }
        }
        continue;
      }

      // 3. Place Lanterns near anchor
      if (s.task === 'light_area') {
        const off = LIGHT_OFFSETS[s.workSpotIdx % LIGHT_OFFSETS.length];
        const tx = s.lightAnchorX + off.dx;
        const tz = s.lightAnchorZ + off.dz;
        const dist = Math.hypot(tx - s.x, tz - s.z);
        if (dist > 1.8 && s.travelTimer < 3.5) {
          s.travelTimer += clampedDt;
          this.moveAgentToward(s, tx, tz, 3.1, clampedDt);
        } else {
          s.travelTimer = 0;
          const bx = Math.floor(s.x);
          const bz = Math.floor(s.z);
          let placeY = Math.floor(s.y);
          for (let dy = 2; dy >= -2; dy--) {
            const cy = Math.floor(s.y) + dy;
            if (
              isSolidBlock(this.chunks.getBlock(bx, cy - 1, bz)) &&
              this.chunks.getBlock(bx, cy, bz) === BlockId.AIR
            ) {
              placeY = cy;
              break;
            }
          }
          if (this.chunks.getBlock(bx, placeY, bz) === BlockId.AIR) {
            this.chunks.setBlock(bx, placeY, bz, BlockId.LANTERN_BLOCK);
          }
          s.taskProgress++;
          s.workSpotIdx++;
          this.hooks.onPlaceLight?.(s.preset.name, bx, placeY, bz, s.taskProgress, s.taskGoal);
          if (s.taskProgress >= s.taskGoal) {
            s.task = 'patrol';
            s.taskProgress = 0;
            s.taskGoal = 0;
            this.setLiveWorkStatus(s, 'Done! Roaming');
            this.hooks.onWorkComplete?.(s.preset.name, 'Place Lanterns');
          } else {
            this.setLiveWorkStatus(s, this.getTaskStatusLabel(s));
          }
        }
        continue;
      }

      // 4. Guard against hostile mobs
      if (s.task === 'guard') {
        let nearest: { id: string; x: number; y: number; z: number; dist: number } | null = null;
        if (activeMobs) {
          for (const m of activeMobs) {
            if (!m.hostile) continue;
            const d = Math.hypot(m.x - s.x, m.z - s.z);
            if (d < 38 && (!nearest || d < nearest.dist)) {
              nearest = { id: m.id, x: m.x, y: m.y, z: m.z, dist: d };
            }
          }
        }
        if (nearest) {
          this.setLiveWorkStatus(s, 'Fighting mob!');
          if (nearest.dist > 2.0) {
            this.moveAgentToward(s, nearest.x, nearest.z, 4.6, clampedDt);
          } else {
            const desiredYaw = Math.atan2(-(nearest.x - s.x), -(nearest.z - s.z));
            s.yaw = desiredYaw;
            s.model.group.rotation.y = s.yaw;
            s.model.update(clampedDt, 'sprint', 0.9);
          }
          if (nearest.dist <= 2.35 && s.attackCooldown <= 0) {
            s.attackCooldown = 0.95;
            this.hooks.onGuardAttack?.(s.preset.name, nearest.id, s.x, s.z);
          }
          continue;
        }
        this.setLiveWorkStatus(s, 'Guarding area');
      }

      // 5. Default autonomous patrol
      if (s.idleTimer > 0) {
        s.idleTimer -= clampedDt;
        s.model.update(clampedDt, 'idle', 0, Math.sin(this.elapsed * 0.9 + s.phase) * 0.45);
        continue;
      }

      const target = s.preset.patrol[s.patrolIdx];
      const dist = Math.hypot(target.x - s.x, target.z - s.z);
      if (dist < 0.5) {
        s.patrolIdx = (s.patrolIdx + 1) % s.preset.patrol.length;
        s.idleTimer = s.task === 'guard' ? 0.6 : 2.0 + Math.random() * 2.5;
        continue;
      }

      const moved = this.moveAgentToward(
        s,
        target.x,
        target.z,
        s.task === 'guard' ? 2.5 : 1.75,
        clampedDt,
      );
      if (moved.hitHorizontal) {
        s.patrolIdx = (s.patrolIdx + 1) % s.preset.patrol.length;
        s.idleTimer = 1.5;
      }
    }
  }
}
