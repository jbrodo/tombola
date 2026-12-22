/* Tombola remota: una sola pagina statica.
 * L'organizzatore tiene lo stato della partita nel suo browser e lo invia ai giocatori
 * tramite PeerJS (WebRTC, server di contatto pubblico e gratuito).
 * Con ?local nell'indirizzo usa BroadcastChannel: utile per provare con più schede dello stesso browser.
 */
(() => {
'use strict';

const PREFIX = 'tombola-remota-it-v1-';
const VERSION = 8; // da aumentare insieme a ?v= in index.html: i giocatori avvisano se l'organizzatore ha una versione diversa
const params = new URLSearchParams(location.search);
const LOCAL = params.has('local');
// ?server=host:porta usa un PeerServer proprio (per test); altrimenti quello pubblico gratuito di PeerJS.
const PEER_OPTS = params.get('server') ? (([hp, ...p]) => { const [host, port] = hp.split(':'); return { host, port: +port, path: '/' + p.join('/'), secure: false }; })(params.get('server').split('/')) : {};
const EXTRA = (LOCAL ? '&local' : '') + (params.get('server') ? '&server=' + params.get('server') : '');
const SMORFIA = window.SMORFIA || [];
const SFX = window.SFX;

/* Premi in ordine. Ambo e tombolino sono facoltativi: li sceglie l'organizzatore. */
const ALL_PRIZES = [
  { id: 'ambo', label: 'Ambo', need: 2, optional: true },
  { id: 'terno', label: 'Terno', need: 3 },
  { id: 'quaterna', label: 'Quaterna', need: 4 },
  { id: 'cinquina', label: 'Cinquina', need: 5 },
  { id: 'tombola', label: 'Tombola', need: 15 },
  { id: 'tombolino', label: 'Tombolino', need: 15, optional: true },
];
const DEFAULT_RULES = { ambo: false, tombolino: false, trucchi: false, smorfia: true };
const prizeList = rules => ALL_PRIZES.filter(p => !p.optional || (rules && rules[p.id]));
const reached = (p, c) => (p.need === 15 ? c.total >= 15 : c.maxRow >= p.need);
const MAX_CARTELLE = 12;
const MAX_BOOST = 4; // modalità trucchi: un numero richiesto può avere al massimo 4 volte la probabilità normale

const app = document.getElementById('app');
const statusEl = document.getElementById('status');
const setStatus = t => { statusEl.textContent = t; };

/* ---------- utilità ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = sel => app.querySelector(sel);
function randomCode(len) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(a, x => abc[x % abc.length]).join('');
}
const rand01 = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
// In modalità prova i giocatori usano sessionStorage, così più schede dello stesso browser sono giocatori diversi.
const store = k => (LOCAL && k.startsWith('tombola-player-') ? sessionStorage : localStorage);
const load = k => { try { return JSON.parse(store(k).getItem(k)); } catch { return null; } };
const save = (k, v) => { store(k).setItem(k, JSON.stringify(v)); touch(k); };

/* Cancellazione automatica: ogni dato salvato da questo sito sparisce da solo
 * dopo 30 giorni senza essere usato. 'tombola-touched' ricorda quando è stato usato l'ultima volta. */
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
function touch(k) {
  try { const m = JSON.parse(localStorage.getItem('tombola-touched') || '{}'); m[k] = Date.now(); localStorage.setItem('tombola-touched', JSON.stringify(m)); } catch {}
}
function purgeOld() {
  try {
    const now = Date.now(), raw = localStorage.getItem('tombola-touched'), m = JSON.parse(raw || '{}');
    const keys = Object.keys(localStorage).filter(k => k.startsWith('tombola-') && k !== 'tombola-touched');
    if (!keys.length && raw === null) return; // niente salvato: non scrive nulla
    for (const k of keys) {
      if (!m[k]) m[k] = now;
      else if (now - m[k] > TTL_MS) { localStorage.removeItem(k); delete m[k]; }
    }
    for (const k of Object.keys(m)) if (!keys.includes(k)) delete m[k];
    if (!keys.length) localStorage.removeItem('tombola-touched');
    else if (JSON.stringify(m) !== raw) localStorage.setItem('tombola-touched', JSON.stringify(m));
  } catch {}
}
purgeOld();
const smorfia = n => SMORFIA[n] || '';

/* Cartella classica: 3 righe x 9 colonne, 5 numeri per riga, 15 numeri.
 * Colonna 1: 1-9, colonna 2: 10-19 ... colonna 9: 80-90. Ogni colonna ha almeno un numero. */
function makeCartella(seed, n) {
  const rng = mulberry32(hash32(seed + '#' + n));
  let rows;
  do {
    rows = [0, 1, 2].map(() => shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).slice(0, 5));
  } while (new Set(rows.flat()).size < 9);
  const grid = [0, 1, 2].map(() => Array(9).fill(0));
  for (let c = 0; c < 9; c++) {
    const lo = c === 0 ? 1 : c * 10, hi = c === 8 ? 90 : c * 10 + 9;
    const rs = [0, 1, 2].filter(r => rows[r].includes(c));
    const pool = []; for (let x = lo; x <= hi; x++) pool.push(x);
    const picked = shuffle(pool, rng).slice(0, rs.length).sort((a, b) => a - b);
    rs.forEach((r, i) => { grid[r][c] = picked[i]; });
  }
  return grid;
}
function cartellaCounts(grid, drawnSet) {
  const rows = grid.map(r => r.filter(x => x && drawnSet.has(x)).length);
  return { rows, maxRow: Math.max(...rows), total: rows[0] + rows[1] + rows[2] };
}

/* ---------- voce ---------- */
let voiceOn = load('tombola-voice') === true;
// Si preferisce una voce installata sul dispositivo. Alcune voci (per esempio quelle "Google" di Chrome) leggono il testo
// sui server del produttore: con quelle si leggono solo numeri, smorfia e premi, mai i nomi dei giocatori.
function itVoice() {
  const vs = speechSynthesis.getVoices().filter(v => /^it/i.test(v.lang));
  return vs.find(v => v.localService) || vs[0] || null;
}
function speak(text, { names = '' } = {}) {
  if (!voiceOn || !('speechSynthesis' in window)) return;
  const v = itVoice();
  const local = !v || v.localService;
  const u = new SpeechSynthesisUtterance(names && local ? `${text} ${names}` : text);
  u.lang = 'it-IT'; u.rate = 0.95; if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function togglesHtml() {
  const cb = (id, on, text) => `<label class="toggle"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${text}</label>`;
  return cb('voice', voiceOn, 'Leggi i numeri ad alta voce') + cb('sounds', SFX.on(), 'Suoni');
}
function bindToggles() {
  const v = $('#voice'); if (v) v.onchange = () => { voiceOn = v.checked; save('tombola-voice', voiceOn); if (voiceOn) speak('Voce attiva'); };
  const s = $('#sounds'); if (s) s.onchange = () => { SFX.set(s.checked); touch('tombola-sounds'); if (s.checked) SFX.play('ding'); };
}

// Annunci per i lettori di schermo (regione aria-live in index.html).
function announce(text) {
  const el = document.getElementById('sr-live'); if (!el) return;
  el.textContent = ''; setTimeout(() => { el.textContent = text; }, 50);
}
let toastTimer;
function toast(text, ms = 5000) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = text; t.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms);
}
function chip(text) {
  let box = document.querySelector('.chips');
  if (!box) { box = document.createElement('div'); box.className = 'chips'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const el = document.createElement('div'); el.className = 'chipmsg'; el.textContent = text; box.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/* ---------- pezzi di interfaccia ---------- */
function boardHtml(drawn, { clickable = false, small = false, wishes = {} } = {}) {
  const set = new Set(drawn), last = drawn[drawn.length - 1];
  // Per il lettore di schermo: tabellone dell'organizzatore fatto di pulsanti; per i giocatori un riassunto in testo.
  const sorted = [...drawn].sort((a, b) => a - b);
  let h = clickable ? '' : `<p class="sr-only">Tabellone: ${drawn.length ? 'usciti ' + sorted.join(', ') : 'nessun numero ancora uscito'}.</p>`;
  h += `<div class="board ${clickable ? 'clickable' : ''} ${small ? 'small' : ''}" ${clickable ? 'role="group" aria-label="Tabellone: scegli il numero uscito"' : 'aria-hidden="true"'}>`;
  for (let i = 1; i <= 90; i++) {
    const wished = !set.has(i) && wishes[i] ? 'wished' : '';
    const cls = `n ${set.has(i) ? 'on' : ''} ${i === last ? 'last' : ''} ${wished}`;
    const title = esc(i + ' · ' + smorfia(i));
    h += clickable
      ? `<button type="button" class="${cls}" data-n="${i}" title="${title}" aria-label="${i}${set.has(i) ? ', già uscito' : ''}${wished ? ', richiesto' : ''}" ${set.has(i) ? 'aria-disabled="true"' : ''}>${i}</button>`
      : `<div class="${cls}" data-n="${i}" title="${title}">${i}</div>`;
    if (i === 30 || i === 60) h += '<div class="sep"></div>';
  }
  return h + '</div>';
}
function drawProgress(drawn) {
  return `<div class="draw-progress"><div class="progress-label"><span>Estratti <b>${drawn.length}</b> / 90</span><span>${90 - drawn.length} rimasti</span></div>
    <progress max="90" value="${drawn.length}" aria-label="Numeri estratti">${drawn.length} su 90</progress></div>`;
}
function ballHtml(drawn, rules) {
  const last = drawn[drawn.length - 1];
  const prev = drawn.slice(-6, -1).reverse();
  const sm = last && rules && rules.smorfia ? `<div class="smorfia">${esc(smorfia(last))}</div>` : '';
  return `<div class="draw-stage">
    <div class="ball-orbit"><div class="ball" id="ball" role="img" aria-label="${last ? 'Ultimo numero uscito: ' + last : 'Nessun numero ancora uscito'}">${last ?? '–'}</div></div>
    <div class="stage-info">
      <div class="eyebrow">${last ? 'Ultimo numero' : 'Pronti a giocare'}</div>
      ${sm || `<div class="stage-heading">${last ? 'Numero estratto' : 'La prossima estrazione'}</div>`}
      ${drawProgress(drawn)}
      ${prev.length ? `<div class="history-label">Precedenti</div><div class="lastfew" aria-label="Numeri precedenti">${prev.map(x => `<span title="${esc(smorfia(x))}">${x}</span>`).join('')}</div>` : ''}
    </div></div>`;
}
function prizesHtml(prizes, rules) {
  return `<ul class="prizes">${prizeList(rules).map(p => {
    const w = prizes[p.id];
    const who = w && w.winners.length
      ? w.winners.map(x => `${esc(x.name)} <span class="muted">(cart. ${x.n}${x.row != null ? ', riga ' + (x.row + 1) : ''})</span>`).join('<br>') + `<div class="muted">al ${w.at}° numero</div>`
      : 'ancora nessuno';
    return `<li class="${w && w.winners.length ? 'awarded' : 'pending'}"><span class="pname"><span class="prize-mark" aria-hidden="true">${w && w.winners.length ? '✓' : p.need}</span>${p.label}</span><span class="who ${w && w.winners.length ? '' : 'none'}">${who}</span></li>`;
  }).join('')}</ul>`;
}
function wishesHtml(wishes) {
  const nums = Object.keys(wishes).map(Number).sort((a, b) => wishes[b].length - wishes[a].length || a - b);
  if (!nums.length) return '<p class="muted m0">Nessuna richiesta.</p>';
  return `<ul class="players">${nums.map(n => `<li><span><b>${n}</b> <span class="muted">${esc(smorfia(n))}</span></span><span class="muted">${wishes[n].map(esc).join(', ')}</span></li>`).join('')}</ul>`;
}
function soundboardHtml() {
  return `<div class="soundboard">${SFX.BOARD.map(id => `<button type="button" data-sfx="${id}">${'<span aria-hidden="true">' + SFX.SOUNDS[id].emoji + '</span>'}<span>${esc(SFX.SOUNDS[id].label)}</span></button>`).join('')}</div>
    <p class="muted mt8 mb0">I suoni li sentono tutti i giocatori.</p>`;
}
function trucchiBanner(rules) {
  return rules && rules.trucchi
    ? `<div class="banner cheat">🎩 Modalità trucchi attiva: ogni richiesta rende più probabile quel numero (fino a ${MAX_BOOST} volte). Resta comunque un'estrazione a sorte.</div>` : '';
}
function cartellaHtml(c, drawnSet, prizes, rules, fresh = null) {
  const counts = cartellaCounts(c.grid, drawnSet);
  const list = prizeList(rules);
  const won = list.filter(p => prizes[p.id] && prizes[p.id].winners.some(w => w.n === c.n));
  const next = list.find(p => !(prizes[p.id] && prizes[p.id].winners.length));
  let near = '';
  if (next && !(next.id === 'tombolino' && won.some(p => p.id === 'tombola'))) {
    const used = new Set(list.flatMap(p => (prizes[p.id] ? prizes[p.id].winners : []).filter(w => w.n === c.n && w.row != null).map(w => w.row)));
    const free = counts.rows.filter((k, r) => !used.has(r));
    const missing = next.need === 15 ? 15 - counts.total : (free.length ? next.need - Math.max(...free) : 99);
    if (missing === 1) near = `<span class="badge near">manca 1 per ${next.label.toLowerCase()}</span>`;
  }
  const rowsTxt = c.grid.map((r, i) => `riga ${i + 1}: ` + r.filter(Boolean).map(x => x + (drawnSet.has(x) ? ' segnato' : '')).join(', ')).join('; ');
  return `<div class="cartella ${won.length ? 'win' : ''}" role="group" aria-label="Cartella numero ${c.n}, ${counts.total} su 15 segnati">
    <p class="sr-only">${esc(rowsTxt)}.</p>
    <div class="head"><span>Cartella <b>n. ${c.n}</b></span><span class="card-count">${counts.total}/15</span></div>
    <progress class="ticket-progress" max="15" value="${counts.total}" aria-label="Numeri segnati">${counts.total} su 15</progress>
    <div class="cgrid" aria-hidden="true">${c.grid.flat().map(x => x ? `<div class="c ${drawnSet.has(x) ? 'hit' : ''} ${fresh === x ? 'fresh-hit' : ''}" title="${esc(smorfia(x))}">${x}</div>` : '<div class="c empty"></div>').join('')}</div>
    <div class="badges">${won.map(p => `<span class="badge">🏆 ${p.label}</span>`).join('')}${near}</div>
  </div>`;
}
// Effetti solamente visivi: nessuna modifica al risultato o ai tempi di estrazione.
function animateDraw() {
  const ball = $('#ball');
  if (ball) ball.classList.add('pop');
  const latest = app.querySelectorAll('.board .last, .cgrid .fresh-hit');
  latest.forEach(el => el.classList.add('reveal-hit'));
}
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.celebration')?.remove();
  const layer = document.createElement('div');
  layer.className = 'celebration';
  layer.setAttribute('aria-hidden', 'true');
  if (typeof layer.animate !== 'function') return;
  document.body.appendChild(layer);
  const colors = ['#dcbc76', '#e65f59', '#f9efcb', '#6bb49a', '#b9c9a2'];
  for (let i = 0; i < 36; i++) {
    const piece = document.createElement('i');
    layer.appendChild(piece);
    const x = (i * 73 % 100);
    const drift = ((i * 29 % 40) - 20);
    const angle = (i % 2 ? 1 : -1) * (360 + i * 19);
    piece.animate([
      { transform: `translate3d(${x}vw,-20px,0) rotate(0deg)`, backgroundColor: colors[i % colors.length], opacity: 1 },
      { transform: `translate3d(${x + drift}vw,105vh,0) rotate(${angle}deg)`, backgroundColor: colors[i % colors.length], opacity: .8 }
    ], { duration: 1500 + (i % 7) * 120, delay: (i % 9) * 45, easing: 'cubic-bezier(.15,.55,.65,1)', fill: 'both' });
  }
  setTimeout(() => layer.remove(), 2800);
}
function announceNewPrizes(before, after, rules) {
  let any = false;
  for (const p of prizeList(rules)) {
    const a = after[p.id], b = before && before[p.id];
    if (a && a.winners.length && !(b && b.winners.length)) {
      any = p.id;
      const names = a.winners.map(w => `${w.name} (cartella ${w.n})`).join(', ');
      toast(`🎉 ${p.label.toUpperCase()}! ${names}`);
      setTimeout(() => speak(`${p.label}!`, { names: a.winners.map(w => w.name).join(' e ') }), 1200);
    }
  }
  if (any) celebrate();
  if (any === 'tombola' || any === 'tombolino') { SFX.play('trombetta'); setTimeout(() => SFX.play('applausi'), 900); }
  else if (any) SFX.play('fanfara');
  return !!any;
}
function announceNumber(n, rules, wishedBy) {
  SFX.play('ding');
  const sm = rules && rules.smorfia ? smorfia(n) : '';
  announce(`Uscito il ${n}${sm ? ': ' + sm : ''}.`);
  speak(sm ? `${n}. ${sm.replace(/\s*\(.*\)$/, '')}` : String(n));
  if (wishedBy && wishedBy.length) chip(`✨ ${n} era stato chiesto da ${wishedBy.join(', ')}!`);
}

/* ---------- trasporto ---------- */
// PeerJS si carica solo quando si crea o si entra in una partita: aprire il sito non avvia nessun collegamento.
let peerLib = null;
function loadPeer() {
  return peerLib || (peerLib = new Promise((ok, ko) => {
    const sc = document.createElement('script');
    sc.src = 'peerjs.min.js?v=' + VERSION; sc.onload = () => ok(); sc.onerror = () => { peerLib = null; ko(); };
    document.head.appendChild(sc);
  }));
}

function hostTransport(code, h) {
  if (LOCAL) {
    const bc = new BroadcastChannel('tombola-' + code);
    bc.onmessage = e => { const d = e.data; if (d.to === 'host') h.onMsg(d.from, d.msg); };
    setStatus('Modalità prova (stesso browser)');
    setTimeout(() => h.onReady(), 0);
    return { send: (id, msg) => bc.postMessage({ to: id, msg }), broadcast: msg => bc.postMessage({ to: '*', msg }) };
  }
  const conns = new Map();
  let peer;
  function start() {
    setStatus('Connessione…');
    peer = new Peer(PREFIX + code, PEER_OPTS);
    peer.on('open', () => { setStatus('🟢 Partita online'); h.onReady(); });
    peer.on('connection', conn => {
      conn.on('open', () => conns.set(conn.peer, conn));
      conn.on('data', msg => { conns.set(conn.peer, conn); h.onMsg(conn.peer, msg); });
      conn.on('close', () => { if (conns.get(conn.peer) === conn) conns.delete(conn.peer); });
      conn.on('error', () => {});
    });
    peer.on('disconnected', () => {
      setStatus('🟠 Riconnessione…');
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000);
    });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') {
        setStatus('🟠 Codice ancora occupato, riprovo…');
        peer.destroy(); setTimeout(start, 5000);
      } else if (e.type !== 'peer-unavailable') {
        setStatus('🟠 Problema di rete (' + e.type + '), riprovo…');
      }
    });
  }
  setStatus('Connessione…');
  loadPeer().then(start, () => setStatus('🟠 Impossibile caricare il collegamento'));
  const sendTo = (conn, msg) => { if (conn.open) try { conn.send(msg); } catch {} };
  return {
    send: (id, msg) => { const c = conns.get(id); if (c) sendTo(c, msg); },
    broadcast: msg => conns.forEach(c => sendTo(c, msg)),
  };
}

