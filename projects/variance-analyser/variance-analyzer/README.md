# Budget vs Actual Variance Analyser

A browser tool that compares actual results with budget line by line and prepares the variance explanations.

**Live:** https://jumana2907.github.io/Portfolio/projects/variance-analyser/

## What it does
- Reads an Excel or CSV file with line item, budget and actual columns (optional type and group columns), matching columns by their headings
- Labels each line favourable or adverse (income above budget and expenses below budget are favourable)
- Guesses income or expense from the line name, which can be corrected line by line; totals and subtotals are unticked automatically
- Flags significant variances using a percentage limit, an amount limit, or both
- Shows totals for income, expenses and net result, a chart of the biggest variances and a table by group
- Gives a box to write the explanation for each variance, with a prompt of what to check
- Excel working paper with live formulas, a Significant sheet and the written explanations

## Privacy
Your file is read in the browser and is not uploaded anywhere.

## Files
`index.html`, `style.css`, `common.js`, `reader.js` and `xlsx-lite.js` (file reading), `calc.js`, `app.js`, `exceljs.min.js` (ExcelJS 4.4.0, MIT licence), `sample-data.js`, `sample-budget.csv` and `budget-template.csv`.

## Notes
Expects one budget column and one actual column. Reports with a column for every month need the totals pulled into one pair of columns first. The sample report is made up.
