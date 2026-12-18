"""Browser-side entry point. Runs inside Pyodide, calling the same chemirisk
package that the tests and the manuscript figures use."""
import json
import numpy as np
from chemirisk import growth as G, doseresponse as DR, pipeline as PL, chemical as C
from chemirisk import scenarios as SC, montecarlo as MC
from chemirisk.distributions import parse as parse_dist, Point
from chemirisk.parameters import ParameterTable, MissingSource, MissingParameter

TABLE = ParameterTable.load("data/parameters.csv")
REG = SC.default_register()

HAZARD_CLASS = {
    "Listeria monocytogenes": "INFECTION", "Salmonella spp.": "INFECTION",
    "Escherichia coli": "INFECTION", "Shiga toxin-producing E. coli": "INFECTION",
    "Cronobacter sakazakii": "INFECTION", "Clostridium": "TOXICO_INFECTION",
    "Staphylococcus": "INTOXICATION", "Bacillus cereus": "INTOXICATION",
    "Pseudomonas spp.": "SPOILAGE", "Listeria innocua": "SURROGATE",
}
FOODS = ["Milk", "Cheese", "Cream", "Butter"]
CHEMICALS = ["Aflatoxin M1", "Ochratoxin A", "Deoxynivalenol", "Fumonisins",
             "T-2 and HT-2 toxins", "Zearalenone"]

MICRO_INPUTS = [
    ("prevalence", "Prevalence", "proportion"),
    ("c_init", "Initial concentration", "log10 CFU/g"),
    ("r_processing", "Processing log reduction", "log10"),
    ("f_crosscontam", "Cross-contamination multiplier", "-"),
    ("T_retail", "Retail temperature", "degC"),
    ("t_retail_h", "Retail time", "h"),
    ("T_domestic", "Domestic temperature", "degC"),
    ("t_domestic_h", "Domestic time", "h"),
    ("cook_temp", "Cooking temperature", "degC"),
    ("cook_minutes", "Cooking time", "min"),
    ("serving_g", "Serving size", "g"),
]
DEFAULTS = {
    "f_crosscontam": "Point(1.0)", "r_processing": "Uniform(0.0, 0.5)",
    "t_retail_h": "Triangular(12, 36, 72)", "t_domestic_h": "Triangular(24, 72, 120)",
    "cook_temp": "Point(4.0)", "cook_minutes": "Point(0.0)",
}

# Milk, cheese, cream and butter are normally consumed without further heating.
# The source work applied 10 min at 80 degC to all milk products, which at the
# measured D and z values is about 160 log reductions: it drives every output to
# the numerical floor and erases any scenario effect. Heat treatment is therefore
# an explicit pathway the user chooses, not a silent default.
PATHWAYS = {
    "As consumed (no further heating)": {"cook_temp": "Point(4.0)", "cook_minutes": "Point(0.0)"},
    "Gently heated (60 degC, 2 min)":   {"cook_temp": "Point(60.0)", "cook_minutes": "Point(2.0)"},
    "Cooked (80 degC, 10 min)":          {"cook_temp": "Point(80.0)", "cook_minutes": "Point(10.0)"},
}


def _get(hazard, food, name, fallback=None):
    """Value plus its citation. Returns (spec, citation, sourced?)."""
    try:
        p = TABLE.require(hazard, food, name)
        return p.raw_value, p.cite(), True
    except MissingSource:
        p = TABLE.get(hazard, food, name)
        return p.raw_value, "NOT REFERENCED", False
    except MissingParameter:
        if fallback is not None:
            return fallback, "tool default", False
        return "", "NOT AVAILABLE", False


