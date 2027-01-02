// Mesa livre. Na física e na cena tudo está em cm; os modelos chegam em mm. Z para cima.
// A mesa inteira é um objeto de dados (foto): peças com modelo, posição, giro, escala e cor. É o que se salva, se desfaz e,
// um dia, se manda para os outros jogadores.
import * as T from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import R from './lib/rapier.mjs';
import { deB64 } from './malha.mjs';
import { corpoSolto } from './fisica.mjs';
import * as G from './guarda.js';

const $ = i => document.getElementById(i), fmt = (x, d = 1) => x.toFixed(d).replace('.', ','), num = s => parseFloat(String(s).replace(',', '.'));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ESCALA = 40, PAL = 'c59560 663d2b 965b34 efc785 812e21 326567 35594a e3a345 312c28 45474a b55331 476964 ffce69 494d55 393d40'.split(' ').map(h => new T.Color('#' + h));
const CORES = ['#b9b9b4', '#efe6d2', '#c99a5b', '#7a4a2c', '#a83e2c', '#3f6f8f', '#5d7d46', '#3a3a3d'];
const TAM = [[60, 40], [90, 60], [120, 80]], MIN = 20, MAX = 200, QUAD = [0, 3.2, 2.54];
const SEMPECA = 'Não consegui baixar essa peça. Recarregue a página e tente de novo.';
// b: as quatro bordas do tampo [x0, x1, y0, y1]; o zero da mesa não muda quando uma borda anda
const S = { b: [-45, 45, -30, 30], mesa: false, quad: 1, grav: true, chao: false, lenta: false, alt: false, teto: null };
const tam = () => [S.b[1] - S.b[0], S.b[3] - S.b[2]], meio = () => [(S.b[0] + S.b[1]) / 2, (S.b[2] + S.b[3]) / 2], prende = (x, y, f = 0) => [T.MathUtils.clamp(x, S.b[0] + f, S.b[1] - f), T.MathUtils.clamp(y, S.b[2] + f, S.b[3] - f)];
const Z = new T.Vector3(0, 0, 1), I = new T.Quaternion(), quat = o => new T.Quaternion(o.x, o.y, o.z, o.w), vec = o => new T.Vector3(o.x, o.y, o.z), giroZ = a => new T.Quaternion().setFromAxisAngle(Z, a);
let avisoT; const avisa = (t, ms = 4200) => { const a = $('aviso'); a.textContent = t; a.hidden = false; clearTimeout(avisoT); if (ms) avisoT = setTimeout(() => a.hidden = true, ms); };

try {
const [BIB] = await Promise.all([fetch('biblioteca.json').then(r => r.json()), R.init()]);
const FICHA = new Map(BIB.map(b => [b.id, b])); let MINHAS = [];

// ---------- cena
const ren = new T.WebGLRenderer({ canvas: $('c'), antialias: true }); ren.setPixelRatio(Math.min(devicePixelRatio, 1.8)); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
const sc = new T.Scene(); sc.background = new T.Color('#1d3a32');
const cam = new T.PerspectiveCamera(36, 1, .4, 1000); cam.up.set(0, 0, 1);
const oc = new OrbitControls(cam, ren.domElement); oc.minDistance = 4; oc.maxDistance = 500; oc.maxPolarAngle = 1.55; oc.addEventListener('change', () => suja(2));
sc.add(new T.HemisphereLight('#fff3dc', '#5b6d5f', 1.5));
const sol = new T.DirectionalLight('#fff0d0', 2.4); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.normalBias = .03; sol.shadow.bias = -.0004; sc.add(sol, sol.target);
const mesaG = new T.Group(); sc.add(mesaG);
const anel = new T.Mesh(new T.RingGeometry(.93, 1, 48), new T.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: .95, depthTest: false })); anel.renderOrder = 5; anel.visible = false; sc.add(anel);
const contorno = new T.Box3Helper(new T.Box3(), '#ffd98a'); contorno.visible = false; sc.add(contorno);
const W = new R.World({ x: 0, y: 0, z: -981 }); W.timestep = 1 / 120; W.numSolverIterations = 8;
let tampo; const quadro = () => { // tampo, borda e quadriculado
  const [w, h] = tam(), [cx, cy] = meio(), [x0, x1, y0, y1] = S.b; mesaG.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); mesaG.clear();
  const borda = new T.Mesh(new T.BoxGeometry(w + 5, h + 5, 3).translate(cx, cy, -1.56), new T.MeshStandardMaterial({ color: '#5a3823', roughness: .8 })), pano = new T.Mesh(new T.PlaneGeometry(w, h).translate(cx, cy, 0), new T.MeshStandardMaterial({ color: '#2f5a4e', roughness: 1 }));
  pano.receiveShadow = borda.receiveShadow = true; borda.position.z = -.03; mesaG.add(borda, pano);
  const q = QUAD[S.quad]; if (q) { const p = []; for (let i = Math.ceil(x0 / q); i * q <= x1; i++) p.push(i * q, y0, .01, i * q, y1, .01); for (let i = Math.ceil(y0 / q); i * q <= y1; i++) p.push(x0, i * q, .01, x1, i * q, .01);
    mesaG.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)), new T.LineBasicMaterial({ color: '#9fc4b0', transparent: true, opacity: .28 }))); }
  if (tampo) W.removeCollider(tampo, true); tampo = W.createCollider(R.ColliderDesc.cuboid(w / 2 + 2.5, h / 2 + 2.5, 2).setTranslation(cx, cy, -2).setFriction(.5));
  const m = Math.max(w, h) * .62; Object.assign(sol.shadow.camera, { left: -m, right: m, top: m, bottom: -m, near: 1, far: 460 }); sol.shadow.camera.updateProjectionMatrix(); const L = Math.max(1, m / 75); sol.position.set(cx - 50 * L, cy - 66 * L, 124 * L); sol.target.position.set(cx, cy, 0);
  $('tam').textContent = `${fmt(w, 0)} × ${fmt(h, 0)} cm`; for (const [i, v] of [['m_w', w], ['m_h', h]]) if (document.activeElement !== $(i)) $(i).value = fmt(v, 0); $('m_real').textContent = `Em 1:40, um terreno de ${fmt(w * ESCALA / 100, 0)} × ${fmt(h * ESCALA / 100, 0)} m${q ? `, com ${Math.floor(w / q)} × ${Math.floor(h / q)} quadrados` : ''}.`; $('quad').textContent = q ? `Quadrado de ${fmt(q * 10, q === 2.54 ? 1 : 0)} mm` : 'Sem quadriculado'; suja(); };

// ---------- modelos
const MOD = new Map();
const arrays = d => { const i = new Int16Array(deB64(d.v).buffer), v = new Float32Array(i.length); for (let k = 0; k < i.length; k++) v[k] = i[k] * d.q / 10; const b = deB64(d.f).buffer; return { v, f: d.curto ? new Uint16Array(b) : new Uint32Array(b), c: d.c && deB64(d.c) }; };
function geometria({ v, f, c }, cores = PAL) {
  const g = new T.BufferGeometry();
  if (!c) { g.setAttribute('position', new T.BufferAttribute(v, 3)); g.setIndex(new T.BufferAttribute(f, 1)); }
  else { const P = new Float32Array(f.length * 3), C = new Float32Array(f.length * 3); for (let i = 0; i < f.length; i++) { for (let j = 0; j < 3; j++) P[i * 3 + j] = v[f[i] * 3 + j]; cores[c[i / 3 | 0]].toArray(C, i * 3); } g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); }
  g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
