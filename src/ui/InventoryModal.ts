import {
  BACKPACK_SIZE,
  HOTBAR_SIZE,
  type ItemStack,
} from '../gameplay/Inventory';
import {
  CRAFTING_RECIPES,
  ITEM_DEFS,
  drawItemIcon,
  type ArmorSlot,
} from '../gameplay/Items';
import type { Hotbar } from './Hotbar';

export type ModalCloseReason = 'resume' | 'close';

const ARMOR_SLOTS: Array<{ key: ArmorSlot; label: string }> = [
  { key: 'head', label: 'Head' },
  { key: 'chest', label: 'Chest' },
  { key: 'legs', label: 'Legs' },
  { key: 'feet', label: 'Feet' },
];

export class InventoryModal {
  private readonly overlay = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly armorEl = document.createElement('div');
  private readonly handCraftEl = document.createElement('div');
  private readonly backpackEl = document.createElement('div');
  private readonly hotbarEl = document.createElement('div');
  private readonly statusEl = document.createElement('div');

  private open = false;
  private selected: { zone: 'hotbar' | 'backpack'; index: number } | null = null;

  private readonly hotbar: Hotbar;
  private readonly onToggleOpen: (open: boolean, reason: ModalCloseReason) => void;
  private readonly onCraftSfx?: () => void;
  private readonly onDropStack?: (stack: ItemStack) => void;

  constructor(
    container: HTMLElement,
    hotbar: Hotbar,
    onToggleOpen: (open: boolean, reason: ModalCloseReason) => void,
    onCraftSfx?: () => void,
    onDropStack?: (stack: ItemStack) => void,
  ) {
    this.hotbar = hotbar;
    this.onToggleOpen = onToggleOpen;
    this.onCraftSfx = onCraftSfx;
    this.onDropStack = onDropStack;

    this.overlay.className = 'crafting-overlay';
    this.overlay.style.display = 'none';

    this.panel.className = 'inv-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', 'Inventory');
    this.panel.tabIndex = -1;

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.textContent = 'Inventory (27 + 9)';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close inventory');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setOpen(false, 'close'));
    header.append(title, closeBtn);

    const topSection = document.createElement('div');
    topSection.className = 'inv-top-row';
    this.armorEl.className = 'inv-armor-col';
    this.handCraftEl.className = 'inv-hand-craft';
    topSection.append(this.armorEl, this.handCraftEl);

    this.statusEl.className = 'crafting-feedback';

    const bpLabel = document.createElement('div');
    bpLabel.className = 'inv-section-label';
    bpLabel.textContent = 'Backpack (Click two slots to move/stack · Right-click to equip armor)';
    this.backpackEl.className = 'inv-grid-9';

    const hbLabel = document.createElement('div');
    hbLabel.className = 'inv-section-label';
    hbLabel.textContent = 'Hotbar';
    this.hotbarEl.className = 'inv-grid-9';

    const footer = document.createElement('div');
    footer.className = 'inv-footer';
    const dropBtn = document.createElement('button');
    dropBtn.type = 'button';
    dropBtn.className = 'recipe-btn';
    dropBtn.textContent = 'Drop Selected';
    dropBtn.addEventListener('click', () => {
      if (!this.selected) return;
      const stack = this.hotbar.inventory.getSlot(this.selected.zone, this.selected.index);
      if (!stack || this.hotbar.isUnlimited()) return;
      this.hotbar.inventory.setSlot(this.selected.zone, this.selected.index, null);
      this.onDropStack?.(stack);
      this.selected = null;
      this.render();
    });

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Back to Game';
    resumeBtn.addEventListener('click', () => this.setOpen(false, 'resume'));
    footer.append(dropBtn, resumeBtn);