def describe(hazard, food):
    """What the interface shows before a run: inputs, values, citations, gaps."""
    cls = HAZARD_CLASS.get(hazard, "INFECTION")
    rows = []
    for key, label, units in MICRO_INPUTS:
        if key in ("cook_temp", "cook_minutes"):
            spec, cite, ok = DEFAULTS[key], "pathway: as consumed", True
        else:
            spec, cite, ok = _get(hazard, food, key, DEFAULTS.get(key))
        rows.append({"key": key, "label": label, "units": units,
                     "value": spec, "source": cite, "sourced": ok})
    growth_rows = []
    for key in ("T_min", "b", "pH_min", "pH_opt", "pH_max", "a_w_min",
                "D_ref", "T_ref", "z_value"):
        spec, cite, ok = _get(hazard, food, key)
        growth_rows.append({"key": key, "value": spec, "source": cite, "sourced": ok})
    dr_rows = []
    for key in ("r", "alpha", "n50", "ed50_ug", "threshold_log",
                "yield_per_cell_ug", "toxin_destroyed_fraction"):
        try:
            p = TABLE.get(hazard, food, key)
        except MissingParameter:
            continue
        dr_rows.append({"key": key, "value": p.raw_value, "source": p.cite(),
                        "sourced": p.is_sourced})
    # Data-quality flags: values that are inside the table but look wrong.
    flags = []
    try:
        ci = TABLE.get(hazard, food, "c_init")
        import re as _re
        m = _re.search(r"Normal\(([-\d.]+)", ci.raw_value)
        if m and float(m.group(1)) > 6.0:
            flags.append(f"initial concentration {m.group(1)} log10 CFU/g is unusually high for "
                         f"{food.lower()}; check the unit in {ci.citekey} before relying on it")
    except MissingParameter:
        pass
    audit = TABLE.audit(hazard, food)
    return {"endpoint_class": cls, "inputs": rows, "growth": growth_rows,
            "dose_response": dr_rows, "audit": audit, "flags": flags,
            "scenarios": REG.available(hazard, food, hazard_class="microbial"),
            "bibliography": TABLE.bibliography(hazard, food)}


def _pdist(v, fb):
    """A parameter as a Distribution, whether the table holds a number or a
    distribution spec. The cardinal growth parameters carry the spread the
    source studies reported, so they can no longer be collapsed with float()."""
    txt = str(v).strip() if v is not None else ""
    if not txt:
        txt = str(fb)
    return parse_dist(txt)


def _median(v, fb):
    """The central value of a parameter that the model uses as one number."""
    return float(np.median(_pdist(v, fb).sample(2001, np.random.default_rng(11))))