function playerTransport(code, h) {
  if (LOCAL) {
    const me = randomCode(8);
    const bc = new BroadcastChannel('tombola-' + code);
    bc.onmessage = e => { const d = e.data; if (d.to === me || d.to === '*') h.onMsg(d.msg); };
    setStatus('Modalità prova (stesso browser)');
    const t = { send: msg => bc.postMessage({ to: 'host', from: me, msg }) };
    setTimeout(() => h.onOpen(), 0);
    return t;
  }
  let peer, conn, retryTimer, lastMsg = Date.now();
  const retry = () => { if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = null; connect(); }, 3000); };
  function connect() {
    if (!peer || peer.destroyed) return;
    if (peer.disconnected) { peer.reconnect(); retry(); return; }
    if (conn) try { conn.close(); } catch {}
    setStatus('Collegamento all\'organizzatore…');
    conn = peer.connect(PREFIX + code, { reliable: true });
    const mine = conn;
    conn.on('open', () => { if (mine !== conn) return; lastMsg = Date.now(); setStatus('🟢 Collegato'); h.onOpen(); });
    conn.on('data', msg => { if (mine !== conn) return; lastMsg = Date.now(); h.onMsg(msg); });
    conn.on('close', () => { if (mine !== conn) return; setStatus('🟠 Connessione persa, riprovo…'); retry(); });
    conn.on('error', () => retry());
  }
  setStatus('Connessione…');
  loadPeer().then(() => {
    peer = new Peer(PEER_OPTS);
    peer.on('open', connect);
    peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000); });
    peer.on('error', e => {
      if (e.type === 'peer-unavailable') setStatus('🟠 Organizzatore non raggiungibile, riprovo…');
      else setStatus('🟠 Problema di rete (' + e.type + '), riprovo…');
      retry();
    });
  }, () => setStatus('🟠 Impossibile caricare il collegamento'));
  setInterval(() => {
    if (conn && conn.open) { try { conn.send({ t: 'ping' }); } catch {} }
    if (Date.now() - lastMsg > 30000) { lastMsg = Date.now(); setStatus('🟠 Nessuna risposta, riprovo…'); connect(); }
  }, 10000);
  return { send: msg => { if (conn && conn.open) try { conn.send(msg); } catch {} } };
}

