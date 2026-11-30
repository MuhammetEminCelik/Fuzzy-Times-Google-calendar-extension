/*
 * Fuzzy Times - storage layer.
 * Uses chrome.storage.sync (synced between computers on the same Chrome account).
 * Falls back to localStorage when chrome.storage is missing (test page).
 *
 * Keys (the "tf_" prefix is kept from the first version so existing data keeps working):
 *   tf_settings             settings
 *   tf_ev:<eid>|<cal>       one event  {s, e, t}  (s/e: {mode, m} | null; off: true = uncertainty turned off)
 *   tf_ser:<seriesId>|<cal> every instance of a recurring series; "this and following" adds dated
 *                           parts: since: [{from: <instance stamp>, s, e, off?, t}] (core.seriesValue)
 *   tf_pend:<random>        new event that has no id yet {title, start, end, date, s, e, t}
 *
 * chrome.storage.local (this computer only, never synced):
 *   tf_health               last health report of the Calendar page (see content.js)
 *   tf_calLang              language Google Calendar was last shown in
 */
(function (root) {
  'use strict';

  var hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;
  var cache = {};
  var listeners = [];
  var ready = null;

  function lsAll() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf('tf_') === 0) out[k] = JSON.parse(localStorage.getItem(k));
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function load() {
    if (ready) return ready;
    ready = new Promise(function (resolve) {
      if (hasChrome) {
        try {
          chrome.storage.sync.get(null, function (items) {
            cache = {};
            for (var k in items || {}) if (k.indexOf('tf_') === 0) cache[k] = items[k];
            resolve(cache);
          });
        } catch (e) { warnContext(e); resolve(cache); return; }
        chrome.storage.onChanged.addListener(function (changes, area) {
          if (area !== 'sync') return;
          var touched = false;
          for (var k in changes) {
            if (k.indexOf('tf_') !== 0) continue;
            touched = true;
            if (changes[k].newValue === undefined) delete cache[k];
            else cache[k] = changes[k].newValue;
          }
          if (touched) fire();
        });
      } else {
        cache = lsAll();
        resolve(cache);
      }
    });
    return ready;
  }

  var warned = false;
  function warnContext(e) {
    if (warned) return;
    warned = true;
    console.warn('[Fuzzy Times] Chrome storage is not reachable (if the extension was reloaded, reload this page):', e && e.message);
  }

  function fire() { listeners.forEach(function (fn) { try { fn(); } catch (e) { console.warn('[Fuzzy Times]', e); } }); }

  function set(key, value) {
    if (value === undefined || value === null) return remove(key);
    var had = Object.prototype.hasOwnProperty.call(cache, key), prev = cache[key];
    cache[key] = value;
    // A failed write (e.g. the sync quota: 512 items / 100 KB) must not look saved: undo the cached
    // value and raise the health warning ("!" on the icon + the box on the options page).
    function rollback(msg) {
      if (cache[key] === value) { if (had) cache[key] = prev; else delete cache[key]; }
      console.warn('[Fuzzy Times] save error:', msg);
      setLocal('tf_health', { status: 'degraded', detail: 'storage: ' + msg, t: Date.now() });
      fire();
    }
    if (hasChrome) {
      var o = {}; o[key] = value;
      return new Promise(function (res) {
        try {
          chrome.storage.sync.set(o, function () {
            if (chrome.runtime.lastError) rollback(chrome.runtime.lastError.message);
            res();
          });
        } catch (e) { warnContext(e); rollback(e && e.message); res(); } // after an extension reload: "Extension context invalidated"
      });
    }
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
    fire();
    return Promise.resolve();
  }

  function remove(key) {
    delete cache[key];
    if (hasChrome) return new Promise(function (res) {
      try {
        chrome.storage.sync.remove(key, function () {
          if (chrome.runtime.lastError) console.warn('[Fuzzy Times] delete error:', chrome.runtime.lastError.message);
          res();
        });
      } catch (e) { warnContext(e); res(); }
    });
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    fire();
    return Promise.resolve();
  }

  function get(key) { return cache[key]; }

  function keysWithPrefix(p) { return Object.keys(cache).filter(function (k) { return k.indexOf(p) === 0; }); }

  // Local (unsynced) value; used for diagnostics only, so failures are ignored.
  function setLocal(key, value) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        var o = {}; o[key] = value;
        chrome.storage.local.set(o, function () { void (chrome.runtime && chrome.runtime.lastError); });
      } else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* ignore */ }
  }

  root.TFStore = {
    load: load, get: get, set: set, remove: remove, keysWithPrefix: keysWithPrefix, setLocal: setLocal,
    onChange: function (fn) { listeners.push(fn); },
    settings: function () { return root.TFCore.withDefaults(cache.tf_settings); }
  };
})(typeof self !== 'undefined' ? self : this);
