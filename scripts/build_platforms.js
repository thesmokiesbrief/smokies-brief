// Platform Watch: host-facing updates from Airbnb, Vrbo and Hospitable. No AI, no keys.
// Reads each company's own public update pages every morning (none of them offer an RSS feed):
//   Airbnb      Community Center "Airbnb updates" (official posts on policy, fees and host tools)
//   Vrbo        Expedia Group's partner blog, Vrbo and vacation-rental posts (found through its sitemap)
//   Hospitable  the Hospitable product-updates changelog
// Keeps each company's own headline and first line, linked to the source, in data/platforms.json (last 12 months).
// Then rewrites the PLATFORMS block on the homepage. The /platforms/ page is built by scripts/build_pages.js.
// node scripts/build_platforms.js --check  exits 1 if a source hasn't been read for 3 days (so the daily job emails a failure).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const storePath = path.join(root, 'data', 'platforms.json'), indexPath = path.join(root, 'news', 'index.html'); // newest three updates show on the News page
const UA = 'Mozilla/5.0 (compatible; TheSmokiesBrief/1.0; +https://thesmokiesbrief.com)';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NAMES = { airbnb: 'Airbnb', vrbo: 'Vrbo', hospitable: 'Hospitable' };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const read = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const store = read(storePath, { sources: {}, items: [] });
store.sources = store.sources || {}; store.items = store.items || [];

if (process.argv.includes('--check')) {
  const stale = Object.keys(NAMES).filter(k => { const s = store.sources[k]; return !s || !s.ok || (new Date(today) - new Date(s.ok)) / 864e5 > 3; });
  if (stale.length) { console.error(`Platform Watch: no updates read from ${stale.map(k => NAMES[k]).join(', ')} for over 3 days. Their page may have changed.`); process.exit(1); }
  console.log('Platform Watch: all three sources read in the last 3 days.'); process.exit(0);
}

