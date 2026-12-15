# Working Capital and Cash Cycle Tool

A browser tool that works out how many days cash is tied up in customers, stock and suppliers, and what a faster cycle would release.

**Live:** https://jumana2907.github.io/Portfolio/projects/working-capital/

## What it does
- Reads revenue, cost of sales, trade receivables, inventories and trade payables from an uploaded Excel or CSV file, even when the statements are on different sheets, or takes numbers typed or pasted in
- Receivable days (DSO), inventory days (DIO), payable days (DPO) and the cash conversion cycle for up to five years
- Year-end or average balances, 365 or 360 days, payables measured against cost of sales or purchases
- Plain-English notes on what moved, using the balance and revenue growth rates
- A what-if that shows the cash released by collecting faster, holding less stock or paying suppliers later
- Excel working paper with live formulas

## Privacy
Your file is read in the browser and is not uploaded anywhere.

## Files
`index.html`, `style.css`, `common.js`, `reader.js` and `xlsx-lite.js` (file reading), `calc.js` (maths and line matching), `app.js`, `exceljs.min.js` (ExcelJS 4.4.0, MIT licence), `sample-financials.csv` and `wc-template.csv`.

## Notes
Lines are found by their names, so check the table after an upload. Costs and payables shown in brackets are read as positive sizes. The sample company is made up.
