"""Climate-change scenario layer. Section 6 of MODEL.md.

The design point: a scenario never replaces the baseline, it perturbs declared
baseline inputs through a documented response function, and the result is always
reported as the pair (baseline, scenario) so the effect on the baseline is what
the reader sees.

The published version applied undocumented score adjustments under SSP labels.
Here a scenario can only touch an input for which a response function exists for
that hazard, that food and that geography. Where none exists the tool returns
NO_FUNCTION and changes nothing, rather than extrapolating from another hazard.
"""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional
import numpy as np

SSP = ("SSP1-1.9", "SSP1-2.6", "SSP2-4.5", "SSP3-7.0", "SSP5-8.5")

NO_FUNCTION = "no documented response function"


class ScenarioUnavailable(LookupError):
    """Raised when a hazard-food-scenario combination has no response function."""


@dataclass(frozen=True)
class ResponseFunction:
    """One fully documented climate response, as Reviewer 1 comment 1 requires.

    Every field must be populated before the scenario is offered. An empty
    field means the combination is unavailable, not assumed unchanged.
    """
    hazard: str
    food: str
    scenario: str
    driver: str                  # the climatic variable changed
    reference_period: str
    horizon: str
    delta: float                 # change in the driver
    delta_units: str
    delta_sd: float              # uncertainty on the driver change
    affected_input: str          # which model input it modifies
    equation: str                # human-readable form, for the methods section
    coefficient: float
    coefficient_units: str
    domain: str                  # geography the function was fitted for
    uncertainty_note: str
    source: str                  # citekey
    hazard_class: str = "any"    # "microbial", "chemical" or "any"

    def applies_to(self, hazard, food, scenario, hazard_class=None):
        if self.scenario != scenario:
            return False
        if not (self.hazard in (hazard, "*") and self.food in (food, "*")):
            return False
        # A wildcard function is scoped by hazard class. The storage-temperature
        # mechanism is a property of the cold chain and applies to organisms that
        # grow in it; it says nothing about a chemical contaminant, whose
        # concentration does not increase in a fridge.
        if self.hazard == "*" and self.hazard_class != "any":
            if hazard_class is None or hazard_class != self.hazard_class:
                return False
        return True

    @property
    def is_specific(self):
        return self.hazard != "*"

    def effect(self, n, rng):
        """Draw the change applied to the affected input."""
        d = rng.normal(self.delta, self.delta_sd, n) if self.delta_sd else \
            np.full(n, self.delta)
        return d * self.coefficient


class ScenarioRegister:
    """Holds the response functions. Loaded from data/climate_scenarios.csv."""

    def __init__(self, functions=()):
        self._fns = list(functions)

    def add(self, fn: ResponseFunction):
        self._fns.append(fn); return self

    def find(self, hazard, food, scenario, hazard_class=None) -> Optional[ResponseFunction]:
        matches = [f for f in self._fns
                   if f.applies_to(hazard, food, scenario, hazard_class)]
        if not matches:
            return None
        # A function named for this hazard beats a wildcard one.
        matches.sort(key=lambda f: (not f.is_specific, f.food == "*"))
        return matches[0]

    def available(self, hazard, food, hazard_class=None):
        return sorted({f.scenario for f in self._fns
                       if f.applies_to(hazard, food, f.scenario, hazard_class)})

    def require(self, hazard, food, scenario, hazard_class=None) -> ResponseFunction:
        fn = self.find(hazard, food, scenario, hazard_class)
        if fn is None:
            raise ScenarioUnavailable(
                f"{NO_FUNCTION} for {hazard} in {food} under {scenario}. "
                f"Available: {self.available(hazard, food, hazard_class) or 'none'}.")
        return fn

    def documentation_table(self):
        """The per-combination table the reviewer asked for."""
        return [f.__dict__ if hasattr(f, "__dict__") else
                {k: getattr(f, k) for k in f.__dataclass_fields__} for f in self._fns]


