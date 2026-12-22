"""Local, resumable OpenDota sampler. No credentials or third-party redirects."""
import argparse
import concurrent.futures
import json
from pathlib import Path
import threading
import time
from urllib import request, error

BASE = Path(__file__).resolve().parents[2] / 'data/calibration'
CACHE = BASE / 'opendota'
LOCK = threading.Lock()
NEXT = 0
STOP = threading.Event()


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def save(path, data):
    tmp = path.with_suffix('.part')
    tmp.write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')
    tmp.replace(path)


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(path):
    global NEXT
    for attempt in range(3):
        with LOCK:
            time.sleep(max(0, NEXT - time.monotonic()))
            if STOP.is_set():
                raise RuntimeError('Stopped on access error')
            NEXT = time.monotonic() + 1.35
        req = request.Request('https://api.opendota.com/api/' + path,
                              headers={'User-Agent': 'Dota2Tracker/1.69'})
        try:
            with request.build_opener(NoRedirect).open(req, timeout=25) as response:
                return json.load(response)
        except error.HTTPError as exc:
            if exc.code in (401, 403):
                STOP.set()
                raise
            if exc.code == 429:
                with LOCK:
                    NEXT = time.monotonic() + max(65, int(exc.headers.get('Retry-After', 65)))
            elif exc.code < 500:
                raise
        except (OSError, ValueError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)
    raise RuntimeError('Retry limit reached')


def eligible(m):
    return (m.get('game_mode') == 22 and m.get('lobby_type') == 7 and
            m.get('duration', 0) >= 1200 and bool(m.get('version')) and not m.get('leaver_status'))


def download(mid):
    path = CACHE / f'{mid}.json'
    try:
        m = read(path) if path.exists() else fetch(f'matches/{mid}')
        if m.get('match_id') != mid or len(m.get('players', [])) != 10 or not eligible(m):
            return False
        if not path.exists():
            save(path, m)
        return True
    except (OSError, ValueError, RuntimeError) as exc:
        print(mid, str(exc)[:100], flush=True)
        return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--account', type=int, default=140621564)
    parser.add_argument('--pages', type=int, default=7)
    parser.add_argument('--target', type=int, default=100)
    parser.add_argument('--peers', type=int, default=0, help='additional public player histories')
    parser.add_argument('--batch', type=int, default=100)
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    pool = {}
    def history(account, page, cohort):
        path = BASE / f'history-{account}-{page}.json'
        if not path.exists():
            save(path, fetch(f'players/{account}/matches?limit=500&offset={page*500}'))
        rows = read(path)
        for row in rows:
            if eligible(row) and type(row.get("match_id")) is int:
                pool.setdefault(row['match_id'], [cohort, row.get('average_rank')])
        return len(rows)

    for page in range(args.pages):
        if history(args.account, page, 'personal') < 500:
            break
    if args.peers:
        # Seed a fresh cache before looking up publicly identified peers.
        if not any((CACHE / f'{mid}.json').exists() for mid in pool):
            for mid in pool:
                if download(mid):
                    break
        peers = []
        for mid in list(pool):
            path = CACHE / f'{mid}.json'
            if not path.exists():
                continue
            for p in read(path)['players']:
                account = p.get('account_id')
                if type(account) is int and account>0 and account not in (args.account, 4294967295) and account not in peers:
                    peers.append(account)
            if len(peers) >= args.peers:
                break
        for account in peers[:args.peers]:
            history(account, 0, 'peer')
    save(BASE / 'pool.json', pool)
    done = sum(download(mid) for mid in pool if (CACHE / f'{mid}.json').exists())
    todo = [mid for mid in pool if not (CACHE / f'{mid}.json').exists()]
    print('Candidates', len(pool), 'cached', done, flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as workers:
        limit = args.batch
        while done < args.target and todo and limit > 0 and not STOP.is_set():
            n = min(limit, args.target - done, len(todo))
            for ok in workers.map(download, todo[:n]):
                done += int(ok)
            limit -= n
            todo = todo[n:]
            print('Cached', done, flush=True)
    return int(done < args.target)


if __name__ == '__main__':
    raise SystemExit(main())
