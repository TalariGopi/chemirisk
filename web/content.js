/* Methods and About copy. Kept apart from the logic so the text can be edited
   without touching the interface. */

var METHODS_HTML = [
"<h2>Methods</h2>",
"<p>CheMiRisk ranks chemical and microbial hazards in dairy foods and compares a baseline with",
"climate change scenarios. The sections below describe exactly what it computes.</p>",

"<h3>The microbial pipeline</h3>",
"<p>A serving is followed from contamination to consumption. Each stage transforms the hazard",
"concentration, using sampled inputs together with fixed reference values and documented assumptions.</p>",
'<ol class="steps">',
"<li><b>Initial contamination</b><span>Whether a serving is contaminated is a Bernoulli draw from",
"the prevalence, and the concentration applies only to servings that are. Multiplying a",
"concentration by a prevalence spreads a fraction of a hazard across every serving and has no",
"clear meaning.</span></li>",
"<li><b>Processing</b><span>A log reduction drawn from a range. It can be negative for cheese,",
"where maturation increases load.</span></li>",
"<li><b>Cross-contamination</b><span>A multiplier for transfer during handling.</span></li>",
"<li><b>Retail storage</b><span>Growth from a cardinal-parameter model. The rate depends on",
"temperature, pH and water activity, is zero below the organism's minimum temperature, and is",
"capped at the maximum population density.</span></li>",
"<li><b>Domestic storage</b><span>The same model at domestic conditions, incremental on retail",
"growth rather than recomputed, with a small probability of temperature abuse.</span></li>",
"<li><b>Cooking</b><span>Thermal inactivation from D- and z-values. Toxins are handled separately,",
"because heat that kills cells need not destroy what they have already produced.</span></li>",
"<li><b>Dose</b><span>Concentration multiplied by serving size.</span></li>",
"<li><b>Dose-response</b><span>Determined by the hazard's endpoint class.</span></li>",
"<li><b>Population</b><span>Per-serving probability scaled by consumption frequency and population",
"size, reported separately from the per-serving figure.</span></li>",
"</ol>",
'<math display="block"><msqrt><msub><mi>&mu;</mi><mi>max</mi></msub></msqrt><mo>=</mo><mi>b</mi><mo>(</mo><mi>T</mi><mo>&minus;</mo><msub><mi>T</mi><mi>min</mi></msub><mo>)</mo><msqrt><mrow><msub><mi>&gamma;</mi><mi>pH</mi></msub><msub><mi>&gamma;</mi><msub><mi>a</mi><mi>w</mi></msub></msub></mrow></msqrt></math><math display="block"><mi>D</mi><mo>(</mo><mi>T</mi><mo>)</mo><mo>=</mo><msub><mi>D</mi><mi>ref</mi></msub><mo>&times;</mo><msup><mn>10</mn><mrow><mo>(</mo><msub><mi>T</mi><mi>ref</mi></msub><mo>&minus;</mo><mi>T</mi><mo>)</mo><mo>/</mo><mi>z</mi></mrow></msup></math>',

"<h3>Endpoint classes</h3>",
"<p>Applying one cell-count calculation to every organism is not biologically coherent. Each",
"hazard carries an endpoint class and may only be reported on that endpoint; asking for another",
"raises an error rather than returning a number.</p>",
"<ul>",
"<li><b>Infection</b> &mdash; probability of illness per serving from an exponential or",
"Beta-Poisson dose-response.</li>",
"<li><b>Intoxication</b> &mdash; illness follows ingested toxin, not cells. Production begins above",
"a threshold cell density and the toxin is heat stable, so cooking reduces cells while leaving",
"toxin largely intact. A cell-count endpoint would wrongly predict that cooking removes the",
"hazard.</li>",
"<li><b>Toxico-infection</b> &mdash; toxin formed in the gut after ingestion of vegetative cells.</li>",
"<li><b>Spoilage</b> &mdash; days to a spoilage threshold. No probability of illness is produced.</li>",
"<li><b>Indicator</b> &mdash; a hygiene indicator such as generic <i>Escherichia coli</i>. It carries no "+
"dose-response, so the result is the level at consumption judged against a process hygiene "+
"criterion. The pathogenic organism is assessed separately as Shiga toxin-producing "+
"<i>Escherichia coli</i>.</li>",
"<li><b>Surrogate</b> &mdash; log reduction only, for process validation. Not pooled with the",
"pathogen it stands in for.</li>",
"</ul>",

"<h3>Chemical: two routes over one exposure model</h3>",
"<p>The two routes answer different questions and are reported side by side rather than combined.</p>",
"<p><b>Route 1, FSAI ranking.</b> Exposure and toxicity categories are scored and combined as",
"<code>S = E &times; T + P</code>. The result ranks hazards against one another. It is ordinal, so",
"rank differences are meaningful while ratios and percentage changes are not, and the tool refuses",
"to compute a percentage change in it. The score cannot say whether an exposure is of health",
"concern, because it has no reference point.</p>",
"<p><b>Route 2, exposure and margin of exposure.</b> Exposure is estimated probabilistically from",
"occurrence, consumption and body weight, then compared with a toxicological reference point.</p>",
'<math display="block"><mtext>exposure</mtext><mo>=</mo><mfrac><mrow><mtext>concentration</mtext><mo>&times;</mo><mtext>amount eaten (g)</mtext><mo>/</mo><mn>1000</mn></mrow><mrow><mtext>body weight</mtext></mrow></mfrac></math><math display="block"><mtext>HQ</mtext><mo>=</mo><mfrac><mrow><mtext>exposure</mtext></mrow><mrow><mtext>HBGV</mtext></mrow></mfrac><mspace width="2em"/><mtext>MOE</mtext><mo>=</mo><mfrac><mrow><msub><mtext>BMDL</mtext><mn>10</mn></msub></mrow><mrow><mtext>exposure</mtext><mo>&times;</mo><mtext>potency factor</mtext></mrow></mfrac><mspace width="2em"/><mtext>RCR</mtext><mo>=</mo><mfrac><mrow><mtext>exposure</mtext><mo>&times;</mo><mtext>potency factor</mtext></mrow><mrow><msub><mtext>BMDL</mtext><mn>10</mn></msub><mo>/</mo><mn>10,000</mn></mrow></mfrac></math><p>A hazard quotient (HQ) of 1 or more is above the guidance value. A margin of exposure (MOE) below 10,000 is of concern for a genotoxic carcinogen. The risk characterisation ratio (RCR) puts both on one screening scale, where 1 marks the reference. Concentration is in &micro;g/kg, exposure in &micro;g per kg body weight per day, and the potency factor is 1 unless a relative potency applies.</p>',
"<p>A substance that is both genotoxic and carcinogenic has no threshold below which intake is",
"considered safe, so no guidance value is derived for it and the margin of exposure is used",
"instead. The risk characterisation ratio places both kinds of hazard on one scale so they can be",
"ranked together; it is algebraically 10,000 divided by the margin of exposure, so the ordering is",
"unchanged by the transformation.</p>",

"<h3>Two-dimensional Monte Carlo</h3>",
"<p>Variability, meaning real differences between servings, and uncertainty, meaning incomplete",
"knowledge of a parameter, are propagated in separate loops. The result distinguishes how much",
"risk varies from how well it is known. Each run is written as servings &times; uncertainty runs:",
"the inner loop draws the servings, the outer loop redraws the uncertain parameters. Every",
"statistic is computed across servings within one uncertainty run, and the table then gives its",
"median over the uncertainty runs with the 2.5th to 97.5th percentile range, called the 95&percnt;",
"uncertainty interval. It is a simulation interval, not a Bayesian credible interval, and it does",
"not include Monte Carlo sampling error, which shrinks as the iteration counts are raised.</p>",
"<p>When a share q of servings gives a result of zero, every percentile below q is zero. If 95&percnt;",
"of servings are zero, the percentiles up to the 95th are zero and only those above it carry",
"information. The results therefore also report contaminated servings on their own, beside the",
"mean across all servings, which is the figure that scales to a population.</p>",

"<h3>Climate scenarios</h3>",
"<p>A scenario never replaces the baseline. It perturbs a declared baseline input through a",
"documented response function, and both are reported together. A scenario is offered only where a",
"response function exists for that hazard, that food and that geography; otherwise the tool returns",
"<em>no documented response function</em> and changes nothing rather than extrapolating from a",
"different hazard.</p>",
"<p>For microbial hazards the mechanism is the cold chain: a warmer ambient raises retail and",
"domestic storage temperature, which propagates through the growth equation. That is a property of",
"the food chain rather than of the organism, so it applies to every hazard in a food, and it",
"supports no claim about climate changing prevalence. For chemical hazards a scenario is offered",
"only for aflatoxin M1 in milk, as a shift in its level; it is not transferred to other mycotoxins.</p>",

"<h3>Distribution syntax</h3>",
'<div class="eq">Point(x)                       a fixed value\n' +
'Uniform(lo, hi)                equally likely across a range\n' +
'Normal(mean, sd)               symmetric spread\n' +
'TruncNormal(mean, sd, lo, hi)  Normal confined to bounds\n' +
'Triangular(lo, mode, hi)       a range with a most likely value\n' +
'PERT(lo, mode, hi)             smoother form of Triangular\n' +
'LogNormal(mu, sigma)           skewed, parameters on the log scale\n' +
'Beta(a, b)                     a proportion, such as prevalence\n' +
'Bernoulli(p)                   yes or no with probability p</div>',

"<h3>Reproducing a result</h3>",
"<p>Every run records its seed and iteration counts, and the same seed with the same inputs",
"reproduces the output exactly. The same Python package runs in this browser, in the test suite,",
"and in the scripts that produce the manuscript figures, so there is one implementation rather",
"than three.</p>"
].join("\n");

