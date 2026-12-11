# Risk: how the page works

`risk.html` is the third page of Baseline. It runs a Monte Carlo simulation on three-point estimates. It shows how likely a program is to finish within a given cost and by a given date, how much contingency a chosen confidence level needs, and which estimates drive the spread.

The page is one HTML file with no dependencies. It works when opened from disk and from any static host. It loads an invented sample, the Dunlin-2 satellite bus, so it is never empty.

## What you do with it

1. Put your estimates in a spreadsheet, one row per cost element or per task, with a low, a most likely and a high value.
2. Choose **Load your data**, say whether the rows are cost estimates or schedule durations, then paste the rows, pick the file, or drop the file on the page. Until you choose, the page reads the header and picks the kind for you: a header with every column one kind needs picks that kind. Once you choose, your choice stands. If the chosen kind's columns are missing and the other kind's are there, the refusal says to switch.
3. Set the distribution, the correlation, the confidence to plan for, the number of iterations and the seed. An iteration count or seed out of range is refused at its field, and the run keeps the last good value. For the schedule, set the status date and the planned finish. A pasted schedule has no planned finish until you type one: the page never labels the most likely finish as planned.
4. Read the verdicts, the S-curves and the driver tables. Copy the summary, download the results as a CSV file, or print the page.

Every change reruns the simulation at once. The page states how long each run took in your browser.

## Input columns

Headers are matched without regard to case, spaces or punctuation, so "Most Likely", "most_likely" and "MostLikely" are the same.

**Cost estimates**, one row per WBS element:

| Column | Headers the page recognises | Notes |
|---|---|---|
| wbs | WBS, WBS ID, WBS Code, WBS Element | Required and unique |
| name | Name, Element Name, Description, Title | |
| actual | Actual, Actual Cost, Actual Cost to Date, Actual to Date, ACWP | Required column. A blank cell means 0, a new element |
| low | Low, Min, Minimum, Optimistic, Best Case | Cost still to come |
| most_likely | Most Likely, ML, Likely, Mode | Cost still to come |
| high | High, Max, Maximum, Pessimistic, Worst Case | Cost still to come |
| budget | Budget, BAC, Budget at Completion | Optional. When present, every row needs one |
| eac | EAC, Reported EAC, Estimate at Completion | Optional. When present, every row needs one |

Amounts may carry a dollar sign and thousands separators. A comma or a space between digits is read only as a thousands separator, in groups of three such as 1,250,000 or 1 250 000. Durations follow the same rule, so 1,000 and 1 000 are both a thousand days, and 1 5 is refused as two numbers. A decimal comma such as 1,5 or 1.234,50 is refused with its row and column, because reading it either way could be wrong by a factor of a thousand. The page shows every amount in dollars and converts nothing.

### Rows that are sums of other rows

Counted as one more element or task, a rollup, total or summary row would double the figures. The page judges such rows on their figures or their links, never on the name alone. A row it leaves out is named, with its row number, in a note under the section heading. The note also appears beside any refusal on the same file. A row it cannot settle is refused with the figures and the fixes, or kept with a note. A row named with a total word, or over other rows by its WBS id, is never counted without a note. A row with any other name is named only when its most likely equals, within $1, the sum of the rows beside it or of all the other rows, and its low and high are each within 10% of that sum's (see T4). An ordinary-named subtotal over rows that are not next to it, whose most likely is rounded or otherwise not within $1 of their sum, or whose low or high is further off, is counted with no note.

"Ties" means equal within the largest of three amounts: one dollar; 0.1% of the sum; or half the column's rounding unit for each summed row. The unit is the largest power of ten, up to 1,000, that divides every non-zero figure in the column, so rounding allows at most $500 a row. A tie that is not exact is named in a note with its difference. A run directly above or below that ties exactly wins over a run on either side that ties only within rounding, such as one that rows of zero widen.

Cost estimates, judged after every figure has been read:

1. **Rollup by WBS id.** Ids are trimmed and lose a trailing separator first, so "1." is 1 and "1.1." is 1.1.
   - *Strict:* a row whose id is the dotted start of other ids by whole segments, such as 1 above 1.1 and 1.2 (but not 1.1 above 1.10). It is a rollup when its low, most likely and high each tie the sum of the lowest rows under it. A rollup is left out. A strict parent that does not tie is refused. The message names each figure that misses, with its value and the sum of the rows under it, and gives both fixes: remove the row if it is a rollup, or give it an id that does not start another id.
   - *Loose:* "1.0" above 1.1 and 1.2; ids split by - or _, such as 1 above 1-1 and 1_1; and zero-padded codes of three digits or more and the same length, such as 1000 above 1100 and 1200, and 1100 above 1110. A loose parent that ties on all three figures is left out. One that does not tie is an ordinary row, with no refusal.
