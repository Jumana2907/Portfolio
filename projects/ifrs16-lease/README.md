# IFRS 16 Lease Calculator

A browser tool that works out lease accounting under IFRS 16 from the lease terms.

**Live:** https://jumana2907.github.io/Portfolio/projects/ifrs16-lease/

## What it does
- Lease liability as the present value of payments at the incremental borrowing rate (effective or nominal)
- Payments monthly, quarterly, half-yearly or yearly, in advance or in arrears, with a fixed yearly increase
- Right-of-use asset including initial direct costs, prepaid rent, incentives and restoration cost
- Day-one journal, monthly schedule, and each financial year's interest, depreciation, cash paid, current and non-current liability and asset value
- Chart of the IFRS 16 charge against cash rent
- Excel working paper with live formulas

## Privacy
Nothing is uploaded. All calculations run in the browser.

## Files
`index.html`, `style.css`, `common.js`, `dates.js`, `calc.js` (the maths), `app.js`, `exceljs.min.js` (ExcelJS 4.4.0, MIT, see `exceljs-LICENSE.txt`).

## Notes
Payments fall in the month due. Variable and index-linked payments, lease modifications and the unwinding of a restoration provision are not included. The example figures are made up.
