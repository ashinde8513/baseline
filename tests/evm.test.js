// Tests for the earned value page. Run from the repo root: node --test
// The page keeps its math in <script id="core">. This file pulls that block out of index.html, runs it, and checks
// every formula against numbers worked out by hand (the arithmetic is written beside each expected value).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].map(m => ({attrs: m[1], body: m[2]}));
const coreSrc = scripts.find(s => /id="core"/.test(s.attrs)).body;
const mod = {exports: {}};
new vm.Script(`(function (module) {${coreSrc}\n})`, {filename: 'index.html#core'}).runInThisContext()(mod);   // this repo's own page script
const B = mod.exports;

const near = (actual, expected, tol = 1e-6, msg) => {
  assert.ok(typeof actual === 'number' && Number.isFinite(actual), `${msg || 'value'} should be a finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || 'value'}: expected ${expected}, got ${actual}`);
};
const csv = rows => rows.map(r => r.join(',')).join('\n') + '\n';
const ok = text => { const r = B.load(text); assert.deepEqual(r.errors, []); return r; };
const model = (text, opts) => B.analyze(ok(text).raw, opts);
const check = (M, id) => M.checks.find(c => c.id === id);

// ---------------------------------------------------------------------------------------------------------------
// Fixture: three work package lines over six months. Status is April 2026 (the last month with BCWP or ACWP).
//
//              Jan   Feb   Mar   Apr   May   Jun   | BAC
// 1.1.1 BCWS   100   200   200   100               |  600   Labor, control account 1.1, CAM A. Reyes, Engineering
//       BCWP    80   180   200   100               |        cumulative 560
//       ACWP   100   220   230    90               |        cumulative 640
//       earned hours 8 18 20 10 = 56; actual hours 9 21 22 8 = 60; EAC 650, 700, 720, 705
// 1.1.2 BCWS         300   300   200   200         | 1000   Material, control account 1.1, CAM A. Reyes, Manufacturing
//       BCWP         300   250   150               |        cumulative 700
//       ACWP         280   260   170               |        cumulative 710;  EAC 1000, 990, 1020
// 1.2.1 BCWS               150   150    50    50   |  400   Labor, control account 1.2, CAM B. Osei, Engineering
//       BCWP               100   120               |        cumulative 220
//       ACWP               150   130               |        cumulative 280
//       earned hours 10 12 = 22; actual hours 14 12 = 26; EAC 480, 470
//
// Totals at April: BCWS 600+800+300 = 1700; BCWP 560+700+220 = 1480; ACWP 640+710+280 = 1630; BAC 2000; EAC 705+1020+470 = 2195.
const HEAD = ['wbs', 'name', 'control_account', 'control_account_name', 'cam', 'obs', 'element', 'evt', 'period', 'bcws', 'bcwp', 'acwp', 'bcws_hours', 'bcwp_hours', 'acwp_hours', 'eac'];
const X = ['1.1.1', 'Design', '1.1', 'Airframe', 'A. Reyes', 'Engineering', 'Labor', 'Percent complete'];
const Y = ['1.1.2', 'Build', '1.1', 'Airframe', 'A. Reyes', 'Manufacturing', 'Material', 'Units complete'];
const Z = ['1.2.1', 'Test', '1.2', 'Test', 'B. Osei', 'Engineering', 'Labor', 'Milestone'];
const ROWS = [
  [...X, '2026-01', 100, 80, 100, 10, 8, 9, 650],
  [...X, '2026-02', 200, 180, 220, 20, 18, 21, 700],
  [...X, '2026-03', 200, 200, 230, 20, 20, 22, 720],
  [...X, '2026-04', 100, 100, 90, 10, 10, 8, 705],
  [...Y, '2026-02', 300, 300, 280, '', '', '', 1000],
  [...Y, '2026-03', 300, 250, 260, '', '', '', 990],
  [...Y, '2026-04', 200, 150, 170, '', '', '', 1020],
  [...Y, '2026-05', 200, '', '', '', '', '', ''],
  [...Z, '2026-03', 150, 100, 150, 15, 10, 14, 480],
  [...Z, '2026-04', 150, 120, 130, 15, 12, 12, 470],
  [...Z, '2026-05', 50, '', '', 5, '', '', ''],
  [...Z, '2026-06', 50, '', '', 5, '', '', ''],
];
const FIX = csv([HEAD, ...ROWS]);
const SMALL = {curAmt: 10, cumAmt: 100, vacAmt: 100};   // dollar thresholds scaled to the fixture; percents stay at 10%

test('every script block in the page compiles', () => {
  const js = scripts.filter(s => !/type="text\/plain"/.test(s.attrs));
  assert.equal(js.length, 2, 'the core block and the UI block');
  for (const s of js) new vm.Script(s.body);
  assert.match(coreSrc.trim(), /if \(typeof module !== 'undefined'\) module\.exports = Baseline;$/);
});

