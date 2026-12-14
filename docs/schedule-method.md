# Schedule health: how the page works

`schedule.html` is the second page of Baseline. It runs the DCMA 14-point schedule check on a task export and shows which checks pass, which fail, and the tasks behind each result. DCMA is the Defense Contract Management Agency, which reviews the schedules of United States defense contractors. The checks are also a common first screen for any large project schedule.

The page is one HTML file with no dependencies. It works when opened from disk and from any static host. It loads an invented sample, the Dunlin-2 satellite bus, so it is never empty.

## What you do with it

1. Export the task table from your scheduling tool, or copy its rows. The page also reads a whole Microsoft Project XML file or a Primavera P6 XER file. Both readers were built and tested on files this project generated itself. They have since read four small public sample files and no export from a working schedule: see "Loading a Microsoft Project XML file" and "Loading a Primavera P6 XER file", and the README for what the samples showed and what is still untested.
2. Choose **Load your schedule**, then paste the rows, pick the file, or drop the file on the page. The page tells CSV, Project XML and XER apart by their content, not by the file name.
3. Read the verdict, open any check to see its tasks, and filter the task table by check.
4. Copy the summary, download the findings as a CSV file, or print the page.

The status date starts at the status date saved in a Project XML file, or the day before the data date of an XER file. A CSV file carries no status date, so for CSV it starts at the latest actual date in the file. Change it if your status date is different. The limit for high float and high duration starts at 44 working days, which is two months. You can change that too.

## What is counted

The page counts the lowest-level tasks. It leaves out summary rows, level of effort tasks and milestones with zero duration. The page states these counts above the list of checks.

- A task is **complete** when it has an actual finish. Every other task is **incomplete**.
- A row is a **summary** when a Summary column says yes or its type contains "summary". A file with neither column gets a warning: every row then counts as a task or a milestone, and summary rows in the export distort every percentage. Add a Summary column or remove those rows.
- A row is **level of effort** when its type says so. "LOE" and "hammock" also count.
- A row is a **milestone** when a Milestone column says yes, its type says so, or its duration is zero.
- A **relationship** is a predecessor link of an incomplete task. Checks 2, 3 and 4 count these.
- A task has a successor when any row other than a summary names it as a predecessor.

## The 14 checks

Each check reports pass, fail or no data. A check with no data names the column it needs. It never passes silently.

| No. | Check | What is measured | Goal |
|---|---|---|---|
| 1 | Logic | Incomplete tasks with no predecessor or no successor ÷ incomplete tasks | 5% or less |
| 2 | Leads | Relationships with negative lag | 0 |
| 3 | Lags | Relationships with positive lag ÷ relationships | 5% or less |
| 4 | Relationship types | Finish-to-start relationships ÷ relationships | 90% or more |
| 5 | Hard constraints | Incomplete tasks with a hard constraint ÷ incomplete tasks | 5% or less |
| 6 | High float | Incomplete tasks with total float above the limit ÷ incomplete tasks | 5% or less |
| 7 | Negative float | Incomplete tasks with total float below zero | 0 |
| 8 | High duration | Incomplete tasks with a baseline duration above the limit ÷ incomplete tasks | 5% or less |
| 9 | Invalid dates | Tasks with a forecast date before the status date and no actual, or an actual date after it | 0 |
| 10 | Resources | Incomplete tasks of a day or more with no resources, cost or hours | 0 |
| 11 | Missed tasks | Of the tasks baselined to finish by the status date, those that finished late or have not finished ÷ those tasks | 5% or less |
| 12 | Critical path test | 600 working days are added to a critical task, and the project finish should move by about as much | Finish moves with it |
| 13 | Critical path length index (CPLI) | (Critical path length + total float) ÷ critical path length | 0.95 or more |
| 14 | Baseline execution index (BEI) | Tasks complete ÷ tasks that should be complete | 0.95 or more |

Notes on the choices the page makes:

