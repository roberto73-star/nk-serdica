# NK Serdica
Uradna spletna stran Nogometnega kluba Serdica.

## Baza igralcev in status

- Baza igralcev je v datoteki `data/roster.json` in se ureja v Pages CMS v rubriki **Baza igralcev**.
- Igralca, ki ni več del aktivne ekipe, označi kot neaktivnega. Zapisa ne briši.
- Neaktivni igralec se odstrani iz seznama članov in iz izbir pri vnosu novih tekem, strelcev ter kartonov.
- Že shranjeni zapisniki, zadetki, kartoni in statistika ostanejo ohranjeni.
- Po shranjevanju spremembe baze GitHub Actions samodejno posodobi sezname v Pages CMS. Pred naslednjim vnosom tekme osveži CMS, da se prikažejo posodobljene izbire.

## Tekme po sezonah

- Tekme urejamo v Pages CMS v zbirki **Tekme po sezonah**.
- Vsaka sezona ima svojo datoteko v mapi `data/matches/`, na primer `2026-27.json` ali `2027-28.json`.
- V datoteki posamezne sezone je polje **Sezona** in seznam **Tekme**. Nove tekme dodajaj v ustrezno sezono; starih ne prepisuj ali prestavljaj.
- Za novo sezono v zbirki **Tekme po sezonah** izberi **Nov vnos**, vpiši sezono (npr. `2027/28`) in v njej dodajaj tekme.
- Manifest `data/match-seasons.json` se samodejno sestavi iz datotek v mapi `data/matches/`. Spletna stran zato samodejno naloži vse sezone.
- Zadetki, kartoni, nastopi, vratar in kapetan se še naprej izračunavajo/prikazujejo iz zapisnikov posamezne tekme. Podatki iz prejšnjih sezon ostanejo vključeni v statistiko.

Samodejno sinhronizacijo igralcev in sezone izvaja `scripts/sync_active_players.py`, prek GitHub Actions ob spremembi `data/roster.json` ali sezonske datoteke.
