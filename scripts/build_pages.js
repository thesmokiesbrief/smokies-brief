// Builds the site's lasting, search-friendly pages from data the site already collects. No AI, no keys.
//   rules/            short-term rental rules by area (scripts/rules-facts.json + Rules Watch in data/rules.json)
//   market/           Sevier County cabin market report (data.js + content.js), plus one saved page per month
//   big-weekends/     big weekends to price for (data/big-weekends.json + content.js)
//   brief/            weekly archive: one page per week, frozen once the week is over
//   sitemap.xml       every indexable page, with the date it last changed
// Runs every morning in .github/workflows/feeds.yml after the market, rules and alerts steps.
// Pages are only rewritten when their content changes, so dates in the sitemap stay honest.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const SITE = 'https://thesmokiesbrief.com/';
global.window = {};
require(path.join(root, 'data.js'));
require(path.join(root, 'content.js'));
const D = window.DATA, C = window.CONTENT;
const read = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')); } catch { return d; } };
const RULES = read('data/rules.json', { towns: {} });
const FACTS = read('scripts/rules-facts.json', { areas: [] });
const BIG = read('data/big-weekends.json', { alerts: [] });
const HEAD = read('data/headlines.json', { items: [] });
const TODAY = C.today || new Date().toISOString().slice(0, 10);

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map(m => m.slice(0, 3));
const ym = s => { const [y, m] = s.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const ymd = s => { const [y, m, d] = s.split('-'); return `${MONTHS[+m - 1]} ${+d}, ${y}`; };
const md = s => { const [, m, d] = s.split('-'); return `${MON[+m - 1]} ${+d}`; };
const usd = n => '$' + Math.round(n).toLocaleString('en-US');
const pct = (a, b) => b ? (a / b - 1) * 100 : 0;
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
const upDown = v => v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
const monthsBack = (s, n) => { const [y, m] = s.split('-').map(Number); const t = y * 12 + (m - 1) - n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
const series = (start, arr) => { const o = {}; arr.forEach((v, i) => { o[monthsBack(start, -i)] = v; }); return o; };
const mondayOf = s => { const d = new Date(s + 'T12:00:00Z'); const k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ext = (href, text, cls = '') => `<a href="${esc(href)}" target="_blank" rel="noopener"${cls ? ` class="${cls}"` : ''}>${text}</a>`;

const CHROME = require('./site_chrome.js');
// Plain cross-link to the owner map and Cabin Watch on rules, market, big weekends and Brief pages.
const OWNER_NOTE = `<aside class="pg-own"><p><b>Far from your cabin?</b> See <a href="/owners/">where Smokies cabin owners live</a>, or get a free email from <a href="/cabin-watch/">Cabin Watch</a> when a freeze, outage or storm hits your town.</p></aside>`;

function page({ file, title, desc, crumbs, body, ld = [], image = 'img/share-card.jpg', imageAlt = 'The Smokies Brief: Smokies cabin news, every morning', head = '', scripts = '', wide = false, intro = '' }) {
  const url = SITE + file.replace(/index\.html$/, '');
  const bc = { '@type': 'BreadcrumbList', itemListElement: [['The Smokies Brief', SITE], ...crumbs].map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: u.startsWith('http') ? u : SITE + u })) };
  const graph = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', '@id': url, url, name: title, description: desc, inLanguage: 'en-US', isPartOf: { '@id': SITE + '#website' }, publisher: { '@id': SITE + '#org' } }, bc, ...ld] };
  const cur = file.split('/')[0] + '/';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · The Smokies Brief</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#1F3329">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Smokies Brief">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}${image}">
<script type="application/ld+json">${JSON.stringify(graph)}</script>
<link rel="preconnect" href="https://api.fontshare.com">
<link href="https://api.fontshare.com/v2/css?f[]=zodiak@400,500,700&f[]=satoshi@400,500,700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=20261201r">
<link rel="stylesheet" href="/pages.css?v=20261201r">
${head}
</head>
<body>
${CHROME.siteHead(file, { localSub: true })}
${wide ? `<main class="pg-wide">
<div class="wrap pg pg-intro">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="/${u}">${esc(n)}</a>`).join('')}</nav>
${intro}
</div>
${body}
<div class="wrap pg pg-outro">
${/^(rules|market|big-weekends|brief)\//.test(file) ? OWNER_NOTE : ''}
<aside class="pg-sub" id="subscribe">
  <div><p class="kicker">Free every Monday</p><h2>Get the Smokies Brief in your inbox.</h2><p>Rules, numbers and news for Smoky Mountain cabin owners, in one short email.</p></div>
  <form class="sub-form pg-sub-form" action="https://join.thesmokiesbrief.com/signup" method="post" data-signup data-done="You’re in" novalidate>
    <input type="hidden" name="lists" value="brief"><input type="hidden" name="src" value="page-${esc(file.replace(/\/?index\.html$/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 34) || 'home')}"><div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
    <label class="sr" for="pgSubEm">Email address</label>
    <input id="pgSubEm" name="email" type="email" placeholder="you@email.com" autocomplete="email" required>
    <button class="btn btn-ember" type="submit">Get the Monday Brief</button>
  </form>
</aside>
</div>
</main>` : `<main class="wrap pg">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="/${u}">${esc(n)}</a>`).join('')}</nav>
${body}
${/^(rules|market|big-weekends|brief)\//.test(file) ? OWNER_NOTE : ''}
<aside class="pg-sub" id="subscribe">
  <div><p class="kicker">Free every Monday</p><h2>Get the Smokies Brief in your inbox.</h2><p>Rules, numbers and news for Smoky Mountain cabin owners, in one short email.</p></div>
  <form class="sub-form pg-sub-form" action="https://join.thesmokiesbrief.com/signup" method="post" data-signup data-done="You’re in" novalidate>
    <input type="hidden" name="lists" value="brief"><input type="hidden" name="src" value="page-${esc(file.replace(/\/?index\.html$/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home')}"><div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
    <label class="sr" for="pgSubEm">Email address</label>
    <input id="pgSubEm" name="email" type="email" placeholder="you@email.com" autocomplete="email" required>
    <button class="btn btn-ember" type="submit">Get the Monday Brief</button>
  </form>
</aside>
</main>`}
${CHROME.siteFoot()}
${scripts}${/signup\.js/.test(scripts) ? '' : '\n<script src="/signup.js?v=3" defer></script>'}
</body>
</html>
`;
}

// ---------- writing ----------
const written = []; // [file, changedDate]
const lastmodPath = path.join(root, 'data', 'pages-lastmod.json');
const lastmod = read('data/pages-lastmod.json', {});
function out(file, html, { freeze = false } = {}) {
  const p = path.join(root, file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const old = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  if (old !== null && freeze) { written.push(file); return; }
  if (old !== html) { fs.writeFileSync(p, html); lastmod[file] = TODAY; }
  if (!lastmod[file]) lastmod[file] = TODAY;
  written.push(file);
}

// ---------- rules ----------
const watchOf = key => RULES.towns?.[key] || null;
const checkedOn = w => w?.checked ? ymd(w.checked.slice(0, 10)) : null;
function watchBox(key, name) {
  const w = watchOf(key);
  if (!w) return '';
  const rows = (w.agendas || []).slice(0, 6).map(a => `<tr><td>${esc(md(a.date))}</td><td>${ext(a.url, esc(a.title))}</td><td>${a.str ? `<b class="flag">Rental item: ${esc(a.str)}</b>` : 'No rental items'}${a.zoning ? ` · ${a.zoning} zoning item${a.zoning > 1 ? 's' : ''}` : ''}</td></tr>`).join('');
  return `<section class="pg-sec watch">
  <h2>Rules Watch: ${esc(name)} meetings</h2>
  <p class="watch-status ${w.cls === 'ok' ? 'ok' : 'alert'}">${esc(w.status)}</p>
  ${rows ? `<table class="pg-table"><thead><tr><th>Date</th><th>Agenda</th><th>What we found</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
  <p class="pg-note">We read every ${esc(name)} meeting agenda each morning and flag short-term rental items.</p>
</section>`;
}
// One disclosed feeder link (AgainStay SEO-03, row F-01). Sevier County page only, after the answer.
const AGAINSTAY = `<section class="pg-sec">
  <h2>Want someone to look at your cabin?</h2>
  <p>We also run Againstay. If you'd like us to look at your cabin, here's <a href="https://againstay.com/cabin-inspection?src=smokiesbrief">what our checkup covers</a>.</p>
  <p class="pg-note">Disclosure: Againstay is our family's cabin management business, run by the same family that publishes The Smokies Brief.</p>
</section>`;
const areas = FACTS.areas;
for (const a of areas) {
  const body = `<header class="pg-head">
  <p class="kicker">Short-term rental rules</p>
  <h1>${esc(a.title)}</h1>
  <p class="pg-lede">${esc(a.lede)}</p>
  <p class="pg-meta">Facts checked against official sources on ${esc(ymd(FACTS.verified))}. Meeting agendas checked every morning.</p>
</header>
<section class="pg-cards" aria-label="At a glance">
  <div><span>Permit</span><b>${esc(a.permit)}</b></div>
  <div><span>Cost</span><b>${esc(a.fee)}</b></div>
  <div><span>Inspection</span><b>${esc(a.inspection)}</b></div>
  <div><span>Renewal</span><b>${esc(a.renewal)}</b></div>
</section>
<section class="pg-sec">
  <h2>What ${esc(a.name)} requires</h2>
  <dl class="facts">${a.facts.map(([k, v, s]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)} <a class="src" href="${esc(a.sources[s][1])}" target="_blank" rel="noopener">Source</a></dd></div>`).join('')}</dl>
  ${a.note ? `<p class="pg-callout">${esc(a.note)}</p>` : ''}
  <p class="pg-cta">${ext(a.apply[1], `Go to the ${esc(a.apply[0])} →`, 'btn btn-sm')}</p>
