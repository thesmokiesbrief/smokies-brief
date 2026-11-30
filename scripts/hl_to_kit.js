// Keeps Kit ready as the undo after the switch to HighLevel. No AI. Sends no email.
//   1. Everyone on a HighLevel list who can get email is added to Kit with the matching Kit tag
//      (Monday Brief -> KIT_WEEKLY_TAG_ID, Big weekend alerts -> KIT_TAG_ID).
//   2. Anyone who unsubscribed in HighLevel is unsubscribed in Kit too.
// Someone who unsubscribed in Kit is never added back to Kit, even if HighLevel has them (counted as "kept off").
// Runs before every Kit send (send_weekly.js, send_alerts.js when MAIL_PROVIDER isn't "hl"), and daily from
// .github/workflows/kit-to-hl.yml. Public repo: logs show counts only.
// Needs KIT_API_KEY, SB_ADMIN_KEY; vars KIT_TAG_ID, KIT_WEEKLY_TAG_ID. DRY_RUN=1 changes nothing.
// SYNC_ONLY=<one email> limits a run to that one address (for testing). Mike's +test addresses are skipped otherwise.
// KIT_SKIP_SYNC=1 skips the sync (only if HighLevel itself is down and you must send from Kit anyway).
const M = require('./hl_mail.js');
const KEY = process.env.KIT_API_KEY, DRY = process.env.DRY_RUN === '1';
const ONLY = (process.env.SYNC_ONLY || '').trim().toLowerCase();
const LISTMAP = [['list: monday brief', process.env.KIT_WEEKLY_TAG_ID], ['list: big weekends', process.env.KIT_TAG_ID]].filter(([, t]) => t);
const SKIP = /^hello@thesmokiesbrief\.com$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function kit(method, p, body) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch('https://api.kit.com/v4' + p, { method, headers: { 'X-Kit-Api-Key': KEY, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, d };
  }
  return { ok: false, status: 429, d: {} };
}
async function kitAll(p) {
  const out = []; let after = '';
  for (let i = 0; i < 200; i++) {
    const r = await kit('GET', `${p}${p.includes('?') ? '&' : '?'}per_page=1000${after ? '&after=' + encodeURIComponent(after) : ''}`);
    if (!r.ok) throw new Error(`Kit ${r.status}`);
    out.push(...(r.d.subscribers || []));
    if (!r.d.pagination || !r.d.pagination.has_next_page) break;
    after = r.d.pagination.end_cursor;
  }
  return out;
}
// Every HighLevel contact, in pages (counts only leave this function).
async function hlAll() {
  const out = [];
  for (let page = 1; page <= 400; page++) {
    const r = await M.api('POST', '/contacts/search', { locationId: '{loc}', page, pageLimit: 100 });
    if (!r.ok) throw new Error(`HighLevel search ${r.status}`);
    const list = (r.data && r.data.contacts) || [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}
const unsubbed = c => c.dnd || ((c.dndSettings || {}).Email || {}).status === 'active';
const inScope = e => e && !SKIP.test(e) && (ONLY ? e === ONLY : !M.TEST_RE.test(e));

async function sync() {
  if (!KEY || !process.env.SB_ADMIN_KEY || !LISTMAP.length) return { skipped: 'Kit or HighLevel not connected' };
  const cancelled = new Set((await kitAll('/subscribers?status=cancelled')).map(s => String(s.email_address || '').toLowerCase()));
  const tagged = {}; // kit tag id -> Map(email -> subscriber id)
  for (const [, t] of LISTMAP) tagged[t] = new Map((await kitAll(`/tags/${t}/subscribers`)).filter(s => (s.state || 'active') === 'active').map(s => [String(s.email_address || '').toLowerCase(), s.id]));
  const contacts = (await hlAll()).filter(c => !(c.tags || []).some(t => t.startsWith('internal: team')));
  let added = 0, keptOff = 0, unsubscribed = 0, failed = 0;
  for (const c of contacts) {
    const e = String(c.email || '').toLowerCase();
    if (!inScope(e)) continue;
    if (unsubbed(c)) {
      const ids = new Set(Object.values(tagged).map(m => m.get(e)).filter(Boolean));
      // Kit's tag lists can lag a minute behind. If the tag lists don't show them and Kit hasn't marked them
      // cancelled, look the address up directly so an opt-out is never missed.
      if (!ids.size && !cancelled.has(e)) {
        const r = await kit('GET', `/subscribers?email_address=${encodeURIComponent(e)}&status=active`);
        if (!r.ok) { failed++; continue; }
        (r.d.subscribers || []).forEach(s => ids.add(s.id));
      }
      for (const id of ids) { if (DRY) { unsubscribed++; continue; } const r = await kit('POST', `/subscribers/${id}/unsubscribe`, {}); if (r.ok) unsubscribed++; else failed++; }
      continue;
    }
    for (const [hlTag, t] of LISTMAP) {
      if (!(c.tags || []).includes(hlTag) || tagged[t].has(e)) continue;
      if (cancelled.has(e)) { keptOff++; continue; }
      if (DRY) { added++; continue; }
      const sub = await kit('POST', '/subscribers', { email_address: e, state: 'active' });
      const tg = sub.ok && await kit('POST', `/tags/${t}/subscribers`, { email_address: e });
      if (tg && tg.ok) { added++; tagged[t].set(e, (sub.d.subscriber || {}).id); } else failed++;
    }
  }
  return { added, keptOff, unsubscribed, failed };
}

async function syncBeforeKitSend() {
  if (process.env.KIT_SKIP_SYNC === '1') { console.log('Kit sync skipped by KIT_SKIP_SYNC.'); return true; }
  try {
    const r = await sync();
    if (r.skipped) { console.log('Kit sync: ' + r.skipped + '.'); return true; }
    console.log(`Kit sync before sending: added to Kit ${r.added}, unsubscribed in Kit ${r.unsubscribed}, kept off (unsubscribed in Kit) ${r.keptOff}, failed ${r.failed}.${DRY ? ' (dry run)' : ''}`);
    if (r.failed) { console.log('Not sending from Kit until the sync is clean, so no one who opted out gets this.'); return false; }
    return true;
  } catch (e) { console.log('Kit sync problem: ' + e.message + '. Not sending from Kit.'); return false; }
}

module.exports = { sync, syncBeforeKitSend };
if (require.main === module) sync().then(r => { console.log('HighLevel to Kit: ' + JSON.stringify(r) + (DRY ? ' (dry run)' : '')); if (r.failed) process.exit(1); }).catch(e => { console.log('HighLevel to Kit problem: ' + e.message); process.exit(1); });
