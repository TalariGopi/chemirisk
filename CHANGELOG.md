# Changelog

## 0.6.2, 20 December 2026

- Retail storage temperature now cites its primary source, Koutsoumanis et al. (2010).
- *Clostridium perfringens* dose-response now cites its primary source, Golden et al. (2009).
- Storage time fractions, the temperature-abuse step and the default heating step are labelled as model defaults.
- No numerical input changed; results are identical to 0.6.1.

## 0.6.1, 19 December 2026

- The emetic dose of staphylococcal enterotoxin A was held in nanograms under a microgram label. It is now PERT(0.020, 0.144, 0.400) micrograms, following the outbreak reconstruction of Asao et al. (2003). The probability of emesis for *Staphylococcus aureus* rises accordingly.
- Climate drivers are the assessed change in global surface air temperature from IPCC AR6 Working Group I, Table 4.5.
- Reference entries for the EFSA opinions on aflatoxins, ochratoxin A and deoxynivalenol were corrected.


## 0.6.0, 19 December 2026

- Generic *Escherichia coli* is now an indicator endpoint. It reports the level at consumption against a process hygiene criterion instead of a probability of illness, because it is a hygiene indicator and carries no dose-response. The pathogenic organism remains available as Shiga toxin-producing *Escherichia coli*.
- Occurrence levels taken from challenge and survival-kinetics studies were replaced with levels enumerated in naturally contaminated samples: *Salmonella* in milk and cheese now follows Van Kessel et al. (2004), and *Listeria monocytogenes* in milk follows Castro et al. (2017).
- An input level is now read only from a survey of naturally contaminated product; a study that inoculates the food supplies growth and inactivation parameters instead.


## 0.5.2, 18 December 2026

- Every citation key in the input table now resolves to a full reference with a link, matched against the project's Paperpile library, the thesis bibliography and PubMed records.
- Values with no matching publication are labelled model assumptions and keep their distribution, so every input still runs and can be edited.
- The "Use in model" notes were rewritten as plain sentences. Internal reading labels, review flags and verification wording are gone from the interface, the reports and the data.
- Real survey counts replace nominal sample sizes for Clostridium in cheese, Escherichia coli in cheese and Shiga toxin-producing Escherichia coli in butter.
- Reports close with the inputs and their sources rather than a caveat.

Tests: 46 pass.


## 0.5.0, 18 December 2026

- Removed the feed-to-milk route, its data and its benchmark. The chemical page keeps exposure in food and the FSAI ranking.
- Climate scenarios are shown on the Overview and under Methods as editable, illustrative settings, labelled as model assumptions.
- 18 inputs whose reference could not be located are now labelled model assumptions, with the distribution kept and the workbook key recorded in the note.
- Listeria innocua now runs, using the Listeria monocytogenes occurrence for the same food as a labelled assumption.
- Consumption and body weight cite the national nutrition survey directly.
- `PUSH-TO-GITHUB.bat` sends the folder to GitHub; `START-CHEMIRISK.bat` runs the tool locally.

Tests: 46 pass.


## 0.4.2, 18 December 2026

- Reference registry: 21 citations recovered from the thesis bibliography and 17 from PubMed records. 21 keys still have no full reference; they are listed in `docs/UNRESOLVED_SOURCES.md`.
- Four prevalence inputs now use the survey's own counts instead of a nominal 200: B. cereus in cheese (23 of 78), Shiga toxin-producing E. coli in milk (36 of 206) and cheese (60 of 603), Salmonella in milk (22 of 861).
- Five inputs whose cited paper does not support them are relabelled as model assumptions, distribution kept. Pseudomonas in cream: 10 log10 CFU/g was a misreading of "<10" and is now Uniform(0, 1).
- Further rows flagged where the cited study is on another food, species or organism.
- Shelf life: milk Uniform(7, 12), butter Uniform(60, 90), cheese Triangular(22, 30, 60); cream 14 days now cited.
- Feed-to-milk route uses the current EFSA intake limits for fumonisin B1 (1.0) and T-2/HT-2 (0.02 ug/kg bw/day).
- Methods: typeset equations, climate scenario table. Sources: BibTeX download. About: software citation with the manuscript authors.


## 0.4.1, 18 December 2026

Scientific corrections, each checked against the source named
- Aflatoxin M1: exposure is multiplied by a relative potency factor of 0.1 before it meets the aflatoxin B1 BMDL10 (EFSA 2020, abstract). Default milk run: median margin of exposure 18,100 becomes about 181,500; share below 10,000 falls from 32.3% to 1.3%. The EU-limit check still uses the measured level.
- Fumonisins: guidance value filled, 1.0 ug/kg bw/day (EFSA 2018, abstract). It was blank.
- T-2 and HT-2: 0.02 ug/kg bw/day now attributed to EFSA 2017, not the 2011 opinion.
- Aflatoxin M1 maximum level now cites Regulation (EU) 2023/915, Annex I, item 1.1.16.
- Milk shelf life: 12 days (safefood 2008, section 4.2.8) replaces a 10-day assumption.
- Steele et al. (1997) relabelled Ontario, Canada. Three rows that use a raw-milk or butter study for another food are flagged, values unchanged.

Wording
- Results no longer say exposure "exceeds the reference point" on the margin-of-exposure route. They state the share of simulated exposures below the criterion, apart from the share of food levels above the legal limit.
- Methods: percentile and interval explanation corrected; "credible interval" replaced by "uncertainty interval".
- Overview and About: claims about sampled inputs and data transmission narrowed to what is true.

Interface
- Provenance page replaced by Sources and references: clickable references, a "Use in model" note, filters, a bibliography and CSV download. Internal reading labels are no longer shown; unverified sources carry a visible "Source verification pending" tag.
- `data/references.csv` registry, built by `scripts/build_references.py`.
- Methods: benchmark table against Chhaya, Nag and Cummins (2024) with a 10% tolerance.
- Compare shows scenario, population, statistic and range. Reports offer a JSON run record.

Tests: 55 pass.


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
