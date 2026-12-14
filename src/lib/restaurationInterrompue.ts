// LA RESTAURATION INTERROMPUE ET CE QUE LA SAUVEGARDE NE PORTE PAS (RESTAU-Q2 et RESTAU-Q3, 09/11/2026). Module pur : ni
// client de la base ni réseau, pour que l'écran de la restauration et ses tests le lisent sans rien simuler.
//
// RESTAU-Q2. Une restauration n'est pas atomique (`restaurerSauvegarde`) : si elle s'arrête APRÈS avoir écrit la ligne du
// dossier, elle laisse en base un dossier à moitié restauré, et un nouvel essai se refuse (« existe déjà » : la
// restauration n'écrit jamais par-dessus). L'écran propose alors de retirer ce dossier partiel, sur une confirmation qui
// le nomme, par la suppression de la ligne du dossier, que la base fait cascader. Jamais seul, et jamais sur un dossier
// que la restauration n'a pas créé elle-même dans cette tentative : la seule preuve admise est une `RestaurationInterrompue`
// levée par `restaurerSauvegarde`, qui ne la lève qu'après avoir constaté le dossier ABSENT avant toute écriture, puis
// écrit sa ligne sans erreur. Une erreur d'une autre forme — un refus d'avant la première écriture, la ligne du dossier
// refusée, un objet qui imiterait le champ — ne propose rien (`dossierPartielDe`).
//
// LE STOCKAGE N'EST PAS VIDÉ, à la différence de « Supprimer ce dossier » (`supprimerDossierDefinitivement`). La règle
// est la même que pour le dossier : ne retirer que ce que la tentative a créé. Or une restauration ne s'interrompt que
// pendant l'écriture des lignes, AVANT l'étape des logos : elle n'a rien déposé. Les fichiers rangés sous le préfixe du
// dossier — ses pièces et ses packs, que la sauvegarde ne porte pas, un logo « déjà là » — existaient avant elle, et ce
// sont précisément ceux que la restauration vient rejoindre : les retirer détruirait ce qu'elle cherche à rendre.

import { CODES_DES_CLIENTS_PREVUS } from './codesDesClients'
import { FACTURES_ASSURANCE_MALADIE_EN_BASE } from './importDuFactureAssuranceMaladie'
import { accorder, accorderLeGroupe } from './pluriel'
import { finDePhrase } from './messageErreur'

/** Le dossier qu'une tentative de restauration a créé puis laissé inachevé. */
export interface DossierPartiel {
  id: string
  /** Le nom que la sauvegarde lui donne ; vide s'il n'en a pas (l'identifiant le nomme alors). */
  nom: string
  /** Ce que la tentative a écrit avant de s'arrêter, table par table (la table qui a échoué n'y est pas). */
  lignesEcrites: Record<string, number>
  /** Les lignes communes à tous les dossiers (`dossier_id` nul) que la tentative a écrites : elles ne partent pas avec lui. */
  partageesEcrites: number
}

/** L'arrêt d'une restauration après la création du dossier : le seul cas où un retrait se propose. */
export class RestaurationInterrompue extends Error {
  readonly dossierPartiel: DossierPartiel
  constructor(message: string, dossierPartiel: DossierPartiel) {
    super(message)
    this.name = 'RestaurationInterrompue'
    this.dossierPartiel = dossierPartiel
  }
}

/** Le dossier partiel qu'une erreur de restauration désigne, ou `null` : seule une `RestaurationInterrompue` en désigne un. */
export function dossierPartielDe(erreur: unknown): DossierPartiel | null {
  return erreur instanceof RestaurationInterrompue ? erreur.dossierPartiel : null
}

// RESTAU-COUP-Q1 (A), 14/12/2026. La connexion coupée PENDANT l'écriture de la ligne du dossier : elle a pu l'écrire sans que la
// réponse revienne, et l'application ne le sait pas — un nouvel essai serait refusé (« existe déjà »). La preuve de RESTAU-Q2
// s'élargit d'un cas : le dossier absent avant, sa création envoyée par cette tentative, et PRÉSENT à une relecture faite une fois
// le réseau revenu. Seule une `CreationDuDossierIncertaine` levée par `restaurerSauvegarde` porte ce candidat ; l'écran ne propose
// le retrait qu'après avoir relu le dossier en base.

/** La coupure pendant la création du dossier : le dossier est peut-être en base, à relire avant tout retrait. */
export class CreationDuDossierIncertaine extends Error {
  readonly candidat: DossierPartiel
  constructor(message: string, candidat: DossierPartiel) {
    super(message)
    this.name = 'CreationDuDossierIncertaine'
    this.candidat = candidat
  }
}

/** Le dossier dont la création est incertaine, ou `null` : seule une `CreationDuDossierIncertaine` en désigne un. */
export function creationIncertaineDe(erreur: unknown): DossierPartiel | null {
  return erreur instanceof CreationDuDossierIncertaine ? erreur.candidat : null
}

export const LIBELLE_RELECTURE_DU_DOSSIER = 'Relire si le dossier est en base'

