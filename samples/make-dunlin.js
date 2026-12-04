#!/usr/bin/env node
// Builds the invented "Dunlin-2 satellite bus" sample program. Every name and number here is made up.
// Run: node samples/make-dunlin.js   (writes samples/dunlin-evm.csv and refreshes the copy inside index.html)
const fs = require('fs'), path = require('path');

const N = 24, STATUS = 11;   // months 1..24 are Jan 2026..Dec 2027; status period is Nov 2026
const month = i => `${2026 + Math.floor((i - 1) / 12)}-${String((i - 1) % 12 + 1).padStart(2, '0')}`;
let seed = 20261;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;   // deterministic, so the file is reproducible
const wig = a => 1 + (rnd() * 2 - 1) * a;

const CA = {   // id: [name, control account manager, team]
  '1.1': ['Systems engineering', 'D. Okafor', 'Systems'],
  '1.2': ['Structures', 'M. Lindqvist', 'Structures'],
  '1.3': ['Propulsion', 'S. Tanaka', 'Propulsion'],
  '1.4': ['Avionics', 'R. Ortiz', 'Avionics'],
  '1.5': ['Flight software', 'A. Banerjee', 'Software'],
  '1.6': ['Assembly, integration and test', 'J. Whitcombe', 'Integration and test'],
  '1.7': ['Program management', 'L. Moreau', 'Program office'],
};

// s, e: planned first and last month. slip(t): months behind plan at month t. Labor leaves: rate ($/hour),
// eff(t) (earned hours per actual hour), rf (actual rate / budgeted rate). Other leaves: cf (actual cost / earned).
// ack: share of the cost variance to date that the reported EAC admits (0 = EAC never updated).
const WP = [
  {wbs: '1.1.1', name: 'Requirements and architecture', evt: 'Milestone', s: 1, e: 8, slip: () => 0, ack: 1,
   leaves: [{el: 'Labor', bac: 2.4e6, rate: 124, eff: () => 1.0, rf: 1.0}]},
  {wbs: '1.1.2', name: 'Verification planning', evt: 'Percent complete', s: 6, e: 18, slip: () => 0.2, ack: 1,
   leaves: [{el: 'Labor', bac: 1.8e6, rate: 118, eff: () => 1.01, rf: 1.0}]},
  {wbs: '1.2.1', name: 'Primary structure design', evt: 'Milestone', s: 1, e: 9, slip: t => t >= 5 ? 0.9 : 0, ack: 1,
   late: {t: 11, hours: 172},   // planted: finished in October, still booking hours in November
   leaves: [{el: 'Labor', bac: 3.0e6, rate: 116, eff: () => 0.95, rf: 1.01}]},
  {wbs: '1.2.2', name: 'Structure fabrication', evt: 'Units complete', s: 8, e: 18, slip: () => 0.3, ack: 1,
   leaves: [{el: 'Labor', bac: 1.8e6, rate: 92, eff: () => 0.98, rf: 1.0}, {el: 'Material', bac: 3.0e6, cf: 1.01}]},
  {wbs: '1.3.1', name: 'Propulsion design', evt: 'Milestone', s: 1, e: 10, slip: () => 0.4, ack: 1,
   leaves: [{el: 'Labor', bac: 2.6e6, rate: 121, eff: () => 0.97, rf: 1.02}]},
  {wbs: '1.3.2', name: 'Valve and thruster procurement', evt: 'Milestone', s: 5, e: 14, ack: 1,
   slip: t => t < 7 ? 0 : Math.min(1.1, (t - 6) * 0.3),   // planted: the subcontracted valve is late
   leaves: [{el: 'Subcontract', bac: 5.6e6, cf: 1.0}]},
  {wbs: '1.4.1', name: 'Avionics design', evt: 'Percent complete', s: 1, e: 12, slip: () => 0.3, ack: 0.15,
   leaves: [{el: 'Labor', bac: 4.8e6, rate: 118, eff: t => 0.92 - 0.01 * t, rf: 1.07}]},   // planted: rate and efficiency overrun
  {wbs: '1.4.2', name: 'Avionics hardware', evt: 'Percent complete', s: 6, e: 20, slip: () => 0.4, ack: 0.1,
   leaves: [{el: 'Labor', bac: 2.0e6, rate: 104, eff: () => 0.86, rf: 1.06}, {el: 'Material', bac: 4.0e6, cf: 1.07}]},
  {wbs: '1.5.1', name: 'Flight software build 1', evt: 'Percent complete', s: 2, e: 12, slip: () => -0.4, ack: 1,
   leaves: [{el: 'Labor', bac: 4.0e6, rate: 127, eff: () => 1.04, rf: 0.99}]},
  {wbs: '1.5.2', name: 'Flight software build 2', evt: 'Percent complete', s: 10, e: 22, slip: () => 0, ack: 1,
   leaves: [{el: 'Labor', bac: 3.6e6, rate: 127, eff: () => 1.02, rf: 0.99}]},
  {wbs: '1.6.1', name: 'Integration planning and ground support equipment', evt: 'Percent complete', s: 4, e: 14, slip: () => 0.6, ack: 0,
   leaves: [{el: 'Labor', bac: 1.4e6, rate: 109, eff: () => 0.84, rf: 1.02}, {el: 'Material', bac: 0.8e6, cf: 1.10}]},   // planted: EAC never updated
  {wbs: '1.6.2', name: 'Assembly, integration and test', evt: 'Percent complete', s: 14, e: 24, slip: () => 0, ack: 1,
   leaves: [{el: 'Labor', bac: 3.8e6, rate: 109, eff: () => 1, rf: 1}]},
  {wbs: '1.7.1', name: 'Program management', evt: 'LOE', s: 1, e: 24, slip: () => 0, ack: 1,
   leaves: [{el: 'Labor', bac: 3.4e6, rate: 138, eff: () => 1.0, rf: 1.01}]},
  {wbs: '1.7.2', name: 'Travel and other direct costs', evt: 'LOE', s: 1, e: 24, slip: () => 0, ack: 1,
   leaves: [{el: 'ODC', bac: 0.4e6, cf: 0.97}]},
];

