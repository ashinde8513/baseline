// Tests for schedule.html: the core script block is pulled out of the page and run here, so the page stays one file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'schedule.html'), 'utf8');
const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(m => ({attrs: m[1], src: m[2]}));
const block = id => blocks.find(b => b.attrs.includes(`id="${id}"`));
const mod = {exports: {}};
new Function('module', block('core').src)(mod);   // this repo's own page; same realm, so deepStrictEqual can compare what it returns
const SH = mod.exports;

const D = s => SH.date(s);
const run = (csv, opt) => SH.analyze(SH.parse(csv), opt);
const check = (res, key) => res.checks.find(c => c.key === key);
const ids = c => c.tasks.map(t => t.id);

test('every script block compiles', () => {
  const code = blocks.filter(b => !/type="text\/plain"/.test(b.attrs));
  assert.ok(code.length >= 2, 'core and UI scripts are both present');
  for (const b of code) assert.doesNotThrow(() => new vm.Script(b.src));
});

test('working days skip weekends', () => {
  const fri = D('2026-11-27'), sat = fri + 1, mon = D('2026-11-30');
  assert.equal(SH.span(fri, mon), 1);                       // one working day after Friday, up to Monday
  assert.equal(SH.wi(sat), SH.wi(mon));                     // a weekend start means Monday
  assert.equal(SH.dayOf(SH.wi(mon)), mon);
  assert.equal(SH.span(mon, D('2026-12-04')), 4);           // Tue to Fri
  assert.equal(SH.wi(D('2026-12-04') + 1) - SH.wi(mon), 5); // a Monday-to-Friday task is 5 days long
  assert.equal(SH.span(D('2026-06-30'), D('2026-08-14')), 33);   // 23 working days in July 2026 + 10 in August
  assert.equal(SH.span(D('2026-08-14'), D('2026-07-31')), -10);
  assert.equal(SH.fmt(mon), '30 Nov 2026');
  assert.equal(SH.iso(mon), '2026-11-30');
});

test('durations', () => {
  const cases = {'12': 12, '12d': 12, '12 days': 12, '3w': 15, '1.5 wks': 7.5, '40h': 5, '-5d': -5, '10d?': 10, '2 mons': 40, '0': 0, '1,200h': 150};
  for (const [text, want] of Object.entries(cases)) assert.equal(SH.days(text), want, text);
  assert.equal(SH.days(''), null);
  assert.equal(SH.days('NA'), null);
  assert.ok(Number.isNaN(SH.days('soon')));
});

test('dates in the formats exports use', () => {
  const want = D('2026-11-30');
  assert.equal(want, Date.UTC(2026, 10, 30) / 864e5);
  for (const text of ['11/30/2026', '11/30/26', 'Mon 11/30/26', '30-Nov-26', '30 Nov 2026', 'Nov 30, 2026', 'November 30 2026', '30 Nov 2026 A', '30-Nov-26*',
    '2026-11-30T08:00:00', '11/30/26 8:00 AM', '30/11/2026'])
    assert.equal(SH.date(text), want, text);
  assert.equal(SH.date(''), null);
  assert.equal(SH.date('NA'), null);
  assert.ok(Number.isNaN(SH.date('2026-02-30')), 'no 30 February');
  assert.ok(Number.isNaN(SH.date('Febuary 3')));
});

test('numbers', () => {
  assert.equal(SH.num('$1,234.50'), 1234.5);
  assert.equal(SH.num('(12)'), -12);
  assert.equal(SH.num('45%'), 45);
  assert.equal(SH.num(''), null);
  assert.ok(Number.isNaN(SH.num('abc')));
});

test('predecessor lists', () => {
  assert.deepEqual(SH.links('12FS+5d, 14SS, 20FF-2d, 31').map(({id, type, lag}) => [id, type, lag]),
    [['12', 'FS', 5], ['14', 'SS', 0], ['20', 'FF', -2], ['31', 'FS', 0]]);
  assert.deepEqual(SH.links(' 12 fs + 5 days ;14ss; 7SF-1w').map(({id, type, lag}) => [id, type, lag]), [['12', 'FS', 5], ['14', 'SS', 0], ['7', 'SF', -5]]);
  assert.deepEqual(SH.links('A1000: FS 5d').map(({id, type, lag}) => [id, type, lag]), [['A1000', 'FS', 5]]);   // P6 detail style
  assert.deepEqual(SH.links(''), []);
  assert.ok(Number.isNaN(SH.links('12FS+50%')[0].lag), 'percent lags are reported, not guessed');
});

test('CSV and tab-separated text', () => {
  const rows = SH.table('id,name\r\n1,"Fit, check ""A"""\r\n\r\n2,Plain\n');
  assert.deepEqual(rows.map(r => r.n), [1, 2, 4]);          // the blank record is dropped, numbering is kept
  assert.equal(rows[1].cells[1], 'Fit, check "A"');
  assert.deepEqual(SH.table('id\tname\n1\tA, B\n')[1].cells, ['1', 'A, B']);
});

test('header aliases, task types and row-level errors', () => {
  const ok = SH.parse(['Task ID,Task Name,Summary,Type,Duration,Total Slack,% Complete,Resource Names,Predecessors',
    '1,Phase,Yes,,60d,,,,', '2,Kickoff,No,,0d,0d,100%,,', '3,Design,No,,10 days,5d,0.5,Engineer,2', '4,Oversight,No,Level of Effort,60d,0d,,PM,2', 'PROPSS,Valve kit,No,,3d,2d,,,3',
    '6,After,No,,2d,0d,,0,"PROPSS, 3FS+1d"'].join('\n'));
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.tasks.map(t => t.type), ['summary', 'milestone', 'task', 'loe', 'task', 'task']);
  const design = ok.tasks[2];
  assert.deepEqual([design.dur, design.tf, design.pct, design.res], [10, 5, 50, true]);
  assert.equal(ok.tasks[5].res, false, 'a resource cell of 0 means none');
  assert.deepEqual(ok.tasks[5].preds, [{id: 'PROPSS', type: 'FS', lag: 0}, {id: '3', type: 'FS', lag: 1}], 'an id ending in SS is not read as a link type');
  for (const k of ['id', 'name', 'summary', 'type', 'duration', 'total_float', 'percent_complete', 'resources', 'predecessors']) assert.ok(ok.cols.has(k), k);

  const bad = SH.parse('id,name,start,duration,predecessors\n1,A,Febuary 3,5,\n1,B,2026-02-03,5,\n,C,2026-02-03,5,\n4,D,2026-02-03,soon,4\n5,E,2026-02-03,5,99\n');
  assert.deepEqual(bad.errors.map(e => [e.row, e.col]), [[2, 'start'], [3, 'id'], [4, 'id'], [5, 'duration'], [5, 'predecessors']]);
  assert.match(bad.errors[0].msg, /"Febuary 3" is not a date/);
  assert.match(bad.errors[1].msg, /already used on row 2/);
  assert.match(bad.errors[4].msg, /lists itself/);
  assert.match(bad.warnings[0], /1 predecessor is not in the file: 99 \(row 6\)/);

  assert.match(SH.parse('name,duration\nA,5\n').errors[0].msg, /No id column/);
  assert.match(SH.parse('').errors[0].msg, /Nothing to read/);
  assert.match(SH.parse('id,name\n').errors[0].msg, /Only a header row/);
});

test('Microsoft Project and Primavera P6 link columns', () => {
  const preds = csv => { const d = SH.parse(csv); return {ids: d.tasks.map(t => t.id), links: d.tasks.at(-1).preds, warnings: d.warnings.filter(w => !/no type or summary column/.test(w))}; };
  // Project: Predecessors holds ID numbers, Unique ID Predecessors holds Unique ID numbers. The matching pair is read.
  assert.deepEqual(preds('Unique ID,Name,Duration,Predecessors,Unique ID Predecessors\n101,A,5 days,,\n102,B,5 days,1,101SS+2 days'),
    {ids: ['101', '102'], links: [{id: '101', type: 'SS', lag: 2}], warnings: []});
  assert.deepEqual(preds('ID,Unique ID,Name,Duration,Unique ID Predecessors\n1,101,A,5,\n2,102,B,5,101'),
    {ids: ['101', '102'], links: [{id: '101', type: 'FS', lag: 0}], warnings: []});
  assert.deepEqual(preds('ID,Unique ID,Name,Duration,Predecessors\n1,101,A,5,\n2,102,B,5,1').ids, ['1', '2']);
  // A pair that cannot match is called out, not read silently.
  assert.match(preds('Unique ID,Name,Duration,Predecessors\n101,A,5,\n102,B,5,1').warnings[0], /pairs the Unique ID column with the Predecessors column/);
  assert.match(preds('ID,Name,Duration,Unique ID Predecessors\n1,A,5,\n2,B,5,101').warnings[0], /pairs the ID column with the Unique ID Predecessors column/);
  // P6: Predecessor Details carries the type and lag, so it wins over the plain list of ids.
  assert.deepEqual(preds('Activity ID,Activity Name,Original Duration,Predecessors,Predecessor Details\nA1000,A,5d,,\nA1010,B,5d,A1000,\nA1020,C,5d,"A1000, A1010","A1000: FF -3d, A1010: SS 5.0d"'),
    {ids: ['A1000', 'A1010', 'A1020'], links: [{id: 'A1000', type: 'FF', lag: -3}, {id: 'A1010', type: 'SS', lag: 5}], warnings: []});
});

// Status date Tuesday 30 June 2026 for the fixtures below.
const LOGIC = ['id,name,duration,start,finish,actual_start,actual_finish,predecessors',
  '1,Start,0,2026-06-01,2026-06-01,2026-06-01,2026-06-01,',
  '2,Done,5,2026-06-01,2026-06-05,2026-06-01,2026-06-05,1',
  '3,A,10,2026-07-01,2026-07-14,,,2',
  '4,B,10,2026-07-15,2026-07-28,,,3FS+2d',
  '5,C,5,2026-07-08,2026-07-14,,,3SS+5d',
  '6,D,5,2026-07-22,2026-07-28,,,"4FF, 5FS-1d"',
  '7,E,5,2026-07-29,2026-08-04,,,6',
  '8,F,5,2026-07-01,2026-07-07,,,',
  '9,G,3,2026-07-01,2026-07-03,,,',
  '10,End,0,2026-07-28,2026-07-28,,,"6, 8"'].join('\n');

test('checks 1 to 4: logic, leads, lags, relationship types', () => {
  const res = run(LOGIC, {status: D('2026-06-30')});
  assert.deepEqual(res.pop, {rows: 10, tasks: 8, complete: 1, incomplete: 7, milestones: 2, summaries: 0, loe: 0, links: 6});
  const logic = check(res, 'logic');   // 7 has no successor, 8 no predecessor, 9 neither: 3 of 7 incomplete
  assert.deepEqual([logic.status, logic.show, ids(logic)], ['fail', '42.9%', ['7', '8', '9']]);
  assert.deepEqual(logic.tasks.map(t => t.why), ['No successor', 'No predecessor', 'No predecessor and no successor']);
  const leads = check(res, 'leads');   // 5FS-1d on task 6
  assert.deepEqual([leads.status, leads.show, ids(leads)], ['fail', '1', ['6']]);
  const lags = check(res, 'lags');     // 3FS+2d and 3SS+5d: 2 of 6 links
  assert.deepEqual([lags.status, lags.show, ids(lags)], ['fail', '33.3%', ['4', '5']]);
  const types = check(res, 'types');   // 4 of 6 links are finish-to-start
  assert.deepEqual([types.status, types.show, ids(types)], ['fail', '66.7%', ['5', '6']]);
});

// Twenty incomplete tasks so one offender is exactly the 5% limit.
const twenty = (edit = {}) => ['id,name,duration,baseline_duration,predecessors,constraint_type,constraint_date,total_float,resources',
  ...Array.from({length: 20}, (_, i) => {
    const r = {id: i + 1, name: `T${i + 1}`, duration: 10, baseline_duration: 10, predecessors: i ? i : '', constraint_type: 'As Soon As Possible', constraint_date: '', total_float: 0, resources: 'Tech', ...(edit[i + 1] || {})};
    return Object.values(r).join(',');
  })].join('\n');

