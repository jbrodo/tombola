/* Tombola remota: una sola pagina statica.
 * L'organizzatore tiene lo stato della partita nel suo browser e lo invia ai giocatori
 * tramite PeerJS (WebRTC, server di contatto pubblico e gratuito).
 * Con ?local nell'indirizzo usa BroadcastChannel: utile per provare con più schede dello stesso browser.
 */
(() => {
'use strict';

const PREFIX = 'tombola-remota-it-v1-';
const params = new URLSearchParams(location.search);
const LOCAL = params.has('local');
// ?server=host:porta usa un PeerServer proprio (per test); altrimenti quello pubblico gratuito di PeerJS.
const PEER_OPTS = params.get('server') ? (([host, port]) => ({ host, port: +port, path: '/', secure: false }))(params.get('server').split(':')) : {};
const PRIZES = [
  { id: 'terno', label: 'Terno', test: c => c.maxRow >= 3 },
  { id: 'quaterna', label: 'Quaterna', test: c => c.maxRow >= 4 },
  { id: 'cinquina', label: 'Cinquina', test: c => c.maxRow >= 5 },
  { id: 'tombola', label: 'Tombola', test: c => c.total >= 15 },
];
const MAX_CARTELLE = 12;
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
const save = (k, v) => store(k).setItem(k, JSON.stringify(v));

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
function speak(text) {
  if (!voiceOn || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'it-IT'; u.rate = 0.95;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function voiceToggleHtml() {
  return `<label style="display:inline-flex;gap:6px;align-items:center;margin:0;color:inherit"><input type="checkbox" id="voice" ${voiceOn ? 'checked' : ''}> Leggi i numeri ad alta voce</label>`;
}
function bindVoice() {
  const v = $('#voice'); if (!v) return;
  v.onchange = () => { voiceOn = v.checked; save('tombola-voice', voiceOn); if (voiceOn) speak('Voce attiva'); };
}

let toastTimer;
function toast(text) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = text; t.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, 5000);
}

/* ---------- pezzi di interfaccia ---------- */
function boardHtml(drawn, { clickable = false, small = false } = {}) {
  const set = new Set(drawn), last = drawn[drawn.length - 1];
  let h = `<div class="board ${clickable ? 'clickable' : ''} ${small ? 'small' : ''}">`;
  for (let i = 1; i <= 90; i++) {
    h += `<div class="n ${set.has(i) ? 'on' : ''} ${i === last ? 'last' : ''}" data-n="${i}">${i}</div>`;
    if (i === 30 || i === 60) h += '<div class="sep"></div>';
  }
  return h + '</div>';
}
function ballHtml(drawn) {
  const last = drawn[drawn.length - 1];
  const prev = drawn.slice(-6, -1).reverse();
  return `<div class="row">
    <div class="ball" id="ball">${last ?? '–'}</div>
    <div>
      <div class="muted">Estratti ${drawn.length} su 90</div>
      <div class="lastfew" style="margin-top:6px">${prev.map(x => `<span>${x}</span>`).join('')}</div>
    </div></div>`;
}
function prizesHtml(prizes) {
  return `<ul class="prizes">${PRIZES.map(p => {
    const w = prizes[p.id];
    const who = w && w.winners.length
      ? w.winners.map(x => `${esc(x.name)} <span class="muted">(cart. ${x.n})</span>`).join('<br>') + `<div class="muted">al ${w.at}° numero</div>`
      : 'ancora nessuno';
    return `<li><span class="pname">${p.label}</span><span class="who ${w && w.winners.length ? '' : 'none'}">${who}</span></li>`;
  }).join('')}</ul>`;
}
function cartellaHtml(c, drawnSet, prizes) {
  const counts = cartellaCounts(c.grid, drawnSet);
  const won = PRIZES.filter(p => prizes[p.id] && prizes[p.id].winners.some(w => w.n === c.n));
  const next = PRIZES.find(p => !(prizes[p.id] && prizes[p.id].winners.length));
  let near = '';
  if (next) {
    const missing = next.id === 'tombola' ? 15 - counts.total : ({ terno: 3, quaterna: 4, cinquina: 5 }[next.id] - counts.maxRow);
    if (missing === 1) near = `<span class="badge near">manca 1 per ${next.label.toLowerCase()}</span>`;
  }
  return `<div class="cartella ${won.length ? 'win' : ''}">
    <div class="head"><span>Cartella <b>n. ${c.n}</b></span><span>${counts.total}/15</span></div>
    <div class="cgrid">${c.grid.flat().map(x => x ? `<div class="c ${drawnSet.has(x) ? 'hit' : ''}">${x}</div>` : '<div class="c empty"></div>').join('')}</div>
    <div class="badges">${won.map(p => `<span class="badge">🏆 ${p.label}</span>`).join('')}${near}</div>
  </div>`;
}
function announceNewPrizes(before, after) {
  for (const p of PRIZES) {
    const a = after[p.id], b = before && before[p.id];
    if (a && a.winners.length && !(b && b.winners.length)) {
      const names = a.winners.map(w => `${w.name} (cartella ${w.n})`).join(', ');
      toast(`🎉 ${p.label.toUpperCase()}! ${names}`);
      speak(`${p.label}! ${a.winners.map(w => w.name).join(' e ')}`);
    }
  }
}

/* ---------- trasporto ---------- */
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
  start();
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
  peer = new Peer(PEER_OPTS);
  peer.on('open', connect);
  peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000); });
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') setStatus('🟠 Organizzatore non raggiungibile, riprovo…');
    else setStatus('🟠 Problema di rete (' + e.type + '), riprovo…');
    retry();
  });
  setInterval(() => {
    if (conn && conn.open) { try { conn.send({ t: 'ping' }); } catch {} }
    if (Date.now() - lastMsg > 30000) { lastMsg = Date.now(); setStatus('🟠 Nessuna risposta, riprovo…'); connect(); }
  }, 10000);
  return { send: msg => { if (conn && conn.open) try { conn.send(msg); } catch {} } };
}

