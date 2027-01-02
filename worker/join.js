// The Smokies Brief signup service (join.thesmokiesbrief.com), a Cloudflare Worker. No AI, no tracking.
//   POST /signup        the Brief's own forms (Monday Brief, Big weekend alerts, Cabin Watch) -> HighLevel contact + tags
//   GET|POST /u         unsubscribe page (link in every email: /u?c=<contactId>&l=<list>): stop one list, choose lists, or stop everything
//   POST /unsub-email   the privacy page's unsubscribe form (by email address)
//   GET /go             email link redirect: tags the reader's click in HighLevel, then sends them on (/go?c=<id>&l=<key>)
//   POST /admin/hl      HighLevel API pass-through for the site's GitHub jobs (needs ADMIN_KEY)
//   POST /u1            one-click unsubscribe, used by the Unsubscribe button in Gmail and other inboxes
//   POST /resend-hook   bounces and spam complaints from Resend turn that person's email off
//   cron (every 15 min) Cabin Watch welcome emails on day 3 and day 7 (welcome 1 goes out right at signup)
// When a Cabin Watch reader clicks an Againstay or Host Builder link, the team gets an email and the reader is copied
// into the Weak Things sub-account, once per business. A D1 table (binding DB) makes "once" hold even for repeat or
// simultaneous clicks, and retries a step that failed. Brief-only readers are never copied. Contact details never go to the logs.
// Secrets: HL_TOKEN (the Smokies Brief sub-account's private integration key), WT_TOKEN (Weak Things key, contacts only), ADMIN_KEY.
// Vars: LOCATION_ID, WT_LOCATION_ID, TEAM_CONTACT_ID (internal contact that gets lead alerts), FIELDS (JSON: field key -> custom field id),
//       ALLOWED_ORIGINS (comma list), WELCOME_MODE ("live" sends to everyone; anything else only to Mike's +test Gmail
//       addresses), STORE ("own" keeps contacts in D1 and sends through Resend and Buffer, see own.js; anything else uses HighLevel),
//       TEST_TEAM_CONTACT_ID (test stand-in for the team contact, used when the reader is a test address).
import { ownCall, resendHook, importFrom, compareWith } from './own.js';
const HL = 'https://services.leadconnectorhq.com';
const SITE = 'https://thesmokiesbrief.com';
const LISTS = { brief: 'list: monday brief', weekends: 'list: big weekends', watch: 'list: cabin watch' };
const TOWNS = ['Gatlinburg', 'Pigeon Forge', 'Sevierville', 'Wears Valley', 'Pittman Center', 'Kodak', 'Townsend', 'Walland'];
const CARE = { none: 'No one nearby', crew: 'My own cleaner and handyman', manager: 'A management company', self: 'I manage it myself' };
const SOURCES = /^[a-z0-9-]{1,40}$/;
// Where each email link goes, and what a click tells us. "hot" tags start the HighLevel hot-lead workflows.
const LINKS = {
  fullcare: { url: 'https://againstay.com/out-of-state-owners', tags: ['clicked: full care', 'hot: againstay'] },
  cohost: { url: 'https://againstay.com/co-host', tags: ['clicked: co-host', 'hot: againstay'] },
  switching: { url: 'https://againstay.com/switching-managers', tags: ['clicked: switching managers', 'hot: againstay'] },
  againstay: { url: 'https://againstay.com/out-of-state-owners', tags: ['clicked: againstay', 'hot: againstay'] },
  hostbuilder: { url: 'https://thehostbuilder.com/', tags: ['clicked: host builder', 'hot: host builder'] },
  owners: { url: SITE + '/owners/', tags: [] },
  power: { url: SITE + '/#power', tags: [] },
  checklists: { url: SITE + '/checklists.html', tags: [] },
  townsend: { url: SITE + '/owners/#far-away', tags: [] },
  watch: { url: SITE + '/cabin-watch/', tags: [] },
  brief: { url: SITE + '/', tags: [] }
};
const HOT = { 'hot: againstay': 'Againstay', 'hot: host builder': 'The Host Builder' };
const FROM = 'The Smokies Brief <hello@thesmokiesbrief.com>';
const JOIN = 'https://join.thesmokiesbrief.com';

const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...h } });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const okId = (c) => typeof c === 'string' && /^[A-Za-z0-9]{12,40}$/.test(c);

