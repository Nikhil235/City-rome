import * as THREE from 'three';
import { CHUNK_HEIGHT } from '../config';
import type { BlockEntities } from '../gameplay/BlockEntities';
import {
  ITEM_DEFS,
  blockIdToDropItem,
  getBlockRequiredTier,
  getBlockXpDrop,
  type ItemId,
} from '../gameplay/Items';
import type { SurvivalSystem } from '../gameplay/SurvivalSystem';
import { isCellOccupied, makePlayerBox, raycastWorld } from './Collision';
import type { PlayerController } from './PlayerController';
import type { Hotbar } from '../ui/Hotbar';
import type { SurfaceType } from '../types';
import type { BlockPhysics } from '../world/BlockPhysics';
import { BLOCK_INFO, BlockId, isSolidBlock } from '../world/blocks';
import type { ChunkManager } from '../world/ChunkManager';
import type { PropsManager } from '../world/PropsManager';
import { BELL_POS } from '../world/villageLayout';

export interface RaycastHit {
  bx: number;
  by: number;
  bz: number;
  nx: number;
  ny: number;
  nz: number;
  block: BlockId;
}

export interface VoxelBuilderHooks {
  onTryHitMob?: (eyePos: THREE.Vector3, forward: THREE.Vector3, damage: number, isCrit: boolean) => boolean;
  onBlockBroken?: (block: BlockId, surface: SurfaceType, x: number, y: number, z: number) => void;
  onBlockPlaced?: (block: BlockId, surface: SurfaceType, x: number, y: number, z: number) => void;
  onTreePunched?: (felled: boolean, x: number, y: number, z: number) => void;
  onSpawnDrop?: (itemId: ItemId, count: number, x: number, y: number, z: number) => void;
  onSpawnXp?: (amount: number, x: number, y: number, z: number) => void;
  onSwing?: () => void;
  onToolBreak?: (label: string) => void;
  onEatSelectedFood?: (itemId: ItemId) => void;
  onMiningProgress?: (progress: number) => void;
  onBlockedAction?: (message: string) => void;
  isOccupiedByEntity?: (bx: number, by: number, bz: number) => boolean;
}

export class VoxelBuilder {
  public readonly highlightMesh: THREE.LineSegments;
  private readonly player: PlayerController;
  private readonly chunks: ChunkManager;
  private readonly props: PropsManager;
  private readonly hotbar: Hotbar;
  private readonly survival: SurvivalSystem;
  private readonly blockEntities: BlockEntities;
  private readonly blockPhysics: BlockPhysics;
  private readonly hooks: VoxelBuilderHooks;

  private currentHit: RaycastHit | null = null;
  private readonly eyePos = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();

  private lmbHeld = false;
  private rmbHeld = false;
  private miningTarget: { bx: number; by: number; bz: number; block: BlockId } | null = null;
  private miningProgress = 0;
  private miningDuration = 0.5;
  private treePunchCooldown = 0;

