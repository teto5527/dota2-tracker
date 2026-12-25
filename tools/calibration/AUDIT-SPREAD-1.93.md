# Performance spread audit — 1.92.2 to 1.93.0 (R42)

500 distinct OpenDota matches, 5,000 players, same existing frozen-500.json manifest and SHA-256 verified raw files for each run. This is the existing calibration cohort, not a random or representative sample of the player's recent matches. Replay-only evidence is not present in the 500 inputs.

Run from the repository's parent:
```
node audit183/tools/calibration/audit-spread.cjs audit183 work/data/calibration 78bba72 baseline.json
node audit183/tools/calibration/audit-spread.cjs audit183 work/data/calibration working candidate.json
```
Replace the paths as appropriate. Git ref can also be a candidate commit.

| Metric | Main 1.92.2 | Recovered 1.93 draft R41 | Candidate R42 |
|---|---:|---:|---:|
| Winners mean team range | 2.424 | 2.522 | 2.520 |
| Winners median team range | 2.3 | 2.4 | 2.4 |
| Winners mean within-team population SD | 0.879 | 0.914 | 0.914 |
| Winners range <0.5 (count) | 0 | 1 | 1 |
| Winners range <1.0 (count) | 14 | 9 | 9 |
| Winners range 1–2 inclusive (count) | 154 | 145 | 145 |
| Winners range >2 (count) | 332 | 346 | 346 |
| Winners at least 4 scores within 0.5 (count) | 38 | 22 | 24 |
| Winners at least 4 scores in [6.2,6.8] (count) | 9 | 3 | 3 |
| Winners mean top-to-second gap | 0.701 | 0.707 | 0.708 |
| Losers mean team range | 2.726 | 2.638 | 2.639 |
| Losers median team range | 2.7 | 2.5 | 2.6 |
| Losers mean within-team population SD | 0.982 | 0.954 | 0.955 |
| Losers range <1 (count) | 11 | 8 | 8 |

Win-side mean ranges by calculation stage: full role score 2.520 → phase aggregate 2.610 → blended 2.464 → final 2.424 on main; R42 2.618 → 2.635 → 2.496 → 2.520. Blending mildly compresses, but not enough to establish systemic under-dispersion. 9152415512 shows similar final and phase input scores (winning positions 1–5: 5.8, 5.7, 6.4, 6.0, 6.4 on main; 5.8, 5.7, 6.4, 6.4, 5.5 candidate). No global spread multiplier, minimum range or forced ranking.

Economic proxy categories (not verified game narratives): comeback if winner's gold deficit at minute >=10 crossed max(3000,150*minute); otherwise stomp if final winner gold lead >=15000; remaining games other. Winner mean range, main → R42: comeback n=120, 2.573→2.535; stomp n=318, 2.396→2.553; other n=62, 2.281→2.323. Cohort dominated by stomps.

| Position | Win main mean | Win R42 mean | Loss main mean | Loss R42 mean | Winner top R42 (ties split) |
|---|---:|---:|---:|---:|---:|
| 1 | 6.730 | 6.730 | 4.115 | 4.115 | 172 |
| 2 | 6.660 | 6.660 | 4.772 | 4.772 | 132.83 |
| 3 | 6.313 | 6.313 | 5.182 | 5.182 | 81.33 |
| 4 | 5.936 | 5.759 | 5.277 | 5.091 | 46.5 |
| 5 | 6.426 | 6.206 | 5.615 | 5.277 | 66.33 |

Pos 5 phase weights preserved [35,25,23,17]. Top frequency is a diagnostic, not proof of unfairness. R42 vs R41 changed 98/5000 scores, max absolute difference 1.0. Initial scoped-heal experiment had a 2.1-point jump due to the lone remaining stun/deward term being discarded and KP weight redistributed; retained single observed utility with 0.75 confidence in the verified zero ally-heal case.