- **Hard constraints** are Must Start On, Must Finish On, Start No Later Than and Finish No Later Than. The Primavera P6 names are also read: Mandatory Start, Mandatory Finish, Start On, Finish On, Start On or Before and Finish On or Before. Every other constraint is soft.
- **High duration** uses the baseline duration. If the file has none, it uses the working days from baseline start to baseline finish. If the file has neither, it uses the current duration and says so.
- **Resources** has no firm limit in the DCMA pamphlet, and it only applies to a schedule that carries resources. The page shows a goal of 0 and says this beside the result. The check needs durations to tell which tasks last a day or more, so a file with no duration data gets "No data", never a pass.
- **Missed tasks** counts a task as late when its actual finish is after its baseline finish, even by one day.
- **Critical path test.** The page extends the first incomplete task with the lowest total float that leads to the project finish by logic. The project finish is the task or milestone that finishes last. The check passes when that finish moves by at least 95% of 600 days, less any float the extended task had. A smaller move means logic is missing on the way, or a hard constraint is holding the dates. The 600 days are the customary stress value: any number large enough to stand out would do.
- **CPLI.** The critical path length is the working days from the status date to the forecast finish of the last task or milestone. Total float is the working days from that forecast finish to the last task's required finish. The page takes the required finish from the first of these that the task has:
  1. A hard finish constraint with a date (Must Finish On, Finish No Later Than, and the P6 Mandatory Finish, Finish On and Finish On or Before): its date.
  2. A baseline finish.
  3. A hard start constraint with a date (Must Start On, Start No Later Than, and the P6 Mandatory Start, Start On and Start On or Before) on a task that has not started: the constraint date plus the task's duration, counted on the page's Monday-to-Friday calendar. A 20-day task that must start by Tuesday 1 December must finish by Monday 28 December. The check's text says the required finish was worked out this way.

  A start constraint comes after the baseline because it pins only the start: its date plus the current duration moves when the duration grows, and would hide the slip. A task that grew from 20 to 40 days with a Start No Later Than date reads on time against the constraint, and 20 working days late against its baseline. When the task has none of the three, the check says No data and gives the reason. A constraint that is not a deadline (Start No Earlier Than, Finish No Earlier Than, As Soon As Possible) is never the basis.
- **BEI.** The top line is the tasks with an actual finish on or before the status date. The bottom line is the tasks baselined to finish on or before the status date, plus the tasks that have no baseline finish at all. Some guides use 1.00, not 0.95, as the mark for a schedule that is on plan. The list under the check names the unfinished tasks that were due and the unfinished tasks with no baseline finish, because each of those counts as due. When the tasks that were due are 95% complete or better and the index still fails, the headline says so: "BEI is 0.33 because 4 tasks have no baseline finish".

The goals are prompts for a closer look. They are not pass marks: a sound schedule can trip a check for a good reason.

A failing value never prints the same as its goal. When rounding would make it look equal, the page shows more decimal places: 94 of 99 tasks complete is a BEI of 0.949, not 0.95.

## The calendar and dates limitation

The page reads dates and total float from your file. It calculates dates itself in one place only, the critical path test. It calculates total float only when the file has no total float column. When the file has that column and some incomplete tasks have no value in it, checks 6 and 7 say how many tasks could not be judged.

Its own calendar is Monday to Friday with no holidays. It does not know your project calendars, resource calendars or shifts. Expect small differences from your scheduling tool wherever the page computes something itself, and prefer a file that carries the tool's own total float. Elapsed lags are converted at an average of 5 working days for every 7 elapsed days, so when the page computes float itself a lag can leave a small negative float, a fraction of a day, that your scheduling tool would not show. The elapsed-lag note says the conversion is an average. When the page computes float, it says so beside checks 6 and 7.

The dates engine works as follows:

- It reads finish-to-start, start-to-start, finish-to-finish and start-to-finish links, with lags and leads.
- A complete task stays where its actual dates put it.
- A task in progress runs its remaining duration after the status date. If the file has no remaining duration, the page works it out from percent complete, and failing that from the forecast finish.
- A task that has not started cannot start before the day after the status date.
- A soft constraint is a floor. A Must Start On or Must Finish On constraint pins the task. A no-later-than constraint caps it. This is how Microsoft Project treats hard constraints by default.
- A task with no predecessors stays at the start date in the file.
- Links to summary rows, and links to ids that are not in the file, are ignored. The page warns you about both.
- Circular logic stops check 12, and the page names the tasks in the loop, not the tasks that only follow it. It also stops checks 6 and 7 when the page has to compute float itself.

