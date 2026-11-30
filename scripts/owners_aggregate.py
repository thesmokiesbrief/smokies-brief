# One-time: turns the private owner sheet's per-address rows into the public counts behind /owners/.
# Input is NOT in this repo (it has names and addresses). Output is counts only: by state, metro, ZIP,
# distance, purchase year, owner type and cabin area. No names, no street addresses.
# Usage: python3 scripts/owners_aggregate.py /path/to/owners_unique.json /path/to/againstay-owners.json
import json, sys, statistics, collections, os
A = json.load(open(sys.argv[1])); OW = json.load(open(sys.argv[2])); M = OW['metros']
root = os.path.join(os.path.dirname(__file__), '..')
AREA = {'Unincorporated Sevier': 'Outside city limits (Sevier County)', 'GATLINBURG': 'Gatlinburg', 'PIGEON FORGE': 'Pigeon Forge',
        'SEVIERVILLE': 'Sevierville', 'Townsend / Walland': 'Townsend and Walland', 'PITTMAN CENTER': 'Pittman Center', 'Cosby / Hartford': 'Cosby'}
NAMES = {'AL':'Alabama','AK':'Alaska','AZ':'Arizona','AR':'Arkansas','CA':'California','CO':'Colorado','CT':'Connecticut','DE':'Delaware','DC':'Washington, D.C.','FL':'Florida','GA':'Georgia','HI':'Hawaii','ID':'Idaho','IL':'Illinois','IN':'Indiana','IA':'Iowa','KS':'Kansas','KY':'Kentucky','LA':'Louisiana','ME':'Maine','MD':'Maryland','MA':'Massachusetts','MI':'Michigan','MN':'Minnesota','MS':'Mississippi','MO':'Missouri','MT':'Montana','NE':'Nebraska','NV':'Nevada','NH':'New Hampshire','NJ':'New Jersey','NM':'New Mexico','NY':'New York','NC':'North Carolina','ND':'North Dakota','OH':'Ohio','OK':'Oklahoma','OR':'Oregon','PA':'Pennsylvania','RI':'Rhode Island','SC':'South Carolina','SD':'South Dakota','TN':'Tennessee','TX':'Texas','UT':'Utah','VT':'Vermont','VA':'Virginia','WA':'Washington','WV':'West Virginia','WI':'Wisconsin','WY':'Wyoming','PR':'Puerto Rico','GU':'Guam','AE':'Military mail (Europe)','AP':'Military mail (Pacific)'}
def r1(x): return round(x, 3)
def stats(L):
    C = [a for a in L if a['cab']]; g = [a['mi'] for a in L if a['mi'] is not None]; gc = [a['mi'] for a in C if a['mi'] is not None]
    yrs = [a for a in C if a['yr']]
    o = {'all': len(L), 'cab': len(C),
         'median_mi': round(statistics.median(g)) if g else None, 'mean_mi': round(statistics.mean(g)) if g else None,
         'median_mi_cab': round(statistics.median(gc)) if gc else None, 'mapped': len(g), 'mapped_cab': len(gc),
         'far500': r1(sum(m >= 500 for m in g) / len(g)) if g else None,
         'far500_cab': r1(sum(m >= 500 for m in gc) / len(gc)) if gc else None,
         'far1000_cab': r1(sum(m >= 1000 for m in gc) / len(gc)) if gc else None,
         'recent_cab': r1(sum(a['yr'] >= 2022 for a in yrs) / len(yrs)) if yrs else None,
         'llc': r1(sum(a['llc'] for a in L) / len(L)) if L else None,
         'llc_cab': r1(sum(a['llc'] for a in C) / len(C)) if C else None,
         'areas': collections.Counter(AREA.get(x, x) for a in L for x in a['areas']).most_common(),
         'areas_cab': collections.Counter(AREA.get(x, x) for a in C for x in a['areas']).most_common(),
         'blount': sum('Blount' in a['cty'] for a in L), 'blount_cab': sum('Blount' in a['cty'] for a in C)}
    return o
def buckets(L):
    edges = [(0, 100), (100, 300), (300, 500), (500, 750), (750, 1000), (1000, 1e9)]
    g = [a['mi'] for a in L if a['mi'] is not None]
    return [sum(lo <= m < hi for m in g) for lo, hi in edges]
def years(L):
    c = collections.Counter(a['yr'] for a in L if a['yr'])
    return {str(y): c.get(y, 0) for y in range(2000, max(c) + 1)}
