# Lichtfestival wandelroutes

Gratis interactieve kaart van **Amsterdam Light Festival, editie 15** (26 november 2026 t/m 17 januari 2027): alle 19 lichtkunstwerken, vier wandelroutes en een persoonlijk logboek.

## Wat het doet

- Zelfgetekende nachtkaart van de oostelijke grachten, te slepen en te zoomen.
- Alle 19 kunstwerken met nummer, titel, kunstenaar, beschrijving en bronnen.
- Vier routes: *Alle 19* (vanaf Centraal), *Amstel & Plantage*, *Kort: oude stad* en *Oost & NEMO*, elk met een knop voor wandelnavigatie in Google Maps.
- Per kunstwerk: afvinken als gezien, sterren, notities, voorlezen en eigen foto's. Met een foto verschijnt die foto in het rondje op de kaart.
- Eigen kunstwerken toevoegen en op de kaart zetten.

Alles wordt in de browser van de bezoeker bewaard (localStorage). Er is geen server of account nodig.

## Bestanden

| Bestand | Inhoud |
|---|---|
| `index.html` | Opmaak en stijlen |
| `js/data.js` | Kunstwerken, bronnen en routes: hier pas je teksten en posities aan |
| `js/app.js` | Kaart, routes, logboek, foto's |
| `.github/workflows/pages.yml` | Publiceert de site automatisch op GitHub Pages |

## Online zetten met GitHub Pages

1. Maak een nieuwe repository op GitHub, bijvoorbeeld `lichtfestival-wandelroutes`.
2. Upload deze bestanden of push ze naar de branch `main`.
3. Ga in de repository naar **Settings → Pages** en kies bij *Source* voor **GitHub Actions**.
4. Na de eerste push staat de site op `https://<jouw-gebruikersnaam>.github.io/lichtfestival-wandelroutes/`.

Wil je liever geen Actions gebruiken? Kies dan bij *Source* voor *Deploy from a branch*, met `main` en `/ (root)`.

Lokaal bekijken: open `index.html` in je browser, of start `python3 -m http.server` in deze map.

## Bronnen

- Posities: [Mokum Tour, gratis routekaart](https://mokumtour.nl/amsterdam-light-festival-route)
- Kunstenaars: [Amsterdam Light Festival, Meet the artists of Edition 15](https://amsterdamlightfestival.com/en/news/meet-the-artists-of-edition-15)
- Beschrijvingen: AMS.Oost, NH Nieuws, Holland Times, Gemeente Amsterdam, NEMO, I amsterdam, Go-Kids

De kaart is schematisch. Drie werken, *(un)bound*, *Fluid Boundaries* en *WirWarWeb*, hebben nog geen bekende kunstenaar.
