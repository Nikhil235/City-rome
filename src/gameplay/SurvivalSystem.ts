import type { Difficulty, GameMode } from '../types';

export interface DamageOptions {
  armorPoints?: number;
  blocking?: boolean;
  ignoreArmor?: boolean;
}

export interface SurvivalSerialized {
  gameMode: GameMode;
  difficulty: Difficulty;
  hardcoreDead: boolean;
  health: number;
  hunger: number;
  air: number;
  xpLevel: number;
  xpProgress: number;
  xpTotal: number;
  spawnPoint: { x: number; y: number; z: number } | null;
}

export interface SurvivalCallbacks {
  onHurt?: (amount: number, cause: string, health: number) => void;
  onDeath?: (cause: string, isHardcore: boolean) => void;
  onEat?: (restored: number, hunger: number) => void;
  onShieldBlock?: () => void;
  onArmorAbsorb?: () => void;
  onLevelUp?: (level: number) => void;
  onStateChange?: () => void;
  onToast?: (message: string, durationMs?: number) => void;
}

export class SurvivalSystem {
  public gameMode: GameMode = 'survival';
  public difficulty: Difficulty = 'normal';
  public hardcoreDead = false;

  public health = 20;
  public readonly maxHealth = 20;
  public hunger = 20;
  public readonly maxHunger = 20;
  public air = 10;
  public readonly maxAir = 10;

  public xpLevel = 0;
  public xpProgress = 0; // 0..1
  public xpTotal = 0;
  public spawnPoint: { x: number; y: number; z: number } | null = null;

  public dead = false;
  public deathCause = '';

  private exhaustion = 0;
  private regenTimer = 0;
  private starveTimer = 0;
  private drownTimer = 0;
  private hurtCooldown = 0;
  private lowHungerWarned = false;
  private readonly callbacks: SurvivalCallbacks;

  constructor(
    initialMode: GameMode = 'survival',
    initialDifficulty: Difficulty = 'normal',
    callbacks: SurvivalCallbacks = {},
  ) {
    this.gameMode = initialMode;
    this.difficulty = initialMode === 'hardcore' ? 'hard' : initialDifficulty;
    this.callbacks = callbacks;
  }

  public hasVitals(): boolean {
    return (
      this.gameMode === 'survival' ||
      this.gameMode === 'hardcore' ||
      this.gameMode === 'adventure'
    );
  }

  public canFly(): boolean {
    return this.gameMode === 'creative' || this.gameMode === 'spectator';
  }

  public isNoClip(): boolean {
    return this.gameMode === 'spectator';
  }

  public isInstantBreak(): boolean {
    return this.gameMode === 'creative';
  }

  public hasUnlimitedResources(): boolean {
    return this.gameMode === 'creative';
  }

  public canSprint(): boolean {
    return !this.hasVitals() || this.hunger > 6;
  }

  public hostileMobsAllowed(): boolean {
    return this.difficulty !== 'peaceful';
  }

  public isPlayerTargetable(): boolean {
    return !this.dead && this.hasVitals() && this.difficulty !== 'peaceful';
  }

  public getMobDamageMultiplier(): number {
    switch (this.difficulty) {
      case 'peaceful': return 0;
      case 'easy': return 0.6;
      case 'normal': return 1.0;
      case 'hard': return 1.5;
    }
  }

  public setSpawnPoint(x: number, y: number, z: number): void {
    this.spawnPoint = { x, y, z };
    this.callbacks.onToast?.('Respawn point set!', 2200);
  }

  public addXp(amount: number): void {
    if (amount <= 0) return;
    this.xpTotal += amount;
    let pts = amount;
    while (pts > 0) {
      const needed = 10 + this.xpLevel * 6;
      const cur = this.xpProgress * needed;
      const next = cur + pts;
      if (next >= needed) {
        pts = next - needed;
        this.xpLevel += 1;
        this.xpProgress = 0;
        this.callbacks.onLevelUp?.(this.xpLevel);
      } else {
        this.xpProgress = next / needed;
        pts = 0;
      }
    }
    this.callbacks.onStateChange?.();
  }

  public spendLevels(levels: number): boolean {
    if (this.gameMode === 'creative') return true;
    if (this.xpLevel < levels) return false;
    this.xpLevel -= levels;
    this.callbacks.onStateChange?.();
    return true;
  }

  public setGameMode(mode: GameMode): boolean {
    if (this.hardcoreDead && mode !== 'spectator') {
      this.callbacks.onToast?.('Hardcore death is permanent — start a new run to leave Spectator.');
      return false;
    }

    this.gameMode = mode;
    this.dead = false;
    this.deathCause = '';
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.air = this.maxAir;
    this.exhaustion = 0;
    this.lowHungerWarned = false;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.drownTimer = 0;

    if (mode === 'hardcore') {
      this.difficulty = 'hard';
    }
    this.callbacks.onStateChange?.();
    return true;
  }

