"""Expand from a seeded tier without selecting by player scores or outcomes."""
import argparse
import concurrent.futures
from collections import Counter
from collect import BASE, CACHE, read, fetch, save
from stratify import candidates, band, QUOTAS


def sources(group):
    pool=candidates()
    # One participant at a time per match so that one lobby cannot fill a batch.
    buckets=[]
    for mid in sorted(pool,key=int,reverse=True):
        if band(pool[mid][1])!=group or not (CACHE/f'{mid}.json').exists():
            continue
        ids=[]
        for p in read(CACHE/f'{mid}.json')['players']:
            uid=p.get('account_id')
            if type(uid) is not int or not 0<uid<4294967295:
                continue
            if not (BASE/f'history-{uid}-0.json').exists():
                ids.append(uid)
        buckets.append(ids)
    return list(dict.fromkeys(uid for i in range(10) for row in buckets for uid in row[i:i+1]))


def add(job):
    uid,i=job
    path=BASE/f'history-{uid}-{i}.json'
    if not path.exists():
        save(path,fetch(f'players/{uid}/matches?limit=500&offset={500*i}'))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('band',type=int,choices=QUOTAS)
    parser.add_argument('--batch',type=int,default=10)
    parser.add_argument('--page',type=int,default=0)
    args=parser.parse_args()
    if args.page:
        ids=[]
        for f in sorted(BASE.glob('history-*-0.json')):
            rows=read(f)
            if len(rows)==500 and sum(band(m.get('average_rank'))==args.band for m in rows)>=100:
                uid=int(f.stem.split('-')[1])
                if not (BASE/f'history-{uid}-{args.page}.json').exists():
                    ids.append(uid)
    else:
        ids=sources(args.band)
    with concurrent.futures.ThreadPoolExecutor(5) as workers:
        list(workers.map(add,[(uid,args.page) for uid in ids[:args.batch]]))
    print(Counter(band(v[1]) for v in candidates().values()))


if __name__=='__main__':
    main()
