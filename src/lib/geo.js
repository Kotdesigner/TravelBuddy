// Luftlinie zwischen zwei Punkten, an einer Stelle.
//
// Früher stand dieselbe Rechnung siebzehnmal im Code, unter sechs Namen (km,
// kmZwischen, luftKm, abstandKm, haversine, strecke) und in drei Formen: Punkte als
// { lat, lon }, vier einzelne Zahlen, und als [lon, lat] für die Karte. Mal stand da
// 2 * 6371, mal 12742, mal mit Klammer gegen Rundungsfehler, meistens ohne. Hier ist sie
// einmal, mit der Klammer, und die alten Namen zeigen von ihren Modulen aus hierher.
//
// Die Erde ist keine Kugel, für Entfernungen in dieser App reicht die Kugel trotzdem:
// der Fehler liegt unter einem halben Prozent, Straßen sind ohnehin länger als die Luftlinie.
export const RAD = Math.PI / 180
const ERDRADIUS_KM = 6371

/** Vier Zahlen: Breite und Länge des ersten Punktes, dann des zweiten. */
export function kmGrad(la1, lo1, la2, lo2) {
  const dLat = (la2 - la1) * RAD, dLon = (lo2 - lo1) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin(dLon / 2) ** 2
  // Die Klammer fängt Rundungsfehler ab: ohne sie kann die Wurzel knapp über 1 liegen,
  // und asin gibt dann NaN zurück. Das traf bei fast gleichen Punkten zu.
  return 2 * ERDRADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Zwei Punkte als { lat, lon }. */
export const km = (a, b) => kmGrad(a.lat, a.lon, b.lat, b.lon)

/** Zwei Punkte als [lon, lat], so wie die Karte sie führt. */
export const kmLonLat = (a, b) => kmGrad(a[1], a[0], b[1], b[0])
