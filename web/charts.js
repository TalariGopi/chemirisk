/* Figures for the CheMiRisk interface. Each function returns an SVG string.
   Axes and text are black, x tick labels on categorical axes are vertical,
   and one colour family is used: teal for the baseline, amber for a scenario. */
var C_BASE = "#1f6d7d", C_WARM = "#b56a1c", C_INK = "#10262c", C_BAD = "#a63f2f";

function fmt(x, d){
  if(x === null || x === undefined || !isFinite(x)) return "\u2013";
  if(x === 0) return "0";
  var a = Math.abs(x);
  if(d === undefined || d === null) d = 3;
  d = Math.max(1, Math.min(6, Math.round(d) || 1));
  if(a >= 1e5 || a < 1e-3){
    var e = Math.floor(Math.log10(a)), m = x / Math.pow(10, e);
    return m.toFixed(Math.max(0, d - 1)) + " \u00d7 10" + sup(e);
  }
  return Number(x.toPrecision(d)).toLocaleString("en-IE", {maximumSignificantDigits: d});
}
function sup(n){
  var map = {"-":"\u207b","0":"\u2070","1":"\u00b9","2":"\u00b2","3":"\u00b3","4":"\u2074","5":"\u2075","6":"\u2076","7":"\u2077","8":"\u2078","9":"\u2079"};
  return String(n).split("").map(function(c){ return map[c] || c; }).join("");
}
function pct(x, d){ return (x * 100).toFixed(d === undefined ? 1 : d) + "%"; }
function esc(s){ return String(s === null || s === undefined ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function svgOpen(w, h, label){
  return '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Segoe UI, sans-serif">';
}
function axisLine(x1, y1, x2, y2){ return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+C_INK+'" stroke-width="1.2"/>'; }
function niceTicks(lo, hi, n){
  var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / n)));
  var err = span / n / step;
  step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  var out = [], t = Math.ceil(lo / step) * step;
  for(; t <= hi + 1e-9; t += step) out.push(Math.round(t / step) * step);
  return out;
}

/* ---------- overview: the chain, drawn and then kept alive by moving dots ---------- */
var CHAIN = ["Farm","Collection","Processing","Handling","Retail","Home fridge","Heating","Serving","Dose"];
function chainHero(){
  var W = 1100, H = 300, L = 60, R = 60, T = 26, B = 208;
  var base = [3.0,3.1,1.4,1.6,2.3,3.1,2.2,2.2,2.2], warm = [3.0,3.15,1.45,1.7,2.9,4.3,3.3,3.3,3.3];
  var X = function(i){ return L + i * (W - L - R) / (CHAIN.length - 1); };
  var Y = function(v){ return B - (v - 1) / 3.8 * (B - T); };
  function path(a){
    var d = "M" + X(0) + " " + Y(a[0]);
    for(var i = 1; i < a.length; i++){
      var mx = (X(i-1) + X(i)) / 2;
      d += " C" + mx + " " + Y(a[i-1]) + "," + mx + " " + Y(a[i]) + "," + X(i) + " " + Y(a[i]);
    }
    return d;
  }
  var s = svgOpen(W, H, "Level of a hazard from farm to dose, baseline and warmer scenario");
  s += '<defs><linearGradient id="chg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+C_WARM+'" stop-opacity=".16"/><stop offset="1" stop-color="'+C_WARM+'" stop-opacity="0"/></linearGradient></defs>';
  s += '<rect x="'+X(4)+'" y="'+T+'" width="'+(X(5)-X(4))+'" height="'+(B-T)+'" fill="url(#chg)" rx="10"/>';
  s += '<text x="'+((X(4)+X(5))/2)+'" y="'+(T+16)+'" text-anchor="middle" font-size="12" fill="'+C_WARM+'" font-weight="600">storage warms here</text>';
  for(var i = 0; i < CHAIN.length; i++)
    s += '<line x1="'+X(i)+'" y1="'+T+'" x2="'+X(i)+'" y2="'+B+'" stroke="'+C_INK+'" stroke-opacity=".07"/>';
  [[warm, C_WARM, "chain-warm"], [base, C_BASE, "chain-base"]].forEach(function(c){
    s += '<path id="'+c[2]+'" d="'+path(c[0])+'" fill="none" stroke="'+c[1]+'" stroke-width="3.2" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">' +
         '<animate attributeName="stroke-dashoffset" from="1" to="0" dur="1.8s" fill="freeze" calcMode="spline" keySplines=".4 0 .2 1" keyTimes="0;1"/></path>';
    for(var k = 0; k < 3; k++)
      s += '<circle r="4.5" fill="'+c[1]+'"><animateMotion dur="7s" begin="'+(1.8 + k*2.3)+'s" repeatCount="indefinite" rotate="0"><mpath href="#'+c[2]+'"/></animateMotion>' +
           '<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.06;.94;1" dur="7s" begin="'+(1.8 + k*2.3)+'s" repeatCount="indefinite"/></circle>';
  });
  CHAIN.forEach(function(n, i){
    s += '<circle cx="'+X(i)+'" cy="'+(B+26)+'" r="13" fill="#fff" stroke="'+(i>=4&&i<=5?C_WARM:C_BASE)+'" stroke-width="1.5"/>' +
         '<text x="'+X(i)+'" y="'+(B+30.5)+'" text-anchor="middle" font-size="12" font-weight="600" fill="'+C_INK+'">'+(i+1)+'</text>' +
         '<text x="'+X(i)+'" y="'+(B+62)+'" text-anchor="middle" font-size="13" fill="'+C_INK+'">'+n+'</text>';
  });
  return s + "</svg>";
}

