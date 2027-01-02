// The Smokies Brief's own contact store and sender. Used by join.js when the variable STORE is "own".
// It answers the same calls join.js and the GitHub jobs already make (contacts, tags, search, email, Facebook posts),
// so nothing else has to change. Contacts live in D1 (binding DB), email goes out through Resend, Facebook posts through Buffer.
// Contact ids are kept from HighLevel, so unsubscribe links in emails already sent keep working.
// Secrets: RESEND_KEY, RESEND_HOOK_SECRET (bounces and spam complaints), BUFFER_KEY. Vars: BUFFER_CHANNEL, MIRROR.
// Nothing here ever logs an email address.
const JOIN = 'https://join.thesmokiesbrief.com';
const DDL = [
  'CREATE TABLE IF NOT EXISTS c_people (id TEXT PRIMARY KEY, loc TEXT NOT NULL, email TEXT NOT NULL, source TEXT, off INTEGER NOT NULL DEFAULT 0, off_all INTEGER NOT NULL DEFAULT 0, off_why TEXT, hl INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (loc, email))',
  'CREATE TABLE IF NOT EXISTS c_tags (id TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (id, tag))',
  'CREATE INDEX IF NOT EXISTS c_tags_tag ON c_tags (tag, id)',
  'CREATE TABLE IF NOT EXISTS c_fields (id TEXT NOT NULL, field TEXT NOT NULL, value TEXT, PRIMARY KEY (id, field))',
  'CREATE TABLE IF NOT EXISTS c_notes (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, body TEXT, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS c_sends (k TEXT PRIMARY KEY, id TEXT NOT NULL, subject TEXT, state TEXT NOT NULL, mail_id TEXT, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS c_fb (k TEXT PRIMARY KEY, post_id TEXT, summary TEXT, state TEXT NOT NULL, at INTEGER NOT NULL)'
];
const ready = new WeakMap();
export async function setup(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch(DDL.map((q) => env.DB.prepare(q))); ready.set(env.DB, 1);
}
const res = (status, data) => ({ status, ok: status >= 200 && status < 300, data });
const bad = (status, message) => res(status, { message });
const low = (s) => String(s || '').trim().toLowerCase();
const newId = () => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let o = ''; while (o.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && o.length < 20) o += A[b % 62]; return o; };
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const marks = (n) => Array(n).fill('?').join(',');

async function shape(env, rows) {
  const out = [];
  for (let i = 0; i < rows.length; i += 90) { // D1 allows 100 values per query
    const part = rows.slice(i, i + 90), ids = part.map((r) => r.id), T = {}, F = {};
    const [t, f] = await env.DB.batch([env.DB.prepare(`SELECT id, tag FROM c_tags WHERE id IN (${marks(ids.length)}) ORDER BY rowid`).bind(...ids), env.DB.prepare(`SELECT id, field, value FROM c_fields WHERE id IN (${marks(ids.length)})`).bind(...ids)]);
    for (const x of t.results) (T[x.id] = T[x.id] || []).push(x.tag);
    for (const x of f.results) (F[x.id] = F[x.id] || []).push({ id: x.field, value: x.value });
    for (const r of part) out.push({ id: r.id, locationId: r.loc, email: r.email, source: r.source || '', tags: T[r.id] || [], customFields: F[r.id] || [], dnd: !!r.off_all, dndSettings: { Email: { status: r.off ? 'active' : 'inactive', message: r.off_why || '' } }, dateAdded: new Date(r.added).toISOString(), dateUpdated: new Date(r.updated).toISOString() });
  }
  return out;
}
const byId = (env, id) => env.DB.prepare('SELECT * FROM c_people WHERE id = ?').bind(id).first();

