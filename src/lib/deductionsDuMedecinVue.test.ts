import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN, REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN } from './deductionsDuMedecinEnBase'
import {
  calculDeLaLigne, COLONNES_DES_DEDUCTIONS_DU_MEDECIN, confirmationDeLaPose, deductionsDeLaLigne, exerciceDeLaForme, gesteRetenu,
  jugerLaSaisie, phraseDeLOption, retraitRetenu, SAISIE_VIERGE, saisieDeLaLigne, sectionOfferte,
  type ContexteDeLaSaisie, type DeductionsDuMedecinEnBase, type SaisieDesDeductions, type SourceDuRefus,
} from './deductionsDuMedecinVue'

// LES DÉDUCTIONS DU MÉDECIN, À L'ÉCRAN : la forme d'une ligne et ses colonnes confrontées à la préparée 31 ; chaque contrainte et
// chaque refus de la garde atteint par le jugement d'avant le clic ; la section offerte sur un code de médecin ou des lignes lues ;
// le calcul du module montré sans jamais inventer le montant de DF.

// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (07/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_deductions_du_medecin\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

const ligne = (l: Partial<DeductionsDuMedecinEnBase> = {}): DeductionsDuMedecinEnBase => ({
  id: 'm1', dossier_id: 'd1', annee: 2025, secteur: 'secteur_1', categorie: 'omnipraticien', option_2_pourcent: true,
  option_2_pourcent_saisie_le: '2025-01-02T09:00:00+00:00', honoraires_conventionnels_centimes: 8_000_000,
  depot_de_la_2035: 'deposee_dans_le_delai', modifiee_le: '2025-01-02T09:00:00+00:00', ...l,
})
const contexte = (c: Partial<ContexteDeLaSaisie> = {}): ContexteDeLaSaisie =>
  ({ dossierId: 'd1', annee: 2026, anneesValidees: [], lignes: [], remplace: null, ...c })
const saisie = (s: Partial<SaisieDesDeductions> = {}): SaisieDesDeductions => ({ ...SAISIE_VIERGE, ...s })
const source = (j: ReturnType<typeof jugerLaSaisie>): SourceDuRefus | null => j.ok ? null : j.source

describe('la ligne et ses colonnes, contre la préparée 31', () => {
  it('les colonnes lues sont celles de la table, sans l’auteur ni la création', () => {
    const corps = /create table public\.deductions_du_medecin \(([\s\S]*?)\n\);/i.exec(MIGRATION)![1]
    const colonnes = [...corps.matchAll(/^ {2}([a-z_0-9]+) (?:uuid|integer|text|boolean|timestamptz|bigint)/gm)].map((m) => m[1])
    expect(COLONNES_DES_DEDUCTIONS_DU_MEDECIN.split(', ')).toEqual(colonnes.filter((c) => c !== 'cree_par' && c !== 'cree_le'))
  })

  it('une ligne d’une autre forme, d’un autre dossier, ou un `bigint` en texte : nulle', () => {
    expect(deductionsDeLaLigne(ligne(), 'd1')).not.toBeNull()
    expect(deductionsDeLaLigne(ligne({ secteur: null, categorie: null, option_2_pourcent: null, honoraires_conventionnels_centimes: null }), 'd1')).not.toBeNull()
    expect(deductionsDeLaLigne(ligne(), 'd2')).toBeNull()
    expect(deductionsDeLaLigne({ ...ligne(), honoraires_conventionnels_centimes: '8000000' }, 'd1')).toBeNull()
    expect(deductionsDeLaLigne({ ...ligne(), secteur: 'secteur_3' }, 'd1')).toBeNull()
    expect(deductionsDeLaLigne({ ...ligne(), depot_de_la_2035: 'perdue' }, 'd1')).toBeNull()
  })
})

