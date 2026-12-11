// Pit board (/tv): big numbers on a tablet the manager shows to the driver.
// Made for touch: tap the screen to show or hide the tab dock, swipe left / right to change board,
// settings (kart, session, theme) live behind the ⚙ button so the boards keep the whole screen.
// URL parameters (optional; the last choices are also remembered on the tablet):
//   view    overview | position | lastlap | pace | ahead | behind | stint | race | pitexit
//   kart    our kart number (default: the one set in Race strategy)
//   session Speedhive session id (default: the one last opened on the live timing page)
//   theme   day | night | auto (auto = night from 18:00 to 06:00)
// Keyboard (laptop): 1–9 pick a board, ← → previous / next, N day / night, F full screen, Space shows the dock.
(() => {
  const VIEWS = [
    ['overview', 'Overview', 'Overview'], ['position', 'Position', 'Pos'], ['lastlap', 'Last lap', 'Lap'], ['pace', 'Pace', 'Pace'],
    ['ahead', 'Gap ahead', 'Ahead'], ['behind', 'Gap behind', 'Behind'], ['stint', 'Stint', 'Stint'], ['race', 'Race time', 'Race'],
    ['pitexit', 'Pit exit', 'Exit'],
  ];
  const TITLES = Object.fromEntries(VIEWS.map(([v, t]) => [v, t]));
  const DOCK_MS = 8000; // the dock hides itself after this long untouched
  const q = new URLSearchParams(location.search);
  const st = {
    view: TITLES[q.get('view')] ? q.get('view') : (TITLES[localGet('tv.view')] ? localGet('tv.view') : 'overview'),
    our: q.get('kart') || localGet('lt.ourKart') || null,
    id: q.get('session') || localGet('lt.session') || null,
    theme: ['day', 'night', 'auto'].includes(q.get('theme')) ? q.get('theme') : localGet('tv.theme') || 'auto',
    sessions: [], data: null, model: null, strategy: null, skews: [], slots: new Map(),
  };

  // ---------- data ----------
  async function loadSessions() {
    st.sessions = await api('/api/sessions').catch(() => []);
    if (!st.sessions.find((s) => s.id === st.id)) st.id = (st.sessions.find((s) => s.status === 'live') || st.sessions[0])?.id || null;
    $('#tvSessionRow').hidden = st.sessions.length < 2;
    $('#tvSession').innerHTML = st.sessions.map((s) => `<option value="${esc(s.id)}"${s.id === st.id ? ' selected' : ''}>${esc(s.meta?.title || s.id)}</option>`).join('');
    await loadData(true);
  }
  async function loadData(force) {
    if (!st.id) { st.data = null; return render(); }
    const v = !force && st.data && st.data.id === st.id ? `?v=${st.data.version}` : '';
    const d = await api(`/api/sessions/${encodeURIComponent(st.id)}${v}`).catch(() => null);
    if (!d) return;
    st.data = d;
    st.model = buildModel(d);
    if (d.updatedAt) { st.skews.push(Date.now() - Date.parse(d.updatedAt)); if (st.skews.length > 30) st.skews.shift(); }
    render();
  }
  async function loadStrategy() {
    st.strategy = await api('/api/strategy').catch(() => null);
    render();
  }
  function connectStream() {
    const es = new EventSource('/api/stream');
    es.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === st.id && (!st.data || m.version !== st.data.version)) loadData(); };
    es.addEventListener('strategy', loadStrategy);
    es.addEventListener('pitexit', loadPitExit);
    es.onopen = loadPitExit; // catch up on a countdown started while we were disconnected
    es.onerror = () => { es.close(); setTimeout(connectStream, 3000); };
  }
  // The server's clock, so positions line up with Speedhive's crossing times.
  function clockNow() {
    const d = st.data;
    if (!d) return Date.now();
    if (d.status !== 'live' && d.status !== 'starting') return Date.parse(d.updatedAt) || Date.now();
    return Date.now() - (st.skews.length ? Math.min(...st.skews) : 0);
  }

  // ---------- theme ----------
  function applyTheme() {
    const h = new Date().getHours();
    const night = st.theme === 'night' || (st.theme === 'auto' && (h >= 18 || h < 6));
    document.documentElement.dataset.theme = night ? 'night' : 'light';
    document.querySelector('meta[name="theme-color"]').content = night ? '#050505' : '#f4f4f2';
    document.querySelectorAll('#tvTheme button').forEach((b) => b.classList.toggle('active', b.dataset.theme === st.theme));
  }

  function syncUrl() {
    const p = new URLSearchParams({ view: st.view });
    if (st.our) p.set('kart', st.our);
    if (st.id) p.set('session', st.id);
    if (st.theme !== 'auto') p.set('theme', st.theme);
    history.replaceState(null, '', `/tv?${p}`);
    document.title = `${TITLES[st.view]} · Pit board`;
  }

  // ---------- dock (tab bar) ----------
  // Built once: the buttons are never replaced under a finger, so every tap lands.
  $('#tvViews').innerHTML = VIEWS.map(([v, t, short]) => `<button type="button" class="dock-btn" data-view="${v}" aria-label="${t}">${short}</button>`).join('');
  function markTab() { document.querySelectorAll('#tvViews button').forEach((b) => b.classList.toggle('active', b.dataset.view === st.view)); }
  let dockTimer;
  function showDock(on) {
    document.body.classList.toggle('dock-open', on);
    clearTimeout(dockTimer);
    if (on && $('#tvSheet').hidden) dockTimer = setTimeout(() => showDock(false), DOCK_MS);
  }
  let toastTimer;
  function toast(text) {
    const t = $('#tvToast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1200);
  }

  // ---------- pit exit countdown ----------
  // The manager starts it (1, 2 or 3 minutes) and shows the board to the driver:
  // plain countdown, the whole screen orange from 10 s, green from 3 s, then white at zero
  // until someone taps Reset.
  const PX_ORANGE_MS = 10000, PX_GREEN_MS = 3000;
  const PX_DONE_MAX_MS = 10 * 60000; // safety net: a forgotten white screen clears itself after this
  const px = {
    timer: null,     // { id, endsAt (this tablet's clock), durationMs, local: started here, synced }
    offset: 0,       // server clock minus this tablet's clock
    prevView: null,  // board to return to when a countdown started elsewhere ends
    confirmUntil: 0, // Cancel needs a second tap before this time
    wake: null,
  };
  const pxRemaining = () => (px.timer ? px.timer.endsAt - Date.now() : null);
  function pxPhase() {
    const r = pxRemaining();
    if (r == null) return 'idle';
    return r > PX_ORANGE_MS ? 'count' : r > PX_GREEN_MS ? 'ready' : r > 0 ? 'go' : 'done';
  }
  function pxSet(timer) {
    const was = px.timer;
    px.timer = timer;
    px.confirmUntil = 0;
    if (timer && (!was || was.id !== timer.id) && st.view !== 'pitexit') { px.prevView = st.view; setView('pitexit'); }
    if (!timer && px.prevView) { const v = px.prevView; px.prevView = null; if (st.view === 'pitexit') setView(v); }
    keepAwake(!!timer);
    render();
  }
  async function pxStart(min) {
    const id = Math.random().toString(36).slice(2, 10);
    const durationMs = min * 60000;
    px.prevView = null; // started on this board: stay here afterwards
    pxSet({ id, endsAt: Date.now() + durationMs, durationMs, local: true, synced: false });
    try {
      const t0 = Date.now();
      const r = await api('/api/pitexit', { method: 'PUT', body: JSON.stringify({ id, durationMs }) });
      px.offset = r.now - (t0 + Date.now()) / 2;
      if (px.timer && px.timer.id === id) { px.timer.synced = true; render(); }
    } catch { /* no connection: the countdown still runs on this tablet */ }
  }
  function pxCancel() {
    const id = px.timer && px.timer.id;
    pxSet(null);
    if (id) api(`/api/pitexit?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }
  async function loadPitExit() {
    let r;
    try {
      const t0 = Date.now();
      r = await api('/api/pitexit');
      px.offset = r.now - (t0 + Date.now()) / 2;
    } catch { return; }
    const t = r.timer;
    if (!t) {
      // Keep a countdown started here that never reached the server (no connection at the time).
      if (px.timer && !(px.timer.local && !px.timer.synced)) pxSet(null);
      return;
    }
    if (px.timer && px.timer.id === t.id) {
      if (!px.timer.local) px.timer.endsAt = t.endsAt - px.offset; // the tablet that started it keeps its own clock
      return;
    }
    pxSet({ id: t.id, endsAt: t.endsAt - px.offset, durationMs: t.durationMs, local: false, synced: true });
  }
  async function keepAwake(on) {
    try {
      if (on && !px.wake && navigator.wakeLock) { px.wake = await navigator.wakeLock.request('screen'); px.wake.addEventListener('release', () => { px.wake = null; }); }
      if (!on && px.wake) { await px.wake.release(); px.wake = null; }
    } catch { /* not supported, or the tablet refused */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && px.timer) keepAwake(true); });

  function renderPitExit(main) {
    const phase = pxPhase();
    document.body.dataset.px = st.view === 'pitexit' ? phase : '';
    if (st.view !== 'pitexit') return;
    const r = pxRemaining();
    const confirming = Date.now() < px.confirmUntil;
    const offline = px.timer && px.timer.local && !px.timer.synced;
    const key = `${phase}|${confirming}|${offline}`;
    if (main.dataset.pxKey !== key || !main.querySelector('.px')) {
      main.dataset.pxKey = key;
      main.className = 'tv-main v-pitexit';
      if (phase === 'idle') {
        main.innerHTML = `<div class="px px-idle">
          <div class="sf-label"><span>Pit exit</span></div>
          <div class="px-starts">${[1, 2, 3].map((n) => `<button type="button" class="px-start" data-min="${n}"><b>${n}</b><span>min</span></button>`).join('')}</div>
          <div class="sf-sub">Orange at 10 s · green at 3 s · white at 0</div>
        </div>`;
        PV.fitText(main.querySelector('.sf-label'), 0.92, 0.78);
        return;
      }
      if (phase === 'done') {
        main.innerHTML = `<div class="px px-done"><button type="button" class="px-reset">Reset</button></div>`;
        return;
      }
      const label = { count: 'Pit exit in', ready: 'Get ready', go: 'Go' }[phase];
      const btn = confirming ? 'Tap again to cancel' : 'Cancel';
      main.innerHTML = `<div class="px px-run">
        <div class="sf-label"><span>${label}</span></div>
        <div class="sf-value"><span></span></div>
        <div class="px-foot">
          <span class="px-note">${offline ? 'Only on this tablet (no connection)' : ''}</span>
          <button type="button" class="px-cancel${confirming ? ' confirm' : ''}">${btn}</button>
        </div>
      </div>`;
      PV.fitText(main.querySelector('.sf-label'), 0.92, 0.78);
    }
    if (phase === 'idle' || phase === 'done') return;
    const secs = Math.max(0, Math.ceil(r / 1000));
    const text = phase === 'count' ? PV.mmss(secs * 1000) : String(secs);
    const box = main.querySelector('.sf-value'), span = box.firstChild;
    if (span.textContent !== text) { span.textContent = text; PV.fitText(box, 0.96, 0.98); }
  }
  // Ticks fast enough that the colour changes land on the second.
  setInterval(() => {
    if (px.timer && pxRemaining() < -PX_DONE_MAX_MS) return pxSet(null);
    if (st.view === 'pitexit') renderPitExit($('#tvMain'));
  }, 100);
  $('#tvMain').addEventListener('click', (e) => {
    const s = e.target.closest('.px-start');
    if (s) return pxStart(+s.dataset.min);
    if (e.target.closest('.px-reset')) return pxCancel(); // the countdown is over: one tap is enough
    if (!e.target.closest('.px-cancel')) return;
    if (Date.now() < px.confirmUntil) return pxCancel();
    px.confirmUntil = Date.now() + 3000; // a stray tap by the driver must not stop the countdown
    renderPitExit($('#tvMain'));
  });

  // ---------- render ----------
  function render() {
    applyTheme();
    markTab();
    syncUrl();
    const main = $('#tvMain');
    renderPitExit(main); // also clears the full-screen colour on other boards
    if (st.view === 'pitexit') return;
    delete main.dataset.pxKey;
    if (!st.data || !st.model) {
      main.innerHTML = `<div class="tv-empty">${st.id ? 'Loading…' : 'No live timing session yet. Start one on the <a href="/timing.html">live timing page</a>.'}</div>`;
      return;
    }
    const teamNo = String(st.strategy?.state?.cfg?.teamNo || '').trim();
    if (!st.our && teamNo && st.model.byNo[teamNo]) st.our = teamNo;
    const kartSel = $('#tvKart');
    const html = `<option value="">Pick…</option>` + [...st.model.comps].sort((a, b) => (+a.no || 0) - (+b.no || 0))
      .map((c) => `<option value="${esc(c.no)}"${c.no === st.our ? ' selected' : ''}>#${esc(c.no)} ${esc(c.team)}</option>`).join('');
    if (kartSel.dataset.html !== html) { kartSel.innerHTML = html; kartSel.dataset.html = html; }

    const m = PV.build({ data: st.data, model: st.model, our: st.our, strategy: st.strategy, now: clockNow(), slots: st.slots });
    main.className = `tv-main v-${st.view}`;
    if (!st.our) {
      main.innerHTML = `<div class="tv-empty">Pick our kart: tap ⚙ in the bar at the bottom.</div>`;
      return;
    }
    if (st.view === 'overview') PV.overview(main, m, clockNow);
    else PV.statView(main, m, st.view);
  }

  // Times tick every second (the pit exit board has its own faster tick).
  setInterval(() => { if (st.data && st.model && st.view !== 'pitexit') render(); }, 1000);
  setInterval(applyTheme, 60000);

  // ---------- controls ----------
  function setView(v, announce) {
    if (v === st.view) return;
    st.view = v; localSet('tv.view', v);
    render();
    if (announce) { const i = VIEWS.findIndex(([x]) => x === v); toast(`${TITLES[v]}  ·  ${i + 1}/${VIEWS.length}`); }
  }
  function move(d) { const i = VIEWS.findIndex(([v]) => v === st.view); setView(VIEWS[(i + d + VIEWS.length) % VIEWS.length][0], true); }

  $('#tvViews').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]'); if (!b) return;
    setView(b.dataset.view); showDock(true);
  });
  $('#tvDock').addEventListener('pointerdown', () => showDock(true)); // keep it up while being used

  // On the board itself: a tap shows or hides the dock, a sideways swipe changes board.
  let down = null;
  const main = $('#tvMain');
  main.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  main.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, quick = Date.now() - down.t < 600;
    down = null;
    if (e.target.closest('a, select, button')) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) move(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 15 && Math.abs(dy) < 15 && quick) showDock(!document.body.classList.contains('dock-open'));
  });
  main.addEventListener('pointercancel', () => { down = null; });

  // settings sheet
  const openSheet = (on) => { $('#tvSheet').hidden = !on; showDock(!on ? false : true); };
  $('#tvGear').addEventListener('click', () => openSheet(true));
  $('#tvSheetClose').addEventListener('click', () => openSheet(false));
  $('#tvSheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) openSheet(false); });
  $('#tvKart').addEventListener('change', (e) => { st.our = e.target.value || null; localSet('lt.ourKart', st.our || ''); render(); });
  $('#tvSession').addEventListener('change', (e) => { st.id = e.target.value; localSet('lt.session', st.id); st.data = null; loadData(true); });
  $('#tvTheme').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-theme]'); if (!b) return;
    st.theme = b.dataset.theme; localSet('tv.theme', st.theme); render();
  });
  const canFull = !!document.documentElement.requestFullscreen;
  $('#tvFull').hidden = !canFull; // iPad Safari: Add to Home Screen instead (see the tip on the sheet)
  const toggleFull = () => canFull && (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $('#tvFull').addEventListener('click', () => { toggleFull(); openSheet(false); });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    if (/^[1-9]$/.test(e.key) && VIEWS[+e.key - 1]) setView(VIEWS[+e.key - 1][0], true);
    else if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (e.key === ' ') { e.preventDefault(); showDock(!document.body.classList.contains('dock-open')); }
    else if (e.key === 'Escape') openSheet(false);
    else if (e.key === 'n' || e.key === 'N') {
      st.theme = document.documentElement.dataset.theme === 'night' ? 'day' : 'night'; localSet('tv.theme', st.theme); render();
    } else if (e.key === 'f' || e.key === 'F') toggleFull();
  });

  let rt;
  const refit = () => { delete $('#tvMain').dataset.pxKey; render(); }; // rebuild so text is re-sized
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(refit, 150); });
  document.addEventListener('fullscreenchange', () => setTimeout(refit, 150));

  applyTheme();
  showDock(true); // shown on first open so it's clear where the boards are
  loadSessions().then(connectStream);
  loadStrategy();
  loadPitExit();
  setInterval(() => loadData(), 5000); // safety net if the event stream drops
  setInterval(loadStrategy, 30000);
})();
