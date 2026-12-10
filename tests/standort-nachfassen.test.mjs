// Die App fasst nach, wenn der erste Versuch beim Standort schiefging.
//
// Bis hierher holte `starteStandort` die Position genau einmal. Ging das daneben, weil gerade
// kein Empfang war oder das GPS noch kalt, blieb der Rand bis zum nächsten App-Start leer,
// auch wenn eine Minute später alles da war. Unterwegs traf das die Temperatur am Rand,
// die Fun Facts und die Meldungen in der Nähe.
//
// Die Regeln, die hier festgehalten werden:
//   · Drei Anläufe mit wachsendem Abstand, dann ist Schluss.
//   · Nachgefasst wird nur ohne Position und nur, wenn niemand abgelehnt hat.
//   · Eine Ablehnung bleibt in Ruhe: kein zweiter Dialog, keine Schleife.
import fs from 'node:fs'
import { naechsterVersuch, lohntNachfassen } from '../src/lib/standort.js'

let fehler = 0
const p = (name, ok, info = '') => { console.log(ok ? '  ✓' : '  ✗', name, ok ? '' : info); if (!ok) fehler++ }

console.log('\n1  Wie oft und wie schnell')
p('Der erste Nachschlag kommt nach ein paar Sekunden', naechsterVersuch(0) === 8000, String(naechsterVersuch(0)))
p('Danach wird der Abstand größer', naechsterVersuch(1) > naechsterVersuch(0) && naechsterVersuch(2) > naechsterVersuch(1), `${naechsterVersuch(1)} / ${naechsterVersuch(2)}`)
p('Nach drei Anläufen ist Schluss', naechsterVersuch(3) === 0 && naechsterVersuch(9) === 0)
// Endlos abfragen kostet nur Strom, und ein Funkloch dauert selten unter einer Minute.
const gesamt = naechsterVersuch(0) + naechsterVersuch(1) + naechsterVersuch(2)
p('Zusammen bleibt es unter zwei Minuten', gesamt < 120000, String(gesamt))

console.log('\n2  Wann sich ein weiterer Versuch lohnt')
p('Nach einem technischen Fehler: ja', lohntNachfassen('fehler', null))
p('Während eine Abfrage läuft: ja', lohntNachfassen('laeuft', null))
p('Wer abgelehnt hat, wird in Ruhe gelassen', !lohntNachfassen('verweigert', null))
p('Ohne Geolocation am Gerät: nein', !lohntNachfassen('aus', null))
p('Ohne HTTPS: nein', !lohntNachfassen('unsicher', null))
p('Mit Position ist nichts mehr zu holen', !lohntNachfassen('fehler', { lat: -37.8, lon: 144.9 }))
p('Und erst recht nicht, wenn alles gut ist', !lohntNachfassen('erlaubt', { lat: -37.8, lon: 144.9 }))

console.log('\n3  So steht es im Code')
const q = fs.readFileSync(new URL('../src/lib/standort.js', import.meta.url), 'utf8')
p('Der erste Versuch zieht das Nachfassen nach sich', /mitNachfassen\(hole\(\)\)/.test(q) && /mitNachfassen\(frageStandortAn\(\)\)/.test(q))
p('Es wird auch neu versucht, wenn die App wieder sichtbar ist', /visibilitychange/.test(q) && /visibilityState === 'visible'/.test(q))
p('Und wenn das Netz zurückkommt', /addEventListener\?\.\('online', sofortNochmal\)/.test(q))
// Zwei Abfragen gleichzeitig bringen nichts und kosten doppelt.
p('Es läuft immer nur eine Abfrage', /if \(laeuftGerade\) return false/.test(q) && /laeuftGerade = true/.test(q))
// Die Ablehnung wird weiterhin gemerkt und gilt eine Woche.
p('Eine Ablehnung wird weiter gemerkt', /e\.code === 1/.test(q) && /localStorage\.setItem\(ABGELEHNT/.test(q))
p('Jeder Nachschlag prüft vorher, ob er sich lohnt', (q.match(/lohntJetzt\(\)/g) || []).length >= 3)

if (fehler) { console.log(`\n${fehler} Fehler`); process.exit(1) }
console.log('\nAlles grün')
