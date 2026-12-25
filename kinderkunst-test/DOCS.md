# Kinderkunst (Test)

Testkanal der Kinderkunst-App. **Bitte nur erfundene Testdaten verwenden** – das echte Archiv kommt in ein eigenes Add-on „Kinderkunst“.

## Öffnen

Nach dem Start erscheint „Kinderkunst Test“ in der Seitenleiste von Home Assistant, in der Companion-App ebenso. Die Anmeldung läuft über euer Home-Assistant-Konto, es gibt kein zweites Passwort.

## Technik-Test

Unter „Technik-Test“ (oder über das Zahnrad) prüft ihr:

1. Fotos über Kamera und Galerie hochladen, auch mehrere große auf einmal
2. Mikrofon: Aufnahme, Abspielen, Speichern
3. Live-Kamera
4. Wer angemeldet ist und wie viel Speicher frei ist

## Daten und Backup

Datenbank und Fotos liegen im Datenordner dieses Add-ons und sind Teil des Home-Assistant-Backups. Für das Backup wird das Add-on kurz angehalten.

## Kopie auf der NAS (NAS-Export)

Im Testkanal ist der Export **ausgeschaltet**, damit keine Testbilder auf dem Bilderrahmen landen. Zum Ausprobieren bitte einen eigenen Ordner verwenden, nicht den des echten Add-ons.

Auf der NAS liegen dann `kinderkunst.json` (Verzeichnis), `Anzeige/` (Bilder, wie ihr sie in der App seht) und `Originale/`. Der digitale Bilderrahmen liest diesen Ordner. Tonaufnahmen und Albumseiten sind nicht dabei, das Home-Assistant-Backup bleibt also wichtig.

**Einrichten:**

1. Auf der NAS einen Ordner für die Kinderkunst anlegen und darin die Unterordner `Anzeige` und `Originale`. Fehlen sie, schreibt die App nichts.
2. Einstellungen → System → Speicher → „Speicher hinzufügen“: Name `kinderkunst_test`, Verwendung „Freigabe“, dazu Server, Freigabe und Anmeldung der NAS.
3. In diesem Add-on unter „Konfiguration“ bei `nas_ordner` `/share/kinderkunst_test` eintragen und das Add-on neu starten.

Exportiert wird beim Start, etwa 30 Sekunden nach jeder Änderung und einmal am Tag. Im Protokoll steht, wie viele Werke auf der NAS liegen. Gelöschte Kunstwerke verschwinden sofort aus dem Verzeichnis, ihre Dateien nach 90 Tagen. Leeres Feld = kein Export.

## Neue Version holen

Gibt es eine neue Version, zeigt Home Assistant beim Add-on ein **Update** an. Was neu ist, steht in den Release-Notizen („Änderungen“). Die Versionsnummer ist das Datum mit Uhrzeit, z. B. `2026.11.26.0748`.

## Über dieses Add-on

Privates Familienprojekt, nicht für die Öffentlichkeit bestimmt. Entwickelt großteils mit dem KI-Assistenten Claude (Anthropic); jede Änderung prüft ein Mensch. In der App selbst steckt keine KI: Fotos und Aufnahmen verlassen den Home-Assistant-Rechner nicht, solange der NAS-Export aus ist.
