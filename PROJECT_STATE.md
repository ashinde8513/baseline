# PROJECT STATE — baseline

Last updated: 2026-12-04

## Current status
- Baseline is a pair of self-contained browser pages for program finance work. `index.html` is the earned value page and `schedule.html` is the schedule health page. They share one top-bar navigation and one visual family with Tickmark.
- The earned value page reads time-phased or snapshot data by work package, finds the accounts over a variance threshold, drafts their variance analysis reports, tests the reported estimate at completion against six independent estimates and the to-complete index, computes earned schedule, runs cost-side data checks, and offers a budget reconciliation line and a fixed-price revenue view.
- The schedule health page reads a task export (CSV or pasted cells), builds the network, computes float when the file has none, scores the DCMA 14-point checks with a drill-down to the failing tasks, and writes a short summary. Its method notes are in `docs/schedule-method.md`.
- Everything runs in the browser tab. The pages have no dependencies, no network code and no storage code, and a Content-Security-Policy meta tag blocks network requests.
- The invented sample program, the Dunlin-2 satellite bus, loads by default on both pages. `samples/make-dunlin.js` regenerates `samples/dunlin-evm.csv` and the copy embedded in `index.html`. `samples/make-schedule.js` does the same for `samples/schedule-dunlin.csv` and `schedule.html`. Both generators leave the files byte-identical when nothing changed.
- The folder is a local git repository on `main` with no remote. Nothing has been pushed or published. Publication (a public GitHub repository, GitHub Pages and a card on resonance-ventures.com) waits for Arya's approval.
- Private demo copies of both pages exist as Claude artifacts, visible to Arya only. They are the same files with the Content-Security-Policy line removed, because the artifact host sets its own.

## Validation (2026-12-04)
- `node --test` from the repository root: 81 tests, 81 pass, 0 fail (49 earned value, 32 schedule), on Node 22 and Node 26. Expected values in the tests are worked out by hand.
- Independent code review of both pages. The earned value formulas matched a separate implementation in 600 randomized runs. The schedule engine was run on 5,000 random networks and the review found no engine error. The review's findings were fixed: 16 on the earned value page (mostly input handling) and 13 on the schedule page (mostly results that could mislead, and weak tests). A second review of those fixes found 9 more issues, and a third review of that round found 10 (3 of them wrong readings of plausible files), all fixed and covered by tests. The third review compared the old and new code on about 100,000 generated headers, 4,000 numbers and 3,000 files. A fourth review of that round found 9 more (3 of them wrong readings of plausible files), fixed and covered by tests; its own repro scripts were re-run on the fixed page and every case now reads as expected. This last round of fixes has not had its own independent review, and every earlier round needed one.
- Browser checks from a local server at 1280, 768, 375 and 320 pixels, light and dark: no page-level horizontal scroll, no clipped or colliding chart labels, keyboard reachable with a visible focus ring, zero console messages. The error state names the row and column and loads nothing.
- Embedded-frame check: both pages render inside a sandboxed frame that allows scripts only, with downloads and printing hidden and copy offered instead. A chart whose frame is sized late is now redrawn on a timer.
- Offline check: both pages were opened from `file://` in headless Chrome with name resolution blocked. The sample rendered with its charts and nothing was logged.
- Print check: both pages were printed to PDF from headless Chrome (18 landscape pages and 11 portrait pages). The text holds no NaN or undefined and no buttons, and the pages that were looked at are usable as a handout. Each variance draft now prints whole on one page.
- Sources read before citing: GAO-20-195G for the independent estimate formulas and the rule of thumb on TCPI against CPI, and the CMS earned value measures guide for the 0/100 and 50/50 methods. The 0.10 gap between CPI and TCPI to EAC is cited to DCMA-EA PAM 200.1 (October 2012), item 5.12.
- Not verified: a double-click from Finder in desktop Chrome and Safari; a real file download; the real print dialog; the primary clipboard call (the fallback was the one seen to work); Safari and Firefox; the pages inside the real artifact viewer; the GitHub workflow, which has never run; the Power Query steps in the README; the Microsoft Project and Primavera P6 export steps in `docs/schedule-method.md`; the text of PAM 200.1 beyond the item 5.12 heading, including the form of the BEI denominator, which was written from memory; the dcma.mil and acq.osd.mil links, which refuse automated readers.

