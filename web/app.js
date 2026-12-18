/* CheMiRisk interface. The model is the Python package running in this browser;
   this file moves values in, draws what comes back, and builds the report. */
var $  = function(s){ return document.querySelector(s); };
var $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
var CDN = "https://cdn.jsdelivr.net/pyodide/v0.26.2/full/";
var UI_VERSION = "0.5.0";
var py = null, DESC = null, CHEM = null, SCEN = null, ROUTE = "moe", RUNS = [], LAST = null, PROV = null, COSEL = "baseline", BACK = "home";

/* ---------------- small helpers ---------------- */
var toastTimer = null;
function toast(text, kind){
  var t = $("#toast"); $("#toasttext").textContent = text;
  t.className = "toast show" + (kind ? " " + kind : "");
  clearTimeout(toastTimer);
  if(kind !== "busy") toastTimer = setTimeout(function(){ t.className = "toast"; }, 3800);
}
function engine(text, state){ $("#enginetext").textContent = text; $("#engine").className = "engine" + (state ? " " + state : ""); }
function go(v){
  $$("#menu button").forEach(function(b){ b.removeAttribute("aria-current"); });
  var b = $('#menu button[data-v="' + v + '"]'); if(b) b.setAttribute("aria-current", "page");
  $$(".view").forEach(function(s){ s.classList.remove("on"); });
  $("#v-" + v).classList.add("on");
  window.scrollTo(0, 0);
  if(v === "cmp") renderCompare();
  if(v === "prov") renderProv();
}
function pyjson(expr){ return JSON.parse(py.runPython(expr)); }
function q(s){ return JSON.stringify(String(s)); }
function errLine(e){ return String(e && (e.message || e)).split("\n").filter(function(l){ return l.trim(); }).pop(); }
function fold(title, body, note){
  return '<details class="glass block foldable"><summary><h2>' + title + "</h2><span>Show</span></summary>" +
         (note ? '<p class="note">' + note + "</p>" : "") + body + "</details>";
}
function block(title, body, note, right){
  return '<div class="glass block"><div class="blockhead"><h2>' + title + "</h2>" + (right || "") + "</div>" +
         (note ? '<p class="note">' + note + "</p>" : "") + body + "</div>";
}
function tile(label, value, sub, cls){
  return '<div class="glass tile ' + (cls || "") + '"><span>' + label + "</span><b>" + value + "</b>" + (sub ? "<em>" + sub + "</em>" : "") + "</div>";
}
function table(head, rows){
  return '<div class="tablewrap"><table class="grid"><thead><tr>' +
    head.map(function(h){ return '<th' + (h.n ? ' class="n"' : "") + ">" + h.t + "</th>"; }).join("") + "</tr></thead><tbody>" +
    rows.map(function(r){ return "<tr>" + r.map(function(c, i){ return "<td" + (head[i].n ? ' class="n"' : "") + ">" + c + "</td>"; }).join("") + "</tr>"; }).join("") +
    "</tbody></table></div>";
}
function srcCell(s){
  s = String(s || "");
  var cls = /^assumption/i.test(s) ? "asm" : (/not referenced|not available/i.test(s) ? "no" : "");
  return '<span class="src ' + cls + '">' + esc(s) + "</span>";
}
function doneBanner(title, detail){
  return '<div class="done"><span class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
    "<div><h2>" + title + "</h2><p>" + detail + '</p></div><span class="grow"></span>' +
    '<button class="btn glass small" data-act="add">Add to comparison</button>' +
    '<button class="btn solid small" data-act="report">Open report</button></div>';
}
function showResults(el, html, message){
  el.innerHTML = html;
  el.scrollIntoView({behavior: "smooth", block: "start"});
  el.focus({preventScroll: true});
  toast(message);
}
function busy(btn, label, work, out){
  var old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="spin"></i>' + label;
  toast(label + ". This takes a few seconds.", "busy");
  setTimeout(function(){
    try { work(); }
    catch(e){
      var why = errLine(e).replace(/^[\w.]+(Error|Parameter|Source|Unavailable):\s*/, "");
      if(out) out.innerHTML = '<div class="verdict bad"><b>This run did not start.</b> ' + esc(why) + "</div>";
      toast("The run did not start. The reason is shown on the page.", "bad");
    }
    btn.disabled = false; btn.innerHTML = old;
  }, 70);
}
document.addEventListener("click", function(e){
  var g = e.target.closest("[data-go]");
  if(g){ if(g.dataset.route) setRoute(g.dataset.route); go(g.dataset.go); if(g.dataset.sweep && py) $("#sweep").click(); return; }
  var a = e.target.closest("[data-act]");
  if(a && a.dataset.act === "add") addToCompare();
  if(a && a.dataset.act === "report") openReport();
});
$$("#menu button").forEach(function(b){ b.onclick = function(){ go(b.dataset.v); }; });