test('checks 5 to 8 and 10: one offender in twenty sits on the 5% limit and passes, two fail', () => {
  const one = run(twenty({3: {constraint_type: 'Must Finish On', constraint_date: '2026-09-01', total_float: 45, baseline_duration: 45, resources: ''}, 4: {total_float: 44, baseline_duration: 44}}), {status: D('2026-06-30')});
  for (const key of ['hard', 'highfloat', 'duration']) assert.deepEqual([key, check(one, key).status, check(one, key).show, ids(check(one, key))], [key, 'pass', '5.0%', ['3']]);
  assert.equal(check(one, 'hard').tasks[0].why, 'Must Finish On, 1 Sep 2026');
  assert.deepEqual([check(one, 'resources').status, check(one, 'resources').show, ids(check(one, 'resources'))], ['fail', '1', ['3']]);
  assert.deepEqual([check(one, 'negfloat').status, check(one, 'negfloat').show], ['pass', '0']);

  const two = run(twenty({3: {constraint_type: 'Start No Later Than', total_float: 45, baseline_duration: 60}, 9: {constraint_type: 'Mandatory Start', total_float: 50, baseline_duration: '3w'}, 12: {total_float: -1}}), {status: D('2026-06-30')});
  for (const key of ['hard', 'highfloat']) assert.deepEqual([key, check(two, key).status, check(two, key).show, ids(check(two, key))], [key, 'fail', '10.0%', ['3', '9']]);
  assert.deepEqual([check(two, 'duration').show, ids(check(two, 'duration'))], ['5.0%', ['3']]);   // 15 days (3w) is not long
  assert.deepEqual([check(two, 'negfloat').status, check(two, 'negfloat').show, ids(check(two, 'negfloat'))], ['fail', '1', ['12']]);
  assert.equal(check(two, 'resources').status, 'pass');

  const tight = run(twenty({3: {total_float: 31, baseline_duration: 31}}), {status: D('2026-06-30'), limit: 30});   // the limit is editable
  assert.deepEqual([ids(check(tight, 'highfloat')), ids(check(tight, 'duration'))], [['3'], ['3']]);
});

const DATES = ['id,name,duration,baseline_finish,start,finish,actual_start,actual_finish',
  '1,On time,5,2026-06-10,2026-06-04,2026-06-10,2026-06-04,2026-06-10',
  '2,Late,5,2026-06-15,2026-06-11,2026-06-17,2026-06-11,2026-06-17',
  '3,Still going,10,2026-06-19,2026-06-10,2026-07-10,2026-06-10,',
  '4,Due today,5,2026-06-30,2026-06-24,2026-06-30,2026-06-24,2026-06-30',
  '5,Early,5,2026-07-15,2026-06-19,2026-06-25,2026-06-19,2026-06-25',
  '6,Future,22,2026-07-31,2026-07-01,2026-07-31,,',
  '7,No baseline,5,,2026-07-06,2026-07-10,,',
  '8,Stale forecast,6,2026-07-10,2026-06-25,2026-07-02,,',
  '9,Future actual,5,2026-07-10,2026-06-26,2026-07-02,2026-06-26,2026-07-02',
  '10,Delivery,0,2026-07-31,2026-08-14,2026-08-14,,'].join('\n');

test('checks 9, 11, 13 and 14: invalid dates, missed tasks, CPLI and BEI', () => {
  const res = run(DATES, {status: D('2026-06-30')});
  const dates = check(res, 'dates');   // 8 forecasts a start in the past with no actual; 9 reports a finish after the status date
  assert.deepEqual([dates.status, dates.show, ids(dates)], ['fail', '2', ['8', '9']]);
  assert.match(dates.tasks[0].why, /Forecast start 25 Jun 2026 is before the status date/);
  assert.match(dates.tasks[1].why, /Actual finish 2 Jul 2026 is after the status date/);
  const missed = check(res, 'missed');   // due by 30 June: 1, 2, 3, 4. Task 2 finished 2 working days late, 3 is not finished.
  assert.deepEqual([missed.status, missed.show, missed.note, ids(missed)], ['fail', '50.0%', '2 of 4 tasks due', ['2', '3']]);
  assert.equal(missed.tasks[0].why, 'Finished 17 Jun 2026, 2 working days after its baseline 15 Jun 2026');
  const bei = check(res, 'bei');   // finished by the status date: 1, 2, 4, 5 = 4. Due 4 plus 1 with no baseline finish = 5.
  assert.deepEqual([bei.status, bei.show, ids(bei)], ['fail', '0.80', ['3', '7']]);   // 3 is due and unfinished; 7 has no baseline finish, so it counts as due
  assert.equal(bei.value, 4 / 5);
  const cpli = check(res, 'cpli');   // 33 working days to the forecast finish, 10 after baseline: (33 - 10) / 33
  assert.deepEqual([cpli.status, cpli.show, ids(cpli)], ['fail', '0.70', ['10']]);
  assert.equal(cpli.value, 23 / 33);

  const onTime = run(DATES.replace('10,Delivery,0,2026-07-31', '10,Delivery,0,2026-08-14'), {status: D('2026-06-30')});
  assert.deepEqual([check(onTime, 'cpli').status, check(onTime, 'cpli').show], ['pass', '1.00']);
  const noBase = run(DATES.replace('10,Delivery,0,2026-07-31', '10,Delivery,0,'), {status: D('2026-06-30')});
  assert.deepEqual([check(noBase, 'cpli').status, check(noBase, 'cpli').note], ['na', 'Needs a baseline finish on the last task (10).']);
  assert.equal(SH.latest(SH.parse(DATES).tasks), D('2026-07-02'), 'default status date is the latest actual in the file');
});

// Status date Friday 26 June 2026, so work can start on Monday 29 June (index N).
const NET = ['id,name,duration,start,finish,predecessors',
  '1,Start,0,2026-06-29,2026-06-29,', '2,A,10,,,1', '3,B,5,,,2', '4,C,3,,,2SS+2d', '5,D,4,,,"3FF, 4"', '6,End,0,,,5'].join('\n');

test('forward pass, own float and the critical path test', () => {
  const status = D('2026-06-26'), N = SH.wi(D('2026-06-29')), data = SH.parse(NET);
  const at = r => Object.fromEntries([...r].map(([id, v]) => [id, [v.s - N, v.f - N]]));
  // A 0-10. B after A: 10-15. C starts 2 days after A starts: 2-5. D must finish with B (15) so starts at 11. End 15.
  assert.deepEqual(at(SH.forward(data.tasks, status)), {1: [0, 0], 2: [0, 10], 3: [10, 15], 4: [2, 5], 5: [11, 15], 6: [15, 15]});
  assert.deepEqual(Object.fromEntries(SH.floats(data.tasks, status)), {1: 0, 2: 0, 3: 0, 4: 6, 5: 0, 6: 0});   // only C has slack: 11 - 5

  const res = SH.analyze(data, {status});
  const cp = check(res, 'cptest');   // A is the first critical task; 600 more days on it push the end 600 days
  assert.deepEqual([cp.status, cp.show, cp.value], ['pass', '600 of 600 days', 600]);
  assert.match(cp.note, /Added 600 working days to task 2 \(A\)/);
  assert.match(check(res, 'highfloat').note, /computed with a 5-day calendar/);

  // Pin D with a hard constraint on the date logic already gives it: nothing shows until the stress test.
  const pinned = SH.analyze(SH.parse(NET.replace('predecessors', 'predecessors,constraint_type,constraint_date').replace('5,D,4,,,"3FF, 4"', '5,D,4,,,"3FF, 4",Must Finish On,2026-07-17')), {status});
  assert.deepEqual([check(pinned, 'cptest').status, check(pinned, 'cptest').show, ids(check(pinned, 'cptest'))], ['fail', '0 of 600 days', ['2']]);
  assert.deepEqual(ids(check(pinned, 'negfloat')), []);

  // File float wins over ours. A critical task with nothing after it defines the finish itself, so the test still passes.
  const loose = SH.analyze(SH.parse(NET.replace('predecessors', 'predecessors,total_float').replace('2,A,10,,,1', '2,A,10,,,1,3').replace('4,C,3,,,2SS+2d', '4,C,3,,,2SS+2d,0')), {status});
  assert.match(check(loose, 'cptest').note, /task 4 \(C\)/);   // extending C by 600: D waits for it, the end moves 594
  assert.deepEqual([check(loose, 'cptest').status, check(loose, 'cptest').value], ['pass', 594]);
});

test('start-to-finish links, progress and circular logic', () => {
  const status = D('2026-06-26'), N = SH.wi(D('2026-06-29'));
  const sf = SH.parse('id,name,duration,predecessors\n1,X,5,\n2,Y,3,1SF+4d\n');   // Y must finish 4 days after X starts: 4 - 3 = start at 1
  assert.deepEqual([...SH.forward(sf.tasks, status).values()].map(v => [v.s - N, v.f - N]), [[0, 5], [1, 4]]);

  const going = SH.parse(['id,name,duration,actual_start,actual_finish,percent_complete,predecessors',
    '1,Done,5,2026-06-15,2026-06-19,100,', '2,Going,10,2026-06-22,,50,1', '3,Next,5,,,,2'].join('\n'));
  // Done is fixed at its actual dates. Going has half of 10 days left after the status date. Next follows it.
  assert.deepEqual([...SH.forward(going.tasks, status).values()].map(v => [v.s - N, v.f - N]), [[-10, -5], [-5, 5], [5, 10]]);
  assert.deepEqual([...SH.forward(going.tasks, status, {2: 600}).values()].map(v => v.f - N), [-5, 605, 610]);

  const loop = SH.parse('id,name,duration,predecessors\n1,A,5,3\n2,B,5,1\n3,C,5,2\n4,D,5,\n');
  assert.equal(SH.forward(loop.tasks, status), null);
  const res = SH.analyze(loop, {status});
  assert.deepEqual([check(res, 'cptest').status, check(res, 'highfloat').status], ['na', 'na']);
  assert.match(check(res, 'cptest').note, /Circular logic involves tasks 1, 2, 3/);
});

test('a missing column is reported, never passed silently', () => {
  const res = run('id,name\n1,A\n2,B\n', {status: D('2026-06-30')});
  assert.deepEqual(res.checks.map(c => c.status), Array(14).fill('na'));
  assert.equal(check(res, 'logic').note, 'Needs a column named predecessors.');
  assert.equal(check(res, 'missed').note, 'Needs columns named baseline_finish and actual_finish.');
  assert.equal(check(res, 'resources').note, 'Needs a resources, cost or work column.');
  for (const c of res.checks) assert.ok(c.note.length > 10 && c.show === 'No data', c.name);
  assert.deepEqual([res.passed, res.failed, res.nodata], [0, 0, 14]);
  assert.equal(SH.headline(res), 'Every check with data passes. 14 checks could not run.');
});

test('summary text, findings export and the finish curve', () => {
  const res = run(DATES, {status: D('2026-06-30')});
  const text = SH.summary(res, 'test file');
  assert.match(text, /^Schedule health: DCMA 14-point check, test file\nStatus date 30 Jun 2026\n/);
  assert.match(text, /Fail    14 Baseline execution index: 0\.80 \(goal: 0\.95 or more\)\. 4 tasks complete ÷ 4 baselined to finish by 30 Jun 2026, plus 1 with no baseline finish\./);
  assert.match(text, /No data  1 Logic: Needs a column named predecessors\./);
  assert.match(text, /Fail    11 Missed tasks: 50\.0% \(goal: 5% or less\)\. 2 of 4 tasks due\.\n/, 'every line ends with a full stop');
  // Task 3 was due on 19 June and is still open, so the missing baseline on task 7 is not the cause: 3 of the 4 due are finished.
  assert.equal(SH.headline(res), 'Work is finishing behind the baseline (BEI 0.80) and the forecast finish is 10 working days late (CPLI 0.70).');
  assert.deepEqual(res.flagged.get('3'), [11, 14]);

  assert.equal(SH.csv([['id', 'why'], ['=1+1', 'say "hi", twice'], ['-5', '@cmd'], ['7', '-2 days']]), 'id,why\r\n\'=1+1,"say ""hi"", twice"\r\n-5,\'@cmd\r\n7,\'-2 days');

  // Tasks only (9): baseline finishes by month end, actual finishes to the status date, forecast after it.
  assert.deepEqual(SH.curve(SH.parse(DATES).tasks, D('2026-06-30')).map(m => [m.label, m.base, m.done, m.forecast]),
    [['Jun 2026', 4, 4, 4], ['Jul 2026', 8, null, 9]]);
});

