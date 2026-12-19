import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import {
  ECRITURES_LIBRES_ABSENTES, posteDeLaLigneLibre, type EcritureLibreDesExports, type EcrituresLibresDesExports,
} from './ecrituresLibresDesExports'
import { POSTES_DES_DEPENSES, POSTES_DES_RECETTES } from './ecritureLibre'
import { arrondirPourFormulaire, caseDuPoste, valeursDesCases } from './cases2035'
import { concordance2035, effetDesEcartsDeclares, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from './concordance2035'
import { comptesSurPlusieursPostes } from './unCompteUnPoste'
import { champsDUneEcritureLibre } from './champsBncDuFec'
import { avisDuTableauDesImmobilisations, tableauDesImmobilisations } from './declaration2035SD'
import { NON_VALIDEE } from '../test/ecritures'
import { SORTIES_ABSENTES, sortieDUnBien } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS, type VehiculesAuReel } from './vehiculesAuReelDeLa2035'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'
import type { EcritureBrouillon, Immobilisation } from './types'

// UN BIEN DU REGISTRE À USAGE MIXTE (constat du 19/12/2026, question au cabinet) : ce test ÉTABLIT ce que l'application fait
// aujourd'hui, il ne dit pas ce qu'elle devrait faire.
//
// Le droit : une dépense mixte ne se déduit que pour sa part professionnelle (BOI-BNC-BASE-40-10, § 240), l'amortissement d'un
// bien inscrit compris ; la notice 2035-NOT-SD 2026, renvoi (17) de CC (ligne 36, « Divers à réintégrer »), y range « la
// quote-part des dépenses personnelles incluses dans les dépenses dont la déduction est demandée », et, pour un véhicule, la part
// de l'amortissement correspondant à l'usage personnel. Le registre ne tient pas de quote-part (`immobilisations` n'a aucune
// colonne pour elle) : elle n'existe qu'à la SORTIE (`sorties_d_immobilisations`), et seule la table des véhicules aux frais
// réels (`vehicules_au_reel`, conception 65) réintègre en CC la part personnelle d'une dotation.

// Un ordinateur de 3 000 €, amorti sur trois ans, utilisé aux deux tiers pour la profession.
const ordinateur = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01',
  date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-02T10:00:00Z', ...o,
})

const declarer = (annee: number, vehiculesAuReel: VehiculesAuReel, libres: EcrituresLibresDesExports) => calculerDeclaration2035(
  annee, [], [], [ordinateur()], cotisationsComptees([], [], 'tresorerie'), [], false,
  paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE,
  libres, SORTIES_ABSENTES, vehiculesAuReel,
)