/* ---------------- start-up ---------------- */
async function boot(){
  $("#chainfig").innerHTML = '<div class="fig">' + chainHero() + "</div>";
  renderStatic();
  if(typeof loadPyodide !== "function")
    throw new Error("The Python runtime did not load. This page needs cdn.jsdelivr.net.");
  engine("Starting Python");
  py = await loadPyodide({indexURL: CDN});
  engine("Loading NumPy");
  await py.loadPackage(["numpy"]);
  engine("Loading the model");
  var payload = await (await fetch("payload.json")).json();
  var ROOT = "/chemirisk";
  py.FS.mkdirTree(ROOT);
  Object.keys(payload).forEach(function(rel){
    var full = ROOT + "/" + rel;
    py.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
    py.FS.writeFile(full, payload[rel]);
  });
  py.runPython("import sys, os\nsys.path.insert(0, '" + ROOT + "')\nos.chdir('" + ROOT + "')\nimport app, chemirisk");
  var mv = py.runPython("chemirisk.__version__");
  $("#ver").textContent = "model " + mv + ", interface " + UI_VERSION;
  py.runPython("list(app.HAZARD_CLASS.keys())").toJs().forEach(function(h){ $("#hz").add(new Option(h, h)); });
  py.runPython("list(app.FOODS)").toJs().forEach(function(f){ $("#fd").add(new Option(f, f)); });
  py.runPython("list(app.PATHWAYS.keys())").toJs().forEach(function(p){ $("#pw").add(new Option(p, p)); });
  SCEN = pyjson("app.scenarios_describe()");
  PROV = pyjson("app.provenance_all()");
  $("#st-ref").textContent = PROV.filter(function(r){ return !r.assumption; }).length;
  $("#st-asm").textContent = PROV.filter(function(r){ return r.assumption; }).length;
  $("#scenfig").innerHTML = '<div class="fig">' + scenFig([{label: "Baseline", ipcc: "today", warming: 0, low: 0, high: 0, region: "no change to storage"}].concat(SCEN.map(function(s){
    return {label: s.scenario, ipcc: s.reference + " to " + s.horizon, warming: s.air, low: Math.max(0, s.air - 1.645 * s.sd), high: s.air + 1.645 * s.sd, region: "storage +" + fmt(s.storage, 2) + " \u00b0C"}; }))) + "</div>";
  ["run", "sweep", "crun"].forEach(function(id){ $("#" + id).disabled = false; });
  refresh(); renderChemControls();
  engine("Model ready", "ready");
  setTimeout(renderValidation, 300);
}

/* ---------------- microbial ---------------- */
var ENDPOINT_TEXT = {
  INFECTION: "Result: the chance of illness from one serving.",
  TOXICO_INFECTION: "Result: the chance of illness from one serving.",
  INTOXICATION: "Result: the chance of vomiting from one serving, from toxin formed in the food.",
  SPOILAGE: "A spoilage organism. Result: days until the food spoils, not a chance of illness.",
  SURROGATE: "A harmless stand-in for Listeria. Result: the log reduction achieved, not a chance of illness."
};
function refresh(){
  if(!py) return;
  var h = $("#hz").value, f = $("#fd").value;
  DESC = pyjson("import json; json.dumps(app.describe(" + q(h) + ", " + q(f) + "))");
  $("#cls").innerHTML = ENDPOINT_TEXT[DESC.endpoint_class] || "";
  var sc = $("#sc"); sc.innerHTML = '<option value="">Baseline only</option>';
  DESC.scenarios.forEach(function(s){ sc.add(new Option(s, s)); });
  $("#inputs tbody").innerHTML = DESC.inputs.map(function(r){
    return "<tr><td>" + r.label + '</td><td><input type="text" aria-label="' + esc(r.label) + '" data-k="' + r.key + '" data-o="' + esc(r.value) + '" value="' + esc(r.value) + '"></td>' +
           '<td class="unit">' + r.units + "</td><td>" + srcCell(r.source) + "</td></tr>";
  }).join("");
  var a = DESC.audit;
  $("#gate").textContent = a.sourced + " of " + a.total + " values for this pair carry a source";
  $("#out").innerHTML = "";
}
$("#hz").onchange = refresh; $("#fd").onchange = refresh;
$("#inputs").addEventListener("input", function(e){
  if(e.target.dataset.k) e.target.classList.toggle("changed", e.target.value.trim() !== e.target.dataset.o);
});
function overrides(){
  /* Only values the user changed are sent, so the record of the run keeps the
     citation for everything else. */
  var o = {};
  $$("#inputs input[data-k]").forEach(function(i){ var v = i.value.trim(); if(v && v !== i.dataset.o) o[i.dataset.k] = v; });
  var pw = pyjson("import json; json.dumps(app.PATHWAYS[" + q($("#pw").value) + "])");
  Object.keys(pw).forEach(function(k){ o[k] = pw[k]; });
  return o;
}
function ci(o){ return fmt(o.ci_lo) + " to " + fmt(o.ci_hi); }
function pctRows(sum){
  return Object.keys(sum).filter(function(k){ return sum[k] && sum[k].median !== undefined; }).map(function(k){
    var lab = k === "mean" ? "Mean" : k.replace("p", "") + "th percentile";
    return [lab, fmt(sum[k].median), fmt(sum[k].ci_lo), fmt(sum[k].ci_hi)];
  });
}
var PCT_HEAD = [{t: "Statistic"}, {t: "Estimate", n: 1}, {t: "95% uncertainty interval, low", n: 1}, {t: "95% uncertainty interval, high", n: 1}];

