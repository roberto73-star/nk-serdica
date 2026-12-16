# Spletna stran NK Serdica – začetna različica

Vsebina paketa:
- `index.html`, `style.css`, `script.js` – odzivna spletna stran
- `assets/` – priložena grb in skupinska fotografija
- `data/settings.json` – podatki o klubu, tekmi in kontaktu
- `data/news.json` – novice
- `.pages.yml` – konfiguracija za urejanje vsebin v Pages CMS

## Lokalni predogled
Odprite `index.html` v brskalniku. Za zanesljiv prikaz vsebin iz JSON datotek zaženite lokalni statični strežnik (npr. VS Code Live Server) ali objavite stran na gostovanju.

## Urejanje vsebin
Po objavi kode v GitHub repozitorij:
1. Prijavite se v https://app.pagescms.org/ z GitHub računom.
2. Povežite repozitorij.
3. Pages CMS prebere `.pages.yml`.
4. V razdelku »Nastavitve strani« urejate podatke kluba, naslednjo tekmo in rezultat.
5. V razdelku »Novice« urejate, dodajate in odstranjujete novice.
6. V Pages CMS povabite drugega urednika. Za objavo sprememb bo spletna stran povezana z avtomatskim objavljanjem iz repozitorija.

## Pomembno
- To je začetna oblikovna in tehnična različica, ne še objavljena spletna stran.
- Domena `nk-serdica.si` še ni registrirana ali povezana.
- Uradni razpored, rezultati, lestvica, igralci, sponzorji in Facebook povezava še niso vneseni, ker podatki niso bili posredovani.
- Pred javno objavo je treba potrditi besedila, sezono, klubske kontakte in dovoljenja za objavo fotografij.

## Članska ekipa
V Pages CMS je dodan razdelek »Članska ekipa«. Za vsakega igralca lahko vnesete ime, priimek, številko dresa, igralno mesto in fotografijo. Kartice se samodejno prikažejo na spletni strani.

## Rezultati tekem in lestvica
V Pages CMS sta pripravljena ločena razdelka »Rezultati tekem« in »Lestvica«. V prvem dodajate oziroma urejate tekme, v drugem pa ročno posodabljate vrstni red in statistiko ekip. Lestvica se trenutno ne preračuna samodejno iz rezultatov. Podrobna navodila so v datoteki `UREJANJE-REZULTATOV-IN-LESTVICE.txt`.

NOVOST – SAMODEJNA LESTVICA
Lestvica se samodejno izračuna iz rezultatov v data/matches.json. Za popolno
lestvico je treba v CMS vnesti rezultate vseh tekem lige. Podrobna navodila so
v datoteki AVTOMATSKA-LESTVICA.txt.
