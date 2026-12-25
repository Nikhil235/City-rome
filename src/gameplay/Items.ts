import { TILE_PX } from '../config';
import { BLOCK_INFO, BlockId } from '../world/blocks';

export type ItemId =
  | 'cobblestone'
  | 'mossy_cobble'
  | 'stone_brick'
  | 'oak_plank'
  | 'dark_oak_log'
  | 'plaster'
  | 'moss'
  | 'window_glass'
  | 'lantern_block'
  | 'gravel'
  | 'sand'
  | 'crafting_table'
  | 'furnace'
  | 'chest'
  | 'bed_block'
  | 'torch_block'
  | 'enchant_table'
  | 'sapling'
  | 'stick'
  | 'wheat'
  | 'wheat_seeds'
  | 'coal'
  | 'raw_iron'
  | 'iron_ingot'
  | 'raw_gold'
  | 'gold_ingot'
  | 'diamond'
  | 'leather'
  | 'wool'
  | 'raw_meat'
  | 'wood_pickaxe'
  | 'wood_axe'
  | 'wood_sword'
  | 'wood_hoe'
  | 'stone_pickaxe'
  | 'stone_axe'
  | 'stone_sword'
  | 'iron_pickaxe'
  | 'iron_axe'
  | 'iron_sword'
  | 'iron_hoe'
  | 'diamond_pickaxe'
  | 'diamond_axe'
  | 'diamond_sword'
  | 'shield'
  | 'adventure_trowel'
  | 'leather_chestplate'
  | 'iron_helmet'
  | 'iron_chestplate'
  | 'iron_leggings'
  | 'iron_boots'
  | 'diamond_helmet'
  | 'diamond_chestplate'
  | 'apple'
  | 'bread'
  | 'cooked_meat';

export type ItemCategory = 'block' | 'tool' | 'armor' | 'food' | 'material';
export type ToolKind = 'pickaxe' | 'axe' | 'sword' | 'hoe' | 'shield' | 'trowel';
export type ArmorSlot = 'head' | 'chest' | 'legs' | 'feet';

