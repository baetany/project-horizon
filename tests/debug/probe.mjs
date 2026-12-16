// Probe: which mesh/material is under given screen points (for visual debugging)
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 1500));
  const view = JSON.parse(process.env.VIEW);
  await page.evaluate((v) => { const g = window.__game; g.env.setHour(v.hour); g.debugCam = { ...v }; }, view);
  await new Promise((r) => setTimeout(r, 2500));
  await page.screenshot({ path: `${out}/probe.png` });
  res.probe = await page.evaluate((pts) => {
    const g = window.__game, THREE = g.THREE;
    const rc = new THREE.Raycaster();
    return pts.map(([nx, ny]) => {
      rc.setFromCamera(new THREE.Vector2(nx, ny), g.camera);
      const hit = rc.intersectObjects(g.scene.children, true).find((h) => h.object.visible && h.object.isMesh);
      if (!hit) return null;
      const o = hit.object, geo = o.geometry, col = geo.attributes.color;
      const i = hit.face ? hit.face.a : -1;
      return { kind: o.userData.kind || o.name || o.type, mat: o.material.type, vc: o.material.vertexColors, color: col && i >= 0 ? [col.getX(i), col.getY(i), col.getZ(i)].map((x) => +x.toFixed(2)) : null, mcol: o.material.color?.getHexString(), map: !!o.material.map, d: +hit.distance.toFixed(1) };
    });
  }, JSON.parse(process.env.PTS));
}
