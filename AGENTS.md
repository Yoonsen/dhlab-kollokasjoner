# AGENTS.md – Kollokasjonsanalyse

Dette er arbeidsnotatet for agenter (og utviklere) som jobber på appen. Les det først. Det står for bakgrunn,
beslutninger og regler som ikke går fram av koden.

## Hvorfor appen finnes

- Lars kom på ideen 2026-12-25, under arbeid med Kollokasjoner i Neo-DHLAB (repo `Yoonsen/neo-dhlab`, lokalt
  `~/Github/neo-dhlab`).
- Kollokasjonsvisningen der var blitt tung: per del av en familie, evaluering mot ordliste, mange mål, og
  «Lagre som ordliste».
- Lars ønsket en egen app der man «kan slippe unna alt som har med korpus å gjøre og bare ta med rådataen».
- **Arbeidsdelingen:**
  - Neo-DHLAB er der man finner og avgrenser: korpuskart, peptider, søk.
  - Denne appen er der man sitter lenge med ett resultat.
- Grensen mellom dem er datapakken.

Appen ligger på https://yoonsen.github.io/dhlab-kollokasjoner/ (GitHub Pages fra `main`, rot). Den bygger på
`Yoonsen/dhlab-starter`, og MIT-lisensen er arvet derfra.

## Datapakken (grensesnittet mot Neo-DHLAB)

- «Datapakke ⬇» i Kollokasjoner i Neo-DHLAB skriver `*.colloc.json`. Det kom inn i commit `b3c1b8d`.
- Kilden til formatet ligger i Neo-DHLAB:
  - `src/collocationBundle.ts` har typene, `makeBundle` og `readBundle`.
  - `docs/COLLOCATION_BUNDLE.md` beskriver alle felt, med eksempler for R og Python.
- Formatet heter `neo-dhlab.collocations` og har `version: 1`.
- Innenfor en versjon kan felt legges til, men aldri gis nytt navn eller fjernes. En leser skal tåle ukjente
  felt.
- Endringer i formatet gjøres i Neo-DHLAB først, så her. `bundle.js` speiler `readBundle`.
- **Innhold:**
  - `query`, `settings`, `reference` og `kind` (`whole` eller `parts`), og eventuelt `family`.
  - `blocks`: én per tabell. Det er hele søket, foran og etter (delt visning) eller hver del av en familie.
    Hver blokk har `corpus` (label, `corpusToken`, size, doctype), `stats` (hits, books, mu0, var0,
    distanceMinCount …) og `rows`.
  - Eventuelt `wordLists`: lista man holdt kollokatene opp mot.
- Pakken har ingen tekst fra samlingen. Kollokatlister er likevel data fra samlingen, så eksempelpakker
  committes ikke (se Test).

## Målene (viktig å forstå før man endrer noe)

Radene kommer fra `POST /collocations_dist` i korpusmotoren `ft_bok`, pluss mål Neo-DHLAB har regnet ut.
Definisjonene står i `measures.js`.

- **`counts`:** forekomster i vinduet over utvalget, høyst `sampleSize` treff og `perBook` per bok.
  - Per 1000 treff (`counts / stats.hits · 1000`) regnes her. Det er sammenlignbart mellom tabeller med ulikt
    antall treff.
- **`dist`, `sd`, `z`:** avstand, spredning og nærhets-z (hvor mye nærmere enn tilfeldig).
  - Serveren gir `null` når `counts < distanceMinCount` (5). Det er gjort med vilje, av hensyn til tekstvern.
  - `null` sorteres alltid nederst.
  - For avstand og spredning er lavere sterkere (`low: true`).
- **`g`:** log-likelihood G = n·ln(n/e) − n + e. Den regnes ut i Neo-DHLAB mot hele samlingen, og bare for
  overrepresenterte ord (n > e).
  - Serverens Quasthoff `ps` brukes ikke: den blir negativ for overrepresenterte ord under e ≈ 2,7 ganger
    forventet.
  - `ratio`, `pmi` og `tfidf` er også mot hele samlingen. De finnes bare når «fold» (store og små bokstaver
    slått sammen) var på.
- **Lokale mål** (`settings.local`, når utvalget er på høyst 10 000 treff): dokumentene i utvalget er selv
  referansen.
  - Det gjelder `localG`, `localRatio`, `phi` (spredning over dokumenter, ≥ 1) og `localScore = localG / phi`.
  - De lokale målene og målene mot samlingen svarer på ulike spørsmål, så begge vises.
