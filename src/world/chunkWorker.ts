import type { ChunkRequest, ChunkResponse, MeshBuffers } from '../types';
import { meshChunk } from './greedyMesher';
import { computeChunkLight } from './lighting';
import { generateChunkData, sampleWorldBlock } from './terrainGen';

function collectTransfers(bufs: MeshBuffers, list: Transferable[]): void {
  list.push(
    bufs.positions.buffer,
    bufs.normals.buffer,
    bufs.uvs.buffer,
    bufs.tiles.buffer,
    bufs.colors.buffer,
    bufs.emissives.buffer,
    bufs.indices.buffer,
  );
}

self.onmessage = (event: MessageEvent<ChunkRequest>) => {
  const req = event.data;
  if (req.type !== 'generate') return;

  const { voxels, trees } = generateChunkData(req.cx, req.cz, req.seed, req.overrides);
  const lightMap = computeChunkLight(voxels);
  const meshes = meshChunk(
    voxels,
    req.cx,
    req.cz,
    (wx, wy, wz) => sampleWorldBlock(wx, wy, wz, req.seed),
    lightMap,
  );

  const response: ChunkResponse = {
    type: 'generated',
    cx: req.cx,
    cz: req.cz,
    voxels,
    opaque: meshes.opaque,
    cutout: meshes.cutout,
    water: meshes.water,
    trees,
  };

  const transfers: Transferable[] = [voxels.buffer];
  collectTransfers(meshes.opaque, transfers);
  collectTransfers(meshes.cutout, transfers);
  collectTransfers(meshes.water, transfers);

  (self as unknown as Worker).postMessage(response, transfers);
};