describe('le jugement d’avant le clic atteint chaque refus de la base', () => {
  it('chaque contrainte de la préparée a son refus, et chaque refus de la garde, mot pour mot', () => {
    const sources: (SourceDuRefus | null)[] = [
      source(jugerLaSaisie(saisie({ secteur: 'secteur_1' }), contexte({ annee: 2022 }))),
      source(jugerLaSaisie(saisie({ secteur: 'secteur_3' as 'secteur_1' }), contexte())),
      source(jugerLaSaisie(saisie({ categorie: 'dentiste' as 'omnipraticien' }), contexte())),
      source(jugerLaSaisie(saisie({ depot: 'perdue' as 'pas_encore_deposee' }), contexte())),
      source(jugerLaSaisie(saisie({ honoraires: '10 000 000 000,00' }), contexte())),
      source(jugerLaSaisie(saisie({ secteur: 'secteur_1' }), contexte({ lignes: [ligne({ annee: 2026 })] }))),
    ]
    for (const c of CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN) expect(sources, c).toContainEqual({ contrainte: c })
    // Toute contrainte de ligne de la préparée est dans la liste du module.
    const nommees = [...MIGRATION.matchAll(/constraint (deductions_du_medecin_\w+)/g)].map((m) => m[1]).sort()
    expect(nommees).toEqual([...CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN])

    const pose = jugerLaSaisie(saisie({ secteur: 'secteur_1' }), contexte({ anneesValidees: [2026] }))
    expect(pose).toMatchObject({ ok: false, source: { garde: 'poseeFigee' },
      refus: REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.poseeFigee.replace('%', "L'exercice 2026 est validé") })
    const change = jugerLaSaisie(saisie({ secteur: 'secteur_2' }), contexte({ anneesValidees: [2027], remplace: ligne({ annee: 2026 }) }))
    expect(change).toMatchObject({ ok: false, source: { garde: 'changeeFigee' },
      refus: REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.changeeFigee.replace('%', "L'exercice 2026 est figé par la validation de l'exercice 2027") })
    expect(jugerLaSaisie(saisie({ secteur: 'secteur_2' }), contexte({ remplace: ligne({ annee: 2025 }) })))
      .toMatchObject({ ok: false, source: { garde: 'changementDeDossierOuDAnnee' } })
    expect(retraitRetenu(ligne(), [2025])).toBe(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.retireeFigee.replace('%', "L'exercice 2025 est validé"))
    expect(retraitRetenu(ligne(), [2024])).toBeNull()
    // Chaque mot de la garde est dans la préparée (le module de base le confronte déjà ; ici, la clé que l'écran dit).
    for (const mot of Object.values(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN)) {
      expect(MIGRATION.replace(/''/g, "'")).toContain(mot.replace('% : ', ''))
    }
  })

  it('les refus de la saisie : un montant illisible, rien de dit, rien de changé', () => {
    expect(source(jugerLaSaisie(saisie({ honoraires: '12,345' }), contexte()))).toEqual({ saisie: 'nombre' })
    expect(source(jugerLaSaisie(saisie({ honoraires: '-5' }), contexte()))).toEqual({ saisie: 'nombre' })
    expect(jugerLaSaisie(saisie(), contexte())).toMatchObject({ ok: false, source: { saisie: 'vide' }, vide: true })
    const l = ligne({ annee: 2026 })
    expect(jugerLaSaisie(saisieDeLaLigne(l), contexte({ remplace: l, lignes: [l] }))).toMatchObject({ ok: false, source: { saisie: 'inchangee' } })
  })

  it('ce qui part : cinq champs déclarés, le dossier et l’année ; jamais la date de l’option ni les traces (MEDS2-Q4)', () => {
    const j = jugerLaSaisie(saisie({ secteur: 'secteur_1', option: 'non', honoraires: '84 250,5', categorie: 'chirurgien' }), contexte())
    expect(j).toEqual({
      ok: true,
      champs: { secteur: 'secteur_1', categorie: 'chirurgien', option_2_pourcent: false, honoraires_conventionnels_centimes: 8_425_050, depot_de_la_2035: null },
      ligne: { dossier_id: 'd1', annee: 2026, secteur: 'secteur_1', categorie: 'chirurgien', option_2_pourcent: false,
        honoraires_conventionnels_centimes: 8_425_050, depot_de_la_2035: null },
    })
    // Les cinq champs écrits sont des colonnes de la table ; aucune colonne tenue par la base n'y est.
    if (j.ok) for (const c of Object.keys(j.ligne)) expect(COLONNES_DES_DEDUCTIONS_DU_MEDECIN.split(', ')).toContain(c)
    if (j.ok) for (const c of ['option_2_pourcent_saisie_le', 'cree_par', 'cree_le', 'modifiee_le', 'id']) expect(j.ligne).not.toHaveProperty(c)
    expect(saisieDeLaLigne(ligne({ honoraires_conventionnels_centimes: 8_425_005 })).honoraires).toBe('84250,05')
  })

  it('la confirmation nomme tout, et dit que la base date le choix de l’option seulement quand il change', () => {
    const j = jugerLaSaisie(saisie({ secteur: 'secteur_1', option: 'oui' }), contexte())
    if (!j.ok) throw new Error('attendu')
    expect(confirmationDeLaPose(j, null)).toContain('— option des 2 % : choisie ;')
    expect(confirmationDeLaPose(j, null)).toContain('La base date ce choix')
    expect(confirmationDeLaPose(j, ligne({ annee: 2026, option_2_pourcent: true }))).not.toContain('La base date ce choix')
    expect(confirmationDeLaPose(j, null)).toContain('Rien n’entre encore dans la 2035')
  })

  it('une année hors de la table ou figée retient tout geste', () => {
    expect(gesteRetenu({ annee: 2101, anneesValidees: [] }, false)?.source).toEqual({ contrainte: 'deductions_du_medecin_annee' })
    expect(gesteRetenu({ annee: 2026, anneesValidees: [] }, false)).toBeNull()
  })
})

