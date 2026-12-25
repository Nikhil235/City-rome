import * as THREE from 'three';
import { ITEM_DEFS, type ItemId } from '../gameplay/Items';

/**
 * First-person 3D held item view attached to the camera.
 * Animates walk bob, swing on attack/mine, and raising Shield on block.
 */
export class HeldItemView {
  public readonly group = new THREE.Group();
  private readonly holder = new THREE.Group();
  private readonly blockMesh: THREE.Mesh;
  private readonly toolMesh: THREE.Mesh;
  private readonly shieldMesh: THREE.Mesh;
  private readonly blockMat: THREE.MeshStandardMaterial;
  private readonly toolMat: THREE.MeshStandardMaterial;

  private currentItem: ItemId | null = null;
  private swing = 0;
  private blocking = false;
  private bobPhase = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.blockMat = new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.8 });
    this.blockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), this.blockMat);

    this.toolMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.45, metalness: 0.25 });
    this.toolMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.08), this.toolMat);
    this.toolMesh.rotation.z = -0.32;

    const shieldMat = new THREE.MeshStandardMaterial({ color: 0x8f5b2d, roughness: 0.72 });
    this.shieldMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.06), shieldMat);

    this.holder.add(this.blockMesh, this.toolMesh, this.shieldMesh);
    this.group.add(this.holder);
    camera.add(this.group);
    this.setItem(null);
  }

  public setItem(itemId: ItemId | null): void {
    if (this.currentItem === itemId) return;
    this.currentItem = itemId;

    this.blockMesh.visible = false;
    this.toolMesh.visible = false;
    this.shieldMesh.visible = false;

    if (!itemId) return;
    const def = ITEM_DEFS[itemId];
    if (def.toolKind === 'shield') {
      this.shieldMesh.visible = true;
    } else if (def.category === 'tool' || def.category === 'armor') {
      this.toolMesh.visible = true;
      const col = itemId.startsWith('diamond')
        ? 0x45dbe6
        : itemId.startsWith('iron')
          ? 0xd2d8de
          : itemId.startsWith('stone')
            ? 0x9aa2ab
            : 0xb58046;
      this.toolMat.color.setHex(col);
    } else {
      this.blockMesh.visible = true;
      const col =
        def.category === 'food'
          ? 0xd16447
          : itemId === 'coal'
            ? 0x2e3034
            : itemId.includes('gold')
              ? 0xebc23e
              : itemId.includes('diamond')
                ? 0x45dbe6
                : itemId.includes('wood') || itemId.includes('oak') || itemId === 'stick'
                  ? 0xa17240
                  : itemId.includes('torch') || itemId.includes('lantern')
                    ? 0xffcb5c
                    : 0x989894;
      this.blockMat.color.setHex(col);
    }
  }

  public triggerSwing(): void {
    this.swing = 1.0;
  }

  public setBlocking(blocking: boolean): void {
    this.blocking = blocking;
  }

  public update(dt: number, visible: boolean, horizSpeed: number): void {
    this.group.visible = visible && this.currentItem !== null;
    if (!this.group.visible) return;

    if (horizSpeed > 0.35) {
      this.bobPhase += dt * Math.min(10, horizSpeed * 1.45);
    } else {
      this.bobPhase += dt * 1.2;
    }
    const bobX = Math.cos(this.bobPhase) * (horizSpeed > 0.35 ? 0.018 : 0.004);
    const bobY = Math.sin(this.bobPhase * 2) * (horizSpeed > 0.35 ? 0.018 : 0.004);

    if (this.swing > 0) {
      this.swing = Math.max(0, this.swing - dt * 5.2);
    }
    const swingCurve = Math.sin(this.swing * Math.PI);

    if (this.blocking && this.shieldMesh.visible) {
      this.holder.position.set(0.06, -0.22, -0.44);
      this.holder.rotation.set(0.08, 0.25, 0.1);
    } else {
      this.holder.position.set(0.36 + bobX - swingCurve * 0.14, -0.3 + bobY - swingCurve * 0.06, -0.52);
      this.holder.rotation.set(-swingCurve * 0.85, -0.32 + swingCurve * 0.35, -swingCurve * 0.2);
    }
  }
}
