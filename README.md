# Monument Breaker

Ein Browserspiel in Ich-Sicht: Trage berühmte Bauwerke mit einem Teelöffel ab, verkaufe den Schutt, kaufe besseres Werkzeug und bring sie gezielt zum Einsturz.

*A first-person browser game: take down famous monuments with a teaspoon, sell the rubble, buy better tools and bring them crashing down. German and English.*

**[Jetzt spielen / Play now](https://lukeemiliohormann-a11y.github.io/monument-breaker/)**

![Brandenburger Tor](docs/bilder/tor.jpg)

| Kassenhaus | Leuchtturm von Alexandria (noch in Grau) | Kristallpalast, London 1851 |
| --- | --- | --- |
| ![Kassenhaus](docs/bilder/kassenhaus.jpg) | ![Leuchtturm](docs/bilder/leuchtturm.jpg) | ![Kristallpalast](docs/bilder/kristallpalast.jpg) |

| Kolosseum, Rom (noch in Grau) |
| --- |
| ![Kolosseum](docs/bilder/kolosseum.jpg) |

## Was du brauchst

Einen Computer mit Maus und Tastatur und einen aktuellen Browser mit WebGL 2. Beim ersten Start werden rund 15 MB geladen. Der Spielstand liegt nur in deinem Browser, in den Einstellungen kannst du ihn sichern.

| Taste | Wirkung |
| --- | --- |
| WASD, Maus | laufen, umsehen |
| Linke Maustaste halten | schlagen |
| Rechte Maustaste oder F | zünden |
| 1 bis 8, Mausrad | Werkzeug wählen |
| E | Werkbank |
| R | in den Radlader steigen |

## Selbst starten

```bash
npm install
npm run dev
```

`npm test` prüft Regeln, Statik und Physik, `npm run test:e2e` spielt mit echter Maus und Tastatur. Was wo steht, erklärt [CLAUDE.md](CLAUDE.md).

## Quellen

Die Maße der Bauwerke und ihre Quellen stehen in [docs/references/dimensions.md](docs/references/dimensions.md), die Herkunft der Aufnahmen (alle CC0) in [docs/fotos.md](docs/fotos.md). Das Spiel nutzt [Three.js](https://threejs.org), [Rapier](https://rapier.rs) und die Schrift Barlow Condensed.