export interface ItemDef {
  id: ItemId;
  label: string;
  category: ItemCategory;
  blockId?: BlockId;
  stackMax?: number;
  foodRestore?: number;
  attackDamage?: number;
  miningSpeed?: number;
  toolKind?: ToolKind;
  toolTier?: number; // 1=wood, 2=stone, 3=iron, 4=diamond
  maxDurability?: number;
  armorSlot?: ArmorSlot;
  armorPoints?: number;
  canBreakInAdventure?: Array<'wood' | 'stone' | 'grass'>;
  canPlaceInAdventure?: boolean;
  hint?: string;
}

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  cobblestone: { id: 'cobblestone', label: 'Cobblestone', category: 'block', blockId: BlockId.COBBLESTONE },
  mossy_cobble: { id: 'mossy_cobble', label: 'Mossy Cobble', category: 'block', blockId: BlockId.MOSSY_COBBLE },
  stone_brick: { id: 'stone_brick', label: 'Stone Brick', category: 'block', blockId: BlockId.STONE_BRICK },
  oak_plank: { id: 'oak_plank', label: 'Oak Planks', category: 'block', blockId: BlockId.OAK_PLANK },
  dark_oak_log: { id: 'dark_oak_log', label: 'Dark Oak Log', category: 'block', blockId: BlockId.DARK_OAK_LOG },
  plaster: { id: 'plaster', label: 'Plaster Wall', category: 'block', blockId: BlockId.PLASTER },
  moss: { id: 'moss', label: 'Forest Moss', category: 'block', blockId: BlockId.MOSS },
  window_glass: { id: 'window_glass', label: 'Window Frame', category: 'block', blockId: BlockId.WINDOW_GLASS },
  lantern_block: {
    id: 'lantern_block',
    label: 'Lantern Block',
    category: 'block',
    blockId: BlockId.LANTERN_BLOCK,
    canPlaceInAdventure: true,
    hint: 'Bright light · Adventure OK',
  },
  gravel: { id: 'gravel', label: 'Gravel', category: 'block', blockId: BlockId.GRAVEL, hint: 'Affected by gravity' },
  sand: { id: 'sand', label: 'Sand', category: 'block', blockId: BlockId.SAND, hint: 'Affected by gravity' },
  crafting_table: {
    id: 'crafting_table',
    label: 'Crafting Table',
    category: 'block',
    blockId: BlockId.CRAFTING_TABLE,
    hint: 'E: Full 3×3 crafting',
  },
  furnace: {
    id: 'furnace',
    label: 'Furnace',
    category: 'block',
    blockId: BlockId.FURNACE,
    hint: 'E: Smelt ores & food',
  },
  chest: {
    id: 'chest',
    label: 'Chest',
    category: 'block',
    blockId: BlockId.CHEST,
    hint: 'E: 27-slot storage',
  },
  bed_block: {
    id: 'bed_block',
    label: 'Bed',
    category: 'block',
    blockId: BlockId.BED_BLOCK,
    hint: 'E: Sleep & set spawn',
  },
  torch_block: {
    id: 'torch_block',
    label: 'Torch',
    category: 'block',
    blockId: BlockId.TORCH_BLOCK,
    canPlaceInAdventure: true,
    hint: 'Lights caves · Stops spawns',
  },
  enchant_table: {
    id: 'enchant_table',
    label: 'Enchanting Table',
    category: 'block',
    blockId: BlockId.ENCHANT_TABLE,
    hint: 'E: Enchant gear with XP',
  },
  sapling: {
    id: 'sapling',
    label: 'Conifer Sapling',
    category: 'block',
    blockId: BlockId.SAPLING,
    hint: 'Plant on grass to grow tree',
  },
  stick: { id: 'stick', label: 'Stick', category: 'material', hint: 'Tools & torches' },
  wheat: { id: 'wheat', label: 'Wheat', category: 'material', hint: '3 wheat → Bread · Lures animals' },
  wheat_seeds: { id: 'wheat_seeds', label: 'Wheat Seeds', category: 'material', hint: 'RMB on farmland to plant' },
  coal: { id: 'coal', label: 'Coal', category: 'material', hint: 'Furnace fuel · Torches' },
  raw_iron: { id: 'raw_iron', label: 'Raw Iron', category: 'material', hint: 'Smelt in Furnace → Ingot' },
  iron_ingot: { id: 'iron_ingot', label: 'Iron Ingot', category: 'material', hint: 'Iron tools, armor & shield' },
  raw_gold: { id: 'raw_gold', label: 'Raw Gold', category: 'material', hint: 'Smelt in Furnace → Ingot' },
  gold_ingot: { id: 'gold_ingot', label: 'Gold Ingot', category: 'material' },
  diamond: { id: 'diamond', label: 'Diamond', category: 'material', hint: 'Top-tier tools & enchanting' },
  leather: { id: 'leather', label: 'Leather', category: 'material', hint: 'Armor & Enchanting Table' },
  wool: { id: 'wool', label: 'Wool', category: 'material', hint: 'Craft a Bed' },
  raw_meat: { id: 'raw_meat', label: 'Raw Meat', category: 'food', foodRestore: 3, hint: 'Smelt for +8 Cooked Meat' },

  // Tools & Combat
  wood_pickaxe: {
    id: 'wood_pickaxe', label: 'Wood Pickaxe', category: 'tool', toolKind: 'pickaxe', toolTier: 1, stackMax: 1,
    maxDurability: 59, attackDamage: 2, miningSpeed: 2.2, canBreakInAdventure: ['stone'], hint: 'Mines stone & coal',
  },
  wood_axe: {
    id: 'wood_axe', label: 'Wood Axe', category: 'tool', toolKind: 'axe', toolTier: 1, stackMax: 1,
    maxDurability: 59, attackDamage: 2, miningSpeed: 2.2, canBreakInAdventure: ['wood'], hint: 'Chops wood faster',
  },
  wood_sword: {
    id: 'wood_sword', label: 'Wood Sword', category: 'tool', toolKind: 'sword', toolTier: 1, stackMax: 1,
    maxDurability: 59, attackDamage: 4, miningSpeed: 1.0, hint: '4 attack dmg',
  },
  wood_hoe: {
    id: 'wood_hoe', label: 'Wood Hoe', category: 'tool', toolKind: 'hoe', toolTier: 1, stackMax: 1,
    maxDurability: 59, attackDamage: 1, miningSpeed: 1.0, hint: 'RMB grass/dirt → Farmland',
  },
  stone_pickaxe: {
    id: 'stone_pickaxe', label: 'Stone Pickaxe', category: 'tool', toolKind: 'pickaxe', toolTier: 2, stackMax: 1,
    maxDurability: 131, attackDamage: 3, miningSpeed: 3.8, canBreakInAdventure: ['stone'], hint: 'Mines iron ore',
  },
  stone_axe: {
    id: 'stone_axe', label: 'Stone Axe', category: 'tool', toolKind: 'axe', toolTier: 2, stackMax: 1,
    maxDurability: 131, attackDamage: 3, miningSpeed: 3.6, canBreakInAdventure: ['wood'], hint: 'Heavy chop',
  },
  stone_sword: {
    id: 'stone_sword', label: 'Stone Sword', category: 'tool', toolKind: 'sword', toolTier: 2, stackMax: 1,
    maxDurability: 131, attackDamage: 5, miningSpeed: 1.0, hint: '5 attack dmg',
  },
  iron_pickaxe: {
    id: 'iron_pickaxe', label: 'Iron Pickaxe', category: 'tool', toolKind: 'pickaxe', toolTier: 3, stackMax: 1,
    maxDurability: 250, attackDamage: 4, miningSpeed: 5.5, canBreakInAdventure: ['stone'], hint: 'Mines gold & diamond',
  },
  iron_axe: {
    id: 'iron_axe', label: 'Iron Axe', category: 'tool', toolKind: 'axe', toolTier: 3, stackMax: 1,
    maxDurability: 250, attackDamage: 5, miningSpeed: 5.0, canBreakInAdventure: ['wood'],
  },
  iron_sword: {
    id: 'iron_sword', label: 'Iron Sword', category: 'tool', toolKind: 'sword', toolTier: 3, stackMax: 1,
    maxDurability: 250, attackDamage: 6, miningSpeed: 1.0, hint: '6 attack dmg',
  },
  iron_hoe: {
    id: 'iron_hoe', label: 'Iron Hoe', category: 'tool', toolKind: 'hoe', toolTier: 3, stackMax: 1,
    maxDurability: 250, attackDamage: 1, miningSpeed: 1.0, hint: 'RMB grass/dirt → Farmland',
  },
  diamond_pickaxe: {
    id: 'diamond_pickaxe', label: 'Diamond Pickaxe', category: 'tool', toolKind: 'pickaxe', toolTier: 4, stackMax: 1,
    maxDurability: 1561, attackDamage: 5, miningSpeed: 8.0, canBreakInAdventure: ['stone'], hint: 'Blazing mining speed',
  },
  diamond_axe: {
    id: 'diamond_axe', label: 'Diamond Axe', category: 'tool', toolKind: 'axe', toolTier: 4, stackMax: 1,
    maxDurability: 1561, attackDamage: 6, miningSpeed: 7.5, canBreakInAdventure: ['wood'],
  },
  diamond_sword: {
    id: 'diamond_sword', label: 'Diamond Sword', category: 'tool', toolKind: 'sword', toolTier: 4, stackMax: 1,
    maxDurability: 1561, attackDamage: 8, miningSpeed: 1.0, hint: '8 attack dmg',
  },
  shield: {
    id: 'shield', label: 'Shield', category: 'tool', toolKind: 'shield', stackMax: 1,
    maxDurability: 336, attackDamage: 1, miningSpeed: 1.0, hint: 'Hold RMB to block 85% dmg',
  },
  adventure_trowel: {
    id: 'adventure_trowel', label: 'Adventure Trowel', category: 'tool', toolKind: 'trowel', stackMax: 1,
    maxDurability: 200, attackDamage: 1, miningSpeed: 1.0, canPlaceInAdventure: true, hint: 'Place blocks in Adventure',
  },

  // Armor
  leather_chestplate: {
    id: 'leather_chestplate', label: 'Leather Tunic', category: 'armor', stackMax: 1,
    maxDurability: 80, armorSlot: 'chest', armorPoints: 3, hint: '3 Armor (equip in I)',
  },
  iron_helmet: {
    id: 'iron_helmet', label: 'Iron Helmet', category: 'armor', stackMax: 1,
    maxDurability: 165, armorSlot: 'head', armorPoints: 2, hint: '2 Armor',
  },
  iron_chestplate: {
    id: 'iron_chestplate', label: 'Iron Chestplate', category: 'armor', stackMax: 1,
    maxDurability: 240, armorSlot: 'chest', armorPoints: 6, hint: '6 Armor',
  },
  iron_leggings: {
    id: 'iron_leggings', label: 'Iron Leggings', category: 'armor', stackMax: 1,
    maxDurability: 225, armorSlot: 'legs', armorPoints: 5, hint: '5 Armor',
  },
  iron_boots: {
    id: 'iron_boots', label: 'Iron Boots', category: 'armor', stackMax: 1,
    maxDurability: 195, armorSlot: 'feet', armorPoints: 2, hint: '2 Armor',
  },
  diamond_helmet: {
    id: 'diamond_helmet', label: 'Diamond Helmet', category: 'armor', stackMax: 1,
    maxDurability: 363, armorSlot: 'head', armorPoints: 3, hint: '3 Armor',
  },
  diamond_chestplate: {
    id: 'diamond_chestplate', label: 'Diamond Chestplate', category: 'armor', stackMax: 1,
    maxDurability: 528, armorSlot: 'chest', armorPoints: 8, hint: '8 Armor',
  },

  // Food
  apple: { id: 'apple', label: 'Apple', category: 'food', foodRestore: 4, hint: 'RMB or F: +4 Hunger' },
  bread: { id: 'bread', label: 'Bread', category: 'food', foodRestore: 6, hint: 'RMB or F: +6 Hunger' },
  cooked_meat: { id: 'cooked_meat', label: 'Cooked Meat', category: 'food', foodRestore: 8, hint: 'RMB or F: +8 Hunger' },
};

