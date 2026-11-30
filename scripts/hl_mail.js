// Sends Smokies Brief emails through HighLevel, by way of our signup service (join.thesmokiesbrief.com/admin/hl).
// Used by send_weekly.js, send_alerts.js and send_watch.js when the repo variable MAIL_PROVIDER is "hl".
// Every email is sent one at a time to each contact on the list, with that contact's own unsubscribe link.
// This repo and its logs are public, so nothing here ever prints an email address: counts only.
//
// Needs: GitHub secret SB_ADMIN_KEY (the signup service's admin key).
// TEST_TO (regex): only send to matching addresses, e.g. TEST_TO='^mike\.s\.merrell\+'. DRY_RUN=1: send nothing.
const JOIN = 'https://join.thesmokiesbrief.com';
const KEY = process.env.SB_ADMIN_KEY;
const FROM = 'The Smokies Brief <hello@thesmokiesbrief.com>';
const TEST = process.env.TEST_TO ? new RegExp(process.env.TEST_TO, 'i') : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(method, path, body) {
  if (!KEY) throw new Error('SB_ADMIN_KEY is not set');
  for (let i = 0; i < 4; i++) {
    const r = await fetch(JOIN + '/admin/hl', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-key': KEY, 'user-agent': 'smokies-brief-jobs' }, body: JSON.stringify({ method, path, body }) });
    const d = await r.json().catch(() => ({}));
    if (d.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
    return d;
  }
  return { ok: false, status: 429 };
}

// Everyone on a list (by tag) who can get email: not unsubscribed, not our internal team contact, and (in test mode) a test address.
async function listContacts(tag) {
  const out = [];
  for (let page = 1; page <= 200; page++) {
    const r = await api('POST', '/contacts/search', { locationId: '{loc}', page, pageLimit: 100, filters: [{ field: 'tags', operator: 'contains', value: tag }] });
    if (!r.ok) throw new Error(`contact search failed (${r.status})`);
    const list = (r.data && r.data.contacts) || [];
    for (const c of list) {
      const tags = c.tags || [];
      if (!tags.includes(tag) || tags.includes('internal: team') || !c.email) continue;
      if (c.dnd || ((c.dndSettings || {}).Email || {}).status === 'active') continue;
      if (TEST && !TEST.test(c.email)) continue;
      out.push(c);
    }
    if (list.length < 100) break;
  }
  return out;
}

const footer = (s, why) => `<p style="${s}margin:22px 0 0;font-size:12px;color:#7A817B;line-height:1.5">${why} <a href="${JOIN}/u?c={{C}}" style="color:#9A4521">Unsubscribe</a> from every Smokies Brief email. The Smokies Brief, PO Box 115, Alcoa, TN 37701.</p>`;
const link = (key, src) => `${JOIN}/go?c={{C}}&l=${key}&s=${src}`;

// Sends html (with {{C}} placeholders for the contact id) to each contact. personalize(c, html) can tailor it.
async function sendAll(contacts, subject, html, { personalize, dry = process.env.DRY_RUN === '1' } = {}) {
  let sent = 0, failed = 0;
  for (const c of contacts) {
    let body = html.replace(/\{\{C\}\}/g, c.id);
    if (personalize) body = personalize(c, body);
    if (dry) { sent++; continue; }
    const r = await api('POST', '/conversations/messages', { type: 'Email', contactId: c.id, emailFrom: FROM, subject, html: body });
    if (r.ok) sent++; else failed++;
    await sleep(150);
  }
  return { sent, failed };
}

module.exports = { api, listContacts, sendAll, footer, link, JOIN, testMode: !!TEST };
