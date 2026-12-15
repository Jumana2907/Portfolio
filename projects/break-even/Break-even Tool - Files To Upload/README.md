# Break-even and Sensitivity Tool

A browser tool that finds the break-even point for one or several products and shows what happens when price, cost or volume changes.

**Live:** https://jumana2907.github.io/Portfolio/projects/break-even/

## What it does
- Break-even units and revenue, margin of safety, contribution margin ratio and operating leverage
- Several products with a sales mix, using the weighted average contribution
- Volume needed, or price, cost or fixed cost change needed, to reach a target profit
- A profit-by-volume chart with the loss and profit areas shaded
- A two-way sensitivity grid (price, variable cost, fixed cost, volume) showing profit, break-even units or margin of safety
- Worked arithmetic shown under the results, so each figure can be checked by hand
- Excel working paper with live formulas (change an input and the sheets update)

## Privacy
Nothing is uploaded. All calculations run in the browser.

## Files
`index.html`, `style.css`, `common.js`, `calc.js` (the maths), `app.js` (the page and Excel export), `exceljs.min.js` (ExcelJS 4.4.0, MIT licence, see `exceljs-LICENSE.txt`).

## Notes
Costs are split into variable and fixed only. Fixed costs are assumed constant across the volumes shown, so read results far from today's volume with care. The sample figures are made up.