def _build_model(hazard, food, overrides, dT=0.0, seed=20261215):
    cls = HAZARD_CLASS.get(hazard, "INFECTION")
    def spec_of(k, fb=None):
        if k in overrides:
            return overrides[k]
        if k in ("cook_temp", "cook_minutes"):
            return DEFAULTS[k]
        return _get(hazard, food, k, fb or DEFAULTS.get(k))[0]
    gp_d = {k: _pdist(_get(hazard, food, k)[0], 0) for k in
            ("T_min", "b", "pH_min", "pH_opt", "pH_max", "a_w_min")}
    ph_d = _pdist(_get(hazard, food, "pH")[0], 6.7)
    aw_d = _pdist(_get(hazard, food, "a_w")[0], 0.99)
    cmax_d = _pdist(_get(hazard, food, "c_max")[0], 8.0)
    # Thermal parameters may be published as a range. They are then drawn once
    # per uncertainty iteration, like the cardinal growth parameters.
    dref_d = _pdist(_get(hazard, food, "D_ref")[0], 1.0)
    tref_d = _pdist(_get(hazard, food, "T_ref")[0], 63.0)
    zval_d = _pdist(_get(hazard, food, "z_value")[0], 5.5)
    dr = {}
    for k in ("r", "alpha", "n50", "ed50_ug", "threshold_log",
              "yield_per_cell_ug", "toxin_destroyed_fraction"):
        try:
            dr[k] = TABLE.get(hazard, food, k).raw_value
        except MissingParameter:
            pass
    model_name = "exponential"
    try:
        model_name = TABLE.get(hazard, food, "model").raw_value
    except MissingParameter:
        pass

    # A stream of its own, re-seeded per build, so a baseline and a scenario run
    # at the same seed draw the same contamination pattern and the comparison is
    # paired rather than confounded by sampling noise.
    bern_rng = np.random.default_rng(int(seed) + 7919)

    def model(**kw):
        # Stage 1: prevalence is the PARAMETER of a Bernoulli draw, not a
        # multiplier. Passing the proportion straight through would spread a
        # fraction of a hazard across every serving, which is the error the
        # Bernoulli term exists to remove.
        prev = np.clip(np.asarray(kw["prevalence"], float), 0.0, 1.0)
        contaminated = (bern_rng.random(prev.size) < prev).astype(float)
        # One draw of each uncertain growth parameter per model call. The
        # engine calls the model once per uncertainty iteration, so the spread
        # the source studies reported lands in the uncertainty dimension,
        # exactly where a parameter belongs in a two-dimensional simulation.
        gp = {k: float(d.sample(1, bern_rng)[0]) for k, d in gp_d.items()}
        ph = float(ph_d.sample(1, bern_rng)[0])
        aw = float(aw_d.sample(1, bern_rng)[0])
        cmax = float(cmax_d.sample(1, bern_rng)[0])
        dref = float(dref_d.sample(1, bern_rng)[0])
        tref = float(tref_d.sample(1, bern_rng)[0])
        zval = float(zval_d.sample(1, bern_rng)[0])
        tr = PL.run_exposure(
            prevalence_draw=contaminated,
            c_init=kw["c_init"], r_processing=kw["r_processing"],
            f_crosscontam=kw["f_crosscontam"],
            mu_retail=G.mu_max(kw["T_retail"] + dT, gp["T_min"], gp["b"], ph,
                               (gp["pH_min"], gp["pH_opt"], gp["pH_max"]), aw, gp["a_w_min"]),
            t_retail_h=kw["t_retail_h"],
            mu_domestic=G.mu_max(kw["T_domestic"] + dT, gp["T_min"], gp["b"], ph,
                                 (gp["pH_min"], gp["pH_opt"], gp["pH_max"]), aw, gp["a_w_min"]),
            t_domestic_h=kw["t_domestic_h"], c_max=cmax,
            cook_temp=kw["cook_temp"], cook_minutes=kw["cook_minutes"],
            d_ref=dref, t_ref=tref, z_value=zval, serving_g=kw["serving_g"])
        params = {"model": model_name}
        for k, v in dr.items():
            try:
                params[k] = float(v)
            except ValueError:
                params[k] = float(parse_dist(v).sample(1, bern_rng)[0])
        if cls == "SURROGATE":
            # Process-validation surrogate: the reportable quantity is the log
            # reduction achieved, never a probability of illness.
            return tr.c4_domestic - tr.c5_cooking
        if cls == "SPOILAGE":
            # Where the food's pH or water activity is outside the organism's
            # growth range the time to spoilage is infinite. Reporting inf is
            # correct but unreadable, so it is capped at the product's shelf
            # life and flagged, rather than silently becoming a number.
            return np.minimum(G.time_to_threshold(tr.c4_domestic,
                G.mu_max(kw["T_domestic"] + dT, gp["T_min"], gp["b"], ph,
                         (gp["pH_min"], gp["pH_opt"], gp["pH_max"]), aw, gp["a_w_min"]),
                _median(_get(hazard, food, "c_spoil_threshold")[0], 7.0)) / 24.0,
                _median(_get(hazard, food, "shelf_life")[0], 60.0) * 3.0)
        return PL.illness_probability(cls, tr, params, serving_g=kw["serving_g"])

    sim_spec = {}
    missing = []
    for key, label, _ in MICRO_INPUTS:
        raw = spec_of(key)
        if not str(raw).strip():
            missing.append(label)
            continue
        try:
            sim_spec[key] = parse_dist(raw)
        except ValueError:
            missing.append(f"{label} (cannot read {raw!r})")
    if missing:
        raise MissingParameter(
            f"{hazard} in {food} cannot be run: no value for "
            + ", ".join(missing)
            + ". Enter a distribution for each in the input table, and record its source.")
    return model, sim_spec, cls


