// QUI REGARDE LES VENTES : LE CABINET, OU LE CLIENT QUI PORTE LA CASE « VENTES » (espace client, étape P4a ; conception :
// HISTORIQUE.md, « L'ESPACE CLIENT DEVIENT LE LOGICIEL DE GESTION DU CLIENT : LA CONCEPTION », §2.4 et §5).
//
// L'onglet Factures du cabinet et ses fenêtres servent aussi « Mes ventes › Factures », réutilisés et non recopiés : une
// seule propriété, OBLIGATOIRE, dit qui regarde. Les gestes sont les mêmes — la base (P2) et les fonctions de la vente (P3)
// les ouvrent au client « Ventes » —, sauf ceux du cabinet (l'adresse du dossier, le statut de TVA, la réception des
// factures d'achat ; la liaison d'une plateforme s'ouvre au client à l'étape P4b, sous EC-Q4). Les MOTS changent : le client n'est jamais « le client » de son propre dossier, aucun onglet du cabinet ne
// lui est désigné, et on le tutoie (lib/resteAEnvoyer.ts : on tutoie le client, on vouvoie le cabinet).
//
// Ce module dit les mots. Les phrases des écrans ont leur variante écrite à côté d'elles ; celles des MODULES partagés ne
// peuvent pas changer à la source — plusieurs vivent dans des copies gardées des Edge Functions, recopiées au caractère près
// (bloc `statutTva`, générateur CII) — et se RÉÉCRIVENT ici, à l'affichage, pour le client seulement. Une erreur rendue par
// la base ou par une fonction passe par la même réécriture : elle peut porter les mêmes phrases.

import { estUneCoupureDuReseau } from './coupureDuReseau'
import { messageErreur } from './messageErreur'

export type EspaceVentes = 'cabinet' | 'client'

// UN GESTE DES VENTES PARTI SANS RÉPONSE (relecture adverse des ventes, 12/12/2026). Le praticien encaisse, répond à un devis ou
// en tire une facture au téléphone : une requête que le navigateur n'a pas menée rend « TypeError: Load failed » (Safari), sans
// refus de la base. Les écrans le recopiaient tel quel, sous « n'a pas pu être enregistré » — or l'écriture a pu aboutir sans
// que sa réponse revienne. La phrase dit la coupure et que le geste est peut-être fait ; le client la lit tutoyée
// (`REECRITURES_CLIENT`). Toute autre erreur reste la sienne, sous son repli.
const GESTE_DES_VENTES_COUPE_AU_CABINET = 'La connexion à internet s’est coupée avant la réponse : ce geste est peut-être enregistré. '
  + 'Vérifiez-le une fois le réseau revenu, avant de le refaire.'
const GESTE_DES_VENTES_COUPE_AU_CLIENT = 'La connexion à internet s’est coupée avant la réponse : ton geste est peut-être enregistré. '
  + 'Vérifie-le une fois le réseau revenu, avant de le refaire.'

/**
 * LA FENÊTRE RETENUE APRÈS UNE COUPURE (DEVQ-1 (B), réponse du cabinet du 14/12/2026) : un geste d'une fenêtre des devis parti
 * sans réponse (émettre, facturer un acompte, envoyer par e-mail) a peut-être été fait ; un second clic créerait un second devis
 * numéroté, un second brouillon d'acompte ou un second e-mail. Le bouton de la fenêtre se grise tant qu'elle reste ouverte, la
 * saisie gardée, et la fenêtre dit de relire la liste. Aux mots du cabinet ; le client la lit tutoyée (`REECRITURES_CLIENT`).
 */
export const FENETRE_RETENUE_APRES_UNE_COUPURE = 'Relisez la liste avant de recommencer : le bouton reste grisé tant que cette '
  + 'fenêtre est ouverte, la saisie gardée.'

/** Le refus d'un geste des ventes, aux mots du cabinet (`pourLEspace` les rend au client) : la coupure dite, sinon `messageErreur`. */
export function refusDUnGesteDesVentes(erreur: unknown, repli: string): string {
  return estUneCoupureDuReseau(erreur) ? GESTE_DES_VENTES_COUPE_AU_CABINET : messageErreur(erreur, repli)
}

// Réexporté de lib/espaceVentesDrapeau.ts, une feuille que le démarrage lit sans tirer ce module (coqueSansModuleLourd.test.ts).
export { mesVentesOuvertes } from './espaceVentesDrapeau'

