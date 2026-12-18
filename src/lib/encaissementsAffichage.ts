import {
  echeanceDeDeclaration, encaissementsDeclares, obligationEncaissee, paireNonDeclaree, refusDeclaration, resteAEncaisser, ttcParTaux,
  type DeclarationLue, type EncaissementPourContrePassation, type EncaissementLu, type EvenementSuperpdpLu,
  type FacturePourEncaissement, type FacturePourObligation, type LigneDeFacture, type PartLue, type PartProposee,
  type StatutPlateformeLu, type TransmissionPourDeclaration,
} from './encaissementsFactures'
import { lireLaSaisie, MONTANT_POSITIF, PRIX_POSITIF } from './saisieDecimale'
import { formatMoney } from './format'
import type { FactureEmise, StatutTva } from './types'

// CE QUE L'ÉCRAN DES ENCAISSEMENTS DIT D'UNE FACTURE ÉMISE (ligne 28.5, étape d3), sans rien lire : la pastille de
// l'onglet Factures, et la saisie d'un montant. Le jugement — l'obligation, le reste, les refus — reste celui du module
// d2 (encaissementsFactures.ts) : ce fichier ne fait que le mettre en mots.

export interface PastilleEncaissement {
  libelle: string
  /** Une classe de pastille d'index.css. */
  classe: 'badge-ok' | 'badge-warning' | 'badge-neutral' | 'badge-danger'
}

/**
 * La pastille d'encaissement d'une facture de l'onglet Factures, selon `resteAEncaisser` : « Encaissée », « Encaissée
 * en partie — 600,00 € sur 1 200,00 € » ou « À encaisser ». Rien pour un brouillon ou un avoir.
 *
 * ENC-Q1 (A), réponse du cabinet du 04/12/2026 : la pastille dit un FAIT — reste-t-il de l'argent à recevoir ? —, séparé de
 * l'obligation de le déclarer (la pastille de déclaration, plus bas, ne change pas). Elle parle donc sur TOUTE facture
 * validée, même quand le statut « Encaissée » est sans objet (un particulier, une livraison de biens, un dossier exonéré) :
 * un praticien de santé suit ce qu'il lui reste à encaisser. Ses AVOIRS VALIDÉS se déduisent de ce qu'elle attend
 * (`facture_origine_id`, leurs lignes lues avec les siennes, le sens du document : un avoir en positif, `ttcParTaux`) ;
 * une facture que ses avoirs couvrent entièrement n'attend plus rien, et se tait.
 *
 * Les listes sont celles du dossier, LUES EN ENTIER — l'appelant qui ne les a pas toutes n'en affiche aucune : une
 * liste d'encaissements tronquée ferait dire « À encaisser » d'une facture payée, une liste de factures tronquée y
 * oublierait un avoir.
 */
export function pastilleEncaissement(
  facture: FacturePourEncaissement,
  lignes: readonly LigneDeFacture[],
  encaissements: readonly EncaissementLu[],
  parts: readonly PartLue[],
  factures: readonly AvoirDUneFacture[],
): PastilleEncaissement | null {
  if (facture.statut !== 'validee' || facture.type !== 'facture') return null
  const r = resteAEncaisser({ facture, lignes, encaissements, parts })
  const credite = factures
    .filter((a) => a.type === 'avoir' && a.statut === 'validee' && a.facture_origine_id === facture.id)
    .reduce((total, a) => total + ttcParTaux(a, lignes).reduce((s, t) => s + t.ttcCentimes, 0), 0)
  const attenduCentimes = r.ttcCentimes - credite
  // Une facture validée sans ligne lue n'a rien à encaisser qu'on sache dire ; une que ses avoirs couvrent n'attend rien.
  if (attenduCentimes <= 0) return null
  if (r.encaisseCentimes <= 0) return { libelle: 'À encaisser', classe: 'badge-neutral' }
  if (r.encaisseCentimes >= attenduCentimes) return { libelle: 'Encaissée', classe: 'badge-ok' }
  return {
    libelle: `Encaissée en partie — ${formatMoney(r.encaisseCentimes / 100)} sur ${formatMoney(attenduCentimes / 100)}`,
    classe: 'badge-warning',
  }
}

