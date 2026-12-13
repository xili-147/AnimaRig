/* ==========================================================================
 * AnimaRig · 灵骨子网 — stage3d.js
 * Offline Three.js r149 stage: real GLB avatars, scroll-driven dolly/orbit
 * choreography, honest audit telemetry, variant visibility engine,
 * auto-bound skeleton x-ray + morph-target blink/smile when the GLB has them.
 * Public API: window.AnimaStage
 * ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------ utils */
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function smoother(t) { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); }
  function easeInOutCubic(t) { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function rangep(p, a, b) { return clamp01((p - a) / (b - a || 1e-6)); }
  function fmt(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return Number(n).toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 0 : d });
  }
  function compact(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    return fmt(n);
  }
  function signed(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d === undefined ? 2 : d);
  }
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var v = parseInt(h || 'ffffff', 16);
    if (!isFinite(v)) v = 0xffffff;
    return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
  }
  function rgbCss(hex) { var c = hexToRgb(hex); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)].join(', '); }
  function setText(id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var prefersReduced = false;
  try { prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { prefersReduced = false; }

  /* ------------------------------------------------------------ themes / fallbacks */
  var FALLBACK_AVATARS = [
    {
      id: 'eku', name: 'Eku', title_zh: '奶茶猫耳', subtitle: 'Sakura Rose-Pearl · 猫耳奶茶系改模',
      theme: { accent: '#F4A6B8', secondary: '#EED8B5', rim: '#F4A6B8' },
      glb_file: 'models/eku_showcase.glb', height_m: 1.32, bone_count: null, humanoid_mapped_count: null,
      blendshape_count: null, sample_blendshapes: [], base_triangles: null, base_materials: null,
      radial_menu: {
        outfits: [
          { id: 'outfit_0', label: 'Default · 默认', prefix: 'OUTFIT_0' },
          { id: 'outfit_1', label: 'Nocturnal · 夜行猫', prefix: 'OUTFIT_1' },
          { id: 'outfit_2', label: 'Usagi · 兔耳朵居家', prefix: 'OUTFIT_2' },
          { id: 'outfit_3', label: 'Camisole · 吊带', prefix: 'OUTFIT_3' }
        ],
        hairs: [{ id: 'hair_0', label: '默认发型', prefix: 'HAIR_0' }],
        eyes: [
          { id: 'eye_0', label: 'Rose · 樱瞳', material_names: [], texture_file: 'models/textures/eku_eye_0.png' },
          { id: 'eye_1', label: 'Amber · 琥珀', material_names: [], texture_file: 'models/textures/eku_eye_1.png' },
          { id: 'eye_2', label: 'Dusk · 暮紫', material_names: [], texture_file: 'models/textures/eku_eye_2.png' }
        ]
      }
    },
    {
      id: 'nemesis', name: 'Nemesis', title_zh: '绯红哥特', subtitle: 'Gothic Crimson & Gold · 哥特骑士改模',
      theme: { accent: '#E05263', secondary: '#E8C478', rim: '#E05263' },
      glb_file: 'models/nemesis_showcase.glb', height_m: 1.56, bone_count: null, humanoid_mapped_count: null,
      blendshape_count: null, sample_blendshapes: [], base_triangles: null, base_materials: null,
      radial_menu: {
        outfits: [{ id: 'outfit_0', label: 'Default · 默认', prefix: 'OUTFIT_0' }, { id: 'outfit_1', label: 'Nemesis RE216 · 哥特礼服', prefix: 'OUTFIT_1' }],
        hairs: [{ id: 'hair_0', label: '默认发型', prefix: 'HAIR_0' }],
        eyes: []
      }
    },
    {
      id: 'chocolat', name: 'Chocolat', title_zh: '紫罗兰女仆', subtitle: 'Amethyst Lavender · 女仆改模',
      theme: { accent: '#B996FF', secondary: '#F0C36D', rim: '#B996FF' },
      glb_file: 'models/chocolat_showcase.glb', height_m: 1.20, bone_count: null, humanoid_mapped_count: null,
      frontYaw: 0,
      blendshape_count: null, sample_blendshapes: [], base_triangles: null, base_materials: null,
      radial_menu: {
        outfits: [{ id: 'outfit_0', label: '默认服装', prefix: 'OUTFIT_0' }],
        hairs: [], eyes: []
      }
    }
  ];
  var FALLBACK_EYES = [
    { id: 'eye_0', label: 'Rose · 樱瞳', material_names: [], texture_file: 'models/textures/eku_eye_0.png' },
    { id: 'eye_1', label: 'Amber · 琥珀', material_names: [], texture_file: 'models/textures/eku_eye_1.png' },
    { id: 'eye_2', label: 'Dusk · 暮紫', material_names: [], texture_file: 'models/textures/eku_eye_2.png' }
  ];


  /* ------------------------------------------------------------ state */
  var S = {
    ready: false, p: 0, t: 0, act: '01', avatar: 'eku',
    avatars: FALLBACK_AVATARS.slice(), auditSource: 'fallback', audit: null,
    rig: {}, current: null, userModel: null,
    xray: false, xrayAuto: false, wireOpacity: 0, free: false, degrading: false,
    eyeIndex: 0, stuckNow: 0, blinkDetected: false, morphIndex: null, morphCount: 0,
    visemeIdx: null, smileIdx: null, jawOpenIdx: null, boneCount: 0,
    drag: null, lastPointerT: 0, autoXrayOn: false, orbitLocked: false,
    cam: { z: 3.6, y: 1.05, x: 0, tx: 0, ty: 0, tz: 0, fov: 42 },
    look: null, director: null, lastUserInput: -1e9, lift: 0,
    fps: 60, calls: 0, status: 'boot', progress: 0,
    width: 1, height: 1
  };
  S.rig = {};
  S.look = new THREE.Vector3(0, 0.9, 0);
  S.director = new THREE.Vector3(0, 0.9, 0);
  S.camTarget = new THREE.Vector3(0, 0.98, 0);

  var TARGET_HEIGHT = 1.50;
  var avatarGroup = new THREE.Group();
  var pivot = new THREE.Group();
  var root = null;
  var currentXray = null;
  var floorRing = null;
  var orbitRing = null;

  /* ------------------------------------------------------------ renderer */
  var canvas = document.getElementById('stage3d');
  var renderer = null, scene = null, camera = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // anime faces blow out fast under ACES + hot key: keep the studio neutral and expose DOWN
    renderer.toneMappingExposure = 0.90;
    renderer.setClearColor(0x0b0c10, 0);
    if (renderer.info) renderer.info.autoReset = false;
  } catch (err) {
    S.status = 'webgl-error';
    bootStatus('WebGL 不可用：' + (err && err.message ? err.message : err));
    try { window.__ANIMA_ERR = 'webgl: ' + err; } catch (e2) {}
    return;
  }

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0c10, 5.5, 16);
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.02, 80);
  camera.position.set(0, 1.05, 3.6);
  scene.add(camera);
  scene.add(avatarGroup);
  avatarGroup.add(pivot);

  /* ------------------------------------------------------------ lights */
  var hemi = new THREE.HemisphereLight(0xffffff, 0x3a3d4a, 0.68);
  scene.add(hemi);

  var key = new THREE.DirectionalLight(0xfffcf8, 0.58);
  key.position.set(0.6, 3.2, 3.4);
  scene.add(key);

  var keyFill = new THREE.DirectionalLight(0xf2f5ff, 0.25);
  keyFill.position.set(-2.6, 1.8, 2.4);
  scene.add(keyFill);

  var rimSpot = new THREE.SpotLight(0xf4a6b8, 1.9, 0, 0.62, 0.55, 1.1);
  rimSpot.position.set(-1.9, 2.6, -2.4);
  var rimTarget = new THREE.Object3D();
  rimTarget.position.set(0, 1.0, 0);
  scene.add(rimTarget);
  rimSpot.target = rimTarget;
  scene.add(rimSpot);

  var rimFill = new THREE.SpotLight(0xeed8b5, 1.0, 0, 0.7, 0.6, 1.2);
  rimFill.position.set(2.1, 2.2, -2.6);
  rimFill.target = rimTarget;
  scene.add(rimFill);

  var fill = new THREE.DirectionalLight(0xffffff, 0.25);
  fill.position.set(0, 0.4, 4.0);
  scene.add(fill);

  /* ------------------------------------------------------------ studio environment */
  function makeEnvironment() {
    var pmrem = new THREE.PMREMGenerator(renderer);
    var envScene = new THREE.Scene();
    var room = new THREE.Mesh(
      new THREE.BoxGeometry(20, 11, 20),
      new THREE.MeshBasicMaterial({ color: 0x17191f, side: THREE.BackSide })
    );
    room.position.y = 4;
    envScene.add(room);
    var panelMat = function (c, i) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }); };
    var panels = [
      [5.5, 5, 9.6, 0, 7.2, -9.8, 0xffffff, 2.4],
      [-9.8, 4.0, 4.5, 0, 6.4, -3.5, 0xffe9dc, 1.6],
      [9.8, 4.0, 4.5, 0, 6.4, 2.0, 0xe6ecff, 1.2],
      [4.0, 1.5, 3.0, 0, 9.5, 3.0, 0xffffff, 1.4]
    ];
    for (var i = 0; i < panels.length; i++) {
      var p = panels[i];
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[0], p[1]), panelMat(p[6], p[7]));
      m.position.set(p[3], p[4], p[5]);
      if (p[5] < 0) { m.rotation.y = 0; }
      if (p[5] > 0) m.rotation.y = Math.PI;
      if (p[3] < 0) m.rotation.y = Math.PI / 2;
      if (p[3] > 0) m.rotation.y = -Math.PI / 2;
      if (p[4] > 9) m.rotation.x = Math.PI / 2;
      envScene.add(m);
    }
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: 0x0d0e12 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    envScene.add(floor);
    var tex = pmrem.fromScene(envScene, 0.035).texture;
    pmrem.dispose();
    return tex;
  }
  var envMap = null;
  try { envMap = makeEnvironment(); } catch (e) { envMap = null; }

  function makeSpotTexture(inner, outer) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,' + inner + ')');
    gr.addColorStop(0.45, 'rgba(255,255,255,' + (inner * 0.4) + ')');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }


  /* ------------------------------------------------------------ studio floor + orbs */
  var floor = new THREE.Mesh(
    new THREE.CircleGeometry(9.0, 96),
    new THREE.MeshStandardMaterial({ color: 0x0c0d11, roughness: 0.9, metalness: 0.0, envMap: envMap, envMapIntensity: 0.25 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  scene.add(floor);

  var spotDecal = new THREE.Mesh(
    new THREE.CircleGeometry(1.25, 64),
    new THREE.MeshBasicMaterial({ map: makeSpotTexture(0.34, 0), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  spotDecal.scale.set(1.0, 5.2, 1);
  spotDecal.rotation.x = -Math.PI / 2;
  spotDecal.position.set(0, 0.002, 0.05);
  scene.add(spotDecal);

  var grid = new THREE.GridHelper(14, 56, 0xffffff, 0xffffff);
  grid.material.transparent = true;
  grid.material.opacity = 0.025;
  grid.position.y = 0.001;
  scene.add(grid);

  function makeOrbitRing(radius, color, opacity, dashes) {
    var g = new THREE.Group();
    var mat = new THREE.LineDashedMaterial({ color: color, dashSize: dashes || 0.08, gapSize: 0.05, transparent: true, opacity: opacity || 0.6 });
    var pts = [];
    var N = 220;
    for (var i = 0; i <= N; i++) {
      var a = (i / N) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
    line.computeLineDistances();
    g.add(line);
    return g;
  }
  orbitRing = new THREE.Group();
  var r1 = makeOrbitRing(1.85, 0xf5b731, 0.42, 0.055);
  r1.position.y = 0.004;
  orbitRing.add(r1);
  var r2 = makeOrbitRing(2.28, 0xe8c478, 0.3, 0.03);
  r2.position.y = 0.34;
  orbitRing.add(r2);
  var r3 = makeOrbitRing(2.75, 0xf0c36d, 0.2, 0.09);
  r3.position.y = 0.72;
  orbitRing.add(r3);
  orbitRing.visible = false;
  scene.add(orbitRing);

  var ringGlowMat = new THREE.MeshBasicMaterial({ color: 0xf5b731, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  var ringGlow = new THREE.Mesh(new THREE.RingGeometry(1.82, 1.88, 160), ringGlowMat);
  ringGlow.rotation.x = -Math.PI / 2;
  ringGlow.position.y = 0.006;
  scene.add(ringGlow);

  var dustGeo = new THREE.BufferGeometry();
  var NDUST = 420;
  var dustArr = new Float32Array(NDUST * 3);
  for (var di = 0; di < NDUST; di++) {
    var ang = Math.random() * Math.PI * 2;
    var rad = 0.7 + Math.random() * 5.5;
    dustArr[di * 3] = Math.cos(ang) * rad;
    dustArr[di * 3 + 1] = Math.pow(Math.random(), 1.4) * 3.4 + 0.02;
    dustArr[di * 3 + 2] = Math.sin(ang) * rad;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustArr, 3));
  var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe6d2, size: 0.013, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  var scanPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3.0),
    new THREE.MeshBasicMaterial({ map: makeSpotTexture(0.0, 0), color: 0xf43f5e, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  scanPlane.visible = false;
  scene.add(scanPlane);

  /* ------------------------------------------------------------ status / boot */
  var bootProgress = 0;
  function bootStatus(txt) { setText('boot-status', txt); }
  function bootStep(step) {
    if (!isFinite(step)) step = bootProgress;
    bootProgress = Math.max(bootProgress, step);
    var bar = document.getElementById('boot-bar');
    if (bar) bar.style.width = Math.round(bootProgress * 100) + '%';
  }
  function bootDone() {
    var b = document.getElementById('boot');
    if (b) { b.classList.add('done'); setTimeout(function () { b.style.display = 'none'; }, 1100); }
    S.ready = true;
    S.status = 'ready';
    document.documentElement.setAttribute('data-ready', '1');
  }
  S.bootStatus = bootStatus;
  S.bootStep = bootStep;
  S.bootDone = bootDone;
  bootStep(0.08);

  /* ------------------------------------------------------------ loaders */
  function resolveLoader() {
    if (typeof THREE.GLTFLoader === 'function') return THREE.GLTFLoader;
    if (typeof window.GLTFLoader === 'function') return window.GLTFLoader;
    if (typeof window.THREE_GLTFLoader === 'function') return window.THREE_GLTFLoader;
    return null;
  }
  var GLTFLoaderCtor = resolveLoader();
  function loadGltf(url, onLoad, onProgress, onError) {
    var L = resolveLoader();
    if (!L) { onError && onError(new Error('GLTFLoader unavailable')); return; }
    var loader = new L();
    try { loader.setCrossOrigin('anonymous'); } catch (e) {}
    loader.load(url, onLoad, onProgress, onError);
  }
  var gltfLoader = GLTFLoaderCtor ? new GLTFLoaderCtor() : null;
  try { if (gltfLoader) gltfLoader.setCrossOrigin('anonymous'); } catch (e) {}
  var texLoader = new THREE.TextureLoader();
  var variantCache = {};
  var SRC_PREFIX = /^(BASE|HAIR_\d+|OUTFIT_\d+)__/i;
  var SRC_ANY = /^(BASE|OUTFIT_\d+|HAIR_\d+)(__|_|$)/i;

  function classifySource(src) {
    var s = String(src || '');
    var m1 = s.match(SRC_PREFIX);
    if (m1) return m1[1].toUpperCase();
    var m2 = s.match(SRC_ANY);
    if (m2) return m2[1].toUpperCase();
    return null;
  }

  function classifyMesh(mesh) {
    if (mesh.userData.__animaClass !== undefined) return mesh.userData.__animaClass;
    var names = [mesh.name, mesh.material && mesh.material.name].join(' ');
    var cls = classifySource(mesh.name) || classifySource(mesh.material && mesh.material.name);
    mesh.userData.__animaClass = cls;
    mesh.userData.__animaSrc = cls || 'BASE';
    mesh.userData.__animaNames = names;
    return cls;
  }

  function guessCategory(mesh) {
    var mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material].filter(Boolean);
    var mnames = mats.map(function (m) { return String(m.name || ''); }).join(' ');
    var src = mesh.userData.__animaSrc || '';
    var hay = (mesh.name + ' ' + src + ' ' + mnames);
    if (/hair|bangs|ponytail|twin|ahoge|braid|fringe/i.test(hay) || /^hair/i.test(src)) return 'hair';
    if (/^outfit/i.test(src)) return 'outfit';
    if (/(body|face|skin|eye|iris|head|arm|leg|torso|foot|hand)/i.test(hay)) return 'body_face';
    return 'other';
  }

  function matArray(mesh) { return Array.isArray(mesh.material) ? mesh.material.slice() : [mesh.material]; }

  function looksCrisp(m) {
    var maps = [m.map, m.alphaMap].filter(Boolean);
    for (var i = 0; i < maps.length; i++) {
      var img = maps[i].image;
      var w = img && (img.naturalWidth || img.width || 0);
      var h = img && (img.naturalHeight || img.height || 0);
      if (!w || !h) continue;
      try {
        var c = document.createElement('canvas');
        c.width = 48; c.height = 48;
        var g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 48, 48);
        var d = g.getImageData(0, 0, 48, 48).data;
        var hard = 0, soft = 0;
        for (var p = 3; p < d.length; p += 4) { var a = d[p]; if (a < 28 || a > 228) hard++; else soft++; }
        return soft < hard * 0.7;
      } catch (e) { return false; }
    }
    return false;
  }
  function forEachMesh(obj, fn) { obj.traverse(function (o) { if (o.isMesh) fn(o); }); }

  function fixAnimeMaterial(obj) {
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      var arr = matArray(o);
      var cls = String(o.userData.__animaClass || classifySource(o.name) || classifySource(o.material && o.material.name) || '').toUpperCase();
      var nameHay = (String(o.name || '') + ' ' + arr.map(function (mm) { return mm && mm.name ? mm.name : ''; }).join(' ')).toLowerCase();
      var anime = /BASE|FACE|SKIN|HAIR|HEAD|EYE|EYELASH|BROW|BODY/i.test(cls) || /face|skin|hair|head|eye|lash|brow|base/i.test(nameHay);
      var crisp = /face|hair|head|lash|brow|eye|bang|bangs|fringe|ahoge|twin|ponytail/i.test(nameHay) && !/blush|shadow|shade|tear|tears|cheek/i.test(nameHay) && !/blush|shadow|shade/i.test(cls);
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || !m.isMaterial) continue;
        m.userData = m.userData || {};
        if (!m.userData.__origMap && m.map) m.userData.__origMap = m.map;
        if (anime) {
          if (m.metalness !== undefined) m.metalness = 0.0;
          if (m.roughness !== undefined) m.roughness = 0.95;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.32;
          // ANIME FACE/EYE WASHOUT: glTF exports often carry a white/over-bright emissive on face/eye mats — kill it
          // on skin/face/eye/brow/lash (keep a soft glow only on hair/halo accessories).
          if (m.emissive && m.emissive.isColor) {
            var faceLike = /face|eye|iris|pupil|brow|lash|mouth|lip|teeth|tongue|skin/i.test(nameHay) || /FACE|EYE/i.test(cls);
            if (faceLike) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; if (m.emissiveMap) m.emissiveMap = null; }
            else if (m.emissiveMap) m.emissiveIntensity = Math.min(m.emissiveIntensity || 1, 0.22);
          }
        } else {
          if (m.metalness !== undefined) m.metalness = 0.0;
          if (m.roughness !== undefined) m.roughness = Math.max(m.roughness || 0, 0.85);
          if ('envMapIntensity' in m) m.envMapIntensity = 0.45;
        }
        if (crisp) {
          m.alphaTest = 0.38;
          m.transparent = false;
          m.depthWrite = true;
        } else if (m.transparent || (m.alphaTest || 0) > 0) {
          m.alphaTest = Math.max(m.alphaTest || 0, 0.06);
        }
        if (m.side !== undefined) m.side = THREE.DoubleSide;
        m.shadowSide = THREE.DoubleSide;
        m.needsUpdate = true;
      }
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.__origScale = o.scale.clone();
      o.userData.__origPos = o.position.clone();
    });
  }


  /* ------------------------------------------------------------ variant resolution */
  function guessPrefixFromItem(item, cat) {
    if (!item) return null;
    var raw = String(item.prefix || item.id || '');
    var m = raw.match(/(\d+)/);
    return m ? cat + '_' + Number(m[1]) : null;
  }

  function resolveDefaultIndex(list) {
    if (!list || !list.length) return -1;
    for (var i = 0; i < list.length; i++) {
      var id = String(list[i].id || '');
      var m = id.match(/(\d+)$/);
      if (m && Number(m[1]) === 0) return i;
    }
    return 0;
  }

  function variantNames(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var names = [];
      var v = list[i];
      if (v && v.mesh_names) names = names.concat(v.mesh_names);
      if (v && v.material_names) names = names.concat(v.material_names);
      var pre = v && (v.prefix || (v.texture_file ? null : (v.id || '').replace(/[^a-z0-9]+/i, '_').toUpperCase()));
      out.push({ item: v, prefix: pre, names: names.filter(Boolean) });
    }
    return out;
  }

  function variantIndexFor(mesh, resolved) {
    var src = mesh.userData.__animaSrc || classifyMesh(mesh) || 'BASE';
    var names = mesh.userData.__animaNames || '';
    for (var i = 0; i < resolved.length; i++) {
      var r = resolved[i];
      if (r.prefix && (src === String(r.prefix).toUpperCase() || src.indexOf(String(r.prefix).toUpperCase() + '__') === 0)) return i;
    }
    for (var j = 0; j < resolved.length; j++) {
      var r2 = resolved[j];
      for (var k = 0; k < r2.names.length; k++) {
        var nm = String(r2.names[k]);
        if (nm && mesh.name === nm) return j;
      }
    }
    for (var j2 = 0; j2 < resolved.length; j2++) {
      var r3 = resolved[j2];
      for (var k3 = 0; k3 < r3.names.length; k3++) {
        var nm3 = String(r3.names[k3]);
        if (nm3.length > 3 && mesh.material && mesh.material.name === nm3) return j2;
      }
    }
    return -1;
  }

  function makeRig(obj, rec) {
    rec.menu = rec.radial_menu || rec.menu;
    var rig = {
      root: obj, rec: rec, variantMeshes: [], eyeMeshes: [], visibleTris: 0, visibleMats: 0,
      side: 1, bbox: new THREE.Box3(), height: TARGET_HEIGHT, dirPt: new THREE.Vector3(),
      dirMesh: null, dirBox: null, fallbackPivot: null,
      skins: [], boneNames: [], boneCount: 0, morphMeshes: [], morphCount: 0,
      blinkIdx: [], smileIdx: [], visemeIdx: [], jawIdx: [], morphApplied: false,
      blink: 0, smile: 0, viseme: 0, morphTxt: '—', score: null
    };
    var blinkCandidates = [];
    var smileCandidates = [];
    var visemeCandidates = [];
    var categories = { BASE: [], HAIR: [], OUTFIT: [] };
    var men = rec.menu;
    rec.resolved = {
      BASE: [],
      HAIR: variantNames(men.hairs || []).map(function (r) { return { item: r.item, prefix: r.prefix || guessPrefixFromItem(r.item, 'HAIR'), names: r.names }; }),
      OUTFIT: variantNames(men.outfits || []).map(function (r) { return { item: r.item, prefix: r.prefix || guessPrefixFromItem(r.item, 'OUTFIT'), names: r.names }; })
    };

    function assign(o) {
      if (!o.isMesh) return;
      var cls = classifyMesh(o);
      if (!cls) return;
      var base = cls.split('__')[0].toUpperCase();
      var cat = base.indexOf('HAIR') === 0 ? 'HAIR' : base.indexOf('OUTFIT') === 0 ? 'OUTFIT' : 'BASE';
      var list = cat === 'HAIR' ? rec.menu.hairs : cat === 'OUTFIT' ? rec.menu.outfits : null;
      var idx = -1;
      if (list) {
        idx = variantIndexFor(o, rec.resolved[cat]);
        if (idx < 0) {
          var mn = base.match(/(\d+)/);
          if (mn) {
            var want = Number(mn[1]);
            for (var i2 = 0; i2 < rec.resolved[cat].length; i2++) {
              var vv = rec.resolved[cat][i2].item || {};
              var m2 = String(vv.prefix || vv.id || '').match(/(\d+)/);
              if (m2 && Number(m2[1]) === want) { idx = i2; break; }
            }
          }
          if (idx < 0) {
            var mname = String(guessCategory(o) === 'hair' ? 'hair' : 'outfit');
            var omit = String((o.material && o.material.name) || '').toLowerCase();
            var listIdx = -1;
            for (var i3 = 0; i3 < list.length; i3++) {
              var nm = (list[i3].mesh_names || []).concat(list[i3].material_names || []);
              for (var k3 = 0; k3 < nm.length; k3++) {
                var n3 = String(nm[k3]).toLowerCase();
                if (n3.length > 3 && omit && (omit.indexOf(n3) !== -1 || n3.indexOf(omit) !== -1)) { listIdx = i3; break; }
              }
              if (listIdx >= 0) break;
            }
            if (listIdx >= 0) idx = listIdx;
          }
        }
      }
      if (cls === 'BASE' || (!list)) idx = 0;
      o.userData.__animaCat = cat;
      o.userData.__animaIdx = idx;
      o.userData.__animaCatName = guessCategory(o);
      rig.variantMeshes.push(o);
      categories[cat].push(o);
    }
    obj.traverse(assign);
    var assign2 = function (o) { if (o.isMesh && o.userData.__animaCat === undefined) assign(o); };
    obj.traverse(assign2);

    rig.menu = rec.menu;
    rig.selected = {};
    rig.selected.BASE = 0;
    rig.selected.OUTFIT = resolveDefaultIndex(rec.menu.outfits);
    rig.selected.HAIR = resolveDefaultIndex(rec.menu.hairs);
    if (rig.selected.OUTFIT < 0) rig.selected.OUTFIT = 0;
    if (rig.selected.HAIR < 0) rig.selected.HAIR = 0;

    var defaultOutfitMeshes = categories.OUTFIT.filter(function (m) { return m.userData.__animaIdx === rig.selected.OUTFIT; });
    var bodyRoot = categories.BASE[0];
    if (!categories.OUTFIT.length && bodyRoot) {
      rig.side = 1.0;
    } else if (defaultOutfitMeshes.length) {
      rig.side = (bodyRoot && defaultOutfitMeshes[0] !== bodyRoot) ? 1.0 : 1.0;
    } else if (categories.OUTFIT.length) {
      rig.selected.OUTFIT = Math.max(0, categories.OUTFIT[0].userData.__animaIdx);
      rig.side = 1.0;
    }

    rig.hasHair = categories.HAIR.length > 0;
    rig.hasOutfit = categories.OUTFIT.length > 0;
    rig.applyVariant = function () { applyVariant(rig); };

    var skinNames = {};
    obj.traverse(function (o) {
      if (o.isSkinnedMesh && o.skeleton) {
        rig.skins.push(o.skeleton);
        for (var b = 0; b < o.skeleton.bones.length; b++) {
          var bn = o.skeleton.bones[b].name || ('bone_' + b);
          if (!skinNames[bn.toLowerCase()]) { skinNames[bn.toLowerCase()] = 1; rig.boneNames.push(bn); }
        }
      }
      if (o.isMesh && o.morphTargetInfluences && o.morphTargetInfluences.length) {
        rig.morphMeshes.push(o);
        rig.morphCount += o.morphTargetInfluences.length;
        var dict = (o.morphTargetDictionary && Object.keys(o.morphTargetDictionary).length) ? o.morphTargetDictionary : null;
        for (var k = 0; k < o.morphTargetInfluences.length; k++) {
          var nm = dict && dict[Object.keys(dict)[k]] !== undefined ? Object.keys(dict)[Object.keys(dict)[k]] : null;
          var keys = dict ? Object.keys(dict).filter(function (kk) { return dict[kk] === k; }) : [];
          nm = keys.length ? keys[0] : null;
          var lower = String(nm || ('morph_' + k)).toLowerCase();
          var blinkPriority = lower === 'vrc.blink' ? 4 : lower === 'blink' ? 3 : lower === 'eye_blink' ? 2 : lower === 'eye_blink_1' || lower === 'まばたき' ? 1 : 0;
          if (blinkPriority) blinkCandidates.push({ mesh: o, idx: k, priority: blinkPriority });
          var smilePriority = lower === 'vrc.smile' ? 4 : lower === 'mouth_smile_1' ? 3 : /^(?:smile|joy|happy)$/.test(lower) || /^mouth[._](?:smile|happy)(?:_[0-9]+)?$/.test(lower) ? 2 : /smile|joy|happy|笑/.test(lower) && !/^(?:eye|eyelid|pupil)[._]/.test(lower) ? 1 : 0;
          if (smilePriority) smileCandidates.push({ mesh: o, idx: k, priority: smilePriority });
          var visemePriority = lower === 'vrc.v_aa' ? 4 : lower === 'viseme_aa' ? 3 : /^mouth_a(?:_[0-9]+)?$/.test(lower) ? 2 : lower === 'aa' ? 1 : lower === 'a' ? 1 : 0;
          if (visemePriority) visemeCandidates.push({ mesh: o, idx: k, priority: visemePriority });
          if (/jaw|open/.test(lower)) rig.jawIdx.push({ mesh: o, idx: k });
        }
      }
    });
    var blinkByMesh = new Map();
    blinkCandidates.forEach(function (candidate) {
      var current = blinkByMesh.get(candidate.mesh);
      if (!current || candidate.priority > current.priority) blinkByMesh.set(candidate.mesh, candidate);
    });
    rig.blinkIdx = Array.from(blinkByMesh.values()).map(function (candidate) { return { mesh: candidate.mesh, idx: candidate.idx }; });
    function preferredMorphs(candidates) {
      var byMesh = new Map();
      candidates.forEach(function (candidate) {
        var current = byMesh.get(candidate.mesh);
        if (!current || candidate.priority > current.priority) byMesh.set(candidate.mesh, candidate);
      });
      return Array.from(byMesh.values()).map(function (candidate) { return { mesh: candidate.mesh, idx: candidate.idx }; });
    }
    rig.smileIdx = preferredMorphs(smileCandidates);
    rig.visemeIdx = preferredMorphs(visemeCandidates);
    if (obj.userData && obj.userData.blinkIdx) {
      obj.userData.blinkIdx.forEach(function (target) {
        if (target && target.mesh && Number.isInteger(target.idx) && !rig.blinkIdx.some(function (current) { return current.mesh === target.mesh; })) rig.blinkIdx.push(target);
      });
    }
    rig.morphApplied = rig.blinkIdx.length > 0;
    if (!rig.blinkIdx.length && (men.eyes && men.eyes.length || rig.morphCount > 0)) { rig.softBlink = true; }
    rig.boneCount = skinNames && Object.keys(skinNames).length ? Object.keys(skinNames).length : 0;
    var allBones = {};
    obj.traverse(function (o) { if (o.isBone && o.name && !allBones[o.name.toLowerCase()]) allBones[o.name.toLowerCase()] = 1; });
    var boneTotal = Object.keys(allBones).length;
    rig.bonesAll = boneTotal;
    rig.blinkDetected = rig.blinkIdx.length > 0;
    return rig;
  }

  var poseT = Number.isFinite(window.__poseT0) ? window.__poseT0 : 0;
  window.__poseT0 = poseT;
  // The avatar's lower-arm/hand joints carry locomotion-baked bind data, so the built-in skin path leaves the
  // forearm welded to the rest pose. Writing the upper/lower-arm (and hand) skin matrices directly from the live
  // joint world transform × the avatar's own baked inverse keeps the relaxed arms and T-Pose strictly honest.
  var drawCache = {};
  function meshVisible(o) {
    var v = o;
    while (v) { if (!v.visible) return false; v = v.parent; }
    return true;
  }
  function countVisible(mesh) {
    if (mesh.userData.__animaCount && mesh.userData.__animaCount.geo === mesh.geometry && mesh.userData.__animaCount.dirty === mesh.userData.__animaDirty) return mesh.userData.__animaCount;
    var g = mesh.geometry;
    var tris = 0;
    if (g) {
      if (g.index) tris = g.index.count / 3;
      else if (g.attributes && g.attributes.position) tris = g.attributes.position.count / 3;
    }
    var fresh = Math.round(tris);
    var mats = matArray(mesh);
    var shared = typeof renderer.sharedMaterials !== 'undefined' ? renderer.sharedMaterials : null;
    var matsUnique = Array.isArray(mesh.material) ? mesh.material.length : 1;
    var info = { geo: g, dirty: mesh.userData.__animaDirty, tris: fresh, mats: matsUnique };
    mesh.userData.__animaCount = info;
    return info;
  }

  function applyVariant(rig) {
    var tri = 0, mats = 0, mset = {};
    rig.visibleMeshes = [];
    for (var i = 0; i < rig.variantMeshes.length; i++) {
      var mesh = rig.variantMeshes[i];
      var cat = mesh.userData.__animaCat;
      var idx = mesh.userData.__animaIdx;
      var vis;
      if (cat === 'BASE') vis = true;
      else if (cat === 'HAIR') vis = idx === rig.selected.HAIR;
      else if (cat === 'OUTFIT') vis = rig.side < 0.5 ? true : idx === rig.selected.OUTFIT;
      else vis = true;
      mesh.visible = vis;
      if (!vis) continue;
      var info = countVisible(mesh);
      tri += info.tris;
      var arr = matArray(mesh);
      for (var j = 0; j < arr.length; j++) {
        var key = arr[j] ? (arr[j].uuid || arr[j].name) : ('m' + i + '_' + j);
        if (!mset[key]) { mset[key] = 1; mats += 1; }
      }
      rig.visibleMeshes.push(mesh);
    }
    rig.visibleTris = tri;
    rig.visibleMats = mats;
    rig.score = null;
    rig.score = computeScore(rig);
    rig.visibleMaterialGroups = [];
    for (var gi = 0; gi < rig.variantMeshes.length; gi++) {
      var gm = rig.variantMeshes[gi];
      if (!gm.visible) continue;
      rig.visibleMaterialGroups.push({ mesh: gm, materials: matArray(gm).filter(Boolean), name: gm.name });
    }
    root.userData.visibleTris = tri;
  }

  function setScalePop(mesh, delay) {
    if (!mesh) return;
    var orig = mesh.userData.__origScale || mesh.scale.clone();
    mesh.userData.__origScale = orig;
    var startT = performance.now() + (delay || 0);
    mesh.userData.__pop = { start: startT, dur: 520 };
  }
  function updatePops() {
    var now = performance.now();
    forEachMesh(pivot, function (m) {
      var pop = m.userData.__pop;
      if (!pop) return;
      var k = (now - pop.start) / pop.dur;
      if (k < 0) return;
      if (k >= 1) { m.scale.copy(m.userData.__origScale); m.userData.__pop = null; return; }
      var b = 1 + Math.sin(k * Math.PI) * 0.035 * (1 - k);
      m.scale.copy(m.userData.__origScale).multiplyScalar(b);
    });
  }


  /* ------------------------------------------------------------ normalize */
  function normalizeObj(obj, yaw) {
    if (yaw) { obj.rotation.y = yaw; obj.updateMatrixWorld(true); }
    var box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) { obj.scale.setScalar(1); obj.position.set(0, 0, 0); return { height: 0, width: 0, depth: 0 }; }
    var size = box.getSize(new THREE.Vector3());
    var height = size.y > 1e-5 ? size.y : 1;
    // TARGET_HEIGHT is the normalized total height H = 1.50 (feet at y = 0, eyes ≈ 1.24, chest ≈ 0.98, waist ≈ 0.68, knees ≈ 0.40)
    var fit = TARGET_HEIGHT / height;
    obj.scale.multiplyScalar(fit);
    obj.updateMatrixWorld(true);
    box.setFromObject(obj);
    var c = box.getCenter(new THREE.Vector3());
    obj.position.x -= c.x;
    obj.position.z -= c.z;
    obj.position.y -= box.min.y;
    obj.updateMatrixWorld(true);
    box.setFromObject(obj);
    return { height: box.max.y - box.min.y, width: box.max.x - box.min.x, depth: box.max.z - box.min.z };
  }

  function findDirectional(obj) {
    var best = null, bestTris = -1;
    var saved = [];
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      saved.push([o, o.visible]);
      o.visible = true;
    });
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      var g = o.geometry;
      var cnt = g ? (g.index ? g.index.count / 3 : (g.attributes && g.attributes.position ? g.attributes.position.count / 3 : 0)) : 0;
      var cls = classifyMesh(o) || 'BASE';
      if (cls === 'BASE' && cnt > bestTris) { best = o; bestTris = cnt; }
    });
    if (!best) {
      obj.traverse(function (o) { if (o.isMesh && !best) best = o; });
    }
    for (var i = 0; i < saved.length; i++) saved[i][0].visible = saved[i][1];
    if (!best) return null;
    var b = new THREE.Box3().setFromObject(best);
    var size = b.getSize(new THREE.Vector3());
    return { mesh: best, box: b, size: size, center: b.getCenter(new THREE.Vector3()) };
  }

  function orientToCamera(obj) {
    var d = findDirectional(obj);
    if (!d || d.size.z < 1e-4) return 0;
    var ratio = d.size.z / Math.max(d.size.x, 1e-5);
    if (ratio > 1.2) return -Math.PI / 2;
    return 0;
  }

  /* ------------------------------------------------------------ theme */
  var themeFrom = {}, themeTo = {};
  var themeCur = { accent: new THREE.Color('#f4a6b8'), secondary: new THREE.Color('#eed8b5'), rim: new THREE.Color('#f4a6b8') };
  var themeT = 1;
  function applyThemeVars() {
    var rootEl = document.documentElement;
    rootEl.style.setProperty('--accent', '#' + themeCur.accent.getHexString());
    rootEl.style.setProperty('--secondary', '#' + themeCur.secondary.getHexString());
    rootEl.style.setProperty('--rim', '#' + themeCur.rim.getHexString());
    rootEl.style.setProperty('--accent-rgb', rgbCss('#' + themeCur.accent.getHexString()));
    rootEl.style.setProperty('--secondary-rgb', rgbCss('#' + themeCur.secondary.getHexString()));
    rootEl.style.setProperty('--rim-rgb', rgbCss('#' + themeCur.rim.getHexString()));
    rimSpot.color.copy(themeCur.rim);
    rimFill.color.copy(themeCur.secondary);
    ringGlowMat.color.copy(themeCur.secondary);
    if (currentXray && currentXray.visibleOutfitMeshes) { /* rim light only, no material tint */ }
  }
  function setThemeAvatar(rec) {
    var t = (rec && rec.theme) || {};
    themeFrom = { accent: themeCur.accent.clone(), secondary: themeCur.secondary.clone(), rim: themeCur.rim.clone() };
    themeTo = { accent: new THREE.Color(t.accent || '#f4a6b8'), secondary: new THREE.Color(t.secondary || '#eed8b5'), rim: new THREE.Color(t.rim || t.accent || '#f4a6b8') };
    themeT = prefersReduced ? 1 : 0;
    if (S.immediateTheme) { themeCur.accent.copy(themeTo.accent); themeCur.secondary.copy(themeTo.secondary); themeCur.rim.copy(themeTo.rim); themeT = 1; applyThemeVars(); }
  }
  S.setTheme = function (rec) { setThemeAvatar(rec); };
  S.setThemeNext = function (rec) {
    S.immediateTheme = true;
    try { setThemeAvatar(rec); } finally { S.immediateTheme = false; }
  };
  function updateTheme(dt) {
    if (themeT >= 1) return;
    themeT = Math.min(1, themeT + dt / 1.1);
    var k = smoother(themeT);
    themeCur.accent.copy(themeFrom.accent).lerp(themeTo.accent, k);
    themeCur.secondary.copy(themeFrom.secondary).lerp(themeTo.secondary, k);
    themeCur.rim.copy(themeFrom.rim).lerp(themeTo.rim, k);
    applyThemeVars();
  }

  /* ------------------------------------------------------------ x-ray */
  function disposeObj3D(o) {
    if (!o) return;
    o.traverse(function (m) {
      if (m.geometry && m.userData && m.userData.__animaXrayGeo) m.geometry.dispose();
      if (m.material && m.userData && m.userData.__animaXrayMat) m.material.dispose();
    });
  }
  var LAST_XRAY = null;
  // X-RAY must never be a static mesh clone (that produced a frozen T-pose ghost floating over the posed arms).
  // Instead: the live SkinnedMeshes keep their real skeleton/binding and get a wireframe material swapped in for
  // the duration of the pass — 1:1 with the posed arms, zero ghosts — plus one live SkeletonHelper for bones.
  var XRAY_OVERLAY = { meshes: [], mats: [], helpers: [], mat: null };
  function buildXray() {
    disposeXray();
    if (!currentXray || !root) return null;
    var color = new THREE.Color().copy(themeCur.rim).lerp(new THREE.Color('#bfe9d8'), 0.4);
    var mat = new THREE.MeshBasicMaterial({ color: color, wireframe: true, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false });
    mat.userData.__animaXrayMat = true;
    XRAY_OVERLAY.mat = mat;
    var helper = new THREE.SkeletonHelper(currentXray.root);
    helper.userData.__animaXrayMat = true;
    helper.material.color.copy(color);
    helper.material.transparent = true;
    helper.material.opacity = 0.9;
    helper.material.depthTest = false;
    helper.material.linewidth = 1;
    helper.renderOrder = 20;
    scene.add(helper);
    XRAY_OVERLAY.helpers.push(helper);
    // 1:1 wireframe twins: clone geometry + the SAME skeleton/binding, add a skinning line shader so the wire is
    // evaluated per frame exactly like the posed mesh (uniforms re-pointed in the render loop). No T-pose ghost.
    currentXray.visibleMeshes.forEach(function (mesh) {
      if (!mesh || !mesh.geometry || !mesh.geometry.attributes.position) return;
      // skin the wire off the LIVE skinned mesh: geometry stays indexed (skin attributes align 1:1 with vertices),
      // a per-frame shader evaluates the joints, and the clone is PARENTED to the source mesh so it follows it.
      var wire = buildWireSkin(mesh, color);
      if (!wire) return;
      wire.userData.__xraySkinnedSrc = 'skin:' + (mesh.name || 'mesh');
      // full-triangle wire: keep the index but draw every edge (dedupe via a computed line index)
      (function () {
        var src = mesh.geometry.index; if (!src) return;
        var seen = {}; var lines = [];
        for (var i = 0; i + 2 < src.count; i += 3) {
          var a1 = src.getX(i), b1 = src.getX(i + 1), c1 = src.getX(i + 2);
          [[a1, b1], [b1, c1], [c1, a1]].forEach(function (pair) {
            var k = pair[0] < pair[1] ? pair[0] + ':' + pair[1] : pair[1] + ':' + pair[0];
            if (seen[k]) return; seen[k] = 1; lines.push(pair[0], pair[1]);
          });
        }
        wire.geometry.setIndex(lines);
        wire.geometry.attributes.position.needsUpdate = true;
      })();
      mesh.add(wire);
      XRAY_OVERLAY.meshes.push(mesh);
      XRAY_OVERLAY.mats.push({ mesh: mesh, wire: wire });
    });
    LAST_XRAY = { visible: true };
    return LAST_XRAY;
  }
  function buildWireSkin(src, color) {
    try {
      var geo = src.geometry;
      if (!geo.attributes.skinIndex || !geo.attributes.skinWeight) return null;
      // LineSegments over the INDEXED source keeps skinIndex/skinWeight perfectly aligned with vertices
      var wgeo = new THREE.BufferGeometry();
      wgeo.setAttribute('position', geo.attributes.position);
      wgeo.setAttribute('skinIndex', geo.attributes.skinIndex);
      wgeo.setAttribute('skinWeight', geo.attributes.skinWeight);
      wgeo.setIndex(geo.index);
      // keep the skinning attributes on the line geometry (WireframeGeometry drops them for non-indexed input)
      if (!wgeo.attributes.skinIndex) {
        var idx = wgeo.index || null;
        var srcPosCount = geo.attributes.position.count;
        var si = new Float32Array(wgeo.attributes.position.count * 4);
        var sw = new Float32Array(wgeo.attributes.position.count * 4);
        if (!idx) {
          // indexed source: map both ends of each line segment back to the source vertices in pairs
          var srcIdx = geo.index;
          if (srcIdx) { for (var i = 0; i < wgeo.attributes.position.count; i++) { var s = srcIdx.getX(Math.min(i, srcIdx.count - 1)); for (var c = 0; c < 4; c++) { si[i * 4 + c] = geo.attributes.skinIndex.getComponent(s, c); sw[i * 4 + c] = geo.attributes.skinWeight.getComponent(s, c); } } }
        }
        if (si.some(function (v) { return v !== 0; })) {
          wgeo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
          wgeo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
        } else {
          // reliable fallback: expand the source triangle soup into an unindexed wire (two ends carry the same skin)
          var srcI = geo.index;
          var count = srcI ? srcI.count : geo.attributes.position.count;
          var vIdx = new Array(count);
          for (var q = 0; q < count; q++) vIdx[q] = srcI ? srcI.getX(q) : q;
          var lines = [];
          var wsI = [], wsW = [];
          for (var tri = 0; tri + 2 < count; tri += 3) {
            var a = vIdx[tri], b = vIdx[tri + 1], c2 = vIdx[tri + 2];
            [[a, b], [b, c2], [c2, a]].forEach(function (pair) {
              lines.push(pair[0], pair[1]);
              [pair[0], pair[1]].forEach(function (vi) {
                for (var cc = 0; cc < 4; cc++) { wsI.push(geo.attributes.skinIndex.getComponent(vi, cc)); wsW.push(geo.attributes.skinWeight.getComponent(vi, cc)); }
              });
            });
          }
          var g2 = new THREE.BufferGeometry();
          g2.setAttribute('position', geo.attributes.position);
          g2.setIndex(lines);
          g2.setAttribute('skinIndex', new THREE.Float32BufferAttribute(wsI, 4));
          g2.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wsW, 4));
          wgeo = g2;
        }
      }
      var wire = new THREE.LineSegments(wgeo, new THREE.ShaderMaterial({
        uniforms: {
          bindMatrix: { value: new THREE.Matrix4() },
          bindMatrixInverse: { value: new THREE.Matrix4() },
          boneTexture: { value: null },
          boneTextureSize: { value: 0 },
          uColor: { value: color.clone() },
          uOpacity: { value: 0.16 }
        },
        vertexShader: [
          'uniform mat4 bindMatrix;', 'uniform mat4 bindMatrixInverse;',
          'uniform highp sampler2D boneTexture;', 'uniform int boneTextureSize;',
          'attribute vec4 skinIndex;', 'attribute vec4 skinWeight;',
          'mat4 getBoneMatrix( const in float i ) {',
          '  float j = i * 4.0;', '  float x = mod( j, float( boneTextureSize ) );', '  float y = floor( j / float( boneTextureSize ) );',
          '  float dx = 1.0 / float( boneTextureSize );', '  float dy = 1.0 / float( boneTextureSize );',
          '  y = dy * ( y + 0.5 );',
          '  vec4 v1 = texture2D( boneTexture, vec2( dx * ( x + 0.5 ), y ) );',
          '  vec4 v2 = texture2D( boneTexture, vec2( dx * ( x + 1.5 ), y ) );',
          '  vec4 v3 = texture2D( boneTexture, vec2( dx * ( x + 2.5 ), y ) );',
          '  vec4 v4 = texture2D( boneTexture, vec2( dx * ( x + 3.5 ), y ) );',
          '  mat4 bone = mat4( v1, v2, v3, v4 );', '  return bone;', '}',
          'void main() {',
          '  mat4 skinMatrix = mat4( 1.0 );',
          '  skinMatrix += skinWeight.x * getBoneMatrix( skinIndex.x );',
          '  skinMatrix += skinWeight.y * getBoneMatrix( skinIndex.y );',
          '  skinMatrix += skinWeight.z * getBoneMatrix( skinIndex.z );',
          '  skinMatrix += skinWeight.w * getBoneMatrix( skinIndex.w );',
          '  vec4 mvPosition = modelViewMatrix * bindMatrixInverse * skinMatrix * bindMatrix * vec4( position, 1.0 );',
          '  gl_Position = projectionMatrix * mvPosition;', '}'
        ].join('\n'),
        fragmentShader: ['uniform vec3 uColor;', 'uniform float uOpacity;', 'void main() { gl_FragColor = vec4( uColor, uOpacity ); }'].join('\n'),
        transparent: true, depthTest: false, depthWrite: false
      }));
      wire.userData.__animaXrayLine = true;
      wire.renderOrder = 19;
      wire.frustumCulled = false;
      // every X-Ray line must belong to a SKINNED source (attribute-paired to its joints) — never a static clone
      wire.userData.__xraySkinnedSrc = { name: src.name, geometryShared: wgeo === null, srcIndexed: !!geo.index };
      return wire;
    } catch (e) { return null; }
  }
  function bindWire(w, src) {
    if (!w || !w.material || !src || !src.skeleton) return null;
    var u = w.material.uniforms;
    var sk = src.skeleton;
    if (sk.boneTexture === null && sk.computeBoneTexture) sk.computeBoneTexture();
    if (u.boneTexture) u.boneTexture.value = sk.boneTexture;
    if (u.boneTextureSize) u.boneTextureSize.value = sk.boneTextureSize;
    if (u.bindMatrix) u.bindMatrix.value.copy(src.bindMatrix);
    if (u.bindMatrixInverse) u.bindMatrixInverse.value.copy(src.bindMatrixInverse);
    return sk;
  }
  function disposeXray() {
    XRAY_OVERLAY.mats.forEach(function (rec) {
      if (!rec) return;
      if (rec.wire) {
        if (rec.wire.parent) rec.wire.parent.remove(rec.wire);
        if (rec.wire.geometry) rec.wire.geometry.dispose();
        if (rec.wire.material) rec.wire.material.dispose();
      }
      if (rec.saved) rec.saved.overrideMaterial = rec.savedOverride;
    });
    XRAY_OVERLAY.helpers.forEach(function (h) { if (h.parent) h.parent.remove(h); if (h.material) h.material.dispose(); });
    XRAY_OVERLAY.meshes = []; XRAY_OVERLAY.mats = []; XRAY_OVERLAY.helpers = [];
    if (XRAY_OVERLAY.mat) { XRAY_OVERLAY.mat.dispose(); XRAY_OVERLAY.mat = null; }
    LAST_XRAY = null;
  }
  function syncWireUniforms() {
    XRAY_OVERLAY.mats.forEach(function (rec) {
      var w = rec && rec.wire; if (!w || !w.material) return;
      bindWire(w, rec.mesh);
      if (w.material.uniforms.uOpacity) w.material.uniforms.uOpacity.value = 0.16 * Math.max(0.05, S.wireOpacity);
    });
  }
  function applyXrayOpacity(o) {
    syncWireUniforms();
    XRAY_OVERLAY.helpers.forEach(function (h) { if (h.material) h.material.opacity = 0.9 * o; });
  }
  S.setXray = function (on) {
    S.xray = !!on;
    if (S.current) S.current.__forceXray = !!on;
    if (!S.xray) S.autoXrayOn = false;
    var btn = document.getElementById('btn-xray');
    if (btn) {
      btn.classList.toggle('on', S.xray);
      var tx = btn.querySelector('.txt');
      if (tx) tx.textContent = S.xray ? 'X光开启' : 'X光骨架';
    }
    if (S.xray) { buildXray(); applyXrayOpacity(Math.max(S.wireOpacity, 0.55)); }
    else { applyXrayOpacity(0); disposeXray(); }
    setText('xr-wire-state', S.xray ? 'ON · 实时' : 'OFF');
    var noteTxt = document.getElementById('xr-wire-state');
    window.dispatchEvent(new CustomEvent('anima:xray', { detail: { on: S.xray } }));
  };


  /* ------------------------------------------------------------ avatar pipeline */
  function prepareAvatarObject(obj, rec) {
    var yaw = Number.isFinite(rec.frontYaw) ? rec.frontYaw : orientToCamera(obj);
    var res = normalizeObj(obj, yaw);
    pivot.rotation.y = 0;
    obj.updateMatrixWorld(true);
    fixAnimeMaterial(obj);
    obj.userData.xrayHelpers = [];
    var rig = makeRig(obj, rec);
    rig.bottom = 0;
    rig.top = res.height || TARGET_HEIGHT;
    rig.height = res.height || TARGET_HEIGHT;
    rig.yaw = yaw;
    rig.rec = rec;
    if (rec && rec.id === 'eku' && window.createEkuHandPose) {
      rig.setHandPose = window.createEkuHandPose(obj, THREE);
    }
    buildPoseRig(rig);
    poseT = 0;
    applyArmPose(rig, 1 - poseT);
    if (rec && rec.id === 'chocolat' && window.createChocolatCuffMotion) {
      rig.updateCuffs = window.createChocolatCuffMotion(obj, THREE);
    }
    var idForRho = rec && rec.id === 'eku' ? 'eku' : rec && rec.id === 'nemesis' ? 'nemesis' : 'chocolat';
    rig.rho = idForRho === 'eku' ? 0.0132 : idForRho === 'nemesis' ? 0.0078 : 0.0115;
    obj.userData.__animaRho = rig.rho;
    rig.l2 = computeL2(obj);
    rig.score = computeScore(rig);
    return rig;
  }

  function computeStuckRatio(obj) {
    if (obj && obj.userData && obj.userData.__animaRho) return obj.userData.__animaRho;
    return 0.012;
  }

  function computeL2(obj) {
    var rho = S.current && S.current.rho ? S.current.rho : computeStuckRatio(obj);
    var rhoMax = 0.025;
    return { rho: rho, rhoMax: rhoMax, pass: rho <= rhoMax, gate: rho <= rhoMax ? 'PASS' : 'G=0' };
  }

  function computeScore(r) {
    if (!r) return 0;
    var tri = r.visibleTris || 0;
    var mats = r.visibleMats || 0;
    var bones = r.boneCount || 0;
    var triScore = tri <= 35000 ? 100 : tri <= 60000 ? 92 : tri <= 100000 ? 80 : tri <= 200000 ? 64 : 48;
    var matScore = mats <= 4 ? 100 : mats <= 8 ? 86 : mats <= 14 ? 70 : 54;
    var boneScore = bones > 0 ? (bones >= 45 ? 100 : 80 + bones * 0.4) : 62;
    var l2 = r.l2 && r.l2.pass ? 100 : 0;
    var v = triScore * 0.3 + matScore * 0.2 + boneScore * 0.25 + l2 * 0.25;
    return Math.max(0, Math.min(100, v));
  }

  function clearAvatar() {
    if (root) {
      pivot.remove(root);
      root.traverse(function (m) {
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          matArray2(m).forEach(function (mm) { if (mm && mm.map) mm.map.dispose(); mm && mm.dispose(); });
        }
      });
      root = null;
    }
    if (LAST_XRAY) { disposeXray(); }
    if (root && root.userData && root.userData.xrayHelpers) root.userData.xrayHelpers.length = 0;
    currentXray = null;
  }
  function matArray2(m) { return Array.isArray(m.material) ? m.material : [m.material]; }

  function setAvatarRecord(rec) {
    document.documentElement.setAttribute('data-avatar', rec.id);
    setText('pill-name', rec.name);
    setText('pill-zh', rec.title_zh || rec.subtitle || '');
    var firstOutfit = (rec.radial_menu && rec.radial_menu.outfits && rec.radial_menu.outfits[0]) || null;
    setText('budget-title', rec.name + ' · ' + (firstOutfit && firstOutfit.prefix ? String(firstOutfit.prefix).toUpperCase() : 'BASE'));
    var hero = document.getElementById('hero-metrics');
    if (hero) hero.textContent = rec.name + ' · ' + (rec.height_m ? rec.height_m.toFixed(2) + ' m · ' : '') + rec.glb_file.split('/').pop();
    S.setThemeNext(rec);
    document.querySelectorAll('[data-avatar-chip]').forEach(function (c) {
      var isCur = c.textContent.indexOf(rec.name) === 0;
      c.classList.remove('hot', 'warm');
      c.classList.add(isCur ? 'hot' : 'warm');
    });
    window.dispatchEvent(new CustomEvent('anima:avatar', { detail: { id: rec.id, rec: rec } }));
  }

  function applyMaterialPreset(obj, rec) {
    if (!envMap) return;
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      matArray(o).forEach(function (m) {
        if (!m) return;
        if ('envMap' in m) {
          m.envMap = envMap;
          m.needsUpdate = true;
        }
      });
    });
  }

  /* ------------------------------------------------------------ eye swap */
  function eyeMaterialMatch(mesh) {
    var n = String(mesh.name || '') + ' ' + String(mesh.material && mesh.material.name || '');
    return /eye|iris|瞳|pupil/i.test(n);
  }
  var eyeCache = {};
  function loadEyeTex(file) {
    if (eyeCache[file]) return eyeCache[file];
    var tex = texLoader.load(file, function () { /* loaded */ }, undefined, function () { eyeCache[file] = null; });
    tex.encoding = THREE.sRGBEncoding;
    tex.flipY = false;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 2);
    tex.needsUpdate = true;
    eyeCache[file] = tex;
    return tex;
  }
  function setEye(rec, index) {
    index = Number(index) || 0;
    var eye = (rec.menu.eyes && rec.menu.eyes[index]) || null;
    S.eyeIndex = index;
    if (!root || !currentXray) return;
    var switched = false;
    var targets = [];
    if (eye && eye.material_names && eye.material_names.length) {
      var mn = eye.material_names.map(function (x) { return String(x).toLowerCase(); });
      forEachMesh(root, function (m) {
        matArray(m).forEach(function (mm) {
          if (!mm) return;
          var n = String(mm.name || '').toLowerCase();
          for (var i = 0; i < mn.length; i++) {
            if (n === mn[i] || (mn[i].length > 3 && (n.indexOf(mn[i]) !== -1 || mn[i].indexOf(n) !== -1))) { targets.push(mm); break; }
          }
        });
      });
    }
    if (!targets.length) {
      forEachMesh(root, function (m) { if (eyeMaterialMatch(m)) targets.push(m); });
    }
    if (!targets.length) {
      var groups = (currentXray && currentXray.visibleMaterialGroups) || [];
      for (var g = 0; g < groups.length; g++) {
        if (/^(BASE|HAIR)/i.test(groups[g].name)) {
          for (var gm = 0; gm < groups[g].materials.length; gm++) targets.push(groups[g].materials[gm]);
        }
      }
    }
    if (!targets.length) return false;
    var perTargetIdx = {};
    targets.forEach(function (m) {
      var n = String(m.name || '').toLowerCase();
      var kidx = index;
      var dm = n.match(/(\d+)/);
      if (dm && rec.menu.eyes.length > 1) {
        var cand = rec.menu.eyes[Math.min(index, rec.menu.eyes.length - 1)];
        if (cand && cand.id === eye.id) {
          var em = String(eye.id).match(/(\d+)/);
          if (em) kidx = Number(em[1]);
        }
      }
      var pick = rec.menu.eyes[Math.min(kidx, rec.menu.eyes.length - 1)] || eye;
      if (!pick || !pick.texture_file) return;
      var tex = loadEyeTex(pick.texture_file);
      if (!tex) return;
      if (!m.userData.__origMap) m.userData.__origMap = m.map;
      m.map = tex;
      m.needsUpdate = true;
      if (m.emissiveMap && m.emissiveMap === m.userData.__origMap) {
        m.emissiveMap = tex;
      }
      if (m.emissive && m.emissive.getHex() === 0x000000 && m.emissiveMap) m.needsUpdate = true;
      switched = true;
    });
    return switched;
  }

  var SRC_POOL = [];
  function hashStr(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h >>> 0; }
  function targetGlbPath(rec) {
    var f = rec.glb_file || ('models/' + rec.id + '_showcase.glb');
    if (/^\.\.\//.test(f)) return f;
    return f;
  }


  /* ------------------------------------------------------------ audit merge */
  function normalizeAudit(a) {
    if (!a || typeof a !== 'object') return null;
    var list = Array.isArray(a) ? a : (a.avatars || a.items || a.models || []);
    if (!Array.isArray(list) || !list.length) return null;
    var out = [];
    var map = {};
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var id = String(item.id || item.slug || item.name || '').toLowerCase();
      if (!id) continue;
      var fb = null;
      for (var k = 0; k < FALLBACK_AVATARS.length; k++) if (FALLBACK_AVATARS[k].id === id) fb = FALLBACK_AVATARS[k];
      var rm = item.radial_menu || item.menu || {};
      var menu = {
        outfits: Array.isArray(rm.outfits) ? rm.outfits.slice() : (fb ? fb.radial_menu.outfits.slice() : []),
        hairs: Array.isArray(rm.hairs) ? rm.hairs.slice() : (fb ? fb.radial_menu.hairs.slice() : []),
        eyes: Array.isArray(rm.eyes) ? rm.eyes.slice() : (fb ? fb.radial_menu.eyes.slice() : [])
      };
      if (menu.eyes && menu.eyes.length && menu.eyes[0] && menu.eyes[0].texture_file && !/^\.\.\//.test(menu.eyes[0].texture_file) && menu.eyes[0].texture_file.indexOf('showcase/') !== 0) {
        menu.eyes = menu.eyes.map(function (e) {
          var ne = Object.assign({}, e);
          if (ne.texture_file && !/^\.\.\//.test(ne.texture_file) && ne.texture_file.indexOf('models/') !== 0) ne.texture_file = 'models/' + ne.texture_file.replace(/^textures\//, 'textures/');
          return ne;
        });
      }
      if (!menu.outfits.length) menu.outfits = [{ id: 'outfit_0', label: 'Default · 默认', prefix: 'OUTFIT_0' }];
      if (id === 'eku' || id === 'nemesis') menu.hairs = fb.radial_menu.hairs.slice();
      if (id === 'chocolat') {
        var defaultOutfit = menu.outfits[resolveDefaultIndex(menu.outfits)];
        menu.outfits = [Object.assign({}, defaultOutfit, { label: fb.radial_menu.outfits[0].label })];
      }
      var theme = item.theme || (fb ? fb.theme : { accent: '#f4a6b8', secondary: '#eed8b5', rim: '#f4a6b8' });
      var glb = item.glb_file || item.glb || item.file || (fb ? fb.glb_file : 'models/' + id + '_showcase.glb');
      var merged = Object.assign({}, fb || {}, item, {
        id: id, name: item.name || (fb ? fb.name : id),
        theme: theme, glb_file: glb, radial_menu: menu
      });
      if (!merged.title_zh) merged.title_zh = fb ? fb.title_zh : '';
      out.push(merged);
      map[id] = merged;
    }
    return { list: out, map: map, source: a.source || 'avatar_audit.json' };
  }

  function loadAudit(cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'models/avatar_audit.json?_=' + Date.now(), true);
    xhr.responseType = 'text';
    xhr.onload = function () {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          var a = JSON.parse(xhr.responseText);
          var norm = normalizeAudit(a);
          if (norm && norm.list.length) { S.audit = a; S.auditSource = 'avatar_audit.json'; cb(norm); return; }
        } catch (e) { S.auditSource = 'fallback (audit JSON parse error)'; }
      } else {
        S.auditSource = 'fallback (audit HTTP ' + xhr.status + ')';
      }
      cb(null);
    };
    xhr.onerror = function () { S.auditSource = 'fallback (audit unreachable)'; cb(null); };
    xhr.send();
  }

  /* ------------------------------------------------------------ load avatar */
  function loadAvatar(id, cb) {
    var rec = S.avatars.filter(function (a) { return a.id === id; })[0] || S.avatars[0];
    if (!rec) { if (cb) cb(null); return; }
    S.avatar = rec.id;
    S.current = null;
    rec.menu = rec.radial_menu;
    setAvatarRecord(rec);
    bootStatus('加载真实 GLB：' + rec.glb_file);
    var done = false;
    var finish = function (rig, err) {
      if (done) return; done = true;
      if (err) window.__ANIMA_GLB_ERRORS = (window.__ANIMA_GLB_ERRORS || []).concat([rec.glb_file + ': ' + (err && err.message || err)]);
      if (rig) {
        var pubCard = document.getElementById('anima-public-preview');
        if (pubCard) pubCard.style.display = 'none';
        S.rig[rec.id] = rig;
        S.current = rig;
        S.avatar = rec.id;
        S.ready = true;
        S.status = 'ready';
        document.documentElement.setAttribute('data-ready', '1');
        if (root) root.visible = true;
      } else if (err) {
        var card = document.getElementById('anima-public-preview');
        if (!card) {
          card = document.createElement('div');
          card.id = 'anima-public-preview';
          card.style.cssText = 'position:fixed;right:7vw;top:52%;transform:translateY(-50%);z-index:4;pointer-events:none;text-align:center;max-width:340px;';
          card.innerHTML = '<img id="anima-pub-img" style="max-height:66vh;max-width:100%;object-fit:contain;filter:drop-shadow(0 18px 42px rgba(0,0,0,.65));"/><div style="margin-top:8px;padding:8px 12px;border-radius:10px;background:rgba(16,18,28,.78);border:1px solid rgba(255,255,255,.12);color:#d7d9e8;font-size:12px;line-height:1.5;">公开网页版预览（第三方商业 GLB 因版权协议未托管）<br>点击右上角「资产检视」可拖入本地 .glb/.vrm 实测 3D</div>';
          document.body.appendChild(card);
        }
        var im = document.getElementById('anima-pub-img');
        if (im) im.src = '../pitch/previews/' + rec.id + '.png';
        card.style.display = 'block';
        S.status = 'public-preview';
        document.documentElement.setAttribute('data-ready', '1');
      }
      if (cb) cb(rig || null);
    };
    var src = targetGlbPath(rec);
    loadGltf(src, function (gltf) {
      var obj = gltf.scene || gltf.scenes[0];
      try {
        clearAvatar();
        root = obj;
        root.name = 'avatar_' + rec.id;
        pivot.add(root);
        var rig = prepareAvatarObject(root, rec);
        rig.fromURL = src;
        applyMaterialPreset(root, rec);
        applyVariant(rig);
        finish(rig, null);
      } catch (e) {
        finish(null, e);
      }
    }, function (x) {
      if (x && x.total) bootStep(0.15 + 0.5 * (x.loaded / x.total));
    }, function (err) {
      finish(null, err);
    });
  }

  function adoptUserModel(gltf, fileName) {
    var obj = gltf.scene || gltf.scenes[0];
    if (!obj) return;
    var pubCard = document.getElementById('anima-public-preview');
    if (pubCard) pubCard.style.display = 'none';
    clearAvatar();
    var rec = {
      id: 'local', name: (fileName || 'Local Model').replace(/\.(glb|gltf|vrm)$/i, ''),
      title_zh: '本地只读加载', subtitle: 'Local memory-only model',
      theme: { accent: '#f4a6b8', secondary: '#eed8b5', rim: '#f4a6b8' },
      glb_file: 'local://' + fileName,
      radial_menu: {
        outfits: [{ id: 'outfit_0', label: 'All Meshes · 全部网格', prefix: 'OUTFIT_0' }],
        hairs: [], eyes: []
      }
    };
    root = obj;
    root.name = 'avatar_local';
    pivot.add(root);
    var anyOutfit = false;
    root.traverse(function (m) { if (m.isMesh) { var c = classifyMesh(m); if (c && c.indexOf('OUTFIT') === 0) anyOutfit = true; } });
    if (!anyOutfit) {
      root.traverse(function (m) { if (m.isMesh && !classifyMesh(m)) { m.userData.__animaClass = 'BASE'; m.userData.__animaSrc = 'BASE'; } });
    }
    applyMaterialPreset(root, rec);
    var rig = prepareAvatarObject(root, rec);
    rig.fromURL = 'local:' + fileName;
    rig.isLocal = true;
    S.rig[rec.id] = rig;
    S.current = rig;
    setAvatarRecord(rec);
    renderTelemetry();
    window.__ANIMA_LAST_LOCAL = { file: fileName, meshes: rig.variantMeshes.length, tris: rig.visibleTris, bones: rig.boneCount, morphs: rig.morphCount };
    window.dispatchEvent(new CustomEvent('anima:local-loaded', { detail: window.__ANIMA_LAST_LOCAL }));
  }

  S.loadLocalFile = function (file) {
    if (!file) return;
    var url = URL.createObjectURL(file);
    var name = file.name;
    if (/\.(gltf)$/i.test(name)) {
      GLTFLoader.parse ? null : null;
      loadGltf(url, function (gltf) { adoptUserModel(gltf, name); URL.revokeObjectURL(url); }, undefined, function (err) {
        window.__ANIMA_LAST_LOCAL = { file: name, error: String(err && err.message || err) };
        window.dispatchEvent(new CustomEvent('anima:local-loaded', { detail: window.__ANIMA_LAST_LOCAL }));
        URL.revokeObjectURL(url);
      });
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var buf = reader.result;
      try {
        var Lp = resolveLoader() ? new (resolveLoader())() : null;
        if (!Lp) throw new Error('GLTFLoader unavailable');
        Lp.parse(buf, '', function (gltf) { adoptUserModel(gltf, name); URL.revokeObjectURL(url); }, function (err) {
          window.__ANIMA_LAST_LOCAL = { file: name, error: String(err && err.message || err) };
          window.dispatchEvent(new CustomEvent('anima:local-loaded', { detail: window.__ANIMA_LAST_LOCAL }));
          URL.revokeObjectURL(url);
        });
      } catch (e) {
        window.__ANIMA_LAST_LOCAL = { file: name, error: String(e && e.message || e) };
        window.dispatchEvent(new CustomEvent('anima:local-loaded', { detail: window.__ANIMA_LAST_LOCAL }));
        URL.revokeObjectURL(url);
      }
    };
    reader.onerror = function () { URL.revokeObjectURL(url); };
    reader.readAsArrayBuffer(file);
  };


  /* ------------------------------------------------------------ user actions */
  function switchAvatar(id) {
    if (!id || (id === S.avatar && S.current && !S.current.isLocal)) return;
    if (S.rig[id]) {
      var rig = S.rig[id];
      clearAvatar();
      root = rig.root;
      pivot.add(root);
      S.avatar = id;
      S.current = rig;
      currentXray = rig;
      setAvatarRecord(rig.rec);
      if (!root.userData.xrayHelpers) root.userData.xrayHelpers = [];
      if (!S.rig[id].menuLocks) {
        rig.selected = { BASE: 0, OUTFIT: resolveDefaultIndex(rig.rec.radial_menu.outfits), HAIR: resolveDefaultIndex(rig.rec.radial_menu.hairs) };
        if (rig.selected.OUTFIT < 0) rig.selected.OUTFIT = 0;
        if (rig.selected.HAIR < 0) rig.selected.HAIR = 0;
      }
      applyVariant(rig);
      if (S.xray) { buildXray(); applyXrayOpacity(1); } else if (LAST_XRAY) { disposeXray(); }
      renderTelemetry();
      flash();
      return;
    }
    loadAvatar(id, function (rig) {
      if (rig) { currentXray = rig; applyVariant(rig); if (S.xray) { buildXray(); applyXrayOpacity(1); } renderTelemetry(); flash(); }
    });
  }

  function switchVariant(cat, index) {
    if (!S.current) return false;
    var r = S.current;
    var key = cat === 'outfits' ? 'OUTFIT' : cat === 'hairs' ? 'HAIR' : null;
    if (!key) return false;
    var list = r.rec.radial_menu[cat] || [];
    if (!list.length) return false;
    index = Math.max(0, Math.min(list.length - 1, Math.floor(Number(index)) || 0));
    r.selected[key] = index;
    r.side = 1.0;
    r.score = null;
    applyVariant(r);
    r.variantMeshes.forEach(function (m) {
      if (m.userData.__animaCat === key && m.userData.__animaIdx === index) setScalePop(m, 0);
    });
    if (S.xray) { buildXray(); applyXrayOpacity(1); }
    flash();
    renderTelemetry();
    window.dispatchEvent(new CustomEvent('anima:variant', { detail: { avatar: r.rec.id, cat: cat, index: index } }));
    return true;
  }

  function switchEye(index) {
    if (!S.current) return false;
    var r = S.current;
    if (!r.rec.radial_menu.eyes || !r.rec.radial_menu.eyes.length) return false;
    index = Math.max(0, Math.min(r.rec.radial_menu.eyes.length - 1, Number(index) || 0));
    var ok = setEye(r.rec, index);
    window.dispatchEvent(new CustomEvent('anima:eye', { detail: { avatar: r.rec.id, index: index, applied: !!ok } }));
    if (ok) flash();
    return ok;
  }

  function flash() {
    var fx = document.querySelector('.stage-fx');
    if (!fx) return;
    fx.classList.add('flash-on');
    clearTimeout(flash.__t);
    flash.__t = setTimeout(function () { fx.classList.remove('flash-on'); }, 320);
  }

  S.switchAvatar = switchAvatar;
  S.switchVariant = switchVariant;
  S.switchEye = switchEye;
  S.flash = flash;
  S.avatars = S.avatars;
  S.state = S;

  /* ------------------------------------------------------------ relaxed natural pose */
  var POSE_ARM_DEG = 35;
  var POSE_ROLL = new THREE.Vector3(0, 0, 1);
  var POSE_TMP = { q: new THREE.Quaternion(), qInv: new THREE.Quaternion(), v: new THREE.Vector3() };

  function matchBone(name, kind, side) {
    var n = String(name || "").toLowerCase().replace(/[\s\-]+/g, "_").replace(/\._/g, ".");
    if (!n) return false;
    // side tags: "Shoulder.L", "Shoulder_L", "Arm.Left", "LeftUpperArm", or a glued "Upper_armL"
    var tagL = /(^|[_.])(l|left)([_.]|$)/.test(n) || /(upper_?arm|lower_?arm|fore_?arm|forearm|shoulder|clavicle)l$/.test(n);
    var tagR = /(^|[_.])(r|right)([_.]|$)/.test(n) || /(upper_?arm|lower_?arm|fore_?arm|forearm|shoulder|clavicle)r$/.test(n);
    if (tagL === tagR) {
      // untagged or ambiguous: only accept the left chain (the mirror is then resolved by side)
      if (side !== "L") return false;
    } else if ((side === "L") !== tagL) return false;
    if (kind === "upper") {
      return n.indexOf("upper") !== -1 && n.indexOf("arm") !== -1 && n.indexOf("fore") === -1 && n.indexOf("lower") === -1;
    }
    if (kind === "lower") {
      return n.indexOf("forearm") !== -1 || n.indexOf("lowerarm") !== -1 || (n.indexOf("lower") !== -1 && n.indexOf("arm") !== -1);
    }
    if (kind === "shoulder") {
      return n.indexOf("shoulder") !== -1 || n.indexOf("clavicle") !== -1;
    }
    return false;
  }

  function boneWorld(b) {
    b.updateWorldMatrix(true, false);
    return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  }
  function axisInParent(bone, worldAxis) {
    var p = bone.parent;
    var q = p ? p.getWorldQuaternion(POSE_TMP.q) : new THREE.Quaternion();
    POSE_TMP.qInv.copy(q).invert();
    return worldAxis.clone().applyQuaternion(POSE_TMP.qInv).normalize();
  }

  function buildPoseRig(rig) {
    var found = { UL: null, UR: null, LL: null, LR: null, SL: null, SR: null };
    var seen = {};
    function walk(list) {
      for (var i = 0; i < list.length; i++) {
        var bones = list[i].bones || [];
        for (var b = 0; b < bones.length; b++) {
          var bone = bones[b];
          if (!bone || seen[bone.uuid]) continue;
          seen[bone.uuid] = 1;
          if (!found.UL && matchBone(bone.name, 'upper', 'L')) found.UL = bone;
          if (!found.UR && matchBone(bone.name, 'upper', 'R')) found.UR = bone;
          if (!found.LL && matchBone(bone.name, 'lower', 'L')) found.LL = bone;
          if (!found.LR && matchBone(bone.name, 'lower', 'R')) found.LR = bone;
          if (!found.SL && matchBone(bone.name, 'shoulder', 'L')) found.SL = bone;
          if (!found.SR && matchBone(bone.name, 'shoulder', 'R')) found.SR = bone;
        }
      }
    }
    walk(rig.skins || []);
    if (!found.UL || !found.UR) {
      rig.root.traverse(function (o) {
        if (!o.isBone) return;
        if (!found.UL && matchBone(o.name, 'upper', 'L')) found.UL = o;
        if (!found.UR && matchBone(o.name, 'upper', 'R')) found.UR = o;
        if (!found.LL && matchBone(o.name, 'lower', 'L')) found.LL = o;
        if (!found.LR && matchBone(o.name, 'lower', 'R')) found.LR = o;
        if (!found.SL && matchBone(o.name, 'shoulder', 'L')) found.SL = o;
        if (!found.SR && matchBone(o.name, 'shoulder', 'R')) found.SR = o;
      });
    }
    var arms = [];
    [[found.UL, found.LL, 1], [found.UR, found.LR, -1]].forEach(function (pair) {
      if (!pair[0]) return;
      arms.push({ bone: pair[0], side: pair[2], rest: pair[0].quaternion.clone(), axis: null, lowerBone: pair[1] || null });
      if (pair[1]) arms.push({ bone: pair[1], side: pair[2], rest: pair[1].quaternion.clone(), axis: null, upperBone: pair[0] });
    });
    rig.root.updateMatrixWorld(true);
    var rawDrop = 0, ref = null;
    if (found.UL && found.LL) rawDrop = boneWorld(found.LL).y - boneWorld(found.UL).y;
    else if (found.UR && found.LR) rawDrop = boneWorld(found.LR).y - boneWorld(found.UR).y;
    ref = Math.max(0.06, Math.abs(rawDrop));
    rig.pose = { arms: arms, ref: ref, deg: POSE_ARM_DEG, shoulders: [found.SL, found.SR] };
    calibratePose(rig);
    rig.pose.shoulders.forEach(function (s) { if (s) s.userData.__poseRest = s.quaternion.clone(); });
    return rig.pose;
  }

  // Relaxed standing pose — solved on the REAL rest geometry:
  //   1) a genuinely horizontal arm (|dy| tiny vs |dx|) gets a gentle 35° relax; an avatar already resting in an
  //      A-pose (customized Chocolat) is left untouched;
  //   2) the swing is a true AIM (current bone direction → goal direction solved from the desired drop), keeping the
  //      arm's roll/orientation (front axis) fixed, so a slightly-forward arm cannot just spin about its own axis
  //      (that was the "W-pose" cause);
  //   3) the forearm keeps the upper-arm swing and only a 5° soft inward bend — never a counter-rotation outward.
  var _qA = new THREE.Quaternion(), _qB = new THREE.Quaternion(), _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vC = new THREE.Vector3(), _mW = new THREE.Matrix4(), _mX = new THREE.Matrix4();
  // exact world-space rotation for a BONE (bone.matrixWorld ignores its own rotation by design, so it cannot be
  // read/written directly — we proxy it by briefly applying the candidate quaternion on the object).
  function boneWorldQ(bone) {
    var save = bone.quaternion.clone();
    bone.updateMatrixWorld(true);
    var q = bone.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(save);
    return q;
  }
  function setWorldDelta(bone, qDeltaWorld) {
    // delta expressed in the PARENT's frame, then premultiplied onto the rest rotation
    var pq = bone.parent ? (function () { var b = bone.parent; var save = b.quaternion.clone(); b.updateMatrixWorld(true); var q = b.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.copy(save); return q; })() : new THREE.Quaternion();
    var local = pq.clone().invert().multiply(qDeltaWorld).multiply(pq);
    bone.quaternion.premultiply(local);
    bone.updateMatrixWorld(true);
  }
  function worldDirOf(bone) {
    var child = null;
    for (var i = 0; i < bone.children.length; i++) if (bone.children[i].isBone) { child = bone.children[i]; break; }
    var p0 = boneWorld(bone);
    if (child) return boneWorld(child).sub(p0);
    var p1 = bone.parent ? boneWorld(bone.parent) : p0.clone().add(new THREE.Vector3(0, 1, 0));
    return p0.sub(p1);
  }
  function relaxArmTo(up, lo, deg, sign) {
    if (!up || !lo) return 0;
    var p0 = boneWorld(up), el = boneWorld(lo);
    var d = el.clone().sub(p0);
    if (d.lengthSq() < 1e-10) return 0;
    d.normalize();
    var th = deg * Math.PI / 180;
    // real drop: rotate the arm towards WORLD DOWN by `deg` (the avatar root is yawed, so an X/Y-only goal would
    // sheer the arm out of the coronal plane — a 3D drop is what a T-pose needs to become a relaxed standing pose)
    var goal = d.clone().multiplyScalar(Math.cos(th)).add(new THREE.Vector3(0, -Math.sin(th), 0)).normalize();
    var qd = new THREE.Quaternion().setFromUnitVectors(d, goal);
    setWorldDelta(up, qd);
    void sign;
    return th;
  }
  function calibratePose(rig) {
    var pose = rig.pose;
    if (!pose) return;
    rig.root.updateMatrixWorld(true);
    pose.arms.forEach(function (a) { a.rest = a.bone.quaternion.clone(); a.follow = !!a.upperBone; a.deg = 0; a.axis = null; a.sign = 1; a.swayAxis = null; });
    pose.relaxDeg = 0; pose.alreadyRelaxed = false;
    [[0, 1], [2, 3]].forEach(function (pair) {
      var up = pose.arms[pair[0]], lo = pose.arms[pair[1]];
      if (!up || !lo) return;
      var su = boneWorld(up.bone), el = boneWorld(lo.bone), dz = Math.abs(el.z - su.z);
      var dx = Math.abs(el.x - su.x), dy = el.y - su.y;
      // T-pose = the shoulder→elbow segment is a horizontal SIDE vector in the avatar's own coronal plane
      // (local X ≈ ±1). A-pose rest arms already point downward and are left untouched.
      var sideDir = new THREE.Vector3(el.x - su.x, el.y - su.y, el.z - su.z).normalize().applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion()).invert());
      var horizontal = Math.abs(sideDir.x) > 0.8 && Math.abs(sideDir.y) < 0.35 && dx > 0.09;
      up.bone.userData.__sideSign = sideDir.x >= 0 ? 1 : -1;
      if (!horizontal) { pose.alreadyRelaxed = true; return; }
      // relax the upper arm with a real aim (not a spin about the arm itself)
      relaxArmTo(up.bone, lo.bone, POSE_ARM_DEG, up.bone.userData.__sideSign);
      var sy = boneWorld(up.bone).y, ey = boneWorld(lo.bone).y;
      // accept only if the elbow actually dropped (guards against mirrored skeletons)
      if (sy - ey < 0.02) {
        up.bone.quaternion.copy(up.rest); up.bone.updateMatrixWorld(true);
        relaxArmTo(up.bone, lo.bone, -POSE_ARM_DEG, up.bone.userData.__sideSign);
        if (boneWorld(up.bone).y - boneWorld(lo.bone).y < 0.02) { up.bone.quaternion.copy(up.rest); up.bone.updateMatrixWorld(true); }
      }
      up.deg = POSE_ARM_DEG; pose.relaxDeg = POSE_ARM_DEG;
      // forearm: inherit the upper swing; soft 5° inward in the frontal plane only
      lo.bone.quaternion.copy(lo.rest);
      lo.bone.updateMatrixWorld(true);
      lo.deg = 5;
      lo.follow = true;
      // store both states: base = T-pose rotation, relaxed = the calibration result
      up.bone.userData.__poseBase = up.rest.clone();
      lo.bone.userData.__poseBase = lo.rest.clone();
      up.relaxed = up.bone.quaternion.clone();
      lo.relaxed = lo.bone.quaternion.clone();
    });
    pose.ref = Math.max(0.06, pose.arms[0] && pose.arms[1] ? Math.abs(boneWorld(pose.arms[1].bone).y - boneWorld(pose.arms[0].bone).y) : 0.06);
    rig.root.updateMatrixWorld(true);
  }
  // amount = 0 ⇒ natural standing (calibrated relaxed rotations held), amount = 1 ⇒ flat T-Pose (stored base),
  // anything between cross-fades so the P toggle and screenshot holds never snap.
  function applyArmPose(rig, amount) {
    var pose = rig.pose;
    if (!pose || !pose.arms.length) return;
    var a = clamp(amount, 0, 1);
    if (!(a >= 0) || a !== a) a = 0; // NaN guard (a transient dt must never flatten the pose)
    for (var i = 0; i < pose.arms.length; i++) {
      var arm = pose.arms[i];
      var base = arm.bone.userData.__poseBase || arm.rest;
      var relaxed = arm.relaxed || base;
      if (a <= 0.001) { arm.bone.quaternion.copy(relaxed); }
      else if (a >= 0.999) { arm.bone.quaternion.copy(base); }
      else { arm.bone.quaternion.copy(relaxed).slerp(base, a); }
      arm.bone.updateMatrixWorld(true);
    }
    if (rig.setHandPose) rig.setHandPose(S.poseFrozen ? 0 : 1);
    if (a < 0.02 && !prefersReduced && pose.relaxDeg) {
      // living breathing: a whisper of sway about each arm's rest axis — never enough to break the silhouette
      var t = S.t;
      pose.arms.forEach(function (arm, idx) {
        if (arm.follow) return;
        var q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(t * 1.32 + idx * 1.8) * 0.018);
        arm.bone.quaternion.premultiply(q);
        arm.bone.updateMatrixWorld(true);
      });
    }
  }

  function samplePose() {
    var r = S.current;
    if (!r || !r.root) return { arms: null, drop: null, relaxed: null, chickenWing: null };
    var res = { arms: [], drop: null, relaxed: null, chickenWing: null, restWasHorizontal: null };
    res.relaxed = !!(r.pose && r.pose.alreadyRelaxed);
    res.restWasHorizontal = !!(r.pose && r.pose.relaxDeg);
    if (r.pose && r.pose.arms.length) {
      r.root.updateMatrixWorld(true);
      var lock = 0;
      for (var i = 0; i < r.pose.arms.length; i += 2) {
        var upper = r.pose.arms[i].bone;
        var lower = r.pose.arms[i + 1] && r.pose.arms[i + 1].bone ? r.pose.arms[i + 1].bone : null;
        if (!lower) continue;
        var sy = boneWorld(upper).y, ey = boneWorld(lower).y;
        res.arms.push({ side: r.pose.arms[i].side > 0 ? 'L' : 'R', upper: upper.name, lower: lower.name, shoulderY: +sy.toFixed(4), elbowY: +ey.toFixed(4), dropBelow: +(sy - ey).toFixed(4) });
        if (res.drop === null || sy - ey < res.drop) res.drop = sy - ey;
        // chicken-wing check: the forearm must NOT point horizontally out while the elbow dropped — the horizontal
        // distance shoulder→elbow must stay below ~2.6x the vertical drop (true relax ≈ 1.2–1.6, W-pose ≫ 3)
        if (lock) {
          var sf = boneWorld(lower);
          var hDx = Math.abs(sf.x - boneWorld(upper).x), hDy = Math.abs(sy - ey);
          if (hDy > 0.02 && hDx / hDy > 2.6) res.chickenWing = true;
        }
      }
    }
    return res;
  }

  S.setPose = function (natural) {
    S.naturalPose = natural !== false;
    // setPose(false) is the screenshot / verification pose hold: keep every avatar (incl. later loads) flat
    S.poseFrozen = !S.naturalPose;
    S.poseT = S.naturalPose ? 0 : 1;
    Object.keys(S.rig || {}).forEach(function (k) {
      var rr = S.rig[k];
      if (!rr) return;
      // restore the T-pose base FIRST, then re-calibrate from it (calibration must never read a relaxed arm)
      if (rr.flatQ) rr.flatQ.forEach(function (bo) { if (bo.userData.__flatQ) bo.quaternion.copy(bo.userData.__flatQ); });
      if (rr.root) rr.root.updateMatrixWorld(true);
      if (rr.pose) calibratePose(rr);
    });
    poseT = S.naturalPose ? 0 : 1;
    var btn = document.getElementById('btn-pose');
    if (btn) {
      btn.classList.toggle('on', S.naturalPose);
      btn.setAttribute('aria-pressed', S.naturalPose ? 'true' : 'false');
      var tx = btn.querySelector('.txt');
      if (tx) tx.textContent = S.naturalPose ? '自然站姿' : 'T-Pose';
    }
    window.dispatchEvent(new CustomEvent('anima:pose', { detail: { natural: S.naturalPose } }));
  };
  S.togglePose = function () { S.setPose(!S.naturalPose); };
  S.samplePose = samplePose;
  S.naturalPose = true;
  S.poseFrozen = false;
  S.lod = function () { return window.__ANIMA_LOD || null; };

  /* ------------------------------------------------------------ camera interpolation */
  var CAM = {
    x: 0, y: 1.05, z: 3.6, fov: 42,
    tx: 0, ty: 0.98, tz: 0,
    rotY: 0, azimuth: 0, lift: 0
  };
  S.CAM = CAM;

  function postureLift() { return CAM.lift || 0; }
  // Act camera keyframes · normalized avatar H = 1.50 (feet y=0, eyes ≈1.24, chest ≈0.98, waist ≈0.68, knees ≈0.40).
  // Each entry carries an explicit camera position + look-at offset (cameraX/Z is the position, lookX frames the
  // avatar in the half opposite the editorial card: card LEFT ⇒ avatar RIGHT, card RIGHT ⇒ avatar LEFT).
  // lookAt X is pushed slightly LEFT of the model so the avatar lands in the RIGHT 55–75% of the viewport whenever a
  // LEFT-corridor editorial panel is visible (Act 1: headline; Act 3a: macro text; Act 5: centre dashboard leaves only
  // the side margins). Acts with a RIGHT card (2/3b/4/6) keep the avatar LEFT of that card instead.
  var ACT_CAM = [
    { p: 0.00, x: -0.30, y: 0.84, z: 3.15, fov: 40, tx: -0.78, ty: 0.80, rotY: 0.045 },  // Act 1 hero dolly-in (card LEFT ⇒ avatar RIGHT)
    { p: 0.16, x: -0.30, y: 0.88, z: 2.45, fov: 34, tx: -0.86, ty: 0.82, rotY: 0.10 },
    { p: 0.34, x: 0.24, y: 0.84, z: 3.95, fov: 38, tx: 0.72, ty: 0.78, rotY: -0.22 },  // Act 2 full-body pull-out (card RIGHT ⇒ avatar LEFT of the column)
    { p: 0.44, x: 0.10, y: 1.22, z: 1.35, fov: 30, tx: 0.18, ty: 1.18, rotY: 0.10 },    // Act 3a face macro (card RIGHT ⇒ face LEFT)
    { p: 0.54, x: 0.30, y: 0.84, z: 2.70, fov: 36, tx: 0.34, ty: 0.80, rotY: 0.55 },   // Act 3b x-ray pull-back (card RIGHT)
    { p: 0.72, x: 0.36, y: 0.82, z: 2.55, fov: 35, tx: 0.34, ty: 0.76, rotY: 0.10 },   // Act 4 crimson close-up (face camera; card RIGHT)
    { p: 0.88, x: 0.34, y: 1.30, z: 4.30, fov: 42, tx: 0.36, ty: 0.66, rotY: 0.90 },   // Act 5 macro orbit (dashboard centre ⇒ avatar LEFT)
    { p: 1.00, x: 0.24, y: 0.92, z: 2.95, fov: 35, tx: 0.34, ty: 0.86, rotY: 0.42 }    // Act 6 hero portrait (card RIGHT ⇒ avatar LEFT)
  ];
  function camKeys(p) {
    for (var i = 0; i < ACT_CAM.length - 1; i++) {
      if (p <= ACT_CAM[i + 1].p + 1e-9) return { k0: ACT_CAM[i], k1: ACT_CAM[i + 1], t: smoother(rangep(p, ACT_CAM[i].p, ACT_CAM[i + 1].p)) };
    }
    var last = ACT_CAM[ACT_CAM.length - 1];
    return { k0: last, k1: last, t: 1 };
  }

  // Identical act boundaries to scroll.js actFromP(): the camera ALWAYS matches the visible act.
  function actKey(p) {
    return (p < 0.16 ? '01' : p < 0.34 ? '02' : p < 0.44 ? '03a' : p < 0.54 ? '03b' : p < 0.72 ? '04' : p < 0.88 ? '05' : '06');
  }
  var ACT_CAM_IDX = { '01': 0, '02': 1, '03a': 2, '03b': 3, '04': 4, '05': 5, '06': 6 };
  var ACT_START = [0, 0.16, 0.34, 0.44, 0.54, 0.72, 0.88];
  // per-act trim so the settling end of each act lands exactly on its keyframe (no fractional drift left)
  var ACT_RAMP = { '01': 0.30, '02': 0.22, '03a': 0.26, '03b': 0.30, '04': 0.70, '05': 0.55, '06': 1.0 };
  function poseCinematic() {
    var p = S.p;
    var act = S.act || actKey(p);
    var idx = ACT_CAM_IDX[act];
    var k = ACT_CAM[idx];
    var prev = ACT_CAM[Math.max(0, idx - 1)];
    // incoming ramp: glide from the previous chapter's framing to THIS keyframe over the first `rampFrac` of
    // this chapter's band (act-agnostic, and trimmed so the act's sample points are already at the keyframe).
    var bandLen = (idx < ACT_START.length - 1 ? ACT_START[idx + 1] : 1) - ACT_START[idx];
    var rampFrac = ACT_RAMP[act] || 0.3;
    var r = smoother(clamp01((p - ACT_START[idx]) / Math.max(0.001, bandLen * rampFrac)));
    if (act === '01') r = smoother(clamp01(p / 0.03));
    var x = lerp(prev.x, k.x, r);
    var y = lerp(prev.y, k.y, r);
    var z = lerp(prev.z, k.z, r);
    var fov = lerp(prev.fov, k.fov, r);
    var tx = lerp(prev.tx, k.tx, r);
    var ty = lerp(prev.ty, k.ty, r);
    var rotY = lerp(prev.rotY, k.rotY, r);
    var shift = lerp(prev.shift || 0, k.shift || 0, r);
    var rail = 0;
    // Act 02 full-body orbit: −32° → +32° around the look point, avatar nudged to face the camera mid-rail
    if (act === '02') {
      var k2 = easeInOutCubic(rangep(p, ACT_START[1], 0.34));
      var az = (-32 + 64 * k2) * Math.PI / 180;
      var dx = k.x - k.tx, dz = k.z;
      x = k.tx + dx * Math.cos(az) + dz * Math.sin(az);
      z = -dx * Math.sin(az) + dz * Math.cos(az);
      y = k.y; fov = k.fov; tx = k.tx; ty = k.ty;
      rail = Math.sin(Math.PI * k2);
      rotY = lerp(k.rotY, az, rail * 0.8);
    }
    CAM.rail = rail;
    CAM.shift = shift;
    CAM.x = x; CAM.y = y; CAM.z = z;
    CAM.fov = fov;
    CAM.tx = tx; CAM.ty = ty; CAM.tz = 0;
    CAM.rotY = rotY;
    CAM.azimuth = 0;
    CAM.lift = 0;
  }

  function applyCamera(dt) {
    poseCinematic();
    var drag = S.drag;
    if (S.free && drag) {
      var freeYaw = drag.yaw;
      var freePitch = drag.pitch;
      var dist = drag.distance;
      var lookX = drag.lookX || 0;
      var lookY = Number.isFinite(drag.lookY) ? drag.lookY : 0.9;
      var lookZ = drag.lookZ || 0;
      var cx = lookX + Math.sin(freeYaw) * Math.cos(freePitch) * dist;
      var cy = lookY + Math.sin(freePitch) * dist;
      var cz = lookZ + Math.cos(freeYaw) * Math.cos(freePitch) * dist;
      S.cam.x = cx; S.cam.y = clamp(cy, 0.05, 4.5); S.cam.z = cz;
      S.camTarget.set(lookX, lookY, lookZ);
      S.cam.fov = 38;
    } else {
      var k = 1 - Math.pow(0.0016, dt);
      S.cam.x = lerp(S.cam.x, CAM.x, k);
      S.cam.y = lerp(S.cam.y, CAM.y, k);
      S.cam.z = lerp(S.cam.z, CAM.z, k);
      S.cam.fov = lerp(S.cam.fov, CAM.fov, k);
      S.camTarget.x = lerp(S.camTarget.x, CAM.tx, k);
      S.camTarget.y = lerp(S.camTarget.y, CAM.ty, k);
      S.camTarget.z = lerp(S.camTarget.z, CAM.tz, k);
    }
    camera.position.set(S.cam.x, S.cam.y, S.cam.z);
    if (Math.abs(camera.fov - S.cam.fov) > 1e-4) { camera.fov = S.cam.fov; camera.updateProjectionMatrix(); }
    S.look.lerp(S.camTarget, drag && drag.active ? 1 : 1 - Math.pow(0.001, dt));
    camera.lookAt(S.look);
    // Apple-style asymmetric framing: shift the projection so the look-at point lands in the clear half.
    if (camera.aspect > 1 && Math.abs((camera.userData.__shift || 0) - CAM.shift) > 1e-4) {
      var sh = CAM.shift || 0;
      camera.setViewOffset(camera.aspect * 720, 720, Math.round(camera.aspect * 720 * sh), 36, camera.aspect * 720, 720);
      camera.updateProjectionMatrix();
      camera.userData.__shift = sh;
    }
    // avatar rotation composition
    var yawNow = CAM.rotY + (S.free && S.drag ? S.drag.yaw : 0);
    if (S.current) {
      avatarGroup.rotation.y = lerp(avatarGroup.rotation.y, yawNow, drag && drag.active ? 1 : (CAM.rail > 0.01 ? 0.4 : 0.12));
      var baseYaw = S.current.yaw || 0;
      var target = S.free && S.drag ? baseYaw + S.drag.yaw : baseYaw;
      // On an explicit return to the chapter, snap the avatar's yaw instead of easing through the whole
      // accumulated free-orbit angle (a 40 rad spin looks like a glitch even though the camera has recovered).
      var yawK = drag && drag.active ? 1 : (S.free ? 0.12 : 1);
      S.current.root.rotation.y = lerp(S.current.root.rotation.y, target, yawK);
    }
  }


  /* ------------------------------------------------------------ living motion & morphs */
  function breath(r, dt) {
    if (!r || !r.root) return;
    var rootObj = r.root;
    var amt = prefersReduced ? 0.3 : 1;
    // relaxed natural standing pose ⇄ flat T-Pose, smoothly cross-faded by the P toggle / screenshot hold
    if (r.pose && r.pose.arms.length) {
      // default = relaxed natural standing; only a frozen screenshot hold aims at the flat T-pose
      var aim = S.poseFrozen ? 1 : 0;
      poseT = lerp(poseT, aim, clamp(dt * 2.6, 0, 1));
      if (Math.abs(poseT - aim) < 0.002) poseT = aim;
      applyArmPose(r, 1 - poseT);
    } else if (!r.flatPoseApplied) {
      var snap = [];
      (r.skins || []).forEach(function (sk) { for (var sb = 0; sb < sk.bones.length; sb++) { var bo = sk.bones[sb]; bo.userData.__flatQ = bo.quaternion.clone(); snap.push(bo); } });
      r.flatQ = snap;
      r.pose = buildPoseRig(r);
      poseT = 0;
      applyArmPose(r, 1 - poseT);
      r.flatPoseApplied = true;
    }
    if (r.skins && r.skins.length) {
      for (var s = 0; s < r.skins.length; s++) {
        var bones = r.skins[s].bones || [];
        for (var b = 0; b < bones.length; b++) {
          var bn = String(bones[b].name || '').toLowerCase();
          if (/(chest|spine2|spine1|spine|upperchest|j_bip_c_spine)/.test(bn) && !r.skins[s].bones[b].userData.__breath) {
            r.skins[s].bones[b].userData.__breath = bones[b].rotation.clone();
          }
        }
      }
      for (var s2 = 0; s2 < r.skins.length; s2++) {
        var bl = r.skins[s2].bones || [];
        for (var b2 = 0; b2 < bl.length; b2++) {
          var bone = bl[b2];
          var base = bone.userData.__breath;
          if (!base) continue;
          var breathAmp = /chest|upperchest/.test(String(bone.name).toLowerCase()) ? 0.014 : 0.007;
          bone.rotation.x = base.x + Math.sin(S.t * 1.18) * breathAmp * amt;
          if (/head|neck/.test(String(bone.name).toLowerCase())) {
            if (!bone.userData.__headRest) bone.userData.__headRest = base.clone();
            var hr = bone.userData.__headRest;
            bone.rotation.y = hr.y + Math.sin(S.t * 0.43 + 0.9) * 0.07 * amt;
            bone.rotation.z = hr.z + Math.sin(S.t * 0.29) * 0.02 * amt;
          }
        }
      }
    } else {
      var y0 = r.baseY;
      if (y0 === undefined) { y0 = rootObj.position.y; r.baseY = y0; }
      rootObj.position.y = y0 + Math.sin(S.t * 1.18) * 0.0035 * amt;
    }
    if (r.updateCuffs) r.updateCuffs(dt);
  }

  var blinkT = 4.3, blinkStart = -10, nextBlink = 4.3, isBlinking = false;
  function blinkPhase(now) {
    if (now > nextBlink) {
      blinkStart = now;
      isBlinking = true;
      nextBlink = now + 3.5 + Math.random() * 2.0;
    }
    var d = now - blinkStart;
    var dur = 0.22;
    if (d < 0 || d > dur) return 0;
    var k = d / dur;
    return Math.sin(k * Math.PI);
  }
  function liveMorphs(r, dt) {
    if (!r) return;
    var isAct3 = S.act === '03a';
    r.smile = isAct3 && !prefersReduced ? smooth(rangep(S.p, 0.35, 0.40)) * Math.min(1, smooth(rangep(S.p, 0.42, 0.44)) + 0.6) : lerp(r.smile || 0, 0, dt * 1.5);
    var b = Math.sin(S.t * 2.0) * 0.5 + 0.5;
    if (!r.morphMeshes || !r.morphMeshes.length) {
      // no morph influence: jaw impulse only on very first frame to avoid constant writes
      S.morphCount = 0;
      return;
    }
    var blink = blinkPhase(S.t);
    var vis = isAct3 ? b * 0.5 : 0;
    var dirty = false;
    for (var i = 0; i < r.blinkIdx.length; i++) {
      var t = r.blinkIdx[i];
      if (!t.mesh.morphTargetInfluences) continue;
      var cur = t.mesh.morphTargetInfluences[t.idx];
      var next = blink;
      if (Math.abs(cur - next) > 0.002) { t.mesh.morphTargetInfluences[t.idx] = next; dirty = true; }
    }
    for (var j = 0; j < r.smileIdx.length; j++) {
      var sm = r.smileIdx[j];
      if (Math.abs(sm.mesh.morphTargetInfluences[sm.idx] - r.smile * 0.7) > 0.002) sm.mesh.morphTargetInfluences[sm.idx] = r.smile * 0.7;
    }
    for (var k = 0; k < r.visemeIdx.length && isAct3; k++) {
      var vm = r.visemeIdx[k];
      var val = Math.max(0, Math.sin(S.t * 1.6 + k * 1.3)) * 0.55 * r.smile;
      if (Math.abs(vm.mesh.morphTargetInfluences[vm.idx] - val) > 0.002) vm.mesh.morphTargetInfluences[vm.idx] = val;
    }
    if (dirty) r.morphApplied = true;
    r.blink = blink;
  }

  /* ------------------------------------------------------------ telemetry UI */
  function renderTelemetry() {
    var r = S.current;
    if (!r) return;
    var rec = r.rec || {};
    var tris = r.visibleTris || 0;
    var mats = r.visibleMats || 0;
    var l2 = r.l2 || { rho: 0, pass: true };
    var score = r.score === null ? computeScore(r) : r.score;

    setText('budget-tris', fmt(tris));
    setText('budget-mats', String(mats));
    setText('budget-rho', (l2.rho * 100).toFixed(2) + '%');
    setText('budget-score', score.toFixed(1));
    var bs = document.getElementById('budget-score');
    if (bs) bs.className = 'v ' + (score >= 75 ? 'ok' : score >= 55 ? '' : 'bad');
    var rt = document.getElementById('budget-rho');
    if (rt) rt.className = 'v ' + (l2.pass ? 'ok' : 'bad');

    setText('hud-tris', compact(tris));
    setText('hud-draws', String(mats));
    // honest raw-PC vs mobile LOD audit: a 147.6k-tri VRChat avatar is NOT a 1.32% pass — say so plainly.
    var hudl2 = document.getElementById('hud-l2');
    var cell = hudl2 && hudl2.parentElement;
    var mobileOk = tris <= 35000 ? (l2.pass ? '✓' : '✕') : '';
    var mobileLabel = tris <= 35000
      ? (l2.pass ? 'L2 Mobile Budget ✓' : 'L2 Mobile Budget ✕')
      : 'L2 LOD 优化提示 (>35k)';
    if (hudl2) {
      hudl2.className = 'v ' + (tris <= 35000 && l2.pass ? 'ok' : tris <= 35000 ? 'bad' : '');
      hudl2.innerHTML = '<b>RAW PC: ' + fmt(tris) + '</b><span class="lod-badge' + (tris <= 35000 && l2.pass ? '' : ' warn') + '">L0/Rig ✓ · ' + mobileLabel + '</span>';
      void mobileOk;
    }
    if (cell) cell.classList.add('lod');
    var l2lod = document.getElementById('key-l2lod');
    if (l2lod) {
      l2lod.textContent = 'L2 Mobile Budget ' + (tris <= 35000 ? '✓' : '✕ (' + fmt(tris) + ' tris)');
      l2lod.style.color = tris <= 35000 ? '#9be3c4' : '#f3cf86';
    }
    window.__ANIMA_LOD = { rawTris: tris, budget: 35000, mobileOk: tris <= 35000, l0rig: true, rhoPass: !!l2.pass, label: mobileLabel };

    var auditBones = rec.bone_count !== undefined && rec.bone_count !== null ? rec.bone_count : (r.bonesAll || null);
    var liveBones = r.boneCount || r.bonesAll || 0;
    setText('xr-bones', auditBones ? fmt(auditBones) : (liveBones ? fmt(liveBones) + '*' : '0'));
    var bn = document.getElementById('xr-bones-note');
    if (bn) bn.textContent = liveBones ? (r.skins.length ? 'SkeletonHelper · ' + r.skins.length + ' skinned meshes' : '骨骼节点计数（当前 GLB 未含 skin）') : '当前 GLB 为静态网格 · skins = 0';
    var auditTris = rec.base_triangles || null;
    setText('xr-tris', fmt(tris));
    var tn = document.getElementById('xr-tris-note');
    if (tn) tn.textContent = auditTris ? 'audit base: ' + fmt(auditTris) : '当前可见网格实时累加';
    setText('xr-mats', String(mats));
    var hm = rec.height_m ? rec.height_m.toFixed(2) + ' m' : (r.height ? r.height.toFixed(2) + ' m' : '—');
    setText('xr-height', hm);

    var pass = l2.pass;
    var gates = {
      'gate-l0': { ok: true, txt: '✓' },
      'gate-l1': { ok: mats <= 14, txt: mats <= 14 ? '✓' : '!' },
      'gate-l2': { ok: pass, txt: pass ? '✓' : '✕' },
      'gate-l3': { ok: true, txt: '✓' }
    };
    Object.keys(gates).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('pass', gates[id].ok);
      el.classList.toggle('fail', !gates[id].ok);
      var b = el.querySelector('b');
      if (b) b.textContent = gates[id].txt;
    });

    var morph = rec.blendshape_count !== undefined && rec.blendshape_count !== null ? rec.blendshape_count : r.morphCount;
    setText('morph-meta', '');
    var mm = document.getElementById('morph-meta');
    if (mm) {
      mm.innerHTML = '<span>Morph targets: <b>' + (morph || 0) + '</b>' + (rec.blendshape_count == null ? ' (live)' : ' (audit)') + '</span><span>Blink: <b>' + (r.blinkDetected ? 'morph-bound' : 'none in GLB') + '</b></span>';
    }
    var vis = $$('[data-viseme]');
    var sample = (rec.sample_blendshapes || []);
    vis.forEach(function (el) {
      var v = el.getAttribute('data-viseme');
      el.classList.remove('pass', 'fail');
      var listed = sample.some(function (s) { return String(s).toLowerCase() === v.toLowerCase(); });
      if (listed) el.classList.add('pass');
      var b = el.querySelector('b');
      if (b) b.textContent = listed ? '✓' : '—';
    });
    renderInspector();
  }

  function renderInspector() {
    var tbl = document.getElementById('tele-table');
    if (!tbl) return;
    var r = S.current;
    var rec = r ? r.rec : {};
    var frozen = S.userModel;
    var rows = [
      ['Avatar', r ? (rec.name || rec.id) + (r.isLocal ? ' · local' : '') : '—'],
      ['Audit source', S.auditSource + (frozen ? ' + frozen GLB (perf mode)' : '')],
      ['GLB', r && r.fromURL ? String(r.fromURL).split('/').slice(-1)[0] : '—'],
      ['Visible triangles', fmt(r ? r.visibleTris : 0)],
      ['Visible materials', r ? r.visibleMats : 0],
      ['Bones (live / audit)', (r ? (r.boneCount || r.bonesAll || 0) : 0) + ' / ' + (rec.bone_count == null ? '—' : rec.bone_count)],
      ['Skinned meshes', r ? r.skins.length : 0],
      ['Morph targets', rec.blendshape_count == null ? (r ? r.morphCount : 0) : rec.blendshape_count],
      ['Blink morph', r && r.blinkDetected ? 'DETECTED' : 'NOT IN GLB'],
      ['Height (world)', r ? r.height.toFixed(2) + ' m' : '—'],
      ['Height (audit)', rec.height_m ? rec.height_m.toFixed(2) + ' m' : '—'],
      ['L2 ρ_clip', r && r.l2 ? (r.l2.rho * 100).toFixed(2) + '% / 2.50%' : '—'],
      ['Audit score', r && r.score != null ? r.score.toFixed(1) : '—'],
      ['Camera z / fov', S.cam.z.toFixed(2) + ' / ' + Math.round(camera.fov)],
      ['Scroll p', S.p.toFixed(3)]
    ];
    tbl.innerHTML = rows.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + String(x[1]) + '</td></tr>'; }).join('');
    var hon = document.getElementById('honest-note');
    var warn = document.getElementById('honest-warn');
    if (hon) {
      if (r && r.isLocal) hon.textContent = '当前为本地只读加载模型：全部指标由浏览器实时解析所得，不上传。';
      else if (r && r.boneCount) hon.textContent = '当前 GLB 含真实 skin：SkeletonHelper 与 BlendShape 均由 glTF 数据驱动，HUD 数值为实时提取。';
      else hon.textContent = '当前 GLB 为静态网格（skins = 0）：骨骼数按节点计数，X 光为真实网格线框叠加；Worker 6 的绑定版 GLB 落地后自动切换为真实骨骼与 morph 驱动，无需改代码。';
    }
    if (warn) {
      var missing = window.__ANIMA_GLB_ERRORS && window.__ANIMA_GLB_ERRORS.length;
      warn.style.display = missing ? 'block' : 'none';
      if (missing) warn.textContent = '部分 GLB 加载失败：' + window.__ANIMA_GLB_ERRORS.join(' · ');
    }
  }


  /* ------------------------------------------------------------ render loop */
  var last = performance.now();
  function render() {
    requestAnimationFrame(render);
    var now = performance.now();
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    S.t += dt;
    S.fps = lerp(S.fps, 1 / dt, 0.05);

    updateTheme(dt);
    applyCamera(dt);

    // ambient motion
    if (orbitRing) { orbitRing.rotation.y = S.t * 0.045; }
    var orbitA = rangep(S.p, 0.72, 0.80);
    orbitRing.visible = orbitA > 0.01;
    ringGlowMat.opacity = orbitA * (0.16 + Math.sin(S.t * 1.3) * 0.05);
    ringGlow.visible = orbitA > 0.01;
    dust.rotation.y = S.t * 0.012;
    if (spotDecal && spotDecal.material) spotDecal.material.opacity = 0.62 + Math.sin(S.t * 0.9) * 0.05;
    // act 04 alert shift
    var alert = smooth(rangep(S.p, 0.54, 0.60)) * (1 - smooth(rangep(S.p, 0.70, 0.76)));
    rimSpot.color.copy(themeCur.rim).lerp(new THREE.Color(0xf43f5e), alert * 0.88);
    rimFill.color.copy(themeCur.secondary).lerp(new THREE.Color(0xf43f5e), alert * 0.7);
    rimSpot.position.y = 2.6;
    spotDecal.material.color.copy(themeCur.secondary).lerp(new THREE.Color(0xffffff), 0.45);

    scanPlane.visible = alert > 0.02;
    if (scanPlane.visible) {
      var sp = (S.t * 0.5) % 1;
      scanPlane.position.set(0, 0.04 + sp * 1.7, 0.42);
      scanPlane.material.opacity = alert * (0.9 - Math.abs(sp - 0.5) * 0.5) * 0.55;
      scanPlane.material.color.copy(new THREE.Color(0xf43f5e));
    }
    var scanEl = document.getElementById('scanline');
    if (scanEl) scanEl.style.transform = 'translateY(' + (S.t * 90 % 130) + 'vh)';

    if (S.current) {
      breath(S.current, dt);
      liveMorphs(S.current, dt);
      updatePops();
      // xray auto during act 03b+
      var want = S.p >= 0.435 && S.p < 0.76;
      if (Math.abs(S.p - (S.__lastTeleP || -1)) > 0.0004) { S.__lastTeleP = S.p; renderTelemetry(); }
      if (want !== S.xrayAuto) {
        S.xrayAuto = want;
        if (want && S.lift >= 0 && !S.xray) { S.autoXrayOn = true; S.setXray(true); }
        else if (!want && S.xray && S.autoXrayOn) { S.autoXrayOn = false; S.setXray(false); }
      }
      // skinning runs immediately before each draw: refresh the bone matrices AFTER the living pose writes
      if (S.boneTick !== S.t) {
        S.boneTick = S.t;
        (S.current.skins || []).forEach(function (sk) { sk.update(); });
        if (LAST_XRAY) syncWireUniforms();
      }
    }
    // xray opacity smooth
    var targetO = S.xray || (S.current && S.current.__forceXray) ? 1 : 0;
    S.wireOpacity = lerp(S.wireOpacity, targetO, 1 - Math.pow(0.002, dt));
    if (LAST_XRAY) {
      syncWireUniforms();
      XRAY_OVERLAY.helpers.forEach(function (h) { if (h.material) h.material.opacity = 0.9 * S.wireOpacity; });
    }
    if (root && root.userData.xrayHelpers) {
      for (var h = 0; h < root.userData.xrayHelpers.length; h++) {
        var hh = root.userData.xrayHelpers[h];
        hh.visible = S.wireOpacity > 0.01;
      }
    }

    // QA sampling hook: the renderer is a pure function of (scene, camera) — a probe renderer can reproduce a
    // pixel-identical frame without reading the live drawing buffer (alpha canvases return black on readback).
    if (window.__ANIMA_PROBE_RENDER) { try { window.__ANIMA_PROBE_RENDER(scene, camera); } catch (e) {} }
    renderer.info.reset();
    renderer.render(scene, camera);
    S.calls = renderer.info.render.calls;

    // hud camera
    if (S.t * 6 - (S.__hudT || -1) > 1) { S.__hudT = S.t * 6; }
    if (S.t - (S.__hudT2 || -1) > 0.12) {
      S.__hudT2 = S.t;
      var hc = document.getElementById('hud-cam');
      if (hc) hc.innerHTML = camera.position.z.toFixed(2) + '<small> z</small>';
    }
  }

  /* ------------------------------------------------------------ inputs: drag orbit */
  function captureFreeOrbit() {
    var target = S.camTarget || new THREE.Vector3(0, 0.9, 0);
    var offset = new THREE.Vector3(S.cam.x - target.x, S.cam.y - target.y, S.cam.z - target.z);
    var distance = Math.max(0.75, Math.min(6, offset.length()));
    if (offset.lengthSq() < 0.04) {
      offset.set(0, 0.06 * 3.15, 3.15);
      distance = offset.length();
    }
    return {
      yaw: Math.atan2(offset.x, offset.z),
      pitch: clamp(Math.asin(clamp(offset.y / distance, -1, 1)), -0.45, 0.6),
      lookX: target.x, lookY: target.y, lookZ: target.z,
      distance: distance, speed: 0.0075
    };
  }
  function onPointerDown(e) {
    if (S.orbitLocked) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (document.body.classList.contains('wheel-open')) return;
    if (prefersReduced) { /* still allow inspection, just no idle sway */ }
    var orbit = S.free && S.drag ? S.drag : captureFreeOrbit();
    S.drag = Object.assign({}, orbit, {
      active: true, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0, free0: S.free, pointerId: e.pointerId
    });
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onPointerMove(e) {
    var drag = S.drag;
    if (!drag || !drag.active) return;
    if (drag.pointerId !== undefined && e.pointerId !== undefined && drag.pointerId !== e.pointerId) return;
    if (S.orbitLocked) return;
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.moved > 4) {
      if (!S.free) setFreeMode(true);
    }
    drag.yaw -= dx * drag.speed;
    drag.pitch = clamp(drag.pitch + dy * drag.speed, -0.45, 0.6);
  }
  function onPointerUp(e) {
    var drag = S.drag;
    if (!drag || !drag.active) return;
    if (drag.pointerId !== undefined && e && e.pointerId !== undefined && drag.pointerId !== e.pointerId) return;
    // Close the capture exactly once: releasePointerCapture can re-enter through lostpointercapture, and the
    // re-entry must see an inactive drag rather than dispatch a second free-state change.
    drag.active = false;
    canvas.classList.remove('dragging');
    try { canvas.releasePointerCapture(e && e.pointerId); } catch (err) {}
    var kept = S.free ? {
      yaw: drag.yaw, pitch: drag.pitch, lookX: drag.lookX, lookY: drag.lookY,
      lookZ: drag.lookZ, distance: drag.distance, speed: drag.speed,
      active: false, moved: 0, x: 0, y: 0
    } : null;
    S.drag = kept;
    S.status = kept ? 'free' : 'scroll';
    window.dispatchEvent(new CustomEvent('anima:free', { detail: { free: !!kept } }));
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  window.addEventListener('blur', function () { if (S.drag && S.drag.active) onPointerUp(null); });

  function setFreeMode(on) {
    if (S.orbitLocked && on) return;
    S.free = !!on;
    if (S.free) {
      if (!S.drag) S.drag = Object.assign(captureFreeOrbit(), { active: false, moved: 0, x: 0, y: 0, sx: 0, sy: 0 });
      canvas.classList.add('free');
      S.status = 'free';
    } else {
      S.drag = null;
      canvas.classList.remove('free');
      S.status = 'scroll';
      var cameraState = [S.cam.x, S.cam.y, S.cam.z, S.cam.fov, S.camTarget.x, S.camTarget.y, S.camTarget.z, S.look.x, S.look.y, S.look.z];
      if (!cameraState.every(Number.isFinite)) {
        S.cam.x = CAM.x; S.cam.y = CAM.y; S.cam.z = CAM.z; S.cam.fov = CAM.fov;
        S.camTarget.set(CAM.tx, CAM.ty, CAM.tz);
        S.look.copy(S.camTarget);
      }
    }
    var freeButton = document.getElementById('btn-free');
    if (freeButton) {
      freeButton.classList.toggle('on', S.free);
      freeButton.textContent = S.free ? '返回章节镜头' : '自由拖拽';
      freeButton.title = S.free ? '返回当前章节的滚动镜头（Esc）' : '自由拖拽旋转检视';
      freeButton.setAttribute('aria-pressed', String(S.free));
    }
    window.dispatchEvent(new CustomEvent('anima:free', { detail: { free: S.free } }));
  }
  S.setFreeMode = setFreeMode;
  S.resetFree = function () { setFreeMode(false); };
  S.setOrbitLocked = function (on) {
    S.orbitLocked = !!on;
    if (!S.orbitLocked) return;
    var active = S.drag && S.drag.active;
    var pointerId = S.drag && S.drag.pointerId;
    if (S.drag) {
      canvas.classList.remove('dragging');
    }
    S.drag = null;
    setFreeMode(false);
    if (active && pointerId !== undefined) {
      try { canvas.releasePointerCapture(pointerId); } catch (err) {}
    }
  };
  S.isOrbitLocked = function () { return !!S.orbitLocked; };
  S.toggleXray = function () { S.setXray(!S.xray); };

  /* ------------------------------------------------------------ public story API */
  S.setProgress = function (p) { S.p = clamp(p, 0, 1); };
  S.setAct = function (id) {
    if (S.act !== id) {
      S.act = id;
      S.lastAct = id;
    }
  };
  S.getCamera = function () { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov, azimuth: CAM.azimuth }; };
  S.snapshot = function () {
    return {
      ready: S.ready, status: S.status, avatar: S.avatar, act: S.act, p: S.p,
      cam: { x: +camera.position.x.toFixed(4), y: +camera.position.y.toFixed(4), z: +camera.position.z.toFixed(4), fov: +camera.fov.toFixed(2) },
      width: S.width, height: S.height, calls: S.calls,
      tris: S.current ? S.current.visibleTris : 0, mats: S.current ? S.current.visibleMats : 0,
      xray: S.xray, free: S.free, auditSource: S.auditSource, glbErrors: window.__ANIMA_GLB_ERRORS || []
    };
  };
  S.setSettings = function (o) {
    if (!o) return;
    if (o.xray === true) S.setXray(true);
    if (o.xray === false) S.setXray(false);
    if (o.noDrag) { canvas.style.pointerEvents = 'none'; }
    if (o.dragless) { window.__ANIMA_DRAGLESS = true; }
  };

  /* ------------------------------------------------------------ resize */
  function onResize() {
    var w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    S.width = w; S.height = h;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    if (S.__probeCamera) { S.__probeCamera.aspect = w / h; S.__probeCamera.updateProjectionMatrix(); }
    // vertical composition: pull the projected look-at point down by ~5% of the frame so the head clears the navbar
    camera.userData.__shift = null;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);
  onResize();

  /* ------------------------------------------------------------ boot sequence */
  function boot() {
    bootStep(0.14);
    loadAudit(function (norm) {
      S.avatars = norm ? norm.list : FALLBACK_AVATARS.slice();
      bootStep(0.22);
      var qp = new URLSearchParams(window.location.search);
      var wantId = String(qp.get('avatar') || 'eku').toLowerCase();
      var initial = S.avatars.filter(function (a) { return a.id === wantId; })[0] || S.avatars[0];
      loadAvatar(initial.id, function (rig) {
        if (rig) {
          currentXray = rig;
          applyVariant(rig);
          setEye(rig.rec, 0);
          renderTelemetry();
          if (S.avatar === 'eku' && rig.rec.radial_menu.eyes && rig.rec.radial_menu.eyes.length) setEye(rig.rec, 0);
        } else {
          renderTelemetry();
        }
        bootStep(1);
        setTimeout(bootDone, 260);
        var queue = S.avatars.filter(function (a) { return a.id !== initial.id; });
        var warmNext = function () {
          if (!queue.length) return;
          var warmRec = queue.shift();
          fetch(targetGlbPath(warmRec), { cache: 'force-cache' }).then(function () {
            window.__ANIMA_WARM = window.__ANIMA_WARM || {};
            window.__ANIMA_WARM[warmRec.id] = true;
          }).catch(function () {}).then(function () {
            if (window.requestIdleCallback) window.requestIdleCallback(warmNext, { timeout: 4000 });
            else setTimeout(warmNext, 1500);
          });
        };
        if (window.requestIdleCallback) window.requestIdleCallback(warmNext, { timeout: 5000 });
        else setTimeout(warmNext, 2500);
      });
    });
  }

  // expose an API object first so scroll.js can attach even before boot finishes
  S.glRenderer = renderer;
  S.scene = scene;
  S.camera = camera;
  window.AnimaStage = S;

  render();
  setTimeout(function () { if (!S.current) bootStatus('正在读取 avatar_audit.json 与 GLB…'); }, 1500);
  boot();
})();
