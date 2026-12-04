# CLAUDE.md: Lichtfestival wandelroutes

Context voor Claude Code. Dit project begon in een claude.ai-chat op 4 december 2026 en is daarvandaan overgezet.

## Wat dit is
Een gratis, statische website met een interactieve kaart van **Amsterdam Light Festival, editie 15** (26 nov 2026 – 17 jan 2027, elke avond 16:30–23:00, op 31 dec tot 21:00). Aanleiding: de officiële route-app kost € 7,99. Eigenaar: Daniel (Nederlandstalig, ervaren front-end developer). Antwoord in het Nederlands.

## Structuur
- `index.html`: opmaak en alle CSS, per sectie gegroepeerd. Donker nachtpalet, lettertypes Syne + Inter.
- `js/data.js`: `SRC` (bronnen), `ART` (19 kunstwerken: id, titel, kunstenaar, plek, `p` = [lat, lon], beschrijving, bronnen), `ORPHANS` en de routes `R` (A: Alle 19, B: Amstel & Plantage, C: Kort: oude stad, D: Oost & NEMO). Een route is een reeks kunstwerk-id's en tussenpunten.
- `js/app.js`: kaart, routes, logboek (gezien, sterren, notities), eigen foto's per kunstwerk, eigen kunstwerken toevoegen en op de kaart zetten, voorlezen via `speechSynthesis`.
- `.github/workflows/pages.yml`: publiceert naar GitHub Pages bij een push naar `main`.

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

## Openstaande taken (in deze volgorde)
1. **Echte kaart.** Vervang de zelfgetekende SVG-kaart in `js/app.js` door Leaflet 1.9.4 (cdnjs) met CARTO `dark_all`-tegels en OSM/CARTO-attributie. *(Gedaan; CARTO bleek in dec. 2026 een API-sleutel te vragen, dus nu standaard OSM-tegels die met een CSS-filter `.nacht` donker gemaakt worden.)* Plan:
   - layerGroups voor routes, pins en POI's (metro, infopunten, CS);
   - pins als `L.divIcon`: een nummerrondje, of de eigen foto als rond pinnetje met het nummer als badge;
   - `map.on('click')` voor "plaats op kaart";
   - `fitBounds` per route;
   - knop "Mijn locatie" (`map.locate({watch:true})`), met een blauwe stip, een nauwkeurigheidscirkel en een melding "Dichtstbij nog te zien: nr. titel · afstand";
   - `scrollWheelZoom` alleen na focus;
   - verwijder `canals`/`dock`/`streets`/`labels` en de projectiefuncties `P`/`unP`/`pts`/`vb`/`setVB`;
   - de kaartcontainer krijgt een binnen-div `#lmap`, met overlays (placebar, legenda, knoppen) op z-index > 1000.
2. **Naar GitHub en online.**
   ```bash
   gh repo create lichtfestival-wandelroutes --public --source=. --push
   gh api -X POST repos/{owner}/lichtfestival-wandelroutes/pages -f build_type=workflow
   ```
   Daarna draait de workflow en staat de site op `https://<user>.github.io/lichtfestival-wandelroutes/`.
   *Stand 4 dec. 2026:* de code staat in de (privé) repo `DanielvdStam/adamlichtfestival`, niet onder de naam hierboven. Pages staat nog **uit**, dus de eerste workflow-run faalde bij `configure-pages` ("Get Pages site failed"). Te doen: Settings → Pages → Source: **GitHub Actions** (bij een gratis account eerst de repo openbaar maken), dan `gh run rerun --failed` of `gh workflow run pages.yml`. De site komt dan op `https://danielvdstam.github.io/adamlichtfestival/`. Lokaal bekijken: `python3 -m http.server 8080`.
3. **Foto's naar IndexedDB.** localStorage raakt bij veel foto's vol.
4. **Optioneel**: een kunstenaar zoeken voor de drie werken zonder kunstenaar, en data.js bijwerken.

## Werkwijze
- Werk op `develop`, nooit direct op `main`.
- **Na elke wijziging: `npm test`.** Dat draait `tests/ux.spec.js` op 11 toestellen (zie `playwright.config.js`): de twee schermen van Daniels Motorola razr 60 Ultra (binnen 373×794, buiten 480×354, gemeten), iPhone SE/15/15 Pro Max, Galaxy S24 en A-serie, Pixel 7, iPad Mini, laptop en desktop. Het checkt: geen JS-fouten, geen horizontaal scrollen en geen verborgen uitzoomen (innerWidth > schermbreedte), tikdoelen ≥ 40 px, het kunstwerkpaneel past en de ✕ is echt aan te tikken. `npm run test:razr` draait alleen de Razr.
- **De razr 60 Ultra moet altijd werken**, op beide schermen. Het buitenscherm (480×354 CSS-px) is het laagste scherm in de lijst: test daar eerst.
- **Testen op de echte telefoon** (via USB, adb): `adb reverse tcp:8080 tcp:8080`, Chrome starten met `adb shell am start [--display 1] -a android.intent.action.VIEW -d http://localhost:8080/ com.android.chrome` (`--display 1` = buitenscherm), en dan via CDP: `adb forward tcp:9222 localabstract:chrome_devtools_remote_$(adb shell pidof com.android.chrome)` en Playwright `chromium.connectOverCDP("http://localhost:9222")`. Raak alleen het eigen tabblad aan.
- **UX meekijken:** bij elke zichtbare wijziging de schermafbeeldingen in `test-results/` bekijken (minstens beide Razr-schermen en de desktop) en de `ux-designer`-skill gebruiken om ze te beoordelen voordat er gecommit wordt.
- WebKit (iPhone/Safari) draait lokaal pas na `sudo npx playwright install-deps webkit`, daarna `WEBKIT=1 npm test`. Tot dan draaien de iPhone-maten lokaal in Chromium. Op GitHub (`.github/workflows/test.yml`) draait WebKit wel echt, bij elke push naar `develop` en bij elke pull request.
- Nog niet getest: foto toevoegen en herladen. Dat moet er nog bij.
- Wijzigingen in kleine commits met Nederlandstalige berichten.
