import { terminGilt } from './buchung.js'
import { km } from './geo.js'
import { stopsSignatur } from './routing.js'
// Reiseplan: Etappen und Routen.
//
// ETAPPE = ein Zeitabschnitt im Kalender mit festem Datum (von + Tage).
//          Beispiel: „Ankommen in Perth“, 3 Tage. Kommt oft aus dem Reisekalender.
// ROUTE  = eine Strecke mit Stopps INNERHALB einer Etappe.
//          Beispiel: „Coral Coast“ Perth → … → Exmouth im Roadtrip.
//
// Im Altformat war beides eine „Reise“, und der Gesamtplan reihte alles hintereinander;
// eine Route verlängerte so die Reise, statt in ihre Etappe zu fallen. Daher die Trennung.
//
// Gespeichert wird weiter im Topf `reisen` — nur mit zusätzlichen Feldern:
//   typ: 'etappe' | 'route'   von: 'YYYY-MM-DD' (Etappe)   etappeId (Route)
// Das Altformat bleibt damit lesbar, und Backups bleiben zwischen beiden Formaten
// austauschbar. Reine Funktionen ohne Stores: jede Regel einzeln prüfbar.

// ---------- Datum als Text (keine Zeitzonen-Fallen) ----------
const tag = (s) => new Date(s + 'T12:00:00')
export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function plusTage(s, n) {
  const d = tag(s); d.setDate(d.getDate() + n)
  return ymd(d)
}
export function tageZwischen(a, b) {
  return Math.round((tag(b) - tag(a)) / 86400000)
}
export const gueltigesDatum = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(tag(s))
/** Basic: Startdatum, solange noch keins gewählt ist: der Erste des nächsten Monats. */
export function vorgabeStart(heute = new Date()) { return ymd(new Date(heute.getFullYear(), heute.getMonth() + 1, 1)) }

/**
 * Reisezeitraum fürs Titelbild und den Plan: Reisebeginn plus Reisedauer (aus der Einführung oder dem
 * Plan), erweitert um alle Etappen. Ohne Dauer und ohne Etappen: null.
 * @param ueber  planUeberblick(...) der Etappen
 */
export function reiseZeitraum(start, tage, ueber = {}) {
  const n = Math.round(Number(tage) || 0)
  const eigen = gueltigesDatum(start) && n > 0 ? { von: start, bis: plusTage(start, n - 1) } : null
  const etappen = ueber.start && ueber.ende ? { von: ueber.start, bis: ueber.ende } : null
  if (!eigen && !etappen) return null
  const von = [eigen?.von, etappen?.von].filter(Boolean).sort()[0]
  const bis = [eigen?.bis, etappen?.bis].filter(Boolean).sort().at(-1)
  return { von, bis, tage: tageZwischen(von, bis) + 1 }
}

// ---------- Was ist was ----------
/** Route = ausdrücklich so markiert, oder (Altbestand) eigene Reise außerhalb des Plans. */
export function istRoute(r) {
  if (!r) return false
  if (r.typ === 'route') return true
  if (r.typ === 'etappe') return false
  return r.quelle !== 'reisekalender' && r.imGesamtplan === false
}
export const istEtappe = (r) => !!r && !istRoute(r)

/**
 * Die gespeicherte Route, aber nur wenn sie zu den heutigen Stopps gehört.
 *
 * Beim Berechnen legt routing.js eine Signatur der Stopps in die Route (`sig`). Passt die nicht
 * mehr, ist die Route ein Überbleibsel: Die Stopps wurden gelöscht oder geändert, die alte
 * Strecke blieb liegen. So stand eine Etappe mitten in Australien mit 8712 km Frankfurt–Hanoi
 * in den Zahlen, obwohl sie gar keine Stopps mehr hatte.
 *
 * Altbestände ohne `sig` sind nicht prüfbar und zählen weiter wie bisher.
 */
export function passendeRoute(r) {
  const route = r?.route
  if (!route || route.sig == null) return route || null
  return route.sig === stopsSignatur(r?.stops) ? route : null
}

/** Zwei Punkte gelten als derselbe Ort: Flughafen und Innenstadt liegen selten weiter auseinander. */
const NAH_KM = 30
/** So viel dürfen zwei Messungen derselben Strecke auseinanderliegen. */
const LAENGE_TOLERANZ = 0.05