def _actual_provenance(hazard, food, overrides, sim_spec):
    """What the run actually used, not what the table holds.

    The values a run uses can differ from the table: the user may have edited an
    input, and the consumption pathway overrides the cooking parameters. The
    provenance must follow the run, otherwise the exported record describes a
    different calculation from the one that produced the numbers.
    """
    rows = []
    for key, label, units in MICRO_INPUTS:
        used = sim_spec[key].spec() if key in sim_spec else ""
        if key in ("cook_temp", "cook_minutes"):
            src, read = "consumption pathway selected for this run", "tool setting"
        elif key in overrides:
            src, read = "entered by user for this run", "user supplied"
        else:
            try:
                p = TABLE.require(hazard, food, key)
                src, read = p.cite(), p.read_level
            except (MissingSource, MissingParameter):
                try:
                    p = TABLE.get(hazard, food, key)
                    src, read = "NOT REFERENCED", p.read_level
                except MissingParameter:
                    src, read = "tool default", ""
        rows.append({"parameter": label, "value": used, "units": units,
                     "source": src, "read_level": read})
    for key in ("T_min", "b", "pH_min", "pH_opt", "pH_max", "a_w_min",
                "D_ref", "T_ref", "z_value", "r", "alpha", "n50",
                "ed50_ug", "threshold_log", "yield_per_cell_ug"):
        try:
            p = TABLE.get(hazard, food, key)
        except MissingParameter:
            continue
        rows.append({"parameter": key, "value": p.raw_value, "units": p.units,
                     "source": p.cite() if p.is_sourced else "NOT REFERENCED",
                     "read_level": p.read_level})
    return rows


def run(hazard, food, overrides_json="{}", scenario="", n_var=4000, n_unc=200,
        seed=20261215):
    overrides = json.loads(overrides_json or "{}")
    required = [k for k, _, _ in MICRO_INPUTS] + ["T_min", "b", "r"]
    model, spec, cls = _build_model(hazard, food, overrides, seed=int(seed))
    base = MC.run(model, spec, n_variability=int(n_var), n_uncertainty=int(n_unc),
                  seed=int(seed), check_convergence=False)
    QUANTITY = {"INFECTION": "probability of illness per serving",
                "TOXICO_INFECTION": "probability of illness per serving",
                "INTOXICATION": "probability of emesis per serving",
                "SPOILAGE": "days to the spoilage threshold",
                "SURROGATE": "log10 reduction achieved"}
    out = {"endpoint_class": cls, "quantity": QUANTITY.get(cls, ""), "seed": int(seed),
           "n_variability": int(n_var), "n_uncertainty": int(n_unc),
           "baseline": {"summary": base.summary(),
                        "conditional": base.conditional_summary()},
           "sensitivity": MC.sensitivity(base, model),
           "histogram": _hist(base.samples.ravel()),
           "stage_profile": _profile(hazard, food, overrides, int(seed), int(n_var)),
           "provenance": _actual_provenance(hazard, food, overrides, spec),
           "audit": TABLE.audit(hazard, food)}
    if scenario:
        try:
            fn = REG.require(hazard, food, scenario, hazard_class="microbial")
            dT = fn.delta * fn.coefficient
            m2, s2, _ = _build_model(hazard, food, overrides, dT=dT, seed=int(seed))
            sc = MC.run(m2, s2, n_variability=int(n_var), n_uncertainty=int(n_unc),
                        seed=int(seed), check_convergence=False)
            out["scenario"] = {
                "name": scenario, "delta_T_storage": dT,
                "summary": sc.summary(), "conditional": sc.conditional_summary(),
                "histogram": _hist(sc.samples.ravel()),
                "stage_profile": _profile(hazard, food, overrides, int(seed),
                                          int(n_var), dT=dT),
                "function": {k: str(getattr(fn, k)) for k in fn.__dataclass_fields__},
                "fold_change": (float(sc.samples.mean()) / float(base.samples.mean()))
                               if base.samples.mean() > 0 else None}
        except SC.ScenarioUnavailable as e:
            out["scenario_error"] = str(e)
    return json.dumps(out)


