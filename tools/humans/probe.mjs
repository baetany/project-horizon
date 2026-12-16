import { openPage } from './browser.mjs';
const [dl, rel] = process.argv.slice(2);
const { browser, page } = await openPage({ page: new URL('./page', import.meta.url).pathname, three: '/home/user/project-horizon/node_modules/three', dl });
await page.waitForFunction(() => window.ready);
const out = await page.evaluate(async (rel) => {
  const THREE = window.THREE;
  const mgr = new THREE.LoadingManager();
  mgr.setURLModifier((u) => /\.(tga|png|jpg|dds)$/i.test(u) ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' : u);
  const loader = new window.FBXLoader(mgr);
  const obj = await loader.loadAsync('http://local/dl/' + rel);
  const lines = [];
  const box = new THREE.Box3().setFromObject(obj);
  lines.push('box ' + JSON.stringify(box.min) + ' ' + JSON.stringify(box.max));
  let bones = 0;
  obj.traverse((o) => {
    if (o.isBone) { bones++; if (bones < 80) lines.push('bone ' + o.name + ' <- ' + (o.parent && o.parent.name) + ' pos ' + o.position.toArray().map(v => v.toFixed(1)).join(',')); }
    else if (o.isMesh) {
      const g = o.geometry; const mats = Array.isArray(o.material) ? o.material : [o.material];
      lines.push(`mesh ${o.name} skinned=${!!o.isSkinnedMesh} verts=${g.attributes.position.count} tris=${g.index ? g.index.count / 3 : g.attributes.position.count / 3} groups=${g.groups.length} mats=${mats.map(m => m.name + '|' + (m.map && m.map.name)).join(',')} attrs=${Object.keys(g.attributes).join(',')} bones=${o.skeleton ? o.skeleton.bones.length : 0}`);
    } else lines.push('node ' + o.type + ' ' + o.name + ' s=' + o.scale.toArray().join(',') + ' r=' + o.rotation.toArray().slice(0, 3).map(v => v.toFixed(2)).join(','));
  });
  lines.push('bones total ' + bones);
  for (const c of obj.animations) {
    lines.push(`clip ${c.name} dur=${c.duration.toFixed(2)} tracks=${c.tracks.length}`);
    for (const t of c.tracks.slice(0, 200)) if (/Bip01(\.|_Pelvis|_Spine\.)|Pelvis\.position|Bip01\.position|Footsteps/.test(t.name) || t.name.endsWith('.position') && c.tracks.indexOf(t) < 12) lines.push('  ' + t.name + ' n=' + t.times.length + ' v0=' + Array.from(t.values.slice(0, 4)).map(v => v.toFixed(2)).join(',') + ' vN=' + Array.from(t.values.slice(-4)).map(v => v.toFixed(2)).join(','));
  }
  return lines.join('\n');
}, rel);
console.log(out);
await browser.close();