const mitOrt = (r) => (r?.stops || []).filter((s) => s && s.lat != null && s.lon != null)
/** Anfang und Ende einer Reise, oder null, wenn es keine zwei Orte gibt. */
function enden(r) {
  const o = mitOrt(r)
  return o.length >= 2 ? [o[0], o[o.length - 1]] : null
}

/**
 * Dieselbe Reise? Gleicher Anfang, gleiches Ende, gleiche Länge.
 *
 * Gebraucht für den Fall, dass eine Etappe ihre Anreise noch einmal selbst mitführt, obwohl
 * sie schon als Route im Plan steht: Die Etappe „Melbourne" fing bei einem Import in Frankfurt
 * an und flog damit ein zweites Mal nach Australien. Hin und zurück ist davon nicht betroffen,
 * da sind Anfang und Ende vertauscht.
 */
export function gleicheStrecke(a, b, kmA, kmB) {
  const ea = enden(a), eb = enden(b)
  if (!ea || !eb || !(kmA > 0) || !(kmB > 0)) return false
  if (Math.abs(kmA - kmB) > Math.max(kmA, kmB) * LAENGE_TOLERANZ) return false
  return km(ea[0], eb[0]) <= NAH_KM && km(ea[1], eb[1]) <= NAH_KM
}

/**
 * Fingerabdruck einer Reise, um wortgleiche Kopien zu erkennen. Null heißt: nicht prüfbar,
 * im Zweifel zählt die Reise.
 *
 * Nach einem Import, der zweimal durchgelaufen ist, lag dieselbe Route fünfmal im Plan: gleicher
 * Name, gleiche neun Stopps, gleiche Signatur, gleiche Etappe, nur andere IDs. Gezaehlt wurden
 * fünfmal 1176 km. Zwei Reisen, die sich in irgendetwas davon unterscheiden, bleiben beide.
 */
export function abdruck(r) {
  const sig = r?.route?.sig, strecke = Number(r?.route?.km)
  if (!sig || !(strecke > 0)) return null
  return [r.name || '', r.typ || '', r.etappeId || '', r.art || 'auto', sig, Math.round(strecke)].join('\u0000')
}

/**
 * Strecken ohne Doppelzählung (Zahlen der Startseite, Tagebuch, Reisefilm). Drei Dinge fallen raus:
 *
 * 1. Wortgleiche Kopien derselben Reise (siehe `abdruck`) zählen einmal.
 * 2. Eine Etappe hat oft selbst Stopps (Anreise und Orte der Etappe) und dazu Routen über dieselbe
 *    Strecke. Decken ihre gefahrenen Routen die Etappe ab (zusammen mindestens 80 % ihrer km),
 *    zählen nur die Routen.
 * 3. Eine fliegende Etappe zählt neben ihren Fahrten weiter, denn der Flug ist eine andere
 *    Strecke. Steht derselbe Flug aber schon als eigene Route im Plan (gleicher Anfang, gleiches
 *    Ende, gleiche Länge), zählt nur die Route.
 *
 * Ideen zählen nie.
 * @param kmVon (r) → km einer Reise (berechnet oder geschätzt)
 */
export function ohneDoppelteStrecken(reisen, kmVon = (r) => Number(passendeRoute(r)?.km) || 0) {
  const fliegt = (r) => (r.art || 'auto') === 'flug' || !!r.route?.flug
  const gesehen = new Set()
  const alle = (reisen || []).filter((r) => {
    if (!r || r.idee) return false
    const ab = abdruck(r)
    if (!ab) return true
    if (gesehen.has(ab)) return false
    gesehen.add(ab)
    return true
  })
  const flugRouten = alle.filter((x) => istRoute(x) && fliegt(x))
  return alle.filter((r) => {
    if (istRoute(r)) return true
    if (fliegt(r)) return !flugRouten.some((x) => gleicheStrecke(r, x, kmVon(r), kmVon(x)))
    const routenKm = alle.filter((x) => istRoute(x) && x.etappeId === r.id && !fliegt(x)).reduce((n, x) => n + kmVon(x), 0)
    const eigene = kmVon(r)
    return !(routenKm > 0 && eigene > 0 && routenKm >= eigene * 0.8)
  })
}

/** Hat die Reise schon eine eigene Etappe? Dann braucht es die Testreise im Menü nicht mehr. */
export const hatEigeneEtappe = (reisen) => (reisen || []).some((r) => istEtappe(r) && !r.idee)
export const tageVon = (r) => Math.max(1, Math.round(Number(r?.tage) || 1))

