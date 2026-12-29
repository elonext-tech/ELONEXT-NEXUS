// Trava do microfone na janela principal. Roda antes da página: desligado, nenhuma captura começa e a que existe para.
// "Capturando" vem dos eventos do próprio navegador, nunca de um clique.
(() => {
  const tauri = globalThis.__TAURI_INTERNALS__;
  if (tauri?.metadata?.currentWindow?.label !== 'main') return;
  const live = new Set(), open = new Set(), streams = new Set();
  let off = true, told = false; // até o lado nativo responder, nada captura
  const tell = () => { const now = open.size > 0 || streams.size > 0; if (now !== told) { told = now; void tauri.invoke('mic_state', { capturing: now }).catch(() => {}); } };
  const blocked = () => void tauri.invoke('mic_blocked').catch(() => {});
  const drop = (t) => { t.stop(); streams.delete(t); };

  const C = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  if (C) {
    const start = C.prototype.start;
    C.prototype.start = function () {
      if (off) {
        queueMicrotask(() => { this.dispatchEvent(Object.assign(new Event('error'), { error: 'aborted' })); this.dispatchEvent(new Event('end')); });
        return blocked();
      }
      if (!live.has(this)) {
        live.add(this);
        const end = () => { live.delete(this); open.delete(this); for (const [n, f] of on) this.removeEventListener(n, f); tell(); };
        const on = [['audiostart', () => { open.add(this); tell(); if (off) this.abort(); }], ['audioend', () => { open.delete(this); tell(); }], ['end', end]];
        for (const [n, f] of on) this.addEventListener(n, f);
        try { return start.call(this); } catch (x) { end(); throw x; }
      }
      return start.call(this);
    };
  }
  const M = globalThis.MediaDevices?.prototype;
  if (M?.getUserMedia) {
    const get = M.getUserMedia, no = () => new DOMException('Microfone desligado', 'NotAllowedError');
    M.getUserMedia = async function (want) {
      if (!want?.audio) return get.call(this, want);
      if (off) { blocked(); throw no(); }
      const s = await get.call(this, want);
      if (off) { s.getTracks().forEach((t) => t.stop()); throw no(); }
      for (const t of s.getAudioTracks()) {
        const stop = t.stop; streams.add(t);
        t.stop = () => { stop.call(t); streams.delete(t); tell(); };
        t.addEventListener('ended', () => { streams.delete(t); tell(); });
      }
      tell(); return s;
    };
  }
  const set = (v) => { off = v; if (off) { for (const r of live) r.abort(); for (const t of [...streams]) drop(t); } };
  Object.defineProperty(globalThis, '__elonextMic', { value: set });
  void tauri.invoke('mic_state', { capturing: false }).then(set, () => {});
})();