function modelo(id) {
  if (!MOD.has(id)) MOD.set(id, (async () => {
    const f = FICHA.get(id) || MINHAS.find(m => m.id === id), d = FICHA.has(id) ? await fetch(`modelos/${id}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }) : await G.leModelo(id);
    if (!d) throw new Error('sem malha'); const a = arrays(d), cores = d.pal?.map(h => new T.Color(h));
    const base = []; for (let i = 0; i < a.v.length; i += 3) base.push(i); // pontos de apoio do cenário
    return { id, f: f || { n: 'Peça', mm: d.mm }, mm: d.mm, tipo: d.tipo, fis: d.fis, v: a.v, idx: a.f instanceof Uint32Array ? a.f : Uint32Array.from(a.f), geo: geometria(a, cores), cor: !!a.c, portas: (d.portas || []).map(p => { const q = arrays(p); return { ...p, geo: geometria(q, p.pal?.map(h => new T.Color(h))) }; }) };
  })().catch(e => { MOD.delete(id); throw e; }));
  return MOD.get(id);
}

// ---------- peças
const P = new Map(), DONO = new Map(); let sel = null, presa = null, seq = Date.now();
const novoId = () => (seq++).toString(36);
const solta = p => p.t === 'peca', pos = p => p.corpo.translation(), rot = p => quat(p.corpo.rotation());
const dims = p => { const a = new T.Vector3(...p.mod.mm).multiplyScalar(p.s), m = new T.Matrix4().makeRotationFromQuaternion(p.e).elements; return [0, 1, 2].map(r => Math.abs(m[r]) * a.x + Math.abs(m[4 + r]) * a.y + Math.abs(m[8 + r]) * a.z); };
const emPe = p => new T.Vector3(0, 0, 1).applyQuaternion(rot(p).multiply(p.e.clone().invert())).z;
const yaw = p => { const v = new T.Vector3(1, 0, 0).applyQuaternion(rot(p).multiply(p.e.clone().invert())); return Math.atan2(v.y, v.x); };
/** ponto mais baixo da peça naquele giro, medido da origem */
function fundo(p, q) { let m = 1e9; const v = new T.Vector3(), pts = p.pts; for (let i = 0; i < pts.length; i += 3) m = Math.min(m, v.set(pts[i], pts[i + 1], pts[i + 2]).applyQuaternion(q).z); return m; }
function corpo(p) { // refaz o corpo físico (ao criar, mudar escala ou tipo)
  const old = p.corpo, t = old ? old.translation() : { x: 0, y: 0, z: 0 }, q = old ? old.rotation() : { x: 0, y: 0, z: 0, w: 1 };
  if (old) { for (let i = 0; i < old.numColliders(); i++) DONO.delete(old.collider(i).handle); for (const d of p.portas) if (d.b) { DONO.delete(d.b.collider(0).handle); W.removeRigidBody(d.b); d.b = null; } W.removeRigidBody(old); }
  const m = p.mod, s = p.s, guarda = c => { DONO.set(c.handle, p); return c; };
  if (solta(p)) {
    p.corpo = W.createRigidBody((S.grav ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.kinematicPositionBased()).setTranslation(t.x, t.y, t.z).setRotation(q).setCcdEnabled(true).setAngularDamping(.6).setLinearDamping(.05));
    Object.assign(p, corpoSolto(R, W, p.corpo, m.fis, s, guarda));
  } else {
    p.corpo = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(t.x, t.y, t.z).setRotation(q));
    const v = m.v.map(x => x * s); guarda(W.createCollider(R.ColliderDesc.trimesh(v, m.idx).setFriction(.5).setRestitution(.1).setCollisionGroups(0x0002ffff), p.corpo));
    const n = v.length / 3, st = Math.max(1, Math.floor(n / 3000)), pts = []; for (let i = 0; i < n; i += st) pts.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); p.pts = pts;
    for (const d of p.portas) { d.b = W.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()); const c = (d.caixa || [0, d.L, d.s * .84 / s - 1 / s, d.s * .84 / s + 1 / s, 4, 44]).map(v => v * s / 20); DONO.set(W.createCollider(R.ColliderDesc.cuboid(c[1] - c[0], c[3] - c[2], c[5] - c[4]).setTranslation(c[0] + c[1], c[2] + c[3], c[4] + c[5]).setFriction(.15).setCollisionGroups(0x00040001), d.b).handle, d); }
  }
  p.r = Math.max(...dims(p).slice(0, 2)) / 20; p.grupo.children[0].scale.setScalar(s); portas(p); p.parado = 0; suja();
}
function portas(p, dt = 0) { let mexe = false; if (!p.portas.length) return false; const t = vec(pos(p)), q = rot(p);
  for (const d of p.portas) { const v = d.alvo - d.ang; if (v) { d.ang += Math.sign(v) * Math.min(Math.abs(v), dt * (d.curso ? 9 : 3.4)); mexe = true; }
    const a = giroZ(d.a0 * Math.PI / 180 + (d.curso ? 0 : d.ang)), dx = d.x / 10 + (d.curso ? d.ang : 0), l = new T.Vector3(dx * p.s, d.y * p.s / 10, 0); d.look.position.set(dx, d.y / 10, 0); d.look.quaternion.copy(a);
    if (d.b) { const w = l.applyQuaternion(q).add(t), r = q.clone().multiply(a); if (dt) { d.b.setNextKinematicTranslation(w); d.b.setNextKinematicRotation(r); } else { d.b.setTranslation(w, true); d.b.setRotation(r, true); } } }
  return mexe; }
async function cria(o) { // o: { m, t, p, q, s, c, k, n, e, d }
  const m = await modelo(o.m), t = o.t || (m.fis ? m.tipo : 'cenario');
  const p = { id: o.id || novoId(), m: o.m, mod: m, t, s: o.s || m.f.s || 1, c: o.c || m.f.c || CORES[0], k: !!o.k, n: o.n || m.f.n, e: o.e ? new T.Quaternion(...o.e) : I.clone(), nota: o.nota, grupo: new T.Group(), portas: [], parado: 0 };
  const corpoV = new T.Group(), mt = new T.MeshStandardMaterial({ roughness: .82, flatShading: true, ...(m.cor ? { vertexColors: true } : { color: p.c }) }), x = new T.Mesh(m.geo, mt); corpoV.add(x);
  p.portas = m.portas.map((d, i) => { const l = new T.Mesh(d.geo, mt); corpoV.add(l); const un = d.curso ? .1 : d.s * Math.PI / 180, ab = un * (d.curso || d.abre), ang = o.d?.[i] ?? (d.ini == null ? ab : un * d.ini); return { ...d, look: l, ab, ang, alvo: ang, porta: p }; });
  corpoV.children.forEach(l => l.castShadow = l.receiveShadow = true); p.mat = mt; p.grupo.add(corpoV); sc.add(p.grupo); P.set(p.id, p); corpo(p);
  if (o.p) poe(p, o.p[0], o.p[1], o.p[2], o.q ? new T.Quaternion(...o.q) : I); return p;
}
function poe(p, x, y, z, q = rot(p)) { p.corpo.setTranslation({ x, y, z }, true); p.corpo.setRotation(q, true); if (solta(p)) { p.corpo.setLinvel({ x: 0, y: 0, z: 0 }, true); p.corpo.setAngvel({ x: 0, y: 0, z: 0 }, true); } portas(p); p.parado = 0; suja(); }
function remove(p) { turma.delete(p); if (presa?.p === p) presa = null; if (sel === p) escolhe(null); for (let i = 0; i < p.corpo.numColliders(); i++) DONO.delete(p.corpo.collider(i).handle); for (const d of p.portas) if (d.b) { DONO.delete(d.b.collider(0).handle); W.removeRigidBody(d.b); } W.removeRigidBody(p.corpo); sc.remove(p.grupo); p.mat.dispose(); P.delete(p.id); acorda(); suja(); }
const acorda = () => { for (const p of P.values()) if (solta(p) && S.grav) p.corpo.wakeUp(); };

// ---------- onde uma peça pousa
const topo = () => S.teto ?? 200, escondida = p => S.teto != null && pos(p).z >= S.teto - .3;
const eDe = c => { const d = DONO.get(c.handle); return d?.porta || d; };
function chao(x, y, fora, soFixo, z = topo() - .02) {
  const h = W.castRay(new R.Ray({ x, y, z }, { x: 0, y: 0, z: -1 }), 400, true, undefined, undefined, undefined, undefined, c => { const p = eDe(c); return !p || !(fora.has(p) || escondida(p) || DONO.get(c.handle).porta || (soFixo && solta(p))); });
  return h ? z - h.timeOfImpact : -1;
}
/** pouso de peça solta: se a base encosta na parede, escorrega para o lado em vez de subir nela */
function pouso(p, x, y) {
  const fora = new Set([p]), r = emPe(p) > .9 ? p.r * .96 : .3; let c = chao(x, y, fora);
  for (let i = 0; i < 16; i++) { let ax = 0, ay = 0; const b = chao(x, y, fora, true); for (let j = 0; j < 16; j++) { const a = j * Math.PI / 8, X = Math.cos(a), Y = Math.sin(a); if (chao(x + X * r, y + Y * r, fora, true) > b + .45) { ax -= X; ay -= Y; } } const l = Math.hypot(ax, ay); if (l < .01) break; x += ax / l * .2; y += ay / l * .2; c = chao(x, y, fora); }
  return { x, y, z: Math.max(0, c) };
}
/** as partes do mesmo prédio que estão montadas juntas */
const predio = o => { const t = pos(o); return [...P.values()].filter(a => { if (a.mod.f.kit !== o.mod.f.kit) return false; const u = pos(a); return Math.hypot(u.x - t.x, u.y - t.y) < .5; }); };
/** cenário assenta no ponto mais alto que encontra embaixo; andares do mesmo prédio se encaixam sozinhos */
function assenta(p, x, y, q, fora) {
  const K = p.mod.f.kit; if (K) for (const o of P.values()) if (o !== p && !fora.has(o) && o.mod.f.kit === K && Math.abs(o.s - p.s) < .001) { const t = pos(o); if (Math.hypot(t.x - x, t.y - y) < (presa?.novo ? 4 : 1.6) && !predio(o).some(a => a !== p && a.m === p.m) && Math.abs(rot(o).angleTo(q)) < .14) return { x: t.x, y: t.y, z: t.z + (p.mod.f.z - o.mod.f.z) * p.s / 10, q: rot(o), enc: true }; }
  const f = fundo(p, q), v = new T.Vector3(), b = []; for (let i = 0; i < p.pts.length; i += 3) { v.set(p.pts[i], p.pts[i + 1], p.pts[i + 2]).applyQuaternion(q); if (v.z < f + .06) b.push([v.x, v.y]); }
  const st = Math.max(1, Math.floor(b.length / 140)); let z = 0; for (let i = 0; i < b.length; i += st) z = Math.max(z, chao(x + b[i][0], y + b[i][1], fora, true)); return { x, y, z: z - f, q };
}
/** caixa da peça onde ela está agora, mesmo que a tela ainda não tenha redesenhado */
const caixaDe = p => { p.grupo.position.copy(pos(p)); p.grupo.quaternion.copy(rot(p)); p.grupo.updateMatrixWorld(true); return new T.Box3().setFromObject(p.grupo); };
/** o que está em cima do cenário vai junto com ele */
function carga(p) { const base = p.mod.f.kit && BIB.find(b => b.kit === p.mod.f.kit).id === p.m, todo = base ? predio(p) : [p], b = new T.Box3(), t = pos(p), r = []; for (const o of todo) b.union(caixaDe(o));
  for (const o of P.values()) { if (o === p) continue; if (base && todo.includes(o)) { r.push(o); continue; } const u = pos(o); if (u.x > b.min.x && u.x < b.max.x && u.y > b.min.y && u.y < b.max.y && u.z > t.z + .05) r.push(o); } return r; }
function levaCena(p, x, y, z, q, junto) { const a = vec(pos(p)), dq = q.clone().multiply(rot(p).invert()), n = new T.Vector3(x, y, z); poe(p, x, y, z, q); for (const o of junto) { const u = vec(pos(o)).sub(a).applyQuaternion(dq).add(n); poe(o, u.x, u.y, u.z, dq.clone().multiply(rot(o))); } andares(); }
function vaga(p) { // lugar livre perto do centro da vista
  const c = oc.target, [X, Y] = prende(c.x, c.y), r = p.r, f = Math.min(r, 3);
  let rigor; const nua = (x, y) => !solta(p) || S.teto != null || [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => chao(x + a, y + b, new Set([p]), true) < .6);
  const livre = (x, y) => { for (const o of P.values()) { if (o === p || escondida(o)) continue; const t = pos(o); if (solta(p) ? solta(o) && Math.hypot(t.x - x, t.y - y) < r + o.r + .2 : (rigor || !solta(o)) && (() => { const b = caixaDe(o), d = dims(p); return x + d[0] / 20 > b.min.x && x - d[0] / 20 < b.max.x && y + d[1] / 20 > b.min.y && y - d[1] / 20 < b.max.y; })()) return false; } return true; };
  for (rigor of [true, false]) for (let i = 0; i < 260; i++) { const a = i * 2.4, d = Math.sqrt(i) * (solta(p) ? 1.9 : 2.6), x = X + d * Math.cos(a), y = Y + d * Math.sin(a); if (x > S.b[0] + f && x < S.b[1] - f && y > S.b[2] + f && y < S.b[3] - f && livre(x, y) && nua(x, y)) return [x, y]; }
  return [X, Y];
}
function larga(p, x, y, q = rot(p), alto = .5) { if (solta(p)) { p.corpo.setRotation(q, true); const l = pouso(p, x, y); poe(p, l.x, l.y, l.z - fundo(p, q) + (S.grav ? alto : 0), q); } else { const l = assenta(p, x, y, q, new Set([p])); poe(p, l.x, l.y, l.z, l.q); andares(); } }
async function traz(id, o = {}) {
  marca(); const p = await cria({ m: id, ...o }); let [x, y] = vaga(p);
  const K = p.mod.f.kit, irmao = K && [...P.values()].find(a => a !== p && a.mod.f.kit === K); // andar novo vai direto para o prédio que já está na mesa
  if (irmao && ![...P.values()].some(a => a !== p && a.m === p.m)) { if (p.s !== irmao.s) { p.s = irmao.s; corpo(p); } const t = pos(irmao); x = t.x; y = t.y; larga(p, x, y, rot(irmao)); } else larga(p, x, y, o.q ? new T.Quaternion(...o.q) : I, 1.4);
  escolhe(p); salva(); return p;
}

// ---------- foto da mesa, desfazer e salvar
const r4 = x => Math.round(x * 1e4) / 1e4;
const foto = () => ({ v: 2, b: S.b.map(r4), quad: S.quad, pecas: [...P.values()].map(p => { const t = pos(p), q = p.corpo.rotation(); return { id: p.id, m: p.m, t: p.t, p: [t.x, t.y, t.z].map(r4), q: [q.x, q.y, q.z, q.w].map(r4), s: r4(p.s), c: p.c, n: p.n, ...(p.k && { k: 1 }), ...(p.nota && { nota: p.nota }), ...(p.e.angleTo(I) > .01 && { e: p.e.toArray().map(r4) }), ...(p.portas.length && { d: p.portas.map(d => r4(d.alvo)) }) }; }) });
const antes = [], depois = []; let vez = 0;
const marca = () => { antes.push(JSON.stringify(foto())); if (antes.length > 60) antes.shift(); depois.length = 0; botoes(); };
async function monta(f) {
  const v = ++vez, ids = [...new Set(f.pecas.map(p => p.m))]; const falta = new Set(); await Promise.all(ids.map(i => modelo(i).catch(() => falta.add(i)))); if (v !== vez) return;
  const s = sel?.id, st = [...turma].map(p => p.id); for (const p of [...P.values()]) remove(p); { const [w, h] = TAM[f.tam] || TAM[1]; S.b = f.b ? [...f.b] : [-w / 2, w / 2, -h / 2, h / 2]; } S.quad = f.quad ?? 1; quadro(); S.teto = null;
  for (const o of f.pecas) if (!falta.has(o.m)) { await cria(o); if (v !== vez) return; }
  andares(); escolhe(P.get(s) || null); for (const i of st) if (P.has(i)) turma.add(P.get(i)); if (turma.size) mostraTurma(); if (falta.size) avisa(`${falta.size} peça importada desta mesa não está neste aparelho nem na conta.`); suja();
}
/** terreno livre para um prédio inteiro; se não houver, a mesa cresce para a direita, ou para o fundo */
function lote(ps) { const f = ps.reduce((b, p) => b.union(p.mod.geo.boundingBox.clone().applyMatrix4(new T.Matrix4().makeScale(p.s, p.s, p.s))), new T.Box3()), usado = [...P.values()].filter(o => !ps.includes(o)).map(caixaDe);
  const [x0, x1, y0, y1] = S.b, g = 1.5, [cx, cy] = meio(); let bom = null, dist = 1e9;
  for (let x = x0 - f.min.x + g; x + f.max.x + g <= x1; x += 1.5) for (let y = y0 - f.min.y + g; y + f.max.y + g <= y1; y += 1.5) { const d = Math.hypot(x + (f.min.x + f.max.x) / 2 - cx, y + (f.min.y + f.max.y) / 2 - cy); if (d < dist && !usado.some(u => x + f.min.x - g < u.max.x && x + f.max.x + g > u.min.x && y + f.min.y - g < u.max.y && y + f.max.y + g > u.min.y)) { dist = d; bom = { x, y, z: 0 }; } }
  if (bom) return bom; const w = f.max.x - f.min.x, h = f.max.y - f.min.y, nx = Math.ceil(w + 4), ny = Math.ceil(h + 4), cresce = (i, n) => { S.b[i] += n; };
  if (x1 - x0 + nx <= MAX) { bom = { x: x1 + 2 - f.min.x, y: T.MathUtils.clamp(cy - (f.min.y + f.max.y) / 2, y0 + g - f.min.y, Math.max(y0 + g - f.min.y, y1 - g - f.max.y)), z: 0 }; cresce(1, nx); if (h + 3 > y1 - y0) S.b[3] = y0 + Math.ceil(h + 3); }
  else if (y1 - y0 + ny <= MAX) { bom = { x: x0 + g - f.min.x, y: y1 + 2 - f.min.y, z: 0 }; cresce(3, ny); } else { avisa('A mesa está cheia e já chegou ao tamanho máximo. O prédio entrou por cima do que havia.'); return { x: cx, y: cy, z: 0 }; }
  quadro(); vista('toda'); avisa('Aumentei a mesa para caber o prédio inteiro.'); return bom; }
/** põe no prédio de `c` as partes que faltam (todas, ou só `so`) */
async function completa(kit, c, so) {
  let t = c && { ...pos(c) }, z0 = c ? c.mod.f.z * c.s / 10 : 0; const q = c ? rot(c) : I, s = c?.s, ja = new Set(c ? predio(c).map(p => p.m) : []), novas = [];
  for (const a of BIB.filter(a => a.kit === kit && !ja.has(a.id) && (!so || a.id === so))) novas.push([await cria({ m: a.id, s }), a]);
  if (!t && novas.length) t = lote(novas.map(n => n[0])); for (const [p, a] of novas) poe(p, t.x, t.y, t.z - z0 + a.z * p.s / 10, q);
  acorda(); andares(); salva(); }
const volta = async (de, para) => { if (!de.length || presa || puxaB) return; para.push(JSON.stringify(foto())); const f = JSON.parse(de.pop()); await monta(f); botoes(); salva(); };
const botoes = () => { $('desfaz').disabled = !antes.length; $('refaz').disabled = !depois.length; };
let salvaT, mexeu = false, gravando = false;
const estado = t => $('guarda').textContent = t ?? (G.naConta() ? 'Salvo na sua conta' : 'Salvo neste aparelho');
function salva() { mexeu = true; clearTimeout(salvaT); salvaT = setTimeout(async () => { if (presa || puxaB || gravando || [...P.values()].some(p => solta(p) && S.grav && !p.corpo.isSleeping() && p.parado < 60)) return salva(); gravando = true; try { await G.grava('mesas', 'atual', { ...foto(), t: Date.now() }); estado(); } catch { estado('Salvo só neste aparelho'); } gravando = false; }, 1300); }

// ---------- painel da peça
const turma = new Set(); let varias = false; // várias peças escolhidas com Ctrl (ou com o botão Várias, no toque)
const unidades = () => { const s = new Set(); for (const p of turma) s.add(p.mod.f.kit ? predio(p).filter(o => turma.has(o))[0] : p); return [...s]; };
function soma(p) { const l = p.mod.f.kit ? predio(p) : [p]; if (!turma.size && sel && !l.includes(sel)) for (const o of sel.mod.f.kit ? predio(sel) : [sel]) turma.add(o); const tira = turma.size && l.every(o => turma.has(o)); for (const o of l) tira ? turma.delete(o) : turma.add(o); mostraTurma(p); }
function mostraTurma(p) { const u = unidades(); if (u.length < 2) return escolhe(u.length ? (u[0] === p || !p || !turma.has(p) ? u[0] : p) : null); sel = null; $('sel').hidden = true; mesaSel(false); document.body.classList.remove('pecas'); $('turmaP').hidden = false; $('t_n').textContent = `${u.length} peças juntas`; suja(); }
function escolhe(p) { sel = p; turma.clear(); $('turmaP').hidden = true; if (p) mesaSel(false); $('sel').hidden = !p; if (p) $('mais').textContent = $('sel').classList.toggle('aberto', !!p.nota) ? 'Menos' : 'Mais'; if (p) document.body.classList.remove('pecas'); painel(); suja(); }
function painel() {
  const p = sel; if (!p) return; const d = dims(p), so = solta(p); $('nome').textContent = p.n; $('nota').hidden = !p.nota; $('nota').textContent = p.nota || '';
  $('medida').textContent = `${fmt(d[0])} × ${fmt(d[1])} × ${fmt(d[2])} mm`;
  for (const [i, v] of [['f_mm', fmt(d[2])], ['f_m', fmt((d[2] - (p.mod.f.base || 0) * p.s) * ESCALA / 1000, 2)], ['f_pc', fmt(p.s * 100, p.s === 1 ? 0 : 1)]]) if (document.activeElement !== $(i)) $(i).value = v;
  $('prontos').innerHTML = [['Original', 'o'], ...(so ? [['1,70 m', 1.7], ['1,90 m', 1.9], ['Montado, 2,50 m', 2.5]] : [])].map(([n, v]) => `<button data-v="${v}">${n}</button>`).join('');
  $('cores').hidden = p.mod.cor; $('cores').innerHTML = CORES.map((c, i) => `<button data-c="${c}" class="${c === p.c ? 'on' : ''}" style="background:${c}" aria-label="Cor ${i + 1}"></button>`).join('');
  const K = p.mod.f.kit; $('partes').hidden = !K; if (K) { const ja = new Set(predio(p).map(a => a.m)); $('partes').innerHTML = `<i>Partes do prédio</i>` + BIB.filter(b => b.kit === K).map(b => `<button data-p="${b.id}" class="${ja.has(b.id) ? 'on' : ''}" aria-pressed="${ja.has(b.id)}">${esc(b.n.split(', ')[1])}</button>`).join(''); }
  $('pe').hidden = !so; $('empurra').hidden = !so || !S.grav; $('cima').hidden = !!FICHA.get(p.m); $('sobe').hidden = $('desce').hidden = S.grav; $('deita').hidden = !!p.mod.f.kit;
  $('trava').textContent = p.k ? 'Destravar' : 'Travar'; $('trava').classList.toggle('on', p.k); $('tipo').hidden = !p.mod.fis || !!FICHA.get(p.m); $('tipo').textContent = so ? 'Virar cenário fixo' : 'Virar peça solta'; cabe();
}
function cabe() { const p = sel, e = $('cabe'); if (!p) return; e.className = '';
  if (!solta(p)) { const t = pos(p).z; e.textContent = t > .05 ? `Apoiado a ${fmt(t * 10)} mm da mesa` : 'Apoiado na mesa'; return; }
  if (presa?.p === p) { e.textContent = 'Solte para pousar'; return; } if (S.grav && p.parado < 20) { e.textContent = 'Caindo'; return; }
  const u = emPe(p), t = pos(p), h = dims(p)[2] / 10; if (u < .97) { e.textContent = u < .5 ? 'Tombado' : 'Torto, apoiado em alguma coisa'; return; }
  const r = W.castRay(new R.Ray({ x: t.x, y: t.y, z: t.z + .3 }, { x: 0, y: 0, z: 1 }), 80, false, undefined, undefined, undefined, undefined, c => { const o = eDe(c); return !!o && !solta(o); });
  if (!r) { e.textContent = 'Em pé, sem teto acima'; return; } const s = (r.timeOfImpact + .3 - h) * 10; e.className = s < 0 ? 'nao' : ''; e.textContent = s < 0 ? `Não cabe em pé: faltam ${fmt(-s)} mm` : `Em pé, sobram ${fmt(s)} mm até o teto`; }
function escala(p, s) { if (!(s > 0)) return; s = Math.max(.001, Math.min(50, s)); if (Math.max(...p.mod.mm) * s > 1500 || Math.max(...p.mod.mm) * s < 2) return avisa('Esse tamanho não cabe na mesa: o limite vai de 2 mm a 1,5 m.'); marca(); p.s = s; p.nota = undefined; const t = pos(p), q = rot(p); corpo(p); larga(p, t.x, t.y, q, .2); painel(); salva(); }
const alturaNat = p => dims(p)[2] / p.s;
$('f_mm').onchange = e => sel && escala(sel, num(e.target.value) / alturaNat(sel));
$('f_m').onchange = e => sel && escala(sel, num(e.target.value) * 1000 / ESCALA / (alturaNat(sel) - (sel.mod.f.base || 0)));
$('f_pc').onchange = e => sel && escala(sel, num(e.target.value) / 100);
for (const i of ['f_mm', 'f_m', 'f_pc']) $(i).onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('prontos').onclick = e => { const v = e.target.dataset.v; if (v && sel) escala(sel, v === 'o' ? 1 : v * 1000 / ESCALA / (alturaNat(sel) - (sel.mod.f.base || 0))); };
$('partes').onclick = async e => { const id = e.target.dataset.p, p = sel; if (!id || !p) return; marca(); S.teto = null; const l = predio(p), a = l.find(o => o.m === id);
  if (a) { if (l.length === 1) return avisa('É a última parte do prédio. Para tirar, use Tirar da mesa.'); if (a === p) escolhe(l.find(o => o !== a)); remove(a); acorda(); andares(); salva(); } else try { await completa(p.mod.f.kit, p, id); } catch (x) { console.error(x); avisa(SEMPECA); } painel(); };
$('cores').onclick = e => { const c = e.target.dataset.c; if (c && sel) { marca(); sel.c = c; sel.mat.color.set(c); painel(); suja(); salva(); } };
function gira(p, a, sem) { if (!p || p.k) return p?.k && avisa('Peça travada.'); if (!sem) marca(); const t = pos(p), q = giroZ(a).multiply(rot(p)); if (solta(p)) { p.corpo.setRotation(q, true); p.parado = 0; } else levaCena(p, t.x, t.y, t.z, q, carga(p)); suja(); salva(); }
for (const [i, g] of [['gl', 1], ['gr', -1]]) { let h; const fim = () => clearInterval(h); $(i).addEventListener('pointerdown', () => { gira(sel, g * Math.PI / 12); h = setInterval(() => gira(sel, g * Math.PI / 36, true), 80); }); for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) $(i).addEventListener(n, fim); $(i).addEventListener('click', e => { if (!e.detail) gira(sel, g * Math.PI / 12); }); }
const comSel = f => () => { if (!sel) return; if (sel.k) return avisa('Peça travada. Destrave para mexer.'); f(sel); };
$('pe').onclick = comSel(p => { marca(); const t = pos(p); larga(p, t.x, t.y, giroZ(yaw(p)).multiply(p.e)); salva(); });
$('deita').onclick = comSel(p => { marca(); const t = pos(p), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2).multiply(rot(p)); larga(p, t.x, t.y, q); salva(); });
$('cima').onclick = comSel(p => { marca(); const m = new T.Matrix4().makeRotationFromQuaternion(rot(p)), e = m.elements, n = e.map((x, i) => i % 4 < 3 && i < 12 ? Math.round(x) : x); const M = new T.Matrix4().fromArray(n); if (Math.abs(M.determinant() - 1) > .01) return avisa('Deixe a peça reta antes.'); p.e.setFromRotationMatrix(M); p.r = Math.max(...dims(p).slice(0, 2)) / 20; painel(); salva(); });
$('empurra').onclick = comSel(p => { marca(); const a = Math.random() * 6.28, j = p.g * 26, t = pos(p), h = dims(p)[2] / 10; p.corpo.applyImpulseAtPoint({ x: Math.cos(a) * j, y: Math.sin(a) * j, z: 0 }, { x: t.x, y: t.y, z: t.z + h * .8 }, true); p.parado = 0; suja(); salva(); });
const nivel = d => comSel(p => { marca(); const t = pos(p); poe(p, t.x, t.y, Math.max(-fundo(p, rot(p)), t.z + d)); salva(); }); $('sobe').onclick = nivel(.5); $('desce').onclick = nivel(-.5);
$('dup').onclick = () => duplica(); $('trava').onclick = () => { marca(); sel.k = !sel.k; painel(); salva(); }; $('fecha').onclick = () => escolhe(null); $('mais').onclick = () => { $('mais').textContent = $('sel').classList.toggle('aberto') ? 'Menos' : 'Mais'; };
$('tira').onclick = () => { if (sel) { marca(); remove(sel); andares(); salva(); } };
$('tipo').onclick = comSel(p => { marca(); p.t = solta(p) ? 'cenario' : 'peca'; const t = pos(p), q = rot(p); corpo(p); larga(p, t.x, t.y, q); painel(); salva(); });
const duplica = () => { if (!sel) return; const p = sel; traz(p.m, { t: p.t, s: p.s, c: p.c, n: p.n, q: giroZ(yaw(p)).multiply(p.e).toArray(), e: p.e.toArray() }); };

// ---------- andares: esconde o que está de um piso para cima
function andares() { const zs = []; for (const z of [...P.values()].filter(p => !solta(p)).map(p => pos(p).z).filter(z => z > 1).sort((a, b) => a - b)) if (!zs.length || z - zs.at(-1) > 2.5) zs.push(z); // prédios de alturas parecidas contam como o mesmo piso
  if (S.teto != null && !zs.some(z => Math.abs(z - S.teto) < .6)) S.teto = null;
  $('andares').innerHTML = zs.length ? `<i>Ver até</i>${zs.map((z, i) => `<button data-z="${z}" class="${S.teto != null && Math.abs(S.teto - z) < .6 ? 'on' : ''}">${i ? i + 1 + 'º piso' : 'Térreo'}</button>`).join('')}<button data-z="" class="${S.teto == null ? 'on' : ''}">Tudo</button>` : ''; suja(); }
$('andares').onclick = e => { const z = e.target.dataset.z; if (z != null) { S.teto = z === '' ? null : +z; andares(); } };

// ---------- mouse e dedo
const v3b = new T.Vector3(), raio = new T.Raycaster(), pt = new T.Vector2(), pl = new T.Plane(), hp = new T.Vector3(), el = ren.domElement;
const mira = e => { const r = el.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); raio.setFromCamera(pt, cam); raio.far = 900; };
/** o casco de colisão tem vãos (entre braço e corpo, na cintura): perto do eixo da miniatura também conta como tocar nela */
function toca(e, tol = .5) { mira(e); const o = raio.ray.origin, d = raio.ray.direction, h = W.castRay(new R.Ray(o, d), 900, true, undefined, undefined, undefined, undefined, c => { const p = eDe(c); return !p || (p !== presa?.p && !escondida(p)); });
  const x = h && DONO.get(h.collider.handle); if (x) return { d: x.porta ? x : null, p: x.porta || x, pt: raio.ray.at(h.timeOfImpact, new T.Vector3()) };
  let perto = null, dm = tol * tol; const longe = h ? h.timeOfImpact + 1.5 : 900, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); for (const p of P.values()) if (solta(p) && p !== presa?.p && !escondida(p)) { a.copy(pos(p)); b.copy(a).addScaledVector(v3b.set(0, 0, 1).applyQuaternion(rot(p).multiply(p.e.clone().invert())), dims(p)[2] / 10); const d = raio.ray.distanceSqToSegment(a, b, c); if (d < dm && c.distanceTo(o) < longe) { dm = d; perto = { p, pt: c.clone() }; } }
  if (perto) return perto; return h ? { pt: raio.ray.at(h.timeOfImpact, new T.Vector3()) } : null; }
let gesto = null;
el.addEventListener('pointerdown', e => { if (presa || e.button > 0) return; if (gesto) { gesto = null; return; } const h = toca(e, e.pointerType === 'touch' ? 1.2 : .5); const mais = varias || e.ctrlKey || e.metaKey || e.shiftKey; gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, h, mais: mais && !medindo };
  const p = h?.p; if (medindo || !p) return; if (h.d && !gesto.mais && !turma.has(p)) { e.stopImmediatePropagation(); oc.enabled = false; el.setPointerCapture(e.pointerId); gesto.folha = h.d; return; } if (p.k ? !gesto.mais : !gesto.mais && !turma.has(p) && (h.d || (!solta(p) && sel !== p))) return;
  e.stopImmediatePropagation(); oc.enabled = false; el.setPointerCapture(e.pointerId); if (!p.k) gesto.leva = p; }, true);
el.addEventListener('pointermove', e => {
  if (gesto?.leva && !presa && e.pointerId === gesto.id && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 5) { const p = gesto.leva, t = pos(p); marca(); if (gesto.mais && !turma.has(p)) soma(p); pega(p, { id: e.pointerId, h: gesto.h.pt.z, dx: t.x - gesto.h.pt.x, dy: t.y - gesto.h.pt.y }); }
  if (gesto?.folha && e.pointerId === gesto.id && (gesto.andou || Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 5)) return puxaFolha(e);
  if (!presa || e.pointerId !== presa.id) { if (!gesto && !puxa && e.pointerType === 'mouse' && !e.buttons) { const h = toca(e); el.style.cursor = medindo ? 'crosshair' : h?.p && !h.p.k && (h.d || solta(h.p) || sel === h.p) ? 'grab' : h?.p ? 'pointer' : ''; } return; }
  segue(e); });
/** d.ang é radiano na porta que gira e cm na de correr; arrastar uma porta: a que gira acompanha o dedo em volta do ímã, a de correr desliza no trilho */
function puxaFolha(e) { const d = gesto.folha, p = d.porta; mira(e); pl.set(Z, -gesto.h.pt.z); if (!raio.ray.intersectPlane(pl, hp) || hp.distanceTo(cam.position) > 520) return; const v = hp.clone().sub(vec(pos(p))).applyQuaternion(rot(p).invert()).divideScalar(p.s), a = Math.min(0, d.ab), b = Math.max(0, d.ab), m = d.curso ? v.x : Math.atan2(v.y - d.y / 10, v.x - d.x / 10);
  if (!gesto.andou) { marca(); gesto.andou = true; gesto.m = m; gesto.v = d.ang; return; } let k = m - gesto.m; if (!d.curso) k = Math.atan2(Math.sin(k), Math.cos(k)); gesto.m = m; gesto.v += k; d.alvo = T.MathUtils.clamp(gesto.v, a, b); suja(); }
/** monta o grupo que anda junto: cada peça guarda sua posição, e o que está em cima de um cenário vai preso a ele */
function forma(x, y) { const s = new Set([...turma].filter(p => !p.k)), ordem = l => l.sort((a, b) => pos(a).z - pos(b).z || BIB.findIndex(f => f.id === a.m) - BIB.findIndex(f => f.id === b.m)); for (const p of [...s]) if (!solta(p)) for (const o of carga(p)) s.add(o);
  const l = ordem([...s]).map(p => { const t = pos(p); return { p, x: t.x, y: t.y, z: t.z, q: rot(p) }; }), de = new Map(l.map(i => [i.p, i])); for (const i of l) if (!solta(i.p) && !i.em) for (const o of carga(i.p)) { const k = de.get(o); if (k && k !== i && !k.em && k.p !== i.em?.p) k.em = i; }
  for (const { p } of l) if (solta(p)) { p.corpo.setBodyType(R.RigidBodyType.KinematicPositionBased, true); for (let i = 0; i < p.corpo.numColliders(); i++) p.corpo.collider(i).setEnabled(false); } return { l, x, y }; }
function levaTurma(g, x, y) { const X = g.l.map(i => i.x), Y = g.l.map(i => i.y), lim = (d, a, b, v) => { const lo = a - Math.min(...v), hi = b - Math.max(...v); return lo > hi ? (lo + hi) / 2 : T.MathUtils.clamp(d, lo, hi); }, dx = lim(x - g.x, S.b[0], S.b[1], X), dy = lim(y - g.y, S.b[2], S.b[3], Y); g.dx = dx; g.dy = dy; for (const i of g.l) poe(i.p, i.x + dx, i.y + dy, i.z + (S.grav && solta(i.p) && !i.em ? .9 : 0), i.q); }
function pousaTurma(g) { const dx = g.dx || 0, dy = g.dy || 0, todos = new Set(g.l.map(i => i.p)); for (const { p } of g.l) if (solta(p)) { for (let i = 0; i < p.corpo.numColliders(); i++) p.corpo.collider(i).setEnabled(true); if (S.grav) p.corpo.setBodyType(R.RigidBodyType.Dynamic, true); }
  for (const i of g.l) { if (i.em) { const b = i.em; poe(i.p, i.x + b.fx, i.y + b.fy, i.z + b.fz, i.q); i.fx = b.fx; i.fy = b.fy; i.fz = b.fz; continue; } if (solta(i.p)) continue; const a = S.grav ? assenta(i.p, i.x + dx, i.y + dy, i.q, todos) : { x: i.x + dx, y: i.y + dy, z: i.z }; i.fx = a.x - i.x; i.fy = a.y - i.y; i.fz = a.z - i.z; poe(i.p, a.x, a.y, a.z, i.q); }
  W.updateSceneQueries?.(); for (const i of g.l) if (solta(i.p) && !i.em) S.grav ? larga(i.p, i.x + dx, i.y + dy, i.q, .35) : poe(i.p, i.x + dx, i.y + dy, i.z, i.q); acorda(); andares(); }
function giraItens(g, a, x, y) { const q = giroZ(a), c = Math.cos(a), s = Math.sin(a); for (const i of g.l) { const u = i.x - x, v = i.y - y; i.x = x + u * c - v * s; i.y = y + u * s + v * c; i.q = q.clone().multiply(i.q); } }
function giraTurma(a, sem) { if (!sem) marca(); const g = forma(0, 0); if (!g.l.length) return avisa('Essas peças estão travadas.'); const b = g.l.filter(i => !i.em), x = b.reduce((s, i) => s + i.x, 0) / b.length, y = b.reduce((s, i) => s + i.y, 0) / b.length; giraItens(g, a, x, y); levaTurma(g, 0, 0); pousaTurma(g); suja(); salva(); }
function pega(p, o) { const t = pos(p); if (turma.has(p) && !o.novo) { if ([...turma].some(a => a.k)) avisa('As peças travadas ficam no lugar.'); if (innerWidth <= 800) $('turmaP').hidden = true; presa = { p, x: t.x, y: t.y, z: t.z, ...o, g: forma(t.x, t.y) }; el.style.cursor = 'grabbing'; return suja(); }
    if (sel !== p || turma.size) escolhe(p); if (innerWidth <= 800) $('sel').hidden = true; presa = { p, x: t.x, y: t.y, z: t.z, ...o };
    if (solta(p)) { if (S.chao && S.grav) p.corpo.setGravityScale(0, true); else { p.corpo.setBodyType(R.RigidBodyType.KinematicPositionBased, true); for (let i = 0; i < p.corpo.numColliders(); i++) p.corpo.collider(i).setEnabled(false); } } else presa.junto = o.novo ? [] : carga(p); el.style.cursor = 'grabbing'; }
function segue(e) { if (presa.novo && !(S.chao && S.grav && solta(presa.p))) { const h = toca(e), K = presa.p.mod.f.kit; if (h && K && h.p?.mod.f.kit === K && !predio(h.p).some(a => a !== presa.p && a.m === presa.p.m)) { const t = pos(h.p); presa.x = t.x; presa.y = t.y; return suja(); } if (h) { [presa.x, presa.y] = prende(h.pt.x, h.pt.y); return suja(); } }
  mira(e); pl.set(Z, -presa.h); if (raio.ray.intersectPlane(pl, hp) && hp.distanceTo(cam.position) < 520) [presa.x, presa.y] = prende(hp.x + presa.dx, hp.y + presa.dy); suja(); }
function solte() { const { p, junto } = presa; if (presa.g) { const g = presa.g; levaTurma(g, presa.x, presa.y); presa = null; oc.enabled = true; el.style.cursor = ''; pousaTurma(g); mostraTurma(); return salva(); } if (!solta(p)) carrega(1); presa = null; oc.enabled = true; anel.visible = false; el.style.cursor = '';
  if (solta(p)) { if (S.chao && S.grav) { p.corpo.setGravityScale(1, true); const v = p.corpo.linvel(); p.corpo.setLinvel({ x: v.x * .15, y: v.y * .15, z: 0 }, true); } else { for (let i = 0; i < p.corpo.numColliders(); i++) p.corpo.collider(i).setEnabled(true); if (S.grav) p.corpo.setBodyType(R.RigidBodyType.Dynamic, true); const l = p.pouso; if (l) poe(p, l.x, l.y, S.grav ? l.z - fundo(p, rot(p)) + .35 : pos(p).z); } p.parado = 0; } else acorda();
  $('sel').hidden = !sel; painel(); suja(); salva(); }
const fimGesto = e => { if (presa && e.pointerId === presa.id) { solte(); gesto = null; return; } if (!gesto || e.pointerId !== gesto.id) return; const g = gesto; gesto = null; oc.enabled = true; if (g.andou) return salva(); if (e.type === 'pointercancel' || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) return;
  if (medindo) return mede(e); if (g.mais) { if (g.h?.p) soma(g.h.p); return; } if (g.h?.d) { marca(); g.h.d.alvo = Math.abs(g.h.d.alvo) > .1 ? 0 : g.h.d.ab; suja(); return salva(); } const era = S.mesa; escolhe(g.h?.p || null); if (!g.h?.p) mesaSel(!!g.h && !era); };
for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, fimGesto);
el.addEventListener('wheel', e => { if (presa) { e.preventDefault(); e.stopImmediatePropagation(); giraPresa(-Math.sign(e.deltaY) * Math.PI / 18); } }, { passive: false, capture: true });
function giraPresa(a) { if (presa.g) { const g = presa.g; giraItens(g, a, g.x, g.y); return suja(); } const { p } = presa, q = giroZ(a).multiply(rot(p)); if (solta(p)) p.corpo.setRotation(q, true); else { const t = pos(p); levaCena(p, t.x, t.y, t.z, q, presa.junto); } suja(); }
function carrega(dt) { if (presa.g) return levaTurma(presa.g, presa.x, presa.y); const p = presa.p, k = 1 - Math.exp(-dt * 22);
  if (!solta(p)) { const q = rot(p), l = S.grav ? assenta(p, presa.x, presa.y, q, new Set([p, ...presa.junto])) : { x: presa.x, y: presa.y, z: pos(p).z, q }, t = pos(p); if (Math.abs(l.x - t.x) + Math.abs(l.y - t.y) + Math.abs(l.z - t.z) > .002) levaCena(p, l.x, l.y, l.z, l.q, presa.junto); return; }
  if (S.chao && S.grav) return; const t = pos(p);
  if (!S.grav) { poe(p, t.x + (presa.x - t.x) * k, t.y + (presa.y - t.y) * k, t.z); p.pouso = { x: presa.x, y: presa.y }; return; }
  const l = p.pouso = pouso(p, presa.x, presa.y), alvo = l.z - fundo(p, rot(p)) + .9; p.corpo.setTranslation({ x: t.x + (l.x - t.x) * k, y: t.y + (l.y - t.y) * k, z: t.z + (alvo - t.z) * k }, true);
  anel.visible = true; anel.position.set(l.x, l.y, l.z + .03); anel.scale.setScalar(p.r); }
function empurraChao() { // arrastar pelo chão: a peça bate nas coisas e passa (ou não) pela porta
  const p = presa.p, t = pos(p), v = p.corpo.linvel(), fora = new Set([p]); let g = chao(t.x, t.y, fora, false, t.z + 1); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = chao(t.x + p.r * Math.cos(a), t.y + p.r * Math.sin(a), fora, false, t.z + 1); if (c < t.z + .75) g = Math.max(g, c); }
  const zt = Math.min(g, t.z + .7) + .06 - Math.min(0, fundo(p, rot(p))); let vx = (presa.x - t.x) * 14, vy = (presa.y - t.y) * 14; const l = Math.hypot(vx, vy); if (l > 22) { vx *= 22 / l; vy *= 22 / l; } if (t.z > zt + .12 && v.z > .5) { vx *= -.25; vy *= -.25; }
  p.corpo.setLinvel({ x: vx, y: vy, z: Math.max(-50, Math.min(50, (zt - t.z) * 18)) }, true); const u = new T.Vector3(0, 0, 1).applyQuaternion(rot(p).multiply(p.e.clone().invert())), ax = u.cross(Z); p.corpo.setAngvel({ x: ax.x * 16, y: ax.y * 16, z: 0 }, true); }

// ---------- medir
let medindo = false, pontos = []; const fita = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#ffd98a', depthTest: false })); fita.renderOrder = 6; fita.visible = false; sc.add(fita);
function mede(e) { mira(e); const h = raio.intersectObjects([...[...P.values()].filter(p => !escondida(p)).map(p => p.grupo), mesaG.children[1]], true)[0]; if (!h) return; if (pontos.length > 1) pontos = []; pontos.push(h.point.clone()); fita.visible = pontos.length > 1; if (fita.visible) { fita.geometry.dispose(); fita.geometry = new T.BufferGeometry().setFromPoints(pontos); } else avisa('Agora toque no segundo ponto.'); suja(); }
$('t_gl').onclick = () => giraTurma(Math.PI / 12); $('t_gr').onclick = () => giraTurma(-Math.PI / 12); $('t_fecha').onclick = () => escolhe(null);
$('t_tira').onclick = () => { marca(); for (const p of [...turma]) remove(p); escolhe(null); andares(); salva(); };
$('varias').onclick = () => { varias = !varias; $('varias').classList.toggle('on', varias); $('varias').setAttribute('aria-pressed', varias); if (varias) { if (medindo) $('regua').click(); avisa('Toque nas peças que vão andar juntas e depois arraste uma delas.'); } };
$('regua').onclick = () => { medindo = !medindo; pontos = []; fita.visible = false; $('regua').classList.toggle('on', medindo); if (medindo) avisa('Toque em dois pontos para medir.'); suja(); };

// ---------- tamanho da mesa: tocar nela mostra as alças; cada uma leva só a sua borda, e a borda para na peça mais próxima
let puxaB = null; const ALCAS = [[1, 0, 'direita'], [-1, 0, 'esquerda'], [0, 1, 'do fundo'], [0, -1, 'da frente'], [1, 1, 'direita do fundo'], [-1, 1, 'esquerda do fundo'], [1, -1, 'direita da frente'], [-1, -1, 'esquerda da frente']].map(([x, y, n]) => { const b = document.createElement('button'); b.className = 'alca' + (x && y ? ' canto' : ''); b.hidden = true; b.setAttribute('aria-label', `${x && y ? 'Canto' : 'Borda'} ${n}: arraste, ou use as setas, para mudar o tamanho da mesa`); b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>'; $('alcas').append(b); return { x, y, b }; });
function limites() { const l = [1e9, -1e9, 1e9, -1e9]; for (const p of P.values()) { const bx = caixaDe(p); l[0] = Math.min(l[0], bx.min.x); l[1] = Math.max(l[1], bx.max.x); l[2] = Math.min(l[2], bx.min.y); l[3] = Math.max(l[3], bx.max.y); } return l.map((v, i) => i % 2 ? Math.min(v, S.b[i]) : Math.max(v, S.b[i])); }
/** leva uma borda (i) até v, em cm inteiros; devolve true se uma peça segurou */
function borda(i, v, lim) { const o = S.b[i ^ 1], s = i % 2 ? 1 : -1, quer = Math.round((v - o) * s), peca = Math.ceil((lim[i] - o) * s - 1e-6), w = Math.min(MAX, Math.max(MIN, peca, quer)); S.b[i] = o + w * s; return quer < peca && peca > MIN; }
function medeMesa(e, w) { const lim = limites(), c = S.b[e] + S.b[e + 1]; w = Math.round(Math.max(MIN, Math.min(MAX, w))); let a = Math.min((c - w) / 2, lim[e]), b = a + w; if (b < lim[e + 1]) { b = lim[e + 1]; a = Math.min(b - w, lim[e]); } const n = Math.ceil(b - a - 1e-6); S.b[e] = a; S.b[e + 1] = a + n; return n > w; }
function mudaMesa(w, h) { if (!(w > 0 && h > 0)) return quadro(); marca(); const a = medeMesa(0, w), b = medeMesa(2, h); quadro(); acorda(); vista('toda'); salva(); if (a || b) avisa('Parei nas peças que estão na mesa. Junte ou tire alguma para diminuir mais.'); }
function mesaSel(v) { if (S.mesa === v) return; S.mesa = v; $('mesaP').hidden = !v; $('tam').classList.toggle('on', v); if (v) { if (sel || turma.size) escolhe(null); document.body.classList.remove('pecas'); if (alcas() < (innerWidth <= 800 ? 4 : 1)) vista('toda'); } alcas(); suja(); }
const naTela = new T.Vector3(), px = (x, y) => { naTela.set(x, y, 0).project(cam); return { x: (naTela.x + 1) / 2 * el.clientWidth, y: (1 - naTela.y) / 2 * el.clientHeight, ok: naTela.z < 1 }; };
/** põe as alças na parte da borda que está à vista; devolve quantas bordas têm alça */
function alcas() { if (!S.mesa) { for (const a of ALCAS) a.b.hidden = true; return 0; } cam.updateMatrixWorld(); const m = el.getBoundingClientRect(), tapa = ['mesaP', 'andares'].map(i => $(i).getBoundingClientRect()).filter(r => r.width).map(r => [r.left - m.left - 24, r.right - m.left + 24, r.top - m.top - 24, r.bottom - m.top + 24]), W2 = el.clientWidth, H2 = el.clientHeight;
  const livre = p => p.ok && p.x > 26 && p.x < W2 - 26 && p.y > 26 && p.y < H2 - 26 && !tapa.some(r => p.x > r[0] && p.x < r[1] && p.y > r[2] && p.y < r[3]); const [x0, x1, y0, y1] = S.b, f = 1.25; let n = 0; const postas = [];
  for (const a of ALCAS) { const X = a.x > 0 ? x1 + f : x0 - f, Y = a.y > 0 ? y1 + f : y0 - f; let q = null;
    if (a.x && a.y) q = [X, Y]; else { const v = []; for (let i = 1; i < 24; i++) { const u = i / 24, c = a.x ? [X, y0 + (y1 - y0) * u] : [x0 + (x1 - x0) * u, Y]; if (livre(px(...c))) v.push(c); } q = puxaB?.a === a ? (a.x ? [X, a.q[1]] : [a.q[0], Y]) : v[v.length >> 1]; if (q) n++; }
    const p = q && px(...q); a.b.hidden = !(puxaB?.a === a || p && livre(p) && !postas.some(o => Math.hypot(o.x - p.x, o.y - p.y) < 46)); if (a.b.hidden) continue; postas.push(p); a.q = q; const p2 = px(q[0] + a.x * 2, q[1] + a.y * 2), g = Math.atan2(p2.y - p.y, p2.x - p.x);
    a.b.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; a.b.firstChild.style.transform = `rotate(${g}rad)`; a.b.style.cursor = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(g / Math.PI * 4) % 4) + 4) % 4]; }
  return n; }
const noChao = e => { mira(e); pl.set(Z, 0); return raio.ray.intersectPlane(pl, hp) && hp.distanceTo(cam.position) < 900 ? hp.clone() : null; };
function moveB(a, x, y, b0, lim) { const era = S.b.join(); S.b = [...b0]; let p = false; if (a.x) { const i = a.x > 0 ? 1 : 0; p = borda(i, b0[i] + x, lim); } if (a.y) { const i = a.y > 0 ? 3 : 2; p = borda(i, b0[i] + y, lim) || p; } return { p, mudou: S.b.join() !== era }; }
for (const a of ALCAS) {
  a.b.addEventListener('pointerdown', e => { if (e.button > 0 || puxaB || presa) return; e.preventDefault(); const p = noChao(e); if (!p) return; a.b.setPointerCapture(e.pointerId); a.b.focus({ preventScroll: true }); puxaB = { a, id: e.pointerId, p, b0: [...S.b], lim: limites(), foto: JSON.stringify(foto()) }; a.b.classList.add('pega'); oc.enabled = false; suja(); });
  a.b.addEventListener('pointermove', e => { const u = puxaB; if (u?.a !== a || e.pointerId !== u.id) return; const p = noChao(e); if (!p) return; const r = moveB(a, p.x - u.p.x, p.y - u.p.y, u.b0, u.lim); u.peca = r.p; if (r.mudou) quadro(); suja(); });
  const fim = e => { const u = puxaB; if (u?.a !== a || e.pointerId !== u.id) return; puxaB = null; a.b.classList.remove('pega'); oc.enabled = true; if (S.b.join() !== u.b0.join()) { antes.push(u.foto); if (antes.length > 60) antes.shift(); depois.length = 0; botoes(); acorda(); salva(); }
    for (let i = 0; i < 14; i++) { alcas(); if (!a.b.hidden) break; cam.position.sub(oc.target).multiplyScalar(1.07).add(oc.target); } oc.update(); suja(); }; // borda foi para fora da vista: afasta um pouco
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) a.b.addEventListener(n, fim);
  a.b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d || puxaB) return; e.preventDefault(); marca(); moveB(a, a.x * d, a.y * d, S.b, limites()); quadro(); acorda(); salva(); });
}
$('alcas').addEventListener('wheel', e => { e.preventDefault(); el.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
$('m_w').onchange = $('m_h').onchange = () => mudaMesa(num($('m_w').value), num($('m_h').value)); for (const i of ['m_w', 'm_h']) $(i).onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('m_pronta').innerHTML = TAM.map(([w, h]) => `<button data-w="${w}" data-h="${h}">${w} × ${h}</button>`).join(''); $('m_pronta').onclick = e => { const { w, h } = e.target.dataset; if (w) mudaMesa(+w, +h); }; $('m_fecha').onclick = () => mesaSel(false);

// ---------- rodapé
const liga = (i, k, f) => $(i).onclick = () => { S[k] = !S[k]; $(i).classList.toggle('on', S[k]); $(i).setAttribute('aria-pressed', S[k]); f?.(); suja(); };
liga('chao', 'chao'); liga('lenta', 'lenta'); liga('alt', 'alt');
liga('grav', 'grav', () => { for (const p of P.values()) if (solta(p)) { p.corpo.setBodyType(S.grav ? R.RigidBodyType.Dynamic : R.RigidBodyType.KinematicPositionBased, true); p.parado = 0; } if (S.grav) for (const p of [...P.values()].filter(p => !solta(p)).sort((a, b) => pos(a).z - pos(b).z)) { const t = pos(p), l = assenta(p, t.x, t.y, rot(p), new Set([p, ...carga(p)])); if (l.z < t.z - .01) levaCena(p, l.x, l.y, l.z, l.q, []); } painel(); salva(); });
$('fila').onclick = () => { const l = [...P.values()].filter(p => solta(p) && !p.k); if (!l.length) return avisa('Ponha algumas miniaturas na mesa primeiro.'); marca(); l.sort((a, b) => dims(a)[2] - dims(b)[2]); const [w] = tam(), [cx] = meio(), y0 = S.b[2]; let x = 0, y = y0 + 4; const linhas = [[]]; for (const p of l) { const g = p.r * 2 + .7; if (x + g > w - 2) { linhas.push([]); x = 0; } linhas.at(-1).push([p, x + g / 2]); x += g; }
  for (const L of linhas) { const m = L.at(-1)[1] + L.at(-1)[0].r; for (const [p, u] of L) larga(p, cx + u - m / 2, y, p.e.clone(), .2); y += 5; } S.alt = true; $('alt').classList.add('on'); S.teto = null; andares(); oc.target.set(cx, y0 + 4, 2); const f = Math.max(1, 1.2 / cam.aspect); cam.position.set(cx, y0 - Math.min(w, l.length * 4.2 + 14) * 1.05 * f, 9 * f); salva(); };
$('tam').onclick = () => mesaSel(!S.mesa); $('quad').onclick = () => { S.quad = (S.quad + 1) % QUAD.length; quadro(); salva(); };
function vista(k0) { const k = k0; const [w, h] = tam(), [cx, cy] = meio(), f = Math.max(1, 1.25 / cam.aspect); cam.near = .4;
  if (k === 'olho') { const p = sel && solta(sel) ? sel : [...P.values()].find(solta); if (!p) return avisa('Ponha uma miniatura na mesa primeiro.'); const t = pos(p), a = yaw(p) - Math.PI / 2, H = dims(p)[2] / 10 * .88, d = new T.Vector3(Math.cos(a), Math.sin(a), 0); cam.near = .12; cam.position.set(t.x, t.y, t.z + H).addScaledVector(d, p.r * .95); oc.target.copy(cam.position).addScaledVector(d, 4.2); oc.target.z -= .15; }
  else if (k === 'topo') { oc.target.set(cx, cy, 0); cam.position.set(cx, cy - .5, Math.max(h, w / cam.aspect) * 1.68); }
  else { let H = 0; for (const p of P.values()) if (!solta(p) && !escondida(p)) H = Math.max(H, pos(p).z + dims(p)[2] / 10); const k = 1 + Math.max(0, H - 8) / 70; const D = Math.max(h, w * .6); oc.target.set(cx, cy - 2, 2 + Math.max(0, H - 8) * .32); cam.position.set(cx - w * .2 * f * k, cy - D * 1.02 * f * k, D * .82 * f * k); if (k0 === 'toda') { const v = new T.Vector3(); for (let i = 0; i < 40; i++) { cam.lookAt(oc.target); cam.updateMatrixWorld(); if ([0, 1].every(a => [2, 3].every(b => { v.set(S.b[a], S.b[b], 0).project(cam); return Math.abs(v.x) < .9 && Math.abs(v.y) < .9; }))) break; cam.position.sub(oc.target).multiplyScalar(1.05).add(oc.target); } } } cam.updateProjectionMatrix(); oc.update(); suja(); }
$('v_livre').onclick = () => vista('toda'); $('v_topo').onclick = () => vista('topo'); $('v_olho').onclick = () => vista('olho');
$('desfaz').onclick = () => volta(antes, depois); $('refaz').onclick = () => volta(depois, antes);
addEventListener('keydown', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || $('mesas').open) return; const k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); e.shiftKey ? volta(depois, antes) : volta(antes, depois); } if (k === 'y') { e.preventDefault(); volta(depois, antes); } if (k === 'd') { e.preventDefault(); duplica(); } return; }
  const g = { q: Math.PI / 24, e: -Math.PI / 24 }[k]; if (g) presa ? giraPresa(g) : turma.size ? giraTurma(g, e.repeat) : sel && gira(sel, g, e.repeat); if ((k === 'delete' || k === 'backspace') && !presa) turma.size ? $('t_tira').click() : sel && $('tira').click(); if (k === 'escape') { if (medindo) $('regua').click(); else { escolhe(null); mesaSel(false); } } });

// ---------- biblioteca
const cartao = m => `<div class="caixa"><button class="item" data-m="${esc(m.id)}">${m.g ? `<img src="mini/${m.id}.jpg" alt="" loading="lazy" draggable="false">` : `<b>${fmt(m.mm[2], 0)} mm</b>`}<span>${esc(m.n)}</span></button>${m.g ? '' : `<button class="x" data-x="${esc(m.id)}" aria-label="Apagar ${esc(m.n)}">✕</button>`}</div>`;
const KIT = { saloon: 'Saloon Três Damas', telegrafo: 'Telégrafo', barbearia: 'Barbearia', igreja: 'Igreja', esperanca: 'Igreja de Boa Esperança', armazem: 'Armazém', celeiro: 'Estábulo', casaverde: 'Casa verde', latrina: 'Banheiro', casa: 'Casa 1880' };
function prateleira() { const grade = l => `<div class="grade">${l.map(cartao).join('')}</div>`, todo = k => `<button data-k="${k}">Montar inteiro</button>`;
  const grupo = g => { const l = BIB.filter(b => b.g === g), ks = [...new Set(l.map(b => b.kit).filter(Boolean))], soltas = l.filter(b => !b.kit); if (ks.length === 1 && !soltas.length) return `<h2>${g}${todo(ks[0])}</h2>` + grade(l);
    return `<h2>${g}</h2>` + (soltas.length ? grade(soltas) : '') + ks.map(k => `<h3>${KIT[k]}${todo(k)}</h3>` + grade(l.filter(b => b.kit === k))).join(''); };
  $('lib').innerHTML = `<h2>Minhas peças</h2><p class="dica" style="margin:0 0 8px">Puxe uma peça para a mesa ou toque nela. No celular, segure um instante antes de puxar.</p><button class="forte" id="imp" style="width:100%;margin-bottom:8px">Importar STL, GLB, OBJ ou 3MF</button><div class="grade">${MINHAS.map(cartao).join('')}</div>` + [...new Set(BIB.map(b => b.g))].map(grupo).join('');
  $('imp').onclick = () => $('arq').click(); }
let apagar = null;
$('lib').onclick = async e => { const b = e.target.closest('button'); if (!b || performance.now() - semClique < 350) return; const { m, k, x } = b.dataset;
  if (x) { if (apagar !== x) { apagar = x; b.textContent = 'Apagar?'; setTimeout(() => { apagar = null; b.textContent = '✕'; }, 3000); return; } try { await G.apaga('modelos', x); } catch { avisa('Não consegui apagar da conta. Tente de novo.'); return; } marca(); for (const p of [...P.values()]) if (p.m === x) remove(p); MINHAS = MINHAS.filter(a => a.id !== x); MOD.delete(x); prateleira(); return salva(); }
  if (!m && !k) return; b.disabled = true; try { if (m) await traz(m); else { marca(); S.teto = null; await completa(k, [...P.values()].find(p => p.mod.f.kit === k)); painel(); } } catch (x) { console.error(x); avisa(SEMPECA); } b.disabled = false; };
// puxar do menu: com o mouse é direto; com o dedo, segurar um instante (ou puxar de lado), porque arrastar para cima rola a lista
let puxa = null, semClique = 0; const lib = $('lib'), fant = $('fantasma');
const larguei = () => { clearTimeout(puxa?.t); puxa?.b.classList.remove('pega'); puxa = null; fant.hidden = true; };
const dentro = e => { const r = el.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
lib.addEventListener('pointerdown', e => { const b = e.target.closest('.item'); if (!b || e.button > 0 || presa || puxa) return; const u = puxa = { m: b.dataset.m, b, id: e.pointerId, x: e.clientX, y: e.clientY, dedo: e.pointerType !== 'mouse' }; if (u.dedo) u.t = setTimeout(() => { if (puxa === u) { u.pronto = true; b.classList.add('pega'); navigator.vibrate?.(12); } }, 260); });
addEventListener('pointermove', e => { const u = puxa; if (!u || e.pointerId !== u.id) return; u.e = { clientX: e.clientX, clientY: e.clientY };
  if (!u.on) { const dx = Math.abs(e.clientX - u.x), dy = Math.abs(e.clientY - u.y); if (Math.hypot(dx, dy) < 7) return; if (u.dedo && !u.pronto && dx < dy * 1.3) return larguei();
    u.on = true; clearTimeout(u.t); fant.innerHTML = u.b.innerHTML; fant.hidden = false; document.body.classList.remove('pecas'); modelo(u.m).then(() => { u.veio = true; if (puxa === u) entra(u); }, x => { console.error(x); if (puxa === u) larguei(); avisa(SEMPECA); }); }
  fant.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-70%)`; if (u.veio) entra(u); });
async function poeNova(u) { marca(); const p = await cria({ m: u.m }), K = p.mod.f.kit, irmao = K && [...P.values()].find(a => a !== p && a.mod.f.kit === K); if (irmao && p.s !== irmao.s) { p.s = irmao.s; corpo(p); } const h = toca(u.e), t = h?.p === p ? null : h?.pt; larga(p, t?.x ?? 0, t?.y ?? 0, irmao ? rot(irmao) : I, .3); return p; }
async function entra(u) { if (u.entrou || !dentro(u.e)) return; u.entrou = true; const p = await poeNova(u); if (puxa !== u) { escolhe(p); salva(); return; } larguei(); try { el.setPointerCapture(u.id); } catch {} oc.enabled = false; pega(p, { id: u.id, h: 0, dx: 0, dy: 0, novo: true }); segue(u.e); }
addEventListener('pointerup', async e => { const u = puxa; if (!u || e.pointerId !== u.id) return; const cai = u.on && !u.entrou && dentro(e); if (u.on) semClique = performance.now(); larguei(); if (cai) try { await modelo(u.m); const p = await poeNova(u); escolhe(p); salva(); } catch (x) { console.error(x); avisa(SEMPECA); } });
addEventListener('pointercancel', e => { if (puxa?.id === e.pointerId) larguei(); });
document.addEventListener('touchmove', e => { if ((puxa?.pronto || puxa?.on || presa?.novo) && e.cancelable) e.preventDefault(); }, { passive: false });
lib.addEventListener('dragstart', e => e.preventDefault()); lib.addEventListener('contextmenu', e => { if (e.target.closest('.item')) e.preventDefault(); });
$('pecasb').onclick = () => document.body.classList.toggle('pecas'); el.addEventListener('pointerdown', () => document.body.classList.remove('pecas'), true);

// ---------- importar
let trab = null, espera = new Map(), tn = 0;
function trata(msg, tr) { return new Promise(async (ok, no) => { if (trab === null) try { trab = new Worker('./trabalhador.mjs', { type: 'module' }); trab.onmessage = e => { const w = espera.get(e.data.id); espera.delete(e.data.id); e.data.erro ? w?.[1](new Error(e.data.erro)) : w?.[0](e.data.ok); }; trab.onerror = () => { for (const [, n] of espera.values()) n(new Error('O tratador de malhas não abriu.')); espera.clear(); trab = null; }; } catch { trab = false; }
  if (!trab) { try { const M = await import('./malha.mjs'); return ok(await M.preparar(msg.stl ? M.lerSTL(msg.stl) : msg.solto, msg.op)); } catch (e) { return no(e); } } const id = ++tn; espera.set(id, [ok, no]); trab.postMessage({ id, ...msg }, tr); }); }
function soltaTri(raiz, k = 1) { raiz.updateMatrixWorld(true); const l = []; let n = 0; raiz.traverse(o => { if (o.isMesh) { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld); const a = g.attributes.position; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i) * k; f[i * 3 + 1] = a.getY(i) * k; f[i * 3 + 2] = a.getZ(i) * k; } l.push(f); n += f.length; } }); const r = new Float32Array(n); let o = 0; for (const f of l) { r.set(f, o); o += f.length; } return r; }
async function importa(files) {
  for (const f of files) { const ext = f.name.split('.').pop().toLowerCase(), nome = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^Meshy AI /, '').replace(/ \d{8,}.*$/, '').slice(0, 60);
    if (!['stl', 'glb', 'gltf', 'obj', '3mf'].includes(ext)) { avisa(`${f.name}: só leio STL, GLB, OBJ e 3MF.`); continue; }
    try { avisa(`Preparando ${nome} (${fmt(f.size / 1e6, 0)} MB)`, 0); const b = await f.arrayBuffer(); let r;
      if (ext === 'stl') r = await trata({ stl: b, op: {} }, [b]);
      else { let g, giro = 'y', k = 1; if (ext === 'obj') g = new (await import('./lib/OBJLoader.js')).OBJLoader().parse(new TextDecoder().decode(b)); else if (ext === '3mf') { g = new (await import('./lib/3MFLoader.js')).ThreeMFLoader().parse(b); giro = 'z'; } else { g = (await new (await import('./lib/GLTFLoader.js')).GLTFLoader().parseAsync(b, '')).scene; k = 1000; } const s = soltaTri(g, k); if (!s.length) throw new Error('Não achei nenhuma malha no arquivo.'); r = await trata({ solto: s, op: { giro } }, [s.buffer]); }
      const { tipo, mm, faces, erro, ...resto } = r, id = 'x' + novoId(), ficha = { n: nome, mm, tipo, faces, arq: f.name.slice(0, 120), t: Date.now() }; let nota, s = 1; const M = Math.max(...mm);
      if (Math.abs(mm[2] - 50) < .06) nota = 'O Meshy exporta tudo com 50 mm de altura, seja gente, cavalo ou telhado. Diga a altura real para a proporção ficar certa.';
      else if (M > 900) { s = Math.min(1 / ESCALA, 1400 / M); nota = `O arquivo está em tamanho real: ${fmt(mm[2] / 1000, 2)} m de altura. ${s < 1 / ESCALA ? 'Em 1:40 não caberia na mesa, então encolhi mais.' : 'Trouxe para 1:40.'}`; }
      else if (M < 6) { s = 42.5 / mm[2]; nota = `No arquivo esta peça tem só ${fmt(mm[2], 2)} mm de altura. Trouxe para 42,5 mm, uma pessoa de 1,70 m. Ajuste se for outra coisa.`; }
      let conta = true; try { await G.gravaModelo(id, ficha, { tipo, mm, ...resto }); } catch { conta = false; }
      MINHAS.unshift({ id, ...ficha }); MOD.delete(id); prateleira(); await traz(id, { nota, s });
      avisa(`${nome}: ${mm.map(x => fmt(x)).join(' × ')} mm no arquivo${conta ? '' : '. Não coube na sua conta, ficou só neste aparelho'}`);
    } catch (x) { console.error(x); avisa(`${nome}: não consegui abrir. ${x?.message || ''}`, 7000); } } }