/**
 * Etappen mit Datum, sortiert. Etappen mit `von` stehen fest; Altbestand ohne `von`
 * (Altformat) reiht sich hinter die vorige ein (Startdatum = gesamtStart).
 * @returns [{ reise, von, bis, tage }]  von/bis als 'YYYY-MM-DD'
 */
export function etappenMitDatum(reisen, gesamtStart = vorgabeStart()) {
  const plan = (reisen || []).filter((r) => istEtappe(r) && r.imGesamtplan !== false)
  let cursor = gueltigesDatum(gesamtStart) ? gesamtStart : vorgabeStart()
  const out = []
  for (const r of plan) {
    const tage = tageVon(r)
    const von = gueltigesDatum(r.von) ? r.von : (gueltigesDatum(r.kalenderVon) ? r.kalenderVon : cursor)
    const bis = plusTage(von, tage - 1)
    out.push({ reise: r, von, bis, tage })
    const naechster = plusTage(bis, 1)
    if (naechster > cursor) cursor = naechster
  }
  return out.sort((a, b) => a.von.localeCompare(b.von) || a.bis.localeCompare(b.bis))
}

/** Überblick: Start, Ende, Dauer (echte Spanne), Lücken und Überschneidungen. */
export function planUeberblick(eintraege) {
  if (!eintraege.length) return { start: null, ende: null, tage: 0, luecken: [] }
  const start = eintraege[0].von
  let ende = eintraege[0].bis
  const luecken = []
  for (let i = 1; i < eintraege.length; i++) {
    const vorher = eintraege[i - 1], e = eintraege[i]
    const abstand = tageZwischen(vorher.bis, e.von) - 1   // >0 = freie Tage, <0 = Überschneidung
    // Endet eine Etappe an dem Tag, an dem die nächste beginnt, ist das ein Wechseltag, keine Überschneidung
    const wechseltag = abstand === -1 && vorher.von < e.von && e.bis > vorher.bis
    if (abstand !== 0 && !wechseltag) luecken.push({ nachId: vorher.reise.id, vorId: e.reise.id, tage: abstand })
    if (e.bis > ende) ende = e.bis
  }
  return { start, ende, tage: tageZwischen(start, ende) + 1, luecken }
}

/** Die Etappe, in die ein Datum fällt (bei Überschneidung die später beginnende). */
export function etappeAm(eintraege, datum) {
  if (!gueltigesDatum(datum)) return null
  let treffer = null
  for (const e of eintraege) if (datum >= e.von && datum <= e.bis) treffer = e
  return treffer
}

/** V14: Die Etappe eines Logbuch-Eintrags. Am Wechseltag gilt die gewählte, sonst die am Datum. */
export function etappeVonEintrag(eintraege, j) {
  const d = j?.datum
  return (j?.etappeId && eintraege.find((x) => x.reise.id === j.etappeId && d >= x.von && d <= x.bis)) || etappeAm(eintraege, d)
}
/** Alle Etappen an einem Tag (am Wechseltag zwei). */
export const etappenAm = (eintraege, datum) => eintraege.filter((x) => datum >= x.von && datum <= x.bis)

// V16: Ideen (`idee: true`) zählen nirgends mit. Sie stehen nur in der Etappe unter „Ideen“ (abschnitte.js)
export const routenDerEtappe = (reisen, etappeId) => (reisen || []).filter((r) => istRoute(r) && r.etappeId === etappeId && !r.idee)

/**
 * Welcher Ort gilt an diesem Tag, solange kein echter Standort da ist? Gebraucht für die
 * Temperatur am Rand, den Himmel über dem Fotoort und die Fun Facts.
 * Ein Stopp aus der Etappe, in der das Datum LIEGT, sonst aus der nächsten, die noch kommt.
 * Vorher galt für die Temperatur die erste Etappe, die noch nicht vorbei war. Am Tag der
 * Ankunft überschneiden sich Anreise und erste Etappe vor Ort, und dann gewann die Anreise:
 * Die App zeigte am Ziel die Temperatur vom Abflugort.
 * Die Stopps hängen oft an den Routen der Etappe, nicht an der Etappe selbst. Ohne den Blick
 * in die Routen blieb der Fotoort bei solchen Etappen einfach leer.
 */
