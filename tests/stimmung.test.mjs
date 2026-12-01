// Wetter-Stimmung und Erkennung von Verbindungen nach außen.
import assert from 'node:assert/strict'
import { stimmungVon, istNacht, kurzVorUntergang, tempFarbe, tempHoehe } from '../src/lib/stimmung.js'
import { artVon } from '../src/lib/netz-aktivitaet.js'
import { ortFuerTag, etappenMitDatum } from '../src/lib/plan.js'
import fs from 'node:fs'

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
assert.ok(/ortFuerTag\(\$reisen, \$gesamtStart, \$heuteTag\)/.test(glimmen))
assert.ok(/vomStandort/.test(glimmen) && /versuche\(p, true\)/.test(glimmen))
const heuteSeite = fs.readFileSync(new URL('../src/lib/Heute.svelte', import.meta.url), 'utf8')
assert.ok(/ortFuerTag\(\$reisen, \$gesamtStart, heute\)/.test(heuteSeite))
assert.ok(!/eintraege\.find\(\(e\) => e\.bis >= heute\)/.test(heuteSeite), 'die alte Regel darf auf Heute nicht mehr stehen')

console.log('✓ Stimmung und Verbindungen')
