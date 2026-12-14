import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'
import { motsDuCabinet } from './espaceVentes'
import { REFUS_DE_LA_CASE_DEJA_PAYEE } from './factureCii'
import {
  FACTURE_DEJA_PAYEE_PREVUE, MENTION_DE_LA_FACTURE_DEJA_PAYEE, MOTS_DE_LA_CASE_DEJA_PAYEE, caseDejaPayeeOfferte,
  champDeLaCaseDejaPayee, confirmationDeLaCaseDejaPayee, mentionDeLaFactureDejaPayee, phraseDeLaCaseDejaPayee, avisDeLaRelanceDUneFactureDejaPayee,
} from './factureDejaPayee'

// LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION, LE MODULE (MANQ2-Q1 (A), docs/conceptions/69-facture-deja-payee.md) : ce que l'écran
// offre, dit et imprime, et les refus de la base confrontés au texte de la migration n° 44, collée par le cabinet le 14/12/2026
// (317). Le drapeau reste baissé : il attend l'essai d'une facture cochée sur le bac à sable de Super PDP (MANQ2Q1-Q1 (B)). Le
// cadre de la facture électronique (B2, S2, M2) : factureCii.test.ts ; l'écran, ses deux états : FactureFormModalDejaPayee.test.tsx.
// Données FICTIVES.

const NOM = 'facture_deja_payee'
const EXPORTEE = `supabase/schema/20261212090200_${NOM}.sql`
// Le texte de la migration, où qu'il soit : rangée dans l'export depuis le 14/12/2026, préparée avant.
const MIGRATIONS = [...fichiersDuSchema(), ...fichiersPrepares()].filter((f) => new RegExp(`/\\d{14}_${NOM}\\.sql$`).test(f.chemin))
const MIGRATION = MIGRATIONS[0]
const depot = new URL('../../', import.meta.url).pathname

describe('la case s’offre là où la base l’accepte', () => {
  it('sur une facture dont aucune ligne ne reprend un acompte — une facture d’acompte comprise —, jamais sur un avoir', () => {
    expect(caseDejaPayeeOfferte('facture', [])).toBe(true)
    const ligne = { designation: 'Séance' }
    expect(caseDejaPayeeOfferte('facture', [ligne, { ...ligne, reprise_facture_id: null }, { ...ligne, reprise_facture_id: undefined }])).toBe(true)
    expect(caseDejaPayeeOfferte('avoir', [])).toBe(false)
    expect(caseDejaPayeeOfferte('avoir', [{ ...ligne, reprise_facture_id: null }])).toBe(false)
    // La facture finale d'un devis, qui reprend un acompte : le cadre « après acompte » (B4, S4, M4), jamais « déjà payée ».
    expect(caseDejaPayeeOfferte('facture', [{ ...ligne, reprise_facture_id: null }, { designation: 'Reprise', reprise_facture_id: 'fa1' }])).toBe(false)
  })

  it('la clé de l’en-tête : vraie seulement offerte ET cochée — une case qui ne s’offre plus part fausse', () => {
    expect(champDeLaCaseDejaPayee(true, true)).toEqual({ deja_payee: true })
    expect(champDeLaCaseDejaPayee(true, false)).toEqual({ deja_payee: false })
    expect(champDeLaCaseDejaPayee(false, true)).toEqual({ deja_payee: false })
    expect(champDeLaCaseDejaPayee(false, false)).toEqual({ deja_payee: false })
  })
})

