import { CHEST_SLOTS, type BlockEntities } from '../gameplay/BlockEntities';
import {
  BACKPACK_SIZE,
  HOTBAR_SIZE,
  createStack,
  type EnchantType,
  type ItemStack,
} from '../gameplay/Inventory';
import { FUEL_VALUES, ITEM_DEFS, SMELTING_RECIPES, drawItemIcon } from '../gameplay/Items';
import type { SurvivalSystem } from '../gameplay/SurvivalSystem';
import type { Hotbar } from './Hotbar';

type CloseCb = (open: boolean, reason: 'resume' | 'close') => void;

function renderSlotIcon(stack: ItemStack | null, atlas: HTMLCanvasElement | null, parent: HTMLButtonElement): void {
  parent.innerHTML = '';
  if (!stack) return;
  const cv = document.createElement('canvas');
  cv.width = 28;
  cv.height = 28;
  cv.className = 'hotbar-icon';
  const ctx = cv.getContext('2d');
  if (ctx) drawItemIcon(ctx, stack.itemId, atlas);
  parent.appendChild(cv);
  const def = ITEM_DEFS[stack.itemId];
  parent.title = def.label;
  if (stack.count > 1 || (def.category !== 'tool' && def.category !== 'armor')) {
    const cnt = document.createElement('span');
    cnt.className = 'hotbar-count';
    cnt.textContent = String(stack.count);
    parent.appendChild(cnt);
  }
}

export class ChestModal {
  private readonly overlay = document.createElement('div');
  private readonly chestGrid = document.createElement('div');
  private readonly invGrid = document.createElement('div');
  private pos: { x: number; y: number; z: number } | null = null;
  private open = false;

  constructor(
    container: HTMLElement,
    private readonly hotbar: Hotbar,
    private readonly blockEntities: BlockEntities,
    private readonly onToggleOpen: CloseCb,
  ) {
    this.overlay.className = 'crafting-overlay';
    this.overlay.style.display = 'none';

    const panel = document.createElement('div');
    panel.className = 'inv-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.textContent = 'Chest Storage';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close('close'));
    header.append(title, closeBtn);

    const cLbl = document.createElement('div');
    cLbl.className = 'inv-section-label';
    cLbl.textContent = 'Chest (Click to take item)';
    this.chestGrid.className = 'inv-grid-9';

    const iLbl = document.createElement('div');
    iLbl.className = 'inv-section-label';
    iLbl.textContent = 'Your Inventory (Click to store in Chest)';
    this.invGrid.className = 'inv-grid-9';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Done';
    resumeBtn.addEventListener('click', () => this.close('resume'));

    panel.append(header, cLbl, this.chestGrid, iLbl, this.invGrid, resumeBtn);
    this.overlay.appendChild(panel);
    container.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close('close');
    });
  }

  public isOpen(): boolean { return this.open; }

  public openAt(x: number, y: number, z: number): void {
    this.pos = { x, y, z };
    this.open = true;
    this.render();
    this.overlay.style.display = 'flex';
    document.addEventListener('keydown', this.handleKeyDown, true);
    this.onToggleOpen(true, 'close');
  }

  public close(reason: 'resume' | 'close' = 'close'): void {
    if (!this.open) return;
    this.open = false;
    this.pos = null;
    document.removeEventListener('keydown', this.handleKeyDown, true);
    this.overlay.style.display = 'none';
    this.onToggleOpen(false, reason);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close('close');
    }
  };

  private render(): void {
    if (!this.pos) return;
    const slots = this.blockEntities.getChest(this.pos.x, this.pos.y, this.pos.z);
    const atlas = this.hotbar.getAtlasCanvas();
    const inv = this.hotbar.inventory;

    this.chestGrid.innerHTML = '';
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot';
      renderSlotIcon(slots[i], atlas, btn);
      btn.addEventListener('click', () => {
        const s = slots[i];
        if (!s) return;
        if (inv.addStack(s)) {
          slots[i] = null;
          this.render();
        }
      });
      this.chestGrid.appendChild(btn);
    }

    this.invGrid.innerHTML = '';
    const zones: Array<{ zone: 'hotbar' | 'backpack'; len: number }> = [
      { zone: 'hotbar', len: HOTBAR_SIZE },
      { zone: 'backpack', len: BACKPACK_SIZE },
    ];
    for (const z of zones) {
      for (let i = 0; i < z.len; i++) {
        const s = inv.getSlot(z.zone, i);
        if (!s && z.zone === 'backpack') continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inv-slot';
        renderSlotIcon(s, atlas, btn);
        btn.addEventListener('click', () => {
          if (!s) return;
          const empty = slots.findIndex((c) => c === null);
          if (empty >= 0) {
            slots[empty] = createStack(s.itemId, s.count, s);
            if (!inv.unlimited) inv.setSlot(z.zone, i, null);
            this.render();
          }
        });
        this.invGrid.appendChild(btn);
      }
    }
  }
}

export class FurnaceModal {
  private readonly overlay = document.createElement('div');
  private readonly bodyEl = document.createElement('div');
  private statusEl: HTMLDivElement | null = null;
  private lastSignature = '';
  private pos: { x: number; y: number; z: number } | null = null;
  private open = false;

