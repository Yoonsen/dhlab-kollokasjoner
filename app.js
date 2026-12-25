// Kollokasjonsanalyse: reads collocation bundles from Neo-DHLAB and works with them in the browser.
// No corpus machinery and no server calls: everything here is computed from the bundles' rows.

import { readBundle, isPunct } from './bundle.js';
import { MEASURES, measureByKey, availableMeasures, absentValue, fmt, strongerFirst } from './measures.js';
import { entriesFromFile, listLookup, onList, evaluateList } from './wordlist.js';
import { loadAll, saveItem, removeItem } from './store.js';

const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nb = (v, d = 0) => (v == null ? '–' : v.toLocaleString('nb', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)} %`);

const PREFS_KEY = 'dhlab-kollokasjoner-prefs';
const prefs = Object.assign(
  { view: 'table', measure: 'z', hidePunct: true, minCounts: 0, topN: 25, evalK: 50, onlyList: false, listId: '', x: 'counts', y: 'z', logX: true, logY: false, tableBlock: '', scatterBlock: '' },
  JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
);
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

/** Loaded bundles: { id, name, bundle, on: Set of block ids }. Uploaded word lists: { id, name, entries }. */
let bundles = [];
let uploadedLists = [];
let wordFilter = '';
let sort = { table: null, compare: { key: 'spread', dir: -1 } };
let compareShown = []; // rows of the comparison as shown, for CSV
let tableShown = [];

// ---------- selected blocks ----------

function selectedBlocks() {
  const out = [];
  for (const b of bundles) {
    for (const block of b.bundle.blocks) {
      if (!b.on.has(block.id)) continue;
      out.push({ key: `${b.id}:${block.id}`, bundle: b, block, fold: Boolean(b.bundle.settings?.fold) });
    }
  }
  // Labels: the block's own label, with the query in front when the queries differ, and the
  // corpus when the same label stands twice.
  const queries = new Set(out.map((s) => s.bundle.bundle.query?.raw));
  for (const s of out) {
    const parts = [];
    if (queries.size > 1) parts.push(`«${s.bundle.bundle.query?.raw}»`);
    parts.push(s.block.label);
    s.label = parts.join(' · ');
  }
  const seen = new Map();
  for (const s of out) seen.set(s.label, (seen.get(s.label) || 0) + 1);
  for (const s of out) {
    if (seen.get(s.label) > 1 && s.block.corpus?.label && s.block.corpus.label !== s.block.label) s.label += ` (${s.block.corpus.label})`;
  }
  // Shared prefix «A · B» on every label is left out (as in Neo-DHLAB's per part view).
  if (out.length > 1) {
    const split = out.map((s) => s.label.split(' · '));
    let i = 0;
    while (split.every((p) => p.length > i + 1 && p[i] === split[0][i])) i++;
    if (i > 0) out.forEach((s, j) => (s.short = split[j].slice(i).join(' · ')));
  }
  for (const s of out) s.short = s.short || s.label;
  return out;
}

const keepRow = (row, s, lookup) => {
  if (prefs.hidePunct && isPunct(row.word)) return false;
  if ((row.counts ?? 0) < prefs.minCounts) return false;
  if (wordFilter && !row.word.toLowerCase().includes(wordFilter)) return false;
  if (prefs.onlyList && lookup && !onList(lookup, row.word)) return false;
  return true;
};

/** A block's rows filtered (without the list filter) and ordered strongest first by the measure. */
function ranked(s, m) {
  return s.block.rows
    .filter((r) => keepRow(r, s, null))
    .map((r) => ({ row: r, v: m.get(r, s.block) }))
    .sort((a, b) => strongerFirst(m)(a.v, b.v));
}

// ---------- word lists ----------

function allLists() {
  const out = [];
  for (const b of bundles) {
    (b.bundle.wordLists || []).forEach((l, i) => out.push({ id: `${b.id}:wl${i}`, name: `${l.name} (fra pakken)`, entries: l.entries || [] }));
  }
  return out.concat(uploadedLists);
}

const currentList = () => allLists().find((l) => l.id === prefs.listId) || null;
const lookupFor = (s) => {
  const l = currentList();
  return l ? listLookup(l, s.fold) : null;
};

// ---------- bundles card ----------

async function addFiles(files) {
  const msgs = [];
  for (const f of files) {
    const text = await f.text();
    const r = readBundle(text);
    if (r.error) {
      msgs.push(`${f.name}: ${r.error}`);
      continue;
    }
    const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const item = { id, name: f.name, bundle: r.bundle, on: new Set(r.bundle.blocks.map((b) => b.id)), order: Date.now() };
    bundles.push(item);
    persist(item);
    msgs.push(`${f.name}: ${r.bundle.blocks.length} ${r.bundle.blocks.length === 1 ? 'tabell' : 'tabeller'}`);
  }
  $('#bundle-msg').textContent = msgs.join(' · ');
  if (!prefs.listId) {
    const l = allLists()[0];
    if (l) prefs.listId = l.id;
  }
  render();
}

function persist(b) {
  saveItem({ id: b.id, name: b.name, bundle: b.bundle, on: [...b.on], order: b.order ?? Date.now() });
}

function renderBundles() {
  $('#bundles').innerHTML = bundles
    .map((b) => {
      const B = b.bundle;
      const s = B.settings || {};
      const date = (B.created || '').slice(0, 10);
      const win = s.before === s.after ? `±${s.before}` : `−${s.before}/+${s.after}`;
      const blocks = B.blocks
        .map(
          (bl) => `<label class="chip ${b.on.has(bl.id) ? 'on' : ''}" title="${esc(bl.corpus?.label)} · ${nb(bl.stats?.hits)} treff i ${nb(bl.stats?.books)} dokumenter · ${nb(bl.rows.length)} kollokater">
            <input type="checkbox" data-bundle="${b.id}" data-block="${esc(bl.id)}" ${b.on.has(bl.id) ? 'checked' : ''}>
            ${esc(bl.label)} <span class="muted">${nb(bl.stats?.hits)}</span></label>`
        )
        .join('');
      return `<div class="bundle">
        <div class="bundle-head">
          <strong>«${esc(B.query?.raw)}»</strong>
          <span class="muted">${esc(B.kind === 'parts' && B.family ? B.family.label : B.blocks[0]?.corpus?.label)} · vindu ${win} · utvalg ${nb(s.sampleSize)} · ${s.fold ? 'store/små slått sammen' : 'skiller store/små'} · ${date}</span>
          <button type="button" class="link" data-remove="${b.id}" title="Fjern pakken fra appen">Fjern</button>
        </div>
        <div class="chips">${blocks}</div>
      </div>`;
    })
    .join('');
  $('#drop').classList.toggle('small', bundles.length > 0);
}

// ---------- toolbar and list bar ----------

function renderControls(sel) {
  const avail = availableMeasures(sel.map((s) => s.block));
  if (!avail.find((m) => m.key === prefs.measure) && avail[0]) prefs.measure = avail.find((m) => m.key === 'z')?.key || avail[0].key;
  $('#measure').innerHTML = avail
    .map((m) => `<option value="${m.key}" title="${esc(m.title)}" ${m.key === prefs.measure ? 'selected' : ''}>${esc(m.label)}</option>`)
    .join('');
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === prefs.view)));
  $('#hide-punct').checked = prefs.hidePunct;
  $('#min-counts').value = prefs.minCounts;
  const lists = allLists();
  if (prefs.listId && !lists.find((l) => l.id === prefs.listId)) prefs.listId = '';
  $('#list-select').innerHTML =
    `<option value="">ingen</option>` + lists.map((l) => `<option value="${esc(l.id)}" ${l.id === prefs.listId ? 'selected' : ''}>${esc(l.name)} (${l.entries.length})</option>`).join('');
  $('#eval-k').value = String(prefs.evalK);
  $('#only-list').checked = prefs.onlyList;
  $('#only-list').disabled = !prefs.listId;
}

function renderEval(sel, m) {
  const list = currentList();
  if (!list) {
    $('#eval').innerHTML = '';
    return;
  }
  const lines = sel.map((s) => {
    const lookup = lookupFor(s);
    const r = ranked(s, m);
    const ev = evaluateList(lookup, r.map((x) => x.row.word), prefs.evalK, (i) => r[i]?.v ?? null);
    if (ev.entries === 0) return `<li><strong>${esc(s.short)}</strong> <span class="muted">Lista har ingen enkeltord.</span></li>`;
    const weighted = ev.weightCoverage != null;
    return `<li><strong>${esc(s.short)}</strong>
      <span title="Postene på lista som er blant kollokatene">${ev.found} av ${ev.entries} funnet</span>
      <span title="Poster blant de ${ev.k} første">${ev.inTop} i topp ${ev.k}</span>
      <span title="Andelen av de ${ev.k} første kollokatene som står på lista">presisjon ${pct(ev.precision)}</span>
      <span title="Andelen av lista blant de ${ev.k} første">dekning ${pct(ev.recall)}</span>
      <span title="Median plass for postene som er funnet">median plass ${ev.medianRank ?? '–'}</span>
      ${weighted ? `<span title="Andelen av listas samlede vekt som står i topp ${ev.k}">vekt i topp ${pct(ev.weightCoverage)}</span>` : ''}
      ${weighted ? `<span title="Spearmans ρ mellom listas vekter og ${esc(m.label)}, over de funne postene (n = ${ev.spearmanN})">ρ ${ev.spearman == null ? '–' : nb(ev.spearman, 2)}</span>` : ''}
      ${ev.missing.length ? `<details><summary>${ev.missing.length} mangler</summary><p>${ev.missing.map(esc).join(', ')}</p></details>` : ''}
    </li>`;
  });
  const lookupNote = `Rekkefølge og ρ etter ${esc(m.label)}${m.low ? ' (lavest først)' : ''}. Fraser og søkeuttrykk på lista kan ikke være kollokater og telles ikke.`;
  $('#eval').innerHTML = `<ul class="eval-lines">${lines.join('')}</ul><p class="muted small">${lookupNote}</p>`;
}

// ---------- views ----------

function shade(v, max) {
  if (v == null || !(max > 0)) return '';
  const t = Math.sqrt(Math.max(0, v) / max);
  return `background: color-mix(in oklab, var(--heat) ${Math.round(t * 85)}%, var(--surface));${t > 0.6 ? 'color: var(--heat-ink);' : ''}`;
}

function sparkline(values) {
  const known = values.filter((v) => v != null);
  if (known.length < 2) return '';
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  const w = 64;
  const h = 18;
  const step = values.length > 1 ? w / (values.length - 1) : 0;
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v == null) {
      pen = false;
      return;
    }
    const x = i * step;
    const y = hi > lo ? h - 2 - ((v - lo) / (hi - lo)) * (h - 4) : h / 2;
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  });
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}"/></svg>`;
}

