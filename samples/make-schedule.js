#!/usr/bin/env node
// Builds the invented "Dunlin-2 satellite bus" schedule sample. Every name, date and number here is made up.
// Run: node samples/make-schedule.js   (writes samples/schedule-dunlin.csv, .xml and .xer and samples/schedule-template.csv,
// and refreshes the copies inside schedule.html). The output is the same byte for byte on every run. It uses the page's own dates engine, so the file agrees with the page.
const fs = require('fs'), path = require('path'), assert = require('assert');

const page = path.join(__dirname, '..', 'schedule.html');
let html = fs.readFileSync(page, 'utf8');
const mod = {exports: {}};
new Function('module', html.match(/<script id="core">([\s\S]*?)<\/script>/)[1])(mod);   // this repo's own page, nothing else
const SH = mod.exports;

const START = SH.date('2026-01-05'), STATUS = SH.date('2026-11-30'), W0 = SH.wi(START), NOW = SH.wi(STATUS + 1) - W0;
const day = i => SH.dayOf(W0 + i);   // working-day index, counted from the project start -> day number

// T(key, name, baseline days, predecessors, resource, what happened)
//   d: days the task is really taking, hold: earliest start index it was held to, con/cdate: constraint,
//   at: [baseline, current] start index for a task with no predecessor, stale: a start date nobody updated.
const T = (key, name, bd, preds, res, o = {}) => ({key, name, bd, preds, res, kind: 'Task', ...o});
const M = (key, name, preds) => ({key, name, bd: 0, preds, res: '', kind: 'Milestone'});
const L = (key, name, bd, d) => ({key, name, bd, d, preds: 'ATP', res: 'Program office', kind: 'Level of effort'});

