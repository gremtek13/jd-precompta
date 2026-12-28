import type { BanquesDuDossier } from './banqueDuMouvement'
import { messageErreur } from './messageErreur'

// LE REFUS DE LA LIGNE DE BANQUE AU 512 PROPRE D'UN SECOND COMPTE, DIT EN CLAIR (VALID-RAPP-Q3, 25/12/2026). Un dossier qui tient
// un second compte bancaire à son 512 propre (MCB-Q1, MCB-Q7) voit l'application composer la contrepartie d'une pièce payée par ce
// compte à ce 512 (`planDuMouvement`, lib/banqueDuMouvement.ts) ; la garde des lignes de pièce (`garder_comptes_des_pieces`, PC4)
// ne connaissait que le compte du rôle `banque` et la refusait (23514) — jusqu'à la n° 76 (`banque_propre_des_pieces`, en
// production depuis le 25/12/2026, 336). Son texte, « sous cette racine, le plan de ce dossier tient le rôle « banque » au compte
// « 512000 » », laisse croire que le plan du dossier est faux : le cabinet irait le régler, et rien n'y changerait. Ce module le
// reconnaît, et lui seul :
//   - le code 23514 ET la forme exacte du `raise exception` de la garde (confrontée à l'export par refusDeLaBanquePropre.test.ts),
//     sous le rôle « banque » ;
//   - le compte refusé est le 512 PROPRE d'un compte bancaire du dossier, lu en entier (`banques.cas === 'par_compte'`) — pas le
//     compte d'un plan qui vient de changer, que la garde refuse à bon droit et dont le texte d'hier reste vrai.
// Aucun remède n'est inventé : il n'y en avait pas avant la 76. La phrase dit ce qui attend, et ce que le geste a laissé.
// DEPUIS LA 76 (25/12/2026) : ce refus ne vient plus des gestes de l'écran, qui compose la règle de la base (établi sur une
// copie de la réplique munie des 76 et 75 : outils/repetition/enBase.mts, 12p et 12q, et deuxComptesEnBase.mts, aucun refus). Il
// ne viendrait plus que de deux façons : le retour de la 76 joué, ou une liste des comptes lue avant qu'une autre session change
// le `compte_propre_depuis` d'un compte — la base accepte alors ce 512, mais pas pour ce mouvement. BANQUEPROPRE-MSG-Q1 (A),
// tranchée par le cabinet le 27/12/2026 : la phrase dit ce second cas, le seul qui reste possible sans retour — les comptes du
// dossier ont changé depuis la lecture, rechargez la page —, et le geste qui, la page rechargée, écrit ce qui manque.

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

/** Ce qui s'est passé, en une proposition : le compte refusé, et la lecture des comptes que la page doit refaire. */
function causeDuRefus(compte: string): string {
  return `la base refuse une ligne de banque au compte « ${compte} », le compte propre du compte bancaire qui a payé cette pièce : `
    + 'les comptes bancaires du dossier ont changé depuis la lecture de cette page (la date depuis laquelle un compte tient son propre '
    + 'compte du plan) ; rechargez la page'
}

/** « Générer les écritures manquantes » : toutes les lignes partent d'un seul envoi, et ce refus les retient toutes. */
export function phraseDuRefusALaGeneration(erreur: unknown, banques: BanquesDuDossier): string | null {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? null
    : `Rien n’a été écrit : ${causeDuRefus(compte)}. Les écritures partant ensemble, celles des autres pièces de ce clic sont retenues avec elle.`
}

/** « Régénérer », l'écriture d'avant déjà retirée : la pièce reste sans écriture, que « Générer » écrira la page rechargée. */
export function phraseDuRefusALaRegeneration(erreur: unknown, banques: BanquesDuDossier): string | null {
  const compte = compteRefuseDeLaBanquePropre(erreur, banques)
  return compte === null ? null
    : `L’écriture d’avant de cette pièce est retirée, mais la nouvelle n’a pas pu s’écrire : ${causeDuRefus(compte)}. L’écran est relu : `
      + 'cette pièce reste sans écriture ; la page rechargée, « Générer les écritures manquantes » l’écrira.'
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
