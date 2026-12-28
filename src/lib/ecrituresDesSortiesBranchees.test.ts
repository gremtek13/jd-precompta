import { afterEach, describe, expect, it, vi } from 'vitest'
import { SEPARATEUR_DU_POSTE, type ChoixChampsBnc } from './champsBncDuFec'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import {
  confirmationDeLaSortieEcrite, ecrituresAEnvoyer, etatDeLaSortieEcrite, libelleDuGesteDeLaSortie, PLAN_SANS_LES_ROLES_DE_LA_SORTIE,
  REMEDE_DE_LA_SORTIE_REPORTEE_PREVU, sortieReporteeEncoreEcrite, sortieReporteeEncoreEcriteSelon, type DemandeDeLEtatDeLaSortie,
} from './etatDeLaSortieEcrite'
import { CHAMPS_BNC_NON_EXPORTES, genererFec, numeroterFec, type ChampsBncDuFec, type EntreesDesChampsBnc } from './fec'
import { libelleCompteTenu } from './comptes'
import { absenceFec, pisteAudit, rupturesPisteAudit, type RegistreAudit } from './pisteAudit'
import { PLAN_PAR_DEFAUT, planDeLaReponse, rolesLusAuPlan, ROLES_COMPTABLES, type PlanComptable } from './planComptable'
import { ROLES_DU_CHANGE } from './rolesDuChange'
import { ROLE_AUTRES_IMPOTS } from './autresImpotsDesCotisations'
import { ROLES_DE_LA_SORTIE } from './rolesDeLaSortie'
import { sortieAJugerDeLaLigne } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { referenceDeLaSortie } from './sortiesDesExports'
import { lireLesEcrituresDesSorties } from './sortiesDImmobilisationsLecture'
import type { BanquesDuDossier } from './banqueDuMouvement'
import type { EcritureBrouillon, Immobilisation } from './types'
import { modeleDeTest } from '../test/modeles'
import { SANS_ECRITURE_DE_VENTE, SANS_VENTE_FACTUREE } from '../test/ventesFacturees'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

// LE BRANCHEMENT DES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION (SORTIE3 ; conception 63, § 8), les DEUX états du drapeau
// `ECRITURES_DES_SORTIES_PREVUES`, joués par un accesseur. Baissé : la lecture du plan, le FEC, la piste d'audit et `absenceFec`
// sont ceux d'hier (une ligne qui porterait `sortie_id`, ce qu'aucune ne peut, reste dehors et rompt la piste). Levé : les trois
// rôles exigés au plan, la sorte `sortie` au journal OD sous sa pièce composée, la piste sans rupture. Et l'état de l'écriture
// d'une sortie (lib/etatDeLaSortieEcrite.ts), pur : à écrire, à jour, à réécrire quand le bien ou la sortie ont changé.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./rolesDeLaSortie', async (original) => {
  const vrai = await original<typeof import('./rolesDeLaSortie')>()
  return { ...vrai, get ECRITURES_DES_SORTIES_PREVUES() { return drapeau.leve } }
})
afterEach(() => { drapeau.leve = false })
const base = vi.hoisted(() => ({ appels: [] as string[], lignes: [] as unknown[] }))
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      base.appels.push(table)
      const c = {
        select: () => c, eq: () => c, not: (colonne: string) => { base.appels.push(`not ${colonne}`); return c }, order: () => c,
        range: () => Promise.resolve({ data: base.lignes, error: null, count: base.lignes.length }),
      }
      return c
    },
  },
}))

const AVEC_LES_ROLES: PlanComptable = {
  ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}

