import { libelleUnite, sansBlancsAuxBords } from './articles'
import { CATEGORIE_ENTREPRENEUR_INDIVIDUEL, categorieJuridique } from './categoriesJuridiques'
import { pourLEspace, type EspaceVentes } from './espaceVentes'
import { conditionsFigees, INDEMNITE_DE_RECOUVREMENT, mentionsImprimees, sirenDe, sirenValide, type MentionImprimee } from './factureCii'
import { estUneFactureReprise } from './facturesReprises'
import { formatMoney } from './format'
import type { LogoLu } from './logoDesFactures'
import { nomDeLEmetteur } from './nomDeLEmetteur'
import {
  denominationAbsente, mentionsAFiger, refusDeLaProvenance, refusDeLaValidationFigee, refusDesTextesDeLaFacture,
  type MentionsDeLOrigine, type MentionsFigees,
} from './mentionsFigees'
import { PHRASE_DE_RETARD, versEntreprise, type SaisieMentions } from './mentionsFacture'
import { versionCourante } from './parametresFacturation'
import { ibanParQuatre, libelleDuMoyen } from './parametresFacturationVue'
import type {
  ArticleExoneration, FactureEmise, FactureLigne, NatureArticle, ParametresFacturation, StatutTva, UniteArticle,
} from './types'

// LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN (espace client, étape A7b, ligne 51.5 ; la base : A7a, lib/mentionsFigees.ts ;
// HISTORIQUE.md, « LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — ESPACE CLIENT, A7B (LIGNE 51.5) »). Un module PUR : il ne lit
// rien en base, n'appelle personne, ne lit pas l'horloge. Il dit, pour le formulaire d'une facture, la fenêtre d'un avoir et
// l'aperçu qu'on imprime :
//   - ce qu'une ligne envoie de sa provenance (l'unité, la référence, la nature, l'article d'où elle vient) ;
//   - les refus neufs d'`enregistrer_facture`, dans son ordre, sur la saisie TELLE QU'ELLE PART — ceux de lib/mentionsFigees.ts,
//     jamais une règle recopiée —, et ce qui RETIENT la validation tant qu'une lecture qui la nourrit n'est pas revenue
//     entière ;
//   - ce que la validation figera et imprimera, en mots, pour la confirmation qui le NOMME (`mentionsAFiger`) ;
//   - ce que l'aperçu d'une facture qui a figé ses mentions imprime, tiré de SES colonnes seules, jamais d'une valeur relue
//     du dossier ni recalculée le jour de l'impression (`ceQueLaFactureImprime`).
// LE MANDAT DE FACTURATION (étape P4) : quand le CABINET valide, il émet la facture au nom et pour le compte de son client, et
// la base fige son nom (`mandataire_nom`). La facture l'imprime sous l'identité de l'émetteur — « Facture établie par <cabinet>
// au nom et pour le compte de <nom légal> », « Avoir établi par … » (BOI-TVA-DECLA-30-20-10-30, §200 et §210) —, et la
// confirmation de validation NOMME cette mention (`mentionDuMandat`). Le CII et ses copies ne la portent pas : la norme EN 16931
// n'a aucun champ « facturant », le mandat ne se transmet donc pas — il s'imprime seulement.
// Le CII lit les mêmes colonnes depuis A7c, et ses conditions de paiement viennent de la même fonction que celles du
// papier (`conditionsFigees`, lib/factureCii.ts).

// ── Le mandataire, tel que l'écran l'a lu ─────────────────────────────────────────────────────────────────────────────────
/**
 * Le nom du cabinet du dossier, tel que la base le fige (lib/mandataireLecture.ts) : lu, ou illisible avec son motif ; ou
 * `sans_mandat` sur le DOSSIER DU CABINET (ligne 47, LM2) : le cabinet y facture en son propre nom, la base n'y fige aucun
 * mandataire et y numérote dans la série du dossier (`enregistrer_facture`, `numerotation_suivante`, migration
 * `dossier_du_cabinet`) — la confirmation ne parle pas de mandat.
 */
export type LectureDuMandataire =
  | { etat: 'lu'; nom: string }
  | { etat: 'illisible'; motif: string }
  | { etat: 'sans_mandat' }

/**
 * La série où la base numérotera ce que le CABINET valide (A9a), dite comme l'« espace » que `serieDeLaValidation` et
 * `refusDeLaDateDEmission` attendent : celle du mandataire, sauf sur le dossier du cabinet (`sans_mandat`), où elle est celle
 * du dossier, comme pour le client (LM1 : `numerotation_suivante` n'y prend pas la série du mandataire). Tant que le
 * mandataire n'est pas lu, celle du mandataire — la date se juge alors comme hier, et la validation est retenue de toute façon.
 */
export function serieDeQuiValide(espace: 'cabinet' | 'client', mandataire: LectureDuMandataire | null): 'cabinet' | 'client' {
  return espace === 'cabinet' && mandataire?.etat !== 'sans_mandat' ? 'cabinet' : 'client'
}