/* ---------- overview: the four scenarios as warming ranges ---------- */
function scenFig(rows){
  var W = 1100, rowH = 46, L = 250, R = 300, T = 30, H = T + rows.length * rowH + 34, max = 6;
  var X = function(v){ return L + v / max * (W - L - R); };
  var s = svgOpen(W, H, "Projected warming for each scenario");
  for(var t = 0; t <= max; t++){
    s += '<line x1="'+X(t)+'" y1="'+(T-6)+'" x2="'+X(t)+'" y2="'+(H-30)+'" stroke="'+C_INK+'" stroke-opacity=".08"/>' +
         '<text x="'+X(t)+'" y="'+(H-10)+'" text-anchor="middle" font-size="12" fill="'+C_INK+'">'+t+' \u00b0C</text>';
  }
  rows.forEach(function(r, i){
    var y = T + i * rowH + 14, col = i === 0 ? C_BASE : C_WARM;
    s += '<text x="0" y="'+(y+1)+'" font-size="14" font-weight="600" fill="'+C_INK+'">'+esc(r.label)+'</text>' +
         '<text x="0" y="'+(y+18)+'" font-size="12" fill="'+C_INK+'" fill-opacity=".65">'+(r.ipcc ? esc(r.ipcc) : "today\u2019s climate, projected")+'</text>' +
         '<rect x="'+X(r.low)+'" y="'+(y-3)+'" width="0" height="10" rx="5" fill="'+col+'" fill-opacity=".28"><animate attributeName="width" from="0" to="'+(X(r.high)-X(r.low))+'" dur=".9s" begin="'+(i*.12)+'s" fill="freeze"/></rect>' +
         '<circle cx="'+X(r.warming)+'" cy="'+(y+2)+'" r="7" fill="'+col+'" stroke="#fff" stroke-width="2"/>' +
         '<text x="'+(X(r.high)+14)+'" y="'+(y+6)+'" font-size="12.5" font-weight="600" fill="'+C_INK+'">+'+r.warming+' \u00b0C</text>' +
         '<text x="'+(W-R+40)+'" y="'+(y+6)+'" font-size="13" fill="'+C_INK+'">data from '+esc(r.region)+'</text>';
  });
  return s + "</svg>";
}

