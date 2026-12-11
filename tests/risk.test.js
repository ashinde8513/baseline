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
  assert.deepEqual(withTotal.notes, ['Left out 1 total row (row 4): counted as an element, a total would double the figures.',
    'Row 5 ("Total station survey") holds a total word: counted as a cost element; remove it if it is a total.']);
  assert.deepEqual(RK.simCost(withTotal.items.slice(0, 2), {n: 500, seed: 4}).tot, RK.simCost(plain.items, {n: 500, seed: 4}).tot);
  // Each label ties: its most likely value 30 is the sum of the two elements, 20 + 10.
  for (const label of ['Grand total', 'Sub-total', 'TOTAL:', 'Total 1.1', '1.1 Total']) assert.equal(RK.parseCost(C + `${label},,150,15,30,50,187`).items.length, 2, label);
  const S = 'id,name,low,most_likely,high,predecessors\nA,,10,20,30,\nB,,5,10,20,A\n';
  const st = RK.parseSchedule(S + 'Total,,15,30,50,\n7,Grand total,15,30,50,');
  assert.deepEqual(st.tasks.map(t => t.id), ['A', 'B']);
  assert.deepEqual(st.notes, ['Left out 2 total rows (rows 4, 5): counted as a task, a total would double the figures.']);
  assert.deepEqual(RK.simSchedule(st.tasks, {n: 500, seed: 4}).tasks.map(d => d.ci), [1, 1], 'A and B stay on the longest path in every run');
  assert.match(RK.parseCost('wbs,actual,low,most_likely,high\nTotal,0,0,0,0').errors[0].msg, /^This row reads as a total, but no other rows are left for it to total\./);
  assert.match(RK.parseSchedule('id,low,most_likely,high\nTotal,1,2,3').errors[0].msg, /Every row is a total or a rollup/);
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
  assert.deepEqual(errs(RK.parseCost(H + '1,Bus,0,1002000,1002000,1002000\n' + big)), ['2|low'], 'all three miss: named in the first that misses');
});