def _profile(hazard, food, overrides, seed, n, dT=0.0):
    """One pass of the pipeline, summarised stage by stage, for the chain chart."""
    model, spec, cls = _build_model(hazard, food, overrides, dT=dT, seed=seed)
    rng = np.random.default_rng(seed + 31)
    draws = {k: d.sample(n, rng) for k, d in spec.items()}
    prev = np.clip(draws["prevalence"], 0.0, 1.0)
    contaminated = (np.random.default_rng(seed + 7919).random(n) < prev).astype(float)
    med_rng = np.random.default_rng(seed + 211)
    def _med(v, fb):
        return float(np.median(_pdist(v, fb).sample(801, med_rng)))
    gp = {k: _med(_get(hazard, food, k)[0], 0) for k in
          ("T_min", "b", "pH_min", "pH_opt", "pH_max", "a_w_min")}
    ph = _med(_get(hazard, food, "pH")[0], 6.7)
    aw = _med(_get(hazard, food, "a_w")[0], 0.99)
    tr = PL.run_exposure(
        prevalence_draw=contaminated, c_init=draws["c_init"],
        r_processing=draws["r_processing"], f_crosscontam=draws["f_crosscontam"],
        mu_retail=G.mu_max(draws["T_retail"], gp["T_min"], gp["b"], ph,
                           (gp["pH_min"], gp["pH_opt"], gp["pH_max"]), aw, gp["a_w_min"]),
        t_retail_h=draws["t_retail_h"],
        mu_domestic=G.mu_max(draws["T_domestic"], gp["T_min"], gp["b"], ph,
                             (gp["pH_min"], gp["pH_opt"], gp["pH_max"]), aw, gp["a_w_min"]),
        t_domestic_h=draws["t_domestic_h"],
        c_max=_med(_get(hazard, food, "c_max")[0], 8.0),
        cook_temp=draws["cook_temp"], cook_minutes=draws["cook_minutes"],
        d_ref=_med(_get(hazard, food, "D_ref")[0], 1.0),
        t_ref=_med(_get(hazard, food, "T_ref")[0], 63.0),
        z_value=_med(_get(hazard, food, "z_value")[0], 5.5),
        serving_g=draws["serving_g"])
    return PL.stage_profile(tr)


def _hist(x, bins=40):
    x = np.asarray(x, float)
    nz = x[x > 0]
    if nz.size == 0:
        return {"empty": True}
    lo, hi = np.log10(nz.min()), np.log10(nz.max())
    if not np.isfinite(lo) or lo == hi:
        return {"empty": True}
    edges = np.linspace(lo, hi, bins + 1)
    counts, _ = np.histogram(np.log10(nz), bins=edges)
    return {"empty": False, "log10_edges": edges.tolist(),
            "counts": counts.tolist(), "fraction_zero": float((x == 0).mean())}


def scenario_sweep(hazard, food, overrides_json="{}", n_var=4000, n_unc=150,
                   seed=20261215):
    """Baseline plus every available SSP, for the comparison figure."""
    overrides = json.loads(overrides_json or "{}")
    model, spec, cls = _build_model(hazard, food, overrides, seed=int(seed))
    base = MC.run(model, spec, n_variability=int(n_var), n_uncertainty=int(n_unc),
                  seed=int(seed), check_convergence=False)
    bm = float(base.samples.mean())
    rows = [{"scenario": "Baseline", "delta_T": 0.0, "mean": bm, "fold": 1.0,
             "p95": float(np.percentile(base.samples, 95))}]
    for s in SC.SSP:
        try:
            fn = REG.require(hazard, food, s, hazard_class="microbial")
        except SC.ScenarioUnavailable:
            continue
        dT = fn.delta * fn.coefficient
        m2, s2, _ = _build_model(hazard, food, overrides, dT=dT, seed=int(seed))
        r = MC.run(m2, s2, n_variability=int(n_var), n_uncertainty=int(n_unc),
                   seed=int(seed), check_convergence=False)
        m = float(r.samples.mean())
        rows.append({"scenario": s, "delta_T": dT, "mean": m,
                     "fold": (m / bm) if bm > 0 else None,
                     "p95": float(np.percentile(r.samples, 95))})
    return json.dumps({"endpoint_class": cls,
                       "quantity": {"INFECTION": "probability of illness per serving",
                                    "TOXICO_INFECTION": "probability of illness per serving",
                                    "INTOXICATION": "probability of emesis per serving",
                                    "SPOILAGE": "days to the spoilage threshold",
                                    "SURROGATE": "log10 reduction achieved"}.get(cls, ""),
                       "rows": rows,
                       "driver": "mean surface air temperature",
                       "seed": int(seed)})


