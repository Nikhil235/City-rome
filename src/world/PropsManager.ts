import * as THREE from 'three';
import { raycastWorld } from '../player/Collision';
import type { TreeAnchor } from '../types';
import type { ChunkManager } from './ChunkManager';
import {
  COAST_HWY_GANTRY_Z,
  COAST_HWY_X0,
  COAST_HWY_X1,
  FERRIS_CENTER,
  FERRIS_RADIUS,
  METRO_AIRPLANE,
  METRO_CAUSEWAYS,
  METRO_CRANES,
  METRO_PALMS,
  METRO_TURNPIKE_BRIDGE,
  PIER_PLATFORM_X0,
  PIER_PLATFORM_X1,
  PIER_PLATFORM_Z0,
  PIER_PLATFORM_Z1,
  PIER_WALK_X0,
  PIER_WALK_X1,
  PIER_WALK_Z0,
  PIER_WALK_Z1,
  TURNPIKE_GANTRY_X,
  TURNPIKE_Z0,
  TURNPIKE_Z1,
} from './metroGen';
import {
  BELL_POS,
  BENCHES,
  BOATS,
  CARTS,
  DOCKS,
  FENCES,
  HOUSES,
  LANTERNS,
  PLANTERS,
  WATERWHEELS,
  WINDMILLS,
  type CardinalDir,
} from './villageLayout';

interface DoorState {
  id: string;
  pivot: THREE.Group;
  open: boolean;
  angle: number;
  targetAngle: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  boxId: string;
}

interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  color: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

function mergeColoredBoxes(specs: BoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  const euler = new THREE.Euler();
  const mat = new THREE.Matrix4();
  let vertOffset = 0;

  for (const s of specs) {
    const geo = new THREE.BoxGeometry(s.w, s.h, s.d);
    if (s.rx !== undefined || s.ry !== undefined || s.rz !== undefined) {
      euler.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0, 'YXZ');
      mat.makeRotationFromEuler(euler);
      geo.applyMatrix4(mat);
    }
    geo.translate(s.x, s.y, s.z);
    c.setHex(s.color);
    const pa = geo.attributes.position;
    const na = geo.attributes.normal;
    for (let i = 0; i < pa.count; i++) {
      positions.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      normals.push(na.getX(i), na.getY(i), na.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) indices.push(geo.index.getX(i) + vertOffset);
    }
    vertOffset += pa.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);
  return merged;
}

/** Beam between two world points: local Z runs along the beam, local X stays horizontal. */
function beamSpec(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  thick: number,
  color: number,
  width = thick,
  height = thick,
): BoxSpec {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const len = Math.max(0.001, Math.hypot(dx, dy, dz));
  return {
    w: width,
    h: height,
    d: len,
    x: (x1 + x2) / 2,
    y: (y1 + y2) / 2,
    z: (z1 + z2) / 2,
    rx: -Math.asin(Math.max(-1, Math.min(1, dy / len))),
    ry: Math.atan2(dx, dz),
    color,
  };
}

function pushBeam(
  specs: BoxSpec[],
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  thick: number,
  color: number,
  width = thick,
  height = thick,
): void {
  specs.push(beamSpec(x1, y1, z1, x2, y2, z2, thick, color, width, height));
}

// Metro palette (hex for merged vertex-colored meshes)
const MC = {
  concrete: 0xd9d6cf,
  concreteTop: 0xe9e5dc,
  rail: 0xe8edf3,
  steel: 0x9aa6b5,
  darkSteel: 0x334155,
  cable: 0xf3f6fa,
  bridgeOrange: 0xf47b3a,
  signGreen: 0x15803d,
  signWhite: 0xf8fafc,
  lampGlow: 0xfff0b0,
  pink: 0xff4fa3,
  cyan: 0x2ee6ff,
  yellow: 0xffd45e,
  red: 0xff3b3b,
} as const;

const MAX_TREES = 1400;
const CANOPY_TIERS_PER_TREE = 4;
const MAX_CANOPY_BLOCKS = MAX_TREES * CANOPY_TIERS_PER_TREE;

export class PropsManager {
  public readonly group = new THREE.Group();

  private readonly trunkInst: THREE.InstancedMesh;
  private readonly canopyInst: THREE.InstancedMesh;
  private readonly chunkTrees = new Map<string, TreeAnchor[]>();
  private readonly treeHp = new Map<string, number>();
  private treesDirty = false;
  private shadowsEnabled = true;

  public readonly lanternPositions: THREE.Vector3[] = [];
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly bellPivot = new THREE.Group();
  private bellAngle = 0;
  private bellVel = 0;
  public shadowDirty = true;

  private readonly waterwheelPivots: THREE.Group[] = [];
  private readonly windmillSailPivots: THREE.Group[] = [];

  private readonly ferrisWheelPivot = new THREE.Group();
  private ferrisGondolaInst: THREE.InstancedMesh | null = null;
  private ferrisAngle = 0;

  private readonly doors = new Map<string, DoorState>();
  private readonly chunks: ChunkManager;

