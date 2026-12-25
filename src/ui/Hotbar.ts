import * as THREE from 'three';
import { HOTBAR_SIZE, Inventory, type ItemStack } from '../gameplay/Inventory';
import { ITEM_DEFS, blockIdToDropItem, drawItemIcon, type ItemId } from '../gameplay/Items';
import type { GameMode } from '../types';
import { BlockId } from '../world/blocks';

export class Hotbar {
  public readonly inventory: Inventory;
  private readonly root = document.createElement('div');
  private readonly bar = document.createElement('div');
  private readonly labelEl = document.createElement('div');
  private readonly emeraldEl = document.createElement('div');
  private readonly slotEls: HTMLButtonElement[] = [];
  private readonly iconEls: HTMLCanvasElement[] = [];
  private readonly countEls: HTMLSpanElement[] = [];
  private readonly durBars: HTMLDivElement[] = [];
  private readonly atlasCanvas: HTMLCanvasElement | null;
  private labelFadeTimer: number | null = null;

  constructor(container: HTMLElement, atlas: THREE.CanvasTexture, inventory?: Inventory) {
    this.inventory = inventory ?? new Inventory();
    this.atlasCanvas = atlas.image as HTMLCanvasElement;
    this.root.className = 'hud-hotbar-wrap';

    this.labelEl.className = 'hud-hotbar-label';
    this.labelEl.textContent = 'Empty Hand';

    const topRow = document.createElement('div');
    topRow.className = 'hud-hotbar-meta';
    this.emeraldEl.className = 'hud-emeralds';
    topRow.append(this.labelEl, this.emeraldEl);

    this.bar.className = 'hud-hotbar';

    for (let idx = 0; idx < HOTBAR_SIZE; idx++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotbar-slot';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectSlot(idx);
      });

      const keySpan = document.createElement('span');
      keySpan.className = 'hotbar-key';
      keySpan.textContent = String(idx + 1);

      const icon = document.createElement('canvas');
      icon.width = 28;
      icon.height = 28;
      icon.className = 'hotbar-icon';

      const countSpan = document.createElement('span');
      countSpan.className = 'hotbar-count';

      const durWrap = document.createElement('div');
      durWrap.className = 'hotbar-dur';
      durWrap.style.display = 'none';
      const durFill = document.createElement('div');
      durFill.className = 'hotbar-dur-fill';
      durWrap.appendChild(durFill);

