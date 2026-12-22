import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES as REFUS, type PartProfessionnelleEnBase } from './partProfessionnelleDesBiens'
import {
  CHOIX_DU_CABINET_SUR_LES_PARTS, confirmationDeLaPose, fractionDeLaSaisie, gesteRetenuDeLAnnee, jugerLaPart, refusDuBien,
  SAISIE_VIERGE, saisieDeLaPart, saisieProposee, type ContexteDeLaPart, type SaisieDeLaPart,
} from './partProfessionnelleDesBiensVue'
import type { BienDuRegistre } from './vehiculesAuReelVue'

// LA RÈGLE DE LA SECTION DES PARTS PROFESSIONNELLES (MIXTE3) : la fraction exacte de la saisie, ce que la part change à CC en euros
// avant le clic (l'exemple de la conception 71, § 3), et les refus de la garde redits mot pour mot, confrontés à la préparée 65.

// La préparée 65, là où elle est : dans supabase/preparees tant qu'elle n'est pas appliquée, dans l'export ensuite (rien à changer ici
// le jour de son rangement ; partProfessionnelleDesBiens.test.ts exige qu'elle soit à un seul endroit).
const PREPAREE = ['schema', 'preparees'].flatMap((d) => readdirSync(join(__dirname, '..', '..', 'supabase', d))
  .filter((n) => /^\d{14}_part_professionnelle_des_biens\.sql$/.test(n))
  .map((n) => readFileSync(join(__dirname, '..', '..', 'supabase', d, n), 'utf8')))[0] ?? ''