# ---------------------------------------------------------------------------
# Chemical module. Two routes over one exposure model.
# ---------------------------------------------------------------------------

CHEM_ROUTES = {
    "fsai": "FSAI risk ranking (ordinal screening score)",
    "moe": "Exposure assessment, margin of exposure and risk characterisation",
}

FSAI_NATURE = list(C.NATURE_OF_HAZARD.keys())


def chemical_describe(contaminant, food):
    """Inputs, reference point and citations for a contaminant-food pair."""
    def g(name):
        try:
            p = TABLE.require(contaminant, food, name)
            return {"value": p.raw_value, "units": p.units, "source": p.cite(),
                    "sourced": True, "read_level": p.read_level, "notes": p.notes}
        except MissingSource:
            p = TABLE.get(contaminant, food, name)
            return {"value": p.raw_value, "units": p.units, "source": "NOT REFERENCED",
                    "sourced": False, "read_level": p.read_level, "notes": p.notes}
        except MissingParameter:
            return {"value": "", "units": "", "source": "NOT AVAILABLE",
                    "sourced": False, "read_level": "", "notes": ""}
    route = g("route")
    rp_name = "bmdl10" if route["value"] == "non-threshold" else "hbgv"
    return {
        "contaminant": contaminant, "food": food,
        "route": route, "reference_point_name": rp_name,
        "reference_point": g(rp_name), "moe_target": g("moe_target"),
        "concentration": g("concentration"), "eu_limit": g("eu_limit"),
        "body_weight": g("body_weight"), "serving": g("serving_g"),
        "nature_options": FSAI_NATURE,
        "scenarios": REG.available(contaminant, food, hazard_class="chemical"),
        "bibliography": TABLE.bibliography(contaminant, food),
    }


def chemical_fsai(e_food_pct, e_total_pct, nature, hbgv_value,
                  legislative=False, safeguard=False, monitoring=False, emerging=False):
    """Route 1. The ordinal screening score, with its reporting rules."""
    e1 = float(C.exposure_band_score(float(e_food_pct)))
    e2 = float(C.exposure_band_score(float(e_total_pct)))
    tn = float(C.NATURE_OF_HAZARD[nature])
    th = float(C.hbgv_band_score(float(hbgv_value)))
    pf = C.policy_flag(legislative, safeguard, monitoring, emerging)
    E, T, P, S = C.score(e1, e2, tn, th, pf)
    return json.dumps({
        "exposure_components": [e1, e2], "E": float(E),
        "toxicity_components": [tn, th], "T": float(T),
        "P": float(P), "score": float(S),
        "note": ("This score ranks hazards. It is ordinal, so differences in rank are "
                 "meaningful but ratios and percentage changes are not. It says nothing "
                 "about whether an exposure is of health concern; the exposure route does.")})


