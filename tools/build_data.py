#!/usr/bin/env python3
"""Builds nba-gm/js/data.js from real NBA sources.

Inputs (in DATA_DIR):
  teams.json, rosters/<espnId>.json   -> ESPN current rosters (all players, contracts, injuries)
  NBA_2027_per_game.html / NBA_2027_advanced.html   -> Basketball-Reference 2026-27 stats
  NBA_2026_per_game.html / NBA_2026_advanced.html   -> Basketball-Reference 2025-26 stats
  contracts.html                                     -> Basketball-Reference contracts

Ratings are derived from real production (BPM, usage, shooting splits, rate stats),
then mapped onto a 2K-style distribution.
"""
import json, re, sys, os, glob, unicodedata, random, math

DATA_DIR = sys.argv[1]
OUT = sys.argv[2]
random.seed(7)

def norm(n):
    n = unicodedata.normalize('NFKD', n).encode('ascii', 'ignore').decode().lower()
    n = re.sub(r'\b(jr|sr|ii|iii|iv|v)\b\.?', '', n)
    n = re.sub(r'[^a-z]', '', n)
    return n

ALIAS = {}

def parse_table(path):
    h = open(os.path.join(DATA_DIR, path), encoding='utf-8').read()
    i = h.find('<tbody')
    j = h.find('</tbody>', i)
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', h[i:j], re.S)
    out = {}
    for r in rows:
        cells = re.findall(r'<t[dh][^>]*data-stat="([^"]+)"[^>]*>(.*?)</t[dh]>', r, re.S)
        m = re.search(r'data-append-csv="([^"]+)"', r)
        if not m:
            continue
        pid = m.group(1)
        d = {}
        for k, v in cells:
            v = re.sub(r'<[^>]+>', '', v).strip()
            d[k] = v
        if pid in out:  # first row is the season total (2TM etc)
            continue
        d['_id'] = pid
        out[pid] = d
    return out

def f(d, k, default=0.0):
    try:
        v = d.get(k, '')
        if v == '':
            return default
        return float(v)
    except Exception:
        return default

seasons = {}
for yr in ('2026', '2027'):
    pg = parse_table(f'NBA_{yr}_per_game.html')
    adv = parse_table(f'NBA_{yr}_advanced.html')
    for pid, d in pg.items():
        if pid in adv:
            d.update({k: v for k, v in adv[pid].items() if k not in d})
    seasons[yr] = pg

name_to_bref = {}
for yr in ('2026', '2027'):
    for pid, d in seasons[yr].items():
        name_to_bref.setdefault(norm(d.get('name_display', '')), pid)

# contracts
contracts = {}
h = open(os.path.join(DATA_DIR, 'contracts.html'), encoding='utf-8').read()
i = h.find('<tbody')
for r in re.findall(r'<tr >(.*?)</tr>', h[i:], re.S):
    m = re.search(r'data-append-csv="([^"]+)"', r)
    if not m:
        continue
    ys = []
    for y in range(1, 7):
        mm = re.search(r'data-stat="y%d" csk="(\d+)"' % y, r)
        if mm:
            ys.append(int(mm.group(1)))
        else:
            break
    if ys:
        contracts.setdefault(m.group(1), ys)

teams_raw = json.load(open(os.path.join(DATA_DIR, 'teams.json')))['sports'][0]['leagues'][0]['teams']
CONF = {
    'East': {'Atlantic': ['BOS', 'BKN', 'NY', 'PHI', 'TOR'], 'Central': ['CHI', 'CLE', 'DET', 'IND', 'MIL'], 'Southeast': ['ATL', 'CHA', 'MIA', 'ORL', 'WSH']},
    'West': {'Northwest': ['DEN', 'MIN', 'OKC', 'POR', 'UTAH'], 'Pacific': ['GS', 'LAC', 'LAL', 'PHX', 'SAC'], 'Southwest': ['DAL', 'HOU', 'MEM', 'NO', 'SA']},
}
ABBR_FIX = {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'UTAH': 'UTA', 'WSH': 'WAS'}

teams = []
for t in teams_raw:
    t = t['team']
    conf = div = None
    for c, ds in CONF.items():
        for dn, ab in ds.items():
            if t['abbreviation'] in ab:
                conf, div = c, dn
    teams.append({
        'espn': int(t['id']), 'abbr': ABBR_FIX.get(t['abbreviation'], t['abbreviation']),
        'city': t['location'], 'name': t['name'], 'full': t['displayName'],
        'color': '#' + t.get('color', '333333'), 'alt': '#' + t.get('alternateColor', 'ffffff'),
        'conf': conf, 'div': div,
    })