$("#run").onclick = function(){
  var h = $("#hz").value, f = $("#fd").value, sc = $("#sc").value, ov = overrides();
  busy($("#run"), "Running the assessment", function(){
    var r = pyjson("app.run(" + q(h) + ", " + q(f) + ", " + q(JSON.stringify(ov)) + ", " + q(sc) + ", " +
      (+$("#nv").value) + ", " + (+$("#nu").value) + ", " + (+$("#sd").value) + ")");
    var nm = {}; DESC.inputs.forEach(function(i){ nm[i.key] = i.label; });
    LAST = {kind: "micro", hazard: h, food: f, pathway: $("#pw").value, scenario: sc, names: nm, result: r};
    renderMicro(r);
  }, $("#out"));
};
function renderMicro(r){
  var L = LAST, s = r.baseline.summary, c = r.baseline.conditional, S = r.scenario;
  var names = {}; DESC.inputs.forEach(function(i){ names[i.key] = i.label; });
  var html = doneBanner("Assessment complete",
    esc(L.hazard) + " in " + L.food.toLowerCase() + ", " + L.pathway.toLowerCase() + ". " +
    r.n_variability.toLocaleString() + " servings \u00d7 " + r.n_uncertainty + " uncertainty runs, seed " + r.seed + ".");
  var t = tile("Mean " + r.quantity, fmt(s.mean.median), "95% interval " + ci(s.mean));
  if(c && c.p50) t += tile("In a contaminated serving, median", fmt(c.p50.median), "95% interval " + ci(c.p50));
  if(c && c.fraction_nonzero !== undefined) t += tile("Servings carrying the hazard", pct(c.fraction_nonzero), "of all simulated servings");
  if(S && S.fold_change) t += tile("Under " + S.name, "\u00d7 " + fmt(S.fold_change, 3), "mean result against the baseline, storage +" + fmt(S.delta_T_storage, 2) + " \u00b0C", "warm");
  html += '<div class="tiles">' + t + "</div>";
  if(r.scenario_error) html += '<div class="verdict warn">' + esc(r.scenario_error) + "</div>";
  var key = '<div class="key"><span><i class="k base"></i>Baseline</span>' + (S ? '<span><i class="k warm"></i>' + S.name + "</span>" : "") + "</div>";
  html += block("How the hazard moves through the chain", '<div class="fig">' + profileChart(r.stage_profile, S && S.stage_profile) + "</div>",
    "The line is the median of contaminated servings. The band runs from the 5th to the 95th percentile.", key);
  html += block("Spread of the result", '<div class="fig">' + histChart(r.histogram, S && S.histogram, {xlabel: r.quantity}) + "</div>",
    "How the result varies between servings that carry the hazard.", key);
  html += block("What drives it", '<div class="fig">' + tornado(r.sensitivity, names) + "</div>",
    "Inputs ranked by how strongly they move the result. Teal raises it, amber lowers it.");
  html += block("Result across all servings", table(PCT_HEAD, pctRows(s)),
    "Each row is a statistic across servings; the interval shows how far it moves across the uncertainty runs. Servings with no hazard give zero, so the lower percentiles are zero. The mean is the figure that scales to a population.");
  if(c && c.p50) html += block("Result in contaminated servings only", table(PCT_HEAD, pctRows(c)));
  if(S) html += block("Under " + S.name, table(PCT_HEAD, pctRows(S.summary)),
    "The scenario raises retail and home storage temperature by " + fmt(S.delta_T_storage, 2) + " \u00b0C and changes nothing else.");
  html += fold("Values this run used", table(
    [{t: "Parameter"}, {t: "Value"}, {t: "Units"}, {t: "Source"}, {t: "How it was read"}],
    r.provenance.map(function(p){ return [esc(p.parameter), "<code>" + esc(p.value) + "</code>", '<span class="unit">' + esc(p.units) + "</span>", srcCell(p.source), '<span class="unit">' + esc(p.read_level) + "</span>"]; })),
    "Every parameter with the publication it came from.");
  showResults($("#out"), html, "Assessment complete. Results are below.");
}
$("#sweep").onclick = function(){
  var h = $("#hz").value, f = $("#fd").value, ov = overrides();
  busy($("#sweep"), "Running every scenario", function(){
    var r = pyjson("app.scenario_sweep(" + q(h) + ", " + q(f) + ", " + q(JSON.stringify(ov)) + ", " +
      Math.min(+$("#nv").value, 4000) + ", 150, " + (+$("#sd").value) + ")");
    LAST = {kind: "sweep", hazard: h, food: f, pathway: $("#pw").value, result: r};
    var html = doneBanner("All scenarios complete", esc(h) + " in " + f.toLowerCase() + ", baseline and " + (r.rows.length - 1) + " climate scenarios.");
    html += block("Mean result by scenario", '<div class="fig">' + rangeChart(r.rows.map(function(x, i){
        return {label: x.scenario, sub: i ? "storage +" + fmt(x.delta_T, 2) + " \u00b0C" : "today", mean: x.mean, warm: i > 0}; }), {xlabel: "mean " + r.quantity}) + "</div>",
      "Each scenario warms storage through the same documented function. The driver is " + r.driver + ".");
    html += block("Numbers", table([{t: "Scenario"}, {t: "Storage warming, \u00b0C", n: 1}, {t: "Mean", n: 1}, {t: "95th percentile", n: 1}, {t: "Against baseline", n: 1}],
      r.rows.map(function(x){ return [x.scenario, fmt(x.delta_T, 2), fmt(x.mean), fmt(x.p95), x.fold ? "\u00d7 " + fmt(x.fold, 3) : "\u2013"]; })));
    showResults($("#out"), html, "All scenarios complete. Results are below.");
  }, $("#out"));
};