2. **Total by name.** Inside a longer name the total words are total, totals, subtotal and sub-total, as whole words. Sum counts only as the whole name (T1), so "Lump sum payment" is an ordinary element. A name falls in one of four classes:
   - **T1**, the whole name is a total phrase: Total, Grand total, Subtotal, Sub-total, Sum, TOTAL:, Total 1.1, 1.1 Total. It is a total when its most likely value ties the sum of one row or more. A T1 row that never ties is refused, with its value, the sums it was tested against, and both fixes: remove the row if it is a total, or rename it if it is an element.
   - **T2**, the name ends with total, totals, subtotal or sub-total: "Program total", "Air vehicle subtotal". It is a total over one row or more when its low, most likely and high all tie.
   - **T3**, the name holds a total word elsewhere: "Total station survey", "Subtotal air vehicle". It is a total over two rows or more when all three figures tie. It is also a total over the one row directly beside it when all three figures tie and the rest of its name is that row's name: "Total training" beside "Training".
   - **T4**, any other name. Such a row is never left out on its figures alone; see the note rule below.

   A T2 or T3 row that never ties is kept as a cost element, with a note to remove it if it is a total.

   A total may sum any run of rows directly above it or directly below it, of any length, or all the other rows. Rows already left out, such as rollups, are not counted. The sums run first over plain rows only, whose names hold no total word. So removing a word row that was kept with a note never changes how other rows are read: following a note's advice moves the point only toward the true value. Then, until nothing more ties, the sums run over plain rows and the word rows still kept as elements. "Subtotal" over "Totals reconciliation tool" and four other rows ties only with the word row counted. The total is left out, and the word row is kept and named. A refusal states its sums the same way, with kept word rows counted, between the rows left out as totals.

   **Ordinary names that equal a sum.** A T4 row whose most likely equals, within $1, the sum of two or more rows directly above or below it, or of all the other rows, and whose low and high are each within 10% of that run's sums, is kept and named in a note. The note gives the rows, the most likely value against its sum, and the fix: remove it if it is a subtotal. So a header row "Air vehicle" over its two elements, or a "Program" row at the foot, whose most likely is the exact sum of theirs, gets this note when its low and high are within 10% of their sums, as they mostly are for a range that is the sum of theirs, a root sum of squares of theirs or that sum rounded. A most likely rounded from the sum gets no note. A row whose low or high is further than 10% off gets no note. Round estimates tie by chance (50, 100, 150 twice against 100, 200, 300), so the figures alone never drop such a row. A WBS relation plus a tie on all three figures does: that is a rollup (rule 1).

Schedule durations:

1. **Total.** A row whose id or name matches the strict pattern is left out only when it has no predecessors and no other row names it as one. A row linked either way is a task, whatever it is called, so a real task with the id Total stays.
2. **Summary.** The first of these that applies decides:
   1. A Type or Summary cell, as `schedule.html` reads it. Type Summary (or WBS Summary) or Summary yes makes the row a summary. The P6 code TT_WBS is a summary too. A Type that starts with Task, Milestone, Resource Dependent, Start Milestone or Finish Milestone, the P6 codes TT_Task, TT_Rsrc, TT_Mile and TT_FinMile, or Summary no, makes it a task, whatever its codes. Other Type values, such as Project's Fixed Units, Fixed Duration and Fixed Work, or Fixed Duration Task, are not task types: they are not read, so the next rule decides, and one note names them.
   2. Else an outline level or outline number column. A row is a summary when the next row with an outline value is deeper. Rows with a blank outline value are skipped in that search, so a blank row between a summary and its tasks does not hide the summary.
   3. Else WBS codes or dotted ids, when no two rows share a code. A row whose code is above another row's code is a summary, even when the ids are plain numbers.

   When WBS codes repeat, as in a P6 export where each activity carries its WBS node, they decide nothing, and one note says so.

   With no links a summary is left out, and its durations are not read, so they may be blank. With links it is refused. Each fix it offers clears the refusal: move the links to and from it onto the tasks under it, or mark it as a task in a Type column.