teams.sort(key=lambda x: x['abbr'])
tidx = {t['espn']: i for i, t in enumerate(teams)}

# ---------- gather players ----------
players = []
unmatched = []
for t in teams:
    ros = json.load(open(os.path.join(DATA_DIR, 'rosters', f"{t['espn']}.json")))['athletes']
    for a in ros:
        key = norm(a['displayName'])
        bid = name_to_bref.get(key)
        if not bid:
            # try first initial + last
            for k2, v in name_to_bref.items():
                if k2.endswith(norm(a.get('lastName', ''))) and k2.startswith(norm(a.get('firstName', ''))[:3]):
                    bid = v
                    break
        if not bid:
            unmatched.append(a['displayName'])
        players.append({'a': a, 'bid': bid, 'tid': tidx[t['espn']]})

print('players', len(players), 'without NBA stats', len(unmatched), file=sys.stderr)

def season_line(bid, yr):
    return seasons[yr].get(bid) if bid else None

# combine seasons (minutes weighted; current season weight 1.6x)
def combined(bid):
    rows = []
    for yr, w in (('2026', 1.0), ('2027', 1.6)):
        d = season_line(bid, yr)
        if d:
            g = f(d, 'games')
            mpg = f(d, 'mp_per_g')
            mins = g * mpg
            if mins > 0:
                rows.append((d, mins, w))
    if not rows:
        return None
    tot = sum(m * w for _, m, w in rows)
    def avg(k):
        return sum(f(d, k) * m * w for d, m, w in rows) / tot
    out = {k: avg(k) for k in ['mp_per_g', 'pts_per_g', 'trb_per_g', 'ast_per_g', 'stl_per_g', 'blk_per_g', 'tov_per_g',
                               'fg3a_per_g', 'fga_per_g', 'fta_per_g', 'fg2a_per_g', 'orb_pct', 'drb_pct', 'ast_pct',
                               'stl_pct', 'blk_pct', 'tov_pct', 'usg_pct', 'bpm', 'obpm', 'dbpm', 'ws_per_48', 'per']}
    # shooting pct from attempts
    def pct(made, att):
        mm = sum(f(d, made) * f(d, 'games') * w for d, _, w in rows)
        aa = sum(f(d, att) * f(d, 'games') * w for d, _, w in rows)
        return mm, aa
    out['fg3m'], out['fg3a'] = pct('fg3_per_g', 'fg3a_per_g')
    out['fg2m'], out['fg2a'] = pct('fg2_per_g', 'fg2a_per_g')
    out['ftm'], out['fta'] = pct('ft_per_g', 'fta_per_g')
    out['mins'] = sum(m for _, m, _ in rows)
    out['pos'] = rows[-1][0].get('pos', '')
    return out

def reg(made, att, prior, k):
    return (made + prior * k) / (att + k)

def pctile_map(vals, lo, hi, curve=1.0):
    """map list of values to rating range by rank"""
    order = sorted(range(len(vals)), key=lambda i: vals[i])
    out = [0] * len(vals)
    n = len(vals)
    for r, i in enumerate(order):
        p = r / max(1, n - 1)
        out[i] = lo + (hi - lo) * (p ** curve)
    return out

recs = []
for p in players:
    a = p['a']
    c = combined(p['bid'])
    hgt = a.get('height') or 78
    wgt = a.get('weight') or 215
    age = a.get('age') or 22
    pos = (c or {}).get('pos') or {'G': 'SG', 'F': 'SF', 'C': 'C'}.get(a['position']['abbreviation'], a['position']['abbreviation'])
    pos = pos.split('-')[0]
    if pos not in ('PG', 'SG', 'SF', 'PF', 'C'):
        pos = 'PG' if hgt < 76 else 'SG' if hgt < 78 else 'SF' if hgt < 80 else 'PF' if hgt < 82 else 'C'
    recs.append({'p': p, 'c': c, 'hgt': hgt, 'wgt': wgt, 'age': age, 'pos': pos})

# ---------- impact score -> overall ----------
def impact(r):
    c = r['c']
    if not c:
        return None
    mins = c['mins']
    shrink = mins / (mins + 600.0)
    bpm = c['bpm'] * shrink + (-2.5) * (1 - shrink)
    # coaches' trust: minutes per game matters; usage+efficiency for stars
    s = bpm + 0.18 * (c['mp_per_g'] - 22) + 0.06 * (c['usg_pct'] - 18) * shrink
    return s

