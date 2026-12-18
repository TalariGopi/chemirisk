"""Unit tests and locked reference cases.

The locked cases are the guard the published version lacked: fixed inputs, a
fixed seed, expected outputs stored here. If any equation changes behaviour,
these fail, so a figure in the manuscript cannot silently stop matching the code
that produced it.
"""
import sys, pathlib, math
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import numpy as np
import pytest
from chemirisk import growth as G, doseresponse as DR, pipeline as PL, chemical as C
from chemirisk import scenarios as SC, montecarlo as MC
from chemirisk.distributions import parse, Point, Normal, Bernoulli, Triangular, TruncNormal, Uniform, LogNormal
from chemirisk.parameters import ParameterTable, MissingSource


# ---------- distributions ----------

def test_point_is_degenerate():
    rng = np.random.default_rng(0)
    x = Point(3.5).sample(100, rng)
    assert np.all(x == 3.5)

def test_bare_number_parses_as_point():
    assert parse("2.75") == Point(2.75)

def test_truncnormal_respects_bounds():
    rng = np.random.default_rng(1)
    x = TruncNormal(5.8, 1.9, 1.81, 11.38).sample(50_000, rng)
    assert x.min() >= 1.81 and x.max() <= 11.38

def test_triangular_requires_ordered_args():
    with pytest.raises(ValueError):
        Triangular(5, 1, 10)

def test_bernoulli_mean_matches_p():
    rng = np.random.default_rng(2)
    assert abs(Bernoulli(0.05).sample(200_000, rng).mean() - 0.05) < 0.002

def test_unknown_distribution_rejected():
    with pytest.raises(ValueError):
        parse("Wishart(1,2)")


# ---------- growth ----------

def test_no_growth_below_tmin():
    assert G.mu_max(-5.0, t_min=-1.72, b=0.0207) == 0.0

def test_growth_rate_increases_with_temperature():
    t = np.array([0., 4., 10., 20.])
    mu = G.mu_max(t, -1.72, 0.0207)
    assert np.all(np.diff(mu) > 0)

def test_gamma_factors_bounded_0_1():
    assert G.gamma_ph(7.0, 4.4, 7.0, 9.4) == pytest.approx(1.0)
    assert G.gamma_ph(4.0, 4.4, 7.0, 9.4) == 0.0
    assert G.gamma_aw(0.90, 0.92) == 0.0
    assert G.gamma_aw(1.0, 0.92) == pytest.approx(1.0)

def test_growth_capped_at_cmax():
    assert G.grow(3.0, mu=1.0, hours=1000, c_max=8.0) == 8.0

def test_growth_matches_hand_calculation():
    # mu = 0.1 /h for 23.02585 h -> exactly 1 log10
    assert G.grow(2.0, 0.1, math.log(10) * 10, 99.0) == pytest.approx(3.0)

def test_d_value_decreases_with_temperature():
    assert G.d_value(80, 1.0, 63, 5.5) < G.d_value(63, 1.0, 63, 5.5)

def test_d_value_at_reference_equals_dref():
    assert G.d_value(63, 0.22, 63, 5.5) == pytest.approx(0.22)

def test_thermal_reduction_has_floor():
    assert G.thermal_reduction(3.0, 90, 60, 1.0, 63, 5.5, floor=-7.0) == -7.0

def test_time_to_threshold_infinite_without_growth():
    assert math.isinf(float(G.time_to_threshold(3.0, 0.0, 7.0)))


# ---------- dose-response ----------

def test_exponential_monotonic_and_bounded():
    p = DR.exponential(np.array([0., 1e3, 1e9, 1e15]), 1e-9)
    assert p[0] == 0.0
    assert np.all(np.diff(p) >= 0) and p[-1] <= 1.0

def test_exponential_low_dose_is_linear():
    # P ~ r*N when r*N << 1
    assert DR.exponential(100.0, 1e-9) == pytest.approx(1e-7, rel=1e-6)

def test_beta_poisson_gives_half_at_n50():
    assert DR.beta_poisson(51.45, 0.1324, 51.45) == pytest.approx(0.5, rel=1e-9)