// Chaque réécriture : une phrase telle que son module la produit, et ce que lit le client. La plus longue d'abord — une
// phrase entière l'emporte sur les mots qu'elle contient. espaceVentes.test.ts appelle le module qui produit chacune et
// exige qu'elle y figure telle quelle : une phrase changée à la source ne se réécrirait plus, et le garde des mots le dirait.
export const REECRITURES_CLIENT: readonly { de: string; vers: string }[] = [
  // lib/statutTva.ts, `motifExoneration` (copie gardée dans plateforme-agreee et superpdp-emit).
  {
    de: 'Le statut de TVA du dossier est à préciser : à choisir dans l’onglet TVA du dossier avant de transmettre une facture.',
    vers: 'Ton cabinet doit d’abord préciser ton statut de TVA : tes factures ne peuvent pas partir.',
  },
  {
    de: 'Le dossier est exonéré sans article d’exonération : l’article est à choisir dans l’onglet TVA du dossier avant de transmettre une facture à 0 %.',
    vers: 'Ton activité est exonérée sans article d’exonération : ton cabinet doit d’abord le préciser, sans quoi une facture '
      + 'à 0 % ne peut pas partir.',
  },
  {
    de: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : à choisir dans l’onglet TVA du dossier, ou le taux est à corriger.',
    vers: 'Une ligne à 0 % d’une société redevable demande l’article de son exonération : ton cabinet doit le préciser ; '
      + 'sinon, corrige le taux.',
  },
  // lib/statutTva.ts, `refusTauxPositif` : le statut de TVA se change au cabinet.
  {
    de: 'S’il a dépassé les seuils de la franchise, il est redevable : son statut de TVA est à changer.',
    vers: 'Si ton activité a dépassé les seuils de la franchise, elle est redevable : ton cabinet doit changer son statut de TVA.',
  },
  // lib/statutTva.ts, `manqueMentionTva`.
  {
    de: 'Le statut de TVA du dossier est à préciser (onglet TVA du dossier) : la mention de TVA de la facture en dépend.',
    vers: 'Ton cabinet doit d’abord préciser ton statut de TVA : la mention de TVA de la facture en dépend.',
  },
  // lib/validationDeLaFacture.ts, `REFUS_DE_LA_VALIDATION`, rangs 14 et 15 (la correction de la facture, reprise pour
  // FACTURE-Q1 ; FACTURE-Q2) : les deux refus que la garde des factures n'oppose qu'à un accès « Ventes », dits avant le clic
  // par le formulaire et rendus par la base.
  {
    de: "Le statut de TVA du dossier est à préciser : la mention de TVA et le numéro de TVA qu'une facture imprime en "
      + "dépendent. Le cabinet le précise avant qu'une facture se valide depuis l'espace client.",
    vers: 'Ton cabinet doit d’abord préciser ton statut de TVA : la mention de TVA et le numéro de TVA que ta facture '
      + 'imprime en dépendent, et tu ne peux pas la valider avant.',
  },
  {
    de: "Le dossier est exonéré de TVA sans article d'exonération : la mention qu'une facture porte en dépend. Le cabinet "
      + "choisit l'article avant qu'une facture se valide depuis l'espace client.",
    vers: 'Ton activité est exonérée de TVA sans article d’exonération : la mention que ta facture porte en dépend. Ton '
      + 'cabinet doit d’abord préciser l’article, et tu ne peux pas la valider avant.',
  },
  {
    de: 'Le dossier est exonéré sans article d’exonération : saisissez la mention de la facture, ou choisissez l’article dans l’onglet TVA du dossier.',
    vers: 'Ton activité est exonérée sans article d’exonération : saisis la mention de la facture, ou demande à ton cabinet de '
      + 'préciser l’article.',
  },
  // Les refus du formulaire d'une facture que le cabinet lit vouvoyés (NEUF4-Q1 (A) ; relecture adverse du 12/12/2026), au client
  // tutoyés : lib/statutTva.ts (`refusDeLaMentionTva`), lib/mentionsFigeesVue.ts (`REFUS_SANS_PENALITES`, les retenues qui font
  // rouvrir la facture), lib/factures.ts (`refusAvoir`), lib/mentionsFacture.ts (`refusDesMentions`).
  { de: 'ajoutez-la aux mentions légales', vers: 'ajoute-la aux mentions légales' },
  // La relance d'une facture dite déjà payée (MANQ2Q1-Q7 (A) ; lib/factureDejaPayee.ts).
  { de: 'enregistrez son encaissement plutôt que de la relancer', vers: 'enregistre son encaissement plutôt que de la relancer' },
  {
    de: 'ce n’est pas le statut de TVA du dossier, retirez-la des mentions légales',
    vers: 'ce n’est pas ton statut de TVA, retire-la des mentions légales',
  },
  {
    de: 'ajoutez-le aux mentions légales, ou aux paramètres de facturation du dossier, avant de la valider',
    vers: 'ajoute-le aux mentions légales, ou à tes paramètres de facturation, avant de la valider',
  },
  { de: 'Rouvrez la facture', vers: 'Rouvre la facture' },
  // Les textes des écrans des deux espaces que le cabinet lit vouvoyés depuis le relevé des impératifs (12/12/2026) : la fenêtre
  // des encaissements et celle de la transmission (« Rouvrez cette fenêtre. »), l'adresse de réception et les paramètres de
  // facturation (lib/adressesReceptionEcriture.ts, lib/parametresFacturationEcriture.ts) ; le client les lit tutoyés.
  { de: 'Rouvrez cette fenêtre.', vers: 'Rouvre cette fenêtre.' },
  { de: 'relisez-la avant de recommencer', vers: 'relis-la avant de recommencer' },
  { de: 'relisez-les avant de recommencer', vers: 'relis-les avant de recommencer' },
  // lib/factureCii.ts, `refusDuCii` (`REFUS_CII_FIGES`) : une facture ou un avoir figés ne se corrigent pas dans l'onglet TVA
  // (cii#1) ; chaque phrase garde sa cause (jourb-14#1, jourb-16#1, jourb-16#2). Le statut n'est « à préciser » que dans le premier
  // cas : dans les autres, il est connu.
  {
    de: 'Le statut de TVA du dossier est à préciser : cette facture a figé à sa validation l’absence de statut, et l’onglet TVA '
      + 'n’y change plus rien. Une fois le statut choisi dans l’onglet TVA du dossier, elle se corrige par un avoir, puis une '
      + 'nouvelle facture.',
    vers: 'Ton statut de TVA est à préciser : cette facture a figé à sa validation l’absence de statut. Une fois que ton cabinet '
      + 'l’a précisé, elle se corrige par un avoir, puis une nouvelle facture.',
  },
  {
    de: 'Le statut de TVA du dossier est à préciser : cet avoir a figé à sa validation l’absence de statut, et l’onglet TVA n’y '
      + 'change plus rien : rien ne le fera partir par la plateforme.',
    vers: 'Ton statut de TVA est à préciser : cet avoir a figé à sa validation l’absence de statut, et rien ne le fera partir '
      + 'par la plateforme.',
  },
  {
    de: 'Le dossier est exonéré sans article d’exonération : cette facture a figé à sa validation l’absence d’article, et '
      + 'l’onglet TVA n’y change plus rien. Une fois l’article choisi dans l’onglet TVA du dossier, elle se corrige par un avoir, '
      + 'puis une nouvelle facture.',
    vers: 'Ton activité est exonérée sans article d’exonération : cette facture a figé à sa validation l’absence d’article. Une '
      + 'fois que ton cabinet l’a précisé, elle se corrige par un avoir, puis une nouvelle facture.',
  },
  // jourd-15#1 : la même cause, le dossier sans numéro de TVA (la règle G1.47 refuse aussi) : l'avoir sous la condition du numéro.
  {
    de: 'Le dossier est exonéré sans article d’exonération : cette facture a figé à sa validation l’absence d’article, et '
      + 'l’onglet TVA n’y change plus rien. Une fois l’article choisi dans l’onglet TVA du dossier, elle ne se corrige par un '
      + 'avoir, puis une nouvelle facture, que si le dossier a un numéro de TVA (règle G1.47) : sans lui, la nouvelle facture se '
      + 'heurterait au même refus.',
    vers: 'Ton activité est exonérée sans article d’exonération : cette facture a figé à sa validation l’absence d’article. Une '
      + 'fois que ton cabinet l’a précisé, elle ne se corrige par un avoir, puis une nouvelle facture, que si ton activité a un '
      + 'numéro de TVA (règle G1.47) : sans lui, la nouvelle facture se heurterait au même refus.',
  },
  {
    de: 'Le dossier est exonéré sans article d’exonération : cet avoir a figé à sa validation l’absence d’article, et l’onglet '
      + 'TVA n’y change plus rien : rien ne le fera partir par la plateforme.',
    vers: 'Ton activité est exonérée sans article d’exonération : cet avoir a figé à sa validation l’absence d’article, et rien '
      + 'ne le fera partir par la plateforme.',
  },
  {
    de: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : cette facture a figé à sa validation ses '
      + 'lignes et l’absence d’article, et l’onglet TVA n’y change plus rien. Elle se corrige par un avoir, puis une nouvelle '
      + 'facture, l’article choisi dans l’onglet TVA du dossier ou le taux corrigé.',
    vers: 'Une ligne à 0 % d’une société redevable demande l’article de son exonération : cette facture a figé à sa validation '
      + 'ses lignes et l’absence d’article. Elle se corrige par un avoir, puis une nouvelle facture, une fois l’article précisé '
      + 'par ton cabinet ou le taux corrigé.',
  },
  {
    de: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : cet avoir a figé à sa validation ses '
      + 'lignes et l’absence d’article, et l’onglet TVA n’y change plus rien : rien ne le fera partir par la plateforme.',
    vers: 'Une ligne à 0 % d’une société redevable demande l’article de son exonération : cet avoir a figé à sa validation ses '
      + 'lignes et l’absence d’article, et rien ne le fera partir par la plateforme.',
  },
  {
    de: 'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + 'cette facture a figé à sa validation que le dossier n’en a pas, et l’onglet TVA n’y change plus rien. S’il en a un, sa '
      + 'case se coche dans l’onglet TVA du dossier, puis la facture se corrige par un avoir et une nouvelle facture ; s’il n’en '
      + 'a pas, rien ne la fera partir par la plateforme : un avoir et une nouvelle facture se heurteraient au même refus.',
    vers: 'Le numéro de TVA intracommunautaire de ton activité est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + 'cette facture a figé à sa validation que ton activité n’en a pas. Si elle en a un, ton cabinet l’indique, puis la facture '
      + 'se corrige par un avoir et une nouvelle facture ; si elle n’en a pas, rien ne la fera partir par la plateforme : un '
      + 'avoir et une nouvelle facture se heurteraient au même refus.',
  },
  {
    de: 'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + 'cet avoir a figé à sa validation que le dossier n’en a pas, et l’onglet TVA n’y change plus rien : rien ne le fera '
      + 'partir par la plateforme.',
    vers: 'Le numéro de TVA intracommunautaire de ton activité est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + 'cet avoir a figé à sa validation que ton activité n’en a pas, et rien ne le fera partir par la plateforme.',
  },
  // lib/factureCii.ts, `refusEmission` (règle G1.47 ; copie gardée dans les deux fonctions qui transmettent).
  {
    de: 's’il en a un, sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA.',
    vers: 'si ton activité en a un, c’est ton cabinet qui l’indique, avec ton statut de TVA.',
  },
  // lib/acompteDevis.ts (`REFUS_ACOMPTE`, `refusDeTvaNegative`) et lib/acomptesDuDevis.ts (`REFUS_SOLDE_ACOMPTE_EN_BROUILLON`),
  // aux mots de `facturer_acompte_devis` et de `facturer_devis` (étape P5b5a) : la vue « Devis » les dit au client avant le
  // clic, et la base les lui rend. Ils vouvoient.
  { de: 'validez-le ou supprimez-le', vers: 'valide-le ou supprime-le' },
  { de: 'Demandez un peu moins, ou tirez la facture finale.', vers: 'Demande un peu moins, ou tire la facture finale.' },
  // L'acompte d'un devis dans l'onglet des factures (étape P5b5b) : le refus de la base sur ses lignes, dit avant le clic.
  { de: 'Supprimez le brouillon pour en tirer un autre.', vers: 'Supprime le brouillon pour en tirer un autre.' },
  // lib/encaissementsFactures.ts, `obligationEncaissee`.
  {
    de: 'le statut de TVA du dossier, dont l’obligation dépend, n’est pas encore choisi (onglet TVA du dossier).',
    vers: 'ton statut de TVA, dont l’obligation dépend, n’est pas encore précisé par ton cabinet.',
  },
  // lib/encaissementsFactures.ts, les refus des fonctions des encaissements que la fenêtre dit au client (étape VF5b) : le
  // classement d'un mouvement se retire au cabinet seul (`retirer_classement_par_encaissements`), et le client ne le fait
  // pas ; une contre-passation se retire, au tutoiement.
  { de: "le cabinet retire d'abord ce classement", vers: "ton cabinet retire d'abord ce classement" },
  { de: "— retirer d'abord ce classement", vers: "— ton cabinet retire d'abord ce classement" },
  // VOC-Q1 (A) : l'encaissement déjà annulé, que la base dit « annulé par une contre-passation » ; la phrase d'abord, avant
  // les mots à mot de la fin de la liste.
  {
    de: "est annulé par une contre-passation : retirez d'abord celle-ci",
    vers: "est déjà annulé : retire d'abord cette annulation",
  },
  // Le refus d'une contre-passation sur un encaissement déjà annulé : mot à mot, le client lirait « annulé par une annulation »
  // (relecture du 05/12/2026).
  { de: 'est déjà annulé par une contre-passation.', vers: 'est déjà annulé.' },
  { de: "retirez d'abord celle-ci", vers: "retire d'abord celle-ci" },
  // La garde de la frontière des encaissements (étape VF7a, `REFUS_GARDE_FRONTIERE`), que les fonctions du client
  // atteignent (un mouvement figé cité) : ses mots ne nomment ni le cabinet ni un onglet, et ne vouvoient pas — aucune
  // réécriture ; espaceVentes.test.ts le garde.
  // lib/encaissementsFactures.ts, le refus du rang 7 du classement (le virement mixte, étape VF5h) : la fenêtre le cite au
  // client quand son geste laisserait un mouvement inclassable (`inclassableApres`) ; l'exemplaire d'une facture, c'est son
  // cabinet qui le désigne.
  { de: "Désignez d'abord l'exemplaire de la facture", vers: "Ton cabinet doit d'abord désigner l'exemplaire de la facture" },
  // lib/statutsLus.ts, `refusDuReleve` : l'identité ouverte sur la plateforme est celle de l'entreprise du client, et depuis

  // l'étape P4b il la relie lui-même, dans « Tes plateformes » (« Mes ventes »).
  {
    de: 'L’identifiant ou le secret enregistrés ne sont plus acceptés : demandez-en de nouveaux au client, puis saisissez-les '
      + 'par « Modifier » dans la fenêtre « Plateforme du client » (onglet Justificatifs).',
    vers: 'L’identifiant ou le secret enregistrés ne sont plus acceptés : crée-en de nouveaux sur ta plateforme, puis '
      + 'saisis-les par « Modifier » dans « Gérer ta plateforme » (« Tes plateformes »).',
  },
  {
    de: 'Demandez au client d’ouvrir au cabinet le droit de lire les flux de son entreprise sur sa plateforme.',
    vers: 'Ouvre, sur ta plateforme, à l’accès relié ici le droit de lire les flux de ton entreprise.',
  },
  // lib/statutsLus.ts, `bilanDuReleve` et `verificationAvantDeclaration`.
  { de: 'Relancez la lecture pour la suite.', vers: 'Relance la lecture pour la suite.' },
  {
    de: ' Aucune plateforme n’est reliée au dossier pour les lire : reliez-la dans l’onglet Justificatifs (« Plateforme du client »).',
    vers: ' Aucune plateforme n’est reliée à ton activité pour les lire : relie-la dans « Tes plateformes », au-dessus de tes '
      + 'factures.',
  },
  { de: 'n’ont pas encore été lus : lisez-les avant de déclarer', vers: 'n’ont pas encore été lus : lis-les avant de déclarer' },
  // lib/receptionPlateforme.ts, `lireSynchronisationSuperPdp` : la section « Tes plateformes » lit l'état de Super PDP.
  { de: 'La synchronisation Super PDP du dossier n’a pas pu être lue.', vers: 'L’état de Super PDP n’a pas pu être lu.' },
  // Les refus de `plateforme-agreee` que les gestes de la liaison rendent (relier, tester, retirer, relire les statuts,
  // étape P4b) : la fonction parle au cabinet, et elle ne change pas pour l'écran. Les phrases d'abord, puis les verbes au
  // vouvoiement qu'elles portent — chacun lu dans la source de la fonction.
  { de: 'L\'identifiant du cabinet chez la plateforme', vers: 'L\'identifiant chez ta plateforme' },
  { de: 'l\'identité ouverte au cabinet n\'a ', vers: 'l\'identité enregistrée n\'a ' },
  { de: 'Donnez à la plateforme', vers: 'Donne à ta plateforme' },
  // « Relever ma plateforme » (accès « Achats », étape B4r) : les refus de `recevoir_achat` et les motifs de la recherche des
  // factures d'achat (LECTURE_ACHATS), que le bilan de la relève recopie (edge-plateforme-agreee-4001#1). La phrase entière,
  // puis le motif court qu'elle contient.
  { de: 'récupérez-le sur la plateforme', vers: 'récupère-le sur ta plateforme' },
  { de: 'recevez celles-ci, puis relevez de nouveau pour la suite', vers: 'reçois celles-ci, puis relève de nouveau pour la suite' },
  { de: 'relevez de nouveau', vers: 'relève de nouveau' },
  { de: 'ressaisissez', vers: 'ressaisis' },
  { de: 'vérifiez', vers: 'vérifie' },
  { de: 'laissez-la', vers: 'laisse-la' },
  { de: 'Réessayez', vers: 'Réessaie' },
  { de: 'réessayez', vers: 'réessaie' },
  { de: 'relancez', vers: 'relance' },
  { de: 'suivez-la', vers: 'suis-la' },
  { de: 'rechargez', vers: 'recharge' },
  // lib/transmissionsFactures.ts (`libelleCanal`, `libelleCourtCanal`), lib/receptionPlateforme.ts et tout ce qui nomme la
  // plateforme agréée du TITULAIRE : pour lui, c'est la sienne.
  { de: 'la plateforme du client', vers: 'ta plateforme' },
  { de: 'Plateforme du client', vers: 'Ta plateforme' },
  // lib/adressesReception.ts, `REFUS_DECLARATION_ADRESSE` (étape A6b1) : les deux refus qui nomment « le dossier » ; les dix-sept
  // autres se lisent tels quels. Le SIRET d'un dossier se renseigne au cabinet.
  {
    de: "Le dossier n'a pas de SIREN : renseigner son SIRET avant de déclarer son adresse de réception.",
    vers: 'Le SIRET de ton activité n’est pas renseigné : demande à ton cabinet de le renseigner avant de déclarer ton adresse '
      + 'de réception.',
  },
  { de: 'le SIREN du dossier', vers: 'le SIREN de ton activité' },
  // lib/sourceDeLaVente.ts, `REFUS_VALIDATION_SOURCE` (étape VF8c) : les deux refus qui nomment « un dossier » ; le troisième,
  // la frontière, ne se dit au client qu'après l'envoi, sous la phrase d'`exercice_fige`, sans dossier.
  {
    de: 'Dans un dossier dont les factures sont la source de leurs ventes, une facture qui mêle biens et services',
    vers: 'Tes factures étant la source de tes ventes, une facture qui mêle biens et services',
  },
  {
    de: 'Dans un dossier dont les factures sont la source de leurs ventes, une facture dit',
    vers: 'Tes factures étant la source de tes ventes, chacune dit',
  },
  // VOC-Q1 (A), réponse du cabinet du 04/12/2026 : les mots du métier que le praticien lisait encore. La liste des règlements
  // (pages/dossier/ReglementsSection.tsx, sa phrase d'introduction côté client) et la pastille du cycle de vie d'une facture
  // (pages/dossier/FacturesTab.tsx) : le registre et le cycle de vie sont des mots du cabinet.
  {
    de: 'Tous les encaissements de tes factures, contre-passations et retirés compris, tels que le registre les garde. ',
    vers: 'Tous les encaissements de tes factures, y compris ceux que tu as retirés ou annulés. ',
  },
  { de: 'où tu enregistres, retires, contre-passes ou déclares', vers: 'où tu enregistres, retires, annules ou déclares' },
  { de: 'Cycle de vie · ', vers: 'Sur ta plateforme · ' },
  // lib/contacts.ts, `REFUS_ENREGISTREMENT_CONTACT` et `REFUS_REPRISE_CONTACT` (étape A4b1) : les deux refus de la règle des soins
  // parlent d'« un dossier » et de « ses patients » ; les vingt-cinq autres se lisent tels quels. Aucun des deux ne renvoie à un
  // onglet : le client ne range pas un particulier, ni un client établi hors de France, dans SES clients.
  {
    de: 'Un dossier qui dispense des soins exonérés (art. 261, 4, 1° du CGI) ne range pas de particulier dans ses contacts : '
      + "ce seraient ses patients. Un autre non-assujetti, une association par exemple, s'y range avec son SIREN.",
    vers: 'Ton activité dispense des soins exonérés (art. 261, 4, 1° du CGI) : tu ne ranges pas de particulier dans tes clients, '
      + 'ce seraient tes patients. Un autre client non soumis à la TVA, une association par exemple, s’y range avec son SIREN.',
  },
  {
    de: 'Un dossier qui dispense des soins exonérés (art. 261, 4, 1° du CGI) ne range pas de client établi hors de France dans '
      + 'ses contacts : il pourrait être un particulier, donc un patient.',
    vers: 'Ton activité dispense des soins exonérés (art. 261, 4, 1° du CGI) : tu ne ranges pas de client établi hors de France '
      + 'dans tes clients, il pourrait être un particulier, donc un patient.',
  },
  // `refusDUnGesteDesVentes` : un geste parti sans réponse (connexion coupée), au tutoiement.
  { de: GESTE_DES_VENTES_COUPE_AU_CABINET, vers: GESTE_DES_VENTES_COUPE_AU_CLIENT },
  // La fenêtre d'un devis retenue après une coupure (DEVQ-1 (B)).
  {
    de: FENETRE_RETENUE_APRES_UNE_COUPURE,
    vers: 'Relis la liste avant de recommencer : le bouton reste grisé tant que cette fenêtre est ouverte, ta saisie gardée.',
  },
  // `fixer_echeance_piece` (migration `achats_du_client`), le refus d'une facture d'achat qu'une écriture validée cite (23514),
  // rendu par la base après le clic de « Mes achats » (sql-13#1) : ses deux morceaux fixes, l'année entre les deux. Le client
  // ne lit pas les écritures et ne peut le savoir avant ; la phrase ne lui nomme ni l'écriture ni l'exercice.
  { de: 'Cette pièce porte une écriture validée de l\'exercice ', vers: 'Ton cabinet a clos l’année ' },
  { de: ' : son échéance ne change plus.', vers: ' : l’échéance de cette facture ne change plus.' },
]

