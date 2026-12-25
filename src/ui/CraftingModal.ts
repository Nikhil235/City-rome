import { CRAFTING_RECIPES, ITEM_DEFS, drawItemIcon, type ItemId } from '../gameplay/Items';
import type { Hotbar } from './Hotbar';

export type CraftingCloseReason = 'resume' | 'close';

export class CraftingModal {
  private readonly overlay = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly matsEl = document.createElement('div');
  private readonly gridEl = document.createElement('div');
  private readonly feedbackEl = document.createElement('div');
  private open = false;
  private previouslyFocused: HTMLElement | null = null;

  private readonly hotbar: Hotbar;
  private readonly onToggleOpen: (open: boolean, reason: CraftingCloseReason) => void;
  private readonly onCraftSfx?: () => void;

  constructor(
    container: HTMLElement,
    hotbar: Hotbar,
    onToggleOpen: (open: boolean, reason: CraftingCloseReason) => void,
    onCraftSfx?: () => void,
  ) {
    this.hotbar = hotbar;
    this.onToggleOpen = onToggleOpen;
    this.onCraftSfx = onCraftSfx;

    this.overlay.className = 'crafting-overlay';
    this.overlay.style.display = 'none';

    this.panel.className = 'crafting-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', 'Crafting Bench');
    this.panel.tabIndex = -1;

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.textContent = 'Crafting Bench';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close crafting');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setOpen(false, 'close'));
    header.append(title, closeBtn);

    this.matsEl.className = 'crafting-materials';
    this.feedbackEl.className = 'crafting-feedback';
    this.gridEl.className = 'crafting-grid';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Back to Game';
    resumeBtn.addEventListener('click', () => this.setOpen(false, 'resume'));

    this.panel.append(header, this.matsEl, this.feedbackEl, this.gridEl, resumeBtn);
    this.overlay.appendChild(this.panel);
    container.appendChild(this.overlay);

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.setOpen(false, 'close');
    });
  }

  public isOpen(): boolean {
    return this.open;
  }

  public toggle(): void {
    this.setOpen(!this.open, 'close');
  }

  public setOpen(open: boolean, reason: CraftingCloseReason = 'close'): void {
    if (this.open === open) return;
    this.open = open;

    if (open) {
      this.previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.feedbackEl.textContent = 'Punch conifer trees for logs, craft tools to mine stone.';
      this.render();
      this.overlay.style.display = 'flex';
      document.addEventListener('keydown', this.handleKeyDown, true);
      window.setTimeout(() => this.panel.focus(), 10);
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

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    if (e.key === 'Escape' || e.code === 'KeyC') {
      e.preventDefault();
      e.stopPropagation();
      this.setOpen(false, 'close');
    }
  };

  private render(): void {
    const summaryItems: ItemId[] = ['dark_oak_log', 'oak_plank', 'stick', 'cobblestone', 'wheat'];
    this.matsEl.innerHTML = summaryItems
      .map((id) => {
        const count = this.hotbar.isUnlimited() ? '∞' : String(this.hotbar.getItemCount(id));
        return `<span class="crafting-mat-pill"><strong>${ITEM_DEFS[id].label}:</strong> ${count}</span>`;
      })
      .join('');

    this.gridEl.innerHTML = '';
    const atlas = this.hotbar.getAtlasCanvas();

    for (const recipe of CRAFTING_RECIPES) {
      const card = document.createElement('div');
      card.className = 'recipe-card';

      const canCraft =
        this.hotbar.isUnlimited() ||
        recipe.ingredients.every((ing) => this.hotbar.getItemCount(ing.item) >= ing.count);

      if (canCraft) card.classList.add('craftable');

      const icon = document.createElement('canvas');
      icon.width = 32;
      icon.height = 32;
      icon.className = 'recipe-icon';
      const ictx = icon.getContext('2d');
      if (ictx) drawItemIcon(ictx, recipe.output, atlas);

      const info = document.createElement('div');
      info.className = 'recipe-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'recipe-name';
      nameEl.textContent = `${recipe.outputCount > 1 ? `${recipe.outputCount}× ` : ''}${recipe.label}`;
      const ingEl = document.createElement('div');
      ingEl.className = 'recipe-ings';
      ingEl.textContent = recipe.ingredients
        .map((ing) => `${ing.count} ${ITEM_DEFS[ing.item].label}`)
        .join(' + ');
      info.append(nameEl, ingEl);
      if (recipe.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'recipe-note';
        noteEl.textContent = recipe.note;
        info.appendChild(noteEl);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recipe-btn';
      btn.textContent = 'Craft';
      btn.disabled = !canCraft;
      btn.addEventListener('click', () => {
        if (!this.hotbar.isUnlimited()) {
          for (const ing of recipe.ingredients) {
            if (this.hotbar.getItemCount(ing.item) < ing.count) return;
          }
          for (const ing of recipe.ingredients) {
            this.hotbar.consumeItem(ing.item, ing.count);
          }
        }
        this.hotbar.addItem(recipe.output, recipe.outputCount);
        this.onCraftSfx?.();
        this.feedbackEl.textContent = `Crafted ${recipe.outputCount}× ${recipe.label}!`;
        this.render();
      });

      card.append(icon, info, btn);
      this.gridEl.appendChild(card);
    }
  }
}