# Denominator for "about 7 in 10": all likely-cabin mailing addresses (in state or out) with complete mailing fields,
# counted from the private sheet (Priority 1-3 rows in Sevier or Blount). Passed in so this script stays counts-only.
CAB_ADDR_ALL = int(sys.argv[3]) if len(sys.argv) > 3 else None
US50 = set(NAMES) - {'DC', 'PR', 'GU', 'AE', 'AP'}
out = {'totals': stats(A), 'cab_addresses_all': CAB_ADDR_ALL,
       'other_states_count': len({a['st'] for a in A} & (US50 - {'TN'})),
       'tn_flagged': sum(a['st'] == 'TN' for a in A),
       'unmapped': [sum(a['mi'] is None for a in A), sum(a['mi'] is None and a['cab'] for a in A)],
       'military_unmapped': sum(a['mi'] is None and a['st'] in ('AE', 'AP') for a in A),
       'cab_states_rank': collections.Counter(a['st'] for a in A if a['cab']).most_common(10), 'states_count': len({a['st'] for a in A}), 'zips_count': len({a['zip'] for a in A}),
       'metros_count': len({a['metro'] for a in A if a['metro'] >= 0}),
       'real_metros_count': len({a['metro'] for a in A if a['metro'] >= 0 and not M[a['metro']][0].startswith('Outside')}),
       'buckets_edges': ['Under 100', '100 to 299', '300 to 499', '500 to 749', '750 to 999', '1,000+'],
       'buckets_all': buckets(A), 'buckets_cab': buckets([a for a in A if a['cab']]),
       'years_cab': years([a for a in A if a['cab']]),
       'years_cab_far': years([a for a in A if a['cab'] and a['mi'] and a['mi'] >= 500]),
       'years_cab_near': years([a for a in A if a['cab'] and a['mi'] is not None and a['mi'] < 300]),
       'states': {}, 'metros': {}}
by = collections.defaultdict(list)
for a in A: by[a['st']].append(a)
for st, L in sorted(by.items(), key=lambda kv: -len(kv[1])):
    s = stats(L); s['name'] = NAMES.get(st, st)
    mc = collections.Counter(M[a['metro']][0] for a in L if a['metro'] >= 0)
    s['metros'] = mc.most_common(8); s['zips'] = len({a['zip'] for a in L})
    zc = collections.Counter(a['zip'] for a in L); s['top_zips'] = zc.most_common(8)
    out['states'][st] = s
bym = collections.defaultdict(list)
for a in A:
    if a['metro'] >= 0: bym[M[a['metro']][0]].append(a)
for m, L in sorted(bym.items(), key=lambda kv: -len(kv[1])):
    s = stats(L); s['states'] = collections.Counter(a['st'] for a in L).most_common()
    s['zips'] = len({a['zip'] for a in L}); s['top_zips'] = collections.Counter(a['zip'] for a in L).most_common(8)
    out['metros'][m] = s
json.dump(out, open(os.path.join(root, 'data', 'owners', 'summary.json'), 'w'), separators=(',', ':'))
# CSV downloads (counts only)
os.makedirs(os.path.join(root, 'downloads'), exist_ok=True)
import csv
# One row per ZIP and mailing state, so the ZIP file adds up to the state file exactly
# (a few county records pair a ZIP with a different state; those stay as recorded).
zrows = collections.defaultdict(lambda: [0, 0, '', ''])
for a in A:
    r = zrows[(a['zip'], a['st'])]; r[0] += 1; r[1] += a['cab']; r[2] = a['st']; r[3] = M[a['metro']][0] if a['metro'] >= 0 else ''
with open(os.path.join(root, 'downloads', 'smokies-out-of-state-owners-by-zip.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['home_zip', 'state', 'metro_area', 'out_of_state_owners', 'likely_cabin_owners', 'miles_to_pigeon_forge'])
    mi = {a['zip']: a['mi'] for a in A}
    for (z, _), r in sorted(zrows.items(), key=lambda kv: (-kv[1][0], kv[0])): w.writerow([z, r[2], r[3], r[0], r[1], round(mi[z]) if mi.get(z) is not None else ''])
with open(os.path.join(root, 'downloads', 'smokies-out-of-state-owners-by-state.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['state', 'state_name', 'out_of_state_owners', 'likely_cabin_owners', 'median_miles_to_pigeon_forge', 'share_500_plus_miles', 'share_llc_or_trust'])
    for st, s in out['states'].items(): w.writerow([st, s['name'], s['all'], s['cab'], s['median_mi'], s['far500'], s['llc']])
with open(os.path.join(root, 'downloads', 'smokies-out-of-state-owners-by-metro.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['metro_area', 'out_of_state_owners', 'likely_cabin_owners', 'median_miles_to_pigeon_forge', 'share_llc_or_trust'])
    for m, s in out['metros'].items(): w.writerow([m, s['all'], s['cab'], s['median_mi'], s['llc']])
print('ok', out['totals']['all'], out['totals']['cab'], out['states_count'], out['metros_count'], out['real_metros_count'])
