'use strict';

(function (root) {
  let ctx = null;
  let muted = false;
  let bgmTimer = 0;
  let bgmStep = 0;
  // Sunny 8-bit beach arcade chiptune BGM
  const BGM_LEAD = [523, 659, 784, 0, 659, 784, 880, 0, 784, 659, 587, 523, 587, 659, 523, 0];
  const BGM_BASS = [262, 0, 196, 0, 220, 0, 196, 0, 175, 0, 196, 0, 262, 196, 262, 0];

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof AudioContext !== 'undefined') {
      try { ctx = new AudioContext(); } catch { return null; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type = 'square', gainVal = 0.07, endFreq = null, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  function startBgm() {
    if (muted || bgmTimer || typeof setInterval !== 'function') return;
    bgmTimer = setInterval(() => {
      if (muted || (typeof document !== 'undefined' && document.hidden)) return;
      const ac = ensureContext();
      if (!ac) return;
      const idx = bgmStep % BGM_LEAD.length;
      if (BGM_LEAD[idx]) tone(BGM_LEAD[idx], 0.12, 'square', 0.017);
      if (BGM_BASS[idx]) tone(BGM_BASS[idx], 0.14, 'triangle', 0.024);
      bgmStep = (bgmStep + 1) % BGM_LEAD.length;
    }, 175);
  }
  function stopBgm() { if (bgmTimer) clearInterval(bgmTimer); bgmTimer = 0; }

  const api = {
    setMuted(val) { muted = Boolean(val); if (muted) stopBgm(); },
    unlock() { ensureContext(); startBgm(); },
    jump() { tone(300, 0.07, 'triangle', 0.06, 520); },
    hit() { tone(440, 0.06, 'square', 0.07, 620); },
    smash() { tone(220, 0.12, 'sawtooth', 0.11, 780); },
    point() { tone(587, 0.08, 'square', 0.07, null, 0); tone(880, 0.12, 'square', 0.08, null, 0.08); },
    win() {
      tone(523, 0.08, 'square', 0.07, null, 0);
      tone(659, 0.08, 'square', 0.07, null, 0.08);
      tone(784, 0.08, 'square', 0.07, null, 0.16);
      tone(1046, 0.2, 'square', 0.08, null, 0.24);
    },
    release() {
      stopBgm();
      if (!ctx) return;
      try {
        if (typeof ctx.close === 'function') ctx.close().catch(() => {});
        else if (typeof ctx.suspend === 'function') ctx.suspend().catch(() => {});
      } catch {}
      ctx = null;
    }
  };

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('pagehide', () => api.release());
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SlimeVolleyAudio = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