3. **Level of effort.** A Type of Level of effort, LOE or Hammock, as `schedule.html` reads it, is left out with a note, linked or not. Level of effort runs beside the work and does not drive it. A task that followed a level of effort row now follows that row's own predecessors instead, from the same start or finish, with the two lags added, so it starts no earlier than the work before the level of effort allows. A link that bounds only the level of effort row's finish cannot carry over to a task that followed its start: it is dropped. Chains of level of effort rows resolve the same way, one row at a time, so a chain of thousands loads. A note names the first five tasks whose links moved, and how many more. For each it says what the task now follows: the carried predecessors, only its other links, or nothing, so that it can start on the status date. A level of effort row's own links are checked as a task's are: a predecessor missing from the file or a lag the page cannot read is refused, naming the row. So is a loop among level of effort rows, and a task that waits on itself through one. A loop between tasks through a level of effort row names that row.

**Schedule durations**, one row per task still to do:

| Column | Headers the page recognises | Notes |
|---|---|---|
| id | ID, Task ID, Activity ID, Unique ID, UID | Required and unique |
| name | Name, Task Name, Activity Name, Description, Title | |
| low, most_likely, high | as above | Remaining working days, such as 12, 12d or 3w. Elapsed units such as 10ed are refused: the page counts working days only |
| predecessors | Predecessor Details, Predecessors, Predecessor, Preds | Optional |

Predecessors use the syntax `schedule.html` reads: `12FS+5d, 14SS, 20FF-2d, 31`, separated by commas or semicolons. A bare id is finish-to-start with no lag. `1+3d` is finish-to-start with a 3-day lag when 1 is a task in the file. A minus is a lead. Because a comma separates links, `1FS+1,5` is two links, 1FS+1d and 5, when 5 is a task in the file. When the piece after the comma is not a task and reads as the decimal part of the lag before it, as in `1FS+1,5d`, or when a lag carries an elapsed unit, as in `1+2ed`, the refusal says so: a decimal lag takes a point, such as 1.5d, and elapsed units are not read.

### What the page refuses

If any row cannot be read, nothing is loaded. The page lists each problem with its row number and the column as it is written in your header. Row 1 is the header row. It refuses:

- a low value above the most likely value (named in the low column);
- a most likely value above the high value (named in the most likely column);
- a negative amount, duration or actual cost;
- a blank low, most likely or high, and a blank budget or EAC when that column is present;
- text that is not a number or a duration, including a decimal comma and an elapsed duration or lag such as 10ed;
- a missing or repeated WBS or id;
- a cost row with rows under it that is not their sum, a cost row that reads as a total and does not tie, and a schedule summary row that carries links;
- a predecessor that is not a task in the file, and a task that lists itself;
- a lag it cannot read, such as a percent;
- circular logic. The error names the tasks in the loop, not the tasks that only follow it.

Blank templates are in `samples/risk-cost-template.csv` and `samples/risk-schedule-template.csv`. The load dialog can also put them in the paste box or download them.

## The formulas

### Sampling

Each iteration draws one value u between 0 and 1 for every row, then turns it into an estimate with the inverse of the row's cumulative distribution. Low is a, most likely is m and high is b.

**Triangular**, the default. With c = (m − a) ÷ (b − a):

- x = a + √(u (b − a)(m − a)) when u < c
- x = b − √((1 − u)(b − a)(b − m)) otherwise

Its mean is (a + m + b) ÷ 3 and its variance is (a² + b² + m² − ab − am − bm) ÷ 18.

**PERT** is a beta distribution stretched over a to b, with shape parameters α = 1 + 4(m − a) ÷ (b − a) and β = 1 + 4(b − m) ÷ (b − a). Its mean is (a + 4m + b) ÷ 6 and its variance is (mean − a)(b − mean) ÷ 7. The beta has no closed-form inverse, so the page tabulates its cumulative distribution at 4,096 steps with the trapezoid rule and interpolates. PERT puts less weight in the tails than a triangle with the same corners, so its spread is narrower.

A row whose low equals its high is a fixed value.

The random numbers come from mulberry32, a small 32-bit generator. The cost run and the schedule run each start their own stream, derived from the seed, so they never reuse the same draws. The same seed, settings and rows repeat a run exactly in the same browser. Another browser can differ in the last digits, because the math functions it uses are not required to round the same way. **New seed** picks another one.

### Correlation