export const CREATIVE_HOTBAR_ITEMS: ItemId[] = [
  'stone_brick',
  'oak_plank',
  'crafting_table',
  'furnace',
  'chest',
  'bed_block',
  'torch_block',
  'enchant_table',
  'diamond_sword',
];

export interface RecipeDef {
  id: string;
  label: string;
  output: ItemId;
  outputCount: number;
  ingredients: Array<{ item: ItemId; count: number }>;
  handCraftable?: boolean;
  note?: string;
}

export const CRAFTING_RECIPES: RecipeDef[] = [
  // Basic 2x2 hand-craftable recipes
  { id: 'planks', label: 'Oak Planks', output: 'oak_plank', outputCount: 4, ingredients: [{ item: 'dark_oak_log', count: 1 }], handCraftable: true },
  { id: 'sticks', label: 'Sticks', output: 'stick', outputCount: 4, ingredients: [{ item: 'oak_plank', count: 2 }], handCraftable: true },
  { id: 'crafting_table', label: 'Crafting Table', output: 'crafting_table', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 4 }], handCraftable: true, note: '3×3 crafting' },
  { id: 'torch_coal', label: 'Torches (Coal)', output: 'torch_block', outputCount: 4, ingredients: [{ item: 'coal', count: 1 }, { item: 'stick', count: 1 }], handCraftable: true, note: 'Lights caves' },
  { id: 'torch_wood', label: 'Torches (Wood)', output: 'torch_block', outputCount: 2, ingredients: [{ item: 'oak_plank', count: 1 }, { item: 'stick', count: 1 }], handCraftable: true, note: 'Quick light' },

  // Functional stations
  { id: 'furnace', label: 'Furnace', output: 'furnace', outputCount: 1, ingredients: [{ item: 'cobblestone', count: 8 }], note: 'Smelt ores' },
  { id: 'chest', label: 'Chest', output: 'chest', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 8 }], note: '27-slot box' },
  { id: 'bed', label: 'Bed', output: 'bed_block', outputCount: 1, ingredients: [{ item: 'wool', count: 3 }, { item: 'oak_plank', count: 3 }], note: 'Skip night' },
  { id: 'enchant_table', label: 'Enchanting Table', output: 'enchant_table', outputCount: 1, ingredients: [{ item: 'stone_brick', count: 4 }, { item: 'diamond', count: 2 }, { item: 'leather', count: 1 }], note: 'XP enchants' },

  // Wood tools
  { id: 'wood_pickaxe', label: 'Wood Pickaxe', output: 'wood_pickaxe', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 3 }, { item: 'stick', count: 2 }], note: 'Tier 1' },
  { id: 'wood_axe', label: 'Wood Axe', output: 'wood_axe', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 3 }, { item: 'stick', count: 2 }] },
  { id: 'wood_sword', label: 'Wood Sword', output: 'wood_sword', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 2 }, { item: 'stick', count: 1 }], note: '4 dmg' },
  { id: 'wood_hoe', label: 'Wood Hoe', output: 'wood_hoe', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 2 }, { item: 'stick', count: 2 }], note: 'Till soil' },

  // Stone tools
  { id: 'stone_pickaxe', label: 'Stone Pickaxe', output: 'stone_pickaxe', outputCount: 1, ingredients: [{ item: 'cobblestone', count: 3 }, { item: 'stick', count: 2 }], note: 'Mines iron' },
  { id: 'stone_axe', label: 'Stone Axe', output: 'stone_axe', outputCount: 1, ingredients: [{ item: 'cobblestone', count: 3 }, { item: 'stick', count: 2 }] },
  { id: 'stone_sword', label: 'Stone Sword', output: 'stone_sword', outputCount: 1, ingredients: [{ item: 'cobblestone', count: 2 }, { item: 'stick', count: 1 }], note: '5 dmg' },

  // Iron tools & Shield
  { id: 'iron_pickaxe', label: 'Iron Pickaxe', output: 'iron_pickaxe', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 3 }, { item: 'stick', count: 2 }], note: 'Mines diamond' },
  { id: 'iron_axe', label: 'Iron Axe', output: 'iron_axe', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 3 }, { item: 'stick', count: 2 }] },
  { id: 'iron_sword', label: 'Iron Sword', output: 'iron_sword', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 2 }, { item: 'stick', count: 1 }], note: '6 dmg' },
  { id: 'iron_hoe', label: 'Iron Hoe', output: 'iron_hoe', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 2 }, { item: 'stick', count: 2 }] },
  { id: 'shield', label: 'Shield', output: 'shield', outputCount: 1, ingredients: [{ item: 'oak_plank', count: 6 }, { item: 'iron_ingot', count: 1 }], note: 'Block arrows' },

  // Diamond tools
  { id: 'diamond_pickaxe', label: 'Diamond Pickaxe', output: 'diamond_pickaxe', outputCount: 1, ingredients: [{ item: 'diamond', count: 3 }, { item: 'stick', count: 2 }], note: 'Tier 4' },
  { id: 'diamond_axe', label: 'Diamond Axe', output: 'diamond_axe', outputCount: 1, ingredients: [{ item: 'diamond', count: 3 }, { item: 'stick', count: 2 }] },
  { id: 'diamond_sword', label: 'Diamond Sword', output: 'diamond_sword', outputCount: 1, ingredients: [{ item: 'diamond', count: 2 }, { item: 'stick', count: 1 }], note: '8 dmg' },

  // Armor
  { id: 'leather_chest', label: 'Leather Tunic', output: 'leather_chestplate', outputCount: 1, ingredients: [{ item: 'leather', count: 8 }], note: '3 Armor' },
  { id: 'iron_helmet', label: 'Iron Helmet', output: 'iron_helmet', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 5 }], note: '2 Armor' },
  { id: 'iron_chest', label: 'Iron Chestplate', output: 'iron_chestplate', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 8 }], note: '6 Armor' },
  { id: 'iron_legs', label: 'Iron Leggings', output: 'iron_leggings', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 7 }], note: '5 Armor' },
  { id: 'iron_boots', label: 'Iron Boots', output: 'iron_boots', outputCount: 1, ingredients: [{ item: 'iron_ingot', count: 4 }], note: '2 Armor' },
  { id: 'diamond_helmet', label: 'Diamond Helmet', output: 'diamond_helmet', outputCount: 1, ingredients: [{ item: 'diamond', count: 5 }], note: '3 Armor' },
  { id: 'diamond_chest', label: 'Diamond Chestplate', output: 'diamond_chestplate', outputCount: 1, ingredients: [{ item: 'diamond', count: 8 }], note: '8 Armor' },

  // Food & Utility
  { id: 'bread', label: 'Bread', output: 'bread', outputCount: 1, ingredients: [{ item: 'wheat', count: 3 }], note: '+6 Hunger' },
  { id: 'stone_brick', label: 'Stone Brick', output: 'stone_brick', outputCount: 4, ingredients: [{ item: 'cobblestone', count: 4 }], handCraftable: true },
  { id: 'lantern_block', label: 'Lantern Block', output: 'lantern_block', outputCount: 2, ingredients: [{ item: 'oak_plank', count: 1 }, { item: 'stick', count: 1 }], note: 'Adventure OK' },
  { id: 'adventure_trowel', label: 'Adventure Trowel', output: 'adventure_trowel', outputCount: 1, ingredients: [{ item: 'cobblestone', count: 2 }, { item: 'stick', count: 1 }], note: 'Place in Adv.' },
];