      btn.append(keySpan, icon, countSpan, durWrap);
      this.bar.appendChild(btn);
      this.slotEls.push(btn);
      this.iconEls.push(icon);
      this.countEls.push(countSpan);
      this.durBars.push(durFill);
    }

    this.root.append(topRow, this.bar);
    container.appendChild(this.root);

    this.inventory.onChange(() => this.refreshUI(false));
    this.refreshUI(false);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public getAtlasCanvas(): HTMLCanvasElement | null {
    return this.atlasCanvas;
  }

  public setMode(mode: GameMode): void {
    this.root.style.display = mode === 'spectator' ? 'none' : 'flex';
    this.inventory.setMode(mode);
    this.refreshUI(true);
  }

  public syncModeDisplay(mode: GameMode): void {
    this.root.style.display = mode === 'spectator' ? 'none' : 'flex';
    this.inventory.unlimited = mode === 'creative';
    this.refreshUI(false);
  }

  public isUnlimited(): boolean {
    return this.inventory.unlimited;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      return;
    }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= 9) this.selectSlot(n - 1);
    }
  };

  public cycleSlot(delta: number): void {
    this.inventory.cycleSlot(delta);
    this.flashLabel();
  }

  public selectSlot(idx: number): void {
    this.inventory.selectSlot(idx);
    this.flashLabel();
  }

  private flashLabel(): void {
    this.labelEl.style.opacity = '1';
    if (this.labelFadeTimer !== null) window.clearTimeout(this.labelFadeTimer);
    this.labelFadeTimer = window.setTimeout(() => {
      this.labelEl.style.opacity = '0.8';
    }, 2200);
  }

  private refreshUI(flash: boolean): void {
    const unlimited = this.inventory.unlimited;
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const stack = this.inventory.hotbar[i];
      const el = this.slotEls[i];
      el.classList.toggle('active', i === this.inventory.selectedIdx);
      el.classList.toggle('enchanted', Boolean(stack?.enchants && Object.keys(stack.enchants).length > 0));

      const def = stack ? ITEM_DEFS[stack.itemId] : null;
      el.title = def ? `${i + 1}: ${def.label}` : `${i + 1}: Empty`;

      const ictx = this.iconEls[i].getContext('2d');
      if (ictx) drawItemIcon(ictx, stack?.itemId ?? null, this.atlasCanvas);

      if (!stack) {
        this.countEls[i].textContent = '';
      } else if (unlimited) {
        this.countEls[i].textContent = '∞';
      } else if ((def?.category === 'tool' || def?.category === 'armor') && stack.count === 1) {
        this.countEls[i].textContent = '';
      } else {
        this.countEls[i].textContent = String(stack.count);
      }

      const durWrap = this.durBars[i].parentElement!;
      if (stack && stack.durability !== undefined && stack.maxDurability && stack.durability < stack.maxDurability) {
        const pct = Math.max(0, Math.min(100, (stack.durability / stack.maxDurability) * 100));
        durWrap.style.display = 'block';
        this.durBars[i].style.width = `${pct}%`;
        this.durBars[i].style.background = pct > 50 ? '#5ce67e' : pct > 25 ? '#f0c446' : '#f05248';
      } else {
        durWrap.style.display = 'none';
      }
    }

    const sel = this.inventory.getSelectedStack();
    if (sel) {
      const def = ITEM_DEFS[sel.itemId];
      const ench = sel.enchants
        ? ' [' + Object.entries(sel.enchants).map(([k, v]) => `${k[0].toUpperCase()}${v}`).join(' ') + ']'
        : '';
      this.labelEl.textContent = `${def.label}${ench}${def.hint ? ` — ${def.hint}` : ''}`;
    } else {
      this.labelEl.textContent = 'Empty Hand (I: Inventory · C: Craft · Q: Drop)';
    }

    this.emeraldEl.textContent = unlimited
      ? '◆ ∞ Emeralds'
      : `◆ ${this.inventory.emeralds} Emeralds`;
    if (flash) this.flashLabel();
  }

  // Facade methods preserving full compatibility across all existing callers
  public getSelectedItem(): { itemId: ItemId | null; count: number } {
    const s = this.inventory.getSelectedStack();
    return { itemId: s?.itemId ?? null, count: s ? (this.inventory.unlimited ? 999 : s.count) : 0 };
  }

  public getSelectedStack(): ItemStack | null {
    return this.inventory.getSelectedStack();
  }

  public getEmeralds(): number {
    return this.inventory.unlimited ? 999 : this.inventory.emeralds;
  }

  public addEmeralds(delta: number): boolean {
    if (this.inventory.unlimited) return true;
    if (this.inventory.emeralds + delta < 0) return false;
    this.inventory.emeralds += delta;
    this.inventory.emit();
    return true;
  }

  public getItemCount(itemId: ItemId): number {
    return this.inventory.getItemCount(itemId);
  }

  public addItem(itemId: ItemId, amount = 1): void {
    this.inventory.addItem(itemId, amount);
  }

  public consumeItem(itemId: ItemId, amount = 1): boolean {
    return this.inventory.consumeItem(itemId, amount);
  }

  public consumeSelectedItem(): ItemId | null {
    return this.inventory.consumeSelected(1);
  }

  public findAnyFood(): ItemId | null {
    return this.inventory.findAnyFood();
  }

  public hasItem(itemId: ItemId): boolean {
    return this.inventory.getItemCount(itemId) > 0;
  }

  public getBlockCount(block: BlockId): number {
    const item = blockIdToDropItem(block);
    return item ? this.getItemCount(item) : 0;
  }

  public addBlock(block: BlockId, amount = 1): void {
    const item = blockIdToDropItem(block);
    if (!item) return;
    this.addItem(item, amount);
  }

  public consumeBlock(block: BlockId, amount: number): boolean {
    const item = blockIdToDropItem(block);
    if (!item) return false;
    return this.consumeItem(item, amount);
  }

  public getSummary(): string {
    const items = this.inventory.hotbar
      .filter((s): s is ItemStack => s !== null)
      .map((s) => `${ITEM_DEFS[s.itemId].label}:${this.inventory.unlimited ? '∞' : s.count}`);
    return `${this.getEmeralds()} emeralds; ${items.join(', ') || 'empty hands'}`;
  }
}
