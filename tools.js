// The five compare screens: text, images, documents, spreadsheets, folders.
'use strict';

const optionValues = () => ({
  view: $('view').value,
  precision: $('precision').value,
  collapse: $('collapse').checked,
  trim: $('trim').checked,
  spaces: $('spaces').checked,
  caseless: $('caseless').checked,
  blank: $('blank').checked,
});

// Each screen registers how to redraw its result when a setting changes.
const redraw = {};
let mode = 'text';

function problem(box, message) {
  box.textContent = '';
  box.append(el('div', { class: 'problem' }, message));
}

/* ---------- Text ---------- */

let textShown = false;
function compareText() {
  textShown = true;
  renderDiff($('textResult'), $('left').value, $('right').value, { ...optionValues(), onMerge: merge });
}
// Copies one changed block from one side to the other.
function merge({ a, b, rows }, block, target) {
  const lines = [];
  for (const r of rows) {
    const takeFromRight = r.block === block && !r.eq ? target === 'left' : target === 'right';
    const index = takeFromRight ? r.b : r.a;
    if (index != null) lines.push((takeFromRight ? b : a)[index]);
  }
  $(target).value = lines.join('\n');
  compareText();
}
redraw.text = () => { if (textShown) compareText(); };

$('compare').onclick = () => { compareText(); $('textResult').scrollIntoView({ behavior: 'smooth' }); };
$('swap').onclick = () => { [$('left').value, $('right').value] = [$('right').value, $('left').value]; redraw.text(); };
$('clear').onclick = () => { $('left').value = $('right').value = ''; $('textResult').textContent = ''; textShown = false; };
$('example').onclick = () => {
  $('left').value = 'Shopping list\nMilk - 2 litre\nBread\nRice - 5 kg\nSugar\nTea leaves\nSoap\nOil - 1 litre';
  $('right').value = 'Shopping list\nMilk - 3 litre\nBread\nRice - 5 kg\nTea leaves\nCoffee\nSoap\nOil - 1 litre';
  compareText();
};
for (const side of ['left', 'right']) {
  const box = $(side);
  const read = async file => {
    if (file.size > 5e6) return problem($('textResult'), 'That file is over 5 MB, too large for the text boxes.');
    box.value = await file.text();
    redraw.text();
  };
  $(side + 'File').onchange = e => { if (e.target.files[0]) read(e.target.files[0]); e.target.value = ''; };
  box.ondragover = e => e.preventDefault();
  box.ondrop = e => { const file = e.dataTransfer.files[0]; if (file) { e.preventDefault(); read(file); } };
}

/* ---------- Images ---------- */

const pictures = [null, null];
let flicker = 0;

const loadImage = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This browser cannot open that image.')); };
  img.src = url;
});

function sheet(img, w, h) {
  const canvas = el('canvas', { width: w, height: h });
  if (img) canvas.getContext('2d').drawImage(img, 0, 0, $('fit').checked ? w : img.width, $('fit').checked ? h : img.height);
  return canvas;
}

// Returns a canvas with changed pixels marked, and how many changed.
function pixelDiff(one, two, style, tolerance) {
  const w = one.width, h = one.height;
  const a = one.getContext('2d').getImageData(0, 0, w, h).data;
  const b = two.getContext('2d').getImageData(0, 0, w, h).data;
  const out = new ImageData(w, h);
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - b[i]), dg = Math.abs(a[i + 1] - b[i + 1]), db = Math.abs(a[i + 2] - b[i + 2]), da = Math.abs(a[i + 3] - b[i + 3]);
    const differs = Math.max(dr, dg, db, da) > tolerance;
    if (differs) changed++;
    let r, g, bl;
    if (style === 'subtract') { r = Math.max(dr, da); g = Math.max(dg, da); bl = Math.max(db, da); }
    else if (differs) { r = 230; g = 20; bl = 80; }
    else r = g = bl = 255 - (255 - (a[i] * 0.3 + a[i + 1] * 0.6 + a[i + 2] * 0.1)) * 0.35 * (a[i + 3] / 255);
    out.data.set([r, g, bl, 255], i);
  }
  const canvas = el('canvas', { width: w, height: h });
  canvas.getContext('2d').putImageData(out, 0, 0);
  return { canvas, changed, total: w * h };
}

