"""Rank strata use OpenDota's match average, never an individual's current medal."""
from collections import defaultdict
import argparse
import concurrent.futures
from collect import BASE, CACHE, read, save, eligible, download

QUOTAS = {1:50, 3:100, 5:150, 7:100, 8:100}


def band(rank):
    tier = rank // 10 if isinstance(rank, int) else 0
    return {1:1, 2:1, 3:3, 4:3, 5:5, 6:5, 7:7, 8:8}.get(tier)


def candidates():
    pool=read(BASE/'pool.json')
    for path in sorted(BASE.glob('history-*-*.json')):
        for m in read(path):
            if eligible(m) and type(m.get('match_id')) is int:
                pool.setdefault(str(m['match_id']), ['public',m.get('average_rank')])
    return pool


def select(pool, available):
    groups=defaultdict(list)
    for mid in sorted(pool,key=int,reverse=True):
        group=band(pool[mid][1])
        if group and mid in available and len(groups[group])<QUOTAS[group]:
            groups[group].append(mid)
    return groups


def freeze_sample(pool, hashes, path):
    """Pin the first complete cohort across recalibrations, ignoring later downloads."""
    if path.exists():
        frozen=read(path)
        for mid,(group,digest) in frozen.items():
            if mid not in hashes or hashes[mid]!=digest or band(pool[mid][1])!=group:
                raise ValueError(f'Frozen match changed or missing: {mid}')
        groups=select(pool,set(frozen))
        if any(len(groups[k])!=quota for k,quota in QUOTAS.items()):
            raise ValueError('Invalid frozen cohort')
        return groups
    groups=select(pool,hashes)
    if all(len(groups[k])==quota for k,quota in QUOTAS.items()):
        save(path,{mid:[k,hashes[mid]] for k,ids in groups.items() for mid in ids})
    return groups


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--batch',type=int,default=10)
    args=parser.parse_args()
    pool=candidates()
    save(BASE/'pool.json',pool)
    cached={f.stem for f in CACHE.glob('*.json')}
    rejected=BASE/'excluded.json'
    excluded=set(read(rejected)) if rejected.exists() else set()
    groups=select(pool,cached-excluded)
    needed={k:v-len(groups[k]) for k,v in QUOTAS.items()}
    todo=[]
    for mid in sorted(pool,key=int,reverse=True):
        k=band(pool[mid][1])
        if mid not in cached and mid not in excluded and needed.get(k,0)>0:
            todo.append(int(mid))
            needed[k]-=1
    print('Selected',sum(map(len,groups.values())), 'remaining candidates',len(todo),'unfilled quotas',needed,flush=True)
    if args.batch>0:
        with concurrent.futures.ThreadPoolExecutor(5) as workers:
            print('Added',sum(workers.map(download,todo[:args.batch])),flush=True)


if __name__=='__main__':
    main()
