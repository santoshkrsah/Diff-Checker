// Shared helpers: diff algorithm, result view, file reading.
'use strict';
const $ = id => document.getElementById(id);

// Small element builder. Text is always set as text, never parsed as HTML.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node[k] = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter(c => c != null && c !== false));
  return node;
}

/* ---------- Myers diff, linear space ---------- */

// Finds where the shortest edit path crosses the middle of a[a0..a1] / b[b0..b1].
function middle(a, a0, a1, b, b0, b1) {
  const n = a1 - a0, m = b1 - b0, max = Math.ceil((n + m) / 2), delta = n - m, size = 2 * max + 2;
  const fwd = new Int32Array(size), bwd = new Int32Array(size);
  const odd = delta & 1;
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && fwd[max + k - 1] < fwd[max + k + 1]) ? fwd[max + k + 1] : fwd[max + k - 1] + 1;
      let y = x - k;
      const sx = x, sy = y;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) { x++; y++; }
      fwd[max + k] = x;
      const c = delta - k;
      if (odd && c >= -(d - 1) && c <= d - 1 && x + bwd[max + c] >= n) return [a0 + sx, b0 + sy, a0 + x, b0 + y];
    }
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && bwd[max + k - 1] < bwd[max + k + 1]) ? bwd[max + k + 1] : bwd[max + k - 1] + 1;
      let y = x - k;
      const sx = x, sy = y;
      while (x < n && y < m && a[a1 - 1 - x] === b[b1 - 1 - y]) { x++; y++; }
      bwd[max + k] = x;
      const c = delta - k;
      if (!odd && c >= -d && c <= d && x + fwd[max + c] >= n) return [a1 - x, b1 - y, a1 - sx, b1 - sy];
    }
  }
  throw new Error('diff failed');
}

function walk(a, a0, a1, b, b0, b1, pairs) {
  while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) pairs.push([a0++, b0++]);
  const tail = [];
  while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) tail.push([--a1, --b1]);
  if (a0 < a1 && b0 < b1) {
    const [x, y, u, v] = middle(a, a0, a1, b, b0, b1);
    walk(a, a0, x, b, b0, y, pairs);
    for (let i = x, j = y; i < u && j < v; i++, j++) pairs.push([i, j]);
    walk(a, u, a1, b, v, b1, pairs);
  }
  for (let i = tail.length - 1; i >= 0; i--) pairs.push(tail[i]);
}

// Returns [{type:'eq'|'del'|'add', a, b}] turning list A into list B.
function diffList(a, b) {
  // Items missing from the other side can never match; leaving them out keeps big diffs fast.
  const inA = new Set(a), inB = new Set(b);
  const ai = [], bi = [];
  a.forEach((v, i) => { if (inB.has(v)) ai.push(i); });
  b.forEach((v, i) => { if (inA.has(v)) bi.push(i); });
  const pairs = [];
  walk(ai.map(i => a[i]), 0, ai.length, bi.map(i => b[i]), 0, bi.length, pairs);

  const ops = [];
  let i = 0, j = 0;
  const upTo = (x, y) => {
    while (i < x) ops.push({ type: 'del', a: i++ });
    while (j < y) ops.push({ type: 'add', b: j++ });
  };
  for (const [p, q] of pairs) {
    upTo(ai[p], bi[q]);
    ops.push({ type: 'eq', a: i++, b: j++ });
  }
  upTo(a.length, b.length);
  return ops;
}

// Groups the edit list into rows: equal lines, and changed blocks paired left to right.
function toRows(ops) {
  const rows = [];
  let dels = [], adds = [], block = 0;
  const flush = () => {
    if (!dels.length && !adds.length) return;
    for (let k = 0; k < Math.max(dels.length, adds.length); k++)
      rows.push({ a: dels[k] ?? null, b: adds[k] ?? null, block });
    block++; dels = []; adds = [];
  };
  for (const op of ops) {
    if (op.type === 'del') dels.push(op.a);
    else if (op.type === 'add') adds.push(op.b);
    else { flush(); rows.push({ a: op.a, b: op.b, eq: true }); }
  }
  flush();
  return rows;
}

const splitLines = text => text === '' ? [] : text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');

function compareKey(line, o) {
  if (o.trim) line = line.trim();
  if (o.spaces) line = line.replace(/\s+/g, '');
  if (o.caseless) line = line.toLowerCase();
  return line;
}

function diffText(aText, bText, o = {}) {
  let a = splitLines(aText), b = splitLines(bText);
  if (o.blank) { a = a.filter(l => l.trim()); b = b.filter(l => l.trim()); }
  const rows = toRows(diffList(a.map(l => compareKey(l, o)), b.map(l => compareKey(l, o))));
  return { a, b, rows };
}

