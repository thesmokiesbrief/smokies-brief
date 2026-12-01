// Daily Facebook posts for The Smokies Brief, sent through HighLevel's Social Planner. No AI: fixed designs and the site's own data.
// Runs every 15 minutes from .github/workflows/facebook.yml. Two steps:
//   node scripts/facebook_post.js plan   decides what's due (no browser) and writes /tmp/fb-plan.json
//   node scripts/facebook_post.js post   draws each card, saves it under posts/fb/, and posts it to the Page
//
// Daily post, once a day from 6:25 a.m. Eastern:
//   Mon this week · Tue park roads · Wed nightly rates · Thu busy dates · Fri this weekend · 1st Saturday market check
// Alert posts, 6 a.m. to 10 p.m. Eastern, at most one a day:
//   Hard freeze   NWS Freeze / Hard Freeze / Extreme Cold / Wind Chill warning, or a low of 20°F or colder tonight (at most every 2 days)
//   Power out     500+ Sevier County Electric customers out, still out 15 minutes later (at most every 12 hours)
//   Rental rules  a short-term rental item on an upcoming city or county agenda (each agenda once)
//
// FB_MODE: live (posts publicly, only when the repo variable FB_LIVE is "yes"), draft (saves a HighLevel draft, nothing public), check (lists accounts).
// FB_FORCE: week|weekend|busy|roads|rates|market|freeze|outage|rules builds that card now (alerts use sample data in draft mode).
// History lives in data/fb-posts.json (committed). Cards stay in posts/fb/ for 21 days so Facebook can fetch them.
// A failed post fails the job, so GitHub emails the failure. After 3 failures in a day, that post waits until tomorrow.
const fs = require('fs'), path = require('path'), vm = require('vm'), { execSync } = require('child_process');
const root = path.join(__dirname, '..');
const M = require('./hl_mail.js');
const { makePosts, renderCard, TAGS } = require('./build_posts.js');
const STEP = process.argv[2] || 'plan';
const MODE = process.env.FB_MODE === 'check' ? 'check' : process.env.FB_MODE === 'live' && process.env.FB_LIVE === 'yes' ? 'live' : 'draft';
const FORCE = process.env.FB_FORCE || '';
if (process.env.FB_MODE === 'live' && process.env.FB_LIVE !== 'yes') { console.log('Facebook posts are off (repo variable FB_LIVE is not "yes"). Nothing posted.'); process.exit(0); }
const USER_ID = process.env.HL_USER_ID || 'NSxPn40wbULn69W4rnly';
const PLAN = '/tmp/fb-plan.json', STATE = path.join(root, 'data', 'fb-posts.json');
const RAW = 'https://raw.githubusercontent.com/thesmokiesbrief/smokies-brief/main/';
const SITE = 'thesmokiesbrief.com';
const UA = { 'User-Agent': 'TheSmokiesBrief/1.0 (daily Facebook posts; hello@thesmokiesbrief.com)', Accept: 'application/geo+json' };
const TOWNS = { Gatlinburg: [35.7143, -83.5102], 'Pigeon Forge': [35.7884, -83.5543], Sevierville: [35.8681, -83.5618], 'Wears Valley': [35.7190, -83.6440], Townsend: [35.6748, -83.7552] };
const FREEZE = /^(freeze warning|hard freeze warning|extreme cold warning|wind chill warning)$/i;
const RULE_TOWNS = { gatlinburg: 'Gatlinburg', pigeonforge: 'Pigeon Forge', sevierville: 'Sevierville', county: 'Sevier County' };
const DAILY = { 1: 'week', 2: 'roads', 3: 'rates', 4: 'busy', 5: 'weekend' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clean = s => String(s || '').replace(/&nbsp;|&#9660;|&thinsp;|&mdash;/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\b(Agenda Download|Download|Previous Versions)\b/g, '').replace(/\s+/g, ' ').trim();
const et = (d = new Date()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, mins: +p.hour * 60 + +p.minute, hour: +p.hour, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), dom: +p.day }; };
const etTime = s => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(s));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = d => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
async function get(url, headers = UA) { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }
const readState = () => { try { return Object.assign({ posts: [], rules: [], fails: {} }, JSON.parse(fs.readFileSync(STATE, 'utf8'))); } catch { return { posts: [], rules: [], fails: {} }; } };
const content = () => { const c = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'content.js'), 'utf8'), c); return c.window.CONTENT; };
const hours = (S, kind) => { const p = S.posts.filter(x => x.kind === kind && x.mode === 'live').at(-1); return p ? (Date.now() - new Date(p.at)) / 36e5 : 1e9; };
const out = s => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, s + '\n'); };

