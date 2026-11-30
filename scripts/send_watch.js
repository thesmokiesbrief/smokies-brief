// Cabin Watch: emails people on the Cabin Watch list when something hits their cabin's town. No AI.
// Runs every 15 minutes from .github/workflows/watch.yml.
//   Hard freeze  NWS Freeze / Hard Freeze / Extreme Cold / Wind Chill warnings, or a forecast low of 20°F or colder (next 2 nights)
//   Power out    Sevier County Electric outages near the town that are still out on the next 15-minute check (50+ customers)
//   Big storms   NWS severe thunderstorm, tornado, high wind, flood, flash flood, winter storm, ice storm and blizzard warnings
//   Fire risk    NWS red flag warnings, and burn-permit suspensions in the Brief's local headlines
//   Park roads   National Park Service closures on the park roads near the town (not seasonal closures)
// Each reader gets one Cabin Watch email a day at most, covering every new item in their towns.
// State (what was already sent) lives in WATCH_STATE (a file the workflow keeps in the Actions cache, not in the repo).
// First run with no state only records what's already happening, so nobody gets a pile of old news.
// Public repo: logs show counts only, never email addresses. DRY_RUN=1 sends nothing and writes data/watch-preview.html.
// TEST_TO (regex) limits who gets it, e.g. '^mike\.s\.merrell\+'. Needs SB_ADMIN_KEY; NPS_API_KEY for park roads.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const M = require('./hl_mail.js');
const STATE = process.env.WATCH_STATE || path.join(root, '.watch-state', 'state.json');
const DRY = process.env.DRY_RUN === '1';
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
const TIP = {
  freeze: 'Ask your person nearby to check the heat is at 55\u00b0 or higher, open the cabinet doors under the sinks and leave a slow drip in faucets on outside walls.',
  power: 'When it\u2019s back, have someone check the hot tub, the fridge and any breakers that tripped.',
  storm: 'After it passes, have someone look for trees on the driveway or roof and water in the crawl space.',
  fire: 'Remind guests there\u2019s no outdoor burning, and put away the fire pit if you have one.',
  roads: 'Give upcoming guests a heads-up so they can plan another route.'
};
const LABEL = { freeze: 'Hard freeze', power: 'Power out', storm: 'Big storm', fire: 'Fire risk', roads: 'Park road' };
const etDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
const etTime = s => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(s));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rad = Math.PI / 180;
const miles = (a, b, c, d) => { const x = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(x)); };
async function get(url, headers = UA) { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(`${r.status} ${url.replace(/api_key=[^&]+/, 'api_key=…')}`); return r.json(); }

