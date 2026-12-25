import { CHUNK_HEIGHT, CHUNK_SIZE } from '../config';
import type { MeshBuffers } from '../types';
import { BLOCK_INFO, BlockId, isCutoutBlock, isOpaqueBlock } from './blocks';

interface BuildBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  tiles: number[];
  colors: number[];
  emissives: number[];
  indices: number[];
}

function createBuildBuffers(): BuildBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    tiles: [],
    colors: [],
    emissives: [],
    indices: [],
  };
}

function finalizeBuffers(b: BuildBuffers): MeshBuffers {
  return {
    positions: new Float32Array(b.positions),
    normals: new Float32Array(b.normals),
    uvs: new Float32Array(b.uvs),
    tiles: new Float32Array(b.tiles),
    colors: new Float32Array(b.colors),
    emissives: new Float32Array(b.emissives),
    indices: new Uint32Array(b.indices),
  };
}

type Layer = 'opaque' | 'cutout' | 'water';

interface MaskCell {
  id: number;
  ao0: number;
  ao1: number;
  ao2: number;
  ao3: number;
  tx: number;
  ty: number;
  tint: number;
  lightQ: number;
  warm: boolean;
  emissive: number;
  rotY: boolean;
}

function getBlockEmissiveStrength(id: number): number {
  if (id === BlockId.NEON_PINK || id === BlockId.NEON_CYAN) return 1.85;
  if (id === BlockId.TORCH_BLOCK) return 1.55;
  if (id === BlockId.LANTERN_BLOCK) return 1.45;
  if (id === BlockId.ENCHANT_TABLE) return 0.65;
  return 0.0;
}

const AO_CURVE = [0.56, 0.74, 0.88, 1.0];

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

function getBlockLayer(id: number): Layer | null {
  if (id === BlockId.AIR) return null;
  if (id === BlockId.WATER) return 'water';
  if (isCutoutBlock(id)) return 'cutout';
  if (isOpaqueBlock(id)) return 'opaque';
  return null;
}

function getFaceTile(id: number, axis: number, dir: number): { tx: number; ty: number } {
  const info = BLOCK_INFO[id as BlockId];
  if (!info) return { tx: 0, ty: 0 };
  if (axis === 1 && dir === 1) return info.top;
  if (axis === 1 && dir === -1) return info.bottom;
  return info.side;
}

function getFaceShade(axis: number, dir: number): number {
  if (axis === 1 && dir === 1) return 1.0; // top
  if (axis === 1 && dir === -1) return 0.72; // bottom
  if (axis === 0) return 0.86; // X sides
  return 0.91; // Z sides
}

