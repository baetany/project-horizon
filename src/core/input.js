// Input: keyboard + mouse (pointer lock with drag fallback) + touch controls.
// Systems ask for actions/axes instead of raw keys, so mobile and keyboard
// share one code path.
import { bus } from './log.js';

const BIND = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], walk: ['AltLeft', 'ControlLeft'],
  enter: ['KeyF'], interact: ['KeyE'], horn: ['KeyH'], lights: ['KeyL'], indL: ['KeyZ'], indR: ['KeyX'],
  view: ['KeyV'], lookBack: ['KeyC'], map: ['KeyM'], journal: ['KeyJ'], phone: ['KeyG'], photo: ['KeyP'],
  pause: ['Escape'], chat: ['Enter', 'KeyT'], radio: ['KeyR'], wave: ['KeyQ'], shot: ['KeyK'], reset: ['Backspace'],
  attack: ['Mouse0', 'KeyX'], aim: ['Mouse2', 'KeyC'], weapon: ['Tab'], focus: ['KeyB'], reload: ['KeyR'],
  bomb: ['KeyN'], w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'], w6: ['Digit6'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressedSet = new Set();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.locked = false; this.dragging = false;
    this.enabled = true;   // false while menus/text fields are focused
    this.touch = { active: false, mx: 0, my: 0, lookDX: 0, lookDY: 0, buttons: new Set(), pressed: new Set() };
    this.sensitivity = 1; this.invertY = false;
    this.lastLookTime = 0;

    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Backspace') e.preventDefault();
      if (!this.down.has(e.code)) this.pressedSet.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => { this.down.clear(); });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (this.locked || e.button === 2 || (this.noLock && (this.down.has('Mouse2') || this.down.has('KeyC')))) {
        const code = 'Mouse' + e.button;
        if (!this.down.has(code)) this.pressedSet.add(code);
        this.down.add(code);
      }
      this.requestLock();
      if (!this.locked) { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; }
    });
    window.addEventListener('mouseup', (e) => { this.dragging = false; this.down.delete('Mouse' + e.button); });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; this.lastLookTime = performance.now(); }
      else if (this.dragging) {
        this.mdx += (e.clientX - this.lastX) * 1.6; this.mdy += (e.clientY - this.lastY) * 1.6;
        this.lastX = e.clientX; this.lastY = e.clientY; this.lastLookTime = performance.now();
      }
    });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked) bus.emit('pointerUnlocked');
    });
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  }

  requestLock() {
    if (this.locked || this.noLock || this.isTouch) return;
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => { this.noLock = true; });
    } catch { this.noLock = true; }
  }
  exitLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch { /* ignore */ } }

  isDown(action) {
    if (!this.enabled) return false;
    if (this.touch.buttons.has(action)) return true;
    const b = BIND[action];
    return b ? b.some((k) => this.down.has(k)) : false;
  }
  pressed(action) {
    if (this.touch.pressed.has(action)) return true;
    if (!this.enabled && action !== 'pause') return false;
    const b = BIND[action];
    return b ? b.some((k) => this.pressedSet.has(k)) : false;
  }
  // Movement axes (-1..1). y = forward.
  get moveX() { return this.touch.active ? this.touch.mx : (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0); }
  get moveY() { return this.touch.active ? this.touch.my : (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0); }

  consumeLook() {
    const s = 0.0022 * this.sensitivity;
    const dx = (this.mdx + this.touch.lookDX) * s, dy = (this.mdy + this.touch.lookDY) * s * (this.invertY ? -1 : 1);
    this.mdx = this.mdy = 0; this.touch.lookDX = this.touch.lookDY = 0;
    return [dx, dy];
  }
  consumeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  endFrame() { this.pressedSet.clear(); this.touch.pressed.clear(); }
  keyLabel(action) { const b = BIND[action]; return b ? b[0].replace('Key', '').replace('Left', '').replace('Arrow', '') : '?'; }
}

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
