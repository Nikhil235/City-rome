import * as THREE from 'three';
import { ATLAS_GRID, TILE_PX } from '../config';
import { TILES, type TileCoord } from './blocks';
import { mulberry32 } from './noise';

type RGB = [number, number, number];

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbStr(c: RGB, alpha = 1): string {
  if (alpha < 1) return `rgba(${clamp255(c[0])},${clamp255(c[1])},${clamp255(c[2])},${alpha})`;
  return `rgb(${clamp255(c[0])},${clamp255(c[1])},${clamp255(c[2])})`;
}

function vary(base: RGB, delta: number): RGB {
  return [base[0] + delta, base[1] + delta, base[2] + delta];
}

function putTilePixel(
  ctx: CanvasRenderingContext2D,
  tile: TileCoord,
  px: number,
  py: number,
  color: RGB,
  alpha = 1,
): void {
  ctx.fillStyle = rgbStr(color, alpha);
  ctx.fillRect(tile.tx * TILE_PX + px, tile.ty * TILE_PX + py, 1, 1);
}

function fillNoiseTile(
  ctx: CanvasRenderingContext2D,
  tile: TileCoord,
  palette: RGB[],
  rand: () => number,
  jitter = 10,
): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const base = palette[Math.floor(rand() * palette.length)];
      const j = (rand() - 0.5) * jitter * 2;
      putTilePixel(ctx, tile, x, y, vary(base, j));
    }
  }
}