/* ---------- concentration through the stages ---------- */
function profileChart(pr, pr2){
  var names = Object.keys(pr.stages), W = 860, H = 410, L = 64, R = 20, T = 18, B = 250;
  var all = [];
  [pr, pr2].forEach(function(p){ if(p) names.forEach(function(n){ p.stages[n].forEach(function(v){ if(isFinite(v)) all.push(v); }); }); });
  if(!all.length) return "";
  var lo = Math.floor(Math.min.apply(null, all)), hi = Math.ceil(Math.max.apply(null, all)); if(hi === lo) hi = lo + 1;
  var X = function(i){ return L + 20 + i * (W - L - R - 40) / (names.length - 1); };
  var Y = function(v){ return B - (v - lo) / (hi - lo) * (B - T); };
  var s = svgOpen(W, H, "Concentration at each stage of the chain");
  niceTicks(lo, hi, 5).forEach(function(t){
    s += '<line x1="'+L+'" y1="'+Y(t)+'" x2="'+(W-R)+'" y2="'+Y(t)+'" stroke="'+C_INK+'" stroke-opacity=".08"/>' +
         '<text x="'+(L-10)+'" y="'+(Y(t)+4)+'" text-anchor="end" font-size="12" fill="'+C_INK+'">'+t+'</text>';
  });
  function series(p, col){
    var up = "", dn = "", mid = "";
    names.forEach(function(n, i){
      var q = p.stages[n];
      up += (i ? "L" : "M") + X(i) + " " + Y(q[4]); dn = "L" + X(i) + " " + Y(q[0]) + dn; mid += (i ? "L" : "M") + X(i) + " " + Y(q[2]);
    });
    var o = '<path d="'+up+dn+'Z" fill="'+col+'" fill-opacity=".14"/><path d="'+mid+'" fill="none" stroke="'+col+'" stroke-width="2.6" stroke-linejoin="round"/>';
    names.forEach(function(n, i){ o += '<circle cx="'+X(i)+'" cy="'+Y(p.stages[n][2])+'" r="4.5" fill="#fff" stroke="'+col+'" stroke-width="2.2"/>'; });
    return o;
  }
  if(pr2) s += series(pr2, C_WARM);
  s += series(pr, C_BASE);
  s += axisLine(L, T, L, B) + axisLine(L, B, W - R, B);
  names.forEach(function(n, i){
    var lab = n.replace(/^\d+\s*/, "");
    s += '<text transform="translate('+(X(i)+4)+','+(B+12)+') rotate(-90)" text-anchor="end" font-size="12.5" fill="'+C_INK+'">'+esc(lab)+'</text>';
  });
  s += '<text transform="translate(18,'+((T+B)/2)+') rotate(-90)" text-anchor="middle" font-size="12.5" fill="'+C_INK+'">log\u2081\u2080 CFU per g</text>';
  return s + "</svg>";
}