function blockPicker(sel, key) {
  if (sel.length < 2) return '';
  const cur = sel.find((s) => s.key === prefs[key]) ? prefs[key] : sel[0].key;
  return `<label>Tabell <select data-pick="${key}">${sel.map((s) => `<option value="${esc(s.key)}" ${s.key === cur ? 'selected' : ''}>${esc(s.short)}</option>`).join('')}</select></label>`;
}
const picked = (sel, key) => sel.find((s) => s.key === prefs[key]) || sel[0];

function renderTable(sel, m) {
  const s = picked(sel, 'tableBlock');
  const lookup = lookupFor(s);
  const cols = availableMeasures([s.block]);
  const sk = sort.table && cols.find((c) => c.key === sort.table.key) ? sort.table : { key: m.key, dir: 1 };
  const sm = measureByKey[sk.key];
  const rows = s.block.rows
    .filter((r) => keepRow(r, s, lookup))
    .map((r) => ({ row: r, v: sm.get(r, s.block) }))
    .sort((a, b) => sk.dir * strongerFirst(sm)(a.v, b.v));
  tableShown = rows.map((x) => x.row);
  const limit = 500;
  const st = s.block.stats || {};
  const head = `<div class="view-head">${blockPicker(sel, 'tableBlock')}
    <span class="muted">${esc(s.block.corpus?.label)} · ${nb(st.hits)} treff i ${nb(st.books)} dokumenter · ${nb(rows.length)} av ${nb(s.block.rows.length)} kollokater vist</span></div>`;
  const th = cols
    .map((c) => `<th class="num" data-sort-table="${c.key}" title="${esc(c.title)}" aria-sort="${c.key === sk.key ? (sk.dir === 1 ? 'descending' : 'ascending') : 'none'}">${esc(c.label)}${c.key === sk.key ? (sk.dir === 1 ? ' ▾' : ' ▴') : ''}</th>`)
    .join('');
  const body = rows
    .slice(0, limit)
    .map(
      (x, i) => `<tr><td class="rank">${i + 1}</td><td><code>${esc(x.row.word)}</code>${onList(lookup, x.row.word) ? ' <span class="on-list" title="På ordlista">❝</span>' : ''}</td>${cols
        .map((c) => `<td class="num ${c.key === sk.key ? 'sorted' : ''}">${fmt(c.get(x.row, s.block), c)}</td>`)
        .join('')}</tr>`
    )
    .join('');
  return `${head}<div class="scroll"><table><thead><tr><th>#</th><th>Ord</th>${th}</tr></thead><tbody>${body}</tbody></table></div>
    ${rows.length > limit ? `<p class="muted small">Viser de ${limit} første. CSV ⬇ tar med alle.</p>` : ''}`;
}

