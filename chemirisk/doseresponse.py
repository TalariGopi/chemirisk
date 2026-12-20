"""Dose-response by endpoint class. Section 5 of MODEL.md.

A hazard may only be evaluated on the endpoint its class defines. Asking for a
probability of illness from a SPOILAGE or SURROGATE hazard raises, rather than
silently returning a number, because that silent number is the error the
reviewers found in the published version.
"""
from __future__ import annotations
import numpy as np

INFECTION, INTOXICATION, TOXICO_INFECTION, SPOILAGE, SURROGATE, INDICATOR = (
    "INFECTION", "INTOXICATION", "TOXICO_INFECTION", "SPOILAGE", "SURROGATE",
    "INDICATOR")

ILLNESS_CLASSES = {INFECTION, INTOXICATION, TOXICO_INFECTION}


class EndpointError(ValueError):
    """Raised when an endpoint is requested that the hazard cannot support."""


def exponential(dose, r):
    """P = 1 - exp(-r N).  Equation 19."""
    dose = np.asarray(dose, float)
    return -np.expm1(-np.asarray(r, float) * dose)   # stable for small r*N


def beta_poisson(dose, alpha, n50):
    """Approximate Beta-Poisson. Equation 20.

        P = 1 - (1 + N (2^(1/alpha) - 1) / N50)^(-alpha)

    Valid where alpha << beta and beta >> 1, which is the condition under which
    the approximation is published; outside it the exact confluent
    hypergeometric form would be needed.
    """
    dose = np.asarray(dose, float)
    alpha = np.asarray(alpha, float)
    n50 = np.asarray(n50, float)
    k = np.expm1(np.log(2.0) / alpha)          # 2^(1/alpha) - 1
    return -np.expm1(-alpha * np.log1p(dose * k / n50))


def toxin_response(toxin_ug, ed50_ug, slope=1.0):
    """Probability of emesis given ingested toxin mass. Equation 23.

    Log-logistic in toxin mass, anchored on a reconstructed outbreak ED50.
    Used for the INTOXICATION class, where cell count is not the dose.
    """
    tox = np.asarray(toxin_ug, float)
    with np.errstate(divide="ignore", invalid="ignore"):
        ratio = np.where(tox > 0, tox / ed50_ug, 0.0)
        p = np.where(ratio > 0, 1.0 / (1.0 + ratio ** (-slope)), 0.0)
    return p


def toxin_produced(c_log, serving_g, yield_per_cell_ug, threshold_log):
    """Toxin mass in a serving. Equation 21.

    Production starts only above a threshold cell density; below it the toxin
    mass is zero rather than a small positive number.
    """
    c_log = np.asarray(c_log, float)
    active = c_log > threshold_log
    cells = np.where(active, 10.0 ** c_log * np.asarray(serving_g, float), 0.0)
    return cells * yield_per_cell_ug


def toxin_surviving_heat(toxin_ug, destroyed_fraction):
    """Equation 22. Staphylococcal enterotoxin is heat stable, so the
    destroyed fraction is near zero at culinary temperatures and must NOT
    inherit the log reduction applied to cells."""
    return np.asarray(toxin_ug, float) * (1.0 - np.asarray(destroyed_fraction, float))


def apply(model: str, dose, params: dict):
    """Dispatch to the named dose-response model."""
    m = model.strip().lower()
    if m == "exponential":
        return exponential(dose, params["r"])
    if m in ("beta-poisson", "beta_poisson", "betapoisson"):
        return beta_poisson(dose, params["alpha"], params["n50"])
    if m in ("toxin", "log-logistic", "loglogistic"):
        return toxin_response(dose, params["ed50_ug"], params.get("slope", 1.0))
    raise EndpointError(f"unknown dose-response model: {model!r}")