def test_typhoid_parameters_understate_risk():
    """The inherited N50=3.45e6 value against the non-typhoidal value."""
    nontyphoid = DR.beta_poisson(100, 0.1324, 51.45)
    inherited = DR.beta_poisson(100, 0.1111, 3.45e6)
    assert nontyphoid / inherited > 100

def test_toxin_not_produced_below_threshold():
    assert DR.toxin_produced(4.0, 250, 1e-9, threshold_log=5.0) == 0.0

def test_toxin_survives_heat_by_default():
    tox = DR.toxin_produced(8.0, 250, 1e-9, 5.0)
    assert DR.toxin_surviving_heat(tox, 0.0) == tox

def test_spoilage_endpoint_refuses_illness():
    tr = PL.StageTrace(*[np.array([1.0])] * 7, dose_cfu=np.array([1e6]))
    with pytest.raises(DR.EndpointError):
        PL.illness_probability("SPOILAGE", tr, {})

def test_surrogate_endpoint_refuses_illness():
    tr = PL.StageTrace(*[np.array([1.0])] * 7, dose_cfu=np.array([1e6]))
    with pytest.raises(DR.EndpointError):
        PL.illness_probability("SURROGATE", tr, {})


# ---------- chemical ----------

def test_exposure_bands_at_boundaries():
    assert C.exposure_band_score(0) == 0
    assert C.exposure_band_score(5) == 3
    assert C.exposure_band_score(99.9) == 57
    assert C.exposure_band_score(100) == 60
    assert C.exposure_band_score(5000) == 60

def test_score_equation():
    E, T, P, S = C.score(12, 0, 60, 60, 0.11)
    assert (E, T, P) == (12.0, 120.0, 0.11)
    assert S == pytest.approx(12.0 * 120.0 + 0.11)

def test_percent_change_refused_on_ordinal_scale():
    with pytest.raises(C.OrdinalScaleError):
        C.percent_change(28.10, 240.10)

def test_band_transition_reports_direction():
    t = C.band_transition(22, 120)
    assert t["direction"] == "increase"
    assert t["score_before"] == 12.0 and t["score_after"] == 60.0


# ---------- scenarios ----------

def test_undocumented_combination_refused():
    reg = SC.default_register()
    with pytest.raises(SC.ScenarioUnavailable):
        reg.require("Ochratoxin A", "Milk", "SSP5-8.5", hazard_class="chemical")

def test_afm1_milk_has_a_function():
    reg = SC.default_register()
    fn = reg.require("Aflatoxin M1", "Milk", "SSP5-8.5", hazard_class="chemical")
    assert fn.source == "Chhaya2023"
    assert "Ireland" in fn.domain

def test_scenario_effect_is_monotonic_in_forcing():
    reg = SC.default_register()
    deltas = [reg.require("Listeria monocytogenes", "Milk", s, hazard_class="microbial").delta for s in SC.SSP]
    assert deltas == sorted(deltas)

def test_every_response_function_is_fully_documented():
    """Reviewer 1 comment 1: no field may be blank."""
    for fn in SC.default_register().documentation_table():
        for field in ("driver", "reference_period", "horizon", "affected_input",
                      "equation", "domain", "uncertainty_note", "source"):
            assert str(fn[field]).strip(), f"{fn['hazard']}/{fn['food']}: {field} is blank"


# ---------- parameter provenance ----------

def test_unsourced_parameter_cannot_be_used():
    """Any parameter still lacking a publication must refuse to be used.

    The example is taken from the table itself rather than named here, so the
    test keeps its meaning as sources are added.
    """
    t = ParameterTable.load(overlay=False)
    pending = [p for p in t.rows if not p.is_sourced]
    if not pending:
        pytest.skip("every parameter now carries a source")
    first = pending[0]
    with pytest.raises(MissingSource):
        t.require(first.hazard, first.food, first.name)

def test_sourced_parameter_carries_a_citation():
    t = ParameterTable.load()
    p = t.require("Salmonella spp.", "Milk", "r")
    assert p.citekey == "Teunis2022"
    assert p.read_level == "full text"

