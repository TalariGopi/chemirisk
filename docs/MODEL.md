# CheMiRisk model specification

Version 0.1 (draft for review) · Manuscript AFRES-D-26-02523 revision

This document defines every equation, parameter and distribution in CheMiRisk
before any code is written. It is the reference the implementation is tested
against, and the source of the manuscript's methods section. Each parameter
carries a provenance slot; a parameter with no source is not used.

---

## 1. Scope and claims

CheMiRisk ranks chemical and microbial hazards in four dairy foods (milk,
cheese, cream, butter) under climate-change scenarios. It produces *relative
prioritisation under stated assumptions*, not validated absolute prediction of
disease burden.

Two modules share one interface and one probabilistic engine:

- **Chemical Risk Ranking (CRR)** — an ordinal score adapted from the Food
  Safety Authority of Ireland (FSAI) model.
- **Microbial Risk Ranking (MRR)** — a farm-to-fork exposure model with
  hazard-specific endpoints.

The two are reported side by side and are never summed, averaged or placed on a
common axis. They measure different things on different scales.

---

## 2. Hazard register and endpoint classification

The single largest correction in this revision. The published version applied
one cell-based probability-of-illness calculation to every organism. That is
not biologically coherent, and the parameter table behind it shows why.

Each hazard is assigned an **endpoint class** that determines which equations
run. A hazard may only be reported on the endpoint its class defines.

| Hazard | Class | Endpoint reported | Why |
|---|---|---|---|
| *Listeria monocytogenes* | INFECTION | P(invasive listeriosis) per serving | Invasive pathogen, human dose-response available |
| *Salmonella* spp. | INFECTION | P(salmonellosis) per serving | Established human Beta-Poisson |
| *Escherichia coli* (STEC/O157:H7) | INFECTION | P(illness) per serving | Human outbreak-derived dose-response |
| *Campylobacter* spp. | INFECTION | P(campylobacteriosis) per serving | Human dose-response available |
| *Cronobacter sakazakii* | INFECTION | P(invasive disease) per serving | Infant-specific, reported separately |
| *Staphylococcus aureus* | INTOXICATION | P(emesis) given ingested enterotoxin mass | Illness is preformed-toxin mediated |
| *Bacillus cereus* (emetic) | INTOXICATION | P(emesis) given ingested cereulide mass | Illness is preformed-toxin mediated |
| *Clostridium perfringens* | TOXICO-INFECTION | P(diarrhoeal illness) per serving | In-vivo toxin after ingestion of vegetative cells |
| *Pseudomonas* spp. | SPOILAGE | Days to spoilage threshold (7 log CFU/g) | Not a foodborne-illness agent in dairy |
| *Listeria innocua* | SURROGATE | Log reduction achieved; no illness endpoint | Non-pathogenic process-validation surrogate |

### 2.1 Why *Pseudomonas* cannot carry an illness endpoint

The dose-response parameter inherited from the source work is
`r = 1.04 × 10⁻⁴`, derived from a **murine ocular infection** model (route: eye;
response: infection or death). Applying an eye-infection dose-response to oral
consumption of dairy is not defensible on any reading, and no amount of
re-parameterisation fixes it, because the exposure route is wrong. *Pseudomonas*
is retained in the tool with a spoilage endpoint, which is what it actually
drives in dairy, and is excluded from all illness rankings.

### 2.2 Why *S. aureus* and *B. cereus* need toxin endpoints

The inherited *Staphylococcus* parameter (`k = 7.64 × 10⁻⁸`, response
"infection") treats staphylococcal food poisoning as an infection. It is an
intoxication: illness follows ingested enterotoxin, and cooking can destroy
cells while leaving heat-stable enterotoxin intact. A cell-count endpoint
therefore predicts that cooking removes the hazard when it may not.

For *B. cereus* the inherited table has **no dose-response row at all**; the
source work states a model could not be constructed. A cell-based probability
was nevertheless reported. This revision replaces both with toxin-mass models
(Section 5.2).

### 2.3 Why *L. monocytogenes* and *L. innocua* are separated

They do not share a pathogenic endpoint. *L. innocua* is used in process
validation as a surrogate for thermal and high-pressure inactivation. It is
retained for that purpose, reporting log reduction only, and contributes no
probability of illness.

---

## 3. Chemical Risk Ranking module

### 3.1 Score construction

Four component scores are selected from FSAI-derived matrices:

- `E_food` — food-specific exposure as a percentage of the health-based
  guidance value (HBGV), scored 0 to 60 in steps of 3
- `E_total` — total-diet exposure as a percentage of the HBGV, scored 0 to 60
- `T_nature` — nature of the toxicological hazard, scored 0 to 150
- `T_hbgv` — indicative HBGV band, scored 10 to 60

