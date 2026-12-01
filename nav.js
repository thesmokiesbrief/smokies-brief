// Site menu: the Menu button opens the full list of pages (phones and narrow screens).
(function () {
  var btn = document.querySelector('.sh-menu'), panel = document.getElementById('shPanel');
  if (!btn || !panel) return;
  function set(open) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.hidden = !open;
    document.documentElement.classList.toggle('sh-open', open);
  }
  btn.addEventListener('click', function () { set(panel.hidden); if (!panel.hidden) { var a = panel.querySelector('a'); if (a) a.focus(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { set(false); btn.focus(); } });
  document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) set(false); });
  panel.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
  // keep the current page's link in the section bar visible on phones
  var cur = document.querySelector('.sh-sub [aria-current="page"]');
  if (cur && cur.scrollIntoView) { var bar = cur.parentElement; bar.scrollLeft = cur.offsetLeft - 16; }
})();
