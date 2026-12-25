import {
  AIRPORT_MAX_X,
  AIRPORT_MAX_Z,
  AIRPORT_MIN_X,
  AIRPORT_MIN_Z,
  AIRPORT_RUNWAY,
  BAY_BRIDGE_X0,
  BAY_BRIDGE_X1,
  CAUSEWAY_CENTERS,
  COAST_HWY_GANTRY_Z,
  COAST_HWY_X0,
  COAST_HWY_X1,
  FERRIS_CENTER,
  MEGA_CELL_MAX_X,
  MEGA_CELL_MAX_Z,
  MEGA_CELL_MIN_X,
  MEGA_CELL_MIN_Z,
  METRO_CELL,
  METRO_CRANES,
  METRO_FAST_TRAVEL,
  METRO_LANDMARKS,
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
  TURNPIKE_GANTRY_X,
  TURNPIKE_Z0,
  TURNPIKE_Z1,
  VICE_BAY_X0,
  VICE_BAY_X1,
  VICE_BEACH_CELL_X1,
  VICE_BEACH_SAND_X0,
  VICE_OCEAN_X0,
  getDistrictMapColor,
  getMetroDistrict,
  getMetroDistrictLabel,
  isInOldTownCore,
} from '../world/metroGen';
import {
  BELL_POS,
  BRIDGES,
  CASTLE_DEF,
  CITY_WALL,
  DOCKS,
  FARMS,
  HOUSES,
  PLAZA_CENTER_X,
  PLAZA_CENTER_Z,
  PLAZA_RADIUS,
  RED_BARN,
  SENTINEL_TREES,
  STAIRCASES,
  TOWN_HALL,
  WATCHTOWERS,
  WATERFALL_X_MAX,
  WATERFALL_X_MIN,
  WATERFALL_Z,
  WINDMILLS,
  isInsideStream,
  isOnVillagePath,
} from '../world/villageLayout';

export type WorldMapCloseReason = 'resume' | 'close';

interface HouseLabelInfo {
  name: string;
  role: string;
  dx?: number;
  dy?: number;
}

const HOUSE_LABELS: Record<string, HouseLabelInfo> = {
  house_nw: { name: 'Alden', role: 'Mason', dx: -6, dy: -22 },
  house_west: { name: 'Mira', role: 'Herbalist', dx: -26, dy: -16 },
  house_sw: { name: 'Elda', role: 'Elder', dx: 0, dy: 24 },
  house_north: { name: 'Lina', role: 'Bell Keeper', dx: 0, dy: -22 },
  house_east_north: { name: 'Toma', role: 'Angler', dx: 18, dy: -22 },
  house_east_center: { name: 'Bram', role: 'Warden', dx: 22, dy: -20 },
  house_se: { name: 'Oren', role: 'Timberwright', dx: 18, dy: 24 },
};

interface LandmarkEntry {
  label: string;
  x: number;
  z: number;
  color: string;
}

const LANDMARKS: LandmarkEntry[] = [
  { label: 'Upper Stone Castle', x: 6, z: -46, color: '#cbd5e1' },
  { label: 'Twin Waterfall', x: (WATERFALL_X_MIN + WATERFALL_X_MAX + 1) / 2, z: WATERFALL_Z, color: '#7dd3fc' },
  { label: 'Clocktower Town Hall', x: -1, z: -17, color: '#f5cb6e' },
  { label: 'Village Bell (Market)', x: BELL_POS.hangingX, z: BELL_POS.hangingZ, color: '#ffd147' },
  { label: 'Main South Gatehouse', x: 0.5, z: CITY_WALL.southZ, color: '#cbd5e1' },
  { label: 'River Docks & Boats', x: 14, z: 10, color: '#c48f5a' },
  { label: 'West Windmill & Farms', x: -48, z: 12, color: '#eab308' },
  { label: 'East Windmill & Farms', x: 55, z: 2, color: '#eab308' },
  ...HOUSES.filter((h) => HOUSE_LABELS[h.id]).map((h) => ({
    label: `${HOUSE_LABELS[h.id].name} (${HOUSE_LABELS[h.id].role})`,
    x: h.x + h.w / 2,
    z: h.z + h.d / 2,
    color: '#e6c291',
  })),
  ...METRO_LANDMARKS.map((lm) => ({
    label: lm.label,
    x: lm.x,
    z: lm.z,
    color: lm.color,
  })),
];