function renderCompare(sel, m) {
  if (sel.length < 2) {
    compareShown = [];
    return `<p class="muted">Velg minst to tabeller i datapakkene over for å sammenligne dem, for eksempel delene i en familie, foran og etter, eller to pakker.</p>`;
  }
  const absent = absentValue(m);
  const maps = sel.map((s) => new Map(s.block.rows.map((r) => [s.fold ? r.word.toLowerCase() : r.word, r])));
  const lookups = sel.map(lookupFor);
  const hasHits = sel.map((s) => (s.block.stats?.hits ?? 0) > 0);
  const words = new Set();
  sel.forEach((s) => {
    ranked(s, m)
      .filter((x) => x.v != null && (!prefs.onlyList || onList(lookups[0], x.row.word)))
      .slice(0, prefs.topN)
      .forEach((x) => words.add(s.fold ? x.row.word.toLowerCase() : x.row.word));
  });
  const rows = [...words].map((w) => {
    const vals = sel.map((s, i) => {
      if (!hasHits[i]) return { v: null, kind: 'none' };
      const r = maps[i].get(w);
      if (!r) return { v: absent, kind: 'absent' };
      const v = m.get(r, s.block);
      return { v, kind: v == null ? 'unknown' : 'value' };
    });
    const known = vals.filter((x) => x.v != null).map((x) => x.v);
    const spread = known.length >= 2 ? Math.max(...known) - Math.min(...known) : null;
    const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
    return { word: w, vals, spread, mean };
  });
  const sk = sort.compare;
  const get = (r) =>
    sk.key === 'word' ? r.word : sk.key === 'spread' ? r.spread : sk.key === 'mean' ? r.mean : r.vals[Number(sk.key.slice(1))]?.v ?? null;
  rows.sort((a, b) => {
    if (sk.key === 'word') return sk.dir * a.word.localeCompare(b.word, 'nb');
    const x = get(a);
    const y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return sk.dir * (x - y);
  });
  compareShown = rows;
  const max = Math.max(0, ...rows.flatMap((r) => r.vals.map((x) => x.v ?? 0)));
  const arrow = (k) => (sk.key === k ? (sk.dir === -1 ? ' ▾' : ' ▴') : '');
  const th = sel
    .map((s, i) => `<th class="num" data-sort-compare="c${i}" title="${esc(s.label)} · ${nb(s.block.stats?.hits)} treff">${esc(s.short)}${hasHits[i] ? '' : ' (0)'}${arrow(`c${i}`)}</th>`)
    .join('');
  const body = rows
    .map((r) => {
      const cells = r.vals
        .map((x) => {
          if (x.kind === 'none') return `<td class="num muted">·</td>`;
          if (x.kind === 'unknown') return `<td class="num muted" title="Står i tabellen, men for sjelden for ${esc(m.label)}">–</td>`;
          if (x.kind === 'absent') return `<td class="num muted" title="Ikke blant kollokatene (regnes som ${absent == null ? 'ukjent' : nb(absent)})">·</td>`;
          return `<td class="num" style="${m.low ? '' : shade(x.v, max)}">${fmt(x.v, m)}</td>`;
        })
        .join('');
      return `<tr><td><code>${esc(r.word)}</code>${onList(lookups[0], r.word) ? ' <span class="on-list" title="På ordlista">❝</span>' : ''}</td>${cells}
        <td>${sparkline(r.vals.map((x) => x.v))}</td><td class="num">${fmt(r.spread, m)}</td><td class="num">${fmt(r.mean, m)}</td></tr>`;
    })
    .join('');
  const sizeNote =
    m.key === 'g' || m.key === 'counts' || m.key === 'tfidf'
      ? `<p class="muted small">${esc(m.label)} vokser med antall treff, så store tabeller får store tall. Per 1000 treff, z og lokal G/φ sammenligner bedre.</p>`
      : '';
  return `<div class="view-head">
      <label>Topp <select id="top-n">${[10, 25, 50, 100].map((n) => `<option ${n === prefs.topN ? 'selected' : ''}>${n}</option>`).join('')}</select> per tabell etter ${esc(m.label)}</label>
      <span class="muted">${nb(rows.length)} ord. «·» = ikke blant kollokatene, «–» = for sjelden for målet.</span>
    </div>${sizeNote}
    <div class="scroll"><table class="compare"><thead><tr><th data-sort-compare="word">Ord${arrow('word')}</th>${th}<th>Forløp</th>
      <th class="num" data-sort-compare="spread" title="Største minus minste verdi">Spenn${arrow('spread')}</th>
      <th class="num" data-sort-compare="mean">Snitt${arrow('mean')}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderScatter(sel) {
  const s = picked(sel, 'scatterBlock');
  const lookup = lookupFor(s);
  const avail = availableMeasures([s.block]);
  if (!avail.find((x) => x.key === prefs.x)) prefs.x = avail[0]?.key;
  if (!avail.find((x) => x.key === prefs.y)) prefs.y = avail[1]?.key || avail[0]?.key;
  const mx = measureByKey[prefs.x];
  const my = measureByKey[prefs.y];
  const opt = (cur) => avail.map((x) => `<option value="${x.key}" ${x.key === cur ? 'selected' : ''}>${esc(x.label)}</option>`).join('');
  const pts = s.block.rows
    .filter((r) => keepRow(r, s, lookup))
    .map((r) => ({ r, x: mx.get(r, s.block), y: my.get(r, s.block) }))
    .filter((p) => p.x != null && p.y != null && (!prefs.logX || p.x > 0) && (!prefs.logY || p.y > 0));
  const head = `<div class="view-head">${blockPicker(sel, 'scatterBlock')}
    <label>x <select data-axis="x">${opt(prefs.x)}</select></label><label class="check"><input type="checkbox" data-log="logX" ${prefs.logX ? 'checked' : ''}> log</label>
    <label>y <select data-axis="y">${opt(prefs.y)}</select></label><label class="check"><input type="checkbox" data-log="logY" ${prefs.logY ? 'checked' : ''}> log</label>
    <span class="muted">${nb(pts.length)} ord med begge mål</span></div>`;
  if (pts.length < 2) return `${head}<p class="muted">For få ord har begge målene.</p>`;
  const W = 860;
  const H = 480;
  const P = { l: 56, r: 16, t: 12, b: 40 };
  const tx = (v) => (prefs.logX ? Math.log10(v) : v);
  const ty = (v) => (prefs.logY ? Math.log10(v) : v);
  const xs = pts.map((p) => tx(p.x));
  const ys = pts.map((p) => ty(p.y));
  const pad = (lo, hi) => [lo - (hi - lo) * 0.03, hi + (hi - lo) * 0.04];
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs));
  const [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const sx = (v) => P.l + ((tx(v) - x0) / (x1 - x0 || 1)) * (W - P.l - P.r);
  const sy = (v) => H - P.b - ((ty(v) - y0) / (y1 - y0 || 1)) * (H - P.t - P.b);
  const ticks = (a, b, log) => {
    if (log) {
      const out = [];
      for (let e = Math.ceil(a); e <= Math.floor(b); e++) out.push(10 ** e);
      return out.length >= 2 ? out : [10 ** a, 10 ** b];
    }
    const span = b - a || 1;
    const step = 10 ** Math.floor(Math.log10(span / 5));
    const k = span / step > 25 ? 5 : span / step > 10 ? 2 : 1;
    const out = [];
    for (let v = Math.ceil(a / (step * k)) * step * k; v <= b + 1e-9; v += step * k) out.push(v);
    return out;
  };
  const tick = (v) => (Math.abs(v) >= 1000 ? nb(v, 0) : nb(v, Math.abs(v) < 10 && v % 1 ? 1 : 0));
  const gx = ticks(x0, x1, prefs.logX)
    .map((v) => `<line class="grid" x1="${sx(v)}" x2="${sx(v)}" y1="${P.t}" y2="${H - P.b}"/><text class="tick" x="${sx(v)}" y="${H - P.b + 16}" text-anchor="middle">${tick(v)}</text>`)
    .join('');
  const gy = ticks(y0, y1, prefs.logY)
    .map((v) => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${sy(v)}" y2="${sy(v)}"/><text class="tick" x="${P.l - 6}" y="${sy(v) + 4}" text-anchor="end">${tick(v)}</text>`)
    .join('');
  // Direct labels on the strongest dozen by y (and every word on the list), not on every point.
  const byY = [...pts].sort((a, b) => strongerFirst(my)(a.y, b.y));
  const labelled = new Set(byY.slice(0, 12).map((p) => p.r.word));
  const dots = pts
    .map((p) => {
      const on = onList(lookup, p.r.word);
      return `<circle class="dot ${on ? 'on' : ''}" cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${on ? 5 : 4}" data-tip="${esc(p.r.word)} · ${esc(mx.label)} ${fmt(p.x, mx)} · ${esc(my.label)} ${fmt(p.y, my)}"/>`;
    })
    .join('');
  // Labels go right of the point, or left near the right edge; one that would sit on a placed label is left out.
  const placed = [];
  const labels = byY
    .filter((p) => labelled.has(p.r.word) || onList(lookup, p.r.word))
    .sort((a, b) => Number(onList(lookup, b.r.word)) - Number(onList(lookup, a.r.word)))
    .map((p) => {
      const w = p.r.word.length * 6.5;
      const left = sx(p.x) + 7 + w > W - P.r;
      const x = left ? sx(p.x) - 7 - w : sx(p.x) + 7;
      const y = sy(p.y) + 4;
      if (placed.some((b) => Math.abs(b.y - y) < 12 && x < b.x + b.w && b.x < x + w)) return '';
      placed.push({ x, y, w });
      return `<text class="lbl" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(p.r.word)}</text>`;
    })
    .join('');
  return `${head}<figure class="scatter">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(my.label)} mot ${esc(mx.label)} for ${esc(s.short)}">
      ${gx}${gy}
      <text class="axis" x="${(W + P.l) / 2}" y="${H - 6}" text-anchor="middle">${esc(mx.label)}${prefs.logX ? ' (log)' : ''}</text>
      <text class="axis" transform="translate(14 ${(H - P.b) / 2}) rotate(-90)" text-anchor="middle">${esc(my.label)}${prefs.logY ? ' (log)' : ''}</text>
      ${dots}${labels}
    </svg>
    <figcaption class="muted small">Hvert punkt er et kollokat. Navn står ved de tolv sterkeste etter ${esc(my.label)}${currentList() ? ' og ved ordene på lista (fylte punkter)' : ''}; pek på et punkt for tallene.</figcaption>
  </figure>`;
}