test('a row with rows under it that does not tie is refused with both figures and both fixes', () => {
  const H = 'wbs,name,actual,low,most_likely,high\n', LEAVES = '1.1,a,0,80,90,110\n1.2,b,0,80,90,110\n';
  // Low 160 ties 80 + 80; most likely 165 misses 180 (165 is not a multiple of ten, so the column's rounding unit is 1); high 200 misses 220. The message names only the figures that miss.
  const res = RK.parseCost(H + '1,Bus,0,160,165,200\n' + LEAVES);
  assert.deepEqual(errs(res), ['2|most_likely']);
  assert.equal(res.errors[0].msg, 'WBS 1 has rows under it (1.1, 1.2) but is not their sum: its most likely value is 165, the rows under it add up to 180; '
    + 'its high value is 200, the rows under it add up to 220. If the row is a rollup, remove it. If it is an element of its own, give it a WBS id that does not start another id.');
  // Most likely ties, high does not (235 against 220): still refused, and the message names the high value, not the most likely.
  const high = RK.parseCost(H + '1,Bus,0,160,180,235\n' + LEAVES);
  assert.deepEqual(errs(high), ['2|high']);
  assert.match(high.errors[0].msg, /: its high value is 235, the rows under it add up to 220\. /);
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
  // Only holds the word and does not tie (most likely 3 against 30): kept as an element, with a note.
  const survey = RK.parseCost(H + TWO + '1.3,Total station survey,0,1,3,5');
  assert.deepEqual(survey.items.map(e => e.wbs), ['1.1', '1.2', '1.3']);
  assert.deepEqual(survey.notes, ['Row 4 ("Total station survey") holds a total word: counted as a cost element; remove it if it is a total.']);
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
  assert.deepEqual(res.notes, ['Left out 1 summary row (row 2): each sums the rows under it, so counted as a task it would double the work. Their durations are not read.']);
  const fix = /^Task 1 reads as a summary of the rows under it \(1\.1, 1\.2\), but it carries links\. Move the links to and from it onto the tasks under it, or add a Type column that marks it as a task\.$/;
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

// ---- Fix round 3: the sum-row rule, tightened
const CH = 'wbs,name,actual,low,most_likely,high\n';
const point = res => res.items.reduce((a, e) => a + e.ml, 0);

test('rollup ids: trailing separators, whole segments, and loose relations', () => {
  // 1a. "1." is 1 and "1.1." is 1.1: 1. over 1.1 (100) and 1.2 (200) ties at 300; 1.1. over 1.1.1. and 1.1.2. ties at 150.
  const a = RK.parseCost(CH + '1.,Air vehicle,0,230,300,450\n1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300');
  assert.deepEqual(a.items.map(e => e.wbs), ['1.1', '1.2']); assert.equal(point(a), 300);
  assert.equal(point(RK.parseCost(CH + '1.1.,Structure,0,120,150,220\n1.1.1.,Frame,0,80,100,150\n1.1.2.,Skin,0,40,50,70')), 150);
  // 1b. Whole segments: 1.1 is not over 1.10, so both stay and nothing is refused.
  const seg = RK.parseCost(CH + '1.1,Frame,0,4,5,6\n1.10,Skin,0,6,7,8');
  assert.deepEqual(seg.errors, []); assert.deepEqual(seg.items.map(e => e.wbs), ['1.1', '1.10']); assert.deepEqual(seg.notes, []);
  // 1c. Loose: 1.0 over 1.1 and 1.2; 1 over 1-1 and 1-2; 1 over 1_1 and 1_2. Each ties at 250 (100 + 150) and goes.
  for (const [p, x, y] of [['1.0', '1.1', '1.2'], ['1', '1-1', '1-2'], ['1', '1_1', '1_2']]) {
    const res = RK.parseCost(CH + `${p},Air vehicle,0,190,250,370\n${x},Frame,0,80,100,150\n${y},Engine,0,110,150,220`);
    assert.deepEqual(res.items.map(e => e.wbs), [x, y], p + ' over ' + x); assert.equal(point(res), 250);
    assert.match(res.notes[0], /^Left out 1 rollup row \(row 2\)/);
  }
  // Loose and no tie: ordinary rows, no refusal, no note. 999 + 100 + 150 = 1249.
  const loose = RK.parseCost(CH + '1,Air vehicle,0,500,999,1200\n1-1,Frame,0,80,100,150\n1-2,Engine,0,110,150,220');
  assert.deepEqual(loose.errors, []); assert.deepEqual(loose.notes, []); assert.equal(point(loose), 1249);
});

test('total words: subtotal, sub total, sum and grand total count as whole words', () => {
  const TWO = '1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300\n';   // 230, 300, 450
  for (const name of ['Subtotal air vehicle', 'Sub total', 'Sub-total frame and engine', 'Grand total', 'Sum', 'Air vehicle Total']) {
    const res = RK.parseCost(CH + TWO + `S,${name},0,230,300,450`);
    assert.deepEqual(res.items.map(e => e.wbs), ['1.1', '1.2'], name); assert.equal(point(res), 300, name);
  }
  // Not whole words: "Summary", "Totalizer", "Checksum" are ordinary names (T4). Equal on most likely to the two rows above, with
  // low and high within 10%, such a row is kept, since three-point estimates tie by chance, and named. Otherwise no note at all.
  for (const name of ['Summary report', 'Totalizer', 'Checksum']) {
    const res = RK.parseCost(CH + TWO + `S,${name},0,230,300,450`);
    assert.equal(point(res), 600, name);
    assert.deepEqual(res.notes, [`Row 4 ("${name}") equals the sum of rows 2 to 3 on most likely (300 against 300), with low and high within 10% of theirs: counted as a cost element; remove it if it is a subtotal.`], name);
    assert.equal(RK.parseCost(CH + TWO + `S,${name},0,220,300,490`).notes.length, 1, name + ' within 10%');
    for (const off of ['230,310,450', '230,300,500', '200,300,450']) assert.deepEqual(RK.parseCost(CH + TWO + `S,${name},0,${off}`).notes, [], name + ' ' + off);
  }
  // The chance tie the rule guards: 50, 100, 150 twice against 100, 200, 300.
  const chance = RK.parseCost(CH + '1,a,0,50,100,150\n2,b,0,50,100,150\n3,c,0,100,200,300');
  assert.equal(point(chance), 400); assert.match(chance.notes[0], /^Row 4 \("c"\) equals the sum of rows 2 to 3/);
});

test('a total sums the other rows, the rows since the previous total, or the rows down to the next total', () => {
  // Every other row: Total first, 100 + 200 + 50 = 350.
  assert.equal(point(RK.parseCost(CH + 'T,Total,0,270,350,510\n1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300\n2.1,Training,0,40,50,60')), 350);
  // Since the previous total: Subtotal air vehicle 300 = 100 + 200, Subtotal training 50, Grand total 350 = every other row.
  // "Subtotal air vehicle" holds the word before other words (T3): it needs two rows or more and a tie on all three.
  // Air vehicle 230/300/450 = 80 + 150, 100 + 200, 150 + 300; Training 40/50/60 = 15 + 25, 20 + 30, 25 + 35; grand total 350.
  const SUB = '1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300\nS1,Subtotal air vehicle,0,230,300,450\n2.1,Crews,0,15,20,25\n2.2,Simulator,0,25,30,35\nS2,Subtotal training,0,40,50,60\n';
  const sub = RK.parseCost(CH + SUB + 'G,Grand total,0,270,350,510');
  assert.equal(point(sub), 350); assert.deepEqual(sub.notes, ['Left out 3 total rows (rows 4, 7, 8): counted as an element, a total would double the figures.']);
  // 2e. Following the advice to remove the grand total still gives 350, not 700.
  assert.equal(point(RK.parseCost(CH + SUB)), 350);
  // A T3 subtotal over a single row goes only when the rest of its name is that row's name ("Subtotal training" beside "Training").
  // Otherwise it is kept with a note. The grand total ties either way: its first sum runs over plain rows only, 100 + 200 + 60 = 360.
  const one = name => RK.parseCost(CH + `1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300\nS1,Subtotal air vehicle,0,230,300,450\n2.1,${name},0,30,60,70\nS2,Subtotal training,0,30,60,70\nG,Grand total,0,260,360,520`);
  const single = one('Training');
  assert.deepEqual(single.errors, []); assert.equal(point(single), 360);
  assert.deepEqual(single.notes, ['Left out 3 total rows (rows 4, 6, 7): counted as an element, a total would double the figures.']);
  const crews = one('Crews');
  assert.deepEqual(crews.errors, []); assert.equal(point(crews), 420);
  assert.deepEqual(crews.notes, ['Left out 2 total rows (rows 4, 7): counted as an element, a total would double the figures.',
    'Row 6 ("Subtotal training") holds a total word: counted as a cost element; remove it if it is a total.']);
  // Down to the next total: group totals above their groups. Training total (row 5) is 50 down to the end; then Air vehicle total
  // (row 2) is 100 + 200 down to row 5.
  const above = RK.parseCost(CH + 'A,Air vehicle total,0,230,300,450\n1.1,Frame,0,80,100,150\n1.2,Engine,0,150,200,300\nB,Training total,0,40,50,60\n2.1,Training,0,40,50,60');
  assert.equal(point(above), 350); assert.match(above.notes[0], /^Left out 2 total rows \(rows 2, 5\)/);
});

test('T1 ties on most likely over one row; T2 needs all three over one row; T3 needs all three over two rows', () => {
  // T1, the whole name is a total phrase: most likely 5 over one row of 5 ties, though low and high differ.
  assert.deepEqual(RK.parseCost(CH + '1,Design,0,1,5,9\nT,Total,0,0,5,100').items.map(e => e.wbs), ['1']);
  // T2, "Program total" ends with the word: one row is enough, but all three figures must tie.
  assert.deepEqual(RK.parseCost(CH + '1,Design,0,1,5,9\nP,Program total,0,1,5,9').items.map(e => e.wbs), ['1']);
  const t2 = RK.parseCost(CH + '1,Design,0,1,5,9\nP,Program total,0,0,5,100');
  assert.deepEqual(t2.items.map(e => e.wbs), ['1', 'P']); assert.match(t2.notes[0], /^Row 3 \("Program total"\) holds a total word/);
  // T3, "Total program cost" holds the word before other words: one row is not enough.
  const one = RK.parseCost(CH + '1,Design,0,1,5,9\nP,Total program cost,0,1,5,9');
  assert.deepEqual(one.items.map(e => e.wbs), ['1', 'P']);
  // With two rows it ties on all three: 80 + 150, 100 + 200, 150 + 300.
  assert.equal(point(RK.parseCost(CH + '1,Design,0,80,100,150\n2,Build,0,150,200,300\nP,Total program cost,0,230,300,450')), 300);
  // ... and two rows with only the most likely tying is not enough (high 500 against 450).
  assert.equal(point(RK.parseCost(CH + '1,Design,0,80,100,150\n2,Build,0,150,200,300\nP,Total program cost,0,230,300,500')), 600);
  // "Total station survey" 40,000 under one row of 40,000 stays an element; so does a word row at 0, 0, 500.
  const survey = RK.parseCost(CH + '1,Site survey,0,30000,40000,60000\n2,Total station survey,0,20000,40000,90000\n3,Foundations,0,100000,200000,300000');
  assert.equal(point(survey), 280000);
  assert.deepEqual(survey.notes, ['Row 3 ("Total station survey") holds a total word: counted as a cost element; remove it if it is a total.']);
  assert.equal(point(RK.parseCost(CH + '1,Site prep,0,0,0,0\n2,Total station survey,0,0,0,500\n3,Foundations,0,100,200,300')), 200);
});

test('a kept row with a total word always gets a note, and still counts when the next total is tested', () => {
  // 2d. Program total 1,013 over rows that sum to 999 (1.4% off): kept, never silent. Point 999 + 1,013 = 2,012.
  const pgm = RK.parseCost(CH + '1,Design,0,300,333,400\n2,Build,0,300,333,400\n3,Test,0,300,333,400\nPGM,Program total,0,900,1013,1200');
  assert.deepEqual(pgm.errors, []); assert.equal(point(pgm), 2012);
  assert.deepEqual(pgm.notes, ['Row 5 ("Program total") holds a total word: counted as a cost element; remove it if it is a total.']);
  // The fixed point: Total station survey (40) is first a possible total, then kept, and Program total 340 = 100 + 40 + 200 ties with it counted.
  const both = RK.parseCost(CH + '1,Site prep,0,80,100,150\n2,Total station survey,0,20,40,90\n3,Foundations,0,150,200,300\nPGM,Program total,0,250,340,540');
  assert.equal(point(both), 340);
  assert.deepEqual(both.notes, ['Left out 1 total row (row 5): counted as an element, a total would double the figures.',
    'Row 3 ("Total station survey") holds a total word: counted as a cost element; remove it if it is a total.']);
  const two = RK.parseCost(CH + '1,a,0,1,2,3\n2,Total station survey,0,1,2,3\n3,Parts total,0,1,9,9');
  assert.match(two.notes[0], /^Rows 3, 4 hold a total word: counted as cost elements; remove any that is a total\.$/);
});

test('schedule: a Type, Summary, outline or WBS column marks a summary, even with numeric ids', () => {
  const T = '2,1.1,Design,15,20,30,\n3,1.2,Build,30,40,60,2\n';
  // Outline in a WBS column: row 1 (outline 1) is over 1.1 and 1.2, unlinked, durations blank: left out, no error.
  const wbs = RK.parseSchedule('id,wbs,name,low,most_likely,high,predecessors\n1,1,Air vehicle,,,,\n' + T);
  assert.deepEqual(wbs.errors, []); assert.deepEqual(wbs.tasks.map(t => t.id), ['2', '3']); assert.match(wbs.notes[0], /^Left out 1 summary row \(row 2\)/);
  assert.deepEqual(RK.parseSchedule('id,outline number,name,low,most_likely,high,predecessors\n1,1,Air vehicle,,,,\n' + T).tasks.map(t => t.id), ['2', '3']);
  // A Type column that says Summary, as schedule.html reads it, with no outline at all.
  const typed = RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\n1,Summary,Air vehicle,,,,\n2,Task,Design,15,20,30,\n3,Task,Build,30,40,60,2');
  assert.deepEqual(typed.errors, []); assert.deepEqual(typed.tasks.map(t => t.id), ['2', '3']);
  assert.deepEqual(RK.parseSchedule('id,summary,low,most_likely,high,predecessors\n1,Yes,,,,\n2,No,1,2,3,').tasks.map(t => t.id), ['2']);
  // Linked: refused, as before.
  const linked = RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\n1,Summary,Air vehicle,1,2,3,\n2,Task,Design,15,20,30,1');
  assert.deepEqual(errs(linked), ['2|id']);
  assert.equal(linked.errors[0].msg, 'Task 1 is marked as a summary in its type column, but it carries links. Move the links to and from it onto the tasks under it, or mark it as a task in that column.');
  // The P80 finish is the same with and without the summary row.
  const f = p => RK.pct(RK.simSchedule(p.tasks, {n: 2000, seed: 7}).fin, 0.8);
  assert.equal(f(wbs), f(RK.parseSchedule('id,wbs,name,low,most_likely,high,predecessors\n' + T)));
});

test('the sum-row pass stays linear: 800 subtotals in 4,800 rows', () => {
  const rows = [];
  for (let g = 1; g <= 800; g++) { for (let j = 1; j <= 5; j++) rows.push(`${g}-${j},Item,0,8,10,15`); rows.push(`S${g},Subtotal,0,40,50,75`); }
  const t0 = process.cpuUsage(), res = RK.parseCost(CH + rows.join('\n')), t = process.cpuUsage(t0), ms = (t.user + t.system) / 1000;
  assert.deepEqual(res.errors, []); assert.equal(res.items.length, 4000); assert.equal(point(res), 40000);
  // a4c1ccf took about 2 s here and c27aeb3 24 ms; this pass about 40 ms. The bound leaves room for a slow machine, not for a quadratic pass.
  assert.ok(ms < 1000, `CPU time ${ms.toFixed(0)} ms`);
});

test('a missed subtotal stays a bound, so the next subtotals still tie (no cascade)', () => {
  // Three groups of two plain rows. Air vehicle subtotal: 401 + 599 = 1,000 but the row says 1,003 (0.3% off; the rounding unit is 1,
  // so the tolerance is the larger of $1 and 0.1% of 1,000: 1). Training 210 + 290 = 500 and Support 120 + 180 = 300 tie exactly.
  const res = RK.parseCost(CH + '1.1,a,0,301,401,501\n1.2,b,0,499,599,699\nS1,Air vehicle subtotal,0,800,1003,1200\n'
    + '2.1,c,0,110,210,310\n2.2,d,0,190,290,390\nS2,Training subtotal,0,300,500,700\n3.1,e,0,20,120,220\n3.2,f,0,80,180,280\nS3,Support subtotal,0,100,300,500');
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.items.map(e => e.wbs), ['1.1', '1.2', 'S1', '2.1', '2.2', '3.1', '3.2']);
  assert.deepEqual(res.notes, ['Left out 2 total rows (rows 7, 10): counted as an element, a total would double the figures.',
    'Row 4 ("Air vehicle subtotal") holds a total word: counted as a cost element; remove it if it is a total.']);
});

test('a file rounded to thousands allows half a unit per summed row, and says how far off the tie is', () => {
  // Every figure is a multiple of 1,000: the unit is 1,000, so three rows allow 1,500. The total is 1,000 off on the most likely value.
  const res = RK.parseCost(CH + '1,a,0,1000,2000,3000\n2,b,0,2000,3000,4000\n3,c,0,3000,4000,5000\nT,Program total,0,6000,10000,12000');
  assert.equal(point(res), 9000);
  assert.deepEqual(res.notes, ['Left out 1 total row (row 5): counted as an element, a total would double the figures.',
    'Not exact, within rounding: row 5 by 1,000 on the most likely value.']);
  // 2,000 off is more than 1,500: kept, with a note.
  assert.equal(point(RK.parseCost(CH + '1,a,0,1000,2000,3000\n2,b,0,2000,3000,4000\n3,c,0,3000,4000,5000\nT,Program total,0,6000,11000,12000')), 20000);
});

test('the rounding unit is capped at 1,000, and Sum counts only as a whole name', () => {
  // Figures in hundred-thousands: uncapped, the unit would be 100,000 and two rows would allow 100,000, so 700,000 would tie 600,000.
  // Capped at 1,000, two rows allow 1,000: refused.
  const res = RK.parseCost(CH + '1,Air vehicle,0,700000,700000,700000\n1.1,Frame,0,400000,400000,400000\n1.2,Engine,0,200000,200000,200000');
  assert.deepEqual(errs(res), ['2|low']);
  assert.match(res.errors[0].msg, /its most likely value is 700,000, the rows under it add up to 600,000/);
  // "Lump sum payment" is an ordinary row: summed like any other, no note. 100 + 200 + 50 = 350 ties the grand total.
  const lump = RK.parseCost(CH + '1,Design,0,80,100,150\n2,Build,0,150,200,300\n3,Lump sum payment,0,40,50,60\nG,Grand total,0,270,350,510');
  assert.deepEqual(lump.items.map(e => e.wbs), ['1', '2', '3']);
  assert.deepEqual(lump.notes, ['Left out 1 total row (row 5): counted as an element, a total would double the figures.']);
  assert.equal(point(RK.parseCost(CH + '1,Design,0,80,100,150\n2,Build,0,150,200,300\nS,Sum,0,230,300,450')), 300, 'Sum alone is T1');
});

// ---- Fix round 4
const SH = 'id,wbs,name,low,most_likely,high,predecessors\n';
const cpuMs = fn => { const t0 = process.cpuUsage(), out = fn(), t = process.cpuUsage(t0); return [(t.user + t.system) / 1000, out]; };

test('schedule summaries: Type decides both ways, then outline, then unique codes; repeated codes decide nothing', () => {
  // P6 style: each activity carries its WBS node, shared by many. Codes repeat, so none is a summary: all five kept, one note.
  const p6 = RK.parseSchedule(SH + 'A100,1,Contract award,0,0,0,\nA200,1.1,Design,10,15,25,A100\nA210,1.1,Design review,0,0,0,A200\nA300,1.2,Build,20,30,50,A210\nA400,1,Ship,0,0,0,A300');
  assert.deepEqual(p6.errors, []); assert.deepEqual(p6.tasks.map(t => t.id), ['A100', 'A200', 'A210', 'A300', 'A400']);
  assert.deepEqual(p6.notes, ['WBS codes repeat (rows 3 and 4 share 1.1), so they do not mark summary rows. Mark summaries in a Type or Summary column.']);
  // Unique codes: 1 is over 1.1 and 1.2, unlinked: left out.
  const uniq = RK.parseSchedule(SH + 'S,1,Air vehicle,,,,\nA,1.1,Design,10,15,25,\nB,1.2,Build,20,30,50,A');
  assert.deepEqual(uniq.tasks.map(t => t.id), ['A', 'B']); assert.match(uniq.notes[0], /^Left out 1 summary row \(row 2\)/);
  // A Type cell that says Task wins over the codes, so a linked row on the parent code loads.
  const typed = RK.parseSchedule('id,wbs,type,name,low,most_likely,high,predecessors\nS,1,Task,Management,30,40,60,\nA,1.1,,Design,10,15,25,S\nB,1.2,,Build,20,30,50,A');
  assert.deepEqual(typed.errors, []); assert.deepEqual(typed.tasks.map(t => t.id), ['S', 'A', 'B']);
  // Outline level: a row directly followed by a deeper row is a summary; codes are then not read (1 is over 1.1 by id, but level says no).
  const lv = RK.parseSchedule('id,outline level,name,low,most_likely,high,predecessors\n1,1,Phase,,,,\n2,2,Design,10,15,25,\n3,2,Build,20,30,50,2\n1.1,1,Ship,0,0,0,3');
  assert.deepEqual(lv.errors, []); assert.deepEqual(lv.tasks.map(t => t.id), ['2', '3', '1.1']);
});

test('a linked summary is refused, and each fix it offers clears the refusal', () => {
  const head = 'id,outline number,name,low,most_likely,high,predecessors\n', kids = '2,1.1,Design,10,15,25,\n3,1.2,Build,20,30,50,2\n';
  const res = RK.parseSchedule(head + '0,0,Start,0,0,0,\n1,1,Phase,30,45,75,0\n' + kids);
  assert.deepEqual(errs(res), ['3|id']);
  assert.equal(res.errors[0].msg, 'Task 1 reads as a summary: row 4, next in the outline, is deeper, but it carries links. Move the links to and from it onto the tasks under it, or add a Type column that marks it as a task.');
  // Fix 1: a Type column that marks it as a task (other rows blank).
  const asTask = RK.parseSchedule('id,outline number,type,name,low,most_likely,high,predecessors\n0,0,,Start,0,0,0,\n1,1,Task,Phase,30,45,75,0\n2,1.1,,Design,10,15,25,\n3,1.2,,Build,20,30,50,2');
  assert.deepEqual(asTask.errors, []); assert.deepEqual(asTask.tasks.map(t => t.id), ['0', '1', '2', '3']);
  // Fix 2: move its link onto the first task under it.
  const moved = RK.parseSchedule(head + '0,0,Start,0,0,0,\n1,1,Phase,30,45,75,\n2,1.1,Design,10,15,25,0\n3,1.2,Build,20,30,50,2');
  assert.deepEqual(moved.errors, []); assert.deepEqual(moved.tasks.map(t => t.id), ['0', '2', '3']);
  // Marked in a Type column: the fix names that column.
  const marked = RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\n1,WBS Summary,Phase,1,2,3,\n2,Task,Design,1,2,3,1');
  assert.match(marked.errors[0].msg, /is marked as a summary in its type column, .* or mark it as a task in that column\.$/);
  assert.deepEqual(RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\n1,Task,Phase,1,2,3,\n2,Task,Design,1,2,3,1').errors, []);
});

test('level of effort is left out with a note, as schedule.html reads it', () => {
  const S = 'id,type,name,low,most_likely,high,predecessors\n1,Task,Design,10,15,25,\n2,Task,Build,20,30,50,1\n';
  for (const ty of ['Level of effort', 'LOE', 'Hammock']) {
    const res = RK.parseSchedule(S + `9,${ty},Program management,200,300,400,1`);
    assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks.map(t => t.id), ['1', '2'], ty);
    assert.deepEqual(res.notes, ['Left out 1 level of effort row (row 4): as on the schedule page, level of effort runs beside the work and does not drive it. Their durations are not read.'], ty);
  }
  // The sample's own file: the P80 finish with the two level of effort rows equals the P80 without them.
  const f = p => RK.pct(RK.simSchedule(p.tasks, {n: 2000, seed: 7}).fin, 0.8);
  const with_ = RK.parseSchedule(S + '9,Level of effort,PM,200,300,400,1'), without = RK.parseSchedule(S);
  assert.equal(f(with_), f(without));
});

test('following the advice one row at a time never moves the point away from the true value', () => {
  // Six subtotals. "Total training" sums one row whose name is not "training": kept, with a note. Removing it changes nothing else.
  let rows = ['1.1,Design,0,2200000,2200000,2400000', '1.2,Build,0,2400000,3000000,3600000', '1.3,Test,0,2500000,2800000,8400000',
    'S1,Subtotal: air vehicle,0,7100000,8000000,14400000', '2.1,Integration,0,3400000,4200000,6300000', 'S2,Total training,0,3400000,4200000,6300000',
    '3.1,Software,0,3000000,5000000,15000000', '3.2,Manuals,0,800000,1000000,1000000', 'S3,Subtotal: support equipment,0,3800000,6000000,16000000',
    '4.1,Site survey,0,900000,1500000,2300000', '4.2,Travel,0,2200000,2700000,3200000', '4.3,Facilities,0,3200000,4000000,4400000',
    'S4,Systems engineering subtotal,0,6300000,8200000,9900000', '5.1,Design,0,3400000,5700000,17100000', '5.2,Build,0,2600000,3200000,6400000',
    '5.3,Test,0,2100000,2100000,3200000', 'S5,Total program management,0,8100000,11000000,26700000', '6.1,Integration,0,200000,400000,500000',
    '6.2,Frame,0,3700000,5300000,8000000', 'S6,Subtotal,0,3900000,5700000,8500000'];
  const truth = rows.filter(r => !r.startsWith('S')).reduce((a, r) => a + +r.split(',')[4], 0);
  let gap = Infinity, rounds = 0;
  for (;;) {
    const res = RK.parseCost(CH + rows.join('\n')), off = res.errors.length ? gap : Math.abs(point(res) - truth);
    assert.ok(off <= gap, `round ${rounds}: ${off} off, was ${gap}`); gap = off;
    const flagged = [...res.errors.map(e => e.row), ...res.notes.filter(n => /holds? a total word/.test(n)).flatMap(n => [...n.matchAll(/\d+/g)].map(Number))]
      .find(r => rows[r - 2].startsWith('S'));
    if (!flagged) break;
    rows = rows.filter((r, i) => i !== flagged - 2); rounds++;
  }
  assert.equal(gap, 0); assert.equal(rounds, 1);
});

test('ordinary-named sum rows: named in a note, never left out on figures; a code relation plus a tie is a rollup', () => {
  // Header rows with flat ids: Air vehicle 300 = Frame 100 + Engine 200 below it. Kept, named with both figures and the fix.
  const hdr = RK.parseCost(CH + 'AV,Air vehicle,0,230,300,450\nA1,Frame,0,80,100,150\nA2,Engine,0,150,200,300\nTR,Training,0,40,55,70');
  assert.equal(point(hdr), 655);
  assert.deepEqual(hdr.notes, ['Row 2 ("Air vehicle") equals the sum of rows 3 to 4 on most likely (300 against 300), with low and high within 10% of theirs: counted as a cost element; remove it if it is a subtotal.']);
  // "Program" equal to all the other rows is named; with its high 29% off their sum it is not (a known limit: the most-likely-only
  // rule named a row in half the files with no sum rows at all).
  const pgm = RK.parseCost(CH + '1,Frame,0,80,100,150\n2,Engine,0,150,200,300\n3,Crews,0,40,50,70\n4,Manuals,0,60,70,100\n5,Program,0,330,420,620');
  assert.equal(point(pgm), 840); assert.match(pgm.notes[0], /^Row 6 \("Program"\) equals the sum of rows 2 to 5 on most likely \(420 against 420\)/);
  assert.deepEqual(RK.parseCost(CH + '1,Frame,0,80,100,150\n2,Engine,0,150,200,300\n3,Crews,0,40,50,70\n4,Manuals,0,60,70,100\n5,Program,0,300,420,800').notes, []);
  // Zero-padded codes are a loose relation: 1000 over 1100 and 1200, 1100 over 1110 and 1120. With a tie: rollups, left out.
  const pad = RK.parseCost(CH + '1000,Air vehicle,0,230,300,450\n1100,Frame,0,80,100,150\n1110,Spar,0,30,40,60\n1120,Skin,0,50,60,90\n1200,Engine,0,150,200,300\n2000,Training,0,40,50,70');
  assert.deepEqual(pad.items.map(e => e.wbs), ['1110', '1120', '1200', '2000']); assert.equal(point(pad), 350);
  assert.match(pad.notes[0], /^Left out 2 rollup rows \(rows 2, 3\)/);
  // No tie: kept, nothing refused (the relation is loose). 1000 at 999 stays an element.
  const miss = RK.parseCost(CH + '1000,Air vehicle,0,230,999,1200\n1100,Frame,0,80,100,150\n1200,Engine,0,150,250,300');
  assert.deepEqual(miss.errors, []); assert.equal(point(miss), 1349);
  // Sequential row numbers under 100 are not codes: 10 is not over 11.
  assert.equal(point(RK.parseCost(CH + '10,a,0,5,10,15\n11,b,0,5,10,15')), 20);
});

test('a total that ties only with a word-named element counted is left out, and the element is kept and named', () => {
  // Subtotal 237 = Totals reconciliation tool 31 + 32 + 42 + 50 + 29 + 53. The sum without the word row (206) misses.
  const res = RK.parseCost(CH + '1.1,Design,0,32,35,53\n1.2,Build,0,10,10,15\nS1,Air vehicle total,0,42,45,68\n3.1,Totals reconciliation tool,0,28,31,37\n'
    + '3.2,Software,0,22,32,38\n3.3,Manuals,0,25,42,126\n3.4,Tooling,0,35,50,100\n3.5,Site survey,0,29,29,29\n3.6,Travel,0,48,53,106\nS3,Subtotal,0,187,237,436');
  assert.deepEqual(res.errors, []); assert.equal(point(res), 45 + 237);
  assert.deepEqual(res.notes, ['Left out 2 total rows (rows 4, 11): counted as an element, a total would double the figures.',
    'Row 5 ("Totals reconciliation tool") holds a total word: counted as a cost element; remove it if it is a total.']);
  // A refusal states sums with kept word rows counted: 31 + 32 = 63 is the true sum of the rows above "Total" here.
  const ref = RK.parseCost(CH + '1,Totals reconciliation tool,0,28,31,37\n2,Software,0,22,32,38\nT,Total,0,0,99,200');
  assert.match(ref.errors[0].msg, /its most likely value 99 is not the sum of the other rows \(63\)/);
});

test('word rows that never tie and P6-style files stay linear: 20,000 rows', () => {
  const word = CH + Array.from({length: 20000}, (_, i) => `${i + 1},${i % 2 ? 'Total station survey' : 'Item'},0,${5 + i % 5},${10 + i % 7},${20 + i % 11}`).join('\n');
  const [ms, res] = cpuMs(() => RK.parseCost(word));
  assert.deepEqual(res.errors, []); assert.equal(res.items.length, 20000);
  const p6 = SH + Array.from({length: 20000}, (_, i) => `A${i + 1},${i % 2 ? '1.1' : '1.1.1'},T,1,2,3,${i ? 'A' + i : ''}`).join('\n');
  const [ms2, s] = cpuMs(() => RK.parseSchedule(p6));
  assert.deepEqual(s.errors, []); assert.equal(s.tasks.length, 20000);
  // e957f3e took 12.8 s and 62 s here; this pass takes about 0.5 s each. The bound leaves room for a slow machine, not a quadratic pass.
  assert.ok(ms < 2000 && ms2 < 2000, `CPU time ${ms.toFixed(0)} ms and ${ms2.toFixed(0)} ms`);
});

// ---- Fix round 5 (reviewer pass 5)
test('a task after a level of effort row follows that row\'s own predecessors, and the note names the move', () => {
  // Pass-5 repro: A3 follows A2 (level of effort), which follows A1. A3 now follows A1, so its P80 equals the file with A3 linked to A1.
  const LOE = 'id,activity_type,name,low,most_likely,high,predecessors\nA1,Task Dependent,Design,15,20,30,\nA2,Level of Effort,Engineering support,60,70,90,A1\nA3,Task Dependent,Qualification test,25,30,45,A2';
  const res = RK.parseSchedule(LOE);
  assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks.map(t => t.id), ['A1', 'A3']);
  assert.deepEqual(res.tasks[1].preds, [{id: 'A1', type: 'FS', lag: 0}]);
  assert.equal(res.notes[1], 'Links through level of effort: task A3 followed A2, so it now follows A1. A task keeps the start the work before the level of effort allows.');
  const p80 = p => RK.iso(RK.scheduleView(RK.simSchedule(p.tasks, {n: 10000, seed: 20261, rho: 0.3, dist: 'tri'}), RK.date('2026-12-08'), null, 0.8).at.day);
  assert.equal(p80(res), p80(RK.parseSchedule('id,name,low,most_likely,high,predecessors\nA1,Design,15,20,30,\nA3,Qualification test,25,30,45,A1')));
  assert.equal(p80(res), '2027-03-03');
  // Lags add, and anchors carry: A2 starts 5 days after A1 starts (SS+5); A3 starts 2 days after A2 finishes (FS+2): A3 SS+7 on A1.
  const lag = RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\nA1,Task,a,1,2,3,\nA2,LOE,b,1,2,3,A1SS+5d\nA3,Task,c,1,2,3,A2FS+2d');
  assert.deepEqual(lag.tasks[1].preds, [{id: 'A1', type: 'SS', lag: 7}]);
  // A link from the row's start cannot use a bound on its finish (A2 FF on A1, A3 SS on A2): dropped, and the note says so.
  const ff = RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\nA1,Task,a,1,2,3,\nA2,LOE,b,1,2,3,A1FF\nA3,Task,c,1,2,3,A2SS');
  assert.deepEqual(ff.tasks[1].preds, []); assert.match(ff.notes[1], /task A3 followed A2, so it now follows nothing and can start on the status date\./);
});