## Input columns

Use one row per task, with the header row first. Only the id column is required. Each check names the columns it needs when they are missing. Headers are matched without regard to case, spaces or punctuation, so "Task ID", "task_id" and "TaskID" are the same.

| Column | Headers the page recognises | Notes |
|---|---|---|
| id | ID, Task ID, Activity ID, Unique ID, UID | Required and unique |
| name | Name, Task Name, Activity Name, Description, Title | |
| type | Type, Task Type, Activity Type | Task, milestone, summary or level of effort |
| summary | Summary | Yes or no |
| milestone | Milestone | Yes or no |
| duration | Duration, Original Duration | Working days |
| remaining_duration | Remaining Duration | Working days |
| baseline_duration | Baseline Duration, BL Duration, BL Project Duration | Working days |
| baseline_start | Baseline Start, BL Start, BL Project Start | |
| baseline_finish | Baseline Finish, BL Finish, BL Project Finish | |
| start | Start, Forecast Start, Current Start, Early Start | Current forecast |
| finish | Finish, Forecast Finish, Current Finish, Early Finish | Current forecast |
| actual_start | Actual Start | |
| actual_finish | Actual Finish | A task is complete when this is filled |
| percent_complete | Percent Complete, % Complete, Pct Complete, Duration % Complete, Activity % Complete | 0 to 100 |
| predecessors | Predecessor Details, Predecessors, Predecessor, Preds, Unique ID Predecessors | See below |
| constraint_type | Constraint Type, Constraint, Primary Constraint | |
| constraint_date | Constraint Date, Primary Constraint Date | |
| total_float | Total Float, Total Slack, Float, Slack | Working days |
| resources | Resources, Resource Names, Resource | Any text means resourced |
| cost | Cost, Budgeted Cost, Baseline Cost, Budgeted Total Cost | Any nonzero value means resourced |
| work | Work, Hours, Budgeted Hours, Baseline Work, Budgeted Labor Units | Any nonzero value means resourced |

Formats the page reads:

- **Dates:** 2026-11-30, 11/30/2026, 30-Nov-26, 30 Nov 2026 and Nov 30, 2026. A leading weekday such as "Mon 11/30/26" is fine. A time of day is dropped. 2026/11/30, 11-30-2026 and 11.30.2026 are read as well. In a date written with slashes, dots or dashes the month comes first, unless the first number is above 12, so 3.4.2026 is 4 March. A two-digit year is read as 20xx, and a date written with dashes needs a four-digit year. Blank, NA, N/A, none, null and a dash all mean no date.
- **Durations and float:** 12, 12d, 12 days, 3w, 40h and 2mo. A week is 5 working days, a day is 8 hours and a month is 20 working days. The question mark that Microsoft Project adds to an estimated duration is ignored. An elapsed duration such as "5 edays" is treated as working units. Elapsed lags are converted, as described under Predecessors.
- **Percent:** 45, 45% or 0.45. A value with a decimal point that is 1 or less is read as a fraction, so 0.45 means 45%.
- **Numbers:** a dollar sign, thousands separators, a percent sign and negatives in brackets such as (1,234) are all accepted.
- **Predecessors:** a list such as `12FS+5d, 14SS, 20FF-2d, 31`, separated by commas or semicolons. A bare id means finish-to-start with no lag. A lag with no link type, such as `1+3d` or `7-2d`, is read as finish-to-start with that lag when the text before the sign is an id in the file. A minus with no unit, such as `1-20`, is not read as a lag, because it is more likely the id of a task outside the file; it is reported as an unknown predecessor. The form `A1000: SS 5d` is also read. A lag written as a percent is not supported, and the page reports it as an error.
- **Elapsed lags:** an elapsed lag counts calendar time, so the page converts it at 5 working days for every 7 elapsed days: `1ew` (7 elapsed days) is 5 working days, `1ed` is 5/7 of a working day, `1eh` is 1/24 of an elapsed day and so 5/168 of a working day, and `1emo` is 30 elapsed days and so 21.43 working days. That 5/7 is an average: the exact figure depends on which weekdays the lag crosses. A note says how many elapsed lags were converted and on which tasks. That an elapsed month is 30 days is from memory, unchecked.

