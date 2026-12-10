// Reads the text of a PDF (not scans) and turns each page into rows: label, then one figure per year column.
var pdfLibrary = null;
async function loadPdfLibrary() {
  if (!pdfLibrary) {
    pdfLibrary = await import('./pdfjs/pdf.min.mjs');
    pdfLibrary.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', document.baseURI).href;
  }
  return pdfLibrary;
}

// Joins the pieces of text on one line into cells: pieces that sit close together belong to the same cell.
function lineCells(pieces) {
  pieces.sort(function (a, b) { return a.x - b.x; });
  var cells = [];
  pieces.forEach(function (piece) {
    var last = cells[cells.length - 1];
    if (last && piece.x - last.right < piece.h * 0.5) {
      var space = piece.x - last.right > piece.h * 0.08 && !/\s$/.test(last.text) && !/^\s/.test(piece.text) ? ' ' : '';
      last.text += space + piece.text;
      last.right = Math.max(last.right, piece.x + piece.w);
    } else cells.push({ text: piece.text, x: piece.x, right: piece.x + piece.w, h: piece.h });
  });
  cells.forEach(function (c) { c.text = c.text.trim(); });
  return cells.filter(function (c) { return c.text; });
}

function pageLines(items) {
  items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
  var lines = [];
  items.forEach(function (item) {
    var last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= Math.max(2, item.h * 0.4)) last.pieces.push(item);
    else lines.push({ y: item.y, pieces: [item] });
  });
  return lines.map(function (l) { return lineCells(l.pieces); }).filter(function (c) { return c.length; });
}

async function readPdf(file) {
  var lib = await loadPdfLibrary();
  var pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  var sheets = [], columns = null, pieces = 0;
  for (var p = 1; p <= pdf.numPages; p++) {
    var content = await (await pdf.getPage(p)).getTextContent();
    var items = [];
    content.items.forEach(function (i) {
      if (!i.str || !i.str.trim()) return;
      var piece = { text: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 10 };
      // Some PDFs give a whole row of figures as one piece of text; split it so each figure has its own position.
      if (/^[\s\d,.()\-\u2013\u2014#]+$/.test(i.str) && /\s\S/.test(i.str.trim())) {
        var length = i.str.length, match, pattern = /\S+/g;
        while ((match = pattern.exec(i.str))) {
          if (/^#+$/.test(match[0])) continue; // a column too narrow to show the figure
          items.push({ text: match[0], x: piece.x + piece.w * match.index / length, y: piece.y, w: piece.w * match[0].length / length, h: piece.h });
        }
      } else if (!/^#+$/.test(i.str.trim())) items.push(piece);
    });
    pieces += items.length;
    var rows = [], title = '';
    pageLines(items).forEach(function (cells, index) {
      var years = cells.filter(function (c) { return c.text.length <= 30 && yearOf(c.text);  });
      if (years.length >= 2) {
        columns = years.map(function (c) { return { year: yearOf(c.text), x: c.x, right: c.right, text: c.text }; });
        rows.push([''].concat(columns.map(function (c) { return c.text; })));
        return;
      }
      var numeric = cells.filter(function (c) { return toNumber(c.text) !== null; });
      var label = cells.filter(function (c) { return toNumber(c.text) === null; }).map(function (c) { return c.text; }).join(' ');
      if (!numeric.length || !columns) {
        if (index < 15 && sectionOfText(label) && (!title || /statement/i.test(label) && !/statement/i.test(title))) title = label;
        if (label) rows.push([label]);
        return;
      }
      var row = [label].concat(columns.map(function () { return ''; }));
      if (numeric.length >= columns.length) {
        // The figures sit at the right of the row, after any note number, so take the last few.
        numeric.slice(-columns.length).forEach(function (c, i) { row[i + 1] = toNumber(c.text); });
      } else {
        // Fewer figures than years: place each under the nearest year heading.
        var centre = function (c) { return (c.x + c.right) / 2; };
        var taken = {};
        numeric.forEach(function (c) {
          var best = -1, distance = Infinity;
          columns.forEach(function (col, i) {
            var d = Math.abs((col.x + col.right) / 2 - centre(c));
            if (!taken[i] && d < distance) { distance = d; best = i; }
          });
          if (best >= 0) { taken[best] = true; row[best + 1] = toNumber(c.text); }
        });
      }
      rows.push(row);
    });
    if (columns && !rows.some(function (r) { return r.length > 1 && yearOf(r[1]); })) rows.unshift([''].concat(columns.map(function (c) { return c.text; })));
    var name = 'Page ' + p + (title ? ' - ' + title.replace(/\s*\(.*\)/, '').replace(/\s+(as at|at|for the|for)\b.*$/i, '').slice(0, 40) : '');
    sheets.push({ name: name, rows: rows });
  }
  if (pieces < 20) throw new Error('This PDF has no readable text (it may be a scan). Use an Excel or CSV file instead.');
  return sheets;
}