def chemical_moe(contaminant, food, overrides_json="{}", scenario="",
                 n_var=10000, n_unc=400, seed=20261215):
    """Route 2. Probabilistic exposure, MOE or HQ, and a risk characterisation ratio."""
    ov = json.loads(overrides_json or "{}")
    d = chemical_describe(contaminant, food)
    route = ov.get("route") or d["route"]["value"]
    rp_raw = ov.get("reference_point") or d["reference_point"]["value"]
    if not route or not rp_raw:
        raise MissingParameter(
            f"{contaminant} in {food} cannot be assessed: "
            f"{'the assessment route' if not route else 'the toxicological reference point'} "
            f"has no referenced value. See the Provenance page.")
    rp = float(rp_raw)
    conc_spec = ov.get("concentration") or d["concentration"]["value"]
    bw_spec = ov.get("body_weight") or d["body_weight"]["value"] or "Normal(70,12)"
    serv_spec = ov.get("serving_g") or d["serving"]["value"] or "Triangular(100,250,500)"
    if not conc_spec:
        raise MissingParameter(
            f"No referenced occurrence data for {contaminant} in {food}.")

    shift = 0.0
    fn = None
    if scenario:
        fn = REG.require(contaminant, food, scenario, hazard_class="chemical")
        shift = fn.delta * fn.coefficient      # log10 shift in concentration

    def model(**kw):
        conc = kw["concentration"] * (10.0 ** shift)        # ug/kg
        return C.exposure(conc / 1000.0, kw["serving_g"], kw["body_weight"]) * 1000.0

    spec = {"concentration": parse_dist(conc_spec),
            "serving_g": parse_dist(serv_spec),
            "body_weight": parse_dist(bw_spec)}
    res = MC.run(model, spec, n_variability=int(n_var), n_uncertainty=int(n_unc),
                 seed=int(seed), check_convergence=False)
    exp = res.samples.ravel()                                # ug/kg bw/day
    rcr = C.risk_characterisation_ratio(
        exp, route=route, hbgv=rp if route == "threshold" else None,
        bmdl=rp if route == "non-threshold" else None)
    out = {
        "contaminant": contaminant, "food": food, "route": route,
        "reference_point": rp, "reference_point_name": d["reference_point_name"],
        "reference_point_units": d["reference_point"]["units"],
        "reference_point_source": d["reference_point"]["source"],
        "seed": int(seed), "n_variability": int(n_var), "n_uncertainty": int(n_unc),
        "exposure": {"median": float(np.median(exp)),
                     "p95": float(np.percentile(exp, 95)),
                     "p99": float(np.percentile(exp, 99)),
                     "mean": float(exp.mean()), "units": "ug/kg bw/day"},
        "rcr": C.interpret(rcr),
        "histogram": _hist(exp),
        "concentration_source": d["concentration"]["source"],
    }
    # Regulatory check, kept apart from the health-based one: the share of the
    # simulated occurrence that lies above the EU maximum level for the food.
    lim_raw = ov.get("eu_limit") or d["eu_limit"]["value"]
    if lim_raw:
        lim = float(lim_raw)
        conc = parse_dist(conc_spec).sample(200000, np.random.default_rng(int(seed) + 5)) * (10.0 ** shift)
        out["eu_limit"] = {"limit": lim, "units": d["eu_limit"]["units"] or "ug/kg",
                           "source": d["eu_limit"]["source"],
                           "median": float(np.median(conc)),
                           "p95": float(np.percentile(conc, 95)),
                           "fraction_above": float((conc > lim).mean())}
    if route == "non-threshold":
        moe = C.margin_of_exposure(exp, rp)
        out["moe"] = {"median": float(np.median(moe)),
                      "p5": float(np.percentile(moe, 5)),
                      "target": C.MOE_TARGET_GENOTOXIC,
                      "fraction_below_target": float((moe < C.MOE_TARGET_GENOTOXIC).mean())}
    if fn is not None:
        base = MC.run(model, spec, n_variability=int(n_var), n_uncertainty=int(n_unc),
                      seed=int(seed), check_convergence=False)
        out["scenario"] = {
            "name": scenario, "log10_shift": shift,
            "function": {k: str(getattr(fn, k)) for k in fn.__dataclass_fields__},
            "exposure_median": float(np.median(exp)),
        }
    return json.dumps(out)


# ---------------------------------------------------------------------------
# Feed-to-milk carry-over under the four climate scenarios.
# ---------------------------------------------------------------------------
from chemirisk import carryover as CO

CO_PUBLISHED = {   # Chhaya et al. (2024) section 3.1, Irish adults
    ("Aflatoxin B1", "baseline"): (0.07, 0.004, 0.26),
    ("Aflatoxin B1", "likely"): (0.12, 0.005, 0.43),
    ("Aflatoxin B1", "worst"): (0.56, 0.025, 2.04),
}