One setting, ρ from 0 to 1, ties all the rows together through one common factor. In each iteration the page draws one shared standard normal value Z₀, and for each row its own standard normal value εᵢ (Box-Muller). Then:

- zᵢ = √ρ · Z₀ + √(1 − ρ) · εᵢ
- uᵢ = Φ(zᵢ), where Φ is the standard normal cumulative distribution
- xᵢ = the row's inverse distribution at uᵢ

The setting ρ is the correlation of the normal scores zᵢ, not of the costs or durations. The rank correlation of any two rows is (6 ÷ π) · arcsin(ρ ÷ 2), close to ρ: 0.29 at 0.3 and 0.79 at 0.8, whatever the rows' shapes. The correlation of the values themselves depends on the shapes. For two rows of the same shape it stays close to ρ. For rows skewed in opposite directions it is lower, and it stays below 1 even at ρ = 1. Each row keeps its own mean and variance at every setting.

At 0 the rows move independently. At 1 every row sits at the same percentile in every iteration. The standard deviations then add up only for rows of the same shape. For example, Tri(0, 0, 10) and Tri(0, 10, 10) each have a standard deviation of 2.36, but at ρ = 1 their total's is 4.63, not 4.71. The same setting applies to the task durations.

The page starts at 0.3. Chapter 12 of the GAO cost guide reports that the Joint Agency Cost and Schedule Risk Handbook recommends 0.3 as a default, and that it is better to put in a nominal correlation than none.

### Cost

Each iteration's estimate at completion is the sum of every element's actual cost to date and its sampled cost still to come. The page reports:

- the percentiles P10, P50, P70, P80 and P90, and the mean;
- the **point estimate**: actual costs plus the sum of the most likely values;
- the confidence level of the point estimate, the reported EAC and the budget, when the file has them: the share of iterations at or below each one;
- the **contingency** to reach the chosen confidence: that percentile less the point estimate, as the GAO cost guide defines it;
- each element's **share of the variance**: cov(xᵢ, total) ÷ var(total). The shares add up to 100%, and correlated elements share credit for the spread they cause together.

### Schedule

Durations are working days still to go after the status date, on a Monday-to-Friday calendar with no holidays. Each iteration samples every duration and runs a forward pass in logic order. A task's earliest start is the latest of the status date and what each predecessor link allows:

| Link | Rule | Earliest start of the successor |
|---|---|---|
| FS | start ≥ predecessor finish + lag | predecessor finish + lag |
| SS | start ≥ predecessor start + lag | predecessor start + lag |
| FF | finish ≥ predecessor finish + lag | predecessor finish + lag − duration |
| SF | finish ≥ predecessor start + lag | predecessor start + lag − duration |

The finish of the iteration is the latest finish of any task. Work starts on the first working day after the status date. A finish of x working days after the status date is the working day on which the x-th day of work ends, rounded up to a whole day. No finish is earlier than the status date: with nothing left to do on a Saturday status date, the finish is that Saturday, not the Friday before. A planned finish before the status date has a confidence of 0%, and the page says no run meets it.

The page reports the P50 and P80 finish dates, the finish at the chosen confidence, the confidence of the planned finish, the finish with every task at its most likely duration and that date's confidence, and the schedule contingency: the working days between that most likely finish and the finish at the chosen confidence.

**Criticality index.** In each iteration the page walks back from every task that finishes last. A predecessor is on the longest path when its link sets the task's start, within a billionth of a day. The criticality index of a task is the share of iterations in which it was on that path. A task linked start-to-start counts as on the path when its start drives the successor.

**Drivers.** The correlation between each task's sampled duration and the finish, across the iterations. The GAO schedule guide describes this kind of sensitivity measure. With correlation above 0, every task correlates with the finish to some degree, so read it alongside the criticality index.

### Percentiles and their error

A percentile uses the definition of Excel's PERCENTILE.INC. Sort the n results as x₁ ≤ … ≤ xₙ, take h = (n − 1)p, and interpolate between the results at positions ⌊h⌋ and ⌊h⌋ + 1. A confidence level is the share of results at or below a value.

The ± beside a percentile is half the width of its 95% interval from the order statistics. The interval runs from the result at rank ⌊np − 1.96√(np(1 − p))⌋ to the result at rank ⌈np + 1.96√(np(1 − p))⌉. It needs no assumption about the shape of the results. It shrinks with the square root of the number of iterations. It measures sampling error only. It says nothing about whether the three-point estimates are right.

