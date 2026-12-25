import {
  CREATIVE_HOTBAR_ITEMS,
  ITEM_DEFS,
  type ArmorSlot,
  type ItemId,
} from './Items';
import type { GameMode } from '../types';

export type EnchantType = 'efficiency' | 'sharpness' | 'unbreaking';

export interface ItemStack {
  itemId: ItemId;
  count: number;
  durability?: number;
  maxDurability?: number;
  enchants?: Partial<Record<EnchantType, number>>;
}

export interface InventorySerialized {
  hotbar: Array<ItemStack | null>;
  backpack: Array<ItemStack | null>;
  armor: Record<ArmorSlot, ItemStack | null>;
  emeralds: number;
  selectedIdx: number;
}

export const HOTBAR_SIZE = 9;
export const BACKPACK_SIZE = 27;

export function createStack(
  itemId: ItemId,
  count = 1,
  meta?: Partial<Pick<ItemStack, 'durability' | 'maxDurability' | 'enchants'>>,
): ItemStack {
  const def = ITEM_DEFS[itemId];
  const stack: ItemStack = { itemId, count };
  if (def.maxDurability) {
    stack.maxDurability = meta?.maxDurability ?? def.maxDurability;
    stack.durability = meta?.durability ?? stack.maxDurability;
  }
  if (meta?.enchants) {
    stack.enchants = { ...meta.enchants };
  }
  return stack;
}

export class Inventory {
  public readonly hotbar: Array<ItemStack | null> = new Array(HOTBAR_SIZE).fill(null);
  public readonly backpack: Array<ItemStack | null> = new Array(BACKPACK_SIZE).fill(null);
  public readonly armor: Record<ArmorSlot, ItemStack | null> = {
    head: null,
    chest: null,
    legs: null,
    feet: null,
  };
  public emeralds = 0;
  public selectedIdx = 0;
  public unlimited = false;

  private readonly listeners: Array<() => void> = [];

  public onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  public emit(): void {
    for (const cb of this.listeners) cb();
  }

  public clearAll(): void {
    this.hotbar.fill(null);
    this.backpack.fill(null);
    this.armor.head = null;
    this.armor.chest = null;
    this.armor.legs = null;
    this.armor.feet = null;
    this.emeralds = 0;
    this.selectedIdx = 0;
    this.emit();
  }

  public setMode(mode: GameMode): void {
    if (mode === 'spectator') {
      this.unlimited = false;
      this.emit();
      return;
    }
    this.clearAll();
    if (mode === 'creative') {
      this.unlimited = true;
      this.emeralds = 99;
      CREATIVE_HOTBAR_ITEMS.forEach((id, i) => {
        if (i < HOTBAR_SIZE) this.hotbar[i] = createStack(id, 64);
      });
    } else if (mode === 'adventure') {
      this.unlimited = false;
      this.emeralds = 2;
      this.hotbar[0] = createStack('bread', 3);
    } else {
      // Survival & Hardcore: start completely empty-handed
      this.unlimited = false;
      this.emeralds = 0;
    }
    this.emit();
  }

  public selectSlot(idx: number): void {
    if (idx < 0 || idx >= HOTBAR_SIZE) return;
    this.selectedIdx = idx;
    this.emit();
  }

  public cycleSlot(delta: number): void {
    this.selectedIdx = (this.selectedIdx + (delta > 0 ? 1 : -1) + HOTBAR_SIZE) % HOTBAR_SIZE;
    this.emit();
  }

  public getSelectedStack(): ItemStack | null {
    return this.hotbar[this.selectedIdx];
  }

  public addItem(itemId: ItemId, count = 1): boolean {
    if (count <= 0) return true;
    if (this.unlimited) return true;
    return this.addStack(createStack(itemId, count));
  }

  public addStack(stack: ItemStack): boolean {
    if (this.unlimited) return true;
    const def = ITEM_DEFS[stack.itemId];
    const maxStack = def.stackMax ?? 64;
    let remaining = stack.count;

    // 1. Merge into matching stacks in hotbar then backpack (if stackable and unenchanted)
    if (maxStack > 1 && !stack.enchants) {
      for (const arr of [this.hotbar, this.backpack]) {
        for (let i = 0; i < arr.length && remaining > 0; i++) {
          const cur = arr[i];
          if (cur && cur.itemId === stack.itemId && !cur.enchants && cur.count < maxStack) {
            const add = Math.min(maxStack - cur.count, remaining);
            cur.count += add;
            remaining -= add;
          }
        }
      }
    }

    // 2. Place remaining into empty slots (hotbar first, then backpack)
    for (const arr of [this.hotbar, this.backpack]) {
      for (let i = 0; i < arr.length && remaining > 0; i++) {
        if (arr[i] === null) {
          const take = Math.min(maxStack, remaining);
          arr[i] = createStack(stack.itemId, take, stack);
          remaining -= take;
        }
      }
    }

    this.emit();
    return remaining < stack.count;
  }