const GROUPS = [
  ['Program management', [
    M('ATP', 'Authority to proceed', ''),
    M('SRR', 'System requirements review', 'SE1, SE2'),
    M('PDR', 'Preliminary design review', 'ST2, ST3, PR5, AV1, AV3, FS2, SE3'),
    M('CDR', 'Critical design review', 'SE9, FS4'),
    M('TRR', 'Test readiness review', 'AI6, SE13'),
    M('PSR', 'Pre-ship review', 'AI10, SE15, AI11'),
    M('SHIP', 'Ship to launch site', 'AI15'),
    L('PM', 'Program management and control', 510, 530),
    L('QA', 'Quality and mission assurance', 510, 530),
  ]],
  ['Systems engineering', [
    T('SE1', 'Derive system requirements', 30, 'ATP', 'Systems'),
    T('SE2', 'Define the operations concept', 25, 'ATP', 'Systems'),
    T('SE3', 'Write interface control documents', 30, 'SE1', 'Systems', {d: 35}),
    T('SE4', 'Build the verification plan', 35, 'SRR', 'Systems'),
    T('SE6', 'Run coupled loads and thermal analysis', 50, 'PDR', 'Systems', {d: 55}),
    T('SE9', 'Prepare the critical design review package', 30, 'ST4, ST7, PR11, AV4, SE6', 'Systems', {d: 34}),
    T('SE10', 'Complete the thermal analysis report', 35, 'SE6, CDR', 'Systems'),
    T('SE11', 'Peer review the thermal analysis report', 10, 'SE10', 'Systems'),
    // planted: pinned to its contract date with nothing after it, so the two tasks feeding it carry negative float
    T('SE12', 'Deliver the interim design data package', 3, 'SE11', 'Systems', {con: 'Finish No Later Than', cdate: '2026-12-18'}),
    T('SE13', 'Update the risk register for the test phase', 10, '', '', {at: [370, 390]}),   // planted: no predecessor, no resources
    T('SE14', 'Write the operations handbook', 40, 'AI1, SE2', 'Systems'),                    // planted: no successor, so high float
    T('SE15', 'Close out the verification matrix', 15, 'AI10 FF, SE4', ''),                   // planted: no resources
  ]],
  ['Structures', [
    T('ST1', 'Design the primary structure', 40, 'SRR', 'Structures'),
    T('ST2', 'Analyse structural loads', 30, 'ST1', 'Structures', {d: 33}),
    T('ST3', 'Design the solar array deployment mechanism', 45, 'SRR', 'Structures'),
    T('ST4', 'Complete the detailed structure design', 50, 'PDR', 'Structures'),
    T('ST7', 'Detail the deployment mechanism', 60, 'PDR', 'Structures', {d: 66}),
    T('ST5', 'Procure structure panels and fittings', 44, 'ST4', 'Supply chain', {hold: 180, d: 70}),
    T('ST6', 'Machine and assemble the primary structure', 40, 'ST5, CDR', 'Structures'),
    T('ST8', 'Static load test of the structure', 15, 'ST6 FS-3d', 'Structures'),               // planted: a lead
    T('ST9', 'Build the deployment mechanism', 40, 'ST7, CDR', 'Structures', {d: 53}),
    T('ST10', 'Life test the deployment mechanism', 30, 'ST9 FS+5d', 'Structures'),             // planted: a lag
  ]],
  ['Propulsion', [
    T('PR1', 'Size the propulsion system', 30, 'SRR', 'Propulsion'),
    T('PR2', 'Write the valve procurement specification', 20, 'PR1', 'Propulsion'),
    T('PR5', 'Design the propellant tank mounts', 30, 'PR1', 'Propulsion'),
    T('PR3', 'Select a supplier and award the valve subcontract', 35, 'PR2', 'Supply chain', {d: 50}),   // the award ran 15 days late
    T('PR4', 'Valve subcontract: build and qualify the valves', 130, 'PR3', 'Valve subcontractor', {d: 135}),   // long, late and critical
    M('VALVE', 'Valves delivered', 'PR4'),
    T('PR6', 'Procure the propellant tank', 100, 'PDR', 'Supply chain', {d: 108}),
    T('PR10', 'Procure thrusters', 90, 'PDR', 'Supply chain'),
    T('PR11', 'Complete the propulsion detailed design', 50, 'PDR', 'Propulsion'),
    T('PR7', 'Assemble the propulsion module', 35, 'VALVE, PR6, PR10', 'Propulsion'),
    T('PR8', 'Proof and leak test the propulsion module', 15, 'PR7', 'Propulsion'),
    T('PR9', 'Deliver the propulsion module to integration', 5, 'PR8', 'Propulsion'),
  ]],
  ['Avionics', [
    T('AV1', 'Design the power distribution unit', 40, 'SRR', 'Avionics'),
    T('AV2', 'Design the flight computer board', 45, 'SRR', 'Avionics'),
    T('AV3', 'Breadboard test the flight computer', 30, 'AV2', 'Avionics'),
    T('AV4', 'Complete the avionics detailed design', 60, 'PDR', 'Avionics', {d: 70}),
    T('AV5', 'Procure electronic parts', 44, 'AV4', 'Supply chain', {hold: 185, d: 71}),
    T('AV12', 'Procure battery cells', 80, 'AV4', 'Supply chain', {d: 61}),                     // delivered early
    T('AV6', 'Build the flight computer', 40, 'AV5, CDR', 'Avionics'),
    T('AV7', 'Build and test the power distribution unit', 44, 'AV6 SS, AV5', 'Avionics'),
    // planted: a hard constraint, and a forecast start that nobody moved when the order was not placed
    T('AV8', 'Order harness connectors', 10, 'AV4, CDR', 'Supply chain', {con: 'Start No Later Than', cdate: '2026-12-15', hold: NOW, stale: 230}),
    T('AV9', 'Fabricate the flight harness', 40, 'AV8 FS+15d', 'Avionics'),                     // planted: a lag for connector lead time
    T('AV10', 'Test the flight computer', 20, 'AV6 FS-5d', 'Avionics'),                          // planted: a lead
    T('AV13', 'Lay up the solar arrays', 44, 'ST10, CDR', 'Avionics'),
    T('AV14', 'Deliver avionics to integration', 5, 'AV7, AV9, AV10, AV12', 'Avionics'),
  ]],
  ['Flight software', [
    T('FS1', 'Define software requirements', 30, 'SRR', 'Software'),
    T('FS2', 'Design the software architecture', 30, 'FS1', 'Software'),
    T('FS3', 'Build 1: boot and command handling', 44, 'FS2, PDR', 'Software', {d: 43}),
    T('FS4', 'Build 2: attitude control', 44, 'FS3', 'Software', {d: 42}),
    T('FS6', 'Set up the software test bench', 25, 'AV3', 'Software'),
    T('FS5', 'Build 3: fault protection and payload modes', 60, 'FS4', 'Software', {d: 85}),    // long and running over
    T('FS11', 'Write software test scripts', 44, 'FS4, FS6', 'Software', {d: 42}),              // finished early
    T('FS7', 'Hardware-in-the-loop testing', 44, 'FS5, FS11, AV10 SS', 'Software'),
    T('FS8', 'Software qualification test', 40, 'FS7', 'Software'),
    T('FS10', 'Write the software user manual', 15, 'FS5 FF', 'Software'),                      // planted: no successor, so high float
  ]],
  ['Assembly, integration and test', [
    T('AI1', 'Write integration procedures', 30, 'CDR, SE4', 'Integration and test', {d: 41}),
    T('AI2', 'Build and proof ground support equipment', 44, 'AI1, CDR', 'Integration and test'),
    T('AI3', 'Integrate structure and propulsion', 25, 'ST8, PR9, AI1, AI2', 'Integration and test'),
    T('AI4', 'Integrate avionics and harness', 30, 'AI3, AV14', 'Integration and test'),
    T('AI5', 'Install solar arrays and mechanisms', 20, 'AI4, AV13', 'Integration and test'),
    T('AI6', 'Load flight software and run the functional test', 20, 'AI5, FS8', 'Integration and test'),
    T('AI7', 'Vibration and shock test', 20, 'TRR', 'Integration and test'),
    T('AI8', 'Thermal vacuum test', 35, 'AI7', 'Integration and test'),
    T('AI9', 'Electromagnetic compatibility test', 15, 'AI8', 'Integration and test'),
    T('AI10', 'Post-test functional check and mass properties', 20, 'AI9', 'Integration and test'),
    T('AI11', 'Ground segment compatibility test', 10, 'AI6', 'Integration and test', {con: 'Must Finish On', cdate: '2027-10-29'}),   // planted: pinned to a booked slot
    T('AI13', 'Prepare the shipping container and logistics', 20, 'AI8 SS+25d', ''),            // planted: a lag, and no resources
    T('AI14', 'Pack the spacecraft for shipment', 15, 'PSR, AI13', 'Integration and test'),
    T('AI15', 'Transport to the launch site', 10, 'AI14', 'Integration and test'),
  ]],
];