test('all three pages carry the same top bar, each marking itself as current', () => {
  const links = [['index.html', 'Earned value'], ['schedule.html', 'Schedule health'], ['risk.html', 'Risk']];
  for (const [file] of links) {
    const nav = links.map(([f, label]) => `<a href="${f}"${f === file ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    assert.ok(fs.readFileSync(path.join(root, file), 'utf8').includes(`<nav class="pages" aria-label="Baseline pages">${nav}</nav>`), file);
  }
});

test('the page is self-contained: one-line CSP, shared nav, no network or storage code', () => {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">`;
  const lines = html.split('\n');
  const at = lines.findIndex(l => l.trim() === csp);
  assert.ok(at > 0, 'the CSP meta is on one line of its own');
  assert.match(lines[at - 1], /name="viewport"/);
  assert.match(lines[at - 2], /charset="utf-8"/);
  assert.ok(html.includes('<nav class="pages" aria-label="Baseline pages"><a href="index.html" aria-current="page">Earned value</a><a href="schedule.html">Schedule health</a><a href="risk.html">Risk</a></nav>'));
  for (const banned of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', '<link', '@import', 'url(', ' src=', '<iframe', '<form'])
    assert.ok(!html.replace('<link rel="icon" href="data:,">', '').includes(banned), `the page must not contain ${banned}`);
  for (const file of ['index.html', 'schedule.html', 'risk.html'])
    assert.deepEqual(fs.readFileSync(path.join(root, file), 'utf8').match(/<link[^>]*>/g), ['<link rel="icon" href="data:,">'], `${file}: the inline icon is the only link, so a browser does not ask for /favicon.ico`);
  assert.ok(html.includes('Runs entirely in this browser tab. Nothing is uploaded.'));
});

test('parseNum reads dollars, separators, parentheses, signs and percent; blank is null; junk is NaN', () => {
  const cases = [['12500', 12500], ['$1,234.50', 1234.5], ['(1,234)', -1234], ['($1,234.50)', -1234.5], ['-$5', -5], ['$-5', -5], ['−5', -5], ['5-', -5],
                 ['+7', 7], ['12%', 0.12], ['-3.5%', -0.035], ['.5', 0.5], ['5.', 5], ['1e3', 1000], [' 1 234 ', 1234], ['0', 0]];
  for (const [text, want] of cases) near(B.parseNum(text), want, 1e-12, JSON.stringify(text));
  for (const blank of ['', '   ', '-', '–', 'n/a', 'NA', 'null', null, undefined]) assert.equal(B.parseNum(blank), null, JSON.stringify(blank));
  for (const junk of ['abc', '12abc', '(x)', '1.2.3', '--', '$']) assert.ok(Number.isNaN(B.parseNum(junk)), JSON.stringify(junk));
});

test('parsePeriod reads the common month and month-end forms', () => {
  for (const text of ['2026-03', '2026-03-31', '2026/3', '2026-03-31T00:00:00', '3/31/2026', '03/31/26', '3/2026', '03-2026', 'Mar-26', 'Mar 2026', 'March 2026', "Mar '26", '31-Mar-26', '31 March 2026', '2026 Mar'])
    assert.equal(B.parsePeriod(text), '2026-03', text);
  assert.equal(B.parsePeriod('Sept 2027'), '2027-09');
  assert.equal(B.parsePeriod('12/31/2026'), '2026-12');
  for (const junk of ['', 'Smarch', '13/2026', '2026-13', 'Q1 2026', 'tomorrow', '1899-01']) assert.equal(B.parsePeriod(junk), null, junk);
  assert.equal(B.addMonths('2026-11', 3), '2027-02');
  assert.equal(B.addMonths('2026-01', -1), '2025-12');
  assert.equal(B.periodLabel('2026-11'), 'Nov 2026');
  assert.equal(B.periodLabel('2026-11', true), 'Nov 26');
});

test('header aliases match without regard to case, spaces or punctuation', () => {
  const want = {
    'WBS': 'wbs', 'WBS ID': 'wbs', 'wbs_number': 'wbs', 'WBS Element': 'wbs', 'Description': 'name', 'Title': 'name', 'WBS Name': 'name', 'Work Package': 'name',
    'Control Account': 'ca', 'CA': 'ca', 'CA ID': 'ca', 'ca_number': 'ca', 'Control Account Name': 'caName', 'CAM': 'cam', 'Control Account Manager': 'cam', 'Manager': 'cam', 'Owner': 'cam',
    'OBS': 'obs', 'Organization': 'obs', 'Org': 'obs', 'IPT': 'obs', 'Team': 'obs', 'Department': 'obs', 'Performing Org': 'obs',
    'Element': 'element', 'Element of Cost': 'element', 'EOC': 'element', 'Cost Element': 'element', 'Cost Type': 'element', 'Resource Type': 'element',
    'EVT': 'evt', 'Earned Value Technique': 'evt', 'EV Technique': 'evt', 'EV Method': 'evt',
    'Period': 'period', 'Date': 'period', 'Month': 'period', 'Period End': 'period', 'Fiscal Period': 'period', 'Status Date': 'period',
    'BCWS': 'bcws', 'PV': 'bcws', 'Planned Value': 'bcws', 'Budget': 'bcws', 'Plan': 'bcws', 'BCWP': 'bcwp', 'EV': 'bcwp', 'Earned Value': 'bcwp', 'Earned': 'bcwp',
    'ACWP': 'acwp', 'AC': 'acwp', 'Actual Cost': 'acwp', 'Actuals': 'acwp', 'Actual': 'acwp',
    'Budget Hours': 'bcws_hours', 'Planned Hours': 'bcws_hours', 'Earned Hours': 'bcwp_hours', 'Actual Hours': 'acwp_hours', 'bcwp_hours': 'bcwp_hours', 'ACWP (hrs)': 'acwp_hours',
    'cur_bcws': 'cur_bcws', 'Current BCWP': 'cur_bcwp', 'ACWP Current': 'cur_acwp', 'Current Period BCWS': 'cur_bcws', 'cum_bcws': 'cum_bcws', 'Cumulative BCWP': 'cum_bcwp', 'ACWP (Cum)': 'cum_acwp',
    'CTD ACWP': 'cum_acwp', 'ITD BCWP': 'cum_bcwp', 'BCWS to date': 'cum_bcws', 'Cum Earned Hours': 'cum_bcwp_hours', 'Current Actual Hours': 'cur_acwp_hours',
    'BAC': 'bac', 'Budget at Completion': 'bac', 'EAC': 'eac', 'LRE': 'eac', 'Estimate at Completion': 'eac', 'Latest Revised Estimate': 'eac', 'ETC': 'etc', 'Estimate to Complete': 'etc',
  };
  for (const [header, field] of Object.entries(want)) assert.equal(B.resolveHeader(header), field, header);
  for (const other of ['Notes', 'Cost center', '', 'Hours']) assert.equal(B.resolveHeader(other), null, other);
});

test('parseTable handles tabs from Excel, quoted cells, CRLF, a BOM and blank lines, and keeps line numbers', () => {
  const rows = B.parseTable('﻿wbs,name,bcws\r\n\r\n1.1,"Assembly, integration and test",100\r\n1.2,"He said ""go""",200\r\n');
  assert.deepEqual(rows.map(r => r.cells), [['wbs', 'name', 'bcws'], ['1.1', 'Assembly, integration and test', '100'], ['1.2', 'He said "go"', '200']]);
  assert.deepEqual(rows.map(r => r.line), [1, 3, 4]);
  assert.deepEqual(B.parseTable('wbs\tname\tbcws\n1.1\tDesign, phase 1\t$1,200\n').map(r => r.cells), [['wbs', 'name', 'bcws'], ['1.1', 'Design, phase 1', '$1,200']]);
  assert.deepEqual(B.parseTable(''), []);
});

test('time-phased fixture: current period and cumulative values, variances and indices', () => {
  const r = ok(FIX), M = B.analyze(r.raw), t = M.total.m;
  assert.equal(r.raw.shape, 'A');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(M.periods, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
  assert.equal(M.status, '2026-04', 'defaults to the last period with BCWP or ACWP');
  assert.equal(M.mode, 'period');
  assert.equal(M.leaves.length, 3);
  // cumulative
  assert.equal(t.cum.bcws, 1700); assert.equal(t.cum.bcwp, 1480); assert.equal(t.cum.acwp, 1630);
  assert.equal(t.cum.sv, -220);                    // 1480 - 1700
  assert.equal(t.cum.cv, -150);                    // 1480 - 1630
  near(t.cum.svp, -0.129411765, 1e-9);             // -220 / 1700
  near(t.cum.cvp, -0.101351351, 1e-9);             // -150 / 1480
  near(t.cum.spi, 0.870588235, 1e-9);              // 1480 / 1700
  near(t.cum.cpi, 0.907975460, 1e-9);              // 1480 / 1630
  // current period, April: BCWS 100+200+150, BCWP 100+150+120, ACWP 90+170+130
  assert.equal(t.cur.bcws, 450); assert.equal(t.cur.bcwp, 370); assert.equal(t.cur.acwp, 390);
  assert.equal(t.cur.sv, -80); assert.equal(t.cur.cv, -20);
  near(t.cur.svp, -0.177777778, 1e-9);             // -80 / 450
  near(t.cur.cvp, -0.054054054, 1e-9);             // -20 / 370
  near(t.cur.spi, 0.822222222, 1e-9);              // 370 / 450
  near(t.cur.cpi, 0.948717949, 1e-9);              // 370 / 390
  // percent complete, spent, scheduled
  near(t.complete, 0.74, 1e-12);                   // 1480 / 2000
  near(t.spent, 0.815, 1e-12);                     // 1630 / 2000
  near(t.scheduled, 0.85, 1e-12);                  // 1700 / 2000
  // one period earlier and three periods earlier, for the trend line of the draft
  near(t.prev.cpi, 0.895161290, 1e-9);             // March: 1110 / 1240
  near(t.prev.spi, 0.888, 1e-12);                  // March: 1110 / 1250
  near(t.prev3.cpi, 0.8, 1e-12);                   // January: 80 / 100
  near(t.prev3.spi, 0.8, 1e-12);                   // January: 80 / 100
});

test('time-phased fixture: BAC, EAC, VAC, TCPI and the realism reading', () => {
  const t = model(FIX).total.m;
  assert.equal(t.bac, 2000);                       // 600 + 1000 + 400
  assert.equal(t.eac, 2195);                       // 705 + 1020 + 470, each the latest value at the status period
  assert.equal(t.eacCalc, false);
  assert.equal(t.vac, -195);                       // 2000 - 2195
  near(t.vacp, -0.0975, 1e-12);                    // -195 / 2000
  near(t.tcpiBac, 1.405405405, 1e-9);              // (2000 - 1480) / (2000 - 1630) = 520 / 370
  near(t.tcpiEac, 0.920353982, 1e-9);              // 520 / (2195 - 1630) = 520 / 565
  near(t.gap, -0.012378522, 1e-9);                 // 0.907975460 - 0.920353982
  assert.equal(t.reading, 'consistent');           // |gap| is under 0.10
});

test('independent estimates at completion', () => {
  const t = model(FIX).total.m;
  near(t.ieac.cpi, 2202.702703, 1e-6);             // 1630 + 520 / (1480/1630)
  near(t.ieac.cpispi, 2287.834186, 1e-6);          // 1630 + 520 / (0.907975460 * 0.870588235)
  near(t.ieac.weighted, 2207.458242, 1e-5);        // 1630 + 520 / (0.8 * 0.907975460 + 0.2 * 0.870588235) = 1630 + 520 / 0.900498015
  near(t.ieac.cpi3, 2198.285714, 1e-6);            // Feb to Apr: BCWP 480+700+220 = 1400, ACWP 540+710+280 = 1530; 1630 + 520 / (1400/1530)
  assert.equal(t.ieac.cpi6, null, 'needs six periods of history; the status period is the fourth');
  assert.equal(t.ieac.budget, 2150);               // 1630 + 520
  assert.equal(t.lo, 2150);
  near(t.hi, 2287.834186, 1e-6);
});

test('the six-period estimate appears once there are six periods of history', () => {
  // BCWP 10 a month, ACWP 10, 10, 10, 12, 12, 12, 12; BCWS 10 a month for ten months. Status is month 7.
  const rows = [['wbs', 'period', 'bcws', 'bcwp', 'acwp']];
  for (let i = 1; i <= 10; i++) rows.push(['1', `2026-${String(i).padStart(2, '0')}`, 10, i <= 7 ? 10 : '', i <= 7 ? (i <= 3 ? 10 : 12) : '']);
  const t = model(csv(rows)).total.m;
  assert.equal(t.cum.acwp, 78);                    // 30 + 48
  near(t.ieac.cpi3, 78 + 30 / (30 / 36), 1e-9);    // last three months: BCWP 30, ACWP 36 -> 114
  near(t.ieac.cpi6, 78 + 30 / (60 / 68), 1e-9);    // last six months: BCWP 60, ACWP 10 + 10 + 48 = 68 -> 112
  near(t.ieac.cpi, 78 + 30 / (70 / 78), 1e-9);     // 111.428571
});

test('dollars are summed first and ratios come from the sums', () => {
  const M = model(FIX), cpis = M.leaves.map(l => l.x.cum.p / l.x.cum.a);
  const mean = cpis.reduce((a, b) => a + b) / cpis.length;      // (0.875 + 0.985915 + 0.785714) / 3 = 0.882210
  near(mean, 0.882210, 1e-6);
  near(M.total.m.cum.cpi, 1480 / 1630, 1e-12);
  assert.ok(Math.abs(M.total.m.cum.cpi - mean) > 0.02, 'the total CPI is not the average of the work package CPIs');
  const ca = B.reportNodes(M, 'ca');
  assert.deepEqual(ca.map(n => [n.id, n.name, n.cam]), [['1.1', 'Airframe', 'A. Reyes'], ['1.2', 'Test', 'B. Osei']]);
  const a = ca[0].m, b = ca[1].m;
  assert.deepEqual([a.cum.bcws, a.cum.bcwp, a.cum.acwp, a.cum.sv, a.cum.cv, a.bac, a.eac, a.vac], [1400, 1260, 1350, -140, -90, 1600, 1725, -125]);
  near(a.cum.spi, 0.9, 1e-12); near(a.cum.cpi, 0.933333333, 1e-9);        // 1260/1400, 1260/1350
  assert.deepEqual([a.cur.bcws, a.cur.bcwp, a.cur.acwp, a.cur.sv, a.cur.cv], [300, 250, 260, -50, -10]);
  assert.deepEqual([b.cum.bcws, b.cum.bcwp, b.cum.acwp, b.cum.sv, b.cum.cv, b.bac, b.eac, b.vac], [300, 220, 280, -80, -60, 400, 470, -70]);
  near(b.cum.spi, 0.733333333, 1e-9); near(b.cum.cpi, 0.785714286, 1e-9); // 220/300, 220/280
});

test('roll-ups by WBS level, CAM, organization and element of cost', () => {
  const M = model(FIX);
  const wbs = B.groups(M, 'wbs');
  assert.deepEqual(wbs.map(n => [n.id, n.depth, n.kind]), [['1', 0, 'wbs'], ['1.1', 1, 'wbs'], ['1.1.1', 2, 'wp'], ['1.1.2', 2, 'wp'], ['1.2', 1, 'wbs'], ['1.2.1', 2, 'wp']]);
  assert.equal(wbs[0].m.cum.bcwp, 1480); assert.equal(wbs[0].m.bac, 2000);
  assert.equal(wbs[1].name, 'Airframe');
  const table = B.groups(M, 'ca');
  assert.deepEqual(table.map(n => n.id), ['1.1', '1.1.1', '1.1.2', '1.2', '1.2.1']);
  const by = k => Object.fromEntries(B.groups(M, k).map(n => [n.id, [n.m.cum.bcws, n.m.cum.bcwp, n.m.cum.acwp, n.m.bac]]));
  assert.deepEqual(by('cam'), {'A. Reyes': [1400, 1260, 1350, 1600], 'B. Osei': [300, 220, 280, 400]});
  assert.deepEqual(by('obs'), {'Engineering': [900, 780, 920, 1000], 'Manufacturing': [800, 700, 710, 1000]});   // 1.1.1 + 1.2.1; 1.1.2
  assert.deepEqual(by('element'), {'Labor': [900, 780, 920, 1000], 'Material': [800, 700, 710, 1000]});
  assert.deepEqual(B.reportNodes(M, 1).map(n => n.id), ['1']);
  assert.deepEqual(B.reportNodes(M, 2).map(n => n.id), ['1.1', '1.2']);
  assert.deepEqual(B.reportNodes(M, 3).map(n => n.id), ['1.1.1', '1.1.2', '1.2.1']);
  assert.equal(M.depth, 3);
});

test('dotted ids sort naturally and a file with no control account column uses the work package', () => {
  const rows = [['wbs', 'period', 'bcws', 'bcwp', 'acwp'], ['1.10', '2026-01', 5, 5, 5], ['1.9', '2026-01', 5, 5, 5], ['1.2', '2026-01', 5, 5, 5]];
  const M = model(csv(rows));
  assert.deepEqual(B.reportNodes(M, 'ca').map(n => n.id), ['1.2', '1.9', '1.10']);
  assert.deepEqual(B.groups(M, 'ca').map(n => n.id), ['1.2', '1.9', '1.10'], 'no child rows when the account is the work package');
  assert.equal(check(M, 'blank-account').level, 'na');
});

test('labor rate and efficiency variances sum to the labor cost variance', () => {
  const M = model(FIX), L = M.total.m.labor;
  // Labor lines 1.1.1 and 1.2.1: BCWP 560 + 220 = 780, ACWP 640 + 280 = 920, earned hours 56 + 22 = 78, actual hours 60 + 26 = 86.
  near(L.earnedRate, 10, 1e-12);                   // 780 / 78
  near(L.actualRate, 10.697674419, 1e-9);          // 920 / 86
  near(L.rate, -60, 1e-9);                         // (10 - 10.697674419) * 86
  near(L.efficiency, -80, 1e-9);                   // (78 - 86) * 10
  assert.equal(L.cv, -140);                        // 780 - 920
  near(L.rate + L.efficiency, L.cv, 1e-9);
  const one = B.groups(M, 'wbs').find(n => n.id === '1.1.1').m.labor;
  near(one.rate, -40, 1e-9);                       // (560/56 - 640/60) * 60
  near(one.efficiency, -40, 1e-9);                 // (56 - 60) * 10
  near(one.rate + one.efficiency, 560 - 640, 1e-9);
  assert.equal(B.groups(M, 'wbs').find(n => n.id === '1.1.2').m.labor, null, 'no hours on the material line');
  for (const n of [...B.groups(M, 'ca'), ...B.groups(M, 'cam'), M.total]) if (n.m.labor) near(n.m.labor.rate + n.m.labor.efficiency, n.m.labor.cv, 1e-9, n.id);
});

test('earned schedule', () => {
  // The worked example: plan 100, 300, 600, 1000; BCWP 450 at the third period.
  const e = B.earnedSchedule([100, 300, 600, 1000], 450, 2);
  assert.equal(e.es, 2.5);                         // C = 2, then (450 - 300) / (600 - 300)
  assert.equal(e.at, 3);
  assert.equal(e.svt, -0.5);
  near(e.spit, 0.833333333, 1e-9);                 // 2.5 / 3
  assert.equal(e.pd, 4);
  near(e.forecast, 4.8, 1e-9);                     // 4 / 0.833333333
  // The fixture: plan 100, 600, 1250, 1700, 1950, 2000; BCWP 1480 at the fourth period.
  const M = model(FIX);
  assert.deepEqual(B.curve(M, M.leaves).s, [100, 600, 1250, 1700, 1950, 2000]);
  near(M.es.es, 3.511111111, 1e-9);                // 3 + (1480 - 1250) / (1700 - 1250)
  assert.equal(M.es.at, 4);
  near(M.es.svt, -0.488888889, 1e-9);
  near(M.es.spit, 0.877777778, 1e-9);              // 3.511111111 / 4
  assert.equal(M.es.pd, 6);
  near(M.es.forecast, 6.835443038, 1e-9);          // 6 / 0.877777778
  // Edges: ahead of plan, all work earned, trailing months with no budget, nothing earned, no budget at all.
  near(B.earnedSchedule([100, 300, 600, 1000], 700, 2).es, 3.25, 1e-12);   // 3 + (700 - 600) / 400
  assert.equal(B.earnedSchedule([100, 300, 600, 1000], 1000, 3).es, 4);
  const late = B.earnedSchedule([100, 300, 600, 1000, 1000, 1000], 1000, 5);
  assert.equal(late.pd, 4); assert.equal(late.es, 4); near(late.spit, 4 / 6, 1e-12); near(late.forecast, 6, 1e-9);
  const none = B.earnedSchedule([100, 300], 0, 0);
  assert.equal(none.es, 0); assert.equal(none.forecast, null);
  assert.equal(B.earnedSchedule([0, 0], 0, 1), null);
  assert.equal(B.earnedSchedule([], 0, 0), null);
});

test('the status period can be stepped back, and the EAC follows it', () => {
  const M = model(FIX, {status: '2026-03'}), t = M.total.m;
  assert.equal(M.si, 2);
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp], [1250, 1110, 1240]);
  assert.deepEqual([t.cur.bcws, t.cur.bcwp, t.cur.acwp], [650, 550, 640]);   // March alone
  assert.equal(t.eac, 2190);                       // 720 + 990 + 480, the values on the March rows
  assert.equal(t.bac, 2000, 'BAC does not move with the status period');
  near(t.ieac.cpi3, 1240 + 890 / (1110 / 1240), 1e-9);   // three periods of history: January to March is everything so far
  assert.equal(model(FIX, {status: '2026-02'}).total.m.ieac.cpi3, null);
  assert.equal(model(FIX, {status: 'not a period'}).status, '2026-04');
});

test('EAC rules: latest value, later value when none yet, ETC, calculated when missing', () => {
  // A work package that has not started: its estimate sits only on a later row.
  const later = csv([['wbs', 'period', 'bcws', 'bcwp', 'acwp', 'eac'], ['1', '2026-01', 100, 100, 110, 110], ['2', '2026-02', 200, '', '', 200]]);
  let t = model(later).total.m;
  assert.equal(t.eac, 310); assert.equal(t.eacCalc, false);
  // ETC: EAC is cumulative ACWP plus ETC. ACWP 90 + 60 = 150, ETC 70 on the last row.
  const etc = csv([['wbs', 'period', 'bcws', 'bcwp', 'acwp', 'etc'], ['1', '2026-01', 100, 80, 90, 130], ['1', '2026-02', 100, 50, 60, 70], ['1', '2026-03', 100, '', '', '']]);
  t = model(etc).total.m;
  assert.equal(t.eac, 220);                        // 150 + 70
  assert.equal(model(etc, {status: '2026-01'}).total.m.eac, 220, 'January: ACWP 90 + ETC 130');
  // No EAC column at all: calculated from CPI. BAC 300, BCWP 130, ACWP 150 -> 150 + 170 / (130/150).
  const bare = csv([['wbs', 'period', 'bcws', 'bcwp', 'acwp'], ['1', '2026-01', 100, 80, 90], ['1', '2026-02', 100, 50, 60], ['1', '2026-03', 100, '', '']]);
  t = model(bare).total.m;
  assert.equal(t.eacCalc, true);
  near(t.eac, 346.153846154, 1e-9);                // 150 + 170 * 150 / 130
  near(t.vac, 300 - 346.153846154, 1e-9);
  assert.equal(t.gap, null); assert.equal(t.reading, null, 'a calculated EAC is not tested against itself');
  // CPI undefined (nothing earned): fall back to ACWP plus the remaining budget.
  const noEv = csv([['wbs', 'period', 'bcws', 'bcwp', 'acwp'], ['1', '2026-01', 100, 0, 40], ['1', '2026-02', 100, '', '']]);
  t = model(noEv).total.m;
  assert.equal(t.cum.cpi, 0); assert.equal(t.ieac.cpi, null); assert.equal(t.eac, 240); assert.equal(t.eacCalc, true);   // 40 + (200 - 0)
  // One open work package without an EAC makes the roll-up calculated; a finished one without an EAC counts at its ACWP.
  const mixed = csv([['wbs', 'control_account', 'period', 'bcws', 'bcwp', 'acwp', 'eac'], ['1.1', '1', '2026-01', 100, 100, 120, ''], ['1.2', '1', '2026-01', 100, 50, 50, 210], ['2.1', '2', '2026-01', 100, 50, 80, '']]);
  const M = model(mixed), ca = B.reportNodes(M, 'ca');
  assert.equal(ca[0].m.eacCalc, false); assert.equal(ca[0].m.eac, 330);   // 120 (finished, its ACWP) + 210
  assert.equal(ca[1].m.eacCalc, true); near(ca[1].m.eac, 80 + 50 / (50 / 80), 1e-9);   // 160
  assert.equal(M.total.m.eacCalc, true); near(M.total.m.eac, 250 + 100 / (200 / 250), 1e-9);   // 375
});

test('realism reading: optimistic, padded and consistent', () => {
  const x = eac => ({cum: {s: 500, p: 400, a: 500}, cur: null, prev: null, prev3: null, l3: null, l6: null, bac: 1000, eac, lab: null});
  // CPI 0.8. EAC 1000: TCPI = 600 / 500 = 1.2, gap -0.4 -> optimistic. EAC 1250: TCPI = 600 / 750 = 0.8 -> consistent. EAC 1500: TCPI = 0.6, gap +0.2 -> padded.
  let m = B.metrics(x(1000)); near(m.tcpiEac, 1.2, 1e-12); near(m.gap, -0.4, 1e-12); assert.equal(m.reading, 'optimistic');
  m = B.metrics(x(1250)); near(m.tcpiEac, 0.8, 1e-12); near(m.gap, 0, 1e-12); assert.equal(m.reading, 'consistent');
  m = B.metrics(x(1500)); near(m.tcpiEac, 0.6, 1e-12); near(m.gap, 0.2, 1e-12); assert.equal(m.reading, 'padded');
  // The line itself: a gap of exactly 0.10 does not trip, and the threshold is editable.
  m = B.metrics(x(500 + 600 / 0.9)); near(m.gap, -0.1, 1e-9); assert.equal(m.reading, 'consistent');   // TCPI = 600 / (600 / 0.9) = 0.9
  // The same line where the arithmetic is not exact in floating point. BCWP 700, ACWP 1000, BAC 1500, EAC 2000:
  // CPI = 700 / 1000 = 0.70, TCPI = (1500 - 700) / (2000 - 1000) = 0.80, gap -0.10 (stored as -0.10000000000000009).
  const y = (p, eac) => ({...x(eac), cum: {s: 900, p, a: 1000}, bac: 1500});
  m = B.metrics(y(700, 2000)); near(m.cum.cpi, 0.7, 1e-12); near(m.tcpiEac, 0.8, 1e-12); assert.equal(m.reading, 'consistent');
  // The other side. BCWP 800: CPI 0.80, TCPI = 700 / 1000 = 0.70, gap +0.10.
  m = B.metrics(y(800, 2000)); near(m.cum.cpi, 0.8, 1e-12); near(m.tcpiEac, 0.7, 1e-12); assert.equal(m.reading, 'consistent');
  // Just past it on each side. EAC 1990: TCPI = 800 / 990 = 0.8081, gap -0.108. EAC 2020 with BCWP 800: TCPI = 700 / 1020 = 0.6863, gap +0.114.
  assert.equal(B.metrics(y(700, 1990)).reading, 'optimistic'); assert.equal(B.metrics(y(800, 2020)).reading, 'padded');
  assert.equal(B.metrics(x(1000), {...B.DEFAULTS, realism: 0.5}).reading, 'consistent');
  // TCPI is undefined once the estimate is already spent or no work remains.
  m = B.metrics(x(450)); assert.equal(m.tcpiEac, null); assert.equal(m.reading, null);
  m = B.metrics({...x(1000), cum: {s: 1000, p: 1000, a: 1100}}); assert.equal(m.tcpiEac, null); assert.equal(m.tcpiBac, null);
});

test('variance thresholds need both the percent and the dollar test', () => {
  const M = model(FIX, {T: SMALL});
  const names = n => n.trips.map(t => `${t.basis} ${t.kind} ${t.favorable ? 'favorable' : 'unfavorable'}`);
  // Total: current SV -80 (17.8%) trips; current CV -20 is only 5.4%; cumulative CV -150 (10.1%) and SV -220 (12.9%) trip; VAC -195 is 9.75%.
  assert.deepEqual(names(M.total), ['current schedule unfavorable', 'cumulative cost unfavorable', 'cumulative schedule unfavorable']);
  const [a, b] = B.reportNodes(M, 'ca');
  // 1.1: cumulative SV -140 is exactly 10% of 1400, which does not exceed the threshold; current SV -50 is 16.7% and over $10.
  assert.deepEqual(names(a), ['current schedule unfavorable']);
  // 1.2: cumulative CV -60 is 27% but under the $100 line, so no report; current SV -30 is 20% and over $10.
  assert.deepEqual(names(b), ['current schedule unfavorable']);
  assert.deepEqual(model(FIX).total.trips, [], 'nothing in the fixture reaches the default dollar thresholds');
  // Favorable variances trip too, and a percent with a zero base counts as exceeded.
  const m = {cur: {cv: 30000, cvp: 0.5, sv: 40000, svp: null}, cum: {cv: -60000, cvp: -0.05, sv: 0, svp: 0}, vac: 200000, vacp: 0.2};
  assert.deepEqual(B.trips(m).map(t => [t.basis, t.kind, t.favorable]), [['current', 'cost', true], ['current', 'schedule', true], ['at completion', 'cost', true]]);
  assert.deepEqual(B.trips({cur: null, cum: {cv: -60000, cvp: -0.2, sv: -1, svp: -0.5}, vac: 0, vacp: 0}).map(t => t.basis + ' ' + t.kind), ['cumulative cost']);
  assert.deepEqual(B.DEFAULTS, {amber: 0.95, red: 0.90, curPct: 0.10, curAmt: 25000, cumPct: 0.10, cumAmt: 50000, vacPct: 0.10, vacAmt: 100000, realism: 0.10});
});

test('a cumulative file is detected and gives the same answer as the per-period file', () => {
  const run = {}, cumRows = ROWS.map(r => {
    const k = r[0], t = run[k] || (run[k] = [0, 0, 0, 0, 0, 0]), out = r.slice();
    for (let i = 0; i < 6; i++) { if (r[9 + i] !== '') t[i] += r[9 + i]; out[9 + i] = r[9 + i] === '' && i !== 0 ? '' : t[i]; }
    return out;
  });
  const r = ok(csv([HEAD, ...cumRows]));
  assert.equal(r.raw.guessCum, true, 'no value ever falls, so the file reads as cumulative');
  assert.equal(ok(FIX).raw.guessCum, false);
  const C = B.analyze(r.raw), P = model(FIX);
  assert.equal(C.mode, 'cumulative');
  for (const k of ['bcws', 'bcwp', 'acwp', 'sv', 'cv']) { assert.equal(C.total.m.cum[k], P.total.m.cum[k], 'cum ' + k); assert.equal(C.total.m.cur[k], P.total.m.cur[k], 'cur ' + k); }
  assert.equal(C.total.m.bac, 2000); assert.equal(C.total.m.eac, 2195);
  near(C.total.m.ieac.cpi3, P.total.m.ieac.cpi3, 1e-9);
  near(C.total.m.labor.rate, -60, 1e-9); near(C.total.m.labor.efficiency, -80, 1e-9);
  assert.deepEqual(B.curve(C, C.leaves).s, [100, 600, 1250, 1700, 1950, 2000]);
  // The user can override the guess either way.
  // Read per period, the running totals are added up as they stand: 100+300+500+600, 300+600+800+1000, 150+300+350+400.
  assert.equal(B.analyze(r.raw, {mode: 'period'}).total.m.bac, 1500 + 2700 + 1200);
  assert.equal(model(FIX, {mode: 'cumulative'}).mode, 'cumulative');
  // Columns that say cumulative in their names settle it.
  const named = ok(csv([['wbs', 'period', 'cum_bcws', 'cum_bcwp', 'cum_acwp'], ['1', '2026-01', 10, 8, 9], ['1', '2026-02', 30, 20, 25]]));
  const N = B.analyze(named.raw, {mode: 'period'});
  assert.equal(N.mode, 'cumulative'); assert.equal(N.total.m.bac, 30); assert.equal(N.total.m.cur.bcwp, 12); assert.equal(N.total.m.cum.acwp, 25);
});

test('snapshot shape: current and cumulative columns with BAC', () => {
  // The fixture at April as a snapshot, pasted from Excel: tabs, dollar signs, separators, parentheses, mixed headers.
  const text = ['WBS\tDescription\tCA\tControl Account Name\tCAM\tOrg\tCost Element\tCurrent BCWS\tCurrent BCWP\tCurrent ACWP\tCum BCWS\tCum BCWP\tCum ACWP\tCum Earned Hours\tCum Actual Hours\tBAC\tLRE',
                '1.1.1\tDesign\t1.1\tAirframe\tA. Reyes\tEngineering\tLabor\t$100\t$100\t$90\t$600\t$560\t$640\t56\t60\t$600\t$705',
                '1.1.2\tBuild\t1.1\tAirframe\tA. Reyes\tManufacturing\tMaterial\t200\t150\t170\t800\t700\t710\t\t\t"1,000"\t"1,020"',
                '1.2.1\tTest\t1.2\tTest\tB. Osei\tEngineering\tLabor\t150\t120\t130\t300\t220\t280\t22\t26\t400\t470'].join('\n');
  const r = ok(text), S = B.analyze(r.raw), P = model(FIX), s = S.total.m, p = P.total.m;
  assert.equal(r.raw.shape, 'B'); assert.deepEqual(r.warnings, []);
  assert.equal(S.status, null); assert.equal(S.mode, null); assert.equal(S.es, null);
  for (const k of ['bcws', 'bcwp', 'acwp', 'sv', 'cv', 'svp', 'cvp', 'spi', 'cpi']) { assert.equal(s.cum[k], p.cum[k], 'cum ' + k); assert.equal(s.cur[k], p.cur[k], 'cur ' + k); }
  for (const k of ['bac', 'eac', 'vac', 'vacp', 'tcpiBac', 'tcpiEac', 'gap', 'reading', 'complete', 'spent']) assert.equal(s[k], p[k], k);
  near(s.ieac.cpi, 2202.702703, 1e-6); near(s.ieac.cpispi, 2287.834186, 1e-6); near(s.ieac.weighted, 2207.458242, 1e-5); assert.equal(s.ieac.budget, 2150);
  assert.equal(s.ieac.cpi3, null); assert.equal(s.ieac.cpi6, null); assert.equal(s.prev, null); assert.equal(s.prev3, null);
  near(s.labor.rate, -60, 1e-9); near(s.labor.efficiency, -80, 1e-9);
  assert.deepEqual(B.reportNodes(S, 'ca').map(n => [n.id, n.name, n.m.cum.cv, n.m.eac]), [['1.1', 'Airframe', -90, 1725], ['1.2', 'Test', -60, 470]]);
  for (const id of ['bac-column', 'period-gaps', 'evt-0-100', 'evt-50-50']) assert.equal(check(S, id).level, 'na', id);
});

test('snapshot shape: plain columns read as cumulative with a warning, and BAC is required', () => {
  const r = ok('wbs,bcws,bcwp,acwp,bac\n1,100,90,95,200\n2,50,50,40,50\n'), M = B.analyze(r.raw), t = M.total.m;
  assert.ok(r.warnings.some(w => /read as cumulative/.test(w)));
  assert.equal(t.cur, null);
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp, t.bac], [150, 140, 135, 250]);
  assert.equal(t.eacCalc, true); near(t.eac, 135 + 110 / (140 / 135), 1e-9);
  assert.deepEqual(M.total.trips, []);
  const bad = B.load('wbs,bcws,bcwp,acwp\n1,100,90,95\n');
  assert.equal(bad.raw, null);
  assert.ok(bad.errors.some(e => /No BAC column/.test(e.msg) && /period column/.test(e.fix)));
});

test('zero denominators give null, never NaN or Infinity, anywhere in the model or the draft', () => {
  const texts = {
    zeros: 'wbs,period,bcws,bcwp,acwp\n9.1,2026-01,0,0,0\n9.1,2026-02,0,0,0\n',
    blanks: 'wbs,period,bcws,bcwp,acwp,bcws_hours,bcwp_hours,acwp_hours,eac\n9.1,2026-01,,,,,,,\n9.2,2026-01,100,,,10,,,\n',
    costOnly: 'wbs,period,bcws,bcwp,acwp,bcwp_hours,acwp_hours\n9.1,2026-01,0,0,500,0,40\n',
    earnedOnly: 'wbs,period,bcws,bcwp,acwp\n9.1,2026-01,0,300,0\n',
    snapshotZero: 'wbs,cum_bcws,cum_bcwp,cum_acwp,bac,eac\n9.1,0,0,0,0,0\n',
    fixture: FIX,
  };
  const walk = (v, where, seen = new WeakSet()) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${where} is ${v}`);
    else if (v && typeof v === 'object' && !seen.has(v)) { seen.add(v); for (const k of Object.keys(v)) walk(v[k], `${where}.${k}`, seen); }
  };
  for (const [name, text] of Object.entries(texts)) {
    const M = model(text);
    walk(M, name);
    const nodes = [M.total, ...['ca', 'wbs', 'cam', 'obs', 'element'].flatMap(k => B.groups(M, k)), ...B.reportNodes(M, 1)];
    for (const n of nodes) {
      walk(n.m, `${name} ${n.kind} ${n.id}`);
      const d = B.draft(M, n, 'Test program');
      assert.doesNotMatch(d, /NaN|Infinity|undefined|null|\[object/, `${name} draft for ${n.kind} ${n.id}`);
      assert.match(d, /Cause: \[/); assert.match(d, /Impact: \[/); assert.match(d, /Corrective action: \[/);
    }
    walk(B.fixedPrice(1000, M.total.m.cum.acwp, M.total.m.eac, 900), name + ' fixed price');
  }
  const z = model(texts.zeros).total.m;
  for (const k of ['svp', 'cvp', 'spi', 'cpi']) assert.equal(z.cum[k], null, k);
  for (const k of ['vacp', 'tcpiBac', 'tcpiEac', 'complete', 'spent', 'scheduled', 'gap', 'reading', 'labor']) assert.equal(z[k], null, k);
  assert.equal(z.ieac.cpi, null); assert.equal(z.ieac.cpispi, null); assert.equal(z.ieac.weighted, null); assert.equal(z.ieac.budget, 0);
  // Cost with nothing earned and no budget: CPI is 0 / 500 = 0, SPI has no base, no estimate can be built from an index of zero.
  const c = model(texts.costOnly).total.m;
  assert.equal(c.cum.cpi, 0); assert.equal(c.cum.spi, null); assert.equal(c.cum.cvp, null); assert.equal(c.ieac.cpi, null); assert.equal(c.ieac.cpispi, null);
  assert.equal(c.eac, 500); assert.equal(c.eacCalc, true); assert.equal(c.labor, null, 'no earned hours, so no earned rate');
  // Earned with no cost: CPI has no base.
  const e = model(texts.earnedOnly).total.m;
  assert.equal(e.cum.cpi, null); assert.equal(e.cum.cv, 300); assert.equal(e.cum.cvp, 1);
});

test('bad rows are reported with their row number, column and a fix; nothing loads', () => {
  const r = B.load('wbs,name,period,bcws,bcwp,acwp\n1.1,Design,2026-01,100,abc,90\n1.1,Design,Smarch,100,80,90\n,Orphan,2026-02,1,1,1\n1.2,Build,2026-02,5,5,(x)\n');
  assert.equal(r.raw, null);
  assert.deepEqual(r.errors.map(e => [e.row, e.col]), [[2, 'bcwp'], [3, 'period'], [4, 'wbs'], [5, 'acwp']]);
  assert.match(r.errors[0].msg, /"abc" is not a number/); assert.match(r.errors[0].fix, /digits/);
  assert.match(r.errors[1].msg, /"Smarch" is not a period/); assert.match(r.errors[1].fix, /2026-03/);
  assert.match(r.errors[2].msg, /WBS cell is blank/);
  for (const e of r.errors) assert.ok(e.fix && e.fix.length > 10);
  const none = B.load('name,amount\nfoo,1\n');
  assert.deepEqual(none.errors.map(e => e.msg), ['No WBS column found.', 'No BCWS column found.', 'No BCWP column found.', 'No ACWP column found.', 'No BAC column found.']);
  assert.match(B.load('').errors[0].msg, /No data rows/);
  assert.match(B.load('wbs,period,bcws,bcwp,acwp\n').errors[0].msg, /No data rows/);
  const twice = B.load('wbs,period,bcws,pv,bcwp,acwp\n1,2026-01,1,1,1,1\n');
  assert.equal(twice.errors[0].msg, 'Two columns both read as BCWS: "bcws" and "pv".');
  // The message names the column in words, never by the page's own field name.
  const names = B.load('wbs,Control Account Name,control_account_name,Cum BCWS,BCWS to date,period,bcws,bcwp,acwp\n1,a,b,1,1,2026-01,1,1,1\n');
  assert.deepEqual(names.errors.map(e => e.msg), ['Two columns both read as control account name: "Control Account Name" and "control_account_name".',
                                                  'Two columns both read as cumulative BCWS: "Cum BCWS" and "BCWS to date".']);
});

test('repeated rows are added together and unused columns are named, as warnings', () => {
  const r = ok('wbs,element,period,bcws,bcwp,acwp,Cost center\n1,Labor,2026-01,100,80,90,A1\n1,Labor,2026-01,50,40,30,A2\n1,Material,2026-01,10,10,10,A3\n');
  assert.equal(r.raw.leaves.length, 2);
  assert.ok(r.warnings.some(w => /1 repeated row .* was added together/.test(w)));
  assert.ok(r.warnings.some(w => /Columns not used: Cost center/.test(w)));
  const t = B.analyze(r.raw).total.m;
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp], [160, 130, 130]);
});

test('negative values are kept and flagged', () => {
  const M = model('wbs,period,bcws,bcwp,acwp\n1,2026-01,100,100,120\n1,2026-02,100,50,(30)\n1,2026-03,100,,\n');
  assert.equal(M.total.m.cum.acwp, 90);            // 120 - 30
  assert.equal(M.total.m.cur.acwp, -30);
  const c = check(M, 'negatives');
  assert.equal(c.level, 'fail'); assert.equal(c.items.length, 1); assert.match(c.items[0].detail, /ACWP .*30 in Feb 2026/);
});

test('data checks: each one fires on the row built to trip it, and a clean file passes', () => {
  const H = ['wbs', 'name', 'control_account', 'evt', 'period', 'bcws', 'bcwp', 'acwp', 'bac', 'eac'];
  const rows = [H,
    ['1.1', 'Over-earned', '1', 'Percent complete', '2026-01', 100, 150, 100, 100, 100],                 // BCWP 150 over BAC 100
    ['1.2', 'Wrong BAC', '1', 'Percent complete', '2026-01', 100, 50, 50, 250, 110],                      // BAC column 250, BCWS adds to 100
    ['1.3', 'Cost only', '1', 'Percent complete', '2026-01', 100, 0, 40, 100, 100],                       // ACWP with no BCWP
    ['1.4', 'Earned only', '1', 'Percent complete', '2026-01', 100, 60, 0, 100, 100],                     // BCWP with no ACWP
    ['1.5', 'No budget', '1', 'Percent complete', '2026-01', 0, 0, 30, 0, 30],                            // ACWP, BAC zero
    ['1.6', 'Still booking', '1', 'Percent complete', '2026-01', 100, 100, 100, 100, 100],
    ['1.6', 'Still booking', '1', 'Percent complete', '2026-03', 0, 0, 25, 100, 125],                     // finished, books 25 in the status period
    ['1.7', 'Open estimate', '1', 'Percent complete', '2026-01', 100, 100, 90, 100, 130],                 // finished, EAC 40 above ACWP
    ['1.8', 'Low estimate', '1', 'Percent complete', '2026-01', 100, 50, 80, 200, 70],                    // EAC 70 below ACWP 80
    ['1.8', 'Low estimate', '1', 'Percent complete', '2026-03', 100, '', '', 200, ''],
    ['1.9', 'Stale estimate', '1', 'Percent complete', '2026-01', 100, 60, 90, 200, 200],                 // EAC = BAC, CPI 0.67, 30% complete
    ['1.9', 'Stale estimate', '1', 'Percent complete', '2026-03', 100, '', '', 200, ''],
    ['1.10', 'Reversal', '1', 'Percent complete', '2026-01', 100, 100, 100, 100, 100],
    ['1.10', 'Reversal', '1', 'Percent complete', '2026-03', 0, -20, 0, 100, 110],                        // negative BCWP in March
    ['2.1', 'Support', '', 'LOE', '2026-01', 1000, 1000, 1000, 1000, 1000],                               // level of effort is most of the budget; blank control account
    ['2.2', 'Zero one hundred', '2', '0/100', '2026-01', 50, 0, 10, 100, 100],
    ['2.2', 'Zero one hundred', '2', '0/100', '2026-03', 50, '', '', 100, ''],                             // 0/100 across two periods
    ['2.3', 'Fifty fifty', '2', '50/50', '2026-01', 100, 150, 140, 300, 300],
    ['2.3', 'Fifty fifty', '2', '50/50', '2026-03', 100, '', '', 300, ''],
    ['2.3', 'Fifty fifty', '2', '50/50', '2026-04', 100, '', '', 300, ''],                                 // 50/50 across three periods
    ['2.4', 'Wild index', '2', 'Percent complete', '2026-01', 100, 100, 400, 100, 400],                   // CPI 0.25
  ];
  const M = model(csv(rows), {status: '2026-03'});
  const ids = id => check(M, id).items.map(i => i.id);
  assert.deepEqual(M.gaps, ['2026-02']);
  assert.deepEqual(ids('earned-over-budget'), ['1.1']);
  assert.deepEqual(ids('bac-column'), ['1.2']);
  assert.deepEqual(ids('cost-no-earned'), ['1.3', '2.2']);
  assert.deepEqual(ids('earned-no-cost'), ['1.4']);
  assert.deepEqual(ids('cost-no-budget'), ['1.5']);
  assert.deepEqual(ids('finished-open'), ['1.6', '1.7']);
  assert.match(check(M, 'finished-open').items[0].detail, /booked \$25 of actual cost this period/);
  assert.match(check(M, 'finished-open').items[1].detail, /EAC is still \$40 above actual cost/);
  assert.deepEqual(ids('eac-below-actuals'), ['1.8']);
  assert.deepEqual(ids('eac-stale'), ['1.9']);
  assert.deepEqual(ids('negatives'), ['1.10']);
  assert.equal(check(M, 'loe-share').level, 'note'); assert.match(check(M, 'loe-share').items[0].detail, /above 15%/);
  assert.deepEqual(ids('evt-0-100'), ['2.2']); assert.equal(check(M, 'evt-0-100').level, 'note');
  assert.deepEqual(ids('evt-50-50'), ['2.3']); assert.equal(check(M, 'evt-50-50').level, 'note');
  assert.deepEqual(check(M, 'period-gaps').items.map(i => i.name), ['Feb 2026']);
  assert.deepEqual(ids('blank-account'), ['2.1']);
  assert.ok(ids('index-range').includes('2.4'));
  assert.equal(M.checks.length, 15);
  for (const c of M.checks) assert.ok(['pass', 'fail', 'note', 'na'].includes(c.level) && c.title && c.why, c.id);
  // The hand fixture is clean: nothing fails, and the BAC check is not applicable because the file has no BAC column.
  const clean = model(FIX);
  assert.deepEqual(clean.checks.filter(c => c.level === 'fail' || c.level === 'note').map(c => c.id), []);
  assert.equal(check(clean, 'bac-column').level, 'na');
  // A BAC column that agrees with the time-phased budget passes.
  const agree = model('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,90,300\n1,2026-02,200,,,300\n');
  assert.equal(check(agree, 'bac-column').level, 'pass');
  // Level of effort at 10% of the budget is fine.
  const loe = model('wbs,evt,period,bcws,bcwp,acwp\n1,LOE,2026-01,100,100,100\n2,Milestone,2026-01,900,900,900\n');
  assert.equal(check(loe, 'loe-share').level, 'pass');
});

test('fixed-price view: profit, loss provision and cumulative catch-up', () => {
  // Price 1000, ACWP 300, EAC 800: 37.5% complete, revenue 375, profit to date 75, profit at completion 200, booking rate 20%.
  let f = B.fixedPrice(1000, 300, 800, 750);
  near(f.now.complete, 0.375, 1e-12); near(f.now.revenue, 375, 1e-9); near(f.now.profit, 75, 1e-9);
  assert.equal(f.now.atCompletion, 200); near(f.now.rate, 0.2, 1e-12); assert.equal(f.now.provision, 0);
  // Prior EAC 750: 40% complete, revenue 400, profit 100. The catch-up is 75 - 100 = -25.
  near(f.before.profit, 100, 1e-9); near(f.catchUp, -25, 1e-9);
  // Loss: price 1000, ACWP 600, EAC 1200: 50% complete, revenue 500, the whole 200 loss is recognized, provision (1200 - 1000) * (1 - 0.5) = 100.
  f = B.fixedPrice(1000, 600, 1200);
  near(f.now.revenue, 500, 1e-9); assert.equal(f.now.profit, -200); near(f.now.provision, 100, 1e-9); assert.equal(f.now.atCompletion, -200);
  near(f.now.revenue - 600 - f.now.provision, f.now.profit, 1e-9);   // revenue less cost less the provision is the full loss
  assert.equal(f.before, null); assert.equal(f.catchUp, null);
  // Moving from a profit (EAC 900: 600/900 complete, revenue 666.67, profit 66.67) into the loss: catch-up -266.67.
  near(B.fixedPrice(1000, 600, 1200, 900).catchUp, -200 - (1000 * 600 / 900 - 600), 1e-9);
  // Nothing to show without a price or an estimate.
  assert.equal(B.fixedPrice(0, 300, 800), null); assert.equal(B.fixedPrice(null, 300, 800), null); assert.equal(B.fixedPrice(1000, 300, 0), null);
  near(B.fixedPrice(1000, 900, 800).now.complete, 1, 1e-12, 'percent complete is capped at 100%');
});

test('variance report draft: built from the numbers, blanks left for the person', () => {
  const M = model(FIX, {T: SMALL}), ca = B.reportNodes(M, 'ca')[0], d = B.draft(M, ca, 'Fixture program');
  const lines = d.split('\n');
  assert.equal(lines[0], 'VARIANCE ANALYSIS REPORT (draft)');
  assert.equal(lines[1], 'Fixture program, status Apr 2026');
  assert.equal(lines[2], 'Control account 1.1 Airframe, CAM A. Reyes');
  assert.equal(lines[3], 'Thresholds tripped: current schedule');
  // cumulative CV -90 is -7.1% of 1260; SV -140 is -10.0% of 1400; current CV -10 is -4.0% of 250; SV -50 is -16.7% of 300
  assert.ok(d.includes('Cumulative cost variance is −$90 (−7.1% of earned value), CPI 0.93, unfavorable.'));
  assert.ok(d.includes('Cumulative schedule variance is −$140 (−10.0% of planned value), SPI 0.90, unfavorable.'));
  assert.ok(d.includes('Current period cost variance is −$10 (−4.0% of earned value), CPI 0.96, unfavorable.'));
  assert.ok(d.includes('Current period schedule variance is −$50 (−16.7% of planned value), SPI 0.83, unfavorable.'));
  assert.ok(d.includes('Cost variance by element of cost: Labor −$80, Material −$10.'));
  assert.ok(d.includes('Largest work packages by cost variance: 1.1.1 Design −$80; 1.1.2 Build −$10.'));
  assert.ok(d.includes('Largest work packages by schedule variance: 1.1.2 Build −$100; 1.1.1 Design −$40.'));
  assert.ok(d.includes('Labor: of the −$80 labor cost variance, −$40 is rate ($10.67 an hour actual against $10.00 earned) and −$40 is efficiency (60 actual hours against 56 earned).'));
  assert.ok(d.includes('CPI was 0.80 three periods ago and is 0.93 now. SPI was 0.80 and is 0.90.'));
  // TCPI to EAC: (1600 - 1260) / (1725 - 1350) = 340 / 375 = 0.91 against CPI 0.93
  assert.ok(d.includes('BAC $1,600, EAC $1,725 (reported), VAC −$125 (−7.8%). Finishing at that EAC needs a TCPI of 0.91 on the remaining work against a CPI of 0.93 to date, so the EAC looks consistent with performance to date.'));
  // Lowest: remaining work at budget, 1350 + 340 = 1690. Highest: remaining work at CPI x SPI, 1350 + 340 / (0.9333 x 0.9) = 1350 + 404.76 = 1754.76.
  assert.ok(d.includes('Independent estimates run from $1,690 to $1,755.'));
  assert.deepEqual(lines.slice(-3), ['Cause: [to be written by the CAM: what happened and why]', 'Impact: [cost, schedule and technical impact, including the effect on the EAC and on later milestones]', 'Corrective action: [action, owner, date]']);
  // An element with nothing tripped still gets a draft, and says so. A snapshot has no trend paragraph.
  const D = model(FIX);
  assert.ok(B.draft(D, B.reportNodes(D, 'ca')[0], '').includes('No variance threshold tripped. Draft shown for reference.'));
  const snap = model('wbs,cum_bcws,cum_bcwp,cum_acwp,bac\n1,100,90,95,200\n');
  assert.ok(!B.draft(snap, snap.total, 'P').includes('Trend'));
  assert.ok(B.draft(snap, snap.total, 'P').includes('calculated from CPI, none reported'));
});

test('formatting: money, percent, index and the CSV formula guard', () => {
  assert.equal(B.money(48400000), '$48.40M'); assert.equal(B.money(-1367268), '−$1.37M'); assert.equal(B.money(1234567, 1), '$1.2M');
  assert.equal(B.money(999499), '$999K'); assert.equal(B.money(999500), '$1.00M'); assert.equal(B.money(20136), '$20K'); assert.equal(B.money(999), '$999');
  assert.equal(B.money(0), '$0'); assert.equal(B.money(2.5e9), '$2.50B'); assert.equal(B.money(null), 'n/a');
  assert.equal(B.money(-0.4), '$0'); assert.equal(B.money(-0.5), '−$1');   // an amount that rounds to zero carries no minus sign
  assert.deepEqual([B.signed(0.4), B.signed(-0.4), B.signed(0.6), B.signed(-0.6)], ['$0', '$0', '+$1', '−$1']);
  assert.deepEqual([B.pct(-0.0004), B.pct(-0.0006), B.pct(0.0004), B.idx(-0.001), B.idx(-0.006), B.idx(-0.5), B.idx(1.234)], ['0.0%', '−0.1%', '0.0%', '0.00', '−0.01', '−0.50', '1.23']);   // one minus sign everywhere
  // Below $10K every dollar shows: rounded to thousands, $1,500 would read as $2K and $1,400 as $1K.
  assert.equal(B.money(1500), '$1,500'); assert.equal(B.money(-1400), '−$1,400'); assert.equal(B.money(9999), '$9,999'); assert.equal(B.money(9999.5), '$10K');
  assert.equal(B.signed(16200), '+$16K'); assert.equal(B.signed(-297000), '−$297K'); assert.equal(B.signed(0), '$0'); assert.equal(B.signed(null), 'n/a');
  assert.equal(B.pct(-0.0637), '−6.4%'); assert.equal(B.pct(0.57, 0), '57%'); assert.equal(B.pct(null), 'n/a');
  assert.equal(B.idx(0.94005), '0.94'); assert.equal(B.idx(null), 'n/a');
  for (const risky of ['=SUM(A1)', '+1', '-1', '@cmd']) assert.equal(B.csvCell(risky), "'" + risky);
  assert.equal(B.csvCell('=1,2'), `"'=1,2"`);
  assert.equal(B.csvCell(-5), '-5', 'numbers are written as numbers');
  assert.equal(B.csvCell(1234.5), '1234.5'); assert.equal(B.csvCell(NaN), ''); assert.equal(B.csvCell(null), ''); assert.equal(B.csvCell('plain'), 'plain');
  assert.equal(B.csvCell('a,b'), '"a,b"'); assert.equal(B.csvCell('a,b', '\t'), 'a,b'); assert.equal(B.csvCell('say "hi"'), '"say ""hi"""'); assert.equal(B.csvCell('a\tb', '\t'), '"a\tb"');
});

test('templates: the files match the page, load cleanly and tell the same story in both shapes', () => {
  assert.equal(fs.readFileSync(path.join(root, 'samples', 'evm-template.csv'), 'utf8'), B.TEMPLATE_A);
  assert.equal(fs.readFileSync(path.join(root, 'samples', 'evm-snapshot-template.csv'), 'utf8'), B.TEMPLATE_B);
  assert.equal(fs.readFileSync(path.join(root, 'samples', 'evm-wide-template.csv'), 'utf8'), B.TEMPLATE_W);
  const a = ok(B.TEMPLATE_A), b = ok(B.TEMPLATE_B), w = ok(B.TEMPLATE_W);
  assert.equal(a.raw.shape, 'A'); assert.equal(b.raw.shape, 'B'); assert.equal(w.raw.shape, 'A');
  assert.deepEqual(a.warnings, []); assert.deepEqual(b.warnings, []);
  assert.deepEqual(w.warnings, ['The file has one column per month (3 months, Jan 2026 to Mar 2026), so it was read as one row per work package per month.']);
  assert.equal(w.raw.count, 9);   // nine source rows: three measures and three hours rows for 1.1.1, three measures for 1.1.2
  const A = B.analyze(a.raw), S = B.analyze(b.raw), W = B.analyze(w.raw);
  assert.equal(A.status, '2026-02'); assert.equal(W.status, '2026-02');
  for (const M of [A, S, W]) {
    const t = M.total.m;
    assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp, t.cur.bcws, t.cur.bcwp, t.cur.acwp, t.bac, t.eac], [45000, 45000, 45900, 35000, 36000, 36100, 85000, 86100]);
    near(t.cum.cpi, 0.980392157, 1e-9);            // 45000 / 45900
    near(t.tcpiEac, 0.995024876, 1e-9);            // 40000 / (86100 - 45900)
    near(t.labor.rate, -925, 1e-6);                // (30000/240 - 30300/235) * 235 = 29375 - 30300
    near(t.labor.efficiency, 625, 1e-9);           // (240 - 235) * 125
    assert.deepEqual(M.checks.filter(c => c.level === 'fail' || c.level === 'note'), []);
  }
});

test('the embedded sample is the Dunlin-2 file and reproduces its independent cross-check', () => {
  const embedded = scripts.find(s => /id="sample"/.test(s.attrs)).body.trim();
  const file = fs.readFileSync(path.join(root, 'samples', 'dunlin-evm.csv'), 'utf8').trim();
  assert.equal(embedded, file, 'run node samples/make-dunlin.js to refresh the copy inside index.html');
  const r = ok(file), M = B.analyze(r.raw), t = M.total.m;
  assert.deepEqual(r.warnings, []);
  assert.equal(r.raw.count, 223); assert.equal(r.raw.guessCum, false);
  assert.equal(M.periods.length, 24); assert.equal(M.periods[0], '2026-01'); assert.equal(M.status, '2026-11');
  assert.equal(M.leaves.length, 17); assert.equal(B.reportNodes(M, 3).length, 14);
  // Totals printed by samples/make-dunlin.js, which computes them without using the page's code.
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp, t.bac, t.eac], [29120200, 27611700, 29370547, 48400000, 48696881]);
  near(t.cum.cpi, 0.9401, 5e-5); near(t.cum.spi, 0.9482, 5e-5); near(t.cum.cvp, -0.0637, 5e-5); near(t.cum.svp, -0.0518, 5e-5);
  near(t.tcpiEac, 1.0756, 5e-5); near(t.gap, -0.1355, 5e-5);
  assert.equal(t.reading, 'optimistic'); assert.equal(t.eacCalc, false);
  assert.ok(t.eac < t.lo, 'the reported EAC sits below every independent estimate');
  const ca = B.reportNodes(M, 'ca');
  assert.deepEqual(ca.map(n => [n.id, Math.round(n.m.cum.cv), Math.round(n.m.cum.sv), n.m.bac, n.m.eac]), [
    ['1.1', 49730, -42100, 4200000, 4150225], ['1.2', -205499, -172500, 7800000, 8006007], ['1.3', -107149, -867100, 8200000, 8307649], ['1.4', -1367268, -301100, 10800000, 10995000],
    ['1.5', 175210, 32400, 7600000, 7425000], ['1.6', -290915, -158100, 6000000, 6000000], ['1.7', -12956, 0, 3800000, 3813000]]);
  assert.deepEqual(ca.map(n => [Math.round(n.m.cur.cv), Math.round(n.m.cur.sv)]), [[-4296, -3700], [-32989, -38300], [5665, 110000], [-154693, 16200], [744, -62200], [-53682, 22100], [-263, 0]]);
  // The planted stories.
  const trip = Object.fromEntries(ca.map(n => [n.id, n.trips.map(x => `${x.basis} ${x.kind}`)]));
  assert.deepEqual(trip, {'1.1': [], '1.2': [], '1.3': ['current schedule', 'cumulative schedule'], '1.4': ['current cost', 'cumulative cost'], '1.5': ['current schedule'], '1.6': ['current cost', 'cumulative cost'], '1.7': []});
  const avionics = ca[3].m.labor;
  assert.ok(avionics.rate < -100000 && avionics.efficiency < -100000, 'avionics labor overruns through both rate and efficiency');
  near(avionics.rate + avionics.efficiency, avionics.cv, 1e-6);
  assert.ok(ca[4].m.cum.cpi > 1 && ca[4].m.cum.spi > 1, 'flight software is ahead and under cost');
  assert.equal(B.groups(M, 'wbs').find(n => n.id === '1.7.1').m.cum.sv, 0, 'level of effort earns its plan');
  assert.deepEqual(M.checks.filter(c => c.level === 'fail').map(c => [c.id, c.items.map(i => i.id)]), [['finished-open', ['1.2.1']], ['eac-below-actuals', ['1.4.1']], ['eac-stale', ['1.6.1']]]);
  assert.deepEqual(M.checks.filter(c => c.level === 'note'), []);
  near(M.es.es, 10.5273, 5e-5); assert.equal(M.es.at, 11); assert.equal(M.es.pd, 24); near(M.es.forecast, 25.0777, 5e-5);
  // Stepping back a month still works, and every draft is free of placeholders.
  const oct = B.analyze(r.raw, {status: '2026-10'});
  assert.equal(oct.total.m.cum.bcwp, 27611700 - M.total.m.cur.bcwp);
  for (const n of ca) assert.doesNotMatch(B.draft(M, n, 'Dunlin-2 satellite bus'), /NaN|Infinity|undefined|null|n\/a/);
});

// ---------------------------------------------------------------------------------------------------------------
// Reading files: the cases an independent review found. Every expected value is worked out by hand beside it.

test('a period column with both current and cumulative columns: one period is a snapshot, several are read per period', () => {
  const head = 'wbs,period,Current BCWS,Current BCWP,Current ACWP,Cum BCWS,Cum BCWP,Cum ACWP,BAC\n';
  // One month-end date on every row: a snapshot that happens to carry its date.
  const snap = ok(head + '1.1,2026-03-31,100,90,95,600,540,570,1000\n1.2,2026-03-31,50,50,40,300,280,250,500\n');
  assert.equal(snap.raw.shape, 'B');
  assert.deepEqual(snap.warnings, ['The file has one period and both current and cumulative columns, so it was read as a snapshot.']);
  let t = B.analyze(snap.raw).total.m;
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp, t.bac], [900, 820, 820, 1500]);   // 600 + 300, 540 + 280, 570 + 250, 1000 + 500
  assert.deepEqual([t.cur.bcws, t.cur.bcwp, t.cur.acwp], [150, 140, 135]);                // 100 + 50, 90 + 50, 95 + 40
  // The same snapshot without a bac column cannot be read: there is no future BCWS to add up.
  const noBac = B.load('wbs,period,Current BCWS,Current BCWP,Current ACWP,Cum BCWS,Cum BCWP,Cum ACWP\n1.1,2026-03-31,100,90,95,600,540,570\n');
  assert.deepEqual(noBac.errors.map(e => e.msg), ['No BAC column found.']);
  // Three periods: each row's current columns are that period's value. Nothing falls from month to month here, and the
  // file is still not read as cumulative, because the columns say "current".
  const three = ok(head + '1.1,2026-01-31,100,90,95,100,90,95,1000\n1.1,2026-02-28,200,150,160,300,240,255,1000\n1.1,2026-03-31,300,250,260,600,490,515,1000\n');
  assert.equal(three.raw.shape, 'A'); assert.equal(three.raw.guessCum, false);
  assert.deepEqual(three.warnings, ["The cumulative columns were not used: the file also has current-period columns, read as each period's value."]);
  const M = B.analyze(three.raw); t = M.total.m;
  assert.equal(M.mode, 'period'); assert.equal(M.status, '2026-03');
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp], [600, 490, 515]);   // 100 + 200 + 300, 90 + 150 + 250, 95 + 160 + 260
  assert.deepEqual([t.cur.bcws, t.cur.bcwp, t.cur.acwp], [300, 250, 260]);   // March alone
  // Two different periods, one per work package, is not a snapshot.
  assert.equal(ok(head + '1.1,2026-02-28,100,90,95,500,450,475,1000\n1.2,2026-03-31,50,50,40,300,280,250,500\n').raw.shape, 'A');
});

test('BCWS, BCWP and ACWP must all be per period or all cumulative', () => {
  const r = B.load('wbs,period,BCWS,BCWP,Cum ACWP\n1,2026-01,100,90,95\n');
  assert.equal(r.raw, null);
  assert.deepEqual(r.errors, [{msg: 'BCWS, BCWP and ACWP are read from "BCWS", "BCWP" and "Cum ACWP", which mix cumulative and per-period values.',
                               fix: 'All three must be current-period or all three cumulative. Rename or remove columns so they match.'}]);
  assert.match(B.load('wbs,period,Cum BCWS,Current BCWP,Cum ACWP\n1,2026-01,100,90,95\n').errors[0].msg, /"Cum BCWS", "Current BCWP" and "Cum ACWP"/);
  // All three cumulative, or all three current, load.
  assert.equal(ok('wbs,period,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-01,100,90,95\n').raw.forcedCum, true);
  assert.equal(ok('wbs,period,Current BCWS,Current BCWP,Current ACWP\n1,2026-01,100,90,95\n').raw.forcedCum, false);
});

test('total rows are left out and counted', () => {
  const r = ok('wbs,bcws,bcwp,acwp,bac\n1,100,90,95,200\n2,50,50,40,50\nTotal,150,140,135,250\n');
  assert.ok(r.warnings.includes('1 total row left out (row 4): totals are computed from the work packages. Rename a row if it is a work package.'));
  assert.equal(r.raw.count, 2); assert.equal(r.raw.leaves.length, 2);
  const t = B.analyze(r.raw).total.m;
  assert.deepEqual([t.bac, t.cum.bcws, t.cum.bcwp, t.cum.acwp], [250, 150, 140, 135]);   // 200 + 50, 100 + 50, 90 + 50, 95 + 40: the Total row is not added again
  // "Subtotal" in the WBS column, and "Grand Total" as the name of a row with no WBS. A name that only starts with the word stays.
  const two = ok('wbs,name,bcws,bcwp,acwp,bac\n1,Design,100,90,95,200\nSubtotal,,100,90,95,200\n2,Total station survey,50,50,40,50\n,Grand Total,150,140,135,250\n');
  assert.ok(two.warnings.includes('2 total rows left out (rows 3, 5): totals are computed from the work packages. Rename a row if it is a work package.'));
  assert.deepEqual(two.raw.leaves.map(l => l.wbs), ['1', '2']);
  assert.equal(B.analyze(two.raw).total.m.bac, 250);
  const rows = w => ok(`wbs,bcws,bcwp,acwp,bac\n1,1,1,1,1\n${w},1,1,1,1\n`).raw.count;
  for (const w of ['Total', 'TOTALS', 'Grand Total', 'grand  totals', 'Subtotal', 'Subtotals']) assert.equal(rows(w), 1, w);
  for (const w of ['Sub-total', 'Sub total', 'TOTAL:', '1.1 Total', 'Total 1.1', 'Total: 1.1']) assert.equal(rows(w), 1, w);   // how exports label a roll-up line
  for (const w of ['Totalizer', 'Total cost', 'T1', '1.1 Totalizer']) assert.equal(rows(w), 2, w);
  const named = ok('wbs,name,bcws,bcwp,acwp,bac\n1,Design,100,90,95,200\n,Totals,100,90,95,200\n2,Total station survey,50,50,40,50\n');
  assert.deepEqual(named.raw.leaves.map(l => l.wbs), ['1', '2']);   // "Totals" as a name goes; "Total station survey" stays
  // A total row goes whatever its WBS cell holds: an export often puts the parent id, "All" or a dash there. Kept, it would double every figure.
  for (const w of ['All,Grand Total', '-,Total', 'N/A,Total', 'Project,Totals', '1,Total 1', '1,Subtotal']) {
    const r = ok(`wbs,name,period,bcws,bcwp,acwp,bac\n1.1,A,2026-01,100,90,95,500\n1.2,B,2026-01,100,90,95,500\n${w},2026-01,200,180,190,1000\n`);
    assert.equal(r.raw.count, 2, w); assert.equal(B.analyze(r.raw).total.m.bac, 1000, w);
    assert.ok(r.warnings.includes('1 total row left out (row 4): totals are computed from the work packages. Rename a row if it is a work package.'), w);
  }
  const phased = ok('wbs,name,period,bcws,bcwp,acwp\n1.1,A,2026-01,100,90,95\n1.1,A,2026-02,100,90,95\nAll,Grand Total,2026-01,100,90,95\nAll,Grand Total,2026-02,100,90,95\n');
  assert.equal(B.analyze(phased.raw).total.m.bac, 200);   // not 400
  // A file of nothing but total rows has no data.
  assert.match(B.load('wbs,bcws,bcwp,acwp,bac\nTotal,1,1,1,1\n').errors[0].msg, /No data rows/);
});

test('parseNum takes commas only as thousands separators, one sign marker, and finite values', () => {
  for (const [text, want] of [['1,234.5', 1234.5], ['1,234,567', 1234567], ['1,234.', 1234], ['(1,250)', -1250], ['1,250-', -1250], ['$ 1,250.00 ', 1250]]) near(B.parseNum(text), want, 1e-12, text);
  // A decimal comma, a misplaced comma, two sign markers and a value too large to hold are refused, not guessed at.
  for (const junk of ['1.234,56', '12,5', '1234,56', '1,2,3', ',5', '1,,234', '(-5)', '(5-)', '-5-', '1e400']) assert.ok(Number.isNaN(B.parseNum(junk)), junk);
  assert.equal(B.parseNum('$ -'), null);   // how an accounting format writes an empty amount
  assert.equal(B.parseNum('(-)'), null);   // and how some write it in parentheses
  // A space is read only as a thousands separator. "1 5" is two numbers, not 15.
  near(B.parseNum('1 234 567.5'), 1234567.5, 1e-9, '1 234 567.5'); near(B.parseNum('(1 234)'), -1234, 1e-12, '(1 234)');
  near(B.parseNum('1  234'), 1234, 1e-12, 'two spaces');
  for (const junk of ['1 5', '12 34', '1 2345', '1234 567', '1 234,5', '(-', '-)']) assert.ok(Number.isNaN(B.parseNum(junk)), junk);
  const r = B.load('wbs,period,bcws,bcwp,acwp\n1,2026-01,"12,5",1,1\n');
  assert.deepEqual(r.errors.map(e => [e.row, e.col, e.msg]), [[2, 'bcws', '"12,5" is not a number.']]);
  assert.match(r.errors[0].fix, /point for decimals/);
});

test('headers with a parenthetical or a "current month" qualifier resolve; a parenthetical alone never does', () => {
  const want = {'Planned Value (PV)': 'bcws', 'Earned Value (EV)': 'bcwp', 'Actual Cost (AC)': 'acwp', 'Budgeted Cost of Work Scheduled (BCWS)': 'bcws', 'Latest Revised Estimate (LRE)': 'eac',
                'Cum BCWS (hours)': 'cum_bcws_hours', 'Current Month BCWS': 'cur_bcws', 'Cur Mo BCWS': 'cur_bcws', 'Current Month Actual Cost (AC)': 'cur_acwp',
                'Budget (BAC)': 'bac', 'Budget at Completion (BAC)': 'bac', 'ACWP (cum)': 'cum_acwp',   // "Budget" alone is BCWS: the (BAC) corrects it
                // Any other parenthetical is set aside, even when it is a column name on its own.
                'Planned Value (Month)': 'bcws', 'Earned Value (Date)': 'bcwp', 'Actual Cost (Period End)': 'acwp', 'Planned Value (EAC)': 'bcws', 'EAC (Budget)': 'eac',
                'WBS ID (Description)': 'wbs', 'WBS (Work Package)': 'wbs', 'CAM (Name)': 'cam', 'Control Account Name (Title)': 'caName'};
  for (const [header, field] of Object.entries(want)) assert.equal(B.resolveHeader(header), field, header);
  for (const other of ['Notes (budget)', 'Comments (EAC)', 'Current Month']) assert.equal(B.resolveHeader(other), null, other);
  // Two different measures in one header are not guessed at, and a percent column is never read as dollars.
  for (const other of ['BCWS (BCWP)', 'Earned (%)', 'BCWP %', '% Complete', 'Percent Complete', 'Pct_Earned', 'Earned Value (pct)']) assert.equal(B.resolveHeader(other), null, other);
  const month = ok('WBS,Period,Planned Value (Month),Earned Value (Month),Actual Cost (Month)\n1,2026-01,100,90,95\n1,2026-02,100,90,95\n');
  assert.equal(month.raw.shape, 'A'); assert.equal(B.analyze(month.raw).total.m.cum.bcws, 200);   // 100 + 100: "(Month)" is not a second period column
  const pc = ok('wbs,bcws,bcwp,acwp,bac,BCWP %\n1,100,80,90,200,40%\n');
  assert.ok(pc.warnings.some(w => /BCWP %/.test(w)), 'the percent column is named as unused');
  assert.equal(B.analyze(pc.raw).total.m.cum.bcwp, 80);   // the dollar column, not the 0.40
});

test('parsePeriod drops a time of day and reads a written-out date', () => {
  for (const text of ['3/31/2026 0:00', '3/31/2026 12:00:00 AM', '31-Mar-2026 00:00', '2026-03-31 00:00:00', 'March 31, 2026', 'Mar 31 2026', 'Mar. 31, 2026']) assert.equal(B.parsePeriod(text), '2026-03', text);
  assert.equal(B.parsePeriod('December 1, 2027'), '2027-12');
  for (const junk of ['0:00', 'Smarch 31, 2026', 'March 31, 1899']) assert.equal(B.parsePeriod(junk), null, junk);
});

test('earned schedule is never infinite or negative', () => {
  // Negative BCWP before any budget is planned: nothing is earned, so earned schedule is 0 of 1 month and SV(t) is -1.
  assert.deepEqual(B.earnedSchedule([0, 100, 200], -50, 0), {es: 0, at: 1, svt: -1, spit: 0, pd: 3, forecast: null});
  // Negative BCWP inside the first month: (-50 - 0) / 100 would be -0.5 months. It is held at 0.
  assert.equal(B.earnedSchedule([100, 200], -50, 0).es, 0);
});

test('parseTable reads old Mac line endings and semicolon files; an Excel workbook is named as one', () => {
  assert.deepEqual(B.parseTable('wbs,bcws\r1,100\r2,200\r'), [{line: 1, cells: ['wbs', 'bcws']}, {line: 2, cells: ['1', '100']}, {line: 3, cells: ['2', '200']}]);
  assert.deepEqual(B.parseTable('wbs;bcws;name\n1;100;"a;b"\n').map(r => r.cells), [['wbs', 'bcws', 'name'], ['1', '100', 'a;b']]);
  // The first line decides: a tab beats a comma, and a comma beats a semicolon.
  assert.deepEqual(B.parseTable('a\tb,c;d\n')[0].cells, ['a', 'b,c;d']);
  assert.deepEqual(B.parseTable('a,b;c\n')[0].cells, ['a', 'b;c']);
  const t = model('wbs;period;bcws;bcwp;acwp\r1;2026-01;100;90;95\r1;2026-02;10;10;10\r').total.m;
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp], [110, 100, 105]);   // 100 + 10, 90 + 10, 95 + 10
  // A semicolon file written with decimal commas is refused cell by cell with the reason, never read as 125.
  assert.match(B.load('wbs;period;bcws;bcwp;acwp\n1;2026-01;12,5;1;1\n').errors[0].msg, /"12,5" is not a number/);
  assert.deepEqual(B.load('PK\u0003\u0004\u0014\u0000\u0006\u0000').errors, [{msg: 'This is an Excel workbook, not text.', fix: 'Save the sheet as CSV, or copy the cells and paste them.'}]);
});

test('a row with more cells than the header is an error; short rows and empty extra cells are fine', () => {
  const r = B.load('wbs,name,period,bcws,bcwp,acwp\n1.1,Assembly, integration,2026-01,100,80,90\n1.2,Build,2026-01,5,5,5\n');
  assert.equal(r.raw, null);
  assert.deepEqual(r.errors, [{row: 2, msg: 'Row has a value beyond the last named column.', fix: 'An unquoted comma inside a name shifts every column after it: put the name in quotes or remove the comma. If the value belongs to a column, give that column a header.'}]);
  const t = model('wbs,period,bcws,bcwp,acwp\n1,2026-01,10,10\n1,2026-02,10,10,10,,,\n').total.m;
  assert.deepEqual([t.cum.bcws, t.cum.bcwp, t.cum.acwp], [20, 20, 10]);   // the short first row has no ACWP
});

test('the CSV formula guard also covers a leading tab or carriage return', () => {
  assert.equal(B.csvCell('\t=SUM(A1)'), "'\t=SUM(A1)");
  assert.equal(B.csvCell('\r=SUM(A1)'), '"\'\r=SUM(A1)"');   // quoted as well, because the cell holds a line break
});

test('level of effort spellings and the technique on every element line are checked', () => {
  // Budget by work package: 1 is 300, 2 is 200, 3 is 300 labor + 150 material, 4 is 30 labor + 20 material. Total 1,000, of which level of effort is 500.
  const M = model(csv([
    ['wbs', 'element', 'evt', 'period', 'bcws', 'bcwp', 'acwp'],
    ['1', 'Labor', 'Level-of-Effort', '2026-01', 300, 300, 300],
    ['2', 'Labor', 'Level_of_Effort', '2026-01', 200, 200, 200],
    ['3', 'Labor', 'Percent complete', '2026-01', 100, 100, 100], ['3', 'Labor', 'Percent complete', '2026-02', 100, 100, 100], ['3', 'Labor', 'Percent complete', '2026-03', 100, 100, 100],
    ['3', 'Material', '0/100', '2026-01', 50, 0, 0], ['3', 'Material', '0/100', '2026-02', 50, 0, 0], ['3', 'Material', '0/100', '2026-03', 50, 0, 0],
    ['4', 'Labor', 'Milestone', '2026-01', 10, 10, 10], ['4', 'Labor', 'Milestone', '2026-02', 10, 10, 10], ['4', 'Labor', 'Milestone', '2026-03', 10, 10, 10],
    ['4', 'Material', '50/50', '2026-01', 10, 5, 5], ['4', 'Material', '50/50', '2026-02', 5, 0, 0], ['4', 'Material', '50/50', '2026-03', 5, 5, 5],
  ]), {mode: 'period'});
  assert.equal(M.total.m.bac, 1000);
  assert.match(check(M, 'loe-share').items[0].detail, /^50% of the budget/);   // 500 / 1000
  // The 0/100 and 50/50 lines are the second element line of their work package, and each is planned in three periods.
  assert.deepEqual(check(M, 'evt-0-100').items.map(i => [i.id, i.detail]), [['3', '0/100 planned across 3 periods']]);
  assert.deepEqual(check(M, 'evt-50-50').items.map(i => [i.id, i.detail]), [['4', '50/50 planned across 3 periods']]);
});

test('one period with a bac column is a snapshot, whether the columns are cumulative or plain', () => {
  // One status month, a budget of 200, 100 planned, 80 earned, 90 spent. As a snapshot the work is 80 ÷ 200 = 40% complete.
  // Read as time-phased, BAC would be the 100 of BCWS in the file and the work would look 80% complete.
  for (const head of ['wbs,period,Cum BCWS,Cum BCWP,Cum ACWP,bac', 'wbs,period,bcws,bcwp,acwp,bac']) {
    const r = ok(head + '\n1,2026-03,100,80,90,200\n');
    assert.equal(r.raw.shape, 'B', head);
    assert.deepEqual(r.warnings, ['The file has one period and a bac column, so it was read as a snapshot: BCWS, BCWP and ACWP were read as cumulative to date.'], head);
    const t = B.analyze(r.raw).total.m;
    assert.deepEqual([t.bac, t.cum.bcws, t.cum.bcwp, t.cum.acwp], [200, 100, 80, 90], head);
    near(t.complete, 0.4, 1e-12, head); near(t.scheduled, 0.5, 1e-12, head); near(t.spent, 0.45, 1e-12, head);   // 80, 100 and 90 over 200
  }
  // Two periods, or no bac column, is still a time-phased file.
  assert.equal(ok('wbs,period,bcws,bcwp,acwp,bac\n1,2026-02,50,40,45,200\n1,2026-03,50,40,45,200\n').raw.shape, 'A');
  assert.equal(ok('wbs,period,bcws,bcwp,acwp\n1,2026-03,100,80,90\n').raw.shape, 'A');
  // A bac column with nothing in it is not in use: the file stays time-phased and BAC is the BCWS in the file, 500 + 800.
  const empty = ok('wbs,name,period,bcws,bcwp,acwp,bac\n1.1,Design,2026-03,500,470,500,\n1.2,Build,2026-03,800,650,710,\n');
  assert.equal(empty.raw.shape, 'A'); assert.equal(B.analyze(empty.raw).total.m.bac, 1300);
  // One work package states 1000 and the other states nothing: a snapshot. The silent one takes its BCWS to date, 800, and the page says so.
  const part = ok('wbs,name,period,bcws,bcwp,acwp,bac\n1.1,Design,2026-03,500,470,500,1000\n1.2,Build,2026-03,800,650,710,\n');
  assert.equal(part.raw.shape, 'B'); assert.equal(B.analyze(part.raw).total.m.bac, 1800);
  assert.ok(part.warnings.includes('1 work package has no bac (1.2), so BCWS to date was used as the budget. Fill in the bac column: BAC is understated otherwise.'));
  // An accounting zero ("$ -") on a row with no planned work is a budget of zero, with nothing to warn about: BAC 500, 90 ÷ 500 = 18% complete.
  const zero = ok('wbs\tname\tperiod\tbcws\tbcwp\tacwp\tbac\n1.1\tA\t2026-03\t100\t90\t95\t500\n1.2\tB\t2026-03\t0\t0\t10\t" $ -  "\n');
  assert.equal(zero.raw.shape, 'B'); assert.ok(!zero.warnings.some(w => w.includes('no bac')));
  const z = B.analyze(zero.raw).total.m; assert.equal(z.bac, 500); near(z.complete, 0.18, 1e-12);
  // The work package budget on one element row and blank on the other: 500 + 300, the blank rows add nothing and nothing is warned.
  const one = ok('wbs,name,element,period,bcws,bcwp,acwp,bac\n1.1,A,Labor,2026-03,100,90,95,500\n1.1,A,Material,2026-03,100,90,95,\n1.2,B,Labor,2026-03,50,40,45,300\n1.2,B,Material,2026-03,50,40,45,\n');
  assert.equal(one.raw.shape, 'B'); assert.equal(B.analyze(one.raw).total.m.bac, 800);
  assert.ok(!one.warnings.some(w => w.includes('no bac') || w.includes('same bac')));
  // The same holds with no period column at all.
  const plain = ok('wbs,bcws,bcwp,acwp,bac\n1,100,90,95,500\n2,800,650,710,\n');
  assert.equal(B.analyze(plain.raw).total.m.bac, 1300); assert.ok(plain.warnings.some(w => w.startsWith('1 work package has no bac (2)')));
});

test('a snapshot with the same bac on every element row of a work package says so', () => {
  // 1.1 carries 1,000 on its Labor and Material rows, 1.2 carries 2,000 on both. Read row by row BAC is 2 x 1,000 + 2 x 2,000 = 6,000.
  // If those are work package budgets repeated, the true BAC is 3,000, so the page names the work packages and the fix.
  // 1.2 Labor's ACWP is 437, not 420: at 420 every figure of it is the sum of the two lines above it, which the page leaves out as a subtotal.
  const rows = '1.1,Labor,2026-03,300,250,260,1000\n1.1,Material,2026-03,200,150,160,1000\n1.2,Labor,2026-03,500,400,437,2000\n1.2,Material,2026-03,300,250,240,2000\n';
  const r = ok('wbs,element,period,bcws,bcwp,acwp,bac\n' + rows);
  assert.equal(r.raw.shape, 'B');
  assert.equal(r.warnings[1], "2 work packages carry the same bac on every element row (1.1, 1.2). Each row's bac was read as that row's own budget. If it is the work package budget repeated, keep it on one row only: BAC is overstated otherwise.");
  assert.equal(B.analyze(r.raw).total.m.bac, 6000);
  // The same holds with no period column. Different budgets on the element rows raise nothing.
  assert.match(ok('wbs,element,bcws,bcwp,acwp,bac\n1.1,Labor,300,250,260,1000\n1.1,Material,200,150,160,1000\n').warnings.join(' '), /^.*1 work package carries the same bac on every element row \(1\.1\)/);
  assert.ok(!ok('wbs,element,bcws,bcwp,acwp,bac\n1.1,Labor,300,250,260,600\n1.1,Material,200,150,160,400\n').warnings.some(w => /same bac/.test(w)));
});

test('a bac column well above the BCWS in a time-phased file is called out', () => {
  // Each file has BCWS after the status period (February), so the budget-from-bac rule is off and BAC stays the BCWS in the file.
  // bac column 1,000 + 500 = 1,500. BCWS in the file 100 + 200 + 50 + 50 (March) = 400.
  const M = model('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,95,1000\n1,2026-02,200,150,160,1000\n2,2026-01,50,50,40,500\n1,2026-03,50,,,1000\n');
  assert.deepEqual(M.warnings, ['The bac column totals $1,500 but the BCWS in the file totals $400. BAC is taken from BCWS, so the at-completion figures assume the file holds the whole baseline. If your export stops at the status period, add the future BCWS or use the snapshot layout.']);
  assert.equal(M.total.m.bac, 400);   // BAC is still the BCWS in the file
  // Cumulative columns: the BCWS in the file is the last cumulative value, 350.
  assert.match(model('wbs,period,Cum BCWS,Cum BCWP,Cum ACWP,bac\n1,2026-01,100,90,95,1000\n1,2026-02,300,240,255,1000\n1,2026-03,350,,,1000\n').warnings[0], /^The bac column totals \$1,000 but the BCWS in the file totals \$350\./);
  // BCWS 400 + 500 + 100 = 1,000. 1,006 is 0.6% above: warned. 1,004 is 0.4%: not. Nor a lower bac, a snapshot, or a file with no bac column.
  const two = bac => model(`wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,400,90,95,${bac}\n1,2026-02,500,90,95,${bac}\n1,2026-03,100,,,${bac}\n`).warnings;
  assert.equal(two(1006).length, 1);
  assert.deepEqual(two(1004), []);
  assert.deepEqual(two(900), []);
  // A work package budget repeated on each of its element lines is counted once: 1,000 against BCWS of 300 + 200 + 300 + 200 = 1,000.
  const repeated = bac => model(`wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,300,90,95,${bac}\n1,Material,2026-01,200,90,95,${bac}\n1,Labor,2026-02,300,90,95,${bac}\n1,Material,2026-02,200,90,95,${bac}\n`);
  assert.equal(check(repeated(1000), 'bac-column').level, 'pass');   // not 1,000 against 600 and again against 400
  assert.deepEqual(check(repeated(900), 'bac-column').items, [{id: '1', name: '', detail: 'BAC column $900, time-phased BCWS $1,000'}]);
  assert.deepEqual(model('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,300,90,95,1000\n1,Material,2026-01,200,90,95,1000\n1,Labor,2026-02,300,90,95,1000\n1,Material,2026-02,200,90,95,1000\n').warnings, []);
  assert.deepEqual(model('wbs,bcws,bcwp,acwp,bac\n1,100,90,95,2000\n').warnings, []);
  assert.deepEqual(model('wbs,period,bcws,bcwp,acwp\n1,2026-01,1000,90,95\n').warnings, []);
});

test('typing a program name updates the headline only; the full redraw waits for the change event', () => {
  const input = html.match(/\$\('#program'\)\.addEventListener\('input', [^\n]*/)[0];
  for (const call of ['hero()', 'detail()', 'reports()', 'render()', 'refresh()']) assert.ok(!input.includes(call), call);
  assert.ok(html.includes("$('#program').addEventListener('change', render);"));
});

test('the same budget on every element line passes the BAC check when either reading ties', () => {
  // Labor and Material each carry their own budget of 200, and each line's BCWS adds up to 200: nothing to flag.
  const own = ok('wbs,name,element,period,bcws,bcwp,acwp,bac\n1.1,A,Labor,2026-01,100,90,95,200\n1.1,A,Labor,2026-02,100,90,95,200\n1.1,A,Material,2026-01,100,90,95,200\n1.1,A,Material,2026-02,100,90,95,200\n');
  const M = B.analyze(own.raw);
  assert.equal(check(M, 'bac-column').level, 'pass'); assert.deepEqual(M.warnings, []);
  // The work package budget of 400 repeated on both lines also ties, as one figure against 400 of BCWS.
  const rep = B.analyze(ok('wbs,name,element,period,bcws,bcwp,acwp,bac\n1.1,A,Labor,2026-01,100,90,95,400\n1.1,A,Labor,2026-02,100,90,95,400\n1.1,A,Material,2026-01,100,90,95,400\n1.1,A,Material,2026-02,100,90,95,400\n').raw);
  assert.equal(check(rep, 'bac-column').level, 'pass'); assert.deepEqual(rep.warnings, []);
  // 300 on both lines ties neither way: one finding for the work package.
  const bad = B.analyze(ok('wbs,name,element,period,bcws,bcwp,acwp,bac\n1.1,A,Labor,2026-01,100,90,95,300\n1.1,A,Labor,2026-02,100,90,95,300\n1.1,A,Material,2026-01,100,90,95,300\n1.1,A,Material,2026-02,100,90,95,300\n').raw);
  assert.equal(check(bad, 'bac-column').items.length, 1);
});

test('a column whose brackets say WBS is the WBS column only when the file has no other', () => {
  assert.equal(B.resolveHeader('WBS ID (Description)'), 'wbs');
  assert.equal(B.resolveHeader('WBS (Name)'), 'name');   // read whole, as "WBS name"
  for (const h of ['Work Package (WBS)', 'Work Package (WBS ID)', 'Title (WBS)']) {
    const r = ok(`${h},Description,Period,BCWS,BCWP,ACWP\n1.1,Design,2026-01,100,90,95\n`);
    assert.deepEqual(r.raw.leaves.map(l => [l.wbs, l.name]), [['1.1', 'Design']], h);
    assert.deepEqual(ok(`${h},Period,BCWS,BCWP,ACWP\n1.1,2026-01,100,90,95\n`).raw.leaves.map(l => l.wbs), ['1.1'], h + ' alone');
  }
  // Beside a real WBS column, a description that mentions WBS in brackets stays the name: the file is not refused for two WBS columns.
  for (const h of ['Description (WBS)', 'Name (WBS Element)', 'Title (WBS)']) {
    const r = ok(`WBS ID,${h},Period,BCWS,BCWP,ACWP,BAC\n1.1,Design,2026-01,100,90,95,500\n`);
    assert.deepEqual(r.raw.leaves.map(l => [l.wbs, l.name]), [['1.1', 'Design']], h);
  }
  // Only a column already read as a name can stand in. Another column is never the id, whatever its brackets say: "Level (WBS)" is the level.
  const lv = ok('Level (WBS),Work Package (WBS ID),Period,BCWS,BCWP,ACWP,EAC\n2,1.1,2026-01,100,90,95,1200\n2,1.1,2026-02,100,90,95,1200\n2,1.2,2026-01,50,40,45,600\n2,1.2,2026-02,50,40,45,600\n');
  assert.deepEqual(lv.raw.leaves.map(l => [l.wbs, l.level]), [['1.1', '2'], ['1.2', '2']]);
  const wt = ok('Actual Cost (wbs),Weight (wbs),Work Package (wbs),Earned Value ($K),Planned Value ($K),Period End\n95,8,WP1,90,100,2026-01\n45,9,WP2,40,50,2026-01\n');
  assert.deepEqual(wt.raw.leaves.map(l => l.wbs), ['WP1', 'WP2']);
  for (const h of ['Cost (WBS)', 'Task (WBS)']) assert.match(B.load(`${h},Work Package,Period,BCWS,BCWP,ACWP\n999,Design,2026-01,100,90,95\n`).errors[0].msg, /No WBS column/, h);
  // Two candidates are two WBS columns: the file is refused, not guessed at.
  assert.match(B.load('Description (WBS),Work Package (WBS),Period,BCWS,BCWP,ACWP\nDesign,1.1,2026-01,100,90,95\n').errors[0].msg, /Two columns both read as WBS/);
});

// ---------------------------------------------------------------------------------------------------------------
// Wide layout: one column per month.
const LONG = 'wbs,name,period,bcws,bcwp,acwp\n1.1,Design,2026-01,100,90,95\n1.1,Design,2026-02,200,210,220\n1.1,Design,2026-03,50,,\n1.2,Build,2026-02,300,240,260\n1.2,Build,2026-03,100,,\n';
const totals = M => { const t = M.total.m; return [t.cum.bcws, t.cum.bcwp, t.cum.acwp, t.cur.bcws, t.cur.bcwp, t.cur.acwp, t.bac]; };
// Status February. Cumulative BCWS 100 + 200 + 300 = 600, BCWP 90 + 210 + 240 = 540, ACWP 95 + 220 + 260 = 575.
// February alone: BCWS 200 + 300 = 500, BCWP 210 + 240 = 450, ACWP 220 + 260 = 480. BAC 100 + 200 + 50 + 300 + 100 = 750.
const WANT = [600, 540, 575, 500, 450, 480, 750];

test('wide: the measure in each month header reads as the long rows it stands for', () => {
  const r = ok('WBS,Name,BCWS Jan-26,BCWP Jan-26,ACWP Jan-26,BCWS Feb-26,BCWP Feb-26,ACWP Feb-26,BCWS Mar-26\n1.1,Design,100,90,95,200,210,220,50\n1.2,Build,,,,300,240,260,100\n');
  assert.equal(r.raw.shape, 'A'); assert.equal(r.raw.count, 2);
  assert.match(r.warnings[0], /^The file has one column per month \(3 months, Jan 2026 to Mar 2026\)/);
  const M = B.analyze(r.raw);
  assert.equal(M.status, '2026-02'); assert.deepEqual(totals(M), WANT);
  assert.deepEqual(totals(M), totals(model(LONG)));
  // The measure may come after the month, and a header may carry a qualifier: Cum BCWS is read as cumulative.
  const c = ok('wbs,2026-01 Cum BCWS,2026-01 Cum BCWP,2026-01 Cum ACWP,2026-02 Cum BCWS,2026-02 Cum BCWP,2026-02 Cum ACWP\n1,100,90,95,300,240,255\n');
  assert.equal(c.raw.forcedCum, true);
  assert.deepEqual(totals(B.analyze(c.raw)), [300, 240, 255, 200, 150, 160, 300]);   // February alone: 300 - 100, 240 - 90, 255 - 95
});

test('wide: a measure column, under any alias and header, reads the same as the long rows', () => {
  // Tab-separated, as pasted from Excel. PV, EV and AC name the measures; the month headers are ISO months.
  const tsv = ['WBS\tName\tType\t2026-01\t2026-02\t2026-03', '1.1\tDesign\tPV\t100\t200\t50', '1.1\tDesign\tEV\t90\t210\t', '1.1\tDesign\tAC\t95\t220\t',
    '1.2\tBuild\tPlanned Value\t\t300\t100', '1.2\tBuild\tEarned Value\t\t240\t', '1.2\tBuild\tActual Cost\t\t260\t'].join('\n') + '\n';
  const r = ok(tsv);
  assert.equal(r.raw.count, 6); assert.equal(r.raw.leaves.length, 2);
  assert.deepEqual(r.warnings.slice(1), []);   // no repeated-row note: the three rows of a work package fill one long row per month
  assert.deepEqual(totals(B.analyze(r.raw)), WANT);
  // A measure column headed Cost Type, which would otherwise be the element column, is still the measure.
  const ct = ok('wbs,Cost Type,Jan 2026,Feb 2026\n1,BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n');
  assert.deepEqual(ct.raw.leaves.map(l => l.element), ['']);
  assert.deepEqual(totals(B.analyze(ct.raw)), [300, 300, 315, 200, 210, 220, 300]);
  // EAC and ETC rows are read month by month: February's EAC 450, or ACWP to date 95 + 220 plus February's ETC 150 = 465.
  const more = m => model(`wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n1,${m}\n`).total.m.eac;
  assert.equal(more('EAC,400,450'), 450); assert.equal(more('ETC,100,150'), 465);
});

test('wide: running totals follow the per-period or cumulative setting', () => {
  // BCWS 100, 300, 600 never falls and rises, over three months: read as cumulative. February: 300 - 100 = 200 of BCWS.
  const r = ok('wbs,measure,Jan-26,Feb-26,Mar-26\n1,BCWS,100,300,600\n1,BCWP,90,280,\n1,ACWP,100,310,\n');
  assert.equal(r.raw.guessCum, true);
  const M = B.analyze(r.raw);
  assert.equal(M.mode, 'cumulative'); assert.deepEqual(totals(M), [300, 280, 310, 200, 190, 210, 600]);
  // Switched to per period, the same cells are each month's own value: BCWS 100 + 300 + 600 = 1,000.
  assert.deepEqual(totals(B.analyze(r.raw, {mode: 'period'})), [400, 370, 410, 300, 280, 310, 1000]);
});

test('wide: totals rows, blank WBS cells and bad numbers are reported against the source rows and month columns', () => {
  const t = ok('wbs,name,measure,Jan-26,Feb-26\n1,A,BCWS,100,200\n1,A,BCWP,90,210\n1,A,ACWP,95,220\nTotal,,BCWS,100,200\n,Grand Total,,1,2\n');
  assert.ok(t.warnings.includes('2 total rows left out (rows 5, 6): totals are computed from the work packages. Rename a row if it is a work package.'), t.warnings.join(' | '));
  assert.equal(t.raw.count, 3);
  const bad = B.load('wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,12,5\n1,ACWP,95,220\n');
  assert.deepEqual(bad.errors.map(e => [e.row, e.col]), [[3, undefined]]);   // "12,5" unquoted is an extra cell
  const nan = B.load('wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,"12,5"\n1,ACWP,95,220\n');
  assert.deepEqual(nan.errors.map(e => [e.row, e.col, e.msg]), [[3, 'Feb-26', '"12,5" is not a number.']]);
  const blank = B.load('wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n,BCWP,90,210\n1,ACWP,95,220\n');
  assert.deepEqual(blank.errors.map(e => [e.row, e.col, e.msg]), [[3, 'wbs', 'The WBS cell is blank.']]);   // once, not once per month
});

test('wide: an ambiguous layout is refused with the row or column and the fix', () => {
  const err = text => { const r = B.load(text); assert.equal(r.raw, null); return r.errors[0]; };
  let e = err('wbs,BCWS Jan-26,Feb-26\n1,100,200\n');
  assert.equal(e.col, 'Feb-26'); assert.match(e.msg, /names a measure and this month column does not/);
  e = err('wbs,name,Jan-26,Feb-26\n1,Design,100,200\n');
  assert.equal(e.row, 1); assert.match(e.msg, /2 month columns, but nothing says which measure/); assert.match(e.fix, /BCWS Jan-26/);
  e = err('wbs,measure,Jan-26,Feb-26\n1,BCWS,1,2\n1,BCWP,1,2\n1,Forecast,1,2\n1,ACWP,1,2\n');
  assert.deepEqual([e.row, e.col, e.msg], [4, 'measure', '"Forecast" is not BCWS, BCWP or ACWP.']);
  e = err('wbs,measure,Jan-26,Feb-26\n1,BWCS,100,200\n1,BCWP,90,210\n');   // one typo in two rows: half the column, still named
  assert.deepEqual([e.row, e.col, e.msg], [2, 'measure', '"BWCS" is not BCWS, BCWP or ACWP.']);
  e = err('wbs,measure,kind,Jan-26,Feb-26\n1,BCWS,PV,1,2\n');
  assert.match(e.msg, /Two columns both hold the measure: "measure" and "kind"/);
  e = err('wbs,measure,BCWS Jan-26,BCWP Jan-26,BCWS Feb-26,BCWP Feb-26\n1,BCWS,1,2,3,4\n');
  assert.equal(e.col, 'measure'); assert.match(e.msg, /month headers name the measure/);
  e = err('wbs,measure,Jan-26,2026-01\n1,BCWS,1,2\n');
  assert.match(e.msg, /Two columns are both Jan 2026: "Jan-26" and "2026-01"/);
  e = err('wbs,measure,Jan-26,Feb-26\n1,BCWS,1,2\n1,BCWP,1,2\n');
  assert.deepEqual([e.msg, e.fix], ['No ACWP found.', 'Add a row for each work package with ACWP in column "measure".']);
  e = err('wbs,measure,Jan-26,Feb-26\n1,BCWS,1,2\n1,,1,2\n1,BCWP,1,2\n1,ACWP,1,2\n');
  assert.deepEqual([e.row, e.col, e.msg], [3, 'measure', 'The measure cell is blank.']);
  // The months must run without a gap: January and March with no February is refused, naming the March column.
  e = err('wbs,measure,Jan-26,Mar-26\n1,BCWS,1,2\n1,BCWP,1,2\n1,ACWP,1,2\n');
  assert.deepEqual([e.col, e.msg], ['Mar-26', 'There is no column for Feb 2026, between Jan 2026 and Mar 2026.']);
  // One month is not enough for a wide file (e11): the fix points to the snapshot layout.
  e = err('wbs,measure,Jan-26\n1,BCWS,100\n1,BCWP,90\n1,ACWP,95\n');
  assert.match(e.msg, /^The month columns cover one month, Jan 2026/); assert.match(e.fix, /at least two months.*snapshot layout/);
  // A column holding EAC and a row holding EAC give it twice (e6): both are named, and no column the file lacks.
  e = err('wbs,eac,measure,Jan-26,Feb-26\n1,500,BCWS,100,200\n1,500,BCWP,90,210\n1,500,ACWP,95,220\n1,500,EAC,480,490\n');
  assert.deepEqual([e.col, e.msg], ['eac', 'Column "eac" and row 5 both give the EAC.']);
});

test('wide: a file is wide only when it cannot load as long or snapshot', () => {
  // A period column, or a BCWS, BCWP or ACWP column, means long or snapshot. Month-like headers there stay unused, as at fd49279.
  const r = ok('wbs,period,bcws,bcwp,acwp,Mar 2026\n1,2026-01,100,90,95,x\n1,2026-02,100,90,95,\n');
  assert.ok(!r.warnings.some(w => /one column per month/.test(w)));
  assert.deepEqual(r.raw.ignored, ['Mar 2026']);
  const l1 = ok('wbs,name,Cum BCWS,Cum BCWP,Cum ACWP,bac,EAC Jan-26,EAC Feb-26\n1.1,Design,500,450,480,1000,1040,1060\n1.2,Build,300,300,310,800,820,815\n');
  assert.equal(l1.raw.shape, 'B'); assert.deepEqual(l1.warnings, ['Columns not used: EAC Jan-26, EAC Feb-26.']);
  const t1 = B.analyze(l1.raw).total.m;
  assert.deepEqual([t1.cum.bcws, t1.cum.bcwp, t1.cum.acwp, t1.bac], [800, 750, 790, 1800]);   // 500 + 300, 450 + 300, 480 + 310; bac 1000 + 800
  const l2 = ok('wbs,period,bcws,bcwp,acwp,Mar 2026,Apr 2026\n1,2026-01,100,90,95,,\n1,2026-02,100,90,95,,\n');
  assert.deepEqual(l2.warnings, ['Columns not used: Mar 2026, Apr 2026.']);
  const l3 = ok('wbs,period,bcws,bcwp,acwp,Dec 31,Jun 30\n1,2026-01,100,90,95,x,y\n1,2026-02,100,90,95,,\n');
  assert.deepEqual(l3.warnings, ['Columns not used: Dec 31, Jun 30.']);
  // A period column beside month columns is long: refused for want of a BCWS column, as it always was.
  assert.match(B.load('wbs,period,measure,Jan-26,Feb-26\n1,2026-01,BCWS,1,2\n').errors[0].msg, /No BCWS column found/);
});

test('wide: per-period and cumulative measures in one file are refused, naming the row or column', () => {
  // Work package 1 per period, work package 2 cumulative (m): read together, one kind would go unread.
  let e = B.load('wbs,measure,Jan-26,Feb-26,Mar-26\n1,BCWS,100,100,100\n1,BCWP,90,90,\n1,ACWP,95,95,\n2,Cum BCWS,500,1000,1500\n2,Cum BCWP,400,900,\n2,Cum ACWP,450,950,\n').errors[0];
  assert.deepEqual([e.row, e.col, e.msg], [5, 'measure', 'Row 5 holds cumulative values and row 2 holds per-period values.']);
  e = B.load('wbs,BCWS Jan-26,BCWS Feb-26,BCWP Jan-26,BCWP Feb-26,Cum ACWP Jan-26,Cum ACWP Feb-26\n1,1,2,1,2,1,3\n').errors[0];
  assert.deepEqual([e.col, e.msg], ['Cum ACWP Jan-26', 'Column "Cum ACWP Jan-26" holds cumulative values and column "BCWS Jan-26" holds per-period values.']);
  // m2: current and cumulative headers for one month. One month is not a wide file.
  assert.match(B.load('wbs,BCWS Feb-26,BCWP Feb-26,ACWP Feb-26,Cum BCWS Feb-26,Cum BCWP Feb-26,Cum ACWP Feb-26\n1,100,90,95,1000,900,950\n').errors[0].msg, /cover one month, Feb 2026/);
  // "Current BCWS" and "BCWS" are both per period: they read together.
  assert.deepEqual(totals(model('wbs,measure,Jan-26,Feb-26\n1,Current BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n')), [300, 300, 315, 200, 210, 220, 300]);
});

test('long: the Cum set settles what plain BCWS, BCWP and ACWP beside it are', () => {
  const N = s => s.warnings.find(w => /cumulative columns|Cum/.test(w));
  // Plain 100, 200, 300 never falls, so fd49279 guessed cumulative. Each is the month's change in Cum (100, 300, 600): per period.
  // Status February: cumulative BCWS 100 + 200 = 300, BCWP 90 + 190 = 280, ACWP 95 + 210 = 305. BAC 100 + 200 + 300 = 600.
  const per = ok('wbs,period,bcws,bcwp,acwp,cum bcws,cum bcwp,cum acwp\n1,2026-01,100,90,95,100,90,95\n1,2026-02,200,190,210,300,280,305\n1,2026-03,300,,,600,,\n');
  assert.deepEqual(per.warnings, ["The cumulative columns agree with BCWS, BCWP and ACWP: each value is that period's change, so they were read as values per period."]);
  assert.equal(per.raw.settled, true);
  let M = B.analyze(per.raw);
  assert.equal(M.mode, 'period'); assert.deepEqual(totals(M), [300, 280, 305, 200, 190, 210, 600]);
  assert.equal(B.analyze(per.raw, {mode: 'cumulative'}).total.m.bac, 300);   // the setting still overrides: read as running totals, BAC is the last BCWS, 300
  // n2: plain equals Cum every month, so it is a copy and reads as cumulative, as fd49279 read it: BAC 300, not 600.
  // Status March: BCWS 300, BCWP 270, ACWP 285; March alone 300 - 200, 270 - 180, 285 - 190.
  const n2 = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-01,100,90,95,100,90,95\n1,2026-02,200,180,190,200,180,190\n1,2026-03,300,270,285,300,270,285\n');
  assert.deepEqual(n2.warnings, ['BCWS, BCWP and ACWP equal the cumulative columns beside them, so they were read as cumulative.']);
  M = B.analyze(n2.raw); assert.equal(M.mode, 'cumulative'); assert.deepEqual(totals(M), [300, 270, 285, 100, 90, 95, 300]);
  // Neither: February BCWS 100 is not the change in Cum BCWS (250 - 100 = 150) and not 250. Read as fd49279 did, per period, with a note.
  const apart = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-01,100,90,95,100,90,95\n1,2026-02,100,90,95,250,180,190\n');
  assert.deepEqual(apart.warnings, ['Row 3, column "bcws": 100 is neither the period\'s change in "Cum BCWS" (150) nor equal to it (250). The cumulative columns were not used, and BCWS, BCWP and ACWP were read by the per-period or cumulative setting.']);
  assert.equal(apart.raw.settled, undefined);
  assert.deepEqual(totals(B.analyze(apart.raw)), [200, 180, 190, 100, 90, 95, 200]);
  // n3: a snapshot whose plain values differ from Cum: they are the current period. n4: equal on every row, a copy: no current figures.
  const n3 = ok('wbs,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP,bac\n1,60000,30000,90000,100000,90000,150000,500000\n');
  assert.deepEqual(n3.warnings, ["BCWS, BCWP and ACWP differ from the cumulative columns beside them, so they were read as the current period's values."]);
  assert.deepEqual(totals(B.analyze(n3.raw)), [100000, 90000, 150000, 60000, 30000, 90000, 500000]);
  const n4 = ok('wbs,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP,bac\n1,100000,90000,150000,100000,90000,150000,500000\n');
  assert.deepEqual(n4.warnings, ['BCWS, BCWP and ACWP equal the cumulative columns beside them on every row, so they are a copy: no current-period figures are shown.']);
  M = B.analyze(n4.raw); assert.equal(M.total.m.cur, null); assert.ok(M.total.trips.every(t => t.basis !== 'current'));
  // m3: one period, plain and Cum sets that differ, no bac. It is a snapshot, and the message says why it needs a bac.
  const m3 = B.load('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-02,100,90,95,1000,900,950\n').errors[0];
  assert.equal(m3.msg, 'No BAC column found.'); assert.match(m3.fix, /so it was read as a snapshot, one month's report\. A snapshot needs a bac column/);
  const s3 = model('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP,bac\n1,2026-02,100,90,95,1000,900,950,5000\n2,2026-02,200,210,220,2000,1900,2100,4000\n');
  assert.deepEqual(totals(s3), [3000, 2800, 3050, 300, 300, 315, 9000]);   // cumulative 1000 + 2000, 900 + 1900, 950 + 2100; current 100 + 200, 90 + 210, 95 + 220
  // A second column for a measure already read is named in a note.
  assert.ok(ok('wbs,period,bcws,current bcws,bcwp,acwp\n1,2026-01,100,100,90,95\n1,2026-02,100,100,90,95\n').warnings.includes('Not used: current bcws. The file has other columns for the same measure, and those were read.'));
});

test('long: Cum hours are cumulative whatever the dollars are, and are never added up as they stand', () => {
  // h2: per-period dollars, Cum hours 1, 2, 3. Each month adds one hour: 3 earned and 3 actual hours at March, not 1 + 2 + 3 = 6.
  const h2 = model('wbs,period,bcws,bcwp,acwp,Cum BCWP hours,Cum ACWP hours\n1,2026-01,100,90,95,1,1\n1,2026-02,100,90,95,2,2\n1,2026-03,100,90,95,3,3\n');
  assert.equal(h2.mode, 'period'); assert.deepEqual([h2.total.m.labor.earnedHours, h2.total.m.labor.actualHours], [3, 3]);
  // Plain hours 1, 2, 3 beside Cum hours 1, 3, 6 agree as per period: the Cum hours are read, 6 at March.
  const r = ok('wbs,period,bcws,bcwp,acwp,bcwp hours,acwp hours,cum bcwp hours,cum acwp hours\n1,2026-01,100,90,95,1,1,1,1\n1,2026-02,100,90,95,2,2,3,3\n1,2026-03,100,90,95,3,3,6,6\n');
  assert.deepEqual(r.warnings, ["The cumulative columns agree with BCWP hours and ACWP hours: each value is that period's change, so they were read as values per period."]);
  assert.deepEqual(r.raw.cumHours, ['hp', 'ha']); assert.equal(B.analyze(r.raw).total.m.labor.earnedHours, 6);
  // Wide (m4): per-period dollars with Cum hours rows. February earned hours 30 and actual 31, read as running totals.
  const m4 = model('wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n1,BCWS hours,10,20\n1,Cum BCWP hours,9,30\n1,Cum ACWP hours,9,31\n');
  assert.deepEqual([m4.total.m.labor.earnedHours, m4.total.m.labor.actualHours], [30, 31]);
  // Per-period and cumulative rows of the same hours measure are still refused.
  assert.match(B.load('wbs,measure,Jan-26,Feb-26\n1,BCWS,1,2\n1,BCWP,1,2\n1,ACWP,1,2\n1,BCWP hours,1,2\n1,Cum BCWP hours,1,3\n').errors[0].msg, /^Row 6 holds cumulative values and row 5 holds per-period values\.$/);
});

// Sum rows: rollups by id (A), totals by name (B), totals by figures (C), never silent (D).
const KEEP = ' If one of these is a work package of its own, change what matched it, as its reason says (its id, a total word in its name, its level, or its place next to the lines it equals), and paste again.';
const LEFT = r => r.warnings.filter(w => /left out as sums|Kept as work packages|total rows? left out/.test(w));
const kids = '1.1,A,2026-01,100,90,95\n1.2,B,2026-01,200,150,160\n';   // BCWS 300, BCWP 240, ACWP 255 between them

test('A: a parent id is a rollup when its figures tie to the rows under it, period by period', () => {
  // A1/A3: "1." is "1"; 1 holds 300, 240, 255, the sum of 1.1 and 1.2. Left out: BAC 300, not 600.
  let r = ok('wbs,name,period,bcws,bcwp,acwp\n1.,Air vehicle,2026-01,300,240,255\n' + kids.replace(/^1\.(\d),/gm, '1.$1.,'));
  assert.deepEqual(LEFT(r), ['1 line left out as sums of other rows, which the page adds up itself: row 2 (WBS 1. Air vehicle, a rollup of the rows under it).' + KEEP]);
  assert.equal(B.analyze(r.raw).total.m.bac, 300);
  // A2: a blank or zero parent is a heading, left out with the note, never refused. BAC 300 as before, 2 lines.
  for (const f of [',,', '0,0,0']) {
    r = ok(`wbs,name,period,bcws,bcwp,acwp\n1,Air vehicle,2026-01,${f === ',,' ? ',,' : f}\n` + kids);
    assert.match(LEFT(r)[0], /row 2 \(WBS 1 Air vehicle, a heading with no figures\)/); assert.equal(B.analyze(r.raw).total.m.bac, 300);
  }
  // Snapshot: bac 600 = 200 + 400 is compared too; a blank parent bac is not a figure, so it is not compared. BAC 600 either way.
  for (const bac of ['600', '']) assert.equal(model(`wbs,name,bcws,bcwp,acwp,bac\n1,AV,300,240,255,${bac}\n1.1,A,100,90,95,200\n1.2,B,200,150,160,400\n`).total.m.bac, 600);
  // Three levels: 1 = 1.1.1 + 1.1.2 + 1.2 (600) and 1.1 = 1.1.1 + 1.1.2 (300). BAC 600, not 1,500.
  r = ok('wbs,name,period,bcws,bcwp,acwp\n1,AV,2026-01,600,480,510\n1.1,Frame,2026-01,300,240,255\n1.1.1,A,2026-01,100,90,95\n1.1.2,B,2026-01,200,150,160\n1.2,Wing,2026-01,300,240,255\n');
  assert.match(LEFT(r)[0], /^2 lines left out .*row 2 \(WBS 1 AV, a rollup .*row 3 \(WBS 1.1 Frame, a rollup/);
  assert.equal(B.analyze(r.raw).total.m.bac, 600);
  // Within tolerance, never quietly: 300,050 against 300,000 is 0.017%, left out, and the note gives the $50.
  r = ok('wbs,name,period,bcws,bcwp,acwp\n1,AV,2026-01,300050,240000,255000\n1.1,A,2026-01,100000,90000,95000\n1.2,B,2026-01,200000,150000,160000\n');
  assert.match(LEFT(r)[0], /Not every sum is exact: the largest difference is \$50, on row 2 \(BCWS in Jan 2026\)\. If one of these/);
  // Wide: the parent's rows are unpivoted and judged the same way; a blank heading row with no measure loads. BAC 300.
  for (const p of ['1,AV,BCWS,150,150\n1,AV,BCWP,120,120\n1,AV,ACWP,130,125\n', '1,AV,,,\n'])
    assert.equal(model('wbs,name,measure,Jan-26,Feb-26\n' + p + '1.1,A,BCWS,50,50\n1.1,A,BCWP,45,45\n1.1,A,ACWP,48,47\n1.2,B,BCWS,100,100\n1.2,B,BCWP,75,75\n1.2,B,ACWP,82,78\n').total.m.bac, 300);
  // Element lines under one id are not rollups of each other, and a control account column makes no rollup. BAC 600.
  assert.equal(model('wbs,ca,element,period,bcws,bcwp,acwp\n1.1,1,Labor,2026-01,100,90,95\n1.1,1,Material,2026-01,200,150,160\n1.2,1,Labor,2026-01,300,240,255\n').total.m.bac, 600);
});

test('A4: a dotted parent that does not tie stops the load with its figure, the sum and the difference', () => {
  // 1 holds 350: the 300 of its children and 50 of its own. Above the sum on every figure, so the fix keeps the difference as a row.
  const e = B.load('wbs,name,period,bcws,bcwp,acwp\n1,AV,2026-01,350,280,300\n' + kids).errors;
  assert.deepEqual(e, [{row: 2, col: 'wbs', msg: 'WBS 1 has rows under it (1.1, 1.2), but its BCWS in Jan 2026 is $350 and the rows under it add up to $300: $50 more.',
    fix: 'Add a row under it for the difference, with an id not used yet (for example 1.0), and leave WBS 1 as it is. Or delete WBS 1 and put the difference on a row of its own, with such an id.'}]);
  assert.equal(model('wbs,name,period,bcws,bcwp,acwp\n1.0,AV own,2026-01,50,40,45\n' + kids).total.m.bac, 350);
  // Ties over the months but not in each month: January 300 against 100 + 0. Refused, naming January.
  assert.match(B.load('wbs,period,bcws,bcwp,acwp\n1,2026-01,300,240,255\n1,2026-02,0,0,0\n1.1,2026-01,100,90,95\n1.1,2026-02,0,0,0\n1.2,2026-01,0,0,0\n1.2,2026-02,200,150,160\n').errors[0].msg, /its BCWS in Jan 2026 is \$300 and the rows under it add up to \$100: \$200 more\.$/);
  // Filtered to one child: 300 against 1.1 alone, 100.
  assert.match(B.load('wbs,period,bcws,bcwp,acwp\n1,2026-01,300,240,255\n1.1,2026-01,100,90,95\n').errors[0].msg, /^WBS 1 has rows under it \(1\.1\)/);
});

test('A5: a loose parent ties and is left out, or stays an ordinary row', () => {
  // 1 over 1-1, 1_2 or 1/2, and 1.0 over 1.1 and 1.2: 300 ties, BAC 300.
  for (const [p, a, b] of [['1', '1-1', '1-2'], ['1', '1_1', '1_2'], ['1', '1/1', '1/2'], ['1.0', '1.1', '1.2']]) {
    const r = ok(`wbs,name,period,bcws,bcwp,acwp\n${p},AV,2026-01,300,240,255\n${a},A,2026-01,100,90,95\n${b},B,2026-01,200,150,160\n`);
    assert.match(LEFT(r)[0], /a rollup of the rows under it/, p + a); assert.equal(B.analyze(r.raw).total.m.bac, 300, p + a);
  }
  // 1.0 with 50 of its own does not tie: an ordinary row, no refusal, no note. BAC 50 + 300 = 350.
  const r = ok('wbs,name,period,bcws,bcwp,acwp\n1.0,Integration,2026-01,50,40,45\n' + kids);
  assert.deepEqual(LEFT(r), []); assert.equal(B.analyze(r.raw).total.m.bac, 350);
});

test('B: a row named as a total is left out when it ties to a set it may sum, and named when kept', () => {
  // B2: Program total, Program totals, Program subtotal, CA 3 sub-total: 300 = 100 + 200. BAC 300.
  for (const n of ['Program total', 'Program totals', 'Program subtotal', 'CA 3 sub-total']) {
    const r = ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + `9,${n},2026-01,300,240,255\n`);
    assert.match(LEFT(r)[0], new RegExp(`row 4 \\(WBS 9 ${n}, the sum of`), n); assert.equal(B.analyze(r.raw).total.m.bac, 300, n);
  }
  // B3: Total général and Total program cost tie to two rows: left out. Total station survey equal to one row only: kept and named. BAC 200.
  for (const n of ['Total général', 'Total program cost']) assert.equal(model('wbs,name,period,bcws,bcwp,acwp\n' + kids + `9,${n},2026-01,300,240,255\n`).total.m.bac, 300, n);
  let r = ok('wbs,name,period,bcws,bcwp,acwp\n1,Survey,2026-01,100,90,95\n2,Total station survey,2026-01,100,90,95\n');
  assert.deepEqual(LEFT(r), ['Kept as work packages although the name holds a total word: row 3 (WBS 2 Total station survey).']);
  assert.equal(B.analyze(r.raw).total.m.bac, 200);
  // B2 that misses: kept and named. 350 is not 300: BAC 650.
  r = ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + '9,Program total,2026-01,350,280,300\n');
  assert.deepEqual(LEFT(r), ['Kept as work packages although the name holds a total word: row 4 (WBS 9 Program total).']);
  // B4: two totals in a row both sum 1.1 and 1.2 (the rows above them), BAC 300, not 900.
  r = ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + '9,Program total,2026-01,300,240,255\n10,Contract total,2026-01,300,240,255\n');
  assert.equal(B.analyze(r.raw).total.m.bac, 300); assert.match(LEFT(r)[0], /^2 lines left out/);
  // B4: the rest of its control account (CA1 total = 100 + 200, not 700), and the other element rows of its work package (Total = 100 + 50).
  assert.equal(model('wbs,name,control_account,period,bcws,bcwp,acwp\n1.1,A,CA1,2026-01,100,90,95\n1.2,B,CA1,2026-01,200,150,160\n2.1,C,CA2,2026-01,400,300,320\n9,CA1 total,CA1,2026-01,300,240,255\n').total.m.bac, 700);
  r = ok('wbs,name,element,period,bcws,bcwp,acwp\n1.1,A,Labor,2026-01,100,90,95\n1.1,A,Material,2026-01,50,40,45\n1.1,A,Total,2026-01,150,130,140\n1.2,B,Labor,2026-01,200,150,160\n');
  assert.match(LEFT(r)[0], /row 4 \(WBS 1\.1 A, Total, the sum of its other element rows\)/); assert.equal(B.analyze(r.raw).total.m.bac, 350);
  // Nested: subtotals and a grand total named "Program total" tie at every level. 100 + 200 = 300, 400 + 500 = 900, all 1,200.
  r = ok('wbs,name,period,bcws,bcwp,acwp\n1.1,A,2026-01,100,100,100\n1.2,B,2026-01,200,200,200\n8,CA1 subtotal,2026-01,300,300,300\n2.1,C,2026-01,400,400,400\n2.2,D,2026-01,500,500,500\n9,CA2 subtotal,2026-01,900,900,900\n10,Program total,2026-01,1200,1200,1200\n');
  assert.equal(B.analyze(r.raw).total.m.bac, 1200); assert.match(LEFT(r)[0], /^3 lines left out/);
});

test('B4 cascade: one missed subtotal is still a boundary, so the next subtotals tie', () => {
  // Three control account subtotals, no control account column. The first holds 3,009 against 1,000 + 2,000 = 3,000: 0.3% off, kept and named.
  // The second (3,000 + 4,000) and third (5,000 + 6,000) sum the rows back to the subtotal before them and are left out. BAC 3,009 + 21,000.
  const r = ok('wbs,name,period,bcws,bcwp,acwp\n1.1,A,2026-01,1000,1001,1002\n1.2,B,2026-01,2000,2001,2002\n7,CA1 subtotal,2026-01,3009,3002,3004\n' +
    '2.1,C,2026-01,3000,3001,3002\n2.2,D,2026-01,4000,4001,4002\n8,CA2 subtotal,2026-01,7000,7002,7004\n3.1,E,2026-01,5000,5001,5002\n3.2,F,2026-01,6000,6001,6002\n9,CA3 subtotal,2026-01,11000,11002,11004\n');
  assert.deepEqual(LEFT(r), ['2 lines left out as sums of other rows, which the page adds up itself: row 7 (WBS 8 CA2 subtotal, the sum of the rows above it); row 10 (WBS 9 CA3 subtotal, the sum of the rows above it).' + KEEP,
    'Kept as work packages although the name holds a total word: row 4 (WBS 7 CA1 subtotal).']);
  assert.equal(B.analyze(r.raw).total.m.bac, 24009);
  // Rounded to thousands: each row may be off by half a unit. 2,000 + 3,000 + 4,000 = 9,000 against 10,000 is 1,000 apart, over half a unit
  // a row (1,500) for three rows: a tie, stated. Same figures in whole dollars: 1,000 is over $1 and 0.1%, no tie, kept and named.
  const t = 'wbs,name,period,bcws,bcwp,acwp\n1.1,A,2026-01,2000,2000,2000\n1.2,B,2026-01,3000,3000,3000\n1.3,C,2026-01,4000,4000,4000\n9,Program total,2026-01,10000,9000,9000\n';
  assert.match(LEFT(ok(t))[0], /largest difference is \$1,000/);
  assert.match(LEFT(ok(t.replace(/000/g, '001')))[0], /^Kept as work packages/);
  // The unit stops at 1,000: 700,000 over 400,000 + 200,000 is $100,000 apart, far over $500 a row. Refused, not left out.
  assert.match(B.load('wbs,period,bcws,bcwp,acwp\n1,2026-01,700000,600000,600000\n1.1,2026-01,400000,400000,400000\n1.2,2026-01,200000,200000,200000\n').errors[0].msg, /is \$700,000 and the rows under it add up to \$600,000: \$100,000 more\.$/);
});

test('C: a row equal to the sum of the others under any name is a total on four figures or more', () => {
  // Program over two months: 100 + 200 and 110 + 210 in BCWS, BCWP the same: 4 non-zero figures (ACWP blank). Left out, BAC 620.
  const two = n => `wbs,name,period,bcws,bcwp,acwp\n1.1,A,2026-01,100,100,\n1.1,A,2026-02,110,110,\n1.2,B,2026-01,200,200,\n1.2,B,2026-02,210,210,\n9,${n},2026-01,300,300,\n9,${n},2026-02,320,320,\n`;
  for (const n of ['Program', 'Sum', 'Gesamt', '合計']) { const r = ok(two(n)); assert.match(LEFT(r)[0], /row(s)? 6.*the sum of all other rows/, n); assert.equal(B.analyze(r.raw).total.m.bac, 620, n); }
  // One period: 3 figures, too few. Kept with a note, BAC 600 as before.
  const r = ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + '9,Program,2026-01,300,240,255\n');
  assert.deepEqual(LEFT(r), ['Kept as work packages although each equals the sum of all other rows, on fewer than four figures, too few to be sure it is a total: row 4 (WBS 9 Program).']);
  assert.equal(B.analyze(r.raw).total.m.bac, 600);
  // Inside a longer name only total, totals, subtotal and sub-total are total words: Lump sum travel is summed like any row, no note.
  assert.deepEqual(LEFT(ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + '1.3,Lump sum travel,2026-01,50,40,45\n')), []);
  // No total and nothing odd: no note at all.
  assert.deepEqual(ok('wbs,name,period,bcws,bcwp,acwp\n' + kids + '1.3,C,2026-01,50,40,45\n').warnings, []);
});

test('sum rows: thousands of total rows that miss load in linear time', () => {
  // 3,000 work packages with Labor, Material and a Total element 10 to 14 above their sum, over three months. Each Total is kept and named.
  const r = ['wbs,element,period,bcws,bcwp,acwp'];
  for (let w = 0; w < 3000; w++) for (const p of ['2026-01', '2026-02', '2026-03']) r.push(`1.${w},Labor,${p},${100 + w % 7},10,10`, `1.${w},Material,${p},50,5,5`, `1.${w},Total,${p},${160 + w % 5},15,15`);
  const c0 = process.cpuUsage(), x = ok(r.join('\n')), ms = process.cpuUsage(c0).user / 1000;
  assert.ok(ms < 5000, `took ${ms} ms of CPU`);   // the first build of this rule took 4.2 s here and grew with the square of the totals
  assert.equal(x.raw.leaves.length, 9000);
});

test('E: a wide total column is left out only when it ties to its months', () => {
  // Total 300 = 100 + 100 + 100: left out with its note. Total Budget 1,200 against 300: refused, pointing to bac.
  const f = h => `wbs,name,measure,Jan-26,Feb-26,Mar-26,${h}\n1.1,A,BCWS,100,100,100,${h === 'Total' ? 300 : 1200}\n1.1,A,BCWP,90,90,,\n1.1,A,ACWP,95,95,,\n`;
  assert.deepEqual(ok(f('Total')).warnings.slice(1), ['Total column left out (Total): totals are computed from the months.']);
  assert.deepEqual(B.load(f('Total Budget')).errors, [{row: 2, col: 'Total Budget', msg: 'Column "Total Budget" holds 1200 on row 2, but the months on that row add up to 300.', fix: 'If it is the budget at completion, rename it bac. Otherwise correct it or remove it: totals are computed from the months.'}]);
  // Measure in the headers: Total BCWS sums the BCWS months only, 100 + 200 = 300.
  assert.equal(ok('wbs,BCWS Jan-26,BCWS Feb-26,BCWP Jan-26,BCWP Feb-26,ACWP Jan-26,ACWP Feb-26,Total BCWS\n1,100,200,90,90,95,95,300\n').raw.leaves.length, 1);
});

test('F and G: plain beside Cum in a file that starts mid-program, and whole-dollar rounding', () => {
  // F: July plain 100 against Cum 1,100: Cum holds 1,000 from before the file. August and September each add 100.
  // The Cum columns are read: cumulative BCWS at September 1,300, BCWP 1,170, ACWP 1,235; September alone 100, 90, 95.
  const r = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-07,100,90,95,1100,990,1045\n1,2026-08,100,90,95,1200,1080,1140\n1,2026-09,100,90,95,1300,1170,1235\n');
  assert.deepEqual(r.warnings, ['Each value of BCWS, BCWP and ACWP is that period\'s change in the cumulative columns, except in the first period of one line, where the cumulative columns also hold an amount from before the file: row 2 (BCWS 1,000, BCWP 900, ACWP 950). That amount counts in the cumulative figures only, not in that period\'s own. A typing error in the first month\'s cumulative cell looks the same: if that line starts with its first month in the file, correct the cell.']);
  assert.deepEqual(totals(B.analyze(r.raw)), [1300, 1170, 1235, 100, 90, 95, 1300]);
  // The disagreement note never prints one number twice: a first-period miss says it is not the Cum value.
  const d = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-01,100,90,95,1100,990,1045\n1,2026-02,100,90,95,1500,1080,1140\n').warnings[0];
  assert.match(d, /^Row 2, column "bcws": 100 is not the value in "Cum BCWS" \(1,100\), in the first period of its line\./);
  // G: Cum 10, 21, 31 against plain 10, 10, 10: February's change is 11, a rounding difference of 1 (three whole dollars): per period.
  assert.match(ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-01,10,10,10,10,10,10\n1,2026-02,10,10,10,21,21,21\n1,2026-03,10,10,10,31,31,31\n').warnings[0], /^The cumulative columns agree/);
});

test('wide: only a header made of an outside word over numbers holds amounts outside the months', () => {
  // q repros: text, dates, durations and percents under such words are ordinary columns: carried, listed as not used, never refused.
  for (const [h, v] of [['Previous CAM', 'B. Jones'], ['Prior Period Comments', 'late vendor'], ['Past Due', 'Y'], ['Later Start', '2026-05-01'], ['Inception Date', '2025-10-01'],
    ['Future Use', 'x'], ['Cumulative Notes', 'ok'], ['Remaining Work Description', 'wiring'], ['Remaining Duration', '12'], ['Cum % Complete', '40'], ['Total Float', '5']]) {
    const r = ok(`wbs,${h},measure,Jan-26,Feb-26\n1,${v},BCWS,100,200\n1,${v},BCWP,90,210\n1,${v},ACWP,95,220\n`);
    assert.deepEqual(r.warnings.slice(1), [`Columns not used: ${h}.`], h);
    assert.deepEqual(totals(B.analyze(r.raw)), [300, 300, 315, 200, 210, 220, 300], h);
  }
  // A true Prior column with an amount still refuses; Prior Periods and Cum to Date BCWS are outside words too.
  for (const h of ['Prior', 'Prior Periods', 'Cum to Date BCWS', 'Future Cost']) assert.match(B.load(`wbs,${h},measure,Jan-26,Feb-26\n1,500,BCWS,100,200\n1,,BCWP,90,210\n1,,ACWP,95,220\n`).errors[0].msg, /holds amounts outside the month columns: "500"/, h);
  // A true Total column is still left out with its note, and FY26 Total and Total BCWS read as totals.
  for (const h of ['Total', 'FY26 Total', 'Total BCWS', 'Grand Total']) assert.deepEqual(ok(`wbs,measure,Jan-26,Feb-26,${h}\n1,BCWS,100,200,300\n1,BCWP,90,210,300\n1,ACWP,95,220,315\n`).warnings.slice(1), [`Total column left out (${h}): totals are computed from the months.`], h);
});

test('wide: a column read as a measure beside the months is refused with its own message', () => {
  // n1: Budget reads as BCWS. The file is still wide (it lacks BCWP and ACWP columns), so the message speaks to that column.
  const e = B.load('wbs,Budget,measure,Jan-26,Feb-26,Mar-26\n1,1200,BCWS,100,100,100\n1,1200,BCWP,90,90,\n1,1200,ACWP,95,95,\n').errors;
  assert.deepEqual(e.map(x => [x.col, x.msg, x.fix]), [['Budget', 'Column "Budget" reads as BCWS, but this file has one column per month.', 'If it is the budget at completion, rename it bac. Otherwise remove it: each month is read from its own column.']]);
  assert.equal(model('wbs,bac,measure,Jan-26,Feb-26,Mar-26\n1,1200,BCWS,100,100,100\n1,1200,BCWP,90,90,\n1,1200,ACWP,95,95,\n').total.m.bac, 300);   // renamed bac: BCWS 300 runs to March, after the status month
  assert.match(B.load('wbs,Actual Cost,measure,Jan-26,Feb-26\n1,1,BCWS,1,2\n1,1,BCWP,1,2\n1,1,ACWP,1,2\n').errors[0].fix, /^Remove it, or rename it/);
});

test('wide: Prior, Future and Total columns are refused or left out, never dropped silently', () => {
  // e8: Prior holds 5,000 of BCWS before January. Read without it, cumulative BCWP would be 300 against a true 5,100.
  const e = B.load('wbs,measure,Prior,Jan-26,Feb-26,Future,Total\n1,BCWS,5000,100,200,4700,10000\n1,BCWP,4800,90,210,,5100\n1,ACWP,5200,95,220,,5515\n').errors;
  assert.deepEqual(e.map(x => [x.row, x.col, x.msg]), [[2, 'Prior', 'Column "Prior" holds amounts outside the month columns: "5000".']]);
  assert.match(e[0].fix, /as month columns, or use the snapshot layout/);
  assert.equal(B.load('wbs,measure,Jan-26,Feb-26,To Date\n1,BCWS,100,200,\n1,BCWP,90,210,300\n1,ACWP,95,220,\n').errors[0].row, 3);
  // Blank or zero amounts outside the months, and a total, are left out with a note.
  const r = ok('wbs,measure,Prior,Jan-26,Feb-26,Future,Total\n1,BCWS,0,100,200,,300\n1,BCWP,,90,210,0,300\n1,ACWP,0,95,220,,315\n');
  assert.deepEqual(r.warnings.slice(1), ['Total column left out (Total): totals are computed from the months.', 'Columns with no amounts left out (Prior, Future).']);
  assert.deepEqual(totals(B.analyze(r.raw)), [300, 300, 315, 200, 210, 220, 300]);
});

test('wide: one line per WBS and element, repeated rows counted once, budgets checked on their own rows', () => {
  const W = 'The file has one column per month (2 months, Jan 2026 to Feb 2026), so it was read as one row per work package per month.';
  // e4: a blank CAM on one measure row, and e9: a line-number column, do not split the line or raise a repeated-row note.
  assert.deepEqual(ok('wbs,cam,measure,Jan-26,Feb-26\n1,A. Smith,BCWS,100,200\n1,,BCWP,90,210\n1,A. Smith,ACWP,95,220\n').warnings, [W]);
  const e9 = ok('Line,wbs,measure,Jan-26,Feb-26\n1,1,BCWS,100,200\n2,1,BCWP,90,210\n3,1,ACWP,95,220\n');
  assert.deepEqual(e9.warnings, [W, 'Columns not used: Line.']); assert.equal(e9.raw.leaves.length, 1);
  // e10: one repeated BCWS row is one note, and it is added in: BCWS 100 + 10 + 200 + 20 = 330.
  const e10 = ok('wbs,measure,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n1,BCWS,10,20\n');
  assert.deepEqual(e10.warnings, [W, '1 repeated row for the same work package, element and measure was added together.']);
  assert.equal(B.analyze(e10.raw).total.m.bac, 330);
  // e1, e3: a bad bac is named by its own row. e2: a bac that disagrees with another row of the line refuses the file, naming both.
  for (const first of ['1000', '']) assert.deepEqual(B.load(`wbs,bac,measure,Jan-26,Feb-26\n1,${first},BCWS,100,200\n1,abc,BCWP,90,210\n1,${first},ACWP,95,220\n`).errors.map(x => [x.row, x.col, x.msg]), [[3, 'bac', '"abc" is not a number.']]);
  assert.deepEqual(B.load('wbs,bac,measure,Jan-26,Feb-26\n1,1000,BCWS,100,200\n1,5000,BCWP,90,210\n1,1000,ACWP,95,220\n').errors.map(x => [x.row, x.msg]), [[3, 'BAC 5000 differs from 1000 on row 2 for the same work package line.']]);
  // e12: two bad cells give two errors.
  assert.equal(B.load('wbs,bac,eac,measure,Jan-26,Feb-26,Mar-26,Apr-26\n1,x1,y1,BCWS,100,200,1,1\n1,,,BCWP,90,210,1,1\n1,,,ACWP,95,220,1,1\n').errors.length, 2);
  // e5: the measure column may have a blank header, as the README says.
  assert.deepEqual(totals(model('wbs,,Jan-26,Feb-26\n1,BCWS,100,200\n1,BCWP,90,210\n1,ACWP,95,220\n')), [300, 300, 315, 200, 210, 220, 300]);
});

test('wide: thousands of repeated rows load in linear time', () => {
  const head = 'wbs,measure,' + Array.from({length: 12}, (_, i) => B.periodLabel(B.addMonths('2026-01', i), true).replace(' ', '-')).join(',');
  const row = m => `1,${m},` + Array(12).fill(10).join(',');
  const text = [head, ...Array(4000).fill(row('BCWS')), row('BCWP'), row('ACWP')].join('\n');
  const c0 = process.cpuUsage(), r = ok(text), ms = process.cpuUsage(c0).user / 1000;   // CPU time: a busy machine does not fail it
  assert.ok(ms < 5000, `took ${ms} ms of CPU`);   // the reviewed build took 25 s on this shape
  assert.ok(r.warnings.includes('3999 repeated rows for the same work package, element and measure were added together.'));
  assert.equal(B.analyze(r.raw).total.m.bac, 4000 * 12 * 10);
});

test('wide: hours rows sorted after every dollar row load in linear time', () => {
  // 5,000 work packages, all BCWS rows, then BCWP, ACWP and the two hours measures. The round-2 kind check searched from the top for each row: 27 s.
  const rows = ['wbs,measure,Jan-26,Feb-26'];
  for (const m of ['BCWS', 'BCWP', 'ACWP', 'BCWS hours', 'BCWP hours']) for (let w = 0; w < 5000; w++) rows.push(`1.${w},${m},1,2`);
  const c0 = process.cpuUsage(), r = ok(rows.join('\n')), ms = process.cpuUsage(c0).user / 1000;
  assert.ok(ms < 5000, `took ${ms} ms of CPU`);
  assert.equal(r.raw.leaves.length, 5000);
});

// ---------------------------------------------------------------------------------------------------------------
// Budget from bac: a time-phased file that stops at the status period.
test('bac rule: a file with no BCWS after the status period takes each line budget from its bac', () => {
  // Status February, the last period. BCWS in the file: 1 has 100 + 200 = 300, 2 has 50. bac 1,000 and 500 are above: BAC 1,500.
  const text = 'wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,95,1000\n1,2026-02,200,150,160,1000\n2,2026-01,50,50,40,500\n';
  const M = model(text), t = M.total.m;
  assert.deepEqual(M.warnings, ['There is no BCWS after Feb 2026, the last period with BCWP or ACWP, and the bac column is above the BCWS in the file, so the bac column was used as the budget and no planned finish is shown. That is right if the export stops at the status period. If the baseline does end in Feb 2026, the bac column and the BCWS disagree, and one of them needs correcting. The bac column totals $1,500 and the BCWS in the file $350. BAC is $1,500: the bac column for 2 work packages (1, 2) and the BCWS in the file for the rest.']);
  assert.equal(t.bac, 1500);
  near(t.eac, 295 + 1210 * 295 / 290, 1e-9);   // ACWP 295 + (BAC 1,500 - BCWP 290) / CPI (290 / 295)
  near(t.complete, 290 / 1500, 1e-12);
  // The BAC check does not pass silently: it is a note listing both lines.
  assert.equal(check(M, 'bac-column').level, 'note');
  assert.deepEqual(check(M, 'bac-column').items.map(i => i.detail), ['budget $1,000 taken from the bac column, against $300 of BCWS in the file, which has none after the status period', 'budget $500 taken from the bac column, against $50 of BCWS in the file, which has none after the status period']);
  assert.equal(model(text, {status: '2026-01'}).total.m.bac, 1500);   // stepping back to January does not change the budget
  // The same file in wide form gets the same budget.
  assert.equal(model('wbs,bac,measure,Jan-26,Feb-26\n1,1000,BCWS,100,200\n1,1000,BCWP,90,150\n1,1000,ACWP,95,160\n2,500,BCWS,50,\n2,500,BCWP,50,\n2,500,ACWP,40,\n').total.m.bac, 1500);
});

test('bac rule: no planned or forecast finish when a budget comes from bac', () => {
  // a-truncated: BCWS 100 a month through March, bac 1,200. Earned 80 + 90 + 90 = 260.
  // ES: cumulative BCWS 100, 200, 300; 260 lies between 200 and 300, so ES = 2 + (260 - 200) / 100 = 2.6 months, of 3 elapsed.
  const M = model('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,80,100,1200\n1,2026-02,100,90,110,1200\n1,2026-03,100,90,120,1200\n');
  assert.equal(M.truncated, true); assert.equal(M.total.m.bac, 1200);
  near(M.es.es, 2.6, 1e-9); near(M.es.svt, -0.4, 1e-9); near(M.es.spit, 2.6 / 3, 1e-9);
  assert.equal(M.es.pd, null); assert.equal(M.es.forecast, null);
  // Earned value at or past the last planned month in the file: ES would need months the file does not hold, so none is given.
  assert.equal(B.earnedSchedule([100, 200, 300], 300, 2, true), null);
  assert.equal(B.earnedSchedule([100, 200, 300], 300, 2).pd, 3);   // a full baseline keeps its planned finish
  // The page shows no finish date: the S-curve has no projection and the forecast pane says why.
  assert.match(html, /function finishOf\(M, es\) \{ return M\.truncated \? M\.si :/);
  assert.ok(html.split('The file has no BCWS after the status period and its bac is higher, so the budget came from bac and no planned finish is shown.').length >= 5);
  assert.match(html, /A && !M\.truncated \? `month \$\{M\.si \+ 1\} of/);
});

test('bac rule: a gap of more than 0.5% is needed, and one message carries the whole-file totals', () => {
  const bac = text => model(text).total.m.bac;
  // BCWS 500 + 500 = 1,000 through the status period. bac 1,005 is 0.5% above: not used. 1,006 is above 0.5%: used.
  const f = b => `wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,500,500,500,${b}\n1,2026-02,500,400,400,${b}\n`;
  assert.equal(bac(f(1005)), 1000); assert.equal(bac(f(1006)), 1006);
  // b2: a full plan with one bac $10 high (310 against 300, 3.3%) still takes it, but the BAC check lists it as a note.
  const b2 = model('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,100,110,310\n1,2026-02,100,100,110,310\n1,2026-03,100,95,110,310\n2,2026-01,200,200,190,600\n2,2026-02,200,200,190,600\n2,2026-03,200,200,190,600\n');
  assert.equal(b2.total.m.bac, 910); assert.equal(check(b2, 'bac-column').level, 'note'); assert.deepEqual(check(b2, 'bac-column').items.map(i => i.id), ['1']);
  // d: work package 1 takes 1,000; 2 has a blank bac on Material, so it keeps BCWS 200 + 200 = 400. BAC 1,400.
  // bac column 1,000 + 900 = 1,900; BCWS in the file 200 + 400 = 600.
  const d = model('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,100,90,95,1000\n1,Labor,2026-02,100,90,95,1000\n2,Labor,2026-01,100,90,95,900\n2,Labor,2026-02,100,90,95,900\n2,Material,2026-01,100,90,95,\n2,Material,2026-02,100,90,95,\n');
  assert.equal(d.total.m.bac, 1400);
  assert.deepEqual(d.warnings, ['There is no BCWS after Feb 2026, the last period with BCWP or ACWP, and the bac column is above the BCWS in the file, so the bac column was used as the budget and no planned finish is shown. That is right if the export stops at the status period. If the baseline does end in Feb 2026, the bac column and the BCWS disagree, and one of them needs correcting. The bac column totals $1,900 and the BCWS in the file $600. BAC is $1,400: the bac column for 1 work package (1) and the BCWS in the file for the rest. 1 work package (2) keeps its BCWS because an element line has no bac or every line carries the same bac.']);
  assert.equal(check(d, 'bac-column').level, 'fail');   // 2's Labor bac 900 against 200 of BCWS is still a finding
});

test('bac rule: every other case keeps BAC as the BCWS in the file', () => {
  const bac = text => model(text).total.m.bac;
  // BCWS after the status period (March): 100 + 200 + 50 = 350.
  assert.equal(bac('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,95,1000\n1,2026-02,200,150,160,1000\n1,2026-03,50,,,1000\n'), 350);
  // The same 1,500 on every element line may be the work package budget repeated: BCWS 300 + 200 + 300 + 200 = 1,000, and the old warning stands.
  const rep = model('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,300,90,95,1500\n1,Material,2026-01,200,90,95,1500\n1,Labor,2026-02,300,90,95,1500\n1,Material,2026-02,200,90,95,1500\n');
  assert.equal(rep.total.m.bac, 1000); assert.match(rep.warnings[0], /^The bac column totals \$1,500 but the BCWS in the file totals \$1,000\./);
  // k: the same 1,000 on two of three lines is each line's own budget: 1,000 + 1,000 + 500 = 2,500.
  assert.equal(bac('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,100,90,95,1000\n1,Material,2026-01,100,90,95,1000\n1,ODC,2026-01,50,40,45,500\n1,Labor,2026-02,100,90,95,1000\n'), 2500);
  // One element line has no bac: the work package is left alone. BCWS 100 + 100 + 200 = 400.
  assert.equal(bac('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,100,90,95,900\n1,Material,2026-01,100,90,95,\n1,Labor,2026-02,200,90,95,900\n'), 400);
  // Different budgets on each line are each line's own: Labor 900 (BCWS 300) and Material 400 (BCWS 100). 1,300.
  assert.equal(bac('wbs,element,period,bcws,bcwp,acwp,bac\n1,Labor,2026-01,100,90,95,900\n1,Material,2026-01,100,90,95,400\n1,Labor,2026-02,200,90,95,900\n'), 1300);
  // A bac below the BCWS in the file is not used, and the BAC check fails on it: 2 keeps BCWS 300, 1 takes 1,000.
  const low = model('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,95,1000\n2,2026-01,300,90,95,200\n2,2026-02,,10,10,200\n');
  assert.equal(low.total.m.bac, 1300);
  assert.equal(check(low, 'bac-column').level, 'fail'); assert.deepEqual(check(low, 'bac-column').items.map(i => i.id), ['2', '1']);
  // A zero or negative bac is never a budget (j): BCWS -100 against bac 0 stays -100.
  assert.equal(bac('wbs,period,bcws,bcwp,acwp,bac\n1,2026-01,100,90,95,0\n2,2026-01,-100,0,0,0\n2,2026-02,,0,5,0\n'), 0);
  // No bac column, or a snapshot: unchanged.
  assert.equal(bac('wbs,period,bcws,bcwp,acwp\n1,2026-01,100,90,95\n'), 100);
  assert.equal(bac('wbs,bcws,bcwp,acwp,bac\n1,100,90,95,2000\n'), 2000);
});

// ---------- round 4 ----------
const rows4 = (...ls) => 'wbs,name,period,bcws,bcwp,acwp\n' + ls.join('\n') + '\n';
const AV = ['AV,Air vehicle,2026-01,300,240,255', 'AV,Air vehicle,2026-02,600,480,510'], GS = ['GS,Ground,2026-01,450,340,365', 'GS,Ground,2026-02,900,680,730'];
const AVk = ['1.1,Frame,2026-01,100,90,95', '1.1,Frame,2026-02,200,180,190', '1.2,Wing,2026-01,200,150,160', '1.2,Wing,2026-02,400,300,320'];
const GSk = ['2.1,Radar,2026-01,400,300,320', '2.1,Radar,2026-02,800,600,640', '2.2,Comms,2026-01,50,40,45', '2.2,Comms,2026-02,100,80,90'];

test('round 4, item 1: a sum row with an ordinary name and an unrelated id ties the lines directly above or below it', () => {
  // The four work packages hold BCWS 100 + 200 + 200 + 400 + 400 + 800 + 50 + 100 = 2,250. AV (300 + 600) is 1.1 + 1.2 in each figure,
  // GS (450 + 900) is 2.1 + 2.2. Each sum row has six non-zero figures, so it is left out, and the note names the lines it sums.
  const above = ok(rows4(...AV, ...AVk, ...GS, ...GSk));
  assert.equal(B.analyze(above.raw).total.m.bac, 2250);
  assert.match(LEFT(above)[0], /rows 2 and 3 \(WBS AV Air vehicle, the sum of the 2 lines directly below it \(WBS 1\.1 to 1\.2\)\)/);
  // Below its lines, and a grand total under both: P (750 + 1,500) is the sum of the four lines that remain once AV and GS are out.
  const P = ['P,Program,2026-01,750,580,620', 'P,Program,2026-02,1500,1160,1240'];
  assert.equal(model(rows4(...AVk, ...AV, ...GSk, ...GS, ...P)).total.m.bac, 2250);
  // Nested above: the program row first, each group's row above its lines. Runs below resolve from the bottom, so GS, then AV, then P.
  assert.equal(model(rows4(...P, ...AV, ...AVk, ...GS, ...GSk)).total.m.bac, 2250);
  // Ids in hundreds with no dots (100 over 110 and 120): the same rule.
  const h = t => t.replace(/^AV/gm, '100').replace(/^1\.1/gm, '110').replace(/^1\.2/gm, '120').replace(/^GS/gm, '200').replace(/^2\.1/gm, '210').replace(/^2\.2/gm, '220');
  assert.equal(model(h(rows4(...AV, ...AVk, ...GS, ...GSk))).total.m.bac, 2250);
  // One figure only: X (300, 0, 0) is A + B, but on one non-zero figure it is kept, counted, and named. BAC 100 + 200 + 300 + 50 = 650.
  const weak = ok(rows4('A,A,2026-01,100,0,0', 'B,B,2026-01,200,0,0', 'X,X,2026-01,300,0,0', 'C,C,2026-01,50,40,45'));
  assert.equal(B.analyze(weak.raw).total.m.bac, 650);
  assert.deepEqual(LEFT(weak), ['Kept as work packages although each equals lines next to it, on fewer than four figures, too few to be sure it is a total: row 4 (WBS X X, the sum of the 2 lines directly above it (WBS A to B)).']);
  // A sum only within rounding is not a sum for an ordinary name: 1.2 Labor (500, 400, 430) against 300 + 200, 250 + 150, 260 + 160 = 420.
  assert.deepEqual(LEFT(ok('wbs,element,bcws,bcwp,acwp,bac\n1.1,Labor,300,250,260,1000\n1.1,Material,200,150,160,1000\n1.2,Labor,500,400,430,2000\n1.2,Material,300,250,240,2000\n')), []);
});

test('round 4, item 1: a level column makes the row before deeper rows their parent', () => {
  // A (300) over F (100) and W (200): it ties, on one figure, and is left out. G (500) over R (400) and C (50) does not tie: kept and named.
  // BAC 100 + 200 + 500 + 400 + 50 = 1,250.
  const r = ok('wbs,name,level,period,bcws,bcwp,acwp\nA,Air vehicle,1,2026-01,300,0,0\nF,Frame,2,2026-01,100,0,0\nW,Wing,2,2026-01,200,0,0\nG,Ground,1,2026-01,500,0,0\nR,Radar,2,2026-01,400,0,0\nC,Comms,2,2026-01,50,0,0\n');
  assert.equal(B.analyze(r.raw).total.m.bac, 1250);
  assert.deepEqual(LEFT(r), ['1 line left out as sums of other rows, which the page adds up itself: row 2 (WBS A Air vehicle, the sum of the 2 lines under it by level (WBS F to W)).' + KEEP,
    'Kept as work packages although the level column puts rows under them, as their figures are not the sum of those rows: row 5 (WBS G Ground).']);
  // A level column with no numbers in it is not used, and the note says so.
  assert.deepEqual(ok('wbs,level,period,bcws,bcwp,acwp\n1,high,2026-01,100,90,95\n2,low,2026-01,50,40,45\n').warnings, ['Columns not used: level.']);
});

test('round 4, item 2: each fix the refusal gives loads with the right BAC when followed', () => {
  const head = 'wbs,name,period,bcws,bcwp,acwp\n', fix = t => B.load(t).errors[0].fix;
  // a. 1 at 350, 280, 300 over 300, 240, 255: above on every figure. True BAC 350.
  assert.match(fix(head + '1,AV,2026-01,350,280,300\n' + kids), /^Add a row under it for the difference, with an id not used yet \(for example 1\.0\), and leave WBS 1 as it is\. Or delete WBS 1/);
  assert.equal(model(head + '1,AV,2026-01,350,280,300\n1.0,AV own,2026-01,50,40,45\n' + kids).total.m.bac, 350);   // add 1.0, keep 1
  assert.equal(model(head + '1.0,AV own,2026-01,50,40,45\n' + kids).total.m.bac, 350);                              // delete 1, keep 1.0
  // b. 1 at 50 under 300 (r3 h-own-cost-only): below. As a work package of its own, renamed 1.0: 50 + 300 = 350. As a rollup: deleted or corrected, 300.
  const b = head + '1,Integration,2026-01,50,40,45\n' + kids;
  assert.equal(fix(b), 'If WBS 1 is a work package of its own, give it an id that is not above the others (for example 1.0 in place of 1). If it is a rollup, delete it or correct it.');
  assert.equal(model(b.replace('\n1,', '\n1.0,')).total.m.bac, 350);
  assert.equal(model(head + kids).total.m.bac, 300);
  assert.equal(model(b.replace('1,Integration,2026-01,50,40,45', '1,Integration,2026-01,300,240,255')).total.m.bac, 300);
  // r4 fix-own-plus-moved-to-1.0: 1 at 300 over 1.0 (50), 1.1 and 1.2 (350): below. 1.0 is taken, so the example id is 1.00.
  const c = head + '1,Air vehicle,2026-01,300,240,255\n1.0,AV own cost,2026-01,50,40,45\n' + kids;
  assert.equal(fix(c), 'If WBS 1 is a work package of its own, give it an id that is not above the others (for example 1.00 in place of 1). If it is a rollup, delete it or correct it.');
  assert.equal(model(c.replace('\n1,', '\n1.00,')).total.m.bac, 650);
  assert.equal(model(head + '1.0,AV own cost,2026-01,50,40,45\n' + kids).total.m.bac, 350);
  assert.equal(model(c.replace('1,Air vehicle,2026-01,300,240,255', '1,Air vehicle,2026-01,350,280,300')).total.m.bac, 350);
});

test('round 4, item 3: total rows that miss, with a zero first month on every line, load in linear time', () => {
  // 3,000 work packages over four months, January zero everywhere. Keyed on January, every boundary would match every total.
  const r = ['wbs,element,period,bcws,bcwp,acwp'];
  for (let w = 0; w < 3000; w++) for (const [i, p] of ['2026-01', '2026-02', '2026-03', '2026-04'].entries()) { const on = i > 0;
    r.push(`1.${w},Labor,${p},${on ? 100 + w % 7 : 0},${on ? 10 : 0},${on ? 10 : 0}`, `1.${w},Material,${p},${on ? 50 : 0},${on ? 5 : 0},${on ? 5 : 0}`, `1.${w},Total,${p},${on ? 160 + w % 5 : 0},${on ? 15 : 0},${on ? 15 : 0}`); }
  const c0 = process.cpuUsage(), x = ok(r.join('\n')), ms = process.cpuUsage(c0).user / 1000;
  assert.ok(ms < 5000, `took ${ms} ms of CPU`);
  assert.equal(x.raw.leaves.length, 9000);
});

test('round 4, item 4: an amount from before the file counts in cumulative figures only', () => {
  // Line 1 carries 1,000, 900, 950 from before July; line 2 none. At July: current 100 + 50 = 150, 90 + 40 = 130, 95 + 45 = 140;
  // cumulative 1,100 + 50 = 1,150, 990 + 40 = 1,030, 1,045 + 45 = 1,090. BAC 1,300 + 150 = 1,450.
  const r = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-07,100,90,95,1100,990,1045\n1,2026-08,100,90,95,1200,1080,1140\n1,2026-09,100,90,95,1300,1170,1235\n2,2026-07,50,40,45,50,40,45\n2,2026-08,50,40,45,100,80,90\n2,2026-09,50,40,45,150,120,135\n');
  assert.deepEqual(totals(B.analyze(r.raw, {status: '2026-07'})), [1150, 1030, 1090, 150, 130, 140, 1450]);
  // A line that starts in August with 500, 400, 450 behind it: August's current figures are its own 60, 50, 55 plus line 1's.
  const late = ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-07,100,90,95,100,90,95\n1,2026-08,100,90,95,200,180,190\n3,2026-08,60,50,55,560,450,505\n');
  assert.deepEqual(totals(B.analyze(late.raw, {status: '2026-08'})), [760, 630, 695, 160, 140, 150, 760]);
  // A typing error in the first month's Cum looks the same, and the note says so, naming the row and the amount.
  assert.deepEqual(ok('wbs,period,bcws,bcwp,acwp,Cum BCWS,Cum BCWP,Cum ACWP\n1,2026-07,100,90,95,110,90,95\n1,2026-08,100,90,95,210,180,190\n').warnings,
    ['Each value of BCWS, BCWP and ACWP is that period\'s change in the cumulative columns, except in the first period of one line, where the cumulative columns also hold an amount from before the file: row 2 (BCWS 10). That amount counts in the cumulative figures only, not in that period\'s own. A typing error in the first month\'s cumulative cell looks the same: if that line starts with its first month in the file, correct the cell.']);
});

// ---------- round 5 ----------
test('round 5, item 1: generated files in $M with decimals and in small $K lose no work package', () => {
  // 400 snapshots of 3 to 12 work packages each. In $M with two decimals a floor of 1 is a whole unit, so nearly every row was the sum of
  // two others (6ddec3e: 400 of 400 lost lines). In $K whole numbers, a tie must be exact: 1 off is rounding, not a sum (6ddec3e: 27 of 400).
  let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const mk = (n, div, dp, lo, span) => ['wbs,name,bcws,bcwp,acwp,bac', ...Array.from({length: n}, (_, w) => { const f = x => (Math.round(x / div * 10 ** dp) / 10 ** dp).toFixed(dp), s = lo + rnd() * span, p = s * (0.7 + 0.5 * rnd()), a = p * (0.9 + 0.4 * rnd());
    return `1.${w + 1},WP ${w + 1},${f(s)},${f(p)},${f(a)},${f(s * (1.5 + 2 * rnd()))}`; })].join('\n');
  for (const [g, div, dp, lo, span] of [['$M', 1e6, 2, 20000, 400000], ['$K', 1000, 0, 2000, 10000]])
    for (let f = 0; f < 400; f++) assert.equal(ok(mk(3 + f % 10, div, dp, lo, span)).raw.leaves.length, 3 + f % 10, `${g} file ${f}`);
  // Reviewer's repro: four work packages in $M, BAC 1.10 + 0.60 + 0.95 + 0.40 = 3.05.
  assert.ok(Math.abs(model('wbs,name,bcws,bcwp,acwp,bac\n1.1,Frame,0.42,0.38,0.41,1.10\n1.2,Wing,0.25,0.22,0.24,0.60\n1.3,Radar,0.31,0.27,0.30,0.95\n1.4,Engine,0.18,0.15,0.17,0.40\n').total.m.bac - 3.05) < 1e-9);
});

test('round 5, item 2: an unnamed subtotal that ties only within rounding is kept and named with both figures', () => {
  // AV 64,000 against 23,000 + 40,000 = 63,000: off by one rounding unit on BCWS. Over ids with no dots it is kept, so BAC is
  // 150,000 + 51,000 + 98,000 + 70,000 + 26,000.
  const t = 'wbs,name,bcws,bcwp,acwp,bac\nAV,Air vehicle,64000,55000,60000,150000\nF1,Frame,23000,20000,22000,51000\nF2,Wing,40000,34000,37000,98000\nR1,Radar,30000,25000,27000,70000\nR2,Engine,12000,9000,10000,26000\n';
  const r = ok(t);
  assert.equal(B.analyze(r.raw).total.m.bac, 395000);
  assert.deepEqual(LEFT(r), ['Kept as work packages, though each may be a subtotal: it equals other lines only within rounding. If it is a subtotal, delete it: row 2 (WBS AV Air vehicle: BCWS $64,000 against $63,000, the sum of the 2 lines directly below it (WBS F1 to F2)).']);
  // Over every line of one dotted group (1.1 and 1.2, and no other 1.x) it is a group row rounded from the source: left out. BAC 245,000.
  const g = ok(t.replace('F1,', '1.1,').replace('F2,', '1.2,').replace('R1,', '2.1,').replace('R2,', '2.2,'));
  assert.equal(B.analyze(g.raw).total.m.bac, 245000);
  assert.match(LEFT(g)[0], /^1 line left out as sums .*row 2 \(WBS AV Air vehicle, the sum of the 2 lines directly below it \(WBS 1\.1 to 1\.2\)\)\. Not every sum is exact: the largest difference is \$1,000/);
  // A third 1.x elsewhere in the file: the run is not the whole group, so the row is kept and named.
  const p = ok(t.replace('F1,', '1.1,').replace('F2,', '1.2,') + '1.3,Tail,5000,4000,4000,9000\n');
  assert.equal(B.analyze(p.raw).total.m.bac, 404000);
  assert.match(LEFT(p).join(' '), /may be a subtotal.*WBS AV Air vehicle: BCWS \$64,000 against \$63,000/);
});

test('round 5, item 3: following the refusal round by round ends at the true BAC', () => {
  // WBS 1 (750) holds 20 of its own over 1.1 (330) and 1.2 (400); 1.1 holds 30 of its own over 1.1.1 (100) and 1.1.2 (200). True BAC 750.
  let t = 'wbs,name,period,bcws,bcwp,acwp\n1,AV,2026-01,750,600,640\n1.1,Frame,2026-01,330,260,280\n1.1.1,A,2026-01,100,80,85\n1.1.2,B,2026-01,200,160,170\n1.2,Wing,2026-01,400,320,340\n';
  // Round 1: the deepest parent first. 1.1 is 330, 260, 280 against 300, 240, 255: add 1.1.0 for 30, 20, 25.
  let e = B.load(t).errors[0];
  assert.match(e.msg, /^WBS 1\.1 has rows under it \(1\.1\.1, 1\.1\.2\), but its BCWS in Jan 2026 is \$330 and the rows under it add up to \$300: \$30 more\.$/);
  assert.match(e.fix, /for example 1\.1\.0\), and leave WBS 1\.1 as it is/);
  t += '1.1.0,Frame own,2026-01,30,20,25\n';
  // Round 2: 1.1 now ties and is left out. 1 is 750, 600, 640 against 730, 580, 620: add 1.0 for 20, 20, 20. BCWS and BCWP are within
  // rounding (figures in tens, four rows: 20), so the message names ACWP, in fives: 640 against 85 + 170 + 340 + 25 = 620.
  e = B.load(t).errors[0];
  assert.match(e.msg, /^WBS 1 has rows under it .*its ACWP in Jan 2026 is \$640 and the rows under it add up to \$620: \$20 more\.$/);
  assert.match(e.fix, /for example 1\.0\), and leave WBS 1 as it is/);
  t += '1.0,AV own,2026-01,20,20,20\n';
  // Round 3: loads. 20 + 30 + 100 + 200 + 400 = 750.
  assert.equal(model(t).total.m.bac, 750);
});

