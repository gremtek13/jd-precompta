import { estUneFactureReprise } from './facturesReprises'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import { laPieceSansNomDeFichier } from './pieceSansNomDeFichier'

// LA FACTURE REPRISE NOMMÉE SANS SON NUMÉRO, DANS LES REFUS DE LA BASE (PATIENTSQL-Q3 (A) ; la n° 205
// `refus_sans_numero_de_reprise`, en production depuis le 29/12/2026, 346, après la n° 141 : supabase/schema/20261229133925_refus_sans_numero_de_reprise.sql).
// Le numéro d'une facture REPRISE est le texte libre que l'ancien logiciel lui donnait, que l'import garde tel quel : chez un
// praticien, il peut porter le nom d'un patient. Huit refus de trois fonctions le citaient — la citation de l'original d'une
// facture reprise (cinq), la garde de ses règlements (un), celle de la pièce citée (deux) — ; un refus part aussi au journal de
// la base. Sous la n° 205, ils la nomment comme la n° 141 nomme la pièce : par sa date d'émission (« du JJ/MM/AAAA ») et son
// montant TTC entre parenthèses quand il n'est pas zéro. Leurs mots, leurs codes et leur ordre ne changent pas : seule la valeur
// qui suit « facture reprise ». Le refus qui nomme l'exemplaire d'une facture DE L'APPLICATION garde son numéro (la série du
// dossier, que la base pose).
//
// LE DRAPEAU, LEVÉ le 29/12/2026 : la n° 205 en production par l'outil (346, après la 141), rangée dans l'export sous
// supabase/schema/20261229133925_refus_sans_numero_de_reprise.sql (refusSansNumeroDeReprise.test.ts le confronte à l'export).
// Baissé (son retour joué), les modules qui redisent ces refus (pieceDUneFactureReprise.ts, recuParLaPieceCitee.ts) reçoivent, à
// la place de la facture reprise, ce que `laFactureRepriseALaBase` en dit : son numéro, comme hier ; levé, ils la nomment par sa date et son montant, à l'octet de la base ; ce qui les montre
// à l'écran passe leurs montants au format de l'application (`montantsAuFormatDeLApplication`), comme pour la pièce.
export const REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE: boolean = true

/** Ce que ces refus lisent d'une facture reprise : son numéro hier (l'import l'exige), sa date d'émission et son montant TTC sous
 *  la n° 205 (la date est non nulle en base ; le montant aussi, nul ou zéro, il ne se dit pas). */
export interface FactureRepriseNommee {
  numero: string
  date_emission: string
  montant_ttc: number | null
}

/**
 * La facture reprise telle que la n° 205 la nomme, à l'octet de la base : l'expression de la n° 141 sur la date d'émission et le
 * montant TTC de la facture (`laPieceSansNomDeFichier`) — « du 01/02/2026 (120,00 €) », sans séparateur de milliers, une espace
 * ordinaire avant « € », le moins typographique devant un montant négatif.
 */
export function laFactureRepriseSansSonNumero(facture: Pick<FactureRepriseNommee, 'date_emission' | 'montant_ttc'>): string {
  return laPieceSansNomDeFichier({ date_piece: facture.date_emission, montant_ttc: facture.montant_ttc })
}

/** Ce que ces refus mettent à la place de la facture reprise, selon l'état (sans valeur par défaut) : son numéro hier, sa date
 *  et son montant sous la n° 205. */
export function laFactureRepriseDansLesRefus(facture: FactureRepriseNommee, sansNumero: boolean): string {
  return sansNumero ? laFactureRepriseSansSonNumero(facture) : facture.numero
}

/** La même, selon ce que la base porte : le drapeau. */
export function laFactureRepriseALaBase(facture: FactureRepriseNommee): string {
  return laFactureRepriseDansLesRefus(facture, REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE)
}

/**
 * Les huit refus que la n° 205 change, dans l'ordre de leurs fonctions : la fonction, la clé du refus dans le module qui le redit
 * et le rang (à partir de 0) de la facture reprise parmi ses « % ». refusSansNumeroDeReprise.test.ts confronte la liste aux
 * corps de la préparée : ce sont exactement les refus de ces trois fonctions qui disent « facture reprise % ».
 */
export const REFUS_QUI_NOMMENT_LA_FACTURE_REPRISE = [
  { fonction: 'citer_piece_de_facture_reprise', cle: 'facture_cite_deja', rang: 0 },
  { fonction: 'citer_piece_de_facture_reprise', cle: 'piece_citee_ailleurs', rang: 1 },
  { fonction: 'citer_piece_de_facture_reprise', cle: 'reglee_apres_la_reprise', rang: 3 },
  { fonction: 'citer_piece_de_facture_reprise', cle: 'recue_plusieurs_taux', rang: 1 },
  { fonction: 'citer_piece_de_facture_reprise', cle: 'recue_deja_encaissee', rang: 2 },
  { fonction: 'garder_reglement_d_une_piece_reprise', cle: 'reglement_apres_la_reprise', rang: 1 },
  { fonction: 'garder_piece_d_une_facture_reprise', cle: 'suppression', rang: 1 },
  { fonction: 'garder_piece_d_une_facture_reprise', cle: 'changement', rang: 1 },
] as const