  public setDifficulty(diff: Difficulty): boolean {
    if (this.gameMode === 'hardcore') {
      this.callbacks.onToast?.('Difficulty is permanently locked to Hard in Hardcore mode.');
      return false;
    }
    this.difficulty = diff;
    if (diff === 'peaceful') {
      this.hunger = this.maxHunger;
      this.exhaustion = 0;
      this.starveTimer = 0;
      this.lowHungerWarned = false;
    }
    this.callbacks.onStateChange?.();
    return true;
  }

  public setHunger(value: number): void {
    const clamped = Math.max(0, Math.min(this.maxHunger, Math.round(value)));
    this.hunger = clamped;
    this.exhaustion = 0;
    this.starveTimer = 0;
    if (clamped > 6) this.lowHungerWarned = false;
    this.callbacks.onStateChange?.();
  }

  public setAir(value: number): void {
    this.air = Math.max(0, Math.min(this.maxAir, value));
    this.callbacks.onStateChange?.();
  }

  public addExhaustion(amount: number): void {
    if (!this.hasVitals() || this.dead || this.difficulty === 'peaceful') return;
    this.exhaustion += amount;
    let changed = false;
    while (this.exhaustion >= 4.0) {
      this.exhaustion -= 4.0;
      if (this.hunger > 0) {
        this.hunger = Math.max(0, this.hunger - 1);
        changed = true;
        if (this.hunger <= 6 && !this.lowHungerWarned) {
          this.lowHungerWarned = true;
          this.callbacks.onToast?.('Hungry! Eat food (F or RMB) to sprint again.');
        }
      }
    }
    if (changed) this.callbacks.onStateChange?.();
  }

  public update(
    dt: number,
    activity: { horizSpeed: number; sprinting: boolean; swimming: boolean; headUnderwater?: boolean },
  ): void {
    if (this.hurtCooldown > 0) {
      this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    }
    if (!this.hasVitals() || this.dead) return;

    // Underwater oxygen bubbles (only notify UI when integer bubble count changes!)
    if (activity.headUnderwater) {
      const prevBubbles = Math.ceil(this.air);
      this.air = Math.max(0, this.air - dt * 1.0);
      if (this.air <= 0) {
        this.drownTimer += dt;
        if (this.drownTimer >= 1.2) {
          this.drownTimer = 0;
          this.applyDamage(2, 'Drowned', true, { ignoreArmor: true });
        }
      }
      if (Math.ceil(this.air) !== prevBubbles) {
        this.callbacks.onStateChange?.();
      }
    } else if (this.air < this.maxAir) {
      const prevBubbles = Math.ceil(this.air);
      this.air = Math.min(this.maxAir, this.air + dt * 3.0);
      this.drownTimer = 0;
      if (Math.ceil(this.air) !== prevBubbles) {
        this.callbacks.onStateChange?.();
      }
    }

    if (this.difficulty === 'peaceful') {
      if (this.hunger < this.maxHunger) {
        this.hunger = this.maxHunger;
        this.callbacks.onStateChange?.();
      }
      if (this.health < this.maxHealth) {
        this.regenTimer += dt;
        if (this.regenTimer >= 1.2) {
          this.regenTimer = 0;
          this.health = Math.min(this.maxHealth, this.health + 1);
          this.callbacks.onStateChange?.();
        }
      } else {
        this.regenTimer = 0;
      }
      return;
    }

    if (activity.sprinting && activity.horizSpeed > 0.5) {
      this.addExhaustion(0.22 * dt);
    } else if (activity.swimming && activity.horizSpeed > 0.4) {
      this.addExhaustion(0.16 * dt);
    } else if (activity.horizSpeed > 0.5) {
      this.addExhaustion(0.05 * dt);
    }

    if (this.hunger >= 18 && this.health < this.maxHealth) {
      this.regenTimer += dt;
      if (this.regenTimer >= 2.5) {
        this.regenTimer = 0;
        this.health = Math.min(this.maxHealth, this.health + 1);
        this.addExhaustion(1.2);
        this.callbacks.onStateChange?.();
      }
    } else {
      this.regenTimer = 0;
    }

    if (this.hunger <= 0) {
      this.starveTimer += dt;
      if (this.starveTimer >= 3.5) {
        this.starveTimer = 0;
        if (this.difficulty === 'easy') {
          if (this.health > 10) {
            this.applyDamage(1, 'Starved', true, { ignoreArmor: true });
          }
        } else {
          this.applyDamage(1, 'Starved to death', true, { ignoreArmor: true });
        }
      }
    } else {
      this.starveTimer = 0;
    }
  }

