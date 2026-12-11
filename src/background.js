/* Fuzzy Times - background worker. */

// Clicking the toolbar icon opens the settings page.
chrome.action.onClicked.addListener(function () {
  chrome.runtime.openOptionsPage();
});

// Protection layer: when the Calendar page reports that it couldn't read events (or paused
// itself), show "!" on the toolbar icon. The settings page explains what happened.
function showHealth(h) {
  var bad = h && (h.status === 'degraded' || h.status === 'stopped');
  chrome.action.setBadgeText({ text: bad ? '!' : '' });
  if (bad) chrome.action.setBadgeBackgroundColor({ color: h.status === 'stopped' ? '#d93025' : '#f29900' });
}

chrome.storage.local.get('tf_health', function (r) { showHealth(r && r.tf_health); });
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area === 'local' && changes.tf_health) showHealth(changes.tf_health.newValue);
});

// A health report belongs to the version that wrote it: after an update the new code checks the
// page again, so an old warning (maybe already fixed) must not stay on the icon.
chrome.runtime.onInstalled.addListener(function (d) {
  if (d.reason === 'update') chrome.storage.local.remove('tf_health');
});