export function ortFuerTag(reisen = [], gesamtStart = undefined, datum = '') {
  const eintraege = etappenMitDatum(reisen, gesamtStart)
  const e = etappeAm(eintraege, datum) || eintraege.find((x) => x.von > datum)
  if (!e) return null
  for (const r of [e.reise, ...routenDerEtappe(reisen, e.reise.id)]) {
    const s = (r?.stops || []).find((x) => x?.lat != null)
    if (s) return { lat: s.lat, lon: s.lon, name: s.name || '' }
  }
  return null
}

// ---------- Geografie ----------
const mitKoord = (stops) => (stops || []).filter((s) => s && s.lat != null && s.lon != null)

/**
 * An welcher Stelle passt ein neuer Stopp am besten? Kleinster Umweg — das Ende der
 * Liste zählt als Möglichkeit mit (Kosten: Strecke vom letzten Stopp). So landet ein
 * Ort, der hinter dem bisherigen Ziel liegt, am Ende; einer dazwischen dazwischen.
 * @returns Index, an dem eingefügt wird (0 … stops.length)
 */
export function besteEinfuegeStelle(stops, punkt) {
  const l = stops || []
  if (!l.length || punkt?.lat == null) return l.length
  let best = l.length, bestKosten = Infinity
  // Ende: vom letzten Stopp mit Koordinaten
  const letzter = [...l].reverse().find((s) => s.lat != null)
  if (letzter) bestKosten = km(letzter, punkt)
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i]
    if (a.lat == null || b.lat == null) continue
    const umweg = km(a, punkt) + km(punkt, b) - km(a, b)
    if (umweg < bestKosten - 0.01) { bestKosten = umweg; best = i }
  }
  return best
}

/** Wie weit liegt ein Punkt von einer Route weg? (Stopps, sonst berechnete Linie) */
export function abstandZurRoute(r, punkt) {
  if (punkt?.lat == null) return Infinity
  const geo = r?.route?.geometry
  let min = Infinity
  if (Array.isArray(geo) && geo.length > 1) {
    const schritt = Math.max(1, Math.floor(geo.length / 400))
    for (let i = 0; i < geo.length; i += schritt) {
      const d = km({ lat: geo[i][1], lon: geo[i][0] }, punkt)
      if (d < min) min = d
    }
  }
  for (const s of mitKoord(r?.stops)) { const d = km(s, punkt); if (d < min) min = d }
  return min
}

/**
 * Zu welcher Etappe gehört eine Route ohne Zuordnung? Kandidaten sind Etappen mit einem
 * Stopp ≤ 100 km vom Start oder Ziel der Route. Gefahrene Etappen vor geflogenen, dann
 * die längste. Eindeutig nur, wenn es überhaupt einen Kandidaten gibt.
 */
export function vermuteEtappe(route, etappen) {
  const st = mitKoord(route?.stops)
  if (!st.length) return null
  const enden = [st[0], st[st.length - 1]]
  const kand = []
  for (const e of etappen) {
    const r = e.reise || e
    const nah = mitKoord(r.stops).some((s) => enden.some((p) => km(s, p) <= 100))
    if (nah) kand.push(r)
  }
  if (!kand.length) return null
  kand.sort((a, b) => ((a.art === 'flug') - (b.art === 'flug')) || (tageVon(b) - tageVon(a)))
  return kand[0]
}

// ---------- Umbau des Altformats ----------
/**
 * Ergänzt typ, von und etappeId. Ändert KEIN `geaendert`: der Umbau ist keine
 * Bearbeitung. Sonst gälte jede Reise als frisch bearbeitet und gewönne beim
 * nächsten Abgleich gegen echte Änderungen vom anderen Gerät.
 * Die Termine bleiben genau die, die das Altformat ergeben hat.
 */
