import { maBanqueOuverte } from './banqueClient'
import { COUVERTURE_EXPORTEE } from './couvertureReleve'
import { FACTURES_ASSURANCE_MALADIE_PREVUES } from './importDuFactureAssuranceMaladie'
import { estOuvert, type ModuleOptionnel } from './modulesDuCabinet'
import { CONSIGNE_DU_BORDEREAU_AU_CLIENT } from './refusDesBordereaux'
import { consigneDesNumerosDeSecuriteSociale } from './refusDesNumerosDeSecuriteSociale'
import { sectionAssuranceMaladie, type ImportsDeLaSection } from './sectionAssuranceMaladie'

// LA CONSIGNE DU BORDEREAU, UNE LIGNE PERMANENTE DE « MES PIÈCES » (BOR6TQ1-Q1 (A), réponse du cabinet du 27/11/2026 ; la suite
// de BOR6T-Q1, HISTORIQUE.md, « BOR6T-Q1 ET BOR6T-Q2 »). La consigne ne se disait qu'APRÈS un refus — un bordereau déposé, lu,
// puis écarté ; la photo, elle, est déjà passée par la lecture (Textract) quand le refus tombe (RGPD.md § 8.7). Elle se dit
// donc AVANT, sous la zone de dépôt, en une ligne qui ne part jamais — sur les seuls dossiers de santé : la règle de la section
// de l'assurance maladie (lib/sectionAssuranceMaladie.ts : un code NAF de santé ou de la liste fermée, ou un import déjà en
// base), relue pour la société AFFICHÉE (lib/consigneDuBordereauLecture.ts). Hors d'elle, rien : un client hors de la santé ne
// lit jamais cette ligne, et tant que ce qui la décide n'est pas lu, elle se tait — elle ne s'affiche jamais à tort, et son
// absence n'affirme rien. Aux mots du client (le tutoiement, `MOTS_DU_CABINET`, consigneDuBordereau.test.ts). Sa première
// phrase se dit partout ; le renvoi à « Ma banque », seulement à qui y voit la section (BOR6TQ1Q1-Q1 (B), `renvoiAMaBanque`).
//
// LE NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : son drapeau levé
// (lib/numerosDeSecuriteSocialeDrapeau.ts), la ligne nomme aussi, après le bordereau, ce que le refus d'un numéro lu écarte — une
// feuille de soins, une ordonnance, un décompte ; baissé, elle reste celle d'hier, au caractère près.
//
// Un module PUR : ni base, ni horloge.

/** La première phrase, partout où la ligne s'affiche : ce qui ne se dépose pas ici, et pourquoi. */
export const PREMIERE_PHRASE_DU_BORDEREAU = 'Un bordereau de télétransmission ne se dépose pas ici : il porte les noms de tes patients.'

/** La ligne, aux mots du client, quand « Ma banque » lui montre la section du facturé : la consigne de BOR6T-Q1, entière. */
export const LIGNE_DU_BORDEREAU_DANS_MES_PIECES = `${PREMIERE_PHRASE_DU_BORDEREAU} `
  + `${CONSIGNE_DU_BORDEREAU_AU_CLIENT.charAt(0).toUpperCase()}${CONSIGNE_DU_BORDEREAU_AU_CLIENT.slice(1)}.`

/** La ligne sans le renvoi (BOR6TQ1Q1-Q1 (B)) : la section que ce client ne voit pas ne se nomme pas. */
export const LIGNE_DU_BORDEREAU_SANS_MA_BANQUE = `${PREMIERE_PHRASE_DU_BORDEREAU} `
  + 'Ne le dépose pas ici : remets-le à ton cabinet de la main à la main, ou demande-lui d’ouvrir « Ma banque ».'

/** Ce que deux lectures d'existence disent des imports du dossier (les paiements, le facturé) : une ligne lue d'un côté en
 *  prouve un ; sinon `inconnu`, jamais `aucun` — une lecture vide ne dit pas qu'il n'y en a pas, et seule la règle du code
 *  NAF décide alors. */
export function importsDesLecturesDExistence(paiements: boolean | null, facture: boolean | null): ImportsDeLaSection {
  return paiements === true || facture === true ? 'au-moins-un' : 'inconnu'
}

/**
 * LE RENVOI À « MA BANQUE » (BOR6TQ1Q1-Q1 (B), réponse du cabinet du 28/11/2026) : il ne se dit que si ce client VOIT la section
 * « Facturé à l'assurance maladie » — le module « Paiements de l'assurance maladie » ouvert au cabinet (`estOuvert`, la règle
 * de « Ma banque », ClientBanque.tsx), la case « Banque » de l'accès relue À LA BASE (`droits_sur_le_dossier`, pas celle de la
 * connexion : une case retirée depuis ne se verrait qu'à la suivante), et « Ma banque » et la section sous leurs drapeaux.
 * Une case illisible (`null`) tombe du côté fermé : sans renvoi. `moduleOuvert` : `moduleDuFactureOuvert` sur les modules lus.
 */
/** Le module de la section du facturé, jugé comme « Ma banque » le juge (`estOuvert`). */
export function moduleDuFactureOuvert(ouverts: readonly ModuleOptionnel[]): boolean {
  return estOuvert('assurance_maladie', ouverts)
}

export function renvoiAMaBanque(moduleOuvert: boolean, banqueRelue: boolean | null): boolean {
  return moduleOuvert && maBanqueOuverte(COUVERTURE_EXPORTEE, banqueRelue === true)
    && FACTURES_ASSURANCE_MALADIE_PREVUES
}

/**
 * La ligne à montrer, ou nulle. `codeNaf` : `undefined` tant que le dossier n'est pas lu, `null` sans code. `renvoi` : ce que
 * `renvoiAMaBanque` décide. Sans défaut.
 */
export function ligneDuBordereau(codeNaf: string | null | undefined, imports: ImportsDeLaSection, renvoi: boolean): string | null {
  if (!sectionAssuranceMaladie(codeNaf, imports).offerte) return null
  const ligne = renvoi ? LIGNE_DU_BORDEREAU_DANS_MES_PIECES : LIGNE_DU_BORDEREAU_SANS_MA_BANQUE
  const numeros = consigneDesNumerosDeSecuriteSociale()
  return numeros === null ? ligne : `${ligne} ${numeros}`
}
