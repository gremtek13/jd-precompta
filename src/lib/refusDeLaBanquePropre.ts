import type { BanquesDuDossier } from './banqueDuMouvement'
import { messageErreur } from './messageErreur'

// LE REFUS DE LA LIGNE DE BANQUE AU 512 PROPRE D'UN SECOND COMPTE, DIT EN CLAIR (VALID-RAPP-Q3, 25/12/2026). Un dossier qui tient
// un second compte bancaire à son 512 propre (MCB-Q1, MCB-Q7) voit l'application composer la contrepartie d'une pièce payée par ce
// compte à ce 512 (`planDuMouvement`, lib/banqueDuMouvement.ts) ; la garde des lignes de pièce (`garder_comptes_des_pieces`, PC4)
// ne connaît que le compte du rôle `banque` et la refuse (23514) — tant que la préparée 76 (`banque_propre_des_pieces`) n'est pas
// en base. Son texte, « sous cette racine, le plan de ce dossier tient le rôle « banque » au compte « 512000 » », laisse croire
// que le plan du dossier est faux : le cabinet irait le régler, et rien n'y changerait. Ce module le reconnaît, et lui seul :
//   - le code 23514 ET la forme exacte du `raise exception` de la garde (confrontée à l'export par refusDeLaBanquePropre.test.ts),
//     sous le rôle « banque » ;
//   - le compte refusé est le 512 PROPRE d'un compte bancaire du dossier, lu en entier (`banques.cas === 'par_compte'`) — pas le
//     compte d'un plan qui vient de changer, que la garde refuse à bon droit et dont le texte d'hier reste vrai.
// Aucun remède n'est inventé : il n'y en a pas tant que la 76 n'est pas appliquée. La phrase dit ce qui attend, et ce que le geste
// a laissé. Le jour de la 76, ce refus ne vient plus (l'écran compose la règle de la base) ; s'il revenait, la phrase resterait
// vraie de la base et le module se retirerait avec elle.

/** La forme du refus de `garder_comptes_des_pieces`, au caractère près (supabase/schema/20261110143003_regler_le_plan_du_dossier.sql). */
const FORME_DU_REFUS = /^Une ligne de pièce au compte « ([^»]+) » : sous cette racine, le plan de ce dossier tient le rôle « ([^»]+) » au compte « ([^»]+) »\.$/

/** Le 512 propre que la base a refusé, ou nul si ce refus n'est pas celui-là (autre code, autre texte, autre rôle, autre compte). */
export function compteRefuseDeLaBanquePropre(erreur: unknown, banques: BanquesDuDossier): string | null {
  if (!erreur || typeof erreur !== 'object') return null
  const { code, message } = erreur as { code?: unknown; message?: unknown }
  if (code !== '23514' || typeof message !== 'string') return null
  const forme = FORME_DU_REFUS.exec(message.trim())
  if (forme === null || forme[2] !== 'banque') return null
  if (banques.cas !== 'par_compte') return null
  const refuse = forme[1]
  if (refuse === banques.role) return null
  for (const c of banques.comptes.values()) if (c.compte === refuse) return refuse
  return null
}

/** Ce qui attend, en une proposition : le compte refusé, et la mise à jour qu'il attend. */
function causeDuRefus(compte: string): string {
  return `la base n’accepte pas encore une ligne de banque au compte « ${compte} », le compte propre du compte bancaire qui a payé `
    + 'cette pièce : elle attend une mise à jour de l’application'
}

/** « Générer les écritures manquantes » : toutes les lignes partent d'un seul envoi, et ce refus les retient toutes. */
export function phraseDuRefusALaGeneration(erreur: unknown, banques: BanquesDuDossier): string | null {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? null
    : `Rien n’a été écrit : ${causeDuRefus(compte)}. Les écritures partant ensemble, celles des autres pièces de ce clic sont retenues avec elle.`
}

/** « Régénérer », l'écriture d'avant déjà retirée : la pièce reste sans écriture, et retient « Générer » jusque-là. */
export function phraseDuRefusALaRegeneration(erreur: unknown, banques: BanquesDuDossier): string | null {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? null
    : `L’écriture d’avant de cette pièce est retirée, mais la nouvelle n’a pas pu s’écrire : ${causeDuRefus(compte)}. L’écran est relu : `
      + 'cette pièce reste sans écriture jusque-là, et « Générer les écritures manquantes » est retenu avec elle.'
}

/** « Associer » : le rapprochement est enregistré, seule l'écriture de banque (contrepartie, ou règlement en engagement) manque. */
export function phraseDuRefusALaContrepartie(erreur: unknown, banques: BanquesDuDossier, ecritureDeBanque: string): string | null {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? null
    : `Le rapprochement est enregistré, mais ${ecritureDeBanque} n’a pas pu être créée : ${causeDuRefus(compte)}.`
}

/** Le motif d'un échec de la contrepartie d'un rapprochement (« Associer », les lots) : ce refus dit en clair, tout autre par
 *  `messageErreur`, comme hier. */
export function motifDuRefusDeLaContrepartie(erreur: unknown, banques: BanquesDuDossier, repli: string): string {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? messageErreur(erreur, repli) : causeDuRefus(compte)
}
