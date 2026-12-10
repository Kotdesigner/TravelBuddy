// Standort — beim Start holen, nach einer Ablehnung nicht mehr fragen.
//
// Was die App NICHT kann: eine Freigabe „dauerhaft" setzen. Das entscheidet der Browser,
// und der merkt sich die Antwort selbst — in iOS Safari je Website, in der
// Home-Bildschirm-App je App. Die App kann nur zweierlei richtig machen:
//   1. Wer ablehnt, wird nicht bei jedem Start neu belästigt.
//   2. Wenn die Freigabe schon da ist, gar nicht erst fragen, sondern still holen.
//
// Und noch etwas: Ein erster Versuch kann schiefgehen, ohne dass jemand abgelehnt hat. Im
// Funkloch, in der Tiefgarage, direkt nach dem Start, wenn das GPS noch kalt ist. Bis hierher
// war danach Schluss: `starteStandort` holte die Position genau einmal, und der Rand blieb bis
// zum naechsten App-Start leer, auch wenn der Empfang eine Minute spaeter wieder stand. Darum
// fasst die App jetzt nach (siehe `naechsterVersuch`). Eine Ablehnung bleibt davon unberuehrt:
// Wer Nein gesagt hat, wird nicht alle acht Sekunden neu gefragt.
//
// Und: Geolocation braucht einen sicheren Kontext. Über `http://192.168.x.x` blockiert
// Safari die Abfrage vollständig — nur `https://` und `localhost` funktionieren. Deshalb
// gibt es den Zustand `unsicher`, damit die Oberfläche den Grund nennen kann statt
// wortlos nichts zu tun.
import { writable, get } from 'svelte/store'
import { t } from './i18n.js'

const GEFRAGT = 'standort-schon-gefragt'
const ABGELEHNT = 'standort-abgelehnt'
// Eine Ablehnung gilt eine Woche, nicht für immer.
//
// Safari kennt die Permissions-Abfrage für den Ort nicht, die App kann den echten Zustand am
// Gerät also nicht sehen. Wer einmal „Nicht erlauben" getippt und es später in den
// Einstellungen des Geräts wieder erlaubt hat, bekam bis hierher trotzdem nie wieder eine
// Position: Die App fragte gar nicht mehr. Das traf auf der Reise die Temperatur, die Fun
// Facts und die Meldungen in der Nähe. Höchstens eine Nachfrage pro Woche ist zumutbar.
const NEIN_GILT_MS = 7 * 24 * 60 * 60 * 1000

/** { lat, lon, genauigkeit, zeit } oder null */
export const standort = writable(null)

/**
 * 'aus'        – Gerät/Browser kann kein GPS
 * 'unsicher'   – kein HTTPS: Abfrage vom Browser blockiert
 * 'bereit'     – noch nicht gefragt
 * 'laeuft'     – Abfrage unterwegs
 * 'erlaubt'    – Position vorhanden
 * 'verweigert' – Nutzer hat abgelehnt
 * 'fehler'     – technisch fehlgeschlagen (kein Empfang o. ä.)
 */
export const standortStatus = writable('bereit')
export const standortFehler = writable('')

function lageBestimmen() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'aus'
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'unsicher'
  return 'bereit'
}

function hole({ hoheGenauigkeit = false, alterMs = 300000 } = {}) {
  return new Promise((fertig) => {
    navigator.geolocation.getCurrentPosition(
      (p) => {
        standort.set({
          lat: p.coords.latitude, lon: p.coords.longitude,
          genauigkeit: Math.round(p.coords.accuracy || 0), zeit: Date.now(),
        })
        standortStatus.set('erlaubt')
        standortFehler.set('')
        try { localStorage.removeItem(ABGELEHNT) } catch {}
        fertig(true)
      },
      (e) => {
        if (e.code === 1) { standortStatus.set('verweigert'); standortFehler.set('Zugriff abgelehnt'); try { localStorage.setItem(ABGELEHNT, String(Date.now())) } catch {} }
        else if (e.code === 3) { standortStatus.set('fehler'); standortFehler.set('Zeitüberschreitung — kein GPS-Empfang?') }
        else { standortStatus.set('fehler'); standortFehler.set(e.message || t('Standort nicht ermittelbar')) }
        fertig(false)
      },
      { enableHighAccuracy: hoheGenauigkeit, timeout: 12000, maximumAge: alterMs }
    )
  })
}

/** Position laufend mitführen, solange die Karte offen ist. Gibt die Funktion zum Beenden zurück. */
export function folgeStandort() {
  if (lageBestimmen() !== 'bereit') return () => {}
  const id = navigator.geolocation.watchPosition((p) => {
    standort.set({ lat: p.coords.latitude, lon: p.coords.longitude, genauigkeit: Math.round(p.coords.accuracy || 0), zeit: Date.now() })
    standortStatus.set('erlaubt')
  }, () => {}, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 })
  return () => navigator.geolocation.clearWatch(id)
}

/** Ausdrückliche Abfrage (Knopf). Fragt auch dann, wenn schon einmal abgelehnt wurde. */
export async function frageStandortAn(opt) {
  const lage = lageBestimmen()
  if (lage !== 'bereit') { standortStatus.set(lage); return false }
  standortStatus.set('laeuft')
  try { localStorage.setItem(GEFRAGT, '1') } catch {}
  return await hole(opt)
}

/**
 * Gilt eine frühere Ablehnung noch? Alte Einträge stehen als '1' da, ohne Zeitpunkt; die gelten
 * als abgelaufen. Genau diese Geräte sitzen sonst für immer ohne Standort da, auch wenn er am
 * Gerät längst wieder erlaubt ist.
 */