/**
 * La série d'un avoir, en mots, selon la série de qui le valide (`serieDeQuiValide`) : le cabinet, mandataire, numérote ses
 * avoirs en MA<année>-, le client en A<année>- (`MODELES_PAR_DEFAUT`, A9a), sauf modèle de numérotation posé. Hier « série
 * "A" » pour tous, faux au cabinet (mes-ventes#1, relecture du 26/12/2026).
 */
export function serieDesAvoirsEnMots(serie: 'cabinet' | 'client'): string {
  return `sa propre série, ${serie === 'cabinet' ? 'MA' : 'A'}<année>- sauf modèle de numérotation posé, indépendante des factures`
}

/**
 * La mention du mandat, ou null sans mandataire (nul, ou fait de blancs : la base le fige tel quel, et « établie par  au nom… »
 * ne dit rien). `nomLegal` : le nom que la facture imprime pour l'émetteur. Un avoir dit « Avoir établi », une facture « Facture établie ».
 */
export function mentionDuMandat(mandataire: string | null | undefined, nomLegal: string | null, avoir: boolean): string | null {
  const par = sansBlancsAuxBords(mandataire ?? '')
  const pour = sansBlancsAuxBords(nomLegal ?? '')
  if (par === '' || pour === '') return null
  return `${avoir ? 'Avoir établi' : 'Facture établie'} par ${par} au nom et pour le compte de ${pour}`
}

// ── La provenance d'une ligne ────────────────────────────────────────────────────────────────────────────────────────
/** Ce que la ligne tient de sa provenance, en texte de champ : « » pour une valeur non choisie. */
export interface ProvenanceDeLigne {
  unite: UniteArticle | ''
  reference: string
  nature: NatureArticle | ''
}

export const PROVENANCE_VIDE: ProvenanceDeLigne = { unite: '', reference: '', nature: '' }

/** Ce qu'un article apporte à la ligne qu'il remplit : son unité, sa référence et sa nature, modifiables ensuite. */
export function provenanceDeLArticle(a: { unite: UniteArticle; reference: string | null; nature: NatureArticle }): ProvenanceDeLigne {
  return { unite: a.unite, reference: a.reference ?? '', nature: a.nature }
}

/** Ce qu'une ligne lue en base porte (un brouillon rouvert, la facture qu'un avoir crédite) ; rien pour une ligne d'avant. */
export function provenanceDeLaLigneLue(l: Pick<FactureLigne, 'unite' | 'reference' | 'nature'>): ProvenanceDeLigne {
  return { unite: l.unite ?? '', reference: l.reference ?? '', nature: l.nature ?? '' }
}

/** Les quatre clés neuves qu'une ligne envoie à `enregistrer_facture` : un champ vide part nul, la référence sans les blancs de ses bords. */
export interface ProvenanceQuiPart {
  unite: UniteArticle | null
  reference: string | null
  nature: NatureArticle | null
  article_id: string | null
}

export function provenanceQuiPart(p: ProvenanceDeLigne, articleId: string | null): ProvenanceQuiPart {
  const reference = sansBlancsAuxBords(p.reference)
  return { unite: p.unite || null, reference: reference === '' ? null : reference, nature: p.nature || null, article_id: articleId }
}

// ── Ce que la validation lit ─────────────────────────────────────────────────────────────────────────────────────────
// La ligne du dossier que `enregistrer_facture` lit dans la transaction qui valide (`select d.*`), dans les colonnes que les
// refus et ce qui se fige demandent. Une seule chaîne : le client de la base type la ligne d'après elle.
export const COLONNES_DE_L_IDENTITE = 'nom, siret, adresse, statut_tva, article_exoneration, numero_tva_attribue, denomination_imprimee, '
  + 'forme_juridique, capital, rcs_ville, mentions_identite'

// Chaque colonne LUE : une colonne absente d'une lecture n'est pas une colonne nulle, et la lecture la dit illisible.
export interface IdentiteDuDossier {
  // Le nom du dossier : l'émetteur que fige l'avoir d'une facture reprise (A8B-Q2), qui n'en porte aucun (étape A8c6).
  nom: string | null
  siret: string | null
  adresse: string | null
  statut_tva: StatutTva | null
  article_exoneration: ArticleExoneration | null
  numero_tva_attribue: boolean
  denomination_imprimee: string | null
  forme_juridique: string | null
  capital: number | null
  rcs_ville: string | null
  mentions_identite: string | null
}

/** Ce que la lecture a rendu (lib/mentionsFigeesLecture.ts) : le dossier et les versions des paramètres, LUS EN ENTIER. */
export type LectureDeLaValidation =
  | { etat: 'lu'; identite: IdentiteDuDossier; versions: readonly ParametresFacturation[] }
  | { etat: 'illisible'; motif: string }

/** Ce que l'écran a lu des articles et des contacts : la liste entière, ou rien (pas encore revenue, partielle, refusée). */
export interface ListesDuDossier {
  contacts: readonly { id: string }[] | null
  articles: readonly { id: string }[] | null
}

