<script>
  // Beim Öffnen leuchtet einmal fein die Temperatur am rechten Rand auf. Je höher die Zahl steht,
  // desto wärmer ist es. Es gilt der echte Standort; ohne den ein Stopp aus der heutigen Etappe.
  // Bewusst nicht meinePosition aus warnlage-dienst.js: dort zählt im Testmodus ein ausgedachter
  // Ort, und der soll die echte Temperatur nicht überschreiben.
  import { standort } from './standort.js'
  import { effekte } from './effekte.js'
  import { online } from './netz.js'
  import { temperaturJetzt, tempHoehe, tempFarbe } from './stimmung.js'
  import { reisen, gesamtStart } from './userdata.js'
  import { ortFuerTag } from './plan.js'
  import { heuteTag } from './heute.js'

  const FRIST = 60000, PAUSE = 600000, GPS_WARTEN = 5000
  let wert = $state(null), lauf = $state(0)
  let offenSeit = Date.now(), fertig = false, wegSeit = 0, fragt = false, vomStandort = false

  // Der echte Standort löst einen Ersatzwert auch dann noch ab, wenn das GPS erst spät kommt.
  // Vorher war nach dem ersten Wert Schluss, und auf dem Telefon gewann fast immer der Ersatz.
  async function versuche(pos, echt = false) {
    if (fragt || !pos || !$online || !$effekte.temperatur || Date.now() - offenSeit > FRIST) return
    if (fertig && (vomStandort || !echt)) return
    fragt = true
    const t = await temperaturJetzt(pos)
    fragt = false
    if (t == null || (fertig && (vomStandort || !echt))) return
    fertig = true; vomStandort = echt
    wert = Math.round(t); lauf++
  }
  // Ohne GPS (Safari gibt es unter http://localhost nicht her) gilt ein Stopp aus der Etappe,
  // in der heute liegt. Dem echten Standort bleibt ein kurzer Vorsprung, und er darf nachkommen.
  const ersatz = $derived(ortFuerTag($reisen, $gesamtStart, $heuteTag))
  $effect(() => {
    const p = $standort, e = ersatz
    if (p) { versuche(p, true); return }
    if (!e) return
    const warten = setTimeout(() => versuche(e), GPS_WARTEN)
    return () => clearTimeout(warten)
  })
  $effect(() => {
    const sicht = () => {
      if (document.hidden) { wegSeit = Date.now(); return }
      if (wegSeit && Date.now() - wegSeit >= PAUSE) { offenSeit = Date.now(); fertig = false; vomStandort = false; versuche($standort || ersatz, !!$standort) }
    }
    document.addEventListener('visibilitychange', sicht)
    return () => document.removeEventListener('visibilitychange', sicht)
  })
</script>

{#key lauf}
  {#if wert != null}
    <div class="tg" style="top:{tempHoehe(wert)}%;--tf:{tempFarbe(wert)}" aria-hidden="true" onanimationend={() => (wert = null)}>{wert}°</div>
  {/if}
{/key}

<style>
  .tg { position: fixed; right: calc(7px + env(safe-area-inset-right, 0px)); z-index: 90; translate: 0 -50%; color: var(--tf); font-size: calc(30px * var(--schrift, 1)); font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; text-shadow: 0 0 10px var(--tf), 0 0 2px rgba(0, 0, 0, .35); pointer-events: none; transform-origin: right center; animation: tg-leuchten 1500ms cubic-bezier(.2, .7, .3, 1) 500ms both; }
  @keyframes tg-leuchten {
    0% { opacity: 0; transform: scale(1); }
    10% { opacity: .85; transform: scale(1); }
    55% { opacity: .55; transform: scale(.42); }
    100% { opacity: 0; transform: scale(.3); }
  }
  @media (prefers-reduced-motion: reduce) {
    .tg { animation-name: tg-still; }
    @keyframes tg-still { 0%, 100% { opacity: 0; } 20%, 60% { opacity: .7; } }
  }
</style>
