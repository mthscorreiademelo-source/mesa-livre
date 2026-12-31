// Trata uma malha para a mesa: solda, alivia, centra, mede, pesa e monta o corpo físico.
// O mesmo código prepara a biblioteca (node) e as peças importadas (no navegador, dentro do trabalhador).
// Tudo em milímetros, Z para cima.
import { MeshoptSimplifier as MS } from './lib/meshopt_simplifier.module.js';

export const PLA = 1.24e-3; // g por mm³, peça maciça

/** STL binário ou de texto para uma lista solta de triângulos */
export function lerSTL(buf) {
  const d = new DataView(buf);
  const n = buf.byteLength > 84 ? d.getUint32(80, true) : 0;
  if (n && buf.byteLength >= 84 + n * 50) {
    const p = new Float32Array(n * 9);
    for (let i = 0, o = 96, k = 0; i < n; i++, o += 50) for (let j = 0; j < 9; j++) p[k++] = d.getFloat32(o + j * 4, true);
    return p;
  }
  const t = new TextDecoder().decode(buf), p = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m; (m = re.exec(t));) p.push(+m[1], +m[2], +m[3]);
  if (p.length < 9) throw new Error('Este STL não tem triângulos que eu consiga ler.');
  return Float32Array.from(p);
}

/** Junta vértices iguais. Sem isso não dá para aliviar nem achar partes soltas. */
export function soldar(p) {
  const n = p.length / 3, bits = new Int32Array(p.buffer, p.byteOffset, p.length);
  let cap = 1024; while (cap < n) cap *= 2;
  const tab = new Int32Array(cap).fill(-1), idx = new Uint32Array(n), v = new Float32Array(p.length);
  let q = 0;
  for (let i = 0; i < p.length; i++) if (p[i] === 0) p[i] = 0; // -0 vira 0
  const vb = new Int32Array(v.buffer);
  for (let i = 0; i < n; i++) {
    const a = bits[i * 3], b = bits[i * 3 + 1], c = bits[i * 3 + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)); h ^= h >>> 15; h &= cap - 1;
    for (;;) {
      const k = tab[h];
      if (k < 0) { tab[h] = q; vb[q * 3] = a; vb[q * 3 + 1] = b; vb[q * 3 + 2] = c; idx[i] = q++; break; }
      if (vb[k * 3] === a && vb[k * 3 + 1] === b && vb[k * 3 + 2] === c) { idx[i] = k; break; }
      h = (h + 1) & (cap - 1);
    }
  }
  return { v: v.slice(0, q * 3), f: idx };
}

const compacta = ({ v, f }) => {
  const novo = new Int32Array(v.length / 3).fill(-1), g = new Uint32Array(f.length), w = [];
  for (let i = 0; i < f.length; i++) { const a = f[i]; if (novo[a] < 0) { novo[a] = w.length / 3; w.push(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]); } g[i] = novo[a]; }
  return { v: Float32Array.from(w), f: g };
};

export async function aliviar(m, alvo) {
  if (m.f.length / 3 <= alvo) return { ...m, erro: 0 };
  await MS.ready;
  const esc = MS.getScale(m.v, 3);
  let [f, e] = MS.simplify(m.f, m.v, 3, alvo * 3, 0.02);
  if (f.length / 3 > alvo * 1.6) [f, e] = MS.simplifySloppy(m.f, m.v, 3, null, alvo * 3, 0.05);
  return { ...compacta({ v: m.v, f }), erro: e * esc };
}

const caixa = v => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < a[k]) a[k] = v[i]; if (v[i] > b[k]) b[k] = v[i]; } return [a, b]; };

/** Volume, centro de massa e inércia (diagonal) somando tetraedros */
function pesar(v, f) {
  let V = 0; const c = [0, 0, 0], s = [0, 0, 0];
  for (let i = 0; i < f.length; i += 3) {
    const A = f[i] * 3, B = f[i + 1] * 3, C = f[i + 2] * 3;
    const d = (v[A] * (v[B + 1] * v[C + 2] - v[B + 2] * v[C + 1]) - v[A + 1] * (v[B] * v[C + 2] - v[B + 2] * v[C]) + v[A + 2] * (v[B] * v[C + 1] - v[B + 1] * v[C])) / 6;
    V += d;
    for (let k = 0; k < 3; k++) { const a = v[A + k], b = v[B + k], e = v[C + k]; c[k] += d * (a + b + e) / 4; s[k] += d * (a * a + b * b + e * e + a * b + a * e + b * e) / 10; }
  }
  if (V < 0) { V = -V; for (let k = 0; k < 3; k++) { c[k] = -c[k]; s[k] = -s[k]; } }
  const cm = c.map(x => x / V), q = s.map((x, k) => x - V * cm[k] ** 2);
  return { V, cm, I: [q[1] + q[2], q[0] + q[2], q[0] + q[1]] };
}

const DIR = (() => { const d = []; for (let i = 0; i < 90; i++) { const z = 1 - 2 * (i + .5) / 90, r = Math.sqrt(1 - z * z), a = i * 2.399963; d.push([r * Math.cos(a), r * Math.sin(a), z]); } for (let i = 0; i < 24; i++) for (const z of [-.02, .02]) { const a = i * Math.PI / 12; d.push([Math.cos(a), Math.sin(a), z]); } return d; })();