export interface SaisieAJuger {
  espace: EspaceVentes
  dossierId: string
  // `p_facture` et `p_lignes`, tels que l'écran les enverrait.
  facture: Record<string, unknown>
  lignes: readonly Record<string, unknown>[]
  // Le brouillon que l'appel modifie, tel qu'il a été lu ; null pour une facture neuve et pour un avoir.
  brouillon: FactureEmise | null
  // Pour un avoir, la facture qu'il corrige ; null pour une facture.
  origine: FactureEmise | null
  listes: ListesDuDossier
  // Null tant que la lecture n'est pas revenue.
  lecture: LectureDeLaValidation | null
  // Le nom du cabinet du dossier, tel que la base le fige pour une validation du CABINET (P4) ; null tant que la lecture n'est
  // pas revenue. Obligatoire, sans valeur par défaut : un écran qui l'oublierait ne compile pas. Dans l'espace du client, la
  // base ne fige aucun mandataire : la valeur passée n'y est pas lue (on passe null).
  mandataire: LectureDuMandataire | null
}

export interface JugementDesMentions {
  // Ce qui refuse l'enregistrement, brouillon compris : la provenance, puis un IBAN dans un texte.
  refusDeLEnregistrement: string | null
  // Ce qui RETIENT la validation : une lecture qui la nourrit n'est pas revenue entière. La validation n'est pas offerte.
  retenue: string | null
  // Le motif de la base derrière une retenue d'une lecture illisible, pour l'INFOBULLE : au client, il ne s'écrit pas dans la phrase
  // (PRAT-Q1 (A), 02/12/2026 : « permission denied for table … », « la colonne … n'a pas été rendue ») ; au cabinet, il y est aussi.
  motifDeLaRetenue: string | null
  // Le premier refus neuf de la validation (lib/mentionsFigees.ts, `refusDeLaValidationFigee`).
  refusDeLaValidation: string | null
  // Ce que la validation figerait ; null tant qu'on ne le sait pas.
  mentions: MentionsFigees | null
  // Ce que le cabinet valide encore, et qu'on lui dit : une identité sans forme, une facture sans dénomination.
  avis: string[]
}

/**
 * Le dossier a-t-il des paramètres de facturation en vigueur, d'après une lecture revenue ENTIÈRE ? (A7B-Q2 : la mention
 * légale qu'une facture neuve propose n'en garde alors que la TVA.) Faux tant qu'on ne le sait pas : une lecture pas
 * revenue, illisible, des versions qui ne forment pas une suite — la phrase d'hier se propose.
 */
export function parametresEnVigueur(lecture: LectureDeLaValidation | null, dossierId: string): boolean {
  if (lecture === null || lecture.etat !== 'lu') return false
  const courante = versionCourante(lecture.versions, dossierId)
  return courante !== null && courante !== 'rompue'
}

/** Le texte des pénalités de retard des paramètres en vigueur, d'après une lecture revenue entière ; nul sans lui. */
function penalitesEnVigueur(lecture: LectureDeLaValidation | null, dossierId: string): string | null {
  if (lecture === null || lecture.etat !== 'lu') return null
  const courante = versionCourante(lecture.versions, dossierId)
  if (courante === null || courante === 'rompue') return null
  const texte = courante.penalites?.trim() ?? ''
  return texte === '' ? null : texte
}

/**
 * LA PHRASE DE RETARD EST-ELLE INUTILE DANS LA MENTION PROPOSÉE ? (A7B-Q2, relue le 31/10/2026 après une relecture ;
 * FACT-Q1 (B), réponse du cabinet du 27/11/2026.) Un particulier (`non_assujetti`) : toujours — les pénalités de trois fois
 * le taux d'intérêt légal et l'indemnité forfaitaire de 40 € sont celles des professionnels entre eux (C. com., art. L441-10,
 * II, et D441-5), et la lui proposer, quand le dossier n'a pas encore de paramètres, lui écrivait une dette qu'il ne doit
 * pas ; qu'importe donc la lecture des paramètres, revenue ou non. Pour un professionnel, les paramètres en vigueur ne
 * disent les conditions de retard que de leur texte des pénalités (`ceQueLaFactureImprime` : un assujetti ou un organisme
 * public, `penalites` figées) : sans ce texte, une facture à une entreprise n'imprimerait aucun taux (C. com., art. L441-9,
 * I). Vrai alors : des paramètres en vigueur avec leur texte des pénalités. Faux sinon — et pour un client « à préciser »
 * ou établi hors de France : on ne sait pas, la phrase d'hier reste. La mention reste modifiable, et la garde de la base
 * n'exige que la mention de TVA.
 */
export function sansPhraseDeRetard(
  lecture: LectureDeLaValidation | null, dossierId: string, typeClient: SaisieMentions['typeClient'],
): boolean {
  if (typeClient === 'non_assujetti') return true
  if (!parametresEnVigueur(lecture, dossierId)) return false
  return versEntreprise(typeClient) && penalitesEnVigueur(lecture, dossierId) !== null
}

