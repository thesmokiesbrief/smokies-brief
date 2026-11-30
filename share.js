/* Share window: any button with data-share opens a picture-led window with Facebook, X, text, email and copy link.
   Uses data-img, data-title, data-text, data-url on the button. No tracking pixels; links open each service directly. */
(function () {
  'use strict';
  const btns = document.querySelectorAll('[data-share]');
  if (!btns.length) return;
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const I = {
    fb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.8 2.3h7l4.8 6.4 5.6-6.4zm-1.2 17.9h1.9L7.1 4.2H5.1l11.9 16z"/></svg>',
    sms: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#3E6B57" stroke-width="2" stroke-linejoin="round" d="M4 5h16v11H9l-5 4z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#B9572B" stroke-width="2" stroke-linejoin="round" d="M3 6h18v12H3zM3 7l9 6 9-6"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>'
  };
  const w = document.createElement('div');
  w.className = 'shw'; w.hidden = true; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'shwH');
  document.body.appendChild(w);
  let last = null;
  function close() { w.hidden = true; document.body.style.overflow = ''; if (last) last.focus(); }
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('.shw-x')) close(); });
  document.addEventListener('keydown', e => {
    if (w.hidden) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return; // keep keyboard focus inside the open window
    const f = [...w.querySelectorAll('a[href],button:not([disabled])')];
    if (!f.length) return;
    const first = f[0], end = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !w.contains(document.activeElement))) { e.preventDefault(); end.focus(); }
    else if (!e.shiftKey && (document.activeElement === end || !w.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  });
  function open(b) {
    last = b;
    const url = b.dataset.url || location.href.split('#')[0], title = b.dataset.title || document.title, text = b.dataset.text || title, img = b.dataset.img || '';
    const u = encodeURIComponent(url), t = encodeURIComponent(text);
    const sms = /iP(hone|ad|od)|Mac/.test(navigator.userAgent) ? `sms:&body=${t}%20${u}` : `sms:?body=${t}%20${u}`;
    w.innerHTML = `<div class="shw-card">${img ? `<img class="shw-img" src="${esc(img)}" alt="" width="1200" height="630">` : ''}<div class="shw-body">
      <div class="shw-h"><h2 id="shwH">Share this page</h2><button class="shw-x" type="button" aria-label="Close">&times;</button></div>
      <p class="shw-t">${esc(text)}</p>
      <div class="shw-grid">
        <a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener">${I.fb}Facebook</a>
        <a href="https://x.com/intent/post?text=${t}&url=${u}" target="_blank" rel="noopener">${I.x}X</a>
        <a href="${sms}">${I.sms}Text</a>
        <a href="mailto:?subject=${encodeURIComponent(title)}&body=${t}%0A%0A${u}">${I.mail}Email</a>
        <button type="button" data-copy>${I.link}Copy link</button>
        ${navigator.share ? `<button type="button" data-native>${I.more}More</button>` : ''}
      </div><p class="shw-ok" role="status"></p></div></div>`;
    const ok = w.querySelector('.shw-ok');
    w.querySelector('[data-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); ok.textContent = 'Link copied.'; }
      catch { const i = document.createElement('input'); i.value = url; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove(); ok.textContent = 'Link copied.'; }
    });
    const nat = w.querySelector('[data-native]');
    if (nat) nat.addEventListener('click', () => navigator.share({ title, text, url }).catch(() => {}));
    w.hidden = false; document.body.style.overflow = 'hidden';
    w.querySelector('.shw-x').focus();
  }
  btns.forEach(b => b.addEventListener('click', () => open(b)));
})();
