# R23 · Rating calibration

Run from the repository root with Python 3.10+ and Node 22+. No Python dependencies are required.

```sh
python -B tools/calibration/collect.py --account 140621564 --pages 7 --peers 3 --target 105
python -B tools/calibration/offline.py "path/to/replays"
python -B tools/calibration/report.py --target 100
python -B tools/calibration/test_calibration.py
```

The replay step is optional. Each replay must be named <match_id>.dem. The parser runs in a separate process per match. Only IDs with an OpenDota file are selected. STRATZ comparisons accept existing raw match objects under data/calibration/stratz/<match_id>.json. No STRATZ requests are made.

## Sampling and reproducibility

### Pressure coverage check

Run these commands after freezing the 500-match cohort. The first command saves the holdout plan before requesting match details. Re-running it resumes the same IDs.

```sh
python -B tools/calibration/holdout.py
node tools/calibration/pressure-coverage.js
node tools/calibration/pressure-coverage.js --holdout
node tools/calibration/pressure-coverage.js --extra
```

The 100-match holdout uses the newest unused public IDs available in each of the five rank bands, with quotas of 10, 20, 30, 20 and 20. The local history pool can contain older matches and repeated players. Disjoint match IDs do not guarantee independent players. Keep the local plan and input files unchanged. The extra report excludes both fixed cohorts.

Confirmed calls alone count towards the 20% target. A short or sub-target fixed cohort exits nonzero. Inspect counts and exclusions before interpreting the percentage. Positions include provisional calls. A complete death timeline requires all ten death logs to match the recorded death counts. Two-phase coverage counts individual players with at least two rated phases. These reports measure label frequency, not accuracy. After using holdout findings to change a scoring rule, use fresh IDs for the next independent check.

- The local cache under data/calibration is ignored by Git. It can contain names, account IDs, chat and other public match fields. Do not publish this directory.
- Histories are cached in 500-row pages. The default sample is parsed Ranked All Pick, at least 20 minutes, with no leave flag for the account used to discover it. This does not certify that nobody else left. Optional peers are publicly identified participants from the account's matches, not random players.
- The collector queues at most five requests and spaces starts by 1.35 seconds. Redirects are disabled. HTTP 429 pauses the queue. A short batch exits nonzero and can be resumed. Use --batch to limit new detail downloads per invocation. The collection target counts cached candidates before rating validation.
- The evaluator uses the production adapters, role detection, team MVP and pressure logic. It requires ten distinct heroes, both sides assigned positions 1–5, ten-minute gold and XP samples and ten finite scores. It logs excluded IDs. A limited rating is still eligible. Missing values are never interpreted as actual zero scores.
- The report selects personal matches before peer matches, newest ID first within each group. The report target counts unique eligible OpenDota IDs. The model identifier includes VERSION, rating version and a digest of the production JavaScript and hero metadata. SQLite preserves separate model snapshots. Keep the input cache and sample.csv unchanged when comparing versions.
- Local reports include sample.csv, players.csv, positions.csv, recent.csv (latest UTC year), pairs.csv and review.csv. Pairs match by ID and hero, check winning side, and retain role disagreements. Pressure is the app's full-match candidate including provisional labels. Winners and losers are ranked separately. Ties have no team MVP. Golden cases are review anchors, not independent holdout data.
- Rebuild the local replay cache when changing the replay worker. New raw inputs replace the corresponding rating cache when their hash changes.

## First baseline · 1.69.0-r22-67f7fbaf40de

Production commit 4345bb5. No rating parameters changed. 100 matches, 98 personal and 2 peers. The sample spans 2016–2026. Of 100 average rank records, 17 are missing, 27 in tier 4, 52 in tier 5 and 4 in tier 6. This convenience sample cannot estimate population rates.

| Position | Mean | Median | ≥8 | ≤3 | Winning MVP | Losing MVP | Pressure | Win mean | Loss mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 5.381 | 5.6 | 9 | 14 | 22 | 3 | 0 | 6.584 | 4.179 |
| 2 | 5.558 | 5.6 | 4 | 7 | 21 | 7 | 6 | 6.581 | 4.534 |
| 3 | 5.811 | 5.85 | 4 | 2 | 15 | 11 | 2 | 6.460 | 5.163 |
| 4 | 5.770 | 5.8 | 11 | 4 | 11 | 34 | 0 | 6.043 | 5.497 |
| 5 | 6.258 | 6.3 | 12 | 0 | 21 | 43 | 0 | 6.584 | 5.931 |

Each position has 200 observations. 90 winning and 98 losing MVP awards were assigned. Two of eight pressure candidates were provisional. No score reached 9.0. 721 scores had limited evidence. In 62 matches from 2026, supports received 43 losing MVP awards. Inspect role-specific sensitivity to losing, pressure eligibility and data coverage before changing weights.

Five paired replays yielded 50 player comparisons. Mean absolute difference was 0.378/10. All four differences above 1.5 occurred on supports, with no position disagreements. This small comparison supports targeted review only.

## R23.4 stratified audit

From the repository root, use public history seeds across rank ranges. For example, run the following for Legend and Ancient and repeat discovery for the other ranges (10-29, 30-49, 70-79, 80-85). Vary --before or expand another history page when a band runs out of candidates.

```sh
python tools/calibration/discover.py 50 69
python tools/calibration/expand.py 5 --page 1
python tools/calibration/stratify.py --batch 10
python tools/calibration/report.py --stratified
```