    this.panel.append(header, topSection, this.statusEl, bpLabel, this.backpackEl, hbLabel, this.hotbarEl, footer);
    this.overlay.appendChild(this.panel);
    container.appendChild(this.overlay);

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.setOpen(false, 'close');
    });

    this.hotbar.inventory.onChange(() => {
      if (this.open) this.render();
    });
  }

  public isOpen(): boolean {
    return this.open;
  }

  public toggle(): void {
    this.setOpen(!this.open, 'close');
  }

  public setOpen(open: boolean, reason: ModalCloseReason = 'close'): void {
    if (this.open === open) return;
    this.open = open;
    this.selected = null;

    if (open) {
      this.statusEl.textContent = `Armor Rating: ${this.hotbar.inventory.getArmorPoints()} pts`;
      this.render();
      this.overlay.style.display = 'flex';
      document.addEventListener('keydown', this.handleKeyDown, true);
      window.setTimeout(() => this.panel.focus(), 10);
    } else {
      document.removeEventListener('keydown', this.handleKeyDown, true);
      this.overlay.style.display = 'none';
    }
    this.onToggleOpen(open, reason);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    if (e.key === 'Escape' || e.code === 'KeyI') {
      e.preventDefault();
      e.stopPropagation();
      this.setOpen(false, 'close');
    }
  };

  private makeSlotButton(zone: 'hotbar' | 'backpack', index: number): HTMLButtonElement {
    const inv = this.hotbar.inventory;
    const stack = inv.getSlot(zone, index);
    const atlas = this.hotbar.getAtlasCanvas();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inv-slot';
    if (this.selected && this.selected.zone === zone && this.selected.index === index) {
      btn.classList.add('selected');
    }
    if (stack?.enchants && Object.keys(stack.enchants).length > 0) {
      btn.classList.add('enchanted');
    }

    if (stack) {
      const def = ITEM_DEFS[stack.itemId];
      btn.title = def.hint ? `${def.label} — ${def.hint}` : def.label;
      const cv = document.createElement('canvas');
      cv.width = 28;
      cv.height = 28;
      cv.className = 'hotbar-icon';
      const ctx = cv.getContext('2d');
      if (ctx) drawItemIcon(ctx, stack.itemId, atlas);
      btn.appendChild(cv);

      if (def.category !== 'tool' && def.category !== 'armor') {
        const cnt = document.createElement('span');
        cnt.className = 'hotbar-count';
        cnt.textContent = inv.unlimited ? '∞' : String(stack.count);
        btn.appendChild(cnt);
      }
      if (stack.durability !== undefined && stack.maxDurability && stack.durability < stack.maxDurability) {
        const dWrap = document.createElement('div');
        dWrap.className = 'hotbar-dur';
        const dFill = document.createElement('div');
        dFill.className = 'hotbar-dur-fill';
        const pct = Math.round((stack.durability / stack.maxDurability) * 100);
        dFill.style.width = `${pct}%`;
        dFill.style.background = pct > 50 ? '#5ce67e' : pct > 25 ? '#f0c446' : '#f05248';
        dWrap.appendChild(dFill);
        btn.appendChild(dWrap);
      }
    }

    btn.addEventListener('click', () => {
      if (!this.selected) {
        if (stack) this.selected = { zone, index };
      } else if (this.selected.zone === zone && this.selected.index === index) {
        this.selected = null;
      } else {
        inv.swapSlots(this.selected.zone, this.selected.index, zone, index);
        this.selected = null;
      }
      this.render();
    });

    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (inv.equipArmorFromSlot(zone, index)) {
        this.statusEl.textContent = `Equipped armor! Rating: ${inv.getArmorPoints()} pts`;
        this.render();
      }
    });
    return btn;
  }

  private render(): void {
    const inv = this.hotbar.inventory;
    const atlas = this.hotbar.getAtlasCanvas();

    this.statusEl.textContent = `Armor Rating: ${inv.getArmorPoints()} pts · Emeralds: ◆ ${this.hotbar.getEmeralds()}`;

    // Armor column
    this.armorEl.innerHTML = '<div class="inv-section-label">Armor</div>';
    for (const a of ARMOR_SLOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot inv-armor-slot';
      const cur = inv.armor[a.key];
      if (cur) {
        const cv = document.createElement('canvas');
        cv.width = 28;
        cv.height = 28;
        cv.className = 'hotbar-icon';
        const ctx = cv.getContext('2d');
        if (ctx) drawItemIcon(ctx, cur.itemId, atlas);
        btn.appendChild(cv);
        btn.title = `${ITEM_DEFS[cur.itemId].label} (Click to unequip)`;
      } else {
        btn.textContent = a.label[0];
        btn.title = `${a.label} slot (empty)`;
      }
      btn.addEventListener('click', () => {
        if (inv.unequipArmor(a.key)) this.render();
      });
      this.armorEl.appendChild(btn);
    }

    // 2x2 Quick Hand-Crafting panel
    this.handCraftEl.innerHTML = '<div class="inv-section-label">Quick 2×2 Hand Craft</div>';
    const quickList = document.createElement('div');
    quickList.className = 'inv-quick-craft';
    const basicRecipes = CRAFTING_RECIPES.filter((r) => r.handCraftable);
    for (const r of basicRecipes) {
      const can =
        inv.unlimited ||
        r.ingredients.every((ing) => inv.getItemCount(ing.item) >= ing.count);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = can ? 'recipe-btn' : 'recipe-btn disabled';
      btn.disabled = !can;
      btn.textContent = `${r.outputCount}× ${r.label}`;
      btn.title = r.ingredients.map((i) => `${i.count} ${ITEM_DEFS[i.item].label}`).join(' + ');
      btn.addEventListener('click', () => {
        if (!inv.unlimited) {
          for (const ing of r.ingredients) inv.consumeItem(ing.item, ing.count);
        }
        inv.addItem(r.output, r.outputCount);
        this.onCraftSfx?.();
        this.render();
      });
      quickList.appendChild(btn);
    }
    this.handCraftEl.appendChild(quickList);

    // 27 Backpack slots
    this.backpackEl.innerHTML = '';
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      this.backpackEl.appendChild(this.makeSlotButton('backpack', i));
    }

    // 9 Hotbar slots
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      this.hotbarEl.appendChild(this.makeSlotButton('hotbar', i));
    }
  }
}