// Marks which parts of a changed line pair differ. Returns [segmentsA, segmentsB].
function inline(x, y, o) {
  const cut = s => o.precision === 'char' ? Array.from(s) : s.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) || [];
  const ta = cut(x), tb = cut(y);
  if (ta.length + tb.length > 8000) return [[[x, true]], [[y, true]]];
  const key = t => (o.spaces || o.trim) && /^\s+$/.test(t) ? ' ' : o.caseless ? t.toLowerCase() : t;
  const sa = [], sb = [];
  const push = (list, text, changed) => {
    const last = list[list.length - 1];
    if (last && last[1] === changed) last[0] += text;
    else list.push([text, changed]);
  };
  for (const op of diffList(ta.map(key), tb.map(key))) {
    if (op.type !== 'add') push(sa, ta[op.a], op.type === 'del');
    if (op.type !== 'del') push(sb, tb[op.b], op.type === 'add');
  }
  return [sa, sb];
}

// A patch file in the usual "unified" format.
function toPatch({ a, b, rows }) {
  const lines = [];
  for (let i = 0; i < rows.length;) {
    if (rows[i].eq) lines.push([' ', a[rows[i].a], rows[i].a, rows[i++].b]);
    else {
      const block = rows[i].block, group = [];
      while (i < rows.length && rows[i].block === block) group.push(rows[i++]);
      for (const r of group) if (r.a != null) lines.push(['-', a[r.a], r.a, null]);
      for (const r of group) if (r.b != null) lines.push(['+', b[r.b], null, r.b]);
    }
  }
  const keep = new Array(lines.length).fill(false);
  lines.forEach((l, i) => { if (l[0] !== ' ') for (let k = Math.max(0, i - 3); k <= Math.min(lines.length - 1, i + 3); k++) keep[k] = true; });
  let out = '--- original\n+++ changed\n', oldLine = 0, newLine = 0;
  for (let i = 0; i < lines.length;) {
    if (!keep[i]) { if (lines[i][0] !== '+') oldLine++; if (lines[i][0] !== '-') newLine++; i++; continue; }
    const hunk = [];
    while (i < lines.length && keep[i]) hunk.push(lines[i++]);
    const olds = hunk.filter(l => l[0] !== '+').length, news = hunk.filter(l => l[0] !== '-').length;
    out += `@@ -${olds ? oldLine + 1 : oldLine},${olds} +${news ? newLine + 1 : newLine},${news} @@\n` + hunk.map(l => l[0] + l[1]).join('\n') + '\n';
    oldLine += olds; newLine += news;
  }
  return out;
}

/* ---------- Result view ---------- */

const PAGE = 2000; // rows drawn at a time, so huge files stay responsive

