import * as THREE from 'three';
import { DayNightCycle } from './atmosphere/DayNightCycle';
import { AtmosphereEffects } from './atmosphere/Effects';
import { PostProcessingPipeline } from './atmosphere/PostProcessing';
import { AudioManager } from './audio/AudioManager';
import { DEFAULT_SETTINGS, WORLD_SPAWN } from './config';
import { AgentAvatarManager } from './entities/AgentAvatarManager';
import { AnimalManager } from './entities/AnimalManager';
import { DropManager } from './entities/DropManager';
import { Interactables } from './entities/Interactables';
import { MobManager } from './entities/MobManager';
import { NpcManager } from './entities/NpcManager';
import { QuestManager } from './entities/QuestManager';
import { VehicleManager } from './entities/VehicleManager';
import { BlockEntities } from './gameplay/BlockEntities';
import { ITEM_DEFS, type ItemId } from './gameplay/Items';
import { SurvivalSystem } from './gameplay/SurvivalSystem';
import {
  findSafeStandPosition,
  getEntityHulls,
  hullToBox,
  isCellOccupied,
  setEntityHulls,
  type EntityHull,
} from './player/Collision';
import { HeldItemView } from './player/HeldItemView';
import { PlayerController } from './player/PlayerController';
import { VoxelBuilder } from './player/VoxelBuilder';
import type { GameSettings } from './types';
import { ChestModal, EnchantModal, FurnaceModal } from './ui/ContainerModals';
import { CraftingModal } from './ui/CraftingModal';
import { DeathOverlay } from './ui/DeathOverlay';
import { DialogueModal } from './ui/DialogueModal';
import { Hotbar } from './ui/Hotbar';
import { Hud } from './ui/Hud';
import { InventoryModal } from './ui/InventoryModal';
import { LoadingScreen } from './ui/LoadingScreen';
import { Minimap } from './ui/Minimap';
import { PauseOverlay } from './ui/PauseOverlay';
import { SettingsMenu } from './ui/SettingsMenu';
import { TouchControls } from './ui/TouchControls';
import { WorldMap } from './ui/WorldMap';
import { BlockPhysics } from './world/BlockPhysics';
import { ChunkManager } from './world/ChunkManager';
import { getMetroDistrict, getMetroDistrictLabel } from './world/metroGen';
import { PropsManager } from './world/PropsManager';
import {
  createTextureAtlas,
  createVoxelMaterial,
  createWaterMaterial,
} from './world/textureAtlas';
import { clearWorldSave, loadWorld, saveWorld } from './world/WorldSave';
import './style.css';

const app = document.getElementById('app')!;
const settings: GameSettings = { ...DEFAULT_SETTINGS };

const loadingScreen = new LoadingScreen(app, 'Terraced River City');