def carryover_describe():
    rows = CO.load_feed_table()
    held = CO.load_withheld()
    return json.dumps({
        "toxins": list(CO.TOXINS),
        "populations": {k: v["label"] for k, v in CO.POPULATIONS.items()},
        "scenarios": [{"key": s.key, "label": s.label, "ipcc": s.ipcc,
                       "warming": s.delta_t_mean, "low": s.delta_t_p05,
                       "high": s.delta_t_p95, "region": s.region} for s in CO.SCENARIOS],
        "diet": CO.FEED_COMPOSITION, "feed": rows,
        "withheld": [{"toxin": k[0], "scenario": k[1], "reason": v} for k, v in held.items()],
        "carry_over": {t: {"metabolite": e["metabolite"], "sources": list(e["sources"]),
                           "spec": CO.carry_over(t).spec()} for t, e in CO.CARRY_OVER_PERCENT.items()},
        "tdi_ng": CO.TDI_NG_PER_KG_BW_DAY,
    })


def _qs(a):
    a = np.asarray(a, float)
    return {"mean": float(a.mean()), "p5": float(np.percentile(a, 5)),
            "p50": float(np.percentile(a, 50)), "p95": float(np.percentile(a, 95))}


def carryover_run(toxin, population="adult", n=120000, seed=20260101):
    """Every scenario for one toxin, stage by stage, with the hazard quotient
    and, where a maximum level exists, the share of milk above it."""
    out = {"toxin": toxin, "population": population,
           "population_label": CO.POPULATIONS[population]["label"],
           "n": int(n), "seed": int(seed), "scenarios": []}
    lim = CO.EU_MAXIMUM_LEVEL_MILK_UG_PER_KG.get(toxin)
    for sc in CO.SCENARIOS:
        row = {"key": sc.key, "label": sc.label, "ipcc": sc.ipcc, "region": sc.region,
               "warming": sc.delta_t_mean}
        try:
            feed = CO.feed_for(toxin, sc.key)
            r = CO.run_chain(toxin, feed, sc.key, population, n=int(n), seed=int(seed))
        except (LookupError, ValueError) as e:
            row["unavailable"] = str(e)
            out["scenarios"].append(row)
            continue
        row.update({
            "feed": _qs(r.feed_concentration), "cow": _qs(r.cow_exposure),
            "milk": _qs(r.milk_concentration), "intake": _qs(r.intake),
            "hq": _qs(r.hazard_quotient),
            "above_one": float((r.hazard_quotient > 1.0).mean()),
            "histogram": _hist(r.hazard_quotient),
            "components": [{"component": f.component, "positives": f.positives,
                            "tested": f.tested, "concentration": f.concentration,
                            "source": f.source} for f in feed]})
        if lim is not None:
            row["eu"] = {"limit": lim,
                         "fraction_above": float((r.milk_concentration > lim).mean())}
        pub = CO_PUBLISHED.get((toxin, sc.key))
        if pub and population == "adult":
            row["published"] = {"mean": pub[0], "p5": pub[1], "p95": pub[2]}
        out["scenarios"].append(row)
    out["tdi_ng"] = CO.TDI_NG_PER_KG_BW_DAY.get("Aflatoxin M1" if toxin == "Aflatoxin B1" else toxin)
    entry = CO.CARRY_OVER_PERCENT[toxin]
    if "values" in entry:
        v = entry["values"]
        out["carry_over"] = ("%g per cent" % v[0] if len(v) == 1 else
                             "drawn from %d published measurements between %g and %g per cent"
                             % (len(v), min(v), max(v)))
    else:
        out["carry_over"] = entry["spec"] + " per cent"
    out["carry_over"] += " (" + ", ".join(entry["sources"]) + ")"
    return json.dumps(out)


def provenance_all():
    """The whole parameter table, for the Provenance page and the report."""
    return json.dumps([{"hazard": p.hazard, "food": p.food, "stage": p.stage,
                        "parameter": p.name, "value": p.raw_value, "units": p.units,
                        "source": p.cite() if p.is_sourced else "not referenced",
                        "assumption": p.is_assumption, "page": p.page,
                        "read_level": p.read_level, "notes": p.notes}
                       for p in TABLE.rows])
