// Tagebuch-Fotos liegen einzeln in einer eigenen Datenbank, nicht im Tagebuch-Eintrag.
//
// Warum: Bis V45 steckte jedes Foto als data-URL mitten im Eintrag, und das Tagebuch ist ein
// einziger Datensatz, den die App beim Start komplett lädt. Nach sechs Wochen Reise waren das
// 83 Fotos und 71 MB, im Speicher über 260 MB. Genau da schießt iOS die Seite ab, und die App
// ließ sich auf dem iPhone gar nicht mehr öffnen. Ohne die Fotos im Eintrag sind es 53 MB, und
// das bleibt so, egal wie viele Bilder noch dazukommen.
//
// Im Eintrag steht jetzt nur noch ein Verweis: `foto:<schlüssel>`. Der Schlüssel ist derselbe,
// den `fotoSchluessel()` schon immer aus dem Bild gerechnet hat, darum findet `fotoMeta` sein
// Bild weiter, und doppelte Fotos fallen weiter auf.
//
// Eigene Datenbank wie bei den Belegen: so braucht `wa-plan` keine neue Version, und auf einem
// Gerät, das gerade abstürzt, ist eine Schema-Änderung das Letzte, was man will.
import { fotoSchluessel } from './foto-zuordnung.js'

const DB_NAME = 'wa-fotos'
const STORE = 'bilder'
const VORSATZ = 'foto:'

export const istFotoVerweis = (s) => typeof s === 'string' && s.startsWith(VORSATZ)
export const verweisZu = (schluessel) => VORSATZ + schluessel
/** Der Schlüssel eines Fotos, egal ob Verweis oder noch das Bild selbst. */
export const schluesselVon = (s) => (istFotoVerweis(s) ? s.slice(VORSATZ.length) : fotoSchluessel(s))

function oeffne() {
  return new Promise((fertig, fehler) => {
    const r = indexedDB.open(DB_NAME, 1)
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE) }
    r.onsuccess = () => fertig(r.result)
    r.onerror = () => fehler(r.error)
  })
}

function mitStore(modus, fn) {
  return oeffne().then((db) => new Promise((fertig, fehler) => {
    const t = db.transaction(STORE, modus)
    const a = fn(t.objectStore(STORE))
    t.oncomplete = () => { db.close(); fertig(a?.result ?? a) }
    t.onerror = () => { db.close(); fehler(t.error) }
  }))
}

// Ein kleiner Zwischenspeicher: der offene Tag zeigt seine Fotos, ein paar Tage zurück
// blättern soll nicht jedes Mal neu lesen. Mehr als das wäre wieder dasselbe Problem.
// Zwölf Bilder: so viele zeigt ein Tag selten gleichzeitig, und bei knapp 900 KB je Bild sind
// das rund 10 MB. Vierzig wären schon wieder ein Viertel des Problems, aus dem wir kommen.
const PLATZ = 12
const zwischen = new Map()
// Während des Umzugs wird nichts gemerkt. Sonst hielte der Zwischenspeicher vierzig Bilder
// fest, die gerade freigegeben werden sollen, und der Umzug bräuchte mehr Speicher als der
// Zustand, aus dem er herausführt. Genau in diesem Moment ist das Telefon am verwundbarsten.
let ziehtUm = false
function merke(k, bild) {
  if (ziehtUm) return
  if (zwischen.has(k)) zwischen.delete(k)
  zwischen.set(k, bild)
  while (zwischen.size > PLATZ) zwischen.delete(zwischen.keys().next().value)
}

/** Das Bild zu einem Verweis. Kein Verweis? Dann ist es schon das Bild. */
export async function holeBild(was) {
  if (!istFotoVerweis(was)) return was || null
  const k = schluesselVon(was)
  if (zwischen.has(k)) { const b = zwischen.get(k); merke(k, b); return b }
  try {
    const bild = await mitStore('readonly', (s) => s.get(k))
    if (bild) merke(k, bild)
    return bild || null
  } catch { return null }
}

