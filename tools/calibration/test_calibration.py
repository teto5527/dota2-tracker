import sqlite3
import unittest
from collect import eligible, BASE
from report import summary, cap_appearances
from stratify import band, select, freeze_sample, QUOTAS
from holdout import select_ids, TARGETS
from collections import Counter
from tempfile import TemporaryDirectory
from pathlib import Path


class Calibration(unittest.TestCase):
    def test_holdout_uses_only_unseen_public_ids_with_exact_quotas(self):
        pool = {str(group*1000+i): ['public', group*10+1]
                for group, n in TARGETS.items() for i in range(n+1)}
        pool['99999'] = ['personal', 75]
        plan = select_ids(pool, {'1010'})
        self.assertEqual(Counter(plan.values()), TARGETS)
        self.assertEqual(len(plan), 100)
        self.assertNotIn('99999', plan)
        self.assertNotIn('1010', plan)
        self.assertEqual(next(iter(plan)), '1009')
        self.assertEqual(list(plan), list(select_ids(dict(reversed(pool.items())), {'1010'})))
        with self.assertRaises(ValueError):
            select_ids(pool, {'1010', '1009'})

    def test_repeat_limit_keeps_complete_matches(self):
        rows={1:{1,2},2:{1,3},3:{2,4},4:set()}
        self.assertEqual(cap_appearances(rows,1),{2,3,4})
        self.assertEqual(cap_appearances(rows,2),set(rows))

    def test_snapshot_does_not_drift(self):
        pool={str(group*1000+i):['public',group*10+1]
              for group,n in QUOTAS.items() for i in range(n)}
        hashes={mid:'checksum' for mid in pool}
        with TemporaryDirectory(dir=Path(__file__).parent) as folder:
            path=Path(folder)/'sample.json'
            freeze_sample(pool,{},path)
            self.assertFalse(path.exists())
            fixed=freeze_sample(pool,hashes,path)
            pool['99999']=['public',24]
            hashes['99999']='new'
            self.assertEqual(fixed,freeze_sample(pool,hashes,path))
            hashes['1000']='changed'
            with self.assertRaises(ValueError):
                freeze_sample(pool,hashes,path)

    def test_strata(self):
        self.assertEqual([band(x) for x in (None,0,10,25,31,44,55,64,75,80,99)],
                         [None,None,1,1,3,3,5,5,7,8,None])
        pool={str(i):['public',22] for i in range(80)}
        pool['81']=['personal',None]
        selected=select(pool,set(pool)-{'79'})
        self.assertEqual(len(selected[1]),50)
        self.assertEqual(selected[1][0],'78')
        self.assertNotIn('81',selected[1])

    def test_selection(self):
        match = dict(lobby_type=7, game_mode=22, duration=1200, version=22)
        self.assertTrue(eligible(match))
        for change in [dict(duration=1199), dict(game_mode=23), dict(version=None),
                       dict(leaver_status=1), dict(lobby_type=0)]:
            self.assertFalse(eligible(match | change))

    def test_ties_are_not_awards(self):
        rows = [dict(role=role, won=win, score=8 if win else 4, low=False, limited=True,
                     provisional=False, mvp=False, loser_mvp=False, pressure=False)
                for role in range(1,6) for win in [0,1]]
        for role in summary(rows):
            self.assertEqual(role[1:8], [2,6,6,1,0,0,0])
            self.assertEqual(role[-2:], [8,4])

    @unittest.skipUnless((BASE/'matches.sqlite').exists(), 'local sample unavailable')
    def test_cached_rosters(self):
        with sqlite3.connect(BASE/'matches.sqlite') as db:
            errors=db.execute("""SELECT id FROM ratings GROUP BY model,source,id
                HAVING count(*)!=10 OR count(distinct hero)!=10 OR sum(won)!=5
                OR sum(mvp)>1 OR sum(loser_mvp)>1 OR sum(pressure)>1
                OR min(score)<0 OR max(score)>10 OR count(score)!=10""").fetchall()
            self.assertEqual(errors,[])


if __name__ == '__main__':
    unittest.main()
