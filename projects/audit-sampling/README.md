# Audit Sampling Calculator

Draws audit samples in the browser and exports an Excel working paper. Files are not uploaded anywhere.

## Methods

**Monetary unit sampling**
1. Items at or above performance materiality (PM) are taken out and tested in full.
2. Interval = PM / confidence factor (or enter your own).
3. From a random start, every interval-th dirham is selected, and the item containing it is sampled.

**Random sampling**: picks a set number of items without repeats, for example for a stock count.

## Output

Excel tabs: Sample, High Value (MUS), Field Statistics, Sampling History, Control Total, and Excluded (zero, negative or non-numeric items).

## Limits

- Assumes zero expected misstatement.
- Does not evaluate or project errors found.
- Headings go in the first row. For a workbook with several sheets, pick one by name or combine them (headings must match).
- Sample data is made up. This is a learning project, not a firm's audit methodology.

Excel files are handled with [ExcelJS](https://github.com/exceljs/exceljs) (MIT licence).
