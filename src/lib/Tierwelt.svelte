<script>
  import { t, tn, je } from './i18n.js'
  // Tierwelt-Album: alle Arten als Kacheln. Gesehene in Farbe mit erstem Datum und Ort,
  // offene ausgegraut. Quelle sind die Sichtungen im Logbuch und „Lebend gesehen“.
  import { get } from 'svelte/store'
  import { journal, neuerJournalEintrag, updateJournalEintrag, ready } from './userdata.js'
  import { album, ART, mitSichtung, schnellHoch, schnellRunter, schnellZahl } from './tierwelt.js'
  import { standort, standortFrisch } from './standort.js'
  import { heuteTag } from './heute.js'
  import { haptic } from './haptik.js'
  import { zielEintrag } from './foto-zuordnung.js'
  import { tagMonat, tagMonatJahr } from './format.js'
  import { geh } from './navigation.js'
  import { zeigeToast } from './toast.js'
  import { dauer, klapp } from './motion.js'
  import SichtungFormular from './SichtungFormular.svelte'

  let { orte = [], ontag = (d) => geh('logbuch/tag/' + d) } = $props()

  const alb = $derived(album($journal))
  // Schnell zählen: Ein Tipp auf die Kachel ist ein Tier mehr, ohne Blatt und ohne Rückfrage.
  // Die Wahl bleibt am Gerät (nicht im Backup), wie Schriftgröße und Design.
  const SCHNELL_KEY = 'tb-tierwelt-schnell'
  let schnell = $state((() => { try { return localStorage.getItem(SCHNELL_KEY) !== 'aus' } catch { return true } })())
  function setzeSchnell(an) { schnell = an; try { localStorage.setItem(SCHNELL_KEY, an ? 'an' : 'aus') } catch {} }

  let gewaehlt = $state(null)     // Art-ID oder 'eigen:…'
  let formArt = $state(null)      // null = zu, '' = ohne Vorauswahl
  let detail = $state(null)

  const info = $derived(gewaehlt ? (alb.arten.find((a) => a.id === gewaehlt) || alb.eigene.find((a) => a.id === gewaehlt) || null) : null)

  function waehle(id) {
    gewaehlt = gewaehlt === id ? null : id
    formArt = null
    if (gewaehlt) requestAnimationFrame(() => detail?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }
  function eintragen(art = '') { formArt = art; gewaehlt = art || null }

  /** Sichtungen des heutigen Eintrags, für das Minus und die Zahl auf der Kachel.
   *  Derselbe Weg wie beim Zählen (zielEintrag): Ein Eintrag kann mehrere Tage umfassen, und
   *  dann liegt das Gezählte dort. Mit einem reinen Datumsvergleich blieb die Kachel leer,
   *  obwohl die Sichtung geschrieben war. */
  const heuteSichtungen = $derived.by(() => {
    const e = zielEintrag($journal || [], $heuteTag)
    return Array.isArray(e?.sichtungen) ? e.sichtungen : []
  })

  /**
   * Ein Tier mehr oder weniger, ohne Umweg. Der Ort wird still mitgeschrieben, wenn einer da
   * ist; gefragt wird nie. Gibt es für heute noch keinen Logbuch-Tag, legt der erste Tipp ihn an.
   */
  function zaehle(art, hoch) {
    const j = get(journal)
    const ziel = zielEintrag(j, $heuteTag)
    const vorher = Array.isArray(ziel?.sichtungen) ? ziel.sichtungen : []
    const pos = standortFrisch($standort) ? { lat: $standort.lat, lon: $standort.lon } : {}
    const neu = hoch ? schnellHoch(vorher, art, pos) : schnellRunter(vorher, art)
    if (neu.length === vorher.length && neu.every((x, i) => x === vorher[i])) return
    if (ziel) updateJournalEintrag(ziel.id, { sichtungen: neu })
    else if (hoch) { const id = neuerJournalEintrag({ datum: $heuteTag }); updateJournalEintrag(id, { sichtungen: neu }) }
    haptic(hoch ? 12 : 8)
  }

  // Tippen zählt, langes Drücken öffnet alles. Ohne Schnellmodus bleibt es beim alten Verhalten.
  let halten = null
  // Abbrechen muss den Merker leeren, nicht nur die Uhr stoppen: sonst zählt ein späteres
  // Loslassen noch hoch, obwohl die Geste längst abgebrochen war.
  const abbruch = () => { clearTimeout(halten); halten = null }
  function runter(a) {
    if (!schnell) return
    clearTimeout(halten)
    halten = setTimeout(() => { halten = null; waehle(a.id) }, 500)
  }
  function hoch(a) {
    if (!schnell) { waehle(a.id); return }
    if (halten === null) return          // langes Drücken hat schon geöffnet
    clearTimeout(halten); halten = null
    zaehle(a.id, true)
  }

  function speichern(roh, datum, bis) {
    const d = datum || ''
    const s = bis ? { ...roh, bis } : roh
    const ziel = zielEintrag(get(journal), d)
    if (ziel) updateJournalEintrag(ziel.id, { sichtungen: mitSichtung(ziel.sichtungen, s) })
    else {
      const id = neuerJournalEintrag({ datum: d, bis: bis || undefined, ort: s.ort || '' })
      updateJournalEintrag(id, { sichtungen: [s] })
    }
    formArt = null
    gewaehlt = ART[s.art] ? s.art : null
    zeigeToast(bis ? je(`${ART[s.art]?.name || s.name}: ${tagMonat(d)} bis ${tagMonat(bis)} eingetragen`, `${ART[s.art]?.name || s.name}: ${tagMonat(d)} to ${tagMonat(bis)} added`) : t('{wert} am {tagMonat} eingetragen', { wert: ART[s.art]?.name || s.name, tagMonat: tagMonat(d) }), 'ok')
  }
  const kurzOrt = (s) => s?.ort || ''
</script>

<section class="tw" aria-labelledby="tw-titel">
  <header class="tw-kopf">
    <div>
      <h2 id="tw-titel">{t('Tierwelt')}</h2>
      <p class="tw-stand">{#if $ready}<b>{t('{gesehen} von {gesamt}', { gesehen: alb.gesehen, gesamt: alb.gesamt })}</b> {t('gesehen')}{#if alb.eigene.length}{tn(alb.eigene.length, ', dazu {n} weitere Art', ', dazu {n} weitere Arten')}{/if}{/if}</p>
    </div>
    <button class="btn" onclick={() => eintragen('')}>{t('+ Sichtung')}</button>
  </header>
  <div class="tw-schalter" role="group" aria-label={t('Wie eine Sichtung eingetragen wird')}>
    <button type="button" class:an={schnell} aria-pressed={schnell} onclick={() => setzeSchnell(true)}>⚡ {t('Schnell zählen')}</button>
    <button type="button" class:an={!schnell} aria-pressed={!schnell} onclick={() => setzeSchnell(false)}>📍 {t('Mit Ort & Zeit')}</button>
  </div>
  {#if schnell}
    <p class="tw-hinweis">{t('Tippen zählt hoch, − nimmt den letzten Tipp zurück. Lange drücken öffnet Ort, Zeit und Foto.')}</p>
  {/if}

  <!-- Erst zeigen, wenn die Daten aus der Datenbank da sind. Sonst stand nach jedem Start
       kurz „0 von 20 gesehen“ da und alle Kacheln grau, obwohl längst etwas drin war
       (am Android beim Runterziehen gut zu sehen). Lieber einen Moment nichts. -->
  {#if $ready}
  <div class="tw-balken" role="progressbar" aria-label={t('Arten gesehen')} aria-valuemin="0" aria-valuemax={alb.gesamt} aria-valuenow={alb.gesehen}>
    <span style="transform: scaleX({alb.gesamt ? alb.gesehen / alb.gesamt : 0})"></span>
  </div>

  {#if formArt === ''}
    <div transition:klapp={{ duration: dauer(220) }}>
      <SichtungFormular {orte} mitDatum onspeichern={speichern} onabbrechen={() => (formArt = null)} />
    </div>
  {/if}

  <ul class="tw-raster">
    {#each alb.arten as a, i (a.id)}
      {@const zurueck = schnellZahl(heuteSichtungen, a.id)}
      <li style="--i:{i}" class:tw-zaehlbar={schnell}>
        <button class="tw-kachel" class:gesehen={a.gesehen} class:aktiv={gewaehlt === a.id} aria-expanded={!schnell && gewaehlt === a.id}
          onpointerdown={() => runter(a)} onpointerup={() => hoch(a)} onpointercancel={abbruch} onpointerleave={abbruch}
          aria-label="{a.name}, {a.gesehen ? t('gesehen, zuerst am {tagMonatJahr}', { tagMonatJahr: tagMonatJahr(a.erste.datum) }) : t('noch nicht gesehen')}{schnell ? t(', tippen zählt eins dazu') : ''}">
          <span class="tw-emoji" aria-hidden="true">{a.emoji}</span>
          <span class="tw-name">{a.name}</span>
          {#if a.gesehen}
            <span class="tw-meta">{a.erste.datum ? tagMonat(a.erste.datum) : ''}{#if kurzOrt(a.erste)}, {kurzOrt(a.erste)}{/if}</span>
            {#if a.tiere > 0}<span class="tw-zahl">{a.tiere}</span>{/if}
          {:else}
            <span class="tw-meta">{a.hinweis || je('noch offen', 'not seen yet')}</span>
          {/if}
        </button>
        {#if schnell && zurueck > 0}
          <button type="button" class="tw-minus" onclick={() => zaehle(a.id, false)} aria-label={t('{name}: einen Tipp zurücknehmen', { name: a.name })}>−</button>
        {/if}
      </li>
    {/each}
  </ul>

  {#if alb.eigene.length}
    <h3 class="tw-unter">{t('Außerdem gesehen')}</h3>
    <ul class="tw-raster">
      {#each alb.eigene as a (a.id)}
        <li>
          <button class="tw-kachel gesehen" class:aktiv={gewaehlt === a.id} aria-expanded={gewaehlt === a.id} onclick={() => waehle(a.id)}>
            <span class="tw-emoji" aria-hidden="true">{a.emoji}</span>
            <span class="tw-name">{a.name}</span>
            <span class="tw-meta">{a.erste.datum ? tagMonat(a.erste.datum) : ''}{#if kurzOrt(a.erste)}, {kurzOrt(a.erste)}{/if}</span>
            {#if a.anzahl > 1}<span class="tw-zahl">{a.anzahl}×</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {:else}
    <div class="tw-laedt" aria-hidden="true"></div>
  {/if}

  {#if info}
    <div class="tw-detail" bind:this={detail} transition:klapp={{ duration: dauer(220) }} role="region" aria-labelledby="tw-d-titel">
      <div class="tw-d-kopf">
        <span class="tw-d-emoji" aria-hidden="true">{info.emoji}</span>
        <div>
          <h3 id="tw-d-titel">{info.name}</h3>
          <p>{info.gesehen ? tn(info.anzahl, '{n} Sichtung', '{n} Sichtungen') + (info.tiere > info.anzahl ? ', ' + t('{n} Tiere', { n: info.tiere }) : '') : (info.hinweis ? t('Noch nicht gesehen. {hinweis}.', { hinweis: info.hinweis }) : t('Noch nicht gesehen.'))}</p>
        </div>
      </div>
      {#if info.sichtungen.length}
        <ul class="tw-d-liste">
          {#each info.sichtungen as s (s.id)}
            <li>
              {#if s.foto}<img src={s.foto} alt={t('Foto: {name}', { name: info.name })} loading="lazy" />{/if}
              <div class="tw-d-txt">
                {#if s.datum}<button class="tw-d-tag" onclick={() => ontag(s.datum)}>{s.bis ? `${tagMonat(s.datum)} – ${tagMonatJahr(s.bis)}` : tagMonatJahr(s.datum)}</button>{/if}
                <span>{[s.ort, (s.anzahl || 1) > 1 ? t('{n} Tiere', { n: s.anzahl }) : '', s.strassenrand ? t('am Straßenrand') : ''].filter(Boolean).join(', ')}</span>
                {#if s.notiz}<small>{s.notiz}</small>{/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
      {#if formArt === info.id}
        <div transition:klapp={{ duration: dauer(220) }}>
          <SichtungFormular art={info.id} {orte} mitDatum onspeichern={speichern} onabbrechen={() => (formArt = null)} />
        </div>
      {:else if ART[info.id]}
        <button class="btn" onclick={() => (formArt = info.id)}>{info.gesehen ? t('Wieder gesehen: eintragen') : t('Gesehen: eintragen')}</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .tw { display: flex; flex-direction: column; gap: 14px; }
  .tw-kopf { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .tw-kopf h2 { margin: 0; font-size: calc(23px * var(--schrift, 1)); }
  .tw-stand { margin: 2px 0 0; font-size: calc(14.5px * var(--schrift, 1)); color: var(--muted); font-variant-numeric: tabular-nums; }
  .tw-stand b { color: var(--ink); }
  .tw-balken { height: 8px; border-radius: 4px; background: var(--flaeche-2); overflow: hidden; }
  .tw-balken span { display: block; height: 100%; background: var(--ok); transform-origin: left; transition: transform var(--t-slow) var(--ease-out); }

  /* Platzhalter, solange geladen wird: hält die Höhe, damit beim Erscheinen nichts springt */
  .tw-laedt { min-height: 260px; }
  .tw-raster { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .tw-kachel {
    position: relative; width: 100%; min-height: 112px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 3px;
    padding: 10px 6px 8px; border-radius: var(--radius-m); border: 1px dashed var(--line-stark); background: var(--flaeche);
    color: var(--muted); cursor: pointer; text-align: center;
    /* Auf dem iPhone fing langes Drücken sonst an, den Text zu markieren: Safari bricht den Tipp
       dann ab (pointercancel), und das volle Blatt ging nie auf. Geprüft am 3.12. im Simulator. */
    -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation;
    transition: transform var(--t-feder) var(--ease-federnd), border-color var(--t-fast) var(--ease-out);
  }
  .tw-kachel.gesehen { border-style: solid; border-color: var(--line); background: var(--card); color: var(--ink); box-shadow: var(--shadow); }
  .tw-kachel.aktiv { border-color: var(--brand); outline: 2px solid color-mix(in srgb, var(--brand) 30%, transparent); }
  .tw-emoji { font-size: calc(34px * var(--schrift, 1)); line-height: 1.1; filter: grayscale(1); opacity: 0.4; }
  .tw-kachel.gesehen .tw-emoji { filter: none; opacity: 1; }
  .tw-name { font-size: calc(13px * var(--schrift, 1)); font-weight: 700; line-height: 1.2; }
  .tw-meta { font-size: calc(12px * var(--schrift, 1)); line-height: 1.25; color: var(--muted); }
  .tw-schalter { display: flex; gap: 6px; background: var(--flaeche-2); padding: 4px; border-radius: 14px; margin: 10px 0 6px; }
  .tw-schalter button { flex: 1; min-height: 42px; border: none; border-radius: 11px; background: none; color: var(--muted);
    font-size: calc(13.5px * var(--schrift, 1)); font-weight: 700; cursor: pointer; }
  .tw-schalter button.an { background: var(--card); color: var(--ink); box-shadow: 0 1px 3px rgba(0, 0, 0, .25); }
  .tw-hinweis { margin: 0 0 10px; font-size: calc(12.5px * var(--schrift, 1)); color: var(--muted); text-align: center; line-height: 1.45; }
  .tw-raster li { position: relative; }
  /* Beim Zählen braucht die Zahl oben links Platz, darum rückt der Inhalt nach unten */
  .tw-zaehlbar .tw-kachel { padding-top: 28px; }
  .tw-minus { position: absolute; top: 7px; right: 7px; width: 32px; height: 32px; border-radius: 50%;
    border: 1px solid var(--line-stark); background: var(--bg); color: var(--ink); font-size: calc(19px * var(--schrift, 1));
    font-weight: 700; line-height: 1; display: grid; place-items: center; cursor: pointer; }
  /* Trefferfläche 44 px, ohne die Kachel zu sprengen */
  .tw-minus::after { content: ''; position: absolute; inset: -6px; }
  .tw-zaehlbar .tw-zahl { top: 7px; left: 7px; right: auto; min-width: 30px; height: 30px; padding: 0 8px; border-radius: 15px;
    background: var(--brand); color: #fff; font-size: calc(15px * var(--schrift, 1)); display: grid; place-items: center;
    font-variant-numeric: tabular-nums; }
  .tw-zahl { position: absolute; top: 6px; right: 8px; font-size: calc(12px * var(--schrift, 1)); font-weight: 800; color: var(--ok-text); background: var(--ok-flaeche); padding: 1px 6px; border-radius: 8px; }
  .tw-unter { margin: 4px 0 0; font-size: calc(15px * var(--schrift, 1)); color: var(--muted); }

  .tw-detail { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius-m); box-shadow: var(--shadow); padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; scroll-margin: 90px; }
  .tw-d-kopf { display: flex; align-items: center; gap: 12px; }
  .tw-d-emoji { font-size: calc(40px * var(--schrift, 1)); }
  .tw-d-kopf h3 { margin: 0; font-size: calc(18px * var(--schrift, 1)); }
  .tw-d-kopf p { margin: 2px 0 0; font-size: calc(13.5px * var(--schrift, 1)); color: var(--muted); }
  .tw-d-liste { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .tw-d-liste li { display: flex; gap: 10px; align-items: flex-start; }
  .tw-d-liste img { width: 88px; height: 66px; object-fit: cover; border-radius: 8px; flex: none; }
  .tw-d-txt { display: flex; flex-direction: column; gap: 2px; font-size: calc(14px * var(--schrift, 1)); min-width: 0; }
  .tw-d-txt small { color: var(--muted); font-size: calc(13px * var(--schrift, 1)); white-space: pre-line; }
  .tw-d-tag { align-self: flex-start; background: none; border: none; padding: 0; min-height: 32px; color: var(--brand-text); font-weight: 700; font-size: calc(14px * var(--schrift, 1)); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  @media (hover: hover) and (pointer: fine) { .tw-kachel:hover { border-color: var(--brand); } }
</style>