describe('ce que l’écran dit avant le clic, et ce que la facture imprime', () => {
  it('la phrase sous la case nomme le cadre donné et celui qu’il remplace, selon la nature, et ce qu’elle n’écrit pas', () => {
    expect(phraseDeLaCaseDejaPayee('biens')).toContain('« déjà payée » (B2) au lieu de B1')
    expect(phraseDeLaCaseDejaPayee('services')).toContain('« déjà payée » (S2) au lieu de S1')
    expect(phraseDeLaCaseDejaPayee('mixte')).toContain('« déjà payée » (M2) au lieu de M1')
    for (const nature of ['', null] as const) {
      expect(phraseDeLaCaseDejaPayee(nature)).toContain('« déjà payée » (B2, S2 ou M2, selon la nature) au lieu de B1, S1 ou M1')
    }
    for (const nature of ['biens', 'services', 'mixte', '', null] as const) {
      const phrase = phraseDeLaCaseDejaPayee(nature)
      expect(phrase).toContain('la case se fige avec la validation')
      expect(phrase).toContain('Elle n’enregistre aucun encaissement')
      // MANQ2Q1-Q1 (B) : BT-113 au TTC, BT-115 à zéro, dits avant le clic ; MANQ2Q1-Q4 (A) : l'échéance, au jour du paiement.
      expect(phrase).toContain('le montant payé égal au total TTC et le net à payer à zéro')
      expect(phrase.endsWith('L’échéance se saisit comme sur toute facture, au jour du paiement.')).toBe(true)
    }
  })

  it('la confirmation d’une validation : rien sans la case ; cochée, le cadre et l’absence d’encaissement', () => {
    expect(confirmationDeLaCaseDejaPayee(false, 'services')).toBeNull()
    expect(confirmationDeLaCaseDejaPayee(true, 'services')).toBe(
      'Elle se dit déjà payée : sa facture électronique partira sous le cadre « déjà payée » (S2), son net à payer à zéro, et la '
      + 'case se figera avec elle. Aucun encaissement ne s’enregistre pour autant.',
    )
    expect(confirmationDeLaCaseDejaPayee(true, 'biens')).toContain('(B2)')
    expect(confirmationDeLaCaseDejaPayee(true, 'mixte')).toContain('(M2)')
    expect(confirmationDeLaCaseDejaPayee(true, '')).toContain('(B2, S2 ou M2, selon la nature)')
  })

  it('la mention sous les totaux : d’une facture qui porte la case, jamais d’un avoir ni d’une facture d’avant la migration', () => {
    expect(mentionDeLaFactureDejaPayee({ type: 'facture', deja_payee: true })).toBe(MENTION_DE_LA_FACTURE_DEJA_PAYEE)
    expect(MENTION_DE_LA_FACTURE_DEJA_PAYEE).toBe('Facture déjà payée.')
    expect(mentionDeLaFactureDejaPayee({ type: 'facture', deja_payee: false })).toBeNull()
    // Lue avant la migration, la colonne manque : la facture d'hier.
    expect(mentionDeLaFactureDejaPayee({ type: 'facture' })).toBeNull()
    expect(mentionDeLaFactureDejaPayee({ type: 'avoir', deja_payee: true })).toBeNull()
  })

  it('aucun mot ne tutoie ni ne vouvoie : le formulaire et l’aperçu servent les deux espaces', () => {
    const textes = [
      ...(['biens', 'services', 'mixte', ''] as const).flatMap((n) => [phraseDeLaCaseDejaPayee(n), confirmationDeLaCaseDejaPayee(true, n)!]),
      MENTION_DE_LA_FACTURE_DEJA_PAYEE, ...Object.values(MOTS_DE_LA_CASE_DEJA_PAYEE),
    ]
    for (const t of textes) {
      expect(t, t).not.toMatch(/\b(tu|te|ton|ta|tes|toi|vous|votre|vos)\b/i)
      // Ni les formes du cabinet que le client ne lit jamais (un onglet, le vouvoiement, l'impératif en « -ez »…).
      expect(motsDuCabinet(t), t).toEqual([])
    }
  })
})