(async () => {
  const fresh = !fs.existsSync(STATE);
  const S = fresh ? { done: {}, power: {}, grid: {}, sent: {} } : JSON.parse(fs.readFileSync(STATE, 'utf8'));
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
      if (now - new Date(seen[id]) < 12 * 60 * 1000) continue; // not yet past one 15-minute check
      let best = null, bd = 6;
      for (const [town, T] of Object.entries(TOWNS)) { const d = miles(p.lat, p.lng, T.lat, T.lon); if (d < bd) { bd = d; best = town; } }
      if (best) byTown[best] = (byTown[best] || 0) + n;
    }
    S.power = seen;
    for (const [town, n] of Object.entries(byTown)) if (n >= 50) add({ key: `power|${town}|${today}`, town, kind: 'power', title: `About ${Math.round(n / 10) * 10 || n} customers without power`, detail: `Sevier County Electric shows about ${n} customers out near ${town}, out for at least 15 minutes.`, url: SITE + '/#power' });
  } catch (e) { problems.push('power'); }

  // 3. Burn-permit suspensions in the Brief's own headlines (last 2 days)
  try {
    const H = JSON.parse(fs.readFileSync(path.join(root, 'data', 'headlines.json'), 'utf8'));
    const since = etDate(new Date(now - 2 * 864e5));
    for (const h of H.items || []) {
      if (h.d < since || !/burn(ing)? (ban|permit)|permits? (are )?(suspended|halted|revoked)|burn ban/i.test(h.t)) continue;
      const blount = /blount|townsend|walland/i.test(h.t), sevier = !blount || /sevier|gatlinburg|pigeon forge|sevierville/i.test(h.t);
      for (const town of Object.keys(TOWNS)) if ((['Townsend', 'Walland'].includes(town) ? blount : sevier)) add({ key: `burn|${h.u}|${town}`, town, kind: 'fire', title: 'Burn permits suspended', detail: `${h.t} (${h.src}).`, url: h.u });
    }
  } catch (e) { problems.push('headlines'); }

  // 4. Park road closures (NPS), matched to nearby towns; seasonal closures skipped
  if (process.env.NPS_API_KEY) try {
    const a = await get(`https://developer.nps.gov/api/v1/alerts?parkCode=grsm&limit=50&api_key=${process.env.NPS_API_KEY}`, { 'User-Agent': UA['User-Agent'] });
    for (const x of a.data || []) {
      const text = `${x.title} ${x.description}`;
      if (!/clos/i.test(text) || /for the season|seasonal(ly)?|winter season/i.test(text)) continue;
      if (!/road|parkway|motor nature trail|loop/i.test(text)) continue;
      for (const [town, T] of Object.entries(TOWNS)) if (T.roads.test(text)) add({ key: `nps|${x.id}|${town}`, town, kind: 'roads', title: x.title.replace(/\s+/g, ' ').trim(), detail: (x.description || '').replace(/\s+/g, ' ').trim().slice(0, 240), url: x.url || 'https://www.nps.gov/grsm/planyourvisit/conditions.htm' });
    }
  } catch (e) { problems.push('park'); }

  // WATCH_FAKE=1 adds two made-up items (for test sends to TEST_TO addresses only)
  if (process.env.WATCH_FAKE === '1' && process.env.TEST_TO) {
    add({ key: `fake|freeze|${now.getTime()}`, town: 'Gatlinburg', kind: 'freeze', title: 'Hard Freeze Warning', detail: 'TEST: Hard Freeze Warning issued for Gatlinburg. Until Wed 10:00 AM.', url: SITE });
    add({ key: `fake|power|${now.getTime()}`, town: 'Wears Valley', kind: 'power', title: 'About 120 customers without power', detail: 'TEST: Sevier County Electric shows about 120 customers out near Wears Valley, out for at least 15 minutes.', url: SITE + '/#power' });
  }
  // What's new since last time
  const fresh_ = events.filter(e => !S.done[e.key]);
  const save = () => {
    const cut = etDate(new Date(now - 4 * 864e5));
    for (const [k, d] of Object.entries(S.done)) if (d < cut) delete S.done[k];
    for (const d of Object.keys(S.sent)) if (d < cut) delete S.sent[d];
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify(S));
  };
  console.log(`Active: ${events.length}. New: ${fresh_.length} (${[...new Set(fresh_.map(e => e.kind))].join(', ') || 'none'}).${problems.length ? ' Feeds that failed this run: ' + problems.join(', ') + '.' : ''}`);
  if (fresh) { for (const e of events) S.done[e.key] = today; save(); console.log('First run: recorded what is already happening; nothing sent.'); return; }
  if (!fresh_.length) { save(); return; }

  // Who gets what: one email per reader per day, covering their towns
  const list = await M.listContacts('list: cabin watch');
  S.sent[today] = S.sent[today] || [];
  const careAns = c => (c.tags || []).find(t => t.startsWith('care: ')) || '';
  let n = 0, capped = 0, failed = 0, preview = '';
  for (const c of list) {
    const towns = Object.keys(TOWNS).filter(t => (c.tags || []).includes('town: ' + t.toLowerCase()));
    const mine = fresh_.filter(e => towns.includes(e.town));
    if (!mine.length) continue;
    if (S.sent[today].includes(c.id)) { capped++; continue; }
    const byKind = {}; for (const e of mine) (byKind[e.kind] = byKind[e.kind] || []).push(e);
    const first = mine[0], hitTowns = [...new Set(mine.map(e => e.town))];
    const tl = hitTowns.length === 1 ? hitTowns[0] : hitTowns.slice(0, -1).join(', ') + ' and ' + hitTowns.at(-1);
    const subject = `Cabin Watch: ${first.title} in ${first.town}${mine.length > 1 ? ` + ${mine.length - 1} more` : ''}`;
    const s = 'font-family:Arial,Helvetica,sans-serif;color:#1D2420;';
    const far = !careAns(c) || careAns(c) === 'care: no one nearby';
    const html = `<div style="display:none;max-height:0;overflow:hidden">${esc(first.detail)}</div>
<div style="${s}max-width:600px;padding-top:18px">
  <a href="${M.link('brief', 'watch-alert')}" style="text-decoration:none"><img src="${SITE}/img/email-header.png" width="600" alt="The Smokies Brief" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;margin:0 0 22px"></a>
  <p style="${s}margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#B9572B">Cabin Watch &middot; ${esc(tl)}</p>
  <p style="${s}margin:0 0 16px;font-size:26px;line-height:1.2;font-family:Georgia,serif">${esc(first.title)}</p>
  ${Object.entries(byKind).map(([k, es]) => `<div style="border:1px solid #DCD3C3;border-radius:12px;padding:16px 18px;margin:0 0 14px;background:#FBF8F2">
    <p style="${s}margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#3E6B57">${LABEL[k]}</p>
    ${es.map(e => `<p style="${s}margin:0 0 8px;font-size:15px;line-height:1.5"><b>${esc(e.town)}:</b> ${esc(e.detail)} <a href="${esc(e.kind === 'power' ? M.link('power', 'watch-alert') : e.url)}" style="color:#9A4521">Details</a></p>`).join('')}
    <p style="${s}margin:8px 0 0;font-size:14px;line-height:1.5;color:#4A524C">${TIP[k]}</p></div>`).join('')}
  ${far ? `<p style="${s}margin:18px 0 0;font-size:13px;line-height:1.5;color:#7A817B"><b>From our publisher:</b> no one nearby to check? <a href="${M.link('fullcare', 'watch-alert')}" style="color:#9A4521">Againstay</a> does freeze and storm checks for owners who live away. Full care from $549 a month.</p>` : ''}
  ${M.footer(s, `You\u2019re getting this because you signed up for Cabin Watch for ${esc(towns.join(', '))} at thesmokiesbrief.com. One Cabin Watch email a day at most.`)}
</div>`;
    if (!preview) preview = `<p style="font:13px Arial;color:#7A817B">Subject: <b>${esc(subject)}</b></p>` + html.replace(/\{\{C\}\}/g, 'PREVIEW');
    if (DRY) { n++; continue; }
    const r = await M.sendAll([c], subject, html);
    if (r.sent) { n++; S.sent[today].push(c.id); } else failed++;
  }
  if (DRY) { fs.writeFileSync(path.join(root, 'data', 'watch-preview.html'), `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:24px;background:#F4EFE6">${preview || '<p>No one on the list for these towns.</p>'}</body>`); console.log(`DRY RUN. Would send ${n}. Already emailed today: ${capped}.`); return; }
  for (const e of fresh_) S.done[e.key] = today;
  save();
  console.log(`Cabin Watch: sent ${n}, failed ${failed}, already emailed today ${capped}${M.testMode ? ' (test addresses only)' : ''}.`);
})().catch(e => { console.log('Cabin Watch problem: ' + e.message); process.exit(1); });
