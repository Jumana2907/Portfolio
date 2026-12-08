# Financial Ratio Analyser

Calculates 17 ratios across up to five years and exports the workings to Excel. Files are read in your browser and are not uploaded anywhere.

## How to use it

1. Upload an .xlsx or .csv file (line names on the left, a year above each figure column), use the template, or type figures in.
If the workbook has several sheets, all are read together. Use the sheet dropdown to view one sheet's lines or ratios.

2. Check how each line was matched and fix any that are wrong.
3. Confirm the figures. Blank means not available; 0 means nil.
4. Calculate, then download the Excel file with live formulas.

Example: revenue of AED 10,000,000 and receivables of AED 1,500,000 give receivable days of 1,500,000 / 10,000,000 x 365 = 54.8.

## Ratios

- **Profitability:** gross, operating and net margin, ROE, ROA, ROCE
- **Liquidity:** current, quick and cash ratio
- **Leverage:** debt to equity, net debt to EBITDA, interest cover
- **Efficiency:** receivable, inventory and payable days, cash conversion cycle, asset turnover

## Choices and limits

- Year-end balances are used, not averages.
- Debt includes lease liabilities. Set a line to Ignore to leave it out.
- ROCE = operating profit / (total assets - current liabilities).
- Payable days use cost of sales, as purchases are rarely disclosed.
- No PDF reading. Line matching is a guess based on common wording, so check it.
- Not designed for banks or insurers.
- Sample data is made up. This is a learning project.

Excel files are handled with [ExcelJS](https://github.com/exceljs/exceljs) (MIT licence).
