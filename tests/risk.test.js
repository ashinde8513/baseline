// Tests for risk.html: the core script block is pulled out of the page and run here, so the page stays one file.
// Every expected value comes from a closed form or from hand work written beside it, never from the code under test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'risk.html'), 'utf8');
const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(m => ({attrs: m[1], src: m[2]}));
const block = id => blocks.find(b => b.attrs.includes(`id="${id}"`));
const mod = {exports: {}};
new Function('module', block('core').src)(mod);   // this repo's own page; same realm, so deepStrictEqual can compare what it returns
const RK = mod.exports;

const near = (got, want, tol, msg) => assert.ok(Math.abs(got - want) <= tol, `${msg}: expected ${want} ± ${tol}, got ${got}`);
const D = RK.date;
const stats = xs => { const n = xs.length, m = xs.reduce((a, x) => a + x, 0) / n; return {m, v: xs.reduce((a, x) => a + (x - m) ** 2, 0) / n}; };
const draws = (row, n, dist, seed = 7) => { const f = RK.correlated([row], seed, 0, dist), x = new Float64Array(1); return Array.from({length: n}, () => f(x)[0]); };
// Tolerances: 4 standard errors. Mean: 4 sigma / sqrt(n). Variance: 4 sigma^2 sqrt(2 / n), which holds for kurtosis up to 3,
// and every distribution here (bounded, single-peaked) has kurtosis below 3.
const tolMean = (v, n) => 4 * Math.sqrt(v / n), tolVar = (v, n) => 4 * v * Math.sqrt(2 / n);
const tri = (a, m, b) => ({m: (a + m + b) / 3, v: (a * a + b * b + m * m - a * b - a * m - b * m) / 18});
const pert = (a, m, b) => { const mu = (a + 4 * m + b) / 6; return {m: mu, v: (mu - a) * (b - mu) / 7}; };

test('every script block compiles', () => {
  const code = blocks.filter(b => !/type="text\/plain"/.test(b.attrs));
  assert.ok(code.length >= 2, 'core and UI scripts are both present');
  for (const b of code) assert.doesNotThrow(() => new vm.Script(b.src));
});

test('the page has no network code and the policy blocks requests', () => {
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.doesNotMatch(html, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB/);
  assert.match(html, /<a href="risk.html" aria-current="page">Risk<\/a>/);
});

test('standard normal CDF matches the tables', () => {
  near(RK.Phi(0), 0.5, 1e-7, 'Phi(0)');
  near(RK.Phi(1.959964), 0.975, 1e-6, 'Phi(1.96)');
  near(RK.Phi(-1), 0.158655, 1e-6, 'Phi(-1)');
  near(RK.Phi(2.326348), 0.99, 1e-6, 'Phi(2.33)');
});

test('triangular sampler: mean and variance against the closed form', () => {
  const n = 100000;
  // Tri(2, 5, 14): mean (2 + 5 + 14) / 3 = 7; variance (4 + 196 + 25 - 28 - 10 - 70) / 18 = 117 / 18 = 6.5
  assert.deepEqual(tri(2, 5, 14), {m: 7, v: 6.5});
  for (const [a, m, b] of [[2, 5, 14], [0, 0, 10], [3, 9, 9]]) {
    const want = tri(a, m, b), got = stats(draws({low: a, ml: m, high: b}, n, 'tri'));
    near(got.m, want.m, tolMean(want.v, n), `Tri(${a},${m},${b}) mean`);
    near(got.v, want.v, tolVar(want.v, n), `Tri(${a},${m},${b}) variance`);
  }
  const x = draws({low: 2, ml: 5, high: 14}, 2000, 'tri');
  assert.ok(x.every(v => v >= 2 && v <= 14), 'every draw is inside low to high');
  assert.ok(draws({low: 4, ml: 4, high: 4}, 50, 'tri').every(v => v === 4), 'equal low and high give that value');
});

