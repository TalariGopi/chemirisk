"""Feed-to-milk carry-over of mycotoxins, and the climate scenarios that drive it.

The chain follows Chhaya et al. (2024), Environmental Research 245:117979.
A mycotoxin enters the dairy chain in the cow's feed, not in the milk: the
bovine eats contaminated maize, barley, wheat and silage, a small and
toxin-specific fraction carries over into the milk, and the milk is then
consumed. Modelling it this way means a climate scenario can act where the
effect actually occurs, on the crop in the field, rather than on a
concentration in milk that would have to be shifted by assertion.

The scenarios are built by geographic substitution. Rather than multiplying
Irish occurrence by a warming factor, each scenario takes occurrence data from
the European region whose present climate matches Ireland's projected future
one: North Europe for the best case, Central Europe for the most likely,
the Mediterranean for the worst. Every value therefore comes from a real
survey of a real region, which is what makes the scenario defensible.
"""

from dataclasses import dataclass, field
from typing import Dict, Sequence
import numpy as np

from .distributions import Distribution, parse as parse_dist


# Feed composition of the Irish dairy cow diet, as percentages.
# Chhaya et al. (2024) Table 1, after Coffey et al. (2009), O'Brien et al.
# (2018) and Upton et al. (2013).
FEED_COMPOSITION = {
    "maize":  24.0,
    "barley": 28.0,
    "wheat":   7.0,
    "silage": 41.0,
}

# Daily feed intake and milk yield of the cow, same source.
FEED_INTAKE_KG_PER_DAY = "Uniform(28, 35)"
MILK_YIELD_KG_PER_DAY = ("PERT(10, 13, 15)", "PERT(10, 13, 15)")  # summed

# Consumption and body weight, by population group.
# Irish Universities Nutrition Alliance, National Adult Nutrition Survey
# (adults 18-64) and National Children's Food Survey II (children 5-12),
# as reported in Chhaya et al. (2024) Table 1.
# The intake lognormals are given by their arithmetic mean and standard
# deviation, as published. The body weight normals are truncated at a
# physically possible lower bound: an untruncated normal of these parameters
# puts a small but non-zero share of its mass below zero, and a body weight at
# or near zero sends the exposure per kilogram to infinity.
POPULATIONS = {
    "adult": {
        "intake_mean_g": 169.0, "intake_sd_g": 190.0,
        "bw_mean_kg": 78.0, "bw_sd_kg": 16.5, "bw_floor_kg": 35.0,
        "source": "IUNA2011",
        "label":  "Irish adults, 18 to 64 years",
    },
    "child": {
        "intake_mean_g": 193.0, "intake_sd_g": 151.0,
        "bw_mean_kg": 32.5, "bw_sd_kg": 11.4, "bw_floor_kg": 12.0,
        "source": "IUNA2019",
        "label":  "Irish children, 5 to 12 years",
    },
}

# Tolerable daily intake, ng/kg body weight/day.
# Chhaya et al. (2024) Table 6.
TDI_NG_PER_KG_BW_DAY = {
    "Aflatoxin M1":    0.2,
    "Ochratoxin A":    3.0,
    "Deoxynivalenol":  1000.0,
    "Fumonisin B1":    2000.0,
    "T-2 and HT-2":    100.0,
    "Zearalenone":     250.0,
    "Mycophenolic acid": 700_000.0,
    "Roquefortine C":  10_000.0,
    "Enniatin A":      720_000.0,
    "Enniatin A1":     720_000.0,
    "Enniatin B":      720_000.0,
    "Enniatin B1":     720_000.0,
}

# Where a toxin has no health-based guidance value, the tolerable daily intake
# is derived from the no observed adverse effect level with the conventional
# product of three tenfold uncertainty factors, after Nag et al. (2022).
NOAEL_UNCERTAINTY_FACTOR = 10 * 10 * 10


def tdi_from_noael(noael_ng_per_kg_bw_day: float) -> float:
    """Tolerable daily intake derived from a no observed adverse effect level."""
    return float(noael_ng_per_kg_bw_day) / NOAEL_UNCERTAINTY_FACTOR


