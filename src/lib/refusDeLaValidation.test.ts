import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { definitionsSql, derniereDefinitionSql, fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'
import { messagesSql } from '../test/raiseSql'

// ── CHAQUE REFUS DE LA VALIDATION D'UN EXERCICE, CONFRONTÉ À CE QUE L'ÉCRAN DIT AVANT LE CLIC (28/11/2026) ──────────────────────
// La règle : les préalables se disent avant le clic, aux mots de la base (CLAUDE.md, « Un exercice validé se fige »). Un refus
// de `valider_exercice`, de ses déclencheurs ou de ses filets différés que l'écran ne dit pas laisserait le cabinet cliquer, et
// le message brut de la base arriverait. Inversement, un préalable bloquant que la base ne tient pas se nomme : l'API
// validerait. Ce test lit le texte EXPORTÉ (supabase/schema/) — jamais une liste tenue de mémoire — et vire au rouge sur :
//   - un refus neuf de `valider_exercice` (un `raise exception`, ou un message d'un `case` qu'un `raise '%'` lève), ou d'une
//     fonction qu'un déclencheur de `exercices_valides` appelle, qui n'est ni dit par un préalable nommé, ni écarté avec sa
//     raison ;
//   - un déclencheur neuf, ou retiré, sur `exercices_valides` ou sur une table que la validation écrit (`ecritures_brouillon`,
//     `soldes_reportes`, `a_nouveaux`) ;
//   - un préalable bloquant neuf de lib/prealablesValidation.ts qui n'est ni tenu par un refus de la base, ni rangé « écran seul ».
// Le récit : HISTORIQUE.md, « LES REFUS DE LA VALIDATION CONFRONTÉS AUX PRÉALABLES DE L'ÉCRAN ».

type Sort =
  | { prealables: readonly string[] }
  // Dit hors des préalables : par la carte qui offre le geste, ou par un onglet qui ne se monte pas.
  | { ecran: string }
  | { inatteignable: string }

const NUMEROTATION = ['numerotation'] as const
const CHAMPS_BNC = ['champs-bnc'] as const
const PAR_CONSTRUCTION_TABLEAU = 'demandeDeValidation (lib/validationExercice.ts) rend toujours un tableau : `n.lignes.map`, `n.aNouveaux.map`.'

// LES REFUS DE `valider_exercice` (le corps de production, `codes_des_clients`, 25/11/2026), message par message.
const REFUS_DE_VALIDER_EXERCICE: Readonly<Record<string, Sort>> = {
  'Seul le chef du cabinet valide un exercice.': { ecran: 'ValidationExerciceCard : le bouton au chef seul (`estChef`), cette phrase aux autres.' },
  'Exercice invalide.': { prealables: ['exercice-hors-bornes', 'exercice-en-cours'] },
  "L'exercice % n'est pas terminé : il se valide une fois clos.": { prealables: ['exercice-en-cours'] },
  "L'exercice % est déjà validé, ou un exercice postérieur l'est.": { prealables: ['deja-valide'] },
  "L'exercice % n'est pas validé : les exercices se valident dans l'ordre.": { prealables: ['ordre'] },
  "L'exercice % précède l'ouverture du dossier : il est dans les comptes repris.": { prealables: ['avant-ouverture'] },
  "L'exercice % porte les à-nouveaux du dossier : il se valide d'abord.": { prealables: ['ouverture-d-abord'] },
  "Des écritures antérieures à l'ouverture du dossier ne sont pas validées : cette période est dans les comptes repris, les retirer ou les redater avant la validation.": { prealables: ['ecritures-anterieures'] },
  "L'exercice % porte des écritures qui ne sont pas validées : les exercices se valident dans l'ordre.": { prealables: ['ecritures-anterieures'] },
  "L'exercice % porte un mouvement du % réservé à l'encaissement de la facture % : le classer par ses encaissements avant la validation.": { prealables: ['mouvements-reserves'] },
  "L'exercice % porte un mouvement du % réservé à la contre-passation d'un encaissement de la facture % : le classer par ses contre-passations avant la validation.": { prealables: ['mouvements-reserves'] },
  "Des mouvements bancaires antérieurs à l'ouverture du dossier restent à traiter : les ignorer avant la validation.": { prealables: ['mouvements-a-traiter'] },
  "L'exercice % porte des mouvements bancaires à traiter : ils se traitent avant la validation.": { prealables: ['mouvements-a-traiter'] },
  "L'exercice % porte un encaissement de la facture % par % du %, sans son mouvement : il manque au relevé, ou n'y est pas rattaché — le rattacher avant la validation.": { prealables: ['encaissements-sans-mouvement'] },
  "L'exercice % porte une vente facturée qui n'est pas écrite : % — l'écrire avant la validation.": { prealables: ['ventes-facturees-a-ecrire'] },
  "L'exercice % porte une vente facturée dont l'écriture proposée n'est plus celle que sa source commande : % — la réécrire avant la validation.": { prealables: ['ventes-facturees-a-ecrire'] },
  "L'exercice % porte l'écriture proposée d'une vente facturée qui n'a plus rien à écrire : % — la retirer avant la validation.": { prealables: ['ventes-facturees-a-ecrire'] },
  "L'exercice % porte une vente facturée qui ne s'écrit pas : % — lever ce qui la retient avant la validation.": { prealables: ['ventes-facturees-a-ecrire'] },
  'La numérotation proposée est illisible.': { inatteignable: PAR_CONSTRUCTION_TABLEAU },
  'Les libellés proposés des à-nouveaux sont illisibles.': { inatteignable: PAR_CONSTRUCTION_TABLEAU },
  "La numérotation proposée ne couvre pas exactement les % écritures de l'exercice %.": { prealables: ['ecritures-orphelines', 'ecritures-a-repartir', 'ventes-facturees-a-ecrire'] },
  "Les libellés proposés ne couvrent pas exactement les % à-nouveaux de l'exercice %.": { inatteignable: 'ouvertureDeLExercice (lib/reportDesSoldes.ts) prend les lignes mêmes de `an_e` — la reprise datée de l’exercice, les soldes reportés du 1er janvier —, lues en entier (sinon `lecture-partielle`).' },
  'Une ligne de la numérotation proposée porte une date de règlement illisible.': { prealables: CHAMPS_BNC },
  "Une ligne de la numérotation proposée porte une date de règlement postérieure à aujourd'hui.": { prealables: CHAMPS_BNC },
  'Une ligne de la numérotation proposée porte un mode de règlement hors de sa liste.': { prealables: CHAMPS_BNC },
  "Une ligne de la numérotation proposée porte une nature d'opération hors de sa liste.": { prealables: CHAMPS_BNC },
  'Une ligne de la numérotation proposée porte un poste de la 2035 hors de sa liste.': { prealables: CHAMPS_BNC },
  "Une ligne de la numérotation proposée porte un poste de la 2035 sans nature d'opération.": { prealables: CHAMPS_BNC },
  "Une ligne de la numérotation proposée porte un poste de la 2035 sur un compte qui n'est ni de charge ni de produit.": { prealables: CHAMPS_BNC },
  'Une ligne de la numérotation proposée porte un poste de la 2035 que son compte ne porte pas : un poste de recettes va sur un compte de produit ; un poste de dépenses, et les débours ou les honoraires rétrocédés qui se déduisent des recettes, sur un compte de charge.': { prealables: CHAMPS_BNC },
  "Les lignes d'une même écriture ne portent pas la même date de règlement.": { prealables: CHAMPS_BNC },
  "Les lignes d'une même écriture ne portent pas le même mode de règlement.": { prealables: CHAMPS_BNC },
  "Les lignes d'une même écriture ne portent pas la même nature d'opération.": { prealables: CHAMPS_BNC },
  "Les lignes d'une même écriture ne portent pas la même identification du client.": { prealables: CHAMPS_BNC },
  "Une ligne de la numérotation proposée identifie le client autrement que par le numéro d'une facture validée du dossier ou par le SIREN qu'elle porte.": { prealables: CHAMPS_BNC },
  "L'exercice % porte le paiement en espèces du % d'une pièce (% €) sans sa contrepartie entière au compte de la caisse : valider sa pièce et générer ses écritures, ou les régénérer, avant la validation — ou retirer ce paiement.": { prealables: ['pieces-a-valider', 'caisse-a-reprendre'] },
  "Une écriture de l'exercice % n'a pas été validée.": { inatteignable: 'Après le refus de couverture, chaque écriture datée de l’exercice est dans `p_lignes`, et celles d’avant son 1er janvier sont refusées plus haut (`ecritures-anterieures`).' },
  "L'exercice % se clôt sur le solde de comptes qui ne sont ni de bilan ni de résultat (%) : il ne se reporte pas, corriger leurs écritures avant la validation.": { prealables: ['report-hors-classes'] },
  "Les soldes de l'exercice % ne s'équilibrent pas, à-nouveaux compris : l'ouverture de l'exercice suivant ne peut pas s'écrire.": { prealables: ['report-desequilibre', 'ecritures-desequilibrees'] },
  // Les deux messages du `raise exception '%', case when v_mode = 'tresorerie' then … else … end`.
  'La 2035 à valider manque.': { inatteignable: 'En trésorerie, Clôture ne donne la carte de validation que par `validationDe(annee, f)`, la 2035 de l’exercice (ClotureTab.tsx).' },
  "Un dossier tenu en engagement n'a pas de 2035.": { inatteignable: 'En engagement, Clôture appelle `validationDe(annee)` sans 2035, et `demandeDeValidation` reçoit alors `null` (useClotureDuDossier.ts).' },
  // Les messages du `case` que `raise exception '%', v_defaut` lève.
  'Une ligne de la numérotation proposée est incomplète.': { prealables: NUMEROTATION },
  'Un à-nouveau proposé est incomplet.': { inatteignable: 'Le libellé d’écriture d’un à-nouveau commence par « À-nouveau » (`libelleEcritureANouveau`), celui de son compte retombe sur son numéro (`libelleCompte`, lib/fec.ts).' },
  "Les numéros d'un journal ne se suivent pas.": { prealables: NUMEROTATION },
  "Les numéros d'un journal ne suivent pas l'ordre des dates.": { prealables: NUMEROTATION },
  "Une écriture n'est pas équilibrée au centime.": { prealables: ['ecritures-desequilibrees'] },
  "Les lignes d'une même écriture ne portent pas la même pièce.": { prealables: NUMEROTATION },
  "Les lignes d'une même écriture ne portent pas la même date.": { prealables: NUMEROTATION },
  'Un même compte porte deux libellés.': { prealables: NUMEROTATION },
  'Un même compte auxiliaire porte deux libellés.': { prealables: NUMEROTATION },
}

const ECLATEMENT = ['ouverture-a-eclater'] as const
// Le filet de la banque partagée (264) dit ses refus aux mots de l'éclatement ; il tire après celui de l'ouverture suivante (261),
// qui les dit d'abord quand l'éclatement de l'exercice suivant se refuse — et le préalable `banque-partagee-retenue` se tait alors.
const BANQUE_PARTAGEE = ['banque-partagee-retenue', 'ouverture-suivante-retenue'] as const
// LA SORTIE D'UNE IMMOBILISATION (conception 63), RANGÉE D'AVANCE (SORTIE8, 05/12/2026) : deux préparées touchent ce que ce test lit.
// La n° 30 (`ecritures_des_sorties`) pose sur le brouillon la garde de la sortie citée ; la n° 33 (`sorties_a_la_validation`), le
// filet différé de `exercices_valides`, dont chaque refus est dit par `sorties-a-ecrire` — qui juge les mêmes sorties, sur la même
// composition (lib/sortiesDeLaValidation.ts). Préparées, elles se confrontent à leur texte (le dernier `describe`, qui simule aussi
// leur rangement) ; rangées dans l'export, elles rejoignent les cartes ci-dessous d'elles-mêmes.
const ECRITURES_DES_SORTIES_EN_BASE = migrationRangee('ecritures_des_sorties')
const FILET_DES_SORTIES_EN_BASE = migrationRangee('sorties_a_la_validation')
const SORTIES = ['sorties-a-ecrire'] as const
// SORTIE-MSG (A) et SORTIE-REPORTEE-Q1 (A), la n° 50 (`remede_de_la_sortie_reportee`, 319) : le remède de la sortie reportée,
// adouci. Rangée dans l'export le 14/12/2026, sa phrase a remplacé celle d'hier d'elle-même ; le retour, son fichier hors de
// l'export, rendrait celle d'hier (src/lib/remedeDeLaSortieReportee.test.ts la confronte).
// VALID-COTIS-Q1 (posée au cabinet le 19/12/2026) : la n° 59 (`cotisations_a_la_validation`, en production depuis le 19/12/2026,
// 329, par l'outil, VALIDCOTIS-migration (A)) pose sur `exercices_valides` le filet différé des cotisations, dont chaque refus est
// dit, aux mots de l'écran, par les deux préalables des cotisations — qui jugent comme lui sous `COTISATIONS_A_LA_VALIDATION_PREVUES`
// levé (lib/cotisationRapprochee.ts : les lignes propres au mouvement, au centime exact). Préparée, elle se confrontait à son texte
// (le dernier `describe`, qui simulait aussi son rangement) ; rangée dans l'export le même jour, elle a rejoint les cartes
// ci-dessous d'elle-même, et le dernier `describe` la lit dans l'export.
const FILET_DES_COTISATIONS_EN_BASE = migrationRangee('cotisations_a_la_validation')
const REFUS_DU_FILET_DES_COTISATIONS: Readonly<Record<string, Sort>> = {
  "Le rapprochement de l'échéance de cotisation du % et du mouvement du % (% €) ne peut pas s'écrire — % : l'annuler dans l'onglet Banque, ou corriger l'échéance, avant la validation de l'exercice %.": { prealables: ['cotisations-rapprochement-refuse'] },
  "L'écriture de l'échéance de cotisation du %, payée par le mouvement du % (% €), manque : l'écrire depuis l'onglet Cotisations avant la validation de l'exercice %.": { prealables: ['cotisations-sans-ecriture'] },
  "L'écriture de l'échéance de cotisation du %, payée par le mouvement du % (% €), n'est plus à jour : l'écrire depuis l'onglet Cotisations avant la validation de l'exercice %.": { prealables: ['cotisations-sans-ecriture'] },
}
// VALID-RAPP-Q1 (25/12/2026) : la n° 75 (`rapprochements_des_pieces_a_la_validation`, en production depuis le 25/12/2026, 337, par
// l'outil, VALIDRAPP-migration (A), après la 76) pose sur `exercices_valides` le filet différé des mouvements rapprochés d'une
// pièce : la ligne de banque de la pièce qui cite le mouvement, au compte de banque du mouvement et à sa date, doit faire son
// montant. Ses deux refus sont dits par les deux préalables des écritures des pièces — la pièce sans aucune écriture
// (`ecritures-a-generer`), ses écritures qui ne suivent plus ses paiements (`desynchronisees`) — qu'elle ne tient qu'en partie : la
// base ne recompose ni la charge, ni la TVA, ni la part personnelle. Préparée, elle se confrontait à son texte (le dernier
// `describe`, qui simulait aussi son rangement) ; rangée dans l'export le même jour, elle a rejoint les cartes ci-dessous d'elle-même,
// et le dernier `describe` la lit dans l'export.
const FILET_DES_RAPPROCHEMENTS_EN_BASE = migrationRangee('rapprochements_des_pieces_a_la_validation')
const REFUS_DU_FILET_DES_RAPPROCHEMENTS: Readonly<Record<string, Sort>> = {
  "L'exercice % porte le mouvement du % (% €), rapproché d'une pièce, sans la ligne de banque de cette pièce : générer ses écritures, ou les régénérer, avant la validation — ou annuler ce rapprochement.": { prealables: ['ecritures-a-generer', 'desynchronisees'] },
  "L'exercice % porte le mouvement du % (% €), rapproché d'une pièce dont la ligne de banque, au compte du mouvement et à sa date, ne fait pas son montant : régénérer ses écritures avant la validation.": { prealables: ['desynchronisees'] },
}
// BIENREPRIS-Q1 (C) : la n° 131 reprend le filet de la n° 75 et lui ajoute deux refus, ceux du paiement de la dette reprise d'un bien
// acquis avant l'ouverture, que le préalable retenu dit (lib/biensReprisPayesApresLOuverture.ts). Rangée, le filet les porte.
const FILET_DE_LA_DETTE_REPRISE_EN_BASE = migrationRangee('paiement_de_la_dette_reprise')
const REFUS_DE_LA_DETTE_REPRISE: Readonly<Record<string, Sort>> = {
  "L'exercice % porte le mouvement du % (% €), rapproché de la facture d'un bien acquis avant l'ouverture du dossier, sans l'écriture du paiement de sa dette reprise : l'écrire depuis la fiche du mouvement, ou annuler ce rapprochement, ou corriger la date d'acquisition du bien, avant la validation.": { prealables: ['biens-repris-payes-apres-l-ouverture-retenus'] },
  "L'exercice % porte le mouvement du % (% €), rapproché de la facture d'un bien acquis avant l'ouverture du dossier, dont l'écriture du paiement de la dette reprise ne fait plus son montant au compte du mouvement et à celui de la dette, à sa date : la réécrire depuis la fiche du mouvement avant la validation.": { prealables: ['biens-repris-payes-apres-l-ouverture-retenus'] },
  // La borne du geste rejugée au 31 décembre (la relecture adverse du 25/12/2026) : la balance reprise baissée après un paiement.
  "L'exercice % porte, au %, des paiements de la dette reprise au compte % pour % €, hors de la dette que la balance reprise y porte (% €) : corriger la balance reprise, ou annuler le rapprochement du paiement en trop, avant la validation.": { prealables: ['paiements-hors-de-la-dette-reprise'] },
}
const REFUS_DE_LA_SORTIE_REPORTEE = migrationRangee('remede_de_la_sortie_reportee')
  ? "L'écriture de la sortie du registre de « % », reportée au %, est encore datée du % : ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l'onglet Immobilisations puis la ressaisir, avant la validation de l'exercice %."
  : "L'écriture de la sortie du registre de « % », reportée au %, est encore datée du % : retirer la sortie depuis l'onglet Immobilisations, puis la ressaisir, avant la validation de l'exercice %."
const REFUS_DU_FILET_DES_SORTIES: Readonly<Record<string, Sort>> = {
  [REFUS_DE_LA_SORTIE_REPORTEE]: { prealables: SORTIES },
  "La dotation % de « % » est encore écrite, alors que le bien sort du registre le % : la retirer avant la validation de l'exercice %, l'écriture de la sortie porte la dotation jusqu'à la veille.": { prealables: SORTIES },
  "La sortie du registre de « % », le %, précède l'acquisition du bien, le % : corriger la sortie, ou la retirer d'abord pour corriger le bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "La sortie du registre de « % », le %, n'est pas après le cumul repris du bien, arrêté au % : corriger la sortie, ou la retirer d'abord pour corriger le bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "La part déduite du cumul repris que porte la sortie du registre de « % », le %, ne va plus de zéro au cumul repris du bien : corriger la sortie, ou la retirer d'abord pour corriger le bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "Le cumul repris de « % », sorti du registre le %, est arrêté au % et suppose un dossier ouvert par une balance reprise : ce dossier n'en a pas — retirer d'abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "Le cumul repris de « % », sorti du registre le %, est arrêté au % : l'ouverture du dossier, le %, en demande un au % — retirer d'abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "« % », sorti du registre le %, n'a pas de nature, qui donne les comptes de l'écriture de sa sortie : retirer d'abord la sortie pour choisir la nature du bien, puis la ressaisir, avant la validation de l'exercice %.": { prealables: SORTIES },
  "La nature de « % », sorti du registre le %, est introuvable : relire le bien avant la validation de l'exercice %.": { prealables: SORTIES },
  "La sortie du registre de « % », le %, n'est pas écrite : l'écrire depuis l'onglet Immobilisations avant la validation de l'exercice %.": { prealables: SORTIES },
  "L'écriture de la sortie du registre de « % », le %, n'a plus rien à écrire : la retirer depuis l'onglet Immobilisations avant la validation de l'exercice %.": { prealables: SORTIES },
  "L'écriture de la sortie du registre de « % », le %, ne suit plus le bien ou la sortie : la réécrire depuis l'onglet Immobilisations avant la validation de l'exercice %.": { prealables: SORTIES },
}
// LES REFUS DES DÉCLENCHEURS DE `exercices_valides`, fonction par fonction. `ouverture_eclatee_attendue` est appelée par les
// deux filets de l'ouverture (259, pour l'exercice validé ; 261, différé, pour le suivant) ; le filet de la banque partagée
// (264, différé, MCBR2-Q2) lit les soldes du 31 décembre (`soldes_des_comptes_au_trente_et_un`, qui ne refuse rien) et refuse
// lui-même.
const HORS_RLS_DE_LA_VALIDATION = 'L’insertion dans `exercices_valides` vient de `valider_exercice` (security definer) : `row_security_active` y est faux, la porte ne juge rien.'
const REFUS_DES_DECLENCHEURS: Readonly<Record<string, Readonly<Record<string, Sort>>>> = {
  garder_frontiere_de_la_tenue: {
    "Le module « Tenue et déclarations » n'est pas ouvert au cabinet de ce dossier : ni validation d'exercice, ni situation publiée, ni écriture libre.": { ecran: 'L’onglet Clôture, où vit la carte de validation, est du module `tenue` (`MODULE_DES_ONGLETS`) : sans lui, il ne se monte pas.' },
  },
  garder_ouverture_eclatee_a_la_validation: {
    'Une écriture éclate l’ouverture de la banque au %, alors que plus rien n’est à éclater : la retirer.': { prealables: ECLATEMENT },
    'L’ouverture du % porte au compte de banque du rôle l’argent de tous les comptes bancaires : l’écriture qui passe le solde de chaque compte à son 512, d’après ses relevés du %, n’est pas écrite.': { prealables: ECLATEMENT },
    'L’écriture qui éclate l’ouverture de la banque au % n’est plus celle que les relevés du % commandent : la réécrire.': { prealables: ECLATEMENT },
  },
  garder_ouverture_suivante_a_la_validation: {},
  garder_banque_partagee_a_la_validation: {
    "Le solde au % du compte bancaire « % » ne se lit sur aucun de ses relevés contrôlés : importer le relevé qui finit ce jour-là, ou celui qui le couvre, avant d'éclater l'ouverture de la banque.": { prealables: BANQUE_PARTAGEE },
    "Les relevés du compte bancaire « % » disent des soldes différents au % : l'un d'eux ne dit pas le bon, et l'ouverture de la banque ne s'éclate pas.": { prealables: BANQUE_PARTAGEE },
    "Les soldes des relevés au % (% €) ne font pas l'ouverture du compte % (% €) : l'ouverture de la banque ne s'éclate pas entre ses comptes.": { prealables: BANQUE_PARTAGEE },
  },
  ...(FILET_DES_SORTIES_EN_BASE ? { garder_sorties_a_la_validation: REFUS_DU_FILET_DES_SORTIES } : {}),
  ...(FILET_DES_COTISATIONS_EN_BASE ? { garder_cotisations_a_la_validation: REFUS_DU_FILET_DES_COTISATIONS } : {}),
  ...(FILET_DES_RAPPROCHEMENTS_EN_BASE ? { garder_rapprochements_des_pieces_a_la_validation: {
    ...REFUS_DU_FILET_DES_RAPPROCHEMENTS, ...(FILET_DE_LA_DETTE_REPRISE_EN_BASE ? REFUS_DE_LA_DETTE_REPRISE : {}) } } : {}),
  // La porte devant les gardes (291, posée sur `exercices_valides` avec la garde du dossier conservé) et cette garde.
  acces_avant_les_gardes: {
    'new row violates row-level security policy for table "%"': { inatteignable: HORS_RLS_DE_LA_VALIDATION },
  },
  garder_dossier_conserve: {
    // Dit avant le clic, aux mots de la base (`refusDuDossierConserve`, lib/departDuClient.ts), depuis le 04/12/2026.
    'Ce dossier est conservé jusqu’au % : %. La conservation se lève dans l’onglet Informations.': { prealables: ['dossier-conserve'] },
  },
  ouverture_eclatee_attendue: {
    "L'exercice % n'a pas encore d'ouverture : elle s'écrira à la validation de l'exercice %, et l'ouverture de la banque s'éclatera ensuite entre ses comptes.": { prealables: ECLATEMENT },
    "Le solde au % du compte bancaire « % » ne se lit sur aucun de ses relevés contrôlés : importer le relevé qui finit ce jour-là, ou celui qui le couvre, avant d'éclater l'ouverture de la banque.": { prealables: ['ouverture-a-eclater', 'ouverture-suivante-retenue'] },
    "Les relevés du compte bancaire « % » disent des soldes différents au % : l'un d'eux ne dit pas le bon, et l'ouverture de la banque ne s'éclate pas.": { prealables: ['ouverture-a-eclater', 'ouverture-suivante-retenue'] },
    "Les soldes des relevés au % (% €) ne font pas l'ouverture du compte % (% €) : l'ouverture de la banque ne s'éclate pas entre ses comptes.": { prealables: ['ouverture-a-eclater', 'ouverture-suivante-retenue'] },
  },
}

// LES DÉCLENCHEURS DES TABLES QUE LA VALIDATION ÉCRIT, chacun avec la fonction qu'il appelle et ce qui le fait se taire sous
// la validation. `colonnes` : un `update of` dont aucune colonne n'est posée par la validation — vérifié contre son `set`.
type SortDuDeclencheur = { fonction: string } & ({ refus: true } | { colonnes: true } | { raison: string })
const HORS_RLS = 'Sous `valider_exercice` (security definer), `row_security_active` est faux : rien à juger.'
/** Les déclencheurs des deux préparées de la sortie sur ces tables, chacune rangée ou non (le dernier `describe` joue les deux). */
function declencheursDesSorties(ecritures: boolean, filet: boolean): Readonly<Record<string, SortDuDeclencheur>> {
  return {
    ...(ecritures ? {
      'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_sortie': { fonction: 'garder_sortie_citee_par_une_ecriture', colonnes: true } as const,
      // Les lignes d'une sortie réservées à la fonction qui les écrit (06/12/2026), sur le modèle de G5.
      'ecritures_brouillon.ecritures_brouillon_sortie_lignes': { fonction: 'garder_lignes_de_la_sortie', raison: 'Un `insert` : la validation n’insère aucune écriture.' } as const,
      'ecritures_brouillon.ecritures_brouillon_sortie_lignes_retrait': { fonction: 'garder_lignes_de_la_sortie', raison: 'Un `delete` : la validation ne supprime aucune écriture.' } as const,
      'ecritures_brouillon.ecritures_brouillon_sortie_lignes_modification': { fonction: 'garder_lignes_de_la_sortie', raison: 'Son `when` retire les colonnes de la validation, comme celui de G5 (vérifié contre son `set`, le dernier `describe`) : il ne se lève pas.' } as const,
    } : {}),
    ...(filet ? { 'exercices_valides.exercices_valides_sorties_ecrites': { fonction: 'garder_sorties_a_la_validation', refus: true } as const } : {}),
  }
}
/** Le déclencheur de la préparée n° 59 sur `exercices_valides`, rangée ou non (le dernier `describe` joue les deux). */
function declencheurDesCotisations(filet: boolean): Readonly<Record<string, SortDuDeclencheur>> {
  return filet ? { 'exercices_valides.exercices_valides_releves_des_cotisations': { fonction: 'garder_cotisations_a_la_validation', refus: true } } : {}
}
/** Le déclencheur de la préparée n° 75 sur `exercices_valides`, rangée ou non (le dernier `describe` joue les deux). */
function declencheurDesRapprochements(filet: boolean): Readonly<Record<string, SortDuDeclencheur>> {
  return filet ? { 'exercices_valides.exercices_valides_releves_des_pieces': { fonction: 'garder_rapprochements_des_pieces_a_la_validation', refus: true } } : {}
}
const DECLENCHEURS: Readonly<Record<string, SortDuDeclencheur>> = {
  ...declencheurDesRapprochements(FILET_DES_RAPPROCHEMENTS_EN_BASE),
  ...declencheursDesSorties(ECRITURES_DES_SORTIES_EN_BASE, FILET_DES_SORTIES_EN_BASE),
  ...declencheurDesCotisations(FILET_DES_COTISATIONS_EN_BASE),
  'exercices_valides.frontiere_de_la_tenue': { fonction: 'garder_frontiere_de_la_tenue', refus: true },
  'exercices_valides.exercices_valides_ouverture_eclatee': { fonction: 'garder_ouverture_eclatee_a_la_validation', refus: true },
  'exercices_valides.exercices_valides_ouverture_suivante': { fonction: 'garder_ouverture_suivante_a_la_validation', refus: true },
  'exercices_valides.exercices_valides_releves_de_la_banque_partagee': { fonction: 'garder_banque_partagee_a_la_validation', refus: true },
  'exercices_valides._acces_avant_les_gardes': { fonction: 'acces_avant_les_gardes', raison: HORS_RLS },
  'exercices_valides.exercices_valides_dossier_conserve': { fonction: 'garder_dossier_conserve', refus: true },
  'ecritures_brouillon.ecritures_brouillon_dossier_conserve': { fonction: 'garder_dossier_conserve', raison: 'Un `insert or update of dossier_id` : la validation n’insère aucune écriture et ne change le dossier d’aucune.' },
  'a_nouveaux._acces_avant_les_gardes': { fonction: 'acces_avant_les_gardes', raison: HORS_RLS },
  'ecritures_brouillon._acces_avant_les_gardes': { fonction: 'acces_avant_les_gardes', raison: HORS_RLS },
  'soldes_reportes._acces_avant_les_gardes': { fonction: 'acces_avant_les_gardes', raison: HORS_RLS },
  'a_nouveaux.a_nouveaux_caisse_jamais_negative_insertion': { fonction: 'garder_la_caisse', raison: 'La validation n’insère aucun à-nouveau.' },
  'a_nouveaux.a_nouveaux_caisse_jamais_negative_modification': { fonction: 'garder_la_caisse', raison: 'La validation ne change que les libellés : la caisse rejugée est celle que la dernière transaction a laissée, jamais négative.' },
  'a_nouveaux.a_nouveaux_caisse_jamais_negative_suppression': { fonction: 'garder_la_caisse', raison: 'La validation ne supprime aucun à-nouveau.' },
  'a_nouveaux.a_nouveaux_figes_par_la_validation': { fonction: 'garder_a_nouveaux_valides', raison: 'La validation ne libelle que la reprise de l’exercice qu’elle valide, le premier (`ouverture-d-abord`) : aucune frontière n’est encore posée.' },
  'a_nouveaux.a_nouveaux_une_seule_ouverture': { fonction: 'a_nouveaux_une_seule_ouverture', raison: 'La validation ne change ni la source ni la date d’un à-nouveau.' },
  'ecritures_brouillon.ecritures_brouillon_caisse': { fonction: 'garder_ecriture_de_caisse', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_comptes_des_pieces': { fonction: 'garder_comptes_des_pieces', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_intangibles': { fonction: 'garder_ecritures_validees', raison: 'Un `insert or delete` : la validation n’insère ni ne supprime d’écriture.' },
  'ecritures_brouillon.ecritures_brouillon_intangibles_modification': { fonction: 'garder_ecritures_validees', raison: 'Une écriture proposée passe à « validée » sous `jd.validation_exercice`, posé pour ce dossier ; aucune n’est déjà validée ni derrière la frontière (`deja-valide`, `ordre`).' },
  'ecritures_brouillon.ecritures_brouillon_libre': { fonction: 'garder_ecriture_libre_du_brouillon', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_ouverture_eclatee': { fonction: 'garder_ecriture_ouverture_eclatee', colonnes: true },
  // La n° 69 (le solde d'ouverture d'un compte ajouté, en production depuis le 29/12/2026, 349) : ses lignes réservées à sa fonction.
  'ecritures_brouillon.ecritures_brouillon_solde_d_ouverture': { fonction: 'garder_ecriture_solde_d_ouverture', raison: 'Un `insert` : la validation n’insère aucune écriture.' },
  'ecritures_brouillon.ecritures_brouillon_solde_d_ouverture_modification': { fonction: 'garder_ecriture_solde_d_ouverture', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_solde_d_ouverture_retrait': { fonction: 'garder_ecriture_solde_d_ouverture', raison: 'Un `delete` : la validation ne supprime aucune écriture.' },
  'ecritures_brouillon.ecritures_brouillon_paiement_personnel': { fonction: 'garder_ecriture_paiement_personnel', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_piece_d_une_facture_reprise': { fonction: 'garder_reglement_d_une_piece_reprise', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_sans_exemplaire_d_une_source': { fonction: 'garder_exemplaire_d_une_source', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_declaration': { fonction: 'garder_citation_dans_son_dossier', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_immobilisation': { fonction: 'garder_citation_entre_dossiers', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_ligne_bancaire': { fonction: 'garder_citation_entre_dossiers', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_piece': { fonction: 'garder_citation_entre_dossiers', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_tient_sa_citation_vehicule': { fonction: 'garder_citation_entre_dossiers', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_vente_facturee': { fonction: 'garder_ecriture_vente_facturee', colonnes: true },
  'ecritures_brouillon.ecritures_brouillon_vente_facturee_lignes': { fonction: 'garder_lignes_de_la_vente_facturee', raison: 'Un `insert or delete` : la validation n’insère ni ne supprime d’écriture.' },
  'ecritures_brouillon.ecritures_brouillon_vente_facturee_lignes_modification': { fonction: 'garder_lignes_de_la_vente_facturee', raison: 'Son `when` retire les colonnes de la validation (gardesDeLaValidationAllegees.test.ts, champsBncFiges.test.ts) : il ne se lève pas.' },
  'soldes_reportes.soldes_reportes_ecrits_par_la_validation': { fonction: 'garder_soldes_reportes', raison: 'Les soldes du 1er janvier s’insèrent, et ceux de l’ouverture se libellent une fois, sous `jd.validation_exercice` posé pour ce dossier.' },
}

/** La raison de `sorties-a-ecrire`, selon que le filet des sorties (la n° 33) est rangé dans l'export ou seulement préparé. */
function raisonDesSortiesAEcrire(filet: boolean): string {
  return filet
    ? 'En partie : le filet des sorties (n° 33) recompose les comptes, les sens, les montants et la date de chaque écriture de sortie ; son libellé, que l’écran compare aussi, non (SORTIE4-Q3).'
    : 'La base ne recompose pas encore l’écriture des sorties du registre : la préparée n° 33 (`sorties_a_la_validation`, SORTIE8) la tiendra.'
}

/** Les deux préalables des cotisations que le filet de la n° 59 tient : rangé, il les tient entiers (les mêmes mouvements de
 *  l'exercice, la même écriture recomposée, au centime exact, aux mots de l'écran) et ils quittent l'écran seul ; préparé, non. */
function cotisationsALEcranSeul(filet: boolean): Readonly<Record<string, string>> {
  return filet ? {} : {
    'cotisations-sans-ecriture': 'La base ne recompose pas encore les écritures des cotisations : la préparée n° 59 (`cotisations_a_la_validation`, VALID-COTIS-Q1) les tiendra.',
    'cotisations-rapprochement-refuse': 'La base ne recompose pas encore les écritures des cotisations : la préparée n° 59 (`cotisations_a_la_validation`, VALID-COTIS-Q1) les tiendra.',
  }
}

/** Les deux préalables des écritures des pièces, selon que le filet des rapprochements (la n° 75) est rangé ou seulement préparé :
 *  rangé, il n'en tient que la ligne de banque d'un mouvement rapproché — « en partie ». */
function piecesALEcranSeul(filet: boolean): Readonly<Record<string, string>> {
  return filet ? {
    'ecritures-a-generer': 'En partie : le filet des rapprochements (n° 75) tient la pièce validée qu’un mouvement de l’exercice paie, sans sa ligne de banque ; une pièce payée par la caisse, ou dont l’écriture ne vient pas d’un paiement, non.',
    'desynchronisees': 'En partie : le filet des rapprochements (n° 75) recompose la seule ligne de banque d’un mouvement rapproché ; la charge, la TVA et la part personnelle, non.',
  } : {
    'ecritures-a-generer': 'La base ne recompose pas les écritures des pièces.',
    'desynchronisees': 'La base ne recompose pas les écritures des pièces.',
  }
}

// LES PRÉALABLES BLOQUANTS QUE LA BASE NE TIENT PAS (l'API validerait). Chacun avec sa raison ; « en partie » quand un refus de
// la base n'en tient qu'un cas.
const ECRAN_SEUL: Readonly<Record<string, string>> = {
  'lecture-partielle': 'Garde de lecture de l’écran : la base lit tout.',
  'exercice-anterieur-d-abord': 'La base ne regarde que les écritures proposées et les mouvements à traiter d’avant : un exercice qui n’a que des pièces validées sans écriture, ou des mouvements rapprochés, serait figé sans validation.',
  'pieces-a-valider': 'En partie : la base ne tient que la pièce qu’un paiement par la caisse cite ; une pièce à valider datée de l’exercice ne la retient pas.',
  'caisse-a-reprendre': 'En partie : la base ne tient que la contrepartie d’un paiement de pièce ; une recette, un retrait ou un versement dont l’écriture ne suit plus, non.',
  'pieces-sans-date': 'La base ne lit pas les pièces.',
  'date-impossible': 'La base ne lit pas les pièces.',
  'inventaire-mal-numerote': 'Le refus d’INV3, préparée, pas en production.',
  'ouverture-sans-reprise': 'MVPD7-Q2 : la base ne confronte pas le relevé à la banque.',
  'soldes-d-ouverture-a-reprendre': 'BANQUE-NEUF-Q1 (A), conception 72 : BANQUENEUF-Q4 (recommandation (B), pas maintenant) — aucun filet en base à la validation, la retenue est d’écran ; la base garantit l’écriture elle-même (sa composition au clic, sa garde).',
  'banque-au-releve-retenue': 'VALID-BANQUE-Q1 (BANQUE_AU_RELEVE_BLOQUANTE_PREVUE levé le 19/12/2026) : une règle d’écran, la base ne confronte pas le relevé à la banque.',
  'ouverture-en-ecart': 'O33-Q1 : la confrontation de l’ouverture au bilan précédent se calcule dans l’application (lib/ouvertureConfrontee.ts).',
  'concordance': 'La base ne recalcule pas la 2035.',
  'exclusions-2035': 'La base ne recalcule pas la 2035.',
  'postes-sans-case': 'La base ne recalcule pas la 2035.',
  'cases-negatives': 'La base ne recalcule pas la 2035.',
  'cases-dont-incoherentes': 'La base ne recalcule pas la 2035.',
  'frais-vehicule-en-double': 'La base ne recalcule pas la 2035.',
  'vehicules-au-reel-a-reprendre': 'La base ne recalcule pas la 2035 (le plafond de l’art. 39, 4 d’un véhicule aux frais réels).',
  'sorties-a-reprendre': 'La base ne recalcule pas la 2035 (la plus ou moins-value d’un bien sorti, l’exonération de l’art. 151 septies).',
  'parts-des-biens-a-reprendre': 'La base ne recalcule pas la 2035 (la part personnelle de la dotation d’un bien mixte, conception 71).',
  ...piecesALEcranSeul(FILET_DES_RAPPROCHEMENTS_EN_BASE),
  'ecritures-sans-objet': 'La base ne recompose pas les écritures des pièces.',
  'sans-categorie': 'La base ne lit pas les catégories des pièces.',
  'devise-non-convertie': 'La base ne lit pas les pièces.',
  'tva-impossible': 'La base ne lit pas les pièces.',
  'doublons-inconnus': 'Garde de lecture de l’écran.',
  'doublon-texte': 'La base ne compare pas les textes lus.',
  'ventes-en-double': 'Le pont des ventes se juge dans l’application (lib/pont.ts).',
  'releves-inconnus': 'Garde de lecture de l’écran.',
  'releve-incoherent': 'Le contrôle du solde du relevé se calcule dans l’application.',
  // BIENREPRIS-Q1 (C), PAIEMENT_DE_LA_DETTE_REPRISE_PREVU baissé : préparée, la n° 131 le tiendra entier (le même mouvement, la même
  // écriture exacte) ; rangée, il quitte l'écran seul.
  ...(FILET_DE_LA_DETTE_REPRISE_EN_BASE ? {} : {
    'biens-repris-payes-apres-l-ouverture-retenus': 'La base ne juge pas encore l’écriture du paiement de la dette reprise d’un bien acquis avant l’ouverture : la préparée n° 131 (`paiement_de_la_dette_reprise`, BIENREPRIS-Q1) la tiendra.',
    'paiements-hors-de-la-dette-reprise': 'La base ne rejuge pas encore la borne de la dette reprise à la validation : la préparée n° 131 (`paiement_de_la_dette_reprise`, la relecture adverse du 25/12/2026) la tiendra.',
  }),
  // VALID-RAPP-Q4 (A) : la base ne lit pas les catégories des pièces.
  'comptes-manquants-retenus': 'VALID-RAPP-Q4 (A) : une règle d’écran, la base ne lit pas les catégories des pièces ; en engagement, la pièce dont la catégorie est sans compte n’écrit pas sa charge, et le filet des rapprochements (n° 75) ne juge que la ligne de banque d’un mouvement rapproché.',
  'releves-qui-ne-tiennent-plus-retenus': 'VALID-RELEVE-Q1 et VALID-RELEVE-Q2 (A) (RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU levé le 25/12/2026) : une règle d’écran, la base ne relit pas les contrôles des relevés ni ne juge leur remède.',
  'affectes-perimes': 'La base ne recompose pas les écritures du relevé.',
  'recettes-affectees-assujetti': 'La base ne recompose pas les écritures du relevé.',
  'ventiles-perimes': 'La base ne recompose pas les écritures du relevé.',
  'ventilations-incoherentes': 'La base ne recompose pas les écritures du relevé.',
  'comptes-de-bilan-perimes': 'La base ne recompose pas les écritures du relevé.',
  'liquidations-tva-perimees': 'La base ne recompose pas les écritures de la TVA.',
  'paiements-tva-perimes': 'La base ne recompose pas les écritures de la TVA.',
  'virements-sans-ecriture': 'La base ne recompose pas les écritures du relevé.',
  'echeances-emprunt-perimees': 'La base ne recompose pas les écritures du relevé.',
  ...cotisationsALEcranSeul(FILET_DES_COTISATIONS_EN_BASE),
  'cotisations-classees-par-categorie': 'COT-Q2 : une règle de l’écran.',
  // Le filet de la n° 59 ne juge pas les paiements depuis le compte personnel : leur écriture s'écrit et se fige avec le paiement.
  'paiements-personnels-a-reprendre': 'La base ne recompose pas les écritures des cotisations.',
  'caisse-negative': 'La garde de la caisse la refuse à chaque écriture ; seule une restauration la laisserait négative.',
  'recettes-de-caisse-a-revoir': 'Une règle de l’écran sur la caisse rejouée.',
  'caisse-paiements-a-retirer': 'Une règle de l’écran sur la caisse rejouée.',
  'rapproches-sans-objet': 'La base ne recompose pas les écritures du relevé.',
  'reglements-groupes-incoherents': 'La base ne recompose pas les écritures du relevé.',
  'pieces-payees-en-trop': 'Les paiements des pièces se calculent dans l’application.',
  'pieces-payees-en-partie': 'Les paiements des pièces se calculent dans l’application.',
  // DEMO2-Q4 : hier la charge seule d'une pièce non payée, écrite, se refusait déséquilibrée ; elle ne s'écrit plus, et la base
  // ne lit pas les pièces sans écriture (la question GEN-Q1).
  'pieces-en-attente-de-paiement': 'Les paiements des pièces se calculent dans l’application, et la base ne lit pas les pièces sans écriture.',
  'immos-sans-justificatif': 'La base ne lit pas les justificatifs des biens.',
  'dotations-a-ecrire': 'La base ne recompose pas les dotations.',
  // SORTIE4, SORTIE8 : le filet en base (la préparée n° 33) recompose l'écriture de chaque sortie ; rangé, il ne tient le préalable
  // qu'en partie — le libellé reste à l'écran.
  'sorties-a-ecrire': raisonDesSortiesAEcrire(FILET_DES_SORTIES_EN_BASE),
  'forfaits-a-ecrire': 'La base ne recompose pas les forfaits kilométriques.',
}

// ── La lecture du texte exporté ─────────────────────────────────────────────────────────────────────────────────────────────

/** Les refus d'une définition : les `raise exception` à message écrit, et les messages qu'un `case` donne à un `raise '%'`. */
function refusDe(definitionLue: string): string[] {
  // Le contrôle des gardiens (02/12/2026) : un refus s'écrit aussi en capitales, replié (`raise exception` puis le message à
  // la ligne), sans son niveau (`raise '…'`, EXCEPTION par défaut), par `using message = '…'`, ou en argument d'un `'%'` —
  // ramenés à la forme que `messagesSql` lit (src/test/raiseSql.ts, partagé, reste tel quel).
  const definition = definitionLue
    .replace(/\braise\s+(?:exception\s+|sqlstate\s+'\w+'\s+)?using\s+message\s*=\s*(?=')/gi, 'raise exception ')
    .replace(/\braise\s+(?:exception\s+)?(?=')/gi, 'raise exception ')
    .replace(/raise exception '%'\s*,\s*(?=')/g, 'raise exception ')
  const ecrits = messagesSql(definition).filter((m) => m !== '%')
  // Un message de `case` : une phrase (un espace, un point final) après `then` ou `else` — les clés des champs du FEC
  // (`then 'date_illisible'`) et les mots d'une valeur (`then 'virement'`) ne le sont pas.
  const deCase = [...definition.matchAll(/\b(?:then|else) '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"))
    .filter((m) => m.includes(' ') && m.endsWith('.'))
  return [...ecrits, ...deCase]
}

const sansCommentaires = (texte: string) => texte.replace(/--[^\n]*/g, '')
// Les chaînes qui citent une instruction (`pg_get_triggerdef(t.oid) = 'CREATE CONSTRAINT TRIGGER …'`), sur une ligne, ne sont
// pas des instructions : une chaîne ne passe jamais la fin de sa ligne ici, capitales ou non.
const sansCitations = (texte: string) => texte.replace(/'(?:[^'\n]|'')*create (?:constraint )?trigger(?:[^'\n]|'')*'/gi, "''")

interface Declencheur { table: string; nom: string; quand: string; fonction: string }
/** Les déclencheurs que l'export laisse sur ces tables, création et retrait rejoués dans l'ordre des fichiers. */
function declencheurs(fichiers: readonly { texte: string }[], tables: readonly string[]): Map<string, Declencheur> {
  const poses = new Map<string, Declencheur>()
  const motif = /\bcreate\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+"?(\w+)"?([^;]*?)\bon\s+(?:public\.)?"?(\w+)"?([^;]*?)\bexecute\s+(?:function|procedure)\s+(?:public\.)?(\w+)|\bdrop\s+trigger\s+(?:if\s+exists\s+)?"?(\w+)"?\s+on\s+(?:public\.)?"?(\w+)"?/gi
  for (const { texte } of fichiers) {
    for (const m of sansCitations(sansCommentaires(texte)).matchAll(motif)) {
      if (m[1] !== undefined) poses.set(`${m[3]}.${m[1]}`, { table: m[3], nom: m[1], quand: `${m[2]} ${m[4]}`.replace(/\s+/g, ' ').trim(), fonction: m[5] })
      else poses.delete(`${m[7]}.${m[6]}`)
    }
  }
  return new Map([...poses].filter(([, d]) => tables.includes(d.table)))
}

/** Les colonnes que `valider_exercice` pose sur `ecritures_brouillon` (le `set` de son `update`). */
function colonnesPoseesSurLeBrouillon(definition: string): string[] {
  const m = /update public\.ecritures_brouillon e\s+set ([\s\S]*?)\s+from jsonb_to_recordset/.exec(definition)
  if (!m) throw new Error('Le `update` de la validation sur le brouillon est introuvable.')
  return [...m[1].matchAll(/(\w+) = /g)].map((x) => x[1])
}

/** Les préalables de `prealablesDeValidation`, chacun bloquant ou non : l'objet qui porte son `id`, lu jusqu'à son accolade. */
function prealablesDuModule(source: string): Map<string, boolean> {
  const debut = source.indexOf('export function prealablesDeValidation(')
  const corps = source.slice(debut, source.indexOf('\n}\n', debut))
  const lus = new Map<string, boolean>()
  for (const m of corps.matchAll(/\bid: '([a-z0-9-]+)'/g)) {
    let i = m.index
    for (let profondeur = 0; i > 0; i--) {
      if (corps[i] === '}') profondeur++
      else if (corps[i] === '{' && profondeur-- === 0) break
    }
    let j = i
    for (let profondeur = 0; j < corps.length; j++) {
      if (corps[j] === '{') profondeur++
      else if (corps[j] === '}' && --profondeur === 0) break
    }
    const bloquant = !/\bbloquant: false\b/.test(corps.slice(i, j))
    lus.set(m[1], (lus.get(m[1]) ?? false) || bloquant)
  }
  return lus
}

const VALIDER = derniereDefinitionSql('valider_exercice')
const MODULE = readFileSync(new URL('./prealablesValidation.ts', import.meta.url), 'utf8')
const PREALABLES = prealablesDuModule(MODULE)
const BLOQUANTS = [...PREALABLES].filter(([, b]) => b).map(([id]) => id)
const TABLES = ['exercices_valides', 'ecritures_brouillon', 'soldes_reportes', 'a_nouveaux'] as const
const DECLENCHEURS_LUS = declencheurs(fichiersDuSchema(), TABLES)
const nonClasses = (refus: readonly string[], classes: Readonly<Record<string, Sort>>) => refus.filter((r) => !(r in classes))
const prealablesDe = (s: Sort) => ('prealables' in s ? s.prealables : [])
const TENUS = new Set([...Object.values(REFUS_DE_VALIDER_EXERCICE), ...Object.values(REFUS_DES_DECLENCHEURS).flatMap((r) => Object.values(r))]
  .flatMap(prealablesDe))

describe('les refus de valider_exercice, confrontés aux préalables de l’écran', () => {
  const refus = refusDe(VALIDER)

  it('lit bien les refus — le plancher qui distingue « rien à redire » d’« aveugle »', () => {
    expect(refus.length).toBeGreaterThanOrEqual(50)
    expect(new Set(refus).size).toBe(refus.length)
  })

  it('chaque refus est dit par un préalable, par l’écran, ou écarté avec sa raison — et la liste ne nomme que des refus de la base', () => {
    expect(nonClasses(refus, REFUS_DE_VALIDER_EXERCICE)).toEqual([])
    expect(Object.keys(REFUS_DE_VALIDER_EXERCICE).filter((m) => !refus.includes(m))).toEqual([])
    expect(Object.keys(REFUS_DE_VALIDER_EXERCICE)).toHaveLength(refus.length)
  })

  it('vire au rouge sur un refus neuf, écrit ou dans un `case`', () => {
    const plante = VALIDER.replace("  if v_defaut is not null then",
      "  if false then\n    raise exception 'Un refus de plus.' using errcode = '23514';\n  end if;\n  if v_defaut is not null then")
    expect(plante).not.toBe(VALIDER)
    expect(nonClasses(refusDe(plante), REFUS_DE_VALIDER_EXERCICE)).toEqual(['Un refus de plus.'])
    const deCase = VALIDER.replace("then 'Un même compte auxiliaire porte deux libellés.'",
      "then 'Un même compte auxiliaire porte deux libellés.'\n      when false then 'Une écriture de trop.'")
    expect(nonClasses(refusDe(deCase), REFUS_DE_VALIDER_EXERCICE)).toEqual(['Une écriture de trop.'])
  })

  // Le contrôle des gardiens (02/12/2026) : le refus neuf, replié ou déguisé.
  it('vire au rouge sur un refus neuf replié, en capitales, sans niveau, par `using message`, ou en argument de `%`', () => {
    const ancre = '  if v_defaut is not null then'
    const plante = (refus: string) => VALIDER.replace(ancre, `  if false then\n    ${refus}\n  end if;\n${ancre}`)
    expect(plante('x')).not.toBe(VALIDER)
    for (const refus of [
      "raise exception\n      'Un refus de plus.'\n      using errcode = '23514';",
      "RAISE EXCEPTION 'Un refus de plus.' USING ERRCODE = '23514';",
      "raise 'Un refus de plus.';",
      "raise exception using message = 'Un refus de plus.', errcode = '23514';",
      "raise sqlstate '23514' using message = 'Un refus de plus.';",
      "raise exception '%', 'Un refus de plus.' using errcode = '23514';",
    ]) expect(nonClasses(refusDe(plante(refus)), REFUS_DE_VALIDER_EXERCICE), refus).toEqual(['Un refus de plus.'])
    // Et leur contrôle : un avis n'est pas un refus.
    expect(nonClasses(refusDe(plante("raise notice 'Un avis.';")), REFUS_DE_VALIDER_EXERCICE)).toEqual([])
  })

  it('le refus que l’écran dit hors des préalables : la carte le dit au caractère près', () => {
    const carte = readFileSync(new URL('../pages/dossier/ValidationExerciceCard.tsx', import.meta.url), 'utf8')
    expect(carte).toContain('Seul le chef du cabinet valide un exercice.')
    expect(carte).toMatch(/!estChef\) return/)
  })

  it('les deux refus de la 2035 : la trésorerie passe sa 2035, l’engagement aucune', () => {
    const cloture = readFileSync(new URL('../pages/dossier/ClotureTab.tsx', import.meta.url), 'utf8')
    expect(cloture.match(/validationDe\(annee, f\)/g)).toHaveLength(1)
    expect(cloture.match(/validationDe\(annee\)/g)).toHaveLength(1)
  })
})

describe('les déclencheurs de la validation, confrontés aux préalables de l’écran', () => {
  it('chaque déclencheur des tables que la validation écrit est rangé, et seulement eux', () => {
    expect(DECLENCHEURS_LUS.size).toBeGreaterThanOrEqual(20)
    expect([...DECLENCHEURS_LUS.keys()].filter((k) => !(k in DECLENCHEURS)).sort()).toEqual([])
    expect(Object.keys(DECLENCHEURS).filter((k) => !DECLENCHEURS_LUS.has(k)).sort()).toEqual([])
    for (const [cle, d] of DECLENCHEURS_LUS) expect(d.fonction, cle).toBe(DECLENCHEURS[cle].fonction)
  })

  it('un `update of` rangé « colonnes » ne porte aucune colonne que la validation pose', () => {
    const posees = colonnesPoseesSurLeBrouillon(VALIDER)
    expect(posees).toEqual(expect.arrayContaining(['statut', 'valide_le', 'journal_code', 'numero_ecriture', 'identification_client']))
    for (const [cle, sort] of Object.entries(DECLENCHEURS)) {
      if (!('colonnes' in sort)) continue
      const quand = DECLENCHEURS_LUS.get(cle)!.quand
      const colonnes = /\bupdate of ([\w, ]+?)(?: or | for |$)/i.exec(quand)?.[1].split(/\s*,\s*/) ?? []
      expect(colonnes.length, cle).toBeGreaterThan(0)
      expect(colonnes.filter((c) => posees.includes(c)), cle).toEqual([])
    }
  })

  it('chaque refus d’une fonction de déclencheur de `exercices_valides` est dit, ou écarté avec sa raison', () => {
    const appelees = [...DECLENCHEURS_LUS.values()].filter((d) => d.table === 'exercices_valides').map((d) => d.fonction)
    // Le filet de l'exercice suivant n'a pas de refus à lui : il appelle le calcul de l'éclatement, rangé avec lui.
    expect(derniereDefinitionSql('garder_ouverture_suivante_a_la_validation')).toContain('public.ouverture_eclatee_attendue(new.dossier_id, new.annee + 1)')
    expect(derniereDefinitionSql('garder_ouverture_eclatee_a_la_validation')).toContain('public.ouverture_eclatee_attendue(new.dossier_id, new.annee)')
    // Le filet de la banque partagée (264) lit les soldes de l'éclatement, sans son calcul, et refuse lui-même, à ses mots.
    expect(derniereDefinitionSql('garder_banque_partagee_a_la_validation')).toContain('public.soldes_des_comptes_au_trente_et_un(new.dossier_id, new.annee)')
    expect(derniereDefinitionSql('garder_banque_partagee_a_la_validation')).not.toContain('ouverture_eclatee_attendue')
    expect([...appelees, 'ouverture_eclatee_attendue'].sort()).toEqual(Object.keys(REFUS_DES_DECLENCHEURS).sort())
    for (const [fonction, classes] of Object.entries(REFUS_DES_DECLENCHEURS)) {
      const lus = refusDe(derniereDefinitionSql(fonction))
      expect(nonClasses(lus, classes), fonction).toEqual([])
      expect(Object.keys(classes).filter((m) => !lus.includes(m)), fonction).toEqual([])
    }
  })

  it('la frontière de la tenue : l’onglet de la validation est du module `tenue`', () => {
    const modules = readFileSync(new URL('./modulesDuCabinet.ts', import.meta.url), 'utf8')
    expect(modules).toMatch(/\n {2}cloture: 'tenue',/)
  })

  it('vire au rouge sur un déclencheur neuf, et sur un déclencheur retiré', () => {
    const neuf = { texte: 'create trigger un_de_plus after insert on public.exercices_valides for each row execute function public.f();' }
    const retire = { texte: 'drop trigger frontiere_de_la_tenue on public.exercices_valides;' }
    expect([...declencheurs([...fichiersDuSchema(), neuf], TABLES).keys()].filter((k) => !(k in DECLENCHEURS))).toEqual(['exercices_valides.un_de_plus'])
    expect(declencheurs([...fichiersDuSchema(), retire], TABLES).has('exercices_valides.frontiere_de_la_tenue')).toBe(false)
  })
})

describe('les préalables bloquants de l’écran, confrontés aux refus de la base', () => {
  it('lit bien les préalables — le plancher, et l’attention n’est pas lue comme un bloquant', () => {
    expect(BLOQUANTS.length).toBeGreaterThanOrEqual(60)
    expect(PREALABLES.get('banque-au-releve')).toBe(false)
    expect(PREALABLES.get('mouvements-a-traiter')).toBe(true)
  })

  it('chaque préalable nommé par un refus existe, et est bloquant', () => {
    for (const id of TENUS) expect(PREALABLES.get(id), id).toBe(true)
  })

  it('chaque préalable bloquant est tenu par un refus de la base, ou rangé « écran seul » avec sa raison', () => {
    expect(BLOQUANTS.filter((id) => !TENUS.has(id) && !(id in ECRAN_SEUL))).toEqual([])
    expect(Object.keys(ECRAN_SEUL).filter((id) => PREALABLES.get(id) !== true)).toEqual([])
    // Rangé « écran seul » et tenu à la fois : seulement « en partie ».
    for (const id of Object.keys(ECRAN_SEUL).filter((x) => TENUS.has(x))) expect(ECRAN_SEUL[id], id).toMatch(/^En partie : /)
  })
})

// SORTIE8 : les deux préparées de la sortie qui touchent ce test (n° 30, n° 33), confrontées d'avance — leurs refus à leur texte,
// et leur rangement simulé (l'export, plus la n° 26 qu'elles supposent et elles-mêmes) contre les cartes qui l'attendent.
describe('la sortie d’une immobilisation devant la validation (les préparées n° 30 et 33), rangée d’avance', () => {
  const PREPAREES_DE_LA_SORTIE = /_(sorties_d_immobilisations|ecritures_des_sorties|sorties_a_la_validation)\.sql$/
  const simulee = [...fichiersDuSchema(), ...fichiersPrepares().filter((f) => PREPAREES_DE_LA_SORTIE.test(f.chemin))]
  const definitions = definitionsSql('garder_sorties_a_la_validation', simulee)

  it('chaque refus du filet est dit par `sorties-a-ecrire`, bloquant — et la liste ne nomme que ses refus', () => {
    expect(definitions.length).toBeGreaterThan(0)
    const lus = refusDe(definitions[definitions.length - 1].definition)
    expect(lus).toHaveLength(12)
    expect(nonClasses(lus, REFUS_DU_FILET_DES_SORTIES)).toEqual([])
    expect(Object.keys(REFUS_DU_FILET_DES_SORTIES).filter((m) => !lus.includes(m))).toEqual([])
    for (const sort of Object.values(REFUS_DU_FILET_DES_SORTIES)) for (const id of prealablesDe(sort)) expect(PREALABLES.get(id), id).toBe(true)
    // Le contrôle : un refus de plus vire au rouge.
    const plante = definitions[definitions.length - 1].definition.replace('  for v_sortie in', "  raise exception 'Un refus de plus.' using errcode = '23514';\n  for v_sortie in")
    expect(nonClasses(refusDe(plante), REFUS_DU_FILET_DES_SORTIES)).toEqual(['Un refus de plus.'])
  })

  it('rangées, chaque déclencheur des tables de la validation est attendu, le `update of` de la n° 30 hors des colonnes de la validation', () => {
    const lus = declencheurs(simulee, TABLES)
    const carte = { ...DECLENCHEURS, ...declencheursDesSorties(true, true) }
    expect([...lus.keys()].filter((k) => !(k in carte)).sort()).toEqual([])
    expect(Object.keys(carte).filter((k) => !lus.has(k)).sort()).toEqual([])
    for (const [cle, d] of lus) expect(d.fonction, cle).toBe(carte[cle].fonction)
    const posees = colonnesPoseesSurLeBrouillon(VALIDER)
    const quand = lus.get('ecritures_brouillon.ecritures_brouillon_tient_sa_citation_sortie')!.quand
    const colonnes = /\bupdate of ([\w, ]+?)(?: or | for |$)/i.exec(quand)?.[1].split(/\s*,\s*/) ?? []
    expect(colonnes).toEqual(['sortie_id', 'dossier_id'])
    expect(colonnes.filter((c) => posees.includes(c))).toEqual([])
    // La garde des lignes d'une sortie (06/12/2026) : son `when` de modification retire des deux côtés, et dans le même ordre, les
    // colonnes que la validation pose — ni plus, ni moins ; l'insertion et le retrait ne se jugent que pour une ligne qui cite une sortie.
    const modification = lus.get('ecritures_brouillon.ecritures_brouillon_sortie_lignes_modification')!.quand
    const retirees = [...modification.matchAll(/- array\[([^\]]*)\]/g)].map((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]))
    expect(retirees).toHaveLength(2)
    for (const r of retirees) expect(r).toEqual(posees)
    expect(modification).toMatch(/^before update for each row when \(\(old\.sortie_id is not null or new\.sortie_id is not null\) and \(to_jsonb\(new\)/i)
    expect(lus.get('ecritures_brouillon.ecritures_brouillon_sortie_lignes')!.quand).toMatch(/^before insert for each row when \(new\.sortie_id is not null\)$/i)
    expect(lus.get('ecritures_brouillon.ecritures_brouillon_sortie_lignes_retrait')!.quand).toMatch(/^before delete for each row when \(old\.sortie_id is not null\)$/i)
    // Le filet se tait sous le rôle de l'API (la restauration), comme ceux de l'ouverture suivante et de la banque partagée.
    expect(lus.get('exercices_valides.exercices_valides_sorties_ecrites')!.quand).toMatch(/^after insert\b.*\bdeferrable initially deferred for each row when \(current_user <> 'authenticated'\)$/i)
  })

  it('rangé, le filet tient `sorties-a-ecrire` en partie seulement ; préparé, pas du tout', () => {
    expect(raisonDesSortiesAEcrire(true)).toMatch(/^En partie : /)
    expect(raisonDesSortiesAEcrire(false)).not.toMatch(/^En partie : /)
    expect(ECRAN_SEUL['sorties-a-ecrire']).toBe(raisonDesSortiesAEcrire(FILET_DES_SORTIES_EN_BASE))
  })
})

// VALID-COTIS-Q1 : la n° 59, confrontée d'avance quand elle était préparée — ses refus à son texte, et son rangement simulé
// (l'export, plus elle) contre les cartes qui l'attendaient ; rangée dans l'export (329), l'export seul la porte, et le filtre des
// préparées ne rend plus rien.
describe('le filet des cotisations devant la validation (la n° 59), rangé dans l’export', () => {
  const simulee = [...fichiersDuSchema(), ...fichiersPrepares().filter((f) => /_cotisations_a_la_validation\.sql$/.test(f.chemin))]
  const definitions = definitionsSql('garder_cotisations_a_la_validation', simulee)

  it('chaque refus du filet est dit par un préalable des cotisations, bloquant — et la liste ne nomme que ses refus', () => {
    expect(definitions).toHaveLength(1)
    const lus = refusDe(definitions[0].definition)
    expect(lus).toHaveLength(3)
    expect(nonClasses(lus, REFUS_DU_FILET_DES_COTISATIONS)).toEqual([])
    expect(Object.keys(REFUS_DU_FILET_DES_COTISATIONS).filter((m) => !lus.includes(m))).toEqual([])
    for (const sort of Object.values(REFUS_DU_FILET_DES_COTISATIONS)) for (const id of prealablesDe(sort)) expect(PREALABLES.get(id), id).toBe(true)
    // Le contrôle : un refus de plus vire au rouge, et une raison du `case` (sans point final) n'est pas lue comme un refus.
    const plante = definitions[0].definition.replace('  for v_paiement in', "  raise exception 'Un refus de plus.' using errcode = '23514';\n  for v_paiement in")
    expect(plante).not.toBe(definitions[0].definition)
    expect(nonClasses(refusDe(plante), REFUS_DU_FILET_DES_COTISATIONS)).toEqual(['Un refus de plus.'])
  })

  it('rangée, chaque déclencheur des tables de la validation est attendu, le sien différé et muet sous le rôle de l’API', () => {
    const lus = declencheurs(simulee, TABLES)
    const carte = { ...DECLENCHEURS, ...declencheurDesCotisations(true) }
    expect([...lus.keys()].filter((k) => !(k in carte)).sort()).toEqual([])
    expect(Object.keys(carte).filter((k) => !lus.has(k)).sort()).toEqual([])
    for (const [cle, d] of lus) expect(d.fonction, cle).toBe(carte[cle].fonction)
    expect(lus.get('exercices_valides.exercices_valides_releves_des_cotisations')!.quand).toMatch(/^after insert\b.*\bdeferrable initially deferred for each row when \(current_user <> 'authenticated'\)$/i)
  })

  it('rangé, le filet tient les deux préalables des cotisations, qui quittent l’écran seul ; préparé, ils y restent', () => {
    expect(cotisationsALEcranSeul(true)).toEqual({})
    expect(Object.keys(cotisationsALEcranSeul(false)).sort()).toEqual(['cotisations-rapprochement-refuse', 'cotisations-sans-ecriture'])
    for (const raison of Object.values(cotisationsALEcranSeul(false))) expect(raison).not.toMatch(/^En partie : /)
    const tenus = new Set(Object.values(REFUS_DU_FILET_DES_COTISATIONS).flatMap(prealablesDe))
    expect([...tenus].sort()).toEqual(['cotisations-rapprochement-refuse', 'cotisations-sans-ecriture'])
    for (const id of Object.keys(cotisationsALEcranSeul(false))) expect(ECRAN_SEUL[id] === undefined, id).toBe(FILET_DES_COTISATIONS_EN_BASE)
  })
})

// VALID-RAPP-Q1 : la n° 75, confrontée d'avance quand elle était préparée — ses refus à son texte, et son rangement simulé
// (l'export, plus elle) contre les cartes qui l'attendaient ; rangée dans l'export (337), l'export seul la porte, et le filtre des
// préparées ne rend plus rien. Depuis le 29/12/2026, la n° 131 (344) reprend ce filet dans l'export : la définition jugée ici est
// celle de la n° 75 seule, son fichier.
describe('le filet des rapprochements des pièces devant la validation (la n° 75), rangé dans l’export', () => {
  const simulee = [...fichiersDuSchema(), ...fichiersPrepares().filter((f) => /_rapprochements_des_pieces_a_la_validation\.sql$/.test(f.chemin))]
  const definitions = definitionsSql('garder_rapprochements_des_pieces_a_la_validation', simulee)
    .filter((d) => /_rapprochements_des_pieces_a_la_validation\.sql$/.test(d.chemin))

  it('chaque refus du filet est dit par un préalable des écritures des pièces, bloquant — et la liste ne nomme que ses refus', () => {
    expect(definitions).toHaveLength(1)
    const lus = refusDe(definitions[0].definition)
    expect(lus).toHaveLength(2)
    expect(nonClasses(lus, REFUS_DU_FILET_DES_RAPPROCHEMENTS)).toEqual([])
    expect(Object.keys(REFUS_DU_FILET_DES_RAPPROCHEMENTS).filter((m) => !lus.includes(m))).toEqual([])
    for (const sort of Object.values(REFUS_DU_FILET_DES_RAPPROCHEMENTS)) for (const id of prealablesDe(sort)) expect(PREALABLES.get(id), id).toBe(true)
    // Le contrôle : un refus de plus vire au rouge.
    const plante = definitions[0].definition.replace('  for v_mouvement in', "  raise exception 'Un refus de plus.' using errcode = '23514';\n  for v_mouvement in")
    expect(plante).not.toBe(definitions[0].definition)
    expect(nonClasses(refusDe(plante), REFUS_DU_FILET_DES_RAPPROCHEMENTS)).toEqual(['Un refus de plus.'])
  })

  it('rangée, chaque déclencheur des tables de la validation est attendu, le sien différé et muet sous le rôle de l’API', () => {
    const lus = declencheurs(simulee, TABLES)
    const carte = { ...DECLENCHEURS, ...declencheurDesRapprochements(true) }
    expect([...lus.keys()].filter((k) => !(k in carte)).sort()).toEqual([])
    expect(Object.keys(carte).filter((k) => !lus.has(k)).sort()).toEqual([])
    for (const [cle, d] of lus) expect(d.fonction, cle).toBe(carte[cle].fonction)
    expect(lus.get('exercices_valides.exercices_valides_releves_des_pieces')!.quand).toMatch(/^after insert\b.*\bdeferrable initially deferred for each row when \(current_user <> 'authenticated'\)$/i)
  })

  it('rangé, le filet tient les deux préalables des pièces en partie seulement ; préparé, pas du tout', () => {
    for (const raison of Object.values(piecesALEcranSeul(true))) expect(raison).toMatch(/^En partie : /)
    for (const raison of Object.values(piecesALEcranSeul(false))) expect(raison).not.toMatch(/^En partie : /)
    const tenus = new Set(Object.values(REFUS_DU_FILET_DES_RAPPROCHEMENTS).flatMap(prealablesDe))
    expect([...tenus].sort()).toEqual(['desynchronisees', 'ecritures-a-generer'])
    for (const id of tenus) expect(ECRAN_SEUL[id]).toBe(piecesALEcranSeul(FILET_DES_RAPPROCHEMENTS_EN_BASE)[id])
  })
})

// BIENREPRIS-Q1 (C) : la n° 131, confrontée d'avance — le filet qu'elle reprend, ses refus à son texte (les deux de la n° 75, les
// deux du paiement de la dette reprise et la borne rejugée au 31 décembre), chacun dit par un préalable bloquant. Rangée dans l'export
// le 29/12/2026 (344, collée), l'export seul la porte : sa définition est la dernière.
describe('le filet des rapprochements repris par la n° 131, rangé dans l’export', () => {
  const simulee = [...fichiersDuSchema(), ...fichiersPrepares().filter((f) =>
    /_rapprochements_des_pieces_a_la_validation\.sql$|_paiement_de_la_dette_reprise\.sql$/.test(f.chemin) && !/\/retour\//.test(f.chemin))]
  const definitions = definitionsSql('garder_rapprochements_des_pieces_a_la_validation', simulee)
  const carte = { ...REFUS_DU_FILET_DES_RAPPROCHEMENTS, ...REFUS_DE_LA_DETTE_REPRISE }

  it('chaque refus du filet repris est dit par un préalable bloquant — et la carte ne nomme que ses refus', () => {
    expect(definitions.length).toBeGreaterThanOrEqual(1)
    const lus = refusDe(definitions.at(-1)!.definition)
    expect(lus).toHaveLength(5)
    expect(nonClasses(lus, carte)).toEqual([])
    expect(Object.keys(carte).filter((m) => !lus.includes(m))).toEqual([])
    for (const sort of Object.values(carte)) for (const id of prealablesDe(sort)) expect(PREALABLES.get(id), id).toBe(true)
  })

  it('préparée, le préalable des biens repris reste à l’écran seul, sous sa raison ; rangée, il en sort', () => {
    expect(ECRAN_SEUL['biens-repris-payes-apres-l-ouverture-retenus'] === undefined).toBe(FILET_DE_LA_DETTE_REPRISE_EN_BASE)
    expect(ECRAN_SEUL['paiements-hors-de-la-dette-reprise'] === undefined).toBe(FILET_DE_LA_DETTE_REPRISE_EN_BASE)
    expect(PREALABLES.get('biens-repris-payes-apres-l-ouverture-retenus')).toBe(true)
    expect(PREALABLES.get('paiements-hors-de-la-dette-reprise')).toBe(true)
    expect(PREALABLES.get('biens-repris-payes-apres-l-ouverture')).toBe(false)
  })
})

