# Lichtfestival wandelgids

Gratis wandelgids voor **Amsterdam Light Festival, editie 15** (26 november 2026 t/m 17 januari 2027): alle 19 lichtkunstwerken, echte looproutes, GPS-navigatie in de app en een persoonlijk logboek.

Live: https://danielvdstam.github.io/adamlichtfestival/

## Wat het doet
- **Ontdek:** de vier festivalroutes (*Alle 19*, *Amstel & Plantage*, *Kort: oude stad*, *Oost & NEMO*) als echte looproute over de voetpaden van OpenStreetMap, met afstand, looptijd en tijd inclusief kijken. Je kunt starten bij het begin, vanaf je locatie of bij een kunstwerk, en ook andersom lopen. Daarnaast is er **Mijn persoonlijke route**: je kiest een startpunt, hoeveel tijd je hebt, welke werken, je tempo, de kijktijd en een eindpunt, en de app kiest werken en volgorde.
- **Wandel:** een kaart over het hele scherm met je locatie, het volgende kunstwerk, instructies per afslag, de resterende afstand en tijd, een melding bij aankomst, *gezien* (met ongedaan maken), *overslaan*, een ander werk als volgende kiezen, herberekenen als je van de route afgaat, en pauzeren. Na herladen gaat de wandeling verder waar je was.
- **Logboek:** gezien en nog te zien, sterren, notities, voorlezen, eigen foto's en eigen kunstwerken.

Alles blijft in de browser van de bezoeker (localStorage). Er is geen account nodig en er wordt geen locatiegeschiedenis bewaard. Alleen als je je locatie of een gekozen plek als start gebruikt, gaat dat punt naar de routeringsdienst.

## Techniek
HTML, CSS en vanilla JavaScript (ES-modules), Leaflet met OpenStreetMap, en looproutes van [Valhalla](https://valhalla.github.io/valhalla/) via de openbare server van [FOSSGIS e.V.](https://www.fossgis.de/). Zie `design/ROUTING.md` en `design/DESIGN.md`.

| Map of bestand | Inhoud |
|---|---|
| `index.html`, `css/app.css` | Opmaak en stijl (ontwerptokens bovenaan de CSS) |
| `js/data.js` | Kunstwerken, bronnen, vaste punten en routes: hier pas je teksten en posities aan |
| `js/geodata.js` | Vooraf berekende looproutes en afstanden (gegenereerd) |
| `js/*.js` | App, routering, optimalisatie, navigatie, GPS, opslag |
| `tools/` | Precompute, integratietest, screenshots |
| `tests/` | Playwright: logica, wandelstromen met gesimuleerde GPS, UX op 14 toestellen |

Na het wijzigen van posities of routes in `js/data.js`:
```bash
node tools/precompute.mjs     # ± 13 aanvragen, met 1,1 s ertussen
```

Lokaal draaien en testen:
```bash
npm ci && npx playwright install chromium
npm run serve                 # http://localhost:8080
npm test
```
Open `index.html` niet rechtstreeks als bestand: ES-modules werken alleen via een webserver.

## Bronnen
- Posities: [Mokum Tour, gratis routekaart](https://mokumtour.nl/amsterdam-light-festival-route)
- Kunstenaars: [Amsterdam Light Festival, Meet the artists of Edition 15](https://amsterdamlightfestival.com/en/news/meet-the-artists-of-edition-15)
- Beschrijvingen: AMS.Oost, NH Nieuws, Holland Times, Gemeente Amsterdam, NEMO, I amsterdam, Go-Kids
- Kaartgegevens: © OpenStreetMap-bijdragers

Drie werken, *(un)bound*, *Fluid Boundaries* en *WirWarWeb*, hebben nog geen bekende kunstenaar.