/** Ce que l'écran dit d'une création incertaine, avant la relecture. */
export function avisDeLaCreationIncertaine(candidat: DossierPartiel): string {
  return `La connexion s’est coupée pendant la création du dossier « ${nomDuDossierPartiel(candidat)} » : il est peut-être en base, `
    + 'et un nouvel essai serait alors refusé. Une fois le réseau revenu, relisez : s’il y est, son retrait vous sera proposé.'
}

/** La relecture ne trouve pas le dossier : la création n'a pas abouti, la restauration peut repartir. */
export function messageDossierAbsent(candidat: DossierPartiel): string {
  return `Le dossier « ${nomDuDossierPartiel(candidat)} » n’est pas en base : sa création n’a pas abouti. La restauration peut repartir.`
}

export const LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL = 'Retirer le dossier partiel'

/** Le nom à taper pour confirmer : celui du dossier, son identifiant s'il n'en a pas. */
export function nomDuDossierPartiel(partiel: DossierPartiel): string {
  return partiel.nom || partiel.id
}

/** Ce que l'écran dit sous l'erreur, avant d'offrir le retrait. */
export function avisDuDossierPartiel(partiel: DossierPartiel): string {
  return `La restauration s'est arrêtée après avoir créé le dossier « ${nomDuDossierPartiel(partiel)} » : il est en base, ` +
    'à moitié restauré, et un nouvel essai serait refusé tant qu\'il y reste. Rien ne le retire sans votre accord.'
}

/** La confirmation du retrait : elle NOMME le dossier et dit ce qui part, et ce qui reste. */
export function descriptionDuRetrait(partiel: DossierPartiel): string {
  const tables = Object.entries(partiel.lignesEcrites).filter(([, n]) => n > 0)
  const lignes = tables.reduce((s, [, n]) => s + n, 0)
  const phrases = [
    `Cette action supprime définitivement le dossier « ${nomDuDossierPartiel(partiel)} » (${partiel.id}), que cette ` +
      'restauration vient de créer et n\'a pas achevée, avec tout ce qui lui est rattaché : ' +
      `${accorderLeGroupe(lignes, 'ligne[s] déjà réinsérée[s]')} sur ${accorder(tables.length, 'table')}.`,
    'Le stockage n\'est pas touché : la tentative s\'est arrêtée avant d\'y déposer quoi que ce soit, et les fichiers déjà ' +
      'rangés sous ce dossier (ses pièces, que la sauvegarde ne porte pas) sont ceux que la restauration vient rejoindre.',
  ]
  if (partiel.partageesEcrites > 0) {
    phrases.push(
      accorderLeGroupe(partiel.partageesEcrites, "ligne[s] commune[s] à tous les dossiers (catégories, natures d'immobilisation), réinsérée[s] " +
        'par cette tentative, [reste|restent] : [elle ne lui appartient|elles ne lui appartiennent] pas, et la prochaine tentative [la retrouvera telle quelle|les retrouvera telles quelles].'),
    )
  }
  phrases.push('Le fichier de sauvegarde ne change pas : la restauration pourra repartir une fois le dossier retiré.')
  return phrases.join('\n\n')
}

// UNE RELECTURE IMPOSSIBLE APRÈS UNE RESTAURATION ÉCRITE (relecture adverse du 12/12/2026). `verifierRestauration` relit le
// dossier entier ; coupée par le réseau ou refusée, elle levait jusque dans le « La restauration a échoué » de l'écran, alors que
// toutes les lignes étaient écrites : un nouvel essai aurait été refusé (« existe déjà »), sans que rien dise pourquoi.
/** La restauration écrite en entier, sa relecture impossible : jamais « a échoué », le dossier est en base. */
export function relectureImpossible(nom: string, ecrites: number, raison: string): string {
  return `Restauration écrite (${accorderLeGroupe(ecrites, 'ligne[s] réinsérée[s]')}), mais sa relecture n’a pas pu se faire : ${finDePhrase(raison)} `
    + `Le dossier « ${nom} » est en base : ne relancez pas la restauration, qui serait refusée ; ouvrez le dossier pour le vérifier.`
}

/** Ce que l'écran dit une fois la ligne du dossier rendue par la base comme supprimée. */
export function messageApresRetrait(partiel: DossierPartiel): string {
  return `Dossier partiel « ${nomDuDossierPartiel(partiel)} » retiré, avec ce que la tentative avait écrit. ` +
    'Le stockage n\'a pas été touché. La restauration peut repartir.'
}

