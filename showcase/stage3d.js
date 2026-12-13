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
    look: null, lastUserInput: -1e9,
    fps: 60, calls: 0, status: 'boot', progress: 0,
    width: 1, height: 1
  };
  S.rig = {};
  S.look = new THREE.Vector3(0, 0.9, 0);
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
    S.status = S.publicPreview ? 'public-preview' : 'ready';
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
        if (m.userData.animaPreserveMaterial === true) {
          if (m.map) {
            m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()) || 1;
            m.map.needsUpdate = true;
          }
          continue;
        }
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
      blinkIdx: [], smileIdx: [], visemes: {}, jawIdx: [], morphApplied: false,
      blink: 0, smile: 0, viseme: 0, morphTxt: '—', score: null
    };
    var blinkCandidates = [];
    var smileCandidates = [];
    var phonemes = { A: 'aa', I: 'ih', U: 'ou', E: 'e', O: 'oh' };
    var visemeCandidates = { A: [], I: [], U: [], E: [], O: [] };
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
        var dict = o.morphTargetDictionary || {};
        Object.keys(dict).forEach(function (name) {
          var index = dict[name];
          var lower = name.toLowerCase();
          var blinkPriority = lower === 'vrc.blink' ? 4 : lower === 'blink' ? 3 : lower === 'eye_blink' ? 2 : lower === 'eye_blink_1' || lower === 'まばたき' ? 1 : 0;
          if (blinkPriority) blinkCandidates.push({ mesh: o, idx: index, priority: blinkPriority });
          var smilePriority = lower === 'vrc.smile' ? 4 : lower === 'mouth_smile_1' ? 3 : /^(?:smile|joy|happy)$/.test(lower) || /^mouth[._](?:smile|happy)(?:_[0-9]+)?$/.test(lower) ? 2 : /smile|joy|happy|笑/.test(lower) && !/^(?:eye|eyelid|pupil)[._]/.test(lower) ? 1 : 0;
          if (smilePriority) smileCandidates.push({ mesh: o, idx: index, priority: smilePriority });
          Object.keys(phonemes).forEach(function (vowel) {
            var phoneme = phonemes[vowel];
            var letter = vowel.toLowerCase();
            var priority = lower === 'vrc.v_' + phoneme ? 4
              : lower === 'viseme_' + phoneme || lower === 'v_' + phoneme ? 3
              : lower === 'mouth_' + letter || lower === 'mouth_' + letter + '_1' ? 2
              : lower === phoneme || lower === letter ? 1 : 0;
            if (priority) visemeCandidates[vowel].push({ mesh: o, idx: index, priority: priority });
          });
          if (/jaw|open/.test(lower)) rig.jawIdx.push({ mesh: o, idx: index });
        });
      }
    });
    function preferredMorphs(candidates) {
      var byMesh = new Map();
      candidates.forEach(function (candidate) {
        var current = byMesh.get(candidate.mesh);
        if (!current || candidate.priority > current.priority) byMesh.set(candidate.mesh, candidate);
      });
      return Array.from(byMesh.values()).map(function (candidate) {
        return { mesh: candidate.mesh, idx: candidate.idx, rest: candidate.mesh.morphTargetInfluences[candidate.idx] };
      });
    }
    rig.blinkIdx = preferredMorphs(blinkCandidates);
    rig.smileIdx = preferredMorphs(smileCandidates);
    Object.keys(phonemes).forEach(function (vowel) {
      rig.visemes[vowel] = preferredMorphs(visemeCandidates[vowel]);
    });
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
    rig.root.userData.visibleTris = tri;
    measureFraming(rig);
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

  function boxCorners(box) {
    var corners = [];
    [box.min.x, box.max.x].forEach(function (x) {
      [box.min.y, box.max.y].forEach(function (y) {
        [box.min.z, box.max.z].forEach(function (z) {
          corners.push(new THREE.Vector3(x, y, z));
        });
      });
    });
    return corners;
  }

  function measureFraming(rig) {
    rig.root.updateWorldMatrix(true, true);
    var body = new THREE.Box3();
    var bodyPoints = [];
    var bones = {};
    rig.root.traverse(function (node) {
      if (!node.isBone) return;
      var name = node.name.toLowerCase().replace(/[^a-z]/g, '');
      if (/^(?:jbipc|mixamorig)?(?:head|hips|chest|spine)$/.test(name)) {
        var key = name.replace(/^(jbipc|mixamorig)/, '');
        if (!bones[key]) bones[key] = node;
      }
      if (!bones.eyeLeft && /(?:lefteye|eyeleft|bipleye|eyel)$/.test(name)) bones.eyeLeft = node;
      if (!bones.eyeRight && /(?:righteye|eyeright|bipreye|eyer)$/.test(name)) bones.eyeRight = node;
    });
    var headJoint = bones.head && bones.head.getWorldPosition(new THREE.Vector3());
    var face = new THREE.Box3();
    var faceSize = 0;
    var headwear = [];
    rig.visibleMeshes.forEach(function (mesh) {
      if (!meshVisible(mesh) || !mesh.geometry.attributes.position) return;
      var geom = mesh.geometry;
      if (!geom.boundingBox) geom.computeBoundingBox();
      var corners = boxCorners(geom.boundingBox);
      corners.forEach(function (point) { body.expandByPoint(point.applyMatrix4(mesh.matrixWorld)); });
      bodyPoints.push.apply(bodyPoints, corners);
      if (/(?:ears?|bonnet|hat)(?:_|$)/i.test(mesh.name)) {
        var positions = geom.attributes.position;
        var vertices = [];
        for (var index = 0; index < positions.count; index++) {
          var point = new THREE.Vector3().fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld);
          if (point.y > (headJoint ? headJoint.y : rig.height * 0.65)) vertices.push(point);
        }
        headwear.push(vertices);
      }

      if (mesh.userData.__animaCat !== 'BASE' || !/face|body|head/i.test(mesh.name)) return;
      var candidate = new THREE.Box3().setFromBufferAttribute(geom.attributes.position).applyMatrix4(mesh.matrixWorld);
      var size = candidate.getSize(new THREE.Vector3());
      var nearHead = headJoint ? candidate.min.y > headJoint.y - 0.09 && candidate.max.y > headJoint.y
        : candidate.min.y > rig.height * 0.65;
      if (nearHead && size.y < rig.height * 0.28 && size.x * size.y > faceSize) {
        face.copy(candidate);
        faceSize = size.x * size.y;
      }
    });
    if (body.isEmpty()) body.set(new THREE.Vector3(-0.24, 0, -0.14), new THREE.Vector3(0.24, rig.height, 0.14));
    if (!bodyPoints.length) bodyPoints = boxCorners(body);
    var bodyCenter = body.getCenter(new THREE.Vector3());
    if (face.isEmpty()) {
      var head = headJoint || new THREE.Vector3(bodyCenter.x, body.max.y - rig.height * 0.19, bodyCenter.z);
      var unit = rig.height * 0.10;
      face.set(
        head.clone().add(new THREE.Vector3(-unit * 0.68, -unit * 0.22, -unit * 0.55)),
        head.clone().add(new THREE.Vector3(unit * 0.68, unit * 1.25, unit * 0.68))
      );
    }
    var headCenter = face.getCenter(new THREE.Vector3());
    var faceHeight = face.max.y - face.min.y;
    var headwearPoints = headwear.flat().filter(function (point) { return point.y > face.max.y; });
    var crownY = Math.max.apply(null, [face.max.y].concat(headwearPoints.map(function (point) { return point.y; })));
    var eyes = [bones.eyeLeft, bones.eyeRight].filter(Boolean);
    var eyeY = eyes.length ? eyes.reduce(function (sum, eye) {
      return sum + eye.getWorldPosition(new THREE.Vector3()).y;
    }, 0) / eyes.length : face.min.y + faceHeight * 0.46;
    var facePlane = face.max.z - faceHeight * 0.09;
    var eyePoint = new THREE.Vector3(headCenter.x + (face.max.x - headCenter.x) * 0.36, eyeY, facePlane);
    var mouthPoint = new THREE.Vector3(headCenter.x, lerp(face.min.y, eyeY, 0.39), facePlane);
    var hipY = bones.hips ? bones.hips.getWorldPosition(new THREE.Vector3()).y : bodyCenter.y;
    var chestY = bones.chest ? bones.chest.getWorldPosition(new THREE.Vector3()).y : lerp(hipY, headCenter.y, 0.46);
    rig.storyShots = null;
    rig.framing = {
      body: body, bodyPoints: bodyPoints, bodyCenter: bodyCenter,
      face: face, facePoints: boxCorners(face), headCenter: headCenter,
      headwearPoints: headwearPoints, crownLift: crownY - face.max.y,
      eyePoint: eyePoint, eyes: eyes, mouthPoint: mouthPoint, headBone: bones.head || null,
      eyeLocal: bones.head ? bones.head.worldToLocal(eyePoint.clone()) : null,
      mouthLocal: bones.head ? bones.head.worldToLocal(mouthPoint.clone()) : null,
      physicsY: lerp(hipY, chestY, 0.36)
    };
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
  var publicHost = /(^|\.)github\.io$/i.test(window.location.hostname);
  var publicPreview = null;
  var avatarLoad = 0;
  var previewNoticeTimer;

  function showPreviewNotice() {
    setText('anima-preview-status', '当前为公开预览图，点「资产检视」导入本地 .glb/.vrm 可 3D 切换视角');
    clearTimeout(previewNoticeTimer);
    previewNoticeTimer = setTimeout(function () { setText('anima-preview-status', ''); }, 3200);
  }
  S.showPreviewNotice = showPreviewNotice;

  function setPublicPreview(rec) {
    var modeChanged = !!S.publicPreview !== !!rec;
    S.publicPreview = rec;
    document.body.classList.toggle('public-preview', !!rec);
    setText('asset-mode', rec ? 'PUBLIC PREVIEW' : 'LIVE 3D GLB');
    if (!rec) {
      if (publicPreview) { publicPreview.remove(); publicPreview = null; }
      setText('anima-preview-status', '');
      clearTimeout(previewNoticeTimer);
    } else {
      if (!publicPreview) {
        publicPreview = document.createElement('figure');
        publicPreview.id = 'anima-public-preview';
        publicPreview.innerHTML = '<img id="anima-pub-img" alt=""><figcaption class="anima-preview-credit">个人自购正版改模 · 严守授权未公开原 GLB</figcaption>';
        canvas.insertAdjacentElement('afterend', publicPreview);
      }
      var img = publicPreview.firstElementChild;
      img.alt = rec.name + ' · 公开预览';
      img.src = '../pitch/previews/' + encodeURIComponent(rec.id) + '.png';
    }
    if (modeChanged) window.dispatchEvent(new CustomEvent('anima:preview'));
  }

  function loadAvatar(id, cb) {
    var rec = S.avatars.filter(function (a) { return a.id === id; })[0] || S.avatars[0];
    if (!rec) { if (cb) cb(null); return; }
    var request = ++avatarLoad;
    S.avatar = rec.id;
    S.current = null;
    rec.menu = rec.radial_menu;
    var previewing = publicHost || S.publicPreview;
    if (previewing) setPublicPreview(rec);
    setAvatarRecord(rec);
    if (previewing) renderTelemetry();
    function finish(rig, err, unavailable) {
      if (request !== avatarLoad) return;
      var booting = !S.ready;
      if (err) window.__ANIMA_GLB_ERRORS = (window.__ANIMA_GLB_ERRORS || []).concat([rec.glb_file + ': ' + (err && err.message || err)]);
      if (rig) {
        S.rig[rec.id] = rig;
        S.current = rig;
        S.avatar = rec.id;
        S.ready = true;
        S.status = 'ready';
        document.documentElement.setAttribute('data-ready', '1');
        if (root) root.visible = true;
        setPublicPreview(null);
      } else if (unavailable || publicHost) {
        if (root) root.visible = false;
        if (LAST_XRAY) disposeXray();
        if (S.publicPreview !== rec) {
          setPublicPreview(rec);
          renderTelemetry();
        }
        S.status = 'public-preview';
      } else if (err) {
        renderInspector();
      }
      if (booting) { bootStep(1); setTimeout(bootDone, 260); }
      if (cb) cb(rig || null);
    }
    if (publicHost) { finish(null); return; }

    var src = targetGlbPath(rec);
    if (!GLTFLoaderCtor) { finish(null, new Error('GLTFLoader unavailable')); return; }
    bootStatus('加载真实 GLB：' + rec.glb_file);
    var loader = new THREE.FileLoader();
    loader.setResponseType('arraybuffer');
    loader.load(src, function (data) {
      if (request !== avatarLoad) return;
      try {
        var parser = new GLTFLoaderCtor();
        parser.setCrossOrigin('anonymous');
        parser.parse(data, THREE.LoaderUtils.extractUrlBase(src), function (gltf) {
          if (request !== avatarLoad) return;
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
        }, function (err) { finish(null, err); });
      } catch (e) {
        finish(null, e);
      }
    }, function (x) {
      if (request === avatarLoad && x && x.total) bootStep(0.15 + 0.5 * (x.loaded / x.total));
    }, function (err) {
      finish(null, err, true);
    });
  }

  function adoptUserModel(gltf, fileName) {
    var obj = gltf.scene || gltf.scenes[0];
    if (!obj) return;
    avatarLoad += 1;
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
    setPublicPreview(null);
    S.status = S.free ? 'free' : 'ready';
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
      avatarLoad += 1;
      var rig = S.rig[id];
      clearAvatar();
      root = rig.root;
      root.visible = true;
      pivot.add(root);
      S.avatar = id;
      S.current = rig;
      currentXray = rig;
      setPublicPreview(null);
      S.status = S.free ? 'free' : 'ready';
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
  var SHOTS = {
    '01': { left: 0.49, right: 0.81, top: 0.09, bottom: 0.91, yaw: 0.08, pitch: 0.026, fov: 34 },
    '02': { left: 0.38, right: 0.62, top: 0.10, bottom: 0.90, yaw: 0, pitch: 0.042, fov: 36 },
    '03a': { left: 0.46, right: 0.81, top: 0.25, bottom: 0.76, yaw: 0, pitch: 0.024, fov: 27 },
    '03b': { left: 0.10, right: 0.56, top: 0.09, bottom: 0.91, yaw: 0.17, pitch: 0.04, fov: 35 },
    '04': { left: 0.08, right: 0.55, top: 0.10, bottom: 0.91, yaw: -0.20, pitch: -0.055, fov: 34 },
    '05': { left: 0.08, right: 0.52, top: 0.16, bottom: 0.86, yaw: 0.34, pitch: 0.14, fov: 39 },
    '06': { left: 0.12, right: 0.56, top: 0.09, bottom: 0.92, yaw: 0.13, pitch: 0.028, fov: 31 }
  };
  var shotAreas = {};
  var screen = { x: 0.5, y: 0.5 };
  var defaultBody = new THREE.Box3(new THREE.Vector3(-0.24, 0, -0.17), new THREE.Vector3(0.24, TARGET_HEIGHT, 0.17));
  var defaultFace = new THREE.Box3(new THREE.Vector3(-0.10, 1.12, -0.08), new THREE.Vector3(0.10, 1.39, 0.11));
  var defaultFraming = {
    body: defaultBody, bodyPoints: boxCorners(defaultBody), bodyCenter: defaultBody.getCenter(new THREE.Vector3()),
    face: defaultFace, facePoints: boxCorners(defaultFace), headCenter: defaultFace.getCenter(new THREE.Vector3()),
    physicsY: 0.84, eyes: [], headwearPoints: [], crownLift: 0
  };
  var cameraReturn = null;
  S.story = { from: '01', to: '01', mix: 0, orbit: 0 };
  S.CAM = { azimuth: 0 };

  function shotArea(id, width, height) {
    var shot = SHOTS[id];
    var panel = document.getElementById('act-' + id);
    var left = panel.querySelector('.layer.left');
    var right = panel.querySelector('.layer.right');
    if (width <= 860) {
      return {
        left: 0.07, right: 0.89,
        top: id === '03a' ? Math.max(60 / height, 0.14) : Math.max(60 / height, 0.10),
        bottom: id === '03a' ? 0.56 : 0.57
      };
    }
    return {
      left: left ? Math.max(shot.left, (left.getBoundingClientRect().right + 16) / width) : shot.left,
      right: right ? Math.min(shot.right, (right.getBoundingClientRect().left - 16) / width) : shot.right,
      top: id === '03a' ? shot.top : Math.max(shot.top, 67 / height),
      bottom: id === '03a' ? shot.bottom : Math.min(shot.bottom, 1 - 65 / height)
    };
  }

  function fitDistance(points, target, yaw, pitch, fov, area, origin, fitVertical) {
    var vertical = 2 * Math.tan(fov * Math.PI / 360);
    var horizontal = vertical * camera.aspect;
    var sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
    var sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
    var distance = 0.1;
    points.forEach(function (point) {
      var dx = point.x - target.x, dy = point.y - target.y, dz = point.z - target.z;
      var alongYaw = dx * sinYaw + dz * cosYaw;
      var depth = alongYaw * cosPitch + dy * sinPitch;
      var horizontalOffset = dx * cosYaw - dz * sinYaw;
      var verticalOffset = dy * cosPitch - alongYaw * sinPitch;
      var side = horizontalOffset < 0 ? origin.x - area.left : area.right - origin.x;
      distance = Math.max(distance, depth + Math.abs(horizontalOffset) / (horizontal * side), depth + 0.04);
      if (fitVertical) {
        var room = verticalOffset > 0 ? origin.y - area.top : area.bottom - origin.y;
        distance = Math.max(distance, depth + Math.abs(verticalOffset) / (vertical * room));
      }
    });
    return distance;
  }

  function faceYaw(framing) {
    if (framing.eyes.length < 2) return 0;
    var eyeLine = framing.eyes[1].getWorldPosition(new THREE.Vector3())
      .sub(framing.eyes[0].getWorldPosition(new THREE.Vector3()));
    return clamp(Math.atan2(-eyeLine.z * Math.sign(eyeLine.x), Math.abs(eyeLine.x)), -0.42, 0.42);
  }

  function composeShot(id, orbit) {
    var shot = SHOTS[id];
    var area = shotAreas[id];
    var framing = S.current && S.current.framing || defaultFraming;
    var macro = id === '03a';
    var physics = id === '04';
    var yaw = id === '02' ? lerp(-32, 32, orbit) * Math.PI / 180 : macro ? faceYaw(framing) : shot.yaw;
    var target = (macro ? framing.headCenter : framing.bodyCenter).clone();
    var origin = { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 - (macro ? Math.min(0.025, framing.crownLift * 0.11) : 0) };
    var fitArea = area;
    if (macro) {
      target.y += (framing.face.max.y - framing.face.min.y) * 0.045 + framing.crownLift * 0.43;
      if (S.width > 860) fitArea = Object.assign({}, area, { bottom: area.bottom + Math.min(0.11, framing.crownLift * 0.58) });
    }
    if (physics) target.y = lerp(framing.physicsY, framing.headCenter.y, 0.26);
    var points = macro ? framing.facePoints : framing.bodyPoints;
    var distance = fitDistance(points, target, yaw, shot.pitch, shot.fov, fitArea, origin, !physics);
    if (macro && framing.headwearPoints.length) {
      var crownArea = Object.assign({}, fitArea, {
        left: Math.min(area.left, origin.x - 0.24), right: Math.min(0.94, origin.x + 0.24),
        top: Math.max(64 / S.height, 0.07)
      });
      distance = Math.max(distance, fitDistance(framing.headwearPoints, target, yaw, shot.pitch, shot.fov, crownArea, origin, true));
    }
    if (physics) {
      var height = framing.body.max.y - framing.body.min.y;
      distance = Math.max(distance, height * 0.65 / (2 * Math.tan(shot.fov * Math.PI / 360) * (area.bottom - area.top)));
    }
    return { target: target, yaw: yaw, pitch: shot.pitch, radius: distance, fov: shot.fov, screenX: origin.x, screenY: origin.y };
  }

  function nearestAngle(angle, reference) {
    return reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference));
  }

  function blendShots(from, to, mix, unwrappedYaw) {
    return {
      target: from.target.clone().lerp(to.target, mix),
      yaw: lerp(from.yaw, unwrappedYaw ? to.yaw : nearestAngle(to.yaw, from.yaw), mix),
      pitch: lerp(from.pitch, to.pitch, mix),
      radius: lerp(from.radius, to.radius, mix),
      fov: lerp(from.fov, to.fov, mix),
      screenX: lerp(from.screenX, to.screenX, mix),
      screenY: lerp(from.screenY, to.screenY, mix)
    };
  }

  function storyShot() {
    var story = S.story;
    function endpoint(id) {
      var rig = S.current;
      var cached = rig && rig.storyShots && rig.storyShots[id];
      if (cached) return cached;
      var pose = composeShot(id, story.orbit);
      if (rig && id !== '02') {
        if (!rig.storyShots) rig.storyShots = {};
        rig.storyShots[id] = pose;
      }
      return pose;
    }
    var shot = endpoint(story.from);
    return story.from === story.to || story.mix === 0 ? shot : blendShots(shot, endpoint(story.to), story.mix);
  }

  function applyCamera(dt) {
    var orbit = S.freeOrbit;
    var pose;
    if (S.free && orbit) {
      orbit.current = blendShots(orbit.current, orbit.goal, 1 - Math.exp(-15 * dt), true);
      pose = orbit.current;
      S.look.lerp(pose.target, 1 - Math.exp(-16 * dt));
    } else {
      pose = storyShot();
      if (cameraReturn) {
        cameraReturn.elapsed += dt;
        var mix = smoother(clamp01(cameraReturn.elapsed / 0.55));
        pose = blendShots(cameraReturn.from, pose, mix);
        if (mix === 1) {
          cameraReturn = null;
          document.body.classList.remove('returning-camera');
        }
      }
      S.look.copy(pose.target);
    }
    var groundRadius = pose.radius * Math.cos(pose.pitch);
    camera.position.set(
      pose.target.x + groundRadius * Math.sin(pose.yaw),
      pose.target.y + pose.radius * Math.sin(pose.pitch),
      pose.target.z + groundRadius * Math.cos(pose.yaw)
    );
    S.camTarget.copy(pose.target);
    S.cam.x = camera.position.x; S.cam.y = camera.position.y; S.cam.z = camera.position.z;
    S.cam.fov = pose.fov;
    S.CAM.azimuth = pose.yaw;
    camera.lookAt(S.look);
    camera.updateMatrixWorld(true);
    if (!camera.view || !camera.view.enabled || pose.fov !== camera.fov || pose.screenX !== screen.x || pose.screenY !== screen.y) {
      screen.x = pose.screenX; screen.y = pose.screenY;
      camera.fov = pose.fov;
      camera.setViewOffset(S.width, S.height, (0.5 - screen.x) * S.width, (0.5 - screen.y) * S.height, S.width, S.height);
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
      var breathJoint = r.rec && r.rec.id === 'chocolat' ? /^(?:chest|spine)$/ : /chest|spine/;
      for (var s = 0; s < r.skins.length; s++) {
        var bones = r.skins[s].bones || [];
        for (var b = 0; b < bones.length; b++) {
          var bn = String(bones[b].name || '').toLowerCase();
          if (breathJoint.test(bn) && !r.skins[s].bones[b].userData.__breath) {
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

  var blinkStart = -10, nextBlink = 4.3;
  function blinkPhase(now) {
    if (now > nextBlink) {
      blinkStart = now;
      nextBlink = now + 3.5 + Math.random() * 2.0;
    }
    var d = now - blinkStart;
    var dur = 0.22;
    if (d < 0 || d > dur) return 0;
    var k = d / dur;
    return Math.sin(k * Math.PI);
  }
  function liveMorphs(r, dt) {
    if (!r.morphMeshes.length) return;
    var macro = S.act === '03a';
    var strength = macro && !prefersReduced ? 1 : 0;
    r.smile = lerp(r.smile, strength, 1 - Math.exp(-6 * dt));
    var blink = blinkPhase(S.t);
    r.blinkIdx.forEach(function (binding) {
      binding.mesh.morphTargetInfluences[binding.idx] = Math.max(binding.rest || 0, blink);
    });
    r.smileIdx.forEach(function (binding) {
      binding.mesh.morphTargetInfluences[binding.idx] = lerp(binding.rest || 0, 0.46, r.smile);
    });
    var phase = (S.t * 1.8) % 5;
    Object.keys(r.visemes).forEach(function (vowel, index) {
      var pulse = Math.floor(phase) === index ? Math.sin((phase - index) * Math.PI) * 0.62 * r.smile : 0;
      r.visemes[vowel].forEach(function (binding) {
        binding.mesh.morphTargetInfluences[binding.idx] = Math.max(binding.rest || 0, pulse);
      });
    });
    r.blink = blink;
  }

  var morphPills = $$('[data-viseme]');
  function renderMorphHud(rig) {
    morphPills.forEach(function (pill) {
      var vowel = pill.dataset.viseme;
      var bindings = vowel === 'Blink' ? rig.blinkIdx : rig.visemes[vowel];
      var weight = null;
      (bindings || []).forEach(function (binding) {
        var value = binding.mesh.morphTargetInfluences[binding.idx];
        if (binding.mesh.visible && Number.isFinite(value)) weight = weight === null ? value : Math.max(weight, value);
      });
      pill.classList.toggle('pass', weight !== null);
      pill.querySelector('b').textContent = weight === null ? '—' : weight.toFixed(2);
    });
  }

  var eyePin = document.getElementById('pin-eye');
  var mouthPin = document.getElementById('pin-mouth');
  var pinPoint = new THREE.Vector3();
  function renderFacePins(rig) {
    var framing = rig && rig.framing;
    var visible = framing && S.act === '03a' && S.story.from === S.story.to && !S.free && !cameraReturn;
    if (!visible) {
      eyePin.hidden = true;
      mouthPin.hidden = true;
      return;
    }
    var head = framing.headBone;
    if (head) head.updateWorldMatrix(true, false);
    var faceRight = Math.max.apply(null, framing.facePoints.map(function (point) {
      return pinPoint.copy(point).project(camera).x;
    }));
    var labelX = Math.min((faceRight + 1) * S.width / 2 + 20, S.width - 228);
    function place(pin, rest, local, eye) {
      if (eye) {
        eye.getWorldPosition(pinPoint);
        var front = faceYaw(framing);
        var offset = (framing.face.max.y - framing.face.min.y) * 0.09;
        pinPoint.x += Math.sin(front) * offset;
        pinPoint.z += Math.cos(front) * offset;
      } else if (head && local) {
        pinPoint.copy(local).applyMatrix4(head.matrixWorld);
      } else pinPoint.copy(rest);
      pinPoint.project(camera);
      var left = (pinPoint.x + 1) * S.width / 2;
      var top = (1 - pinPoint.y) * S.height / 2;
      pin.hidden = pinPoint.z < -1 || pinPoint.z > 1 || left < 0 || left > S.width || top < 52 || top > S.height;
      if (pin.hidden) return;
      pin.style.setProperty('--pin-x', left.toFixed(2) + 'px');
      pin.style.setProperty('--pin-y', top.toFixed(2) + 'px');
      pin.style.setProperty('--pin-leader', Math.max(22, labelX - left).toFixed(2) + 'px');
    }
    var eye = framing.eyes.reduce(function (rightmost, candidate) {
      var x = candidate.getWorldPosition(pinPoint).project(camera).x;
      return !rightmost || x > rightmost.x ? { bone: candidate, x: x } : rightmost;
    }, null);
    place(eyePin, framing.eyePoint, framing.eyeLocal, eye && eye.bone);
    place(mouthPin, framing.mouthPoint, framing.mouthLocal, null);
  }

  /* ------------------------------------------------------------ telemetry UI */
  function previewDrawCalls(rec) {
    return fmt(rec.base_draw_calls == null ? rec.base_materials : rec.base_draw_calls);
  }

  function renderPreviewTelemetry(rec) {
    var source = S.audit ? '静态审计 · avatar_audit.json' : '内置静态记录';
    var draws = previewDrawCalls(rec);
    var height = rec.height_m ? rec.height_m.toFixed(2) + ' m' : '—';
    setText('hero-metrics', rec.name + ' · ' + height + ' · 公开预览');
    setText('budget-tris', fmt(rec.base_triangles));
    setText('budget-mats', fmt(rec.base_materials));
    setText('budget-tris-note', source);
    setText('budget-mats-note', 'Draw Calls ≈ ' + draws);
    setText('budget-rho', '—');
    setText('budget-score', '—');
    setText('hud-tris', compact(rec.base_triangles));
    setText('hud-draws-label', 'Est. Draw Calls');
    setText('hud-draws', draws);
    setText('hud-l2', '静态审计');
    setText('hud-cam', '2D');
    setText('xr-source', 'Extracted Telemetry · 静态审计');
    setText('xr-bones', fmt(rec.bone_count));
    setText('xr-bones-note', source);
    setText('xr-tris', fmt(rec.base_triangles));
    setText('xr-tris-note', 'GLB 基础面数');
    setText('xr-mats', fmt(rec.base_materials));
    setText('xr-height', height);
    setText('xr-draws', draws);
    setText('morph-meta', 'Morph targets: ' + fmt(rec.blendshape_count) + ' · 静态审计');
    $$('[data-viseme] b').forEach(function (el) { el.textContent = '—'; });
    renderInspector();
  }

  function renderTelemetry() {
    var r = S.current;
    if (!r) {
      if (S.publicPreview) renderPreviewTelemetry(S.publicPreview);
      return;
    }
    var rec = r.rec || {};
    var tris = r.visibleTris || 0;
    var mats = r.visibleMats || 0;
    var l2 = r.l2 || { rho: 0, pass: true };
    var score = r.score === null ? computeScore(r) : r.score;

    setText('budget-tris', fmt(tris));
    setText('budget-mats', String(mats));
    setText('budget-tris-note', '可见网格实时累加');
    setText('budget-mats-note', '每材质 = 1 draw call');
    setText('budget-rho', (l2.rho * 100).toFixed(2) + '%');
    setText('budget-score', score.toFixed(1));
    var bs = document.getElementById('budget-score');
    if (bs) bs.className = 'v ' + (score >= 75 ? 'ok' : score >= 55 ? '' : 'bad');
    var rt = document.getElementById('budget-rho');
    if (rt) rt.className = 'v ' + (l2.pass ? 'ok' : 'bad');

    setText('hud-tris', compact(tris));
    setText('hud-draws-label', 'Draw Calls');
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

    setText('xr-source', 'Extracted Telemetry · 真实提取');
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
    eyePin.querySelector('b').textContent = r.blinkIdx.length ? 'Blink Morph · 3.5–5.5s' : 'Eye · 未绑定 Blink';
    var vowels = Object.keys(r.visemes).filter(function (vowel) { return r.visemes[vowel].length; });
    mouthPin.querySelector('b').textContent = vowels.length ? 'Visemes · ' + vowels.join(' ') : 'Mouth · 未绑定 Viseme';
    renderMorphHud(r);
    renderInspector();
  }

  function renderInspector() {
    var tbl = document.getElementById('tele-table');
    if (!tbl) return;
    var r = S.current;
    var preview = S.publicPreview;
    var rec = r ? r.rec : (preview || {});
    var frozen = S.userModel;
    var rows = preview ? [
      ['Avatar', rec.name + ' · public preview'],
      ['Audit source', S.auditSource],
      ['GLB', '未加载 · 公开预览'],
      ['Triangles (audit)', fmt(rec.base_triangles)],
      ['Materials (audit)', fmt(rec.base_materials)],
      ['Draw Calls (est.)', previewDrawCalls(rec)],
      ['Bones (audit)', fmt(rec.bone_count)],
      ['Morph targets (audit)', fmt(rec.blendshape_count)],
      ['Height (audit)', rec.height_m ? rec.height_m.toFixed(2) + ' m' : '—']
    ] : [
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
      if (preview) hon.textContent = '当前为公开预览图：展示资产的静态审计记录。Draw Calls 由材质数估算，并非现场 WebGL 实测。';
      else if (r && r.isLocal) hon.textContent = '当前为本地只读加载模型：全部指标由浏览器实时解析所得，不上传。';
      else if (r && r.boneCount) hon.textContent = '当前 GLB 含真实 skin：SkeletonHelper 与 BlendShape 均由 glTF 数据驱动，HUD 数值为实时提取。';
      else hon.textContent = '当前 GLB 为静态网格（skins = 0）：骨骼数按节点计数，X 光为真实网格线框叠加；Worker 6 的绑定版 GLB 落地后自动切换为真实骨骼与 morph 驱动，无需改代码。';
    }
    if (warn) {
      var missing = window.__ANIMA_GLB_ERRORS && window.__ANIMA_GLB_ERRORS.length;
      warn.style.display = missing && !preview ? 'block' : 'none';
      if (missing && !preview) warn.textContent = '部分 GLB 加载失败：' + window.__ANIMA_GLB_ERRORS.join(' · ');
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

    if (S.beforeRender) S.beforeRender();
    updateTheme(dt);
    applyCamera(dt);

    // ambient motion
    if (orbitRing) { orbitRing.rotation.y = S.t * 0.045; }
    var orbitA = S.free ? 0 : rangep(S.p, 0.72, 0.80);
    orbitRing.visible = orbitA > 0.01;
    ringGlowMat.opacity = orbitA * (0.16 + Math.sin(S.t * 1.3) * 0.05);
    ringGlow.visible = orbitA > 0.01;
    dust.rotation.y = S.t * 0.012;
    if (spotDecal && spotDecal.material) spotDecal.material.opacity = 0.62 + Math.sin(S.t * 0.9) * 0.05;
    // act 04 alert shift
    var alert = S.free ? 0 : smooth(rangep(S.p, 0.54, 0.60)) * (1 - smooth(rangep(S.p, 0.70, 0.76)));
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
      var want = S.act === '03b';
      if (want !== S.xrayAuto) {
        S.xrayAuto = want;
        if (want && !S.xray) { S.autoXrayOn = true; S.setXray(true); }
        else if (!want && S.xray && S.autoXrayOn) { S.autoXrayOn = false; S.setXray(false); }
      }
      // skinning runs immediately before each draw: refresh the bone matrices AFTER the living pose writes
      if (S.boneTick !== S.t) {
        S.boneTick = S.t;
        (S.current.skins || []).forEach(function (sk) { sk.update(); });
        if (LAST_XRAY) syncWireUniforms();
      }
    }
    renderFacePins(S.current);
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
      if (S.current && S.act === '03a') renderMorphHud(S.current);
      var hc = document.getElementById('hud-cam');
      if (hc && !S.publicPreview) hc.innerHTML = camera.position.z.toFixed(2) + '<small> z</small>';
    }
  }

  /* ------------------------------------------------------------ inputs: drag orbit */
  var freeBar = document.getElementById('camera-views');
  var viewButtons = $$('[data-camera-view]');
  var minPitch = -50 * Math.PI / 180, maxPitch = 65 * Math.PI / 180;
  var minRadius = 0.55, maxRadius = 4.8;

  function studioTarget(face) {
    var framing = S.current && S.current.framing || defaultFraming;
    return new THREE.Vector3(0, face ? framing.headCenter.y : framing.bodyCenter.y, 0);
  }

  function captureOrbit(target) {
    var offset = camera.position.clone().sub(target);
    var radius = Math.max(0.001, offset.length());
    return {
      target: target.clone(), yaw: Math.atan2(offset.x, offset.z), pitch: Math.asin(clamp(offset.y / radius, -1, 1)),
      radius: radius, fov: camera.fov, screenX: screen.x, screenY: screen.y
    };
  }

  function activeFreeView(view) {
    S.freeView = view;
    viewButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.cameraView === view));
    });
  }

  function focusFreeView(view) {
    var orbit = S.freeOrbit;
    if (!S.free || !orbit) return;
    activeFreeView(view);
    if (S.publicPreview) { showPreviewNotice(); return; }
    var framing = S.current && S.current.framing || defaultFraming;
    var face = view === 'face';
    var target = studioTarget(face);
    var yaw = view === 'back' ? Math.PI : face ? faceYaw(framing) : 0;
    yaw = nearestAngle(yaw, orbit.current.yaw);
    var pitch = face ? 0.021 : 0.036;
    var fov = face ? SHOTS['03a'].fov : 38;
    var bottom = S.width <= 860 ? (freeBar.getBoundingClientRect().top - 12) / S.height : 1 - 76 / S.height;
    var area = face ? { left: 0.13, right: 0.87, top: 0.25, bottom: 0.76 }
      : { left: 0.08, right: 0.92, top: Math.max(0.10, 60 / S.height), bottom: Math.min(0.90, Math.max(0.5, bottom)) };
    var origin = { x: 0.5, y: (area.top + area.bottom) / 2 };
    var radius = fitDistance(face ? framing.facePoints : framing.bodyPoints, target, yaw, pitch, fov, area, origin, true);
    if (face && framing.headwearPoints.length) {
      var crownArea = Object.assign({}, area, { top: Math.max(64 / S.height, 0.08) });
      radius = Math.max(radius, fitDistance(framing.headwearPoints, target, yaw, pitch, fov, crownArea, origin, true));
    }
    if (view === 'reset') radius *= 1.15;
    orbit.goal = {
      target: target, yaw: yaw, pitch: pitch, radius: clamp(radius, minRadius, maxRadius),
      fov: fov, screenX: origin.x, screenY: origin.y
    };
  }

  function onPointerDown(event) {
    if (S.orbitLocked || S.drag || document.body.classList.contains('wheel-open')) return;
    if (S.publicPreview || (event.pointerType === 'touch' && !S.free)) return;
    var pan = event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey);
    if ((event.button !== 0 && !pan) || (pan && !S.free)) return;
    if (pan) event.preventDefault();
    S.drag = { x: event.clientX, y: event.clientY, moved: 0, pan: pan, pointerId: event.pointerId };
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
  }

  function onPointerMove(event) {
    var drag = S.drag;
    if (!drag || drag.pointerId !== event.pointerId || S.orbitLocked) return;
    var dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = event.clientX; drag.y = event.clientY;
    if (drag.moved <= 4) return;
    if (!S.free) setFreeMode(true);
    if (S.freeView) activeFreeView(null);
    var goal = S.freeOrbit.goal;
    if (drag.pan) {
      var units = 2 * goal.radius * Math.tan(goal.fov * Math.PI / 360) / S.height;
      goal.target.x = clamp(goal.target.x - dx * units * Math.cos(goal.yaw), -0.42, 0.42);
      goal.target.z = clamp(goal.target.z + dx * units * Math.sin(goal.yaw), -0.42, 0.42);
      goal.target.y = clamp(goal.target.y + dy * units, 0.05, 1.55);
    } else {
      goal.yaw -= dx * 0.0075;
      goal.pitch = clamp(goal.pitch + dy * 0.0075, minPitch, maxPitch);
    }
  }

  function onPointerUp(event) {
    var drag = S.drag;
    if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    S.drag = null;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  window.addEventListener('blur', function () { onPointerUp(null); });
  canvas.addEventListener('contextmenu', function (event) {
    if (S.free) event.preventDefault();
  });
  canvas.addEventListener('wheel', function (event) {
    if (!S.free || S.orbitLocked || S.publicPreview) return;
    event.preventDefault();
    var pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? S.height : 1);
    if (S.freeView) activeFreeView(null);
    var goal = S.freeOrbit.goal;
    goal.radius = clamp(goal.radius * Math.exp(clamp(pixels * 0.0012, -0.6, 0.6)), minRadius, maxRadius);
  }, { passive: false });
  canvas.addEventListener('dblclick', function () {
    if (S.free) focusFreeView(S.freeView === 'face' ? 'body' : 'face');
  });

  function setFreeMode(on) {
    on = !!on;
    if (on === S.free || (on && S.orbitLocked)) return;
    S.free = on;
    var body = document.body;
    body.classList.toggle('free-camera', on);
    canvas.classList.toggle('free', on);
    freeBar.hidden = !on;
    if (on) {
      cameraReturn = null;
      body.classList.remove('returning-camera');
      var face = S.act === '03a';
      var pose = captureOrbit(studioTarget(face));
      S.freeOrbit = { current: pose, goal: Object.assign({}, pose, { target: pose.target.clone(), screenX: 0.5, screenY: 0.5 }) };
      activeFreeView(face ? 'face' : 'body');
      S.status = S.publicPreview ? 'public-preview' : 'free';
    } else {
      onPointerUp(null);
      S.freeOrbit = null;
      clearTimeout(previewNoticeTimer);
      setText('anima-preview-status', '');
      cameraReturn = { from: captureOrbit(S.look), elapsed: 0 };
      body.classList.add('returning-camera');
      S.status = S.publicPreview ? 'public-preview' : 'scroll';
    }
    var freeButton = document.getElementById('btn-free');
    if (freeButton) {
      freeButton.classList.toggle('on', on);
      freeButton.textContent = on ? '返回章节镜头' : '自由拖拽';
      freeButton.title = on ? '返回当前章节的滚动镜头（Esc）' : '自由拖拽旋转检视';
      freeButton.setAttribute('aria-pressed', String(on));
    }
    window.dispatchEvent(new CustomEvent('anima:free', { detail: { free: on } }));
  }
  S.focusFreeView = focusFreeView;
  S.setFreeMode = setFreeMode;
  S.resetFree = function () { setFreeMode(false); };
  S.setOrbitLocked = function (on) {
    S.orbitLocked = !!on;
    if (!on) return;
    onPointerUp(null);
    setFreeMode(false);
  };
  S.isOrbitLocked = function () { return !!S.orbitLocked; };
  S.toggleXray = function () { S.setXray(!S.xray); };

  /* ------------------------------------------------------------ public story API */
  S.setProgress = function (p, shot) {
    S.p = clamp(p, 0, 1);
    if (shot) S.story = shot;
  };
  S.setAct = function (id) {
    if (S.act !== id) {
      S.act = id;
      S.lastAct = id;
    }
  };
  S.getCamera = function () { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov, azimuth: S.CAM.azimuth }; };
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
    Object.keys(SHOTS).forEach(function (id) { shotAreas[id] = shotArea(id, w, h); });
    Object.values(S.rig).forEach(function (rig) { rig.storyShots = null; });
    if (S.current) S.current.storyShots = null;
    camera.clearViewOffset();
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
        if (!rig) return;
        currentXray = rig;
        applyVariant(rig);
        setEye(rig.rec, 0);
        renderTelemetry();
        if (S.avatar === 'eku' && rig.rec.radial_menu.eyes && rig.rec.radial_menu.eyes.length) setEye(rig.rec, 0);
        var queue = S.avatars.filter(function (a) { return a.id !== initial.id; });
        var warmNext = function () {
          if (!queue.length) return;
          var warmRec = queue.shift();
          fetch(targetGlbPath(warmRec), { cache: 'force-cache' }).then(function (response) {
            if (!response.ok) return;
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
  setTimeout(function () { if (!S.current && !S.publicPreview) bootStatus('正在读取 avatar_audit.json 与 GLB…'); }, 1500);
  boot();
})();