// Row ids run down the file the way a scheduling tool numbers them.
const rows = []; let id = 0;
for (const [name, items] of GROUPS) {
  const sum = {id: ++id, name, kind: 'Summary', kids: items};
  rows.push(sum);
  for (const t of items) { t.id = ++id; t.links = SH.links(t.preds); rows.push(t); }
}
const items = rows.filter(r => r.kind !== 'Summary'), byKey = new Map(items.map(t => [t.key, t]));
for (const t of items) for (const p of t.links) assert(byKey.has(p.id), `${t.key} names an unknown predecessor ${p.id}`);

// One run of the page's forward pass with nothing started: baseline (planned days) or as it really went (real days and holds).
const CON = {'Finish No Later Than': 'FNLT', 'Must Finish On': 'MFO', 'Start No Later Than': 'SNLT'};
function plan(real) {
  const r = SH.forward(items.map(t => {
    const hold = real ? t.hold : null, at = t.at ? day(t.at[real ? 1 : 0]) : null;
    return {id: t.key, type: t.kind === 'Milestone' ? 'milestone' : t.kind === 'Task' ? 'task' : 'loe', dur: real ? t.d ?? t.bd : t.bd, preds: t.links, as: null, af: null,
      s: at, f: null, con: hold != null ? 'SNET' : CON[t.con] || null, cdate: hold != null ? day(hold) : t.cdate ? SH.date(t.cdate) : null};
  }), START - 1);
  return new Map([...r].map(([k, v]) => [k, {s: v.s - W0, f: v.f - W0}]));
}
const base = plan(false), went = plan(true);

