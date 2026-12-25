# AGENTS.md – Kollokasjonsanalyse

En egen app for kollokasjonsanalyse. Den leser datapakker fra Neo-DHLAB (`neo-dhlab.collocations`, se
`docs/COLLOCATION_BUNDLE.md` i Neo-DHLAB) og har ikke noe korpusmaskineri. Bygd på dhlab-starter.

## Regler

1. **Ingen byggesteg.** Vanlige HTML-, CSS- og JS-filer som ES-moduler. Ingen npm, bundler eller rammeverk med
   mindre Lars ber om det.
2. **Rådata inn, ingen korpus.** Alt regnes ut fra radene i pakkene. Kall til korpusmotoren (`api.js`) er bare
   aktuelt for ting pakken ikke kan gi, for eksempel kollokater av kollokater, og da med korpustokenet fra
   pakken.
3. **Formatet er versjonert.** `readBundle` godtar versjoner opp til `BUNDLE_VERSION` og avviser nyere med en
   melding. Felt kan legges til innenfor en versjon, men aldri gis nytt navn eller fjernes. Endres formatet,
   skal det skje i Neo-DHLAB (`src/collocationBundle.ts` og docs) først.
4. **Fravær er ikke null.** Et ord som ikke er blant kollokatene i en tabell, vises som «·» og regnes som 0
   (1 for ratio). Et ord som står der, men er for sjeldent for målet, vises som «–» og holdes utenfor spenn og
   snitt. Tabeller uten treff holdes også utenfor.
5. **Ingen tekst fra samlingen** i repoet eller i commits, heller ikke eksempelpakker. Testpakker legges i
   `.test/`, som er ignorert av git.
6. Grensesnittet på norsk bokmål, kode og identifikatorer på engelsk. Unngå ordet «avansert».

## Test

```bash
python3 -m http.server 8000
```

Lag pakker i Neo-DHLAB («Datapakke ⬇» i Kollokasjoner), eller hent rader direkte fra `/collocations_dist` og
pakk dem i formatet.
