# Changelog

## 0.4.0, 18 December 2026

Model
- `data/parameters_update.csv` is laid over `data/parameters.csv` when the table loads. All 75 open parameters now have a value: 61 cite a source, 14 are labelled assumptions. An assumption is never shown as a citation.
- Thermal parameters published as a range (D, reference temperature, z) are drawn once per uncertainty iteration, so those hazards run.
- New `data/feed_occurrence.csv`: prevalence and level of aflatoxin B1, ochratoxin A, fumonisin B1 and T-2/HT-2 in maize, barley, wheat and silage for the four scenarios, read from Chhaya, Nag and Cummins (2024) Tables 2 to 5.
- The feed-to-milk chain now runs every scenario. It reproduces two published results for aflatoxin in Irish adults: baseline (0.070 against 0.07) and most likely (0.122 against 0.12). The worst case gives 0.43 against a published 0.56.
- Fumonisin carry-over changed to Uniform(0.05, 0.11) per cent, as printed in Chhaya (2024) Table 2. The earlier value did not match the table.
- Exposure route: the level in the food is checked against the EU maximum level, apart from the health-based check.

Withheld, with the reason shown in the tool
- Ochratoxin A, worst case: Table 4 prints 14 positives in 9 samples.
- Aflatoxin, best case: Table 5 has no aflatoxin entry.

Interface
- Rebuilt: frosted-glass layout, animated farm-to-fork chain, scenario chart, feed-to-milk flow.
- A finished run shows a completion banner, scrolls to the results and confirms in a message.
- Report page for every run, with print, download and copy.
- Provenance page with search and an assumptions filter.
- `scripts/build_payload.py` rebuilds `web/payload.json` after any model or data change.

Tests: 51 pass.