</section>
${watchBox(a.watch, a.name)}
<section class="pg-sec">
  <h2>Sources</h2>
  <ul class="srcs">${a.sources.map(([n, u]) => `<li>${ext(u, esc(n))}</li>`).join('')}</ul>
  <p class="pg-note">This page is a plain-language summary, not legal advice. Rules change, so confirm with the office before you buy, build or apply.</p>
</section>${a.slug === 'sevier-county' ? '\n' + AGAINSTAY : ''}
<section class="pg-sec">
  <h2>Rules in other parts of Sevier County</h2>
  <ul class="pg-links">${areas.filter(b => b !== a).map(b => `<li><a href="/rules/${b.slug}.html"><b>${esc(b.short)}</b><span>${esc(b.permit)}</span></a></li>`).join('')}</ul>
</section>`;
  out(`rules/${a.slug}.html`, page({ file: `rules/${a.slug}.html`, title: a.title, desc: a.desc, crumbs: [['STR rules', 'rules/'], [a.short, `rules/${a.slug}.html`]], body }));
}
{
  const tn = watchOf('tennessee');
  const body = `<header class="pg-head">
  <p class="kicker">Short-term rental rules</p>
  <h1>Sevier County short-term rental rules, by area</h1>
  <p class="pg-lede">The same cabin can face different rules depending on which side of a city line it sits on. Gatlinburg, Pigeon Forge and Sevierville each run their own permits. Everything outside city limits answers to Sevier County. Find your area, then check the details.</p>
  <p class="pg-meta">Facts checked against official sources on ${esc(ymd(FACTS.verified))}. Meeting agendas checked every morning.</p>