/**
 * LA MENTION PROPOSÉE À L'AVOIR (FACT-Q4 (A), réponse du cabinet du 27/11/2026). L'avoir recopie la mention légale de sa
 * facture ; quand son client est un PARTICULIER, sans la phrase des pénalités et de l'indemnité de 40 € — la règle même de
 * FACT-Q1 (`sansPhraseDeRetard`, ici sans les paramètres : pour un particulier elle ne les lit pas, et pour un professionnel
 * l'avoir garde la mention de sa facture telle qu'elle est, comme hier). Seule la phrase telle que l'application la propose
 * (`PHRASE_DE_RETARD`) se retire, avec la ligne qu'elle laisse vide : un texte écrit à la main reste, et la mention de TVA,
 * que la base exige au caractère près, n'est pas touchée. La mention reste modifiable ; la garde de la base et son refus dit
 * avant le clic ne changent pas.
 */
export function mentionDeLAvoirProposee(
  mentionDeLaFacture: string | null, typeClient: SaisieMentions['typeClient'] | null, dossierId: string,
): string {
  const mention = mentionDeLaFacture ?? ''
  if (typeClient === null || !sansPhraseDeRetard(null, dossierId, typeClient) || !mention.includes(PHRASE_DE_RETARD)) return mention
  return mention.split('\n')
    .flatMap((ligne) => {
      if (!ligne.includes(PHRASE_DE_RETARD)) return [ligne]
      const reste = ligne.split(PHRASE_DE_RETARD).join('').trim()
      return reste === '' ? [] : [reste]
    })
    .join('\n')
}

/**
 * LE REFUS D'UNE FACTURE À UNE ENTREPRISE QUI NE DIRAIT AUCUN TAUX DE PÉNALITÉS (C. com., art. L441-9, I ; relecture du
 * 31/10/2026) : une facture validée ne se corrige que par un avoir. Un professionnel (assujetti, organisme public), ni le
 * texte des pénalités des paramètres en vigueur — que la facture figée imprimera —, ni un mot des pénalités dans ses
 * mentions légales : la validation se refuse, le brouillon reste enregistrable. Un particulier, un client « à préciser »
 * ou hors de France : rien.
 */
export function refusSansPenalites(
  lecture: LectureDeLaValidation | null, dossierId: string, typeClient: SaisieMentions['typeClient'], mentionsLegales: string,
): string | null {
  if (!versEntreprise(typeClient)) return null
  if (penalitesEnVigueur(lecture, dossierId) !== null) return null
  if (/p[ée]nalit/i.test(mentionsLegales)) return null
  return REFUS_SANS_PENALITES
}

export const REFUS_SANS_PENALITES = 'Une facture à une entreprise dit le taux des pénalités de retard (code de commerce, art. '
  + 'L441-9) : ajoutez-le aux mentions légales, ou aux paramètres de facturation du dossier, avant de la valider.'

export const RETENUE_EN_LECTURE = 'Ce que la validation figera (l’identité du dossier, ses paramètres de facturation) est en cours de '
  + 'lecture : la validation attend la réponse.'

// Le motif null : la phrase sans lui, celle du client, qui le lit en infobulle (PRAT-Q1 (A), 02/12/2026).
export function retenueIllisible(motif: string | null): string {
  return `Ce que la validation figera n’a pas pu être lu entier${motif === null ? '' : ` (${motif})`} : la validation n’est pas offerte, `
    + 'le brouillon s’enregistre. Rouvrez la facture pour relire.'
}

export const RETENUE_MANDATAIRE_EN_LECTURE = 'Le nom du cabinet, que la facture imprimera comme celui qui l’établit au nom et pour le compte '
  + 'du client, est en cours de lecture : la validation attend la réponse.'

export function retenueMandataireIllisible(motif: string): string {
  return `Le nom du cabinet, que la facture imprimera comme celui qui l’établit, n’a pas pu être lu (${motif}) : la validation n’est pas `
    + 'offerte, le brouillon s’enregistre. Rouvrez la facture pour relire.'
}

export const RETENUE_MANDATAIRE_VIDE = 'Le nom du cabinet est vide : la facture ne pourrait pas dire qui l’établit au nom et pour le '
  + 'compte du client, et la validation n’est pas offerte.'

export const RETENUE_CHAINE_ROMPUE = 'Les versions des paramètres de facturation lues ne forment pas une suite : on ne sait pas laquelle '
  + 'la facture figerait, et la validation n’est pas offerte.'

const RETENUE_LISTES = 'La provenance de la facture (le client ou un article d’où elle vient) ne se juge que sur la liste entière des '
  + 'clients et des articles, qui n’est pas lue : rien ne s’enregistre d’ici. Rouvrez la facture pour les relire.'

const ids = (l: readonly { id: string }[]) => l.map((x) => x.id)
const valeurNonNulle = (v: unknown) => v !== undefined && v !== null

/**
 * Le jugement de la saisie : les refus neufs d'`enregistrer_facture` dans son ordre (la provenance, un IBAN dans un texte ;
 * puis, à la validation, les refus de la validation figée), ce qui retient la validation, ce qu'elle figerait. Les refus
 * d'hier (le nom du client, les lignes, la TVA, les mentions de la facture électronique) passent avant, et ceux de la
 * source de la vente après, chez l'appelant.
 */
