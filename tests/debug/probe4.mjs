export default async function (page, out, res) {
  res.nan = await page.evaluate(() => {
    const g = window.__game, hm = g.hm;
    let bad = 0, tot = 0, ex = [];
    for (let x = -1500; x <= 1500; x += 7) for (let z = -1700; z <= 1700; z += 7) { tot++; const h = hm.height(x, z); if (!Number.isFinite(h)) { bad++; if (ex.length < 5) ex.push([x, z, h]); } }
    const meshes = [];
    for (const m of g.city.meshes) { const p = m.geometry.attributes.position.array; let n = 0; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) n++; if (n) meshes.push(m.userData.kind + ':' + n + '/' + p.length); }
    let tn = 0; g.terrain.group.traverse((m) => { if (m.isMesh) { const p = m.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) tn++; } });
    // what is at the hole point?
    const e = g.net.nearestEdge(125, 215, 40);
    return { bad, tot, ex, meshes: meshes.slice(0, 20), meshCount: meshes.length, terrainNaN: tn, edge: e && { type: e.edge.type, d: +e.d.toFixed(1), x: +e.x.toFixed(1), z: +e.z.toFixed(1), trimA: e.edge.trimA, trimB: e.edge.trimB, len: e.edge.length }, h: hm.height(125, 215), block: !!g.city.blockAt?.(125, 215) };
  });
}
