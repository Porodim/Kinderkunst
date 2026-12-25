// NAS-Export (B-13): Ablage aller Kunstwerke für Sicherung und Bilderrahmen. Alle Namen und Bilder sind erfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { starteTestServer, erzeugeClient, jpegMitExif, MINI_PNG } from './hilfen.js';
import { erzeugeNasExport, alterText, dateiname } from '../server/nas-export.js';
import { ladeKonfiguration } from '../server/konfiguration.js';

const TAG = 24 * 60 * 60 * 1000;
const UNBEARBEITET = { rot: 0, fr: 0, l: 0, r: 0, t: 0, b: 0, zoom: 1, bri: 0, con: 0, sat: 0, paper: 0, scan: 0, q: null };

// Server ohne eigenen Export, dazu ein Export mit stellbarer Uhr auf einen Ordner, der die NAS spielt.
async function aufbau({ mitOrdnern = true } = {}) {
  const nas = fs.mkdtempSync(path.join(os.tmpdir(), 'kinderkunst-nas-'));
  const legeAn = () => ['Anzeige', 'Originale'].forEach((o) => fs.mkdirSync(path.join(nas, o), { recursive: true }));
  if (mitOrdnern) legeAn();
  const s = await starteTestServer();
  const api = erzeugeClient(s.basis);
  const uhr = { zeit: Date.parse('2026-12-01T10:00:00Z') };
  const nasExport = erzeugeNasExport({ ...s.app.kontext, konfiguration: { ...s.app.kontext.konfiguration, nasOrdner: nas } }, { jetzt: () => uhr.zeit });
  let revision = 0;
  return {
    s, nas, uhr, nasExport, legeAn,
    async laden(inhalt, typ = 'image/jpeg', art = 'werkfoto') {
      const r = await fetch(`${s.basis}/api/medien?art=${art}`, { method: 'POST', headers: { 'Content-Type': typ }, body: inhalt });
      return (await r.json()).medium.id;
    },
    async speichern(photos, kids = [{ id: 'k1', name: 'Mia', bd: '2021-05-10' }]) {
      const r = await api('PUT', 'api/atelier', { revision, zustand: { kids, photos, pages: [] } });
      assert.equal(r.status, 200);
      revision = r.daten.revision;
      await nasExport.abgleichen();
    },
    verzeichnis: () => JSON.parse(fs.readFileSync(path.join(nas, 'kinderkunst.json'), 'utf8')),
    lies: (rel) => fs.readFileSync(path.join(nas, rel)),
    da: (rel) => fs.existsSync(path.join(nas, rel)),
    async stopp() {
      await nasExport.beenden();
      await s.stopp();
      fs.rmSync(nas, { recursive: true, force: true });
    },
  };
}
const datei = (id) => `api/medien/${id}/datei`;

test('NAS-Export: erster Abgleich, unverändert, Titel, Bearbeitung, Papierkorb', async () => {
  const a = await aufbau();
  try {
    const [srcBild, outBild, neuBild] = [1, 2, 3].map((rauschen) => jpegMitExif({ rauschen }));
    const [src, out, neu] = [await a.laden(srcBild), await a.laden(outBild), await a.laden(neuBild)];
    const orig = await a.laden(MINI_PNG, 'image/png');
    const werk = { id: 'abc123', kid: 'k1', title: 'Fisch', type: 'Gemalt', date: '2026-06-01', edit: UNBEARBEITET, src: datei(src), out: datei(out), orig };
    await a.speichern([werk]);
    const v = a.verzeichnis();
    assert.equal(v.version, 1);
    assert.deepEqual(v.werke, [{
      id: 'abc123', titel: 'Fisch', kind: 'Mia', alter: '5 Jahre', datum: '2026-06-01',
      bilder: ['Anzeige/abc123.jpg'], original: 'Originale/abc123.png', zeigen: true,
    }]);
    assert.deepEqual(a.lies('Anzeige/abc123.jpg'), srcBild); // unbearbeitet: die größere Fassung
    assert.deepEqual(a.lies('Originale/abc123.png'), MINI_PNG);

    // Unverändert: nichts wird neu geschrieben
    const zeiten = () => ['kinderkunst.json', 'Anzeige/abc123.jpg', 'Originale/abc123.png'].map((f) => fs.statSync(path.join(a.nas, f)).ino);
    const vorher = zeiten();
    await a.nasExport.abgleichen();
    assert.deepEqual(zeiten(), vorher);

    await a.speichern([{ ...werk, title: 'Regenbogenfisch' }]);
    assert.equal(a.verzeichnis().werke[0].titel, 'Regenbogenfisch');
    assert.deepEqual(zeiten().slice(1), vorher.slice(1)); // Bilder bleiben

    const bearbeitet = { ...werk, edit: { ...UNBEARBEITET, rot: 90 }, out: datei(neu) };
    await a.speichern([bearbeitet]);
    assert.deepEqual(a.lies('Anzeige/abc123.jpg'), neuBild);

    // Papierkorb: sofort aus dem Verzeichnis, Dateien bleiben; Wiederherstellen verwirft die Frist
    await a.speichern([{ ...bearbeitet, trash: 1 }]);
    assert.deepEqual(a.verzeichnis().werke, []);
    assert.ok(a.da('Originale/abc123.png'));
    a.uhr.zeit += 80 * TAG;
    await a.speichern([bearbeitet]);
    assert.equal(a.verzeichnis().werke.length, 1);
    a.uhr.zeit += 80 * TAG;
    await a.speichern([{ ...bearbeitet, trash: 1 }]);
    assert.ok(a.da('Originale/abc123.png'));
    fs.writeFileSync(path.join(a.nas, 'Originale', 'fremd.jpg'), 'x');
    a.uhr.zeit += 91 * TAG;
    await a.nasExport.abgleichen();
    assert.ok(!a.da('Originale/abc123.png') && !a.da('Anzeige/abc123.jpg'));
    assert.ok(a.da('Originale/fremd.jpg')); // nur eigene Dateien löschen
    assert.deepEqual(fs.readdirSync(path.join(a.nas, 'Anzeige')), []); // keine Reste vorläufiger Dateien
  } finally {
    await a.stopp();
  }
});