test('round 5, items 4 and 5: dotted siblings are never a run, and a level parent of one line must equal it exactly', () => {
  // 1.4 (40,000, 40,000, 37,000, 80,000) is 1.2 + 1.3 on every figure, but they are side by side under 1. BAC 40 + 20 + 60 + 80 thousand.
  assert.equal(model('wbs,name,bcws,bcwp,acwp,bac\n1.1,PM support,20000,20000,21000,40000\n1.2,QA support,10000,10000,9000,20000\n1.3,CM support,30000,30000,28000,60000\n1.4,Safety support,40000,40000,37000,80000\n').total.m.bac, 200000);
  // Three siblings, 1.3 = 1.1 + 1.2 on every figure: nor is it the sum of all other rows. BAC 60 + 30 + 90 thousand.
  assert.equal(model('wbs,name,bcws,bcwp,acwp,bac\n1.1,WP,20000,20000,20000,60000\n1.2,WP,20000,20000,20000,30000\n1.3,WP,40000,40000,40000,90000\n').total.m.bac, 180000);
  // A level parent over one line equal to it is left out, worded for one line. BAC 40,000 + 100,000.
  const dup = ok('wbs,name,level,bcws,bcwp,acwp,bac\n1.1,QA support,1,20000,20000,21000,40000\n1.2,CM support,2,20000,20000,21000,40000\n1.3,Radar,1,50000,40000,45000,100000\n');
  assert.equal(B.analyze(dup.raw).total.m.bac, 140000);
  assert.match(LEFT(dup)[0], /row 2 \(WBS 1\.1 QA support, equal to the line under it by level \(WBS 1\.2\)\)/);
  // 400 off over one line is within rounding, not equal: kept and named. BAC 40,000 + 39,600 + 100,000.
  const near1 = ok('wbs,name,level,bcws,bcwp,acwp,bac\n1.1,QA support,1,20000,20000,21000,40000\n1.2,CM support,2,19600,19600,20600,39600\n1.3,Radar,1,50000,40000,45000,100000\n');
  assert.equal(B.analyze(near1.raw).total.m.bac, 179600);
  assert.match(LEFT(near1)[0], /^Kept as work packages although the level column puts rows under them/);
});

