import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { valeursDesCases } from './cases2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES, sortieDUnBien } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS, type VehiculesAuReel } from './vehiculesAuReelDeLa2035'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'
import type { Immobilisation } from './types'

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

const declarer = (annee: number, vehiculesAuReel: VehiculesAuReel) => calculerDeclaration2035(
  annee, [], [], [ordinateur()], cotisationsComptees([], [], 'tresorerie'), [], false,
  paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE,
  ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, vehiculesAuReel,
)

describe('un bien du registre à usage mixte (deux tiers professionnels)', () => {
  it('CH porte la dotation ENTIÈRE, et CC ne reçoit rien : la quote-part n’a pas où se dire à l’inscription', () => {
    const { valeurs } = valeursDesCases(declarer(2025, VEHICULES_AU_REEL_ABSENTS), AUCUNE_SAISIE_2035)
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
    const { valeurs } = valeursDesCases(declarer(2025, { etat: 'lus', vehicules: [ligne] }), AUCUNE_SAISIE_2035)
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
