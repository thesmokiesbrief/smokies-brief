// The Monday Brief: builds the weekly email from content.js and sends it. No AI.
// MAIL_PROVIDER (repo variable) picks the sender: "hl" sends through HighLevel (scripts/hl_mail.js) to everyone tagged
// "list: monday brief"; anything else keeps the old Kit path, so switching back is one setting.
// Runs Mondays after the posts job (.github/workflows/posts.yml).
//
// One-time setup (shared with big weekend alerts):
//   GitHub secret   KIT_API_KEY         - Kit > Settings > Developer > V4 API key
//   GitHub variable KIT_WEEKLY_TAG_ID   - the tag your "Monday Brief" form adds to subscribers
// Missing either: the script does nothing. DRY_RUN=1 writes data/weekly-preview.html instead of sending.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'content.js'), 'utf8'), ctx);
const K = ctx.window.CONTENT;
const SITE = process.env.SITE_URL || 'https://thesmokiesbrief.com';
const KEY = process.env.KIT_API_KEY, TAG = parseInt(process.env.KIT_WEEKLY_TAG_ID || '', 10);
const DRY = process.env.DRY_RUN === '1';
const HLM = (process.env.MAIL_PROVIDER || '').toLowerCase() === 'hl';
// TEST_DRAFT=1 saves the email as an unsent Kit draft (no tag, no schedule, not public) so a test can be sent from Kit.
const TEST = process.env.TEST_DRAFT === '1';
const iso = d => d.toISOString().slice(0, 10);
const today = process.env.TODAY || iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = s => { const d = new Date(s + 'T12:00:00Z'); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; };
const range = (s, e) => !e || e === s ? fmt(s) : (s.slice(5, 7) === e.slice(5, 7) ? `${fmt(s)}\u2013${+e.slice(8)}` : `${fmt(s)}\u2013${fmt(e)}`);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const sentPath = path.join(root, 'data', 'weekly-sent.json');
const sent = fs.existsSync(sentPath) ? JSON.parse(fs.readFileSync(sentPath, 'utf8')) : { sent: [] };
if (!DRY && !TEST && !process.env.TEST_TO && sent.sent.includes(today)) { console.log('Already sent today.'); process.exit(0); }
if (!DRY && !HLM && (!KEY || !TAG)) { console.log("Kit isn't connected yet. Skipping the Monday Brief."); process.exit(0); }
if (!DRY && HLM && !process.env.SB_ADMIN_KEY) { console.log('SB_ADMIN_KEY is not set. Skipping the Monday Brief.'); process.exit(0); }
// Optional feature story at the top (data/brief-feature.json), shown only between its from and to dates.
let feature = '';
try {
  const F = JSON.parse(fs.readFileSync(path.join(root, 'data', 'brief-feature.json'), 'utf8'));
  if (F.from && F.to && F.from <= today && today <= F.to) feature = F;
} catch (e) {}

// Only use the daily snapshot (week tiles, roads, busy days) if it's fresh; otherwise leave those parts out.
const ageDays = Math.round((new Date(today + 'T12:00:00Z') - new Date((K.today || '2000-01-01') + 'T12:00:00Z')) / 864e5);
const N = ageDays <= 3 ? (K.now || {}) : {};
if (ageDays > 3) console.log(`Snapshot is ${ageDays} days old; sending calendar and market sections only.`);
const weekEnd = addDays(today, 7), monthOut = addDays(today, 45);
const thisWeek = K.events.filter(e => e.c !== 'meet' && (e.e || e.d) >= today && e.d <= weekEnd);
const bigAhead = K.events.filter(e => ['big', 'conv'].includes(e.c) && e.d > weekEnd && e.d <= monthOut).slice(0, 5);
const m = new Date(today + 'T12:00:00Z').getUTCMonth(), R = K.rates;

const s = 'font-family:Arial,Helvetica,sans-serif;color:#1D2420;';
const h2 = t => `<p style="${s}margin:26px 0 8px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#3E6B57">${t}</p>`;
const li = h => `<li style="margin:0 0 6px">${h}</li>`;
const ul = items => `<ul style="${s}margin:0;padding-left:20px;font-size:15px;line-height:1.55">${items.join('')}</ul>`;
const btn = (t, u) => `<a href="${u}" style="${s}display:inline-block;background:#B9572B;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:999px">${t}</a>`;

