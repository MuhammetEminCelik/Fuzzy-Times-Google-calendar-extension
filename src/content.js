/*
 * Fuzzy Times - draws fading events in the Calendar views.
 * Day/week: a fading layer behind the event block (it may overflow the block).
 * Month/schedule: adds a marker (~, +, ≤) to the time label and hides the ~ in the title.
 *
 * Reading the page works without depending on the Calendar language where possible:
 *  - in the day/week grid the time comes from the block's position in its day column;
 *  - elsewhere the time text is parsed by core.js, which understands every supported language.
 *
 * Protection layer (Google may change the page at any time):
 *  - every block is handled inside try/catch; a broken block is left untouched;
 *  - repeated errors pause the extension on this page and restore the original look;
 *  - if events can no longer be read, a health report is stored and the toolbar icon shows "!".
 */
(function (root) {
  'use strict';
  var C = root.TFCore, S = root.TFStore, I = root.TFI18n;
  if (!C || !S) return;
  if (root.__tfContentLoaded) return;
  root.__tfContentLoaded = true;

  var settings = C.withDefaults(null);
  var scheduled = false;
  var lastPpm = 40 / 60;
  var stopped = false;

  /* ---------- helpers ---------- */

  function chipKey(chip) {
    var b64 = chip.getAttribute('data-eventid');
    if (!b64) return null;
    var d = C.decodeEventId(b64);
    if (!d || !d.eid) return null;
    return { key: d.eid + '|' + d.cal, ser: C.seriesId(d.eid) ? C.seriesId(d.eid) + '|' + d.cal : null, eid: d.eid, cal: d.cal };
  }

  function storedFor(k) {
    if (!k) return null;
    return S.get('tf_ev:' + k.key) || (k.ser ? C.seriesValue(S.get('tf_ser:' + k.ser), k.eid) : null) || null;
  }

  function leaves(chip) {
    var out = [];
    var all = chip.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.closest('.tf-layer,.tf-zone,.tf-extras')) continue;
      if (el.children.length) continue;
      var t = (el.textContent || '').trim();
      if (!t) continue;
      out.push(el);
    }
    return out;
  }

  function origText(el) {
    if (el.dataset.tfOut != null && el.textContent === el.dataset.tfOut) return el.dataset.tfOrig;
    return el.textContent;
  }

  function setText(el, txt) {
    var orig = origText(el);
    if (txt === orig) { restoreText(el); return; }
    if (el.textContent === txt) return;
    el.dataset.tfOrig = orig;
    el.dataset.tfOut = txt;
    el.textContent = txt;
  }

  function restoreText(el) {
    if (el.dataset.tfOut != null) {
      if (el.textContent === el.dataset.tfOut) el.textContent = el.dataset.tfOrig;
      delete el.dataset.tfOut;
      delete el.dataset.tfOrig;
    }
  }

  // Screen-reader summary of the block ("10:00 to 11:00, Title, Calendar: ..., 26 November 2026").
  // Language independent: the longest leaf that is split by commas and holds a time or a year.
  function isSummary(t) {
    var seps = (t.match(/[,、，،]/g) || []).length;
    return seps > 0 && (t.length > 20 || seps >= 2) && (C.clockTokens(t).length > 0 || /(?:19|20)\d{2}/.test(t));
  }

  function analyse(chip) {
    var ls = leaves(chip);
    var sr = null, srLen = 0, time = null, title = null;
    for (var i = 0; i < ls.length; i++) {
      var t = origText(ls[i]);
      if (isSummary(t) && t.length > srLen) { sr = ls[i]; srLen = t.length; }
    }
    for (var j = 0; j < ls.length; j++) {
      var el = ls[j], tx = origText(el);
      if (el === sr) continue;
      if (!time && (C.parseRange(tx) || C.parseClockPart(tx))) { time = el; continue; }
      if (!title && !isSummary(tx)) title = el;
    }
    var srText = sr ? origText(sr) : (chip.getAttribute('aria-label') || '');
    if (!srText) {
      var al = chip.querySelector('[aria-label]');
      srText = al ? al.getAttribute('aria-label') : '';
    }
    var range = C.parseSrTimes(srText);
    if (!range && time) {
      var tr = C.parseRange(origText(time));
      if (tr) range = tr;
    }
    return { sr: srText, timeEl: time, titleEl: title, range: range, textRange: !!range };
  }

  function isTimeGrid(chip) {
    var st = chip.style;
    return /px$/.test(st.top || '') && /px$/.test(st.height || '');
  }

  /*
   * Pixels per minute of a day column. The block's parent is the day column, which is
   * 24 hours tall; this needs no text at all. Returns null if the column looks wrong.
   */
  function columnPpm(chip) {
    var p = chip.parentElement;
    if (!p) return null;
    var h = p.scrollHeight || p.getBoundingClientRect().height;
    if (!(h > 24 * 12)) return null; // shorter than 12 px per hour: not a day column
    // The column is 24 hours plus a 1 px border (961 px for 40 px hours): round to whole pixels per hour.
    return Math.round(h / 24) / 60;
  }

  // Start/end in minutes from the block's position (top = start*ppm - 1, height = duration*ppm - 2)
  function positionRange(chip, ppm) {
    if (!ppm) return null;
    var top = parseFloat(chip.style.top), h = parseFloat(chip.style.height);
    if (!isFinite(top) || !isFinite(h)) return null;
    var start = Math.round((top + 1) / ppm), dur = Math.round((h + 2) / ppm);
    if (start < 0 || start > 1440 || dur < 1) return null;
    return { start: start, end: start + dur };
  }

  /*
   * An event that crosses midnight is drawn by Google as one block per day column, and every block
   * carries the full time text (23:00-01:00). Each block must show only its own part of the event:
   * off = the event minute at the block's top (0 on the first day, the part before midnight on the
   * last day), colStart = the block's top in its column. null = the block shows the whole event.
   */
  function segmentOf(chip, range, ppm) {
    var pos = positionRange(chip, ppm);
    if (!pos || !range) return null;
    var D = range.end - range.start, pd = pos.end - pos.start;
    if (D <= pd + 3) return null;
    var s0 = mod(range.start, 1440);
    if (Math.abs(pos.start - s0) <= 2) return { off: 0, colStart: pos.start };       // first day
    if (pos.start <= 2) return { off: Math.max(0, D - pd), colStart: pos.start };     // last day (from midnight)
    return null;
  }

  // Cuts an element (top/height in px from the block's top) at the edges of the day column.
  function clipToColumn(el, topPx, heightPx, colStart, ppm) {
    if (colStart == null) { el.style.clipPath = ''; return; }
    var dayTop = -colStart * ppm, dayBottom = (1440 - colStart) * ppm;
    var ct = Math.max(0, dayTop - topPx), cb = Math.max(0, topPx + heightPx - dayBottom);
    el.style.clipPath = ct || cb ? 'inset(' + ct + 'px 0 ' + cb + 'px 0)' : '';
  }

  function parseRgb(str) {
    var m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(str || '');
    return m ? [+m[1], +m[2], +m[3]] : null;
  }

  function chipColor(chip) {
    var c = parseRgb(chip.style.backgroundColor) || parseRgb(chip.style.borderColor);
    if (c) return c;
    var inner = chip.querySelector('[style*="border-color"],[style*="background-color"]');
    if (inner) c = parseRgb(inner.style.backgroundColor) || parseRgb(inner.style.borderColor);
    return c || [138, 180, 248];
  }

  var darkCache = { t: 0, v: true };
  function isDarkPage() {
    if (Date.now() - darkCache.t < 500) return darkCache.v; // don't recompute for every block
    darkCache.t = Date.now();
    darkCache.v = computeDark();
    return darkCache.v;
  }
  function computeDark() {
    var c = parseRgb(getComputedStyle(document.body).backgroundColor);
    if (!c) return true;
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) < 128;
  }

  // Pixels per minute: from the day column if possible, otherwise from blocks whose time text was read
  function computePpm(items) {
    var vals = [];
    items.forEach(function (x) {
      if (!x.grid) return;
      var v = columnPpm(x.chip);
      if (v) vals.push(v);
    });
    if (!vals.length) {
      items.forEach(function (x) {
        if (!x.grid || !x.info.range) return;
        var top = parseFloat(x.chip.style.top), st = x.info.range.start;
        if (st >= 60 && top > 0) vals.push((top + 1) / st);
      });
    }
    if (!vals.length) {
      items.forEach(function (x) {
        if (!x.grid || !x.info.range) return;
        var d = x.info.range.end - x.info.range.start;
        if (d >= 30) vals.push((parseFloat(x.chip.style.height) + 2) / d);
      });
    }
    if (vals.length) {
      vals.sort(function (a, b) { return a - b; });
      lastPpm = vals[Math.floor(vals.length / 2)];
    }
    return lastPpm;
  }

  /* ---------- drawing ---------- */

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  function pct(v) { return (Math.round(v * 100) / 100) + '%'; }
  function round3(v) { return Math.round(v * 1000) / 1000; }

  // Diagonal stripes: a seamless 14x14 px tile (135°: repeats every 14 px along x+y,
  // 7 px stripe + 7 px gap). Every layer aligns its pattern to the top-left corner of the
  // day column, so stripes of events in the same column sit on the same grid. An event with
  // phase 1 is shifted by half a period (7 px): its stripes fall into the gaps of phase 0.
  var TILE = 14;
  function stripeTile(c1, c2) {
    return 'linear-gradient(135deg,' + c1 + ' 0 25%,' + c2 + ' 25% 50%,' + c1 + ' 50% 75%,' + c2 + ' 75% 100%)';
  }
  function isStriped(style) { return style === 'stripes' || style === 'fadeStripes'; }

  function mod(v, n) { return ((v % n) + n) % n; }

  // Pattern offset for an element at absolute column position (absX, absY)
  function patternPos(absX, absY, phase) {
    var px = mod(-absX, TILE), py = mod(-absY + (phase ? TILE / 2 : 0), TILE);
    return (Math.round(px * 100) / 100) + 'px ' + (Math.round(py * 100) / 100) + 'px';
  }

  // Block position inside its day column (fractional pixels; offsetTop/Left round and shift the pattern)
  function chipPos(chip) {
    var r = chip.getBoundingClientRect();
    var p = chip.parentElement ? chip.parentElement.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: r.left - p.left, y: r.top - p.top, w: r.width };
  }

  function buildLayer(geo, color, style, heightPx, ppm, patPos) {
    var span = geo.to - geo.from;
    function P(minutes) { return pct((minutes - geo.from) / span * 100); }
    var alphaStops = geo.stops.map(function (s) { return { p: P(s.at), a: s.a }; });

    var layer = document.createElement('div');
    layer.className = 'tf-layer tf-style-' + style;
    layer.setAttribute('aria-hidden', 'true');

    var fadeGrad = 'linear-gradient(to bottom,' + alphaStops.map(function (s) { return rgba(color, s.a) + ' ' + s.p; }).join(',') + ')';
    var maskGrad = 'linear-gradient(to bottom,' + alphaStops.map(function (s) { return 'rgba(0,0,0,' + s.a + ') ' + s.p; }).join(',') + ')';
    var solidA = P(geo.solidFrom), solidB = P(geo.solidTo);
    var solidOnly = geo.solidTo > geo.solidFrom
      ? 'linear-gradient(to bottom, transparent ' + solidA + ',' + rgba(color, 1) + ' ' + solidA + ',' + rgba(color, 1) + ' ' + solidB + ', transparent ' + solidB + ')'
      : 'linear-gradient(transparent, transparent)';
    var stripes = stripeTile(rgba(color, 0.95), rgba(color, 0.28));

    if (isStriped(style)) {
      layer.style.backgroundImage = solidOnly + ',' + stripes;
      layer.style.backgroundSize = '100% 100%,' + TILE + 'px ' + TILE + 'px';
      layer.style.backgroundPosition = '0 0,' + (patPos || '0 ' + (-geo.from * ppm) + 'px');
      layer.style.backgroundRepeat = 'no-repeat,repeat';
      if (style === 'fadeStripes') {
        layer.style.webkitMaskImage = maskGrad;
        layer.style.maskImage = maskGrad;
      }
    } else if (style === 'dashed') {
      layer.style.backgroundImage = solidOnly + ',' + 'linear-gradient(' + rgba(color, 0.22) + ',' + rgba(color, 0.22) + ')';
      [geo.sZone, geo.eZone].forEach(function (z, i) {
        if (!z) return;
        var a = Math.max(z[0], geo.from), b = Math.min(z[1], geo.to);
        if (b <= a) return;
        var zone = document.createElement('div');
        zone.className = 'tf-zone ' + (i === 0 ? 'tf-zone-s' : 'tf-zone-e');
        zone.style.top = ((a - geo.from) * ppm) + 'px';
        zone.style.height = Math.max(2, (b - a) * ppm - (i === 1 ? 2 : 0)) + 'px';
        zone.style.borderColor = rgba(color, 0.9);
        layer.appendChild(zone);
      });
    } else {
      layer.style.backgroundImage = fadeGrad;
    }
    return layer;
  }

  function rgbStr(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  // Color variable for a soft glow behind the text in the block's color (the text color itself stays)
  function setChipVar(chip, color) {
    var v = rgbStr(color);
    if (chip.style.getPropertyValue('--tf-c') !== v) chip.style.setProperty('--tf-c', v);
  }

  function borders(chip) {
    var cs = getComputedStyle(chip);
    return { t: parseFloat(cs.borderTopWidth) || 0, l: parseFloat(cs.borderLeftWidth) || 0, r: parseFloat(cs.borderRightWidth) || 0 };
  }

  function pageBg() {
    return parseRgb(getComputedStyle(document.body).backgroundColor) || (isDarkPage() ? [19, 19, 20] : [255, 255, 255]);
  }

  function lerp(c0, c1, t) { return [0, 1, 2].map(function (i) { return Math.round(c0[i] + (c1[i] - c0[i]) * t); }); }

  /* ---------- dashed line + overlap blending ----------
   * A wrapper is added inside the block (z-index:-1, below the text):
   *  - .tf-mark: dashed line at the entered time on the uncertain side
   *  - .tf-blend: where this block overlaps the tail of an event below it. The color of that
   *    area is computed from both events and drawn opaque (the two are not seen separately):
   *      mix   = colors blend by their intensity
   *      light = colors add up like light (screen); the overlap glows
   *    With striped styles the area is zebra-like: stripes in the top event's color, gaps in the lower one's.
   */
  // Positions are event minutes; off = the event minute at the block's top (see segmentOf).
  function renderExtras(chip, D, ppm, marks, blends, gaps, off, colStart) {
    gaps = gaps || [];
    off = off || 0;
    if (colStart === undefined) colStart = null;
    var bd = borders(chip);
    var sig = JSON.stringify([D, ppm.toFixed(4), marks, blends, gaps, settings.overlap, settings.style, bd, off, colStart]);
    var wrap = chip.querySelector(':scope > .tf-extras');
    if (!marks.length && !blends.length && !gaps.length) { if (wrap) wrap.remove(); delete chip.dataset.tfSig2; return; }
    if (wrap && chip.dataset.tfSig2 === sig) return;
    if (wrap) wrap.remove();
    wrap = document.createElement('div');
    wrap.className = 'tf-extras';
    wrap.setAttribute('aria-hidden', 'true');
    // the wrapper sits on the block's outer edge (border included)
    wrap.style.top = (-bd.t) + 'px';
    wrap.style.left = (-bd.l) + 'px';
    wrap.style.right = (-bd.r) + 'px';
    blends.forEach(function (b) {
      var span = b.to - b.from;
      function grad(key) {
        return 'linear-gradient(to bottom,' + b.stops.map(function (s) {
          return rgbStr(s[key]) + ' ' + pct((s.at - b.from) / span * 100);
        }).join(',') + ')';
      }
      var el = document.createElement('div');
      el.className = 'tf-blend';
      el.style.top = ((b.from - off) * ppm) + 'px';
      el.style.height = Math.max(1, span * ppm) + 'px';
      clipToColumn(el, (b.from - off) * ppm - bd.t, Math.max(1, span * ppm), colStart, ppm);
      el.style.left = b.x + 'px';
      el.style.width = Math.max(1, b.w) + 'px';
      el.style.right = 'auto';
      el.style.backgroundImage = grad('mix');
      wrap.appendChild(el);
    });
    // Striped styles interlock: the lower event's stripes are drawn into this block's stripe gaps
    gaps.forEach(function (g) {
      var el = document.createElement('div');
      el.className = 'tf-blend tf-gap';
      el.style.top = ((g.from - off) * ppm) + 'px';
      el.style.height = Math.max(1, (g.to - g.from) * ppm) + 'px';
      clipToColumn(el, (g.from - off) * ppm - bd.t, Math.max(1, (g.to - g.from) * ppm), colStart, ppm);
      el.style.left = g.x + 'px';
      el.style.width = Math.max(1, g.w) + 'px';
      el.style.right = 'auto';
      el.style.backgroundImage = g.grad;
      var tileMask = stripeTile('transparent', '#000');
      el.style.webkitMaskImage = tileMask; el.style.maskImage = tileMask;
      el.style.webkitMaskSize = el.style.maskSize = TILE + 'px ' + TILE + 'px';
      el.style.webkitMaskPosition = el.style.maskPosition = g.pos;
      el.style.webkitMaskRepeat = el.style.maskRepeat = 'repeat';
      wrap.appendChild(el);
    });
    marks.forEach(function (m) {
      var el = document.createElement('div');
      el.className = 'tf-mark';
      el.style.top = ((m.at - off) * ppm - 1) + 'px';
      el.style.borderTopColor = m.color;
      if (colStart != null && (m.at - off + colStart < 0 || m.at - off + colStart > 1440)) el.style.display = 'none';
      wrap.appendChild(el);
    });
    var layer = chip.querySelector(':scope > .tf-layer');
    chip.insertBefore(wrap, layer ? layer.nextSibling : chip.firstChild);
    chip.dataset.tfSig2 = sig;
  }

  function computeExtras(items, ppm) {
    var grid = items.filter(function (x) { return x.grid && x.info.range && x.geo; });
    var dark = isDarkPage();
    var bg = pageBg();
    grid.forEach(function (b) {
      var marks = [], blends = [];
      // dashed lines at the entered start (0) and end (D).
      // On a filled block they follow the theme (black when dark, white when light); on a faded part, the block color.
      if (b.fz && settings.showMarks) {
        [['s', 0], ['e', b.D]].forEach(function (p) {
          if (!b.fz[p[0]]) return;
          var a = alphaAt(b.geo, p[1]);
          var onFill = dark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.9)';
          marks.push({ at: p[1], color: a >= 0.5 ? onFill : rgba(b.color, 0.95) });
        });
      }
      // overlap: tails of uncertain events below b (lower z order).
      // Striped styles never blend (stripes on stripes looked odd).
      if (settings.overlap !== 'off' && !isStriped(settings.style)) {
        var bFrom = b.start + b.geo.from, bTo = b.start + b.geo.to;
        grid.forEach(function (a) {
          if (a === b || a.parent !== b.parent || (!a.fz && !b.fz)) return;
          if (!(a.z < b.z || (a.z === b.z && a.order < b.order))) return; // a is not below b
          if (!(a.left < b.left + b.width - 1 && b.left < a.left + a.width - 1)) return; // no horizontal overlap
          (function () {
            var from = Math.max(a.start + a.geo.from, bFrom), to = Math.min(a.start + a.geo.to, bTo);
            if (to - from < 1) return;
            function aAt(x) { return a.fz ? alphaAt(a.geo, x - a.start) : (x >= a.start && x <= a.start + a.D ? 1 : 0); }
            function bAt(x) { return b.fz ? alphaAt(b.geo, x - b.start) : (x >= b.start && x <= b.start + b.D ? 1 : 0); }
            // narrow the area: where both are visible and at least one is faded
            var N = Math.max(8, Math.min(120, Math.round(to - from))), lo = null, hi = null;
            for (var j = 0; j <= N; j++) {
              var xx = from + (to - from) * j / N, pa = aAt(xx), pb = bAt(xx);
              // both visible (even slightly) and at least one faded = overlap area;
              // tails touching only with their faded ends also count.
              if (pa > 0.01 && pb > 0.01 && (pa < 0.999 || pb < 0.999)) { if (lo === null) lo = xx; hi = xx; }
            }
            if (lo === null || hi - lo < 0.5) return;
            var step = (to - from) / N;
            from = Math.max(from, lo - step); to = Math.min(to, hi + step);
            var stops = [], n = Math.min(32, Math.max(6, Math.round(to - from)));
            var any = false;
            for (var i = 0; i <= n; i++) {
              var x = from + (to - from) * i / n;
              var aA = aAt(x);
              var aB = bAt(x);
              if (aA > 0.01 && aB > 0.01) any = true;
              // Intensity of the overlap. "mix" keeps the stronger of the two, so a fading tail keeps
              // fading through the junction (adding them made the junction flare up and fade again).
              // "light" adds them up on purpose: the overlap is meant to glow.
              var u = settings.overlap === 'light' ? aA + aB - aA * aB : Math.max(aA, aB);
              var c;
              if (settings.overlap === 'light') {
                // like light: "screen" sum of both colors, strongest in the middle of the overlap
                var t = aA + aB > 0 ? aB / (aA + aB) : 1;
                var base = lerp(a.color, b.color, t);
                var glow = [0, 1, 2].map(function (k) { return Math.round(255 - (255 - a.color[k]) * (255 - b.color[k]) / 255); });
                c = lerp(base, glow, Math.min(1, 4 * t * (1 - t) * 1.2));
              } else {
                c = aA + aB > 0 ? lerp(a.color, b.color, aB / (aA + aB)) : b.color;
              }
              stops.push({
                at: Math.round((x - b.start) * 100) / 100,
                mix: lerp(bg, c, u)           // one color on top of the page background
              });
            }
            if (!any) return;
            // only where the two events really overlap horizontally
            var x0 = Math.max(a.left, b.left), x1 = Math.min(a.left + a.width, b.left + b.width);
            blends.push({ from: from - b.start, to: to - b.start, stops: stops,
              x: Math.round(x0 - b.left), w: Math.round(x1 - x0), z: a.z, o: a.order });
          })();
        });
      }
      // Striped styles interlock: the stripes of the event below (a) are drawn into the gaps of b's tail.
      // Patterns are aligned to the column with opposite phases, so a's stripes fit b's gaps exactly.
      var gaps = [];
      if (isStriped(settings.style) && b.fz) {
        var tails = b.geo.solidTo > b.geo.solidFrom
          ? [[b.geo.from, b.geo.solidFrom], [b.geo.solidTo, b.geo.to]]
          : [[b.geo.from, b.geo.to]];
        grid.forEach(function (a) {
          if (a === b || a.parent !== b.parent) return;
          if (!(a.z < b.z || (a.z === b.z && a.order < b.order))) return;
          var hx0 = Math.max(a.px, b.px), hx1 = Math.min(a.px + a.pw, b.px + b.pw);
          if (hx1 - hx0 < 1) return;
          var aFrom = a.fz ? a.start + a.geo.from : a.start, aTo = a.fz ? a.start + a.geo.to : a.start + a.D;
          tails.forEach(function (tz) {
            var from = Math.max(b.start + tz[0], aFrom), to = Math.min(b.start + tz[1], aTo);
            if (to - from < 1) return;
            // The gap is painted OPAQUE with a's real look at that height, only on a's stripe
            // positions (the stripe tile is used as a mask). It replaces what is below instead of
            // adding to it: a's own faded layer is already visible there, and a second half-transparent
            // copy on top doubled the intensity (0.95a -> ~0.95a(2-a)), so a fading tail flared up
            // at the junction and then faded again.
            function aLook(xm) {
              if (!a.fz) return 0.95;
              var xr = xm - a.start;
              if (a.geo.solidTo > a.geo.solidFrom && xr >= a.geo.solidFrom && xr <= a.geo.solidTo) return 1;
              return settings.style === 'fadeStripes' ? 0.95 * alphaAt(a.geo, xr) : 0.95;
            }
            var n = Math.min(24, Math.max(4, Math.round(to - from))), st = [];
            for (var i = 0; i <= n; i++) {
              var xm = from + (to - from) * i / n;
              st.push(rgbStr(lerp(bg, a.color, round3(aLook(xm)))) + ' ' + pct(i / n * 100));
            }
            var grad = 'linear-gradient(to bottom,' + st.join(',') + ')';
            var gx = hx0 - b.px;
            gaps.push({
              from: Math.round((from - b.start) * 100) / 100, to: Math.round((to - b.start) * 100) / 100,
              x: Math.round(gx * 100) / 100, w: Math.round((hx1 - hx0) * 100) / 100,
              grad: grad,
              pos: patternPos(b.px + gx, b.py + (from - b.start - (b.off || 0)) * ppm, b.phase),
              z: a.z, o: a.order
            });
          });
        });
        gaps.sort(function (p, q) { return p.z - q.z || p.o - q.o; });
      }
      // draw bottom to top: the top event's blend last (z order, then page order)
      blends.sort(function (p, q) { return p.z - q.z || p.o - q.o; });
      renderExtras(b.chip, b.D, ppm, marks, blends, gaps, b.off, b.colStart);
    });
  }

  function renderGrid(chip, info, fz, ppm, x) {
    var r = info.range;
    var D = r.end - r.start;
    var geo = (x && x.geo) || C.geometry(D, fz, settings);
    var off = (x && x.off) || 0, colStart = x && x.colStart != null ? x.colStart : null;
    var color = chipColor(chip);
    // the pattern is aligned to the column: the layer's absolute position + phase
    var patPos = null;
    if (isStriped(settings.style)) {
      var cp = x && x.px != null ? { x: x.px, y: x.py } : chipPos(chip);
      patPos = patternPos(cp.x, cp.y + (geo.from - off) * ppm, x && x.phase);
    }
    // the geometry (auto ratio/limits included) must be part of the signature, otherwise a settings change wouldn't redraw
    var sig = [settings.style, D, JSON.stringify(fz), JSON.stringify(geo.stops), color.join(','), ppm.toFixed(4), chip.style.height, patPos, off, colStart].join('|');
    var layer = chip.querySelector(':scope > .tf-layer');
    chip.classList.toggle('tf-dark', isDarkPage()); // the theme may have changed: update on every scan
    setChipVar(chip, color);
    if (layer && chip.dataset.tfSig === sig) { chip.classList.add('tf-fz'); return; } // Google may have reset the class
    if (layer) layer.remove();
    var heightPx = (geo.to - geo.from) * ppm - 2;
    layer = buildLayer(geo, color, settings.style, heightPx, ppm, patPos);
    // the layer also covers the block's border (otherwise the event below shows through a transparent border)
    var bd = borders(chip);
    var layerTop = (geo.from - off) * ppm - bd.t;
    layer.style.top = layerTop + 'px';
    layer.style.left = (-bd.l) + 'px';
    layer.style.right = (-bd.r) + 'px';
    layer.style.height = Math.max(4, heightPx) + 'px';
    clipToColumn(layer, layerTop, Math.max(4, heightPx), colStart, ppm);
    chip.insertBefore(layer, chip.firstChild);
    chip.classList.add('tf-fz');
    chip.dataset.tfSig = sig;

    // keep the text readable when the area behind it is faded
    var textZone = Math.min(D - off, 24 / ppm);
    var minA = 1;
    for (var t = 0; t <= textZone; t += Math.max(1, textZone / 6)) {
      var a = alphaAt(geo, off + t);
      if (a < minA) minA = a;
    }
    var patterned = settings.style !== 'fade';
    var textInFuzzy = geo.solidFrom > off || geo.solidTo < off + textZone;
    chip.classList.toggle('tf-weak-text', minA < 0.55 || (patterned && textInFuzzy));
  }

  function alphaAt(geo, x) {
    var st = geo.stops;
    if (x <= st[0].at) return st[0].a;
    for (var i = 1; i < st.length; i++) {
      if (x <= st[i].at) {
        var p = st[i - 1], q = st[i];
        return p.a + (q.a - p.a) * (x - p.at) / Math.max(0.0001, q.at - p.at);
      }
    }
    return st[st.length - 1].a;
  }

  function clearChip(chip, info) {
    var layer = chip.querySelector(':scope > .tf-layer');
    if (layer) layer.remove();
    chip.classList.remove('tf-fz', 'tf-weak-text', 'tf-dark', 'tf-list');
    delete chip.dataset.tfSig;
    if (!info) { var ex = chip.querySelector(':scope > .tf-extras'); if (ex) ex.remove(); delete chip.dataset.tfSig2; }
    if (info) {
      if (info.timeEl) restoreText(info.timeEl);
      if (info.titleEl) restoreText(info.titleEl);
    } else {
      chip.querySelectorAll('[data-tf-out]').forEach(restoreText);
    }
  }

  /* ---------- binding new events ---------- */

  function bindPending(k, info, title) {
    var pend = S.keysWithPrefix('tf_pend:');
    if (!pend.length || !info.range) return null;
    var clean = C.titleMarkers(title).clean.trim();
    var chipDate = C.dateKey(info.sr);
    for (var i = 0; i < pend.length; i++) {
      var p = S.get(pend[i]);
      if (!p) continue;
      if (Date.now() - (p.t || 0) > 3 * 24 * 3600 * 1000) { S.remove(pend[i]); continue; }
      // title + date + start + end must all match (a same-named event on another day must not take it)
      if ((p.title || '').trim() !== clean) continue;
      if (p.start !== info.range.start || (p.end != null && p.end !== info.range.end)) continue;
      if (C.isDateKey(p.date) && chipDate && p.date !== chipDate) continue; // older entries used another date format
      var val = { s: p.s || null, e: p.e || null, t: Date.now() };
      S.set(k.ser ? 'tf_ser:' + k.ser : 'tf_ev:' + k.key, val); // new recurring event: the whole series
      S.remove(pend[i]);
      return val;
    }
    return null;
  }

  /* ---------- importing from the details popup ---------- */
  // Clicking an event opens a popup that shows the description. If it has a ⏳ line and this
  // computer has no record yet (e.g. the margin was entered on another computer), it is stored.
  function importFromDialogs() {
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var dlg = dialogs[i];
      var txt = dlg.innerText || '';
      if (txt.indexOf('⏳') < 0) continue;
      var fz = C.parseDescLine(txt);
      if (!fz) continue;
      var idEl = dlg.querySelector('[data-eventid]');
      if (!idEl) continue;
      var d = C.decodeEventId(idEl.getAttribute('data-eventid'));
      if (!d || !d.eid) continue;
      var key = 'tf_ev:' + d.eid + '|' + d.cal;
      var ser = C.seriesId(d.eid);
      if (S.get(key) || (ser && C.seriesValue(S.get('tf_ser:' + ser + '|' + d.cal), d.eid))) continue;
      // Only this instance: with "This event only" the ⏳ line is in this instance's description alone
      S.set(key, { s: fz.s, e: fz.e, t: Date.now() });
    }
  }

  /* ---------- stripe phase ----------
   * In one column, two striped events whose tails (or blocks) overlap must have opposite phases so
   * one's stripes fall into the other's gaps. Going bottom to top, each event takes the opposite of
   * the topmost overlapping event below it.
   */
  function assignPhases(items) {
    var fzs = items.filter(function (x) { return x.needGrid && x.fz && x.geo; });
    fzs.sort(function (p, q) { return p.z - q.z || p.order - q.order; });
    fzs.forEach(function (b, i) {
      var below = null;
      for (var j = i - 1; j >= 0; j--) {
        var a = fzs[j];
        if (a.parent !== b.parent) continue;
        if (Math.min(a.px + a.pw, b.px + b.pw) - Math.max(a.px, b.px) < 1) continue;
        var from = Math.max(a.start + a.geo.from, b.start + b.geo.from);
        var to = Math.min(a.start + a.geo.to, b.start + b.geo.to);
        if (to - from < 1) continue;
        below = a; break;
      }
      b.phase = below ? 1 - below.phase : 0;
    });
  }

  /* ---------- protection layer ---------- */

  var health = { status: null, badScans: 0, errors: [] };

  var VERSION = '';
  try { VERSION = chrome.runtime.getManifest().version; } catch (e) { /* not in an extension */ }

  // Never throws: it runs inside catch blocks, also after the extension context is gone.
  function report(status, detail) {
    if (health.status === status) return;
    health.status = status;
    try { S.setLocal('tf_health', { status: status, detail: detail || '', t: Date.now(), ver: VERSION }); } catch (e) { /* ignore */ }
  }

  // Errors are counted per scan, not per call: one broken block that fails on every scan must not
  // switch the whole extension off (scans run on most page changes). A scan counts as bad when
  // a page-wide step failed or at least half of the blocks failed.
  var scanErr = { blocks: 0, global: false };
  function noteError(e, where) {
    console.warn('[Fuzzy Times] ' + where, e);
    if (where === 'read' || where === 'draw') scanErr.blocks++; else scanErr.global = true;
    if (where === 'scan') endScanErrors(0); // the scan itself died: it never reaches its own end
  }

  function endScanErrors(total) {
    var bad = scanErr.global || (scanErr.blocks > 0 && scanErr.blocks >= Math.max(1, total / 2));
    scanErr = { blocks: 0, global: false };
    if (!bad) return;
    var now = Date.now();
    health.errors = health.errors.filter(function (t) { return now - t < 60000; });
    health.errors.push(now);
    if (health.errors.length >= 30 && !stopped) stopAll('errors');
  }

  // Too many errors: take everything off the page so Google Calendar looks and works as normal.
  function stopAll(why) {
    stopped = true;
    try {
      document.querySelectorAll('[data-eventchip]').forEach(function (c) { clearChip(c, null); });
    } catch (e) { /* ignore */ }
    report('stopped', why);
  }

  // Is there an element with an event id that should have been an event block?
  // The full edit page has no blocks at all, and menus/dialogs there (and elsewhere) also carry
  // data-eventid: those must not count as "the structure changed".
  var NOT_BLOCK = '[role="menu"],[role="menuitem"],[role="listbox"],[role="dialog"],[role="alertdialog"],[data-menu-uid]';
  function strayEventIds() {
    if (/\/r\/eventedit(\/|$|\?)/.test(location.pathname)) return false;
    var els = document.querySelectorAll('[data-eventid]');
    for (var i = 0; i < els.length; i++) {
      if (!els[i].closest(NOT_BLOCK)) return true;
    }
    return false;
  }

  // Called after each scan with what could and could not be read.
  function checkHealth(chips, needed, failed) {
    if (!chips) {
      // Event ids are still on the page but our block selector finds nothing: the structure changed.
      if (strayEventIds()) { health.badScans++; if (health.badScans >= 3) report('degraded', 'structure'); }
      return;
    }
    if (needed >= 2 && failed / needed >= 0.5) {
      health.badScans++;
      if (health.badScans >= 3) report('degraded', 'times');
    } else if (needed > 0) {
      health.badScans = 0;
      report('ok');
    }
  }

  var lastLang = null;
  function noteLanguage() {
    var l = document.documentElement.lang || '';
    if (l && l !== lastLang) { lastLang = l; S.setLocal('tf_calLang', l); }
  }

  /* ---------- main scan ---------- */

  function scan() {
    scheduled = false;
    if (stopped) return;
    settings = S.settings();
    noteLanguage();
    var chips = Array.prototype.slice.call(document.querySelectorAll('[data-eventchip][data-eventid]'));
    if (!settings.enabled) { chips.forEach(function (c) { clearChip(c, null); }); return; }
    try { importFromDialogs(); } catch (e) { noteError(e, 'import'); }

    var items = [];
    chips.forEach(function (chip) {
      try { items.push({ chip: chip, grid: isTimeGrid(chip), info: analyse(chip) }); }
      catch (e) { noteError(e, 'read'); }
    });
    var ppm = computePpm(items);
    // day/week grid: the position gives the time when the text couldn't be read
    items.forEach(function (x) {
      if (!x.grid || x.info.range) return;
      var pr = positionRange(x.chip, columnPpm(x.chip) || ppm);
      if (pr) x.info.range = pr;
    });
    var hasPending = S.keysWithPrefix('tf_pend:').length > 0;
    var needed = 0, failed = 0;

    items.forEach(function (x, idx) {
      var chip = x.chip, info = x.info;
      try {
        var k = chipKey(chip);
        var title = info.titleEl ? origText(info.titleEl) : '';
        var stored = storedFor(k);
        if (!stored && k && hasPending) stored = bindPending(k, info, title);
        var fz = C.resolveFuzzy(stored, title, settings);
        if (fz) {
          needed++;
          // an all-day event has no time at all; only count blocks that do show one
          if (!info.range && (x.grid || C.clockTokens(info.sr).length || info.timeEl)) failed++;
        }
        // block geometry for overlap handling (day/week view)
        if (x.grid && info.range) {
          x.fz = fz;
          x.D = info.range.end - info.range.start;
          // start in this column's minutes (a block after midnight starts the event "before" the column)
          var seg = segmentOf(chip, info.range, columnPpm(chip) || ppm);
          x.off = seg ? seg.off : 0;
          x.colStart = seg ? seg.colStart : null;
          x.start = seg ? seg.colStart - seg.off : info.range.start;
          x.geo = C.geometry(x.D, fz, settings);
          x.color = chipColor(chip);
          x.parent = chip.parentElement;
          x.z = parseInt(chip.style.zIndex, 10) || 0;
          x.order = idx;
          x.left = chip.offsetLeft;
          x.width = chip.offsetWidth;
          var cp = chipPos(chip);
          x.px = cp.x; x.py = cp.y; x.pw = cp.w;
        }
        if (!fz || !info.range) { clearChip(chip, info); return; }

        // hide the ~ in the title
        if (info.titleEl) {
          if (settings.hideTitleMarker) {
            var clean = C.titleMarkers(title).clean;
            setText(info.titleEl, clean || title);
          } else restoreText(info.titleEl);
        }
        // time label
        if (info.timeEl) setText(info.timeEl, C.markTimeLabel(origText(info.timeEl), fz));

        if (x.grid) x.needGrid = true; // the stripe phase is assigned once every block is known
        else chip.classList.add('tf-list');
        chip.dataset.tfKey = k ? k.key : '';
      } catch (e) {
        noteError(e, 'draw');
      }
    });
    if (isStriped(settings.style)) { try { assignPhases(items); } catch (e) { noteError(e, 'phase'); } }
    items.forEach(function (x) {
      if (!x.needGrid) return;
      try { renderGrid(x.chip, x.info, x.fz, ppm, x); } catch (e) { noteError(e, 'draw'); }
    });
    try { computeExtras(items, ppm); } catch (e) { noteError(e, 'lines/blend'); }
    endScanErrors(chips.length);
    checkHealth(chips.length, needed, failed);
  }

  function schedule() {
    if (scheduled || stopped) return;
    scheduled = true;
    // requestAnimationFrame stops in a background tab; a plain timer always runs
    setTimeout(function () { try { scan(); } catch (e) { scheduled = false; noteError(e, 'scan'); } }, 80);
  }

  function ownMutation(m) {
    var t = m.target;
    if (t.nodeType !== 1) t = t.parentElement;
    if (!t) return false;
    if (t.closest && t.closest('.tf-layer,.tf-extras,.tf-editor,.tf-quick')) return true;
    if (m.type === 'childList') {
      var nodes = Array.prototype.slice.call(m.addedNodes).concat(Array.prototype.slice.call(m.removedNodes));
      if (nodes.length && nodes.every(function (n) { return n.nodeType === 1 && n.classList && (n.classList.contains('tf-layer') || n.classList.contains('tf-extras') || n.classList.contains('tf-editor') || n.classList.contains('tf-quick')); })) return true;
      if (nodes.length && nodes.every(function (n) { return n.nodeType === 3; }) && t.dataset && t.dataset.tfOut != null && t.textContent === t.dataset.tfOut) return true;
    }
    if (m.type === 'attributes' && (m.attributeName === 'class' || /^data-tf/.test(m.attributeName || ''))) return true;
    return false;
  }

  /* ---------- avoiding flicker ----------
   * When something is clicked (e.g. an empty slot) Google redraws the inside of the event blocks
   * and removes the extension's layers and markers. Waiting 80 ms for the scan showed the plain
   * blocks for a few frames and fading events "blinked". The observer callback runs before the
   * next paint, so if something of ours was removed, the scan runs right away.
   */
  function needsRepair() {
    var cs = document.querySelectorAll('[data-eventchip][data-tf-sig]');
    for (var i = 0; i < cs.length; i++) {
      if (!cs[i].classList.contains('tf-fz') || !cs[i].querySelector(':scope > .tf-layer')) return true;
    }
    var es = document.querySelectorAll('[data-eventchip][data-tf-sig2]');
    for (var j = 0; j < es.length; j++) if (!es[j].querySelector(':scope > .tf-extras')) return true;
    var ts = document.querySelectorAll('[data-tf-out]');
    for (var k = 0; k < ts.length; k++) if (ts[k].textContent !== ts[k].dataset.tfOut) return true;
    return false;
  }

  var syncScans = [];
  function repairNow() {
    // guard against a loop that keeps triggering itself: limit immediate scans in a short time
    var now = Date.now();
    syncScans = syncScans.filter(function (t) { return now - t < 1000; });
    if (syncScans.length >= 10) { schedule(); return; }
    syncScans.push(now);
    try { scan(); } catch (e) { noteError(e, 'scan'); }
  }

  function start() {
    S.load().then(function () {
      try { scan(); } catch (e) { noteError(e, 'scan'); }
      var mo = new MutationObserver(function (muts) {
        if (stopped) { mo.disconnect(); return; }
        // Removing a layer looks like "our own change" (only a tf-layer node goes away);
        // needsRepair tells them apart: if we removed it ourselves, we already put a new one in.
        var foreign = false, removedOurs = false;
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (!foreign && !ownMutation(m)) foreign = true;
          if (!removedOurs && m.type === 'childList') {
            for (var j = 0; j < m.removedNodes.length; j++) {
              var n = m.removedNodes[j];
              if (n.nodeType === 1 && n.classList && (n.classList.contains('tf-layer') || n.classList.contains('tf-extras'))) { removedOurs = true; break; }
            }
          }
        }
        if (!foreign && !removedOurs) return;
        var repair = false;
        try { repair = settings.enabled && needsRepair(); } catch (e) { /* ignore */ }
        if (repair) repairNow(); else if (foreign) schedule();
      });
      mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'data-eventid'] });
      S.onChange(schedule);
      root.addEventListener('resize', schedule);
    });
  }

  root.TFContent = { scan: scan, analyse: analyse, chipKey: chipKey, positionRange: positionRange, segmentOf: segmentOf, columnPpm: columnPpm, health: health, strayEventIds: strayEventIds };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(typeof self !== 'undefined' ? self : this);