test('round 6: the rounding unit follows the decimals the figures use, and a sum row carries its own rounding', () => {
  // $K with one decimal: a step of 0.1, not a cent. Reviewer's repros; true BAC 51.3 + 99.0 + 70.1 + 26.2 = 246.6.
  const k1 = '1.1,Frame,23.4,20.1,22.0,51.3\n1.2,Wing,40.6,35.1,38.1,99.0\n', k2 = '2.1,Radar,30.2,25.4,27.3,70.1\n2.2,Engine,12.5,9.6,10.4,26.2\n', H = 'wbs,name,bcws,bcwp,acwp,bac\n';
  const roll = ok(`${H}1,Air vehicle,64.1,55.3,60.2,150.4\n${k1}2,Ground,42.7,35.0,37.7,96.3\n${k2}`);
  assert.ok(Math.abs(B.analyze(roll.raw).total.m.bac - 246.6) < 1e-9);
  assert.match(LEFT(roll)[0], /^2 lines left out as sums .* largest difference is \$0\.1, on row 2 \(ACWP\)\. If one of these is a work package of its own/);
  const named = model(`${H}${k1}S1,Air vehicle subtotal,64.1,55.3,60.2,150.4\n${k2}S2,Ground subtotal,42.7,35.0,37.7,96.3\nT,Program total,106.8,90.3,97.9,246.7\n`);
  assert.ok(Math.abs(named.total.m.bac - 246.6) < 1e-9);
  // An unnamed group row 0.1 off over every line of one dotted group is a group row rounded from the source: left out.
  const sub = ok(`${H}AV,Air vehicle,64.1,55.3,60.2,150.4\n${k1}${k2}`);
  assert.ok(Math.abs(B.analyze(sub.raw).total.m.bac - 246.6) < 1e-9);
  assert.match(LEFT(sub)[0], /^1 line left out as sums .*WBS AV Air vehicle, the sum of the 2 lines directly below it/);
  // Over lines that are not one whole dotted group (ids with no dots) it is kept and named, never doubled with no note.
  const flat = ok(`${H}AV,Air vehicle,64.1,55.3,60.2,150.4\n${k1}${k2}`.replace(/\n1\.1,/, '\nF1,').replace(/\n1\.2,/, '\nF2,'));
  assert.match(LEFT(flat)[0], /WBS AV Air vehicle: bac \$150\.4 against \$150\.3, the sum of the 2 lines directly below it/);
  // $M with two decimals: 0.29 against 0.10 + 0.20 is within half a unit times (2 lines + 1), and binary noise (0.1 + 0.2) does not refuse it.
  const m2 = ok('wbs,name,bcws,bcwp,acwp,bac\n1,Air vehicle,0.29,0.19,0.21,0.59\n1.1,Frame,0.10,0.07,0.08,0.20\n1.2,Wing,0.20,0.13,0.14,0.40\n2.1,Radar,0.15,0.11,0.12,0.30\n');
  assert.ok(Math.abs(B.analyze(m2.raw).total.m.bac - 0.9) < 1e-9);
  assert.match(LEFT(m2)[0], /largest difference is \$0\.01, on row 2/);
  // A group row equal within rounding on one figure only is still named.
  const one = ok('wbs,name,bcws,bcwp,acwp,bac\nG3,Support,0.00,0.00,0.00,0.28\n3.1,WP 3-1,0.00,0.00,0.00,0.01\n3.2,WP 3-2,0.00,0.00,0.00,0.01\n3.3,WP 3-3,0.00,0.00,0.00,0.27\n');
  assert.match(LEFT(one).join(' '), /WBS G3 Support: bac \$0\.28 against \$0\.29/);
});