If any row cannot be read, nothing is loaded. The page lists each problem with its row number, its column and how to fix it. Row 1 is the header row.

A blank template is in `samples/schedule-template.csv`. The load dialog can also put it in the paste box or download it.

## Getting the columns out of Microsoft Project

These steps describe the desktop version. Menu names differ a little between versions.

1. Open the schedule in a task view such as the Gantt Chart.
2. Add the columns you need with **Add New Column**: ID, Name, Summary, Milestone, Duration, Baseline Duration, Baseline Start, Baseline Finish, Start, Finish, Actual Start, Actual Finish, % Complete, Remaining Duration, Predecessors, Constraint Type, Constraint Date, Total Slack and Resource Names.
3. Click the blank cell at the top left corner of the table to select every row, and copy.
4. Paste into the page, or paste into Excel first to look the rows over. Check that the header row came across, and type it in if it did not.

You can also use **File > Save As**, choose CSV, and pick the same task fields in the Export Wizard.

One trap: Microsoft Project writes the Predecessors column with ID numbers and the Unique ID Predecessors column with Unique ID numbers. Export ID with Predecessors, or Unique ID with Unique ID Predecessors. When a file has both pairs, the page reads a matching pair. When it has a pair that cannot match, the page warns you.

## Loading a Microsoft Project XML file

Project XML is the Microsoft Project Data Interchange format (MSPDI) that Project writes with **File > Save As**, file type **XML**; the menu names are from memory, unchecked. Load the whole file: no columns to pick. Untried: these steps were not run in Project for this page, and no file written by Project itself has been tested. The sample `samples/schedule-dunlin.xml` was written by `samples/make-schedule.js` from the schema documentation.

The page reads a file as Project XML when, after any byte order mark and white space, it starts with `<?xml`, or its first element is `<Project` (a namespace prefix such as `<ms:Project` is fine), with only comments and processing instructions before it. Anything else that is not an XER file is read as CSV, so a CSV whose first cell starts with `<` stays a CSV.

What the page reads, and from where:

| Page column | Project XML | Conversion |
|---|---|---|
| id | Task `ID` | The row number Project shows. Links name predecessors by `UID`, and the page maps each UID back to its task's ID. When any task has no ID, or two tasks share one, the page names every task by its UID instead and says so in a note. A predecessor UID that is not in the file is reported as "UID 99", so it can never pass for another task's ID |
| name | `Name` | Runs of white space, line breaks included, become one space |
| type | `Summary`, `Milestone` | Project has no level-of-effort type: a level-of-effort task in a Project file counts as a task |
| duration, remaining_duration | `Duration`, `RemainingDuration` | ISO 8601 work time such as PT240H0M0S, divided by the project's `MinutesPerDay` (480 when the file has none) |
| baseline_start, baseline_finish, baseline_duration | The `Baseline` element with `Number` 0 | Other baselines are ignored |
| start, finish, actual_start, actual_finish | `Start`, `Finish`, `ActualStart`, `ActualFinish` | The time of day is dropped |
| percent_complete | `PercentComplete` | |
| predecessors | `PredecessorLink`: `PredecessorUID`, `Type`, `LinkLag`, `LagFormat` | Type 0 FF, 1 FS, 2 SF, 3 SS. Lag is in tenths of a minute, divided by MinutesPerDay × 10 |
| constraint_type, constraint_date | `ConstraintType` 0 to 7, `ConstraintDate` | 0 As Soon As Possible to 7 Finish No Later Than |
| total_float | `TotalSlack` | Tenths of a minute, divided by MinutesPerDay × 10 |
| resources | `Assignments` joined to named `Resources` | An assignment to a resource with no name does not count. With no named assignments at all, check 10 says "No data" |
| status date | Project `StatusDate` | Shown as "Saved in the file". With none, the page uses the latest actual date |

