/* Every Smokies Brief signup form (Monday Brief, Big weekend alerts, Cabin Watch) posts here:
   https://join.thesmokiesbrief.com/signup, our own small service that saves the signup in our email system.
   Without JavaScript the forms still work: they post straight to the same address and land on /thanks.html.
   No tracking scripts. If a home ZIP is given, we add the straight-line miles to Pigeon Forge and the metro name. */
(function () {
  'use strict';
  const JOIN = 'https://join.thesmokiesbrief.com';
  const PF = [-83.5543, 35.7884], rad = Math.PI / 180;
  const hav = (la, lo) => { const a = Math.sin((PF[1] - la) * rad / 2) ** 2 + Math.cos(la * rad) * Math.cos(PF[1] * rad) * Math.sin((PF[0] - lo) * rad / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(a)); };
  const cache = {};
  const get = u => cache[u] || (cache[u] = fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); }));
  async function zipInfo(z) {
    try {
      const L = (window.SBZipLookup ? await window.SBZipLookup(z) : (await get('/owners/data/zip/' + z[0] + '.json'))[z]);
      if (!L || L[0] == null) return {};
      let metro = '';
      if (L[2] >= 0) { const M = await get('/owners/data/map.json'); const m = M.metros[L[2]]; metro = m && !m[0].startsWith('Outside') ? m[0] : ''; }
      return { miles: Math.round(hav(L[0], L[1])), metro };
    } catch { return {}; }
  }
  const MSG = {
    watch: towns => `You're on Cabin Watch for ${towns}. Check your inbox for a short welcome note.`,
    brief: () => 'You\u2019re in. The Monday Brief comes Monday morning.',
    weekends: () => 'You\u2019re signed up. Your first alert comes 30 days before the next big weekend.'
  };
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
  function setMsg(f, text, cls) {
    let m = f.querySelector('.cw-msg, .bwa-msg, .sub-msg');
    if (!m) { m = document.createElement('p'); m.className = 'sub-msg'; m.setAttribute('role', 'status'); f.appendChild(m); }
    m.textContent = text; m.className = m.className.replace(/\s*(ok|err)\b/g, '') + (cls ? ' ' + cls : '');
  }
  // A ?src= on the landing URL (postcard, Host Builder, Againstay) wins over the form's own source for this visit.
  const SRC_RE = /^[a-z0-9-]{2,40}$/;
  try { const q = new URLSearchParams(location.search).get('src'); if (q && SRC_RE.test(q)) sessionStorage.setItem('sb_src', q); } catch (e) {}
  function visitSrc() { try { const v = sessionStorage.getItem('sb_src'); return v && SRC_RE.test(v) ? v : ''; } catch (e) { return ''; } }
  document.querySelectorAll('form[data-signup]').forEach(f => {
    const zip = f.querySelector('input[name=zip]');
    if (zip) zip.addEventListener('input', () => { zip.value = zip.value.replace(/\D/g, '').slice(0, 5); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(f);
      const email = String(fd.get('email') || '').trim();
      const lists = fd.getAll('lists').map(String);
      const towns = fd.getAll('towns').map(String);
      const emailEl = f.querySelector('input[type=email]');
      if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg(f, 'Please enter a valid email address.', 'err'); emailEl && emailEl.focus(); return; }
      if (lists.includes('watch') && !towns.length) { setMsg(f, 'Pick the town your cabin is in.', 'err'); return; }
      const btn = f.querySelector('button[type=submit], button:not([type])'), label = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Signing you up\u2026'; }
      const body = { email, lists, towns, care: fd.get('care') || '', zip: '', src: visitSrc() || fd.get('src') || 'site', website: fd.get('website') || '' };
      const z = String(fd.get('zip') || '').trim();
      if (/^\d{5}$/.test(z)) Object.assign(body, { zip: z }, await zipInfo(z));
      try {
        const r = await fetch(JOIN + '/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok) throw new Error(d.error || 'Something went wrong. Please try again in a minute.');
        const main = lists.includes('watch') ? 'watch' : lists[0] || 'brief';
        setMsg(f, MSG[main](list(towns)), 'ok');
        f.querySelectorAll('input[type=email], input[name=zip]').forEach(i => { i.value = ''; });
        if (btn) btn.textContent = f.dataset.done || 'You\u2019re signed up';
      } catch (err) {
        setMsg(f, err.message || 'That didn\u2019t go through. Please try again.', 'err');
        if (btn) { btn.disabled = false; btn.textContent = label; }
      }
    });
  });
  // Privacy page: unsubscribe by email address
  document.querySelectorAll('form[data-unsub]').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const email = String(new FormData(f).get('email') || '').trim(), m = f.parentElement.querySelector('.msg');
    if (!/^\S+@\S+\.\S+$/.test(email)) { m.textContent = 'Please enter the email address you signed up with.'; return; }
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      const r = await fetch(JOIN + '/unsub-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error('upstream');
      f.reset(); m.textContent = 'Done. If that address was on any of our lists, it\u2019s off all of them now.';
    } catch { m.textContent = 'That didn\u2019t go through. Please try again, or email hello@thesmokiesbrief.com.'; }
    btn.disabled = false;
  }));
})();