$('arq').onchange = e => { importa([...e.target.files]); e.target.value = ''; document.body.classList.remove('pecas'); };
let sobre; addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('solta'); clearTimeout(sobre); sobre = setTimeout(() => document.body.classList.remove('solta'), 200); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('solta'); if (e.dataTransfer?.files.length) importa([...e.dataTransfer.files]); });

// ---------- mesas guardadas
async function mesas() { const l = (await G.lista('mesas')).filter(m => m.id !== 'atual').sort((a, b) => b.t - a.t); $('mlista').innerHTML = l.map(m => `<li><span>${esc(m.n)}<br><small>${m.pecas?.length || 0} peças, ${new Date(m.t).toLocaleDateString('pt-BR')}</small></span><button data-a="${esc(m.id)}">Abrir</button><button data-d="${esc(m.id)}">Apagar</button></li>`).join('') || '<li><span>Nenhuma ainda.</span></li>'; }
$('mesasb').onclick = () => { $('mesas').showModal(); mesas(); }; $('mfecha').onclick = () => $('mesas').close();
$('mnova').onsubmit = async e => { e.preventDefault(); const n = $('mnome').value.trim() || `Mesa de ${new Date().toLocaleDateString('pt-BR')}`; try { await G.grava('mesas', novoId(), { ...foto(), n, t: Date.now() }); $('mnome').value = ''; } catch { avisa('Guardei só neste aparelho.'); } mesas(); };
$('mlista').onclick = async e => { const { a, d } = e.target.dataset; if (a) { const m = await G.le('mesas', a); if (m) { marca(); $('mesas').close(); await monta(m); vista(); salva(); } } if (d) { if (e.target.textContent !== 'Confirmar') { e.target.textContent = 'Confirmar'; return; } await G.apaga('mesas', d); mesas(); } };
$('mlimpa').onclick = () => { marca(); for (const p of [...P.values()]) remove(p); andares(); $('mesas').close(); salva(); avisa('Mesa vazia. Desfazer traz tudo de volta.'); };

