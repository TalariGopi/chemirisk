"""Chemical Risk Ranking. Section 3 of MODEL.md.

The score is ordinal. This module therefore refuses to compute a percentage
change in it: that refusal is the fix for Reviewer 1 comment 5, and putting it
in the code rather than in a style guide is what stops it recurring.
"""
from __future__ import annotations
import numpy as np

# FSAI-derived exposure bands: percentage of the HBGV -> score
EXPOSURE_BANDS = [(0, 5, 0), (5, 10, 3), (10, 15, 6), (15, 20, 9), (20, 25, 12),
                  (25, 30, 15), (30, 35, 18), (35, 40, 21), (40, 45, 24),
                  (45, 50, 27), (50, 55, 30), (55, 60, 33), (60, 65, 36),
                  (65, 70, 39), (70, 75, 42), (75, 80, 45), (80, 85, 48),
                  (85, 90, 51), (90, 95, 54), (95, 100, 57), (100, np.inf, 60)]

NATURE_OF_HAZARD = {
    "no reported adverse effects": 0,
    "reversible pharmacological adverse effects": 10,
    "reversible organ toxicity": 20,
    "irritation or allergic reactions in animals": 30,
    "carcinogenicity by mechanisms not relevant to humans": 40,
    "mutagenicity or irreversible neurotoxic effects": 50,
    "evidence of carcinogenicity in humans": 50,
    "genotoxic carcinogen": 60,
    "anaphylactants and acute toxicants": 150,
}

HBGV_BANDS = [(10.0, np.inf, 10), (0.1, 10.0, 20), (0.001, 0.1, 30),
              (1e-5, 0.001, 40), (1e-7, 1e-5, 50), (0.0, 1e-7, 60)]


class OrdinalScaleError(ValueError):
    """Raised on an operation the ordinal scale does not support."""


def exposure_band_score(pct_hbgv):
    """Map percentage of HBGV to its band score. Vectorised."""
    pct = np.asarray(pct_hbgv, float)
    out = np.zeros_like(pct)
    for lo, hi, score in EXPOSURE_BANDS:
        out = np.where((pct >= lo) & (pct < hi), score, out)
    out = np.where(pct >= 100, 60, out)
    return out


def hbgv_band_score(hbgv_mg_kg_bw_day):
    v = np.asarray(hbgv_mg_kg_bw_day, float)
    out = np.full_like(v, 60.0)
    for lo, hi, score in HBGV_BANDS:
        out = np.where((v > lo) & (v <= hi), score, out)
    return out


def exposure(concentration, mass_g, body_weight_kg):
    """Equation 5. Concentration in mg/kg, mass in g, returns mg/kg bw/day."""
    c = np.asarray(concentration, float)
    m = np.asarray(mass_g, float) / 1000.0
    return c * m / np.asarray(body_weight_kg, float)


def percent_hbgv(exposure_mg_kg_bw_day, hbgv):
    """Equation 6."""
    return 100.0 * np.asarray(exposure_mg_kg_bw_day, float) / float(hbgv)


def score(e_food, e_total, t_nature, t_hbgv, policy_flag):
    """Equations 1 to 4. Returns (E, T, P, S)."""
    E = np.asarray(e_food, float) + np.asarray(e_total, float)
    T = np.asarray(t_nature, float) + np.asarray(t_hbgv, float)
    P = np.asarray(policy_flag, float)
    return E, T, P, E * T + P


def policy_flag(legislative=False, safeguard=False, monitoring=False,
                emerging=False, weights=(1, 1, 1, 1)):
    """Equation 3. Kept as a small additive term so it shifts ties without
    overwhelming the exposure-toxicity product."""
    wl, ws, wm, we = weights
    return (wl * bool(legislative) + ws * bool(safeguard)
            + wm * bool(monitoring) + we * bool(emerging))


def percent_change(*args, **kwargs):
    """Deliberately unavailable.

    A percentage change in an ordinal composite score implies ratio-scale
    meaning the scale does not have. Report rank order, the component scores,
    or the category transition instead.
    """
    raise OrdinalScaleError(
        "Percentage change in the chemical score is not defined: the score is "
        "ordinal. Report rank order, component scores (E, T, P), or the band "
        "transition that produced the change.")


def band_transition(pct_before, pct_after):
    """What a scenario actually did, in reportable terms."""
    sb, sa = exposure_band_score(pct_before), exposure_band_score(pct_after)
    def band_label(p):
        for lo, hi, _ in EXPOSURE_BANDS:
            if lo <= p < hi:
                return f"{lo:g}-{hi:g}% HBGV" if np.isfinite(hi) else ">=100% HBGV"
        return ">=100% HBGV"
    return {"band_before": band_label(float(pct_before)),
            "band_after": band_label(float(pct_after)),
            "score_before": float(sb), "score_after": float(sa),
            "direction": "increase" if sa > sb else ("decrease" if sa < sb else "no change")}


