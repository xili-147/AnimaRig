/* ==========================================================================
 * AnimaRig · 灵骨子网 — scroll.js
 * Silky inertia scroll → lerped progress p ∈ [0,1] → 6-act state machine,
 * scroll-scrubbed 20-epoch empirical dashboard (demo/data/sim_data.js),
 * HUD sync and the VRChat-style radial wheel controller.
 * ========================================================================== */
(function () {
  'use strict';

  var clamp01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var rangep = function (p, a, b) { return clamp01((p - a) / (b - a || 1e-6)); };
  var smooth = function (t) { t = clamp01(t); return t * t * (3 - 2 * t); };
  var smoother = function (t) { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  function fmt(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return Number(n).toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 0 : d });
  }
  function signed(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d === undefined ? 2 : d);
  }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function setText(id, t) { var e = document.getElementById(id); if (e) e.textContent = t; }

  var Stage = window.AnimaStage || null;
  if (!Stage) {
    console.warn('[AnimaRig] stage3d.js did not expose AnimaStage — 3D choreography disabled.');
  }

  var prefersReduced = false;
  try { prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ------------------------------------------------------------ scroll model */
  var Scroll = { target: 0, p: 0, max: 1, last: performance.now(), lastAct: '', forced: false, forcedP: 0 };

  function computeMax() {
    var track = document.scrollingElement || document.documentElement;
    Scroll.max = Math.max(1, track.scrollHeight - track.clientHeight);
  }

  function onScrollNow() {
    if (Scroll.forced) { Scroll.target = Scroll.forcedP; return; }
    if (Scroll.frozen || (Stage && Stage.free)) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    Scroll.target = clamp01(y / Scroll.max);
  }
  window.addEventListener('scroll', onScrollNow, { passive: true });
  window.addEventListener('load', function () { computeMax(); onScrollNow(); });

  var ACT_BANDS = { '01': [0, 0.16], '02': [0.16, 0.34], '03a': [0.34, 0.44], '03b': [0.44, 0.54], '04': [0.54, 0.72], '05': [0.72, 0.88], '06': [0.88, 1.0] };
  var ACT_CENTRE = { '01': 0.05, '02': 0.21, '03a': 0.38, '03b': 0.485, '04': 0.62, '05': 0.79, '06': 0.945 };
  var ACT_ORDER = Object.keys(ACT_BANDS);
  var CAMERA_BLEND = 0.012;
  var PANEL_FADE = 0.011;
  var shot = { from: '01', to: '01', mix: 0, orbit: 0 };
  var narrative = document.getElementById('narrative');

  function setScrollTo(p) {
    p = clamp01(p);
    // a request that lands on an act's band is a chapter jump: snap to that act's centre so the panel, nav, spine
    // and camera keyframe always agree (e.g. 0.20 → Act 02 centre 0.21, 0.38 → Act 03a, 0.56 → Act 04 …)
    var at = actFromP(p);
    var c = ACT_CENTRE[at];
    var band = ACT_BANDS[at];
    var tol = 0.012;
    if (Math.abs(p - c) <= 0.10 || (p >= band[0] + tol && p <= band[1] - tol)) p = c;
    Scroll.forced = true;
    Scroll.forcedP = p;
    Scroll.target = p;
    if (Stage && Stage.free) Stage.resetFree();
    window.scrollTo({ top: p * Scroll.max, behavior: 'auto' });
  }
  window.__ANIMA_SCROLL_TO = function (target) { setScrollTo(Number(target) || 0); return true; };
  // natural wheel/touch scrolling resumes the live track (and lifts the forced progress)
  ['wheel', 'touchstart', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function (event) {
      if (event.defaultPrevented || Scroll.frozen || (Stage && Stage.free)) return;
      if (ev === 'keydown' && !/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(event.key)) return;
      Scroll.forced = false;
    }, { passive: true });
  });

  function jumpToAct(id) {
    var key = id === '03' ? '03a' : id;
    if (!ACT_CENTRE[key]) key = '01';
    setScrollTo(ACT_CENTRE[key]);
  }
  window.__ANIMA_JUMP = jumpToAct;

  /* ------------------------------------------------------------ act mapping */
  function actFromP(p) {
    return ACT_ORDER.find(function (id) { return p < ACT_BANDS[id][1]; }) || '06';
  }
  var ACT_LABEL = { '01': 'AWAKENING', '02': 'ORBIT & WHEEL', '03a': 'MACRO FACE', '03b': 'X-RAY SKELETON', '04': 'ENEMY CLOSE-UP', '05': '20-EPOCH ORBIT', '06': 'LAUNCHPAD' };
  var lastActShown = '';
  function syncActState(act, p) {
    var html = document.documentElement;
    if (lastActShown !== act) {
      lastActShown = act;
      html.setAttribute('data-act', act);
      ACT_ORDER.forEach(function (id) { document.body.classList.remove('act' + id); });
      document.body.classList.add('act' + act);
      $$('.spine .sp').forEach(function (sp) {
        var active = sp.getAttribute('data-jump') === (act === '03a' ? '03' : act);
        sp.classList.toggle('active', active);
        if (active) sp.setAttribute('aria-current', 'step');
        else sp.removeAttribute('aria-current');
      });
      var ns = document.getElementById('nav-status');
      if (ns) ns.innerHTML = 'ACT ' + (act === '03b' ? '03' : act) + ' · <b>' + ACT_LABEL[act] + '</b>';
      if (Stage && Stage.setAct) Stage.setAct(act);
      setActiveOverlay(act);
      window.dispatchEvent(new CustomEvent('anima:act', { detail: { act: act, p: p } }));
    }
    var fill = document.getElementById('spine-fill');
    if (fill) fill.style.height = Math.max(0, (110 * p)) + 'px';
  }

  /* ------------------------------------------------------------ act overlays */
  // ONLY the active act is visible; the others are opacity 0 + pointer-events none (body class drives the CSS).
  function setActiveOverlay(act) {
    $$('#narrative .act').forEach(function (sec) {
      var on = sec.getAttribute('data-act') === act;
      sec.classList.toggle('is-active', on);
      sec.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
  }
  function syncTimeline(p) {
    var act = actFromP(p);
    var index = ACT_ORDER.indexOf(act);
    var band = ACT_BANDS[act];
    var entering = index > 0 && p < band[0] + CAMERA_BLEND;
    var leaving = index < ACT_ORDER.length - 1 && p > band[1] - CAMERA_BLEND;
    shot.from = entering ? ACT_ORDER[index - 1] : act;
    shot.to = leaving ? ACT_ORDER[index + 1] : act;
    var boundary = entering ? band[0] : band[1];
    shot.mix = entering || leaving ? smoother(rangep(p, boundary - CAMERA_BLEND, boundary + CAMERA_BLEND)) : 0;
    shot.orbit = smooth(rangep(p, ACT_BANDS['02'][0] + CAMERA_BLEND, ACT_BANDS['02'][1] - CAMERA_BLEND));
    if (Stage) Stage.setProgress(p, shot);
    syncActState(act, p);

    var fadeIn = index === 0 ? 1 : smooth(rangep(p, band[0] + CAMERA_BLEND, band[0] + CAMERA_BLEND + PANEL_FADE));
    var fadeOut = index === ACT_ORDER.length - 1 ? 1 : 1 - smooth(rangep(p, band[1] - CAMERA_BLEND - PANEL_FADE, band[1] - CAMERA_BLEND));
    var opacity = Scroll.forced && act !== actFromP(Scroll.target) ? 0 : Math.min(fadeIn, fadeOut);
    narrative.style.setProperty('--act-opacity', opacity);
    narrative.classList.toggle('between-acts', opacity < 0.01);
  }

  /* ------------------------------------------------------------ sim data */
  var SIM = null;
  try {
    if (window.ANIMARIG_SIM_DATA) SIM = window.ANIMARIG_SIM_DATA;
  } catch (e) { SIM = null; }
  var SIM_SERIES = buildSeries(SIM);
  window.__ANIMA_SIM_SUMMARY = SIM ? {
    source: SIM.source, epochs: SIM.epochs,
    M1_cum: SIM.miner_summary && SIM.miner_summary.M1_EliteCraft ? SIM.miner_summary.M1_EliteCraft.total_net_profit : null,
    M6_cum: SIM.miner_summary && SIM.miner_summary.M6_Plagiarist ? SIM.miner_summary.M6_Plagiarist.total_net_profit : null,
    M7_cum: SIM.miner_summary && SIM.miner_summary.M7_SybilFarm ? SIM.miner_summary.M7_SybilFarm.total_net_profit : null,
    V5_net: SIM.validator_summary && SIM.validator_summary.V5_LazyRandom ? SIM.validator_summary.V5_LazyRandom.net_profit : null,
    invariants: SIM.verification_counts || null,
    sybil: SIM.sweeps && SIM.sweeps.sybil_clone_live_sweep ? SIM.sweeps.sybil_clone_live_sweep.map(function (x) { return { k: x.k, net_profit: x.net_profit, aggregate_reward: x.aggregate_reward }; }) : []
  } : null;

  function buildSeries(data) {
    var out = { epochs: [], miners: {}, keys: [], sybil: [], v5: null, m1Cum: 0 };
    if (!data || !data.epoch_series) return out;
    var m = data.miner_summary || {};
    out.keys = ['M1_EliteCraft', 'M2_EliteUnity', 'M3_StandardA', 'M4_StandardB', 'M5_ClippingLazy', 'M6_Plagiarist', 'M7_SybilFarm', 'M8_FrontRunner', 'M9_ColludeMiner'];
    out.keys.forEach(function (k) {
      out.miners[k] = [];
    });
    var ep = data.epoch_series;
    for (var i = 0; i < ep.length; i++) {
      var e = ep[i];
      out.epochs.push(e.epoch);
      out.keys.forEach(function (k) {
        var mm = e.miners && e.miners[k];
        out.miners[k].push(mm ? mm.cumulative_profit : 0);
      });
      if (e.validators && e.validators.V5_LazyRandom) {
        if (!out.v5) out.v5 = [];
        out.v5.push(e.validators.V5_LazyRandom.cumulative_profit);
      }
    }
    out.total = ep.length;
    out.sybil = (data.sweeps && data.sweeps.sybil_clone_live_sweep) || [];
    out.honest = data.sweeps && data.sweeps.honeypot_failure_sweep ? data.sweeps.honeypot_failure_sweep : null;
    out.verify = data.verification_counts || {};
    return out;
  }

  /* ------------------------------------------------------------ charts */
  var CHARTS = {
    epoch: { canvas: null, ctx: null, dpr: 1, W: 0, H: 0 },
    sybil: { canvas: null, ctx: null, dpr: 1, W: 0, H: 0 }
  };
  var CHART_COLORS = {
    M1_EliteCraft: '#9be3c4', M2_EliteUnity: '#c9e6d6', M3_StandardA: '#f0c36d', M4_StandardB: '#d9b06a',
    M5_ClippingLazy: '#ff9a5c', M6_Plagiarist: '#ff6b7f', M7_SybilFarm: '#b58cff', M8_FrontRunner: '#8f9bb3', M9_ColludeMiner: '#7d8aa5'
  };

  function setupChart(c) {
    c.canvas = document.getElementById(c.canvasId);
    if (!c.canvas) return false;
    c.ctx = c.canvas.getContext('2d');
    c.dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = c.canvas.getBoundingClientRect();
    c.W = Math.max(200, Math.round(r.width));
    c.H = Math.max(120, Math.round((c.cssH || 168)));
    c.canvas.width = Math.round(c.W * c.dpr);
    c.canvas.height = Math.round(c.H * c.dpr);
    c.ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
    return true;
  }

  function niceScale(vals) {
    var mn = Math.min.apply(null, vals.concat([0]));
    var mx = Math.max.apply(null, vals.concat([1]));
    var pad = (mx - mn) * 0.08 || 1;
    return { min: mn - pad, max: mx + pad };
  }

  function drawEpochChart(progressSub, t) {
    var c = CHARTS.epoch;
    if (!c.ctx) return;
    var ctx = c.ctx, W = c.W, H = c.H;
    ctx.clearRect(0, 0, W, H);
    var L = 40, R = 44, T = 10, B = 20;
    var n = SIM_SERIES.total || 20;
    var all = [];
    ['M1_EliteCraft', 'M2_EliteUnity', 'M3_StandardA', 'M4_StandardB', 'M5_ClippingLazy', 'M6_Plagiarist', 'M7_SybilFarm'].forEach(function (k) {
      all = all.concat(SIM_SERIES.miners[k] || []);
    });
    var sc = niceScale(all);
    function X(i) { return L + (W - L - R) * (i / Math.max(1, n - 1)); }
    function Y(v) { return T + (H - T - B) * (1 - (v - sc.min) / (sc.max - sc.min)); }
    // grid + zero line
    ctx.strokeStyle = 'rgba(246,244,241,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(246,244,241,0.34)';
    ctx.font = '9px "Cascadia Code", Consolas, monospace';
    for (var g = 0; g < 4; g++) {
      var vv = sc.min + (sc.max - sc.min) * (g / 3);
      var yy = Y(vv);
      ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(W - R, yy); ctx.stroke();
      ctx.fillText(Math.round(vv).toString(), 2, yy + 3);
    }
    ctx.strokeStyle = 'rgba(246,244,241,0.18)';
    ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(W - R, Y(0)); ctx.stroke();
    var shown = progressSub * (n - 1);
    // draws a series with auto-clip + endpoint + glow
    function series(key, color, w) {
      var vals = SIM_SERIES.miners[key];
      if (!vals) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = w || 1.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var lastX = X(0), lastY = Y(vals[0]);
      var lastI = 0;
      for (var i = 0; i <= Math.floor(shown); i++) {
        if (i === 0) ctx.moveTo(X(i), Y(vals[i]));
        else ctx.lineTo(X(i), Y(vals[i]));
        lastX = X(i); lastY = Y(vals[i]); lastI = i;
      }
      var frac = shown - Math.floor(shown);
      if (frac > 0 && lastI + 1 < n) {
        lastX = lerp(X(lastI), X(lastI + 1), frac);
        lastY = lerp(Y(vals[lastI]), Y(vals[lastI + 1]), frac);
        ctx.lineTo(lastX, lastY);
      }
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(lastX, lastY, key === 'M1_EliteCraft' ? 3 : 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ['M6_Plagiarist', 'M7_SybilFarm', 'M5_ClippingLazy', 'M3_StandardA', 'M4_StandardB', 'M2_EliteUnity', 'M1_EliteCraft'].forEach(function (k) {
      series(k, CHART_COLORS[k], k === 'M1_EliteCraft' ? 2.4 : 1.5);
    });
    // playhead
    var px = X(shown);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.moveTo(px, T); ctx.lineTo(px, H - B); ctx.stroke();
    // epoch labels
    ctx.fillStyle = 'rgba(246,244,241,0.3)';
    ctx.textAlign = 'center';
    ctx.fillText('E01', X(0), H - 4);
    ctx.fillText('E' + n, X(n - 1), H - 4);
    // endpoint labels for M1 & M6
    ctx.textAlign = 'right';
    var m1v = SIM_SERIES.miners.M1_EliteCraft[Math.floor(shown)] || 0;
    var m6v = SIM_SERIES.miners.M6_Plagiarist[Math.floor(shown)] || 0;
    ctx.fillStyle = CHART_COLORS.M1_EliteCraft;
    ctx.fillText(signed(m1v, 0), W - 2, Math.max(10, Y(m1v) + 3));
    ctx.fillStyle = CHART_COLORS.M6_Plagiarist;
    ctx.fillText(signed(m6v, 0), W - 2, Math.min(H - 22, Y(m6v) + 3));
  }

  function drawSybilChart(progressSub, t) {
    var c = CHARTS.sybil;
    if (!c.ctx) return;
    var ctx = c.ctx, W = c.W, H = c.H;
    ctx.clearRect(0, 0, W, H);
    var L = 38, R = 12, T = 10, B = 22;
    var pts = SIM_SERIES.sybil || [];
    if (!pts.length) return;
    var all = pts.map(function (p) { return p.net_profit; });
    var honest = pts[0].honest_single_M1_reward || 121;
    var sc = niceScale(all.concat([honest]));
    function X(i) { return L + (W - L - R) * (i / Math.max(1, pts.length - 1)); }
    function Y(v) { return T + (H - T - B) * (1 - (v - sc.min) / (sc.max - sc.min)); }
    ctx.strokeStyle = 'rgba(246,244,241,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(246,244,241,0.34)';
    ctx.font = '9px "Cascadia Code", Consolas, monospace';
    [sc.min, 0, sc.max].forEach(function (v) {
      var yy = Y(v);
      ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(W - R, yy); ctx.stroke();
      ctx.fillText(Math.round(v).toString(), 2, yy + 3);
    });
    // honest reference
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(155,227,196,0.55)';
    ctx.beginPath(); ctx.moveTo(L, Y(honest)); ctx.lineTo(W - R, Y(honest)); ctx.stroke();
    ctx.setLineDash([]);
    var shown = progressSub * (pts.length - 1);
    ctx.strokeStyle = '#b58cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var i = 0; i <= Math.floor(shown); i++) {
      if (i === 0) ctx.moveTo(X(i), Y(pts[i].net_profit)); else ctx.lineTo(X(i), Y(pts[i].net_profit));
    }
    ctx.stroke();
    ctx.fillStyle = '#b58cff';
    for (var j = 0; j <= Math.floor(shown); j++) {
      ctx.beginPath(); ctx.arc(X(j), Y(pts[j].net_profit), 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // bar of reward shrink underlaid
    ctx.fillStyle = 'rgba(181,140,255,0.16)';
    for (var b = 0; b <= Math.floor(shown); b++) {
      var bw = (W - L - R) / (pts.length * 1.8);
      var bh = (H - T - B) * clamp01(pts[b].aggregate_reward / 46);
      ctx.fillRect(X(b) - bw / 2, H - B - bh, bw, bh);
    }
    ctx.fillStyle = 'rgba(246,244,241,0.3)';
    ctx.textAlign = 'center';
    pts.forEach(function (p, i) { ctx.fillText('k=' + p.k, X(i), H - 5); });
    ctx.textAlign = 'right';
    ctx.fillStyle = '#b58cff';
    ctx.fillText(signed(pts[Math.floor(shown)].net_profit, 1), W - 2, Math.max(10, Y(pts[Math.floor(shown)].net_profit) - 6));
  }

  function updateSimHud(p) {
    var local = rangep(p, 0.74, 0.90);
    var shown = local * (SIM_SERIES.total || 1);
    var idx = Math.min((SIM_SERIES.total || 1) - 1, Math.max(0, Math.floor(shown)));
    if (SIM_SERIES.total) {
      setText('sim-epoch', '');
      var ep = document.getElementById('sim-epoch');
      if (ep) ep.innerHTML = (idx + 1) + ' <small>/ ' + SIM_SERIES.total + '</small>';
      var m1 = SIM_SERIES.miners.M1_EliteCraft[idx] || 0;
      var m6 = SIM_SERIES.miners.M6_Plagiarist[idx] || 0;
      var m7 = SIM_SERIES.miners.M7_SybilFarm[idx] || 0;
      var m5 = SIM_SERIES.miners.M5_ClippingLazy[idx] || 0;
      setText('sim-m1', signed(m1, 2) + ' α');
      setText('sim-bad', signed(m6, 0) + ' / ' + signed(m7, 0) + ' / ' + signed(m5, 0));
      setText('sim-inv', (SIM_SERIES.verify.invariants_passed || 0) + '/' + (SIM_SERIES.verify.invariants_total || 0));
    }
    drawEpochChart(smooth(Math.min(1, local / 0.92)), performance.now() / 1000);
    drawSybilChart(smooth(rangep(p, 0.78, 0.88)), performance.now() / 1000);
  }

  function initSimText() {
    if (!SIM) { setText('key-v5', '—'); return; }
    var vs = SIM.validator_summary && SIM.validator_summary.V5_LazyRandom;
    setText('key-v5', vs ? signed(vs.net_profit, 2) + ' α' : '—');
    var s = SIM.sweeps && SIM.sweeps.sybil_clone_live_sweep;
    if (s && s.length) {
      setText('key-k1', signed(s[0].net_profit, 2) + ' α');
      setText('key-k10', signed(s[s.length - 1].net_profit, 2) + ' α');
    }
  }


  /* ------------------------------------------------------------ radial wheel */
  var WHEEL = {
    open: false, focus: 'avatars', focusIdx: 0, lockedBeforeOpen: false,
    labels: {
      avatars: { kicker: 'SWITCH AVATAR', title: '切换角色' },
      outfits: { kicker: 'SWITCH OUTFIT · O', title: '切换服装' },
      hairs: { kicker: 'SWITCH HAIR · H', title: '切换发型' },
      eyes: { kicker: 'SWITCH EYES · E', title: '切换瞳孔' }
    }
  };
  var WHEEL_SEGS = [
    { key: 'avatars', short: 'AVATAR', sub: '角色' },
    { key: 'outfits', short: 'OUTFIT', sub: '服装' },
    { key: 'hairs', short: 'HAIR', sub: '发型' },
    { key: 'eyes', short: 'EYES', sub: '瞳孔' }
  ];

  function svgEl(name, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]);
    return el;
  }
  function polar(cx, cy, r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }
  function ringPath(cx, cy, r0, r1, a0, a1) {
    var p0 = polar(cx, cy, r1, a0), p1 = polar(cx, cy, r1, a1), p2 = polar(cx, cy, r0, a1), p3 = polar(cx, cy, r0, a0);
    var large = (a1 - a0) > 180 ? 1 : 0;
    return 'M' + p0[0].toFixed(2) + ',' + p0[1].toFixed(2) +
      ' A' + r1 + ',' + r1 + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ',' + p1[1].toFixed(2) +
      ' L' + p2[0].toFixed(2) + ',' + p2[1].toFixed(2) +
      ' A' + r0 + ',' + r0 + ' 0 ' + large + ' 0 ' + p3[0].toFixed(2) + ',' + p3[1].toFixed(2) + ' Z';
  }

  function bindWheelAction(button, action) {
    var tap = null;
    button.addEventListener('pointerdown', function (e) {
      tap = e.pointerType === 'mouse' ? null : {
        id: e.pointerId, x: e.clientX, y: e.clientY, canceled: !e.isPrimary
      };
    });
    function trackTap(e) {
      if (!tap || tap.id !== e.pointerId || tap.canceled) return;
      tap.canceled = e.type === 'pointercancel' ||
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8 ||
        !button.contains(document.elementFromPoint(e.clientX, e.clientY));
    }
    button.addEventListener('pointermove', trackTap);
    button.addEventListener('pointerup', trackTap);
    button.addEventListener('pointercancel', trackTap);
    button.addEventListener('click', function (e) {
      e.stopPropagation();
      var canceled = e.detail > 0 && tap && tap.canceled;
      tap = null;
      if (WHEEL.open && !canceled) action();
    });
    if (button instanceof SVGElement) {
      button.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (WHEEL.open && !e.repeat) action();
      });
    }
  }

  function buildWheel() {
    var svg = document.getElementById('wheel-svg');
    if (!svg) return;
    svg.innerHTML = '';
    var CX = 260, CY = 260;
    var deco = svgEl('g', { class: 'center-icon' });
    deco.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 226 }));
    deco.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 210 }));
    for (var a = 0; a < 360; a += 6) {
      var p1 = polar(CX, CY, 212, a), p2 = polar(CX, CY, a % 30 === 0 ? 222 : 217, a);
      deco.appendChild(svgEl('line', { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] }));
    }
    svg.appendChild(deco);
    var segsGroup = svgEl('g', {});
    var gap = 3;
    var n = WHEEL_SEGS.length;
    WHEEL_SEGS.forEach(function (seg, i) {
      var a0 = (i / n) * 360 + gap / 2, a1 = ((i + 1) / n) * 360 - gap / 2;
      var g = svgEl('g', { class: 'seg', 'data-seg': seg.key, tabindex: '0', role: 'button' });
      var path = svgEl('path', { d: ringPath(CX, CY, 132, 198, a0, a1) });
      g.appendChild(path);
      var mid = (a0 + a1) / 2;
      var lp = polar(CX, CY, 165, mid);
      var t1 = svgEl('text', { x: lp[0], y: lp[1], 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
      t1.textContent = seg.short;
      var lp2 = polar(CX, CY, 165 + 12, mid);
      var t2 = svgEl('text', { x: lp2[0], y: lp2[1], 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'sub' });
      t2.textContent = seg.sub;
      g.appendChild(t1); g.appendChild(t2);
      bindWheelAction(g, function () { focusWheel(seg.key); });
      segsGroup.appendChild(g);
    });
    svg.appendChild(segsGroup);
    var hub = svgEl('g', { class: 'hub', role: 'button', tabindex: '0' });
    hub.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 112 }));
    var lines = [
      { y: CY - 34, cls: 't1', tid: 'hub-t1' },
      { y: CY - 8, cls: 't2', tid: 'hub-t2' },
      { y: CY + 16, cls: 't3', tid: 'hub-t3' },
      { y: CY + 38, cls: 't4', tid: 'hub-t4' }
    ];
    lines.forEach(function (l) {
      var t = svgEl('text', { x: CX, y: l.y, class: l.cls, id: l.tid });
      hub.appendChild(t);
    });
    bindWheelAction(hub, advanceCurrent);
    svg.appendChild(hub);
  }

  function currentRec() {
    if (!Stage) return null;
    return (Stage.avatars || []).filter(function (a) { return a.id === Stage.avatar; })[0] || Stage.avatars[0];
  }
  function currentState() {
    if (!Stage) return null;
    return Stage.rig[Stage.avatar] || null;
  }

  function focusWheel(key) {
    WHEEL.focus = key;
    refreshWheel();
  }

  function refreshWheel() {
    if (!WHEEL.open) return;
    var key = WHEEL.focus;
    var rec = currentRec();
    var list = rec ? (rec.radial_menu[key] || []) : [];
    var cur = currentState();
    var sel = 0;
    if (key === 'avatars') sel = (Stage.avatars || []).findIndex(function (a) { return a.id === Stage.avatar; });
    else if (cur && key === 'outfits') sel = cur.selected.OUTFIT;
    else if (cur && key === 'hairs') sel = cur.selected.HAIR;
    else if (key === 'eyes') sel = Stage.eyeIndex || 0;
    WHEEL.focusIdx = Math.max(0, sel);
    $$('#wheel-svg .seg').forEach(function (g) {
      var selected = g.getAttribute('data-seg') === key;
      g.classList.toggle('on', selected);
      g.setAttribute('aria-pressed', String(selected));
      g.style.opacity = selected ? '1' : '0.78';
    });
    // hub text
    function hub(t1, t2, t3, t4) {
      setText('hub-t1', t1); setText('hub-t2', t2); setText('hub-t3', t3); setText('hub-t4', t4);
    }
    if (key === 'avatars') {
      hub('AVATAR 角色', rec ? rec.name : '—', sel + 1 + ' / ' + (Stage.avatars || []).length, '▶ 点击切换');
    } else {
      var lab = WHEEL.labels[key];
      var item = list[sel] || null;
      hub(lab.kicker.replace('SWITCH ', ''), item ? item.label : ('无 ' + lab.title.replace('切换', '')), list.length ? (sel + 1) + ' / ' + list.length : '此角色不可用', list.length ? '▶ 点击循环' : '—');
    }
    renderOptions(key, list, sel);
    syncWheelTabs();
  }

  function renderOptions(key, list, sel) {
    var box = document.getElementById('wo-list');
    if (!box) return;
    var title = document.getElementById('wo-title');
    var kick = document.getElementById('wo-kicker');
    if (!box) return;
    var rec = currentRec();
    if (key === 'avatars') {
      kick.textContent = 'SWITCH AVATAR';
      title.textContent = '角色';
      box.innerHTML = (Stage.avatars || []).map(function (a, i) {
        return '<button class="wo-opt' + (a.id === Stage.avatar ? ' on' : '') + '" data-opt="avatars" data-index="' + i + '">' +
          '<span class="idx" style="background:' + (a.theme ? a.theme.accent : '#fff') + '22;border-color:' + (a.theme ? a.theme.accent : '#fff') + '88">' + (a.name || '').charAt(0) + '</span>' +
          '<span class="meta"><span class="lbl">' + (a.name || '') + ' · ' + (a.title_zh || '') + '</span><span class="num">' + (a.glb_file || '') + '</span></span>' +
          '</button>';
      }).join('');
      document.getElementById('wo-foot').innerHTML = rec ? ('轮廓光 / UI 强调色随角色切换：<b style="color:' + rec.theme.accent + '">' + rec.theme.accent + '</b> + <b style="color:' + rec.theme.secondary + '">' + rec.theme.secondary + '</b>。真实 GLB，本地只读。') : '';
    } else {
      var label = WHEEL.labels[key];
      kick.textContent = label.kicker;
      title.textContent = label.title;
      if (!list.length) {
        var reason = key === 'eyes' ? '仅 Eku 提供瞳孔贴图变体' : key === 'hairs' ? '该角色 GLB 仅含默认发型' : '该角色 GLB 仅含默认服装';
        box.innerHTML = '<div class="wo-empty">' + reason + '。切换角色（AVATAR）可查看其他改模样本。</div>';
        document.getElementById('wo-foot').innerHTML = '切换一套衣服 / 发型 / 瞳孔，实时生成不同矿工提交样本，<b>真实面数与材质预算秒级重算</b>。';
        return;
      }
      box.innerHTML = list.map(function (it, i) {
        var num = it.triangles ? fmt(it.triangles) + ' tris' : (it.materials ? it.materials + ' mats' : (key === 'eyes' ? (it.texture_file || '').split('/').pop() : (it.prefix || '')));
        return '<button class="wo-opt' + (i === sel ? ' on' : '') + '" data-opt="' + key + '" data-index="' + i + '">' +
          '<span class="idx">' + String(i).padStart(2, '0') + '</span>' +
          '<span class="meta"><span class="lbl">' + (it.label || it.id) + '</span><span class="num">' + num + '</span></span>' +
          '</button>';
      }).join('');
      document.getElementById('wo-foot').innerHTML = '切换一套衣服 / 发型 / 瞳孔，实时生成不同矿工提交样本，<b>真实面数与材质预算秒级重算</b>。';
    }
    $$('[data-opt]', box).forEach(function (b) {
      bindWheelAction(b, function () { chooseOption(b.getAttribute('data-opt'), Number(b.getAttribute('data-index'))); });
    });
  }

  function chooseOption(key, idx) {
    if (!Stage) return;
    if (key === 'avatars') {
      var a = Stage.avatars[idx];
      if (a) Stage.switchAvatar(a.id);
    } else if (key === 'outfits') Stage.switchVariant('outfits', idx);
    else if (key === 'hairs') Stage.switchVariant('hairs', idx);
    else if (key === 'eyes') Stage.switchEye(idx);
    setTimeout(function () { if (WHEEL.focus === key) refreshWheel(); }, 30);
  }

  function advanceCurrent() {
    if (!Stage) return;
    if (WHEEL.focus === 'avatars') {
      var cur = (Stage.avatars || []).findIndex(function (a) { return a.id === Stage.avatar; });
      if (Stage.avatars.length) chooseOption('avatars', (cur + 1) % Stage.avatars.length);
    } else {
      var rec = currentRec();
      var list = rec ? (rec.radial_menu[WHEEL.focus] || []) : [];
      if (list.length) chooseOption(WHEEL.focus, (WHEEL.focusIdx + 1) % list.length);
    }
  }

  var WHEEL_TABS = [['avatars', '角色 Avatar', '●'], ['outfits', '服装 Outfit', '◐'], ['hairs', '发型 Hair', '◒'], ['eyes', '瞳孔 Eyes', '◎']];
  function buildWheelTabs() {
    var box = document.getElementById('wf-tabs');
    if (!box) return;
    box.innerHTML = WHEEL_TABS.map(function (t) {
      return '<button class="wf-tab" type="button" data-tab="' + t[0] + '"><span>' + t[2] + ' ' + t[1] + '</span><i>—</i></button>';
    }).join('');
    $$('[data-tab]', box).forEach(function (b) {
      bindWheelAction(b, function () { focusWheel(b.getAttribute('data-tab')); });
    });
  }
  function syncWheelTabs() {
    var rec = currentRec();
    var cur = currentState();
    setText('wf-avatar', rec ? rec.name : '—');
    $$('#wf-tabs [data-tab]').forEach(function (b) {
      var k = b.getAttribute('data-tab');
      b.classList.toggle('on', k === WHEEL.focus);
      b.setAttribute('aria-pressed', String(k === WHEEL.focus));
      var i = b.querySelector('i');
      if (!i) return;
      if (k === 'avatars') i.textContent = (Stage && Stage.avatar) || '—';
      else if (k === 'eyes') i.textContent = (rec && rec.radial_menu.eyes && rec.radial_menu.eyes.length) ? ((Stage && Stage.eyeIndex || 0) + 1) + '/' + rec.radial_menu.eyes.length : '—';
      else {
        var list = rec ? (rec.radial_menu[k] || []) : [];
        var sel = cur && k === 'outfits' ? cur.selected.OUTFIT : cur && k === 'hairs' ? cur.selected.HAIR : 0;
        i.textContent = list.length ? (sel + 1) + '/' + list.length : '—';
      }
    });
  }
  // Draft the wheel into the clear right half so it never touches the options strip / tab frame / spine.
  // The visual box is measured AFTER the body class flips (transform: translateX(var(--wheel-draft))), then placed so:
  //   left edge ≥ 46% of the viewport (clear of the editorial corridor), tab frame fully on-screen on its left,
  //   and the right edge keeps 24 px before the 01–06 spine. If room runs out the wheel shrinks instead of overlapping.
  function wheelVisualBox() {
    var w = document.querySelector('.wheel');
    var svg = document.getElementById('wheel-svg');
    if (!w || !svg) return null;
    var wr = w.getBoundingClientRect(), sr = svg.getBoundingClientRect();
    return { w: wr, s: sr };
  }
  function draftWheel() {
    var wheel = document.querySelector('.wheel');
    var frame = document.getElementById('wheel-frame');
    var opts = document.getElementById('wheel-options');
    if (!wheel) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    var isMobile = vw <= 860;
    // 1) measure the un-drafted, un-scaled box (the options strip no longer influences the wheel: it is 'show' but
    //    laid out at the far left, so the wheel's circle position is pure: left = vw - 50 - size)
    wheel.style.setProperty('--wheel-draft', '0px');
    wheel.style.setProperty('--wheel-scale', '1');
    // measure the circle WITHOUT toggling page state: the svg fills the square box except a symmetric gutter
    var box0 = wheel.offsetWidth || 490;
    var gutter = parseFloat(getComputedStyle(wheel).getPropertyValue('--wheel-gutter'));
    if (!isFinite(gutter)) gutter = 0.14;
    var circle = Math.max(120, Math.round(box0 * (1 - gutter)));
    var frameW = frame ? frame.getBoundingClientRect().width : 0;
    var optsW = Math.min(300, Math.max(240, Math.round(vw * 0.20)));
    if (opts) opts.style.width = optsW + 'px';
    var spineRight = vw - 72;                     // 01–06 spine (26 px at right:22) + marker margin
    var corridor = isMobile ? 8 : Math.round(vw * 0.42);
    var k = 1, draft = 0, visLeft, frameLeft, optsLeft;
    if (isMobile) {
      k = Math.min(1, (vw - 24) / circle);
      visLeft = (vw - circle * k) / 2;
      frameLeft = visLeft;
      optsLeft = Math.max(8, Math.round((vw - optsW) / 2));
    } else {
      // STRICT NO-OVERLAP: options sit FIRST (right edge ≤ corridor guard ↑ left of the circle), then the tab frame,
      // then the circle is right-aligned just inside the spine. Ordering is spatial, so boxes can never intersect.
      // options sit high-left: clearly above/left of the circular wheel, never over its upper-right arc
      optsLeft = Math.max(12, Math.round(vw * 0.16));
      var optsRight = optsLeft + optsW;
      frameLeft = optsRight + 12;
      var frameRight = frameLeft + frameW;
      visLeft = Math.max(frameRight + 16, spineRight - circle);
      var availCircle = spineRight - visLeft;
      if (availCircle < circle) {
        k = Math.max(0.80, availCircle / circle);
        if (k * circle + 16 > spineRight - frameRight) k = Math.max(0.80, (spineRight - frameRight - 16) / circle);
        visLeft = spineRight - circle * k;
        if (visLeft < frameRight + 8) visLeft = frameRight + 8;
      }
      var circleVis = circle * k;
    }
    // 2) exact draft: the un-drafted box starts at (vw - 50 - size); translate+scale (origin = bottom-right)
    //    moves its visual left edge to (vw - 50 - size) + draft + (size - size*k).
    var box = wheel.offsetWidth || 490;
    // VISUAL circle left = (vw - 50 - box) + pushRight + draft + (box - box*k)
    var pushRight = (box - circle);                // the svg sits centred in the sq box; its left edge is pushRight right
    draft = Math.round(visLeft - (vw - 50 - box) - pushRight + (box - box * k));
    if (isMobile) draft = Math.round(visLeft - (vw - box - 50) - pushRight + (box - box * k));
    if (draft < 0) draft = 0;
    wheel.style.setProperty('--wheel-scale', k.toFixed(3));
    wheel.style.setProperty('--wheel-draft', draft + 'px');
    if (opts) {
      opts.style.left = Math.round(optsLeft) + 'px';
      if (isMobile) { opts.style.top = ''; opts.style.bottom = ''; }
    }
    window.__ANIMA_WHEELBOX = { visLeft: visLeft, circleVis: circleVis, k: k, draft: draft, optsLeft: optsLeft };
  }
  window.addEventListener('resize', function () { if (WHEEL.open) draftWheel(); });

  function openWheel(key) {
    if (!Stage) return;
    var category = key || (WHEEL.open ? WHEEL.focus : 'avatars');
    // Persist lock ownership on the wheel itself: openWheel/closeWheel are separate calls, so the previous
    // lock state must survive between them. Re-focusing an already-open wheel keeps the first-open snapshot.
    if (!WHEEL.open) WHEEL.lockedBeforeOpen = !!(Stage.isOrbitLocked && Stage.isOrbitLocked());
    // Opening the wheel is the end of any manual observation: release the drag/capture, drop back to the
    // chapter's scroll-led framing, and lock the stage so wheel gestures can never orbit the avatar underneath.
    if (Stage.setOrbitLocked) Stage.setOrbitLocked(true);
    // The wheel is a modal observation surface: freeze the narrative track under it so clicking a wedge can never
    // scroll a chapter mid-selection, while entering the wheel keeps the chapter that was on screen.
    Scroll.frozen = true;
    WHEEL.open = true;
    document.body.classList.add('wheel-open');
    var wheelEl = document.getElementById('wheel');
    if (wheelEl) wheelEl.setAttribute('aria-hidden', 'false');
    syncWheelTrigger(true);
    draftWheel();
    focusWheel(category);
    document.getElementById('wheel-options').classList.add('show');
  }
  function closeWheel() {
    var wasOpen = WHEEL.open;
    WHEEL.open = false;
    document.body.classList.remove('wheel-open');
    document.getElementById('wheel-options').classList.remove('show');
    var wheelEl = document.getElementById('wheel');
    if (wheelEl) wheelEl.setAttribute('aria-hidden', 'true');
    syncWheelTrigger(false);
    if (wasOpen && !WHEEL.lockedBeforeOpen && Stage && Stage.setOrbitLocked) Stage.setOrbitLocked(false);
    if (wasOpen) Scroll.frozen = false;
    if (wasOpen) WHEEL.lockedBeforeOpen = false;
  }
  function syncWheelTrigger(open) {
    ['wheel-toggle', 'btn-wheel', 'avatar-pill'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.setAttribute('aria-expanded', String(!!open));
    });
  }
  function toggleWheel() { if (WHEEL.open) closeWheel(); else openWheel('avatars'); }
  window.__ANIMA_WHEEL = { open: openWheel, close: closeWheel, focus: focusWheel, choose: chooseOption, isOpen: function () { return WHEEL.open; } };


  /* ------------------------------------------------------------ chips / labels sync */
  window.addEventListener('anima:avatar', function (ev) {
    var rec = ev.detail.rec;
    if (!rec) return;
    syncWheelTabs();
    var chips = $$('[data-avatar-chip]');
    if (!chips.length) return;
    var defs = [
      rec.name + ' · ' + (rec.radial_menu.outfits.length) + (rec.radial_menu.outfits.length > 1 ? ' Outfits' : ' Outfit'),
      (rec.menu_hair || (rec.radial_menu.hairs.length ? rec.radial_menu.hairs.length + ' Hair' : 'No Hair Variants')),
      (rec.radial_menu.eyes.length ? rec.radial_menu.eyes.length + ' Eyes' : 'No Eye Variants')
    ];
    if (chips[0]) { chips[0].textContent = defs[0]; chips[0].className = 'chip hot'; }
    if (chips[1]) { chips[1].textContent = defs[1]; chips[1].className = 'chip warm'; }
    if (chips[2]) { chips[2].textContent = defs[2]; chips[2].className = 'chip'; }
  });
  window.addEventListener('anima:variant', function (ev) {
    var d = ev.detail;
    var rec = currentRec();
    if (!rec) return;
    var list = rec.radial_menu[d.cat] || [];
    var it = list[d.index];
    setText('budget-title', rec.name + ' · ' + String(it && (it.prefix || it.id) || '').toUpperCase());
  });
  window.addEventListener('anima:eye', function (ev) {
    var rec = currentRec();
    var it = rec && rec.radial_menu.eyes[ev.detail.index];
    if (it && ev.detail.applied) setText('budget-title', rec.name + ' · ' + String(it.label || it.id).toUpperCase());
  });

  /* ------------------------------------------------------------ keyboard / buttons */
  function bindUI() {
    var wheelBtn = document.getElementById('wheel-toggle');
    if (wheelBtn) wheelBtn.addEventListener('click', toggleWheel);
    var btnWheel = document.getElementById('btn-wheel');
    if (btnWheel) btnWheel.addEventListener('click', toggleWheel);
    var scrim = document.getElementById('wheel-scrim');
    if (scrim) scrim.addEventListener('click', closeWheel);
    var pill = document.getElementById('avatar-pill');
    if (pill) pill.addEventListener('click', function () { openWheel('avatars'); });
    var btnX = document.getElementById('btn-xray');
    if (btnX) btnX.addEventListener('click', function () { Stage && Stage.toggleXray(); });
    var btnP = document.getElementById('btn-pose');
    if (btnP) btnP.addEventListener('click', function () { Stage && Stage.togglePose && Stage.togglePose(); });
    // FIX: the read-only avatar import must open the MODEL picker (.glb/.gltf/.vrm/.bin), never the MP4 clip picker
    var imp = document.getElementById('wf-import');
    var modelIn = document.getElementById('file-input');
    if (imp && modelIn) imp.addEventListener('click', function (e) { e.stopPropagation(); modelIn.click(); });
    if (modelIn) {
      modelIn.addEventListener('change', function () {
        var f = modelIn.files && modelIn.files[0];
        if (!f) return;
        if (Stage && Stage.loadLocalFile) Stage.loadLocalFile(f);
        closeWheel();
        modelIn.value = '';
      });
    }
    // optional MP4 clip picker (act 2 / act 4 unity captures) — wired to the guarded clip slots
    var clipIn = document.getElementById('clip-input');
    if (clipIn) {
      clipIn.addEventListener('change', function () {
        var f = clipIn.files && clipIn.files[0];
        if (!f) return;
        loadLocalClip(f);
        clipIn.value = '';
      });
    }
    var btnF = document.getElementById('btn-free');
    if (btnF) btnF.addEventListener('click', function () {
      if (!Stage) return;
      if (Stage.free || (Stage.isOrbitLocked && Stage.isOrbitLocked())) {
        if (Stage.resetFree) Stage.resetFree();
      } else if (Stage.setFreeMode) {
        Stage.setFreeMode(true);
      }
    });
    $$('[data-camera-view]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (Stage) Stage.focusFreeView(button.dataset.cameraView);
      });
    });
    var drawerBtn = document.getElementById('btn-inspect');
    var drawer = document.getElementById('drawer');
    if (drawerBtn && drawer) drawerBtn.addEventListener('click', function () { document.body.classList.toggle('drawer-open'); });
    var dc = document.getElementById('drawer-close');
    if (dc) dc.addEventListener('click', function () { document.body.classList.remove('drawer-open'); });
    $$('.spine .sp').forEach(function (sp) {
      sp.addEventListener('click', function () { jumpToAct(sp.getAttribute('data-jump')); });
    });
    // drop zone
    var dz = document.getElementById('drop-zone');
    var fi = document.getElementById('file-input');
    if (dz && fi) {
      dz.addEventListener('click', function () { fi.click(); });
      dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } });
      fi.addEventListener('change', function () {
        var files = Array.prototype.slice.call(fi.files || []);
        handleFiles(files);
      });
      ['dragenter', 'dragover'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
      dz.addEventListener('drop', function (e) {
        var files = Array.prototype.slice.call(e.dataTransfer && e.dataTransfer.files || []);
        handleFiles(files);
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      var k = e.key.toLowerCase();
      if (k === 'escape') {
        // One overlay at a time: Escape closes the wheel and nothing else. With no wheel open it is the
        // keyboard equivalent of the visible "return to chapter" control, then closes the inspector.
        // Stop here so the generic scroll-resume listener cannot treat Escape as an unrelated scroll gesture.
        e.stopPropagation();
        if (WHEEL.open) { closeWheel(); return; }
        if (Stage && Stage.free) { Stage.resetFree(); return; }
        document.body.classList.remove('drawer-open');
        return;
      }
      if (k === 'tab') {
        if (!WHEEL.open) { e.preventDefault(); openWheel('avatars'); }
        return;
      }
      if (k === 'r') { toggleWheel(); return; }
      if (k === 'x') { Stage && Stage.toggleXray(); return; }
      if (k === 'p') { Stage && Stage.togglePose && Stage.togglePose(); return; }
      if (k === 'f') {
        if (Stage && Stage.free) Stage.resetFree();
        else document.getElementById('btn-free') && document.getElementById('btn-free').click();
        return;
      }
      if (k === 'c') { Stage && Stage.resetFree(); return; }
      if (k === 'i') { document.body.classList.toggle('drawer-open'); return; }
      if (WHEEL.open) {
        var map = { o: 'outfits', h: 'hairs', e: 'eyes', a: 'avatars' };
        if (map[k]) focusWheel(map[k]);
        return;
      }
      if (/^[1-3]$/.test(k) && Stage) {
        var av2 = Stage.avatars[Number(k) - 1];
        if (av2) Stage.switchAvatar(av2.id);
      }
    });
  }

  function handleFiles(files) {
    var list = document.getElementById('file-list');
    var modelFile = files.filter(function (f) { return /\.(glb|gltf|vrm)$/i.test(f.name); })[0] || files[0];
    if (!modelFile) return;
    if (list) {
      list.innerHTML = '<div class="file-item"><span>' + modelFile.name + '</span><span class="t">' + (modelFile.size / 1024 / 1024).toFixed(2) + ' MB · 解析中…</span></div>';
    }
    if (Stage && Stage.loadLocalFile) Stage.loadLocalFile(modelFile);
  }
  window.addEventListener('anima:local-loaded', function (ev) {
    var list = document.getElementById('file-list');
    if (!list) return;
    var d = ev.detail;
    if (d.error) { list.innerHTML = '<div class="file-item"><span>' + d.file + '</span><span class="t" style="color:#ff8a9b">' + d.error + '</span></div>'; }
    else list.innerHTML = '<div class="file-item"><span>' + d.file + '</span><span class="t">' + fmt(d.tris) + ' tris · ' + d.bones + ' bones</span></div>';
  });

  /* ------------------------------------------------------------ Unity clip slots (showcase/clips) */
  // GUARDED slots: nothing is fetched on page load, so an absent showcase/clips/*.mp4 can never produce a 404 in
  // the console. Presence is discovered lazily — an act-entering probe (HEAD, silent by design) or a user toggle —
  // and only a verified file reveals the slot. A locally dropped / picked MP4 is decoded in memory (object URL).
  var CLIP_DEFS = [
    { id: 'eku_radial', file: 'clips/eku_radial.mp4', short: 'VRChat 轮盘 · Unity 录制', act: '02' },
    { id: 'nemesis_outfits', file: 'clips/nemesis_outfits.mp4', short: 'Nemesis 换装 · Unity 录制', act: '02' },
    { id: 'chocolat_outfits', file: 'clips/chocolat_outfits.mp4', short: 'Chocolat 换装 · Unity 录制', act: '02' },
    { id: 'unity_clipping_fail', file: 'clips/unity_clipping_fail.mp4', short: 'Unity 夹模失败 · Verlet', act: '04' }
  ];
  var CLIPS = { slots: [], probed: {}, ready: false };
  var CLIP_ACTIVE_AVATAR = { eku: 'eku_radial', nemesis: 'nemesis_outfits', chocolat: 'chocolat_outfits' };

  function clipSlotFor(id) {
    return CLIPS.slots.filter(function (s) { return s.def.id === id; })[0] || null;
  }
  function buildClipSlot(el) {
    var def = CLIP_DEFS.filter(function (d) { return d.id === el.getAttribute('data-clip'); })[0];
    if (!def) return null;
    var slot = { el: el, def: def, visible: false, probing: false, src: null, url: null, local: false };
    el.innerHTML = '<div class="clip-head" data-clip-toggle="' + def.id + '"><span>UNITY · <b>' + def.short + '</b></span><i>▶ 播放真实录制</i></div>' +
      '<div class="clip-frame"><video muted loop playsinline preload="none"></video><span class="clip-badge">UNITY REAL</span><button class="clip-toggle" type="button">▶ 播放</button></div>';
    slot.video = el.querySelector('video');
    slot.button = el.querySelector('.clip-toggle');
    slot.head = el.querySelector('.clip-head');
    el.hidden = true;
    function playClip(e) {
      if (e) { e.stopPropagation(); }
      if (!slot.visible) return;
      if (slot.video.paused) { var pr = slot.video.play(); if (pr && pr.catch) pr.catch(function () {}); el.classList.add('playing'); slot.button.textContent = '⏸ 暂停'; }
      else { slot.video.pause(); el.classList.remove('playing'); slot.button.textContent = '▶ 播放'; }
    }
    slot.head.addEventListener('click', playClip);
    slot.button.addEventListener('click', playClip);
    slot.head.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playClip(); } });
    slot.head.setAttribute('role', 'button');
    slot.head.setAttribute('tabindex', '0');
    var frame = el.querySelector('.clip-frame');
    frame.addEventListener('dragover', function (e) { e.preventDefault(); });
    frame.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /(video\/mp4|\.mp4|\.webm|video\/webm)/i.test(f.name + ' ' + f.type)) {
        if (slot.url && slot.local) URL.revokeObjectURL(slot.url);
        slot.local = true; slot.url = URL.createObjectURL(f);
        revealClip(slot, slot.url, true);
      }
    });
    CLIPS.slots.push(slot);
    return slot;
  }
  function revealClip(slot, src, local) {
    slot.visible = true; slot.src = src; slot.decodeFailed = false;
    slot.el.hidden = false;
    slot.video.src = src;
    slot.button.textContent = '▶ 播放';
    if (local) { var pr = slot.video.play(); if (pr && pr.catch) pr.catch(function () { slot.button.textContent = '⚠ 解码不可用'; }); }
  }
  function hideClip(slot) {
    slot.visible = false;
    slot.el.hidden = true;
    slot.el.classList.remove('playing');
    try { slot.video.pause(); slot.video.removeAttribute('src'); slot.video.load(); } catch (e) {}
  }
  // Silent existence probe: HEAD via fetch; a miss returns false without touching the <video> element, so the
  // browser never logs "Failed to load resource" for an absent recording. Result is cached per session.
  function probeClip(slot, cb) {
    var id = slot.def.id;
    if (CLIPS.probed[id] !== undefined) { if (cb) cb(CLIPS.probed[id]); return; }
    if (slot.probing) return;
    slot.probing = true;
    var done = function (ok) {
      slot.probing = false;
      CLIPS.probed[id] = !!ok;
      CLIPS.ready = Object.keys(CLIPS.probed).filter(function (k) { return CLIPS.probed[k] !== undefined; }).length === CLIPS.slots.length;
      if (ok) {
        revealClip(slot, !zeroByte && CLIPS.verified[id] ? slot.def.file : null, false);
        slot.video.preload = 'metadata';
        slot.video.load();
      } else hideClip(slot);
      if (cb) cb(!!ok);
    };
    if (!window.fetch || !window.Response || !('body' in Response.prototype) || location.protocol === 'file:') { done(false); return; }
    CLIPS.verified = CLIPS.verified || {};
    CLIPS.requested = CLIPS.requested || {};
    CLIPS.requested[id] = true;
    // Console-silent existence sniff: request ONE byte. The server answers existence with a real body; when the
    // recording is absent the request fails via fetch() and the miss never reaches the console as a failed resource.
    fetch(slot.def.file, { method: 'GET', headers: { Range: 'bytes=0-0' }, cache: 'no-store' })
      .then(function (r) {
        var type = String(r.headers.get('content-type') || '').toLowerCase();
        if (!r.ok) { done(false); return; }
        if (type.indexOf('video') === 0 || type.indexOf('octet-stream') === 0 || type.indexOf('binary') >= 0) {
          CLIPS.verified[id] = true;
          done(true, false);
          return;
        }
        // HTML answer ⇒ absent file (some static servers echo the 200 page)
        done(false);
      })
      .catch(function () { done(false); });
  }
  function initClips() {
    $$('[data-clip]').forEach(function (el) { buildClipSlot(el); });
    window.__ANIMA_CLIPS = CLIPS;
  }
  function syncClips(p) {
    var act = actFromP(p);
    CLIPS.slots.forEach(function (slot) {
      // Only the active avatar's clip is eligible; absent clips stay unseen AND unprobed, so a missing recording
      // never even issues a request (zero 404 noise on a clean checkout or on double-clicked file:// pages).
      var wantIt = slot.local ? slot.def.act === act && (slot.def.act !== '02' || slot.def.id === (CLIP_ACTIVE_AVATAR[Stage && Stage.avatar] || 'eku_radial')) : false;
      if (!wantIt) { slot.el.classList.remove('playing'); if (slot.visible) { try { slot.video.pause(); } catch (e) {} slot.button.textContent = '▶ 播放'; } return; }
      // entering the owning act: probe once (silent), then either reveal or keep a clean hidden slot
      if (CLIPS.probed[slot.def.id] === undefined) probeClip(slot);
    });
  }
  function loadLocalClip(f) {
    var act = actFromP(Scroll.p);
    var want = act === '04' ? 'unity_clipping_fail' : (CLIP_ACTIVE_AVATAR[Stage && Stage.avatar] || 'eku_radial');
    var slot = clipSlotFor(want) || CLIPS.slots[0];
    if (!slot) return;
    if (slot.url && slot.local) URL.revokeObjectURL(slot.url);
    slot.local = true; slot.url = URL.createObjectURL(f);
    revealClip(slot, slot.url, true);
  }

  /* ------------------------------------------------------------ main loop */
  function frame() {
    if (!Stage) requestAnimationFrame(frame);
    var now = performance.now();
    var dt = Math.min(0.05, Math.max(0.001, (now - Scroll.last) / 1000));
    Scroll.last = now;
    var k = prefersReduced ? 1 : 1 - Math.pow(0.00075, dt);
    if (!Scroll.frozen && !(Stage && Stage.free)) {
      Scroll.p = lerp(Scroll.p, Scroll.target, k);
      if (Math.abs(Scroll.p - Scroll.target) < 0.00004) Scroll.p = Scroll.target;
    }
    var p = Scroll.p;
    syncTimeline(p);
    if (actFromP(p) === '05') updateSimHud(p);
    syncClips(p);
  }

  /* ------------------------------------------------------------ boot */
  function boot() {
    computeMax();
    onScrollNow();
    Scroll.p = Scroll.target;
    initSimText();
    CHARTS.epoch.canvasId = 'chart-epoch';
    CHARTS.sybil.canvasId = 'chart-sybil';
    setupChart(CHARTS.epoch);
    setupChart(CHARTS.sybil);
    buildWheel();
    buildWheelTabs();
    bindUI();
    window.addEventListener('resize', function () {
      computeMax();
      if (Scroll.forced) window.scrollTo({ top: Scroll.forcedP * Scroll.max, behavior: 'auto' });
      onScrollNow();
      setupChart(CHARTS.epoch); setupChart(CHARTS.sybil);
    });
    initClips();
    if (Stage) Stage.beforeRender = frame;
    else frame();
  }
  boot();
  setTimeout(function () { computeMax(); onScrollNow(); }, 400);

  // JSON-only test hooks
  window.__ANIMA = {
    scroll: Scroll,
    act: function () { return actFromP(Scroll.p); },
    jump: jumpToAct,
    max: function () { return { max: Scroll.max, docHeight: document.documentElement.scrollHeight, vh: window.innerHeight, target: Scroll.target, p: Scroll.p }; },
    freeze: function (on) { Scroll.frozen = !!on; },
    step: function () { computeMax(); onScrollNow(); return Scroll.target; },
    setTarget: function (p) { setScrollTo(p); },
    wheel: window.__ANIMA_WHEEL,
    pose: function () { return Stage && Stage.samplePose ? Stage.samplePose() : null; },
    chartsReady: function () { return !!(CHARTS.epoch.canvas && CHARTS.sybil.canvas); },
    clips: function () { return window.__ANIMA_CLIPS || null; },
    parallax: 0,
    activeAct: function () { var a = document.querySelector('#narrative .act.is-active'); return a ? a.getAttribute('data-act') : null; }
  };
})();
