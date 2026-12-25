import * as THREE from 'three';
import {
  CHUNK_HEIGHT,
  PLAYER_EYE_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  WORLD_SPAWN,
} from '../config';
import type { SurfaceType } from '../types';
import type { ChunkManager } from '../world/ChunkManager';
import {
  findSafeStandPosition,
  isHeadInWater,
  isPlayerInWater,
  makePlayerBox,
  moveWithCollisions,
  overlapsAnySolid,
  raycastCameraDistance,
} from './Collision';
import { PlayerModel, type CharacterPose } from './PlayerModel';

export interface TouchInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  jumpQueued: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

export interface PlayerAudioHooks {
  onFootstep?: (surface: SurfaceType) => void;
  onWaterSplash?: (x: number, y: number, z: number, intensity: number) => void;
  onFallLand?: (fallDist: number, inWater: boolean) => void;
  onFlightToggle?: (flying: boolean) => void;
}

const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'KeyV',
  'KeyE',
  'ShiftLeft',
  'ShiftRight',
]);

export class PlayerController {
  public readonly position = new THREE.Vector3(WORLD_SPAWN.x, WORLD_SPAWN.y, WORLD_SPAWN.z);
  public readonly velocity = new THREE.Vector3();
  public readonly model = new PlayerModel();

  public yaw = 0; // 0 looks toward -Z (straight at plaza bell & distant waterfall!)
  public pitch = -0.14;
  public firstPerson = false;
  public grounded = false;
  public inWater = false;
  public headUnderwater = false;
  public seated = false;
  public sneaking = false;
  public blocking = false;
  public canSprint = true;
  public flightAllowed = false;
  public flying = false;
  public noClip = false;
  public isSprinting = false;

  private seatPosition = new THREE.Vector3();
  private seatYaw = 0;
  private characterYaw = 0;
  private cameraDist = 5.4;
  private smoothCamDist = 5.4;
  private footstepAccum = 0;
  private wasInWater = false;
  private wasGrounded = true;
  private fallPeakY = WORLD_SPAWN.y;
  private lastSpaceDownMs = 0;
  private pointerLocked = false;
  private uiBlocked = false;
  private splashCooldown = 0;

