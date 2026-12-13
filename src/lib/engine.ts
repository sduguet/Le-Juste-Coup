/** Stockfish 19 lite (WASM, single thread: no special headers needed) in a Web Worker. */
import { Uci, type Engine } from './uci';

export const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

export function engineSupported() {
  return typeof Worker !== 'undefined' && typeof WebAssembly === 'object';
}

/** Starts the engine; rejects if it can't load (offline before its first download, old browser…). */
export function startEngine(timeoutMs = 20000): Promise<Engine> {
  return new Promise((resolve, reject) => {
    if (!engineSupported()) { reject(new Error('unsupported')); return; }
    let w: Worker;
    try { w = new Worker(ENGINE_URL); } catch (e) { reject(e); return; }
    const uci = new Uci((c) => w.postMessage(c), () => w.terminate());
    const t = setTimeout(() => { w.terminate(); reject(new Error('timeout')); }, timeoutMs);
    w.onmessage = (e) => uci.receive(String(e.data));
    w.onerror = (e) => { clearTimeout(t); w.terminate(); reject(new Error(e.message || 'engine')); };
    // first answer proves the WASM is up
    uci.analyze('8/8/8/8/8/8/8/K1k5 w - - 0 1', { depth: 1 }).then(() => { clearTimeout(t); resolve(uci); }, reject);
  });
}
