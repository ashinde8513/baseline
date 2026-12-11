# Session history — baseline

Older entries rolled out of `PROJECT_STATE.md`, newest first.

### 2026-12-04 — Claude — Review, fixes and local commit
- Ran an independent code review and a browser pass on each page and fixed the findings. On the earned value page: a file with one period and both current and cumulative columns is read as a snapshot, Total rows are left out, numbers with a decimal comma or two signs are refused, more header and period forms are read, a workbook is refused with a hint, and a `bac` column that disagrees with the BCWS in the file raises a warning. On the schedule page: BEI lists the tasks with no baseline finish and says when they are the cause, a failing value never prints equal to its goal, a predecessor such as `1+3d` is read, and the Resources check reports no data when the file has no durations.
- Renamed the invented sample to Dunlin-2, because its first name matched a real satellite program. Corrected two citations: the realism test cites item 5.12 only, and the level-of-effort share is described as a rule of thumb.
- Charts now redraw on a timer when an embedded frame is sized after the script has run.

### 2026-12-04 — Claude — First build
- Wrote `index.html`, `schedule.html`, both test files, the sample generators and CSV files, the input templates, `README.md`, `docs/schedule-method.md`, `LICENSE`, `.gitignore` and `.github/workflows/test.yml`.
- Departures from the build spec on the earned value page: one scrolling page with a section jump bar and no tabs; a work package's EAC is the value at or before the status period; quadrant and band names sit outside the plots; downloads and printing are hidden inside a frame.