</header>
<section class="pg-sec">
  <h2>Compare the areas</h2>
  <div class="tbl-wrap"><table class="pg-table cmp"><thead><tr><th>Area</th><th>Permit</th><th>Cost</th><th>Inspection</th><th>Rules Watch</th></tr></thead><tbody>
  ${areas.map(a => { const w = watchOf(a.watch); return `<tr><th scope="row"><a href="/rules/${a.slug}.html">${esc(a.short)}</a></th><td>${esc(a.permit)}</td><td>${esc(a.fee)}</td><td>${esc(a.inspection)}</td><td>${w ? `<span class="dot ${w.cls === 'ok' ? 'ok' : 'alert'}"></span>${esc(w.status)}` : '—'}</td></tr>`; }).join('')}
  </tbody></table></div>
</section>
<section class="pg-sec">
  <h2>Which rules apply to your cabin?</h2>
  <ol class="steps">
    <li><b>Check the city line, not the mailing address.</b> A Sevierville or Pigeon Forge mailing address can sit outside city limits. Sevierville has a ${ext('https://www.seviervilletn.org/467/Short-Term-Rentals', 'city limits verification map')}.</li>
    <li><b>Inside a city:</b> follow that city's permit rules, get a city business license and a county business license, and pay lodging tax to the city. ${ext('https://www.seviercountytn.gov/government/county_officials/sevier_county_clerk/business_license.php', 'Sevier County Clerk')}</li>
    <li><b>Outside city limits:</b> get the county's yearly Fire Marshal permit, a county business license, and pay lodging tax to the County Trustee.</li>
    <li><b>Buying a rental?</b> Ask whether the current permit transfers to you. In Pigeon Forge's R-1 zone, it doesn't.</li>
  </ol>