// ---- daily posts ----
function daily(type, K) {
  const p = makePosts().find(x => x.t === type); if (!p) return null;
  const N = K.now;
  if (type === 'roads' && !(N.roads || []).length) return null;
  if (type === 'busy' && !K.events.some(e => e.c === 'big' && (e.e || e.d) >= K.today)) return null;
  if (type === 'week' && !(N.week || []).length) return null;
  return { key: type, kind: 'daily', query: 't=' + type, caption: p.caption };
}

// ---- alerts ----
async function freezeAlert(sample) {
  const hits = [];
  if (sample) hits.push({ town: 'Gatlinburg', tag: 'Warning', text: 'Hard Freeze Warning', small: 'Until Wed 10:00 AM' }, { town: 'Pigeon Forge', tag: '17°', text: 'Low of 17° tonight', small: 'Clear and cold' }, { town: 'Townsend', tag: '15°', text: 'Low of 15° tonight', small: 'Clear and cold' });
  else for (const [town, [lat, lon]] of Object.entries(TOWNS)) {
    try {
      const a = await get(`https://api.weather.gov/alerts/active?point=${lat},${lon}`);
      const f = (a.features || []).map(x => x.properties || {}).find(p => FREEZE.test(p.event || '') && p.status === 'Actual' && p.messageType !== 'Cancel');
      if (f) { hits.push({ town, tag: 'Warning', text: f.event, small: f.ends || f.expires ? `Until ${etTime(f.ends || f.expires)}` : '' }); continue; }
      const pt = await get(`https://api.weather.gov/points/${lat},${lon}`);
      const n = ((await get(pt.properties.forecast)).properties.periods || []).find(p => !p.isDaytime);
      if (n && n.temperatureUnit === 'F' && n.temperature <= 20) hits.push({ town, tag: `${n.temperature}°`, text: `Low of ${n.temperature}° ${n.name.toLowerCase()}`, small: n.shortForecast });
    } catch (e) { console.log('Freeze check skipped for one town: ' + e.message); }
  }
  if (!hits.length) return null;
  const warn = hits.some(h => h.tag === 'Warning'), low = Math.min(...hits.map(h => parseInt(h.tag)).filter(n => !isNaN(n)));
  const h1 = warn ? 'Hard freeze tonight in the Smokies' : `Low of ${low}° tonight in the Smokies`;
  const a = { img: 'winter', kick: 'Freeze alert', h1, tagw: 190, rows: hits.slice(0, 4).map(h => [esc(h.tag), esc(h.town), esc(h.text + (h.small ? ' · ' + h.small : '')), h.tag === 'Warning' ? '' : 'warn']), note: '<b>Cabin empty tonight?</b> Have someone check the heat is at 55° or higher, open the cabinet doors under the sinks and leave a slow drip in faucets on outside walls.', credit: 'Source: National Weather Service' };
  const caption = `${h1}. ${hits.map(h => `${h.town}: ${h.text}${h.small ? ` (${h.small})` : ''}`).join('. ')}.\n\nIf your cabin is empty tonight, have someone check that the heat is at 55° or higher, open the cabinet doors under the sinks and leave a slow drip in faucets on outside walls.\n\nFree Cabin Watch alerts email you when this hits your cabin's town: ${SITE}/cabin-watch/\n\n${TAGS} #FreezeWarning`;
  return { key: 'freeze', kind: 'freeze', query: 't=alert&a=' + encodeURIComponent(JSON.stringify(a)), caption };
}

