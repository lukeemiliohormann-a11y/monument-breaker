# Monument Breaker

Browserspiel in Ich-Sicht: Bauwerke mit dem Teelöffel abtragen und gezielt einstürzen lassen. Phase 1 ist ein Prototyp aus grauen Klötzen.

## Befehle

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Spiel auf http://localhost:5173 |
| `npm test` | Vitest: Regeln, Statik, Physik, Bot |
| `npm run test:e2e` | Playwright mit echter Maus und Tastatur, schreibt `artifacts/phase1/` bis `phase3/` |
| `npm run lint` / `npm run typecheck` | ESLint mit Schichtregeln / TypeScript strict |
| `npm run build` | Produktion nach `dist/` |
| `bash scripts/veroeffentlichen.sh` | Letzten Commit als neue Version nach GitHub laden, Pages baut daraus das Spiel |

`?test=1` stellt im Entwicklungsserver `window.__spoon` bereit (`src/testHooks.ts`). Im Build fehlt es. F3 zeigt Leistungswerte.

`?probe=1` springt im Entwicklungsserver direkt ans Brandenburger Tor mit heilen, rissigen und zerbrochenen Säulen (`src/probe.ts`), `?probe=grau` zeigt dieselbe Szene in Grau, `?probe=kassenhaus` ein frisches Kassenhaus mit allem Werkzeug, `?probe=leuchtturm` den Leuchtturm mit Fallrichtung und zwei Lastkähnen, `?probe=kristallpalast` den Kristallpalast mit zwei Muldenkippern wie im Spiel, `?probe=kolosseum` das Kolosseum mit sechs angeschlagenen Pfeilern, Kippern und Bagger. `?probe=alt` und `?probe=alt-kassenhaus` zeigen zum Vergleich das frühere Aussehen ohne Aufnahmen, `?probe=alt-kristallpalast` den Palast in Grau. Alle lassen den Spielstand unberührt.

## Schichten

| Ordner | Aufgabe | Darf importieren |
| --- | --- | --- |
| `src/data/` | `balance.json`, `i18n.ts` | nichts |
| `src/sim/` | Wirtschaft (`Economy.ts`), Statik, Substanzbuch, Spielstand (`save.ts`) | data |
| `src/world/` | Rapier, Spieler, Trümmer, Haufen, `Session.ts` | sim, data |
| `src/view/` | Three.js, Ton, Partikel, Kamera; liest nur | sim, world, data |
| `src/ui/` | HUD, Werkbank, Eingaben, Einstellungen, localStorage | sim, data |

`src/main.ts` verbindet als einzige Datei alle Schichten. ESLint erzwingt das, `tests/lint/` prüft die Regeln selbst.

## Ablauf eines Schritts

`Session.step(input)` läuft mit festen 60 Hz: Spieler, Schlag, `Simulation.step` (Statik), `PhysicsWorld.step`, Haufen, Verkauf. Alles Sicht- und Hörbare entsteht aus den typisierten Ereignissen in `src/world/events.ts`, abgeholt mit `session.drain()`. Zeitlupe skaliert nur die Zeit, die in den Schrittzähler läuft.

## Regeln

