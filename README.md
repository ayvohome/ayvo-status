# Ayvo Status: status.ayvo-home.eu

Zeigt, ob die Dienste von Ayvo erreichbar sind. Die Seite liegt bei GitHub Pages und nicht auf dem Ayvo-Server. So bleibt sie auch bei einem Ausfall erreichbar. **Dieses Repository deshalb nicht in der Server-Verwaltung verbinden.**

## So funktioniert es

- `public/`: die Seite. Jeder Push auf `main` veröffentlicht sie (`.github/workflows/seite.yml`).
- `monitor/check.mjs`: prüft alle Dienste von außen, alle 5 Minuten (`.github/workflows/messen.yml`). Den Takt gibt der Ayvo-Server (Bot, `STATUS_GITHUB_TOKEN`), weil GitHub geplante Abläufe oft stundenlang auslässt. Bleibt der Anstoß 7 Minuten aus, startet die Wache im selben Ablauf die nächste Messung. So wird auch gemessen, wenn der Server ausfällt. Von Hand: Actions, Messen, Run workflow. Ein Dienst gilt nach drei Fehlversuchen als gestört.
- Branch `data`: die Messwerte der letzten 90 Tage und der letzten 24 Stunden (Umschalter Täglich und Stündlich). Er wird bei jeder Messung überschrieben, bitte nicht von Hand ändern.
- Sind die Werte älter als 20 Minuten, sagt die Seite das und zeigt kein Grün mehr.

Geprüft wird, ob ein Dienst antwortet, nicht jede einzelne Funktion darin.

## Dienst hinzufügen

Eintrag in `public/dienste.json` ergänzen: `check` ist die geprüfte Adresse, `ok` sind die Antwortcodes, die als erreichbar gelten.

## Meldung veröffentlichen

Im Panel auf websites.ayvo-home.eu unter „Status-Meldungen“. Die Messung holt sie ab und legt sie im Branch `data` neben die Messwerte, deshalb bleiben sie auch bei einem Ausfall des Servers stehen.

Ist das Panel selbst nicht erreichbar: `public/meldungen.json` direkt auf GitHub bearbeiten. Nach etwa einer Minute steht sie auf der Seite:

```json
[
  {
    "titel": "Zahlungen im Shop schlagen fehl",
    "stand": "behebung",
    "schritte": [
      { "zeit": "2026-12-26T13:25:00+01:00", "text": "Wir sehen Fehler beim Bezahlen und suchen die Ursache." }
    ]
  }
]
```

`stand` ist `pruefung`, `behebung`, `beobachtung`, `geplant` oder `erledigt`. Erledigte Meldungen verschwinden drei Tage nach dem letzten Schritt. Ohne Meldungen steht in der Datei `[]`.

## Testen

```sh
node monitor/test.mjs
node monitor/check.mjs public/status.json
npx serve public
```

`public/status.json` ist nur für den lokalen Test und wird nicht hochgeladen.
