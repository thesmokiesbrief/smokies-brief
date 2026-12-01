// Cabin Watch: emails people on the Cabin Watch list when something hits their cabin's town. No AI.
// Runs every 15 minutes from .github/workflows/watch.yml.
//   Hard freeze  NWS Freeze / Hard Freeze / Extreme Cold / Wind Chill warnings, or a forecast low of 20°F or colder (next 2 nights)
//   Power out    Sevier County Electric outages of 50+ customers near the town, still out 15+ minutes after we first saw them
//   Big storms   NWS severe thunderstorm, tornado, high wind, flood, flash flood, winter storm, ice storm and blizzard warnings
//   Fire risk    NWS red flag warnings (high fire danger; not a burn ban by itself)
//   Burn permits Burn-permit suspensions or burn bans in the Brief's local headlines (not lifted bans or explainers)
//   Park roads   New National Park Service closures on the park roads near the town (not seasonal closures or reopenings)
// Each reader gets one Cabin Watch email per Eastern-time day at most, across all their towns.
//
// Who gets it. Two separate switches must agree before anyone but Mike's test inbox gets an alert:
//   WATCH_MODE=live  and  WATCH_LIVE=yes   -> everyone on the Cabin Watch list
//   WATCH_MODE=test                         -> only mike.s.merrell+<anything>@gmail.com
//   anything else (missing, misspelled)    -> sends nothing
// WATCH_FAKE=1 adds two made-up items; it always runs in test mode with its own test state.
//
// State lives in the signup service's database (join.thesmokiesbrief.com, D1), one record for live and one for test,
// so a lost cache can't cause repeats. It's saved after every email, so an interrupted run picks up where it stopped.
// A reader's item counts as delivered only after HighLevel accepts that email; a failed send is retried next run.
// If the state can't be loaded, nothing is sent. The first run with no state only records what's already happening.
// Public repo: logs show counts only, never email addresses. DRY_RUN=1 sends nothing and writes data/watch-preview.html.
// Needs SB_ADMIN_KEY; NPS_API_KEY for park roads.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const M = require('./hl_mail.js');
const DRY = process.env.DRY_RUN === '1';
const FAKE = process.env.WATCH_FAKE === '1';
const MODE = FAKE ? 'test' : process.env.WATCH_MODE === 'live' && process.env.WATCH_LIVE === 'yes' ? 'live' : process.env.WATCH_MODE === 'test' ? 'test' : null;
if (!MODE) { console.log('Cabin Watch: no clear send mode (WATCH_MODE and WATCH_LIVE), so nothing is sent.'); process.exit(0); }
const ONLY = MODE === 'live' ? null : M.TEST_RE;
const STATE_KEY = MODE === 'live' ? 'watch-live' : 'watch-test';
const UA = { 'User-Agent': 'TheSmokiesBrief/1.0 (Cabin Watch alerts; hello@thesmokiesbrief.com)', Accept: 'application/geo+json' };
const SITE = 'https://thesmokiesbrief.com';
const TOWNS = {
  Gatlinburg: { lat: 35.7143, lon: -83.5102, roads: /newfound gap|roaring fork|cherokee orchard|little river road|kuwohi|clingmans|gatlinburg/i },
  'Pigeon Forge': { lat: 35.7884, lon: -83.5543, roads: /newfound gap|foothills parkway east|pigeon forge/i },
  Sevierville: { lat: 35.8681, lon: -83.5618, roads: /newfound gap|foothills parkway east|sevierville/i },
  'Wears Valley': { lat: 35.7190, lon: -83.6440, roads: /little river road|wear cove|metcalf bottoms|wears valley/i },
  'Pittman Center': { lat: 35.7406, lon: -83.3982, roads: /greenbrier|ramsey|roaring fork|cosby|pittman/i },
  Kodak: { lat: 35.9681, lon: -83.6205, roads: /kodak/i },
  Townsend: { lat: 35.6748, lon: -83.7552, roads: /cades cove|laurel creek|little river road|tremont|rich mountain|foothills parkway west|parson branch|townsend/i },
  Walland: { lat: 35.7323, lon: -83.8091, roads: /foothills parkway west|walland/i }
};
const NWS = {
  freeze: /^(freeze warning|hard freeze warning|extreme cold warning|wind chill warning)$/i,
  storm: /^(severe thunderstorm warning|tornado warning|high wind warning|flood warning|flash flood warning|winter storm warning|ice storm warning|blizzard warning)$/i,
  fire: /^red flag warning$/i
};
// Burn-permit news: a suspension or ban that's starting or in effect. Not lifted bans, permit how-tos or season reminders.
const BURN_ON = /\b(burn(ing)? ban|ban on (outdoor |open )?burning|no[- ]burn order|burn(ing)? permits? (are |have been |were )?(suspended|halted|revoked|cancell?ed|pulled|not (being )?issued)|(suspend|halt|revok|cancel)\w* (all |outdoor |open )?(burn(ing)? permits?|burning))\b/i;
const BURN_OFF = /\b(lift(s|ed|ing)?|end(s|ed|ing)?|resum(e|es|ed|ing)|reinstat\w*|rescind\w*|expir\w*|no longer|back on|over|how to|what to know|explain\w*|rules for|guide|apply|reminder|season (begins|starts)|required from|permits? (are )?(now )?(available|required))\b/i;
const burnOn = t => BURN_ON.test(t) && !BURN_OFF.test(t);
// Park roads: a closure, not a reopening, a lifted closure or a seasonal note.
const ROAD_OFF = /\b(re-?open(s|ed|ing)?|now open|has opened|open again|lifted|for the season|seasonal(ly)?|winter season)\b/i;
const roadClosed = t => /\bclos(ed|ure|ures|ing)\b/i.test(t) && /road|parkway|motor nature trail|loop/i.test(t) && !ROAD_OFF.test(t);
const TIP = {
  freeze: 'Ask your person nearby to check the heat is at 55\u00b0 or higher, open the cabinet doors under the sinks and leave a slow drip in faucets on outside walls.',
  power: 'When it\u2019s back, have someone check the hot tub, the fridge and any breakers that tripped.',
  storm: 'After it passes, have someone look for trees on the driveway or roof and water in the crawl space.',
  fire: 'High fire danger. Ask guests to skip the fire pit while the warning is on, and check your county\u2019s burn rules.',
  burn: 'No outdoor debris burning while permits are suspended. Ask guests to skip the fire pit, too.',
  roads: 'Give upcoming guests a heads-up so they can plan another route.'
};
const LABEL = { freeze: 'Hard freeze', power: 'Power out', storm: 'Big storm', fire: 'Fire risk', burn: 'Burn permits', roads: 'Park road' };
const etDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
const etTime = s => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(s));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rad = Math.PI / 180;
const miles = (a, b, c, d) => { const x = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(x)); };
async function get(url, headers = UA) { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(`${r.status} ${url.replace(/api_key=[^&]+/, 'api_key=…')}`); return r.json(); }

