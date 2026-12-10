# Financial Ratio Analyser

Calculates 17 ratios across up to five years and exports the workings to Excel. Files are read in your browser and are not uploaded anywhere.

## How to use it

1. Upload an .xlsx, .csv or .pdf file (line names on the left, a year above each figure column). PDFs must contain text; scanned PDFs cannot be read, so check the figures after a PDF upload, use the template, or type figures in.
If the workbook has several sheets, all are read together. Use the sheet dropdown to view one sheet's lines or ratios.

2. Check how each line was matched and fix any that are wrong.
3. Confirm the figures. Blank means not available; 0 means nil.
4. Calculate, then download the Excel file with live formulas.

Example: revenue of AED 10,000,000 and receivables of AED 1,500,000 give receivable days of 1,500,000 / 10,000,000 x 365 = 54.8.

## Line items covered

About 100 lines across the four statements, grouped in the "Read as" dropdown:

- **Income statement:** revenue to total comprehensive income, including gross profit, other income, selling and admin expenses, finance items, tax, net profit/(loss) and OCI.
- **Financial position:** each asset, liability and equity component, plus the subtotals (total non-current assets, total equity and liabilities and so on), related party balances and reserves.
- **Statement of changes in equity:** dividends, share issues, transfers to reserves. A grid-style statement (components across, movements down) is read too: closing balances become component lines and movements are taken from the Total column.
- **Cash flow:** operating (profit adjustments, gain on sale, working capital changes, tax and interest paid), investing and financing lines, and the cash movement.

Headings in your file (such as "Cash flows from investing activities") tell the analyser which statement a line belongs to, so "Dividends paid" under financing is not confused with the equity statement. Gross profit, operating profit and D&A are worked out if missing, and flagged for you to check.

## Ratios

- **Profitability:** gross, operating and net margin, ROE, ROA, ROCE
- **Liquidity:** current, quick and cash ratio
- **Leverage:** debt to equity, net debt to EBITDA, interest cover
- **Efficiency:** receivable, inventory and payable days, cash conversion cycle, asset turnover

## Choices and limits

- Year-end balances are used, not averages.
- Expenses are kept positive. Cash flow figures keep the sign in your file (outflows negative).
- Lines with no figures are hidden in the figures table; tick the box to show them.
- Debt includes lease liabilities. Set a line to Ignore to leave it out.
- ROCE = operating profit / (total assets - current liabilities).
- Payable days use cost of sales, as purchases are rarely disclosed.
- PDFs are read as text and each page is treated like a sheet; scanned PDFs are not supported. Line matching is a guess based on common wording, so check it.
- Not designed for banks or insurers.
- Sample data is made up. This is a learning project.

Excel files are handled with [ExcelJS](https://github.com/exceljs/exceljs) (MIT licence).
PDFs are read with [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0 licence, in the `pdfjs` folder).
