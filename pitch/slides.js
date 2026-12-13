/* AnimaRig 灵骨子网 · Solo Pitch Deck — navigation / notes / overview / scaling / video */
(function () {
  'use strict';
  var STAGE_W = 1280, STAGE_H = 720, TOTAL = 10;
  var stage = document.getElementById('stage');
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var notesEl = document.getElementById('notes');
  var notesList = document.getElementById('notesList');
  var notesTitle = document.getElementById('notesTitle');
  var notesBeat = document.getElementById('notesBeat');
  var notesTiming = document.getElementById('notesTiming');
  var notesTime = document.getElementById('notesTime');
  var overviewEl = document.getElementById('overview');
  var ovGrid = document.getElementById('ovGrid');
  var progressBar = document.getElementById('progressBar');
  var viewport = document.getElementById('viewport');
  var mobileControls = viewport.querySelector('.mobile-controls');
  var mobilePrev = mobileControls.querySelector('[data-act="prev"]');
  var mobileNext = mobileControls.querySelector('[data-act="next"]');
  var mobileCount = document.getElementById('mobileSlideCount');
  var mobileHeading = viewport.querySelector('.mobile-heading');
  var mobileTitle = document.getElementById('mobileSlideTitle');
  var current = 1, notesOpen = false, overviewOpen = false, overviewBuilt = false;
  var slide8El = document.getElementById('slide-8');
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var tpl = document.getElementById('footerTpl');
  slides.forEach(function (slide, i) {
    var frag = tpl.content.cloneNode(true);
    frag.querySelector('[data-num]').textContent = pad2(i + 1);
    slide.appendChild(frag);
    Array.prototype.forEach.call(slide.querySelectorAll('.ctrl button'), function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var act = btn.getAttribute('data-act');
        if (act === 'prev') go(i);
        else if (act === 'next') go(i + 2);
        else if (act === 'notes') toggleNotes();
        else if (act === 'grid') toggleOverview();
      });
    });
  });

  function renderNotes(slide) {
    var points = String(slide.getAttribute('data-notes') || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
    notesList.innerHTML = '';
    points.forEach(function (p) {
      var li = document.createElement('li');
      li.textContent = p;
      notesList.appendChild(li);
    });
    notesTitle.textContent = slide.getAttribute('data-title') || ('Slide ' + current);
    notesBeat.textContent = slide.getAttribute('data-beat') || '';
    notesTiming.textContent = slide.getAttribute('data-range') || '';
    notesTime.textContent = slide.getAttribute('data-range') || '';
  }

  function toggleNotes(force) {
    notesOpen = (typeof force === 'boolean') ? force : !notesOpen;
    notesEl.classList.toggle('is-open', notesOpen);
  }

  function buildOverview() {
    if (overviewBuilt) return;
    slides.forEach(function (slide, i) {
      var card = document.createElement('div');
      card.className = 'ov-card';
      var thumb = document.createElement('div');
      thumb.className = 'ov-thumb';
      var mini = document.createElement('div');
      mini.className = 'ov-mini';
      var clone = slide.cloneNode(true);
      Array.prototype.forEach.call(clone.querySelectorAll('.ctrl, .slide-footer'), function (n) { n.remove(); });
      mini.appendChild(clone);
      thumb.appendChild(mini);
      var num = document.createElement('div');
      num.className = 'ov-num';
      num.textContent = pad2(i + 1);
      thumb.appendChild(num);
      var meta = document.createElement('div');
      meta.className = 'ov-meta';
      var b = document.createElement('b');
      b.textContent = slide.getAttribute('data-title') || ('Slide ' + (i + 1));
      var s = document.createElement('span');
      s.textContent = (slide.getAttribute('data-beat') || '') + ' · ' + (slide.getAttribute('data-range') || '');
      meta.appendChild(b); meta.appendChild(s);
      card.appendChild(thumb); card.appendChild(meta);
      card.addEventListener('click', function () { toggleOverview(false); go(i + 1); });
      ovGrid.appendChild(card);
      requestAnimationFrame(function () {
        var w = thumb.clientWidth, h = thumb.clientHeight;
        var sc = Math.min(w / STAGE_W, h / STAGE_H);
        mini.style.transform = 'translate(' + ((w - STAGE_W * sc) / 2) + 'px,' + ((h - STAGE_H * sc) / 2) + 'px) scale(' + sc + ')';
      });
    });
    overviewBuilt = true;
  }

  function toggleOverview(force) {
    overviewOpen = (typeof force === 'boolean') ? force : !overviewOpen;
    if (overviewOpen) buildOverview();
    overviewEl.classList.toggle('is-open', overviewOpen);
    if (overviewOpen) {
      Array.prototype.forEach.call(ovGrid.children, function (c, i) {
        c.classList.toggle('is-current', i + 1 === current);
      });
    }
  }

  function go(n) {
    if (n < 1) n = 1;
    if (n > TOTAL) n = TOTAL;
    current = n;
    slides.forEach(function (s, i) {
      var on = (i + 1 === n);
      s.classList.toggle('is-active', on);
      s.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    if (progressBar) progressBar.style.width = ((n / TOTAL) * 100) + '%';
    mobileCount.textContent = n + '/' + TOTAL;
    mobileTitle.textContent = n === 1 ? '可驱动、可审计的 3D 角色' : slides[n - 1].dataset.title;
    mobilePrev.disabled = n === 1;
    mobileNext.disabled = n === TOTAL;
    renderNotes(slides[n - 1]);
    if (mobileHeading.offsetHeight) fitStage();
    if (slide8El) {
      var vs = slide8El.querySelectorAll('video');
      Array.prototype.forEach.call(vs, function (v) { if (!v.paused) return; try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} });
    }
  }

  mobilePrev.addEventListener('click', function () { go(current - 1); });
  mobileNext.addEventListener('click', function () { go(current + 1); });

  var swipeStart = null;
  stage.addEventListener('touchstart', function (event) {
    swipeStart = null;
    if (!mobileControls.offsetHeight || notesOpen || overviewOpen || event.touches.length !== 1 ||
        event.target.closest('button, a, input, select, video')) return;
    swipeStart = event.touches[0];
  }, { passive: true });
  stage.addEventListener('touchmove', function (event) {
    if (!swipeStart || event.touches.length !== 1 || !event.cancelable) return;
    var touch = event.touches[0];
    if (Math.abs(touch.clientX - swipeStart.clientX) > Math.abs(touch.clientY - swipeStart.clientY)) {
      event.preventDefault();
    }
  }, { passive: false });
  stage.addEventListener('touchend', function (event) {
    var start = swipeStart;
    swipeStart = null;
    var end = event.changedTouches[0];
    if (!start || !end || start.identifier !== end.identifier) return;
    var deltaX = end.clientX - start.clientX;
    var deltaY = end.clientY - start.clientY;
    if (Math.abs(deltaX) >= 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      go(current + (deltaX < 0 ? 1 : -1));
    }
  }, { passive: true });
  stage.addEventListener('touchcancel', function () { swipeStart = null; }, { passive: true });

  document.addEventListener('keydown', function (e) {
    if (mobileControls.contains(e.target) && (e.key === ' ' || e.key === 'Spacebar')) return;
    var k = e.key;
    if (k === 'ArrowRight' || k === ' ' || k === 'Spacebar' || k === 'PageDown') { e.preventDefault(); go(current + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(current - 1); }
    else if (k === 'p' || k === 'P') { e.preventDefault(); toggleNotes(); }
    else if (k === 'g' || k === 'G') { e.preventDefault(); toggleOverview(); }
    else if (k === 'f' || k === 'F') {
      e.preventDefault();
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
      else if (document.exitFullscreen) document.exitFullscreen();
    } else if (k === 'Escape') {
      if (notesOpen) toggleNotes(false);
      if (overviewOpen) toggleOverview(false);
    } else if (/^[0-9]$/.test(k)) { e.preventDefault(); go(k === '0' ? 10 : parseInt(k, 10)); }
  });

  function fitStage() {
    var vw = viewport.clientWidth || window.innerWidth;
    var vh = viewport.clientHeight || window.innerHeight;
    var controlsHeight = mobileControls.offsetHeight;
    if (controlsHeight) {
      var headingHeight = mobileHeading.offsetHeight;
      var gap = parseFloat(getComputedStyle(viewport).rowGap) || 0;
      vh = Math.max(0, vh - controlsHeight - headingHeight - gap * (headingHeight ? 2 : 1));
    }
    var scale = Math.min(vw / STAGE_W, vh / STAGE_H);
    if (controlsHeight) viewport.style.setProperty('--deck-height', (STAGE_H * scale) + 'px');
    stage.style.transform = 'scale(' + scale + ')';
  }
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', fitStage);

/* Slide 8 · real 3D avatar verification — audit-driven, optional clips, zero console noise */
  var AUDIT_URL = '../showcase/models/avatar_audit.json';
  var PREVIEW_URL = 'previews/';
  var LEGACY_PREVIEW_URL = '../showcase/models/_preview_';
  var CLIP_BASE = '../showcase/clips/';
  var AVATAR_ORDER = ['eku', 'nemesis', 'chocolat'];
  var AVATAR_FALLBACK = {
    accent: '#C9B8FF', secondary: '#FFFFFF', rim: '#E3DBFF',
    bone_count: 0, humanoid_mapped_count: 0, blendshape_count: 0,
    base_triangles: 0, size_bytes: 0, skins: 0
  };
  var MOBILE_TRI_BUDGET = 35000;
  var MOBILE_TRI_STRICT = 32000;
  var auditState = { loaded: false, avatars: [], activeId: AVATAR_ORDER[0], themeOverride: false };
  var stageEl = document.getElementById('avatarStage');
  var switcherEl = document.getElementById('avatarSwitcher');
  var specsEl = document.getElementById('avatarSpecs');
  var mainImgEl = document.getElementById('asMainImg');
  var titleEl = document.getElementById('asTitle');
  var subEl = document.getElementById('asSub');
  var lodTagEl = document.getElementById('asLodTag');
  var auditTEl = document.getElementById('asAuditT');
  var auditIEl = document.getElementById('asAuditI');
  var heroStripEl = document.getElementById('heroAvatarStrip');
  var toastEl = document.getElementById('avatarToast');
  var toastTimer = null;

  function showToast(idx, total, a) {
    if (!toastEl) return;
    toastEl.innerHTML = '';
    var n = document.createElement('b'); n.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0');
    var nm = document.createElement('span'); nm.textContent = a.name + ' · ' + fmtInt(a.bone_count) + ' bones · ' + fmtInt(a.humanoid_mapped_count) + ' humanoid';
    toastEl.appendChild(n); toastEl.appendChild(nm);
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 1900);
  }

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return [201, 184, 255];
    var v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function smoothHex(from, to, t) {
    var a = hexToRgb(from), b = hexToRgb(to);
    function h(i) { var x = Math.round(a[i] + (b[i] - a[i]) * t).toString(16); return x.length < 2 ? '0' + x : x; }
    return '#' + h(0) + h(1) + h(2);
  }
  function fmtInt(n) { return (typeof n === 'number' && isFinite(n)) ? Math.round(n).toLocaleString('en-US') : '—'; }
  function fmtBytes(n) {
    if (typeof n !== 'number' || !isFinite(n) || n <= 0) return '—';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(0) + ' KB';
    return n + ' B';
  }
  function isBuiltInAvatar(id) { return AVATAR_ORDER.indexOf(id) !== -1; }
  function avatarName(id) { return id.charAt(0).toUpperCase() + id.slice(1); }
  function previewSrc(id, variant, fresh) {
    var file = variant === 'thumb' ? id + '-thumb.png' : id + '.png';
    var src = isBuiltInAvatar(id) ? PREVIEW_URL + file : LEGACY_PREVIEW_URL + id + '.png';
    return fresh ? src + '?t=' + Date.now() : src;
  }
  function fallbackPreviewSrc(id) { return LEGACY_PREVIEW_URL + id + '.png'; }
  function previewAlt(a, variant) {
    return a.name + (variant === 'thumb' ? ' · 真实 3D 头像缩略' : ' · 真实 3D 全身预览');
  }
  function handlePreviewError(img, a) {
    var legacy = fallbackPreviewSrc(a.id);
    if (img.getAttribute('data-preview-fallback') === '1' || assetUrl(img.getAttribute('src')) === assetUrl(legacy)) {
      img.style.visibility = 'hidden';
      return;
    }
    img.setAttribute('data-preview-fallback', '1');
    img.src = legacy;
  }
  function wirePreview(img, a, variant, fresh) {
    img.style.visibility = '';
    img.alt = previewAlt(a, variant);
    img.setAttribute('data-preview-fallback', '0');
    img.onerror = function () { handlePreviewError(img, a); };
    var next = previewSrc(a.id, variant, fresh);
    if (assetUrl(img.getAttribute('src')) !== assetUrl(next)) img.src = next;
    else if (!img.complete || !img.naturalWidth) img.src = next;
  }
  function assetUrl(src) { return String(src || '').replace(/(\.png|_alt\.png)(\?.*)?$/i, '$1'); }

  function normalizeAudit(raw) {
    var list = raw && Array.isArray(raw.avatars) ? raw.avatars : (Array.isArray(raw) ? raw : []);
    var out = [];
    list.forEach(function (a) {
      if (!a || !a.id) return;
      var id = String(a.id).toLowerCase();
      var t = a.theme || {};
      out.push({
        id: id,
        name: a.name || (id.charAt(0).toUpperCase() + id.slice(1)),
        title_zh: a.title_zh || a.name || id,
        subtitle: a.subtitle || '',
        theme: { accent: t.accent, secondary: t.secondary, rim: t.rim },
        preview: assetUrl(previewSrc(id, 'full', false)),
        thumb: assetUrl(previewSrc(id, 'thumb', false)),
        size_bytes: a.size_bytes,
        bone_count: a.bone_count,
        humanoid_mapped_count: a.humanoid_mapped_count,
        humanoid_missing: a.humanoid_missing || [],
        blendshape_count: a.blendshape_count,
        base_triangles: a.base_triangles,
        skins: a.skins,
        glb_file: a.glb_file,
        mesh_count: a.mesh_count,
        texture_count: a.texture_count,
        height_m: a.height_m
      });
    });
    out.sort(function (x, y) {
      var ix = AVATAR_ORDER.indexOf(x.id), iy = AVATAR_ORDER.indexOf(y.id);
      if (ix === -1) ix = 99; if (iy === -1) iy = 99;
      return ix - iy;
    });
    return out;
  }

  function findAvatar(id) {
    for (var i = 0; i < auditState.avatars.length; i++) if (auditState.avatars[i].id === id) return auditState.avatars[i];
    return null;
  }

  function buildSwitcher() {
    if (!switcherEl) return;
    switcherEl.innerHTML = '';
    var source = auditState.avatars.length ? auditState.avatars : AVATAR_ORDER.map(function (id) {
      return Object.assign({ id: id, name: avatarName(id), theme: AVATAR_FALLBACK, preview: assetUrl(previewSrc(id, 'full', false)), thumb: assetUrl(previewSrc(id, 'thumb', false)) }, {});
    });
    source.forEach(function (a) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'as-switch';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-avatar-id', a.id);
      btn.style.setProperty('--sw-accent', a.theme && a.theme.accent ? a.theme.accent : AVATAR_FALLBACK.accent);
      var img = document.createElement('img');
      img.className = 'asw-img';
      img.loading = 'lazy';
      wirePreview(img, a, 'thumb', false);
      var txt = document.createElement('span');
      txt.style.minWidth = '0';
      var nm = document.createElement('span');
      nm.className = 'asw-name';
      nm.textContent = a.name;
      var tg = document.createElement('span');
      tg.className = 'asw-tag';
      tg.textContent = 'REAL 3D';
      txt.appendChild(nm); txt.appendChild(tg);
      btn.appendChild(img); btn.appendChild(txt);
      var idx = source.indexOf(a);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        setActiveAvatar(a.id, true);
        showToast(idx, source.length, a);
      });
      btn.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
      switcherEl.appendChild(btn);
    });
  }

  function setActiveAvatar(id, animate) {
    var a = findAvatar(id);
    if (!a && auditState.avatars.length) a = auditState.avatars[0];
    if (!a) a = Object.assign({ id: id, name: avatarName(id), title_zh: avatarName(id), subtitle: '', theme: AVATAR_FALLBACK }, {});
    auditState.activeId = a.id;
    auditState.themeOverride = true;
    var accent = (a.theme && a.theme.accent) || AVATAR_FALLBACK.accent;
    var secondary = (a.theme && a.theme.secondary) || AVATAR_FALLBACK.secondary;
    var rim = (a.theme && a.theme.rim) || AVATAR_FALLBACK.rim;
    if (stageEl) stageEl.style.setProperty('--av-accent', accent);
    if (stageEl) stageEl.style.setProperty('--av-secondary', secondary);
    if (stageEl) stageEl.style.setProperty('--av-rim', rim);
    if (slide8El) {
      slide8El.style.setProperty('--av-accent', accent);
      slide8El.style.setProperty('--av-secondary', secondary);
      slide8El.style.setProperty('--av-rim', rim);
    }
    if (mainImgEl) {
      mainImgEl.style.opacity = animate ? '.35' : '1';
      wirePreview(mainImgEl, a, 'full', true);
      if (animate) requestAnimationFrame(function () { mainImgEl.style.opacity = '1'; });
    }
    if (titleEl) titleEl.textContent = a.title_zh;
    if (subEl) subEl.textContent = a.subtitle || '';
    if (lodTagEl) {
      var tris = typeof a.base_triangles === 'number' ? a.base_triangles : 0;
      if (tris > MOBILE_TRI_STRICT) {
        lodTagEl.textContent = 'PC HIGH · over mobile budget';
        lodTagEl.style.color = '#FFD9A0';
      } else if (tris > 0) {
        lodTagEl.textContent = 'L2 MOBILE RANGE';
        lodTagEl.style.color = '';
      } else {
        lodTagEl.textContent = 'PC HIGH';
        lodTagEl.style.color = '';
      }
    }
    renderSpecs(a);
    renderAuditLines(a);
    Array.prototype.forEach.call(switcherEl ? switcherEl.querySelectorAll('.as-switch') : [], function (b) {
      var on = b.getAttribute('data-avatar-id') === a.id;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (stageEl) stageEl.setAttribute('data-active', a.id);
    if (heroStripEl) {
      Array.prototype.forEach.call(heroStripEl.querySelectorAll('.hs-item'), function (h) {
        h.classList.toggle('is-active', h.getAttribute('data-avatar-id') === a.id);
      });
    }
    clipState.avatar = a.id;
    updateClipSlot();
  }

  function renderSpecs(a) {
    if (!specsEl) return;
    var tris = a.base_triangles || 0;
    var values = {
      bone_count: { v: fmtInt(a.bone_count), pct: Math.min(100, Math.round((a.bone_count || 0) / 3.5)) },
      humanoid_mapped_count: {
        v: fmtInt(a.humanoid_mapped_count),
        pct: Math.min(100, Math.round(((a.humanoid_mapped_count || 0) / 55) * 100))
      },
      blendshape_count: { v: fmtInt(a.blendshape_count), pct: Math.min(100, Math.round((a.blendshape_count || 0) / 1.5)) },
      base_triangles: { v: fmtInt(tris), pct: Math.min(100, Math.round((tris / 52000) * 100)) },
      size_bytes: { v: fmtBytes(a.size_bytes), pct: Math.min(100, Math.round(((a.size_bytes || 0) / 22000000) * 100)) },
      skins: { v: fmtInt(a.skins), pct: a.skins > 0 ? 100 : 0 }
    };
    Array.prototype.forEach.call(specsEl.querySelectorAll('.spec-bar'), function (bar) {
      var key = bar.getAttribute('data-key');
      var val = bar.querySelector('.sb-v');
      var data = values[key] || { v: '—', pct: 0 };
      if (!auditState.loaded) { data = { v: '—', pct: 0 }; }
      val.innerHTML = '';
      val.appendChild(document.createTextNode(data.v));
      if (key === 'base_triangles' && tris > 0) {
        var tag = document.createElement('span');
        tag.className = tris > MOBILE_TRI_STRICT ? 'sb-over' : 'sb-ok';
        tag.textContent = tris > MOBILE_TRI_STRICT ? 'PC HIGH' : '≤ ' + (MOBILE_TRI_STRICT / 1000) + 'k';
        val.appendChild(tag);
      }
      var oldBar = bar.querySelector('.sb-bar');
      if (!oldBar) {
        oldBar = document.createElement('div');
        oldBar.className = 'sb-bar';
        oldBar.appendChild(document.createElement('i'));
        bar.appendChild(oldBar);
      }
      var fill = oldBar.querySelector('i');
      var target = data.pct;
      fill.style.width = '0%';
      requestAnimationFrame(function () { requestAnimationFrame(function () { fill.style.width = target + '%'; }); });
      if (key === 'base_triangles') fill.style.background = tris > MOBILE_TRI_STRICT ? '#F5BE58' : 'var(--av-accent)';
    });
  }

  function renderAuditLines(a) {
    if (auditTEl) {
      if (!auditState.loaded) {
        auditTEl.textContent = 'awaiting avatar_audit.json';
      } else {
        var mapped = typeof a.humanoid_mapped_count === 'number' ? a.humanoid_mapped_count : 0;
        var missing = Array.isArray(a.humanoid_missing) ? a.humanoid_missing.length : (mapped > 0 ? Math.max(0, 55 - mapped) : 0);
        auditTEl.textContent = 'T: ' + fmtInt(a.bone_count) + ' bones · humanoid ' + fmtInt(a.humanoid_mapped_count) +
          ' mapped · ' + missing + ' missing · ' + fmtInt(a.blendshape_count) + ' shapes';
      }
    }
    if (auditIEl) {
      if (!auditState.loaded) {
        auditIEl.textContent = 'texture ledger + skeleton hash';
      } else {
        auditIEl.textContent = 'I: ' + fmtInt(a.skins) + ' skin · ' + fmtInt(a.texture_count) + ' textures · ' + fmtInt(a.mesh_count) +
          ' meshes · ' + (typeof a.height_m === 'number' ? a.height_m.toFixed(2) + ' m' : '—');
      }
    }
  }

  function loadAudit() {
    if (typeof fetch !== 'function' || !/^https?:$/.test(location.protocol)) {
      buildSwitcher();
      setActiveAvatar(AVATAR_ORDER[0], false);
      return Promise.resolve(false);
    }
    return fetch(AUDIT_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('audit HTTP ' + r.status); return r.json(); })
      .then(function (raw) {
        var list = normalizeAudit(raw);
        if (!list.length) throw new Error('audit empty');
        auditState.avatars = list;
        auditState.loaded = true;
        buildSwitcher();
        setActiveAvatar(findAvatar(auditState.activeId) ? auditState.activeId : list[0].id, false);
        document.documentElement.setAttribute('data-avatar-audit', 'loaded');
        return true;
      })
      .catch(function () {
        auditState.loaded = false;
        if (!switcherEl || !switcherEl.children.length) {
          buildSwitcher();
          setActiveAvatar(AVATAR_ORDER[0], false);
        }
        document.documentElement.setAttribute('data-avatar-audit', 'unavailable');
        return false;
      });
  }

  /* Optional Unity captures in showcase/clips: verified via media element (no 404 console noise),
     probed once on demand, hidden entirely when absent. */
  var CLIP_CANDIDATES = [
    { file: 'unity_clipping_fail.mp4', label: 'Unity · 穿模失败实拍', sub: 'SpringBone off · L2 hard gate fail', id: 'eku' },
    { file: 'eku_radial.mp4', label: 'Eku · 轮盘换装实拍', sub: 'Unity runtime capture · radial menu', id: 'eku' },
    { file: 'nemesis_outfits.mp4', label: 'Nemesis · 换装实拍', sub: 'Unity runtime capture · outfits', id: 'nemesis' },
    { file: 'chocolat_outfits.mp4', label: 'Chocolat · 换装实拍', sub: 'Unity runtime capture · outfits', id: 'chocolat' }
  ];
  var clipState = { probing: false, probed: false, list: [], open: false, avatar: null };
  var clipToggle = document.getElementById('clipToggle');
  var clipSlot = document.getElementById('clipSlot');

  /* Probes stay silent: on http(s) a same-origin fetch (204 fallback server) + a Blob media check
     confirm each clip; on file:// nothing is probed, so an empty clips folder is simply hidden. */
  function fileExists(url) {
    if (typeof fetch !== 'function' || location.protocol === 'file:') return Promise.resolve(false);
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok || r.status === 204) return false; return r.blob(); })
      .then(function (b) { return b instanceof Blob && b.size > 0 ? URL.createObjectURL(b) : false; })
      .catch(function () { return false; })
      .then(function (objUrl) {
        if (!objUrl) return false;
        return new Promise(function (resolve) {
          var v = document.createElement('video');
          v.preload = 'metadata';
          v.muted = true;
          var done = false;
          function finish(ok) {
            if (done) return; done = true;
            v.onloadedmetadata = v.onloadeddata = v.oncanplay = v.onerror = null;
            v.removeAttribute('src');
            var u = objUrl;
            setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 1200);
            resolve(ok);
          }
          v.onloadedmetadata = function () { finish(v.videoWidth > 0 && v.videoHeight > 0); };
          v.onloadeddata = function () { finish(v.videoWidth > 0 && v.videoHeight > 0); };
          v.oncanplay = function () { finish(v.videoWidth > 0 && v.videoHeight > 0); };
          v.onerror = function () { finish(false); };
          v.src = objUrl;
        });
      })
      .catch(function () { return false; });
  }

  function probeClips() {
    if (clipState.probed || clipState.probing) return Promise.resolve(clipState.list);
    clipState.probing = true;
    var found = [];
    var chain = Promise.resolve(null);
    if (/^https?:$/.test(location.protocol) && typeof fetch === 'function') {
      chain = fetch(CLIP_BASE + '_clips_manifest.json?v=1', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
        .catch(function () { return null; });
    }
    CLIP_CANDIDATES.forEach(function (c) {
      chain = chain.then(function () {
        return fileExists(CLIP_BASE + c.file).then(function (ok) { if (ok) found.push(c); });
      });
    });
    return chain.then(function () {
      clipState.list = found;
      clipState.probing = false;
      clipState.probed = true;
      if (clipToggle) {
        if (found.length) clipToggle.hidden = false;
        else clipToggle.hidden = true;
      }
      updateClipSlot();
      return found;
    });
  }

  function clipsFor(id) {
    var mine = clipState.list.filter(function (c) { return c.id === id; });
    return mine.length ? mine.concat(clipState.list.filter(function (c) { return mine.indexOf(c) === -1; })) : clipState.list;
  }

  function updateClipSlot() {
    if (!clipSlot || clipSlot.hidden || !clipToggle) return;
    var list = clipsFor(clipState.avatar || auditState.activeId);
    if (!list.length) { clipSlot.hidden = true; clipToggle.hidden = true; return; }
    var c = list[0];
    var v = clipSlot.querySelector('video');
    var src = CLIP_BASE + c.file;
    if (v && v.getAttribute('src') !== src) { v.src = src; v.play().catch(function () {}); }
    var t = clipSlot.querySelector('.cs-t'); if (t) t.textContent = c.label;
    var s = clipSlot.querySelector('.cs-s'); if (s) s.textContent = c.sub + ' · 真实引擎画面，非渲染概念图';
    clipToggle.textContent = '▣ 收起 Unity 实拍';
  }

  function toggleClip(force) {
    if (!clipToggle || !clipSlot) return Promise.resolve();
    if (!clipState.probed) return probeClips().then(function (list) { if (list.length) return toggleClip(true); });
    clipState.open = (typeof force === 'boolean') ? force : !clipState.open;
    if (!clipState.open) {
      clipSlot.hidden = true;
      clipSlot.innerHTML = '';
      var top = clipsFor(clipState.avatar || auditState.activeId)[0];
      clipToggle.textContent = top ? '▶ Unity 实拍：' + top.label : '▶ Unity 实拍';
      return Promise.resolve();
    }
    var list = clipsFor(clipState.avatar || auditState.activeId);
    if (!list.length) { clipState.open = false; return Promise.resolve(); }
    var c = list[0];
    clipSlot.innerHTML = '';
    var v = document.createElement('video');
    v.className = 'cs-video';
    v.src = CLIP_BASE + c.file;
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.addEventListener('error', function () { clipSlot.hidden = true; clipToggle.textContent = '▶ Unity 实拍不可用'; });
    var meta = document.createElement('div');
    meta.className = 'cs-meta';
    var t = document.createElement('div'); t.className = 'cs-t'; t.textContent = c.label;
    var s = document.createElement('div'); s.className = 'cs-s'; s.textContent = c.sub + ' · 真实引擎画面，非渲染概念图';
    meta.appendChild(t); meta.appendChild(s);
    clipSlot.appendChild(v); clipSlot.appendChild(meta);
    clipSlot.hidden = false;
    clipToggle.textContent = '▣ 收起 Unity 实拍';
    v.play().catch(function () {});
    return Promise.resolve();
  }

  if (clipToggle) {
    clipToggle.addEventListener('click', function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      toggleClip();
    });
  }
  if (slide8El) {
    Array.prototype.forEach.call(slide8El.querySelectorAll('.avatar-stage, .right'), function (panel) {
      panel.addEventListener('click', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('button, a, video')) return; ev.stopPropagation(); });
    });
  }

  if (slide8El || stageEl) {
    buildSwitcher();
    setActiveAvatar(AVATAR_ORDER[0], false);
    loadAudit();
  }

  if (typeof window !== 'undefined') {
    window.AnimaPitchAvatars = {
      reload: function () { auditState.loaded = false; return loadAudit(); },
      setActive: function (id) { setActiveAvatar(id, true); },
      get: function () { return { loaded: auditState.loaded, active: auditState.activeId, count: auditState.avatars.length }; }
    };
  }

  fitStage();
  go(1);
})();
