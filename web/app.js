/* CheMiRisk interface. The model is the Python package running in this browser;
   this file moves values in, draws what comes back, and builds the report. */
var $  = function(s){ return document.querySelector(s); };
var $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
var CDN = "https://cdn.jsdelivr.net/pyodide/v0.26.2/full/";
var UI_VERSION = "0.4.0";
var py = null, DESC = null, CHEM = null, CO = null, ROUTE = "feed", RUNS = [], LAST = null, PROV = null, COSEL = "baseline", BACK = "home";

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
  if(g){ if(g.dataset.route) setRoute(g.dataset.route); go(g.dataset.go); return; }
  var a = e.target.closest("[data-act]");
  if(a && a.dataset.act === "add") addToCompare();
  if(a && a.dataset.act === "report") openReport();
  var sc = e.target.closest(".scard[data-key]");
  if(sc && !sc.classList.contains("off")){ COSEL = sc.dataset.key; renderFeed(LAST.result, true); }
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
  CO = pyjson("app.carryover_describe()");
  PROV = pyjson("app.provenance_all()");
  $("#st-ref").textContent = PROV.filter(function(r){ return !r.assumption && r.source !== "not referenced"; }).length;
  $("#st-asm").textContent = PROV.filter(function(r){ return r.assumption; }).length;
  $("#scenfig").innerHTML = '<div class="fig">' + scenFig(CO.scenarios) + "</div>";
  ["run", "sweep", "crun"].forEach(function(id){ $("#" + id).disabled = false; });
  refresh(); renderChemControls();
  engine("Model ready", "ready");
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
var PCT_HEAD = [{t: "Statistic"}, {t: "Estimate", n: 1}, {t: "95% interval, low", n: 1}, {t: "95% interval, high", n: 1}];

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
    "Most servings carry no hazard, so the lower percentiles are zero. The mean is the figure that scales to a population.");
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
  feed: "Follows a mycotoxin from the cow\u2019s feed into milk and on to the person who drinks it. Each climate scenario uses survey data from the European region whose climate today matches Ireland\u2019s projected one.",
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
  if(ROUTE === "feed"){
    c = '<label for="ctx">Mycotoxin in feed</label><select id="ctx">' + opt(CO.toxins) + "</select>" +
        '<label for="cpop">Who drinks the milk</label><select id="cpop">' +
        Object.keys(CO.populations).map(function(k){ return '<option value="' + k + '">' + CO.populations[k] + "</option>"; }).join("") + "</select>" +
        '<p class="hint">Runs the baseline and the three climate scenarios together.</p>';
  } else {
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
    {feed: "Feed to milk", moe: "Exposure in food", fsai: "FSAI ranking"}[ROUTE] + '</h2></div><p class="note" style="margin:0">' + ROUTE_INTRO[ROUTE] + "</p></div>";
  $("#chemout").innerHTML = "";
  if($("#chz")) $("#chz").onchange = renderChemControls;
  if($("#cfd")) $("#cfd").onchange = renderChemControls;
}
$("#crun").onclick = function(){
  busy($("#crun"), "Running the assessment", function(){
    if(ROUTE === "feed"){
      var tx = $("#ctx").value, pop = $("#cpop").value;
      var r = pyjson("app.carryover_run(" + q(tx) + ", " + q(pop) + ")");
      LAST = {kind: "feed", toxin: tx, result: r}; COSEL = "baseline";
      renderFeed(r, false);
    } else if(ROUTE === "moe"){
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
var FLOW_ICON = {
  feed: '<path d="M12 21V9"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M12 10c3 0 5-2 5-5-3 0-5 2-5 5Z"/>',
  cow: '<path d="M5 9c0-2 1.5-4 4-4h6c2.500 0 4 2 4 4v4a7 7 0 0 1-14 0Z"/><path d="M5 8 3 6M19 8l2-2"/><path d="M9.500 15h5"/><circle cx="9.500" cy="10.500" r=".6"/><circle cx="14.500" cy="10.500" r=".6"/>',
  milk: '<path d="M9 3h6v3l2 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3Z"/><path d="M7 13h10"/>',
  person: '<circle cx="12" cy="7" r="3.200"/><path d="M5.500 20c.6-3.600 3.200-5.500 6.500-5.500s5.900 1.900 6.500 5.500"/>'
};
function renderFeed(r, keepScroll){
  var sel = r.scenarios.filter(function(s){ return s.key === COSEL && !s.unavailable; })[0] || r.scenarios.filter(function(s){ return !s.unavailable; })[0];
  var metab = CO.carry_over[r.toxin].metabolite;
  var html = doneBanner("Assessment complete", esc(r.toxin) + " in feed, " + esc(r.population_label) + ". " + r.n.toLocaleString() + " iterations for each scenario, seed " + r.seed + ".");
  html += '<div class="scards">' + r.scenarios.map(function(s, i){
    if(s.unavailable) return '<div class="scard off"><h4>' + s.label + "</h4><small>" + esc(s.region) + '</small><b>\u2013</b><em>No usable data</em></div>';
    return '<button class="scard" data-key="' + s.key + '" aria-pressed="' + (s.key === sel.key) + '"><h4>' + s.label + "</h4><small>" + esc(s.region) + "</small>" +
      '<b style="color:' + (s.hq.mean >= 1 ? C_BAD : (i ? C_WARM : C_BASE)) + '">' + fmt(s.hq.mean, 2) + "</b><em>mean hazard quotient</em></button>";
  }).join("") + "</div>";
  var step = function(k, name, v, u){ return '<div class="step"><div class="node"><svg viewBox="0 0 24 24">' + FLOW_ICON[k] + "</svg></div><h4>" + name + '</h4><div class="v">' + v + '</div><div class="u">' + u + "</div></div>"; };
  html += block(sel.label + ": the route from field to person",
    '<div class="flow">' + step("feed", "Feed", fmt(sel.feed.mean), "\u00b5g per kg of diet") + step("cow", "Cow", fmt(sel.cow.mean), "\u00b5g eaten per day") +
      step("milk", "Milk", fmt(sel.milk.mean), "\u00b5g per kg, as " + esc(metab)) + step("person", "Person", fmt(sel.intake.mean), "\u00b5g per kg body weight per day") + "</div>",
    "Mean values at each step. Select another scenario above to see its route.");
  var anyPub = r.scenarios.some(function(s){ return s.published; });
  html += block("Hazard quotient by scenario", '<div class="fig">' + rangeChart(r.scenarios.filter(function(s){ return !s.unavailable; }).map(function(s, i){
      return {label: s.label, sub: s.ipcc || "today", mean: s.hq.mean, p5: s.hq.p5, p95: s.hq.p95, warm: s.key !== "baseline", pub: s.published}; }),
      {ref: 1, refLabel: "tolerable intake reached", xlabel: "hazard quotient (intake divided by tolerable daily intake)"}) + "</div>",
    "Dot: mean. Bar: 5th to 95th percentile." + (anyPub ? " Black triangle: the mean published by Chhaya, Nag and Cummins (2024)." : ""));
  html += block("Numbers", table(
    [{t: "Scenario"}, {t: "Milk, \u00b5g/kg", n: 1}, {t: "HQ mean", n: 1}, {t: "HQ 5th", n: 1}, {t: "HQ 95th", n: 1}, {t: "Above 1", n: 1}].concat(sel.eu ? [{t: "Milk above EU level", n: 1}] : []).concat(anyPub ? [{t: "Published HQ mean", n: 1}] : []),
    r.scenarios.map(function(s){
      if(s.unavailable) return [s.label, "\u2013", "\u2013", "\u2013", "\u2013", "\u2013"].concat(sel.eu ? ["\u2013"] : []).concat(anyPub ? ["\u2013"] : []);
      return [s.label, fmt(s.milk.mean), fmt(s.hq.mean), fmt(s.hq.p5), fmt(s.hq.p95), pct(s.above_one)].concat(sel.eu ? [pct(s.eu.fraction_above)] : []).concat(anyPub ? [s.published ? fmt(s.published.mean) : "\u2013"] : []);
    })), sel.eu ? "EU maximum level for aflatoxin M1 in milk: " + sel.eu.limit + " \u00b5g/kg. A hazard quotient above 1 means intake is above the tolerable daily intake." : "A hazard quotient above 1 means intake is above the tolerable daily intake.");
  var off = r.scenarios.filter(function(s){ return s.unavailable; });
  if(off.length) html += '<div class="verdict warn">' + off.map(function(s){ return "<b>" + s.label + ":</b> " + esc(s.unavailable); }).join("<br>") + "</div>";
  html += block("Feed data used: " + sel.label, table(
    [{t: "Feed"}, {t: "Share of diet", n: 1}, {t: "Positive samples", n: 1}, {t: "Level, \u00b5g/kg"}, {t: "Source"}],
    sel.components.map(function(c){ var none = /^no entry/.test(c.source);
      return [c.component, CO.diet[c.component] + "%", none ? "\u2013" : c.positives + " of " + c.tested, none ? "\u2013" : "<code>" + esc(c.concentration) + "</code>", none ? '<span class="unit">' + esc(c.source) + ", counted as zero</span>" : srcCell(c.source)]; })),
    "Carry-over into milk: " + esc(r.carry_over) + ". Tolerable daily intake: " + r.tdi_ng + " ng per kg body weight per day.");
  if(keepScroll){ $("#chemout").innerHTML = html; }
  else showResults($("#chemout"), html, "Assessment complete. Results are below.");
}
function renderMoe(m){
  var nt = m.route === "non-threshold";
  var html = doneBanner("Assessment complete", esc(m.contaminant) + " in " + m.food.toLowerCase() + ", " + m.n_variability.toLocaleString() + " \u00d7 " + m.n_uncertainty + " iterations, seed " + m.seed + ".");
  var t = tile("Median exposure", fmt(m.exposure.median), m.exposure.units) + tile("95th percentile exposure", fmt(m.exposure.p95), m.exposure.units);
  if(nt && m.moe) t += tile("Median margin of exposure", fmt(m.moe.median, 3), pct(m.moe.fraction_below_target) + " below the target of 10,000", m.moe.fraction_below_target > .5 ? "bad" : "");
  else t += tile("Above the guidance value", pct(m.rcr.p_exceed), "of simulated exposures", m.rcr.p_exceed >= .05 ? "bad" : "ok");
  if(m.eu_limit) t += tile("Above the EU maximum level", pct(m.eu_limit.fraction_above), "limit " + m.eu_limit.limit + " " + m.eu_limit.units, m.eu_limit.fraction_above >= .05 ? "bad" : "ok");
  html += '<div class="tiles">' + t + "</div>";
  html += '<div class="verdict' + (m.rcr.p_exceed >= .05 ? " warn" : "") + '"><b>Health-based check:</b> exposure ' + esc(m.rcr.status) + ". Reference: " +
    m.reference_point_name.toUpperCase() + " " + m.reference_point + " " + esc(m.reference_point_units) + " (" + esc(m.reference_point_source) + ")." +
    (m.eu_limit ? "<br><b>Regulatory check:</b> " + pct(m.eu_limit.fraction_above) + " of simulated levels in the food lie above the EU maximum level (" + esc(m.eu_limit.source) + "). The two checks answer different questions and are not combined." : "") + "</div>";
  html += block("Spread of exposure", '<div class="fig">' + histChart(m.histogram, null, {xlabel: "exposure, " + m.exposure.units,
    lines: nt ? [] : [{x: m.reference_point, label: "guidance value"}]}) + "</div>");
  var rows = [["Exposure, median", fmt(m.exposure.median)], ["Exposure, mean", fmt(m.exposure.mean)], ["Exposure, 95th percentile", fmt(m.exposure.p95)], ["Exposure, 99th percentile", fmt(m.exposure.p99)],
    ["Risk characterisation ratio, median", fmt(m.rcr.median)], ["Risk characterisation ratio, 95th percentile", fmt(m.rcr.p95)]];
  if(m.moe) rows.push(["Margin of exposure, 5th percentile", fmt(m.moe.p5, 3)]);
  if(m.scenario) rows.push(["Scenario " + m.scenario.name + ", shift in level", "+" + fmt(m.scenario.log10_shift, 2) + " log\u2081\u2080"]);
  html += block("Numbers", table([{t: "Quantity"}, {t: "Value", n: 1}], rows), "Occurrence data: " + esc(m.concentration_source) + ".");
  showResults($("#chemout"), html, "Assessment complete. Results are below.");
}

/* ---------------- comparison ---------------- */
function addToCompare(){
  if(!LAST) return;
  var r = LAST.result, e = null;
  if(LAST.kind === "micro") e = {group: r.quantity, label: LAST.hazard + ", " + LAST.food.toLowerCase(), sub: LAST.pathway.toLowerCase(), mean: r.baseline.summary.mean.median, p5: r.baseline.summary.mean.ci_lo, p95: r.baseline.summary.mean.ci_hi};
  if(LAST.kind === "sweep") e = {group: r.quantity, label: LAST.hazard + ", " + LAST.food.toLowerCase(), sub: "baseline of a scenario run", mean: r.rows[0].mean};
  if(LAST.kind === "feed") r.scenarios.forEach(function(s){ if(!s.unavailable) RUNS.push({group: "hazard quotient", label: r.toxin + ", " + s.label.toLowerCase(), sub: r.population_label, mean: s.hq.mean, p5: s.hq.p5, p95: s.hq.p95, warm: s.key !== "baseline"}); });
  if(LAST.kind === "moe") e = {group: "risk characterisation ratio", label: LAST.contaminant + ", " + LAST.food.toLowerCase(), sub: "exposure in food", mean: r.rcr.median, p95: r.rcr.p95};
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
      table([{t: "Rank", n: 1}, {t: "Run"}, {t: "Detail"}, {t: "Value", n: 1}], rows.map(function(r, i){ return [i + 1, esc(r.label), '<span class="unit">' + esc(r.sub || "") + "</span>", fmt(r.mean)]; })),
      "Ranked from highest to lowest. Results that measure different things are never placed on one scale.");
  }).join("") + '<div><button class="btn glass" id="cmpclear">Clear the comparison</button></div></div>';
  $("#cmpclear").onclick = function(){ RUNS = []; renderCompare(); };
}

/* ---------------- provenance ---------------- */
function renderProv(){
  if(!PROV) return;
  if(!$("#provq")){
    var hz = {}; PROV.forEach(function(r){ hz[r.hazard] = 1; });
    $("#provbody").innerHTML = '<div class="tools"><input id="provq" type="search" placeholder="Search a hazard, parameter or source" aria-label="Search the parameter table">' +
      '<select id="provh" aria-label="Hazard"><option value="">All hazards</option>' + Object.keys(hz).sort().map(function(h){ return "<option>" + esc(h) + "</option>"; }).join("") + "</select>" +
      '<select id="provk" aria-label="Kind of source"><option value="">Citations and assumptions</option><option value="c">Citations only</option><option value="a">Assumptions only</option></select></div>' +
      '<div class="glass block"><div class="blockhead"><h2>Parameter table</h2><span class="quiet" id="provn"></span></div><div id="provt"></div></div>';
    ["provq", "provh", "provk"].forEach(function(i){ $("#" + i).oninput = drawProv; });
  }
  drawProv();
}
function drawProv(){
  var s = $("#provq").value.toLowerCase(), h = $("#provh").value, k = $("#provk").value;
  var rows = PROV.filter(function(r){
    if(h && r.hazard !== h) return false;
    if(k === "a" && !r.assumption) return false;
    if(k === "c" && r.assumption) return false;
    return !s || (r.hazard + " " + r.food + " " + r.parameter + " " + r.source + " " + r.notes).toLowerCase().indexOf(s) >= 0;
  });
  $("#provn").textContent = rows.length + " of " + PROV.length + " values";
  $("#provt").innerHTML = table([{t: "Hazard"}, {t: "Food"}, {t: "Parameter"}, {t: "Value"}, {t: "Units"}, {t: "Source"}, {t: "How it was read"}],
    rows.slice(0, 400).map(function(r){ return [r.hazard === "*" ? "All" : esc(r.hazard), r.food === "*" ? "All" : esc(r.food), esc(r.parameter), "<code>" + esc(r.value) + "</code>",
      '<span class="unit">' + esc(r.units) + "</span>", srcCell(r.source) + (r.page && !r.assumption ? ' <span class="unit">' + esc(r.page) + "</span>" : ""), '<span class="unit">' + esc(r.read_level) + "</span>"]; }));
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
  } else if(L.kind === "feed"){
    title = r.toxin + ", feed to milk";
    body += sec("Question") + "<p>How much " + esc(r.toxin) + " in dairy feed reaches " + esc(r.population_label) + " through milk, today and under three climate scenarios?</p>";
    body += sec("Method") + "<p>The chain follows Chhaya, Nag and Cummins (2024): prevalence and level in maize, barley, wheat and silage, weighted by the Irish dairy diet; daily feed intake; a toxin-specific carry-over into milk; milk yield; and milk intake and body weight. Each scenario takes its occurrence data from the European region named below. " +
      r.n.toLocaleString() + " iterations for each scenario, seed " + r.seed + ". Carry-over: " + esc(r.carry_over) + ". Tolerable daily intake: " + r.tdi_ng + " ng per kg body weight per day.</p>";
    body += sec("Result") + '<div class="fig">' + rangeChart(r.scenarios.filter(function(x){ return !x.unavailable; }).map(function(x){ return {label: x.label, sub: x.region, mean: x.hq.mean, p5: x.hq.p5, p95: x.hq.p95, warm: x.key !== "baseline", pub: x.published}; }),
      {ref: 1, refLabel: "tolerable intake reached", xlabel: "hazard quotient"}) + "</div>" +
      rtable([{t: "Scenario"}, {t: "Region"}, {t: "Milk, \u00b5g/kg", n: 1}, {t: "HQ mean", n: 1}, {t: "HQ 5th", n: 1}, {t: "HQ 95th", n: 1}, {t: "Above 1", n: 1}],
        r.scenarios.map(function(x){ return x.unavailable ? [x.label, esc(x.region), "\u2013", "\u2013", "\u2013", "\u2013", "\u2013"] : [x.label, esc(x.region), fmt(x.milk.mean), fmt(x.hq.mean), fmt(x.hq.p5), fmt(x.hq.p95), pct(x.above_one)]; }));
    r.scenarios.forEach(function(x){ if(x.unavailable) body += "<p><b>" + x.label + " not run.</b> " + esc(x.unavailable) + "</p>"; });
    body += sec("Feed data and their sources");
    r.scenarios.forEach(function(x){ if(x.unavailable) return;
      body += "<p><b>" + x.label + "</b>, " + esc(x.region) + "</p>" + rtable([{t: "Feed"}, {t: "Positive samples", n: 1}, {t: "Level, \u00b5g/kg"}, {t: "Source"}],
        x.components.map(function(c){ var none = /^no entry/.test(c.source); return [c.component, none ? "\u2013" : c.positives + " of " + c.tested, none ? "\u2013" : esc(c.concentration), esc(c.source) + (none ? ", counted as zero" : "")]; })); });
  } else if(L.kind === "moe"){
    title = L.contaminant + " in " + L.food.toLowerCase() + ", exposure";
    body += sec("Question") + "<p>Is dietary exposure to " + esc(L.contaminant) + " from " + L.food.toLowerCase() + " of concern against its reference value" + (r.eu_limit ? ", and do levels in the food meet the EU maximum level" : "") + "?</p>";
    body += sec("Result") + kv([["Median exposure, " + r.exposure.units, fmt(r.exposure.median)], ["95th percentile", fmt(r.exposure.p95)], ["Above the reference value", pct(r.rcr.p_exceed)]]) +
      "<p>Exposure " + esc(r.rcr.status) + ". Reference: " + r.reference_point_name.toUpperCase() + " " + r.reference_point + " " + esc(r.reference_point_units) + " (" + esc(r.reference_point_source) + ").</p>" +
      (r.eu_limit ? "<p>" + pct(r.eu_limit.fraction_above) + " of simulated levels lie above the EU maximum level of " + r.eu_limit.limit + " " + r.eu_limit.units + " (" + esc(r.eu_limit.source) + ").</p>" : "") +
      '<div class="fig">' + histChart(r.histogram, null, {xlabel: "exposure, " + r.exposure.units}) + "</div>";
    body += sec("Inputs") + rtable([{t: "Input"}, {t: "Value"}], Object.keys(L.inputs).map(function(k){ return [k.replace(/_/g, " "), esc(L.inputs[k] || "\u2013")]; })) + "<p>Occurrence data: " + esc(r.concentration_source) + ".</p>";
  } else {
    title = L.contaminant + " in " + L.food.toLowerCase() + ", FSAI score";
    body += sec("Result") + kv([["Score", fmt(r.score, 4)], ["Exposure, E", r.E], ["Toxicity, T", r.T]]) + "<p>" + esc(r.note) + "</p>";
  }
  body += sec("Reading this report") + "<p>Results are relative and depend on the stated inputs. They are for ranking hazards and for seeing the direction a scenario moves them, not for predicting cases. Values marked as assumptions are listed on the Provenance page of the tool.</p>";
  return "<header><div><h1>" + esc(title) + "</h1><p>CheMiRisk risk assessment report</p></div><div class=\"meta\">" + when + "<br>" + esc($("#ver").textContent) + "</div></header>" + body;
}
$("#rback").onclick = function(){ go(BACK); };
$("#rprint").onclick = function(){ try { window.print(); } catch(e){ toast("Printing is not available in this preview.", "bad"); } };
$("#rcopy").onclick = function(){
  var t = $("#reportbody").innerText;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function(){ toast("Report text copied."); }, function(){ toast("Copying is not available here.", "bad"); });
};
$("#rsave").onclick = function(){
  try {
    var css = ".report{font-family:Segoe UI,Arial,sans-serif;max-width:860px;margin:40px auto;color:#10262c}" + Array.prototype.map.call(document.styleSheets, function(ss){
      try { return Array.prototype.map.call(ss.cssRules, function(r){ return /^\.report|^\.fig/.test(r.selectorText || "") ? r.cssText : ""; }).join(""); } catch(e){ return ""; } }).join("");
    var doc = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>CheMiRisk report</title><style>" + css + "</style></head><body><article class=\"report\">" + $("#reportbody").innerHTML + "</article></body></html>";
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([doc], {type: "text/html"}));
    a.download = "CheMiRisk report.html"; document.body.appendChild(a); a.click(); a.remove();
    toast("Report downloaded.");
  } catch(e){ toast("Downloading is not available in this preview.", "bad"); }
};

boot().catch(function(e){
  engine("Model did not start", "fail");
  toast(errLine(e), "bad");
});