/** Ein Bild ablegen und den Verweis zurückgeben. Schon abgelegt? Dann nur den Verweis. */
export async function legeAb(bild) {
  if (istFotoVerweis(bild)) return bild
  if (!bild) return bild
  const k = fotoSchluessel(bild)
  try {
    await mitStore('readwrite', (s) => s.put(bild, k))
    merke(k, bild)
  } catch { return bild }   // geht das Ablegen nicht, bleibt das Bild lieber im Eintrag
  return verweisZu(k)
}

/** Ein Bild wegwerfen, wenn kein Eintrag mehr darauf zeigt. */
export async function wirfWeg(was, nochBenutzt = false) {
  if (!istFotoVerweis(was) || nochBenutzt) return
  const k = schluesselVon(was)
  zwischen.delete(k)
  try { await mitStore('readwrite', (s) => s.delete(k)) } catch {}
}

/** Zeigt irgendein Eintrag noch auf diesen Schlüssel? */
export const nochBenutzt = (journal, schluessel) =>
  (journal || []).some((e) => (e?.fotos || []).some((f) => schluesselVon(f) === schluessel))

/**
 * Der einmalige Umzug: Bilder aus den Einträgen heraus in die eigene Datenbank.
 *
 * Läuft beim Start, bevor etwas gezeichnet wird, und geht Bild für Bild vor: ablegen, im
 * Eintrag durch den Verweis ersetzen, weiter. So gibt der Speicher unterwegs wieder frei,
 * statt alles doppelt zu halten. Geht ein einzelnes Bild nicht, bleibt es stehen, der Rest
 * zieht trotzdem um.
 *
 * Gibt zurück, ob sich etwas geändert hat: nur dann muss das Tagebuch neu geschrieben werden.
 */
export async function lagereAus(journal) {
  let geaendert = false
  ziehtUm = true
  zwischen.clear()
  try {
    for (const e of journal || []) {
      const fotos = e?.fotos
      if (!Array.isArray(fotos)) continue
      for (let i = 0; i < fotos.length; i++) {
        const bild = fotos[i]
        if (!bild || istFotoVerweis(bild)) continue
        const verweis = await legeAb(bild)
        // Erst der Platz im Eintrag, dann die Schleife weiter: so ist das Bild ab hier
        // nirgends mehr festgehalten und der Speicher kommt während des Umzugs zurück.
        if (istFotoVerweis(verweis)) { fotos[i] = verweis; geaendert = true }
        // Einmal Luft holen. Jedes Ablegen macht beim Schreiben eine Kopie, und ohne diese
        // Pause türmen sich die Kopien auf, bis der Browser aufräumt. Auf dem iPhone ist der
        // Umzug genau der Moment, in dem am wenigsten Platz ist: lieber eine Sekunde länger.
        await new Promise((weiter) => setTimeout(weiter, 0))
      }
    }
  } finally { ziehtUm = false }
  return geaendert
}

/** Einen Eintrag fürs Backup wieder mit echten Bildern füllen. */
export async function mitBildern(eintrag) {
  const fotos = eintrag?.fotos
  if (!Array.isArray(fotos) || !fotos.some(istFotoVerweis)) return eintrag
  const voll = []
  for (const f of fotos) voll.push((await holeBild(f)) || f)
  return { ...eintrag, fotos: voll }
}

/** Das ganze Tagebuch mit echten Bildern, für Backup und Bericht. */
export async function journalMitBildern(journal) {
  const aus = []
  for (const e of journal || []) aus.push(await mitBildern(e))
  return aus
}

/** Svelte-Hilfe: `<img use:bildQuelle={f}>` holt das Bild nach, sobald es da ist. */
export function bildQuelle(el, was) {
  let aktuell = null
  const setze = async (w) => {
    aktuell = w
    if (!w) { el.removeAttribute('src'); return }
    if (!istFotoVerweis(w)) { el.src = w; return }
    const bild = await holeBild(w)
    if (aktuell === w && bild) el.src = bild
  }
  setze(was)
  return { update: setze, destroy() { aktuell = null } }
}