// A milestone is dated on the last day of the work before it; a task starts on its first day and finishes on its last.
const dates = (t, v) => t.kind === 'Milestone' ? [day(v.f - 1), day(v.f - 1)] : [day(v.s), day(v.f - 1)];
for (const t of items) {
  const b = base.get(t.key), w = went.get(t.key);
  [t.bs, t.bf] = dates(t, b); [t.s, t.f] = dates(t, w);
  t.dur = w.f - w.s; t.bdur = t.bd;
  t.done = w.f <= NOW; t.going = !t.done && w.s < NOW;
  t.as = t.done || t.going ? t.s : null; t.af = t.done ? t.f : null;
  t.rem = t.done ? 0 : t.going ? w.f - NOW : t.dur;
  t.pct = t.dur ? Math.round((t.dur - t.rem) / t.dur * 100) : t.done ? 100 : 0;
}

const d = n => n == null ? '' : SH.iso(n);
const link = p => `${byKey.get(p.id).id}${p.type === 'FS' && !p.lag ? '' : p.type}${p.lag ? `${p.lag > 0 ? '+' : '-'}${Math.abs(p.lag)}d` : ''}`;
const HEAD = ['id', 'name', 'type', 'duration', 'baseline_duration', 'baseline_start', 'baseline_finish', 'start', 'finish', 'actual_start', 'actual_finish',
  'percent_complete', 'remaining_duration', 'predecessors', 'constraint_type', 'constraint_date', 'total_float', 'resources'];
function build(float) {
  const out = [HEAD];
  for (const r of rows) {
    if (r.kind === 'Summary') {
      const k = r.kids, lo = f => Math.min(...k.map(f)), hi = f => Math.max(...k.map(f)), started = k.filter(t => t.as != null);
      const s = lo(t => t.s), f = hi(t => t.f), bs = lo(t => t.bs), bf = hi(t => t.bf);
      out.push([r.id, r.name, 'Summary', SH.wi(f + 1) - SH.wi(s), SH.wi(bf + 1) - SH.wi(bs), d(bs), d(bf), d(s), d(f),
        started.length ? d(Math.min(...started.map(t => t.as))) : '', k.every(t => t.done) ? d(f) : '', '', '', '', '', '', '', '']);
    } else {
      const stale = r.stale != null && !r.as;
      out.push([r.id, r.name, r.kind, r.dur, r.bdur, d(r.bs), d(r.bf), d(stale ? day(r.stale) : r.s), d(stale ? day(r.stale + r.dur - 1) : r.f), d(r.as), d(r.af),
        r.pct, r.rem, r.links.map(link).join(', '), r.con || '', r.cdate || '', float ? float(r) : '', r.res]);
    }
  }
  return SH.csv(out).replace(/\r\n/g, '\n') + '\n';   // sample files use plain line feeds, like the rest of the repo
}

// Total float comes from the page's own passes over the file, so the file and the page agree on what is critical.
const first = SH.parse(build());
assert.deepEqual(first.errors, []);
const run = SH.forward(first.tasks, STATUS), tf = SH.floats(first.tasks, STATUS);
for (const t of items.filter(t => !t.done)) {
  const v = run.get(String(t.id)), w = went.get(t.key);
  assert.deepEqual([v.s - W0, v.f - W0], [w.s, w.f], `${t.key}: the file and the dates engine disagree`);
}
const text = build(r => r.done ? 0 : tf.get(String(r.id)));

