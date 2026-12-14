# Baseline

Earned value, schedule health and cost and schedule risk in your browser, as three pages. The earned value page takes a month of earned value data by work package and does the month-end pass in one go: it finds the accounts that tripped a variance threshold, drafts their variance analysis reports, tests the estimate at completion against independent estimates, and checks the data for the usual errors. The schedule page runs the DCMA 14-point check on a schedule export. The risk page runs a Monte Carlo simulation on three-point estimates.

Each page is one HTML file with no dependencies and no build step. Open it and it runs. Nothing is uploaded: the pages have no code that sends data anywhere, and their Content-Security-Policy blocks network requests. Every page opens with an invented sample program, Dunlin-2, so none is empty. All sample data in this repository is invented: no real program, company or person appears in it.

**Who it is for:** a program finance or cost analyst on a cost-reporting program, a control account manager who has to explain a variance, or a small contractor doing earned value in Excel. It mirrors public standards only (EIA-748 as read by the DoD interpretation guide, the DCMA program analysis pamphlet and the GAO cost and schedule guides).

The repository holds three pages that share a top bar:

| Page | File | What it does |
| --- | --- | --- |
| Earned value | `index.html` | Cost and schedule performance, variance drafts, estimates at completion, data checks. Most of this README covers it. |
| Schedule health | `schedule.html` | The DCMA 14-point check on a schedule export: CSV, Microsoft Project XML or Primavera P6 XER. See [The schedule health page](#the-schedule-health-page) and `docs/schedule-method.md`. |
| Risk | `risk.html` | A Monte Carlo simulation on three-point estimates: the chance of finishing within a cost and by a date, the contingency a confidence level needs, and the estimates that drive the spread. See [The risk page](#the-risk-page) and `docs/risk-method.md`. |

## What the earned value page shows

- **Headline:** how many accounts need a variance report, a one-sentence verdict (percent over or under cost, behind or ahead of schedule, and whether the reported EAC is believable), and nine tiles: CPI, SPI, percent complete against percent spent, CV, SV, BAC, EAC, VAC and TCPI to EAC.
- **S-curve:** cumulative planned value over the whole baseline, earned value and actual cost to the status period, and a dashed projection from actual cost to the EAC at the forecast finish.
- **CPI and SPI trend**, with the watch and red bands shaded.
- **Bullseye:** one bubble per control account, SPI across and CPI up, sized by budget.
- **Performance table** in the Format 1 layout (current period, cumulative, at completion). Group it by control account, WBS, CAM, organization or element of cost. Select a row to see that element's own curve, figures and draft.
- **Variance analysis report drafts** for every element over threshold. The numbers, the drivers and the trend are filled in. Cause, impact and corrective action are left blank for a person to write: the page never invents a cause.
- **Forecast:** six independent estimates at completion, where the reported EAC sits among them, the to-complete performance index, and earned schedule with a forecast finish month.
- **Data checks:** fifteen cost-side tests, each listing the work packages that fail.
- **Budget reconciliation** (optional): distributed budget plus undistributed budget is the performance measurement baseline; plus management reserve is the contract budget base.
- **Fixed-price view** (optional): cost-to-cost percent complete, revenue, profit, the loss provision and the cumulative catch-up when the estimate moves.

Copy any draft, copy all drafts, copy the table for Excel, download the table as CSV, or print the page.

## Run it

To try it without installing anything, open the hosted [earned value page](https://ashinde8513.github.io/baseline/), [schedule health page](https://ashinde8513.github.io/baseline/schedule.html) or [risk page](https://ashinde8513.github.io/baseline/risk.html). GitHub Pages serves them from this repository's `main` branch, and each opens with the invented sample program. Read [Using this with work data](#using-this-with-work-data) before you load anything of your own.

To run your own copy, open `index.html`, `schedule.html` or `risk.html` in a browser. That is the whole install. They work offline, from a file share or from any static host.

On the earned value page the sample program loads by default, so the page is never empty. Select **Load your data** to paste rows from Excel, paste a CSV, choose a file, or drop a file anywhere on the page.

To serve it locally instead of opening the file:

```bash
python3 -m http.server 8841
```

## Earned value input

One table with a header row. Paste it straight from Excel (tab-separated), or as CSV with commas or semicolons. The first line decides the separator: a tab if it has one, then a comma, then a semicolon. Windows, Unix and old Mac line endings all work. An Excel workbook itself (`.xlsx`) is not read: save the sheet as CSV, or copy the cells and paste them.

The page reads two shapes and tells them apart by whether there is a period column. There is one exception: a file with a period column that holds a single period is one month's report with its date on it when it has both current-period and cumulative columns, or a `bac` column with at least one value in it. It is read as a snapshot, and a note says so.

**A. Time-phased:** one row per work package per period. This gives the full analysis. Template: `samples/evm-template.csv`.

**Wide, one column per month:** one row per work package and measure, with a column for each month. This is read as shape A. The measure (BCWS, BCWP or ACWP, under any name the page reads for them, such as PV, EV and AC) goes in one of two places:

- in a column of its own, whose cells say which measure the row holds. The column can have any header, even a blank one, and each work package then has a row for each measure. Rows of hours (`BCWS hours`) and of EAC or ETC are read too. Template: `samples/evm-wide-template.csv`.
- or in every month header, such as `BCWS Jan-26`, `Jan-26 BCWP` or `2026-01 Actual Cost`, with one row per work package.

The page takes a file as wide only when it could not load as time-phased or snapshot: it has at least one header that reads as a month, in any of the forms the `period` column accepts, no `period` column, and not a column for each of BCWS, BCWP and ACWP. A file with a `period` column or all three measure columns is read as before, and any month-like headers in it are listed as not used. In a wide file, a column beside the months that reads as one measure, such as `Budget` (read as BCWS), stops the load with a message for that column: rename it `bac` if it is the budget at completion, otherwise remove it. A wide file needs at least two months, in a run with no month missing. Each work package line, its WBS id and element, gathers its rows: the name, CAM and other cells come from the first row that has them, and a `bac`, `eac` or `etc` given on two rows of one line must agree. Every row needs its WBS id. Each month becomes one row per work package line, so totals rows, repeated rows, the per-period or cumulative setting and the status period all work as in shape A, and a note says the file was read this way. Errors name the row and the month column of the file you loaded.

The other columns are judged by their whole header and their cells. A column whose whole header reads as a total (`Total`, `Grand Total`, `FY26 Total`, `Total BCWS`) and whose filled cells are all numbers is left out with a note when every filled cell equals the months on its row (with the measure in the headers: the BCWS months, unless the header names another measure), within $1 or 0.1%: totals are computed from the months. A total column that does not tie stops the load; rename it `bac` if it is the budget at completion. A column for amounts outside the months is one whose whole header is one of `prior`, `previous`, `past`, `future`, `beyond`, `later`, `remaining`, `to date`, `itd`, `ctd`, `inception to date`, `cum`, `cumulative` or `cum to date`, optionally followed by one word such as `period(s)`, `year(s)`, `cost(s)`, `amount(s)`, `dollars` or a measure name, and whose filled cells are all numbers. It stops the load when any cell holds an amount, because those amounts would otherwise be lost; add them as month columns, or use the snapshot layout. When all its cells are blank or zero it is left out with a note. Every other column is an ordinary column whatever its header says, so `Previous CAM`, `Remaining Duration`, `Cum % Complete` or `Total Float` are carried or listed as not used, never refused.

A layout that could be read two ways is refused with a message naming the row or column and the fix: some month headers with a measure and some without, no measure anywhere, a measure in the headers and in a column, two measure columns, a measure cell that is blank or not a measure, the same month twice, one month only, a missing month, per-period and cumulative dollars in one file (such as `BCWS` rows beside `Cum BCWS` rows) or per-period and cumulative rows of one hours measure, or a column and a row that both give the EAC.

**B. Snapshot:** one row per work package with cumulative values and a `bac` column, like one page of a Format 1 report. Current-period columns are optional. Each row's `bac` is that row's own budget: if the same budget sits on every element row of a work package, a note says so, because BAC is overstated when that is the work package budget repeated. Views that need history (the S-curve, the trends, the 3-period and 6-period estimates, earned schedule) show a short explanation instead. Template: `samples/evm-snapshot-template.csv`.

Headers are matched without regard to case, spaces or punctuation, so `Control Account`, `control_account` and `CONTROL-ACCOUNT` are the same column. Text in parentheses is set aside when the rest of the header is a known column, so `Planned Value (PV)`, `Actual Cost (AC)` and `Latest Revised Estimate (LRE)` are read. A header is never matched on its parenthetical alone: `Notes (budget)` stays unused. The parenthetical can correct the rest: `Budget (BAC)` is read as BAC, not as BCWS. A header that names two different measures, such as `BCWS (BCWP)`, is not guessed at. A header with a percent sign or the word percent, such as `Earned (%)` or `BCWP %`, is never read as a dollar column. Columns the page does not recognize are ignored and named in a note. Two columns that read as the same thing stop the load.

| Column | Also read as | Notes |
| --- | --- | --- |
| `wbs` | wbs id, wbs number, wbs element, wbs code | Required. Dotted ids such as `1.4.2` build the WBS hierarchy. |
| `name` | description, title, wbs name, wbs description, work package, work package name | |
| `control_account` | ca, ca id, ca number, control account id, control account number | Defaults to the WBS id, so each work package stands as its own account. |
| `control_account_name` | ca name, ca title, control account title | |
| `cam` | control account manager, manager, owner | |
| `obs` | organization, org, ipt, team, department, performing org, performing organization | |
| `element` | element of cost, eoc, cost element, cost type, resource type | For example Labor, Material, Subcontract, ODC. A work package may have one row per element. |
| `evt` | earned value technique, ev technique, ev method | Used by three of the data checks. |
| `level` | wbs level, outline level, outline, indent, indent level | Optional. A number per row: a row followed by deeper rows is their parent (see **Sum rows**). A level column with no numbers in it is not used. |
| `period` | date, month, period end, fiscal period, status date | Reads `2026-03`, `2026-03-31`, `3/31/2026`, `03/2026`, `Mar-26`, `Mar 2026`, `31-Mar-2026`, `March 31, 2026`. A time of day after the date, as in `3/31/2026 0:00`, is ignored. |
| `bcws` | pv, planned value, budget, plan, planned, budgeted cost of work scheduled | Required. |
| `bcwp` | ev, earned value, earned, budgeted cost of work performed | Required. |
| `acwp` | ac, actual cost, actuals, actual, actual cost of work performed | Required. |
| `bcws_hours`, `bcwp_hours`, `acwp_hours` | budget hours, planned hours, earned hours, actual hours (also hrs, hr) | Optional, for labor. They turn on the rate and efficiency split. |
| `bac` | budget at completion | Required in a snapshot. Optional in shape A, where BAC is the sum of BCWS and the column is checked against it, with one exception (see **Budget from bac** below). When the column totals more than 0.5% above the BCWS in the file, a note warns that the at-completion figures assume the file holds the whole baseline. |
| `eac` | lre, estimate at completion, latest revised estimate | Optional. |
| `etc` | estimate to complete | Optional. EAC is then cumulative ACWP plus ETC. |

A measure can carry a qualifier before or after it: `cum`, `cumulative`, `ctd`, `itd` or `to date` for cumulative, and `cur`, `curr`, `current`, `incremental` or `monthly` for the current period. So `cum_bcws`, `BCWS ITD` and `Cumulative BCWS` are one column, and `cur_acwp`, `Current ACWP` and `Current Month ACWP` are another.

BCWS, BCWP and ACWP must all be per-period or all cumulative. A file that mixes them, such as per-period BCWS beside cumulative ACWP, stops the load with a message naming the three columns. When a file has both current-period and cumulative columns, the current-period columns are used as each period's value and a note says the cumulative ones were left out. Plain `BCWS`, `BCWP` and `ACWP` beside `Cum BCWS`, `Cum BCWP` and `Cum ACWP`, with no columns headed Current, are judged against the Cum set. Over several periods: when each plain value is the change in its Cum value, the plain columns are per period and a note says the Cum columns agree; when each equals its Cum value, they are a copy and are read as cumulative; when each plain value is the change in its Cum value except in a line's first period, the file starts mid-program: what came before the file counts in the cumulative figures and BAC only, never in that period's current figures or the 3- and 6-period estimates, and a note names each such line's row and amount and says that a typing error in the first month's Cum cell looks the same. The amount is counted from the line's first row: at a status period before that row it is not in the cumulative figures, because the file does not say whether it was spent before the file or in a month the line has no row for; otherwise they are read by the per-period or cumulative setting, the Cum columns are not used, and a note names the first row and column where the two disagree. Values agree within $1.50 or 0.1%, since three whole-dollar figures can differ by 1.50. In one period: plain equal to Cum on every row is a copy, so no current-period figures are shown; otherwise the plain columns are the current period's values. Either way a file with one period and both sets is a snapshot and needs a `bac` column. Hours columns follow the same rule on their own, and a Cum hours column is read as cumulative whatever the dollars are. The **Values in the file are** control still overrides. Any other measure column passed over for another of the same measure is named in a note.

Numbers may carry `$`, commas as thousands separators, a `%` sign, and one marker for a negative: parentheses such as `(1,234)`, a leading minus or a trailing minus. Decimals use a point. A comma is accepted only between groups of three digits, so `1,234.5` is read and `1.234,56`, `12,5` and `1234,56` are refused instead of guessed at. A space is accepted the same way, so `1 234` is read and `1 5` is refused. Two negative markers on one number, such as `(-5)`, are refused too. A blank cell, a dash, `(-)` or `n/a` means no value.

**Total rows.** A row whose WBS cell or name is `Total`, `Totals`, `Subtotal` or `Grand Total` is left out, whatever the other cell holds: exports often put the parent id, `All` or a dash in the WBS cell of a total row. The page computes its totals from the work packages, and a note gives the count and the row numbers it left out. Rename a row if it really is a work package.

**Sum rows.** Many exports also carry rows that add up other rows: a row at every WBS level, subtotals, a program total. Counted as work packages they would double BAC, so the page looks for them by id, by name, by position, by level and by figures, in one pass that repeats until nothing changes. A row decided as a sum counts in no other sum. The figures compared are BCWS, BCWP and ACWP in every period (in a snapshot, cumulative BCWS, BCWP and ACWP and `bac`), only those the row states; in a time-phased file a set with a figure in a period the row leaves blank is not its sum, so a work package that runs alone in its months is not taken for its group row. That holds only for a measure the row states somewhere: a plan-only summary row, with BCWP and ACWP blank in every period, is judged on its BCWS. A row ties to a set of rows when every figure is within $1, 0.1%, or half a rounding unit for each row summed and one more for the sum row itself, whichever is larger; the rounding unit is the finest step among the non-zero figures of that measure. A sum row with decimals written coarser than its lines (38.6 over lines in cents) gets half its own finest step instead, with that step taken as at most ten rounding units. A figure's step is the largest power of ten, at most 1,000, that divides it, or for a figure with decimals 0.1 down to 0.00001 from the decimals it uses (0.01 past five decimals). A stray cell with decimals, one whose step is finer than that of nine in ten figures in the file (22,000.50 among round thousands, 10.45 among tenths), does not set the unit. The $1 is never more than one rounding unit, so a file in $M with two decimals ties within 0.01, not within a whole million. One note names every line left out, with its rows and the reason, and gives the largest difference when a tie is not exact. It ends with how to keep a line counted that is a work package of its own: change what matched it (its id, a total word in its name, its level, or its place next to the lines it equals) and paste again.

- **By id.** Ids are trimmed and a trailing separator dropped (`1.` is `1`). A dotted parent (`1` over `1.1`, `1.2` over `1.2.3`, whole segments only) with every figure blank or zero is a heading and is left out. One that ties to the lowest-level rows under it is left out. One that does not tie stops the load, with its figure, the sum under it and the difference. The deepest such parent is named first, so following the fix level by level ends at the true figure. When it is above the sum on every figure that misses, the fix is to add a row under it for the difference with an id not used yet (such as `1.0`) and leave the parent as it is, or to delete the parent and put the difference on such a row. Otherwise: if it is a work package of its own, give it an id that is not above the others (`1.0` in place of `1`); if it is a rollup, delete it or correct it. A loose parent (`1` over `1-1`, `1_1` or `1/1`, or `1.0` over `1.1` and `1.2`) that ties is left out; one that does not is an ordinary row. Element rows under one id and a control account column never make a rollup. Wide files are judged after they are unpivoted.
- **By name.** Inside a longer name only `total`, `totals`, `subtotal` and `sub-total` count (in the name or the element). A name that ends with one (`Program total`, `CA 3 subtotal`) is left out when it ties to one row or more of a set it may sum; a name that holds one elsewhere (`Total station survey`) needs two rows or more. The sets: the other element rows of its work package; the other rows of its control account; every other row; the rows back to the start of the file or to any earlier row whose name holds a total word, or forward the same way; and, as for any name, the lines directly above or below it (**By position**). Those windows sum only rows whose names hold no total word, and a named total that misses is still a boundary, so subtotals and a grand total tie at every level and one missed subtotal does not move the next. A named row that ties to nothing is kept as a work package and named in a note.
- **By position, under any name.** A row equal to the lines directly above it, or directly below it, of any length and not counting lines already left out, is a sum of them. With no total word it needs two lines or more, at least four figures that are not zero, and every figure exact (within half a unit of the file's precision, or 0.1%), with no rounding allowance: in a small file the rounding unit is a guess, and in a file in $K one unit off is rounding, not a sum. It is then left out, and the note names the lines it sums; on fewer figures it is kept and named in a note. A row that ties only within rounding, on any number of figures, is kept, and a note says it may be a subtotal, with the row, its figure and the sum of the lines next to it. One case is left out instead, as a group row rounded from the source: an ordinary name with four figures or more that are not zero, over two lines or more that are every remaining line of one dotted group (all of `1.x` and nothing else), when the row is outside that group and is not one of several dotted siblings itself. Dotted siblings (`1.4` against `1.2` and `1.3`) are never a run of each other, and in a file of siblings only (`1.1` to `1.3`) none is the sum of all the others. Runs above are resolved from the top and runs below from the bottom, so nested subtotals go first and a grand total sums the lines that remain. So a subtotal at the top of its group beside one at the bottom of the next (`S1 AV subtotal` over 1.1 and 1.2, then 2.1 and 2.2 over `S2 GS subtotal`) are both left out. Each row tests its first non-zero figure against running sums and the rest only on a hit. Search cap: of the run ends that share one running sum of that figure, only the four nearest and the farthest are tried, and for a total word the search allows rounding on at most 16 rows (the check itself allows it on every row).
- **By level.** In a file with a `level` column, a row directly followed by deeper rows is the parent of the rows after it down to the next row at its level or above. This rule runs before **By position**. A parent that ties the lines under it that remain is left out, the deepest first (over one line it must equal that line exactly); one with every figure blank or zero is a heading and is left out; one that does not tie is kept and named in a note.
- **By figures, under any name.** A row equal to the sum of every other row, or of the other rows of its control account, over two rows or more, is left out when at least four of its figures are not zero and every figure is exact, as for **By position**. With fewer it is kept and named in a note; a row that ties only within rounding is kept with the note that it may be a subtotal.

**A blank bac in a snapshot.** A blank `bac` beside a stated one in the same work package counts as zero, so the budget can sit on one element row. A work package with no `bac` on any row takes its BCWS to date as its budget, and a note names it.

**Budget from bac.** A time-phased export often stops at the status period, so the BCWS in the file is only the budget to date. When a time-phased file has a `bac` column and no BCWS after the last period with any BCWP or ACWP, a line's `bac` is its budget, but only when every element line of that work package states a `bac`, the line's `bac` is above zero and more than 0.5% above the BCWS in the file for that line, and the work package does not carry the same `bac` on every element line (that may be the work package budget repeated, so the page does not guess). One note gives the `bac` column total, the BCWS in the file, the BAC used, the work packages that took their `bac`, and those that kept their BCWS. The BAC data check lists each line whose budget came from `bac`, as a note when nothing else fails. The page cannot tell a file that stops early from a baseline that ends in that month, so the note carries both readings: if the baseline does end there, the `bac` column and the BCWS disagree and one of them needs correcting. No planned finish, forecast finish or finish projection on the S-curve is shown. Earned schedule, SV(t) and SPI(t) are shown while earned value is below the last planned month in the file, and hidden past it. In every other case BAC stays the sum of BCWS.

**Per period or cumulative.** Time-phased values are read as per-period amounts by default. When there are three or more periods and no work package's BCWS or ACWP ever falls from one period to the next, the page assumes running totals and says so. The **Values in the file are** control overrides the guess either way.

**Status period.** It defaults to the last period with any earned value or actual cost. Step back through earlier months with the arrows beside it.

**Errors.** A value that cannot be read stops the load. The message names the row, the column and the fix, and nothing is loaded until the file is clean. A row with a value beyond the last named column is an error as well: an unquoted comma inside a name shifts every column after it, so put the name in quotes or remove the comma, or give the extra column a header. Rows that are shorter than the header, and extra cells that are empty, are fine. Repeated rows for the same work package, element and period are added together and reported in a note.

### Optional: turning a wide export into the long shape in Excel

The page reads a wide export as it is (see **Wide, one column per month** above). Convert it yourself only if the page refuses the layout, for example when the measure sits in a header row above the months, or if you want the long table for other work. Excel's Power Query does the conversion without formulas (Excel for Microsoft 365, Windows or Mac):

1. Select any cell in the export, then **Data > From Table/Range**. Confirm the range and that it has headers. The Power Query editor opens.
2. Select the columns that describe the row: the WBS id, name, control account, CAM, element, and the measure column if the export has one (a column whose cells read BCWS, BCWP or ACWP). Hold Ctrl, or Command on a Mac, to select several.
3. Right-click one of the selected headers and choose **Unpivot Other Columns**. Every month column collapses into two new columns, **Attribute** (the month) and **Value** (the amount).
4. Rename **Attribute** to `period`.
5. Now bring the three measures side by side:
   - If the export had a measure column, select it, choose **Transform > Pivot Column**, set **Values Column** to `Value`, open **Advanced options** and choose **Sum**. You get one column each for BCWS, BCWP and ACWP.
   - If instead each header combined a measure and a month, such as `BCWS Jan-26`, first select `period`, choose **Split Column > By Delimiter**, split on the space at the left-most delimiter, and name the two parts `measure` and `period`. Then pivot `measure` as above.
   - If each measure came as its own export, do steps 1 to 4 for each one, rename **Value** to `bcws`, `bcwp` or `acwp`, and combine the three with **Home > Append Queries**. The page adds the three rows for a work package and period together and says so in a note.
6. **Home > Close & Load**. Copy the loaded table with its header row and paste it into the page, or save the sheet as CSV.

Month headers such as `Jan-26`, `2026-01` or `1/31/2026` are all read as months. If the export holds running totals, leave them as they are and set **Values in the file are** to Cumulative.

## How the numbers are built

Dollars are summed first, from work package up to control account, each WBS level, CAM, organization, element of cost and the total. Every ratio is then computed from the sums, so a total is never an average of ratios. A ratio with a zero base is shown as a dash, never as zero or infinity.

### Variances and indices

| Measure | Formula |
| --- | --- |
| Schedule variance | SV = BCWP − BCWS |
| Cost variance | CV = BCWP − ACWP |
| Schedule variance percent | SV% = SV ÷ BCWS |
| Cost variance percent | CV% = CV ÷ BCWP |
| Schedule performance index | SPI = BCWP ÷ BCWS |
| Cost performance index | CPI = BCWP ÷ ACWP |
| Percent complete, spent, scheduled | BCWP ÷ BAC, ACWP ÷ BAC, BCWS ÷ BAC |

BCWS is the budgeted cost of work scheduled (planned value), BCWP the budgeted cost of work performed (earned value), and ACWP the actual cost of work performed. Source: EIA-748 as read by the [DoD EVMS Interpretation Guide](https://www.acq.osd.mil/asda/dpc/api/ipm/policy-guidance.html) and the [DoD EVM definitions](https://www.acq.osd.mil/asda/dpc/api/ipm/evm-definitions.html).

### At completion

| Measure | Formula |
| --- | --- |
| Budget at completion | BAC = sum of BCWS over all periods (shape A), or the `bac` column (shape B) |
| Estimate at completion, reported | Sum of work package EACs, used only when every work package with work remaining has one |
| Estimate at completion, calculated | ACWP + (BAC − BCWP) ÷ CPI, or ACWP + (BAC − BCWP) when CPI has no value. Marked "calculated" wherever it appears |
| Variance at completion | VAC = BAC − EAC, VAC% = VAC ÷ BAC |
| To-complete performance index | TCPI to BAC = (BAC − BCWP) ÷ (BAC − ACWP). TCPI to EAC = (BAC − BCWP) ÷ (EAC − ACWP) |

In a time-phased file a work package's EAC is the value at or before the status period, or the earliest later one if none has been reported yet. That keeps the analysis honest when you step back to an earlier month.

**EAC realism.** A gap between CPI and TCPI to EAC of more than 0.10 is flagged: optimistic when the work that remains would need a better index than the program has achieved, padded when it would need a much worse one. Source: [DCMA-EA PAM 200.1](https://www.dcma.mil/Portals/31/Documents/Policy/DCMA-PAM-200-1.pdf), the EVMS Program Analysis Pamphlet, item 5.12. The GAO guide gives a tighter rule of thumb: an EAC is too optimistic when TCPI is more than 5 points above CPI.

### Independent estimates at completion

Each is ACWP + (BAC − BCWP) ÷ a performance factor.

| Estimate | Performance factor |
| --- | --- |
| CPI | Cumulative CPI |
| CPI × SPI | Cumulative CPI times cumulative SPI |
| Weighted | 0.8 × CPI + 0.2 × SPI. The weights are a common choice and a judgment call |
| 3-period CPI | BCWP of the last three periods ÷ ACWP of the last three periods |
| 6-period CPI | The same over six periods, when the file has six |
| Budgeted rate | 1: the remaining work runs exactly to budget |

The page shows the range and where the reported EAC sits in it. Source: the [GAO Cost Estimating and Assessment Guide](https://www.gao.gov/products/gao-20-195g) (GAO-20-195G).

### Earned schedule

C is the number of whole periods whose cumulative BCWS is at or below cumulative BCWP. ES = C + (BCWP − BCWS at C) ÷ (BCWS at C+1 − BCWS at C). AT is the number of periods elapsed. SV(t) = ES − AT. SPI(t) = ES ÷ AT. Forecast duration = planned duration ÷ SPI(t), shown as a finish month. SPI drifts back to 1.00 as work completes, so a late program looks healthy at the end; SPI(t) does not. Source: Walt Lipke, "Schedule Is Different", The Measurable News, 2003.

### Labor rate and efficiency

When hours are present: earned rate = BCWP ÷ earned hours, actual rate = ACWP ÷ actual hours, rate variance = (earned rate − actual rate) × actual hours, and efficiency variance = (earned hours − actual hours) × earned rate. The two add up to the labor cost variance exactly, and a test holds that identity.

### Thresholds

An element needs a variance analysis report when **both** the percent and the dollar threshold are exceeded, favorable or unfavorable. When the base of a percent is zero, the percent test counts as exceeded.

| Basis | Default |
| --- | --- |
| Current period cost or schedule variance | 10% and $25,000 |
| Cumulative cost or schedule variance | 10% and $50,000 |
| Variance at completion | 10% and $100,000 |
| Index watch line and red line | below 0.95 and below 0.90 |

These are defaults only. Real thresholds come from the data requirements on your contract, and every one of them can be changed under **Change thresholds**. Thresholds are applied at the control account by default, or at a WBS level you choose.

### Data checks

1. Earned value stays within the budget (cumulative BCWP no greater than BAC).
2. A `bac` column equals the sum of time-phased BCWS.
3. Every actual cost has earned value behind it.
4. Every earned dollar has cost behind it.
5. No actual cost on work without a budget.
6. Finished work is closed: no estimate to complete and no new actual cost once BCWP equals BAC.
7. No EAC is below actual cost to date (from DCMA-EA PAM 200.1).
8. EACs have been updated: an EAC still equal to BAC on work over 20% complete with a CPI below 0.90 is flagged.
9. No negative BCWS, BCWP or ACWP in a period.
10. Level of effort is at most 15% of the budget.
11. 0/100 is used only on work inside one period.
12. 50/50 is used only on work spanning at most two periods.
13. No gaps in the period series.
14. Every row has a control account.
15. CPI and SPI sit between 0.5 and 1.5 on any work package holding at least 1% of the budget.

Checks 10 to 12 are rules of thumb and are shown as notes, not failures. Checks 11 and 12 follow the [CMS earned value measures](https://www.cms.gov/Research-Statistics-Data-and-Systems/CMS-Information-Technology/EarnedValueManagement/Downloads/EV_Measures.pdf). The 15% level of effort share is a common rule of thumb; no published contract threshold was found for it.

### Fixed-price view

Percent complete = ACWP ÷ EAC. Revenue to date = price × percent complete. Booking rate = (price − EAC) ÷ price. Profit to date = revenue − ACWP while the EAC is at or below the price. Above it, the whole expected loss, price − EAC, is recognized, with a provision of (EAC − price) × (1 − percent complete). The cumulative catch-up is profit to date at the new EAC less profit to date at the prior EAC. This is a simplified illustration of over-time revenue recognition (ASC 606) with the loss provision of ASC 605-35. It is not accounting advice.

## The earned value sample program

`samples/dunlin-evm.csv` is the "Dunlin-2 satellite bus": an invented cost-type program with 24 monthly periods from January 2026, 14 work packages in 7 control accounts, a budget of $48.4M and status at November 2026. Every name and number in it is made up. `samples/make-dunlin.js` generates it, and running that script also refreshes the copy inside `index.html`.

It is built to give the page something to say:

- **Four of the seven control accounts need a variance report** at the default thresholds.
- **Avionics (1.4)** is overrunning on labor through both rate and efficiency. It trips the current and cumulative cost thresholds with a CPI of 0.83.
- **Propulsion (1.3)** is behind schedule because a subcontracted valve is late. It trips the cumulative schedule threshold with an SPI of 0.88, and the current one, favorably, as the work starts to catch up.
- **Assembly, integration and test (1.6)** trips both cost thresholds with a CPI of 0.85.
- **Flight software (1.5)** is slightly ahead and under cost to date, but slipped enough in November to trip the current schedule threshold.
- **Program management (1.7)** is level of effort and sits on plan.
- **Three data checks fail.** Work package 1.2.1 is finished but still booked cost in November. Work package 1.4.1 reports an EAC below what it has already spent. Work package 1.6.1 still reports an EAC equal to its budget at 76% complete with a CPI of 0.85.
- **The reported EAC looks optimistic.** At $48.70M it is below all six independent estimates ($50.16M to $52.69M), and finishing at it needs a TCPI of 1.08 against a CPI of 0.94.
- **Earned schedule** puts the program half a month behind, with a forecast finish of February 2028 against a plan of December 2027.

## The schedule health page

`schedule.html` runs the 14 checks of the DCMA program analysis pamphlet on a task export, shows which pass, fail or have no data, and lists the tasks behind each result. It reads a CSV or pasted cells, a Microsoft Project XML file or a Primavera P6 XER file, and tells them apart by content, not by file name. The XML and XER readers turn the file into the same rows the CSV reader gives, so one parser and the same 14 checks serve all three. What a reader cannot represent is named in a note above the checks, task by task, and a file it cannot read is refused with the line of the fault. Columns, formats, the checks and every choice the page makes are in `docs/schedule-method.md`.

**The Project XML and P6 XER readers were built and tested on files this project generated itself. They have since read four small public sample files and no export from a working schedule.** `samples/make-schedule.js` wrote `samples/schedule-dunlin.xml` and `samples/schedule-dunlin.xer` from the published schema documentation and from memory. The menu steps for exporting, the XER file layout and the XER code values (such as TT_Task, PR_FS and CS_MSO) are from memory, and the method doc marks each one unchecked. Until the readers are tried on exports from working schedules, expect a real file to be refused or misread in ways the tests could not show, and compare a first result with your scheduling tool before you rely on it.

On 2026-12-11 the readers read four public sample files. A second parser, written separately for the check, agreed with the page on every field compared: names, durations, total float, start and finish dates, and links. `P01_CPM.xer` (its header says P6 16.1) has 32 activities and 46 links. `MDL4RA.xer` (its header says P6 22.12) has 62 activities and 87 links of types FS, SS and FF, 4 of them with lags. `mspdisplittask.xml` (Project XML, SaveVersion 12) has 2 tasks and no links. `mspdiavailability.xml` (SaveVersion 12) holds only the project summary task, and the page refuses it with "This Project XML file has no tasks." The files came from the public MPXJ, xercheck and exupery projects on GitHub. Neither they nor the check script are kept in this repository, so these counts cannot be rerun from it. None of them holds progress (every activity is not started), a constraint, a baseline, an inactive task, an elapsed duration, activities on different calendars, or a Project link or lag. The readers are still untested on real exports for all of those.

- **Sum rows.** A summary row is recognised by what the file says, not by its figures: a Summary column, a type that holds "summary", the P6 type TT_WBS, or the project summary task in a Project XML file. Summary rows are left out of every count and links to them are ignored, with a warning. A file with no Summary or Type column gets a warning, because every row then counts as a task and summary rows distort each percentage. Add a Summary column or remove those rows. Level of effort rows and zero-duration milestones are left out of the task count too.
- **An XER file holds no baseline.** P6 sets the planned dates of unstarted work to its early dates each time it schedules, so they are not a baseline. Checks 8, 11 and 14 say No data for an XER file, and check 13 runs only when the last activity has a hard finish constraint with a date. To check against the baseline, paste the BL Project Start and BL Project Finish columns as CSV.
- **Project XML.** Elapsed durations are taken as the working days from start to finish, percent lags are read as no lag, links through an inactive task are not carried, and a level of effort task counts as a task, because Project has no such type. Each case is named in a note.
- **Calendar.** One Monday-to-Friday calendar with no holidays, whatever the file's calendars say. The page calculates dates in one place only, the critical path test, and calculates float only when the file has none. Elapsed lags are converted at 5 working days for every 7 elapsed days, an average, so a lag can leave a small negative float that your scheduling tool would not show.
- **The goals are prompts for a closer look, not pass marks.** A sound schedule can trip a check for a good reason. Check the pamphlet before you quote a goal in a formal review.
- Never checked for any of the pages: real Safari, a real screen reader and a real print. In Playwright's Firefox build on 2026-12-14, each page worked and logged one console error, for `/favicon.ico`.

## The risk page

`risk.html` runs a Monte Carlo simulation on three-point estimates, a low, a most likely and a high value for each cost element or task. The cost side gives the confidence of the point estimate, of the reported EAC and of the budget, the P50 and P80 estimates at completion, the contingency to a chosen confidence, and each element's share of the variance. The schedule side gives the finish distribution, the confidence of a planned finish, the schedule contingency, a criticality index for each task and the durations that drive the finish. The distribution is triangular or PERT, one setting ties every row together (0.3 to start), and a seed makes a run repeat. Input columns, formulas and the full list of limits are in `docs/risk-method.md`.

- **Sum rows.** A row that adds up other rows would double the figures if it were counted as one more element or task, so the page judges rows on their figures or their links, never on the name alone. A rollup, total or summary row it recognises is left out and named in a note with its row number. A row it cannot settle is refused, with the figures and the fixes, or kept with a note. The rules by id, by name and by position are in the method doc.
- **Measured limits that stay open.** An ordinary-named subtotal is counted twice with no note when its most likely is not within $1 of the sum of its rows (one rounded to $1,000 or $10,000, for example), when its low or high is more than 10% from their sums, or when it is not next to them. On generated files with no sum rows at all (3,000 per cell, commit 5d10950), a false "equals the sum" note appeared on 1.4% of realistic files in $1,000 steps and 12.5% in $10,000 steps. For real subtotals with ordinary names whose most likely is the exact sum of their rows, the page notes 100% of exact sums, 89% to 92% of root-sum-of-squares ranges and 96% of ranges rounded up to $10,000; the rest of those, 3.6% and 3.7%, are refused. Flat zero-padded codes can leave out a real cost element, with a note, and an outline file sorted by start date can leave out or refuse a real task. The method doc has the rest.
- **Not modelled.** The joint confidence of cost and schedule, discrete risk events from a register, resource calendars and levelling. Cost and schedule are separate runs. The schedule models remaining work only, on one Monday-to-Friday calendar with no holidays.
- **The simulation measures sampling error, not estimate quality.** The plus-or-minus beside a percentile says nothing about whether the three-point estimates are right. The page's own wording never gives a cause.

## Tests

```bash
node --test
```

No packages are needed. `tests/evm.test.js` reads `index.html`, pulls out the `<script id="core">` block and checks every formula against numbers worked out by hand, with the arithmetic written beside each expected value. It also covers the edge cases: zero denominators give no value rather than NaN or infinity, blank cells, negatives, both input shapes, cumulative detection, and bad rows reported with their row number. It compiles every script block as a syntax check, confirms the page holds no network or storage calls, and confirms the embedded sample and templates match the files in `samples/`. `tests/schedule.test.js` and `tests/risk.test.js` do the same for the schedule health and risk pages. The same command runs in GitHub Actions on every push.

## Earned value limitations

- **Monthly periods only.** Every period is mapped to a calendar month. Weekly periods and fiscal calendars that do not follow calendar months are not supported. `Mar-26` is read as March 2026, and `3/4/2026` as March.
- **One currency, in dollars.** Numbers use the US format: a comma for thousands and a point for decimals. A file written with decimal commas, as many semicolon-separated exports are, is refused cell by cell rather than misread. Convert the numbers before loading it.
- **Sum rows are recognized by id, by name, by position, by level and by figures** (see **Sum rows**). A sum row is still counted, with no note, when nothing ties it to the rows it sums: its id is not related to theirs, its name holds no total word, there is no `level` column, it is not next to the lines it sums (rows of other groups sit between) and it does not sum every other row or its control account; or when its run ends past the search cap, which happens when five or more lines whose first figure is zero sit between the row and the far end of its run. It is also counted with no note when its id is a dotted sibling of the lines it sums (`1.9` directly above `1.1` and `1.2`), even when it ties exactly, because dotted siblings are never a sum of each other. A row that ties only within rounding is counted with a note. It is counted with a note when it ties on fewer than four non-zero figures, or when its name holds a total word and it ties nothing. A sum row whose figures differ from the rows it sums by more than the tolerance is kept as a work package (a dotted parent stops the load). The other way round, a real work package that equals the lines next to it, or all other rows, on four figures or more is left out, and the note names it. In a file of three or four lines in round thousands that happens by chance: the reviewer found it in 20 of 20,000 random such files, and in none of 80,000 realistic ones. In a snapshot in $M with two decimals, where most figures are a few hundredths, it happened in 13 of 2,000 generated files in our runs (commit 9fa3ed9) and in 6 of 300 in a reviewer's (commit 234ad78), each named. The other way, an unnamed group row rounded from the source (its figure is the rounded true sum, not the sum of the rounded lines) is often off by a unit or more. Over one whole dotted group it is left out; otherwise it is kept with the may-be-a-subtotal note. The whole-group rule can also leave out a lone work package next to a whole dotted group when tiny figures in $M with two decimals happen to equal it within rounding, always named: in a reviewer's sets of 400 files where every row is a work package, the files losing one rose from 8 snapshots and 7 time-phased files on commit 9fa3ed9 to 26 and 55 on commit 234ad78, the same on 9aac8e1, and none in $K with one decimal or round thousands. In generated files with such a group row above or below dotted lines (120 snapshots and 120 time-phased files per scale, 60 wide files), 106 to 119 of 120 and 53 to 58 of 60 read right at every scale but $M with two decimals. In $M with two decimals 73 of 120 snapshots, 45 of 120 time-phased files and 23 of 60 wide files read right in our runs on commit 9aac8e1, the newest measured. A reviewer's runs gave 80 of 120 snapshots, 34 of 120 time-phased files and 18 of 60 wide files on commit 234ad78, and 34 of 60 snapshots, 22 of 60 time-phased files and 14 of 30 wide files on 9aac8e1. The rest carry the note. None kept a group row with a non-zero figure with no note; a group row whose figures are all zero is kept with no note, which changes no total. On files with no sum rows at all the note appears by chance on tiny figures: in our sets of 500 per scale, 70 snapshots and 36 time-phased files in $M with two decimals, 1 whole $K snapshot, none at the other scales; on 234ad78 a reviewer saw it on 2 of 300 round-thousand snapshots, on 33 of 300 snapshots in $M with two decimals and on 25 of 300 time-phased files in $M with two decimals. A stray cell does not set the rounding unit, but when more than about one figure in ten carries the extra decimal the unit drops to it, and a group row rounded from the source then reads as a work package with no note (246.6 read as 397). In a reviewer's sets of 320 files (commit 234ad78) that happened in none with one stray cell, 12 and 26 with three (in BCWP and ACWP, in BCWS and BAC), 100 with six and 180 with ten. A second set of 320 files gave 24 with three and 98 with six on 234ad78, and 18 and 78 on 9aac8e1. A group row written with fewer decimals than its lines is judged on its own finest step (see **Sum rows**), which helps only when that step is a decimal coarser than the lines' rounding unit. A group row in whole numbers rounded one place coarser than its lines ($10 over whole dollars, $10K over $1K) still reads as a work package with no note: in a reviewer's sets of 40 files each (commit 9aac8e1) that happened in 37, and the other 3 carried the may-be-a-subtotal note. A group row rounded to $10K with its ACWP in cents, over lines in $1K, gave BAC 3,704,000 against a true 2,424,000. Windows of rows above or below a total follow the order of each line's first row, so a total row in a long file is placed by its first period.
- **A snapshot with a date is recognized in two layouts:** a single period with both current-period and cumulative columns, or a single period with a `bac` column that has at least one value. Any other file with a period column is read as time-phased, where BAC is the sum of the BCWS in the file. A time-phased export that stops at the status period understates BAC unless it has a `bac` column (see **Budget from bac**).
- **No baseline history.** BAC is whatever the file says. The page cannot see replans, reserve draws or an over-target baseline. Undistributed budget and management reserve are typed in by hand.
- **The WBS hierarchy comes from dotted ids.** Other numbering schemes still group by control account, CAM, organization and element.
- **A reported EAC is used only when every open work package has one.** Otherwise the EAC is calculated from CPI and marked as calculated, and the realism test has nothing to test.
- **A snapshot has no history,** so trends, the S-curve, the 3-period and 6-period estimates and earned schedule are not shown.
- **Earned schedule is linear inside a month** and is computed from the plan in the file, so a rebaselined plan moves it.
- **The drafts are a starting point.** They state the numbers. The cause, the impact and the corrective action are the analyst's to write.
- **The default thresholds are not your contract's.** Change them to match the data requirements you report against.
- **Large files load in seconds.** Load time grows in step with the file. A wide file takes about half again as long as the same data in long form, because each month cell becomes its own row: about 3.5 s of CPU for 50,000 wide rows by 12 months. Sum rows stay close to linear: 72,000 time-phased rows with a total row on every work package, or an unnamed subtotal over every four, load in under 2 s of CPU; a 72,000-line snapshot of the second kind takes about 3 s, about 2.3 s of which is reading the file.
- **The data checks are cost-side only.** Schedule-quality checks live on the Schedule health page.
- **The fixed-price view is an illustration.** It ignores variable consideration, multiple performance obligations and uninstalled materials.
- **It is not a certified earned value management system** and does not produce contract deliverables. It reads pasted tables and CSV, not the native files of cost tools.
- **Inside a frame** (some hosted viewers), browsers block downloads and printing, so the page hides those buttons and offers the copy buttons instead.
- It needs a current browser: the page uses the CSS `light-dark()` function for its light and dark themes.

## Using this with work data

The pages keep your data in the browser tab. It is held in memory, never written to storage, and gone when the tab closes. There is no server, no account and no analytics, and you can confirm that by reading the source or by disconnecting from the network and reloading.

That does not make it right to load any data anywhere. Program cost and schedule data is often proprietary, controlled unclassified or export-controlled, and your employer's rules decide where it may be opened. Get approval before you use this page on real program data. Never put such data on a personal machine or a public site, and never commit it to a repository: `.gitignore` leaves data files dropped beside the page out of commits as a backstop, not as permission.

All sample data in this repository is invented: the Dunlin-2 program, its work packages, tasks, dates and amounts. No real program, company or person appears in it, and the samples describe no real program.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The earned value page: styles, core math, interface and the embedded sample |
| `schedule.html` | The schedule health page |
| `risk.html` | The risk page |
| `tests/evm.test.js`, `tests/schedule.test.js`, `tests/risk.test.js` | Tests for the core math and the guarantees of each page |
| `docs/schedule-method.md` | How the schedule page and its three readers work, with their limits |
| `docs/risk-method.md` | How the risk page works, with its limits |
| `samples/dunlin-evm.csv` | The invented sample program, time-phased |
| `samples/make-dunlin.js` | Generator for the earned value sample |
| `samples/evm-template.csv` | Blank layout for time-phased data |
| `samples/evm-snapshot-template.csv` | Blank layout for a snapshot |
| `samples/evm-wide-template.csv` | Blank layout for a wide export, one column per month |
| `samples/schedule-dunlin.csv`, `samples/schedule-dunlin.xml`, `samples/schedule-dunlin.xer` | The invented schedule in the three formats. The XML and XER files were written by the generator, not exported by a scheduling tool |
| `samples/schedule-template.csv` | Blank layout for a schedule |
| `samples/make-schedule.js` | Generator for the schedule samples |
| `samples/risk-dunlin-cost.csv`, `samples/risk-dunlin-schedule.csv` | The invented risk samples |
| `samples/risk-cost-template.csv`, `samples/risk-schedule-template.csv` | Blank layouts for the risk page |
| `samples/make-risk.js` | Generator for the risk samples |
| `PROJECT_STATE.md` | Current status and the exact next step |

## License

MIT. Copyright (c) 2026 Resonance Ventures LLC. See `LICENSE`.