const rad = Math.PI / 180;
const miles = (a, b, c, d) => { const x = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(x)); };
async function outageCount() {
  const outs = await get('https://viewer.sces.net/data/outages.json', { 'User-Agent': UA['User-Agent'] });
  const by = {}; let total = 0;
  for (const o of outs || []) {
    const p = o.outagePoint || {}, n = +o.customersOutNow || 0; if (!n) continue; total += n;
    let best = 'Sevier County', bd = 6; for (const [t, [la, lo]] of Object.entries(TOWNS)) { const d = miles(p.lat, p.lng, la, lo); if (d < bd) { bd = d; best = t; } }
    by[best] = (by[best] || 0) + n;
  }
  return { total, by };
}
async function outageAlert(sample) {
  let c;
  if (sample) c = { total: 1240, by: { Gatlinburg: 610, 'Pigeon Forge': 420, Sevierville: 210 } };
  else {
    c = await outageCount(); if (c.total < 500) return null;
    console.log('Big outage seen; checking again in 15 minutes.'); await sleep(15 * 60e3);
    c = await outageCount(); if (c.total < 500) { console.log('Outage cleared on the second check.'); return null; }
  }
  const round = n => n >= 100 ? Math.round(n / 10) * 10 : n, fmt = n => round(n).toLocaleString('en-US');
  const towns = Object.entries(c.by).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const h1 = `About ${fmt(c.total)} customers without power in Sevier County`;
  const a = { img: 'cabin', kick: 'Power outage', h1, tagw: 190, rows: towns.map(([t, n]) => [fmt(n), esc(t === 'Sevier County' ? 'Elsewhere in the county' : 'Near ' + t), 'customers out right now']), note: '<b>When it’s back:</b> have someone check the hot tub, the fridge and any breakers that tripped.', credit: 'Source: Sevier County Electric System outage map' };
  const caption = `${h1} right now, according to Sevier County Electric, out at least 15 minutes. ${towns.map(([t, n]) => `${t === 'Sevier County' ? 'Elsewhere in the county' : t}: about ${fmt(n)}`).join('. ')}.\n\nIf you have guests in, give them a heads-up. When it's back, have someone check the hot tub, the fridge and any breakers that tripped.\n\nLive outage map: ${SITE}/today/#power\nFree Cabin Watch alerts for your cabin's town: ${SITE}/cabin-watch/\n\n${TAGS} #PowerOutage`;
  return { key: 'outage', kind: 'outage', query: 't=alert&a=' + encodeURIComponent(JSON.stringify(a)), caption };
}

function rulesAlert(S, today, sample) {
  let hit = null;
  if (sample) hit = { town: 'Pigeon Forge', date: today, title: 'City Commission Meeting', str: 'First reading of an ordinance amending short-term rental permit fees and occupancy limits', url: 'https://thesmokiesbrief.com/rules/' };
  else {
    const R = JSON.parse(fs.readFileSync(path.join(root, 'data', 'rules.json'), 'utf8')).towns || {};
    for (const [k, name] of Object.entries(RULE_TOWNS)) for (const g of (R[k] || {}).agendas || []) if (clean(g.str) && g.date >= today && !S.rules.includes(g.url)) { hit = { town: name, date: g.date, title: clean(g.title), str: clean(g.str), url: g.url }; break; }
  }
  if (!hit) return null;
  const item = hit.str.length > 150 ? hit.str.slice(0, 147).replace(/\s+\S*$/, '') + '…' : hit.str;
  const h1 = `Rentals are on the ${hit.town} agenda`;
  const a = { img: 'townhall', kick: 'Rules watch', h1, tagw: 170, rows: [[esc(short(hit.date)), esc(hit.title || 'Meeting agenda'), esc(item)]], note: '<b>Own a rental here?</b> Read the agenda before the meeting. Permit, fee and occupancy changes show up here first, and meetings are open to the public.', credit: `Source: ${esc(hit.town)} meeting agenda` };
  const caption = `A short-term rental item is on the ${hit.town} ${hit.title ? hit.title.replace(/ agenda$/i, '') : 'meeting'} agenda for ${short(hit.date)}:\n\n"${item}"\n\nRead the agenda: ${hit.url}\n\nEvery city and county agenda we watch, free: ${SITE}/rules/\n\n${TAGS} #SevierCounty`;
  return { key: 'rules', kind: 'rules', query: 't=alert&a=' + encodeURIComponent(JSON.stringify(a)), caption, rulesUrl: hit.url };
}