const TEMPLATE = `id,name,type,duration,baseline_duration,baseline_start,baseline_finish,start,finish,actual_start,actual_finish,percent_complete,remaining_duration,predecessors,constraint_type,constraint_date,total_float,resources
1,Design phase,Summary,50,45,2026-01-05,2026-03-06,2026-01-05,2026-03-13,2026-01-05,,,,,,,,
2,Kickoff,Milestone,0,0,2026-01-05,2026-01-05,2026-01-05,2026-01-05,2026-01-05,2026-01-05,100,0,,,,0,
3,Write requirements,Task,20,20,2026-01-05,2026-01-30,2026-01-05,2026-01-30,2026-01-05,2026-01-30,100,0,2,,,0,Engineer
4,Build prototype,Task,20,15,2026-02-02,2026-02-20,2026-02-02,2026-02-27,2026-02-02,,50,10,3,,,0,Technician
5,Test prototype,Task,10,10,2026-02-23,2026-03-06,2026-03-02,2026-03-13,,,0,10,4FS+2d,Finish No Later Than,2026-03-20,3,Test engineer
6,Design review,Milestone,0,0,2026-03-06,2026-03-06,2026-03-13,2026-03-13,,,0,0,5,,,3,
`;
assert.deepEqual(SH.parse(TEMPLATE).errors, []);

// The story the sample has to tell. If an edit above breaks it, this stops the build before a file is written.
const data = SH.parse(text), res = SH.analyze(data, {status: STATUS}), c = Object.fromEntries(res.checks.map(k => [k.key, k]));
assert.deepEqual([data.errors, data.warnings], [[], []]);
assert.equal(SH.latest(data.tasks), STATUS, 'the latest actual date in the file is the status date, so the page opens on it');
assert.deepEqual(res.pop, {rows: rows.length, tasks: 70, complete: 29, incomplete: 41, milestones: 8, summaries: 7, loe: 2, links: res.pop.links});
const want = {logic: 'fail', leads: 'fail', lags: 'pass', types: 'pass', hard: 'fail', highfloat: 'pass', negfloat: 'fail', duration: 'pass',
  dates: 'fail', resources: 'fail', missed: 'fail', cptest: 'pass', cpli: 'fail', bei: 'fail'};
assert.deepEqual(Object.fromEntries(res.checks.map(k => [k.key, k.status])), want);
assert.deepEqual([c.leads.value, c.hard.tasks.length, c.highfloat.tasks.length, c.negfloat.value, c.duration.tasks.length, c.dates.value, c.resources.value, c.cptest.value], [2, 3, 2, 2, 2, 1, 3, 600]);