export function jugementDesMentions(s: SaisieAJuger): JugementDesMentions {
  const avoir = s.origine !== null
  const jugement: JugementDesMentions = {
    refusDeLEnregistrement: null, retenue: null, motifDeLaRetenue: null, refusDeLaValidation: null, mentions: null, avis: [],
  }
  const dire = (t: string) => pourLEspace(s.espace, t)

  // La provenance ne se juge que sur des listes ENTIÈRES ; une saisie qui ne nomme ni contact ni article n'en demande aucune.
  const nommeUnContact = !avoir && valeurNonNulle(s.facture.contact_id)
  const nommeUnArticle = s.lignes.some((l) => valeurNonNulle(l.article_id))
  if ((nommeUnContact && s.listes.contacts === null) || (nommeUnArticle && s.listes.articles === null)) {
    jugement.refusDeLEnregistrement = dire(RETENUE_LISTES)
    jugement.retenue = jugement.refusDeLEnregistrement
    return jugement
  }
  const provenance = refusDeLaProvenance({
    avoir, facture: s.facture, lignes: s.lignes,
    contactsDuDossier: ids(s.listes.contacts ?? []), articlesDuDossier: ids(s.listes.articles ?? []),
  })
  const textes = provenance ?? refusDesTextesDeLaFacture({ avoir, facture: s.facture, lignes: s.lignes, brouillon: s.brouillon })
  if (textes) {
    jugement.refusDeLEnregistrement = dire(textes.message)
    return jugement
  }

  // La validation : ce qu'elle lit doit être revenu, entier.
  if (s.lecture === null) { jugement.retenue = dire(RETENUE_EN_LECTURE); return jugement }
  if (s.lecture.etat === 'illisible') {
    jugement.retenue = dire(retenueIllisible(s.espace === 'cabinet' ? s.lecture.motif : null))
    jugement.motifDeLaRetenue = s.lecture.motif
    return jugement
  }
  const { identite, versions } = s.lecture
  // Le mandataire : le nom du cabinet, que la base lit en validant ; jamais deviné ni remplacé par un mot générique. Le client
  // « Ventes » n'en a pas (la base le laisse nul).
  let mandataire: string | null = null
  if (s.espace === 'cabinet') {
    if (s.mandataire === null) { jugement.retenue = dire(RETENUE_MANDATAIRE_EN_LECTURE); return jugement }
    if (s.mandataire.etat === 'illisible') { jugement.retenue = dire(retenueMandataireIllisible(s.mandataire.motif)); return jugement }
    // Le dossier du cabinet (LM2) : la base n'y fige aucun mandataire — la confirmation ne nomme aucun mandat.
    if (s.mandataire.etat === 'lu') {
      if (sansBlancsAuxBords(s.mandataire.nom) === '') { jugement.retenue = dire(RETENUE_MANDATAIRE_VIDE); return jugement }
      mandataire = s.mandataire.nom
    }
  }
  const courante = versionCourante(versions, s.dossierId)
  const origine: MentionsDeLOrigine | null = s.origine
  const mentions = mentionsAFiger({
    dossierId: s.dossierId,
    // Le SIRET que la facture portera : celui de la saisie ; pour un avoir, celui de sa facture, qu'il recopie — d'une facture
    // reprise, celui du dossier (`emetteurDeLAvoir`).
    emetteurSiret: s.origine !== null ? emetteurDeLAvoir(s.origine, identite).siret : texteOuNul(s.facture.emetteur_siret),
    origine,
    dossier: identite,
    versions,
    mandataire,
  })
  if (courante === 'rompue' || mentions === 'rompue') { jugement.retenue = dire(RETENUE_CHAINE_ROMPUE); return jugement }

  const reprise = origine !== null && origine.mentions_figees === true
  // Le contact que la facture garde : la saisie le nomme toujours (une clé posée, nulle ou non) ; un avoir prend celui de sa facture.
  const contactGarde = avoir ? s.origine?.contact_id ?? null : texteOuNul(s.facture.contact_id)
  if (contactGarde !== null && s.listes.contacts === null) {
    jugement.retenue = dire(RETENUE_LISTES)
    return jugement
  }
  const refus = refusDeLaValidationFigee({
    contactGarde,
    contactsDuDossier: ids(s.listes.contacts ?? []),
    formeJuridique: mentions.forme_juridique,
    denomination: mentions.denomination_imprimee,
    rcsVille: mentions.rcs_ville,
    mentionsIdentite: mentions.mentions_identite,
    cabinet: s.espace === 'cabinet',
    avoir,
    reprise,
    emetteurSiret: texteOuNul(s.facture.emetteur_siret),
    emetteurAdresse: texteOuNul(s.facture.emetteur_adresse),
    dossierSiret: identite.siret,
    dossierAdresse: identite.adresse,
    parametres: courante,
  })
  jugement.mentions = mentions
  if (refus) {
    jugement.refusDeLaValidation = dire(refus.message)
    return jugement
  }
  // Ce que le cabinet valide encore, et qu'il ne validerait pas depuis l'espace du client (A7-Q1, A7Q-Q1) : dit avant le clic.
  if (s.espace === 'cabinet' && !reprise) {
    if (mentions.forme_juridique === null) jugement.avis.push(AVIS_SANS_FORME)
    if (denominationAbsente(mentions.denomination_imprimee)) jugement.avis.push(avisSansDenomination(nomDeRepli(s, identite)))
  }
  return jugement
}