test('the embedded sample matches samples/ and tells the planted story', () => {
  const sample = block('sample-csv').src.trim(), file = fs.readFileSync(path.join(root, 'samples', 'schedule-dunlin.csv'), 'utf8').trim();
  assert.equal(sample, file, 'run samples/make-schedule.js and paste its output into the page');
  assert.equal(block('template-csv').src.trim(), fs.readFileSync(path.join(root, 'samples', 'schedule-template.csv'), 'utf8').trim());
  const data = SH.parse(sample);
  assert.deepEqual(data.errors, []);
  assert.deepEqual(data.warnings, []);
  assert.equal(SH.latest(data.tasks), D('2026-11-30'), 'the page opens on the status date the sample was built for');
  const res = SH.analyze(data);
  const got = Object.fromEntries(res.checks.map(c => [c.key, c.status]));
  assert.deepEqual(got, {logic: 'fail', leads: 'fail', lags: 'pass', types: 'pass', hard: 'fail', highfloat: 'pass', negfloat: 'fail', duration: 'pass',
    dates: 'fail', resources: 'fail', missed: 'fail', cptest: 'pass', cpli: 'fail', bei: 'fail'});
  assert.equal(res.pop.tasks, 70);
  assert.equal(check(res, 'leads').value, 2);
  assert.equal(check(res, 'hard').tasks.length, 3);
  assert.equal(check(res, 'negfloat').value, 2);
  assert.equal(check(res, 'dates').value, 1);
  assert.equal(check(res, 'resources').value, 3);
  assert.ok(Math.abs(check(res, 'bei').value - 0.88) < 0.015, `BEI ${check(res, 'bei').value}`);
  assert.ok(Math.abs(check(res, 'cpli').value - 0.93) < 0.01, `CPLI ${check(res, 'cpli').value}`);
  assert.equal(check(res, 'cptest').value, 600);
  assert.ok(SH.parse(block('template-csv').src).errors.length === 0, 'the template parses');
});

// ---- Review fixes. Each fixture is small enough to work out by hand.
const FRI = D('2026-05-29');   // a status date on a Friday, so work can start on Monday 1 June 2026
const when = (r, id) => [SH.iso(SH.dayOf(r.get(id).s)), SH.iso(SH.dayOf(r.get(id).f - 1))];   // first and last working day

test('BEI names missing baselines when they drive the result', () => {
  // 1 and 2 were due and finished on time. Four unfinished tasks have no baseline finish, so each counts as due: 2 ÷ (2 + 4).
  const csv = ['id,name,baseline_finish,actual_finish', '1,A,2026-06-05,2026-06-05', '2,B,2026-06-12,2026-06-12', '3,C,,', '4,D,,', '5,E,,', '6,F,,'].join('\n');
  const res = run(csv, {status: D('2026-06-30')}), bei = check(res, 'bei');
  assert.deepEqual([bei.status, bei.show, ids(bei)], ['fail', '0.33', ['3', '4', '5', '6']]);
  assert.equal(bei.tasks[0].why, 'No baseline finish, so it counts as due');
  assert.equal(bei.brief, 'BEI is 0.33 because 4 tasks have no baseline finish');
  assert.equal(SH.headline(res), 'BEI is 0.33 because 4 tasks have no baseline finish.');
  // With the due work itself behind (1 of 2 finished, 1 ÷ 6), the usual wording stays and both kinds of task are listed.
  const behind = check(run(csv.replace('2,B,2026-06-12,2026-06-12', '2,B,2026-06-12,'), {status: D('2026-06-30')}), 'bei');
  assert.deepEqual([behind.show, behind.brief, ids(behind)], ['0.17', 'work is finishing behind the baseline (BEI 0.17)', ['2', '3', '4', '5', '6']]);
  // Work finished early does not hide a missed task. 1 was due and is done, 2 was due and is not, 3 finished ahead of its July baseline,
  // 4 has no baseline. BEI is 2 ÷ (2 + 1) = 0.67, and only 1 of the 2 due tasks is finished, so the missing baseline is not named as the cause.
  const early = check(run(['id,name,baseline_finish,actual_finish', '1,A,2026-06-05,2026-06-05', '2,B,2026-06-12,', '3,C,2026-07-15,2026-06-20', '4,D,,'].join('\n'), {status: D('2026-06-30')}), 'bei');
  assert.deepEqual([early.show, early.brief, ids(early)], ['0.67', 'work is finishing behind the baseline (BEI 0.67)', ['2', '4']]);
  // A finish after the status date does not count as finished, here or in the index: 20 tasks due in June all finish on 15 July,
  // and 1 task has no baseline. BEI is 0 ÷ 21, and the cause is the late work, not the one missing baseline.
  const late = ['id,name,baseline_finish,actual_finish', ...Array.from({length: 20}, (_, i) => `${i + 1},T${i + 1},2026-06-10,2026-07-15`), '21,No baseline,,'].join('\n');
  const lateBei = check(run(late, {status: D('2026-06-30')}), 'bei');
  assert.deepEqual([lateBei.show, lateBei.brief], ['0.00', 'work is finishing behind the baseline (BEI 0.00)']);
  // The 20 late finishes are listed as evidence, each with its date, and the task with no baseline follows.
  assert.equal(lateBei.tasks.length, 21);
  assert.equal(lateBei.tasks[0].why, 'Baselined to finish 10 Jun 2026, finished 15 Jul 2026, after the status date');
  assert.equal(behind.tasks[0].why, 'Baselined to finish 12 Jun 2026, not finished');
});

test('resources: no pass without durations, and one day is the line', () => {
  const none = check(run('id,name,resources\n1,A,\n2,B,Crew\n', {status: FRI}), 'resources');
  assert.deepEqual([none.status, none.note], ['na', 'Needs a duration column to tell which tasks last a day or more.']);
  const r = check(run('id,name,duration,resources\n1,One day,1d,\n2,Half day,4h,\n3,Crewed,5d,Crew\n', {status: FRI}), 'resources');
  assert.deepEqual([r.status, r.show, ids(r)], ['fail', '1', ['1']]);
});

test('a lag with no link type is finish-to-start', () => {
  const d = SH.parse('id,name,duration,predecessors\n1,A,5,\n2,B,5,\nB,C,5,\n5,D,5,\n7,E,5,\n8,F,5,"2,B,5,1+3d"\n9,G,5,7-2d\n10,H,5,"99+3d, 1+soon"\n');
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.tasks[5].preds, [{id: '2', type: 'FS', lag: 0}, {id: 'B', type: 'FS', lag: 0}, {id: '5', type: 'FS', lag: 0}, {id: '1', type: 'FS', lag: 3}]);
  assert.deepEqual(d.tasks[6].preds, [{id: '7', type: 'FS', lag: -2}]);
  assert.match(d.warnings[0], /2 predecessors are not in the file: 99\+3d \(row 9\), 1\+soon \(row 9\)/, 'an unknown id or an unreadable lag is not guessed at');
  // A minus needs a unit to be a lead: "1-20" is more likely the id of a task outside the file. A plus does not need one.
  const m = SH.parse('id,name,duration,predecessors\n1,A,5,\n2,B,5,1-20\n3,C,5,1+3\n4,D,5,1-2d\n5,E,5,1-20d\n');
  assert.deepEqual(m.tasks.slice(2).map(t => t.preds), [[{id: '1', type: 'FS', lag: 3}], [{id: '1', type: 'FS', lag: -2}], [{id: '1', type: 'FS', lag: -20}]]);
  assert.match(m.warnings[0], /^1 predecessor is not in the file: 1-20 \(row 3\)\./);
});

test('a failing value never prints the same as its goal', () => {
  const beiRows = (done, due) => ['id,baseline_finish,actual_finish', ...Array.from({length: due}, (_, i) => `${i + 1},2026-06-05,${i < done ? '2026-06-05' : ''}`)].join('\n');
  const b = check(run(beiRows(94, 99), {status: D('2026-06-30')}), 'bei');   // 94 ÷ 99 = 0.9494..., which rounds to the goal but fails
  assert.deepEqual([b.status, b.show, b.brief], ['fail', '0.949', 'work is finishing behind the baseline (BEI 0.949)']);
  const b4 = check(run(beiRows(9497, 10000), {status: D('2026-06-30')}), 'bei');   // 0.9497 is still 0.950 at three places, so it gets four
  assert.deepEqual([b4.status, b4.show], ['fail', '0.9497']);
  const exact = check(run(beiRows(19, 20), {status: D('2026-06-30')}), 'bei');   // 19 ÷ 20 is the goal itself
  assert.deepEqual([exact.status, exact.show], ['pass', '0.95']);
  // n links in a chain, the first ss of them start-to-start.
  const chain = (n, ss) => ['id,duration,predecessors', '1,5,', ...Array.from({length: n}, (_, i) => `${i + 2},5,${i + 1}${i < ss ? 'SS' : ''}`)].join('\n');
  const t = check(run(chain(299, 30), {status: FRI}), 'types');   // 269 ÷ 299 = 89.966...%
  assert.deepEqual([t.status, t.show, t.note, t.brief], ['fail', '89.97%', '269 of 299 relationships are finish-to-start', 'only 89.97% of relationships are finish-to-start']);
  const t90 = check(run(chain(10, 1), {status: FRI}), 'types');   // 9 of 10 is the goal itself
  assert.deepEqual([t90.status, t90.show], ['pass', '90.0%']);
  const pins = ['id,duration,constraint_type', ...Array.from({length: 819}, (_, i) => `${i + 1},5,${i < 41 ? 'Must Start On' : ''}`)].join('\n');
  const h = check(run(pins, {status: FRI}), 'hard');   // 41 ÷ 819 = 5.006...%
  assert.deepEqual([h.status, h.show, h.brief], ['fail', '5.01%', '5.01% of incomplete tasks are pinned by hard constraints']);
});

test('blank total float is counted out loud', () => {
  const res = run('id,duration,total_float\n1,5,0\n2,5,\n3,5,\n', {status: FRI});
  assert.equal(check(res, 'highfloat').note, '0 of 3 incomplete tasks. 2 incomplete tasks have no total float in the file and could not be judged.');
  assert.equal(check(res, 'negfloat').note, '0 of 3 incomplete tasks. 2 incomplete tasks have no total float in the file and could not be judged.');
  assert.equal(check(run('id,duration,total_float\n1,5,0\n2,5,3\n', {status: FRI}), 'negfloat').note, '0 of 2 incomplete tasks.');
});

test('circular logic names the loop, not the tasks after it', () => {
  // 1 and 2 wait on each other. 3 follows 2 and 4 follows 3: held up by the loop, but not in it.
  const loop = SH.parse('id,duration,predecessors\n1,5,2\n2,5,1\n3,5,2\n4,5,3\n');
  assert.deepEqual(SH.order(loop.tasks).cycle, ['1', '2']);
  assert.equal(check(SH.analyze(loop, {status: FRI}), 'cptest').note, 'Circular logic involves tasks 1, 2. Break the loop first.');
});

test('the finish curve stays near the status date', () => {
  const status = D('2026-06-15');
  // A placeholder finish in 9999 stops 30 years after the status month: June 2026 to June 2056 is 361 months.
  const far = SH.curve(SH.parse('id,baseline_finish,finish\n1,2026-06-30,9999-12-31\n').tasks, status);
  assert.deepEqual([far.length, far[0].label, far.at(-1).label], [361, 'Jun 2026', 'Jun 2056']);
  // A start typed as 1900 begins 20 years before the status month: June 2006 to June 2026 is 241 months.
  const old = SH.curve(SH.parse('id,start,baseline_finish,finish\n1,1900-01-01,2026-06-30,2026-06-30\n').tasks, status);
  assert.deepEqual([old.length, old[0].label, old.at(-1).label], [241, 'Jun 2006', 'Jun 2026']);
});