// ---- HighLevel ----
async function fbAccount() {
  const r = await M.api('GET', '/social-media-posting/{loc}/accounts');
  const list = (r.data && r.data.results && r.data.results.accounts) || [];
  const a = list.find(x => x.platform === 'facebook' && /smokies brief/i.test(x.name || '') && !x.isExpired) || list.find(x => x.platform === 'facebook' && /smokies brief/i.test(x.name || ''));
  return { a, list, r };
}

async function plan() {
  const S = readState(), now = et(), K = content(), items = [];
  const sample = MODE === 'draft' && !!FORCE;
  const posted = (kind, key) => S.posts.some(p => p.date === now.date && p.kind === kind && (!key || p.key === key) && p.mode === MODE);
  const failed = key => (S.fails[now.date + '|' + key] || 0) >= 3;
  if (FORCE) {
    if (['week', 'weekend', 'busy', 'roads', 'rates', 'market'].includes(FORCE)) { const d = daily(FORCE, K); if (d) items.push(d); else console.log('No data for that card right now.'); }
    if (FORCE === 'freeze') { const x = await freezeAlert(sample); if (x) items.push(x); }
    if (FORCE === 'outage') { const x = await outageAlert(sample); if (x) items.push(x); }
    if (FORCE === 'rules') { const x = rulesAlert(S, now.date, sample); if (x) items.push(x); }
  } else {
    // Daily post. Waits for the morning data refresh (content.js "today") until 9 a.m., then posts with what's there.
    const type = DAILY[now.wd] || (now.wd === 6 && now.dom <= 7 ? 'market' : null);
    if (type && now.mins >= 6 * 60 + 25 && !posted('daily') && !failed(type)) {
      if (K.today !== now.date && now.hour < 9) console.log('Waiting for the morning data refresh.');
      else if (type === 'roads' && K.today !== now.date) console.log('Park roads data is from yesterday; skipping today\'s roads post.');
      else { const d = daily(type, K); if (d) items.push(d); else console.log(`Nothing to show on the ${type} card today; skipped.`); }
    }
    // One alert a day, 6 a.m. to 10 p.m.
    const alerted = S.posts.some(p => p.date === now.date && p.kind !== 'daily' && p.mode === MODE);
    if (now.hour >= 6 && now.hour < 22 && !alerted) {
      let x = null;
      if (hours(S, 'freeze') >= 48 && !failed('freeze')) x = await freezeAlert(false);
      if (!x && hours(S, 'outage') >= 12 && !failed('outage')) x = await outageAlert(false).catch(e => (console.log('Outage check skipped: ' + e.message), null));
      if (!x && !failed('rules')) x = rulesAlert(S, now.date, false);
      if (x) items.push(x);
    }
  }
  fs.writeFileSync(PLAN, JSON.stringify({ date: now.date, items }, null, 1));
  console.log(`Plan (${MODE}): ${items.length ? items.map(i => i.key).join(', ') : 'nothing due'}`);
  out('need=' + (items.length ? '1' : '0'));
}

function git(cmd) { return execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }).toString(); }
function save(msg, files) {
  git('git config user.name "smokies-brief-bot" && git config user.email "bot@thesmokiesbrief.com"');
  git(`git add -A ${files.join(' ')}`);
  if (!git('git diff --cached --name-only').trim()) return;
  git(`git commit -q -m "${msg}"`);
  for (let i = 0; i < 4; i++) { try { git('git pull -q --rebase --autostash -X theirs origin main && git push -q'); return; } catch (e) { execSync('sleep 5'); } }
  throw new Error('could not save to GitHub');
}

