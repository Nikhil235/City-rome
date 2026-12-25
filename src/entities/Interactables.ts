import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';
import { raycastWorld } from '../player/Collision';
import { BlockId } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';
import type { PropsManager } from '../world/PropsManager';
import { BELL_POS, BENCHES } from '../world/villageLayout';
import type { AgentAvatarManager } from './AgentAvatarManager';
import type { NpcManager } from './NpcManager';
import type { VehicleManager } from './VehicleManager';

export interface ActivePrompt {
  label: string;
  key: string;
  action: () => void;
}

export interface InteractableAudioHooks {
  onBellRing?: () => void;
  onDoorToggle?: (open: boolean) => void;
  onSit?: () => void;
  onTalkNpc?: (npcId: string) => void;
  onTalkAgent?: (agentId: string) => void;
  onOpenCraftingTable?: () => void;
  onOpenFurnace?: (x: number, y: number, z: number) => void;
  onOpenChest?: (x: number, y: number, z: number) => void;
  onUseBed?: (x: number, y: number, z: number) => void;
  onOpenEnchantTable?: () => void;
  onEnterVehicle?: (carId: string) => void;
  onExitVehicle?: () => void;
}

export class Interactables {
  private readonly player: PlayerController;
  private readonly props: PropsManager;
  private readonly npcs: NpcManager | null;
  private readonly audio: InteractableAudioHooks;
  private readonly chunks: ChunkManager | null;
  private readonly vehicles: VehicleManager | null;
  private readonly agents: AgentAvatarManager | null;
  private current: ActivePrompt | null = null;
  private readonly eyePos = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();

  constructor(
    player: PlayerController,
    props: PropsManager,
    audio: InteractableAudioHooks = {},
    npcs: NpcManager | null = null,
    chunks: ChunkManager | null = null,
    vehicles: VehicleManager | null = null,
    agents: AgentAvatarManager | null = null,
  ) {
    this.player = player;
    this.props = props;
    this.audio = audio;
    this.npcs = npcs;
    this.chunks = chunks;
    this.vehicles = vehicles;
    this.agents = agents;
  }

  public getCurrentPrompt(): ActivePrompt | null {
    return this.current;
  }

