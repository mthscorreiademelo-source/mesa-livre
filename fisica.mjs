// Corpo físico de uma peça solta, igual no navegador e no teste (testar.mjs). F vem de malha.mjs; s é a escala da peça.
// Base com muitos vértices no chão faz a peça tremer sem parar (medido em 31/12/2026: moeda, pilha e as miniaturas).
// Base redonda vira cilindro; a que não é redonda fica com no máximo 12 apoios.
export function corpoSolto(R, W, corpo, F, s, cada = () => {}) {
  const k = s / F.k / 10, pts = [], deitado = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
  const poe = d => d && cada(W.createCollider(d.setDensity(0).setFriction(.45).setRestitution(.12).setCollisionGroups(0x0001ffff), corpo));
  let piso = 1e9; for (const h of F.casco) for (let i = 2; i < h.length; i += 3) piso = Math.min(piso, h[i]);
  for (const h of F.casco) {
    let a = Float32Array.from(h, x => x * k); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    a.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); }); for (const x of a) pts.push(x);
    if (Math.min(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < .07) { // casco fino demais derruba o motor: vira caixa
      const m = hi.map((x, i) => Math.max(.02, (x - lo[i]) / 2)); poe(R.ColliderDesc.cuboid(...m).setTranslation((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] + m[2])); continue;
    }
    const chao = []; for (let i = 0; i < a.length; i += 3) if (h[i + 2] < piso + .3) chao.push([a[i], a[i + 1]]);
    if (chao.length > 4) {
      const X = chao.map(p => p[0]), Y = chao.map(p => p[1]), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2, r = (Math.max(...X) - Math.min(...X)) / 2, apoio = new Set(); let redonda = r > .3;
      for (let j = 0; j < 12; j++) { const c = Math.cos(j * Math.PI / 6), n = Math.sin(j * Math.PI / 6); let m = -1e9, w; for (const p of chao) { const d = (p[0] - cx) * c + (p[1] - cy) * n; if (d > m) { m = d; w = p; } } apoio.add(w); if (Math.abs(m / r - 1) > .06) redonda = false; }
      const z0 = piso * k;
      if (redonda) { poe(R.ColliderDesc.cylinder(.05, r).setTranslation(cx, cy, z0 + .05).setRotation(deitado)); for (let i = 2; i < a.length; i += 3) a[i] = Math.max(a[i], z0 + .06); }
      else { const q = []; for (let i = 0; i < a.length; i += 3) if (h[i + 2] >= piso + .3) q.push(a[i], a[i + 1], a[i + 2]); for (const p of apoio) q.push(p[0], p[1], z0); a = Float32Array.from(q); }
    }
    poe(R.ColliderDesc.convexHull(a));
  }
  const g = F.g / F.k ** 3 * s ** 3, e = g / F.g * k * k; // massa cresce com o cubo, inércia com a quinta potência
  corpo.setAdditionalMassProperties(g, { x: F.cm[0] * k, y: F.cm[1] * k, z: F.cm[2] * k }, { x: F.I[0] * e, y: F.I[1] * e, z: F.I[2] * e }, { x: 0, y: 0, z: 0, w: 1 }, true);
  return { pts, g };
}
