# Ontwerp: Lichtfestival wandelgids (fase 1)

## Uitgangspunt
De bezoeker loopt 's avonds buiten, telefoon in één hand, vaak in de kou en met handschoenen.
**Hij moet naar de kunst kijken, niet naar zijn telefoon.** Daarom:

- de app toont per moment één ding: het volgende kunstwerk, de volgende afslag en wat je er kunt doen;
- de belangrijkste actie is altijd onderin, binnen bereik van de duim;
- aankomst wordt gemeld met een korte trilling en een rustige kaart in de app, niet met pop-ups;
- "gezien" zet je zelf. GPS alleen markeert nooit iets als gezien, want je kunt er ook langslopen.

## Informatiearchitectuur
Vaste onderbalk met drie onderdelen. Op de desktop staat die bovenaan het zijpaneel.

| Onderdeel | Doel | Inhoud |
|---|---|---|
| **Ontdek** | Kiezen wat je gaat lopen | Overzichtskaart, regel *Vanaf* (jouw locatie of Centraal Station), 4 vaste routes + *Zelf kiezen* als knoppen, praktische info, privacy en bronnen (zie *Ontdek: vast of zelf kiezen*) |
| **Wandel** | Lopen | Kaart over het hele scherm, bovenaan *volgende kunstwerk + afstand + resterend + voortgang*, onderaan *instructie + 5 acties* |
| **Logboek** | Terugkijken en bijhouden | Ongewijzigde functies: gezien/nog te zien, foto's, sterren, notities, eigen werken, voortgang |

Er is één gedeelde kaart. Per onderdeel verandert alleen de plek ervan: in Ontdek staat hij in de pagina, in Wandel over het hele scherm, in Logboek is hij verborgen (op de desktop staat hij altijd rechts).

## Ontdek: vast of zelf kiezen (besloten 5 dec. 2026)
Aanleiding: met "Alle werken" en "2 uur" liet de persoonlijke route stil 7 werken weg. Een keuze die "alle" heet, moet ook alle opleveren.

**Model:** eerst *waar sta je*, dan *welke route*. De vaste routes hebben geen instellingen; alleen *Zelf kiezen* heeft ze.

- **Regel *Vanaf*** boven de knoppen. Zonder locatie: "Vanaf Centraal Station" en de knop *Gebruik mijn locatie*. Met locatie: "Vanaf jouw locatie · ± 1,4 km van de route", met *Ververs* en *Stop*. Verder dan 3 km van het dichtstbijzijnde werk: afstanden vanaf Centraal Station, met *Toch vanaf mijn locatie*.
- **Vaste routes** (Alle 19, Amstel & Plantage, Kort, Oost & NEMO): werken en volgorde liggen vast. Altijd vanaf *Vanaf*, geen startplek, richting of instappunt te kiezen.
  - Rondje (begin = eind): je begint bij het dichtstbijzijnde werk en loopt de festivalvolgorde rond, in de richting die het kortst is. Het stuk van het laatste naar het eerste werk gaat via het vertrekpunt van de route (CS of Waterlooplein).
  - Route met begin en eind: je begint aan het uiteinde dat het dichtst bij je ligt.
  - Afstand en tijd = aanloop van jou naar het eerste werk + de route. Het eindpunt is het laatste werk, met de dichtstbijzijnde metro erbij.
  - De knoppen tonen de afstand vanaf *Vanaf*; de routekaart dezelfde getallen.
- ***Zelf kiezen*** is een knop naast de vaste routes en opent de instellingen op dezelfde plek: *Vanaf* (standaard die van boven; ook CS, metro, kunstwerk, plek op de kaart), *Grens* (geen / tijd / afstand, standaard geen), werken (standaard nog niet gezien), eindpunt, tempo en kijktijd. Onder de grens staat wat je keuze kost ("Alle 19: ± 3 u 42 · 9,5 km"). Een ingekort voorstel meldt dat bovenaan: "13 van 19 werken", met *Geen grens*.

**Privacy (AVG):**
- Je locatie gaat pas naar de routedienst (FOSSGIS e.V.) na een tik op *Gebruik mijn locatie*, met uitleg ernaast. Het browservenster voor locatie telt niet als die toestemming.
- *Onthoud op dit apparaat* is een vinkje dat je zelf zet; *Stop* trekt het net zo makkelijk in. Alleen dat vinkje wordt bewaard (`alf15-prefs`), geen locatie.
- Naar de routedienst gaan alleen vaste punten precies; je eigen locatie en kaartpunten op 4 decimalen (± 10 m).
- Lettertypen en Leaflet staan lokaal. Bij het laden gaat er alleen een verzoek naar de kaarttegels van OpenStreetMap.
- Een korte privacyverklaring staat onder *Handig om te weten*.

**Klaar als:** "Alle 19" heeft vanaf elke plek 19 werken; km op knop en kaart zijn gelijk; zonder tik geen verzoek naar FOSSGIS; Ontdek past op het buitenscherm van de razr (480×354); `npm test` slaagt en het is getest op de telefoon.