test('a file with nothing to mark summary rows says so', () => {
  const w = SH.parse('id,name,duration\n1,A,5\n').warnings;
  assert.equal(w.length, 1);
  assert.match(w[0], /no type or summary column, so every row counts as a task or a milestone\. Summary rows in the export then distort every percentage: add a Summary column or remove them\./);
  assert.deepEqual(SH.parse('id,name,type,duration\n1,A,,5\n').warnings, []);
  assert.deepEqual(SH.parse('id,name,summary,duration\n1,A,No,5\n').warnings, []);
});

test('a leading blank line, a byte order mark, and the formula guard', () => {
  assert.deepEqual(SH.parse('\n\nid\tname\tduration\n1\tA, with a comma\t5\n').tasks.map(t => [t.row, t.id, t.name, t.dur]), [[4, '1', 'A, with a comma', 5]]);
  assert.deepEqual(SH.table('﻿id,name\n1,A\n')[0].cells, ['id', 'name']);
  assert.deepEqual(SH.parse('﻿id,name\n1,A\n').errors, [], 'the mark is not read as part of the id header');
  assert.equal(SH.csv([['\t=1+1', '\rcmd', 'a\tb']]), '\'\t=1+1,"\'\rcmd",a\tb');
});

test('dates with slashes and dashes', () => {
  const nov30 = D('2026-11-30');
  for (const s of ['2026/11/30', '11-30-2026', '30-11-2026', '11.30.2026', '30.11.2026']) assert.equal(D(s), nov30, s);
  assert.equal(D('3.4.26'), D('2026-03-04'), 'dotted dates are month first, and a two-digit year is 20xx');
  assert.ok(Number.isNaN(D('11-30-26')), 'a dashed date needs a four-digit year');
});

test('boundaries: forecast and actual dates against the status date', () => {
  // Status Wednesday 10 June 2026. A forecast on the status date is fine, the day before is not. An actual on it is fine, the day after is not.
  const res = run(['id,start,finish,actual_start,actual_finish', 'T1,2026-06-10,2026-06-10,,', 'T2,2026-06-09,2026-06-20,,', 'T3,,2026-06-09,2026-06-01,',
    'T4,,2026-06-10,2026-06-01,', 'T5,,,2026-06-10,2026-06-10', 'T6,,,2026-06-11,', 'T7,,,2026-06-01,2026-06-11'].join('\n'), {status: D('2026-06-10')});
  const dates = check(res, 'dates');
  assert.deepEqual([dates.show, dates.note, ids(dates)], ['4', '4 of 7 tasks', ['T2', 'T3', 'T6', 'T7']]);
  assert.deepEqual(dates.tasks.map(t => t.why), ['Forecast start 9 Jun 2026 is before the status date with no actual start', 'Forecast finish 9 Jun 2026 is before the status date with no actual finish',
    'Actual start 11 Jun 2026 is after the status date', 'Actual finish 11 Jun 2026 is after the status date']);
});

test('boundaries: CPLI of exactly 0.95, and the pin to a hard constraint date', () => {
  // Status Monday 1 June. A forecast finish on Monday 29 June is 20 working days out; the baseline is one working day earlier: (20 − 1) ÷ 20.
  const at = bf => check(run(`id,finish,baseline_finish\nL,2026-06-29,${bf}\n`, {status: D('2026-06-01')}), 'cpli');
  assert.deepEqual([at('2026-06-26').status, at('2026-06-26').show, at('2026-06-26').value], ['pass', '0.95', 19 / 20]);
  assert.deepEqual([at('2026-06-25').status, at('2026-06-25').show], ['fail', '0.90']);
  // The baseline says on time, but the task must finish on Wednesday 24 June: 2 working days late against the date that binds, (20 − 2) ÷ 20.
  const pin = check(run('id,finish,baseline_finish,constraint_type,constraint_date\nL,2026-06-26,2026-06-26,Must Finish On,2026-06-24\n', {status: FRI}), 'cpli');
  assert.deepEqual([pin.status, pin.show], ['fail', '0.90']);
  assert.match(pin.note, /2 working days after its constraint date of 24 Jun 2026/);
  const soft = check(run('id,finish,baseline_finish,constraint_type,constraint_date\nL,2026-06-26,2026-06-26,Finish No Earlier Than,2026-06-24\n', {status: FRI}), 'cpli');
  assert.deepEqual([soft.status, soft.show], ['pass', '1.00'], 'a soft constraint does not replace the baseline');
});

test('engine: constraints move dates the way a scheduling tool would', () => {
  // A takes Monday 1 to Friday 5 June. B (3 days) follows it, so by logic alone it runs Monday 8 to Wednesday 10 June.
  const net = (con, day) => SH.parse(`id,duration,predecessors,constraint_type,constraint_date\nA,5,,,\nB,3,A,${con},${day}\n`);
  const b = (con, day) => when(SH.forward(net(con, day).tasks, FRI), 'B');
  assert.deepEqual(when(SH.forward(net('', '').tasks, FRI), 'A'), ['2026-06-01', '2026-06-05']);
  assert.deepEqual(b('', ''), ['2026-06-08', '2026-06-10']);
  assert.deepEqual(b('Start No Earlier Than', '2026-06-15'), ['2026-06-15', '2026-06-17'], 'held back a week');
  assert.deepEqual(b('Start No Earlier Than', '2026-06-03'), ['2026-06-08', '2026-06-10'], 'an earlier date changes nothing');
  assert.deepEqual(b('Must Start On', '2026-06-03'), ['2026-06-03', '2026-06-05'], 'pinned ahead of its logic');
  assert.deepEqual(b('Must Start On', '2026-06-15'), ['2026-06-15', '2026-06-17'], 'pinned after its logic');
  // B must finish by Friday 5 June, so it must start Wednesday 3 June, so A must finish Tuesday 2 June: three working days before it can.
  for (const [con, day] of [['Finish No Later Than', '2026-06-05'], ['Start No Later Than', '2026-06-03']]) {
    const res = SH.analyze(net(con, day), {status: FRI}), neg = check(res, 'negfloat');
    assert.deepEqual([res.float.get('A'), res.float.get('B')], [-3, 0], con);
    assert.deepEqual([neg.status, neg.show, ids(neg), neg.tasks[0].why], ['fail', '1', ['A'], '−3 working days of float'], con);
  }
});

test('engine: the critical path test tolerance and a start-to-start trap', () => {
  // A (float 0) and B both drive Z. B finishes one day after A, so stretching A by 20 days moves the finish by 19: exactly 95%.
  const net = b => `id,duration,predecessors,total_float\nA,5,,0\nB,${b},,5\nZ,2,"A,B",1\n`;
  const just = check(run(net(6), {status: FRI, add: 20}), 'cptest');
  assert.deepEqual([just.status, just.show, just.value], ['pass', '19 of 20 days', 19]);
  const under = check(run(net(7), {status: FRI, add: 20}), 'cptest');   // B finishes two days after A: the finish moves 18
  assert.deepEqual([under.status, under.show, ids(under)], ['fail', '18 of 20 days', ['A']]);
  // B is tied to A's start only, so nothing waits for A to finish: stretching A moves nothing.
  const ss = check(run('id,duration,predecessors\nA,5,\nB,5,A SS\nZ,2,B\n', {status: FRI}), 'cptest');
  assert.deepEqual([ss.status, ss.show, ids(ss)], ['fail', '0 of 600 days', ['A']]);
  assert.match(ss.note, /The project finish \(task Z\) moved 0\./);
});

test('parse details: hammock, milestones, progress from a forecast finish, and summaries', () => {
  const d = SH.parse('id,name,type,duration\n1,Support,Hammock,40\n2,Gate,Finish Milestone,5\n3,Work,,5\n');
  assert.deepEqual(d.tasks.map(t => [t.type, t.dur]), [['loe', 40], ['milestone', 0], ['task', 5]]);
  // Started Monday 25 May, forecast to finish Wednesday 3 June: three working days are left after the status date, whatever the 20-day duration says.
  const going = SH.parse('id,duration,finish,actual_start,predecessors\nP,20,2026-06-03,2026-05-25,\nQ,2,,,P\n');
  const r = SH.forward(going.tasks, FRI);
  assert.deepEqual([when(r, 'P'), when(r, 'Q')], [['2026-05-25', '2026-06-03'], ['2026-06-04', '2026-06-05']]);
  // The summary row ends last, but the last activity is task T, which is on time against its own baseline.
  const cpli = check(run('id,type,finish,baseline_finish\nS,Summary,2026-12-31,2026-06-26\nT,,2026-06-26,2026-06-26\n', {status: FRI}), 'cpli');
  assert.deepEqual([cpli.status, cpli.show], ['pass', '1.00']);
  assert.match(cpli.note, /forecast finish of task T on 26 Jun 2026/);
});

// ---- Microsoft Project XML and Primavera P6 XER. Units are chosen so every conversion can be checked by hand.
const pick = t => ({id: t.id, name: t.name, type: t.type, dur: t.dur, rem: t.rem, bdur: t.bdur, tf: t.tf, pct: t.pct, con: t.con, hard: t.hard, res: t.res,
  s: t.s == null ? null : SH.iso(t.s), f: t.f == null ? null : SH.iso(t.f), as: t.as == null ? null : SH.iso(t.as), af: t.af == null ? null : SH.iso(t.af),
  bs: t.bs == null ? null : SH.iso(t.bs), bf: t.bf == null ? null : SH.iso(t.bf), cdate: t.cdate == null ? null : SH.iso(t.cdate), preds: t.preds});
const lineOf = (text, s) => text.split(/\r?\n/).findIndex(l => l.includes(s)) + 1;
const stopMsg = text => { const d = SH.parse(text); assert.equal(d.tasks.length, 0); return d.errors[0].msg; };
const project = (tasks, head = '') => `<Project>${head}<Tasks>${tasks.join('\n')}</Tasks></Project>`;
const XER_NOTE = /^An XER file holds no baseline the page can use: P6 sets the Planned Start and Planned Finish of an unstarted activity to its early dates/;