// headlines from the last week (scripts/build_headlines.js): the site's top stories first, then the newest
let heads = [];
try {
  const H = JSON.parse(fs.readFileSync(path.join(root, 'data', 'headlines.json'), 'utf8'));
  const recent = (H.items || []).filter(x => x.d >= addDays(today, -7) && x.d <= today);
  heads = [...(H.top || []).map(u => recent.find(x => x.u === u)).filter(Boolean), ...recent].filter((x, i, a) => a.indexOf(x) === i).slice(0, 5);
} catch (e) { console.log('No headlines file; skipping that section.'); }
// Platform Watch (scripts/build_platforms.js): Airbnb, Vrbo and Hospitable updates from the last week
let plats = [];
try {
  const P = JSON.parse(fs.readFileSync(path.join(root, 'data', 'platforms.json'), 'utf8'));
  plats = (P.items || []).filter(x => x.d >= addDays(today, -7) && x.d <= today).slice(0, 4);
} catch (e) { console.log('No Platform Watch file; skipping that section.'); }
const PNAME = { airbnb: 'Airbnb', vrbo: 'Vrbo', hospitable: 'Hospitable' };
// "This week" boxes are hand-picked; drop any whose date label has already passed
const MONS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const past = lbl => { const m = /^([A-Z][a-z]{2}) (\d{1,2})$/.exec(lbl || ''); if (!m || !MONS.includes(m[1])) return false; const y = +today.slice(0, 4), mo = MONS.indexOf(m[1]); let d = `${y}-${String(mo + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`; if (d > addDays(today, 200)) d = `${y - 1}${d.slice(4)}`; return d < today; };
if (N.week) N.week = ageDays > 10 ? [] : N.week.filter(w => !past(w[0]));
// Busy park days: only the ones still ahead (same reader as the site, busy.js)
let busyAhead = '';
try { const bx = { window: {} }; require('vm').runInNewContext(fs.readFileSync(path.join(root, 'busy.js'), 'utf8'), bx); busyAhead = bx.window.SBBusy(N.busyDays, today); } catch (e) { busyAhead = N.busyDays || ''; }
const subject = `The Monday Brief: ${fmt(today)}`;
const preview = [...(N.week || []).map(w => w[1]), ...heads.map(h => h.t)].slice(0, 2).join(' \u00b7 ') || 'This week in the Smokies for cabin owners and hosts.';
const content = `
<div style="${s}max-width:600px;padding-top:18px">
  <a href="${SITE}" style="text-decoration:none"><img src="${SITE}/img/email-header.png" width="600" alt="The Smokies Brief" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;margin:0 0 22px"></a>
  <p style="${s}margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#B9572B">The Monday Brief &middot; ${fmt(today)}</p>
  <p style="${s}margin:0 0 10px;font-size:26px;line-height:1.2;font-family:Georgia,serif">This week in the Smokies</p>
  ${feature ? `<div style="background:#1F3329;border-radius:12px;padding:18px 20px;margin:8px 0 14px"><p style="${s}margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#F2C9A8">${esc(feature.kicker || 'New on the Brief')}</p><p style="${s}margin:0 0 8px;font-size:21px;line-height:1.25;font-family:Georgia,serif;color:#ffffff">${esc(feature.title)}</p><p style="${s}margin:0 0 12px;font-size:15px;line-height:1.55;color:#E8E1D4">${esc(feature.text)}</p>${btn(esc(feature.link_text || 'Read it'), feature.url)}</div>` : ''}
  ${(N.week || []).length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:0 8px">${N.week.map(w => `<tr><td style="${s}width:92px;padding:10px 12px;background:#1F3329;color:#F2C9A8;font-family:Georgia,serif;font-size:20px;border-radius:10px 0 0 10px;white-space:nowrap">${esc(w[0]).replace(/^([A-Z][a-z])([a-z]) /, '$1&zwnj;$2&nbsp;')}</td><td style="${s}padding:10px 14px;background:#FBF8F2;border:1px solid #DCD3C3;border-left:0;border-radius:0 10px 10px 0;font-size:15px">${esc(w[1])}</td></tr>`).join('')}</table>` : ''}
  ${heads.length ? h2('Top headlines') + ul(heads.map(h => li(`<a href="${esc(h.u)}" style="color:#9A4521">${esc(h.t)}</a> <span style="color:#7A817B">(${esc(h.src)})</span>`))) : ''}
  ${plats.length ? h2('Platform changes this week') + ul(plats.map(x => li(`<b>${PNAME[x.p] || ''}:</b> <a href="${esc(x.u)}" style="color:#9A4521">${esc(x.t)}</a> <span style="color:#7A817B">(${esc(x.tag)})</span>`))) + `<p style="${s}margin:6px 0 0;font-size:13px"><a href="${SITE}/platforms/" style="color:#9A4521">Every platform update &rarr;</a></p>` : ''}
  ${thisWeek.length ? h2('On the calendar this week') + ul(thisWeek.map(e => li(`<b>${esc(range(e.d, e.e))}</b> &middot; ${e.u ? `<a href="${esc(e.u)}" style="color:#9A4521">${esc(e.t)}</a>` : esc(e.t)}${e.p ? ` <span style="color:#7A817B">(${esc(e.p)})</span>` : ''}`))) : ''}
  ${bigAhead.length ? h2('Big weekends to price now') + ul(bigAhead.map(e => li(`<b>${esc(range(e.d, e.e))}</b> &middot; ${esc(e.t)}`))) : ''}
  ${(N.roads || []).length ? h2('Park roads') + ul([...N.roads, ...(N.roadsSoon ? [N.roadsSoon] : [])].map(r => li(esc(r)))) : ''}
  ${busyAhead ? `<p style="${s}margin:10px 0 0;font-size:15px"><b>Busiest park days ahead:</b> ${esc(busyAhead)}. Expect full lots and slow traffic, and give guests a heads-up.</p>` : ''}
  ${R ? h2('The market') + `<p style="${s}margin:0;font-size:15px;line-height:1.55">Last year in ${MON[m]}, the average Smokies rental got <b>$${R.adr[m]} a night</b> at <b>${R.occ[m]}% occupancy</b> (${esc(R.season[m].toLowerCase())} season).</p>` : ''}
  <!--WATCH-->
  ${h2('Free this week')}
  ${ul([
    li(`<b>For your guests this week:</b> <a href="${SITE}/host-tools/guest-guide/?src=brief" style="color:#9A4521">a free guest guide</a> with events, weather and park roads for their dates, or a <a href="${SITE}/host-tools/check-in-message/?src=brief" style="color:#9A4521">check-in message</a> with today's info`),
    li(`<a href="${SITE}/posts.html" style="color:#9A4521">Ready-to-post images</a> for your Facebook page or groups`),
    li(`<a href="${SITE}/checklists.html" style="color:#9A4521">Seasonal cabin checklists</a> with what's due now`),
    li(`<a href="${SITE}/today/#power" style="color:#9A4521">Does my cabin have power?</a> Check any address against reported outages`)
  ])}
  <p style="margin:24px 0 8px">${btn('Open today\u2019s Smokies Brief', SITE)}</p>
  <p style="${s}margin:16px 0 0;font-size:12px;color:#7A817B;line-height:1.5">Updated every morning at ${SITE.replace(/^https?:\/\//, '')}. Market numbers: AirROI${R ? ', ' + esc(R.period) : ''}. Forward this to another host who'd want it.</p>
</div>`;

// Permanent Cabin Watch block: a thank-you line for people already on it, a short pitch for everyone else.
const watchBlock = (towns) => towns
  ? `<p style="${s}margin:22px 0 0;font-size:14px;line-height:1.5;color:#4A524C;border-top:1px solid #DCD3C3;padding-top:14px"><b>Cabin Watch is on for ${esc(towns)}.</b> We\u2019ll email you if a hard freeze, a power outage, a big storm, fire risk or a park road closure hits.</p>`
  : `<div style="border:1px solid #DCD3C3;border-radius:12px;padding:16px 18px;margin:24px 0 0;background:#FBF8F2"><p style="${s}margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#B9572B">Free · Cabin Watch</p><p style="${s}margin:0 0 6px;font-size:17px;font-weight:bold">Far from your cabin? Get a heads-up when your town gets hit.</p><p style="${s}margin:0 0 10px;font-size:15px;line-height:1.5">Hard freeze, power out, big storms, fire risk and park road closures, for the town you pick. One email a day at most.</p><a href="${WATCH_URL}" style="color:#9A4521;font-weight:bold">Start Cabin Watch</a></div>`;
let WATCH_URL = SITE + '/cabin-watch/?src=brief';

(async () => {
  if (HLM) {
    const M = require('./hl_mail.js');
    WATCH_URL = M.link('watch', 'brief');
    const pre = `<div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>`;
    const html = M.tagSite(pre + content.replace(/<\/div>\s*$/, M.footer(s, 'You\u2019re getting this because you signed up for the Monday Brief at thesmokiesbrief.com.', 'brief') + '</div>'), 'monday-brief');
    const list = await M.listContacts('list: monday brief');
    const F = await M.api('GET', '/locations/{loc}/customFields');
    const townsId = ((F.data && F.data.customFields) || []).find(f => f.fieldKey === 'contact.cabin_towns')?.id;
    const personal = (c, h) => {
      const onWatch = (c.tags || []).includes('list: cabin watch');
      const t = onWatch ? ((c.customFields || []).find(f => f.id === townsId)?.value || 'your town') : '';
      return h.replace('<!--WATCH-->', watchBlock(t));
    };
    if (DRY) {
      fs.writeFileSync(path.join(root, 'data', 'weekly-preview.html'), `<!doctype html><meta charset="utf-8"><title>${esc(subject)}</title><body style="margin:0;padding:24px;background:#F4EFE6"><p style="font:13px Arial;color:#7A817B">Subject: <b>${esc(subject)}</b></p>${personal({ tags: [] }, html.replace(/\{\{C\}\}/g, 'PREVIEW'))}</body>`);
      console.log(`DRY RUN. Subject: ${subject}. Would send to ${list.length} subscribers.`); return;
    }
    const r = await M.sendAll(list, subject, html, { personalize: personal });
    console.log(`Monday Brief: sent ${r.sent}, failed ${r.failed}${M.testMode ? ' (test addresses only)' : ''}.`);
    if (!M.testMode && r.sent) { sent.sent.push(today); sent.sent = sent.sent.slice(-60); fs.writeFileSync(sentPath, JSON.stringify(sent, null, 1)); }
    if (r.failed && !r.sent) process.exit(1);
    return;
  }
  if (DRY) {
    fs.writeFileSync(path.join(root, 'data', 'weekly-preview.html'), `<!doctype html><meta charset="utf-8"><title>${esc(subject)}</title><body style="margin:0;padding:24px;background:#F4EFE6"><p style="font:13px Arial;color:#7A817B">Subject: <b>${esc(subject)}</b><br>Preview: ${esc(preview)}</p>${content.replace('<!--WATCH-->', watchBlock(''))}</body>`);
    console.log('DRY RUN. Subject:', subject); return;
  }
  // Rollback safety: before a Kit send, bring Kit up to date with HighLevel (new readers in, opt-outs out).
  if (!TEST) { const ok = await require('./hl_to_kit.js').syncBeforeKitSend(); if (!ok) process.exit(1); }
  const kitContent = content.replace('<!--WATCH-->', watchBlock(''));
  const res = await fetch('https://api.kit.com/v4/broadcasts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Kit-Api-Key': KEY },
    body: JSON.stringify(TEST ? { subject: 'TEST: ' + subject, preview_text: preview, description: 'Test draft. Delete after sending a test.', content: kitContent, public: false } : {
      subject, preview_text: preview, description: subject, content: kitContent, public: true,
      published_at: new Date().toISOString(), send_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      subscriber_filter: [{ all: [{ type: 'tag', ids: [TAG] }] }]
    })
  });
  const body = await res.text();
  if (!res.ok) { console.error('Kit error', res.status, body.slice(0, 300)); process.exit(1); }
  if (TEST) { console.log('Test draft saved:', JSON.parse(body).broadcast?.id); return; }
  sent.sent.push(today); sent.sent = sent.sent.slice(-60);
  fs.writeFileSync(sentPath, JSON.stringify(sent, null, 1));
  console.log('Scheduled:', subject);
})();