@dataclass(frozen=True)
class ClimateScenario:
    """One scenario of the risk ranking, and the region that stands for it."""
    key: str
    label: str
    ipcc: str                 # the equivalent IPCC pathway, empty for baseline
    delta_t_mean: float       # degC, 1995-2014 to 2081-2100
    delta_t_p05: float
    delta_t_p95: float
    region: str               # the European region the occurrence data comes from
    source: str

    def warming(self) -> Distribution:
        """The warming increment as a distribution, from its published spread."""
        return parse_dist("PERT(%g, %g, %g)" % (self.delta_t_p05,
                                                self.delta_t_mean,
                                                self.delta_t_p95))


# Chhaya et al. (2024) Table 7. The baseline row carries a warming increment of
# its own because it is Ireland's own projected change, not a zero point; the
# table gives no IPCC pathway against it.
SCENARIOS = (
    ClimateScenario("baseline", "Baseline, Ireland", "",
                    1.2, 0.6, 2.0, "Ireland and the United Kingdom", "Chhaya2024"),
    ClimateScenario("best", "Best case", "SSP1-1.9",
                    0.7, 0.2, 1.5, "North Europe", "Chhaya2024"),
    ClimateScenario("likely", "Most likely", "SSP2-4.5",
                    2.0, 1.4, 3.0, "Central Europe", "Chhaya2024"),
    ClimateScenario("worst", "Worst case", "SSP5-8.5",
                    4.0, 2.7, 5.7, "Mediterranean", "Chhaya2024"),
)

SCENARIO_BY_KEY = {s.key: s for s in SCENARIOS}


def lognormal_from_mean_sd(mean: float, sd: float) -> Distribution:
    """A lognormal given by the arithmetic mean and standard deviation of X.

    Chhaya et al. (2024) report their lognormals the way @RISK states them, on
    the arithmetic scale, whereas this package parameterises them on the log
    scale. Passing the published numbers straight through would give a very
    different distribution, so they are converted here.
    """
    from .distributions import LogNormal
    if mean <= 0:
        raise ValueError("a lognormal needs a positive mean")
    var = float(sd) ** 2
    sigma_sq = np.log1p(var / float(mean) ** 2)
    mu = np.log(float(mean)) - sigma_sq / 2.0
    return LogNormal(float(mu), float(np.sqrt(sigma_sq)))


def prevalence(positives: int, tested: int) -> Distribution:
    """Uncertainty on a prevalence estimated from s positives of n tested."""
    from .distributions import Beta
    if tested < positives or tested <= 0:
        raise ValueError("need 0 <= positives <= tested, tested > 0")
    return Beta(positives + 1, tested - positives + 1)


def empirical(values: Sequence[float]) -> Distribution:
    """Equal-weight draw from measured values, for carry-over rates.

    Several carry-over rates are published as a set of individual measurements
    rather than a fitted distribution. Drawing from the measurements keeps the
    spread the studies actually found instead of imposing a shape on them.
    """
    from .distributions import Discrete
    vals = tuple(float(v) for v in values)
    if not vals:
        raise ValueError("no values given")
    return Discrete(vals, tuple([1.0 / len(vals)] * len(vals)))


# Carry-over from feed to milk, as a percentage of the ingested mass.
# Chhaya et al. (2024) Table S1, which lists the individual measurements and
# the studies they come from.
CARRY_OVER_PERCENT = {
    "Aflatoxin B1": dict(
        metabolite="Aflatoxin M1",
        values=(6.4, 3.6, 6.4, 11.9, 3.6, 3, 3.5, 3, 1.6, 2.6, 2.1, 1.6, 1.29,
                1.48, 2.7, 2.32, 6, 5.2, 5.8, 6.8, 5.3, 5.8, 5, 4.9, 5.3, 4.4,
                3.7, 4.8, 1.5, 1.6, 2.8, 2.5, 0.3, 1.1, 1.5, 1.4),
        sources=("Britzi2013", "Masoero2007", "Veldman1992")),
    "Ochratoxin A": dict(
        metabolite="Ochratoxin alpha",
        values=(0.01,),
        sources=("Coffey2009",)),
    "T-2 and HT-2": dict(
        metabolite="T-2 and HT-2",
        values=(0.0002, 0.0012, 0.0012, 0.0032, 0.0008, 0.0008, 0.0004, 0.0004),
        sources=("Robinson1979", "Yoshizawa1981")),
    # Chhaya et al. (2024) Table 2 prints the fumonisin carry-over as
    # Uniform(0.05, 0.11) per cent. The earlier entry here, Uniform(0, 0.00005),
    # did not match the table and has been replaced by the value as read.
    "Fumonisin B1": dict(
        metabolite="Fumonisin B1",
        spec="Uniform(0.05, 0.11)",
        sources=("Chhaya2024 Table 2",)),
}


