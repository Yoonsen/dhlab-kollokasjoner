// The measures a collocation row can be read by. `get` returns a number or null (not computed for this row).
// `low` marks measures where a smaller value is the stronger collocate (distance, spread).

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const MEASURES = [
  { key: 'counts', label: 'Antall', title: 'Antall forekomster i vinduet over utvalget', get: (r) => n(r.counts), digits: 0 },
  {
    key: 'share',
    label: 'Per 1000 treff',
    title: 'Antall per 1000 treff på søket: sammenlignbart mellom tabeller med ulikt antall treff',
    get: (r, b) => (b.stats?.hits ? (r.counts / b.stats.hits) * 1000 : null),
    digits: 1,
  },
  { key: 'dist', label: 'Avstand', title: 'Gjennomsnittlig avstand til søkeordet (lavere er nærmere)', get: (r) => n(r.dist), digits: 2, low: true },
  { key: 'sd', label: 'Spredning', title: 'Standardavvik for avstanden', get: (r) => n(r.sd), digits: 2, low: true },
  { key: 'z', label: 'Nærhets-z', title: 'Hvor mye nærmere enn tilfeldig ordet står (krever minst 5 forekomster)', get: (r) => n(r.z), digits: 2 },
  { key: 'g', label: 'G', title: 'Log-likelihood G mot referansen, bare for overrepresenterte ord', get: (r) => n(r.g), digits: 1 },
  { key: 'ratio', label: 'Ratio', title: 'Observert delt på forventet mot referansen', get: (r) => n(r.ratio), digits: 2 },
  { key: 'pmi', label: 'PMI', title: 'Punktvis gjensidig informasjon mot referansen', get: (r) => n(r.pmi), digits: 2 },
  { key: 'tfidf', label: 'tf-idf', title: 'Antall · ln(dokumenter i samlingen / dokumenter med ordet)', get: (r) => n(r.tfidf), digits: 1 },
  { key: 'localScore', label: 'Lokal G/φ', title: 'Lokal G delt på spredningen over dokumentene: dokumentene i utvalget er referansen', get: (r) => n(r.localScore), digits: 1 },
  { key: 'localRatio', label: 'Lokal ratio', title: 'Observert delt på forventet, med dokumentene i utvalget som referanse', get: (r) => n(r.localRatio), digits: 2 },
  { key: 'books', label: 'Dokumenter', title: 'Dokumenter i utvalget der ordet står i et vindu', get: (r) => n(r.books), digits: 0 },
];

export const measureByKey = Object.fromEntries(MEASURES.map((m) => [m.key, m]));

/** The measures with at least one value in the given blocks. */
export function availableMeasures(blocks) {
  return MEASURES.filter((m) => blocks.some((b) => b.rows.some((r) => m.get(r, b) != null)));
}

/** Value a word gets in a block where it is absent: 0 for counting measures, 1 for ratios, else unknown. */
export function absentValue(m) {
  if (m.key === 'ratio' || m.key === 'localRatio') return 1;
  if (m.key === 'dist' || m.key === 'sd' || m.key === 'pmi') return null;
  return 0;
}

export function fmt(v, m) {
  if (v == null) return '–';
  const d = m?.digits ?? 2;
  return v.toLocaleString('nb', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Compares two values so the stronger collocate comes first; nulls last. */
export function strongerFirst(m) {
  return (a, b) => {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    return m.low ? a - b : b - a;
  };
}