imps = [impact(r) for r in recs]
have = [i for i, v in enumerate(imps) if v is not None]
order = sorted(have, key=lambda i: imps[i], reverse=True)
N = len(order)
# target 2K-like curve by rank
def target(rank):
    p = rank / N
    pts = [(0, 98), (0.004, 96), (0.012, 93), (0.03, 89), (0.07, 85), (0.15, 81), (0.3, 77.5), (0.5, 74), (0.7, 71), (0.85, 68), (0.95, 64), (1.0, 59)]
    for (p0, v0), (p1, v1) in zip(pts, pts[1:]):
        if p <= p1:
            return v0 + (v1 - v0) * (p - p0) / (p1 - p0)
    return 59
for rank, i in enumerate(order):
    recs[i]['ovr_t'] = target(rank)
for r in recs:
    if 'ovr_t' not in r:
        # no NBA stats yet (rookies/two-ways): estimate from experience/age
        r['ovr_t'] = 66 + random.uniform(-4, 5) if r['age'] <= 21 else 63 + random.uniform(-3, 4)

# ---------- attributes ----------
def clamp(x, lo=25, hi=99):
    return int(round(max(lo, min(hi, x))))

LG3, LG2, LGFT = 0.36, 0.54, 0.78
for r in recs:
    c = r['c']
    o = r['ovr_t']
    h = r['hgt']
    big = (h - 78) / 6.0  # + for bigs
    base = o
    if c:
        p3 = reg(c['fg3m'], c['fg3a'], 0.33, 60)
        p2 = reg(c['fg2m'], c['fg2a'], 0.50, 60)
        pft = reg(c['ftm'], c['fta'], 0.74, 40)
        rate3 = c['fg3a_per_g'] / max(1, c['fga_per_g'])
        three = 40 + (p3 - 0.30) * 340 + min(20, c['fg3a_per_g'] * 2.0) - (14 if c['fg3a_per_g'] < 0.6 else 6 if c['fg3a_per_g'] < 1.5 else 0)
        mid = 55 + (pft - 0.74) * 120 + (p2 - 0.50) * 120 + (o - 74) * 0.5
        inside = 52 + (p2 - 0.50) * 180 + c['fta_per_g'] * 2.0 + big * 4 + (o - 74) * 0.5
        ft = 35 + (pft - 0.55) * 160
        passing = 42 + c['ast_pct'] * 1.35 + (o - 74) * 0.3
        handle = 45 + c['ast_pct'] * 0.8 + c['usg_pct'] * 0.7 - big * 6 - max(0, c['tov_pct'] - 14) * 0.8
        oreb = 35 + c['orb_pct'] * 3.2 + big * 3
        dreb = 35 + c['drb_pct'] * 1.6 + big * 3
        stl = 45 + c['stl_pct'] * 14
        blk = 35 + c['blk_pct'] * 8 + big * 3
        perd = 58 + c['dbpm'] * 4 + c['stl_pct'] * 3 - big * 4 + (o - 74) * 0.3
        intd = 50 + c['dbpm'] * 4 + c['blk_pct'] * 4 + big * 6 + (o - 74) * 0.3
        iq = 55 + c['ws_per_48'] * 120 + (o - 74) * 0.6 - max(0, c['tov_pct'] - 13) * 0.6
        stam = 50 + c['mp_per_g'] * 1.25
        usage = c['usg_pct']
        tend3 = rate3
        ftr = c['fta_per_g'] / max(1, c['fga_per_g'])
        r['ftr_raw'] = ftr
    else:
        guard = h < 78
        three = 55 + random.uniform(-10, 10) - big * 6
        mid = 56 + random.uniform(-8, 8)
        inside = 58 + big * 6 + random.uniform(-6, 6)
        ft = 70 + random.uniform(-12, 10) - big * 4
        passing = 55 - big * 7 + random.uniform(-6, 6)
        handle = 58 - big * 8 + random.uniform(-6, 6)
        oreb = 45 + big * 10
        dreb = 50 + big * 10
        stl = 55 + random.uniform(-8, 8)
        blk = 45 + big * 12
        perd = 56 - big * 3 + random.uniform(-6, 6)
        intd = 52 + big * 8 + random.uniform(-5, 5)
        iq = 52 + random.uniform(-6, 6)
        stam = 70 + random.uniform(-8, 8)
        usage = 17 + random.uniform(-3, 3)
        tend3 = 0.38 - big * 0.12
        ftr = 0.25
    age = r['age']
    ath = 70 + (r['ftr_raw'] if 'ftr_raw' in r else 0.25) * 25 - max(0, age - 28) * 2.0 + min(0, age - 22) * -0.5 + random.uniform(-6, 6) + (o - 74) * 0.25
    pot_bonus = max(0, 24 - age) * 3.0 + (2 if age <= 25 else 0)
    r['attrs'] = {
        'ins': clamp(inside), 'mid': clamp(mid), 'tp': clamp(three), 'ft': clamp(ft),
        'pas': clamp(passing), 'hnd': clamp(handle), 'orb': clamp(oreb), 'drb': clamp(dreb),
        'stl': clamp(stl), 'blk': clamp(blk), 'pd': clamp(perd), 'id': clamp(intd),
        'ath': clamp(ath), 'iq': clamp(iq), 'sta': clamp(stam, 40, 99),
    }
    r['usg'] = round(max(9, min(38, usage)), 1)
    r['t3'] = round(max(0.0, min(0.85, tend3)), 3)
    r['ftr'] = round(max(0.05, min(0.7, ftr)), 3)
    r['ovr'] = int(round(o))
    r['pot'] = int(round(min(99, o + pot_bonus * random.uniform(0.6, 1.25))))

