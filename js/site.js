// Front page: floor switches and the picture viewer.
(() => {
  const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
  const NAME = { L0: 'ground floor', L1: 'first floor', L2: 'second floor' }, state = { l: 'L0', w: 'half', f: '1' };
  const file = (h, s) => `views/floors/${s.l}_${h}_${s.w}_${s.f}.webp?v=20261223c`;
  function draw() {
    for (const h of ['6A', '6B']) {
      const img = $('#pic' + h);
      img.src = file(h, state);
      img.alt = `${h} ${NAME[state.l]}, walls at ${state.w} height, ${state.f === '1' ? 'furnished' : 'empty'}`;
      $('#rooms' + h).replaceChildren(...ROOMS[h][state.l].map(([n, a]) => {
        const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = n; dd.textContent = a + ' sqm'; row.append(dt, dd); return row;
      }));
    }
    $$('.fn').forEach((e) => { e.textContent = NAME[state.l]; });
    $$('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(state[b.dataset.k] === b.dataset.v)));
    $('#walk').href = 'model.html#interior-6A-' + state.l;
  }
  $$('.seg button').forEach((b) => { b.onclick = () => { state[b.dataset.k] = b.dataset.v; draw(); }; });

  const dlg = $('#viewer'), big = dlg.querySelector('img');
  let at = 0;
  function show(i) {
    at = (i + PICS.length) % PICS.length;
    const [name, label, go] = PICS[at];
    big.src = `views/${name}.jpg`; big.alt = label;
    dlg.querySelector('p').textContent = `${label} (${at + 1} of ${PICS.length})`;
    dlg.querySelector('a').href = 'model.html#' + go;
    if (!dlg.open) dlg.showModal();
  }
  $$('.pic').forEach((b) => { b.onclick = () => show(+b.dataset.i); });
  dlg.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => (b.dataset.d === '0' ? dlg.close() : show(at + +b.dataset.d)); });
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  dlg.onkeydown = (e) => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); };
})();
