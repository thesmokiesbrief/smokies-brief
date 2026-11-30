/* The owner map: dot map of owners' home ZIP codes, and the "how far is your cabin" ZIP box.
   Data: /owners/data/map.json (counts per ZIP, no names), /owners/data/states.json (outlines),
   /owners/data/zip/<first digit>.json (ZIP centers for the lookup: [lat, lon, metro, state]). No tracking. */
(function () {
  'use strict';
  const d3 = window.d3;
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const fmt = n => Number(n).toLocaleString('en-US');
  const rnd = n => { n = Number(n); const step = n >= 10000 ? 1000 : n >= 1000 ? 100 : n >= 100 ? 10 : 1; return n >= 100 ? fmt(Math.floor(n / step) * step) + '+' : fmt(n); };
  const PF = [-83.5543, 35.7884];
  const R = 3958.8, rad = Math.PI / 180;
  const hav = (la, lo) => { const a = Math.sin((PF[1] - la) * rad / 2) ** 2 + Math.cos(la * rad) * Math.cos(PF[1] * rad) * Math.sin((PF[0] - lo) * rad / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(a)); };
  const hours = mi => { const h = mi * 1.15 / 65; return h < 1.5 ? 'about an hour' : 'about ' + Math.round(h) + ' hours'; };
  const NO_DRIVE = ['HI', 'AK', 'PR', 'GU', 'VI', 'AS', 'MP'];
  const metroShort = t => t.startsWith('Outside') ? '' : t.split(',')[0].split('-')[0].split('/')[0].trim();
  let dataP = null;
  const data = () => dataP || (dataP = Promise.all([fetch('/owners/data/map.json').then(r => r.json()), fetch('/owners/data/states.json').then(r => r.json())]).then(([M, G]) => {
    M.byZip = new Map(M.zips.map(z => [z[0], z]));
    M.zips.forEach(z => { z.mi = hav(z[1], z[2]); });
    return { M, G };
  }));
  const zipCache = {};
  async function lookup(z) {
    const k = z[0];
    if (!zipCache[k]) zipCache[k] = fetch('/owners/data/zip/' + k + '.json').then(r => { if (!r.ok) throw new Error('zip'); return r.json(); });
    return (await zipCache[k])[z] || null;
  }
  window.SBZipLookup = lookup;
  const maps = [];

  /* ---------- map ---------- */
  function initMap(box) {
    const fig = box.closest('figure');
    const cv = box.querySelector('canvas'), ctx = cv.getContext('2d'), tip = box.querySelector('.om-tip'), note = fig.querySelector('.om-note');
    const [ftype, fval] = (box.dataset.filter || '').split(':');
    let mode = 'all', W = 0, H = 0, pts = [], proj = null, del = null, mine = null, D = null;
    const inFilter = z => !ftype ? true : ftype === 'state' ? stateOf(z) === fval : String(z[7]) === fval;
    const stateOf = z => z[8];
    function draw() {
      if (!D) return;
      const r = box.getBoundingClientRect(); W = Math.max(280, r.width); H = Math.max(200, r.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { M, G } = D;
      const pad = Math.max(12, W * 0.03);
      let fitTo;
      const sel = M.zips.filter(inFilter);
      if (!ftype) fitTo = { type: 'FeatureCollection', features: G.features.filter(f => !['AK', 'HI', 'PR'].includes(f.properties.abbr)) };
      else if (ftype === 'state') fitTo = { type: 'FeatureCollection', features: [...G.features.filter(f => f.properties.abbr === fval), { type: 'Feature', geometry: { type: 'Point', coordinates: PF } }] };
      else fitTo = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: [...sel.map(z => [z[2], z[1]]), PF] } };
      proj = d3.geoAlbersUsa().fitExtent([[pad, pad], [W - pad, H - pad]], fitTo);
      const gp = d3.geoPath(proj, ctx);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#2B4436'; ctx.strokeStyle = 'rgba(244,239,230,.14)'; ctx.lineWidth = .7;
      for (const f of G.features) { ctx.beginPath(); gp(f); ctx.fill(); ctx.stroke(); }
      if (ftype === 'state') { const f = G.features.find(f => f.properties.abbr === fval); if (f) { ctx.fillStyle = '#35523F'; ctx.beginPath(); gp(f); ctx.fill(); ctx.strokeStyle = 'rgba(242,201,168,.5)'; ctx.lineWidth = 1.2; ctx.stroke(); } }
      const P1 = proj(PF);
      const maxC = Math.max(1, ...sel.map(z => mode === 'cab' ? z[4] : z[3]));
      const k = ftype ? Math.min(3, (W / 900) * 15 / Math.sqrt(maxC)) : Math.max(.5, W / 1100);
      pts = [];
      for (const z of M.zips) { const p = proj([z[2], z[1]]); if (!p) continue; const c = mode === 'cab' ? z[4] : z[3]; if (!c) continue; pts.push({ z, x: p[0], y: p[1], c, on: inFilter(z) }); }
      // arcs from the biggest ZIPs
      if (P1) {
        const top = pts.filter(p => p.on).sort((a, b) => b.c - a.c).slice(0, ftype ? 40 : 140);
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(242,170,120,.16)';
        for (const p of top) { const mx = (p.x + P1[0]) / 2, my = (p.y + P1[1]) / 2, dx = P1[0] - p.x, dy = P1[1] - p.y, L = Math.hypot(dx, dy) || 1; let nx = -dy / L, ny = dx / L; if (ny > 0) { nx = -nx; ny = -ny; } const kk = Math.min(.3, 30 / L + .15); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(mx + nx * L * kk, my + ny * L * kk, P1[0], P1[1]); ctx.stroke(); }
      }
      for (const p of pts) { if (p.on) continue; ctx.fillStyle = 'rgba(244,239,230,.13)'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(.8, Math.sqrt(p.c) * k * .6), 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(232,128,74,.78)'; ctx.strokeStyle = 'rgba(31,51,41,.6)'; ctx.lineWidth = .5;
      for (const p of pts) { if (!p.on) continue; p.r = Math.max(1.2, Math.sqrt(p.c) * k); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.stroke(); }
      if (P1) {
        ctx.fillStyle = '#F4EFE6'; ctx.beginPath(); ctx.arc(P1[0], P1[1], 5, 0, 7); ctx.fill(); ctx.strokeStyle = '#B9572B'; ctx.lineWidth = 2; ctx.stroke();
        ctx.font = '600 12px Satoshi, Arial, sans-serif'; ctx.fillStyle = '#F4EFE6'; ctx.textAlign = P1[0] > W - 120 ? 'right' : 'left';
        ctx.fillText('The Smokies', P1[0] + (ctx.textAlign === 'right' ? -10 : 10), P1[1] + 4);
      }
      if (mine && mine.p && P1) {
        ctx.strokeStyle = '#F2C9A8'; ctx.lineWidth = 2.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(mine.p[0], mine.p[1]); const mx = (mine.p[0] + P1[0]) / 2, my = Math.min(mine.p[1], P1[1]) - Math.abs(mine.p[0] - P1[0]) * .18; ctx.quadraticCurveTo(mx, my, P1[0], P1[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#F2C9A8'; ctx.beginPath(); ctx.arc(mine.p[0], mine.p[1], 6, 0, 7); ctx.fill();
      }
      const on = pts.filter(p => p.on); del = d3.Delaunay.from(on, p => p.x, p => p.y); del.pts = on;
      const tot = on.reduce((a, p) => a + p.c, 0);
      note.textContent = rnd(tot) + (mode === 'cab' ? ' likely rental cabin owner addresses' : ' out-of-state owner addresses') + ' · ' + rnd(on.length) + ' home ZIP codes';
    }
    const live = document.createElement('p'); live.className = 'sr'; live.setAttribute('aria-live', 'polite'); box.after(live);
    function tipFor(p) {
      const M = D.M, m = p.z[7] >= 0 ? metroShort(M.metros[p.z[7]][0]) : '';
      const txt = `ZIP ${p.z[0]}${m ? ', ' + m : ''}: ${fmt(p.z[3])} out-of-state owner address${p.z[3] === 1 ? '' : 'es'}${p.z[4] ? `, ${fmt(p.z[4])} tied to a likely rental cabin` : ''}. ${fmt(Math.round(p.z.mi))} miles to Pigeon Forge.`;
      tip.innerHTML = `<b>ZIP ${p.z[0]}</b>${m ? ' · ' + m : ''}<br>${fmt(p.z[3])} owner address${p.z[3] === 1 ? '' : 'es'}${p.z[4] ? `, ${fmt(p.z[4])} likely rental cabin${p.z[4] === 1 ? '' : 's'}` : ''}<br>${fmt(Math.round(p.z.mi))} miles to Pigeon Forge`;
      tip.hidden = false;
      const tw = tip.offsetWidth; tip.style.left = Math.min(W - tw - 6, Math.max(6, p.x - tw / 2)) + 'px'; tip.style.top = Math.max(6, p.y - tip.offsetHeight - 12) + 'px';
      return txt;
    }
    function showTip(ev) {
      if (!del || !del.pts.length) return;
      const r = box.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      const i = del.find(x, y), p = del.pts[i];
      if (!p || Math.hypot(p.x - x, p.y - y) > Math.max(ev.pointerType === 'mouse' ? 14 : 24, p.r + 6)) { if (ev.pointerType === 'mouse' || ev.type === 'pointerdown') tip.hidden = true; return; }
      tipFor(p);
    }
    // Mouse: hover. Touch and pen: a tap shows the count and it stays until the next tap.
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') showTip(e); });
    box.addEventListener('pointerdown', showTip);
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
    document.addEventListener('pointerdown', e => { if (!box.contains(e.target)) tip.hidden = true; });
    // Keyboard: arrow keys step through ZIP codes, largest first.
    let ki = -1;
    box.tabIndex = 0; box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Owner map. Use the arrow keys to step through home ZIP codes, largest first. Escape hides the label.');
    box.addEventListener('keydown', e => {
      if (!del || !del.pts.length) return;
      const order = del.pts.slice().sort((a, b) => b.c - a.c);
      if (['ArrowRight', 'ArrowDown'].includes(e.key)) ki = Math.min(order.length - 1, ki + 1);
      else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) ki = Math.max(0, ki - 1);
      else if (e.key === 'Home') ki = 0;
      else if (e.key === 'Escape') { tip.hidden = true; return; }
      else return;
      e.preventDefault(); live.textContent = tipFor(order[ki]);
    });
    box.addEventListener('blur', () => { tip.hidden = true; });
    $$('.om-tog button', fig).forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; $$('.om-tog button', fig).forEach(x => x.classList.toggle('on', x === b)); draw(); }));
    data().then(async d => {
      D = d;
      box.querySelector('.om-load').remove(); draw();
      if ('ResizeObserver' in window) { let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(draw, 80); }).observe(box); }
    }).catch(() => { box.querySelector('.om-load').textContent = 'The map didn\u2019t load. Try refreshing the page.'; });
    maps.push({ mark(lat, lon) { mine = lat == null ? null : { p: proj ? proj([lon, lat]) : null }; draw(); } });
  }
  $$('.om-box').forEach(initMap);

  /* ---------- ZIP box ---------- */
  $$('form[data-zipbox]').forEach(f => {
    const input = f.querySelector('input'), outEl = f.parentElement.querySelector('.zb-out');
    f.noValidate = true; // we check the ZIP ourselves, so a bad entry always replaces the old answer
    let shown = '';
    const clear = () => { if (shown) { shown = ''; outEl.innerHTML = ''; maps.forEach(m => m.mark(null)); } };
    const say = (html, cls = '') => { outEl.innerHTML = `<p class="${cls}">${html}</p>`; };
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 5); if (input.value !== shown) clear(); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const z = input.value.trim();
      clear();
      if (!/^\d{5}$/.test(z)) { say('Enter a 5-digit ZIP code.', 'zb-err'); return; }
      say('Checking…');
      let L, D;
      try { [L, D] = await Promise.all([lookup(z), data()]); } catch (err) { say('That didn\u2019t load. Try again in a moment.', 'zb-err'); return; }
      if (input.value.trim() !== z) return; // they changed it while we looked
      if (!L) { say(`We don\u2019t recognize ZIP ${z}. Check the number and try again.`, 'zb-err'); return; }
      shown = z;
      const M = D.M, row = M.byZip.get(z), st = L[3];
      const here = row ? `<b>${fmt(row[3])}</b> out-of-state owner address${row[3] === 1 ? ' is' : 'es are'} in ZIP ${z}` : `No out-of-state owner addresses are in ZIP ${z}`;
      if (st === 'MIL') { outEl.innerHTML = `<p class="zb-big">That\u2019s a military mail ZIP.</p><p>It doesn\u2019t have a fixed place, so we can\u2019t measure the distance. ${row ? here + '.' : ''}</p>`; return; }
      const mi = Math.round(hav(L[0], L[1])), met = L[2] >= 0 && M.metros[L[2]] && !M.metros[L[2]][0].startsWith('Outside') ? M.metros[L[2]] : null;
      const tot = M.zips.reduce((a, r) => a + r[3], 0), closer = M.zips.reduce((a, r) => a + (r.mi < mi ? r[3] : 0), 0);
      const pct = Math.round(closer / tot * 100);
      const bits = [here];
      if (met) bits.push(`<b>${fmt(met[1])}</b> ${met[1] === 1 ? 'is' : 'are'} in the ${metroShort(met[0])} area`);
      let h = `<p class="zb-big"><b>${fmt(mi)} mile${mi === 1 ? '' : 's'}</b> from Pigeon Forge${NO_DRIVE.includes(st) ? ' in a straight line.' : mi < 60 ? '.' : `, ${hours(mi)} by car.`}</p>`;
      if (st === 'TN') h += `<p>This map only counts owners whose tax mailing address is outside Tennessee, so Tennessee ZIP codes show the distance only.</p>`;
      else {
        h += `<p>${bits.join(', and ')}.</p>`;
        h += mi < 60 ? `<p>You\u2019re close. Most out-of-state owners aren\u2019t: half are more than 460 miles away.</p>` : pct >= 99 ? `<p>You\u2019re farther from the Smokies than almost every out-of-state owner address.</p>` : `<p>You\u2019re farther from the Smokies than <b>${pct}%</b> of out-of-state owner addresses.</p>`;
      }
      h += `<p class="zb-cta"><a class="btn btn-ember" href="#watch" data-zipfill="${z}">Watch my cabin's town</a></p>`;
      outEl.innerHTML = h;
      maps.forEach(m => m.mark(L[0], L[1]));
      outEl.querySelector('[data-zipfill]').addEventListener('click', () => { $$('.cw-form input[name=zip]').forEach(i => { if (!i.value) i.value = z; }); });
    });
  });
  const qz = (new URLSearchParams(location.search).get('zip') || '').replace(/\D/g, '').slice(0, 5);
  if (qz.length === 5) { const f = document.querySelector('form[data-zipbox]'); if (f) { f.querySelector('input').value = qz; f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit')); } }
})();
