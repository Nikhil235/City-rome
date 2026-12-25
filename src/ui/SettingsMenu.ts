import type { Difficulty, GameMode, GameSettings, QualityPreset } from '../types';

export type SettingsCloseReason = 'resume' | 'close';

export class SettingsMenu {
  private readonly overlay = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly rangeInput: HTMLInputElement;
  private readonly rangeLabel: HTMLSpanElement;
  private readonly shadowsToggle: HTMLInputElement;
  private readonly qualityBtns: Record<QualityPreset, HTMLButtonElement>;
  private readonly modeBtns: Record<GameMode, HTMLButtonElement>;
  private readonly diffBtns: Record<Difficulty, HTMLButtonElement>;
  private readonly modeNoteEl = document.createElement('div');
  private readonly resetHardcoreBtn = document.createElement('button');
  private open = false;
  private hardcoreDead = false;
  private previouslyFocused: HTMLElement | null = null;
  private readonly settings: GameSettings;
  private readonly onChange: (settings: GameSettings) => void;
  private readonly onToggleOpen: (open: boolean, reason: SettingsCloseReason) => void;
  private readonly onResetHardcore?: () => void;
  private readonly onSaveWorld?: () => void;
  private readonly onResetWorld?: () => void;

  constructor(
    container: HTMLElement,
    initial: GameSettings,
    onChange: (settings: GameSettings) => void,
    onToggleOpen: (open: boolean, reason: SettingsCloseReason) => void,
    onResetHardcore?: () => void,
    onSaveWorld?: () => void,
    onResetWorld?: () => void,
  ) {
    this.settings = { ...initial };
    this.onChange = onChange;
    this.onToggleOpen = onToggleOpen;
    this.onResetHardcore = onResetHardcore;
    this.onSaveWorld = onSaveWorld;
    this.onResetWorld = onResetWorld;

    this.overlay.className = 'settings-overlay';
    this.overlay.style.display = 'none';

    this.panel.className = 'settings-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', 'settings-modal-title');
    this.panel.tabIndex = -1;

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.id = 'settings-modal-title';
    title.textContent = 'Settings';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close settings');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setOpen(false, 'close'));
    header.append(title, closeBtn);

    // Game Mode row
    const gmRow = document.createElement('div');
    gmRow.className = 'settings-row';
    const gmTitle = document.createElement('span');
    gmTitle.textContent = 'Game Mode';
    const gmGroup = document.createElement('div');
    gmGroup.className = 'settings-presets settings-presets-5';
    const makeModeBtn = (mode: GameMode, label: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.className = 'preset-btn preset-btn-sm';
      btn.addEventListener('click', () => {
        if (this.hardcoreDead && mode !== 'spectator') return;
        this.settings.gameMode = mode;
        if (mode === 'hardcore') this.settings.difficulty = 'hard';
        this.refreshAll();
        this.emit();
      });
      gmGroup.appendChild(btn);
      return btn;
    };
    this.modeBtns = {
      survival: makeModeBtn('survival', 'Survival'),
      hardcore: makeModeBtn('hardcore', 'Hardcore'),
      creative: makeModeBtn('creative', 'Creative'),
      adventure: makeModeBtn('adventure', 'Adventure'),
      spectator: makeModeBtn('spectator', 'Spectator'),
    };
    this.modeNoteEl.className = 'settings-note';
    gmRow.append(gmTitle, gmGroup, this.modeNoteEl);

    // Difficulty row
    const dfRow = document.createElement('div');
    dfRow.className = 'settings-row';
    const dfTitle = document.createElement('span');
    dfTitle.textContent = 'Difficulty';
    const dfGroup = document.createElement('div');
    dfGroup.className = 'settings-presets settings-presets-4';
    const makeDiffBtn = (diff: Difficulty, label: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.className = 'preset-btn preset-btn-sm';
      btn.addEventListener('click', () => {
        if (this.settings.gameMode === 'hardcore') return;
        this.settings.difficulty = diff;
        this.refreshAll();
        this.emit();
      });
      dfGroup.appendChild(btn);
      return btn;
    };
    this.diffBtns = {
      peaceful: makeDiffBtn('peaceful', 'Peaceful'),
      easy: makeDiffBtn('easy', 'Easy'),
      normal: makeDiffBtn('normal', 'Normal'),
      hard: makeDiffBtn('hard', 'Hard'),
    };
    dfRow.append(dfTitle, dfGroup);