// With STORE=own the same calls are answered by own.js. hlReal always means HighLevel itself (used only to copy contacts over).
const own = (env) => env.STORE === 'own';
const storeEnv = (env) => (own(env) ? { ...env, HL_REAL: env.HL_TOKEN, HL_TOKEN: 'own', WT_TOKEN: 'own-wt' } : env);
async function hl(env, method, path, body, token) {
  if (own(env)) return ownCall(env, method, path, body, token && token === env.WT_TOKEN ? env.WT_LOCATION_ID : env.LOCATION_ID);
  return hlReal(env, method, path, body, token);
}
async function hlReal(env, method, path, body, token) {
  const r = await fetch(HL + path, { method, headers: { authorization: `Bearer ${token || env.HL_TOKEN}`, version: '2021-07-28', accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: r.status, ok: r.ok, data: d };
}

function cors(env, req) {
  const o = req.headers.get('origin') || '';
  const allow = (env.ALLOWED_ORIGINS || SITE).split(',').map((s) => s.trim());
  return allow.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
}

async function readBody(req) {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) return await req.json().catch(() => ({}));
  const f = await req.formData().catch(() => null); if (!f) return {};
  const o = {}; for (const [k, v] of f.entries()) { if (o[k] === undefined) o[k] = v; else o[k] = [].concat(o[k], v); }
  return o;
}
const arr = (v) => (v === undefined || v === null || v === '' ? [] : [].concat(v)).map(String);

function page(title, body) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · The Smokies Brief</title>
<style>body{margin:0;background:#F4EFE6;color:#1F2A24;font:17px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:560px;margin:12vh auto;padding:0 24px}h1{font:500 34px/1.15 Georgia,serif;margin:0 0 14px}a{color:#B4532A}button{font:600 16px system-ui;background:#1F3329;color:#fff;border:0;border-radius:999px;padding:12px 22px;cursor:pointer}.k{font:700 12px system-ui;letter-spacing:.12em;text-transform:uppercase;color:#B4532A}h2{font:500 22px/1.2 Georgia,serif;margin:34px 0 10px}.ck{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1px solid #DDD5C7;border-radius:12px;padding:12px 14px;margin:0 0 10px;cursor:pointer;line-height:1.4}.ck input{width:20px;height:20px;margin:2px 0 0;accent-color:#1F3329;flex:none}.ck span{font-size:15px;color:#4A524C}.ck b{color:#1F2A24;font-size:16px}form button{margin-top:6px}button.alt{background:transparent;color:#1F3329;border:1.5px solid #1F3329}.or{margin:22px 0 4px;font-size:15px;color:#4A524C}</style></head><body><main><p class="k">The Smokies Brief</p>${body}</main></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

async function signup(req, env, ctx) {
  const h = cors(env, req);
  const b = await readBody(req);
  const isForm = !(req.headers.get('content-type') || '').includes('application/json');
  const done = (o, s = 200) => isForm ? Response.redirect(`${SITE}/thanks.html${o.ok ? '' : '?error=1'}`, 303) : json(o, s, h);
  if (b.website) return done({ ok: true }); // honeypot: bots fill the hidden field
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/.test(email)) return done({ ok: false, error: 'Please check your email address.' }, 400);
  const lists = arr(b.lists).filter((l) => LISTS[l]);
  if (!lists.length) lists.push('brief');
  const towns = arr(b.towns).filter((t) => TOWNS.includes(t));
  if (lists.includes('watch') && !towns.length) return done({ ok: false, error: 'Pick the town your cabin is in.' }, 400);
  const care = CARE[String(b.care || '')] || '';
  const zip = /^\d{5}$/.test(String(b.zip || '')) ? String(b.zip) : '';
  const miles = zip && Number.isFinite(+b.miles) && +b.miles > 0 && +b.miles < 9000 ? Math.round(+b.miles) : null;
  const metro = zip ? String(b.metro || '').slice(0, 80) : '';
  const src = SOURCES.test(String(b.src || '')) ? String(b.src) : 'site';
  const group = miles === null ? '' : miles < 300 ? 'Under 300 miles' : miles < 500 ? '300 to 499 miles' : miles < 1000 ? '500 to 999 miles' : '1,000+ miles';
  const F = JSON.parse(env.FIELDS || '{}');
  const cf = [];
  const put = (k, v) => { if (F[k] && v !== '' && v !== null && v !== undefined) cf.push({ id: F[k], value: v }); };
  if (towns.length) put('cabin_towns', towns.join(', '));
  put('home_zip', zip); put('home_metro', metro); put('miles_from_cabin', miles); put('distance_group', group); put('caretaker', care); put('signup_source', src);
  const up = await hl(env, 'POST', '/contacts/upsert', { locationId: env.LOCATION_ID, email, source: 'Smokies Brief site: ' + src, customFields: cf, dndSettings: { Email: { status: 'inactive', message: 'Signed up on thesmokiesbrief.com' } } });
  const id = up.data && up.data.contact && up.data.contact.id;
  const had = (up.data && up.data.contact && up.data.contact.tags) || [];
  if (!up.ok || !id) { console.log('upsert failed', up.status); return done({ ok: false, error: 'Something went wrong. Please try again in a minute.' }, 502); }
  const tags = [...lists.map((l) => LISTS[l]), ...towns.map((t) => 'town: ' + t.toLowerCase()), ...(care ? ['care: ' + care.toLowerCase()] : []), 'source: ' + src];
  // The Cabin Watch welcome workflow starts on the "list: cabin watch" tag, so add it last, after the fields and other tags are saved.
  const first = tags.filter((t) => t !== LISTS.watch);
  const t1 = await hl(env, 'POST', `/contacts/${id}/tags`, { tags: first });
  if (!t1.ok) { console.log('tag write failed', t1.status); return done({ ok: false, error: 'Something went wrong. Please try again in a minute.' }, 502); }
  if (lists.includes('watch')) {
    const t2 = await hl(env, 'POST', `/contacts/${id}/tags`, { tags: [LISTS.watch] });
    if (!t2.ok) { console.log('watch tag write failed', t2.status); return done({ ok: false, error: 'Something went wrong. Please try again in a minute.' }, 502); }
  }
  // Welcome email: Cabin Watch gets the 3-part series (part 1 now); a Brief-only signup gets one short hello.
  const c = { id, email, tags: [...had, ...tags], fields: { cabin_towns: towns.join(', '), caretaker: care } };
  if (lists.includes('watch') && !had.includes(LISTS.watch) && !had.includes('welcome: 1')) {
    if (F.watch_since) await hl(env, 'PUT', `/contacts/${id}`, { customFields: [{ id: F.watch_since, value: new Date().toISOString() }] });
    ctx.waitUntil(sendStep(env, c, 1));
  } else if (!lists.includes('watch') && !Object.values(LISTS).some((t) => had.includes(t)) && !had.includes('welcome: brief')) {
    ctx.waitUntil(sendStep(env, c, 'brief', lists));
  }
  return done({ ok: true, new: !!(up.data && up.data.new) });
}

// Turns off email in HighLevel, removes the list tags, then reads the contact back to make sure both stuck.
async function unsubscribeId(env, id) {
  const r = await hl(env, 'PUT', `/contacts/${id}`, { dndSettings: { Email: { status: 'active', message: 'Unsubscribed on thesmokiesbrief.com' } } });
  if (!r.ok) { console.log('unsub dnd failed', r.status); return false; }
  const t = await hl(env, 'DELETE', `/contacts/${id}/tags`, { tags: Object.values(LISTS) });
  if (!t.ok) { console.log('unsub tag removal failed', t.status); return false; }
  const g = await hl(env, 'GET', `/contacts/${id}`);
  const c = g.ok && g.data && g.data.contact;
  const ok = !!c && ((c.dndSettings || {}).Email || {}).status === 'active' && !Object.values(LISTS).some((l) => (c.tags || []).includes(l));
  if (!ok) console.log('unsub readback did not match');
  return ok;
}

// Removes just some lists (never adds one). Removing the last list turns off email entirely, same as "everything".
async function removeLists(env, id, keys) {
  const tags = keys.map((k) => LISTS[k]);
  const t = await hl(env, 'DELETE', `/contacts/${id}/tags`, { tags });
  if (!t.ok) { console.log('list removal failed', t.status); return false; }
  const g = await hl(env, 'GET', `/contacts/${id}`);
  const c = g.ok && g.data && g.data.contact;
  const ok = !!c && !tags.some((l) => (c.tags || []).includes(l));
  if (!ok) console.log('list removal readback did not match');
  return ok;
}

const NAMES = { brief: 'the Monday Brief', weekends: 'Big weekend alerts', watch: 'Cabin Watch' };
const ABOUT = { brief: 'The week in the Smokies, every Monday morning', weekends: 'A heads-up 30 days before busy weekends', watch: 'Freeze, outage and storm alerts for your cabin\u2019s town' };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const listText = (keys) => keys.map((k) => NAMES[k]).join(keys.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1');

// The link in every email: /u?c=<contactId>&l=<list>. GET only shows a page (mail scanners open links); buttons POST.
async function unsub(req, env, url) {
  const b = req.method === 'POST' ? await readBody(req) : {};
  const c = req.method === 'POST' ? b.c : url.searchParams.get('c');
  const L = req.method === 'POST' ? '' : url.searchParams.get('l');
  if (!okId(c)) return page('Unsubscribe', '<h1>That link is missing a piece.</h1><p>Use the unsubscribe form on our <a href="https://thesmokiesbrief.com/privacy.html#unsubscribe">privacy page</a> instead. It takes your email address.</p>');
  const allForm = (label = 'Unsubscribe me', alt = false) => `<form method="post" action="/u"><input type="hidden" name="c" value="${esc(c)}"><input type="hidden" name="do" value="all"><button${alt ? ' class="alt"' : ''}>${label}</button></form>`;
  const g = await hl(env, 'GET', `/contacts/${c}`);
  const ct = g.ok && g.data && g.data.contact;
  const off = !!ct && (ct.dnd || ((ct.dndSettings || {}).Email || {}).status === 'active');
  const on = ct ? Object.keys(LISTS).filter((k) => (ct.tags || []).includes(LISTS[k])) : [];
  const again = 'Changed your mind? <a href="https://thesmokiesbrief.com/#subscribe">Sign up again</a> any time.';
  const fail = '<h1>That didn\u2019t go through.</h1><p>Please try the button again in a minute, use the form on our <a href="https://thesmokiesbrief.com/privacy.html#unsubscribe">privacy page</a>, or email hello@thesmokiesbrief.com and we\u2019ll take you off by hand.</p>';

  if (req.method === 'POST') {
    if (b.do === 'all' || !ct) return page('Unsubscribed', (await unsubscribeId(env, c)) ? `<h1>You\u2019re unsubscribed.</h1><p>You won\u2019t get any more Smokies Brief emails. ${again}</p>` : fail);
    const keep = arr(b.keep).filter((k) => on.includes(k));
    const drop = on.filter((k) => !keep.includes(k));
    if (!keep.length) return page('Unsubscribed', (await unsubscribeId(env, c)) ? `<h1>You\u2019re unsubscribed.</h1><p>You won\u2019t get any more Smokies Brief emails. ${again}</p>` : fail);
    if (!drop.length) return page('No changes', `<h1>No changes.</h1><p>You\u2019ll keep getting ${listText(keep)}.</p>`);
    return page('Saved', (await removeLists(env, c, drop)) ? `<h1>Done.</h1><p>You won\u2019t get ${listText(drop)} anymore. You\u2019ll still get ${listText(keep)}.</p><p>Want nothing at all?</p>${allForm('Unsubscribe from everything', true)}` : fail);
  }

  // Couldn't read the contact: fall back to the one-button page.
  if (!ct) return page('Unsubscribe', `<h1>Stop all Smokies Brief emails?</h1><p>This stops the Monday Brief, Big weekend alerts and Cabin Watch.</p>${allForm()}`);
  if (off || !on.length) return page('Unsubscribe', `<h1>You\u2019re not getting any Smokies Brief emails.</h1><p>Nothing else to do. ${again}</p>`);
  const boxes = on.map((k) => `<label class="ck"><input type="checkbox" name="keep" value="${k}" checked><span><b>${cap(NAMES[k])}</b><br>${ABOUT[k]}</span></label>`).join('');
  const choose = on.length > 1 ? `<form method="post" action="/u"><input type="hidden" name="c" value="${esc(c)}"><input type="hidden" name="do" value="save">${boxes}<button>Save my choices</button></form><p class="or">Or stop everything:</p>${allForm('Unsubscribe from everything', true)}` : allForm('Stop all Smokies Brief emails');
  if (on.length > 1 && on.includes(L)) {
    const others = on.filter((k) => k !== L);
    return page('Unsubscribe', `<h1>Stop ${NAMES[L]}?</h1><p>You\u2019ll still get ${listText(others)}.</p><form method="post" action="/u"><input type="hidden" name="c" value="${esc(c)}"><input type="hidden" name="do" value="save">${others.map((k) => `<input type="hidden" name="keep" value="${k}">`).join('')}<button>Stop ${NAMES[L]} only</button></form><h2>Or choose which emails you get</h2>${choose}`);
  }
  if (on.length > 1) return page('Your emails', `<h1>Choose your Smokies Brief emails.</h1><p>Uncheck anything you don\u2019t want, then save.</p>${choose}`);
  return page('Unsubscribe', `<h1>Stop ${NAMES[on[0]]}?</h1><p>It\u2019s the only Smokies Brief email you get, so this stops all our emails.</p>${choose}`);
}

// One-click unsubscribe from the inbox's own button (RFC 8058). Only a POST changes anything; a GET goes to the normal page.
async function oneClick(req, env, url) {
  const c = url.searchParams.get('c'), l = url.searchParams.get('l');
  if (req.method !== 'POST') return Response.redirect(`${JOIN}/u${url.search}`, 302);
  if (!okId(c)) return new Response('bad link', { status: 400 });
  const g = await hl(env, 'GET', `/contacts/${c}`); const ct = g.ok && g.data && g.data.contact;
  if (!ct) return new Response(g.status === 404 ? 'ok' : 'try again', { status: g.status === 404 ? 200 : 502 });
  const on = Object.keys(LISTS).filter((k) => (ct.tags || []).includes(LISTS[k]));
  const ok = LISTS[l] && on.some((k) => k !== l) ? await removeLists(env, c, [l]) : await unsubscribeId(env, c);
  return new Response(ok ? 'ok' : 'try again', { status: ok ? 200 : 502 });
}

async function unsubEmail(req, env) {
  const h = cors(env, req);
  const b = await readBody(req);
  const isForm = !(req.headers.get('content-type') || '').includes('application/json');
  const email = String(b.email || '').trim().toLowerCase();
  if (b.website || !email.includes('@')) return isForm ? Response.redirect(SITE + '/privacy.html?unsub=1#unsubscribe', 303) : json({ ok: true }, 200, h);
  const fail = () => isForm ? Response.redirect(SITE + '/privacy.html?unsub=0#unsubscribe', 303) : json({ ok: false }, 502, h);
  const s = await hl(env, 'GET', `/contacts/search/duplicate?locationId=${env.LOCATION_ID}&email=${encodeURIComponent(email)}`);
  if (!s.ok) { console.log('unsub search failed', s.status); return fail(); }
  const id = s.data && s.data.contact && s.data.contact.id;
  if (id && !(await unsubscribeId(env, id))) return fail();
  // Same answer whether or not the address was on a list, so the form can't be used to check who's subscribed.
  return isForm ? Response.redirect(SITE + '/privacy.html?unsub=1#unsubscribe', 303) : json({ ok: true }, 200, h);
}

async function go(req, env, url, ctx) {
  const key = url.searchParams.get('l') || 'brief';
  const L = LINKS[key] || LINKS.brief;
  const c = url.searchParams.get('c');
  const src = SOURCES.test(url.searchParams.get('s') || '') ? url.searchParams.get('s') : 'brief-email';
  const dest = new URL(L.url); dest.searchParams.set('src', src);
  // Link checkers in some inboxes open links before a person does. Only count GETs from real browsers.
  const ua = req.headers.get('user-agent') || '';
  const bot = /bot|crawl|spider|preview|scanner|safelinks|proofpoint|mimecast|barracuda|python|curl|wget|headless/i.test(ua) || !/mozilla/i.test(ua);
  if (okId(c) && L.tags.length && !bot) ctx.waitUntil(clicked(env, c, L, key));
  return Response.redirect(dest.toString(), 302);
}

// A reader clicked a link to one of our businesses. Always tag the click. Then, only for Cabin Watch readers and only
// once per business, copy them into the Weak Things sub-account with a note and email the team.
// The D1 row is the lock: INSERT OR IGNORE lets exactly one click own the handoff; steps that fail are retried on a
// later click, and steps that worked are never repeated. Test addresses use test tags and a test team contact.
const TEST_RE = /^mike\.s\.merrell\+[^@\s]+@gmail\.com$/i;
async function clicked(env, c, L, key, failTest = '') {
  const g = await hl(env, 'GET', `/contacts/${c}`);
  const ct = g.ok && g.data && g.data.contact; if (!ct) return { skipped: 'no contact' };
  const before = ct.tags || [];
  await hl(env, 'POST', `/contacts/${c}/tags`, { tags: L.tags.filter((t) => !HOT[t]) });
  const hot = L.tags.find((t) => HOT[t]);
  if (!hot) return { skipped: 'not a business link' };
  if (before.includes('internal: team')) return { skipped: 'team' };
  if (!before.includes(LISTS.watch)) return { skipped: 'not on cabin watch' }; // Brief-only readers are never copied
  if (((ct.dndSettings || {}).Email || {}).status === 'active' || ct.dnd) return { skipped: 'unsubscribed' };
  if (!env.DB) return { skipped: 'no handoff table' };
  const biz = HOT[hot], now = Date.now(), test = TEST_RE.test(ct.email || '');
  const fail = test ? String(failTest || '') : ''; // admin tests only: pretend a step failed (copy, note or notify)
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO handoffs (contact_id, biz, state, updated) VALUES (?, ?, ?, ?)').bind(c, biz, 'pending', now).run();
  if (!ins.meta.changes) {
    // Someone else owns it, unless it failed earlier or a run died partway (pending for over 10 minutes).
    const claim = await env.DB.prepare("UPDATE handoffs SET state = 'pending', updated = ? WHERE contact_id = ? AND biz = ? AND (state = 'failed' OR (state = 'pending' AND updated < ?))").bind(now, c, biz, now - 6e5).run();
    if (!claim.meta.changes) return { skipped: 'already handed off' };
  }
  const row = await env.DB.prepare('SELECT copied, noted, notified FROM handoffs WHERE contact_id = ? AND biz = ?').bind(c, biz).first();
  const step = async (col) => env.DB.prepare(`UPDATE handoffs SET ${col} = 1, updated = ? WHERE contact_id = ? AND biz = ?`).bind(Date.now(), c, biz).run();
  const F = JSON.parse(env.FIELDS || '{}'), byId = Object.fromEntries(Object.entries(F).map(([k, v]) => [v, k]));
  const fv = {}; for (const f of ct.customFields || []) if (byId[f.id]) fv[byId[f.id]] = f.value;
  const leadTag = (biz === 'Againstay' ? 'lead: againstay' : 'lead: host builder') + (test ? ' test' : '');
  let ok = true, copied = row.copied ? 'copied into Weak Things (tag "' + leadTag + '")' : '';
  if (!env.WT_TOKEN || !env.WT_LOCATION_ID) { ok = false; copied = 'not copied (no Weak Things key)'; }
  else if (!row.copied || !row.noted) {
    const towns = String(fv.cabin_towns || '').split(', ').filter(Boolean);
    const u = await hl(env, 'POST', '/contacts/upsert', { locationId: env.WT_LOCATION_ID, email: ct.email, source: 'The Smokies Brief' + (test ? ' (test)' : ''), tags: [test ? 'from: smokies brief test' : 'from: smokies brief', leadTag, ...towns.map((t) => 'cabin town: ' + t.toLowerCase())] }, env.WT_TOKEN);
    const wid = fail === 'copy' ? null : u.ok && u.data && u.data.contact && u.data.contact.id;
    if (!wid) { ok = false; copied = 'copy to Weak Things failed (' + u.status + ')'; }
    else {
      if (!row.copied) await step('copied');
      copied = 'copied into Weak Things (tag "' + leadTag + '")';
      if (!row.noted) {
        const n = await hl(env, 'POST', `/contacts/${wid}/notes`, { body: `From The Smokies Brief${test ? ' (TEST)' : ''}. Clicked: ${key} (${biz}).\nCabin town: ${fv.cabin_towns || 'not given'}\nWho looks after it: ${fv.caretaker || 'not given'}\nHome ZIP: ${fv.home_zip || 'not given'}${fv.home_metro ? ' (' + fv.home_metro + ')' : ''}${fv.miles_from_cabin ? ', about ' + fv.miles_from_cabin + ' miles away' : ''}\nSigned up from: ${fv.signup_source || 'site'}\nThey agreed to an occasional note from our businesses when they signed up for the Brief. One friendly email, please.` }, env.WT_TOKEN);
        if (n.ok && fail !== 'note') await step('noted'); else { ok = false; copied += ', note failed (' + n.status + ')'; }
      }
    }
  }
  const team = test ? env.TEST_TEAM_CONTACT_ID : env.TEAM_CONTACT_ID;
  if (!row.notified) {
    if (!team) ok = false;
    else {
      const rows = [['Email', ct.email], ['Clicked', `${key} (${biz})`], ['Cabin town', fv.cabin_towns], ['Who looks after it', fv.caretaker], ['Home ZIP', fv.home_zip], ['Home metro', fv.home_metro], ['Miles from cabin', fv.miles_from_cabin], ['Signed up from', fv.signup_source], ['Weak Things', copied]];
      const html = `<div style="font-family:Arial,sans-serif;color:#1D2420;max-width:560px"><p style="font-size:18px;font-weight:bold;margin:0 0 10px">${test ? 'TEST: ' : ''}A Smokies Brief reader clicked through to ${esc(biz)}.</p><table cellpadding="6" style="border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="color:#7A817B;border-bottom:1px solid #eee">${esc(k)}</td><td style="border-bottom:1px solid #eee"><b>${esc(v || '\u2014')}</b></td></tr>`).join('')}</table><p style="font-size:13px;color:#7A817B">Sent by join.thesmokiesbrief.com. One alert per reader per business.</p></div>`;
      const m = await hl(env, 'POST', '/conversations/messages', { type: 'Email', contactId: team, emailFrom: FROM, subject: `${test ? 'TEST ' : ''}Smokies Brief lead for ${biz}: ${fv.cabin_towns || 'town not given'}`, html });
      if (m.ok && fail !== 'notify') await step('notified'); else { ok = false; console.log('team alert failed', m.status); }
    }
  }
  await env.DB.prepare('UPDATE handoffs SET state = ?, tries = tries + 1, updated = ? WHERE contact_id = ? AND biz = ?').bind(ok ? 'done' : 'failed', Date.now(), c, biz).run();
  if (ok) await hl(env, 'POST', `/contacts/${c}/tags`, { tags: [hot] });
  return { handoff: ok ? 'done' : 'failed' };
}

// ---------- welcome emails ----------
const golink = (c, l, s) => `${JOIN}/go?c=${c}&l=${l}&s=${s}`;
const st = 'font-family:Arial,Helvetica,sans-serif;color:#1D2420;';
const P = (h) => `<p style="${st}margin:0 0 14px;font-size:16px;line-height:1.6">${h}</p>`;
const A = (href, t) => `<a href="${href}" style="color:#9A4521">${t}</a>`;
const BTN = (href, t) => `<p style="margin:20px 0"><a href="${href}" style="${st}display:inline-block;background:#B9572B;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:999px">${t}</a></p>`;
const LI = (items) => `<ul style="${st}margin:0 0 16px;padding-left:20px;font-size:16px;line-height:1.6">${items.map((i) => `<li style="margin:0 0 8px">${i}</li>`).join('')}</ul>`;
function shell(c, kicker, title, inner, publisher, list = 'watch') {
  return `<div style="${st}max-width:600px;padding-top:18px">
  <a href="${golink(c.id, 'brief', 'welcome')}" style="text-decoration:none"><img src="${SITE}/img/email-header.png" width="600" alt="The Smokies Brief" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;margin:0 0 22px"></a>
  <p style="${st}margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${publisher ? '#7A817B' : '#3E6B57'}">${kicker}</p>
  <p style="${st}margin:0 0 16px;font-size:26px;line-height:1.2;font-family:Georgia,serif">${title}</p>
  ${inner}
  <p style="${st}margin:26px 0 0;font-size:12px;color:#7A817B;line-height:1.5">You're getting this because you signed up at thesmokiesbrief.com. ${A(`${JOIN}/u?c=${c.id}&l=${list}`, 'Unsubscribe from ' + NAMES[list])} or ${A(`${JOIN}/u?c=${c.id}`, 'choose which emails you get')}. The Smokies Brief, PO Box 115, Alcoa, TN 37701.</p>
</div>`;
}
const townsOf = (c) => { const t = String((c.fields && c.fields.cabin_towns) || '').split(', ').filter(Boolean); return !t.length ? 'your town' : t.length === 1 ? t[0] : t.slice(0, -1).join(', ') + ' and ' + t.at(-1); };
function welcome(c, step, lists = []) {
  const T = townsOf(c), care = String((c.fields && c.fields.caretaker) || '').toLowerCase(), wantsBrief = (c.tags || []).includes(LISTS.brief) || lists.includes('brief');
  if (step === 'brief') {
    const wk = lists.includes('weekends') && !lists.includes('brief');
    return { subject: wk ? 'You\u2019re on the big weekend alerts' : 'Welcome to The Smokies Brief', html: shell(c, 'Welcome', wk ? 'You\u2019ll hear from us 30 days out.' : 'Thanks for signing up.', [
      P(wk ? 'Thirty days before every big weekend, holiday and convention in the Smokies, you\u2019ll get a short email with last year\u2019s average rate for that month and a quick pricing checklist.' : 'Every Monday morning you\u2019ll get the week in the Smokies for cabin owners and hosts: the news that matters, Rules Watch, big weekends to price for and the market numbers. Five minutes, free.'),
      P(`Add hello@thesmokiesbrief.com to your contacts so we don\u2019t land in spam. If your cabin is far from home, try ${A(golink(c.id, 'watch', 'welcome-brief'), 'Cabin Watch')}: a free heads-up when a freeze, outage or storm hits your town.`),
      P('Mike Merrell<br><span style="color:#7A817B">The Smokies Brief</span>')
    ].join(''), false, wk ? 'weekends' : 'brief') };
  }
  if (step === 1) return { subject: `You\u2019re on Cabin Watch for ${T}`, html: shell(c, 'Cabin Watch', 'You\u2019re on the watch list.', [
    P(`When one of these hits ${esc(T)}, we\u2019ll send you a short email. One a day at most, only when it matters.`),
    LI(['<b>Hard freeze:</b> a freeze warning, or a forecast low of 20\u00b0 or colder', '<b>Power out:</b> an outage of 50 or more customers near your town that\u2019s still on the Sevier County Electric map 15 minutes after we first see it', '<b>Big storms:</b> severe thunderstorm, high wind, flood and winter storm warnings', '<b>Fire risk:</b> red flag warnings for high fire danger, and burn-permit suspensions', '<b>Park roads:</b> closures on the park roads near your town']),
    wantsBrief ? P('The Monday Brief comes every Monday morning too, with the week\u2019s news, rules and numbers for Smokies cabin owners.') : '',
    P('Two things worth doing today:'),
    LI(['Add hello@thesmokiesbrief.com to your contacts so an alert never lands in spam.', 'Make sure someone near the cabin has a key and knows where the water shutoff is. Our alerts are only as good as the person you can call.']),
    P('Mike Merrell<br><span style="color:#7A817B">The Smokies Brief</span>')
  ].join('')) };
  if (step === 2) return { subject: 'When Cabin Watch emails you, here\u2019s what to do', html: shell(c, 'Cabin Watch', 'Save this one for the next alert.', [
    P('Most problems at a far-away cabin aren\u2019t the storm itself. It\u2019s the days nobody knows. Here\u2019s the short version of what to ask your person on the ground to do.'),
    LI(['<b>Hard freeze:</b> heat set to at least 55\u00b0, cabinet doors open under the sinks, a slow drip in the faucets on outside walls. If the cabin is empty for a while, shut off the water and open the taps.', '<b>Power out:</b> check the ' + A(golink(c.id, 'power', 'welcome-2'), 'outage map on the Brief') + '. Once it\u2019s back, have someone check the hot tub, the fridge and any breakers that tripped.', '<b>Big storms:</b> trees on the driveway or roof, water in the crawl space, and the gutters.', '<b>Fire risk:</b> during a red flag warning or a burn-permit suspension, ask guests not to burn anything outdoors, and put away the fire pit if you have one.', '<b>Park roads:</b> give upcoming guests a heads-up so they plan another route.']),
    P(`Our ${A(golink(c.id, 'checklists', 'welcome-2'), 'seasonal cabin checklists')} cover the rest, and you can send one to your cleaner or handyman in one tap.`),
    P('Mike Merrell<br><span style="color:#7A817B">The Smokies Brief</span>')
  ].join('')) };
  // Day 7: one note from our publisher's businesses, matched to who looks after the cabin
  const src = 'welcome-7';
  const v = care.startsWith('no one') ? { s: 'No one nearby to check on your cabin?', b: [P('When you signed up, you told us no one nearby checks on your cabin. That\u2019s the most common answer we hear from owners who live far away.'), P('Leora and I live in Blount County and host six cabins of our own in Sevier County. Our business, Againstay, does full care for owners who live away: cleaning, guest messages, repairs, and freeze and storm checks. Full care starts at $549 a month.'), BTN(golink(c.id, 'fullcare', src), 'See how full care works')] }
    : care.startsWith('my own') ? { s: 'You\u2019ve got a cleaner and a handyman. Who runs the show?', b: [P('You told us you have your own cleaner and handyman. That\u2019s a good setup. The hard part is usually everything in between: guest messages, scheduling, and checking the cabin after a storm.'), P('Our business, Againstay, has a co-host plan for exactly this: you keep your crew, and we handle guest messages, pricing, the calendar and your Airbnb and Vrbo listings. Co-host starts at $349 a month.'), BTN(golink(c.id, 'cohost', src), 'See how co-hosting works')] }
    : care.startsWith('a management') ? { s: 'Is your management company still the right fit?', b: [P('You told us a management company looks after your cabin. If it\u2019s working, that\u2019s great, and you can skip this one.'), P('If you\u2019ve wondered whether you could do better, our business, Againstay, wrote up what switching managers involves: what to check in your contract, and how to keep your listing, reviews and future bookings.'), BTN(golink(c.id, 'switching', src), 'Read: switching managers')] }
    : care.startsWith('i manage') ? { s: 'Tired of paying booking fees on every stay?', b: [P('You told us you manage your cabin yourself. Then you know what the Airbnb and Vrbo fees add up to.'), P('Our business, The Host Builder, builds your cabin its own booking website, so repeat guests can book with you directly. It\u2019s $799 once.'), BTN(golink(c.id, 'hostbuilder', src), 'See The Host Builder')] }
    : { s: 'Far from your cabin? Two ways we can help.', b: [P('Our family runs two businesses for Smokies cabin owners, and this is the one email in your welcome series about them.'), P(`${A(golink(c.id, 'againstay', src), 'Againstay')} is cabin care for owners who live away. Full care, with cleaning, repairs, and freeze and storm checks, starts at $549 a month. Co-host, where you keep your own crew, starts at $349 a month.`), P(`${A(golink(c.id, 'hostbuilder', src), 'The Host Builder')} builds your cabin its own booking website for $799 once.`)] };
  return { subject: v.s, html: shell(c, 'From our publisher', v.s, [...v.b, P('<span style="color:#7A817B;font-size:14px">Againstay and The Host Builder are run by the family that publishes The Smokies Brief. This is the only note like this in your welcome emails. Cabin Watch and the Brief stay the same either way.</span>'), P('Mike Merrell')].join(''), true) };
}
// Welcome emails go to everyone only when WELCOME_MODE is exactly "live"; otherwise only to Mike's +test Gmail addresses.
const isTest = (env, email) => env.WELCOME_MODE === 'live' || TEST_RE.test(email || '');
async function sendStep(env, c, step, lists) {
  if (!isTest(env, c.email)) return { skipped: 'test mode' };
  const m = welcome(c, step, lists);
  const r = await hl(env, 'POST', '/conversations/messages', { type: 'Email', contactId: c.id, emailFrom: FROM, subject: m.subject, html: m.html });
  if (r.ok) await hl(env, 'POST', `/contacts/${c.id}/tags`, { tags: ['welcome: ' + step] });
  else console.log('welcome send failed', step, r.status);
  return { ok: r.ok, status: r.status };
}
// Private totals for Merrell HQ. Counts only, never names or emails. Leaves out the team, Mike's own address and test contacts.
const OWN = /^(mike\.s\.merrell(\+[^@]*)?@gmail\.com|leoraandmike@gmail\.com|hello@thesmokiesbrief\.com)$/i;
async function stats(req, env) {
  if (!env.STATS_KEY || req.headers.get('x-stats-key') !== env.STATS_KEY) return json({ ok: false }, 403);
  const counts = {}; let total = 0, unsubscribed = 0, last7 = 0, pages = 0; const wk = Date.now() - 7 * 864e5;
  let searchAfter;
  for (; pages < 40; pages++) {
    const body = { locationId: env.LOCATION_ID, pageLimit: 500, ...(searchAfter ? { searchAfter } : { page: 1 }) };
    const r = await hl(env, 'POST', '/contacts/search', body);
    if (!r.ok) return json({ ok: false, error: 'HighLevel ' + r.status }, 502);
    const list = (r.data && r.data.contacts) || [];
    for (const ct of list) {
      const tags = ct.tags || [];
      if (tags.includes('internal: team') || OWN.test(ct.email || '')) continue;
      const lists = Object.values(LISTS).filter((t) => tags.includes(t));
      if (!lists.length) continue;
      if (ct.dnd || ((ct.dndSettings || {}).Email || {}).status === 'active') { unsubscribed++; continue; }
      total++; for (const t of lists) counts[t] = (counts[t] || 0) + 1;
      if (Date.parse(ct.dateAdded || '') > wk) last7++;
    }
    if (list.length < 500) break;
    searchAfter = list[list.length - 1].searchAfter; if (!searchAfter) break;
  }
  let lastSend = null;
  try {
    const [w, a] = await Promise.all(['weekly-sent.json', 'alerts-sent.json'].map((f) => fetch('https://raw.githubusercontent.com/thesmokiesbrief/smokies-brief/main/data/' + f).then((x) => (x.ok ? x.json() : {})).catch(() => ({}))));
    const d = [...(w.sent || []).slice(-1), (a.last || {}).date].filter(Boolean).sort().pop();
    if (d) lastSend = d + 'T11:00:00Z';
  } catch (e) {}
  return json({ ok: true, provider: own(env) ? 'own' : 'highlevel', live: env.WELCOME_MODE === 'live', total, last7, unsubscribed, tags: Object.entries(counts).map(([name, n]) => ({ name, n })), lastSend, at: new Date().toISOString() });
}
async function runWelcome(env) {
  const F = JSON.parse(env.FIELDS || '{}'); const byId = Object.fromEntries(Object.entries(F).map(([k, v]) => [v, k]));
  const now = Date.now(); let sent = 0;
  for (let page = 1; page <= 50; page++) {
    const r = await hl(env, 'POST', '/contacts/search', { locationId: env.LOCATION_ID, page, pageLimit: 100, filters: [{ field: 'tags', operator: 'contains', value: LISTS.watch }] });
    const list = (r.ok && r.data && r.data.contacts) || [];
    for (const ct of list) {
      const tags = ct.tags || [];
      if (!tags.includes(LISTS.watch) || tags.includes('internal: team') || ct.dnd || ((ct.dndSettings || {}).Email || {}).status === 'active') continue;
      const fv = {}; for (const f of ct.customFields || []) if (byId[f.id]) fv[byId[f.id]] = f.value;
      const since = Date.parse(fv.watch_since || ct.dateAdded || '') || now;
      const days = (now - since) / 864e5;
      const c = { id: ct.id, email: ct.email, tags, fields: fv };
      let step = 0;
      if (tags.includes('welcome: 1') && !tags.includes('welcome: 2') && days >= 3) step = 2;
      else if (tags.includes('welcome: 2') && !tags.includes('welcome: 3') && days >= 7) step = 3;
      if (step) { const s = await sendStep(env, c, step); if (s.ok) sent++; }
    }
    if (list.length < 100) break;
  }
  return sent;
}

async function admin(req, env) {
  if (!env.ADMIN_KEY || req.headers.get('x-admin-key') !== env.ADMIN_KEY) return json({ error: 'not allowed' }, 403);
  const b = await req.json().catch(() => ({}));
  const method = String(b.method || 'GET').toUpperCase();
  const path = String(b.path || '');
  if (!path.startsWith('/') || path.includes('..') || !['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return json({ error: 'bad request' }, 400);
  if (!env.HL_TOKEN) return json({ error: 'HL_TOKEN is not set yet' }, 503);
  if (path === '/_import' || path === '/_compare') { // copy contacts over from HighLevel, or count the differences (never shows who)
    const tok = own(env) ? env.HL_REAL : env.HL_TOKEN; if (!tok || !env.DB) return json({ error: 'HighLevel key or database missing' }, 503);
    const call = (m, p, x) => hlReal(env, m, p, x, tok);
    return json(path === '/_import' ? await importFrom(env, call, env.LOCATION_ID, own(env)) : await compareWith(env, call, env.LOCATION_ID));
  }
  if (path === '/_welcome') { // test a welcome email: { body: { contactId, step } }
    const g = await hl(env, 'GET', `/contacts/${b.body.contactId}`); const ct = g.data && g.data.contact; if (!ct) return json({ error: 'no contact' }, 404);
    const F = JSON.parse(env.FIELDS || '{}'), byId = Object.fromEntries(Object.entries(F).map(([k, v]) => [v, k])); const fv = {}; for (const f of ct.customFields || []) if (byId[f.id]) fv[byId[f.id]] = f.value;
    return json(await sendStep(env, { id: ct.id, email: ct.email, tags: ct.tags || [], fields: fv }, b.body.step, b.body.lists || []));
  }
  if (path === '/_welcome_run') return json({ sent: await runWelcome(env) });
  if (path === '/_state') { // Cabin Watch state for the GitHub job: { body: { key, value? } }. Keys: watch-live, watch-test.
    const k = String((b.body && b.body.key) || ''); if (!/^watch-(live|test)$/.test(k) || !env.DB) return json({ error: 'bad request' }, 400);
    if (b.body.value === undefined) { const r = await env.DB.prepare('SELECT v, updated FROM kv WHERE k = ?').bind(k).first(); return json({ ok: true, value: r ? JSON.parse(r.v) : null, updated: r ? r.updated : null }); }
    await env.DB.prepare('INSERT INTO kv (k, v, updated) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated = excluded.updated').bind(k, JSON.stringify(b.body.value), Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/_click') { // test the business-click handoff without the redirect: { body: { contactId, key } }
    const L = LINKS[b.body && b.body.key]; if (!L || !okId(b.body.contactId)) return json({ error: 'bad request' }, 400);
    return json(await clicked(env, b.body.contactId, L, b.body.key, b.body.fail));
  }
  const wt = b.account === 'wt';
  if (wt && !env.WT_TOKEN) return json({ error: 'WT_TOKEN is not set yet' }, 503);
  const loc = wt ? env.WT_LOCATION_ID : env.LOCATION_ID;
  const body = b.body === undefined || b.body === null ? undefined : JSON.parse(JSON.stringify(b.body).split('{loc}').join(loc));
  const r = await hl(env, method, path.replace('{loc}', loc), body, wt ? env.WT_TOKEN : undefined);
  return json(r, 200);
}

export default {
  async scheduled(event, env, ctx) { env = storeEnv(env); ctx.waitUntil(runWelcome(env).then((n) => console.log('welcome emails sent', n))); },
  async fetch(req, env, ctx) {
    env = storeEnv(env);
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, req) });
    try {
      if (url.pathname === '/signup' && req.method === 'POST') return await signup(req, env, ctx);
      if (url.pathname === '/u1') return await oneClick(req, env, url);
      if (url.pathname === '/resend-hook' && req.method === 'POST') return await resendHook(req, env);
      if (url.pathname === '/u') return await unsub(req, env, url);
      if (url.pathname === '/unsub-email' && req.method === 'POST') return await unsubEmail(req, env);
      if (url.pathname === '/go') return await go(req, env, url, ctx);
      if (url.pathname === '/admin/hl' && req.method === 'POST') return await admin(req, env);
      if (url.pathname === '/stats') return await stats(req, env);
      if (url.pathname === '/health') return json({ ok: true, connected: !!env.HL_TOKEN, store: own(env) ? 'own' : 'highlevel' });
      return Response.redirect(SITE + '/', 302);
    } catch (e) {
      console.log('error', e && e.message);
      return json({ ok: false, error: 'Something went wrong. Please try again in a minute.' }, 500, cors(env, req));
    }
  }
};