  public update(): void {
    if (this.vehicles?.isPlayerDriving()) {
      const info = this.vehicles.getDrivenInfo();
      this.current = {
        key: 'E',
        label: `Exit ${info?.name ?? 'Car'}`,
        action: () => this.audio.onExitVehicle?.(),
      };
      return;
    }

    if (this.player.seated) {
      this.current = {
        key: 'E',
        label: 'Stand up',
        action: () => this.player.standUp(),
      };
      return;
    }

    this.player.getEyePosition(this.eyePos);
    this.player.getForwardDirection(this.fwd);

    let best: ActivePrompt | null = null;
    let bestScore = Infinity;

    const consider = (
      x: number,
      y: number,
      z: number,
      maxDist: number,
      prompt: ActivePrompt,
    ) => {
      const dx = x - this.eyePos.x;
      const dy = y - this.eyePos.y;
      const dz = z - this.eyePos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist) return;

      const dot = (dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z) / Math.max(0.001, dist);
      if (dist > 2.2 && dot < 0.2) return;
      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = prompt;
      }
    };

    // 0. Nearby drivable GTA voxel car: scored with NPCs/stations by distance + facing,
    // checked against the car OBB body, same floor and clear line of sight.
    if (this.vehicles) {
      const car = this.vehicles.findInteractableCar(
        this.eyePos.x,
        this.eyePos.y,
        this.eyePos.z,
        this.fwd.x,
        this.fwd.y,
        this.fwd.z,
        this.player.position.y,
        2.4,
      );
      if (car) {
        consider(car.x, car.y, car.z, 3.6, {
          key: 'E',
          label: `Drive ${car.name}`,
          action: () => this.audio.onEnterVehicle?.(car.id),
        });
      }
    }

    // 1. Villager NPCs (Talk / Trade / Quests)
    if (this.npcs) {
      for (const npc of this.npcs.getSnapshots()) {
        consider(npc.x, npc.y + 1.35, npc.z, 3.8, {
          key: 'E',
          label: `Talk to ${npc.name} (${npc.role})`,
          action: () => {
            this.audio.onTalkNpc?.(npc.id);
          },
        });
      }
    }

    // 1b. AI Playtest Agents (Live Status / Diagnostics Chat)
    if (this.agents) {
      for (const agent of this.agents.getAvatars()) {
        consider(agent.x, agent.y + 1.35, agent.z, 4.2, {
          key: 'E',
          label: `Talk to [AI] ${agent.name} (${agent.role})`,
          action: () => {
            this.audio.onTalkAgent?.(agent.id);
          },
        });
      }
    }

    // 2. Village Bell
    consider(BELL_POS.hangingX, BELL_POS.hangingY - 0.5, BELL_POS.hangingZ, 4.6, {
      key: 'E',
      label: 'Ring Bell',
      action: () => {
        this.props.ringBell();
        this.audio.onBellRing?.();
      },
    });

    // 3. Enterable House Doors
    for (const door of this.props.getDoors()) {
      consider(door.x, door.y, door.z, 3.6, {
        key: 'E',
        label: door.open ? 'Close Door' : 'Open Door',
        action: () => {
          const opened = this.props.toggleDoor(door.id);
          if (opened !== null) this.audio.onDoorToggle?.(opened);
        },
      });
    }

    // 4. Wooden Benches
    for (const bench of BENCHES) {
      consider(bench.x, bench.y + 0.5, bench.z, 3.1, {
        key: 'E',
        label: 'Sit on Bench',
        action: () => {
          this.player.sitAt(bench.x, bench.y + 0.16, bench.z, bench.yaw);
          this.audio.onSit?.();
        },
      });
    }

    // 5. Functional Voxel Stations (Crafting Table, Furnace, Chest, Bed, Enchanting Table)
    // Directly looking at a functional station takes priority over nearby passing NPCs!
    // Uses the shared world raycast so props, vehicles and entities occlude stations.
    if (this.chunks) {
      const hit = raycastWorld(this.chunks, this.eyePos, this.fwd, 4.8, {
        includeProps: true,
        includeObbs: true,
        includeEntities: true,
        ignoreEntityId: 'player',
      });
      if (hit && hit.type === 'block' && hit.block !== undefined && hit.bx !== undefined && hit.by !== undefined && hit.bz !== undefined) {
        const tx = hit.bx;
        const ty = hit.by;
        const tz = hit.bz;
        const id = hit.block;
        if (id === BlockId.CRAFTING_TABLE) {
          this.current = {
            key: 'E',
            label: 'Use Crafting Table',
            action: () => this.audio.onOpenCraftingTable?.(),
          };
          return;
        } else if (id === BlockId.FURNACE) {
          this.current = {
            key: 'E',
            label: 'Open Furnace',
            action: () => this.audio.onOpenFurnace?.(tx, ty, tz),
          };
          return;
        } else if (id === BlockId.CHEST) {
          this.current = {
            key: 'E',
            label: 'Open Chest',
            action: () => this.audio.onOpenChest?.(tx, ty, tz),
          };
          return;
        } else if (id === BlockId.BED_BLOCK) {
          this.current = {
            key: 'E',
            label: 'Sleep / Set Spawn',
            action: () => this.audio.onUseBed?.(tx, ty, tz),
          };
          return;
        } else if (id === BlockId.ENCHANT_TABLE) {
          this.current = {
            key: 'E',
            label: 'Enchant Held Item',
            action: () => this.audio.onOpenEnchantTable?.(),
          };
          return;
        }
      }
    }

    this.current = best;
  }

  public trigger(): boolean {
    if (!this.current) return false;
    this.current.action();
    return true;
  }
}