## Wandelmodus
- **Bovenkaartje:** nummer, titel, afstand tot het werk (vet), resterende afstand, tijd inclusief kijktijd, voortgangsbalk.
- **Onderkaartje:** afstand tot de volgende afslag met de instructie (de Nederlandse instructies van Valhalla), de GPS-status in één regel, en 5 acties: **Bekijk · Luister · Gezien · Sla over · Meer**. *Gezien* is de primaire knop: roze en breder.
- **Meer:** herberekenen, pauzeren of hervatten, beëindigen (bevestigen door nog eens te tikken), een ander kunstwerk als volgende kiezen, en de stoppenlijst (✓ gezien, ↷ overgeslagen, → volgende).
- **Kaart:** het gelopen deel is grijs, het stuk naar het volgende werk fel roze en dik, de rest van de route gestippeld. Werken buiten de route zijn gedimd. Het volgende werk krijgt een gloed.
- **Volg mij:** de kaart volgt je, en jouw stip staat midden in het zichtbare stuk tussen de kaartjes. Versleep je de kaart, dan stopt het volgen; de blauwe knop zet het weer aan.
- **Ongedaan maken:** na *Gezien* of *Sla over* verschijnt 7 seconden een balk met "Ongedaan maken".

## Kunstwerkpaneel
Een bottom sheet op de telefoon en een paneel rechts over de kaart op de desktop. Volgorde:
1. nummer en titel;
2. kunstenaar en plek;
3. **Loop hierheen · Luister · Gezien**;
4. beschrijving;
5. foto's;
6. waardering;
7. notities;
8. bronnen en *Meer opties* (foto's van anderen online, verplaatsen, oorspronkelijke plek, verwijderen).

Bij openen krijgt de titel de focus. Esc of × sluit het paneel, en daarna gaat de focus terug naar waar je was. De pin van het werk komt midden in het zichtbare deel van de kaart, dus niet onder het paneel.

## Visuele identiteit
Behouden en aangescherpt. Alle tokens staan in `css/app.css` (`:root`).

| Token | Waarde | Gebruik | Contrast op `--bg` |
|---|---|---|---|
| `--bg` | #0c1416 | achtergrond (nachtwater) | n.v.t. |
| `--ink` | #eef6f4 | tekst | 17,0 : 1 |
| `--mut` | #a3b9b5 | secundaire tekst | 9,0 : 1 |
| `--dim` | #6f8784 | alleen gelopen routedeel en bijzaken | 4,9 : 1 |
| `--acc` | #ff5c8a | lichtpunten, primaire actie, actieve tab | tekst erop `--acc-ink`: 6,6 : 1 |
| `--gps` | #2f8cff | alles wat met je eigen locatie te maken heeft | n.v.t. |

- **Typografie:** Syne 800 voor koppen en getallen, Inter voor tekst. Op lage schermen worden de koppen kleiner, de tekst niet.
- **Routekleuren:** de vier festivalroutes houden hun eigen kleur. In de wandelmodus is alles roze, want daar is er maar één route.
- **Tikdoelen:** minimaal 44 × 44 px; de wandelacties zijn 56 px hoog (46 px op lage schermen).
- **Beweging:** alleen de stromende stippellijn van de gekozen route en korte overgangen van het paneel. Met `prefers-reduced-motion` staat alles uit.
- **Mobiele browsers:** `svh`/`dvh` voor hoogtes, `env(safe-area-inset-*)` voor de onderbalk, en `viewport-fit=cover`.

## Responsief
| Breedte | Opbouw |
|---|---|
| < 900 px | één kolom, onderbalk; in Wandel vult de kaart het scherm |
| ≤ 520 px hoog | compacte wandelkaartjes (o.a. het buitenscherm van de razr 60 Ultra, 480×354) |
| ≥ 900 px | zijpaneel (380–440 px) links en kaart rechts; tabs bovenaan het zijpaneel |

## Bewust niet gedaan
- **Automatisch "gezien" op basis van GPS:** dat zou onbetrouwbaar zijn en je kunt er ook langs zijn gelopen zonder te kijken.
- **Automatisch voorlezen bij aankomst:** dit is een mogelijk experiment, maar het kan ongewenst zijn op straat. Nu tik je er zelf op.
- **Google Maps:** volledig verwijderd. Alle navigatie gebeurt in de app.

## Reviewbevindingen (design-director-review, 5 dec. 2026), allemaal doorgevoerd
| Id | Ernst | Bevinding | Oplossing |
|---|---|---|---|
| DD-001 | P1 | Tempolabels in de planner werden als geneste pillen getoond | CSS-selector `.seg label>span` |
| DD-002 | P1 | Het routevoorstel toonde een muur met 14 uitgesloten werken en een waarschuwingskleur voor de heuristiek | Uitklapregel met aantal en reden; heuristiek als kleine noot |
| DD-003 | P1 | "Start wandeling" stond op de telefoon ver onder de vouw | Startknop bovenaan in de routekaart, opties onder "Andere startplek of richting", kengetallen in één regel |
| DD-004 | P2 | Lege sterren hadden minder dan 3 : 1 contrast | #6a8d91 (4,9 : 1) |
| DD-005 | P2 | De titel nam op smalle schermen te veel hoogte in | Kleinere minimale lettergrootte |
| eerder | P1 | Kaartjes overlapten op het buitenscherm, de stip lag onder het kaartje en de laptoppin onder het paneel | Compacte weergave, "Meer" als vijfde knop, volg-mij en pin centreren in het zichtbare deel |