/* ---------------- chemical ---------------- */
var CHEMICALS = ["Aflatoxin M1", "Ochratoxin A", "Deoxynivalenol", "Fumonisins", "T-2 and HT-2 toxins", "Zearalenone"];
var ROUTE_INTRO = {
  moe: "Starts from the level measured in the food. Exposure is compared with a health-based value, and the level itself with the EU maximum level where one exists.",
  fsai: "The Food Safety Authority of Ireland screening score. It ranks hazards against each other and says nothing about whether an exposure is of concern."
};
function setRoute(r){
  ROUTE = r;
  $$("#routepills button").forEach(function(x){ x.setAttribute("aria-pressed", x.dataset.r === r ? "true" : "false"); });
  if(py) renderChemControls();
}
$$("#routepills button").forEach(function(b){ b.onclick = function(){ setRoute(b.dataset.r); }; });
function opt(list, sel){ return list.map(function(x){ return '<option' + (x === sel ? " selected" : "") + ">" + x + "</option>"; }).join(""); }
function fld(id, label, value){ return '<label for="' + id + '">' + label + '</label><input type="text" id="' + id + '" value="' + esc(value || "") + '">'; }
function renderChemControls(){
  var c = "", f = ($("#cfd") && $("#cfd").value) || "Milk", z = ($("#chz") && $("#chz").value) || "Aflatoxin M1";
  {
    c = '<label for="chz">Contaminant</label><select id="chz">' + opt(CHEMICALS, z) + "</select>" +
        '<label for="cfd">Dairy food</label><select id="cfd">' + opt(["Milk", "Cheese", "Cream", "Butter"], f) + "</select>";
    CHEM = pyjson("import json; json.dumps(app.chemical_describe(" + q(z) + ", " + q(f) + "))");
    if(ROUTE === "moe"){
      var rp = CHEM.reference_point_name === "bmdl10" ? "BMDL10" : "Health-based guidance value";
      c += fld("cconc", "Level in the food (" + (CHEM.concentration.units || "ug/kg") + ")", CHEM.concentration.value) +
           fld("cserv", "Amount eaten (g per day)", CHEM.serving.value || "Triangular(100, 250, 500)") +
           fld("cbw", "Body weight (kg)", CHEM.body_weight.value || "Normal(70, 12)") +
           fld("crp", rp + " (" + (CHEM.reference_point.units || "ug/kg bw/day") + ")", CHEM.reference_point.value) +
           fld("clim", "EU maximum level (" + (CHEM.eu_limit.units || "ug/kg") + ")", CHEM.eu_limit.value) +
           '<label for="csc">Climate scenario</label><select id="csc"><option value="">Baseline only</option>' +
           CHEM.scenarios.map(function(s){ return "<option>" + s + "</option>"; }).join("") + "</select>";
      var miss = [];
      if(!CHEM.concentration.value) miss.push("a measured level");
      if(!CHEM.reference_point.value) miss.push("a reference value");
      if(miss.length) c += '<p class="hint">No referenced ' + miss.join(" or ") + " for this pair yet. Enter one to run it.</p>";
    } else {
      c += '<label for="ef">Exposure from this food, % of guidance value</label><input type="number" id="ef" value="22" min="0">' +
           '<label for="et">Exposure from the whole diet, % of guidance value</label><input type="number" id="et" value="12" min="0">' +
           '<label for="nat">Nature of the hazard</label><select id="nat">' + opt(CHEM.nature_options, "genotoxic carcinogen") + "</select>" +
           fld("hb", "Guidance value (mg/kg bw/day)", "0.0000004") +
           '<label class="check"><input type="checkbox" id="pl"> Legal limit exists</label>' +
           '<label class="check"><input type="checkbox" id="ps"> Safeguard measure in place</label>' +
           '<label class="check"><input type="checkbox" id="pm"> Monitoring recommended</label>' +
           '<label class="check"><input type="checkbox" id="pe"> Emerging risk</label>';
    }
  }
  $("#chemcontrols").innerHTML = c;
  $("#chemintro").innerHTML = '<div class="glass block"><div class="blockhead"><h2>' +
    {moe: "Exposure in food", fsai: "FSAI ranking"}[ROUTE] + '</h2></div><p class="note" style="margin:0">' + ROUTE_INTRO[ROUTE] + "</p></div>";
  $("#chemout").innerHTML = "";
  if($("#chz")) $("#chz").onchange = renderChemControls;
  if($("#cfd")) $("#cfd").onchange = renderChemControls;
}
$("#crun").onclick = function(){
  busy($("#crun"), "Running the assessment", function(){
    if(ROUTE === "moe"){
      var c = $("#chz").value, f = $("#cfd").value;
      var ov = {concentration: $("#cconc").value.trim(), serving_g: $("#cserv").value.trim(), body_weight: $("#cbw").value.trim(),
                reference_point: $("#crp").value.trim(), eu_limit: $("#clim").value.trim()};
      var m = pyjson("app.chemical_moe(" + q(c) + ", " + q(f) + ", " + q(JSON.stringify(ov)) + ", " + q($("#csc").value) + ", 10000, 300, 20261215)");
      LAST = {kind: "moe", contaminant: c, food: f, inputs: ov, result: m};
      renderMoe(m);
    } else {
      var c2 = $("#chz").value, f2 = $("#cfd").value;
      var s = pyjson("app.chemical_fsai(" + (+$("#ef").value) + ", " + (+$("#et").value) + ", " + q($("#nat").value) + ", " + parseFloat($("#hb").value) + ", " +
        ["pl", "ps", "pm", "pe"].map(function(i){ return $("#" + i).checked ? "True" : "False"; }).join(", ") + ")");
      LAST = {kind: "fsai", contaminant: c2, food: f2, result: s};
      var html = doneBanner("Score calculated", esc(c2) + " in " + f2.toLowerCase() + ".");
      html += '<div class="tiles">' + tile("FSAI score", fmt(s.score, 4), "exposure \u00d7 toxicity + policy") + tile("Exposure, E", s.E, "food " + s.exposure_components[0] + " + diet " + s.exposure_components[1]) +
        tile("Toxicity, T", s.T, "nature " + s.toxicity_components[0] + " + guidance value " + s.toxicity_components[1]) + tile("Policy, P", s.P, "flags ticked") + "</div>";
      html += '<div class="verdict">' + esc(s.note) + "</div>";
      showResults($("#chemout"), html, "Score calculated. Result is below.");
    }
  }, $("#chemout"));
};
function renderMoe(m){
  var nt = m.route === "non-threshold", pf = m.potency_factor;
  var html = doneBanner("Assessment complete", esc(m.contaminant) + " in " + m.food.toLowerCase() + ", " + m.n_variability.toLocaleString() + " individuals \u00d7 " + m.n_uncertainty + " uncertainty runs, seed " + m.seed + ".");
  var t = tile("Median exposure", fmt(m.exposure.median), m.exposure.units + (pf !== 1 ? ", as measured" : "")) + tile("95th percentile exposure", fmt(m.exposure.p95), m.exposure.units);
  if(nt && m.moe) t += tile("Median margin of exposure", fmt(m.moe.median, 3), "5th percentile " + fmt(m.moe.p5, 3), m.moe.fraction_below_target > .5 ? "bad" : "") +
                       tile("Margin of exposure below 10,000", pct(m.moe.fraction_below_target), "of simulated exposures", m.moe.fraction_below_target >= .05 ? "bad" : "ok");
  else t += tile("Above the guidance value", pct(m.rcr.p_exceed), "of simulated exposures", m.rcr.p_exceed >= .05 ? "bad" : "ok");
  if(m.eu_limit) t += tile("Food levels above the EU maximum", pct(m.eu_limit.fraction_above), "limit " + m.eu_limit.limit + " " + m.eu_limit.units, m.eu_limit.fraction_above >= .05 ? "bad" : "ok");
  html += '<div class="tiles">' + t + "</div>";
  var warn = nt ? (m.moe && m.moe.fraction_below_target >= .05) : m.rcr.p_exceed >= .05;
  html += '<div class="verdict' + (warn ? " warn" : "") + '"><b>Health-based check:</b> ' + esc(m.rcr.status) + ". Reference point: " +
    m.reference_point_name.toUpperCase() + " " + m.reference_point + " " + esc(m.reference_point_units) + " (" + esc(m.reference_point_source) + ")." +
    (pf !== 1 ? " Exposure is multiplied by a relative potency factor of " + pf + " before the comparison (" + esc(m.potency_source) + ")." : "") +
    (m.eu_limit ? "<br><b>Regulatory check:</b> " + pct(m.eu_limit.fraction_above) + " of simulated levels in the food lie above the EU maximum level (" + esc(m.eu_limit.source) + ")." : "") +
    "<br>Both figures are shares of simulated values. Neither is a count of illness cases or of non-compliant products on the market, and the two checks are not combined.</div>";
  html += block("Spread of exposure", '<div class="fig">' + histChart(m.histogram, null, {xlabel: "exposure as measured, " + m.exposure.units,
    lines: nt ? [] : [{x: m.reference_point, label: "guidance value"}]}) + "</div>");
  var rows = [["Exposure, median", fmt(m.exposure.median)], ["Exposure, mean", fmt(m.exposure.mean)], ["Exposure, 95th percentile", fmt(m.exposure.p95)], ["Exposure, 99th percentile", fmt(m.exposure.p99)]];
  if(pf !== 1) rows.push(["Potency-adjusted exposure, median", fmt(m.exposure_equivalent.median)], ["Potency-adjusted exposure, 95th percentile", fmt(m.exposure_equivalent.p95)]);
  if(m.moe) rows.push(["Margin of exposure, median", fmt(m.moe.median, 3)], ["Margin of exposure, 5th percentile", fmt(m.moe.p5, 3)]);
  rows.push(["Risk characterisation ratio, median", fmt(m.rcr.median)], ["Risk characterisation ratio, 95th percentile", fmt(m.rcr.p95)]);
  if(m.scenario) rows.push(["Scenario " + m.scenario.name + ", shift in level", "+" + fmt(m.scenario.log10_shift, 2) + " log\u2081\u2080"]);
  html += block("Numbers", table([{t: "Quantity"}, {t: "Value", n: 1}], rows), "Exposure in " + m.exposure.units + ". Occurrence data: " + esc(m.concentration_source) + ". The risk characterisation ratio is a screening ratio, where 1 marks the reference; it is not a probability of illness.");
  showResults($("#chemout"), html, "Assessment complete. Results are below.");
}