test('PERT sampler: mean and variance against the closed form', () => {
  const n = 100000;
  // PERT(2, 5, 14): mean (2 + 20 + 14) / 6 = 6; variance (6 - 2)(14 - 6) / 7 = 32 / 7
  assert.deepEqual(pert(2, 5, 14), {m: 6, v: 32 / 7});
  for (const [a, m, b] of [[2, 5, 14], [0, 0, 10], [10, 15, 20]]) {
    const want = pert(a, m, b), got = stats(draws({low: a, ml: m, high: b}, n, 'pert'));
    near(got.m, want.m, tolMean(want.v, n), `PERT(${a},${m},${b}) mean`);
    near(got.v, want.v, tolVar(want.v, n), `PERT(${a},${m},${b}) variance`);
  }
  // The inverse CDF at the ends: u = 0 gives low, u = 1 gives high; a symmetric PERT has its median in the middle.
  const q = RK.quantile(10, 15, 20, 'pert');
  near(q(0), 10, 1e-9, 'PERT u = 0'); near(q(1), 20, 1e-9, 'PERT u = 1'); near(q(0.5), 15, 1e-3, 'PERT median');
});

test('percentiles interpolate as Excel PERCENTILE.INC does', () => {
  const s = [1, 2, 3, 4, 5];
  // h = (n - 1) p: p 0.1 -> h 0.4 -> 1 + 0.4 = 1.4; p 0.8 -> h 3.2 -> 4.2; p 0.5 -> 3
  assert.equal(RK.pct(s, 0), 1); assert.equal(RK.pct(s, 1), 5); assert.equal(RK.pct(s, 0.5), 3);
  near(RK.pct(s, 0.1), 1.4, 1e-12, 'P10'); near(RK.pct(s, 0.8), 4.2, 1e-12, 'P80');
  near(RK.pct([10, 20], 0.25), 12.5, 1e-12, 'two values, P25');
  assert.equal(RK.pct([7], 0.9), 7);
  // Confidence: the share of results at or below a value
  assert.equal(RK.conf(s, 3), 0.6); assert.equal(RK.conf(s, 0), 0); assert.equal(RK.conf(s, 5), 1); assert.equal(RK.conf(s, 3.5), 0.6);
});

test('Monte Carlo error of a percentile from the order statistics', () => {
  // n evenly spread values (i + 0.5) / n. For p = 0.5: w = 1.96 sqrt(10000 x 0.25) = 98, ranks 4902 and 5098,
  // values 4901.5 / 10000 and 5097.5 / 10000, half width 0.0098 = 1.96 sqrt(0.25 / 10000).
  const n = 10000, s = Float64Array.from({length: n}, (_, i) => (i + 0.5) / n), b = RK.band(s, 0.5);
  near(b.lo, 0.49015, 1e-12, 'lower'); near(b.hi, 0.50975, 1e-12, 'upper'); near(b.half, 0.0098, 1e-12, 'half width');
  near(RK.band(s, 0.9).half, 1.96 * Math.sqrt(0.09 / n), 1.5 / n, 'P90 half width');
});

test('the same seed gives the same result, another seed does not', () => {
  const items = RK.parseCost(block('cost-sample').src).items, tasks = RK.parseSchedule(block('schedule-sample').src).tasks;
  const a = RK.simCost(items, {n: 2000, seed: 42}), b = RK.simCost(items, {n: 2000, seed: 42}), c = RK.simCost(items, {n: 2000, seed: 43});
  assert.deepEqual(a.tot, b.tot);
  assert.notDeepEqual(a.tot, c.tot);
  const x = RK.simSchedule(tasks, {n: 1000, seed: 9, dist: 'pert'}), y = RK.simSchedule(tasks, {n: 1000, seed: 9, dist: 'pert'});
  assert.deepEqual(x.fin, y.fin);
  assert.deepEqual(x.tasks.map(t => t.ci), y.tasks.map(t => t.ci));
});