test('round 6: a line alone in its months is not the sum of its group row', () => {
  // G1 states Jan to Apr; 1.1 runs Jan and Feb, 1.2 Mar and Apr. True BAC 130 + 120 + 190 + 180 + 55 + 50 + 40 + 35 = 800.
  const r = ok('wbs,name,period,bcws,bcwp,acwp\nG1,Air vehicle,2026-01,130,125,140\nG1,Air vehicle,2026-02,120,110,115\nG1,Air vehicle,2026-03,190,170,175\nG1,Air vehicle,2026-04,180,,\n' +
    '1.1,Design,2026-01,130,125,140\n1.1,Design,2026-02,120,110,115\n1.2,Build,2026-03,190,170,175\n1.2,Build,2026-04,180,,\n' +
    'G2,Ground station,2026-01,95,90,92\nG2,Ground station,2026-02,85,75,80\n2.1,Radar,2026-01,55,50,52\n2.1,Radar,2026-02,50,45,47\n2.2,Shelter,2026-01,40,40,40\n2.2,Shelter,2026-02,35,30,33\n');
  assert.equal(B.analyze(r.raw).total.m.bac, 800);
  assert.match(LEFT(r)[0], /WBS G1 Air vehicle, the sum of the 2 lines directly below it \(WBS 1\.1 to 1\.2\)/);
});

