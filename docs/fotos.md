# Herkunft der Aufnahmen

Alle Vorlagen stehen unter CC0 und dürfen ohne Nennung verwendet werden. Die Originale liegen in `quellen/` (nicht im Git), das Spiel lädt nur die verkleinerten Fassungen aus `src/view/photo/`.

| Datei | Vorlage | Zweck | Quelle | Urheber |
| --- | --- | --- | --- | --- |
| `korn` | [granular_concrete](https://polyhaven.com/a/granular_concrete) | Sandstein, Oberfläche | Poly Haven | Dario Barresi, Michael Jenkins |
| `bruch` | [worn_rock_natural_01](https://polyhaven.com/a/worn_rock_natural_01) | Bruchflächen | Poly Haven | Rob Tuytel, Dimitrios Savva |
| `ziegel` | [red_brick](https://polyhaven.com/a/red_brick) | Mauerwerk | Poly Haven | Rob Tuytel |
| `putz` | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | Putz | Poly Haven | Amal Kumar |
| `bretter` | [weathered_brown_planks](https://polyhaven.com/a/weathered_brown_planks) | Holz | Poly Haven | Dimitrios Savva, Rico Cilliers |
| `platten` | [concrete_pavement](https://polyhaven.com/a/concrete_pavement) | Gehwegplatten | Poly Haven | Charlotte Baglioni |
| `pflaster` | [cobblestone_floor_08](https://polyhaven.com/a/cobblestone_floor_08) | Kopfsteinpflaster | Poly Haven | Rob Tuytel |
| `kies` | [stadium_limestone_gravel_floor](https://polyhaven.com/a/stadium_limestone_gravel_floor) | Kiesweg | Poly Haven | Dimitrios Savva |
| `schutt` | [rocks_ground_05](https://polyhaven.com/a/rocks_ground_05) | Schutt am Boden | Poly Haven | Rob Tuytel |
| `rinde` | [bark_platanus](https://polyhaven.com/a/bark_platanus) | Baumstämme | Poly Haven | Dimitrios Savva |
| `abend` | [evening_road_01_puresky](https://polyhaven.com/a/evening_road_01_puresky) | Himmel am Tor | Poly Haven | Jarod Guest, Sergej Majboroda |
| `vormittag` | [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Himmel im Park | Poly Haven | Greg Zaal, Jarod Guest |
| `rasen` | [Grass005](https://ambientcg.com/view?id=Grass005) | Wiese | ambientCG | Lennart Demes |
| `zweige` | [LeafSet024](https://ambientcg.com/view?id=LeafSet024) | Laub | ambientCG | Lennart Demes |

## Neu erzeugen

```bash
node scripts/himmel.mjs <ordner>
python scripts/photos.py quellen src/view/photo <ordner> [namen]
```

Der erste Befehl rechnet die HDR-Himmel in ein Zwischenbild um, der zweite braucht Pillow und schreibt alle Dateien samt `photos.json`.