## Words

The verdicts and the summary are drafted from the numbers only. They say where a value sits on the S-curve and which rows carry the spread. They never give a reason or name a cause, because the page has none to give.

The copied summary, the CSV file and the printed page carry the invented sample only when the export says it is the invented sample. In a mixed load the printed page leaves the sample section out and prints the same "Left out" line. On the page the sample keeps a visible "Sample, invented" label. When you load your own data for one part only, the exports leave out the other part, which is still the sample, and say so in one line.

## Limits

These are out of scope, and the page says so in its method notes and in the summary:

- **Joint cost and schedule confidence.** The cost and schedule runs are separate. The page does not tie cost to time, so it cannot say how likely it is to meet both at once.
- **Discrete risk events from a risk register.** Every row is uncertainty around an estimate. A risk that may or may not happen, with a probability and an impact, is not modelled.
- **Resource calendars.** The schedule uses one Monday-to-Friday calendar with no holidays and no resource limits or levelling.

Also:

- The schedule models remaining work only. Completed work and actual dates are not read.
- A point is always a decimal point, as on the earned value page, so 1.234 is read as 1.234, not as one thousand two hundred and thirty-four.
- Rollups and totals are judged only when every figure in the file can be read. If any figure is refused, no row is judged or left out until it is fixed.
- A T3 subtotal over a single row whose name differs, such as "Total training" over one task called "Integration", is kept with a note and counted. The grand total still ties, because its first sum runs over plain rows only. Name such a row "Training total" (T2) instead, or remove it.
- Chance ties, measured on generated files of 4 to 39 rows for each kind, with no sum rows at all (20,000 files for the first and third bullets below, at commit e6cbd43, and 3,000 for the second, at commit 5d10950; a 3,000-file rerun of the first and third at 5d10950 gave the same rates within sampling error):
  - An element named with a total word, such as "Total station survey", is left out as a total, with a note naming its row, in 0.02% of files with realistic figures in $1,000 steps, 0.23% in $10,000 steps, and in 1.38% and 0.07% of files with very round figures in $1,000 and $10,000 steps. Most of the very round $1,000 figure comes from the rounding allowance, which such files earn because every figure is a multiple of 1,000.
  - An ordinary-named element gets a false "equals the sum" note in 1.4% of realistic files in $1,000 steps, 12.5% in $10,000 steps, and 6.2% and 6.4% of very round files in $1,000 and $10,000 steps (3,000 files for each kind). Requiring all three figures within $1 gave 0.0%, 6.1%, 2.0% and 2.1% on the same files, but missed most real subtotals (next bullet). Such an element is never left out on figures alone, so the point does not move.
  - With flat zero-padded codes (1000, 1010, 1020 and so on), an ordinary element is left out as a rollup in 0.01% to 0.15% of these files, with a note. With dotted ids it was 0%.
- Real subtotals with ordinary names and flat ids, a group row above or below 2 to 5 elements, 1,000 files for each kind: a group row whose low and high are exact sums is named in 100% of files; one whose range is a root sum of squares in 89% (row above) and 92% (row below); one whose low and high are sums rounded up to $10,000 in 96% of files, and the other 4% are refused. Requiring all three figures within $1 named none of the root-sum-of-squares rows and 3% of the rounded ones.
- An ordinary-named subtotal whose low or high is more than 10% off the sum of its rows, such as "Air vehicle" at 260,000, 300,000 and 380,000 over rows summing to 230,000, 300,000 and 450,000, is counted with no note. Give it a total word, such as "Air vehicle subtotal", or remove it.
- An ordinary-named subtotal whose most likely is rounded, such as "Air vehicle" at 231,000, 301,000 and 451,000 over rows summing to 230,700, 300,900 and 450,600, is counted with no note, because the note needs the most likely within $1 of the sum. Give it a total word, such as "Air vehicle subtotal", or remove it.
- An unlinked activity on a parent WBS node, where every WBS code is used once, reads as a summary and is left out with a note. Add a Type column that marks it as a task.
- A file with an outline column whose rows are sorted by start date, so a task sits directly above a deeper row that is not under it, is refused when that task carries links, and left out with a note when it carries none. Add a Type column that marks such a row as a task.
- A Type column that holds something other than task types, such as disciplines, beside an activity on a parent WBS node that carries links, where every WBS code is used once, still ends in the refusal, and the refusal's advice to mark the row as a task in a Type column would overwrite those values. Add a Summary column set to No on that row instead: the file then loads with the row as a task and its links kept (checked on commit 3850743). Found by the review of commit 5d10950.
- A flat zero-padded code such as 1000 above 1010, 1020 and 1030 is a loose rollup relation. When its low, most likely and high each tie the sum of those rows, it is left out as a rollup with a note, even if it is a real element. Give it a code that does not start the others.
- The rounding allowance is capped at $500 a row. Totals computed from figures rounded to $10,000 or more can miss by more, and are then kept with a note or, for a bare total phrase, refused.
- The cost and schedule streams come from the seed through mulberry32's own stepping. Two seeds that differ by a multiple of 0x6D2B79F5 (1,831,565,813), after the step that derives each stream, give the same stream shifted by one or more draws, so their results are nearly the same. Pick another seed if two runs agree more closely than chance would suggest.
- Each run blocks the page for as long as it takes. On the sample, 10,000 iterations of both runs took about 100 ms in the self-check, measured on a heavily loaded machine. 100,000 iterations take about ten times as long.

