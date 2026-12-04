# Routering: architectuur en providerkeuze

## Keuze: Valhalla op de openbare server van FOSSGIS e.V.
| | Valhalla (FOSSGIS) | OSRM (routing.openstreetmap.de, foot) | openrouteservice |
|---|---|---|---|
| Open source | ja (MIT) | ja (BSD) | ja (GPL), maar de gehoste API is een dienst |
| Voetgangersroutes | `pedestrian`-costing | apart voetprofiel | `foot-walking` |
| Instructies in het Nederlands | **ja** (`language: nl-NL`) | nee (alleen manoeuvredata) | ja |
| Matrix | `sources_to_targets` | `table` | `matrix` |
| Sleutel nodig | **nee** | nee | **ja**: kan niet veilig in publieke frontendcode |
| CORS | **ja**: `*`, preflight staat `X-Client-Id` toe (getest 4 dec. 2026) | ja | ja |
| Kosten | gratis | gratis | gratis met limieten, sleutel verplicht |

Valhalla is gekozen omdat het **zonder sleutel**, **met CORS** en **met Nederlandse instructies** werkt. Het project vraagt bovendien zelf om web-apps met een `X-Client-Id` te identificeren. Op de server zelf getest: `route`, `sources_to_targets`, `optimized_route` en `locate` antwoorden allemaal.

