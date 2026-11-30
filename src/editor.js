/*
 * Fuzzy Times - adds an "Approximate time" section to the event edit page.
 * On change it writes the ~ marker into the title and the ⏳ line into the description
 * (so the uncertainty is visible on the phone too). Details (direction, margin) are written
 * to Chrome storage when "Save" is clicked.
 */
(function (root) {
  'use strict';
  var C = root.TFCore, S = root.TFStore, I = root.TFI18n;
  if (!C || !S || !I) return;
  if (root.__tfEditorLoaded) return;
  root.__tfEditorLoaded = true;

  var MARGINS = [10, 15, 20, 30, 45, 60, 90, 120];
  var state = null; // { url, key, ser, fz }

  // Language of the extension's own texts: the setting, or Google Calendar's language
  function lang() { return I.resolve(S.settings().lang, document.documentElement.lang); }
  function t(key, vars) { return I.t(lang(), key, vars); }

  function isEditUrl() { return /\/r\/eventedit(\/|$|\?)/.test(location.pathname); }

  function urlKey() {
    var m = /\/r\/eventedit\/([^/?#]+)/.exec(location.pathname);
    if (!m) return null;
    var d = C.decodeEventId(decodeURIComponent(m[1]));
    if (!d || !d.eid) return null;
    var ser = C.seriesId(d.eid);
    return { key: d.eid + '|' + d.cal, ser: ser ? ser + '|' + d.cal : null, eid: d.eid, cal: d.cal };
  }

  // Elements are found by Google's stable ids first; translated aria-labels are only a fallback.
  function byLabel(tag, names, extra) {
    for (var i = 0; i < names.length; i++) {
      var el = document.querySelector(tag + '[aria-label="' + names[i].replace(/"/g, '\\"') + '"]' + (extra || ''));
      if (el) return el;
    }
    return null;
  }

  function titleInput() {
    return document.querySelector('#xTiIn input, input#xTiIn') || byLabel('input', I.CAL_LABELS.title);
  }
  function descBox() {
    return document.querySelector('#xDescIn [contenteditable="true"], #xDesc [contenteditable="true"]') ||
      byLabel('[contenteditable="true"]', I.CAL_LABELS.description);
  }
  function timeInput(which) {
    return document.querySelector(which === 's' ? '#xStTiIn input, input#xStTiIn' : '#xEnTiIn input, input#xEnTiIn');
  }
  function startDateInput() { return document.querySelector('#xStDaIn input, input#xStDaIn'); }
  function saveButton() { return document.getElementById('xSaveBu'); }
  function anchor() { return document.getElementById('xDesc') || (descBox() && descBox().closest('div')); }

  // Google's own model only picks up a value through "real typing"-like events (tested in the
  // quick popup): first try execCommand('insertText'), otherwise set it directly; then input/keyup/change.
  function setInputValue(input, value) {
    if (!input || input.value === value) return;
    var prev = document.activeElement;
    var ok = false;
    try {
      input.focus();
      input.select();
      ok = document.execCommand('insertText', false, value) && input.value === value;
    } catch (e) { ok = false; }
    if (!ok) {
      var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'End' }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    // give focus back to the panel's select (leaving the title also makes Google read the value)
    if (prev && prev !== input && prev !== document.body && typeof prev.focus === 'function' && prev.isConnected) prev.focus();
  }

  /* ---------- description line ---------- */

  function descText() { var b = descBox(); return b ? b.innerText : ''; }

  // Text node that holds the ⏳ line (in any language)
  function findDescLineNode(box) {
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = walker.nextNode())) {
      if (C.isDescLine(n.nodeValue)) return n;
    }
    return null;
  }

  function writeDescLine(line) {
    var box = descBox();
    if (!box) return false;
    var existing = findDescLineNode(box);
    if (existing) {
      if (line) {
        if (existing.nodeValue !== line) existing.nodeValue = line;
      } else {
        // remove the line (together with the <br> after it)
        var parent = existing.parentNode;
        var next = existing.nextSibling;
        existing.remove();
        if (next && next.nodeName === 'BR') next.remove();
        if (parent && parent !== box && parent.nodeName === 'DIV' && !parent.textContent.trim() && !parent.querySelector('img')) parent.remove();
      }
    } else if (line) {
      // The Calendar page uses Trusted Types: innerHTML is not allowed, only DOM nodes.
      var hasText = box.innerText.trim().length > 0;
      var div = document.createElement('div');
      div.textContent = line;
      if (!hasText) {
        box.replaceChildren(div);
      } else if (box.firstElementChild && box.firstElementChild.nodeName === 'DIV') {
        box.insertBefore(div, box.firstChild); // lines are <div>s, so the new one is too
      } else {
        box.insertBefore(document.createElement('br'), box.firstChild);
        box.insertBefore(document.createTextNode(line), box.firstChild);
      }
    }
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: line || '' }));
    return true;
  }

  /* ---------- panel ---------- */

  function option(value, text, sel) {
    var o = document.createElement('option');
    o.value = value; o.textContent = text; if (sel) o.selected = true; return o;
  }

  function sideRow(label, which, side) {
    var row = document.createElement('div');
    row.className = 'tf-row';
    var lab = document.createElement('span');
    lab.textContent = label;
    var mode = document.createElement('select');
    mode.dataset.tf = which + '-mode';
    mode.setAttribute('aria-label', t('ariaMode', { label: label }));
    mode.appendChild(option('', t('exact'), !side));
    mode.appendChild(option('around', t('around'), side && side.mode === 'around'));
    mode.appendChild(option('after', t('after'), side && side.mode === 'after'));
    mode.appendChild(option('before', t('before'), side && side.mode === 'before'));

    var marg = document.createElement('select');
    marg.dataset.tf = which + '-margin';
    marg.setAttribute('aria-label', t('ariaMargin', { label: label }));
    var mv = side && side.m ? side.m : null;
    marg.appendChild(option('', t('auto'), !mv));
    var custom = mv && MARGINS.indexOf(mv) < 0;
    MARGINS.forEach(function (m) { marg.appendChild(option(String(m), t('min', { n: m }), mv === m)); });
    marg.appendChild(option('custom', t('custom'), custom));

    var num = document.createElement('input');
    num.type = 'number'; num.min = '1'; num.max = '600'; num.step = '1';
    num.dataset.tf = which + '-custom';
    num.value = custom ? String(mv) : '';
    num.style.display = custom ? '' : 'none';
    num.setAttribute('aria-label', t('ariaCustom', { label: label }));

    var dk = document.createElement('span');
    dk.textContent = t('margin');
    dk.style.minWidth = '0';
    dk.style.opacity = '0.75';

    row.appendChild(lab); row.appendChild(mode); row.appendChild(dk); row.appendChild(marg); row.appendChild(num);
    marg.disabled = !side;
    return row;
  }

  function readSide(panel, which) {
    var mode = panel.querySelector('[data-tf="' + which + '-mode"]').value;
    if (!mode) return null;
    var mv = panel.querySelector('[data-tf="' + which + '-margin"]').value;
    var m = null;
    if (mv === 'custom') {
      var n = parseInt(panel.querySelector('[data-tf="' + which + '-custom"]').value, 10);
      m = isFinite(n) && n >= C.LIMITS.margin[0] ? Math.min(C.LIMITS.margin[1], n) : null;
    } else if (mv) m = parseInt(mv, 10);
    return { mode: mode, m: m };
  }

  function currentRange() {
    var s = timeInput('s'), e = timeInput('e');
    if (!s || !e) return null;
    return C.parseRange(s.value + ' - ' + e.value);
  }

  function previewText(fz) {
    var s = timeInput('s'), e = timeInput('e');
    if (!fz || (!fz.s && !fz.e)) return t('previewExact');
    var lbl = s && e ? C.markTimeLabel(s.value + ' - ' + e.value, fz) : '';
    var r = currentRange();
    var set = S.settings();
    var parts = [];
    if (r) {
      var D = r.end - r.start;
      if (fz.s) parts.push(t('startFade', { n: C.marginOf(fz.s, D, set) }));
      if (fz.e) parts.push(t('endFade', { n: C.marginOf(fz.e, D, set) }));
    }
    return t('previewOn') + lbl + (parts.length ? ' · ' + parts.join(', ') : '');
  }

  function initialFuzzy(k) {
    var set = S.settings();
    var stored = k ? (S.get('tf_ev:' + k.key) || (k.ser ? C.seriesValue(S.get('tf_ser:' + k.ser), k.eid) : null)) : null;
    if (stored && (stored.s || stored.e)) return { s: stored.s || null, e: stored.e || null };
    if (stored && stored.off) return { s: null, e: null }; // the user chose "Exact" and saved
    var fromDesc = C.parseDescLine(descText());
    if (fromDesc) return fromDesc;
    var ti = titleInput();
    var fz = C.resolveFuzzy(null, ti ? ti.value : '', set);
    return fz ? { s: fz.s, e: fz.e } : { s: null, e: null };
  }

  function onPanelChange(panel) {
    ['s', 'e'].forEach(function (w) {
      var mode = panel.querySelector('[data-tf="' + w + '-mode"]').value;
      var marg = panel.querySelector('[data-tf="' + w + '-margin"]');
      var num = panel.querySelector('[data-tf="' + w + '-custom"]');
      marg.disabled = !mode;
      num.style.display = marg.value === 'custom' && mode ? '' : 'none';
    });
    var fz = { s: readSide(panel, 's'), e: readSide(panel, 'e') };
    state.fz = fz;
    state.dirty = true;
    var set = S.settings();
    if (set.titleMarker) {
      var ti = titleInput();
      if (ti) setInputValue(ti, C.applyTitleMarkers(ti.value, !!fz.s, !!fz.e));
    }
    // With the description line turned off, a ⏳ line written earlier is not left behind with old values
    var box = descBox();
    if (set.descLine) writeDescLine(C.formatDescLine(fz, lang()));
    else if (box && findDescLineNode(box)) writeDescLine(null);
    panel.querySelector('.tf-preview').textContent = previewText(fz);
  }

  function buildPanel(fz) {
    var panel = document.createElement('div');
    panel.className = 'tf-editor';
    var h = document.createElement('h3');
    h.textContent = '⏳ ' + t('panelTitle') + ' (Fuzzy Times)';
    panel.appendChild(h);
    panel.appendChild(sideRow(t('start'), 's', fz.s));
    panel.appendChild(sideRow(t('end'), 'e', fz.e));
    var pv = document.createElement('div');
    pv.className = 'tf-preview';
    pv.textContent = previewText(fz);
    panel.appendChild(pv);
    var hint = document.createElement('div');
    hint.className = 'tf-hint';
    hint.textContent = t('hint');
    panel.appendChild(hint);
    panel.addEventListener('change', function () { onPanelChange(panel); });
    panel.addEventListener('input', function (ev) { if (ev.target.type === 'number') onPanelChange(panel); });
    // Google's single-key shortcuts must not fire inside the panel (Ctrl/Cmd shortcuts such as Ctrl+S still pass)
    panel.addEventListener('keydown', function (ev) { if (!ev.ctrlKey && !ev.metaKey) ev.stopPropagation(); });
    return panel;
  }

  /* ---------- saving ----------
   * Clicking "Save" only records the request (with the title/time/date at that moment).
   * It is written to storage once the edit page is really left: if saving fails validation, or the
   * recurring-event question is cancelled, storage and the event must not drift apart.
   * "Cancel" (xCancelBu) drops the request.
   */

  function requestSave() {
    if (!state || !state.dirty) return;
    var ti = titleInput();
    var di = startDateInput();
    state.saveReq = {
      fz: state.fz || { s: null, e: null },
      title: ti ? C.titleMarkers(ti.value).clean.trim() : '',
      range: currentRange(),
      date: di ? C.dateKey(di.value) : null
    };
  }

  /*
   * Recurring event: after "Save" Google asks "This event / This and following events / All events"
   * (radio buttons, same order in every language; the first instance has no "following" option, and
   * "This event" is selected by default). The choice decides where the margin is stored.
   * Checked on the real Calendar (2026-11-27): the radios carry fixed values, used first; the order is the fallback.
   */
  var RECUR_VALUES = { Woal0c: 'this', Y8PVec: 'following', NkyfNe: 'all' };
  function recurrenceChoice() {
    var dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var radios = dialogs[i].querySelectorAll('input[type="radio"], [role="radio"]');
      if (radios.length < 2 || radios.length > 3) continue;
      for (var j = 0; j < radios.length; j++) {
        var r = radios[j];
        if (r.checked || r.getAttribute('aria-checked') === 'true') {
          if (RECUR_VALUES[r.value]) return RECUR_VALUES[r.value];
          return j === 0 ? 'this' : j === radios.length - 1 ? 'all' : 'following';
        }
      }
    }
    return null;
  }
  function noteRecurrenceChoice() {
    if (!state || !state.saveReq || !state.key || !state.key.ser) return;
    var c = recurrenceChoice();
    if (c) state.saveReq.scope = c;
  }
  // capture phase: the OK click is seen while the dialog (and the chosen radio) is still there
  ['click', 'change', 'keydown'].forEach(function (type) {
    document.addEventListener(type, function () { try { noteRecurrenceChoice(); } catch (e) { /* ignore */ } }, true);
  });

  function commit(st) {
    var req = st && st.saveReq;
    if (!req) return;
    st.saveReq = null;
    var fz = req.fz;
    var has = !!(fz.s || fz.e);
    var k = st.key;
    var val = has ? { s: fz.s, e: fz.e, t: Date.now() } : { off: true, t: Date.now() };
    if (k) {
      var scope = req.scope || 'all';
      if (k.ser && scope === 'all') {
        S.set('tf_ser:' + k.ser, C.setSeriesPart(S.get('tf_ser:' + k.ser), k.eid, val));
        if (S.get('tf_ev:' + k.key)) S.remove('tf_ev:' + k.key); // an old single-instance record must not shadow the series
      } else if (k.ser && scope === 'following') {
        // Google splits the series, but the Calendar page keeps the old instance ids, so the split
        // is stored as a dated part of the series record (see core.splitSeries).
        S.set('tf_ser:' + k.ser, C.splitSeries(S.get('tf_ser:' + k.ser), k.eid, val));
        // single-instance records from here on would shadow the new part
        var from = C.instanceStamp(k.eid);
        var base = 'tf_ev:' + C.seriesId(k.eid) + '_';
        S.keysWithPrefix(base).forEach(function (key) {
          var st = C.instanceStamp(key.slice(6).split('|')[0]);
          if (key.slice(key.lastIndexOf('|') + 1) === k.cal && st && from && st >= from) S.remove(key);
        });
      } else {
        S.set('tf_ev:' + k.key, val);
      }
    } else if (has && req.range) {
      var id = 'tf_pend:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      S.set(id, { title: req.title, date: req.date, start: req.range.start, end: req.range.end, s: fz.s, e: fz.e, t: Date.now() });
    }
  }

  function hookSave() {
    var btn = saveButton();
    if (btn && !btn.dataset.tfHooked) {
      btn.dataset.tfHooked = '1';
      btn.addEventListener('click', requestSave, true);
    }
    var cancel = document.getElementById('xCancelBu');
    if (cancel && !cancel.dataset.tfHooked) {
      cancel.dataset.tfHooked = '1';
      cancel.addEventListener('click', function () { if (state) state.saveReq = null; }, true);
    }
  }

  // One document listener for Ctrl+S (not a new one every time Google redraws the button)
  document.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === 's' || ev.key === 'S') && isEditUrl()) requestSave();
  }, true);

  /* ---------- quick create popup ----------
   * Clicking an empty slot opens a small popup; two buttons are added to it. They only add or
   * remove the ~ marker in the title (with the default directions). Details: "More options".
   */
  function quickTitleInput(dlg) {
    for (var i = 0; i < I.CAL_LABELS.addTitle.length; i++) {
      var el = dlg.querySelector('input[aria-label="' + I.CAL_LABELS.addTitle[i] + '"]');
      if (el) return el;
    }
    // Unknown language: in the quick create popup the title is the first visible text field whose
    // placeholder equals its label, and the popup also holds time fields with an "hh:mm" placeholder.
    if (!dlg.querySelector('input[placeholder*="mm"]')) return null;
    var first = dlg.querySelector('input[type="text"]');
    if (!first || first.offsetParent === null) return null;
    var lbl = first.getAttribute('aria-label');
    return lbl && lbl === first.getAttribute('placeholder') ? first : null;
  }

  function quickTick() {
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var dlg = dialogs[i];
      var ti = quickTitleInput(dlg);
      if (!ti || dlg.querySelector('.tf-quick')) continue;
      var bar = document.createElement('div');
      bar.className = 'tf-quick';
      var bS = document.createElement('button');
      bS.type = 'button'; bS.textContent = t('quickStart');
      var bE = document.createElement('button');
      bE.type = 'button'; bE.textContent = t('quickEnd');
      bar.appendChild(bS); bar.appendChild(bE);
      var sync = (function (input, s, e) {
        return function () {
          var tm = C.titleMarkers(input.value);
          s.setAttribute('aria-pressed', tm.start && tm.clean ? 'true' : 'false');
          e.setAttribute('aria-pressed', tm.end && tm.clean ? 'true' : 'false');
        };
      })(ti, bS, bE);
      [[bS, 'start'], [bE, 'end']].forEach(function (pair) {
        pair[0].addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          var input = quickTitleInput(dlg) || ti;
          var tm = C.titleMarkers(input.value);
          if (!tm.clean.trim()) { input.focus(); return; } // the title has to be typed first
          var s = pair[1] === 'start' ? !tm.start : tm.start;
          var e = pair[1] === 'end' ? !tm.end : tm.end;
          setInputValue(input, C.applyTitleMarkers(input.value, s, e));
          sync();
          input.focus();
        });
        pair[0].addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      });
      ti.addEventListener('input', sync);
      sync();
      var host = ti.closest('div');
      // place it right below the box that wraps the title field
      while (host && host.parentElement && host.parentElement !== dlg && host.parentElement.querySelectorAll('input').length === 1) host = host.parentElement;
      if (host && host.parentNode) host.parentNode.insertBefore(bar, host.nextSibling);
    }
  }

  /* ---------- life cycle ---------- */

  function tick() {
    if (S.settings().enabled) { try { quickTick(); } catch (e) { console.warn('[Fuzzy Times] quick popup', e); } }
    if (!isEditUrl()) {
      if (state && state.saveReq) commit(state);
      state = null;
      return;
    }
    if (state && state.url !== location.href && state.saveReq) commit(state);
    noteRecurrenceChoice();
    var settings = S.settings();
    if (!settings.enabled) {
      var old = document.querySelector('.tf-editor');
      if (old) old.remove();
      return;
    }
    var a = anchor();
    if (!a || !descBox()) return;
    var existing = document.querySelector('.tf-editor');
    if (state && state.url === location.href && existing && existing.isConnected) return;
    if (existing) existing.remove();
    // When Google redraws the form (e.g. after changing the calendar) the panel and description
    // are lost: on the same page, keep the choice and write the ⏳ line again.
    var keep = state && state.url === location.href;
    if (!keep) {
      var k = urlKey();
      state = { url: location.href, key: k, fz: initialFuzzy(k), dirty: false };
    }
    var panel = buildPanel(state.fz);
    a.parentNode.insertBefore(panel, a);
    if (keep && state.dirty) {
      var line = C.formatDescLine(state.fz, lang());
      if (settings.descLine && line && !C.parseDescLine(descText())) writeDescLine(line);
      var ti = titleInput();
      if (settings.titleMarker && ti) setInputValue(ti, C.applyTitleMarkers(ti.value, !!(state.fz && state.fz.s), !!(state.fz && state.fz.e)));
    }
    hookSave();
  }

  function safeTick() { try { tick(); } catch (e) { console.warn('[Fuzzy Times] editor', e); } }

  S.load().then(function () {
    safeTick();
    var tm = null;
    new MutationObserver(function () {
      if (tm) return;
      tm = setTimeout(function () { tm = null; safeTick(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
  });

  root.TFEditor = { tick: tick, requestSave: requestSave, commit: commit, writeDescLine: writeDescLine };
})(typeof self !== 'undefined' ? self : this);