Repeat collection in batches until the quotas fill. Rerun after replacing any exclusions. The first complete report locks the local sample and source hashes in data/calibration/frozen-500.json. For subsequent model comparisons run only the report command with the same cache. A fresh public crawl will yield different matches. Keep account histories, the manifest and detailed CSVs local.

The 1.69.0-r22-67f7fbaf40de baseline covers 500 parsed ranked All Pick games of at least 20 minutes. Average rank bands 1-2, 3-4, 5-6, 7 and 8 contribute 50, 100, 150, 100 and 100 games respectively.

| Position | Mean | Winning mean | Losing mean | 8+ | Losing MVP | Responsibility |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 5.394 | 6.704 | 4.085 | 56 | 14 | 1 |
| 2 | 5.584 | 6.549 | 4.619 | 27 | 35 | 27 |
| 3 | 5.707 | 6.291 | 5.123 | 18 | 72 | 3 |
| 4 | 5.874 | 6.158 | 5.591 | 65 | 169 | 0 |
| 5 | 6.129 | 6.453 | 5.804 | 41 | 194 | 0 |

Supports received 363 of 484 losing MVP awards (75%). The share was 273/363 for the 376 games in 2026 and 137/182 when limiting each known account to ten appearances across 191 retained games. Anonymous players cannot be capped. One account appeared in 98 of 100 Immortal matches and only two games in that band survived the cap. Avoid rank-specific conclusions.

Review candidate eligibility first. In 454 games the selector received no candidates, 15 fell below threshold and 31 produced a selection including provisional flags. Inspect evidence coverage and role conditions before adjusting thresholds. Award shares alone cannot establish individual misratings.

## R23.8 paired audit

Run `node tools/calibration/compare.js` after the stratified report, with the
original R22 ratings cache, frozen manifest and replay inputs present. Run
`node --test tools/calibration/compare.test.js` for the pairing checks.
The local comparison.csv pairs by source, input hash, match, slot, hero and
position. Blank fields indicate absent evidence. The third score disables
sustainedControl in the offline VM only. Stuns can still contribute to utility.
This comparison includes changes in path selection, output weights and phase
mixing. It does not isolate the value of each second of control.

In the 500-match sample, the R22 to R25 counts of position four scores at
least 8 were 65 and 60. All 60 fell below 8 in the ablation (median drop 2.2).
Across 1,000 position four records, 84 increased when the path was disabled.
Check weight transitions before changing thresholds. Across six replays,
only one of ten key control records identified an initiator. The remaining
nine cannot establish whether the player initiated or followed up.

## R24 step 1 - human review benchmark

Run from the repository root with Node 18 or newer.

```sh
node tools/calibration/benchmark.js
node tools/calibration/benchmark.js --json
node --test tools/calibration/benchmark.test.js
```

The CLI reads four checked-in fixtures for three matches. The two inputs for
9158433684 are OpenDota and a prepared canonical replay. They describe one
match and are evaluated separately. The unranked 9157081621 fixture is valid
here even though the ranked 500-match calibration cohort excludes it.

The legacy and baseline columns use frozen v1.51.0 and v1.70.0 code on the
same fixture bytes. These are offline reproductions. For example, a newer
canonical replay can include fields unavailable at the original release.
The current column uses working tree sources. The JSON report lists all ten
players per input, with current phases in 0-10, 10-20, 20-35, 35+ order.
Null indicates missing data. Internal snapshot rows store hero, slot, role,
overall and four phases on the 0-100 scale. Snapshot files include SHA-256
hashes of LF-normalized inputs. To verify a historical snapshot with full
Git history, call snapshot(version) from benchmark.js using the pinned refs.

These provisional comparisons encode review priorities, not ground truth.
Team top two (including ties) is a proxy for a strong support performance.
A higher Viper score cannot verify individual Oracle saves. Those require
event-level review. No match IDs or hero-specific rules enter production.

An open comparison already failed in v1.70.0. An improvement resolves one.
A regression breaks a previously passing v1.70.0 comparison and sets a
nonzero exit code. Changes to the input or assigned roles require review.
Keep the original baselines fixed. On the initial run, 11 of 15 comparisons
passed. Luna trailed or tied Spectre overall in both inputs. Viper trailed
Alchemist and Oracle. Review the raw score changes alongside these checks.

## R24 step 2 - early advantage, resource use and closing exchanges

The full-game score can now reflect an early direct kill followed by a
sustained team gold swing and pressure on other opponents. The adjustment
is capped at 0.7/10. Team gold swings are supporting evidence, not proof
that one player caused the whole change. The carry farm discount requires
a prior lead among the other four players, weak fight conversion and weak
objective output. A late carry exchange needs repeated deaths, a directly
linked kill, survival and a subsequent swing. Phase scores stay unchanged.

All 15 review checks passed on this iteration. benchmark.test.js protects
the newly met expectations as well as the original passing comparisons.
The CLI retains its original v1.70.0 comparison so earlier gaps remain
visible as improvements. These cases guided development and do not provide
an independent estimate of accuracy.

For a patch check, put a JSON array of unique cached match IDs in
`data/calibration/current-ids.json` and run
`node tools/calibration/pressure-coverage.js --patch 61` with the desired
OpenDota patch ID. Report sample origin and excluded matches alongside coverage.
The 20% target is a diagnostic only. Never force a candidate in an individual game.