Left out:

- Null rows (`IsNull`).
- The project summary task: `OutlineLevel` 0, or UID 0.
- Inactive tasks (`Active` 0 or false), with every link to or from them. A note names them. Links through an inactive task are not carried: with A linked to an inactive X linked to B, the page does not join A to B, because how Project treats such links is unchecked. The note names the tasks that lost a predecessor or successor this way, and says check 1 counts any of them left with none. A file whose tasks are all inactive is refused.

Not confirmed in the Microsoft pages opened for this page, so from memory, unchecked:

- The `Active` element itself: it is not in the Tasks schema page, and its element page was not found.
- That UID 0 is the project summary task: the UID element page does not say so.
- That `CalendarUID` -1 means the project calendar: the CalendarUID element page does not say so.
- That baseline `Number` 0 is the current baseline: the Number element page does not say so.
- LagFormat 53. The Tasks schema's annotation lists lag formats up to 52 (e%), but its list of allowed values also holds 53, and the LagFormat element page gives no values. The page reads a lag with format 53 as an ordinary work-time lag.

What the page cannot represent, it names in a note above the checks, task by task:

- **Elapsed durations** (DurationFormat em, eh, ed, ew, emo, e%): the duration is taken as the working days from start to finish. An elapsed baseline duration is not read either, so check 8 uses the baseline dates.
- **Links with no `Type`**: read as finish-to-start, the most common type.
- **Lags written as a percent** (LagFormat % or e%): the link is read with no lag.
- **Elapsed lags** (LagFormat em, eh, ed, ew, emo): `LinkLag` ÷ 14,400 gives elapsed days of 24 hours, and the page converts them at 5 working days for every 7 elapsed days, as the CSV reader does. One elapsed week, 100,800 tenths of a minute, is 5 working days. The note says how many lags were converted and that the figure is an average.
- **Link types other than 0 to 3**: read as finish-to-start.
- **Links to another project** (`CrossProject`): left out.
- **Constraint types other than 0 to 7**: left out.
- **More than one calendar**: tasks whose `CalendarUID` is neither -1 nor the project calendar are named. Their hours are still converted with the project's MinutesPerDay, and the page dates everything on one Monday-to-Friday calendar.
- **A `StatusDate` the page cannot read**: the note quotes it and says the page uses the latest actual date in the file instead.

The page refuses, with a message, a file whose top element is not `Project`, a file with no tasks, a file whose tasks are all inactive, a lag that is not a number, and any file that is not well formed (see Parser safety). A row number in an error or note is the line of the file where that task starts.

## Loading a Primavera P6 XER file

XER is the tab-separated export that P6 writes with **File > Export**, choosing **Primavera PM - (XER)** and one project; the menu names are from memory, unchecked. Untried: these steps were not run in P6 for this page, and no file written by P6 itself has been tested. The sample `samples/schedule-dunlin.xer` was written by `samples/make-schedule.js`.

An XER file is a series of tables. Each starts with a `%T` line naming the table, then a `%F` line of field names, then one `%R` line per record, all separated by tabs; `%E` ends the file and `ERMHDR` heads it. The page reads a file as XER when, after any byte order mark and white space, it starts with `ERMHDR`. This layout, and the code values below such as TT_Task, PR_FS, CS_MSO, CP_Drtn and CP_Units, are from memory, unchecked: the Oracle data map lists fields, not codes.