const BIEN: Immobilisation = {
  id: 'b-1', dossier_id: 'd1', piece_id: null, nature_id: 'n-1', libelle: 'Échographe', valeur: 12_000,
  date_acquisition: '2023-01-01', date_mise_en_service: '2023-01-01', duree_annees: 5, created_at: '2023-01-02T09:00:00Z',
} as Immobilisation
const SORTIE: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'b-1', nature: 'cession', date_sortie: '2026-07-01', prix: 5_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2026-07-02T10:00:00Z',
}
const demande = (o: Partial<DemandeDeLEtatDeLaSortie> = {}): DemandeDeLEtatDeLaSortie => ({
  sortie: SORTIE, bien: BIEN, compteImmobilisation: '218300', mode: 'tresorerie', ouverture: null, frontiere: null, aujourdhui: '2026-12-04',
  plan: AVEC_LES_ROLES, lignesDesSorties: [], dotationsDuBien: [], ...o,
})
const composee = (d: DemandeDeLEtatDeLaSortie = demande()) => {
  const e = ecritureDeLaSortie({
    sortie: sortieAJugerDeLaLigne(d.bien, d.sortie), libelleDuBien: d.bien.libelle, compteImmobilisation: d.compteImmobilisation,
    mode: d.mode, ouverture: d.ouverture, frontiere: d.frontiere, aujourdhui: d.aujourdhui,
    comptes: { dotations_amortissements: '681100', exploitant: '108000', valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' },
  })
  return e.lignes!
}
const ecrites = (lignes = composee(), o: Partial<EcritureBrouillon> = {}) =>
  lignes.map((l) => ({ sortie_id: 's-1', date: SORTIE.date_sortie, statut: 'proposee' as const, ...l, ...o }))

describe('l’état de l’écriture d’une sortie', () => {
  it('à écrire, puis à jour quand le brouillon porte la composition, dans n’importe quel ordre', () => {
    const e = etatDeLaSortieEcrite(demande())
    expect(e.etat).toBe('a_ecrire')
    expect(ecrituresAEnvoyer(e)).toEqual(composee())
    expect(libelleDuGesteDeLaSortie(e)).toBe('Écrire la sortie')
    expect(confirmationDeLaSortieEcrite('Échographe', e)).toContain('657000 débit')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: ecrites([...composee()].reverse()) })).etat).toBe('a_jour')
    // Les lignes d'une autre sortie ne comptent pas.
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: ecrites(composee(), { sortie_id: 's-2' }) })).etat).toBe('a_ecrire')
  })

  it('à réécrire quand le bien ou la sortie ont changé : la valeur, le prix en engagement, la date, le libellé, le plan', () => {
    const lignes = ecrites()
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes, bien: { ...BIEN, valeur: 12_001 } })).etat).toBe('a_reecrire')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes, bien: { ...BIEN, libelle: 'Échographe portable' } })).etat).toBe('a_reecrire')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes, mode: 'engagement' })).etat).toBe('a_reecrire')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: ecrites(composee(), { date: '2026-06-30' }) })).etat).toBe('a_reecrire')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes.slice(1) })).etat).toBe('a_reecrire')
    const decale = etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes, plan: { ...AVEC_LES_ROLES, valeur_des_immobilisations_cedees: '657100' } }))
    expect(decale.etat).toBe('a_reecrire')
    expect(ecrituresAEnvoyer(decale)!.some((l) => l.compte === '657100')).toBe(true)
  })

  it('au centime EXACT : une ligne qui ne s’écrit pas au centime est à réécrire, même arrondie à la composition (06/12/2026)', () => {
    const lignes = ecrites()
    const premiere = lignes[0]
    // Arrondie au centime, elle passait pour la composition : `Math.round(montant * 100)` la confondait.
    expect(Math.round((premiere.montant + 0.004) * 100)).toBe(Math.round(premiere.montant * 100))
    const hors = [{ ...premiere, montant: premiere.montant + 0.004 }, ...lignes.slice(1)]
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: hors })).etat).toBe('a_reecrire')
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: lignes })).etat).toBe('a_jour')
  })

  it('reportée à un jour à venir, son écriture d’hier encore là : refusée, jamais « à réécrire » avant son jour — le remède selon la n° 50', () => {
    const reportee = { ...SORTIE, date_sortie: '2027-01-15' }
    const hier = ecrites(composee(), { date: '2026-07-01' })
    const e = etatDeLaSortieEcrite(demande({ sortie: reportee, lignesDesSorties: hier }))
    expect(e).toEqual({ etat: 'refusee', refus: sortieReporteeEncoreEcrite('2027-01-15', '2026-07-01') })
    // Le remède d'hier, puis celui de la n° 50 (SORTIE-MSG, 319) : le plus léger d'abord ; l'écran suit le drapeau, levé.
    expect(sortieReporteeEncoreEcriteSelon(false, '2027-01-15', '2026-07-01')).toBe(
      'La sortie, reportée au 15/01/2027, garde son écriture datée du 01/07/2026, qui ne se réécrit pas avant le jour de la sortie : retirez la sortie, puis ressaisissez-la.')
    expect(sortieReporteeEncoreEcriteSelon(true, '2027-01-15', '2026-07-01')).toBe(
      'La sortie, reportée au 15/01/2027, garde son écriture datée du 01/07/2026, qui ne se réécrit pas avant le jour de la sortie : ramenez la sortie à une date passée pour la réécrire, ou retirez-la, puis ressaisissez-la.')
    expect(sortieReporteeEncoreEcrite('2027-01-15', '2026-07-01'))
      .toBe(sortieReporteeEncoreEcriteSelon(REMEDE_DE_LA_SORTIE_REPORTEE_PREVU, '2027-01-15', '2026-07-01'))
    expect(ecrituresAEnvoyer(e)).toBeNull()
    // Sans écriture d'hier, le refus de la fonction, à ses mots ; son jour passé, la réécriture d'hier.
    expect(etatDeLaSortieEcrite(demande({ sortie: reportee }))).toEqual({ etat: 'refusee', refus: 'La sortie du 15/01/2027 ne s’écrit pas avant son jour.' })
    expect(etatDeLaSortieEcrite(demande({ sortie: reportee, lignesDesSorties: hier, aujourdhui: '2027-02-01' })).etat).toBe('a_reecrire')
  })

  it('validée, puis les refus de la base dans son ordre, et le plan sans ses rôles', () => {
    expect(etatDeLaSortieEcrite(demande({ lignesDesSorties: ecrites(composee(), { statut: 'validee' }) })).etat).toBe('validee')
    expect(etatDeLaSortieEcrite(demande({ aujourdhui: '2026-06-30' }))).toEqual({ etat: 'refusee', refus: 'La sortie du 01/07/2026 ne s’écrit pas avant son jour.' })
    const dotation = etatDeLaSortieEcrite(demande({ dotationsDuBien: [{ date: '2025-12-31' }, { date: '2026-12-31' }, { date: '2027-12-31' }] }))
    expect(dotation).toEqual({ etat: 'refusee', refus: expect.stringContaining('La dotation 2026 de ce bien est encore écrite') })
    expect(etatDeLaSortieEcrite(demande({ dotationsDuBien: [{ date: '2025-12-31' }] })).etat).toBe('a_ecrire')
    expect(etatDeLaSortieEcrite(demande({ compteImmobilisation: null }))).toEqual({ etat: 'refusee', refus: expect.stringContaining('Choisissez la nature') })
    expect(etatDeLaSortieEcrite(demande({ plan: PLAN_PAR_DEFAUT }))).toEqual({ etat: 'refusee', refus: PLAN_SANS_LES_ROLES_DE_LA_SORTIE })
    for (const e of [{ etat: 'refusee', refus: 'x' }, { etat: 'a_jour' }, { etat: 'validee' }] as const) {
      expect(ecrituresAEnvoyer(e)).toBeNull()
      expect(libelleDuGesteDeLaSortie(e)).toBeNull()
    }
  })

  it('avant l’ouverture : rien à écrire, ou l’écriture d’hier à retirer par une liste vide', () => {
    expect(etatDeLaSortieEcrite(demande({ ouverture: '2027-01-01' })).etat).toBe('rien_a_ecrire')
    const retirer = etatDeLaSortieEcrite(demande({ ouverture: '2027-01-01', lignesDesSorties: ecrites() }))
    expect(retirer.etat).toBe('a_retirer')
    expect(ecrituresAEnvoyer(retirer)).toEqual([])
  })
})