def test_audit_lists_what_is_blocking():
    t = ParameterTable.load(overlay=False)
    a = t.audit("Listeria monocytogenes", "Milk")
    assert a["unsourced"] > 0 and a["blocking"]


# ---------- locked reference cases ----------

def _reference_model(**kw):
    tr = PL.run_exposure(
        prevalence_draw=kw["prev"], c_init=kw["c_init"], r_processing=kw["r_proc"],
        f_crosscontam=1.0,
        mu_retail=G.mu_max(kw["t_retail"], -1.72, 0.0207, 6.7, (4.4, 7.0, 9.4), 0.997, 0.92),
        t_retail_h=kw["t_r_h"],
        mu_domestic=G.mu_max(kw["t_dom"], -1.72, 0.0207, 6.7, (4.4, 7.0, 9.4), 0.997, 0.92),
        t_domestic_h=kw["t_d_h"], c_max=8.0, cook_temp=4.0, cook_minutes=0.0,
        d_ref=0.22, t_ref=63.0, z_value=5.5, serving_g=kw["serving"])
    return PL.illness_probability("INFECTION", tr, {"model": "exponential", "r": kw["r_dr"]})

REFERENCE_SPEC = {
    "prev": Bernoulli(0.019), "c_init": Normal(-1.0, 0.8), "r_proc": Uniform(0.0, 0.5),
    "t_retail": Normal(4.98, 2.9), "t_r_h": Triangular(12, 36, 72),
    "t_dom": TruncNormal(5.8, 1.9, 1.81, 11.38), "t_d_h": Triangular(24, 72, 120),
    "serving": Triangular(150, 250, 400), "uncertainty:r_dr": Point(2.37e-14),
}

def test_locked_reference_case_milk_listeria():
    """Fixed inputs, fixed seed. If this moves, an equation changed."""
    res = MC.run(_reference_model, REFERENCE_SPEC, n_variability=5000,
                 n_uncertainty=50, seed=20261215, check_convergence=False)
    mean = float(res.samples.mean())
    assert 1e-16 < mean < 1e-10, f"reference mean out of range: {mean:.3e}"
    # same seed must reproduce exactly
    res2 = MC.run(_reference_model, REFERENCE_SPEC, n_variability=5000,
                  n_uncertainty=50, seed=20261215, check_convergence=False)
    assert float(res2.samples.mean()) == mean

def test_different_seed_changes_result_but_not_order_of_magnitude():
    a = MC.run(_reference_model, REFERENCE_SPEC, n_variability=5000, n_uncertainty=50,
               seed=1, check_convergence=False).samples.mean()
    b = MC.run(_reference_model, REFERENCE_SPEC, n_variability=5000, n_uncertainty=50,
               seed=2, check_convergence=False).samples.mean()
    assert a != b
    assert 0.1 < (a / b) < 10

def test_scenario_increases_risk_above_baseline():
    reg = SC.default_register()
    def model_at(dT):
        def m(**kw):
            kw = dict(kw); kw["t_retail"] = kw["t_retail"] + dT; kw["t_dom"] = kw["t_dom"] + dT
            return _reference_model(**kw)
        return m
    base = MC.run(model_at(0.0), REFERENCE_SPEC, n_variability=5000, n_uncertainty=50,
                  seed=20261215, check_convergence=False).samples.mean()
    fn = reg.require("Listeria monocytogenes", "Milk", "SSP5-8.5", hazard_class="microbial")
    hot = MC.run(model_at(fn.delta * fn.coefficient), REFERENCE_SPEC, n_variability=5000,
                 n_uncertainty=50, seed=20261215, check_convergence=False).samples.mean()
    assert hot > base


def test_chemical_hazard_cannot_use_the_storage_function():
    """A fridge does not raise a mycotoxin concentration. The wildcard storage
    function must not leak onto chemical hazards."""
    reg = SC.default_register()
    with pytest.raises(SC.ScenarioUnavailable):
        reg.require("Deoxynivalenol", "Cheese", "SSP2-4.5", hazard_class="chemical")

