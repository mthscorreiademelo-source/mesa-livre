// Onde as mesas e as peças importadas ficam: sempre neste aparelho (IndexedDB) e, quando dá, na conta dele (db do artifact).
// Caminhos: mesas/<id> · modelos/<id> (ficha) · modelos/<id>/partes/<n> (a malha, em pedaços de até 180 mil letras)
const PEDACO = 180000;
let idb = null, db = null;
const abre = new Promise(r => { try { const q = indexedDB.open('mesa-livre', 1); q.onupgradeneeded = () => q.result.createObjectStore('d'); q.onsuccess = () => { idb = q.result; r(); }; q.onerror = () => r(); } catch { r(); } });
const loc = (modo, f) => abre.then(() => new Promise(r => { if (!idb) return r(); try { const q = f(idb.transaction('d', modo).objectStore('d')); q.onsuccess = () => r(q.result); q.onerror = () => r(); } catch { r(); } }));
const lset = (k, v) => loc('readwrite', s => s.put(v, k)), lget = k => loc('readonly', s => s.get(k)), ldel = k => loc('readwrite', s => s.delete(k));
const llista = async col => { const ks = (await loc('readonly', s => s.getAllKeys())) || []; const r = []; for (const k of ks) if (k.startsWith(col + '/') && k.split('/').length === 2) r.push({ id: k.split('/')[1], ...(await lget(k)) }); return r; };

const fila = {}; // uma gravação por vez em cada documento
const rset = (k, v) => (fila[k] = (fila[k] || Promise.resolve()).catch(() => {}).then(() => db.doc(k).set(v)));

export const naConta = () => !!db;
export async function ligar() { try { db = await window.claude?.use?.('db') ?? null; } catch { db = null; } return !!db; }

export async function grava(col, id, v) { await lset(`${col}/${id}`, v); if (db) await rset(`${col}/${id}`, v); }
export async function le(col, id) {
  const a = await lget(`${col}/${id}`);
  if (!db) return a;
  try { const s = await db.doc(`${col}/${id}`).get(), b = s.exists ? s.data() : null; return b && (!a || (b.t || 0) >= (a.t || 0)) ? structuredClone(b) : a; } catch { return a; }
}
export async function lista(col) {
  const m = new Map((await llista(col)).map(x => [x.id, x]));
  if (db) try { const s = await db.collection(col).get(); for (const d of s.docs) { const x = { id: d.id, ...d.data() }, a = m.get(d.id); if (!a || (x.t || 0) >= (a.t || 0)) m.set(d.id, x); } } catch {}
  return [...m.values()];
}
export async function apaga(col, id) {
  const f = await le(col, id); await ldel(`${col}/${id}`); await ldel(`malha/${id}`);
  if (db) { await db.doc(`${col}/${id}`).delete(); for (let i = 0; i < (f?.partes || 0); i++) await db.doc(`${col}/${id}/partes/${i}`).delete(); }
}
async function sobe(id, ficha, txt) {
  for (let i = 0; i < ficha.partes; i++) await rset(`modelos/${id}/partes/${i}`, { d: txt.slice(i * PEDACO, (i + 1) * PEDACO) });
  await rset(`modelos/${id}`, ficha); // a ficha por último: só aparece na lista quando a malha está inteira
}
export async function gravaModelo(id, ficha, malha) {
  const txt = JSON.stringify(malha); ficha.partes = Math.ceil(txt.length / PEDACO);
  await lset(`malha/${id}`, txt); await lset(`modelos/${id}`, ficha);
  if (db) await sobe(id, ficha, txt);
}
export async function leModelo(id) {
  let txt = await lget(`malha/${id}`);
  if (!txt && db) {
    const f = await db.doc(`modelos/${id}`).get(); if (!f.exists) return null;
    const ps = await Promise.all([...Array(f.data().partes)].map((_, i) => db.doc(`modelos/${id}/partes/${i}`).get()));
    if (ps.some(p => !p.exists)) return null;
    txt = ps.map(p => p.data().d).join(''); await lset(`malha/${id}`, txt);
  }
  return txt ? JSON.parse(txt) : null;
}
/** O que foi importado antes de a conta responder sobe agora */
export async function emparelha() {
  if (!db) return; const la = new Set((await db.collection('modelos').get()).docs.map(d => d.id));
  for (const m of await llista('modelos')) if (!la.has(m.id)) { const t = await lget(`malha/${m.id}`), { id, ...f } = m; if (t) await sobe(id, f, t); }
}
