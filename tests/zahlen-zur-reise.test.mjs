// Prüfung der Zahlen zur Reise (V45): km gefahren, km geflogen, kumulierte Distanz.
//
// Drei Fehler standen in diesen Kacheln, alle drei machten die Reise länger als sie ist:
//   1. Auf jeden Flugkilometer kam eine feste Pauschale von 16500 km für den Anflug ab
//      Frankfurt. Seit der Hinflug als Route im Plan steht, zählte er damit doppelt.
//   2. Eine Etappe ohne Stopps schleppte eine alte Route über 8712 km mit (Frankfurt–Hanoi),
//      die schon im Hinflug steckte.
//   3. Die Bahn fiel in „km gefahren" und damit in Sprit und Zeit am Steuer.
import fs from 'node:fs'
import { ohneDoppelteStrecken, passendeRoute, gleicheStrecke, abdruck } from '../src/lib/plan.js'
import { stopsSignatur } from '../src/lib/routing.js'

let fehler = 0
const p = (name, ok, info = '') => { console.log(ok ? '  ✓' : '  ✗', name, ok ? '' : info); if (!ok) fehler++ }
const app = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
// Ohne Kommentarzeilen: Die Kommentare erklären die alten Fehler und dürfen sie nennen.
const code = app.split('\n').filter((z) => !/^\s*(\/\/|<!--)/.test(z)).join('\n')

console.log('\n1  Eine Route gehört zu ihren Stopps')
const fra = { lat: 50.0379, lon: 8.5622 }
const han = { lat: 21.2212, lon: 105.807 }
const mel = { lat: -37.6765, lon: 144.8365 }
const stops = [fra, han]
const echt = { stops, route: { km: 8712, dauerMin: 698, sig: stopsSignatur(stops) } }
p('Passt die Signatur, zählt die Route', passendeRoute(echt)?.km === 8712)
p('Ohne Stopps, aber mit alter Signatur: Überbleibsel', passendeRoute({ stops: [], route: echt.route }) === null)
p('Andere Stopps als bei der Berechnung: Überbleibsel', passendeRoute({ stops: [fra, mel], route: echt.route }) === null)
p('Altbestand ohne Signatur zählt weiter', passendeRoute({ stops: [], route: { km: 400 } })?.km === 400)
p('Keine Route, nichts zu prüfen', passendeRoute({ stops }) === null && passendeRoute(undefined) === null)
p('Eine Signatur steht in jeder berechneten Route', /sig: stopsSignatur\(stops\)/.test(fs.readFileSync(new URL('../src/lib/routing.js', import.meta.url), 'utf8')))

console.log('\n2  Der echte Fall aus dem Plan')
// Hinflug Frankfurt–Hanoi–Melbourne als Route, dazu eine Etappe in Australien, die die erste
// Hälfte dieses Fluges als alte Route mitschleppt. Gezählt werden darf nur der Hinflug.
const hin = { id: 'hin', typ: 'route', art: 'flug', stops: [fra, han, mel], route: { km: 16430, sig: stopsSignatur([fra, han, mel]) } }
const rest = { id: 'rest', typ: 'etappe', art: 'flug', stops: [], route: { km: 8712, sig: stopsSignatur([fra, han]) } }
const kmVon = (r) => Number(passendeRoute(r)?.km) || 0
const summe = ohneDoppelteStrecken([hin, rest], kmVon).reduce((n, r) => n + kmVon(r), 0)
p('Der Hinflug zählt einmal, nicht anderthalbmal', summe === 16430, String(summe))
p('Die Etappe bleibt in der Liste, nur ohne km', ohneDoppelteStrecken([hin, rest], kmVon).length === 2)

console.log('\n3  Die Pauschale ist weg')
p('Keine feste Zahl für den Anflug mehr im Code', !/FLUG_FFM_MEL|16500/.test(code))
p('Kumuliert ist gefahren plus geflogen, sonst nichts', /const gesamtReise = km \+ flugKm\b/.test(code))
p('Geflogen ist, was geflogen wurde', /\bflugKm,\s*flugStunden:/.test(code))
p('Der Text verspricht keinen Anflug ab Frankfurt mehr', !/Anflug ab Frankfurt/.test(code))
const en = fs.readFileSync(new URL('../src/lib/sprache/en.js', import.meta.url), 'utf8')
p('Auch auf Englisch nicht', !/flight from Frankfurt/.test(en))
p('Beide neuen Sätze sind übersetzt', /"\u{1F30F} Die kumulierte Distanz \(gefahren & geflogen\) sind":/u.test(en) && /Flug, Bahn, Bus und Boot nicht\./.test(en) && /trains, buses and boats do not\./.test(en))