export function planMigrieren(reisen, gesamtStart) {
  const liste = reisen || []
  let geaendert = 0
  // Termine so, wie das Altformat sie ergibt (Reihenfolge × Tage ab Startdatum,
  // importierte Etappen mit ihren Kalenderdaten).
  const v3 = etappenMitDatum(liste.map((r) => (r.typ ? r : { ...r })), gesamtStart)
  const vonV3 = new Map(v3.map((e) => [e.reise.id, e.von]))
  const frischTypisiert = new Set()
  const zwischen = liste.map((r) => {
    if (!r || typeof r !== 'object') return r
    const n = { ...r }
    let anders = false
    if (n.typ !== 'etappe' && n.typ !== 'route') { n.typ = istRoute(r) ? 'route' : 'etappe'; anders = true; frischTypisiert.add(n.id) }
    if (n.typ === 'etappe' && !gueltigesDatum(n.von)) {
      const v = gueltigesDatum(n.kalenderVon) ? n.kalenderVon : vonV3.get(n.id)
      if (v) { n.von = v; anders = true }
    }
    if (n.typ === 'route' && n.imGesamtplan !== false) { n.imGesamtplan = false; anders = true }
    if (anders) geaendert++
    return n
  })
  const etappen = zwischen.filter((r) => r && r.typ === 'etappe')
  const ergebnis = zwischen.map((r) => {
    // Nur beim ersten Umbau raten. Eine Route, die man selbst von ihrer Etappe
    // gelöst hat, soll nicht beim nächsten Laden wieder angeheftet werden.
    if (!r || r.typ !== 'route' || r.etappeId || !frischTypisiert.has(r.id)) return r
    const e = vermuteEtappe(r, etappen)
    if (!e) return r
    geaendert++
    return { ...r, etappeId: e.id, etappeVermutet: true }
  })
  return { reisen: ergebnis, geaendert }
}

/**
 * Nach einem erneuten Kalender-Import bekommen die importierten Etappen neue IDs.
 * Routen, Logbuchtage und Wanderungen, die auf eine alte Etappe zeigten, sollen
 * auf die neue zeigen: gleicher Name, sonst die mit der größten Überschneidung.
 * @returns Map alteId → neueId
 */
export function zuordnungNachImport(alte, neue) {
  const map = new Map()
  const nZeit = (r) => ({ von: r.von || r.kalenderVon, bis: r.kalenderBis || (r.von || r.kalenderVon ? plusTage(r.von || r.kalenderVon, tageVon(r) - 1) : null) })
  for (const a of alte) {
    let ziel = neue.find((n) => n.name === a.name)
    if (!ziel) {
      const az = nZeit(a)
      let best = 0
      for (const n of neue) {
        const nz = nZeit(n)
        if (!az.von || !nz.von) continue
        const von = az.von > nz.von ? az.von : nz.von
        const bis = az.bis < nz.bis ? az.bis : nz.bis
        const ueber = bis >= von ? tageZwischen(von, bis) + 1 : 0
        if (ueber > best) { best = ueber; ziel = n }
      }
    }
    if (ziel) map.set(a.id, ziel.id)
  }
  return map
}

// ---------- Logbuch: Einträge über mehrere Tage ----------

const LAENGSTER_EINTRAG = 62

/** Alle Tage eines Logbuch-Eintrags: `datum` bis `bis`, ohne `bis` nur der eine Tag. */
export function eintragTage(e) {
  if (!gueltigesDatum(e?.datum)) return []
  if (!gueltigesDatum(e.bis) || e.bis <= e.datum) return [e.datum]
  const n = Math.min(tageZwischen(e.datum, e.bis), LAENGSTER_EINTRAG)
  return Array.from({ length: n + 1 }, (_, i) => plusTage(e.datum, i))
}
export const deckt = (e, tag) => eintragTage(e).includes(tag)

/** Vorschlag zum Nachtragen in einer Etappe: der erste Block noch leerer Tage bis heute. */
export function offenerZeitraum(etappe, journal = [], heute) {
  const voll = new Set(journal.flatMap(eintragTage))
  const ende = heute < etappe.bis ? heute : etappe.bis
  let von = null, bis = null
  for (let d = etappe.von; d <= ende; d = plusTage(d, 1)) {
    if (voll.has(d)) { if (von) break; continue }
    von ||= d; bis = d
  }
  if (!von) { von = etappe.von; bis = plusTage(von, Math.min(2, etappe.tage - 1)) }
  return { datum: von, bis: bis > von ? bis : '', reiseId: etappe.reise.id }
}

