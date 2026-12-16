// Weapon definitions and the small hand-held meshes used by the player,
// officers and remote players. Meshes are built from a few boxes and
// cylinders: dark metal, polymer and wood, oriented along +Z (muzzle forward).
import * as THREE from 'three';

export const WEAPONS = {
  fist:    { ko: '주먹', short: '주먹', melee: true, dmg: 0.34, range: 1.7, rate: 0.48, price: 0 },
  bat:     { ko: '야구 방망이', short: '방망이', melee: true, dmg: 0.6, range: 2.2, rate: 0.72, price: 120 },
  pistol:  { ko: '권총 P9', short: 'P9', dmg: 0.36, range: 75, rate: 0.26, mag: 15, spread: 0.010, recoil: 0.018, price: 700, ammoPrice: 60, ammoPack: 45, loud: 1 },
  smg:     { ko: '기관단총 V-SMG', short: 'V-SMG', dmg: 0.2, range: 60, rate: 0.075, auto: true, mag: 32, spread: 0.028, recoil: 0.01, price: 2600, ammoPrice: 120, ammoPack: 128, loud: 1.1 },
  shotgun: { ko: '산탄총 M12', short: 'M12', dmg: 0.2, pellets: 8, range: 32, rate: 0.9, mag: 7, spread: 0.075, recoil: 0.05, price: 3200, ammoPrice: 140, ammoPack: 28, loud: 1.4 },
  rifle:   { ko: '돌격소총 AR-7', short: 'AR-7', dmg: 0.3, range: 120, rate: 0.11, auto: true, mag: 30, spread: 0.014, recoil: 0.014, price: 5600, ammoPrice: 220, ammoPack: 120, loud: 1.3 },
};
export const WEAPON_ORDER = ['fist', 'bat', 'pistol', 'smg', 'shotgun', 'rifle'];
export const isGun = (id) => !!WEAPONS[id] && !WEAPONS[id].melee;

const MAT = {};
function mats() {
  if (MAT.metal) return MAT;
  MAT.metal = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.38, metalness: 0.85 });
  MAT.poly = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.75, metalness: 0.05 });
  MAT.wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3c, roughness: 0.55, metalness: 0.0 });
  MAT.tan = new THREE.MeshStandardMaterial({ color: 0x6d6450, roughness: 0.7, metalness: 0.05 });
  return MAT;
}

function box(g, m, w, h, d, x, y, z, rx = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true;
  g.add(o); return o;
}
function cyl(g, m, r, len, x, y, z, seg = 10) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  o.rotation.x = Math.PI / 2; o.position.set(x, y, z); o.castShadow = true;
  g.add(o); return o;
}

// Origin = grip point in the hand; +Z = muzzle direction; +Y = up.
export function buildWeaponMesh(id) {
  const M = mats();
  const g = new THREE.Group();
  g.name = 'weapon:' + id;
  switch (id) {
    case 'pistol':
      box(g, M.metal, 0.03, 0.035, 0.19, 0, 0.055, 0.06);       // slide
      box(g, M.poly, 0.028, 0.03, 0.15, 0, 0.025, 0.05);        // frame
      box(g, M.poly, 0.028, 0.11, 0.045, 0, -0.03, -0.005, -0.25); // grip
      box(g, M.poly, 0.012, 0.012, 0.045, 0, 0.0, 0.05);        // trigger guard
      break;
    case 'smg':
      box(g, M.metal, 0.045, 0.06, 0.3, 0, 0.04, 0.08);
      cyl(g, M.metal, 0.012, 0.12, 0, 0.05, 0.28);
      box(g, M.poly, 0.032, 0.11, 0.045, 0, -0.035, 0.0, -0.2);
      box(g, M.poly, 0.03, 0.14, 0.04, 0, -0.06, 0.12);         // magazine
      box(g, M.poly, 0.03, 0.04, 0.2, 0, 0.03, -0.14);          // folding stock
      break;
    case 'shotgun':
      cyl(g, M.metal, 0.016, 0.62, 0, 0.055, 0.33);
      cyl(g, M.metal, 0.014, 0.42, 0, 0.022, 0.26);
      box(g, M.wood, 0.05, 0.05, 0.16, 0, 0.022, 0.3);          // pump
      box(g, M.metal, 0.05, 0.07, 0.2, 0, 0.04, 0.0);
      box(g, M.wood, 0.045, 0.09, 0.34, 0, -0.01, -0.24, 0.12); // stock
      break;
    case 'rifle':
      box(g, M.metal, 0.05, 0.07, 0.38, 0, 0.045, 0.08);
      cyl(g, M.metal, 0.011, 0.3, 0, 0.055, 0.42);
      box(g, M.tan, 0.055, 0.06, 0.2, 0, 0.05, 0.3);            // handguard
      box(g, M.poly, 0.035, 0.17, 0.05, 0, -0.06, 0.13, 0.25);  // magazine
      box(g, M.poly, 0.032, 0.1, 0.045, 0, -0.03, -0.02, -0.25);
      box(g, M.tan, 0.045, 0.08, 0.26, 0, 0.03, -0.24);         // stock
      box(g, M.metal, 0.02, 0.035, 0.12, 0, 0.1, 0.06);         // sight rail
      break;
    case 'bat': {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.016, 0.84, 10), M.wood);
      o.rotation.x = Math.PI / 2; o.position.set(0, 0, 0.36); o.castShadow = true; g.add(o);
      break;
    }
    default: return null;
  }
  return g;
}

// Where the muzzle is, relative to the grip, along +Z.
export const MUZZLE = { pistol: 0.17, smg: 0.34, shotgun: 0.64, rifle: 0.58, bat: 0.7 };