    // Reset button (only visible after dying in Hardcore)
    this.resetHardcoreBtn.type = 'button';
    this.resetHardcoreBtn.className = 'settings-reset-hardcore';
    this.resetHardcoreBtn.textContent = 'Reset World (Leave Hardcore Spectator)';
    this.resetHardcoreBtn.style.display = 'none';
    this.resetHardcoreBtn.addEventListener('click', () => {
      this.onResetHardcore?.();
      this.setOpen(false, 'resume');
    });

    // Render distance row
    const rdRow = document.createElement('div');
    rdRow.className = 'settings-row';
    const rdLabelWrap = document.createElement('div');
    rdLabelWrap.className = 'settings-label-wrap';
    const rdTitle = document.createElement('label');
    rdTitle.htmlFor = 'settings-render-distance';
    rdTitle.textContent = 'Render Distance';
    this.rangeLabel = document.createElement('span');
    this.rangeLabel.className = 'settings-value';
    this.rangeLabel.textContent = `${this.settings.renderDistance} chunks`;
    rdLabelWrap.append(rdTitle, this.rangeLabel);

    this.rangeInput = document.createElement('input');
    this.rangeInput.id = 'settings-render-distance';
    this.rangeInput.type = 'range';
    this.rangeInput.min = '3';
    this.rangeInput.max = '8';
    this.rangeInput.step = '1';
    this.rangeInput.value = String(this.settings.renderDistance);
    this.rangeInput.addEventListener('input', () => {
      this.settings.renderDistance = Number(this.rangeInput.value);
      this.rangeLabel.textContent = `${this.settings.renderDistance} chunks`;
      this.emit();
    });
    rdRow.append(rdLabelWrap, this.rangeInput);

    // Shadows row
    const shRow = document.createElement('div');
    shRow.className = 'settings-row settings-row-inline';
    const shLabel = document.createElement('label');
    shLabel.htmlFor = 'settings-shadows';
    shLabel.textContent = 'Shadows';
    this.shadowsToggle = document.createElement('input');
    this.shadowsToggle.id = 'settings-shadows';
    this.shadowsToggle.type = 'checkbox';
    this.shadowsToggle.className = 'settings-toggle';
    this.shadowsToggle.checked = this.settings.shadows;
    this.shadowsToggle.addEventListener('change', () => {
      this.settings.shadows = this.shadowsToggle.checked;
      this.emit();
    });
    shRow.append(shLabel, this.shadowsToggle);

    // Quality preset row
    const qRow = document.createElement('div');
    qRow.className = 'settings-row';
    const qTitle = document.createElement('span');
    qTitle.textContent = 'Quality Preset';
    const qGroup = document.createElement('div');
    qGroup.className = 'settings-presets';

    const makeBtn = (preset: QualityPreset, label: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.className = 'preset-btn';
      btn.addEventListener('click', () => {
        this.settings.quality = preset;
        this.refreshAll();
        this.emit();
      });
      qGroup.appendChild(btn);
      return btn;
    };

    this.qualityBtns = {
      low: makeBtn('low', 'Low'),
      medium: makeBtn('medium', 'Medium'),
      high: makeBtn('high', 'High'),
    };
    qRow.append(qTitle, qGroup);

    const saveRow = document.createElement('div');
    saveRow.className = 'settings-presets';
    saveRow.style.gridTemplateColumns = '1fr 1fr';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'preset-btn preset-btn-sm';
    saveBtn.textContent = 'Save World';
    saveBtn.addEventListener('click', () => this.onSaveWorld?.());
    const resetWBtn = document.createElement('button');
    resetWBtn.type = 'button';
    resetWBtn.className = 'preset-btn preset-btn-sm';
    resetWBtn.textContent = 'Reset Save';
    resetWBtn.addEventListener('click', () => {
      this.onResetWorld?.();
      this.setOpen(false, 'resume');
    });
    saveRow.append(saveBtn, resetWBtn);