// Draws a diff into box. o: {view, precision, collapse, onMerge, ...ignore rules}
function renderDiff(box, aText, bText, o) {
  const result = diffText(aText, bText, o);
  const { a, b, rows } = result;
  const split = o.view === 'split';
  const removed = rows.filter(r => !r.eq && r.a != null).length;
  const added = rows.filter(r => !r.eq && r.b != null).length;
  box.textContent = '';

  if (!removed && !added) {
    box.append(el('div', { class: 'same' }, a.length || b.length ? '✓ The two are identical.' : 'There is nothing to compare yet.'));
    if (!a.length) return result;
  }

  // Which rows to show: changes plus three lines around them.
  const near = new Array(rows.length).fill(!o.collapse);
  rows.forEach((r, i) => { if (!r.eq) for (let k = Math.max(0, i - 3); k <= Math.min(rows.length - 1, i + 3); k++) near[k] = true; });

  const content = (text, segments, cls) => {
    const td = el('td', { class: 'code ' + cls });
    if (segments) for (const [part, changed] of segments) td.append(changed ? el('mark', {}, part) : part);
    else td.append(text ?? '');
    return td;
  };
  const num = (i, cls) => el('td', { class: 'num ' + cls }, i == null ? '' : String(i + 1));
  const mergeButtons = block => {
    const bar = el('div', { class: 'merge' },
      el('button', { type: 'button', title: 'Put the right side text into the left', onclick: () => o.onMerge(result, block, 'left') }, '← Use right'),
      el('button', { type: 'button', title: 'Put the left side text into the right', onclick: () => o.onMerge(result, block, 'right') }, 'Use left →'));
    return el('tr', { class: 'mergerow' }, el('td', { colspan: split ? 4 : 3 }, bar));
  };

  const table = el('table', { class: 'diff ' + (split ? 'split' : 'unified') });
  table.append(el('colgroup', {}, ...(split ? ['num', 'code', 'num', 'code'] : ['num', 'num', 'code']).map(c => el('col', { class: c }))));
  const body = el('tbody');
  table.append(body);

  let lastBlock = -1;
  const rowNodes = (r, i) => {
    const out = [];
    const first = !r.eq && r.block !== lastBlock;
    if (first) { lastBlock = r.block; if (o.onMerge) out.push(mergeButtons(r.block)); }
    const pair = !r.eq && r.a != null && r.b != null ? inline(a[r.a], b[r.b], o) : [null, null];
    const left = r.eq ? '' : r.a != null ? 'del' : 'none';
    const right = r.eq ? '' : r.b != null ? 'add' : 'none';
    if (split) {
      out.push(el('tr', { 'data-change': first }, num(r.a, left), content(a[r.a], pair[0], left), num(r.b, right), content(b[r.b], pair[1], right)));
    } else if (r.eq) {
      out.push(el('tr', {}, num(r.a, ''), num(r.b, ''), content(b[r.b], null, '')));
    } else {
      // Unified view lists all removed lines of a block, then all added lines.
      if (!first) return out;
      const group = [];
      for (let k = i; k < rows.length && rows[k].block === r.block; k++) group.push(rows[k]);
      const pairs = group.map(g => g.a != null && g.b != null ? inline(a[g.a], b[g.b], o) : [null, null]);
      group.forEach((g, k) => { if (g.a != null) out.push(el('tr', {}, num(g.a, 'del'), num(null, 'del'), content(a[g.a], pairs[k][0], 'del'))); });
      group.forEach((g, k) => { if (g.b != null) out.push(el('tr', {}, num(null, 'add'), num(g.b, 'add'), content(b[g.b], pairs[k][1], 'add'))); });
      out.find(n => !n.classList.contains('mergerow')).setAttribute('data-change', '');
    }
    return out;
  };

  let next = 0, drawn = 0;
  const more = el('button', { type: 'button', class: 'more' }, 'Show more lines');
  const draw = () => {
    const limit = drawn + PAGE;
    while (next < rows.length && drawn < limit) {
      if (near[next]) { body.append(...rowNodes(rows[next], next)); next++; drawn++; continue; }
      let end = next;
      while (end < rows.length && !near[end]) end++;
      const from = next, to = end;
      const fold = el('tr', { class: 'fold' }, el('td', { colspan: split ? 4 : 3 }, `⋯ ${to - from} unchanged line${to - from > 1 ? 's' : ''} — show`));
      fold.onclick = () => {
        const nodes = [];
        for (let k = from; k < to; k++) nodes.push(...rowNodes(rows[k], k));
        fold.replaceWith(...nodes);
      };
      body.append(fold);
      next = end;
    }
    more.hidden = next >= rows.length;
  };
  more.onclick = draw;
  draw();

  let at = -1;
  const jump = step => {
    const changes = table.querySelectorAll('tr[data-change]');
    if (!changes.length) return;
    at = (at + step + changes.length) % changes.length;
    changes[at].scrollIntoView({ block: 'center', behavior: 'smooth' });
    table.querySelector('tr.current')?.classList.remove('current');
    changes[at].classList.add('current');
  };
  box.append(
    el('div', { class: 'summary' },
      el('span', { class: 'minus' }, `− ${removed} removal${removed === 1 ? '' : 's'}`),
      el('span', { class: 'plus' }, `+ ${added} addition${added === 1 ? '' : 's'}`),
      el('span', { class: 'grow' }),
      el('button', { type: 'button', onclick: () => jump(-1), title: 'Previous change' }, '↑'),
      el('button', { type: 'button', onclick: () => jump(1), title: 'Next change' }, '↓'),
      el('button', { type: 'button', onclick: () => saveFile(toPatch(result), 'changes.patch', 'text/plain') }, 'Download patch')),
    el('div', { class: 'scroll' }, table), more);
  return result;
}

/* ---------- Files ---------- */

function saveFile(data, name, type) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Turns a box into a file target: click, keyboard or drag and drop.
function dropZone(zone, accept, onFile) {
  const input = el('input', { type: 'file', accept, hidden: true });
  const name = el('span', { class: 'filename' });
  zone.append(name, input);
  zone.tabIndex = 0;
  const take = file => {
    if (!file) return;
    name.textContent = file.name;
    zone.classList.add('filled');
    onFile(file);
  };
  input.onchange = () => { take(input.files[0]); input.value = ''; };
  input.onclick = e => e.stopPropagation();
  zone.onclick = () => input.click();
  zone.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
  zone.ondragover = e => { e.preventDefault(); zone.classList.add('over'); };
  zone.ondragleave = () => zone.classList.remove('over');
  zone.ondrop = e => { e.preventDefault(); zone.classList.remove('over'); take(e.dataTransfer.files[0]); };
  return take;
}

// Reads the entries of a zip file (docx, xlsx and pptx are zips).
async function unzip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This file is damaged or is not the format its name says.');
  let at = view.getUint32(end + 16, true);
  const entries = new Map();
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), note = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    entries.set(name, { method, size, local });
    at += 46 + nameLen + extra + note;
  }
  return {
    names: [...entries.keys()],
    async text(name) {
      const e = entries.get(name);
      if (!e) return null;
      const start = e.local + 30 + view.getUint16(e.local + 26, true) + view.getUint16(e.local + 28, true);
      const data = bytes.subarray(start, start + e.size);
      if (e.method === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    },
  };
}