// Everything one write changes goes in one batch, so a contact is never half saved.
function changes(env, id, b, at) {
  const q = [], P = (s, ...v) => q.push(env.DB.prepare(s).bind(...v));
  const e = (b.dndSettings || {}).Email;
  if (e && (e.status === 'active' || e.status === 'inactive')) P('UPDATE c_people SET off = ?, off_why = ? WHERE id = ?', e.status === 'active' ? 1 : 0, String(e.message || '').slice(0, 200), id);
  for (const f of b.customFields || []) if (f && f.id) P('INSERT INTO c_fields (id, field, value) VALUES (?, ?, ?) ON CONFLICT (id, field) DO UPDATE SET value = excluded.value', id, String(f.id), String(f.value ?? f.field_value ?? ''));
  for (const t of b.tags || []) if (low(t)) P('INSERT OR IGNORE INTO c_tags (id, tag) VALUES (?, ?)', id, low(t));
  P('UPDATE c_people SET updated = ? WHERE id = ?', at, id);
  return q;
}

// While HighLevel is still the undo, a stop (or a fresh yes) is copied there too. Best effort: it never blocks the reader.
async function mirror(env, row, off) {
  if (env.MIRROR !== 'yes' || !row || !row.hl || !env.HL_REAL) return;
  try {
    const H = { authorization: `Bearer ${env.HL_REAL}`, version: '2021-07-28', accept: 'application/json', 'content-type': 'application/json' };
    const r = await fetch(`https://services.leadconnectorhq.com/contacts/${row.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ dndSettings: { Email: { status: off ? 'active' : 'inactive', message: off ? 'Unsubscribed on thesmokiesbrief.com' : 'Signed up again on thesmokiesbrief.com' } } }) });
    if (!r.ok) console.log('mirror failed', r.status);
  } catch { console.log('mirror failed'); }
}

export async function ownCall(env, method, path, body, loc) {
  await setup(env);
  const at = Date.now(), b = body || {}, u = new URL('https://x' + path), p = u.pathname;
  let m;
  if (p.startsWith('/social-media-posting/')) return social(env, method, p, b);
  if (method === 'POST' && p === '/contacts/upsert') {
    const email = low(b.email), L = b.locationId || loc; if (!email.includes('@')) return bad(422, 'email is required');
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO c_people (id, loc, email, source, added, updated) VALUES (?, ?, ?, ?, ?, ?)').bind(newId(), L, email, String(b.source || '').slice(0, 120), at, at).run();
    const row = await env.DB.prepare('SELECT * FROM c_people WHERE loc = ? AND email = ?').bind(L, email).first();
    await env.DB.batch(changes(env, row.id, b, at));
    const e = (b.dndSettings || {}).Email; if (e && e.status === 'inactive' && row.off) await mirror(env, row, false);
    return res(ins.meta.changes ? 201 : 200, { new: !!ins.meta.changes, contact: (await shape(env, [await byId(env, row.id)]))[0] });
  }
  if (method === 'GET' && p === '/contacts/search/duplicate') {
    const row = await env.DB.prepare('SELECT * FROM c_people WHERE loc = ? AND email = ?').bind(u.searchParams.get('locationId') || loc, low(u.searchParams.get('email'))).first();
    return res(200, { contact: row ? (await shape(env, [row]))[0] : null });
  }
  if (method === 'POST' && p === '/contacts/search') {
    const size = Math.min(500, Math.max(1, +b.pageLimit || 20)), skip = Array.isArray(b.searchAfter) ? +b.searchAfter[0] || 0 : (Math.max(1, +b.page || 1) - 1) * size;
    const w = ['loc = ?'], v = [b.locationId || loc];
    for (const f of b.filters || []) { if (f.field !== 'tags' || f.operator !== 'contains') return bad(422, 'that filter is not supported'); w.push('id IN (SELECT id FROM c_tags WHERE tag = ?)'); v.push(low(f.value)); }
    const s = (b.sort || [])[0]; if (s && !(s.field === 'dateUpdated' && s.direction === 'desc')) return bad(422, 'that sort is not supported');
    const where = w.join(' AND ');
    const [r, n] = await env.DB.batch([env.DB.prepare(`SELECT * FROM c_people WHERE ${where} ORDER BY ${s ? 'updated DESC' : 'added'}, id LIMIT ? OFFSET ?`).bind(...v, size, skip), env.DB.prepare(`SELECT COUNT(*) n FROM c_people WHERE ${where}`).bind(...v)]);
    const list = await shape(env, r.results); list.forEach((c, i) => { c.searchAfter = [skip + i + 1]; });
    return res(200, { contacts: list, total: n.results[0].n });
  }
  if ((m = p.match(/^\/contacts\/([A-Za-z0-9]{12,40})$/))) {
    const row = await byId(env, m[1]); if (!row) return bad(404, 'Contact not found');
    if (method === 'GET') return res(200, { contact: (await shape(env, [row]))[0] });
    if (method === 'PUT') {
      await env.DB.batch(changes(env, row.id, { dndSettings: b.dndSettings, customFields: b.customFields }, at));
      const e = (b.dndSettings || {}).Email; if (e && e.status) await mirror(env, row, e.status === 'active');
      return res(200, { succeded: true, contact: (await shape(env, [await byId(env, row.id)]))[0] });
    }
  }
  if ((m = p.match(/^\/contacts\/([A-Za-z0-9]{12,40})\/tags$/)) && (method === 'POST' || method === 'DELETE')) {
    const row = await byId(env, m[1]); if (!row) return bad(404, 'Contact not found');
    const tags = [...new Set([].concat(b.tags || []).map(low).filter(Boolean))];
    const q = tags.map((t) => env.DB.prepare(method === 'POST' ? 'INSERT OR IGNORE INTO c_tags (id, tag) VALUES (?, ?)' : 'DELETE FROM c_tags WHERE id = ? AND tag = ?').bind(row.id, t));
    q.push(env.DB.prepare('UPDATE c_people SET updated = ? WHERE id = ?').bind(at, row.id));
    await env.DB.batch(q);
    return res(method === 'POST' ? 201 : 200, { tags: (await shape(env, [row]))[0].tags });
  }
  if ((m = p.match(/^\/contacts\/([A-Za-z0-9]{12,40})\/notes$/)) && method === 'POST') {
    if (!(await byId(env, m[1]))) return bad(404, 'Contact not found');
    await env.DB.prepare('INSERT INTO c_notes (id, body, at) VALUES (?, ?, ?)').bind(m[1], String(b.body || '').slice(0, 5000), at).run();
    return res(201, { note: { contactId: m[1] } });
  }
  if (method === 'GET' && /^\/locations\/[^/]+\/customFields$/.test(p)) return res(200, { customFields: Object.entries(JSON.parse(env.FIELDS || '{}')).map(([k, id]) => ({ id, name: k, fieldKey: 'contact.' + k })) });
  if (method === 'POST' && p === '/conversations/messages') return sendMail(env, b, at);
  return bad(404, 'Not available in the Brief\u2019s own store');
}

// ---------- email (Resend) ----------
async function sendMail(env, b, at) {
  if (b.type !== 'Email') return bad(422, 'only email is supported');
  const row = await byId(env, String(b.contactId || '')); if (!row) return bad(404, 'Contact not found');
  if (row.off || row.off_all) return bad(400, 'This contact is unsubscribed (DND)');
  if (!env.RESEND_KEY) return bad(503, 'RESEND_KEY is not set yet');
  const html = String(b.html || ''), subject = String(b.subject || '').slice(0, 300); if (!html || !subject) return bad(422, 'subject and html are required');
  // The same email to the same person goes out once a day at most, even if a job is run twice or dies halfway.
  const day = at - 864e5, k = await sha([row.id, subject, html].join('\n'));
  await env.DB.prepare('DELETE FROM c_sends WHERE k = ? AND at < ?').bind(k, day).run();
  const claim = await env.DB.prepare("INSERT INTO c_sends (k, id, subject, state, at) VALUES (?, ?, ?, 'sending', ?) ON CONFLICT (k) DO UPDATE SET state = 'sending', at = excluded.at WHERE state = 'failed' OR (state = 'sending' AND at < ?)").bind(k, row.id, subject, at, at - 12e4).run();
  if (!claim.meta.changes) {
    const was = await env.DB.prepare('SELECT state, mail_id FROM c_sends WHERE k = ?').bind(k).first();
    return was && was.state === 'sent' ? res(200, { messageId: was.mail_id, duplicate: true }) : bad(429, 'That email is being sent right now');
  }
  const headers = {}, l = html.match(/\/u\?c=[A-Za-z0-9]+(?:&(?:amp;)?l=([a-z]+))?/);
  if (l) { headers['List-Unsubscribe'] = `<${JOIN}/u1?c=${row.id}${l[1] ? '&l=' + l[1] : ''}>`; headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'; }
  let r, d = {};
  try {
    r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json', 'idempotency-key': 'sb-' + k }, body: JSON.stringify({ from: b.emailFrom, to: [row.email], reply_to: 'hello@thesmokiesbrief.com', subject, html, headers }) });
    d = await r.json().catch(() => ({}));
  } catch { r = { ok: false, status: 502 }; }
  await env.DB.prepare('UPDATE c_sends SET state = ?, mail_id = ?, at = ? WHERE k = ?').bind(r.ok ? 'sent' : 'failed', d.id || null, Date.now(), k).run();
  if (r.ok) return res(201, { messageId: d.id });
  console.log('resend refused', r.status, d.name || '');
  return bad(r.status === 409 ? 429 : r.status, `Resend ${r.status} ${d.name || ''}`.trim());
}

// Bounces and spam complaints from Resend turn that person's email off, the way HighLevel did.
export async function resendHook(req, env) {
  const raw = await req.text(), id = req.headers.get('svix-id') || '', ts = req.headers.get('svix-timestamp') || '', given = (req.headers.get('svix-signature') || '').split(' ').map((s) => s.split(',')[1]).filter(Boolean);
  if (!env.RESEND_HOOK_SECRET || !id || Math.abs(Date.now() / 1000 - +ts) > 300 || !(+ts > 0)) return new Response('no', { status: 401 });
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(env.RESEND_HOOK_SECRET.replace(/^whsec_/, '')), (c) => c.charCodeAt(0)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  let good = false; for (const s of given) { try { if (await crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), new TextEncoder().encode(`${id}.${ts}.${raw}`))) good = true; } catch {} }
  if (!good) return new Response('no', { status: 401 });
  let e; try { e = JSON.parse(raw); } catch { return new Response('bad', { status: 400 }); }
  const d = e.data || {}, hard = e.type === 'email.complained' || e.type === 'email.suppressed' || (e.type === 'email.bounced' && !/transient|temporary/i.test((d.bounce || {}).type || ''));
  if (!hard || !d.email_id) return new Response('ok');
  await setup(env);
  const s = await env.DB.prepare('SELECT id FROM c_sends WHERE mail_id = ?').bind(String(d.email_id)).first(); if (!s) return new Response('ok'); // another site's email
  const row = await byId(env, s.id);
  if (row) { await env.DB.batch(changes(env, row.id, { dndSettings: { Email: { status: 'active', message: e.type === 'email.complained' ? 'Marked as spam' : 'Address bounced' } } }, Date.now())); await mirror(env, row, true); }
  return new Response('ok');
}

// ---------- Facebook (Buffer) ----------
async function buffer(env, query, variables) {
  const r = await fetch('https://api.buffer.com', { method: 'POST', headers: { authorization: `Bearer ${env.BUFFER_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  const d = await r.json().catch(() => ({})); if (!r.ok || d.errors) throw new Error(`Buffer ${r.status} ${String(((d.errors || [])[0] || {}).message || '').slice(0, 160)}`);
  return d.data;
}
const ST = { sent: 'published', error: 'failed', draft: 'draft', scheduled: 'scheduled', sending: 'in_progress', needs_approval: 'draft' };
const POST = 'id text status externalLink error { message }';
const fbShape = (p, summary) => ({ _id: p.id, summary: summary ?? p.text, status: ST[p.status] || p.status, previewLink: p.externalLink || '', error: (p.error || {}).message || '' });
async function social(env, method, p, b) {
  if (!env.BUFFER_KEY || !env.BUFFER_CHANNEL) return bad(503, 'Buffer is not connected yet');
  try {
    if (method === 'GET' && p.endsWith('/accounts')) {
      const c = (await buffer(env, 'query($i: ChannelInput!) { channel(input: $i) { id name service isDisconnected } }', { i: { id: env.BUFFER_CHANNEL } })).channel;
      return res(200, { results: { accounts: c ? [{ id: c.id, name: c.name, platform: c.service, isExpired: !!c.isDisconnected }] : [] } });
    }
    if (method === 'POST' && p.endsWith('/posts/list')) {
      const rows = (await env.DB.prepare("SELECT post_id, summary FROM c_fb WHERE state = 'made' AND at >= ? ORDER BY at DESC LIMIT 20").bind(Date.parse(b.fromDate) || 0).all()).results, posts = [];
      for (const r of rows) { const x = (await buffer(env, `query($i: PostInput!) { post(input: $i) { ${POST} } }`, { i: { id: r.post_id } })).post; if (x) posts.push(fbShape(x, r.summary)); }
      return res(200, { results: { posts } });
    }
    if (method === 'POST' && p.endsWith('/posts')) return await fbPost(env, b);
  } catch (e) { return bad(502, e.message); }
  return bad(404, 'Not available');
}
async function fbPost(env, b) {
  const at = Date.now(), draft = b.status !== 'published', img = ((b.media || [])[0] || {}).url || '', k = await sha([draft ? 'draft' : 'live', b.summary, img].join('\n'));
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO c_fb (k, summary, state, at) VALUES (?, ?, 'making', ?)").bind(k, b.summary, at).run();
  if (!claim.meta.changes) {
    const was = await env.DB.prepare('SELECT * FROM c_fb WHERE k = ?').bind(k).first();
    if (was.post_id) { const x = (await buffer(env, `query($i: PostInput!) { post(input: $i) { ${POST} } }`, { i: { id: was.post_id } })).post; if (x && x.status !== 'error') return res(200, { success: true, results: { post: fbShape(x, b.summary) } }); }
    else if (was.state === 'unsure') return bad(409, 'Buffer may already have this post. Check the Page before posting it again.');
    else if (was.state === 'making' && at - was.at < 12e4) return bad(409, 'That post is being made right now');
    await env.DB.prepare("UPDATE c_fb SET state = 'making', post_id = NULL, at = ? WHERE k = ?").bind(at, k).run();
  }
  const mark = (state, id) => env.DB.prepare('UPDATE c_fb SET state = ?, post_id = ?, at = ? WHERE k = ?').bind(state, id || null, Date.now(), k).run();
  if (!/^https:\/\//.test(img)) { await mark('failed'); return bad(422, 'a photo link is required'); }
  // From here on a lost answer could mean the post exists, so it is never blindly repeated.
  let d;
  try { d = (await buffer(env, `mutation($i: CreatePostInput!) { createPost(input: $i) { __typename ... on PostActionSuccess { post { ${POST} } } ... on MutationError { message } } }`, { i: { channelId: env.BUFFER_CHANNEL, text: b.summary, schedulingType: 'automatic', mode: 'shareNow', saveToDraft: draft, assets: [{ image: { url: img } }], metadata: { facebook: { type: 'post' } } } })).createPost; }
  catch (e) { await mark(/^Buffer 4/.test(e.message) || /^Buffer 200/.test(e.message) ? 'failed' : 'unsure'); return bad(502, e.message); }
  if (!d || !d.post) { await mark('failed'); return bad(422, 'Buffer: ' + ((d && d.message) || 'refused the post')); }
  await mark('made', d.post.id);
  return res(201, { success: true, results: { post: fbShape(d.post, b.summary) } });
}

// ---------- copying contacts over from HighLevel ----------
// Before the switch (STORE is not "own"): the copy is made to match HighLevel exactly, as often as needed.
// After the switch: only people who are missing are added and only stops are brought over. A stop is never undone.
export async function importFrom(env, hlReal, loc, live) {
  await setup(env);
  let seen = 0, added = 0, stops = 0, noEmail = 0, after;
  for (let n = 0; n < 60; n++) {
    const r = await hlReal('POST', '/contacts/search', { locationId: loc, pageLimit: 100, ...(after ? { searchAfter: after } : { page: 1 }) });
    if (!r.ok) return { ok: false, error: 'HighLevel ' + r.status, seen, added };
    const list = (r.data && r.data.contacts) || [];
    for (const c of list) {
      seen++; const email = low(c.email); if (!email) { noEmail++; continue; }
      const off = ((c.dndSettings || {}).Email || {}).status === 'active' ? 1 : 0, all = c.dnd ? 1 : 0, add = Date.parse(c.dateAdded || '') || Date.now(), upd = Date.parse(c.dateUpdated || '') || add;
      const ins = await env.DB.prepare('INSERT OR IGNORE INTO c_people (id, loc, email, source, off, off_all, off_why, hl, added, updated) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)').bind(c.id, loc, email, c.source || '', off, all, ((c.dndSettings || {}).Email || {}).message || '', add, upd).run();
      if (ins.meta.changes) added++;
      const row = await env.DB.prepare('SELECT * FROM c_people WHERE loc = ? AND email = ?').bind(loc, email).first();
      if (live && !ins.meta.changes) { if ((off || all) && !(row.off || row.off_all)) { await env.DB.prepare('UPDATE c_people SET off = 1, off_why = ?, updated = ? WHERE id = ?').bind('Unsubscribed in HighLevel', Date.now(), row.id).run(); stops++; } continue; }
      if (row.id !== c.id) { console.log('two HighLevel contacts share an address'); continue; }
      const q = [env.DB.prepare('UPDATE c_people SET off = ?, off_all = ?, source = ?, updated = ? WHERE id = ?').bind(off, all, c.source || '', upd, c.id), env.DB.prepare('DELETE FROM c_tags WHERE id = ?').bind(c.id), env.DB.prepare('DELETE FROM c_fields WHERE id = ?').bind(c.id)];
      for (const t of c.tags || []) q.push(env.DB.prepare('INSERT OR IGNORE INTO c_tags (id, tag) VALUES (?, ?)').bind(c.id, low(t)));
      for (const f of c.customFields || []) if (f.value !== undefined && f.value !== null && f.value !== '') q.push(env.DB.prepare('INSERT OR REPLACE INTO c_fields (id, field, value) VALUES (?, ?, ?)').bind(c.id, f.id, Array.isArray(f.value) ? f.value.join(', ') : String(f.value)));
      await env.DB.batch(q);
    }
    if (list.length < 100) break;
    after = list[list.length - 1].searchAfter; if (!after) break;
  }
  return { ok: true, seen, added, stops, noEmail };
}
// Counts every difference between the two, without showing who. All zeros means they match.
export async function compareWith(env, hlReal, loc) {
  await setup(env);
  const d = { highlevel: 0, own: 0, missing: 0, tags: 0, fields: 0, stops: 0, extra: 0 }, ids = new Set(); let after;
  for (let n = 0; n < 60; n++) {
    const r = await hlReal('POST', '/contacts/search', { locationId: loc, pageLimit: 100, ...(after ? { searchAfter: after } : { page: 1 }) });
    if (!r.ok) return { ok: false, error: 'HighLevel ' + r.status };
    const list = (r.data && r.data.contacts) || [], want = list.filter((c) => c.email);
    for (const c of want) {
      d.highlevel++; ids.add(c.id);
      const row = await byId(env, c.id); if (!row) { d.missing++; continue; }
      const o = (await shape(env, [row]))[0], S = (a) => JSON.stringify([...a].sort());
      if (S(o.tags) !== S(new Set((c.tags || []).map(low)))) d.tags++;
      if (S(o.customFields.map((f) => f.id + '=' + f.value)) !== S((c.customFields || []).filter((f) => f.value !== undefined && f.value !== null && f.value !== '').map((f) => f.id + '=' + (Array.isArray(f.value) ? f.value.join(', ') : f.value)))) d.fields++;
      if ((o.dnd || o.dndSettings.Email.status === 'active') !== !!(c.dnd || ((c.dndSettings || {}).Email || {}).status === 'active')) d.stops++;
    }
    if (list.length < 100) break;
    after = list[list.length - 1].searchAfter; if (!after) break;
  }
  const all = (await env.DB.prepare('SELECT id FROM c_people WHERE loc = ?').bind(loc).all()).results; d.own = all.length; d.extra = all.filter((x) => !ids.has(x.id)).length;
  return { ok: !(d.missing || d.tags || d.fields || d.stops), ...d };
}
