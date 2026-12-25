export class LoadingScreen {
  private readonly root = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly titleEl = document.createElement('h1');
  private readonly statusEl = document.createElement('p');
  private readonly progressWrap = document.createElement('div');
  private readonly progressBar = document.createElement('div');
  private readonly progressFill = document.createElement('div');
  private readonly percentEl = document.createElement('span');
  private readonly errorEl = document.createElement('div');
  private hidden = false;

  constructor(container: HTMLElement, title = 'Terraced River City') {
    this.root.className = 'loading-screen';

    this.card.className = 'loading-card';

    this.titleEl.className = 'loading-title';
    this.titleEl.textContent = title;

    this.statusEl.className = 'loading-status';
    this.statusEl.textContent = 'Generating city...';

    this.progressWrap.className = 'loading-progress-wrap';

    this.progressBar.className = 'loading-progress-track';
    this.progressBar.setAttribute('role', 'progressbar');
    this.progressBar.setAttribute('aria-label', 'World loading progress');
    this.progressBar.setAttribute('aria-valuemin', '0');
    this.progressBar.setAttribute('aria-valuemax', '100');
    this.progressBar.setAttribute('aria-valuenow', '0');

    this.progressFill.className = 'loading-progress-fill';
    this.progressBar.appendChild(this.progressFill);

    this.percentEl.className = 'loading-percent';
    this.percentEl.textContent = '0%';

    this.progressWrap.append(this.progressBar, this.percentEl);

    this.errorEl.className = 'loading-error';
    this.errorEl.setAttribute('role', 'alert');
    this.errorEl.style.display = 'none';

    this.card.append(this.titleEl, this.statusEl, this.progressWrap, this.errorEl);
    this.root.appendChild(this.card);
    container.appendChild(this.root);
  }

  public setProgress(ratio: number, status?: string): void {
    if (this.hidden) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const pct = Math.round(clamped * 100);
    this.progressFill.style.width = `${pct}%`;
    this.progressBar.setAttribute('aria-valuenow', String(pct));
    this.percentEl.textContent = `${pct}%`;
    if (status) {
      this.statusEl.textContent = status;
    }
  }

  public hide(): void {
    if (this.hidden) return;
    this.hidden = true;
    this.setProgress(1, 'Ready');
    this.root.classList.add('loading-screen-hidden');
    window.setTimeout(() => {
      this.root.style.display = 'none';
    }, 450);
  }

  public showError(title: string, message: string): void {
    this.hidden = false;
    this.root.classList.remove('loading-screen-hidden');
    this.root.style.display = 'flex';
    this.titleEl.textContent = title;
    this.statusEl.style.display = 'none';
    this.progressWrap.style.display = 'none';
    this.errorEl.style.display = 'block';
    this.errorEl.textContent = message;
  }
}
