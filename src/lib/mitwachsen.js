// Ein Textfeld, das mit dem Text mitwächst.
//
// Das große Feld im Tagebuch war zwei Zeilen hoch. Wer mehr als drei Sätze schreibt, sieht
// davon nur noch einen Ausschnitt und scrollt im Feld herum, während er tippt. Am Telefon
// hilft auch `resize: vertical` nicht: Safari zeichnet den Griff zum Ziehen dort gar nicht.
//
// Die Aktion misst nach jedem Zeichen, wie hoch der Text wirklich ist, und setzt die Höhe
// darauf. Kleiner als die Zeilen aus `rows` wird das Feld nie, größer als `max` auch nicht;
// ab dort scrollt es wie vorher. Wer am Rechner selbst am Griff zieht, behält seine Höhe:
// Wir merken uns, welche Höhe wir zuletzt gesetzt haben, und halten uns raus, sobald die
// wirkliche davon abweicht.
//
// Aufruf: <textarea rows="4" use:mitwachsen={{ text: wert }}></textarea>
// Der Text gehört in die Klammer, damit das Feld auch dann nachmisst, wenn er nicht vom
// Tippen kommt (anderer Tag aufgeschlagen, Backup eingespielt).

/** Höchste Höhe, wenn keine mitgegeben wurde: gut die halbe Bildschirmhöhe. */
const standardMax = () => Math.max(260, Math.round((globalThis.innerHeight || 800) * 0.6))

export function mitwachsen(node, p = {}) {
  if (!node || typeof getComputedStyle !== 'function') return {}
  const stil = getComputedStyle(node)
  // scrollHeight kennt den Rahmen nicht, die gesetzte Höhe bei border-box schon.
  const randZu = stil.boxSizing === 'border-box'
    ? (parseFloat(stil.borderTopWidth) || 0) + (parseFloat(stil.borderBottomWidth) || 0)
    : -((parseFloat(stil.paddingTop) || 0) + (parseFloat(stil.paddingBottom) || 0))
  // Die Höhe aus `rows`, gemessen bevor wir zum ersten Mal etwas anfassen.
  const mindestens = node.offsetHeight || 0
  let gesetzt = null

  const passe = () => {
    if (gesetzt !== null && Math.abs(node.offsetHeight - gesetzt) > 2) {
      node.style.overflowY = 'auto'   // von Hand gezogen: Höhe bleibt, Scrollen bleibt möglich
      return
    }
    const max = p.max || standardMax()
    node.style.height = 'auto'
    const noetig = node.scrollHeight + randZu
    node.style.height = Math.min(max, Math.max(mindestens, noetig)) + 'px'
    node.style.overflowY = noetig > max ? 'auto' : 'hidden'
    gesetzt = node.offsetHeight
  }

  passe()
  node.addEventListener('input', passe)
  globalThis.addEventListener?.('resize', passe)
  return {
    update(neu) { p = neu || {}; passe() },
    destroy() {
      node.removeEventListener('input', passe)
      globalThis.removeEventListener?.('resize', passe)
    },
  }
}