Replay case 9164779989: Shallow Grave at 775.0, enemy damage drops Legion to 1 HP, heal 111 at 776.4 raises HP to 112; supported as one rescue sequence, not proof of exact prevented damage. Rubick replay 125 vs API scoreboard 1093 reconciled to 125 with corroborating allied target/timeline. Other status effects (Glimmer Cape, Lotus Orb) require mitigation/reflection evidence not available in current replay representation: no cast-only score. Effective healing is a conservative qualifying-event proxy, not a complete net healing ledger; legacy records without close HP observation retain the existing low-health heuristic. Unverified self healing must not be inferred from the difference between incomparable sources.

Domain and Regression: 259 passing including the local paired Dazzle and actual 9164779989 rescue regression. Browser integration test stops at existing STRATZ badge/card lookup (test.js:302); reproduced on unchanged 78bba72 baseline. No change to main.

## Beneficial Status Framework (follow-up)

The previous Shallow Grave-only branch has been replaced by a data-driven registry of allied ability/item modifiers and shared families: critical-HP death prevention, protection, escape, and offensive conversion. The replay importer records real-hero modifier add/remove events; the adapter resolves allies by unique hero identities, requires corroborating combat evidence, checks complete death logs and a finished survival window, deduplicates overlapping outcome episodes, and withholds attribution when equally strong sources overlap. A targeted death-prevention cast with critical HP is supported for legacy exports. Other legacy casts alone are not scored. The current protection/escape/offense evidence is a conservative proxy, not exact mitigation, forced displacement or incremental damage. Lotus Orb is recognized but has no scoring evaluator until reflection/dispel evidence exists; unlisted or unconfirmed modifiers are ignored. Registry aliases beyond the observed cases need validation against future raw replays.

The canonical model stores validated beneficialEvents; linked healing retains one rescue episode, and the existing support action path and bounded core teamwork adjustment consume status evidence. Counter-protection overlap is deducted. No separate rating, no change to phase weights, no range stretching. The details UI labels indirect evidence and exposes skill/item identifiers. Existing cached rescue events remain compatible; old replay imports need re-import for new modifier telemetry.

Re-ran the exact frozen 500 OpenDota matches: 0/5000 displayed player scores changed versus R42; winning mean range 2.520, mean population SD 0.914, 9 winning ranges below 1. No modifier telemetry is manufactured for API-only data.

Re-parsed real raw replay 9154403947.dem with the updated parser: 2,375 real-hero modifier rows (including hostile rows before allied filtering), 55 distinct added modifier names. Three qualifying Treant Living Armor applications at 402.60, 863.73, and 1215.93 seconds; Treant's Performance Score increases 7.4 to 7.5 (other nine displayed scores unchanged). This independently validates non-Dazzle status extraction and scoring on a real replay; items are validated in constructed fixtures, not yet against a raw item replay with qualifying evidence. Local 9164779989 replay still detects one 775.0 critical-HP rescue linked to 111 healing at 776.4. Regression tests cover missing evidence, wrong side, self, expiry/removal, death, duplicates, ambiguous providers, healing overlap, offensive conversion, escape and evidence schema.

## Position Detection and ranked history (R43)

The same frozen 500-match sample was rerun with the early-lane farm evidence. Three assignments changed within one match; none was a verified offlane core/support swap. 34 players now have low position confidence; 45/5000 displayed player scores changed. Winning team mean range moved from 2.520 to 2.5212; nine winning ranges below one point remained. Synthetic lane tests cover a support who overtakes the offlaner in late laning gold, reported position precedence, and ambiguous farming evidence. Actual 3/4 errors need specifically identified replay examples for validation. Match 9166829298 replay roles and scores are unchanged by this change, so this is not a performance-score calibration fix. No position or phase weight changes to the existing rating formula.

Ranked match lists show the source-provided average medal where available, or a clearly identified median of at least six known player medals with both teams represented. This is not a numeric MMR estimate. Ranked history plots the latest 25 ranked matches, using account-scoped actual per-match changes imported by match ID, not a fixed conversion from win/loss. Missing matches are shown as gaps and prevent a full cumulative line; exact MMR is not available through the public data sources tested. Backup import/export includes these records. 265 domain/regression tests pass; browser checks for the actual MMR import and unknown display pass, while the existing STRATZ card lookup still prevents the full suite completing (also reproduced on baseline).