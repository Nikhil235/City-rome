import type { ActivePrompt } from '../entities/Interactables';
import type { Difficulty, GameMode } from '../types';

const HINT_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'WASD', label: 'Move' },
  { key: 'Shift', label: 'Sprint' },
  { key: 'Ctrl', label: 'Sneak' },
  { key: 'I', label: 'Inv' },
  { key: 'C', label: 'Craft' },
  { key: 'Q', label: 'Drop' },
  { key: 'F', label: 'Eat' },
  { key: 'E', label: 'Use' },
  { key: 'M', label: 'Map' },
  { key: 'Tab', label: 'Menu' },
];

const MODE_LABELS: Record<GameMode, string> = {
  survival: 'Survival',
  hardcore: 'Hardcore',
  creative: 'Creative',
  adventure: 'Adventure',
  spectator: 'Spectator',
};

const DIFF_LABELS: Record<Difficulty, string> = {
  peaceful: 'Peaceful',
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

export class Hud {
  private readonly root = document.createElement('div');
  private readonly promptEl = document.createElement('div');
  private readonly crosshairEl = document.createElement('div');
  private readonly miningRingEl = document.createElement('div');
  private readonly hintEl = document.createElement('div');
  private readonly toastEl = document.createElement('div');
  private readonly gearBtn = document.createElement('button');
  private readonly modeBadgeBtn = document.createElement('button');
  private readonly districtEl = document.createElement('div');
  private readonly speedoEl = document.createElement('div');
  private readonly vitalsEl = document.createElement('div');
  private readonly vitalsTopEl = document.createElement('div');
  private readonly armorEl = document.createElement('div');
  private readonly airEl = document.createElement('div');
  private readonly heartsEl = document.createElement('div');
  private readonly hungerEl = document.createElement('div');
  private readonly xpWrapEl = document.createElement('div');
  private readonly xpFillEl = document.createElement('div');
  private readonly xpLvlEl = document.createElement('span');
  private readonly armorSlots: HTMLSpanElement[] = [];
  private readonly airSlots: HTMLSpanElement[] = [];
  private readonly heartSlots: HTMLSpanElement[] = [];
  private readonly hungerSlots: HTMLSpanElement[] = [];
  private readonly damageFlashEl = document.createElement('div');
  private readonly debugEl: HTMLDivElement | null = null;

  private hintTimerId: number | null = null;
  private toastTimerId: number | null = null;
  private fpsAccum = 0;
  private fpsFrames = 0;

  constructor(container: HTMLElement, onOpenSettings: () => void) {
    this.root.className = 'hud-root';

    this.crosshairEl.className = 'hud-crosshair';
    this.crosshairEl.style.display = 'none';

    this.miningRingEl.className = 'hud-mining-ring';
    this.miningRingEl.style.display = 'none';

    this.promptEl.className = 'hud-prompt';
    this.promptEl.style.display = 'none';

    this.toastEl.className = 'hud-toast';
    this.toastEl.style.display = 'none';

    this.hintEl.className = 'hud-hint';
    for (const item of HINT_ITEMS) {
      const span = document.createElement('span');
      span.className = 'hint-item';
      const kbd = document.createElement('kbd');
      kbd.textContent = item.key;
      const text = document.createTextNode(item.label);
      span.append(kbd, text);
      this.hintEl.appendChild(span);
    }

    this.modeBadgeBtn.type = 'button';
    this.modeBadgeBtn.className = 'hud-mode-badge';
    this.modeBadgeBtn.title = 'Click or press Tab to change Mode & Difficulty';
    this.modeBadgeBtn.textContent = 'Survival • Normal';
    this.modeBadgeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onOpenSettings();
    });

    this.gearBtn.type = 'button';
    this.gearBtn.className = 'hud-gear-btn';
    this.gearBtn.title = 'Settings (Tab)';
    this.gearBtn.setAttribute('aria-label', 'Settings');
    this.gearBtn.textContent = '⚙';
    this.gearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onOpenSettings();
    });

    // Survival Vitals Stack: Armor/Air row, Hearts/Hunger row, and XP bar
    this.vitalsEl.className = 'hud-vitals-stack';
    this.vitalsTopEl.className = 'hud-vitals-sub';
    this.armorEl.className = 'hud-armor';
    this.airEl.className = 'hud-air';
    const mainRow = document.createElement('div');
    mainRow.className = 'hud-vitals';
    this.heartsEl.className = 'hud-hearts';
    this.hungerEl.className = 'hud-hunger';
    for (let i = 0; i < 10; i++) {
      const a = document.createElement('span');
      a.className = 'vital-armor empty';
      a.textContent = '🛡';
      this.armorEl.appendChild(a);
      this.armorSlots.push(a);

      const o = document.createElement('span');
      o.className = 'vital-air full';
      o.textContent = '●';
      this.airEl.appendChild(o);
      this.airSlots.push(o);

      const h = document.createElement('span');
      h.className = 'vital-heart full';
      h.textContent = '♥';
      this.heartsEl.appendChild(h);
      this.heartSlots.push(h);

      const f = document.createElement('span');
      f.className = 'vital-food full';
      f.textContent = '●';
      this.hungerEl.appendChild(f);
      this.hungerSlots.push(f);
    }
    this.vitalsTopEl.append(this.armorEl, this.airEl);
    mainRow.append(this.heartsEl, this.hungerEl);

    this.xpWrapEl.className = 'hud-xp-bar';
    this.xpFillEl.className = 'hud-xp-fill';
    this.xpLvlEl.className = 'hud-xp-lvl';
    this.xpLvlEl.textContent = '0';
    this.xpWrapEl.append(this.xpFillEl, this.xpLvlEl);

    this.vitalsEl.append(this.vitalsTopEl, mainRow, this.xpWrapEl);

    this.damageFlashEl.className = 'hud-damage-flash';

    this.districtEl.className = 'hud-district';
    this.districtEl.textContent = 'Historic Old Town';
    this.speedoEl.className = 'hud-speedo';
    this.speedoEl.style.display = 'none';

    this.root.append(
      this.damageFlashEl,
      this.crosshairEl,
      this.miningRingEl,
      this.toastEl,
      this.promptEl,
      this.hintEl,
      this.vitalsEl,
      this.districtEl,
      this.speedoEl,
      this.modeBadgeBtn,
      this.gearBtn,
    );

    if (import.meta.env.DEV) {
      this.debugEl = document.createElement('div');
      this.debugEl.className = 'hud-debug';
      this.debugEl.textContent = 'FPS: -- | Chunks: 0';
      this.root.appendChild(this.debugEl);
    }

    container.appendChild(this.root);
  }

  public startHintTimer(): void {
    if (this.hintTimerId !== null) return;
    this.hintTimerId = window.setTimeout(() => {
      this.hintEl.classList.add('hud-hint-faded');
    }, 8000);
  }

  public showToast(message: string, durationMs = 2800): void {
    this.toastEl.textContent = message;
    this.toastEl.style.display = 'block';
    if (this.toastTimerId !== null) window.clearTimeout(this.toastTimerId);
    this.toastTimerId = window.setTimeout(() => {
      this.toastEl.style.display = 'none';
    }, durationMs);
  }

  public setMiningProgress(progress: number): void {
    if (progress <= 0.01) {
      this.miningRingEl.style.display = 'none';
      return;
    }
    this.miningRingEl.style.display = 'block';
    const pct = Math.min(100, Math.round(progress * 100));
    this.miningRingEl.style.background = `conic-gradient(#f4c95d ${pct}%, rgba(255,255,255,0.16) ${pct}% 100%)`;
  }

  public updateSurvival(
    mode: GameMode,
    difficulty: Difficulty,
    health: number,
    hunger: number,
    hasVitals: boolean,
    hardcoreDead: boolean,
    armorPoints = 0,
    air = 10,
    xpLevel = 0,
    xpProgress = 0,
  ): void {
    const modeLabel = MODE_LABELS[mode];
    const diffLabel = DIFF_LABELS[difficulty];
    if (mode === 'creative' || mode === 'spectator') {
      this.modeBadgeBtn.textContent = hardcoreDead
        ? `${modeLabel} • Hardcore Fallen`
        : `${modeLabel}`;
    } else if (mode === 'hardcore') {
      this.modeBadgeBtn.textContent = `${modeLabel} • ${diffLabel} 🔒`;
    } else {
      this.modeBadgeBtn.textContent = `${modeLabel} • ${diffLabel}`;
    }
    this.modeBadgeBtn.className = `hud-mode-badge mode-${mode}`;

    this.vitalsEl.style.display = hasVitals ? 'flex' : 'none';
    if (!hasVitals) return;

    this.armorEl.style.visibility = armorPoints > 0 ? 'visible' : 'hidden';
    this.airEl.style.visibility = air < 10 ? 'visible' : 'hidden';
    this.xpFillEl.style.width = `${Math.max(0, Math.min(100, Math.round(xpProgress * 100)))}%`;
    this.xpLvlEl.textContent = xpLevel > 0 ? String(xpLevel) : '';

    this.heartsEl.classList.toggle('hardcore', mode === 'hardcore');
    this.hungerEl.classList.toggle('low', hunger <= 6);
    this.hungerEl.classList.toggle('starving', hunger === 0);

    for (let i = 0; i < 10; i++) {
      const aVal = armorPoints - i * 2;
      this.armorSlots[i].className = aVal >= 2 ? 'vital-armor full' : aVal === 1 ? 'vital-armor half' : 'vital-armor empty';

      this.airSlots[i].className = i < Math.ceil(air) ? 'vital-air full' : 'vital-air empty';

      const hpVal = health - i * 2;
      const hEl = this.heartSlots[i];
      hEl.className =
        hpVal >= 2 ? 'vital-heart full' : hpVal === 1 ? 'vital-heart half' : 'vital-heart empty';

      const foodVal = hunger - i * 2;
      const fEl = this.hungerSlots[i];
      fEl.className =
        foodVal >= 2 ? 'vital-food full' : foodVal === 1 ? 'vital-food half' : 'vital-food empty';
    }
  }

  public updateDistrict(label: string, driving: { name: string; speedKmh: number } | null): void {
    if (this.districtEl.textContent !== label) {
      this.districtEl.textContent = label;
    }
    if (driving) {
      this.speedoEl.style.display = 'block';
      this.speedoEl.textContent = `${driving.name}  •  ${driving.speedKmh} km/h  •  E: Exit`;
    } else {
      this.speedoEl.style.display = 'none';
    }
  }

  public flashDamage(): void {
    this.damageFlashEl.classList.add('active');
    window.setTimeout(() => {
      this.damageFlashEl.classList.remove('active');
    }, 260);
  }

  public update(prompt: ActivePrompt | null, firstPerson: boolean, pointerLocked = false): void {
    this.crosshairEl.style.display = firstPerson || pointerLocked ? 'block' : 'none';

    if (prompt) {
      this.promptEl.style.display = 'flex';
      this.promptEl.innerHTML = `<span class="hud-key">${prompt.key}</span><span>${prompt.label}</span>`;
    } else {
      this.promptEl.style.display = 'none';
    }
  }

  public updateDebug(
    dt: number,
    chunksLoaded: number,
    x: number,
    y: number,
    z: number,
  ): void {
    if (!import.meta.env.DEV || !this.debugEl) return;
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.25) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.debugEl.textContent = `FPS: ${fps} | Chunks: ${chunksLoaded} | ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  }
}