```
E = E_food + E_total                          (Eq. 1)
T = T_nature + T_hbgv                          (Eq. 2)
P = P_legislative + P_safeguard + P_emerging   (Eq. 3)
S = E × T + P                                  (Eq. 4)
```

`S` is the baseline chemical score.

### 3.2 Ordinal scale: what may and may not be said

Reviewer 1 comment 5 is correct, and the fix is a reporting rule rather than a
new equation. `S` is built from ordinal category scores. Its ratios are not
meaningful, so:

- **Permitted:** rank order; the component scores `E`, `T`, `P`; the direction
  of change between scenarios; which category boundary an input crossed.
- **Not permitted:** percentage change in `S`; statements that one hazard is
  *n* times another; any arithmetic mean of `S` across hazards or foods.

The reported "+754.4% increase in the AFM1 score" is withdrawn. Scenario effects
are reported as the category transitions that produced them, for example
"food-specific exposure moved from the 20–25% HBGV band to the ≥100% band
(score 12 → 60)".

### 3.3 One baseline per hazard-food pair

The published version reported AFM1 in milk at 1,470.11, 480.11 and 28.10 in
different figures, from different input selections, with no stated rationale.
This revision defines a **single reference baseline** per hazard-food pair, with
every component input fixed and sourced in the parameter table, and all scenario
comparisons made against it. Alternative input sets, if shown, are labelled as
sensitivity cases, never as baselines.

### 3.4 Probabilistic treatment

The ordinal scores are not themselves distributions. Uncertainty enters through
the occurrence and consumption data that place a hazard in an exposure band:

```
Exposure_food = Σ(C_i × M_i) / BW                (Eq. 5)
%HBGV = 100 × Exposure_food / HBGV               (Eq. 6)
```

where `C` is contaminant concentration (distribution), `M` is consumed mass
(distribution), `BW` is body weight (distribution). Monte Carlo over these gives
a distribution of `%HBGV`, hence a distribution over exposure-band membership.
Reported as the probability of falling in each band, and the band at the median
and 95th percentile. This answers Reviewer 3's distribution comment for the
chemical module without pretending the ordinal score is continuous.

---

## 4. Microbial Risk Ranking module: nine stages

Reviewer 1 comment 2 requires the complete sequence. The source work cites
"Equation 1" and "Equation 2" for growth throughout but never states them, so
the growth model is specified here explicitly in a documented, citable form.

Notation: `C` = concentration (log₁₀ CFU/g), `N` = absolute count (CFU),
`t` = time (h), `T` = temperature (°C).

### Stage 1 — Initial contamination

Contamination is a Bernoulli event, not a multiplier. This is the correction to
the prevalence × concentration approach.

```
X ~ Bernoulli(p_prev)                            (Eq. 7)
C_0 = X × C_init,   C_init ~ Distribution         (Eq. 8)
```

`p_prev` is hazard-food specific (from the occurrence tables), not a shared
value. Servings with `X = 0` carry zero hazard and are retained in the
denominator, so the output is unconditional probability per serving. Where a
conditional probability is reported it is labelled as such.

### Stage 2 — Processing

```
C_1 = C_0 - R_proc,   R_proc ~ Uniform(min, max)  (Eq. 9)
```

For cheese, maturation can increase load, so `R_proc` may be negative. Raw-milk
products take `R_proc = 0`.

### Stage 3 — Cross-contamination

```
C_2 = C_1 + log10(f_cc),  f_cc ∈ {1.0, 1.5, 2.0}  (Eq. 10)
```

### Stage 4 — Retail storage growth

Secondary model: Ratkowsky-type cardinal parameter form, giving growth rate as
a function of temperature, pH and water activity.

```
sqrt(mu_max) = b (T - T_min) × sqrt(gamma_pH × gamma_aw)         (Eq. 11)

gamma_pH = (pH - pH_min)(pH_max - pH) / ((pH_opt - pH_min)(pH_max - pH_opt))
gamma_aw = (a_w - a_w,min) / (1 - a_w,min)
```

Growth is capped by the maximum population density:

```
C_3 = min(C_2 + mu_max × t_retail / ln(10), C_max)               (Eq. 12)
```

`T_retail ~ Normal(4.98, 2.9)` °C. `t_retail ~ Triangular` over 30% of shelf
life. `C_max` is hazard-food specific.

### Stage 5 — Domestic storage growth

Same secondary model, different conditions, and net growth is taken as the
increment over Stage 4 rather than recomputed from `C_2`.

```
C_4 = min(C_3 + mu_max(T_dom, pH, a_w) × t_dom / ln(10), C_max)  (Eq. 13)
```

