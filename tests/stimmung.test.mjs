// Wetter-Stimmung und Erkennung von Verbindungen nach außen.
import assert from 'node:assert/strict'
import { stimmungVon, istNacht, kurzVorUntergang, tempFarbe, tempHoehe } from '../src/lib/stimmung.js'
import { artVon } from '../src/lib/netz-aktivitaet.js'
import { ortFuerTag, ortFuerTagWeit, etappenMitDatum } from '../src/lib/plan.js'
import fs from 'node:fs'
import { km, kmGrad, kmLonLat } from '../src/lib/geo.js'

assert.equal(stimmungVon({ temp: 20, code: 0, nacht: true }), 'nacht')
assert.equal(stimmungVon({ temp: 38, code: 95 }), 'regen')
assert.equal(stimmungVon({ temp: 38, code: 0 }), 'heiss')
assert.equal(stimmungVon({ temp: 20, code: 3 }), 'bewoelkt')
assert.equal(stimmungVon({ temp: 22, code: 1 }), '')
assert.equal(istNacht(-31.95, 115.86, new Date('2030-06-01T04:00:00Z')), false)
assert.equal(istNacht(-31.95, 115.86, new Date('2030-06-01T16:00:00Z')), true)
assert.equal(kurzVorUntergang(-31.95, 115.86, new Date('2030-06-01T09:10:00Z')), true)
assert.equal(kurzVorUntergang(-31.95, 115.86, new Date('2030-06-01T04:00:00Z')), false)
assert.equal(artVon('/bilder/a.jpg', 'app.test'), null)
assert.equal(artVon('https://app.test/x', 'app.test'), null)
assert.equal(artVon('data:image/png;base64,AA', 'app.test'), null)
assert.equal(artVon('https://api.spotify.com/v1/me', 'app.test'), 'spotify')
assert.equal(artVon('https://api.open-meteo.com/v1/forecast', 'app.test'), 'daten')
// Temperatur: Mitte silbern, warm rot, kalt blau, und je wärmer, desto weiter oben
assert.equal(tempFarbe(20), 'rgb(201, 206, 214)')
assert.equal(tempFarbe(40), 'rgb(235, 52, 44)')
assert.equal(tempFarbe(-5), 'rgb(52, 128, 240)')
assert.ok(tempHoehe(35) < tempHoehe(10))
// Welcher Ort gilt für die Temperatur am Rand, solange kein echter Standort da ist?
// Am Tag der Ankunft überschneiden sich Anreise und erste Etappe vor Ort. Die alte Regel nahm die
// erste Etappe, die noch nicht vorbei war, und zeigte dann die Temperatur vom Abflugort.
const REISEN = [
  { id: 'an', typ: 'etappe', name: 'Anreise', von: '2037-04-01', tage: 3, stops: [{ name: 'Abflughafen', lat: 53.63, lon: 9.99 }] },
  { id: 'erst', typ: 'etappe', name: 'Erste Stadt', von: '2037-04-03', tage: 4, stops: [] },
  { id: 'r-erst', typ: 'route', etappeId: 'erst', name: 'Rund um die erste Stadt', stops: [{ name: 'Hafenplatz', lat: -37.81, lon: 144.96 }] },
  { id: 'zwei', typ: 'etappe', name: 'Zweite Stadt', von: '2037-04-08', tage: 3, stops: [{ name: 'Marktplatz', lat: -16.91, lon: 145.77 }] },
]
let ort = ortFuerTag(REISEN, '2037-04-01', '2037-04-04')
assert.ok(ort, 'ohne Standort muss ein Ersatzort herauskommen')
assert.equal(ort.name, 'Hafenplatz')
// Die Etappe selbst hat keine Stopps, die gehören zu ihrer Route: trotzdem gefunden
assert.equal(ortFuerTag(REISEN, '2037-04-01', '2037-04-05').name, 'Hafenplatz')
// Eigene Stopps der Etappe gehen vor
assert.equal(ortFuerTag(REISEN, '2037-04-01', '2037-04-09').name, 'Marktplatz')
// Vor der Abreise gilt die nächste Etappe, die noch kommt
assert.equal(ortFuerTag(REISEN, '2037-04-01', '2037-03-20').name, 'Abflughafen')
// Nach der Reise bleibt der Rand ruhig
assert.equal(ortFuerTag(REISEN, '2037-04-01', '2037-06-01'), null)
assert.equal(ortFuerTag([], undefined, '2037-04-04'), null)