// A 7-hour day: MinutesPerDay 420, so a day is PT7H and 4200 tenths of a minute. UIDs are 21 to 25; the IDs Project shows are 1 to 4.
const MSPDI = ['﻿<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<!-- saved by hand -->', '<Project xmlns="http://schemas.microsoft.com/project">',
  '<MinutesPerDay>420</MinutesPerDay><CalendarUID>1</CalendarUID><StatusDate>2026-06-30T17:00:00</StatusDate>', '<Tasks>',
  '<Task><UID>0</UID><ID>0</ID><Name>Whole project</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>',
  '<Task><UID>21</UID><ID>1</ID><Name>Phase</Name><OutlineLevel>1</OutlineLevel><Summary>1</Summary><Duration>PT210H0M0S</Duration></Task>',
  '<Task><UID>22</UID><ID>2</ID><Name>Kickoff</Name><Milestone>1</Milestone><Duration>PT0H0M0S</Duration><Start>2026-06-01T08:00:00</Start><Finish>2026-06-01T08:00:00</Finish>'
    + '<ActualStart>2026-06-01T08:00:00</ActualStart><ActualFinish>2026-06-01T08:00:00</ActualFinish><PercentComplete>100</PercentComplete></Task>',
  '<Task>', '  <UID>23</UID><ID>3</ID><Name>Design &amp; build</Name><Duration>PT21H0M0S</Duration><RemainingDuration>PT10H30M0S</RemainingDuration><PercentComplete>50</PercentComplete>',
  '  <Start>2026-06-29T08:00:00</Start><Finish>2026-07-02T17:00:00</Finish><ActualStart>2026-06-29T08:00:00</ActualStart><CalendarUID>-1</CalendarUID>',
  '  <ConstraintType>7</ConstraintType><ConstraintDate>2026-07-10T17:00:00</ConstraintDate><TotalSlack>8400</TotalSlack>',
  '  <PredecessorLink><PredecessorUID>22</PredecessorUID><Type>1</Type><LinkLag>4200</LinkLag><LagFormat>7</LagFormat></PredecessorLink>',
  '  <Baseline><Number>1</Number><Start>2026-01-01T08:00:00</Start><Finish>2026-01-01T17:00:00</Finish><Duration>PT7H0M0S</Duration></Baseline>',
  '  <Baseline><Number>0</Number><Start>2026-06-02T08:00:00</Start><Finish>2026-06-04T17:00:00</Finish><Duration>PT21H0M0S</Duration></Baseline>', '</Task>',
  '<Task><UID>24</UID><ID>4</ID><Name><![CDATA[Test <rig>]]></Name><Duration>PT14H0M0S</Duration><ConstraintType>0</ConstraintType><TotalSlack>0</TotalSlack>',
  '  <PredecessorLink><PredecessorUID>23</PredecessorUID><Type>3</Type><LinkLag>-2100</LinkLag><LagFormat>7</LagFormat></PredecessorLink>',
  '  <PredecessorLink><PredecessorUID>23</PredecessorUID><Type>0</Type></PredecessorLink><PredecessorLink><PredecessorUID>22</PredecessorUID><Type>2</Type></PredecessorLink></Task>',
  '<Task><UID>25</UID><ID>5</ID><IsNull>1</IsNull></Task>', '</Tasks>',
  '<Resources><Resource><UID>0</UID></Resource><Resource><UID>1</UID><Name>Rig crew</Name></Resource></Resources>',
  '<Assignments><Assignment><TaskUID>23</TaskUID><ResourceUID>1</ResourceUID></Assignment><Assignment><TaskUID>24</TaskUID><ResourceUID>-65535</ResourceUID></Assignment></Assignments>',
  '</Project>'].join('\r\n');

test('Project XML: each field, in working days of the file\'s own length', () => {
  const d = SH.parse(MSPDI);
  assert.deepEqual([d.errors, d.warnings, d.format, SH.iso(d.status)], [[], [], 'mspdi', '2026-06-30']);
  assert.deepEqual(d.tasks.map(t => [t.id, t.type]), [['1', 'summary'], ['2', 'milestone'], ['3', 'task'], ['4', 'task']], 'tasks go by ID; the project summary task and null rows are left out');
  assert.equal(d.tasks[0].dur, 30);   // 210 hours ÷ 7
  // 21 h ÷ 7 = 3 d; 10 h 30 min = 630 min ÷ 420 = 1.5 d; slack 8400 ÷ 4200 = 2 d; lag 4200 ÷ 4200 = 1 d; baseline 0 wins over baseline 1; UID 22 is ID 2.
  assert.deepEqual(pick(d.tasks[2]), {id: '3', name: 'Design & build', type: 'task', dur: 3, rem: 1.5, bdur: 3, tf: 2, pct: 50, con: 'FNLT', hard: true, res: true,
    s: '2026-06-29', f: '2026-07-02', as: '2026-06-29', af: null, bs: '2026-06-02', bf: '2026-06-04', cdate: '2026-07-10', preds: [{id: '2', type: 'FS', lag: 1}]});
  // -2100 ÷ 4200 = -0.5 d. An assignment to a resource with no name does not count.
  assert.deepEqual(pick(d.tasks[3]), {id: '4', name: 'Test <rig>', type: 'task', dur: 2, rem: null, bdur: null, tf: 0, pct: null, con: null, hard: false, res: false,
    s: null, f: null, as: null, af: null, bs: null, bf: null, cdate: null, preds: [{id: '3', type: 'SS', lag: -0.5}, {id: '3', type: 'FF', lag: 0}, {id: '2', type: 'SF', lag: 0}]});
  assert.equal(d.tasks[2].row, 9, 'a task\'s row is the line its <Task> starts on');
  for (const k of ['resources', 'total_float', 'baseline_start', 'baseline_finish', 'baseline_duration', 'constraint_type']) assert.ok(d.cols.has(k), k);
  assert.equal(SH.analyze(d).status, SH.date('2026-06-30'), 'the status date saved in the file is used');
});

test('Project XML: what the page cannot represent is named, task by task', () => {
  const d = SH.parse(project([
    '<Task><UID>1</UID><ID>1</ID><Name>Pour</Name><Duration>PT40H0M0S</Duration><Start>2026-06-29T08:00:00</Start><ActualStart>2026-06-29T08:00:00</ActualStart></Task>',
    '<Task><UID>6</UID><ID>2</ID><Name>Cure</Name><Duration>PT120H0M0S</Duration><DurationFormat>8</DurationFormat><Start>2026-07-01T08:00:00</Start><Finish>2026-07-07T17:00:00</Finish>'
      + '<Baseline><Number>0</Number><Start>2026-07-01T08:00:00</Start><Finish>2026-07-03T17:00:00</Finish><Duration>PT72H0M0S</Duration><DurationFormat>8</DurationFormat></Baseline></Task>',
    '<Task><UID>7</UID><ID>3</ID><Name>Strip</Name><Duration>PT8H0M0S</Duration><CalendarUID>3</CalendarUID><ConstraintType>9</ConstraintType>',
    '<PredecessorLink><PredecessorUID>6</PredecessorUID><Type>1</Type><LinkLag>500</LinkLag><LagFormat>19</LagFormat></PredecessorLink>',
    '<PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>28800</LinkLag><LagFormat>8</LagFormat></PredecessorLink>',
    '<PredecessorLink><PredecessorUID>1</PredecessorUID><Type>7</Type></PredecessorLink>',
    '<PredecessorLink><PredecessorUID>44</PredecessorUID><Type>1</Type><CrossProject>1</CrossProject></PredecessorLink></Task>',
    '<Task><UID>8</UID><ID>4</ID><Name>Seal</Name><Duration>PT8H0M0S</Duration><PredecessorLink><PredecessorUID>7</PredecessorUID></PredecessorLink>',
    '<PredecessorLink><PredecessorUID>6</PredecessorUID><Type>1</Type><LinkLag>100800</LinkLag><LagFormat>10</LagFormat></PredecessorLink></Task>'],
    '<CalendarUID>1</CalendarUID><StatusDate>end of June</StatusDate>'));
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.warnings.slice(0, 9), [
    'The status date in the file, "end of June", could not be read. The page uses the latest actual date in the file instead.',
    'More than one calendar. The page dates every task on one Monday-to-Friday calendar, so dates it works out itself may be off for the tasks on another calendar: Task 3 (Strip).',
    'Elapsed durations, which the page cannot count in working days. It uses the working days from start to finish instead: Task 2 (Cure).',
    'Links with no relationship type in the file. The page reads them as finish-to-start: Task 4 (Seal).',
    'Lags written as a percent, which the page cannot convert. It reads those links with no lag: Task 3 (Strip).',
    '2 elapsed lags were converted at 5 working days for every 7 elapsed days. That is an average: the exact figure depends on which weekdays a lag crosses. On: Task 3 (Strip), Task 4 (Seal).',
    'Relationship types the page does not know. It reads those links as finish-to-start: Task 3 (Strip).',
    'Predecessors in another project. The page leaves those links out: Task 3 (Strip).',
    'Constraint types the page does not know. It leaves those constraints out: Task 3 (Strip).']);
  const by = Object.fromEntries(d.tasks.map(t => [t.id, t]));
  assert.equal(d.status, null);
  assert.equal(SH.analyze(d).status, SH.date('2026-06-29'), 'the unreadable status date gives way to the latest actual date');
  assert.equal(by[2].dur, 5, 'Wednesday 1 to Tuesday 7 July is 5 working days, not the 5 elapsed days of 24 hours');
  assert.equal(by[2].bdur, null, 'an elapsed baseline duration is not read either: check 8 uses the baseline dates, Wednesday 1 to Friday 3 July');
  assert.equal(by[1].dur, 5, 'no MinutesPerDay: 480 minutes a day, so 40 hours is 5 days');
  // 28800 ÷ 14400 tenths in an elapsed day = 2 elapsed days, × 5/7 = 1.4286 working days. One elapsed week, 100800 tenths, is 7 elapsed days, so 5 working days.
  assert.deepEqual(by[3].preds, [{id: '2', type: 'FS', lag: 0}, {id: '1', type: 'FS', lag: 1.4286}, {id: '1', type: 'FS', lag: 0}]);
  assert.deepEqual(by[4].preds, [{id: '3', type: 'FS', lag: 0}, {id: '2', type: 'FS', lag: 5}]);
  assert.equal(by[3].con, null);
});

test('Project XML: tasks go by ID, links are mapped from UID, and UIDs only when IDs cannot serve', () => {
  // The review's file: UIDs 7, 30 and 12 are the tasks Project shows as 1, 2 and 3.
  const three = ['<Task><UID>7</UID><ID>1</ID><Name>Design</Name><Duration>PT40H0M0S</Duration></Task>',
    '<Task><UID>30</UID><ID>2</ID><Name>Build</Name><Duration>PT40H0M0S</Duration><PredecessorLink><PredecessorUID>7</PredecessorUID><Type>1</Type></PredecessorLink></Task>',
    '<Task><UID>12</UID><ID>3</ID><Name>Test</Name><Duration>PT40H0M0S</Duration><PredecessorLink><PredecessorUID>30</PredecessorUID><Type>1</Type></PredecessorLink>'
      + '<PredecessorLink><PredecessorUID>99</PredecessorUID><Type>1</Type></PredecessorLink></Task>'];
  const d = SH.parse(project(three));
  assert.deepEqual(d.tasks.map(t => [t.id, t.name, t.preds.map(p => p.id)]), [['1', 'Design', []], ['2', 'Build', ['1']], ['3', 'Test', ['2', 'UID 99']]]);
  assert.match(d.warnings[0], /1 predecessor is not in the file: UID 99/, 'a UID with no task never passes for another task\'s ID');
  const shared = SH.parse(project([three[0], three[1].replace('<ID>2</ID>', '<ID>1</ID>'), three[2]]));
  assert.equal(shared.warnings[0], 'Some tasks in this file have no ID, or share one, so the page names every task by its Unique ID (UID) instead.');
  assert.deepEqual(shared.tasks.map(t => [t.id, t.preds.map(p => p.id)]), [['7', []], ['30', ['7']], ['12', ['30', 'UID 99']]]);
});

test('Project XML: inactive tasks are left out and named', () => {
  const d = SH.parse('<Project><StatusDate>2026-06-30T17:00:00</StatusDate><Tasks><Task><UID>1</UID><ID>1</ID><Name>Live</Name><Duration>PT40H0M0S</Duration></Task>'
    + '<Task><UID>2</UID><ID>2</ID><Name>Cancelled scope</Name><Active>0</Active><Duration>PT400H0M0S</Duration><PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type></PredecessorLink></Task>'
    + '<Task><UID>3</UID><ID>3</ID><Name>Next</Name><Duration>PT8H0M0S</Duration><PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type></PredecessorLink></Task></Tasks></Project>');
  assert.deepEqual(d.tasks.map(t => [t.id, t.preds]), [['1', []], ['3', []]], 'the link to the inactive task goes with it');
  assert.deepEqual(d.warnings, ['Inactive tasks, left out with their links: Task 2 (Cancelled scope). Links through inactive tasks are not carried, '
    + 'so these tasks lost a predecessor or successor, and check 1 counts any of them left with none: Task 1 (Live), Task 3 (Next).']);
  assert.match(stopMsg('<Project><Tasks><Task><UID>1</UID><ID>1</ID><Active>false</Active></Task></Tasks></Project>'), /Every task in this Project XML file is inactive/);
});