  constructor(
    container: HTMLElement,
    private readonly hotbar: Hotbar,
    private readonly blockEntities: BlockEntities,
    private readonly survival: SurvivalSystem,
    private readonly onToggleOpen: CloseCb,
    private readonly onCollectXp?: (xp: number) => void,
  ) {
    this.overlay.className = 'crafting-overlay';
    this.overlay.style.display = 'none';

    const panel = document.createElement('div');
    panel.className = 'crafting-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.textContent = 'Furnace';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close('close'));
    header.append(title, closeBtn);

    this.bodyEl.className = 'furnace-body';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Done';
    resumeBtn.addEventListener('click', () => this.close('resume'));

    panel.append(header, this.bodyEl, resumeBtn);
    this.overlay.appendChild(panel);
    container.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close('close');
    });

    this.blockEntities.onChange(() => {
      if (this.open) this.render();
    });
  }

  public isOpen(): boolean { return this.open; }

  public openAt(x: number, y: number, z: number): void {
    this.pos = { x, y, z };
    this.open = true;
    this.lastSignature = '';
    this.render();
    this.overlay.style.display = 'flex';
    document.addEventListener('keydown', this.handleKeyDown, true);
    this.onToggleOpen(true, 'close');
  }

  public close(reason: 'resume' | 'close' = 'close'): void {
    if (!this.open) return;
    this.open = false;
    this.pos = null;
    document.removeEventListener('keydown', this.handleKeyDown, true);
    this.overlay.style.display = 'none';
    this.onToggleOpen(false, reason);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close('close');
    }
  };

  private render(): void {
    if (!this.pos) return;
    const f = this.blockEntities.getFurnace(this.pos.x, this.pos.y, this.pos.z);
    const inv = this.hotbar.inventory;
    const atlas = this.hotbar.getAtlasCanvas();

    const pct = Math.round(f.smeltProgress * 100);
    const statusText =
      f.burnRemaining > 0
        ? `Burning (${Math.ceil(f.burnRemaining)}s fuel left) · Smelting ${pct}%`
        : 'Load an Input (Ore/Raw Meat/Cobble) and Fuel (Coal/Wood).';

    const sig = [
      f.input ? `${f.input.itemId}:${f.input.count}` : '',
      f.fuel ? `${f.fuel.itemId}:${f.fuel.count}` : '',
      f.output ? `${f.output.itemId}:${f.output.count}` : '',
      Object.keys(SMELTING_RECIPES).map((k) => `${k}:${inv.getItemCount(k as never)}`).join(','),
      Object.keys(FUEL_VALUES).map((k) => `${k}:${inv.getItemCount(k as never)}`).join(','),
    ].join('|');

    // Only rebuild buttons/DOM when slots or inventory actually change — keeps clicks rock solid!
    if (sig === this.lastSignature && this.statusEl) {
      this.statusEl.textContent = statusText;
      return;
    }
    this.lastSignature = sig;

    this.bodyEl.innerHTML = '';

    const slotsRow = document.createElement('div');
    slotsRow.className = 'furnace-slots';

    const makeBox = (label: string, stack: ItemStack | null, onClick: () => void) => {
      const wrap = document.createElement('div');
      wrap.className = 'furnace-slot-wrap';
      const lbl = document.createElement('div');
      lbl.className = 'inv-section-label';
      lbl.textContent = label;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot';
      renderSlotIcon(stack, atlas, btn);
      btn.addEventListener('click', onClick);
      wrap.append(lbl, btn);
      return wrap;
    };

    slotsRow.append(
      makeBox('Input', f.input, () => {
        if (f.input && inv.addStack(f.input)) { f.input = null; this.render(); }
      }),
      makeBox('Fuel', f.fuel, () => {
        if (f.fuel && inv.addStack(f.fuel)) { f.fuel = null; this.render(); }
      }),
      makeBox('Output', f.output, () => {
        if (f.output && inv.addStack(f.output)) {
          f.output = null;
          if (f.storedXp > 0) {
            this.onCollectXp?.(f.storedXp);
            this.survival.addXp(f.storedXp);
            f.storedXp = 0;
          }
          this.render();
        }
      }),
    );

    const status = document.createElement('div');
    status.className = 'crafting-feedback';
    status.textContent = statusText;
    this.statusEl = status;

    const quickBtns = document.createElement('div');
    quickBtns.className = 'inv-quick-craft';

    for (const id of Object.keys(SMELTING_RECIPES) as Array<keyof typeof SMELTING_RECIPES>) {
      const count = inv.getItemCount(id);
      if (count <= 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recipe-btn';
      btn.textContent = `Load ${ITEM_DEFS[id].label}`;
      btn.addEventListener('click', () => {
        if (!f.input || f.input.itemId === id) {
          if (inv.consumeItem(id, 1)) {
            if (f.input) f.input.count += 1;
            else f.input = { itemId: id, count: 1 };
            this.render();
          }
        }
      });
      quickBtns.appendChild(btn);
    }

    for (const id of Object.keys(FUEL_VALUES) as Array<keyof typeof FUEL_VALUES>) {
      const count = inv.getItemCount(id);
      if (count <= 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recipe-btn';
      btn.textContent = `Fuel: ${ITEM_DEFS[id].label}`;
      btn.addEventListener('click', () => {
        if (!f.fuel || f.fuel.itemId === id) {
          if (inv.consumeItem(id, 1)) {
            if (f.fuel) f.fuel.count += 1;
            else f.fuel = { itemId: id, count: 1 };
            this.render();
          }
        }
      });
      quickBtns.appendChild(btn);
    }

    this.bodyEl.append(slotsRow, status, quickBtns);
  }
}

export class EnchantModal {
  private readonly overlay = document.createElement('div');
  private readonly bodyEl = document.createElement('div');
  private open = false;

  constructor(
    container: HTMLElement,
    private readonly hotbar: Hotbar,
    private readonly survival: SurvivalSystem,
    private readonly onToggleOpen: CloseCb,
    private readonly onEnchantSfx?: () => void,
  ) {
    this.overlay.className = 'crafting-overlay';
    this.overlay.style.display = 'none';

    const panel = document.createElement('div');
    panel.className = 'crafting-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.className = 'settings-header';
    const title = document.createElement('h2');
    title.textContent = 'Enchanting Table';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close('close'));
    header.append(title, closeBtn);

    this.bodyEl.className = 'furnace-body';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Done';
    resumeBtn.addEventListener('click', () => this.close('resume'));

    panel.append(header, this.bodyEl, resumeBtn);
    this.overlay.appendChild(panel);
    container.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close('close');
    });
  }

  public isOpen(): boolean { return this.open; }

  public openModal(): void {
    this.open = true;
    this.render();
    this.overlay.style.display = 'flex';
    document.addEventListener('keydown', this.handleKeyDown, true);
    this.onToggleOpen(true, 'close');
  }

  public close(reason: 'resume' | 'close' = 'close'): void {
    if (!this.open) return;
    this.open = false;
    document.removeEventListener('keydown', this.handleKeyDown, true);
    this.overlay.style.display = 'none';
    this.onToggleOpen(false, reason);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close('close');
    }
  };

  private render(): void {
    this.bodyEl.innerHTML = '';
    const stack = this.hotbar.getSelectedStack();
    const def = stack ? ITEM_DEFS[stack.itemId] : null;
    const isEnchantable = def && (def.category === 'tool' || def.category === 'armor');

    const info = document.createElement('div');
    info.className = 'crafting-feedback';
    info.textContent = isEnchantable
      ? `Held: ${def.label} · Your XP Level: ${this.survival.xpLevel}`
      : `Select a Tool, Sword, or Armor piece on your hotbar first! (XP Level: ${this.survival.xpLevel})`;
    this.bodyEl.appendChild(info);

    const offers: Array<{ enchant: EnchantType; label: string; desc: string; level: number; cost: number }> = [
      { enchant: 'efficiency', label: 'Efficiency I', desc: '+35% mining speed', level: 1, cost: 1 },
      { enchant: 'efficiency', label: 'Efficiency II', desc: '+70% mining speed', level: 2, cost: 3 },
      { enchant: 'sharpness', label: 'Sharpness I', desc: '+1 melee damage', level: 1, cost: 1 },
      { enchant: 'sharpness', label: 'Sharpness II', desc: '+2 melee damage', level: 2, cost: 3 },
      { enchant: 'unbreaking', label: 'Unbreaking I', desc: 'Tools last longer', level: 1, cost: 2 },
      { enchant: 'unbreaking', label: 'Unbreaking II', desc: 'Much higher durability', level: 2, cost: 4 },
    ];

    const grid = document.createElement('div');
    grid.className = 'crafting-grid';
    for (const o of offers) {
      const curLvl = stack?.enchants?.[o.enchant] ?? 0;
      const alreadyApplied = curLvl >= o.level;
      const can = Boolean(
        isEnchantable &&
          !alreadyApplied &&
          (this.survival.gameMode === 'creative' || this.survival.xpLevel >= o.cost),
      );
      const card = document.createElement('div');
      card.className = can ? 'recipe-card craftable' : 'recipe-card';
      const meta = document.createElement('div');
      meta.className = 'recipe-info';
      meta.innerHTML = `<div class="recipe-name">${o.label}</div><div class="recipe-ings">${o.desc}</div><div class="recipe-note">${alreadyApplied ? 'Already applied or higher' : `Cost: ${o.cost} XP Lv`}</div>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recipe-btn';
      btn.disabled = !can;
      btn.textContent = alreadyApplied ? 'Applied' : 'Enchant';
      btn.addEventListener('click', () => {
        if (!this.survival.spendLevels(o.cost)) return;
        this.hotbar.inventory.enchantSelected(o.enchant, o.level);
        this.onEnchantSfx?.();
        this.render();
      });
      card.append(meta, btn);
      grid.appendChild(card);
    }
    this.bodyEl.appendChild(grid);
  }
}