test('round 6: a Total column in a file in $M is checked to its cents', () => {
  // Total holds the BAC (1.60), not the months (0.75): refused, as a whole-dollar file is.
  const r = B.load('wbs,name,measure,Jan-26,Feb-26,Mar-26,Total\n1.1,Frame,BCWS,0.30,0.20,0.25,1.60\n1.1,Frame,BCWP,0.28,0.15,0.20,0.63\n1.1,Frame,ACWP,0.30,0.18,0.22,0.70\n' +
    '1.2,Wing,BCWS,0.12,0.08,0.10,0.95\n1.2,Wing,BCWP,0.11,0.07,0.09,0.27\n1.2,Wing,ACWP,0.12,0.08,0.10,0.30\n');
  assert.equal(r.errors[0].msg, 'Column "Total" holds 1.60 on row 2, but the months on that row add up to 0.75.');
  assert.match(r.errors[0].fix, /^If it is the budget at completion, rename it bac/);
});

test('round 7: a sum row that states only BCWS is judged on BCWS', () => {
  // Plan-only group rows: BCWP and ACWP blank in every month. True BAC 4,428, the BCWS of the four work packages.
  const wide = 'wbs,name,measure,Jan 2026,Feb 2026,Mar 2026,Apr 2026,May 2026,Jun 2026,Jul 2026,Aug 2026\nG1,Air vehicle,BCWS,208,271,338,212,347,201,282,242\n' +
    '1.1,Frame,BCWS,121,163,185,126,196,84,133,91\n1.1,Frame,BCWP,89,76,138,144,134,81,78,140\n1.1,Frame,ACWP,176,93,99,89,129,186,136,183\n' +
    '1.2,Wing,BCWS,87,108,153,86,151,117,149,151\n1.2,Wing,BCWP,175,150,144,98,179,123,85,174\n1.2,Wing,ACWP,106,90,176,86,109,111,153,121\n' +
    'G2,Ground station,BCWS,183,274,325,300,324,330,325,266\n2.1,Radar,BCWS,93,127,152,143,179,154,126,181\n2.1,Radar,BCWP,144,82,77,157,110,188,108,93\n' +
    '2.1,Radar,ACWP,123,91,127,184,194,191,138,137\n2.2,Engine,BCWS,90,147,173,157,145,176,199,85\n2.2,Engine,BCWP,143,133,127,79,123,113,132,155\n2.2,Engine,ACWP,151,162,148,105,117,113,182,94\n';
  assert.equal(model(wide).total.m.bac, 4428);
  // The same lines one row per month: group rows, dotted parents and a named total.
  const rows = wide.trim().split('\n').slice(1).map(l => l.split(',')), lines = [...new Set(rows.map(r => r[0]))];
  const long = (ids, total) => 'wbs,name,period,bcws,bcwp,acwp\n' + [...lines.map(id => [ids(id), id]), ...(total ? [['T', null]] : [])].filter(([x]) => x).flatMap(([x, id]) => Array.from({length: 8}, (_, m) => {
    const of = (w, me) => (rows.find(r => r[0] === w && r[2] === me) || [])[3 + m] ?? '', s = id ? of(id, 'BCWS') : of('G1', 'BCWS') - -of('G2', 'BCWS');
    return `${x},${id ? rows.find(r => r[0] === id)[1] : 'Program total'},2026-0${m + 1},${s},${id ? of(id, 'BCWP') : ''},${id ? of(id, 'ACWP') : ''}`; })).join('\n') + '\n';
  assert.equal(model(long(id => id)).total.m.bac, 4428);
  assert.equal(model(long(id => id.replace(/^G/, ''))).total.m.bac, 4428);   // 1 over 1.1 and 1.2: was refused, "$208 ... $208: $0 less"
  const t = ok(long(id => /^G/.test(id) ? null : id, true));
  assert.equal(B.analyze(t.raw).total.m.bac, 4428);
  assert.match(LEFT(t)[0], /WBS T Program total, the sum of all other rows/);
});

