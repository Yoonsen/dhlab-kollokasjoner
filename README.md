# Kollokasjonsanalyse

En egen app for å arbeide videre med kollokasjoner fra [Neo-DHLAB](https://yoonsen.github.io/neo-dhlab/).
Den har ikke noe korpusmaskineri. Den leser datapakker (`*.colloc.json`) som du laster ned med
«Datapakke ⬇» i Kollokasjoner, og regner alt i nettleseren.

## Hva den gjør

- **Datapakker:** les inn én eller flere pakker. Kryss av for tabellene du vil se på: hele søket, foran og
  etter, eller hver del i en familie. Pakkene blir liggende i nettleseren (IndexedDB) til du fjerner dem.
- **Tabell:** alle kollokatene i én tabell, med alle målene pakken har. Du kan sortere på hvilken kolonne
  du vil.
- **Sammenlign:** to eller flere tabeller side om side. Radene er de N sterkeste ordene i hver tabell etter
  målet du velger. Cellene er skyggelagt, og hver rad har et lite forløp, spenn og snitt.
  - «·» betyr at ordet ikke er blant kollokatene. Det regnes som 0, eller 1 for ratio.
  - «–» betyr at ordet står i tabellen, men er for sjeldent for målet. z krever for eksempel minst 5
    forekomster.
- **Punktkart:** to mål mot hverandre for én tabell, for eksempel antall (log) mot nærhets-z.
- **Mot ordliste:** hold kollokatene opp mot en ordliste, enten den som fulgte med pakken eller en du laster
  opp (Neo-DHLABs TSV eller tekstformatet).
  - For hver tabell får du hvor mange av postene som er funnet, hvor mange i topp k, presisjon, dekning og
    median plass.
  - For vektede lister får du også hvor mye av vekten som står i topp k, og ρ mellom vekt og mål.
  - Ordene på lista merkes med ❝.
- **CSV ⬇:** det du ser, som semikolonseparert fil for Excel, R eller Python.

Målene: antall, per 1000 treff, avstand, spredning, nærhets-z, G, ratio, PMI, tf-idf, lokal G/φ, lokal ratio og
dokumenter. Hvilke som finnes, avhenger av innstillingene i Neo-DHLAB. G, ratio, PMI og tf-idf er for eksempel
med når «store/små slått sammen» var på.

## Kjøre lokalt

```bash
python3 -m http.server 8000
```

Åpne http://localhost:8000. Fra `file://` virker ikke ES-modulene.

## Filer

| Fil | Innhold |
| :--- | :--- |
| `index.html`, `style.css` | Siden |
| `app.js` | Visningene og hendelsene |
| `bundle.js` | Leser og sjekker datapakker (format `neo-dhlab.collocations`, versjon 1) |
| `measures.js` | Målene og hvordan de leses og sorteres |
| `wordlist.js` | Ordlister og evaluering mot dem (samme regler som i Neo-DHLAB) |
| `store.js` | Lagring av pakkene i nettleseren |
| `api.js` | Fra dhlab-starter, for kall til korpusmotoren senere (for eksempel kollokater av kollokater) |

Formatet er beskrevet i Neo-DHLABs
[docs/COLLOCATION_BUNDLE.md](https://github.com/Yoonsen/neo-dhlab/blob/main/docs/COLLOCATION_BUNDLE.md).
Pakkene inneholder ord, tall og mål, ingen tekst fra samlingen.

Bygd på [dhlab-starter](https://github.com/Yoonsen/dhlab-starter). MIT-lisens.