`T_dom ~ Normal(5.8, 1.9)` truncated to [1.81, 11.38] °C.
`t_dom ~ Triangular` over 70% of shelf life.
Temperature abuse: `A ~ Bernoulli(0.05)`, adding 2.79 h at 6.96 °C when `A = 1`.

### Stage 6 — Cooking and meal preparation

Thermal inactivation from D- and z-values rather than a categorical multiplier.

```
D_T = D_ref × 10^((T_ref - T) / z)                               (Eq. 14)
C_5 = C_4 - (t_cook / D_T)                                       (Eq. 15)
```

Reference condition 10 min at 80 °C for dairy. For INTOXICATION-class hazards
this stage reduces cells but **not** toxin (Section 5.2).

### Stage 7 — Dose per serving

```
N_dose = 10^C_5 × m_serving                                      (Eq. 16)
```

`m_serving` is a distribution from national consumption data, not a fixed 250 g.

### Stage 8 — Dose-response

Class-specific; see Section 5.

### Stage 9 — Population scaling

```
E_annual = f_consumption × p_consuming × N_population            (Eq. 17)
Cases = P_illness × E_annual                                     (Eq. 18)
```

The published interface labelled this input "population" while offering
"1 in 10,000" style options, which Reviewer 1 comment 7 flagged as conflating
two concepts. `N_population` is now unambiguously a count of people, and the
per-serving probability is reported separately from the annual case estimate.

---

## 5. Dose-response by endpoint class

### 5.1 INFECTION class

Exponential:
```
P = 1 - exp(-r × N)                                              (Eq. 19)
```
Beta-Poisson (approximate):
```
P = 1 - (1 + N × (2^(1/alpha) - 1) / N50)^(-alpha)               (Eq. 20)
```

**Parameters must be replaced.** The inherited values are not fit for a human
dairy exposure assessment:

| Hazard | Inherited | Problem | Replacement |
|---|---|---|---|
| *L. monocytogenes* | mouse, `r = 1e-5` to `8e-16`, endpoint death | 11 orders of magnitude span; murine; wrong endpoint | Human invasive-listeriosis parameters, susceptible and general subpopulations reported separately |
| *Salmonella* | `alpha = 0.1111`, `N50 = 3.45e6` | `N50` of 3.45 million is a typhoid-range value, not non-typhoidal; understates dairy risk by orders of magnitude | Non-typhoidal Beta-Poisson from human outbreak data |
| *E. coli* | two rows, `r = 9.7e-9` and `r = 3.75e-1` | mutually inconsistent; `r = 0.375` is not a credible single-hit probability | Outbreak-derived Beta-Poisson for O157:H7 |
| *C. perfringens* | `r = 1.82e-11` | retained, pending source check | confirm against original |

The `1e-19` to `1e-9` output range the reviewer questioned follows directly from
these parameters, not from the model structure. Fixing the parameters is
expected to move the outputs into a defensible range on its own.

### 5.2 INTOXICATION class

Illness depends on ingested toxin mass, not cell count. Two extra stages sit
between growth and dose:

```
Tox_produced = Y_tox × 10^C_growth × m_serving × I(C_growth > C_threshold)   (Eq. 21)
Tox_ingested = Tox_produced × (1 - R_tox_thermal)                            (Eq. 22)
P_emesis = F(Tox_ingested)                                                   (Eq. 23)
```

- `C_threshold` — the cell density above which toxin production begins
- `Y_tox` — toxin yield per cell, from measured production in dairy matrices
- `R_tox_thermal` — thermal destruction of the toxin itself, which for
  staphylococcal enterotoxin is near zero at culinary temperatures and must not
  inherit the cell log reduction
- `F` — dose-response for the toxin, anchored on reconstructed outbreak doses

This is the structural change that makes the cooking stage behave correctly:
cells fall, toxin does not.

### 5.3 SPOILAGE class

```
t_spoil = (C_spoil - C_0) × ln(10) / mu_max                      (Eq. 24)
```
Reported as days to reach 7 log₁₀ CFU/g at the stated storage temperature. No
probability of illness is produced.

### 5.4 SURROGATE class

Reports achieved log reduction only, for process validation:
```
LR = C_before - C_after                                          (Eq. 25)
```

---

## 6. Climate-change scenario layer

Reviewer 1 comment 1 requires, for every hazard-food-scenario combination, the
driver, horizon, response equation, parameters, geographic domain and treatment
of uncertainty. The published version applied undocumented score adjustments
under SSP labels.

### 6.1 Rule