test('a Type column of Project task types (Fixed Units, Fixed Work) is not read, so the outline decides', () => {
  const P = 'ID,Type,Outline Level,Name,Low,Most Likely,High,Predecessors\n1,Fixed Units,1,Air vehicle,63,85,135,\n2,Fixed Duration,2,Design,15,20,30,\n3,Fixed Units,2,Build,30,40,60,2\n4,Fixed Work,2,Test,8,10,20,3\n5,Fixed Units,2,Train crews,10,15,25,4';
  const res = RK.parseSchedule(P);
  assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks.map(t => t.id), ['2', '3', '4', '5']);
  assert.deepEqual(res.notes, ['The Type column holds "Fixed Units", "Fixed Duration", "Fixed Work", which are not task types, so those cells are not read. Task types are Task, Milestone, Summary and Level of effort.',
    'Left out 1 summary row (row 2): each sums the rows under it, so counted as a task it would double the work. Their durations are not read.']);
  // A known task type still decides: Task over deeper rows is a task.
  assert.deepEqual(RK.parseSchedule(P.replace('1,Fixed Units,1', '1,Task,1')).tasks.map(t => t.id), ['1', '2', '3', '4', '5']);
});

test('a row with no outline value between a summary and its tasks does not hide the summary', () => {
  const res = RK.parseSchedule('id,outline_level,name,low,most_likely,high,predecessors\n1,1,Air vehicle,60,70,110,\n2,,Kickoff,1,1,1,\n3,2,Design,10,20,30,\n4,2,Build,10,20,30,3');
  assert.deepEqual(res.tasks.map(t => t.id), ['2', '3', '4']); assert.match(res.notes[0], /^Left out 1 summary row \(row 2\)/);
});