// RESTAU-Q3. Ce que la sauvegarde tait aujourd'hui, dit dans son manifeste (« hors périmètre ») et à l'écran de la
// restauration. Ces tables n'ont aucune policy : leur lecture rend zéro ligne, par sécurité (le secret d'une connexion ne
// revient jamais au navigateur), et la sauvegarde les lit donc vides — sans le dire jusqu'ici.
export const CONNEXIONS_HORS_PERIMETRE: readonly string[] = [
  'Les connexions bancaires (`connexions_bancaires`) ne sont pas incluses : leur table n’a aucune policy, sa lecture rend zéro ligne, par sécurité. Après une restauration, la connexion se refait depuis l’onglet Banque, et la banque redemande l’accord du titulaire.',
  'Les connexions aux plateformes agréées du client (`connexions_plateformes`) ne sont pas incluses, pour la même raison : leur secret ne quitte jamais la base. Après une restauration, la plateforme du client se relie depuis l’onglet Pièces (« Plateforme du client »), son secret ressaisi.',
  'Les identifiants Super PDP (`superpdp_credentials`) ne sont pas inclus, pour la même raison. Après une restauration, ils se ressaisissent depuis l’onglet Pièces (« Facturation électronique — Super PDP »).',
]

// Vérifié dans le texte exporté avant d'être écrit : `prochain_numero_facture` (migrations factures_validees_figees et
// ventes_du_client) et `enregistrer_devis` (migration devis_citent_un_contact) prennent le plus grand du repère et du plus
// haut numéro déjà émis de la série (`greatest(...) + 1`), et posent le repère s'il manque.
export const NUMEROTATION_HORS_PERIMETRE =
  'Les compteurs de numérotation des factures et des devis (`facture_numerotation`, `devis_numerotation`) ne sont pas inclus : leurs tables n’ont aucune policy, leur lecture rend zéro ligne. Rien n’est perdu : la numérotation reprend du plus haut numéro émis de la série, que les factures et les devis restaurés portent, et le compteur se repose à la première facture ou au premier devis émis ensuite.'

// Le facturé à l'assurance maladie (conception 59, BOR3 ; migration `factures_assurance_maladie`, en production depuis le
// 20/11/2026) : le registre des lots et la clé du dossier n'ont aucune policy, et la sauvegarde les lit vides ; la fonction
// d'import retient ensuite tout lot créé dans la période d'un import restauré, tant qu'il n'est pas retiré (vérifié dans le
// texte de la migration). Dit dès que la migration est en base, sous le drapeau de la base (`FACTURES_ASSURANCE_MALADIE_EN_BASE`).
export const FACTURE_HORS_PERIMETRE =
  'Le registre des lots de télétransmission importés et la clé de leurs empreintes (`lots_teletransmission_importes`, `cles_des_lots_teletransmission`) ne sont pas inclus : leurs tables n’ont aucune policy, leur lecture rend zéro ligne, et la clé ne quitte jamais la base. Après une restauration, un import du facturé à l’assurance maladie restauré ne reconnaît plus ses lots : l’application refuse tout lot créé dans sa période tant qu’il n’est pas retiré, puis ses bordereaux se réimportent.'

// Le code d'une fiche client (EXP58-Q2 ; migration `codes_des_clients`, préparée) : le compteur de chaque dossier n'a aucune
// policy, et la sauvegarde le lit vide ; la garde des contacts garde le code de chaque fiche réinsérée et reprend le compteur au
// plus haut (vérifié dans le texte de la migration et par supabase/essais/codesDesClients.sql, 4 à 4d). Dit dès que la
// migration est en base, sous son drapeau (`CODES_DES_CLIENTS_PREVUS`).
export const CODES_HORS_PERIMETRE =
  'Le compteur des codes des fiches clients (`contacts_numerotation`) n’est pas inclus : sa table n’a aucune policy, sa lecture rend zéro ligne. Rien n’est perdu : chaque fiche restaurée garde son code, et le compteur reprend au plus haut des codes restaurés, de sorte que la fiche créée ensuite reçoit le suivant.'

/** Ce que la sauvegarde tait et que la restauration fait refaire, selon que le facturé à l'assurance maladie et les codes des
 *  fiches clients sont en base. */
export function horsPerimetreDesSecrets(factureEnBase: boolean, codesEnBase: boolean): readonly string[] {
  return [...CONNEXIONS_HORS_PERIMETRE, NUMEROTATION_HORS_PERIMETRE, ...(codesEnBase ? [CODES_HORS_PERIMETRE] : []),
    ...(factureEnBase ? [FACTURE_HORS_PERIMETRE] : [])]
}

/** Ce que la sauvegarde tait et que la restauration fait refaire, ajouté à la liste du manifeste (RESTAU-Q3). */
export const HORS_PERIMETRE_DES_SECRETS: readonly string[] = horsPerimetreDesSecrets(FACTURES_ASSURANCE_MALADIE_EN_BASE, CODES_DES_CLIENTS_PREVUS)

/**
 * La liste « hors périmètre » que l'écran de la restauration montre : celle du manifeste, telle que la sauvegarde l'a
 * écrite, puis ce qu'une sauvegarde d'avant RESTAU-Q3 taisait — vrai d'elle aussi, ces tables n'ayant jamais été lues.
 */
export function horsPerimetreAAfficher(manifeste: { horsPerimetre: readonly string[] }): string[] {
  const dites = new Set(manifeste.horsPerimetre)
  return [...manifeste.horsPerimetre, ...HORS_PERIMETRE_DES_SECRETS.filter((ligne) => !dites.has(ligne))]
}