/* ---------- distribution on a log axis ---------- */
function histChart(h, h2, o){
  o = o || {};
  if(!h || h.empty) return '<p class="quiet">No non-zero values to draw.</p>';
  var W = 860, H = 330, L = 64, R = 20, T = 20, B = 232;
  var lo = h.log10_edges[0], hi = h.log10_edges[h.log10_edges.length - 1];
  if(h2 && !h2.empty){ lo = Math.min(lo, h2.log10_edges[0]); hi = Math.max(hi, h2.log10_edges[h2.log10_edges.length - 1]); }
  (o.lines || []).forEach(function(m){ if(m.x > 0){ lo = Math.min(lo, Math.log10(m.x) - .2); hi = Math.max(hi, Math.log10(m.x) + .2); } });
  var X = function(v){ return L + (v - lo) / (hi - lo) * (W - L - R); };
  var tot = function(hh){ return hh.counts.reduce(function(a, b){ return a + b; }, 0) || 1; };
  var mx = Math.max.apply(null, h.counts.map(function(c){ return c / tot(h); }));
  if(h2 && !h2.empty) mx = Math.max(mx, Math.max.apply(null, h2.counts.map(function(c){ return c / tot(h2); })));
  var Y = function(f){ return B - f / mx * (B - T); };
  var s = svgOpen(W, H, o.label || "Distribution of the result");
  function bars(hh, col, op){
    var out = "", n = tot(hh);
    hh.counts.forEach(function(c, i){
      var x0 = X(hh.log10_edges[i]), x1 = X(hh.log10_edges[i+1]), y = Y(c / n);
      out += '<rect x="'+(x0+.6)+'" y="'+y+'" width="'+Math.max(.5, x1-x0-1.2)+'" height="'+(B-y)+'" fill="'+col+'" fill-opacity="'+op+'" rx="2"/>';
    });
    return out;
  }
  s += bars(h, C_BASE, h2 && !h2.empty ? .55 : .85);
  if(h2 && !h2.empty) s += bars(h2, C_WARM, .55);
  s += axisLine(L, T, L, B) + axisLine(L, B, W - R, B);
  for(var e = Math.ceil(lo); e <= Math.floor(hi); e += Math.max(1, Math.ceil((hi - lo) / 8)))
    s += '<line x1="'+X(e)+'" y1="'+B+'" x2="'+X(e)+'" y2="'+(B+5)+'" stroke="'+C_INK+'"/>' +
         '<text transform="translate('+(X(e)+4)+','+(B+12)+') rotate(-90)" text-anchor="end" font-size="12" fill="'+C_INK+'">10'+sup(e)+'</text>';
  (o.lines || []).forEach(function(m){
    if(!(m.x > 0)) return; var x = X(Math.log10(m.x));
    s += '<line x1="'+x+'" y1="'+T+'" x2="'+x+'" y2="'+B+'" stroke="'+(m.color||C_BAD)+'" stroke-width="1.6" stroke-dasharray="5 4"/>' +
         '<text x="'+(x + (x > W - 220 ? -8 : 8))+'" y="'+(T+12)+'" text-anchor="'+(x > W - 220 ? "end" : "start")+'" font-size="12" font-weight="600" fill="'+(m.color||C_BAD)+'">'+esc(m.label)+'</text>';
  });
  s += '<text x="'+((L+W-R)/2)+'" y="'+(H-6)+'" text-anchor="middle" font-size="12.5" fill="'+C_INK+'">'+esc(o.xlabel || "")+'</text>' +
       '<text transform="translate(18,'+((T+B)/2)+') rotate(-90)" text-anchor="middle" font-size="12.5" fill="'+C_INK+'">share of simulated values</text>';
  return s + "</svg>";
}

/* ---------- sensitivity ---------- */
function tornado(rows, names){
  rows = rows.slice(0, 8);
  if(!rows.length) return '<p class="quiet">No input varied in this run.</p>';
  var W = 860, rh = 34, L = 250, R = 70, T = 10, H = T + rows.length * rh + 40, mid = L + (W - L - R) / 2;
  var mx = Math.max.apply(null, rows.map(function(r){ return Math.abs(r.spearman); })) || 1;
  var s = svgOpen(W, H, "Rank correlation of each input with the result");
  rows.forEach(function(r, i){
    var y = T + i * rh, w = Math.abs(r.spearman) / mx * ((W - L - R) / 2 - 4), pos = r.spearman >= 0;
    s += '<text x="'+(L-14)+'" y="'+(y+20)+'" text-anchor="end" font-size="13" fill="'+C_INK+'">'+esc((names && names[r.input]) || r.input)+'</text>' +
         '<rect x="'+(pos ? mid : mid - w)+'" y="'+(y+7)+'" width="'+w+'" height="18" rx="5" fill="'+(pos ? C_BASE : C_WARM)+'" fill-opacity=".85"/>' +
         '<text x="'+(pos ? mid + w + 8 : mid - w - 8)+'" y="'+(y+20)+'" text-anchor="'+(pos ? "start" : "end")+'" font-size="12.5" fill="'+C_INK+'">'+r.spearman.toFixed(2)+'</text>';
  });
  s += axisLine(mid, T, mid, H - 34);
  s += '<text x="'+mid+'" y="'+(H-10)+'" text-anchor="middle" font-size="12.5" fill="'+C_INK+'">Spearman rank correlation with the result</text>';
  return s + "</svg>";
}

