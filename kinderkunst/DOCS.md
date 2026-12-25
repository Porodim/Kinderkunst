# Kinderkunst

Das Archiv für die Kunstwerke eurer Kinder: Fotos, Entstehungsdatum, Alter, Geschichten als Text und Tonaufnahme, Tags.

Das Add-on hieß früher „Kinderkunst (Test)“. Es ist dasselbe, alle Bilder und Alben sind geblieben.

## Öffnen

„Kinderkunst“ in der Seitenleiste von Home Assistant, auch in der Companion-App. Angemeldet seid ihr über euer Home-Assistant-Konto.

## Technik-Test

Unter der Adresse der App mit dem Zusatz `/technik` prüft ihr Hochladen, Mikrofon, Kamera, Anmeldung und freien Speicher.

## Daten und Backup

Datenbank, Fotos und Tonaufnahmen liegen im Datenordner dieses Add-ons auf dem Home-Assistant-Rechner und verlassen ihn nicht, außer als Kopie auf eure eigene NAS (siehe unten). Sie sind Teil des Home-Assistant-Backups; dafür wird das Add-on kurz angehalten. **Bitte regelmäßige Backups einrichten** (Einstellungen → System → Backups), am besten zusätzlich auf ein anderes Gerät oder Laufwerk.

## Kopie auf der NAS (NAS-Export)

Alle Kunstwerke werden zusätzlich auf eurer NAS abgelegt, als Sicherungskopie und für den digitalen Bilderrahmen.

Auf der NAS liegen dann `kinderkunst.json` (Verzeichnis), `Anzeige/` (Bilder, wie ihr sie in der App seht) und `Originale/`. Der digitale Bilderrahmen liest diesen Ordner. Tonaufnahmen und Albumseiten sind nicht dabei, das Home-Assistant-Backup bleibt also wichtig.

**Einrichten:**

1. Auf der NAS einen Ordner für die Kinderkunst anlegen und darin die Unterordner `Anzeige` und `Originale`. Fehlen sie, schreibt die App nichts.
2. Einstellungen → System → Speicher → „Speicher hinzufügen“: Name `kinderkunst`, Verwendung „Freigabe“, dazu Server, Freigabe und Anmeldung der NAS.
3. In diesem Add-on unter „Konfiguration“ bei `nas_ordner` `/share/kinderkunst` eintragen (das ist hier voreingestellt) und das Add-on neu starten.

Exportiert wird beim Start, etwa 30 Sekunden nach jeder Änderung und einmal am Tag. Im Protokoll steht, wie viele Werke auf der NAS liegen. Gelöschte Kunstwerke verschwinden sofort aus dem Verzeichnis, ihre Dateien nach 90 Tagen. Leeres Feld = kein Export.

## Neue Version holen

Gibt es eine neue Version, zeigt Home Assistant beim Add-on ein **Update** an. Was neu ist, steht in den Release-Notizen („Änderungen“). Die Versionsnummer ist das Datum mit Uhrzeit, z. B. `2026.11.26.0748`.

## Über dieses Add-on

Privates Familienprojekt, nicht für die Öffentlichkeit bestimmt. Entwickelt großteils mit dem KI-Assistenten Claude (Anthropic); jede Änderung prüft ein Mensch. In der App selbst steckt keine KI: Fotos gehen höchstens als Kopie auf eure eigene NAS, Aufnahmen verlassen den Home-Assistant-Rechner nicht.