  constructor(chunks: ChunkManager) {
    this.chunks = chunks;

    const trunkGeo = new THREE.BoxGeometry(1.5, 1, 1.5);
    trunkGeo.translate(0, 0.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
    this.trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, MAX_TREES);
    this.trunkInst.castShadow = true;
    this.trunkInst.receiveShadow = true;
    this.trunkInst.count = 0;
    this.trunkInst.frustumCulled = false;
    this.group.add(this.trunkInst);

    const canopyGeo = new THREE.BoxGeometry(1, 1, 1);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, MAX_CANOPY_BLOCKS);
    this.canopyInst.castShadow = true;
    this.canopyInst.receiveShadow = true;
    this.canopyInst.count = 0;
    this.canopyInst.frustumCulled = false;
    this.group.add(this.canopyInst);

    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd07a,
      emissive: new THREE.Color(0xff9c36),
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });

    this.buildBell();
    this.buildDoors();
    this.buildPlanters();
    this.buildBenches();
    this.buildFences();
    this.buildLanterns();
    this.buildBoatsAndCarts();
    this.buildDockCrates();
    this.buildWaterwheels();
    this.buildWindmills();
    this.buildMetroCity();
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    this.trunkInst.castShadow = enabled;
    this.trunkInst.receiveShadow = enabled;
    this.canopyInst.castShadow = enabled;
    this.canopyInst.receiveShadow = enabled;
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== this.trunkInst && obj !== this.canopyInst) {
        obj.castShadow = enabled;
        obj.receiveShadow = enabled;
      }
    });
    this.shadowDirty = true;
  }

  public setLanternGlow(nightFactor: number): void {
    this.lanternGlowMat.emissiveIntensity = 0.35 + nightFactor * 2.8;
  }

  public onChunkLoaded(cx: number, cz: number, trees: TreeAnchor[]): void {
    const key = `${cx},${cz}`;
    const prev = this.chunkTrees.get(key);
    if (prev) {
      for (let i = 0; i < prev.length; i++) {
        this.chunks.removePropBox(`tree_${key}_${i}`);
      }
    }

    this.chunkTrees.set(key, trees);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const r = 0.32;
      this.chunks.addPropBox(`tree_${key}_${i}`, {
        minX: t.x - r,
        minY: t.y,
        minZ: t.z - r,
        maxX: t.x + r,
        maxY: t.y + t.height,
        maxZ: t.z + r,
        surface: 'wood',
        active: true,
      });
    }
    this.treesDirty = true;
    this.shadowDirty = true;
  }

  public onChunkUnloaded(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    const prev = this.chunkTrees.get(key);
    if (prev) {
      for (let i = 0; i < prev.length; i++) {
        this.chunks.removePropBox(`tree_${key}_${i}`);
        this.treeHp.delete(this.getTreeKey(prev[i]));
      }
      this.chunkTrees.delete(key);
      this.treesDirty = true;
    }
  }

  private getTreeKey(t: TreeAnchor): string {
    return `${Math.round(t.x)}_${Math.round(t.z)}`;
  }

  private intersectRayAABB(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    maxDist: number,
  ): number | null {
    let tmin = 0;
    let tmax = maxDist;

    const axes: Array<[number, number, number, number]> = [
      [ox, dx, minX, maxX],
      [oy, dy, minY, maxY],
      [oz, dz, minZ, maxZ],
    ];
    for (const [o, d, mn, mx] of axes) {
      if (Math.abs(d) < 1e-6) {
        if (o < mn || o > mx) return null;
      } else {
        let t1 = (mn - o) / d;
        let t2 = (mx - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin >= 0 && tmin <= maxDist ? tmin : null;
  }

  private findTargetTree(
    eyePos: THREE.Vector3,
    forward: THREE.Vector3,
    maxDist = 5.2,
  ): { chunkKey: string; index: number; tree: TreeAnchor; dist: number } | null {
    let best: { chunkKey: string; index: number; tree: TreeAnchor; dist: number } | null = null;
    let bestDist = maxDist;

    for (const [chunkKey, trees] of this.chunkTrees.entries()) {
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        const dist = this.intersectRayAABB(
          eyePos.x,
          eyePos.y,
          eyePos.z,
          forward.x,
          forward.y,
          forward.z,
          t.x - 0.36,
          t.y - 0.15,
          t.z - 0.36,
          t.x + 0.36,
          t.y + t.height,
          t.z + 0.36,
          bestDist,
        );
        if (dist !== null && dist < bestDist) {
          bestDist = dist;
          best = { chunkKey, index: i, tree: t, dist };
        }
      }
    }
    if (!best) return null;

    // Trees can only be punched when the first world hit along the crosshair is a tree
    // (walls, props, vehicles and characters in front occlude the trunk).
    const witness = raycastWorld(this.chunks, eyePos, forward, best.dist + 0.35, {
      includeProps: true,
      includeObbs: true,
      includeEntities: true,
      ignoreEntityId: 'player',
    });
    if (!witness || witness.type !== 'prop' || !witness.id?.startsWith('tree_')) {
      return null;
    }
    return best;
  }

  public hasTreeInSight(
    eyePos: THREE.Vector3,
    forward: THREE.Vector3,
    maxDist = 5.2,
  ): { x: number; y: number; z: number } | null {
    const found = this.findTargetTree(eyePos, forward, maxDist);
    if (!found) return null;
    return {
      x: eyePos.x + forward.x * found.dist,
      y: eyePos.y + forward.y * found.dist,
      z: eyePos.z + forward.z * found.dist,
    };
  }

  public tryPunchTree(
    eyePos: THREE.Vector3,
    forward: THREE.Vector3,
    maxDist = 5.2,
    damage = 1,
  ): { hit: boolean; felled: boolean; x: number; y: number; z: number } {
    const found = this.findTargetTree(eyePos, forward, maxDist);
    if (!found) return { hit: false, felled: false, x: 0, y: 0, z: 0 };

    const hitX = eyePos.x + forward.x * found.dist;
    const hitY = eyePos.y + forward.y * found.dist;
    const hitZ = eyePos.z + forward.z * found.dist;
    const tKey = this.getTreeKey(found.tree);
    const nextHp = (this.treeHp.get(tKey) ?? 3) - damage;

    if (nextHp <= 0) {
      const trees = this.chunkTrees.get(found.chunkKey);
      if (trees) {
        const oldLen = trees.length;
        trees.splice(found.index, 1);
        for (let i = 0; i < oldLen; i++) {
          this.chunks.removePropBox(`tree_${found.chunkKey}_${i}`);
        }
        for (let i = 0; i < trees.length; i++) {
          const t = trees[i];
          const r = 0.32;
          this.chunks.addPropBox(`tree_${found.chunkKey}_${i}`, {
            minX: t.x - r,
            minY: t.y,
            minZ: t.z - r,
            maxX: t.x + r,
            maxY: t.y + t.height,
            maxZ: t.z + r,
            surface: 'wood',
            active: true,
          });
        }
      }
      this.treeHp.delete(tKey);
      this.treesDirty = true;
      this.shadowDirty = true;
      return { hit: true, felled: true, x: hitX, y: hitY, z: hitZ };
    }

    this.treeHp.set(tKey, nextHp);
    return { hit: true, felled: false, x: hitX, y: hitY, z: hitZ };
  }

  private rebuildTreeInstances(): void {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let tIdx = 0;
    let cIdx = 0;

    for (const trees of this.chunkTrees.values()) {
      for (const t of trees) {
        if (tIdx >= MAX_TREES || cIdx + CANOPY_TIERS_PER_TREE > MAX_CANOPY_BLOCKS) break;

        const girth = 0.85 + t.seed * 0.3;
        dummy.position.set(t.x, t.y - 0.5, t.z);
        dummy.rotation.set(0, (Math.floor(t.seed * 4) * Math.PI) / 2, 0);
        dummy.scale.set(girth, t.height * 0.82, girth);
        dummy.updateMatrix();
        this.trunkInst.setMatrixAt(tIdx, dummy.matrix);

        // Warm sunlit cedar bark
        const barkShade = 0.95 + t.seed * 0.3;
        color.setRGB(0.38 * barkShade, 0.25 * barkShade, 0.16 * barkShade);
        this.trunkInst.setColorAt(tIdx, color);
        tIdx++;

        const tiers = 3;
        const baseY = t.y + t.height * 0.36;
        const canopySpan = t.height * 0.65;
        for (let tier = 0; tier < tiers; tier++) {
          const frac = tier / (tiers - 1);
          const w = (5.4 - frac * 2.9) * (0.9 + t.seed * 0.2);
          const h = (canopySpan / tiers) * 1.18;
          const ox = Math.sin(t.seed * 31 + tier * 5.2) * 0.25;
          const oz = Math.cos(t.seed * 19 + tier * 4.1) * 0.25;
          dummy.position.set(t.x + ox, baseY + frac * canopySpan * 0.78, t.z + oz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(w, h, w);
          dummy.updateMatrix();
          this.canopyInst.setMatrixAt(cIdx, dummy.matrix);

          const greenVar = 0.92 + frac * 0.25 + (t.seed - 0.5) * 0.12;
          color.setRGB(0.18 * greenVar, 0.35 * greenVar, 0.19 * greenVar);
          this.canopyInst.setColorAt(cIdx, color);
          cIdx++;
        }

        dummy.position.set(t.x, baseY + canopySpan * 0.96, t.z);
        dummy.scale.set(1.5, 2.5, 1.5);
        dummy.updateMatrix();
        this.canopyInst.setMatrixAt(cIdx, dummy.matrix);
        color.setRGB(0.22, 0.40, 0.22);
        this.canopyInst.setColorAt(cIdx, color);
        cIdx++;
      }
    }

    this.trunkInst.count = tIdx;
    this.canopyInst.count = cIdx;
    this.trunkInst.instanceMatrix.needsUpdate = true;
    this.canopyInst.instanceMatrix.needsUpdate = true;
    if (this.trunkInst.instanceColor) this.trunkInst.instanceColor.needsUpdate = true;
    if (this.canopyInst.instanceColor) this.canopyInst.instanceColor.needsUpdate = true;
    this.treesDirty = false;
  }

  private buildBell(): void {
    const bellGeo = mergeColoredBoxes([
      { w: 0.18, h: 0.35, d: 0.18, x: 0, y: -0.18, z: 0, color: 0x5c3c22 },
      { w: 0.56, h: 0.45, d: 0.56, x: 0, y: -0.52, z: 0, color: 0xe3b444 },
      { w: 0.76, h: 0.22, d: 0.76, x: 0, y: -0.82, z: 0, color: 0xe3b444 },
      { w: 0.18, h: 0.22, d: 0.18, x: 0, y: -0.96, z: 0, color: 0x3b2818 },
    ]);
    const bellMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.6,
    });
    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    bellMesh.castShadow = this.shadowsEnabled;
    this.bellPivot.position.set(BELL_POS.hangingX, BELL_POS.hangingY + 0.7, BELL_POS.hangingZ);
    this.bellPivot.add(bellMesh);
    this.group.add(this.bellPivot);

    const bellR = 0.42;
    this.chunks.addPropBox('bell_body', {
      minX: BELL_POS.hangingX - bellR,
      maxX: BELL_POS.hangingX + bellR,
      minY: BELL_POS.hangingY - 0.45,
      maxY: BELL_POS.hangingY + 0.75,
      minZ: BELL_POS.hangingZ - bellR,
      maxZ: BELL_POS.hangingZ + bellR,
      surface: 'stone',
      active: true,
    });
  }

  public ringBell(): void {
    this.bellVel = 6.2;
    this.shadowDirty = true;
  }

  private doorBaseYaw(facing: CardinalDir): number {
    switch (facing) {
      case 'S': return 0;
      case 'N': return Math.PI;
      case 'E': return Math.PI / 2;
      case 'W': return -Math.PI / 2;
    }
  }

  private buildDoors(): void {
    const doorGeo = mergeColoredBoxes([
      { w: 0.96, h: 1.98, d: 0.14, x: 0.5, y: 0.99, z: 0, color: 0x8f5b34 },
      { w: 0.98, h: 0.16, d: 0.16, x: 0.5, y: 1.9, z: 0, color: 0x5c3a20 },
      { w: 0.46, h: 0.42, d: 0.16, x: 0.5, y: 1.46, z: 0, color: 0xa2cae0 },
      { w: 0.08, h: 0.08, d: 0.22, x: 0.84, y: 0.96, z: 0, color: 0xe6c05c },
    ]);
    const doorMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.06,
    });

    for (const h of HOUSES) {
      const pivot = new THREE.Group();
      const baseYaw = this.doorBaseYaw(h.facing);
      let hx = h.doorX;
      let hz = h.doorZ;
      if (h.facing === 'S') { hx = h.doorX; hz = h.doorZ + 0.5; }
      else if (h.facing === 'N') { hx = h.doorX + 1; hz = h.doorZ + 0.5; }
      else if (h.facing === 'E') { hx = h.doorX + 0.5; hz = h.doorZ + 1; }
      else { hx = h.doorX + 0.5; hz = h.doorZ; }

      pivot.position.set(hx, h.floorY + 1, hz);
      pivot.rotation.y = baseYaw;

      const mesh = new THREE.Mesh(doorGeo, doorMat);
      mesh.castShadow = this.shadowsEnabled;
      mesh.receiveShadow = true;
      pivot.add(mesh);
      this.group.add(pivot);

      const boxId = `door_${h.id}`;
      this.chunks.addPropBox(boxId, {
        minX: h.doorX, minY: h.floorY + 1, minZ: h.doorZ,
        maxX: h.doorX + 1, maxY: h.floorY + 3, maxZ: h.doorZ + 1,
        surface: 'wood', active: true,
      });

      this.doors.set(h.id, {
        id: h.id, pivot, open: false, angle: 0, targetAngle: 0,
        worldX: h.doorX + 0.5, worldY: h.floorY + 2, worldZ: h.doorZ + 0.5, boxId,
      });
    }
  }

  public toggleDoor(houseId: string): boolean | null {
    const d = this.doors.get(houseId);
    if (!d) return null;
    d.open = !d.open;
    d.targetAngle = d.open ? -Math.PI * 0.52 : 0;
    this.chunks.setPropBoxActive(d.boxId, !d.open);
    this.shadowDirty = true;
    return d.open;
  }

  public isDoorOpen(houseId: string): boolean {
    return this.doors.get(houseId)?.open ?? false;
  }

  public getDoors(): Array<{ id: string; x: number; y: number; z: number; open: boolean }> {
    return Array.from(this.doors.values()).map((d) => ({
      id: d.id, x: d.worldX, y: d.worldY, z: d.worldZ, open: d.open,
    }));
  }

  private buildPlanters(): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4e2c, roughness: 0.9 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x6c9c3a, roughness: 0.92 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xf0c954, roughness: 0.85 });

    const boxInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.96, 0.56, 0.96), woodMat, PLANTERS.length);
    const topInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.84, 0.14, 0.84), grassMat, PLANTERS.length);
    const tuftInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), flowerMat, PLANTERS.length);
    boxInst.castShadow = this.shadowsEnabled;
    boxInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    PLANTERS.forEach((p, i) => {
      dummy.position.set(p.x + 0.5, p.y + 0.28, p.z + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boxInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x + 0.5, p.y + 0.62, p.z + 0.5);
      dummy.updateMatrix();
      topInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x + 0.45 + ((i % 3) - 1) * 0.16, p.y + 0.78, p.z + 0.5);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);

      this.chunks.addPropBox(p.id, {
        minX: p.x + 0.04, minY: p.y, minZ: p.z + 0.04,
        maxX: p.x + 0.96, maxY: p.y + 0.68, maxZ: p.z + 0.96,
        surface: 'wood', active: true,
      });
    });

    this.group.add(boxInst, topInst, tuftInst);
  }

  private buildBenches(): void {
    const benchGeo = mergeColoredBoxes([
      { w: 1.0, h: 0.12, d: 0.58, x: 0, y: 0.48, z: 0, color: 0x99653c },
      { w: 0.09, h: 0.48, d: 0.48, x: -0.36, y: 0.24, z: 0, color: 0x633f22 },
      { w: 0.09, h: 0.48, d: 0.48, x: 0.36, y: 0.24, z: 0, color: 0x633f22 },
    ]);
    const benchInst = new THREE.InstancedMesh(
      benchGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      BENCHES.length,
    );
    benchInst.castShadow = this.shadowsEnabled;
    benchInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    BENCHES.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(b.length, 1, 1);
      dummy.updateMatrix();
      benchInst.setMatrixAt(i, dummy.matrix);

      const cos = Math.abs(Math.cos(b.yaw));
      const hx = cos > 0.5 ? b.length * 0.5 : 0.32;
      const hz = cos > 0.5 ? 0.32 : b.length * 0.5;
      this.chunks.addPropBox(b.id, {
        minX: b.x - hx, minY: b.y, minZ: b.z - hz,
        maxX: b.x + hx, maxY: b.y + 0.54, maxZ: b.z + hz,
        surface: 'wood', active: true,
      });
    });

    this.group.add(benchInst);
  }

  private buildFences(): void {
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x7d512e, roughness: 0.92 });
    const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1.02, 0.22), fenceMat, FENCES.length);
    const railTopInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, 0.14, 0.1), fenceMat, FENCES.length);
    const railBotInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, 0.14, 0.1), fenceMat, FENCES.length);
    postInst.castShadow = this.shadowsEnabled;

    const dummy = new THREE.Object3D();
    FENCES.forEach((f, i) => {
      dummy.position.set(f.x + 0.5, f.y + 0.51, f.z + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, f.axis === 'z' ? Math.PI / 2 : 0, 0);
      dummy.position.set(f.x + 0.5, f.y + 0.82, f.z + 0.5);
      dummy.updateMatrix();
      railTopInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x + 0.5, f.y + 0.42, f.z + 0.5);
      dummy.updateMatrix();
      railBotInst.setMatrixAt(i, dummy.matrix);

      // One merged panel collider per fence segment: post plus full-length rails
      // (rails extend along the fence axis and would otherwise be walk-through).
      const halfThick = 0.13;
      const alongX = f.axis === 'x';
      this.chunks.addPropBox(f.id, {
        minX: alongX ? f.x - 0.02 : f.x + 0.5 - halfThick,
        maxX: alongX ? f.x + 1.02 : f.x + 0.5 + halfThick,
        minY: f.y,
        maxY: f.y + 1.02,
        minZ: alongX ? f.z + 0.5 - halfThick : f.z - 0.02,
        maxZ: alongX ? f.z + 0.5 + halfThick : f.z + 1.02,
        surface: 'wood',
        active: true,
      });
    });

    this.group.add(postInst, railTopInst, railBotInst);
  }

  private buildLanterns(): void {
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.7, metalness: 0.45 });
    const bodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), this.lanternGlowMat, LANTERNS.length);
    const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.08, 0.36), ironMat, LANTERNS.length);
    const postPositions: THREE.Vector3[] = [];
    const dummy = new THREE.Object3D();

    LANTERNS.forEach((l, i) => {
      this.lanternPositions.push(new THREE.Vector3(l.x, l.y, l.z));
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(l.x, l.y + 0.2, l.z);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);

      if (l.id.startsWith('lantern_plaza_') || (l.id.startsWith('lantern_b') && !l.id.startsWith('lantern_bell_'))) {
        postPositions.push(new THREE.Vector3(l.x, l.y - 1.35, l.z));
        this.chunks.addPropBox(`${l.id}_post`, {
          minX: l.x - 0.09,
          maxX: l.x + 0.09,
          minY: l.y - 2.7,
          maxY: l.y,
          minZ: l.z - 0.09,
          maxZ: l.z + 0.09,
          surface: 'stone',
          active: true,
        });
      }

      // Lantern body + cap hull (matters for flying/vehicle clearance and rays).
      this.chunks.addPropBox(l.id, {
        minX: l.x - 0.18,
        maxX: l.x + 0.18,
        minY: l.y - 0.17,
        maxY: l.y + 0.24,
        minZ: l.z - 0.18,
        maxZ: l.z + 0.18,
        surface: 'stone',
        active: true,
      });
    });

    if (postPositions.length > 0) {
      const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 2.7, 0.14), ironMat, postPositions.length);
      postInst.castShadow = this.shadowsEnabled;
      postPositions.forEach((p, idx) => {
        dummy.position.copy(p);
        dummy.updateMatrix();
        postInst.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(postInst);
    }

    this.group.add(bodyInst, capInst);
  }

  private buildBoatsAndCarts(): void {
    // Moored wooden river boats (1 InstancedMesh)
    const boatGeo = mergeColoredBoxes([
      { w: 1.6, h: 0.35, d: 3.8, x: 0, y: 0.2, z: 0, color: 0x8f5f34 },
      { w: 0.22, h: 0.52, d: 3.8, x: -0.78, y: 0.45, z: 0, color: 0x6e4624 },
      { w: 0.22, h: 0.52, d: 3.8, x: 0.78, y: 0.45, z: 0, color: 0x6e4624 },
      { w: 1.78, h: 0.52, d: 0.26, x: 0, y: 0.45, z: -1.8, color: 0x6e4624 },
      { w: 1.78, h: 0.52, d: 0.26, x: 0, y: 0.45, z: 1.8, color: 0x6e4624 },
      { w: 0.88, h: 0.65, d: 0.88, x: 0, y: 0.68, z: -0.4, color: 0xc29258 },
    ]);
    const boatInst = new THREE.InstancedMesh(
      boatGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
      BOATS.length,
    );
    boatInst.castShadow = this.shadowsEnabled;
    const dummy = new THREE.Object3D();
    BOATS.forEach((b, i) => {
      dummy.position.set(b.x, 10.65, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      boatInst.setMatrixAt(i, dummy.matrix);

      // Yaw-aware AABB of the hull + crate (half extents 0.89 × 1.9, ~1.0 tall).
      const cos = Math.abs(Math.cos(b.yaw));
      const sin = Math.abs(Math.sin(b.yaw));
      const hx = (0.89 * cos + 1.9 * sin) * b.scale;
      const hz = (1.9 * cos + 0.89 * sin) * b.scale;
      this.chunks.addPropBox(b.id, {
        minX: b.x - hx,
        maxX: b.x + hx,
        minY: 10.65,
        maxY: 10.65 + 1.02 * b.scale,
        minZ: b.z - hz,
        maxZ: b.z + hz,
        surface: 'wood',
        active: true,
      });
    });
    this.group.add(boatInst);

    // Market wooden cargo carts (1 InstancedMesh)
    const cartGeo = mergeColoredBoxes([
      { w: 1.35, h: 0.24, d: 2.0, x: 0, y: 0.6, z: 0, color: 0x99653c },
      { w: 0.14, h: 0.42, d: 2.0, x: -0.62, y: 0.88, z: 0, color: 0x6e4624 },
      { w: 0.14, h: 0.42, d: 2.0, x: 0.62, y: 0.88, z: 0, color: 0x6e4624 },
      { w: 0.16, h: 0.82, d: 0.82, x: -0.78, y: 0.42, z: 0, color: 0x5c391b },
      { w: 0.16, h: 0.82, d: 0.82, x: 0.78, y: 0.42, z: 0, color: 0x5c391b },
      { w: 0.72, h: 0.62, d: 0.72, x: -0.1, y: 1.0, z: -0.25, color: 0xd8c8a2 },
      { w: 0.62, h: 0.56, d: 0.62, x: 0.18, y: 0.98, z: 0.45, color: 0xb88652 },
    ]);
    const cartInst = new THREE.InstancedMesh(
      cartGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      CARTS.length,
    );
    cartInst.castShadow = this.shadowsEnabled;
    CARTS.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cartInst.setMatrixAt(i, dummy.matrix);

      // Yaw-aware AABB of the cart bed, wheels and cargo (half extents 0.86 × 1.0, ~1.32 tall).
      const cos = Math.abs(Math.cos(c.yaw));
      const sin = Math.abs(Math.sin(c.yaw));
      const hx = 0.86 * cos + 1.0 * sin;
      const hz = 1.0 * cos + 0.86 * sin;
      this.chunks.addPropBox(c.id, {
        minX: c.x - hx,
        maxX: c.x + hx,
        minY: c.y,
        maxY: c.y + 1.32,
        minZ: c.z - hz,
        maxZ: c.z + hz,
        surface: 'wood',
        active: true,
      });
    });
    this.group.add(cartInst);
  }

  private buildDockCrates(): void {
    const spots: Array<[number, number, number]> = [
      [DOCKS[0].x0 + 1.2, DOCKS[0].deckY + 1.4, DOCKS[0].z0 + 1.5],
      [DOCKS[0].x0 + 2.1, DOCKS[0].deckY + 1.4, DOCKS[0].z0 + 1.5],
      [DOCKS[0].x0 + 1.6, DOCKS[0].deckY + 2.2, DOCKS[0].z0 + 1.5],
      [DOCKS[1].x1 - 1.2, DOCKS[1].deckY + 1.4, DOCKS[1].z0 + 2.0],
      [DOCKS[1].x1 - 1.2, DOCKS[1].deckY + 1.4, DOCKS[1].z1 - 1.5],
    ];
    const crateInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.82, 0.82, 0.82),
      new THREE.MeshStandardMaterial({ color: 0xa67442, roughness: 0.9 }),
      spots.length,
    );
    crateInst.castShadow = this.shadowsEnabled;
    const dummy = new THREE.Object3D();
    spots.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, i * 0.2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crateInst.setMatrixAt(i, dummy.matrix);

      // Slight rotation only widens the footprint marginally; use a 0.43 half extent.
      this.chunks.addPropBox(`dock_crate_${i}`, {
        minX: x - 0.43,
        maxX: x + 0.43,
        minY: y - 0.43,
        maxY: y + 0.43,
        minZ: z - 0.43,
        maxZ: z + 0.43,
        surface: 'wood',
        active: true,
      });
    });
    this.group.add(crateInst);
  }

  private buildWaterwheels(): void {
    const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
    for (const ww of WATERWHEELS) {
      const specs: BoxSpec[] = [];
      const spokeCount = 8;
      for (let i = 0; i < spokeCount; i++) {
        const a = (i / spokeCount) * Math.PI * 2;
        const r = ww.radius;
        specs.push({
          w: 0.55,
          h: 0.28,
          d: 0.58,
          x: 0,
          y: Math.sin(a) * r,
          z: Math.cos(a) * r,
          color: i % 2 === 0 ? 0x8f5f34 : 0x6e4624,
        });
      }
      specs.push(
        { w: 0.72, h: 0.45, d: 0.45, x: 0, y: 0, z: 0, color: 0x5c381f },
        { w: 0.22, h: ww.radius * 2, d: 0.22, x: 0, y: 0, z: 0, color: 0x7c502b },
        { w: 0.22, h: 0.22, d: ww.radius * 2, x: 0, y: 0, z: 0, color: 0x7c502b },
      );

      const pivot = new THREE.Group();
      pivot.position.set(ww.x, ww.y, ww.z);
      const mesh = new THREE.Mesh(mergeColoredBoxes(specs), wheelMat);
      mesh.castShadow = this.shadowsEnabled;
      pivot.add(mesh);
      this.group.add(pivot);
      this.waterwheelPivots.push(pivot);

      // Cross-shaped static hull for the spinning wheel (vertical + horizontal beams).
      const halfX = 0.34;
      this.chunks.addPropBox(`${ww.id}_v`, {
        minX: ww.x - halfX,
        maxX: ww.x + halfX,
        minY: ww.y - ww.radius,
        maxY: ww.y + ww.radius,
        minZ: ww.z - halfX,
        maxZ: ww.z + halfX,
        surface: 'wood',
        active: true,
      });
      this.chunks.addPropBox(`${ww.id}_h`, {
        minX: ww.x - halfX,
        maxX: ww.x + halfX,
        minY: ww.y - 0.3,
        maxY: ww.y + 0.3,
        minZ: ww.z - ww.radius,
        maxZ: ww.z + ww.radius,
        surface: 'wood',
        active: true,
      });
    }
  }

  private buildWindmills(): void {
    const sailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
    const bladeSpecs: BoxSpec[] = [
      // Hub
      { w: 0.9, h: 0.9, d: 1.2, x: 0, y: 0, z: 0, color: 0x5c3a20 },
      // 4 long wooden arms + cream canvas sails
      { w: 0.34, h: 7.4, d: 0.25, x: 0, y: 3.7, z: 0.35, color: 0x7d512e },
      { w: 1.5, h: 5.4, d: 0.08, x: 0.92, y: 4.3, z: 0.4, color: 0xf2e7cd },
      { w: 0.34, h: 7.4, d: 0.25, x: 0, y: -3.7, z: 0.35, color: 0x7d512e },
      { w: 1.5, h: 5.4, d: 0.08, x: -0.92, y: -4.3, z: 0.4, color: 0xf2e7cd },
      { w: 7.4, h: 0.34, d: 0.25, x: 3.7, y: 0, z: 0.35, color: 0x7d512e },
      { w: 5.4, h: 1.5, d: 0.08, x: 4.3, y: -0.92, z: 0.4, color: 0xf2e7cd },
      { w: 7.4, h: 0.34, d: 0.25, x: -3.7, y: 0, z: 0.35, color: 0x7d512e },
      { w: 5.4, h: 1.5, d: 0.08, x: -4.3, y: 0.92, z: 0.4, color: 0xf2e7cd },
    ];
    const sailGeo = mergeColoredBoxes(bladeSpecs);

    for (const wm of WINDMILLS) {
      const mount = new THREE.Group();
      mount.position.set(wm.x + 0.5, wm.baseY + wm.height - 0.5, wm.z + 0.5);
      mount.rotation.y = wm.facingYaw;

      const pivot = new THREE.Group();
      pivot.position.set(0, 0, 2.2);
      const mesh = new THREE.Mesh(sailGeo, sailMat);
      mesh.castShadow = this.shadowsEnabled;
      pivot.add(mesh);
      mount.add(pivot);
      this.group.add(mount);
      this.windmillSailPivots.push(pivot);

      // Stone base, plaster tower, roof and sail hub colliders (match stamped voxels).
      this.chunks.addPropBox(`${wm.id}_base`, {
        minX: wm.x - 2,
        maxX: wm.x + 3,
        minY: wm.baseY,
        maxY: wm.baseY + 5,
        minZ: wm.z - 2,
        maxZ: wm.z + 3,
        surface: 'stone',
        active: true,
      });
      this.chunks.addPropBox(`${wm.id}_tower`, {
        minX: wm.x - 1,
        maxX: wm.x + 2,
        minY: wm.baseY + 5,
        maxY: wm.baseY + wm.height + 1,
        minZ: wm.z - 1,
        maxZ: wm.z + 2,
        surface: 'stone',
        active: true,
      });
      this.chunks.addPropBox(`${wm.id}_roof`, {
        minX: wm.x - 2,
        maxX: wm.x + 3,
        minY: wm.baseY + wm.height + 1,
        maxY: wm.baseY + wm.height + 4,
        minZ: wm.z - 2,
        maxZ: wm.z + 3,
        surface: 'wood',
        active: true,
      });
      const hubX = wm.x + 0.5 + Math.sin(wm.facingYaw) * 2.2;
      const hubY = wm.baseY + wm.height - 0.5;
      const hubZ = wm.z + 0.5 + Math.cos(wm.facingYaw) * 2.2;
      this.chunks.addPropBox(`${wm.id}_hub`, {
        minX: hubX - 0.6,
        maxX: hubX + 0.6,
        minY: hubY - 0.6,
        maxY: hubY + 0.6,
        minZ: hubZ - 0.6,
        maxZ: hubZ + 0.6,
        surface: 'wood',
        active: true,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Megacity props: palm boulevards, bay bridges, highway gantries, port cranes,
  // ocean pier arch, Ferris wheel and the airport airliner.
  // -------------------------------------------------------------------------
  private buildMetroCity(): void {
    this.buildMetroPalms();
    this.buildMetroStructures();
    this.buildFerrisWheel();
  }

  private buildMetroPalms(): void {
    const palms = METRO_PALMS;
    if (palms.length === 0) return;

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 1, 5, 1, false);
    trunkGeo.translate(0, 0.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palms.length);
    trunkInst.castShadow = this.shadowsEnabled;
    trunkInst.receiveShadow = true;
    trunkInst.frustumCulled = false;

    const crownSpecs: BoxSpec[] = [];
    const greens = [0x2f8f4e, 0x3aa35a, 0x267c42, 0x45ad62];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.2;
      const c = greens[i % greens.length];
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      pushBeam(crownSpecs, 0, 0.08, 0, dx * 1.35, 0.42, dz * 1.35, 0.46, c, 0.58, 0.1);
      pushBeam(crownSpecs, dx * 1.35, 0.42, dz * 1.35, dx * 2.8, -0.18, dz * 2.8, 0.34, c, 0.5, 0.09);
    }
    for (const [dx, dz] of [[-0.22, 0.1], [0.24, -0.12], [0.02, 0.26]] as const) {
      crownSpecs.push({ w: 0.34, h: 0.34, d: 0.34, x: dx, y: 0, z: dz, color: 0x6b4a2b });
    }
    const crownGeo = mergeColoredBoxes(crownSpecs);
    const crownMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, palms.length);
    crownInst.castShadow = this.shadowsEnabled;
    crownInst.receiveShadow = true;
    crownInst.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < palms.length; i++) {
      const p = palms[i];
      const trunkH = (4.6 + p.seed * 1.7) * p.scale;
      const lean = (p.seed - 0.5) * 0.14;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, lean);
      dummy.scale.set(p.scale, trunkH, p.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.085, 0.3, 0.38 + p.seed * 0.12);
      trunkInst.setColorAt(i, color);

      const topX = p.x - Math.sin(lean) * trunkH;
      const topY = p.y + Math.cos(lean) * trunkH;
      dummy.position.set(topX, topY - 0.1, p.z);
      dummy.rotation.set(0, p.seed * Math.PI * 2, 0);
      const cs = p.scale * (0.95 + p.seed * 0.25);
      dummy.scale.set(cs, cs, cs);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);

      this.chunks.addPropBox(`palm_${i}`, {
        minX: p.x - 0.3,
        maxX: p.x + 0.3,
        minY: p.y,
        maxY: p.y + trunkH,
        minZ: p.z - 0.3,
        maxZ: p.z + 0.3,
        surface: 'wood',
        active: true,
      });
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    this.group.add(trunkInst, crownInst);
  }

  private buildMetroStructures(): void {
    const specs: BoxSpec[] = [];
    const glow: BoxSpec[] = [];
    const deckY = 15;
    const addProp = (
      id: string,
      minX: number,
      maxX: number,
      minY: number,
      maxY: number,
      minZ: number,
      maxZ: number,
      surface: 'stone' | 'wood' = 'stone',
    ): void => {
      this.chunks.addPropBox(id, { minX, maxX, minY, maxY, minZ, maxZ, surface, active: true });
    };

    // ---- 1) Vice Beach Causeways: stay-cable pylons, bay railings & lamps ----
    for (const cw of METRO_CAUSEWAYS) {
      const c = cw.centerZ;
      for (const tx of cw.towerXs) {
        for (const tz of [c - 7.75, c + 7.75]) {
          specs.push({ w: 2.0, h: 36, d: 1.7, x: tx, y: 27, z: tz, color: MC.concrete });
          specs.push({ w: 2.5, h: 1.1, d: 2.2, x: tx, y: 45.5, z: tz, color: MC.concreteTop });
        }
        for (const by of [26, 35.5, 43]) {
          pushBeam(specs, tx, by, c - 7.75, tx, by, c + 7.75, 0.8, MC.concrete, 0.9, 0.7);
        }
        glow.push({ w: 0.75, h: 0.55, d: 0.75, x: tx, y: 46.6, z: c, color: MC.pink });
        for (const side of [-1, 1]) {
          for (const dist of [9, 18, 27, 36]) {
            const ax = tx + side * dist;
            if (ax < 281 || ax > 542) continue;
            for (const rz of [-7.82, 7.82]) {
              const tz = rz < 0 ? c - 7.75 : c + 7.75;
              pushBeam(specs, tx, 42.1, tz, ax, deckY + 0.9, c + rz, 0.13, MC.cable);
            }
          }
        }
      }

      // Steel railings across the open-water span (x 280..544)
      for (const rz of [-7.82, 7.82]) {
        specs.push({ w: 264, h: 0.14, d: 0.2, x: 412, y: deckY + 1.05, z: c + rz, color: MC.rail });
        specs.push({ w: 264, h: 0.1, d: 0.12, x: 412, y: deckY + 0.58, z: c + rz, color: MC.steel });
        for (let px = 280; px <= 544; px += 6) {
          specs.push({ w: 0.16, h: 1.05, d: 0.16, x: px, y: deckY + 0.525, z: c + rz, color: MC.rail });
        }
      }
      addProp(`metro_rail_c${c}_n`, 280, 544, 14, deckY + 1.1, c - 8.0, c - 7.62);
      addProp(`metro_rail_c${c}_s`, 280, 544, 14, deckY + 1.1, c + 7.62, c + 8.0);

      // Palm-boulevard & bridge lamp posts
      let li = 0;
      for (let lx = -688; lx <= 720; lx += 48, li++) {
        const north = li % 2 === 0;
        const inBay = lx >= 280 && lx <= 544;
        const lz = inBay ? c + (north ? -7.35 : 7.35) : c + (north ? -6.5 : 6.5);
        const dirZ = north ? 1 : -1;
        specs.push({ w: 0.2, h: 6.2, d: 0.2, x: lx, y: deckY + 3.1, z: lz, color: MC.darkSteel });
        pushBeam(specs, lx, deckY + 6.2, lz, lx, deckY + 6.5, lz + dirZ * 1.7, 0.14, MC.darkSteel);
        glow.push({ w: 0.5, h: 0.2, d: 0.72, x: lx, y: deckY + 6.42, z: lz + dirZ * 1.55, color: MC.lampGlow });
      }
    }

    // ---- 2) Leonida Turnpike suspension bridge across Vice Bay ----
    const TB = METRO_TURNPIKE_BRIDGE;
    const tbMid = (TURNPIKE_Z0 + TURNPIKE_Z1 + 1) / 2; // 896
    const tbN = TURNPIKE_Z0 + 0.18;
    const tbS = TURNPIKE_Z1 + 0.82;
    for (const tx of TB.towerXs) {
      for (const tz of [tbN, tbS]) {
        specs.push({ w: 2.3, h: 60, d: 1.8, x: tx, y: 36, z: tz, color: MC.concrete });
        specs.push({ w: 2.9, h: 1.3, d: 2.3, x: tx, y: 66.5, z: tz, color: MC.concreteTop });
        addProp(
          `metro_tp_pylon_${tx}_${tz < tbMid ? 'n' : 's'}`,
          tx - 1.18,
          tx + 1.18,
          15,
          67,
          tz - 0.95,
          tz + 0.95,
        );
      }
      for (const by of [24, 42, 60]) {
        pushBeam(specs, tx, by, tbN, tx, by, tbS, 1.1, MC.concrete, 1.3, 1.0);
      }
      glow.push({ w: 0.8, h: 0.6, d: 0.8, x: tx, y: 67.6, z: tbMid, color: MC.cyan });
    }
    const cableY = (x: number): number => {
      const t1 = TB.towerXs[0];
      const t2 = TB.towerXs[1];
      if (x <= t1) {
        const t = (x - 280) / (t1 - 280);
        return 17 + 48 * Math.pow(t, 1.55);
      }
      if (x >= t2) {
        const t = (544 - x) / (544 - t2);
        return 17 + 48 * Math.pow(Math.max(0, t), 1.55);
      }
      const mid = (t1 + t2) / 2;
      const u = (x - mid) / ((t2 - t1) / 2);
      return 27 + 38 * u * u;
    };
    const cableXs: number[] = [280];
    for (let x = 288; x < 348; x += 8) cableXs.push(x);
    cableXs.push(348);
    for (let x = 356; x < 476; x += 8) cableXs.push(x);
    cableXs.push(476);
    for (let x = 484; x < 543; x += 8) cableXs.push(x);
    cableXs.push(544);
    for (const cz of [tbN, tbS]) {
      for (let i = 0; i < cableXs.length - 1; i++) {
        const xa = cableXs[i];
        const xb = cableXs[i + 1];
        pushBeam(specs, xa, cableY(xa), cz, xb, cableY(xb), cz, 0.34, MC.bridgeOrange);
      }
      for (const sx of cableXs) {
        if (sx <= 280 || sx >= 544 || sx === 348 || sx === 476) continue;
        const cy = cableY(sx);
        if (cy - 15.9 < 1.2) continue;
        specs.push({ w: 0.1, h: cy - 15.9, d: 0.1, x: sx, y: (cy + 15.9) / 2, z: cz, color: MC.cable });
      }
    }
    for (const rz of [TURNPIKE_Z0 + 0.16, TURNPIKE_Z1 + 0.84]) {
      specs.push({ w: 264, h: 0.14, d: 0.2, x: 412, y: deckY + 1.05, z: rz, color: MC.rail });
      specs.push({ w: 264, h: 0.1, d: 0.12, x: 412, y: deckY + 0.58, z: rz, color: MC.steel });
      for (let px = 280; px <= 544; px += 6) {
        specs.push({ w: 0.16, h: 1.05, d: 0.16, x: px, y: deckY + 0.525, z: rz, color: MC.rail });
      }
    }
    addProp('metro_rail_tp_n', 280, 544, 14, deckY + 1.1, TURNPIKE_Z0, TURNPIKE_Z0 + 0.34);
    addProp('metro_rail_tp_s', 280, 544, 14, deckY + 1.1, TURNPIKE_Z1 + 0.66, TURNPIKE_Z1 + 1.0);

    let tli = 0;
    for (let lx = -690; lx <= 720; lx += 48, tli++) {
      const north = tli % 2 === 0;
      const lz = north ? TURNPIKE_Z0 + 0.55 : TURNPIKE_Z1 + 0.45;
      const dirZ = north ? 1 : -1;
      specs.push({ w: 0.2, h: 6.2, d: 0.2, x: lx, y: deckY + 3.1, z: lz, color: MC.darkSteel });
      pushBeam(specs, lx, deckY + 6.2, lz, lx, deckY + 6.5, lz + dirZ * 1.7, 0.14, MC.darkSteel);
      glow.push({ w: 0.5, h: 0.2, d: 0.72, x: lx, y: deckY + 6.42, z: lz + dirZ * 1.55, color: MC.lampGlow });
    }

    // ---- 3) Overhead highway sign gantries ----
    for (const gz of COAST_HWY_GANTRY_Z) {
      const z = gz + 0.5;
      for (const px of [COAST_HWY_X0 + 0.5, COAST_HWY_X1 + 0.5]) {
        specs.push({ w: 0.5, h: 6.9, d: 0.5, x: px, y: deckY + 3.45, z, color: MC.steel });
        addProp(`metro_gantry_c_${gz}_${px}`, px - 0.3, px + 0.3, 15, 22, z - 0.3, z + 0.3);
      }
      const cx = 256;
      specs.push({ w: 15.8, h: 0.46, d: 0.46, x: cx, y: 21.6, z, color: MC.steel });
      specs.push({ w: 15.4, h: 0.32, d: 0.32, x: cx, y: 20.3, z, color: MC.steel });
      specs.push({ w: 9.4, h: 2.35, d: 0.18, x: cx, y: 20.85, z, color: MC.signGreen });
      for (const s of [-1, 1]) {
        const fz = z + s * 0.12;
        specs.push({ w: 6.6, h: 0.3, d: 0.05, x: cx - 1.2, y: 21.55, z: fz, color: MC.signWhite });
        specs.push({ w: 3.8, h: 0.24, d: 0.05, x: cx - 2.4, y: 21.05, z: fz, color: MC.signWhite });
        specs.push({ w: 5.2, h: 0.24, d: 0.05, x: cx - 1.6, y: 20.55, z: fz, color: MC.yellow });
      }
      glow.push({ w: 0.45, h: 0.45, d: 0.45, x: COAST_HWY_X0 + 2.2, y: 22.0, z, color: MC.cyan });
    }
    for (const gx of TURNPIKE_GANTRY_X) {
      const x = gx + 0.5;
      for (const pz of [TURNPIKE_Z0 + 0.5, TURNPIKE_Z1 + 0.5]) {
        specs.push({ w: 0.5, h: 6.9, d: 0.5, x, y: deckY + 3.45, z: pz, color: MC.steel });
        addProp(`metro_gantry_t_${gx}_${pz}`, x - 0.3, x + 0.3, 15, 22, pz - 0.3, pz + 0.3);
      }
      specs.push({ w: 0.46, h: 0.46, d: 15.8, x, y: 21.6, z: tbMid, color: MC.steel });
      specs.push({ w: 0.32, h: 0.32, d: 15.4, x, y: 20.3, z: tbMid, color: MC.steel });
      specs.push({ w: 0.18, h: 2.35, d: 9.4, x, y: 20.85, z: tbMid, color: MC.signGreen });
      for (const s of [-1, 1]) {
        const fx = x + s * 0.12;
        specs.push({ w: 0.05, h: 0.3, d: 6.6, x: fx, y: 21.55, z: tbMid - 1.2, color: MC.signWhite });
        specs.push({ w: 0.05, h: 0.24, d: 3.8, x: fx, y: 21.05, z: tbMid - 2.4, color: MC.signWhite });
        specs.push({ w: 0.05, h: 0.24, d: 5.2, x: fx, y: 20.55, z: tbMid - 1.6, color: MC.yellow });
      }
      glow.push({ w: 0.45, h: 0.45, d: 0.45, x, y: 22.0, z: TURNPIKE_Z0 + 2.2, color: MC.pink });
    }

    // ---- 4) Neon gateway arches onto Vice Beach (both ends of each causeway) ----
    for (const c of [64, 384, 640, 1216]) {
      for (const gx of [240.5, 560.5]) {
        for (const pz of [c - 3.5, c + 3.5]) {
          specs.push({ w: 0.62, h: 8.6, d: 0.62, x: gx, y: 15 + 4.3, z: pz, color: 0xf8fafc });
          specs.push({ w: 1.1, h: 0.5, d: 1.1, x: gx, y: 15.25, z: pz, color: 0x0ea5e9 });
          addProp(`metro_gate_${c}_${gx}_${pz}`, gx - 0.42, gx + 0.42, 15, 24.5, pz - 0.42, pz + 0.42);
        }
        specs.push({ w: 0.52, h: 2.5, d: 6.8, x: gx, y: 23.15, z: c, color: 0x1e293b });
        specs.push({ w: 0.95, h: 0.4, d: 7.1, x: gx, y: 24.6, z: c, color: 0xf8fafc });
        specs.push({ w: 0.95, h: 0.4, d: 7.1, x: gx, y: 21.8, z: c, color: 0xf8fafc });
        for (const s of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            const pz = c - 2.25 + i * 1.5;
            const col = i === 0 || i === 3 ? MC.cyan : i === 1 ? MC.pink : MC.yellow;
            glow.push({ w: 0.08, h: 1.35, d: 1.12, x: gx + s * 0.275, y: 23.15, z: pz, color: col });
          }
          glow.push({ w: 0.1, h: 0.18, d: 6.7, x: gx + s * 0.5, y: 24.42, z: c, color: MC.pink });
        }
      }
    }

    // ---- 5) Vice Port ship-to-shore gantry cranes ----
    const craneBoxes = [MC.pink, MC.cyan, MC.yellow, 0xf8fafc, 0x22c55e];
    METRO_CRANES.forEach((cr, ci) => {
      const bx = cr.x;
      const bz = cr.z;
      const by = cr.baseY;
      const lxA = bx - 5;
      const lxB = bx + 10;
      for (const lx of [lxA, lxB]) {
        for (const lz of [bz - 4.5, bz + 4.5]) {
          specs.push({ w: 0.9, h: 22, d: 0.9, x: lx, y: by + 11, z: lz, color: MC.bridgeOrange });
          addProp(`metro_crane_${ci}_${lx}_${lz}`, lx - 0.5, lx + 0.5, by, by + 24.5, lz - 0.5, lz + 0.5);
        }
        pushBeam(specs, lx, by + 22, bz - 4.5, lx, by + 22, bz + 4.5, 0.75, MC.bridgeOrange, 0.9, 0.8);
        pushBeam(specs, lx, by + 6, bz - 4.5, lx, by + 6, bz + 4.5, 0.5, 0xf1f5f9, 0.6, 0.6);
        pushBeam(specs, lx, by + 0.8, bz - 4.5, lx, by + 6, bz + 4.5, 0.34, 0xf1f5f9);
        pushBeam(specs, lx, by + 6, bz - 4.5, lx, by + 22, bz + 4.5, 0.34, MC.bridgeOrange);
      }
      for (const lz of [bz - 4.5, bz + 4.5]) {
        pushBeam(specs, lxA, by + 22, lz, lxB, by + 22, lz, 0.75, MC.bridgeOrange, 0.9, 0.8);
      }
      // Twin box-girder boom from the backreach out over the bay
      for (const dz of [-0.55, 0.55]) {
        specs.push({ w: 56, h: 1.1, d: 0.5, x: bx + 10, y: by + 23, z: bz + dz, color: MC.bridgeOrange });
      }
      specs.push({ w: 56, h: 0.16, d: 1.7, x: bx + 10, y: by + 23.6, z: bz, color: MC.darkSteel });
      // A-frame apex + stays
      const apexX = bx + 1.5;
      const apexY = by + 34;
      for (const sx of [-7, 7]) {
        for (const sz of [-3.7, 3.7]) {
          pushBeam(specs, apexX + sx, by + 23.5, bz + sz, apexX, apexY, bz, 0.55, MC.bridgeOrange, 0.62, 0.62);
        }
      }
      for (const [tipX, tipY] of [[bx + 34, by + 23.9], [bx + 22, by + 23.9], [bx - 14, by + 23.9]] as const) {
        for (const dz of [-0.6, 0, 0.6]) {
          pushBeam(specs, apexX, apexY, bz, tipX, tipY, bz + dz, 0.13, MC.cable);
        }
      }
      // Trolley, hoist cables, spreader and a hanging container over the water
      const hx = bx + 30;
      specs.push({ w: 2.4, h: 0.8, d: 2.0, x: hx, y: by + 24.1, z: bz, color: MC.darkSteel });
      for (const dx of [-1.0, 1.0]) {
        for (const dz of [-0.8, 0.8]) {
          specs.push({ w: 0.09, h: 4.9, d: 0.09, x: hx + dx, y: by + 21.25, z: bz + dz, color: MC.darkSteel });
        }
      }
      specs.push({ w: 6.4, h: 0.5, d: 2.7, x: hx, y: by + 18.6, z: bz, color: MC.yellow });
      specs.push({ w: 6.0, h: 2.5, d: 2.4, x: hx, y: by + 17.05, z: bz, color: craneBoxes[ci % craneBoxes.length] });
      for (let rx = -2.3; rx <= 2.31; rx += 0.92) {
        specs.push({ w: 0.12, h: 2.3, d: 2.5, x: hx + rx, y: by + 17.05, z: bz, color: 0xe2e8f0 });
      }
      // Crane cab & warning beacon
      specs.push({ w: 2.6, h: 2.2, d: 2.2, x: bx + 0.5, y: by + 21.2, z: bz, color: 0xf8fafc });
      specs.push({ w: 0.9, h: 1.0, d: 2.3, x: bx + 1.5, y: by + 21.35, z: bz, color: 0x0ea5e9 });
      glow.push({ w: 0.55, h: 0.55, d: 0.55, x: apexX, y: apexY + 0.45, z: bz, color: MC.red });
    });

    // ---- 6) Vice Beach Pier arch, pier lamps & Ferris wheel A-frames ----
    const archX = PIER_WALK_X0 + 0.6;
    for (const pz of [PIER_WALK_Z0 + 0.55, PIER_WALK_Z1 + 0.45]) {
      specs.push({ w: 0.7, h: 7.2, d: 0.7, x: archX, y: 15 + 3.6, z: pz, color: 0xf8fafc });
      addProp(`metro_pier_arch_${pz}`, archX - 0.4, archX + 0.4, 15, 22.5, pz - 0.4, pz + 0.4, 'wood');
      for (let by = 16.6; by <= 21.5; by += 1.2) {
        glow.push({ w: 0.22, h: 0.5, d: 0.22, x: archX - 0.45, y: by, z: pz, color: MC.pink });
        glow.push({ w: 0.22, h: 0.5, d: 0.22, x: archX + 0.45, y: by, z: pz, color: MC.cyan });
      }
    }
    const archMidZ = (PIER_WALK_Z0 + PIER_WALK_Z1 + 1) / 2; // 128
    specs.push({ w: 0.52, h: 2.5, d: 15.6, x: archX, y: 23.4, z: archMidZ, color: 0x1e293b });
    specs.push({ w: 0.95, h: 0.4, d: 15.8, x: archX, y: 24.85, z: archMidZ, color: 0xf8fafc });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const col = i % 3 === 0 ? MC.pink : i % 3 === 1 ? MC.cyan : MC.yellow;
        glow.push({ w: 0.08, h: 1.25, d: 1.5, x: archX + s * 0.275, y: 23.4, z: 122 + i * 2.0, color: col });
      }
      glow.push({ w: 0.1, h: 0.18, d: 14.6, x: archX + s * 0.5, y: 24.66, z: archMidZ, color: MC.yellow });
      glow.push({ w: 0.1, h: 0.18, d: 14.6, x: archX + s * 0.5, y: 22.14, z: archMidZ, color: MC.cyan });
    }

    for (let lx = PIER_WALK_X0 + 6; lx <= PIER_WALK_X1 - 3; lx += 8) {
      for (const lz of [PIER_WALK_Z0 + 0.55, PIER_WALK_Z1 + 0.45]) {
        specs.push({ w: 0.16, h: 3.0, d: 0.16, x: lx, y: 16.5, z: lz, color: MC.darkSteel });
        glow.push({ w: 0.42, h: 0.42, d: 0.42, x: lx, y: 18.15, z: lz, color: MC.lampGlow });
        addProp(`metro_pierlamp_${lx}_${lz}`, lx - 0.14, lx + 0.14, 15, 18.4, lz - 0.14, lz + 0.14, 'wood');
      }
    }
    const platLampSpots: Array<[number, number]> = [
      [PIER_PLATFORM_X0 + 0.6, PIER_PLATFORM_Z0 + 0.6],
      [PIER_PLATFORM_X1 - 0.6, PIER_PLATFORM_Z0 + 0.6],
      [PIER_PLATFORM_X0 + 0.6, PIER_PLATFORM_Z1 - 0.6],
      [PIER_PLATFORM_X1 - 0.6, PIER_PLATFORM_Z1 - 0.6],
      [PIER_PLATFORM_X1 - 0.6, 128],
      [PIER_PLATFORM_X0 + 0.6, 112],
      [PIER_PLATFORM_X0 + 0.6, 146],
    ];
    for (const [lx, lz] of platLampSpots) {
      specs.push({ w: 0.18, h: 3.4, d: 0.18, x: lx, y: 16.7, z: lz, color: MC.darkSteel });
      glow.push({ w: 0.46, h: 0.46, d: 0.46, x: lx, y: 18.55, z: lz, color: MC.lampGlow });
      addProp(`metro_platlamp_${lx}_${lz}`, lx - 0.15, lx + 0.15, 15, 18.8, lz - 0.15, lz + 0.15, 'wood');
    }

    const fc = FERRIS_CENTER;
    for (const s of [-1, 1]) {
      const fx = fc.x + s * 2.5;
      for (const sz of [-1, 1]) {
        const footZ = fc.z + sz * 7;
        specs.push(beamSpec(fx, 15, footZ, fx, fc.y, fc.z, 0.62, 0xe9edf3, 0.7, 0.7));
        addProp(`metro_ferris_foot_${s}_${sz}`, fx - 0.45, fx + 0.45, 15, 20.5, footZ - 0.6, footZ + 0.6, 'wood');
      }
      const legZAt20 = 7 * (1 - 5 / (fc.y - 15));
      specs.push({ w: 0.35, h: 0.35, d: legZAt20 * 2 + 0.4, x: fx, y: 20, z: fc.z, color: MC.steel });
      specs.push({ w: 0.3, h: 0.3, d: 3.0, x: fx, y: 26.2, z: fc.z, color: MC.steel });
      specs.push({ w: 0.9, h: 1.4, d: 1.4, x: fx, y: fc.y, z: fc.z, color: 0x475569 });
    }
    specs.push({ w: 6.2, h: 0.55, d: 0.55, x: fc.x, y: fc.y, z: fc.z, color: 0x475569 });

    // ---- 7) Vice International Airport airliner on the apron ----
    const pl = METRO_AIRPLANE;
    const plCy = Math.cos(pl.yaw);
    const plSy = Math.sin(pl.yaw);
    const localToWorld = (lx: number, lz: number): [number, number] => [
      pl.x + lx * plCy + lz * plSy,
      pl.z - lx * plSy + lz * plCy,
    ];
    const pushLocal = (
      lx: number,
      ly: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      color: number,
      extraYaw = 0,
    ): void => {
      const [wx, wz] = localToWorld(lx, lz);
      specs.push({ w, h, d, x: wx, y: pl.y + ly, z: wz, color, ry: pl.yaw + extraYaw });
    };
    // Fuselage + livery
    pushLocal(0, 3.3, -0.5, 2.9, 2.9, 17.0, 0xf1f5f9);
    pushLocal(0, 2.5, 0, 2.98, 0.85, 14.5, 0x0ea5e9);
    pushLocal(0, 3.55, 0.5, 2.96, 0.3, 13.6, MC.pink);
    pushLocal(0, 4.08, 1.0, 2.94, 0.36, 12.4, 0x1e293b);
    pushLocal(0, 3.15, 8.6, 2.3, 2.3, 2.2, 0xf1f5f9);
    pushLocal(0, 3.05, 10.0, 1.6, 1.6, 1.6, 0xe2e8f0);
    pushLocal(0, 3.05, 11.1, 0.9, 0.8, 0.7, 0x334155);
    pushLocal(0, 4.0, 8.85, 2.2, 0.5, 0.5, 0x0f172a);
    pushLocal(0, 4.1, -10.4, 1.5, 1.5, 4.2, 0xdbe3ec);
    pushLocal(0, 4.3, -12.5, 0.7, 0.7, 0.6, 0x334155);
    // Swept wings + winglets + engines
    for (const sx of [-1, 1]) {
      const sweep = sx * 0.38;
      pushLocal(sx * 6.6, 2.95, -1.4, 12.6, 0.3, 3.7, 0xeef2f6, sweep);
      pushLocal(sx * 12.4, 3.65, -3.75, 0.28, 1.5, 1.5, MC.pink, sweep);
      pushLocal(sx * 4.7, 2.1, 0.8, 1.6, 1.6, 3.9, 0xe2e8f0);
      pushLocal(sx * 4.7, 2.1, 2.85, 1.3, 1.3, 0.25, 0x0f172a);
      pushLocal(sx * 4.7, 2.1, -1.2, 1.2, 1.2, 0.3, 0x64748b);
      pushLocal(sx * 4.7, 3.1, 0.4, 0.45, 0.9, 1.6, 0xe2e8f0);
      const [gx, gz] = localToWorld(sx * 4.7, 2.98);
      glow.push({ w: 0.8, h: 0.8, d: 0.1, x: gx, y: pl.y + 2.1, z: gz, color: 0x38bdf8, ry: pl.yaw });
      // Main landing gear
      pushLocal(sx * 2.9, 1.5, -2.2, 0.3, 1.8, 0.3, 0x475569);
      pushLocal(sx * 2.9, 0.45, -2.2, 1.0, 0.9, 0.9, 0x111827);
    }
    // Tail fin (Vice pink + cyan tip) & stabilizers
    pushLocal(0, 6.6, -9.8, 0.38, 4.4, 3.3, MC.pink);
    pushLocal(0, 6.3, -9.85, 0.42, 0.4, 3.35, 0xf8fafc);
    pushLocal(0, 8.95, -10.15, 0.42, 0.5, 2.4, MC.cyan);
    pushLocal(2.6, 4.4, -11.4, 4.8, 0.24, 1.9, 0xeef2f6, 0.32);
    pushLocal(-2.6, 4.4, -11.4, 4.8, 0.24, 1.9, 0xeef2f6, -0.32);
    // Nose gear
    pushLocal(0, 1.4, 7.0, 0.28, 1.6, 0.28, 0x475569);
    pushLocal(0, 0.42, 7.0, 0.5, 0.84, 0.84, 0x111827);
    // Nav lights on wingtips
    for (const [sx, col] of [[1, 0x22ff66], [-1, 0xff3355]] as const) {
      const [nx, nz] = localToWorld(sx * 12.4, -3.75);
      glow.push({ w: 0.3, h: 0.3, d: 0.3, x: nx, y: pl.y + 4.5, z: nz, color: col, ry: pl.yaw });
    }
    const addPlaneCollider = (
      id: string,
      lx: number,
      lz: number,
      halfSpan: number,
      halfChord: number,
      theta: number,
      yTop: number,
    ): void => {
      const [wx, wz] = localToWorld(lx, lz);
      const c2 = Math.abs(Math.cos(theta));
      const s2 = Math.abs(Math.sin(theta));
      const hx = halfSpan * c2 + halfChord * s2;
      const hz = halfSpan * s2 + halfChord * c2;
      addProp(id, wx - hx, wx + hx, 15, yTop, wz - hz, wz + hz);
    };
    addPlaneCollider('metro_plane_fuselage', 0, -0.5, 1.7, 12.8, pl.yaw, 20.5);
    for (const sx of [-1, 1]) {
      const sweep = pl.yaw + sx * 0.38;
      addPlaneCollider(`metro_plane_wing_${sx}_in`, sx * 3.9, -0.4, 3.4, 1.95, sweep, 18.4);
      addPlaneCollider(`metro_plane_wing_${sx}_out`, sx * 9.6, -2.65, 3.4, 1.95, sweep, 18.4);
    }

    // ---- Commit merged static + glowing meshes ----
    const staticMesh = new THREE.Mesh(
      mergeColoredBoxes(specs),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.16 }),
    );
    staticMesh.castShadow = this.shadowsEnabled;
    staticMesh.receiveShadow = true;
    this.group.add(staticMesh);

    const glowMesh = new THREE.Mesh(
      mergeColoredBoxes(glow),
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    );
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    this.group.add(glowMesh);
  }

  private buildFerrisWheel(): void {
    const fc = FERRIS_CENTER;
    const R = FERRIS_RADIUS;
    const wheelSpecs: BoxSpec[] = [];

    // Outer rim: twin rings
    const rimSegs = 28;
    for (const rx of [-0.4, 0.4]) {
      for (let i = 0; i < rimSegs; i++) {
        const a = (i / rimSegs) * Math.PI * 2;
        const segLen = (2 * Math.PI * R) / rimSegs + 0.08;
        wheelSpecs.push({
          w: 0.34,
          h: 0.34,
          d: segLen,
          x: rx,
          y: Math.cos(a) * R,
          z: Math.sin(a) * R,
          rx: a,
          color: i % 2 === 0 ? MC.pink : 0xf8fafc,
        });
      }
    }
    // Rungs joining the twin rims
    for (let i = 0; i < rimSegs; i += 2) {
      const a = (i / rimSegs) * Math.PI * 2;
      wheelSpecs.push({ w: 1.1, h: 0.16, d: 0.16, x: 0, y: Math.cos(a) * R, z: Math.sin(a) * R, color: 0xf8fafc });
    }
    // Inner decorative ring (cyan/yellow)
    const innerR = R - 2.1;
    const innerSegs = 20;
    for (let i = 0; i < innerSegs; i++) {
      const a = (i / innerSegs) * Math.PI * 2;
      const segLen = (2 * Math.PI * innerR) / innerSegs + 0.06;
      wheelSpecs.push({
        w: 0.24,
        h: 0.24,
        d: segLen,
        x: 0,
        y: Math.cos(a) * innerR,
        z: Math.sin(a) * innerR,
        rx: a,
        color: i % 2 === 0 ? MC.cyan : MC.yellow,
      });
    }
    // Spokes
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const y2 = Math.cos(a) * (R - 0.1);
      const z2 = Math.sin(a) * (R - 0.1);
      pushBeam(wheelSpecs, 0, 0, 0, 0, y2, z2, 0.2, 0xf8fafc, 0.24, 0.24);
      if (i % 2 === 0) {
        for (const rx of [-0.4, 0.4]) {
          pushBeam(wheelSpecs, rx, 0, 0, rx, Math.cos(a) * (innerR - 0.1), Math.sin(a) * (innerR - 0.1), 0.13, MC.pink);
        }
      }
    }
    // Hub
    wheelSpecs.push({ w: 1.5, h: 2.8, d: 2.8, x: 0, y: 0, z: 0, color: 0x475569 });
    wheelSpecs.push({ w: 1.9, h: 1.1, d: 1.1, x: 0, y: 0, z: 0, color: MC.cyan });

    const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
    const wheelMesh = new THREE.Mesh(mergeColoredBoxes(wheelSpecs), wheelMat);
    wheelMesh.castShadow = this.shadowsEnabled;
    wheelMesh.receiveShadow = true;
    this.ferrisWheelPivot.position.set(fc.x, fc.y, fc.z);
    this.ferrisWheelPivot.add(wheelMesh);
    this.group.add(this.ferrisWheelPivot);

    // Upright gondolas (instanced, positions updated as the wheel turns)
    const gonSpecs: BoxSpec[] = [
      { w: 1.5, h: 1.35, d: 1.7, x: 0, y: 0, z: 0, color: 0xffffff },
      { w: 1.78, h: 0.2, d: 1.98, x: 0, y: 0.78, z: 0, color: 0xf1f5f9 },
      { w: 1.62, h: 0.2, d: 1.82, x: 0, y: -0.76, z: 0, color: 0x64748b },
      { w: 1.56, h: 0.5, d: 1.76, x: 0, y: 0.2, z: 0, color: 0xe0f2fe },
      { w: 0.12, h: 0.82, d: 0.12, x: 0, y: 1.2, z: 0, color: 0x475569 },
    ];
    const gonGeo = mergeColoredBoxes(gonSpecs);
    const gonMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
    const gonInst = new THREE.InstancedMesh(gonGeo, gonMat, 12);
    gonInst.castShadow = this.shadowsEnabled;
    gonInst.receiveShadow = true;
    gonInst.frustumCulled = false;
    const gonColors = [0xff4fa3, 0x2ee6ff, 0xffd45e, 0xffffff, 0x22c55e, 0xff8a3d];
    const col = new THREE.Color();
    for (let i = 0; i < 12; i++) {
      col.setHex(gonColors[i % gonColors.length]);
      gonInst.setColorAt(i, col);
    }
    if (gonInst.instanceColor) gonInst.instanceColor.needsUpdate = true;
    this.ferrisGondolaInst = gonInst;
    this.group.add(gonInst);
    this.updateFerrisGondolas();
  }

  private updateFerrisGondolas(): void {
    const inst = this.ferrisGondolaInst;
    if (!inst) return;
    const fc = FERRIS_CENTER;
    const R = FERRIS_RADIUS;
    const dummy = new THREE.Object3D();
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + this.ferrisAngle;
      // Hanger top rides the rim; the cabin hangs straight down (stays upright).
      dummy.position.set(fc.x, fc.y + Math.cos(a) * R - 1.55, fc.z + Math.sin(a) * R);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    if (this.treesDirty) {
      this.rebuildTreeInstances();
    }

    // Ferris wheel rotation + upright gondolas
    this.ferrisAngle = (this.ferrisAngle + dt * 0.16) % (Math.PI * 2);
    this.ferrisWheelPivot.rotation.x = this.ferrisAngle;
    this.updateFerrisGondolas();

    // Animate spinning riverside waterwheels & hilltop windmill sails
    for (const ww of this.waterwheelPivots) {
      ww.rotation.x += dt * 0.65;
    }
    for (const wm of this.windmillSailPivots) {
      wm.rotation.z -= dt * 0.42;
    }

    if (Math.abs(this.bellAngle) > 0.001 || Math.abs(this.bellVel) > 0.001) {
      const accel = -28.0 * this.bellAngle - 1.6 * this.bellVel;
      this.bellVel += accel * dt;
      this.bellAngle += this.bellVel * dt;
      this.bellPivot.rotation.z = this.bellAngle;
      this.shadowDirty = true;
    }

    for (const d of this.doors.values()) {
      const diff = d.targetAngle - d.angle;
      if (Math.abs(diff) > 0.004) {
        d.angle += diff * Math.min(1, dt * 10);
        const h = HOUSES.find((item) => item.id === d.id)!;
        d.pivot.rotation.y = this.doorBaseYaw(h.facing) + d.angle;
        this.shadowDirty = true;
      }
    }
  }
}