test('an exact run wins over a shorter one that ties only because zero rows widen the rounding allowance', () => {
  const res = RK.parseCost(CH + 'A0,Other,0,900,1000,1100\nA1,Frame,0,80,100,150\nZ1,Placeholder,0,0,0,0\nZ2,Placeholder,0,0,0,0\nA2,Engine,0,150,200,300\nS,Subtotal,0,230,300,450');
  assert.equal(point(res), 1300);
  assert.deepEqual(res.notes, ['Left out 1 total row (row 7): counted as an element, a total would double the figures.']);
});

test('the "equals the sum" note: most likely within $1, low and high within 10%', () => {
  // Four plain elements where Test ties Design + Build by chance (low 4%, high 2% off): named, the cost of catching real subtotals.
  const res = RK.parseCost(CH + '1.1,Design,0,80000,100000,150000\n1.2,Build,0,160000,200000,260000\n1.3,Test,0,250000,300000,420000\n1.4,Integration,0,40000,60000,90000');
  assert.equal(point(res), 660000); assert.match(res.notes[0], /^Row 4 \("Test"\) equals the sum of rows 2 to 3 on most likely/);
});

// ---- Fix round 6 (reviewer pass 6)
test('a subtotal whose range is a root sum of squares is named; one further than 10% off is not (a known limit)', () => {
  // Air vehicle over Frame and Engine, with its range the root sum of squares of theirs (246,000 and 412,000 against 230,000 and 450,000).
  const rss = RK.parseCost(CH + 'AV,Air vehicle,0,246000,300000,412000\nA1,Frame,0,80000,100000,150000\nA2,Engine,0,150000,200000,300000\nA3,Software,0,40000,50000,90000');
  assert.equal(point(rss), 650000);
  assert.deepEqual(rss.notes, ['Row 2 ("Air vehicle") equals the sum of rows 3 to 4 on most likely (300,000 against 300,000), with low and high within 10% of theirs: counted as a cost element; remove it if it is a subtotal.']);
  // The pass-6 repro: low 13% and high 16% off the sums. Kept with no note, as in the measured rule; docs/risk-method.md says so.
  const far = RK.parseCost(CH + 'AV,Air vehicle,0,260000,300000,380000\nA1,Frame,0,80000,100000,150000\nA2,Engine,0,150000,200000,300000\nA3,Software,0,40000,50000,90000');
  assert.equal(point(far), 650000); assert.deepEqual(far.notes, []);
});