test('Project XML: names, namespace prefixes, detection and a missing status date', () => {
  const d = SH.parse('<?xml version="1.0"?>\n<ms:Project xmlns:ms="http://schemas.microsoft.com/project"><ms:Tasks><ms:Task><ms:UID>5</ms:UID><ms:ID>1</ms:ID>'
    + '<ms:Name>Line one\r\n   line two</ms:Name><ms:ActualStart>2026-06-01T08:00:00</ms:ActualStart></ms:Task></ms:Tasks></ms:Project>');
  assert.deepEqual([d.errors, d.format, d.tasks[0].id, d.tasks[0].name], [[], 'mspdi', '1', 'Line one line two'], 'white space in a name, a carriage return included, is one space');
  assert.equal(d.status, null, 'no StatusDate: no note, and the latest actual date is used');
  assert.equal(SH.analyze(d).status, SH.date('2026-06-01'));
  assert.equal(SH.parse('<ms:Project xmlns:ms="x"><ms:Tasks><ms:Task><ms:UID>5</ms:UID><ms:ID>1</ms:ID></ms:Task></ms:Tasks></ms:Project>').format, 'mspdi');
  // A CSV whose first cell starts with "<" is a CSV: only "<?xml" or "<Project" mean Project XML.
  const csv = SH.parse('<id>,name\n1,A\n');
  assert.deepEqual([csv.format, csv.errors.length, csv.tasks[0].name], ['csv', 0, 'A']);
  // A comment that mentions a DTD is a comment.
  assert.deepEqual(SH.parse('<Project><!-- do not add <!DOCTYPE here --><Tasks><Task><UID>1</UID><ID>1</ID><Name>A</Name></Task></Tasks></Project>').errors, []);
});

test('Project XML: refusals', () => {
  assert.match(stopMsg('<?xml version="1.0"?><!DOCTYPE Project [<!ENTITY x "y">]><Project>&x;</Project>'), /declares a DTD or entities/);
  assert.match(stopMsg('<Project>\n<Tasks></Project>'), /not well formed: <\/Project> closes <Tasks> on line 2/);
  assert.match(stopMsg('<Project>\n<Tasks>\n'), /not well formed: <Tasks> is never closed on line 2/);
  assert.match(stopMsg('<Project><Name>1 < 2</Name></Project>'), /there is a stray "<" on line 1/);
  assert.match(stopMsg('<Project/><Project/>'), /there is a second top element/);
  assert.match(stopMsg('<Project><Tasks><Task><UID>1</UID></Task></Tasks></Project>\njunk'), /there is text outside the top element on line 2/);
  assert.match(stopMsg('<?xml version="1.0"?><Workbook><Sheet/></Workbook>'), /not a Microsoft Project XML file: its top element is <Workbook>/);
  assert.equal(stopMsg('<Project><Tasks/></Project>'), 'This Project XML file has no tasks.');
  assert.match(stopMsg('<Project><Tasks><Task><UID>1</UID><ID>1</ID><PredecessorLink><PredecessorUID>2</PredecessorUID><LinkLag>soon</LinkLag></PredecessorLink></Task></Tasks></Project>'),
    /Task 1: the lag "soon" on the link from task UID 2 is not a number/);
  assert.match(stopMsg('x'.repeat(5e7 + 1)), /more than the page reads \(50 million\)/);
  // A value the page cannot read is reported with its line and column, like a CSV cell.
  const bad = SH.parse('<Project><Tasks>\n<Task><UID>1</UID><ID>1</ID><Duration>P1Y</Duration></Task>\n</Tasks></Project>');
  assert.deepEqual(bad.errors.map(e => [e.row, e.col]), [[2, 'duration']]);
  assert.match(bad.errors[0].msg, /"P1Y" is not a duration/);
  assert.equal(SH.xml('<a>&#65;&#x42;&amp;&foo;&#x110000;</a>').text, 'AB&&foo;&#x110000;', 'only the five XML entities and character numbers are expanded');
});

test('Project XML: the scanner is linear, and an unfinished tag is refused at once', () => {
  // The review's hang: an unfinished tag followed by a long run of spaces.
  const steps = n => { const stats = {}; assert.throws(() => SH.xml('<Project' + ' '.repeat(n), stats), /<Project> is never finished with ">"/); return stats.steps; };
  const s = [20e3, 40e3, 80e3, 160e3].map(steps);
  for (let k = 1; k < s.length; k++) assert.ok(s[k] <= 2.1 * s[k - 1], `doubling the input took ${s[k]} steps after ${s[k - 1]}`);
  assert.ok(s[3] <= 160e3 + 10, `${s[3]} steps for 160,000 characters`);
  assert.match(stopMsg('<Project' + ' '.repeat(160e3)), /is never finished/);
  // The same holds for a well-formed file: steps grow with the length.
  const body = n => project(Array.from({length: n}, (_, i) => `<Task><UID>${i + 1}</UID><ID>${i + 1}</ID><Name>T${i + 1}</Name></Task>`));
  const big = [1000, 2000].map(n => { const stats = {}; SH.xml(body(n), stats); return stats.steps / body(n).length; });
  assert.ok(big[1] <= 1.05 * big[0], `steps per character ${big}`);
});

// Calendar 1 has a 10-hour day: 50 hours are 5 days and a 15-hour lag is 1.5 days.
const XER = ['﻿ERMHDR\t20.12\t2026-06-30\tProject\tuser\tuser\tdbxDatabaseNoName\tProject Management\tUSD',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tlast_recalc_date', '%R\t7\tDEMO\t1\t2026-07-01 08:00',
  '%T\tCALENDAR', '%F\tclndr_id\tclndr_name\tday_hr_cnt', '%R\t1\tTen hour\t10',
  '%T\tTASK', '%F\ttask_id\tproj_id\tclndr_id\ttask_code\ttask_name\ttask_type\tcomplete_pct_type\tphys_complete_pct\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttotal_float_hr_cnt'
    + '\ttarget_start_date\ttarget_end_date\tearly_start_date\tearly_end_date\tact_start_date\tact_end_date\tcstr_type\tcstr_date',
  '%R\t11\t7\t1\tW1\tDesign\tTT_WBS\tCP_Drtn\t\t100\t50\t\t2026-06-01 08:00\t2026-06-12 18:00\t2026-06-01 08:00\t2026-06-12 18:00\t2026-06-01 08:00\t\t\t',
  '%R\t12\t7\t1\tA100\tStart\tTT_Mile\tCP_Phys\t100\t0\t0\t0\t2026-06-01 08:00\t2026-06-01 08:00\t2026-06-01 08:00\t2026-06-01 08:00\t2026-06-01 08:00\t2026-06-01 08:00\t\t',
  '%R\t13\t7\t1\tA110\tBuild\tTT_Task\tCP_Drtn\t10\t50\t20\t30\t2026-06-24 08:00\t2026-07-02 18:00\t2026-06-24 08:00\t2026-07-02 18:00\t2026-06-24 08:00\t\tCS_MEOB\t2026-07-10 18:00',
  '%R\t14\t7\t1\tA120\tOversight\tTT_LOE\tCP_Phys\t25\t100\t80\t0\t2026-06-01 08:00\t2026-06-12 18:00\t2026-06-01 08:00\t2026-06-12 18:00\t2026-06-01 08:00\t\t\t',
  '%R\t15\t7\t1\tA130\tShip\tTT_FinMile\tCP_Drtn\t0\t0\t0\t0\t2026-07-02 18:00\t2026-07-02 18:00\t2026-07-02 18:00\t2026-07-02 18:00\t\t\t\t',
  '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t13\t12\tPR_SS\t15', '%R\t2\t15\t13\tPR_FF\t-10', '%R\t3\t15\t14\tPR_FS\t',
  '%T\tRSRC', '%F\trsrc_id\trsrc_name', '%R\t5\tWelder', '%T\tTASKRSRC', '%F\ttaskrsrc_id\ttask_id\trsrc_id', '%R\t1\t13\t5', '%E'].join('\r\n');