/* ---------- home ---------- */
function renderHome() {
  const saved = load('tombola-host');
  app.innerHTML = `<section class="home-hero">
    <div class="hero-copy"><div class="eyebrow">La tradizione, ovunque tu sia</div>
      <h1>Facciamo<br> <em>tombola!</em></h1>
      <p>Riunisci amici e famiglia, estrai i numeri e vivi la Smorfia napoletana. Gratis, direttamente dal browser.</p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="hero-ring"></div><div class="hero-ring ring-two"></div>
      <div class="hero-ticket"><span>TOMBOLA</span><div class="hero-ticket-grid">${[4, 17, 23, 42, 55, 62, 70, 81, 90].map(n => `<b>${n}</b>`).join('')}</div></div>
      <div class="hero-ball b-one">90</div><div class="hero-ball b-two">13</div><div class="hero-ball b-three">48</div>
      <span class="art-star star-one">✦</span><span class="art-star star-two">✧</span><span class="art-star star-three">✦</span>
    </div>
  </section>
  <div class="home">
    <div class="panel home-card">
      <div class="action-icon" aria-hidden="true">✦</div>
      <h2>Organizza una partita</h2>
      <p class="muted">Tu hai il tabellone ed estrai i numeri. Ricevi un codice da mandare ai giocatori.</p>
      <div class="row">
        ${saved ? `<button class="primary" id="resume">Riprendi partita ${esc(saved.code)}</button><button id="newgame">Nuova partita</button>`
                : `<button class="primary" id="newgame">Crea partita</button>`}
      </div>
    </div>
    <div class="panel home-card">
      <div class="action-icon join-icon" aria-hidden="true">↗</div>
      <h2>Partecipa</h2>
      <p class="muted">Inserisci il codice che ti ha dato l'organizzatore, oppure apri direttamente il suo link.</p>
      <div class="row"><input class="codeinput" id="code" placeholder="CODICE" maxlength="6" aria-label="Codice della partita"><button class="primary" id="join">Entra</button></div>
    </div>
  </div>
  <details class="panel rules-overview"><summary>Come si gioca</summary><p class="muted">
    <b>Regole:</b> cartelle da 15 numeri (3 righe da 5). Premi in ordine: <b>ambo</b> (2 numeri sulla stessa riga, facoltativo),
    <b>terno</b> (3), <b>quaterna</b> (4), <b>cinquina</b> (riga completa), <b>tombola</b> (tutti i 15 numeri) e <b>tombolino</b>
    (la seconda tombola, facoltativo). Le vincite sono controllate in automatico: se più cartelle fanno lo stesso premio con lo stesso
    numero, vincono tutte a pari merito. Una riga che ha già vinto un premio non vale per i premi successivi: solo la tombola conta tutta la cartella. Per ogni numero estratto compare il significato della <b>smorfia napoletana</b>.</p>
  </details>`;
  const go = q => { location.search = q + EXTRA; };
  const r = $('#resume'); if (r) r.onclick = () => go('?host');
  $('#newgame').onclick = () => {
    if (saved && !confirm('Iniziare una nuova partita? Quella salvata verrà sostituita.')) return;
    save('tombola-host', newHostState(null, saved && saved.rules)); go('?host');
  };
  $('#join').onclick = () => { const c = $('#code').value.trim().toUpperCase(); if (c) go('?g=' + encodeURIComponent(c)); };
  $('#code').onkeydown = e => { if (e.key === 'Enter') $('#join').click(); };
}

