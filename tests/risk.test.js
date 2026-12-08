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
  near(sd[0].sd ** 2, VA + VB, tolVar(VA + VB, n), 'variance with none');
});

test('full correlation: same-shape rows add their spreads, opposite skew does not', () => {
  const n = 100000, r = rows => RK.simCost(rows, {n, seed: 8, rho: 1});
  // Tri(2, 5, 14) and Tri(4, 10, 28) = 2 x the first: at rho 1 the total is 3 x the first, variance 9 x 6.5 = 58.5.
  const same = r([{wbs: 'a', actual: 0, low: 2, ml: 5, high: 14}, {wbs: 'b', actual: 0, low: 4, ml: 10, high: 28}]);
  near(same.sd ** 2, 58.5, tolVar(58.5, n), 'same shape: variance (sd 2.55 + 5.10)^2');
  // Tri(0, 0, 10) and Tri(0, 10, 10) at the same u: 10 (1 - sqrt(1 - u)) + 10 sqrt(u). Mean 10 / 3 + 20 / 3 = 10.
  // With p = sqrt(u), q = sqrt(1 - u): E p = E q = 2/3, E p^2 = E q^2 = 1/2, E pq = B(3/2, 3/2) = pi / 8.
  // E[T^2] = 100 (1 + 1/2 + 1/2 - 4/3 + 4/3 - pi / 4) = 100 (2 - pi / 4), so the variance is 100 (1 - pi / 4) = 21.46,
  // below (2.357 + 2.357)^2 = 22.2: the values themselves are not perfectly correlated.
  const opp = r([{wbs: 'a', actual: 0, low: 0, ml: 0, high: 10}, {wbs: 'b', actual: 0, low: 0, ml: 10, high: 10}]);
  near(opp.mean, 10, tolMean(21.46, n), 'opposite skew: mean');
  near(opp.sd ** 2, 100 * (1 - Math.PI / 4), tolVar(21.46, n), 'opposite skew: variance 100 (1 - pi / 4)');
});

// Spearman rank correlation of two equal-length arrays (no ties in continuous draws).
const spearman = (x, y) => {
  const rank = a => { const r = new Float64Array(a.length); [...a.keys()].sort((i, j) => a[i] - a[j]).forEach((i, k) => { r[i] = k; }); return r; };
  const rx = rank(x), ry = rank(y), n = x.length, m = (n - 1) / 2;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (rx[i] - m) * (ry[i] - m); sxx += (rx[i] - m) ** 2; syy += (ry[i] - m) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};

test('rank correlation between rows matches the Gaussian copula at 0.3 and 0.8', () => {
  // For normal scores with correlation rho, the rank correlation is (6 / pi) asin(rho / 2): 0.2876 at 0.3, 0.7860 at 0.8.
  // Rank correlation does not depend on the marginals, so opposite-skew PERT rows give the same value.
  const n = 20000, rows = [{low: 0, ml: 1, high: 10}, {low: 0, ml: 9, high: 10}];
  for (const rho of [0.3, 0.8]) {
    const f = RK.correlated(rows, 17, rho, 'pert'), a = new Float64Array(n), b = new Float64Array(n), x = new Float64Array(2);
    for (let i = 0; i < n; i++) { f(x); a[i] = x[0]; b[i] = x[1]; }
    near(spearman(a, b), 6 / Math.PI * Math.asin(rho / 2), 0.02, `rank correlation at ${rho}`);
  }
});

