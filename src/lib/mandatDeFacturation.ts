import { formatDate } from './format'
import { lettresEnVigueur } from './lettresDeMission'
import { LIBELLE_MISSION, type LectureDesMissions } from './lettresDeMissionVue'
import type { LectureDuMandataire } from './mentionsFigeesVue'

// LE MANDAT DE FACTURATION DIT À LA VALIDATION PAR LE CABINET (comparaison n° 9, OEC-033 ; comparaison n° 2, FAC-091 ;
// 04/12/2026, sans migration). Quand le cabinet valide une facture d'un dossier client, la base le fige comme mandataire
// (P4) : il facture au nom et pour le compte du client. Ce module dit, avant le clic et dans la confirmation, qu'aucune
// lettre de mission EN VIGUEUR à la date d'émission ne porte la mission « Facturation au nom et pour le compte du client »
// — celle qui exige la clause « Mandat de facturation » (`clausesRequises`, lib/lettresDeMission.ts). Un constat, jamais un
// refus : le mandat peut être tacite, et la base valide comme hier.
// Sources, relues le 04/12/2026 : CGI, art. 289, I-2 (la facture établie par un tiers mandaté par l'assujetti) ;
// BOI-TVA-DECLA-30-20-10-30 (publié le 29/06/2022), § 110 — le mandat est conclu AVANT que le tiers commence à émettre des
// factures —, § 120 — aucun formalisme : écrit ou tacite —, § 130 — les parties doivent pouvoir en démontrer l'existence, une
// preuve écrite étant recommandée ; décret n° 2012-432 du 30/03/2012, art. 151 — la lettre de mission fait état, le cas
// échéant, du mandat donné par le client et de sa durée.
//
// Ce que le module tait : un dossier dont la facture ne fige aucun mandataire (le dossier du cabinet, `sans_mandat`) ou dont
// le mandataire ne s'est pas lu (la validation attend déjà) ; des missions pas encore revenues ; un cabinet qui n'a désigné
// aucun dossier du cabinet (il ne tient pas ses lettres ici : l'application ne sait rien de son mandat) ; une date d'émission
// illisible (le formulaire la refuse). Une lecture refusée, fermée ou illisible se dit en une phrase : le mandat n'est pas
// vérifié — jamais « aucune lettre ».

/** La référence que l'avis cite, une fois. */
export const SOURCE_DU_MANDAT_DE_FACTURATION =
  'CGI, art. 289, I-2 ; BOI-TVA-DECLA-30-20-10-30, § 110 à 130 : un mandat préalable, écrit ou tacite, dont l’existence se démontre'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * L'avis du mandat de facturation pour une facture que le CABINET valide, ou null. `missions` : la lecture des lettres du
 * dossier (lib/lettresDeMissionLecture.ts, `lireLesMissionsDuClient`), `null` tant qu'elle n'est pas revenue ; une lecture
 * d'un autre dossier ne dit rien. `dateEmission` : la date telle qu'elle part (AAAA-MM-JJ).
 */
export function avisDuMandatDeFacturation(e: {
  mandataire: LectureDuMandataire | null
  missions: LectureDesMissions | null
  dossierId: string
  dateEmission: string
  /** OEC9-Q4 (C), réponse du cabinet du 07/12/2026 : l'avoir, émis lui aussi au nom du client, reçoit le même avis. */
  piece: 'facture' | 'avoir'
}): string | null {
  if (e.mandataire === null || e.mandataire.etat !== 'lu') return null
  const m = e.missions
  if (m === null || m.dossierClientId !== e.dossierId) return null
  if (m.etat === 'sansDossierDuCabinet') return null
  if (m.etat === 'fermee') {
    return 'Les lettres de mission de ce dossier ne s’ouvrent pas à ce compte : le mandat de facturation n’est pas vérifié.'
  }
  if (m.etat === 'refusee' || m.etat === 'illisible') {
    return `Les lettres de mission de ce dossier ne se lisent pas (${m.motif}) : le mandat de facturation n’est pas vérifié.`
  }
  if (!DATE.test(e.dateEmission)) return null
  const porte = lettresEnVigueur(m.lettres, e.dossierId, e.dateEmission)
    .some((l) => m.lettres.find((x) => x.id === l.id)?.missions.includes('facturation_au_nom_du_client') === true)
  if (porte) return null
  return `Aucune lettre de mission en vigueur le ${formatDate(e.dateEmission)} ne porte la mission « `
    + `${LIBELLE_MISSION.facturation_au_nom_du_client} », ni donc la clause « Mandat de facturation » : le cabinet facture ici au `
    + `nom du client sur un mandat que l’application ne connaît pas (${SOURCE_DU_MANDAT_DE_FACTURATION}). ${e.piece === 'avoir' ? 'L’avoir' : 'La facture'} se valide quand même.`
}