// ---- The same schedule as Microsoft Project XML and as Primavera P6 XER, written from the CSV rows so the three agree.
// Both use 8-hour days. The XER writes Planned Start and Finish as P6 would: the early dates of unstarted work, the actual dates once started.
// Project has no level-of-effort task type, so the XML leaves the two LOE rows out: they count toward no check. Its task IDs are the CSV ids,
// so they skip 9 and 10 where Project would renumber; its UIDs are different numbers, so the links show the page maps UIDs back to IDs.
const cells = SH.table(text).slice(1).map(r => Object.fromEntries(HEAD.map((k, i) => [k, r.cells[i]])));
const people = [...new Set(cells.map(r => r.resources).filter(Boolean))];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const at = (iso, hh) => iso && `${iso}T${hh}:00:00`, PT = n => `PT${n * 8}H0M0S`, el = (tag, v) => v === '' || v == null ? '' : `<${tag}>${v}</${tag}>`;
const MSCON = {'Must Finish On': 3, 'Start No Later Than': 5, 'Finish No Later Than': 7};
const kept = cells.filter(r => r.type !== 'Level of effort');
const uid = Object.fromEntries(kept.map((r, i) => [r.id, 100 + i]));
const xml = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<Project xmlns="http://schemas.microsoft.com/project">',
  '<SaveVersion>14</SaveVersion>', '<Name>Dunlin-2 satellite bus (invented sample)</Name>', '<ScheduleFromStart>1</ScheduleFromStart>', '<StartDate>2026-01-02T08:00:00</StartDate>',
  '<CalendarUID>1</CalendarUID>', '<MinutesPerDay>480</MinutesPerDay>', '<MinutesPerWeek>2400</MinutesPerWeek>', '<DaysPerMonth>20</DaysPerMonth>', `<StatusDate>${at(SH.iso(STATUS), '17')}</StatusDate>`,
  '<Calendars>', '<Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar>', '</Calendars>',
  '<Tasks>', '<Task><UID>0</UID><ID>0</ID><Name>Dunlin-2 satellite bus</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>',
  ...kept.map((r, i) => ['<Task>', el('UID', 100 + i), el('ID', r.id), el('Name', esc(r.name)), el('Type', 1), el('IsNull', 0), el('OutlineLevel', r.type === 'Summary' ? 1 : 2),
    el('Start', at(r.start, '08')), el('Finish', at(r.finish, '17')), el('Duration', PT(+r.duration)), el('DurationFormat', 7),
    el('Milestone', +(r.type === 'Milestone')), el('Summary', +(r.type === 'Summary')), el('PercentComplete', r.percent_complete),
    el('ActualStart', at(r.actual_start, '08')), el('ActualFinish', at(r.actual_finish, '17')), el('RemainingDuration', r.remaining_duration && PT(+r.remaining_duration)),
    el('ConstraintType', MSCON[r.constraint_type] ?? 0), el('CalendarUID', -1), el('ConstraintDate', at(r.constraint_date, '17')), el('TotalSlack', r.total_float && +r.total_float * 4800),
    ...SH.links(r.predecessors).map(p => `<PredecessorLink><PredecessorUID>${uid[p.id]}</PredecessorUID><Type>${['FF', 'FS', 'SF', 'SS'].indexOf(p.type)}</Type><CrossProject>0</CrossProject>`
      + `<LinkLag>${p.lag * 4800}</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`),
    `<Baseline><Number>0</Number>${el('Start', at(r.baseline_start, '08'))}${el('Finish', at(r.baseline_finish, '17'))}${el('Duration', PT(+r.baseline_duration))}<DurationFormat>7</DurationFormat></Baseline>`,
    '</Task>'].filter(Boolean).join('')),
  '</Tasks>', '<Resources>', ...people.map((n, i) => `<Resource><UID>${i + 1}</UID><ID>${i + 1}</ID><Name>${esc(n)}</Name></Resource>`), '</Resources>',
  '<Assignments>', ...kept.filter(r => r.resources && r.type !== 'Summary').map((r, i) => `<Assignment><UID>${i + 1}</UID><TaskUID>${uid[r.id]}</TaskUID><ResourceUID>${people.indexOf(r.resources) + 1}</ResourceUID></Assignment>`),
  '</Assignments>', '</Project>', ''].join('\n');

