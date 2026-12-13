/* AnimaRig charts.js — interactive canvas charts strictly from window.ANIMARIG_SIM_DATA. */
(function () {
  "use strict";
  var D = window.ANIMARIG_SIM_DATA;
  if (!D) return;
  var charts = [], raf = 0, t0 = 0;
  var COL = { bg: "#0B1220", grid: "rgba(148,163,184,0.12)", axis: "rgba(148,163,184,0.42)", text: "#8C9BAD", text2: "#E6EDF6" };
  var SERIES = [
    { k: "M1_EliteCraft", c: "#00E096", w: 2.6, label: "M1 Elite ✓" },
    { k: "M2_EliteUnity", c: "#5AD9F5", w: 2.2, label: "M2 EliteUnity ✓" },
    { k: "M5_ClippingLazy", c: "#FF4D6D", w: 1.6, label: "M5 Clipping ✗" },
    { k: "M8_FrontRunner", c: "#FF8A5C", w: 1.6, label: "M8 FrontRunner ✗" },
    { k: "M7_SybilFarm", c: "#C77DFF", w: 1.6, label: "M7 SybilFarm ✗" },
    { k: "M6_Plagiarist", c: "#FF2E63", w: 1.8, label: "M6 Plagiarist ✗" },
    { k: "V5_LazyVal", c: "#F5B731", w: 1.6, label: "V5 LazyVal ✗", validator: "V5_LazyRandom" }
  ];
  function css(c) { return c; }
  function mapY(v, min, max, top, bot) { return bot - (v - min) / (max - min) * (bot - top); }
  function niceTicks(min, max, n) {
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / n)));
    var err = span / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var out = [], v = Math.ceil(min / step) * step;
    for (; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function fmt(v) { return Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : (Math.round(v * 10) / 10).toString(); }

  function seriesData(s) {
    return D.epoch_series.map(function (e) {
      var m, cum;
      if (s.validator) {
        var v = e.validators && e.validators[s.validator];
        cum = v ? v.cumulative_profit : 0;
      } else {
        m = e.miners[s.k]; cum = m ? m.cumulative_profit : 0;
      }
      return { epoch: e.epoch, v: cum, net: s.validator ? 0 : e.miners[s.k].net_profit };
    });
  }

  function setup(cv) {
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c: c, w: r.width, h: r.height };
  }
  function frameOf(cv, padL, padR, padT, padB) { var r = cv.getBoundingClientRect(); return { L: padL, R: r.width - padR, T: padT, B: r.height - padB, w: r.width, h: r.height }; }
  function axis(c, f, yMin, yMax, xMin, xMax, xLabel, yFmt) {
    c.strokeStyle = COL.grid; c.lineWidth = 1; c.fillStyle = COL.text; c.font = '600 9.5px "Cascadia Code",Consolas,monospace'; c.textAlign = "right"; c.textBaseline = "middle";
    niceTicks(yMin, yMax, 4).forEach(function (v) {
      var y = mapY(v, yMin, yMax, f.T, f.B);
      c.strokeStyle = v === 0 ? "rgba(148,163,184,0.35)" : COL.grid; c.beginPath(); c.moveTo(f.L, y); c.lineTo(f.R, y); c.stroke();
      c.fillText(yFmt(v), f.L - 5, y);
    });
    c.textAlign = "center"; c.textBaseline = "top";
    for (var x = xMin; x <= xMax; x += (xMax - xMin > 10 ? 5 : 2)) {
      var px = f.L + (x - xMin) / (xMax - xMin) * (f.R - f.L);
      c.strokeStyle = "rgba(148,163,184,0.08)"; c.beginPath(); c.moveTo(px, f.T); c.lineTo(px, f.B); c.stroke();
      c.fillStyle = COL.text; c.fillText(xLabel + x, px, f.B + 4);
    }
  }

  function drawProfit(cv, hover) {
    var s = setup(cv), c = s.c, f = frameOf(cv, 46, 64, 20, 22);
    var all = SERIES.map(seriesData);
    var vals = []; all.forEach(function (a) { a.forEach(function (d) { vals.push(d.v); }); });
    var yMin = Math.min.apply(null, vals) * 1.06, yMax = Math.max.apply(null, vals) * 1.08;
    axis(c, f, yMin, yMax, 0, 20, "ep", function (v) { return (v > 0 ? "+" : "") + fmt(v); });
    var legend = [{ k: "M1_EliteCraft", t: "M1" }, { k: "M2_EliteUnity", t: "M2" }, { k: "M8_FrontRunner", t: "M8" }, { k: "M5_ClippingLazy", t: "M5" }, { k: "V5_LazyVal", t: "V5" }, { k: "M7_SybilFarm", t: "M7" }, { k: "M6_Plagiarist", t: "M6" }];
    var lx = f.L + 4, ly = f.T - 7;
    c.textBaseline = "middle"; c.textAlign = "left"; c.font = '700 9.5px "Cascadia Code",Consolas,monospace';
    legend.forEach(function (it) {
      var sr = SERIES.filter(function (q) { return q.k === it.k; })[0]; if (!sr) return;
      c.fillStyle = sr.c; c.beginPath(); c.arc(lx + 3, ly, 3, 0, 6.283); c.fill();
      c.fillText(it.t, lx + 9, ly); lx += 9 + c.measureText(it.t).width + 10;
    });
    function pxy(d) { return { x: f.L + (d.epoch - 1) / 19 * (f.R - f.L), y: mapY(d.v, yMin, yMax, f.T, f.B) }; }
    all.forEach(function (a, i) {
      var sr = SERIES[i]; c.strokeStyle = sr.c; c.lineWidth = sr.w; c.lineJoin = "round"; c.beginPath();
      a.forEach(function (d, j) { var p = pxy(d); if (j === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
      c.stroke();
    });
    // end labels, de-overlapped in label space
    var labels = all.map(function (a, i) { var last = a[a.length - 1], p = pxy(last); return { i: i, y: p.y, x: p.x, v: last.v, sr: SERIES[i] }; });
    labels.sort(function (p, q) { return p.y - q.y; });
    var minGap = 11.5;
    for (var k = 1; k < labels.length; k++) if (labels[k].y - labels[k - 1].y < minGap) labels[k].y = labels[k - 1].y + minGap;
    labels.forEach(function (L) {
      c.fillStyle = L.sr.c; c.font = '700 9.5px "Cascadia Code",Consolas,monospace'; c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText((L.v >= 0 ? "+" : "−") + fmt(Math.abs(L.v)), f.R + 6, L.y);
      c.beginPath(); c.arc(L.x, pxy(all[L.i][all[L.i].length - 1]).y, 2.4, 0, 6.283); c.fill();
    });
    if (hover && hover.x >= f.L && hover.x <= f.R) {
      var ep = Math.max(1, Math.min(20, Math.round((hover.x - f.L) / (f.R - f.L) * 19) + 1));
      var x = f.L + (ep - 1) / 19 * (f.R - f.L);
      c.strokeStyle = "rgba(230,237,246,0.35)"; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, f.T); c.lineTo(x, f.B); c.stroke(); c.setLineDash([]);
      all.forEach(function (a, i) { var d = a[ep - 1]; c.fillStyle = SERIES[i].c; c.beginPath(); c.arc(x, mapY(d.v, yMin, yMax, f.T, f.B), 3, 0, 6.283); c.fill(); });
      var lines = ["epoch " + ep].concat(SERIES.map(function (sr, i) { return sr.label + "  " + (all[i][ep - 1].v >= 0 ? "+" : "−") + fmt(Math.abs(all[i][ep - 1].v)) + " α"; }));
      return { ep: ep, x: x, lines: lines };
    }
    return null;
  }
  function drawSybil(cv, hover) {
    var pts = D.sweeps.sybil_clone_live_sweep;
    var s = setup(cv), c = s.c, f = frameOf(cv, 44, 10, 10, 24);
    var yMin = -160, yMax = 50;
    axis(c, f, yMin, yMax, 0, 1, "", function (v) { return v; });
    var n = pts.length, bw = Math.min(30, (f.R - f.L) / n * 0.42);
    c.textAlign = "center"; c.textBaseline = "bottom";
    var hoverI = -1;
    pts.forEach(function (p, i) {
      var x = f.L + (i + 0.5) / n * (f.R - f.L);
      var y0 = mapY(0, yMin, yMax, f.T, f.B), y1 = mapY(p.net_profit, yMin, yMax, f.T, f.B);
      var pos = p.net_profit >= 0;
      c.fillStyle = pos ? "rgba(0,224,150,0.75)" : "rgba(255,77,109,0.72)";
      c.fillRect(x - bw / 2, Math.min(y0, y1), bw, Math.abs(y1 - y0));
      c.strokeStyle = pos ? "#00E096" : "#FF4D6D"; c.lineWidth = 1; c.strokeRect(x - bw / 2, Math.min(y0, y1), bw, Math.abs(y1 - y0));
      c.fillStyle = COL.text2; c.font = '700 9.5px "Cascadia Code",Consolas,monospace'; c.textBaseline = "bottom";
      c.fillText((p.net_profit >= 0 ? "+" : "−") + Math.abs(p.net_profit).toFixed(2), x, pos ? Math.min(y0, y1) - 3 : Math.max(y0, y1) + 12);
      c.fillStyle = COL.text; c.textBaseline = "top"; c.fillText("k=" + p.k, x, f.B + 4);
      if (hover && hover.x >= f.L + i / n * (f.R - f.L) && hover.x < f.L + (i + 1) / n * (f.R - f.L)) {
        hoverI = i;
        c.strokeStyle = "rgba(230,237,246,0.25)"; c.setLineDash([3, 3]); c.strokeRect(x - bw / 2 - 3, f.T + 2, bw + 6, f.B - f.T - 4); c.setLineDash([]);
      }
    });
    // collapse curve k^-2.75 (normalised to k=1 cluster power)
    c.strokeStyle = "rgba(245,183,49,0.9)"; c.lineWidth = 1.6; c.beginPath();
    pts.forEach(function (p, i) {
      var x = f.L + (i + 0.5) / n * (f.R - f.L), y = mapY(40 * p.cluster_power_ratio_k1, yMin, yMax, f.T, f.B);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    });
    c.stroke();
    c.fillStyle = "rgba(245,183,49,0.9)"; c.font = '600 9px "Cascadia Code",Consolas,monospace'; c.textAlign = "left"; c.textBaseline = "top";
    c.fillText("簇功率 k^-2.75", f.R - 74, f.T + 2);
    if (hoverI >= 0) {
      var p = pts[hoverI];
      return { ep: "k=" + p.k, x: f.L + (hoverI + 0.5) / n * (f.R - f.L), lines: ["k = " + p.k, "aggregate reward  " + p.aggregate_reward.toFixed(3) + " α/ep", "cluster power  " + (p.cluster_power_ratio_k1 * 100).toFixed(2) + "% (k^-2.75)", "net 20ep  " + (p.net_profit >= 0 ? "+" : "−") + Math.abs(p.net_profit).toFixed(2) + " α"] };
    }
    return null;
  }

  function drawClip(cv, hover) {
    var sweep = D.sweeps.clipping_sweep;
    var s = setup(cv), c = s.c, f = frameOf(cv, 44, 10, 10, 24);
    var xMax = 3.5, yMin = 0, yMax = 1.0;
    axis(c, f, yMin, yMax, 0, 0, "", function (v) { return v.toFixed(1); });
    c.fillStyle = COL.text; c.font = '600 9px "Cascadia Code",Consolas,monospace'; c.textAlign = "center"; c.textBaseline = "top";
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach(function (x) {
      var px = f.L + x / xMax * (f.R - f.L); c.fillText(x.toFixed(1) + (x === 3.5 ? "%" : ""), px, f.B + 3);
    });
    c.textAlign = "left"; c.fillText("ρ_clip", f.L - 4, f.B + 13);
    // cliff shading
    var xc = f.L + 2.5 / xMax * (f.R - f.L);
    c.fillStyle = "rgba(255,77,109,0.10)"; c.fillRect(xc, f.T, f.R - xc, f.B - f.T);
    c.fillStyle = "#FF4D6D"; c.font = '700 9px "Cascadia Code",Consolas,monospace'; c.textAlign = "left";
    c.textAlign = "right"; c.fillText("硬闸门 2.5%", f.R - 6, f.T + 3);
    // smooth curve below 2.5
    c.beginPath(); c.strokeStyle = "#00E096"; c.lineWidth = 2;
    sweep.forEach(function (p) {
      if (p.rho_clip * 100 > 2.5 + 1e-9) return;
      var x = f.L + p.rho_clip * 100 / xMax * (f.R - f.L), y = mapY(p.Q_tech, yMin, yMax, f.T, f.B);
      if (p.rho_clip === 0) c.moveTo(x, y); else c.lineTo(x, y);
    });
    c.stroke();
    var lastOK = sweep.filter(function (p) { return p.rho_clip * 100 <= 2.5 + 1e-9; }).slice(-1)[0];
    var x1 = f.L + 2.5 / xMax * (f.R - f.L), y1 = mapY(lastOK.Q_tech, yMin, yMax, f.T, f.B), y2 = mapY(0, yMin, yMax, f.T, f.B);
    c.beginPath(); c.strokeStyle = "#FF4D6D"; c.lineWidth = 2.2; c.setLineDash([4, 3]); c.moveTo(x1, y1); c.lineTo(x1, y2); c.stroke(); c.setLineDash([]);
    // labels
    c.fillStyle = "#00E096"; c.font = '700 9.5px "Cascadia Code",Consolas,monospace'; c.textAlign = "left"; c.textBaseline = "bottom";
    c.fillText("0% → " + sweep[0].Q_tech.toFixed(4), f.L + 6, f.T + 2);
    c.textAlign = "right"; c.fillText("2.50% → " + lastOK.Q_tech.toFixed(4), x1 - 3, y1 - 8);
    c.fillStyle = "#FF4D6D"; c.textAlign = "right"; c.fillText(">2.5% → 0.0000", f.R - 6, f.T + 30);
    if (hover && hover.x >= f.L && hover.x <= f.R) {
      var rho = Math.min(3.5, Math.max(0, (hover.x - f.L) / (f.R - f.L) * xMax));
      var i = Math.min(sweep.length - 1, Math.max(0, Math.round(rho / 100 / 0.0005)));
      var p = sweep[i];
      var x = f.L + (hover.x - f.L);
      c.strokeStyle = "rgba(230,237,246,0.3)"; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, f.T); c.lineTo(x, f.B); c.stroke(); c.setLineDash([]);
      if (p.Q_tech > 0) { c.fillStyle = "#00E096"; c.beginPath(); c.arc(f.L + p.rho_clip * 100 / xMax * (f.R - f.L), mapY(p.Q_tech, yMin, yMax, f.T, f.B), 3, 0, 6.283); c.fill(); }
      return { ep: "ρ " + (p.rho_clip * 100).toFixed(2) + "%", x: x, lines: ["ρ_clip = " + (p.rho_clip * 100).toFixed(2) + "%", "gate " + (p.gate_pass ? "PASS" : "FAIL (G_phys=0)"), "Q_tech = " + p.Q_tech.toFixed(4), p.reason ? "reason: " + p.reason : "reason: —"] };
    }
    return null;
  }

  var jobs = [];
  function drawAll() {
    jobs.forEach(function (j) { if (j.cv.offsetParent !== null) j.draw(); });
  }
  function attach(id, fn) {
    var cv = document.getElementById(id); if (!cv) return;
    var job = { cv: cv, draw: function () { var h = fn(cv, job.hover); job.hoverResult = h; } };
    cv.addEventListener("mousemove", function (e) {
      var r = cv.getBoundingClientRect(); job.hover = { x: e.clientX - r.left, y: e.clientY - r.top };
      job.draw();
      var tip = document.getElementById("simTip");
      if (job.hoverResult) {
        tip.hidden = false; tip.innerHTML = job.hoverResult.lines.map(function (l, i) { return i === 0 ? "<b>" + l + "</b>" : l; }).join("<br>");
        tip.style.left = (cv.offsetLeft + job.hoverResult.x) + "px";
        tip.style.top = (cv.offsetTop + 30) + "px";
      } else tip.hidden = true;
    });
    cv.addEventListener("mouseleave", function () { job.hover = null; var tip = document.getElementById("simTip"); if (tip) tip.hidden = true; job.draw(); });
    jobs.push(job);
  }
  function init() { attach("chartProfit", drawProfit); attach("chartSybil", drawSybil); attach("chartClip", drawClip); }
  window.AnimaCharts = { init: init, drawAll: function () { t0 = performance.now(); drawAll(); } };
})();