## Known limits
- Periods are calendar months. Weekly periods and fiscal calendars that do not follow calendar months are not supported.
- One currency in US number format. A decimal comma is refused cell by cell, not misread.
- In a time-phased file BAC is the sum of the BCWS in the file, so an export that stops at the status period understates BAC. The page warns when a `bac` column disagrees. A snapshot file uses its `bac` column, and a file with one period and a `bac` column in use is read as a snapshot.
- Rows named Total, Subtotal or Grand Total, and variants such as `Sub-total`, `TOTAL:` and `1.1 Total`, are left out whatever their WBS cell holds, and the note gives their row numbers. A work package whose whole name is one of those words is left out with them. A rollup row under any other name, such as `Report total`, is added in as if it were a work package.
- In a time-phased file the same budget on every element line of a work package is read as each line's own budget or as the work package's budget repeated, whichever is nearer the BCWS in the file. The BAC check passes when either reading ties.
- A reported EAC is used only when every open work package has one. Otherwise the EAC is calculated from CPI and the realism test has nothing to test.
- A snapshot file has no history, so the S-curve, the trends, the 3-period and 6-period estimates and earned schedule are not shown.
- In a snapshot each row's `bac` is that row's own budget. When the same budget sits on every element row of a work package the page warns, because BAC is overstated if that is the work package budget repeated. It does not guess.
- A file with one period is read as a snapshot when its `bac` column has at least one value. A blank `bac` beside a stated one in the same work package counts as zero. A work package with no `bac` on any row takes its BCWS to date as its budget, and the page names it.
- In print, bubble labels on the schedule-against-cost chart can sit on top of each other, the element detail draft can split across two pages, and the schedule page prints its status date and limit boxes.
- The schedule page uses a Monday-to-Friday calendar with no holidays, and one calendar for every task.
- The level-of-effort share and the 0/100 and 50/50 checks are rules of thumb and appear as notes, not failures.
- The earned schedule citation (Lipke, 2003) was written from memory and not re-checked against the source.
- Neither page is a certified earned value management system, and neither produces contract deliverables.

## Exact next step
1. Arya decides on publication. On approval: create the public repository `ashinde8513/baseline`, push `main`, confirm the `test` workflow passes on GitHub, turn on GitHub Pages for `main`, open both live pages and check that the sample renders with no console errors, then add the Baseline card to resonance-ventures.com.
2. Open `index.html` and `schedule.html` from Finder in Chrome and Safari to confirm the offline path. On each page load its template from `samples/`, download one CSV and open the print preview.
3. Try each page on an export with the real column layout but non-sensitive numbers: a time-phased cost export for `index.html`, and a Microsoft Project or P6 task export for `schedule.html`. Record any header that is not recognized and add it as an alias with a test.
4. Next feature, if wanted: accept the `bac` column as the budget in a time-phased file with several periods that stops at the status period, and accept a wide export (one column per month) in the paste box so the Power Query step in the README is no longer needed.

## Recent sessions
<!-- SESSIONS:newest-first -->
### 2026-12-04 — Claude — Fourth review round
- A fourth independent review found that three rules from the round before were wrong on plausible files, now corrected: a total row is left out whatever its WBS cell holds (kept, `All,Grand Total` doubled every figure); one period with a `bac` column in use is a snapshot even when some cells are blank or `$ -`; and `Work Package (WBS)` is the WBS column again.
- Also fixed: a work package with no `bac` in a snapshot takes its BCWS to date and is named in a note; the BAC check and the BAC warning accept equal budgets on element lines under either reading; a negative index prints the same minus sign as money and percent; the BEI evidence lists tasks finished after the status date.
- The total-row note now gives the row numbers it left out.

### 2026-12-04 — Claude — Second and third review rounds
- The third review found that the second round had gone too far in three places, now corrected: only `(BAC)` corrects a budget header and any other parenthetical is set aside (`Planned Value (Month)` is planned value again); a one-period file is a snapshot only when every row has a `bac`; a row with its own WBS id is never dropped as a total for its name. Also fixed: the BAC data check compares a repeated budget once per work package, a snapshot with the same budget on every element row says so, the BEI headline counts only finishes up to the status date, and percent, index and signed amounts that round to zero carry no sign.
- Found in the browser and fixed: the `hidden` attribute did nothing on elements with their own display rule, so a snapshot still showed the status period stepper and the per-period switch, and the schedule legend listed lines that were not drawn. Both pages now carry a `[hidden]` rule.
- A review of the first fixes found 9 issues, now fixed with tests. Earned value page: a file with one period and a `bac` column is read as a snapshot, with cumulative or plain columns; `Budget (BAC)` is read as BAC; a header with a percent sign or the word percent is never read as dollars; more total-row labels are left out; a space is accepted only as a thousands separator; an amount that rounds to zero prints without a minus sign; a budget repeated on each element line is counted once in the BAC warning; the extra-cell error names both likely causes.
- Schedule page: the headline blames missing baseline finishes for a low BEI only when at least 95% of the tasks due are finished, so work finished early no longer hides a missed task; a predecessor such as `1-20` is reported as an unknown id, not read as a 20-day lead.

### 2026-12-04 — Claude — Review, fixes and local commit
- Ran an independent code review and a browser pass on each page and fixed the findings. On the earned value page: a file with one period and both current and cumulative columns is read as a snapshot, Total rows are left out, numbers with a decimal comma or two signs are refused, more header and period forms are read, a workbook is refused with a hint, and a `bac` column that disagrees with the BCWS in the file raises a warning. On the schedule page: BEI lists the tasks with no baseline finish and says when they are the cause, a failing value never prints equal to its goal, a predecessor such as `1+3d` is read, and the Resources check reports no data when the file has no durations.
- Renamed the invented sample to Dunlin-2, because its first name matched a real satellite program. Corrected two citations: the realism test cites item 5.12 only, and the level-of-effort share is described as a rule of thumb.
- Charts now redraw on a timer when an embedded frame is sized after the script has run.