const decode = s => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const text = h => decode(String(h || '').replace(/<\/?(strong|b|em|i|a|span|u|code)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const sentence = s => { s = text(s); if (s.length <= 220) return s; const cut = s.slice(0, 220); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! ')); return end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…'; };
const longDate = s => { const m = String(s).match(new RegExp(`(${MONTHS.join('|')}) (\\d{1,2}), (20\\d\\d)`)); return m ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
async function get(url) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml' }, signal: ctl.signal }); if (!r.ok) throw new Error(`${r.status}`); return await r.text(); } finally { clearTimeout(t); }
}

// What kind of change it is. First match wins.
const TAGS = [
  ['Policy', /\b(polic(y|ies)|house rules|rules|standards?|requir\w*|terms|cancell?ation|reviews? (of|process)|quality|compliance|ban(s|ned)?|enforce\w*)\b/i],
  ['Protection', /\b(insurance|damage|protect\w*|aircover|host with confidence|claims?|chargebacks?|safety)\b/i],
  ['Fees and pay', /\b(fees?|payouts?|payments?|pay(ing)? (your|you|hosts?)|commission|billing|tax(es)?|pricing plans?|plans? and pricing|price increase)\b/i],
  ['Guests', /\b(guests? (app|search|can|now|will)|travell?ers?|search|reserve now|pay later|wishlists?)\b/i]
];
const tagOf = t => (TAGS.find(([, re]) => re.test(t)) || ['New tools'])[0];
// Not host business news: community housekeeping, charity and travel-trend posts.
const SKIP = /\b(recogniz\w*|champions?|community center|host clubs?|welcome to|what's new in (the )?community|emergency housing|airbnb\.org|travel trends?|winners|awards?|webinar|podcast|recap of|year in review|holiday (gift|guide))\b/i;

async function airbnb() {
  const base = 'https://communitycenter.airbnb.com', s = await get(base + '/forum/ae26c59b-17b5-4904-af06-3212bff8d693');
  const out = [];
  for (const m of s.matchAll(/"currentTitle":"((?:[^"\\]|\\.)*)"/g)) {
    const t = JSON.parse(`"${m[1]}"`).trim(); if (!t) continue;
    const tail = s.slice(m.index, m.index + 800);
    const ts = (tail.match(/"timestamp":"([^"]+)"/) || [])[1], href = (tail.match(/"href":"(\/forum\/[^"]+\/post\/[^"]+)"/) || [])[1];
    if (!ts || !href) continue;
    const head = s.slice(Math.max(0, m.index - 40000), m.index), j = head.lastIndexOf('"currentJson":"');
    let first = '';
    if (j >= 0) { try { const raw = head.slice(j + 15).match(/^((?:[^"\\]|\\.)*)"/)[1]; const walk = n => Array.isArray(n) ? n.map(walk).join(' ') : n && typeof n === 'object' ? (n.text || '') + (n.children ? walk(n.children) : '') : ''; const doc = JSON.parse(JSON.parse(`"${raw}"`)); const para = (Array.isArray(doc) ? doc : []).map(walk).find(x => x.trim().length > 40); first = para || ''; } catch {} }
    out.push({ p: 'airbnb', t, d: ts.slice(0, 10), u: base + href, s: sentence(first) });
  }
  return out;
}

async function vrbo() {
  const xml = await get('https://partner.expediagroup.com/content/unified/partner/live-copies.sitemap.en-us-sitemap.xml');
  const posts = [...xml.matchAll(/<loc>([^<]*\/resources\/blog\/([a-z0-9-]+))<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/g)]
    .filter(m => /vrbo|vacation-rental/.test(m[2])).map(m => ({ u: m[1].replace(/^http:/, 'https:'), mod: (m[3] || '').slice(0, 10) }))
    .sort((a, b) => b.mod.localeCompare(a.mod)).slice(0, 12);
  const known = new Map(store.items.filter(i => i.p === 'vrbo').map(i => [i.u, i]));
  const out = [];
  for (const p of posts) {
    if (known.has(p.u)) { out.push(known.get(p.u)); continue; }
    try {
      const h = await get(p.u);
      const meta = k => decode((h.match(new RegExp(`<meta[^>]+(?:property|name)="${k}"[^>]+content="([^"]*)"`)) || h.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${k}"`)) || [])[1] || '');
      const t = meta('og:title').replace(/\s*\|\s*Expedia Group Blog\s*$/i, '').trim(); if (!t) continue;
      out.push({ p: 'vrbo', t, d: longDate(text(h.slice(h.indexOf('<main') > 0 ? h.indexOf('<main') : 0))) || p.mod || today, u: p.u, s: sentence(meta('og:description')) });
    } catch (e) { console.log('Vrbo post skipped: ' + e.message); }
  }
  // Only news, not evergreen how-to guides.
  return out.filter(i => !/^(improve|guide|tips?|\d+ |how to|what is|why|the ultimate)\b/i.test(i.t) && /\b(launch\w*|new|release\w*|updates?|introduc\w*|announc\w*|chang\w*|coming|features?|polic\w*|fees?|program|quality|visibility|sponsored|now)\b/i.test(i.t));
}

async function hospitable() {
  const s = decode(await get('https://community.hospitable.com/product-updates-3'));
  const out = [];
  for (const m of s.matchAll(/"topicUrl":\{"destination":"((?:[^"\\]|\\.)*)"\},"id":"\d+","publicId":"\d+","title":"((?:[^"\\]|\\.)*)","content":"((?:[^"\\]|\\.)*)"/g)) {
    const u = JSON.parse(`"${m[1]}"`), t0 = JSON.parse(`"${m[2]}"`), body = JSON.parse(`"${m[3]}"`);
    const d = longDate(t0); if (!d) continue; // dated weekly changelog posts only, not forum threads
    const t = t0.replace(new RegExp(`[\\s,–-]*(${MONTHS.join('|')}) \\d{1,2}, 20\\d\\d\\s*$`), '').trim();
    out.push({ p: 'hospitable', t, d, u, s: sentence([...body.matchAll(/<p>(.*?)<\/p>/g)].map(x => text(x[1])).find(x => x.length > 40) || body) });
  }
  return out;
}

(async () => {
  const seenBefore = new Map(store.items.map(i => [i.u, i]));
  for (const [key, fn] of [['airbnb', airbnb], ['vrbo', vrbo], ['hospitable', hospitable]]) {
    try {
      const got = (await fn()).filter(i => i.t && !SKIP.test(i.t));
      if (!got.length) throw new Error('no posts found');
      for (const i of got) {
        const old = seenBefore.get(i.u);
        const item = { p: i.p, t: i.t, d: i.d || (old && old.d) || today, u: i.u, s: i.s || (old && old.s) || '', tag: tagOf(i.t), seen: (old && old.seen) || today };
        seenBefore.set(i.u, item);
      }
      store.sources[key] = { ok: today, n: got.length };
      console.log(`${NAMES[key]}: ${got.length} updates`);
    } catch (e) { console.log(`${NAMES[key]}: could not read updates (${e.message}); keeping what we had.`); store.sources[key] = Object.assign({}, store.sources[key], { failed: today }); }
  }
  const cutoff = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  store.items = [...seenBefore.values()].filter(i => i.d >= cutoff && i.d <= today).sort((a, b) => b.d.localeCompare(a.d) || a.p.localeCompare(b.p)).slice(0, 90);
  store.updated = new Date().toISOString();
  fs.writeFileSync(storePath, JSON.stringify(store, null, 1) + '\n');

  // Homepage block: the newest update from each company, newest first.
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const md = s => `${MONTHS[+s.slice(5, 7) - 1].slice(0, 3)} ${+s.slice(8, 10)}`;
  const pick = Object.keys(NAMES).map(k => store.items.find(i => i.p === k)).filter(Boolean).sort((a, b) => b.d.localeCompare(a.d));
  if (!pick.length) return;
  const html = pick.map(i => `\n      <a class="media" href="${esc(i.u)}" target="_blank" rel="noopener">\n        <span class="m-ico pw-ico pw-${i.p}" aria-hidden="true">${NAMES[i.p][0]}</span><span><b>${NAMES[i.p]} · ${esc(i.tag)}</b>${esc(i.t)}<small>${md(i.d)}</small></span>\n      </a>`).join('') + '\n      ';
  const page = fs.readFileSync(indexPath, 'utf8'), re = /(<!-- PLATFORMS:START -->)([\s\S]*?)(<!-- PLATFORMS:END -->)/;
  if (!re.test(page)) return console.log('No PLATFORMS markers on the News page yet.');
  const next = page.replace(re, `$1${html}$3`);
  if (next !== page) { fs.writeFileSync(indexPath, next); console.log('News page Platform Watch updated.'); } else console.log('News page Platform Watch unchanged.');
})();