// LES ONZE AUTRES REFUS QUI NOMMENT UNE FACTURE REPRISE (PATIENTSQL-Q5 (A) ; la n° 216 `refus_sans_numero_des_reprises`,
// indépendante de la n° 205, en production depuis le 29/12/2026, 351, collée : supabase/schema/20261228216000_refus_sans_numero_des_reprises.sql). Hors de la
// n° 205, onze refus de quatre fonctions citaient encore le numéro de la reprise : la garde des factures reprises (deux), celle de
// leurs lignes (deux), le retrait d'un import de factures (quatre, dont l'avoir repris d'un autre import qui la crédite, nommé de
// même), l'encaissement (trois). Sous la n° 216, ils la nomment de même, par sa date d'émission et son montant TTC ; l'avoir et la
// facture DE L'APPLICATION que deux refus du retrait citent gardent leur numéro (la série du dossier, que la base pose).
//
// SON DRAPEAU, LEVÉ le 29/12/2026 au rangement (REFUSSANSREPRISE2-migration (A) ; refusSansNumeroDesReprises.test.ts le confronte à
// l'export, ses deux états éprouvés) : des
// onze, l'écran redit les trois de l'encaissement (encaissementsFactures.ts : la reprise qui mêle biens et services, l'encaissement
// daté d'avant la reprise, la pièce citée qui a reçu à plusieurs taux) ; il y met ce que `laRepriseDansSesRefus` dit de la facture
// selon le drapeau, son numéro baissé, comme hier. Les huit autres, aucun écran ne les redit : la garde refuse ce que l'écran ne
// tente pas, et le refus du retrait s'affiche tel que la base le rend.
export const REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE: boolean = true

/** Ce que ces onze refus lisent d'une facture reprise : son numéro hier (nul seulement d'un brouillon, que la base écrit
 *  « <NULL> »), sa date d'émission et son montant TTC sous la n° 216. */
export interface RepriseNommeeDansSesRefus {
  numero: string | null
  date_emission: string
  montant_ttc: number | null
}

/** Ce que ces refus mettent à la place de la facture reprise, selon l'état (sans valeur par défaut) : son numéro hier, sa date et
 *  son montant sous la n° 216, à l'octet de la base, l'expression de la n° 205. */
export function laRepriseDansSesRefus(facture: RepriseNommeeDansSesRefus, sansNumero: boolean): string {
  return sansNumero ? laFactureRepriseSansSonNumero(facture) : (facture.numero ?? '<NULL>')
}

/** La même, selon ce que la base porte : le drapeau de la n° 216. */
export function laRepriseDansSesRefusALaBase(facture: RepriseNommeeDansSesRefus): string {
  return laRepriseDansSesRefus(facture, REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE)
}

/**
 * Les onze refus que la n° 216 change, dans l'ordre de ses fonctions et de leurs corps : la fonction, une clé, et les rangs (à
 * partir de 0) parmi ses « % » de ce qui nomme une facture reprise (deux pour l'avoir repris qui crédite une facture d'un autre
 * import). Pour l'encaissement, la clé est celle du refus dans le module qui le redit (encaissementsDesReprises.ts,
 * recuParLaPieceCitee.ts). refusSansNumeroDesReprises.test.ts confronte la liste aux corps de la préparée et de la production.
 */
export const REFUS_DES_REPRISES_QUI_LES_NOMMENT = [
  { fonction: 'garder_factures_reprises', cle: 'suppression', rangs: [0] },
  { fonction: 'garder_factures_reprises', cle: 'modification', rangs: [0] },
  { fonction: 'garder_lignes_des_factures_reprises', cle: 'lignes_existantes', rangs: [0] },
  { fonction: 'garder_lignes_des_factures_reprises', cle: 'lignes_neuves', rangs: [0] },
  { fonction: 'retirer_import', cle: 'encaissement', rangs: [0] },
  { fonction: 'retirer_import', cle: 'avoir_de_l_application', rangs: [0] },
  { fonction: 'retirer_import', cle: 'avoir_repris_d_un_autre_import', rangs: [0, 1] },
  { fonction: 'retirer_import', cle: 'serie_continuee', rangs: [0] },
  { fonction: 'enregistrer_encaissement', cle: 'reprise_mixte', rangs: [0] },
  { fonction: 'enregistrer_encaissement', cle: 'avant_la_reprise', rangs: [0] },
  { fonction: 'enregistrer_encaissement', cle: 'reprise_piece_plusieurs_taux', rangs: [0] },
] as const

