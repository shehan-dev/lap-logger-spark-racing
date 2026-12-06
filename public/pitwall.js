// Pit wall section of the live timing page. The views themselves are in views.js (shared with /tv).
// app.js calls PW.render() after every render.
// Pit lane time, entry to exit: 4 min plus a little, since a stop is never exactly 4:00.
const PIT_LANE_MS = (4 * 60 + 2) * 1000;
(() => {
  const PW = (window.PW = {});
  const st = {
    view: localGet('lt.view') || 'pitwall',
    our: localGet('lt.ourKart') || null,
    strategy: null,
    skews: [],
    lastVer: null,
    gapWin: +(localGet('lt.gapWin') ?? 180),
    gapAdj: localGet('lt.gapAdj') !== '0',
    tlWin: localGet('lt.tlWin') || 'sofar',
    slots: new Map(),
    pitMs: parsePitTime(localGet('lt.pitTime')) || PIT_LANE_MS,
    pexLap: null,
  };

  // "4:02", "3:45" or "4" (minutes) -> ms; null if it can't be read.
  function parsePitTime(v) {
    const t = String(v || '').trim();
    let mm = t.match(/^(\d+):(\d{1,2})$/);
    if (mm) return (+mm[1] * 60 + +mm[2]) * 1000;
    mm = t.match(/^\d+(\.\d+)?$/);
    return mm ? Math.round(+t * 60000) : null;
  }

  // The server's clock, so "now" on the ring matches the crossing times from Speedhive.
  function clockNow() {
    const d = app.data;
    if (d.status !== 'live' && d.status !== 'starting') return Date.parse(d.updatedAt) || Date.now();
    return Date.now() - (st.skews.length ? Math.min(...st.skews) : 0);
  }

  function tvLink(view) {
    const q = new URLSearchParams({ view });
    if (app.id) q.set('session', app.id);
    if (st.our) q.set('kart', st.our);
    return `/tv?${q}`;
  }

  function applyView() {
    $('#pitwallView').hidden = st.view !== 'pitwall';
    $('#timingView').hidden = st.view !== 'timing';
    document.querySelectorAll('#viewTabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === st.view));
    document.querySelectorAll('a[data-tv]').forEach((a) => (a.href = tvLink(a.dataset.tv)));
  }

  // The ring animates itself (views.js); the neighbour list is refreshed every second.
  function renderNeighbours() {
    if (!app.data || !app.model || st.view !== 'pitwall') return;
    const m = PV.build({ data: app.data, model: app.model, our: st.our, strategy: st.strategy, now: clockNow(), slots: st.slots });
    $('#pwNeighbours').innerHTML = PV.neighbours(m);
  }

  PW.render = function () {
    if (!app.data || !app.model) return;
    if (st.lastVer !== app.data.version) {
      st.lastVer = app.data.version;
      if (app.data.updatedAt) { st.skews.push(Date.now() - Date.parse(app.data.updatedAt)); if (st.skews.length > 30) st.skews.shift(); }
    }
    const teamNo = String(st.strategy?.state?.cfg?.teamNo || '').trim();
    if (!st.our && teamNo && app.model.byNo[teamNo]) st.our = teamNo;
    applyView();
    document.querySelectorAll('#standings tr[data-no]').forEach((tr) => tr.classList.toggle('ours', tr.dataset.no === st.our));
    if (st.view !== 'pitwall') return;
    const m = (PV.build({ data: app.data, model: app.model, our: st.our, strategy: st.strategy, now: clockNow(), slots: st.slots }));

    const sel = $('#pwOur');
    const opts = [...app.model.comps].sort((a, b) => (+a.no || 0) - (+b.no || 0));
    const html = `<option value="">Pick our kart…</option>` + opts.map((c) => `<option value="${esc(c.no)}"${c.no === st.our ? ' selected' : ''}>#${esc(c.no)} ${esc(c.team)}</option>`).join('');
    if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
    $('#pwNote').textContent = `Pit-adjusted gaps add ${fmtGap(m.R.pitLoss)} per extra stop (the field's median pit-stop loss so far).`;

    PV.kpis($('#pwKpis'), m);
    PV.rivals($('#pwRivals'), m);
    PV.pitExit($('#pwPitExit'), m, { pitMs: st.pitMs, selLap: st.pexLap });
    PV.ring($('#pwRing'), m, { size: 360, key: 'pitwall', clock: clockNow });
    $('#pwNeighbours').innerHTML = PV.neighbours(m);
    PV.gapChart($('#pwGapChart'), m, { win: st.gapWin, adj: st.gapAdj });
    PV.alerts($('#pwAlerts'), m);
    PV.timeline($('#pwTimeline'), m, { full: st.tlWin === 'full' });
    PV.drivers($('#pwDrivers'), m);
    PV.conditions($('#pwFieldChart'), $('#pwDeltaChart'), m);
  };

  setInterval(renderNeighbours, 1000);

  async function loadStrategy() {
    try { st.strategy = await api('/api/strategy'); } catch { st.strategy = null; }
    PW.render();
  }

  // ---------- events ----------
  $('#viewTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]'); if (!b) return;
    st.view = b.dataset.view; localSet('lt.view', st.view);
    render();
  });
  $('#pwOur').addEventListener('change', (e) => { st.our = e.target.value || null; localSet('lt.ourKart', st.our || ''); render(); });
  $('#pwGapWin').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-win]'); if (!b) return;
    st.gapWin = +b.dataset.win; localSet('lt.gapWin', String(st.gapWin));
    document.querySelectorAll('#pwGapWin button').forEach((x) => x.classList.toggle('active', x === b));
    PW.render();
  });
  document.querySelectorAll('#pwGapWin button').forEach((x) => x.classList.toggle('active', +x.dataset.win === st.gapWin));
  $('#pwGapAdj').checked = st.gapAdj;
  $('#pwGapAdj').addEventListener('change', (e) => { st.gapAdj = e.target.checked; localSet('lt.gapAdj', st.gapAdj ? '1' : '0'); PW.render(); });
  $('#pwTlWin').value = st.tlWin;
  $('#pwTlWin').addEventListener('change', (e) => { st.tlWin = e.target.value; localSet('lt.tlWin', st.tlWin); PW.render(); });
  const pt = $('#pwPitTime');
  pt.value = PV.mmss(st.pitMs);
  pt.addEventListener('change', () => {
    const v = parsePitTime(pt.value);
    if (v && v >= 30000 && v <= 20 * 60000) { st.pitMs = v; localSet('lt.pitTime', PV.mmss(v)); }
    pt.value = PV.mmss(st.pitMs);
    PW.render();
  });
  $('#pwPitExit').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-lap]'); if (!tr) return;
    st.pexLap = +tr.dataset.lap; PW.render();
  });
  $('#pwRivals').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-no]'); if (!tr) return;
    app.drawerNo = tr.dataset.no; renderDrawer();
  });
  addEventListener('resize', () => PW.render());
  setInterval(loadStrategy, 30000);
  loadStrategy();
  applyView();
})();
