// Makes the 1200x630 share pictures for the owner map pages (img/share/owners*.jpg, cabin-watch.jpg).
// Run by hand when the owner numbers change: needs Playwright (npm i playwright@1) and a local web server for the site root.
// Usage: node scripts/owners_images.js http://localhost:8099
const path = require('path'), fs = require('fs');
const { chromium } = require(process.env.PW || 'playwright');
const root = path.join(__dirname, '..');
const S = JSON.parse(fs.readFileSync(path.join(root, 'data/owners/summary.json'), 'utf8'));
const M = JSON.parse(fs.readFileSync(path.join(root, 'owners/data/map.json'), 'utf8'));
const base = process.argv[2] || 'http://localhost:8099';
const n = v => Number(v).toLocaleString('en-US');
const STATES = ['FL', 'GA', 'CA', 'NC', 'OH', 'AL', 'TX', 'KY', 'SC', 'IL'];
const METROS = [['Miami-Fort Lauderdale-West Palm Beach, FL', 'miami', 'South Florida'], ['Atlanta-Sandy Springs-Roswell, GA', 'atlanta', 'Metro Atlanta'], ['Tampa-St. Petersburg-Clearwater, FL', 'tampa', 'Tampa Bay'], ['Chicago-Naperville-Elgin, IL-IN', 'chicago', 'the Chicago area'], ['Cincinnati, OH-KY-IN', 'cincinnati', 'the Cincinnati area'], ['New York-Newark-Jersey City, NY-NJ', 'new-york', 'the New York area'], ['Charlotte-Concord-Gastonia, NC-SC', 'charlotte', 'the Charlotte area'], ['Los Angeles-Long Beach-Anaheim, CA', 'los-angeles', 'the Los Angeles area'], ['Dallas-Fort Worth-Arlington, TX', 'dallas-fort-worth', 'Dallas-Fort Worth'], ['Houston-Pasadena-The Woodlands, TX', 'houston', 'the Houston area']];
const slug = s => s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const T = S.totals;
const jobs = [
  { file: 'owners', filter: '', big: '11,000+', line: 'Smokies owners get their tax bill out of state.', sub: `Half are more than ${n(T.median_mi)} miles from Pigeon Forge`, kicker: 'The owner map' },
  { file: 'cabin-watch', filter: '', big: 'Cabin Watch', line: 'Free alerts when your cabin\u2019s town gets hit.', sub: 'Hard freeze · Power out · Big storms · Fire risk · Park roads', kicker: 'Free from The Smokies Brief', word: true },
  ...STATES.map(st => { const s = S.states[st]; return { file: 'owners-' + slug(s.name), filter: 'state:' + st, big: n(s.all), line: `Smokies owners get their tax bill in ${s.name}.`, sub: `Half are more than ${n(s.median_mi)} miles from Pigeon Forge`, kicker: 'The owner map · ' + s.name }; }),
  ...METROS.map(([full, sl, phrase]) => { const s = S.metros[full]; const idx = M.metros.findIndex(m => m[0] === full); const nm = phrase.charAt(0).toUpperCase() + phrase.slice(1); return { file: 'owners-' + sl, filter: 'metro:' + idx, big: n(s.all), line: `Smokies owners get their tax bill in ${phrase}.`, sub: `Half are more than ${n(s.median_mi)} miles from Pigeon Forge`, kicker: 'The owner map · ' + nm.replace(/^The /, '') }; })
];
const html = j => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://api.fontshare.com/v2/css?f[]=zodiak@500,700&f[]=satoshi@500,700&display=swap" rel="stylesheet">
<script src="${base}/owners/d3.min.js"></script>
<style>*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#1F3329;color:#F4EFE6;font-family:Satoshi,Arial,sans-serif;overflow:hidden;position:relative}
#c{position:absolute;right:0;top:0}
.t{position:absolute;left:64px;top:62px;width:520px;z-index:2}
.k{font-size:20px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#F2C9A8}
.b{font-family:Zodiak,Georgia,serif;font-weight:500;font-size:${j.word ? 104 : j.big.length > 5 ? 120 : 150}px;line-height:1;margin:26px 0 18px;color:#fff;letter-spacing:-.02em}
.l{font-family:Zodiak,Georgia,serif;font-size:40px;line-height:1.15;max-width:500px}
.s{margin-top:22px;font-size:22px;color:rgba(244,239,230,.78);max-width:500px;line-height:1.4}
.f{position:absolute;left:64px;bottom:48px;font-size:22px;font-weight:700;display:flex;gap:12px;align-items:center;z-index:2}
.f i{display:inline-block;width:14px;height:14px;border-radius:50%;background:#B9572B}
.fade{position:absolute;left:0;top:0;bottom:0;width:640px;background:linear-gradient(90deg,#1F3329 70%,rgba(31,51,41,0));z-index:1}
</style></head><body><canvas id="c" width="1300" height="1260" style="width:650px;height:630px"></canvas><div class="fade"></div>
<div class="t"><p class="k">${j.kicker}</p><p class="b">${j.big}</p><p class="l">${j.line}</p><p class="s">${j.sub}</p></div>
<p class="f"><i></i>thesmokiesbrief.com</p>
<script>
(async()=>{const [M,G]=await Promise.all([fetch('${base}/owners/data/map.json').then(r=>r.json()),fetch('${base}/owners/data/states.json').then(r=>r.json())]);
const PF=[-83.5543,35.7884],W=650,H=630,c=document.getElementById('c'),x=c.getContext('2d');x.scale(2,2);
const [ft,fv]='${j.filter}'.split(':');const on=z=>!ft?true:ft==='state'?z[8]===fv:String(z[7])===fv;
const sel=M.zips.filter(on);
let fit;if(!ft)fit={type:'FeatureCollection',features:G.features.filter(f=>!['AK','HI','PR'].includes(f.properties.abbr))};
else if(ft==='state')fit={type:'FeatureCollection',features:[...G.features.filter(f=>f.properties.abbr===fv),{type:'Feature',geometry:{type:'Point',coordinates:PF}}]};
else fit={type:'Feature',geometry:{type:'MultiPoint',coordinates:[...sel.map(z=>[z[2],z[1]]),PF]}};
const pr=d3.geoAlbersUsa().fitExtent([[ft?60:110,ft?70:90],[W-(ft?60:30),H-(ft?70:90)]],fit),gp=d3.geoPath(pr,x);
x.fillStyle='#2B4436';x.strokeStyle='rgba(244,239,230,.14)';x.lineWidth=.8;for(const f of G.features){x.beginPath();gp(f);x.fill();x.stroke();}
if(ft==='state'){const f=G.features.find(f=>f.properties.abbr===fv);x.fillStyle='#35523F';x.beginPath();gp(f);x.fill();x.strokeStyle='rgba(242,201,168,.55)';x.lineWidth=1.4;x.stroke();}
const P=pr(PF);const mx0=Math.max(...sel.map(z=>z[3]));const k=ft?Math.min(3.2,15/Math.sqrt(mx0)):.75;
const pts=M.zips.map(z=>{const p=pr([z[2],z[1]]);return p&&{x:p[0],y:p[1],c:z[3],on:on(z)}}).filter(Boolean);
x.strokeStyle='rgba(242,170,120,.2)';x.lineWidth=1.1;for(const p of pts.filter(p=>p.on).sort((a,b)=>b.c-a.c).slice(0,ft?40:150)){const mx=(p.x+P[0])/2,my=(p.y+P[1])/2,dx=P[0]-p.x,dy=P[1]-p.y,L=Math.hypot(dx,dy)||1;let nx=-dy/L,ny=dx/L;if(ny>0){nx=-nx;ny=-ny}const kk=Math.min(.3,30/L+.15);x.beginPath();x.moveTo(p.x,p.y);x.quadraticCurveTo(mx+nx*L*kk,my+ny*L*kk,P[0],P[1]);x.stroke();}
for(const p of pts){if(p.on)continue;x.fillStyle='rgba(244,239,230,.12)';x.beginPath();x.arc(p.x,p.y,Math.max(.8,Math.sqrt(p.c)*k*.6),0,7);x.fill();}
x.fillStyle='rgba(232,128,74,.82)';for(const p of pts){if(!p.on)continue;x.beginPath();x.arc(p.x,p.y,Math.max(1.3,Math.sqrt(p.c)*k),0,7);x.fill();}
x.fillStyle='#F4EFE6';x.beginPath();x.arc(P[0],P[1],7,0,7);x.fill();x.strokeStyle='#B9572B';x.lineWidth=3;x.stroke();
document.body.dataset.ready=1;})();
</script></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } }); await p.goto(base + '/robots.txt');
  for (const j of (process.env.ONLY ? jobs.filter(j => j.file === process.env.ONLY) : jobs)) {
    await p.setContent(html(j), { waitUntil: 'networkidle' });
    await p.waitForSelector('body[data-ready]', { timeout: 30000, state: 'attached' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(root, 'img/share', j.file + '.jpg'), type: 'jpeg', quality: 86 });
    console.log('made', j.file);
  }
  await b.close();
})();
