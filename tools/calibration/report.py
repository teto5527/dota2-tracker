"""Build SQLite snapshots and a review queue from the production evaluator."""
import argparse
from collections import Counter
import datetime as dt
import csv
import sqlite3
import statistics as stats
import subprocess
from collect import BASE, CACHE, read, save
from stratify import QUOTAS, freeze_sample, band
from pathlib import Path

GOLDEN = {9158433684,9157081621,9156961399,9153367662,9147270603,9151153252}


def records(db, model):
    pool=read(BASE / 'pool.json')
    db.executescript("""
    CREATE TABLE IF NOT EXISTS ratings(
        model TEXT, source TEXT, id INTEGER, cohort TEXT, rank INTEGER, duration INTEGER,
        slot INTEGER, hero INTEGER, role INTEGER, won INTEGER, score REAL, mvp INTEGER,
        loser_mvp INTEGER, pressure INTEGER, provisional INTEGER, low INTEGER, limited INTEGER,
        kills INTEGER, deaths INTEGER, assists INTEGER, tempo REAL, hash TEXT,
        PRIMARY KEY(model,source,id,slot));
    """)
    db.execute('DELETE FROM ratings WHERE model=?',(model,))
    for file in sorted((BASE/'ratings'/model).glob('*.json')):
        m=read(file)
        cohort,rank=pool.get(str(m['id']),['reference',None])
        for p in m['players']:
            db.execute('INSERT INTO ratings VALUES ('+','.join(['?']*22)+')',
                (model,m['source'],m['id'],cohort,rank,m['duration'],p['slot'],p['hero'],
                 p['role'],p['won'],p['score'],p['mvp'],p['loserMvp'],p['pressure'],
                 p['provisional'],p['low'],p['limited'],p['k'],p['d'],p['a'],p['tempo'],m['hash']))
    db.commit()


def summary(rows):
    assert rows and len(rows)%10==0
    for role in range(1,6):
        group=[r for r in rows if r['role']==role]
        scores=[r['score'] for r in group]
        yield [role,len(scores),round(stats.mean(scores),3),stats.median(scores),
               sum(x>=8 for x in scores),sum(x>=9 for x in scores),sum(x<=3 for x in scores),
               *[sum(r[k] for r in group) for k in ('mvp','loser_mvp','pressure','provisional','low','limited')],
               *[round(stats.mean(r['score'] for r in group if r['won']==w),3) for w in (1,0)]]


def write(file,header,rows):
    with file.open('w',newline='',encoding='utf-8-sig') as f:
        out=csv.writer(f)
        out.writerow(header)
        out.writerows(rows)


def cap_appearances(known,limit):
    counts=Counter()
    retained=set()
    for mid in sorted(known,reverse=True):
        if any(counts[uid]>=limit for uid in known[mid]):
            continue
        retained.add(mid)
        counts.update(known[mid])
    return retained