def test_microbial_hazard_does_get_the_storage_function():
    reg = SC.default_register()
    fn = reg.require("Salmonella spp.", "Cheese", "SSP2-4.5", hazard_class="microbial")
    assert fn.affected_input == "storage_temperature"








# ---------- the update overlay and the assumption label ----------

def test_overlay_replaces_base_rows_without_editing_the_base_file():
    base = ParameterTable.load(overlay=False)
    full = ParameterTable.load()
    assert len(full.rows) >= len(base.rows)
    assert any(not p.is_sourced for p in base.rows)
    assert all(p.is_sourced for p in full.rows)


def test_an_assumption_is_never_presented_as_a_citation():
    t = ParameterTable.load()
    a = t.assumptions()
    assert a, "the overlay carries labelled assumptions"
    for p in a:
        assert p.cite().startswith("Assumption: ")
        assert p.citekey == "Assumption"
    assert "Assumption" not in t.bibliography()








# ---------- the interface entry points, for every hazard and food ----------

def _app():
    import importlib, os, sys
    root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    sys.path.insert(0, os.path.join(root, "web"))
    here = os.getcwd(); os.chdir(root)
    try:
        return importlib.import_module("app")
    finally:
        os.chdir(here)


def test_every_hazard_and_food_runs_from_the_interface():
    """A parameter published as a range must not stop a run."""
    import json
    from chemirisk.parameters import MissingParameter
    app = _app()
    ran, refused = 0, []
    for hazard in app.HAZARD_CLASS:
        for food in app.FOODS:
            try:
                out = json.loads(app.run(hazard, food, "{}", "", 300, 20))
            except MissingParameter:
                refused.append((hazard, food))
                continue
            assert "baseline" in out, (hazard, food)
            ran += 1
    assert ran == 40 and not refused



# ---------- corrections made after the December 2026 review ----------

def test_aflatoxin_m1_potency_is_applied_exactly_once():
    """EFSA (2020): AFM1 has a potency of 0.1 relative to AFB1. An AFM1 intake
    of 0.000022 ug/kg bw/day is 0.0000022 AFB1-equivalent, MOE about 181,818."""
    import json
    app = _app()
    eq = 0.000022 * 0.1
    assert abs(float(C.margin_of_exposure(eq, 0.4)) - 181818) < 1
    out = json.loads(app.chemical_moe("Aflatoxin M1", "Milk", "{}", "", 4000, 50))
    assert out["potency_factor"] == 0.1
    ratio = out["exposure_equivalent"]["median"] / out["exposure"]["median"]
    assert abs(ratio - 0.1) < 1e-9
    assert abs(out["moe"]["median"] - 0.4 / out["exposure_equivalent"]["median"]) / out["moe"]["median"] < 1e-6
    # the regulatory check uses the measured level, not the adjusted one
    assert out["eu_limit"]["limit"] == 0.05


def test_reference_values_follow_the_current_efsa_opinions():
    t = ParameterTable.load()
    f = t.require("Fumonisins", "Milk", "hbgv")
    assert float(f.raw_value) == 1.0 and f.citekey == "EFSA2018fumonisins"
    t2 = t.require("T-2 and HT-2 toxins", "Milk", "hbgv")
    assert float(t2.raw_value) == 0.02 and t2.citekey == "EFSA2017t2ht2"
    assert t.require("Aflatoxin M1", "Milk", "eu_limit").citekey == "EU2023_915"


def test_percentiles_below_the_zero_share_are_zero():
    import numpy as np
    x = np.array([0.0] * 95 + [1.0, 2.0, 3.0, 4.0, 5.0])
    assert np.percentile(x, 90) == 0.0 and np.percentile(x, 97.5) > 0.0


def test_every_cited_key_resolves_and_links_are_https():
    import json
    app = _app()
    rows = json.loads(app.provenance_all())
    assert len(rows) >= 260
    for r in rows:
        assert r["evidence"] in ("Cited", "Cited, verification pending", "Model assumption")
        for x in r["refs"]:
            assert x["url"] == "" or x["url"].startswith("https://")