| Page column | XER table and field | Conversion |
|---|---|---|
| id | TASK `task_code` (Activity ID) | Links use the internal `task_id`, which the page maps back to the Activity ID. The ID is kept whole, whatever characters it holds |
| name | `task_name` | |
| type | `task_type` | TT_Task and TT_Rsrc are tasks, TT_Mile and TT_FinMile milestones, TT_LOE level of effort, TT_WBS summary |
| duration | `target_drtn_hr_cnt` (Original or Planned Duration) | Hours ÷ the activity calendar's `day_hr_cnt` (Work Hours Per Day) |
| remaining_duration | `remain_drtn_hr_cnt` | Same |
| baseline_start, baseline_finish, baseline_duration | None | See "No baseline in an XER file" below |
| start, finish | `act_start_date` or else `early_start_date`; `act_end_date` or else `early_end_date` | |
| actual_start, actual_finish | `act_start_date`, `act_end_date` | |
| percent_complete | `complete_pct_type` CP_Drtn: (planned − remaining) ÷ planned; CP_Units: left blank; otherwise `phys_complete_pct` | Units percent complete cannot be worked out from the file, so it is left blank and a note names those activities |
| predecessors | TASKPRED `task_id`, `pred_task_id`, `pred_type`, `lag_hr_cnt` | Lag hours ÷ the predecessor's calendar hours a day. That P6 counts lag on the predecessor's calendar by default is from memory, unchecked. When SCHEDOPTIONS sets `sched_calendar_on_relationship_lag` and the calendars in use differ in hours a day, a note says P6 may count lags on another calendar; the page does not guess what the setting's values mean |
| constraint_type, constraint_date | `cstr_type`, `cstr_date` (Primary Constraint) | CS_MSO Start On, CS_MSOB Start On or Before, CS_MSOA Start On or After, CS_MEO Finish On, CS_MEOB Finish On or Before, CS_MEOA Finish On or After, CS_MANDSTART Mandatory Start, CS_MANDFIN Mandatory Finish, CS_ALAP As Late As Possible |
| total_float | `total_float_hr_cnt` | Hours ÷ hours a day |
| resources | TASKRSRC `task_id`, `rsrc_id` joined to RSRC `rsrc_name` | |
| status date | PROJECT `last_recalc_date` | The day before, shown as "Day before the data date in the file". A data date on a Monday gives a Sunday status date, which counts the same working days as the Friday before. The Oracle map calls this field Last Recalc Date; that it holds the data date, the first moment of remaining work, is from memory, unchecked. A value the page cannot read is quoted in a note, and the latest actual date is used |

**No baseline in an XER file.** Oracle's P6 help says of Planned Start, for an activity that has not started: "This date is set equal to the early start date by the project scheduler". It says the same of Planned Finish and the early finish. So the planned dates of unstarted work move every time the project is scheduled, and they are not a baseline. A P6 baseline is kept as a separate project (from memory, unchecked) and is not in a one-project XER export. The page reads no baseline from an XER file, and a note at the top says so every time. To check against the baseline, add the BL Project Start and BL Project Finish columns in P6 (column names from memory, unchecked), copy the columns as described under "Getting the columns out of Primavera P6", and paste them as CSV.

What each check can do with an XER file:

| No. | Check | With an XER file |
|---|---|---|
| 1 | Logic | Runs |
| 2 | Leads | Runs |
| 3 | Lags | Runs |
| 4 | Relationship types | Runs |
| 5 | Hard constraints | Runs, on the primary constraint only |
| 6 | High float | Runs |
| 7 | Negative float | Runs |
| 8 | High duration | No data: it needs a baseline duration or baseline dates |
| 9 | Invalid dates | Runs |
| 10 | Resources | Runs |
| 11 | Missed tasks | No data: it needs baseline finishes |
| 12 | Critical path test | Runs |
| 13 | CPLI | Runs only when the last activity has a hard constraint with a date that gives a required finish (see CPLI under "The 14 checks"); otherwise No data |
| 14 | BEI | No data: it needs baseline finishes |

The page refuses, with the line number, an XER file that holds more than one project, a `%T` line with no table name, a `%F` line before any `%T`, and a `%R` line before its field names. It also refuses a file with no TASK table, one whose TASK table is empty, and a lag that is not a number. It notes, by activity: more than one calendar, a calendar with no hours a day (8 is used), unknown activity types (counted as tasks), unknown relationship types (read as finish-to-start), predecessors in another project (left out), unknown constraint types (left out), secondary constraints, which it does not read, and units percent complete.

A file that is not valid UTF-8 is read as Windows-1252, the code page P6 is likely to use; that P6 writes that code page is from memory, unchecked. A row number in an error or note is the line of the file.

## Parser safety

