# Pixel Place

Eine gemeinsame Pixel-Leinwand im Stil von r/place: 2000 × 1000 Pixel, 16 Farben, jede Minute ein Pixel pro Person.

- Weit herausgezoomt zoomt ein Klick hinein; danach wählt Klicken/Tippen einen Pixel, Farbe aussuchen, **Pixel setzen**.
- Mausrad oder zwei Finger zum Zoomen, Ziehen zum Verschieben.
- Tastatur: Pfeiltasten bewegen die Auswahl, Enter setzt, Esc hebt die Auswahl auf, +/− zoomt.
- Oben rechts: wie viele Leute gerade online sind und wie viele Pixel insgesamt gesetzt wurden.

Die Seite ist rein statisch (GitHub Pages). Damit alle dieselbe Leinwand sehen, speichert sie die Pixel in einer **Firebase Realtime Database** (kostenlos). Ohne Firebase läuft sie im Demo-Modus (nur lokal).

## Online-Speicher einrichten (bereits erledigt – nur für ein neues Projekt nötig)

1. Auf <https://console.firebase.google.com> ein neues Projekt anlegen (Google Analytics kann aus bleiben).
2. **Build → Authentication → Get started → Sign-in method → Anonymous** aktivieren.
3. **Build → Realtime Database → Create database** (Standort z. B. `europe-west1`, „Start in locked mode“).
   Im Tab **Rules** den Inhalt von [`database.rules.json`](database.rules.json) einfügen und **Publish** klicken.
4. **Projekteinstellungen (Zahnrad) → Allgemein → Meine Apps → Web-App (`</>`) hinzufügen**.
   Das angezeigte `firebaseConfig`-Objekt in [`firebase-config.js`](firebase-config.js) eintragen (statt `null`) – inklusive `databaseURL`.
5. Committen und pushen – fertig.

Die Firebase-Web-Konfiguration ist kein Geheimnis; der Schutz kommt aus den Datenbank-Regeln.

## Was die Regeln absichern

- Jeder darf die Leinwand lesen.
- Schreiben nur angemeldet (anonym) und nur ein Pixel pro Schreibvorgang.
- Der Server prüft die 1-Minuten-Wartezeit selbst (Serverzeit), er lässt sich also nicht im Browser austricksen.
- Nur Farben 0–15 und Koordinaten x 0–1999, y 0–999 sind erlaubt.

Der Timer liegt nicht im Browser, sondern in der Datenbank (`cooldowns/<Nutzer-ID>`, Serverzeit). Wer seine Browserdaten löscht, bekommt aber eine neue anonyme Kennung und damit einen neuen Timer. Dagegen hilft ein IP-Limit (Firebase → Authentication → Einstellungen → **Registrierungskontingent**), das neue Konten pro Stunde und IP-Adresse begrenzt. **Zurzeit ist es aus** (Firebase-Standard: 100 pro Stunde). Eine Änderung gilt höchstens 7 Tage am Stück. Wird ein Besucher dadurch blockiert, zeigt die Seite die Leinwand im **Nur-ansehen-Modus**.

## Verbotene Symbole

[`moderation.js`](moderation.js) erkennt Hakenkreuze – in beiden Drehrichtungen, gerade und um 45° gedreht, dünn oder dick, ein- oder mehrfarbig, auch als weiße Aussparung in einer Fläche.

- **Vorher:** Ein Pixel, der ein Hakenkreuz vervollständigen würde, wird nicht gesetzt (die Wartezeit wird nicht verbraucht).
- **Nachher:** Kommt trotzdem eins auf die Leinwand (z. B. über einen Trick an der Seite vorbei), zeigt jeder Browser es sofort weiß an. In der Datenbank bleibt es gespeichert, aber niemand sieht es.

Grenzen: Die Erkennung läuft im Browser (Firebase kann im kostenlosen Tarif keinen eigenen Code auf dem Server ausführen). Sie prüft zusammenhängende Formen bis 120 × 120 Pixel. Sehr kleine schräge Symbole (unter ca. 13 × 13), Symbole, die mit anderen Zeichnungen in derselben Farbe verbunden sind, oder absichtlich zerstückelte Varianten können durchrutschen.
Andere Symbole (z. B. SS-Runen) werden nicht automatisch erkannt, weil sie sich zu sehr mit normalen Buchstaben überschneiden.

## Admin-Radierer

Für alles, was die Automatik nicht erwischt:

1. Seite mit `?admin` öffnen: <https://pixelplace-live.github.io/?admin>
2. **Mit Google anmelden**.
3. **Radierer einschalten**, ein Rechteck über den Bereich ziehen, **Löschen** bestätigen (höchstens 300 × 300 Pixel auf einmal). Der Bereich wird bei allen sofort weiß.

Wer Admin ist, steht in der Datenbank unter `admins/<Nutzer-ID>: true`. Diese Liste lässt sich nur in der Firebase-Konsole ändern (Realtime Database → Daten). Die Nutzer-ID zeigt das Admin-Fenster an, solange man noch keine Rechte hat; man findet sie auch unter Authentication → Nutzer.

Als Admin setzt ein **Doppelklick** (am Handy Doppeltippen) einen Pixel sofort in der gewählten Farbe.

Die Datenbank-Regeln erlauben das Löschen von Pixeln nur Konten aus dieser Liste. Admins haben außerdem **keine Wartezeit** beim Setzen von Pixeln (auch das prüfen die Regeln); die Erkennung verbotener Symbole gilt aber auch für sie.