// A: actual 10, Tri(2, 5, 14): mean 10 + 7 = 17, variance 6.5. B: Tri(0, 0, 10): mean 10 / 3, variance 100 / 18. C: fixed at 1.
const ITEMS = [{wbs: 'A', actual: 10, low: 2, ml: 5, high: 14}, {wbs: 'B', actual: 0, low: 0, ml: 0, high: 10}, {wbs: 'C', actual: 0, low: 1, ml: 1, high: 1}];
const VA = 6.5, VB = 100 / 18;

test('sum of independent elements: mean and variance against the analytic values', () => {
  const n = 100000, r = RK.simCost(ITEMS, {n, seed: 3, rho: 0});
  const m = 17 + 10 / 3 + 1, v = VA + VB;   // 21.333..., 12.0556
  near(r.mean, m, tolMean(v, n), 'mean of the total');
  near(r.sd ** 2, v, tolVar(v, n), 'variance of the total');
  near(r.point, 16, 1e-12, 'point estimate: actuals 10 + most likely 5 + 0 + 1');
  // With no correlation each share of the variance is the element's own variance over the total.
  near(r.items[0].share, VA / v, 0.02, 'share of A'); near(r.items[1].share, VB / v, 0.02, 'share of B'); assert.equal(r.items[2].share, 0);
  near(r.items.reduce((a, x) => a + x.share, 0), 1, 1e-9, 'shares add to 1');
});

test('higher correlation widens the total', () => {
  const n = 40000, sd = [0, 0.3, 0.6, 1].map(rho => RK.simCost(ITEMS, {n, seed: 5, rho}));
  for (let i = 1; i < sd.length; i++) {
    assert.ok(sd[i].sd > sd[i - 1].sd, `sd rises from rho ${i - 1} to ${i}`);
    assert.ok(RK.pct(sd[i].tot, 0.9) - RK.pct(sd[i].tot, 0.1) > RK.pct(sd[i - 1].tot, 0.9) - RK.pct(sd[i - 1].tot, 0.1), 'P10 to P90 widens');
  }
  // At 1 every element sits at the same percentile, so the spreads add: sqrt(6.5) + sqrt(100 / 18) = 2.5495 + 2.3570 = 4.9065.
  near(sd[3].sd, Math.sqrt(VA) + Math.sqrt(VB), 0.02 * 4.9065, 'sd at full correlation');
  near(sd[0].sd, Math.sqrt(VA + VB), 0.02 * 3.4721, 'sd with none');
});

const NET = `id,name,low,most_likely,high,predecessors
A,,5,5,5,
B,,4,4,4,ASS+2d
C,,3,3,3,BFF+1d
D,,2,2,2,ASF+3d
E,,4,4,4,"CFS-2d, D+1d"
F,,6,6,6,AFF
`;

test('forward pass on a hand-worked network with SS, FF, SF, leads and lags', () => {
  const {tasks, errors} = RK.parseSchedule(NET);
  assert.deepEqual(errors, []);
  assert.deepEqual(tasks[4].preds, [{id: 'C', type: 'FS', lag: -2}, {id: 'D', type: 'FS', lag: 1}]);
  const net = RK.network(tasks), {es, ef} = RK.forward(net, Float64Array.from(tasks, t => t.ml));
  // A: 0-5. B: SS+2 -> starts 0 + 2 = 2, ends 6. C: FF+1 -> finishes 6 + 1 = 7, starts 4. D: SF+3 -> finishes 0 + 3 = 3, starts 1.
  // E: max(C finish 7 - 2, D finish 3 + 1) = 5, ends 9. F: FF -> finish >= 5, start 5 - 6 = -1, held at the status date: 0, ends 6.
  assert.deepEqual([...es], [0, 2, 4, 1, 5, 0]);
  assert.deepEqual([...ef], [5, 6, 7, 3, 9, 6]);
  // Fixed durations: every run finishes at 9, and the longest path is E <- C (FS-2) <- B (FF+1) <- A (SS+2). D and F have room.
  const r = RK.simSchedule(tasks, {n: 50, seed: 1});
  assert.ok(r.fin.every(x => x === 9)); assert.equal(r.det, 9);
  assert.deepEqual(r.tasks.map(t => t.ci), [1, 1, 1, 0, 1, 0]);
});

