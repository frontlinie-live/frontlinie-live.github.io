# Frontlinie 1939

Online-Strategiespiel im Zweiten Weltkrieg im Browser, live auf <https://pixelplace-live.github.io>.

- **Lobbys mit Gruppencode:** Wer ein Spiel erstellt, bekommt einen 5-stelligen Code. Freunde treten mit dem Code (oder dem Link `?code=…`) bei und spielen auf ihrer eigenen Karte.
- **Weltkarte vom 1. September 1939** mit rund 1.200 Provinzen (benannt nach echten Städten) und 85 Meereszonen.
- **7 Großmächte** spielbar (Deutsches Reich, Großbritannien, Frankreich, Sowjetunion, USA, Japan, Italien). Alle anderen Länder sind da und werden vom Computer gespielt – man kann sie erobern, mit ihnen handeln, ihnen Durchmarsch abringen oder sie in die eigene Fraktion holen.
- **Echtzeit mit Pause**, 5 Geschwindigkeiten (4 s bis 0,2 s pro Spieltag). Zeitlimit einstellbar (unbegrenzt, bis 1942/45/48 oder 30 Min.–3 Std.).
- **Einheiten in Stufen I–IV:** Infanterie, Gebirgsjäger, Mot. Infanterie, Artillerie, Panzer · Jäger, Sturzkampfbomber, Bomber · U-Boote, Zerstörer, Kreuzer, Schlachtschiffe, Flugzeugträger · Atombombe.
- **Kämpfe dauern Tage:** Stärke und Organisation, Angriff gegen Verteidigung/Durchbruch, Panzerung gegen Durchschlag, Gelände, Festungen, Eingraben, Luftherrschaft, Versorgung, Öl. Wer keine Organisation mehr hat, zieht sich zurück; eingekesselte Divisionen werden vernichtet.
- **Wirtschaft:** Geld, Öl, Stahl, Personal, Industrie-/Rüstungsfabriken, Werften, Festungen, Flak, Mobilmachungsgesetze, Forschung (über 60 Technologien), Handel zwischen allen Ländern, U-Boot-Krieg gegen Konvois.
- **Diplomatie:** Kriegserklärung, Fraktionen, Frieden (Grenzen wie vorher / besetztes Land abtreten), Garantien, Geldgeschenke.
- **Übungsmodus** ohne Internet gegen den Computer.

## Technik

Statische Seite (GitHub Pages) + **Firebase Realtime Database** (Projekt `pixel-place-4eff8`, anonyme Anmeldung).
Der Browser des Hosts rechnet die Simulation (`js/sim.js`, `js/ai.js`) und schreibt nur die Änderungen nach `f39/g/<CODE>/s`. Alle anderen spiegeln diesen Stand und schicken Befehle nach `f39/g/<CODE>/cmd`. Fällt der Host aus, übernimmt automatisch der Spieler, der am längsten dabei ist.

Die Datenbankregeln stehen in [`database.rules.json`](database.rules.json) und müssen in der Firebase-Konsole (Realtime Database → Regeln) veröffentlicht werden.

Nach Code-Änderungen die `?v=`-Nummern in `index.html` und in allen `import`-Zeilen unter `js/` erhöhen.

## Karte neu bauen

```bash
python3 -m venv venv && ./venv/bin/pip install shapely numpy scipy pillow
./venv/bin/python -I tools/build_map.py <rohdaten-ordner> data/map.json
```

Rohdaten: `world_1938.geojson` aus [historical-basemaps](https://github.com/aourednik/historical-basemaps) (GPL-3.0), `ne_10m_populated_places_simple.geojson` und `ne_50m_geography_regions_polys.geojson` aus [Natural Earth](https://www.naturalearthdata.com/) (gemeinfrei).

## Lizenz

Kartendaten abgeleitet von historical-basemaps (GPL-3.0); daher steht dieses Projekt ebenfalls unter GPL-3.0.
