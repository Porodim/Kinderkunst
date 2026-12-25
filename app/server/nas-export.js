// NAS-Export (B-13): legt alle Kunstwerke zusätzlich in einem Ordner auf der NAS ab, als Sicherungskopie und
// für den digitalen Bilderrahmen. Nur in eine Richtung, die App liest von dort nie Werke zurück.
//   <Ordner>/kinderkunst.json          Verzeichnis aller Werke (wird zuletzt geschrieben)
//   <Ordner>/Anzeige/<id>.jpg          das Bild, wie man es in der App sieht
//   <Ordner>/Originale/<id>.<endung>   unverändertes Original
// Die Unterordner legt der Export nicht selbst an: Fehlen sie, ist die NAS nicht eingebunden, und es wird nichts
// geschrieben. Welche Dateien er angelegt hat, steht in nas-export.json im Datenordner; nur diese löscht er wieder.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { alter } from '../web/js/alter.js';

const FAMILIE = 1;
const TAG = 24 * 60 * 60 * 1000;
const AUFHEBEN_MS = 90 * TAG; // so lange bleiben Dateien gelöschter Werke auf der NAS
const SAMMELN_MS = 30 * 1000;
const NOCHMAL_MS = 10 * 60 * 1000;
const START_MS = 5 * 1000;

let sharp = null;
try {
  sharp = (await import('sharp')).default;
} catch {
  sharp = null;
}

// "5 Jahre", unter zwei Jahren "18 Monate", im ersten Monat "12 Tage"; leer, wenn etwas fehlt.
export function alterText(geburtsdatum, datum) {
  const a = datum ? alter(geburtsdatum, datum) : null;
  if (!a) return '';
  if (a.jahre >= 2) return `${a.jahre} Jahre`;
  const monate = a.jahre * 12 + a.monate;
  if (monate) return `${monate} ${monate === 1 ? 'Monat' : 'Monate'}`;
  return `${a.tage} ${a.tage === 1 ? 'Tag' : 'Tage'}`;
}

// Dateiname aus der Werk-ID. Die NAS unterscheidet nicht zwischen Groß- und Kleinschreibung.
export function dateiname(id) {
  const text = String(id);
  if (/^[a-z0-9_-]{1,80}$/.test(text)) return text;
  return `w-${crypto.createHash('sha256').update(text).digest('hex').slice(0, 20)}`;
}

// Unbearbeitete Werke zeigt der Export aus src (1800 px), denn out hat nur 900 px.
function istBearbeitet(edit) {
  return Object.entries(edit || {}).some(([k, v]) => (k === 'zoom' ? v !== 1 : Boolean(v)));
}

function mediumId(adresse) {
  const treffer = /^api\/medien\/(\d+)\/datei$/.exec(adresse || '');
  return treffer ? Number(treffer[1]) : null;
}

async function istOrdner(pfad) {
  try {
    return (await fsp.stat(pfad)).isDirectory();
  } catch {
    return false;
  }
}

async function groesseVon(pfad) {
  try {
    return (await fsp.stat(pfad)).size;
  } catch (fehler) {
    if (fehler.code === 'ENOENT') return null;
    throw fehler;
  }
}

// Erst unter vorläufigem Namen schreiben, dann umbenennen: Der Rahmen liest nie eine halbe Datei.
async function schreibeSicher(ziel, schreibe) {
  const tmp = path.join(path.dirname(ziel), `.${path.basename(ziel)}.teil`);
  try {
    await schreibe(tmp);
    await fsp.rename(tmp, ziel);
  } catch (fehler) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw fehler;
  }
}

