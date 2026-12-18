"""Two-dimensional Monte Carlo, convergence and sensitivity. Section 7.

Variability (real differences between servings) and uncertainty (incomplete
knowledge of a parameter) are propagated in separate loops, so the result
distinguishes how much risk varies from how well it is known. Collapsing them
into one loop, as a single-loop simulation does, is what makes a risk estimate
look more certain than it is.
"""
from __future__ import annotations
from dataclasses import dataclass
from typing import Callable, Mapping
import numpy as np
from .distributions import Distribution, Point

PERCENTILES = (2.5, 5, 25, 50, 75, 95, 97.5)


@dataclass
class Result:
    samples: np.ndarray          # shape (n_uncertainty, n_variability)
    seed: int
    n_variability: int
    n_uncertainty: int
    inputs: dict                 # recorded input draws, for sensitivity
    converged: bool = False
    convergence_trace: tuple = ()

    def variability_percentiles(self):
        """Percentiles across servings, one row per uncertainty iteration."""
        return np.percentile(self.samples, PERCENTILES, axis=1).T

    def conditional_summary(self, threshold: float = 0.0):
        """Percentiles over contaminated servings only.

        At low prevalence most servings carry zero hazard, so unconditional
        percentiles below the prevalence are all zero and say nothing. The
        conditional distribution answers "given a contaminated serving, how bad
        is it", and is reported alongside the unconditional mean, which is the
        figure that scales to population cases.
        """
        rows = []
        for i in range(self.samples.shape[0]):
            row = self.samples[i]
            nz = row[row > threshold]
            if nz.size:
                rows.append(np.percentile(nz, PERCENTILES))
        if not rows:
            return {"n_contaminated_iterations": 0}
        arr = np.vstack(rows)
        out = {"n_contaminated_iterations": len(rows),
               "fraction_nonzero": float((self.samples > threshold).mean())}
        for i, pc in enumerate(PERCENTILES):
            col = arr[:, i]
            out[f"p{pc}"] = {"median": float(np.median(col)),
                             "ci_lo": float(np.percentile(col, 2.5)),
                             "ci_hi": float(np.percentile(col, 97.5))}
        return out

    def summary(self):
        """Median and 95% credible interval of each variability percentile.

        Read as: 'the 95th percentile serving carries a risk of X, and we know
        that number to within [lo, hi]'.
        """
        vp = self.variability_percentiles()
        out = {}
        for i, p in enumerate(PERCENTILES):
            col = vp[:, i]
            out[f"p{p}"] = {
                "median": float(np.median(col)),
                "ci_lo": float(np.percentile(col, 2.5)),
                "ci_hi": float(np.percentile(col, 97.5)),
            }
        out["mean"] = {"median": float(np.median(self.samples.mean(axis=1))),
                       "ci_lo": float(np.percentile(self.samples.mean(axis=1), 2.5)),
                       "ci_hi": float(np.percentile(self.samples.mean(axis=1), 97.5))}
        return out


def _split(spec: Mapping[str, Distribution]):
    """Uncertainty inputs are those marked with an 'uncertainty:' prefix."""
    var, unc = {}, {}
    for k, v in spec.items():
        (unc if k.startswith("uncertainty:") else var)[k.replace("uncertainty:", "")] = v
    return var, unc


def run(model: Callable[..., np.ndarray], spec: Mapping[str, Distribution], *,
        n_variability: int = 10_000, n_uncertainty: int = 1_000,
        seed: int = 20261215, check_convergence: bool = True,
        convergence_tol: float = 0.01) -> Result:
    """Run the 2D simulation.

    `model` receives keyword arrays of length n_variability and returns an
    array of the same length. Inputs whose key starts with 'uncertainty:' are
    drawn once per outer iteration and held fixed across the inner loop.
    """
    var_spec, unc_spec = _split(spec)
    rng = np.random.default_rng(seed)
    out = np.empty((n_uncertainty, n_variability), float)
    recorded = {k: np.empty(n_uncertainty * 0 + n_variability) for k in ()}
    kept_inputs, trace = {}, []

    for i in range(n_uncertainty):
        kw = {k: np.full(n_variability, float(d.sample(1, rng)[0]))
              for k, d in unc_spec.items()}
        draws = {k: d.sample(n_variability, rng) for k, d in var_spec.items()}
        kw.update(draws)
        out[i] = model(**kw)
        if i == 0:
            kept_inputs = {k: v.copy() for k, v in kw.items()}
        if check_convergence and i >= 149 and (i + 1) % 50 == 0:
            p95 = np.percentile(out[: i + 1], 95)
            trace.append(float(p95))
            if len(trace) >= 3:
                a, b, c = trace[-3:]
                denom = abs(c) if c else 1.0
                if max(abs(a - c), abs(b - c)) / denom < convergence_tol:
                    return Result(out[: i + 1], seed, n_variability, i + 1,
                                  kept_inputs, True, tuple(trace))
    return Result(out, seed, n_variability, n_uncertainty, kept_inputs,
                  False, tuple(trace))


def sensitivity(result: Result, model: Callable[..., np.ndarray]):
    """Spearman rank correlation of each input against the output.

    Rank correlation rather than Pearson, because the pipeline is multiplicative
    and strongly non-linear; a Pearson coefficient understates the influence of
    inputs that act through an exponent.
    """
    y = model(**result.inputs)
    rows = []
    for k, x in result.inputs.items():
        if np.allclose(x, x[0]):
            continue                      # a Point input has no variance to rank
        rho = _rank_corr(x, y)
        if np.isfinite(rho):
            rows.append({"input": k, "spearman": float(rho)})
    rows.sort(key=lambda r: -abs(r["spearman"]))
    return rows


def _rankdata(a):
    """Average ranks, ties shared. NumPy only, so the package needs no SciPy."""
    a = np.asarray(a, float)
    order = np.argsort(a, kind="mergesort")
    ranks = np.empty(len(a), float)
    ranks[order] = np.arange(1, len(a) + 1, dtype=float)
    s = a[order]
    i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and s[j + 1] == s[i]:
            j += 1
        if j > i:
            ranks[order[i:j + 1]] = (i + j + 2) / 2.0
        i = j + 1
    return ranks


def _rank_corr(x, y):
    """Spearman rho: Pearson correlation of the ranks."""
    rx, ry = _rankdata(x), _rankdata(y)
    rx = rx - rx.mean(); ry = ry - ry.mean()
    den = np.sqrt((rx ** 2).sum() * (ry ** 2).sum())
    return float((rx * ry).sum() / den) if den > 0 else np.nan


def compare_scenarios(results: Mapping[str, Result]):
    """Side-by-side summary for a scenario comparison figure."""
    return {name: r.summary() for name, r in results.items()}
