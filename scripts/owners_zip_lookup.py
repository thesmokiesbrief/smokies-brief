# Builds /owners/data/zip/<first digit>.json for the ZIP box: {zip: [lat, lon, metro index or -1, state]}.
# Locations, in order: the owner map's own ZIP points (so the box and the CSV agree), the Census ZCTA
# gazetteer, then GeoNames postal codes (CC BY 4.0), which also has PO-box ZIPs. Three decimals everywhere.
# Usage: python3 scripts/owners_zip_lookup.py <census gazetteer txt> <geonames dir with US.txt PR.txt GU.txt VI.txt AS.txt MP.txt>
import json, sys, os, math, collections
root = os.path.join(os.path.dirname(__file__), '..')
M = json.load(open(os.path.join(root, 'owners', 'data', 'map.json')))
old = {}
for d in '0123456789':
    p = os.path.join(root, 'owners', 'data', 'zip', d + '.json')
    if os.path.exists(p): old.update(json.load(open(p)))
geo = {}  # zip -> (lat, lon, state)
for f in ['US', 'PR', 'GU', 'VI', 'AS', 'MP']:
    p = os.path.join(sys.argv[2], f + '.txt')
    if not os.path.exists(p): continue
    for line in open(p, encoding='utf-8'):
        c = line.rstrip('\n').split('\t')
        if len(c) < 11 or not c[9]: continue
        st = c[4] if f == 'US' else f
        geo[c[1]] = (float(c[9]), float(c[10]), st)
gaz = {}
for i, line in enumerate(open(sys.argv[1])):
    if i == 0: continue
    c = line.split('\t'); gaz[c[0]] = (float(c[5]), float(c[6]))
out = {}
for z in sorted(set(geo) | set(gaz) | {r[0] for r in M['zips']} | set(old)):
    out[z] = None
mz = {r[0]: r for r in M['zips']}
def r3(x): return round(x, 3)
for z in list(out):
    st = geo[z][2] if z in geo else (mz[z][8] if z in mz else '')
    if z in mz: lat, lon = mz[z][1], mz[z][2]
    elif z in gaz: lat, lon = gaz[z]
    elif z in geo: lat, lon = geo[z][:2]
    else: lat, lon = old[z][0], old[z][1]
    met = mz[z][7] if z in mz else (old[z][2] if z in old else None)
    out[z] = [r3(lat), r3(lon), met, st]
# PO-box ZIPs with no metro: borrow the metro of the nearest ZIP in the same state within 15 miles.
def hav(a, b, c, d):
    R = 3958.8; p1, p2 = math.radians(a), math.radians(c); dp = p2 - p1; dl = math.radians(d - b)
    return 2 * R * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))
known = collections.defaultdict(list)
for z, v in out.items():
    if v[2] is not None: known[v[3]].append(v)
for z, v in out.items():
    if v[2] is not None: continue
    best = min(((hav(v[0], v[1], k[0], k[1]), k[2]) for k in known[v[3]]), default=(99, -1))
    v[2] = best[1] if best[0] <= 15 else -1
# Military mail (APO/FPO/DPO) has no fixed place: AE 090-098, AA 340, AP 962-966.
for z, v in out.items():
    if z[:3] in {'%03d' % i for i in list(range(90, 99)) + [340] + list(range(962, 967))}: out[z] = [None, None, -1, 'MIL']
by = collections.defaultdict(dict)
for z, v in out.items(): by[z[0]][z] = v
for d, rows in by.items():
    json.dump(rows, open(os.path.join(root, 'owners', 'data', 'zip', d + '.json'), 'w'), separators=(',', ':'))
print('zips', len(out), 'no metro', sum(v[2] == -1 for v in out.values()))
