/* AnimaRig viewer.js — read-only audit stage.
   1) Character stage (2D mechanism canvas): honest scenario/mechanism visuals per Miner-A / Miner-B /
      Adversary case. No 3D telemetry is ever labelled on this canvas.
   2) Real 3D avatar studio (Three.js r149 WebGL): loads the actual .glb avatars listed in
      ../showcase/models/avatar_audit.json at runtime, plus local read-only .glb/.vrm inspection,
      real SkeletonHelper, real morph-target inspector, T-pose / relaxed pose, per-avatar theme lighting.
   Never writes to or modifies user files. Public API: window.AnimaRig */
(function () {
  "use strict";
  var TAU = Math.PI * 2;
  var AC = { ok: "0,224,150", gold: "245,183,49", red: "255,77,109", blue: "90,169,255", slate: "148,163,184" };
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  var IMG = {
    front: "assets/tau_front.png",
    side: "assets/tau_side.png",
    back: "assets/tau_back.png",
    hero: "assets/tau_hq_hero_cut.png",
    sheet: "assets/tau_hq_turnaround_cut.png",
    trap: "../assets/honeypot_trap.png",
    good: "../assets/honeypot_good.png",
    fusion: "../assets/prompt_fusion_catgirl.png"
  };
  var SRC = { front: [0, 0, 527, 1232], side: [0, 0, 392, 1230], back: [0, 0, 596, 1230] };
  var LABEL = { M1_EliteCraft: "M1 诚实入口", M5_ClippingLazy: "M5 穿模摆烂", M6_Plagiarist: "M6 搬运盗模", M7_SybilFarm: "M7 女巫洗稿", V5_LazyRandom: "V5 摆烂评审" };

  var builtin = {
    canvas: null, ctx: null, W: 640, H: 420, dpr: 1,
    t: 0, raf: 0, last: 0, drag: { on: false, x: 0, lx: 0, vy: 0 },
    yaw: 0.0, pitch: 0.07, zoom: 1, paused: false,
    scenario: "M1_EliteCraft", motion: "idle", wire: true, springs: true,
    imgs: {}, loaded: 0, need: 0,
    caught: false, picked: "", tallies: { A: 0, B: 0 }, sybilOpen: false, revealOpen: false,
    upload: { video: null, img: null, kind: "", name: "" },
    slotPass: null, slotFail: null,
    stats: { fps: 60, tris: 0 },
    hits: [[9, 1, 4], [23, 3, 2], [57, 5, 5], [88, 2, 1], [131, 4, 3], [166, 0, 6], [203, 6, 2], [241, 3, 4], [275, 5, 1], [300, 1, 5]],
    inside: true
  };

/* ------------------------------------------------------------ helpers */
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function mono(c, s, x, y, size, color, align, weight) {
    c.font = (weight || 600) + " " + size + "px \"Cascadia Code\",\"JetBrains Mono\",Consolas,monospace";
    c.fillStyle = color; c.textAlign = align || "left"; c.textBaseline = "middle"; c.fillText(s, x, y);
  }
  function pill(c, s, x, y, color, bg, size) {
    size = size || 10.5;
    c.font = "700 " + size + "px \"Cascadia Code\",\"JetBrains Mono\",Consolas,monospace";
    var w = c.measureText(s).width + 14;
    rr(c, x, y - 9, w, 18, 4); c.fillStyle = bg; c.fill();
    if (color) { c.strokeStyle = color; c.lineWidth = 1; c.stroke(); }
    c.fillStyle = color || "#E6EDF6"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(s, x + 7, y + 0.5);
    return w;
  }

  var PREVIEW_IMGS = {};
  ["eku", "nemesis", "chocolat"].forEach(function (id) {
    var im = new Image();
    im.onload = function () { PREVIEW_IMGS[id] = im; };
    im.src = "../pitch/previews/" + id + ".png";
  });
  function currentPreviewId() {
    var active = document.querySelector("#avatarCards .acard.active");
    if (active && active.dataset && active.dataset.avatar && PREVIEW_IMGS[active.dataset.avatar]) return active.dataset.avatar;
    if (studio && studio.avatar && studio.avatar.id && PREVIEW_IMGS[studio.avatar.id]) return studio.avatar.id;
    return "eku";
  }

  /* ------------------------------------------------------------ built-in assets */
  function loadAll(onReady) {
    var keys = Object.keys(IMG);
    builtin.need = keys.length;
    builtin.loaded = 0;
    keys.forEach(function (k) {
      var src = IMG[k];
      if (!src || src.slice(0, 3) === ".." + "/") { builtin.imgs[k] = null; if (++builtin.loaded === builtin.need && onReady) onReady(); return; }
      var im = new Image();
      im.onload = function () { builtin.imgs[k] = im; if (++builtin.loaded === builtin.need && onReady) onReady(); };
      im.onerror = function () { builtin.imgs[k] = null; if (++builtin.loaded === builtin.need && onReady) onReady(); };
      im.src = src;
    });
  }


/* ------------------------------------------------------------ stage geometry */
  function stageGeom() {
    var W = builtin.W, H = builtin.H;
    var f = (0.64 * H) / Math.tan(0.34) * builtin.zoom;
    var horizon = H * (0.40 + builtin.pitch * 0.9);
    return { W: W, H: H, f: f, cx: W / 2, horizon: horizon, floor: horizon + f * 1.0 / 2.55 };
  }
  function accent() { return (builtin.scenario === "M1_EliteCraft") ? AC.ok : AC.red; }

  /* ------------------------------------------------------------ neutral studio backdrop (stage canvas) */
  function drawFloor(c, g) {
    var grd = c.createRadialGradient(g.cx, g.H * 0.46, 20, g.cx, g.H * 0.62, Math.max(g.W, g.H) * 0.9);
    grd.addColorStop(0, "#15171E"); grd.addColorStop(0.55, "#0E1015"); grd.addColorStop(1, "#090A0E");
    c.fillStyle = grd; c.fillRect(0, 0, g.W, g.H);
    var fl = c.createLinearGradient(0, g.horizon - 40, 0, g.H);
    fl.addColorStop(0, "rgba(18,20,26,0)"); fl.addColorStop(0.35, "rgba(16,18,24,0.85)"); fl.addColorStop(1, "rgba(9,10,13,1)");
    c.fillStyle = fl; c.fillRect(0, g.horizon - 40, g.W, g.H - g.horizon + 40);
    for (var d = 1; d <= 9; d++) {
      var y = g.horizon + g.f * 1.0 / (1.4 + d * 0.9);
      if (y > g.H) break;
      c.strokeStyle = "rgba(168,178,196," + Math.max(0.012, 0.05 - d * 0.004).toFixed(3) + ")";
      c.lineWidth = 1; c.beginPath(); c.moveTo(0, y); c.lineTo(g.W, y); c.stroke();
    }
  }
  function drawPlatform(c, g) {
    var a = accent(), rx = g.f * 0.52, ry = rx * 0.22, py = g.floor;
    var spin = c.createRadialGradient(g.cx, py, 4, g.cx, py, rx);
    spin.addColorStop(0, "rgba(" + a + ",0.16)"); spin.addColorStop(0.65, "rgba(" + a + ",0.04)"); spin.addColorStop(1, "rgba(" + a + ",0)");
    c.fillStyle = spin; c.beginPath(); c.ellipse(g.cx, py, rx, ry, 0, 0, TAU); c.fill();
    c.strokeStyle = "rgba(" + a + ",0.55)"; c.lineWidth = 1.2;
    c.beginPath(); c.ellipse(g.cx, py, rx, ry, 0, 0, TAU); c.stroke();
    c.strokeStyle = "rgba(168,178,196,0.16)"; c.lineWidth = 1;
    c.beginPath(); c.ellipse(g.cx, py, rx * 0.86, ry * 0.86, 0, 0, TAU); c.stroke();
    c.setLineDash([2, 8]); c.strokeStyle = "rgba(" + a + ",0.28)";
    c.beginPath(); c.ellipse(g.cx, py, rx * 1.04, ry * 1.04, 0, 0, TAU); c.stroke(); c.setLineDash([]);
  }
  function drawParticles(c, g) {
    for (var i = 0; i < 16; i++) {
      var sx = (Math.sin(i * 12.9898) * 0.5 + 0.5), sy = (Math.cos(i * 7.233) * 0.5 + 0.5);
      var x = g.W * (0.06 + sx * 0.88) + Math.sin(builtin.t * 0.5 + i) * 12;
      var y = g.H * 0.08 + ((sy * g.H * 0.70 + builtin.t * (6 + (i % 5) * 3)) % (g.H * 0.78));
      c.fillStyle = "rgba(210,216,228," + (0.05 + 0.10 * (0.5 + 0.5 * Math.sin(builtin.t * 2 + i))).toFixed(3) + ")";
      c.beginPath(); c.arc(x, y, 0.8 + (i % 3) * 0.4, 0, TAU); c.fill();
    }
  }


  /* ------------------------------------------------------------ stage finish (neutral matte studio) */
  function stageFinish(c, g) {
    var bg = c.createRadialGradient(g.cx, g.H * 0.34, 20, g.cx, g.H * 0.62, Math.max(g.W, g.H) * 0.95);
    bg.addColorStop(0, "rgba(17,19,26,0.0)"); bg.addColorStop(0.62, "rgba(13,14,19,0.42)"); bg.addColorStop(1, "rgba(11,12,16,0.78)");
    c.fillStyle = bg; c.fillRect(0, 0, g.W, g.H);
    var kx = g.W * 0.30, ky = g.H * 0.02;
    var k = c.createRadialGradient(kx, ky, 8, kx, ky, Math.max(g.W, g.H) * 0.56);
    k.addColorStop(0, "rgba(255,251,243,0.075)"); k.addColorStop(1, "rgba(255,251,243,0)");
    c.fillStyle = k; c.fillRect(0, 0, g.W, g.H);
    c.fillStyle = "rgba(0,0,0,0.045)"; c.fillRect(0, 0, g.W, g.H);
  }


  /* ------------------------------------------------------------ mechanism stage: subject + scenario visuals */
  function charFit(g) { return Math.min(g.H * 0.86, g.f * 1.55 / 3.2); }
  function charBase(g) { return g.floor + g.H * 0.06; }
  function motionPose() {
    var m = builtin.motion, t = builtin.t, s = Math.sin;
    var p = { bob: 0, dx: 0, lean: 0, hop: 0, view: "front", pulse: 0 };
    if (m === "idle") { p.bob = 1.4 * s(t * 1.7); p.dx = 1.2 * s(t * 0.45); p.lean = 0.006 * s(t * 0.7); p.pulse = 0.5 + 0.5 * s(t * 1.7); }
    else if (m === "sprint") { var ph = t * TAU * 1.05; p.hop = -Math.max(0, s(ph)) * 26 * Math.min(1, builtin.t * 0.8); p.lean = -0.04; p.dx = 14 * Math.sin(t * 0.9) * Math.min(1, builtin.t * 0.5); p.bob = -Math.abs(s(ph)) * 5; }
    else if (m === "spin") { p.bob = 1.2 * s(t * 3.0); p.lean = 0.01; }
    else { p.bob = -Math.abs(s(t * 3.1)) * 7; p.dx = 5 * s(t * 1.55); p.lean = 0.03 * s(t * 1.55); p.pulse = 0.5 + 0.5 * s(t * 3.1); }
    return p;
  }
  function spinYaw() {
    if (builtin.motion !== "spin") return 0;
    return (builtin.t * 1.15) % 1;
  }
  function drawHeroArt(c, g, pose) {
    var h = charFit(g), baseY = charBase(g) + pose.bob + pose.hop;
    var cx = g.cx + pose.dx;
    var view;
    var ph = spinYaw();
    var isSpin = builtin.motion === "spin";
    var deg = (ph * 360) % 360;
    var mult = 1, flip = false;
    if (!isSpin) view = "front";
    else {
      if (deg < 50) view = "front";
      else if (deg < 130) { view = "side"; flip = false; }
      else if (deg < 230) view = "back";
      else if (deg < 310) { view = "side"; flip = true; }
      else view = "front";
      mult = 0.86 + 0.14 * Math.abs(Math.cos(deg / 360 * TAU));
    }
    var img = builtin.imgs[view] || builtin.imgs.front;
    if (!img) return null;
    var sw = img.naturalWidth || SRC[view][2], sh = img.naturalHeight || SRC[view][3];
    var w = h * (sw / sh) * mult;
    var x = cx - w / 2, y = baseY - h;
    var contact = c.createRadialGradient(cx, baseY - 2, 2, cx, baseY - 2, w * 0.46);
    contact.addColorStop(0, "rgba(0,0,0,0.55)"); contact.addColorStop(0.6, "rgba(0,0,0,0.22)"); contact.addColorStop(1, "rgba(0,0,0,0)");
    c.save(); c.translate(cx, baseY); c.scale(1, 0.12); c.translate(-cx, -baseY);
    c.fillStyle = contact; c.beginPath(); c.arc(cx, baseY - 2, w * 0.46, 0, TAU); c.fill(); c.restore();
    c.save();
    c.translate(cx, baseY); c.rotate(pose.lean); c.translate(-cx, -baseY);
    if (builtin.motion === "sprint") {
      c.globalAlpha = 0.12;
      for (var e = 3; e >= 1; e--) c.drawImage(img, SRC[view][0], SRC[view][1], sw, sh, x - e * 10 * Math.sign(pose.dx || 1), y + e, w, h);
      c.globalAlpha = 1;
    }
    if (flip) { c.save(); c.translate(cx, 0); c.scale(-1, 1); c.translate(-cx, 0); c.drawImage(img, SRC[view][0], SRC[view][1], sw, sh, x, y, w, h); c.restore(); }
    else c.drawImage(img, SRC[view][0], SRC[view][1], sw, sh, x, y, w, h);
    c.restore();
    return { x: x, y: y, w: w, h: h, baseY: baseY, view: view };
  }
  function drawPlaceholder(c, g, msg) { var h = charFit(g); mono(c, msg || "加载参考图…", g.cx, charBase(g) - h * 0.5, 12, "#8C9BAD", "center"); }

  var ARM_ANCHORS = { l_sh: [0.0, 0.2], r_sh: [0.0, 0.2], l_el: [0.0, 0.315], r_el: [0.0, 0.315], l_wr: [0.0, 0.43], r_wr: [0.0, 0.43], l_h1: [0.0, 0.47], r_h1: [0.0, 0.47] };
  function shoulderBox(box, side) {
    var top = box.y + box.h * 0.205;
    var w = box.w * 0.42;
    var cx = box.x + box.w * 0.5 + side * box.w * 0.09;
    return { x: cx, y: top, w: w, h: box.h * 0.30 };
  }
  function swingAngle(motion, t) {
    if (motion === "sprint") return 0.34 * Math.sin(t * 6.6);
    if (motion === "dance") return 0.22 * Math.sin(t * 3.1) - 0.06;
    return 0.035 * Math.sin(t * 1.7);
  }
  function drawArm(c, box, side, motion) {
    var sh = shoulderBox(box, side);
    var ang = swingAngle(motion, builtin.t);
    var sx = sh.x, sy = sh.y;
    var dx = Math.sin(ang) * sh.h, dy = Math.cos(ang) * sh.h;
    c.save();
    c.strokeStyle = "rgba(64,44,44,0.55)"; c.lineWidth = box.w * 0.048; c.lineCap = "round";
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + dx, sy + dy); c.stroke();
    c.strokeStyle = "rgba(255,225,215,0.30)"; c.lineWidth = box.w * 0.022;
    c.beginPath(); c.moveTo(sx + dx * 0.06, sy + dy * 0.1); c.lineTo(sx + dx * 0.96, sy + dy * 0.96); c.stroke();
    c.fillStyle = "rgba(255,236,228,0.55)";
    c.beginPath(); c.arc(sx + dx, sy + dy, box.w * 0.028, 0, TAU); c.fill();
    c.restore();
  }
  function drawGhostArms(c, box, motion) {
    var sh = shoulderBox(box, -1);
    var top = sh.y;
    c.save(); c.lineCap = "round";
    c.strokeStyle = "rgba(255,77,109,0.85)"; c.lineWidth = box.w * 0.045;
    c.beginPath(); c.moveTo(sh.x, top); c.lineTo(sh.x - box.w * 0.43, top + box.h * 0.028); c.stroke();
    c.strokeStyle = "rgba(255,77,109,0.55)"; c.setLineDash([4, 4]);
    c.beginPath(); c.moveTo(sh.x, top); c.lineTo(sh.x - box.w * 0.10, top + box.h * 0.25); c.lineTo(sh.x + box.w * 0.12, top + box.h * 0.13); c.stroke();
    c.setLineDash([]); c.restore();
  }

  function overlay(c, g, box) {
    var W = g.W, H = g.H, sc = builtin.scenario, t = builtin.t;
    c.save(); c.font = "700 9.5px \"Cascadia Code\",Consolas,monospace"; c.textBaseline = "middle"; c.textAlign = "left";
    var tag = "MECHANISM · " + (LABEL[sc] || sc) + " · 2D 机制观测";
    var tw = c.measureText(tag).width + 16;
    rr(c, 10, H - 24, tw, 16, 4); c.fillStyle = "rgba(11,12,16,0.62)"; c.fill();
    c.strokeStyle = "rgba(148,163,184,0.28)"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "rgba(200,209,222,0.86)"; c.fillText(tag, 18, H - 15.5);
    c.restore();
    if (sc === "M5_ClippingLazy") {
      drawGhostArms(c, box, builtin.motion);
      c.save();
      var hs = shoulderBox(box, -1);
      c.strokeStyle = "rgba(255,77,109,0.85)"; c.lineWidth = 1.4; c.setLineDash([5, 4]);
      c.strokeRect(hs.x - hs.w, hs.y - 4, hs.w, hs.h * 1.2); c.setLineDash([]);
      c.restore();
      var hr = { x0: box.x + box.w * 0.06, y0: box.y + box.h * 0.06, x1: box.x + box.w * 0.94, y1: box.y + box.h * 0.96 };
      var pw = 238, ph = 92, px = Math.min(W - pw - 10, box.x + box.w + 16), py = Math.max(10, box.y + box.h * 0.20);
      if (px + pw > W - 8) px = W - pw - 10;
      rr(c, px, py, pw, ph, 6); c.fillStyle = "rgba(16,10,14,0.82)"; c.fill(); c.strokeStyle = "rgba(255,77,109,0.38)"; c.lineWidth = 1; c.stroke();
      mono(c, "CROSS-VIEW CLIP SCAN", px + 11, py + 15, 9.8, "#FF8A9C", "left", 800);
      mono(c, "scanlines vs 2D reference envelope", px + 11, py + 30, 8.6, "#9D8A92");
      var sy = py + 40 + (t * 34) % (ph - 50);
      c.strokeStyle = "rgba(255,77,109,0.75)"; c.lineWidth = 1; c.beginPath(); c.moveTo(px + 8, sy); c.lineTo(px + pw - 8, sy); c.stroke();
      builtin.hits.slice(0, 5).forEach(function (h, i) {
        var hx = px + 12 + (h[0] % 300) / 300 * (pw - 30), hy = py + 44 + (h[1] / 9) * (ph - 60);
        var pu = 0.5 + 0.5 * Math.sin(t * 4 + i);
        c.fillStyle = "rgba(255,77,109," + (0.35 + 0.4 * pu).toFixed(2) + ")"; c.beginPath(); c.arc(hx, hy, 2.5 + h[2] * 0.6, 0, TAU); c.fill();
      });
      mono(c, "severity 0.68 (2D heuristic)", px + 11, py + ph - 12, 8.6, "#FF8A9C");
    }
    if (sc === "M6_Plagiarist") {
      c.save(); c.globalAlpha = 0.42 + 0.14 * Math.sin(t * 2.3);
      c.strokeStyle = "rgba(255,77,109,0.55)"; c.lineWidth = 1;
      for (var y = 0.12; y < 0.98; y += 0.06) {
        c.beginPath();
        for (var x = 0; x <= 1; x += 0.05) {
          var sx = box.x + box.w * (0.22 + x * 0.56) + Math.sin(x * 10 + t * 2) * 2;
          var syy = box.y + box.h * y + Math.cos(x * 14 + y * 30 + t * 3) * 2;
          c.lineTo(sx, syy);
        }
        c.stroke();
      }
      c.restore();
      c.save(); c.translate(box.x + box.w * 0.5, box.y + box.h * 0.42); c.rotate(-0.1);
      c.strokeStyle = "rgba(255,77,109,0.85)"; c.lineWidth = 1.6;
      rr(c, -86, -15, 172, 30, 5); c.fillStyle = "rgba(18,6,10,0.55)"; c.fill(); c.stroke();
      mono(c, "PLAGIARISM 96.4%", 0, 0, 11.5, "#FF8A9C", "center", 800);
      c.restore();
      mono(c, "0x8F3C…A91E  ⟷  rip 0x8F3C…A9E4", box.x + box.w * 0.5, box.y + box.h * 0.50, 9, "#FF9AAE", "center");
    }
    if (sc === "M7_SybilFarm") {
      var cxx = box.x + box.w * 0.5, cy = box.y + box.h * 0.55;
      for (var k = 0; k < 5; k++) {
        var ang = -Math.PI / 2 + k / 5 * TAU + 0.25;
        var gx = cxx + Math.cos(ang) * box.w * 0.34, gy = cy + Math.sin(ang) * box.w * 0.10 - box.h * 0.02;
        c.save(); c.globalAlpha = 0.28 + 0.07 * Math.sin(t * 2 + k);
        c.fillStyle = "rgba(150,160,185,0.45)"; c.fillRect(gx - box.w * 0.035, gy - box.h * 0.14, box.w * 0.07, box.h * 0.14);
        c.beginPath(); c.arc(gx, gy - box.h * 0.17, box.w * 0.032, 0, TAU); c.fill();
        c.restore();
        mono(c, "m" + (k + 1) + " · uid " + (k * 7 + 3), gx + box.w * 0.05, gy - box.h * 0.10, 8, "#B9C0CC");
      }
      drawSybilCard(c, g);
    }
    if (sc === "V5_LazyRandom") drawArenaHotspots(c, box);
  }
  function drawUpload(c, g) {
    var m = builtin.upload.video || builtin.upload.img;
    if (!m) return null;
    var mw = builtin.upload.video ? m.videoWidth : m.naturalWidth, mh = builtin.upload.video ? m.videoHeight : m.naturalHeight;
    if (!mw || !mh) return null;
    var h = g.H * 0.80, w = h * mw / mh;
    if (w > g.W * 0.62) { w = g.W * 0.62; h = w * mh / mw; }
    var x = g.cx - w / 2, y = g.floor - h - 6;
    c.save(); rr(c, x, y, w, h, 6); c.clip();
    c.fillStyle = "#05060A"; c.fillRect(x, y, w, h);
    try { c.drawImage(m, x, y, w, h); } catch (e) { }
    c.restore();
    c.strokeStyle = "rgba(148,163,184,0.35)"; c.lineWidth = 1; rr(c, x, y, w, h, 6); c.stroke();
    return { x: x, y: y, w: w, h: h };
  }

  /* ------------------------------------------------------------ scenario canvas attachment (2D mechanism stage) */
  function attachScenario(canvas, hiddenCanvas) {
    var withCtx = [canvas, hiddenCanvas].filter(function (c) { return c && c.getContext; })[0];
    if (!withCtx) return false;
    init(withCtx);
    builtin.canvas = withCtx;
    try {
      var probe = withCtx.getContext("2d", { willReadFrequently: true });
      if (!probe || typeof probe.getImageData !== "function") { builtin.ready = false; }
    } catch (e) { builtin.ready = false; }
    try { size(); } catch (e) { }
    return true;
  }

  /* ------------------------------------------------------------ loop */
  function size() {
    if (!builtin.canvas) return;
    var cv = builtin.canvas;
    var r = cv.parentElement.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    builtin.W = Math.max(200, r.width); builtin.H = Math.max(160, r.height);
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    }
    builtin.dpr = dpr;
    builtin.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function frame(now) {
    builtin.raf = requestAnimationFrame(frame);
    var dt = builtin.last ? Math.min(0.05, (now - builtin.last) / 1000) : 0.016; builtin.last = now;
    if (!builtin.paused) builtin.t += dt;
    if (!builtin.drag.on) { builtin.yaw += builtin.drag.vy * dt; builtin.drag.vy *= 0.94; }
    if (builtin.canvas && !builtin.canvas.isConnected) return;
    if (builtin.canvas && (builtin.canvas.offsetWidth < 2 || builtin.canvas.offsetHeight < 2 || builtin.canvas.hidden)) return;
    size();
    draw();
    if (builtin.onTick) builtin.onTick();
  }
  function init(canvas) {
    builtin.canvas = canvas;
    builtin.ctx = canvas.getContext("2d");
    loadAll();
    if (!builtin.raf) builtin.raf = requestAnimationFrame(frame);
    return true;
  }

  /* ------------------------------------------------------------ built-in interaction */
  function bindStage(canvas) {
    canvas.addEventListener("pointerdown", function (e) {
      if (builtin.sybilBtns) {
        var r = canvas.getBoundingClientRect();
        var x = e.clientX - r.left, y = e.clientY - r.top;
        for (var i = 0; i < builtin.sybilBtns.length; i++) {
          var b = builtin.sybilBtns[i];
          if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
            if (b.act === "reveal") { builtin.revealOpen = true; if (builtin.onEvent) builtin.onEvent("sybil-reveal"); }
            else { builtin.revealOpen = false; builtin.t = 0; if (builtin.onEvent) builtin.onEvent("sybil-reset"); }
            return;
          }
        }
      }
      builtin.drag.on = true; builtin.drag.x = e.clientX; builtin.drag.lx = e.clientX;
      canvas.classList.add("grabbing"); canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    });
    window.addEventListener("pointermove", function (e) {
      if (!builtin.drag.on) return;
      var dx = e.clientX - builtin.drag.x;
      builtin.drag.x = e.clientX;
      builtin.pitch = clamp(builtin.pitch + dx * 0.0016, -0.18, 0.42);
      builtin.drag.vy = dx * 0.06;
    });
    window.addEventListener("pointerup", function () {
      if (!builtin.drag.on) return;
      builtin.drag.on = false;
      canvas.classList.remove("grabbing");
    });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      builtin.zoom = clamp(builtin.zoom * (e.deltaY > 0 ? 0.94 : 1.06), 0.75, 1.6);
    }, { passive: false });
  }
  function resetBuiltin() {
    builtin.upload = { video: null, img: null, kind: "", name: "" };
    builtin.slotPass = null; builtin.slotFail = null;
    builtin.wire = true; builtin.caught = false; builtin.picked = ""; builtin.t = 0;
    return true;
  }
  function loadMedia(file, slot) {
    var url = URL.createObjectURL(file);
    var isVideo = /^video\//.test(file.type) || /\.(mp4|webm|gif)$/i.test(file.name);
    if (isVideo) {
      var v = document.createElement("video");
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.src = url;
      v.addEventListener("loadeddata", function () { v.play().catch(function () { }); });
      if (slot === "pass") builtin.slotPass = { v: v, name: file.name, url: url };
      else builtin.slotFail = { v: v, name: file.name, url: url };
    } else {
      var im = new Image(); im.src = url;
      if (slot === "pass") builtin.slotPass = { img: im, name: file.name, url: url };
      else builtin.slotFail = { img: im, name: file.name, url: url };
    }
    builtin.upload = {
      video: isVideo ? (slot === "pass" ? builtin.slotPass.v : builtin.slotFail.v) : null,
      img: isVideo ? null : (slot === "pass" ? builtin.slotPass.img : builtin.slotFail.img),
      kind: isVideo ? "video" : "image", name: file.name, fail: slot === "fail"
    };
    return true;
  }
  function clearStageUpload() { builtin.upload = { video: null, img: null, kind: "", name: "" }; return true; }


  /* ------------------------------------------------------------ main render */
  function draw() {
    var c = builtin.ctx, g = stageGeom();
    if (!c) return;
    var bg = c.createLinearGradient(0, 0, 0, g.H);
    bg.addColorStop(0, "#0B0C10"); bg.addColorStop(0.58, "#0E0F14"); bg.addColorStop(1, "#0A0B0F");
    c.fillStyle = bg; c.fillRect(0, 0, g.W, g.H);
    drawParticles(c, g);
    drawPlatform(c, g);
    var pose = motionPose();
    var box = null;
    if (builtin.upload.kind) box = drawUpload(c, g);
    else {
      var pid = currentPreviewId();
      var pim = PREVIEW_IMGS[pid];
      var wide = g.W >= 480;
      if (pim && pim.naturalWidth && pim.naturalHeight) {
        if (wide) {
          var ph = Math.min(g.H * 0.78, 330);
          var pw = ph * (pim.naturalWidth / pim.naturalHeight);
          var px = Math.max(24, g.cx - 210 - pw * 0.25);
          var py = (g.H - ph) / 2 + 8;
          c.drawImage(pim, px, py, pw, ph);
          var cw = Math.min(g.W - (px + pw) - 28, 360), ch = 148;
          var cx = px + pw + 18, cy = (g.H - ch) / 2;
          rr(c, cx, cy, cw, ch, 14);
          c.fillStyle = "rgba(14,18,28,0.88)"; c.fill();
          c.strokeStyle = "rgba(0,224,150,0.34)"; c.lineWidth = 1.2; c.stroke();
          var midx = cx + cw / 2;
          pill(c, "PHASE 1 · HEADLESS UNITY L2", midx - 98, cy + 28, "#00E096", "rgba(0,224,150,0.10)", 10);
          c.font = "800 16px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
          c.fillStyle = "#EDF2FA"; c.textAlign = "center"; c.textBaseline = "middle";
          c.fillText("无头 Unity 实时动作压测 · 暂未开放", midx, cy + 66);
          c.font = "500 11.5px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
          c.fillStyle = "#9AA8BE";
          c.fillText("公开预览立绘（商业 GLB 版权未托管）", midx, cy + 98);
          c.fillText("点「导入 .glb/.vrm」可实测本地 3D 模型", midx, cy + 120);
        } else {
          var mph = Math.min(g.H * 0.48, 195);
          var mpw = mph * (pim.naturalWidth / pim.naturalHeight);
          var mpx = g.cx - mpw / 2, mpy = Math.max(46, g.H * 0.14);
          c.drawImage(pim, mpx, mpy, mpw, mph);
          var mcw = Math.min(g.W - 24, 348), mch = 110;
          var mcx = (g.W - mcw) / 2, mcy = Math.min(g.H - mch - 14, mpy + mph + 8);
          rr(c, mcx, mcy, mcw, mch, 12);
          c.fillStyle = "rgba(14,18,28,0.90)"; c.fill();
          c.strokeStyle = "rgba(0,224,150,0.34)"; c.lineWidth = 1.1; c.stroke();
          pill(c, "PHASE 1 · HEADLESS UNITY L2", g.cx - 94, mcy + 22, "#00E096", "rgba(0,224,150,0.10)", 9.5);
          c.font = "800 14.5px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
          c.fillStyle = "#EDF2FA"; c.textAlign = "center"; c.textBaseline = "middle";
          c.fillText("无头 Unity 实时动作压测 · 暂未开放", g.cx, mcy + 52);
          c.font = "500 11px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
          c.fillStyle = "#9AA8BE";
          c.fillText("商业 GLB 版权未托管 · 底部可切换角色或导入本地 3D", g.cx, mcy + 82);
        }
      } else {
        var cw0 = Math.min(g.W - 36, 440), ch0 = 152;
        var cx0 = (g.W - cw0) / 2, cy0 = (g.H - ch0) / 2 - 6;
        rr(c, cx0, cy0, cw0, ch0, 14);
        c.fillStyle = "rgba(14,18,28,0.86)"; c.fill();
        c.strokeStyle = "rgba(0,224,150,0.34)"; c.lineWidth = 1.2; c.stroke();
        pill(c, "PHASE 1 · HEADLESS UNITY L2", g.cx - 98, cy0 + 28, "#00E096", "rgba(0,224,150,0.10)", 10);
        c.font = "800 18px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
        c.fillStyle = "#EDF2FA"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("无头 Unity 实时动作压测 · 暂未开放", g.cx, cy0 + 68);
        c.font = "500 12px \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif";
        c.fillStyle = "#9AA8BE";
        c.fillText("真实 3D 请切回「返回 3D」或拖入本地 .glb / .vrm", g.cx, cy0 + 102);
        c.fillText("右侧 M1–V5 按钮可实时查看 L0–L4 审计与 20 轮仿真", g.cx, cy0 + 124);
      }
    }
    stageFinish(c, g);
    if (box && !builtin.upload.kind && builtin.W > 320 && builtin.H > 220) {
      overlay(c, g, box);
    }
    if (box && builtin.upload.kind) {
      var pulse = 0.5 + 0.3 * Math.sin(builtin.t * 3);
      c.strokeStyle = builtin.upload.fail ? "rgba(255,77,109," + pulse + ")" : "rgba(94,214,170," + pulse + ")";
      c.lineWidth = 1.5; c.setLineDash([8, 5]); c.strokeRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8); c.setLineDash([]);
      var mm = builtin.upload;
      mono(c, (mm.fail ? "AUDIT FAILED" : "AUDIT PASS") + " · local asset (read-only)", box.x, box.y - 12, 11, mm.fail ? "#FF8A9C" : "#7BE3B8", "left", 800);
    }
  }
  function drawSybilCard(c, g) {
    var pw = 192, ph = 88, px = 10, py = 56;
    if (g.W < 520 || g.H < 300) return;
    la(c, px, py, pw, ph, "#F5B731");
    mono(c, "SYBIL FARM · CLUSTER", px + 10, py + 14, 9.2, "#E6C98A", "left", 800);
    mono(c, "m = 5 · Φ = 5^-1.5", px + 10, py + 28, 8.8, "#C8CFD9");
    var frac = builtin.revealOpen ? 1.0 : Math.min(1, 0.02 + 0.98 * (builtin.t / 18));
    rr(c, px + 10, py + 36, pw - 20, 7, 2); c.fillStyle = "rgba(255,255,255,0.06)"; c.fill();
    rr(c, px + 10, py + 36, (pw - 20) * frac, 7, 2); c.fillStyle = builtin.revealOpen ? "rgba(245,183,49,0.85)" : "rgba(148,163,184,0.55)"; c.fill();
    mono(c, builtin.revealOpen ? "REVEALED · reward 0.613 α/ep" : "commit-reveal … " + (frac * 100).toFixed(0) + "%", px + 10, py + 52, 8.2, "#A9B1BD");
    mono(c, "20-ep net −987.77 α · power 1.20%", px + pw - 10, py + 52, 8.2, "#FF8A9C", "right", 700);
    var bw = (pw - 26) / 2;
    rr(c, px + 8, py + 62, bw, 18, 4); c.fillStyle = "rgba(255,255,255,0.05)"; c.fill();
    mono(c, builtin.revealOpen ? "已揭示 ✓" : "▶ Reveal", px + 8 + bw / 2, py + 71, 8.6, builtin.revealOpen ? "#F5B731" : "#9FB2C8", "center", 700);
    rr(c, px + 8 + bw + 8, py + 62, bw, 18, 4); c.fillStyle = "rgba(255,255,255,0.04)"; c.fill();
    mono(c, "↺ Reset", px + 8 + bw + 8 + bw / 2, py + 71, 8.6, "#9AA3B0", "center", 700);
    builtin.sybilBtns = [{ x: px + 8, y: py + 62, w: bw, h: 18, act: "reveal" }, { x: px + 8 + bw + 8, y: py + 62, w: bw, h: 18, act: "reset" }];
  }
  function la(c, x, y, w, h, accent) {
    rr(c, x, y, w, h, 7); c.fillStyle = "rgba(16,17,22,0.84)"; c.fill();
    c.strokeStyle = "rgba(148,163,184,0.22)"; c.lineWidth = 1; c.stroke();
    c.fillStyle = accent; c.fillRect(x, y, 2, h);
  }
  function drawArenaHotspots(c, box) {
    var ax = Math.max(6, box.x - 22), ay = box.y + box.h * 0.30, aw = 16, ah = 16;
    c.save();
    c.strokeStyle = "rgba(94,214,170,0.85)"; c.setLineDash([3, 3]); c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(box.x, ay + 8); c.lineTo(ax + aw, ay + 8); c.stroke(); c.setLineDash([]);
    c.restore();
    rr(c, ax, ay, aw, ah, 3); c.fillStyle = "rgba(94,214,170,0.12)"; c.fill(); c.strokeStyle = "rgba(94,214,170,0.6)"; c.lineWidth = 1; c.stroke();
  }

  /* ==================================================================
     REAL 3D AVATAR STUDIO (Three.js r149, offline)
     - Avatars, themes and glb paths are read from ../showcase/models/avatar_audit.json at runtime.
     - Every metric shown is measured from the loaded GLB; manifest values are shown only as declarations.
     ================================================================== */
  var MANIFEST_URL = "../showcase/models/avatar_audit.json";
  var STAGE_IMAGES = ["tau_front.png", "tau_side.png", "tau_back.png", "tau_hq_hero_cut.png", "tau_hq_turnaround_cut.png"];
  var SCENARIO_ART = { M1_EliteCraft: "tau_front.png", M5_ClippingLazy: "tau_front.png", M6_Plagiarist: "tau_front.png", M7_SybilFarm: "tau_front.png", V5_LazyRandom: "tau_front.png" };
  var BUDGET = { mobileMin: 20000, mobileMax: 32000, vrcMobile: 32000, pcHigh: 380000, pcHighLabel: "PC 高端（VRChat ~380k）" };
  var looks = {
    obsidian: { key: "obsidian", label: "Obsidian 哑光" },
    xray: { key: "xray", label: "X-Ray 骨骼" },
    clay: { key: "clay", label: "Clay 白模" },
    alpha: { key: "alpha", label: "Alpha 透明" }
  };
  var studio = {
    canvas: null, renderer: null, scene: null, camera: null, controls: null,
    heroGroup: null, root: null, avatar: null, loadedId: null, source: "none", error: "", loading: false,
    helper: null, helperOn: false, springHelper: null, updateCuffs: null,
    pivotL: null, pivotR: null, upperL: null, upperR: null, lowerL: null, lowerR: null,
    restQuatL: null, restQuatR: null, restLowerQuatL: null, restLowerQuatR: null,
    setHandPose: null,
    baseMaterials: [], look: "obsidian", pose: "relaxed", turntable: false, spin: 0, sway: true,
    theme: { accent: "#C9B8FF", secondary: "#EED8B5", rim: "#FFB6C8" },
    morphNames: [], morphByMesh: null, morphFamilies: {}, morphTargetsTotal: 0,
    measurements: null, baseBox: null, raf: 0, last: 0, sizeW: 0, sizeH: 0, fitView: true,
    rimLight: null, kickLight: null, keyLight: null, fillLight: null,
    ring: null, ring2: null, ticks: null, halo: null, floor: null,
    onChange: null, onStatus: null, appliedMorph: null, enabled: true
  };
  var H_PREFIX = /^(?:(?:\d+\s*)?(?:J_)?(?:Bip01\s*)?(?:Armature[|:_ ]*)?|vrm1?[|:_ ]*)/i;
  var H_MAP = [
    ["leftupperarm", ["leftupperarm", "upperarml", "arml", "upleftarm", "leftarm", "upperarmleft", "larm"]],
    ["rightupperarm", ["rightupperarm", "upperarmr", "armr", "uprightarm", "rightarm", "upperarmright", "rarm"]],
    ["leftlowerarm", ["leftlowerarm", "lowerarml", "forearml", "lowerarmleft"]],
    ["rightlowerarm", ["rightlowerarm", "lowerarmr", "forearmr", "lowerarmright"]],
    ["lefthand", ["lefthand", "handl", "handleft"]],
    ["righthand", ["righthand", "handr", "handright"]],
    ["head", ["head"]], ["neck", ["neck"]], ["hips", ["hips", "pelvis"]], ["spine", ["spine"]], ["chest", ["chest", "upperchest"]]
  ];
  var MORPH_LOOKUP = {
    blink: ["blink", "eyeclose", "eyeblink", "eyesclose", "eyecloseboth", "blinkboth", "eyeclosed", "eyesclosed", "闭眼"],
    blinkleft: ["blinkleft", "blinkl", "eyeclosel", "winkl", "lefteyeclose"],
    blinkright: ["blinkright", "blinkr", "eyecloser", "winkr", "righteyeclose"],
    happy: ["happy", "smile", "joy", "fun", "笑", "愉快"],
    angry: ["angry", "anger", "怒"],
    sad: ["sad", "悲伤"],
    surprised: ["surprised", "surprise", "shock", "惊讶"],
    relaxed: ["relaxed", "relax"]
  };

  function getTHREE() { return window.THREE || null; }
  function setStatus(msg, kind) { if (studio.onStatus) studio.onStatus(msg || "", kind || "info"); }
  function notify(reason) { if (studio.onChange) studio.onChange(reason || "update"); }
  function hexToCss(hex, fallback) {
    if (typeof hex === "string") {
      var h = hex.trim();
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) return "#" + h.slice(1).toUpperCase();
    }
    return fallback;
  }
  function hexToLinear(hex) {
    var h = hexToCss(hex, "#000000").slice(1);
    var rgb = [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
    return rgb.map(function (v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  }
  function applyRGB(obj, rgb) { if (obj && obj.setRGB) obj.setRGB(rgb[0], rgb[1], rgb[2]); }
  function normKey(n) { return String(n || "").split("|").pop().replace(H_PREFIX, "").replace(/[\s_\-.:]/g, "").toLowerCase(); }
  function morphKey(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, ""); }
  function visibleFamily(n) { var s = String(n || ""); var b = s.replace(/__.*$/, ""); return b || s || "-"; }

  /* ---------------- manifest ---------------- */
  function normalizeAvatar(a, i) {
    a = a || {};
    var th = a.theme || {}, rm = a.radial_menu || {};
    var file = String(a.glb_file || "").replace(/^\.\.\//, "").replace(/^\//, "");
    if (file && !/^models\//.test(file) && !/^https?:/.test(file)) file = "models/" + file;
    var mapped = a.humanoid_mapped_count == null ? null : +a.humanoid_mapped_count;
    var missing = Array.isArray(a.humanoid_missing) ? a.humanoid_missing.length : 0;
    var name = a.name || a.title_zh || ("Avatar " + (i + 1));
    return {
      id: String(a.id || name).toLowerCase(), name: name, title_zh: a.title_zh || name, subtitle: a.subtitle || "",
      theme: { accent: hexToCss(th.accent, "#C9B8FF"), secondary: hexToCss(th.secondary, "#EED8B5"), rim: hexToCss(th.rim, "#FFB6C8") },
      glb_file: file, url: file ? "../showcase/" + file : "",
      height_m: +a.height_m || null, size_bytes: +a.size_bytes || null,
      bone_count: a.bone_count == null ? null : +a.bone_count,
      humanoid_mapped_count: mapped, humanoid_missing: missing,
      humanoid_ok: mapped == null ? null : missing === 0,
      blendshape_count: a.blendshape_count == null ? null : +a.blendshape_count,
      base_triangles: a.base_triangles == null ? null : +a.base_triangles,
      base_materials: a.base_materials == null ? null : +a.base_materials,
      skins: a.skins == null ? null : +a.skins,
      morph_target_count: a.morph_target_count == null ? null : +a.morph_target_count,
      mesh_count: a.mesh_count == null ? null : +a.mesh_count,
      radial_menu: {
        outfits: (rm.outfits || []).map(function (o) { return { id: o.id, label: o.label, prefix: o.prefix }; }),
        hairs: (rm.hairs || []).map(function (o) { return { id: o.id, label: o.label, prefix: o.prefix }; }),
        eyeCount: (rm.eyes || []).length
      }
    };
  }
  function normalizeManifest(m) {
    var list = m && Array.isArray(m.avatars) ? m.avatars : [];
    return { generated_at: (m && m.generated_at) || "", avatars: list.map(normalizeAvatar) };
  }
  function fetchManifest() {
    if (!window.fetch) return Promise.reject(new Error("fetch 不可用"));
    return fetch(MANIFEST_URL, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(normalizeManifest);
  }

  /* ---------------- dispose ---------------- */
  function disposeMaterial(m) {
    if (!m) return;
    ["map", "normalMap", "emissiveMap", "alphaMap", "aoMap", "roughnessMap", "metalnessMap", "lightMap", "specularMap", "bumpMap", "tangentSpaceNormalMap"].forEach(function (k) { if (m[k] && m[k].dispose) m[k].dispose(); });
    if (m.dispose) m.dispose();
  }
  function disposeTree(o) {
    if (!o) return;
    o.traverse(function (x) {
      if (x.geometry && x.geometry.dispose) x.geometry.dispose();
      if (x.material) (Array.isArray(x.material) ? x.material : [x.material]).forEach(disposeMaterial);
    });
  }

  /* ---------------- renderer / scene ---------------- */
  function studioInit(canvas) {
    var T = getTHREE();
    if (!T || !canvas) return false;
    studio.canvas = canvas;
    try {
      studio.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    } catch (e) { studio.error = (e && e.message) || String(e); return false; }
    var r = studio.renderer;
    if ("physicallyCorrectLights" in r) r.physicallyCorrectLights = true;
    if ("outputEncoding" in r) r.outputEncoding = T.sRGBEncoding;
    else if ("outputColorSpace" in r && T.SRGBColorSpace) r.outputColorSpace = T.SRGBColorSpace;
    if ("toneMapping" in r) { r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.02; }
    r.setClearColor(new T.Color(0x0B0C10), 0);
    studio.scene = new T.Scene();
    studio.scene.fog = new T.Fog(0x0D0F14, 3.6, 9.5);
    studio.camera = new T.PerspectiveCamera(30, 1, 0.02, 60);
    studio.camera.position.set(0, 0.98, 2.7);
    var OC = T.OrbitControls || window.THREE_OrbitControls;
    if (OC) {
      studio.controls = new OC(studio.camera, canvas);
      studio.controls.enableDamping = true; studio.controls.dampingFactor = 0.08;
      studio.controls.enablePan = false;
      studio.controls.minDistance = 0.6; studio.controls.maxDistance = 6;
      studio.controls.minPolarAngle = 0.30; studio.controls.maxPolarAngle = Math.PI * 0.56;
      studio.controls.target.set(0, 0.90, 0);
      studio.controls.addEventListener("start", function () { if (studio.root) studio.fitView = false; });
      studio.controls.update();
    }
    buildLights(); buildFloor();
    studio.heroGroup = new T.Group(); studio.heroGroup.name = "AvatarHero"; studio.scene.add(studio.heroGroup);
    setTheme({ accent: "#C9B8FF", secondary: "#EED8B5", rim: "#FFB6C8" });
    resize();
    if (!studio.raf) { studio.last = 0; studio.raf = requestAnimationFrame(tick); }
    return true;
  }
  function buildLights() {
    var T = getTHREE();
    studio.scene.add(new T.HemisphereLight(0xF1F4F9, 0x0B0C10, 0.62));
    studio.scene.add(new T.AmbientLight(0xE8EBF0, 0.18));
    var key = new T.DirectionalLight(0xFFF7EC, 2.5); key.position.set(-1.9, 3.0, 3.2); studio.scene.add(key); studio.keyLight = key;
    var fill = new T.DirectionalLight(0xDFE6F2, 0.85); fill.position.set(3.0, 1.4, 1.8); studio.scene.add(fill); studio.fillLight = fill;
    var under = new T.DirectionalLight(0xA8B2C2, 0.30); under.position.set(0.3, -1.2, 1.8); studio.scene.add(under);
    var rim = new T.DirectionalLight(0xFFB6C8, 2.2); rim.position.set(1.6, 2.2, -2.9); studio.scene.add(rim); studio.rimLight = rim;
    var kick = new T.DirectionalLight(0xEED8B5, 0.75); kick.position.set(-2.5, 1.0, -2.2); studio.scene.add(kick); studio.kickLight = kick;
  }
  function buildFloor() {
    var T = getTHREE();
    var floor = new T.Mesh(new T.CircleGeometry(2.8, 96), new T.MeshBasicMaterial({ color: 0x0C0D11, transparent: true, opacity: 0.94, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.0025; floor.renderOrder = -5; studio.scene.add(floor); studio.floor = floor;
    var rm = function (a) { return new T.MeshBasicMaterial({ color: 0x2A2E38, transparent: true, opacity: a, side: T.DoubleSide, depthWrite: false }); };
    var ring = new T.Mesh(new T.RingGeometry(0.405, 0.409, 128), rm(0.95)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.001; ring.renderOrder = -4; studio.scene.add(ring); studio.ring = ring;
    var ring2 = new T.Mesh(new T.RingGeometry(0.62, 0.6215, 128), rm(0.38)); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.0008; ring2.renderOrder = -4; studio.scene.add(ring2); studio.ring2 = ring2;
    var pts = [];
    for (var a = 0; a < 72; a++) {
      var ang = a / 72 * Math.PI * 2, big = a % 9 === 0, r0 = 0.66, r1 = big ? 0.702 : 0.678;
      pts.push(new T.Vector3(Math.cos(ang) * r0, 0.001, Math.sin(ang) * r0), new T.Vector3(Math.cos(ang) * r1, 0.001, Math.sin(ang) * r1));
    }
    var ticks = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x3A404C, transparent: true, opacity: 0.55 }));
    studio.scene.add(ticks); studio.ticks = ticks;
    var halo = new T.Mesh(new T.PlaneGeometry(2.4, 2.9), new T.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.08, depthWrite: false, blending: T.AdditiveBlending }));
    halo.position.set(0, 1.02, -1.35); halo.renderOrder = -6; studio.scene.add(halo); studio.halo = halo;
  }
  function setTheme(theme) {
    var T = getTHREE();
    if (!T) return;
    theme = theme || {};
    studio.theme = {
      accent: hexToCss(theme.accent, studio.theme.accent),
      secondary: hexToCss(theme.secondary, studio.theme.secondary),
      rim: hexToCss(theme.rim, studio.theme.rim)
    };
    var acc = hexToLinear(studio.theme.accent), sec = hexToLinear(studio.theme.secondary), rim = hexToLinear(studio.theme.rim);
    if (studio.rimLight) applyRGB(studio.rimLight.color, rim);
    if (studio.kickLight) applyRGB(studio.kickLight.color, sec);
    if (studio.ring) applyRGB(studio.ring.material.color, acc);
    if (studio.ring2) applyRGB(studio.ring2.material.color, acc);
    if (studio.halo) applyRGB(studio.halo.material.color, acc);
    if (studio.helper) applyRGB(studio.helper.material.color, sec);
    if (studio.canvas && studio.canvas.parentElement) {
      var pe = studio.canvas.parentElement;
      pe.style.setProperty("--av-accent", studio.theme.accent);
      pe.style.setProperty("--av-secondary", studio.theme.secondary);
      pe.style.setProperty("--av-rim", studio.theme.rim);
    }
  }

  function applyLook(look) {
    var T = getTHREE();
    if (!T) return;
    if (!looks[look]) look = "obsidian";
    studio.look = look;
    studio.helperOn = look === "xray";
    if (studio.helper) studio.helper.visible = studio.helperOn;
    var isXray = look === "xray" || look === "clay";
    var sx = look === "clay" ? 0.96 : 0.80;
    var tint = look === "clay" ? [0.86, 0.87, 0.90] : [1, 1, 1];
    var add = look === "clay" ? 0.07 : 0.10;
    studio.baseMaterials.forEach(function (b) {
      var m = b.mat;
      if (!m || typeof m.setValues !== "function") return;
      var r = b.color ? b.color.r : 1, g = b.color ? b.color.g : 1, bl = b.color ? b.color.b : 1;
      if (look === "xray") {
        m.transparent = true; m.opacity = 0.30; m.depthWrite = false; m.side = T.DoubleSide; m.alphaTest = 0;
        if (m.color) m.color.setRGB(0.62, 0.74, 0.94);
        if (m.emissive) { m.emissive.setRGB(0.02, 0.05, 0.09); m.emissiveMap = null; if (m.emissiveIntensity != null) m.emissiveIntensity = 1; }
      } else {
        m.transparent = !!b.transparent;
        m.opacity = look === "clay" ? 1 : b.opacity;
        m.depthWrite = look === "clay" ? true : b.depthWrite;
        m.side = look === "clay" ? T.FrontSide : b.side;
        m.alphaTest = look === "clay" ? 0 : b.alphaTest;
        if (m.color) m.color.setRGB(r * sx + tint[0] * add, g * sx + tint[1] * add, bl * sx + tint[2] * add);
        if (m.emissive) { m.emissive.copy(b.emissive || new T.Color(0, 0, 0)); m.emissiveMap = b.emissiveMap || null; if (m.emissiveIntensity != null) m.emissiveIntensity = b.emissiveIntensity == null ? 1 : b.emissiveIntensity; }
      }
      m.needsUpdate = true;
    });
    if (studio.floor) studio.floor.visible = look !== "xray";
    if (studio.halo) studio.halo.material.opacity = look === "alpha" ? 0.30 : 0.12;
    notify("look");
  }
  function captureMaterials() {
    studio.baseMaterials = [];
    if (!studio.root) return;
    studio.root.traverse(function (x) {
      if (!x.isMesh && !x.isSkinnedMesh) return;
      (Array.isArray(x.material) ? x.material : [x.material]).forEach(function (m) {
        if (!m || m.userData.__captured) return;
        m.userData.__captured = true;
        studio.baseMaterials.push({
          mat: m, color: m.color ? m.color.clone() : null, emissive: m.emissive ? m.emissive.clone() : null,
          emissiveMap: m.emissiveMap || null, emissiveIntensity: m.emissiveIntensity,
          opacity: m.opacity == null ? 1 : m.opacity, transparent: !!m.transparent,
          depthWrite: m.depthWrite != null ? !!m.depthWrite : true, side: m.side, alphaTest: m.alphaTest || 0
        });
      });
    });
  }
  function sanitizeMaterials(root) {
    var stats = { meshes: 0, skinned: 0, tris: 0, verts: 0, materials: [], families: {}, bones: 0, morphMeshes: 0, morphTargets: 0, groups: 0 };
    var list = [];
    root.traverse(function (x) {
      if (x.isMesh || x.isSkinnedMesh) {
        stats.meshes++;
        if (x.isSkinnedMesh) stats.skinned++;
        x.castShadow = false; x.receiveShadow = false;
        var fam = visibleFamily(x.name); stats.families[fam] = (stats.families[fam] || 0) + 1;
        var g = x.geometry;
        if (g) {
          var cnt = g.index && g.index.count != null ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0);
          stats.tris += Math.floor(cnt / 3);
          if (g.attributes && g.attributes.position) stats.verts += g.attributes.position.count;
          if (x.morphTargetInfluences && x.morphTargetInfluences.length) {
            stats.morphMeshes++;
            stats.morphTargets += x.morphTargetInfluences.length;
            if (x.morphTargetDictionary) Object.keys(x.morphTargetDictionary).forEach(function (k) { if (!morphDict[k]) { morphDict[k] = 1; studio.morphNames.push(k); } });
          }
        }
        (Array.isArray(x.material) ? x.material : [x.material]).forEach(function (m) { if (m && list.indexOf(m) < 0) list.push(m); });
      }
      if (x.isBone) stats.bones++;
    });
    list.forEach(function (m) {
      if (m.transparent || (m.alphaTest || 0) > 0) { studio.alphaMaterials = (studio.alphaMaterials || 0) + 1; }
      if (m.userData.animaPreserveMaterial === true) {
        if (m.map) {
          m.map.anisotropy = Math.min(8, studio.renderer.capabilities.getMaxAnisotropy()) || 1;
          m.map.needsUpdate = true;
        }
        return;
      }
      if (m.transparent) { m.alphaTest = Math.max(m.alphaTest || 0, 0.25); m.transparent = m.opacity < 0.99; m.depthWrite = m.opacity >= 0.99; }
      if (m.side !== 2 && (m.transparent || (m.alphaTest || 0) > 0)) m.side = 2;
      if (m.vertexColors) m.vertexColors = false;
      m.needsUpdate = true;
    });
    stats.materials = list;
    stats.materialCount = list.length;
    return stats;
  }
  var morphDict = {};

  /* ---------------- morph catalogue ---------------- */
  var morphByMesh = {};
  function indexMorphTargets(root) {
    morphByMesh = {}; studio.morphFamilies = {};
    var names = [];
    root.traverse(function (x) {
      if (!x.morphTargetDictionary || !x.morphTargetInfluences) return;
      Object.keys(x.morphTargetDictionary).forEach(function (name) {
        var idx = x.morphTargetDictionary[name];
        if (!morphByMesh[name]) { morphByMesh[name] = []; names.push(name); }
        morphByMesh[name].push({ mesh: x, index: idx });
      });
    });
    names.sort(function (a, b) { return a.toLowerCase().localeCompare(b.toLowerCase()); });
    studio.morphNames = names;
    names.forEach(function (n) {
      var c = morphKey(n);
      var fam = /blink|close|eye|wink|lid/.test(c) ? "eye" : (/vis|sil|mouth|jaw|brow|smile|happy|sad|angry|fun|joy|surprise|relax|aa|oh|ou|ih|th|nn|dd|kk|ff|ch|ss|rr|pp|cheek|nose|tongue/.test(c) ? "face" : "extra");
      studio.morphFamilies[fam] = (studio.morphFamilies[fam] || 0) + 1;
    });
    return names.length;
  }
  function lookupMorph(kind) {
    var tokens = MORPH_LOOKUP[kind] || [kind];
    var names = studio.morphNames || [];
    var norm = {};
    names.forEach(function (n) { norm[morphKey(n)] = n; });
    for (var i = 0; i < tokens.length; i++) if (norm[tokens[i]]) return norm[tokens[i]];
    for (var j = 0; j < tokens.length; j++) {
      var t = tokens[j];
      for (var k = 0; k < names.length; k++) if (morphKey(names[k]).indexOf(t) >= 0) return names[k];
    }
    return null;
  }
  function applyMorphMap(map) {
    map = map || {};
    var vals = map.values || {};
    var prepared = {};
    Object.keys(vals).forEach(function (name) { if (name) prepared[name] = +vals[name] || 0; });
    Object.keys(map.mentions || {}).forEach(function (name) { if (name && prepared[name] == null) prepared[name] = 0; });
    Object.keys(morphByMesh).forEach(function (name) {
      var v = Object.prototype.hasOwnProperty.call(prepared, name) ? prepared[name] : 0;
      morphByMesh[name].forEach(function (t) { if (t.mesh.morphTargetInfluences) t.mesh.morphTargetInfluences[t.index] = v; });
    });
    return true;
  }
  function setMorph(name, value) {
    studio.appliedMorph = { name: name, value: +value || 0 };
    var m = {}; if (name) m[name] = +value || 0;
    return applyMorphMap({ values: m });
  }

  /* ---------------- humanoid arm pivots (T-pose ↔ relaxed) ---------------- */
  function findBone(target) {
    if (!studio.root) return null;
    var want = normKey(target);
    if (!want) return null;
    var best = null;
    studio.root.traverse(function (x) {
      if (best || !x.isBone) return;
      var k = normKey(x.name);
      if (k === want || k.endsWith(want)) best = x;
    });
    return best;
  }
  function pickBone(key) {
    var aliases = [];
    H_MAP.forEach(function (e) { if (e[0] === key) aliases = e[1]; });
    for (var i = 0; i < aliases.length; i++) { var b = findBone(aliases[i]); if (b) return b; }
    return null;
  }
  function nearestChildBone(b) {
    if (!b || !b.children) return null;
    var d = Infinity, best = null;
    b.children.forEach(function (c) { if (c.isBone && c.position.length() < d) { d = c.position.length(); best = c; } });
    return best;
  }
  function buildArmPivots() {
    var T = getTHREE();
    studio.upperL = studio.upperR = studio.lowerL = studio.lowerR = null;
    if (!studio.root) return false;
    var L = pickBone("leftupperarm"), R = pickBone("rightupperarm");
    if (!L || !R) return false;
    studio.upperL = L; studio.upperR = R;
    studio.lowerL = pickBone("leftlowerarm"); studio.lowerR = pickBone("rightlowerarm");
    studio.restQuatL = L.quaternion.clone(); studio.restQuatR = R.quaternion.clone();
    studio.restLowerQuatL = studio.lowerL ? studio.lowerL.quaternion.clone() : null;
    studio.restLowerQuatR = studio.lowerR ? studio.lowerR.quaternion.clone() : null;
    return true;
  }
  function aimArmSegment(bone, child, dropDegrees) {
    var three = getTHREE();
    if (!bone || !child) return false;
    studio.root.updateMatrixWorld(true);
    var startPosition = bone.getWorldPosition(new three.Vector3());
    var endPosition = child.getWorldPosition(new three.Vector3());
    var currentDirection = endPosition.sub(startPosition).normalize();
    if (currentDirection.lengthSq() < 1e-8) return false;
    var rootRotation = studio.root.getWorldQuaternion(new three.Quaternion());
    var localDirection = currentDirection.clone().applyQuaternion(rootRotation.clone().invert());
    var sideSign = Math.sign(localDirection.x);
    if (!sideSign) return false;
    var dropRadians = dropDegrees * Math.PI / 180;
    var desiredDirection = new three.Vector3(sideSign * Math.cos(dropRadians), -Math.sin(dropRadians), 0)
      .normalize().applyQuaternion(rootRotation).normalize();
    var swing = new three.Quaternion().setFromUnitVectors(currentDirection, desiredDirection);
    var desiredWorldRotation = swing.multiply(bone.getWorldQuaternion(new three.Quaternion()));
    var parentWorldRotation = bone.parent
      ? bone.parent.getWorldQuaternion(new three.Quaternion()).invert()
      : new three.Quaternion();
    bone.quaternion.copy(parentWorldRotation.multiply(desiredWorldRotation));
    studio.root.updateMatrixWorld(true);
    return true;
  }
  function rotateArms(upperDrop, forearmDrop) {
    var handL = pickBone("lefthand") || nearestChildBone(studio.lowerL);
    var handR = pickBone("righthand") || nearestChildBone(studio.lowerR);
    var left = aimArmSegment(studio.upperL, studio.lowerL || handL, upperDrop);
    var right = aimArmSegment(studio.upperR, studio.lowerR || handR, upperDrop);
    if (studio.lowerL && handL) left = aimArmSegment(studio.lowerL, handL, forearmDrop) && left;
    if (studio.lowerR && handR) right = aimArmSegment(studio.lowerR, handR, forearmDrop) && right;
    return left && right;
  }
  function restoreArms() {
    if (!studio.upperL || !studio.upperR) return false;
    studio.upperL.quaternion.copy(studio.restQuatL);
    studio.upperR.quaternion.copy(studio.restQuatR);
    if (studio.lowerL && studio.restLowerQuatL) studio.lowerL.quaternion.copy(studio.restLowerQuatL);
    if (studio.lowerR && studio.restLowerQuatR) studio.lowerR.quaternion.copy(studio.restLowerQuatR);
    studio.root.updateMatrixWorld(true);
    return true;
  }
  function setPose(pose) {
    studio.pose = pose === "tpose" ? "tpose" : "relaxed";
    var relaxed = studio.pose === "relaxed";
    var relaxedBind = studio.root && studio.root.userData.animaRelaxedBindPose === true;
    var ok = restoreArms();
    if (ok && relaxed !== relaxedBind) {
      ok = relaxed ? rotateArms(46.8, 43.1) : rotateArms(0, 0);
    }
    if (studio.setHandPose) studio.setHandPose(relaxed ? 1 : 0);
    notify("pose");
    return { pose: studio.pose, arms: ok };
  }

  /* ---------------- measurement ---------------- */
  function measure(gltf, info) {
    var T = getTHREE();
    morphDict = {};
    var root = gltf.scene || (gltf.scenes && gltf.scenes[0]) || gltf;
    root.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(root);
    var rawH = Math.max(0.0001, box.max.y - box.min.y);
    var scale = (info && info.height_m && info.height_m > 0.5) ? info.height_m / rawH : 1.62 / rawH;
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
    box = new T.Box3().setFromObject(root);
    var ctr = box.getCenter(new T.Vector3());
    root.position.set(root.position.x - ctr.x, root.position.y - box.min.y, root.position.z - ctr.z);
    root.updateMatrixWorld(true);
    box = new T.Box3().setFromObject(root);
    var s = sanitizeMaterials(root);
    var bones = 0, skinJoints = 0, skinnedCount = 0;
    root.traverse(function (x) {
      if (x.isSkinnedMesh && x.skeleton && x.skeleton.bones) { skinJoints = Math.max(skinJoints, x.skeleton.bones.length); skinnedCount++; }
      if (x.isBone) bones++;
    });
    indexMorphTargets(root);
    var h = Math.max(0.0001, box.max.y - box.min.y);
    studio.measurements = {
      scale: scale, rawHeight: rawH, height: h, tris: s.tris, verts: s.verts, meshes: s.meshes, skinnedMeshes: skinnedCount,
      materials: s.materialCount, families: s.families, bones: bones, skinJoints: skinJoints,
      morphMeshes: s.morphMeshes, morphCount: s.morphTargets, morphUnique: studio.morphNames.length,
      animations: gltf.animations ? gltf.animations.length : 0, bonesFromManifest: info && info.bone_count != null ? info.bone_count : null
    };
    return studio.measurements;
  }
  function frameCamera() {
    var T = getTHREE();
    if (!studio.root || !studio.camera) return;
    var box = poseFitBox(studio.root, T);
    if (!box || box.isEmpty()) box = new T.Box3().setFromObject(studio.root);
    studio.baseBox = { min: box.min.clone(), max: box.max.clone() };
    frameBounds(box);
  }
  function reframeCamera() {
    if (!studio.root || !studio.camera) return;
    if (!studio.baseBox) { frameCamera(); return; }
    var T = getTHREE();
    frameBounds(new T.Box3(studio.baseBox.min.clone(), studio.baseBox.max.clone()));
  }
  function frameBounds(box) {
    var T = getTHREE();
    var ctr = box.getCenter(new T.Vector3());
    var vf = Math.tan(studio.camera.fov * Math.PI / 360);
    var size = box.getSize(new T.Vector3());
    var fill = 0.86;
    var tanY = vf, tanX = vf * Math.max(0.2, studio.camera.aspect);
    var radius = 0.5 * Math.sqrt(size.x * size.x + size.y * size.y + size.z * size.z);
    var halfH = radius / Math.min(tanY * fill, tanX * fill);
    var dist = halfH + size.z * 0.5;
    dist = Math.max(0.55, Math.min(6, dist));
    var tgt = new T.Vector3(ctr.x, ctr.y, ctr.z);
    if (studio.controls) {
      studio.controls.minDistance = Math.max(0.3, dist * 0.5);
      studio.controls.maxDistance = Math.max(2.0, dist * 2.5);
      studio.controls.target.copy(tgt);
      studio.camera.position.set(ctr.x, ctr.y, dist);
      studio.controls.update();
    } else { studio.camera.position.set(0, tgt.y, dist); studio.camera.lookAt(tgt); }
  }
  function poseFitBox(root, T) {
    var box = new T.Box3(), point = new T.Vector3(), excluded = 0, included = 0;
    root.updateMatrixWorld(true);
    root.traverseVisible(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.geometry) { excluded++; return; }
      var position = o.geometry.attributes && o.geometry.attributes.position;
      var skin = o.isSkinnedMesh && o.geometry.attributes.skinIndex && o.geometry.attributes.skinWeight;
      if (!position) { excluded++; return; }
      if (skin && typeof o.getVertexPosition === "function") {
        for (var i = 0; i < position.count; i++) {
          o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld);
          if (isFinite(point.x) && isFinite(point.y) && isFinite(point.z)) box.expandByPoint(point);
        }
      } else {
        box.union(new T.Box3().setFromObject(o));
      }
      included++;
    });
    studio.fitBounds = { included: included, excluded: excluded };
    return box;
  }
  function markFitView(ok) { studio.fitView = !!ok; }
  function refreshAfterPose() {
    if (!studio.root) return;
    studio.root.updateMatrixWorld(true);
    var T = getTHREE();
    var box = new T.Box3().setFromObject(studio.root);
    if (studio.measurements) studio.measurements.height = Math.max(0.0001, box.max.y - box.min.y);
  }
  function buildHelper() {
    var T = getTHREE();
    if (studio.helper) { studio.scene.remove(studio.helper); studio.helper.geometry && studio.helper.geometry.dispose(); studio.helper = null; }
    if (!studio.root) return;
    studio.helper = new T.SkeletonHelper(studio.root);
    studio.helper.material.depthTest = false; studio.helper.material.transparent = true;
    studio.helper.material.opacity = 0.95; studio.helper.material.blending = T.AdditiveBlending;
    studio.helper.material.color.setRGB.apply(studio.helper.material.color, hexToLinear(studio.theme.secondary));
    studio.helper.renderOrder = 4; studio.helper.frustumCulled = false;
    studio.helper.visible = studio.helperOn;
    studio.scene.add(studio.helper);
  }
  function detachStudioNode(node) {
    if (!node) return;
    if (node.parent) node.parent.remove(node);
    disposeTree(node);
  }
  function clearAvatar() {
    studio.updateCuffs = null;
    studio.setHandPose = null;
    if (studio.helper) {
      if (studio.helper.parent) studio.helper.parent.remove(studio.helper);
      studio.helper.geometry && studio.helper.geometry.dispose && studio.helper.geometry.dispose();
      studio.helper.material && studio.helper.material.dispose && studio.helper.material.dispose();
      studio.helper = null;
    }
    if (studio.root) detachStudioNode(studio.root);
    studio.root = null;
    if (studio.heroGroup) {
      var strays = studio.heroGroup.children.slice();
      strays.forEach(function (c) { if (c !== studio.root) detachStudioNode(c); });
      studio.heroGroup.rotation.set(0, 0, 0); studio.heroGroup.position.set(0, 0, 0); studio.heroGroup.scale.setScalar(1);
      if (studio.heroGroup.parent !== studio.scene) { if (studio.heroGroup.parent) studio.heroGroup.parent.remove(studio.heroGroup); studio.scene.add(studio.heroGroup); }
    }
    if (studio.scene) {
      studio.scene.children.slice().forEach(function (c) { if (c.name === "ArmPivot" || c.name === "ArmPivotL" || c.name === "ArmPivotR" || c.name === "ArmHolderL" || c.name === "ArmHolderR") detachStudioNode(c); });
    }
    studio.upperL = studio.upperR = studio.lowerL = studio.lowerR = null;
    studio.restQuatL = studio.restQuatR = null;
    studio.restLowerQuatL = studio.restLowerQuatR = null;
    studio.baseMaterials = [];
    studio.morphNames = []; morphByMesh = {};
  }
  function bindAvatar(gltf, info, source) {
    var T = getTHREE();
    clearAvatar();
    studio.root = gltf.scene || (gltf.scenes && gltf.scenes[0]) || gltf;
    studio.heroGroup.add(studio.root);
    studio.heroGroup.updateMatrixWorld(true);
    studio.avatar = info || null; studio.loadedId = info ? info.id : "local"; studio.source = source || "manifest";
    studio.appliedMorph = null;
    if (info && info.theme) setTheme(info.theme);
    var m = measure(gltf, info);
    studio.armRig = buildArmPivots();
    if (studio.loadedId === "eku" && window.createEkuHandPose) {
      studio.setHandPose = window.createEkuHandPose(studio.root, T);
    }
    studio.helperOn = false;
    buildHelper();
    captureMaterials();
    studio.look = "obsidian";
    applyLook(studio.look);
    var poseRes = setPose(studio.pose);
    refreshAfterPose();
    if (studio.loadedId === "chocolat" && window.createChocolatCuffMotion) {
      studio.updateCuffs = window.createChocolatCuffMotion(studio.root, T);
    }
    studio.heroGroup.rotation.y = 0; studio.spin = 0;
    resize();
    frameCamera();
    markFitView(true);
    notify("loaded");
    return { measurements: m, theme: studio.theme, id: studio.loadedId, armRig: studio.armRig, pose: poseRes };
  }
  function parseBuffer(buf, info, source) {
    var T = getTHREE();
    var Loader = T.GLTFLoader || window.THREE_GLTFLoader;
    if (!Loader) return Promise.reject(new Error("GLTFLoader 未加载"));
    return new Promise(function (res, rej) {
      try {
        new Loader().parse(buf, "", function (gltf) {
          try { res(bindAvatar(gltf, info, source)); } catch (e) { rej(e); }
        }, function (err) { rej(err || new Error("GLTF 解析失败")); });
      } catch (e) { rej(e); }
    });
  }
  function loadAvatar(info) {
    var url = typeof info === "string" ? info : (info && (info.url || info.glb_url || ""));
    if (!url) return Promise.reject(new Error("avatar_audit.json 未提供 glb_file"));
    if (!studio.renderer && !studioInit(studio.canvas)) return Promise.reject(new Error("WebGL 不可用"));
    studio.loading = true; setStatus("载入 " + ((info && (info.title_zh || info.name)) || url) + " …", "info"); notify("loading");
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " · " + url);
      return r.arrayBuffer();
    }).then(function (buf) {
      if (buf.byteLength < 64) throw new Error("空文件 · " + url);
      return parseBuffer(buf, typeof info === "object" ? info : null, "manifest");
    }).then(function (res) {
      studio.loading = false; setStatus("已载入 " + ((info && info.name) || url) + " · " + (res.measurements.tris / 1000).toFixed(1) + "k tris · " + res.measurements.morphUnique + " morphs", "ok");
      return res;
    }).catch(function (e) {
      studio.loading = false; setStatus("载入失败：" + ((e && e.message) || e), "err"); notify("error");
      throw e;
    });
  }
  function loadFile(file) {
    if (!studio.renderer && !studioInit(studio.canvas)) return Promise.reject(new Error("WebGL 不可用"));
    var name = (file && file.name) || "local.glb";
    var isVrm = /\.vrm$/i.test(name);
    studio.loading = true; setStatus("只读解析 " + name + " …", "info"); notify("loading");
    return new Promise(function (res, rej) {
      var rd = new FileReader();
      rd.onerror = function () { rej(new Error("读取失败")); };
      rd.onload = function () {
        var info = { id: "local", name: isVrm ? "VRM（本地）" : "GLB（本地）", title_zh: name + (isVrm ? " · VRM 内存只读" : " · 本地 GLB"), subtitle: "浏览器内存只读，不上传", theme: studio.theme, height_m: null, url: "" };
        parseBuffer(rd.result, info, isVrm ? "local-vrm" : "local").then(function (r) {
          studio.loading = false; setStatus("已载入本地 " + name + " · bones " + r.measurements.bones + " · morphs " + r.measurements.morphUnique, "ok"); res(r);
        }).catch(function (e) { studio.loading = false; setStatus("解析失败：" + ((e && e.message) || e), "err"); notify("error"); rej(e); });
      };
      rd.readAsArrayBuffer(file);
    });
  }
  function unload() {
    studio.setHandPose = null;
    if (studio.root) { studio.heroGroup.remove(studio.root); disposeTree(studio.root); studio.root = null; }
    studio.avatar = null; studio.loadedId = null; studio.source = "none"; studio.measurements = null;
    studio.morphNames = []; morphByMesh = {};
    if (studio.helper) { studio.scene.remove(studio.helper); studio.helper = null; }
    notify("unloaded");
  }

  /* ---------------- loop / sizing ---------------- */
  function resize() {
    if (!studio.renderer || !studio.canvas) return;
    var r = studio.canvas.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) { studio.sizeW = 0; studio.sizeH = 0; return; }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(r.width), h = Math.round(r.height);
    studio.sizeW = w; studio.sizeH = h;
    studio.renderer.setPixelRatio(dpr);
    studio.renderer.setSize(w, h, true);
    studio.camera.aspect = w / Math.max(1, h);
    studio.camera.updateProjectionMatrix();
    if (studio.fitView && studio.root) reframeCamera();
  }
  function tick(now) {
    studio.raf = requestAnimationFrame(tick);
    if (!studio.renderer) return;
    if (studio.canvas) {
      var r = studio.canvas.getBoundingClientRect();
      if (Math.abs(r.width - studio.sizeW) > 1 || Math.abs(r.height - studio.sizeH) > 1) resize();
      if (r.width <= 1 || r.height <= 1 || studio.canvas.offsetParent === null) return;
    }
    var dt = studio.last ? Math.min(0.06, (now - studio.last) / 1000) : 0.016; studio.last = now;
    var t = now / 1000;
    if (studio.root && studio.heroGroup) {
      var target = studio.turntable ? (t * 0.55) : studio.spin;
      var cur = studio.heroGroup.rotation.y;
      var d = target - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      studio.heroGroup.rotation.y = cur + d * Math.min(1, dt * 10);
    }
    if (studio.updateCuffs) studio.updateCuffs(dt);
    if (studio.helper) studio.helper.visible = studio.helperOn;
    if (studio.controls) studio.controls.update();
    studio.renderer.render(studio.scene, studio.camera);
  }

  /* ---------------- summary ---------------- */
  function summary() {
    var m = studio.measurements, a = studio.avatar;
    var out = {
      ready: !!studio.root && !!m, loading: studio.loading, error: studio.error, source: studio.source, id: studio.loadedId,
      look: studio.look, pose: studio.pose, helperOn: studio.helperOn, turntable: studio.turntable, armRig: !!studio.armRig,
      theme: studio.theme, lookLabel: (looks[studio.look] || {}).label || studio.look,
      morph: { total: studio.morphNames.length, families: studio.morphFamilies, allNames: studio.morphNames, names: studio.morphNames.slice(0, 500), blink: lookupMorph("blink"), blinkLeft: lookupMorph("blinkleft"), blinkRight: lookupMorph("blinkright"), happy: lookupMorph("happy"), applied: studio.appliedMorph },
      budget: BUDGET
    };
    if (m) out.m = { tris: m.tris, verts: m.verts, meshes: m.meshes, skinnedMeshes: m.skinnedMeshes, materials: m.materials, families: m.families, bones: m.bones, skinJoints: m.skinJoints, morphMeshes: m.morphMeshes, morphCount: m.morphCount, morphUnique: m.morphUnique, animations: m.animations, height: m.height, rawHeight: m.rawHeight, bonesFromManifest: m.bonesFromManifest };
    if (a) out.a = { id: a.id, name: a.name, title_zh: a.title_zh, subtitle: a.subtitle, glb_file: a.glb_file, url: a.url, theme: a.theme, height_m: a.height_m, bone_count: a.bone_count, humanoid_mapped_count: a.humanoid_mapped_count, humanoid_missing: a.humanoid_missing, humanoid_ok: a.humanoid_ok, blendshape_count: a.blendshape_count, base_triangles: a.base_triangles, base_materials: a.base_materials, skins: a.skins, morph_target_count: a.morph_target_count, mesh_count: a.mesh_count, size_bytes: a.size_bytes, radial_menu: a.radial_menu };
    return out;
  }
  function setLook(look) { applyLook(look); return studio.look; }
  function setHelper(on) {
    if (on && studio.look !== "xray") applyLook("xray");
    if (!on && studio.look === "xray") { applyLook("obsidian"); }
    studio.helperOn = !!on; if (studio.helper) studio.helper.visible = studio.helperOn;
    notify("helper");
    return studio.helperOn;
  }
  function setTurntable(on) { studio.turntable = !!on; return studio.turntable; }
  function spinTo(deg) { studio.turntable = false; studio.spin = (deg || 0) * Math.PI / 180; return true; }
  function fit() { if (!studio.root) return false; resize(); frameCamera(); markFitView(true); return true; }

  /* ------------------------------------------------------------ honeypot arena helpers */
  function honeypotPick(side) {
    if (side === "B") { builtin.caught = true; builtin.tallies.B++; }
    else { builtin.caught = false; builtin.tallies.A++; }
    return { caught: builtin.caught, tallies: builtin.tallies };
  }
  function honeypotReset() { builtin.caught = false; builtin.picked = ""; }
  function setScenario(sc) {
    builtin.scenario = sc; builtin.caught = false; builtin.picked = ""; builtin.revealOpen = sc === "M7_SybilFarm";
    if (sc !== "M7_SybilFarm") builtin.sybilBtns = null;
    return true;
  }
  function setMotion(m) { builtin.motion = m; builtin.t = 0; return true; }
  function setPaused(p) { builtin.paused = !!p; return !!builtin.paused; }

  window.AnimaRig = {
    init: init, draw: draw, size: size, bindStage: bindStage, attachScenario: attachScenario,
    setScenario: setScenario, setMotion: setMotion, setPaused: setPaused,
    setWire: function (w) { builtin.wire = !!w; }, setSprings: function (s) { builtin.springs = !!s; },
    setZoom: function (z) { builtin.zoom = clamp(z, 0.75, 1.6); }, zoomBy: function (k) { builtin.zoom = clamp(builtin.zoom * k, 0.75, 1.6); },
    previewView: function (v) { builtin.previewView = v; },
    loadMedia: loadMedia, resetBuiltin: resetBuiltin, clearStageUpload: clearStageUpload,
    honeypotPick: honeypotPick, honeypotReset: honeypotReset,
    getState: function () { return { scenario: builtin.scenario, motion: builtin.motion, paused: builtin.paused, wire: builtin.wire, caught: builtin.caught, tallies: builtin.tallies }; },
    onEvent: function (fn) { builtin.onEvent = fn; }, onTick: function (fn) { builtin.onTick = fn; },
    avatar: {
      init: studioInit, resize: resize, fetchManifest: fetchManifest, load: loadAvatar, loadFile: loadFile, unload: unload,
      setLook: setLook, setHelper: setHelper, setPose: setPose, setTurntable: setTurntable, spinTo: spinTo, fit: fit,
      setMorph: setMorph, applyMorphMap: applyMorphMap, lookupMorph: lookupMorph, summary: summary,
      setTheme: setTheme, looks: looks, budget: BUDGET, canvas: function () { return studio.canvas; },
      onChange: function (fn) { studio.onChange = fn; }, onStatus: function (fn) { studio.onStatus = fn; },
      raw: studio
    },
    /* legacy shim so older wiring keeps working (no virtual bone counts) */
    local: {
      init: studioInit,
      load: loadFile,
      dispose: unload,
      resize: resize,
      setHelper: setHelper,
      setWire: function () { },
      start: function (canvas) { return studioInit(canvas); },
      stop: unload,
      stats: function () { return studio.measurements; }
    },
    state: builtin,
    studio: studio
  };
})();