def carry_over(toxin: str) -> Distribution:
    """The carry-over rate of one toxin, as a fraction of ingested mass."""
    entry = CARRY_OVER_PERCENT.get(toxin)
    if entry is None:
        raise KeyError(
            "no referenced carry-over rate for %r; the tool will not assume one" % toxin)
    if "spec" in entry:
        base = parse_dist(entry["spec"])
    else:
        base = empirical(entry["values"])
    return _Scaled(base, 0.01)   # percent to fraction


@dataclass(frozen=True)
class _Scaled(Distribution):
    inner: Distribution
    factor: float
    def sample(self, n, rng):
        return self.inner.sample(n, rng) * self.factor
    def spec(self):
        return "%s x %g" % (self.inner.spec(), self.factor)


@dataclass
class FeedContamination:
    """Prevalence and concentration of one toxin in one feed component."""
    component: str            # maize, barley, wheat, silage
    positives: int
    tested: int
    concentration: str        # a distribution spec, ug/kg
    source: str

    def mean_concentration(self, n, rng) -> np.ndarray:
        """Concentration weighted by the chance the component is contaminated."""
        return parse_dist(self.concentration).sample(n, rng) * prevalence(
            self.positives, self.tested).sample(n, rng)


@dataclass
class CarryOverRun:
    """What one run of the chain produced, stage by stage."""
    toxin: str
    scenario: str
    population: str
    feed_concentration: np.ndarray      # ug/kg across the whole diet
    cow_exposure: np.ndarray            # ug/day
    milk_concentration: np.ndarray      # ug/kg
    intake: np.ndarray                  # ug/kg bw/day
    hazard_quotient: np.ndarray
    tdi_ng: float

    def summary(self) -> Dict[str, float]:
        hq = self.hazard_quotient
        return {
            "milk_ug_per_kg_mean": float(np.mean(self.milk_concentration)),
            "milk_ug_per_kg_p95": float(np.percentile(self.milk_concentration, 95)),
            "intake_ug_per_kg_bw_day_mean": float(np.mean(self.intake)),
            "hq_mean": float(np.mean(hq)),
            "hq_p05": float(np.percentile(hq, 5)),
            "hq_p95": float(np.percentile(hq, 95)),
            "fraction_above_one": float(np.mean(hq > 1.0)),
        }


def run_chain(toxin: str,
              feed: Sequence[FeedContamination],
              scenario: str = "baseline",
              population: str = "adult",
              n: int = 100_000,
              seed: int = 20260101) -> CarryOverRun:
    """Carry one toxin from the field to a hazard quotient.

    Every stage draws from a distribution, so the result is a distribution of
    hazard quotients rather than a single number, and the spread it carries is
    the spread the underlying surveys and carry-over studies actually found.
    """
    if scenario not in SCENARIO_BY_KEY:
        raise KeyError("unknown scenario %r; known: %s"
                       % (scenario, ", ".join(SCENARIO_BY_KEY)))
    if population not in POPULATIONS:
        raise KeyError("unknown population %r; known: %s"
                       % (population, ", ".join(POPULATIONS)))
    tdi_ng = TDI_NG_PER_KG_BW_DAY.get(
        "Aflatoxin M1" if toxin == "Aflatoxin B1" else toxin)
    if tdi_ng is None:
        raise KeyError(
            "no referenced tolerable daily intake for %r; the tool will not "
            "assume one" % toxin)

    rng = np.random.default_rng(seed)
    by_component = {f.component: f for f in feed}
    missing = set(FEED_COMPOSITION) - set(by_component)
    if missing:
        raise KeyError(
            "no referenced contamination data for %s in the %s scenario. A "
            "component the survey tested and found clean must be declared "
            "absent with its source, so that silence is never read as zero."
            % (", ".join(sorted(missing)), scenario))

    # Stage 1: the diet. Each component contributes in proportion to its share.
    total = np.zeros(n)
    for name, share in FEED_COMPOSITION.items():
        total += by_component[name].mean_concentration(n, rng) * (share / 100.0)

    # Stage 2: what the cow eats in a day.
    cow = total * parse_dist(FEED_INTAKE_KG_PER_DAY).sample(n, rng)

    # Stage 3: what reaches the milk.
    yield_kg = sum(parse_dist(s).sample(n, rng) for s in MILK_YIELD_KG_PER_DAY)
    milk = carry_over(toxin).sample(n, rng) * cow / yield_kg

    # Stage 4: what the person takes in, per kilogram of body weight.
    pop = POPULATIONS[population]
    intake_g = lognormal_from_mean_sd(pop["intake_mean_g"], pop["intake_sd_g"]).sample(n, rng)
    from .distributions import TruncNormal
    bw = TruncNormal(pop["bw_mean_kg"], pop["bw_sd_kg"],
                     pop["bw_floor_kg"], np.inf).sample(n, rng)
    edi = (intake_g / 1000.0) * milk / bw          # ug/kg bw/day

    hq = edi / (tdi_ng / 1000.0)                   # TDI is in ng, exposure in ug
    return CarryOverRun(toxin, scenario, population, total, cow, milk, edi, hq, tdi_ng)