test('finish days count working days after the status date', () => {
  const mon = D('2026-11-30');
  assert.equal(RK.fmt(mon), '30 Nov 2026');
  // 9 working days after Monday 30 Nov: Tue 1 to Fri 4 is 4, Mon 7 to Fri 11 is 5 more. A part day rounds up to a whole one.
  assert.equal(RK.iso(RK.finishDay(mon, 9)), '2026-12-11');
  assert.equal(RK.iso(RK.finishDay(mon, 8.2)), '2026-12-11');
  assert.equal(RK.iso(RK.finishDay(mon, 0)), '2026-11-30');
  assert.equal(RK.offset(mon, D('2026-12-11')), 9);
  assert.equal(RK.offset(mon, D('2026-12-13')), 9, 'a Sunday finish is the Friday before');
});

test('criticality index on two parallel paths with a known probability', () => {
  // X is fixed at 5 days. Y ~ Tri(0, 0, 10): P(Y > 5) = (1 - 5 / 10)^2 = 0.25. The end milestone waits on both.
  const {tasks} = RK.parseSchedule('id,low,most_likely,high,predecessors\nX,5,5,5,\nY,0,0,10,\nEnd,0,0,0,"X, Y"\n');
  const n = 40000, r = RK.simSchedule(tasks, {n, seed: 11, rho: 0}), ci = Object.fromEntries(r.tasks.map(d => [d.t.id, d.ci]));
  const tol = 4 * Math.sqrt(0.25 * 0.75 / n);
  near(ci.Y, 0.25, tol, 'criticality of Y'); near(ci.X, 0.75, tol, 'criticality of X');
  assert.equal(ci.End, 1);
  // The finish is max(5, Y): its median is 5 and P(finish <= 5) = P(Y <= 5) = 0.75.
  near(RK.conf(r.fin, 5 + 1e-9), 0.75, tol, 'confidence of finishing in 5 days');
  assert.ok(r.tasks.find(d => d.t.id === 'Y').sens > 0.5 && r.tasks.find(d => d.t.id === 'X').sens === 0, 'only Y moves the finish');
});

// Each refusal names the row (header = row 1) and the column as it is written in the header.
const errs = res => res.errors.map(e => `${e.row}|${e.col}`);
test('cost refusals name the row and column', () => {
  const H = 'wbs,name,actual,low,most_likely,high,budget\n';
  const cases = [
    ['1.1,a,0,9,5,12,1', '2|low', /above the most likely/],
    ['1.1,a,0,5,13,12,1', '2|most_likely', /above the high/],
    ['1.1,a,-4,1,2,3,1', '2|actual', /negative/],
    ['1.1,a,0,-1,2,3,1', '2|low', /negative/],
    ['1.1,a,0,1,lots,3,1', '2|most_likely', /"lots" is not an amount/],
    ['1.1,a,0,,2,3,1', '2|low', /blank/],
    ['1.1,a,0,1,2,3,', '2|budget', /blank/],
    ['1.1,a,0,1,2,3,1\n1.1,b,0,1,2,3,1', '3|wbs', /already used on row 2/],
  ];
  for (const [row, where, msg] of cases) {
    const res = RK.parseCost(H + row);
    assert.deepEqual(errs(res), [where], row);
    assert.match(res.errors[0].msg, msg);
  }
  assert.match(RK.parseCost('wbs,actual,low,high\n1,0,1,2').errors[0].msg, /No most_likely column found/);
  assert.match(RK.parseCost('wbs,actual,low,most_likely,high\n').errors[0].msg, /Only a header row/);
  assert.deepEqual(RK.parseCost('WBS,Name,Actual Cost,Low,Most Likely,High\n1.1,a,"$1,200",$1,2,3').errors, []);
  assert.equal(RK.parseCost('wbs,actual,low,most_likely,high\n1.1,,1,2,3').items[0].actual, 0, 'a blank actual is a new element');
});

