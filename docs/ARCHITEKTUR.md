# Kinderkunst – Architektur, Betrieb und Deployment

| | |
|---|---|
| **Stand** | 24.11.2026 |
| **Status** | Entscheidungen A1–A8 sind getroffen (A7 und A8 am 24.11.2026 nach M0). |

Dieses Dokument regelt, **wie** die App betrieben wird. Was sie können soll, steht in `ANFORDERUNGEN.md`.

## Entscheidungen

| # | Entscheidung | Begründung |
|---|---|---|
| A1 | Die App ist ein **normaler Docker-Container**. Das Home-Assistant-Add-on ist nur eine Hülle darum (V-03). | Später ohne Umbau auch auf einem anderen Server lauffähig. |
| A2 | Betrieb als **Home-Assistant-Add-on** mit **Ingress**. Anmeldung über den HA-Benutzer, kein zweites Passwort (R-03). | Beide Eltern haben schon HA-Zugang. Die Benutzerkennung wird aus den Ingress-Headern gelesen; **die genauen Header beim Bau prüfen**, nicht annehmen. |
| A3 | **Speicher:** SQLite für Metadaten, Dateien (Originale, Vorschauen, Audio) in einem Ordner im Add-on-Datenverzeichnis. Dateiablage hinter einer Schnittstelle (V-04). | Beides liegt automatisch im HA-Backup (B-07, B-08). Keine Fremd-Cloud (N-04). |
| A4 | **Ein Add-on „Kinderkunst“** mit dem echten Archiv (Entscheidung des Entwicklers 25.12.2026). Es ist das umbenannte frühere „Kinderkunst (Test)“ und behält dessen Kennung `kinderkunst_test`, weil daran der Datenordner hängt. Bis dahin waren zwei Kanäle geplant. | Die Familie nutzt nur eine App, und ihre Bilder lagen schon im Test-Add-on. Ausprobiert wird in der Vorschau, vor Updates schützt das Home-Assistant-Backup. |
| A5 | **Fernzugriff** über den vorhandenen Cloudflare-Zugang, wie bei den bisherigen Add-ons. | Vorhanden und erprobt. HTTPS ist damit gegeben, was für das Mikrofon Pflicht ist (N-02). |
| A6 | **Das Repo ist die Quelle der Wahrheit.** Änderungen auf `main` bzw. per Pull Request, von dort wird auf HA ausgerollt. Release-Notizen in `CHANGELOG.md`. | Nachvollziehbar, und die Weiterarbeit braucht keine lokale Entwicklungsumgebung. |
| A7 | **Tech-Stack:** Node.js (LTS) im Container. Server mit den eingebauten Modulen `node:http` und `node:sqlite`, vorerst **ohne Fremdpakete**. Bilder ab M2 mit **sharp**, Seiten-Export ab M6 mit **@napi-rs/canvas**. Oberfläche Vanilla-JS mit ES-Modulen, **kein Build-Schritt**. Details `REVIEW-ALT.md` Abschnitt 6. Freigegeben 24.11.2026. | Alte Bild- und Seitenlogik ist JavaScript und wird wiederverwendet; ein Code für Vorschau und Druck. Eingebaute Module statt Fastify/better-sqlite3: weniger Abhängigkeiten, schlanker auf dem Pi. |
| A9 | **Oberfläche:** Das Kinderkunst-Atelier der Nutzerin (alte App, `app/atelier/`) ist die App. Sie speichert über `speicher.js` auf dem Server (Zustand als JSON in SQLite mit Revision, Bilder und Originale als Dateien). Die in M2 neu gebaute Oberfläche ruht. Entscheidung der Nutzerin am 25.11.2026, Speicherung nach A5. | Die Nutzerin will ihre gewohnte, einfache App behalten; der Entwickler wollte gemeinsamen Speicher auf Home Assistant. Beides ist so erfüllt. Datenmodell mit Werken/Storys (Migration 002) bleibt für später erhalten. |
| A8 | **HA-Rechner:** Raspberry Pi (vermutlich Pi 5), also Architektur `aarch64`; `amd64` wird zusätzlich unterstützt. **Bau:** Das Add-on baut auf dem HA-Rechner; sein Dockerfile holt den Code per `git clone` aus diesem Repo (Branch über `ARG QUELLE_REF` im Dockerfile; `build.yaml` ist seit Supervisor 2026.04 veraltet und entfällt). | Kein Container-Register und keine GitHub Actions nötig. Funktioniert nur, solange das Repo öffentlich ist; wird es privat, auf ein fertiges Image (GitHub Actions + ghcr.io) umstellen. |
| A10 | **NAS-Export** (B-13, Wunsch des Entwicklers 25.12.2026): `server/nas-export.js` schreibt alle Werke in den Ordner aus der Add-on-Option `nas_ordner` (Home-Assistant-Netzwerkspeicher unter `/share`). Format 1: `kinderkunst.json`, `Anzeige/`, `Originale/`. Quelle ist der Zustand des Ateliers. | Sicherungskopie außerhalb des HA-Rechners im eigenen Heimnetz, und der digitale Bilderrahmen kann die Werke zeigen, ohne die App zu kennen. Das Format liest auch der Rahmen, Änderungen daran nur gemeinsam. |