async function post() {
  const P = JSON.parse(fs.readFileSync(PLAN, 'utf8')), S = readState();
  if (!P.items.length) return;
  const { a, list, r } = await fbAccount();
  if (!a) { console.log(`HighLevel accounts call: status ${r.status}; accounts: ${list.map(x => `${x.platform}:${x.name}`).join(', ') || 'none'}`); throw new Error('The Smokies Brief Facebook Page is not connected in HighLevel Social Planner'); }
  const { chromium } = require('playwright');
  const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  const dir = path.join(root, 'posts', 'fb'); fs.mkdirSync(dir, { recursive: true });
  const made = [];
  for (const it of P.items) { const f = `${P.date}-${it.key}${MODE === 'live' ? '' : '-draft'}.jpg`; await renderCard(page, it.query, path.join(dir, f)); made.push({ ...it, file: 'posts/fb/' + f }); console.log('built', f); }
  await browser.close();
  // Facebook fetches the card from GitHub, so it has to be saved there first. Old cards go after 21 days.
  const cut = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
  for (const f of fs.readdirSync(dir)) if (/^\d{4}-\d{2}-\d{2}/.test(f) && f.slice(0, 10) < cut) fs.unlinkSync(path.join(dir, f));
  save(`Facebook cards for ${P.date}`, ['posts/fb']);
  let bad = 0;
  for (const it of made) {
    const url = RAW + it.file;
    for (let i = 0; i < 24; i++) { const h = await fetch(url, { method: 'HEAD' }).catch(() => ({})); if (h.ok) break; await sleep(5000); }
    const body = { accountIds: [a.id], summary: it.caption, media: [{ url, type: 'image/jpeg' }], status: MODE === 'live' ? 'published' : 'draft', type: 'post', userId: USER_ID, facebookPostDetails: { type: 'post' } };
    const res = await M.api('POST', '/social-media-posting/{loc}/posts', body);
    // Live posts come back as just { success: true } and publish a minute or two later, so we look the post up to confirm.
    let p = res.data && res.data.results && res.data.results.post, ok = !!(res.ok && res.data && res.data.success !== false && (!p || p.status !== 'failed')), status = p ? p.status : '';
    if (ok && MODE === 'live') {
      const from = new Date(Date.now() - 15 * 60e3).toISOString();
      for (let i = 0; i < 16; i++) {
        await sleep(15000);
        const L = await M.api('POST', '/social-media-posting/{loc}/posts/list', { type: 'all', accounts: a.id, skip: '0', limit: '20', fromDate: from, toDate: new Date(Date.now() + 60e3).toISOString() });
        const f = ((L.data && L.data.results && L.data.results.posts) || []).find(x => x.summary === it.caption && x.status !== 'draft');
        if (f) { p = f; status = f.status; if (status === 'published' || status === 'failed') break; }
      }
      if (status === 'failed') { ok = false; console.log('HighLevel says: ' + (p.error || 'failed')); }
      else if (status !== 'published') console.log(`Still ${status || 'not listed'} after 4 minutes; check the Page.`);
      else if (p.previewLink) console.log('Live: ' + p.previewLink);
    }
    console.log(`${it.key}: HighLevel ${res.status} ${ok ? 'ok' : 'FAILED'} ${p ? `(post ${p._id}, ${status})` : JSON.stringify(res.data || {}).slice(0, 400)}`);
    if (ok) { S.posts.push({ date: P.date, at: new Date().toISOString(), key: it.key, kind: it.kind, mode: MODE, id: p ? p._id : '', status, file: it.file }); if (it.rulesUrl && MODE === 'live') S.rules.push(it.rulesUrl); }
    else { bad++; const k = P.date + '|' + it.key; S.fails[k] = (S.fails[k] || 0) + 1; }
  }
  S.posts = S.posts.slice(-200); S.rules = S.rules.slice(-200);
  for (const k of Object.keys(S.fails)) if (k.slice(0, 10) < cut) delete S.fails[k];
  fs.writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
  save(`Facebook posts for ${P.date}`, ['data/fb-posts.json']);
  if (bad) throw new Error(`${bad} Facebook post(s) failed`);
}

async function check() {
  const { a, list, r } = await fbAccount();
  console.log(`HighLevel accounts call: status ${r.status}`);
  for (const x of list) console.log(`- ${x.platform}: ${x.name} (${x.type || ''}${x.isExpired ? ', EXPIRED' : ''})`);
  if (!a) throw new Error('The Smokies Brief Facebook Page was not found in HighLevel Social Planner');
  console.log('Facebook Page found: ' + a.name);
}

(STEP === 'post' ? post() : MODE === 'check' ? check() : plan()).catch(e => { console.error('Facebook posts: ' + e.message); process.exit(1); });