const hr = v => v === '' ? '' : String(+v * 8), stamp = (iso, hh) => iso && `${iso} ${hh}:00`;
const P6TYPE = {Task: 'TT_Task', Milestone: 'TT_FinMile', 'Level of effort': 'TT_LOE', Summary: 'TT_WBS'};
const P6CON = {'Must Finish On': 'CS_MEO', 'Start No Later Than': 'CS_MSOB', 'Finish No Later Than': 'CS_MEOB'};
const table = (name, fields, recs) => [`%T\t${name}`, `%F\t${fields.join('\t')}`, ...recs.map(r => `%R\t${r.join('\t')}`)];
const tid = r => 1000 + +r.id;
let n = 0;
const xer = ['ERMHDR\t20.12\t2026-11-30\tProject\tsample\tsample\tdbxDatabaseNoName\tProject Management\tUSD',
  ...table('PROJECT', ['proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'last_recalc_date'], [[1, 'DUNLIN-2', 1, '2026-01-02 08:00', stamp(SH.iso(STATUS + 1), '08')]]),
  ...table('CALENDAR', ['clndr_id', 'default_flag', 'clndr_name', 'clndr_type', 'day_hr_cnt', 'week_hr_cnt'], [[1, 'Y', 'Standard 5 day', 'CA_Base', 8, 40]]),
  ...table('RSRC', ['rsrc_id', 'rsrc_name', 'rsrc_short_name'], people.map((p, i) => [101 + i, p, p.toUpperCase().replace(/\W+/g, '')])),
  ...table('TASK', ['task_id', 'proj_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'complete_pct_type', 'phys_complete_pct', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt',
    'total_float_hr_cnt', 'target_start_date', 'target_end_date', 'early_start_date', 'early_end_date', 'act_start_date', 'act_end_date', 'cstr_type', 'cstr_date'],
  cells.map(r => [tid(r), 1, 1, r.id, r.name, P6TYPE[r.type], r.actual_finish ? 'TK_Complete' : r.actual_start ? 'TK_Active' : 'TK_NotStart', 'CP_Drtn', r.percent_complete,
    hr(r.duration), hr(r.remaining_duration), hr(r.total_float), stamp(r.actual_start || r.start, '08'), stamp(r.actual_finish || r.finish, '17'), stamp(r.start, '08'), stamp(r.finish, '17'),
    stamp(r.actual_start, '08'), stamp(r.actual_finish, '17'), P6CON[r.constraint_type] || '', stamp(r.constraint_date, '17')])),
  ...table('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'],
    cells.flatMap(r => SH.links(r.predecessors).map(p => [++n, tid(r), tid({id: p.id}), 1, 1, `PR_${p.type}`, p.lag * 8]))),
  ...table('TASKRSRC', ['taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id'], cells.filter(r => r.resources && r.type !== 'Summary').map((r, i) => [i + 1, tid(r), 1, 101 + people.indexOf(r.resources)])),
  '%E', ''].join('\n');

// The XML loads to the same 14 results as the CSV. The XER holds no baseline, as P6 writes it (planned dates follow the early dates of
// unstarted work), so it agrees on the ten checks that need none and says No data on 8, 11, 13 and 14. It names constraints its own way, so findings are compared by task.
const same = d => SH.analyze(d).checks.map(k => ({...k, tasks: k.tasks.map(t => [t.id, t.name])}));
const fromXml = SH.parse(xml), fromXer = SH.parse(xer), BASE = ['duration', 'missed', 'cpli', 'bei'];
assert.deepEqual([fromXml.errors, fromXml.warnings, fromXer.errors], [[], [], []]);
assert.deepEqual(same(fromXml), same(data));
assert.deepEqual(same(fromXer).filter(k => !BASE.includes(k.key)), same(data).filter(k => !BASE.includes(k.key)));
assert.deepEqual(same(fromXer).filter(k => BASE.includes(k.key)).map(k => k.status), ['na', 'na', 'na', 'na']);

fs.writeFileSync(path.join(__dirname, 'schedule-dunlin.xml'), xml);
fs.writeFileSync(path.join(__dirname, 'schedule-dunlin.xer'), xer);
fs.writeFileSync(path.join(__dirname, 'schedule-dunlin.csv'), text);
fs.writeFileSync(path.join(__dirname, 'schedule-template.csv'), TEMPLATE);
for (const [key, body] of [['sample-csv', text], ['template-csv', TEMPLATE]]) {
  const re = new RegExp(`(<script type="text/plain" id="${key}">)[\\s\\S]*?(</script>)`);
  assert(re.test(html), `schedule.html has no ${key} block`);
  html = html.replace(re, (_, a, b) => `${a}\n${body}${b}`);
}
fs.writeFileSync(page, html);

console.log(`${rows.length} rows: ${res.pop.tasks} tasks (${res.pop.complete} complete, ${res.pop.incomplete} incomplete), ${res.pop.links} relationships`);
console.log(`${res.passed} of 14 pass. ${SH.headline(res)}`);
for (const k of res.checks) console.log(`${String(k.n).padStart(2)} ${k.status.padEnd(5)} ${k.name}: ${k.show}. ${k.note}`);
if (process.argv.includes('--floats')) for (const t of items.filter(t => !t.done)) console.log(t.key.padEnd(6), String(tf.get(String(t.id))).padStart(5), d(t.s), d(t.f), t.name);
