import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  COLONNES_DE_LA_REUNIE, COLONNES_DE_LA_VERSION_LUE, FONCTION_DE_LA_REUNION, REUNION_DES_ECHEANCES_EN_BASE_PREVUE, issueDeLaReunionCoupee,
  parametresDeLaReunion, refusDeLaReunionDit, reunieNommee, versionLueDeLEcheance,
} from './reunionDesEcheancesEnBase'
import { changeeDepuisSaLecture, exercicesDesEcheances, refusDeLaReunion, valeursReunies, type ContexteDesGestes } from './gestesDesEcheances'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_ORGANISME, ORGANISMES, descriptionDite } from './regularisationDesCotisations'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import type { CotisationDeclaree, LigneBancaire } from './types'

// LE JUMEAU DE LA PRÉPARÉE 192 (COURSES3-Q1 (A), `reunion_des_echeances_de_cotisation`). La fonction redit les refus de l'écran et
// recompose la somme que l'écran nomme : ce fichier confronte les MOTS de `refusDeLaReunion` et les SOMMES de `valeursReunies` à
// l'essai de la base (supabase/essais/reunionDesEcheancesDeCotisation.sql), qui les attend de la fonction, rejoué sur une réplique —
// l'écran, l'essai et la base disent donc la même chose. L'apostrophe mise à part (droite en SQL, courbe à l'écran) et l'espace
// insécable des montants (`formatMoney`).
const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const PREPAREE = lire('supabase/schema/20261228192000_reunion_des_echeances_de_cotisation.sql')
const RETOUR = lire('supabase/preparees/retour/20261228192100_retour_reunion_des_echeances_de_cotisation.sql')
const ESSAI = lire('supabase/essais/reunionDesEcheancesDeCotisation.sql')
const COURSE = lire('supabase/essais/reunionDesEcheancesADeuxSessions.sql')
const sansCommentaires = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
// Un texte de l'écran tel que l'essai l'écrit : l'apostrophe droite (doublée dans la chaîne SQL), les espaces ordinaires.
const normal = (s: string) => s.replace(/''/g, "'").replace(/’/g, "'").replace(/[\u202f\u00a0]/g, ' ')

const echeance = (o: Partial<CotisationDeclaree>): CotisationDeclaree => ({
  id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 50, montant_verse: null, montant_csg_crds: null,
  previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, organisme: null, annee_payee: null,
  nature: null, part_regularisation: null, montant_autres_impots: null, ...o,
})
const prelevement = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l-1', dossier_id: 'd', compte_bancaire_id: 'c', date: '2026-03-08', montant: -50, libelle: 'PRLV', libelle_brut: null,
  statut: 'rapprochee', piece_id: null, cotisation_id: 'e2', categorie_id: null, taux_tva: null, prelevement_personnel: false,
  source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
  reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-08T09:00:00Z',
  encaissements_de_factures: false, ...o,
})
// Le contexte de l'onglet : les exercices validés et le mouvement qui paie chacune, par la règle commune (`exercicesDesEcheances`).
function contexte(annees: readonly number[] = [], mouvements: Record<string, LigneBancaire> = {}): ContexteDesGestes {
  return {
    mode: 'tresorerie', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }, ecritures: [],
    ...exercicesDesEcheances((c) => mouvements[c.id] ?? null, annees),
  }
}
const e1 = (o: Partial<CotisationDeclaree> = {}) => echeance({ id: 'e1', echeance: '2026-03-05', ...o })
const e2 = (o: Partial<CotisationDeclaree> = {}) => echeance({ id: 'e2', echeance: '2026-03-06', ...o })