describe('un bien du registre à usage mixte (deux tiers professionnels)', () => {
  it('CH porte la dotation ENTIÈRE, et CC ne reçoit rien : la quote-part n’a pas où se dire à l’inscription', () => {
    const { valeurs } = valeursDesCases(declarer(2025, VEHICULES_AU_REEL_ABSENTS, ECRITURES_LIBRES_ABSENTES), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CH')).toBe(1000)
    expect(valeurs.get('CC')).toBe(0)
  })

  it('le seul chemin automatique est celui des véhicules aux frais réels : CH entière, la part personnelle (1/3) en CC', () => {
    // La table accepte tout bien du registre (l'écran les offre tous) ; le genre « hors du plafond » écarte le plafond de l'art. 39, 4.
    const ligne: VehiculeAuReelEnBase = {
      id: 'v1', dossier_id: 'd1', annee: 2025, immobilisation_id: 'b1', libelle: null, genre: 'hors_du_plafond', norme_co2: null,
      co2: null, premiere_mise_en_circulation: null, part_pro_numerateur: 2, part_pro_denominateur: 3, loyer_non_deductible: null,
      loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2025-01-02T10:00:00Z',
    }
    const { valeurs } = valeursDesCases(declarer(2025, { etat: 'lus', vehicules: [ligne] }, ECRITURES_LIBRES_ABSENTES), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CH')).toBe(1000)
    expect(valeurs.get('CC')).toBe(333.33)
  })

  it('la sortie, elle, suppose la part privée réintégrée chaque année : ses « déduits » sont les deux tiers des pratiqués', () => {
    // Cédé au prix d'origine le 1er janvier 2027 : deux annuités pratiquées (2 000 €), dont la 2035 a déduit 2 000 € par CH.
    const j = sortieDUnBien({
      bien: ordinateur(), nature: 'cession', date: '2027-01-01', prixCentimes: 300000, quotePart: { numerateur: 2, denominateur: 3 },
      baseDeductibleCentimes: null, anneesSousBareme: [], deduitsDuCumulReprisCentimes: null,
    })
    expect(j.refus).toBeNull()
    expect(j.sortie?.amortissementsPratiques).toBe(200000)
    // 666,67 € par an, arrondis année par année (`amortissementsDeduits`) : 1 333,34 €, et non les 2 000 € que CH a déduits.
    expect(j.sortie?.amortissementsDeduits).toBe(133334)
    expect(j.sortie?.resultat).toBe(133333)
  })
})

// LE SECOND CONTOURNEMENT, MESURÉ (19/12/2026) : une écriture libre de l'expert-comptable (EL1 à EL4) qui reprend la part
// personnelle (1/3) de la dotation de 2025, 333,33 €, face au compte de l'exploitant. Rien n'est changé aux moteurs : ces tests
// disent ce qu'ils rendent aujourd'hui, comme les trois d'au-dessus.
describe('le contournement par une écriture libre : la part personnelle de la dotation reprise par l’expert-comptable', () => {
  const DOTATIONS = PLAN_PAR_DEFAUT.dotations_amortissements
  const EXPLOITANT = PLAN_PAR_DEFAUT.exploitant
  const PART_PERSONNELLE = 33333

  const reprise = (poste: string | null): EcritureLibreDesExports => ({
    id: 'el1', dossier_id: 'd1', exercice: 2025, numero: 1, date: '2025-12-31', libelle: 'Part personnelle de la dotation de l’ordinateur',
    lignes: [
      { compte: DOTATIONS, sens: 'credit', centimes: PART_PERSONNELLE, poste_2035: poste, compte_lib: null },
      { compte: EXPLOITANT, sens: 'debit', centimes: PART_PERSONNELLE, poste_2035: null, compte_lib: null },
    ],
    avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'u1', cree_le: '2026-01-15T09:00:00Z', modifie_par: null,
    modifie_le: null,
  })
  const lues = (e: EcritureLibreDesExports): EcrituresLibresDesExports => ({ etat: 'lues', ecritures: [e], auteurs: new Map() })

  // Le brouillon : la dotation du registre (le 681 et son 28), puis les lignes qu'enregistrer_ecriture_libre écrit.
  const ligne = (o: Partial<EcritureBrouillon> & Pick<EcritureBrouillon, 'id' | 'compte' | 'montant' | 'sens'>): EcritureBrouillon => ({
    dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date: '2025-12-31', libelle: 'Dotation', statut: 'proposee',
    created_at: '2026-01-15T09:00:00Z', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
    ...NON_VALIDEE, encaissement_id: null, facture_id: null, ecriture_libre_id: null, ...o,
  })
  const brouillon = (e: EcritureLibreDesExports): EcritureBrouillon[] => [
    ligne({ id: 'd-681', compte: DOTATIONS, montant: 1000, sens: 'debit', immobilisation_id: 'b1' }),
    ligne({ id: 'd-28', compte: '281830', montant: 1000, sens: 'credit', immobilisation_id: 'b1' }),
    ...e.lignes.map((l, i) => ligne({
      id: `l${i}`, compte: l.compte, montant: l.centimes / 100, sens: l.sens, libelle: e.libelle, ecriture_libre_id: e.id,
    })),
  ]
  const SANS_CONTEXTE = { piecesValidees: new Set<string>(), piecesImmobilisees: new Set<string>(), mouvementsDesVentesFacturees: new Set<string>() }

  const mesurer = (poste: string | null) => {
    const e = reprise(poste)
    const declaration = declarer(2025, VEHICULES_AU_REEL_ABSENTS, lues(e))
    const { valeurs } = valeursDesCases(declaration, AUCUNE_SAISIE_2035)
    const concordance = concordance2035(declaration, brouillon(e), SANS_CONTEXTE, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    const plusieursPostes = comptesSurPlusieursPostes({
      ecritures: brouillon(e), categories: [], pieces: [], mouvements: [], ventilations: [], operationsDeCaisse: [],
      ecrituresLibres: lues(e), plan: PLAN_PAR_DEFAUT,
    })
    // Le FEC : NatOp de chaque ligne, sous le poste que la ligne au brouillon retrouve dans la saisie (`posteDeLaLigneLibre`).
    const lignesDuFec = brouillon(e).filter((l) => l.ecriture_libre_id === e.id).map((l) => {
      const p = posteDeLaLigneLibre(e, l)
      return { id: l.id, compte: l.compte, libelle: l.libelle, poste: p === null ? { de: 'aucun' as const } : { de: 'saisi' as const, poste: p } }
    })
    const fec = champsDUneEcritureLibre(e.date, lignesDuFec, { sansReglement: 'vides' })
    // Le 681 du FEC : toutes ses lignes de l'exercice, la dotation du registre et la reprise.
    const soldeDu681 = brouillon(e).filter((l) => l.compte === DOTATIONS)
      .reduce((s, l) => s + Math.round(l.montant * 100) * (l.sens === 'debit' ? 1 : -1), 0) / 100
    const tableau = tableauDesImmobilisations({
      annee: 2025, formulaire: arrondirPourFormulaire(new Map(valeurs), 2025), immobilisations: [ordinateur()], assujettiTva: false,
      vehiculesSousLeBareme: 0, sorties: SORTIES_ABSENTES,
    })
    return { valeurs, concordance, plusieursPostes, fec, soldeDu681, tableau }
  }

  it('aucun poste de la liste fermée d’une écriture libre n’alimente CC : la réintégration n’a pas de poste à elle', () => {
    const versCC = [...POSTES_DES_DEPENSES, ...POSTES_DES_RECETTES].filter((p) => caseDuPoste(p)?.code === 'CC')
    expect(versCC).toEqual([])
  })

  it('(a) sous « Amortissements » : CH diminuée à 666,67 €, CC nulle, le résultat juste ; tout concorde, mais le tableau I ne redit plus CH', () => {
    const m = mesurer('Amortissements')
    expect(m.valeurs.get('CH')).toBe(666.67)
    expect(m.valeurs.get('CC')).toBe(0)
    // Le résultat : celui du chemin des véhicules aux frais réels (CH 1 000 € et CC 333,33 €), un déficit de 666,67 €.
    expect(m.valeurs.get('CR')).toBe(666.67)
    // La concordance : comptée par construction, aucun écart, aucun écart déclaré.
    expect(m.concordance.ecarts).toEqual([])
    expect(m.concordance.concorde).toBe(true)
    expect(effetDesEcartsDeclares(m.concordance)).toBeNull()
    // Un compte, un poste : le 681 reste sur la seule ligne « Dotation aux amortissements ».
    expect(m.plusieursPostes).toEqual([])
    // Le FEC : OD « Dépense », la ligne du 681 sous le poste de CH ; le 681 soldé à 666,67 €, ce que dit CH.
    expect(m.fec.nature).toBe('Dépense')
    expect(m.fec.natOp.get('l0')).toBe('Dépense — Dotation aux amortissements')
    expect(m.fec.natOp.get('l1')).toBe('Dépense')
    expect(m.soldeDu681).toBe(666.67)
    // Le tableau I de la 2035-SD : la colonne 7 porte l'annuité ENTIÈRE du registre (1 000 €) et ne redit plus CH (667 €), dit.
    expect(m.tableau.totalGeneral).toBe(1000)
    expect(m.tableau.ch).toBe(667)
    expect(m.tableau.concorde).toBe(false)
    expect(avisDuTableauDesImmobilisations(m.tableau)).toEqual([
      expect.stringContaining('ne redit pas la case CH de la 2035-B'),
    ])
  })

  it('(b) « hors de la 2035 » : CH entière, CC nulle, le résultat de la 2035 trop bas de 333,33 € ; un écart DÉCLARÉ, non bloquant', () => {
    const m = mesurer(null)
    expect(m.valeurs.get('CH')).toBe(1000)
    expect(m.valeurs.get('CC')).toBe(0)
    // La 2035 déduit la dotation entière : un déficit de 1 000 €, quand la part professionnelle n'en admet que 666,67 €.
    expect(m.valeurs.get('CR')).toBe(1000)
    // La concordance : aucun écart qui retienne, un écart déclaré de 333,33 € (le FEC au-dessus de la 2035), qui se dit
    // « par décision de l'expert-comptable » parmi les préalables, jamais bloquant.
    expect(m.concordance.ecarts).toEqual([])
    expect(m.concordance.concorde).toBe(true)
    expect(m.concordance.ecartsDeclares?.map((x) => [x.motif, x.declaration, x.ecritures])).toEqual([['ecriture_libre_hors_2035', 0, 333.33]])
    expect(effetDesEcartsDeclares(m.concordance)).toEqual({ ecritures: 1, resultat: 333.33 })
    expect(m.plusieursPostes).toEqual([])
    // Le FEC : la ligne du 681 sans poste (« Dépense » seule) ; le 681 soldé à 666,67 €, quand CH dit 1 000 €.
    expect(m.fec.natOp.get('l0')).toBe('Dépense')
    expect(m.soldeDu681).toBe(666.67)
    // Le tableau I redit CH (1 000 €) : rien n'y avertit.
    expect(m.tableau.concorde).toBe(true)
    expect(avisDuTableauDesImmobilisations(m.tableau)).toEqual([])
  })
})
