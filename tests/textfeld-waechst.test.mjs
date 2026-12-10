// Das Textfeld im Tagebuch wächst mit dem Text.
//
// Zwei Zeilen waren zu wenig: Wer einen langen Tag aufschreibt, sieht nur noch einen
// Ausschnitt und scrollt im Feld, während er tippt. Am Telefon gibt es auch keinen Griff
// zum Ziehen.
//
// Die Regeln, die hier festgehalten werden:
//   · Das Feld wird nie kleiner als die Zeilen aus `rows`.
//   · Es wächst bis `max` und scrollt erst danach.
//   · Wer am Rechner selbst am Griff zieht, behält seine Höhe.
import fs from 'node:fs'
import { mitwachsen } from '../src/lib/mitwachsen.js'

let fehler = 0
const p = (name, ok, info = '') => { console.log(ok ? '  ✓' : '  ✗', name, ok ? '' : info); if (!ok) fehler++ }

/** Ein Textfeld nachgestellt: scrollHeight hängt am Text, offsetHeight an der gesetzten Höhe. */
function feld({ zeilenHoehe = 18, start = 44, polster = 16, rahmen = 2 } = {}) {
  const n = {
    text: '',
    style: {},
    hoerer: {},
    get scrollHeight() { return Math.max(1, n.text.split('\n').length) * zeilenHoehe + polster },
    get offsetHeight() {
      const h = parseFloat(n.style.height)
      return n.style.height === 'auto' || isNaN(h) ? n.scrollHeight + rahmen : h
    },
    addEventListener(art, f) { (n.hoerer[art] ||= []).push(f) },
    removeEventListener(art, f) { n.hoerer[art] = (n.hoerer[art] || []).filter((x) => x !== f) },
    tippe(txt) { n.text = txt; for (const f of n.hoerer.input || []) f() },
  }
  n.style.height = start + 'px'   // die Höhe aus rows=…
  return n
}

// getComputedStyle und das Fenster nachstellen, die Aktion fragt beide
const altGCS = globalThis.getComputedStyle
const altAdd = globalThis.addEventListener
const altRem = globalThis.removeEventListener
globalThis.getComputedStyle = () => ({ boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '8px', paddingBottom: '8px' })
globalThis.addEventListener = () => {}
globalThis.removeEventListener = () => {}
globalThis.innerHeight = 800

console.log('\n1  Das Feld wächst mit')
let n = feld()
let a = mitwachsen(n, { text: '' })
const h0 = parseFloat(n.style.height)
p('Am Anfang bleibt die Höhe aus rows stehen', h0 === 44, n.style.height)
p('Und nichts scrollt', n.style.overflowY === 'hidden', n.style.overflowY)
n.tippe('eine\nzwei\ndrei\nvier')
const h4 = parseFloat(n.style.height)
p('Vier Zeilen machen das Feld höher', h4 > h0, `${h0} → ${h4}`)
n.tippe('eine\nzwei\ndrei\nvier\nfuenf\nsechs')
p('Sechs Zeilen noch höher', parseFloat(n.style.height) > h4, n.style.height)

console.log('\n2  Kleiner als rows wird es nie')
n.tippe('')
p('Zurück auf die Höhe aus rows', parseFloat(n.style.height) === 44, n.style.height)
a.destroy()

console.log('\n3  Bei max ist Schluss, dann scrollt es')
n = feld()
a = mitwachsen(n, { text: '', max: 120 })
n.tippe(Array(40).fill('Zeile').join('\n'))
p('Nicht höher als max', parseFloat(n.style.height) === 120, n.style.height)
p('Dafür scrollt das Feld jetzt', n.style.overflowY === 'auto', n.style.overflowY)
a.destroy()

console.log('\n4  Von Hand gezogen bleibt von Hand gezogen')
n = feld()
a = mitwachsen(n, { text: '' })
n.style.height = '300px'          // jemand zieht am Griff
n.tippe('eine\nzwei\ndrei\nvier\nfuenf')
p('Die gezogene Höhe bleibt stehen', parseFloat(n.style.height) === 300, n.style.height)
p('Und das Feld darf scrollen', n.style.overflowY === 'auto', n.style.overflowY)
a.destroy()

console.log('\n5  Aufräumen und Grenzfälle')
n = feld()
a = mitwachsen(n, { text: '' })
a.destroy()
const vorher = n.style.height
n.tippe('eine\nzwei\ndrei\nvier\nfuenf')
p('Nach destroy misst nichts mehr nach', n.style.height === vorher, n.style.height)
p('Ohne Knoten passiert nichts', JSON.stringify(mitwachsen(null)) === '{}')
// Ein neuer Tag wird aufgeschlagen: der Text kommt nicht vom Tippen
n = feld()
a = mitwachsen(n, { text: '' })
n.text = 'eine\nzwei\ndrei\nvier\nfuenf\nsechs'
a.update({ text: n.text })
p('update misst auch ohne Tippen nach', parseFloat(n.style.height) > 44, n.style.height)
a.destroy()

console.log('\n6  Im Tagebuch verdrahtet')
const je = fs.readFileSync(new URL('../src/lib/JournalEintrag.svelte', import.meta.url), 'utf8')
p('Die Aktion ist geholt', /import \{ mitwachsen \} from '\.\/mitwachsen\.js'/.test(je))
p('Das große Feld fängt mit vier Zeilen an', /<textarea rows="4" use:mitwachsen=\{\{ text: eintrag\.text \}\}/.test(je))
p('Auch die langen Modulfelder wachsen mit', /rows="2" use:mitwachsen=\{\{ text: wert\(f\.id\) \?\? '' \}\}/.test(je))
p('Der Griff zum Ziehen bleibt', /\.haupt textarea \{[^}]*resize: vertical/.test(je) && /\.feld textarea \{[^}]*resize: vertical/.test(je))

globalThis.getComputedStyle = altGCS
globalThis.addEventListener = altAdd
globalThis.removeEventListener = altRem

if (fehler) { console.log(`\n${fehler} Fehler`); process.exit(1) }
console.log('\nAlles grün')