/* ---------------- comparison ---------------- */
function addToCompare(){
  if(!LAST) return;
  var r = LAST.result, e = null;
  if(LAST.kind === "micro") e = {group: r.quantity, label: LAST.hazard + ", " + LAST.food.toLowerCase(), sub: "baseline, " + LAST.pathway.toLowerCase() + ", mean per serving, seed " + r.seed, mean: r.baseline.summary.mean.median, p5: r.baseline.summary.mean.ci_lo, p95: r.baseline.summary.mean.ci_hi};
  if(LAST.kind === "sweep") e = {group: r.quantity, label: LAST.hazard + ", " + LAST.food.toLowerCase(), sub: "baseline, " + LAST.pathway.toLowerCase() + ", mean per serving, seed " + r.seed, mean: r.rows[0].mean};
  if(LAST.kind === "moe") e = {group: "risk characterisation ratio", label: LAST.contaminant + ", " + LAST.food.toLowerCase(), sub: "exposure in food, median" + (r.potency_factor !== 1 ? ", potency-adjusted" : ""), mean: r.rcr.median};
  if(LAST.kind === "fsai") e = {group: "FSAI ordinal score", label: LAST.contaminant + ", " + LAST.food.toLowerCase(), sub: "ordinal: rank only", mean: r.score};
  if(e) RUNS.push(e);
  toast("Added. " + RUNS.length + " result" + (RUNS.length > 1 ? "s" : "") + " in Compare.");
}
function renderCompare(){
  if(!RUNS.length){ $("#cmpout").innerHTML = '<div class="glass block"><p class="note" style="margin:0">Nothing here yet. Run an assessment, then choose \u201cAdd to comparison\u201d on its results.</p></div>'; return; }
  var groups = {}; RUNS.forEach(function(r){ (groups[r.group] = groups[r.group] || []).push(r); });
  $("#cmpout").innerHTML = '<div class="sheet">' + Object.keys(groups).map(function(g){
    var rows = groups[g].slice().sort(function(a, b){ return b.mean - a.mean; });
    return block(g.charAt(0).toUpperCase() + g.slice(1), '<div class="fig">' + rangeChart(rows, {xlabel: g, ref: /quotient|ratio/.test(g) ? 1 : null, refLabel: "reference reached"}) + "</div>" +
      table([{t: "Rank", n: 1}, {t: "Run"}, {t: "Scenario, population and statistic"}, {t: "Value", n: 1}, {t: "Range", n: 1}], rows.map(function(r, i){ return [i + 1, esc(r.label), '<span class="unit">' + esc(r.sub || "") + "</span>", fmt(r.mean), r.p5 > 0 && r.p95 > 0 ? fmt(r.p5) + " to " + fmt(r.p95) : "\u2013"]; })),
      "Ranked from highest to lowest. Results that measure different things are never placed on one scale.");
  }).join("") + '<div><button class="btn glass" id="cmpclear">Clear the comparison</button></div></div>';
  $("#cmpclear").onclick = function(){ RUNS = []; renderCompare(); };
}

