// LA SAISIE D'UN MONTANT À LA FRANÇAISE, JOUÉE DANS UN VRAI NAVIGATEUR (18/12/2026) — sous le levier `banc-ecritures` du faux
// Supabase, l'onglet Cotisations reçoit « Ajouter une échéance » avec un montant appelé tapé de plusieurs façons, dans un contexte
// `fr-FR` puis `en-US`, et le script relit la ligne que le faux a reçue (`__tableDuBanc`). Avant le 18/12/2026, ce champ était un
// `<input type="number">` : sous un Chromium dont l'interface n'est pas en français (la langue du système, pas la `locale` du
// contexte), « 45,90 » y devenait 4590 et c'est 4590 qui partait. Le champ est maintenant un `ChampNombre` lu par
// `lib/saisieDecimale.ts`.
//
//   npx vite --config outils/captures/vite.config.ts        # le banc (voir vitrine.mjs ; `BANC_PORT` pour un second)
//   node outils/captures/saisiesNumeriques.mjs              # échoue sur le moindre écart
//   LANG=fr_FR.UTF-8 node outils/captures/saisiesNumeriques.mjs --lang=fr-FR   # la même passe sous une interface française
//
// Ce qu'il ne joue pas : Safari (macOS, iOS), que l'environnement n'a pas ; un champ texte s'y lit pareil, c'est ce qui a été
// choisi pour ne pas dépendre du navigateur.
import { chromium } from 'playwright-core'
import { existsSync, readdirSync } from 'node:fs'

const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)

// Ce qui se tape (ou se colle) et ce qui doit partir ; `null` : rien ne part, et la raison se dit sous le champ.
const CAS = [
  { tape: '45,90', part: 45.9 },
  { tape: '45.90', part: 45.9 },
  { tape: '1 234,56', part: 1234.56 },
  { tape: '1234,5', part: 1234.5 },
  { colle: '1\u00a0234,56 €', part: 1234.56 },
  { tape: '1,234.56', part: null, raison: /se lit de deux façons/ },
  { tape: '12,345', part: null, raison: /au centime/ },
]
const ECHEANCE = '2026-03-15'

const navigateur = await chromium.launch({ executablePath: executable, args: process.argv.slice(2) })
const fautes = []
try {
  for (const locale of ['fr-FR', 'en-US']) {
    const contexte = await navigateur.newContext({ locale, timezoneId: 'Europe/Paris', viewport: { width: 1440, height: 900 } })
    const page = await contexte.newPage()
    await page.goto(BASE)
    await page.evaluate(() => localStorage.setItem('banc-ecritures', '1'))
    for (const cas of CAS) {
      await page.goto(`${BASE}#/dossiers/d1/cotisations`)
      await page.reload()
      const champ = page.locator('#appele')
      await champ.waitFor({ timeout: 30000 })
      await page.fill('#echeance', ECHEANCE)
      await champ.click()
      if (cas.colle) await page.keyboard.insertText(cas.colle)
      else await page.keyboard.type(cas.tape)
      await champ.blur()
      const ecran = await champ.inputValue()
      await page.getByRole('button', { name: /^Ajouter/ }).first().click()
      await page.waitForTimeout(600)
      const parti = await page.evaluate((e) => window.__tableDuBanc('cotisations_declarees')
        .filter((l) => l.echeance === e).map((l) => l.montant_appele), ECHEANCE)
      const dit = (await page.locator('[role=alert], .error-text').allInnerTexts()).join(' ')
      const saisi = cas.colle ?? cas.tape
      const juste = cas.part === null
        ? parti.length === 0 && cas.raison.test(dit)
        : parti.length === 1 && parti[0] === cas.part && ecran === saisi
      console.log(`${juste ? 'ok  ' : 'FAUX'} ${locale} « ${saisi} » → écran « ${ecran} », parti ${JSON.stringify(parti)}${dit ? ` — ${dit.slice(0, 120)}` : ''}`)
      if (!juste) fautes.push(`${locale} « ${saisi} »`)
    }
    await contexte.close()
  }
} finally {
  await navigateur.close()
}
if (fautes.length > 0) {
  console.error(`${fautes.length} faute${fautes.length > 1 ? 's' : ''} : ${fautes.join(', ')}`)
  process.exit(1)
}
console.log('Aucune faute.')