// ---------- render ----------

function render() {
  renderBundles();
  const sel = selectedBlocks();
  $('#work').hidden = bundles.length === 0;
  if (bundles.length === 0) return;
  renderControls(sel);
  const m = measureByKey[prefs.measure] || MEASURES[0];
  if (sel.length === 0) {
    $('#eval').innerHTML = '';
    $('#view').innerHTML = `<p class="muted">Kryss av for minst én tabell i datapakkene over.</p>`;
    return;
  }
  renderEval(sel, m);
  $('#view').innerHTML = prefs.view === 'compare' ? renderCompare(sel, m) : prefs.view === 'scatter' ? renderScatter(sel) : renderTable(sel, m);
  savePrefs();
}

// ---------- CSV ----------

function csvCell(v) {
  if (v == null) return '';
  const s = typeof v === 'number' ? String(v) : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv() {
  const sel = selectedBlocks();
  const m = measureByKey[prefs.measure];
  let lines = [];
  if (prefs.view === 'compare' && compareShown.length) {
    lines.push(['word', ...sel.map((s) => s.label), 'spread', 'mean'].map(csvCell).join(';'));
    for (const r of compareShown) lines.push([r.word, ...r.vals.map((x) => x.v), r.spread, r.mean].map(csvCell).join(';'));
  } else {
    // The table as shown, or in the scatter view the chosen table, filtered and strongest first by the measure.
    const s = picked(sel, prefs.view === 'scatter' ? 'scatterBlock' : 'tableBlock');
    const lookup = lookupFor(s);
    const rows =
      prefs.view === 'table'
        ? tableShown
        : s.block.rows
            .filter((r) => keepRow(r, s, lookup))
            .sort((a, b) => strongerFirst(m)(m.get(a, s.block), m.get(b, s.block)));
    const cols = availableMeasures([s.block]);
    lines.push(['word', ...cols.map((c) => c.key)].join(';'));
    for (const r of rows) lines.push([r.word, ...cols.map((c) => c.get(r, s.block))].map(csvCell).join(';'));
  }
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kollokasjoner_${prefs.view === 'compare' ? `sammenligning_${m.key}` : `tabell_${m.key}`}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------- events ----------

$('#bundle-file').addEventListener('change', (e) => {
  addFiles([...e.target.files]);
  e.target.value = '';
});
const drop = $('#drop');
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) drop.classList.remove('over');
});
document.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const files = [...(e.dataTransfer?.files || [])];
  if (files.length) addFiles(files);
});