function compareImages() {
  const box = $('imageResult');
  clearInterval(flicker);
  const [x, y] = pictures;
  if (!x || !y) return;
  const w = Math.max(x.width, y.width), h = Math.max(x.height, y.height);
  if (w * h > 24e6) return problem(box, 'These images are too large (over 24 megapixels). Make them smaller and try again.');
  const one = sheet(x, w, h), two = sheet(y, w, h), view = $('imageView').value;
  const diff = pixelDiff(one, two, view === 'subtract' ? 'subtract' : 'highlight', Number($('tolerance').value));
  const percent = diff.changed / diff.total * 100;
  box.textContent = '';
  box.append(el('div', { class: 'summary' },
    el('span', { class: diff.changed ? 'minus' : 'plus' }, diff.changed ? `${percent < 0.01 ? '<0.01' : percent.toFixed(2)}% of pixels differ` : '✓ No visible difference'),
    el('span', {}, `${x.width}×${x.height} vs ${y.width}×${y.height}`),
    el('span', { class: 'grow' }),
    el('button', { type: 'button', onclick: () => diff.canvas.toBlob(b => saveFile(b, 'difference.png')) }, 'Download difference')));

  const stack = el('div', { class: 'stack', style: `max-width:${w}px` });
  if (view === 'side') box.append(el('div', { class: 'pair' }, one, two));
  else if (view === 'highlight' || view === 'subtract') { stack.append(diff.canvas); box.append(stack); }
  else {
    two.className = 'top';
    stack.append(one, two);
    if (view === 'flicker') {
      flicker = setInterval(() => { two.style.visibility = two.style.visibility ? '' : 'hidden'; }, 600);
      box.append(stack);
    } else {
      const range = el('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': view === 'slider' ? 'Slider position' : 'Fade amount' });
      range.oninput = () => {
        if (view === 'slider') two.style.clipPath = `inset(0 0 0 ${range.value}%)`;
        else two.style.opacity = range.value / 100;
      };
      range.oninput();
      box.append(range, stack);
    }
  }
}
redraw.image = compareImages;

['imageA', 'imageB'].forEach((id, side) => dropZone($(id), 'image/*', async file => {
  try { pictures[side] = await loadImage(file); compareImages(); }
  catch (e) { problem($('imageResult'), e.message); }
}));
for (const id of ['imageView', 'tolerance', 'fit']) $(id).oninput = compareImages;

/* ---------- Documents ---------- */

const documents = [null, null]; // { text, pdf }

let pdfLib;
async function loadPdf(file) {
  if (!pdfLib) {
    pdfLib = await import('./lib/pdf.min.js');
    pdfLib.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.js', location.href).href;
  }
  const pdf = await pdfLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  let text = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    let line = '';
    for (const item of (await page.getTextContent()).items) {
      line += item.str;
      if (item.hasEOL) { text += line.trimEnd() + '\n'; line = ''; }
    }
    if (line) text += line.trimEnd() + '\n';
  }
  return { text, pdf };
}

const xml = source => new DOMParser().parseFromString(source, 'application/xml');
const tags = (node, name) => [...node.getElementsByTagNameNS('*', name)];

// Paragraph text of a Word or PowerPoint part.
const paragraphs = source => tags(xml(source), 'p').map(p =>
  tags(p, '*').map(n => n.localName === 't' ? n.textContent : n.localName === 'tab' && n.parentNode.localName === 'r' ? '\t' : n.localName === 'br' ? '\n' : '').join('')).join('\n');

async function readDocument(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return loadPdf(file);
  if (/\.(docx|pptx)$/.test(name)) {
    const zip = await unzip(await file.arrayBuffer());
    if (name.endsWith('.docx')) return { text: paragraphs(await zip.text('word/document.xml') || '') };
    const slides = zip.names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
    const parts = [];
    for (let i = 0; i < slides.length; i++) parts.push(`--- Slide ${i + 1} ---\n` + paragraphs(await zip.text(slides[i])));
    return { text: parts.join('\n') };
  }
  if (/\.(doc|ppt)$/.test(name)) throw new Error('Old .doc and .ppt files cannot be read. Save it as .docx, .pptx or PDF first.');
  return { text: await file.text() };
}