/* ---------- organizzatore ---------- */
function newHostState(code, rules) {
  return { code: code || randomCode(5), seed: randomCode(12), drawn: [], players: {}, cartelle: {}, next: 1, rules: { ...DEFAULT_RULES, ...(rules || {}) }, wishes: {} };
}

function renderHost() {
  let S = load('tombola-host');
  if (!S) { S = newHostState(); save('tombola-host', S); }
  S.rules = { ...DEFAULT_RULES, ...(S.rules || {}) };
  S.wishes = S.wishes || {};
  const grids = {};
  const gridOf = n => grids[n] || (grids[n] = makeCartella(S.seed, n));
  const lastSeen = {}; // clientId -> ms
  const connOf = {};   // clientId -> transport id
  const lastSfx = {};  // clientId -> ms, per non farsi inondare di suoni
  let prizes = computePrizes();

  function computePrizes() {
    const res = {};
    const list = Object.entries(S.cartelle).map(([n, c]) => ({ n: +n, owner: c.owner, from: c.from, grid: gridOf(+n) }));
    const set = new Set(), usedRows = new Set();
    S.drawn.forEach((num, i) => {
      set.add(num);
      for (const p of prizeList(S.rules)) {
        if (res[p.id]) continue;
        let cands = list.filter(c => i + 1 > c.from);
        if (p.id === 'tombolino') {
          if (!res.tombola || i + 1 <= res.tombola.at) continue;
          cands = cands.filter(c => !res.tombola.winners.some(w => w.n === c.n));
        }
        // Regola: una riga che ha già vinto un premio (ambo, terno...) non vale per i premi di riga successivi.
        // Solo tombola e tombolino contano tutta la cartella.
        const winners = [];
        for (const c of cands) {
          const counts = cartellaCounts(c.grid, set);
          if (p.need === 15) { if (counts.total >= 15) winners.push({ c, row: null }); continue; }
          const r = counts.rows.findIndex((k, idx) => k >= p.need && !usedRows.has(c.n + ':' + idx));
          if (r >= 0) winners.push({ c, row: r });
        }
        winners.forEach(w => { if (w.row != null) usedRows.add(w.c.n + ':' + w.row); });
        if (winners.length) res[p.id] = { at: i + 1, winners: winners.map(w => ({ n: w.c.n, row: w.row, name: (S.players[w.c.owner] || {}).name || '?' })) };
      }
    });
    return res;
  }
  const lastPrize = () => prizeList(S.rules).slice(-1)[0].id;
  const over = () => !!prizes[lastPrize()];
  function wishMap() {
    const m = {};
    for (const [cid, n] of Object.entries(S.wishes)) {
      if (S.drawn.includes(n) || !S.players[cid]) continue;
      (m[n] = m[n] || []).push(S.players[cid].name);
    }
    return m;
  }
  const publicState = () => ({ t: 'state', v: VERSION, code: S.code, drawn: S.drawn, prizes, rules: S.rules, wishes: wishMap(), players: Object.keys(S.players).length, over: over() });
  const youMsg = cid => ({ t: 'you', name: S.players[cid].name, wish: S.wishes[cid] || null, cartelle: S.players[cid].cartelle.map(n => ({ n, grid: gridOf(n) })) });

  function addCartelle(cid, k) {
    const p = S.players[cid];
    while (k-- > 0 && p.cartelle.length < MAX_CARTELLE) {
      const n = S.next++;
      p.cartelle.push(n);
      S.cartelle[n] = { owner: cid, from: S.drawn.length };
    }
  }

  const tx = hostTransport(S.code, {
    onReady: () => tx.broadcast({ t: 'hostup' }),
    onMsg: (id, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const cid = String(msg.cid || '').slice(0, 40);
      if (cid) { lastSeen[cid] = Date.now(); connOf[cid] = id; }
      if (msg.t === 'hello' && cid) {
        const name = String(msg.name || 'Giocatore').trim().slice(0, 24) || 'Giocatore';
        if (!S.players[cid]) S.players[cid] = { name, cartelle: [] };
        S.players[cid].name = name;
        const want = Math.max(1, Math.min(MAX_CARTELLE, msg.want | 0));
        if (S.players[cid].cartelle.length < want) addCartelle(cid, want - S.players[cid].cartelle.length);
        persist(); prizes = computePrizes();
        tx.send(id, youMsg(cid)); tx.send(id, publicState());
        drawSide();
      } else if (msg.t === 'more' && S.players[cid]) {
        addCartelle(cid, 1); persist();
        tx.send(id, youMsg(cid)); drawSide();
      } else if (msg.t === 'wish' && S.players[cid]) {
        const n = msg.n | 0;
        if (n >= 1 && n <= 90 && !S.drawn.includes(n)) S.wishes[cid] = n; else delete S.wishes[cid];
        persist(); tx.broadcast(publicState()); tx.send(id, youMsg(cid)); drawSide();
        if (S.wishes[cid]) chip(`🙏 ${S.players[cid].name} chiede il ${n}`);
      } else if (msg.t === 'sfx' && S.players[cid] && SFX.SOUNDS[msg.id]) {
        if (Date.now() - (lastSfx[cid] || 0) < 2500) return;
        lastSfx[cid] = Date.now();
        playSfx(msg.id, S.players[cid].name, cid);
      } else if (msg.t === 'ping') {
        tx.send(id, { t: 'pong' });
      }
    },
  });

  function playSfx(id, name, from) {
    tx.broadcast({ t: 'sfx', id, name, from: from || null });
    SFX.play(id); chip(`${SFX.SOUNDS[id].emoji} ${name}`);
  }
  function persist() { save('tombola-host', S); }
  function changed(prevPrizes, newNumber, wishedBy) {
    persist(); prizes = computePrizes();
    tx.broadcast({ ...publicState(), wishedBy: wishedBy || null });
    drawMain(newNumber);
    if (newNumber) announceNumber(newNumber, S.rules, wishedBy);
    announceNewPrizes(prevPrizes, prizes, S.rules);
    drawSide();
  }
  function draw(num) {
    if (over()) return;
    const left = []; for (let i = 1; i <= 90; i++) if (!S.drawn.includes(i)) left.push(i);
    if (!left.length) return;
    const wm = wishMap();
    if (num == null) {
      // Estrazione a sorte. Con i trucchi ogni richiesta aggiunge un "biglietto" in più a quel numero, fino a MAX_BOOST.
      const w = left.map(n => (S.rules.trucchi ? Math.min(MAX_BOOST, 1 + (wm[n] ? wm[n].length : 0)) : 1));
      let r = rand01() * w.reduce((a, b) => a + b, 0), k = 0;
      while (k < left.length - 1 && (r -= w[k]) >= 0) k++;
      num = left[k];
    } else if (S.drawn.includes(num)) return;
    const wishedBy = wm[num] || null;
    for (const cid of Object.keys(S.wishes)) if (S.wishes[cid] === num) delete S.wishes[cid];
    const prev = prizes; S.drawn.push(num); changed(prev, num, wishedBy);
  }

  const link = location.origin + location.pathname + '?g=' + S.code + EXTRA;
  app.innerHTML = `
    <div class="panel room-bar row between">
      <div><div class="eyebrow">Codice partita</div><div class="code">${esc(S.code)}</div></div>
      <div class="grow240"><div class="muted">Link da mandare ai giocatori</div><div class="link" id="link">${esc(link)}</div></div>
      <button id="copy">Copia link</button>
    </div>
    <div id="cheatbanner"></div>
    <div class="grid2">
      <div>
        <div class="panel game-panel" id="main"></div>
      </div>
      <div>
        <div class="panel"><h3>Premi</h3><div id="prizes"></div></div>
        <div class="panel"><h3>Regole</h3><div id="rules"></div></div>
        <div class="panel"><h3>Numeri richiesti</h3><div id="wishes"></div></div>
        <div class="panel"><h3>Giocatori</h3><div id="players"></div></div>
        <div class="panel"><h3>Pulsantiera</h3>${soundboardHtml()}</div>
        <div class="panel"><div class="row">${togglesHtml()}</div>
          <div class="row mt10"><button id="reset">Nuova partita (stessi giocatori)</button></div></div>
      </div>
    </div>`;
  bindToggles();
  app.querySelectorAll('[data-sfx]').forEach(b => { b.onclick = () => playSfx(b.dataset.sfx, 'Organizzatore'); });
  $('#copy').onclick = () => { navigator.clipboard.writeText(link).then(() => toast('Link copiato', 2000)); };
  $('#reset').onclick = () => {
    if (!confirm('Ricominciare da zero? I giocatori restano collegati e ricevono cartelle nuove.')) return;
    const prev = S;
    S = newHostState(prev.code, prev.rules); S.players = prev.players;
    for (const g in grids) delete grids[g];
    for (const cid of Object.keys(S.players)) {
      const k = S.players[cid].cartelle.length || 1; S.players[cid].cartelle = []; addCartelle(cid, k);
      if (connOf[cid]) tx.send(connOf[cid], youMsg(cid));
    }
    changed(null, null);
  };

  function drawRules() {
    const started = S.drawn.length > 0;
    const cb = (id, text, disabled) => `<label class="rulelabel"><input type="checkbox" data-rule="${id}" ${S.rules[id] ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${text}</span></label>`;
    $('#rules').innerHTML =
      cb('ambo', '<b>Ambo</b> come primo premio', started) +
      cb('tombolino', '<b>Tombolino</b> (seconda tombola)', started) +
      cb('smorfia', '<b>Smorfia napoletana</b> per ogni numero') +
      cb('trucchi', `<b>Modalità trucchi</b>: i numeri richiesti dai giocatori escono più spesso (fino a ${MAX_BOOST} volte). Lo vedono tutti.`) +
      (started ? '<p class="muted mt6 mb0">Ambo e tombolino si scelgono prima del primo numero.</p>' : '');
    app.querySelectorAll('[data-rule]').forEach(el => {
      el.onchange = () => {
        S.rules[el.dataset.rule] = el.checked;
        if (el.dataset.rule === 'trucchi') { SFX.play(el.checked ? 'fischio' : 'boing'); toast(el.checked ? '🎩 Modalità trucchi attivata' : 'Modalità trucchi spenta', 2500); }
        changed(prizes, null);
      };
    });
  }
  function drawMain(animate) {
    const focused = document.activeElement;
    const focusId = focused?.id;
    const focusN = focused?.dataset?.n;
    $('#cheatbanner').innerHTML = trucchiBanner(S.rules);
    $('#main').innerHTML = `
      <div class="host-stage">
        ${ballHtml(S.drawn, S.rules)}
        <div class="row draw-actions">
          <button class="primary big" id="draw" ${over() || S.drawn.length >= 90 ? 'disabled' : ''}>Estrai <span aria-hidden="true">✦</span></button>
          <button id="undo" ${S.drawn.length ? '' : 'disabled'}>Annulla ultimo</button>
        </div>
      </div>
      ${over() ? '<div class="banner">🎉 Partita finita!</div>' : ''}
      <div class="board-heading"><h2>Tabellone</h2><span class="legend"><i></i> Estratti <i></i> Ultimo</span></div>
      ${boardHtml(S.drawn, { clickable: !over(), wishes: wishMap() })}
      <p class="muted mb0">Usi un sacchetto vero? Clicca il numero uscito sul tabellone invece di premere Estrai. I numeri con il bordo viola sono stati richiesti.</p>`;
    if (animate) animateDraw();
    $('#draw').onclick = () => draw();
    $('#undo').onclick = () => { const prev = prizes; S.drawn.pop(); changed(prev, null); };
    $('#main .board').onclick = e => { const n = e.target.dataset && +e.target.dataset.n; if (n && !over()) draw(n); };
    const nextFocus = focusId === 'draw' || focusId === 'undo' ? $('#' + focusId) : focusN ? $('#main .board [data-n="' + focusN + '"]') : null;
    if (nextFocus && !nextFocus.disabled) nextFocus.focus({ preventScroll: true });
  }
  function drawSide() {
    $('#prizes').innerHTML = prizesHtml(prizes, S.rules);
    drawRules();
    $('#wishes').innerHTML = wishesHtml(wishMap());
    const ps = Object.entries(S.players);
    const now = Date.now();
    $('#players').innerHTML = ps.length
      ? `<ul class="players">${ps.map(([cid, p]) => `<li><span><span class="dot ${now - (lastSeen[cid] || 0) < 30000 ? 'on' : ''}"></span>${esc(p.name)}</span><span class="muted">cart. ${p.cartelle.join(', ')}</span></li>`).join('')}</ul>`
      : '<p class="muted">Nessuno ancora. Manda il link!</p>';
  }
  drawMain(false); drawSide();
  setInterval(() => { $('#players') && drawSide(); }, 10000);
}

