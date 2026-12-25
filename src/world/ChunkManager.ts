import * as THREE from 'three';
import { CHUNK_HEIGHT, CHUNK_SIZE, WORLD_SEED } from '../config';
import type {
  AABB,
  ChunkRequest,
  ChunkResponse,
  MeshBuffers,
  PropBox,
  SurfaceType,
  TreeAnchor,
} from '../types';
import { BLOCK_INFO, BlockId, isSolidBlock } from './blocks';
import { localIndex } from './terrainGen';

interface ChunkEntry {
  cx: number;
  cz: number;
  voxels: Uint8Array;
  trees: TreeAnchor[];
  group: THREE.Group;
  opaqueMesh?: THREE.Mesh;
  cutoutMesh?: THREE.Mesh;
  waterMesh?: THREE.Mesh;
}

export interface ChunkManagerCallbacks {
  onChunkLoaded?: (cx: number, cz: number, trees: TreeAnchor[]) => void;
  onChunkUnloaded?: (cx: number, cz: number) => void;
}

function buildGeometry(buffers: MeshBuffers): THREE.BufferGeometry | null {
  if (buffers.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(buffers.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
  geo.setAttribute('aTile', new THREE.BufferAttribute(buffers.tiles, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3));
  geo.setAttribute('aEmissive', new THREE.BufferAttribute(buffers.emissives, 1));
  geo.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export class ChunkManager {
  public readonly group = new THREE.Group();
  private readonly chunks = new Map<string, ChunkEntry>();
  private readonly pending = new Set<string>();
  private readonly overrides = new Map<string, Map<number, number>>();
  private readonly propBoxes = new Map<string, PropBox>();
  private readonly propGrid = new Map<string, Set<string>>();
  private readonly boxChunks = new Map<string, string[]>();
  private readonly readyQueue: ChunkResponse[] = [];
  private readonly workers: Worker[] = [];
  private nextWorker = 0;

  private renderDistance: number;
  private shadowsEnabled = true;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private callbacks: ChunkManagerCallbacks;

  private readonly opaqueMat: THREE.MeshStandardMaterial;
  private readonly cutoutMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;

  constructor(
    opaqueMat: THREE.MeshStandardMaterial,
    cutoutMat: THREE.MeshStandardMaterial,
    waterMat: THREE.MeshStandardMaterial,
    renderDistance: number,
    callbacks: ChunkManagerCallbacks = {},
  ) {
    this.opaqueMat = opaqueMat;
    this.cutoutMat = cutoutMat;
    this.waterMat = waterMat;
    this.renderDistance = renderDistance;
    this.callbacks = callbacks;

    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const workerCount = Math.min(4, Math.max(2, cores - 1));
    for (let i = 0; i < workerCount; i++) {
      const worker = new Worker(new URL('./chunkWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<ChunkResponse>) => this.handleWorkerResponse(e.data);
      this.workers.push(worker);
    }
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public setCallbacks(callbacks: ChunkManagerCallbacks): void {
    this.callbacks = callbacks;
  }

  public setRenderDistance(dist: number): void {
    if (this.renderDistance === dist) return;
    this.renderDistance = dist;
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    const pcx = Number.isFinite(this.lastCenterCx) ? this.lastCenterCx : 0;
    const pcz = Number.isFinite(this.lastCenterCz) ? this.lastCenterCz : 0;
    for (const chunk of this.chunks.values()) {
      const near = Math.abs(chunk.cx - pcx) <= 3 && Math.abs(chunk.cz - pcz) <= 3;
      if (chunk.opaqueMesh) {
        chunk.opaqueMesh.castShadow = enabled && near;
        chunk.opaqueMesh.receiveShadow = enabled;
      }
      if (chunk.cutoutMesh) {
        chunk.cutoutMesh.castShadow = enabled && near;
        chunk.cutoutMesh.receiveShadow = enabled;
      }
    }
  }

  public addPropBox(id: string, box: PropBox): void {
    this.removePropBox(id);
    box.id = id;
    this.propBoxes.set(id, box);
    const cx0 = Math.floor(box.minX / CHUNK_SIZE);
    const cx1 = Math.floor(box.maxX / CHUNK_SIZE);
    const cz0 = Math.floor(box.minZ / CHUNK_SIZE);
    const cz1 = Math.floor(box.maxZ / CHUNK_SIZE);
    const keys: string[] = [];
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = this.key(cx, cz);
        keys.push(k);
        let bucket = this.propGrid.get(k);
        if (!bucket) {
          bucket = new Set<string>();
          this.propGrid.set(k, bucket);
        }
        bucket.add(id);
      }
    }
    this.boxChunks.set(id, keys);
  }

  public removePropBox(id: string): void {
    this.propBoxes.delete(id);
    const keys = this.boxChunks.get(id);
    if (!keys) return;
    for (const k of keys) {
      this.propGrid.get(k)?.delete(id);
    }
    this.boxChunks.delete(id);
  }

  public setPropBoxActive(id: string, active: boolean): void {
    const b = this.propBoxes.get(id);
    if (b) b.active = active;
  }

  public getPropBoxesNear(box: AABB): PropBox[] {
    const out: PropBox[] = [];
    const seen = new Set<string>();
    const cx0 = Math.floor(box.minX / CHUNK_SIZE);
    const cx1 = Math.floor(box.maxX / CHUNK_SIZE);
    const cz0 = Math.floor(box.minZ / CHUNK_SIZE);
    const cz1 = Math.floor(box.maxZ / CHUNK_SIZE);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = this.propGrid.get(this.key(cx, cz));
        if (!bucket) continue;
        for (const id of bucket) {
          if (seen.has(id)) continue;
          seen.add(id);
          const prop = this.propBoxes.get(id);
          if (!prop || !prop.active) continue;
          if (
            prop.maxX > box.minX &&
            prop.minX < box.maxX &&
            prop.maxY > box.minY &&
            prop.minY < box.maxY &&
            prop.maxZ > box.minZ &&
            prop.minZ < box.maxZ
          ) {
            out.push(prop);
          }
        }
      }
    }
    return out;
  }

  public getAllChunksCount(): number {
    return this.chunks.size;
  }

  public isChunkLoaded(wx: number, wz: number): boolean {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    return this.chunks.has(this.key(cx, cz));
  }

  /** True when every chunk touched by [wx-pad..wx+pad] × [wz-pad..wz+pad] is integrated. */
  public isAreaLoaded(wx: number, wz: number, pad = 0.5): boolean {
    const x0 = Math.floor((wx - pad) / CHUNK_SIZE);
    const x1 = Math.floor((wx + pad) / CHUNK_SIZE);
    const z0 = Math.floor((wz - pad) / CHUNK_SIZE);
    const z1 = Math.floor((wz + pad) / CHUNK_SIZE);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.chunks.has(this.key(cx, cz))) return false;
      }
    }
    return true;
  }

  /** Drain ready worker chunks into the world (up to `limit` per call). */
  public pumpReadyQueue(limit = 8): number {
    let processed = 0;
    while (this.readyQueue.length > 0 && processed < limit) {
      const res = this.readyQueue.shift()!;
      this.integrateChunk(res);
      processed++;
    }
    return processed;
  }

  /**
   * Resolve once every chunk in the (2r+1)² square around (wx,wz) is integrated.
   * Used by fast travel / respawn / save-load before validating the landing spot.
   */
  public awaitChunksAround(wx: number, wz: number, radiusChunks = 1): Promise<void> {
    const pcx = Math.floor(wx / CHUNK_SIZE);
    const pcz = Math.floor(wz / CHUNK_SIZE);
    const ensure = (): void => {
      for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
        for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const k = this.key(cx, cz);
          if (!this.chunks.has(k) && !this.pending.has(k)) {
            this.requestChunk(cx, cz);
          }
        }
      }
    };
    const done = (): boolean => {
      for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
        for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
          if (!this.chunks.has(this.key(pcx + dx, pcz + dz))) return false;
        }
      }
      return true;
    };

    ensure();
    return new Promise<void>((resolve) => {
      const check = (): void => {
        this.pumpReadyQueue(16);
        ensure();
        if (done()) {
          resolve();
          return;
        }
        window.setTimeout(check, 16);
      };
      check();
    });
  }

  public getLoadProgress(
    centerX: number,
    centerZ: number,
    radius: number,
  ): { loaded: number; total: number; ratio: number } {
    const pcx = Math.floor(centerX / CHUNK_SIZE);
    const pcz = Math.floor(centerZ / CHUNK_SIZE);
    let total = 0;
    let loaded = 0;
    const maxD2 = radius * radius + 1;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > maxD2) continue;
        total++;
        if (this.chunks.has(this.key(pcx + dx, pcz + dz))) {
          loaded++;
        }
      }
    }
    return {
      loaded,
      total,
      ratio: total > 0 ? loaded / total : 1,
    };
  }

  public update(playerX: number, playerZ: number, uploadBudget = 4): void {
    // Process up to `uploadBudget` ready worker chunk meshes per frame to avoid hitches
    this.pumpReadyQueue(uploadBudget);

    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    if (pcx === this.lastCenterCx && pcz === this.lastCenterCz) return;
    this.lastCenterCx = pcx;
    this.lastCenterCz = pcz;

    // Update shadow-casting flags so only nearby chunks enter the shadow pass
    if (this.shadowsEnabled) {
      for (const chunk of this.chunks.values()) {
        const near = Math.abs(chunk.cx - pcx) <= 3 && Math.abs(chunk.cz - pcz) <= 3;
        if (chunk.opaqueMesh) chunk.opaqueMesh.castShadow = near;
        if (chunk.cutoutMesh) chunk.cutoutMesh.castShadow = near;
      }
    }

    const r = this.renderDistance;
    const unloadR = r + 1;

    // Unload distant chunks
    for (const [k, entry] of this.chunks) {
      const dx = entry.cx - pcx;
      const dz = entry.cz - pcz;
      if (dx * dx + dz * dz > unloadR * unloadR) {
        this.disposeChunk(entry);
        this.chunks.delete(k);
        this.callbacks.onChunkUnloaded?.(entry.cx, entry.cz);
      }
    }

    // Queue needed chunks ordered nearest-first
    const needed: Array<{ cx: number; cz: number; d2: number }> = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r + 1) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        const k = this.key(cx, cz);
        if (!this.chunks.has(k) && !this.pending.has(k)) {
          needed.push({ cx, cz, d2 });
        }
      }
    }

    needed.sort((a, b) => a.d2 - b.d2);
    for (const item of needed) {
      this.requestChunk(item.cx, item.cz);
    }
  }

  public preloadRadius(centerX: number, centerZ: number, radius: number): void {
    const pcx = Math.floor(centerX / CHUNK_SIZE);
    const pcz = Math.floor(centerZ / CHUNK_SIZE);
    const prevR = this.renderDistance;
    this.renderDistance = Math.max(prevR, radius);
    this.update(centerX, centerZ);
    this.renderDistance = prevR;
    this.lastCenterCx = pcx;
    this.lastCenterCz = pcz;
  }

  private requestChunk(cx: number, cz: number): void {
    const k = this.key(cx, cz);
    this.pending.add(k);
    const ov = this.overrides.get(k);
    const req: ChunkRequest = {
      type: 'generate',
      cx,
      cz,
      seed: WORLD_SEED,
      overrides: ov ? Array.from(ov.entries()) : undefined,
    };
    const worker = this.workers[this.nextWorker];
    this.nextWorker = (this.nextWorker + 1) % this.workers.length;
    worker.postMessage(req);
  }

  private handleWorkerResponse(res: ChunkResponse): void {
    this.readyQueue.push(res);
  }

  private integrateChunk(res: ChunkResponse): void {
    const k = this.key(res.cx, res.cz);
    this.pending.delete(k);

    const prev = this.chunks.get(k);
    if (prev) {
      this.disposeChunk(prev);
      this.chunks.delete(k);
    }

    const group = new THREE.Group();
    group.position.set(res.cx * CHUNK_SIZE, 0, res.cz * CHUNK_SIZE);

    const pcx = Number.isFinite(this.lastCenterCx) ? this.lastCenterCx : 0;
    const pcz = Number.isFinite(this.lastCenterCz) ? this.lastCenterCz : 0;
    const castNear = this.shadowsEnabled && Math.abs(res.cx - pcx) <= 3 && Math.abs(res.cz - pcz) <= 3;

    const entry: ChunkEntry = {
      cx: res.cx,
      cz: res.cz,
      voxels: res.voxels,
      trees: res.trees,
      group,
    };

    const opaqueGeo = buildGeometry(res.opaque);
    if (opaqueGeo) {
      const m = new THREE.Mesh(opaqueGeo, this.opaqueMat);
      m.castShadow = castNear;
      m.receiveShadow = this.shadowsEnabled;
      m.frustumCulled = true;
      group.add(m);
      entry.opaqueMesh = m;
    }

    const cutoutGeo = buildGeometry(res.cutout);
    if (cutoutGeo) {
      const m = new THREE.Mesh(cutoutGeo, this.cutoutMat);
      m.castShadow = castNear;
      m.receiveShadow = this.shadowsEnabled;
      m.frustumCulled = true;
      group.add(m);
      entry.cutoutMesh = m;
    }

    const waterGeo = buildGeometry(res.water);
    if (waterGeo) {
      const m = new THREE.Mesh(waterGeo, this.waterMat);
      m.receiveShadow = true;
      m.renderOrder = 2;
      m.frustumCulled = true;
      group.add(m);
      entry.waterMesh = m;
    }

    this.chunks.set(k, entry);
    this.group.add(group);

    this.callbacks.onChunkLoaded?.(res.cx, res.cz, res.trees);
  }

  private disposeChunk(entry: ChunkEntry): void {
    this.group.remove(entry.group);
    entry.opaqueMesh?.geometry.dispose();
    entry.cutoutMesh?.geometry.dispose();
    entry.waterMesh?.geometry.dispose();
  }

  public getBlock(wx: number, wy: number, wz: number): BlockId {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    if (iy < 0) return BlockId.STONE;
    if (iy >= CHUNK_HEIGHT) return BlockId.AIR;

    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const entry = this.chunks.get(this.key(cx, cz));
    if (!entry) {
      // Unknown/unloaded chunks are a solid barrier: collision and rays must never treat
      // terrain-only fallback data as truth (prevents ghost walls / embedding on load).
      return BlockId.STONE;
    }

    const lx = ix - cx * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;
    return entry.voxels[localIndex(lx, iy, lz)] as BlockId;
  }

  public setBlock(wx: number, wy: number, wz: number, id: BlockId): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    if (iy < 0 || iy >= CHUNK_HEIGHT) return;

    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const k = this.key(cx, cz);
    const lx = ix - cx * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;
    const idx = localIndex(lx, iy, lz);

    let ov = this.overrides.get(k);
    if (!ov) {
      ov = new Map<number, number>();
      this.overrides.set(k, ov);
    }
    ov.set(idx, id);

    const entry = this.chunks.get(k);
    if (entry) {
      entry.voxels[idx] = id;
      this.requestChunk(cx, cz);
      // Rebuild adjacent chunk if block sits on a chunk boundary so faces/AO stay seamless
      if (lx === 0 && this.chunks.has(this.key(cx - 1, cz))) this.requestChunk(cx - 1, cz);
      else if (lx === CHUNK_SIZE - 1 && this.chunks.has(this.key(cx + 1, cz))) this.requestChunk(cx + 1, cz);
      if (lz === 0 && this.chunks.has(this.key(cx, cz - 1))) this.requestChunk(cx, cz - 1);
      else if (lz === CHUNK_SIZE - 1 && this.chunks.has(this.key(cx, cz + 1))) this.requestChunk(cx, cz + 1);
    }
  }

  public getBlockLightAt(wx: number, wy: number, wz: number): number {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    let blk = 0;
    for (let dy = -2; dy <= 3; dy++) {
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const id = this.getBlock(ix + dx, iy + dy, iz + dz);
          if (id === BlockId.LANTERN_BLOCK || id === BlockId.TORCH_BLOCK) {
            const dist = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
            const emit = id === BlockId.LANTERN_BLOCK ? 15 : 14;
            blk = Math.max(blk, emit - dist);
          }
        }
      }
    }
    return blk;
  }

  public getLightLevelAt(wx: number, wy: number, wz: number): number {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    let sky = 15;
    for (let y = iy + 1; y < Math.min(CHUNK_HEIGHT, iy + 18); y++) {
      if (isSolidBlock(this.getBlock(ix, y, iz))) {
        sky = 4;
        break;
      }
    }
    return Math.max(sky, this.getBlockLightAt(ix, iy, iz));
  }

  public exportOverrides(): Array<[string, Array<[number, number]>]> {
    const out: Array<[string, Array<[number, number]>]> = [];
    for (const [k, map] of this.overrides.entries()) {
      if (map.size > 0) {
        out.push([k, Array.from(map.entries())]);
      }
    }
    return out;
  }

  public importOverrides(data: Array<[string, Array<[number, number]>]>): void {
    this.overrides.clear();
    for (const [k, entries] of data) {
      this.overrides.set(k, new Map<number, number>(entries));
      const [cxStr, czStr] = k.split(',');
      const cx = Number(cxStr);
      const cz = Number(czStr);
      if (this.chunks.has(k)) {
        this.requestChunk(cx, cz);
      }
    }
  }

  public clearOverrides(): void {
    this.overrides.clear();
    for (const entry of this.chunks.values()) {
      this.requestChunk(entry.cx, entry.cz);
    }
  }

  public isSolid(wx: number, wy: number, wz: number): boolean {
    return isSolidBlock(this.getBlock(wx, wy, wz));
  }

  public getSurfaceTypeAt(wx: number, wy: number, wz: number): SurfaceType {
    const inside = this.getBlock(wx, wy + 0.15, wz);
    if (inside === BlockId.WATER) return 'water';
    const below = this.getBlock(wx, wy - 0.15, wz);
    const info = BLOCK_INFO[below];
    return info ? info.surfaceType : 'grass';
  }

  public dispose(): void {
    for (const worker of this.workers) worker.terminate();
    this.workers.length = 0;
    for (const entry of this.chunks.values()) this.disposeChunk(entry);
    this.chunks.clear();
  }
}
