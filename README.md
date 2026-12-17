# NK Serdica
Uradna spletna stran Nogometnega kluba Serdica.

## Baza igralcev in status

- Baza igralcev je v datoteki `data/roster.json` in se ureja v Pages CMS v rubriki **Baza igralcev**.
- Igralca, ki ni več del aktivne ekipe, označi kot neaktivnega. Zapisa ne briši.
- Neaktivni igralec se odstrani iz seznama članov in iz izbir pri vnosu novih tekem, strelcev ter kartonov.
- Že shranjeni zapisniki, zadetki, kartoni in statistika ostanejo ohranjeni.
- Po shranjevanju spremembe baze GitHub Actions samodejno posodobi sezname v obrazcu tekem. Ko se opravilo zaključi, osveži Pages CMS, preden vneseš naslednjo tekmo.
- Če dodaš novega igralca, ga dodaj v Bazo igralcev in ga pusti označenega kot aktivnega.

Samodejno sinhronizacijo izvaja `scripts/sync_active_players.py`, sproži pa jo sprememba datoteke `data/roster.json`.