const texteOuNul = (v: unknown): string | null => (typeof v === 'string' ? v : null)

// Le nom que la facture imprime faute de dénomination : celui qu'elle porte (`emetteur_nom`), pour un avoir celui qu'il fige.
function nomDeRepli(s: SaisieAJuger, identite: IdentiteDuDossier): string | null {
  return s.origine !== null ? emetteurDeLAvoir(s.origine, identite).nom : texteOuNul(s.facture.emetteur_nom)
}

/**
 * L'ÉMETTEUR QUE L'AVOIR FIGE, comme `enregistrer_facture` le pose : celui de la facture qu'il corrige ; d'une facture REPRISE
 * de l'ancien logiciel, qui n'en porte aucun (son original vit dans l'ancien logiciel), celui du dossier — son nom, son
 * SIRET, son adresse —, lu dans la transaction qui valide (A8B-Q2, étape A8c6), jamais sur la reprise. L'avoir validé
 * l'imprime ensuite de ses propres colonnes (`ceQueLaFactureImprime`).
 */
export function emetteurDeLAvoir(
  origine: Pick<FactureEmise, 'statut' | 'emetteur_nom' | 'emetteur_siret' | 'emetteur_adresse'>,
  identite: Pick<IdentiteDuDossier, 'nom' | 'siret' | 'adresse'>,
): { nom: string | null; siret: string | null; adresse: string | null } {
  if (estUneFactureReprise(origine)) return { nom: identite.nom, siret: identite.siret, adresse: identite.adresse }
  return { nom: origine.emetteur_nom, siret: origine.emetteur_siret, adresse: origine.emetteur_adresse }
}

export const AVIS_SANS_FORME = 'La forme juridique du dossier n’est pas renseignée (onglet Informations, « Identité du dossier ») : la '
  + 'facture figera une identité sans forme. Le cabinet la valide encore ; un accès « Ventes » ne la validerait pas.'

export function avisSansDenomination(nom: string | null): string {
  return 'La dénomination du dossier n’est pas renseignée (onglet Informations, « Identité du dossier ») : la facture imprimera '
    + (nom ? `le nom « ${nom} » qu’elle porte.` : 'le nom qu’elle porte.')
    + ' Le cabinet la valide encore ; un accès « Ventes » ne la validerait pas.'
}

// ── La confirmation : ce que la facture figera et imprimera ─────────────────────────────────────────────────────────
// Le nom légal : la dénomination figée, sinon le nom que la facture porte.
const nomLegal = (denomination: string | null | undefined, nom: string | null): string | null =>
  denomination != null && !denominationAbsente(denomination) ? denomination : nom

export const AUCUN_RIB_CONFIRME = 'aucun RIB confirmé : la facture n’en imprimera pas'

/**
 * Ce que la validation figera et imprimera, une phrase par mention, dans l'ordre du papier : le nom légal (avec « EI »),
 * l'identité, le numéro de TVA, la mention du mandat quand le cabinet valide (P4), les conditions de paiement, le RIB CONFIRMÉ
 * (ou qu'il n'y en a pas), le logo. `nom` : celui que la facture imprime faute de dénomination.
 */
export function ceQueLaValidationFigera(m: MentionsFigees, nom: string | null, avoir = false): string[] {
  const phrases: string[] = []
  phrases.push(m.denomination_imprimee != null && !denominationAbsente(m.denomination_imprimee)
    ? `le nom « ${m.denomination_imprimee} »`
    : `aucune dénomination : le nom « ${nom ?? ''} » que la facture porte`)
  const identite = [formeEtCapital(m.forme_juridique, m.capital), m.rcs_ville ? `RCS ${m.rcs_ville}` : null, m.mentions_identite]
    .filter((x): x is string => x != null && x !== '')
  if (identite.length > 0) phrases.push(`l’identité : ${identite.join(' ; ').replace(/\s*\n\s*/g, ' ')}`)
  phrases.push(m.numero_tva_imprime ? `le numéro de TVA ${m.numero_tva_imprime}` : 'aucun numéro de TVA')
  const mandat = mentionDuMandat(m.mandataire_nom, nomLegal(m.denomination_imprimee, nom), avoir)
  if (mandat !== null) phrases.push(`la mention « ${mandat} »`)
  if (m.parametres_id === null) {
    phrases.push('aucun paramètre de facturation : ni conditions de paiement, ni RIB, ni logo')
    return phrases
  }
  const conditions = [
    m.moyen_prefere ? `moyen préféré : ${libelleDuMoyen(m.moyen_prefere).toLowerCase()}` : null,
    m.escompte ? `escompte : « ${m.escompte} »` : null,
    m.penalites ? `pénalités : « ${m.penalites} »` : null,
  ].filter((x): x is string => x !== null)
  phrases.push(conditions.length > 0 ? `les conditions de paiement (${conditions.join(' ; ')})` : 'aucune condition de paiement')
  phrases.push(m.iban_imprime
    ? `le RIB ${ibanParQuatre(m.iban_imprime)}${m.bic_imprime ? `, BIC ${m.bic_imprime}` : ''}${m.titulaire_imprime ? `, au nom de ${m.titulaire_imprime}` : ''}`
    : AUCUN_RIB_CONFIRME)
  if (m.mentions_complementaires) phrases.push('les mentions complémentaires des paramètres')
  if (m.pied_de_page) phrases.push('le pied de page des paramètres')
  phrases.push(m.logo_chemin ? 'le logo des paramètres' : 'aucun logo')
  return phrases
}