  private readonly keys = new Set<string>();
  private readonly chunks: ChunkManager;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly hooks: PlayerAudioHooks;
  public readonly touchInput: TouchInputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    jumpQueued: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
  };

  private onPointerLockChangeCb?: (locked: boolean) => void;
  private onInteractCb?: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    chunks: ChunkManager,
    hooks: PlayerAudioHooks = {},
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.chunks = chunks;
    this.hooks = hooks;
    this.model.group.position.copy(this.position);

    this.bindEvents();
  }

  public setCallbacks(cbs: {
    onPointerLockChange?: (locked: boolean) => void;
    onInteract?: () => void;
  }): void {
    this.onPointerLockChangeCb = cbs.onPointerLockChange;
    this.onInteractCb = cbs.onInteract;
  }

  public setUiBlocked(blocked: boolean): void {
    this.uiBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.exitPointerLock();
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.domElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestPointerLock(): void {
    if (this.uiBlocked) return;
    if (document.pointerLockElement !== this.domElement && this.domElement.requestPointerLock) {
      try {
        this.domElement.requestPointerLock();
      } catch {
        // Ignore on mobile / sandboxed contexts
      }
    }
  }

  public toggleFirstPerson(): void {
    this.firstPerson = !this.firstPerson;
    this.model.group.visible = !this.firstPerson;
  }

  public resetFallTracking(): void {
    this.fallPeakY = this.position.y;
    this.wasGrounded = true;
  }

  public syncModeFlags(canFly: boolean, noClip: boolean, canSprint: boolean): void {
    this.flightAllowed = canFly;
    this.noClip = noClip;
    this.canSprint = canSprint;
    if (noClip) {
      this.flying = true;
      this.seated = false;
      this.firstPerson = true;
      this.model.group.visible = false;
      this.velocity.set(0, 0, 0);
    } else if (!canFly && this.flying) {
      this.flying = false;
      this.resetFallTracking();
    }
  }

  public sitAt(x: number, y: number, z: number, facingYaw: number): void {
    this.seated = true;
    this.seatPosition.set(x, y, z);
    this.seatYaw = facingYaw;
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.characterYaw = facingYaw;
  }

  public standUp(): void {
    if (!this.seated) return;
    this.seated = false;
    const fwdX = -Math.sin(this.seatYaw);
    const fwdZ = -Math.cos(this.seatYaw);
    // Seat height is 0.16 above the floor for benches; probe for a clear supported spot.
    const spot = findSafeStandPosition(
      this.chunks,
      this.seatPosition.x,
      this.seatPosition.z,
      this.seatPosition.y - 0.16,
      {
        searchRadius: 2.2,
        minDrop: 1.2,
        maxRise: 0.5,
        preferDir: { x: fwdX, z: fwdZ },
      },
    );
    if (spot) {
      this.position.set(spot.x, spot.y, spot.z);
    } else {
      this.position.set(
        this.seatPosition.x + fwdX * 0.65,
        this.seatPosition.y - 0.06,
        this.seatPosition.z + fwdZ * 0.65,
      );
    }
    this.velocity.set(0, 0, 0);
    this.resetFallTracking();
  }

  public triggerInteract(): void {
    this.onInteractCb?.();
  }

  public getForwardDirection(out = new THREE.Vector3()): THREE.Vector3 {
    out.set(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    return out.normalize();
  }

  public getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    const crouchOffset = this.sneaking ? -0.28 : 0;
    return out.set(this.position.x, this.position.y + PLAYER_EYE_HEIGHT + crouchOffset, this.position.z);
  }

  public isCriticalWindow(): boolean {
    return !this.grounded && !this.inWater && !this.flying && this.velocity.y < -0.5;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private handleWindowBlur = (): void => {
    this.keys.clear();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.uiBlocked) return;

    if (GAME_KEYS.has(e.code) && this.pointerLocked) {
      e.preventDefault();
    }

    if (e.code === 'Space' && !e.repeat && this.flightAllowed && !this.noClip) {
      const now = performance.now();
      if (now - this.lastSpaceDownMs < 300) {
        this.flying = !this.flying;
        this.velocity.y = 0;
        this.resetFallTracking();
        this.hooks.onFlightToggle?.(this.flying);
        this.lastSpaceDownMs = 0;
      } else {
        this.lastSpaceDownMs = now;
      }
    }

    this.keys.add(e.code);

    if (e.code === 'KeyV' && !e.repeat && !this.noClip) {
      this.toggleFirstPerson();
    } else if (e.code === 'KeyE' && !e.repeat && !this.noClip) {
      this.onInteractCb?.();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || this.uiBlocked) return;
    const sens = 0.0022;
    this.yaw -= e.movementX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.32, 1.18);
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.firstPerson || this.uiBlocked) return;
    this.cameraDist = THREE.MathUtils.clamp(this.cameraDist + e.deltaY * 0.004, 2.6, 10.5);
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.domElement;
    if (!this.pointerLocked) {
      this.keys.clear();
    }
    this.onPointerLockChangeCb?.(this.pointerLocked);
  };

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.splashCooldown = Math.max(0, this.splashCooldown - clampedDt);

    // Consume touch look deltas
    if (this.touchInput.lookDeltaX !== 0 || this.touchInput.lookDeltaY !== 0) {
      this.yaw -= this.touchInput.lookDeltaX * 0.0055;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - this.touchInput.lookDeltaY * 0.0055,
        -1.32,
        1.18,
      );
      this.touchInput.lookDeltaX = 0;
      this.touchInput.lookDeltaY = 0;
    }

    // Read movement intent
    let inputX = 0;
    let inputZ = 0;
    if (!this.uiBlocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
      inputX += this.touchInput.moveX;
      inputZ += this.touchInput.moveY;
    }

    const inputLen = Math.hypot(inputX, inputZ);
    if (inputLen > 1) {
      inputX /= inputLen;
      inputZ /= inputLen;
    }

    const sprintKey =
      !this.uiBlocked && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.sprint);
    const jumpPressed =
      !this.uiBlocked && (this.keys.has('Space') || this.touchInput.jumpQueued);
    this.touchInput.jumpQueued = false;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    // Spectator free-flight (no-clip)
    if (this.noClip) {
      this.flying = true;
      this.isSprinting = false;
      this.grounded = false;
      this.inWater = false;
      this.firstPerson = true;
      this.model.group.visible = false;

      const lookFwd = this.getForwardDirection(new THREE.Vector3());
      const flySpeed = 13.5;
      const vx = (lookFwd.x * inputZ + rightX * inputX) * flySpeed;
      const vz = (lookFwd.z * inputZ + rightZ * inputX) * flySpeed;
      let vy = lookFwd.y * inputZ * flySpeed;
      if (jumpPressed) vy += 9.5;
      if (sprintKey) vy -= 9.5;

      this.position.x += vx * clampedDt;
      this.position.z += vz * clampedDt;
      this.position.y = THREE.MathUtils.clamp(
        this.position.y + vy * clampedDt,
        2,
        CHUNK_HEIGHT + 24,
      );
      this.velocity.set(vx, vy, vz);
      this.fallPeakY = this.position.y;
      this.updateCamera(clampedDt);
      return;
    }

    const sprint = sprintKey && (this.flying || (this.canSprint && !this.sneaking));
    this.sneaking =
      !this.uiBlocked &&
      !this.flying &&
      (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyZ'));
    this.isSprinting = sprint && !this.flying && !this.sneaking && inputLen > 0.1;

    if (this.seated) {
      if (inputLen > 0.25 || jumpPressed) {
        this.standUp();
      } else {
        this.position.copy(this.seatPosition);
        this.model.group.position.copy(this.position);
        this.model.group.rotation.y = this.seatYaw;
        this.model.update(clampedDt, 'sit', 0, 0);
        this.updateCamera(clampedDt);
        return;
      }
    }

    // Freeze until every chunk overlapping the swept collision AABB (+ margin) is integrated.
    if (!this.chunks.isAreaLoaded(this.position.x, this.position.z, 1.0)) {
      this.velocity.set(0, 0, 0);
      this.updateCamera(clampedDt);
      return;
    }

    // Creative flight (collides with terrain so you don't clip underground)
    if (this.flying) {
      const wishX = fwdX * inputZ + rightX * inputX;
      const wishZ = fwdZ * inputZ + rightZ * inputX;
      const flySpeed = 11.0;
      const blend = 1 - Math.exp(-10.0 * clampedDt);
      this.velocity.x += (wishX * flySpeed - this.velocity.x) * blend;
      this.velocity.z += (wishZ * flySpeed - this.velocity.z) * blend;
      let targetVy = 0;
      if (jumpPressed) targetVy += 8.5;
      if (sprintKey) targetVy -= 8.5;
      this.velocity.y += (targetVy - this.velocity.y) * blend;

      const res = moveWithCollisions(
        this.chunks,
        this.position.x,
        this.position.y,
        this.position.z,
        this.velocity.x * clampedDt,
        this.velocity.y * clampedDt,
        this.velocity.z * clampedDt,
        false,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        'player',
      );
      this.position.set(res.x, res.y, res.z);
      this.grounded = res.grounded;
      this.inWater = false;
      this.fallPeakY = this.position.y;
      this.wasGrounded = true;

      if (res.grounded && sprintKey) {
        this.flying = false;
        this.velocity.y = 0;
        this.hooks.onFlightToggle?.(false);
      }

      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (horizSpeed > 0.3 && !this.firstPerson) {
        const targetYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
        let diff = targetYaw - this.characterYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.characterYaw += diff * Math.min(1, clampedDt * 12);
      } else if (this.firstPerson) {
        this.characterYaw = this.yaw;
      }

      this.model.group.position.copy(this.position);
      this.model.group.rotation.y = this.characterYaw;
      this.model.group.visible = !this.firstPerson;
      this.model.update(clampedDt, 'jump', Math.min(1, horizSpeed / 5.0));
      this.updateCamera(clampedDt);
      return;
    }

    // Water check
    this.inWater = isPlayerInWater(this.chunks, this.position.x, this.position.y, this.position.z);
    this.headUnderwater = isHeadInWater(this.chunks, this.position.x, this.position.y, this.position.z);
    if (this.inWater !== this.wasInWater) {
      this.wasInWater = this.inWater;
      this.hooks.onWaterSplash?.(this.position.x, this.position.y + 0.5, this.position.z, 1.0);
      this.splashCooldown = 0.4;
    }

    const wishX = fwdX * inputZ + rightX * inputX;
    const wishZ = fwdZ * inputZ + rightZ * inputX;

    const moveSpeed = this.inWater
      ? sprint ? 4.4 : 3.2
      : this.sneaking
        ? 2.2
        : this.blocking
          ? 2.4
          : sprint
            ? 8.2
            : 5.0;
    const accel = this.inWater ? 6.5 : this.grounded ? 16.0 : 5.5;

    const targetVx = wishX * moveSpeed;
    const targetVz = wishZ * moveSpeed;
    const blend = 1 - Math.exp(-accel * clampedDt);
    this.velocity.x += (targetVx - this.velocity.x) * blend;
    this.velocity.z += (targetVz - this.velocity.z) * blend;

    // Fixed gravity/jump constants: v0 = 7.4 u/s, g = 24 u/s² gives a frame-rate independent
    // closed-form jump apex of v0² / 2g ≈ 1.14 blocks (was v=8.4, g=24 → up to ~1.79).
    const JUMP_SPEED = 7.4;
    const GRAVITY = 24.0;
    let stepDy: number;

    if (this.inWater) {
      // Buoyancy + swim controls
      const waterDrag = Math.exp(-3.5 * clampedDt);
      this.velocity.y *= waterDrag;
      if (jumpPressed) {
        this.velocity.y += 14.5 * clampedDt;
      } else {
        this.velocity.y -= 5.2 * clampedDt;
      }
      this.velocity.y = THREE.MathUtils.clamp(this.velocity.y, -4.5, 4.2);
      stepDy = this.velocity.y * clampedDt;

      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (horizSpeed > 1.8 && this.splashCooldown <= 0) {
        this.hooks.onWaterSplash?.(this.position.x, this.position.y + 0.6, this.position.z, 0.45);
        this.splashCooldown = 0.55;
      }
    } else {
      // Jump & gravity (closed-form vertical integration so apex does not depend on dt).
      if (jumpPressed && this.grounded) {
        this.velocity.y = JUMP_SPEED;
        this.grounded = false;
      }
      stepDy = this.velocity.y * clampedDt - 0.5 * GRAVITY * clampedDt * clampedDt;
      this.velocity.y -= GRAVITY * clampedDt;
    }

    let stepDx = this.velocity.x * clampedDt;
    let stepDz = this.velocity.z * clampedDt;

    // Minecraft Sneak Edge-Guard: prevent walking off straight OR diagonal block edges while crouching!
    if (this.sneaking && this.grounded && !this.inWater) {
      if (stepDx !== 0) {
        const probeX = makePlayerBox(this.position.x + stepDx, this.position.y - 0.25, this.position.z, 0.22, 0.18);
        if (!overlapsAnySolid(this.chunks, probeX)) {
          stepDx = 0;
          this.velocity.x = 0;
        }
      }
      if (stepDz !== 0) {
        const probeZ = makePlayerBox(this.position.x, this.position.y - 0.25, this.position.z + stepDz, 0.22, 0.18);
        if (!overlapsAnySolid(this.chunks, probeZ)) {
          stepDz = 0;
          this.velocity.z = 0;
        }
      }
      if (stepDx !== 0 && stepDz !== 0) {
        const probeDiag = makePlayerBox(
          this.position.x + stepDx,
          this.position.y - 0.25,
          this.position.z + stepDz,
          0.22,
          0.18,
        );
        if (!overlapsAnySolid(this.chunks, probeDiag)) {
          stepDx = 0;
          stepDz = 0;
          this.velocity.x = 0;
          this.velocity.z = 0;
        }
      }
    }

    const res = moveWithCollisions(
      this.chunks,
      this.position.x,
      this.position.y,
      this.position.z,
      stepDx,
      stepDy,
      stepDz,
      this.grounded,
      PLAYER_RADIUS,
      PLAYER_HEIGHT,
      'player',
    );

    this.position.set(res.x, res.y, res.z);
    this.grounded = res.grounded;
    if (res.grounded && this.velocity.y < 0) this.velocity.y = 0;
    if (res.hitCeiling && this.velocity.y > 0) this.velocity.y = 0;

    // Track fall damage
    const supported = this.grounded || this.inWater;
    if (!supported) {
      if (this.wasGrounded) {
        this.fallPeakY = this.position.y;
      } else if (this.position.y > this.fallPeakY) {
        this.fallPeakY = this.position.y;
      }
    } else if (!this.wasGrounded) {
      const fallDist = this.fallPeakY - this.position.y;
      if (fallDist > 3.5) {
        this.hooks.onFallLand?.(fallDist, this.inWater);
      }
      this.fallPeakY = this.position.y;
    } else {
      this.fallPeakY = this.position.y;
    }
    this.wasGrounded = supported;

    // Facing direction for third-person model
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > 0.3 && !this.firstPerson) {
      const targetYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      let diff = targetYaw - this.characterYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.characterYaw += diff * Math.min(1, clampedDt * 12);
    } else if (this.firstPerson) {
      this.characterYaw = this.yaw;
    }

    // Character pose & footsteps
    let pose: CharacterPose = 'idle';
    if (this.inWater) {
      pose = 'swim';
    } else if (!this.grounded && Math.abs(this.velocity.y) > 0.6) {
      pose = 'jump';
    } else if (horizSpeed > 0.35) {
      pose = sprint ? 'sprint' : 'walk';
    }

    if ((this.grounded || this.inWater) && horizSpeed > 0.6) {
      this.footstepAccum += horizSpeed * clampedDt;
      const stride = sprint ? 2.45 : 2.1;
      if (this.footstepAccum >= stride) {
        this.footstepAccum = 0;
        const surf = this.inWater
          ? 'water'
          : this.chunks.getSurfaceTypeAt(this.position.x, this.position.y, this.position.z);
        this.hooks.onFootstep?.(surf);
      }
    } else {
      this.footstepAccum = 0.8;
    }

    this.model.group.position.copy(this.position);
    this.model.group.rotation.y = this.characterYaw;
    this.model.group.visible = !this.firstPerson;
    this.model.update(clampedDt, pose, Math.min(1, horizSpeed / 5.0));

    this.updateCamera(clampedDt);
  }

  private updateCamera(dt: number): void {
    const eye = {
      x: this.position.x,
      y: this.position.y + (this.seated ? 1.18 : PLAYER_EYE_HEIGHT + (this.sneaking ? -0.28 : 0)),
      z: this.position.z,
    };

    if (this.firstPerson) {
      this.camera.position.set(eye.x, eye.y, eye.z);
      const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(euler);
      return;
    }

    // Orbit camera behind player
    const camDirX = Math.sin(this.yaw) * Math.cos(this.pitch);
    const camDirY = -Math.sin(this.pitch);
    const camDirZ = Math.cos(this.yaw) * Math.cos(this.pitch);

    const hitDist = raycastCameraDistance(
      this.chunks,
      eye,
      { x: camDirX, y: camDirY, z: camDirZ },
      this.cameraDist,
    );

    const lerpRate = hitDist < this.smoothCamDist ? 18 : 8;
    this.smoothCamDist += (hitDist - this.smoothCamDist) * Math.min(1, dt * lerpRate);

    this.camera.position.set(
      eye.x + camDirX * this.smoothCamDist,
      eye.y + camDirY * this.smoothCamDist + 0.15,
      eye.z + camDirZ * this.smoothCamDist,
    );
    this.camera.lookAt(eye.x, eye.y - 0.1, eye.z);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
  }
}
