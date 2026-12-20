"""The nine-stage farm-to-fork pipeline. Section 4 of MODEL.md.

One pass of this function is one Monte Carlo iteration vector: every argument
is an array of length n, already sampled from its distribution. The function
itself does no sampling, which keeps it pure and testable.
"""
from __future__ import annotations
from dataclasses import dataclass, field
import numpy as np
from . import growth as G, doseresponse as DR


@dataclass
class StageTrace:
    """Concentration after every stage, so the interface can show how the
    hazard travels rather than only the final number."""
    c0_initial: np.ndarray
    c1_processing: np.ndarray
    c2_crosscontam: np.ndarray
    c3_retail: np.ndarray
    c4_domestic: np.ndarray
    c5_cooking: np.ndarray
    contaminated: np.ndarray
    dose_cfu: np.ndarray
    extras: dict = field(default_factory=dict)

    def as_dict(self):
        return {
            "1 initial": self.c0_initial, "2 processing": self.c1_processing,
            "3 cross-contamination": self.c2_crosscontam, "4 retail": self.c3_retail,
            "5 domestic": self.c4_domestic, "6 cooking": self.c5_cooking,
        }


def run_exposure(*, prevalence_draw, c_init, r_processing, f_crosscontam,
                 mu_retail, t_retail_h, mu_domestic, t_domestic_h, c_max,
                 cook_temp, cook_minutes, d_ref, t_ref, z_value,
                 serving_g, abuse_flag=None, mu_abuse=None, t_abuse_h=None):
    """Stages 1 to 7. Returns a StageTrace.

    prevalence_draw : 0/1 Bernoulli draw per serving (Stage 1, Eq. 7-8)
    c_init          : log10 CFU/g if contaminated
    r_processing    : log reduction, negative allowed for cheese maturation
    f_crosscontam   : multiplier (1.0, 1.5, 2.0)
    """
    x = np.asarray(prevalence_draw, float)

    # Stage 1 - contamination is a Bernoulli event, not a multiplier
    c0 = np.asarray(c_init, float)

    # Stage 2 - processing
    c1 = c0 - np.asarray(r_processing, float)

    # Stage 3 - cross contamination
    c2 = c1 + np.log10(np.asarray(f_crosscontam, float))

    # Stage 4 - retail growth
    c3 = G.grow(c2, mu_retail, t_retail_h, c_max)

    # Stage 5 - domestic growth, incremental on retail
    c4 = G.grow(c3, mu_domestic, t_domestic_h, c_max)
    if abuse_flag is not None and mu_abuse is not None and t_abuse_h is not None:
        extra = np.asarray(abuse_flag, float) * np.asarray(mu_abuse, float) \
                * np.asarray(t_abuse_h, float) / G.LN10
        c4 = np.minimum(c4 + extra, c_max)

    # Stage 6 - cooking
    c5 = G.thermal_reduction(c4, cook_temp, cook_minutes, d_ref, t_ref, z_value)

    # Stage 7 - dose per serving, zero where the serving was not contaminated
    dose = x * (10.0 ** c5) * np.asarray(serving_g, float)

    return StageTrace(c0_initial=np.where(x > 0, c0, -np.inf),
                      c1_processing=c1, c2_crosscontam=c2, c3_retail=c3,
                      c4_domestic=c4, c5_cooking=c5, contaminated=x,
                      dose_cfu=dose)


def illness_probability(endpoint_class, trace, params, *, serving_g=None):
    """Stage 8. Returns P(illness) per serving, unconditional on contamination.

    Raises for SPOILAGE, SURROGATE and INDICATOR rather than returning a number.
    """
    cls = endpoint_class.upper()
    if cls == DR.SPOILAGE:
        raise DR.EndpointError(
            "SPOILAGE hazards report days to spoilage, not probability of illness")
    if cls == DR.SURROGATE:
        raise DR.EndpointError(
            "SURROGATE hazards report log reduction only, not probability of illness")
    if cls == DR.INDICATOR:
        raise DR.EndpointError(
            "INDICATOR organisms report concentration at consumption against a "
            "hygiene criterion, not probability of illness")

    if cls in (DR.INFECTION, DR.TOXICO_INFECTION):
        return DR.apply(params["model"], trace.dose_cfu, params)

    if cls == DR.INTOXICATION:
        # Dose is toxin mass, produced before cooking and largely surviving it
        tox = DR.toxin_produced(trace.c4_domestic, serving_g,
                                params["yield_per_cell_ug"],
                                params["threshold_log"])
        tox = DR.toxin_surviving_heat(tox, params.get("toxin_destroyed_fraction", 0.0))
        tox = tox * trace.contaminated
        trace.extras["toxin_ug"] = tox
        return DR.toxin_response(tox, params["ed50_ug"], params.get("slope", 1.0))

    raise DR.EndpointError(f"unknown endpoint class: {endpoint_class!r}")


def population_cases(p_illness, *, frequency_per_year, fraction_consuming,
                     population):
    """Stage 9, Equations 17 and 18.

    `population` is a count of people. The published interface labelled this
    "population" while offering "1 in 10,000" options, which conflated a count
    with a risk benchmark; the two are kept separate here.
    """
    servings = (np.asarray(frequency_per_year, float)
                * np.asarray(fraction_consuming, float)
                * np.asarray(population, float))
    return np.asarray(p_illness, float) * servings


def stage_profile(trace, percentiles=(5, 25, 50, 75, 95)):
    """Concentration at each stage, as percentiles across servings.

    This is the picture the tool is for: where in the chain the hazard builds
    up and where it is removed. Only contaminated servings are summarised,
    because the uncontaminated ones carry no concentration to plot.
    """
    out = {}
    mask = trace.contaminated > 0
    for label, arr in trace.as_dict().items():
        a = np.asarray(arr, float)
        a = a[mask] if a.shape == mask.shape else a
        a = a[np.isfinite(a)]
        out[label] = ([float(np.percentile(a, p)) for p in percentiles]
                      if a.size else [float("nan")] * len(percentiles))
    return {"percentiles": list(percentiles), "stages": out}