/* ---------------- sources and references ---------------- */
var PARAM_NAMES = {prevalence: "Prevalence", c_init: "Initial level", c_max: "Maximum population", shelf_life: "Shelf life", serving_g: "Serving size",
  T_min: "Minimum growth temperature", b: "Growth rate coefficient b", pH_min: "Minimum pH", pH_opt: "Optimum pH", pH_max: "Maximum pH", a_w_min: "Minimum water activity",
  pH: "pH of the food", a_w: "Water activity of the food", D_ref: "D value", T_ref: "Reference temperature", z_value: "z value", r: "Dose-response r", alpha: "Dose-response \u03b1",
  n50: "Dose-response N50", hbgv: "Health-based guidance value", bmdl10: "BMDL10", eu_limit: "EU maximum level", potency_factor: "Relative potency factor",
  concentration: "Level in food", body_weight: "Body weight", T_retail: "Retail temperature", T_domestic: "Home fridge temperature", moe_target: "Margin of exposure target",
  route: "Assessment route", model: "Dose-response model", endpoint_class: "Endpoint", frequency_per_year: "Eating occasions per year"};
function unitText(u){ return esc(String(u || "").replace(/^-$/, "").replace(/ug/g, "\u00b5g").replace(/degC/g, "\u00b0C").replace(/log10/g, "log\u2081\u2080").replace(/bw/g, "body weight")); }
function refCell(r){
  if(r.assumption) return '<span class="src asm">Model assumption</span>';
  if(!r.refs.length) return '<span class="src no">Source verification pending</span>';
  return r.refs.map(function(x){
    return x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener" title="' + esc(x.citation) + '">' + esc(x.label) + "</a>" : '<span title="' + esc(x.citation) + '">' + esc(x.label) + "</span>";
  }).join("; ") + (r.locator ? ', <span class="unit">' + esc(r.locator) + "</span>" : "");
}
function useCell(r){
  var n = r.assumption ? (r.basis + (r.note ? ". " + r.note : "")) : (r.note || "\u2014");
  var tag = r.evidence === "Cited, verification pending" ? '<span class="pill warm">Source verification pending</span> ' : "";
  return tag + '<span class="usenote">' + esc(n) + "</span>";
}
function renderProv(){
  if(!PROV) return;
  if(!$("#provq")){
    var hz = {}, fd = {}; PROV.forEach(function(r){ hz[r.hazard] = 1; fd[r.food] = 1; });
    var sel = function(id, label, all, list){ return '<select id="' + id + '" aria-label="' + label + '"><option value="">' + all + "</option>" + list.map(function(h){ return '<option value="' + esc(h) + '">' + (h === "*" ? "Applies to all" : esc(h)) + "</option>"; }).join("") + "</select>"; };
    $("#provbody").innerHTML = '<div class="tools"><input id="provq" type="search" placeholder="Search a hazard, parameter, author or DOI" aria-label="Search the sources">' +
      sel("provf", "Food", "All foods", Object.keys(fd).sort()) + sel("provh", "Hazard", "All hazards", Object.keys(hz).sort()) +
      sel("provk", "Evidence", "All evidence", ["Cited", "Cited, verification pending", "Model assumption"]) +
      '<button class="btn glass small" id="provcsv">Download CSV</button><button class="btn glass small" id="provbib">Download BibTeX</button></div>' +
      '<div class="glass block"><div class="blockhead"><h2>Model inputs</h2><span class="quiet" id="provn"></span></div><div id="provt"></div></div>' +
      '<div class="glass block" style="margin-top:18px"><div class="blockhead"><h2>Bibliography</h2><span class="quiet" id="bibn"></span></div><ol class="bib" id="bib"></ol></div>';
    ["provq", "provf", "provh", "provk"].forEach(function(i){ $("#" + i).oninput = drawProv; });
    $("#provcsv").onclick = function(){
      var q2 = function(v){ return '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"'; };
      var csv = ["Food,Hazard,Parameter,Model input,Unit,Reference,Link,Locator,Evidence,Use in model"].concat(provRows().map(function(r){
        return [r.food, r.hazard, r.parameter, r.value, r.units, r.assumption ? "Model assumption" : r.refs.map(function(x){ return x.citation || x.label; }).join("; "),
                r.refs.map(function(x){ return x.url; }).join(" "), r.locator, r.evidence, r.assumption ? r.basis + ". " + r.note : r.note].map(q2).join(","); })).join("\n");
      save("CheMiRisk sources.csv", csv, "text/csv");
    };
    $("#provbib").onclick = function(){
      var done = {}, out = [];
      PROV.forEach(function(r){ r.refs.forEach(function(x){
        if(!x.citation || done[x.key]) return; done[x.key] = 1;
        var m = x.citation.match(/^(.*?)\s*\((\d{4})\)\.?\s*(.*)$/) || [0, "", "", x.citation];
        out.push("@misc{" + x.key.replace(/[^A-Za-z0-9_]/g, "") + ",\n  author = {" + m[1].replace(/;\s*/g, " and ") + "},\n  year = {" + m[2] + "},\n  title = {" + m[3].replace(/[{}]/g, "") + "}" + (x.url ? ",\n  url = {" + x.url + "}" : "") + "\n}"); }); });
      save("CheMiRisk references.bib", out.join("\n\n"), "text/plain");
    };
    var seen = {}, bib = [];
    PROV.forEach(function(r){ r.refs.forEach(function(x){ if(x.citation && !seen[x.key]){ seen[x.key] = 1; bib.push(x); } }); });
    bib.sort(function(a2, b2){ return a2.citation.localeCompare(b2.citation); });
    $("#bibn").textContent = bib.length + " references";
    $("#bib").innerHTML = bib.map(function(x){ return "<li>" + esc(x.citation) + (x.url ? ' <a href="' + esc(x.url) + '" target="_blank" rel="noopener">Open source</a>' : "") + (x.lead ? ' <span class="pill warm">Link proposed in review, not yet checked</span>' : "") + "</li>"; }).join("");
  }
  drawProv();
}
function provRows(){
  var s = $("#provq").value.toLowerCase(), f = $("#provf").value, h = $("#provh").value, k = $("#provk").value;
  return PROV.filter(function(r){
    if(f && r.food !== f) return false;
    if(h && r.hazard !== h) return false;
    if(k && r.evidence !== k) return false;
    return !s || (r.hazard + " " + r.food + " " + r.parameter + " " + (PARAM_NAMES[r.parameter] || "") + " " + r.note + " " + r.refs.map(function(x){ return x.label + " " + x.citation + " " + x.url; }).join(" ")).toLowerCase().indexOf(s) >= 0;
  });
}
function drawProv(){
  var rows = provRows();
  $("#provn").textContent = rows.length + " of " + PROV.length + " inputs";
  $("#provt").innerHTML = table([{t: "Food"}, {t: "Hazard"}, {t: "Parameter"}, {t: "Model input"}, {t: "Unit"}, {t: "Reference"}, {t: "Use in model"}],
    rows.slice(0, 400).map(function(r){ return [r.food === "*" ? "All" : esc(r.food), r.hazard === "*" ? "All" : "<i>" + esc(r.hazard) + "</i>",
      '<span title="' + esc(r.parameter) + '">' + esc(PARAM_NAMES[r.parameter] || r.parameter.replace(/_/g, " ")) + "</span>", r.value === "" ? '<span class="unit">not set</span>' : "<code>" + esc(r.value) + "</code>",
      '<span class="unit">' + unitText(r.units) + "</span>", refCell(r), useCell(r)]; }));
}
function save(name, text, type){
  try {
    var a2 = document.createElement("a"); a2.href = URL.createObjectURL(new Blob([text], {type: type}));
    a2.download = name; document.body.appendChild(a2); a2.click(); a2.remove(); toast("Downloaded " + name + ".");
  } catch(e){ toast("Downloading is not available in this preview.", "bad"); }
}