export const SMELTING_RECIPES: Partial<Record<ItemId, { output: ItemId; xp: number }>> = {
  raw_iron: { output: 'iron_ingot', xp: 4 },
  raw_gold: { output: 'gold_ingot', xp: 6 },
  raw_meat: { output: 'cooked_meat', xp: 2 },
  cobblestone: { output: 'stone_brick', xp: 1 },
  gravel: { output: 'cobblestone', xp: 1 },
};

export const FUEL_VALUES: Partial<Record<ItemId, number>> = {
  coal: 80,
  dark_oak_log: 20,
  oak_plank: 15,
  stick: 6,
};

export const BLOCK_TO_ITEM_MAP: Partial<Record<BlockId, ItemId>> = {
  [BlockId.GRASS]: 'moss',
  [BlockId.DIRT]: 'moss',
  [BlockId.PATH_DIRT]: 'moss',
  [BlockId.FARMLAND]: 'moss',
  [BlockId.MOSS]: 'moss',
  [BlockId.SAND]: 'sand',
  [BlockId.GRAVEL]: 'gravel',
  [BlockId.STONE]: 'cobblestone',
  [BlockId.COBBLESTONE]: 'cobblestone',
  [BlockId.CHIMNEY_STONE]: 'cobblestone',
  [BlockId.MOSSY_COBBLE]: 'mossy_cobble',
  [BlockId.STONE_BRICK]: 'stone_brick',
  [BlockId.OAK_PLANK]: 'oak_plank',
  [BlockId.DARK_OAK_PLANK]: 'oak_plank',
  [BlockId.WOOD_FENCE]: 'oak_plank',
  [BlockId.DARK_OAK_LOG]: 'dark_oak_log',
  [BlockId.CONIFER_TRUNK]: 'dark_oak_log',
  [BlockId.ROOF_SLATE]: 'dark_oak_log',
  [BlockId.MOSSY_ROOF]: 'dark_oak_log',
  [BlockId.PLASTER]: 'plaster',
  [BlockId.WINDOW_GLASS]: 'window_glass',
  [BlockId.LANTERN_BLOCK]: 'lantern_block',
  [BlockId.WHEAT_CROP]: 'wheat',
  [BlockId.WHEAT_STAGE_0]: 'wheat_seeds',
  [BlockId.WHEAT_STAGE_1]: 'wheat_seeds',
  [BlockId.COAL_ORE]: 'coal',
  [BlockId.IRON_ORE]: 'raw_iron',
  [BlockId.GOLD_ORE]: 'raw_gold',
  [BlockId.DIAMOND_ORE]: 'diamond',
  [BlockId.CRAFTING_TABLE]: 'crafting_table',
  [BlockId.FURNACE]: 'furnace',
  [BlockId.CHEST]: 'chest',
  [BlockId.BED_BLOCK]: 'bed_block',
  [BlockId.TORCH_BLOCK]: 'torch_block',
  [BlockId.SAPLING]: 'sapling',
  [BlockId.ENCHANT_TABLE]: 'enchant_table',
  [BlockId.ASPHALT]: 'cobblestone',
  [BlockId.ROAD_STRIPE]: 'cobblestone',
  [BlockId.SIDEWALK]: 'cobblestone',
  [BlockId.CONCRETE_MODERN]: 'plaster',
  [BlockId.GLASS_CURTAIN]: 'window_glass',
  [BlockId.NEON_PINK]: 'lantern_block',
  [BlockId.NEON_CYAN]: 'lantern_block',
  [BlockId.BRICK_URBAN]: 'stone_brick',
};

