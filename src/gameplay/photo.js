// Photo mode (P): first-person camera with zoom; click or K takes a photo.
// Photos are checked for landmarks in frame (for Photo Club missions) and a
// small thumbnail is kept in the save.
import * as THREE from 'three';
import { LANDMARKS } from '../world/layout.js';
import { bus } from '../core/log.js';

const $ = (id) => document.getElementById(id);

export class PhotoMode {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.req = false;
    game.canvas.addEventListener('mousedown', (e) => { if (this.on && e.button === 0 && game.input.locked) this.req = true; });
  }
  toggle() {
    const g = this.game;
    if (g.player.vehicle && g.player.vehicle.speed > 3) { g.ui.toast('차를 세운 뒤 사진 모드를 사용하세요', 'warn'); return; }
    this.on = !this.on;
    g.photoMode = this.on;
    g.camRig.setMode(this.on ? 'photo' : (g.player.vehicle ? 'car' : 'foot'));
    if (this.on) { g.camRig.pitch = 0.05; g.camRig.photoFov = 50; }
    $('photoFrame').hidden = !this.on;
    document.getElementById('hud').classList.toggle('photo', this.on);
  }
  update() {
    const g = this.game;
    if (g.titleMode || g.ui.panelOpen) return;
    if (g.input.pressed('photo')) this.toggle();
    if (this.on && g.input.pressed('shot')) this.req = true;
    if (this.on && g.input.pressed('pause')) {
      // Esc leaves photo mode only; don't let the pause menu see it too.
      this.toggle();
      g.input.pressedSet.delete('Escape'); g.input.touch.pressed.delete('pause');
      this.suppressPause = performance.now();
    }
  }
  afterRender() {
    if (!this.req) return;
    this.req = false;
    const g = this.game;
    let thumb = null;
    try {
      const c = document.createElement('canvas'); c.width = 240; c.height = 135;
      c.getContext('2d').drawImage(g.renderer.domElement, 0, 0, 240, 135);
      thumb = c.toDataURL('image/jpeg', 0.6);
    } catch { thumb = null; }
    g.ui.flash();
    g.audio?.sfx('shutter');
    // landmarks in frame
    const cam = g.camera, v = new THREE.Vector3();
    const found = []; let quality = 0;
    for (const l of LANDMARKS) {
      const d = Math.hypot(l.x - cam.position.x, l.z - cam.position.z);
      if (d > 650) continue;
      const h = l.id === 'novaTower' ? 160 : l.id === 'pier' ? 25 : 12;
      v.set(l.x, g.ground.at(l.x, l.z, 999) + h, l.z).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 0.75 || Math.abs(v.y) > 0.85) continue;
      found.push(l.id);
      quality = Math.max(quality, (1 - Math.hypot(v.x, v.y * 0.8) * 0.8) * (d < 400 ? 1 : 0.75));
    }
    const s = g.state;
    s.stats.photos++;
    if (thumb) { s.photos.push(thumb); while (s.photos.length > 6) s.photos.shift(); }
    g.ui.toast(found.length ? '찰칵! ' + found.map((id) => LANDMARKS.find((l) => l.id === id).name).join(', ') : '찰칵! 사진을 찍었어요', 'info');
    bus.emit('photo', { landmarks: found, quality: Math.max(0, quality) });
  }
}
