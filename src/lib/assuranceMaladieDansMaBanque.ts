import { PAIEMENTS_ASSURANCE_MALADIE_PREVUS } from './paiementsAssuranceMaladie'
import { nommeLAssuranceMaladie } from './rapprochementAssuranceMaladie'
import { sectionAssuranceMaladie } from './sectionAssuranceMaladie'

// L'ASSURANCE MALADIE ATTEINTE D'UN GESTE DANS « MA BANQUE » (relecture du 04/12/2026, HISTORIQUE.md). Les sections de
// l'assurance maladie (les paiements, le facturé, le dû contre le payé) se montaient sous toute la liste des mouvements — une
// dizaine de milliers de pixels au téléphone —, alors que la consigne de « Mes pièces » y renvoie. Trois règles, ici :
//
// - le LIEN en tête de l'écran ne se montre que là où les sections se montent : le relevé lu, le module ouvert, la règle de la
//   section (lib/sectionAssuranceMaladie.ts) sur le seul code NAF. Les imports du dossier ne sont pas lus par l'écran (aucune
//   lecture nouvelle) : un dossier hors de la santé que ses seuls imports ouvrent garde ses sections, sans le lien — le côté
//   fermé, un lien qui ne mène nulle part ne se montre jamais ;
// - l'ARRIVÉE sur les sections depuis un autre écran passe par l'état de navigation (`HashRouter` : un « # » d'URL est la
//   route), prise une fois par « Ma banque » ;
// - la fiche d'un CRÉDIT que son libellé dit de l'assurance maladie (`nommeLAssuranceMaladie`, le signal du rapprochement de
//   NOE5) dit, dans un dossier de santé, qu'il se justifie par l'import des paiements, jamais par un bordereau de
//   télétransmission (secret médical, RGPD.md § 8.7) : sinon le praticien, devant « Sans justificatif », y déposerait le
//   bordereau que l'application refuse.
//
// Aux mots du client (tutoiement, `MOTS_DU_CABINET`). Un module PUR : ni base, ni horloge, ni DOM.

/** L'identifiant du bloc des sections, dans « Ma banque ». */
export const ANCRE_DE_L_ASSURANCE_MALADIE = 'assurance-maladie'

/** Le titre qui reçoit le focus à l'arrivée : celui de la section des paiements (components/PaiementsAssuranceMaladie.tsx). */
export const TITRE_DE_L_ASSURANCE_MALADIE = 'paiements-am-titre'

/** Le lien en tête de « Ma banque ». */
export const LIEN_VERS_L_ASSURANCE_MALADIE = 'Assurance maladie : importer tes paiements'

/** Le lien sous la phrase d'un crédit de l'assurance maladie. */
export const LIEN_DU_CREDIT = 'Aller à l’import de tes paiements'

/** La phrase de la fiche d'un crédit de l'assurance maladie, dans un dossier de santé. */
export const PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE = 'Ce crédit vient de l’assurance maladie : il se justifie par l’import de '
  + 'tes paiements de l’assurance maladie, plus bas dans « Ma banque », jamais par un bordereau de télétransmission, qui porte '
  + 'les noms de tes patients et ne se dépose pas.'

/** Le lien de « Mes pièces » qui mène aux sections, sous la consigne du bordereau. */
export const LIEN_DEPUIS_MES_PIECES = 'Ouvrir l’assurance maladie dans « Ma banque »'

/**
 * Les sections sont-elles montées, et le lien offert : le relevé lu (« Ma banque » ne monte les sections qu'alors), le module
 * « Paiements de l'assurance maladie » ouvert, le drapeau des paiements levé, et la règle de la section sur le code NAF seul.
 * `codeNaf` : `undefined` tant qu'il n'est pas lu (rien), `null` sans code (rien). Sans défaut.
 */
export function assuranceMaladieAtteignable(releveLu: boolean, moduleOuvert: boolean, codeNaf: string | null | undefined): boolean {
  return PAIEMENTS_ASSURANCE_MALADIE_PREVUS && releveLu && moduleOuvert && sectionAssuranceMaladie(codeNaf, 'inconnu').offerte
}

/**
 * La phrase à dire dans la fiche d'un mouvement, ou nulle : un CRÉDIT dont le libellé nomme l'assurance maladie, là où les
 * sections sont atteignables (`assuranceMaladieAtteignable`) — hors d'un dossier de santé, rien.
 */
export function phraseDuCreditDeLAssuranceMaladie(
  mouvement: { readonly montant: number; readonly libelle: string | null }, atteignable: boolean,
): string | null {
  if (!atteignable || !(mouvement.montant > 0)) return null
  return nommeLAssuranceMaladie(mouvement.libelle ?? '') ? PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE : null
}

/** L'état de navigation qui demande l'arrivée sur les sections (`navigate('/ma-banque', { state })`, `<Link state>`). */
export const ARRIVEE_SUR_L_ASSURANCE_MALADIE: { readonly section: typeof ANCRE_DE_L_ASSURANCE_MALADIE } = { section: ANCRE_DE_L_ASSURANCE_MALADIE }

/** Un état de navigation demande-t-il l'arrivée sur les sections : sa forme exacte, rien d'autre. */
export function arriveeDemandee(etat: unknown): boolean {
  return typeof etat === 'object' && etat !== null && (etat as { section?: unknown }).section === ANCRE_DE_L_ASSURANCE_MALADIE
}

/** Le sens de « Sans justificatif » pour un crédit reconnu de l'assurance maladie : la phrase de la fiche dit déjà comment il se justifie, l'invitation à envoyer une facture ou un reçu l'aurait contredite. */
export const SENS_SANS_JUSTIFICATIF_DU_CREDIT = 'Aucune pièce n’est rattachée à ce mouvement pour l’instant.'

/**
 * Le sens de l'état « Sans justificatif » à dire : celui d'ordinaire (`habituel`, qui invite à envoyer sa facture ou son reçu),
 * sauf pour un crédit reconnu de l'assurance maladie (`phraseDuCredit` non nulle, le résultat de `phraseDuCreditDeLAssuranceMaladie`) —
 * lui seul perd l'invitation. Sans défaut.
 */
export function sensDuSansJustificatif(habituel: string, phraseDuCredit: string | null): string {
  return phraseDuCredit === null ? habituel : SENS_SANS_JUSTIFICATIF_DU_CREDIT
}