test('an exact run below wins over a run above that ties only within rounding', () => {
  const res = RK.parseCost(CH + 'X1,Frame,0,100,200,300\nZ1,Placeholder,0,0,0,0\nS,Air vehicle subtotal,0,200,300,400\nY1,Engine,0,100,100,100\nY2,Wiring,0,100,200,300');
  assert.equal(point(res), 500); assert.deepEqual(res.notes, ['Left out 1 total row (row 4): counted as an element, a total would double the figures.']);
});

test('level of effort: a chain of 3,000 rows resolves without recursion', () => {
  const rows = ['A1,Task,a,1,2,3,', ...Array.from({length: 3000}, (_, i) => `L${i + 1},LOE,l,1,2,3,${i ? 'L' + i : 'A1'}`), 'A2,Task,b,1,2,3,L3000'];
  const [ms, res] = cpuMs(() => RK.parseSchedule('id,type,name,low,most_likely,high,predecessors\n' + rows.join('\n')));
  assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks[1].preds, [{id: 'A1', type: 'FS', lag: 0}]);
  assert.ok(ms < 2000, `CPU time ${ms.toFixed(0)} ms`);
});

test('level of effort: bad links and loops are refused, naming the row', () => {
  const H = 'id,type,name,low,most_likely,high,predecessors\nA1,Task,a,15,20,30,\n', bad = csv => RK.parseSchedule(H + csv).errors.map(e => `${e.row} ${e.msg}`);
  assert.deepEqual(bad('L1,LOE,l,1,2,3,A9\nA3,Task,c,1,2,3,L1'), ['3 Predecessor A9 is not a task in the file. Add it or remove the link.']);
  assert.match(bad('L1,LOE,l,1,2,3,A1FS+2ed\nA3,Task,c,1,2,3,L1')[0], /^3 A lag in "A1FS\+2ed" is not readable/);
  assert.deepEqual(bad('L1,LOE,l,1,2,3,L2\nL2,LOE,l,1,2,3,L1\nA3,Task,c,1,2,3,L1'), ['3 Level of effort rows L1 (row 3), L2 (row 4) form a loop: each waits on another. Break the loop.']);
  assert.deepEqual(bad('L1,LOE,l,1,2,3,A3\nA3,Task,c,1,2,3,"A1,L1"'), ['4 Task A3 waits on itself through level of effort row L1. Break the loop.']);
  assert.deepEqual(bad('A2,Task,b,1,2,3,A1\nL1,LOE,l,1,2,3,A2\nA4,Task,d,1,2,3,L1'), []);
  assert.deepEqual(bad('A2,Task,b,1,2,3,"A1,L1"\nL1,LOE,l,1,2,3,A3\nA3,Task,c,1,2,3,A2'), [
    '3 Tasks A2 (row 3), A3 (row 5) form a loop through level of effort row L1: each waits on another. Break the loop.']);
});