// Gegenprobe zur alten Regel: am Überschneidungstag nahm sie die Anreise und zeigte den Abflugort
const alteRegel = (datum) => {
  const e = etappenMitDatum(REISEN, '2037-04-01').find((x) => x.bis >= datum)
  return (e?.reise.stops || []).find((x) => x.lat != null)?.name ?? null
}
assert.equal(alteRegel('2037-04-03'), 'Abflughafen')
assert.equal(ortFuerTag(REISEN, '2037-04-01', '2037-04-03').name, 'Hafenplatz')

// Die Zahl am Rand darf nicht vom Testmodus kommen: sonst friert ein vergessener Probe-Standort
// die Temperatur auf dem alten Ort ein. Fotoort und Fun Facts nehmen dieselbe Regel.
const glimmen = fs.readFileSync(new URL('../src/lib/TempGlimmen.svelte', import.meta.url), 'utf8')
assert.ok(!/\$meinePosition/.test(glimmen) && !/import .*meinePosition/.test(glimmen), 'TempGlimmen darf meinePosition nicht mehr benutzen')
assert.ok(/import \{ standort \} from '\.\/standort\.js'/.test(glimmen))
// Fun Facts greifen weiter: Hat die Etappe von heute keine Koordinaten, gilt die nächste, die
// welche hat. Nur vorwärts, sonst stünde unterwegs der Abflugort da. Für die Temperatur gilt
// das bewusst nicht, die zeigt lieber nichts als einen Ort weit weg.
const OHNE = [
  { id: 'a', typ: 'etappe', name: 'Ohne Koordinaten', von: '2037-04-04', tage: 3, stops: [] },
  { id: 'b', typ: 'etappe', name: 'Mit Koordinaten', von: '2037-04-09', tage: 3, stops: [{ name: 'Weiter weg', lat: -16.9, lon: 145.8 }] },
]
assert.equal(ortFuerTag(OHNE, '2037-04-04', '2037-04-04'), null)
assert.equal(ortFuerTagWeit(OHNE, '2037-04-04', '2037-04-04').name, 'Weiter weg')
// Rückwärts nie: nach der letzten Etappe bleibt es leer
assert.equal(ortFuerTagWeit(OHNE, '2037-04-04', '2099-01-01'), null)

// Die Liste „Erste Schritte" darf erst kommen, wenn die Daten aus der Datenbank da sind.
// Sonst blitzt sie bei jedem Start kurz auf, auch wenn längst eine volle Reise drinsteht.
const ersteSchritte = fs.readFileSync(new URL('../src/lib/ErsteSchritte.svelte', import.meta.url), 'utf8')
assert.ok(/\$derived\(\$ready && !zu/.test(ersteSchritte), 'ErsteSchritte muss auf $ready warten')
// Beim Start zeigt Heute gar nichts, bis die Daten aus der Datenbank da sind. Vorher sprang die
// Seite von „noch keine Reise" auf den richtigen Tag.
{
  const h = fs.readFileSync(new URL('../src/lib/Heute.svelte', import.meta.url), 'utf8')
  assert.ok(/\{#if !\$ready\}/.test(h), 'Heute muss auf $ready warten, bevor es etwas zeigt')
  assert.ok(h.indexOf('{#if !$ready}') < h.indexOf("s.phase === 'leer'"), 'die Sperre muss VOR den Phasen stehen')
  assert.ok(/ht-laedt/.test(h), 'solange geladen wird, hält ein Platzhalter die Höhe')
}

// Die Luftlinie steht an genau einer Stelle. Der Router rechnet bewusst selbst, in Metern.
const geo = fs.readFileSync(new URL('../src/lib/geo.js', import.meta.url), 'utf8')
assert.ok(/Math\.min\(1, Math\.sqrt\(h\)\)/.test(geo), 'die Klammer gegen Rundungsfehler muss drin bleiben')
assert.equal(Math.round(kmGrad(-31.95, 115.86, -37.81, 144.96)), 2721)
assert.equal(km({ lat: 0, lon: 0 }, { lat: 0, lon: 0 }), 0)
assert.equal(kmLonLat([115.86, -31.95], [144.96, -37.81]), kmGrad(-31.95, 115.86, -37.81, 144.96))

const heuteSeite = fs.readFileSync(new URL('../src/lib/Heute.svelte', import.meta.url), 'utf8')
assert.ok(/ortFuerTag\(\$reisen, \$gesamtStart, heute\)/.test(heuteSeite))
assert.ok(!/eintraege\.find\(\(e\) => e\.bis >= heute\)/.test(heuteSeite), 'die alte Regel darf auf Heute nicht mehr stehen')

console.log('✓ Stimmung und Verbindungen')
