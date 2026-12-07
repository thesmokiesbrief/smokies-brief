// Shared site header, menu and footer. One source for every page.
// Generated pages get it through page() in build_pages.js. Hand-edited pages (index.html, cards.html, posts.html,
// checklists.html, privacy.html, thanks.html) carry SITEHEAD and SITEFOOT markers that build_pages.js refreshes.
const BRAND_SVG = '<svg class="bm" viewBox="0 0 64 56" aria-hidden="true"><path d="M6 10 H10 V48 a3 3 0 0 1 -6 0 V12 a2 2 0 0 1 2 -2 Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="10" y="4" width="50" height="47" rx="3" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M17 22.5 L26 14 L35 22.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.5 21 V30 H32.5 V21" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="24.2" y="24.5" width="3.6" height="5.5" fill="currentColor"/><rect x="39" y="14" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="39" y="20.5" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="39" y="27" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="17" y="35" width="37" height="3" rx="1.5" fill="currentColor"/><rect x="17" y="41.5" width="37" height="3" rx="1.5" fill="currentColor"/></svg>';

// [label, hub, [[href, text, short description]], files that belong to the group]
const MENU = [
  ['Free host tools', 'host-tools/', [
    ['host-tools/guest-guide/', 'Guest guide maker', 'A page for your guests that updates daily'],
    ['host-tools/check-in-message/', 'Check-in message', 'Today\u2019s roads, weather and events, ready to paste'],
    ['cards.html', 'Card maker', 'Welcome, holiday and thank-you cards'],
    ['posts.html', 'Facebook-ready posts', 'Weekly local posts with pictures'],
    ['checklists.html', 'Seasonal checklists', 'Winterizing, hot tub, gutters, spring'],
    ['today/#power', 'Power checker', 'Does my cabin have power?']
  ], /^(host-tools\/|cards\.html|posts\.html|checklists\.html)/],
  ['Today in the Smokies', 'today/', [
    ['today/#now', 'Power and weather', 'Live outages, forecast and alerts'],
    ['today/#park', 'Park roads', 'Closures straight from the park'],
    ['today/#cams', 'Live cams', 'Gatlinburg, Pigeon Forge and the park'],
    ['today/#attractions', 'Dollywood and attractions', 'Seasons, deals and tips'],
    ['today/#events', 'Events calendar', 'The next six months'],
    ['cabin-watch/', 'Cabin Watch', 'Free alerts for your cabin\u2019s town']
  ], /^(today\/|cabin-watch\/)/],
  ['Market & rules', 'market/', [
    ['market/', 'Market report', 'Values, supply and nightly rates'],
    ['market/break-even/', 'Break-even calculator', 'How many nights pay the mortgage'],
    ['rules/', 'STR rules by area', 'Permits, fees and inspections'],
    ['big-weekends/', 'Big weekends', 'The dates to price ahead']
  ], /^(market\/|rules\/|big-weekends\/)/],
  ['News & guides', 'news/', [
    ['news/', 'Smokies news', 'Headlines, updated every 2 hours'],
    ['brief/', 'Weekly archive', 'Every Monday Brief'],
    ['platforms/', 'Platform Watch', 'Airbnb, Vrbo and Hospitable updates'],
    ['owners/', 'Owner map', 'Where Smokies cabin owners live'],
    ['hiring/', 'Hiring an agent or builder', 'License checks and questions to ask']
  ], /^(news\/|brief\/|platforms\/|owners\/|hiring\/|about\/)/]
];
const groupOf = file => MENU.find(g => g[3].test(file || '')) || null;

