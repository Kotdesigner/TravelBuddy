// Schnell zählen in der Tierwelt: ein Tipp ist ein Tier mehr, das Minus nimmt zurück.
//
// Die Regeln, die hier festgehalten werden:
//   · Alles, was an einem Tag für dieselbe Art getippt wird, steht in EINER Sichtung.
//   · Das Minus geht nie unter 0 und lässt Sichtungen aus dem Formular in Ruhe.
//   · Der Ort wird beim ersten Tipp still mitgeschrieben, wenn einer da ist.
//   · Was gezählt wurde, steht auch in den Zahlen zur Reise auf Heute.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { schnellHoch, schnellRunter, schnellZahl, album, neueSichtung, tierBilanz } from '../src/lib/tierwelt.js'

let fehler = 0
const p = (name, ok, info = '') => { console.log(ok ? '  ✓' : '  ✗', name, ok ? '' : info); if (!ok) fehler++ }

console.log('\n1  Hochzählen')
let l = schnellHoch([], 'kaenguru', { lat: -37.81, lon: 144.96 })
p('Der erste Tipp legt eine Sichtung an', l.length === 1 && l[0].anzahl === 1 && l[0].schnell === true)
p('Der Ort steht still dabei', l[0].lat === -37.81 && l[0].lon === 144.96)
l = schnellHoch(schnellHoch(l, 'kaenguru'), 'kaenguru')
p('Drei Tipper sind EINE Sichtung mit anzahl 3', l.length === 1 && l[0].anzahl === 3, JSON.stringify(l))
p('schnellZahl zählt sie', schnellZahl(l, 'kaenguru') === 3)
l = schnellHoch(l, 'emu')
p('Eine andere Art bekommt ihre eigene Sichtung', l.length === 2 && schnellZahl(l, 'emu') === 1)
p('Ohne Ort geht es auch', schnellHoch([], 'emu')[0].lat === undefined)

console.log('\n2  Abziehen')
l = schnellRunter(l, 'kaenguru')
p('Ein Minus nimmt eins zurück', schnellZahl(l, 'kaenguru') === 2)
l = schnellRunter(schnellRunter(l, 'kaenguru'), 'kaenguru')
p('Bei 0 fliegt die Sichtung ganz raus', schnellZahl(l, 'kaenguru') === 0 && !l.some((s) => s.art === 'kaenguru'))
const leer = schnellRunter(schnellRunter(l, 'kaenguru'), 'kaenguru')
p('Unter 0 geht es nicht', schnellZahl(leer, 'kaenguru') === 0 && leer.length === l.length)
p('Die andere Art bleibt unberührt', schnellZahl(leer, 'emu') === 1)

console.log('\n3  Was aus dem Formular kommt, bleibt in Ruhe')
const ausFormular = neueSichtung({ art: 'koala', anzahl: 2, ort: 'Kennett River', notiz: 'im Baum' })
const gemischt = schnellHoch([ausFormular], 'koala')
p('Formular und Schnellzählung stehen nebeneinander', gemischt.length === 2)
p('Das Minus sieht nur die Schnellzählung', schnellZahl(gemischt, 'koala') === 1)
const nachMinus = schnellRunter(schnellRunter(gemischt, 'koala'), 'koala')
p('Zweimal Minus löscht die Formular-Sichtung NICHT', nachMinus.length === 1 && nachMinus[0].notiz === 'im Baum', JSON.stringify(nachMinus))

console.log('\n4  Im Album')
const alb = album([{ id: 'j1', datum: '2037-04-02', sichtungen: schnellHoch(schnellHoch([], 'kaenguru'), 'kaenguru') }])
const kaenguru = alb.arten.find((a) => a.id === 'kaenguru')
p('Die Art gilt als gesehen', kaenguru.gesehen)
p('Die Kachel zeigt zwei Tiere', kaenguru.tiere === 2, String(kaenguru.tiere))
p('Es ist nur eine Sichtung', kaenguru.anzahl === 1, String(kaenguru.anzahl))