test('level of effort: the note says what a task follows now', () => {
  const H = 'id,type,name,low,most_likely,high,predecessors\nA1,Task,a,15,20,30,\n', note = csv => RK.parseSchedule(H + csv).notes[1];
  assert.match(note('L1,LOE,l,1,2,3,A1FS+5d\nA3,Task,c,1,2,3,"A1,L1"'), /task A3 followed L1, so it now follows A1\./);
  assert.match(note('A2,Task,b,1,2,3,\nL1,LOE,l,1,2,3,\nA3,Task,c,1,2,3,"A2,L1"'), /task A3 followed L1, so it now follows only its other links\./);
  assert.match(note('L1,LOE,l,1,2,3,\nA3,Task,c,1,2,3,L1'), /task A3 followed L1, so it now follows nothing and can start on the status date\./);
  assert.match(note('L1,LOE,l,1,2,3,A1\nL2,LOE,l,1,2,3,A1\nA3,Task,c,1,2,3,"L1,L2,L1SS"'), /task A3 followed L1 and L2, so it now follows A1\./);
});

test('P6 type codes: TT_WBS is a summary, TT_Rsrc and TT_Mile are tasks; "Fixed Duration Task" is not read', () => {
  const X = 'id,type,name,low,most_likely,high,predecessors\nW1,TT_WBS,Air vehicle,60,75,110,\nA1,TT_Task,Design,15,20,30,\nA2,TT_Rsrc,Build,30,40,60,A1\nA3,TT_Mile,Done,0,0,0,A2';
  const res = RK.parseSchedule(X);
  assert.deepEqual(res.errors, []); assert.deepEqual(res.tasks.map(t => t.id), ['A1', 'A2', 'A3']);
  assert.deepEqual(res.notes, ['Left out 1 summary row (row 2): each sums the rows under it, so counted as a task it would double the work. Their durations are not read.']);
  const P = 'ID,Type,Outline Level,Name,Low,Most Likely,High,Predecessors\n1,Fixed Duration Task,1,Air vehicle,63,85,135,\n2,Task,2,Design,15,20,30,\n3,Task,2,Build,30,40,60,2';
  assert.deepEqual(RK.parseSchedule(P).tasks.map(t => t.id), ['2', '3']);
});