The XML reader is a small scanner inside the page, so the tests run in Node with no dependencies. It is not a validating parser: it does not check the file against the MSPDI schema, nor attribute syntax or values, the text inside comments, the characters a character reference names, or namespaces. It drops namespace prefixes. It does check that:

- every tag is finished with `>` and its name is followed by white space, `/` or `>`;
- every element is closed, in order, and every comment, CDATA section and processing instruction is closed;
- one top element holds everything, with nothing but white space, comments and processing instructions outside it;
- no `<` stands alone in text, or inside a tag outside a quoted value;
- no DTD or entity declaration is present. A comment that mentions DOCTYPE is still a comment.

It expands only the five entities XML itself defines and numbered characters. It walks each character a fixed number of times, so its work grows in step with the file, and it refuses an unfinished tag as soon as it reaches the end. A refusal gives the line of the fault. Both readers drop a byte order mark and read CRLF and LF line ends.

The page refuses any file over 50 million characters, or a file over 50 MB before reading it, and any file whose first 4,096 characters hold a NUL byte, which means a binary file such as an .mpp or a workbook. While it reads a file, it shows "Reading" and the file name. Any error it did not expect is shown as "The file could not be read" with the reason, and the schedule already loaded stays on screen. Task names and every other value from a file reach the screen as text, never as markup.

## Getting the columns out of Primavera P6

These steps describe P6 Professional. Menu names differ a little between versions.

1. Open the project and go to the Activities window.
2. Open **View > Columns** and add: Activity ID, Activity Name, Activity Type, Original Duration, Remaining Duration, BL Project Start, BL Project Finish, Start, Finish, Actual Start, Actual Finish, Activity % Complete, Predecessor Details, Primary Constraint, Primary Constraint Date, Total Float, and Resources or Budgeted Labor Units.
3. Set the layout to no grouping, so the grouping bands do not come across as rows without an id.
4. Select every row, copy, and paste into the page or into Excel. Check that the header row came across.

Points to watch:

- Use **Predecessor Details**, which carries the relationship type and the lag. The plain Predecessors column lists ids only, so every link would be read as finish-to-start with no lag. If your version writes the details in a form the page reports as unreadable, edit that column to the form `A1000: SS 5d` or `A1000SS+5d`.
- The baseline columns are empty until a project baseline is assigned.
- Set the time units to days if you can. Hours are read at 8 hours a day.
- P6 marks an actual date with "A" and a constrained date with "*". The page drops both marks. It still needs the Actual Start and Actual Finish columns to know which tasks are complete.
- The spreadsheet export under **File > Export** puts relationships on their own sheet. The page does not read that sheet. It needs the links on the task rows.

## What comes out

- **Copy summary** puts a plain text summary on the clipboard: the verdict, the task counts and one line for each check.
- **Download findings CSV** saves one row for each flagged task, with the check, result, value, goal, task id, task name and finding. A cell that a spreadsheet could run as a formula, or that starts with a tab or a carriage return, is written with an apostrophe in front.
- **Print this page** prints the verdict, the chart, every check with its tasks, and the task table.

Inside a preview frame that blocks downloads and printing, the page offers to copy the findings instead.

## Using this with work data

Program schedules are often proprietary. Many are controlled unclassified or export-controlled. Your employer's rules decide where a program schedule may be loaded, so get approval before you use real program data in any tool, this one included.

The page runs entirely in the browser tab, and nothing is uploaded. It has no code that sends data anywhere, and its Content-Security-Policy blocks network requests. You can check this: view the page source and find the Content-Security-Policy line near the top, or disconnect from the network and reload. The loaded schedule is held in memory and is gone when the tab closes.

The Dunlin-2 sample is invented. Its program, tasks, dates and resources do not describe any real program.

## The sample and the tests

`samples/schedule-dunlin.csv` is the sample the page loads. It has 87 rows: 70 tasks, 8 milestones, 7 summary rows and 2 level of effort tasks, with a status date of 30 November 2026. Problems are planted in it so that every part of the page has something to show. It reads 5 of 14 checks passing, a BEI of 0.88 and a CPLI of 0.93.

