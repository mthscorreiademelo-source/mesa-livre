// Roda fora da tela principal: um STL do Meshy tem 100 MB e travaria a mesa.
import { lerSTL, preparar } from './malha.mjs';
self.onmessage = async e => {
  const { id, stl, solto, op } = e.data;
  try { self.postMessage({ id, ok: await preparar(stl ? lerSTL(stl) : solto, op) }); }
  catch (x) { self.postMessage({ id, erro: String(x?.message || x) }); }
};
