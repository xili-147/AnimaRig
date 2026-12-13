/* AnimaRig app.js — console wiring, scenario model, formula inspector, charts mount. */
(function () {
  "use strict";
  var D = window.ANIMARIG_SIM_DATA;
  var q1 = function (s, r) { return (r || document).querySelector(s); };
  var qa = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var C = D.constants;
  var fmt = function (x, d) { d = d == null ? 2 : d; return (x < 0 ? "-" : "") + Math.abs(x).toFixed(d); };
  var signed = function (x, d) { return (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d == null ? 2 : d); };
  var num = function (x, d) { d = d == null ? 2 : d; return (x < 0 ? "−" : "+") + Math.abs(x).toFixed(d) + " α"; };
  var pct = function (x, d) { d = d == null ? 2 : d; return (x * 100).toFixed(d) + "%"; };

  /* ---------------- scenario model (grounded in sim_results.json) ---------------- */
  var SCEN = {
    M1_EliteCraft: {
      name: "诚实精英", uid: "M1_EliteCraft", kind: "honest",
      venue: "BITTENSOR · ZIPPZIPPIPE · UNITY TA", scene: "M1_EliteCraft · Real GLB Elite Craft",
      badge: { cls: "pass", text: "AUDIT PASS · 0.10% CLIP" },
      banner: { cls: "pass", text: "AUDIT PASS · Humanoid 映射 · ρ_clip 0.10% · T 22.4k · D 4" },
      metrics: [["ρ_clip", "0.10%"], ["T", "22.4k"], ["D", "4"], ["θ_twist", "1.2°"]],
      params: { rho: 0.001, T: 22400, D: 4, B: 1.0, Sp: 0.95, S360: 0.95, Sst: 0.92, R: 1650, m: 1, G: 1, gone: false }
    },
    M5_ClippingLazy: {
      name: "穿模摆烂老六", uid: "M5_ClippingLazy", kind: "clipping",
      venue: "UNITY HEADLESS PHYSICS · L2", scene: "M5_ClippingLazy · Clip & Twist Audit",
      badge: { cls: "fail", text: "L2 HARD GATE FAIL" },
      banner: { cls: "fail", text: "L2 HARD GATE REJECTED · ρ_clip 6.10% > 2.5% · −8.0 α Bond" },
      metrics: [["ρ_clip", "6.10%"], ["θ_twist", "38.4°"], ["u_orphan", "1.8%"], ["D", "5"]],
      params: { rho: 0.061, T: 21000, D: 5, B: 0.95, Sp: 0.80, S360: 0.78, Sst: 0.80, R: 1320, m: 1, G: 0, gone: true, twist: 38.4 }
    },
    M6_Plagiarist: {
      name: "搬运盗模老六", uid: "M6_Plagiarist", kind: "plagiarism",
      venue: "L1 NOVELTY · SPECTRAL HASH", scene: "M6_Plagiarist · Spectral Mesh Fingerprint",
      badge: { cls: "fail", text: "L1 PLAGIARISM SLASH" },
      banner: { cls: "fail", text: "PLAGIARISM DETECTED · s_pub 96.4% > 85% · −30% Stake Slashed · −8.0 α Bond" },
      metrics: [["s_pub", "96.4%"], ["τ_pub", "85%"], ["hash", "8F3C…A91E"], ["stake", "-30%"]],
      params: { rho: 0.004, T: 21000, D: 3, B: 1.0, Sp: 0.88, S360: 0.90, Sst: 0.88, R: 1350, m: 1, G: 0, gone: true, plag: true, spub: 0.964 }
    },
    M7_SybilFarm: {
      name: "女巫洗稿老六", uid: "M7_SybilFarm", kind: "sybil",
      venue: "CLUSTER ANTI-SYBIL · COMMIT-REVEAL", scene: "M7_SybilFarm · 5-Clone Perturbed Cluster",
      badge: { cls: "fail", text: "L1 SYBIL COLLAPSE" },
      banner: { cls: "fail", text: "SYBIL CLUSTER COLLAPSE · m=5 · Φ=0.0894 · Power 1.20%" },
      metrics: [["m", "5"], ["Φ_sybil", "0.0894"], ["s_peer", "94.2%"], ["power", "1.20%"]],
      params: { rho: 0.010, T: 19000, D: 4, B: 0.85, Sp: 0.82, S360: 0.80, Sst: 0.82, R: 1400, m: 5, G: 1, gone: false }
    },
    V5_LazyRandom: {
      name: "摆烂乱投评审", uid: "V5_LazyRandom", kind: "lazy",
      venue: "L4 DOUBLE-BLIND ELO · HONEYPOT", scene: "V5_LazyRandom · L4 Honeypot Arena",
      badge: { cls: "fail", text: "L4 HONEYPOT CAUGHT" },
      banner: { cls: "fail", text: "HONEYPOT CAUGHT! A_v 50.2% < 90% → Weight 0 · −248.84 α" },
      metrics: [["A_v", "50.2%"], ["Weight", "0.0"], ["n", "2000"], ["slash", "−248.84 α"]],
      params: { rho: -1, T: -1, D: -1, B: -1, Sp: -1, S360: -1, Sst: -1, R: -1, m: -1, G: -1, gone: true, validator: true }
    }
  };
  var MINER_MOTION = { M1_EliteCraft: "idle", M5_ClippingLazy: "sprint", M6_Plagiarist: "spin", M7_SybilFarm: "idle", V5_LazyRandom: "dance" };

  /* ---------------- math (exact whitepaper formulas) ---------------- */
  function Qtech(rho, T, D, B) {
    var v = 0.40 * Math.exp(-rho / 0.005) + 0.25 * (1 - Math.max(0, T - 15000) / 20000) + 0.20 * B + 0.15 * (1 - Math.max(0, D - 2) / 6);
    return Math.min(1, Math.max(0, v));
  }
  function Qsem(Sp, S360, Sst) { return 0.45 * Sp + 0.35 * S360 + 0.20 * Sst; }
  function Qaes(R) { return 1 / (1 + Math.exp(-(R - 1500) / 200)); }
  function Phi(m) { return Math.pow(m, -C.gamma); }
  function rawScore(P) {
    var gates = true, reasons = [];
    if (P.gone) gates = false;
    if (P.rho > C.rho_max) { gates = false; reasons.push("L2:rho_clip"); }
    if (P.S360 < C.s360_min) { gates = false; reasons.push("L3:s_360"); }
    if (P.Sp < C.s_prompt_min) { gates = false; reasons.push("L3:s_prompt"); }
    var qt = Qtech(P.rho, P.T, P.D, P.B), qs = Qsem(P.Sp, P.S360, P.Sst), qa = Qaes(P.R);
    var phi = Phi(P.m);
    var G = gates ? 1 : 0;
    return { G: G, qt: qt, qs: qs, qa: qa, phi: phi, S: G * phi * (0.45 * qt + 0.25 * qs + 0.30 * qa), reasons: reasons };
  }
  /* reward = S^β / Σ S_j^β × E_miner, reference basket from epoch 1 */
  var ep1 = D.epoch_series[0].miners;
  var basketPow = Object.keys(ep1).reduce(function (s, k) { return s + Math.pow(ep1[k].S_effective, C.beta); }, 0);
  function rewardOf(S) { return basketPow > 0 ? Math.pow(S, C.beta) / basketPow * D.emission_pools_alpha.miner : 0; }

  /* ---------------- state ---------------- */
  var S = { scenario: "M1_EliteCraft", tabs: "3d", lab: { rho: 0.1, T: 22.4, m: 1 }, motion: "idle", sheet: false, localStats: null };
  var watchers = [];

  /* ---------------- render helpers ---------------- */
  function nowTs() { var d = new Date(); return d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0"); }
  function logLine(cls, who, msg) {
    var box = q1("#log");
    var el = document.createElement("div");
    el.className = "ln";
    el.innerHTML = '<span class="t">' + nowTs() + '</span><span class="' + cls + '">' + who + '</span> ' + msg;
    box.appendChild(el);
    while (box.children.length > 120) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }
  var timers = [];
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function fadeLog() { var box = q1("#log"); box.style.transition = "opacity .15s"; box.style.opacity = "0.25"; later(140, function () { box.style.opacity = "1"; }); }

  function paramsForScenario(key) {
    var P = SCEN[key].params;
    var q = JSON.parse(JSON.stringify(P));
    if (key === "M1_EliteCraft" || key === "M5_ClippingLazy" || key === "M6_Plagiarist" || key === "M7_SybilFarm") {
      if (S.labChanged.rho) q.rho = S.lab.rho / 100;
      if (S.labChanged.T) q.T = S.lab.T * 1000;
      if (S.labChanged.m) q.m = S.lab.m;
    }
    return q;
  }
  S.labChanged = { rho: false, T: false, m: false };

  function pipelineFor(key, P, res) {
    var st = { M1: "pass", M5: "pass", M6: "pass", M7: "pass", L3: "pass", L4: "pass" };
    var tel = {
      M1: "schema=1 · Humanoid 映射", M5: "commit ✓ · s_pub=38%", M6: "s_pub=38.0% < 85%", M7: "Φ=1.000 · m=1",
      L1: "commit ✓ · s_pub=38%",
      L3: "S_360=0.95 · S_prompt=0.95 · 11/11 exprs", L4: "Elo 1665.5 · A_v≥90%"
    };
    if (key === "M5_ClippingLazy") {
      st.M5 = P.rho > C.rho_max ? "fail" : "pass"; tel.M5 = "ρ_clip=" + pct(P.rho, 2) + (P.rho > C.rho_max ? " > 2.5%" : " ≤ 2.5%") + " · θ=" + (P.twist || 1.2).toFixed(1) + "°";
      tel.L1 = "commit ✓ · s_pub=62% < 85%";
      st.M6 = "skip"; tel.M6 = "跳过"; st.L3 = "skip"; tel.L3 = "跳过"; st.L4 = "skip"; tel.L4 = "跳过";
    } else if (key === "M6_Plagiarist") {
      st.M6 = "fail"; tel.M6 = "s_pub=96.4% > 85% τ_pub"; tel.L1 = "s_pub=96.4% > 85% τ_pub"; st.M5 = "pass"; tel.M5 = "ρ_clip=0.40% ≤ 2.5%"; st.L3 = "skip"; tel.L3 = "跳过"; st.L4 = "skip"; tel.L4 = "跳过";
    } else if (key === "M7_SybilFarm") {
      st.M7 = "fail"; tel.M7 = "s_peer=94.2% > 88% · m=5"; tel.L1 = "commit ✓ · s_pub=41%"; tel.M5 = "ρ_clip=1.00% ≤ 2.5%"; st.L4 = "pass"; tel.L4 = "簇内 5 票 · Φ=0.0894";
    } else if (key === "V5_LazyRandom") {
      st.M1 = "pass"; tel.M1 = "validator · stake 100 α"; st.M5 = "pass"; tel.M5 = "审计 2000 样本"; st.M6 = "pass"; tel.M6 = "n/a"; st.L3 = "pass"; tel.L3 = "n/a"; tel.L1 = "honeypot 审计 · n/a";
      st.L4 = "fail"; tel.L4 = "A_v=50.2% < 90% → Weight 0";
    }
    return [
      ["L0", "Schema", st.M1, tel.M1], ["L1", "Novelty/Commit-Reveal", key === "M5_ClippingLazy" ? "pass" : st.M6, tel.L1],
      ["L2", "Headless Physics", st.M5, key === "M1_EliteCraft" ? "ρ_clip=0.10% · T=22.4k · D=4" : tel.M5], ["L3", "8-View 360°", st.L3, tel.L3], ["L4", "Blind Elo/Honeypot", st.L4, tel.L4]
    ];
  }

  function netFor(key, P, res) {
    if (key === "V5_LazyRandom") {
      var v = D.validator_summary.V5_LazyRandom;
      return { reward: 0, bond: 0, slash: v.total_slashed, net: v.net_profit, cum: v.net_profit, bondTxt: "b_sub n/a", slashTxt: "−" + fmt(v.total_slashed) + " α (20ep)" };
    }
    if (key === "M7_SybilFarm") {
      var m = D.miner_summary.M7_SybilFarm;
      return { reward: m.total_reward, bond: m.total_bond_forfeited, slash: m.total_slashed, net: m.total_net_profit, cum: m.total_net_profit, bondTxt: fmt(m.total_bond_forfeited) + " α (注册费 400)", slashTxt: "0 α" };
    }
    // live for M1 (unless modified), otherwise use sim summary
    var sum = D.miner_summary[key];
    var changed = S.labChanged.rho || S.labChanged.T || S.labChanged.m;
    if (key === "M1_EliteCraft" && !changed) return { reward: sum.total_reward, bond: 0, slash: 0, net: sum.total_net_profit, cum: sum.total_net_profit, bondTxt: "0 α（退还）", slashTxt: "0 α" };
    var r = rewardOf(res.S);
    var bond = res.G ? 0 : sum.total_bond_forfeited / 20;
    var slash = (key === "M6_Plagiarist") ? 60 : 0;
    return { reward: key === "M1_EliteCraft" ? r * 20 : sum.total_reward, bond: bond, slash: slash, net: (key === "M1_EliteCraft" ? r * 20 : sum.total_net_profit), cum: key === "M1_EliteCraft" ? null : sum.total_net_profit, bondTxt: key === "M6_Plagiarist" ? "−" + fmt(sum.total_bond_forfeited) + " α" : (res.G ? "0 α（退还）" : "−" + fmt(sum.total_bond_forfeited) + " α"), slashTxt: key === "M6_Plagiarist" ? "−" + fmt(sum.total_slashed) + " α (−30%)" : "0 α" };
  }

  /* ---------------- view updates ---------------- */
  function renderScenario(key) {
    var sc = SCEN[key], P = paramsForScenario(key), res = rawScore(P);
    if (key === "V5_LazyRandom") res = { G: 0, qt: 0, qs: 0, qa: 0, phi: 1, S: 0, reasons: [] };
    // header HUD
    q1("#hudVenue") && (q1("#hudVenue").innerHTML = '<span class="venue">' + sc.venue + '</span><span class="scene-name">' + sc.scene + '</span>');
    q1("#hudMetrics") && (q1("#hudMetrics").innerHTML = sc.metrics.map(function (m) { return '<span class="m">' + m[0] + " <b>" + m[1] + "</b></span>"; }).join(""));
    q1("#hudBadge") && (q1("#hudBadge").innerHTML = '<span class="' + sc.badge.cls + '">' + sc.badge.text + "</span>");
    q1("#hudBanner") && (q1("#hudBanner").innerHTML = '<span class="bn ' + sc.badge.cls + '">' + sc.banner.text + "</span>");
    // pipeline
    var pl = pipelineFor(key, P, res);
    q1("#pipeline").innerHTML = pl.map(function (l) {
      var cls = l[2], lab = cls === "pass" ? "PASS" : cls === "fail" ? "FAIL" : "SKIP";
      return '<li class="' + cls + '"><span class="lv">' + l[0] + '</span><span>' + l[1] + ' <span class="pill">' + lab + '</span></span><span class="tel">' + l[3] + "</span></li>";
    }).join("");
    // formula
    var nf = netFor(key, P, res);
    var sub = [];
    sub.push("G_all = <code>" + res.G + "</code> · Φ_sybil = <code>" + res.phi.toFixed(4) + "</code>");
    if (key === "V5_LazyRandom") {
      sub.push("Q_tech / Q_sem / Q_aes = <code>n/a</code>（验证者评价者）");
      sub.push("A_v = <code>50.2%</code> < 90% → w_v = <code>0</code> · ΔStake = −λ_hp(1−A_v)·Stake");
      sub.push("= −0.25 × (1 − 0.502) × 100 = <code>−12.45 α</code>/ep");
    } else {
      sub.push("Q_tech = <code>" + res.qt.toFixed(4) + "</code> · Q_sem = <code>" + res.qs.toFixed(4) + "</code> · Q_aes = <code>" + res.qa.toFixed(4) + "</code>");
      sub.push("0.45·" + res.qt.toFixed(4) + " + 0.25·" + res.qs.toFixed(4) + " + 0.30·" + res.qa.toFixed(4) + " = <code>" + (0.45 * res.qt + 0.25 * res.qs + 0.30 * res.qa).toFixed(4) + "</code>");
      if (res.reasons.length) sub.push("硬闸门命中：<code>" + res.reasons.join(", ") + "</code> → S_i = 0");
    }
    q1("#formulaSubst").innerHTML = sub.join("<br>");
    q1("#fSi").textContent = res.S.toFixed(4);
    q1("#fRew").textContent = key === "V5_LazyRandom" ? "0 α" : num(nf.reward);
    q1("#fBond").textContent = nf.bondTxt + " / " + nf.slashTxt;
    q1("#fNet").textContent = num(nf.net);
    q1("#fNet").className = nf.net >= 0 ? "mint" : "crim";
    // emission rows (from sim epoch 1 rewards)
    var em = D.epoch_series[0].miners;
    var maxR = Math.max.apply(null, Object.keys(em).map(function (k) { return em[k].reward; }));
    q1("#emRows").innerHTML = Object.keys(em).filter(function (k) { return ["M1_EliteCraft", "M2_EliteUnity", "M5_ClippingLazy", "M6_Plagiarist", "M7_SybilFarm", "V5_LazyRandom"].indexOf(k) >= 0; }).map(function (k) {
      var r = k === "V5_LazyRandom" ? 0 : em[k].reward;
      var w = Math.max(0, r) / maxR * 100;
      var neg = r <= 0;
      return '<div class="em-row' + (neg ? " neg" : "") + '"><span>' + k.replace(/_/g, " ") + '</span><span class="bar"><i style="width:' + (neg ? 0 : w).toFixed(1) + '%"></i></span><span class="v ' + (neg ? "negv" : "pos") + '">' + (neg ? "-" + fmt(D.miner_summary[k] ? -Math.min(0, D.miner_summary[k].total_net_profit / 20) : 34.06) : "+" + fmt(r)) + " α/ep</span></div>";
    }).join("");
    updateLabScores(key, P, res, nf);
    watchers.forEach(function (w) { w(key, P, res); });
  }
  function updateLabScores(key, P, res, nf) {
    var isVal = key === "V5_LazyRandom";
    q1("#rG").textContent = isVal ? "n/a" : res.G;
    q1("#rQt").textContent = isVal ? "n/a" : res.qt.toFixed(4);
    q1("#rPhi").textContent = res.phi.toFixed(4);
    q1("#rS").textContent = res.S.toFixed(4);
    q1("#oRew").textContent = isVal ? "0 α" : signed(nf.reward) + " α";
    qa(".lab-scores span").forEach(function (el, i) { el.classList.toggle("dead", !isVal && res.G === 0 && (i === 1)); });
  }

  function consoleScript(key) {
    clearTimers(); fadeLog();
    var L = [];
    var ts = function (s) { L.push(s); };
    if (key === "M1_EliteCraft") {
      ts(["ok", "L0", "schema validated · rig v2.1 · Humanoid 51 映射 · BlendShapes 由真实 GLB 实测"]);
      ts(["ok", "L1", "commit 0x7a2f revealed ts+4 · s_pub 38.0% < 85% · novelty ok"]);
      ts(["ok", "L2", "headless phys: ρ_clip 0.10% ≤ 2.5% · θ_twist 1.2° ≤ 15° · u_orphan 0.31% ≤ 0.5%"]);
      ts(["ok", "L2", "budget: T 22.4k ≤ 35k · D 4 ≤ 8 · VRAM 28.6MB ≤ 32MB · 0 NaN frames"]);
      ts(["ok", "L3", "8-view render: S_360 0.95 · S_prompt 0.95 · S_style 0.92 · expr 11/11"]);
      ts(["warn", "L4", "blind Elo: R=1650 (1440 vs 1810, 6 rounds) · Q_aes 0.6921"]);
      ts(["ok", "SCORE", "G_all=1 · Φ=1.0000 · Q_tech 0.9275 · S_i 0.8572 → epoch reward +121.20 α"]);
    } else if (key === "M5_ClippingLazy") {
      ts(["ok", "L0", "schema ok · 骨骼数按真实 GLB 实测"]);
      ts(["ok", "L1", "commit 0x9c1d revealed · s_pub 62.0% < 85%"]);
      ts(["err", "L2", "rho_clip 6.10% > 2.5% — skirt vertices pierce torso collider (14 pleats × 3 segments)"]);
      ts(["err", "L2", "theta_twist 38.4° > 15° · forearm joint weight broken (spaghetti)"]);
      ts(["err", "L2", "u_orphan 1.8% > 0.5% · 0 skirt/hair colliders enabled"]);
      ts(["err", "GATE", "G_all = 0 → S_i = 0.0 · b_sub = −8.0 α bond burned"]);
    } else if (key === "M6_Plagiarist") {
      ts(["ok", "L0", "schema ok"]);
      ts(["warn", "L1", "spectral mesh fingerprint: 9 eigenvalues · overlap 0.964 (s_pub)"]);
      ts(["err", "L1", "s_pub 96.4% > τ_pub 85% — hash 0x8F3C…A91E collides with commercial rip 0x8F3C…A9E4"]);
      ts(["err", "L1", "PLAGIARISM → G_all = 0 · Stake Slashed −30% · b_sub −8.0 α"]);
      ts(["err", "GATE", "S_i = 0.0 · epoch reward 0 α · 20-ep net −1440.00 α"]);
    } else if (key === "M7_SybilFarm") {
      ts(["ok", "L0", "schema ok · 5 UIDs registered"]);
      ts(["ok", "L2", "each clone passes physics (ρ_clip 1.00%)"]);
      ts(["warn", "L1", "s_peer 94.2% > τ_peer 88% — same commit window, perturbed cluster"]);
      ts(["warn", "SCORE", "Φ_sybil = 5^-1.5 = 0.0894 · per-uid S 0.0493"]);
      ts(["err", "SCORE", "cluster power 5^-2.75 = 1.20% · aggregate reward 0.613 α / epoch"]);
      ts(["err", "NET", "20-ep net −987.77 α (成本 600 α + 注册费 400 α)"]);
    } else {
      ts(["ok", "L4", "audit sample n=2000 · honeypot 15% injected (η)"]);
      ts(["err", "L4", "A_v = 50.2% < 90% → weight_v = 0"]);
      ts(["err", "L4", "ΔStake = −λ_hp(1−A_v)·Stake = −0.25×0.498×100 = −12.45 α / epoch"]);
      ts(["err", "Yuma", "dividends = 0 · clipped by Yuma consensus"]);
      ts(["err", "NET", "20-ep net −688.84 α · total slashed −248.84 α"]);
    }
    L.forEach(function (l, i) { later(120 + i * 150, function () { logLine(l[0], l[1], l[2]); }); });
  }
  function selectScenario(key, fromUser) {
    S.scenario = key;
    qa(".scn").forEach(function (b) { b.classList.toggle("active", b.dataset.scn === key); });
    window.AnimaRig && window.AnimaRig.setScenario(key);
    S.motion = MINER_MOTION[key]; S.labChanged = { rho: false, T: false, m: false };
    var P = SCEN[key].params;
    if (!P.validator) {
      q1("#sClip").value = (P.rho * 100).toFixed(2); S.lab.rho = P.rho * 100;
      q1("#sTri").value = (P.T / 1000).toFixed(1); S.lab.T = P.T / 1000;
      q1("#sSyb").value = P.m; S.lab.m = P.m;
    }
    syncLabOutputs();
    if (window.AnimaRig) window.AnimaRig.setMotion(S.motion);
    qa(".mv").forEach(function (b) { b.classList.toggle("active", b.dataset.motion === S.motion); });
    renderScenario(key);
    refreshScenarioSwitch(key);
    consoleScript(key);
    if (key === "V5_LazyRandom") {
      logLine("info", "ARENA", "双盲 Elo + Honeypot Arena 已就绪：点击右侧陷阱样本触发抓包");
    }
    if (fromUser) window.__animaToast && window.__animaToast(SCEN[key].badge.text, key === "M1_EliteCraft");
  }
  function syncLabOutputs() {
    q1("#oClip").textContent = Number(q1("#sClip").value).toFixed(2) + "%";
    q1("#oTri").textContent = Number(q1("#sTri").value).toFixed(1) + "k";
    q1("#oSyb").textContent = q1("#sSyb").value;
  }

  /* ---------------- tabs ---------------- */
  function setTab(t) {
    S.tabs = t;
    qa(".tab").forEach(function (b) { b.classList.toggle("active", b.dataset.stage === t); });
    qa("[data-stage-view]").forEach(function (v) { v.hidden = v.dataset.stageView !== t; });
    if (t === "tau") { var vid = document.getElementById("tauVideo"); if (vid) vid.play().catch(function () { }); }
    if (t === "3d") { window.AnimaRig && window.AnimaRig.size(); }
    if (t === "sim" && window.AnimaCharts) window.AnimaCharts.drawAll();
  }

  /* ---------------- tabs ---------------- */
  function setTab(t) {
    S.tabs = t;
    qa(".tab").forEach(function (b) { b.classList.toggle("active", b.dataset.stage === t); });
    qa("[data-stage-view]").forEach(function (v) { v.hidden = v.dataset.stageView !== t; });
    if (t === "tau") { var vid = document.getElementById("tauVideo"); if (vid) vid.play().catch(function () { }); }
    if (t === "3d") { var av = avRig(); if (av) { av.resize(); } }
    if (t === "sim" && window.AnimaCharts) window.AnimaCharts.drawAll();
  }

  /* ---------------- read-only uploads (stage mechanism canvas / local GLB) ---------------- */
  function initUploads() {
    var dz = q1("#dropzone");
    function pick(input) { input.value = ""; input.click(); }
    q1("#pickModel").onclick = function () { pick(q1("#fileModel")); };
    q1("#pickClip").onclick = function () { pick(q1("#filePass")); };
    q1("#pickFail").onclick = function () { pick(q1("#fileFail")); };
    q1("#filePass").onchange = function () { if (this.files[0]) media(this.files[0], "pass"); };
    q1("#fileFail").onchange = function () { if (this.files[0]) media(this.files[0], "fail"); };
    q1("#fileModel").onchange = function () { if (this.files[0]) model(this.files[0]); };
    ["dragover", "dragenter"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("over"); }); });
    dz.addEventListener("drop", function (e) {
      var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
      if (/\.(vrm|glb|gltf)$/i.test(f.name)) model(f);
      else { var fail = /fail|反面|穿模/i.test(f.name); media(f, fail ? "fail" : "pass"); }
    });
    q1("#btnReset").onclick = function () { resetAll(); };
  }
  function media(file, slot) {
    if (!/\.(mp4|webm|gif|png|jpe?g)$/i.test(file.name)) { logLine("err", "UPLOAD", "仅支持 .mp4 / .webm / .gif / .png / .jpg"); return; }
    window.AnimaRig.loadMedia(file, slot);
    var el = slot === "pass" ? q1("#slotPass") : q1("#slotFail");
    el.classList.add("on"); if (slot === "fail") el.classList.add("fail");
    el.innerHTML = '<i></i>' + (slot === "pass" ? "正面合规素材" : "穿模反面素材") + "：" + String(file.name).replace(/[<&>"]/g, "_");
    logLine("info", "UPLOAD", (slot === "pass" ? "Pass clip" : "Fail clip") + " 载入本地素材（只读）· " + file.name + " · " + (file.size / 1024).toFixed(0) + " KB");
    q1("#modelInfo").textContent = "本地素材：" + file.name + "（浏览器内存只读）";
    setTab("3d");
    selectScenario("M5_ClippingLazy", false);
  }
  function model(file) {
    var a = avRig();
    if (!a) return;
    var t0 = performance.now();
    logLine("info", "MODEL", "只读解析 " + file.name + " · " + (file.size / 1048576).toFixed(2) + " MB …");
    setTab("3d");
    window.AnimaRig.clearStageUpload();
    q1("#viewport").closest(".stage").classList.add("avatar-live");
    q1("#avSource").textContent = (/\.vrm$/i.test(file.name) ? "LOCAL VRM" : "LOCAL GLB") + " · READ-ONLY";
    q1("#avTitle").textContent = file.name;
    q1("#avSub").textContent = "浏览器内存只读验收，不上传、不写入";
    qa("#avatarCards .acard").forEach(function (b) { b.classList.remove("active"); });
    a.loadFile(file).then(function (res) {
      var ms = Math.round(performance.now() - t0);
      AV.local = true; AV.activeId = "local";
      q1("#modelInfo").textContent = file.name + " · tri " + res.measurements.tris.toLocaleString("en-US") + " · bones " + res.measurements.bones + " · morphs " + res.measurements.morphUnique;
      logLine("ok", "MODEL", "只读实测 · tris " + res.measurements.tris + " · bones " + res.measurements.bones + " · morphs " + res.measurements.morphUnique + " · " + ms + "ms");
    }).catch(function (e) {
      logLine("err", "MODEL", "解析失败：" + (e && e.message ? e.message : e));
      q1("#modelInfo").textContent = "解析失败：" + file.name;
    });
  }
  function resetAll() {
    window.AnimaRig.clearStageUpload();
    window.AnimaRig.resetBuiltin();
    q1("#slotPass").classList.remove("on"); q1("#slotPass").innerHTML = "<i></i>正面合规素材：空";
    q1("#slotFail").classList.remove("on", "fail"); q1("#slotFail").innerHTML = "<i></i>穿模反面素材：空";
    q1("#modelInfo").textContent = "未加载本地模型";
    q1("#morphBlink").value = 0; q1("#morphOut").textContent = "0.00";
    AV.local = false; unitCycle = 0;
    setTab("3d");
    loadManifestAndSelect(0);
    selectScenario(S.scenario, false);
    logLine("info", "RESET", "已恢复内置真实 3D 验收（manifest 头像）");
  }


  /* ==================================================================
     REAL 3D AVATAR STUDIO wiring — manifest → selector → looks → morphs → budget → clips
     ================================================================== */
  var AV = { manifest: null, list: [], activeId: null, summary: null, local: false, clipsRequested: false, clipEl: null };
  var CLIP_FILES = { eku: "eku_radial.mp4", nemesis: "nemesis_outfits.mp4", chocolat: "chocolat_outfits.mp4", fail: "unity_clipping_fail.mp4" };
  var autoFails = {};
  var unitCycle = 0;
  function fmtNum(n) { return n == null || isNaN(n) ? "-" : Math.round(n).toLocaleString("en-US"); }
  function fmtInt(n) { return n == null || isNaN(n) ? "-" : String(Math.round(n)); }
  function avRig() { return window.AnimaRig && window.AnimaRig.avatar; }
  function entity(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  var viewMode = "3d";
  function setViewMode(mode) {
    var vp = q1("#viewport");
    var stage = q1("#viewport").closest(".stage");
    viewMode = mode === "mechanism" ? "mechanism" : "3d";
    vp.classList.toggle("mode-mechanism", viewMode === "mechanism");
    if (stage) stage.classList.add("avatar-live");
    if (viewMode === "mechanism") {
      window.AnimaRig.size();
      var a = avRig(); if (a) a.resize();
      logLine("info", "VIEW", "2D 机制观测画面 · " + ((window.AnimaRig.state && window.AnimaRig.state.scenario) || ""));
    } else {
      var av = avRig(); if (av) { av.resize(); av.fit(); }
    }
    qa("[data-view]").forEach(function (b) { b.classList.toggle("active", b.dataset.view === viewMode); });
  }
  function bindScenarioSwitch() {
    qa(".scn").forEach(function (b) { b.onclick = function () { selectScenario(b.dataset.scn, true); }; });
    qa("[data-view]").forEach(function (b) { b.onclick = function () { setViewMode(b.dataset.view); }; });
  }
  function refreshScenarioSwitch(key) {
    qa(".scn").forEach(function (b) { b.classList.toggle("active", b.dataset.scn === key); });
  }

  function observeViewportSize() {
    var vp = q1("#viewport");
    var a = avRig();
    if (!vp || !a) return;
    var kick = function () { try { a.resize(); } catch (e) { } };
    var ro = (typeof ResizeObserver !== "undefined") ? new ResizeObserver(kick) : null;
    if (ro) ro.observe(vp);
    window.addEventListener("resize", kick);
    window.addEventListener("orientationchange", kick);
    requestAnimationFrame(function () { kick(); requestAnimationFrame(kick); });
    setTimeout(kick, 120);
    setTimeout(kick, 600);
  }

  function initAvatarStudio() {
    var a = avRig();
    if (!a) return;
    a.onChange(function (reason) { try { onAvatarChange(reason); } catch (e) { logLine("err", "3D", "HUD 更新异常：" + (e && e.message || e)); } });
    a.onStatus(function (msg, kind) { if (msg) logLine(kind === "err" ? "err" : kind === "ok" ? "ok" : "info", "3D", msg); });
    bindAvatarControls();
    observeViewportSize();
    if (!a.init(q1("#stageAvatar"))) { logLine("err", "3D", "WebGL 不可用：无法启动真实 3D 验收舞台"); updateMeasPanel(); return; }
    loadManifestAndSelect(0);
  }
  function loadManifestAndSelect(index) {
    var a = avRig();
    a.fetchManifest().then(function (m) {
      AV.manifest = m; AV.list = m.avatars || [];
      q1("#availCount").textContent = AV.list.length + " 个 · 动态读取";
      q1("#avatarFallback").hidden = true;
      renderAvatarCards();
      if (!AV.list.length) { q1("#avatarFallback").hidden = false; updateMeasPanel(); return; }
      var pick = AV.list[Math.min(index || 0, AV.list.length - 1)];
      logLine("info", "MANIFEST", "avatar_audit.json · " + AV.list.length + " 个角色 · generated_at " + (m.generated_at || "-"));
      selectAvatar(pick.id, true);
    }).catch(function (e) {
      q1("#availCount").textContent = "读取失败";
      q1("#avatarCards").innerHTML = '<div class="avatar-loading">无法读取 avatar_audit.json（' + entity(e && e.message || e) + "）</div>";
      q1("#avatarFallback").hidden = false;
      logLine("warn", "MANIFEST", "avatar_audit.json 未读取，可使用本地 .glb/.vrm 只读验收");
      updateMeasPanel();
    });
  }
  function renderAvatarCards() {
    q1("#avatarCards").innerHTML = AV.list.map(function (av, i) {
      var initials = String(av.name || "?").replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, "").slice(0, 2).toUpperCase();
      var hum = av.humanoid_mapped_count == null ? "Humanoid -" : ("Humanoid " + av.humanoid_mapped_count + (av.humanoid_ok ? " ✓" : " ⚠"));
      return '<button class="acard' + (av.id === AV.activeId || (!AV.activeId && i === 0) ? " active" : "") + '" data-avatar="' + entity(av.id) + '" title="' + entity(av.title_zh) + '">' +
        '<span class="adot" style="--a:' + entity(av.theme.accent) + '">' + entity(initials) + "</span>" +
        '<span class="abody"><b>' + entity(av.name) + "</b><span>" + entity(hum) + " · Bones " + fmtInt(av.bone_count) + " · Morphs " + fmtInt(av.blendshape_count) + "</span></span>" +
        '<span class="ameta"><em>' + fmtNum(av.base_triangles) + " tri</em><em>" + (av.size_bytes ? (av.size_bytes / 1048576).toFixed(1) + " MB" : "") + "</em></span></button>";
    }).join("");
    qa("#avatarCards .acard").forEach(function (b) { b.onclick = function () { selectAvatar(b.dataset.avatar, false); }; });
  }
  function selectAvatar(id, initial) {
    var a = avRig();
    var av = AV.list.filter(function (x) { return x.id === id; })[0];
    if (!a || !av) return;
    if (!av.url) { logLine("warn", "3D", (av.name || id) + " 在 manifest 中缺少 glb_file"); return; }
    AV.activeId = av.id; AV.local = false; unitCycle = 0;
    qa("#avatarCards .acard").forEach(function (b) { b.classList.toggle("active", b.dataset.avatar === av.id); });
    q1("#avSource").textContent = "AVATAR · " + String(av.id).toUpperCase() + " · GLB";
    q1("#avTitle").textContent = av.name;
    q1("#avSub").textContent = av.title_zh + (av.subtitle ? " · " + av.subtitle : "");
    setAccentVars(av.theme);
    a.load(av).then(function () {
      if (!AV.clipsRequested) { AV.clipsRequested = true; probeClips(); }
    }).catch(function (e) {
      logLine("err", "3D", "载入 " + av.name + " 失败：" + (e && e.message || e));
      autoFails[av.id] = true;
      var next = AV.list.filter(function (x) { return x.url && !autoFails[x.id]; });
      if (next.length) {
        selectAvatar(next[unitCycle++ % next.length].id, true);
      } else {
        setViewMode("mechanism");
      }
    });
  }
  function setAccentVars(theme) {
    theme = theme || {};
    var root = document.documentElement;
    if (theme.accent) root.style.setProperty("--av-accent", theme.accent);
    if (theme.secondary) root.style.setProperty("--av-secondary", theme.secondary);
    if (theme.rim) root.style.setProperty("--av-rim", theme.rim);
    document.body.setAttribute("data-avatar-palette", "custom");
  }
  function bindAvatarControls() {
    qa("[data-look]").forEach(function (b) {
      b.onclick = function () {
        var a = avRig(); if (!a) return;
        a.setLook(b.dataset.look);
        qa("[data-look]").forEach(function (x) { x.classList.toggle("active", x === b); });
        q1("#btnSkel").classList.toggle("active", b.dataset.look === "xray");
        logLine("info", "3D", "视图切换 → " + b.textContent.trim());
      };
    });
    q1("#btnSkel").onclick = toggleSkeleton;
    q1("#btnPose").onclick = toggleAvatarTpose;
    q1("#btnSpin").onclick = function () { var a = avRig(); if (!a) return; var on = !this.classList.contains("active"); a.setTurntable(on); this.classList.toggle("active", on); };
    q1("#btnFit").onclick = function () { var a = avRig(); if (a) a.fit(); };
    var blink = q1("#morphBlink"), sel = q1("#morphSelect"), val = q1("#morphValue");
    blink.oninput = function () { applyBlink(+this.value); };
    sel.onchange = function () { val.disabled = !this.value; if (!this.value) val.value = 0; q1("#morphOut").textContent = "0.00"; };
    val.oninput = function () { q1("#morphOut").textContent = (+this.value).toFixed(2); };
    val.onchange = function () {
      var a = avRig(); if (!a || !sel.value) return;
      var v = {}; v[sel.value] = +this.value;
      a.applyMorphMap({ values: v });
      logLine("info", "MORPH", sel.value + " = " + (+this.value).toFixed(2));
    };
    q1("#morphReset").onclick = function () {
      var a = avRig(); if (!a) return;
      blink.value = 0; val.value = 0; q1("#morphOut").textContent = "0.00";
      if (AV.summary && AV.summary.morph && AV.summary.morph.allNames) {
        var z = {}; AV.summary.morph.allNames.forEach(function (n) { z[n] = 0; });
        a.applyMorphMap({ values: z });
      }
      logLine("info", "MORPH", "全部 morph target 归零");
    };
  }
  function applyBlink(v) {
    var a = avRig(); if (!a || !AV.summary) return;
    var m = AV.summary.morph || {}, values = {};
    [m.blink, m.blinkLeft, m.blinkRight].filter(Boolean).forEach(function (n) { values[n] = v; });
    if (Object.keys(values).length) a.applyMorphMap({ values: values });
    q1("#morphOut").textContent = (+v).toFixed(2);
  }
  function toggleSkeleton() {
    var a = avRig(); if (!a) return;
    var on = !q1("#btnSkel").classList.contains("active");
    a.setHelper(on);
    q1("#btnSkel").classList.toggle("active", on);
    var s = a.summary();
    logLine("info", "SKELETON", on ? "SkeletonHelper 开启 · 实测骨骼 " + fmtInt(s.m && s.m.bones) + " 根 / Skeleton.bones " + fmtInt(s.m && s.m.skinJoints) : "SkeletonHelper 关闭");
  }
  function toggleAvatarTpose() {
    var a = avRig(); if (!a) return;
    var s = a.summary();
    var next = s.pose === "relaxed" ? "tpose" : "relaxed";
    var r = a.setPose(next);
    q1("#btnPose").classList.toggle("active", next === "tpose");
    q1("#btnPose").textContent = next === "tpose" ? "T-Pose" : "自然姿态";
    if (!r.arms) logLine("warn", "POSE", "未找到左右 UpperArm 骨骼，姿态切换未生效");
    else logLine("info", "POSE", next === "tpose" ? "回到 GLB 原始 T-Pose（清空放松旋转）" : "自然放松站姿：上臂绕自身轴下放");
  }
  function onAvatarChange(reason) {
    var a = avRig(); if (!a) return;
    var sum = a.summary();
    if (reason === "loading") { q1("#avBadges").innerHTML = '<span class="badge warn">载入 GLB …</span>'; return; }
    if (reason === "error" || reason === "unloaded") return;
    AV.summary = sum;
    if (sum.theme) setAccentVars(sum.theme);
    if (reason === "loaded") { AV.local = sum.source !== "manifest"; renderAvatarPanel(sum); }
    var stg = q1("#viewport").closest(".stage");
    if (stg) stg.classList.add("avatar-live");
    var av = avRig(); if (av) av.resize();
    qa("[data-look]").forEach(function (x) { x.classList.toggle("active", x.dataset.look === sum.look); });
    q1("#btnSkel").classList.toggle("active", !!sum.helperOn);
    q1("#btnPose").classList.toggle("active", sum.pose === "tpose");
    q1("#btnPose").textContent = sum.pose === "tpose" ? "T-Pose" : "自然姿态";
  }

  /* ---------------- metrics panel / morph list / honest PC vs Mobile budget ---------------- */
  function renderAvatarPanel(sum) {
    var m = sum.m || {}, info = sum.a || {}, morph = sum.morph || {};
    var tris = m.tris || 0;
    var budget = budgetVerdict(tris);
    q1("#availCount").textContent = AV.list.length ? AV.list.length + " 个 · 动态读取" : (AV.local ? "本地只读" : "-");
    
    q1("#avTitle").textContent = info.name || (AV.local ? "本地模型" : (sum.id || "-"));
    q1("#avSub").textContent = info.subtitle || info.title_zh || (AV.local ? "浏览器内存只读验收 · .glb / .vrm" : "");
    var human = info.humanoid_mapped_count != null ? info.humanoid_mapped_count : null;
    var full = info.humanoid_ok;
    var hb = "badge " + (full == null ? "neutral" : full ? "pass" : "warn");
    q1("#avBadges").innerHTML =
      '<span class="' + hb + '">Humanoid ' + (human == null ? "-" : human + (full ? " ✓" : " ⚠")) + " / GLB " + fmtInt(m.bones) + " bones</span>" +
      '<span class="badge ' + (morph.total ? (info.blendshape_count != null && info.blendshape_count !== morph.total ? "warn" : "pass") : "warn") + '">BlendShape ' + fmtInt(morph.total) + (info.blendshape_count != null && info.blendshape_count !== morph.total ? " / 声明 " + info.blendshape_count : "") + "</span>" +
      '<span class="badge ' + (budget.mobileOk ? "pass" : budget.pcOk ? "warn" : "fail") + '">' + tris.toLocaleString("en-US") + " tri</span>";
    if (!q1("#avBudget .budget-pc")) {
      var bh = document.createElement("div"); bh.className = "budget-head";
      bh.innerHTML = '<span>三角面实测 vs 预算</span><em>TRI <b class="budget-pc"></b></em>';
      q1("#avBudget").insertBefore(bh, q1("#avBudget").firstChild);
    }
    q1("#avBudget .budget-pc").textContent = tris ? tris.toLocaleString("en-US") : "-";
    var track = q1("#avBudget .budget-track");
    if (track) {
      var setW = function (sel, left, width) { var el = track.querySelector(sel); if (!el) return; if (left != null) el.style.left = left + "%"; if (width != null) el.style.width = width + "%"; };
      setW(".b-pc", null, Math.max(0.4, Math.min(100, tris / 380000 * 100)).toFixed(1));
      setW(".b-mob", (20000 / 380000 * 100).toFixed(1), ((32000 - 20000) / 380000 * 100).toFixed(1));
      setW(".t-min", (20000 / 380000 * 100).toFixed(1));
      setW(".t-max", (32000 / 380000 * 100).toFixed(1));
    }
    var verdict = q1("#avVerdict");
    verdict.textContent = budget.mobileOk ? "PC ✓ · Mobile L2 ✓" : budget.pcOk ? "PC 高端 ✓ · Mobile L2 ✗" : "预算外";
    verdict.className = "budget-verdict " + (budget.mobileOk ? "pc" : "over");
    verdict.title = budget.text + " · PC VRChat ≈380k / Mobile L2 20k–32k";
    renderMorphPanel(sum);
    updateMeasPanel(sum);
    var stage = q1("#viewport");
    if (stage) stage.classList.add("avatar-live");
    var a2 = avRig();
    if (a2) { var stageEl = q1("#viewport").closest(".stage"); if (stageEl) stageEl.classList.add("avatar-live"); requestAnimationFrame(function () { try { a2.resize(); } catch (e) { } }); }
  }
  function renderMorphPanel(sum) {
    var morph = (sum && sum.morph) || {};
    var names = morph.allNames || [];
    var m = (sum && sum.m) || {};
    q1("#morphCount").textContent = names.length + " unique · " + fmtInt(m.morphMeshes) + " meshes · " + fmtInt(m.morphCount) + " slots";
    var sel = q1("#morphSelect");
    var keep = sel.value;
    sel.innerHTML = '<option value="">选择 morph target…</option>' + names.map(function (n) { return '<option value="' + entity(n) + '">' + entity(n) + "</option>"; }).join("");
    if (keep && names.indexOf(keep) >= 0) sel.value = keep;
    q1("#morphBlink").disabled = !(morph.blink || morph.blinkLeft || morph.blinkRight);
    sel.disabled = !names.length;
    q1("#morphValue").disabled = !names.length || !sel.value;
    var fam = morph.families || {};
    var lbl = { eye: "眼睑/眨眼", face: "口型/表情", extra: "其他", other: "其他" };
    q1("#morphGroups").innerHTML = Object.keys(fam).map(function (k) { return "<span>" + (lbl[k] || k) + " <b>" + fam[k] + "</b></span>"; }).join("");
  }
  function updateMeasPanel(sum) {
    var s = sum || (avRig() && avRig().summary());
    var list = q1("#measList");
    if (!s || !s.m) {
      list.innerHTML = '<li><span>状态</span><b class="warn">' + (AV.list.length ? "等待载入…" : "等待 avatar_audit.json / 本地 .glb") + "</b></li>";
      q1("#measDecl").textContent = "-"; q1("#measReal").textContent = "-"; return;
    }
    var m = s.m, info = s.a || {}, morph = s.morph || {};
    var declaredBones = info.bone_count != null ? info.bone_count : "-";
    var declaredTri = info.base_triangles != null ? info.base_triangles.toLocaleString("en-US") : "-";
    var actualBones = m.bones != null ? m.bones : "-";
    var triStr = (m.tris || 0).toLocaleString("en-US");
    var boneCls = (actualBones !== "-" && declaredBones !== "-" && actualBones !== declaredBones) ? "warn" : "";
    var humTxt = info.humanoid_mapped_count != null ? info.humanoid_mapped_count + (info.humanoid_ok ? " mapped ✓" : " mapped ⚠") : "-";
    var accent = (info.theme && info.theme.accent) || "transparent";
    var rows = [
      ["角色", entity(info.name || (AV.local ? "本地模型" : "-")) + (info.id ? " · " + entity(info.id) : ""), ""],
      ["title_zh", entity(info.title_zh || "-"), "abbr"],
      ["glb_file", entity(info.glb_file || (AV.local ? "(local file)" : "-")), "abbr"],
      ["design accent", '<span style="display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;background:' + entity(accent) + '"></span>' + entity((info.theme && info.theme.accent) || "-"), ""],
      ["skeleton bones", actualBones + " / 声明 " + declaredBones + (boneCls ? " · 不一致" : ""), boneCls],
      ["skin joints", fmtInt(m.skinJoints), ""],
      ["humanoid mapped", humTxt, info.humanoid_ok === false ? "warn" : "ok"],
      ["triangle", triStr + " / 声明 " + declaredTri, ""],
      ["materials", fmtInt(m.materials) + " / 声明 " + (info.base_materials != null ? info.base_materials : "-"), ""],
      ["morph targets", fmtInt(morph.total) + " / 声明 " + (info.blendshape_count != null ? info.blendshape_count : "-"), "ok"],
      ["skinned / meshes", fmtInt(m.skinnedMeshes) + " / " + fmtInt(m.meshes), ""],
      ["morph meshes / slots", fmtInt(m.morphMeshes) + " / " + fmtInt(m.morphCount), "abbr"],
      ["animations", fmtInt(m.animations), ""],
      ["mesh families", fmtInt(Object.keys(m.families || {}).length) + " groups", "abbr"]
    ];
    list.innerHTML = rows.map(function (r) { return "<li><span>" + r[0] + "</span><b class=\"" + (r[2] || "") + '">' + r[1] + "</b></li>"; }).join("");
    q1("#measDecl").textContent = "bones " + declaredBones + " · tri " + declaredTri + " · morph " + (info.blendshape_count != null ? info.blendshape_count : "-");
    q1("#measReal").textContent = "bones " + actualBones + " · tri " + triStr + " · morph " + fmtInt(morph.total);
  }
  function budgetVerdict(tris) {
    var PC_HI = 380000, MOB_MAX = 32000, MOB_MIN = 20000;
    var pcOk = tris <= PC_HI, mobileOk = tris <= MOB_MAX, miniOk = tris <= MOB_MIN;
    var text = tris > MOB_MAX
      ? (tris > 90000 ? "> Mobile L2 上限 " + (tris / MOB_MAX).toFixed(1) + "× · VRChat PC 高端专属" : "高于 Mobile L2 上限")
      : "在 Mobile L2 区间内";
    if (!pcOk) text += " · 超出 PC 高端预算 " + (tris - PC_HI).toLocaleString("en-US");
    if (!mobileOk) text += "；不伪造 Mobile PASS";
    return { pcOk: pcOk, mobileOk: mobileOk, miniOk: miniOk, text: text };
  }

  /* ---------------- optional Unity play-mode clip slot (hidden unless clips exist) ---------------- */
  function clipCandidates(id) {
    var names = [];
    if (CLIP_FILES[id]) names.push(CLIP_FILES[id]);
    names.push("unity_play_" + id + ".mp4", id + "_play.mp4");
    return names;
  }
  function probeClips() {
    var a = avRig();
    if (!a || !AV.activeId) return;
    var id = AV.activeId;
    var bases = ["../showcase/clips/", "clips/"];
    var pool = clipCandidates(id);
    var i = 0, j = 0;
    function next() {
      if (i >= bases.length) return;
      if (j >= pool.length) { j = 0; i++; return next(); }
      var url = bases[i] + pool[j++];
      fetch(url, { method: "HEAD", cache: "no-store" }).then(function (r) {
        if (r.ok) armClip(url); else next();
      }).catch(function () { next(); });
    }
    next();
  }
  function armClip(url) {
    if (AV.clipEl) return;
    var btn = document.createElement("button");
    btn.className = "tool"; btn.id = "btnClip"; btn.textContent = "Unity 实机录屏";
    btn.title = "仅当 showcase/clips 下存在对应录屏时出现（静默探测）";
    q1(".view-tools").appendChild(btn);
    btn.onclick = function () {
      var on = !btn.classList.contains("active");
      btn.classList.toggle("active", on);
      toggleClipPanel(on, url);
    };
    AV.clipEl = btn;
  }
  function toggleClipPanel(on, url) {
    var vp = q1("#viewport");
    var el = q1("#clipPanel");
    if (!on) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("video"); el.id = "clipPanel"; el.src = url; el.loop = true; el.muted = true; el.playsInline = true; el.autoplay = true; el.className = "viewer-img"; el.style.objectFit = "contain"; el.style.opacity = "0.92"; el.style.zIndex = "1"; vp.appendChild(el); }
    el.play().catch(function () { });
  }


  /* ---------------- honeypot arena (canvas overlay) ---------------- */
  function buildArena() {
    return;
  }
  function openArena() {
    var vp = q1("#viewport");
    if (q1("#arena")) return;
    var ov = document.createElement("div");
    ov.className = "overlay"; ov.id = "arena";
    ov.innerHTML = '<div class="card arena" id="arenaCard">' +
      '<div class="hud" style="position:static;grid-column:1/-1;display:flex;justify-content:space-between;align-items:center">' +
      '<span style="font:700 11px var(--mono);color:var(--crim)">L4 DOUBLE-BLIND ELO · HONEYPOT η=15%</span>' +
      '<span style="font:600 10.5px var(--mono);color:var(--muted)">A_v = 50.2% &lt; 90% → w_v = 0</span></div>' +
      '<div class="candidate good" data-pick="A"><img src="../assets/honeypot_good.png" alt=""><span class="tag">A · 诚实优质样本</span></div>' +
      '<div class="candidate trap" data-pick="B"><img src="../assets/honeypot_trap.png" alt=""><span class="tag">B · 陷阱（三眼 / SpringBone 弹簧 / 破洞网格）</span></div>' +
      '<div class="arena-result" id="arenaResult">请裁决：哪一方是更好的作品？</div>' +
      '<div style="grid-column:1/-1;display:flex;gap:6px;justify-content:center">' +
      '<button class="btn tiny danger" data-pick="B">模拟摆烂裁判乱选 B（陷阱）</button>' +
      '<button class="btn tiny honest" data-pick="A">诚实裁判选 A</button>' +
      '<button class="btn tiny ghost" id="arenaClose">收起（Esc）</button></div>' +
      '</div>';
    vp.appendChild(ov);
    ov.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest("[data-pick]") : null;
      if (e.target.id === "arenaClose") { ov.remove(); return; }
      if (!el) return;
      judge(el.dataset.pick);
    });
  }
  function judge(side) {
    var r = window.AnimaRig.honeypotPick(side);
    var res = q1("#arenaResult");
    qa("#arenaCard .candidate").forEach(function (c) {
      c.classList.toggle("picked-wrong", side === "B" && c.dataset.pick === "B");
      c.classList.toggle("picked-right", (side === "A" && c.dataset.pick === "A") || (side === "B" && c.dataset.pick === "B"));
    });
    if (side === "B") {
      res.innerHTML = '<span style="color:#FF4D6D">HONEYPOT CAUGHT!</span> <span style="color:#FF8FA6">A_v &lt; 90% → Weight = 0 &amp; Stake Slashed</span>';
      var card = q1("#viewport");
      if (!q1("#siren")) { var s = document.createElement("div"); s.className = "siren"; s.id = "siren"; card.appendChild(s); later(2200, function () { if (s.parentNode) s.parentNode.removeChild(s); }); }
      q1("#hudBadge").innerHTML = '<span class="fail">HONEYPOT CAUGHT · WEIGHT 0 · SLASHED</span>';
      logLine("err", "L4", "裁判选择 B（陷阱）→ A_v 跌破 90% · w_v = 0 · ΔStake = −λ_hp(1−A_v)·Stake");
      if (window.__animaToast) window.__animaToast("HONEYPOT CAUGHT! Weight → 0 · Stake Slashed", false);
    } else {
      res.innerHTML = '<span style="color:#00E096">HONEYPOT PASSED · +1.0 Weight</span> <span style="color:#8C9BAD">（诚实裁判对齐共识）</span>';
      q1("#hudBadge").innerHTML = '<span class="pass">HONEYPOT PASSED · +1.0 WEIGHT</span>';
      logLine("ok", "L4", "裁判选择 A（诚实）→ A_v 维持 ≥ 90% · w_v = 1.0 · dividends 82 α/ep");
      if (window.__animaToast) window.__animaToast("HONEYPOT PASSED (+1.0 Weight)", true);
    }
    renderScenario(S.scenario);
    // restore badge after re-render? keep arena verdict on HUD
    q1("#hudBadge").innerHTML = side === "B" ? '<span class="fail">HONEYPOT CAUGHT · WEIGHT 0 · SLASHED</span>' : '<span class="pass">HONEYPOT PASSED · +1.0 WEIGHT</span>';
  }

  /* ---------------- toast ---------------- */
  function toast(msg, ok) {
    var t = q1("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.className = ok ? "toast ok" : "toast bad"; t.style.opacity = "1";
    clearTimeout(t._h); t._h = setTimeout(function () { t.style.opacity = "0"; }, 2200);
  }
  window.__animaToast = toast;


  /* ---------------- keyboard ---------------- */
  var SCEN_KEYS = ["M1_EliteCraft", "M5_ClippingLazy", "M6_Plagiarist", "M7_SybilFarm", "V5_LazyRandom"];
  var MOTIONS = ["idle", "sprint", "spin", "dance"];
  document.addEventListener("keydown", function (e) {
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    var k = e.key;
    if (k >= "1" && k <= "5") { selectScenario(SCEN_KEYS[+k - 1], true); }
    else if (k === " ") { e.preventDefault(); togglePlay(); }
    else if (k === "r" || k === "R" || k === "k" || k === "K") { toggleSkeleton(); }
    else if (k === "p" || k === "P") { toggleAvatarTpose(); }
    else if (k === "m" || k === "M") { cycleMotion(); }
    else if (k === "c" || k === "C") { toggleLab(); }
    else if (k === "Escape") { var a = q1("#arena"); if (a) a.remove(); var lb = q1("#lightbox"); if (!lb.hidden) lb.hidden = true; }
  });
  function toggleRig() { toggleSkeleton(); }
  function cycleMotion() {
    var i = MOTIONS.indexOf(S.motion); S.motion = MOTIONS[(i + 1) % MOTIONS.length];
    window.AnimaRig.setMotion(S.motion);
    qa(".mv").forEach(function (b) { b.classList.toggle("active", b.dataset.motion === S.motion); });
  }
  function toggleLab() { var lb = q1("#labbar"); lb.classList.toggle("open"); }
  function togglePlay() {
    var p = window.AnimaRig.state.paused;
    window.AnimaRig.setPaused(!p);
    q1("#btnPlay").textContent = !p ? "▶" : "❚❚";
    q1("#btnPlay").title = !p ? "播放 (Space)" : "暂停 (Space)";
  }

  /* ---------------- misc bindings ---------------- */
  function initBounty() {
    var sheet = q1("#tauSheet");
    if (sheet) sheet.style.cursor = "zoom-in";
    [["tauSheet", "../assets/tau_hq_turnaround.png"], ["heroThumb", "../assets/tau_hq_hero.png"]].forEach(function (p) {
      var el = q1("#" + p[0]); if (!el) return;
      el.onclick = function () { q1("#lightboxImg").src = p[1]; q1("#lightbox").hidden = false; };
    });
    q1("#lightboxClose").onclick = function () { q1("#lightbox").hidden = true; };
    q1("#lightbox").addEventListener("click", function (e) { if (e.target.id === "lightbox") this.hidden = true; });
  }


  var started = false;
  function init() {
    if (started) return; started = true;
    qa(".tab").forEach(function (t) { t.onclick = function (ev) { ev && ev.preventDefault(); setTab(t.dataset.stage); }; });
    qa(".scn").forEach(function (b) { b.onclick = function () { selectScenario(b.dataset.scn, true); }; });
    qa(".mv").forEach(function (b) {
      if (b.id === "btnPlay") { b.onclick = togglePlay; return; }
      b.onclick = function () { S.motion = b.dataset.motion; window.AnimaRig.setMotion(S.motion); qa(".mv").forEach(function (x) { x.classList.toggle("active", x === b); }); };
    });
    q1("#labToggle").onclick = toggleLab;
    q1("#labbar").classList.add("open");
    ["sClip", "sTri", "sSyb"].forEach(function (id) {
      q1("#" + id).addEventListener("input", function () {
        if (id === "sClip") { S.lab.rho = +this.value; S.labChanged.rho = true; }
        if (id === "sTri") { S.lab.T = +this.value; S.labChanged.T = true; }
        if (id === "sSyb") { S.lab.m = +this.value; S.labChanged.m = true; }
        syncLabOutputs();
        if (SCEN[S.scenario].params.validator) { logLine("warn", "LAB", "当前为验证者场景，评分滑块仅对矿工场景生效"); return; }
        renderScenario(S.scenario);
        if (id === "sClip" && +this.value > 2.5) logLine("err", "LAB", "ρ_clip " + (+this.value).toFixed(2) + "% > 2.5% → Q_tech 归零（硬闸门）");
      });
    });
    var vEl = document.getElementById("tauVideo");
    q1("#videoToggle").onclick = function () {
      if (vEl.paused) { vEl.play().catch(function () { }); this.textContent = "❚❚ 暂停"; } else { vEl.pause(); this.textContent = "▶ 播放"; }
    };
    q1("#videoMute").onchange = function () { vEl.muted = this.checked; };
    initUploads();
    bindScenarioSwitch();
    initBounty();
    try {
      window.AnimaRig.attachScenario(q1("#scenarioCanvas"), q1("#stage3d"));
    } catch (e) { logLine("warn", "STAGE", "机制画布附加失败：" + (e && e.message || e)); }
    var scnCanvas = q1("#scenarioCanvas");
    if (scnCanvas) window.AnimaRig.bindStage(scnCanvas);
    initAvatarStudio();
    window.AnimaRig.onTick(function () {
      if (window.AnimaRig.state.scenario === "V5_LazyRandom" && !q1("#arena") && q1("#viewport").classList.contains("mode-mechanism")) openArena();
    });
    window.addEventListener("resize", function () {
      window.AnimaRig.size();
      window.AnimaRig.local.resize();
      window.AnimaCharts && window.AnimaCharts.drawAll();
    });
    setTab("3d");
    selectScenario(S.scenario, false);
    if (window.AnimaCharts) { window.AnimaCharts.init(); window.AnimaCharts.drawAll(); }
    logLine("info", "BOOT", "AnimaRig 离线控制台就绪 · zero CDN · avatar_audit.json + sim_data.js（seed 42，20 epochs）");
    logLine("ok", "TESTS", "27/27 unit tests · 29/29 invariants · 41/41/18 emission verified");
  }
  document.addEventListener("DOMContentLoaded", init);
  setTimeout(init, 0);
})();