export function createTextureAtlas(): THREE.CanvasTexture {
  const size = ATLAS_GRID * TILE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const rand = mulberry32(9001);

  // 1. GRASS TOP (warm mossy olive-green like reference)
  fillNoiseTile(
    ctx,
    TILES.GRASS_TOP,
    [
      [96, 128, 52],
      [108, 138, 58],
      [86, 114, 46],
      [120, 148, 62],
    ],
    rand,
    8,
  );

  // 2. GRASS SIDE
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const edge = 3 + Math.floor(rand() * 2) + (x % 3 === 0 ? 1 : 0);
      if (y < edge) {
        const g: RGB = y === 0 ? [116, 146, 60] : [88, 118, 46];
        putTilePixel(ctx, TILES.GRASS_SIDE, x, y, vary(g, (rand() - 0.5) * 14));
      } else {
        const d: RGB = rand() > 0.25 ? [110, 78, 50] : [92, 64, 42];
        putTilePixel(ctx, TILES.GRASS_SIDE, x, y, vary(d, (rand() - 0.5) * 14));
      }
    }
  }

  // 3. DIRT
  fillNoiseTile(
    ctx,
    TILES.DIRT,
    [
      [108, 76, 48],
      [96, 66, 42],
      [122, 86, 56],
      [88, 60, 38],
    ],
    rand,
    9,
  );

  // 4. STONE
  fillNoiseTile(
    ctx,
    TILES.STONE,
    [
      [126, 128, 126],
      [114, 116, 114],
      [138, 140, 136],
      [104, 106, 105],
    ],
    rand,
    8,
  );

  // 5. COBBLESTONE (weathered warm grey medieval cobbles)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = Math.floor(y / 4);
      const offset = (row % 2) * 3;
      const bx = (x + offset) % 6;
      const by = y % 4;
      const isMortar = bx === 0 || by === 0;
      if (isMortar) {
        putTilePixel(ctx, TILES.COBBLESTONE, x, y, vary([82, 82, 78], (rand() - 0.5) * 10));
      } else {
        const tone = 118 + Math.floor(((row * 7 + Math.floor((x + offset) / 6) * 13) % 5) * 7);
        putTilePixel(
          ctx,
          TILES.COBBLESTONE,
          x,
          y,
          vary([tone, tone - 2, tone - 6], (rand() - 0.5) * 10),
        );
      }
    }
  }

  // 6. MOSSY COBBLE
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = Math.floor(y / 4);
      const offset = (row % 2) * 3;
      const bx = (x + offset) % 6;
      const by = y % 4;
      const isMortar = bx === 0 || by === 0;
      if (isMortar && rand() > 0.35) {
        putTilePixel(ctx, TILES.MOSSY_COBBLE, x, y, vary([78, 108, 44], (rand() - 0.5) * 14));
      } else if (rand() > 0.82) {
        putTilePixel(ctx, TILES.MOSSY_COBBLE, x, y, vary([92, 122, 50], (rand() - 0.5) * 12));
      } else if (isMortar) {
        putTilePixel(ctx, TILES.MOSSY_COBBLE, x, y, vary([78, 78, 74], (rand() - 0.5) * 10));
      } else {
        const tone = 114 + Math.floor(rand() * 24);
        putTilePixel(ctx, TILES.MOSSY_COBBLE, x, y, [tone, tone - 2, tone - 5]);
      }
    }
  }

  // 7. STONE BRICK
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = Math.floor(y / 8);
      const offset = row * 4;
      const mortar = y % 8 === 0 || (x + offset) % 8 === 0;
      if (mortar) {
        putTilePixel(ctx, TILES.STONE_BRICK, x, y, vary([86, 86, 84], (rand() - 0.5) * 8));
      } else {
        const hi = y % 8 === 1 || (x + offset) % 8 === 1 ? 10 : 0;
        const sh = y % 8 === 7 ? -10 : 0;
        const base = 132 + hi + sh + (rand() - 0.5) * 10;
        putTilePixel(ctx, TILES.STONE_BRICK, x, y, [base, base - 1, base - 4]);
      }
    }
  }

  // 8. SAND / PEBBLES (riverbed)
  fillNoiseTile(
    ctx,
    TILES.SAND,
    [
      [158, 142, 108],
      [142, 128, 98],
      [172, 154, 118],
      [126, 116, 94],
    ],
    rand,
    10,
  );

  // 9. DARK OAK LOG SIDE (warm sunlit cedar-brown so beams read clearly!)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const ridge = x % 3 === 0 ? -12 : x % 3 === 1 ? 8 : 0;
      const base: RGB = [116 + ridge, 78 + ridge * 0.7, 46 + ridge * 0.5];
      putTilePixel(ctx, TILES.DARK_OAK_LOG_SIDE, x, y, vary(base, (rand() - 0.5) * 10));
    }
  }

  // 10. DARK OAK LOG TOP (warm wood rings like reference)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      const d = Math.max(dx, dy);
      if (d > 6.5) {
        putTilePixel(ctx, TILES.DARK_OAK_LOG_TOP, x, y, vary([98, 64, 38], (rand() - 0.5) * 8));
      } else {
        const ring = Math.floor(d) % 2 === 0 ? 14 : -6;
        putTilePixel(
          ctx,
          TILES.DARK_OAK_LOG_TOP,
          x,
          y,
          vary([152 + ring, 108 + ring * 0.7, 68 + ring * 0.5], (rand() - 0.5) * 8),
        );
      }
    }
  }

  // 11. DARK OAK PLANK (rich chestnut timber)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const seam = y % 4 === 0 || (x + Math.floor(y / 4) * 7) % 16 === 0;
      if (seam) {
        putTilePixel(ctx, TILES.DARK_OAK_PLANK, x, y, vary([84, 54, 32], (rand() - 0.5) * 6));
      } else {
        const grain = (x + y * 3) % 5 === 0 ? -8 : 6;
        putTilePixel(
          ctx,
          TILES.DARK_OAK_PLANK,
          x,
          y,
          vary([134 + grain, 88 + grain * 0.65, 52 + grain * 0.45], (rand() - 0.5) * 8),
        );
      }
    }
  }

  // 12. OAK PLANK (warmer honey-brown interior floors & bridges)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const seam = y % 4 === 0 || (x + Math.floor(y / 4) * 5) % 12 === 0;
      if (seam) {
        putTilePixel(ctx, TILES.OAK_PLANK, x, y, vary([96, 66, 38], (rand() - 0.5) * 6));
      } else {
        const grain = (x * 2 + y) % 4 === 0 ? -6 : 5;
        putTilePixel(
          ctx,
          TILES.OAK_PLANK,
          x,
          y,
          vary([152 + grain, 108 + grain * 0.7, 64 + grain * 0.5], (rand() - 0.5) * 9),
        );
      }
    }
  }

  // 13. PLASTER (warm off-white stone/stucco walls)
  fillNoiseTile(
    ctx,
    TILES.PLASTER,
    [
      [212, 200, 178],
      [204, 192, 170],
      [220, 208, 186],
      [194, 182, 162],
    ],
    rand,
    6,
  );

  // 14. MOSS (rich lush moss for roofs and cliff ledges)
  fillNoiseTile(
    ctx,
    TILES.MOSS,
    [
      [82, 120, 42],
      [96, 134, 48],
      [68, 104, 34],
      [112, 148, 56],
    ],
    rand,
    10,
  );

  // 15. MOSSY ROOF (warm timber shingles blended with moss patches)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const mossPatch = Math.sin(x * 0.65) + Math.cos(y * 0.55) > 0.9 || (y < 3 && rand() > 0.55);
      if (mossPatch) {
        putTilePixel(ctx, TILES.MOSSY_ROOF, x, y, vary([96, 134, 48], (rand() - 0.5) * 14));
      } else {
        const shingle = y % 4 === 0 ? -14 : 4;
        putTilePixel(
          ctx,
          TILES.MOSSY_ROOF,
          x,
          y,
          vary([128 + shingle, 82 + shingle * 0.7, 46 + shingle * 0.5], (rand() - 0.5) * 10),
        );
      }
    }
  }

  // 16. ROOF SLATE / WARM SHINGLES (matching medieval brown roofs in Images 2-4)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = Math.floor(y / 4);
      const mortar = y % 4 === 0 || (x + row * 3) % 6 === 0;
      if (mortar) {
        putTilePixel(ctx, TILES.ROOF_SLATE, x, y, vary([88, 56, 34], (rand() - 0.5) * 8));
      } else {
        putTilePixel(ctx, TILES.ROOF_SLATE, x, y, vary([146, 94, 54], (rand() - 0.5) * 12));
      }
    }
  }

  // 17. WINDOW GLASS (crisp white-framed mullioned window with semi-transparent panes!)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const outerFrame = x <= 1 || x >= 14 || y <= 1 || y >= 14;
      const crossBar = x === 7 || x === 8 || y === 7 || y === 8;
      if (outerFrame) {
        putTilePixel(ctx, TILES.WINDOW_GLASS, x, y, vary([236, 234, 228], (rand() - 0.5) * 8));
      } else if (crossBar) {
        putTilePixel(ctx, TILES.WINDOW_GLASS, x, y, vary([226, 222, 214], (rand() - 0.5) * 8));
      } else {
        const glint = (x + y === 6 || x + y === 7 || x + y === 17) ? 1 : 0;
        if (glint) {
          putTilePixel(ctx, TILES.WINDOW_GLASS, x, y, [215, 236, 248], 0.85);
        } else {
          putTilePixel(ctx, TILES.WINDOW_GLASS, x, y, [88, 128, 152], 0.42);
        }
      }
    }
  }

  // 18. WATER
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const wave = Math.sin((x + y * 0.6) * 0.85) * 14 + Math.cos((y - x * 0.4) * 0.7) * 10;
      putTilePixel(
        ctx,
        TILES.WATER,
        x,
        y,
        [54 + wave * 0.6, 138 + wave, 186 + wave * 0.9],
        1.0,
      );
    }
  }

  // 19. PATH DIRT (cobble/dirt blend for village roads)
  fillNoiseTile(
    ctx,
    TILES.PATH_DIRT,
    [
      [142, 114, 78],
      [130, 104, 70],
      [154, 126, 88],
      [122, 112, 92],
    ],
    rand,
    10,
  );

  // 20. CHIMNEY STONE
  fillNoiseTile(
    ctx,
    TILES.CHIMNEY_STONE,
    [
      [96, 94, 92],
      [82, 80, 78],
      [112, 108, 104],
    ],
    rand,
    9,
  );

  // 21. LANTERN (warm amber glowing lantern face)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const frame = x <= 2 || x >= 13 || y <= 2 || y >= 13;
      if (frame) {
        putTilePixel(ctx, TILES.LANTERN, x, y, [52, 48, 46]);
      } else {
        const dist = Math.hypot(x - 7.5, y - 7.5);
        const core = Math.max(0, 1 - dist / 6);
        putTilePixel(
          ctx,
          TILES.LANTERN,
          x,
          y,
          [255, 195 + core * 55, 85 + core * 110],
        );
      }
    }
  }

  // 22. CONIFER TRUNK (deep reddish-brown giant redwood/spruce bark)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const groove = x % 4 === 0 ? -14 : x % 4 === 2 ? 7 : 0;
      putTilePixel(
        ctx,
        TILES.CONIFER_TRUNK,
        x,
        y,
        vary([68 + groove, 42 + groove * 0.7, 26 + groove * 0.5], (rand() - 0.5) * 9),
      );
    }
  }

  // 23. CONIFER LEAVES (deep dark forest pine needles)
  fillNoiseTile(
    ctx,
    TILES.CONIFER_LEAVES,
    [
      [34, 62, 34],
      [44, 76, 40],
      [26, 50, 28],
      [54, 88, 46],
    ],
    rand,
    8,
  );

  // 24. BELL GOLD (warm bronze/gold)
  fillNoiseTile(
    ctx,
    TILES.BELL_GOLD,
    [
      [208, 162, 58],
      [186, 138, 44],
      [226, 184, 78],
      [164, 118, 38],
    ],
    rand,
    8,
  );

  // 25. DOOR BOTTOM
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x <= 1 || x >= 14 || y >= 14 || y <= 0;
      const panel = x >= 4 && x <= 11 && y >= 3 && y <= 11;
      const handle = x === 12 && y === 1;
      if (handle) {
        putTilePixel(ctx, TILES.DOOR_BOTTOM, x, y, [206, 174, 82]);
      } else if (border) {
        putTilePixel(ctx, TILES.DOOR_BOTTOM, x, y, vary([64, 40, 22], (rand() - 0.5) * 6));
      } else if (panel) {
        putTilePixel(ctx, TILES.DOOR_BOTTOM, x, y, vary([94, 60, 34], (rand() - 0.5) * 8));
      } else {
        putTilePixel(ctx, TILES.DOOR_BOTTOM, x, y, vary([118, 76, 44], (rand() - 0.5) * 8));
      }
    }
  }

  // 26. DOOR TOP (upper wooden door with small pane window)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x <= 1 || x >= 14 || y <= 1 || y >= 15;
      const pane = x >= 4 && x <= 11 && y >= 3 && y <= 8 && x !== 7 && x !== 8 && y !== 5;
      const bar = x >= 4 && x <= 11 && y >= 3 && y <= 8 && (x === 7 || x === 8 || y === 5);
      if (pane) {
        putTilePixel(ctx, TILES.DOOR_TOP, x, y, [110, 146, 168]);
      } else if (bar) {
        putTilePixel(ctx, TILES.DOOR_TOP, x, y, [222, 218, 206]);
      } else if (border) {
        putTilePixel(ctx, TILES.DOOR_TOP, x, y, vary([64, 40, 22], (rand() - 0.5) * 6));
      } else {
        putTilePixel(ctx, TILES.DOOR_TOP, x, y, vary([116, 74, 42], (rand() - 0.5) * 8));
      }
    }
  }

  // 27. WHEAT CROP (golden terraced farm fields)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = x % 3 === 0 ? 1 : 0;
      const tip = y < 5 ? 18 : y > 12 ? -18 : 0;
      const base: RGB = row
        ? [226 + tip, 192 + tip * 0.8, 86 + tip * 0.4]
        : [194 + tip, 156 + tip * 0.8, 62 + tip * 0.4];
      putTilePixel(ctx, TILES.WHEAT_CROP, x, y, vary(base, (rand() - 0.5) * 10));
    }
  }

  // 28. CLOCK FACE (Town Hall clocktower face)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.hypot(dx, dy);
      if (d > 7.2) {
        putTilePixel(ctx, TILES.CLOCK_FACE, x, y, [118, 120, 118]);
      } else if (d > 6.1) {
        putTilePixel(ctx, TILES.CLOCK_FACE, x, y, [168, 128, 52]);
      } else if (
        (x === 7 || x === 8) && y >= 3 && y <= 8 ||
        y === 7 && x >= 7 && x <= 11
      ) {
        putTilePixel(ctx, TILES.CLOCK_FACE, x, y, [32, 28, 24]);
      } else if ((x === 7 && (y === 2 || y === 13)) || (y === 7 && (x === 2 || x === 13))) {
        putTilePixel(ctx, TILES.CLOCK_FACE, x, y, [52, 46, 40]);
      } else {
        putTilePixel(ctx, TILES.CLOCK_FACE, x, y, vary([242, 234, 214], (rand() - 0.5) * 6));
      }
    }
  }

  // 29. BANNER RED & 30. BANNER BLUE
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const trim = x === 0 || x === 15 || x === 7 || x === 8 || y === 0;
      const gold = y === 14 || (x >= 6 && x <= 9 && y >= 5 && y <= 9);
      putTilePixel(
        ctx,
        TILES.BANNER_RED,
        x,
        y,
        gold ? [232, 192, 78] : trim ? [218, 210, 192] : vary([174, 42, 42], (rand() - 0.5) * 8),
      );
      putTilePixel(
        ctx,
        TILES.BANNER_BLUE,
        x,
        y,
        gold ? [232, 192, 78] : trim ? [218, 210, 192] : vary([42, 82, 168], (rand() - 0.5) * 8),
      );
    }
  }

  // 31. CRATE WOOD (banded wooden cargo crates)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const frame = x <= 1 || x >= 14 || y <= 1 || y >= 14 || Math.abs(x - y) <= 1;
      if (frame) {
        putTilePixel(ctx, TILES.CRATE_WOOD, x, y, vary([108, 72, 42], (rand() - 0.5) * 8));
      } else {
        putTilePixel(ctx, TILES.CRATE_WOOD, x, y, vary([166, 118, 68], (rand() - 0.5) * 10));
      }
    }
  }

  // 32. RED BARN timber
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const trim = x === 0 || x === 15 || y === 0 || y === 15;
      const slat = x % 4 === 0 ? -12 : 0;
      putTilePixel(
        ctx,
        TILES.RED_BARN,
        x,
        y,
        trim ? [226, 218, 202] : vary([156 + slat, 58 + slat * 0.4, 44 + slat * 0.3], (rand() - 0.5) * 8),
      );
    }
  }

  // 33-36. Striped Market Stall Awnings (Red, Green, Yellow, Blue)
  const awningColors: Array<[TileCoord, RGB]> = [
    [TILES.AWNING_RED, [196, 48, 44]],
    [TILES.AWNING_GREEN, [58, 148, 66]],
    [TILES.AWNING_YELLOW, [224, 178, 46]],
    [TILES.AWNING_BLUE, [52, 128, 198]],
  ];
  for (const [tile, col] of awningColors) {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const stripe = Math.floor(x / 4) % 2 === 0;
        const fringe = y === 15 && x % 2 === 0;
        const c: RGB = stripe ? col : [242, 236, 224];
        putTilePixel(ctx, tile, x, y, fringe ? vary(c, -28) : vary(c, (rand() - 0.5) * 8));
      }
    }
  }

  // 37. IRON BARS (cutout portcullis grate for Main South Gatehouse)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const bar = x === 3 || x === 4 || x === 11 || x === 12 || y === 3 || y === 12;
      if (bar) {
        putTilePixel(ctx, TILES.IRON_BARS, x, y, vary([68, 72, 76], (rand() - 0.5) * 10));
      }
    }
  }

  // 38-41. ORES (Coal, Iron, Gold, Diamond speckled into stone)
  const paintOre = (tile: TileCoord, speck: RGB, speckHi: RGB) => {
    fillNoiseTile(
      ctx,
      tile,
      [
        [124, 126, 124],
        [112, 114, 112],
        [136, 138, 134],
        [104, 106, 105],
      ],
      rand,
      7,
    );
    const blobs = [
      [3, 3],
      [10, 4],
      [6, 8],
      [12, 11],
      [3, 12],
    ];
    for (const [bx, by] of blobs) {
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
          if (dx === 2 && dy === 2) continue;
          const col = dx === 0 && dy === 0 ? speckHi : speck;
          putTilePixel(ctx, tile, (bx + dx) % TILE_PX, (by + dy) % TILE_PX, col);
        }
      }
    }
  };
  paintOre(TILES.COAL_ORE, [34, 36, 38], [62, 64, 68]);
  paintOre(TILES.IRON_ORE, [196, 162, 134], [228, 200, 174]);
  paintOre(TILES.GOLD_ORE, [224, 186, 56], [250, 224, 108]);
  paintOre(TILES.DIAMOND_ORE, [62, 208, 214], [148, 246, 250]);

  // 42. GRAVEL
  fillNoiseTile(
    ctx,
    TILES.GRAVEL,
    [
      [132, 126, 122],
      [112, 106, 104],
      [148, 142, 136],
      [98, 94, 92],
    ],
    rand,
    12,
  );

  // 43. CRAFTING TABLE TOP (3x3 dark grid over oak)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x === 0 || x === 15 || y === 0 || y === 15;
      const grid = x === 5 || x === 10 || y === 5 || y === 10;
      if (border) putTilePixel(ctx, TILES.CRAFTING_TABLE_TOP, x, y, [88, 56, 30]);
      else if (grid) putTilePixel(ctx, TILES.CRAFTING_TABLE_TOP, x, y, [62, 38, 20]);
      else putTilePixel(ctx, TILES.CRAFTING_TABLE_TOP, x, y, vary([166, 118, 68], (rand() - 0.5) * 10));
    }
  }

  // 44. CRAFTING TABLE SIDE (oak planks with hanging tool silhouette)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const topBand = y <= 2;
      const tool = x >= 4 && x <= 6 && y >= 5 && y <= 11 || x >= 10 && x <= 12 && y >= 5 && y <= 10;
      if (topBand) putTilePixel(ctx, TILES.CRAFTING_TABLE_SIDE, x, y, vary([136, 92, 52], (rand() - 0.5) * 8));
      else if (tool) putTilePixel(ctx, TILES.CRAFTING_TABLE_SIDE, x, y, [88, 92, 96]);
      else putTilePixel(ctx, TILES.CRAFTING_TABLE_SIDE, x, y, vary([148, 102, 58], (rand() - 0.5) * 10));
    }
  }

  // 45. FURNACE FRONT (stone oven with glowing embers)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const topSlot = y >= 2 && y <= 5 && x >= 3 && x <= 12;
      const firebox = y >= 9 && y <= 13 && x >= 4 && x <= 11;
      const flame = y >= 10 && y <= 12 && x >= 6 && x <= 9;
      if (flame) putTilePixel(ctx, TILES.FURNACE_FRONT, x, y, [248, 148, 42]);
      else if (firebox || topSlot) putTilePixel(ctx, TILES.FURNACE_FRONT, x, y, [38, 36, 36]);
      else putTilePixel(ctx, TILES.FURNACE_FRONT, x, y, vary([122, 122, 120], (rand() - 0.5) * 12));
    }
  }

  // 46. FURNACE SIDE
  fillNoiseTile(
    ctx,
    TILES.FURNACE_SIDE,
    [
      [118, 118, 116],
      [104, 104, 102],
      [130, 130, 126],
    ],
    rand,
    10,
  );

  // 47. CHEST FRONT & 48. CHEST SIDE
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x <= 1 || x >= 14 || y <= 1 || y >= 14 || y === 6;
      const latch = x >= 7 && x <= 8 && y >= 5 && y <= 8;
      putTilePixel(
        ctx,
        TILES.CHEST_FRONT,
        x,
        y,
        latch ? [220, 198, 102] : border ? [72, 46, 24] : vary([162, 108, 48], (rand() - 0.5) * 8),
      );
      putTilePixel(
        ctx,
        TILES.CHEST_SIDE,
        x,
        y,
        border ? [72, 46, 24] : vary([156, 104, 46], (rand() - 0.5) * 8),
      );
    }
  }

  // 49. BED TOP (red wool blanket + white pillow)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const frame = x === 0 || x === 15 || y === 0 || y === 15;
      if (frame) putTilePixel(ctx, TILES.BED_TOP, x, y, [112, 74, 40]);
      else if (y <= 5) putTilePixel(ctx, TILES.BED_TOP, x, y, vary([236, 234, 228], (rand() - 0.5) * 8));
      else putTilePixel(ctx, TILES.BED_TOP, x, y, vary([188, 48, 44], (rand() - 0.5) * 10));
    }
  }

  // 50. TORCH (cutout wooden stick + glowing orange/yellow flame)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      if (x >= 7 && x <= 8 && y >= 6 && y <= 15) {
        putTilePixel(ctx, TILES.TORCH, x, y, y < 8 ? [92, 62, 34] : [132, 92, 48]);
      } else if (x >= 6 && x <= 9 && y >= 2 && y <= 5) {
        const inner = x >= 7 && x <= 8 && y >= 3 && y <= 4;
        putTilePixel(ctx, TILES.TORCH, x, y, inner ? [255, 246, 158] : [255, 166, 48]);
      }
    }
  }

  // 51. FARMLAND (tilled wet dark soil rows)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const furrow = y % 4 === 0 ? -16 : 6;
      putTilePixel(ctx, TILES.FARMLAND, x, y, vary([76 + furrow, 50 + furrow * 0.7, 30 + furrow * 0.5], (rand() - 0.5) * 7));
    }
  }

  // 52. WHEAT STAGE 0 (young green sprouts, cutout)
  for (let x of [3, 7, 11, 13]) {
    for (let y = 11; y <= 15; y++) {
      putTilePixel(ctx, TILES.WHEAT_STAGE_0, x, y, [82, 156, 52]);
    }
    putTilePixel(ctx, TILES.WHEAT_STAGE_0, x, 10, [118, 192, 68]);
  }

  // 53. WHEAT STAGE 1 (taller greenish-yellow stalks, cutout)
  for (let x of [2, 6, 9, 13]) {
    for (let y = 6; y <= 15; y++) {
      putTilePixel(ctx, TILES.WHEAT_STAGE_1, x, y, y < 9 ? [178, 192, 68] : [92, 154, 48]);
      if (y >= 8 && y <= 13) putTilePixel(ctx, TILES.WHEAT_STAGE_1, (x + 1) % TILE_PX, y, [112, 164, 52]);
    }
  }

  // 54. SAPLING (cutout little pine tree)
  for (let y = 11; y <= 15; y++) {
    putTilePixel(ctx, TILES.SAPLING, 7, y, [98, 66, 38]);
    putTilePixel(ctx, TILES.SAPLING, 8, y, [88, 58, 34]);
  }
  for (let y = 3; y <= 10; y++) {
    const half = Math.max(1, Math.floor((y - 1) / 2));
    for (let x = 7 - half; x <= 8 + half; x++) {
      if (x >= 0 && x < TILE_PX) {
        putTilePixel(ctx, TILES.SAPLING, x, y, vary([46, 104, 44], (rand() - 0.5) * 18));
      }
    }
  }

  // 55. ENCHANTING TABLE TOP & 56. SIDE (obsidian + purple velvet + gold book)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const cloth = x >= 2 && x <= 13 && y >= 2 && y <= 13;
      const gold = (x === 2 || x === 13 || y === 2 || y === 13) && cloth;
      const book = x >= 5 && x <= 10 && y >= 5 && y <= 10;
      putTilePixel(
        ctx,
        TILES.ENCHANT_TOP,
        x,
        y,
        book ? [228, 196, 102] : gold ? [216, 174, 58] : cloth ? [128, 38, 138] : [32, 24, 44],
      );
      const sideTrim = y <= 3;
      const gem = y >= 5 && y <= 7 && (x === 3 || x === 12);
      putTilePixel(
        ctx,
        TILES.ENCHANT_SIDE,
        x,
        y,
        gem ? [94, 224, 232] : sideTrim ? [148, 42, 146] : vary([36, 28, 48], (rand() - 0.5) * 8),
      );
    }
  }

  // 57. ASPHALT (dark charcoal GTA boulevard)
  fillNoiseTile(
    ctx,
    TILES.ASPHALT,
    [
      [48, 50, 56],
      [54, 56, 62],
      [44, 46, 52],
      [60, 62, 68],
    ],
    rand,
    5,
  );

  // 58. ROAD STRIPE (asphalt with bright GTA yellow lane stripe)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const stripe = x >= 6 && x <= 9;
      if (stripe) {
        putTilePixel(ctx, TILES.ROAD_STRIPE, x, y, vary([242, 202, 58], (rand() - 0.5) * 8));
      } else {
        putTilePixel(ctx, TILES.ROAD_STRIPE, x, y, vary([52, 54, 60], (rand() - 0.5) * 6));
      }
    }
  }

  // 59. SIDEWALK (clean light-grey concrete slabs with bevel mortar)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const seam = x === 0 || y === 0 || x === 8 || y === 8;
      const hi = x === 1 || y === 1 || x === 9 || y === 9;
      putTilePixel(
        ctx,
        TILES.SIDEWALK,
        x,
        y,
        seam ? [138, 142, 148] : hi ? [196, 198, 202] : vary([178, 180, 184], (rand() - 0.5) * 6),
      );
    }
  }

  // 60. CONCRETE MODERN (sunlit Miami Art-Deco cream/white stucco)
  fillNoiseTile(
    ctx,
    TILES.CONCRETE_MODERN,
    [
      [234, 230, 222],
      [226, 222, 214],
      [240, 236, 228],
      [218, 214, 206],
    ],
    rand,
    4,
  );

  // 61. GLASS CURTAIN (sleek teal-cyan skyscraper curtain glass with diagonal sheen)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const mullion = x === 0 || x === 15 || y === 0 || y === 15 || y === 7 || y === 8;
      const glint = (x + y) % 11 === 0 || (x + y) % 11 === 1;
      if (mullion) {
        putTilePixel(ctx, TILES.GLASS_CURTAIN, x, y, [52, 86, 108]);
      } else if (glint) {
        putTilePixel(ctx, TILES.GLASS_CURTAIN, x, y, [168, 228, 246]);
      } else {
        putTilePixel(ctx, TILES.GLASS_CURTAIN, x, y, vary([72, 158, 196], (rand() - 0.5) * 10));
      }
    }
  }

  // 62. NEON PINK (vibrant Vice hot-pink glowing panel)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
      const core = y >= 5 && y <= 10 && x >= 3 && x <= 12;
      putTilePixel(
        ctx,
        TILES.NEON_PINK,
        x,
        y,
        border ? [196, 36, 128] : core ? [255, 198, 236] : [255, 68, 176],
      );
    }
  }

  // 63. NEON CYAN (electric Vice cyan glowing panel)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
      const core = y >= 5 && y <= 10 && x >= 3 && x <= 12;
      putTilePixel(
        ctx,
        TILES.NEON_CYAN,
        x,
        y,
        border ? [20, 148, 182] : core ? [204, 255, 255] : [42, 238, 255],
      );
    }
  }

  // 64. BRICK URBAN (warm coral-terracotta urban apartment brick)
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const row = Math.floor(y / 4);
      const off = (row % 2) * 4;
      const mortar = y % 4 === 0 || (x + off) % 8 === 0;
      putTilePixel(
        ctx,
        TILES.BRICK_URBAN,
        x,
        y,
        mortar ? [214, 206, 192] : vary([178, 86, 68], (rand() - 0.5) * 14),
      );
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createVoxelMaterial(
  atlas: THREE.CanvasTexture,
  options: { cutout?: boolean } = {},
): THREE.MeshStandardMaterial {
  const cutout = Boolean(options.cutout);

  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    vertexColors: true,
    roughness: cutout ? 0.25 : 0.92,
    metalness: cutout ? 0.1 : 0.02,
    alphaTest: cutout ? 0.45 : 0,
    transparent: cutout,
    side: cutout ? THREE.DoubleSide : THREE.FrontSide,
  });

  material.customProgramCacheKey = () => (cutout ? 'voxel-atlas-cutout-v2' : 'voxel-atlas-opaque-v2');

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlasGrid = { value: ATLAS_GRID };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aTile;
attribute float aEmissive;
varying vec2 vTileCoord;
varying vec2 vLocalUv;
varying float vEmissive;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vTileCoord = aTile;
vLocalUv = uv;
vEmissive = aEmissive;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uAtlasGrid;
varying vec2 vTileCoord;
varying vec2 vLocalUv;
varying float vEmissive;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 voxelTexRgb = vec3(0.0);
#ifdef USE_MAP
  vec2 tileInner = clamp(fract(vLocalUv), 0.016, 0.984);
  vec2 atlasUv = (vTileCoord + tileInner) / uAtlasGrid;
  vec4 sampledDiffuseColor = texture2D(map, atlasUv);
  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
  #endif
  voxelTexRgb = sampledDiffuseColor.rgb;
  diffuseColor *= sampledDiffuseColor;
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += voxelTexRgb * vEmissive;`,
      );
  };

  return material;
}

export function createWaterMaterial(atlas: THREE.CanvasTexture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    color: new THREE.Color(0x52a8d2),
    transparent: true,
    opacity: 0.78,
    roughness: 0.14,
    metalness: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  material.userData.uTime = { value: 0 };
  material.customProgramCacheKey = () => 'voxel-water-atlas-v2';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlasGrid = { value: ATLAS_GRID };
    shader.uniforms.uTime = material.userData.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aTile;
varying vec2 vTileCoord;
varying vec2 vLocalUv;
varying vec3 vWorldNormalW;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vTileCoord = aTile;
vLocalUv = uv;
vWorldNormalW = normalize(mat3(modelMatrix) * normal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uAtlasGrid;
uniform float uTime;
varying vec2 vTileCoord;
varying vec2 vLocalUv;
varying vec3 vWorldNormalW;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  float isFall = step(abs(vWorldNormalW.y), 0.5);
  vec2 scroll = mix(vec2(uTime * 0.18, uTime * 0.08), vec2(0.0, uTime * 1.45), isFall);
  vec2 animated = fract(vLocalUv - scroll);
  vec2 tileInner = clamp(animated, 0.016, 0.984);
  vec2 atlasUv = (vTileCoord + tileInner) / uAtlasGrid;
  vec4 sampledDiffuseColor = texture2D(map, atlasUv);
  float foam = isFall * smoothstep(0.68, 0.98, sin(vLocalUv.x * 5.0 + uTime * 4.0) * 0.5 + 0.5) * 0.35;
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.96, 1.0), foam + isFall * 0.22);
#endif`,
      );
  };

  return material;
}