// ---------- quadro a quadro: só simula e desenha quando algo muda
let quebrou = false, vivo = 3, acc = 0, ult = performance.now(), lento = 0; function suja(n = 3) { vivo = Math.max(vivo, n); }
function passo(n) { for (let i = 0; i < n; i++) { if (presa && !presa.g && solta(presa.p) && S.chao && S.grav) empurraChao(); for (const p of P.values()) if (p.portas.some(d => d.ang !== d.alvo)) portas(p, 1 / 120); W.step();
  for (const p of P.values()) if (solta(p)) { const v = p.corpo.linvel(), w = p.corpo.angvel(); p.parado = Math.hypot(v.x, v.y, v.z) < .6 && Math.hypot(w.x, w.y, w.z) < .25 ? p.parado + 1 : 0; const t = pos(p); if (p.parado === 30) p.bom = [t.x, t.y, t.z, rot(p)]; if (t.z < -6 && !presa?.g) { const b = p.bom || [0, 0, 1, I]; larga(p, ...prende(b[0], b[1], 2), giroZ(yaw(p)).multiply(p.e)); avisa(`${p.n} caiu da mesa. Pus de volta.`); } } } }
const mexendo = () => presa || [...P.values()].some(p => (solta(p) && S.grav && !p.corpo.isSleeping()) || p.portas.some(d => d.ang !== d.alvo));
const rots = new Map(), v3 = new T.Vector3();
function rotulo(k, w, txt, on) { let d = rots.get(k); if (!d) { d = document.createElement('div'); $('rot').append(d); rots.set(k, d); } v3.copy(w).project(cam); d.hidden = v3.z > 1; d.textContent = txt; d.className = on ? 'sel' : ''; d.style.transform = `translate(${(v3.x + 1) / 2 * el.clientWidth}px,${(1 - v3.y) / 2 * el.clientHeight}px) translate(-50%,-100%)`; d.viva = true; }
const aros = []; function desenha() {
  for (const p of P.values()) { const t = pos(p); p.grupo.position.set(t.x, t.y, t.z); p.grupo.quaternion.copy(rot(p)); p.grupo.visible = !escondida(p); }
  contorno.visible = !!sel && !presa && !escondida(sel); if (contorno.visible) { sel.grupo.updateMatrixWorld(true); contorno.box.setFromObject(sel.grupo); contorno.updateMatrixWorld(true); }
  { const l = [...turma].filter(p => !escondida(p)); while (aros.length < l.length) { const a = new T.Box3Helper(new T.Box3(), '#ffd98a'); sc.add(a); aros.push(a); } aros.forEach((a, i) => { a.visible = i < l.length; if (a.visible) { l[i].grupo.updateMatrixWorld(true); a.box.setFromObject(l[i].grupo); a.updateMatrixWorld(true); } }); }
  for (const d of rots.values()) d.viva = false; if (S.alt) for (const p of P.values()) if (solta(p) && !escondida(p)) { const t = pos(p); rotulo(p.id, v3.set(t.x, t.y, t.z + (emPe(p) > .9 ? dims(p)[2] / 10 : 1.5) + .4).clone(), `${fmt(dims(p)[2])} mm`, p === sel); }
  if (fita.visible) rotulo('fita', pontos[0].clone().lerp(pontos[1], .5), `${fmt(pontos[0].distanceTo(pontos[1]) * 10)} mm`, true); if (puxaB) { const [w, h] = tam(), q = puxaB.a.q; rotulo('mesa', new T.Vector3(q[0], q[1], 3.2), `${fmt(w, 0)} × ${fmt(h, 0)} cm${puxaB.peca ? ', encostou numa peça' : ''}`, true); } mesaG.children[0].material.color.set(S.mesa ? '#b98a45' : '#5a3823'); alcas();
  for (const [k, d] of rots) if (!d.viva) { d.remove(); rots.delete(k); }
  ren.render(sc, cam); }
