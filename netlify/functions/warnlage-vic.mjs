// VicEmergency über die eigene Adresse holen, weil der Dienst keine CORS-Kopfzeile mehr schickt.
//
// Im August 2026 ging emergency.vic.gov.au direkt aus dem Browser, so steht es auch im Kopf von
// warnungen.js. Inzwischen antwortet der Dienst ohne `access-control-allow-origin`. Der Browser
// bricht die Anfrage dann ab, ohne dass die App etwas davon mitbekommt, und für Victoria kamen
// überhaupt keine amtlichen Warnungen mehr an. Aufgefallen ist es in der Prüfung „Medien“, die
// jede abgebrochene Anfrage auf der eigenen Seite meldet.
//
// Die Funktion holt die Datei (rund 38 KB) auf dem Server und reicht sie unverändert weiter.
// Sie nimmt nichts entgegen, gibt nichts über den Nutzer preis und speichert nichts.
// WA und QLD brauchen das nicht, die schicken ihre CORS-Kopfzeile selbst.

const QUELLE = 'https://emergency.vic.gov.au/public/osom-geojson.json'
const WARTEZEIT_MS = 12000

const KOPF = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  // Fünf Minuten zwischenspeichern: Warnungen ändern sich nicht im Sekundentakt, und so klopft
  // nicht jeder Start der App beim Dienst an.
  'cache-control': 'public, max-age=300',
}

export default async function handler(req, context = {}, { f = fetch } = {}) {
  try {
    const r = await f(QUELLE, {
      headers: { accept: 'application/json' },
      ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(WARTEZEIT_MS) } : {}),
    })
    if (!r.ok) return new Response(JSON.stringify({ fehler: `VicEmergency ${r.status}` }), { status: 502, headers: KOPF })
    return new Response(await r.text(), { status: 200, headers: KOPF })
  } catch (e) {
    return new Response(JSON.stringify({ fehler: String(e?.message || e) }), { status: 502, headers: KOPF })
  }
}

export const config = { path: '/api/warnlage-vic' }
