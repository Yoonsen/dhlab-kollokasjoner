// Reads collocation bundles (format «neo-dhlab.collocations») as written by «Datapakke ⬇» in Neo-DHLAB.
// The format is described in Neo-DHLAB's docs/COLLOCATION_BUNDLE.md. Fields may be added within a version,
// never renamed or removed, so unknown fields are kept and ignored.

export const BUNDLE_FORMAT = 'neo-dhlab.collocations';
export const BUNDLE_VERSION = 1;

/** Returns { bundle } or { error } (a Norwegian message for the user). */
export function readBundle(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return { error: 'ikke gyldig JSON' };
  }
  if (!v || v.format !== BUNDLE_FORMAT) return { error: 'ikke en datapakke fra Kollokasjoner i Neo-DHLAB' };
  if (typeof v.version !== 'number') return { error: 'mangler versjon' };
  if (v.version > BUNDLE_VERSION) {
    return { error: `versjon ${v.version} er nyere enn appen kjenner (${BUNDLE_VERSION}); last inn appen på nytt` };
  }
  if (!Array.isArray(v.blocks) || v.blocks.length === 0) return { error: 'ingen tabeller i pakken' };
  return { bundle: v };
}

/** Punctuation and other tokens without letters or digits. */
export const isPunct = (word) => !/[\p{L}\p{N}]/u.test(word);