### Voorwaarden en hoe de app eraan voldoet
Bronnen: [Valhalla-README, sectie *Demo Server*](https://github.com/valhalla/valhalla), [routing.openstreetmap.de/about](https://routing.openstreetmap.de/about.html) (samenvatting van de FOSSGIS-voorwaarden) en de [FOSSGIS-gebruiksvoorwaarden](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/).
De volledige FOSSGIS-pagina zat bij het onderzoek achter een botfilter en kon niet worden gelezen. **Lees die pagina zelf een keer na.**

| Voorwaarde | In de app |
|---|---|
| Maximaal 1 aanvraag per seconde | Wachtrij in `js/routing.js`: minimaal 1,1 s tussen aanvragen, ook over stukken van één route heen |
| Geen zwaar gebruik, niet scrapen | Vaste routes, kijkplekken en de matrix zijn **vooraf berekend** (ongeveer 13 aanvragen, eenmalig). Herberekenen gebeurt alleen bij aanhoudende afwijking en dan alleen voor het stuk naar het volgende werk (1 aanvraag) |
| Identificatie | Header `X-Client-Id: alf15-wandelgids`; de browser stuurt zelf de User-Agent en Referer mee |
| Apps melden bij het Valhalla-project | **Nog te doen door de eigenaar:** een bericht in de [GitHub Discussions van Valhalla](https://github.com/valhalla/valhalla/discussions) |
| Attributie van kaartgegevens en link om de kaart te verbeteren | Kaartattributie met link "verbeter de kaart"; in de wandelmodus een regel in het onderste kaartje |
| Geen beschikbaarheidsgarantie (één server, vrijwilligers) | Vaste routes werken zonder server; bij een storing blijft de vorige route staan of zie je een duidelijk **schematische** lijn |
| Privacy: aanvragen komen in het serverlog | Voordat je locatie wordt verstuurd, staat er een melding bij het startpunt. De app zelf bewaart geen locatiegeschiedenis |
| Limieten van de server: 10 punten per route, 100 matrixcellen | De adapter knipt langere routes en matrices automatisch op |

**Kosten:** geen. Er zijn geen betaalde API's of sleutels.

## Opbouw
```
js/routing.js          adapter: enige plek die de provider kent (URL, formaat, limieten, fouten)
js/route-optimizer.js  selectie en volgorde (pure functies)
js/navigation.js       projectie op de route, afwijking, aankomst, instructie (pure functies)
js/geolocation.js      watchPosition, statussen, hervatten na de achtergrond
js/walk-state.js       wandelstatus in localStorage ('alf15-walk')
js/geodata.js          GEGENEREERD door tools/precompute.mjs
```

### Een andere provider gebruiken
Alleen `js/routing.js` hoeft te veranderen. Laat `route()`, `matrix()` en `snap()` hetzelfde neutrale formaat teruggeven
(`{legs:[{shape,m,s,man:[{t,i,m}]}]}`). Daarna `node tools/precompute.mjs` opnieuw draaien. Een **eigen Valhalla-server** (Docker, Nederland-extract) is de logische volgende stap als de app veel bezoekers krijgt: zet dan `PROVIDER.url` op die server.

## Vooraf berekend (`tools/precompute.mjs` → `js/geodata.js`)
1. **Kijkplekken** (`visit`): het dichtstbijzijnde punt op een looppad per kunstwerk en per vast punt (`locate`). Een werk *op* de Amstel heeft dus een kijkplek *aan* de Amstel. Werken die meer dan 25 m van een pad liggen, meldt het script: *Inversion Waterfall* (42 m) en *Light as Air* (44 m). **Controleer die ter plaatse.** Zelf verplaatste werken gebruiken de plek van de gebruiker.
2. **Wandelmatrix** 23 × 23 (19 werken, Centraal Station en 3 metrostations), in meters en seconden.
3. **Vaste routes** A–D, heen en terug (instructies zijn richtingsgebonden), langs start → werken in festivalvolgorde → eind.
   De oude schematische tussenpunten zijn vervallen. De echte looproute van "Alle 19" is **8,1 km**; de oude schatting was 6,1 km over rechte lijnen.

## Persoonlijke route
1. Startpunt: GPS, plek op de kaart, Centraal Station, een metrostation of een kunstwerk. Alleen bij GPS of een plek op de kaart is er een aanvraag nodig: één rij uit de matrix (1 × 23).
2. Kandidaten: nog niet gezien, alle werken of zelf gekozen, eventueel plus favorieten (★★★★ of meer, wegen iets minder zwaar).
3. **Heuristiek voor het orienteering problem:**
   - zonder tijdslimiet: nearest neighbour;
   - met tijdslimiet: herhaald *goedkoopste invoegen*, waarbij het werk met de meeste waarde per extra minuut eerst gaat, zolang het geheel binnen het budget past;
   - in beide gevallen daarna 2-opt en or-opt tot er niets meer te winnen is.
   De tijd is `wandelafstand ÷ tempo + kijktijd × aantal werken`. Het tempo is instelbaar en een **schatting** (3, 4,5 of 5,5 km/u). De app noemt de uitkomst nergens "de kortste route".
4. Eindpunt: geen, terug naar de start, Centraal Station, het metrostation dat het dichtst bij de laatste stop ligt (eerst plannen, dan met dat station opnieuw plannen), of een plek op de kaart.
5. Daarna één route-aanvraag voor de gekozen volgorde (opgeknipt per 10 punten).

## Navigatie (`js/navigation.js`, instellingen in `NAV`)
| Instelling | Waarde | Waarom |
|---|---|---|
| Afwijkingsdrempel | 35 m + 0,5 × nauwkeurigheid, max 70 m | binnen de 30–50 m uit de opdracht bij goede GPS; ruimer bij slechte GPS |
| Aantal metingen | 3 op rij, over minstens 10 s | één uitschieter leidt niet tot herberekenen |
| Wachttijd tussen herberekeningen | 30 s | ontziet de server; handmatig herberekenen telt ook mee |
| Onbruikbare meting | nauwkeurigheid > 60 m | telt niet mee voor afwijking of aankomst; de melding "GPS onnauwkeurig" verschijnt |
| Aankomststraal | 30 m, groeit tot 45 m bij slechte GPS | aan een brede gracht sta je niet precies op het punt |

Een herberekening breekt een lopende aanvraag af (`AbortController`). Mislukt een herberekening, dan blijft de vorige route staan. GPS stopt bij pauzeren, beëindigen of een voltooide wandeling. Als de pagina weer zichtbaar wordt, start het volgen opnieuw.

## Wat nog een praktijktest in Amsterdam vraagt
- De drempels voor afwijking en aankomst. Langs grachten en onder bomen is GPS vaak 15–40 m onnauwkeurig.
- De kijkplekken van werken op of boven het water, vooral *Inversion Waterfall*, *Light as Air*, *The Leap* en *Tightrope Walkers*.
- GPS met het scherm uit of de browser op de achtergrond (Android Chrome en iOS Safari gedragen zich verschillend); het hervatten daarna.
- Of de Nederlandse instructies van Valhalla te volgen zijn in de binnenstad (bruggen, stegen, trappen bij Centraal Station).
- Batterijverbruik tijdens een wandeling van 2 uur.