let parada = false; function quadroA(now) { requestAnimationFrame(quadroA); const dt = Math.min(.05, (now - ult) / 1000); ult = now; oc.update(); if (quebrou) return; const m = mexendo();
  if (!vivo) parada = false; else if (!m && !parada) { parada = true; try { W.step(); } catch (e) { console.error(e); } } // mesa sem nada caindo: um passo põe prédio e porta novos ao alcance do toque
  if (m) try { if (presa) carrega(dt); acc += dt * (S.lenta && !presa ? .25 : 1); const n = Math.min(8, Math.floor(acc * 120)); acc = Math.min(acc - n / 120, .05); passo(n); suja(); } catch (e) { quebrou = true; console.error(e); return avisa('A física travou. Recarregue a página: a mesa volta como estava no último salvamento.', 0); } if (now - lento > 140 && (m || vivo)) { lento = now; cabe(); } if (vivo > 0) { vivo--; desenha(); } }
new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); suja(); }).observe(el);
cam.aspect = el.clientWidth / el.clientHeight || 1;

// ---------- abertura
const INICIO = { v: 1, tam: 1, quad: 1, pecas: [
  { m: 'salao', t: 'cenario', p: [0, 6, 0] }, ...['pousada', 'escritorio', 'cobertura', 'externa'].map(m => ({ m, t: 'cenario', p: [0, 6, FICHA.get(m).z / 10] })), { m: 'poco', t: 'cenario', p: [21, -10, 0] }, { m: 'pt-combate', p: [-13, -20, 0], c: '#a83e2c' }, { m: 'ana-repouso', p: [-8.5, -20, 0], c: '#c99a5b' }, { m: 'jack-repouso', p: [-4, -20, 0], c: '#3f6f8f' }, { m: 'sol-repouso', p: [.5, -20, 0], c: '#efe6d2' }, { m: 'delegado', p: [5, -20, 0] }, { m: 'peao-jonathan-west', p: [9.5, -20, 0], c: '#7a4a2c' }, { m: 'moeda', p: [14, -20, 0], c: '#c99a5b' }].map(o => ({ q: [0, 0, 0, 1], ...o })) };
