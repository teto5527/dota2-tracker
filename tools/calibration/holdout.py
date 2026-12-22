"""Preselect unseen match IDs once, then resume downloads without substitutions."""
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
from collect import BASE, CACHE, STOP, download, read, save
from stratify import QUOTAS, band, candidates

TARGETS = {group: n // 5 for group, n in QUOTAS.items()}


def select_ids(pool, used):
    groups = {group: [] for group in TARGETS}
    for mid in sorted(pool, key=int, reverse=True):
        source, rank = pool[mid]
        group = band(rank)
        if source == 'public' and mid not in used and group in groups:
            groups[group].append(mid)
    for group, target in TARGETS.items():
        if len(groups[group]) < target:
            raise ValueError(f'Not enough unseen matches for band {group}')
    return {groups[group][i]: group for i in range(max(TARGETS.values()))
            for group, target in TARGETS.items() if i < target}


def main():
    plan = BASE / 'holdout-100.json'
    frozen = read(BASE / 'frozen-500.json')
    if len(frozen) != 500:
        raise ValueError('Incomplete calibration sample')
    used = set(frozen) | {p.stem[5:] for p in BASE.glob('seed-*.json')}
    used.update(p.stem.split('-')[0] for p in (BASE.parents[1] / 'tests/fixtures').glob('*.json'))
    used.update(p.stem for folder in ['replay', 'stratz'] for p in (BASE / folder).glob('*.json'))
    if not plan.exists():
        used.update(p.stem for p in CACHE.glob('*.json'))
        used.update(read(BASE / 'excluded.json') if (BASE / 'excluded.json').exists() else [])
        save(plan, select_ids(candidates(), used))
    ids = read(plan)
    if used.intersection(ids) or Counter(ids.values()) != TARGETS or not all(k.isdecimal() for k in ids):
        raise ValueError('Overlapping or malformed holdout')
    CACHE.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as workers:
        results = list(workers.map(download, map(int, ids)))
    print(f'Cached {sum(results)} of {len(ids)} planned matches')
    return int(STOP.is_set() or not all(results))


if __name__ == '__main__':
    raise SystemExit(main())