test('schedule refusals name the row and column', () => {
  const H = 'id,name,low,most_likely,high,predecessors\n';
  const cases = [
    ['1,a,9,5,12,', '2|low', /above the most likely/],
    ['1,a,5,13,12,', '2|most_likely', /above the high/],
    ['1,a,-2,1,3,', '2|low', /negative/],
    ['1,a,1,2,soon,', '2|high', /not a duration/],
    ['1,a,1,2,3,9', '2|predecessors', /Predecessor 9 is not a task/],
    ['1,a,1,2,3,1', '2|predecessors', /lists itself/],
    ['1,a,1,2,3,\n2,b,1,2,3,1FS+2%', '3|predecessors', /lag .* is not readable/],
    ['1,a,1,2,3,\n1,b,1,2,3,', '3|id', /already used on row 2/],
    [',a,1,2,3,', '2|id', /no id/],
  ];
  for (const [row, where, msg] of cases) {
    const res = RK.parseSchedule(H + row);
    assert.deepEqual(errs(res), [where], row);
    assert.match(res.errors[0].msg, msg);
  }
  // A loop: 2 -> 3 -> 4 -> 2, and 5 only follows it. The error names the loop, not the task downstream.
  const loop = RK.parseSchedule(H + '1,a,1,1,1,\n2,b,1,1,1,"1, 4"\n3,c,1,1,1,2\n4,d,1,1,1,3\n5,e,1,1,1,4');
  assert.equal(loop.errors.length, 1);
  assert.equal(loop.errors[0].col, 'predecessors');
  assert.match(loop.errors[0].msg, /^Tasks 2 \(row 3\), 3 \(row 4\), 4 \(row 5\) form a loop/);
  assert.match(RK.parseSchedule('id,low,high\n1,1,2').errors[0].msg, /No most_likely column found/);
});

test('the kind of file is read from its header', () => {
  assert.equal(RK.kind(block('cost-sample').src), 'cost');
  assert.equal(RK.kind(block('schedule-sample').src), 'schedule');
  assert.equal(RK.kind('Task ID,Optimistic,Most likely,Pessimistic\n1,1,2,3'), 'schedule');
  assert.equal(RK.kind('a,b\n1,2'), null);
});

test('samples and templates: the files match the page and load cleanly', () => {
  const file = f => fs.readFileSync(path.join(root, 'samples', f), 'utf8');
  for (const [id, f] of [['cost-sample', 'risk-dunlin-cost.csv'], ['schedule-sample', 'risk-dunlin-schedule.csv'], ['cost-template', 'risk-cost-template.csv'], ['schedule-template', 'risk-schedule-template.csv']]) {
    assert.equal(block(id).src.trim(), file(f).trim(), f);
    const res = /cost/.test(id) ? RK.parseCost(file(f)) : RK.parseSchedule(file(f));
    assert.deepEqual(res.errors, [], f);
  }
});

test('the summary reports numbers only and states the limits', () => {
  const items = RK.parseCost(block('cost-sample').src).items, tasks = RK.parseSchedule(block('schedule-sample').src).tasks;
  const opt = {n: 2000, seed: 20261, rho: 0.3};
  const cv = RK.costView(RK.simCost(items, opt), 0.8), sv = RK.scheduleView(RK.simSchedule(tasks, opt), D('2026-11-30'), D('2027-12-17'), 0.8);
  const text = RK.summary(cv, sv, {label: 'Dunlin-2 satellite bus (sample data, invented)'});
  assert.match(text, /P10 \$[\d.]+M, P50 .*P70 .*P80 .*P90 /);
  assert.match(text, /seed 20261/);
  assert.match(text, /Not modelled: joint cost and schedule confidence, discrete risk events/);
  assert.doesNotMatch(text, /\b(because|due to|caused|owing to|driven by)\b/i, 'no causes are invented');
  // Contingency is the chosen percentile less the point estimate.
  near(cv.contingency, RK.pct(cv.r.tot, 0.8) - cv.point, 1e-6, 'contingency');
  assert.match(RK.results(cv, sv), /^section,measure,value,detail\r\ncost,P10,/);
});