def report(db,model,target,stratified=False,initial_cache=None):
    db.row_factory=sqlite3.Row
    out=BASE/('stratified' if stratified else 'reports')/model
    out.mkdir(parents=True,exist_ok=True)
    rows=db.execute("""SELECT * FROM ratings WHERE model=? AND source='opendota' AND cohort!='reference'
        ORDER BY CASE cohort WHEN 'personal' THEN 0 ELSE 1 END,id DESC,slot LIMIT ?""",(model,-1 if stratified else target*10)).fetchall()
    if stratified:
        pool=read(BASE/'pool.json')
        valid={str(r['id']) for r in rows}
        cached=initial_cache or set()
        excluded=sorted((cached & pool.keys())-valid)
        save(BASE/'excluded.json',excluded)
        groups=freeze_sample(pool,{str(r['id']):r['hash'] for r in rows},BASE/'frozen-500.json')
        selected={int(mid) for group in groups.values() for mid in group}
        rows=[r for r in rows if r['id'] in selected]
        print('Rank bands', {k:len(groups[k]) for k in QUOTAS}, 'excluded',len(excluded))
        strata=[]
        for k,group in groups.items():
            ids={int(mid) for mid in group}
            if ids:
                strata.extend([[k,*line] for line in summary([r for r in rows if r['id'] in ids])])
    if not rows:
        raise SystemExit('No eligible ratings')
    print('Matches',len(rows)//10,'personal',sum(r['cohort']=='personal' for r in rows)//10)
    header='role n mean median ge8 ge9 le3 MVP losingMVP pressure provisional lowPosition limited wonMean lostMean'.split()
    if stratified:
        write(out/'bands.csv',['band',*header],strata)
    data=list(summary(rows))
    print(*header)
    for row in data:
        print(*row)
    write(out/'positions.csv',header,data)
    ids=list(dict.fromkeys(r['id'] for r in rows))
    years={}
    known={}
    ranks={r['id']:band(r['rank']) for r in rows}
    manifest=[]
    for mid in ids:
        raw=read(CACHE/f'{mid}.json')
        year=dt.datetime.fromtimestamp(raw['start_time'],dt.timezone.utc).year
        years[mid]=year
        manifest.append([mid,year,raw['duration'],mid in GOLDEN,ranks[mid]])
        known[mid]={p['account_id'] for p in raw['players']
                    if p.get('account_id') not in (None,0,4294967295)}
    # A player-heavy sample can bias role comparisons. Retain whole matches
    # and limit appearances in a second, deterministic sensitivity check.
    retained=cap_appearances(known,10)
    subset=[r for r in rows if r['id'] in retained]
    print('Appearance-capped sample',len(retained))
    if subset:
        write(out/'sensitivity.csv',header,summary(subset))
    concentration=[]
    for k in QUOTAS:
        matches=[mid for mid in ids if ranks[mid]==k]
        counts=Counter(uid for mid in matches for uid in known[mid])
        concentration.append([k,len(matches),len(counts),max(counts.values(),default=0),
                              sum(mid in retained for mid in matches)])
    write(out/'concentration.csv',['band','matches','distinct_public_ids','max_appearances','retained'],concentration)
    audits=[]
    contributions=[]
    fields="fightParticipation fightCount fightOutput control rawFarm farmRelief laneResult healing dewards stuns playUnits".split()
    for mid in ids:
        match=read(BASE/'ratings'/model/f'opendota-{mid}.json')
        for p in match['players']:
            evidence=p['contribution']
            if p['score']>=8 or evidence.get('farmRelief',0)>0:
                contributions.append([mid,p['slot'],p['role'],p['score'],p['won'],
                                      *(evidence.get(k) for k in fields)])
        candidates=match['audit']
        reason=('no_candidate' if not candidates else 'below_threshold' if candidates[0][1]<70
                else 'close' if len(candidates)>1 and candidates[0][1]-candidates[1][1]<8 else 'selected')
        assert (reason=='selected')==any(p['pressure'] for p in match['players'])
        audits.append([mid,reason,len(candidates),*(candidates[0] if candidates else [None,None])])
    write(out/'contributions.csv',['id','slot','role','score','won',*fields],contributions)
    write(out/'pressure.csv',['id','reason','count','top_role','top_score'],audits)
    print('Pressure',Counter(row[1] for row in audits))
    write(out/'sample.csv',['id','year','duration','reference','band'],manifest)
    print('Years', {y:list(years.values()).count(y) for y in sorted(set(years.values()))})
    recent=[r for r in rows if years[r['id']]==max(years.values())]
    write(out/'recent.csv',header,summary(recent))
    write(out/'players.csv',rows[0].keys(),rows)
    other={(r['id'],r['hero'],r['source']):r for r in db.execute(
        "SELECT * FROM ratings WHERE model=? AND source!='opendota'",(model,))}
    pairs=[]
    review=[]
    for r in rows:
        key=[r['id'],r['hero'],r['role'],r['score']]
        for reason,flag in [('high',r['score']>=9),('low',r['score']<=3),
            ('winning-pressure',r['won'] and r['pressure']),('golden',r['id'] in GOLDEN)]:
            if flag:
                review.append(key+[reason])
        for source in ['replay','stratz']:
            alt=other.get((r['id'],r['hero'],source))
            if alt is None or alt['won']!=r['won']:continue
            diff=round(alt['score']-r['score'],1)
            pairs.append(key+[source,alt['role'],alt['score'],diff])
            if abs(diff)>1.5:
                review.append(key+[source+'-gap'])
    keys=['match','hero','role','score']
    write(out/'review.csv',keys+['reason'],review)
    write(out/'pairs.csv',keys+['source','other_role','other_score','difference'],pairs)
    if pairs:
        print('Paired players',len(pairs),'mean absolute difference',round(stats.mean(abs(p[-1]) for p in pairs),3),
              'gaps >1.5',sum(abs(p[-1])>1.5 for p in pairs),'role disagreement',sum(p[2]!=p[5] for p in pairs))
    print('Model',model)
    top={}
    for r in rows:
        top[r['id']]=max(top.get(r['id'],0),r['score'])
    print('Top overall by role (including ties)',[sum(r['score']==top[r['id']] for r in rows if r['role']==role) for role in range(1,6)])
    return len(rows)//10


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--node',default='node')
    parser.add_argument('--target',type=int,default=100)
    parser.add_argument('--stratified', action='store_true')
    args=parser.parse_args()
    if args.stratified:
        args.target=sum(QUOTAS.values())
    initial_cache={f.stem for f in CACHE.glob("*.json")}
    model=subprocess.check_output([args.node,str(Path(__file__).with_name('evaluate.js'))],text=True).strip()
    with sqlite3.connect(BASE/'matches.sqlite') as db:
        records(db,model)
        n=report(db,model,args.target,args.stratified,initial_cache)
    raise SystemExit(int(n<args.target))