## The sample and the tests

`samples/risk-dunlin-cost.csv` has the 14 WBS elements of the earned value sample at a status date of 30 November 2026. Its actual costs follow `samples/dunlin-evm.csv`. `samples/risk-dunlin-schedule.csv` has 37 tasks still to do from that date, with finish-to-start, start-to-start, finish-to-finish and start-to-finish links, leads and lags. Its planned finish is 17 December 2027.

`samples/make-risk.js` writes all four CSV files and the copies embedded in the page. It runs the page's own engine and checks the story the samples tell before it writes anything:

```bash
node samples/make-risk.js
```

The tests pull the core script out of the page and check every formula against closed forms or numbers worked out by hand: the sampler means and variances, the percentile and its error, repeatability from a seed, the sum of independent elements, the effect of correlation (rank correlation at 0.3 and 0.8, each row's own mean and variance, and full correlation for same-shape and opposite-skew rows), a forward pass with every link type, criticality through SS, FF and SF links and on two parallel paths with known probabilities, the confidence figures on a case with known answers, total rows, rollup rows by strict and loose ids, totals by name and subtotals (since the previous total, down to the next, total phrases against word-only names, notes on kept total words, and a CPU-time bound on 800 subtotals), schedule summary and total rows by their links, misread lags, decimal commas, spaces in durations, the kind choice, the exports with the sample, a weekend status date, separate streams, CSV cells made safe, and every refusal.

```bash
node --test tests/risk.test.js
```

## Using this with work data

Program cost and schedule data are often proprietary. Many are controlled unclassified or export-controlled. Your employer's rules decide where they may be loaded, so get approval before you use real program data in any tool, this one included.

The page runs entirely in the browser tab, and nothing is uploaded. It has no code that sends data anywhere, and its Content-Security-Policy blocks network requests. The loaded data is held in memory and is gone when the tab closes.

The Dunlin-2 samples are invented. Their program, elements, tasks, dates and amounts do not describe any real program.

## Sources

- GAO Cost Estimating and Assessment Guide, GAO-20-195G, March 2020, chapter 12, "Step 9: Conduct Risk and Uncertainty Analysis", which begins on page 139. Read for this page: the S curve and contingency measured from the point estimate (page 145), triangular distributions as the typical choice (page 147), correlation widening the distribution and mattering most at the 80th percentile, the 0.3 default in footnote 36, and the note that no confidence level is a best practice (pages 155 to 159). <https://www.gao.gov/products/gao-20-195g>
- GAO Schedule Assessment Guide, GAO-16-89G, December 2015, best practice 8, "Conducting a Schedule Risk Analysis", which begins on page 99. Read for this page: the purpose of a schedule risk analysis (page 99), risk criticality as the share of iterations an activity is on the critical path (page 112), sensitivity as correlation with the finish (page 111), correlation between durations widening the results (pages 115 to 116), and schedule contingency measured from the deterministic finish to a chosen percentile, such as the 80th (page 117). <https://www.gao.gov/products/gao-16-89g>
- The triangular and PERT moments, the order-statistic interval, mulberry32, Box-Muller and the Abramowitz and Stegun approximation 26.2.17 for Φ are standard results, from memory, unchecked against a source in this session. The tests check the moments and Φ against independent values.

Check the guides themselves before you quote them in a formal review.
