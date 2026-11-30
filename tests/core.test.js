/* Fuzzy Times - unit tests for core.js and i18n.js (run inside harness.html in a browser) */
(function () {
  var C = window.TFCore, I = window.TFI18n, out = [], fails = 0;
  function eq(name, got, want) {
    var ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) fails++;
    out.push((ok ? '✓ ' : '✗ ') + name + (ok ? '' : '\n    expected: ' + JSON.stringify(want) + '\n    got:      ' + JSON.stringify(got)));
  }

  // time ranges (labels)
  eq('12 - 1pm', C.parseRange('12 - 1pm'), { start: 720, end: 780 });
  eq('11am - 1pm', C.parseRange('11am - 1pm'), { start: 660, end: 780 });
  eq('12:30 - 1:30pm', C.parseRange('12:30 - 1:30pm'), { start: 750, end: 810 });
  eq('10:00 - 11:00', C.parseRange('10:00 - 11:00'), { start: 600, end: 660 });
  eq('23:00 - 01:00', C.parseRange('23:00 - 01:00'), { start: 1380, end: 1500 });
  eq('12am - 1am', C.parseRange('12am - 1am'), { start: 0, end: 60 });
  eq('fr 10 h – 11 h 30', C.parseRange('10 h – 11 h 30'), { start: 600, end: 690 });
  eq('ja 午前10時～11時', C.parseRange('午前10時～11時'), { start: 600, end: 660 });
  eq('ja 午後1:30～2:30', C.parseRange('午後1:30～2:30'), { start: 810, end: 870 });
  eq('es 10 a. m. – 11 a. m.', C.parseRange('10 a. m. – 11 a. m.'), { start: 600, end: 660 });
  eq('tr ÖÖ 9:00 – ÖS 1:00', C.parseRange('ÖÖ 9:00 – ÖS 1:00'), { start: 540, end: 780 });
  eq('narrow nbsp 10:00 – 11:00', C.parseRange('10:00 – 11:00'), { start: 600, end: 660 });

  // screen-reader summaries
  eq('SR tr 12h', C.parseSrTimes('12pm ile 1pm arası, Bitiş ~, Takvim: X'), { start: 720, end: 780 });
  eq('SR tr 24h', C.parseSrTimes('14:30 ile 15:30 arası, A, Takvim: X'), { start: 870, end: 930 });
  eq('SR en', C.parseSrTimes('2:30pm to 3:30pm, A, Calendar: X'), { start: 870, end: 930 });
  eq('SR de', C.parseSrTimes('10:00 bis 11:00, Titel, Kalender: X'), { start: 600, end: 660 });
  eq('SR fr', C.parseSrTimes('10:00 à 11:00, Titre, Agenda : X'), { start: 600, end: 660 });
  eq('SR es', C.parseSrTimes('10 a. m. a 11 a. m., Reunión, Calendario: X'), { start: 600, end: 660 });
  eq('SR pt', C.parseSrTimes('10:00 até 11:00, Reunião, Agenda: X'), { start: 600, end: 660 });
  eq('SR ja', C.parseSrTimes('午前10時～午前11時、会議、カレンダー: X'), { start: 600, end: 660 });
  eq('SR all day', C.parseSrTimes('Tüm gün, A, Takvim: X'), null);
  eq('SR multi-day', C.parseSrTimes('26 Kasım 2026, 23:00 ile 27 Kasım 2026, 01:00 arası, A'), null);
  eq('clock tokens skip dates', C.clockTokens('26 Kasım 2026'), []);

  // real Google Calendar text, collected 2026-11-27 with ?hl=<lang> (account set to 12-hour time)
  [
    ['en', '9am to 11am, MAT111, Calendar: X, Location: Y, November 23, 2026', '9 – 11am', [540, 660], '2026-11-23'],
    ['tr', '9am ile 11am arası, MAT111, Takvim: X, Yer: Y, 23 Kasım 2026', '9 - 11am', [540, 660], '2026-11-23'],
    ['de', '9AM bis 11AM, MAT111, Kalender: X, Ort: Y, 23. November 2026', '9 bis 11AM', [540, 660], '2026-11-23'],
    ['fr', 'De 9am à 11am, MAT111, Agenda : X, Lieu : Y, 23 novembre 2026', 'De 9 à 11am', [540, 660], '2026-11-23'],
    ['es', 'De 2pm a 5pm, IST107, Calendario: X, Ubicación: Y, 23 de noviembre de 2026', '2 – 5pm', [840, 1020], '2026-11-23'],
    ['pt', '2pm - 5pm, IST107, Agenda: X, Local: Y, 23 de novembro de 2026', '2 – 5pm', [840, 1020], '2026-11-23'],
    ['ja', '午前9時～午後12時、「BST101」、カレンダー: X、場所: Y、2026年 11月 27日', '午前9時～12時', [540, 720], '2026-11-27'],
    ['ja pm', '午後12時～午後5:30、「Azra」、Muhammet、場所: Y、2026年 11月 28日', '午後12時～5:30', [720, 1050], '2026-11-28'],
    ['az', '9 AM - 11 AM, MAT111, Təqvim: X, Məkan: Y, 23 noyabr 2026', '9  – 11 AM', [540, 660], '2026-11-23'],
    ['az short', '11 PM - 11:15 PM, Gmail, Muhammet, Məkan yoxdur, 25 noyabr 2026', '11 – 11:15 PM', [1380, 1395], '2026-11-25']
  ].forEach(function (r) {
    var sr = C.parseSrTimes(r[1]);
    eq('real SR ' + r[0], sr && [sr.start, sr.end], r[3]);
    var lb = C.parseRange(r[2]);
    eq('real label ' + r[0], lb && [lb.start, lb.end], r[3]);
    eq('real date ' + r[0], C.dateKey(r[1]), r[4]);
  });
  eq('real label de marked', C.markTimeLabel('9 bis 11AM', { s: { mode: 'around' }, e: { mode: 'after' } }), '~9 bis 11AM+');
  eq('real label fr marked', C.markTimeLabel('De 9 à 11am', { s: null, e: { mode: 'after' } }), 'De 9 à 11am+');
  var midnight = C.parseSrTimes('25 Kasım 2026 saat 11:45pm ile 26 Kasım 2026 saat 12am arası, A, B, Yer bilgisi yok,');
  eq('real crossing midnight tr', midnight && [midnight.start, midnight.end], [1425, 1440]);

  // title markers
  eq('title end', C.titleMarkers('Toplantı ~'), { start: false, end: true, clean: 'Toplantı' });
  eq('title start', C.titleMarkers('~ Toplantı'), { start: true, end: false, clean: 'Toplantı' });
  eq('title both', C.titleMarkers('~ Toplantı ~'), { start: true, end: true, clean: 'Toplantı' });
  eq('title none', C.titleMarkers('Toplantı'), { start: false, end: false, clean: 'Toplantı' });
  eq('title tight', C.titleMarkers('~Toplantı~'), { start: true, end: true, clean: 'Toplantı' });
  eq('add marker', C.applyTitleMarkers('Toplantı ~', true, false), '~ Toplantı');
  eq('remove marker', C.applyTitleMarkers('~ Toplantı ~', false, false), 'Toplantı');
  eq('no marker on empty title', C.applyTitleMarkers('', true, false), '');

  // date key (any language -> YYYY-M-D)
  eq('date tr short', C.dateKey('26 Kas 2026'), '2026-11-26');
  eq('date tr in summary', C.dateKey('2am ile 3am arası, A, Takvim: X, Yer bilgisi yok, 26 Kasım 2026'), '2026-11-26');
  eq('date en', C.dateKey('Nov 26, 2026'), '2026-11-26');
  eq('date en weekday', C.dateKey('Thursday, November 26, 2026'), '2026-11-26');
  eq('date de', C.dateKey('26. Nov. 2026'), '2026-11-26');
  eq('date fr', C.dateKey('26 nov. 2026'), '2026-11-26');
  eq('date es', C.dateKey('26 de nov. de 2026'), '2026-11-26');
  eq('date pt', C.dateKey('26 de novembro de 2026'), '2026-11-26');
  eq('date ja', C.dateKey('2026年11月26日'), '2026-11-26');
  eq('date az', C.dateKey('26 noy 2026'), '2026-11-26');
  eq('date numeric', C.dateKey('26.11.2026'), '2026-11-26');
  eq('date none', C.dateKey('saat 12'), null);
  // review fixes (2026-11-27)
  eq('date fr tuesday abbr', C.dateKey('mar. 24 nov. 2026'), '2026-11-24');
  eq('date es tuesday abbr', C.dateKey('mar, 24 de nov. de 2026'), '2026-11-24');
  eq('date title then date', C.dateKey('9am to 10am, Due Dec 1 2026, Calendar: X, November 23, 2026'), '2026-11-23');
  eq('date numeric month first', C.dateKey('11/26/2026'), '2026-11-26');
  eq('date numeric invalid', C.dateKey('31/31/2026'), null);
  var jm = C.parseRange('午後11時～1時');
  eq('ja label crosses midnight', jm && [jm.start, jm.end], [1380, 1500]);
  var jn = C.parseRange('午前9時～12時');
  eq('ja label noon still', jn && [jn.start, jn.end], [540, 720]);
  var md = C.parseSrTimes('25 Kasım 2026 saat 10am ile 27 Kasım 2026 saat 11am arası, A, Takvim: X');
  eq('SR multi-day no commas', md && [md.start, md.end], [600, 3540]);

  // description line: written in every language, read back in every language
  var fz = { s: { mode: 'around', m: 30 }, e: { mode: 'after', m: null } };
  eq('desc tr format', C.formatDescLine(fz, 'tr'), '⏳ Belirsiz saat · başlangıç: civarı (30 dk) · bitiş: veya sonrası (otomatik)');
  eq('desc en format', C.formatDescLine(fz, 'en'), '⏳ Approximate time · start: around (30 min) · end: or later (auto)');
  I.LANGS.forEach(function (l) {
    var line = C.formatDescLine(fz, l);
    eq('desc round trip ' + l, C.parseDescLine('Notes\n' + line + '\nmore'), fz);
    eq('desc detected ' + l, C.isDescLine(line), true);
    var one = C.formatDescLine({ s: null, e: { mode: 'before', m: 15 } }, l);
    eq('desc one side ' + l, C.parseDescLine(one), { s: null, e: { mode: 'before', m: 15 } });
  });
  eq('desc old tr line', C.parseDescLine('⏳ Belirsiz saat · bitiş: veya öncesi (15 dk)'), { s: null, e: { mode: 'before', m: 15 } });
  eq('desc none', C.parseDescLine('just a note'), null);
  eq('hourglass alone is not ours', C.isDescLine('⏳ remember to call'), false);

  // translations: every language has every key of English
  var keys = Object.keys(I.STR.en);
  I.LANGS.forEach(function (l) {
    var missing = keys.filter(function (k) { return I.STR[l][k] == null; });
    eq('keys complete ' + l, missing, []);
  });
  eq('lang resolve auto', I.resolve('auto', 'pt-BR'), 'pt');
  eq('lang resolve unknown', I.resolve('auto', 'ko'), 'en');
  eq('lang resolve forced', I.resolve('az', 'en'), 'az');

  // automatic margin
  eq('auto 60min', C.autoMargin(60, {}), 30);
  eq('auto 120min', C.autoMargin(120, {}), 60);
  eq('auto 600min', C.autoMargin(600, {}), 60);
  eq('auto 30min', C.autoMargin(30, {}), 20);

  // resolving
  eq('from title', C.resolveFuzzy(null, '~ A ~', {}), { s: { mode: 'around', m: null }, e: { mode: 'after', m: null }, source: 'title' });
  eq('stored first', C.resolveFuzzy({ s: null, e: { mode: 'before', m: 30 } }, '~ A', {}), { s: null, e: { mode: 'before', m: 30 }, source: 'stored' });
  eq('turned off', C.resolveFuzzy({ off: true }, '~ A', {}), null);
  eq('settings lang kept', C.withDefaults({ lang: 'ja' }).lang, 'ja');
  eq('settings lang bad', C.withDefaults({ lang: 'xx' }).lang, 'auto');
  // limits shared with the options page
  (function () {
    var w = C.withDefaults({ autoRatio: 3, autoMin: 1, autoMax: 900 });
    eq('limits clamp', [w.autoRatio, w.autoMin, w.autoMax], [1, 5, 240]);
    var w2 = C.withDefaults({ autoMin: 90, autoMax: 30 });
    eq('limits min>max -> defaults', [w2.autoMin, w2.autoMax], [C.DEFAULTS.autoMin, C.DEFAULTS.autoMax]);
    eq('limits ratio floor', C.withDefaults({ autoRatio: 0.01 }).autoRatio, 0.05);
  })();
  // records from a backup file
  (function () {
    var A = { mode: 'after', m: 30 };
    eq('import ev ok', C.cleanRecord('tf_ev:abc_20261205T120000Z|cal@g', { s: null, e: A, t: 5, junk: 1 }), { s: null, e: A, t: 5 });
    eq('import ev auto margin', C.cleanRecord('tf_ev:abc|cal@g', { s: { mode: 'around' }, e: null, t: 5 }), { s: { mode: 'around', m: null }, e: null, t: 5 });
    eq('import off', C.cleanRecord('tf_ev:abc|cal@g', { off: true, t: 5 }), { s: null, e: null, t: 5, off: true });
    eq('import bad mode', C.cleanRecord('tf_ev:abc|cal@g', { s: { mode: 'xyz', m: 5 }, t: 5 }), null);
    eq('import bad minutes', C.cleanRecord('tf_ev:abc|cal@g', { e: { mode: 'after', m: -5 }, t: 5 }), null);
    eq('import empty', C.cleanRecord('tf_ev:abc|cal@g', { t: 5 }), null);
    eq('import not object', C.cleanRecord('tf_ev:abc|cal@g', 'hello'), null);
    eq('import local key', C.cleanRecord('tf_health', { s: null, e: A, t: 5 }), null);
    eq('import unknown key', C.cleanRecord('tf_whatever', { s: null, e: A, t: 5 }), null);
    eq('import bad key form', C.cleanRecord('tf_ev:nopipe', { s: null, e: A, t: 5 }), null);
    var ser = C.cleanRecord('tf_ser:abc|cal@g', { s: null, e: null, t: 5, since: [{ from: '20261212T120000Z', e: A, t: 6 }, { from: '20261205T120000Z', off: true, t: 7 }] });
    eq('import series parts sorted', ser && ser.since.map(function (p) { return p.from; }), ['20261205T120000Z', '20261212T120000Z']);
    eq('import series bad part', C.cleanRecord('tf_ser:abc|cal@g', { e: A, t: 5, since: [{ from: 'yesterday', e: A }] }), null);
    eq('import pend ok', C.cleanRecord('tf_pend:k1x', { title: 'Ders', date: '2026-12-05', start: 600, end: 660, e: A, t: 5 }),
      { title: 'Ders', date: '2026-12-05', start: 600, end: 660, s: null, e: A, t: 5 });
    eq('import pend bad', C.cleanRecord('tf_pend:k1x', { title: 5, start: 600, e: A }), null);
  })();

  // geometry: 60 min, end "or later" 30
  var g = C.geometry(60, { s: null, e: { mode: 'after', m: 30 } }, {});
  eq('geo end after', [g.from, g.to, g.solidFrom, g.solidTo], [0, 90, 0, 60]);
  eq('geo end stops', g.stops, [{ at: 0, a: 1 }, { at: 60, a: 1 }, { at: 90, a: 0 }]);
  g = C.geometry(60, { s: { mode: 'around', m: 30 }, e: null }, {});
  eq('geo start around', [g.from, g.to, g.solidFrom], [-15, 60, 15]);
  eq('geo start around stops', g.stops, [{ at: -15, a: 0 }, { at: 15, a: 1 }, { at: 60, a: 1 }]);
  g = C.geometry(60, { s: { mode: 'before', m: 20 }, e: { mode: 'before', m: 20 } }, {});
  eq('geo before', [g.from, g.to], [-20, 60]);
  eq('geo before stops', g.stops, [{ at: -20, a: 0 }, { at: 0, a: 1 }, { at: 40, a: 1 }, { at: 60, a: 0 }]);
  // short event: the ramps cross
  g = C.geometry(30, { s: { mode: 'after', m: 30 }, e: { mode: 'before', m: 30 } }, {});
  eq('geo crossing peak', g.stops.map(function (s) { return s.a; }).reduce(function (a, b) { return Math.max(a, b); }), 0.5);

  // time label
  eq('label end', C.markTimeLabel('12 - 1pm', { s: null, e: { mode: 'after' } }), '12 - 1pm+');
  eq('label both', C.markTimeLabel('5 - 7pm', { s: { mode: 'around' }, e: { mode: 'before' } }), '~5 - ≤7pm');
  eq('label single', C.markTimeLabel('12pm', { s: { mode: 'around' }, e: null }), '~12pm');
  eq('label single end', C.markTimeLabel('12pm', { s: null, e: { mode: 'after' } }), '12pm →~');
  eq('label single both', C.markTimeLabel('12pm', { s: { mode: 'around' }, e: { mode: 'after' } }), '~12pm →~');
  eq('label ja', C.markTimeLabel('午前10時～11時', { s: { mode: 'around' }, e: { mode: 'after' } }), '~午前10時～11時+');

  // ids
  eq('id', C.decodeEventId(btoa('abc123 cal@g')), { eid: 'abc123', cal: 'cal@g' });
  eq('series', C.seriesId('tkm7mk3fi14c0qtq9g449sd9e0_20261126T080000Z'), 'tkm7mk3fi14c0qtq9g449sd9e0');
  eq('not series', C.seriesId('dc11725g9deou11kn5g3gocfvk'), null);

  // "this and following": dated parts on the series record
  (function () {
    var A = { mode: 'late', m: 30 }, B = { mode: 'early', m: 15 };
    var w1 = 'x_20261128T120000Z', w2 = 'x_20261205T120000Z', w3 = 'x_20261212T120000Z';
    eq('stamp', C.instanceStamp(w2), '20261205T120000Z');
    var r = C.splitSeries(null, w2, { s: null, e: A, t: 1 });
    eq('split: before untouched', C.seriesValue(r, w1), null);
    eq('split: from instance', C.seriesValue(r, w2).e, A);
    eq('split: following', C.seriesValue(r, w3).e, A);
    var r2 = C.splitSeries({ s: B, e: null, t: 1 }, w3, { s: null, e: null, off: true, t: 2 });
    eq('split keeps base', C.seriesValue(r2, w2).s, B);
    eq('split off', C.seriesValue(r2, w3), { s: null, e: null, t: 2, off: true });
    var r3 = C.splitSeries(C.splitSeries(null, w3, { e: B, t: 1 }), w2, { e: A, t: 2 });
    eq('later split replaced', r3.since.length, 1);
    eq('later split value', C.seriesValue(r3, w3).e, A);
    var r4 = C.setSeriesPart(r, w3, { s: B, e: null, t: 3 });
    eq('all: own part only', C.seriesValue(r4, w2).s, B);
    eq('all: other part kept', C.seriesValue(r4, w1), null);
    eq('all on plain series', C.setSeriesPart(null, w1, { s: B, t: 4 }), { s: B, t: 4 });
    eq('plain record unchanged', C.seriesValue({ s: B, e: null, t: 1 }, w1), { s: B, e: null, t: 1 });
  })();

  // position -> time (day/week grid; no text needed)
  if (window.TFContent) {
    var col = document.createElement('div');
    col.style.cssText = 'position:relative;height:960px';
    var chip = document.createElement('div');
    chip.style.cssText = 'position:absolute;top:519px;height:38px';
    col.appendChild(chip); document.body.appendChild(col);
    var ppm = window.TFContent.columnPpm(chip);
    eq('column ppm', Math.round(ppm * 1000) / 1000, 0.667);
    eq('position range', window.TFContent.positionRange(chip, ppm), { start: 780, end: 840 });
    // a block of an event that crosses midnight (10:30pm-1am)
    var mid = { start: 1350, end: 1500 };
    chip.style.top = '899px'; chip.style.height = '58px';   // 22:30-24:00 in the first column
    eq('midnight first part', window.TFContent.segmentOf(chip, mid, ppm), { off: 0, colStart: 1350 });
    chip.style.top = '-1px'; chip.style.height = '38px';    // 00:00-01:00 in the next column
    eq('midnight last part', window.TFContent.segmentOf(chip, mid, ppm), { off: 90, colStart: 0 });
    chip.style.top = '519px'; chip.style.height = '38px';
    eq('normal block is not a part', window.TFContent.segmentOf(chip, { start: 780, end: 840 }, ppm), null);
    col.remove();
  }

  var el = document.getElementById('results');
  if (el) {
    el.textContent = '';
    var head = document.createElement('div');
    head.className = fails ? 'fail' : 'pass';
    head.textContent = (fails ? fails + ' test(s) FAILED' : 'All tests passed') + ' (' + out.length + ')';
    el.appendChild(head);
    var pre = document.createElement('div');
    pre.textContent = out.join('\n');
    el.appendChild(pre);
  }
  window.__tfTestResult = { fails: fails, total: out.length, out: out };
})();