/* ---------------- climate scenarios, shown under Methods ---------------- */
function renderValidation(){
  try {
    $("#validation").innerHTML = '<div class="glass block" style="max-width:860px;margin:0 auto 18px"><div class="blockhead"><h2>Climate scenarios</h2></div>' +
      '<p class="note">A scenario changes one declared input and nothing else, and its result is always shown beside the baseline. For microbial hazards, a share of the change in air temperature is added to retail and home storage temperature, and growth then follows the same model as the baseline. For aflatoxin M1 in milk, the level in the food is shifted on the log scale. The values below are illustrative settings, labelled as model assumptions, and can be replaced with a projection of your choice.</p>' +
      table([{t: "Scenario"}, {t: "Period"}, {t: "Air warming, \u00b0C", n: 1}, {t: "Share reaching storage", n: 1}, {t: "Storage warming, \u00b0C", n: 1}, {t: "Aflatoxin M1 shift, log\u2081\u2080", n: 1}],
        SCEN.map(function(s){ return [s.scenario, s.reference + " to " + s.horizon, "+" + s.air, s.k, "+" + fmt(s.storage, 2), s.afm1_log10 === null ? "\u2013" : "+" + s.afm1_log10]; })) + "</div>";
  } catch(e){}
}

/* ---------------- report ---------------- */
function openReport(){
  if(!LAST) return;
  BACK = $(".view.on").id.replace("v-", "");
  $("#reportbody").innerHTML = buildReport(LAST);
  go("report"); toast("Report ready.");
}
function rtable(head, rows){
  return "<table><thead><tr>" + head.map(function(h){ return "<th" + (h.n ? ' class="n"' : "") + ">" + h.t + "</th>"; }).join("") + "</tr></thead><tbody>" +
    rows.map(function(r){ return "<tr>" + r.map(function(c, i){ return "<td" + (head[i].n ? ' class="n"' : "") + ">" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
}
function buildReport(L){
  var r = L.result, n = 0, sec = function(t){ n++; return "<h2><span>" + n + "</span>" + t + "</h2>"; };
  var when = new Date().toLocaleDateString("en-IE", {day: "numeric", month: "long", year: "numeric"});
  var title, body = "";
  var kv = function(a){ return '<div class="kv">' + a.map(function(x){ return "<div><span>" + x[0] + "</span><b>" + x[1] + "</b></div>"; }).join("") + "</div>"; };
  if(L.kind === "micro"){
    var s = r.baseline.summary, c = r.baseline.conditional, S = r.scenario;
    title = L.hazard + " in " + L.food.toLowerCase();
    body += sec("Question") + "<p>What is the " + r.quantity + " for " + esc(L.hazard) + " in " + L.food.toLowerCase() + ", " + L.pathway.toLowerCase() + (S ? ", and how does it change under " + S.name : "") + "?</p>";
    body += sec("Method") + "<p>A nine-stage farm-to-fork model: prevalence, initial level, processing, cross-contamination, growth in retail and home storage with a cardinal-parameter model, heating, serving size and dose-response. A two-dimensional Monte Carlo simulation of " +
      r.n_variability.toLocaleString() + " servings in each of " + r.n_uncertainty + " uncertainty runs keeps variability between servings apart from uncertainty about the parameters. Seed " + r.seed + "; the same seed and inputs reproduce every figure here.</p>";
    body += sec("Result") + kv([["Mean " + r.quantity, fmt(s.mean.median)], ["95% interval", ci(s.mean)], ["Servings carrying the hazard", c && c.fraction_nonzero !== undefined ? pct(c.fraction_nonzero) : "\u2013"]]);
    if(S && S.fold_change) body += "<p>Under " + S.name + ", storage warms by " + fmt(S.delta_T_storage, 2) + " \u00b0C and the mean result is " + fmt(S.fold_change, 3) + " times the baseline.</p>";
    body += '<div class="fig">' + profileChart(r.stage_profile, S && S.stage_profile) + "</div>" + rtable(PCT_HEAD, pctRows(s));
    if(c && c.p50) body += "<p>Contaminated servings only:</p>" + rtable(PCT_HEAD, pctRows(c));
    body += sec("What drives the result") + '<div class="fig">' + tornado(r.sensitivity, L.names) + "</div>";
    body += sec("Inputs and their sources") + rtable([{t: "Parameter"}, {t: "Value"}, {t: "Units"}, {t: "Source"}, {t: "How it was read"}],
      r.provenance.map(function(p){ return [esc(p.parameter), esc(p.value), esc(p.units), esc(p.source), esc(p.read_level)]; }));
  } else if(L.kind === "sweep"){
    title = L.hazard + " in " + L.food.toLowerCase() + ", all scenarios";
    body += sec("Question") + "<p>How does the " + r.quantity + " change across the climate scenarios?</p>";
    body += sec("Result") + rtable([{t: "Scenario"}, {t: "Storage warming, \u00b0C", n: 1}, {t: "Mean", n: 1}, {t: "95th percentile", n: 1}, {t: "Against baseline", n: 1}],
      r.rows.map(function(x){ return [x.scenario, fmt(x.delta_T, 2), fmt(x.mean), fmt(x.p95), x.fold ? "\u00d7 " + fmt(x.fold, 3) : "\u2013"]; }));
  } else if(L.kind === "moe"){
    title = L.contaminant + " in " + L.food.toLowerCase() + ", exposure";
    body += sec("Question") + "<p>Is dietary exposure to " + esc(L.contaminant) + " from " + L.food.toLowerCase() + " of concern against its reference value" + (r.eu_limit ? ", and do levels in the food meet the EU maximum level" : "") + "?</p>";
    body += sec("Result") + kv([["Median exposure, " + r.exposure.units, fmt(r.exposure.median)], ["95th percentile", fmt(r.exposure.p95)], [r.moe ? "Margin of exposure below 10,000" : "Above the guidance value", pct(r.moe ? r.moe.fraction_below_target : r.rcr.p_exceed)]]) +
      "<p>" + esc(r.rcr.status) + (r.potency_factor !== 1 ? ", after a relative potency factor of " + r.potency_factor : "") + ". Reference point: " + r.reference_point_name.toUpperCase() + " " + r.reference_point + " " + esc(r.reference_point_units) + " (" + esc(r.reference_point_source) + ").</p>" +
      (r.eu_limit ? "<p>" + pct(r.eu_limit.fraction_above) + " of simulated levels lie above the EU maximum level of " + r.eu_limit.limit + " " + r.eu_limit.units + " (" + esc(r.eu_limit.source) + ").</p>" : "") +
      '<div class="fig">' + histChart(r.histogram, null, {xlabel: "exposure, " + r.exposure.units}) + "</div>";
    body += sec("Inputs") + rtable([{t: "Input"}, {t: "Value"}], Object.keys(r.inputs_used).map(function(k){ return [k.replace(/_/g, " "), esc(r.inputs_used[k] === "" ? "\u2013" : r.inputs_used[k])]; })) + "<p>Occurrence data: " + esc(r.concentration_source) + ".</p>";
  } else {
    title = L.contaminant + " in " + L.food.toLowerCase() + ", FSAI score";
    body += sec("Result") + kv([["Score", fmt(r.score, 4)], ["Exposure, E", r.E], ["Toxicity, T", r.T]]) + "<p>" + esc(r.note) + "</p>";
  }
  body += sec("Reading this report") + "<p>Results are relative and depend on the stated inputs. They are for ranking hazards and for seeing the direction a scenario moves them, not for predicting cases. Values marked as assumptions, and sources still awaiting verification, are listed on the Sources page of the tool.</p>";
  return "<header><div><h1>" + esc(title) + "</h1><p>CheMiRisk risk assessment report</p></div><div class=\"meta\">" + when + "<br>" + esc($("#ver").textContent) + "</div></header>" + body;
}
$("#rback").onclick = function(){ go(BACK); };
$("#rjson").onclick = function(){
  var rec = {tool: "CheMiRisk", versions: $("#ver").textContent, created: new Date().toISOString(), run: LAST};
  save("CheMiRisk run record.json", JSON.stringify(rec, null, 2), "application/json");
};
$("#rprint").onclick = function(){ try { window.print(); } catch(e){ toast("Printing is not available in this preview.", "bad"); } };
$("#rcopy").onclick = function(){
  var t = $("#reportbody").innerText;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function(){ toast("Report text copied."); }, function(){ toast("Copying is not available here.", "bad"); });
};
$("#rsave").onclick = function(){
  var css = ".report{font-family:Segoe UI,Arial,sans-serif;max-width:860px;margin:40px auto;color:#10262c}" + Array.prototype.map.call(document.styleSheets, function(ss){
    try { return Array.prototype.map.call(ss.cssRules, function(r){ return /^\.report|^\.fig/.test(r.selectorText || "") ? r.cssText : ""; }).join(""); } catch(e){ return ""; } }).join("");
  save("CheMiRisk report.html", "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>CheMiRisk report</title><style>" + css + "</style></head><body><article class=\"report\">" + $("#reportbody").innerHTML + "</article></body></html>", "text/html");
};

boot().catch(function(e){
  engine("Model did not start", "fail");
  toast(errLine(e), "bad");
});
