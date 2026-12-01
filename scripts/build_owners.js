// The owner map pages: /owners/ (the data story), one page per top state and top metro area, and /cabin-watch/.
// Called from build_pages.js, which writes the files and the sitemap. No AI, no keys.
// Data: data/owners/summary.json (counts only; made once by scripts/owners_aggregate.py from county tax records).
// Public copy stays evergreen: rounded headline numbers, no dates on the page (dates live only in search metadata).
const fs = require('fs');
const path = require('path');

const STATES = ['FL', 'GA', 'CA', 'NC', 'OH', 'AL', 'TX', 'KY', 'SC', 'IL'];
const METROS = [
  ['Miami-Fort Lauderdale-West Palm Beach, FL', 'miami', 'Miami', 'South Florida'],
  ['Atlanta-Sandy Springs-Roswell, GA', 'atlanta', 'Atlanta', 'metro Atlanta'],
  ['Tampa-St. Petersburg-Clearwater, FL', 'tampa', 'Tampa Bay', 'the Tampa Bay area'],
  ['Chicago-Naperville-Elgin, IL-IN', 'chicago', 'Chicago', 'the Chicago area'],
  ['Cincinnati, OH-KY-IN', 'cincinnati', 'Cincinnati', 'the Cincinnati area'],
  ['New York-Newark-Jersey City, NY-NJ', 'new-york', 'New York', 'the New York area'],
  ['Charlotte-Concord-Gastonia, NC-SC', 'charlotte', 'Charlotte', 'the Charlotte area'],
  ['Los Angeles-Long Beach-Anaheim, CA', 'los-angeles', 'Los Angeles', 'the Los Angeles area'],
  ['Dallas-Fort Worth-Arlington, TX', 'dallas-fort-worth', 'Dallas-Fort Worth', 'Dallas-Fort Worth'],
  ['Houston-Pasadena-The Woodlands, TX', 'houston', 'Houston', 'the Houston area']
];
const SLUG = s => s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const TOWNS = ['Gatlinburg', 'Pigeon Forge', 'Sevierville', 'Wears Valley', 'Pittman Center', 'Kodak', 'Townsend', 'Walland'];
const JOIN = 'https://join.thesmokiesbrief.com/signup';
const SIGNUP_LINE = 'Free alerts (and the Monday Brief if you tick the box), plus an occasional note from our publisher\u2019s businesses, Againstay and The Host Builder. Unsubscribe any time.';

