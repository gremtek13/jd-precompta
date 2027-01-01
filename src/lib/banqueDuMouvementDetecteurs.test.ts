import { describe, expect, it } from 'vitest'
import { ecritureDuMouvement, mouvementsAffectes, mouvementsAffectesDesynchronises, type MouvementBancaire } from './affectationBanque'
import { banquesDuDossier, modelePourJuger, planPourJuger } from './banqueDuMouvement'
import { ecritureDuCompteDeBilan, mouvementsSurUnCompteDeBilanDesynchronises } from './compteDeBilan'
import { COMPTE_VIREMENTS_INTERNES } from './comptes'
import { ecritureDuPaiementTva, paiementsTvaDesynchronises } from './liquidationTva'
import { ecritureDuVirementPersonnel, virementsPersonnelsAEcrire } from './virementPersonnel'
import type { CompteDuReleve, LectureDesComptes } from './importParCompte'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import type { Categorie, EcritureBrouillon, VentilationBancaire } from './types'
import { ecritureDeLaVentilation, mouvementsVentilesDesynchronises } from './ventilationBanque'
import { NON_VALIDEE } from '../test/ecritures'
import { modeleDeTest } from '../test/modeles'

// LES DÉTECTEURS DE DÉSYNCHRONISATION SOUS PLUSIEURS COMPTES BANCAIRES (MCB5, seconde partie) : une écriture composée au
// 512 du compte de son mouvement est conforme, la même au 512 du rôle ne l'est plus ; une banque qui ne se sait pas ne se
// juge pas ; drapeau baissé (`sans_objet`), le jugement d'hier.

const compte = (c: Partial<CompteDuReleve> & Pick<CompteDuReleve, 'id'>): CompteDuReleve => ({
  libelle: 'Compte', principal: false, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null, ...c,
})
const DEUX: LectureDesComptes = { etat: 'lus', comptes: [
  compte({ id: 'P', principal: true }), compte({ id: 'S', compte: '512200', compte_propre_depuis: '2026-01-01' }),
] }

