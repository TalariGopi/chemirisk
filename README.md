# CheMiRisk

Probabilistic chemical and microbial risk ranking for dairy foods under
climate-change scenarios.

CheMiRisk follows a hazard through the dairy chain from contamination to
consumption, and reports how a climate-change scenario shifts the result away
from its baseline. Every input is a probability distribution, every output is a
distribution, and every value used in a calculation is referenced to a
publication.

Supporting manuscript: AFRES-D-26-02523, *Applied Food Research*.

## Run it

**In a browser, nothing to install:** open the deployed link. The model runs
client-side through Pyodide; no data leaves the machine.

**Locally:**

```bash
pip install numpy
python -m pytest tests/           # 39 tests, including locked reference cases
```

```python
from chemirisk import growth as G, pipeline as PL, montecarlo as MC
from chemirisk.distributions import Normal, Bernoulli, Triangular
```

**Serve the browser version locally:**

```bash
cd web && python -m http.server 8000
```

## What is in here

```
chemirisk/
  distributions.py   nine distribution families, declared as one-line specs
  growth.py          cardinal-parameter growth, D/z thermal inactivation
  doseresponse.py    exponential, Beta-Poisson, toxin-mass dose-response
  pipeline.py        the nine-stage farm-to-fork exposure model
  chemical.py        FSAI ordinal scoring, plus exposure, MOE and RCR
  montecarlo.py      two-dimensional Monte Carlo, convergence, sensitivity
  scenarios.py       documented climate response functions
  parameters.py      the parameter table and its provenance gate
data/
  parameters.csv     every parameter with value, units, source and read level
docs/
  MODEL.md           the full specification: every equation and distribution
  OPEN_PARAMETERS.md parameters that still need a publication
tests/
  test_model.py      unit tests and locked reference cases
web/
  index.html         page structure
  app.css            styling
  app.js             interface logic
  figures.js         SVG charts, no plotting library
  content.js         Methods and About copy
  app.py             the browser-side entry point into the model
  payload.json       the model package, bundled for the browser
```

## Design decisions that matter

**Endpoint classes.** A hazard may only be reported on an endpoint it can
support. *Pseudomonas* spp. reports days to spoilage and has no probability of
illness. *Listeria innocua* reports log reduction only, as a process-validation
surrogate. *Staphylococcus aureus* and emetic *Bacillus cereus* are modelled on
ingested toxin mass rather than cell count, because their illness is an
intoxication and the toxin survives heat that kills the cells. Asking for an
endpoint a hazard cannot support raises an error rather than returning a number.

**Contamination is a Bernoulli event.** Prevalence parameterises a draw; it is
not multiplied into a concentration. Servings that are not contaminated stay in
the denominator, so the per-serving probability is unconditional. Because most
servings carry no hazard at low prevalence, the conditional distribution is
reported alongside the unconditional mean.

**Variability and uncertainty are separated.** A two-dimensional simulation
distinguishes how much risk varies between servings from how well the risk is
known, and reports the median and 95% credible interval of each variability
percentile.

**Two chemical routes, reported side by side.** The FSAI ordinal score ranks
hazards against one another but has no reference point, so it cannot say whether
an exposure is of health concern. The second route estimates exposure
probabilistically and compares it with a toxicological reference point: a hazard
quotient against a health-based guidance value for threshold compounds, a margin
of exposure against a BMDL10 for genotoxic carcinogens, and a risk
characterisation ratio that puts both on one scale so they can be ranked
together. The ordinal score refuses ratio arithmetic: `chemical.percent_change`
raises rather than returning a percentage, because the scale carries no ratio
meaning.

**A scenario perturbs the baseline, never replaces it.** A climate scenario is
only available where a response function is documented for that hazard, that
food and that geography. Otherwise the tool returns *no documented response
function* and changes nothing. For microbial hazards the mechanism is the cold
chain, which is a property of the food rather than the organism, and it supports
no claim about climate changing prevalence.

**No value without a reference.** `parameters.require` raises for any parameter
whose source is missing, so an unreferenced value blocks the run it belongs to
instead of silently becoming a default. Every run exports the provenance of the
values it actually used.

## Reproducibility

Every run records its seed and iteration counts. The same seed and inputs
reproduce the output exactly. The same package runs in the browser, in the test
suite, and in the scripts that generate the manuscript figures, so there is one
implementation and not three.

## Licence

MIT. See LICENSE.

## Checking which version is running

The chip at the top right of the window shows the version. Before the model
engine has loaded it reads `interface 0.2.0`; once the engine is ready it reads
`model 0.2.0 · interface 0.2.0`. If it shows anything else, the browser is
serving an older copy from its cache.

`START-CHEMIRISK.bat` runs `web/serve.py`, which sends `Cache-Control: no-store`
with every file and omits `Last-Modified`, so the browser cannot reuse a
previously downloaded copy. It listens on port 8788.

## After changing the model or the data

The browser runs a bundled copy of the package. Rebuild it, then run the tests:

    python scripts/build_payload.py
    python -m pytest -q

See `CHANGELOG.md` for what changed in each version.