console.log('\n5  In der Oberfläche')
const tw = fs.readFileSync(new URL('../src/lib/Tierwelt.svelte', import.meta.url), 'utf8')
p('Es gibt den Umschalter', /tw-schalter/.test(tw) && /Schnell zählen/.test(tw) && /Mit Ort & Zeit/.test(tw))
p('Die Wahl bleibt am Gerät', /tb-tierwelt-schnell/.test(tw))
p('Die Kachel hört auf Drücken und Loslassen, nicht auf click', /onpointerdown=/.test(tw) && /onpointerup=/.test(tw))
p('Langes Drücken öffnet die Art', /setTimeout\(\(\) => \{ halten = null; waehle/.test(tw))
p('Das Minus steht nur, wenn es etwas zurückzunehmen gibt', /\{#if schnell && zurueck > 0\}/.test(tw))
p('Der Standort wird nur genommen, wenn er frisch ist', /standortFrisch\(\$standort\)/.test(tw))
// Zählen und Anzeigen müssen denselben Eintrag treffen, sonst bleibt die Kachel leer,
// wenn der Logbuch-Eintrag mehrere Tage umfasst.
p('Kachel und Zählung nehmen denselben Eintrag', (tw.match(/zielEintrag\(/g) || []).length >= 2)
p('Gefragt wird dabei nie', !/frageStandortAn/.test(tw))
// Nach dem Start stand kurz „0 von 20 gesehen“ da, bis die Daten aus der Datenbank kamen.
p('Die Seite wartet auf die Daten', /\{#if \$ready\}/.test(tw) && /tw-laedt/.test(tw) && tw.indexOf('{#if $ready}') < tw.indexOf('class="tw-raster"'))
// Ohne das fing das iPhone bei langem Drücken an, den Text zu markieren, und brach den Tipp ab.
p('Die Kachel lässt sich nicht markieren', /-webkit-touch-callout: none/.test(tw) && /user-select: none/.test(tw))
p('Ein Abbruch leert den Merker, nicht nur die Uhr', /const abbruch = \(\) => \{ clearTimeout\(halten\); halten = null \}/.test(tw) && /onpointercancel=\{abbruch\}/.test(tw))

console.log('\n6  In den Zahlen zur Reise')
// Was in der Tierwelt getippt wird, soll auch auf Heute auftauchen: sonst fragt sich
// jeder, wo die Zählung hin ist.
const jTiere = [
  { id: 'j1', datum: '2037-04-02', sichtungen: schnellHoch(schnellHoch(schnellHoch([], 'kaenguru'), 'kaenguru'), 'emu') },
  { id: 'j2', datum: '2037-04-03', sichtungen: [neueSichtung({ art: 'eigen', name: 'Quokka', anzahl: 4 })] },
]
const bil = tierBilanz(jTiere)
p('Alle getippten Tiere sind zusammengerechnet', bil.tiere === 7, JSON.stringify(bil))
p('Die Arten aus der Liste zählen wie in der Tierwelt', bil.gesehen === album(jTiere).gesehen && bil.gesehen === 2, String(bil.gesehen))
p('Die eigene Art steckt in arten, nicht im Bruch', bil.arten === 3 && bil.gesamt === album(jTiere).gesamt)
p('Die Sichtungen sind mitgezählt', bil.sichtungen === 3, String(bil.sichtungen))
p('Ohne Logbuch steht überall 0', tierBilanz([]).tiere === 0 && tierBilanz().sichtungen === 0)
// Der Straßenrand zählt in die Arten, aber nicht in die Tiere: die stehen schon
// in der eigenen Kachel „lebend gesehen“.
const jRand = [{ id: 'j3', datum: '2037-04-04', felder: { roadside_sightings: ['Känguru'] } }]
p('Vom Straßenrand kommt keine Doppelzählung', tierBilanz(jRand).tiere === 0, JSON.stringify(tierBilanz(jRand)))

const app = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
p('Heute rechnet die Bilanz', /import \{ tierBilanz \} from '\.\/lib\/tierwelt\.js'/.test(app) && /const tiere = \$derived\(tierBilanz\(\$journal\)\)/.test(app))
p('Es gibt eine Kachel mit den gezählten Tieren', /Tiere gezählt/.test(app) && /wert: tiere\.tiere/.test(app))
p('Und eine mit dem Artenstand als Bruch', /\{tiere\.gesehen\}<span class="k-plus">\/\{tiere\.gesamt\}<\/span>/.test(app))
p('Beide führen in die Tierwelt', (app.match(/geh\('logbuch\/tiere'\)/g) || []).length >= 2)
p('Ohne Sichtung stehen sie nicht da', /\{#if tiere\.sichtungen > 0\}/.test(app))

if (fehler) { console.log(`\n${fehler} Fehler`); process.exit(1) }
console.log('\nAlles grün')
