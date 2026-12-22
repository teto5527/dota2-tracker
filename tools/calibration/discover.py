"""Seed the rank pool from public match listings and public player histories."""
import argparse
import concurrent.futures
from collect import BASE, fetch, read, save


def public_rows(low, high, before):
    path = BASE / f'public-{low}-{high}-{before}.json'
    if not path.exists():
        save(path,fetch(f'publicMatches?min_rank={low}&max_rank={high}&less_than_match_id={before}'))
    return [m for m in read(path) if m.get('game_mode')==22 and m.get('lobby_type')==7
            and m.get('duration',0)>=1200 and type(m.get('match_id')) is int]


def seed(mid):
    path=BASE/f'seed-{mid}.json'
    if not path.exists():
        save(path,fetch(f'matches/{mid}'))
    return read(path)


def history(account):
    path=BASE/f'history-{account}-0.json'
    if not path.exists():
        save(path,fetch(f'players/{account}/matches?limit=500&offset=0'))
    return len(read(path))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('low',type=int)
    parser.add_argument('high',type=int)
    parser.add_argument('--before',type=int,default=9156000000)
    parser.add_argument('--seeds',type=int,default=3)
    parser.add_argument('--batch',type=int,default=6)
    args=parser.parse_args()
    BASE.mkdir(parents=True,exist_ok=True)
    rows=public_rows(args.low,args.high,args.before)
    with concurrent.futures.ThreadPoolExecutor(5) as workers:
        accounts=[]
        for m in workers.map(seed,[r['match_id'] for r in rows[:args.seeds]]):
            for p in m.get('players',[]):
                uid=p.get('account_id')
                if type(uid) is not int or not 0<uid<4294967295 or uid in accounts:
                    continue
                if not args.low<= (p.get('rank_tier') or 0) <=args.high:
                    continue
                if not (BASE/f'history-{uid}-0.json').exists():
                    accounts.append(uid)
        results=list(workers.map(history,accounts[:args.batch]))
    print('Histories checked',len(results),'nonempty',sum(n>0 for n in results))


if __name__=='__main__':
    main()