`samples/make-schedule.js` builds the sample from a small network with the page's own engine, checks the planted story, and writes both CSV files, the same schedule as `samples/schedule-dunlin.xml` and `samples/schedule-dunlin.xer`, and the copies embedded in the page. The three sample files load to the same 70 tasks. The XML gives the same result as the CSV on all 14 checks. The XER gives the same result on the 10 checks that need no baseline, and No data on checks 8, 11, 13 and 14. Tests hold them to that.

The XML leaves out the two level-of-effort rows, because Project has no such type. Its task IDs are the CSV ids, and its UIDs are different numbers (100 up), so the sample shows the page mapping UIDs back to IDs. The XER writes Planned Start and Planned Finish as P6 would: equal to the early dates for unstarted work, and to the actual dates once they exist.

Every run writes the same bytes:

```bash
node samples/make-schedule.js
```

The tests pull the core script out of the page and check every formula against numbers worked out by hand:

```bash
node --test tests/schedule.test.js
```

## Changes to how files are read

- **Round 2 of the reader review.** These change results for CSV files too:
  - Elapsed lags in a CSV are converted at 5 working days for every 7 elapsed days, with a note. Before, an elapsed unit counted as the same working unit: `3ed` was 3 working days, and is now 15/7. An elapsed week stays 5 working days. Project XML elapsed lags changed from 1 working day per elapsed day to the same 5/7.
  - Check 13 works out a required finish from a start constraint on the last task, as described under CPLI. Before, it compared the forecast finish with the start constraint date itself, so a task that started on time read as late.
- **Round 3.** Check 13 now uses a baseline finish before a start constraint, so a grown or started last task with a baseline gives a figure. The text of checks 3, 4, 6 and 7 rounds lags and float to one decimal, as the task table does; the arithmetic keeps full precision.
  - Project XML is recognised after leading comments or processing instructions.
  - The inactive-task note names the tasks that lost links.

## Sources

- DCMA-EA PAM 200.1, Earned Value Management System Program Analysis Pamphlet, October 2012. This is the source of the 14 checks and their goals. <https://www.dcma.mil/Portals/31/Documents/Policy/DCMA-PAM-200-1.pdf>
- GAO Schedule Assessment Guide, GAO-16-89G, from the U.S. Government Accountability Office. It describes the scheduling practices behind the checks. <https://www.gao.gov/products/gao-16-89g>

- Microsoft, Project XML Data Interchange Schema reference (mspdi_pj12.xsd). The structure of the Project element: <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/project-elements-and-xml-structure>. The Tasks schema with its annotations, which give the Type, DurationFormat, ConstraintType, PredecessorLink Type and LagFormat codes and LinkLag in tenths of a minute: <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/xml-schema-for-the-tasks-element>. TotalSlack in tenths of a minute: <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/totalslack-element>.
- Microsoft, the element pages for UID, CalendarUID, Number (in a baseline) and LagFormat, none of which gives the meanings marked unchecked above: <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/uid-element>, <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/calendaruid-element>, <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/number-element>, <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/lagformat-element>. Task elements and XML structure: <https://learn.microsoft.com/en-us/office-project/xml-data-interchange/task-elements-and-xml-structure>.
- Oracle, P6 Professional help, Activity dates. The Planned Start and Planned Finish definitions quoted above: <https://docs.oracle.com/cd/F37128_01/English/User_Guides/p6_pro_user/activity_dates.htm>.
- Oracle, Primavera P6 EPPM XER Import/Export Data Map Guide (Project), version 23, April 2023. It gives field names and their P6 column names (TASK, TASKPRED, CALENDAR day_hr_cnt, PROJECT last_recalc_date, RSRC, TASKRSRC), not value codes or the file layout: <https://docs.oracle.com/cd/F74771_01/English/Mapping_and_Schema/xer_import_export_data_map_project/xer_import_export_data_map_project.pdf>. The TASK table page: <https://docs.oracle.com/cd/F74773_01/English/Mapping_and_Schema/xer_import_export_data_map_project/97906.htm>.

Check the pamphlet itself before you quote a goal in a formal review.