describe('le drapeau et la préparée', () => {
  it('le drapeau est levé, et la migration rangée dans l’export (la n° 192, collée le 29/12/2026, 350)', () => {
    expect(REUNION_DES_ECHEANCES_EN_BASE_PREVUE).toBe(true)
    expect(readdirSync(new URL('supabase/schema/', RACINE)).filter((f) => f.includes('reunion_des_echeances_de_cotisation'))).toEqual(['20261228192000_reunion_des_echeances_de_cotisation.sql'])
    expect(readdirSync(new URL('supabase/preparees/', RACINE)).some((f) => f.includes('reunion_des_echeances_de_cotisation'))).toBe(false)
    expect(PREPAREE).toContain(`create function public.${FONCTION_DE_LA_REUNION}(`)
  })

  it('les colonnes de la version lue et de la réunie sont celles que la fonction exige', () => {
    const tableau = (nom: string) => {
      const m = new RegExp(`${nom} constant text\\[\\] := array\\[([^\\]]+)\\]`).exec(PREPAREE)
      return m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : null
    }
    expect(tableau('c_lues')).toEqual([...COLONNES_DE_LA_VERSION_LUE])
    expect(tableau('c_reunie')).toEqual([...COLONNES_DE_LA_REUNIE])
  })

  it('la version lue porte tout ce que l’écran compare d’une échéance (`changeeDepuisSaLecture`), rien de moins', () => {
    const lue = e1({ organisme: 'urssaf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 5, montant_autres_impots: 2 })
    const changements: Partial<CotisationDeclaree> = {
      echeance: '2026-03-07', montant_appele: 51, montant_verse: 1, montant_csg_crds: 1, previsionnel: true,
      paiement_personnel_le: '2026-03-10', organisme: 'carmf', annee_payee: 2025, nature: 'acompte', part_regularisation: 6,
      montant_autres_impots: 3,
    }
    const comparees = Object.entries(changements).filter(([k, v]) => changeeDepuisSaLecture(lue, { ...lue, [k]: v })).map(([k]) => k)
    expect(comparees.every((k) => (COLONNES_DE_LA_VERSION_LUE as readonly string[]).includes(k))).toBe(true)
    expect(comparees.sort()).toEqual([...COLONNES_DE_LA_VERSION_LUE].sort())
    expect(changeeDepuisSaLecture(lue, { ...lue, created_at: '2027-01-01T00:00:00Z' })).toBe(false)
  })

  it('la préparée ne retire qu’une échéance, et se colle ; son retour retire la fonction, et elle seule', () => {
    const corps = sansCommentaires(PREPAREE)
    expect(corps.match(/\bdelete from\b/gi)).toEqual(['delete from'])
    expect(corps).toContain('delete from public.cotisations_declarees where id = v_r.id and dossier_id = p_dossier_id;')
    expect(corps).not.toMatch(/\b(drop|truncate|alter table|insert into)\b/i)
    expect(PREPAREE).toMatch(/^-- À COLLER par le cabinet/m)
    const retour = sansCommentaires(RETOUR)
    expect(retour.match(/\bdrop\b/gi)).toEqual(['drop'])
    expect(retour.trim().endsWith(`drop function public.${FONCTION_DE_LA_REUNION}(uuid, uuid, uuid, jsonb, jsonb, jsonb);`)).toBe(true)
    // Les verrous, dans l'ordre des identifiants : jamais la gardée d'abord (la course M2 de l'essai à deux sessions le montre).
    expect(corps.indexOf('least(p_gardee_id, p_retiree_id)')).toBeGreaterThan(corps.indexOf('pg_advisory_xact_lock_shared(cle_validation(p_dossier_id))'))
    expect(corps.indexOf('greatest(p_gardee_id, p_retiree_id)')).toBeGreaterThan(corps.indexOf('least(p_gardee_id, p_retiree_id)'))
    expect(COURSE).toContain("'genre', 'mutation'")
  })
})

describe('les refus de l’écran, sous les mots que l’essai attend de la base', () => {
  // {refus de l'écran, cas}, chacun le cas d'une étape de l'essai.
  const cas: [string, CotisationDeclaree, CotisationDeclaree, ContexteDesGestes][] = [
    ['à elle-même', e1(), e1(), contexte()],
    ['figée', e1({ echeance: '2025-12-05' }), e2(), contexte([2025])],
    ['paiement personnel', e1(), e2({ paiement_personnel_le: '2026-03-10' }), contexte()],
    ['rapprochée', e1(), e2(), contexte([], { e2: prelevement({}) })],
    ['la gardée d’abord', e1({ previsionnel: true }), e2({ echeance: '2025-12-06' }), contexte([2025])],
    ['zéro', e1(), e2({ montant_appele: 30, montant_verse: 0 }), contexte()],
    ['sens', e1(), e2({ montant_appele: -30 }), contexte()],
    ['centime', e1(), e2({ montant_appele: 50.005 }), contexte()],
    ['organismes', e1({ organisme: 'carmf' }), e2({ organisme: 'urssaf' }), contexte()],
    ['CSG-CRDS', e1({ montant_csg_crds: 5 }), e2(), contexte()],
    ['part bornée', e1({ annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 45 }),
      e2({ montant_appele: -20, montant_verse: 30, annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 15 }), contexte()],
  ]
  it.each(cas)('%s', (_nom, gardee, retiree, ctx) => {
    const refus = refusDeLaReunion(gardee, retiree, ctx)
    expect(refus).not.toBeNull()
    // L'essai l'attend de la base, montants compris (« 60,00 € » comme la base les écrit, remis au format de l'écran).
    expect(normal(montantsAuFormatDeLApplication(ESSAI))).toContain(normal(refus as string))
  })

  it('le nom d’un organisme : la règle de la préparée (« Urssaf », sinon les capitales) est celle de l’écran, pour chacun', () => {
    for (const o of ORGANISMES) expect(descriptionDite({ organisme: o })).toBe(o === 'urssaf' ? 'Urssaf' : o.toUpperCase())
    expect(Object.keys(LIBELLES_ORGANISME).sort()).toEqual([...ORGANISMES].sort())
    expect(PREPAREE).toContain("case when v_g.organisme = 'urssaf' then 'Urssaf' else upper(v_g.organisme) end")
    const liste = /cotisations_declarees_organisme_liste=CHECK \(\(organisme = ANY \(ARRAY\[([^\]]+)\]/.exec(PREPAREE)
    expect(liste && [...liste[1].matchAll(/''([a-z]+)''/g)].map((x) => x[1])).toEqual([...ORGANISMES])
  })
})

describe('les sommes que l’écran nomme, celles que l’essai attend de la base', () => {
  const sommesDeLEssai = [...ESSAI.matchAll(/'(\{"echeance":"[^']+\})'/g)].map((m) => JSON.parse(m[1]) as Record<string, unknown>)
  const cas: [string, CotisationDeclaree, CotisationDeclaree][] = [
    ['deux simples', e1(), e2()],
    ['montants et description', e1({ montant_verse: 60, montant_csg_crds: 5, organisme: 'carmf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 10, montant_autres_impots: 2 }),
      e2({ montant_appele: 40, montant_csg_crds: 3, organisme: 'carmf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 5 })],
    ['descriptions différentes', e1({ organisme: 'urssaf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: 10 }),
      e2({ montant_appele: 70, organisme: 'urssaf', annee_payee: 2025, nature: 'regularisation' })],
    ['la gardée d’identifiant plus grand', e2(), e1()],
  ]
  it.each(cas)('%s', (_nom, gardee, retiree) => {
    expect(refusDeLaReunion(gardee, retiree, contexte())).toBeNull()
    expect(sommesDeLEssai).toContainEqual(reunieNommee(valeursReunies(gardee, retiree)))
  })
})

describe('ce que l’onglet envoie', () => {
  it('les identifiants, les deux versions lues, la somme nommée', () => {
    const p = parametresDeLaReunion('d', e1(), e2({ montant_csg_crds: null }), valeursReunies(e1(), e2()))
    expect(p).toEqual({
      p_dossier_id: 'd', p_gardee_id: 'e1', p_retiree_id: 'e2',
      p_gardee_lue: { echeance: '2026-03-05', montant_appele: 50, montant_verse: null, montant_csg_crds: null, previsionnel: false,
        paiement_personnel_le: null, organisme: null, annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: null },
      p_retiree_lue: { echeance: '2026-03-06', montant_appele: 50, montant_verse: null, montant_csg_crds: null, previsionnel: false,
        paiement_personnel_le: null, organisme: null, annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: null },
      p_reunie: { echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null, previsionnel: false,
        organisme: null, annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: null },
    })
  })

  it('une colonne que la lecture ne portait pas reste absente — la base refuse, jamais ne la lit nulle', () => {
    const sansDescription: CotisationDeclaree = {
      id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 50, montant_verse: null, montant_csg_crds: null,
      previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null,
    }
    expect(Object.keys(versionLueDeLEcheance(sansDescription))).toEqual(
      ['echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel', 'paiement_personnel_le'])
    expect(ESSAI).toContain("19. une version lue sans toutes ses colonnes (22023)")
  })
})

describe('une réponse perdue, tranchée par la relecture', () => {
  const g = e1()
  const r = e2()
  const v = valeursReunies(g, r)
  it('la gardée à la somme et l’autre partie : faite', () => {
    expect(issueDeLaReunionCoupee(g, r, v, { ...g, ...v }, null)).toBe('faite')
  })
  it('les deux telles qu’elles étaient lues : rien', () => {
    expect(issueDeLaReunionCoupee(g, r, v, g, r)).toBe('rien')
  })
  it('une relecture ratée, une gardée partie, ou une autre session passée : incertaine', () => {
    expect(issueDeLaReunionCoupee(g, r, v, 'illisible', null)).toBe('incertaine')
    expect(issueDeLaReunionCoupee(g, r, v, { ...g, ...v }, 'illisible')).toBe('incertaine')
    expect(issueDeLaReunionCoupee(g, r, v, null, null)).toBe('incertaine')
    expect(issueDeLaReunionCoupee(g, r, v, { ...g, montant_appele: 70 }, null)).toBe('incertaine')
    expect(issueDeLaReunionCoupee(g, r, v, g, { ...r, montant_appele: 60 })).toBe('incertaine')
  })
})

describe('le refus de la base, dit à l’écran', () => {
  it('« Rien n’a été réuni : », puis le message, sa première lettre en minuscule', () => {
    expect(refusDeLaReunionDit('Un appel et un remboursement ne se réunissent pas.')).toBe('Rien n’a été réuni : un appel et un remboursement ne se réunissent pas.')
    expect(refusDeLaReunionDit(' Accès refusé à ce dossier. ')).toBe('Rien n’a été réuni : accès refusé à ce dossier.')
  })
})
