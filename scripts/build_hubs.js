// New section pages, built every morning with the guide pages (called from build_pages.js). No AI, no keys.
//   host-tools/                   every free tool in one place
//   host-tools/guest-guide/       the guest guide (stay link) maker, with a dated or an always-current link
//   host-tools/check-in-message/  the check-in message builder
//   market/break-even/            how many booked nights pay the mortgage, plus the nightly rate rhythm
//   today/                        power, weather, park roads, cams, Dollywood and events
//   news/                         headlines, most covered, videos, Platform Watch and podcasts
//   about/                        who publishes the Brief, where the numbers come from, what is paid
//   data/events.ics               the events calendar people subscribe to (new dates show up on their own)
// Page parts copied from the old homepage live in scripts/parts/. Blocks that other scripts refresh during the day
// (headlines, podcasts, Platform Watch) are read back from the current news/index.html so this build never wipes them.
const fs = require('fs');
const path = require('path');

module.exports = function buildHubs({ page, out, esc, root, TODAY, C, D, md }) {
  const part = n => fs.readFileSync(path.join(root, 'scripts', 'parts', n + '.html'), 'utf8');
  const live = x => (!x.from || x.from <= TODAY) && (!x.until || x.until >= TODAY);
  const soon = x => !x.until || x.until >= TODAY; // live now or starting later
  const dates = x => `${x.from ? ` data-from="${esc(x.from)}"` : ''}${x.until ? ` data-until="${esc(x.until)}"` : ''}`;
  const HP = '<div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>';
  const form = (list, src, id, label, done = 'You’re in') => `<form class="sub-form inv-form" action="https://join.thesmokiesbrief.com/signup" method="post" data-signup data-done="${done}" novalidate>
      <input type="hidden" name="lists" value="${list}"><input type="hidden" name="src" value="${src}">${HP}
      <label class="sr" for="${id}">Email address</label>
      <input id="${id}" name="email" type="email" placeholder="you@email.com" autocomplete="email" required>
      <button class="btn btn-ember" type="submit">${label}</button>
    </form>`;
  const afterCopy = (src, id) => `<div class="after-copy" data-after-copy hidden>
    <p><b>Want this kind of thing every Monday?</b> The Monday Brief has the week's events, rules and numbers for Smokies hosts. Free, five minutes.</p>
    ${form('brief', src, id, 'Get the Monday Brief')}
  </div>`;
  const keep = (file, name, fallback) => {
    const f = path.join(root, file);
    const re = new RegExp(`<!-- ${name}:START -->[\\s\\S]*?<!-- ${name}:END -->`);
    if (fs.existsSync(f)) { const m = fs.readFileSync(f, 'utf8').match(re); if (m) return m[0]; }
    const m = fallback.match(re); return m ? m[0] : '';
  };
  const W = s => s.replace(/(href|src)="(?!https?:|\/|#|mailto:|tel:|data:|webcal:)([^"]+)"/g, '$1="/$2"'); // old homepage parts used relative links
  const SAMPLE = '/stay.html?c=The%20Ridge%20Cabin&h=Mike&n=Hot%20tub%20is%20ready.%20Firewood%20is%20on%20the%20porch.';

  // ---------- data/events.ics ----------
  {
    const ymd = s => s.replace(/-/g, '');
    const next = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); };
    const tx = t => String(t || '').replace(/[\\,;]/g, m => '\\' + m).replace(/\r?\n/g, ' ');
    const uid = (t, s) => 'tsb-' + require('crypto').createHash('sha1').update(t + '|' + s).digest('hex').slice(0, 16) + '@thesmokiesbrief.com';
    const fold = l => { const o = []; let x = l; while (x.length > 74) { o.push(x.slice(0, 74)); x = ' ' + x.slice(74); } o.push(x); return o.join('\r\n'); };
    const all = (C.events || []).filter(e => (e.e || e.d) >= TODAY).map(e => ({ s: e.d, e: e.e || e.d, t: e.t, p: e.p, u: e.u }))
      .concat((C.spans || []).filter(s => s.e >= TODAY).map(s => ({ s: s.s, e: s.e, t: s.t, p: 'Smoky Mountains', u: s.u })));
    const body = all.map(e => ['BEGIN:VEVENT', `UID:${uid(e.t, e.s)}`, `DTSTAMP:${ymd(TODAY)}T060000Z`, `DTSTART;VALUE=DATE:${ymd(e.s)}`, `DTEND;VALUE=DATE:${next(e.e)}`, `SUMMARY:${tx(e.t)}`, e.p ? `LOCATION:${tx(e.p)}` : '', e.u ? `URL:${e.u}` : '', 'END:VEVENT'].filter(Boolean).map(fold).join('\r\n')).join('\r\n');
    const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//The Smokies Brief//Events//EN\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nX-WR-CALNAME:Smokies events (The Smokies Brief)\r\nX-PUBLISHED-TTL:PT12H\r\nREFRESH-INTERVAL;VALUE=DURATION:PT12H\r\n${body}\r\nEND:VCALENDAR\r\n`;
    const icsPath = path.join(root, 'data', 'events.ics');
    const strip = t => t.replace(/DTSTAMP:\d+T\d+Z/g, '');
    if (!fs.existsSync(icsPath) || strip(fs.readFileSync(icsPath, 'utf8')) !== strip(ics)) fs.writeFileSync(icsPath, ics);
  }

  // ---------- host-tools/ ----------
  {
    const intro = `<header class="pg-head">
  <p class="kicker">Free for hosts · no sign-up</p>
  <h1>Free tools that make hosting easier</h1>
  <p class="pg-lede">Built for Smokies cabin hosts. Most take a minute. Use them for your guests, send them to your cleaner, or pass them to another host.</p>
  <p class="pg-share"><button class="sh-btn" type="button" data-share data-img="/img/share-card.jpg" data-title="Free tools for Smokies cabin hosts" data-text="Free guest guides, check-in messages, cards and checklists for Smokies cabin hosts. No sign-up." data-url="https://thesmokiesbrief.com/host-tools/"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Share these tools</button></p>
</header>`;
    const body = `<section class="ht-feature" aria-label="Start here">
  <a class="ht-card ht-card-main" href="/host-tools/guest-guide/">
    <span class="fr-tag fr-auto">Free · updates every morning</span>
    <h2>Guest guide maker</h2>
    <p>A page for your guests with events, weather and park updates for their dates. Text the link or print the QR code. One version never expires, so it works in a frame in the cabin.</p>
    <span class="fr-cta">Make a guest guide →</span>
  </a>
  <div class="ht-side">
    <a class="ht-card" href="/host-tools/check-in-message/">
      <span class="fr-tag fr-auto">Free · today's info</span>
      <h2>Check-in message</h2>
      <p>Today's road closures, weather and events, written as a guest message. Paste it into Airbnb, Vrbo or a text.</p>
      <span class="fr-cta">Build a message →</span>
    </a>
    <a class="ht-card ht-card-quiet" href="${SAMPLE}" target="_blank" rel="noopener">
      <span class="fr-tag">Sample</span>
      <h2>See what guests see</h2>
      <p>Open a sample guest guide for a cabin called The Ridge Cabin.</p>
      <span class="fr-cta">Open the sample →</span>
    </a>
  </div>
</section>
<section class="pg-sec">
  <h2>Every free tool</h2>
  ${part('free-grid')}
</section>
<section class="pg-sec ht-season">
  ${part('season')}
</section>`;
    out('host-tools/index.html', page({ file: 'host-tools/index.html', title: 'Free tools for Smokies cabin hosts', desc: 'Free guest guides, check-in messages, power checker, cards, Facebook-ready posts, calendars and seasonal checklists for Gatlinburg, Pigeon Forge and Sevierville cabin hosts. No sign-up.', crumbs: [['Free host tools', 'host-tools/']], body: intro + '\n' + body, scripts: '<script src="/share.js?v=3" defer></script>' }));
  }

  // ---------- host-tools/guest-guide/ ----------
  {
    const body = `<header class="pg-head">
  <p class="kicker">Free tool · updates every morning</p>
  <h1>Make a guest guide for your cabin</h1>
  <p class="pg-lede">Your guests get a page with events, weather and park updates for their stay. It keeps updating on its own. Send the link with your check-in message, or print the QR code.</p>
  <p class="pg-meta"><a href="${SAMPLE}" target="_blank" rel="noopener">See a sample guest guide →</a></p>
</header>
<article class="tool tool-page" id="staylink">
  <form class="sl-form" id="slForm">
    <fieldset class="sl-mode sl-wide">
      <legend>Which link do you need?</legend>
      <label><input type="radio" name="slMode" value="stay" checked><span><b>For this stay</b><small>Shows the guest's dates</small></span></label>
      <label><input type="radio" name="slMode" value="always"><span><b>Always current</b><small>Never expires. Good for a printed card or a frame</small></span></label>
    </fieldset>
    <label>Cabin name <input id="slCabin" type="text" maxlength="60" placeholder="The Ridge Cabin"></label>
    <label>Your first name <input id="slHost" type="text" maxlength="40" placeholder="Mike"></label>
    <label class="sl-date">Check-in <input id="slIn" type="date" required></label>
    <label class="sl-date">Check-out <input id="slOut" type="date" required></label>
    <label class="sl-wide">Note to guests (optional) <textarea id="slNote" rows="3" maxlength="600" placeholder="Hot tub is ready. Firewood is on the porch. Enjoy the view!"></textarea></label>
  </form>
  <p class="sl-hint" id="slHint" aria-live="polite"></p>
  <div class="sl-out">
    <div class="sl-qr" id="slQr" aria-label="QR code for the guest guide"></div>
    <div class="sl-link">
      <label class="sr" for="slUrl">Guest guide link</label>
      <input id="slUrl" type="text" readonly>
      <div class="tool-actions">
        <button class="btn btn-sm btn-ember" id="slCopy" type="button">Copy link</button>
        <button class="btn btn-sm" id="slCopyMsg" type="button">Copy a check-in message with this guide</button>
        <a class="btn btn-sm btn-quiet" id="slOpen" href="/stay.html" target="_blank" rel="noopener">Preview</a>
        <button class="btn btn-sm btn-quiet" id="slQrDl" type="button">Download QR code</button>
      </div>
      <p class="tool-note" id="slMsg" aria-live="polite">Don't put door codes or your street address here. Anyone with the link can see the page.</p>
    </div>
  </div>
  ${afterCopy('guest-guide', 'ggEm')}
</article>
<section class="pg-sec">
  <h2>What your guests see</h2>
  <ul class="pg-feat">
    <li><b>Events during their stay</b><span>Festivals, shows and big draws for their dates, updated every morning.</span></li>
    <li><b>Weather</b><span>The Gatlinburg forecast once their dates are within the forecast window.</span></li>
    <li><b>Park roads</b><span>Closures and the park's busiest days during their stay, with the road line number.</span></li>
    <li><b>Your note</b><span>A short welcome from you, plus print and share buttons for their group.</span></li>
  </ul>
</section>
<section class="pg-sec">
  <h2>More free tools for your guests</h2>
  <ul class="pg-links">
    <li><a href="/host-tools/check-in-message/"><b>Check-in message</b><span>Today's roads, weather and events, ready to paste</span></a></li>
    <li><a href="/downloads/smokies-winter-guest-guide.pdf" target="_blank" rel="noopener"><b>Winter-ready guest guide (PDF)</b><span>Snow, ice, mountain roads and power outages</span></a></li>
    <li><a href="/downloads/smokies-welcome-book-template.docx" download><b>Welcome book template (Word)</b><span>Written for Smokies cabins</span></a></li>
    <li><a href="/host-tools/"><b>Every free tool</b><span>Cards, posts, checklists and more</span></a></li>
  </ul>
</section>`;
    out('host-tools/guest-guide/index.html', page({ file: 'host-tools/guest-guide/index.html', title: 'Free guest guide maker for Smokies cabins', desc: 'Make a free guest page for your Gatlinburg, Pigeon Forge or Sevierville cabin with events, weather and park updates for each stay. Text the link or print the QR code.', crumbs: [['Free host tools', 'host-tools/'], ['Guest guide maker', 'host-tools/guest-guide/']], body, scripts: '<script src="/content.js"></script><script src="/vendor/qrcode.min.js"></script><script src="/free.js?v=2"></script>' }));
  }

  // ---------- host-tools/check-in-message/ ----------
  {
    const tool = part('checkin').replace('<article class="tool" id="checkin">', '<article class="tool tool-page" id="checkin">')
      .replace(/<div class="tool-head">[\s\S]*?<\/div>\s*/, '')
      .replace('</article>', `  ${afterCopy('check-in', 'ciEm')}\n</article>`);
    const body = `<header class="pg-head">
  <p class="kicker">Free tool · today's info</p>
  <h1>Check-in message for Smokies guests</h1>
  <p class="pg-lede">A ready-to-send guest message with today's park road closures, weather and events. Pick what to include, edit anything, then copy it into Airbnb, Vrbo or a text.</p>
</header>
${tool}
<aside class="pg-own"><p><b>Send a guest guide too.</b> The <a href="/host-tools/guest-guide/">guest guide maker</a> gives your guests a page for their exact dates that keeps updating until they leave.</p></aside>`;
    out('host-tools/check-in-message/index.html', page({ file: 'host-tools/check-in-message/index.html', title: 'Free check-in message builder for Smokies cabins', desc: 'Build a guest check-in message with today\'s Great Smoky Mountains park road closures, Gatlinburg weather and events. Free, no sign-up.', crumbs: [['Free host tools', 'host-tools/'], ['Check-in message', 'host-tools/check-in-message/']], body, scripts: '<script src="/content.js"></script><script src="/free.js?v=2"></script>' }));
  }

  // ---------- market/break-even/ ----------
  {
    const calc = part('tools').replace('<section id="tools" class="calc">', '<section id="calculator" class="calc">')
      .replace('<p class="kicker">Tool</p>', '<p class="kicker">Free calculator</p>')
      .replace('<h2 class="sec-title">How many nights pay the mortgage?</h2>', '<h1 class="sec-title calc-h1">How many nights pay the mortgage?</h1>')
      .replace(/src="img\//g, 'src="/img/');
    const rates = W(part('rates'));
    const wk = `<section class="wrap pg-band"><div class="bwa bwa-slim">
  <div class="bwa-l">
    <span class="fr-tag fr-auto">Free · Automatic</span>
    <h3>Price the big weekends early</h3>
    <p>Get an email 30 days before every big weekend, holiday and convention, with last year's average rate for that month.</p>
    ${form('weekends', 'break-even', 'beWk', 'Get big weekend alerts', 'You’re signed up')}
  </div>
  <div class="bwa-r"><p class="bwa-h">Also useful</p><ul class="pg-links pg-links-tight"><li><a href="/market/"><b>Market report</b><span>Values, supply and nightly rates</span></a></li><li><a href="/big-weekends/"><b>Big weekends</b><span>Every date to price ahead</span></a></li></ul></div>
</div></section>`;
    out('market/break-even/index.html', page({ file: 'market/break-even/index.html', title: 'Cabin break-even calculator for the Smokies', desc: 'How many booked nights a month pay the mortgage on a Gatlinburg, Pigeon Forge or Sevierville cabin, with typical prices, today\'s mortgage rate and the nightly rate rhythm.', crumbs: [['Market report', 'market/'], ['Break-even calculator', 'market/break-even/']], wide: true, intro: '', body: calc + '\n' + rates + '\n' + wk, scripts: '<script src="/vendor/chart.umd.min.js"></script><script src="/data.js"></script><script src="/content.js"></script><script src="/app.js?v=20261201r"></script>' }));
  }

  // ---------- today/ ----------
  {
    const N = C.now || {}, A = C.attractions || {}, DW = A.dollywood || {};
    const season = (DW.seasons || []).find(live) || (DW.seasons || []).filter(x => x.from > TODAY).sort((a, b) => a.from.localeCompare(b.from))[0];
    const seasonHtml = season ? `<h3>${esc(season.name)}</h3><p class="dolly-sub">${live(season) ? `Now through ${esc(md(season.until))}` : `Opens ${esc(md(season.from))}`}</p>` : '<h3>Dollywood</h3>';
    const deals = (DW.deals || []).filter(soon).map(d => `<li data-item${dates(d)}><b>${esc(d.title)}</b>${esc(d.text)}${d.until ? ` Through ${esc(md(d.until))}.` : ''} <a href="${esc(d.url)}" target="_blank" rel="noopener">Dollywood</a></li>`).join('\n              ');
    const tips = (DW.tips || []).filter(soon).map(t => `<li data-item${dates(t)}>${esc(t.text)} <a href="${esc(t.url)}" target="_blank" rel="noopener">Details</a></li>`).join('\n              ');
    const cards = (A.cards || []).filter(soon).map(c => `<article class="att" data-item${dates(c)}>
          <p class="tag">${esc(c.name)} · ${esc(c.town)}</p>
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.text)}</p>
          <a class="lnk" href="${esc(c.url)}" target="_blank" rel="noopener">Details →</a>
        </article>`).join('\n        ');
    const roadsSoon = N.roadsSoon ? `<div class="ps-card"${N.roadsSoonUntil ? ` data-until="${esc(N.roadsSoonUntil)}"` : ''}><h3>Coming up on park roads</h3><p>${esc(N.roadsSoon)}</p><a class="lnk" href="https://www.nps.gov/grsm/planyourvisit/conditions.htm" target="_blank" rel="noopener">Park conditions →</a></div>` : '';
    const attr = W(part('attractions')).replace('<!--SEASON-->', seasonHtml).replace('<!--DEALS-->', deals).replace('<!--TIPS-->', tips).replace('<!--CARDS-->', cards);
    const intro = `<header class="pg-head pg-head-tight">
  <p class="kicker"><span class="live live-dark"><i></i>Live</span> Updated all day</p>
  <h1>Today in the Smokies</h1>
  <p class="pg-lede">Power, weather, park roads, live cams, Dollywood and events for Gatlinburg, Pigeon Forge and Sevierville. Power refreshes every 15 minutes; weather and park alerts every hour.</p>
  <p class="pg-meta">Last update <time id="updTime">${esc(C.updated || '')}</time> · <button class="sh-btn" type="button" data-share data-img="/img/share-card.jpg" data-title="Today in the Smokies" data-text="Power, weather, park roads, cams and events for the Smokies, updated all day." data-url="https://thesmokiesbrief.com/today/"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Share this page</button></p>
</header>`;
    const body = [W(part('now')), W(part('park')).replace('<!--ROADSSOON-->', roadsSoon), W(part('cams')), attr, W(part('events'))].join('\n');
    out('today/index.html', page({ file: 'today/index.html', title: 'Today in the Smokies: power, weather, park roads and events', desc: 'Live Sevier County power outages, Gatlinburg weather, Great Smoky Mountains park road closures, live cams, Dollywood seasons and the events calendar, updated all day.', crumbs: [['Today in the Smokies', 'today/']], wide: true, intro, body, head: '<link rel="stylesheet" href="/vendor/maplibre-gl.css">', scripts: '<script src="/content.js"></script><script src="/busy.js?v=1"></script><script src="/vendor/maplibre-gl.js" defer></script><script src="/power.js?v=20261201r" defer></script><script src="/app.js?v=20261201r"></script><script src="/site-config.js"></script><script src="/alerts.js?v=3"></script><script src="/share.js?v=3" defer></script>' }));
  }

  // ---------- news/ ----------
  {
    const F = 'news/index.html';
    const legacy = fs.existsSync(path.join(root, F)) ? '' : fs.readFileSync(path.join(root, 'index.html'), 'utf8') + part('news') + part('noise') + part('platforms') + part('podcasts');
    const blk = n => keep(F, n, legacy);
    const intro = `<header class="pg-head pg-head-tight">
  <p class="kicker">Every 2 hours</p>
  <h1>Smokies news for cabin owners</h1>
  <p class="pg-lede">Headlines from WATE, WVLT, WBIR, Smokies.LIVE and the national park, filtered for Sevier County, plus the stories several outlets are covering and the newest updates from Airbnb, Vrbo and Hospitable.</p>
  <nav class="pg-chips" aria-label="On this page"><a href="#news">Top stories</a><a href="#latest">Latest headlines</a><a href="#noise">Most covered</a><a href="#platforms">Platform Watch</a><a href="#videos">Videos</a><a href="#podcasts">Podcasts</a></nav>
</header>`;
    const news = `<section id="news" class="news">
  <div class="wrap">
    <div class="sec-head">
      <h2 class="sec-title">Top stories</h2>
      <p class="sec-note"><span class="upd">Every 2 hours</span> Headlines as published, linked to the source</p>
    </div>
    ${blk('TOPSTORIES')}
    <div class="latest" id="latest">
      <div class="latest-head"><h3>Latest headlines</h3><p>Filtered for Sevier County. <span class="new-key">New</span> posted today or yesterday.</p></div>
      <ol class="hl-list">
        ${blk('HEADLINES')}
      </ol>
    </div>
  </div>
</section>
<section id="noise" class="noise">
  <div class="wrap">
    ${blk('NOISE')}
  </div>
</section>
<section class="trio" id="platforms">
  <div class="wrap">
    <article class="best best-wide">
      <div class="best-head"><p class="kicker">Platform Watch</p><p class="best-note"><span class="upd">Every morning</span> The newest host update from Airbnb, Vrbo and Hospitable</p></div>
      <div class="best-list">
      ${blk('PLATFORMS')}
      </div>
      <p class="sec-more"><a href="/platforms/">Every platform update, by kind →</a></p>
    </article>
  </div>
</section>
${W(part('videos'))}
<section class="trio" id="podcasts">
  <div class="wrap">
    <article class="best best-wide">
      <div class="best-head"><p class="kicker">Newest from host podcasts</p><p class="best-note"><span class="upd">Every morning</span> The latest episode from three short-term rental shows</p></div>
      <div class="best-list">
      ${blk('PODCASTS')}
      </div>
    </article>
  </div>
</section>
<section class="wrap pg-band">
  <h2 class="sec-title">Guides</h2>
  <ul class="pg-links">
    <li><a href="/brief/"><b>Weekly archive</b><span>Every Monday Brief</span></a></li>
    <li><a href="/owners/"><b>Owner map</b><span>Where Smokies cabin owners live</span></a></li>
    <li><a href="/rules/"><b>STR rules by area</b><span>Permits, fees and inspections</span></a></li>
    <li><a href="/hiring/"><b>Hiring an agent or builder</b><span>License checks and questions to ask</span></a></li>
  </ul>
</section>`;
    out(F, page({ file: F, title: 'Smokies news for cabin owners', desc: 'Gatlinburg, Pigeon Forge, Sevierville and Great Smoky Mountains news for cabin owners and hosts, updated every 2 hours, plus Airbnb, Vrbo and Hospitable updates.', crumbs: [['News & guides', 'news/']], wide: true, intro, body: news, scripts: '<script src="/content.js"></script><script src="/app.js?v=20261201r"></script>' }));
  }

  // ---------- about/ ----------
  {
    const body = `<header class="pg-head">
  <p class="kicker">About</p>
  <h1>About The Smokies Brief</h1>
  <p class="pg-lede">Independent news, numbers and free tools for Smoky Mountain cabin owners, hosts and investors. Updated through the day, with a free email every Monday.</p>
</header>
<section class="pg-sec">
  <h2>Who publishes it</h2>
  <p>The Smokies Brief is published by The Smokies Brief by Weak Things, LLC, a family business in Alcoa, Tennessee. The same family runs two businesses for cabin owners, Againstay and The Host Builder. When we mention them, we label them "From our publisher" and show the price.</p>
</section>
<section class="pg-sec">
  <h2>What's free and what's paid</h2>
  <div class="pg-feat pg-feat-2">
    <div><b>Free</b><span>Everything on this site: the news, Rules Watch, the market report, the owner map, Cabin Watch alerts, the Monday Brief and every host tool.</span></div>
    <div><b>Reader offer</b><span>Hospitable: 25% off your first 3 months through our referral link. Hospitable gives the discount, and we may earn a fee.</span></div>
    <div><b>From our publisher</b><span>Againstay: co-host from $349/month, full cabin care from $549/month.</span></div>
    <div><b>From our publisher</b><span>The Host Builder: your own booking website, $799 once.</span></div>
  </div>
  <p class="pg-note">We don't sell ads on the Brief.</p>
</section>
<section class="pg-sec">
  <h2>Where the information comes from</h2>
  <ul class="srcs">
    <li><b>Power outages:</b> Sevier County Electric System's public outage map, every 15 minutes</li>
    <li><b>Weather:</b> National Weather Service forecast and alerts for Gatlinburg</li>
    <li><b>Park roads and alerts:</b> Great Smoky Mountains National Park's official alerts</li>
    <li><b>News:</b> WATE, WVLT, WBIR, Smokies.LIVE and the National Park Service, linked to the original story</li>
    <li><b>Rules Watch:</b> Gatlinburg, Pigeon Forge, Sevierville and Sevier County meeting agendas, read every morning</li>
    <li><b>Market report:</b> Zillow Research public data, and Freddie Mac's 30-year mortgage rate</li>
    <li><b>Nightly rates and occupancy:</b> AirROI, Sevier County Airbnb listings</li>
    <li><b>Dollywood ride waits:</b> Queue-Times.com averages</li>
    <li><b>Owner map:</b> Sevier County property records, grouped by owner mailing ZIP code</li>
  </ul>
  <p class="pg-note">Pages are rebuilt automatically from these sources. If something looks wrong, email <a href="mailto:hello@thesmokiesbrief.com">hello@thesmokiesbrief.com</a> and we'll fix it.</p>
</section>
<section class="pg-sec">
  <h2>Privacy</h2>
  <p>No tracking scripts or ad pixels. Signups go to our own small service and our email system. Read the full <a href="/privacy.html">privacy page</a>, or <a href="/privacy.html#unsubscribe">unsubscribe</a> any time.</p>
</section>
<section class="pg-sec">
  <h2>Contact</h2>
  <p>The Smokies Brief by Weak Things, LLC · PO Box 115, Alcoa, TN 37701 · <a href="mailto:hello@thesmokiesbrief.com">hello@thesmokiesbrief.com</a> · <a href="https://www.facebook.com/thesmokiesbrief" target="_blank" rel="noopener">Facebook</a></p>
  <p>Press: see the <a href="/owners/press/">owner map press kit</a>.</p>
</section>`;
    out('about/index.html', page({ file: 'about/index.html', title: 'About The Smokies Brief', desc: 'Who publishes The Smokies Brief, where its news, rules and market numbers come from, and what is free and what is paid.', crumbs: [['About', 'about/']], body }));
  }
};