const enSql = (mot: string) => mot.replace(/'/g, "''")

const ordinateur: BienDuRegistre = { id: 'b1', libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 3, cumul_repris: null, cumul_repris_au: null }
const part = (p: Partial<PartProfessionnelleEnBase> = {}): PartProfessionnelleEnBase => ({
  id: 'p1', dossier_id: 'd1', immobilisation_id: 'b1', annee: 2025, part_pro_numerateur: 2, part_pro_denominateur: 3,
  cree_par: 'u1', cree_le: '2025-02-01T10:00:00+00:00', modifiee_le: '2025-02-01T10:00:00+00:00', ...p,
})
const contexte = (c: Partial<ContexteDeLaPart> = {}): ContexteDeLaPart => ({
  dossierId: 'd1', annee: 2026, anneesValidees: [], bien: ordinateur, dateDeSortie: null, vehiculesAuReel: [], parts: [], remplace: null, ...c,
})
const pourcent = (pourcentage: string): SaisieDeLaPart => ({ ...SAISIE_VIERGE, pourcentage })
const fraction = (numerateur: string, denominateur: string): SaisieDeLaPart => ({ forme: 'fraction', pourcentage: '', numerateur, denominateur })

describe('la saisie de la part : une fraction exacte (R1)', () => {
  it('un pourcentage se lit en décimal exact, ses zéros de fin retirés', () => {
    expect(fractionDeLaSaisie(pourcent('66,67'))).toEqual({ etat: 'lue', fraction: { numerateur: 6667, denominateur: 10000 } })
    expect(fractionDeLaSaisie(pourcent('50,00 %'))).toEqual({ etat: 'lue', fraction: { numerateur: 50, denominateur: 100 } })
    expect(fractionDeLaSaisie(pourcent('12.3456'))).toEqual({ etat: 'lue', fraction: { numerateur: 123456, denominateur: 1000000 } })
    expect(fractionDeLaSaisie(pourcent(''))).toEqual({ etat: 'vide' })
    expect(fractionDeLaSaisie(pourcent('12,34567')).etat).toBe('refusee')
    expect(fractionDeLaSaisie(pourcent('0')).etat).toBe('refusee')
    expect(fractionDeLaSaisie(pourcent('101')).etat).toBe('refusee')
  })

  it('une fraction se dit en deux entiers, au plus le tout', () => {
    expect(fractionDeLaSaisie(fraction('2', '3'))).toEqual({ etat: 'lue', fraction: { numerateur: 2, denominateur: 3 } })
    expect(fractionDeLaSaisie(fraction('2', '')).etat).toBe('refusee')
    expect(fractionDeLaSaisie(fraction('4', '3')).etat).toBe('refusee')
    expect(fractionDeLaSaisie(fraction('1,5', '3')).etat).toBe('refusee')
  })

  it('une ligne gardée se relit, l’année d’avant se propose', () => {
    expect(saisieDeLaPart(part({ part_pro_numerateur: 70, part_pro_denominateur: 100 }))).toEqual(pourcent('70'))
    expect(saisieDeLaPart(part())).toEqual(fraction('2', '3'))
    expect(saisieProposee([part()], 'b1', 2026)).toEqual(fraction('2', '3'))
    expect(saisieProposee([part()], 'b1', 2027)).toEqual(SAISIE_VIERGE)
  })
})

describe('ce que la part change à CC, avant le clic (R2, conception 71, § 3)', () => {
  it('l’ordinateur de 3 000 € aux deux tiers : 1 000 € en CH, 333,33 € en CC', () => {
    const j = jugerLaPart(fraction('2', '3'), contexte())
    expect(j).toMatchObject({ ok: true, partage: { dotation: 100000, deductible: 66667, partPersonnelle: 33333 } })
    expect(j.ok && j.phrase).toMatch(/1\s000,00\s€.*reste entière en CH ; 666,67\s€ restent déduits et 333,33\s€ s’ajoutent à la case CC/)
    expect(j.ok && j.ligne).toEqual({ dossier_id: 'd1', immobilisation_id: 'b1', annee: 2026, part_pro_numerateur: 2, part_pro_denominateur: 3 })
    expect(j.ok && confirmationDeLaPose(ordinateur, j, false)).toContain('Dire la part professionnelle de Ordinateur en 2026 : 2 / 3 ?')
  })

  it('une année toute professionnelle se dit (MIXTE2-Q5 (A)) : rien en CC', () => {
    expect(CHOIX_DU_CABINET_SUR_LES_PARTS.anneeToutepro).toBe(true)
    const j = jugerLaPart(pourcent('100'), contexte())
    expect(j.ok && j.phrase).toContain('rien ne s’ajoute à la case CC')
  })

  it('une part de l’année déjà dite se modifie, jamais en double', () => {
    const dite = part({ id: 'p2', annee: 2026 })
    expect(jugerLaPart(fraction('1', '2'), contexte({ parts: [dite] }))).toMatchObject({ ok: false, refus: expect.stringContaining('modifiez-la') })
    expect(jugerLaPart(fraction('1', '2'), contexte({ parts: [dite], remplace: dite })).ok).toBe(true)
  })
})

describe('les refus de la garde, redits avant le clic et confrontés à la préparée 65', () => {
  it('chaque mot redit est celui de la préparée', () => {
    expect(PREPAREE.length).toBeGreaterThan(10000)
    for (const mot of [REFUS.poseeFigee, REFUS.changeeFigee, REFUS.retireeFigee, REFUS.avantLAcquisition, REFUS.bienAuReel, REFUS.apresLaSortie]) {
      expect(PREPAREE).toContain(`'${enSql(mot)}'`)
    }
  })

  it('l’année figée : les trois gestes, aux mots de la garde', () => {
    expect(gesteRetenuDeLAnnee(2025, [2025], 'poser')).toBe(REFUS.poseeFigee.replace('%', "L'exercice 2025 est validé"))
    expect(gesteRetenuDeLAnnee(2025, [2026], 'changer')).toBe(REFUS.changeeFigee.replace('%', "L'exercice 2025 est figé par la validation de l'exercice 2026"))
    expect(gesteRetenuDeLAnnee(2025, [2025], 'retirer')).toBe(REFUS.retireeFigee.replace('%', "L'exercice 2025 est validé"))
    expect(gesteRetenuDeLAnnee(2026, [2025], 'poser')).toBeNull()
    expect(jugerLaPart(fraction('2', '3'), contexte({ anneesValidees: [2026] }))).toMatchObject({ ok: false, refus: REFUS.poseeFigee.replace('%', "L'exercice 2026 est validé") })
  })

  it('un bien suivi aux frais réels comme véhicule, une année quelconque (R4, MIXTE2-Q1 (A))', () => {
    expect(CHOIX_DU_CABINET_SUR_LES_PARTS.exclusionDuVehicule).toBe('par_bien')
    const refus = refusDuBien(ordinateur, 2026, null, [{ immobilisation_id: 'b1', annee: 2025 }])
    expect(refus?.startsWith(REFUS.bienAuReel)).toBe(true)
    expect(jugerLaPart(fraction('2', '3'), contexte({ vehiculesAuReel: [{ immobilisation_id: 'b1', annee: 2025 }] })).ok).toBe(false)
  })

  it('l’année avant l’acquisition, et l’année d’après la sortie (MIXTE3-Q2 (A) : aux mots de la garde, la date comme `to_char`)', () => {
    expect(refusDuBien(ordinateur, 2024, null, [])).toBe(REFUS.avantLAcquisition)
    const apres = 'Le bien est sorti du registre le 01/01/2027 : une année qui suit sa sortie n’a aucune dotation, sa part ne se dit pas.'
    expect(refusDuBien(ordinateur, 2028, '2027-01-01', [])?.replace(/'/g, '’')).toBe(apres)
    expect(refusDuBien(ordinateur, 2028, '2027-01-01', [])).toBe(REFUS.apresLaSortie.replace('%', '01/01/2027'))
    expect(jugerLaPart(fraction('2', '3'), contexte({ annee: 2028, dateDeSortie: '2027-01-01' })))
      .toEqual({ ok: false, vide: false, refus: REFUS.apresLaSortie.replace('%', '01/01/2027') })
    // L'année même de la sortie garde sa part : la base l'accepte (l'essai, rang 45).
    expect(refusDuBien(ordinateur, 2027, '2027-01-01', [])).toBeNull()
    expect(refusDuBien(ordinateur, 2027, '2027-12-31', [])).toBeNull()
  })
})
