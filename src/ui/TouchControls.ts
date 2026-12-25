import type { PlayerController } from '../player/PlayerController';

export interface TouchExtraActions {
  onInventory?: () => void;
  onCraft?: () => void;
  onMap?: () => void;
  onEat?: () => void;
}

export class TouchControls {
  private readonly root = document.createElement('div');
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private lookTouchId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  constructor(
    container: HTMLElement,
    player: PlayerController,
    onUnlockAudio: () => void,
    extras: TouchExtraActions = {},
  ) {
    const isTouch =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820;
    if (!isTouch) return;

    this.root.className = 'touch-root';

    const joyZone = document.createElement('div');
    joyZone.className = 'touch-joy-zone';
    const joyBase = document.createElement('div');
    joyBase.className = 'touch-joy-base';
    const joyKnob = document.createElement('div');
    joyKnob.className = 'touch-joy-knob';
    joyBase.appendChild(joyKnob);
    joyZone.appendChild(joyBase);

    const lookZone = document.createElement('div');
    lookZone.className = 'touch-look-zone';

    const btnCol = document.createElement('div');
    btnCol.className = 'touch-buttons';

    const mkBtn = (label: string, onDown: () => void, onUp?: () => void) => {
      const b = document.createElement('button');
      b.className = 'touch-btn';
      b.textContent = label;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        onUnlockAudio();
        onDown();
      });
      if (onUp) {
        b.addEventListener('touchend', (e) => {
          e.preventDefault();
          onUp();
        });
        b.addEventListener('touchcancel', () => onUp());
      }
      btnCol.appendChild(b);
      return b;
    };

    mkBtn('E', () => player.triggerInteract());
    mkBtn('V', () => player.toggleFirstPerson());
    mkBtn(
      'RUN',
      () => {
        player.touchInput.sprint = true;
      },
      () => {
        player.touchInput.sprint = false;
      },
    );
    mkBtn('JMP', () => {
      player.touchInput.jumpQueued = true;
    });
    if (extras.onInventory) mkBtn('INV', () => extras.onInventory?.());
    if (extras.onCraft) mkBtn('CRFT', () => extras.onCraft?.());
    if (extras.onMap) mkBtn('MAP', () => extras.onMap?.());
    if (extras.onEat) mkBtn('EAT', () => extras.onEat?.());

    const maxRadius = 42;
    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      onUnlockAudio();
      const t = e.changedTouches[0];
      this.joyTouchId = t.identifier;
      const rect = joyBase.getBoundingClientRect();
      this.joyOriginX = rect.left + rect.width / 2;
      this.joyOriginY = rect.top + rect.height / 2;
    });

    joyZone.addEventListener('touchmove', (e) => {
      if (this.joyTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier !== this.joyTouchId) continue;
        e.preventDefault();
        let dx = t.clientX - this.joyOriginX;
        let dy = t.clientY - this.joyOriginY;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        player.touchInput.moveX = dx / maxRadius;
        player.touchInput.moveY = -dy / maxRadius;
      }
    });

    const endJoy = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.joyTouchId) {
          this.joyTouchId = null;
          joyKnob.style.transform = 'translate(0px, 0px)';
          player.touchInput.moveX = 0;
          player.touchInput.moveY = 0;
        }
      }
    };
    joyZone.addEventListener('touchend', endJoy);
    joyZone.addEventListener('touchcancel', endJoy);

    lookZone.addEventListener('touchstart', (e) => {
      onUnlockAudio();
      const t = e.changedTouches[0];
      this.lookTouchId = t.identifier;
      this.lastLookX = t.clientX;
      this.lastLookY = t.clientY;
    });
    lookZone.addEventListener('touchmove', (e) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier !== this.lookTouchId) continue;
        player.touchInput.lookDeltaX += t.clientX - this.lastLookX;
        player.touchInput.lookDeltaY += t.clientY - this.lastLookY;
        this.lastLookX = t.clientX;
        this.lastLookY = t.clientY;
      }
    });
    const endLook = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
    };
    lookZone.addEventListener('touchend', endLook);
    lookZone.addEventListener('touchcancel', endLook);

    this.root.append(lookZone, joyZone, btnCol);
    container.appendChild(this.root);
  }
}