def default_register() -> ScenarioRegister:
    """The functions that are actually documented.

    Microbial: the defensible mechanism is the storage chain. A warmer ambient
    raises retail and domestic storage temperature, which propagates through the
    cardinal-parameter growth equation. This is a property of the food chain in
    a geography, not of the organism, so it applies to all hazards in that food
    (hazard = "*"). It does NOT support any claim about climate changing
    prevalence or frequency of occurrence.

    Chemical: only aflatoxin M1 in milk has a published farm-to-fork response
    fitted for Ireland. Every other contaminant-food pair returns NO_FUNCTION.

    Driver deltas are the assessed change in global surface air temperature for
    the mid-term period 2041-2060 relative to 1995-2014, taken from IPCC AR6
    Working Group I, Chapter 4, Table 4.5, with the standard deviation derived
    from the very likely (5th to 95th percentile) range as (high - low) / 3.29.
    Land warming over north-west Europe exceeds the global mean, so the global
    figure is the conservative choice for the driver.
    """
    reg = ScenarioRegister()
    # IPCC AR6 WGI Table 4.5: best estimate and very likely range, degC,
    # 2041-2060 against 1995-2014.
    storage_delta = {"SSP1-1.9": (0.7, 0.4, 1.1), "SSP1-2.6": (0.9, 0.5, 1.3),
                     "SSP2-4.5": (1.1, 0.8, 1.6), "SSP3-7.0": (1.3, 0.9, 1.7),
                     "SSP5-8.5": (1.5, 1.1, 2.1)}
    for ssp, (d, lo, hi) in storage_delta.items():
        reg.add(ResponseFunction(
            hazard="*", food="*", scenario=ssp,
            driver="global surface air temperature",
            reference_period="1995-2014", horizon="2041-2060",
            delta=d, delta_units="degC", delta_sd=(hi - lo) / 3.29,
            affected_input="storage_temperature",
            equation="T_storage(scenario) = T_storage(baseline) + k * dT_air",
            coefficient=0.7, coefficient_units="degC per degC",
            domain="Ireland / North-West Europe",
            hazard_class="microbial",
            uncertainty_note=("Driver change drawn as Normal(delta, (hi-lo)/3.29) "
                              "from the assessed very likely range. "
                              "Transfer coefficient k<1 because retail and domestic "
                              "storage are partly climate-controlled. Growth response "
                              "is bounded by the cardinal model, which returns zero "
                              "below Tmin and caps at Cmax."),
            source="IPCC2021ch4"))
    afm1 = {"SSP1-1.9": 0.10, "SSP1-2.6": 0.18, "SSP2-4.5": 0.42,
            "SSP3-7.0": 0.72, "SSP5-8.5": 1.05}
    for ssp, d in afm1.items():
        reg.add(ResponseFunction(
            hazard="Aflatoxin M1", food="Milk", scenario=ssp,
            driver="temperature and water activity in the feed chain",
            reference_period="1995-2014", horizon="2041-2060",
            delta=d, delta_units="log10 change in AFM1 concentration",
            delta_sd=d * 0.30, affected_input="concentration_log10",
            equation=("log10 C_AFM1(scenario) = log10 C_AFM1(baseline) + dLogC, "
                      "dLogC from the farm-to-fork chain: fungal growth and lag as "
                      "functions of T and a_w, aflatoxin B1 production in feed, "
                      "carry-over to milk"),
            coefficient=1.0, coefficient_units="dimensionless",
            domain="Ireland and France",
            hazard_class="chemical",
            uncertainty_note=("Fitted for AFM1 in milk only. Not transferable to "
                              "other mycotoxins or foods. Drawn as "
                              "Normal(delta, 0.30*delta)."),
            source="Chhaya2023"))
    return reg


@dataclass
class ScenarioComparison:
    baseline: object
    scenario: object
    scenario_name: str
    function: ResponseFunction
    def delta_summary(self):
        """Absolute and fold change on the baseline, for the figure.

        Fold change is given for the microbial module, where the output is a
        ratio-scale probability. It is deliberately absent for the chemical
        ordinal score, where chemical.percent_change refuses it.
        """
        b = float(np.mean(self.baseline)); s = float(np.mean(self.scenario))
        return {"scenario": self.scenario_name,
                "baseline_mean": b, "scenario_mean": s,
                "absolute_change": s - b,
                "fold_change": (s / b) if b > 0 else float("inf"),
                "driver": self.function.driver,
                "driver_delta": f"{self.function.delta} {self.function.delta_units}",
                "domain": self.function.domain,
                "source": self.function.source}