// ---------- Logbuch: alles chronologisch ----------
/**
 * Das Rückgrat des Logbuchs: jede Etappe mit ihren Tagen, an jedem Tag alles,
 * was dazu gehört. Einträge außerhalb der Reise stehen in „vorher" und „nachher".
 *
 * @param o.eintraege   etappenMitDatum(...)
 * @param o.journal     Logbuchtage
 * @param o.wanderungen Wanderungen (nur mit Datum)
 * @param o.buchungen   Termine aus dem Reisekalender [{datum, …}]
 * @param o.ortTage     [{datum, ortId, ortName, text, fotos}] alte Orts-Tagebucheinträge
 * @param o.notizen     [{datum, …}] Notizen mit Datum
 * @param o.fotos       [{datum, …}] Fotos fürs Tagebuch, die nur auf dem Gerät liegen (tagebuch-fotos.js)
 * @param o.heute       'YYYY-MM-DD'
 */
export function chronik({ eintraege = [], journal = [], wanderungen = [], buchungen = [], ortTage = [], notizen = [], fotos = [], heute = null } = {}) {
  const proTag = new Map()
  const tagObj = (d) => {
    if (!proTag.has(d)) proTag.set(d, { datum: d, journal: [], wanderungen: [], buchungen: [], ortTage: [], notizen: [], fotos: [] })
    return proTag.get(d)
  }
  for (const e of journal) for (const d of eintragTage(e)) tagObj(d).journal.push(e)
  for (const w of wanderungen) if (gueltigesDatum(w?.datum)) tagObj(w.datum).wanderungen.push(w)
  for (const b of buchungen) if (gueltigesDatum(b?.datum) && terminGilt(b)) tagObj(b.datum).buchungen.push(b)
  for (const t of ortTage) if (gueltigesDatum(t?.datum)) tagObj(t.datum).ortTage.push(t)
  for (const n of notizen) if (gueltigesDatum(n?.datum)) tagObj(n.datum).notizen.push(n)
  for (const f of fotos) if (gueltigesDatum(f?.datum)) tagObj(f.datum).fotos.push(f)
  for (const t of proTag.values()) t.wanderungen.sort((a, b) => (a.zeit || '12:00').localeCompare(b.zeit || '12:00'))

  const leer = (d) => ({ datum: d, journal: [], wanderungen: [], buchungen: [], ortTage: [], notizen: [], fotos: [] })
  const vergeben = new Set()
  const abschnitte = []
  eintraege.forEach((e, i) => {
    const tage = []
    for (let n = 0; n < e.tage; n++) {
      const d = plusTage(e.von, n)
      // Überschneiden sich Etappen, gehört der Tag der später beginnenden — einmal.
      const naechste = eintraege[i + 1]
      if (naechste && d >= naechste.von) break
      vergeben.add(d)
      tage.push({ ...(proTag.get(d) || leer(d)), nr: tageZwischen(eintraege[0].von, d) + 1, inEtappe: n + 1 })
    }
    abschnitte.push({ etappe: e, tage })
  })
  const rest = [...proTag.values()].filter((t) => !vergeben.has(t.datum)).sort((a, b) => a.datum.localeCompare(b.datum))
  const start = eintraege[0]?.von, ende = eintraege.length ? eintraege.reduce((m, e) => (e.bis > m ? e.bis : m), eintraege[0].bis) : null
  const vorher = rest.filter((t) => !start || t.datum < start)
  const nachher = rest.filter((t) => start && t.datum > ende)
  const ausserhalb = rest.filter((t) => start && t.datum >= start && t.datum <= ende)   // Lücken im Plan
  let aktuell = null
  if (heute) aktuell = abschnitte.find((a) => heute >= a.etappe.von && heute <= a.etappe.bis)?.etappe?.reise?.id || null
  return { abschnitte, vorher, nachher, ausserhalb, aktuell }
}

/** Hat ein Tag irgendeinen Inhalt? */
export const tagHatInhalt = (t) => !!(t && (t.journal.length || t.wanderungen.length || t.buchungen.length || t.ortTage.length || t.notizen.length))

/** Wo steht man heute? vor / während / nach der Reise, mit Tag-Nummer. */
export function reiseStatus(eintraege, heute) {
  const u = planUeberblick(eintraege)
  if (!u.start) return { phase: 'leer' }
  if (heute < u.start) return { phase: 'vorher', nochTage: tageZwischen(heute, u.start), ...u }
  if (heute > u.ende) return { phase: 'nachher', seitTagen: tageZwischen(u.ende, heute), ...u }
  const e = etappeAm(eintraege, heute)
  return { phase: 'unterwegs', tagNr: tageZwischen(u.start, heute) + 1, etappe: e, tagInEtappe: e ? tageZwischen(e.von, heute) + 1 : null, ...u }
}