var ABOUT_HTML = [
'<div class="about-head">',
'<svg class="tile-lg" viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="cmrA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F8090"/><stop offset="1" stop-color="#17505F"/></linearGradient></defs><path d="M0 44C0 16 16 0 44 0h40c28 0 44 16 44 44v40c0 28-16 44-44 44H44C16 128 0 112 0 84Z" fill="url(#cmrA)"/><path d="M64 21c15.2 18 25.3 31.7 25.3 43.4A25.3 25.3 0 0 1 38.7 64.4C38.7 52.7 48.8 39 64 21Z" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"/><g fill="#fff"><rect x="49.5" y="69" width="8.6" height="15" rx="4.3" opacity=".52"/><rect x="59.7" y="61" width="8.6" height="23" rx="4.3" opacity=".78"/><rect x="69.9" y="53" width="8.6" height="31" rx="4.3"/></g></svg>',
'<div><h1>About CheMiRisk</h1>',
'<p class="lede" style="margin:0">An open decision-support tool for ranking chemical and microbial',
'hazards in dairy foods, and for seeing how climate change scenarios move those rankings away',
'from the baseline.</p></div></div>',

'<h2>The PROTECT project</h2>',
'<div class="plaque">CheMiRisk was built within <b>PROTECT</b>, the Innovative Training Network',
'<i>Predictive modelling tools to evaluate the effects of climate change on food safety and',
'spoilage</i>, and was submitted to the project as one of its deliverables. PROTECT was funded by',
'the European Union&#39;s Horizon 2020 research and innovation programme under the Marie',
'Sk&#322;odowska-Curie grant agreement No 813329 and coordinated at University College Dublin.',
'Its case studies centre on the dairy chain and on emerging chemical and microbiological',
'threats under climate change, which is the question this tool puts in front of its user.</div>',

'<h2>Developer</h2>',
'<div class="devcard">',
'<div class="devmark">GT</div>',
'<div><h3>Gopaiah (Gopi) Talari</h3>',
'<p>Developer of CheMiRisk and first author of the supporting manuscript. Postdoctoral researcher, School of Agriculture and Food Science,',
'University College Dublin, Belfield, Dublin 4, Ireland. Quantitative microbial and chemical risk',
'assessment for dairy systems, predictive microbiology and climate scenario analysis.</p>',
'<div class="contact">',
'<a href="https://github.com/TalariGopi/chemirisk" target="_blank" rel="noopener">GitHub repository: TalariGopi/chemirisk</a>',
'<a href="mailto:gopi.talari@ucd.ie">gopi.talari@ucd.ie</a>',
'<a href="https://people.ucd.ie/gopi.talari" target="_blank" rel="noopener">UCD profile</a>',
'<a href="https://orcid.org/0000-0002-6351-133X" target="_blank" rel="noopener">ORCID 0000-0002-6351-133X</a>',
'</div></div></div>',
'<p>The underlying risk assessment research was carried out with <b>Dr Rajat Nag</b> and',
'<b>Prof. Enda Cummins</b> at University College Dublin.</p>',

'<h2>Cite CheMiRisk</h2>',
'<p>Until the supporting manuscript is published, cite the software and the version shown at the',
'foot of every page, so that a result can be traced to the code that produced it:</p>',
'<div class="plaque">Talari, G., Nag, R., O&#39;Brien, J., McNamara, C. and Cummins, E. (2026). CheMiRisk: An integrated',
'decision-support system for ranking chemical and microbial risks in dairy foods under climate-change',
'scenarios (version 0.6.2) [Software]. University College Dublin. https://github.com/TalariGopi/chemirisk</div>',

'<h2>Code, data and privacy</h2>',
'<p>The source code, the full parameter table with its references, the model specification and',
'the test suite are public at <a href="https://github.com/TalariGopi/chemirisk" target="_blank" rel="noopener">github.com/TalariGopi/chemirisk</a>,',
'released under the MIT licence.</p>',
'<p>The model is a Python package that runs inside your browser. The values you enter and the',
'results are not sent to any server, and the tool has no account, cookie or analytics. Loading',
'the page does make requests to two outside hosts: cdn.jsdelivr.net for the Python runtime and',
'NumPy, and Google Fonts for the typefaces.</p>',

'<h2>Scope</h2>',
'<p>CheMiRisk ranks hazards against one another and shows the direction and size of the change a',
'climate scenario produces. Every input carries its source on the Sources page, and every input can',
'be edited before a run, so a user can reproduce these results or substitute their own data.</p>'
].join("\n");

function renderStatic(){
  document.getElementById("methodsbody").innerHTML = METHODS_HTML;
  document.getElementById("aboutbody").innerHTML = ABOUT_HTML;
}