async function loadState() {
  const r = await M.api('POST', '/_state', { key: STATE_KEY });
  if (!r || r.ok !== true) throw new Error('could not load Cabin Watch state');
  return r.value;
}
async function saveState(S) {
  const r = await M.api('POST', '/_state', { key: STATE_KEY, value: S });
  if (!r || r.ok !== true) throw new Error('could not save Cabin Watch state');
}

(async () => {
  let loaded;
  try { loaded = await loadState(); } catch (e) { console.log('Cabin Watch: ' + e.message + '. Nothing sent.'); process.exit(1); }
  const fresh = !loaded;
  // seen: items already happening when we started (never sent). got: reader -> items delivered. sent: day -> readers emailed.
  const S = Object.assign({ seen: {}, power: {}, grid: {}, sent: {}, got: {}, tries: {} }, loaded || {});
  const now = new Date(), today = etDate(now);
  const events = []; // { key, town, kind, title, detail, url }
  const add = (e) => { if (!events.some(x => x.key === e.key)) events.push(e); };
  const problems = [];

  // 1. NWS alerts and forecast lows, per town
  for (const [town, T] of Object.entries(TOWNS)) {
    try {
      const a = await get(`https://api.weather.gov/alerts/active?point=${T.lat},${T.lon}`);
      for (const f of a.features || []) {
        const p = f.properties || {}, ev = p.event || '';
        const kind = NWS.freeze.test(ev) ? 'freeze' : NWS.storm.test(ev) ? 'storm' : NWS.fire.test(ev) ? 'fire' : null;
        if (!kind || p.status !== 'Actual' || p.messageType === 'Cancel') continue;
        add({ key: `nws|${p.id}|${town}`, town, kind, title: ev, detail: `${p.headline || ev}.${p.ends || p.expires ? ` Until ${etTime(p.ends || p.expires)}.` : ''}`, url: `https://forecast.weather.gov/MapClick.php?lat=${T.lat}&lon=${T.lon}` });
      }
    } catch (e) { problems.push('alerts ' + town); }
    try {
      if (!S.grid[town]) S.grid[town] = (await get(`https://api.weather.gov/points/${T.lat},${T.lon}`)).properties.forecast;
      const fc = await get(S.grid[town]);
      const nights = (fc.properties.periods || []).filter(p => !p.isDaytime).slice(0, 2);
      for (const n of nights) if (n.temperatureUnit === 'F' && n.temperature <= 20) add({ key: `low|${town}|${n.startTime.slice(0, 10)}`, town, kind: 'freeze', title: `Low of ${n.temperature}\u00b0 ${n.name.toLowerCase()}`, detail: `The National Weather Service forecast for ${town} ${n.name.toLowerCase()}: ${n.shortForecast.toLowerCase()}, low around ${n.temperature}\u00b0.`, url: `https://forecast.weather.gov/MapClick.php?lat=${T.lat}&lon=${T.lon}` });
    } catch (e) { problems.push('forecast ' + town); delete S.grid[town]; }
  }

  // 2. Power: SCES outages still out on the next check, summed by nearest town (within 6 miles)
  try {
    const outs = await get('https://viewer.sces.net/data/outages.json', { 'User-Agent': UA['User-Agent'] });
    const seen = {}, byTown = {};
    for (const o of outs || []) {
      const p = o.outagePoint || {}, id = String(o.outageRecID || ''), n = +o.customersOutNow || 0;
      if (!id || !p.lat || !n) continue;
      seen[id] = S.power[id] || now.toISOString();
      const mins = Math.floor((now - new Date(seen[id])) / 60000);
      if (mins < 15) continue; // must still be out 15+ minutes after we first saw it
      let best = null, bd = 6;
      for (const [town, T] of Object.entries(TOWNS)) { const d = miles(p.lat, p.lng, T.lat, T.lon); if (d < bd) { bd = d; best = town; } }
      if (best) { const b = byTown[best] = byTown[best] || { n: 0, mins: 1e9 }; b.n += n; b.mins = Math.min(b.mins, mins); }
    }
    S.power = seen;
    for (const [town, b] of Object.entries(byTown)) if (b.n >= 50) { const m = b.mins >= 60 ? `${Math.floor(b.mins / 60)} hour${b.mins >= 120 ? 's' : ''}` : `${Math.floor(b.mins / 5) * 5} minutes`; add({ key: `power|${town}|${today}`, town, kind: 'power', title: `About ${Math.round(b.n / 10) * 10 || b.n} customers without power`, detail: `Sevier County Electric shows about ${b.n} customers out near ${town}, out for at least ${m}.`, url: SITE + '/today/#power' }); }
  } catch (e) { problems.push('power'); }

  // 3. Burn-permit suspensions in the Brief's own headlines (last 2 days)
  try {
    const H = JSON.parse(fs.readFileSync(path.join(root, 'data', 'headlines.json'), 'utf8'));
    const since = etDate(new Date(now - 2 * 864e5));
    for (const h of H.items || []) {
      if (h.d < since || !burnOn(h.t)) continue;
      const blount = /blount|townsend|walland/i.test(h.t), sevier = !blount || /sevier|gatlinburg|pigeon forge|sevierville/i.test(h.t);
      for (const town of Object.keys(TOWNS)) if ((['Townsend', 'Walland'].includes(town) ? blount : sevier)) add({ key: `burn|${h.u}|${town}`, town, kind: 'burn', title: 'Burn permits suspended', detail: `${h.t} (${h.src}).`, url: h.u });
    }
  } catch (e) { problems.push('headlines'); }

  // 4. Park road closures (NPS), matched to nearby towns; seasonal closures skipped
  if (process.env.NPS_API_KEY) try {
    const a = await get(`https://developer.nps.gov/api/v1/alerts?parkCode=grsm&limit=50&api_key=${process.env.NPS_API_KEY}`, { 'User-Agent': UA['User-Agent'] });
    for (const x of a.data || []) {
      const text = `${x.title} ${x.description}`;
      if (!roadClosed(x.title) && !(roadClosed(text) && !ROAD_OFF.test(x.title))) continue;
      for (const [town, T] of Object.entries(TOWNS)) if (T.roads.test(text)) add({ key: `nps|${x.id}|${town}`, town, kind: 'roads', title: x.title.replace(/\s+/g, ' ').trim(), detail: (x.description || '').replace(/\s+/g, ' ').trim().slice(0, 240), url: x.url || 'https://www.nps.gov/grsm/planyourvisit/conditions.htm' });
    }
  } catch (e) { problems.push('park'); }

  // WATCH_FAKE=1 adds two made-up items (test mode only, test state only)
  if (FAKE && MODE === 'test') {
    add({ key: `fake|freeze|${now.getTime()}`, town: 'Gatlinburg', kind: 'freeze', title: 'Hard Freeze Warning', detail: 'TEST: Hard Freeze Warning issued for Gatlinburg. Until Wed 10:00 AM.', url: SITE });
    add({ key: `fake|power|${now.getTime()}`, town: 'Wears Valley', kind: 'power', title: 'About 120 customers without power', detail: 'TEST: Sevier County Electric shows about 120 customers out near Wears Valley, out for at least 20 minutes.', url: SITE + '/today/#power' });
  }
  const cut = etDate(new Date(now - 4 * 864e5));
  const prune = () => {
    for (const [k, d] of Object.entries(S.seen)) if (d < cut) delete S.seen[k];
    for (const d of Object.keys(S.sent)) if (d < cut) delete S.sent[d];
    for (const d of Object.keys(S.tries)) if (d < cut) delete S.tries[d];
    for (const [cid, got] of Object.entries(S.got)) { for (const [k, d] of Object.entries(got)) if (d < cut) delete got[k]; if (!Object.keys(got).length) delete S.got[cid]; }
  };
  const live = events.filter(e => !S.seen[e.key]); // happening now, and not already going when we started
  console.log(`Mode: ${MODE}. Active: ${events.length}. Not seen at start: ${live.length} (${[...new Set(live.map(e => e.kind))].join(', ') || 'none'}).${problems.length ? ' Feeds that failed this run: ' + problems.join(', ') + '.' : ''}`);
  if (fresh) { for (const e of events) S.seen[e.key] = today; prune(); if (!DRY) await saveState(S); console.log('First run: recorded what is already happening; nothing sent.'); return; }
  if (!live.length) { prune(); if (!DRY) await saveState(S); return; }

  // Who gets what: one email per reader per Eastern day, covering every undelivered item in their towns.
  const list = await M.listContacts('list: cabin watch', { only: ONLY });
  S.sent[today] = S.sent[today] || {}; S.tries[today] = S.tries[today] || {};
  const careAns = c => (c.tags || []).find(t => t.startsWith('care: ')) || '';
  let n = 0, capped = 0, failed = 0, gaveUp = 0, preview = '';
  for (const c of list) {
    const towns = Object.keys(TOWNS).filter(t => (c.tags || []).includes('town: ' + t.toLowerCase()));
    const got = S.got[c.id] || {};
    const mine = live.filter(e => towns.includes(e.town) && !got[e.key]);
    if (!mine.length) continue;
    if (S.sent[today][c.id]) { capped++; continue; }
    if ((S.tries[today][c.id] || 0) >= 3) { gaveUp++; continue; }
    const byKind = {}; for (const e of mine) (byKind[e.kind] = byKind[e.kind] || []).push(e);
    const first = mine[0], hitTowns = [...new Set(mine.map(e => e.town))];
    const tl = hitTowns.length === 1 ? hitTowns[0] : hitTowns.slice(0, -1).join(', ') + ' and ' + hitTowns.at(-1);
    const subject = `Cabin Watch: ${first.title} in ${first.town}${mine.length > 1 ? ` + ${mine.length - 1} more` : ''}`;
    const s = 'font-family:Arial,Helvetica,sans-serif;color:#1D2420;';
    const far = !careAns(c) || careAns(c) === 'care: no one nearby';
    const html = M.tagSite(`<div style="display:none;max-height:0;overflow:hidden">${esc(first.detail)}</div>
<div style="${s}max-width:600px;padding-top:18px">
  <a href="${M.link('brief', 'watch-alert')}" style="text-decoration:none"><img src="${SITE}/img/email-header.png" width="600" alt="The Smokies Brief" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;margin:0 0 22px"></a>
  <p style="${s}margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#B9572B">Cabin Watch &middot; ${esc(tl)}</p>
  <p style="${s}margin:0 0 16px;font-size:26px;line-height:1.2;font-family:Georgia,serif">${esc(first.title)}</p>
  ${Object.entries(byKind).map(([k, es]) => `<div style="border:1px solid #DCD3C3;border-radius:12px;padding:16px 18px;margin:0 0 14px;background:#FBF8F2">
    <p style="${s}margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#3E6B57">${LABEL[k]}</p>
    ${es.map(e => `<p style="${s}margin:0 0 8px;font-size:15px;line-height:1.5"><b>${esc(e.town)}:</b> ${esc(e.detail)} <a href="${esc(e.kind === 'power' ? M.link('power', 'watch-alert') : e.url)}" style="color:#9A4521">Details</a></p>`).join('')}
    <p style="${s}margin:8px 0 0;font-size:14px;line-height:1.5;color:#4A524C">${TIP[k]}</p></div>`).join('')}
  ${far ? `<p style="${s}margin:18px 0 0;font-size:13px;line-height:1.5;color:#7A817B"><b>From our publisher:</b> no one nearby to check? <a href="${M.link('fullcare', 'watch-alert')}" style="color:#9A4521">Againstay</a> does freeze and storm checks for owners who live away. Full care from $549 a month.</p>` : ''}
  ${M.footer(s, `You\u2019re getting this because you signed up for Cabin Watch for ${esc(towns.join(', '))} at thesmokiesbrief.com. One Cabin Watch email a day at most.`, 'watch')}
</div>`, 'watch-alert');
    if (!preview) preview = `<p style="font:13px Arial;color:#7A817B">Subject: <b>${esc(subject)}</b></p>` + html.replace(/\{\{C\}\}/g, 'PREVIEW');
    if (DRY) { n++; continue; }
    const r = await M.sendAll([c], subject, html);
    if (r.sent) {
      n++; S.sent[today][c.id] = 1; S.got[c.id] = Object.assign(got, Object.fromEntries(mine.map(e => [e.key, today])));
    } else { failed++; S.tries[today][c.id] = (S.tries[today][c.id] || 0) + 1; }
    await saveState(S); // after every email, so an interrupted run never repeats or drops one
  }
  if (DRY) { fs.writeFileSync(path.join(root, 'data', 'watch-preview.html'), `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:24px;background:#F4EFE6">${preview || '<p>No one on the list for these towns.</p>'}</body>`); console.log(`DRY RUN. Would send ${n}. Already emailed today: ${capped}.`); return; }
  prune(); await saveState(S);
  console.log(`Cabin Watch: sent ${n}, failed ${failed} (retried next run), already emailed today ${capped}, stopped after 3 tries today ${gaveUp}${MODE === 'test' ? ' (test addresses only)' : ''}.`);
  if (failed && !n) process.exit(1);
})().catch(e => { console.log('Cabin Watch problem: ' + e.message); process.exit(1); });