## Randbedingungen an den Tech-Stack (A7)

- Läuft in einem Docker-Container auf dem HA-Rechner (ressourcenschonend).
- Bildverarbeitung **auf dem Server**: EXIF-Ausrichtung, Vorschaubilder, Hash, später Export in 300 dpi (B-02 bis B-05, B-12).
- Mehrere gleichzeitige Nutzer auf einer Datenbank (R-01).
- Audioaufnahme im Browser, Ablage als Datei (B-11).
- **Wartbar in kleinen Schritten:** viele kleine Dateien statt einer großen, keine exotischen Werkzeuge. Weiterentwickelt wird auch mit Claude bei begrenztem Kontingent.
- Der Look der alten App (Papeterie, Aquarell, Schriften) bleibt erhalten.

## Wichtige Frühtests (M1)

Diese Punkte entscheiden über die Machbarkeit und werden **vor** dem Ausbau getestet:

1. **Kamera und Mikrofon in der HA-App (Android)**: Funktioniert der Zugriff innerhalb von Ingress in der Companion-App? Falls nicht: Fallback über den Browser mit der Cloudflare-Adresse, und für Fotos ein Datei-Upload mit direktem Kamerazugriff.
2. **Große Uploads** (mehrere Fotos à 4 MB und mehr) über Ingress und Cloudflare: Gibt es Größen- oder Zeitlimits?
3. **Zwei Benutzer gleichzeitig** (er und sie) auf demselben Bestand.
4. **Backup und Wiederherstellung** eines Add-on-Datenordners samt Bildern.

## Installation auf Home Assistant (entschieden 24.11.2026)

- Der Entwickler installiert das Add-on **manuell über dieses Repo** (als Add-on-Repository in Home Assistant hinzufügen).
- **Ob Home Assistant ein privates Repo lesen kann, ist ungeklärt.** Bis das geklärt ist, wird das Repo bei Bedarf **vorübergehend öffentlich** gestellt. Sobald der Weg läuft, geht es wieder auf privat, falls das technisch möglich ist.
- **Folge für alle:** Das Repo muss jederzeit öffentlichkeitstauglich sein. **Keine Kinderfotos, Kindernamen, Geburtsdaten, Audioaufnahmen, Backups oder andere persönliche Daten im Repo, auch nicht im Verlauf.** Details und Prüfschritte stehen in `CLAUDE.md`.
- Stand der Prüfung (24.11.2026): `alt/` enthält nur Sticker- und Hintergrundgrafiken (185 eingebettete WebP-Bilder, je unter 12 KB) und keine Fotos oder Namen. Die Screenshots der alten App liegen **nicht** im Repo und bleiben draußen.
- Die echten Daten liegen nur im Datenordner des Add-ons auf dem HA-Rechner (A3), nie im Repo. Dafür sorgt `.gitignore`.

## Offene Punkte (Entwickler klärt)

- **Privat oder öffentlich?** Ausprobieren, ob HA das private Repo lesen kann. Falls nicht: temporär öffentlich (siehe oben). Den bewährten Weg der bisherigen Add-ons hier festhalten.
- ~~**Versionierung:**~~ Umgesetzt am 26.11.2026 auf Wunsch der Nutzerin: Datumsstempel `JJJJ.MM.TT.HHMM` mit Release-Notizen für Home Assistant (`werkzeuge/version-setzen.mjs`, `kinderkunst*/CHANGELOG.md`). Bestätigung durch den Entwickler mit PR #2.
- ~~Automatischer Build oder Bau auf dem HA-Rechner?~~ Entschieden: Bau auf dem HA-Rechner (A8).

## Repository-Zielstruktur (Vorschlag, in M1 anpassen)

```
kinderkunst/
├─ CLAUDE.md · README.md · PROJEKT.md · CHANGELOG.md
├─ docs/             Anforderungen, Architektur, Review der alten App
├─ alt/              alte App, unverändert
├─ app/              Anwendung (Backend, Frontend, Dockerfile)
│  └─ testdaten/     erfundene Beispieldaten für Tests
└─ addon/            Home-Assistant-Hülle (Konfiguration, Symbole, Übersetzungen)
```