</section>
${tn ? `<section class="pg-sec"><h2>Tennessee</h2><p class="watch-status ${tn.cls === 'ok' ? 'ok' : 'alert'}">${esc(tn.status)}</p><p class="pg-note">State bills that could affect short-term rentals are checked every morning during session. ${ext(tn.url, 'Tennessee bill search')}</p></section>` : ''}`;
  out('rules/index.html', page({ file: 'rules/index.html', title: 'Sevier County short-term rental rules by area', desc: 'Compare short-term rental permits, fees and inspections in Gatlinburg, Pigeon Forge, Sevierville and unincorporated Sevier County, with meeting agendas checked every morning.', crumbs: [['STR rules', 'rules/']], body }));
}

// ---------- market ----------
function marketBody(asof) {
  const G = D.gap, H = D.heat, M = D.mos;
  const at = (s, k) => { const i = s.dates.indexOf(k); return i < 0 ? null : i; };
  const gi = at(G, asof), gy = at(G, monthsBack(asof, 12));
  const top = G.top[gi], bot = G.bottom[gi];
  const topY = gy != null ? pct(top, G.top[gy]) : null, botY = gy != null ? pct(bot, G.bottom[gy]) : null;
  const inv = series('2023-01', D.inventory), dtp = series('2023-01', D.dtp), sale = series('2023-01', D.sale);
  const saleM = Object.keys(sale).filter(k => k <= asof).sort().at(-1);
  const heat = H.values[at(H, asof)], heatY = H.values[at(H, monthsBack(asof, 12))];
  const mos = M.values[at(M, asof)], mosY = M.values[at(M, monthsBack(asof, 12))];
  const lbl = heat < 45 ? "buyer's market" : heat > 55 ? "seller's market" : 'balanced market';
  const card = (k, v, sub) => `<div><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const yo = v => v == null ? '' : `${sgn(v)} from a year ago`;
  const invY = inv[monthsBack(asof, 12)], dtpY = dtp[monthsBack(asof, 12)], saleY = sale[monthsBack(saleM, 12)];
  const lad = D.ladder;
  const towns = Object.keys(lad || {});
  const R = C.rates || {};
  const lines = [
    `The typical higher-priced home in Sevier County was worth ${usd(top)} in ${ym(asof)}, ${upDown(topY)} ${topY != null ? Math.abs(topY).toFixed(1) + '%' : ''} from a year earlier.`,
    `There were ${inv[asof]?.toLocaleString('en-US') ?? '—'} homes for sale${invY ? `, ${upDown(pct(inv[asof], invY))} ${Math.abs(pct(inv[asof], invY)).toFixed(0)}% from a year earlier` : ''}, and about ${mos} months of supply.`,
    `Zillow's market heat index read ${heat}, which points to a ${lbl}.`
  ];
  return { top, html: `<section class="pg-sec">
  <p class="pg-summary">${lines.map(esc).join(' ')}</p>
  <div class="pg-stats">
    ${card('Typical value, higher-priced homes', usd(top), yo(topY))}
    ${card('Typical value, lower-priced homes', usd(bot), yo(botY))}
    ${card(`Median sale price (${MON[+saleM.slice(5) - 1]})`, sale[saleM] ? usd(sale[saleM]) : '—', saleY ? yo(pct(sale[saleM], saleY)) : '')}
    ${card('Homes for sale', inv[asof]?.toLocaleString('en-US') ?? '—', invY ? yo(pct(inv[asof], invY)) : '')}
    ${card('Months of supply', mos ?? '—', mosY != null ? `${mosY} a year ago` : '')}
    ${card('Days to pending', dtp[asof] ?? '—', dtpY ? `${dtpY} a year ago` : '')}
    ${card('Market heat index', heat ?? '—', `${heatY != null ? heatY + ' a year ago · ' : ''}50 is balanced`)}
    ${card('30-year mortgage rate', D.rate ? D.rate.toFixed(2) + '%' : '—', D.rate_date ? `Freddie Mac, week of ${md(D.rate_date)}` : '')}
  </div>
  <p class="pg-note">Higher-priced and lower-priced homes are the top and bottom thirds of the market. Sevierville metro (all of Sevier County), single-family homes and condos. Source: ${ext('https://www.zillow.com/research/data/', 'Zillow Research')}.</p>
</section>
${towns.length ? `<section class="pg-sec">
  <h2>Typical home value by bedrooms</h2>
  <div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>Bedrooms</th>${towns.map(t => `<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>
  ${['1', '2', '3', '4', '5'].map(b => `<tr><th scope="row">${b === '5' ? '5+' : b}</th>${towns.map(t => { const c = lad[t][b]; return `<td>${c ? `${usd(c.value)} <small class="${c.yoy < 0 ? 'neg' : 'pos'}">${sgn(c.yoy)}</small>` : '—'}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div>
  <p class="pg-note">Middle third of homes in each city, ${esc(ym(D.ladderAsof || asof))}, with the change from a year earlier. Source: Zillow Research.</p>
</section>` : ''}
${R.adr ? `<section class="pg-sec">
  <h2>Nightly rate and occupancy by month</h2>
  <div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>Month</th>${R.months.map(m => `<th>${m}</th>`).join('')}</tr></thead><tbody>
  <tr><th scope="row">Average nightly rate</th>${R.adr.map(v => `<td>${usd(v)}</td>`).join('')}</tr>
  <tr><th scope="row">Occupancy</th>${R.occ.map(v => `<td>${Math.round(v)}%</td>`).join('')}</tr>
  <tr><th scope="row">Season</th>${R.season.map(v => `<td>${esc(v)}</td>`).join('')}</tr>
  </tbody></table></div>
  <p class="pg-note">Sevier County, all active Airbnb listings, ${esc(R.period)}. Source: ${ext('https://www.airroi.com/airbnb-data/united-states/tennessee/sevier-county', 'AirROI')}. Want to know how many booked nights cover your mortgage? Use the <a href="/market/break-even/">free break-even calculator</a>.</p>
</section>` : ''}` };
}
{
  const asof = D.asof;
  const mb = marketBody(asof);
  const archFile = `market/${asof}.html`;
  const archTitle = `Sevier County cabin market report, ${ym(asof)}`;
  out(archFile, page({ file: archFile, title: archTitle, desc: `Home values, sale prices, inventory, months of supply and nightly rates for Sevier County, Tennessee in ${ym(asof)}.`, crumbs: [['Market report', 'market/'], [ym(asof), archFile]], body: `<header class="pg-head"><p class="kicker">Monthly market report</p><h1>${esc(archTitle)}</h1><p class="pg-meta">Numbers as of ${esc(ym(asof))}. Saved when Zillow published them.</p></header>${mb.html}` }), { freeze: true });
  const months = fs.readdirSync(path.join(root, 'market')).filter(f => /^\d{4}-\d{2}\.html$/.test(f)).map(f => f.slice(0, 7)).sort().reverse();
  const intro = `<header class="pg-head">
  <p class="kicker">Updated monthly</p>
  <h1>Sevier County cabin market report</h1>
  <p class="pg-lede">Home values, sales, supply and nightly rates for Gatlinburg, Pigeon Forge, Sevierville and the rest of Sevier County. New numbers arrive each month when Zillow publishes them, and every month is saved below.</p>
  <p class="pg-meta">Latest numbers: ${esc(ym(asof))}. Page checked ${esc(ymd(TODAY))}.</p>
</header>`;
  const charts = fs.readFileSync(path.join(root, 'scripts', 'parts', 'market.html'), 'utf8').replace(/\s*<p class="sec-more"><a href="market\/">[\s\S]*?<\/p>/, '').replace('<h2 class="market-title">Sevier County cabin market</h2>', '<h2 class="market-title">The market at a glance</h2>');
  const body = `${charts}
<div class="wrap pg">
${mb.html}
<section class="pg-sec">
  <h2>Past reports</h2>
  <ul class="pg-links">${months.map(m => `<li><a href="/market/${m}.html"><b>${esc(ym(m))}</b><span>Sevier County cabin market report</span></a></li>`).join('')}</ul>
</section>
</div>`;
  out('market/index.html', page({ file: 'market/index.html', title: 'Sevier County cabin market report', desc: 'Monthly Sevier County, Tennessee home values, median sale price, inventory, months of supply, days to pending and Airbnb nightly rates, from Zillow Research and AirROI.', crumbs: [['Market report', 'market/']], wide: true, intro, body, scripts: '<script src="/vendor/chart.umd.min.js"></script><script src="/data.js"></script><script src="/content.js"></script><script src="/app.js?v=20261201r"></script>' }));
  months.forEach(m => written.includes(`market/${m}.html`) || written.push(`market/${m}.html`));
}

// ---------- big weekends ----------
{
  const al = (BIG.alerts || []).filter(a => a.end >= TODAY).sort((a, b) => a.start.localeCompare(b.start));
  const spans = (C.spans || []).filter(s => s.e >= TODAY);
  const kind = k => ({ conv: 'Convention', fest: 'Festival', big: 'Big draw', race: 'Race', show: 'Car show' }[k] || 'Event');
  const body = `<header class="pg-head">
  <p class="kicker">For pricing and minimum stays</p>
  <h1>Big weekends to price for in the Smokies</h1>
  <p class="pg-lede">Conventions, festivals and big draws that fill Gatlinburg, Pigeon Forge and Sevierville cabins. Each one has a date to review your rates and minimum stays, ${BIG.lead_days || 30} days before it starts, plus the typical nightly rate and occupancy for that month.</p>
  <p class="pg-meta">Checked every morning.</p>
</header>
<section class="pg-sec">
  <h2>Coming up</h2>
  ${al.length ? `<div class="tbl-wrap"><table class="pg-table bw"><thead><tr><th>Dates</th><th>Event</th><th>Where</th><th>Review rates by</th><th>That month</th></tr></thead><tbody>
  ${al.map(a => `<tr><td><b>${esc(a.dates)}</b></td><td>${ext(a.url, esc(a.title))}<small>${kind(a.kind)}</small></td><td>${esc(a.place)}</td><td>${esc(md(a.alert_on))}${a.alert_on <= TODAY ? ' <small class="flag">Review now</small>' : ''}</td><td>${a.market ? `${usd(a.market.adr)} avg rate · ${Math.round(a.market.occ)}% occupied · ${esc(a.market.season)} season` : '—'}</td></tr>`).join('')}
  </tbody></table></div>` : '<p>No big weekends listed right now. Check back soon.</p>'}
  <p class="pg-note">Month rates and occupancy: Sevier County Airbnb listings, ${esc(C.rates?.period || '')}. Source: AirROI.</p>
</section>
${spans.length ? `<section class="pg-sec">
  <h2>Longer seasons</h2>
  <ul class="pg-links">${spans.map(s => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b><span>${esc(md(s.s))} to ${esc(md(s.e))}${s.e.slice(0, 4) !== s.s.slice(0, 4) ? ', ' + s.e.slice(0, 4) : ''}</span></a></li>`).join('')}</ul>
</section>` : ''}
<section class="pg-sec bw-remind" id="alerts">
  <h2>Get a reminder</h2>
  <p>Get a free email ${BIG.lead_days || 30} days before each big weekend, with last year's average rate for that month and a quick pricing checklist. Only alerts, nothing else.</p>
  <form class="sub-form" action="https://join.thesmokiesbrief.com/signup" method="post" data-signup data-done="You’re signed up" novalidate>
    <input type="hidden" name="lists" value="weekends"><input type="hidden" name="src" value="big-weekends"><div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
    <label class="sr" for="bwEm">Email address</label>
    <input id="bwEm" name="email" type="email" placeholder="you@email.com" autocomplete="email" required>
    <button class="btn btn-ember" type="submit">Get big weekend alerts</button>
  </form>
  <p class="pg-note">Prefer your calendar? <a href="webcal://thesmokiesbrief.com/data/big-weekends.ics">Subscribe to the big weekends calendar</a>, with the review date built in.</p>
</section>`;
  out('big-weekends/index.html', page({ file: 'big-weekends/index.html', title: 'Big weekends to price for in the Smokies', desc: 'Upcoming conventions, festivals and big draws in Pigeon Forge, Gatlinburg and Sevierville, with a date to review cabin rates and the typical nightly rate for that month.', crumbs: [['Big weekends', 'big-weekends/']], body, ld: al.slice(0, 20).map(a => ({ '@type': 'Event', name: a.title, startDate: a.start, endDate: a.end, eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', eventStatus: 'https://schema.org/EventScheduled', location: { '@type': 'Place', name: a.place, address: { '@type': 'PostalAddress', addressRegion: 'TN', addressCountry: 'US', addressLocality: /gatlinburg/i.test(a.place) ? 'Gatlinburg' : /sevierville/i.test(a.place) ? 'Sevierville' : 'Pigeon Forge' } }, url: a.url })) }));
}

// ---------- weekly archive ----------
{
  const wk = mondayOf(TODAY), end = addDays(wk, 6);
  const file = `brief/${wk}.html`;
  const items = (HEAD.items || []).filter(h => h.d >= wk && h.d <= end).sort((a, b) => (b.w || 0) - (a.w || 0) || b.at.localeCompare(a.at)).slice(0, 10);
  const week = (C.now?.week || []);
  const upcoming = (BIG.alerts || []).filter(a => a.start >= wk && a.start <= addDays(wk, 45)).slice(0, 6);
  const W = RULES.towns || {};
  const mb = D.gap ? { top: D.gap.top.at(-1), asof: D.asof } : null;
  const title = `The Smokies Brief, week of ${ymd(wk)}`;
  const body = `<header class="pg-head">
  <p class="kicker">Weekly archive</p>
  <h1>${esc(title)}</h1>
  <p class="pg-meta">${esc(ymd(wk))} to ${esc(ymd(end))}. ${TODAY <= end ? 'This week is still in progress and updates every morning.' : 'Saved at the end of the week.'}</p>
</header>
${week.length ? `<section class="pg-sec"><h2>This week at a glance</h2><div class="pg-stats">${week.map(([v, k]) => `<div><b>${esc(v)}</b><small>${esc(k)}</small></div>`).join('')}</div></section>` : ''}
${items.length ? `<section class="pg-sec"><h2>Top Smokies stories</h2><ul class="pg-news">${items.map(h => `<li>${ext(h.u, esc(h.t))}<small>${esc(h.src)} · ${esc(md(h.d))}${h.tag ? ' · ' + esc(h.tag) : ''}</small>${h.dek ? `<p>${esc(h.dek)}</p>` : ''}</li>`).join('')}</ul><p class="pg-note">Headlines link to their original publishers.</p></section>` : ''}
<section class="pg-sec"><h2>Rules Watch</h2><ul class="pg-links">${[['gatlinburg', 'Gatlinburg', 'rules/gatlinburg.html'], ['pigeonforge', 'Pigeon Forge', 'rules/pigeon-forge.html'], ['sevierville', 'Sevierville', 'rules/sevierville.html'], ['county', 'Sevier County', 'rules/sevier-county.html'], ['tennessee', 'Tennessee', 'rules/']].filter(([k]) => W[k]).map(([k, n, u]) => `<li><a href="/${u}"><b>${n}</b><span>${esc(W[k].status)}</span></a></li>`).join('')}</ul></section>
${upcoming.length ? `<section class="pg-sec"><h2>Big weekends in the next six weeks</h2><ul class="pg-links">${upcoming.map(a => `<li><a href="/big-weekends/"><b>${esc(a.dates)}: ${esc(a.title)}</b><span>${esc(a.place)} · review rates by ${esc(md(a.alert_on))}</span></a></li>`).join('')}</ul></section>` : ''}
${mb ? `<section class="pg-sec"><h2>Market</h2><p>Typical higher-priced home value in Sevier County: <b>${usd(mb.top)}</b> (${esc(ym(mb.asof))}). 30-year mortgage rate: <b>${D.rate?.toFixed(2)}%</b>. <a href="/market/">Full market report →</a></p></section>` : ''}`;
  out(file, page({ file, title, desc: `Smokies cabin owner news, Rules Watch, big weekends and market numbers for the week of ${ymd(wk)}.`, crumbs: [['Weekly archive', 'brief/'], [`Week of ${ymd(wk)}`, file]], body }));
  const weeks = fs.readdirSync(path.join(root, 'brief')).filter(f => /^\d{4}-\d{2}-\d{2}\.html$/.test(f)).map(f => f.slice(0, 10)).sort().reverse();
  weeks.forEach(w => written.includes(`brief/${w}.html`) || written.push(`brief/${w}.html`));
  out('brief/index.html', page({ file: 'brief/index.html', title: 'The Smokies Brief weekly archive', desc: 'Every week of The Smokies Brief: Smoky Mountain cabin owner news, Rules Watch, big weekends and market numbers.', crumbs: [['Weekly archive', 'brief/']], body: `<header class="pg-head"><p class="kicker">Weekly archive</p><h1>The Smokies Brief, every week</h1><p class="pg-lede">News, rules and numbers for Smoky Mountain cabin owners, saved one week at a time.</p></header><section class="pg-sec"><ul class="pg-links">${weeks.map(w => `<li><a href="/brief/${w}.html"><b>Week of ${esc(ymd(w))}</b><span>${w === wk ? 'This week, updated every morning' : 'Saved'}</span></a></li>`).join('')}</ul></section>` }));
}

// ---------- Platform Watch (data/platforms.json, from scripts/build_platforms.js) ----------
{
  const P = read('data/platforms.json', { items: [] });
  const NAMES = { airbnb: 'Airbnb', vrbo: 'Vrbo', hospitable: 'Hospitable' };
  const SRC = { airbnb: ['Airbnb Community Center, Airbnb updates', 'https://communitycenter.airbnb.com/forum/ae26c59b-17b5-4904-af06-3212bff8d693'], vrbo: ['Expedia Group partner blog', 'https://partner.expediagroup.com/en-us/resources/blog'], hospitable: ['Hospitable product updates', 'https://community.hospitable.com/product-updates-3'] };
  const items = (P.items || []).filter(i => i.d <= TODAY);
  const tags = [...new Set(items.map(i => i.tag))];
  const groups = []; for (const i of items) { const k = i.d.slice(0, 7); let g = groups.find(x => x.k === k); if (!g) groups.push(g = { k, list: [] }); g.list.push(i); }
  const chip = (attr, val, label, on) => `<button type="button" class="pw-chip" data-${attr}="${esc(val)}" aria-pressed="${on ? 'true' : 'false'}">${esc(label)}</button>`;
  const body = `<header class="pg-head">
  <p class="kicker">Platform Watch</p>
  <h1>What's changing on Airbnb, Vrbo and Hospitable</h1>
  <p class="pg-lede">Policy changes, fees, protection programs and new host tools, straight from each company's own update pages. Each one shows the company's headline and first line, linked to the full post. Checked every morning.</p>
</header>
<section class="pg-sec">
  <div class="pw-filters" role="group" aria-label="Filter updates">
    <div class="pw-row">${chip('p', 'all', 'All platforms', true)}${Object.entries(NAMES).map(([k, n]) => chip('p', k, n, false)).join('')}</div>
    <div class="pw-row">${chip('tag', 'all', 'Every kind', true)}${tags.map(t => chip('tag', t, t, false)).join('')}</div>
  </div>
  ${groups.length ? groups.map(g => `<div class="pw-month" data-month><h2>${esc(ym(g.k))}</h2><ol class="pw-list">${g.list.map(i => `<li data-p="${i.p}" data-tag="${esc(i.tag)}"><a href="${esc(i.u)}" target="_blank" rel="noopener"><span class="pw-meta"><span class="pw-badge pw-${i.p}">${NAMES[i.p]}</span><span class="pw-tag">${esc(i.tag)}</span><time datetime="${i.d}">${esc(md(i.d))}</time></span><b>${esc(i.t)}</b>${i.s ? `<span class="pw-s">${esc(i.s)}</span>` : ''}</a></li>`).join('')}</ol></div>`).join('') : '<p>No updates collected yet. Check back tomorrow morning.</p>'}
  <p class="pw-empty" hidden>Nothing matches those filters yet.</p>
</section>
<section class="pg-sec">
  <h2>Where these come from</h2>
  <ul class="srcs">${Object.entries(SRC).map(([k, [n, u]]) => `<li><b>${NAMES[k]}:</b> ${ext(u, esc(n))}</li>`).join('')}</ul>
  <p class="pg-note">Headlines and first lines are the companies' own words. Community chatter, awards and travel-trend posts are left out. The Brief has a Hospitable referral link elsewhere on the site; it doesn't decide what shows up here.</p>
</section>`;
  const scripts = `<script>
(function(){var f={p:'all',tag:'all'};var chips=document.querySelectorAll('.pw-chip');
function run(){var any=false;document.querySelectorAll('.pw-month').forEach(function(m){var n=0;m.querySelectorAll('li').forEach(function(li){var ok=(f.p==='all'||li.dataset.p===f.p)&&(f.tag==='all'||li.dataset.tag===f.tag);li.hidden=!ok;if(ok)n++;});m.hidden=!n;if(n)any=true;});document.querySelector('.pw-empty').hidden=any;}
chips.forEach(function(c){c.addEventListener('click',function(){var k=c.dataset.p!==undefined?'p':'tag';f[k]=c.dataset[k];document.querySelectorAll('.pw-chip[data-'+k+']').forEach(function(o){o.setAttribute('aria-pressed',o===c?'true':'false');});run();});});})();
</script>`;
  out('platforms/index.html', page({ file: 'platforms/index.html', title: 'Platform Watch: Airbnb, Vrbo and Hospitable updates for hosts', desc: 'Policy changes, fees, protection programs and new host tools from Airbnb, Vrbo and Hospitable, collected every morning from each company’s own update pages.', crumbs: [['Platform Watch', 'platforms/']], body, scripts }));
}

// ---------- Hiring an agent or builder (hand-written guide; no listings, nobody pays to appear) ----------
{
  const q = (id, items) => `<ul class="hb-list">${items.map(([b, t], i) => `<li><label><input type="checkbox" data-k="${id}-${i}"><span><b>${b}</b> ${t}</span></label></li>`).join('')}</ul>`;
  const body = `<header class="pg-head">
  <p class="kicker">Owner's guide</p>
  <h1>Hiring a real estate agent or cabin builder in the Smokies</h1>
  <p class="pg-lede">The Brief doesn't list or recommend agents or builders, and nobody pays to appear here. This page gives you the official lookups, the questions worth asking and the warning signs, so you can vet anyone yourself. Tick the questions as you go; your checks stay on this device.</p>
</header>
<section class="pg-sec">
  <h2>Check a license first</h2>
  <div class="hb-cards">
    <div><span>Agents</span><b>Real estate license</b><p>Search the state's ${ext('https://verify.tn.gov/', 'Verify a License')} tool under the Real Estate Commission. It shows license status, the firm they work under and any public discipline.</p></div>
    <div><span>Agents</span><b>Local Realtors</b><p>The ${ext('https://members.gsmar.org/realtor-directory', 'Great Smoky Mountains Association of REALTORS® directory')} lists local members and their firms.</p></div>
    <div><span>Builders</span><b>Contractor license</b><p>In Tennessee, a ${ext('https://www.tn.gov/commerce/regboards/contractors.html', 'contractor license')} is required before bidding on a job of $25,000 or more. Check it on ${ext('https://verify.tn.gov/', 'Verify a License')} under the Board for Licensing Contractors.</p></div>
    <div><span>Builders</span><b>Classification and limit</b><p>Look for a residential classification (BC-A or BC-A/r) or a broader building one. Every license carries a ${ext('https://preprod.tn.gov/commerce/regboards/contractor/how-to-become-a-licensed-contractor.html', 'monetary limit')}; your project should fit under it.</p></div>
  </div>
</section>
<section class="pg-sec">
  <h2>Questions for an agent</h2>
  ${q('agent', [
    ['How many cabins have you sold here in the last two years?', 'Ask for a few addresses or MLS numbers. Cabins sell differently from houses in town.'],
    ['Can you get the seller\'s actual rental income?', 'Booking statements or tax records from the platform, not a projection or a management company\'s estimate.'],
    ['Does the rental permit transfer to me?', 'It depends on the area. In Pigeon Forge\'s R-1 zone, it doesn\'t. Check our <a href="/rules/">rules by area</a>.'],
    ['Is it inside city limits or in the county?', 'The mailing address can say Sevierville or Pigeon Forge when the cabin sits outside the city.'],
    ['Are there HOA or POA rules on rentals?', 'Some communities limit rentals or charge extra dues. Ask for the documents before you go under contract.'],
    ['What do the driveway, septic and access look like in winter?', 'Steep drives and old septic systems are the common surprises.'],
    ['What does the buyer agreement say about your pay?', 'Realtors now ask buyers to sign a ' + ext('https://www.nar.realtor/node/200313', 'written buyer agreement') + ' before touring. Read the compensation line.']
  ])}
</section>
<section class="pg-sec">
  <h2>Questions for a builder</h2>
  ${q('builder', [
    ['What\'s your license number?', 'Then check it yourself, including the monetary limit.'],
    ['How many cabins have you built on lots like mine?', 'Steep lots, long driveways and retaining walls change the cost. Ask to see one finished cabin and one under way.'],
    ['Who pulls the building permit?', 'The builder should, in their own name, with the county or city building office for your lot.'],
    ['Has the lot passed a soil test for septic?', 'Without city sewer, a ' + ext('https://www.tn.gov/environment/permits/water/septic-systems-permits.html', 'state septic permit') + ' comes first, and the soil decides what you can build.'],
    ['What\'s the draw schedule?', 'Payments should follow finished stages and passed inspections, all in a written contract.'],
    ['Will you give me lien waivers with each payment?', 'On a rental that isn\'t your main home, subcontractors and suppliers can usually ' + ext('https://www.mechanicslien.com/tennessee', 'file a lien') + ' if they go unpaid, even after you\'ve paid the builder.'],
    ['What insurance do you carry?', 'Ask for certificates for general liability and workers\' comp.'],
    ['Can I talk to owners who rent out cabins you built?', 'They\'ll tell you how it held up after a few seasons of guests.']
  ])}
</section>
<section class="pg-sec">
  <h2>Warning signs</h2>
  <ul class="hb-flags">
    <li>No license number, or a name that doesn't match the state record</li>
    <li>A large cash deposit before any work or paperwork</li>
    <li>Asking you to pull the permit in your name</li>
    <li>No written contract, or change orders that are never written down</li>
    <li>Rental income shown only as a projection, never as statements</li>
    <li>Pressure to decide before you've checked anything on this page</li>
  </ul>
  <button type="button" class="btn btn-sm hb-print">Print these questions</button>
</section>
<section class="pg-sec">
  <h2>Building offices</h2>
  <ul class="srcs">
    <li><b>Outside city limits:</b> ${ext('https://www.seviercountytn.gov/government/departments/services/building_inspections.php', 'Sevier County Building Inspections')}</li>
    <li><b>Gatlinburg:</b> ${ext('https://www.gatlinburgtn.gov/page/codes-and-permits', 'Codes and Permits')}</li>
    <li><b>Pigeon Forge:</b> ${ext('https://www.cityofpigeonforgetn.gov/226/Building-Department', 'Building Department')}</li>
    <li><b>Sevierville:</b> ${ext('https://www.seviervilletn.org/240/Building-Development-Information', 'Building and Development')}</li>
  </ul>
</section>
<section class="pg-sec">
  <h2>Check what you're told</h2>
  <div class="pg-links-wrap"><ul class="pg-links">
    <li><a href="/rules/"><b>STR rules by area</b><span>Permits, fees, inspections and whether a permit transfers</span></a></li>
    <li><a href="/market/"><b>Market report</b><span>Home values, months of supply and nightly rates</span></a></li>
    <li><a href="/big-weekends/"><b>Big weekends</b><span>The dates that drive a cabin's year</span></a></li>
    <li><a href="/owners/"><b>Owner map</b><span>Where Smokies cabin owners live</span></a></li>
  </ul></div>
</section>`;
  const scripts = `<script>
(function(){var K='sb-hiring';var s={};try{s=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
document.querySelectorAll('.hb-list input').forEach(function(b){b.checked=!!s[b.dataset.k];b.addEventListener('change',function(){s[b.dataset.k]=b.checked;try{localStorage.setItem(K,JSON.stringify(s))}catch(e){}});});
var p=document.querySelector('.hb-print');if(p)p.addEventListener('click',function(){window.print()});})();
</script>`;
  out('hiring/index.html', page({ file: 'hiring/index.html', title: 'Hiring a real estate agent or cabin builder in the Smokies', desc: 'How to check a Tennessee real estate or contractor license, the questions to ask an agent or cabin builder in Sevier County, and the warning signs to watch for.', crumbs: [['Hiring help', 'hiring/']], body, scripts }));
}

// ---------- owner map and Cabin Watch (scripts/build_owners.js) ----------
try { require('./build_owners.js')({ page, out, esc, SITE, root, TODAY }); } catch (e) { console.log('Owner pages failed: ' + e.message); }

// ---------- section pages: host tools, today, news, break-even, about (scripts/build_hubs.js) ----------
try { require('./build_hubs.js')({ page, out, esc, SITE, root, TODAY, C, D, md }); } catch (e) { console.log('Section pages failed: ' + e.message); if (process.env.STRICT) throw e; }

// ---------- shared header and footer on hand-edited pages (scripts/site_chrome.js) ----------
{
  const issues = fs.existsSync(path.join(root, 'brief')) ? fs.readdirSync(path.join(root, 'brief')).filter(f => /^\d{4}-\d{2}-\d{2}\.html$/.test(f)).sort() : [];
  const latest = issues.length ? 'brief/' + issues.at(-1) : 'brief/';
  for (const f of ['index.html', 'cards.html', 'posts.html', 'checklists.html', 'privacy.html', 'thanks.html']) {
    const p = path.join(root, f); if (!fs.existsSync(p)) continue;
    const old = fs.readFileSync(p, 'utf8');
    let html = CHROME.syncChrome(old, f);
    html = html.replace(/<!-- LATESTISSUE:START -->[\s\S]*?<!-- LATESTISSUE:END -->/, `<!-- LATESTISSUE:START --><a href="${latest}">Read the latest Monday Brief →</a><!-- LATESTISSUE:END -->`)
      .replace(/<!-- SEEISSUE:START -->[\s\S]*?<!-- SEEISSUE:END -->/, `<!-- SEEISSUE:START --><a href="${latest}">See the latest issue</a><!-- SEEISSUE:END -->`);
    if (html !== old) fs.writeFileSync(p, html);
  }
}

// ---------- sitemap ----------
{
  const base = [['', 'index.html'], ['checklists.html', 'checklists.html'], ['cards.html', 'cards.html'], ['posts.html', 'posts.html'], ['privacy.html', 'privacy.html'], ['downloads/smokies-seasonal-checklists.pdf'], ['downloads/smokies-winter-guest-guide.pdf']];
  // Hand-edited files: their sitemap date moves only when their content changes (tracked by a hash).
  const hashPath = path.join(root, 'data', 'pages-hash.json'), hashes = read('data/pages-hash.json', {});
  base.forEach(([u]) => {
    const k = u || 'index.html', f = path.join(root, k);
    if (fs.existsSync(f)) { const h = require('crypto').createHash('sha1').update(fs.readFileSync(f)).digest('hex'); if (hashes[k] && hashes[k] !== h) lastmod[k] = TODAY; hashes[k] = h; }
    if (!lastmod[k]) lastmod[k] = TODAY;
  });
  fs.writeFileSync(hashPath, JSON.stringify(hashes, null, 1) + '\n');
  const urls = base.map(([u]) => [SITE + u, lastmod[u || 'index.html']]);
  for (const f of [...new Set(written)].sort()) urls.push([SITE + f.replace(/index\.html$/, ''), lastmod[f] || TODAY]);
  lastmod['index.html'] = TODAY; // the homepage changes every day
  urls[0][1] = TODAY;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `  <url><loc>${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(root, 'sitemap.xml'), xml);
  fs.writeFileSync(lastmodPath, JSON.stringify(lastmod, null, 1) + '\n');
  console.log(`Pages: ${[...new Set(written)].length}. Sitemap: ${urls.length} URLs.`);
}