- Letzter Arbeitsschritt jeder Etappe, wenn die Tests grün sind und committet ist: `bash scripts/veroeffentlichen.sh`, danach den Lauf auf GitHub und die Spielseite prüfen. So hat es der Nutzer am 26.12.2026 gewünscht.
- Nie `spoon` oder `main` direkt hochladen: Die lokalen Commits tragen eine private E-Mail-Adresse. Das Skript schreibt je Version einen Commit mit anonymer Adresse auf den Zweig `oeffentlich`, ohne `artifacts/` und `_legacy/`.
- „Neu anfangen“ in den Einstellungen löscht den Spielstand erst beim zweiten Klick (`SettingsPanel.ask`). Neue Versionen laufen mit alten Ständen weiter.
- `src/ui/Splash.ts` steht vor dem Spiel, bis alles geladen ist. Am Handy bleibt er stehen und lädt nichts weiter. Ohne deutschen Browser startet das Spiel auf Englisch.
- Jede Balance-Zahl steht in `src/data/balance.json`.
- `sim/` kennt weder Uhr noch `Math.random`. Zeit und Seed kommen von außen, gleicher Seed ergibt den gleichen Ablauf.
- Substanz wandert nur über `Ledger.move`. stehend + fallend + Haufen + Rucksack + verkauft bleibt konstant.
- `Economy.forecast()` ist nur Prognose. Geld entsteht allein durch `Simulation.sell`, `Simulation.sellLoose` (Haufen direkt verkauft, ohne Rucksack), `Simulation.land` (Sofortgeld beim Aufschlag), `Simulation.shatter` (zerschlagener Schutt) und die Meilenstein-Prämien, der Einsturzfaktor gehört nie auf einzelne Schläge.
- Passt die Spielzeit des Bots nicht, nur Bruchschwelle, Rucksack-Sekunden, Lauftempo und Tragkraft ändern.
- Vom Einsturz zahlt `collapse.cash` sofort beim Aufschlag aus (`sell.by` = `einsturz`), der Rest bleibt als Schutt. Steigt die Stufe des Verbands danach, zahlt `recordFall` den Unterschied nach. `fallen` je Bauwerk sagt der Prognose, welcher Teil stürzt statt abzuplatzen, mit dem Bot gemessen.
- Handwerkzeuge zerschlagen den Haufen im Blick (`Heaps.smash`, `src/world/mound.ts` nennt seine Form, `Session.rubbleAhead`), außer Suppenkelle, Sauger und Sprengzeug. Schlagkraft und Tragkraft zählen dabei gleich viel (`Economy.crushing`), sonst machte der stärkste Hammer jedes Räumgerät überflüssig. `smash.share` und `hose.share` sind mit dem Bot gemessen.
- Der Kettenzähler (`src/sim/Combo.ts`) hebt nur Sofortgeld und Zerschlagen, nie Verkauf und Geräte. Lehrlinge, Bagger und springendes Glas zählen nicht (`Session.fall(…, false)`). Der Rekord je Bauwerk steht in `Economy.records` und im Spielstand. Die Anzeige bleibt als einzige auch in der Einsturzkamera stehen, ihr Klang wartet auf den Aufschlag.
- `tough` je Bauwerk macht Teile zäher gegen Treffer, ohne das Räumen zu bremsen. Die Prognose lässt es weg, weil es am Kristallpalast den Dominoeffekt ausgleicht, den sie nicht kennt. Hohe Werte machen den Einstieg zäh.
- Zielzeiten der Prognose seit dem 28.12.2026: Kassenhaus 3 bis 7 Minuten, Tor 15 bis 30, alle weiteren 25 bis 50. Das sind Fenster der Prognose, nicht der Spielzeit: Der Bot braucht rund 4, 10, 29, 8 und 20 Minuten.
- Werkzeuge mit `blast` in der Balance (Dynamit, Panzerfaust) führt `src/world/Arsenal.ts`: Halten klebt oder feuert, `Input.trigger` (rechte Maustaste, F) zündet. Schaden läuft über `PhysicsWorld.burst`. `hit`-Ereignisse kommen nur von Handwerkzeugen.
- Den Radlader fährt der Spieler selbst (`src/world/Loader.ts`, Taste R, `Input.enter`). Er lädt Haufen beim Überfahren und kippt an jeder Rutsche von allein, die Ladung geht nicht durch den Rucksack. In der Prognose zählt entweder Laufen oder Fahren, nie beides (`loader.share`, `loader.cycle`). `loader.share` ist an der Spielzeit der Taktik abgeglichen (Prognose 28, Bot 21 Minuten), die reine Auslastung liegt nur bei rund 0,25.
- Meisterschaften und Synergien sind gewöhnliche Knoten in der Balance: `lifts` nennt, was sie verstärken, `traits` die zwei Stufen mit Eigenschaft, `needs` die Vorgänger einer Synergie. `Economy.boost()` und `Economy.trait()` lesen sie, was die Eigenschaften tun, steht in `Session.ts` mit Zahlen aus `balance.traits`. Auf Stufe 0 ändert keiner etwas, und keine Synergie ändert Verkaufspreise.
- `src/sim/tactics.ts` nennt die sechs Taktiken. Jede muss das Tor allein schaffen, `tests/world/taktik-*.test.ts` spielt vier davon ganz durch. Mehr Macht kommt durch Bündeln, nicht durch kürzere Spielzeit.
- Alle übrigen Geräte räumen allein: Roboter in `Fleet.ts` (Wege in `Roads.ts`), Förderbänder in `belts.ts`, der Schuttsauger in `Heaps.ts`. `sell.by` sagt, wer verkauft hat. In der Prognose zählen sie mit den gemessenen Anteilen `robot.share`, `belt.share` und `hose.share`; werden Geräte geändert, diese Anteile neu messen.
- Roboter kippen auf das nächste Förderband oder in die nächste Rutsche, je nachdem, was näher ist (`Heaps.ride`), das Band verkauft dann. Was zwischen Sockeln liegt, holen sie mit langem Arm (`robot.stretch`). Bleiben sie stehen, obwohl Schutt da ist, ist das ein Fehler.
- Lehrlinge schlagen am Teil mit, das der Spieler zuletzt von Hand getroffen hat (`Session.helping`, `crew.join`), höchstens bis zum Riss und nie über `crew.care` Auslastung. Den Einsturz löst immer der Spieler aus. Sonst arbeiten sie zu dritt (`crew.team`) an freien Teilen.
- Die Anzeige trennt, was in den letzten 30 Sekunden hereinkam, von dem, was die Geräte schaffen (`Economy.machineIncome`). Nur das zweite steigt sicher mit jedem Kauf.
- Lehnt der Browser die Maussperre ab (Chrome gut eine Sekunde nach Esc), fragt `Controls.lock` nach. Ohne Sperre dreht die Sicht am Fensterrand weiter (`Controls.drift`).
- Die Werkbank hat drei Blätter (Q wechselt): Ausbau, Baustelle und Taktiken, je Zeile acht Felder. Neue Knoten gehören in `ROWS`, `YARD`, `SCHOOLS` oder `BONDS` in `src/ui/Workbench.ts`, ein Test prüft, dass keiner fehlt.
- Ein Turm auf mehr als zwei Stützenreihen (`unit`) drückt wie ein starrer Fuß (`press()` in `StructuralGraph.ts`) und kippt zur Kerbe. `lean()` nennt Fußpunkt und Fallrichtung. In `PhysicsWorld` zerbricht er erst, wenn er liegt (`tall`, `falling()`).
- `Site.basin` macht den Teil vor `edge` zum Hafenbecken. Lastkähne (`src/world/Barges.ts`) laden dort alles, an Land nur große Haufen. Wasser, Kähne und Fallpfeil zeichnet `src/view/Harbor.ts`, der Boden bleibt für die Physik bei y = 0.
- `barge.share` ist mit dem Bot gemessen (`tests/world/playturm.test.ts`). Er schlägt die Kerbe von der Mitte nach außen, von der Ecke aus fiele der Turm an Land.
- Was der Greifer übrig lässt, zieht die Winde (`barge.winch`) von fernen Landhaufen heran, auch wenn im Wasser noch Reste liegen. Sonst stehen die Kähne still.
- Sind alle Plätze für Haufen belegt, legt `Heaps.crowd()` zwei kleine zusammen, damit der Schutt der Turmspitze nicht weit weg landet. `Simulation.crumb` ist der Rundungsrest, ab dem ein Bauwerk als geräumt gilt. `Blocks.bulk` hält die Brocken großer Bauwerke klein.
- Glas (`material: 'glas'`) singt: `src/sim/Resonance.ts` merkt sich je Scheibe, wie stark sie schwingt. Treffer, Stürze und springende Nachbarn regen sie an, ab 1 springt sie. Eine Scheibe wird nie ein Körper, sie kommt als Ereignis `shatter` und liegt sofort als Haufen da.
- `fill` sagt, welcher Teil eines Quaders aus Stoff besteht. Es zählt für Gewicht und Schuttgröße. `bend` richtet schräge Bogenstücke nur in der Anzeige gerade (`src/view/panes.ts`), Statik und Treffer nehmen den Quader.
- `Site.ring` ist die Fahrstrecke der Muldenkipper (`src/world/Trucks.ts`). Sie laden nur Haufen über `truck.bulk` und schaffen ihren vollen Nennwert, deshalb ist `truck.share` 1. Der Bot braucht für den Palast rund 8 Minuten, die Prognose sagt 35, weil sie den Dominoeffekt nicht kennt.
- Das Kolosseum (`src/sim/buildings/kolosseum.ts`) besteht aus gedrehten Teilen: `yaw` dreht einen Quader um die Hochachse, `ring` nennt Ring, Platz und Richtung nach außen, `arch` die Bogenöffnung. Abstände rechnet überall `nearestOnPart`, davor prüft `within()` grob die umschriebene Kugel.
- Ein Streifen Außenwand (`aussen-j`) ruht auf drei Pfeilern. Einer darf fehlen, zwei nebeneinander nicht. Fällt er, drückt nach `thrust.delay` der Bogenschub (`src/sim/Thrust.ts`) auf die Nachbarn, angeschlagene Pfeiler geben nach. Diese Welle ist eine Spielregel, kein Beleg.
- Die Abbruchbagger (`src/world/Diggers.ts`) schlagen Pfeiler nur bis `digger.chip` an und bringen keinen Streifen allein zu Fall. Sind alle Pfeilerringe weg, brechen sie Keilwände und Ränge ganz ab. `digger.share` ist mit dem Bot gemessen.
- `src/world/Track.ts` ist die Strecke der Kipper, als Rechteck oder Ellipse (`ring.round`). Eine zweite im Bau (`ring.inner`) teilen sich die Wagen abwechselnd, dann greift der Kran bis `truck.wide`. Steht der Spieler länger als `truck.patience` im Weg, fährt der Wagen andersherum.
- Graue Bogenfelder zeichnet `src/view/Arches.ts`. Die Einsturzkamera nimmt an runden Bauwerken `CameraRig.startRing`.
- `Site.wings` zeichnet die Längsflügel des Palasts als Kulisse (`src/view/Wings.ts`) und stellt die Einsturzkamera neben die Halle. Im fertigen Aussehen malt dort der Shader Bögen, Sprossen und Lamellen.
- Den Kristallpalast kleidet `src/view/conservatory.ts` ein (`hall()`, `hallCore()`, `crystal()`), seine Formen stehen in Metern in `ironwork.ts`. `COAT` gibt jeder Fläche ihre Farbe nach Owen Jones, die weiße Randlinie zieht der Shader (`COATED` in `sandstone.ts`). Fensterglas und Kristall zeichnet `createCrystal` in `panes.ts`, ohne Tiefenvorlauf. Kleiner Schmuck (`TRIFLES` in `Blocks.ts`) wirft keinen Schatten. Das Aussehen heißt `MAYDAY`.
- Von schmalem Eisen und Holz rutscht Schutt ab (`PhysicsWorld.slipOff`, `physics.ledge`), auf Galerien bleibt er liegen.
- `StructuralGraph.resolve` rechnet nach einem kippenden Teil nur nach, was an ihm hing. Wer dort etwas schneller macht, vergleicht vorher und nachher die Ergebnisse aller Bauwerke.
- Preise ab einer Milliarde schreibt `format.price` kurz und aufgerundet.
- `BUILDERS` in `Simulation.ts` nennt die Bauteile je Bauwerk, `site.exit` das nächste Bauwerk, das schon im Dunst steht.
- Geräte zeichnet `src/view/Gear.ts` aus `gearShapes.ts`, `loaderShapes.ts` und `kit.ts` (ein Netz je Gerät, Farbe, Rauheit und Metall je Ecke), Feuer und Blitzlicht `src/view/Flames.ts`. Gerätefarben halten Abstand zu Orange.
- Splitter und Staub sind reine Optik und tragen keine Substanz.
- `support_below` ist der einzige Weg zum Boden, `lateral_tie` hält nur seitlich.
- Gelände, Rutschen und Parktor je Bauwerk stehen in `src/world/site.ts`. Beim Wechsel gibt `Session.dispose()` Rapier und `View.load()` Three.js frei.
- Säulen (`shaft`) geben als Ganzes nach: Nur eine Trommel knackt, die Säulen einer Reihe brechen nacheinander.
- Rapier-Ereignisse erst einsammeln, danach Körper ändern.
- Jeder sichtbare Text steht in `src/data/i18n.ts` auf Deutsch und Englisch.
- Verkleidung ist reine Optik: `src/view/ornament.ts` sagt je Bauteil, welche Formen aus `shapes.ts` und `sculpt.ts` es zeigt. Statik und Treffer rechnen weiter mit dem Quader. Was Formen verbiegt, steht im Vertexshader von `sandstone.ts` und gilt auch für Schatten und Tiefenvorlauf.
- Das Kassenhaus kleidet `src/view/pavilion.ts` ein: `outfit()` nennt die Formen je Bauteil, `core()` den Stoff seiner Bruchstücke. Putz, Ziegel, Holz und Lack stehen in `src/view/masonry.ts` und rechnen mit der Lage im Bauwerk (`aHome`, `BlockMesh.home`), damit der Verband über Blockgrenzen weiterläuft. Schutt und Splitter im Park mischt `debris()` in `Blocks.ts`.
- Das Aussehen je Bauwerk steht in `LOOKS` in `src/view/looks.ts`. Freigegeben sind seit dem 25.12.2026 `EVENING_PHOTO` für das Brandenburger Tor und `MORNING_PHOTO` für das Kassenhaus, seit dem 26.12.2026 `MAYDAY` für den Kristallpalast. `EVENING` und `MORNING` sind ihre Grundlage und das frühere Aussehen. `GREY` gilt für alles Weitere, an einem Hafenbecken mit weiterer Sicht (`wide()`). Neue Freigaben erteilt nur der Nutzer. Orange `#FF6B00` nur für Schwachstellen, Verkaufspunkte und Fadenkreuz, immer mit Symbol.
- Keinen Test schwächen, überspringen oder löschen, damit er grün wird.
- `EVENING_PHOTO` und `MORNING_PHOTO` nutzen CC0-Aufnahmen aus `src/view/photo/` (`photos.ts`, Herkunft in `docs/fotos.md`, höchstens 15 MB). Alles dafür steht hinter `look.photo` oder `#ifdef PHOTO`, das frühere Aussehen kommt ohne Aufnahmen aus. Weitere Downloads nur nach Zustimmung des Nutzers.
- Aufnahmen werden durch ihre mittlere Farbe geteilt, den Ton bestimmt weiter die Palette. `shoot()` steht hinter Bedingungen, damit der Shader nur liest, was zu sehen ist; ohne das kostet das Tor die Hälfte mehr.
- `src/view/Shade.ts` rechnet aus den stehenden Teilen, wie viel Himmel jeder Punkt sieht, und verteilt das auf mehrere Bilder. Laub steht in `plants.ts`, Bruchstein in `boulder.ts`, Staub um Haufen in `Carpet.ts`, der Handschuh in `glove.ts`.
- `Look.place` wählt die Umgebung: `platz` ist `src/view/City.ts`, `park` ist `src/view/Park.ts`, `hyde` ist `src/view/Hyde.ts` (Bäume in `hydePlan.ts`), alle erben von `Grounds.ts`. Boden (`ground.ts`) und Klänge (`banks.ts`) richten sich ebenfalls danach.
- Die Umgebung ist Kulisse ohne Statik und Kollision. Häuser und Bäume stehen in `cityPlan.ts` und `parkPlan.ts` außerhalb des Zauns, die Achse durch das Tor bleibt frei. Hindernisse kommen allein aus `site.props`, ihre Formen müssen dazu passen.
- Die sechs Figuren der Quadriga (`kind: 'figur'`) haben in `PhysicsWorld` reservierte Plätze unter `maxBodies`. Beim Aufschlag reißen sie vom Gebälk ab (`torn`), bleiben `figureRestSeconds` als Wrack liegen und werden dann zu Haufen. Kupfer ist nur Anzeige (`Heap.copper`), steht nicht im Spielstand und ändert keinen Preis.
- Die Staubwand folgt einer festen Kurve in `src/view/DustFront.ts`. `at(x, y, z)` sagt, wie dicht es dort staubt; Nebel, Himmel, Sonne und Klang richten sich danach. Sie gibt es nur im fertigen Aussehen (`look.finished`).
- `carry()` in `AudioEngine.ts` sagt, wie weit ein Klang trägt: gewöhnliche 5 m, eine berstende Scheibe `PANE_REACH`. Sonst geht sie in der Halle im Motor der Kipper unter.
- Alle Klänge stehen in `src/view/banks.ts` und werden beim Laden im Worker gerechnet, sonst steht das Bild beim ersten Klick. Zeitrafferbilder packt `still.worker.ts`.
- `src/view/Pace.ts` senkt die Auflösung, wenn die Grafik 60 FPS nicht hält, und nie wegen des Prozessors. Die Leinwand behält dabei ihre Größe: `crop()` zeichnet in einen Ausschnitt, den der Browser aufzieht. `setPixelRatio` im laufenden Spiel hält das Bild rund 67 ms an. Neue Materialien der Bühne brauchen `veil()` und müssen vor `View.warm()` in der Szene stehen, sonst ruckelt der erste Blick darauf. `warm()` stößt jeden Shader mit und ohne Blitzlicht vorab an, sonst übersetzt der Treiber sie nacheinander und der Wechsel zum Palast dauert neun statt vier Sekunden.
- Mit Aufnahmen baut `houseParts.ts` alles, was an den Häusern vorsteht (Gewände, Gesimse, Balkone, Markisen, Gauben), als ein Netz. `raster()` dort und der Shader in `facade.ts` rechnen dieselben Fensterachsen, wer eines ändert, ändert beide. Laterne und Bank stehen in `furniture.ts` und passen zu den Hindernissen in `site.props`.
- Rasen besteht nah am Spieler aus einzelnen Halmen (`turf.ts`), zwei Ringe wandern in Kachelschritten mit. Seine Maske muss zu der in `ground.ts` passen, `nearLawn` ist dieselbe Maske für den Prozessor.
- Schuttkegel werden je Haufen gemerkt (`Blocks.stack`), und solange sich an keinem Haufen etwas ändert, bleibt der ganze Schutt stehen (`Blocks.lies`). Mit Aufnahmen ist kein Brocken größer als `STONE` und kein Haufen höher als `CHEST`, wie viele Brocken ein Haufen bekommt, regeln `RATIONS`. Ein Brocken, in dem die Kamera steckte, schrumpft im Vertexshader. Lose Ziegel im Park haben ein eigenes Netz (`Blocks.bricks`). Was das Aussehen der Haufen neu beeinflusst, muss dort mitgezählt werden. Was über einen Säulenstumpf hinausragt, rollt an seinen Fuß (`Blocks.settle`), nur in der Anzeige: `Heap.pos` und Menge bleiben. Liegen mehr als `CASTING` Brocken da, werfen kleine keinen Schatten, sonst sprengt der Einsturz die 1,5 Millionen Dreiecke. `Heap.drop` ist nur Anzeige: Fallender Schutt verteilt sich über die Fallhöhe.
- `_legacy/` bleibt liegen und ist von allen Werkzeugen ausgeschlossen.

