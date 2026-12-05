# CLAUDE.md: Lichtfestival wandelroutes

Context voor Claude Code. Dit project begon in een claude.ai-chat op 4 december 2026 en is daarvandaan overgezet.

## Wat dit is
Een gratis, statische website met een interactieve kaart van **Amsterdam Light Festival, editie 15** (26 nov 2026 – 17 jan 2027, elke avond 16:30–23:00, op 31 dec tot 21:00). Aanleiding: de officiële route-app kost € 7,99. Eigenaar: Daniel (Nederlandstalig, ervaren front-end developer). Antwoord in het Nederlands.

## Structuur
Statische site (GitHub Pages), vanilla JS als ES-modules, Leaflet 1.9.4 en de lettertypen (Syne, Inter) staan lokaal in `vendor/` en `fonts/`: bij het laden gaan er geen verzoeken naar Google of een CDN. Ontwerp: `design/DESIGN.md`, routering: `design/ROUTING.md`.
- `index.html`: opmaak; drie panelen (Ontdek, Wandel, Logboek), één gedeelde kaart, onderbalk.
- `css/app.css`: alle CSS, tokens bovenaan (`:root`).
- `js/data.js`: `SRC`, `ART` (19 kunstwerken), `POI` (CS + metro's), `INFO`, `ORPHANS`, routes `R` (`from`/`to` = POI-id, `via` = kunstwerken in festivalvolgorde). Klassiek script, ook `require`-baar voor Node.
- `js/geodata.js`: GEGENEREERD door `node tools/precompute.mjs` (kijkplekken, wandelmatrix, vaste routes heen/terug). Opnieuw draaien als posities of routes in data.js veranderen.
- `js/app.js`: UI en samenhang. `js/routing.js` (provider-adapter, Valhalla/FOSSGIS), `js/route-optimizer.js`, `js/navigation.js`, `js/geolocation.js`, `js/walk-state.js`, `js/storage.js`, `js/map.js`, `js/ui.js`.
- Opslag: logboek in `localStorage` `alf15-state` (formaat ongewijzigd), wandeling in `alf15-walk`, voorkeuren in `alf15-prefs`. Geen GPS-geschiedenis.
- `tools/`: `precompute.mjs`, `integratietest.mjs` (4 echte aanvragen, met de hand draaien), `screenshots.mjs` en `screenshots-flows.mjs` (naar `design/screenshots/`).
- `.github/workflows/pages.yml`: publiceert naar GitHub Pages bij een push naar `main`. `test.yml`: tests bij push naar develop en bij PR's.

## Branches
- `develop`: ontwikkelbranch. Hier wordt gewerkt (direct of via feature-branches die hierin samengevoegd worden).
- `main`: productie. Alles wat hier binnenkomt, gaat live op https://danielvdstam.github.io/adamlichtfestival/.
- Naar productie gaat via een pull request `develop` → `main` (`gh pr create --base main --head develop`). `main` is beschermd: niet direct pushen, geen force-push.

Opslag: alles in `localStorage` (`alf15-state`). Foto's zijn verkleinde data-URL's van maximaal 420 px.

## Herkomst van de gegevens
- Posities en titels van alle 19 werken: gratis routekaart van Mokum Tour (https://mokumtour.nl/amsterdam-light-festival-route).
- Kunstenaars: officiële pagina "Meet the artists of Edition 15". De beschrijvingen komen uit AMS.Oost, NH Nieuws, Holland Times, Gemeente Amsterdam (Schaduwlevens op het stadhuis), NEMO (Liquid Reveries van Nicky Assmann) en I amsterdam (Het Ei van Touki Delphine).
- Nog zonder kunstenaar: *(un)bound*, *Fluid Boundaries* en *WirWarWeb*. Kunstenaars die nog aan geen werk gekoppeld zijn: Ho Kun-Han & Po-Ching Chou, KITE / Sajoscha Talirz, Mario Carrillo, Tessa Verbei en Rafael Lozano-Hemmer.
- *Tightrope Walkers of the Present* is **afgeleid** aan Ángeles Nieto gekoppeld (beschrijving en plek komen overeen). Dat staat zo in de tekst.
- Geen officiële festivalfoto's gebruiken: die zijn auteursrechtelijk beschermd. Gebruikers voegen zelf foto's toe, en per werk staat er een link naar Google Afbeeldingen.

## Stand en openstaande taken
- **Fase 1 (wandelgids)** live sinds 5 dec. 2026: Ontdek/Wandel/Logboek, echte looproutes, persoonlijke route, GPS-navigatie. Elke volgende merge naar main alleen met toestemming van Daniel.
- Uit de design-director-audit (5 dec.): DD-101, DD-102 en DD-103 opgelost op develop (5 dec.). Nog open, P2/P3: DD-104 knop "Probeer opnieuw", DD-105 rustigere kaart 's avonds, DD-106 afslagen voorlezen (experiment), DD-107 link om de kaart over te slaan.
- Op develop (5 dec., nog niet op main): nieuw Ontdek. *Vanaf* (jouw locatie pas na een tik, onthouden alleen als je dat aanvinkt), vaste routes zonder instellingen vanaf jouw plek (`js/fixed-routes.js`), *Zelf kiezen* met grens op tijd of afstand, privacyverklaring, lettertypen en Leaflet lokaal. Zie design/DESIGN.md, "Ontdek: vast of zelf kiezen". `npm run serve` gebruikt `tools/serve.mjs` (geen cache, nodig voor testen via adb).
- Openstaand na fase 1: praktijktest in Amsterdam (zie design/ROUTING.md), app melden in de Valhalla GitHub Discussions (eigenaar), foto's naar IndexedDB, PWA/offline (buiten fase 1).
- Optioneel: kunstenaar zoeken voor de drie werken zonder kunstenaar.

## Werkwijze
- Werk op `develop`, nooit direct op `main`.
- **Na elke wijziging: `npm test`.** Dat draait `tests/ux.spec.js` op 14 toestellen (zie `playwright.config.js`): de twee schermen van Daniels Motorola razr 60 Ultra (binnen 373×794, buiten 480×354, gemeten), iPhone SE/15/15 Pro Max, Galaxy S24 en A-serie, Pixel 7, iPad Mini, laptop en desktop. Het checkt: geen JS-fouten, geen horizontaal scrollen en geen verborgen uitzoomen (innerWidth > schermbreedte), tikdoelen ≥ 40 px, het kunstwerkpaneel past en de ✕ is echt aan te tikken. `npm run test:razr` draait alleen de Razr.
- **De razr 60 Ultra moet altijd werken**, op beide schermen. Het buitenscherm (480×354 CSS-px) is het laagste scherm in de lijst: test daar eerst.
- **Testen op de echte telefoon** (via USB, adb): `adb reverse tcp:8080 tcp:8080`, Chrome starten met `adb shell am start [--display 1] -a android.intent.action.VIEW -d http://localhost:8080/ com.android.chrome` (`--display 1` = buitenscherm), en dan via CDP: `adb forward tcp:9222 localabstract:chrome_devtools_remote_$(adb shell pidof com.android.chrome)` en Playwright `chromium.connectOverCDP("http://localhost:9222")`. Raak alleen het eigen tabblad aan.
- **UX meekijken:** bij elke zichtbare wijziging de schermafbeeldingen in `test-results/` bekijken (minstens beide Razr-schermen en de desktop) en de `ux-designer`-skill gebruiken om ze te beoordelen voordat er gecommit wordt.
- WebKit (iPhone/Safari) draait lokaal pas na `sudo npx playwright install-deps webkit`, daarna `WEBKIT=1 npm test`. Tot dan draaien de iPhone-maten lokaal in Chromium. Op GitHub (`.github/workflows/test.yml`) draait WebKit wel echt, bij elke push naar `develop` en bij elke pull request.
- Wandelstromen staan in `tests/wandel.spec.mjs` (gesimuleerde GPS + nep-Valhalla uit `tests/helpers.mjs`), logica in `tests/logica.spec.mjs`. Tests doen nooit echte aanvragen naar Valhalla of de OSM-tegelserver.
- Nooit Google Maps of een andere externe navigatieapp toevoegen; geen betaalde API's of sleutels in de frontend.
- Wijzigingen in kleine commits met Nederlandstalige berichten.
