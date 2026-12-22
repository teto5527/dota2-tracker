"""Reserve unseen public matches before fetching any outcomes."""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from collect import BASE, CACHE, read, save, download
from stratify import QUOTAS, band, candidates

TARGETS = {k: n // 5 for k, n in QUOTAS.items()}


def select_ids(pool, used):
    groups = defaultdict(list)
    for mid in sorted(pool, key=int, reverse=True):
        source, rank = pool[mid]
        group = band(rank)
        if source == 'public' and mid not in used and group in TARGETS:
            groups[group].append(mid)
    if any(len(groups[k]) < n for k, n in TARGETS.items()):
        raise ValueError('Expand the public pool before reserving the holdout')
    return {groups[k][i]: k for i in range(max(TARGETS.values()))
            for k, n in TARGETS.items() if i < n}


def main():
    path = BASE / 'holdout-100.json'
    used = set(read(BASE / 'frozen-500.json'))
    used.update(p.stem.split('-')[0] for p in (BASE.parents[1] / 'tests/fixtures').glob('*.json'))
    if not path.exists():
        plan = select_ids(candidates(), used | {p.stem for p in CACHE.glob('*.json')})
        save(path, plan)
    plan = read(path)
    if used.intersection(plan) or Counter(plan.values()) != TARGETS:
        raise ValueError('Invalid holdout')
    with ThreadPoolExecutor(4) as executor:
        if sum(executor.map(download, map(int, plan))) != len(plan):
            raise SystemExit('Incomplete holdout. Resume with the same manifest.')


if __name__ == '__main__':
    main()