/* ---------- home ---------- */
function renderHome() {
  const saved = load('tombola-host');
  app.innerHTML = `<div class="home">
    <div class="panel">
      <h2>Organizza una partita</h2>
      <p class="muted">Tu hai il tabellone ed estrai i numeri. Ricevi un codice da mandare ai giocatori.</p>
      <div class="row">
        ${saved ? `<button class="primary" id="resume">Riprendi partita ${esc(saved.code)}</button><button id="newgame">Nuova partita</button>`
                : `<button class="primary" id="newgame">Crea partita</button>`}
      </div>
    </div>
    <div class="panel">
      <h2>Partecipa</h2>
      <p class="muted">Inserisci il codice che ti ha dato l'organizzatore, oppure apri direttamente il suo link.</p>
      <div class="row"><input id="code" placeholder="CODICE" maxlength="6" style="text-transform:uppercase;width:140px"><button class="primary" id="join">Entra</button></div>
    </div>
  </div>
  <div class="panel muted">
    <b>Regole:</b> cartelle da 15 numeri (3 righe da 5). Premi in ordine: <b>terno</b> (3 numeri sulla stessa riga),
    <b>quaterna</b> (4), <b>cinquina</b> (riga completa), <b>tombola</b> (tutti i 15 numeri). Le vincite sono controllate
    in automatico: se più cartelle fanno lo stesso premio con lo stesso numero, vincono tutte a pari merito.
  </div>`;
  const extra = (LOCAL ? '&local' : '') + (params.get('server') ? '&server=' + params.get('server') : '');
  const go = q => { location.search = q + extra; };
  const r = $('#resume'); if (r) r.onclick = () => go('?host');
  $('#newgame').onclick = () => {
    if (saved && !confirm('Iniziare una nuova partita? Quella salvata verrà sostituita.')) return;
    save('tombola-host', newHostState()); go('?host');
  };
  $('#join').onclick = () => { const c = $('#code').value.trim().toUpperCase(); if (c) go('?g=' + encodeURIComponent(c)); };
  $('#code').onkeydown = e => { if (e.key === 'Enter') $('#join').click(); };
}

/* ---------- organizzatore ---------- */
function newHostState(code) {
  return { code: code || randomCode(5), seed: randomCode(12), drawn: [], players: {}, cartelle: {}, next: 1 };
}

