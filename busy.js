/* Busy park days: turns the park's list ("Nov 22, 25, 27–28, Dec 1–2 and Dec 26") into dates,
   so each page can show only the days that are still ahead, or only the days inside a guest's stay. */
(function(){
  const MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const SH = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function parse(str, todayIso){
    const out = []; if (!str) return out;
    const t = new Date(todayIso + 'T12:00:00'); let m = null;
    String(str).split(/,|\band\b/).forEach(part => {
      const p = part.trim().toLowerCase(); if (!p) return;
      const mm = p.match(/^([a-z]{3})[a-z]*\.?\s+/); if (mm && MON.includes(mm[1])) m = MON.indexOf(mm[1]);
      const r = p.replace(/^[a-z]+\.?\s+/, '').match(/^(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?$/);
      if (m == null || !r) return;
      const a = +r[1], b = r[2] ? +r[2] : a;
      let y = t.getFullYear(); if (m < t.getMonth() - 6) y++; else if (m > t.getMonth() + 6) y--;
      for (let d = a; d <= b; d++) out.push(new Date(y, m, d, 12));
    });
    return out;
  }
  function format(days){
    const runs = []; days.slice().sort((a, b) => a - b).forEach(d => { const r = runs[runs.length - 1]; if (r && (d - r[1]) / 864e5 === 1) r[1] = d; else runs.push([d, d]); });
    let prev = -1;
    const txt = runs.map(([a, b]) => { const s = (a.getMonth() === prev ? '' : SH[a.getMonth()] + ' ') + a.getDate() + (b > a ? '–' + (b.getMonth() === a.getMonth() ? '' : SH[b.getMonth()] + ' ') + b.getDate() : ''); prev = b.getMonth(); return s; });
    return txt.length < 2 ? txt.join('') : txt.slice(0, -1).join(', ') + ' and ' + txt[txt.length - 1];
  }
  // days on or after `from` and on or before `to` (Dates); returns text, or '' when none
  window.SBBusy = function(str, todayIso, from, to){
    const t = new Date(todayIso + 'T00:00:00');
    const lo = from ? new Date(from.getFullYear(), from.getMonth(), from.getDate()) : t;
    const hi = to ? new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23) : null;
    return format(parse(str, todayIso).filter(d => d >= lo && d >= t && (!hi || d <= hi)));
  };
})();