// VOC-Q1 (A), mot à mot : ce qui ne tient pas à UNE phrase de module mais revient partout — « contre-passation », « non-assujetti ». Après
// toutes les phrases ci-dessus, qui l'emportent sur les mots qu'elles contiennent ; chaque `de` est jugé par espaceVentes.test.ts
// sur les textes que les écrans du client disent, non sur un module.
export const MOTS_REECRITS_CLIENT: readonly { de: string; vers: string }[] = [
  // La fenêtre des encaissements : « contre-passation » est un mot du cabinet ; le client lit « annulation »
  // (« contre-passer » : « annuler »). La phrase de confirmation d'abord, puis les mots à mot, élisions et accords soignés
  // (« la » → « l’ », « sa » → « son », « se contre-passe » → « s’annule ») ; la plus longue d'abord, comme toute la liste.
  { de: 'Sera écrite au registre une contre-passation datée', vers: 'Sera enregistrée une annulation datée' },
  { de: 'un particulier, ou un autre non-assujetti', vers: 'un particulier, ou un client non soumis à la TVA' },
  { de: 'Un autre non-assujetti', vers: 'Un autre client non soumis à la TVA' },
  { de: 'un autre non-assujetti', vers: 'un autre client non soumis à la TVA' },
  { de: 'Un non-assujetti', vers: 'Un client non soumis à la TVA' },
  { de: 'un non-assujetti', vers: 'un client non soumis à la TVA' },
  { de: 'non-assujetti', vers: 'non soumis à la TVA' },
  // La FORME d'une adresse de facturation électronique (lib/mentionsFacture.ts, lib/factureCii.ts) n'est pas sa maille : les mots
  // de la maille, plus bas, la rendaient « SIREN, un établissement, un établissement_code de routage… » (relecture du 05/12/2026).
  // Ces deux phrases d'abord, dites telles que le client écrit l'adresse.
  {
    de: 's’écrit SIREN, SIREN_SIRET, SIREN_SIRET_code de routage ou SIREN_suffixe,',
    vers: 's’écrit comme l’annuaire la publie : le n° SIREN de ton client, seul ou suivi de « _ » et d’un SIRET (puis, s’il y a lieu, '
      + 'de « _ » et d’un code de routage), ou de « _ » et d’un suffixe,',
  },
  {
    de: 'la forme que l’annuaire publie : SIREN, SIREN_SIRET ou SIREN_suffixe.',
    vers: 'la forme que l’annuaire publie : le n° SIREN de ton client, seul ou suivi de « _ » et d’un SIRET, ou de « _ » et d’un suffixe.',
  },
  // La maille d'une adresse de réception dans les refus de la base (lib/adressesReception.ts) : le client lit ce qu'elle désigne,
  // jamais le mot de l'annuaire. La liste entière d'abord, puis « à la maille X », puis le mot seul.
  { de: 'est l\'une des quatre de l\'annuaire : SIREN, SIREN_SIRET, SIREN_SIRET_routage ou SIREN_suffixe', vers: 'est l’une des quatre possibles : toute l’entreprise, un établissement, un établissement et son service, ou l’entreprise et un suffixe' },
  { de: 'à la maille SIREN_SIRET_routage', vers: 'pour un établissement et son service' },
  { de: 'à la maille SIREN_SIRET', vers: 'pour un établissement' },
  { de: 'à la maille SIREN_suffixe', vers: 'pour l’entreprise et un suffixe' },
  { de: 'à la maille SIREN', vers: 'pour toute l’entreprise' },
  { de: 'SIREN_SIRET_routage', vers: 'un établissement et son service' },
  { de: 'SIREN_SIRET', vers: 'un établissement' },
  { de: 'SIREN_suffixe', vers: 'l’entreprise et un suffixe' },
  { de: 'se contre-passe', vers: 's’annule' },
  { de: 'le contre-passe', vers: 'l’annule' },
  { de: 'la contre-passe', vers: 'l’annule' },
  { de: 'La contre-passe', vers: 'L’annule' },
  { de: 'de contre-passation', vers: 'd’annulation' },
  { de: 'de contre-passer', vers: 'd’annuler' },
  { de: 'la contre-passation', vers: 'l’annulation' },
  { de: 'La contre-passation', vers: 'L’annulation' },
  { de: 'sa contre-passation', vers: 'son annulation' },
  { de: 'Sa contre-passation', vers: 'Son annulation' },
  { de: 'Contre-passation', vers: 'Annulation' },
  { de: 'contre-passation', vers: 'annulation' },
  { de: 'Contre-passer', vers: 'Annuler' },
  { de: 'contre-passer', vers: 'annuler' },
  { de: 'Contre-passé', vers: 'Annulé' },
  { de: 'contre-passé', vers: 'annulé' },
  { de: 'contre-passes', vers: 'annules' },
  { de: 'contre-passe', vers: 'annule' },
]