/** Ce que la pastille lit d'une facture du dossier pour y reconnaître un avoir validé de la facture jugée. */
export type AvoirDUneFacture = Pick<FactureEmise, 'id' | 'type' | 'statut' | 'facture_origine_id'>

/**
 * La pastille de DÉCLARATION d'une facture de l'onglet Factures (ligne 28.5, étape d4) : « À déclarer » quand un
 * encaissement — ou une contre-passation — qui compte n'est pas déclaré, « Déclaration en retard » quand l'échéance de
 * l'un d'eux est passée au jour de Paris (`aujourdHui`). Une SECONDE pastille, à côté de celle de l'encaissement : l'une
 * dit un fait (ce que le client a payé), qui vaut quelle que soit l'obligation ; l'autre une obligation envers
 * l'administration, qui ne vaut que lorsqu'elle est DUE. Les fondre ferait porter deux statuts à une couleur — une facture
 * « Encaissée » peut avoir une déclaration en retard.
 *
 * Rien quand l'obligation n'est pas due : facultative, rien n'est en retard ni exigé, et la fenêtre dit ce qui se
 * déclare ; sans objet, à préciser ou refusée, rien ne se déclare d'ici. Un encaissement compte « à déclarer » quand la
 * base inscrirait sa déclaration (`refusDeclaration` sans refus), et seulement alors. Pas quand la facture a été rejetée
 * ou refusée, chez Super PDP comme sur la plateforme du client (`statutsRecus`, étape d7) : aucun statut ne la suit, elle
 * s'annule par un avoir interne. Pas non plus quand aucune plateforme ne l'a
 * acceptée par l'application — jamais transmise d'ici, déposée sans accusé, ou déposée par le client lui-même : une
 * déclaration faite ailleurs ne s'inscrirait pas ici, et « Déclaration en retard » s'y allumerait sans que rien d'ici
 * puisse l'éteindre. Le statut y reste dû : la fenêtre le dit, avec son échéance, et pourquoi il ne se déclare pas d'ici.
 * Pas non plus pour une PAIRE QUI NE SE DÉCLARE PAS (`paireNonDeclaree`, étape VF5d2) : un encaissement jamais déclaré,
 * contre-passé en citant le débit qui l'a défait, et sa contre-passation — l'argent est venu puis reparti avant que rien
 * n'en ait été dit, et il n'y a rien à dire ; la base inscrirait encore la déclaration de l'encaissement, pas celle de la
 * contre-passation.
 *
 * Les listes sont celles du dossier, LUES EN ENTIER — une déclaration qui manquerait ferait dire « À déclarer » d'un
 * encaissement déjà déclaré : l'appelant qui ne les a pas toutes n'en affiche aucune. Une contre-passation qui manquerait
 * le ferait dire d'un encaissement d'une paire : la liste des règlements, qui l'appelle sur un encaissement seul, juge la
 * paire avant elle, sur le registre entier.
 */
export function pastilleDeclaration(
  dossierId: string,
  facture: FacturePourEncaissement & FacturePourObligation,
  lignes: readonly Pick<LigneDeFacture, 'facture_id' | 'taux_tva'>[],
  encaissements: readonly (EncaissementLu & Pick<EncaissementPourContrePassation, 'date_encaissement'>)[],
  declarations: readonly Pick<DeclarationLue, 'encaissement_id' | 'etat'>[],
  transmissions: readonly TransmissionPourDeclaration[],
  evenementsSuperpdp: readonly EvenementSuperpdpLu[],
  statutsRecus: readonly StatutPlateformeLu[],
  statutTva: StatutTva | null,
  aujourdHui: string,
): PastilleEncaissement | null {
  // Un brouillon, un avoir : `obligationEncaissee` les dit sans objet, et rien ne se déclare.
  if (obligationEncaissee(facture, lignes, statutTva).etat !== 'due') return null
  const declares = encaissementsDeclares(declarations)
  const aDeclarer = encaissements.filter((e) => e.facture_id === facture.id && !paireNonDeclaree(e, encaissements, declares)
    && refusDeclaration(dossierId, e.id, encaissements, declarations, transmissions, evenementsSuperpdp, statutsRecus, null) == null)
  if (aDeclarer.length === 0) return null
  const enRetard = aDeclarer.some((e) => {
    const echeance = echeanceDeDeclaration(e.date_encaissement, statutTva)
    return echeance != null && echeance.date < aujourdHui
  })
  return enRetard
    ? { libelle: 'Déclaration en retard', classe: 'badge-danger' }
    : { libelle: 'À déclarer', classe: 'badge-warning' }
}