async function pageCanvas(pdf, number) {
  if (number > pdf.numPages) return null;
  const page = await pdf.getPage(number), viewport = page.getViewport({ scale: 1.4 });
  const canvas = el('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
  await page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#fff' }).promise;
  return canvas;
}

let drawing = 0; // newer requests cancel older page rendering
async function compareDocuments() {
  const box = $('docResult'), [x, y] = documents, turn = ++drawing;
  if (!x || !y) return;
  if ($('docView').value === 'text') {
    if (!x.text.trim() && !y.text.trim()) return problem(box, 'No text found. These look like scanned pages; try the Page images view for PDFs.');
    renderDiff(box, x.text, y.text, optionValues());
    return;
  }
  if (!x.pdf || !y.pdf) return problem(box, 'Page images works when both files are PDFs.');
  box.textContent = '';
  const count = Math.max(x.pdf.numPages, y.pdf.numPages);
  for (let p = 1; p <= Math.min(count, 30); p++) {
    const one = await pageCanvas(x.pdf, p), two = await pageCanvas(y.pdf, p);
    if (turn !== drawing) return;
    const w = Math.max(one?.width || 0, two?.width || 0), h = Math.max(one?.height || 0, two?.height || 0);
    const pad = img => { const c = el('canvas', { width: w, height: h }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); if (img) g.drawImage(img, 0, 0); return c; };
    const left = pad(one), right = pad(two), diff = pixelDiff(left, right, 'highlight', 40);
    const title = !one ? 'only in the changed file' : !two ? 'only in the original file' : diff.changed ? 'changed' : 'same';
    box.append(el('h3', {}, `Page ${p}: ${title}`), el('div', { class: 'triple' }, left, right, diff.canvas));
  }
  if (count > 30) box.append(el('div', { class: 'same' }, 'Only the first 30 pages are shown as images.'));
}
redraw.doc = compareDocuments;

['docA', 'docB'].forEach((id, side) => dropZone($(id), '.pdf,.docx,.pptx,.txt,.md,.doc,.ppt', async file => {
  documents[side] = null;
  drawing++;
  $('docResult').textContent = 'Reading…';
  try {
    documents[side] = await readDocument(file);
    if (documents[0] && documents[1]) await compareDocuments();
    else $('docResult').textContent = '';
  } catch (e) { problem($('docResult'), 'Could not read this file. ' + e.message); }
}));
$('docView').onchange = () => compareDocuments();

/* ---------- Spreadsheets ---------- */

const books = [null, null]; // [{ name, rows: string[][] }]

function parseCsv(text, comma) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === comma) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const column = ref => [...ref.match(/^[A-Z]+/)[0]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const columnName = i => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);

// Excel stores dates as day counts; show them as dates when the cell is formatted as one.
function excelDate(serial) {
  const iso = new Date(Math.round((serial - 25569) * 86400000)).toISOString();
  return serial % 1 ? iso.slice(0, 19).replace('T', ' ') : iso.slice(0, 10);
}

