// Word lists in Neo-DHLAB's form ({ name, entries: [{ label, forms?, weight?, expr? }] }), read from a
// bundle or from a file (Neo-DHLAB's TSV download or the text format), and collocates evaluated against them.
// Ported from Neo-DHLAB's wordListEval.ts: an entry is found when one of its single-word forms is a
// collocate, its rank is the best rank among its forms; phrases and search expressions are left out.

/** One entry per line: `ord`, `ord: form, form`, `ord ; 12.4` or a tab before the weight, `navn = uttrykk`, `#` comments. */
export function parseEntries(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let weight;
    const w = line.match(/^(.*?)(?:\t+|\s*;\s*)(-?\d+(?:[.,]\d+)?(?:e-?\d+)?)\s*$/i);
    if (w) {
      weight = Number(w[2].replace(',', '.'));
      line = w[1].trim();
    }
    const eq = line.match(/^(.*?)\s*=\s*(.+)$/);
    if (eq) {
      const expr = eq[2].trim();
      out.push({ label: eq[1].trim() || expr, expr, ...(weight != null ? { weight } : {}) });
      continue;
    }
    const colon = line.match(/^([^:]+):\s*(.*)$/);
    if (colon) {
      const forms = colon[2].split(',').map((s) => s.trim()).filter(Boolean);
      out.push({ label: colon[1].trim(), ...(forms.length ? { forms } : {}), ...(weight != null ? { weight } : {}) });
      continue;
    }
    out.push({ label: line, ...(weight != null ? { weight } : {}) });
  }
  return out;
}

/** A TSV with label / forms / weight / expression columns (Neo-DHLAB's download), else the text format. */
export function entriesFromFile(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const sep = lines[0]?.includes('\t') ? '\t' : null;
  const head = sep ? lines[0].split(sep).map((h) => h.trim().toLowerCase()) : [];
  if (sep && head.includes('label')) {
    const col = (name) => head.indexOf(name);
    return lines.slice(1).flatMap((l) => {
      const c = l.split(sep);
      const label = (c[col('label')] ?? '').trim();
      if (!label) return [];
      const forms = col('forms') >= 0 ? (c[col('forms')] ?? '').split('|').map((s) => s.trim()).filter(Boolean) : [];
      const ws = col('weight') >= 0 ? (c[col('weight')] ?? '').trim() : '';
      const w = Number(ws.replace(',', '.'));
      const expr = col('expression') >= 0 ? (c[col('expression')] ?? '').trim() : '';
      return [{ label, ...(forms.length ? { forms } : {}), ...(ws && Number.isFinite(w) ? { weight: w } : {}), ...(expr ? { expr } : {}) }];
    });
  }
  return parseEntries(text);
}

const entryForms = (e) => (e.forms && e.forms.length ? e.forms : [e.label]);

export function listLookup(list, fold) {
  const byWord = new Map();
  const labels = [];
  const weights = [];
  for (const e of list.entries) {
    if (e.expr) continue;
    const forms = entryForms(e).map((f) => f.trim()).filter((f) => f && !/\s/.test(f));
    if (forms.length === 0) continue;
    const i = labels.length;
    labels.push(e.label);
    weights.push(e.weight ?? null);
    for (const f of forms) {
      const k = fold ? f.toLowerCase() : f;
      if (!byWord.has(k)) byWord.set(k, i);
    }
  }
  return { byWord, labels, weights, fold };
}

export const onList = (lookup, word) => Boolean(lookup && lookup.byWord.has(lookup.fold ? word.toLowerCase() : word));

function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(values.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const r = (i + j) / 2 + 1;
    for (let m = i; m <= j; m++) out[order[m][1]] = r;
    i = j + 1;
  }
  return out;
}

function spearman(a, b) {
  if (a.length < 3) return null;
  const ra = ranks(a);
  const rb = ranks(b);
  const mean = (ra.length + 1) / 2;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - mean) * (rb[i] - mean);
    da += (ra[i] - mean) ** 2;
    db += (rb[i] - mean) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : null;
}

/**
 * `words` are the collocates strongest first; `measure(i)` is the value of the i-th word (or null).
 * Returns found/entries, in top k, precision@k, recall@k, median rank, and for a weighted list the share
 * of the weight in top k and Spearman's ρ between weight and measure over the found entries (n ≥ 3).
 */
export function evaluateList(lookup, words, k, measure) {
  const best = new Map();
  let topOnList = 0;
  words.forEach((w, i) => {
    const e = lookup.byWord.get(lookup.fold ? w.toLowerCase() : w);
    if (e === undefined) return;
    if (i < k) topOnList++;
    if (!best.has(e)) best.set(e, i);
  });
  const entries = lookup.labels.length;
  const rankList = [...best.values()].sort((a, b) => a - b);
  const inTop = rankList.filter((r) => r < k).length;
  const shown = Math.min(k, words.length);
  const weighted = lookup.weights.some((w) => w != null);
  let weightCoverage = null;
  let rho = null;
  let rhoN = 0;
  if (weighted) {
    const total = lookup.weights.reduce((a, w) => a + Math.abs(w ?? 0), 0);
    let top = 0;
    const ws = [];
    const ms = [];
    for (const [e, r] of best) {
      const w = lookup.weights[e];
      if (w == null) continue;
      if (r < k) top += Math.abs(w);
      const m = measure(r);
      if (m != null && Number.isFinite(m)) {
        ws.push(w);
        ms.push(m);
      }
    }
    weightCoverage = total > 0 ? top / total : null;
    rho = spearman(ws, ms);
    rhoN = ws.length;
  }
  return {
    entries,
    found: best.size,
    inTop,
    k,
    precision: shown > 0 ? topOnList / shown : 0,
    recall: entries > 0 ? inTop / entries : 0,
    medianRank: rankList.length ? rankList[Math.floor((rankList.length - 1) / 2)] + 1 : null,
    weightCoverage,
    spearman: rho,
    spearmanN: rhoN,
    missing: lookup.labels.filter((_, i) => !best.has(i)),
  };
}