  public getItemCount(itemId: ItemId): number {
    if (this.unlimited) return 999;
    let total = 0;
    for (const arr of [this.hotbar, this.backpack]) {
      for (const s of arr) {
        if (s && s.itemId === itemId) total += s.count;
      }
    }
    return total;
  }

  public consumeItem(itemId: ItemId, amount = 1): boolean {
    if (amount <= 0) return true;
    if (this.unlimited) return true;
    if (this.getItemCount(itemId) < amount) return false;

    let rem = amount;
    for (const arr of [this.hotbar, this.backpack]) {
      for (let i = 0; i < arr.length && rem > 0; i++) {
        const s = arr[i];
        if (!s || s.itemId !== itemId) continue;
        const take = Math.min(s.count, rem);
        s.count -= take;
        rem -= take;
        if (s.count <= 0) arr[i] = null;
      }
    }
    this.emit();
    return true;
  }

  public consumeSelected(amount = 1): ItemId | null {
    const s = this.hotbar[this.selectedIdx];
    if (!s) return null;
    if (this.unlimited) return s.itemId;
    if (s.count < amount) return null;
    const id = s.itemId;
    s.count -= amount;
    if (s.count <= 0) this.hotbar[this.selectedIdx] = null;
    this.emit();
    return id;
  }

  public damageSelectedTool(amount = 1): { broke: boolean; label: string } {
    const s = this.hotbar[this.selectedIdx];
    if (!s || this.unlimited || s.durability === undefined) {
      return { broke: false, label: '' };
    }
    const unb = s.enchants?.unbreaking ?? 0;
    if (unb > 0 && Math.random() < unb / (unb + 1.5)) {
      return { broke: false, label: ITEM_DEFS[s.itemId].label };
    }
    s.durability = Math.max(0, s.durability - amount);
    const label = ITEM_DEFS[s.itemId].label;
    if (s.durability <= 0) {
      this.hotbar[this.selectedIdx] = null;
      this.emit();
      return { broke: true, label };
    }
    this.emit();
    return { broke: false, label };
  }

  public damageArmor(amount = 1): void {
    if (this.unlimited) return;
    let changed = false;
    (Object.keys(this.armor) as ArmorSlot[]).forEach((slot) => {
      const a = this.armor[slot];
      if (!a || a.durability === undefined) return;
      a.durability = Math.max(0, a.durability - amount);
      if (a.durability <= 0) this.armor[slot] = null;
      changed = true;
    });
    if (changed) this.emit();
  }

  public getArmorPoints(): number {
    let total = 0;
    (Object.keys(this.armor) as ArmorSlot[]).forEach((slot) => {
      const a = this.armor[slot];
      if (a) total += ITEM_DEFS[a.itemId].armorPoints ?? 0;
    });
    return total;
  }

  public getSlot(zone: 'hotbar' | 'backpack', index: number): ItemStack | null {
    return zone === 'hotbar' ? this.hotbar[index] : this.backpack[index];
  }

  public setSlot(zone: 'hotbar' | 'backpack', index: number, stack: ItemStack | null): void {
    if (zone === 'hotbar') this.hotbar[index] = stack;
    else this.backpack[index] = stack;
    this.emit();
  }

  public swapSlots(
    aZone: 'hotbar' | 'backpack',
    aIdx: number,
    bZone: 'hotbar' | 'backpack',
    bIdx: number,
  ): void {
    const a = this.getSlot(aZone, aIdx);
    const b = this.getSlot(bZone, bIdx);
    if (a && b && a.itemId === b.itemId && !a.enchants && !b.enchants) {
      const maxStack = ITEM_DEFS[a.itemId].stackMax ?? 64;
      if (maxStack > 1 && b.count < maxStack) {
        const move = Math.min(maxStack - b.count, a.count);
        b.count += move;
        a.count -= move;
        this.setSlot(aZone, aIdx, a.count > 0 ? a : null);
        this.setSlot(bZone, bIdx, b);
        return;
      }
    }
    if (aZone === 'hotbar') this.hotbar[aIdx] = b;
    else this.backpack[aIdx] = b;
    if (bZone === 'hotbar') this.hotbar[bIdx] = a;
    else this.backpack[bIdx] = a;
    this.emit();
  }