  constructor(
    player: PlayerController,
    chunks: ChunkManager,
    props: PropsManager,
    hotbar: Hotbar,
    survival: SurvivalSystem,
    blockEntities: BlockEntities,
    blockPhysics: BlockPhysics,
    domElement: HTMLElement,
    hooks: VoxelBuilderHooks = {},
  ) {
    this.player = player;
    this.chunks = chunks;
    this.props = props;
    this.hotbar = hotbar;
    this.survival = survival;
    this.blockEntities = blockEntities;
    this.blockPhysics = blockPhysics;
    this.hooks = hooks;

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xffe094,
      transparent: true,
      opacity: 0.78,
    });
    this.highlightMesh = new THREE.LineSegments(edges, lineMat);
    this.highlightMesh.visible = false;

    domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (!this.player.isPointerLocked()) {
        this.resetMining();
        this.lmbHeld = false;
        this.rmbHeld = false;
        this.player.blocking = false;
      }
    });
  }

  private resetMining(): void {
    this.miningTarget = null;
    if (this.miningProgress !== 0) {
      this.miningProgress = 0;
      this.hooks.onMiningProgress?.(0);
    }
  }

  private handleWheel = (e: WheelEvent): void => {
    if (!this.player.isPointerLocked()) return;
    if (this.player.firstPerson || e.altKey) {
      this.hotbar.cycleSlot(Math.sign(e.deltaY));
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.lmbHeld = false;
      this.resetMining();
    } else if (e.button === 2) {
      this.rmbHeld = false;
      this.player.blocking = false;
    }
  };

  private getHeldStack() {
    return this.hotbar.getSelectedStack();
  }

  private getHeldDef() {
    const s = this.getHeldStack();
    return s ? ITEM_DEFS[s.itemId] : null;
  }

  private canBreakInAdventure(surface: SurfaceType): boolean {
    if (this.survival.gameMode !== 'adventure') return true;
    const held = this.getHeldDef();
    if (!held?.canBreakInAdventure) return false;
    const key = surface === 'water' ? null : surface;
    return key ? held.canBreakInAdventure.includes(key) : false;
  }

  private getMiningDuration(surface: SurfaceType, block: BlockId): number {
    if (
      block === BlockId.WHEAT_CROP ||
      block === BlockId.WHEAT_STAGE_0 ||
      block === BlockId.WHEAT_STAGE_1 ||
      block === BlockId.SAPLING ||
      block === BlockId.TORCH_BLOCK ||
      block === BlockId.WINDOW_GLASS
    ) {
      return 0.25;
    }
    const stack = this.getHeldStack();
    const held = stack ? ITEM_DEFS[stack.itemId] : null;
    const eff = stack?.enchants?.efficiency ?? 0;
    const enchMult = 1 + eff * 0.35;
    const kind = held?.toolKind;
    const speed = (held?.miningSpeed ?? 1) * enchMult;

    if (surface === 'grass') return 0.3;
    if (surface === 'wood') {
      return kind === 'axe' ? Math.max(0.12, 0.55 / speed) : 0.65;
    }
    const base =
      block === BlockId.DIAMOND_ORE ? 2.1 :
      block === BlockId.GOLD_ORE || block === BlockId.IRON_ORE ? 1.7 :
      1.35;
    return kind === 'pickaxe' ? Math.max(0.18, base / speed) : base * 1.15;
  }

  private damageTool(): void {
    const res = this.hotbar.inventory.damageSelectedTool(1);
    if (res.broke) {
      this.hooks.onToolBreak?.(res.label);
    }
  }

  private finishBreakBlock(bx: number, by: number, bz: number, block: BlockId): void {
    const surf = BLOCK_INFO[block]?.surfaceType ?? 'stone';
    const spilled = this.blockEntities.onBlockBroken(bx, by, bz, block);
    this.chunks.setBlock(bx, by, bz, BlockId.AIR);
    this.blockPhysics.notifyNeighbors(bx, by, bz);
    this.survival.addExhaustion(0.12);

    // Spill chest/furnace contents as 3D drops
    for (const s of spilled) {
      this.hooks.onSpawnDrop?.(s.itemId, s.count, bx + 0.5, by + 0.6, bz + 0.5);
    }

    if (!this.survival.hasUnlimitedResources()) {
      const held = this.getHeldDef();
      const reqTier = getBlockRequiredTier(block);
      const curTier = held?.toolKind === 'pickaxe' ? (held.toolTier ?? 1) : 0;

      if (reqTier > 0 && curTier < reqTier) {
        const tierName = reqTier === 1 ? 'Wood' : reqTier === 2 ? 'Stone' : 'Iron';
        this.hooks.onBlockedAction?.(`Need a ${tierName} Pickaxe (C) to harvest this block!`);
      } else {
        const drop = blockIdToDropItem(block);
        if (drop) {
          this.hooks.onSpawnDrop?.(drop, 1, bx + 0.5, by + 0.55, bz + 0.5);
          if (block === BlockId.WHEAT_CROP) {
            this.hooks.onSpawnDrop?.('wheat_seeds', 2, bx + 0.5, by + 0.55, bz + 0.5);
          } else if (block === BlockId.CONIFER_LEAVES && Math.random() < 0.35) {
            this.hooks.onSpawnDrop?.('sapling', 1, bx + 0.5, by + 0.55, bz + 0.5);
          }
        }
        const xp = getBlockXpDrop(block);
        if (xp > 0) this.hooks.onSpawnXp?.(xp, bx + 0.5, by + 0.55, bz + 0.5);
      }

      if (held?.category === 'tool') this.damageTool();
    }

    // Pop unsupported blocks resting on top (torches, saplings, crops)
    const above = this.chunks.getBlock(bx, by + 1, bz);
    if (
      above === BlockId.TORCH_BLOCK ||
      above === BlockId.SAPLING ||
      above === BlockId.WHEAT_STAGE_0 ||
      above === BlockId.WHEAT_STAGE_1 ||
      above === BlockId.WHEAT_CROP
    ) {
      this.blockEntities.onBlockBroken(bx, by + 1, bz, above);
      this.chunks.setBlock(bx, by + 1, bz, BlockId.AIR);
      if (!this.survival.hasUnlimitedResources()) {
        const aboveDrop = blockIdToDropItem(above);
        if (aboveDrop) this.hooks.onSpawnDrop?.(aboveDrop, 1, bx + 0.5, by + 1.4, bz + 0.5);
      }
    }

    this.hooks.onBlockBroken?.(block, surf, bx + 0.5, by + 0.5, bz + 0.5);
    this.resetMining();
  }

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.player.isPointerLocked()) return;
    if (this.survival.dead || this.survival.gameMode === 'spectator') return;

    this.player.getEyePosition(this.eyePos);
    this.player.getForwardDirection(this.fwd);

    if (e.button === 0) {
      this.lmbHeld = true;
      this.hooks.onSwing?.();
      const stack = this.getHeldStack();
      const held = stack ? ITEM_DEFS[stack.itemId] : null;
      const sharp = stack?.enchants?.sharpness ?? 0;
      const attackDmg = (held?.attackDamage ?? 1) + sharp;
      const isCrit = this.player.isCriticalWindow();

      // 1. Melee hit mob or passive animal
      if (this.hooks.onTryHitMob?.(this.eyePos, this.fwd, attackDmg, isCrit)) {
        this.survival.addExhaustion(0.15);
        if (held?.category === 'tool' && !this.survival.hasUnlimitedResources()) this.damageTool();
        return;
      }

      // 2. Punch instanced conifer trees for Dark Oak Logs + Saplings + Apples
      if (this.tryPunchTreeAtCrosshair()) {
        return;
      }

      // 3. Target voxel block
      if (!this.currentHit) return;
      const { bx, by, bz, block } = this.currentHit;
      if (by <= 1) return;
      if (Math.abs(bx - BELL_POS.x) <= 2 && Math.abs(bz - BELL_POS.z) <= 1 && by >= 14 && by <= 20) {
        return;
      }

      const surf = BLOCK_INFO[block]?.surfaceType ?? 'stone';
      if (!this.canBreakInAdventure(surf)) {
        const needed = surf === 'stone' ? 'Pickaxe' : surf === 'wood' ? 'Axe' : 'special tool';
        this.hooks.onBlockedAction?.(`Adventure Mode: Need a ${needed} to break ${surf} blocks.`);
        return;
      }

      if (this.survival.isInstantBreak()) {
        this.finishBreakBlock(bx, by, bz, block);
        return;
      }

      this.miningTarget = { bx, by, bz, block };
      this.miningDuration = this.getMiningDuration(surf, block);
      this.miningProgress = 0.05;
      this.hooks.onMiningProgress?.(this.miningProgress);
    } else if (e.button === 2) {
      this.rmbHeld = true;
      const held = this.getHeldDef();

      // Shield blocking!
      if (held?.toolKind === 'shield') {
        this.player.blocking = true;
        return;
      }

      // Right-click food to eat
      if (held && held.category === 'food') {
        this.hooks.onEatSelectedFood?.(held.id);
        return;
      }

      if (!this.currentHit || !held) return;

      // Hoe: till Grass/Dirt into Farmland
      if (held.toolKind === 'hoe') {
        const { bx, by, bz, block } = this.currentHit;
        if (block === BlockId.GRASS || block === BlockId.DIRT) {
          this.chunks.setBlock(bx, by, bz, BlockId.FARMLAND);
          this.hooks.onBlockPlaced?.(BlockId.FARMLAND, 'grass', bx + 0.5, by + 0.5, bz + 0.5);
          if (!this.survival.hasUnlimitedResources()) this.damageTool();
        }
        return;
      }

      // Wheat Seeds: plant on Farmland
      if (held.id === 'wheat_seeds') {
        const { bx, by, bz, block } = this.currentHit;
        if (block === BlockId.FARMLAND && this.chunks.getBlock(bx, by + 1, bz) === BlockId.AIR) {
          if (this.hotbar.consumeSelectedItem()) {
            this.chunks.setBlock(bx, by + 1, bz, BlockId.WHEAT_STAGE_0);
            this.blockEntities.registerCrop(bx, by + 1, bz, 'wheat');
            this.hooks.onBlockPlaced?.(BlockId.WHEAT_STAGE_0, 'grass', bx + 0.5, by + 1.5, bz + 0.5);
          }
        }
        return;
      }

      if (held.category !== 'block' || held.blockId === undefined) return;

      // Adventure mode placement restriction
      if (this.survival.gameMode === 'adventure') {
        const canPlace = held.canPlaceInAdventure || this.hotbar.hasItem('adventure_trowel');
        if (!canPlace) {
          this.hooks.onBlockedAction?.(
            'Adventure Mode: Requires Lantern, Torch, or Adventure Trowel to place blocks.',
          );
          return;
        }
      }

      const tx = this.currentHit.bx + this.currentHit.nx;
      const ty = this.currentHit.by + this.currentHit.ny;
      const tz = this.currentHit.bz + this.currentHit.nz;
      if (ty <= 0 || ty >= CHUNK_HEIGHT - 2) return;

      const existing = this.chunks.getBlock(tx, ty, tz);
      if (existing !== BlockId.AIR && existing !== BlockId.WATER) return;

      const chosenBlock = held.blockId;
      const pBox = makePlayerBox(this.player.position.x, this.player.position.y, this.player.position.z);
      const overlapsPlayer =
        isSolidBlock(chosenBlock) &&
        tx + 1 > pBox.minX &&
        tx < pBox.maxX &&
        ty + 1 > pBox.minY &&
        ty < pBox.maxY &&
        tz + 1 > pBox.minZ &&
        tz < pBox.maxZ;
      if (overlapsPlayer) return;
      if (
        isSolidBlock(chosenBlock) &&
        (isCellOccupied(this.chunks, tx, ty, tz, 'player') ||
          this.hooks.isOccupiedByEntity?.(tx, ty, tz))
      ) {
        return;
      }

      const chosen = this.hotbar.consumeSelectedItem();
      if (!chosen) return;

      const surf = BLOCK_INFO[chosenBlock]?.surfaceType ?? 'stone';
      this.chunks.setBlock(tx, ty, tz, chosenBlock);
      if (chosenBlock === BlockId.SAPLING) {
        this.blockEntities.registerCrop(tx, ty, tz, 'sapling');
      }
      this.blockPhysics.notifyNeighbors(tx, ty, tz);
      this.hooks.onSwing?.();
      this.hooks.onBlockPlaced?.(chosenBlock, surf, tx + 0.5, ty + 0.5, tz + 0.5);
      this.update(0);
    }
  };

  private tryPunchTreeAtCrosshair(): boolean {
    if (this.treePunchCooldown > 0) return false;
    const hitTree = this.props.hasTreeInSight(this.eyePos, this.fwd, 5.2);
    if (!hitTree) return false;

    if (!this.canBreakInAdventure('wood')) {
      this.hooks.onBlockedAction?.('Adventure Mode: Need an Axe to chop trees.');
      return true;
    }

    const held = this.getHeldDef();
    const dmg = this.survival.isInstantBreak() ? 99 : held?.toolKind === 'axe' ? 2 : 1;
    const res = this.props.tryPunchTree(this.eyePos, this.fwd, 5.2, dmg);
    if (!res.hit) return false;

    this.treePunchCooldown = 0.28;
    this.survival.addExhaustion(0.1);
    if (!this.survival.hasUnlimitedResources()) {
      this.hooks.onSpawnDrop?.('dark_oak_log', res.felled ? 2 : 1, res.x, res.y, res.z);
      if (res.felled) {
        this.hooks.onSpawnDrop?.('sapling', 1, res.x + 0.2, res.y, res.z);
        if (Math.random() < 0.45) {
          this.hooks.onSpawnDrop?.('apple', 1, res.x - 0.2, res.y, res.z);
        }
      }
      if (held?.category === 'tool') this.damageTool();
    }
    this.hooks.onTreePunched?.(res.felled, res.x, res.y, res.z);
    return true;
  }

  public raycastVoxel(maxDist = 6.5): RaycastHit | null {
    this.player.getEyePosition(this.eyePos);
    this.player.getForwardDirection(this.fwd);

    // One shared world ray: voxels + solid props + vehicle OBBs + character hulls.
    // Props/vehicles/entities occlude blocks behind them; hitting one yields no voxel target.
    const witness = raycastWorld(this.chunks, this.eyePos, this.fwd, maxDist, {
      includeProps: true,
      includeObbs: true,
      includeEntities: true,
      ignoreEntityId: 'player',
    });
    if (
      !witness ||
      witness.type !== 'block' ||
      witness.block === undefined ||
      witness.bx === undefined ||
      witness.by === undefined ||
      witness.bz === undefined
    ) {
      return null;
    }
    return {
      bx: witness.bx,
      by: witness.by,
      bz: witness.bz,
      nx: Math.round(witness.nx),
      ny: Math.round(witness.ny),
      nz: Math.round(witness.nz),
      block: witness.block,
    };
  }

  public update(dt = 0.016): void {
    if (this.treePunchCooldown > 0) {
      this.treePunchCooldown = Math.max(0, this.treePunchCooldown - dt);
    }

    if (this.rmbHeld && this.getHeldDef()?.toolKind !== 'shield') {
      this.player.blocking = false;
    }

    if (
      !this.player.isPointerLocked() ||
      this.survival.dead ||
      this.survival.gameMode === 'spectator'
    ) {
      this.currentHit = null;
      this.highlightMesh.visible = false;
      this.player.blocking = false;
      this.resetMining();
      return;
    }

    const hit = this.raycastVoxel(6.5);
    this.currentHit = hit;
    if (hit) {
      this.highlightMesh.position.set(hit.bx + 0.5, hit.by + 0.5, hit.bz + 0.5);
      this.highlightMesh.visible = true;
    } else {
      this.highlightMesh.visible = false;
    }

    if (this.lmbHeld && this.miningTarget && hit) {
      const sameTarget =
        this.miningTarget.bx === hit.bx &&
        this.miningTarget.by === hit.by &&
        this.miningTarget.bz === hit.bz;
      if (!sameTarget) {
        this.resetMining();
      } else {
        this.miningProgress = Math.min(1, this.miningProgress + dt / this.miningDuration);
        this.hooks.onMiningProgress?.(this.miningProgress);
        if (this.miningProgress >= 1) {
          this.finishBreakBlock(hit.bx, hit.by, hit.bz, hit.block);
        }
      }
    } else if (this.lmbHeld && !hit) {
      this.resetMining();
    }
  }
}