A scenario may only modify an input for which a documented response function
exists for that hazard, that food and that geography. Where none exists, the
tool returns **"no documented response function"** and runs no adjustment. It
does not extrapolate from another hazard.

### 6.2 Scenario register

Every row must be populated before a scenario is offered. Empty rows mean the
combination is unavailable, not assumed unchanged.

| Field | Meaning |
|---|---|
| hazard, food | the combination |
| scenario | SSP1-1.9, SSP1-2.6, SSP2-4.5, SSP3-7.0, SSP5-8.5 |
| driver | the climatic variable changed (air temperature, relative humidity, drought index) |
| reference_period | baseline years |
| horizon | projection years |
| delta | change in the driver, with its distribution |
| equation | the function linking driver to the model input |
| parameters | coefficients with units |
| domain | the geography the function was fitted for |
| affected_input | which model input it modifies |
| uncertainty | how extrapolation beyond the fitted range is handled |
| source | citation |

### 6.3 What is currently documented

For AFM1 in milk, a farm-to-fork chain under SSP scenarios fitted for France and
Ireland. This covers **one hazard, one food, one geographic domain**.

Every other chemical-food-scenario combination in the published version,
including ochratoxin A, has no documented response function, and the scenario
results for them are withdrawn pending one.

For the microbial module, the defensible scenario mechanism is storage
temperature: a change in ambient temperature propagates through Eq. 11 to growth
rate. This is documented per food and applies to all hazards sharing that food,
because the mechanism is the storage chain rather than the organism. Claims
about climate changing *prevalence* or *frequency of occurrence* are not
supported by this mechanism and are not made.

### 6.4 SSP notation

Written SSP1-1.9, SSP1-2.6, SSP2-4.5, SSP3-7.0, SSP5-8.5 throughout, with the
hyphen, and described as SSP-based scenarios from the IPCC Sixth Assessment
cycle, never as AR5 Representative Concentration Pathways.

---

## 7. Probabilistic implementation

### 7.1 Two-dimensional Monte Carlo

Variability (real heterogeneity between servings) and uncertainty (incomplete
knowledge of a parameter) are propagated in separate loops, so the output
separates "how much risk varies" from "how well the risk is known".

- Inner loop: variability, 10,000 iterations by default
- Outer loop: uncertainty, 1,000 iterations by default
- Reported: median and 95% credible interval of each variability percentile

Every input is declared as a distribution. A fixed value is a degenerate
distribution, which keeps the published deterministic results reproducible as a
special case rather than as a separate code path.

### 7.2 Convergence and reproducibility

- Convergence is checked on the 95th percentile of the output; iterations
  increase until it is stable within 1% across three consecutive blocks.
- The random seed is recorded with every run and written into the exported
  report, so any figure in the manuscript can be regenerated exactly.

### 7.3 Sensitivity analysis

Spearman rank correlation between each sampled input and the output, reported as
a tornado plot, plus a one-at-a-time scan over each input's credible range.

---

## 8. Verification

Reviewer 3 notes that Section 2.5 claimed verification against external data
while presenting no comparison. The following are produced and published:

1. **Unit tests** on every equation against hand-worked values.
2. **Locked reference cases**: fixed inputs, fixed seed, expected outputs stored
   in the repository; the test suite fails if any output moves.
3. **External comparison**: CheMiRisk outputs against published QMRA results for
   the same hazard-food pairs, presented as a table of both values with the
   reason for any divergence.
4. **Chemical comparison**: CheMiRisk chemical ranks against published FSAI-style
   rankings for overlapping contaminants.
5. **Full input tables** for every scenario in the manuscript, published so each
   can be re-run independently.

---

## 9. Parameter table

Maintained as `data/parameters.csv`, one row per parameter:

`hazard, food, stage, parameter, value_or_distribution, units, source_citekey, page_or_table, read_level, notes`

Rules: no parameter enters the model without `source_citekey`. `read_level`
records whether the value was taken from the paper's full text or its abstract.
Any parameter not yet sourced is listed in `docs/OPEN_PARAMETERS.md` and the tool
refuses to run the combination that needs it.

---

## 10. Interface corrections

From Reviewer 1 comment 8 and 10, and Reviewer 3's interface notes:

- Concentration categories corrected: 0 log₁₀ CFU/g is 1 CFU/g, not a
  "0.1 to 1 log CFU/g" range.
- "Aflatoxin B (M1)" relabelled aflatoxin M1 (AFM1).
- Probability outputs formatted to three significant figures in scientific
  notation.
- Axis labels state log₁₀ explicitly.
- Organism names italicised throughout.
- "Population" relabelled to distinguish population size from the per-serving
  probability benchmark.
- The hazard panel is described as microbial hazards, not uniformly pathogens.