$('#bundles').addEventListener('change', (e) => {
  const t = e.target;
  if (!t.dataset.bundle) return;
  const b = bundles.find((x) => x.id === t.dataset.bundle);
  if (!b) return;
  if (t.checked) b.on.add(t.dataset.block);
  else b.on.delete(t.dataset.block);
  persist(b);
  render();
});
$('#bundles').addEventListener('click', (e) => {
  const id = e.target.dataset?.remove;
  if (!id) return;
  bundles = bundles.filter((b) => b.id !== id);
  removeItem(id);
  render();
});

document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => {
    prefs.view = b.dataset.view;
    render();
  })
);
$('#measure').addEventListener('change', (e) => {
  prefs.measure = e.target.value;
  sort.table = null;
  render();
});
$('#hide-punct').addEventListener('change', (e) => {
  prefs.hidePunct = e.target.checked;
  render();
});
$('#min-counts').addEventListener('change', (e) => {
  prefs.minCounts = Math.max(0, Number(e.target.value) || 0);
  render();
});
let filterTimer;
$('#word-filter').addEventListener('input', (e) => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    wordFilter = e.target.value.trim().toLowerCase();
    render();
  }, 150);
});
$('#csv').addEventListener('click', downloadCsv);

$('#list-select').addEventListener('change', (e) => {
  prefs.listId = e.target.value;
  if (!prefs.listId) prefs.onlyList = false;
  render();
});
$('#list-file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  const entries = entriesFromFile(await f.text());
  const id = `up${Date.now().toString(36)}`;
  uploadedLists.push({ id, name: f.name.replace(/\.(tsv|txt|csv)$/i, ''), entries });
  prefs.listId = id;
  render();
});
$('#eval-k').addEventListener('change', (e) => {
  prefs.evalK = Number(e.target.value);
  render();
});
$('#only-list').addEventListener('change', (e) => {
  prefs.onlyList = e.target.checked;
  render();
});

