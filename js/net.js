// Capa de red: misma API sobre Firebase Realtime Database o sobre localStorage (tests / pruebas en un solo PC).
// API: set(path, value), update(path, obj), remove(path), onValue(path, cb) -> unsubscribe
import { firebaseConfig } from './firebase-config.js';

const params = new URLSearchParams(location.search);
export const NET_MODE = params.get('net') === 'local' || !firebaseConfig ? 'local' : 'firebase';

export async function createNet() {
  return NET_MODE === 'local' ? localNet() : firebaseNet();
}

const split = (p) => p.split('/').filter(Boolean);

function getAt(tree, path) {
  let n = tree;
  for (const k of split(path)) {
    if (n == null || typeof n !== 'object') return null;
    n = n[k];
  }
  return n === undefined ? null : n;
}

function setAt(tree, path, val) {
  const ks = split(path);
  let n = tree;
  for (let i = 0; i < ks.length - 1; i++) {
    if (typeof n[ks[i]] !== 'object' || n[ks[i]] === null) n[ks[i]] = {};
    n = n[ks[i]];
  }
  const last = ks[ks.length - 1];
  if (val === null || val === undefined) delete n[last];
  else n[last] = JSON.parse(JSON.stringify(val));
}

function localNet() {
  const KEY = 'lc-db';
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  const listeners = new Set();
  const notify = () => { const t = read(); for (const l of [...listeners]) l(t); };
  window.addEventListener('storage', (e) => { if (e.key === KEY) notify(); });
  // Leer-modificar-escribir bajo un lock entre pestañas: sin él, dos escrituras simultáneas se pisan.
  const write = (fn) => {
    const op = () => {
      const t = read();
      fn(t);
      localStorage.setItem(KEY, JSON.stringify(t));
      queueMicrotask(notify);
    };
    return navigator.locks ? navigator.locks.request(KEY, op) : Promise.resolve(op());
  };
  return {
    mode: 'local',
    set: (p, v) => write((t) => setAt(t, p, v)),
    update: (p, obj) => write((t) => { for (const [k, v] of Object.entries(obj)) setAt(t, `${p}/${k}`, v); }),
    remove: (p) => write((t) => setAt(t, p, null)),
    onValue(p, cb) {
      let last;
      const l = (t) => {
        const v = getAt(t, p);
        const s = JSON.stringify(v);
        if (s !== last) { last = s; cb(v); }
      };
      listeners.add(l);
      l(read());
      return () => listeners.delete(l);
    },
  };
}

async function firebaseNet() {
  const V = '13.4.0';
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const fdb = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  const db = fdb.getDatabase(initializeApp(firebaseConfig));
  const r = (p) => fdb.ref(db, p);
  return {
    mode: 'firebase',
    set: (p, v) => fdb.set(r(p), v),
    update: (p, o) => fdb.update(r(p), o),
    remove: (p) => fdb.remove(r(p)),
    onValue: (p, cb) => fdb.onValue(r(p), (s) => cb(s.val())),
  };
}