## Stand

Phase 1 ist gebaut und getestet, der Nutzer hat sie am 25.12.2026 abgenommen. Phase 2 ist am Brandenburger Tor gebaut: Licht, Sandstein, Bauteile samt Quadriga, Umgebung, Staubwand, Sturz und Ton, im Vollbild auf der Radeon 780M rund 60 FPS. Der Abnahmeclip liegt in `artifacts/phase2/einsturz.mp4` (nicht im Git). Der Nutzer hat Phase 2 am 25.12.2026 abgenommen. Bewusst offen geblieben sind die Reliefs am Tor (Friese, Attika) und Menschen auf dem Platz.

Phase 3 (Browser-Demo) ist begonnen: Material, Licht, Umgebung und Ton des Kassenhauses sind gebaut, vom Nutzer am 25.12.2026 freigegeben und im normalen Spiel aktiv. Veröffentlichung und Messung hat der Nutzer zurückgestellt. Es gibt acht Werkzeuge und 55 Knoten, darunter Sprengwaffen, Räumgerät, ein Radlader zum Selbstfahren, acht Meisterschaften und acht Synergien. Das Aussehen mit Aufnahmen hat der Nutzer am 25.12.2026 für beide Bauwerke freigegeben, es ist im normalen Spiel aktiv. Häuser, Laternen, Bänke, Gras und Schutt am Stumpf sind danach überarbeitet und vom Nutzer am 25.12.2026 freigegeben worden. Der Leuchtturm von Alexandria ist als drittes Bauwerk in Grau spielbar, sein Aussehen fehlt noch. Der Kristallpalast ist das vierte Bauwerk: das Querschiff in wahrer Größe, der Rest als Kulisse, mit singendem Glas, Muldenkippern und sieben neuen Knoten. Sein Aussehen (`MAYDAY`: Glas, Farben nach Owen Jones, Hyde Park) hat der Nutzer am 26.12.2026 freigegeben, es ist im normalen Spiel aktiv. Der Leuchtturm bleibt auf seinen Wunsch vorerst grau. Das Spiel steht seit dem 26.12.2026 öffentlich auf GitHub Pages. Das Kolosseum ist als fünftes Bauwerk in Grau spielbar, mit Bogenschub, Abbruchbagger und fünf neuen Knoten. Sein Aussehen fehlt noch und braucht die Freigabe des Nutzers. Seit dem 28.12.2026 zahlen Einstürze sofort, Schutt lässt sich zerschlagen, und eine Kette mit Rekord je Bauwerk belohnt schnelle Folgen. Weitere Bauwerke der Menschheitsgeschichte sind gewünscht.
