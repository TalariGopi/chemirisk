"""Probability distributions for every model input.

Every input in CheMiRisk is a distribution. A fixed value is a Point
distribution, which keeps deterministic runs reproducible as a special case
rather than as a separate code path.

Each distribution is declared in one line of text so it can live in a CSV and
be shown to the user in the interface, e.g.

    Normal(4.98, 2.9)
    TruncNormal(5.8, 1.9, 1.81, 11.38)
    Triangular(0.1, 0.3, 0.6)
    Uniform(2.0, 5.0)
    Bernoulli(0.05)
    Point(3.0)
    PERT(0.5, 1.0, 4.0)
    LogNormal(-3.0, 1.2)
"""
from __future__ import annotations
import math, re
from dataclasses import dataclass
import numpy as np


def _norm_ppf(p):
    """Inverse standard normal CDF, Acklam's rational approximation.

    Pure NumPy so the package needs no SciPy, which keeps the browser build
    small. Accurate to about 1.15e-9 in absolute value over (0, 1), which is far
    tighter than any input uncertainty in this model.
    """
    p = np.asarray(p, float)
    a = (-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
         1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00)
    b = (-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
         6.680131188771972e+01, -1.328068155288572e+01)
    c = (-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
         -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00)
    d = (7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
         3.754408661907416e+00)
    plow, phigh = 0.02425, 1 - 0.02425
    out = np.empty_like(p)
    lo = p < plow
    if lo.any():
        q = np.sqrt(-2 * np.log(p[lo]))
        out[lo] = (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / \
                  ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)
    hi = p > phigh
    if hi.any():
        q = np.sqrt(-2 * np.log(1 - p[hi]))
        out[hi] = -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / \
                   ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)
    mid = ~(lo | hi)
    if mid.any():
        q = p[mid] - 0.5; r = q * q
        out[mid] = (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / \
                   (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1)
    return out


class Distribution:
    """Base class. Subclasses implement sample(n, rng)."""
    def sample(self, n: int, rng: np.random.Generator) -> np.ndarray:
        raise NotImplementedError

    def __repr__(self) -> str:
        return self.spec()

    def spec(self) -> str:
        raise NotImplementedError

    @property
    def is_point(self) -> bool:
        return False


@dataclass(frozen=True)
class Point(Distribution):
    value: float
    def sample(self, n, rng): return np.full(n, float(self.value))
    def spec(self): return f"Point({self.value:g})"
    @property
    def is_point(self): return True


@dataclass(frozen=True)
class Uniform(Distribution):
    low: float
    high: float
    def __post_init__(self):
        if self.high < self.low: raise ValueError("Uniform: high < low")
    def sample(self, n, rng): return rng.uniform(self.low, self.high, n)
    def spec(self): return f"Uniform({self.low:g}, {self.high:g})"


@dataclass(frozen=True)
class Normal(Distribution):
    mean: float
    sd: float
    def __post_init__(self):
        if self.sd < 0: raise ValueError("Normal: sd < 0")
    def sample(self, n, rng): return rng.normal(self.mean, self.sd, n)
    def spec(self): return f"Normal({self.mean:g}, {self.sd:g})"


@dataclass(frozen=True)
class TruncNormal(Distribution):
    """Normal truncated to [lo, hi], sampled by inverse CDF so it needs no
    rejection loop and stays exact at the bounds."""
    mean: float
    sd: float
    lo: float
    hi: float
    def __post_init__(self):
        if self.hi <= self.lo: raise ValueError("TruncNormal: hi <= lo")
    def sample(self, n, rng):
        if self.sd == 0: return np.clip(np.full(n, self.mean), self.lo, self.hi)
        from math import erf, sqrt
        cdf = lambda x: 0.5 * (1 + erf((x - self.mean) / (self.sd * sqrt(2))))
        a, b = cdf(self.lo), cdf(self.hi)
        u = rng.uniform(a, b, n)
        return self.mean + self.sd * _norm_ppf(u)
    def spec(self): return f"TruncNormal({self.mean:g}, {self.sd:g}, {self.lo:g}, {self.hi:g})"


@dataclass(frozen=True)
class Triangular(Distribution):
    low: float
    mode: float
    high: float
    def __post_init__(self):
        if not (self.low <= self.mode <= self.high):
            raise ValueError("Triangular: require low <= mode <= high")
    def sample(self, n, rng): return rng.triangular(self.low, self.mode, self.high, n)
    def spec(self): return f"Triangular({self.low:g}, {self.mode:g}, {self.high:g})"


@dataclass(frozen=True)
class PERT(Distribution):
    """Beta-PERT: the @RISK RiskPert equivalent, for expert-elicited ranges."""
    low: float
    mode: float
    high: float
    lam: float = 4.0
    def __post_init__(self):
        if not (self.low <= self.mode <= self.high):
            raise ValueError("PERT: require low <= mode <= high")
    def sample(self, n, rng):
        lo, mo, hi = self.low, self.mode, self.high
        if hi == lo: return np.full(n, lo)
        mu = (lo + self.lam * mo + hi) / (self.lam + 2)
        if math.isclose(mu, mo):
            a1 = a2 = (self.lam / 2) + 1
        else:
            a1 = ((mu - lo) * (2 * mo - lo - hi)) / ((mo - mu) * (hi - lo))
            a2 = a1 * (hi - mu) / (mu - lo)
        a1, a2 = max(a1, 1e-6), max(a2, 1e-6)
        return lo + rng.beta(a1, a2, n) * (hi - lo)
    def spec(self): return f"PERT({self.low:g}, {self.mode:g}, {self.high:g})"


@dataclass(frozen=True)
class LogNormal(Distribution):
    """Parameterised on the log scale: mu and sigma are of log(X)."""
    mu: float
    sigma: float
    def sample(self, n, rng): return rng.lognormal(self.mu, self.sigma, n)
    def spec(self): return f"LogNormal({self.mu:g}, {self.sigma:g})"


@dataclass(frozen=True)
class Bernoulli(Distribution):
    p: float
    def __post_init__(self):
        if not 0 <= self.p <= 1: raise ValueError("Bernoulli: p outside [0,1]")
    def sample(self, n, rng): return (rng.random(n) < self.p).astype(float)
    def spec(self): return f"Bernoulli({self.p:g})"


@dataclass(frozen=True)
class Beta(Distribution):
    """For a prevalence estimated from x positives of n tested, use
    Beta(x + 1, n - x + 1) as the uncertainty on the proportion."""
    a: float
    b: float
    def sample(self, n, rng): return rng.beta(self.a, self.b, n)
    def spec(self): return f"Beta({self.a:g}, {self.b:g})"


@dataclass(frozen=True)
class BetaGeneral(Distribution):
    """A Beta(a, b) stretched onto [low, high], the form @RISK calls
    RiskBetaGeneral. Published risk assessments often report fitted
    concentrations this way, so the table accepts it directly."""
    a: float
    b: float
    low: float
    high: float
    def sample(self, n, rng):
        return self.low + rng.beta(self.a, self.b, n) * (self.high - self.low)
    def spec(self):
        return (f"BetaGeneral({self.a:g}, {self.b:g}, "
                f"{self.low:g}, {self.high:g})")


@dataclass(frozen=True)
class Discrete(Distribution):
    """Named categorical choice, e.g. processing effect options."""
    values: tuple
    probs: tuple
    def sample(self, n, rng):
        p = np.asarray(self.probs, float); p = p / p.sum()
        return rng.choice(np.asarray(self.values, float), size=n, p=p)
    def spec(self):
        return "Discrete([" + ", ".join(f"{v:g}" for v in self.values) + "])"


_REGISTRY = {
    "point": Point, "uniform": Uniform, "normal": Normal,
    "truncnormal": TruncNormal, "triangular": Triangular, "pert": PERT,
    "lognormal": LogNormal, "bernoulli": Bernoulli, "beta": Beta,
    "betageneral": BetaGeneral,
}


def parse(spec: str) -> Distribution:
    """Turn a one-line spec from the parameter table into a Distribution.

    A bare number is treated as Point(x), so a deterministic parameter needs no
    special syntax in the CSV.
    """
    s = str(spec).strip()
    if not s:
        raise ValueError("empty distribution spec")
    try:
        return Point(float(s))
    except ValueError:
        pass
    m = re.fullmatch(r"([A-Za-z_]+)\s*\(([^)]*)\)", s)
    if not m:
        raise ValueError(f"cannot parse distribution: {spec!r}")
    name, args = m.group(1).lower(), m.group(2).strip()
    if name not in _REGISTRY:
        raise ValueError(f"unknown distribution {name!r}; known: {sorted(_REGISTRY)}")
    if name == "discrete":
        raise ValueError("Discrete must be constructed in code, not parsed")
    nums = [float(a) for a in args.split(",") if a.strip() != ""]
    return _REGISTRY[name](*nums)