/* ---------- giocatore ---------- */
function renderPlayer(code) {
  const key = 'tombola-player-' + code;
  let me = load(key);
  if (!me || !me.name) {
    app.innerHTML = `<div class="panel narrow">
      <h2>Partita ${esc(code)}</h2>
      <label for="name">Il tuo nome</label><input class="wfull" id="name" maxlength="24" autocomplete="nickname">
      <label class="mt12" for="want">Quante cartelle vuoi?</label>
      <select id="want">${[1, 2, 3, 4, 5, 6].map(i => `<option>${i}</option>`).join('')}</select>
      <div class="mt16"><button class="primary" id="enter">Entra in partita</button></div>
      <p class="muted small">Quando crei o entri in una partita, il browser si collega a PeerJS e a un server di Google per trovare gli altri giocatori: vedono il tuo indirizzo IP. <a href="privacy.html">Informativa</a></p>
    </div>`;
    $('#name').focus();
    $('#enter').onclick = () => {
      const name = $('#name').value.trim(); if (!name) { $('#name').focus(); return; }
      save(key, { cid: (me && me.cid) || randomCode(16), name, want: +$('#want').value });
      renderPlayer(code);
    };
    $('#name').onkeydown = e => { if (e.key === 'Enter') $('#enter').click(); };
    return;
  }

  let cartelle = [], state = null, myWish = null, lastSent = 0, wishTimer;
  app.innerHTML = `
    <div id="pbanner"></div>
    <div id="cheatbanner"></div>
    <div class="grid2">
      <div>
        <div class="panel player-stage"><div class="row between mb12">
          <h2 class="m0">Ciao ${esc(me.name)}</h2>
          <button id="more">+ Aggiungi cartella</button></div><div id="ballp"></div></div>
        <h2 class="tickets-title">Le tue cartelle</h2><div class="cartelle" id="cartelle"><p class="muted">In attesa delle cartelle dall'organizzatore…</p></div>
      </div>
      <div>
        <div class="panel"><h3>Premi</h3><div id="prizes"></div></div>
        <div class="panel"><h3>Fammi uscire…</h3>
          <div class="row"><input class="w100" id="wishn" type="number" min="1" max="90" placeholder="es. 30"><button class="primary" id="wish">Chiedi</button><button id="unwish">Ritira</button></div>
          <p class="muted my8" id="wishinfo"></p>
          <div id="wishes"></div></div>
        <div class="panel"><h3>Pulsantiera</h3>${soundboardHtml()}</div>
        <div class="panel"><h3>Tabellone</h3><div id="board"></div>
          <div class="row mt10">${togglesHtml()}</div></div>
      </div>
    </div>`;
  bindToggles();
  const hello = () => tx.send({ t: 'hello', cid: me.cid, name: me.name, want: me.want });
  const tx = playerTransport(code, {
    onOpen: hello,
    onMsg: msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hostup') hello();
      else if (msg.t === 'you') { cartelle = msg.cartelle || []; myWish = msg.wish || null; me.want = cartelle.length; save(key, me); render(false); }
      else if (msg.t === 'sfx') { if (msg.from === me.cid) return; SFX.play(msg.id); if (SFX.SOUNDS[msg.id]) chip(`${SFX.SOUNDS[msg.id].emoji} ${msg.name}`); }
      else if (msg.t === 'state') {
        const prev = state; state = msg;
        const fresh = prev && msg.drawn.length > prev.drawn.length ? msg.drawn[msg.drawn.length - 1] : null;
        if (myWish && msg.drawn.includes(myWish)) myWish = null;
        render(!!fresh);
        if (fresh) announceNumber(fresh, msg.rules, msg.wishedBy);
        if (prev) announceNewPrizes(prev.prizes, msg.prizes, msg.rules);
        if (prev && prev.rules && msg.rules && prev.rules.trucchi !== msg.rules.trucchi) toast(msg.rules.trucchi ? '🎩 Modalità trucchi attivata' : 'Modalità trucchi spenta', 2500);
      }
    },
  });
  $('#more').onclick = () => tx.send({ t: 'more', cid: me.cid });
  $('#wish').onclick = () => {
    const n = +$('#wishn').value;
    if (!(n >= 1 && n <= 90)) { toast('Scegli un numero da 1 a 90', 2000); return; }
    if (state && state.drawn.includes(n)) { toast(`Il ${n} è già uscito!`, 2000); return; }
    tx.send({ t: 'wish', cid: me.cid, n }); $('#wishn').value = '';
    clearTimeout(wishTimer);
    wishTimer = setTimeout(() => { if (myWish !== n) toast("La richiesta non è arrivata all'organizzatore: deve ricaricare la pagina", 5000); }, 4000);
  };
  $('#wishn').onkeydown = e => { if (e.key === 'Enter') $('#wish').click(); };
  $('#unwish').onclick = () => tx.send({ t: 'wish', cid: me.cid, n: 0 });
  app.querySelectorAll('[data-sfx]').forEach(b => {
    b.onclick = () => {
      if (Date.now() - lastSent < 2500) return;
      lastSent = Date.now(); tx.send({ t: 'sfx', cid: me.cid, id: b.dataset.sfx });
      SFX.play(b.dataset.sfx); // lo senti subito anche tu, senza aspettare il giro dall'organizzatore
    };
  });

  function render(animate) {
    const drawn = state ? state.drawn : [];
    const prizes = state ? state.prizes : {};
    const rules = (state && state.rules) || DEFAULT_RULES;
    const set = new Set(drawn);
    if (cartelle.length) $('#cartelle').innerHTML = cartelle.map(c => cartellaHtml(c, set, prizes, rules, animate ? drawn[drawn.length - 1] : null)).join('');
    $('#ballp').innerHTML = ballHtml(drawn, rules) + (state ? `<div class="muted mt8">${state.players} giocatori in partita</div>` : '');
    $('#cheatbanner').innerHTML = (state && state.v !== VERSION
      ? `<div class="banner warn">⚠️ L'organizzatore sta usando una versione ${state.v > VERSION ? 'più nuova' : 'vecchia'} della pagina: ${state.v > VERSION ? 'ricarica la tua pagina' : 'deve ricaricarla'} (Ctrl+Shift+R, o chiudere e riaprire sul telefono). Finché non lo fa, richieste e suoni non funzionano.</div>` : '') + trucchiBanner(rules);
    $('#prizes').innerHTML = prizesHtml(prizes, rules);
    $('#board').innerHTML = boardHtml(drawn, { small: true, wishes: state ? state.wishes : {} });
    if (animate) animateDraw();
    $('#wishes').innerHTML = state ? wishesHtml(state.wishes || {}) : '';
    $('#wishinfo').textContent = (myWish ? `Hai chiesto il ${myWish}: ${smorfia(myWish)}. ` : 'Puoi chiedere un numero alla volta. ')
      + (rules.trucchi ? 'Con la modalità trucchi, ogni richiesta lo rende più probabile.' : "Senza la modalità trucchi è solo un desiderio: l'estrazione resta del tutto casuale.");
    $('#unwish').disabled = !myWish;
    const mine = prizeList(rules).filter(p => prizes[p.id] && prizes[p.id].winners.some(w => cartelle.some(c => c.n === w.n)));
    $('#pbanner').innerHTML = state && state.over ? `<div class="banner">Partita finita!${mine.length ? ' Hai vinto: ' + mine.map(p => p.label.toLowerCase()).join(', ') + ' 🎉' : ''}</div>`
      : mine.length ? `<div class="banner">Hai vinto: ${mine.map(p => p.label.toLowerCase()).join(', ')} 🎉</div>` : '';
    $('#more').disabled = cartelle.length >= MAX_CARTELLE;
  }
  render(false);
}

/* ---------- avviso informativo (non è un consenso: il sito non usa cookie né traccia) ---------- */
function showNotice() {
  if (load('tombola-notice')) return;
  const n = document.createElement('div');
  n.className = 'notice'; n.setAttribute('role', 'region'); n.setAttribute('aria-label', 'Avviso sulla privacy');
  n.innerHTML = `<p>🍪 Questo sito <b>non usa cookie</b>, né statistiche, né pubblicità. Salva nel browser solo i dati tecnici della partita,
    che si cancellano da soli dopo 30 giorni. Quando crei o entri in una partita, il browser si collega a PeerJS e a un server di Google,
    che vedono il tuo indirizzo IP. <a href="privacy.html">Leggi l'informativa</a></p><button type="button" class="primary">Ho capito</button>`;
  n.querySelector('button').onclick = () => { save('tombola-notice', 1); n.remove(); };
  document.body.appendChild(n);
}
showNotice();

/* ---------- avvio ---------- */
if (params.has('host')) renderHost();
else if (params.get('g')) renderPlayer(params.get('g').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
else renderHome();
})();