describe('sur quels dossiers', () => {
  it('un médecin, des lignes lues ; un code absent ou illisible se dit ; une autre activité se tait', () => {
    for (const code of ['86.21Z', '8622A', '86.22b', ' 86.22C ']) expect(sectionOfferte(code, false), code).toEqual({ offerte: true, raison: 'medecin' })
    expect(sectionOfferte('86.23Z', false)).toEqual({ offerte: false, raison: 'hors-medecin', phrase: null })
    expect(sectionOfferte('86.23Z', true)).toEqual({ offerte: true, raison: 'lignes' })
    expect(sectionOfferte(undefined, false)).toMatchObject({ offerte: false, raison: 'non-lu' })
    expect(sectionOfferte(null, false)).toMatchObject({ offerte: false, raison: 'absent', phrase: expect.stringContaining('n’est pas dit') })
    expect(sectionOfferte('médecin', false)).toMatchObject({ offerte: false, raison: 'illisible' })
  })

  it('le mode d’exercice tiré de la forme juridique (MEDS2-Q2 (A))', () => {
    expect(exerciceDeLaForme('1000')).toBe('individuel')
    expect(exerciceDeLaForme('6540')).toBe('societe_de_personnes')
    expect(exerciceDeLaForme(null)).toBeUndefined()
    expect(exerciceDeLaForme(' ')).toBeUndefined()
  })
})

describe('le calcul montré', () => {
  it('DG et DH en montant, DF sans montant quand il est retenu', () => {
    const c = calculDeLaLigne(ligne(), '1000')
    expect(c).toMatchObject({ ok: true, dh: expect.stringMatching(/^DH : 3\s050,00\s€$/), dg: expect.stringMatching(/^DG : 2\s400,00\s€$/) })
    if (c.ok) {
      expect(c.df).toContain('le montant se calculera avec la 2035')
      expect(c.df).not.toMatch(/\d\s?€/)
    }
  })

  it('une condition qui manque : la raison du module pour chaque case ; une entrée non dite : les refus du module', () => {
    const societe = calculDeLaLigne(ligne(), '6540')
    expect(societe).toMatchObject({ ok: true, dg: expect.stringContaining('associé par associé') })
    const secteur2 = calculDeLaLigne(ligne({ secteur: 'secteur_2' }), '1000')
    expect(secteur2).toMatchObject({ ok: true, df: expect.stringContaining('secteur II'), dh: expect.stringContaining('secteur II') })
    const manque = calculDeLaLigne(ligne({ categorie: null, honoraires_conventionnels_centimes: null }), null)
    expect(manque.ok).toBe(false)
    if (!manque.ok) {
      expect(manque.refus).toContain('la catégorie du médecin au barème du groupe III manque')
      expect(manque.refus.some((r) => r.includes('la forme juridique du dossier n’est pas dite'))).toBe(true)
      // Ni les recettes ni les frais couverts : ils ne sont jamais réclamés à la ligne.
      expect(manque.refus.join(' ')).not.toMatch(/recettes brutes|frais couverts/)
    }
    expect(calculDeLaLigne(ligne({ annee: 2027 }), '1000')).toMatchObject({ ok: false, refus: [expect.stringContaining('n’est pas jugée')] })
  })

  it('la date du choix de l’option, tenue par la base', () => {
    expect(phraseDeLOption(ligne())).toMatch(/^Option des 2 % choisie, dite le \d{2}\/\d{2}\/2025\.$/)
    expect(phraseDeLOption(ligne({ option_2_pourcent: null, option_2_pourcent_saisie_le: null }))).toBeNull()
  })
})