type Mouvement = MouvementBancaire & { compte_bancaire_id: string }
function mouvement(o: Partial<Mouvement> = {}): Mouvement {
  return {
    id: 'l1', date: '2026-03-12', libelle: 'VIR', libelle_brut: null, montant: -2000, compte_bancaire_id: 'S',
    statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
    ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    ...o,
  }
}
const ecritures = (l: Pick<MouvementBancaire, 'id' | 'date'>, lignes: readonly { compte: string; sens: 'debit' | 'credit'; montant: number }[]): EcritureBrouillon[] =>
  lignes.map((x, i) => ({
    id: `e${i}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: l.id, date: l.date, compte: x.compte, libelle: 'VIR',
    montant: x.montant, sens: x.sens, statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
    cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-12T10:00:00Z', encaissement_id: null, facture_id: null,
  }))

describe('planPourJuger et modelePourJuger', () => {
  it('drapeau baissé : le plan et le modèle eux-mêmes (le même objet)', () => {
    const b = banquesDuDossier({ etat: 'sans_objet' }, PLAN_DECALE)
    expect(planPourJuger(PLAN_DECALE, mouvement(), b)).toBe(PLAN_DECALE)
    const t = modeleDeTest('tresorerie')
    expect(modelePourJuger(t, mouvement(), banquesDuDossier({ etat: 'sans_objet' }, t.plan))).toBe(t)
  })
  it('un compte qui tient son 512 : le plan du mouvement ; une banque qui ne se sait pas : nul', () => {
    expect(planPourJuger(PLAN_PAR_DEFAUT, mouvement(), banquesDuDossier(DEUX, PLAN_PAR_DEFAUT))?.banque).toBe('512200')
    expect(planPourJuger(PLAN_PAR_DEFAUT, mouvement({ compte_bancaire_id: 'P' }), banquesDuDossier(DEUX, PLAN_PAR_DEFAUT))).toBe(PLAN_PAR_DEFAUT)
    for (const l of [{ etat: 'en_cours' }, { etat: 'illisible', motif: 'coupée' }] as LectureDesComptes[]) {
      expect(planPourJuger(PLAN_PAR_DEFAUT, mouvement(), banquesDuDossier(l, PLAN_PAR_DEFAUT))).toBeNull()
    }
  })
})

describe('les détecteurs jugent au 512 du compte du mouvement', () => {
  const auPlan = (plan: PlanComptable) => ({ ...plan, banque: '512200' })
  const cas: { nom: string; ligne: Mouvement; ecrite: (p: PlanComptable) => EcritureBrouillon[]; juger: (e: EcritureBrouillon[], l: LectureDesComptes) => unknown[] }[] = [
    {
      nom: 'compte de bilan',
      ligne: mouvement({ compte_bilan: COMPTE_VIREMENTS_INTERNES }),
      ecrite: (p) => ecritures(mouvement(), ecritureDuCompteDeBilan(mouvement(), COMPTE_VIREMENTS_INTERNES, p)),
      juger: (e, l) => mouvementsSurUnCompteDeBilanDesynchronises(e, [mouvement({ compte_bilan: COMPTE_VIREMENTS_INTERNES })], null, PLAN_PAR_DEFAUT,
        banquesDuDossier(l, PLAN_PAR_DEFAUT)),
    },
    {
      nom: 'paiement de TVA',
      ligne: mouvement({ declaration_tva_id: 'decl' }),
      ecrite: (p) => ecritures(mouvement(), ecritureDuPaiementTva(mouvement(), p)),
      juger: (e, l) => paiementsTvaDesynchronises(e, [mouvement({ declaration_tva_id: 'decl' })], null, PLAN_PAR_DEFAUT, banquesDuDossier(l, PLAN_PAR_DEFAUT)),
    },
    {
      nom: 'virement personnel',
      ligne: mouvement({ prelevement_personnel: true, statut: 'non_rapprochee' }),
      ecrite: (p) => ecritures(mouvement(), ecritureDuVirementPersonnel(mouvement(), { ...modeleDeTest('tresorerie'), plan: p })),
      juger: (e, l) => virementsPersonnelsAEcrire(e, [mouvement({ prelevement_personnel: true, statut: 'non_rapprochee' })], modeleDeTest('tresorerie'), null,
        banquesDuDossier(l, PLAN_PAR_DEFAUT)),
    },
  ]
  for (const c of cas) {
    it(`${c.nom} : conforme au 512 propre, désynchronisé au rôle ; drapeau baissé, le jugement d’hier`, () => {
      const auPropre = c.ecrite(auPlan(PLAN_PAR_DEFAUT))
      const auRole = c.ecrite(PLAN_PAR_DEFAUT)
      expect(c.juger(auPropre, DEUX)).toHaveLength(0)
      expect(c.juger(auRole, DEUX)).toHaveLength(1)
      expect(c.juger(auRole, { etat: 'sans_objet' })).toHaveLength(0)
      expect(c.juger(auPropre, { etat: 'sans_objet' })).toHaveLength(1)
    })
    it(`${c.nom} : des comptes illisibles — le mouvement n’est pas jugé`, () => {
      expect(c.juger([], { etat: 'illisible', motif: 'coupée' })).toHaveLength(0)
      expect(c.juger([], { etat: 'sans_objet' })).toHaveLength(1)
    })
  }
})

describe('Filet du 01/01/2027 — l’affectation et la ventilation jugées au 512 du compte du mouvement', () => {
  const categorie = (o: Partial<Categorie> & Pick<Categorie, 'id' | 'compte_comptable'>): Categorie => ({
    dossier_id: null, code: o.id, libelle: o.id, ordre: 10, poste_2035: null, ...o,
  })
  const FRAIS = categorie({ id: 'cat-frais', compte_comptable: '627000', poste_2035: 'Frais financiers' })
  const TELEPHONE = categorie({ id: 'cat-tel', compte_comptable: '626000', poste_2035: 'Frais postaux et de télécommunications' })
  const CATEGORIES = [FRAIS, TELEPHONE]
  const part = (o: Partial<VentilationBancaire>): VentilationBancaire => ({
    id: 'v', dossier_id: 'd1', ligne_bancaire_id: 'l1', categorie_id: null, part_personnelle: false, montant: 0, taux_tva: null,
    created_at: '2026-03-12T10:00:00Z', ...o,
  })
  const AU_512200 = { ...PLAN_PAR_DEFAUT, banque: '512200' }
  const comptes = (e: readonly EcritureBrouillon[]) => e.map((x) => `${x.compte} ${x.sens} ${x.montant}`).sort()

  // filet-affectation#1 et #2 : des frais de tenue de compte de −8,50 € du 12/03/2026 sur S (512200 depuis le
  // 01/01/2026), affectés au 627000.
  const FRAIS_S = mouvement({ id: 'l-s', montant: -8.5, categorie_id: 'cat-frais' })
  const affecte = () => mouvementsAffectes([FRAIS_S], CATEGORIES, false)
  const ecriteAffectee = (banque: string) => ecritures(FRAIS_S, [
    { compte: '627000', sens: 'debit', montant: 8.5 }, { compte: banque, sens: 'credit', montant: 8.5 },
  ])
  const jugerAffecte = (e: EcritureBrouillon[], l: LectureDesComptes) =>
    mouvementsAffectesDesynchronises(e, affecte(), null, PLAN_PAR_DEFAUT, banquesDuDossier(l, PLAN_PAR_DEFAUT))

  it('affectation : l’écriture de la base au 512200 est conforme sous deux comptes, la même au 512000 est à réaffecter', () => {
    // L'écriture que compose le module est bien celle au 512200 : ce qu'écrit la base.
    expect(comptes(ecritures(FRAIS_S, ecritureDuMouvement(FRAIS_S, '627000', null, AU_512200)))).toEqual(['512200 credit 8.5', '627000 debit 8.5'])
    expect(jugerAffecte(ecriteAffectee('512200'), DEUX)).toEqual([])
    expect(jugerAffecte(ecriteAffectee('512000'), DEUX).map((m) => m.ligne.id)).toEqual(['l-s'])
    // Drapeau baissé, le jugement d'hier : au rôle.
    expect(jugerAffecte(ecriteAffectee('512000'), { etat: 'sans_objet' })).toEqual([])
    expect(jugerAffecte(ecriteAffectee('512200'), { etat: 'sans_objet' }).map((m) => m.ligne.id)).toEqual(['l-s'])
  })

  it('affectation : une banque qui ne se sait pas (comptes en cours de lecture ou illisibles) ne se juge pas', () => {
    for (const l of [{ etat: 'en_cours' }, { etat: 'illisible', motif: 'coupée' }] as LectureDesComptes[]) {
      expect(jugerAffecte([], l)).toEqual([])
      expect(jugerAffecte(ecriteAffectee('512000'), l)).toEqual([])
    }
    // Le témoin : sans écriture, jugé, il est à réaffecter.
    expect(jugerAffecte([], { etat: 'sans_objet' })).toHaveLength(1)
    expect(jugerAffecte([], DEUX)).toHaveLength(1)
  })

  // filet-ventilation#2 : un prélèvement de −120 € du 12/03/2026 sur S, ventilé 84 € au téléphone et 36 € à l'exploitant.
  const VENTILE_S = mouvement({ montant: -120, ventilee: true })
  const PARTS = [
    part({ id: 'v1', categorie_id: 'cat-tel', montant: -84 }),
    part({ id: 'v2', part_personnelle: true, montant: -36 }),
  ]
  const ecriteVentilee = (plan: PlanComptable) => {
    const attendue = ecritureDeLaVentilation(VENTILE_S, PARTS, CATEGORIES, { ...modeleDeTest('tresorerie'), plan }, false)
    if (!attendue) throw new Error('ventilation sans écriture')
    return ecritures(VENTILE_S, attendue)
  }
  const jugerVentile = (e: EcritureBrouillon[], l: LectureDesComptes) =>
    mouvementsVentilesDesynchronises(e, [VENTILE_S], PARTS, CATEGORIES, modeleDeTest('tresorerie'), false, null, banquesDuDossier(l, PLAN_PAR_DEFAUT))

  it('ventilation : l’écriture au 512200 est conforme sous deux comptes, la même au 512000 est à réécrire', () => {
    expect(comptes(ecriteVentilee(AU_512200))).toEqual(['108000 debit 36', '512200 credit 120', '626000 debit 84'])
    expect(jugerVentile(ecriteVentilee(AU_512200), DEUX)).toEqual([])
    expect(jugerVentile(ecriteVentilee(PLAN_PAR_DEFAUT), DEUX).map((l) => l.id)).toEqual(['l1'])
    expect(jugerVentile(ecriteVentilee(PLAN_PAR_DEFAUT), { etat: 'sans_objet' })).toEqual([])
    expect(jugerVentile(ecriteVentilee(AU_512200), { etat: 'sans_objet' }).map((l) => l.id)).toEqual(['l1'])
  })

  it('ventilation : une banque qui ne se sait pas ne se juge pas', () => {
    for (const l of [{ etat: 'en_cours' }, { etat: 'illisible', motif: 'coupée' }] as LectureDesComptes[]) {
      expect(jugerVentile([], l)).toEqual([])
    }
    expect(jugerVentile([], { etat: 'sans_objet' })).toHaveLength(1)
  })
})