export function meshChunk(
  voxels: Uint8Array,
  cx: number,
  cz: number,
  sampleNeighbor: (wx: number, wy: number, wz: number) => number,
  lightMap?: Uint8Array,
): { opaque: MeshBuffers; cutout: MeshBuffers; water: MeshBuffers } {
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  const getVoxel = (lx: number, ly: number, lz: number): number => {
    if (ly < 0) return BlockId.STONE;
    if (ly >= CHUNK_HEIGHT) return BlockId.AIR;
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      return voxels[(ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
    }
    return sampleNeighbor(baseX + lx, ly, baseZ + lz);
  };

  const getLight = (lx: number, ly: number, lz: number): { sky: number; blk: number } => {
    if (!lightMap || ly >= CHUNK_HEIGHT) return { sky: 15, blk: 0 };
    if (ly < 0) return { sky: 0, blk: 0 };
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) {
      let sky = 15;
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const topY = Math.min(CHUNK_HEIGHT, ly + 20);
      for (let y = ly + 1; y < topY; y++) {
        if (isOpaqueBlock(sampleNeighbor(wx, y, wz))) {
          sky = 5;
          break;
        }
      }
      const cxL = Math.max(0, Math.min(CHUNK_SIZE - 1, lx));
      const czL = Math.max(0, Math.min(CHUNK_SIZE - 1, lz));
      const cyL = Math.min(CHUNK_HEIGHT - 1, ly + 1);
      const blk = lightMap[(cyL * CHUNK_SIZE + czL) * CHUNK_SIZE + cxL] & 0x0f;
      return { sky, blk };
    }
    const packed = lightMap[(ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
    return { sky: (packed >> 4) & 0x0f, blk: packed & 0x0f };
  };

  const isOccluding = (id: number): boolean => isOpaqueBlock(id);

  const dims = [CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_SIZE];
  const outputs: Record<Layer, BuildBuffers> = {
    opaque: createBuildBuffers(),
    cutout: createBuildBuffers(),
    water: createBuildBuffers(),
  };

  const layers: Layer[] = ['opaque', 'cutout', 'water'];

  for (const layer of layers) {
    const out = outputs[layer];

    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3;
      const v = (d + 2) % 3;
      const x = [0, 0, 0];
      const q = [0, 0, 0];
      q[d] = 1;

      const maskWidth = dims[u];
      const maskHeight = dims[v];

      for (const dir of [1, -1]) {
        const mask: Array<MaskCell | null> = new Array(maskWidth * maskHeight).fill(null);

        for (x[d] = 0; x[d] < dims[d]; x[d]++) {
          let hasAny = false;

          for (x[v] = 0; x[v] < dims[v]; x[v]++) {
            for (x[u] = 0; x[u] < dims[u]; x[u]++) {
              const id = getVoxel(x[0], x[1], x[2]);
              const cellLayer = getBlockLayer(id);
              const idx = x[v] * maskWidth + x[u];

              if (cellLayer !== layer) {
                mask[idx] = null;
                continue;
              }

              const nId = getVoxel(x[0] + q[0] * dir, x[1] + q[1] * dir, x[2] + q[2] * dir);

              let visible = false;
              if (layer === 'opaque') {
                visible = !isOccluding(nId);
              } else if (layer === 'cutout') {
                visible = nId !== id && !isOccluding(nId);
              } else {
                // water: hide interior water-water faces and faces against opaque blocks
                visible = nId !== BlockId.WATER && !isOccluding(nId);
              }

              if (!visible) {
                mask[idx] = null;
                continue;
              }

              const tile = getFaceTile(id, d, dir);
              let ao0 = 3;
              let ao1 = 3;
              let ao2 = 3;
              let ao3 = 3;

              const bx = x[0] + q[0] * dir;
              const by = x[1] + q[1] * dir;
              const bz = x[2] + q[2] * dir;
              const emissive = getBlockEmissiveStrength(id);
              const lt = getLight(bx, by, bz);
              const maxL = Math.max(lt.sky, lt.blk);
              // Quantize light level in steps of 2 for strong greedy merging + crisp cave shadows
              const lightQ = emissive > 0 ? 15 : Math.min(15, Math.floor((maxL + 1) / 2) * 2);
              const warm = lt.blk > lt.sky;

              let rotY = false;
              if (d === 1 && id === BlockId.ROAD_STRIPE) {
                const hasXStripe =
                  getVoxel(x[0] - 1, x[1], x[2]) === BlockId.ROAD_STRIPE ||
                  getVoxel(x[0] + 1, x[1], x[2]) === BlockId.ROAD_STRIPE;
                const hasZStripe =
                  getVoxel(x[0], x[1], x[2] - 1) === BlockId.ROAD_STRIPE ||
                  getVoxel(x[0], x[1], x[2] + 1) === BlockId.ROAD_STRIPE;
                if (hasZStripe && !hasXStripe) {
                  rotY = true;
                } else if (!hasXStripe && !hasZStripe) {
                  const wz = baseZ + x[2];
                  const mz = ((wz + 4) % 32 + 32) % 32;
                  rotY = mz === 1 || mz === 6;
                }
              }

              if (layer === 'opaque') {
                const sampleOcc = (du: number, dv: number): boolean => {
                  const p = [bx, by, bz];
                  p[u] += du;
                  p[v] += dv;
                  return isOccluding(getVoxel(p[0], p[1], p[2]));
                };

                ao0 = vertexAO(sampleOcc(-1, 0), sampleOcc(0, -1), sampleOcc(-1, -1));
                ao1 = vertexAO(sampleOcc(1, 0), sampleOcc(0, -1), sampleOcc(1, -1));
                ao2 = vertexAO(sampleOcc(1, 0), sampleOcc(0, 1), sampleOcc(1, 1));
                ao3 = vertexAO(sampleOcc(-1, 0), sampleOcc(0, 1), sampleOcc(-1, 1));
              }

              mask[idx] = {
                id,
                ao0,
                ao1,
                ao2,
                ao3,
                tx: tile.tx,
                ty: tile.ty,
                tint: getFaceShade(d, dir),
                lightQ,
                warm,
                emissive,
                rotY,
              };
              hasAny = true;
            }
          }

          if (!hasAny) continue;

          // Greedy merge matching cells across mask
          for (let j = 0; j < maskHeight; j++) {
            for (let i = 0; i < maskWidth; ) {
              const cell = mask[j * maskWidth + i];
              if (!cell) {
                i++;
                continue;
              }

              const same = (other: MaskCell | null): boolean =>
                other !== null &&
                other.id === cell.id &&
                other.tx === cell.tx &&
                other.ty === cell.ty &&
                other.ao0 === cell.ao0 &&
                other.ao1 === cell.ao1 &&
                other.ao2 === cell.ao2 &&
                other.ao3 === cell.ao3 &&
                other.lightQ === cell.lightQ &&
                other.warm === cell.warm &&
                other.emissive === cell.emissive &&
                other.rotY === cell.rotY;

              let w = 1;
              while (i + w < maskWidth && same(mask[j * maskWidth + i + w])) {
                w++;
              }

              let h = 1;
              outer: while (j + h < maskHeight) {
                for (let k = 0; k < w; k++) {
                  if (!same(mask[(j + h) * maskWidth + i + k])) break outer;
                }
                h++;
              }

              // Clear merged region
              for (let l = 0; l < h; l++) {
                for (let k = 0; k < w; k++) {
                  mask[(j + l) * maskWidth + i + k] = null;
                }
              }

              // Emit quad corners in world-local chunk space
              const pos = [0, 0, 0];
              pos[d] = x[d] + (dir === 1 ? 1 : 0);
              pos[u] = i;
              pos[v] = j;

              const duVec = [0, 0, 0];
              const dvVec = [0, 0, 0];
              duVec[u] = w;
              dvVec[v] = h;

              // Slightly recess top flat water surface so shoreline banks look crisp
              let yOffset = 0;
              if (layer === 'water' && d === 1 && dir === 1) {
                yOffset = -0.14;
              }

              const c0: [number, number, number] = [pos[0], pos[1] + yOffset, pos[2]];
              const c1: [number, number, number] = [
                pos[0] + duVec[0],
                pos[1] + duVec[1] + yOffset,
                pos[2] + duVec[2],
              ];
              const c2: [number, number, number] = [
                pos[0] + duVec[0] + dvVec[0],
                pos[1] + duVec[1] + dvVec[1] + yOffset,
                pos[2] + duVec[2] + dvVec[2],
              ];
              const c3: [number, number, number] = [
                pos[0] + dvVec[0],
                pos[1] + dvVec[1] + yOffset,
                pos[2] + dvVec[2],
              ];

              const normal: [number, number, number] = [0, 0, 0];
              normal[d] = dir;

              // Compute UVs so textures are oriented upright on every face
              let uv0: [number, number];
              let uv1: [number, number];
              let uv2: [number, number];
              let uv3: [number, number];

              if (d === 0) {
                // X face: u=Y, v=Z (flip so Y goes up in atlas where flipY=false -> v=0 is top!)
                uv0 = [0, w];
                uv1 = [0, 0];
                uv2 = [h, 0];
                uv3 = [h, w];
              } else if (d === 2) {
                // Z face: u=X, v=Y
                uv0 = [0, h];
                uv1 = [w, h];
                uv2 = [w, 0];
                uv3 = [0, 0];
              } else {
                // Y face: u=Z, v=X
                if (cell.rotY) {
                  uv0 = [0, 0];
                  uv1 = [0, w];
                  uv2 = [h, w];
                  uv3 = [h, 0];
                } else {
                  uv0 = [0, 0];
                  uv1 = [w, 0];
                  uv2 = [w, h];
                  uv3 = [0, h];
                }
              }

              const vertBase = out.positions.length / 3;
              const aos = [cell.ao0, cell.ao1, cell.ao2, cell.ao3];
              const corners = [c0, c1, c2, c3];
              const uvs = [uv0, uv1, uv2, uv3];

              const lightCurve = Math.max(0.22, Math.pow(0.87, 15 - cell.lightQ));
              const rMul = cell.warm ? 1.07 : 1.0;
              const gMul = cell.warm ? 0.99 : 1.0;
              const bMul = cell.warm ? 0.84 : 1.0;

              for (let k = 0; k < 4; k++) {
                out.positions.push(corners[k][0], corners[k][1], corners[k][2]);
                out.normals.push(normal[0], normal[1], normal[2]);
                out.uvs.push(uvs[k][0], uvs[k][1]);
                out.tiles.push(cell.tx, cell.ty);
                const c = cell.tint * AO_CURVE[aos[k]] * lightCurve;
                out.colors.push(Math.min(1.15, c * rMul), c * gMul, c * bMul);
                out.emissives.push(cell.emissive);
              }

              // Winding order ensures outward-facing CCW normals
              // Note: (u,v) cyclic order (d+1, d+2) gives cross(du, dv) == +e_d!
              const flipDiag = cell.ao0 + cell.ao2 > cell.ao1 + cell.ao3;
              if (dir === 1) {
                if (flipDiag) {
                  out.indices.push(
                    vertBase + 0,
                    vertBase + 1,
                    vertBase + 2,
                    vertBase + 0,
                    vertBase + 2,
                    vertBase + 3,
                  );
                } else {
                  out.indices.push(
                    vertBase + 1,
                    vertBase + 2,
                    vertBase + 3,
                    vertBase + 1,
                    vertBase + 3,
                    vertBase + 0,
                  );
                }
              } else {
                if (flipDiag) {
                  out.indices.push(
                    vertBase + 0,
                    vertBase + 2,
                    vertBase + 1,
                    vertBase + 0,
                    vertBase + 3,
                    vertBase + 2,
                  );
                } else {
                  out.indices.push(
                    vertBase + 1,
                    vertBase + 3,
                    vertBase + 2,
                    vertBase + 1,
                    vertBase + 0,
                    vertBase + 3,
                  );
                }
              }

              i += w;
            }
          }
        }
      }
    }
  }

  return {
    opaque: finalizeBuffers(outputs.opaque),
    cutout: finalizeBuffers(outputs.cutout),
    water: finalizeBuffers(outputs.water),
  };
}