describe('la lecture du plan : les trois rôles, le drapeau levé seulement', () => {
  const reponse = (plan: PlanComptable) => ({
    data: Object.entries(plan).map(([role, compte]) => ({
      role, compte, libelle: null, prefixe_auxiliaire: ROLES_COMPTABLES.find((r) => r.role === role)?.prefixeAuxiliaireDefaut ?? null,
    })),
    error: null,
  })
  const avecLesAutres = { ...PLAN_PAR_DEFAUT, pertes_de_change: '656000', gains_de_change: '756000', autres_impots: '637800' }

  it('baissé : la liste d’hier, et un plan sans eux se lit', () => {
    expect(rolesLusAuPlan().map((r) => r.role)).toEqual([...ROLES_COMPTABLES, ...ROLES_DU_CHANGE, ROLE_AUTRES_IMPOTS].map((r) => r.role))
    expect(planDeLaReponse(reponse(avecLesAutres)).motif).toBeNull()
    expect(libelleCompteTenu('657000')).toBeNull()
  })

  it('levé : exigés, sous leurs racines, et rendus', () => {
    drapeau.leve = true
    expect(rolesLusAuPlan().slice(-3)).toEqual(ROLES_DE_LA_SORTIE)
    expect(planDeLaReponse(reponse(avecLesAutres)).motif).toContain('rôle(s) de la sortie d’une immobilisation absent(s)')
    const lu = planDeLaReponse(reponse({ ...avecLesAutres, ...AVEC_LES_ROLES }))
    expect(lu.motif).toBeNull()
    expect(lu.plan?.creances_sur_cessions).toBe('462000')
    expect(planDeLaReponse(reponse({ ...avecLesAutres, ...AVEC_LES_ROLES, produits_des_cessions: '775000' })).motif)
      .toContain('« 775000 » n’est pas un compte du rôle « produits_des_cessions »')
    expect(libelleCompteTenu('657000')).toBe('Valeurs comptables des immobilisations incorporelles et corporelles cédées')
  })
})

