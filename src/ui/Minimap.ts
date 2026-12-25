import {
  AIRPORT_MAX_X,
  AIRPORT_MAX_Z,
  AIRPORT_MIN_X,
  AIRPORT_MIN_Z,
  AIRPORT_RUNWAY,
  BAY_BRIDGE_X0,
  BAY_BRIDGE_X1,
  CAUSEWAY_CENTERS,
  COAST_HWY_CENTER,
  COAST_HWY_X0,
  COAST_HWY_X1,
  FERRIS_CENTER,
  METRO_CELL,
  PARK_POND_CENTER,
  PARK_POND_RX,
  PARK_POND_RZ,
  PIER_PLATFORM_X0,
  PIER_PLATFORM_X1,
  PIER_PLATFORM_Z0,
  PIER_PLATFORM_Z1,
  PIER_WALK_X0,
  PIER_WALK_X1,
  PIER_WALK_Z0,
  PIER_WALK_Z1,
  PORT_WHARF_1,
  PORT_WHARF_2,
  PORT_WHARF_X0,
  PORT_WHARF_X1,
  TURNPIKE_CENTER,
  TURNPIKE_Z0,
  TURNPIKE_Z1,
  VICE_BAY_X0,
  VICE_BAY_X1,
  VICE_BEACH_SAND_X0,
  VICE_OCEAN_X0,
  getDistrictMapColor,
  getMetroDistrict,
} from '../world/metroGen';
import {
  BRIDGES,
  CASTLE_DEF,
  CITY_WALL,
  DOCKS,
  FARMS,
  HOUSES,
  PLAZA_CENTER_X,
  PLAZA_CENTER_Z,
  PLAZA_RADIUS,
  TOWN_HALL,
  WATERFALL_X_MAX,
  WATERFALL_X_MIN,
  WATERFALL_Z,
  isInsideStream,
} from '../world/villageLayout';