function renderHost() {
  let S = load('tombola-host');
  if (!S) { S = newHostState(); save('tombola-host', S); }
  const grids = {};
  const gridOf = n => grids[n] || (grids[n] = makeCartella(S.seed, n));
  const lastSeen = {}; // clientId -> ms
  const connOf = {};   // clientId -> transport id
  let prizes = computePrizes();

  function computePrizes() {
    const res = {};
    const list = Object.entries(S.cartelle).map(([n, c]) => ({ n: +n, owner: c.owner, from: c.from, grid: gridOf(+n) }));
    const set = new Set();
    S.drawn.forEach((num, i) => {
      set.add(num);
      for (const p of PRIZES) {
        if (res[p.id]) continue;
        const winners = list.filter(c => i + 1 > c.from && p.test(cartellaCounts(c.grid, set)));
        if (winners.length) res[p.id] = { at: i + 1, winners: winners.map(c => ({ n: c.n, name: (S.players[c.owner] || {}).name || '?' })) };
      }
    });
    return res;
  }
  const over = () => !!prizes.tombola;
  const publicState = () => ({ t: 'state', code: S.code, drawn: S.drawn, prizes, players: Object.keys(S.players).length, over: over() });
  const youMsg = cid => ({ t: 'you', name: S.players[cid].name, cartelle: S.players[cid].cartelle.map(n => ({ n, grid: gridOf(n) })) });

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
      } else if (msg.t === 'ping') {
        tx.send(id, { t: 'pong' });
      }
    },
  });

  function persist() { save('tombola-host', S); }
  function changed(prevPrizes, newNumber) {
    persist(); prizes = computePrizes();
    tx.broadcast(publicState());
    drawMain(newNumber);
    if (newNumber) speak(String(newNumber));
    announceNewPrizes(prevPrizes, prizes);
    drawSide();
  }
  function draw(num) {
    if (over()) return;
    const left = []; for (let i = 1; i <= 90; i++) if (!S.drawn.includes(i)) left.push(i);
    if (!left.length) return;
    if (num == null) num = left[crypto.getRandomValues(new Uint32Array(1))[0] % left.length];
    else if (S.drawn.includes(num)) return;
    const prev = prizes; S.drawn.push(num); changed(prev, num);
  }

  const link = location.origin + location.pathname + '?g=' + S.code + (LOCAL ? '&local' : '') + (params.get('server') ? '&server=' + params.get('server') : '');
  app.innerHTML = `
    <div class="panel row" style="justify-content:space-between">
      <div><div class="muted">Codice partita</div><div class="code">${esc(S.code)}</div></div>
      <div style="flex:1;min-width:240px"><div class="muted">Link da mandare ai giocatori</div><div class="link" id="link">${esc(link)}</div></div>
      <button id="copy">Copia link</button>
    </div>
    <div class="grid2">
      <div>
        <div class="panel" id="main"></div>
      </div>
      <div>
        <div class="panel"><h3>Premi</h3><div id="prizes"></div></div>
        <div class="panel"><h3>Giocatori</h3><div id="players"></div></div>
        <div class="panel"><div class="row">${voiceToggleHtml()}</div>
          <div class="row" style="margin-top:10px"><button id="reset">Nuova partita (stessi giocatori)</button></div></div>
      </div>
    </div>`;
  bindVoice();
  $('#copy').onclick = () => { navigator.clipboard.writeText(link).then(() => toast('Link copiato')); };
  $('#reset').onclick = () => {
    if (!confirm('Ricominciare da zero? I giocatori restano collegati e ricevono cartelle nuove.')) return;
    const prev = S;
    S = newHostState(prev.code); S.players = prev.players;
    for (const g in grids) delete grids[g];
    for (const cid of Object.keys(S.players)) {
      const k = S.players[cid].cartelle.length || 1; S.players[cid].cartelle = []; addCartelle(cid, k);
      if (connOf[cid]) tx.send(connOf[cid], youMsg(cid));
    }
    changed(null, null);
  };

  function drawMain(animate) {
    $('#main').innerHTML = `
      <div class="row" style="justify-content:space-between;margin-bottom:14px">
        ${ballHtml(S.drawn)}
        <div class="row">
          <button class="primary big" id="draw" ${over() || S.drawn.length >= 90 ? 'disabled' : ''}>Estrai</button>
          <button id="undo" ${S.drawn.length ? '' : 'disabled'}>Annulla ultimo</button>
        </div>
      </div>
      ${over() ? '<div class="banner">🎉 Tombola! Partita finita.</div>' : ''}
      ${boardHtml(S.drawn, { clickable: !over() })}
      <p class="muted" style="margin-bottom:0">Usi un sacchetto vero? Clicca il numero uscito sul tabellone invece di premere Estrai.</p>`;
    if (animate) $('#ball').classList.add('pop');
    $('#draw').onclick = () => draw();
    $('#undo').onclick = () => { const prev = prizes; S.drawn.pop(); changed(prev, null); };
    $('#main .board').onclick = e => { const n = e.target.dataset && +e.target.dataset.n; if (n && !over()) draw(n); };
  }
  function drawSide() {
    $('#prizes').innerHTML = prizesHtml(prizes);
    const ps = Object.entries(S.players);
    const now = Date.now();
    $('#players').innerHTML = ps.length
      ? `<ul class="players">${ps.map(([cid, p]) => `<li><span><span class="dot ${now - (lastSeen[cid] || 0) < 30000 ? 'on' : ''}"></span>${esc(p.name)}</span><span class="muted">cart. ${p.cartelle.join(', ')}</span></li>`).join('')}</ul>`
      : '<p class="muted">Nessuno ancora. Manda il link!</p>';
  }
  drawMain(false); drawSide();
  setInterval(drawSide, 10000);
}