- **G, antall og tf-idf vokser med antall treff.** For å sammenligne tabeller er per 1000 treff, z og lokal
  G/φ bedre. Appen sier fra om dette i Sammenlign.

## Beslutninger (Lars)

- **Fravær er ikke null.**
  - Et ord som ikke er blant kollokatene i en tabell, vises som «·» og regnes som 0 (1 for ratio, ukjent for
    avstand, spredning og PMI).
  - Et ord som står der, men er for sjeldent for målet, vises som «–» og holdes utenfor spenn og snitt.
  - Tabeller uten treff holdes også utenfor.
  - Dette er de samme reglene som «Per del» i Neo-DHLAB.
- **Mot ordliste** følger Neo-DHLABs regler (`wordListEval.ts`, portet til `wordlist.js`):
  - En post er funnet når en av enkeltordformene er kollokat. Plassen er den beste av formene.
  - Fraser og søkeuttrykk telles ikke.
  - Med fold skilles det ikke mellom store og små bokstaver.
  - Ut kommer presisjon@k, dekning@k og median plass. For vektede lister kommer også vektandelen i topp k og
    Spearmans ρ mellom vekt og mål (n ≥ 3).
- **Ordlister** har formen `{ name, entries: [{ label, forms?, weight?, expr? }] }`, som i Neo-DHLAB.
  - Opplasting tar Neo-DHLABs TSV (kolonnene label, forms med `|`, weight, expression) eller tekstformatet
    (`ord: form, form`, `ord ; vekt`, `navn = uttrykk`, `#` for kommentarer).
- **Grafikk:**
  - Én akse per figur.
  - Navn står bare ved de sterkeste punktene og ordene på lista, ikke ved alle.
  - Skyggen er kvadratroten av verdien, blandet fra `--surface` mot `--heat`, så den virker i mørk modus.
- **Prefs** lagres i `localStorage` (`dhlab-kollokasjoner-prefs`). Pakkene lagres i IndexedDB (database
  `dhlab-kollokasjoner`, store `bundles`).

## Regler

1. **Ingen byggesteg.** Vanlige HTML-, CSS- og JS-filer som ES-moduler. Ingen npm, bundler eller rammeverk med
   mindre Lars ber om det.
2. **Rådata inn, ingen korpus.** Alt regnes ut fra radene i pakkene.
   - Kall til korpusmotoren (`api.js`, fra dhlab-starter) er bare aktuelt for ting pakken ikke kan gi, og da
     med `corpusToken` fra blokken.
   - API-et er `https://api.nb.no/dhlab/imag/ft_bok`. Det er offentlig og har CORS åpent.
3. **Ingen tekst fra samlingen** i repoet eller i commits, heller ikke eksempelpakker. Testpakker legges i
   `.test/`, som er ignorert av git.
4. **Språk:** grensesnittet på norsk bokmål, kode og identifikatorer på engelsk.
   - Unngå ordet «avansert». Bruk «flere valg» eller «utvidet».
   - «Ordsekk», ikke «ordpose».
5. Spør Lars før push. Commit-meldinger skrives på engelsk.

## Test

```bash
node tools/make_test_bundles.mjs   # lager .test/parts.colloc.json, fred.colloc.json, bad.colloc.json fra API-et
python3 -m http.server 8000        # åpne http://localhost:8000 og slipp filene fra .test/ på siden
```

Ekte pakker lager du i Neo-DHLAB med «Datapakke ⬇» i Kollokasjoner. Rydd IndexedDB og `localStorage` for
test-originen etterpå.

## Neste steg (ikke startet)

- **Dyp lenke fra Neo-DHLAB.** «Åpne i analyse» kan sende pakken hit uten nedlasting, for eksempel med
  `postMessage` til et nytt vindu. Filer skal ikke ligge i URL-en.
- **Nettverk:** ord som deler kollokater, på tvers av tabeller, og klynger av dem.
- **Kollokater av kollokater** (rekursive kollokasjoner). Dette trenger serveren:
  `/collocations_dist` med `corpusToken` fra pakken.
- Vektede skårer og lister mot familier, som står som «ikke ennå» i Neo-DHLAB.
- «Lagre som ordliste» herfra (TSV i Neo-DHLABs format), så lista kan leses inn igjen der.