function siteHead(file = '', { sub = true, localSub = false } = {}) {
  const g = groupOf(file);
  const here = '/' + String(file).replace(/index\.html$/, '');
  const top = MENU.map(m => `<a href="/${m[1]}"${g === m ? ' aria-current="true"' : ''}>${m[0]}</a>`).join('');
  const panel = MENU.map(m => `<div class="sh-col"><p class="sh-h"><a href="/${m[1]}">${m[0]}</a></p><ul>${m[2].map(([h, t]) => `<li><a href="/${h}"${'/' + h === here ? ' aria-current="page"' : ''}>${t}</a></li>`).join('')}</ul></div>`).join('');
  const subnav = sub && g ? `<nav class="sh-sub" aria-label="${g[0]}"><div class="wrap sh-sub-in">${(g[1] === 'host-tools/' ? [['host-tools/', 'All free tools'], ...g[2]] : g[2]).filter(([h]) => !h.includes('#') || g[1] === 'today/').map(([h, t]) => `<a href="/${h}"${'/' + h === here ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</div></nav>` : '';
  return `<header class="sh" id="siteHead">
  <div class="wrap sh-in">
    <a href="/" class="wordmark wordmark-sm" aria-label="The Smokies Brief home"><span class="brand">${BRAND_SVG}<span class="bt">The Smokies Brief</span></span></a>
    <nav class="sh-nav" aria-label="Main">${top}</nav>
    <a class="btn btn-sm btn-ember sh-cta" href="${localSub ? '#subscribe' : '/#subscribe'}">Get the Monday Brief</a>
    <a class="sh-free" href="/host-tools/">Free tools</a>
    <button class="sh-menu" type="button" aria-expanded="false" aria-controls="shPanel"><span class="sh-bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="sh-ml">Menu</span></button>
  </div>
  <div class="sh-panel" id="shPanel" hidden><div class="wrap sh-panel-in">${panel}<p class="sh-panel-cta"><a class="btn btn-ember" href="/#subscribe">Get the Monday Brief</a><span>Free every Monday. Five minutes.</span></p></div></div>
  ${subnav}
</header>
<script src="/nav.js?v=2" defer></script>`;
}

const EMB = `<div class="emb"><div class="emb-top"><i></i><svg class="bm" viewBox="0 0 64 56" aria-hidden="true"><path d="M6 10 H10 V48 a3 3 0 0 1 -6 0 V12 a2 2 0 0 1 2 -2 Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="10" y="4" width="50" height="47" rx="3" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M17 22.5 L26 14 L35 22.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.5 21 V30 H32.5 V21" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="24.2" y="24.5" width="3.6" height="5.5" fill="currentColor"/><rect x="39" y="14" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="39" y="20.5" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="39" y="27" width="15" height="3" rx="1.5" fill="currentColor"/><rect x="17" y="35" width="37" height="3" rx="1.5" fill="currentColor"/><rect x="17" y="41.5" width="37" height="3" rx="1.5" fill="currentColor"/></svg><i></i></div><div class="emb-wm"><span>The</span>Smokies Brief</div><div class="emb-bar"></div><div class="emb-tag">News · Analysis · Insights</div></div>`;
const FB = `<div class="foot-social"><span>Follow the Brief</span><a href="https://www.facebook.com/thesmokiesbrief" target="_blank" rel="noopener" aria-label="The Smokies Brief on Facebook" title="Facebook"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg></a></div>`;
function siteFoot() {
  const cols = MENU.map(m => `<div><p class="foot-h"><a href="/${m[1]}">${m[0]}</a></p><ul>${m[2].map(([h, t]) => `<li><a href="/${h}">${t}</a></li>`).join('')}</ul></div>`).join('');
  return `<footer class="foot">
  <div class="wrap foot-in">
    <div>
      ${EMB}
      <p class="foot-p">Independent news for Smoky Mountain cabin owners and investors.</p>
      ${FB}
    </div>
    <div class="foot-help">
      <p class="foot-pub">From our publisher</p>
      <p><strong>Own a Smokies cabin?</strong> The family that publishes the Brief also runs these. We label them every time.</p>
      <ul class="foot-links">
        <li><a href="https://againstay.com/?utm_source=thesmokiesbrief&amp;utm_medium=footer" target="_blank" rel="noopener"><b>Againstay: co-host or full cabin care</b><span>Co-host from $349/month, full care from $549/month →</span></a></li>
        <li><a href="https://thehostbuilder.com/?utm_source=thesmokiesbrief&amp;utm_medium=footer" target="_blank" rel="noopener"><b>The Host Builder: your own booking website</b><span>$799 once →</span></a></li>
      </ul>
    </div>
    <div class="foot-fine">
      <p>Published by The Smokies Brief by Weak Things, LLC, which also offers cabin management and host websites. Market data provided by Zillow Group. Mortgage rate: Freddie Mac. Nightly rates: AirROI. Headlines link to their original publishers.</p>
      <p>PO Box 115, Alcoa, TN 37701 · <a href="mailto:hello@thesmokiesbrief.com">hello@thesmokiesbrief.com</a></p>
      <p><a href="/about/">About &amp; sources</a> · <a href="/privacy.html">Privacy</a> · <a href="/privacy.html#unsubscribe">Unsubscribe</a></p>
    </div>
    <nav class="foot-cols" aria-label="Every page">${cols}</nav>
  </div>
</footer>`;
}

// Swap the marked header/footer blocks in a hand-edited page. Returns the new html.
function syncChrome(html, file) {
  return html
    .replace(/<!-- SITEHEAD:START -->[\s\S]*?<!-- SITEHEAD:END -->/, `<!-- SITEHEAD:START -->\n${siteHead(file)}\n<!-- SITEHEAD:END -->`)
    .replace(/<!-- SITEFOOT:START -->[\s\S]*?<!-- SITEFOOT:END -->/, `<!-- SITEFOOT:START -->\n${siteFoot()}\n<!-- SITEFOOT:END -->`);
}

module.exports = { BRAND_SVG, MENU, groupOf, siteHead, siteFoot, syncChrome };