const rows = [], stat = {};
for (const wp of WP) for (const lf of wp.leaves) {
  const n = wp.e - wp.s + 1, loe = wp.evt === 'LOE', labor = lf.rate != null;
  const w = Array.from({length: n}, (_, k) => loe ? 1 : Math.sin(Math.PI * (k + 0.5) / n));
  const tot = w.reduce((a, b) => a + b);
  const bcws = Array(N + 1).fill(0);
  for (let k = 0, acc = 0; k < n; k++) { const v = k === n - 1 ? lf.bac - acc : Math.round(lf.bac * w[k] / tot / 100) * 100; bcws[wp.s + k] = v; acc += v; }
  const cum = []; for (let i = 0, c = 0; i <= N; i++) { c += bcws[i]; cum[i] = c / lf.bac; }
  const F = tau => tau <= 0 ? 0 : tau >= N ? 1 : cum[Math.floor(tau)] + (cum[Math.floor(tau) + 1] - cum[Math.floor(tau)]) * (tau - Math.floor(tau));
  let pc = 0, ac = 0;   // cumulative BCWP and ACWP
  const ca = wp.wbs.split('.').slice(0, 2).join('.');
  for (let t = 1; t <= N; t++) {
    let p = '', a = '', hs = '', hp = '', ha = '', eac = '', curP = 0, curA = 0;
    if (labor && bcws[t]) hs = Math.round(bcws[t] / lf.rate);
    if (t <= STATUS) {
      const target = loe ? cum[t] : Math.max(pc / lf.bac, F(t - wp.slip(t)));
      let earned = target >= 1 ? lf.bac - pc : Math.round((target * lf.bac - pc) / 100) * 100;
      if (earned < 0) earned = 0;
      let cost = 0, hours = 0;
      if (labor) {
        const eh = earned / lf.rate;
        hours = Math.round(eh / lf.eff(t) * wig(0.04)) + (wp.late && wp.late.t === t ? wp.late.hours : 0);
        cost = Math.round(hours * lf.rate * lf.rf * wig(0.01));
        if (earned || hours) { hp = Math.round(eh); ha = hours; }
      } else cost = Math.round(earned * lf.cf * wig(0.03) / 100) * 100;
      pc += earned; ac += cost; curP = earned; curA = cost;
      if (earned || cost || bcws[t]) { p = earned; a = cost; }
      const started = t >= wp.s || pc > 0;
      if (started) eac = pc >= lf.bac ? ac : Math.round((lf.bac + wp.ack * (ac - pc)) / 1000) * 1000;
    } else if (wp.s > STATUS && bcws[t]) eac = lf.bac;   // not started yet: the estimate is the budget
    if (bcws[t] || p !== '' && (p || a)) {
      rows.push([wp.wbs, wp.name, ca, CA[ca][0], CA[ca][1], CA[ca][2], lf.el, wp.evt, month(t), bcws[t], p, a, hs, hp, ha, eac]);
    }
    if (t === STATUS) {
      const s = stat[ca] = stat[ca] || {s: 0, p: 0, a: 0, bac: 0, eac: 0, cs: 0, cp: 0, ca: 0};
      s.s += cum[t] * lf.bac; s.p += pc; s.a += ac; s.eac += eac === '' ? lf.bac : eac; s.cs += bcws[t]; s.cp += curP; s.ca += curA;
    }
  }
  (stat[ca] = stat[ca] || {s: 0, p: 0, a: 0, bac: 0, eac: 0, cs: 0, cp: 0, ca: 0}).bac += lf.bac;
}