/* ---------- giocatore ---------- */
function renderPlayer(code) {
  const key = 'tombola-player-' + code;
  let me = load(key);
  if (!me || !me.name) {
    app.innerHTML = `<div class="panel" style="max-width:460px;margin:20px auto">
      <h2>Partita ${esc(code)}</h2>
      <label for="name">Il tuo nome</label><input id="name" maxlength="24" style="width:100%" autocomplete="nickname">
      <label for="want" style="margin-top:12px">Quante cartelle vuoi?</label>
      <select id="want">${[1, 2, 3, 4, 5, 6].map(i => `<option>${i}</option>`).join('')}</select>
      <div style="margin-top:16px"><button class="primary" id="enter">Entra in partita</button></div>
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

  let cartelle = [], state = null;
  app.innerHTML = `
    <div id="pbanner"></div>
    <div class="grid2">
      <div>
        <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:12px">
          <h2 style="margin:0">Ciao ${esc(me.name)}</h2>
          <button id="more">+ Aggiungi cartella</button></div><div id="ballp"></div></div>
        <div class="cartelle" id="cartelle"><p class="muted">In attesa delle cartelle dall'organizzatore…</p></div>
      </div>
      <div>
        <div class="panel"><h3>Premi</h3><div id="prizes"></div></div>
        <div class="panel"><h3>Tabellone</h3><div id="board"></div>
          <div class="row" style="margin-top:10px">${voiceToggleHtml()}</div></div>
      </div>
    </div>`;
  bindVoice();
  const hello = () => tx.send({ t: 'hello', cid: me.cid, name: me.name, want: me.want });
  const tx = playerTransport(code, {
    onOpen: hello,
    onMsg: msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hostup') hello();
      else if (msg.t === 'you') { cartelle = msg.cartelle || []; me.want = cartelle.length; save(key, me); render(false); }
      else if (msg.t === 'state') {
        const prev = state; state = msg;
        const fresh = prev && msg.drawn.length > prev.drawn.length ? msg.drawn[msg.drawn.length - 1] : null;
        render(!!fresh);
        if (fresh) speak(String(fresh));
        if (prev) announceNewPrizes(prev.prizes, msg.prizes);
      }
    },
  });
  $('#more').onclick = () => tx.send({ t: 'more', cid: me.cid });

  function render(animate) {
    const drawn = state ? state.drawn : [];
    const prizes = state ? state.prizes : {};
    const set = new Set(drawn);
    if (cartelle.length) $('#cartelle').innerHTML = cartelle.map(c => cartellaHtml(c, set, prizes)).join('');
    $('#ballp').innerHTML = ballHtml(drawn) + (state ? `<div class="muted" style="margin-top:8px">${state.players} giocatori in partita</div>` : '');
    if (animate) $('#ball').classList.add('pop');
    $('#prizes').innerHTML = prizesHtml(prizes);
    $('#board').innerHTML = boardHtml(drawn, { small: true });
    const mine = PRIZES.filter(p => prizes[p.id] && prizes[p.id].winners.some(w => cartelle.some(c => c.n === w.n)));
    $('#pbanner').innerHTML = state && state.over ? `<div class="banner">Partita finita!${mine.length ? ' Hai vinto: ' + mine.map(p => p.label.toLowerCase()).join(', ') + ' 🎉' : ''}</div>`
      : mine.length ? `<div class="banner">Hai vinto: ${mine.map(p => p.label.toLowerCase()).join(', ')} 🎉</div>` : '';
    $('#more').disabled = cartelle.length >= MAX_CARTELLE;
  }
  render(false);
}

/* ---------- avvio ---------- */
if (params.has('host')) renderHost();
else if (params.get('g')) renderPlayer(params.get('g').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
else renderHome();
})();