function headingToCompass(yaw: number): string {
  const deg = ((-yaw * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function directionFromTo(ax: number, az: number, bx: number, bz: number): string {
  const dx = bx - ax;
  const dz = bz - az;
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export class WorldMap {
  private readonly overlay = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly coordsEl = document.createElement('span');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly staticCanvas = document.createElement('canvas');
  private readonly placesList = document.createElement('div');

  private readonly width = 680;
  private readonly height = 560;
  // Wide bounds capturing entire walled city, castle, waterfall, and outer farms/windmills
  private readonly minX = -66;
  private readonly maxX = 70;
  private readonly minZ = -62;
  private readonly maxZ = 42;

  private open = false;
  private lastDrawMs = 0;
  private lastListUpdateMs = 0;
  private viewCenterX = 0;
  private viewCenterZ = 0;
  private viewHalfW = 110;
  private viewHalfH = 90;
  private readonly onToggleOpen: (open: boolean, reason: WorldMapCloseReason) => void;
  private readonly onFastTravel?: (x: number, y: number, z: number) => void;

  constructor(
    container: HTMLElement,
    onToggleOpen: (open: boolean, reason: WorldMapCloseReason) => void,
    onFastTravel?: (x: number, y: number, z: number) => void,
  ) {
    this.onToggleOpen = onToggleOpen;
    this.onFastTravel = onFastTravel;

    this.overlay.className = 'worldmap-overlay';
    this.overlay.style.display = 'none';

    this.panel.className = 'worldmap-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', 'World Map');
    this.panel.tabIndex = -1;

    const header = document.createElement('div');
    header.className = 'worldmap-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'worldmap-title-wrap';
    const title = document.createElement('h2');
    title.className = 'worldmap-title';
    title.textContent = 'Terraced River City — World Map';
    this.coordsEl.className = 'worldmap-coords';
    this.coordsEl.textContent = 'X: 0  Z: 10  •  Facing N';
    titleWrap.append(title, this.coordsEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close map');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setOpen(false, 'close'));
    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'worldmap-body';

    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.className = 'worldmap-canvas';
    this.ctx = this.canvas.getContext('2d')!;

    this.staticCanvas.width = this.width;
    this.staticCanvas.height = this.height;
    this.bakeStaticMap();

    const sidebar = document.createElement('aside');
    sidebar.className = 'worldmap-sidebar';

    const legendTitle = document.createElement('h3');
    legendTitle.className = 'worldmap-section-title';
    legendTitle.textContent = 'Map Legend';
    const legend = document.createElement('div');
    legend.className = 'worldmap-legend';
    const legendItems: Array<[string, string, string]> = [
      ['#ffffff', 'circle', 'You (Arrow)'],
      ['#9ca3af', 'square', 'Old Town Castle & Walls'],
      ['#ffd147', 'circle', 'Village Bell & Town Hall'],
      ['#f472b6', 'square', 'Downtown, Neon Strip & Marina'],
      ['#fbbf24', 'square', 'Vice Beach & Coral Keys'],
      ['#94a3b8', 'square', 'Vice Port & Airport'],
      ['#38bdf8', 'square', 'Vice Bay & Atlantic Ocean'],
      ['#4ade80', 'square', 'Parks & Central Park'],
      ['#eab308', 'square', 'Highways, Bridges & Causeways'],
      ['#e2c07a', 'square', 'Beach Sand, Pier & Ferris Wheel'],
      ['#f2d379', 'circle', 'Villagers (NPC)'],
      ['#2dd4bf', 'diamond', 'AI Playtesters'],
      ['#ef4444', 'circle', 'Hostile Mob'],
    ];
    for (const [color, shape, text] of legendItems) {
      const row = document.createElement('div');
      row.className = 'worldmap-legend-item';
      const swatch = document.createElement('span');
      swatch.className = `wm-swatch wm-${shape}`;
      swatch.style.background = color;
      const lbl = document.createElement('span');
      lbl.textContent = text;
      row.append(swatch, lbl);
      legend.appendChild(row);
    }

    const ftTitle = document.createElement('h3');
    ftTitle.className = 'worldmap-section-title';
    ftTitle.textContent = 'Fast Travel';
    const ftWrap = document.createElement('div');
    ftWrap.className = 'worldmap-fast-travel';
    const ftStops: Array<[string, number, number, number]> = METRO_FAST_TRAVEL.map((s) => [s.label, s.x, s.y, s.z]);
    for (const [label, x, y, z] of ftStops) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wm-ft-btn';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        this.onFastTravel?.(x, y, z);
        this.setOpen(false, 'resume');
      });
      ftWrap.appendChild(btn);
    }

    const placesTitle = document.createElement('h3');
    placesTitle.className = 'worldmap-section-title';
    placesTitle.textContent = 'Locations (Distance)';
    this.placesList.className = 'worldmap-places';

    sidebar.append(legendTitle, legend, ftTitle, ftWrap, placesTitle, this.placesList);
    body.append(this.canvas, sidebar);

    const footer = document.createElement('div');
    footer.className = 'worldmap-footer';
    const hint = document.createElement('span');
    hint.className = 'worldmap-hint';
    hint.textContent = 'Press M or Esc to close';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Close Map';
    resumeBtn.addEventListener('click', () => this.setOpen(false, 'resume'));
    footer.append(hint, resumeBtn);

    this.panel.append(header, body, footer);
    this.overlay.appendChild(this.panel);
    container.appendChild(this.overlay);

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.setOpen(false, 'close');
    });
  }

  private toX(wx: number): number {
    return ((wx - this.minX) / (this.maxX - this.minX)) * this.width;
  }

  private toY(wz: number): number {
    return ((wz - this.minZ) / (this.maxZ - this.minZ)) * this.height;
  }

  private liveToX(wx: number): number {
    return ((wx - (this.viewCenterX - this.viewHalfW)) / (this.viewHalfW * 2)) * this.width;
  }

  private liveToY(wz: number): number {
    return ((wz - (this.viewCenterZ - this.viewHalfH)) / (this.viewHalfH * 2)) * this.height;
  }

  private drawPillLabel(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    cy: number,
    color = '#fff4da',
    font = 'bold 10px system-ui, -apple-system, sans-serif',
    borderColor = 'rgba(226, 202, 152, 0.45)',
  ): void {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10;
    const h = 16;
    const x = Math.max(4, Math.min(this.width - w - 4, cx - w / 2));
    const y = Math.max(4, Math.min(this.height - h - 4, cy - h / 2));
    ctx.fillStyle = 'rgba(18, 16, 13, 0.85)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  }

  private bakeStaticMap(): void {
    const ctx = this.staticCanvas.getContext('2d')!;
    const sx = this.width / (this.maxX - this.minX);
    const sy = this.height / (this.maxZ - this.minZ);

    ctx.fillStyle = '#334e2a';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle mountain/terrace shading bands
    ctx.fillStyle = '#535954';
    ctx.fillRect(this.toX(-66), this.toY(-62), this.width, this.toY(-38) - this.toY(-62));
    ctx.fillStyle = '#3e5434';
    ctx.fillRect(this.toX(-38), this.toY(-38), this.toX(44) - this.toX(-38), this.toY(-10) - this.toY(-38));

    // Terraced golden wheat farms & red barn
    ctx.fillStyle = '#cca23b';
    for (const f of FARMS) {
      ctx.fillRect(this.toX(f.x0), this.toY(f.z0), (f.x1 - f.x0 + 1) * sx, (f.z1 - f.z0 + 1) * sy);
    }
    ctx.fillStyle = '#a83c32';
    ctx.fillRect(this.toX(RED_BARN.x0), this.toY(RED_BARN.z0), RED_BARN.w * sx, RED_BARN.d * sy);

    // River & roads
    for (let wz = this.minZ; wz <= this.maxZ; wz += 1) {
      for (let wx = this.minX; wx <= this.maxX; wx += 1) {
        if (isInsideStream(wx, wz)) {
          ctx.fillStyle = wz <= -31 ? '#4db3d9' : '#327ca8';
          ctx.fillRect(this.toX(wx), this.toY(wz), sx + 0.8, sy + 0.8);
        } else if (isOnVillagePath(wx, wz)) {
          ctx.fillStyle = '#928a79';
          ctx.fillRect(this.toX(wx), this.toY(wz), sx + 0.6, sy + 0.6);
        }
      }
    }

    // Plaza
    ctx.fillStyle = '#ada694';
    ctx.beginPath();
    ctx.arc(this.toX(PLAZA_CENTER_X), this.toY(PLAZA_CENTER_Z), PLAZA_RADIUS * sx, 0, Math.PI * 2);
    ctx.fill();

    // Fortified city walls & watchtowers
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 4;
    ctx.strokeRect(
      this.toX(CITY_WALL.westX),
      this.toY(-36),
      this.toX(CITY_WALL.eastX) - this.toX(CITY_WALL.westX),
      this.toY(CITY_WALL.southZ) - this.toY(-36),
    );
    // Clear archway on south wall
    ctx.fillStyle = '#928a79';
    ctx.fillRect(this.toX(-2), this.toY(CITY_WALL.southZ - 1), 5 * sx, 3 * sy);
    ctx.fillStyle = '#cbd5e1';
    for (const wt of WATCHTOWERS) {
      ctx.fillRect(this.toX(wt.x), this.toY(wt.z), wt.w * sx, wt.d * sy);
    }

    // Twin waterfall + Upper Stone Castle
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(
      this.toX(CASTLE_DEF.west.x0),
      this.toY(CASTLE_DEF.west.z0),
      (CASTLE_DEF.west.x1 - CASTLE_DEF.west.x0) * sx,
      (CASTLE_DEF.west.z1 - CASTLE_DEF.west.z0) * sy,
    );
    ctx.fillRect(
      this.toX(CASTLE_DEF.east.x0),
      this.toY(CASTLE_DEF.east.z0),
      (CASTLE_DEF.east.x1 - CASTLE_DEF.east.x0) * sx,
      (CASTLE_DEF.east.z1 - CASTLE_DEF.east.z0) * sy,
    );
    ctx.fillStyle = '#9be4ff';
    ctx.fillRect(
      this.toX(WATERFALL_X_MIN),
      this.toY(-51),
      (WATERFALL_X_MAX - WATERFALL_X_MIN + 1) * sx,
      12 * sy,
    );
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(
      this.toX(CASTLE_DEF.bridge.x0),
      this.toY(CASTLE_DEF.bridge.z0),
      (CASTLE_DEF.bridge.x1 - CASTLE_DEF.bridge.x0) * sx,
      (CASTLE_DEF.bridge.z1 - CASTLE_DEF.bridge.z0) * sy,
    );

    // Grand staircases
    ctx.fillStyle = '#d1ccc0';
    for (const st of STAIRCASES) {
      ctx.fillRect(
        this.toX(st.x0),
        this.toY(Math.min(st.startZ, st.endZ)),
        (st.x1 - st.x0 + 1) * sx,
        Math.abs(st.startZ - st.endZ) * sy,
      );
    }

    // Wooden docks
    ctx.fillStyle = '#9c6b3d';
    for (const d of DOCKS) {
      ctx.fillRect(this.toX(d.x0), this.toY(d.z0), (d.x1 - d.x0 + 1) * sx, (d.z1 - d.z0 + 1) * sy);
    }

    // Arched stone bridges
    ctx.fillStyle = '#cbd5e1';
    for (const b of BRIDGES) {
      ctx.fillRect(
        this.toX(b.startX),
        this.toY(b.centerZ - b.widthZ / 2),
        (b.endX - b.startX + 1) * sx,
        b.widthZ * sy,
      );
    }

    // Clocktower Town Hall
    ctx.fillStyle = '#9ca3af';
    ctx.strokeStyle = '#f5cb6e';
    ctx.lineWidth = 1.6;
    ctx.fillRect(this.toX(TOWN_HALL.x), this.toY(TOWN_HALL.z), TOWN_HALL.w * sx, TOWN_HALL.d * sy);
    ctx.strokeRect(this.toX(TOWN_HALL.x), this.toY(TOWN_HALL.z), TOWN_HALL.w * sx, TOWN_HALL.d * sy);

    // All 15 houses
    for (const h of HOUSES) {
      ctx.fillStyle = '#6c4727';
      ctx.fillRect(this.toX(h.x), this.toY(h.z), h.w * sx, h.d * sy);
      ctx.strokeStyle = '#dfd0b2';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(this.toX(h.x), this.toY(h.z), h.w * sx, h.d * sy);
    }

    // Windmill towers
    for (const wm of WINDMILLS) {
      ctx.fillStyle = '#f2e7cd';
      ctx.strokeStyle = '#5c3a20';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.toX(wm.x), this.toY(wm.z), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Sentinel conifer rings
    for (const t of SENTINEL_TREES) {
      ctx.fillStyle = '#1f3b1e';
      ctx.beginPath();
      ctx.arc(this.toX(t.x), this.toY(t.z), 1.8 * sx, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bell marker
    ctx.fillStyle = '#ffd147';
    ctx.beginPath();
    ctx.arc(this.toX(BELL_POS.hangingX), this.toY(BELL_POS.hangingZ), 5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp landmark labels
    this.drawPillLabel(ctx, 'Upper Stone Castle', this.toX(-10), this.toY(-56), '#e2e8f0');
    this.drawPillLabel(ctx, 'Royal Keep', this.toX(28), this.toY(-56), '#e2e8f0');
    this.drawPillLabel(ctx, 'Twin Waterfall', this.toX(12.5), this.toY(-36), '#9be4ff', undefined, 'rgba(125,211,252,0.6)');
    this.drawPillLabel(ctx, 'Clocktower Town Hall', this.toX(-1), this.toY(-17), '#ffd863', undefined, 'rgba(255,209,71,0.55)');
    this.drawPillLabel(ctx, 'Market & ★ Bell', this.toX(0), this.toY(5.8), '#ffd863');
    this.drawPillLabel(ctx, 'Main Gatehouse', this.toX(0.5), this.toY(29), '#e2e8f0');
    this.drawPillLabel(ctx, 'Docks', this.toX(11), this.toY(11), '#f3cfa0');
    this.drawPillLabel(ctx, 'West Windmill & Farms', this.toX(-50), this.toY(20), '#fde047');
    this.drawPillLabel(ctx, 'East Windmill & Farms', this.toX(56), this.toY(14), '#fde047');

    for (const h of HOUSES) {
      const info = HOUSE_LABELS[h.id];
      if (!info) continue;
      this.drawPillLabel(
        ctx,
        `${info.name}`,
        this.toX(h.x + h.w / 2) + (info.dx ?? 0),
        this.toY(h.z + h.d / 2) + (info.dy ?? 0),
        '#f8e6c2',
        'bold 9px system-ui, sans-serif',
      );
    }

    this.drawPillLabel(ctx, 'N', this.width / 2, 14, '#ffd863', 'bold 11px system-ui, sans-serif');
    this.drawPillLabel(ctx, 'S', this.width / 2, this.height - 14, '#e6d8bd');
    this.drawPillLabel(ctx, 'W', 16, this.height / 2, '#e6d8bd');
    this.drawPillLabel(ctx, 'E', this.width - 16, this.height / 2, '#e6d8bd');
  }

  private drawLiveMetroMap(ctx: CanvasRenderingContext2D, px: number, pz: number): void {
    this.viewCenterX = px;
    this.viewCenterZ = pz;
    this.viewHalfW = 150;
    this.viewHalfH = 124;
    const sx = this.width / (this.viewHalfW * 2);
    const sy = this.height / (this.viewHalfH * 2);
    const x0 = px - this.viewHalfW;
    const x1 = px + this.viewHalfW;
    const z0 = pz - this.viewHalfH;
    const z1 = pz + this.viewHalfH;
    const X = (wx: number): number => this.liveToX(wx);
    const Y = (wz: number): number => this.liveToY(wz);

    const rect = (ax: number, az: number, bx: number, bz: number, color: string): void => {
      const xa = Math.max(x0, ax);
      const xb = Math.min(x1, bx);
      const za = Math.max(z0, az);
      const zb = Math.min(z1, bz);
      if (xb <= xa || zb <= za) return;
      ctx.fillStyle = color;
      ctx.fillRect(X(xa), Y(za), (xb - xa) * sx + 0.4, (zb - za) * sy + 0.4);
    };
    const line = (ax: number, az: number, bx: number, bz: number, color: string, width: number, dash?: number[]): void => {
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(X(ax), Y(az));
      ctx.lineTo(X(bx), Y(bz));
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
    };
    const circle = (wx: number, wz: number, radiusM: number, fill: string, stroke?: string, lineWidth = 1.4): void => {
      const cx = X(wx);
      const cy = Y(wz);
      if (cx < -40 || cx > this.width + 40 || cy < -40 || cy > this.height + 40) return;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusM * sx, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };

    // ---- Base land, Vice Bay & Atlantic Ocean, beach sand strip ----
    ctx.fillStyle = '#2f4a2e';
    ctx.fillRect(0, 0, this.width, this.height);
    rect(VICE_BAY_X0, z0 - 2, VICE_BAY_X1 + 1, z1 + 2, '#1f5f8f');
    rect(VICE_OCEAN_X0, z0 - 2, x1 + 4, z1 + 2, '#17527d');
    // gentle wave texture lines on open water
    for (let wz = Math.floor(z0 / 28) * 28 + 14; wz < z1; wz += 28) {
      const off = (Math.abs(wz) % 17) * 2;
      line(VICE_BAY_X0 + 8 + off, wz, VICE_BAY_X1 - 10 - off, wz, 'rgba(255,255,255,0.08)', 2);
      line(VICE_OCEAN_X0 + 10 + off, wz + 6, x1 + 20, wz + 6, 'rgba(255,255,255,0.07)', 2);
    }
    // Beach sand strip (golden dry sand + darker wet shoreline steps)
    rect(VICE_BEACH_SAND_X0, z0 - 2, VICE_OCEAN_X0, z1 + 2, '#e8c98a');
    rect(VICE_BEACH_SAND_X0, z0 - 2, 726, z1 + 2, '#e8c98a');
    rect(726, z0 - 2, VICE_OCEAN_X0, z1 + 2, '#d8b26a');
    rect(730, z0 - 2, VICE_OCEAN_X0, z1 + 2, '#c79f58');

    // ---- City cells: district parcels + avenue grid ----
    const cx0 = Math.floor((x0 + 4) / METRO_CELL);
    const cx1 = Math.floor((x1 + 4) / METRO_CELL);
    const cz0 = Math.floor((z0 + 4) / METRO_CELL);
    const cz1 = Math.floor((z1 + 4) / METRO_CELL);
    const AVE = '#3a4150';
    const AVE_EDGE = '#5a6375';
    const AVE_MID = '#697386';
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < MEGA_CELL_MIN_X || cx > MEGA_CELL_MAX_X || cz < MEGA_CELL_MIN_Z || cz > MEGA_CELL_MAX_Z) continue;
        if (cx > VICE_BEACH_CELL_X1) continue; // open ocean
        if (cx >= 9 && cx <= 16) continue; // Vice Bay water (wharves drawn later)
        const bx = cx * METRO_CELL + 4;
        const bz = cz * METRO_CELL + 4;
        const district = getMetroDistrict(bx + 12, bz + 12);
        if (district === 'old_town') continue;

        if (cx !== VICE_BEACH_CELL_X1) {
          rect(bx, bz, bx + 24, bz + 24, getDistrictMapColor(district));
          if (district === 'park') {
            rect(bx + 1.5, bz + 1.5, bx + 22.5, bz + 22.5, '#3f8a45');
            rect(bx + 11, bz + 1.5, bx + 13, bz + 22.5, '#c9b489');
            rect(bx + 1.5, bz + 11, bx + 22.5, bz + 13, '#c9b489');
          } else if (district === 'vice_port') {
            // container stacks pattern
            rect(bx + 3, bz + 3, bx + 21, bz + 21, 'rgba(15, 23, 42, 0.28)');
            const cols = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#e2e8f0'];
            for (let i = 0; i < 4; i++) {
              const c = cols[(cx * 3 + cz * 5 + i) % cols.length];
              rect(bx + 4, bz + 4 + i * 4.2, bx + 12, bz + 6.6 + i * 4.2, c);
              rect(bx + 13.5, bz + 4 + i * 4.2, bx + 20, bz + 6.6 + i * 4.2, cols[(cx + cz + i + 2) % cols.length]);
            }
          } else if (district === 'vice_airport') {
            rect(bx + 1.5, bz + 1.5, bx + 22.5, bz + 22.5, '#7d8695');
          } else {
            // parcel block footprint + rooftop highlight for built districts
            rect(bx + 2.2, bz + 2.2, bx + 21.8, bz + 21.8, 'rgba(12, 16, 24, 0.3)');
            rect(bx + 5, bz + 5, bx + 19, bz + 19, 'rgba(255, 255, 255, 0.15)');
            if (district === 'vice_beach' || district === 'vice_keys') {
              // pastel deco rooftops
              const h = (cx * 7 + cz * 13) & 3;
              const roofCols = ['#ff9ec4', '#7fe3f0', '#ffe08a', '#ffd0b0'];
              rect(bx + 6.5, bz + 6.5, bx + 17.5, bz + 17.5, roofCols[h]);
            } else if (district === 'downtown' || district === 'neon_strip') {
              const h = (cx * 5 + cz * 11) & 1;
              rect(bx + 8, bz + 8, bx + 16, bz + 16, h === 0 ? '#ff7ec1' : '#63e6ff');
            }
          }
        }

        // Avenue bands owned by this cell (north band + west band)
        const hx = cx === VICE_BEACH_CELL_X1 ? bx : bx + 24;
        rect(bx - 8, bz - 8, bx, bz + 24, AVE);
        rect(bx - 8, bz - 8, hx, bz, AVE);
        // sidewalk edges
        rect(bx - 8, bz - 8, bx - 7, bz + 24, AVE_EDGE);
        rect(bx - 8, bz - 8, hx, bz - 7, AVE_EDGE);
        // subtle lane centerlines
        rect(bx - 4.35, bz - 8, bx - 3.65, bz + 24, AVE_MID);
        rect(bx - 8, bz - 4.35, hx, bz - 3.65, AVE_MID);
      }
    }

    // ---- Historic Old Town footprint (visible when exploring the south/east) ----
    const oldTownVisible = x1 >= -62 && x0 <= 68 && z1 >= -62 && z0 <= 31;
    if (oldTownVisible) {
      rect(-62, -62, 68, 31, '#3f5f35');
      ctx.strokeStyle = '#e5c16a';
      ctx.lineWidth = 2;
      ctx.strokeRect(X(-62), Y(-62), 130 * sx, 93 * sy);
      if (3 > x0 && 3 < x1 && -15 > z0 && -15 < z1) {
        this.drawPillLabel(ctx, 'Historic Old Town', X(3), Y(-15), '#ffd863');
      }
    }

    // ---- Vice International Airport details ----
    if (x1 >= AIRPORT_MIN_X && x0 <= AIRPORT_MAX_X && z1 >= AIRPORT_MIN_Z && z0 <= AIRPORT_MAX_Z) {
      rect(-444, 652, -280, 701, '#8b95a4');
      rect(-424, 604, -292, 632, '#b6bdc9');
      // Runway 09/27
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z0, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z1 + 1, '#262b34');
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z0, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z0 + 0.8, '#e2e8f0');
      rect(AIRPORT_RUNWAY.x0, AIRPORT_RUNWAY.z1 + 0.2, AIRPORT_RUNWAY.x1 + 1, AIRPORT_RUNWAY.z1 + 1, '#e2e8f0');
      line(AIRPORT_RUNWAY.x0 + 7, 749.5, AIRPORT_RUNWAY.x1 - 7, 749.5, '#f8fafc', 1.8, [10, 9]);
      // Taxiway + apron + glass terminal + ATC tower + parked airliner
      rect(-460, 708, -278, 720, '#343b47');
      rect(-456, 720, -449, 740, '#343b47');
      rect(-298, 720, -291, 740, '#343b47');
      rect(-414, 608, -304, 629, '#7dd3fc');
      rect(-414, 608, -304, 610.5, '#2ee6ff');
      circle(-292, 614, 2.2, '#f8fafc', '#334155');
      circle(-372, 686, 2.8, '#ffffff', '#334155');
      line(-386, 684, -356, 688, '#ff4fa3', 2.4);
    }

    // ---- Emerald Central Park pond ----
    if (x1 >= -262 && x0 <= -90 && z1 >= 604 && z0 <= 764) {
      ctx.beginPath();
      ctx.ellipse(
        X(PARK_POND_CENTER.x),
        Y(PARK_POND_CENTER.z),
        (PARK_POND_RX + 1.7) * sx,
        (PARK_POND_RZ + 1.7) * sy,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = '#e2c07a';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(
        X(PARK_POND_CENTER.x),
        Y(PARK_POND_CENTER.z),
        PARK_POND_RX * sx,
        PARK_POND_RZ * sy,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = '#2d86b8';
      ctx.fill();
    }

    // ---- Vice Port wharves + container cranes ----
    for (const wf of [PORT_WHARF_1, PORT_WHARF_2]) {
      rect(PORT_WHARF_X0, wf.z0, PORT_WHARF_X1 + 1, wf.z1 + 1, '#9aa3b0');
      rect(PORT_WHARF_X0 + 2, wf.z0 + 2, PORT_WHARF_X1 - 3, wf.z1 - 1, 'rgba(15, 23, 42, 0.25)');
      rect(PORT_WHARF_X0 + 2, wf.z1 - 4, PORT_WHARF_X1 - 3, wf.z1 - 1, '#cbd5e1');
    }
    for (const cr of METRO_CRANES) {
      rect(cr.x - 18, cr.z - 1, cr.x + 38, cr.z + 1, '#f97316');
      rect(cr.x - 9, cr.z - 5, cr.x + 11, cr.z + 5, 'rgba(249, 115, 22, 0.35)');
      rect(cr.x - 6, cr.z - 4.6, cr.x + 11, cr.z - 3.8, '#f97316');
      rect(cr.x - 6, cr.z + 3.8, cr.x + 11, cr.z + 4.6, '#f97316');
    }

    // ---- Vice Beach Pier + Ferris wheel ----
    rect(PIER_WALK_X0, PIER_WALK_Z0, PIER_WALK_X1 + 1, PIER_WALK_Z1 + 1, '#b08968');
    rect(PIER_PLATFORM_X0, PIER_PLATFORM_Z0, PIER_PLATFORM_X1 + 1, PIER_PLATFORM_Z1 + 1, '#b08968');
    rect(PIER_PLATFORM_X0, PIER_PLATFORM_Z0, PIER_PLATFORM_X1 + 1, PIER_PLATFORM_Z1 + 1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = '#8c6848';
    ctx.lineWidth = 1;
    ctx.strokeRect(X(PIER_WALK_X0), Y(PIER_WALK_Z0), (PIER_WALK_X1 - PIER_WALK_X0 + 1) * sx, (PIER_WALK_Z1 - PIER_WALK_Z0 + 1) * sy);
    // Ferris wheel icon
    const fwx = X(FERRIS_CENTER.x);
    const fwz = Y(FERRIS_CENTER.z);
    if (fwx > -40 && fwx < this.width + 40 && fwz > -40 && fwz < this.height + 40) {
      ctx.strokeStyle = '#ff4fa3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fwx, fwz, 10.5 * sx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#2ee6ff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(fwx, fwz, 7.5 * sx, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        line(
          FERRIS_CENTER.x,
          FERRIS_CENTER.z,
          FERRIS_CENTER.x + Math.cos(a) * 10.5,
          FERRIS_CENTER.z + Math.sin(a) * 10.5,
          i % 2 === 0 ? '#ff4fa3' : '#ffd45e',
          1.2,
        );
      }
      circle(FERRIS_CENTER.x, FERRIS_CENTER.z, 1.4, '#ffd45e', '#1e293b', 1);
    }

    // ---- Vice Coast Highway (N-S) ----
    if (COAST_HWY_X1 >= x0 && COAST_HWY_X0 <= x1) {
      rect(COAST_HWY_X0, z0 - 4, COAST_HWY_X1 + 1, z1 + 4, '#2c323d');
      rect(COAST_HWY_X0, z0 - 4, COAST_HWY_X0 + 0.9, z1 + 4, '#cbd5e1');
      rect(COAST_HWY_X1 + 0.1, z0 - 4, COAST_HWY_X1 + 1, z1 + 4, '#cbd5e1');
      rect(COAST_HWY_X0 + 7.1, z0 - 4, COAST_HWY_X0 + 8.9, z1 + 4, '#facc15');
      for (const gz of COAST_HWY_GANTRY_Z) {
        if (gz < z0 - 2 || gz > z1 + 2) continue;
        rect(COAST_HWY_X0 + 1, gz - 0.3, COAST_HWY_X1, gz + 0.7, '#16a34a');
      }
    }

    // ---- Leonida Turnpike (E-W) ----
    if (TURNPIKE_Z1 >= z0 && TURNPIKE_Z0 <= z1) {
      rect(x0 - 4, TURNPIKE_Z0, x1 + 4, TURNPIKE_Z1 + 1, '#2c323d');
      rect(x0 - 4, TURNPIKE_Z0, x1 + 4, TURNPIKE_Z0 + 0.9, '#cbd5e1');
      rect(x0 - 4, TURNPIKE_Z1 + 0.1, x1 + 4, TURNPIKE_Z1 + 1, '#cbd5e1');
      rect(x0 - 4, TURNPIKE_Z0 + 7.1, x1 + 4, TURNPIKE_Z0 + 8.9, '#facc15');
      for (const gx of TURNPIKE_GANTRY_X) {
        if (gx < x0 - 2 || gx > x1 + 2) continue;
        rect(gx - 0.3, TURNPIKE_Z0 + 1, gx + 0.7, TURNPIKE_Z1, '#16a34a');
      }
      // Suspension towers on the bay crossing
      for (const tx of [348, 476]) {
        rect(tx - 1.4, TURNPIKE_Z0 - 0.5, tx + 1.4, TURNPIKE_Z0 + 1.2, '#f8fafc');
        rect(tx - 1.4, TURNPIKE_Z1 - 0.2, tx + 1.4, TURNPIKE_Z1 + 1.5, '#f8fafc');
        rect(tx - 0.5, TURNPIKE_Z0, tx + 0.5, TURNPIKE_Z1 + 1, 'rgba(244, 123, 58, 0.85)');
      }
    }

    // ---- Vice Beach Causeways (E-W) with bridges, planters & pylons ----
    for (const c of CAUSEWAY_CENTERS) {
      if (c + 10 < z0 || c - 10 > z1) continue;
      // bridge deck across Vice Bay
      rect(BAY_BRIDGE_X0, c - 8, BAY_BRIDGE_X1 + 1, c + 8, '#cbd5e1');
      rect(BAY_BRIDGE_X0, c - 8, BAY_BRIDGE_X1 + 1, c - 7.2, '#eef2f7');
      rect(BAY_BRIDGE_X0, c + 7.2, BAY_BRIDGE_X1 + 1, c + 8, '#eef2f7');
      // palm-lined green planter strips on land (airport boulevard keeps its own surface)
      if (c === 640) {
        rect(MEGA_CELL_MIN_X * METRO_CELL - 4, c - 7, AIRPORT_MIN_X, c - 5, '#3f7a3c');
        rect(MEGA_CELL_MIN_X * METRO_CELL - 4, c + 5, AIRPORT_MIN_X, c + 7, '#3f7a3c');
        rect(AIRPORT_MAX_X + 1, c - 7, BAY_BRIDGE_X0, c - 5, '#3f7a3c');
        rect(AIRPORT_MAX_X + 1, c + 5, BAY_BRIDGE_X0, c + 7, '#3f7a3c');
      } else {
        rect(MEGA_CELL_MIN_X * METRO_CELL - 4, c - 7, BAY_BRIDGE_X0, c - 5, '#3f7a3c');
        rect(MEGA_CELL_MIN_X * METRO_CELL - 4, c + 5, BAY_BRIDGE_X0, c + 7, '#3f7a3c');
      }
      rect(BAY_BRIDGE_X1 + 1, c - 7, 732, c - 5, '#3f7a3c');
      rect(BAY_BRIDGE_X1 + 1, c + 5, 732, c + 7, '#3f7a3c');
      // palm dots on the planters
      for (let lx = -700; lx <= 724; lx += 16) {
        if (lx < x0 - 4 || lx > x1 + 4) continue;
        if (lx >= BAY_BRIDGE_X0 && lx <= BAY_BRIDGE_X1) continue;
        if (c === 640 && lx >= AIRPORT_MIN_X && lx <= AIRPORT_MAX_X) continue;
        rect(lx - 1.2, c - 6.4, lx + 1.2, c - 5.6, '#1f5f2c');
        rect(lx - 1.2, c + 5.6, lx + 1.2, c + 6.4, '#1f5f2c');
      }
      // asphalt avenue lane over the full corridor
      rect(MEGA_CELL_MIN_X * METRO_CELL - 4, c - 3, 732, c + 3, '#2c323d');
      line(MEGA_CELL_MIN_X * METRO_CELL - 4, c, 732, c, 'rgba(250, 204, 21, 0.75)', 1.5, [9, 7]);
      // stay-cable pylons
      for (const tx of [326, 497]) {
        rect(tx - 1.2, c - 9, tx + 1.2, c - 7, '#f8fafc');
        rect(tx - 1.2, c + 7, tx + 1.2, c + 9, '#f8fafc');
        rect(tx - 0.45, c - 8, tx + 0.45, c + 8, '#ff8fb8');
      }
    }

    // ---- Vice Spire supertall marker + metro landmarks ----
    for (const lm of METRO_LANDMARKS) {
      if (lm.x < x0 - 4 || lm.x > x1 + 4 || lm.z < z0 - 4 || lm.z > z1 + 4) continue;
      if (lm.id === 'downtown' || lm.id === 'vice_beach' || lm.id === 'vice_port' || lm.id === 'vice_airport' || lm.id === 'central_park' || lm.id === 'vice_keys') {
        // These have larger icons/areas; only label them when inside the view.
        if (lm.x < x0 || lm.x > x1 || lm.z < z0 || lm.z > z1) continue;
        this.drawPillLabel(ctx, lm.label, X(lm.x), Y(lm.z) - 18, '#fff4da', 'bold 10px system-ui, sans-serif', 'rgba(226, 202, 152, 0.45)');
        continue;
      }
      circle(lm.x, lm.z, 1.9, lm.color, '#0f172a', 1.3);
      if (lm.x > x0 + 8 && lm.x < x1 - 8 && lm.z > z0 + 6 && lm.z < z1 - 6) {
        this.drawPillLabel(ctx, lm.label, X(lm.x), Y(lm.z) - 15, '#fff4da', 'bold 9px system-ui, sans-serif', 'rgba(226, 202, 152, 0.45)');
      }
    }

    // Compass badge
    this.drawPillLabel(ctx, 'N ↑', 28, 15, '#ffd863', 'bold 11px system-ui, sans-serif');
  }

  private refreshPlacesList(px: number, pz: number): void {
    const entries = LANDMARKS.map((lm) => ({
      ...lm,
      dist: Math.hypot(lm.x - px, lm.z - pz),
      dir: directionFromTo(px, pz, lm.x, lm.z),
    })).sort((a, b) => a.dist - b.dist);

    this.placesList.innerHTML = '';
    for (const e of entries) {
      const row = document.createElement('div');
      row.className = 'worldmap-place-row';
      const dot = document.createElement('span');
      dot.className = 'wm-dot';
      dot.style.background = e.color;
      const name = document.createElement('span');
      name.className = 'worldmap-place-name';
      name.textContent = e.label;
      const meta = document.createElement('span');
      meta.className = 'worldmap-place-dist';
      meta.textContent = `${Math.round(e.dist)}m ${e.dir}`;
      row.append(dot, name, meta);
      this.placesList.appendChild(row);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    if (e.key === 'Escape' || e.code === 'KeyM') {
      e.preventDefault();
      e.stopPropagation();
      this.setOpen(false, 'close');
    }
  };

  public isOpen(): boolean {
    return this.open;
  }

  public toggle(): void {
    this.setOpen(!this.open, 'close');
  }

  public setOpen(open: boolean, reason: WorldMapCloseReason = 'close'): void {
    if (this.open === open) return;
    this.open = open;

    if (open) {
      this.lastDrawMs = 0;
      this.lastListUpdateMs = 0;
      this.overlay.style.display = 'flex';
      document.addEventListener('keydown', this.handleKeyDown, true);
      this.panel.focus();
    } else {
      document.removeEventListener('keydown', this.handleKeyDown, true);
      this.overlay.style.display = 'none';
    }
    this.onToggleOpen(open, reason);
  }

  public update(
    px: number,
    pz: number,
    yaw: number,
    npcs: Array<{ x: number; z: number; name?: string }>,
    agents: Array<{ x: number; z: number; name?: string; color?: string }> = [],
    mobs: Array<{ x: number; z: number; hostile: boolean }> = [],
    cars: Array<{ x: number; z: number; color?: string }> = [],
  ): void {
    if (!this.open) return;
    const now = performance.now();
    if (now - this.lastDrawMs < 80) return;
    this.lastDrawMs = now;

    const district = getMetroDistrict(px, pz);
    this.coordsEl.textContent = `${getMetroDistrictLabel(district)}  •  X: ${Math.round(px)}  Z: ${Math.round(pz)}  •  ${headingToCompass(yaw)}`;

    const ctx = this.ctx;
    const inOldTown = isInOldTownCore(px, pz);
    if (inOldTown) {
      this.viewCenterX = (this.minX + this.maxX) / 2;
      this.viewCenterZ = (this.minZ + this.maxZ) / 2;
      this.viewHalfW = (this.maxX - this.minX) / 2;
      this.viewHalfH = (this.maxZ - this.minZ) / 2;
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(this.staticCanvas, 0, 0);
    } else {
      this.drawLiveMetroMap(ctx, px, pz);
    }

    for (const car of cars) {
      ctx.fillStyle = car.color || '#22d3ee';
      ctx.fillRect(this.liveToX(car.x) - 3, this.liveToY(car.z) - 3, 6, 6);
    }
    for (const mob of mobs) {
      ctx.fillStyle = mob.hostile ? '#ef4444' : '#c084fc';
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(this.liveToX(mob.x), this.liveToY(mob.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const npc of npcs) {
      ctx.fillStyle = '#f2d379';
      ctx.strokeStyle = '#241b10';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(this.liveToX(npc.x), this.liveToY(npc.z), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const ag of agents) {
      const ax = this.liveToX(ag.x);
      const ay = this.liveToY(ag.z);
      ctx.fillStyle = ag.color || '#2dd4bf';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 6);
      ctx.lineTo(ax + 6, ay);
      ctx.lineTo(ax, ay + 6);
      ctx.lineTo(ax - 6, ay);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    const plx = Math.max(8, Math.min(this.width - 8, this.liveToX(px)));
    const ply = Math.max(8, Math.min(this.height - 8, this.liveToY(pz)));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(plx, ply, 9 + Math.sin(now * 0.006) * 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (now - this.lastListUpdateMs > 300) {
      this.lastListUpdateMs = now;
      this.refreshPlacesList(px, pz);
    }
  }
}
