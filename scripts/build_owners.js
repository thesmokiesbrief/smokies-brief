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
const SIGNUP_LINE = 'Free alerts and the Monday Brief, plus an occasional note from our publisher\u2019s businesses, Againstay and The Host Builder. Unsubscribe any time.';

module.exports = function buildOwners({ page, out, esc, SITE, root, TODAY }) {
  const S = JSON.parse(fs.readFileSync(path.join(root, 'data', 'owners', 'summary.json'), 'utf8'));
  const T = S.totals;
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
  <label class="cw-also"><input type="checkbox" name="lists" value="brief" checked> Also send me the Monday Brief</label>
  <button class="btn btn-ember" type="submit">Start Cabin Watch</button>
  <p class="cw-fine">${SIGNUP_LINE}</p>
  <p class="cw-msg" role="status" aria-live="polite"></p>
</form>`;
  const watchWhat = `<ul class="cw-list">
  <li><b>Hard freeze</b><span>A freeze warning, or a forecast low of 20° or colder in your town.</span></li>
  <li><b>Power out</b><span>An outage near your town that lasts past one 15-minute check on the Sevier County Electric map.</span></li>
  <li><b>Big storms</b><span>Severe thunderstorm, high wind, flood and winter storm warnings from the National Weather Service.</span></li>
  <li><b>Fire risk</b><span>Red flag warnings and burn-permit suspensions.</span></li>
  <li><b>Park roads</b><span>Closures on the park roads near your town, from the National Park Service.</span></li>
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
  <p>Tennessee Comptroller parcel and tax records for Sevier County and the Townsend and Walland side of Blount County. We counted property owners whose tax mailing address is outside Tennessee, one count per mailing address, so a person or company with five cabins counts once.</p>
  <p><b>Likely rental cabins</b> are houses and cabins taxed in the commercial class, which is how nightly rentals usually show up in tax records. <b>All out-of-state owners</b> also includes rental condos and homes owned from out of state that may or may not be rented. Distances are straight-line miles from the center of the owner's home ZIP code to Pigeon Forge. Drive times are rough: about 15% more road miles than the straight line, at 65 mph.</p>
  <p>This is tax data, not a permit list. We show counts only: no names and no street addresses.</p>
  <p class="dl"><a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-state.csv" download>Download by state (CSV)</a> <a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-metro.csv" download>By metro area (CSV)</a> <a class="btn btn-sm" href="/downloads/smokies-out-of-state-owners-by-zip.csv" download>By ZIP code (CSV)</a></p>
</section>`;
  const faq = qs => `<section class="pg-sec faq"><h2>Questions</h2>${qs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</section>`;
  const faqLd = qs => ({ '@type': 'FAQPage', mainEntity: qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) });
  const article = (title, desc, url, img) => ({ '@type': 'Article', headline: title, description: desc, image: SITE + img, url: SITE + url, dateModified: TODAY, author: { '@type': 'Organization', name: 'The Smokies Brief', url: SITE }, publisher: { '@id': SITE + '#org' }, mainEntityOfPage: SITE + url });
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
  const scripts = '<script src="/owners/d3.min.js" defer></script><script src="/owners/owners.js?v=1" defer></script><script src="/share.js?v=1" defer></script><script src="/signup.js?v=1" defer></script>';
  const head = '<link rel="stylesheet" href="/owners/owners.css?v=1">';

  // ---------- /owners/ ----------
  const B = S.buckets_cab, yrs = S.years_cab;
  const topStates = Object.entries(S.states).slice(0, 15);
  const realMetros = Object.entries(S.metros).filter(([m]) => !m.startsWith('Outside')).slice(0, 15);
  const farFar = S.years_cab_far, near = S.years_cab_near;
  const recentFar = (() => { let a = 0, t = 0; for (const [y, v] of Object.entries(farFar)) { t += v; if (+y >= 2022) a += v; } return a / t; })();
  const recentNear = (() => { let a = 0, t = 0; for (const [y, v] of Object.entries(near)) { t += v; if (+y >= 2022) a += v; } return a / t; })();
  const ar = T.areas_cab;
  const mainQs = [
    ['How many Smokies property owners live out of state?', `${moreThan(T.all)} owners in Sevier County and the Townsend and Walland side of Blount County get their tax bills at an address outside Tennessee. ${moreThan(T.cab)} of them own a likely rental cabin.`],
    ['Which state has the most Smokies cabin owners?', `Florida, by a wide margin: ${n(S.states.FL.all)} out-of-state owners, then Georgia (${n(S.states.GA.all)}), California (${n(S.states.CA.all)}), North Carolina (${n(S.states.NC.all)}) and Ohio (${n(S.states.OH.all)}).`],
    ['How far away do out-of-state owners live?', `Half live more than ${n(T.median_mi)} miles from Pigeon Forge in a straight line. ${cap(shareOf(T.far500_cab))} likely rental cabin owners live 500 miles or more away, and ${share(T.far1000_cab)} live 1,000 miles or more away.`],
    ['Which metro area has the most Smokies owners?', `The Miami, Fort Lauderdale and West Palm Beach area, with ${n(S.metros[METROS[0][0]].all)} out-of-state owners. Atlanta, Tampa Bay, Chicago and Cincinnati come next.`],
    ['Where does this data come from?', 'Tennessee Comptroller parcel and tax records. We count owners by their tax mailing address and show counts only, with no names or street addresses.'],
    ['Can I download the numbers?', 'Yes. There are free CSV files by state, by metro area and by home ZIP code at the bottom of this page.']
  ];
  const mainTitle = 'Where Smokies cabin owners live';
  const mainDesc = `${moreThan(T.all)} Sevier County and Townsend property owners live outside Tennessee. See where they live, how far they are from their cabins, and look up your ZIP code.`;
  const mainBody = `<header class="pg-head oh">
  <p class="kicker">The owner map</p>
  <h1>Most Smokies rental cabin owners live out of state.</h1>
  <p class="pg-lede">About 7 in 10 owners of likely rental cabins in Sevier County and the Townsend side of Blount County get their tax bill in another state. Here's where those owners live, how far they are from their cabins, and what that means when the weather turns.</p>
  <div class="oh-share">${shareBtn('/img/share/owners.jpg', mainTitle, `${moreThan(T.all)} Smokies property owners live out of state. Here's where.`, SITE + 'owners/')}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${round(T.all)}</b><small>out-of-state owners</small></div><div><b>${round(T.cab)}</b><small>own a likely rental cabin</small></div><div><b>${S.states_count}</b><small>states and territories</small></div><div><b>${cap(share(T.far500))}</b><small>live 500+ miles away</small></div></section>
${mapBox('data-filter=""', `Each dot is a home ZIP code, sized by how many Smokies owners get their tax bills there. Lines run to Pigeon Forge. Tap or hover a dot for its count.`)}
${zipBox('owners')}
<section class="pg-sec" id="far-away"><h2>Half live more than ${n(T.median_mi)} miles away</h2>
<p>That's the median, in a straight line from the owner's home ZIP code to Pigeon Forge. ${cap(shareOf(T.far500_cab))} likely rental cabin owners live 500 miles or more away, and ${share(T.far1000_cab)} live 1,000 miles or more away. That's a day of driving or a flight every time something needs a look.</p>
${bars(S.buckets_edges.map((l, i) => [l + ' miles', B[i]]), {})}
<p class="pg-note">Owners of likely rental cabins, by straight-line distance from home ZIP code to Pigeon Forge.</p></section>
<section class="pg-sec"><h2>Florida leads, then Georgia and California</h2>
<p>Owners come from ${S.states_count} states and territories. Florida alone has more than Georgia and California combined. The top ten states have pages of their own.</p>
<div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>State</th><th>Out-of-state owners</th><th>Likely rental cabins</th><th>Median miles</th></tr></thead><tbody>${topStates.map(([st, s]) => { const u = statePage(st); return `<tr><th>${u ? `<a href="/${u}">${esc(s.name)}</a>` : esc(s.name)}</th><td>${n(s.all)}</td><td>${n(s.cab)}</td><td>${n(s.median_mi)}</td></tr>`; }).join('')}</tbody></table></div></section>
<section class="pg-sec"><h2>The metro areas with the most owners</h2>
<p>South Florida tops the list. Atlanta, Tampa Bay, Chicago and Cincinnati follow. Owners live in ${n(S.real_metros_count)} metro areas, plus small towns and rural areas in every region.</p>
<div class="tbl-wrap"><table class="pg-table num"><thead><tr><th>Metro area</th><th>Out-of-state owners</th><th>Likely rental cabins</th><th>Median miles</th></tr></thead><tbody>${realMetros.map(([m, s]) => { const p = metroPage[m]; return `<tr><th>${p ? `<a href="/owners/${p.slug}/">${esc(m.replace(/-/g, ', ').replace(/, ([A-Z]{2}(, [A-Z]{2})*)$/, ' ($1)'))}</a>` : esc(m.replace(/-/g, ', ').replace(/, ([A-Z]{2}(, [A-Z]{2})*)$/, ' ($1)'))}</th><td>${n(s.all)}</td><td>${n(s.cab)}</td><td>${n(s.median_mi)}</td></tr>`; }).join('')}</tbody></table></div></section>
<section class="pg-sec"><h2>Most bought in the last few years</h2>
<p>${cap(shareOf(T.recent_cab))} likely rental cabin owners bought in 2022 or later. Buying jumped in 2021 and 2022 and has stayed high. Owners who live 500+ miles away are even newer: ${share(recentFar)} bought in 2022 or later, compared with ${shareOf(recentNear)} owners within 300 miles.</p>
${bars(Object.entries(yrs).filter(([y]) => +y >= 2012).map(([y, v]) => [y, v]), {})}
<p class="pg-note">Out-of-state owners of likely rental cabins, by the year of their most recent Smokies purchase.</p></section>
<section class="pg-sec"><h2>Where their cabins are</h2>
<p>Most out-of-state-owned rental cabins sit outside city limits, in the hollows and ridges between the towns. That's also where a freeze or a downed line can go unnoticed longest.</p>
${bars(ar.map(([a, v]) => [a, v]), {})}
<p class="pg-note">Likely rental cabins owned from out of state, by area. An owner with cabins in two areas counts in both.</p></section>
<section class="pg-sec"><h2>About a third are owned by a company</h2>
<p>${cap(shareOf(T.llc_cab))} likely rental cabins owned from out of state are held by an LLC or a trust. The rest are in a person's name.</p></section>
${watchBlock('owners', { h: '500 miles away? Get a heads-up when your town gets hit.' })}
${faq(mainQs)}
${publisher('owners-page')}
${method}`;
  out('owners/index.html', page({
    file: 'owners/index.html', title: mainTitle, desc: mainDesc, crumbs: [['Owner map', 'owners/']], body: mainBody, image: 'img/share/owners.jpg',
    imageAlt: `Map of where Smokies cabin owners live: ${round(T.all)} out-of-state owners in ${S.states_count} states and territories`, head, scripts,
    ld: [article(mainTitle, mainDesc, 'owners/', 'img/share/owners.jpg'), faqLd(mainQs), {
      '@type': 'Dataset', name: 'Out-of-state owners of Smokies property, by home state, metro area and ZIP code',
      description: 'Counts of Sevier County and Townsend/Walland (Blount County), Tennessee property owners whose tax mailing address is outside Tennessee, one per mailing address, with likely rental cabins counted separately. Counts only; no names or addresses.',
      url: SITE + 'owners/', creator: { '@id': SITE + '#org' }, isAccessibleForFree: true, license: 'https://creativecommons.org/licenses/by/4.0/',
      spatialCoverage: 'Sevier County and Blount County, Tennessee', dateModified: TODAY, keywords: ['Smoky Mountains', 'cabin owners', 'short-term rentals', 'Sevier County', 'Gatlinburg', 'Pigeon Forge'],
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
    const desc = `${n(s.all)} ${s.name} residents and companies own property in Sevier County or Townsend, including ${n(s.cab)} likely rental cabins. See where they live and how far they are from the Smokies.`;
    const qs = [
      [`How many ${s.name} residents own property in the Smokies?`, `${n(s.all)} owners with a ${s.name} tax mailing address own property in Sevier County or the Townsend and Walland side of Blount County. ${n(s.cab)} of them own a likely rental cabin.`],
      [`How far is ${s.name} from the Smokies?`, `Half of ${s.name} owners live more than ${n(s.median_mi)} miles from Pigeon Forge in a straight line, ${hours(s.median_mi)} by car.`],
      [`Where in ${s.name} do Smokies owners live?`, ms.length ? `The most live in the ${metroShort(ms[0][0])} area (${n(ms[0][1])})${ms[1] ? `, then ${metroShort(ms[1][0])} (${n(ms[1][1])})` : ''}${ms[2] ? ` and ${metroShort(ms[2][0])} (${n(ms[2][1])})` : ''}.` : 'They are spread across the state.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">The owner map · ${esc(s.name)}</p>
  <h1>${esc(title)}</h1>
  <p class="pg-lede">${s.name} is home to ${n(s.all)} owners of Smokies property, ${rank === 1 ? 'more than any other state' : 'number ' + rank + ' among states'}. Half of them live more than ${n(s.median_mi)} miles from Pigeon Forge, ${hours(s.median_mi)} on the road.</p>
  <div class="oh-share">${shareBtn(`/img/share/owners-${slug}.jpg`, title, `${n(s.all)} ${s.name} residents own property in the Smokies. Here's where they live.`, SITE + url)}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${n(s.all)}</b><small>out-of-state owners</small></div><div><b>${n(s.cab)}</b><small>own a likely rental cabin</small></div><div><b>${n(s.median_mi)} mi</b><small>median distance to Pigeon Forge</small></div><div><b>${pc(s.llc)}</b><small>own through an LLC or trust</small></div></section>
${mapBox(`data-filter="state:${st}"`, `Each dot is a ${s.name} ZIP code, sized by how many Smokies owners get their tax bills there.`)}
<section class="pg-sec"><h2>Where in ${esc(s.name)} they live</h2>
${ms.length ? `<p>The ${esc(metroShort(ms[0][0]))} area has the most ${s.name} owners${ms[1] ? `, followed by ${esc(metroShort(ms[1][0]))}` : ''}.${outside ? ` Another ${n(outside[1])} live in small towns and rural areas outside any metro.` : ''}</p>` : ''}
${bars(s.metros.slice(0, 8).map(([m, v]) => [m.startsWith('Outside') ? 'Outside a metro area' : metroShort(m) + (metroPage[m] ? '' : ''), v]))}
${s.metros.some(([m]) => metroPage[m]) ? `<p class="pg-note">Metro pages: ${s.metros.filter(([m]) => metroPage[m]).map(([m]) => `<a href="/owners/${metroPage[m].slug}/">${esc(metroPage[m].short)}</a>`).join(' · ')}</p>` : ''}</section>
${zipBox(st.toLowerCase(), `Live in ${esc(s.name)}? How far is your cabin?`)}
<section class="pg-sec"><h2>Where their Smokies property is</h2>
${bars(s.areas.map(([a, v]) => [a, v]))}
<p class="pg-note">${s.name} owners by area. An owner with property in two areas counts in both.</p></section>
<section class="pg-sec"><h2>Recent buyers</h2><p>${cap(shareOf(s.recent_cab))} ${s.name} owners of likely rental cabins bought in 2022 or later. ${(s.far500 || 0) < 0.05 ? `Nearly all of them live within 500 miles, close enough to drive over in a day, but that\u2019s still not next door when a pipe freezes.` : (s.far500 || 0) > 0.95 ? `Every one of them lives more than 500 miles from their Smokies property.` : `${cap(share(s.far500))} of owners from ${s.name} live 500 miles or more away.`}</p></section>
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
    const desc = `${n(s.all)} owners of Smokies property live in ${phrase}, including ${n(s.cab)} likely rental cabin owners. See which ZIP codes, how far, and when they bought.`;
    const qs = [
      [`How many people in ${phrase} own property in the Smokies?`, `${n(s.all)} owners with a tax mailing address in ${phrase} own property in Sevier County or the Townsend and Walland side of Blount County. ${n(s.cab)} own a likely rental cabin.`],
      [`How far is ${short} from Gatlinburg and Pigeon Forge?`, `About ${n(s.median_mi)} miles in a straight line from the middle of the metro's owners to Pigeon Forge, ${hours(s.median_mi)} by car.`],
      [`Which ${short} ZIP codes have the most Smokies owners?`, s.top_zips.slice(0, 3).map(([z, v]) => `${z} (${n(v)})`).join(', ') + '.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">The owner map · ${esc(short)}</p>
  <h1>${esc(title)}</h1>
  <p class="pg-lede">${cap(phrase)} is home to ${n(s.all)} owners of Smokies property, ${rank === 1 ? 'more than any other metro area' : 'number ' + rank + ' among metro areas'}. Most are about ${n(s.median_mi)} miles from their cabins, ${hours(s.median_mi)} by car.</p>
  <div class="oh-share">${shareBtn(`/img/share/owners-${slug}.jpg`, title, `${n(s.all)} people in ${phrase} own property in the Smokies.`, SITE + url)}</div>
</header>
<section class="pg-stats ow-stats"><div><b>${n(s.all)}</b><small>out-of-state owners</small></div><div><b>${n(s.cab)}</b><small>own a likely rental cabin</small></div><div><b>${n(s.median_mi)} mi</b><small>median distance to Pigeon Forge</small></div><div><b>${cap(share(s.recent_cab))}</b><small>bought in 2022 or later</small></div></section>
${mapBox(`data-filter="metro:${metroIdx[full] ?? ''}"`, `Each dot is a ZIP code in ${esc(phrase)}, sized by how many Smokies owners get their tax bills there.`)}
<section class="pg-sec"><h2>The ZIP codes with the most owners</h2>
${bars(s.top_zips.map(([z, v]) => [z, v]))}
${stNames.length > 1 ? `<p class="pg-note">By state: ${stNames.map(([a, v]) => `${esc(a)} ${n(v)}`).join(' · ')}.</p>` : ''}</section>
${zipBox(slug, `Live in ${esc(phrase)}? Check your ZIP.`)}
<section class="pg-sec"><h2>Where their Smokies property is</h2>
${bars(s.areas.map(([a, v]) => [a, v]))}
<p class="pg-note">An owner with property in two areas counts in both.</p></section>
<section class="pg-sec"><h2>Owned through a company</h2><p>${cap(shareOf(s.llc))} owners from ${esc(phrase)} hold their Smokies property in an LLC or a trust.</p></section>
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
      ['How often will I get emails?', 'Only when something happens in your town, and never more than one Cabin Watch email per town per day. You also get the Monday Brief if you leave that box checked.'],
      ['Where do the alerts come from?', 'The National Weather Service (freeze, storm, wind, flood and red flag warnings, and forecast lows), the Sevier County Electric System outage map, the National Park Service (park road closures), and local news for burn-permit suspensions.'],
      ['Which towns are covered?', TOWNS.join(', ') + '. Power outage alerts use the Sevier County Electric map, which covers Sevier County and the Townsend area.'],
      ['How do I stop it?', 'Every email has an unsubscribe link at the bottom. One click stops everything.']
    ];
    const body = `<header class="pg-head oh">
  <p class="kicker">Free · Cabin Watch</p>
  <h1>Know when something hits your cabin's town.</h1>
  <p class="pg-lede">Most Smokies rental cabins are owned by someone who lives out of state. Cabin Watch is for you: pick your town, and we'll email you when a hard freeze, a power outage, a big storm, fire risk or a park road closure hits it.</p>
  <div class="oh-share">${shareBtn('/img/share/cabin-watch.jpg', title, 'Free alerts when your Smokies cabin\u2019s town gets a hard freeze, a power outage or a big storm.', SITE + 'cabin-watch/')}</div>
</header>
${watchBlock('cabin-watch', { h: 'Start Cabin Watch', p: 'One email a day at most, only when it matters. Leave the Monday Brief box checked for the week\u2019s news, rules and numbers too.' })}
<section class="pg-sec"><h2>Why it matters from far away</h2><p>Half of out-of-state owners live more than ${n(T.median_mi)} miles from Pigeon Forge. A pipe that freezes on a Tuesday night or a breaker that trips in a storm can sit for days if no one knows. A short email gives you time to call your cleaner, your manager or a neighbor before a guest finds it. <a href="/owners/">See where owners live</a>.</p></section>
${faq(qs)}
${publisher('cabin-watch')}`;
    out('cabin-watch/index.html', page({ file: 'cabin-watch/index.html', title, desc, crumbs: [['Cabin Watch', 'cabin-watch/']], body, image: 'img/share/cabin-watch.jpg', imageAlt: 'Cabin Watch: free alerts for your Smokies cabin', head, scripts, ld: [faqLd(qs)] }));
  }
  return { STATES: STATES.map(st => ({ st, slug: SLUG(S.states[st].name), name: S.states[st].name, s: S.states[st] })), METROS: METROS.map(([full, slug, short, phrase]) => ({ full, slug, short, phrase, s: S.metros[full], idx: metroIdx[full] })), S };
};