console.log('\n4  Nur gefahrene Strecken kosten Sprit')
p('Bus, Bahn und Boot bleiben draußen', /art === 'boot' \|\| art === 'bus' \|\| art === 'bahn'/.test(code))
p('Der Hinweistext nennt alle vier', /Flug, Bahn, Bus und Boot nicht/.test(app))
p('Sprit kommt nur aus den gefahrenen km', /const liter = Math\.round\(\(km \/ 100\) \* VERBRAUCH\)/.test(code))

console.log('\n5  Was vorher schon stimmte, stimmt weiter')
const e = { id: 'e', typ: 'etappe', stops: [fra, han], route: { km: 417 } }
const r = { id: 'r', typ: 'route', etappeId: 'e', stops: [fra, han], route: { km: 677 } }
const ids = (l) => ohneDoppelteStrecken(l).map((x) => x.id).join()
p('Etappe und ihre Routen über dieselbe Strecke: nur die Routen', ids([e, r]) === 'r')
p('Eine fliegende Anreise ist eine eigene Strecke und bleibt', ids([{ ...e, art: 'flug' }, r]) === 'e,r')
p('Ideen zählen nie', ids([e, { ...r, idee: true }]) === 'e')
p('Die Kacheln führen weiter in den Plan', /tiere\.sichtungen > 0|k-zahl/.test(app))

console.log('\n6  Wortgleiche Kopien zählen einmal')
const perth = { lat: -31.9523, lon: 115.8613 }
const esp = { lat: -33.8613, lon: 121.8914 }
const sued = { id: 's1', typ: 'route', etappeId: 'e9', art: 'auto', name: 'Süd 1', stops: [perth, esp], route: { km: 1176, sig: stopsSignatur([perth, esp]) } }
const fuenf = [sued, { ...sued, id: 's2' }, { ...sued, id: 's3' }, { ...sued, id: 's4' }, { ...sued, id: 's5' }]
p('Fünf gleiche Routen zählen wie eine', ohneDoppelteStrecken(fuenf, kmVon).reduce((n, r) => n + kmVon(r), 0) === 1176)
p('Zwei Reisen mit anderem Namen bleiben beide', ohneDoppelteStrecken([sued, { ...sued, id: 'x', name: 'Süd 2' }], kmVon).length === 2)
p('Andere Stopps, also andere Signatur: beide bleiben', ohneDoppelteStrecken([sued, { ...sued, id: 'y', stops: [esp, perth], route: { km: 1176, sig: stopsSignatur([esp, perth]) } }], kmVon).length === 2)
p('Ohne Signatur wird nichts weggeworfen', abdruck({ name: 'a', route: { km: 5 } }) === null && ohneDoppelteStrecken([{ id: 'a', typ: 'route', stops: [perth, esp], route: { km: 5 } }, { id: 'b', typ: 'route', stops: [perth, esp], route: { km: 5 } }]).length === 2)

console.log('\n7  Eine Etappe fliegt die Anreise nicht ein zweites Mal')
// Die Etappe fängt in Frankfurt an (Innenstadt), die Route am Flughafen: derselbe Flug.
const fraCity = { lat: 50.0379, lon: 8.5622 }
const melCity = { lat: -37.8136, lon: 144.9631 }
const etappeMel = { id: 'mel', typ: 'etappe', art: 'flug', name: 'Melbourne', stops: [fraCity, melCity], route: { km: 16331, sig: stopsSignatur([fraCity, melCity]) } }
const routeHin = { id: 'hin2', typ: 'route', art: 'flug', name: 'Hinflug', stops: [fra, han, mel], route: { km: 16430, flug: true, sig: stopsSignatur([fra, han, mel]) } }
p('Der Hinflug zählt einmal, nicht zweimal', ohneDoppelteStrecken([routeHin, etappeMel], kmVon).reduce((n, r) => n + kmVon(r), 0) === 16430)
p('Dieselbe Reise wird erkannt', gleicheStrecke(etappeMel, routeHin, 16331, 16430))
p('Der Rückflug ist eine andere Strecke', !gleicheStrecke({ stops: [melCity, fraCity] }, routeHin, 16331, 16430))
p('Eine kürzere Strecke ist keine Kopie', !gleicheStrecke({ stops: [fraCity, melCity] }, routeHin, 9000, 16430))
p('Ohne zwei Orte wird nichts verglichen', !gleicheStrecke({ stops: [fraCity] }, routeHin, 16331, 16430))
p('Eine fliegende Etappe ohne passende Route bleibt', ohneDoppelteStrecken([etappeMel], kmVon).length === 1)

if (fehler) { console.log(`\n${fehler} Fehler`); process.exit(1) }
console.log('\nAlles grün')