/** Le texte tel que l'espace le lit : celui du cabinet tel quel ; pour le client, ses phrases du cabinet réécrites. */
export function pourLEspace(espace: EspaceVentes, texte: string): string {
  if (espace === 'cabinet') return texte
  return [...REECRITURES_CLIENT, ...MOTS_REECRITS_CLIENT].reduce((t, r) => t.split(r.de).join(r.vers), texte)
}

/** De même pour un texte facultatif (un message d'erreur, un refus) : nul reste nul. */
export function pourLEspaceSiTexte(espace: EspaceVentes, texte: string | null): string | null {
  return texte == null ? null : pourLEspace(espace, texte)
}

// ── Le garde des mots ────────────────────────────────────────────────────────────────────────────────────────────────
// Ce qu'un texte montré au CLIENT ne dit jamais. Défini par des formes, pas par des phrases : une phrase neuve qui renvoie
// à un onglet du cabinet, nomme le titulaire « le client » à la manière du cabinet, ou le vouvoie, tombe sous l'une d'elles.
// « Le client » qui désigne l'ACHETEUR reste permis — les modules partagés le nomment ainsi, et le client de l'espace n'est
// jamais nommé « le client » nulle part ailleurs : le mot ne désigne donc plus que l'acheteur.
export const MOTS_DU_CABINET: readonly { nom: string; motif: RegExp }[] = [
  // Aucun onglet n'existe dans l'espace du client : « l'onglet Justificatifs », « l'onglet TVA », « l'onglet Factures »…
  { nom: 'un onglet', motif: /\bonglets?\b/i },
  // La plateforme agréée du titulaire, nommée comme le cabinet la nomme.
  { nom: 'la plateforme du client', motif: /plateformes? (agréées? )?du client/i },
  { nom: 'celle du client', motif: /\bcelle du client\b/i },
  // Ce que le cabinet demande au titulaire.
  { nom: 'demander au client', motif: /\bdemande[rz]?(-en)?\b[^.!?]*\bau client\b/i },
  // Les libellés des textes partagés, du point de vue du cabinet.
  { nom: 'le client qui porte la case', motif: /\bclient qui porte\b/i },
  { nom: 'le cabinet ou le client', motif: /\bcabinet ou le client\b|\bclient ou le cabinet\b/i },
  // On tutoie le client : ni « vous », ni l'impératif ou le présent en « -ez » (« Saisissez », « reliez-la »…). « chez » et
  // « assez » n'en sont pas.
  // VOC-Q1 (A) : le registre tel que le cabinet le nomme, et le cycle de vie d'une facture.
  { nom: 'le registre', motif: /registre les garde/i },
  { nom: 'le cycle de vie', motif: /cycle de vie ·/i },
  // VOC-Q1 (A), suite : « contre-passer » et ses formes, « non-assujetti », et la maille d'une adresse telle que l'annuaire la
  // nomme (« SIREN_SIRET », « SIREN_suffixe »), entre parenthèses ou non.
  { nom: 'contre-passer', motif: /contre-pass/i },
  { nom: 'non-assujetti', motif: /\bnon[- ]assujetti/i },
  { nom: 'la maille de l’annuaire', motif: /SIREN_(SIRET|suffixe)/i },
  { nom: 'le vouvoiement', motif: /\b(vous|votre|vos)\b/i },
  { nom: 'le vouvoiement', motif: /(?<![\p{L}])(?!chez\b|assez\b)\p{L}{2,}ez\b/iu },
]

/** Les formes du cabinet qu'un texte porte, chacune avec l'extrait qui la porte ; aucune pour un texte du client. */
export function motsDuCabinet(texte: string): string[] {
  const trouves: string[] = []
  for (const { nom, motif } of MOTS_DU_CABINET) {
    const m = motif.exec(texte)
    if (m) trouves.push(`${nom} : « ${texte.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()} »`)
  }
  return trouves
}

// Réexporté de lib/droitsVentesDeLaBase.ts, une feuille que lit l'accueil du client (accueilSansModuleLourd.test.ts).
export { type DroitsDeLaBase, droitsVentesDeLaBase, lireLesDroitsVentes } from './droitsVentesDeLaBase'
