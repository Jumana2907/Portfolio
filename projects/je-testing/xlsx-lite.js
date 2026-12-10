// Backup reader for .xlsx files. It opens the zip itself and reads only the cell values,
// so odd extras such as charts, images and text boxes cannot stop it.
async function inflateRaw(bytes) {
  var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function listZip(buffer) {
  var view = new DataView(buffer), bytes = new Uint8Array(buffer), entries = {};
  var end = -1;
  for (var i = bytes.length - 22; i >= 0 && end < 0; i--) if (view.getUint32(i, true) === 0x06054b50) end = i;
  if (end < 0) throw new Error('This is not a valid .xlsx file.');
  var count = view.getUint16(end + 10, true), p = view.getUint32(end + 16, true);
  var decoder = new TextDecoder();
  for (var n = 0; n < count; n++) {
    var method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    var nameLength = view.getUint16(p + 28, true), extraLength = view.getUint16(p + 30, true), commentLength = view.getUint16(p + 32, true);
    var local = view.getUint32(p + 42, true);
    var name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    var start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries[name] = { method: method, data: bytes.subarray(start, start + size) };
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readXlsxLite(buffer) {
  var zip = listZip(buffer);
  var parse = async function (name) {
    var entry = zip[name];
    if (!entry) return null;
    var data = entry.method === 0 ? entry.data : await inflateRaw(entry.data);
    return new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml');
  };
  var all = function (doc, tag) { return doc ? Array.prototype.slice.call(doc.getElementsByTagName(tag)) : []; };

  var strings = all(await parse('xl/sharedStrings.xml'), 'si').map(function (si) {
    return all({ getElementsByTagName: function (t) { return si.getElementsByTagName(t); } }, 't')
      .filter(function (t) { return t.parentNode.nodeName !== 'rPh'; })
      .map(function (t) { return t.textContent; }).join('');
  });

  // Which cell styles are dates
  var styles = await parse('xl/styles.xml'), customDates = {};
  all(styles, 'numFmt').forEach(function (f) {
    if (/[dmy]/i.test(f.getAttribute('formatCode').replace(/"[^"]*"|\[[^\]]*\]/g, ''))) customDates[f.getAttribute('numFmtId')] = true;
  });
  var cellXfs = styles && styles.getElementsByTagName('cellXfs')[0];
  var dateStyle = cellXfs ? Array.prototype.slice.call(cellXfs.getElementsByTagName('xf')).map(function (xf) {
    var id = Number(xf.getAttribute('numFmtId'));
    return (id >= 14 && id <= 22) || !!customDates[id];
  }) : [];

  var rels = {};
  all(await parse('xl/_rels/workbook.xml.rels'), 'Relationship').forEach(function (r) {
    var target = r.getAttribute('Target');
    rels[r.getAttribute('Id')] = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target;
  });

  var sheets = [];
  var sheetTags = all(await parse('xl/workbook.xml'), 'sheet');
  for (var s = 0; s < sheetTags.length; s++) {
    var tag = sheetTags[s];
    var doc = await parse(rels[tag.getAttribute('r:id')] || '');
    var rows = [];
    all(doc, 'row').forEach(function (rowTag) {
      var row = [];
      Array.prototype.slice.call(rowTag.getElementsByTagName('c')).forEach(function (c) {
        var ref = c.getAttribute('r') || '', letters = ref.replace(/[0-9]/g, ''), col = 0;
        for (var k = 0; k < letters.length; k++) col = col * 26 + letters.charCodeAt(k) - 64;
        var v = c.getElementsByTagName('v')[0], type = c.getAttribute('t'), value = '';
        if (type === 'inlineStr') value = all({ getElementsByTagName: function (t) { return c.getElementsByTagName(t); } }, 't').map(function (t) { return t.textContent; }).join('');
        else if (v) {
          var text = v.textContent;
          if (type === 's') value = strings[Number(text)] || '';
          else if (type === 'str') value = text;
          else if (type === 'b' || type === 'e') value = '';
          else {
            value = Number(text);
            if (dateStyle[Number(c.getAttribute('s'))]) value = new Date(Math.round((value - 25569) * 86400000));
          }
        }
        while (row.length < col - 1) row.push('');
        row[col - 1] = value;
      });
      if (row.some(function (x) { return x !== ''; })) rows.push(row);
    });
    var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    rows.forEach(function (r) { while (r.length < width) r.push(''); });
    sheets.push({ name: tag.getAttribute('name'), rows: rows });
  }
  return sheets;
}