/** Fatia em faixas de altura e embrulha cada parte solta num casco convexo: braço e rifle batem de verdade. */
function cascos(v, f) {
  const [a, b] = caixa(v), alt = Math.max(8, (b[2] - a[2]) / 10), faixa = new Map();
  for (let i = 0; i < f.length; i += 3) { const z = (v[f[i] * 3 + 2] + v[f[i + 1] * 3 + 2] + v[f[i + 2] * 3 + 2]) / 3, k = Math.floor((z - a[2]) / alt); (faixa.get(k) ?? faixa.set(k, []).get(k)).push(i); }
  const out = [];
  for (const tri of faixa.values()) {
    const pai = new Map(), acha = x => { let r = x; while (pai.get(r) !== r) r = pai.get(r); while (pai.get(x) !== r) { const n = pai.get(x); pai.set(x, r); x = n; } return r; };
    for (const i of tri) for (let j = 0; j < 3; j++) if (!pai.has(f[i + j])) pai.set(f[i + j], f[i + j]);
    for (const i of tri) { pai.set(acha(f[i]), acha(f[i + 1])); pai.set(acha(f[i + 1]), acha(f[i + 2])); }
    const grupos = new Map(); for (const x of pai.keys()) { const r = acha(x); (grupos.get(r) ?? grupos.set(r, []).get(r)).push(x); }
    for (const g of grupos.values()) {
      if (g.length < 8) continue;
      const pts = new Set(); for (const d of DIR) { let m = -1e9, w = 0; for (const x of g) { const s = v[x * 3] * d[0] + v[x * 3 + 1] * d[1] + v[x * 3 + 2] * d[2]; if (s > m) { m = s; w = x; } } pts.add(w); }
      const h = [...pts].flatMap(x => [v[x * 3], v[x * 3 + 1], v[x * 3 + 2]]), [p, q] = caixa(h);
      if (pts.size > 5 && Math.min(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > .4) out.push({ h: h.map(x => +x.toFixed(2)), t: (q[0] - p[0]) * (q[1] - p[1]) * (q[2] - p[2]) });
    }
  }
  return out.sort((x, y) => y.t - x.t).slice(0, 48).map(x => x.h);
}

export const paraB64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
export const deB64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return u; };

export function empacotar(v, f, cor) {
  let m = 0; for (const x of v) m = Math.max(m, Math.abs(x));
  const q = Math.max(.01, m / 32000), i16 = Int16Array.from(v, x => Math.round(x / q));
  return { q, v: paraB64(i16), f: paraB64(v.length / 3 < 65536 ? Uint16Array.from(f) : Uint32Array.from(f)), curto: v.length / 3 < 65536, ...(cor && { c: paraB64(cor) }) };
}

/**
 * p: triângulos soltos em mm. op: { giro: 'y' se o arquivo usa Y para cima, tipo: 'peca' | 'cenario' | undefined }
 * Devolve o modelo pronto, com as medidas do arquivo original.
 */
export async function preparar(p, op = {}) {
  if (op.giro === 'y') for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]; p[i + 1] = -p[i + 2]; p[i + 2] = y; }
  for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) throw new Error('O arquivo tem coordenadas inválidas.');
  const [a, b] = caixa(p), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]];
  for (let i = 0; i < p.length; i++) p[i] -= c[i % 3];
  const mm = b.map((x, k) => x - a[k]), faces = p.length / 9, L = Math.max(mm[0], mm[1]);
  const tipo = op.tipo ?? (L * (Math.max(...mm) > 900 ? 1 / 40 : 1) > 95 && mm[2] < 1.6 * L ? 'cenario' : 'peca');
  // a parte fina some se a malha for tratada em mm muito grandes: alivia em tamanho normalizado
  const m = await aliviar(soldar(p), op.alvo ?? (tipo === 'cenario' ? 60000 : 22000));
  const k = 50 / Math.max(...mm), n = m.v.map(x => x * k), w = pesar(n, m.f), h = cascos(n, m.f);
  // malha aberta ou do avesso dá volume sem sentido: nesse caso pesa pela caixa
  const cx = mm.map(x => x * k), cheio = cx[0] * cx[1] * cx[2]; let { V, cm, I } = w;
  if (!(V > cheio * .01 && V < cheio) || cm[2] < 0 || cm[2] > cx[2] || I.some(x => !(x > 0))) { V = cheio * .3; cm = [0, 0, cx[2] * .4]; I = [cx[1] ** 2 + cx[2] ** 2, cx[0] ** 2 + cx[2] ** 2, cx[0] ** 2 + cx[1] ** 2].map(x => x * V / 12); }
  return {
    tipo, mm: mm.map(x => +x.toFixed(3)), faces, erro: +m.erro.toFixed(3), ...empacotar(m.v, m.f),
    fis: { k, casco: h.length ? h : [[0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [(i & 1 ? .5 : -.5) * cx[0], (i & 2 ? .5 : -.5) * cx[1], i & 4 ? cx[2] : 0])], g: V * PLA, cm: cm.map(x => +x.toFixed(3)), I: I.map(x => +(x * PLA).toFixed(4)) }
  };
}
