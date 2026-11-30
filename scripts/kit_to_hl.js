// Copies Smokies Brief subscribers from Kit into HighLevel, so nobody who signed up before the switch is lost. No AI.
// Monday Brief subscribers get "list: monday brief"; big weekend alert subscribers get "list: big weekends".
// Skips our own hello@ address and anyone who already unsubscribed in HighLevel. Sends no email. Safe to run again.
// Public repo: logs show counts only. Needs KIT_API_KEY, SB_ADMIN_KEY; vars KIT_TAG_ID, KIT_WEEKLY_TAG_ID. DRY_RUN=1 changes nothing.
const fs = require('fs'), path = require('path'), vm = require('vm');
const M = require('./hl_mail.js');
const root = path.join(__dirname, '..');
const KEY = process.env.KIT_API_KEY, DRY = process.env.DRY_RUN === '1';
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'site-config.js'), 'utf8'), ctx);
const cfg = ctx.window.SB_CONFIG || {};
const SKIP = /^hello@thesmokiesbrief\.com$/i;
if (!KEY || !process.env.SB_ADMIN_KEY) { console.log('KIT_API_KEY or SB_ADMIN_KEY missing. Nothing to copy.'); process.exit(0); }
const kit = async p => { const r = await fetch('https://api.kit.com/v4' + p, { headers: { 'X-Kit-Api-Key': KEY, Accept: 'application/json' } }); if (!r.ok) throw new Error(`Kit ${r.status}`); return r.json(); };
const all = async p => { const out = []; let after = ''; for (let i = 0; i < 100; i++) { const d = await kit(`${p}${p.includes('?') ? '&' : '?'}per_page=1000${after ? '&after=' + encodeURIComponent(after) : ''}`); out.push(...(d.subscribers || [])); if (!d.pagination || !d.pagination.has_next_page) break; after = d.pagination.end_cursor; } return out; };
(async () => {
  const want = new Map(); // email -> Set(tags)
  const addAll = (subs, tag) => subs.filter(s => (s.state || 'active') === 'active').forEach(s => { const e = String(s.email_address || '').toLowerCase(); if (!e || SKIP.test(e)) return; if (!want.has(e)) want.set(e, new Set()); want.get(e).add(tag); });
  for (const [form, tag] of [[cfg.kitWeeklyFormId, 'list: monday brief'], [cfg.kitAlertsFormId, 'list: big weekends']]) if (form) addAll(await all(`/forms/${form}/subscribers`), tag);
  for (const [t, tag] of [[process.env.KIT_WEEKLY_TAG_ID, 'list: monday brief'], [process.env.KIT_TAG_ID, 'list: big weekends']]) if (t) addAll(await all(`/tags/${t}/subscribers`), tag);
  let added = 0, already = 0, unsub = 0, failed = 0;
  for (const [email, tags] of want) {
    const d = await M.api('GET', `/contacts/search/duplicate?locationId={loc}&email=${encodeURIComponent(email)}`);
    const c = d.data && d.data.contact;
    if (c && (c.dnd || ((c.dndSettings || {}).Email || {}).status === 'active')) { unsub++; continue; }
    const missing = [...tags].filter(t => !(c && (c.tags || []).includes(t)));
    if (!missing.length) { already++; continue; }
    if (DRY) { added++; continue; }
    const u = c ? { ok: true, data: { contact: c } } : await M.api('POST', '/contacts/upsert', { locationId: '{loc}', email, source: 'Kit (before the switch)', tags: ['source: kit'] });
    const id = u.ok && u.data && u.data.contact && u.data.contact.id;
    const t = id && await M.api('POST', `/contacts/${id}/tags`, { tags: missing });
    if (t && t.ok) added++; else failed++;
  }
  // Opt-outs the other way: someone who unsubscribed in Kit is unsubscribed in HighLevel too, but only if their
  // HighLevel lists came from Kit. A fresh signup on the site after that is a new yes, so it stays.
  let kitOff = 0;
  for (const sub of await all('/subscribers?status=cancelled')) {
    const email = String(sub.email_address || '').toLowerCase(); if (!email || SKIP.test(email)) continue;
    const d = await M.api('GET', `/contacts/search/duplicate?locationId={loc}&email=${encodeURIComponent(email)}`);
    const c = d.data && d.data.contact; if (!c) continue;
    const tags = c.tags || [], fromKitOnly = tags.includes('source: kit') && !tags.some(t => t.startsWith('source: ') && t !== 'source: kit');
    if (!fromKitOnly || c.dnd || ((c.dndSettings || {}).Email || {}).status === 'active') continue;
    if (DRY) { kitOff++; continue; }
    const r1 = await M.api('PUT', `/contacts/${c.id}`, { dndSettings: { Email: { status: 'active', message: 'Unsubscribed in Kit' } } });
    const r2 = r1.ok && await M.api('DELETE', `/contacts/${c.id}/tags`, { tags: ['list: monday brief', 'list: big weekends', 'list: cabin watch'] });
    if (r2 && r2.ok) kitOff++; else failed++;
  }
  console.log(`Unsubscribed in Kit, now unsubscribed in HighLevel too: ${kitOff}.`);
  console.log(`Kit subscribers found: ${want.size}. Added or updated in HighLevel: ${added}. Already there: ${already}. Unsubscribed in HighLevel (skipped): ${unsub}. Failed: ${failed}.${DRY ? ' (dry run)' : ''}`);
  if (failed) process.exit(1);
})().catch(e => { console.log('Kit to HighLevel problem: ' + e.message); process.exit(1); });
