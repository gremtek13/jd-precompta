import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as module from './envoiDuClient'
import { executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC envoiDuClient DANS send-email (MAIL-DEST-Q1 (A)). La fonction est auto-portée : ce qu'un accès client envoie
// (le message borné, l'adresse connue) se juge par une COPIE du bloc de src/lib/envoiDuClient.ts. La copie est-elle au caractère
// près ? Exécutée seule, rend-elle ce que rend le module ? La fonction s'en sert-elle, pour le client seul, avant l'envoi ?

const MODULE = readFileSync(new URL('./envoiDuClient.ts', import.meta.url), 'utf8')
const FONCTION = readFileSync(new URL('../../supabase/functions/send-email/index.ts', import.meta.url), 'utf8')
const DEBUT = '// ── DÉBUT COPIE envoiDuClient ──'
const FIN = '// ── FIN COPIE envoiDuClient ──'

function blocDe(source: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1)).toBe(-1)
  expect(f).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

type Copie = Pick<typeof module, 'refusDuMessageDuClient' | 'adresseConnue' | 'LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT' | 'REFUS_D_UNE_ADRESSE_INCONNUE'>

describe('la copie du bloc envoiDuClient dans send-email', () => {
  it('au caractère près', () => {
    expect(blocDe(FONCTION)).toBe(blocDe(MODULE))
  })

  it('exécutée seule, elle rend ce que rend le module', () => {
    const copie = executerModule<Copie>(blocDe(FONCTION))
    const messages = [null, undefined, '', 'court', 'é'.repeat(2000), 'é'.repeat(2001), ` ${'a'.repeat(2000)} `, '😀'.repeat(2000), '😀'.repeat(2001)]
    for (const m of messages) expect(copie.refusDuMessageDuClient(m), String(m).slice(0, 12)).toBe(module.refusDuMessageDuClient(m))
    const grilles: [string, (string | null)[]][] = [
      ['client@exemple.invalid', ['Client@Exemple.INVALID']], [' client@exemple.invalid ', [null, 'client@exemple.invalid']],
      ['autre@exemple.invalid', ['client@exemple.invalid', null]], ['', ['']], ['client@exemple.invalid', []],
    ]
    for (const [d, c] of grilles) expect(copie.adresseConnue(d, c), d).toBe(module.adresseConnue(d, c))
  })

  it('la fonction s’en sert, pour le client seul, avant le plafond et l’envoi', () => {
    const garde = FONCTION.indexOf('  if (!lus.droits.cabinet) {\n    const refusMessage = refusDuMessageDuClient(messagePerso)')
    expect(garde).toBeGreaterThan(-1)
    expect(FONCTION.indexOf('if (!adresseConnue(adresse, connues.adresses)) return json({ error: REFUS_D_UNE_ADRESSE_INCONNUE }, 400)', garde)).toBeGreaterThan(garde)
    expect(garde).toBeLessThan(FONCTION.indexOf('  if (!lus.droits.cabinet || relanceDeDemande) {'))
    expect(garde).toBeLessThan(FONCTION.indexOf('resend.emails.send('))
  })
})

describe('envoiDuClient', () => {
  it.each<[string, string | null, boolean]>([
    ['1. absent', null, false],
    ['2. 2 000 caractères', 'a'.repeat(2000), false],
    ['3. 2 001 caractères', 'a'.repeat(2001), true],
    ['4. les blancs autour ne comptent pas', `  ${'a'.repeat(2000)}  `, false],
    ['5. un emoji compte pour un', '😀'.repeat(2000), false],
    ['6. 2 001 emoji', '😀'.repeat(2001), true],
  ])('le message : %s', (_cas, message, refuse) => {
    expect(module.refusDuMessageDuClient(message) !== null).toBe(refuse)
  })

  it('le refus dit la longueur et la borne', () => {
    expect(module.refusDuMessageDuClient('a'.repeat(2001))).toBe('Ton message compte 2001 caractères : il en tient 2000 au plus. Raccourcis-le, puis renvoie.')
  })

  it.each<[string, string, (string | null)[], boolean]>([
    ['1. l’adresse mémorisée', 'client@exemple.invalid', ['client@exemple.invalid', null], true],
    ['2. celle du contact, la casse et les blancs mis à part', ' CLIENT@exemple.invalid', [null, 'client@EXEMPLE.invalid'], true],
    ['3. une autre adresse', 'autre@exemple.invalid', ['client@exemple.invalid'], false],
    ['4. aucune adresse connue', 'client@exemple.invalid', [null, null], false],
    ['5. un destinataire vide face à une adresse vide', '', [''], false],
    ['6. un préfixe n’est pas l’adresse', 'client@exemple.inv', ['client@exemple.invalid'], false],
  ])('l’adresse : %s', (_cas, destinataire, connues, attendu) => {
    expect(module.adresseConnue(destinataire, connues)).toBe(attendu)
  })
})
