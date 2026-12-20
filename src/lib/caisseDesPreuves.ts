import type { LectureDeLaCaisse } from './caisseLecture'
import type { LectureSourcesDesEcrituresDeVente } from './ecrituresVentesFactureesLecture'
import type { CaisseDesPreuves } from './revisionPreuves'
import type { ANouveau, LigneBancaire } from './types'

// LA CAISSE QUE LA RÉVISION LIT POUR PROPOSER LA PREUVE DU COMPTE DE LA CAISSE (ligne 41, REV-CAISSE-Q1 (A), 20/12/2026). PUR :
// l'écran lui donne ce qu'il a lu — la caisse de la Vue d'ensemble (lib/checklistLecture.ts), la reprise et le relevé lus en
// entier (la révision ne se montre pas sinon), et, pour un dossier basculé, les sources de ses ventes facturées : les espèces
// d'une facture source sans mouvement entrent dans la caisse (lib/caisse.ts, `especesDUneFactureSource`). Il rend :
//   - `sans_objet` quand la caisse n'est pas en base (le drapeau `CAISSE_EXPORTEE` baissé) : la preuve d'hier, « aucune », au
//     caractère près ;
//   - `incomplete` quand la caisse, ou les espèces des factures d'un dossier basculé, ne sont pas lues en entier : la preuve ne
//     propose alors rien (« une caisse lue en partie ne propose rien ») ;
//   - `lue`, la caisse prête à être rejouée jour par jour, comme `premier_jour_negatif_de_la_caisse` la rejoue.
// Le compte de la caisse est celui du PLAN du dossier, jamais en dur.
// Le type, `CaisseDesPreuves`, vit dans lib/revisionPreuves.ts : le module des preuves n'importe rien qui lise la base.

export function caisseDesPreuves(
  lecture: LectureDeLaCaisse,
  ventesFacturees: LectureSourcesDesEcrituresDeVente | null,
  compteCaisse: string,
  ouvertures: readonly Pick<ANouveau, 'date' | 'compte' | 'sens' | 'montant'>[],
  lignes: readonly Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'compte_bilan'>[],
): CaisseDesPreuves {
  if (!lecture.enBase) return { etat: 'sans_objet' }
  if (!lecture.complete) return { etat: 'incomplete' }
  if (ventesFacturees !== null && ventesFacturees.etat !== 'lue') return { etat: 'incomplete' }
  return {
    etat: 'lue',
    caisse: {
      compteCaisse,
      ouvertures,
      operations: lecture.lignes,
      mouvements: lignes.map((l) => ({ id: l.id, date: l.date, montant: l.montant, compte_bilan: l.compte_bilan })),
      encaissements: ventesFacturees === null ? [] : ventesFacturees.sources.encaissements,
      factures: ventesFacturees === null ? [] : ventesFacturees.sources.factures,
    },
  }
}
