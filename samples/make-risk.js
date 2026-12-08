#!/usr/bin/env node
// Builds the invented "Dunlin-2 satellite bus" risk samples. Every name, date and number here is made up.
// Run: node samples/make-risk.js   (writes samples/risk-dunlin-cost.csv, samples/risk-dunlin-schedule.csv and the two templates,
// and refreshes the copies inside risk.html). It runs the page's own engine, so the story checked below is the one the page shows.
const fs = require('fs'), path = require('path'), assert = require('assert');

const page = path.join(__dirname, '..', 'risk.html');
let html = fs.readFileSync(page, 'utf8');
const mod = {exports: {}};
new Function('module', html.match(/<script id="core">([\s\S]*?)<\/script>/)[1])(mod);   // this repo's own page, nothing else
const RK = mod.exports;

// Cost at the 30 November 2026 status date. The WBS and actuals follow the earned value sample (dunlin-evm.csv):
// actual cost to date, then low / most likely / high for the cost still to come, the element budget and the reported EAC.
const COST = [
  ['1.1.1', 'Requirements and architecture', 2352225, 0, 0, 0, 2400000, 2352225],
  ['1.1.2', 'Verification planning', 747545, 980000, 1060000, 1300000, 1800000, 1798000],
  ['1.2.1', 'Primary structure design', 3181007, 0, 0, 40000, 3000000, 3181007],
  ['1.2.2', 'Structure fabrication', 1255192, 3400000, 3650000, 4400000, 4800000, 4825000],
  ['1.3.1', 'Propulsion design', 2711649, 0, 0, 0, 2600000, 2711649],
  ['1.3.2', 'Valve and thruster procurement', 3574100, 1900000, 2100000, 3300000, 5600000, 5596000],
  ['1.4.1', 'Avionics design', 5816831, 350000, 450000, 800000, 4800000, 4976000],   // the reported EAC was never raised past the actuals
  ['1.4.2', 'Avionics hardware', 2040837, 4400000, 4900000, 6900000, 6000000, 6019000],
  ['1.5.1', 'Flight software build 1', 3775167, 50000, 80000, 200000, 4000000, 3824000],
  ['1.5.2', 'Flight software build 2', 207323, 3100000, 3400000, 4300000, 3600000, 3601000],
  ['1.6.1', 'Integration planning and ground support equipment', 1953315, 600000, 750000, 1100000, 2200000, 2200000],
  ['1.6.2', 'Assembly, integration and test', 0, 3400000, 3900000, 5800000, 3800000, 3800000],
  ['1.7.1', 'Program management', 1577756, 1850000, 1950000, 2300000, 3400000, 3419000],
  ['1.7.2', 'Travel and other direct costs', 177600, 200000, 220000, 270000, 400000, 394000],
];

// Schedule from the same status date: remaining working days low / most likely / high, and the logic still ahead.
const SCHED = [
  ['A10', 'Procure electronic parts', 15, 20, 35, ''],
  ['A11', 'Build the flight computer', 35, 40, 55, 'A10'],
  ['A12', 'Build and test the power distribution unit', 40, 44, 60, 'A11SS+10d, A10'],
  ['A13', 'Test the flight computer', 18, 20, 30, 'A11FS-5d'],
  ['A15', 'Order harness connectors', 8, 10, 15, ''],
  ['A14', 'Fabricate the flight harness', 35, 40, 50, 'A15FS+10d'],
  ['A16', 'Deliver avionics to integration', 4, 5, 8, 'A12, A13, A14'],
  ['S20', 'Procure structure panels and fittings', 10, 14, 25, ''],
  ['S21', 'Machine and assemble the primary structure', 35, 40, 55, 'S20'],
  ['S22', 'Static load test of the structure', 12, 15, 22, 'S21FS-3d'],
  ['S23', 'Build the deployment mechanism', 22, 26, 35, ''],
  ['S24', 'Life test the deployment mechanism', 25, 30, 45, 'S23FS+5d'],
  ['S25', 'Lay up the solar arrays', 40, 44, 60, 'S24'],
  ['P30', 'Valve subcontract: finish building and qualifying the valves', 25, 29, 60, ''],
  ['P31', 'Assemble the propulsion module', 26, 30, 40, 'P30'],
  ['P32', 'Proof and leak test the propulsion module', 12, 15, 25, 'P31'],
  ['P33', 'Deliver the propulsion module to integration', 4, 5, 7, 'P32'],
  ['F40', 'Build 3: fault protection and payload modes', 35, 39, 60, ''],
  ['F41', 'Hardware-in-the-loop testing', 40, 44, 65, 'F40, A13SS'],
  ['F42', 'Software qualification test', 35, 40, 55, 'F41'],
  ['F43', 'Write the software user manual', 12, 15, 20, 'F40FF+5d'],
  ['I50', 'Write integration procedures', 12, 14, 20, ''],
  ['I51', 'Build and proof ground support equipment', 40, 44, 55, 'I50'],
  ['I52', 'Integrate structure and propulsion', 18, 20, 30, 'S22, P33, I51'],
  ['I53', 'Integrate avionics and harness', 26, 30, 42, 'I52, A16'],
  ['I54', 'Install solar arrays and mechanisms', 18, 20, 28, 'I53, S25'],
  ['I55', 'Load flight software and run the functional test', 18, 20, 28, 'I54, F42'],
  ['I56', 'Vibration and shock test', 13, 15, 25, 'I55'],
  ['I57', 'Thermal vacuum test', 26, 30, 50, 'I56'],
  ['I58', 'Keep the clean room on standby for thermal vacuum', 35, 40, 45, 'I57SF'],
  ['I59', 'Electromagnetic compatibility test', 12, 15, 22, 'I57'],
  ['I60', 'Post-test functional check and mass properties', 13, 15, 22, 'I59'],
  ['I61', 'Close out the verification matrix', 12, 15, 20, 'I60FF'],
  ['I62', 'Prepare the shipping container and logistics', 18, 20, 25, 'I57SS+25d'],
  ['I63', 'Pack the spacecraft for shipment', 12, 15, 20, 'I60, I62'],
  ['I64', 'Transport to the launch site', 9, 10, 14, 'I63'],
  ['M99', 'Ship to launch site', 0, 0, 0, 'I64, I61'],
];