// mesa da primeira versão, que abria só com o térreo: completa o prédio uma vez
async function atualiza(f) { if (f.v !== 1) return; for (const k of new Set([...P.values()].map(p => p.mod.f.kit).filter(Boolean))) try { marca(); await completa(k, [...P.values()].find(p => p.mod.f.kit === k)); } catch (e) { console.error(e); } }
quadro(); prateleira(); botoes(); MINHAS = (await G.lista('modelos')).sort((a, b) => b.t - a.t); prateleira();
const guardada = await G.le('mesas', 'atual'); await monta(guardada || INICIO); if (guardada) await atualiza(guardada); vista(); $('aviso').hidden = true; estado('');
requestAnimationFrame(quadroA);
window.mesa = { P, S, W, foto, monta, traz, larga, escolhe, passo, pos, rot, dims, emPe, chao, pouso, escala, importa, marca, vista, cam, oc, desenha, suja, andares, cria, remove, sel: () => sel, presa: () => presa, MOD, FICHA, ren, sc, mesaG, painel, INICIO, mexendo, mesaSel, ALCAS, turma, soma, giraTurma, forma, completa, prateleira };
G.ligar().then(async on => { estado(); if (!on) return; try { await G.emparelha(); MINHAS = (await G.lista('modelos')).sort((a, b) => b.t - a.t); prateleira(); const r = await G.le('mesas', 'atual'); if (r && !mexeu && (r.t || 0) > (guardada?.t || 0)) { await monta(r); await atualiza(r); vista(); avisa('Trouxe a mesa que você deixou em outro aparelho.'); } } catch (e) { console.error(e); estado('Salvo só neste aparelho'); } });
} catch (e) { console.error(e); $('aviso').hidden = false; $('aviso').textContent = 'Não consegui abrir a mesa. Recarregue a página ou use um navegador atualizado.'; }
