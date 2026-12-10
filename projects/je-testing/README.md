# Journal Entry Testing Tool

A browser tool that runs standard journal entry tests on a general ledger and scores every entry. Built to mirror the journal entry testing done on audits to address the risk of management override of controls (ISA 240).

Your file is read in the browser. Nothing is uploaded anywhere.

## How to use it

1. Upload a general ledger (.xlsx or .csv), one row per journal line, with a heading row. Or click **Load made-up sample ledger** to see it work.
2. Check the column matching. Entry number, posting date, account and either debit and credit (or one signed amount column) are needed. A "Date entered" column switches on the time-of-day and back-dating tests, and "Posted by" switches on the user test.
3. Set the approval limit, materiality, weekend days and holidays to suit the client. The defaults suit a typical audit.
4. Click **Run tests** and download the Excel working paper.

## The tests

| Test | What it flags |
|---|---|
| Round amounts | Entries that are an exact multiple of 1,000 (default) above a minimum size |
| Just below approval limit | Entries within 5% under the limit you enter |
| Weekend or holiday postings | Posting dates on your weekend days or listed holidays |
| Unusual posting time | Entered between 22:00 and 05:00 (default) |
| Possible duplicates | Same date, amount and accounts on more than one entry |
| Infrequent users | Entries from users who posted very few entries |
| Rarely used accounts | Entries touching accounts with very few lines in the file |
| Unusual account combinations | Debit and credit account pairs that almost never occur together |
| Blank or vague descriptions | No description, or only words like "adj" or "test" |
| Period-end entries | Entries in the last few days before a year, quarter or month end |
| Back-dated entries | Entered long after the posting date |
| Debits not equal to credits | Entries that do not balance |
| Above materiality | Entries at or above the materiality you enter |

It also checks entry numbers for gaps when they run in a sequence.

Each entry gets a **risk score**: the number of tests it failed. Entries scoring 3 or more (changeable) are shown as high risk.

## The Excel working paper

Summary, Parameters (every setting used), High Risk, All Flagged, one sheet per test, Number Gaps and Flagged Lines (the full journal lines of every flagged entry).

## Notes

- Flagged entries are exceptions to follow up, not conclusions. Each needs an explanation and evidence.
- Public holidays: fixed-date UAE holidays are pre-filled. Add the Islamic holidays for the year yourself, as their dates move.
- The weekend defaults to Saturday and Sunday. Tick Friday if the client works a different week.
- Dates such as 03/04/2025 are read day-first unless you change the setting.

## Files

`index.html`, `style.css`, `app.js` (the page), `tests.js` (the tests, with no page code), `xlsx-lite.js` (backup Excel reader), `exceljs.min.js` ([ExcelJS](https://github.com/exceljs/exceljs), MIT licence, for reading and writing Excel), `sample-data.js` and `sample-gl.csv` (made-up ledger), `gl-template.csv`.