# ---------------------------------------------------------------------------
# Route 2: probabilistic exposure assessment, margin of exposure and risk
# characterisation ratio.
#
# The FSAI-derived score above is a screening rank. It cannot say whether an
# exposure is of health concern, because an ordinal score has no reference
# point. This second route answers that question directly, and the two are
# reported side by side rather than merged: a rank and a health-based
# conclusion are different statements.
#
# Threshold compounds are assessed against a health-based guidance value:
#     HQ  = exposure / HBGV                      concern when HQ >= 1
# Non-threshold (genotoxic and carcinogenic) compounds have no safe intake, so
# a guidance value is not derived; EFSA's harmonised approach compares exposure
# with a reference point from the dose-response data:
#     MOE = BMDL10 / exposure                    concern when MOE < 10000
# The two are placed on one scale as a risk characterisation ratio, so hazards
# assessed by different routes can be ranked together:
#     RCR = exposure / (BMDL10 / 10000)          concern when RCR >= 1
# which is algebraically 10000 / MOE, so the ordering is identical and nothing
# is distorted by the transformation.
# ---------------------------------------------------------------------------

MOE_TARGET_GENOTOXIC = 10_000.0   # EFSA harmonised approach


class ReferencePointError(ValueError):
    """Raised when the reference point does not match the assessment route."""


def margin_of_exposure(exposure, bmdl):
    """MOE = BMDL10 / exposure. Larger is safer; below 10,000 is a concern
    for a substance that is both genotoxic and carcinogenic."""
    e = np.asarray(exposure, float)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(e > 0, np.asarray(bmdl, float) / e, np.inf)


def hazard_quotient(exposure, hbgv):
    """HQ = exposure / HBGV. At or above 1 the guidance value is exceeded."""
    h = float(hbgv)
    if h <= 0:
        raise ReferencePointError("HBGV must be positive")
    return np.asarray(exposure, float) / h


def risk_characterisation_ratio(exposure, *, route, hbgv=None, bmdl=None,
                                moe_target=MOE_TARGET_GENOTOXIC):
    """One scale for both routes. At or above 1 is a concern.

    route "threshold"     needs hbgv
    route "non-threshold" needs bmdl
    """
    r = route.strip().lower().replace("-", "_")
    if r == "threshold":
        if hbgv is None:
            raise ReferencePointError("threshold route needs an HBGV")
        return hazard_quotient(exposure, hbgv)
    if r == "non_threshold":
        if bmdl is None:
            raise ReferencePointError("non-threshold route needs a BMDL10")
        return np.asarray(exposure, float) / (float(bmdl) / float(moe_target))
    raise ReferencePointError(
        f"unknown route {route!r}: use 'threshold' or 'non-threshold'")


def severity_weight(nature_of_hazard):
    """Severity weighting for the risk thermometer.

    A ratio alone treats a reversible effect and an irreversible one as equal
    at the same exceedance. The weight scales the ratio by the severity of the
    endpoint, taken from the same nature-of-hazard categories the FSAI route
    uses, so the two routes stay consistent with one another.
    """
    s = NATURE_OF_HAZARD.get(str(nature_of_hazard).strip().lower())
    if s is None:
        raise ReferencePointError(
            f"unknown nature of hazard {nature_of_hazard!r}; "
            f"expected one of: {sorted(NATURE_OF_HAZARD)}")
    return 1.0 + s / 60.0


def interpret(rcr_samples, *, probability_threshold=0.05):
    """Turn the RCR distribution into a statement a risk manager can act on.

    Reports the probability of exceeding the reference point rather than only a
    central value, because a mean below 1 with a long upper tail is a different
    situation from a mean below 1 with none.
    """
    x = np.asarray(rcr_samples, float)
    x = x[np.isfinite(x)]
    if x.size == 0:
        return {"status": "no finite values"}
    p_exceed = float((x >= 1.0).mean())
    if p_exceed >= 0.5:
        status = "exceeds the reference point in most of the population"
    elif p_exceed >= probability_threshold:
        status = "exceeds the reference point in a minority of the population"
    elif float(np.percentile(x, 95)) >= 1.0:
        status = "below the reference point except in the upper tail"
    else:
        status = "below the reference point across the distribution"
    return {"p_exceed": p_exceed,
            "median": float(np.median(x)),
            "p95": float(np.percentile(x, 95)),
            "p99": float(np.percentile(x, 99)),
            "status": status}