async function readBook(file) {
  const name = file.name.toLowerCase();
  if (/\.(csv|tsv|txt)$/.test(name)) return [{ name: 'Sheet', rows: parseCsv(await file.text(), name.endsWith('.csv') ? ',' : '\t') }];
  if (!/\.(xlsx|xlsm)$/.test(name)) throw new Error('Use .xlsx, .xlsm, .csv or .tsv. Save old .xls files as .xlsx first.');
  const zip = await unzip(await file.arrayBuffer());
  const read = async part => xml(await zip.text(part) || '<x/>');
  const shared = tags(await read('xl/sharedStrings.xml'), 'si').map(si => tags(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
  const styles = await read('xl/styles.xml');
  const custom = new Map(tags(styles, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const cellXfs = tags(styles, 'cellXfs')[0];
  const dateStyle = (cellXfs ? tags(cellXfs, 'xf') : []).map(xf => {
    const id = Number(xf.getAttribute('numFmtId'));
    return (id >= 14 && id <= 22) || /[ymdh]/i.test((custom.get(String(id)) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  });
  const targets = new Map(tags(await read('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const sheets = [];
  for (const s of tags(await read('xl/workbook.xml'), 'sheet')) {
    const id = s.getAttribute('r:id'), target = targets.get(id) || '';
    const data = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    const rows = [];
    let cells = 0;
    for (const row of tags(data, 'row')) {
      const r = Number(row.getAttribute('r') || rows.length + 1) - 1;
      while (rows.length <= r) rows.push([]);
      for (const c of tags(row, 'c')) {
        const ref = c.getAttribute('r'), at = ref ? column(ref) : rows[r].length;
        const type = c.getAttribute('t'), raw = tags(c, 'v')[0]?.textContent ?? '';
        let value = raw;
        if (type === 's') value = shared[Number(raw)] ?? '';
        else if (type === 'inlineStr') value = tags(c, 't').map(t => t.textContent).join('');
        else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
        else if (!type && raw !== '' && dateStyle[Number(c.getAttribute('s'))]) value = excelDate(Number(raw));
        if (value === '') continue;
        while (rows[r].length < at) rows[r].push('');
        rows[r][at] = value;
        if (++cells > 200000) throw new Error('A sheet has more than 200,000 filled cells, which is too large for the browser.');
      }
    }
    sheets.push({ name: s.getAttribute('name'), rows });
  }
  return sheets;
}

// Lines the two sheets up row by row, so an inserted row does not mark everything after it.
function alignRows(a, b) {
  const key = row => JSON.stringify(row);
  if ($('rowMatch').value === 'position') return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ a: i < a.length ? i : null, b: i < b.length ? i : null }));
  return toRows(diffList(a.map(key), b.map(key)));
}

function sheetTable(a, b) {
  const rows = alignRows(a, b);
  const width = Math.max(1, ...[...a, ...b].map(r => r.length));
  if (width > 500) return el('div', { class: 'problem' }, 'This sheet is too wide to show.');
  let changed = 0, addedRows = 0, removedRows = 0;
  const body = el('tbody'), only = $('onlyChanged').checked;
  let shown = 0;
  for (const r of rows) {
    const x = r.a == null ? null : a[r.a], y = r.b == null ? null : b[r.b];
    const cells = [];
    let differs = !x || !y;
    for (let c = 0; c < width; c++) {
      const before = x?.[c] ?? '', after = y?.[c] ?? '';
      if (x && y && before !== after) {
        differs = true; changed++;
        cells.push(el('td', { class: 'chg' }, el('del', {}, before), ' ', el('ins', {}, after)));
      } else cells.push(el('td', {}, x ? before : after));
    }
    if (!x) addedRows++;
    if (!y) removedRows++;
    if (only && !differs) continue;
    if (++shown > 3000) continue;
    body.append(el('tr', { class: !x ? 'add' : !y ? 'del' : '' },
      el('th', {}, r.a == null ? '' : String(r.a + 1)), el('th', {}, r.b == null ? '' : String(r.b + 1)), ...cells));
  }
  const head = el('tr', {}, el('th', {}, 'Old'), el('th', {}, 'New'), ...Array.from({ length: width }, (_, i) => el('th', {}, columnName(i))));
  return el('div', {},
    el('div', { class: 'summary' },
      el('span', {}, `${changed} changed cell${changed === 1 ? '' : 's'}`),
      el('span', { class: 'plus' }, `+ ${addedRows} row${addedRows === 1 ? '' : 's'}`),
      el('span', { class: 'minus' }, `− ${removedRows} row${removedRows === 1 ? '' : 's'}`)),
    el('div', { class: 'scroll' }, el('table', { class: 'grid' }, el('thead', {}, head), body)),
    shown > 3000 ? el('div', { class: 'same' }, 'Only the first 3000 rows are shown.') : null);
}

function compareBooks() {
  const box = $('excelResult'), [x, y] = books;
  if (!x || !y) return;
  box.textContent = '';
  // Match sheets by name, then pair up whatever is left in order.
  const pairs = [], rest = y.slice();
  for (const s of x) {
    const i = rest.findIndex(t => t.name === s.name);
    pairs.push([s, i < 0 ? null : rest.splice(i, 1)[0]]);
  }
  for (const pair of pairs) if (!pair[1] && rest.length) pair[1] = rest.shift();
  for (const t of rest) pairs.push([null, t]);
  const out = el('div');
  const tabs = el('div', { class: 'chips' }, ...pairs.map(([s, t], i) => {
    const label = !s ? `${t.name} (new)` : !t ? `${s.name} (removed)` : s.name === t.name ? s.name : `${s.name} → ${t.name}`;
    return el('button', { type: 'button', onclick: () => show(i) }, label);
  }));
  const show = i => {
    [...tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    const [s, t] = pairs[i], a = s?.rows || [], b = t?.rows || [];
    out.textContent = '';
    if ($('excelView').value === 'table') out.append(sheetTable(a, b));
    else renderDiff(out, a.map(r => r.join('\t')).join('\n'), b.map(r => r.join('\t')).join('\n'), optionValues());
  };
  box.append(tabs, out);
  show(0);
}
redraw.excel = compareBooks;

['excelA', 'excelB'].forEach((id, side) => dropZone($(id), '.xlsx,.xlsm,.xls,.csv,.tsv', async file => {
  books[side] = null;
  $('excelResult').textContent = 'Reading…';
  try {
    books[side] = await readBook(file);
    if (books[0] && books[1]) compareBooks();
    else $('excelResult').textContent = '';
  } catch (e) { problem($('excelResult'), 'Could not read this file. ' + e.message); }
}));
for (const id of ['excelView', 'rowMatch', 'onlyChanged']) $(id).onchange = compareBooks;

/* ---------- Folders ---------- */

const folders = [null, null]; // Map of path -> File

async function sameFile(x, y) {
  if (x.size !== y.size) return false;
  const CHUNK = 4 * 1024 * 1024;
  for (let at = 0; at < x.size; at += CHUNK) {
    const [a, b] = await Promise.all([x, y].map(async f => new Uint8Array(await f.slice(at, at + CHUNK).arrayBuffer())));
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  }
  return true;
}

let folderTurn = 0;
async function compareFolders() {
  const box = $('folderResult'), [x, y] = folders, turn = ++folderTurn;
  if (!x || !y) return;
  box.textContent = 'Comparing…';
  const paths = [...new Set([...x.keys(), ...y.keys()])].sort();
  const list = [];
  for (const path of paths) {
    const a = x.get(path), b = y.get(path);
    list.push({ path, a, b, status: !a ? 'added' : !b ? 'removed' : await sameFile(a, b) ? 'same' : 'changed' });
    if (turn !== folderTurn) return;
  }
  const count = s => list.filter(f => f.status === s).length;
  const detail = el('div', { class: 'detail' });
  const open = async item => {
    detail.textContent = '';
    detail.append(el('h3', {}, item.path));
    const files = [item.a, item.b];
    if (files.some(f => f && f.size > 2e6)) return detail.append(el('div', { class: 'problem' }, 'This file is too large to show line by line.'));
    const [a, b] = await Promise.all(files.map(f => f ? f.text() : ''));
    if (/\0/.test(a + b)) return detail.append(el('div', { class: 'problem' }, 'This is not a text file. Use the Images, Documents or Excel tab for it.'));
    const out = el('div');
    detail.append(out);
    renderDiff(out, a, b, optionValues());
    detail.scrollIntoView({ behavior: 'smooth' });
  };
  const rows = list.filter(f => $('showSame').checked || f.status !== 'same').slice(0, 3000)
    .map(f => el('button', { type: 'button', class: 'file ' + f.status, onclick: () => open(f) }, el('b', {}, f.status), el('span', {}, f.path)));
  box.textContent = '';
  box.append(
    el('div', { class: 'summary' },
      el('span', {}, `${count('changed')} changed`), el('span', { class: 'plus' }, `${count('added')} added`),
      el('span', { class: 'minus' }, `${count('removed')} removed`), el('span', {}, `${count('same')} same`)),
    el('div', { class: 'files' }, ...(rows.length ? rows : [el('div', { class: 'same' }, '✓ No differences between the folders.')])),
    detail);
}
redraw.folder = compareFolders;

['folderA', 'folderB'].forEach((id, side) => {
  const input = $(id + 'Input');
  input.onchange = () => {
    // Drop the top folder's own name so two differently named folders still line up.
    folders[side] = new Map([...input.files].map(f => [f.webkitRelativePath.split('/').slice(1).join('/') || f.name, f]));
    $(id).querySelector('.filename').textContent = `${input.files[0]?.webkitRelativePath.split('/')[0] || 'Folder'} (${input.files.length} files)`;
    $(id).classList.add('filled');
    compareFolders();
  };
});
$('showSame').onchange = compareFolders;

/* ---------- Tabs and settings ---------- */

function openMode(name) {
  mode = name;
  clearInterval(flicker);
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === name);
  for (const s of document.querySelectorAll('section[data-mode]')) s.hidden = s.dataset.mode !== name;
  $('textOptions').hidden = name === 'image';
  redraw[name]();
}
$('modes').onclick = e => { const b = e.target.closest('button'); if (b) { history.replaceState(null, '', '#' + b.dataset.mode); openMode(b.dataset.mode); } };
$('textOptions').onchange = () => redraw[mode]();
if (innerWidth < 700) $('view').value = 'unified';
openMode(redraw[location.hash.slice(1)] ? location.hash.slice(1) : 'text');