  public equipArmorFromSlot(zone: 'hotbar' | 'backpack', index: number): boolean {
    const s = this.getSlot(zone, index);
    if (!s) return false;
    const def = ITEM_DEFS[s.itemId];
    if (def.category !== 'armor' || !def.armorSlot) return false;
    const prev = this.armor[def.armorSlot];
    this.armor[def.armorSlot] = s;
    if (zone === 'hotbar') this.hotbar[index] = prev;
    else this.backpack[index] = prev;
    this.emit();
    return true;
  }

  public unequipArmor(slot: ArmorSlot): boolean {
    const a = this.armor[slot];
    if (!a) return false;
    if (this.addStack(a)) {
      this.armor[slot] = null;
      this.emit();
      return true;
    }
    return false;
  }

  public enchantSelected(enchant: EnchantType, level: number): boolean {
    const s = this.hotbar[this.selectedIdx];
    if (!s) return false;
    const def = ITEM_DEFS[s.itemId];
    if (def.category !== 'tool' && def.category !== 'armor') return false;
    s.enchants = { ...(s.enchants ?? {}), [enchant]: level };
    this.emit();
    return true;
  }

  public dropSelectedStack(single = true): ItemStack | null {
    const s = this.hotbar[this.selectedIdx];
    if (!s || this.unlimited) return null;
    if (single && s.count > 1) {
      s.count -= 1;
      this.emit();
      return createStack(s.itemId, 1, s);
    }
    this.hotbar[this.selectedIdx] = null;
    this.emit();
    return s;
  }

  public dropAllStacks(): ItemStack[] {
    if (this.unlimited) return [];
    const dropped: ItemStack[] = [];
    for (let i = 0; i < this.hotbar.length; i++) {
      if (this.hotbar[i]) {
        dropped.push(this.hotbar[i]!);
        this.hotbar[i] = null;
      }
    }
    for (let i = 0; i < this.backpack.length; i++) {
      if (this.backpack[i]) {
        dropped.push(this.backpack[i]!);
        this.backpack[i] = null;
      }
    }
    (Object.keys(this.armor) as ArmorSlot[]).forEach((slot) => {
      if (this.armor[slot]) {
        dropped.push(this.armor[slot]!);
        this.armor[slot] = null;
      }
    });
    this.emit();
    return dropped;
  }

  public findAnyFood(): ItemId | null {
    const sel = this.hotbar[this.selectedIdx];
    if (sel && ITEM_DEFS[sel.itemId].category === 'food') return sel.itemId;
    for (const arr of [this.hotbar, this.backpack]) {
      for (const s of arr) {
        if (s && s.count > 0 && ITEM_DEFS[s.itemId].category === 'food') return s.itemId;
      }
    }
    return null;
  }

  public serialize(): InventorySerialized {
    return {
      hotbar: this.hotbar.map((s) => (s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null)),
      backpack: this.backpack.map((s) => (s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null)),
      armor: {
        head: this.armor.head ? { ...this.armor.head } : null,
        chest: this.armor.chest ? { ...this.armor.chest } : null,
        legs: this.armor.legs ? { ...this.armor.legs } : null,
        feet: this.armor.feet ? { ...this.armor.feet } : null,
      },
      emeralds: this.emeralds,
      selectedIdx: this.selectedIdx,
    };
  }

  public deserialize(data: InventorySerialized): void {
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      this.hotbar[i] = data.hotbar?.[i] ?? null;
    }
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      this.backpack[i] = data.backpack?.[i] ?? null;
    }
    this.armor.head = data.armor?.head ?? null;
    this.armor.chest = data.armor?.chest ?? null;
    this.armor.legs = data.armor?.legs ?? null;
    this.armor.feet = data.armor?.feet ?? null;
    this.emeralds = data.emeralds ?? 0;
    this.selectedIdx = Math.max(0, Math.min(HOTBAR_SIZE - 1, data.selectedIdx ?? 0));
    this.emit();
  }
}
