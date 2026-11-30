/*
 * Fuzzy Times - pure helpers (no DOM).
 * Time parsing, title markers, description line, fade geometry.
 * The same file is used by the extension and by the tests.
 *
 * Text written by Google Calendar (times, dates) depends on the Calendar language, so every
 * parser here accepts all supported languages at once instead of assuming one.
 */
(function (root) {
  'use strict';

  var I = root.TFI18n || (typeof require === 'function' ? require('./i18n.js') : null);

  var DEFAULTS = {
    enabled: true,
    lang: 'auto',            // auto = follow Google Calendar's language
    style: 'fade',           // fade | stripes | dashed | fadeStripes
    autoRatio: 0.5,
    autoMin: 20,
    autoMax: 60,
    titleMarker: true,
    hideTitleMarker: true,
    descLine: true,
    defaultStartMode: 'around',
    defaultEndMode: 'after',
    showMarks: true,         // dashed line at the entered time on the uncertain side
    overlap: 'mix'           // when tails overlap: mix (colors blend) | light (like light) | off
    // 'comb' (interlocking teeth) was removed on 2026-11-26: it produced lines in every style.
  };

  var MODES = ['around', 'after', 'before'];

  // The one place the automatic-margin limits live; the options page reads them from here too.
  var LIMITS = {
    ratio: [0.05, 1],   // share of the event length (the options page shows it as 5-100 %)
    minutes: [5, 240],  // automatic margin floor / ceiling
    margin: [1, 600]    // a margin typed for one event
  };

  function withDefaults(s) {
    var out = {};
    for (var k in DEFAULTS) out[k] = DEFAULTS[k];
    if (s) for (var j in s) if (s[j] !== undefined && s[j] !== null) out[j] = s[j];
    out.autoMin = Math.round(clampNum(out.autoMin, LIMITS.minutes[0], LIMITS.minutes[1], DEFAULTS.autoMin));
    out.autoMax = Math.round(clampNum(out.autoMax, LIMITS.minutes[0], LIMITS.minutes[1], DEFAULTS.autoMax));
    if (out.autoMin > out.autoMax) { out.autoMin = DEFAULTS.autoMin; out.autoMax = DEFAULTS.autoMax; }
    out.autoRatio = clampNum(out.autoRatio, LIMITS.ratio[0], LIMITS.ratio[1], DEFAULTS.autoRatio);
    if (MODES.indexOf(out.defaultStartMode) < 0) out.defaultStartMode = DEFAULTS.defaultStartMode;
    if (MODES.indexOf(out.defaultEndMode) < 0) out.defaultEndMode = DEFAULTS.defaultEndMode;
    if (['mix', 'light', 'off'].indexOf(out.overlap) < 0) out.overlap = DEFAULTS.overlap;
    if (['fade', 'stripes', 'dashed', 'fadeStripes'].indexOf(out.style) < 0) out.style = DEFAULTS.style;
    if (out.lang !== 'auto' && !(I && I.normalize(out.lang))) out.lang = 'auto';
    return out;
  }

  function clampNum(v, lo, hi, dflt) {
    v = Number(v);
    if (!isFinite(v)) return dflt;
    return Math.min(hi, Math.max(lo, v));
  }

  /* ---------- Text normalisation ---------- */

  // Non-breaking / thin spaces -> space, full-width digits and colon -> ASCII,
  // "a. m." / "p.m." / "A.M." -> "am" / "pm"
  function norm(str) {
    return String(str == null ? '' : str)
      .replace(/[    ]/g, ' ')
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/：/g, ':')
      .replace(/(^|[^\p{L}])([ap])\.?\s?m\.?(?![\p{L}])/giu, function (m, pre, ap) { return pre + ap.toLowerCase() + 'm'; });
  }

  // Meridiem words in the supported languages -> 'am' | 'pm'
  var MERIDIEM = { am: 'am', pm: 'pm', 'öö': 'am', 'ös': 'pm', '午前': 'am', '午後': 'pm' };
  var MER = 'am|pm|öö|ös|午前|午後';

  /* ---------- Clock parsing ----------
   * One clock token in any supported language:
   *   "12", "12:30", "1pm", "12:30pm", "13:00", "ÖÖ 9:00", "9:00 ÖS", "10 h 30", "10h",
   *   "午前10時", "10時30分", "午後1:30"
   */
  var TOKEN_SRC = '(?:(' + MER + ')\\s*)?(\\d{1,2})(?:\\s*([:.h時])\\s*(\\d{2})?)?\\s*分?\\s*(' + MER + ')?';
  var CLOCK_RE = new RegExp('^\\s*' + TOKEN_SRC + '\\s*$', 'iu');

  function makeClock(m) {
    var h = parseInt(m[2], 10);
    var min = m[4] ? parseInt(m[4], 10) : 0;
    var suf = MERIDIEM[(m[1] || m[5] || '').toLowerCase()] || '';
    if (h > 24 || min > 59) return null;
    if (suf && h > 12) return null; // "午前0時" (midnight) is valid in Japanese
    return { h: h, min: min, suf: suf, strict: !!(suf || m[4] || m[3] === 'h' || m[3] === '時') };
  }

  function parseClockPart(str) {
    if (str == null) return null;
    var m = CLOCK_RE.exec(norm(str));
    if (!m) return null;
    var c = makeClock(m);
    if (!c) return null;
    return { h: c.h, min: c.min, suf: c.suf };
  }

  // All "strict" clock tokens in a text (they carry minutes, a meridiem, "h" or "時");
  // bare numbers are skipped because they are usually days or years.
  function clockTokens(text) {
    var re = new RegExp('(?<![\\d:.])' + TOKEN_SRC + '(?![\\d])', 'giu');
    var out = [], m, s = norm(text);
    while ((m = re.exec(s))) {
      var c = makeClock(m);
      if (c && c.strict) out.push({ h: c.h, min: c.min, suf: c.suf });
    }
    return out;
  }

  function toMinutes(p, suf) {
    var h = p.h;
    suf = suf || p.suf;
    if (suf === 'pm') { if (h < 12) h += 12; }
    else if (suf === 'am') { if (h === 12) h = 0; }
    return h * 60 + p.min;
  }

  function rangeOf(a, b) {
    var sa = a.suf || b.suf; // "12 - 1pm": take the start's meridiem from the end
    var start = toMinutes(a, sa);
    var end = toMinutes(b, b.suf || sa);
    // "午前9時～12時": an end without its own meridiem that would fall before the start crosses noon, not midnight
    // ("午後11時～1時" crosses midnight instead: take the earliest of the candidates after the start)
    if (end <= start && !b.suf && sa) {
      var flip = toMinutes(b, sa === 'am' ? 'pm' : 'am');
      end = [end, flip, end + 1440, flip + 1440].filter(function (v) { return v > start; })
        .reduce(function (x, y) { return Math.min(x, y); });
    }
    if (end <= start) end += 24 * 60; // crosses midnight
    return { start: start, end: end };
  }

  // Range separators Google uses between two times: hyphen, en/em dash, wave dashes (ja)
  var RANGE_SEP = /\s*[-–—～〜]\s*/;

  /*
   * A time label with a word between the two times, as Google writes it in some languages:
   *   "9 bis 11AM" (de), "De 9 à 11am" (fr). Groups: prefix, start, separator, end, tail.
   */
  var TOKEN_NC = TOKEN_SRC.replace(/\((?!\?)/g, '(?:');
  var LABEL_RE = new RegExp('^(\\s*(?:\\p{L}{1,3}\\s+)?)(' + TOKEN_NC + ')(\\s*(?:[-–—～〜]|\\p{L}{1,5})\\s*)(' + TOKEN_NC + ')(\\s*)$', 'iu');

  // "12 - 1pm", "11am - 1pm", "12:30 – 13:30", "10 h – 11 h", "午前10時～11時", "9 bis 11AM", "De 9 à 11am"
  function parseRange(text) {
    if (!text) return null;
    var s = norm(text);
    var parts = s.split(RANGE_SEP);
    var a = null, b = null;
    if (parts.length === 2) { a = parseClockPart(parts[0]); b = parseClockPart(parts[1]); }
    if (!a || !b) {
      var m = LABEL_RE.exec(s);
      if (!m) return null;
      a = parseClockPart(m[2]); b = parseClockPart(m[4]);
      if (!a || !b) return null;
    }
    return rangeOf(a, b);
  }

  /*
   * Screen-reader text of an event chip, e.g.
   *   "12pm ile 1pm arası, Title, Takvim: ...", "2:30pm to 3:30pm, Title, Calendar: ...",
   *   "10:00 bis 11:00, Titel, ...", "午前10時～午前11時、タイトル、..."
   * The time is the first comma-separated part in every language we have seen; we only read
   * that part and require exactly two clock tokens in it (a multi-day event starts with a date).
   */
  function parseSrTimes(sr) {
    if (!sr) return null;
    var first = norm(sr).split(/[,、，،]/)[0];
    var tk = clockTokens(first);
    if (tk.length !== 2) return null;
    var r = rangeOf(tk[0], tk[1]);
    // Dates inside the time part (no commas): "25 Kasım 2026 saat 11:45pm ile 26 Kasım 2026 saat 12am arası".
    // The day difference between the two dates sets the end (crossing midnight = 1 day, multi-day = more).
    var ym = /(?:19|20)\d{2}(?!\d)/.exec(first);
    if (ym) {
      var cut = ym.index + 4;
      var d0 = dateKey(first.slice(0, cut)), d1 = dateKey(first.slice(cut));
      if (isDateKey(d0) && isDateKey(d1)) {
        var p0 = d0.split('-'), p1 = d1.split('-');
        var diff = Math.round((Date.UTC(+p1[0], p1[1] - 1, +p1[2]) - Date.UTC(+p0[0], p0[1] - 1, +p0[2])) / 864e5);
        var end = toMinutes(tk[1], tk[1].suf || tk[0].suf) + diff * 1440;
        if (diff > 0 && end > r.start) r = { start: r.start, end: end };
      }
    }
    return r;
  }

  /* ---------- Title markers ---------- */

  function titleMarkers(title) {
    var t = String(title || '');
    var start = /^\s*~/.test(t);
    var end = /~\s*$/.test(t);
    var clean = t.replace(/^\s*~\s*/, '').replace(/\s*~\s*$/, '');
    if (clean === '' && (start || end)) { start = false; end = true; clean = ''; }
    return { start: start, end: end, clean: clean };
  }

  function applyTitleMarkers(title, start, end) {
    var clean = titleMarkers(title).clean;
    if (!clean.trim()) return clean; // no markers on an empty title ("~ " would read as an end marker)
    return (start ? '~ ' : '') + clean + (end ? ' ~' : '');
  }

  /* ---------- Date key ----------
   * Turns a date written by Google in any supported language into "YYYY-M-D":
   *   "26 Kas 2026", "Perşembe, 26 Kasım 2026", "Nov 26, 2026", "26. Nov. 2026",
   *   "26 de nov. de 2026", "2026年11月26日" -> "2026-11-26". Returns null if no date is found.
   * Month names come from the browser's own Intl data, so no hand-written tables.
   */
  var monthCache = null;
  function monthNames() {
    if (monthCache) return monthCache;
    var list = [];
    var langs = (I ? I.LANGS : ['en']).concat(['pt-BR', 'pt-PT', 'es-419']);
    langs.forEach(function (lang) {
      for (var m = 0; m < 12; m++) {
        var d = new Date(Date.UTC(2026, m, 15));
        ['long', 'short'].forEach(function (w) {
          try {
            var a = new Intl.DateTimeFormat(lang, { month: w, timeZone: 'UTC' }).format(d);
            var parts = new Intl.DateTimeFormat(lang, { day: 'numeric', month: w, timeZone: 'UTC' }).formatToParts(d);
            var b = parts.filter(function (p) { return p.type === 'month'; }).map(function (p) { return p.value; })[0];
            [a, b].forEach(function (n) {
              n = cleanWord(n);
              if (n && !/\d/.test(n) && n.length >= 3) list.push({ n: n, m: m + 1 });
            });
          } catch (e) { /* language not available */ }
        });
      }
    });
    // Some Chrome builds ship without Azerbaijani month names; English "Sept" is also used.
    ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
      .forEach(function (n, i) { list.push({ n: n, m: i + 1 }); });
    list.push({ n: 'sept', m: 9 });
    monthCache = list;
    return list;
  }

  function cleanWord(w) { return String(w || '').toLowerCase().normalize('NFC').replace(/\./g, '').trim(); }

  function monthOf(word) {
    var w = cleanWord(word);
    if (w.length < 3) return null;
    var names = monthNames(), hit = null;
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      if (n.n === w || (w.length >= 3 && n.n.indexOf(w) === 0)) {
        if (hit && hit !== n.m) return null; // ambiguous
        hit = n.m;
      }
    }
    return hit;
  }

  function dateKey(text) {
    var t = norm(text);
    var m = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(t);
    if (m) return m[1] + '-' + (+m[2]) + '-' + (+m[3]);
    m = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t);
    if (m) return m[1] + '-' + (+m[2]) + '-' + (+m[3]);
    // Take the LAST date in the text: the date ends the screen-reader text (a title may hold one
    // too), and a short weekday before it ("mar. 26 nov. 2026", fr/es Tuesday) can look like a month.
    var wre = /\p{L}+\.?/gu, w, found = null;
    while ((w = wre.exec(t))) {
      var mon = monthOf(w[0]);
      if (!mon) continue;
      var before = t.slice(0, w.index), after = t.slice(w.index + w[0].length);
      var dm = /(?<!\d)(\d{1,2})\.?\s*(?:de\s+)?$/.exec(before) || /^\s*(\d{1,2})(?!\d)/.exec(after);
      var ym = /^[^\d]*?(?:\d{1,2}[^\d]+)?((?:19|20)\d{2})(?!\d)/.exec(after);
      if (!dm || !ym) continue;
      var day = +dm[1];
      if (day < 1 || day > 31) continue;
      found = ym[1] + '-' + mon + '-' + day;
    }
    if (found) return found;
    m = /(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{4})(?!\d)/.exec(t); // 26.11.2026 (day first)
    if (m) {
      var d1 = +m[1], m1 = +m[2];
      if (m1 > 12 && d1 <= 12) { var sw = d1; d1 = m1; m1 = sw; } // 11/26/2026 (month first)
      if (m1 >= 1 && m1 <= 12 && d1 >= 1 && d1 <= 31) return m[3] + '-' + m1 + '-' + d1;
    }
    return null;
  }

  function isDateKey(k) { return /^\d{4}-\d{1,2}-\d{1,2}$/.test(String(k || '')); }

  /* ---------- Description line ----------
   * Written in the user's language, read in any language:
   *   "⏳ Approximate time · start: around (30 min) · end: or later (auto)"
   *   "⏳ Belirsiz saat · başlangıç: civarı (30 dk) · bitiş: veya sonrası (otomatik)"
   */

  function tr(lang, key, vars) { return I ? I.t(lang, key, vars) : key; }

  function colon(lang) { return lang === 'fr' ? ' : ' : ': '; }

  function sideText(lang, labelKey, side) {
    if (!side) return '';
    return ' · ' + tr(lang, labelKey) + colon(lang) + tr(lang, side.mode) + ' (' + (side.m ? tr(lang, 'min', { n: side.m }) : tr(lang, 'descAuto')) + ')';
  }

  function formatDescLine(fz, lang) {
    if (!fz || (!fz.s && !fz.e)) return '';
    lang = lang || 'en';
    return '⏳ ' + tr(lang, 'descPrefix') + sideText(lang, 'descStart', fz.s) + sideText(lang, 'descEnd', fz.e);
  }

  var lookups = null;
  function descLookups() {
    if (lookups) return lookups;
    function list(key) { return (I ? I.all(key) : []).map(cleanWord); }
    lookups = {
      prefix: list('descPrefix').concat(list('panelTitle')),
      s: list('descStart').concat(list('start')),
      e: list('descEnd').concat(list('end')),
      modes: MODES.map(function (md) { return { mode: md, words: list(md) }; })
    };
    return lookups;
  }

  function parseSegment(seg) {
    var m = /^\s*(.+?)\s*[:：]\s*(.+?)\s*(?:[(（]\s*(.*?)\s*[)）])?\s*$/.exec(seg);
    if (!m) return null;
    var L = descLookups(), label = cleanWord(m[1]), modeTxt = cleanWord(m[2]);
    var which = L.s.indexOf(label) >= 0 ? 's' : L.e.indexOf(label) >= 0 ? 'e' : null;
    if (!which) return null;
    var mode = null;
    L.modes.forEach(function (x) { if (!mode && x.words.indexOf(modeTxt) >= 0) mode = x.mode; });
    if (!mode) return null;
    var num = m[3] ? /(\d+)/.exec(m[3]) : null;
    return { which: which, side: { mode: mode, m: num ? parseInt(num[1], 10) : null } };
  }

  function parseDescLine(text) {
    if (!text) return null;
    var lines = String(text).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      if (!isDescLine(lines[i])) continue;
      var segs = lines[i].split('·').slice(1), out = { s: null, e: null };
      segs.forEach(function (sg) { var p = parseSegment(sg); if (p) out[p.which] = p.side; });
      if (out.s || out.e) return out;
    }
    return null;
  }

  function isDescLine(line) {
    var s = String(line || '');
    var at = s.indexOf('⏳');
    if (at < 0) return false;
    var rest = cleanWord(s.slice(at + 1).split('·')[0]);
    return descLookups().prefix.some(function (p) { return rest.indexOf(p) === 0; });
  }

  /* ---------- Resolving ---------- */

  function normSide(side) {
    if (!side) return null;
    var mode = MODES.indexOf(side.mode) >= 0 ? side.mode : 'around';
    var m = side.m == null || side.m === '' ? null : Number(side.m);
    if (m != null && (!isFinite(m) || m <= 0)) m = null;
    return { mode: mode, m: m };
  }

  /**
   * Works out how uncertain an event is.
   * Priority: stored data > ~ markers in the title (with the default directions).
   * stored: {s, e} or null. A null s/e in stored data means that side is exact.
   */
  function resolveFuzzy(stored, title, settings) {
    settings = withDefaults(settings);
    if (stored && (stored.s || stored.e)) {
      return { s: normSide(stored.s), e: normSide(stored.e), source: 'stored' };
    }
    if (stored && stored.off) return null;
    var tm = titleMarkers(title);
    if (!tm.start && !tm.end) return null;
    return {
      s: tm.start ? { mode: settings.defaultStartMode, m: null } : null,
      e: tm.end ? { mode: settings.defaultEndMode, m: null } : null,
      source: 'title'
    };
  }

  function autoMargin(duration, settings) {
    settings = withDefaults(settings);
    var v = Math.round(duration * settings.autoRatio / 5) * 5;
    return Math.max(settings.autoMin, Math.min(settings.autoMax, v));
  }

  function marginOf(side, duration, settings) {
    if (!side) return 0;
    return side.m ? side.m : autoMargin(duration, settings);
  }

  /* ---------- Geometry ---------- */

  /**
   * Fade geometry in minutes, relative to the event start.
   * Returns { from, to, stops:[{at, a}], solidFrom, solidTo, sZone:[a,b]|null, eZone:[a,b]|null }
   *  - from/to: start/end of the layer relative to the event start (from may be <= 0)
   *  - stops: opacity (0..1) points between from and to
   */
  function geometry(duration, fz, settings) {
    var D = Math.max(1, duration);
    var sb = 0, se = 0, eb = D, ee = D;
    if (fz && fz.s) {
      var ms = marginOf(fz.s, D, settings);
      if (fz.s.mode === 'after') { sb = 0; se = ms; }
      else if (fz.s.mode === 'before') { sb = -ms; se = 0; }
      else { sb = -ms / 2; se = ms / 2; }
    }
    if (fz && fz.e) {
      var me = marginOf(fz.e, D, settings);
      if (fz.e.mode === 'after') { eb = D; ee = D + me; }
      else if (fz.e.mode === 'before') { eb = D - me; ee = D; }
      else { eb = D - me / 2; ee = D + me / 2; }
    }
    var from = Math.min(sb, 0), to = Math.max(ee, D);

    function rampS(x) { if (!(fz && fz.s)) return x >= 0 ? 1 : 0; if (x <= sb) return 0; if (x >= se) return 1; return (x - sb) / (se - sb); }
    function rampE(x) { if (!(fz && fz.e)) return x <= D ? 1 : 0; if (x >= ee) return 0; if (x <= eb) return 1; return (ee - x) / (ee - eb); }
    function alpha(x) { return Math.max(0, Math.min(1, Math.min(rampS(x), rampE(x)))); }

    var pts = [from, to, sb, se, eb, ee];
    // crossing point (on a short event the two ramps overlap)
    if (fz && fz.s && fz.e && se > eb) {
      var x = (sb * (ee - eb) + ee * (se - sb)) / ((ee - eb) + (se - sb));
      pts.push(x);
    }
    pts = pts.filter(function (p) { return p >= from && p <= to; })
      .sort(function (a, b) { return a - b; })
      .filter(function (p, i, arr) { return i === 0 || Math.abs(p - arr[i - 1]) > 0.01; });
    var stops = pts.map(function (p) { return { at: p, a: round3(alpha(p)) }; });

    return {
      from: from, to: to, stops: stops,
      sZone: fz && fz.s ? [sb, se] : null,
      eZone: fz && fz.e ? [eb, ee] : null,
      solidFrom: fz && fz.s ? se : 0,
      solidTo: fz && fz.e ? eb : D
    };
  }

  function round3(v) { return Math.round(v * 1000) / 1000; }

  /* ---------- Time label ---------- */

  function markStart(t, side) {
    if (!side) return t;
    if (side.mode === 'after') return t + '+';
    if (side.mode === 'before') return '≤' + t;
    return '~' + t;
  }

  function markEnd(t, side) { return markStart(t, side); }

  // "12 - 1pm" -> "12 - 1pm+" ; a single time ("12pm") only gets the start marker
  function markTimeLabel(label, fz) {
    if (!label || !fz) return label;
    var raw = String(label);
    var m = /^(\s*)(.*?)(\s*[-–—～〜]\s*)(.*?)(\s*)$/.exec(raw);
    if (m && parseClockPart(m[2]) && parseClockPart(m[4])) {
      return m[1] + markStart(m[2], fz.s) + m[3] + markEnd(m[4], fz.e) + m[5];
    }
    var w = LABEL_RE.exec(raw);
    if (w && parseClockPart(w[2]) && parseClockPart(w[4])) {
      return w[1] + markStart(w[2], fz.s) + w[3] + markEnd(w[4], fz.e) + w[5];
    }
    // a short event shows only its start time: the end's uncertainty is shown as " →~"
    if (parseClockPart(raw)) return markStart(raw.trim(), fz.s) + (fz.e ? ' →~' : '');
    return label;
  }

  /* ---------- Ids ---------- */

  // data-eventid: base64("<eventId> <calendarId-shortened>")
  function decodeEventId(b64) {
    try {
      var s = (typeof atob === 'function' ? atob : function (x) { return Buffer.from(x, 'base64').toString('binary'); })(
        String(b64).replace(/-/g, '+').replace(/_/g, '/'));
      var sp = s.split(' ');
      return { eid: sp[0], cal: sp[1] || '' };
    } catch (e) { return null; }
  }

  // Recurring instance: "abc_20261126T080000Z" -> series "abc"
  function seriesId(eid) {
    var m = /^(.+?)_(\d{8}(?:T\d{6}Z?)?)$/.exec(String(eid || ''));
    return m ? m[1] : null;
  }
  // "abc_20261205T120000Z" -> "20261205T120000Z" (sorts by time as a plain string)
  function instanceStamp(eid) {
    var m = /_(\d{8}(?:T\d{6}Z?)?)$/.exec(String(eid || ''));
    return m ? m[1] : null;
  }

  /* "This and following events": Google splits the series, but the Calendar page keeps showing the
   * old instance ids (checked on the real Calendar, 2026-11-28), so the split is stored on the
   * series record as dated parts:
   *   tf_ser value {s, e, off?, t, since: [{from: <stamp>, s, e, off?, t}, ...]}  (sorted by from)
   * An instance takes the last part that starts at or before it; earlier instances the base value. */
  function seriesValue(rec, eid) {
    if (!rec) return null;
    if (!rec.since || !rec.since.length) return rec;
    var st = instanceStamp(eid);
    var pick = null;
    for (var i = 0; i < rec.since.length; i++) {
      var p = rec.since[i];
      if (st && p && p.from && p.from <= st) pick = p;
    }
    var src = pick || rec;
    var out = { s: src.s || null, e: src.e || null, t: src.t || rec.t };
    if (src.off) out.off = true;
    return (out.s || out.e || out.off) ? out : null;
  }
  // The series record after "this and following" was chosen on instance eid with value val
  function splitSeries(rec, eid, val) {
    var from = instanceStamp(eid);
    if (!from) return val;
    var out = { s: rec ? rec.s || null : null, e: rec ? rec.e || null : null, t: rec && rec.t || Date.now() };
    if (rec && rec.off) out.off = true;
    var parts = (rec && rec.since ? rec.since : []).filter(function (p) { return p && p.from && p.from < from; });
    var np = { from: from, s: val.s || null, e: val.e || null, t: val.t || Date.now() };
    if (val.off) np.off = true;
    parts.push(np);
    out.since = parts;
    return out;
  }

  // "All events" on a split series: Google changes only the part this instance belongs to
  function setSeriesPart(rec, eid, val) {
    if (!rec || !rec.since || !rec.since.length) return val;
    var st = instanceStamp(eid);
    var idx = -1;
    for (var i = 0; i < rec.since.length; i++) if (st && rec.since[i] && rec.since[i].from <= st) idx = i;
    var out = JSON.parse(JSON.stringify(rec));
    var tgt = idx < 0 ? out : out.since[idx];
    tgt.s = val.s || null; tgt.e = val.e || null; tgt.t = val.t || Date.now();
    if (val.off) tgt.off = true; else delete tgt.off;
    return out;
  }

  /* ---------- checking records from a backup file ----------
   * Returns a clean copy of an event record, or null when the key or the value is not one this
   * extension writes (a hand-edited or foreign file must not put junk into synced storage). */
  var STAMP_RE = /^\d{8}(?:T\d{6}Z?)?$/;
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function cleanSide(x) {
    if (x === null || x === undefined) return null;
    if (!isObj(x) || MODES.indexOf(x.mode) < 0) return undefined;
    if (x.m === null || x.m === undefined) return { mode: x.mode, m: null };
    var m = Number(x.m);
    if (!isFinite(m) || Math.round(m) !== m || m < LIMITS.margin[0] || m > LIMITS.margin[1]) return undefined;
    return { mode: x.mode, m: m };
  }
  function cleanTime(t) { t = Number(t); return isFinite(t) && t > 0 && t <= Date.now() + 864e5 ? t : Date.now(); }
  function cleanValue(v) { // {s, e, off?, t}; undefined when broken
    if (!isObj(v)) return undefined;
    var s = cleanSide(v.s), e = cleanSide(v.e);
    if (s === undefined || e === undefined) return undefined;
    var out = { s: s, e: e, t: cleanTime(v.t) };
    if (v.off === true) out.off = true;
    return out;
  }
  function cleanRecord(key, v) {
    key = String(key || '');
    if (/^tf_(ev|ser):[^|\s]+\|[^|\s]*$/.test(key)) {
      var out = cleanValue(v);
      if (!out) return null;
      if (key.indexOf('tf_ser:') === 0 && v.since !== undefined) {
        if (!Array.isArray(v.since)) return null;
        var parts = [];
        for (var i = 0; i < v.since.length; i++) {
          var p = v.since[i], cp = cleanValue(p);
          if (!cp || !STAMP_RE.test(String(p.from || ''))) return null;
          cp.from = p.from;
          parts.push({ from: cp.from, s: cp.s, e: cp.e, t: cp.t, off: cp.off });
          if (!cp.off) delete parts[parts.length - 1].off;
        }
        parts.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
        if (parts.length) out.since = parts;
      }
      if (!out.s && !out.e && !out.off && !out.since) return null;
      return out;
    }
    if (/^tf_pend:[A-Za-z0-9]+$/.test(key)) {
      var pv = cleanValue(v);
      if (!pv || typeof v.title !== 'string' || v.title.length > 1000) return null;
      var st = Number(v.start), en = v.end == null ? null : Number(v.end);
      if (!isFinite(st) || st < 0 || st > 2880 || (en !== null && (!isFinite(en) || en < 0 || en > 4320))) return null;
      return { title: v.title, date: typeof v.date === 'string' ? v.date : null, start: st, end: en, s: pv.s, e: pv.e, t: pv.t };
    }
    return null;
  }

  var api = {
    DEFAULTS: DEFAULTS, MODES: MODES, LIMITS: LIMITS,
    withDefaults: withDefaults,
    parseClockPart: parseClockPart, parseRange: parseRange, parseSrTimes: parseSrTimes, clockTokens: clockTokens,
    titleMarkers: titleMarkers, applyTitleMarkers: applyTitleMarkers, dateKey: dateKey, isDateKey: isDateKey,
    formatDescLine: formatDescLine, parseDescLine: parseDescLine, isDescLine: isDescLine,
    resolveFuzzy: resolveFuzzy, autoMargin: autoMargin, marginOf: marginOf,
    geometry: geometry, markTimeLabel: markTimeLabel,
    decodeEventId: decodeEventId, seriesId: seriesId,
    instanceStamp: instanceStamp, seriesValue: seriesValue, splitSeries: splitSeries, setSeriesPart: setSeriesPart,
    cleanRecord: cleanRecord
  };

  root.TFCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