test('NAS-Export: fehlende NAS, gelöschte Datei, fehlendes Original, leerer Zustand', async () => {
  const a = await aufbau({ mitOrdnern: false });
  try {
    const bild = jpegMitExif({ rauschen: 7 });
    const werk = { id: 'w1', kid: 'k1', title: '', date: '', edit: UNBEARBEITET, src: datei(await a.laden(bild)) };
    await a.speichern([werk], [{ id: 'k1', name: 'Mia', bd: '' }]);
    assert.deepEqual(fs.readdirSync(a.nas), []); // NAS nicht eingebunden: nichts anlegen
    assert.match(a.nasExport.stand().fehler, /nicht erreichbar/);

    a.legeAn();
    await a.nasExport.abgleichen();
    assert.equal(a.nasExport.stand().fehler, null);
    const [eintrag] = a.verzeichnis().werke;
    assert.deepEqual([eintrag.titel, eintrag.alter, eintrag.datum, eintrag.original], ['', '', '', 'Originale/w1.jpg']);
    assert.deepEqual(a.lies('Originale/w1.jpg'), bild); // ohne Original die Arbeitsfassung

    fs.rmSync(path.join(a.nas, 'Anzeige', 'w1.jpg'));
    await a.nasExport.abgleichen();
    assert.ok(a.da('Anzeige/w1.jpg'));

    // Plötzlich leer: nichts ändern, auch nicht nach Monaten
    const vorher = a.verzeichnis();
    await a.speichern([], []);
    a.uhr.zeit += 200 * TAG;
    await a.nasExport.abgleichen();
    assert.deepEqual(a.verzeichnis(), vorher);
    assert.ok(a.da('Anzeige/w1.jpg'));
    assert.match(a.nasExport.stand().fehler, /keine Werke mehr/);
  } finally {
    await a.stopp();
  }
});

test('NAS-Export: startet nach dem Speichern von selbst und ist ohne Ordner aus', async () => {
  const a = await aufbau();
  try {
    assert.deepEqual(a.s.app.nasExport.stand(), { aktiv: false, zuletzt: null, werke: 0, fehler: null });
    const src = await a.laden(jpegMitExif({ rauschen: 9 }));
    const schnell = erzeugeNasExport({ ...a.s.app.kontext, konfiguration: { ...a.s.app.kontext.konfiguration, nasOrdner: a.nas } }, { sammelnMs: 10, startMs: 1e6 });
    await a.speichern([{ id: 'w1', kid: 'k1', src: datei(src) }]);
    fs.rmSync(path.join(a.nas, 'kinderkunst.json'));
    schnell.anstossen();
    for (let i = 0; i < 100 && !a.da('kinderkunst.json'); i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(a.verzeichnis().werke.length, 1);
    await schnell.beenden();
  } finally {
    await a.stopp();
  }
});

test('NAS-Export: Alter, Dateinamen und Einstellung', () => {
  assert.equal(alterText('2021-05-10', '2026-06-01'), '5 Jahre');
  assert.equal(alterText('2021-05-10', '2022-11-10'), '18 Monate');
  assert.equal(alterText('2021-05-10', '2021-06-12'), '1 Monat');
  assert.equal(alterText('2021-05-10', '2021-05-11'), '1 Tag');
  assert.equal(alterText('', '2026-06-01'), '');
  assert.equal(alterText('2021-05-10', ''), '');
  assert.equal(dateiname('k3j9x0ab'), 'k3j9x0ab');
  assert.match(dateiname('../Böse'), /^w-[0-9a-f]{20}$/);
  assert.notEqual(dateiname('AB'), dateiname('Ab'));

  const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'kinderkunst-test-'));
  assert.equal(ladeKonfiguration({ DATEN_DIR: daten }).nasOrdner, '');
  fs.writeFileSync(path.join(daten, 'options.json'), JSON.stringify({ nas_ordner: ' /share/kinderkunst ' }));
  assert.equal(ladeKonfiguration({ DATEN_DIR: daten }).nasOrdner, '/share/kinderkunst');
  fs.rmSync(daten, { recursive: true });
});