# ---------- assemble ----------
out_players = []
for n, r in enumerate(recs):
    a = r['p']['a']
    bid = r['p']['bid']
    con = a.get('contract') or {}
    sal = con.get('salary')
    yrs = con.get('yearsRemaining')
    if bid and bid in contracts and (not sal):
        sal = contracts[bid][0]
        yrs = len(contracts[bid])
    if not sal:
        for cc in a.get('contracts', []):
            if cc.get('season', {}).get('year') == 2027:
                sal = cc['salary']
    if not sal:
        o = r['ovr']
        sal = int(max(1.27e6, min(45e6, (o - 66) ** 2 * 260000 + 1.27e6)))
        if a.get('experience', {}).get('years', 0) == 0 and r['age'] <= 21:
            sal = int(max(2.0e6, (r['pot'] - 60) * 350000))
    if not yrs:
        # no contract length published: rookies get a scale deal, others 1-3 years
        yrs = 4 if (a.get('experience', {}).get('years', 0) == 0 and r['age'] <= 22) else random.choice([1, 2, 2, 3])
    yrs = int(yrs)
    yrs = max(1, min(5, yrs))
    inj = None
    if a.get('injuries'):
        st = a['injuries'][0].get('status')
        if st == 'Out':
            inj = {'type': (a['injuries'][0].get('details') or {}).get('type') or 'Injury', 'games': random.randint(4, 22)}
        elif st == 'Day-To-Day':
            inj = {'type': (a['injuries'][0].get('details') or {}).get('type') or 'Knock', 'games': random.randint(1, 3)}
    c = r['c']
    stats = None
    for yr in ('2026', '2027'):
        d = season_line(bid, yr)
        if d:
            stats = stats or {}
            stats[yr] = {k: f(d, kk) for k, kk in [('g', 'games'), ('mp', 'mp_per_g'), ('pts', 'pts_per_g'), ('reb', 'trb_per_g'),
                                                     ('ast', 'ast_per_g'), ('stl', 'stl_per_g'), ('blk', 'blk_per_g'),
                                                     ('fg', 'fg_pct'), ('tp', 'fg3_pct'), ('ftp', 'ft_pct'), ('per', 'per'), ('bpm', 'bpm')]}
    out_players.append({
        'id': n + 1, 'espn': int(a['id']), 'name': a['displayName'], 'first': a.get('firstName', ''), 'last': a.get('lastName', ''),
        'tid': r['p']['tid'], 'pos': r['pos'], 'age': r['age'], 'hgt': r['hgt'], 'wgt': int(r['wgt']),
        'jersey': a.get('jersey', ''), 'exp': a.get('experience', {}).get('years', 0),
        'college': (a.get('college') or {}).get('name', '') or (a.get('birthPlace') or {}).get('country', ''),
        'ovr': r['ovr'], 'pot': max(r['ovr'], r['pot']), 'a': r['attrs'], 'usg': r['usg'], 't3': r['t3'], 'ftr': r['ftr'],
        'sal': int(sal), 'yrs': yrs, 'inj': inj, 'real': stats,
    })

js = 'window.NBA_DATA = ' + json.dumps({'season': 2027, 'seasonLabel': '2026-27', 'teams': teams, 'players': out_players}, separators=(',', ':')) + ';\n'
open(OUT, 'w').write(js)
print('wrote', OUT, len(js), file=sys.stderr)
top = sorted(out_players, key=lambda p: -p['ovr'])[:25]
for p in top:
    print(p['ovr'], p['name'], teams[p['tid']]['abbr'], p['pos'], p['age'], p['sal'], file=sys.stderr)
print('unmatched sample', unmatched[:40], file=sys.stderr)
