document.getElementById('wipe').onclick = () => {
  let n = 0;
  for (const st of [localStorage, sessionStorage]) {
    for (const k of Object.keys(st)) if (k.startsWith('tombola-')) { st.removeItem(k); n++; }
  }
  document.getElementById('wiped').textContent = n ? 'Fatto: dati cancellati.' : 'Non c\'era nulla da cancellare.';
};