const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
const header = 'wbs,name,control_account,control_account_name,cam,obs,element,evt,period,bcws,bcwp,acwp,bcws_hours,bcwp_hours,acwp_hours,eac';
const csv = [header, ...rows.map(r => r.map(q).join(','))].join('\n') + '\n';
fs.writeFileSync(path.join(__dirname, 'dunlin-evm.csv'), csv);

const page = path.join(__dirname, '..', 'index.html');
if (fs.existsSync(page)) {
  const html = fs.readFileSync(page, 'utf8'), re = /(<script id="sample" type="text\/plain">)[\s\S]*?(<\/script>)/;
  if (!re.test(html)) throw new Error('index.html has no sample block');
  fs.writeFileSync(page, html.replace(re, (_, a, b) => `${a}\n${csv}${b}`));
}

// Independent cross-check of the page's own math (printed, never used by the page).
const T = {s: 0, p: 0, a: 0, bac: 0, eac: 0};
for (const [k, s] of Object.entries(stat)) {
  for (const f in T) T[f] += s[f];
  console.log(k.padEnd(4), CA[k][0].padEnd(32), 'CPI', (s.p / s.a).toFixed(3), 'SPI', (s.p / s.s).toFixed(3), 'CV', Math.round(s.p - s.a), 'SV', Math.round(s.p - s.s), 'BAC', s.bac, 'EAC', s.eac, '| cur CV', Math.round(s.cp - s.ca), 'SV', Math.round(s.cp - s.cs));
}
const tcpi = (T.bac - T.p) / (T.eac - T.a);
console.log(`rows ${rows.length}  bytes ${csv.length}`);
console.log(`TOTAL BCWS ${Math.round(T.s)} BCWP ${T.p} ACWP ${T.a} BAC ${T.bac} EAC ${T.eac}`);
console.log(`CPI ${(T.p / T.a).toFixed(4)} SPI ${(T.p / T.s).toFixed(4)} CV% ${((T.p - T.a) / T.p * 100).toFixed(2)} SV% ${((T.p - T.s) / T.s * 100).toFixed(2)} TCPI(EAC) ${tcpi.toFixed(4)} CPI-TCPI ${(T.p / T.a - tcpi).toFixed(4)}`);