const csv = rows => rows.map(r => r.map(v => /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
const costText = csv([['wbs', 'name', 'actual', 'low', 'most_likely', 'high', 'budget', 'eac'], ...COST]);
const schedText = csv([['id', 'name', 'low', 'most_likely', 'high', 'predecessors'], ...SCHED]);
const COST_TEMPLATE = `wbs,name,actual,low,most_likely,high,budget,eac
1.1,Design,1200000,300000,400000,650000,1500000,1600000
1.2,Build,250000,1800000,2000000,2900000,2200000,2250000
1.3,Test,0,500000,600000,900000,600000,600000
`;
const SCHED_TEMPLATE = `id,name,low,most_likely,high,predecessors
1,Finish the design,8,10,15,
2,Order parts,10,15,25,1
3,Build the prototype,15,20,30,"1, 2SS+5d"
4,Test the prototype,8,10,18,3FS+2d
5,Write the test report,4,5,8,4FF+3d
6,Design review,0,0,0,"4, 5"
`;
for (const t of [COST_TEMPLATE, costText]) assert.deepEqual(RK.parseCost(t).errors, []);
for (const t of [SCHED_TEMPLATE, schedText]) assert.deepEqual(RK.parseSchedule(t).errors, []);

// The story the samples have to tell, at the page's defaults. If an edit above breaks it, this stops before a file is written.
const STATUS = RK.date('2026-11-30'), PLANNED = RK.date('2027-12-17'), opt = {n: 1e4, seed: 20261, rho: 0.3, dist: 'tri'};
const t0 = performance.now(), cr = RK.simCost(RK.parseCost(costText).items, opt), t1 = performance.now();
const sr = RK.simSchedule(RK.parseSchedule(schedText).tasks, opt), t2 = performance.now();
const cv = RK.costView(cr, 0.8), sv = RK.scheduleView(sr, STATUS, PLANNED, 0.8);
assert(cv.eacConf < 0.05 && cv.budgetConf < 0.05, 'the reported EAC and the budget sit at the foot of the S-curve');
assert(cv.pointConf > 0.02 && cv.pointConf < 0.3, 'the point estimate sits well below the median, as right-skewed estimates do');
assert(['1.4.2', '1.6.2'].includes(cv.drivers[0].e.wbs), 'avionics hardware or integration leads the variance');
assert(sv.plannedConf > 0.02 && sv.plannedConf < 0.3, 'the planned finish is possible but not likely');
assert(sv.detConf < sv.plannedConf, 'the most likely durations finish before the plan, and are even less likely');
assert(sv.crit.some(d => d.ci > 0.8 && d.ci < 0.95) && sv.crit.some(d => d.ci > 0.03 && d.ci < 0.2), 'parallel paths share the critical path');

fs.writeFileSync(path.join(__dirname, 'risk-dunlin-cost.csv'), costText);
fs.writeFileSync(path.join(__dirname, 'risk-dunlin-schedule.csv'), schedText);
fs.writeFileSync(path.join(__dirname, 'risk-cost-template.csv'), COST_TEMPLATE);
fs.writeFileSync(path.join(__dirname, 'risk-schedule-template.csv'), SCHED_TEMPLATE);
for (const [key, body] of [['cost-sample', costText], ['schedule-sample', schedText], ['cost-template', COST_TEMPLATE], ['schedule-template', SCHED_TEMPLATE]]) {
  const re = new RegExp(`(<script type="text/plain" id="${key}">)[\\s\\S]*?(</script>)`);
  assert(re.test(html), `risk.html has no ${key} block`);
  html = html.replace(re, (_, a, b) => `${a}\n${body}${b}`);
}
fs.writeFileSync(page, html);

console.log(RK.summary(cv, sv, {label: 'Dunlin-2 satellite bus (sample data, invented)'}));
console.log(`\nTimes on this machine: cost ${(t1 - t0).toFixed(0)} ms, schedule ${(t2 - t1).toFixed(0)} ms for ${opt.n} iterations.`);
if (process.argv.includes('--tasks')) for (const d of sv.crit) console.log(d.t.id.padEnd(4), (d.ci * 100).toFixed(1).padStart(6), d.sens.toFixed(2).padStart(6), d.t.name);