/** La confirmation entière : l'en-tête, puis une mention par ligne. */
export function confirmationDesMentions(m: MentionsFigees, nom: string | null, avoir: boolean): string {
  const quoi = avoir ? 'Validé, l’avoir figera et imprimera' : 'Validée, la facture figera et imprimera'
  return `${quoi} :\n${ceQueLaValidationFigera(m, nom, avoir).map((p) => `– ${p}`).join('\n')}`
}

// ── Ce que l'aperçu imprime d'une facture qui a figé ses mentions ────────────────────────────────────────────────────
/**
 * La forme juridique sous son libellé de l'INSEE, son capital à sa suite ; null sans forme ni capital. Rien pour un
 * entrepreneur individuel (A7B-Q1, réponse du cabinet du 30/10/2026) : son nom porte déjà « EI » (C. com., art. R526-27),
 * que « Entrepreneur individuel » redirait dessous ; il n'a pas de capital.
 */
export function formeEtCapital(forme: string | null, capital: number | null): string | null {
  if (forme === CATEGORIE_ENTREPRENEUR_INDIVIDUEL) return null
  const libelle = forme === null ? null : categorieJuridique(forme)?.libelle ?? forme
  const auCapital = capital === null ? null : `au capital de ${formatMoney(capital)}`
  if (libelle && auCapital) return `${libelle} ${auCapital}`
  return libelle ?? (auCapital ? `Société ${auCapital}` : null)
}

// L'indemnité forfaitaire pour frais de recouvrement (C. com., art. D441-5) : elle vit dans le bloc du CII depuis A7c, qui
// compose les conditions de paiement pour le papier et pour le fichier (`conditionsFigees`).
export { INDEMNITE_DE_RECOUVREMENT }

export interface ImpressionFigee {
  // Le nom légal : la dénomination figée, sinon le nom que la facture porte.
  nom: string | null
  // La mention du mandat (P4), sous l'identité de l'émetteur ; null quand le cabinet n'a pas validé (aucun mandataire figé).
  mandat: string | null
  // L'identité, une ligne chacune : la forme et le capital, le RCS et sa ville, les autres mentions.
  identite: string[]
  numeroTva: string | null
  // Les conditions de paiement, dans l'ordre du papier.
  conditions: string[]
  rib: { iban: string; bic: string | null; titulaire: string | null } | null
  complementaires: string | null
  piedDePage: string | null
  logo: { chemin: string; empreinte: string } | null
  // Les mentions de la facture électronique, le numéro d'engagement compris pour tout acheteur.
  mentions: MentionImprimee[]
}

/** La mention légale dit-elle l'indemnité forfaitaire de 40 € (C. com., art. D441-5) ? Les mots « indemnité forfaitaire » et
 *  le montant de 40 €, en chiffres, dans le même texte. */
export function indemniteDejaDite(mentionsLegales: string | null | undefined): boolean {
  if (typeof mentionsLegales !== 'string') return false
  return /indemnit[ée]s?\s+forfaitaires?/i.test(mentionsLegales) && /(^|[^\d,.])40(?:[,.]00)?\s*(€|euros?\b)/i.test(mentionsLegales)
}

const SIREN_LISIBLE = (siren: string) => siren.replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

/**
 * Ce qu'une facture qui a FIGÉ ses mentions imprime, de ses seules colonnes : rien n'est relu du dossier, rien n'est
 * recalculé (le numéro de TVA est celui que la base a écrit). Null pour une facture d'avant (`mentions_figees` faux ou
 * absent) : elle s'imprime comme hier.
 */