export function blockIdToDropItem(block: BlockId): ItemId | null {
  return BLOCK_TO_ITEM_MAP[block] ?? null;
}

export function getBlockRequiredTier(block: BlockId): number {
  if (block === BlockId.DIAMOND_ORE || block === BlockId.GOLD_ORE) return 3; // iron+
  if (block === BlockId.IRON_ORE) return 2; // stone+
  if (
    block === BlockId.COAL_ORE ||
    block === BlockId.STONE ||
    block === BlockId.COBBLESTONE ||
    block === BlockId.MOSSY_COBBLE ||
    block === BlockId.STONE_BRICK ||
    block === BlockId.FURNACE ||
    block === BlockId.ENCHANT_TABLE
  ) {
    return 1; // wood+
  }
  return 0;
}

export function getBlockXpDrop(block: BlockId): number {
  if (block === BlockId.DIAMOND_ORE) return 10;
  if (block === BlockId.GOLD_ORE) return 6;
  if (block === BlockId.IRON_ORE) return 4;
  if (block === BlockId.COAL_ORE) return 3;
  return 0;
}

function drawPx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export function drawItemIcon(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId | null,
  atlasCanvas: HTMLCanvasElement | null,
): void {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.clearRect(0, 0, cw, ch);
  if (!itemId) return;

  ctx.imageSmoothingEnabled = false;
  const def = ITEM_DEFS[itemId];

  if (def.category === 'block' && def.blockId !== undefined && atlasCanvas) {
    const info = BLOCK_INFO[def.blockId];
    if (info) {
      ctx.drawImage(
        atlasCanvas,
        info.side.tx * TILE_PX,
        info.side.ty * TILE_PX,
        TILE_PX,
        TILE_PX,
        0,
        0,
        cw,
        ch,
      );
      return;
    }
  }

  ctx.save();
  ctx.scale(cw / 16, ch / 16);

  const drawTool = (kind: 'pickaxe' | 'axe' | 'sword' | 'hoe', head: string, hi: string) => {
    drawPx(ctx, 3, 11, 2, 2, '#69441f');
    drawPx(ctx, 5, 9, 2, 2, '#825629');
    drawPx(ctx, 7, 7, 2, 2, '#825629');
    if (kind === 'pickaxe') {
      drawPx(ctx, 9, 5, 2, 2, '#9e6c38');
      drawPx(ctx, 5, 2, 6, 2, head);
      drawPx(ctx, 11, 4, 2, 6, head);
      drawPx(ctx, 10, 3, 2, 2, hi);
    } else if (kind === 'axe') {
      drawPx(ctx, 9, 5, 2, 2, '#9e6c38');
      drawPx(ctx, 6, 2, 6, 4, head);
      drawPx(ctx, 5, 3, 2, 4, hi);
      drawPx(ctx, 8, 6, 3, 2, head);
    } else if (kind === 'hoe') {
      drawPx(ctx, 9, 5, 2, 2, '#9e6c38');
      drawPx(ctx, 6, 2, 6, 2, head);
      drawPx(ctx, 11, 3, 2, 2, hi);
    } else {
      drawPx(ctx, 4, 8, 5, 1, '#5a3a1b');
      drawPx(ctx, 6, 9, 1, 3, '#5a3a1b');
      drawPx(ctx, 6, 7, 2, 2, head);
      drawPx(ctx, 8, 5, 2, 2, head);
      drawPx(ctx, 10, 3, 2, 2, hi);
      drawPx(ctx, 12, 1, 2, 2, hi);
    }
  };

  switch (itemId) {
    case 'stick':
      drawPx(ctx, 11, 2, 2, 2, '#9e6f3d');
      drawPx(ctx, 9, 4, 2, 2, '#8b5e30');
      drawPx(ctx, 7, 6, 2, 2, '#9e6f3d');
      drawPx(ctx, 5, 8, 2, 2, '#7d5227');
      drawPx(ctx, 3, 10, 2, 2, '#69441f');
      break;
    case 'wheat':
      drawPx(ctx, 4, 11, 2, 3, '#7b8c38');
      drawPx(ctx, 6, 7, 2, 5, '#c9a93d');
      drawPx(ctx, 8, 3, 2, 6, '#e5c852');
      drawPx(ctx, 10, 5, 2, 6, '#d9b543');
      break;
    case 'wheat_seeds':
      drawPx(ctx, 4, 9, 2, 3, '#6da842');
      drawPx(ctx, 8, 5, 2, 3, '#84bd4f');
      drawPx(ctx, 10, 10, 2, 3, '#588c32');
      drawPx(ctx, 6, 11, 2, 2, '#a3c95b');
      break;
    case 'coal':
      drawPx(ctx, 4, 4, 8, 8, '#282a2e');
      drawPx(ctx, 5, 3, 6, 2, '#3d4147');
      drawPx(ctx, 6, 6, 2, 2, '#535861');
      break;
    case 'raw_iron':
      drawPx(ctx, 4, 5, 8, 7, '#a88468');
      drawPx(ctx, 5, 3, 6, 4, '#d9b396');
      drawPx(ctx, 7, 7, 4, 3, '#e8cab2');
      break;
    case 'iron_ingot':
      drawPx(ctx, 3, 6, 10, 5, '#b8bfc7');
      drawPx(ctx, 4, 5, 8, 2, '#e2e8ee');
      drawPx(ctx, 4, 10, 8, 2, '#7d858e');
      break;
    case 'raw_gold':
      drawPx(ctx, 4, 5, 8, 7, '#c29827');
      drawPx(ctx, 5, 3, 6, 4, '#f0cc54');
      drawPx(ctx, 7, 7, 4, 3, '#ffe484');
      break;
    case 'gold_ingot':
      drawPx(ctx, 3, 6, 10, 5, '#deb033');
      drawPx(ctx, 4, 5, 8, 2, '#fae078');
      drawPx(ctx, 4, 10, 8, 2, '#9e7518');
      break;
    case 'diamond':
      drawPx(ctx, 6, 2, 4, 2, '#a8f8fc');
      drawPx(ctx, 4, 4, 8, 4, '#3fd1db');
      drawPx(ctx, 5, 8, 6, 3, '#2aa8b8');
      drawPx(ctx, 6, 11, 4, 2, '#1e8699');
      drawPx(ctx, 6, 5, 2, 2, '#d8ffff');
      break;
    case 'leather':
      drawPx(ctx, 3, 4, 10, 8, '#8f5228');
      drawPx(ctx, 4, 5, 8, 6, '#b06a38');
      break;
    case 'wool':
      drawPx(ctx, 3, 3, 10, 10, '#e8e4da');
      drawPx(ctx, 4, 4, 8, 8, '#f7f5f0');
      drawPx(ctx, 5, 9, 6, 2, '#d1ccc0');
      break;
    case 'raw_meat':
      drawPx(ctx, 3, 6, 9, 6, '#b84040');
      drawPx(ctx, 4, 4, 8, 4, '#d96262');
      drawPx(ctx, 10, 9, 4, 3, '#f0e8d8');
      break;
    case 'wood_pickaxe': drawTool('pickaxe', '#b88346', '#d6a465'); break;
    case 'wood_axe': drawTool('axe', '#b88346', '#d6a465'); break;
    case 'wood_sword': drawTool('sword', '#c68f51', '#dfb074'); break;
    case 'wood_hoe': drawTool('hoe', '#b88346', '#d6a465'); break;
    case 'stone_pickaxe': drawTool('pickaxe', '#9aa3ad', '#c6ced6'); break;
    case 'stone_axe': drawTool('axe', '#9aa3ad', '#c6ced6'); break;
    case 'stone_sword': drawTool('sword', '#b3bcc6', '#dce3ec'); break;
    case 'iron_pickaxe': drawTool('pickaxe', '#cbd2d9', '#f0f4f8'); break;
    case 'iron_axe': drawTool('axe', '#cbd2d9', '#f0f4f8'); break;
    case 'iron_sword': drawTool('sword', '#d5dce3', '#ffffff'); break;
    case 'iron_hoe': drawTool('hoe', '#cbd2d9', '#f0f4f8'); break;
    case 'diamond_pickaxe': drawTool('pickaxe', '#3cd0db', '#a8fcff'); break;
    case 'diamond_axe': drawTool('axe', '#3cd0db', '#a8fcff'); break;
    case 'diamond_sword': drawTool('sword', '#4ee0eb', '#c8ffff'); break;
    case 'shield':
      drawPx(ctx, 3, 2, 10, 12, '#8c5a2c');
      drawPx(ctx, 4, 3, 8, 10, '#b57b43');
      drawPx(ctx, 2, 2, 12, 2, '#9aa3ad');
      drawPx(ctx, 2, 12, 12, 2, '#7c858e');
      drawPx(ctx, 7, 5, 2, 6, '#cfd6de');
      break;
    case 'adventure_trowel':
      drawPx(ctx, 2, 12, 3, 2, '#6d4723');
      drawPx(ctx, 5, 10, 2, 2, '#a3adb8');
      drawPx(ctx, 7, 7, 4, 4, '#d9b54e');
      drawPx(ctx, 9, 4, 4, 4, '#f0d06f');
      break;
    case 'leather_chestplate':
      drawPx(ctx, 3, 3, 10, 10, '#96562b');
      drawPx(ctx, 6, 3, 4, 3, '#3b2010');
      break;
    case 'iron_helmet':
    case 'diamond_helmet': {
      const c = itemId === 'diamond_helmet' ? '#40d6e0' : '#cfd6de';
      drawPx(ctx, 3, 4, 10, 8, c);
      drawPx(ctx, 5, 7, 6, 5, '#1f2326');
      break;
    }
    case 'iron_chestplate':
    case 'diamond_chestplate': {
      const c = itemId === 'diamond_chestplate' ? '#40d6e0' : '#cfd6de';
      drawPx(ctx, 2, 3, 12, 10, c);
      drawPx(ctx, 6, 3, 4, 3, '#22262a');
      break;
    }
    case 'iron_leggings':
      drawPx(ctx, 4, 3, 8, 4, '#cfd6de');
      drawPx(ctx, 4, 7, 3, 7, '#b5bdc7');
      drawPx(ctx, 9, 7, 3, 7, '#b5bdc7');
      break;
    case 'iron_boots':
      drawPx(ctx, 3, 8, 4, 5, '#cfd6de');
      drawPx(ctx, 9, 8, 4, 5, '#cfd6de');
      break;
    case 'apple':
      drawPx(ctx, 7, 1, 2, 3, '#6e4720');
      drawPx(ctx, 9, 2, 3, 2, '#52a33a');
      drawPx(ctx, 4, 4, 8, 9, '#d63329');
      drawPx(ctx, 3, 5, 10, 7, '#c42b22');
      drawPx(ctx, 5, 5, 2, 3, '#f27870');
      break;
    case 'bread':
      drawPx(ctx, 2, 6, 12, 6, '#c78c3a');
      drawPx(ctx, 3, 5, 10, 2, '#dda54f');
      drawPx(ctx, 3, 11, 10, 2, '#966323');
      break;
    case 'cooked_meat':
      drawPx(ctx, 3, 6, 9, 6, '#874824');
      drawPx(ctx, 4, 4, 8, 4, '#a65c30');
      drawPx(ctx, 10, 9, 4, 3, '#e8e0cf');
      break;
  }

  ctx.restore();
}