function isWebGLSupported(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (testCanvas.getContext('webgl2') || testCanvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

function init(): void {
  if (!isWebGLSupported()) {
    loadingScreen.showError(
      'WebGL Unavailable',
      'Your browser or device does not support WebGL, which is required to run Terraced River City. Please enable hardware acceleration or try a modern browser.',
    );
    return;
  }

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    const detail = err instanceof Error ? ` (${err.message})` : '';
    loadingScreen.showError(
      'WebGL Failed to Start',
      `Could not initialize the 3D graphics context${detail}. Please enable hardware acceleration, update your graphics drivers, or reload the page.`,
    );
    return;
  }

  const initialDpr = Math.min(window.devicePixelRatio || 1, 1.0);
  renderer.setPixelRatio(initialDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = settings.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.className = 'webgl-canvas';
  app.appendChild(renderer.domElement);

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    loadingScreen.showError(
      'Graphics Context Lost',
      'WebGL lost its connection to the GPU. Please reload the page to resume exploring.',
    );
  });

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0xc5e3f3, 0.012);
  scene.fog = fog;
  scene.background = new THREE.Color(0x9bc4de);

  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 360);
  scene.add(camera);
  const heldItemView = new HeldItemView(camera);

  const atlas = createTextureAtlas();
  const opaqueMat = createVoxelMaterial(atlas);
  const cutoutMat = createVoxelMaterial(atlas, { cutout: true });
  const waterMat = createWaterMaterial(atlas);

  const chunks = new ChunkManager(opaqueMat, cutoutMat, waterMat, settings.renderDistance);
  scene.add(chunks.group);

  const blockEntities = new BlockEntities(chunks);
  const blockPhysics = new BlockPhysics(chunks);

  const props = new PropsManager(chunks);
  scene.add(props.group);
  chunks.setCallbacks({
    onChunkLoaded: (cx, cz, trees) => props.onChunkLoaded(cx, cz, trees),
    onChunkUnloaded: (cx, cz) => props.onChunkUnloaded(cx, cz),
  });
  chunks.update(WORLD_SPAWN.x, WORLD_SPAWN.z);

  const dayNight = new DayNightCycle(scene, fog, props.lanternPositions);
  const effects = new AtmosphereEffects();
  scene.add(effects.group);
  const postFX = new PostProcessingPipeline(renderer, scene, camera, settings.quality);

  const audio = new AudioManager();

  const player = new PlayerController(camera, renderer.domElement, chunks, {
    onFootstep: (surface) => audio.playFootstep(surface),
    onWaterSplash: (x, y, z, intensity) => {
      effects.spawnSplash(x, y, z, intensity);
      audio.playSplash(intensity);
    },
    onFallLand: (fallDist, inWater) =>
      survival.applyFallDamage(fallDist, inWater, hotbar.inventory.getArmorPoints()),
    onFlightToggle: (flying) => {
      hud.showToast(flying ? 'Flight enabled (Space up / Shift down)' : 'Flight disabled', 2000);
    },
  });
  scene.add(player.model.group);

  const npcs = new NpcManager(chunks, props);
  scene.add(npcs.group);

  const animals = new AnimalManager(chunks);
  scene.add(animals.group);

  const vehicles = new VehicleManager(chunks);
  scene.add(vehicles.group);

  const driveKeys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    driveKeys.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    driveKeys.delete(e.code);
  });
  window.addEventListener('blur', () => driveKeys.clear());

  const hotbar = new Hotbar(app, atlas);
  const quests = new QuestManager(
    app,
    hotbar,
    () => audio.playQuestComplete(),
    (event, text) => {
      if (event === 'complete') {
        audio.playQuestComplete();
        hud.showToast('City Guide complete! Press M for the map & fast travel.', 4200);
      } else {
        audio.playPickup();
        hud.showToast(text, 2400);
      }
    },
  );

  const drops = new DropManager(chunks, {
    onCollectItem: (stack) => {
      if (survival.dead || survival.gameMode === 'spectator') return false;
      const ok = hotbar.inventory.addStack(stack);
      if (ok) audio.playPickup();
      return ok;
    },
    onCollectXp: (amount) => {
      if (survival.dead || survival.gameMode === 'spectator') return;
      survival.addXp(amount);
      audio.playXpOrb();
    },
  });
  scene.add(drops.group);

  let isLoading = true;
  let hudReady = false;
  player.setUiBlocked(true);

  const syncSurvivalUI = () => {
    settings.gameMode = survival.gameMode;
    settings.difficulty = survival.difficulty;
    player.syncModeFlags(survival.canFly(), survival.isNoClip(), survival.canSprint());
    hud.updateSurvival(
      survival.gameMode,
      survival.difficulty,
      survival.health,
      survival.hunger,
      survival.hasVitals(),
      survival.hardcoreDead,
      hotbar.inventory.getArmorPoints(),
      survival.air,
      survival.xpLevel,
      survival.xpProgress,
    );
    settingsMenu.syncState(settings, survival.hardcoreDead);
  };

  hotbar.inventory.onChange(() => {
    if (hudReady) syncSurvivalUI();
  });

  const survival = new SurvivalSystem(settings.gameMode, settings.difficulty, {
    onHurt: () => {
      hud.flashDamage();
      audio.playPlayerHurt();
      if (hotbar.inventory.getArmorPoints() > 0) hotbar.inventory.damageArmor(1);
    },
    onShieldBlock: () => {
      audio.playShieldBlock();
      hud.showToast('Shield blocked attack!', 1200);
      hotbar.inventory.damageSelectedTool(1);
    },
    onLevelUp: (lvl) => {
      audio.playLevelUp();
      hud.showToast(`Level Up! XP Level ${lvl}`, 2200);
    },
    onDeath: (cause, isHardcore) => {
      audio.playPlayerDeath();
      // Scatter items on Survival/Hardcore/Adventure death
      const spilled = hotbar.inventory.dropAllStacks();
      for (const s of spilled) {
        drops.spawnItemDrop(
          s.itemId,
          s.count,
          player.position.x,
          player.position.y + 0.8,
          player.position.z,
          s,
          undefined,
          undefined,
          0.9,
        );
      }
      closeAllModals();
      player.exitPointerLock();
      player.setUiBlocked(true);
      deathOverlay.show(cause, isHardcore);
    },
    onEat: (restored) => {
      audio.playEat();
      hud.showToast(`Ate food (+${restored} hunger)`, 1800);
    },
    onToast: (msg, ms) => hud.showToast(msg, ms),
    onStateChange: () => {
      if (hudReady) syncSurvivalUI();
    },
  });

  const grantStarterKit = () => {
    if (hotbar.inventory.unlimited) return;
    hotbar.addItem('wood_sword', 1);
    hotbar.addItem('bread', 3);
    hotbar.addItem('oak_plank', 8);
    hotbar.addItem('stick', 4);
    hotbar.selectSlot(0);
  };

  const tryEatFood = (itemId: ItemId) => {
    const def = ITEM_DEFS[itemId];
    if (def.category !== 'food' || !def.foodRestore) return;
    if (!survival.hasVitals() || survival.difficulty === 'peaceful') {
      hud.showToast('No need to eat in this mode/difficulty.', 2000);
      return;
    }
    if (survival.hunger >= survival.maxHunger) {
      hud.showToast('Already full!', 1500);
      return;
    }
    if (survival.eat(def.foodRestore)) {
      hotbar.consumeItem(itemId, 1);
    }
  };

  const handleBellRing = () => {
    audio.playBell();
    npcs.notifyBellRung();
    quests.onBellRung();
  };

  const agents = new AgentAvatarManager(chunks, props, {
    onBellRing: handleBellRing,
    onDoorToggle: (open) => audio.playDoor(open),
    onDeliverItems: (agentName, itemId, count, progress, goal) => {
      hotbar.addItem(itemId, count);
      audio.playCraft();
      hud.showToast(
        `[AI] ${agentName}: +${count} ${ITEM_DEFS[itemId].label} (${progress}/${goal})`,
        2200,
      );
    },
    onWorkComplete: (agentName, taskLabel) => {
      audio.playQuestComplete();
      hud.showToast(`[AI] ${agentName} finished ${taskLabel}!`, 2800);
    },
    onPlaceLight: (agentName, _x, _y, _z, progress, goal) => {
      audio.playDoor(true);
      hud.showToast(`[AI] ${agentName} placed a Lantern (${progress}/${goal})`, 2000);
    },
    onGuardAttack: (agentName, mobId, fromX, fromZ) => {
      const res = mobs.damageMobById(mobId, 4, fromX, fromZ);
      if (res.killed) {
        if (!survival.hasUnlimitedResources()) {
          drops.spawnItemDrop('cooked_meat', 1, res.x, res.y, res.z);
          drops.spawnXpOrbs(res.kind === 'voidwalker' ? 10 : 6, res.x, res.y, res.z);
        }
        hud.showToast(`[AI] ${agentName} defeated ${res.mobName ?? 'hostile mob'}!`, 2400);
      }
      return { hit: res.hit, killed: res.killed, mobName: res.mobName };
    },
  });
  scene.add(agents.group);

  const mobs = new MobManager(chunks, {
    onMobSound: (kind) => audio.playMobSound(kind),
    onBurstEffect: (x, y, z, intensity) => effects.spawnSplash(x, y, z, intensity),
    onMobDefeated: () => {
      hotbar.addEmeralds(1);
      quests.onMobDefeated();
      audio.playQuestComplete();
    },
    onPlayerHit: (kx, kz, amount, cause) => {
      if (!survival.isPlayerTargetable()) return;
      player.velocity.x += kx * (player.blocking ? 0.25 : 1);
      player.velocity.y = Math.max(player.velocity.y, player.blocking ? 1.5 : 4.2);
      player.velocity.z += kz * (player.blocking ? 0.25 : 1);
      survival.applyDamage(amount, cause, false, {
        armorPoints: hotbar.inventory.getArmorPoints(),
        blocking: player.blocking,
      });
    },
  });
  scene.add(mobs.group);

  vehicles.setEntityColliderProvider(() =>
    getEntityHulls().filter((h) => h.active).map(hullToBox),
  );

  const syncEntityHulls = (): void => {
    const hulls: EntityHull[] = [
      {
        id: 'player',
        active: !vehicles.isPlayerDriving(),
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        radius: 0.34,
        height: 1.75,
      },
    ];
    for (const n of npcs.getSnapshots()) {
      hulls.push({
        id: `npc_${n.id}`,
        active: true,
        x: n.x,
        y: n.y,
        z: n.z,
        radius: 0.31,
        height: 1.72,
      });
    }
    for (const a of agents.getAvatars()) {
      hulls.push({
        id: `agent_${a.id}`,
        active: true,
        x: a.x,
        y: a.y,
        z: a.z,
        radius: 0.34,
        height: 1.75,
      });
    }
    for (const h of animals.getHulls()) hulls.push(h);
    for (const h of mobs.getHulls()) hulls.push(h);
    setEntityHulls(hulls);
  };

  const getTimePhase = () => {
    if (dayNight.nightFactor > 0.5) return 'night';
    if (dayNight.timeOfDay < 0.36) return 'morning';
    if (dayNight.timeOfDay > 0.64) return 'evening';
    return 'day';
  };

  let respawnSeq = 0;
  const respawnAtSpawnPoint = () => {
    const sp = { ...(survival.spawnPoint ?? WORLD_SPAWN) };
    const seq = ++respawnSeq;
    player.seated = false;
    chunks.update(sp.x, sp.z, 16);
    void chunks.awaitChunksAround(sp.x, sp.z, 1).then(() => {
      if (seq !== respawnSeq) return;
      chunks.update(sp.x, sp.z, 16);
      const spot = findSafeStandPosition(chunks, sp.x, sp.z, sp.y - 0.1, {
        searchRadius: 4,
        minDrop: 6,
        maxRise: 2,
      });
      const px = spot ? spot.x : sp.x;
      const py = spot ? spot.y : sp.y;
      const pz = spot ? spot.z : sp.z;
      player.position.set(px, py, pz);
      player.velocity.set(0, 0, 0);
      player.resetFallTracking();
      player.model.group.position.copy(player.position);
      chunks.update(px, pz, 16);
    });
  };

  const saveNow = async (): Promise<boolean> => {
    const ok = await saveWorld({
      version: 1,
      savedAt: Date.now(),
      timeOfDay: dayNight.timeOfDay,
      playerPos: {
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        yaw: player.yaw,
        pitch: player.pitch,
      },
      overrides: chunks.exportOverrides(),
      inventory: hotbar.inventory.serialize(),
      survival: survival.serialize(),
      blockEntities: blockEntities.serialize(),
    });
    return ok;
  };

  const deathOverlay = new DeathOverlay(app, {
    onRespawn: () => {
      survival.respawn();
      respawnAtSpawnPoint();
      player.setUiBlocked(false);
      player.requestPointerLock();
      syncSurvivalUI();
    },
    onSpectateHardcore: () => {
      survival.enterHardcoreSpectator();
      hotbar.setMode('spectator');
      player.setUiBlocked(false);
      player.requestPointerLock();
      syncSurvivalUI();
      hud.showToast('Hardcore ended — flying in Spectator mode.');
    },
    onResetHardcore: () => {
      survival.resetHardcoreWorld();
      hotbar.setMode('hardcore');
      grantStarterKit();
      respawnAtSpawnPoint();
      player.setUiBlocked(false);
      player.requestPointerLock();
      syncSurvivalUI();
      void saveNow();
      hud.showToast('New Hardcore run started — stay alive!');
    },
  });

  const anyModalOpen = () =>
    settingsMenu.isOpen() ||
    dialogueModal.isOpen() ||
    worldMap.isOpen() ||
    craftingModal.isOpen() ||
    inventoryModal.isOpen() ||
    chestModal.isOpen() ||
    furnaceModal.isOpen() ||
    enchantModal.isOpen() ||
    deathOverlay.isVisible();

  const closeAllModals = (
    except?: 'map' | 'settings' | 'dialogue' | 'craft' | 'inventory' | 'chest' | 'furnace' | 'enchant',
  ) => {
    pauseOverlay.hide();
    if (except !== 'settings') settingsMenu.setOpen(false, 'close');
    if (except !== 'dialogue') dialogueModal.close('close');
    if (except !== 'map') worldMap.setOpen(false, 'close');
    if (except !== 'craft') craftingModal.setOpen(false, 'close');
    if (except !== 'inventory') inventoryModal.setOpen(false, 'close');
    if (except !== 'chest') chestModal.close('close');
    if (except !== 'furnace') furnaceModal.close('close');
    if (except !== 'enchant') enchantModal.close('close');
  };

  const applySettings = (next: GameSettings) => {
    const modeChanged = next.gameMode !== survival.gameMode;
    const diffChanged = next.difficulty !== survival.difficulty;

    settings.renderDistance = next.renderDistance;
    settings.shadows = next.shadows;
    settings.quality = next.quality;

    if (modeChanged) {
      if (survival.setGameMode(next.gameMode)) {
        hotbar.setMode(survival.gameMode);
        if (survival.gameMode !== 'spectator') deathOverlay.hide();
        hud.showToast(
          survival.gameMode === 'hardcore'
            ? 'Hardcore Mode — Difficulty locked to Hard!'
            : `Mode: ${survival.gameMode.charAt(0).toUpperCase() + survival.gameMode.slice(1)}`,
          2200,
        );
      }
    }
    if (diffChanged && !modeChanged) survival.setDifficulty(next.difficulty);

    chunks.setRenderDistance(next.renderDistance);
    chunks.setShadowsEnabled(next.shadows);
    props.setShadowsEnabled(next.shadows);
    dayNight.setShadowsEnabled(next.shadows);
    renderer.shadowMap.enabled = next.shadows;

    const shadowRes = next.quality === 'high' ? 2048 : next.quality === 'medium' ? 1024 : 512;
    dayNight.setShadowQuality(shadowRes);
    effects.setQuality(next.quality);
    postFX.applyQuality(next.quality);
    effects.setPixelRatio(renderer.getPixelRatio());
    props.shadowDirty = true;
    renderer.shadowMap.needsUpdate = true;
    syncSurvivalUI();
  };

  const pauseOverlay = new PauseOverlay(app, () => {
    audio.unlock();
    if (isLoading || anyModalOpen()) return;
    pauseOverlay.hide();
    player.setUiBlocked(false);
    player.requestPointerLock();
  });

  const handleSubModalToggle = (isOpen: boolean, reason: 'resume' | 'close') => {
    if (isOpen) {
      pauseOverlay.hide();
      player.exitPointerLock();
      player.setUiBlocked(true);
    } else if (deathOverlay.isVisible() || anyModalOpen()) {
      player.setUiBlocked(true);
    } else if (reason === 'resume') {
      pauseOverlay.hide();
      player.setUiBlocked(false);
      player.requestPointerLock();
    } else if (!player.isPointerLocked()) {
      player.setUiBlocked(true);
      pauseOverlay.show();
    } else {
      player.setUiBlocked(false);
    }
  };

  const dropFromPlayer = (stack: { itemId: ItemId; count: number; durability?: number; maxDurability?: number; enchants?: Record<string, number> }) => {
    const fwd = player.getForwardDirection(new THREE.Vector3());
    drops.spawnItemDrop(
      stack.itemId,
      stack.count,
      player.position.x + fwd.x * 1.1,
      player.position.y + 1.1,
      player.position.z + fwd.z * 1.1,
      stack as never,
      fwd.x * 3.4,
      fwd.z * 3.4,
      1.1,
    );
  };

  const craftingModal = new CraftingModal(app, hotbar, handleSubModalToggle, () => audio.playCraft());
  const inventoryModal = new InventoryModal(app, hotbar, handleSubModalToggle, () => audio.playCraft(), dropFromPlayer);
  const chestModal = new ChestModal(app, hotbar, blockEntities, handleSubModalToggle);
  const furnaceModal = new FurnaceModal(
    app,
    hotbar,
    blockEntities,
    survival,
    handleSubModalToggle,
    () => audio.playXpOrb(),
  );
  const enchantModal = new EnchantModal(app, hotbar, survival, handleSubModalToggle, () => audio.playLevelUp());

  const worldMap = new WorldMap(
    app,
    (isOpen, reason) => {
      if (isOpen) {
        closeAllModals('map');
        player.exitPointerLock();
        player.setUiBlocked(true);
      } else if (reason === 'resume') {
        pauseOverlay.hide();
        player.setUiBlocked(false);
        player.requestPointerLock();
      } else if (anyModalOpen()) {
        player.setUiBlocked(true);
      } else {
        pauseOverlay.hide();
        player.setUiBlocked(false);
      }
    },
    async (x, y, z) => {
      if (vehicles.isPlayerDriving()) vehicles.exitVehicle();
      player.seated = false;
      chunks.update(x, z, 16);
      // Wait for the destination and its neighbours so findSafeStandPosition sees real geometry.
      await chunks.awaitChunksAround(x, z, 1);
      const spot = findSafeStandPosition(chunks, x, z, y - 0.1, {
        searchRadius: 4,
        minDrop: 6,
        maxRise: 2,
      });
      if (spot) {
        player.position.set(spot.x, spot.y, spot.z);
      } else {
        player.position.set(x, y, z);
      }
      player.velocity.set(0, 0, 0);
      player.resetFallTracking();
      player.model.group.position.copy(player.position);
      chunks.update(player.position.x, player.position.z, 16);
      hud.showToast(`Fast traveled to ${getMetroDistrictLabel(getMetroDistrict(x, z))}`, 2200);
    },
  );

  let smoothFps = 60;
  const getGameStatusSnapshot = () => {
    const driven = vehicles.getDrivenInfo();
    return {
      fps: smoothFps,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      chunksLoaded: chunks.getAllChunksCount(),
      renderDistance: settings.renderDistance,
      quality: settings.quality,
      shadows: settings.shadows,
      gameMode: survival.gameMode,
      difficulty: survival.difficulty,
      health: survival.health,
      maxHealth: survival.maxHealth,
      hunger: survival.hunger,
      xpLevel: survival.xpLevel,
      district: getMetroDistrictLabel(getMetroDistrict(player.position.x, player.position.z)),
      timePhase: getTimePhase(),
      timeOfDay: dayNight.timeOfDay,
      playerPos: { x: player.position.x, y: player.position.y, z: player.position.z },
      driving: driven ? driven.name : null,
      vehicleCount: vehicles.getCount(),
      npcCount: npcs.getSnapshots().length,
      mobCount: mobs.getActiveRadarDots().length,
      animalCount: animals.getCount(),
      activeQuest: quests.getActiveSummary(),
    };
  };

  const dialogueModal = new DialogueModal(
    app,
    npcs,
    quests,
    hotbar,
    getTimePhase,
    handleSubModalToggle,
    () => audio.playNpcTalk(),
    agents,
    getGameStatusSnapshot,
  );

  const interactables = new Interactables(
    player,
    props,
    {
      onBellRing: handleBellRing,
      onDoorToggle: (open) => audio.playDoor(open),
      onTalkNpc: (npcId) => {
        if (isLoading || survival.dead) return;
        closeAllModals('dialogue');
        player.exitPointerLock();
        quests.onTalkedToVillager();
        dialogueModal.openForNpc(npcId);
      },
      onTalkAgent: (agentId) => {
        if (isLoading || survival.dead) return;
        closeAllModals('dialogue');
        player.exitPointerLock();
        dialogueModal.openForAgent(agentId);
      },
      onOpenCraftingTable: () => {
        if (isLoading || survival.dead) return;
        closeAllModals('craft');
        craftingModal.setOpen(true);
      },
      onOpenFurnace: (x, y, z) => {
        if (isLoading || survival.dead) return;
        closeAllModals('furnace');
        furnaceModal.openAt(x, y, z);
      },
      onOpenChest: (x, y, z) => {
        if (isLoading || survival.dead) return;
        closeAllModals('chest');
        chestModal.openAt(x, y, z);
      },
      onUseBed: (x, y, z) => {
        survival.setSpawnPoint(x + 0.5, y + 1.1, z + 0.5);
        if (dayNight.nightFactor > 0.28 || dayNight.timeOfDay > 0.65) {
          dayNight.timeOfDay = 0.28;
          hud.showToast('Slept through the night! Spawn point set.', 2600);
        }
      },
      onOpenEnchantTable: () => {
        if (isLoading || survival.dead) return;
        closeAllModals('enchant');
        enchantModal.openModal();
      },
      onEnterVehicle: (carId) => {
        if (isLoading || survival.dead) return;
        if (vehicles.enterVehicle(carId)) {
          player.model.group.visible = false;
          hud.showToast('WASD to drive · Space handbrake · E to exit', 2400);
        }
      },
      onExitVehicle: () => {
        const out = vehicles.exitVehicle();
        if (out) {
          player.position.set(out.x, out.y, out.z);
          player.velocity.set(0, 0, 0);
          player.resetFallTracking();
          player.model.group.position.copy(player.position);
          player.model.group.visible = !player.firstPerson;
        } else {
          hud.showToast('No clear room to exit the car here!', 1800);
        }
      },
    },
    npcs,
    chunks,
    vehicles,
    agents,
  );

  const voxelBuilder = new VoxelBuilder(
    player,
    chunks,
    props,
    hotbar,
    survival,
    blockEntities,
    blockPhysics,
    renderer.domElement,
    {
      onTryHitMob: (eye, fwd, dmg, isCrit) => {
        const mobRes = mobs.tryHitMob(eye, fwd, dmg, isCrit);
        if (mobRes.hit) {
          if (isCrit) {
            audio.playCritHit();
            hud.showToast('Critical Hit!', 900);
          }
          if (mobRes.killed) {
            if (!survival.hasUnlimitedResources()) {
              drops.spawnItemDrop('cooked_meat', 1, mobRes.x, mobRes.y, mobRes.z);
              drops.spawnXpOrbs(mobRes.kind === 'voidwalker' ? 10 : 6, mobRes.x, mobRes.y, mobRes.z);
            }
          }
          return true;
        }
        const aniRes = animals.tryHitAnimal(eye, fwd, dmg * (isCrit ? 1.5 : 1));
        if (aniRes.hit) {
          audio.playMobSound('hit');
          if (aniRes.killed) {
            drops.spawnItemDrop('raw_meat', 2, aniRes.x, aniRes.y, aniRes.z);
            if (aniRes.kind === 'cow') drops.spawnItemDrop('leather', 2, aniRes.x, aniRes.y, aniRes.z);
            if (aniRes.kind === 'sheep') drops.spawnItemDrop('wool', 2, aniRes.x, aniRes.y, aniRes.z);
            drops.spawnXpOrbs(3, aniRes.x, aniRes.y, aniRes.z);
          }
          return true;
        }
        return false;
      },
      onBlockBroken: (_block, surf, x, y, z) => {
        audio.playBlockBreak(surf);
        effects.spawnSplash(x, y, z, 0.55);
        props.shadowDirty = true;
        quests.onBlockBroken();
      },
      onBlockPlaced: (_block, surf) => {
        audio.playBlockPlace(surf);
        props.shadowDirty = true;
        quests.onBlockPlaced();
      },
      onTreePunched: (felled, x, y, z) => {
        audio.playBlockBreak('wood');
        effects.spawnSplash(x, y, z, felled ? 0.9 : 0.45);
        quests.onTreePunched();
        quests.onBlockBroken();
        if (felled) hud.showToast('Tree felled! Check sapling & logs.', 2200);
      },
      onSpawnDrop: (itemId, count, x, y, z) => drops.spawnItemDrop(itemId, count, x, y, z),
      onSpawnXp: (amount, x, y, z) => drops.spawnXpOrbs(amount, x, y, z),
      onSwing: () => heldItemView.triggerSwing(),
      onToolBreak: (label) => {
        audio.playToolBreak();
        hud.showToast(`${label} broke!`, 2000);
      },
      onEatSelectedFood: (itemId) => tryEatFood(itemId),
      onMiningProgress: (p) => hud.setMiningProgress(p),
      onBlockedAction: (msg) => hud.showToast(msg, 2600),
      isOccupiedByEntity: (bx, by, bz) => isCellOccupied(chunks, bx, by, bz, 'player'),
    },
  );
  scene.add(voxelBuilder.highlightMesh);

  const openSettings = () => {
    if (isLoading) return;
    closeAllModals('settings');
    player.exitPointerLock();
    settingsMenu.setOpen(true);
  };

  const settingsMenu = new SettingsMenu(
    app,
    settings,
    applySettings,
    (isOpen, reason) => {
      if (isOpen) {
        pauseOverlay.hide();
        player.setUiBlocked(true);
      } else if (anyModalOpen()) {
        player.setUiBlocked(true);
      } else if (reason === 'resume') {
        pauseOverlay.hide();
        player.setUiBlocked(false);
        player.requestPointerLock();
      } else if (!player.isPointerLocked()) {
        player.setUiBlocked(true);
        pauseOverlay.show();
      } else {
        player.setUiBlocked(false);
      }
    },
    () => {
      survival.resetHardcoreWorld();
      hotbar.setMode('hardcore');
      grantStarterKit();
      respawnAtSpawnPoint();
      syncSurvivalUI();
      void saveNow();
      hud.showToast('New Hardcore run started!');
    },
    () => {
      void saveNow().then((ok) => {
        hud.showToast(ok ? 'World saved!' : 'Save unavailable', 1800);
      });
    },
    () => {
      void clearWorldSave().then(() => {
        chunks.clearOverrides();
        blockEntities.clearAll();
        survival.setGameMode('survival');
        hotbar.setMode('survival');
        grantStarterKit();
        quests.resetGuide();
        survival.spawnPoint = null;
        respawnAtSpawnPoint();
        syncSurvivalUI();
        hud.showToast('World save cleared — fresh start with starter kit!', 2600);
      });
    },
  );

  const hud = new Hud(app, openSettings);
  hudReady = true;
  hotbar.setMode(survival.gameMode);
  syncSurvivalUI();

  // Attempt non-blocking restore from IndexedDB
  void loadWorld().then((saved) => {
    if (!saved) {
      if (survival.gameMode === 'survival') {
        grantStarterKit();
        hud.showToast('Starter kit equipped — follow the City Guide on the left!', 4200);
      }
      return;
    }
    quests.dismissGuide();
    chunks.importOverrides(saved.overrides);
    blockEntities.deserialize(saved.blockEntities);
    survival.deserialize(saved.survival);
    hotbar.inventory.deserialize(saved.inventory);
    hotbar.syncModeDisplay(survival.gameMode);
    dayNight.timeOfDay = saved.timeOfDay ?? dayNight.timeOfDay;
    if (saved.playerPos) {
      const sp = saved.playerPos;
      chunks.update(sp.x, sp.z, 16);
      const spot = findSafeStandPosition(chunks, sp.x, sp.z, sp.y - 0.1, {
        searchRadius: 4,
        minDrop: 6,
        maxRise: 2.5,
      });
      if (spot) player.position.set(spot.x, spot.y, spot.z);
      else player.position.set(sp.x, sp.y, sp.z);
      player.yaw = saved.playerPos.yaw ?? 0;
      player.pitch = saved.playerPos.pitch ?? -0.1;
      player.resetFallTracking();
    }
    syncSurvivalUI();
    hud.showToast('Loaded saved world!', 2200);
  });

  window.addEventListener('pagehide', () => {
    if (!survival.dead) void saveNow();
  });

  const minimap = new Minimap(app);
  new TouchControls(app, player, () => audio.unlock(), {
    onInventory: () => {
      if (isLoading || deathOverlay.isVisible() || dialogueModal.isOpen()) return;
      if (inventoryModal.isOpen()) inventoryModal.setOpen(false, 'close');
      else { closeAllModals('inventory'); inventoryModal.setOpen(true); }
    },
    onCraft: () => {
      if (isLoading || deathOverlay.isVisible() || dialogueModal.isOpen() || survival.gameMode === 'spectator') return;
      if (craftingModal.isOpen()) craftingModal.setOpen(false, 'close');
      else { closeAllModals('craft'); craftingModal.setOpen(true); }
    },
    onMap: () => {
      if (isLoading || deathOverlay.isVisible() || dialogueModal.isOpen()) return;
      worldMap.toggle();
    },
    onEat: () => {
      if (isLoading || deathOverlay.isVisible() || anyModalOpen()) return;
      const food = hotbar.findAnyFood();
      if (food) tryEatFood(food);
      else hud.showToast('No food in inventory!', 1800);
    },
  });

  player.setCallbacks({
    onInteract: () => {
      audio.unlock();
      if (!survival.dead) interactables.trigger();
    },
    onPointerLockChange: (locked) => {
      if (isLoading) return;
      if (locked) {
        pauseOverlay.hide();
        if (!anyModalOpen()) player.setUiBlocked(false);
      } else if (!anyModalOpen()) {
        player.setUiBlocked(true);
        pauseOverlay.show();
      }
    },
  });

  window.addEventListener('keydown', (e) => {
    audio.unlock();
    if (isLoading || deathOverlay.isVisible()) return;

    const activeTag = document.activeElement?.tagName || '';
    const typingInInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

    if (e.code === 'KeyM' && !e.repeat && !typingInInput && !dialogueModal.isOpen()) {
      e.preventDefault();
      if (worldMap.isOpen()) {
        worldMap.setOpen(false, 'close');
      } else {
        closeAllModals('map');
        worldMap.setOpen(true);
      }
      return;
    }

    if (e.code === 'KeyI' && !e.repeat && !typingInInput && !dialogueModal.isOpen() && !settingsMenu.isOpen()) {
      e.preventDefault();
      if (inventoryModal.isOpen()) {
        inventoryModal.setOpen(false, 'close');
      } else {
        closeAllModals('inventory');
        inventoryModal.setOpen(true);
      }
      return;
    }

    if (e.code === 'KeyC' && !e.repeat && !typingInInput && !dialogueModal.isOpen() && !settingsMenu.isOpen() && survival.gameMode !== 'spectator') {
      e.preventDefault();
      if (craftingModal.isOpen()) {
        craftingModal.setOpen(false, 'close');
      } else {
        closeAllModals('craft');
        craftingModal.setOpen(true);
      }
      return;
    }

    if (e.code === 'KeyQ' && !e.repeat && !typingInInput && !anyModalOpen() && survival.gameMode !== 'spectator') {
      const dropped = hotbar.inventory.dropSelectedStack(true);
      if (dropped) dropFromPlayer(dropped);
      return;
    }

    if (e.code === 'KeyF' && !e.repeat && !typingInInput && !anyModalOpen()) {
      const food = hotbar.findAnyFood();
      if (!food) {
        hud.showToast('No food — harvest wheat (C → Bread) or hunt animals!', 2200);
      } else {
        tryEatFood(food);
      }
      return;
    }

    if (e.key === 'Tab' && !anyModalOpen()) {
      e.preventDefault();
      openSettings();
      return;
    }

    if (e.key === 'Escape' && !anyModalOpen()) {
      e.preventDefault();
      player.exitPointerLock();
      player.setUiBlocked(true);
      pauseOverlay.show();
    }
  });

  renderer.domElement.addEventListener('click', () => {
    audio.unlock();
    if (!isLoading && !anyModalOpen()) {
      pauseOverlay.hide();
      player.setUiBlocked(false);
      player.requestPointerLock();
    }
  });

  const handleResize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    postFX.setSize(width, height);
    effects.setPixelRatio(renderer.getPixelRatio());
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  window.__GAME__ = {
    isReady: () => !isLoading,
    getPlayerState: () => ({
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      yaw: player.yaw,
      pitch: player.pitch,
      grounded: player.grounded,
      inWater: player.inWater,
      firstPerson: player.firstPerson,
      pointerLocked: player.isPointerLocked(),
      paused: pauseOverlay.isVisible(),
      settingsOpen: settingsMenu.isOpen(),
    }),
    teleport: (x, y, z, yaw, pitch) => {
      player.seated = false;
      player.velocity.set(0, 0, 0);
      if (typeof yaw === 'number') player.yaw = yaw;
      if (typeof pitch === 'number') player.pitch = pitch;
      chunks.update(x, z, 16);
      const spot = findSafeStandPosition(chunks, x, z, y - 0.1, {
        searchRadius: 3.5,
        minDrop: 5,
        maxRise: 1.5,
      });
      if (spot) player.position.set(spot.x, spot.y, spot.z);
      else player.position.set(x, y, z);
      player.resetFallTracking();
      player.model.group.position.copy(player.position);
      player.model.group.rotation.y = player.yaw;
      chunks.update(player.position.x, player.position.z, 16);
    },
    setRenderDistance: (dist) => {
      const clamped = Math.max(3, Math.min(8, Math.round(dist)));
      applySettings({ ...settings, renderDistance: clamped });
      chunks.update(player.position.x, player.position.z);
    },
    setTimeOfDay: (t) => {
      dayNight.timeOfDay = ((t % 1) + 1) % 1;
      dayNight.update(0, player.position, settings.renderDistance);
      props.setLanternGlow(dayNight.nightFactor);
      renderer.shadowMap.needsUpdate = true;
    },
    getRenderStats: () => ({
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      chunksLoaded: chunks.getAllChunksCount(),
    }),
    getAgentAvatars: () => agents.getAvatars(),
    placeAgent: (id, x, y, z, yaw, pitch, status) =>
      agents.placeAgent(id, x, y, z, yaw, pitch, status),
    setAgentStatus: (id, status) => agents.setAgentStatus(id, status),
    talkToAgent: (id) => {
      if (isLoading || survival.dead || !agents.getAgentById(id)) return false;
      closeAllModals('dialogue');
      player.exitPointerLock();
      dialogueModal.openForAgent(id);
      return true;
    },
    assignAgentTask: (id, task) =>
      agents.assignTask(id, task, player.position.x, player.position.z),
    stepAgent: (id, input) => agents.stepAgent(id, input),
    followAgent: (id, view) => agents.followAgent(id, view),
    getNpcs: () =>
      npcs.getSnapshots().map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role,
        action: n.action,
        thought: n.thought,
        speech: n.speech,
        x: n.x,
        y: n.y,
        z: n.z,
        indoors: n.indoors,
      })),
    getMobs: () => mobs.getSnapshots(),
    ringBell: () => {
      props.ringBell();
      handleBellRing();
    },
    setGameMode: (mode) => {
      if (survival.setGameMode(mode)) {
        hotbar.setMode(survival.gameMode);
        if (survival.gameMode !== 'spectator') deathOverlay.hide();
        syncSurvivalUI();
      }
    },
    setDifficulty: (diff) => {
      survival.setDifficulty(diff);
      syncSurvivalUI();
    },
    getSurvivalState: () => ({
      ...survival.getState(),
      flying: player.flying,
    }),
    setHunger: (value) => {
      survival.setHunger(value);
      syncSurvivalUI();
    },
    damagePlayer: (amount, cause = 'Took damage') => {
      survival.applyDamage(amount, cause, true, {
        armorPoints: hotbar.inventory.getArmorPoints(),
        blocking: player.blocking,
      });
      syncSurvivalUI();
    },
    giveItem: (itemId, count = 1) => {
      hotbar.addItem(itemId as ItemId, count);
    },
    addXp: (amount) => {
      survival.addXp(amount);
      syncSurvivalUI();
    },
    getFullState: () => ({
      armorPoints: hotbar.inventory.getArmorPoints(),
      air: Math.round(survival.air),
      xpLevel: survival.xpLevel,
      animalCount: animals.getCount(),
      spawnPoint: survival.spawnPoint,
      sneaking: player.sneaking,
    }),
    saveNow,
    clearSave: clearWorldSave,
    getDistrict: () => getMetroDistrictLabel(getMetroDistrict(player.position.x, player.position.z)),
    getVehicleCount: () => vehicles.getCount(),
  };

  const loadRadius = Math.min(settings.renderDistance, 4);
  const clock = new THREE.Clock();
  const playerForward = new THREE.Vector3();
  let elapsed = 0;
  let frameCount = 0;
  let autoSaveTimer = 0;

  function animate(): void {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (dt > 0.0005) smoothFps = smoothFps * 0.9 + (1 / dt) * 0.1;
    elapsed += dt;
    frameCount++;

    waterMat.userData.uTime.value = elapsed;

    if (isLoading) {
      chunks.update(WORLD_SPAWN.x, WORLD_SPAWN.z, 32);
      const progress = chunks.getLoadProgress(WORLD_SPAWN.x, WORLD_SPAWN.z, loadRadius);
      loadingScreen.setProgress(
        progress.ratio,
        `Generating city (${progress.loaded}/${progress.total} chunks)...`,
      );
      if (progress.ratio >= 1 && chunks.isChunkLoaded(WORLD_SPAWN.x, WORLD_SPAWN.z)) {
        isLoading = false;
        player.setUiBlocked(false);
        renderer.shadowMap.needsUpdate = true;
        loadingScreen.hide();
        hud.startHintTimer();
      }
    } else {
      autoSaveTimer += dt;
      if (autoSaveTimer >= 25) {
        autoSaveTimer = 0;
        if (!survival.dead) void saveNow();
      }

      player.syncModeFlags(survival.canFly(), survival.isNoClip(), survival.canSprint());
      syncEntityHulls();
      const driving = vehicles.isPlayerDriving();
      if (driving) {
        // Driving never runs on-foot physics, even while a modal overlay is open:
        // with a modal open the car simply coasts with zero input and the model stays hidden.
        const modalOpen = anyModalOpen();
        const throttle = modalOpen
          ? 0
          : (driveKeys.has('KeyW') || driveKeys.has('ArrowUp') ? 1 : 0) -
            (driveKeys.has('KeyS') || driveKeys.has('ArrowDown') ? 1 : 0);
        const steer = modalOpen
          ? 0
          : (driveKeys.has('KeyD') || driveKeys.has('ArrowRight') ? 1 : 0) -
            (driveKeys.has('KeyA') || driveKeys.has('ArrowLeft') ? 1 : 0);
        const brake = !modalOpen && driveKeys.has('Space');
        vehicles.update(dt, player.position, { throttle, steer, brake });
        const info = vehicles.getDrivenInfo();
        if (info) {
          player.position.set(info.x, info.y, info.z);
          player.yaw = info.yaw;
          player.model.group.position.copy(player.position);
          player.model.group.visible = false;
        }
        vehicles.applyChaseCamera(camera);
      } else {
        vehicles.update(dt, player.position);
        player.update(dt);
      }
      player.getForwardDirection(playerForward);
      const horizSpeed = Math.hypot(player.velocity.x, player.velocity.z);

      survival.update(dt, {
        horizSpeed,
        sprinting: player.isSprinting,
        swimming: player.inWater,
        headUnderwater: player.headUnderwater,
      });

      blockEntities.update(dt);
      blockPhysics.update(dt);
      drops.update(dt, player.position, !survival.dead && survival.gameMode !== 'spectator');

      const heldStack = hotbar.getSelectedStack();
      heldItemView.setItem(heldStack?.itemId ?? null);
      heldItemView.setBlocking(player.blocking);
      heldItemView.update(dt, player.firstPerson && !player.noClip, horizSpeed);

      animals.update(dt, player.position, heldStack?.itemId === 'wheat');

      mobs.update(dt, player.position, playerForward, horizSpeed, dayNight.nightFactor, {
        difficulty: survival.difficulty,
        targetable: survival.isPlayerTargetable(),
      });
      const mobRadar = mobs.getActiveRadarDots();

      npcs.update(
        dt,
        {
          playerPos: player.position,
          timeOfDay: dayNight.timeOfDay,
          nightFactor: dayNight.nightFactor,
          mobs: mobRadar,
        },
        camera,
      );
      agents.update(
        dt,
        player.position,
        mobs.getSnapshots().filter((m) => m.active),
        camera,
      );
      interactables.update();
      voxelBuilder.update(dt);
      quests.updatePlayerPosition(player.position.x, player.position.z);
      chunks.update(player.position.x, player.position.z, 4);
    }

    if (agents.isFollowingAgent()) {
      agents.applyCameraOverride(camera);
    }

    props.update(dt);
    const activeStack = hotbar.getSelectedStack();
    const holdingLight =
      activeStack?.itemId === 'torch_block' || activeStack?.itemId === 'lantern_block';
    dayNight.update(dt, player.position, settings.renderDistance, holdingLight, player.headUnderwater);
    props.setLanternGlow(dayNight.nightFactor);
    effects.update(
      dt,
      elapsed,
      player.position,
      dayNight.sunDirection,
      dayNight.sunElevation,
      dayNight.nightFactor,
    );
    audio.updateAmbient(dt, player.position.x, player.position.z, dayNight.nightFactor);

    hud.update(interactables.getCurrentPrompt(), player.firstPerson, player.isPointerLocked());
    if (import.meta.env.DEV) {
      hud.updateDebug(
        dt,
        chunks.getAllChunksCount(),
        player.position.x,
        player.position.y,
        player.position.z,
      );
    }
    const carPos = vehicles.getPositions();
    const driven = vehicles.getDrivenInfo();
    hud.updateDistrict(
      getMetroDistrictLabel(getMetroDistrict(player.position.x, player.position.z)),
      driven ? { name: driven.name, speedKmh: driven.speedKmh } : null,
    );
    minimap.update(
      player.position.x,
      player.position.z,
      player.yaw,
      npcs.getPositions(),
      agents.getPositions(),
      mobs.getActiveRadarDots(),
      carPos,
    );
    worldMap.update(
      player.position.x,
      player.position.z,
      player.yaw,
      npcs.getPositions(),
      agents.getPositions(),
      mobs.getActiveRadarDots(),
      carPos,
    );

    if (settings.shadows && (props.shadowDirty || vehicles.isPlayerDriving() || frameCount % 2 === 0)) {
      renderer.shadowMap.needsUpdate = true;
      props.shadowDirty = false;
    }

    renderer.info.reset();
    postFX.render();
  }

  applySettings(settings);
  animate();
}

init();