/**
 * Ce que l'écran dit d'une ligne d'une PAIRE QUI NE SE DÉCLARE PAS (`paireNonDeclaree`, étape VF5d2), à la place de « À
 * déclarer » et de l'échéance — la fenêtre des encaissements, la liste des règlements. Sans vouvoiement ni tutoiement :
 * les deux espaces la lisent telle quelle.
 */
export const PAIRE_NON_DECLAREE = 'Contre-passé avant d’être déclaré : ni l’encaissement ni sa contre-passation ne se déclarent.'

/**
 * Et, de l'encaissement d'une telle paire, quand la base inscrirait encore sa déclaration : s'il a été déclaré sur la
 * plateforme sans que ce soit inscrit ici, c'est ici qu'il s'inscrit — et sa contre-passation se déclare alors à son tour.
 */
export const PAIRE_DECLAREE_AILLEURS = 'S’il l’a été sur la plateforme sans être inscrit ici, « Déclaré sur la plateforme » '
  + 'l’inscrit : sa contre-passation se déclare alors à son tour.'

/**
 * Les parts d'un encaissement en mots, telles que la confirmation les nomme : « 1 000,00 € à 20 %, 100,00 € à 5,5 % et
 * 50,00 € à 0 % ». Dans l'ordre reçu ; une liste vide rend une chaîne vide.
 */
export function partsEnMots(parts: readonly PartProposee[]): string {
  const mots = parts.map((p) => `${formatMoney(p.centimes / 100)} à ${tauxAffiche(p.taux)}`)
  return mots.length <= 1 ? mots.join('') : `${mots.slice(0, -1).join(', ')} et ${mots[mots.length - 1]}`
}

/**
 * Un montant en euros tel qu'on le tape : « 1 200,50 », « 1200.5 », « 600 », « 1 200,50 € », par la règle commune des
 * nombres saisis (lib/saisieDecimale.ts) : les espaces des milliers (dont les insécables que `formatMoney` écrit, si on recopie
 * un montant affiché), le « € » en tête ou en fin, la virgule ou le point. Rien d'autre n'est deviné — pas de séparateur de
 * milliers par un point, pas de signe — : NaN pour tout ce qui ne se lit pas ainsi, null pour un champ vide. Le nombre rendu,
 * la base le jugera au centime (`centimesExacts`) : 12,345 se lit, et se refuse ensuite sous ses mots ; le champ
 * (`ChampNombre`, `REGLES_D_UN_MONTANT_ENCAISSE`) le dit déjà sous lui-même.
 */
export function lireMontantSaisi(texte: string): number | null {
  const lu = lireLaSaisie(texte, PRIX_POSITIF)
  return lu.etat === 'vide' ? null : lu.etat === 'refusee' ? Number.NaN : lu.valeur
}

/** La règle des champs de montant d'un encaissement : positifs, au centime. */
export const REGLES_D_UN_MONTANT_ENCAISSE = MONTANT_POSITIF

/** La règle de la base d'un achat hors de France, dans la devise de la pièce : positive, ses décimales jugées par le module. */
export const REGLES_D_UNE_BASE_EN_DEVISE = PRIX_POSITIF

/** Un montant en centimes, écrit pour un champ de saisie : « 1355,50 » — sans séparateur de milliers, qu'on retaperait. */
export function montantPourSaisie(centimes: number): string {
  const signe = centimes < 0 ? '-' : ''
  const a = Math.abs(centimes)
  return `${signe}${Math.floor(a / 100)},${String(a % 100).padStart(2, '0')}`
}

/** Un taux de TVA à l'écran : « 5,5 % ». */
export function tauxAffiche(taux: number): string {
  return `${String(taux).replace('.', ',')} %`
}
