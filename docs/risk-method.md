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

Counted as one more element or task, a rollup, total or summary row would double the figures. The page judges such rows on their figures or their links, never on the name alone. A row it leaves out is named, with its row number, in a note under the section heading. The note also appears beside any refusal on the same file. A row it cannot settle is refused with the figures and the fixes, or kept with a note. No such row is ever counted without a note.

"Ties" means equal within the largest of three amounts: one dollar; 0.1% of the sum; or half the column's rounding unit for each summed row. The unit is the largest power of ten, up to 1,000, that divides every non-zero figure in the column, so rounding allows at most $500 a row. A tie that is not exact is named in a note with its difference.

Cost estimates, judged after every figure has been read:

1. **Rollup by WBS id.** Ids are trimmed and lose a trailing separator first, so "1." is 1 and "1.1." is 1.1.
   - *Strict:* a row whose id is the dotted start of other ids by whole segments, such as 1 above 1.1 and 1.2 (but not 1.1 above 1.10). It is a rollup when its low, most likely and high each tie the sum of the lowest rows under it. A rollup is left out. A strict parent that does not tie is refused. The message names each figure that misses, with its value and the sum of the rows under it, and gives both fixes: remove the row if it is a rollup, or give it an id that does not start another id.
   - *Loose:* "1.0" above 1.1 and 1.2, and ids split by - or _, such as 1 above 1-1 and 1_1. A loose parent that ties on all three figures is left out. One that does not tie is an ordinary row, with no refusal.
2. **Total by name.** Inside a longer name the total words are total, totals, subtotal and sub-total, as whole words. Sum counts only as the whole name (T1), so "Lump sum payment" is an ordinary element. A name falls in one of four classes:
   - **T1**, the whole name is a total phrase: Total, Grand total, Subtotal, Sub-total, Sum, TOTAL:, Total 1.1, 1.1 Total. It is a total when its most likely value ties the sum of one row or more. A T1 row that never ties is refused, with its value, the sums it was tested against, and both fixes: remove the row if it is a total, or rename it if it is an element.
   - **T2**, the name ends with total, totals, subtotal or sub-total: "Program total", "Air vehicle subtotal". It is a total over one row or more when its low, most likely and high all tie.
   - **T3**, the name holds a total word elsewhere: "Total station survey", "Subtotal air vehicle". It is a total over two rows or more when all three figures tie.
   - **T4**, any other name. Such a row is never left out. If its low, most likely and high all equal the sum of two or more other rows that are not totals, a note names it as counted as an element, and says to remove it if it is a total. Round three-point estimates tie by chance (50, 100, 150 twice against 100, 200, 300), so the figures alone are not enough to drop it.

   A T2 or T3 row that never ties is kept as a cost element, with a note to remove it if it is a total.

   Sums run over plain rows, whose names hold no total word. A total may sum them over any of these windows:
   - back to the start of the file, or back to any earlier row that holds a total word, so nested totals tie at every level;
   - forward to the end, or to any later such row, for a total placed above its group;
   - the whole file.

   Every row that holds a total word is a bound, whether it ties or not. A plain row never is one. So one missed subtotal does not make the next subtotal miss. The windows depend on names only, so one pass decides them, nearest bounds first. A last pass in row order tests what is left against every other row that is not a total, kept word rows included: "Program total" 340 = 100 + "Total station survey" 40 + 200.

Schedule durations:

1. **Total.** A row whose id or name matches the strict pattern is left out only when it has no predecessors and no other row names it as one. A row linked either way is a task, whatever it is called, so a real task with the id Total stays.
2. **Summary.** A row is a summary when either of these holds:
   - a Type column says Summary, or a Summary column says yes, as `schedule.html` reads its files;
   - an outline number, WBS or id column makes it the dotted start of other rows, even when the ids are plain numbers.

   With no links a summary is left out, and its durations are not read, so they may be blank. With links it is refused: move its links to the tasks under it, or remove the row.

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
- A T3 subtotal over a single row, such as "Subtotal training" over one task, is kept with a note and counted. The grand total still ties, because its sum runs over plain rows only. Name such a row "Training subtotal" (T2) instead, or remove it.
- An element whose name holds a total word, such as "Total station survey", is left out of every window sum. A subtotal over its group then misses, and is kept with a note or, if it is a bare total phrase, refused. Rename the element, for example "Station survey", to let the subtotal tie.
- A subtotal under some groups but not others cannot tie the rows since the total before it, so the file may be refused. Subtotal every group, or none.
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
