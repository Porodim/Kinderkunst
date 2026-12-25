// Liest die Einstellungen aus Umgebungsvariablen. Im Add-on setzt das Dockerfile sie,
// lokal gelten die Vorgaben unten.
import fs from 'node:fs';
import path from 'node:path';

// Einstellungen aus der Add-on-Seite in Home Assistant. Der Supervisor legt sie als options.json in den Datenordner.
function ladeOptionen(datenDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(datenDir, 'options.json'), 'utf8')) || {};
  } catch {
    return {};
  }
}

export function ladeKonfiguration(env = process.env) {
  const datenDir = path.resolve(env.DATEN_DIR || './daten');
  return Object.freeze({
    host: env.HOST || '0.0.0.0',
    port: Number(env.PORT || 8099),
    // Hier liegen Datenbank und Dateien. Im Add-on ist das /data (Teil des HA-Backups).
    datenDir,
    // Ordner auf der NAS für den Export aller Werke (nas-export.js), leer = aus.
    nasOrdner: String(env.NAS_ORDNER ?? ladeOptionen(datenDir).nas_ordner ?? '').trim(),
    // "test", "echt" oder "entwicklung"; wird in der Oberfläche angezeigt.
    kanal: env.KANAL || 'entwicklung',
    // 1 = nur Anfragen vom Home-Assistant-Supervisor (Ingress) annehmen.
    nurIngress: env.NUR_INGRESS === '1',
    // Nur lokal: Benutzername, wenn keine Ingress-Kopfzeilen ankommen.
    devBenutzer: env.DEV_BENUTZER || '',
    maxBildBytes: Number(env.MAX_BILD_MB || 60) * 1024 * 1024,
    maxAudioBytes: Number(env.MAX_AUDIO_MB || 25) * 1024 * 1024,
  });
}
