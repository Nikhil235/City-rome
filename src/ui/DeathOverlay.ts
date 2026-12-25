export interface DeathOverlayCallbacks {
  onRespawn: () => void;
  onSpectateHardcore: () => void;
  onResetHardcore: () => void;
}

export class DeathOverlay {
  private readonly overlay = document.createElement('div');
  private readonly titleEl = document.createElement('h2');
  private readonly causeEl = document.createElement('p');
  private readonly actionsEl = document.createElement('div');
  private visible = false;
  private readonly callbacks: DeathOverlayCallbacks;

  constructor(container: HTMLElement, callbacks: DeathOverlayCallbacks) {
    this.callbacks = callbacks;

    this.overlay.className = 'death-overlay';
    this.overlay.style.display = 'none';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Death screen');

    const panel = document.createElement('div');
    panel.className = 'death-panel';

    this.titleEl.className = 'death-title';
    this.causeEl.className = 'death-cause';
    this.actionsEl.className = 'death-actions';

    panel.append(this.titleEl, this.causeEl, this.actionsEl);
    this.overlay.appendChild(panel);
    container.appendChild(this.overlay);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public show(cause: string, isHardcore: boolean): void {
    this.visible = true;
    this.actionsEl.innerHTML = '';

    if (isHardcore) {
      this.titleEl.textContent = 'Game Over — Hardcore';
      this.causeEl.textContent = `${cause}. In Hardcore mode, you cannot respawn.`;

      const specBtn = document.createElement('button');
      specBtn.type = 'button';
      specBtn.className = 'death-btn primary';
      specBtn.textContent = 'Spectate World';
      specBtn.addEventListener('click', () => {
        this.hide();
        this.callbacks.onSpectateHardcore();
      });

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'death-btn secondary';
      resetBtn.textContent = 'Start New Hardcore Run';
      resetBtn.addEventListener('click', () => {
        this.hide();
        this.callbacks.onResetHardcore();
      });

      this.actionsEl.append(specBtn, resetBtn);
    } else {
      this.titleEl.textContent = 'You Died!';
      this.causeEl.textContent = cause;

      const respawnBtn = document.createElement('button');
      respawnBtn.type = 'button';
      respawnBtn.className = 'death-btn primary';
      respawnBtn.textContent = 'Respawn at Village';
      respawnBtn.addEventListener('click', () => {
        this.hide();
        this.callbacks.onRespawn();
      });

      this.actionsEl.appendChild(respawnBtn);
    }

    this.overlay.style.display = 'flex';
  }

  public hide(): void {
    this.visible = false;
    this.overlay.style.display = 'none';
  }
}