    const footer = document.createElement('button');
    footer.type = 'button';
    footer.className = 'settings-resume';
    footer.textContent = 'Resume Exploring';
    footer.addEventListener('click', () => this.setOpen(false, 'resume'));

    this.panel.append(header, gmRow, dfRow, this.resetHardcoreBtn, rdRow, shRow, qRow, saveRow, footer);
    this.overlay.appendChild(this.panel);
    container.appendChild(this.overlay);

    this.refreshAll();

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.setOpen(false, 'close');
    });
  }

  public syncState(settings: GameSettings, hardcoreDead: boolean): void {
    this.settings.renderDistance = settings.renderDistance;
    this.settings.shadows = settings.shadows;
    this.settings.quality = settings.quality;
    this.settings.gameMode = settings.gameMode;
    this.settings.difficulty = settings.difficulty;
    this.hardcoreDead = hardcoreDead;
    this.rangeInput.value = String(settings.renderDistance);
    this.rangeLabel.textContent = `${settings.renderDistance} chunks`;
    this.shadowsToggle.checked = settings.shadows;
    this.refreshAll();
  }

  private getFocusableElements(): HTMLElement[] {
    const selector = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(this.panel.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.offsetParent !== null,
    );
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.setOpen(false, 'close');
      return;
    }

    if (e.key === 'Tab') {
      const focusable = this.getFocusableElements();
      if (focusable.length === 0) {
        e.preventDefault();
        this.panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || !this.panel.contains(active) || active === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!active || !this.panel.contains(active) || active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  };

  private refreshAll(): void {
    (Object.keys(this.qualityBtns) as QualityPreset[]).forEach((key) => {
      const active = this.settings.quality === key;
      this.qualityBtns[key].classList.toggle('active', active);
      this.qualityBtns[key].setAttribute('aria-pressed', String(active));
    });

    (Object.keys(this.modeBtns) as GameMode[]).forEach((key) => {
      const active = this.settings.gameMode === key;
      this.modeBtns[key].classList.toggle('active', active);
      this.modeBtns[key].setAttribute('aria-pressed', String(active));
      this.modeBtns[key].disabled = this.hardcoreDead && key !== 'spectator';
    });

    const diffLocked = this.settings.gameMode === 'hardcore';
    (Object.keys(this.diffBtns) as Difficulty[]).forEach((key) => {
      const active = this.settings.difficulty === key;
      this.diffBtns[key].classList.toggle('active', active);
      this.diffBtns[key].setAttribute('aria-pressed', String(active));
      this.diffBtns[key].disabled = diffLocked && key !== 'hard';
    });

    const notes: Record<GameMode, string> = {
      survival: 'Gather wood, craft tools (C), eat food (F), survive night monsters.',
      hardcore: 'Permanent Hard difficulty. No respawn on death (Spectator lockout).',
      creative: 'Double-tap Space to fly, unlimited blocks, instant break, invulnerable.',
      adventure: 'Break/place only with special items (Pickaxe, Axe, Lantern, Trowel).',
      spectator: 'Free no-clip camera flight. Press Space/Shift to rise or descend.',
    };
    this.modeNoteEl.textContent = this.hardcoreDead
      ? 'Hardcore run ended — locked to Spectator until you reset the world.'
      : notes[this.settings.gameMode];

    this.resetHardcoreBtn.style.display = this.hardcoreDead ? 'block' : 'none';
  }

  private emit(): void {
    this.onChange({ ...this.settings });
  }

  public isOpen(): boolean {
    return this.open;
  }

  public toggle(): void {
    this.setOpen(!this.open, 'close');
  }

  public setOpen(open: boolean, reason: SettingsCloseReason = 'close'): void {
    if (this.open === open) return;
    this.open = open;

    if (open) {
      this.previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.refreshAll();
      this.overlay.style.display = 'flex';
      document.addEventListener('keydown', this.handleKeyDown, true);
      const focusable = this.getFocusableElements();
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        this.panel.focus();
      }
    } else {
      document.removeEventListener('keydown', this.handleKeyDown, true);
      this.overlay.style.display = 'none';
      if (reason === 'close' && this.previouslyFocused && this.previouslyFocused.isConnected) {
        this.previouslyFocused.focus();
      }
      this.previouslyFocused = null;
    }

    this.onToggleOpen(open, reason);
  }
}