$('#view').addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'top-n') prefs.topN = Number(t.value);
  else if (t.dataset.pick) prefs[t.dataset.pick] = t.value;
  else if (t.dataset.axis) prefs[t.dataset.axis] = t.value;
  else if (t.dataset.log) prefs[t.dataset.log] = t.checked;
  else return;
  render();
});
$('#view').addEventListener('click', (e) => {
  const th = e.target.closest('th');
  if (!th) return;
  if (th.dataset.sortTable) {
    const k = th.dataset.sortTable;
    sort.table = sort.table?.key === k ? { key: k, dir: -sort.table.dir } : { key: k, dir: 1 };
    render();
  } else if (th.dataset.sortCompare) {
    const k = th.dataset.sortCompare;
    sort.compare = sort.compare.key === k ? { key: k, dir: -sort.compare.dir } : { key: k, dir: k === 'word' ? 1 : -1 };
    render();
  }
});

const tip = $('#tip');
$('#view').addEventListener('pointerover', (e) => {
  const d = e.target.dataset?.tip;
  if (!d) return;
  tip.textContent = d;
  tip.hidden = false;
});
$('#view').addEventListener('pointermove', (e) => {
  if (tip.hidden) return;
  tip.style.left = `${e.clientX + 12}px`;
  tip.style.top = `${e.clientY + 12}px`;
});
$('#view').addEventListener('pointerout', (e) => {
  if (e.target.dataset?.tip) tip.hidden = true;
});

// ---------- start ----------

bundles = (await loadAll()).map((x) => ({ id: x.id, name: x.name, bundle: x.bundle, on: new Set(x.on), order: x.order }));
render();