// LES DEUX REFUS DE L'AVOIR D'UNE FACTURE REPRISE (PATIENTSQL-Q6 (A) ; la préparée n° 217
// `refus_sans_numero_des_avoirs_de_reprise`, PAS APPLIQUÉE, indépendante des n° 205 et 216 :
// supabase/preparees/20261229217000_refus_sans_numero_des_avoirs_de_reprise.sql). Hors d'elles, deux refus d'`enregistrer_facture`
// citaient encore le numéro de la reprise que l'avoir corrige : elle mêle biens et services, et l'avoir se date d'avant la reprise
// des factures. Sous la n° 217, ils la nomment de même, par sa date d'émission et son montant TTC ; les autres refus de la fonction
// gardent les leurs (une facture qui peut être une reprise ou de l'application, un acompte, une finale).
//
// SON DRAPEAU, BAISSÉ tant que la préparée n'est pas en base (refusSansNumeroDesAvoirsDeReprise.test.ts le confronte à l'export) :
// la fenêtre d'un avoir redit les deux avant le clic (avoirDUneFactureReprise.ts, `refusDeLaReprise`, pour `refusAvoir` et sa copie
// de lib/acomptesDesFactures.ts) ; elle y met ce que `lAvoirDeRepriseDansSesRefus` dit de la facture selon le drapeau, son numéro
// baissé, comme hier.
export const REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE: boolean = false

/** Ce que la fenêtre d'un avoir met à la place de la facture reprise dans ces deux refus, selon l'état (sans valeur par défaut) :
 *  son numéro hier (rien quand il manque, comme l'écran le disait) ; sous la n° 217, sa date et son montant comme la base les
 *  compose (l'expression de la n° 205), le montant au format de l'application — celui que `messageErreur` donne au refus rendu
 *  (montantsDesRefus.ts), et celui du refus du plafond qui le suit dans la même fenêtre. */
export function lAvoirDeRepriseDansSesRefus(facture: RepriseNommeeDansSesRefus, sansNumero: boolean): string {
  return sansNumero ? montantsAuFormatDeLApplication(laFactureRepriseSansSonNumero(facture)) : (facture.numero ?? '')
}

/**
 * Les deux refus que la n° 217 change, dans l'ordre du corps d'`enregistrer_facture` : la fonction, la clé du refus dans le module
 * qui le redit (encaissementsDesReprises.ts, `REFUS_AVOIR_D_UNE_REPRISE`), et le rang (à partir de 0) parmi ses « % » de ce qui
 * nomme la facture reprise. refusSansNumeroDesAvoirsDeReprise.test.ts confronte la liste aux corps de la préparée et de la
 * production.
 */
export const REFUS_DES_AVOIRS_DE_REPRISE_QUI_LES_NOMMENT = [
  { fonction: 'enregistrer_facture', cle: 'avoir_reprise_mixte', rangs: [0] },
  { fonction: 'enregistrer_facture', cle: 'avoir_avant_la_reprise', rangs: [0] },
] as const

// LE REFUS DU PLAFOND D'UN AVOIR (PATIENTSQL-Q7 (A) ; la préparée n° 218 `refus_sans_numero_au_plafond_d_un_avoir`, PAS
// APPLIQUÉE, collée APRÈS la n° 217 dont elle reprend le corps :
// supabase/preparees/20261229218000_refus_sans_numero_au_plafond_d_un_avoir.sql). Hors des n° 205, 216 et 217, un refus
// d'`enregistrer_facture` citait encore le numéro de la reprise : « Cet avoir créditerait … : la facture … n'a plus que … à
// créditer. », qui nomme la facture que l'avoir crédite, reprise ou de l'application. Sous la n° 218, une facture reprise s'y
// nomme de même, par sa date d'émission et son montant TTC ; une facture de l'application garde son numéro (la série du dossier,
// que la base pose).
//
// SON DRAPEAU, BAISSÉ tant que la préparée n'est pas en base (refusSansNumeroAuPlafondDUnAvoir.test.ts le confronte à l'export) :
// la fenêtre d'un avoir redit ce refus avant le clic (`refusAvoir`, lib/factures.ts, et sa copie `refusDeLAvoir`,
// lib/acomptesDesFactures.ts) ; elle y met ce que `laFactureDuPlafondDUnAvoir` dit de la facture selon le drapeau, son numéro
// baissé, comme hier.
export const REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE: boolean = false

/** Ce que la fenêtre d'un avoir met à la place de la facture créditée dans le refus du plafond, selon l'état (sans valeur par
 *  défaut) : son numéro hier (rien quand il manque, comme l'écran le disait) ; sous la n° 218, une facture reprise par sa date et
 *  son montant comme la base les compose, au format de l'application (`lAvoirDeRepriseDansSesRefus`), une facture de l'application
 *  par son numéro, comme hier. */
export function laFactureDuPlafondDUnAvoir(facture: RepriseNommeeDansSesRefus & { statut: string }, sansNumero: boolean): string {
  return sansNumero && estUneFactureReprise(facture) ? lAvoirDeRepriseDansSesRefus(facture, true) : (facture.numero ?? '')
}