export function neinGiltNoch(wert, jetzt = Date.now()) {
  const seit = wert && wert !== '1' ? Number(wert) || 0 : 0
  return !!seit && jetzt - seit < NEIN_GILT_MS
}

/**
 * Beim App-Start: bereits erteilte Freigabe still nutzen, sonst fragen, außer es wurde abgelehnt.
 * `verzoegerungMs` gibt der App Zeit, sichtbar zu werden — ein Berechtigungsdialog
 * vor dem ersten gezeichneten Bild wirkt wie ein Übergriff.
 */
export async function starteStandort({ verzoegerungMs = 1500 } = {}) {
  const lage = lageBestimmen()
  if (lage !== 'bereit') { standortStatus.set(lage); return false }

  let erlaubnis = null
  try { erlaubnis = await navigator.permissions?.query({ name: 'geolocation' }) } catch {}

  // Schon erlaubt → ohne Dialog holen, und bei Änderungen mitziehen.
  if (erlaubnis?.state === 'granted') {
    erlaubnis.onchange = () => { if (erlaubnis.state === 'denied') { standortStatus.set('verweigert'); standort.set(null) } }
    return await mitNachfassen(hole())
  }
  if (erlaubnis?.state === 'denied') { standortStatus.set('verweigert'); return false }

  // Safari meldet oft „prompt“, auch wenn der Standort längst erlaubt wurde. Nur eine echte
  // Ablehnung bleibt still, sonst fehlte die Position nach jedem Start am iPhone.
  let wert = null
  try { wert = localStorage.getItem(ABGELEHNT) } catch {}
  if (neinGiltNoch(wert)) return false

  await new Promise((r) => setTimeout(r, verzoegerungMs))
  return await mitNachfassen(frageStandortAn())
}

/** Hat der erste Versuch nichts gebracht, laeuft das Nachfassen an. */
async function mitNachfassen(versprechen) {
  laeuftGerade = true   // der erste Versuch zaehlt mit, sonst faellt ein zweiter hinein
  let gut = false
  try { gut = await versprechen } finally { laeuftGerade = false }
  if (!gut) { hoereZu(); planeNachfassen() }
  return gut
}

// ---------- Nachfassen, wenn der erste Versuch schiefging ----------
//
// Drei Anlaeufe mit wachsendem Abstand, dann ist gut: ein kaltes GPS braucht ein paar
// Sekunden, ein Funkloch dauert laenger, und endlos pollen kostet nur Strom. Zusaetzlich
// wird es neu versucht, sobald die App wieder sichtbar ist oder das Netz zurueckkommt:
// Das ist der Moment, in dem sich am Empfang wirklich etwas geaendert haben kann.
const WARTEN = [8000, 20000, 60000]

/** Wie lange bis zum naechsten Versuch? 0 heisst: aufhoeren. Rein, damit pruefbar. */
export function naechsterVersuch(versuch) {
  return WARTEN[versuch] || 0
}

let nachfassUhr = null
let nachfassZaehler = 0
let hoertZu = false
let laeuftGerade = false

/** Einen Versuch nach dem anderen: zwei gleichzeitige Abfragen bringen nichts. */
async function holeEinmal() {
  if (laeuftGerade) return false
  laeuftGerade = true
  try { return await hole() } finally { laeuftGerade = false }
}

/** Lohnt ein weiterer Versuch? Nur ohne Position und nur, wenn niemand abgelehnt hat. */
export function lohntNachfassen(status, position) {
  return !position && (status === 'fehler' || status === 'laeuft')
}

const lohntJetzt = () => lohntNachfassen(get(standortStatus), get(standort))

function planeNachfassen() {
  if (nachfassUhr || !lohntJetzt()) return
  const ms = naechsterVersuch(nachfassZaehler)
  if (!ms) return
  nachfassZaehler++
  nachfassUhr = setTimeout(async () => {
    nachfassUhr = null
    if (!lohntJetzt()) return
    if (!(await holeEinmal())) planeNachfassen()
  }, ms)
}

/** Zurueck an der App oder wieder Netz: sofort noch einmal, nicht erst nach der Wartezeit. */
async function sofortNochmal() {
  if (!lohntJetzt()) return
  nachfassZaehler = 0
  clearTimeout(nachfassUhr); nachfassUhr = null
  if (!(await holeEinmal())) planeNachfassen()
}

function hoereZu() {
  if (hoertZu || typeof document === 'undefined') return
  hoertZu = true
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sofortNochmal() })
  globalThis.addEventListener?.('online', sofortNochmal)
}

/** Menschenlesbarer Hinweis zum aktuellen Zustand. */
export function standortHinweis(status, fehler) {
  switch (status) {
    case 'aus': return t('Dieses Gerät kann keinen Standort ermitteln.')
    case 'unsicher': return t('Standort geht nur über HTTPS. Über eine http-Adresse im WLAN blockiert der Browser die Abfrage — nach dem Hosting funktioniert es.')
    case 'verweigert': return t('Zugriff abgelehnt. Wieder erlauben: iOS → Einstellungen → Apps → Safari → Ort · macOS → Safari → Einstellungen → Websites → Ort.')
    case 'fehler': return fehler || t('Standort nicht ermittelbar.')
    case 'laeuft': return t('Standort wird ermittelt …')
    default: return ''
  }
}

export const standortFrisch = (s) => !!s && Date.now() - s.zeit < 15 * 60 * 1000
export const standortJetzt = () => get(standort)