  public applyDamage(
    rawAmount: number,
    cause = 'Took damage',
    bypassCooldown = false,
    options: DamageOptions = {},
  ): boolean {
    if (!this.hasVitals() || this.dead || rawAmount <= 0) return false;
    if (!bypassCooldown && this.hurtCooldown > 0) return false;

    let amount = rawAmount;
    if (options.blocking) {
      amount = Math.floor(amount * 0.15);
      this.callbacks.onShieldBlock?.();
      if (amount <= 0) {
        this.hurtCooldown = 0.35;
        this.callbacks.onStateChange?.();
        return true;
      }
    } else if (!options.ignoreArmor && options.armorPoints && options.armorPoints > 0) {
      const reduction = Math.min(0.8, options.armorPoints * 0.04);
      amount = Math.max(1, Math.round(amount * (1 - reduction)));
      this.callbacks.onArmorAbsorb?.();
    }

    const dmg = Math.max(1, Math.round(amount));
    this.hurtCooldown = 0.55;
    this.health = Math.max(0, this.health - dmg);
    this.callbacks.onHurt?.(dmg, cause, this.health);
    this.callbacks.onStateChange?.();

    if (this.health <= 0) {
      this.dead = true;
      this.deathCause = cause;
      const isHardcore = this.gameMode === 'hardcore';
      if (isHardcore) {
        this.hardcoreDead = true;
      }
      this.callbacks.onDeath?.(cause, isHardcore);
      this.callbacks.onStateChange?.();
    }
    return true;
  }

  public applyFallDamage(fallDist: number, inWater: boolean, armorPoints = 0): void {
    if (!this.hasVitals() || this.dead || inWater || fallDist <= 3.5) return;
    const dmg = Math.max(1, Math.floor(fallDist - 3));
    this.applyDamage(dmg, 'Fell from a high place', true, { armorPoints });
  }

  public eat(foodRestore: number): boolean {
    if (!this.hasVitals() || this.dead || this.difficulty === 'peaceful') return false;
    if (this.hunger >= this.maxHunger) return false;
    const before = this.hunger;
    this.hunger = Math.min(this.maxHunger, this.hunger + foodRestore);
    if (this.hunger > 6) this.lowHungerWarned = false;
    this.callbacks.onEat?.(this.hunger - before, this.hunger);
    this.callbacks.onStateChange?.();
    return true;
  }

  public respawn(): boolean {
    if (this.gameMode === 'hardcore' || this.hardcoreDead) return false;
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.air = this.maxAir;
    this.exhaustion = 0;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.drownTimer = 0;
    this.hurtCooldown = 1.0;
    this.dead = false;
    this.deathCause = '';
    this.lowHungerWarned = false;
    this.callbacks.onStateChange?.();
    return true;
  }

  public enterHardcoreSpectator(): void {
    this.dead = false;
    this.gameMode = 'spectator';
    this.hardcoreDead = true;
    this.callbacks.onStateChange?.();
  }

  public resetHardcoreWorld(): void {
    this.hardcoreDead = false;
    this.dead = false;
    this.deathCause = '';
    this.gameMode = 'hardcore';
    this.difficulty = 'hard';
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.air = this.maxAir;
    this.xpLevel = 0;
    this.xpProgress = 0;
    this.xpTotal = 0;
    this.exhaustion = 0;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.drownTimer = 0;
    this.lowHungerWarned = false;
    this.callbacks.onStateChange?.();
  }

  public getState() {
    return {
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      health: this.health,
      hunger: this.hunger,
      air: Math.round(this.air),
      xpLevel: this.xpLevel,
      xpProgress: this.xpProgress,
      dead: this.dead,
      hardcoreDead: this.hardcoreDead,
      canSprint: this.canSprint(),
      flying: this.canFly(),
    };
  }

  public serialize(): SurvivalSerialized {
    return {
      gameMode: this.gameMode,
      difficulty: this.difficulty,
      hardcoreDead: this.hardcoreDead,
      health: this.health,
      hunger: this.hunger,
      air: this.air,
      xpLevel: this.xpLevel,
      xpProgress: this.xpProgress,
      xpTotal: this.xpTotal,
      spawnPoint: this.spawnPoint ? { ...this.spawnPoint } : null,
    };
  }

  public deserialize(data?: SurvivalSerialized): void {
    if (!data) return;
    this.gameMode = data.gameMode ?? 'survival';
    this.difficulty = this.gameMode === 'hardcore' ? 'hard' : (data.difficulty ?? 'normal');
    this.hardcoreDead = Boolean(data.hardcoreDead);
    this.health = Math.max(0, Math.min(this.maxHealth, data.health ?? 20));
    this.hunger = Math.max(0, Math.min(this.maxHunger, data.hunger ?? 20));
    this.air = Math.max(0, Math.min(this.maxAir, data.air ?? 10));
    this.xpLevel = Math.max(0, data.xpLevel ?? 0);
    this.xpProgress = Math.max(0, Math.min(1, data.xpProgress ?? 0));
    this.xpTotal = Math.max(0, data.xpTotal ?? 0);
    this.spawnPoint = data.spawnPoint ? { ...data.spawnPoint } : null;
    this.dead = this.health <= 0 && !this.hardcoreDead;
    this.callbacks.onStateChange?.();
  }
}