test('round 7: one cell with an extra decimal does not set the rounding unit', () => {
  // 10.45 among tenths, 22,000.50 among round thousands: the group row is still a group row rounded from the source.
  const k1 = model('wbs,name,bcws,bcwp,acwp,bac\nAV,Air vehicle,64.1,55.3,60.2,150.4\n1.1,Frame,23.4,20.1,22.0,51.3\n1.2,Wing,40.6,35.1,38.1,99.0\n2.1,Radar,30.2,25.4,27.3,70.1\n2.2,Engine,12.5,9.6,10.45,26.2\n');
  assert.ok(Math.abs(k1.total.m.bac - 246.6) < 1e-9);
  const c = model('wbs,name,bcws,bcwp,acwp,bac\nAV,Air vehicle,64000,55000,60000,150000\n1.1,Frame,23000,20000,22000.50,51000\n1.2,Wing,40000,34000,37000,98000\n2.1,Radar,30000,25000,27000,70000\n2.2,Engine,12000,9000,10000,26000\n');
  assert.equal(c.total.m.bac, 245000);
});

test('round 8: a group row written with fewer decimals than its lines is still a group row', () => {
  // 38.6 over 14.76 + 12.76 + 11.05 = 38.57: the group row rounds to its own tenth, not the lines' cent. Read as lines it was 216.73.
  const r = ok('wbs,name,bcws,bcwp,acwp,bac\nAV,Air vehicle,17.1,16.3,19.5,38.6\n1.1,WP 1.1,7.68,6.94,4.07,14.76\n1.2,WP 1.2,4.85,3.94,7.16,12.76\n1.3,WP 1.3,4.55,5.46,8.22,11.05\nGS,Ground station,10.8,11.4,15.6,24.7\n2.1,WP 2.1,2.63,8.23,8.85,6.64\n2.2,WP 2.2,8.17,3.14,6.70,18.04\nSP,Support,17.4,13.9,14.2,45.1\n3.1,WP 3.1,1.36,4.19,5.69,2.85\n3.2,WP 3.2,8.72,4.55,7.86,23.86\n3.3,WP 3.3,7.34,5.16,0.62,18.37\n');
  assert.ok(Math.abs(B.analyze(r.raw).total.m.bac - 108.33) < 1e-9);
  assert.ok(r.warnings.some(w => /3 lines left out as sums/.test(w)));
});
