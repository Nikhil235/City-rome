export class PauseOverlay {
  private readonly root = document.createElement('div');
  private visible = false;

  constructor(container: HTMLElement, onResume: () => void) {
    this.root.className = 'pause-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Game paused');
    this.root.style.display = 'none';

    const card = document.createElement('div');
    card.className = 'pause-card';

    const title = document.createElement('p');
    title.className = 'pause-title';
    title.textContent = 'Paused – click to resume';

    const sub = document.createElement('p');
    sub.className = 'pause-sub';
    sub.textContent = 'Press Tab for Settings';

    card.append(title, sub);
    this.root.appendChild(card);
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      e.preventDefault();
      onResume();
    });
  }

  public show(): void {
    if (this.visible) return;
    this.visible = true;
    this.root.style.display = 'flex';
  }

  public hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root.style.display = 'none';
  }

  public isVisible(): boolean {
    return this.visible;
  }
}
