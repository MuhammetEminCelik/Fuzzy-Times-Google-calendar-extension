'use strict';

(function () {
  const I = window.TFI18n;
  const C = window.TFCore;
  const KEY = 'tf_settings';
  const DEFAULTS = C.DEFAULTS;
  const STYLES = ['fade', 'stripes', 'dashed', 'fadeStripes'];
  const MODES = C.MODES;
  const OVERLAPS = ['mix', 'light', 'off'];
  const EVENT_PREFIXES = ['tf_ev:', 'tf_ser:', 'tf_pend:'];
  const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  const SYNC_QUOTA = 102400;
  const SYNC_MAX_ITEMS = 512;

  // ---------- Storage (chrome.storage.sync or localStorage fallback) ----------
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;

  const store = hasChrome ? {
    getAll: () => new Promise((res, rej) => chrome.storage.sync.get(null, (r) => {
      chrome.runtime.lastError ? rej(chrome.runtime.lastError) : res(r || {});
    })),
    set: (obj) => new Promise((res, rej) => chrome.storage.sync.set(obj, () => {
      chrome.runtime.lastError ? rej(chrome.runtime.lastError) : res();
    })),
    remove: (keys) => new Promise((res, rej) => chrome.storage.sync.remove(keys, () => {
      chrome.runtime.lastError ? rej(chrome.runtime.lastError) : res();
    })),
    bytes: () => new Promise((res) => chrome.storage.sync.getBytesInUse(null, (b) => res(b || 0))),
    local: (keys) => new Promise((res) => chrome.storage.local.get(keys, (r) => res(r || {})))
  } : {
    getAll: async () => {
      const out = {};
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('tf_')) {
            try { out[k] = JSON.parse(localStorage.getItem(k)); } catch (_) { /* skip */ }
          }
        }
      } catch (_) { /* storage blocked */ }
      return out;
    },
    set: async (obj) => {
      try { for (const k of Object.keys(obj)) localStorage.setItem(k, JSON.stringify(obj[k])); } catch (_) {}
    },
    remove: async (keys) => {
      try { for (const k of [].concat(keys)) localStorage.removeItem(k); } catch (_) {}
    },
    bytes: async () => {
      const all = await store.getAll();
      let n = 0;
      for (const k of Object.keys(all)) n += k.length + JSON.stringify(all[k]).length;
      return n;
    },
    local: async () => ({})
  };

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  let settings = Object.assign({}, DEFAULTS);
  let saveTimer = null;
  let toastTimer = null;
  let calLang = null;   // language Google Calendar was last shown in (reported by the content script)
  let health = null;
  let lang = 'en';

  const t = (key, vars) => I.t(lang, key, vars);

  function browserLang() {
    try { return chrome.i18n.getUILanguage(); } catch (_) { return navigator.language; }
  }

  function pickLang() {
    return I.resolve(settings.lang, calLang || browserLang());
  }

  // Puts every text on the page in the current language
  function applyTexts() {
    lang = pickLang();
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });

    // language list: "Automatic (…)" + every language in its own name
    const sel = $('lang');
    const cur = settings.lang;
    sel.replaceChildren();
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = t('langAuto') + ' (' + I.NAMES[I.resolve('auto', calLang || browserLang())] + ')';
    sel.appendChild(auto);
    I.LANGS.forEach((code) => {
      const o = document.createElement('option');
      o.value = code; o.textContent = I.NAMES[code];
      sel.appendChild(o);
    });
    sel.value = cur;

    // title rule: "Meeting ~ = end uncertain, ~ Meeting = start uncertain, ~ Meeting ~ = both"
    const hint = $('ruleHint');
    hint.replaceChildren(document.createTextNode(t('rulePrefix') + ' '));
    const ex = t('exampleTitle');
    [[ex + ' ~', 'ruleEnd'], ['~ ' + ex, 'ruleStart'], ['~ ' + ex + ' ~', 'ruleBoth']].forEach((r, i) => {
      const code = document.createElement('code');
      code.textContent = r[0];
      hint.appendChild(code);
      const ja = lang === 'ja';
      hint.appendChild(document.createTextNode(' = ' + t(r[1]) + (i < 2 ? (ja ? '、' : ', ') : (ja ? '。' : '.'))));
    });
    renderHealth();
  }

  // Protection layer: explains the "!" on the toolbar icon
  // GitHub issues page (from homepage_url in the manifest); empty outside the extension
  function issuesUrl() {
    const home = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().homepage_url : '';
    return home ? home.replace(/\/$/, '') + '/issues' : '';
  }

  function renderHealth() {
    // "Report a problem" at the bottom of the page is always there, not only next to a warning
    const issues = issuesUrl();
    const report = $('reportLink');
    report.hidden = !issues;
    if (issues) report.href = issues;

    const bad = health && (health.status === 'degraded' || health.status === 'stopped');
    $('health').hidden = !bad;
    if (!bad) return;
    $('healthText').textContent = t(health.status === 'stopped' ? 'healthStopped' : 'healthDegraded');
    const link = $('healthLink');
    link.hidden = !issues;
    if (issues) link.href = issues;
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  const errText = (e) => (e && e.message ? e.message : String(e));

  function normalize(s) {
    const o = Object.assign({}, DEFAULTS, s || {});
    for (const k of ['enabled', 'titleMarker', 'hideTitleMarker', 'descLine', 'showMarks']) o[k] = !!o[k];
    if (!OVERLAPS.includes(o.overlap)) o.overlap = DEFAULTS.overlap;
    if (!STYLES.includes(o.style)) o.style = DEFAULTS.style;
    if (!MODES.includes(o.defaultStartMode)) o.defaultStartMode = DEFAULTS.defaultStartMode;
    if (!MODES.includes(o.defaultEndMode)) o.defaultEndMode = DEFAULTS.defaultEndMode;
    if (o.lang !== 'auto' && !I.normalize(o.lang)) o.lang = 'auto';
    // same limits and rules as the extension itself (core.withDefaults)
    const c = C.withDefaults({ autoRatio: o.autoRatio, autoMin: o.autoMin, autoMax: o.autoMax });
    o.autoRatio = c.autoRatio; o.autoMin = c.autoMin; o.autoMax = c.autoMax;
    return o;
  }

  // Striped styles never blend, they interlock: the select shows "Interlock" and is locked.
  // The user's own choice (settings.overlap) is kept and comes back on the other styles.
  function isStripedForm() {
    const checked = document.querySelector('input[name="style"]:checked');
    return !!checked && (checked.value === 'stripes' || checked.value === 'fadeStripes');
  }
  function updateOverlapState() {
    const striped = isStripedForm();
    const sel = $('overlap');
    sel.querySelector('option[value="interlock"]').hidden = !striped;
    sel.value = striped ? 'interlock' : settings.overlap;
    sel.disabled = striped;
    $('overlapNote').hidden = !striped;
  }

  function render() {
    if (pickLang() !== lang || $('lang').options.length === 0) applyTexts();
    $('enabled').checked = settings.enabled;
    $('lang').value = settings.lang;
    for (const r of document.querySelectorAll('input[name="style"]')) r.checked = r.value === settings.style;
    $('autoRatio').value = Math.round(settings.autoRatio * 100);
    $('autoMin').value = settings.autoMin;
    $('autoMax').value = settings.autoMax;
    $('titleMarker').checked = settings.titleMarker;
    $('hideTitleMarker').checked = settings.hideTitleMarker;
    $('descLine').checked = settings.descLine;
    $('defaultStartMode').value = settings.defaultStartMode;
    $('defaultEndMode').value = settings.defaultEndMode;
    $('showMarks').checked = settings.showMarks;
    $('overlap').value = settings.overlap;
    updateOverlapState();
    clearErrors();
  }

  function clearErrors() {
    $('lenError').hidden = true;
    for (const id of ['autoRatio', 'autoMin', 'autoMax']) $(id).classList.remove('invalid');
  }

  function showError(msg, ids) {
    $('lenError').textContent = msg;
    $('lenError').hidden = false;
    for (const id of ids) $(id).classList.add('invalid');
  }

  // Builds the new settings from the form. If one of the number fields is invalid an error is
  // shown and the last valid values are kept for those three; other settings are still saved.
  function readForm() {
    clearErrors();
    let ratio = Number($('autoRatio').value);
    let mn = Number($('autoMin').value);
    let mx = Number($('autoMax').value);
    let numbersOk = true;
    const RL = C.LIMITS.ratio.map((x) => Math.round(x * 100)), ML = C.LIMITS.minutes;
    if (!isFinite(ratio) || $('autoRatio').value === '' || ratio < RL[0] || ratio > RL[1]) {
      showError(t('errRatio'), ['autoRatio']);
      numbersOk = false;
    } else {
      const bad = [];
      if (!isFinite(mn) || $('autoMin').value === '' || mn < ML[0] || mn > ML[1]) bad.push('autoMin');
      if (!isFinite(mx) || $('autoMax').value === '' || mx < ML[0] || mx > ML[1]) bad.push('autoMax');
      if (bad.length) {
        showError(t('errMinutes'), bad);
        numbersOk = false;
      } else if (mn > mx) {
        showError(t('errMinMax'), ['autoMin', 'autoMax']);
        numbersOk = false;
      }
    }
    if (!numbersOk) {
      ratio = settings.autoRatio * 100;
      mn = settings.autoMin;
      mx = settings.autoMax;
    }
    const checked = document.querySelector('input[name="style"]:checked');
    return normalize({
      enabled: $('enabled').checked,
      lang: $('lang').value,
      style: checked ? checked.value : DEFAULTS.style,
      autoRatio: ratio / 100,
      autoMin: Math.round(mn),
      autoMax: Math.round(mx),
      titleMarker: $('titleMarker').checked,
      hideTitleMarker: $('hideTitleMarker').checked,
      descLine: $('descLine').checked,
      defaultStartMode: $('defaultStartMode').value,
      defaultEndMode: $('defaultEndMode').value,
      showMarks: $('showMarks').checked,
      overlap: isStripedForm() ? settings.overlap : $('overlap').value
    });
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      const next = readForm();
      if (!next) return;
      const langChanged = next.lang !== settings.lang;
      settings = next;
      if (langChanged) applyTexts();
      try {
        await store.set({ [KEY]: settings });
        toast(t('saved'));
        refreshStats();
      } catch (e) {
        toast(t('saveFailed', { e: errText(e) }));
      }
    }, 300);
  }

  // ---------- Data section ----------
  function isEventKey(k) { return EVENT_PREFIXES.some((p) => k.startsWith(p)); }

  function fmtBytes(b, items) {
    const kb = b / 1024;
    const pct = Math.round(Math.max(b / SYNC_QUOTA, (items || 0) / SYNC_MAX_ITEMS) * 100);
    const loc = lang === 'pt' ? 'pt-BR' : lang;
    const txt = kb < 1 ? t('bytes', { n: b }) : t('kb', { n: kb.toLocaleString(loc, { maximumFractionDigits: 1 }) });
    return hasChrome ? txt + ' (' + pct + '%)' : txt;
  }

  async function refreshStats() {
    try {
      const all = await store.getAll();
      const n = Object.keys(all).filter(isEventKey).length;
      $('statCount').textContent = n.toLocaleString(lang === 'pt' ? 'pt-BR' : lang);
      // Chrome sync also allows at most 512 items, and every record is one item:
      // with small records the item limit is reached long before 100 KB.
      $('statBytes').textContent = fmtBytes(await store.bytes(), Object.keys(all).length);
    } catch (_) {
      $('statCount').textContent = '?';
      $('statBytes').textContent = '?';
    }
  }

  async function exportData() {
    const all = await store.getAll();
    const data = {};
    for (const k of Object.keys(all)) if (k.startsWith('tf_')) data[k] = all[k];
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    a.href = url;
    a.download = 'fuzzy-times-backup-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t('exported'));
  }

  async function importData(file) {
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (_) {
      alert(t('importReadErr'));
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      alert(t('importFormatErr'));
      return;
    }
    // Only records this extension writes, each checked (a hand-edited or foreign file must not put
    // junk into synced storage); this computer's local keys (tf_health, tf_calLang) are not imported.
    const incoming = {};
    let skipped = 0;
    for (const k of Object.keys(parsed)) {
      if (!k.startsWith('tf_')) continue;
      const v = parsed[k];
      if (k === KEY) {
        if (v && typeof v === 'object' && !Array.isArray(v)) incoming[k] = normalize(Object.assign({}, settings, v));
        else skipped++;
        continue;
      }
      const clean = C.cleanRecord(k, v);
      if (clean && JSON.stringify(clean).length + k.length < 8000) incoming[k] = clean; // sync: 8 KB per item
      else skipped++;
    }
    const count = Object.keys(incoming).length;
    if (!count) {
      alert(skipped ? t('importFormatErr') : t('importNone'));
      return;
    }
    // Chrome sync holds at most 512 items: check before writing so nothing is half imported
    try {
      const all = await store.getAll();
      const total = new Set(Object.keys(all).concat(Object.keys(incoming))).size;
      if (total > SYNC_MAX_ITEMS) {
        alert(t('importFailed', { e: total + ' / ' + SYNC_MAX_ITEMS }));
        return;
      }
    } catch (_) { /* the write below reports real errors */ }
    try {
      await store.set(incoming);
    } catch (e) {
      alert(t('importFailed', { e: errText(e) }));
      return;
    }
    if (incoming[KEY]) { settings = incoming[KEY]; render(); }
    toast(t('imported', { n: count }) + (skipped ? ' · ' + t('importSkipped', { n: skipped }) : ''));
    refreshStats();
  }

  async function cleanupOld() {
    const all = await store.getAll();
    const now = Date.now();
    const old = Object.keys(all).filter((k) => {
      if (!isEventKey(k)) return false; // tf_ev:, tf_pend:
      // A series record is saved once and stays in use while the series runs (a weekly class
      // marked 7 months ago): its save time says nothing about whether it is still needed.
      if (k.startsWith('tf_ser:')) return false;
      const v = all[k];
      const ts = v && typeof v === 'object' ? Number(v.t) : NaN;
      return isFinite(ts) && now - ts > MAX_AGE_MS;
    });
    if (!old.length) {
      toast(t('noOld'));
      return;
    }
    if (!confirm(t('cleanupConfirm', { n: old.length }))) return;
    try { await store.remove(old); } catch (e) { toast(t('deleteFailed', { e: errText(e) })); return; }
    toast(t('cleaned', { n: old.length }));
    refreshStats();
  }

  // Deletes everything the extension stored (synced settings and records, local diagnostics).
  // Google Calendar events, their ~ and their ⏳ lines are not touched (they belong to the calendar).
  async function deleteAll() {
    if (!confirm(t('wipeConfirm'))) return;
    try {
      const all = await store.getAll();
      const keys = Object.keys(all).filter((k) => k.startsWith('tf_'));
      if (keys.length) await store.remove(keys);
      if (hasChrome && chrome.storage.local) await new Promise((res) => chrome.storage.local.remove(['tf_health', 'tf_calLang'], () => res()));
    } catch (e) {
      toast(t('deleteFailed', { e: errText(e) }));
      return;
    }
    settings = Object.assign({}, DEFAULTS);
    health = null;
    render();
    renderHealth();
    toast(t('wiped'));
    refreshStats();
  }

  async function resetDefaults() {
    if (!confirm(t('resetConfirm'))) return;
    settings = Object.assign({}, DEFAULTS);
    render();
    try {
      await store.set({ [KEY]: settings });
      toast(t('resetDone'));
    } catch (e) {
      toast(t('saveFailed', { e: errText(e) }));
    }
  }

  // ---------- Init ----------
  async function init() {
    try {
      const all = await store.getAll();
      settings = normalize(all[KEY]);
    } catch (_) {
      settings = Object.assign({}, DEFAULTS);
    }
    try {
      const loc = await store.local(['tf_calLang', 'tf_health']);
      calLang = loc.tf_calLang || null;
      health = loc.tf_health || null;
    } catch (_) { /* ignore */ }
    applyTexts();
    render();
    refreshStats();

    document.querySelectorAll('input, select').forEach((el) => {
      if (el.id === 'importFile') return;
      el.addEventListener(el.type === 'number' ? 'input' : 'change', scheduleSave);
      if (el.name === 'style') el.addEventListener('change', updateOverlapState);
    });

    $('btnExport').addEventListener('click', exportData);
    $('btnImport').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) await importData(f);
      e.target.value = '';
    });
    $('btnCleanup').addEventListener('click', cleanupOld);
    $('btnReset').addEventListener('click', resetDefaults);
    $('btnWipe').addEventListener('click', deleteAll);

    if (hasChrome && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') {
          if (changes.tf_health) { health = changes.tf_health.newValue || null; renderHealth(); }
          if (changes.tf_calLang) { calLang = changes.tf_calLang.newValue || null; applyTexts(); }
          return;
        }
        if (area !== 'sync') return;
        if (changes[KEY] && changes[KEY].newValue && !saveTimer) {
          settings = normalize(changes[KEY].newValue);
          render();
        }
        refreshStats();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