/* ---------- ranges on a log axis: one row per scenario or run ---------- */
function rangeChart(rows, o){
  o = o || {};
  rows = rows.filter(function(r){ return r.mean > 0; });
  if(!rows.length) return "";
  var W = 860, rh = 54, L = 210, R = 40, T = 26, H = T + rows.length * rh + 62;
  var vals = []; rows.forEach(function(r){ [r.p5, r.p95, r.mean, r.pub && r.pub.mean, r.pub && r.pub.p5, r.pub && r.pub.p95].forEach(function(v){ if(v > 0) vals.push(Math.log10(v)); }); });
  if(o.ref) vals.push(Math.log10(o.ref));
  var lo = Math.floor(Math.min.apply(null, vals) - .2), hi = Math.ceil(Math.max.apply(null, vals) + .2);
  var X = function(v){ return L + (Math.log10(v) - lo) / (hi - lo) * (W - L - R); };
  var s = svgOpen(W, H, o.label || "Mean with 5th to 95th percentile range");
  for(var e = lo; e <= hi; e++)
    s += '<line x1="'+X(Math.pow(10,e))+'" y1="'+(T-8)+'" x2="'+X(Math.pow(10,e))+'" y2="'+(H-56)+'" stroke="'+C_INK+'" stroke-opacity=".08"/>' +
         '<text transform="translate('+(X(Math.pow(10,e))+4)+','+(H-48)+') rotate(-90)" text-anchor="end" font-size="12" fill="'+C_INK+'">10'+sup(e)+'</text>';
  if(o.ref){
    var xr = X(o.ref);
    s += '<line x1="'+xr+'" y1="'+(T-12)+'" x2="'+xr+'" y2="'+(H-56)+'" stroke="'+C_BAD+'" stroke-width="1.6" stroke-dasharray="5 4"/>' +
         '<text x="'+(xr-8)+'" y="'+(T-2)+'" text-anchor="end" font-size="12" font-weight="600" fill="'+C_BAD+'">'+esc(o.refLabel || "")+'</text>';
  }
  rows.forEach(function(r, i){
    var y = T + i * rh + 20, col = r.warm ? C_WARM : C_BASE;
    s += '<text x="0" y="'+(y-2)+'" font-size="13.5" font-weight="600" fill="'+C_INK+'">'+esc(r.label)+'</text>' +
         (r.sub ? '<text x="0" y="'+(y+14)+'" font-size="12" fill="'+C_INK+'" fill-opacity=".65">'+esc(r.sub)+'</text>' : "");
    if(r.p5 > 0 && r.p95 > 0)
      s += '<line x1="'+X(r.p5)+'" y1="'+y+'" x2="'+X(r.p95)+'" y2="'+y+'" stroke="'+col+'" stroke-width="6" stroke-linecap="round" stroke-opacity=".35"/>' +
           '<line x1="'+X(r.p5)+'" y1="'+(y-7)+'" x2="'+X(r.p5)+'" y2="'+(y+7)+'" stroke="'+col+'" stroke-width="2"/>' +
           '<line x1="'+X(r.p95)+'" y1="'+(y-7)+'" x2="'+X(r.p95)+'" y2="'+(y+7)+'" stroke="'+col+'" stroke-width="2"/>';
    s += '<circle cx="'+X(r.mean)+'" cy="'+y+'" r="7" fill="'+col+'" stroke="#fff" stroke-width="2"/>';
    if(r.pub)
      s += '<path d="M'+(X(r.pub.mean)-6)+' '+(y+13)+'h12l-6 -9z" fill="'+C_INK+'"/>';
  });
  s += axisLine(L, H - 56, W - R, H - 56);
  s += '<text x="'+((L+W-R)/2)+'" y="'+(H-4)+'" text-anchor="middle" font-size="12.5" fill="'+C_INK+'">'+esc(o.xlabel || "")+'</text>';
  return s + "</svg>";
}