export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly size = 152;
  private readonly viewRadius = 46;
  private frameCounter = 0;

  // Offscreen static village map cache (world -80..+80)
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapWorldHalf = 80;
  private readonly mapPx = 320;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    this.canvas.className = 'hud-minimap';
    this.ctx = this.canvas.getContext('2d')!;
    container.appendChild(this.canvas);

    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.mapPx;
    this.mapCanvas.height = this.mapPx;
    this.bakeStaticMap();
  }

  private bakeStaticMap(): void {
    const ctx = this.mapCanvas.getContext('2d')!;
    const pxPerBlock = this.mapPx / (this.mapWorldHalf * 2);
    const tx = (wx: number) => (wx + this.mapWorldHalf) * pxPerBlock;
    const tz = (wz: number) => (wz + this.mapWorldHalf) * pxPerBlock;

    ctx.fillStyle = '#38542e';
    ctx.fillRect(0, 0, this.mapPx, this.mapPx);

    // Farms
    ctx.fillStyle = '#cca23b';
    for (const f of FARMS) {
      ctx.fillRect(tx(f.x0), tz(f.z0), (f.x1 - f.x0 + 1) * pxPerBlock, (f.z1 - f.z0 + 1) * pxPerBlock);
    }

    // Stream
    ctx.fillStyle = '#3d8db8';
    for (let wz = -this.mapWorldHalf; wz <= this.mapWorldHalf; wz += 1) {
      for (let wx = -this.mapWorldHalf; wx <= this.mapWorldHalf; wx += 1) {
        if (isInsideStream(wx, wz)) {
          ctx.fillRect(tx(wx), tz(wz), pxPerBlock + 0.6, pxPerBlock + 0.6);
        }
      }
    }

    // City walls & Castle
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(
      tx(CITY_WALL.westX),
      tz(-36),
      (CITY_WALL.eastX - CITY_WALL.westX) * pxPerBlock,
      (CITY_WALL.southZ + 36) * pxPerBlock,
    );
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(tx(CASTLE_DEF.west.x0), tz(CASTLE_DEF.west.z0), (CASTLE_DEF.west.x1 - CASTLE_DEF.west.x0) * pxPerBlock, (CASTLE_DEF.west.z1 - CASTLE_DEF.west.z0) * pxPerBlock);
    ctx.fillRect(tx(CASTLE_DEF.east.x0), tz(CASTLE_DEF.east.z0), (CASTLE_DEF.east.x1 - CASTLE_DEF.east.x0) * pxPerBlock, (CASTLE_DEF.east.z1 - CASTLE_DEF.east.z0) * pxPerBlock);

    // Waterfall
    ctx.fillStyle = '#8ad8f8';
    ctx.fillRect(
      tx(WATERFALL_X_MIN),
      tz(WATERFALL_Z - 1),
      (WATERFALL_X_MAX - WATERFALL_X_MIN + 1) * pxPerBlock,
      4 * pxPerBlock,
    );

    // Central plaza
    ctx.fillStyle = '#9c9586';
    ctx.beginPath();
    ctx.arc(tx(PLAZA_CENTER_X), tz(PLAZA_CENTER_Z), PLAZA_RADIUS * pxPerBlock, 0, Math.PI * 2);
    ctx.fill();

    // Docks & Bridges
    ctx.fillStyle = '#8c5e35';
    for (const d of DOCKS) {
      ctx.fillRect(tx(d.x0), tz(d.z0), (d.x1 - d.x0 + 1) * pxPerBlock, (d.z1 - d.z0 + 1) * pxPerBlock);
    }
    ctx.fillStyle = '#cbd5e1';
    for (const b of BRIDGES) {
      ctx.fillRect(
        tx(b.startX),
        tz(b.centerZ - b.widthZ / 2),
        (b.endX - b.startX + 1) * pxPerBlock,
        b.widthZ * pxPerBlock,
      );
    }

    // Town Hall
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(tx(TOWN_HALL.x), tz(TOWN_HALL.z), TOWN_HALL.w * pxPerBlock, TOWN_HALL.d * pxPerBlock);

    // Houses
    for (const h of HOUSES) {
      ctx.fillStyle = '#5c3c22';
      ctx.fillRect(tx(h.x), tz(h.z), h.w * pxPerBlock, h.d * pxPerBlock);
      ctx.strokeStyle = '#d4c3a3';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(tx(h.x), tz(h.z), h.w * pxPerBlock, h.d * pxPerBlock);
    }

    // Bell marker
    ctx.fillStyle = '#ffd147';
    ctx.beginPath();
    ctx.arc(tx(0.5), tz(2.5), 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  public update(
    px: number,
    pz: number,
    yaw: number,
    npcs: Array<{ x: number; z: number }>,
    agents: Array<{ x: number; z: number; color?: string }> = [],
    mobs: Array<{ x: number; z: number; hostile: boolean }> = [],
    cars: Array<{ x: number; z: number; color: string }> = [],
  ): void {
    // Update every 4 frames for minimal CPU overhead
    if (this.frameCounter++ % 4 !== 0) return;

    const ctx = this.ctx;
    const s = this.size;
    const half = s / 2;
    const scale = half / this.viewRadius;
    const pxPerBlock = this.mapPx / (this.mapWorldHalf * 2);

    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base GTA asphalt radar background for unlimited city beyond Old Town
    ctx.fillStyle = '#252930';
    ctx.fillRect(0, 0, s, s);

    // Draw procedural city parcels around player (streets are the 8-block gaps)
    const toScreenX = (wx: number) => half + (wx - px) * scale;
    const toScreenY = (wz: number) => half + (wz - pz) * scale;
    const X = toScreenX;
    const Y = toScreenY;
    const R = this.viewRadius + 4;
    const rect = (x0: number, z0: number, x1: number, z1: number, color: string): void => {
      if (x1 < px - R || x0 > px + R || z1 < pz - R || z0 > pz + R) return;
      ctx.fillStyle = color;
      ctx.fillRect(X(x0), Y(z0), (x1 - x0) * scale, (z1 - z0) * scale);
    };
    const minCellX = Math.floor((px - R + 4) / METRO_CELL) - 1;
    const maxCellX = Math.floor((px + R + 4) / METRO_CELL) + 1;
    const minCellZ = Math.floor((pz - R + 4) / METRO_CELL) - 1;
    const maxCellZ = Math.floor((pz + R + 4) / METRO_CELL) + 1;
    for (let cz = minCellZ; cz <= maxCellZ; cz++) {
      for (let cx = minCellX; cx <= maxCellX; cx++) {
        const bx = cx * METRO_CELL + 4;
        const bz = cz * METRO_CELL + 4;
        const dist = getMetroDistrict(bx + 12, bz + 12);
        if (dist === 'vice_bay' || dist === 'vice_ocean') continue;
        if (dist === 'old_town') continue;
        ctx.fillStyle = getDistrictMapColor(dist);
        ctx.fillRect(X(bx), Y(bz), 24 * scale, 24 * scale);
        if (dist === 'park') {
          rect(bx + 2, bz + 10.8, bx + 22, bz + 13.2, '#c9b489');
          rect(bx + 10.8, bz + 2, bx + 13.2, bz + 22, '#c9b489');
        } else if (dist === 'vice_airport') {
          const inAp = bx + 24 > AIRPORT_MIN_X && bx < AIRPORT_MAX_X && bz + 24 > AIRPORT_MIN_Z && bz < AIRPORT_MAX_Z;
          if (!inAp) rect(bx + 2, bz + 2, bx + 22, bz + 22, 'rgba(226, 232, 240, 0.28)');
        } else if (dist === 'vice_port') {
          rect(bx + 3, bz + 3, bx + 21, bz + 21, 'rgba(15, 23, 42, 0.3)');
        } else if (dist === 'downtown' || dist === 'neon_strip') {
          const h = (cx * 5 + cz * 11) & 1;
          rect(bx + 7, bz + 7, bx + 17, bz + 17, h === 0 ? '#ff7ec1' : '#63e6ff');
        } else if (dist === 'vice_beach' || dist === 'vice_keys') {
          const h = (cx * 7 + cz * 13) & 3;
          rect(bx + 6, bz + 6, bx + 18, bz + 18, ['#ff9ec4', '#7fe3f0', '#ffe08a', '#ffd0b0'][h]);
        }
      }
    }

    // Vice Bay & Atlantic Ocean (covers avenue gaps in open water)
    rect(VICE_BAY_X0, pz - R, VICE_BAY_X1 + 1, pz + R, '#1f6f9c');
    rect(VICE_OCEAN_X0, pz - R, px + R, pz + R, '#155a86');
    // Beach sand strip + wet shoreline
    rect(VICE_BEACH_SAND_X0, pz - R, VICE_OCEAN_X0, pz + R, '#e8c98a');
    rect(726, pz - R, VICE_OCEAN_X0, pz + R, '#d8b26a');
    rect(730, pz - R, VICE_OCEAN_X0, pz + R, '#c79f58');

    // Vice Beach Pier + Ferris wheel
    if (px > PIER_WALK_X0 - 70 && pz > 50 && pz < 200) {
      rect(PIER_WALK_X0, PIER_WALK_Z0, PIER_WALK_X1 + 1, PIER_WALK_Z1 + 1, '#b08968');
      rect(PIER_PLATFORM_X0, PIER_PLATFORM_Z0, PIER_PLATFORM_X1 + 1, PIER_PLATFORM_Z1 + 1, '#b08968');
      ctx.strokeStyle = '#ff4fa3';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(X(FERRIS_CENTER.x), Y(FERRIS_CENTER.z), 10.5 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd45e';
      ctx.beginPath();
      ctx.arc(X(FERRIS_CENTER.x), Y(FERRIS_CENTER.z), 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Emerald Central Park pond
    if (px > -270 && px < -20 && pz > 580 && pz < 790) {
      ctx.beginPath();
      ctx.ellipse(X(PARK_POND_CENTER.x), Y(PARK_POND_CENTER.z), (PARK_POND_RX + 1.5) * scale, (PARK_POND_RZ + 1.5) * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#e2c07a';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(X(PARK_POND_CENTER.x), Y(PARK_POND_CENTER.z), PARK_POND_RX * scale, PARK_POND_RZ * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#2d86b8';
      ctx.fill();
    }

    // Vice Port concrete wharves
    rect(PORT_WHARF_X0, PORT_WHARF_1.z0, PORT_WHARF_X1 + 1, PORT_WHARF_1.z1 + 1, '#9aa3b0');
    rect(PORT_WHARF_X0, PORT_WHARF_2.z0, PORT_WHARF_X1 + 1, PORT_WHARF_2.z1 + 1, '#9aa3b0');

    // Vice International Airport apron, terminal & runway
    if (px > AIRPORT_MIN_X - 60 && px < AIRPORT_MAX_X + 60 && pz > 540 && pz < 760) {
      rect(-444, 652, -280, 701, '#8b95a4');
      rect(-424, 604, -292, 632, '#b6bdc9');
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z0, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z1 + 1, '#262b34');
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z0, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z0 + 0.9, '#e2e8f0');
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z1 + 0.1, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z1 + 1, '#e2e8f0');
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(X(-372), Y(686), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vice Coast Highway (N-S) with center line
    if (px > COAST_HWY_X0 - 70 && px < COAST_HWY_X1 + 70) {
      rect(COAST_HWY_X0, pz - R, COAST_HWY_X1 + 1, pz + R, '#2c323d');
      rect(COAST_HWY_X0, pz - R, COAST_HWY_X0 + 0.9, pz + R, '#cbd5e1');
      rect(COAST_HWY_X1 + 0.1, pz - R, COAST_HWY_X1 + 1, pz + R, '#cbd5e1');
      rect(COAST_HWY_CENTER - 0.55, pz - R, COAST_HWY_CENTER + 0.55, pz + R, '#facc15');
    }

    // Leonida Turnpike (E-W)
    if (pz > TURNPIKE_Z0 - 70 && pz < TURNPIKE_Z1 + 70) {
      rect(px - R, TURNPIKE_Z0, px + R, TURNPIKE_Z1 + 1, '#2c323d');
      rect(px - R, TURNPIKE_Z0, px + R, TURNPIKE_Z0 + 0.9, '#cbd5e1');
      rect(px - R, TURNPIKE_Z1 + 0.1, px + R, TURNPIKE_Z1 + 1, '#cbd5e1');
      rect(px - R, TURNPIKE_CENTER - 0.55, px + R, TURNPIKE_CENTER + 0.55, '#facc15');
      // Suspension bridge towers over Vice Bay
      rect(348 - 1.3, TURNPIKE_Z0 - 0.8, 348 + 1.3, TURNPIKE_Z0 + 1.4, '#f8fafc');
      rect(348 - 1.3, TURNPIKE_Z1 - 0.4, 348 + 1.3, TURNPIKE_Z1 + 1.8, '#f8fafc');
      rect(476 - 1.3, TURNPIKE_Z0 - 0.8, 476 + 1.3, TURNPIKE_Z0 + 1.4, '#f8fafc');
      rect(476 - 1.3, TURNPIKE_Z1 - 0.4, 476 + 1.3, TURNPIKE_Z1 + 1.8, '#f8fafc');
    }

    // Vice Beach Causeways & bay bridges (E-W)
    for (const c of CAUSEWAY_CENTERS) {
      if (c + 12 < pz - this.viewRadius || c - 12 > pz + this.viewRadius) continue;
      // palm planters on land
      rect(px - R, c - 7, px + R, c - 5, '#3f7a3c');
      rect(px - R, c + 5, px + R, c + 7, '#3f7a3c');
      // causeway asphalt lane
      rect(px - R, c - 3, px + R, c + 3, '#2c323d');
      // bridge deck across the bay
      rect(BAY_BRIDGE_X0, c - 8, BAY_BRIDGE_X1 + 1, c + 8, '#cbd5e1');
      rect(BAY_BRIDGE_X0, c - 8, BAY_BRIDGE_X1 + 1, c - 7.4, '#f97316');
      rect(BAY_BRIDGE_X0, c + 7.4, BAY_BRIDGE_X1 + 1, c + 8, '#f97316');
      rect(BAY_BRIDGE_X0, c - 3, BAY_BRIDGE_X1 + 1, c + 3, '#2c323d');
      rect(BAY_BRIDGE_X0, c - 0.45, BAY_BRIDGE_X1 + 1, c + 0.45, '#facc15');
      // stay-cable pylons
      for (const tx of [326, 497]) {
        rect(tx - 1.5, c - 8.5, tx + 1.5, c - 6.8, '#f8fafc');
        rect(tx - 1.5, c + 6.8, tx + 1.5, c + 8.5, '#f8fafc');
        rect(tx - 0.6, c - 7.2, tx + 0.6, c + 7.2, '#ff8fb8');
      }
    }

    // Blit cached static Old Town map, clipped to the historic Old Town zone
    // (city districts north/east of it render from the live metro map instead).
    ctx.save();
    ctx.beginPath();
    const clipX0 = Math.max(px - this.viewRadius, -this.mapWorldHalf);
    const clipX1 = Math.min(px + this.viewRadius, this.mapWorldHalf);
    const clipZ0 = Math.max(pz - this.viewRadius, -this.mapWorldHalf);
    const clipZ1 = Math.min(pz + this.viewRadius, 31);
    if (clipX1 > clipX0 && clipZ1 > clipZ0) {
      ctx.rect(X(clipX0), Y(clipZ0), (clipX1 - clipX0) * scale, (clipZ1 - clipZ0) * scale);
      ctx.clip();
      const sx = (px - this.viewRadius + this.mapWorldHalf) * pxPerBlock;
      const sy = (pz - this.viewRadius + this.mapWorldHalf) * pxPerBlock;
      const sw = this.viewRadius * 2 * pxPerBlock;
      ctx.drawImage(this.mapCanvas, sx, sy, sw, sw, 0, 0, s, s);
      // Beside-Downtown edge glow marking the fast-travel gateway from Old Town
      ctx.strokeStyle = 'rgba(229, 193, 106, 0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        X(-62),
        Y(-62),
        130 * scale,
        (31 - -62) * scale,
      );
    }
    ctx.restore();

    // Cruising GTA vehicles
    for (const car of cars) {
      ctx.fillStyle = car.color;
      ctx.fillRect(toScreenX(car.x) - 2.2, toScreenY(car.z) - 2.2, 4.4, 4.4);
    }

    // NPC villagers
    ctx.fillStyle = '#f2d379';
    for (const npc of npcs) {
      ctx.beginPath();
      ctx.arc(toScreenX(npc.x), toScreenY(npc.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Forest & night mobs
    for (const mob of mobs) {
      ctx.fillStyle = mob.hostile ? '#ef4444' : '#c084fc';
      ctx.beginPath();
      ctx.arc(toScreenX(mob.x), toScreenY(mob.z), 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // AI agent playtester characters
    for (const ag of agents) {
      const ax = toScreenX(ag.x);
      const ay = toScreenY(ag.z);
      ctx.fillStyle = ag.color || '#2dd4bf';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 4.2);
      ctx.lineTo(ax + 4.2, ay);
      ctx.lineTo(ax, ay + 4.2);
      ctx.lineTo(ax - 4.2, ay);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Player direction arrow at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1b241c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    ctx.strokeStyle = 'rgba(232, 214, 178, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 245, 220, 0.9)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 13);
  }
}