export function erzeugeNasExport({ db, ablage, konfiguration }, { jetzt = () => Date.now(), sammelnMs = SAMMELN_MS, startMs = START_MS } = {}) {
  const ziel = konfiguration.nasOrdner ? path.resolve(konfiguration.nasOrdner) : '';
  const merkDatei = path.join(konfiguration.datenDir, 'nas-export.json');
  const liesZustand = db.prepare('SELECT daten FROM atelier_zustand WHERE familie_id = ?');
  const liesMedium = db.prepare('SELECT datei, mime, sha256, groesse FROM medium WHERE familie_id = ? AND id = ? AND geloescht_am IS NULL');
  const stand = { aktiv: Boolean(ziel), zuletzt: null, werke: 0, fehler: null };
  let zeitgeber = null;
  let faellig = 0;
  let laufend = null;
  let nochmal = false;
  let beendet = false;

  // Jede Meldung nur einmal, bis sich etwas ändert. Ohne Namen und Titel.
  function melde(fehler) {
    if (stand.fehler !== fehler) console.warn(`NAS-Export: ${fehler}`);
    stand.fehler = fehler;
  }

  // Höchstens ein Lauf ist geplant, der frühere Zeitpunkt gewinnt.
  function plane(ms) {
    const wann = Date.now() + ms;
    if (!ziel || beendet || (zeitgeber && faellig <= wann)) return;
    clearTimeout(zeitgeber);
    faellig = wann;
    zeitgeber = setTimeout(() => {
      zeitgeber = null;
      abgleichen();
    }, ms);
    zeitgeber.unref();
  }

  async function liesGemerktes() {
    try {
      const m = JSON.parse(await fsp.readFile(merkDatei, 'utf8'));
      return { werke: Number(m.werke) || 0, dateien: new Map(Object.entries(m.dateien || {})) };
    } catch (fehler) {
      if (fehler.code !== 'ENOENT') console.warn('NAS-Export: Merkliste nicht lesbar, sie wird neu aufgebaut.');
      return { werke: 0, dateien: new Map() };
    }
  }
  async function merke({ werke, dateien }) {
    const text = JSON.stringify({ werke, dateien: Object.fromEntries(dateien) });
    await schreibeSicher(merkDatei, (tmp) => fsp.writeFile(tmp, text));
  }

  // Liest alles aus der Datenbank, bevor die erste Datei geschrieben wird.
  function liesWerke() {
    const zeile = liesZustand.get(FAMILIE);
    if (!zeile) return null;
    const zustand = JSON.parse(zeile.daten);
    if (!Array.isArray(zustand.photos) || !Array.isArray(zustand.kids)) throw new Error('Zustand unvollständig');
    const kinder = new Map(zustand.kids.map((k) => [k.id, k]));
    const medium = (id) => (id ? liesMedium.get(FAMILIE, id) || null : null);
    const werke = zustand.photos.filter((p) => p && p.id && !p.trash).map((p) => {
      const kind = kinder.get(p.kid) || {};
      const src = medium(mediumId(p.src));
      const out = medium(mediumId(p.out));
      return {
        id: String(p.id).slice(0, 80),
        name: dateiname(p.id),
        titel: String(p.title || '').trim(),
        kind: String(kind.name || '').trim(),
        alter: alterText(kind.bd, p.date),
        datum: /^\d{4}(-\d{2}){0,2}$/.test(p.date || '') ? p.date : '',
        anzeige: (istBearbeitet(p.edit) ? out || src : src || out),
        original: medium(Number(p.orig) || null) || src,
      };
    });
    return { werke, leer: zustand.photos.length === 0 };
  }

  function planeDateien(werk) {
    const dateien = { anzeige: null, original: null };
    if (werk.anzeige) {
      const { mime, datei } = werk.anzeige;
      const umwandeln = mime !== 'image/jpeg';
      if (!umwandeln || sharp) dateien.anzeige = { rel: `Anzeige/${werk.name}.jpg`, medium: werk.anzeige, umwandeln };
      else if (['image/png', 'image/webp'].includes(mime)) dateien.anzeige = { rel: `Anzeige/${werk.name}${path.extname(datei)}`, medium: werk.anzeige };
    }
    if (werk.original) dateien.original = { rel: `Originale/${werk.name}${path.extname(werk.original.datei)}`, medium: werk.original };
    return dateien;
  }

  // Schreibt eine Datei, wenn sie fehlt oder sich geändert hat. true = steht auf der NAS.
  async function sichere({ rel, medium, umwandeln }, gemerktes, zaehler) {
    const pfad = path.join(ziel, rel);
    const alt = gemerktes.dateien.get(rel);
    if (alt && alt.sha256 === medium.sha256 && (await groesseVon(pfad)) === alt.groesse) {
      if (alt.weg) gemerktes.dateien.set(rel, { ...alt, weg: null });
      return true;
    }
    if (!ablage.existiert(medium.datei)) {
      zaehler.fehlend++;
      return false;
    }
    let bild = null;
    if (umwandeln) {
      try {
        bild = await sharp(ablage.absolut(medium.datei), { failOn: 'none' }).rotate()
          .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
      } catch {
        zaehler.fehlend++; // z. B. HEIC, das sharp nicht lesen kann
        return false;
      }
    }
    await schreibeSicher(pfad, (tmp) => (bild ? fsp.writeFile(tmp, bild) : pipeline(ablage.leseStream(medium.datei), fs.createWriteStream(tmp))));
    gemerktes.dateien.set(rel, { sha256: medium.sha256, groesse: await groesseVon(pfad), weg: null });
    zaehler.geschrieben++;
    return true;
  }

  // Dateien, die kein Werk mehr braucht, nach 90 Tagen löschen.
  async function raeumeAuf(gebraucht, gemerktes) {
    for (const [rel, eintrag] of gemerktes.dateien) {
      if (gebraucht.has(rel)) continue;
      if (!eintrag.weg) gemerktes.dateien.set(rel, { ...eintrag, weg: new Date(jetzt()).toISOString() });
      else if (jetzt() - Date.parse(eintrag.weg) >= AUFHEBEN_MS) {
        await fsp.rm(path.join(ziel, rel), { force: true });
        gemerktes.dateien.delete(rel);
      }
    }
  }

  async function schreibeVerzeichnis(werke) {
    const datei = path.join(ziel, 'kinderkunst.json');
    try {
      const alt = JSON.parse(await fsp.readFile(datei, 'utf8'));
      if (alt.version === 1 && JSON.stringify(alt.werke) === JSON.stringify(werke)) return;
    } catch {
      /* noch keins da oder beschädigt: neu schreiben */
    }
    const text = JSON.stringify({ version: 1, stand: new Date(jetzt()).toISOString(), werke }, null, 1);
    await schreibeSicher(datei, (tmp) => fsp.writeFile(tmp, text));
  }

  async function einLauf() {
    if (!(await istOrdner(path.join(ziel, 'Anzeige'))) || !(await istOrdner(path.join(ziel, 'Originale')))) {
      melde('Ordner nicht erreichbar oder „Anzeige“ und „Originale“ fehlen. Nächster Versuch in 10 Minuten.');
      return plane(NOCHMAL_MS);
    }
    const gelesen = liesWerke();
    const gemerktes = await liesGemerktes();
    if (!gelesen || gelesen.leer) {
      if (gemerktes.werke) melde('Die App enthält keine Werke mehr, obwohl vorher welche da waren. Auf der NAS bleibt alles, wie es ist.');
      else stand.fehler = null;
      return undefined;
    }
    const zaehler = { geschrieben: 0, fehlend: 0 };
    const gebraucht = new Set();
    const eintraege = [];
    try {
      for (const werk of gelesen.werke) {
        if (beendet) return undefined;
        const { anzeige, original } = planeDateien(werk);
        for (const datei of [anzeige, original]) if (datei) gebraucht.add(datei.rel);
        const originalDa = original ? await sichere(original, gemerktes, zaehler) : false;
        if (!anzeige || !(await sichere(anzeige, gemerktes, zaehler))) continue;
        eintraege.push({
          id: werk.id, titel: werk.titel, kind: werk.kind, alter: werk.alter, datum: werk.datum,
          bilder: [anzeige.rel], original: originalDa ? original.rel : '', zeigen: true,
        });
      }
      await schreibeVerzeichnis(eintraege);
      await raeumeAuf(gebraucht, gemerktes);
      gemerktes.werke = gelesen.werke.length;
    } finally {
      await merke(gemerktes); // auch nach einem Abbruch wissen, was schon auf der NAS liegt
    }
    const vorher = stand.zuletzt;
    Object.assign(stand, { zuletzt: new Date(jetzt()).toISOString(), werke: eintraege.length, fehler: null });
    if (zaehler.geschrieben || !vorher) console.log(`NAS-Export: ${eintraege.length} Werke auf der NAS, ${zaehler.geschrieben} Dateien neu geschrieben.`);
    if (zaehler.fehlend) console.warn(`NAS-Export: ${zaehler.fehlend} Dateien fehlen oder sind nicht lesbar.`);
    return undefined;
  }

  // Vollständiger Abgleich, nie zwei gleichzeitig. Wirft nicht, Fehler stehen im Log und im Status.
  function abgleichen() {
    if (!ziel || beendet) return Promise.resolve();
    if (laufend) {
      nochmal = true;
      return laufend;
    }
    laufend = (async () => {
      do {
        nochmal = false;
        try {
          await einLauf();
        } catch (fehler) {
          melde(`fehlgeschlagen (${fehler.code || fehler.name}). Nächster Versuch in 10 Minuten.`);
          plane(NOCHMAL_MS);
        }
      } while (nochmal && !beendet);
    })().finally(() => {
      laufend = null;
    });
    return laufend;
  }

  const takt = ziel ? setInterval(abgleichen, TAG) : null;
  if (takt) takt.unref();
  plane(startMs);

  return {
    anstossen: () => plane(sammelnMs),
    abgleichen,
    stand: () => ({ ...stand }),
    async beenden() {
      beendet = true;
      clearTimeout(zeitgeber);
      clearInterval(takt);
      await laufend;
    },
  };
}