describe('le FEC et la piste d’audit : la sorte « sortie »', () => {
  const TRESORERIE = modeleDeTest('tresorerie')
  const ROLE: BanquesDuDossier = { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }
  const brouillon = (): EcritureBrouillon[] => ecrites().map((l, i) => ({
    id: `x${i}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, created_at: '2026-07-02T09:00:00Z',
    date_reglement: null, mode_reglement: null, nature_operation: null, poste_rattache: null, identification_client: null, ...l,
  }) as EcritureBrouillon)
  const choix: ChoixChampsBnc = { sansReglement: 'date_de_l_ecriture' }
  const entrees: EntreesDesChampsBnc = {
    choix, paiements: new Map(), registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN_PAR_DEFAUT,
  }
  const numeroter = (champs: ChampsBncDuFec) =>
    numeroterFec(brouillon(), [], [], [], TRESORERIE, [], SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, champs)
  const registre: RegistreAudit = {
    ouverture: null, immobilisations: [], factures: [], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES,
    plan: PLAN_PAR_DEFAUT, banques: ROLE,
  }

  it('baissé : hors du fichier, sans justificatif — l’état d’hier', () => {
    const n = numeroter(CHAMPS_BNC_NON_EXPORTES)
    expect(n.lignes).toEqual([])
    expect(n.horsFec).toHaveLength(brouillon().length)
    expect(absenceFec(brouillon(), new Set()).nb).toBe(brouillon().length)
    expect(rupturesPisteAudit(brouillon(), new Set(), PLAN_PAR_DEFAUT, ROLE).every((r) => r.motif === 'sans_justificatif')).toBe(true)
    expect(pisteAudit(brouillon(), [], [], [], registre, PARTS_PERSONNELLES_ABSENTES)[0].manque).toEqual(['justificatif'])
  })

  it('levé : une écriture au journal OD, sa pièce composée, aucun nom ; la piste sans rupture', () => {
    drapeau.leve = true
    const n = numeroter(CHAMPS_BNC_NON_EXPORTES)
    expect(n.horsFec).toEqual([])
    expect(n.lignes).toHaveLength(brouillon().length)
    expect(new Set(n.lignes.map((l) => `${l.journal}|${l.numero}|${l.pieceRef}|${l.pieceDate}`)))
      .toEqual(new Set([`OD|1|${referenceDeLaSortie('2026-07-01')}|2026-07-01`]))
    expect(referenceDeLaSortie('2026-07-01')).toBe('Sortie d\'immobilisation du 01/07/2026')
    const fichier = genererFec(brouillon(), [], [], [], TRESORERIE, [], new Map(), SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES)
    expect(fichier).toContain('Valeurs comptables des immobilisations incorporelles et corporelles cédées')
    expect(absenceFec(brouillon(), new Set()).nb).toBe(0)
    expect(rupturesPisteAudit(brouillon(), new Set(), PLAN_PAR_DEFAUT, ROLE)).toEqual([])
    const piste = pisteAudit(brouillon(), [], [], [], registre, PARTS_PERSONNELLES_ABSENTES)
    expect(piste.every((l) => l.manque.length === 0 && l.pieceFichier === 'Registre des immobilisations : Sortie d\'immobilisation du 01/07/2026')).toBe(true)
  })

  it('levé, aux vingt-deux champs : sans règlement, le poste des amortissements sur le complément de dotation seul', () => {
    drapeau.leve = true
    const n = numeroter({ etat: 'exportes', entrees })
    const natOp = (compte: string) => n.lignes.find((l) => l.ecriture.compte === compte)!.champsBnc!
    expect(natOp('681100').natOp).toContain(SEPARATEUR_DU_POSTE)
    expect(natOp('657000').natOp).not.toContain(SEPARATEUR_DU_POSTE)
    expect(n.lignes.every((l) => l.champsBnc!.modeRglt === 'Sans règlement' && l.champsBnc!.dateRglt === '2026-07-01'
      && l.champsBnc!.idClient === '')).toBe(true)
  })
})

describe('la lecture des écritures des sorties', () => {
  it('baissé, aucun appel ; levé, les lignes qui citent une sortie, lues en entier', async () => {
    base.appels = []
    expect(await lireLesEcrituresDesSorties('d1')).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(base.appels).toEqual([])
    drapeau.leve = true
    base.lignes = [{ id: 'x', sortie_id: 's-1', date: '2026-07-01', compte: '657000', sens: 'debit', montant: 1, libelle: 'l', statut: 'proposee' }]
    expect(await lireLesEcrituresDesSorties('d1')).toEqual({ dossierId: 'd1', etat: 'lues', lignes: base.lignes })
    expect(base.appels).toEqual(['ecritures_brouillon', 'not sortie_id'])
  })
})