def absent(component: str, source: str) -> FeedContamination:
    """A feed component a survey covered without detecting the toxin.

    Declaring it keeps the difference between "looked for and not found" and
    "never looked at" visible in the provenance table. Only the first may
    contribute zero.
    """
    return FeedContamination(component=component, positives=0, tested=1,
                             concentration="0", source=source)


# ---------------------------------------------------------------------------
# The occurrence table: one row per toxin, scenario and feed component.
# ---------------------------------------------------------------------------

import csv as _csv
import re as _re
from pathlib import Path as _Path

_DATA = _Path(__file__).resolve().parent.parent / "data"
TOXINS = ("Aflatoxin B1", "Ochratoxin A", "Fumonisin B1", "T-2 and HT-2")

# Maximum level for aflatoxin M1 in raw milk, ug/kg. Commission Regulation (EU)
# 2023/915, as restated in the parameter table from Roila et al. (2021).
EU_MAXIMUM_LEVEL_MILK_UG_PER_KG = {"Aflatoxin B1": 0.050}


def feed_spec(text: str) -> Distribution:
    """A concentration spec. `LogNormalMS(mean, sd)` is a lognormal given by its
    arithmetic mean and standard deviation, the form the surveys publish."""
    m = _re.fullmatch(r"\s*LogNormalMS\(\s*([-\d.eE]+)\s*,\s*([-\d.eE]+)\s*\)\s*", text)
    if m:
        return lognormal_from_mean_sd(float(m.group(1)), float(m.group(2)))
    return parse_dist(text)


def load_feed_table(path=None):
    path = _Path(path) if path else _DATA / "feed_occurrence.csv"
    with open(path, newline="", encoding="utf-8") as f:
        return list(_csv.DictReader(f))


def load_withheld(path=None):
    path = _Path(path) if path else _DATA / "feed_occurrence_withheld.csv"
    if not path.exists():
        return {}
    with open(path, newline="", encoding="utf-8") as f:
        return {(r["toxin"], r["scenario"]): r["reason"] for r in _csv.DictReader(f)}


def feed_for(toxin: str, scenario: str, rows=None):
    """The four feed components for one toxin in one scenario.

    A component the source table does not list for that region contributes
    nothing, as in Chhaya et al. (2024), and is declared as such so the
    provenance shows it. A toxin and scenario with no rows at all, or one that
    is withheld, raises: the tool then reports the scenario as unavailable.
    """
    held = load_withheld()
    if (toxin, scenario) in held:
        raise LookupError(held[(toxin, scenario)])
    rows = load_feed_table() if rows is None else rows
    mine = [r for r in rows if r["toxin"] == toxin and r["scenario"] == scenario]
    if not mine:
        raise LookupError("no occurrence data for %s in the %s scenario" % (toxin, scenario))
    table = mine[0]["page_or_table"]
    out = []
    for comp in FEED_COMPOSITION:
        hit = [r for r in mine if r["component"] == comp]
        if hit:
            r = hit[0]
            s, n = int(r["positives"]), int(r["tested"])
            if not 0 <= s <= n:
                raise ValueError("positives exceed samples for %s, %s, %s" % (toxin, scenario, comp))
            out.append(_Feed(comp, s, n, r["concentration"], r["source_citekey"]))
        else:
            out.append(absent(comp, "no entry in %s" % table))
    return out


class _Feed(FeedContamination):
    """Feed contamination whose concentration may be a LogNormalMS spec."""
    def mean_concentration(self, n, rng):
        return feed_spec(self.concentration).sample(n, rng) * prevalence(
            self.positives, self.tested).sample(n, rng)