// A small XER: activities as [task_id, task_code, extra fields...], links as [task_id, pred_task_id, pred_type, lag hours].
const xerOf = (acts, links = [], head = ['%T\tPROJECT', '%F\tproj_id\tclndr_id\tlast_recalc_date', '%R\t1\t1\t2026-07-01 08:00', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8']) =>
  ['ERMHDR\t20.12', ...head, '%T\tTASK', '%F\ttask_id\tclndr_id\ttask_code\ttask_name\ttask_type\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date\ttotal_float_hr_cnt',
    ...acts.map(([id, code]) => `%R\t${id}\t1\t${code}\tWork ${code}\tTT_Task\t40\t40\t2026-07-06 08:00\t2026-07-10 17:00\t0`),
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', ...links.map((l, i) => `%R\t${i + 1}\t${l.join('\t')}`), '%E'].join('\n');

test('P6 XER: each field, in working days of the activity\'s calendar, and no baseline', () => {
  const d = SH.parse(XER);
  assert.deepEqual([d.errors, d.format, SH.iso(d.status)], [[], 'xer', '2026-06-30'], 'the data date is 1 July, so the status date is 30 June');
  assert.equal(d.warnings.length, 1);
  assert.match(d.warnings[0], XER_NOTE);
  assert.deepEqual(d.tasks.map(t => [t.id, t.type]), [['W1', 'summary'], ['A100', 'milestone'], ['A110', 'task'], ['A120', 'loe'], ['A130', 'milestone']]);
  // 50 h ÷ 10 = 5 d; 20 h = 2 d; float 30 h = 3 d; duration percent (50 − 20) ÷ 50 = 60%; the SS lag of 15 h on the predecessor's 10-hour day = 1.5 d.
  // Planned Start and Finish are not read as a baseline.
  assert.deepEqual(pick(d.tasks[2]), {id: 'A110', name: 'Build', type: 'task', dur: 5, rem: 2, bdur: null, tf: 3, pct: 60, con: 'FNLT', hard: true, res: true,
    s: '2026-06-24', f: '2026-07-02', as: '2026-06-24', af: null, bs: null, bf: null, cdate: '2026-07-10', preds: [{id: 'A100', type: 'SS', lag: 1.5}]});
  assert.deepEqual(d.tasks[4].preds, [{id: 'A110', type: 'FF', lag: -1}, {id: 'A120', type: 'FS', lag: 0}]);
  assert.deepEqual([d.tasks[1].pct, d.tasks[3].pct, d.tasks[1].af, d.tasks[3].res], [100, 25, SH.date('2026-06-01'), false], 'physical percent is read as it is');
  assert.equal(d.tasks[2].row, lineOf(XER, '%R\t13\t'), 'a task\'s row is its line in the file');
  for (const k of ['baseline_start', 'baseline_finish', 'baseline_duration']) assert.ok(!d.cols.has(k), k);
});

test('P6 XER: planned dates are not a baseline, so the baseline checks say No data', () => {
  // The review's file: work slid six months, and the planned dates slid with it, as P6 sets them.
  const d = SH.parse(['ERMHDR\t20.12', '%T\tPROJECT', '%F\tproj_id\tclndr_id\tlast_recalc_date', '%R\t1\t1\t2026-07-01 08:00', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8',
    '%T\tTASK', '%F\ttask_id\tclndr_id\ttask_code\ttask_name\ttask_type\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttotal_float_hr_cnt\ttarget_start_date\ttarget_end_date\tearly_start_date\tearly_end_date',
    '%R\t1\t1\tA10\tDesign\tTT_Task\t160\t160\t0\t2026-12-01 08:00\t2026-12-28 17:00\t2026-12-01 08:00\t2026-12-28 17:00',
    '%R\t2\t1\tA20\tBuild\tTT_Task\t160\t160\t0\t2026-12-29 08:00\t2027-01-25 17:00\t2026-12-29 08:00\t2027-01-25 17:00',
    '%R\t3\t1\tA30\tFinish\tTT_FinMile\t0\t0\t0\t2027-01-25 17:00\t2027-01-25 17:00\t2027-01-25 17:00\t2027-01-25 17:00',
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t2\t1\tPR_FS\t0', '%R\t2\t3\t2\tPR_FS\t0', '%E'].join('\n'));
  const res = SH.analyze(d), by = Object.fromEntries(res.checks.map(c => [c.key, c]));
  for (const k of ['duration', 'missed', 'cpli', 'bei']) {
    assert.equal(by[k].status, 'na', k);
    assert.match(by[k].note, /^An XER file holds no baseline: P6 sets the planned dates of unstarted activities to their early dates/, k);
  }
  assert.deepEqual([by.logic.status, by.highfloat.status, by.cptest.status], ['fail', 'pass', 'pass'], 'the checks that need no baseline still run');
  // A hard constraint date on the last activity is not a baseline, so check 13 runs against it.
  const pinned = SH.analyze(SH.parse(xerOf([[1, 'A'], [2, 'B']], [[2, 1, 'PR_FS', 0]]).replace('total_float_hr_cnt', 'total_float_hr_cnt\tcstr_type\tcstr_date')
    .replace(/(%R\t2\t.*)$/m, '$1\tCS_MANDFIN\t2026-07-17 17:00')));
  const cpli = pinned.checks.find(c => c.key === 'cpli');
  assert.deepEqual([cpli.status, cpli.value], ['pass', (8 + 5) / 8], 'from status Tuesday 30 June, finish Friday 10 July is 8 working days on; the constraint on 17 July is 5 more');
});

test('P6 XER: activity ids are kept whole, whatever characters they hold', () => {
  const links = text => SH.parse(text).tasks.map(t => [t.id, t.preds]);
  // A1 and A1FS: the FS link from A1 to B stays on A1.
  assert.deepEqual(links(xerOf([[1, 'A1'], [2, 'A1FS'], [3, 'B']], [[3, 1, 'PR_FS', 0], [2, 1, 'PR_SS', 0]])),
    [['A1', []], ['A1FS', [{id: 'A1', type: 'SS', lag: 0}]], ['B', [{id: 'A1', type: 'FS', lag: 0}]]]);
  // PRE to PRESS start-to-start is a link, not a task linked to itself.
  const pre = SH.parse(xerOf([[1, 'PRE'], [2, 'PRESS']], [[2, 1, 'PR_SS', 0]]));
  assert.deepEqual([pre.errors, pre.tasks[1].preds], [[], [{id: 'PRE', type: 'SS', lag: 0}]]);
  assert.deepEqual(links(xerOf([[1, 'K,9'], [2, 'B']], [[2, 1, 'PR_FS', 0]]))[1], ['B', [{id: 'K,9', type: 'FS', lag: 0}]]);
  assert.deepEqual(links(xerOf([[1, 'X:'], [2, 'B'], [3, 'X']], [[2, 1, 'PR_FS', 8]]))[1], ['B', [{id: 'X:', type: 'FS', lag: 1}]]);
  for (const t of [xerOf([[1, 'K,9'], [2, 'B']], [[2, 1, 'PR_FS', 0]]), xerOf([[1, 'X:'], [2, 'B'], [3, 'X']], [[2, 1, 'PR_FS', 8]])]) assert.equal(SH.parse(t).warnings.length, 1, 'only the baseline note');
});

test('P6 XER: what the page cannot represent is named, activity by activity', () => {
  const task = (id, code, cal, type, extra = '') => `%R\t${id}\t${code}\t${code} work\t${cal}\t${type}\t16\t${extra}`;
  const d = SH.parse(['ERMHDR\t20.12', '%T\tPROJECT', '%F\tproj_id\tclndr_id', '%R\t1\t1', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8', '%R\t2\t4',
    '%T\tSCHEDOPTIONS', '%F\tproj_id\tsched_calendar_on_relationship_lag', '%R\t1\trcal_Successor',
    '%T\tTASK', '%F\ttask_id\ttask_code\ttask_name\tclndr_id\ttask_type\ttarget_drtn_hr_cnt\tcstr_type\tcstr_type2\tcomplete_pct_type\tphys_complete_pct',
    task(1, 'A1', 1, 'TT_Task', '\t\tCP_Units\t0'), task(2, 'A2', 2, 'TT_Task'), task(3, 'A3', 3, 'TT_Weird', 'CS_Odd\tCS_MSOA'),
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t2\t1\tPR_XX\t8', '%R\t2\t3\t999\tPR_FS\t0', '%E'].join('\n'));
  assert.deepEqual(d.errors, []);
  assert.match(d.warnings[0], XER_NOTE);
  assert.deepEqual(d.warnings.slice(1), [
    'The file sets which calendar P6 counts lags on (sched_calendar_on_relationship_lag is rcal_Successor), and its calendars differ in hours a day. '
      + 'P6 may count lags on another calendar: the page converted every lag on the predecessor\'s calendar.',
    'More than one calendar. The page dates every task on one Monday-to-Friday calendar, so dates it works out itself may be off for the tasks on another calendar: Task A2 (A2 work), Task A3 (A3 work).',
    'No hours a day in the file for the calendar of Task A3 (A3 work). The page counts 8 hours a day for them.',
    'Relationship types the page does not know. It reads those links as finish-to-start: Task A2 (A2 work).',
    'Predecessors in another project. The page leaves those links out: Task A3 (A3 work).',
    'Constraint types the page does not know. It leaves those constraints out: Task A3 (A3 work).',
    'Activity types the page does not know. It counts those activities as tasks: Task A3 (A3 work).',
    'Secondary constraints. The page reads only the primary constraint, so check 5 can miss a hard secondary constraint on: Task A3 (A3 work).',
    'Units percent complete, which the page cannot work out from an XER file. Their percent complete is left blank: Task A1 (A1 work).']);
  // 16 hours: 2 days on the 8-hour calendar, 4 on the 4-hour one, and 2 on the unknown calendar at 8 hours. The 8-hour lag is on A1's 8-hour calendar.
  assert.deepEqual(d.tasks.map(t => [t.id, t.type, t.dur, t.pct, t.preds]), [['A1', 'task', 2, null, []], ['A2', 'task', 4, null, [{id: 'A1', type: 'FS', lag: 1}]], ['A3', 'task', 2, null, []]]);
  assert.equal(d.status, null, 'no data date: the page falls back to the latest actual date');
  const odd = SH.parse(xerOf([[1, 'A']], [], ['%T\tPROJECT', '%F\tproj_id\tlast_recalc_date', '%R\t1\tsoon', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8']));
  assert.deepEqual([odd.status, odd.warnings[1]], [null, 'The data date in the file, "soon", could not be read. The page uses the latest actual date in the file instead.']);
  // One calendar, or no lag option in the file: no lag note.
  assert.ok(!SH.parse(xerOf([[1, 'A']], [], ['%T\tSCHEDOPTIONS', '%F\tsched_calendar_on_relationship_lag', '%R\tx', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8'])).warnings.some(w => /lags on/.test(w)));
});

test('P6 XER: a data date on a Monday gives a Sunday status date, and the checks read the same as on Friday', () => {
  // Done finished Friday 3 July. Late was forecast to start Friday 3 July and has not. Next starts Monday 6 July, the data date.
  const text = ['ERMHDR\t20.12', '%T\tPROJECT', '%F\tproj_id\tclndr_id\tlast_recalc_date', '%R\t1\t1\t2026-07-06 08:00', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t8',
    '%T\tTASK', '%F\ttask_id\tclndr_id\ttask_code\ttask_name\ttask_type\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttotal_float_hr_cnt\tearly_start_date\tearly_end_date\tact_start_date\tact_end_date',
    '%R\t1\t1\tD\tDone\tTT_Task\t40\t0\t0\t2026-06-29 08:00\t2026-07-03 17:00\t2026-06-29 08:00\t2026-07-03 17:00',
    '%R\t2\t1\tL\tLate\tTT_Task\t40\t40\t0\t2026-07-03 08:00\t2026-07-09 17:00\t\t',
    '%R\t3\t1\tN\tNext\tTT_Task\t40\t40\t0\t2026-07-06 08:00\t2026-07-10 17:00\t\t',
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t2\t1\tPR_FS\t0', '%R\t2\t3\t1\tPR_FS\t0', '%E'].join('\n');
  const d = SH.parse(text);
  assert.equal(SH.iso(d.status), '2026-07-05');
  // Sunday counts the same working days as Friday. The one difference is right: by Monday's data date, Late's Friday start has passed.
  const sun = SH.analyze(d), fri = SH.analyze(d, {status: D('2026-07-03')}), other = r => r.checks.filter(c => c.key !== 'dates');
  assert.deepEqual(other(sun), other(fri));
  assert.deepEqual(sun.checks.find(c => c.key === 'dates').tasks.map(t => t.id), ['L'], 'Next, forecast to start on the data date, is not flagged');
  assert.deepEqual(fri.checks.find(c => c.key === 'dates').tasks, []);
});

test('P6 XER: refusals', () => {
  assert.match(stopMsg('ERMHDR\t20.12\n%T\tPROJECT\n%F\tproj_id\tproj_short_name\n%R\t1\tNORTH\n%R\t2\tSOUTH\n%E'), /holds 2 projects: NORTH, SOUTH\. Export one project at a time/);
  assert.match(stopMsg('ERMHDR\t20.12\n%R\t1\tA\n'), /Line 2 of this XER file holds a record before its field names/);
  assert.match(stopMsg('ERMHDR\t20.12\n%T\n%F\ttask_id\ttask_code\n%R\t1\tA\n%E'), /Line 2 of this XER file starts a table with no name/);
  assert.match(stopMsg('ERMHDR\t20.12\n%F\ttask_id\ttask_code\n%R\t1\tA\n%E'), /Line 2 of this XER file lists field names before any table/);
  assert.match(stopMsg('ERMHDR\t20.12\n%T\tPROJECT\n%F\tproj_id\n%R\t1\n%E'), /has no TASK table/);
  assert.match(stopMsg('ERMHDR\t20.12\n%T\tTASK\n%F\ttask_id\ttask_code\n%E'), /has no activities to check: its TASK table is empty/);
  assert.match(stopMsg('ERMHDR\n%T\tTASK\n%F\ttask_id\ttask_code\n%R\t1\tA\n%R\t2\tB\n%T\tTASKPRED\n%F\ttask_id\tpred_task_id\tlag_hr_cnt\n%R\t2\t1\tlots'),
    /Task B: the lag "lots" on the link from A is not a number of hours/);
});

test('file bytes: UTF-8 when valid, Windows-1252 otherwise', () => {
  assert.equal(SH.decodeFile(new Uint8Array([0x41, 0xc3, 0xa9]).buffer), 'Aé');
  assert.equal(SH.decodeFile(new Uint8Array([0x41, 0xe9, 0x96]).buffer), 'Aé–', 'é and an en dash in Windows-1252');
});

const R2 = '/private/tmp/claude-501/s/086835368185/scratchpad/rv-readers/r2/';
const r2 = f => fs.existsSync(R2 + f) ? fs.readFileSync(R2 + f, 'utf8') : null;   // the review's repro files, when they are on this machine

test('check 13: the required finish is a finish constraint, else the baseline finish, else a start constraint plus the duration', () => {
  // A: 20 days, 2 to 27 Nov. B follows: 20 days, Tue 1 Dec to Mon 28 Dec. Status Tue 30 June.
  // From the status date to 28 Dec: July 23 + Aug 21 + Sep 22 + Oct 22 + Nov 21 + 1 to 28 Dec 20 = 129 working days.
  const cpli = (con, cdate, {bf = '', started = '', dur = '20', start = '2026-12-01'} = {}) => SH.analyze(SH.parse(
    'id,name,duration,start,finish,actual_start,baseline_finish,constraint_type,constraint_date,predecessors\n1,A,20,2026-11-02,2026-11-27,,2026-11-27,,,\n'
    + `2,B,${dur},${start},2026-12-28,${started},${bf},${con},${cdate},1`), {status: D('2026-06-30')}).checks.find(c => c.key === 'cpli');
  const late = [ 'fail', 118 / 129 ];   // 14 to 28 Dec is 11 working days after 11 Dec: (129 − 11) ÷ 129
  for (const con of ['Must Start On', 'Start No Later Than', 'Mandatory Start', 'Start On', 'Start On or Before']) {
    // No baseline finish: from Tue 1 Dec, 20 working days end Mon 28 Dec, the forecast finish.
    const on = cpli(con, '2026-12-01');
    assert.deepEqual([on.status, on.value], ['pass', 1], con);
    assert.match(on.note, /on its required finish of 28 Dec 2026, worked out as its start constraint date of 1 Dec 2026 plus 20 working days\.$/, con);
    // From Mon 16 Nov, 20 working days end Fri 11 Dec.
    const c = cpli(con, '2026-11-16');
    assert.deepEqual([c.status, c.value], late, con);
    assert.match(c.note, /which is 11 working days after its required finish of 11 Dec 2026, worked out as its start constraint date of 16 Nov 2026 plus 20 working days\.$/, con);
    // A baseline finish comes before the start constraint: 1 Dec plus 20 days would say on time, the baseline of 11 Dec says 11 days late.
    for (const started of ['', '2026-06-29']) {
      const b = cpli(con, '2026-12-01', {bf: '2026-12-11', started});
      assert.deepEqual([b.status, b.value], late, `${con} ${started}`);
      assert.match(b.note, /11 working days after its baseline finish of 11 Dec 2026\.$/, con);
    }
    // Neither: No data, and why.
    const s = cpli(con, '2026-11-16', {started: '2026-06-29'}), n = cpli(con, '2026-11-16', {dur: '', start: ''});
    assert.deepEqual([s.status, s.note], ['na', 'The last task (2) has no baseline finish, and its start constraint gives no required finish because the task has started.'], con);
    assert.deepEqual([n.status, n.note], ['na', 'The last task (2) has no baseline finish, and its start constraint gives no required finish because the task has no duration.'], con);
  }
  // A finish constraint comes first, before a baseline finish of 28 Dec.
  for (const con of ['Must Finish On', 'Finish No Later Than', 'Mandatory Finish', 'Finish On', 'Finish On or Before']) {
    const c = cpli(con, '2026-12-11', {bf: '2026-12-28'});
    assert.deepEqual([c.status, c.value], late, con);
    assert.match(c.note, /11 working days after its constraint date of 11 Dec 2026\.$/, con);
  }
  // A constraint that is not a deadline is never the basis.
  for (const con of ['Start No Earlier Than', 'Finish No Earlier Than', 'As Soon As Possible']) {
    const c = cpli(con, '2026-11-16', {bf: '2026-12-28'});
    assert.deepEqual([c.status, c.value], ['pass', 1], con);
    assert.match(c.note, /on its baseline finish of 28 Dec 2026\.$/, con);
    assert.equal(cpli(con, '2026-11-16').note, 'Needs a baseline finish on the last task (2).', con);
  }
  // The review's round-3 files. Status Mon 30 Nov, the latest actual. To Fri 29 Jan 2027: Dec 23 + Jan 21 = 44 working days.
  const head = 'id,name,type,duration,start,finish,actual_start,baseline_finish,predecessors,constraint_type,constraint_date,total_float\n1,Prep,Task,5,2026-11-30,2026-12-04,2026-11-30,2026-12-04,,,,0\n';
  // Grown from 20 to 40 days: the start constraint plus 40 days would say on time. Baseline Fri 1 Jan: 4 to 29 Jan is 20 days late, (44 − 20) ÷ 44.
  const grown = SH.analyze(SH.parse(head + '2,Commission,Task,40,2026-12-07,2027-01-29,,2027-01-01,1,Start No Later Than,2026-12-07,0\n')).checks.find(c => c.key === 'cpli');
  assert.deepEqual([grown.status, grown.value], ['fail', 24 / 44]);
  // Started: baseline Fri 25 Dec; 28 to 31 Dec and 1 to 29 Jan are 4 + 21 = 25 days late, (44 − 25) ÷ 44.
  const started = SH.analyze(SH.parse(head + '2,Commission,Task,20,2026-11-30,2027-01-29,2026-11-30,2026-12-25,1,Start No Later Than,2026-11-30,0\n')).checks.find(c => c.key === 'cpli');
  assert.deepEqual([started.status, started.value], ['fail', 19 / 44]);
  // The review's round-2 XER: no baseline in an XER file, so the start constraint is used, and the activity is not late.
  const repro = r2('xer-cpli-start-constraint.xer');
  if (repro) {
    const c = SH.analyze(SH.parse(repro)).checks.find(k => k.key === 'cpli');
    assert.deepEqual([c.status, c.value], ['pass', 1]);
    const fin = SH.analyze(SH.parse(r2('xer-cpli-mandatory-finish.xer'))).checks.find(k => k.key === 'cpli');
    assert.equal(fin.status, 'na', 'the activity that finishes last, A20, has no constraint, and an XER file has no baseline');
  }
});

test('check text rounds lags and float to one decimal, as the task table does; the arithmetic does not', () => {
  // Cure ends Mon 30 Nov. Strip must start Tue 1 Dec after an elapsed lag of 2ed = 10/7 = 1.43 working days, so Cure's float is −10/7.
  const d = SH.parse('id,name,duration,start,finish,actual_start,actual_finish,predecessors,constraint_type,constraint_date\n'
    + '1,Pour,5,2026-11-23,2026-11-27,2026-11-23,2026-11-27,,,\n2,Cure,1,2026-11-30,2026-11-30,,,1,,\n3,Strip,5,2026-12-01,2026-12-07,,,"2FS+2ed",Must Start On,2026-12-01\n'
    + '4,Frame,10,2026-12-08,2026-12-21,,,"3FS+1ed, 3SS+2ed",,\n5,Done,0,2026-12-21,2026-12-21,,,4FF+1ed,,\n');
  assert.equal(d.tasks[2].preds[0].lag, 10 / 7, 'full precision is kept');
  const r = SH.analyze(d), why = k => r.checks.find(c => c.key === k).tasks.map(t => t.why);
  assert.deepEqual(why('lags'), ['Lag: 2 FS+1.4d', 'Lag: 3 FS+0.7d', 'Lag: 3 SS+1.4d']);   // 10/7, 5/7, 10/7
  assert.deepEqual(why('negfloat'), ['−1.4 working days of float']);
});

test('Project XML after comments or processing instructions; CSV that starts with "<" stays CSV', () => {
  const tasks = '<Tasks><Task><UID>1</UID><ID>1</ID><Name>A</Name></Task></Tasks>';
  for (const head of ['<!-- saved by a script -->', '﻿ \r\n<?mso-application progid="MSProject.Project"?>\n<!-- a -->\n<!-- b -->'])
    assert.deepEqual([SH.parse(`${head}<Project>${tasks}</Project>`).format, SH.parse(`${head}<ms:Project xmlns:ms="x">${tasks}</ms:Project>`).errors], ['mspdi', []], head);
  if (r2('xml-leading-comment.xml')) assert.deepEqual(SH.parse(r2('xml-leading-comment.xml')).tasks.map(t => t.id), ['1']);
  for (const csv of ['<!-- note -->,id\n1,A\n', '<!-- never closed,id\n1,A\n', '<?x?>,id\n1,A\n', '<Projects>,id\n1,A\n'])
    assert.equal(SH.parse(csv).format, 'csv', csv);
});

test('Project XML: links through an inactive task are not carried, and the tasks that lost one are named', () => {
  // A to X (inactive) to B; C follows B and a task that is not in the file.
  const text = r2('xml-inactive-bridge.xml');
  if (!text) return;
  const d = SH.parse(text);
  assert.deepEqual(d.tasks.map(t => [t.id, t.preds.map(p => p.id)]), [['1', []], ['3', []], ['4', ['3', 'UID 99']]], 'no link from A to B is invented');
  assert.equal(d.warnings[0], 'Inactive tasks, left out with their links: Task 2 (X dropped scope). Links through inactive tasks are not carried, '
    + 'so these tasks lost a predecessor or successor, and check 1 counts any of them left with none: Task 1 (A), Task 3 (B).');
  // Check 1: A has neither, B has no predecessor, C has no successor.
  assert.deepEqual(SH.analyze(d).checks.find(c => c.key === 'logic').tasks.map(t => t.id), ['1', '3', '4']);
});

test('elapsed lags: 7 elapsed days are 5 working days, in every reader, with a note', () => {
  const lagOf = p => SH.parse(`id,predecessors\n1,\n2,${p}\n`);
  // 1ew = 7 elapsed days = 5; 3ed = 15/7; 12eh = half a day = 5/14; 1emo = 30 days = 150/7; a 2-day elapsed lead = -10/7. Plain units are unchanged.
  const cases = [['"1FS+1ew"', 5], ['"1SS+3ed"', 15 / 7], ['"1FF+12eh"', 5 / 14], ['"1FS+1emo"', 150 / 7], ['"1FS-2 edays"', -10 / 7], ['1+7ed', 5], ['"1FS+1w"', 5], ['"1FS+3d"', 3]];
  for (const [p, lag] of cases) {
    const d = lagOf(p), e = !/\+\d[dw]"/.test(p) && /e/.test(p);
    assert.ok(Math.abs(d.tasks[1].preds[0].lag - lag) < 1e-12, `${p}: ${d.tasks[1].preds[0].lag}`);
    assert.equal(d.warnings.some(w => w === '1 elapsed lag was converted at 5 working days for every 7 elapsed days. That is an average: the exact figure depends on which weekdays a lag crosses. On: Task 2.'), e, p);
  }
  assert.equal(SH.parse('id,duration\n1,5ed\n').tasks[0].dur, 5, 'an elapsed duration in a CSV is unchanged: read as working days');
  for (const [f, note] of [['csv-elapsed-week-lag.csv', 'Task 2'], ['xml-elapsed-week-lag.xml', 'Task 2 (Strip)']]) {
    const text = r2(f);
    if (!text) continue;
    const d = SH.parse(text);
    assert.deepEqual([d.tasks[1].preds, d.warnings.filter(w => /elapsed lag/.test(w))], [[{id: '1', type: 'FS', lag: 5}],
      [`1 elapsed lag was converted at 5 working days for every 7 elapsed days. That is an average: the exact figure depends on which weekdays a lag crosses. On: ${note}.`]], f);
  }
});

test('format is judged on the content, and CSV is unchanged', () => {
  assert.equal(SH.parse('  \r\n<Project><Tasks><Task><UID>1</UID><ID>1</ID></Task></Tasks></Project>').format, 'mspdi');
  assert.equal(SH.parse('﻿ERMHDR\t20.12\n%T\tTASK\n%F\ttask_id\ttask_code\n%R\t1\tA\n%E').format, 'xer');
  assert.equal(SH.parse('id,name\n1,A\n').format, 'csv');
  assert.equal(SH.parse('id,name\n1,A\n').status, null);
});

test('the CSV and XML samples load to the same analysis; the XER agrees where no baseline is needed', () => {
  const read = ext => SH.parse(fs.readFileSync(path.join(root, 'samples', `schedule-dunlin.${ext}`), 'utf8'));
  const csv = read('csv'), mspdi = read('xml'), xer = read('xer');
  assert.deepEqual([mspdi.errors, mspdi.warnings, xer.errors, xer.warnings.length], [[], [], [], 1]);
  const a = SH.analyze(csv), b = SH.analyze(mspdi), c = SH.analyze(xer);
  assert.deepEqual([a.status, b.status, c.status], Array(3).fill(D('2026-11-30')));
  assert.deepEqual([a.pop.tasks, b.pop.tasks, c.pop.tasks], [70, 70, 70]);
  assert.equal(b.pop.loe, 0, 'Project has no level-of-effort type, so the XML sample leaves those two rows out');
  assert.deepEqual(b.checks, a.checks, 'same result, value, wording and tasks on all 14');
  // The XER names constraints its own way, so findings are compared by task.
  const BASE = ['duration', 'missed', 'cpli', 'bei'], by = r => r.checks.map(k => ({...k, tasks: k.tasks.map(t => [t.id, t.name])}));
  assert.deepEqual(by(c).filter(k => !BASE.includes(k.key)), by(a).filter(k => !BASE.includes(k.key)));
  assert.deepEqual(c.checks.filter(k => BASE.includes(k.key)).map(k => k.status), ['na', 'na', 'na', 'na']);
  // The CSV passes lags, types, highfloat and cptest among those 10, and fails the other 6.
  assert.deepEqual([c.passed, c.failed, c.nodata], [4, 6, 4]);
});
