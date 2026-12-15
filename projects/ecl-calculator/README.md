# IFRS 9 ECL Calculator

A browser tool that estimates the expected credit loss allowance on trade receivables using the IFRS 9 simplified approach.

**Live:** https://jumana2907.github.io/Portfolio/projects/ecl-calculator/

## What it does
- Reads a receivables ageing report (one column per age band) or an invoice list (ageing worked out from due dates)
- Applies an editable provision matrix, with a helper to work a loss rate out from history (written off ÷ balance)
- Forward-looking adjustment raises or lowers every rate by a chosen percentage
- Specific provisions for customers assessed individually replace the matrix for that customer
- Credit balances are left out of the exposure
- Movement in the allowance and the journal (charge = closing − opening + written off)
- Excel working paper with live formulas (assumptions, customers, summary)

## Privacy
Nothing is uploaded. Files are read in the browser.

## Files
`index.html`, `style.css`, `common.js`, `reader.js`, `xlsx-lite.js`, `dates.js`, `calc.js` (the maths), `app.js`, sample and template files, `exceljs.min.js` (ExcelJS 4.4.0, MIT, see `exceljs-LICENSE.txt`).

## Notes
The loss rates are made-up examples. Real rates need support from historical loss data and forward-looking evidence, and specific provisions need documented evidence.
