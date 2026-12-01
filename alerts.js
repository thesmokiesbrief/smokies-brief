/* Big weekend alerts: next alert dates and the calendar link. Data: data/big-weekends.json (rebuilt every morning). */
(function () {
  const box = document.getElementById('bwa'); if (!box) return;
  const ROOT = ((document.currentScript && document.currentScript.src) || location.href).split('?')[0].replace(/[^/]*$/, '');
  const cfg = window.SB_CONFIG || {};
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmt = s => { const d = new Date(s + 'T12:00:00'); return `${MON[d.getMonth()]} ${d.getDate()}`; };
  const today = new Date().toISOString().slice(0, 10);
  const list = document.getElementById('bwaNext');
  fetch(ROOT + 'data/big-weekends.json', { cache: 'no-cache' }).then(r => r.json()).then(d => {
    const next = d.alerts.filter(a => a.alert_on >= today).slice(0, 4);
    list.innerHTML = next.map(a => `<li><span class="bwa-d"><small>Alert</small><b>${fmt(a.alert_on)}</b></span><span class="bwa-t"><b>${a.short || a.title}</b><small>${a.dates} · ${a.place}</small></span></li>`).join('') || '<li>No alerts scheduled yet.</li>';
  }).catch(() => { list.innerHTML = '<li>Alert dates load when the site is live.</li>'; });

  // Calendar subscription: webcal on the live domain so it updates itself; plain download elsewhere
  const cal = document.getElementById('bwaCal');
  if (/thesmokiesbrief\.com$/.test(location.hostname)) cal.href = 'webcal://' + location.host + '/data/big-weekends.ics';
  else cal.href = ROOT + 'data/big-weekends.ics';

  // Signups (this form and the Monday Brief forms) are handled by signup.js, which posts to join.thesmokiesbrief.com.
})();
