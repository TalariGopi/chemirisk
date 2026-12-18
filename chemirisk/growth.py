"""Growth and inactivation. Equations 11 to 15 of MODEL.md.

The published work cited "Equation 1" and "Equation 2" for growth without ever
stating them. They are specified here explicitly in the Ratkowsky-type cardinal
parameter form, which is the standard secondary model in predictive
microbiology and is citable.
"""
from __future__ import annotations
import numpy as np

LN10 = np.log(10.0)


def gamma_ph(ph, ph_min, ph_opt, ph_max):
    """pH gamma factor. Zero outside the growth range."""
    ph = np.asarray(ph, float)
    num = (ph - ph_min) * (ph_max - ph)
    den = (ph_opt - ph_min) * (ph_max - ph_opt)
    g = np.where((ph > ph_min) & (ph < ph_max), num / den, 0.0)
    return np.clip(g, 0.0, 1.0)


def gamma_aw(aw, aw_min):
    """Water activity gamma factor. Zero at or below the minimum."""
    aw = np.asarray(aw, float)
    g = np.where(aw > aw_min, (aw - aw_min) / (1.0 - aw_min), 0.0)
    return np.clip(g, 0.0, 1.0)


def mu_max(temp, t_min, b, ph=None, ph_params=None, aw=None, aw_min=None):
    """Maximum specific growth rate, 1/h.  Equation 11.

        sqrt(mu) = b (T - Tmin) sqrt(gamma_pH gamma_aw)

    Below Tmin the rate is zero: the organism does not grow, and no negative
    rate is ever returned.
    """
    temp = np.asarray(temp, float)
    base = np.where(temp > t_min, b * (temp - t_min), 0.0)
    g = np.ones_like(base)
    if ph is not None and ph_params is not None:
        g = g * gamma_ph(ph, *ph_params)
    if aw is not None and aw_min is not None:
        g = g * gamma_aw(aw, aw_min)
    return (base ** 2) * g


def grow(c_start, mu, hours, c_max):
    """Log growth over a period, capped at maximum population density.
    Equation 12 and 13.  Concentrations in log10 CFU/g."""
    c_start = np.asarray(c_start, float)
    delta_log = np.asarray(mu, float) * np.asarray(hours, float) / LN10
    return np.minimum(c_start + delta_log, c_max)


def d_value(temp, d_ref, t_ref, z):
    """Decimal reduction time at a temperature. Equation 14."""
    return np.asarray(d_ref, float) * 10.0 ** ((t_ref - np.asarray(temp, float)) / z)


def thermal_reduction(c_start, temp, minutes, d_ref, t_ref, z, floor=-7.0):
    """Log reduction from a heat step. Equation 15.

    `floor` is the detection/extinction limit: concentration is not allowed to
    fall below it, which stops the model reporting physically meaningless
    negative logs that then feed a nonzero dose.
    """
    dT = d_value(temp, d_ref, t_ref, z)
    reduction = np.where(dT > 0, np.asarray(minutes, float) / dT, 0.0)
    return np.maximum(np.asarray(c_start, float) - reduction, floor)


def time_to_threshold(c_start, mu, c_threshold):
    """Hours for growth to reach a threshold. Equation 24, spoilage endpoint.
    Returns inf where there is no growth."""
    mu = np.asarray(mu, float)
    need = (np.asarray(c_threshold, float) - np.asarray(c_start, float)) * LN10
    with np.errstate(divide="ignore", invalid="ignore"):
        t = np.where(mu > 0, need / mu, np.inf)
    return np.where(need <= 0, 0.0, t)