module.exports = function buildOwners({ page, out, esc, SITE, root, TODAY }) {
  const S = JSON.parse(fs.readFileSync(path.join(root, 'data', 'owners', 'summary.json'), 'utf8'));
  const T = S.totals;
  // Editorial revision date for search metadata only (never shown). Change it when the owner pages' content changes.
  const REVISED = JSON.parse(fs.readFileSync(path.join(root, 'data', 'owners', 'meta.json'), 'utf8')).revised;
  const n = v => Number(v).toLocaleString('en-US');
  const pc = v => Math.round(v * 100) + '%';
  const share = v => { // plain-English share
    const p = v * 100;
    const B = [[13, 17, 'about one in seven'], [17, 23, 'about one in five'], [23, 28, 'about a quarter'], [28, 37, 'about a third'], [37, 43, 'about four in ten'], [43, 47, 'nearly half'], [47, 55, 'about half'], [55, 58, 'more than half'], [58, 64, 'about six in ten'], [64, 68, 'about two in three'], [68, 72, 'about seven in ten'], [72, 78, 'about three in four'], [78, 85, 'about four in five'], [85, 92, 'about nine in ten']];
    const b = B.find(([lo, hi]) => p >= lo && p < hi);
    return b ? b[2] : 'about ' + Math.round(p) + '%';
  };
  const shareOf = v => { const t = share(v); return /half|third|quarter|%$/.test(t) ? t + ' of' : t; };
  const moreThan = v => 'More than ' + n(v >= 10000 ? Math.floor(v / 1000) * 1000 : v >= 1000 ? Math.floor(v / 100) * 100 : v);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const round = v => v >= 10000 ? n(Math.floor(v / 1000) * 1000) + '+' : v >= 1000 ? n(Math.floor(v / 100) * 100) + '+' : v >= 100 ? n(Math.floor(v / 10) * 10) + '+' : n(v);
  const hours = mi => { const h = mi * 1.15 / 65; return h < 1.5 ? 'about an hour' : `about ${Math.round(h)} hours`; };
  const metroShort = m => m.split(',')[0].split('-')[0].split('/')[0].trim();
  const metroPage = Object.fromEntries(METROS.map(([full, slug, short, phrase]) => [full, { slug, short, phrase }]));
  const statePage = st => STATES.includes(st) ? `owners/${SLUG(S.states[st].name)}/` : null;
  const metroIdx = {}; // index in the map file, for the map filter
  try { JSON.parse(fs.readFileSync(path.join(root, 'owners', 'data', 'map.json'), 'utf8')).metros.forEach((m, i) => { metroIdx[m[0]] = i; }); } catch {}

  // ---------- shared pieces ----------
  const shareBtn = (img, title, text, url) => `<button class="sh-btn" type="button" data-share data-img="${esc(img)}" data-title="${esc(title)}" data-text="${esc(text)}" data-url="${esc(url)}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>Share this</button>`;
  const bars = (rows, { max, unit = '', hi = -1 } = {}) => {
    const m = max || Math.max(...rows.map(r => r[1]));
    return `<div class="ob-bars">${rows.map(([label, v, note], i) => `<div class="ob-row${i === hi ? ' hi' : ''}"><span class="ob-l">${esc(label)}</span><span class="ob-track"><span class="ob-fill" style="width:${Math.max(1.5, v / m * 100).toFixed(1)}%"></span></span><span class="ob-v">${n(v)}${unit}${note ? `<small>${esc(note)}</small>` : ''}</span></div>`).join('')}</div>`;
  };
  const watchForm = (src, { town = '', compact = false, zip = '' } = {}) => `<form class="cw-form${compact ? ' cw-compact' : ''}" action="${JOIN}" method="post" data-signup>
  <input type="hidden" name="lists" value="watch"><input type="hidden" name="src" value="${esc(src)}"><input type="hidden" name="miles" value=""><input type="hidden" name="metro" value="">
  <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
  <fieldset class="cw-towns"><legend>Where's your cabin?</legend><div class="cw-chips">${TOWNS.map(t => `<label class="chip"><input type="checkbox" name="towns" value="${t}"${t === town ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
  <div class="cw-row"><label class="cw-f"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="you@example.com" required></label>
  <label class="cw-f cw-zip"><span>Home ZIP <small>optional</small></span><input name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="postal-code" placeholder="e.g. 33133" value="${esc(zip)}"></label></div>
  ${compact ? '' : `<fieldset class="cw-care"><legend>Who checks on it when you're not there? <small>optional</small></legend><div class="cw-radios">${[['none', 'No one nearby'], ['crew', 'My own cleaner and handyman'], ['manager', 'A management company'], ['self', 'I manage it myself']].map(([v, l]) => `<label><input type="radio" name="care" value="${v}"><span>${l}</span></label>`).join('')}</div></fieldset>`}
  <label class="cw-also"><input type="checkbox" name="lists" value="brief"> Also send me the Monday Brief</label>
  <button class="btn btn-ember" type="submit">Start Cabin Watch</button>
  <p class="cw-fine">${SIGNUP_LINE}</p>
  <p class="cw-msg" role="status" aria-live="polite"></p>
</form>`;
  const watchWhat = `<ul class="cw-list">
  <li><b>Hard freeze</b><span>A freeze warning, or a forecast low of 20° or colder in your town.</span></li>
  <li><b>Power out</b><span>An outage of 50 or more customers near your town that's still on the Sevier County Electric map 15 minutes after we first see it.</span></li>
  <li><b>Big storms</b><span>Severe thunderstorm, high wind, flood and winter storm warnings from the National Weather Service.</span></li>
  <li><b>Fire risk</b><span>Red flag warnings for high fire danger, and burn-permit suspensions.</span></li>
  <li><b>Park roads</b><span>New closures on the park roads near your town, from the National Park Service.</span></li>
</ul>`;
  const watchBlock = (src, opts = {}) => `<section class="pg-sec cwx" id="watch">
  <div class="cw-l"><p class="kicker">Free · Cabin Watch</p><h2>${opts.h || 'Know when something hits your cabin\u2019s town.'}</h2><p>${opts.p || 'Pick your town. We\u2019ll email you when one of these happens there. One email a day at most, only when it matters.'}</p>${watchWhat}</div>
  <div class="cw-r">${watchForm(src, opts)}</div>
</section>`;
  const publisher = src => `<section class="pg-sec pub">
  <p class="kicker">From our publisher</p>
  <h2>Need someone near your cabin?</h2>
  <p>The family that publishes the Brief also runs <a href="https://againstay.com/out-of-state-owners?src=${esc(src)}">Againstay</a>, cabin care for owners who live away (full care from $549 a month, co-host from $349 a month), and <a href="https://thehostbuilder.com/?src=${esc(src)}">The Host Builder</a>, booking websites for cabin hosts ($799 once).</p>
  <p class="pg-note">The Brief stays independent. These are our own businesses, and we label them every time.</p>
</section>`;
  const method = `<section class="pg-sec method" id="method">
  <h2>Where these numbers come from</h2>
  <p>Tennessee Comptroller parcel and tax records for Sevier County and the Townsend and Walland side of Blount County, from one snapshot that doesn't update on its own. We counted tax mailing addresses outside Tennessee, once per address. That's not the same as people or homes: one owner with five cabins counts once, and two co-owners at different addresses count twice. A mailing address isn't proof of where someone lives.</p>
  <p><b>Likely rental cabins</b> are houses and cabins taxed in the commercial class, which is how nightly rentals usually show up in tax records. Of ${n(S.cab_addresses_all)} owner mailing addresses tied to a likely rental cabin, ${n(T.cab)} are outside Tennessee (${pc(T.cab / S.cab_addresses_all)}). <b>All out-of-state owners</b> also includes condos and homes that may or may not be rented.</p>
  <p>Distances are straight-line miles from the center of the home ZIP code to Pigeon Forge, using Census Bureau and <a href="https://www.geonames.org/">GeoNames</a> ZIP locations. Drive times are rough: about 15% more road miles than the straight line, at 65 mph, and only for the lower 48 states. ${n(S.unmapped[0])} addresses aren't on the map or in the distances: ${n(S.military_unmapped)} military mail addresses and ${n(S.unmapped[0] - S.military_unmapped)} with a ZIP code that doesn't match a place. One address with a Tennessee ZIP is marked out of state in the county record, and a few records pair a ZIP code with a different state. We kept both as recorded.</p>
  <p>Purchase years are each address's latest Smokies purchase. They show when today's owners last bought, not how many cabins sold each year.</p>
  <p>This is tax data, not a permit list. We show counts only: no names and no street addresses.</p>
  <p class="dl"><a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-state.csv" download>Download by state (CSV)</a> <a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-metro.csv" download>By metro area (CSV)</a> <a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-zip.csv" download>By ZIP code (CSV)</a></p>
  <p class="pg-note">Reporters: images, key numbers and contact are in the <a href="/owners/press/">press kit</a>.</p>
</section>`;
  const faq = qs => `<section class="pg-sec faq"><h2>Questions</h2>${qs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</section>`;
  const faqLd = qs => ({ '@type': 'FAQPage', mainEntity: qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) });
  const article = (title, desc, url, img) => ({ '@type': 'Article', headline: title, description: desc, image: SITE + img, url: SITE + url, dateModified: REVISED, author: { '@type': 'Organization', name: 'The Smokies Brief', url: SITE }, publisher: { '@id': SITE + '#org' }, mainEntityOfPage: SITE + url });
  const mapBox = (attrs, caption) => `<figure class="om" id="map">
  <div class="om-top"><div class="om-tog" role="group" aria-label="Show"><button type="button" class="on" data-mode="all">All out-of-state owners</button><button type="button" data-mode="cab">Likely rental cabins</button></div><p class="om-note" id="omNote" aria-live="polite"></p></div>
  <div class="om-box" ${attrs}><canvas aria-hidden="true"></canvas><div class="om-tip" hidden></div><p class="om-load">Loading the map…</p></div>
  <figcaption>${caption}</figcaption>
</figure>`;
  const zipBox = (src, h = 'How far is your cabin from home?') => `<section class="pg-sec zb" id="far">
  <div class="zb-in"><div><p class="kicker">Try your ZIP</p><h2>${h}</h2><p>Enter your home ZIP code. We'll show the distance to Pigeon Forge and how many Smokies owners get their tax bills near you.</p></div>
  <form class="zb-form" data-zipbox><label class="sr" for="zbZip-${src}">Home ZIP code</label><input id="zbZip-${src}" name="zip" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="Home ZIP" autocomplete="postal-code"><button class="btn" type="submit">Show me</button></form>
  <div class="zb-out" aria-live="polite"></div></div>
</section>`;
  const scripts = '<script src="/owners/d3.min.js" defer></script><script src="/owners/owners.js?v=3" defer></script><script src="/share.js?v=3" defer></script><script src="/signup.js?v=3" defer></script>';
  const head = '<link rel="stylesheet" href="/owners/owners.css?v=4">';

  // ---------- /owners/ ----------
  const B = S.buckets_cab, yrs = S.years_cab;
  const topStates = Object.entries(S.states).slice(0, 15);
  const realMetros = Object.entries(S.metros).filter(([m]) => !m.startsWith('Outside')).slice(0, 15);
  const farFar = S.years_cab_far, near = S.years_cab_near;
  const recentFar = (() => { let a = 0, t = 0; for (const [y, v] of Object.entries(farFar)) { t += v; if (+y >= 2022) a += v; } return a / t; })();
  const recentNear = (() => { let a = 0, t = 0; for (const [y, v] of Object.entries(near)) { t += v; if (+y >= 2022) a += v; } return a / t; })();
  const ar = T.areas_cab;
  const mainQs = [
    ['How many Smokies property owners have an out-of-state address?', `${moreThan(T.all)} tax mailing addresses for property in Sevier County and the Townsend and Walland side of Blount County are outside Tennessee, counted once per address. ${moreThan(T.cab)} are tied to a likely rental cabin. That's ${share(T.cab / S.cab_addresses_all)} of all likely rental cabin owner addresses.`],
    ['Which state has the most out-of-state Smokies owners?', `Florida, by a wide margin: ${n(S.states.FL.all)} owner addresses, then Georgia (${n(S.states.GA.all)}), California (${n(S.states.CA.all)}), North Carolina (${n(S.states.NC.all)}) and Ohio (${n(S.states.OH.all)}). Counting only likely rental cabins, Florida still leads (${n(S.cab_states_rank[0][1])}), then ${S.cab_states_rank.slice(1, 5).map(([st, v]) => `${S.states[st].name} (${n(v)})`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`],
    ['How far away are out-of-state owners?', `Half of mapped out-of-state owner addresses are more than ${n(T.median_mi)} miles from Pigeon Forge in a straight line. For likely rental cabins, half are more than ${n(T.median_mi_cab)} miles away, ${shareOf(T.far500_cab)} them are 500 miles or more away, and ${share(T.far1000_cab)} are 1,000 miles or more away.`],
    ['Which metro area has the most Smokies owners?', `The Miami, Fort Lauderdale and West Palm Beach area, with ${n(S.metros[METROS[0][0]].all)} out-of-state owner addresses. Atlanta, Tampa Bay, Chicago and Cincinnati come next.`],
    ['Where does this data come from?', 'One snapshot of Tennessee Comptroller parcel and tax records. We count tax mailing addresses and show counts only, with no names or street addresses.'],
    ['Can I download the numbers?', 'Yes. There are free CSV files by state, by metro area and by home ZIP code at the bottom of this page.']
  ];
  const mainTitle = 'Where Smokies cabin owners live';
  const mainDesc = `${moreThan(T.all)} Sevier County and Townsend property owners have a mailing address outside Tennessee. See where they are, how far they are from their cabins, and look up your ZIP code.`;
  const mainBody = `<header class="pg-head oh">
  <p class="kicker">The owner map</p>
  <h1>Most Smokies rental cabin owners get their tax bill out of state.</h1>
  <p class="pg-lede">${cap(share(T.cab / S.cab_addresses_all))} owner mailing addresses for likely rental cabins in Sevier County and the Townsend side of Blount County are in another state: ${n(T.cab)} of ${n(S.cab_addresses_all)}. Here's where they are, how far they are from their cabins, and what that means when the weather turns.</p>
  <div class="oh-share">${shareBtn('/img/share/owners.jpg', mainTitle, `${moreThan(T.all)} Smokies property owners get their tax bill out of state. Here's where.`, SITE + 'owners/')}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${round(T.all)}</b><small>out-of-state owner addresses</small></div><div><b>${round(T.cab)}</b><small>tied to a likely rental cabin</small></div><div><b>${S.other_states_count}</b><small>other states, plus D.C. and territories</small></div><div><b>${cap(share(T.far500))}</b><small>are 500+ miles away</small></div></section>
${mapBox('data-filter=""', `Each dot is a home ZIP code, sized by how many Smokies owner addresses are there. Lines run to Pigeon Forge. Tap, hover or use the arrow keys for a ZIP's count.`)}
${zipBox('owners')}
<section class="pg-sec" id="far-away"><h2>Half are more than ${n(T.median_mi)} miles away</h2>
<p>That's the median for all mapped out-of-state owner addresses, in a straight line from the home ZIP code to Pigeon Forge. For likely rental cabins it's about ${n(T.median_mi_cab)} miles: ${shareOf(T.far500_cab)} those owners are 500 miles or more away, and ${share(T.far1000_cab)} are 1,000 miles or more away. That's a day of driving or a flight every time something needs a look.</p>
${bars(S.buckets_edges.map((l, i) => [l + ' miles', B[i]]), {})}
<p class="pg-note">Likely rental cabin owner addresses with a mapped ZIP code (${n(T.mapped_cab)}), by straight-line distance from home ZIP code to Pigeon Forge.</p></section>
<section class="pg-sec"><h2>Florida leads, then Georgia and California</h2>
<p>Owner addresses are in all ${S.other_states_count} other states, plus D.C., Puerto Rico, Guam and military mail. Florida alone has more than Georgia and California combined. Counting only likely rental cabins, Florida leads, then ${S.cab_states_rank.slice(1, 3).map(([st]) => S.states[st].name).join(' and ')}. The top ten states have pages of their own.</p>
<div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>State</th><th>Out-of-state owners</th><th>Likely rental cabins</th><th>Median miles</th></tr></thead><tbody>${topStates.map(([st, s]) => { const u = statePage(st); return `<tr><th>${u ? `<a href="/${u}">${esc(s.name)}</a>` : esc(s.name)}</th><td>${n(s.all)}</td><td>${n(s.cab)}</td><td>${n(s.median_mi)}</td></tr>`; }).join('')}</tbody></table></div></section>
<section class="pg-sec"><h2>The metro areas with the most owners</h2>
<p>South Florida tops the list. Atlanta, Tampa Bay, Chicago and Cincinnati follow. Owners live in ${n(S.real_metros_count)} metro areas, plus small towns and rural areas in every region.</p>
<div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>Metro area</th><th>Out-of-state owners</th><th>Likely rental cabins</th><th>Median miles</th></tr></thead><tbody>${realMetros.map(([m, s]) => { const p = metroPage[m]; return `<tr><th>${p ? `<a href="/owners/${p.slug}/">${esc(m.replace(/-/g, ', ').replace(/, ([A-Z]{2}(, [A-Z]{2})*)$/, ' ($1)'))}</a>` : esc(m.replace(/-/g, ', ').replace(/, ([A-Z]{2}(, [A-Z]{2})*)$/, ' ($1)'))}</th><td>${n(s.all)}</td><td>${n(s.cab)}</td><td>${n(s.median_mi)}</td></tr>`; }).join('')}</tbody></table></div></section>
<section class="pg-sec"><h2>Most of today's owners bought recently</h2>
<p>For ${shareOf(T.recent_cab)} out-of-state likely rental cabin owner addresses, the latest Smokies purchase was in 2022 or later. Owners 500+ miles away are newer still: ${share(recentFar)}, compared with ${shareOf(recentNear)} those within 300 miles. This shows when today's owners last bought, not how many cabins sold each year.</p>
${bars(Object.entries(yrs).filter(([y]) => +y >= 2012).map(([y, v]) => [y, v]), {})}
<p class="pg-note">Out-of-state likely rental cabin owner addresses by the year of their latest Smokies purchase, 2012 on. Owners who have since sold aren't in today's records, so earlier years look smaller.</p></section>
<section class="pg-sec"><h2>Where their cabins are</h2>
<p>Most out-of-state-owned rental cabins sit outside city limits, in the hollows and ridges between the towns. That's also where a freeze or a downed line can go unnoticed longest.</p>
${bars(ar.map(([a, v]) => [a, v]), {})}
<p class="pg-note">Likely rental cabins owned from out of state, by area. An owner with cabins in two areas counts in both.</p></section>
<section class="pg-sec"><h2>About a third are owned by a company</h2>
<p>${cap(shareOf(T.llc_cab))} out-of-state likely rental cabin owner addresses belong to an LLC or a trust. The rest are in a person's name.</p></section>
${watchBlock('owners', { h: '500 miles away? Get a heads-up when your town gets hit.' })}
${faq(mainQs)}
${publisher('owners-page')}
${method}`;
  out('owners/index.html', page({
    file: 'owners/index.html', title: mainTitle, desc: mainDesc, crumbs: [['Owner map', 'owners/']], body: mainBody, image: 'img/share/owners.jpg',
    imageAlt: `Map of where Smokies cabin owners get their tax bills: ${round(T.all)} out-of-state owner addresses`, head, scripts,
    ld: [article(mainTitle, mainDesc, 'owners/', 'img/share/owners.jpg'), faqLd(mainQs), {
      '@type': 'Dataset', name: 'Out-of-state owners of Smokies property, by home state, metro area and ZIP code',
      description: 'Counts of tax mailing addresses outside Tennessee for property in Sevier County and Townsend/Walland (Blount County), Tennessee, one per mailing address, with likely rental cabins counted separately. One snapshot of county tax records. Counts only; no names or addresses.',
      url: SITE + 'owners/', creator: { '@id': SITE + '#org' }, isAccessibleForFree: true, license: 'https://creativecommons.org/licenses/by/4.0/',
      spatialCoverage: 'Sevier County and Blount County, Tennessee', dateModified: REVISED, keywords: ['Smoky Mountains', 'cabin owners', 'short-term rentals', 'Sevier County', 'Gatlinburg', 'Pigeon Forge'],
      distribution: ['state', 'metro', 'zip'].map(k => ({ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE}downloads/smokies-out-of-state-owners-by-${k}.csv` }))
    }]
  }));

  // ---------- state pages ----------
  const others = (cur, list) => `<section class="pg-sec"><h2>More owner maps</h2><ul class="ow-more">${list.filter(([u]) => u !== cur).map(([u, t]) => `<li><a href="/${u}">${esc(t)}</a></li>`).join('')}</ul></section>`;
  const stateLinks = STATES.map(st => [statePage(st), S.states[st].name]);
  const metroLinks = METROS.map(([, slug, short]) => [`owners/${slug}/`, short]);
  const allLinks = [['owners/', 'All states'], ...stateLinks, ...metroLinks];
  for (const st of STATES) {
    const s = S.states[st], url = statePage(st), slug = SLUG(s.name);
    const rank = Object.keys(S.states).indexOf(st) + 1;
    const ms = s.metros.filter(([m]) => !m.startsWith('Outside'));
    const outside = s.metros.find(([m]) => m.startsWith('Outside'));
    const title = `Smokies cabin owners from ${s.name}`;
    const desc = `${n(s.all)} owners of property in Sevier County or Townsend get their tax bill in ${s.name}, including ${n(s.cab)} tied to likely rental cabins. See where they are and how far they are from the Smokies.`;
    const qs = [
      [`How many Smokies property owners have a ${s.name} address?`, `${n(s.all)} tax mailing addresses in ${s.name} belong to owners of property in Sevier County or the Townsend and Walland side of Blount County, counted once per address. ${n(s.cab)} are tied to a likely rental cabin.`],
      [`How far is ${s.name} from the Smokies?`, `Half of ${s.name} owner addresses are more than ${n(s.median_mi)} miles from Pigeon Forge in a straight line, ${hours(s.median_mi)} by car.`],
      [`Where in ${s.name} are Smokies owners?`, ms.length ? `The most live in the ${metroShort(ms[0][0])} area (${n(ms[0][1])})${ms[1] ? `, then ${metroShort(ms[1][0])} (${n(ms[1][1])})` : ''}${ms[2] ? ` and ${metroShort(ms[2][0])} (${n(ms[2][1])})` : ''}.` : 'They are spread across the state.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">The owner map · ${esc(s.name)}</p>
  <h1>${esc(title)}</h1>
  <p class="pg-lede">${n(s.all)} owners of Smokies property get their tax bill in ${s.name}, ${rank === 1 ? 'more than any other state' : 'number ' + rank + ' among states'}. Half of those addresses are more than ${n(s.median_mi)} miles from Pigeon Forge, ${hours(s.median_mi)} on the road.</p>
  <div class="oh-share">${shareBtn(`/img/share/owners-${slug}.jpg`, title, `${n(s.all)} Smokies property owners get their tax bill in ${s.name}. Here's where.`, SITE + url)}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${n(s.all)}</b><small>owner addresses</small></div><div><b>${n(s.cab)}</b><small>tied to a likely rental cabin</small></div><div><b>${n(s.median_mi)} mi</b><small>median distance to Pigeon Forge</small></div><div><b>${pc(s.llc)}</b><small>own through an LLC or trust</small></div></section>
${mapBox(`data-filter="state:${st}"`, `Each dot is a ${s.name} ZIP code, sized by how many Smokies owner addresses are there.`)}
<section class="pg-sec"><h2>Where in ${esc(s.name)} they are</h2>
${ms.length ? `<p>The ${esc(metroShort(ms[0][0]))} area has the most ${s.name} owners${ms[1] ? `, followed by ${esc(metroShort(ms[1][0]))}` : ''}.${outside ? ` Another ${n(outside[1])} are in small towns and rural areas outside any metro.` : ''}</p>` : ''}
${bars(s.metros.slice(0, 8).map(([m, v]) => [m.startsWith('Outside') ? 'Outside a metro area' : metroShort(m) + (metroPage[m] ? '' : ''), v]))}
${s.metros.some(([m]) => metroPage[m]) ? `<p class="pg-note">Metro pages: ${s.metros.filter(([m]) => metroPage[m]).map(([m]) => `<a href="/owners/${metroPage[m].slug}/">${esc(metroPage[m].short)}</a>`).join(' · ')}</p>` : ''}</section>
${zipBox(st.toLowerCase(), `Live in ${esc(s.name)}? How far is your cabin?`)}
<section class="pg-sec"><h2>Where their Smokies property is</h2>
${bars(s.areas.map(([a, v]) => [a, v]))}
<p class="pg-note">${s.name} owner addresses by area. An owner with property in two areas counts in both.</p></section>
<section class="pg-sec"><h2>Recent buyers</h2><p>For ${shareOf(s.recent_cab)} ${s.name} likely rental cabin owner addresses, the latest Smokies purchase was in 2022 or later. ${(s.far500 || 0) < 0.05 ? `Nearly all are within 500 miles, close enough to drive over in a day, but that\u2019s still not next door when a pipe freezes.` : (s.far500 || 0) > 0.95 ? `Nearly all are more than 500 miles from their Smokies property.` : `${cap(share(s.far500))} of ${s.name} owner addresses are 500 miles or more away.`}</p></section>
${watchBlock('owners-' + st.toLowerCase(), { h: `Your cabin is ${n(s.median_mi)} miles away. We're not.`, p: 'Pick your town. We\u2019ll email you when a hard freeze, a power outage, a big storm, fire risk or a park road closure hits it. One email a day at most.' })}
${faq(qs)}
${others(url, allLinks)}
${publisher('owners-' + st.toLowerCase())}
${method}`;
    out(url + 'index.html', page({ file: url + 'index.html', title, desc, crumbs: [['Owner map', 'owners/'], [s.name, url]], body, image: `img/share/owners-${slug}.jpg`, imageAlt: `${n(s.all)} ${s.name} owners of Smokies property`, head, scripts, ld: [article(title, desc, url, `img/share/owners-${slug}.jpg`), faqLd(qs)] }));
  }

  // ---------- metro pages ----------
  for (const [full, slug, short, phrase] of METROS) {
    const s = S.metros[full]; if (!s) continue;
    const url = `owners/${slug}/`;
    const rank = Object.keys(S.metros).filter(m => !m.startsWith('Outside')).indexOf(full) + 1;
    const title = `Smokies cabin owners from ${short === 'Dallas-Fort Worth' ? 'Dallas-Fort Worth' : 'the ' + short + ' area'}`;
    const stNames = s.states.map(([st, v]) => [S.states[st] ? S.states[st].name : st, v]);
    const desc = `${n(s.all)} owners of Smokies property get their tax bill in ${phrase}, including ${n(s.cab)} tied to likely rental cabins. See which ZIP codes, how far, and when they last bought.`;
    const qs = [
      [`How many Smokies property owners are in ${phrase}?`, `${n(s.all)} tax mailing addresses in ${phrase} belong to owners of property in Sevier County or the Townsend and Walland side of Blount County, counted once per address. ${n(s.cab)} are tied to a likely rental cabin.`],
      [`How far is ${short} from Gatlinburg and Pigeon Forge?`, `Half of the area's owner addresses are more than ${n(s.median_mi)} miles from Pigeon Forge in a straight line, ${hours(s.median_mi)} by car.`],
      [`Which ${short} ZIP codes have the most Smokies owners?`, s.top_zips.slice(0, 3).map(([z, v]) => `${z} (${n(v)})`).join(', ') + '.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">The owner map · ${esc(short)}</p>
  <h1>${esc(title)}</h1>
  <p class="pg-lede">${n(s.all)} owners of Smokies property get their tax bill in ${phrase}, ${rank === 1 ? 'more than any other metro area' : 'number ' + rank + ' among metro areas'}. Half of those addresses are more than ${n(s.median_mi)} miles from Pigeon Forge, ${hours(s.median_mi)} by car.</p>
  <div class="oh-share">${shareBtn(`/img/share/owners-${slug}.jpg`, title, `${n(s.all)} Smokies property owners get their tax bill in ${phrase}.`, SITE + url)}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${n(s.all)}</b><small>owner addresses</small></div><div><b>${n(s.cab)}</b><small>tied to a likely rental cabin</small></div><div><b>${n(s.median_mi)} mi</b><small>median distance to Pigeon Forge</small></div><div><b>${cap(share(s.recent_cab))}</b><small>last bought in 2022 or later</small></div></section>
${mapBox(`data-filter="metro:${metroIdx[full] ?? ''}"`, `Each dot is a ZIP code in ${esc(phrase)}, sized by how many Smokies owner addresses are there.`)}
<section class="pg-sec"><h2>The ZIP codes with the most owner addresses</h2>
${bars(s.top_zips.map(([z, v]) => [z, v]))}
${stNames.length > 1 ? `<p class="pg-note">By state: ${stNames.map(([a, v]) => `${esc(a)} ${n(v)}`).join(' · ')}.</p>` : ''}</section>
${zipBox(slug, `Live in ${esc(phrase)}? Check your ZIP.`)}
<section class="pg-sec"><h2>Where their Smokies property is</h2>
${bars(s.areas.map(([a, v]) => [a, v]))}
<p class="pg-note">An owner with property in two areas counts in both.</p></section>
<section class="pg-sec"><h2>Owned through a company</h2><p>${cap(shareOf(s.llc))} owner addresses in ${esc(phrase)} belong to an LLC or a trust.</p></section>
${watchBlock('owners-' + slug, { h: `${n(s.median_mi)} miles from your cabin? Let us keep an eye on it.`, p: 'Pick your town. We\u2019ll email you when a hard freeze, a power outage, a big storm, fire risk or a park road closure hits it. One email a day at most.' })}
${faq(qs)}
${others(url, allLinks)}
${publisher('owners-' + slug)}
${method}`;
    out(url + 'index.html', page({ file: url + 'index.html', title, desc, crumbs: [['Owner map', 'owners/'], [short, url]], body, image: `img/share/owners-${slug}.jpg`, imageAlt: `${n(s.all)} Smokies property owners in ${phrase}`, head, scripts, ld: [article(title, desc, url, `img/share/owners-${slug}.jpg`), faqLd(qs)] }));
  }

  // ---------- /cabin-watch/ ----------
  {
    const title = 'Cabin Watch: free alerts for your Smokies cabin';
    const desc = 'A free email when your Smokies cabin\u2019s town gets a hard freeze, a power outage, a big storm, fire risk or a park road closure. Gatlinburg, Pigeon Forge, Sevierville, Wears Valley, Townsend and more.';
    const qs = [
      ['What does Cabin Watch cost?', 'Nothing. It\u2019s part of The Smokies Brief, which is free.'],
      ['How often will I get emails?', 'Only when something happens in a town you picked, and never more than one Cabin Watch email a day, even if you pick several towns. You also get the Monday Brief if you leave that box checked.'],
      ['Where do the alerts come from?', 'The National Weather Service (freeze, storm, wind, flood and red flag warnings, and forecast lows), the Sevier County Electric System outage map, the National Park Service (park road closures), and local news for burn-permit suspensions.'],
      ['Which towns are covered?', TOWNS.join(', ') + '. Power outage alerts use the Sevier County Electric System map, which covers Sevier County and Townsend. Parts of Walland get power from Alcoa Electric, so a Walland outage may not show up.'],
      ['How do I stop it?', 'Every email has an unsubscribe link at the bottom. Click it to stop just Cabin Watch and keep the Monday Brief, or stop every Brief email.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">Free · Cabin Watch</p>
  <h1>Know when something hits your cabin's town.</h1>
  <p class="pg-lede">Most Smokies rental cabin owners get their tax bill out of state. Cabin Watch is for you: pick your town, and we'll email you when a hard freeze, a power outage, a big storm, fire risk or a park road closure hits it.</p>
  <div class="oh-share">${shareBtn('/img/share/cabin-watch.jpg', title, 'Free alerts when your Smokies cabin\u2019s town gets a hard freeze, a power outage or a big storm.', SITE + 'cabin-watch/')}</div>
</header>
${watchBlock('cabin-watch', { h: 'Start Cabin Watch', p: 'One email a day at most, only when it matters. Leave the Monday Brief box checked for the week\u2019s news, rules and numbers too.' })}
<section class="pg-sec"><h2>Why it matters from far away</h2><p>Half of out-of-state owner addresses are more than ${n(T.median_mi)} miles from Pigeon Forge. A pipe that freezes on a Tuesday night or a breaker that trips in a storm can sit for days if no one knows. A short email gives you time to call your cleaner, your manager or a neighbor before a guest finds it. <a href="/owners/">See where owners live</a>.</p></section>
${faq(qs)}
${publisher('cabin-watch')}`;
    out('cabin-watch/index.html', page({ file: 'cabin-watch/index.html', title, desc, crumbs: [['Cabin Watch', 'cabin-watch/']], body, image: 'img/share/cabin-watch.jpg', imageAlt: 'Cabin Watch: free alerts for your Smokies cabin', head, scripts, ld: [faqLd(qs)] }));
  }
  // ---------- /owners/press/ (press kit) ----------
  {
    const far500 = S.buckets_cab.slice(3).reduce((a, b) => a + b, 0), mappedCab = S.buckets_cab.reduce((a, b) => a + b, 0);
    const mTop = realMetros.slice(0, 5).map(([m, v]) => `${metroShort(m)} area (${n(v.all)})`);
    const title = 'Press kit: where Smokies cabin owners live';
    const desc = 'Key findings, map images, CSV downloads and the method behind The Smokies Brief owner map. Free to use with credit.';
    const findings = [
      `<b>Nearly half of out-of-state Smokies cabin owners are 500+ miles away.</b> Of ${n(mappedCab)} mapped out-of-state owner addresses tied to a likely rental cabin, ${n(far500)} (${pc(far500 / mappedCab)}) are 500 miles or more from Pigeon Forge in a straight line, and ${n(S.buckets_cab[5])} (${pc(S.buckets_cab[5] / mappedCab)}) are 1,000 miles or more.`,
      `<b>About seven in ten likely rental cabin owner addresses are out of state:</b> ${n(T.cab)} of ${n(S.cab_addresses_all)} (${pc(T.cab / S.cab_addresses_all)}). Counting every likely rental cabin owner address, in state or out, about a third (${pc(far500 / S.cab_addresses_all)}) are 500+ miles away.`,
      `<b>${n(T.all)} tax mailing addresses</b> for property in Sevier County and the Townsend and Walland side of Blount County are outside Tennessee, across ${S.other_states_count} other states plus D.C. and U.S. territories.`,
      `<b>Half are more than ${n(T.median_mi)} miles away.</b> That's the median straight-line distance for all out-of-state owner addresses. For likely rental cabins it's about ${n(T.median_mi_cab)} miles.`,
      `<b>Florida leads by a wide margin:</b> ${n(S.states.FL.all)} owner addresses (${n(S.states.FL.cab)} likely rental cabins), then Georgia (${n(S.states.GA.all)}), California (${n(S.states.CA.all)}), North Carolina (${n(S.states.NC.all)}) and Ohio (${n(S.states.OH.all)}).`,
      `<b>Top metro areas:</b> ${mTop.join(', ')}.`,
      `<b>Many owners are recent buyers.</b> For ${pc(T.recent_cab)} of out-of-state likely rental cabin owner addresses, the latest Smokies purchase was in 2022 or later. Among owners 500+ miles away it's ${pc(recentFar)}, compared with ${pc(recentNear)} within 300 miles.`,
      `<b>Most of these cabins are outside city limits.</b> ${n(ar[0][1])} out-of-state owner addresses have a likely rental cabin in unincorporated Sevier County, more than Gatlinburg, Pigeon Forge and Sevierville combined (${n(ar.filter(([k]) => ['Gatlinburg', 'Pigeon Forge', 'Sevierville'].includes(k)).reduce((x, [, v]) => x + v, 0))}).`,
      `<b>About a third are held by a company:</b> ${pc(T.llc_cab)} of out-of-state likely rental cabin owner addresses belong to an LLC or a trust.`
    ];
    const body = `<header class="pg-head"><p class="kicker">Press kit</p><h1>Where Smokies cabin owners live</h1>
<p class="pg-lede">The Smokies Brief mapped every out-of-state tax mailing address for property around Gatlinburg, Pigeon Forge, Sevierville and Townsend. Reporters, editors and hosts are free to use the findings, images and data with credit.</p>
<p class="press-cta"><a class="btn btn-sm" href="/owners/">See the interactive map</a> <a class="btn btn-sm" href="mailto:hello@thesmokiesbrief.com?subject=Smokies%20owner%20map">Email us</a></p></header>
<section class="pg-sec"><h2>Key findings</h2><ul class="press-list">${findings.map(f => `<li>${f}</li>`).join('')}</ul></section>
<section class="pg-sec"><h2>Map images</h2>
<figure class="press-fig"><a href="/img/owners-map-press.png"><img src="/img/owners-map-press.png" alt="Map of the home ZIP codes of out-of-state Smokies property owners, with lines to the Smokies" width="2160" height="1482" loading="lazy"></a><figcaption>All out-of-state owner addresses. Source line included.</figcaption></figure>
<ul class="pg-links">
<li><a href="/img/owners-map-press.png" download><b>Map, all out-of-state owners</b><span>PNG, 2160 × 1482</span></a></li>
<li><a href="/img/owners-map-press-cabins.png" download><b>Map, likely rental cabins only</b><span>PNG, 2160 × 1482</span></a></li>
<li><a href="/img/share/owners.jpg" download><b>Social card</b><span>JPG, 1200 × 630</span></a></li>
</ul></section>
<section class="pg-sec"><h2>Data</h2><p>Counts only, with no names or street addresses. One row per state, metro area or home ZIP code, with all out-of-state owner addresses and likely rental cabins counted separately.</p>
<ul class="pg-links">
<li><a href="/downloads/smokies-out-of-state-owners-by-state.csv" download><b>By state</b><span>CSV</span></a></li>
<li><a href="/downloads/smokies-out-of-state-owners-by-metro.csv" download><b>By metro area</b><span>CSV</span></a></li>
<li><a href="/downloads/smokies-out-of-state-owners-by-zip.csv" download><b>By home ZIP code</b><span>CSV</span></a></li>
</ul></section>
<section class="pg-sec press-p"><h2>How to credit it</h2><p>“Source: The Smokies Brief analysis of Tennessee Comptroller parcel and tax records.” Link to <a href="/owners/">thesmokiesbrief.com/owners</a> where you can. The data and images are licensed <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
<p>Please describe the counts as owner mailing addresses, not people or homes. A tax mailing address is a strong sign of where an owner lives, but it isn't proof.</p></section>
${method.replace(/<p class="dl">[\s\S]*?<\/p>\s*<p class="pg-note">Reporters[\s\S]*?<\/p>/, '')}
<section class="pg-sec press-p"><h2>About The Smokies Brief</h2><p>The Smokies Brief is a free daily site and Monday email for Smoky Mountain cabin owners: rules, roads, power, weather and market numbers. It's published by Weak Things, LLC in Alcoa, Tennessee, by Mike Merrell.</p>
<p>Disclosure: the family that publishes the Brief also runs Againstay, a cabin care and co-hosting business for owners who live away, and The Host Builder, which builds booking websites for hosts.</p></section>
<section class="pg-sec"><h2>Contact</h2><p>Mike Merrell, publisher. <a href="mailto:hello@thesmokiesbrief.com">hello@thesmokiesbrief.com</a>. Happy to walk through the method or pull the numbers for your area.</p></section>`;
    out('owners/press/index.html', page({ file: 'owners/press/index.html', title, desc, crumbs: [['Owner map', 'owners/'], ['Press kit', 'owners/press/']], body, image: 'img/share/owners.jpg', imageAlt: 'Map of where Smokies cabin owners get their tax bills', head, scripts: '', ld: [article(title, desc, 'owners/press/', 'img/share/owners.jpg')] }));
  }
  return { STATES: STATES.map(st => ({ st, slug: SLUG(S.states[st].name), name: S.states[st].name, s: S.states[st] })), METROS: METROS.map(([full, slug, short, phrase]) => ({ full, slug, short, phrase, s: S.metros[full], idx: metroIdx[full] })), S };
};