test('a row keeps its own mean and variance under correlation', () => {
  const n = 100000, f = RK.correlated([{low: 2, ml: 5, high: 14}, {low: 0, ml: 0, high: 10}], 19, 0.8, 'tri'), x = new Float64Array(2);
  const a = Array.from({length: n}, () => f(x)[0]);
  near(stats(a).m, 7, tolMean(6.5, n), 'mean of Tri(2, 5, 14) at rho 0.8');
  near(stats(a).v, 6.5, tolVar(6.5, n), 'variance of Tri(2, 5, 14) at rho 0.8');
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

test('criticality through SS, FF and SF links with random durations', () => {
  // A fixed at 5 days, B ~ Tri(0, 0, 10), so P(B <= x) = 1 - (1 - x / 10)^2. End waits on A and B (FS).
  const n = 40000, tol = p => 4 * Math.sqrt(p * (1 - p) / n);
  const ci = link => {
    const {tasks, errors} = RK.parseSchedule(`id,low,most_likely,high,predecessors\nA,5,5,5,\nB,0,0,10,${link}\nEnd,0,0,0,"A, B"\n`);
    assert.deepEqual(errors, [], link);
    return Object.fromEntries(RK.simSchedule(tasks, {n, seed: 13, rho: 0}).tasks.map(d => [d.t.id, d.ci]));
  };
  // SS: B starts with A, ends at B. B drives when B > 5: P = 0.25. A drives the rest and also drives B's start: CI(A) = 1.
  let c = ci('ASS');
  near(c.B, 0.25, tol(0.25), 'SS: B'); assert.equal(c.A, 1, 'SS: A');
  // FF+1d: B finishes at max(6, B). B always ends last, so CI(B) = 1. A drives B's finish when B <= 6: P = 1 - 0.16 = 0.84.
  c = ci('AFF+1d');
  assert.equal(c.B, 1, 'FF: B'); near(c.A, 0.84, tol(0.84), 'FF: A');
  // SF+7d: B finishes at max(7, B), held after A starts (0) + 7. A drives when B <= 7: P = 1 - 0.09 = 0.91.
  c = ci('ASF+7d');
  assert.equal(c.B, 1, 'SF: B'); near(c.A, 0.91, tol(0.91), 'SF: A');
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

const both = {cost: {sample: true}, schedule: {sample: true}};
test('the summary reports numbers only and states the limits', () => {
  const items = RK.parseCost(block('cost-sample').src).items, tasks = RK.parseSchedule(block('schedule-sample').src).tasks;
  const opt = {n: 2000, seed: 20261, rho: 0.3};
  const cv = RK.costView(RK.simCost(items, opt), 0.8), sv = RK.scheduleView(RK.simSchedule(tasks, opt), D('2026-11-30'), D('2027-12-17'), 0.8);
  const text = RK.summary(cv, sv, both);
  assert.match(text, /P10 \$[\d.]+M, P50 .*P70 .*P80 .*P90 /);
  assert.match(text, /seed 20261/);
  assert.match(text, /Not modelled: joint cost and schedule confidence, discrete risk events/);
  assert.doesNotMatch(text, /\b(because|due to|caused|owing to|driven by)\b/i, 'no causes are invented');
  // Contingency is the chosen percentile less the point estimate.
  near(cv.contingency, RK.pct(cv.r.tot, 0.8) - cv.point, 1e-6, 'contingency');
  assert.match(RK.results(cv, sv, both), /^section,measure,value,detail\r\nnote,sample data,"Dunlin-2 satellite bus \(sample data, invented\)",\r\ncost,P10,/);
});

// ---- Fix round 1

test('total rows are left out and named, so no figure doubles', () => {
  const C = 'wbs,name,actual,low,most_likely,high,eac\n1.1,a,100,10,20,30,125\n1.2,b,50,5,10,20,62\n';
  const plain = RK.parseCost(C), withTotal = RK.parseCost(C + 'Total,,150,15,30,50,187\n1.3,Total station survey,1,1,1,1,1\n');
  assert.deepEqual(withTotal.errors, []);
  assert.deepEqual(withTotal.items.map(e => e.wbs), ['1.1', '1.2', '1.3'], 'the total goes; a name that only starts with Total stays');
  assert.deepEqual(withTotal.notes, ['Left out 1 total row (row 4): counted as an element, a total would double the figures.']);
  assert.deepEqual(RK.simCost(withTotal.items.slice(0, 2), {n: 500, seed: 4}).tot, RK.simCost(plain.items, {n: 500, seed: 4}).tot);
  // Each label ties: its most likely value 30 is the sum of the two elements, 20 + 10.
  for (const label of ['Grand total', 'Sub-total', 'TOTAL:', 'Total 1.1', '1.1 Total']) assert.equal(RK.parseCost(C + `${label},,150,15,30,50,187`).items.length, 2, label);
  const S = 'id,name,low,most_likely,high,predecessors\nA,,10,20,30,\nB,,5,10,20,A\n';
  const st = RK.parseSchedule(S + 'Total,,15,30,50,\n7,Grand total,15,30,50,');
  assert.deepEqual(st.tasks.map(t => t.id), ['A', 'B']);
  assert.deepEqual(st.notes, ['Left out 2 total rows (rows 4, 5): counted as a task, a total would double the figures.']);
  assert.deepEqual(RK.simSchedule(st.tasks, {n: 500, seed: 4}).tasks.map(d => d.ci), [1, 1], 'A and B stay on the longest path in every run');
  assert.match(RK.parseCost('wbs,actual,low,most_likely,high\nTotal,0,0,0,0').errors[0].msg, /Every row is a total or a rollup/);
});

test('a comma only separates thousands; decimal commas are refused with row and column', () => {
  for (const [text, want] of [['1,500', 1500], ['1,500.25', 1500.25], ['$1,250,000', 1250000], ['12500.50', 12500.5], ['1 234', 1234]]) assert.equal(RK.num(text), want, text);
  for (const text of ['1,5', '1.234,50', '1,0,0', '2,00', '3,0000', '1 5']) assert.ok(Number.isNaN(RK.num(text)), text);
  for (const [text, want] of [['2.5d', 2.5], ['1,000', 1000], ['3w', 15]]) assert.equal(RK.days(text), want, text);
  for (const text of ['1,5', '2,5d']) assert.ok(Number.isNaN(RK.days(text)), text);
  const cost = RK.parseCost('wbs\tactual\tlow\tmost_likely\thigh\n1.1\t0\t1,5\t2,5\t40');
  assert.deepEqual(errs(cost), ['2|low', '2|most_likely']);
  assert.match(cost.errors[0].msg, /^"1,5" is not an amount\. Use digits, with a point for decimals/);
  const sched = RK.parseSchedule('id\tlow\tmost_likely\thigh\n1\t1,5\t2,5\t4');
  assert.deepEqual(errs(sched), ['2|low', '2|most_likely']);
  assert.match(sched.errors[0].msg, /with a point for decimals/);
});

test('elapsed units are refused, with the fix', () => {
  assert.ok(Number.isNaN(RK.days('10ed')));
  const res = RK.parseSchedule('id,low,most_likely,high,predecessors\n1,10ed,10ed,10ed,\n2,1,2,3,1FS+2ed');
  assert.deepEqual(errs(res), ['2|low', '2|most_likely', '2|high', '3|predecessors']);
  assert.match(res.errors[0].msg, /Elapsed units such as 10ed are not read/);
});

test('the header picks the kind only when the columns say so, and a refusal names the switch', () => {
  const sched = 'ID,WBS,Name,Low,Most Likely,High,Predecessors\n1,1.1,a,1,2,3,';
  assert.equal(RK.kind(sched), 'schedule', 'a schedule export with a WBS column is still a schedule');
  assert.deepEqual(RK.parseSchedule(sched).errors, []);
  assert.match(RK.parseCost(sched).errors[0].msg, /No actual column found\. .*choose "Schedule durations" under "The rows hold"/);
  assert.match(RK.parseSchedule(block('cost-sample').src).errors[0].msg, /choose "Cost estimates"/);
  assert.doesNotMatch(RK.parseCost('wbs,low,most_likely,high\n1,1,2,3').errors[0].msg, /choose/, 'no switch is named when neither kind fits');
});

test('exports carry the sample only when it is labelled; a mixed load leaves it out and says so', () => {
  const items = RK.parseCost('wbs,actual,low,most_likely,high\n1,0,1,2,3').items, tasks = RK.parseSchedule(block('schedule-sample').src).tasks;
  const cv = RK.costView(RK.simCost(items, {n: 500}), 0.8), sv = RK.scheduleView(RK.simSchedule(tasks, {n: 500}), D('2026-11-30'), D('2027-12-17'), 0.8);
  const mixed = {cost: {sample: false, label: 'Pasted cost estimates'}, schedule: {sample: true}};
  const text = RK.summary(cv, sv, mixed), csvText = RK.results(cv, sv, mixed);
  assert.match(text, /\n\nCost: Pasted cost estimates\n/);
  assert.doesNotMatch(text, /Status date|Finish:|2027|2028/, 'no sample dates in the copy');
  assert.match(text, /Left out: the schedule part on the page is still the invented Dunlin-2 sample\. Load your schedule to include it\./);
  assert.doesNotMatch(csvText, /\r\nschedule/);
  assert.match(csvText, /\r\nnote,left out,Left out: the schedule part/);
  const flip = RK.summary(cv, sv, {cost: {sample: true}, schedule: {sample: false, label: 'my.csv'}});
  assert.doesNotMatch(flip, /\n\nCost|EAC:/); assert.match(flip, /Schedule: my\.csv/); assert.match(flip, /the cost part on the page is still the invented/);
  const mine = RK.summary(cv, sv, {cost: {sample: false, label: 'a'}, schedule: {sample: false, label: 'b'}});
  assert.doesNotMatch(mine, /invented|Left out/); assert.match(mine, /Cost: a/); assert.match(mine, /Schedule: b/);
  assert.match(RK.summary(cv, sv, both), /^Risk analysis: Dunlin-2 satellite bus \(sample data, invented\)/);
});

test('weekend status date: no finish before it, and a planned finish before it is never met', () => {
  const sat = D('2026-12-05');
  assert.equal(RK.fmt(sat), '5 Dec 2026');
  assert.equal(RK.iso(RK.finishDay(sat, 0)), '2026-12-05', 'nothing left: the finish is the status date, not Friday 4 Dec');
  assert.equal(RK.iso(RK.finishDay(sat, 1)), '2026-12-07', 'one day of work ends on Monday');
  const {tasks} = RK.parseSchedule('id,low,most_likely,high,predecessors\nM1,0,0,0,\nM2,0,0,0,M1');
  const v = RK.scheduleView(RK.simSchedule(tasks, {n: 100}), sat, D('2026-12-04'), 0.8);
  assert.equal(RK.iso(v.at.day), '2026-12-05');
  assert.equal(v.plannedConf, 0); assert.equal(v.plannedPast, true);
  assert.match(RK.scheduleRead(v), /The planned finish of 4 Dec 2026 is before the status date, so no run meets it\./);
});

test('cost and schedule runs each have their own stream from the seed', () => {
  // The same row as a cost element and as a task: with one shared stream both runs gave identical draws.
  const row = {low: 0, ml: 0, high: 10};
  const c = RK.simCost([{wbs: 'x', actual: 0, ...row}], {n: 1000, seed: 5}), s = RK.simSchedule([{id: 'x', preds: [], ...row}], {n: 1000, seed: 5});
  assert.notDeepEqual([...c.tot], [...s.fin]);
  const items = RK.parseCost(block('cost-sample').src).items, tasks = RK.parseSchedule(block('schedule-sample').src).tasks;
  const before = RK.simSchedule(tasks, {n: 300, seed: 5}).fin;
  RK.simCost(items.slice(0, 3), {n: 300, seed: 5});   // a cost run on other data in between changes nothing in the schedule run
  assert.deepEqual(RK.simSchedule(tasks, {n: 300, seed: 5}).fin, before);
});

test('confidence figures in the views on a case with known answers', () => {
  // One element: actual 0, Tri(0, 0, 10), so P(X <= x) = 1 - (1 - x / 10)^2.
  // Budget 5 -> 0.75; EAC 2 -> 1 - 0.64 = 0.36; point estimate 0 -> 0; P80 = 10 (1 - sqrt(0.2)) = 5.5279, all of it contingency.
  const n = 40000, tol = p => 4 * Math.sqrt(p * (1 - p) / n);
  const cv = RK.costView(RK.simCost([{wbs: 'x', actual: 0, low: 0, ml: 0, high: 10, budget: 5, eac: 2}], {n, seed: 31}), 0.8);
  near(cv.budgetConf, 0.75, tol(0.75), 'budget'); near(cv.eacConf, 0.36, tol(0.36), 'EAC'); assert.equal(cv.pointConf, 0);
  // P80 standard error sqrt(0.16 / n) / f(P80), with density f = 2 (1 - x / 10) / 10 = 0.0894 there: 0.022. Four of them: 0.09.
  near(cv.contingency, 10 * (1 - Math.sqrt(0.2)), 0.09, 'contingency to P80');
  // One task, Tri(0, 0, 10) working days from Monday 30 Nov 2026. Planned Friday 4 Dec = 4 working days: P = 1 - 0.6^2 = 0.64.
  // Most likely 0 days: finish 30 Nov, met only when the draw is 0: P = 0. P80 = 5.53 days, rounded up to 6: Tuesday 8 Dec,
  // so 6 working days of contingency past the most likely finish.
  const sv = RK.scheduleView(RK.simSchedule([{id: 'x', preds: [], low: 0, ml: 0, high: 10}], {n, seed: 31}), D('2026-11-30'), D('2026-12-04'), 0.8);
  near(sv.plannedConf, 0.64, tol(0.64), 'planned finish'); assert.equal(sv.detConf, 0); assert.equal(RK.iso(sv.detDay), '2026-11-30');
  assert.equal(RK.iso(sv.at.day), '2026-12-08'); assert.equal(sv.contingency, 6);
});

test('CSV cells that a spreadsheet would run are made safe', () => {
  assert.equal(RK.csv([['=1+1', '+x', '-y', '@z', '-5', '3.5', 'a,b', '"q"']]), `'=1+1,'+x,'-y,'@z,-5,3.5,"a,b","""q"""`);
});

test('file text never reaches the page as markup', () => {
  // The page builds every element with h() and s(), which append strings as text nodes. No code parses strings as HTML.
  const ui = blocks.filter(b => !/type="text\/plain"/.test(b.attrs) && !b.attrs.includes('id="core"')).map(b => b.src).join('\n');
  assert.doesNotMatch(ui, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser/);
  assert.match(ui, /el\.append\(\.\.\.kids\.flat\(\)/, 'children are appended, so strings become text nodes');
  const res = RK.parseCost('wbs,name,actual,low,most_likely,high\n<b>1</b>,<img src=x onerror=alert(1)>,0,1,2,3');
  assert.equal(res.items[0].name, '<img src=x onerror=alert(1)>', 'the name is kept as plain text for the page to append');
});

// ---- Fix round 2: rows that are sums of other rows

test('a cost rollup row that ties is left out and named, so the point estimate is not doubled', () => {
  // WBS 1 (most likely 180) over 1.1 and 1.2 (90 each): counted, the point estimate is 360. Left out: 180.
  const H = 'wbs,name,actual,low,most_likely,high\n', LEAVES = '1.1,a,0,80,90,110\n1.2,b,0,80,90,110\n';
  const res = RK.parseCost(H + '1,Bus,0,160,180,220\n' + LEAVES);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.items.map(e => e.wbs), ['1.1', '1.2']);
  assert.deepEqual(res.notes, ['Left out 1 rollup row (row 2): each is the sum of the rows under it, so counted as an element it would double the figures.']);
  assert.equal(RK.simCost(res.items, {n: 10}).point, 180);
  assert.deepEqual(RK.simCost(res.items, {n: 2000, seed: 3}).tot, RK.simCost(RK.parseCost(H + LEAVES).items, {n: 2000, seed: 3}).tot);
  // Two levels: 1 = 1.1.1 + 1.1.2 + 1.2 and 1.1 = 1.1.1 + 1.1.2. Both go; the sums use the lowest rows only.
  const nested = RK.parseCost(H + '1,Bus,0,30,60,90\n1.1,Structure,0,20,40,60\n1.1.1,a,0,10,20,30\n1.1.2,b,0,10,20,30\n1.2,c,0,10,20,30');
  assert.deepEqual(nested.items.map(e => e.wbs), ['1.1.1', '1.1.2', '1.2']);
  assert.match(nested.notes[0], /^Left out 2 rollup rows \(rows 2, 3\)/);
  // Tolerance: one dollar, or 0.1% of the sum. 180.9 against 180 ties; 1,000,500 against 1,000,000 ties (0.05%); 1,002,000 does not (0.2%).
  assert.equal(RK.parseCost(H + '1,Bus,0,160,180.9,220\n' + LEAVES).items.length, 2);
  const big = '1.1,a,0,500000,500000,500000\n1.2,b,0,500000,500000,500000\n';
  assert.equal(RK.parseCost(H + '1,Bus,0,1000500,1000500,1000500\n' + big).items.length, 2);
  assert.deepEqual(errs(RK.parseCost(H + '1,Bus,0,1002000,1002000,1002000\n' + big)), ['2|most_likely']);
});

test('a row with rows under it that does not tie is refused with both figures and both fixes', () => {
  const H = 'wbs,name,actual,low,most_likely,high\n', LEAVES = '1.1,a,0,80,90,110\n1.2,b,0,80,90,110\n';
  const res = RK.parseCost(H + '1,Bus,0,100,150,200\n' + LEAVES);
  assert.deepEqual(errs(res), ['2|most_likely']);
  assert.equal(res.errors[0].msg, 'WBS 1 has rows under it (1.1, 1.2) but is not their sum: its most likely value is 150, the rows under it add up to 180. '
    + 'If the row is a rollup, remove it. If it is an element of its own, give it a WBS id that does not start another id.');
  // Most likely ties, high does not (230 against 220): still refused, since all three must tie.
  assert.deepEqual(errs(RK.parseCost(H + '1,Bus,0,160,180,230\n' + LEAVES)), ['2|most_likely']);
});

test('a total by name goes when it ties the other rows or the rows since the total before it', () => {
  const H = 'wbs,name,actual,low,most_likely,high\n', TWO = '1.1,a,10,15,20,30\n1.2,b,5,5,10,20\n';   // most likely 20 + 10 = 30
  for (const name of ['Program total', 'Total program cost']) {
    const res = RK.parseCost(H + TWO + `P,${name},15,20,30,50`);
    assert.deepEqual(res.items.map(e => e.wbs), ['1.1', '1.2'], name);
    assert.deepEqual(res.notes, ['Left out 1 total row (row 4): counted as an element, a total would double the figures.'], name);
  }
  // Subtotals: Section A total (row 4) = 20 + 10 = 30; Section B total (row 7) = 5 + 7 = 12; Grand total (row 8) = 30 + 12 = 42.
  const sub = RK.parseCost(H + TWO + 'SA,Section A total,15,20,30,50\n2.1,c,0,1,5,9\n2.2,d,0,2,7,9\nSB,Section B total,0,3,12,18\nGrand total,,15,23,42,68');
  assert.deepEqual(sub.errors, []);
  assert.deepEqual(sub.items.map(e => e.wbs), ['1.1', '1.2', '2.1', '2.2']);
  assert.deepEqual(sub.notes, ['Left out 3 total rows (rows 4, 7, 8): counted as an element, a total would double the figures.']);
  // Only contains the word and does not tie (most likely 3 against 30): an ordinary element, kept, no note.
  const survey = RK.parseCost(H + TWO + '1.3,Total station survey,0,1,3,5');
  assert.deepEqual(survey.items.map(e => e.wbs), ['1.1', '1.2', '1.3']); assert.deepEqual(survey.notes, []);
});

test('a real WBS 9 named exactly Total that does not tie is refused, not dropped', () => {
  const H = 'wbs,name,actual,low,most_likely,high\n', TWO = '1.1,a,10,15,20,30\n1.2,b,5,5,10,20\n';
  const res = RK.parseCost(H + TWO + '9,Total,0,1,2,3');
  assert.deepEqual(errs(res), ['4|most_likely']);
  assert.equal(res.errors[0].msg, 'This row reads as a total, but its most likely value 2 is not the sum of the other rows (30). '
    + 'If it is a total, remove the row. If it is an element of its own, rename it so it does not read as a total.');
  // After a subtotal the refusal also gives the rows since it: Subtotal (row 4) ties 30; Total (row 6) is 99 against 35 and 5.
  const after = RK.parseCost(H + TWO + 'Subtotal,,15,20,30,50\n2.1,c,0,1,5,9\nTotal,,0,50,99,120');
  assert.deepEqual(errs(after), ['6|most_likely']);
  assert.match(after.errors[0].msg, /most likely value 99 is not the sum of the other rows \(35\) or of the rows since the total on row 4 \(5\)\./);
  assert.deepEqual(after.notes, ['Left out 1 total row (row 4): counted as an element, a total would double the figures.'], 'the note stands beside the refusal');
});

test('schedule: a total row goes only when unlinked; a real task called Total stays', () => {
  const S = 'id,name,low,most_likely,high,predecessors\n';
  // Named by another task: a task. The old reading dropped it and blamed the link.
  const named = RK.parseSchedule(S + 'Total,Total system test,1,2,3,\n2,Ship,1,2,3,Total');
  assert.deepEqual(named.errors, []); assert.deepEqual(named.tasks.map(t => t.id), ['Total', '2']); assert.deepEqual(named.notes, []);
  // Has a predecessor: a task.
  assert.deepEqual(RK.parseSchedule(S + '1,a,1,2,3,\n2,Total,0,0,0,1').tasks.map(t => t.id), ['1', '2']);
  // No links either way: left out, named.
  const loose = RK.parseSchedule(S + '1,a,1,2,3,\n2,b,1,2,3,1\nST,Subtotal,2,4,6,');
  assert.deepEqual(loose.tasks.map(t => t.id), ['1', '2']);
  assert.deepEqual(loose.notes, ['Left out 1 total row (row 4): counted as a task, a total would double the figures.']);
});

test('schedule: a summary row by dotted id goes when unlinked and is refused when linked', () => {
  const S = 'id,name,low,most_likely,high,predecessors\n', KIDS = '1.1,a,1,2,3,\n1.2,b,1,2,3,1.1\n';
  const res = RK.parseSchedule(S + '1,Phase,2,4,6,\n' + KIDS);
  assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks.map(t => t.id), ['1.1', '1.2']);
  assert.deepEqual(res.notes, ['Left out 1 summary row (row 2): each sums the rows under it, so counted as a task it would double the work.']);
  const fix = /^Task 1 reads as a summary of the rows under it \(1\.1, 1\.2\), but it carries links\. Move its links to the tasks under it, or remove the row\.$/;
  const own = RK.parseSchedule(S + '0,Start,0,0,0,\n1,Phase,2,4,6,0\n' + KIDS);   // has a predecessor
  assert.deepEqual(errs(own), ['3|id']); assert.match(own.errors[0].msg, fix);
  const target = RK.parseSchedule(S + '1,Phase,2,4,6,\n' + KIDS + '9,End,0,0,0,1');   // named as a predecessor
  assert.deepEqual(errs(target), ['2|id']); assert.match(target.errors[0].msg, fix);
  // The note for a dropped row stands beside a refusal elsewhere in the file.
  const mixed = RK.parseSchedule(S + '1,a,1,2,3,\n2,b,1,2,3,7\nTotal,,1,2,3,');
  assert.deepEqual(errs(mixed), ['3|predecessors']);
  assert.deepEqual(mixed.notes, ['Left out 1 total row (row 4): counted as a task, a total would double the figures.']);
});

test('lags: a comma splits links, and a misread lag says why', () => {
  const S = 'id,low,most_likely,high,predecessors\n1,1,2,3,\n';
  // With a task 5 in the file, "1FS+1,5" is the standard reading: 1FS+1d and 5.
  assert.deepEqual(RK.parseSchedule(S + '5,1,2,3,\n2,1,2,3,"1FS+1,5"').tasks[2].preds, [{id: '1', type: 'FS', lag: 1}, {id: '5', type: 'FS', lag: 0}]);
  const why = /is not a link the page can read\. Links are separated by commas, a decimal lag takes a point, such as 1FS\+1\.5d, and elapsed units such as 2ed are not read\./;
  for (const [cell, shown] of [['"1FS+1,5d"', '1FS+1,5d'], ['"1FS+1,5"', '1FS+1,5'], ['1+2ed', '1+2ed']]) {
    const res = RK.parseSchedule(S + `2,1,2,3,${cell}`);
    assert.deepEqual(errs(res), ['3|predecessors'], cell);
    assert.equal(res.errors[0].msg.split(' is not')[0], `"${shown}"`, cell); assert.match(res.errors[0].msg, why, cell);
  }
  assert.match(RK.parseSchedule(S + '2,1,2,3,9').errors[0].msg, /^Predecessor 9 is not a task in the file\./, 'a plain missing task keeps its message');
});

test('a space separates thousands in durations as in amounts; a point is always a decimal point', () => {
  for (const f of [RK.num, RK.days]) {
    assert.equal(f('1 000'), 1000); assert.equal(f('12 500'), 12500); assert.ok(Number.isNaN(f('1 5')), '1 5 is two numbers');
  }
  assert.equal(RK.days('2 d'), 2); assert.equal(RK.days('1 000 d'), 1000);
  assert.equal(RK.num('1.234'), 1.234, 'read as on the earned value page: 1.234, not 1234');
});
