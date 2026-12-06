/* Effetti sonori generati con Web Audio: nessun file audio, nessun diritto d'autore. */
window.SFX = (() => {
  let ctx = null;
  const on = () => localStorage.getItem('tombola-sounds') !== 'off';
  function ac() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // I browser accendono l'audio solo dopo un gesto dell'utente.
  // Su iPhone serve anche far partire un suono muto dentro il gesto, per sbloccare l'audio.
  let unlocked = false;
  function unlock() {
    if (!on()) return;
    const c = ac(); if (!c) return;
    if (!unlocked) { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); }
    if (c.state === 'running') { unlocked = true; const h = document.querySelector('.soundhint'); if (h) h.remove(); }
  }
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => addEventListener(ev, unlock, { passive: true }));
  function hint() {
    if (document.querySelector('.soundhint')) return;
    const b = document.createElement('button'); b.className = 'soundhint'; b.textContent = '🔈 Tocca qui per attivare i suoni';
    b.onclick = () => { unlock(); b.remove(); };
    document.body.appendChild(b);
  }

  function tone(c, { type = 'sine', f, f2, t = 0, d = 0.3, v = 0.25, vib = 0, lp }) {
    const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + t;
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    let out = g;
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6; lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(t0); l.stop(t0 + d); }
    o.connect(g);
    if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; g.connect(fl); out = fl; }
    out.connect(c.destination);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.start(t0); o.stop(t0 + d + 0.05);
  }
  function noise(c, { t = 0, d = 0.2, v = 0.3, hp = 0, lp = 0 }) {
    const len = Math.max(1, Math.floor(c.sampleRate * d)), b = c.createBuffer(1, len, c.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < len; i++) a[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), g = c.createGain(), t0 = c.currentTime + t; s.buffer = b;
    let node = s;
    if (hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    node.connect(g).connect(c.destination);
    g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    s.start(t0);
  }

  const SOUNDS = {
    ding: { label: 'Campanella', emoji: '🔔', play: c => { tone(c, { f: 988, d: 0.6, v: 0.2 }); tone(c, { f: 1480, d: 0.5, v: 0.1, t: 0.01 }); } },
    fanfara: { label: 'Fanfara', emoji: '🎉', play: c => {
      [523, 659, 784, 1047].forEach((f, i) => tone(c, { type: 'square', f, t: i * 0.12, d: i === 3 ? 0.6 : 0.14, v: 0.08, lp: 3000 }));
    } },
    trombetta: { label: 'Trombetta', emoji: '📯', play: c => {
      for (let k = 0; k < 3; k++) [466, 470, 233].forEach(f => tone(c, { type: 'sawtooth', f, t: k * 0.28, d: k === 2 ? 0.9 : 0.24, v: 0.07, lp: 2500 }));
    } },
    applausi: { label: 'Applausi', emoji: '👏', play: c => {
      for (let i = 0; i < 70; i++) noise(c, { t: Math.random() * 2.2, d: 0.05, v: 0.15 + Math.random() * 0.2, hp: 900, lp: 5000 });
    } },
    badumtss: { label: 'Ba dum tss', emoji: '🥁', play: c => {
      tone(c, { f: 180, f2: 90, d: 0.18, v: 0.5 }); tone(c, { f: 140, f2: 70, t: 0.18, d: 0.2, v: 0.5 });
      noise(c, { t: 0.42, d: 0.7, v: 0.25, hp: 6000 });
    } },
    sad: { label: 'Che sfiga', emoji: '🎺', play: c => {
      [392, 370, 349].forEach((f, i) => tone(c, { type: 'sawtooth', f, t: i * 0.38, d: 0.36, v: 0.12, lp: 1200 }));
      tone(c, { type: 'sawtooth', f: 330, f2: 300, t: 1.14, d: 1.1, v: 0.12, lp: 1200, vib: 8 });
    } },
    boing: { label: 'Boing', emoji: '🤸', play: c => { tone(c, { f: 150, f2: 600, d: 0.5, v: 0.3, vib: 30 }); } },
    fischio: { label: 'Fischio', emoji: '😗', play: c => {
      tone(c, { f: 1200, f2: 2400, d: 0.35, v: 0.12 }); tone(c, { f: 2400, f2: 900, t: 0.4, d: 0.6, v: 0.12 });
    } },
    rullo: { label: 'Rullo', emoji: '🪘', play: c => {
      for (let i = 0; i < 28; i++) noise(c, { t: i * 0.045, d: 0.05, v: 0.1 + i * 0.006, lp: 1500 });
      tone(c, { f: 110, f2: 60, t: 1.3, d: 0.4, v: 0.5 }); noise(c, { t: 1.3, d: 0.8, v: 0.25, hp: 5000 });
    } },
  };
  return {
    SOUNDS,
    BOARD: ['applausi', 'trombetta', 'badumtss', 'sad', 'boing', 'fischio', 'rullo', 'ding'],
    on, set: v => { localStorage.setItem('tombola-sounds', v ? 'on' : 'off'); if (v) ac(); },
    play(id) {
      if (!on() || !SOUNDS[id]) return;
      const c = ac(); if (!c) return;
      if (c.state !== 'running') hint();
      SOUNDS[id].play(c);
    },
  };
})();