/**
 * Wie ortFuerTag, aber notfalls aus der nächsten Etappe, die überhaupt Koordinaten hat.
 * Nur für die Fun Facts gedacht: Lieber etwas aus der Gegend, in die es als Nächstes geht,
 * als gar nichts. Für die Temperatur und den Himmel über dem Fotoort gilt das NICHT, die
 * müssen zum Ort passen, an dem man steht.
 * Bewusst nur vorwärts: rückwärts läge der Abflugort, und davon hat unterwegs niemand etwas.
 */
export function ortFuerTagWeit(reisen = [], gesamtStart = undefined, datum = '') {
  const hier = ortFuerTag(reisen, gesamtStart, datum)
  if (hier) return hier
  for (const e of etappenMitDatum(reisen, gesamtStart).filter((x) => x.von > datum)) {
    const o = ortFuerTag(reisen, gesamtStart, e.von)
    if (o) return o
  }
  return null
}

/**
 * Wie viele Tage einer Etappe sind geschrieben? Nur bis zum Stichtag zählen, sonst steht im
 * Logbuch „3 von 2 geschrieben": Ein Eintrag über mehrere Tage, der in die Zukunft reicht,
 * hakte auch Tage ab, die noch gar nicht vorbei waren.
 */
export const geschriebeneTage = (tage, heute) => (tage || []).filter((t) => t.datum <= heute && t.journal?.length).length

/** Ziele eines Tages in der Reihenfolge der Fahrt. */
export const zieleVon = (e) => (Array.isArray(e?.ziele) ? e.ziele : e?.ziel ? [e.ziel] : [])
/** Ort und Ziele als Strecke: „Exmouth → Coral Bay → Ningaloo“. */
export const streckeText = (e) => [e?.ort, ...zieleVon(e).map((z) => z.name)].filter(Boolean).join(' → ')

/** Touren für lange Listen: Laufendes und Kommendes in Planfolge, danach Vergangenes, das Neueste zuerst. */
export function zuerstAktuell(touren, eintraege, heute) {
  const stand = new Map(eintraege.map((e) => [e.reise.id, e]))
  const vonTour = (x) => stand.get(x.reise?.etappeId) || stand.get(x.id)
  const gruppe = (e) => (!e ? 2 : e.bis >= heute ? 0 : 1)
  return [...touren].sort((a, b) => {
    const ea = vonTour(a), eb = vonTour(b), ga = gruppe(ea), gb = gruppe(eb)
    if (ga !== gb) return ga - gb
    if (ga === 2) return 0
    return ga === 0 ? ea.von.localeCompare(eb.von) : eb.von.localeCompare(ea.von)
  })
}

export const VERKEHR = { auto: '🚗', flug: '✈️', bus: '🚌', bahn: '🚆', boot: '⛵' }
/** Der Weg über alle Routen einer Etappe: Orte der Reihe nach, jeweils mit dem Verkehrsmittel dorthin. */
export function reiseweg(routen = []) {
  const weg = []
  for (const r of routen) {
    (r.stops || []).forEach((s, i) => {
      const art = i ? r.art || 'auto' : null
      if (!i && weg[weg.length - 1]?.name === s.name) return
      weg.push({ name: s.name, art })
    })
  }
  return weg
}

/** Alle Etappen und Routen, die zu einer Detailseite gehören. */
export const imBereich = (reisen, etappeId, routeId) => (reisen || []).filter((r) => r.id === etappeId || r.id === routeId || (etappeId && r.etappeId === etappeId))
/** Was der Nutzer geändert hat. Berechnete Routen zählen nicht, die rechnet die App selbst nach. */
export const aenderungsZeichen = (liste) => JSON.stringify(liste.map(({ id, name, farbe, tage, von, art, etappeId, imFilm, idee, zeit, stops }) => ({ id, name, farbe, tage, von, art, etappeId, imFilm, idee: !!idee, zeit: zeit || '', stops: (stops || []).map(({ name: n, lat, lon, naechte }) => [n, lat, lon, naechte || 0]) })).sort((a, b) => a.id.localeCompare(b.id)))
/** Namen der Stopps ohne Koordinaten, jeder einmal. */
export const ohnePunkt = (liste) => [...new Set((liste || []).flatMap((r) => (r.stops || []).filter((s) => s.lat == null && s.name?.trim()).map((s) => s.name)))]
