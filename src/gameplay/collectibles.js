// "Nova Stars": 30 hidden collectibles. Positions from the layout are moved
// to the nearest reachable spot (not inside buildings or water) at startup.
import * as THREE from 'three';
import { collectiblePositions, WORLD, coastX } from '../world/layout.js';
import { glowTexture } from '../core/materials.js';

function starGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.42 : 1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? shape.lineTo(x, y) : shape.moveTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -0.125);
  return g;
}

export class Collectibles {
  constructor(game) {
    this.game = game;
    const col = game.col;
    this.points = collectiblePositions().map(([x, z]) => {
      let best = [x, z];
      const ok = (px, pz) => !col.insideBuilding(px, pz, 1.5) && px < coastX(pz) - 2 && game.hm.height(px, pz) > WORLD.seaLevel + 0.2 && !col.resolveCircle(px, pz, 1, game.ground.at(px, pz) + 0.3, 1.5).hit;
      if (!ok(x, z)) {
        outer: for (let r = 4; r < 80; r += 4) {
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
            const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
            if (ok(px, pz)) { best = [px, pz]; break outer; }
          }
        }
      }
      return { x: best[0], z: best[1], y: game.ground.at(best[0], best[1], 999) };
    });
    game.progress.stars = this.points;
    const n = this.points.length;
    this.mesh = new THREE.InstancedMesh(starGeometry(), new THREE.MeshStandardMaterial({ color: 0xffd54a, emissive: 0xffb300, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 }), n);
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd54a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), n);
    this.mesh.frustumCulled = false; this.glow.frustumCulled = false;
    game.scene.add(this.mesh, this.glow);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
  }

  update(dt) {
    const g = this.game, taken = new Set(g.state.stars);
    const t = g.time;
    let k = 0;
    const cam = g.camera;
    for (let i = 0; i < this.points.length; i++) {
      if (taken.has(i)) continue;
      const p = this.points[i];
      if (Math.abs(p.x - cam.position.x) > 400 || Math.abs(p.z - cam.position.z) > 400) continue;
      const y = p.y + 1.3 + Math.sin(t * 2 + i) * 0.18;
      this.q.setFromEuler(this.e.set(0, t * 1.8 + i, 0));
      this.m.compose(new THREE.Vector3(p.x, y, p.z), this.q, new THREE.Vector3(0.55, 0.55, 0.55));
      this.mesh.setMatrixAt(k, this.m);
      this.m.compose(new THREE.Vector3(p.x, y, p.z), cam.quaternion, new THREE.Vector3(3, 3, 3));
      this.glow.setMatrixAt(k, this.m);
      k++;
    }
    this.mesh.count = k; this.glow.count = k;
    this.mesh.instanceMatrix.needsUpdate = true; this.glow.instanceMatrix.needsUpdate = true;
    const f = g.player.vehicle || g.player;
    g.progress.checkStars(f.x, f.y + 1, f.z);
  }
}