describe('les refus, ceux de la n° 44 et du générateur de la facture électronique', () => {
  it('rangée dans l’export (317), une seule fois, plus préparée ; son retour et son essai restent ; le drapeau reste baissé', () => {
    expect(MIGRATIONS.map((f) => f.chemin)).toEqual([EXPORTEE])
    expect(fichiersPrepares().filter((f) => f.chemin.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(migrationRangee(NOM)).toBe(true)
    expect(existsSync(`${depot}supabase/preparees/retour/20261212090300_retour_${NOM}.sql`)).toBe(true)
    expect(existsSync(`${depot}supabase/essais/factureDejaPayee.sql`)).toBe(true)
    // La migration en base ne suffit pas : le drapeau se lève avec la constante des deux fonctions qui transmettent, redéployées
    // dans la même séance, après l'essai d'une facture cochée sur le bac à sable de Super PDP (MANQ2Q1-Q1 (B)).
    expect(FACTURE_DEJA_PAYEE_PREVUE).toBe(false)
  })

  it('chaque refus du module y est écrit mot pour mot, dans l’ordre de la base : la forme, l’avoir, la reprise d’un acompte', () => {
    const texte = MIGRATION.texte
    expect(Object.keys(MOTS_DE_LA_CASE_DEJA_PAYEE)).toEqual(['forme', 'avoir', 'reprise'])
    const positions = Object.values(MOTS_DE_LA_CASE_DEJA_PAYEE).map((mots) => {
      expect(texte, mots).toContain(`'${mots}'`)
      // Une fois dans le corps de `enregistrer_facture`, jamais ailleurs : un refus copié deux fois dériverait.
      expect(texte.split(`'${mots}'`)).toHaveLength(2)
      return texte.indexOf(`'${mots}'`)
    })
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('le générateur de la facture électronique refuse la case sous les mêmes mots (la base et l’émission ne se contredisent pas)', () => {
    expect(MOTS_DE_LA_CASE_DEJA_PAYEE.avoir).toBe(REFUS_DE_LA_CASE_DEJA_PAYEE.avoir)
    expect(MOTS_DE_LA_CASE_DEJA_PAYEE.reprise).toBe(REFUS_DE_LA_CASE_DEJA_PAYEE.reprise)
  })

  it('la base pose la case de qui valide : absente, un brouillon garde la sienne et une facture neuve la prend fausse ; un avoir ne la porte pas', () => {
    const texte = MIGRATION.texte.replace(/\s+/g, ' ')
    expect(texte).toContain('add column deja_payee boolean not null default false')
    expect(texte).toContain("add constraint factures_emises_deja_payee_d_une_facture check (not deja_payee or type = 'facture')")
    expect(texte).toContain("coalesce((p_facture->>'deja_payee')::boolean, false)")
    expect(texte).toContain(
      "deja_payee = case when p_facture ? 'deja_payee' then coalesce((p_facture->>'deja_payee')::boolean, false) else deja_payee end,",
    )
    // La reprise d'un acompte se juge sur la facture telle qu'elle est écrite (après la mise à jour du brouillon), à chaque
    // enregistrement : avant le seul bloc `if p_valider then`, jamais dedans.
    const miseAJour = texte.indexOf("deja_payee = case when p_facture ? 'deja_payee'")
    const reprise = texte.indexOf(`'${MOTS_DE_LA_CASE_DEJA_PAYEE.reprise}'`)
    expect(texte.split('if p_valider then')).toHaveLength(2)
    expect(miseAJour).toBeGreaterThan(0)
    expect(reprise).toBeGreaterThan(miseAJour)
    expect(texte.indexOf('if p_valider then')).toBeGreaterThan(reprise)
  })

  it('seuls le formulaire, l’aperçu, la copie en PDF, la lecture des contrôles et l’onglet (la relance, MANQ2Q1-Q7) importent le module, et chacun lit le drapeau', () => {
    const racine = new URL('../', import.meta.url).pathname.replace(/\/$/, '')
    const appelants: string[] = []
    const parcourir = (dossier: string) => {
      for (const e of readdirSync(dossier, { withFileTypes: true })) {
        const chemin = `${dossier}/${e.name}`
        if (e.isDirectory()) parcourir(chemin)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !chemin.includes('/test/')
          && /['"][^'"\n]*\/factureDejaPayee['"]/.test(readFileSync(chemin, 'utf8'))) appelants.push(chemin)
      }
    }
    parcourir(racine)
    const nommes = appelants.map((c) => c.slice(racine.length + 1)).sort()
    expect(nommes).toEqual([
      'lib/dejaPayeesSansEncaissementLecture.ts', 'lib/pdfFactureFigee.ts', 'pages/dossier/FactureApercu.tsx', 'pages/dossier/FactureFormModal.tsx',
      'pages/dossier/FacturesTab.tsx',
    ])
    for (const c of appelants) expect(readFileSync(c, 'utf8'), c).toMatch(/\bFACTURE_DEJA_PAYEE_PREVUE\b/)
  })
})

// MANQ2Q1-Q7 (A) : la fenêtre de relance d'une facture cochée dit d'enregistrer son encaissement, sans rien refuser.
describe('avisDeLaRelanceDUneFactureDejaPayee', () => {
  it('une facture cochée seule : l’avis ; une facture non cochée ou un avoir : rien', () => {
    expect(avisDeLaRelanceDUneFactureDejaPayee({ type: 'facture', deja_payee: true })).toMatch(/enregistrez son encaissement/)
    expect(avisDeLaRelanceDUneFactureDejaPayee({ type: 'facture', deja_payee: false })).toBeNull()
    expect(avisDeLaRelanceDUneFactureDejaPayee({ type: 'facture' })).toBeNull()
    expect(avisDeLaRelanceDUneFactureDejaPayee({ type: 'avoir', deja_payee: true })).toBeNull()
  })
})
