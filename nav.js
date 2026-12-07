// Site menu: the Menu button opens the full list of pages (phones and narrow screens).
(function () {
  var btn = document.querySelector('.sh-menu'), panel = document.getElementById('shPanel');
  if (!btn || !panel) return;
  // Size the open menu to the screen space actually visible below the header (and the tab bar, when a page has one).
  // CSS 100vh counts the area behind phone browser toolbars, which hid the bottom of the list.
  function fit() {
    if (panel.hidden) return;
    var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    var top = Math.max(0, panel.getBoundingClientRect().top);
    panel.style.maxHeight = Math.max(160, Math.floor(vh - top)) + 'px';
  }
  panel.style.overscrollBehavior = 'contain';
  panel.style.paddingBottom = 'env(safe-area-inset-bottom)';
  function set(open) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.hidden = !open;
    document.documentElement.classList.toggle('sh-open', open);
    if (open) { panel.scrollTop = 0; fit(); }
  }
  window.addEventListener('resize', fit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 250); });
  btn.addEventListener('click', function () { set(panel.hidden); if (!panel.hidden) { var a = panel.querySelector('a'); if (a) a.focus(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { set(false); btn.focus(); } });
  document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) set(false); });
  panel.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
  // keep the current page's link in the section bar visible on phones
  var cur = document.querySelector('.sh-sub [aria-current="page"]');
  if (cur && cur.scrollIntoView) { var bar = cur.parentElement; bar.scrollLeft = cur.offsetLeft - 16; }
})();