export function ceQueLaFactureImprime(f: FactureEmise): ImpressionFigee | null {
  if (f.mentions_figees !== true) return null
  const siren = sirenDe(f.emetteur_siret)
  const rcs = f.rcs_ville ? `RCS ${f.rcs_ville}${sirenValide(siren) ? ` ${SIREN_LISIBLE(siren)}` : ''}` : null
  const identite = [formeEtCapital(f.forme_juridique ?? null, f.capital ?? null), rcs, f.mentions_identite ?? null]
    .filter((x): x is string => x != null && x !== '')
  // Les conditions de paiement, composées par la fonction que le CII emploie (A7c) : le papier et le fichier disent le même
  // texte, dans l'ordre du papier.
  const c = conditionsFigees(f)
  // L'indemnité de 40 €, une fois sur le papier (DEMO10, 04/12/2026) : quand la mention légale figée la dit déjà — la phrase
  // que le formulaire PROPOSE à une entreprise sans le texte des pénalités des paramètres (`PHRASE_DE_RETARD`, FACT-Q1), ou un
  // texte écrit à la main —, la ligne des conditions la répétait juste au-dessus de la mention. Le CII garde ses conditions
  // telles quelles (`conditionsFigees`) : seul le papier, qui imprime la mention à la suite, s'en passe.
  const indemnite = indemniteDejaDite(f.mentions_legales) ? null : c.indemnite
  const conditions = [c.moyen, c.escompte, c.penalites, indemnite].filter((x): x is string => x !== null)
  const mentions = mentionsImprimees(f)
  // Le numéro d'engagement (BT-13 ; C. com., art. L441-9, I : le bon de commande de l'acheteur) s'imprime pour tout acheteur
  // depuis A7a ; `mentionsImprimees` ne le dit que d'un organisme public, avec le code service, qui lui reste réservé. Pour
  // un autre acheteur, c'est le numéro du bon de commande qu'il a établi (A7B-Q3 : le formulaire l'offre à l'entreprise),
  // et il s'imprime sous ce nom ; aucune facture figée d'avant A7B-Q3 n'en porte, le formulaire ne l'offrant pas.
  if (f.type_client !== 'organisme_public' && f.numero_engagement) {
    mentions.push({ libelle: 'Bon de commande', texte: f.numero_engagement })
  }
  // Le nom légal, par la règle que l'e-mail de la facture suit aussi (lib/nomDeLEmetteur.ts, FACT-Q2).
  const nom = nomDeLEmetteur(f)
  return {
    nom,
    mandat: mentionDuMandat(f.mandataire_nom, nom, f.type === 'avoir'),
    identite,
    numeroTva: f.numero_tva_imprime ?? null,
    conditions,
    rib: f.iban_imprime ? { iban: ibanParQuatre(f.iban_imprime), bic: f.bic_imprime ?? null, titulaire: f.titulaire_imprime ?? null } : null,
    complementaires: f.mentions_complementaires ?? null,
    piedDePage: f.pied_de_page ?? null,
    logo: f.logo_chemin && f.logo_sha256 ? { chemin: f.logo_chemin, empreinte: f.logo_sha256 } : null,
    mentions,
  }
}

// Un taux se lit « 5,5 % » sur une facture française — virgule décimale — et ne se coupe pas de son « % » : l'espace est
// insécable, sans quoi « 0 % » passait sur deux lignes dans une colonne étroite. Même écriture que `refusTauxPositif`. La
// facture et le devis imprimés l'écrivent par cette seule fonction.
export const tauxImprime = (taux: number) => `${String(taux).replace('.', ',')}\u00a0%`

/** L'unité d'une ligne, sous son libellé ; vide pour une ligne qui n'en porte pas. */
export function uniteImprimee(l: Pick<FactureLigne, 'unite'>): string {
  return l.unite ? libelleUnite(l.unite) : ''
}

/** Ce que l'écran (jamais le papier) dit d'une facture validée avant que les factures figent leurs mentions. */
export const FACTURE_D_AVANT = 'Cette facture a été validée avant que les factures figent leurs mentions : elle s’imprime comme '
  + 'elle s’est toujours imprimée, et son numéro de TVA se calcule du statut de TVA d’aujourd’hui.'

// ── Le logo figé ─────────────────────────────────────────────────────────────────────────────────────────────────────
// L'aperçu ne montre le logo qu'APRÈS avoir recalculé l'empreinte du fichier rendu et l'avoir trouvée égale à celle que la
// facture a figée (lib/logoDesFacturesLecture.ts) : un fichier qui ne la rend pas ne s'affiche pas — ni à l'écran, ni sur le
// papier —, et l'écran (jamais le papier) dit pourquoi.
export const LOGO_EN_LECTURE = 'Le logo que la facture a figé est en cours de lecture : il s’imprimera une fois son empreinte vérifiée.'

/**
 * Pourquoi le logo figé ne s'imprime pas ; null quand son fichier est vérifié. Au client, le motif du stockage sort de la
 * phrase (l'écran le met en infobulle, `motifDuLogoNonImprime`) ; au cabinet, rien ne change (PRAT-Q1 (A), 02/12/2026).
 */
export function logoNonImprime(lu: LogoLu, espace: 'cabinet' | 'client'): string | null {
  switch (lu.etat) {
    case 'verifie':
      return null
    case 'absent':
      return 'Le fichier du logo que la facture a figé n’est pas (ou plus) rendu par le stockage : il ne s’imprime pas.'
    case 'refuse':
      return `Le stockage n’a pas rendu le fichier du logo que la facture a figé${espace === 'cabinet' ? ` (${lu.motif})` : ''} : il ne s’imprime pas.`
    case 'illisible':
      return 'Le fichier du logo a été rendu, mais il n’a pas pu être lu comme une image PNG ou JPEG : il ne s’imprime pas.'
    case 'autre_empreinte':
      return 'Le fichier rendu n’est pas le logo que la facture a figé (son empreinte diffère) : il ne s’imprime pas.'
  }
}

/** Le motif du stockage d'un logo refusé, pour l'infobulle ; null pour tout autre état. */
export function motifDuLogoNonImprime(lu: LogoLu): string | null {
  return lu.etat === 'refuse' ? lu.motif : null
}
