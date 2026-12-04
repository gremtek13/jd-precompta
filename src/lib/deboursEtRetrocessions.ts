import { caseDuPoste } from './cases2035'
import { depensesCompteesSous } from './ecrituresLibresDeLa2035'
import { AUCUNE_PIECE_CITEE, rattachementsQuiComptent } from './facturesSources'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { montantRetenu } from './montantRetenu'
import { paiementsParLaCaisseDuDossier } from './paiementParLaCaisse'
import { partsDuReleve } from './partsDuReleve'
import { paiementsDesPieces, partDansLaPeriode, rattachements } from './rattachement'
import type { Categorie, Piece } from './types'

// LES DÉBOURS ET LES RÉTROCESSIONS RETRANCHÉS DU CHIFFRE COMPARÉ AU SEUIL DU RÉGIME DÉCLARATIF SPÉCIAL (référentiel des règles,
// MIC-015 ; comparaison n° 8, « à vérifier » : ils ne l'étaient pas).
//
// LA RÈGLE. « Sont exclus [des recettes à retenir pour l'appréciation du seuil] : les débours (sommes payées par le professionnel
// pour le compte de son client) et les sommes qui ne font que transiter » ; « les rétrocessions d'honoraires à des confrères »,
// « corrélativement », comptées chez qui les reçoit — l'exemple : 75 000 € HT encaissés dont 10 000 € rétrocédés, « 75 000 -
// 10 000 = 65 000 € HT » de recettes (BOI-BNC-DECLA-20-10, version du 19/08/2026, § 80, relu le 04/12/2026 ; § 50 : les honoraires
// rétrocédés PAR des confrères sont des recettes de qui les reçoit). C'est la ligne 4 de la 2035-A, « montant net des recettes » :
// la ligne 1 moins les débours (ligne 2, AB) et les honoraires rétrocédés (ligne 3, AC).
//
// CE QUE CE MODULE COMPTE : ce que la 2035 met en AB et AC sur une période, par les règles du moteur, sans rien recopier — le poste
// d'une catégorie qui mène à une case qui se retranche (`caseDuPoste(...).soustractive`, lib/cases2035.ts), en DÉPENSE seulement
// (`cadreCompatible` : une recette sous ce poste, la rétrocession reçue par la remplaçante, ne se retranche pas) :
// - une pièce validée qui n'est pas une vente, à la date de ses paiements (les rattachements de l'estimation, `montantRetenu`) ;
// - une part du relevé affectée ou ventilée sous une telle catégorie, à la date du mouvement (`partsDuReleve`) ;
// - une ligne d'écriture libre de l'expert-comptable sous un tel poste (`depensesCompteesSous`).
// Une caisse lue en partie ne se compte pas, comme le chiffre d'affaires lui-même (`chiffreDAffairesDesSources`) : le motif, et rien
// de calculé. Les recettes exceptionnelles de cession (le même § 80) n'entrent pas au chiffre d'affaires de l'application : rien à
// retrancher. Une rétrocession « abusive » (le même § 80) est un jugement du cabinet.

/** La catégorie mène-t-elle à une case qui se retranche des recettes (AB, AC) ? */
export function seRetrancheDesRecettes(poste: string | null | undefined): boolean {
  return typeof poste === 'string' && caseDuPoste(poste)?.soustractive === true
}

/**
 * Les débours et les honoraires rétrocédés d'une période, en centimes, comptés comme la 2035 les compte en AB et AC ; ou le motif.
 * `depenses` : les pièces validées du dossier qui ne sont pas des ventes (l'appelant les lit en entier). Sans valeur par défaut.
 */
export function deboursEtRetrocessionsDesSources(
  s: SourcesDuChiffreDAffaires, depenses: readonly Piece[], assujettiTva: boolean,
): { ok: true; retranchements: (debut: string, fin: string) => number } | { ok: false; motif: string } {
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(s.caisse, s.dossierId)
  if (paiementsDeLaCaisse === null) return { ok: false, motif: 'la caisse du dossier n’a pas pu être lue en entier' }
  const rapprochees = s.lignes.filter((l) => l.statut === 'rapprochee')
  const paiements = paiementsDesPieces(rapprochees, s.reglements, s.encaissees, paiementsDeLaCaisse)
  const parId = new Map<string, Categorie>(s.categories.map((c) => [c.id, c]))
  const pieces = depenses.filter((p) => p.type_piece !== 'vente' && p.statut === 'validee'
    && seRetrancheDesRecettes(p.categorie_id ? parId.get(p.categorie_id)?.poste_2035 : null))
  const parts = partsDuReleve(rapprochees, s.categories, s.ventilations, assujettiTva)
    .filter((p) => p.nature === 'depense' && seRetrancheDesRecettes(p.poste))
  return {
    ok: true,
    retranchements: (debut, fin) => {
      const desPieces = pieces.reduce((somme, p) => {
        const part = partDansLaPeriode(
          rattachementsQuiComptent(p, rattachements(p, paiements.get(p.id) ?? [], 'tresorerie'), AUCUNE_PIECE_CITEE, 'tresorerie'),
          debut, fin,
        )
        return part === 0 ? somme : somme + (montantRetenu(p, assujettiTva) ?? 0) * part
      }, 0)
      const duReleve = parts.reduce((somme, p) => (p.ligne.date >= debut && p.ligne.date <= fin ? somme + p.montantPoste : somme), 0)
      return Math.round((desPieces + duReleve) * 100) + depensesCompteesSous(s.ecrituresLibres, debut, fin, seRetrancheDesRecettes)
    },
  }
}
