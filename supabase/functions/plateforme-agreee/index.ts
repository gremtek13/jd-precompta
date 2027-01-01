// Edge Function : la réception et l'émission des factures électroniques par la plateforme agréée du client (ligne 28.5
// de la feuille de route, étapes b et c).
//
// Depuis le 1er septembre 2026, toute entreprise reçoit ses factures par une plateforme agréée — la sienne, qu'elle
// a choisie. Le cabinet a décidé (07/10/2026) de se brancher sur la plateforme de CHAQUE client plutôt que d'en
// imposer une, par l'API de flux que publient les plateformes, dite « API AFNOR » — Super PDP, banqup et Generix la
// documentent, et un logiciel qui s'y branche une fois doit pouvoir rejoindre toute plateforme qui la propose
// (Super PDP, 12/03/2026) —, et l'entreprise ouvre au cabinet une identité OAuth2 (« client credentials ») sur la
// sienne. Ce que la fonction attend d'une plateforme (routes, champs, pagination, erreurs) est tiré de ces
// documentations PUBLIQUES et de leurs clients publiés, jamais de la norme AFNOR elle-même, dont l'éditeur interdit
// l'exploitation par une IA (décision du cabinet du 07/10/2026). Cette fonction est le
// SEUL point de contact avec ces plateformes, et la seule à lire ou écrire `connexions_plateformes` (RLS sans aucune
// policy : refus total côté navigateur, voir supabase/essais/receptionPlateforme.sql). Le secret ne quitte jamais
// le serveur : il ouvre toutes les factures de l'entreprise, reçues comme émises.
//
// Onze actions, chacune réservée au droit que sa ligne de `QUI_PEUT_QUOI` exige (espace client, étape P3) : le cabinet
// du dossier pour toutes, et le client dont l'accès porte la case « Ventes » pour celles de sa vente — tout sauf la
// réception des factures d'achat. Les droits se lisent par `droits_sur_le_dossier`, avec le jeton de l'appelant (bloc
// droitsDeLAppelant), AVANT toute lecture de la connexion et tout appel à la plateforme :
//   - statut       la connexion du dossier, SANS appel extérieur : c'est le seul appel que l'écran fait en s'ouvrant ;
//   - enregistrer  les adresses, l'identifiant, le secret, l'organisation et la portée — vérifiés ici, pas seulement
//                  par la base : la fonction y envoie un secret ;
//   - retirer      supprime la connexion (rien n'est à refermer chez la plateforme : c'est l'entreprise qui retire
//                  l'accès qu'elle a ouvert, et l'écran le lui fait dire) ;
//   - tester       obtient un jeton, interroge `GET /v1/healthcheck` et fait une recherche qui ne rend rien ;
//   - lister       les factures mises à jour depuis le point de reprise, RENDUES au navigateur : rien n'est écrit
//                  ici — c'est l'écran qui importe, sur le clic, par le chemin d'un dépôt ;
//   - telecharger  un document d'UNE facture : l'original, ou la version lisible d'un original XML ;
//   - retenir      avance le point de reprise une fois l'import fait, jamais au-delà de ce qui est sûr ;
//   - repartir     remet le point de reprise au début, sur le clic du cabinet : après un SIRET du dossier corrigé,
//                  une facture écartée comme destinée à une autre entreprise, ou une pièce supprimée par erreur. Les
//                  factures déjà importées sont reconnues à leur flux et ne reviennent pas en double ;
//   - deposer      transmet une facture VALIDÉE du dossier : la fonction la relit en base, la juge (`refusEmission`) AVANT
//                  tout appel, l'écrit en CII par le générateur que src/lib fait juger au validateur officiel de la norme,
//                  réserve sa transmission (une seule active par facture) et la dépose ;
//   - suivre       relit chez la plateforme l'accusé d'un dépôt — ou le retrouve par son identifiant de suivi quand la
//                  réponse au dépôt s'est perdue — et l'enregistre ;
//   - lister_achats, recevoir_achat  la réception des factures d'ACHAT par l'accès « Achats » (étape B4r, bloc RÉCEPTION
//                  PAR LE CLIENT) : la case « Achats » exigée, les achats seuls, le point de reprise ni lu ni écrit, et la
//                  pièce écrite ici, à la clé secrète, après la vérification de son acheteur ;
//   - relever      lit les statuts du cycle de vie des factures ÉMISES (un refus, un rejet, un litige, un paiement…),
//                  les rattache à une facture validée du dossier et les écrit, une fois par flux (bloc CYCLE DE VIE) :
//                  un refus lu fait refuser, en base, l'encaissement, la déclaration et la transmission de la facture.
//
// UNE connexion par dossier (la clé primaire de la table est le dossier) : un dossier est UNE entreprise, qui a UNE
// plateforme de réception.
//
// LE POINT DE REPRISE N'EST QU'UNE ÉCONOMIE, JAMAIS UNE GARANTIE : ce qui empêche une facture d'entrer deux fois,
// c'est son flux (`pieces_flux_unique` : le dossier, l'hôte de la plateforme et l'identifiant du flux). Une recherche
// qui repart trop tôt relit des factures déjà importées, que l'écran écarte ; une recherche qui repartirait trop tard
// en perdrait. D'où les règles du bloc CURSEUR : il n'avance que sur ce que l'écran a réellement traité, jamais à
// moins d'une heure de maintenant, et ne recule jamais.
//
// CE QUI SORT VERS LE NAVIGATEUR EST BORNÉ : ni le secret, ni le jeton, ni une réponse brute de la plateforme — des
// champs lus et vérifiés, et pour un document, des octets dont la nature (PDF ou XML) est contrôlée. L'adresse est
// saisie par le cabinet, donc la fonction refuse de l'envoyer ailleurs que vers un nom de domaine public en https
// (bloc ADRESSES), ne suit aucune redirection sauf pour un fichier, et sans jamais porter le jeton chez un autre hôte.
// Les journaux ne portent que des nombres et des codes de retour, jamais une adresse, un nom ou un identifiant.

import { createClient } from "npm:@supabase/supabase-js@2"

const DELAI_APPEL_MS = 25_000
// La plateforme coupe une fonction à 150 s, sans un mot et en perdant tout (voir extract-piece). La recherche page à
// page s'arrête bien avant, et le DIT.
const BUDGET_RECHERCHE_MS = 100_000
const MAX_PAGES = 20
// Une page de 100 résultats au plus : le maximum que publie banqup (25 par défaut), et celui que le client pyfrctc
// demande à Super PDP.
const TAILLE_PAGE = 100
// Ce que l'écran importe en une fois : chaque facture coûte deux téléchargements et un dépôt. Au-delà, la liste se dit
// incomplète, l'écran importe ce lot, retient son point de reprise, et la récupération suivante continue.
const MAX_FLUX = 100
const MAX_JSON_OCTETS = 2 * 1024 * 1024
// Le plafond de la lecture d'une pièce (`extract-piece`) : une facture plus lourde se récupère sur la plateforme.
const MAX_FICHIER_OCTETS = 10 * 1024 * 1024
const MAX_REDIRECTIONS = 3
// LE MUR DU RÉSEAU (relecture adverse du 12/12/2026) : chaque appel est borné à 25 s, mais une action en enchaîne plusieurs —
// le jeton (deux formes), la description, l'original et la version lisible, chacun redirigé jusqu'à trois fois : neuf appels
// et plus de 200 s au pire, quand la plateforme coupe la fonction à 150 s, sans un mot et en perdant tout — des fichiers
// déposés sans pièce, une réponse jamais rendue. Aucun appel ne part donc après 120 s, et aucun ne dure au-delà : ce qui reste
// (les dépôts, l'écriture de la pièce) tient dans les trente secondes d'après. Le relevé des statuts tenait déjà dans ce mur
// (aucun téléchargement après 95 s, 25 s chacun).
const MUR_DU_RESEAU_MS = 120_000
// Le relevé des statuts du cycle de vie (bloc CYCLE DE VIE) fait tout dans l'appel, sous le même mur : la recherche
// s'arrête à 40 s, aucun téléchargement ne commence après 95 s — chacun dure 25 s au plus —, et cinquante statuts au plus
// se lisent par appel. Au-delà, le relevé le dit, et le suivant continue. Un statut tient en quelques kilo-octets : un
// million d'octets est le plafond de son analyseur (cdarRecu).
const BUDGET_RECHERCHE_STATUTS_MS = 40_000
const BUDGET_TELECHARGEMENTS_STATUTS_MS = 95_000
const MAX_STATUTS = 50
const MAX_STATUT_OCTETS = 1_000_000

// QUI PEUT QUOI (conception de l'espace client, §3.5) : le droit que chaque action exige — « ventes », le cabinet du
// dossier ou un accès client qui porte la case « Ventes » ; « cabinet », le cabinet seul. Un changement de décision est
// une ligne. HYPOTHÈSE EC-Q4 (« le client relie aussi sa plateforme »), recommandée au cabinet et PAS ENCORE TRANCHÉE :
// `enregistrer`, `retirer` et `tester` sont ouverts au client ; « le cabinet seul » les fait passer à « cabinet ».
const QUI_PEUT_QUOI: Readonly<Record<string, DroitExige>> = {
  statut: "ventes",
  enregistrer: "ventes", // EC-Q4
  retirer: "ventes", // EC-Q4
  tester: "ventes", // EC-Q4
  // La réception des factures d'ACHAT en pièces « à valider » reste au cabinet (conception, §5.5).
  lister: "cabinet",
  telecharger: "cabinet",
  retenir: "cabinet",
  repartir: "cabinet",
  deposer: "ventes",
  suivre: "ventes",
  relever: "ventes",
}
const ACTIONS = Object.keys(QUI_PEUT_QUOI)
// LA RÉCEPTION PAR LE CLIENT « ACHATS » (étape B4r, bloc RÉCEPTION PAR LE CLIENT) : deux actions hors de la table, qui
// exigent la case « Achats » (migration B1), lue à part ; le cabinet garde `lister`, `telecharger`, `retenir` et `repartir`.
const RECEPTION_PAR_LE_CLIENT: Readonly<Record<string, "achats">> = { lister_achats: "achats", recevoir_achat: "achats" }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// L'identifiant d'un flux que le NAVIGATEUR demande (`telecharger`, `recevoir_achat`) : la forme d'un flux (bloc FLUX), et
// jamais « . » ni « .. », que `encodeURIComponent` laisse tels quels et que l'adresse résout (RFC 3986, § 5.2.4) vers une
// AUTRE route de la plateforme — `/v1/flows/..` devient `/v1/` —, appelée avec le jeton du cabinet (relecture de sécurité
// de B4r, 12/11/2026).
const FLUX_DEMANDE = /^(?!\.{1,2}$)[!-~]{1,200}$/
const COLONNES = "dossier_id, nom, url_flux, url_jeton, client_id, client_secret, organisation_id, portee, " +
  "recherche_depuis, derniere_recuperation, cycle_vie_depuis, cycle_vie_lu_le, created_at, updated_at"
// L'AUTEUR DE LA CONNEXION (B4RS-Q1, tranchée par le cabinet le 12/11/2026 : « (B) Garder EC-Q4, refuser sur une connexion
// écrite par un client ») : la migration `auteur_des_connexions_plateformes` (en production depuis le 15/11/2026) pose
// `ecrite_par` et `ecrite_le`, que la base efface à toute écriture de la configuration et que seule
// `attester_connexion_plateforme`, appelée sous la session du cabinet, renseigne. LEVÉE avec elle : la fonction les lit,
// l'action « enregistrer » du cabinet atteste ce qu'elle vient d'écrire, la vue publique dit si le cabinet a écrit la
// configuration en vigueur, et la réception par le client ne passe que par une connexion que le cabinet a écrite (bloc
// RÉCEPTION PAR LE CLIENT). Baissée — l'état d'avant, que le harnais rejoue encore (`auteurDesConnexionsBaissee`,
// src/test/fonctionsEdge.ts) — : la fonction ne nomme pas ces colonnes et ne sait donc pas qui a écrit la configuration — la
// réception par un accès client se refuse alors toujours, du côté fermé (`auteur_de_la_connexion_non_lu`), celle du
// cabinet restant celle d'hier. Elle se baisse, la fonction redéployée, AVANT tout retour de la migration (elle lirait des
// colonnes absentes).
const AUTEUR_DES_CONNEXIONS_EN_BASE = true
const COLONNES_DE_L_AUTEUR = ", ecrite_par, ecrite_le"
const COLONNES_LUES = AUTEUR_DES_CONNEXIONS_EN_BASE ? COLONNES + COLONNES_DE_L_AUTEUR : COLONNES
// LA CASE « DÉJÀ PAYÉE » (MANQ2-Q1 (A)) : elle vit dans une colonne de `factures_emises` que la migration PRÉPARÉE n° 44
// (`facture_deja_payee`) pose, pas encore appliquée : la constante est baissée, et la lecture de la facture ne la nomme pas — le
// générateur lit alors toute facture sans la case, sous le cadre d'hier (B1, S1, M1 ; B4, S4, M4 après acompte). Levée avec
// `FACTURE_DEJA_PAYEE_PREVUE` (src/lib/factureDejaPayee.ts), que `copiesFacturation.test.ts` lui lie, la migration en base : la
// fonction se redéploie avec elle — non redéployée, une facture cochée partirait sous le cadre d'hier. Elle se baisse, la
// fonction redéployée, AVANT tout retour de la migration (elle lirait une colonne absente).
const FACTURE_DEJA_PAYEE_EN_BASE = false

// L'EMPREINTE UNIQUE AU DOSSIER (COURSES-BASE-Q1 (A)) : la migration PRÉPARÉE n° 72 (`empreinte_unique_au_dossier`) pose une
// contrainte unique sur (dossier_id, storage_hash) de `pieces`. Une facture d'achat dont le fichier est arrivé au dossier entre la
// relecture des empreintes de `recevoir_achat` et son insertion (le même fichier déposé au même instant) y reçoit 23505 au nom de
// la contrainte : la constante levée, la réponse est « doublon », comme la relecture l'aurait dit, ses fichiers retirés ;
// baissée, l'erreur d'hier. Jumelle d'EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE (src/lib/empreinteUniqueAuDossier.ts), que
// empreinteUniqueAuDossier.test.ts lui lie : levée dans le même commit que la migration, la fonction redéployée avec elle.
const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = false

// Une facture à transmettre, telle que le générateur la lit, avec l'émetteur qu'elle a figé et la facture qu'un avoir
// corrige.
const COLONNES_FACTURE = "id, numero, statut, type, facture_origine_id, date_emission, date_echeance, tiers_nom, tiers_adresse, " +
  "tiers_siret, montant_ht, montant_tva, montant_ttc, mentions_legales, type_client, tiers_siren, " +
  "tiers_adresse_electronique, code_service, numero_engagement, nature_operation, date_prestation, periode_debut, " +
  "periode_fin, livraison_adresse, livraison_code_postal, livraison_ville, livraison_pays, option_debits, emetteur_nom, " +
  "emetteur_siret, emetteur_adresse, superpdp_invoice_id, mentions_figees, statut_tva, article_exoneration, " +
  "numero_tva_attribue, numero_tva_imprime, moyen_prefere, escompte, penalites, iban_imprime, bic_imprime, titulaire_imprime, " +
  "denomination_imprimee"
  + (FACTURE_DEJA_PAYEE_EN_BASE ? ", deja_payee" : "")
const COLONNES_TRANSMISSION = "id, facture_id, canal, hote, flux_id, sha256, etat, detail, cree_le, maj_le"

// L'ACOMPTE D'UN DEVIS (P5b4a) : la marque d'acompte d'une facture et les reprises de ses lignes vivent dans des colonnes
// que la migration `acomptes_des_devis` pose, en production : la constante est levée, et la fonction les lit. Baissée, elle
// ne les nommerait dans aucune lecture et passerait SANS_ACOMPTE_CII — sa lecture et son CII d'avant la migration, que le
// harnais rejoue encore (`acomptesBaisses`, src/test/fonctionsEdge.ts). Cette constante suit `ACOMPTES_PREVUS`
// (src/lib/devis.ts) : `copiesFacturation.test.ts` les lie.
const ACOMPTES_EN_BASE = true

// LA REMISE D'UNE LIGNE (RL4, MANQ2-Q3 (A)) : son montant et son motif vivent dans deux colonnes de `facture_lignes` que la
// migration PRÉPARÉE n° 42 (`remises_des_lignes`) pose, pas encore appliquée : la constante est baissée, et la lecture des
// lignes ne les nomme pas — le générateur lit alors chaque ligne sans remise, son fichier d'aujourd'hui. Levée avec
// `REMISES_DES_LIGNES_PREVUES` (src/lib/remiseParLigne.ts), que `copiesFacturation.test.ts` lui lie : la 42 collée le 10/12/2026
// (311), levée ; la fonction se redéploie avec elle. Une ligne remisée lue sans sa remise ne partirait pas : son en-tête, net, ne se
// retrouverait pas dans des lignes brutes (`refusEmission`).
const REMISES_DES_LIGNES_EN_BASE = true
const COLONNES_DES_LIGNES = "ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference"
  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes, remise_motif" : "")

// La marque d'acompte de la facture et la date de son versement, celle de la facture qu'un avoir corrige, les reprises de
// ses lignes et les factures d'acompte qu'elles citent, relues une à une : un échec de lecture rend son message, et une
// valeur qui manque est illisible, jamais un « non » (`acompteLu`, puis `refusEmission`).
async function acompteDeLaFacture(
  admin: ReturnType<typeof createClient>,
  dossierId: string,
  factureId: string,
  origineId: string | null,
): Promise<AcompteCii | { erreur: string }> {
  if (!ACOMPTES_EN_BASE) return SANS_ACOMPTE_CII
  const { data: marque, error: erreurMarque } = await admin.from("factures_emises")
    .select("acompte, date_versement_acompte").eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
  if (erreurMarque || !marque) {
    return { erreur: `La marque d'acompte de la facture n'a pas pu être lue (${erreurMarque ? citationDeLErreur(erreurMarque) : "facture introuvable"}).` }
  }
  const { data: lignes, error: erreurLignes, count } = await admin.from("facture_lignes")
    .select("ordre, reprise_facture_id", { count: "exact" }).eq("facture_id", factureId).order("ordre")
  if (erreurLignes || !lignes || count !== lignes.length) {
    return { erreur: `Les reprises d'acompte de la facture n'ont pas pu être lues${erreurLignes ? ` (${citationDeLErreur(erreurLignes)})` : " en entier"}.` }
  }
  let origine: { acompte?: unknown } | null = null
  if (origineId) {
    const { data, error } = await admin.from("factures_emises")
      .select("acompte").eq("id", origineId).eq("dossier_id", dossierId).maybeSingle()
    if (error) return { erreur: `La marque d'acompte de la facture corrigée n'a pas pu être lue (${citationDeLErreur(error)}).` }
    origine = data
  }
  const repris: { id: string; numero: string | null; date_emission: string; acompte?: unknown }[] = []
  const ids = new Set(lignes.map((l) => l.reprise_facture_id).filter((id): id is string => typeof id === "string"))
  for (const id of ids) {
    const { data, error } = await admin.from("factures_emises")
      .select("id, numero, date_emission, acompte").eq("id", id).eq("dossier_id", dossierId).maybeSingle()
    if (error) return { erreur: `Une facture d'acompte reprise n'a pas pu être lue (${citationDeLErreur(error)}).` }
    if (data) repris.push(data)
  }
  return acompteLu(marque, lignes, origine, repris)
}
// Les factures, dans les deux sens : celles que l'entreprise reçoit (SupplierInvoice, un achat) et celles qu'elle émet
// (CustomerInvoice, une vente). Le TYPE dit qui est le fournisseur, quel que soit le sens du flux — banqup les définit
// ainsi : CustomerInvoice est une facture émise, ou une autofacture reçue ; SupplierInvoice une facture reçue, ou une
// autofacture émise. Les cycles de vie et l'e-reporting ne sont pas des pièces.
const TYPES_RECHERCHES = ["SupplierInvoice", "CustomerInvoice"]

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  })
}

// ── DÉBUT ADRESSES ──────────────────────────────────────────────────────────────────────────────────
// Où la fonction envoie un secret : l'adresse du service des flux et celle des jetons, SAISIES par le cabinet. Elles
// doivent désigner un service public : en https, vers un nom de domaine dont le dernier segment commence par une
// lettre — ni adresse IP, ni « localhost » —, sans port, sans identifiants, sans paramètres ni ancre. Ce sont les
// règles de la base (contraintes `connexions_plateformes_url_*`), refaites ici pour dire POURQUOI avant d'écrire, plus
// deux que la base ne peut pas tenir seule : les suffixes des réseaux internes, et les noms de domaine qui EMBARQUENT
// une adresse IP (« 10.0.0.1.nip.io » se résout vers 10.0.0.1). Ce qui reste hors d'atteinte, dit plutôt que promis :
// un nom ordinaire dont l'enregistrement DNS pointerait vers une adresse interne. Le réseau de la plateforme Supabase
// est alors la dernière barrière, et ce que la fonction rend (des champs lus, des octets PDF ou XML vérifiés) borne ce
// qu'une telle requête pourrait rapporter.
const HOTE_PUBLIC = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/
const ADRESSE_EN_BASE = /^https:\/\/([a-z0-9-]+\.)+[a-z][a-z0-9-]*(\/[^\s?#]*)?$/
const SUFFIXES_INTERNES = [
  ".local", ".localhost", ".localdomain", ".internal", ".intranet", ".lan", ".home", ".corp", ".private",
  ".test", ".example", ".invalid", ".arpa",
]
// Un nom qui embarque une adresse, sous chacune des formes que lit nip.io — un même service que sslip.io (« the domains
// nip.io and sslip.io are interchangeable », https://nip.io) —, relevées dans sa source publique (github.com/cunnie/
// sslip.io, xip/xip.go : ipv4REDots, ipv4REDashes, ipv4REHex, ipv6RE, ipv6REHex). Chaque forme est bordée, comme là-bas,
// par le début ou la fin du nom, un point ou un tiret : elle passe donc aussi derrière un sous-domaine (« www.10.0.0.1 »,
// « www-10-0-0-1 », « www-0--1 », « app-c0a801fc »). Ce que ces motifs refusent de plus que le service se refuse du côté
// fermé, en le disant : des points et des tirets mêlés, un nombre au-delà de 255, et tout segment de huit ou de
// trente-deux chiffres hexadécimaux — une empreinte ou l'identifiant d'un compte de stockage écrit dans un nom aussi.
const ADRESSES_EMBARQUEES = [
  // IPv4 à points, à tirets, ou les deux : « 10.0.0.1 », « 10-0-0-1 », « www-10.0.0.1 », « 10.0.0.1-www ».
  /(^|[.-])\d{1,3}([.-]\d{1,3}){3}([.-]|$)/,
  // IPv4 en huit chiffres hexadécimaux : « 0a000001 » (10.0.0.1), « app-c0a801fc ».
  /(^|[.-])[0-9a-f]{8}([.-]|$)/,
  // IPv6 entière, ses huit groupes à tirets : « 0-0-0-0-0-0-0-1 ».
  /(^|[.-])[0-9a-f]{1,4}(-[0-9a-f]{1,4}){7}([.-]|$)/,
  // IPv6 abrégée, « -- » pour « :: », entre des groupes hexadécimaux ou un bord : « 0--1 » (::1), « fd00--1 »,
  // « 2a01-4f8-c17-b8f--2 », « www---1 ». Un « -- » bordé d'une lettre hors de a-f n'en est pas une : « xn--pte-ila »
  // (un nom international), « mon--portail ». Le préfixe « ::ffff: » d'une IPv4 finit en IPv4 à points : vue plus haut.
  /(^|[.-])([0-9a-f]{1,4}(-[0-9a-f]{1,4}){0,6})?--([0-9a-f]{1,4}(-[0-9a-f]{1,4}){0,6})?([.-]|$)/,
  // IPv6 en trente-deux chiffres hexadécimaux, tout un segment.
  /(^|\.)[0-9a-f]{32}(\.|$)/,
]

/** Pourquoi un nom d'hôte est refusé, ou null s'il désigne un service public. */
function hoteRefuse(hote: string): string | null {
  if (hote.length > 253 || !HOTE_PUBLIC.test(hote) || /(^|\.)-|-(\.|$)/.test(hote)) {
    return "n'est pas un nom de domaine public"
  }
  if (SUFFIXES_INTERNES.some((suffixe) => hote.endsWith(suffixe))) return "désigne un réseau interne"
  if (ADRESSES_EMBARQUEES.some((forme) => forme.test(hote))) return "embarque une adresse IP"
  return null
}

/**
 * Une adresse saisie, ramenée à la forme que la base garde — l'hôte en minuscules, sans barre finale — ou la raison
 * de son refus. Pour le service des flux, un « /v1 » final est retiré : les plateformes publient leurs routes sous leur
 * adresse suivie de « /v1 » (banqup, Generix, Super PDP), et une adresse collée avec lui ferait appeler
 * « …/v1/v1/flows ».
 */
function adresseNettoyee(
  saisie: unknown, libelle: string, retirerVersion: boolean,
): { url: string; hote: string } | { refus: string } {
  if (typeof saisie !== "string" || saisie.trim() === "") return { refus: `${libelle} est vide.` }
  const texte = saisie.trim()
  if (texte.length > 500) return { refus: `${libelle} est trop longue (500 caractères au plus).` }
  if (!/^https:\/\//i.test(texte)) {
    return { refus: `${libelle} doit commencer par https:// — la fonction y envoie un secret.` }
  }
  let u: URL
  try {
    u = new URL(texte)
  } catch {
    return { refus: `${libelle} n'est pas une adresse lisible.` }
  }
  if (u.username !== "" || u.password !== "") return { refus: `${libelle} ne doit pas porter d'identifiants.` }
  if (u.port !== "") return { refus: `${libelle} ne doit pas préciser de port.` }
  if (u.search !== "" || u.hash !== "" || /[?#]/.test(texte)) {
    return { refus: `${libelle} ne doit porter ni paramètres (« ? ») ni ancre (« # »).` }
  }
  const refus = hoteRefuse(u.hostname)
  if (refus) return { refus: `${libelle} : « ${u.hostname} » ${refus}.` }
  let chemin = u.pathname.replace(/\/+$/, "")
  if (retirerVersion) chemin = chemin.replace(/\/v1(\/(healthcheck|flows(\/search)?))?$/i, "")
  const url = `https://${u.hostname}${chemin}`
  if (url.length > 500 || !ADRESSE_EN_BASE.test(url)) return { refus: `${libelle} n'a pas une forme admise.` }
  return { url, hote: u.hostname }
}

/**
 * Où mène une redirection rencontrée en téléchargeant un fichier — une plateforme peut renvoyer vers son stockage, par
 * une adresse signée. Les mêmes règles d'hôte, des paramètres admis (la signature y vit), et rien d'autre ; l'appelant
 * ne porte le jeton que chez l'hôte d'origine.
 */
function cibleRedirection(location: string | null, depuis: string): { url: string } | { refus: string } {
  if (!location) return { refus: "redirection sans adresse" }
  let u: URL
  try {
    u = new URL(location, depuis)
  } catch {
    return { refus: "redirection illisible" }
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.port !== "") {
    return { refus: "redirection vers une adresse non admise" }
  }
  const refus = hoteRefuse(u.hostname)
  if (refus) return { refus: `redirection vers un hôte qui ${refus}` }
  return { url: u.toString() }
}
// ── FIN ADRESSES ────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CONNEXION ─────────────────────────────────────────────────────────────────────────────────
// Ce que le cabinet — ou le client qui porte la case « Ventes » (étape P3, hypothèse EC-Q4) — enregistre, et ce que
// l'écran en voit. Les règles sont celles des contraintes de la base, dites ici en français ; un secret laissé vide à
// la modification garde celui qui est enregistré — il ne s'affiche jamais, donc on ne peut pas le retaper —, tant que
// les deux adresses restent celles pour lesquelles il a été saisi.
interface ConnexionLue {
  dossier_id: string
  nom: string
  url_flux: string
  url_jeton: string
  client_id: string
  client_secret: string
  organisation_id: string | null
  portee: string | null
  recherche_depuis: string | null
  derniere_recuperation: string | null
  // Le point de reprise des statuts du cycle de vie, et l'instant du dernier relevé allé au bout (bloc CYCLE DE VIE).
  cycle_vie_depuis: string | null
  cycle_vie_lu_le: string | null
  created_at: string
  updated_at: string
  // Le compte du cabinet qui a écrit la configuration en vigueur, et quand (B4RS-Q1) : nuls quand le cabinet ne l'a pas
  // écrite ; lus seulement sous `AUTEUR_DES_CONNEXIONS_EN_BASE`, absents sinon.
  ecrite_par?: string | null
  ecrite_le?: string | null
}

interface ValeursConnexion {
  nom: string
  url_flux: string
  url_jeton: string
  client_id: string
  client_secret: string
  organisation_id: string | null
  portee: string | null
}

// Les caractères de commande (Unicode Cc : les codes 0 à 31 et 127 à 159) — invisibles à l'écran, refusés en en-tête.
const CONTROLE = /\p{Cc}/u

function saisieDeConnexion(
  payload: Record<string, unknown>, existante: ConnexionLue | null,
): { valeurs: ValeursConnexion; reinitialiser: boolean } | { refus: string } {
  const nom = typeof payload.nom === "string" ? payload.nom.replace(/\s+/g, " ").trim() : ""
  if (nom === "" || nom.length > 80) return { refus: "Donnez à la plateforme un nom de 1 à 80 caractères." }
  if (CONTROLE.test(nom)) return { refus: "Le nom de la plateforme porte un caractère invisible." }

  const flux = adresseNettoyee(payload.url_flux, "L'adresse du service des flux", true)
  if ("refus" in flux) return flux
  const jeton = adresseNettoyee(payload.url_jeton, "L'adresse des jetons", false)
  if ("refus" in jeton) return jeton

  const clientId = typeof payload.client_id === "string" ? payload.client_id.trim() : ""
  if (clientId === "" || clientId.length > 500 || CONTROLE.test(clientId)) {
    return { refus: "L'identifiant du cabinet chez la plateforme est vide, trop long ou porte un caractère invisible." }
  }

  const secretSaisi = typeof payload.client_secret === "string" ? payload.client_secret.trim() : ""
  let secret: string
  if (secretSaisi === "") {
    if (!existante) return { refus: "Le secret est requis pour une première connexion." }
    // Un secret gardé ne part que là où il partait. Une adresse des jetons changée sans le ressaisir l'enverrait à un
    // hôte pour lequel personne ne l'a saisi ; une adresse des flux changée, le jeton qu'il obtient — de quoi lire
    // toutes les factures de l'entreprise. Ouverte à un accès client (étape P3), la modification serait sinon une porte
    // de sortie du secret enregistré.
    if (existante.url_jeton !== jeton.url || existante.url_flux !== flux.url) {
      return {
        refus: "Une adresse change : ressaisissez le secret, qui ne part jamais vers une adresse pour laquelle il " +
          "n'a pas été saisi.",
      }
    }
    secret = existante.client_secret
  } else {
    if (secretSaisi.length > 2000 || CONTROLE.test(secretSaisi)) {
      return { refus: "Le secret est trop long ou porte un caractère invisible." }
    }
    secret = secretSaisi
  }

  const organisationSaisie = typeof payload.organisation_id === "string" ? payload.organisation_id.trim() : ""
  const organisation = organisationSaisie === "" ? null : organisationSaisie
  if (organisation !== null && !/^[!-~]{1,200}$/.test(organisation)) {
    return { refus: "L'organisation s'écrit sans espace ni accent (200 caractères au plus) : c'est une valeur d'en-tête." }
  }

  const porteeSaisie = typeof payload.portee === "string" ? payload.portee.replace(/\s+/g, " ").trim() : ""
  const portee = porteeSaisie === "" ? null : porteeSaisie
  if (portee !== null && (portee.length > 500 || !/^[!-~]+( [!-~]+)*$/.test(portee))) {
    return { refus: "La portée s'écrit en mots sans accent séparés d'une espace (500 caractères au plus)." }
  }

  // Une autre plateforme, une autre identité ou une autre entreprise : la recherche ne reprend pas où l'ancienne
  // s'était arrêtée — ses flux ne sont pas les mêmes —, ni celle des statuts.
  const reinitialiser = existante === null || existante.url_flux !== flux.url || existante.client_id !== clientId ||
    (existante.organisation_id ?? null) !== organisation
  return {
    valeurs: {
      nom, url_flux: flux.url, url_jeton: jeton.url, client_id: clientId, client_secret: secret,
      organisation_id: organisation, portee,
    },
    reinitialiser,
  }
}

/** La connexion telle que l'écran la voit : jamais le secret. `version` désigne la configuration lue. */
function vuePublique(c: ConnexionLue | null) {
  if (!c) return null
  let hote: string | null = null
  try {
    hote = new URL(c.url_flux).hostname
  } catch {
    hote = null
  }
  return {
    nom: c.nom,
    url_flux: c.url_flux,
    url_jeton: c.url_jeton,
    hote,
    client_id: c.client_id,
    organisation_id: c.organisation_id,
    portee: c.portee,
    recherche_depuis: c.recherche_depuis,
    derniere_recuperation: c.derniere_recuperation,
    cycle_vie_depuis: c.cycle_vie_depuis,
    cycle_vie_lu_le: c.cycle_vie_lu_le,
    created_at: c.created_at,
    version: c.updated_at,
    // Le cabinet a-t-il écrit la configuration en vigueur (B4RS-Q1) ? Dit seulement quand l'auteur a été lu ; jamais le
    // compte qui l'a écrite.
    ...(c.ecrite_par === undefined ? {} : { ecrite_par_le_cabinet: c.ecrite_par !== null, ecrite_le: c.ecrite_le ?? null }),
  }
}
// ── FIN CONNEXION ───────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT JETON ─────────────────────────────────────────────────────────────────────────────────────
// OAuth2, accès « client credentials » (RFC 6749, §4.4), celui que publient les plateformes (banqup, Super PDP).
// L'identité se présente d'abord par l'en-tête Basic, la forme que la RFC recommande (§2.3.1 : chaque partie encodée
// comme un formulaire) ; une plateforme qui ne l'accepte pas refuse en 400 ou 401, et la demande repart avec l'identité
// dans le corps, la forme que la RFC admet aussi. Le jeton rendu doit être un jeton « Bearer » (RFC 6750) : c'est celui
// que les plateformes demandent sur chaque appel.
interface IdentiteJeton {
  url_jeton: string
  client_id: string
  client_secret: string
  portee: string | null
}

function encodageFormulaire(texte: string): string {
  return new URLSearchParams({ x: texte }).toString().slice(2)
}

function requeteJeton(
  identite: IdentiteJeton, mode: "basic" | "corps",
): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  const corps = new URLSearchParams({ grant_type: "client_credentials" })
  if (identite.portee) corps.set("scope", identite.portee)
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  }
  if (mode === "basic") {
    headers.Authorization =
      `Basic ${btoa(`${encodageFormulaire(identite.client_id)}:${encodageFormulaire(identite.client_secret)}`)}`
  } else {
    corps.set("client_id", identite.client_id)
    corps.set("client_secret", identite.client_secret)
  }
  return { url: identite.url_jeton, init: { method: "POST", headers, body: corps.toString() } }
}

const ERREURS_OAUTH: Record<string, string> = {
  invalid_client: "La plateforme refuse l'identifiant ou le secret.",
  unauthorized_client: "La plateforme n'autorise pas cet identifiant à obtenir un jeton de cette façon.",
  invalid_grant: "La plateforme refuse l'accès demandé.",
  invalid_scope: "La plateforme refuse la portée demandée : vérifiez-la, ou laissez-la vide.",
  unsupported_grant_type: "La plateforme n'accepte pas l'accès « client credentials » à cette adresse : vérifiez " +
    "l'adresse des jetons.",
  invalid_request: "La plateforme juge la demande de jeton incomplète : vérifiez l'adresse des jetons et la portée.",
}

/**
 * Le jeton d'une réponse de la plateforme, ou la raison du refus dite en français. Le texte libre de la plateforme
 * (`error_description`) n'est PAS repris : seul un code de la liste fermée de la RFC l'est, avec le statut.
 */
function jetonDeLaReponse(statut: number, donnees: unknown): { jeton: string } | { refus: string; identifiants: boolean } {
  if (statut >= 200 && statut < 300) {
    const d = (donnees ?? {}) as { access_token?: unknown; token_type?: unknown }
    if (typeof d.access_token !== "string" || !/^[!-~]{1,8192}$/.test(d.access_token)) {
      return { refus: "La plateforme a délivré un jeton illisible.", identifiants: false }
    }
    if (d.token_type !== undefined && (typeof d.token_type !== "string" || d.token_type.toLowerCase() !== "bearer")) {
      return {
        refus: "La plateforme a délivré un jeton d'un autre type que Bearer, le seul que la fonction sache présenter.",
        identifiants: false,
      }
    }
    return { jeton: d.access_token }
  }
  const code = (donnees as { error?: unknown } | null)?.error
  if (typeof code === "string" && Object.hasOwn(ERREURS_OAUTH, code)) {
    return {
      refus: `${ERREURS_OAUTH[code]} (${code}, ${statut})`,
      identifiants: code === "invalid_client" || code === "unauthorized_client",
    }
  }
  if (statut === 401) return { refus: `La plateforme refuse l'identifiant ou le secret (${statut}).`, identifiants: true }
  if (statut === 404) {
    return { refus: "La plateforme ne connaît pas l'adresse des jetons (404) : vérifiez-la.", identifiants: false }
  }
  return { refus: `La plateforme des jetons a répondu ${statut}.`, identifiants: false }
}
// ── FIN JETON ───────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT FLUX ──────────────────────────────────────────────────────────────────────────────────────
// Ce qu'un flux de la plateforme devient pour l'écran : une facture d'achat ou de vente, dans un format qu'on sait lire,
// prête ou non. Tout le reste est écarté et COMPTÉ, jamais deviné : un cycle de vie ou un e-reporting n'est pas une
// pièce ; une facture sans identifiant ou sans date de mise à jour lisible ne peut ni se dédoublonner ni se retrouver ;
// un statut de traitement inconnu ne se lit pas comme « prête ».
const TYPES_FACTURE: Record<string, "achat" | "vente"> = { SupplierInvoice: "achat", CustomerInvoice: "vente" }
const SYNTAXES_FACTURE = ["CII", "UBL", "Factur-X"]
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/

type Ecart = "autre_flux" | "illisible" | "format" | "statut_inconnu"

interface FluxVu {
  id: string
  sens: "achat" | "vente"
  syntaxe: string
  direction: "In" | "Out" | null
  nom: string | null
  recu_le: string | null
  mis_a_jour: string
  etat: "pret" | "en_attente" | "en_erreur"
}

/**
 * Un instant de la plateforme, en millisecondes, TRONQUÉ à la milliseconde — jamais arrondi : un point de reprise
 * arrondi vers le haut sauterait un flux mis à jour dans la même milliseconde. Une date de calendrier impossible
 * (un 30 février, que `Date.parse` décale au 2 mars) est illisible.
 */
function instantMs(valeur: unknown): number | null {
  if (typeof valeur !== "string") return null
  const m = INSTANT.exec(valeur)
  if (!m) return null
  const [an, mois, jour, heure, minute, seconde] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(Number)
  const civil = new Date(Date.UTC(an, mois - 1, jour))
  if (civil.getUTCFullYear() !== an || civil.getUTCMonth() !== mois - 1 || civil.getUTCDate() !== jour) return null
  if (heure > 23 || minute > 59 || seconde > 59) return null
  if (m[9] !== undefined && (Number(m[9]) > 23 || Number(m[10]) > 59)) return null
  const ms = Date.parse(valeur.replace(/(\.\d{3})\d+/, "$1"))
  return Number.isFinite(ms) ? ms : null
}

function isoMs(ms: number): string {
  return new Date(ms).toISOString()
}

function texteCourt(valeur: unknown, max: number): string | null {
  if (typeof valeur !== "string") return null
  const net = valeur.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim()
  return net === "" ? null : net.slice(0, max)
}

function fluxDeLaListe(brut: unknown): { flux: FluxVu } | { ecarte: Ecart; misAJour: number | null } {
  const f = (brut !== null && typeof brut === "object" ? brut : {}) as Record<string, unknown>
  const misAJour = instantMs(f.updatedAt)
  const sens = typeof f.flowType === "string" && Object.hasOwn(TYPES_FACTURE, f.flowType) ? TYPES_FACTURE[f.flowType] : null
  if (sens === null) return { ecarte: "autre_flux", misAJour }
  const id = typeof f.flowId === "string" && /^[!-~]{1,200}$/.test(f.flowId) ? f.flowId : null
  if (id === null || misAJour === null) return { ecarte: "illisible", misAJour }
  const syntaxe = typeof f.flowSyntax === "string" && SYNTAXES_FACTURE.includes(f.flowSyntax) ? f.flowSyntax : null
  if (syntaxe === null) return { ecarte: "format", misAJour }
  const accuse = f.acknowledgement !== null && typeof f.acknowledgement === "object"
    ? (f.acknowledgement as { status?: unknown }).status : undefined
  const etat = accuse === "Ok" ? "pret" : accuse === "Pending" ? "en_attente" : accuse === "Error" ? "en_erreur" : null
  if (etat === null) return { ecarte: "statut_inconnu", misAJour }
  const recu = instantMs(f.submittedAt)
  return {
    flux: {
      id,
      sens,
      syntaxe,
      direction: f.flowDirection === "In" || f.flowDirection === "Out" ? f.flowDirection : null,
      nom: texteCourt(f.name, 255),
      recu_le: recu === null ? null : isoMs(recu),
      mis_a_jour: isoMs(misAJour),
      etat,
    },
  }
}
// ── FIN FLUX ────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT RECHERCHE ─────────────────────────────────────────────────────────────────────────────────
// La recherche page à page (`POST /v1/flows/search`). Les plateformes publient deux façons de paginer, et les deux sont
// suivies : banqup documente un curseur opaque (`cursor` dans la demande, `nextCursor` dans la réponse, absent à la
// dernière page) ET la date (« Pagination works with the updatedAfter property », la comparaison étant stricte :
// updatedAt > updatedAfter) ; le client pyfrctc, écrit pour Super PDP, pagine par la date. D'où :
//   - un `nextCursor` mène à la page suivante — un curseur déjà servi rend la lecture INCOMPLÈTE au lieu de tourner ;
//   - sans curseur, une page plus courte que demandée est la dernière ;
//   - sans curseur, une page PLEINE repart de la date : la comparaison étant stricte (updatedAt > updatedAfter), elle
//     repart de la plus grande date de la page STRICTEMENT inférieure à la dernière — des flux de même date peuvent
//     être à cheval sur deux pages —, et les flux relus s'écartent par leur identifiant. Une page entière à la même
//     date ne laisse aucun moyen d'avancer : la lecture le dit incomplète.
// Trois bornes encore, et chacune rend la lecture incomplète en le disant : le nombre de pages, le temps (la plateforme
// Supabase coupe à 150 s et perd tout), et le nombre de factures qu'un import traite d'un coup.
//
// `jusqua` est le point de reprise que la lecture rend POSSIBLE si l'écran traite toutes les factures listées : la plus
// grande date lue quand la lecture est complète ; quand elle ne l'est pas, la plus grande date STRICTEMENT inférieure à
// la dernière (des flux non lus peuvent la partager) — et rien du tout si la plateforme n'a pas rendu ses flux dans
// l'ordre croissant de leur date : un flux non lu pourrait alors être plus ancien. Cet ordre, la pagination par la date
// le SUPPOSE sans qu'aucune documentation publique l'écrive en toutes lettres : le code le vérifie, et une page pleine
// dans le désordre ne fait pas repartir de la date — elle arrête la lecture en le disant.
//
// CE QU'ELLE LIT D'UN FLUX EST UN PARAMÈTRE (`LectureDesFlux`) : les factures de la réception (`LECTURE_FACTURES`), ou
// les statuts de leur cycle de vie (`LECTURE_STATUTS`, bloc CYCLE DE VIE). La pagination, les bornes et le point de
// reprise sont les mêmes ; seuls changent le flux lu et les mots qui disent l'arrêt.
interface PageFlux {
  results?: unknown
  nextCursor?: unknown
}

interface DemandeDePage {
  updatedAfter: string | null
  cursor: string | null
}

interface Ecartes {
  autre_flux: number
  illisible: number
  format: number
  statut_inconnu: number
  doublons: number
}

interface Recherche<F = FluxVu> {
  flux: F[]
  ecartes: Ecartes
  pages: number
  complete: boolean
  motif: string | null
  jusqua: string | null
}

interface LectureDesFlux<F> {
  lire: (brut: unknown) => { flux: F } | { ecarte: Ecart; misAJour: number | null }
  /** Ce que la recherche rend, au pluriel : « factures », « statuts ». */
  objets: string
  /** Ce que l'écran fait quand la recherche a atteint son plafond de flux. */
  apresPlafond: string
  /** Ce que l'écran fait pour lire la suite. */
  relance: string
  /**
   * Le point de reprise s'arrête-t-il avant le premier flux au statut de traitement inconnu (PLAT-INCONNU-Q1 (B)) ? Vrai pour
   * la réception des factures, qui retient son point : écarté puis dépassé, ce flux ne revenait que si la plateforme changeait
   * sa date ; arrêté avant lui, il est relu à chaque relève jusqu'à ce que son statut soit compris. Relire ne coûte rien —
   * chaque facture est reconnue à son flux —, en perdre une coûte une facture.
   */
  inconnuRetientLaReprise: boolean
}

const LECTURE_FACTURES: LectureDesFlux<FluxVu> = {
  lire: fluxDeLaListe,
  objets: "factures",
  apresPlafond: "importez celles-ci, puis relancez la récupération pour la suite",
  relance: "relancez la récupération",
  inconnuRetientLaReprise: true,
}

// Une page que la plateforme refuse : la recherche s'arrête, et l'appelant dit le refus en français (bloc ERREURS).
class ErreurDePage extends Error {
  constructor(readonly reponse: ReponseJson) {
    super(`la plateforme a répondu ${reponse.statut}`)
  }
}

async function rechercherFlux<F extends { id: string; mis_a_jour: string }>(
  page: (demande: DemandeDePage) => Promise<PageFlux>,
  depuis: string | null,
  bornes: { taillePage: number; maxFlux: number; maxPages: number; echeance: number; maintenant: () => number },
  lecture: LectureDesFlux<F>,
): Promise<Recherche<F>> {
  const flux: F[] = []
  const ecartes: Ecartes = { autre_flux: 0, illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 }
  const vus = new Set<string>()
  const curseursServis = new Set<string>()
  const instants: number[] = []
  let ordonne = true
  // La plus ancienne date d'un flux au statut inconnu (PLAT-INCONNU-Q1 (B)), quand la lecture la retient.
  let premierInconnu: number | null = null
  let demande: DemandeDePage = { updatedAfter: depuis, cursor: null }

  const fin = (pages: number, complete: boolean, motif: string | null): Recherche<F> => {
    let jusqua: string | null = null
    if (instants.length > 0) {
      const dernier = Math.max(...instants)
      if (complete) {
        jusqua = isoMs(dernier)
      } else if (ordonne) {
        const avant = instants.filter((i) => i < dernier)
        jusqua = avant.length > 0 ? isoMs(Math.max(...avant)) : null
      }
    }
    // Le point s'arrête une milliseconde avant le premier flux au statut inconnu : la recherche suivante (« mis à jour après »,
    // strictement) le relit. Il ne recule pas pour autant : la fonction ne retient jamais un point plus ancien que l'actuel.
    const retenu = instantMs(jusqua)
    if (premierInconnu !== null && retenu !== null && retenu >= premierInconnu) jusqua = isoMs(premierInconnu - 1)
    return { flux, ecartes, pages, complete, motif, jusqua }
  }

  for (let n = 0; n < bornes.maxPages; n++) {
    if (n > 0 && bornes.maintenant() > bornes.echeance) {
      return fin(n, false, `la plateforme met trop de temps à rendre ses pages : ${lecture.relance}`)
    }
    const reponse = await page(demande)
    const resultats = reponse !== null && typeof reponse === "object" ? reponse.results : undefined
    if (!Array.isArray(resultats)) return fin(n + 1, false, "la plateforme a rendu une page illisible")
    // Une page plus longue que demandée — une plateforme qui ignore `limit` — ne se lit que jusqu'à la taille demandée : deux
    // mégaoctets de JSON tiennent des milliers de flux, que l'écran recevrait tous, bien au-delà de ce qu'un import traite
    // d'un coup (relecture adverse du 12/12/2026). La lecture s'arrête là, incomplète ; ce qui n'est pas lu ne compte pas
    // dans le point de reprise, qui reste avant la dernière date lue.
    const lus = resultats.length > bornes.taillePage ? resultats.slice(0, bornes.taillePage) : resultats
    const instantsPage: number[] = []
    for (const brut of lus) {
      const lu = lecture.lire(brut)
      const instant = "flux" in lu ? instantMs(lu.flux.mis_a_jour) : lu.misAJour
      if (instant !== null) {
        if (instants.length > 0 && instant < instants[instants.length - 1]) ordonne = false
        instants.push(instant)
        instantsPage.push(instant)
      }
      if ("ecarte" in lu) {
        ecartes[lu.ecarte]++
        if (lu.ecarte === "statut_inconnu" && lecture.inconnuRetientLaReprise && lu.misAJour !== null) {
          premierInconnu = premierInconnu === null ? lu.misAJour : Math.min(premierInconnu, lu.misAJour)
        }
        continue
      }
      if (vus.has(lu.flux.id)) {
        ecartes.doublons++
        continue
      }
      vus.add(lu.flux.id)
      flux.push(lu.flux)
    }
    if (lus.length < resultats.length) {
      return fin(n + 1, false, `la plateforme rend plus de ${bornes.taillePage} ${lecture.objets} par page : ${lecture.relance} pour la suite`)
    }
    const suite = typeof reponse.nextCursor === "string" && reponse.nextCursor !== "" ? reponse.nextCursor : null
    if (suite === null && resultats.length < bornes.taillePage) return fin(n + 1, true, null)
    if (flux.length >= bornes.maxFlux) {
      return fin(n + 1, false, `plus de ${bornes.maxFlux} ${lecture.objets} à la fois : ${lecture.apresPlafond}`)
    }
    if (suite !== null) {
      if (curseursServis.has(suite)) return fin(n + 1, false, "la plateforme a renvoyé deux fois la même page")
      curseursServis.add(suite)
      demande = { updatedAfter: demande.updatedAfter, cursor: suite }
      continue
    }
    // Page pleine sans curseur : la pagination par date.
    const dernier = instantsPage.length > 0 ? Math.max(...instantsPage) : null
    const avant = instantsPage.filter((i) => dernier !== null && i < dernier)
    if (dernier === null || avant.length === 0) {
      return fin(n + 1, false, "une page entière porte la même date de mise à jour : la plateforme ne permet pas " +
        "d'aller plus loin")
    }
    const reprise = Math.max(...avant)
    const actuelle = instantMs(demande.updatedAfter)
    if (actuelle !== null && reprise <= actuelle) return fin(n + 1, false, "la plateforme n'avance plus d'une page à l'autre")
    // Repartir de la date sauterait, chez une plateforme qui rend ses flux dans le désordre, ceux qu'elle n'a pas encore
    // rendus et qui sont plus anciens que la reprise — en silence, et pour toujours si elle rend toujours les mêmes.
    if (!ordonne) {
      return fin(n + 1, false, `la plateforme ne rend pas ses ${lecture.objets} dans l'ordre de leur date : la recherche ` +
        "ne peut pas aller plus loin sans risquer d'en sauter")
    }
    demande = { updatedAfter: isoMs(reprise), cursor: null }
  }
  return fin(bornes.maxPages, false, `plus de ${bornes.maxPages} pages : ${lecture.relance} pour la suite`)
}
// ── FIN RECHERCHE ───────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CURSEUR ───────────────────────────────────────────────────────────────────────────────────
// Le point de reprise que l'écran demande à retenir après un import — celui que la liste rendait possible, ramené
// avant la première facture qu'il n'a pas pu importer. La fonction le borne encore : jamais à moins d'une heure de
// maintenant, et jamais en arrière — un autre onglet a pu aller plus loin, et reculer ferait seulement relire.
// L'HEURE EST NOTRE CHOIX, aucune documentation publique ne donnant ce délai, et elle est large exprès : relire ne
// coûte rien — chaque facture est reconnue à son flux et ne revient pas —, en perdre une coûte une facture. Elle couvre
// l'écart entre l'horloge de la plateforme et celle de la fonction, et un flux qu'une plateforme daterait de son arrivée
// mais ne rendrait visible qu'après l'avoir traité.
const MARGE_DE_REPRISE_MS = 60 * 60_000

function curseurRetenu(actuel: string | null, demande: unknown, maintenantMs: number): { curseur: string | null } | { refus: string } {
  if (demande === null) return { curseur: actuel }
  const ms = instantMs(demande)
  if (ms === null) return { refus: "Le point de reprise demandé n'est pas une date lisible." }
  const retenu = Math.min(ms, maintenantMs - MARGE_DE_REPRISE_MS)
  const avant = instantMs(actuel)
  if (avant !== null && avant >= retenu) return { curseur: actuel }
  return { curseur: isoMs(retenu) }
}
// ── FIN CURSEUR ─────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT FICHIER ───────────────────────────────────────────────────────────────────────────────────
// Un document téléchargé : lu par morceaux et jamais au-delà de son plafond (l'en-tête de longueur ne fait pas foi,
// il peut manquer ou mentir), puis reconnu à ses premiers octets. Une facture électronique est un PDF (Factur-X, une
// version lisible) ou un XML (CII, UBL) en UTF-8 ; un XML qui déclare une DTD est refusé — aucune facture n'en a
// besoin, et ses entités sont la porte des attaques par expansion. Rendu en base64, par tranches d'un multiple de trois
// octets : sans rembourrage au milieu, leur concaténation est le base64 du tout.
async function lireCorps(reponse: Response, max: number): Promise<{ octets: Uint8Array } | { tropLourd: true }> {
  const annonce = Number(reponse.headers.get("content-length") ?? "")
  if (Number.isFinite(annonce) && annonce > max) {
    await abandonner(reponse)
    return { tropLourd: true }
  }
  if (!reponse.body) return { octets: new Uint8Array(0) }
  const lecteur = reponse.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.length
    if (total > max) {
      try {
        await lecteur.cancel()
      } catch {
        // Un flux déjà interrompu ne retient rien : le plafond est dit à l'appelant de toute façon.
      }
      return { tropLourd: true }
    }
    morceaux.push(value)
  }
  const octets = new Uint8Array(total)
  let position = 0
  for (const morceau of morceaux) {
    octets.set(morceau, position)
    position += morceau.length
  }
  return { octets }
}

async function abandonner(reponse: Response): Promise<void> {
  try {
    await reponse.body?.cancel()
  } catch {
    // Un corps déjà fermé ne retient rien : il n'y a rien d'autre à faire.
  }
}

function natureFichier(octets: Uint8Array): "pdf" | "xml" | null {
  const debut = new TextDecoder("latin1").decode(octets.subarray(0, 1024))
  if (/^%PDF-\d/.test(debut)) return "pdf"
  const texte = (debut.startsWith("ï»¿") ? debut.slice(3) : debut).replace(/^\s+/, "")
  if (!/^<\?xml[\s?]/.test(texte) && !/^<!--/.test(texte) && !/^<[A-Za-z_][\w.:-]*[\s>/]/.test(texte)) return null
  if (/<!DOCTYPE|<!ENTITY/i.test(new TextDecoder("latin1").decode(octets))) return null
  return "xml"
}

function base64De(octets: Uint8Array): string {
  const tranches: string[] = []
  for (let i = 0; i < octets.length; i += 0x6000) {
    tranches.push(btoa(String.fromCharCode(...octets.subarray(i, i + 0x6000))))
  }
  return tranches.join("")
}
// ── FIN FICHIER ─────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT HTTP ──────────────────────────────────────────────────────────────────────────────────────
// Le client d'UNE plateforme, pour la durée d'un appel : un jeton obtenu une fois, puis des appels au service des flux.
// Chaque appel est borné dans le temps ; aucune redirection n'est suivie sur le jeton ni sur une route JSON — une
// adresse qui renvoie ailleurs est mal configurée, et la suivre porterait le jeton chez un autre. Un FICHIER peut être
// redirigé, trois fois au plus, vers un hôte public, et le jeton ne part que chez l'hôte d'origine. `recuperer` est
// le `fetch` de l'environnement : le test lui en substitue un, qui joue la plateforme.
interface ConfigPlateforme extends IdentiteJeton {
  url_flux: string
  organisation_id: string | null
}

interface ReponseJson {
  statut: number
  donnees: unknown
  redirection: boolean
}

// Un appel qui n'aurait pas une seconde devant lui ne part pas : il ne pourrait que s'interrompre.
const RESTE_MINIMAL_D_UN_APPEL_MS = 1_000

interface ReponseFichier {
  statut: number
  octets: Uint8Array | null
  tropLourd: boolean
  redirectionRefusee: boolean
}

function estRedirection(reponse: Response): boolean {
  return reponse.type === "opaqueredirect" || (reponse.status >= 300 && reponse.status < 400)
}

async function lireJson(reponse: Response, max: number): Promise<unknown> {
  const lu = await lireCorps(reponse, max)
  if (!("octets" in lu) || lu.octets.length === 0) return null
  try {
    return JSON.parse(new TextDecoder().decode(lu.octets))
  } catch {
    return null
  }
}

function clientPlateforme(
  config: ConfigPlateforme,
  recuperer: (url: string, init: RequestInit) => Promise<Response>,
  options: { delaiMs: number; maxJson: number; maxFichier: number; maxRedirections: number; echeance: number },
) {
  let jetonObtenu: string | null = null
  // L'organisation, quand une identité sert plusieurs entreprises : banqup publie l'en-tête « Organization-Id ». C'est
  // le seul qu'une documentation publique nomme, et le seul qui part.
  const organisation: Record<string, string> = config.organisation_id
    ? { "Organization-Id": config.organisation_id }
    : {}

  // `echeance` : l'instant (horloge de la fonction) après lequel plus rien ne part — le mur du réseau ; un appel n'en dépasse
  // jamais le reste. Passé, l'appel se dit sans réponse, comme une plateforme muette.
  async function envoyer(url: string, init: RequestInit): Promise<Response | null> {
    const reste = options.echeance - Date.now()
    if (!(reste >= RESTE_MINIMAL_D_UN_APPEL_MS)) return null
    try {
      return await recuperer(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(Math.min(options.delaiMs, reste)) })
    } catch {
      return null
    }
  }

  async function jeton(): Promise<{ jeton: string } | { refus: string; identifiants: boolean; statut: number }> {
    if (jetonObtenu) return { jeton: jetonObtenu }
    let dernier: { refus: string; identifiants: boolean; statut: number } = {
      refus: "La plateforme n'a pas délivré de jeton.", identifiants: false, statut: 0,
    }
    for (const mode of ["basic", "corps"] as const) {
      const { url, init } = requeteJeton(config, mode)
      const reponse = await envoyer(url, init)
      if (!reponse) return { refus: "La plateforme n'a pas répondu à la demande de jeton.", identifiants: false, statut: 0 }
      if (estRedirection(reponse)) {
        await abandonner(reponse)
        return {
          refus: "L'adresse des jetons renvoie vers une autre adresse : vérifiez-la.", identifiants: false,
          statut: reponse.status,
        }
      }
      let donnees: unknown = null
      try {
        donnees = await lireJson(reponse, options.maxJson)
      } catch {
        return { refus: "La réponse de la plateforme s'est interrompue.", identifiants: false, statut: 0 }
      }
      const lu = jetonDeLaReponse(reponse.status, donnees)
      if ("jeton" in lu) {
        jetonObtenu = lu.jeton
        return lu
      }
      dernier = { ...lu, statut: reponse.status }
      if (mode === "basic" && (reponse.status === 400 || reponse.status === 401)) continue
      return dernier
    }
    return dernier
  }

  function enTetes(accepte: string): Record<string, string> {
    return {
      Authorization: `Bearer ${jetonObtenu ?? ""}`,
      Accept: accepte,
      "Request-Id": crypto.randomUUID(),
      ...organisation,
    }
  }

  async function reponseJson(reponse: Response | null): Promise<ReponseJson> {
    if (!reponse) return { statut: 0, donnees: null, redirection: false }
    if (estRedirection(reponse)) {
      await abandonner(reponse)
      return { statut: reponse.status, donnees: null, redirection: true }
    }
    try {
      return { statut: reponse.status, donnees: await lireJson(reponse, options.maxJson), redirection: false }
    } catch {
      return { statut: 0, donnees: null, redirection: false }
    }
  }

  async function appelJson(methode: "GET" | "POST", chemin: string, corps?: unknown): Promise<ReponseJson> {
    return reponseJson(await envoyer(`${config.url_flux}${chemin}`, {
      method: methode,
      headers: corps === undefined
        ? enTetes("application/json")
        : { ...enTetes("application/json"), "Content-Type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    }))
  }

  // Le dépôt d'un corps déjà composé (bloc DEPOT) : comme une route JSON, il ne suit aucune redirection — elle porterait
  // le fichier et le jeton chez un autre.
  async function deposer(chemin: string, corps: Uint8Array<ArrayBuffer>, typeContenu: string): Promise<ReponseJson> {
    return reponseJson(await envoyer(`${config.url_flux}${chemin}`, {
      method: "POST",
      headers: { ...enTetes("application/json"), "Content-Type": typeContenu },
      body: corps,
    }))
  }

  async function fichier(chemin: string): Promise<ReponseFichier> {
    const origine = `${config.url_flux}${chemin}`
    const hoteOrigine = new URL(origine).hostname
    let url = origine
    for (let saut = 0; saut <= options.maxRedirections; saut++) {
      const chezLaPlateforme = new URL(url).hostname === hoteOrigine
      const reponse = await envoyer(url, { method: "GET", headers: chezLaPlateforme ? enTetes("*/*") : { Accept: "*/*" } })
      if (!reponse) return { statut: 0, octets: null, tropLourd: false, redirectionRefusee: false }
      if (estRedirection(reponse)) {
        await abandonner(reponse)
        const cible = cibleRedirection(reponse.headers.get("location"), url)
        if ("refus" in cible) return { statut: reponse.status, octets: null, tropLourd: false, redirectionRefusee: true }
        url = cible.url
        continue
      }
      if (reponse.status < 200 || reponse.status >= 300) {
        await abandonner(reponse)
        return { statut: reponse.status, octets: null, tropLourd: false, redirectionRefusee: false }
      }
      try {
        const lu = await lireCorps(reponse, options.maxFichier)
        if ("tropLourd" in lu) return { statut: reponse.status, octets: null, tropLourd: true, redirectionRefusee: false }
        return { statut: reponse.status, octets: lu.octets, tropLourd: false, redirectionRefusee: false }
      } catch {
        return { statut: 0, octets: null, tropLourd: false, redirectionRefusee: false }
      }
    }
    return { statut: 310, octets: null, tropLourd: false, redirectionRefusee: true }
  }

  return { jeton, appelJson, deposer, fichier }
}
// ── FIN HTTP ────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT ERREURS ───────────────────────────────────────────────────────────────────────────────────
// Ce que dit une plateforme qui refuse, dit en français. Une erreur porte un `errorCode` — banqup publie MISSING_TOKEN,
// FORBIDDEN_ACCESS… — et un `errorMessage` libre (banqup, pyfrctc) : seul le CODE est repris, et seulement s'il a la
// forme d'un code — un texte libre rendu tel quel serait l'écho d'une réponse que personne n'a vérifiée.
function codeDErreur(donnees: unknown): string | null {
  const code = (donnees as { errorCode?: unknown } | null)?.errorCode
  return typeof code === "string" && /^[A-Z][A-Z0-9_]{1,59}$/.test(code) ? code : null
}

function erreurPlateforme(
  etape: string, reponse: ReponseJson, droits = "de lecture des flux",
): { message: string; statut: number; acces: boolean } {
  const code = codeDErreur(reponse.donnees)
  const suffixe = code ? ` (${code})` : ""
  if (reponse.statut === 0) {
    return { message: `La plateforme n'a pas répondu à temps (${etape}). Réessayez dans un instant.`, statut: 504, acces: false }
  }
  if (reponse.redirection) {
    return {
      message: `L'adresse du service des flux renvoie vers une autre adresse (${etape}) : vérifiez-la — elle s'arrête ` +
        "avant « /v1 ».",
      statut: 502,
      acces: false,
    }
  }
  if (reponse.statut === 401 || reponse.statut === 403) {
    return {
      message: `La plateforme refuse l'accès (${etape}, ${reponse.statut})${suffixe} : l'identité ouverte au cabinet n'a ` +
        `pas les droits ${droits} de cette entreprise, ou l'organisation est à préciser.`,
      statut: 502,
      acces: true,
    }
  }
  if (reponse.statut === 404) {
    return {
      message: `La plateforme ne connaît pas cette route (${etape}, 404)${suffixe} : vérifiez l'adresse du service des ` +
        "flux, qui s'arrête avant « /v1 ».",
      statut: 502,
      acces: false,
    }
  }
  if (reponse.statut === 429) {
    return { message: `La plateforme limite le nombre d'appels (${etape}) : réessayez dans un instant.`, statut: 503, acces: false }
  }
  return { message: `La plateforme a répondu ${reponse.statut} (${etape})${suffixe}.`, statut: 502, acces: false }
}
// ── FIN ERREURS ─────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT DEPOT ─────────────────────────────────────────────────────────────────────────────────────
// Le dépôt d'une facture émise (ligne 28.5, étape c) et son suivi, tels que banqup les publie dans la description
// OpenAPI de son connecteur « afnor » : `POST /v1/flows` reçoit un corps multipart de deux parties — `flowInfo`, un objet
// JSON, et `file`, le fichier — et répond 202 avec la description du flux créé, dont son identifiant (`flowId`) ; la
// description d'un flux (`GET /v1/flows/{flowId}`) porte ensuite l'accusé de son traitement (`acknowledgement` :
// Pending, Ok ou Error, et une raison par détail) ; la recherche admet l'identifiant de suivi (`trackingId`). Le client
// pyfrctc, écrit pour Super PDP, nomme les mêmes parties.
//
// `flowInfo` ne porte que ce qui est sûr : la syntaxe — CII, le seul format que l'application produit —, le nom du
// fichier, son empreinte SHA-256 — la plateforme la vérifie à réception — et l'identifiant de suivi, qui est celui de la
// transmission en base. Ni profil ni règle de traitement : les deux sont facultatifs, la plateforme les tire de la
// facture et de l'annuaire, et pyfrctc note que Super PDP n'accepte pas encore la règle de traitement.
//
// `flowInfo` EST UN CHAMP, PAS UN FICHIER : sans nom de fichier, de type application/json — banqup le déclare ainsi, et
// un serveur qui lit les champs d'un formulaire le lit comme un texte. D'où un corps composé ici, octet par octet, et non
// par FormData, qui donnerait un nom de fichier à une partie JSON.
//
// CE QU'UNE RÉPONSE AU DÉPÔT PERMET DE DIRE : un 2xx qui rend un identifiant lisible est un dépôt ; un refus (3xx, 4xx)
// n'a rien créé, et la facture peut repartir ; tout le reste — pas de réponse, une réponse coupée, un 5xx, un 2xx sans
// identifiant — laisse l'issue INCONNUE. La transmission reste alors « envoi », et c'est le suivi qui dira, par
// l'identifiant de suivi, si la plateforme l'a reçue : repartir sur une issue inconnue pourrait la transmettre deux fois.
const SYNTAXE_DEPOSEE = "CII"
const IDENTIFIANT_FLUX = /^[!-~]{1,200}$/
const CODE_DE_RAISON = /^[A-Za-z][A-Za-z0-9_.-]{0,59}$/
// Au-delà, un dépôt que la plateforme ne connaît pas est tenu pour perdu, et la facture peut repartir. NOTRE CHOIX, aucune
// documentation publique n'en donnant : le dépôt part sous 25 secondes, et une plateforme répond de ce qu'elle a reçu
// bien avant ; le délai est large exprès, une facture transmise deux fois coûtant plus qu'une attente.
const DELAI_AVANT_ABANDON_MS = 15 * 60_000

type EtatTransmission = "envoi" | "echec" | "depose" | "accepte" | "rejete"

interface TransmissionLue {
  id: string
  facture_id: string
  canal: "plateforme" | "superpdp"
  hote: string
  flux_id: string | null
  sha256: string
  etat: EtatTransmission
  detail: string | null
  cree_le: string
  maj_le: string
}

interface InfoDepot {
  flowSyntax: string
  name: string
  sha256: string
  trackingId: string
}

// L'accusé que la description d'un flux porte : Ok, la plateforme l'a accepté ; Error, elle l'a rejeté ; tout autre
// statut, ou aucun, ne tranche rien — le flux est déposé, son verdict n'est pas rendu.
interface Accuse {
  fluxId: string
  etat: "depose" | "accepte" | "rejete"
  detail: string | null
}

type Constat = { accuse: Accuse } | { absent: true } | { indecis: string }

/** Le jour à Paris : une facture ne se date pas dans l'avenir, et la fonction tourne en UTC. */
function dateDeParis(ms: number): string {
  const parties = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(ms))
  const partie = (type: string) => parties.find((p) => p.type === type)?.value ?? ""
  return `${partie("year")}-${partie("month")}-${partie("day")}`
}

function nomDuFichier(numero: string): string {
  return `${numero.replace(/[^A-Za-z0-9._-]/g, "_")}.xml`
}

async function empreinteSha256(octets: Uint8Array<ArrayBuffer>): Promise<string> {
  const condensat = new Uint8Array(await crypto.subtle.digest("SHA-256", octets))
  return [...condensat].map((o) => o.toString(16).padStart(2, "0")).join("")
}

function corpsDuDepot(
  info: InfoDepot, fichier: Uint8Array, frontiere: string,
): { typeContenu: string; corps: Uint8Array<ArrayBuffer> } {
  if (new TextDecoder().decode(fichier).includes(frontiere)) throw new Error("La frontière du corps figure dans le fichier.")
  const texte = (s: string) => new TextEncoder().encode(s)
  const avant = texte(
    `--${frontiere}\r\nContent-Disposition: form-data; name="flowInfo"\r\nContent-Type: application/json\r\n\r\n` +
      `${JSON.stringify(info)}\r\n` +
      `--${frontiere}\r\nContent-Disposition: form-data; name="file"; filename="${info.name}"\r\n` +
      "Content-Type: application/xml\r\n\r\n",
  )
  const apres = texte(`\r\n--${frontiere}--\r\n`)
  const corps = new Uint8Array(avant.length + fichier.length + apres.length)
  corps.set(avant)
  corps.set(fichier, avant.length)
  corps.set(apres, avant.length + fichier.length)
  return { typeContenu: `multipart/form-data; boundary=${frontiere}`, corps }
}

/**
 * Ce que la réponse au dépôt permet de dire (voir l'en-tête du bloc). Le détail est une phrase en français, gardée sur
 * la transmission : seul le CODE de la plateforme y entre, jamais son texte libre.
 */
function issueDuDepot(reponse: ReponseJson):
  | { etat: "depose"; fluxId: string; detail: null }
  | { etat: "echec" | "envoi"; detail: string } {
  const code = codeDErreur(reponse.donnees)
  const suffixe = code ? `, ${code}` : ""
  if (reponse.redirection) {
    return { etat: "echec", detail: `Refusé : l'adresse du service des flux renvoie ailleurs (${reponse.statut}).` }
  }
  if (reponse.statut >= 200 && reponse.statut < 300) {
    const id = (reponse.donnees as { flowId?: unknown } | null)?.flowId
    if (typeof id === "string" && IDENTIFIANT_FLUX.test(id)) return { etat: "depose", fluxId: id, detail: null }
    return { etat: "envoi", detail: `La plateforme a répondu ${reponse.statut} sans identifiant de flux lisible : le suivi dira si elle a reçu la facture.` }
  }
  if (reponse.statut >= 400 && reponse.statut < 500) {
    return { etat: "echec", detail: `Refusé par la plateforme (${reponse.statut}${suffixe}) : rien n'a été déposé.` }
  }
  return {
    etat: "envoi",
    detail: reponse.statut === 0
      ? "La plateforme n'a pas répondu à temps : le suivi dira si elle a reçu la facture."
      : `La plateforme a répondu ${reponse.statut}${suffixe} : le suivi dira si elle a reçu la facture.`,
  }
}

/**
 * Les raisons d'un accusé : leur code, et le message de la plateforme, nettoyé et borné. La raison d'un rejet est ce que
 * le cabinet doit corriger, et seule la plateforme la connaît : l'écran la présente comme la sienne, jamais comme celle
 * de l'application. Les journaux, eux, n'en portent rien.
 */
function detailDeLAccuse(details: unknown): string | null {
  if (!Array.isArray(details)) return null
  const raisons: string[] = []
  for (const brut of details.slice(0, 5)) {
    const d = (brut !== null && typeof brut === "object" ? brut : {}) as Record<string, unknown>
    const code = typeof d.reasonCode === "string" && CODE_DE_RAISON.test(d.reasonCode) ? d.reasonCode : null
    const message = texteCourt(d.reasonMessage, 300)
    if (!code && !message) continue
    raisons.push(`${[code, message].filter((x) => x !== null).join(" : ")}${d.level === "Warning" ? " (avertissement)" : ""}`)
  }
  return raisons.length > 0 ? raisons.join(" ; ").slice(0, 2000) : null
}

function accuseDuFlux(brut: unknown): Accuse | null {
  const f = (brut !== null && typeof brut === "object" ? brut : {}) as Record<string, unknown>
  if (typeof f.flowId !== "string" || !IDENTIFIANT_FLUX.test(f.flowId)) return null
  const accuse = (f.acknowledgement !== null && typeof f.acknowledgement === "object" ? f.acknowledgement : {}) as
    Record<string, unknown>
  const etat = accuse.status === "Ok" ? "accepte" : accuse.status === "Error" ? "rejete" : "depose"
  return { fluxId: f.flowId, etat, detail: detailDeLAccuse(accuse.details) }
}

/**
 * Le dépôt retrouvé par son identifiant de suivi. Une plateforme qui ignorerait ce critère rendrait d'autres flux : on
 * ne conclut alors rien — surtout pas qu'il est absent, ce qui laisserait repartir une facture peut-être reçue.
 */
function constatDeRecherche(donnees: unknown, suivi: string): Constat {
  const resultats = (donnees as { results?: unknown } | null)?.results
  if (!Array.isArray(resultats)) return { indecis: "la plateforme a rendu une recherche illisible" }
  const portentLeSuivi = (r: unknown) => r !== null && typeof r === "object" && (r as { trackingId?: unknown }).trackingId === suivi
  if (!resultats.every(portentLeSuivi)) {
    return { indecis: "la plateforme ne retrouve pas un dépôt par son identifiant de suivi" }
  }
  if (resultats.length === 0) return { absent: true }
  if (resultats.length > 1) return { indecis: "plusieurs flux portent l'identifiant de suivi de ce dépôt" }
  const accuse = accuseDuFlux(resultats[0])
  return accuse ? { accuse } : { indecis: "la plateforme décrit ce dépôt sans identifiant de flux lisible" }
}

/** Ce que le suivi change à la transmission — `maj` nul : rien —, et ce qu'il dit au cabinet. */
function suiteDuSuivi(t: Pick<TransmissionLue, "etat" | "flux_id" | "detail" | "cree_le">, constat: Constat, maintenantMs: number): {
  maj: { etat: EtatTransmission; flux_id: string | null; detail: string | null } | null
  message: string | null
} {
  if ("accuse" in constat) {
    const a = constat.accuse
    if (t.flux_id !== null && a.fluxId !== t.flux_id) {
      return { maj: null, message: "La plateforme décrit un autre flux que celui de ce dépôt : rien n'est changé." }
    }
    if (a.etat === t.etat && a.fluxId === t.flux_id && a.detail === t.detail) return { maj: null, message: null }
    return { maj: { etat: a.etat, flux_id: a.fluxId, detail: a.detail }, message: null }
  }
  if ("indecis" in constat) return { maj: null, message: `Le suivi ne peut pas conclure : ${constat.indecis}.` }
  if (t.etat !== "envoi") {
    return { maj: null, message: "La plateforme ne retrouve plus ce flux : elle seule peut dire ce qu'il est devenu." }
  }
  const cree = instantMs(t.cree_le)
  if (cree !== null && maintenantMs - cree > DELAI_AVANT_ABANDON_MS) {
    return {
      maj: { etat: "echec", flux_id: null, detail: "La plateforme ne connaît pas ce dépôt : il n'a pas abouti, et la facture peut repartir." },
      message: null,
    }
  }
  return { maj: null, message: "La plateforme ne connaît pas encore ce dépôt : réessayez dans quelques minutes." }
}
// ── FIN DEPOT ───────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CYCLE DE VIE ──────────────────────────────────────────────────────────────────────────────
// LES STATUTS DU CYCLE DE VIE DES FACTURES ÉMISES (ligne 28.5, étape d7). L'acheteur refuse une facture (210), une
// plateforme la rejette (213), l'acheteur l'approuve, la conteste, dit l'avoir payée (spécifications externes de la
// DGFiP v3.2, § 3.6.4, tableau 8) : ces statuts arrivent au vendeur par la plateforme qui a reçu sa facture, en flux
// `CustomerInvoiceLC` — « a lifecycle (CDAR) related to a customer invoice » —, entrants, de syntaxe CDAR (description
// OpenAPI publique du connecteur « afnor » de banqup, v1.15.0). Sur un clic, la fonction les cherche page à page (bloc
// RECHERCHE), télécharge l'original de chacun, le lit par la copie de cdarRecu, le rattache à une facture validée du
// dossier par l'identité que l'administration donne à une facture — son numéro, l'année de son émission, le SIREN de son
// fournisseur (annexe 7 v1.9, règle G1.42) — et l'écrit UNE fois : un flux n'entre qu'une fois par dossier
// (`statuts_factures_recus_un_flux`). Ce qui ne se rattache à rien ne s'écrit pas : il se dit, flux par flux, avec sa
// raison — et jamais avec ce que porte le message d'une autre entreprise.
//
// LE POINT DE REPRISE (`cycle_vie_depuis`) suit la règle de la réception (`pointDeReprise`, src/lib/receptionPlateforme.ts,
// à laquelle plateformeAgreeeStatuts.test.ts confronte `repriseDesStatuts`) : il n'avance que sur ce qui est traité pour
// de bon — gardé, déjà lu, écarté —, jamais au-delà de ce que la recherche rend possible ; un échec passager (un
// téléchargement, la base, le temps, le nombre) le retient avant le premier statut qui n'a pas été traité ; un statut que
// la plateforme n'a pas fini de traiter ne retient rien, sa date de mise à jour changera. La fonction le borne ensuite
// comme celui des factures (bloc CURSEUR).
const TYPE_CYCLE_DE_VIE = "CustomerInvoiceLC"

interface FluxDeStatut {
  id: string
  recu_le: string | null
  mis_a_jour: string
  etat: "pret" | "en_attente" | "en_erreur"
}

/**
 * Un flux de la liste lu comme un statut du cycle de vie d'une facture émise, ou l'écart qui le fait passer : un autre
 * type de flux, ou un statut que le vendeur a lui-même émis (`autre_flux`) ; un identifiant ou une date illisible ; une
 * autre syntaxe que CDAR (`format`) ; un statut de traitement inconnu.
 */
function fluxDeCycleDeVie(brut: unknown): { flux: FluxDeStatut } | { ecarte: Ecart; misAJour: number | null } {
  const f = (brut !== null && typeof brut === "object" ? brut : {}) as Record<string, unknown>
  const misAJour = instantMs(f.updatedAt)
  if (f.flowType !== TYPE_CYCLE_DE_VIE || f.flowDirection !== "In") return { ecarte: "autre_flux", misAJour }
  const id = typeof f.flowId === "string" && /^[!-~]{1,200}$/.test(f.flowId) ? f.flowId : null
  if (id === null || misAJour === null) return { ecarte: "illisible", misAJour }
  if (f.flowSyntax !== "CDAR") return { ecarte: "format", misAJour }
  const accuse = f.acknowledgement !== null && typeof f.acknowledgement === "object"
    ? (f.acknowledgement as { status?: unknown }).status : undefined
  const etat = accuse === "Ok" ? "pret" : accuse === "Pending" ? "en_attente" : accuse === "Error" ? "en_erreur" : null
  if (etat === null) return { ecarte: "statut_inconnu", misAJour }
  const recu = instantMs(f.submittedAt)
  return { flux: { id, recu_le: recu === null ? null : isoMs(recu), mis_a_jour: isoMs(misAJour), etat } }
}

const LECTURE_STATUTS: LectureDesFlux<FluxDeStatut> = {
  lire: fluxDeCycleDeVie,
  objets: "statuts",
  apresPlafond: "relancez la lecture pour la suite",
  relance: "relancez la lecture",
  // Les statuts gardent leur règle (PLAT-INCONNU-Q1 ne vise que la réception des factures).
  inconnuRetientLaReprise: false,
}

/** Ce que le relevé demande à la plateforme : la recherche des statuts entrants, page à page, et l'original de chacun. */
function plateformeDuReleve(
  plateforme: {
    appelJson: (methode: "GET" | "POST", chemin: string, corps?: unknown) => Promise<ReponseJson>
    fichier: (chemin: string) => Promise<ReponseFichier>
  },
  taillePage: number,
): { page: (demande: DemandeDePage) => Promise<PageFlux>; telecharger: (fluxId: string) => Promise<ReponseFichier> } {
  return {
    page: async (demande) => {
      const corps = {
        where: {
          flowType: [TYPE_CYCLE_DE_VIE],
          flowDirection: ["In"],
          ...(demande.updatedAfter ? { updatedAfter: demande.updatedAfter } : {}),
        },
        limit: taillePage,
        ...(demande.cursor ? { cursor: demande.cursor } : {}),
      }
      const r = await plateforme.appelJson("POST", "/v1/flows/search", corps)
      if (r.statut < 200 || r.statut >= 300 || r.redirection) throw new ErreurDePage(r)
      return (r.donnees ?? {}) as PageFlux
    },
    telecharger: (fluxId) => plateforme.fichier(`/v1/flows/${encodeURIComponent(fluxId)}?docType=Original`),
  }
}

/** Un statut lu, tel qu'il s'écrit dans `statuts_factures_recus` : le dossier, l'hôte et le lecteur, l'appelant les pose. */
interface LigneStatut {
  facture_id: string
  flux_id: string
  code: string
  message_id: string | null
  emis_le: string | null
  createur_role: string | null
  date_statut: string | null
  motifs: string | null
  commentaire: string | null
  montants: MontantRecu[]
}

/** Ce que l'écran dit d'un message qui porte sur un autre statut (un 601), quand il concerne le dossier. */
interface DetailStatut {
  reference: string
  date_objet: string | null
  motifs: string | null
  commentaire: string | null
}

// Pourquoi un statut ne se garde pas : ce que dit le rattachement (cdarRecu), ou ce qu'a dit la plateforme ou la base.
type EcartReleve = EcartStatutRecu | "introuvable" | "trop_lourd" | "refuse"

type IssueStatut =
  | { flux: string; issue: "garde"; facture_id: string; code: string; avertissements: string[] }
  | { flux: string; issue: "deja_lu" }
  | { flux: string; issue: "ecarte"; ecart: EcartReleve; raison: string; code: string | null; detail: DetailStatut | null }
  | { flux: string; issue: "echec"; raison: string; statut_http: number | null }

interface DependancesReleve {
  page: (demande: DemandeDePage) => Promise<PageFlux>
  telecharger: (fluxId: string) => Promise<ReponseFichier>
  /** Les flux déjà gardés parmi ceux-là ; null quand on ne le sait pas — chacun se lit alors, et la base reconnaît les siens. */
  dejaLus: (fluxIds: string[]) => Promise<Set<string> | null>
  /** La facture du dossier qui porte ce numéro, ou null. */
  factureDuNumero: (numero: string) => Promise<{ facture: FacturePourStatutRecu | null } | { erreur: string }>
  /** « deja » : la base a reconnu le flux (23505) ; `refus` : elle refuse le statut (23514), sous une phrase d'ici. */
  ecrire: (ligne: LigneStatut) => Promise<"ecrit" | "deja" | { refus: string } | { erreur: string }>
  maintenant: () => number
}

interface BornesReleve {
  taillePage: number
  maxFlux: number
  maxPages: number
  echeanceRecherche: number
  echeanceTelechargements: number
  maxTelechargements: number
  maxOctets: number
}

interface Releve {
  issues: IssueStatut[]
  ecartes: Ecartes
  en_attente: number
  en_erreur: number
  /** Les statuts prêts que le relevé n'a pas lus — le temps ou le nombre —, que le suivant lira. */
  reportes: number
  pages: number
  complete: boolean
  motif: string | null
  jusqua: string | null
}

/**
 * Un statut prêt : téléchargé, lu, rattaché, écrit. `interrompre` quand la plateforme refuse l'accès : les suivants le
 * seraient aussi.
 */
async function traiterStatut(
  deps: DependancesReleve, fluxId: string, sirenDuDossier: string | null, maxOctets: number,
): Promise<{ issue: IssueStatut; interrompre: boolean }> {
  const ecarte = (ecart: EcartReleve, raison: string, code: string | null = null, detail: DetailStatut | null = null) =>
    ({ issue: { flux: fluxId, issue: "ecarte" as const, ecart, raison, code, detail }, interrompre: false })
  const echec = (raison: string, statutHttp: number | null, interrompre = false) =>
    ({ issue: { flux: fluxId, issue: "echec" as const, raison, statut_http: statutHttp }, interrompre })

  const t = await deps.telecharger(fluxId)
  if (t.redirectionRefusee) return echec("La plateforme renvoie ce statut vers une adresse que la fonction ne suit pas.", t.statut)
  if (t.tropLourd || (t.octets !== null && t.octets.length > maxOctets)) {
    return ecarte("trop_lourd", "Le message est trop lourd pour un statut : il n'est pas lu.")
  }
  if (t.octets === null) {
    if (t.statut === 404) return ecarte("introuvable", "La plateforme ne rend plus ce message.")
    const e = erreurPlateforme("téléchargement d'un statut", { statut: t.statut, donnees: null, redirection: false })
    return echec(e.message, t.statut, e.acces)
  }
  if (natureFichier(t.octets) !== "xml") return ecarte("illisible", "Le message n'est pas un XML : ce n'est pas un statut qu'on sait lire.")
  let xml: string
  try {
    xml = new TextDecoder("utf-8", { fatal: true }).decode(t.octets)
  } catch {
    return ecarte("illisible", "Le message n'est pas écrit en UTF-8.")
  }
  const lecture = lireStatutRecu(xml)
  if ("refus" in lecture) return ecarte(lecture.refus, lecture.raison)
  const lu = lecture.lu
  let facture: FacturePourStatutRecu | null = null
  if (lu.objet === "facture" && (CODES_STATUT_RECU as readonly string[]).includes(lu.code) && lu.siren !== null) {
    const trouvee = await deps.factureDuNumero(lu.reference)
    if ("erreur" in trouvee) return echec(`La facture que ce statut désigne n'a pas pu être cherchée (${trouvee.erreur}).`, null)
    facture = trouvee.facture
  }
  const rattachement = rattacherStatutRecu(lu, facture, sirenDuDossier)
  if ("ecart" in rattachement) {
    // Un message sur un autre statut (le 601) ne désigne aucune facture : l'écran en dit ce qu'il porte quand il
    // concerne le dossier — jamais ce que porte le message d'une autre entreprise.
    const duDossier = lu.objet === "statut" && lu.siren !== null && lu.siren === sirenDuDossier
    const detail = duDossier
      ? { reference: lu.reference, date_objet: lu.dateObjet, motifs: lu.motifs, commentaire: lu.commentaire }
      : null
    return ecarte(rattachement.ecart, rattachement.raison, lu.code, detail)
  }
  const ecrit = await deps.ecrire({
    facture_id: rattachement.factureId, flux_id: fluxId, code: lu.code, message_id: lu.messageId, emis_le: lu.emisLe,
    createur_role: lu.createurRole, date_statut: lu.dateStatut, motifs: lu.motifs, commentaire: lu.commentaire,
    montants: lu.montants,
  })
  if (ecrit === "ecrit") {
    return {
      issue: { flux: fluxId, issue: "garde", facture_id: rattachement.factureId, code: lu.code, avertissements: lu.avertissements },
      interrompre: false,
    }
  }
  if (ecrit === "deja") return { issue: { flux: fluxId, issue: "deja_lu" }, interrompre: false }
  if ("refus" in ecrit) return ecarte("refuse", ecrit.refus, lu.code)
  return echec(`Le statut n'a pas pu être enregistré (${ecrit.erreur}).`, null)
}

/**
 * La raison que lève la garde des statuts lus (`garder_statut_facture_recu`, supabase/schema/20261009034144_cycle_de_vie_des_factures_emises.sql)
 * quand le statut désigne une facture qui n'est pas validée dans son dossier : reconnue au mot près, jamais recopiée.
 */
const REFUS_DU_STATUT_HORS_DE_SA_FACTURE = "Un statut lu désigne une facture validée de son dossier."

/**
 * Le point de reprise que le relevé rend possible : celui de la recherche quand tout est traité ; sinon, la plus grande
 * date de la liste STRICTEMENT antérieure au premier statut resté à faire, jamais au-delà de celui de la recherche ; nul
 * — le point actuel reste — quand aucune ne l'est. La règle de `pointDeReprise` (src/lib/receptionPlateforme.ts).
 */
function repriseDesStatuts(
  recherche: { flux: { mis_a_jour: string }[]; jusqua: string | null }, restes: { mis_a_jour: string }[],
): string | null {
  const plafond = recherche.jusqua
  if (plafond === null) return null
  if (restes.length === 0) return plafond
  const premiere = restes.reduce((min, f) => (f.mis_a_jour < min ? f.mis_a_jour : min), restes[0].mis_a_jour)
  let point: string | null = null
  for (const f of recherche.flux) {
    if (f.mis_a_jour < premiere && f.mis_a_jour <= plafond && (point === null || f.mis_a_jour > point)) point = f.mis_a_jour
  }
  return point
}

/**
 * Le relevé : la recherche des statuts depuis `depuis`, puis chaque statut prêt, dans l'ordre de sa date de mise à jour,
 * tant que le temps et le nombre le permettent. Rend ce que chacun est devenu, et le point de reprise que le relevé rend
 * possible (`jusqua`), que l'appelant borne et enregistre.
 */
async function releverStatuts(
  deps: DependancesReleve, depuis: string | null, sirenDuDossier: string | null, bornes: BornesReleve,
): Promise<Releve> {
  const recherche = await rechercherFlux(deps.page, depuis, {
    taillePage: bornes.taillePage, maxFlux: bornes.maxFlux, maxPages: bornes.maxPages, echeance: bornes.echeanceRecherche,
    maintenant: deps.maintenant,
  }, LECTURE_STATUTS)
  const prets = recherche.flux.filter((f) => f.etat === "pret")
    .sort((a, b) => (a.mis_a_jour < b.mis_a_jour ? -1 : a.mis_a_jour > b.mis_a_jour ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const connus = prets.length > 0 ? await deps.dejaLus(prets.map((f) => f.id)) : null
  const issues: IssueStatut[] = []
  const restes: FluxDeStatut[] = []
  let arret: string | null = null
  let telecharges = 0
  let reportes = 0
  for (const flux of prets) {
    if (connus?.has(flux.id)) {
      issues.push({ flux: flux.id, issue: "deja_lu" })
      continue
    }
    if (arret === null && telecharges >= bornes.maxTelechargements) {
      arret = `plus de ${bornes.maxTelechargements} statuts à lire à la fois : relancez la lecture pour la suite`
    }
    if (arret === null && deps.maintenant() > bornes.echeanceTelechargements) {
      arret = "le temps d'un appel est écoulé : relancez la lecture pour la suite"
    }
    if (arret !== null) {
      restes.push(flux)
      reportes++
      continue
    }
    telecharges++
    const { issue, interrompre } = await traiterStatut(deps, flux.id, sirenDuDossier, bornes.maxOctets)
    issues.push(issue)
    if (issue.issue === "echec") {
      restes.push(flux)
      if (interrompre) arret = issue.raison
    }
  }
  return {
    issues,
    ecartes: recherche.ecartes,
    en_attente: recherche.flux.filter((f) => f.etat === "en_attente").length,
    en_erreur: recherche.flux.filter((f) => f.etat === "en_erreur").length,
    reportes,
    pages: recherche.pages,
    complete: recherche.complete && restes.length === 0,
    motif: arret ?? recherche.motif
      ?? (restes.length > 0 ? "des statuts n'ont pas pu être lus : relancez la lecture pour les reprendre" : null),
    jusqua: repriseDesStatuts(recherche, restes),
  }
}

/** Ce que le journal dit d'un relevé : des nombres, et les codes HTTP des téléchargements qui ont échoué. */
function compteDuReleve(r: Releve) {
  const de = (issue: IssueStatut["issue"]) => r.issues.filter((i) => i.issue === issue).length
  const codes = [...new Set(r.issues.flatMap((i) => (i.issue === "echec" && i.statut_http !== null ? [i.statut_http] : [])))]
    .sort((a, b) => a - b)
  return {
    pages: r.pages,
    gardes: de("garde"),
    dejaLus: de("deja_lu"),
    ecartes: de("ecarte") + Object.values(r.ecartes).reduce((a, b) => a + b, 0),
    echecs: de("echec"),
    enAttente: r.en_attente,
    reportes: r.reportes,
    codes: codes.length > 0 ? codes.join(",") : "aucun",
  }
}
// ── FIN CYCLE DE VIE ────────────────────────────────────────────────────────────────────────────────

// Les trois types que les blocs du générateur nomment, déclarés comme src/lib/types.ts les déclare
// (copiesFacturation.test.ts le vérifie).
type StatutTva = 'redevable' | 'franchise' | 'exonere'
type ArticleExoneration = 'cgi_261_4_1' | 'cgi_261_4_4_a' | 'cgi_261_4_4_b' | 'cgi_261_c_2'
type NatureOperation = 'biens' | 'services' | 'mixte'

// ── DÉBUT COPIE montantsFacture ──────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee) et dans celle qui l'envoie par e-mail (send-email) : elles sont auto-portées, et le générateur de la
// facture électronique, que les deux premières recopient aussi, en dépend. `copiesFacturation.test.ts` compare chaque
// copie à celui-ci et l'exécute seule.

export interface LigneCalculee {
  montant_ht: number
  montant_tva: number
  montant_ttc: number
}

// LE CALCUL SE FAIT SUR LES DÉCIMAUX QUE LA BASE REÇOIT, EN ENTIERS. Une quantité, un prix et un taux partent en JSON,
// qui écrit d'un nombre son écriture décimale la plus courte (celle de `String`), et la base la garde EXACTEMENT, dans une
// colonne `numeric`. Le nombre binaire que tient le navigateur n'est pas ce décimal : 32,05 y vaut 32,04999999999999716…,
// si bien que 0,5 × 32,05 × 100 y faisait 1 602,4999… et que l'arrondi rendait 16,02 € d'une ligne de 16,025 €, quand le
// demi éloigné de zéro en fait 16,03 € (de même 0,5 × 2,01 et 1,5 × 0,15). La base refait ce calcul pour plafonner les
// encaissements (`centimes_ligne_facture`), en `numeric` depuis la correction de la facture (31/10/2026) : les deux côtés
// arrondissent le même décimal. Un nombre se lit donc comme un entier et une puissance de dix — « 32.05 », 3205 × 10⁻² ;
// « 1.5e-7 », 15 × 10⁻⁸ —, et le calcul se fait en entiers (BigInt), sans perte.
function enDecimal(x: number): [bigint, number] {
  const [mantisse, exposant = '0'] = String(x).split('e')
  const [entiere, fraction = ''] = mantisse.split('.')
  return [BigInt(entiere + fraction), Number(exposant) - fraction.length]
}

// `entier` × 10^`puissance`, à l'unité, le demi ÉLOIGNÉ DE ZÉRO dans les deux sens : la règle de `round` sur un `numeric`.
// Une ligne d'avoir à −0,125 € vaut −0,13 €, comme la même ligne d'une facture vaut 0,13 € : l'avoir, relu dans son sens
// par le générateur de la facture électronique (un avoir de la norme porte des montants positifs), retrouve les montants
// qu'on a enregistrés.
function aLUnite(entier: bigint, puissance: number): bigint {
  if (puissance >= 0) return entier * 10n ** BigInt(puissance)
  const diviseur = 10n ** BigInt(-puissance)
  const quotient = entier / diviseur
  const reste = entier % diviseur
  return 2n * (reste < 0n ? -reste : reste) >= diviseur ? quotient + (entier < 0n ? -1n : 1n) : quotient
}

// Chaque ligne est arrondie avant d'être sommée (comme le ferait n'importe quel logiciel de facturation), plutôt que de
// sommer des valeurs brutes puis d'arrondir le total : les deux méthodes peuvent différer d'un centime. Le HT au centime,
// puis la TVA sur ce HT, au centime ; le TTC, leur somme. Une valeur qui n'est pas un nombre fini ne fait pas un montant.
export function calculerLigne(quantite: number, prixUnitaireHt: number, tauxTva: number): LigneCalculee {
  if (!Number.isFinite(quantite) || !Number.isFinite(prixUnitaireHt) || !Number.isFinite(tauxTva)) {
    return { montant_ht: Number.NaN, montant_tva: Number.NaN, montant_ttc: Number.NaN }
  }
  const [q, puissanceQ] = enDecimal(quantite)
  const [p, puissanceP] = enDecimal(prixUnitaireHt)
  const [t, puissanceT] = enDecimal(tauxTva)
  const ht = aLUnite(q * p, puissanceQ + puissanceP + 2)
  const tva = aLUnite(ht * t, puissanceT - 2)
  return { montant_ht: Number(ht) / 100, montant_tva: Number(tva) / 100, montant_ttc: Number(ht + tva) / 100 }
}
// ── FIN COPIE montantsFacture ────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE remiseParLigne ───────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après celui de montantsFacture.ts dont il appelle `calculerLigne` : le générateur de la facture
// électronique (factureCii.ts) y prend le net d'une ligne remisée (BT-131) et sa TVA, le calcul même de la base
// (`centimes_ligne_remisee`), jamais un autre (RL4). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

/** Le HT et la TVA d'une ligne, en centimes entiers. */
export interface CentimesDeLigne {
  ht: number
  tva: number
}

// Un zéro négatif (le sens d'un avoir appliqué à zéro) se rend comme zéro.
const sansZeroNegatif = (x: number): number => (x === 0 ? 0 : x)

// La TVA d'un HT en centimes, sur le décimal exact : `calculerLigne` d'une quantité égale au HT en euros, au prix d'un euro, rend
// `round(HT × taux × 0,01)` — le calcul même de la base, le demi éloigné de zéro. `String` écrit un nombre de centimes divisé
// par cent sous son décimal exact à deux chiffres (« 16.03 ») : `calculerLigne` le lit tel quel, en entiers.
function tvaDuHt(htCentimes: number, tauxTva: number): number {
  return Math.round(calculerLigne(htCentimes / 100, 1, tauxTva).montant_tva * 100)
}

/**
 * Le HT et la TVA d'une ligne, en centimes, dans le SENS DU DOCUMENT, nets de sa remise : la jumelle de `centimes_ligne_remisee`.
 * Sans remise (nulle), ceux de `centimes_ligne_facture` — le calcul d'hier, au centime près. Une valeur qui n'est pas un nombre
 * fini, ou une remise qui n'est pas un entier sûr, ne fait pas un montant.
 */
export function centimesDeLaLigneRemisee(
  quantite: number,
  prixUnitaireHt: number,
  tauxTva: number,
  avoir: boolean,
  remiseCentimes: number | null,
): CentimesDeLigne {
  const c = calculerLigne(quantite, prixUnitaireHt, tauxTva)
  if (Number.isNaN(c.montant_ht) || (remiseCentimes !== null && !Number.isSafeInteger(remiseCentimes))) {
    return { ht: Number.NaN, tva: Number.NaN }
  }
  const sens = avoir ? -1 : 1
  // Le brut dans le sens du document : l'arrondi éloigne le demi de zéro dans les deux sens, l'opposé d'un montant arrondi est
  // l'arrondi de l'opposé (la règle de `centimes_ligne_facture`, qui retourne la quantité d'un avoir avant d'arrondir).
  const brut = sens * Math.round(c.montant_ht * 100)
  if (remiseCentimes === null) {
    return { ht: sansZeroNegatif(brut), tva: sansZeroNegatif(sens * Math.round(c.montant_tva * 100)) }
  }
  const net = brut - remiseCentimes
  return { ht: sansZeroNegatif(net), tva: sansZeroNegatif(tvaDuHt(net, tauxTva)) }
}
// ── FIN COPIE remiseParLigne ─────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE statutTva ────────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee) : le générateur de la facture électronique, qu'elles recopient aussi, en tire le motif d'une
// ligne à 0 % et le refus d'une ligne taxée. `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

export interface Exoneration {
  code: ArticleExoneration
  // Ce que l'article exonère, pour la liste de choix.
  objet: string
  // La disposition, telle qu'une facture la cite.
  reference: string
  // La mention de la facture : la référence de la disposition qui exonère (CGI, ann. II, art. 242 nonies A).
  mention: string
  // Le code du motif d'exonération (BT-121 de la norme EN 16931), dans la liste VATEX que la France a complétée. La
  // facture électronique (factureCii.ts) transmet le code ET le texte, et le validateur officiel de la norme les accepte.
  vatex: string
}

// La liste fermée de la base (`dossiers_article_exoneration_check`) : `statutTva.test.ts` la confronte à la
// migration exportée. Un article qui n'y est pas se saisit à la main sur la facture.
export const EXONERATIONS: readonly Exoneration[] = [
  {
    code: 'cgi_261_4_1',
    objet: 'Soins dispensés par les professions médicales et paramédicales',
    reference: 'art. 261, 4, 1° du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 1° du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_4_4_a',
    objet: 'Enseignement scolaire ou universitaire, formation professionnelle continue',
    reference: 'art. 261, 4, 4° a du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 4° a du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_4_4_b',
    objet: 'Cours particuliers donnés par une personne physique à ses élèves',
    reference: 'art. 261, 4, 4° b du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 4° b du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_c_2',
    objet: 'Assurance et réassurance, courtage et intermédiation en assurance',
    reference: 'art. 261 C, 2° du CGI',
    mention: 'Exonération de TVA, art. 261 C, 2° du CGI.',
    vatex: 'VATEX-FR-CGI261C-2',
  },
]

export function exonerationDe(article: ArticleExoneration | null): Exoneration | null {
  return article == null ? null : EXONERATIONS.find((e) => e.code === article) ?? null
}

export const MENTION_FRANCHISE = 'TVA non applicable, art. 293 B du CGI.'
export const VATEX_FRANCHISE = 'VATEX-FR-FRANCHISE'

export interface MotifExoneration {
  // La catégorie de TVA de la ligne (BT-151) : E, exonérée — la franchise en base comprise, dans la norme.
  categorie: 'E'
  code: string
  texte: string
}

// Le motif d'une ligne à 0 % qu'on transmet à une plateforme (BT-120, BT-121), ou la raison de ne pas la
// transmettre : un motif faux part dans une facture que l'administration reçoit, et ne se reprend que par un avoir.
export function motifExoneration(
  statut: StatutTva | null, article: ArticleExoneration | null,
): { motif: MotifExoneration; refus: null } | { motif: null; refus: string } {
  if (statut == null) {
    return { motif: null, refus: 'Le statut de TVA du dossier est à préciser : à choisir dans l’onglet TVA du dossier avant de transmettre une facture.' }
  }
  if (statut === 'franchise') {
    return { motif: { categorie: 'E', code: VATEX_FRANCHISE, texte: MENTION_FRANCHISE }, refus: null }
  }
  const exoneration = exonerationDe(article)
  if (exoneration) {
    return { motif: { categorie: 'E', code: exoneration.vatex, texte: exoneration.mention }, refus: null }
  }
  return {
    motif: null,
    refus: statut === 'exonere'
      ? 'Le dossier est exonéré sans article d’exonération : l’article est à choisir dans l’onglet TVA du dossier avant de transmettre une facture à 0 %.'
      : 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : à choisir dans l’onglet TVA du dossier, ou le taux est à corriger.',
  }
}

// Une ligne qui porte de la TVA sur la facture d'un dossier qui n'en facture pas. Toute personne qui mentionne la
// TVA sur une facture en devient redevable du seul fait de l'avoir facturée (CGI, art. 283, 3) : c'est une
// facture à corriger par un avoir, pas à transmettre.
export function refusTauxPositif(statut: StatutTva | null, taux: number): string | null {
  if (taux <= 0) return null
  const tauxLu = `${String(taux).replace('.', ',')}\u00a0%`
  if (statut === 'franchise') {
    return `Un dossier en franchise en base ne facture pas de TVA : une ligne à ${tauxLu} la rendrait due (art. 283, 3 du CGI). `
      + 'S’il a dépassé les seuils de la franchise, il est redevable : son statut de TVA est à changer.'
  }
  if (statut === 'exonere') {
    return `Un dossier exonéré ne facture pas de TVA : une ligne à ${tauxLu} la rendrait due (art. 283, 3 du CGI). `
      + 'Si une partie de son activité est taxable, il est redevable, avec l’article de son exonération.'
  }
  return null
}
// ── FIN COPIE statutTva ──────────────────────────────────────────────────────────────────────────────────────────────

// LE NOM QUE LA FACTURE IMPRIME POUR SON ÉMETTEUR (FACT-Q5 (A), réponse du cabinet du 27/11/2026) : le nom du vendeur (BT-27)
// d'une facture figée est la dénomination qu'elle a figée, celle que le papier imprime, et non le nom interne du dossier
// recopié dans `emetteur_nom` ; le générateur (`donneesDeLaFacture`) le prend de ce bloc, copié de src/lib/nomDeLEmetteur.ts
// au caractère près (copiesFacturation.test.ts, nomDeLEmetteurCopie.test.ts). Une facture d'avant s'écrit comme hier.
// ── DÉBUT COPIE nomDeLEmetteur ───────────────────────────────────────────────────────────────────────────────────────
/** Ce qu'une facture lue porte de son émetteur : le drapeau des mentions figées, la dénomination figée, le nom recopié. */
export interface EmetteurDeLaFacture {
  mentions_figees?: boolean | null
  denomination_imprimee?: string | null
  emetteur_nom: string | null
}

/** Le nom que la facture imprime pour son émetteur : la dénomination figée d'une facture figée, sinon `emetteur_nom`. */
export function nomDeLEmetteur(f: EmetteurDeLaFacture): string | null {
  const denomination = f.denomination_imprimee
  if (f.mentions_figees === true && typeof denomination === 'string' && denomination.trim() !== '') return denomination
  return f.emetteur_nom
}
// ── FIN COPIE nomDeLEmetteur ─────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE factureCii ───────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après ceux de montantsFacture.ts, de remiseParLigne.ts et de statutTva.ts : elles sont auto-portées, et ce qu'elles
// transmettent doit être le fichier que les tests de ce module ont passé au validateur officiel. Il ne nomme rien
// d'autre hors de lui que trois types, que chaque fonction déclare comme types.ts les déclare (StatutTva,
// ArticleExoneration, NatureOperation). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

export const PROFIL_EN16931 = 'urn:cen.eu:en16931:2017'

// L'unité « pièce » de la recommandation 20 de la CEE-ONU : l'application ne distingue pas encore les unités par ligne
// (une heure, un kilogramme), et la règle BR-23 en exige une sur chaque ligne.
export const UNITE_GENERIQUE = 'C62'

// Les taux que la DGFiP admet (règle G1.24), en pour cent.
export const TAUX_ADMIS: readonly number[] = [0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6]

// L'adresse électronique d'une partie dans l'annuaire de la facturation électronique : le schéma « FRCTC electronic
// address » (0225 de la liste ISO 6523, que l'annexe 7 de la DGFiP ajoute), dont la valeur est le SIREN, puis au besoin
// le SIRET, un code de routage ou un suffixe, séparés par « _ » (règles G1.93, G1.95 et G1.115).
export const SCHEMA_ADRESSE_ELECTRONIQUE = '0225'
const SCHEMA_SIREN = '0002'
const SCHEMA_SIRET = '0009'

const NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
} as const

export interface VendeurCii {
  // L'identité de l'émetteur, telle que la facture l'a figée à sa validation (emetteur_nom, emetteur_siret,
  // emetteur_adresse) — jamais celle d'aujourd'hui.
  nom: string | null
  siret: string | null
  adresse: string | null
  // Le numéro de TVA intracommunautaire du dossier (BT-31). Celui d'un dossier redevable se calcule sur son SIREN
  // (`numeroTvaFrancais`) ; un dossier en franchise ou exonéré n'en a pas toujours un : il se calcule de même quand le
  // cabinet a dit qu'il en a un (`numero_tva_attribue`), et le module ne l'invente jamais.
  numeroTva: string | null
  // Le cabinet a dit que ce dossier en franchise ou exonéré a un numéro de TVA (la case de l'onglet TVA) : s'il manque
  // encore, c'est qu'il ne se calcule pas, et ce n'est plus la case qui se réclame.
  numeroTvaAttribue: boolean
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
}

export interface OrigineCii {
  numero: string | null
  date_emission: string
}

// Une ligne de la facture (`facture_lignes`), telle que le générateur la lit.
export interface LigneCii {
  ordre: number
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  // Sa provenance, figée avec la facture (étape A7a) : l'unité (BT-130, un code de la recommandation 20 de la CEE-ONU, la
  // liste fermée des articles) et la référence de l'article (BT-155). Le générateur ne les lit que d'une facture qui a
  // figé ses mentions (`mentions_figees`) ; nulles, ou absentes d'une lecture d'avant, elles ne changent rien.
  unite?: string | null
  reference?: string | null
  // La remise de la ligne (MANQ2-Q3 (A), RL4 ; docs/conceptions/68-remise-par-ligne.md) : un nombre entier de centimes,
  // positif dans le sens du document, et son motif, que la base pose ensemble et fige avec la facture (préparée n° 42,
  // `remises_des_lignes`). FACULTATIVES : nulles, ou absentes d'une lecture qui ne les nomme pas, aucune remise — et la ligne
  // s'écrit à l'octet près comme hier. Posées, la ligne porte son BG-27 et son net (BT-131), calculé par
  // `centimesDeLaLigneRemisee` (bloc remiseParLigne), jamais autrement.
  remise_centimes?: number | null
  remise_motif?: string | null
}

// La facture (`factures_emises`), telle que le générateur la lit : les colonnes dont il se sert, sous leurs types en
// base. FactureEmise (types.ts) en porte d'autres, et le compilateur vérifie qu'elle se lit comme celle-ci
// (copiesFacturation.test.ts) : une valeur ajoutée à l'une de ses listes fermées ne passerait pas ici en silence.
export interface FactureCii {
  numero: string | null
  statut: 'brouillon' | 'validee'
  type: 'facture' | 'avoir'
  date_emission: string
  date_echeance: string | null
  tiers_nom: string
  tiers_adresse: string | null
  tiers_siret: string | null
  montant_ht: number
  montant_tva: number
  montant_ttc: number
  mentions_legales: string | null
  type_client: 'assujetti' | 'organisme_public' | 'non_assujetti' | 'etranger' | null
  tiers_siren: string | null
  tiers_adresse_electronique: string | null
  code_service: string | null
  numero_engagement: string | null
  nature_operation: NatureOperation | null
  date_prestation: string | null
  periode_debut: string | null
  periode_fin: string | null
  livraison_adresse: string | null
  livraison_code_postal: string | null
  livraison_ville: string | null
  livraison_pays: string | null
  option_debits: boolean | null
  // CE QUE LA FACTURE A FIGÉ À SA VALIDATION (étape A7a, en base depuis le 29/10/2026 ; le CII les lit depuis A7c) : vrai
  // seulement sur une facture validée depuis, qui porte alors son statut et son numéro de TVA, ses conditions de paiement
  // et le RIB confirmé du jour. Une facture d'avant a `mentions_figees` faux et le reste nul, et s'écrit comme hier, à
  // l'octet près. FACULTATIVES, comme dans FactureEmise : une lecture qui ne les porte pas n'a rien figé.
  mentions_figees?: boolean
  statut_tva?: StatutTva | null
  article_exoneration?: ArticleExoneration | null
  numero_tva_attribue?: boolean | null
  numero_tva_imprime?: string | null
  // Un des moyens de `parametres_facturation_moyen_prefere_check` (MOYENS_DE_PAIEMENT_CII).
  moyen_prefere?: string | null
  escompte?: string | null
  penalites?: string | null
  iban_imprime?: string | null
  bic_imprime?: string | null
  titulaire_imprime?: string | null
  // La dénomination que la facture a figée (A7a), que le papier imprime pour l'émetteur : le nom du vendeur (BT-27) d'une
  // facture figée depuis FACT-Q5, par la règle de l'aperçu et de l'e-mail (`nomDeLEmetteur`, bloc copié à côté de celui-ci).
  denomination_imprimee?: string | null
  // LA CASE « DÉJÀ PAYÉE » (MANQ2-Q1 (A) ; migration n° 44 `facture_deja_payee`, préparée, pas appliquée) : vraie, la facture
  // est payée à son émission, et elle part sous le cadre B2, S2 ou M2 (`CADRES_DEJA_PAYEE`). FACULTATIVE : une lecture qui ne
  // la porte pas — les fonctions ne la nomment que sous `FACTURE_DEJA_PAYEE_EN_BASE` — n'a rien dit, et la facture part sous
  // le cadre d'hier, à l'octet près.
  deja_payee?: boolean | null
}

// ── Ce que la facture a figé : ses conditions de paiement (étape A7c) ───────────────────────────────────────────────
// L'aperçu imprimé (lib/mentionsFigeesVue.ts, `ceQueLaFactureImprime`) et le CII les composent par cette seule fonction :
// le texte que l'acheteur lit sur le papier est celui qu'il reçoit dans le fichier.

// L'indemnité forfaitaire pour frais de recouvrement : un montant que la loi fixe (C. com., art. D441-5), qu'aucun paramètre
// ne porte ; elle se dit, comme l'escompte et les pénalités, d'une facture à un professionnel (C. com., art. L441-9, I).
export const INDEMNITE_DE_RECOUVREMENT = 'Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € '
  + '(C. com., art. D441-5).'

// Les moyens de paiement d'un dossier (`parametres_facturation_moyen_prefere_check`), sous le libellé de l'écran
// (MOYENS_ENCAISSEMENT d'encaissementsFactures.ts, que factureCii.test.ts confronte à celui-ci) et le code UNTDID 4461 que
// le CII en transmet (BT-81 ; règle BR-CL-16 des artefacts EN 16931 v1.3.16, qui en tient la liste). Le virement est
// SEPA (58 : un IBAN figé est celui d'un compte de la zone) ; l'effet de commerce, la lettre de change que le créancier
// tire sur son débiteur (70) ; la compensation, celle entre partenaires (97) ; « autre » n'en désigne aucun (1).
export const MOYENS_DE_PAIEMENT_CII: Readonly<Record<string, { libelle: string; code: string }>> = Object.freeze({
  virement: { libelle: 'Virement', code: '58' },
  cheque: { libelle: 'Chèque', code: '20' },
  carte: { libelle: 'Carte bancaire', code: '48' },
  prelevement: { libelle: 'Prélèvement', code: '59' },
  especes: { libelle: 'Espèces', code: '10' },
  effet: { libelle: 'Effet de commerce', code: '70' },
  compensation: { libelle: 'Compensation', code: '97' },
  autre: { libelle: 'Autre', code: '1' },
})

// Le code « instrument non défini » (UNTDID 4461) : un RIB figé sans moyen préféré ne dit pas comment payer.
const MOYEN_NON_DEFINI = '1'

export interface ConditionsFigees {
  // Chacune est le texte imprimé, ou nulle quand la facture ne le porte pas.
  moyen: string | null
  escompte: string | null
  penalites: string | null
  indemnite: string | null
}

/**
 * Les conditions de paiement qu'une facture qui a figé ses mentions imprime, de ses seules colonnes : le moyen préféré,
 * puis, à un professionnel (une entreprise assujettie ou un organisme public), l'escompte, les pénalités et l'indemnité
 * forfaitaire. Un texte vide n'est pas imprimé.
 */
export function conditionsFigees(
  f: Pick<FactureCii, 'type_client' | 'moyen_prefere' | 'escompte' | 'penalites'>,
): ConditionsFigees {
  const professionnel = f.type_client === 'assujetti' || f.type_client === 'organisme_public'
  const texte = (t: string | null | undefined) => (t == null || t === '' ? null : t)
  const moyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.libelle ?? f.moyen_prefere : null
  return {
    moyen: moyen ? `Moyen de paiement préféré : ${moyen.toLowerCase()}.` : null,
    escompte: professionnel ? texte(f.escompte) : null,
    penalites: professionnel ? texte(f.penalites) : null,
    indemnite: professionnel ? INDEMNITE_DE_RECOUVREMENT : null,
  }
}

// ── L'acompte d'un devis (étape P5b4a ; conception : HISTORIQUE.md, « L'ACOMPTE D'UN DEVIS : LA CONCEPTION (P5B) ») ──
// La migration `acomptes_des_devis` marque la facture d'acompte (`factures_emises.acompte`, figée, jamais un avoir ; la
// date de son versement, `date_versement_acompte`, nulle le jour de la facture) et chaque ligne de la facture FINALE qui
// en reprend une, au signe opposé (`facture_lignes.reprise_facture_id`). Sources : annexe 7 v1.9 des spécifications
// externes de la DGFiP, G1.01 (386, la facture d'acompte ; 503, son avoir), G1.02 (B4, S4, M4 : « facture définitive
// après acompte »), G1.60 (ni 386 ni 503 sous ces cadres) ; annexe 1 v1.2, BT-9 (« date de versement en cas
// d'acompte ») et BG-3 (la facture finale faisant référence aux factures de pré-paiement).
//
// UN SEUL BG-3 PASSE LE SCHÉMA : le schéma CII D16B de la norme (artefacts de validation 1.3.16, HeaderTradeSettlementType)
// n'admet qu'un `InvoiceReferencedDocument` d'en-tête, quand le modèle sémantique en admet plusieurs et le format F1 D22B
// de la DGFiP aussi. La finale cite donc en BG-3 le plus ancien des acomptes qu'elle reprend, et TOUS dans ses conditions
// de paiement (BT-20) comme dans ses lignes (« Reprise de l'acompte F… du … ») : la référence aux différentes factures
// d'acompte (BOI-TVA-DECLA-30-20-20-10, § 60) est dans le document.

/** Une facture d'acompte qu'une ligne de la finale reprend, telle que la base la rend : `acompte` nul s'il n'est pas lu. */
export interface FactureDAcompteCii {
  id: string
  numero: string | null
  date_emission: string
  acompte: boolean | null
}

/** Une ligne de la finale qui reprend un acompte : son rang en base, et la facture reprise (nulle : illisible). */
export interface RepriseCii {
  ordre: number
  factureId: string | null
}

/**
 * La marque d'acompte et les reprises d'une facture. Un paramètre OBLIGATOIRE du générateur : une fonction qui ne lit pas
 * ces colonnes (la base de production ne les a pas encore) passe `SANS_ACOMPTE_CII`, et la facture s'écrit comme hier.
 */
export interface AcompteCii {
  // La facture est-elle une facture d'acompte ? Nul : la marque n'est pas lue.
  acompte: boolean | null
  // La date du versement de l'acompte (BT-9), quand elle diffère de celle de la facture.
  dateVersement: string | null
  // L'avoir : la facture qu'il corrige est-elle une facture d'acompte ? Nul : pas lu ; faux hors d'un avoir.
  origineAcompte: boolean | null
  reprises: readonly RepriseCii[]
  // Les factures d'acompte que les reprises citent, lues une par une.
  acomptesRepris: readonly FactureDAcompteCii[]
}

/** Ni acompte ni reprise : ce que passe une fonction qui ne lit pas les colonnes de l'acompte. */
export const SANS_ACOMPTE_CII: AcompteCii = Object.freeze({
  acompte: false,
  dateVersement: null,
  origineAcompte: false,
  reprises: Object.freeze([]),
  acomptesRepris: Object.freeze([]),
})

/**
 * L'acompte d'une facture, tel que les lignes lues le portent. Une valeur qui n'a pas la forme de sa colonne (absente
 * de la lecture, ou d'un autre type) est ILLISIBLE, jamais un « non » : le générateur refuse alors de transmettre.
 */
export function acompteLu(
  facture: { acompte?: unknown; date_versement_acompte?: unknown },
  lignes: readonly { ordre: number; reprise_facture_id?: unknown }[],
  origine: { acompte?: unknown } | null,
  repris: readonly { id: string; numero: string | null; date_emission: string; acompte?: unknown }[],
): AcompteCii {
  const versement = facture.date_versement_acompte
  const versementLu = versement === null || typeof versement === 'string'
  return {
    acompte: typeof facture.acompte === 'boolean' && versementLu ? facture.acompte : null,
    dateVersement: typeof versement === 'string' ? versement : null,
    origineAcompte: origine === null ? false : typeof origine.acompte === 'boolean' ? origine.acompte : null,
    reprises: lignes
      .filter((l) => l.reprise_facture_id !== null)
      .map((l) => ({ ordre: l.ordre, factureId: typeof l.reprise_facture_id === 'string' ? l.reprise_facture_id : null })),
    acomptesRepris: repris.map((r) => ({
      id: r.id, numero: r.numero, date_emission: r.date_emission, acompte: typeof r.acompte === 'boolean' ? r.acompte : null,
    })),
  }
}

export interface DonneesCii {
  facture: FactureCii
  lignes: LigneCii[]
  vendeur: VendeurCii
  // La facture qu'un avoir corrige (règles BR-55 et G1.31 : son numéro, et sa date).
  origine: OrigineCii | null
  acompte: AcompteCii
  // AAAA-MM-JJ : une facture ne se date pas dans l'avenir (règle G1.07).
  aujourdHui: string
}

// ── Identifiants ───────────────────────────────────────────────────────────────────────────────────────────────────

// La clé de Luhn : le dernier chiffre d'un SIREN ou d'un SIRET contrôle les autres (INSEE). Elle attrape la faute de
// frappe que l'annuaire refuserait — après la transmission, et sans dire laquelle.
function luhn(chiffres: string): boolean {
  let somme = 0
  for (let i = 0; i < chiffres.length; i++) {
    let d = Number(chiffres[chiffres.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    somme += d
  }
  return somme % 10 === 0
}

export function sirenValide(siren: string | null | undefined): siren is string {
  return siren != null && /^\d{9}$/.test(siren) && luhn(siren)
}

// Les établissements de La Poste (SIREN 356000000), trop nombreux pour la clé de Luhn, ont un SIRET dont la somme des
// chiffres est un multiple de 5 (INSEE) ; son siège (35600000000048) garde la clé de Luhn.
const SIEGE_DE_LA_POSTE = '35600000000048'

export function siretValide(siret: string | null | undefined): siret is string {
  if (siret == null || !/^\d{14}$/.test(siret)) return false
  if (siret.startsWith('356000000') && siret !== SIEGE_DE_LA_POSTE) {
    return [...siret].reduce((s, c) => s + Number(c), 0) % 5 === 0
  }
  return luhn(siret)
}

export function sirenDe(siret: string | null | undefined): string | null {
  const chiffres = (siret ?? '').replace(/\s/g, '')
  return /^\d{9}(\d{5})?$/.test(chiffres) ? chiffres.slice(0, 9) : null
}

// Le numéro de TVA intracommunautaire français d'une entreprise : FR, une clé de deux chiffres, le SIREN (CGI, art. 286
// ter ; clé = (12 + 3 × (SIREN modulo 97)) modulo 97).
export function numeroTvaFrancais(siren: string): string {
  const cle = (12 + 3 * (Number(siren) % 97)) % 97
  return `FR${String(cle).padStart(2, '0')}${siren}`
}

// ── Adresse ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdresseStructuree {
  lignes: string[]
  codePostal: string | null
  ville: string | null
}

// Une adresse saisie en texte libre, rangée dans les champs de la norme (BT-35 à BT-38) : la ligne qui commence par un
// code postal français de cinq chiffres donne le code postal et la ville, les autres sont les lignes de l'adresse.
// Une adresse sur une seule ligne qui finit par « , 75001 Paris » se lit de même. Rien d'autre n'est interprété : sans
// code postal reconnu, tout reste dans les lignes, telles qu'écrites.
export function adresseStructuree(texte: string | null): AdresseStructuree {
  let lignes = (texte ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l !== '')
  if (lignes.length === 1) {
    const m = /^(.+?),\s*(\d{5}\s+\S.*)$/.exec(lignes[0])
    if (m) lignes = [m[1].trim(), m[2].trim()]
  }
  for (let i = lignes.length - 1; i >= 0; i--) {
    const m = /^(\d{5})\s+(\S.*)$/.exec(lignes[i])
    if (m) return { lignes: lignes.filter((_, j) => j !== i), codePostal: m[1], ville: m[2] }
  }
  return { lignes, codePostal: null, ville: null }
}

// ── Lignes et montants ─────────────────────────────────────────────────────────────────────────────────────────────

export type CategorieTva = 'S' | 'E'

export interface LigneDocument {
  numero: number
  libelle: string
  // Dans le sens du document : positives sur une facture comme sur un avoir, sauf une remise, négative.
  quantite: number
  prix: number
  taux: number
  categorie: CategorieTva
  // Le montant NET de la ligne (BT-131), et sa TVA : nets de la remise de la ligne quand elle en porte une.
  htCentimes: number
  tvaCentimes: number
  // La remise de la ligne (BG-27 : BT-136 son montant, positif ; BT-139 son motif), ou nulle.
  remise: { centimes: number; motif: string } | null
}

export interface GroupeTva {
  categorie: CategorieTva
  taux: number
  baseCentimes: number
  tvaCentimes: number
  codeMotif: string | null
  motif: string | null
}

export interface MontantsDocument {
  lignes: LigneDocument[]
  groupes: GroupeTva[]
  htCentimes: number
  tvaCentimes: number
  ttcCentimes: number
}

const centimes = (euros: number) => Math.round(euros * 100)

// La ligne dans le sens du document. Le prix d'une ligne de la norme n'est jamais négatif (règle BR-27, G1.16) : une
// remise saisie avec un prix négatif se transmet avec une quantité négative, au même produit — donc au même montant,
// au bit près, puisque le produit de deux flottants ne dépend pas de leurs signes.
//
// UNE LIGNE QUI PORTE SA REMISE (RL4) : sa quantité et son prix restent ceux du brut (BT-129, BT-146), sa remise part en
// BG-27, et son montant (BT-131) est le NET — « quantité × prix net, moins les remises de ligne » (EN 16931-1, BT-131) —, sa
// TVA calculée sur ce net (CGI, art. 267, II). Les deux viennent de `centimesDeLaLigneRemisee` sur les valeurs ENREGISTRÉES
// de la ligne, le calcul de `centimes_ligne_remisee` qui a fait l'en-tête : la base de chaque taux est la somme des nets
// (BR-S-08, BR-E-08), le total des lignes aussi (BR-CO-10). Une ligne sans remise se calcule comme hier, par le même chemin.
export function montantsDuDocument(facture: Pick<FactureCii, 'type'>, lignes: LigneCii[], motif: { code: string; texte: string } | null): MontantsDocument {
  const sens = facture.type === 'avoir' ? -1 : 1
  const triees = [...lignes].sort((a, b) => a.ordre - b.ordre)
  const doc: LigneDocument[] = triees.map((l, i) => {
    let quantite = l.quantite * sens
    let prix = l.prix_unitaire_ht
    if (prix < 0) {
      quantite = -quantite
      prix = -prix
    }
    const remise = l.remise_centimes ?? null
    let htCentimes: number
    let tvaCentimes: number
    if (remise === null) {
      const c = calculerLigne(quantite, prix, l.taux_tva)
      htCentimes = centimes(c.montant_ht)
      tvaCentimes = centimes(c.montant_tva)
    } else {
      const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, facture.type === 'avoir', remise)
      htCentimes = c.ht
      tvaCentimes = c.tva
    }
    return {
      numero: i + 1,
      libelle: l.designation,
      quantite: quantite === 0 ? 0 : quantite,
      prix,
      taux: l.taux_tva,
      categorie: l.taux_tva > 0 ? 'S' : 'E',
      htCentimes,
      tvaCentimes,
      remise: remise === null ? null : { centimes: remise, motif: l.remise_motif ?? '' },
    }
  })
  const groupes: GroupeTva[] = []
  for (const l of doc) {
    let g = groupes.find((x) => x.categorie === l.categorie && x.taux === l.taux)
    if (!g) {
      g = {
        categorie: l.categorie,
        taux: l.taux,
        baseCentimes: 0,
        tvaCentimes: 0,
        codeMotif: l.categorie === 'E' ? motif?.code ?? null : null,
        motif: l.categorie === 'E' ? motif?.texte ?? null : null,
      }
      groupes.push(g)
    }
    g.baseCentimes += l.htCentimes
    g.tvaCentimes += l.tvaCentimes
  }
  // Dans un ordre qui ne dépend pas de la saisie : les taux du plus fort au plus faible.
  groupes.sort((a, b) => b.taux - a.taux)
  const htCentimes = doc.reduce((s, l) => s + l.htCentimes, 0)
  const tvaCentimes = doc.reduce((s, l) => s + l.tvaCentimes, 0)
  return { lignes: doc, groupes, htCentimes, tvaCentimes, ttcCentimes: htCentimes + tvaCentimes }
}

// ── Ce qui empêche de transmettre ──────────────────────────────────────────────────────────────────────────────────

// Un nombre décimal écrit sans exposant, avec au plus `decimales` chiffres après le point ; null s'il en porte plus, ou
// s'il ne s'écrit pas exactement — infini, ou au-delà de 2^53 unités de sa dernière décimale, où un nombre à virgule
// flottante ne dit plus ses derniers chiffres : `Number.isSafeInteger` écarte les deux. Les quantités admettent quatre
// décimales (G1.15), les prix six (G1.16). L'écart toléré suit la grandeur de `x * f` (quelques unités de la dernière
// position du flottant, 2^-50 de sa valeur) : fixe à 1e-6, il refusait un prix à deux décimales dès 16 384 €, où l'erreur
// du flottant sur `x * 10^6` le dépasse (edge-plateforme-agreee-2001#1, relecture adverse du 01/01/2027) ; une décimale de
// trop reste refusée, son écart valant au moins 0,1 sur `x * f`.
export function decimal(x: number, decimales: number): string | null {
  const f = 10 ** decimales
  const entier = Math.round(x * f)
  if (!Number.isSafeInteger(entier) || Math.abs(x * f - entier) > Math.max(1e-6, Math.abs(x * f) * 2 ** -50)) return null
  const a = Math.abs(entier)
  const fraction = String(a % f).padStart(decimales, '0').replace(/0+$/, '')
  return `${entier < 0 ? '-' : ''}${Math.floor(a / f)}${fraction ? `.${fraction}` : ''}`
}

// Une date AAAA-MM-JJ écrite JJ/MM/AAAA, comme l'écrit formatDate (format.ts), que le bloc ne peut pas nommer ;
// une valeur d'une autre forme est rendue telle quelle.
function dateLisible(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso
}

const NUMERO_ADMIS = /^[A-Za-z0-9 +_/-]{1,35}$/
const BORNES = '(années 2000 à 2099)'

// Le numéro d'une facture (G1.05) : 35 caractères au plus, chiffres, lettres, espace, « - », « + », « _ » et « / »,
// sans espace en tête, en fin ni doublé.
export function numeroAdmis(numero: string): boolean {
  return NUMERO_ADMIS.test(numero) && numero.trim() === numero && !numero.includes('  ')
}

const ADRESSE_ELECTRONIQUE = /^\d{9}(_[A-Za-z0-9._-]+(_[A-Za-z0-9_-]+)?)?$/

// Une année de 2000 à 2099, dans toute date que la facture transmet (règle G1.36).
function anneeAdmise(date: string): boolean {
  const annee = Number(date.slice(0, 4))
  return annee >= 2000 && annee <= 2099
}

// Les codes d'exonération qui sortent une facture entre entreprises de la facturation électronique (règle G2.32) :
// une facture qui ne porte QUE des opérations exonérées par les articles 261 à 261 E ne se transmet pas — sauf à un
// organisme public, que la règle excepte. La règle en énumère dix-neuf, et ce sont exactement les codes de la liste
// VATEX qui commencent ainsi (artefacts de validation 1.3.16) : le préfixe ne désigne rien d'autre.
function exonerationHorsChamp(code: string | null): boolean {
  return code != null && code.startsWith('VATEX-FR-CGI261')
}

// Tout ce qui empêche de transmettre la facture, dans l'ordre où l'écran le dit ; vide quand elle peut partir.
export function refusEmission(d: DonneesCii): string[] {
  const { facture: f, vendeur: v } = d
  const refus: string[] = []

  if (f.statut !== 'validee' || !f.numero) return ['Seule une facture validée se transmet.']
  if (!numeroAdmis(f.numero)) {
    refus.push(`Le numéro ${f.numero} ne peut pas être transmis : 35 caractères au plus — chiffres, lettres, espace, « - », « + », « _ » et « / ».`)
  }
  if (!anneeAdmise(f.date_emission)) refus.push(`La date d’émission (${dateLisible(f.date_emission)}) n’est pas une date admise ${BORNES}.`)
  else if (f.date_emission > d.aujourdHui) refus.push(`La facture est datée du ${dateLisible(f.date_emission)}, qui n’est pas encore arrivé.`)

  // Le destinataire. Un particulier et un client établi hors de France ne reçoivent pas de facture électronique :
  // l'opération se déclare par l'e-reporting.
  switch (f.type_client) {
    case null:
      refus.push('La facture doit dire à qui elle est adressée : une entreprise assujettie, ou un organisme public.')
      break
    case 'non_assujetti':
      refus.push('Une facture à un particulier ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
    case 'etranger':
      refus.push('Une facture à un client établi hors de France ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
  }
  const versEntreprise = f.type_client === 'assujetti' || f.type_client === 'organisme_public'

  if (f.nature_operation == null) {
    refus.push('La facture doit dire si elle porte sur des livraisons de biens, des prestations de services, ou les deux.')
  }

  // Le vendeur.
  const sirenVendeur = sirenDe(v.siret)
  if (videAlEcriture(v.nom)) refus.push('Le nom du dossier manque à la facture.')
  if (!sirenValide(sirenVendeur)) refus.push('Le SIRET du dossier, figé sur la facture, ne donne pas un SIREN valide (neuf chiffres et leur clé).')
  if (!v.adresse?.trim()) refus.push('L’adresse du dossier manque à la facture.')

  // Le client.
  if (versEntreprise) {
    if (videAlEcriture(f.tiers_nom)) refus.push('Le nom du client manque.')
    if (!sirenValide(f.tiers_siren)) refus.push('Le SIREN du client manque ou ne passe pas sa clé de contrôle.')
    if (!f.tiers_adresse?.trim()) refus.push('L’adresse du client manque.')
    const siret = f.tiers_siret?.replace(/\s/g, '') ?? null
    if (f.type_client === 'organisme_public' && !siret) {
      refus.push('Un organisme public se désigne par son SIRET (Chorus Pro) : celui du service destinataire est à indiquer.')
    }
    // Ce qui découle du SIREN ne se juge que sur un SIREN valide : son refus est déjà dit, et le redire sous une autre
    // forme ferait chercher deux fautes là où il n'y en a qu'une.
    if (siret) {
      if (!siretValide(siret)) refus.push('Le SIRET du client ne passe pas sa clé de contrôle.')
      else if (sirenValide(f.tiers_siren) && !siret.startsWith(f.tiers_siren)) refus.push('Le SIRET du client ne commence pas par son SIREN.')
    }
    const adresse = f.tiers_adresse_electronique
    if (adresse != null && !ADRESSE_ELECTRONIQUE.test(adresse)) {
      refus.push('L’adresse de facturation électronique du client n’a pas la forme que l’annuaire publie : SIREN, SIREN_SIRET ou SIREN_suffixe.')
    } else if (adresse != null && sirenValide(f.tiers_siren) && !adresse.startsWith(f.tiers_siren)) {
      refus.push('L’adresse de facturation électronique du client ne commence pas par son SIREN.')
    }
  }

  // La TVA, ligne par ligne.
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration)
  if (v.statutTva == null && motifConnu.refus) refus.push(motifConnu.refus)
  const triees = [...d.lignes].sort((a, b) => a.ordre - b.ordre)
  if (triees.length === 0) refus.push('La facture n’a aucune ligne.')
  const motifs = new Set<string>()
  triees.forEach((l, i) => {
    const n = i + 1
    if (videAlEcriture(l.designation)) refus.push(`Ligne ${n} : sa désignation manque.`)
    if (decimal(l.quantite, 4) == null) refus.push(`Ligne ${n} : la quantité ne s’écrit pas avec quatre décimales au plus.`)
    if (decimal(Math.abs(l.prix_unitaire_ht), 6) == null) refus.push(`Ligne ${n} : le prix ne s’écrit pas avec six décimales au plus.`)
    for (const r of refusDeLaRemise(f, l)) refus.push(`Ligne ${n} : ${r}`)
    if (!TAUX_ADMIS.includes(l.taux_tva)) {
      refus.push(`Ligne ${n} : le taux de ${String(l.taux_tva).replace('.', ',')} % n’est pas un taux de TVA admis.`)
    } else if (l.taux_tva > 0) {
      const r = refusTauxPositif(v.statutTva, l.taux_tva)
      if (r) refus.push(`Ligne ${n} : ${r}`)
    } else if (v.statutTva != null && motifConnu.refus) {
      motifs.add(motifConnu.refus)
    }
  })
  for (const m of motifs) refus.push(m)

  const motif = motifConnu.motif ? { code: motifConnu.motif.code, texte: motifConnu.motif.texte } : null
  const m = montantsDuDocument(f, triees, motif)
  const sens = f.type === 'avoir' ? -1 : 1
  if (triees.length > 0) {
    if (m.ttcCentimes <= 0) {
      refus.push(f.type === 'avoir'
        ? 'Un avoir crédite un montant : son total doit être positif.'
        : 'Le total de la facture n’est pas positif : un montant à rendre au client se fait par un avoir.')
    }
    if (centimes(sens * f.montant_ht) !== m.htCentimes || centimes(sens * f.montant_tva) !== m.tvaCentimes
      || centimes(sens * f.montant_ttc) !== m.ttcCentimes) {
      refus.push('Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : elle ne peut pas être transmise telle quelle.')
    }
  }

  // Entre entreprises, une facture qui ne porte que des opérations exonérées par l'article 261 sort du champ (G2.32) :
  // c'est alors tout ce qu'il y a à dire, et réclamer le numéro de TVA du dossier laisserait croire qu'il suffirait.
  const horsChamp = f.type_client === 'assujetti' && m.groupes.length > 0
    && m.groupes.every((g) => g.categorie === 'E' && exonerationHorsChamp(g.codeMotif))
  if (horsChamp) {
    refus.push('Une facture dont toutes les opérations sont exonérées par les articles 261 à 261 E du CGI n’entre pas dans la facturation électronique entre entreprises.')
  }

  // Une ligne à 0 % ou au taux normal demande le numéro de TVA du vendeur (règles BR-S-02, BR-E-02, G1.47). Celui d'un
  // dossier redevable découle de son SIREN, comme celui d'un dossier en franchise ou exonéré dont le cabinet a dit qu'il
  // en a un, et un statut à préciser se dit déjà : un numéro absent ne se réclame que s'il ne découle pas d'une faute
  // déjà dite.
  if (triees.length > 0 && !horsChamp) {
    if (!v.numeroTva) {
      if ((v.statutTva === 'franchise' || v.statutTva === 'exonere') && !v.numeroTvaAttribue) {
        refus.push('Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
          + 's’il en a un, sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA.')
      } else if (v.statutTva !== null && sirenValide(sirenVendeur)) {
        refus.push('Le numéro de TVA intracommunautaire du dossier manque.')
      }
    } else if (sirenValide(sirenVendeur) && v.numeroTva !== numeroTvaFrancais(sirenVendeur)) {
      refus.push('Le numéro de TVA intracommunautaire du dossier ne correspond pas à son SIREN.')
    }
  }

  // Ce que la facture doit dire du paiement et de l'opération.
  if (f.type === 'facture' && !f.date_echeance) {
    refus.push('La date d’échéance est à indiquer : la facture porte la date à laquelle le règlement doit intervenir (art. L441-9 du code de commerce).')
  }
  if (f.type === 'facture' && f.date_echeance && !anneeAdmise(f.date_echeance)) refus.push(`La date d’échéance n’est pas une date admise ${BORNES}.`)
  if (f.type === 'avoir') {
    if (!d.origine || !d.origine.numero) refus.push('L’avoir doit citer la facture qu’il corrige.')
    else {
      // La facture corrigée se transmet par son numéro et sa date (BT-25, BT-26) : les mêmes règles que les siens.
      if (!numeroAdmis(d.origine.numero)) refus.push(`Le numéro de la facture corrigée (${d.origine.numero}) ne peut pas être transmis.`)
      if (!anneeAdmise(d.origine.date_emission)) refus.push(`La date de la facture corrigée n’est pas une date admise ${BORNES}.`)
    }
  }
  if (f.periode_debut && f.periode_fin) {
    if (!anneeAdmise(f.periode_debut) || !anneeAdmise(f.periode_fin)) refus.push(`La période de la prestation porte une date qui n’est pas admise ${BORNES}.`)
    else if (f.periode_fin < f.periode_debut) refus.push('La période de la prestation finit avant de commencer.')
  }
  if (f.date_prestation && !anneeAdmise(f.date_prestation)) refus.push(`La date de la livraison ou de la prestation n’est pas une date admise ${BORNES}.`)

  for (const r of refusDeLAcompte(d, triees)) refus.push(r)
  const dejaPayee = refusDeLaCaseDejaPayee(d)
  if (dejaPayee) refus.push(dejaPayee)
  return refus
}

// Les deux refus que la base oppose à la case « déjà payée » (`enregistrer_facture`, préparée n° 44), mot pour mot : une
// facture qui les porterait ne viendrait que d'une écriture que la base aurait refusée, et le générateur ne lui choisit pas de
// cadre. lib/factureDejaPayee.ts les redit à l'écran, avant le clic.
export const REFUS_DE_LA_CASE_DEJA_PAYEE = Object.freeze({
  avoir: 'Un avoir ne se dit pas déjà payé : la case « déjà payée » est celle d’une facture.',
  reprise: 'Une facture qui reprend un acompte part sous le cadre « après acompte » (B4, S4 ou M4) : elle ne se dit pas déjà payée, '
    + 'aucun cadre de facturation ne disant les deux (DGFiP, règle G1.02).',
})

function refusDeLaCaseDejaPayee(d: DonneesCii): string | null {
  if (d.facture.deja_payee !== true) return null
  if (d.facture.type === 'avoir') return REFUS_DE_LA_CASE_DEJA_PAYEE.avoir
  return d.acompte.reprises.length > 0 ? REFUS_DE_LA_CASE_DEJA_PAYEE.reprise : null
}

// Ce que la remise d'une ligne empêche de transmettre (RL4). La base la juge déjà à l'enregistrement (préparée n° 42 :
// `enregistrer_facture`, la garde `garder_remises_des_lignes`) ; le générateur ne transmet pas pour autant ce qu'il lirait
// d'une autre forme : une remise de ligne a son montant (BR-41), en deux décimales au plus (BR-DEC-24 : un nombre entier de
// centimes), et un motif (BR-42) — celui que la facture imprime, sans code (RL-Q2 (A)) —, qui ne s'écrit pas vide ; elle ne se
// porte que sur une ligne au brut positif, qu'elle ne dépasse pas (le net va de zéro au brut : BR-27, un prix net jamais
// négatif, et la remise attachée à SA ligne, docs/conceptions/68-remise-par-ligne.md, § 3).
function refusDeLaRemise(f: Pick<FactureCii, 'type'>, l: LigneCii): string[] {
  const remise = l.remise_centimes ?? null
  const motif = l.remise_motif ?? null
  if (remise === null) return motif === null ? [] : ['un motif de remise sans montant de remise.']
  if (!Number.isSafeInteger(remise) || remise < 1) return ['le montant de sa remise n’est pas un nombre entier de centimes, d’un centime au moins.']
  const refus: string[] = []
  if (videAlEcriture(motif)) refus.push('le motif de sa remise manque.')
  const brut = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, f.type === 'avoir', null).ht
  if (!(brut > 0)) refus.push('une remise ne se porte que sur une ligne d’un montant positif.')
  else if (remise > brut) refus.push(`sa remise (${montant(remise).replace('.', ',')} €) dépasse son montant hors taxes (${montant(brut).replace('.', ',')} €).`)
  return refus
}

// Ce que l'acompte d'un devis empêche de transmettre : une marque illisible, une reprise qui ne dit pas l'acompte qu'elle
// reprend (son BG-3 manquerait), un acompte cité qu'aucune ligne ne reprend, une reprise qui ne se déduit pas.
function refusDeLAcompte(d: DonneesCii, triees: LigneCii[]): string[] {
  const { facture: f, acompte: a } = d
  const refus: string[] = []
  if (a.acompte === null) {
    refus.push('La marque d’acompte de la facture n’est pas lue : on ne sait pas si c’est une facture d’acompte (code 386), et elle ne peut pas être transmise.')
  } else if (a.acompte && f.type === 'avoir') {
    refus.push('Un avoir n’est jamais une facture d’acompte : sa marque contredit son type.')
  }
  if (f.type === 'avoir' && a.origineAcompte === null) {
    refus.push('La marque d’acompte de la facture corrigée n’est pas lue : on ne sait pas si l’avoir crédite un acompte (code 503) ou une facture (381).')
  }
  if (a.dateVersement !== null) {
    if (a.acompte === false) refus.push('Une date de versement n’appartient qu’à une facture d’acompte.')
    else if (a.acompte && !anneeAdmise(a.dateVersement)) refus.push(`La date du versement de l’acompte n’est pas une date admise ${BORNES}.`)
    else if (a.acompte && a.dateVersement > d.aujourdHui) {
      refus.push(`Le versement de l’acompte est daté du ${dateLisible(a.dateVersement)}, qui n’est pas encore arrivé.`)
    }
  }
  if (a.reprises.length === 0 && a.acomptesRepris.length === 0) return refus
  if (a.acompte === true) return [...refus, 'Une facture d’acompte ne reprend pas d’acompte.']
  if (f.type === 'avoir') {
    return [...refus, 'L’avoir d’une facture finale qui défait ses reprises d’acomptes ne se transmet pas encore : son cadre de facturation n’est pas tranché.']
  }
  if (a.acompte === null) return refus
  const doc = montantsDuDocument(f, triees, null).lignes
  const parId = new Map(a.acomptesRepris.map((r) => [r.id, r]))
  const cites = new Set<string>()
  for (const r of a.reprises) {
    const i = triees.findIndex((l) => l.ordre === r.ordre)
    if (i < 0) {
      refus.push('Une reprise d’acompte désigne une ligne que la facture n’a pas.')
      continue
    }
    const n = i + 1
    if (r.factureId === null) {
      refus.push(`Ligne ${n} : on ne sait pas quelle facture d’acompte elle reprend.`)
      continue
    }
    cites.add(r.factureId)
    const repris = parId.get(r.factureId)
    if (!repris) refus.push(`Ligne ${n} : la facture d’acompte qu’elle reprend n’est pas lue — sa référence (BG-3) manquerait.`)
    else if (repris.acompte !== true) refus.push(`Ligne ${n} : la facture qu’elle reprend (${repris.numero ?? 'sans numéro'}) n’est pas une facture d’acompte.`)
    if (doc[i].quantite >= 0) refus.push(`Ligne ${n} : la reprise d’un acompte se déduit — sa quantité doit être négative.`)
  }
  for (const r of a.acomptesRepris) {
    if (!cites.has(r.id)) refus.push(`L’acompte ${r.numero ?? '(sans numéro)'} est cité sans qu’aucune ligne de la facture ne le reprenne.`)
    else if (!r.numero || !numeroAdmis(r.numero)) refus.push(`Le numéro de l’acompte repris (${r.numero ?? 'aucun'}) ne peut pas être transmis.`)
    else if (!anneeAdmise(r.date_emission)) refus.push(`La date de l’acompte repris ${r.numero} n’est pas une date admise ${BORNES}.`)
  }
  return refus
}

// ── Écriture ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Noeud {
  nom: string
  attributs?: Record<string, string>
  texte?: string
  enfants?: (Noeud | null)[]
}

// Les caractères que XML 1.0 n'admet pas sont retirés, les autres échappés.
const HORS_DE_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu
function echapper(t: string): string {
  return t
    .replace(HORS_DE_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const uneLigne = (t: string) => t.replace(/\s+/g, ' ').trim()
// Un texte que l'écriture viderait — des blancs et des caractères qu'`echapper` retire (un caractère de commande collé d'un
// PDF, une moitié de paire de substitution) — : son élément partirait vide (BR-25, BR-6, BR-7). Relecture FE2.
const videAlEcriture = (t: string | null | undefined) => uneLigne((t ?? '').replace(HORS_DE_XML, '')) === ''

function el(nom: string, contenu: string | (Noeud | null)[], attributs?: Record<string, string>): Noeud {
  return typeof contenu === 'string' ? { nom, attributs, texte: contenu } : { nom, attributs, enfants: contenu }
}

function serialiser(n: Noeud, profondeur: number): string {
  const retrait = '  '.repeat(profondeur)
  const attributs = Object.entries(n.attributs ?? {}).map(([k, v]) => ` ${k}="${echapper(v)}"`).join('')
  if (n.texte !== undefined) return `${retrait}<${n.nom}${attributs}>${echapper(n.texte)}</${n.nom}>`
  const enfants = (n.enfants ?? []).filter((e): e is Noeud => e !== null)
  if (enfants.length === 0) return `${retrait}<${n.nom}${attributs}/>`
  return [`${retrait}<${n.nom}${attributs}>`, ...enfants.map((e) => serialiser(e, profondeur + 1)), `${retrait}</${n.nom}>`].join('\n')
}

const date102 = (iso: string) => iso.slice(0, 10).replace(/-/g, '')

function dateCii(nom: string, iso: string, prefixe: 'udt' | 'qdt' = 'udt'): Noeud {
  return el(nom, [el(`${prefixe}:DateTimeString`, date102(iso), { format: '102' })])
}

function montant(c: number): string {
  const a = Math.abs(c)
  return `${c < 0 ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`
}

function adresseCii(nom: string, adresse: AdresseStructuree, pays: string): Noeud {
  const lignes = adresse.lignes.length > 3 ? [...adresse.lignes.slice(0, 2), adresse.lignes.slice(2).join(', ')] : adresse.lignes
  return el(nom, [
    adresse.codePostal ? el('ram:PostcodeCode', adresse.codePostal) : null,
    lignes[0] ? el('ram:LineOne', lignes[0]) : null,
    lignes[1] ? el('ram:LineTwo', lignes[1]) : null,
    lignes[2] ? el('ram:LineThree', lignes[2]) : null,
    adresse.ville ? el('ram:CityName', adresse.ville) : null,
    el('ram:CountryID', pays),
  ])
}

const CADRES: Record<NatureOperation, string> = { biens: 'B1', services: 'S1', mixte: 'M1' }
// La facture définitive après acompte (G1.02) ; ni la facture d'acompte (386) ni son avoir (503) n'y vont (G1.60).
const CADRES_APRES_ACOMPTE: Record<NatureOperation, string> = { biens: 'B4', services: 'S4', mixte: 'M4' }
// La facture déjà payée (G1.02 : « Dépôt d'une facture de bien […], de prestation de service […], double déjà payée ») : celle
// dont la case est cochée (MANQ2-Q1 (A)) ; jamais un avoir, ni la finale qui reprend un acompte (`refusDeLaCaseDejaPayee`).
const CADRES_DEJA_PAYEE: Record<NatureOperation, string> = { biens: 'B2', services: 'S2', mixte: 'M2' }

// Le cadre de facturation (BT-23, règle G1.02) : le dépôt d'une facture de biens, de services, ou des deux. La facture
// définitive après acompte prend B4, S4 ou M4 (`CADRES_APRES_ACOMPTE`), la facture déjà payée B2, S2 ou M2
// (`cadreDUneFactureDejaPayee`) ; les cadres de sous-traitance ou de cotraitance ne sont pas modélisés.
export function cadreDeFacturation(nature: NatureOperation): string {
  return CADRES[nature]
}

export function cadreDUneFactureDejaPayee(nature: NatureOperation): string {
  return CADRES_DEJA_PAYEE[nature]
}

// L'option pour la TVA sur les débits ne vise que les prestations de services : sur une facture de biens seuls, elle
// ne dit rien (règle G1.43).
function optionDebitsApplicable(f: Pick<FactureCii, 'option_debits' | 'nature_operation'>): boolean {
  return f.option_debits === true && (f.nature_operation === 'services' || f.nature_operation === 'mixte')
}

export type ResultatCii = { xml: string; refus: [] } | { xml: null; refus: string[] }

// La facture en CII, ou ce qui l'empêche de l'être.
export function factureCii(d: DonneesCii): ResultatCii {
  const refus = refusEmission(d)
  if (refus.length > 0) return { xml: null, refus }
  const { facture: f, vendeur: v } = d
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration).motif
  const motif = motifConnu ? { code: motifConnu.code, texte: motifConnu.texte } : null
  const m = montantsDuDocument(f, d.lignes, motif)
  const sirenVendeur = sirenDe(v.siret) as string
  const siretClient = f.tiers_siret?.replace(/\s/g, '') || null
  // L'option pour les débits se dit dans chaque ventilation de TVA (règle G1.43, et S1.13 des spécifications : la même
  // valeur partout), dès que le prestataire a opté — comme la mention imprimée (11° bis), qui ne regarde pas les lignes.
  const debits = optionDebitsApplicable(f)
  // L'adresse de livraison n'existe que sur une facture de biens ou mixte : la base le garantit
  // (factures_emises_livraison_de_biens), et ses quatre champs vont ensemble (factures_emises_livraison_complete).
  const livraison = f.livraison_adresse && f.livraison_code_postal && f.livraison_ville && f.livraison_pays
    ? { lignes: [uneLigne(f.livraison_adresse)], codePostal: f.livraison_code_postal, ville: f.livraison_ville, pays: f.livraison_pays }
    : null
  // L'acompte d'un devis : la facture d'acompte (386), son avoir (503), la finale qui en reprend (380, cadre 4). Sans
  // acompte (`SANS_ACOMPTE_CII`), rien de ce qui suit ne change le document d'hier.
  const a = d.acompte
  const estAcompte = f.type === 'facture' && a.acompte === true
  const finale = f.type === 'facture' && a.reprises.length > 0
  const codeType = f.type === 'avoir' ? (a.origineAcompte === true ? '503' : '381') : estAcompte ? '386' : '380'
  const nature = f.nature_operation as NatureOperation
  // La case « déjà payée » (MANQ2-Q1 (A)) : le cadre B2, S2 ou M2 (G1.02), et — MANQ2Q1-Q1 (B), réponse du cabinet du
  // 12/12/2026 — le montant déjà payé (BT-113, `TotalPrepaidAmount`) au TTC, le net à payer (BT-115) à zéro, comme EN 16931
  // les définit (BR-CO-16 : BT-115 = BT-112 − BT-113 + BT-114, sans arrondi BT-114 ici). Jamais sur un avoir ni sur la finale qui
  // reprend un acompte : `refusDeLaCaseDejaPayee` les a refusés avant. Fausse ou absente, le document d'hier, sans BT-113.
  const payeeALEmission = f.deja_payee === true
  const cadre = finale ? CADRES_APRES_ACOMPTE[nature] : payeeALEmission ? cadreDUneFactureDejaPayee(nature) : cadreDeFacturation(nature)
  // BT-9 : la date du versement d'un acompte, quand elle diffère de celle de la facture ; sinon l'échéance.
  const versement = estAcompte && a.dateVersement && a.dateVersement !== f.date_emission ? a.dateVersement : null
  const echeance = f.type === 'facture' ? versement ?? f.date_echeance : null
  // Les acomptes que la finale reprend, du plus ancien au plus récent : le premier en BG-3, tous dans BT-20.
  const repris = finale
    ? [...a.acomptesRepris].sort((x, y) => {
      const cx = `${x.date_emission} ${x.numero as string}`
      const cy = `${y.date_emission} ${y.numero as string}`
      return cx < cy ? -1 : cx > cy ? 1 : 0
    })
    : []
  const cites = repris.map((r) => `${r.numero as string} du ${dateLisible(r.date_emission)}`)
  const conditions = f.type === 'avoir' && d.origine?.numero
    ? `Avoir sur la facture ${a.origineAcompte === true ? 'd’acompte ' : ''}${d.origine.numero} du ${dateLisible(d.origine.date_emission)}.`
    : finale
      ? `Facture définitive après ${cites.length > 1 ? `les acomptes ${cites.join(', ')}` : `l’acompte ${cites[0]}`}, repris en déduction.`
      : null
  const reference = f.type === 'avoir' && d.origine?.numero
    ? { numero: d.origine.numero, date: d.origine.date_emission }
    : finale ? { numero: repris[0].numero as string, date: repris[0].date_emission } : null

  // CE QUE LA FACTURE A FIGÉ (étape A7c). Sur une facture d'avant (`mentions_figees` faux ou absent), rien de ce qui suit
  // n'ajoute un octet au document d'hier : chaque élément neuf se lit sous `figee`. Les sources : le modèle sémantique et
  // la syntaxe CII des artefacts EN 16931 v1.3.16 (BT-13, BT-20, BT-21, BT-22, BG-16, BT-81, BT-84 à BT-86, BT-130,
  // BT-155 ; règles BR-49, BR-50, BR-61, BR-CL-08, BR-CL-16, BR-CL-23) ; l'annexe 7 v1.9 des spécifications externes de
  // la DGFiP (v3.2 du 30/04/2026), règle G1.52 : le code du sujet d'une note (BT-21) est de la liste UNTDID 4451, « en
  // particulier AAB » pour la mention de l'escompte, TXD et BLU pour l'assujetti unique et l'écotaxe. Elle ne nomme aucun
  // code pour les pénalités de retard ni pour l'indemnité forfaitaire, et l'annexe 1 v1.2 (BT-21, BT-22) ni le dossier
  // général non plus : ces deux mentions restent dans les conditions de paiement (BT-20), où les range l'art. L441-9 du
  // code de commerce, sans qu'un code soit choisi à la place de la DGFiP.
  const figee = f.mentions_figees === true
  const conditionsDuPapier = figee ? conditionsFigees(f) : null
  const textesDesConditions = conditionsDuPapier
    ? [conditionsDuPapier.moyen, conditionsDuPapier.penalites, conditionsDuPapier.indemnite].filter((x): x is string => x !== null)
    : []
  const termes = [conditions, ...textesDesConditions].filter((x): x is string => x !== null)
  const descriptionDesTermes = termes.length > 0 ? termes.join(' ') : null
  // Les instructions de paiement (BG-16) : le RIB CONFIRMÉ que la facture a figé, sous le moyen préféré (BT-81) — sans
  // moyen figé, l'instrument « non défini », jamais un virement supposé. L'IBAN (BT-84), le titulaire (BT-85) et le BIC
  // (BT-86) sont ceux que le papier imprime.
  const iban = figee && f.iban_imprime ? f.iban_imprime : null
  const codeDuMoyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.code ?? MOYEN_NON_DEFINI : MOYEN_NON_DEFINI
  const triees = [...d.lignes].sort((x, y) => x.ordre - y.ordre)

  const lignes = m.lignes.map((l, i) => el('ram:IncludedSupplyChainTradeLineItem', [
    el('ram:AssociatedDocumentLineDocument', [el('ram:LineID', String(l.numero))]),
    el('ram:SpecifiedTradeProduct', [
      figee && triees[i].reference?.trim() ? el('ram:SellerAssignedID', uneLigne(triees[i].reference as string)) : null,
      el('ram:Name', uneLigne(l.libelle)),
    ]),
    el('ram:SpecifiedLineTradeAgreement', [
      el('ram:NetPriceProductTradePrice', [el('ram:ChargeAmount', decimal(l.prix, 6) as string)]),
    ]),
    el('ram:SpecifiedLineTradeDelivery', [el('ram:BilledQuantity', decimal(l.quantite, 4) as string, {
      unitCode: figee && triees[i].unite ? triees[i].unite as string : UNITE_GENERIQUE,
    })]),
    el('ram:SpecifiedLineTradeSettlement', [
      el('ram:ApplicableTradeTax', [
        el('ram:TypeCode', 'VAT'),
        el('ram:CategoryCode', l.categorie),
        el('ram:RateApplicablePercent', decimal(l.taux, 2) as string),
      ]),
      // La remise de la ligne (BG-27), à sa place dans le schéma CII D16B (LineTradeSettlementType : après la taxe et la
      // période, avant le total de la ligne) : un indicateur « faux » (une remise, non des frais, BG-28), son montant
      // (BT-136, `ActualAmount`) et son motif en texte (BT-139, `Reason`) ; ni base ni pourcentage (BT-137, BT-138 : RL-Q1
      // (A), le montant seul gardé), ni code (BT-140 : RL-Q2 (A)). Absente, rien n'est écrit : le fichier d'hier.
      l.remise
        ? el('ram:SpecifiedTradeAllowanceCharge', [
          el('ram:ChargeIndicator', [el('udt:Indicator', 'false')]),
          el('ram:ActualAmount', montant(l.remise.centimes)),
          el('ram:Reason', uneLigne(l.remise.motif)),
        ])
        : null,
      el('ram:SpecifiedTradeSettlementLineMonetarySummation', [el('ram:LineTotalAmount', montant(l.htCentimes))]),
    ]),
  ]))

  const document = el('rsm:CrossIndustryInvoice', [
    el('rsm:ExchangedDocumentContext', [
      el('ram:BusinessProcessSpecifiedDocumentContextParameter', [el('ram:ID', cadre)]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [el('ram:ID', PROFIL_EN16931)]),
    ]),
    el('rsm:ExchangedDocument', [
      el('ram:ID', f.numero as string),
      el('ram:TypeCode', codeType),
      dateCii('ram:IssueDateTime', f.date_emission),
      // Seules les mentions légales partent avec la facture (BT-22). Les notes n'y figurent pas, ni le motif d'un avoir
      // rangé avec elles : l'écran le dit en les saisissant, l'aperçu ne les imprime pas, l'acheteur n'en reçoit rien.
      // Elles ne sont pas internes pour autant : le client qui porte la case « Ventes » les lit (`ventes_du_client`).
      f.mentions_legales?.trim() ? el('ram:IncludedNote', [el('ram:Content', f.mentions_legales.trim())]) : null,
      // L'escompte figé, en note de sujet AAB (G1.52) : la mention que le papier imprime parmi les conditions de paiement.
      conditionsDuPapier?.escompte
        ? el('ram:IncludedNote', [el('ram:Content', conditionsDuPapier.escompte), el('ram:SubjectCode', 'AAB')])
        : null,
    ]),
    el('rsm:SupplyChainTradeTransaction', [
      ...lignes,
      el('ram:ApplicableHeaderTradeAgreement', [
        f.type_client === 'organisme_public' && f.code_service ? el('ram:BuyerReference', uneLigne(f.code_service)) : null,
        el('ram:SellerTradeParty', [
          el('ram:Name', uneLigne(v.nom as string)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', sirenVendeur, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(v.adresse), 'FR'),
          el('ram:URIUniversalCommunication', [el('ram:URIID', sirenVendeur, { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE })]),
          el('ram:SpecifiedTaxRegistration', [el('ram:ID', v.numeroTva as string, { schemeID: 'VA' })]),
        ]),
        el('ram:BuyerTradeParty', [
          siretClient ? el('ram:GlobalID', siretClient, { schemeID: SCHEMA_SIRET }) : null,
          el('ram:Name', uneLigne(f.tiers_nom)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', f.tiers_siren as string, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(f.tiers_adresse), 'FR'),
          el('ram:URIUniversalCommunication', [
            el('ram:URIID', f.tiers_adresse_electronique ?? (f.tiers_siren as string), { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE }),
          ]),
        ]),
        // Le numéro d'engagement d'un organisme public ; depuis A7a, le bon de commande de tout acheteur (BT-13), qu'une
        // facture figée transmet comme elle l'imprime.
        (figee || f.type_client === 'organisme_public') && f.numero_engagement
          ? el('ram:BuyerOrderReferencedDocument', [el('ram:IssuerAssignedID', uneLigne(f.numero_engagement))])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeDelivery', [
        livraison
          ? el('ram:ShipToTradeParty', [adresseCii('ram:PostalTradeAddress', livraison, livraison.pays)])
          : null,
        f.date_prestation
          ? el('ram:ActualDeliverySupplyChainEvent', [dateCii('ram:OccurrenceDateTime', f.date_prestation)])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeSettlement', [
        el('ram:InvoiceCurrencyCode', 'EUR'),
        iban
          ? el('ram:SpecifiedTradeSettlementPaymentMeans', [
            el('ram:TypeCode', codeDuMoyen),
            el('ram:PayeePartyCreditorFinancialAccount', [
              el('ram:IBANID', iban),
              f.titulaire_imprime?.trim() ? el('ram:AccountName', uneLigne(f.titulaire_imprime)) : null,
            ]),
            f.bic_imprime?.trim() ? el('ram:PayeeSpecifiedCreditorFinancialInstitution', [el('ram:BICID', f.bic_imprime.trim())]) : null,
          ])
          : null,
        ...m.groupes.map((g) => el('ram:ApplicableTradeTax', [
          el('ram:CalculatedAmount', montant(g.tvaCentimes)),
          el('ram:TypeCode', 'VAT'),
          g.motif ? el('ram:ExemptionReason', g.motif) : null,
          el('ram:BasisAmount', montant(g.baseCentimes)),
          el('ram:CategoryCode', g.categorie),
          g.codeMotif ? el('ram:ExemptionReasonCode', g.codeMotif) : null,
          debits ? el('ram:DueDateTypeCode', '5') : null,
          el('ram:RateApplicablePercent', decimal(g.taux, 2) as string),
        ])),
        f.periode_debut && f.periode_fin
          ? el('ram:BillingSpecifiedPeriod', [dateCii('ram:StartDateTime', f.periode_debut), dateCii('ram:EndDateTime', f.periode_fin)])
          : null,
        el('ram:SpecifiedTradePaymentTerms', [
          descriptionDesTermes ? el('ram:Description', descriptionDesTermes) : null,
          echeance ? dateCii('ram:DueDateDateTime', echeance) : null,
        ]),
        el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
          el('ram:LineTotalAmount', montant(m.htCentimes)),
          el('ram:TaxBasisTotalAmount', montant(m.htCentimes)),
          el('ram:TaxTotalAmount', montant(m.tvaCentimes), { currencyID: 'EUR' }),
          el('ram:GrandTotalAmount', montant(m.ttcCentimes)),
          // BT-113 entre le total TTC et le net à payer, l'ordre du schéma CII D16B (TradeSettlementHeaderMonetarySummationType).
          payeeALEmission ? el('ram:TotalPrepaidAmount', montant(m.ttcCentimes)) : null,
          el('ram:DuePayableAmount', montant(payeeALEmission ? 0 : m.ttcCentimes)),
        ]),
        reference
          ? el('ram:InvoiceReferencedDocument', [
            el('ram:IssuerAssignedID', reference.numero),
            dateCii('ram:FormattedIssueDateTime', reference.date, 'qdt'),
          ])
          : null,
      ]),
    ]),
  ], { 'xmlns:rsm': NS.rsm, 'xmlns:qdt': NS.qdt, 'xmlns:ram': NS.ram, 'xmlns:udt': NS.udt })

  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialiser(document, 0)}\n`, refus: [] }
}
// La facture telle que la base la garde, avec l'émetteur qu'elle a figé à sa validation.
export interface FactureEnBase extends FactureCii {
  emetteur_nom: string | null
  emetteur_siret: string | null
  emetteur_adresse: string | null
}

// Ce que le générateur reçoit, assemblé depuis la base — le même assemblage pour l'écran qui dit les refus avant le clic
// et pour les fonctions qui transmettent. Le vendeur est l'émetteur que la facture a figé. Une facture qui a figé ses
// mentions (A7a) transmet le statut de TVA, l'article d'exonération, la case du numéro et le numéro de TVA qu'elle a
// figés (`numero_tva_imprime`, que la base a calculé à la validation comme `numeroTvaImprime`) — jamais une valeur du
// dossier, qui a pu changer depuis. Une facture d'avant prend le statut du dossier aujourd'hui, et son numéro de TVA se
// calcule sur le SIREN figé ; un dossier en franchise ou exonéré n'a de numéro que si le cabinet l'a dit
// (`numero_tva_attribue`, décision du 08/10/2026) : sans cela, aucun n'est inventé, et `refusEmission` le réclame.
export interface DossierCii {
  statut_tva: StatutTva | null
  article_exoneration: ArticleExoneration | null
  numero_tva_attribue: boolean
}

export function donneesDeLaFacture(
  facture: FactureEnBase,
  lignes: LigneCii[],
  dossier: DossierCii,
  origine: OrigineCii | null,
  acompte: AcompteCii,
  aujourdHui: string,
): DonneesCii {
  const siren = sirenDe(facture.emetteur_siret)
  const sansNumero = (dossier.statut_tva === 'franchise' || dossier.statut_tva === 'exonere') && !dossier.numero_tva_attribue
  const tva = facture.mentions_figees === true
    ? {
      numeroTva: facture.numero_tva_imprime ?? null,
      numeroTvaAttribue: facture.numero_tva_attribue === true,
      statutTva: facture.statut_tva ?? null,
      articleExoneration: facture.article_exoneration ?? null,
    }
    : {
      numeroTva: !sansNumero && sirenValide(siren) ? numeroTvaFrancais(siren) : null,
      numeroTvaAttribue: dossier.numero_tva_attribue,
      statutTva: dossier.statut_tva,
      articleExoneration: dossier.article_exoneration,
    }
  return {
    facture,
    lignes,
    vendeur: {
      // Le nom que la facture imprime (FACT-Q5 (A), réponse du cabinet du 27/11/2026) : la dénomination figée d'une facture
      // figée, sinon `emetteur_nom` — une facture d'avant s'écrit à l'octet près comme hier.
      nom: nomDeLEmetteur(facture),
      siret: facture.emetteur_siret,
      adresse: facture.emetteur_adresse,
      ...tva,
    },
    origine,
    acompte,
    aujourdHui,
  }
}
// ── FIN COPIE factureCii ─────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE cdarRecu ─────────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans plateforme-agreee, après le bloc factureCii, dont il emprunte `sirenDe`, et
// rien d'autre. Ses noms portent la marque « Recu » : la fonction a ses `el`, `NS`, `echapper`, et recevra à l'étape d6
// le bloc cdarEncaissee. cdarRecuCopie.test.ts compare la copie à ce bloc, la compile et l'exécute seule.

// Les statuts d'une FACTURE (dossier général, § 3.6.4, tableau 8) : 200, 210, 212 et 213 obligatoires, les autres
// facultatifs. Un autre code, pour une facture, n'est pas lu : aucune source publique ne le définit.
export const CODES_STATUT_RECU = [
  '200', '201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211', '212', '213',
] as const
export type CodeStatutRecu = (typeof CODES_STATUT_RECU)[number]

// Sur quoi porte un message : une facture, un statut (le « CDV de CDV », dont le 601), un flux, ou autre chose (données
// réglementaires, e-reporting, annuaire).
export type ObjetStatutRecu = 'facture' | 'statut' | 'flux' | 'autre'

// MDT-97, le code type de référence (G7.14), et l'objet qu'il désigne.
const REFERENCES_STATUT_RECU: Record<string, ObjetStatutRecu> = {
  'urn.cpro.gouv.fr:1p0:CDV:einvoicingF2': 'facture',
  'urn.cpro.gouv.fr:1p0:CDV:messageCDV': 'statut',
  'urn.cpro.gouv.fr:1p0:CDV:flux': 'flux',
  'urn.cpro.gouv.fr:1p0:CDV:einvoicingF1': 'autre',
  'urn.cpro.gouv.fr:1p0:CDV:ereportingF10': 'autre',
  'urn.cpro.gouv.fr:1p0:CDV:annuaire': 'autre',
}

// MDT-91, le code type de l'objet (G7.15) : 303 un flux, 304 une transmission ou des données réglementaires, 305 un
// statut, 306 l'annuaire ; pour une facture, le type de la facture (G1.01).
export const TYPES_FACTURE_STATUT_RECU = [
  '380', '389', '393', '501', '386', '500', '384', '471', '472', '473', '261', '381', '396', '502', '503',
] as const
const TYPES_OBJET_STATUT_RECU: Record<string, ObjetStatutRecu> = { 303: 'flux', 304: 'autre', 305: 'statut', 306: 'autre' }

// Les quatre types que l'application émet (factureCii.ts, G1.01) : une facture commerciale (380), une facture d'acompte
// (386), un avoir (381), l'avoir d'une facture d'acompte (503). Le type se lit sur la facture : sa marque d'acompte, ou
// celle de la facture que l'avoir corrige (relecture FE2, 02/12/2026 : le rattachement ne connaissait que 380 et 381, et
// tout statut d'une facture d'acompte se disait incohérent — l'écho de son propre « Encaissée » compris).
function typeEmisStatutRecu(f: Pick<FacturePourStatutRecu, 'type' | 'acompte' | 'origine_acompte'>): string | null {
  const marque = f.type === 'avoir' ? f.origine_acompte : f.acompte
  if (marque !== true && marque !== false) return null
  return f.type === 'avoir' ? (marque ? '503' : '381') : marque ? '386' : '380'
}
const NOMS_DES_TYPES_EMIS_RECU: Readonly<Record<string, string>> = {
  380: 'une facture (380)', 386: 'une facture d’acompte (386)', 381: 'un avoir (381)', 503: 'l’avoir d’une facture d’acompte (503)',
}

// Les espaces de noms du message (annexe 2 ; schéma CDAR D22B).
const NS_RSM_RECU = 'urn:un:unece:uncefact:data:standard:CrossDomainAcknowledgementAndResponse:100'
const NS_RAM_RECU = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100'
const NS_UDT_RECU = 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100'
const NS_QDT_RECU = 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100'
const NS_XML_RECU = 'http://www.w3.org/XML/1998/namespace'

// Ce que l'analyseur accepte au plus : un statut tient en quelques kilo-octets.
const MAX_CARACTERES_RECU = 1_000_000
const MAX_PROFONDEUR_RECU = 64
const MAX_ELEMENTS_RECU = 20_000
// Les longueurs que la base garde (migration cycle_de_vie_des_factures_emises).
export const LONGUEUR_MAX_TEXTE_RECU = 2000
const LONGUEUR_MAX_IDENTIFIANT_RECU = 200

// ── L'analyseur ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ElementRecu {
  /** L'espace de noms résolu ; vide quand l'élément n'en a pas. */
  ns: string
  nom: string
  attributs: { ns: string; nom: string; valeur: string }[]
  enfants: ElementRecu[]
  /** Les données textuelles DIRECTES de l'élément, sections CDATA comprises, entités décodées. */
  texte: string
}

export type AnalyseXmlRecu = { racine: ElementRecu } | { refus: string }

const NOM_XML_RECU = /[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?/y
const BLANCS_RECU = /[ \t\n]*/y
// Un caractère que XML 1.0 n'admet pas (§ 2.2), une fois les fins de ligne ramenées à « \n » (§ 2.11).
const INTERDIT_RECU = /[^\t\n -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u
const DECLARATION_RECU =
  /^<\?xml[ \t\n]+version[ \t\n]*=[ \t\n]*(["'])1\.[0-9]+\1(?:[ \t\n]+encoding[ \t\n]*=[ \t\n]*(["'])([A-Za-z][A-Za-z0-9._-]*)\2)?(?:[ \t\n]+standalone[ \t\n]*=[ \t\n]*(["'])(?:yes|no)\4)?[ \t\n]*\?>/

function caractereAdmisRecu(code: number): boolean {
  return code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff)
    || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)
}

const ENTITES_RECU: Record<string, string> = { lt: '<', gt: '>', amp: '&', apos: "'", quot: '"' }

/** Les références d'entités d'un texte décodées : les cinq prédéfinies et les références numériques, rien d'autre. */
function decoderEntitesRecu(texte: string): string | null {
  if (!texte.includes('&')) return texte
  let sortie = ''
  let i = 0
  for (;;) {
    const amp = texte.indexOf('&', i)
    if (amp < 0) return sortie + texte.slice(i)
    sortie += texte.slice(i, amp)
    const fin = texte.indexOf(';', amp + 1)
    if (fin < 0) return null
    const nom = texte.slice(amp + 1, fin)
    if (Object.hasOwn(ENTITES_RECU, nom)) sortie += ENTITES_RECU[nom]
    else {
      const m = /^#(?:x([0-9A-Fa-f]{1,6})|([0-9]{1,7}))$/.exec(nom)
      if (!m) return null
      const code = m[1] !== undefined ? parseInt(m[1], 16) : parseInt(m[2], 10)
      if (!caractereAdmisRecu(code)) return null
      sortie += String.fromCodePoint(code)
    }
    i = fin + 1
  }
}

// Une portée d'espaces de noms : les préfixes qu'un élément DÉCLARE, et la portée de son parent. Un préfixe se cherche en
// remontant la chaîne — au plus un maillon par niveau, la profondeur étant bornée — au lieu de recopier la portée entière à
// chaque élément qui déclare : une racine aux quarante mille préfixes, recopiée par dix-neuf mille enfants, coûtait deux
// minutes à l'analyse d'un million de caractères (relecture de sécurité de B4r, 12/11/2026).
interface PorteeRecu {
  prefixes: Map<string, string>
  parent: PorteeRecu | null
}

function prefixeRecu(portee: PorteeRecu, prefixe: string): string | undefined {
  for (let p: PorteeRecu | null = portee; p !== null; p = p.parent) {
    const ns = p.prefixes.get(prefixe)
    if (ns !== undefined) return ns
  }
  return undefined
}

/**
 * Un document XML analysé, ou la raison de son refus. Strict : déclaration en tête et en UTF-8 seulement, aucune DTD ni
 * déclaration (`<!…`), une seule racine, des balises appariées, des attributs uniques, des entités prédéfinies ou
 * numériques, des préfixes déclarés. La profondeur, le nombre d'éléments et la longueur sont bornés.
 */
export function analyserXmlRecu(source: string): AnalyseXmlRecu {
  if (source.length > MAX_CARACTERES_RECU) return { refus: 'le message dépasse la taille d’un statut' }
  let s = source.replace(/\r\n?/g, '\n')
  if (s.startsWith('\uFEFF')) s = s.slice(1)
  if (INTERDIT_RECU.test(s)) return { refus: 'le message porte un caractère que XML n’admet pas' }
  let i = 0
  if (s.startsWith('<?xml') && /[ \t\n?]/.test(s[5] ?? '')) {
    const m = DECLARATION_RECU.exec(s)
    if (!m) return { refus: 'la déclaration XML est illisible' }
    if (m[3] !== undefined && m[3].toLowerCase() !== 'utf-8') return { refus: `le message est encodé en ${m[3]}, et seul l’UTF-8 se lit` }
    i = m[0].length
  }
  const pile: { el: ElementRecu; qualifie: string; portee: PorteeRecu }[] = []
  let racine: ElementRecu | null = null
  let elements = 0
  const lireNom = (position: number): string | null => {
    NOM_XML_RECU.lastIndex = position
    return NOM_XML_RECU.exec(s)?.[0] ?? null
  }
  const sauterBlancs = (position: number): number => {
    BLANCS_RECU.lastIndex = position
    BLANCS_RECU.exec(s)
    return BLANCS_RECU.lastIndex
  }
  while (i < s.length) {
    if (s.startsWith('<!--', i)) {
      const fin = s.indexOf('-->', i + 4)
      if (fin < 0 || s.slice(i + 4, fin).includes('--') || s[fin - 1] === '-') return { refus: 'un commentaire est mal formé' }
      i = fin + 3
      continue
    }
    if (s.startsWith('<![CDATA[', i)) {
      const fin = s.indexOf(']]>', i + 9)
      if (fin < 0 || pile.length === 0) return { refus: 'une section CDATA est mal placée' }
      pile[pile.length - 1].el.texte += s.slice(i + 9, fin)
      i = fin + 3
      continue
    }
    if (s.startsWith('<!', i)) return { refus: 'le message déclare une DTD ou une entité, qu’aucun statut n’emploie' }
    if (s.startsWith('<?', i)) {
      const fin = s.indexOf('?>', i + 2)
      const cible = lireNom(i + 2)
      if (fin < 0 || cible === null || cible.toLowerCase() === 'xml') return { refus: 'une instruction de traitement est mal formée' }
      i = fin + 2
      continue
    }
    if (s.startsWith('</', i)) {
      const nom = lireNom(i + 2)
      const apres = nom === null ? -1 : sauterBlancs(i + 2 + nom.length)
      if (nom === null || s[apres] !== '>' || pile.length === 0 || pile[pile.length - 1].qualifie !== nom) {
        return { refus: 'une balise fermante ne ferme pas la balise ouverte' }
      }
      pile.pop()
      i = apres + 1
      continue
    }
    if (s[i] === '<') {
      if (racine !== null && pile.length === 0) return { refus: 'le message a plusieurs racines' }
      if (pile.length >= MAX_PROFONDEUR_RECU || ++elements > MAX_ELEMENTS_RECU) return { refus: 'le message est trop profond ou trop long' }
      const qualifie = lireNom(i + 1)
      if (qualifie === null) return { refus: 'un nom de balise est illisible' }
      let p = i + 1 + qualifie.length
      const bruts: { qualifie: string; valeur: string }[] = []
      // Les noms déjà lus de la balise, dans un ensemble : chercher chacun dans la liste coûtait le carré du nombre
      // d'attributs (dix mille, une seconde et demie ; quatre-vingt-dix mille, une minute).
      const nomsLus = new Set<string>()
      let fermee = false
      for (;;) {
        const apres = sauterBlancs(p)
        if (s.startsWith('/>', apres)) { fermee = true; p = apres + 2; break }
        if (s[apres] === '>') { p = apres + 1; break }
        if (apres === p) return { refus: 'les attributs d’une balise sont mal séparés' }
        const nom = lireNom(apres)
        if (nom === null) return { refus: 'un attribut est illisible' }
        const egal = sauterBlancs(apres + nom.length)
        if (s[egal] !== '=') return { refus: 'un attribut n’a pas de valeur' }
        const ouverture = sauterBlancs(egal + 1)
        const guillemet = s[ouverture]
        if (guillemet !== '"' && guillemet !== "'") return { refus: 'une valeur d’attribut n’est pas entre guillemets' }
        const fin = s.indexOf(guillemet, ouverture + 1)
        if (fin < 0) return { refus: 'une valeur d’attribut n’est pas refermée' }
        const brute = s.slice(ouverture + 1, fin)
        const valeur = brute.includes('<') ? null : decoderEntitesRecu(brute)
        if (valeur === null) return { refus: 'une valeur d’attribut est mal formée' }
        if (nomsLus.has(nom)) return { refus: 'un attribut est répété' }
        nomsLus.add(nom)
        // La normalisation d'une valeur d'attribut (§ 3.3.3) : chaque blanc devient une espace.
        bruts.push({ qualifie: nom, valeur: valeur.replace(/[\t\n]/g, ' ') })
        p = fin + 1
      }
      const parent: PorteeRecu = pile.length > 0
        ? pile[pile.length - 1].portee
        : { prefixes: new Map([['xml', NS_XML_RECU]]), parent: null }
      let portee = parent
      for (const a of bruts) {
        if (a.qualifie !== 'xmlns' && !a.qualifie.startsWith('xmlns:')) continue
        if (portee === parent) portee = { prefixes: new Map(), parent }
        const prefixe = a.qualifie === 'xmlns' ? '' : a.qualifie.slice(6)
        // Namespaces in XML 1.0, § 3 : « xmlns » ne se déclare pas, « xml » n'a qu'un espace et nul autre ne le prend,
        // un préfixe ne se « dé-déclare » pas ; l'espace par défaut, lui, peut revenir à aucun.
        if (prefixe === 'xmlns' || (prefixe !== '' && a.valeur === '') || (prefixe === 'xml') !== (a.valeur === NS_XML_RECU)) {
          return { refus: 'un espace de noms est mal déclaré' }
        }
        portee.prefixes.set(prefixe, a.valeur)
      }
      const resoudre = (nomQualifie: string, defaut: boolean): { ns: string; nom: string } | null => {
        const deux = nomQualifie.indexOf(':')
        if (deux < 0) return { ns: defaut ? (prefixeRecu(portee, '') ?? '') : '', nom: nomQualifie }
        const ns = prefixeRecu(portee, nomQualifie.slice(0, deux))
        return ns === undefined || ns === '' ? null : { ns, nom: nomQualifie.slice(deux + 1) }
      }
      const nomResolu = resoudre(qualifie, true)
      if (nomResolu === null || qualifie.startsWith('xmlns:') || qualifie.startsWith('xml:')) return { refus: 'une balise emploie un préfixe non déclaré' }
      const attributs: ElementRecu['attributs'] = []
      // Les noms résolus, de même : un nom local n'a pas d'espace, la première sépare le nom de son espace de noms.
      const nomsResolus = new Set<string>()
      for (const a of bruts) {
        if (a.qualifie === 'xmlns' || a.qualifie.startsWith('xmlns:')) continue
        const r = resoudre(a.qualifie, false)
        if (r === null) return { refus: 'un attribut emploie un préfixe non déclaré' }
        if (nomsResolus.has(`${r.nom} ${r.ns}`)) return { refus: 'un attribut est répété' }
        nomsResolus.add(`${r.nom} ${r.ns}`)
        attributs.push({ ...r, valeur: a.valeur })
      }
      const el: ElementRecu = { ...nomResolu, attributs, enfants: [], texte: '' }
      if (pile.length > 0) pile[pile.length - 1].el.enfants.push(el)
      else racine = el
      if (!fermee) pile.push({ el, qualifie, portee })
      i = p
      continue
    }
    const suivant = s.indexOf('<', i)
    const fin = suivant < 0 ? s.length : suivant
    const texte = s.slice(i, fin)
    if (pile.length === 0) {
      if (!/^[ \t\n]*$/.test(texte)) return { refus: 'du texte se trouve hors de la racine' }
    } else {
      const decode = texte.includes(']]>') ? null : decoderEntitesRecu(texte)
      if (decode === null) return { refus: 'un texte porte une entité inconnue ou mal formée' }
      pile[pile.length - 1].el.texte += decode
    }
    i = fin
  }
  if (racine === null || pile.length > 0) return { refus: 'le message est incomplet' }
  return { racine }
}

// ── La lecture du message ────────────────────────────────────────────────────────────────────────────────────────────

/** Un montant d'une caractéristique (MDG-43), tel qu'écrit : jamais converti. */
export interface MontantRecu {
  /** MDT-207 : MEN encaissé, MPA payé, RAP reste à payer… (G7.12). */
  code: string | null
  /** MDT-215, la forme de G7.07 : le point décimal, 19 chiffres et 6 décimales au plus. */
  montant: string
  /** MDT-216. */
  devise: string | null
  /** MDT-224. */
  taux: string | null
  /** MDT-219, AAAA-MM-JJ. */
  date: string | null
}

export interface StatutRecuLu {
  objet: ObjetStatutRecu
  /** MDT-105. */
  code: string
  /** MDT-87 : le numéro de la facture, l'identifiant du message rejeté ou du flux (G7.23). */
  reference: string
  /** MDT-91. */
  typeObjet: string | null
  /** MDT-129 de schéma 0002 : le SIREN du vendeur (G7.17). */
  siren: string | null
  /** MDT-100, AAAA-MM-JJ : la date d'émission de la facture (G7.31). */
  dateObjet: string | null
  /** MDT-4. */
  messageId: string | null
  /** MDT-78, l'horodatage du statut, TEL QU'ÉCRIT (AAAAMMJJHHMMSS) : son fuseau n'est pas dit. */
  emisLe: string | null
  /** MDT-40 : qui a créé le message (BY l'acheteur, SE le vendeur, WK une plateforme, DFH l'administration…). */
  createurRole: string | null
  /** MDT-110, AAAA-MM-JJ. */
  dateStatut: string | null
  /** MDT-113 et MDT-114, « code : libellé ; … ». */
  motifs: string | null
  /** MDT-125, MDT-126 et MDT-127. */
  commentaire: string | null
  montants: MontantRecu[]
  /** Les données informatives écartées, et pourquoi. */
  avertissements: string[]
}

export type LectureStatutRecu = { lu: StatutRecuLu } | { refus: 'illisible' | 'ambigu'; raison: string }

const jetonRecu = (texte: string) => texte.replace(/[ \t\n]+/g, ' ').trim()
// Les caractères de commande (Unicode Cc : de U+0000 à U+001F et de U+007F à U+009F), invisibles à l'écran.
const uneLigneRecu = (texte: string) => texte.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
const caracteresRecu = (texte: string) => [...texte].length

function enfantsRecu(el: ElementRecu, ns: string, nom: string): ElementRecu[] {
  return el.enfants.filter((e) => e.ns === ns && e.nom === nom)
}

/** Le texte d'un élément à contenu simple ; null quand il porte des éléments. */
function texteSimpleRecu(el: ElementRecu): string | null {
  return el.enfants.length > 0 ? null : el.texte
}

function attributRecu(el: ElementRecu, nom: string): string | null {
  return el.attributs.find((a) => a.ns === '' && a.nom === nom)?.valeur ?? null
}

/** Une date civile AAAAMMJJ qui existe, rendue AAAA-MM-JJ. */
function dateCivileRecu(chiffres: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(chiffres)
  if (!m) return null
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const bissextile = (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0
  const jours = [31, bissextile ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return jour >= 1 && jour <= (jours[mois - 1] ?? 0) ? `${m[1]}-${m[2]}-${m[3]}` : null
}

/**
 * La date d'un élément date-heure (`…/DateTimeString`, espace de noms udt ou qdt) selon son format : 204
 * (AAAAMMJJHHMMSS, G7.06) ou 102 (AAAAMMJJ). `absente` quand il n'y en a pas ; `faute` quand elle est mal formée.
 */
function dateDeRecu(conteneur: ElementRecu | undefined, espaces: readonly string[]): { date: string | null; horodatage: string | null } | 'absente' | 'faute' {
  if (conteneur === undefined) return 'absente'
  const chaines = conteneur.enfants.filter((e) => espaces.includes(e.ns) && e.nom === 'DateTimeString')
  if (chaines.length !== 1 || conteneur.enfants.length !== 1) return 'faute'
  const texte = texteSimpleRecu(chaines[0])
  const format = attributRecu(chaines[0], 'format')
  if (texte === null || format === null) return 'faute'
  const valeur = jetonRecu(texte)
  const formatJeton = jetonRecu(format)
  if (formatJeton === '102') {
    const date = dateCivileRecu(valeur)
    return date === null ? 'faute' : { date, horodatage: null }
  }
  if (formatJeton === '204') {
    const m = /^(\d{8})(\d{2})(\d{2})(\d{2})$/.exec(valeur)
    const date = m ? dateCivileRecu(m[1]) : null
    if (!m || date === null || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4]) > 59) return 'faute'
    return { date, horodatage: valeur }
  }
  return 'faute'
}

/** Un texte informatif, sur une ligne, borné aux 2 000 caractères que la base garde. */
function borneRecu(morceaux: string[], separateur: string, quoi: string, avertissements: string[]): string | null {
  const texte = morceaux.filter((m) => m !== '').join(separateur)
  if (texte === '') return null
  if (caracteresRecu(texte) <= LONGUEUR_MAX_TEXTE_RECU) return texte
  avertissements.push(`${quoi} dépasse ${LONGUEUR_MAX_TEXTE_RECU} caractères : il est coupé.`)
  return `${[...texte].slice(0, LONGUEUR_MAX_TEXTE_RECU - 1).join('')}…`
}

const MONTANT_G707_RECU = /^-?(\d+)(?:\.(\d{1,6}))?$/

/**
 * Ce que porte un message de cycle de vie reçu, ou pourquoi il ne se lit pas. Un seul document de réponse (MDB-03),
 * une seule référence (MDG-32), un seul code (MDT-105), un seul numéro (MDT-87), un seul SIREN de schéma 0002 (G7.17) :
 * le message porte sur UN objet (P1.14), et plusieurs valeurs le rendent ambigu.
 */
export function lireStatutRecu(xml: string): LectureStatutRecu {
  const analyse = analyserXmlRecu(xml)
  if ('refus' in analyse) return { refus: 'illisible', raison: `Le message n’est pas un XML lisible : ${analyse.refus}.` }
  const racine = analyse.racine
  if (racine.ns !== NS_RSM_RECU || racine.nom !== 'CrossDomainAcknowledgementAndResponse') {
    return { refus: 'illisible', raison: 'Le message n’est pas un cycle de vie CDAR (CrossDomainAcknowledgementAndResponse).' }
  }
  const illisible = (raison: string): LectureStatutRecu => ({ refus: 'illisible', raison })
  const ambigu = (raison: string): LectureStatutRecu => ({ refus: 'ambigu', raison })
  const avertissements: string[] = []

  const reponses = enfantsRecu(racine, NS_RSM_RECU, 'AcknowledgementDocument')
  if (reponses.length === 0) return illisible('Le message n’a pas de document de réponse (MDB-03).')
  if (reponses.length > 1) return ambigu('Le message porte plusieurs documents de réponse : il devrait porter sur un seul objet (P1.14).')
  const reponse = reponses[0]
  const indicateurs = enfantsRecu(reponse, NS_RAM_RECU, 'MultipleReferencesIndicator')
  if (indicateurs.length > 1) return ambigu('Le message répète l’indicateur de références multiples (MDT-74).')
  if (indicateurs.length === 1) {
    const valeurs = enfantsRecu(indicateurs[0], NS_UDT_RECU, 'Indicator').map(texteSimpleRecu)
    const valeur = valeurs.length === 1 && valeurs[0] !== null ? jetonRecu(valeurs[0]) : null
    if (valeur === 'true' || valeur === '1') return ambigu('Le message se dit relatif à plusieurs objets (MDT-74) : P1.14 n’en admet qu’un.')
    if (valeur !== 'false' && valeur !== '0') return illisible('L’indicateur de références multiples (MDT-74) est illisible.')
  }
  const references = enfantsRecu(reponse, NS_RAM_RECU, 'ReferenceReferencedDocument')
  if (references.length === 0) return illisible('Le message ne désigne aucun objet (MDG-32).')
  if (references.length > 1) return ambigu('Le message désigne plusieurs objets (MDG-32).')
  const ref = references[0]

  // Les données décisives.
  const unique = (ns: string, nom: string, mdt: string): { valeur: string | null } | LectureStatutRecu => {
    const trouves = enfantsRecu(ref, ns, nom)
    if (trouves.length > 1) return ambigu(`Le message porte plusieurs ${mdt}.`)
    if (trouves.length === 0) return { valeur: null }
    const texte = texteSimpleRecu(trouves[0])
    if (texte === null) return illisible(`${mdt} n’est pas une valeur simple.`)
    return { valeur: jetonRecu(texte) }
  }
  const codeLu = unique(NS_RAM_RECU, 'ProcessConditionCode', 'codes de statut (MDT-105)')
  if (!('valeur' in codeLu)) return codeLu
  if (codeLu.valeur === null || !/^\d{3}$/.test(codeLu.valeur)) return illisible('Le code du statut (MDT-105) manque ou n’a pas trois chiffres.')
  const referenceLue = unique(NS_RAM_RECU, 'IssuerAssignedID', 'identifiants d’objet (MDT-87)')
  if (!('valeur' in referenceLue)) return referenceLue
  if (referenceLue.valeur === null || referenceLue.valeur === '' || caracteresRecu(referenceLue.valeur) > LONGUEUR_MAX_IDENTIFIANT_RECU
    || /\p{Cc}/u.test(referenceLue.valeur)) {
    return illisible('L’identifiant de l’objet (MDT-87) manque ou est illisible.')
  }
  const typeLu = unique(NS_RAM_RECU, 'TypeCode', 'codes type d’objet (MDT-91)')
  if (!('valeur' in typeLu)) return typeLu
  if (typeLu.valeur !== null && !/^\d{3}$/.test(typeLu.valeur)) return illisible('Le code type de l’objet (MDT-91) n’a pas trois chiffres.')
  const urnLue = unique(NS_RAM_RECU, 'ReferenceTypeCode', 'codes type de référence (MDT-97)')
  if (!('valeur' in urnLue)) return urnLue

  // L'objet : par MDT-97, par MDT-91 ; s'ils se contredisent, le message est ambigu.
  const parUrn = urnLue.valeur === null ? null : (Object.hasOwn(REFERENCES_STATUT_RECU, urnLue.valeur) ? REFERENCES_STATUT_RECU[urnLue.valeur] : 'inconnu')
  const parType = typeLu.valeur === null ? null
    : (TYPES_FACTURE_STATUT_RECU as readonly string[]).includes(typeLu.valeur) ? 'facture'
    : Object.hasOwn(TYPES_OBJET_STATUT_RECU, typeLu.valeur) ? TYPES_OBJET_STATUT_RECU[typeLu.valeur] : 'inconnu'
  if (parUrn === null && parType === null) return illisible('Le message ne dit pas sur quoi il porte (MDT-91, MDT-97).')
  const connus = [parUrn, parType].filter((o): o is ObjetStatutRecu => o !== null && o !== 'inconnu')
  if (connus.length === 2 && connus[0] !== connus[1]) return ambigu('Le type de l’objet (MDT-91) et le type de référence (MDT-97) se contredisent.')
  const objet: ObjetStatutRecu = connus[0] ?? 'autre'

  // Le vendeur : MDT-129 de schéma 0002, un seul (G7.17).
  const emetteurs = enfantsRecu(ref, NS_RAM_RECU, 'IssuerTradeParty')
  if (emetteurs.length > 1) return ambigu('Le message désigne plusieurs émetteurs de l’objet (MDG-40).')
  const sirens = new Set<string>()
  for (const id of emetteurs.length === 1 ? enfantsRecu(emetteurs[0], NS_RAM_RECU, 'GlobalID') : []) {
    const schema = attributRecu(id, 'schemeID')
    const texte = texteSimpleRecu(id)
    if (schema === null || jetonRecu(schema) !== '0002') continue
    if (texte === null) return illisible('Le SIREN du vendeur (MDT-129) n’est pas une valeur simple.')
    sirens.add(jetonRecu(texte))
  }
  if (sirens.size > 1) return ambigu('Le message désigne plusieurs SIREN de vendeur (MDT-129) : G7.17 n’en admet qu’un.')
  const siren = sirens.size === 1 ? [...sirens][0] : null
  if (siren !== null && !/^\d{9}$/.test(siren)) return illisible('Le SIREN du vendeur (MDT-129) n’a pas neuf chiffres.')

  // La date de l'objet (MDT-100) : son année désigne la facture (G1.42).
  const dates = enfantsRecu(ref, NS_RAM_RECU, 'FormattedIssueDateTime')
  if (dates.length > 1) return ambigu('Le message porte plusieurs dates d’objet (MDT-100).')
  const dateObjet = dateDeRecu(dates[0], [NS_QDT_RECU, NS_UDT_RECU])
  if (dateObjet === 'faute') return illisible('La date de l’objet (MDT-100) est illisible.')

  // Les données informatives.
  const document = enfantsRecu(racine, NS_RSM_RECU, 'ExchangedDocument')
  let messageId: string | null = null
  let createurRole: string | null = null
  if (document.length === 1) {
    const ids = enfantsRecu(document[0], NS_RAM_RECU, 'ID').map(texteSimpleRecu)
    const id = ids.length === 1 && ids[0] !== null ? jetonRecu(ids[0]) : null
    if (id !== null && id !== '' && caracteresRecu(id) <= LONGUEUR_MAX_IDENTIFIANT_RECU && !/\p{Cc}/u.test(id)) messageId = id
    else if (ids.length > 0) avertissements.push('L’identifiant du message (MDT-4) est illisible : il est écarté.')
    const createurs = enfantsRecu(document[0], NS_RAM_RECU, 'IssuerTradeParty')
    const roles = createurs.length === 1 ? enfantsRecu(createurs[0], NS_RAM_RECU, 'RoleCode').map(texteSimpleRecu) : []
    const role = roles.length === 1 && roles[0] !== null ? jetonRecu(roles[0]) : null
    if (role !== null && /^[A-Z0-9]{1,3}$/.test(role)) createurRole = role
    else if (roles.length > 0 || createurs.length > 1) avertissements.push('Le rôle du créateur du message (MDT-40) est illisible : il est écarté.')
  } else if (document.length > 1) avertissements.push('Le message répète son document d’échange : son identifiant et son créateur sont écartés.')

  const horodatages = enfantsRecu(reponse, NS_RAM_RECU, 'IssueDateTime')
  const horodatage = horodatages.length === 1 ? dateDeRecu(horodatages[0], [NS_UDT_RECU]) : horodatages.length === 0 ? 'absente' : 'faute'
  let emisLe: string | null = null
  if (horodatage !== 'absente') {
    if (horodatage !== 'faute' && horodatage.horodatage !== null) emisLe = horodatage.horodatage
    else avertissements.push('L’horodatage du statut (MDT-78) est illisible : il est écarté.')
  }

  const motifs: string[] = []
  const commentaires: string[] = []
  const montants: MontantRecu[] = []
  const datesStatut = new Set<string>()
  for (const detail of enfantsRecu(ref, NS_RAM_RECU, 'SpecifiedDocumentStatus')) {
    const codes = enfantsRecu(detail, NS_RAM_RECU, 'ReasonCode').map(texteSimpleRecu)
    const code = codes.length === 1 && codes[0] !== null ? jetonRecu(codes[0]) : null
    const codeAdmis = code !== null && /^[A-Za-z0-9_.-]{1,50}$/.test(code) ? code : null
    if (codes.length > 0 && codeAdmis === null) avertissements.push('Un code de motif (MDT-113) est illisible : il est écarté.')
    const libelles = enfantsRecu(detail, NS_RAM_RECU, 'Reason').map((e) => uneLigneRecu(texteSimpleRecu(e) ?? '')).filter((t) => t !== '')
    if (codeAdmis !== null || libelles.length > 0) motifs.push([codeAdmis, libelles.join(' ')].filter((x) => x !== null && x !== '').join(' : '))
    for (const note of enfantsRecu(detail, NS_RAM_RECU, 'IncludedNote')) {
      const regle = enfantsRecu(note, NS_RAM_RECU, 'ContentCode').map((e) => uneLigneRecu(texteSimpleRecu(e) ?? '')).filter((t) => t !== '')
      const contenu = enfantsRecu(note, NS_RAM_RECU, 'Content').map((e) => uneLigneRecu(texteSimpleRecu(e) ?? '')).filter((t) => t !== '')
      const sujet = enfantsRecu(note, NS_RAM_RECU, 'SubjectCode').map((e) => uneLigneRecu(texteSimpleRecu(e) ?? '')).filter((t) => t !== '')
      const morceau = [regle.length > 0 ? `[${regle.join(', ')}]` : '', contenu.join(' '), sujet.length > 0 ? `(${sujet.join(', ')})` : '']
        .filter((x) => x !== '').join(' ')
      if (morceau !== '') commentaires.push(morceau)
    }
    const dateDetail = dateDeRecu(enfantsRecu(detail, NS_RAM_RECU, 'ReferenceDateTime')[0], [NS_UDT_RECU])
    if (dateDetail === 'faute' || enfantsRecu(detail, NS_RAM_RECU, 'ReferenceDateTime').length > 1) {
      avertissements.push('Une date de statut (MDT-110) est illisible : elle est écartée.')
    } else if (dateDetail !== 'absente' && dateDetail.date !== null) datesStatut.add(dateDetail.date)
    for (const c of enfantsRecu(detail, NS_RAM_RECU, 'SpecifiedDocumentCharacteristic')) {
      const valeurs = enfantsRecu(c, NS_RAM_RECU, 'ValueAmount')
      if (valeurs.length === 0) continue
      const brut = valeurs.length === 1 ? texteSimpleRecu(valeurs[0]) : null
      const montant = brut === null ? null : jetonRecu(brut)
      const m = montant === null ? null : MONTANT_G707_RECU.exec(montant)
      if (montant === null || m === null || m[1].length + (m[2]?.length ?? 0) > 19) {
        avertissements.push('Un montant (MDT-215) est illisible : il est écarté.')
        continue
      }
      const devise = attributRecu(valeurs[0], 'currencyID')
      const types = enfantsRecu(c, NS_RAM_RECU, 'TypeCode').map(texteSimpleRecu)
      const type = types.length === 1 && types[0] !== null ? jetonRecu(types[0]) : null
      const tauxBruts = enfantsRecu(c, NS_RAM_RECU, 'ValuePercent').map(texteSimpleRecu)
      const taux = tauxBruts.length === 1 && tauxBruts[0] !== null ? jetonRecu(tauxBruts[0]) : null
      const dateMontant = dateDeRecu(enfantsRecu(c, NS_RAM_RECU, 'ValueDateTime')[0], [NS_UDT_RECU])
      montants.push({
        code: type !== null && /^[A-Z]{3}$/.test(type) ? type : null,
        montant,
        devise: devise !== null && /^[A-Z]{3}$/.test(jetonRecu(devise)) ? jetonRecu(devise) : null,
        taux: taux !== null && /^-?\d+(?:\.\d+)?$/.test(taux) ? taux : null,
        date: dateMontant !== 'absente' && dateMontant !== 'faute' ? dateMontant.date : null,
      })
    }
  }
  if (datesStatut.size > 1) avertissements.push('Les dates de statut (MDT-110) se contredisent : elles sont écartées.')

  return {
    lu: {
      objet,
      code: codeLu.valeur,
      reference: referenceLue.valeur,
      typeObjet: typeLu.valeur,
      siren,
      dateObjet: dateObjet === 'absente' ? null : dateObjet.date,
      messageId,
      emisLe,
      createurRole,
      dateStatut: datesStatut.size === 1 ? [...datesStatut][0] : null,
      motifs: borneRecu(motifs, ' ; ', 'Le motif', avertissements),
      commentaire: borneRecu(commentaires, ' — ', 'Le commentaire', avertissements),
      montants,
      avertissements,
    },
  }
}

// ── Le rattachement à une facture du dossier ─────────────────────────────────────────────────────────────────────────

/** La facture du dossier qui porte le numéro du message, telle que le rattachement la lit (colonnes de `factures_emises`). */
export interface FacturePourStatutRecu {
  id: string
  numero: string | null
  statut: 'brouillon' | 'validee'
  type: 'facture' | 'avoir'
  date_emission: string
  emetteur_siret: string | null
  // La marque d'acompte de la facture (`factures_emises.acompte`), et, pour un avoir, celle de la facture qu'il corrige :
  // elles font le type transmis (386, 503). Nulles : pas lues — un message qui dit un type ne se rattache alors pas.
  acompte: boolean | null
  origine_acompte: boolean | null
}

// Pourquoi un message ne se rattache pas : il ne se garde pas, il se dit.
export type EcartStatutRecu =
  | 'illisible' | 'ambigu' | 'autre_objet' | 'statut_inconnu' | 'autre_vendeur' | 'facture_inconnue' | 'incoherent'

export type RattachementRecu = { factureId: string } | { ecart: EcartStatutRecu; raison: string }

/**
 * Le rattachement d'un message lu à une facture du dossier. L'identité d'une facture pour l'administration est son
 * numéro, l'année de sa date d'émission et le SIREN de son fournisseur (G1.42) : le message se rattache quand il porte
 * sur une facture (MDT-97, MDT-91), dit un statut du tableau 8, désigne le vendeur par son SIREN (G7.17), et que
 * `facture` — la facture VALIDÉE du dossier qui porte son numéro MDT-87, cherchée par l'appelant, ou null — a FIGÉ ce
 * SIREN à sa validation, a cette année d'émission (MDT-100, quand il est là) et ce type (MDT-91, quand il est là).
 * `sirenDuDossier` ne sert qu'à dire si un message sans facture est celui d'une autre entreprise.
 */
export function rattacherStatutRecu(
  lu: StatutRecuLu,
  facture: FacturePourStatutRecu | null,
  sirenDuDossier: string | null,
): RattachementRecu {
  if (lu.objet !== 'facture') {
    return {
      ecart: 'autre_objet',
      raison: lu.objet === 'statut'
        ? `Un statut ${lu.code} porte sur un autre statut (un cycle de vie rejeté) : il ne désigne pas une facture.`
        : `Un statut ${lu.code} porte sur un ${lu.objet === 'flux' ? 'flux' : 'objet'} qui n’est pas une facture.`,
    }
  }
  if (!(CODES_STATUT_RECU as readonly string[]).includes(lu.code)) {
    return { ecart: 'statut_inconnu', raison: `Le statut ${lu.code} n’est pas un statut de facture que les spécifications de la DGFiP définissent.` }
  }
  if (lu.siren === null) {
    return { ecart: 'illisible', raison: 'Le message ne désigne pas le vendeur par son SIREN (règle G7.17).' }
  }
  if (facture === null || facture.statut !== 'validee' || facture.numero !== lu.reference) {
    // Sans SIREN au dossier, rien ne dit que le message vise une autre entreprise : il se dit sans facture.
    return sirenDuDossier !== null && lu.siren !== sirenDuDossier
      ? { ecart: 'autre_vendeur', raison: 'Le message concerne la facture d’une autre entreprise que le dossier.' }
      : { ecart: 'facture_inconnue', raison: `Aucune facture validée du dossier ne porte le numéro ${lu.reference}.` }
  }
  const sirenFige = sirenDe(facture.emetteur_siret)
  if (sirenFige === null) {
    return { ecart: 'incoherent', raison: `La facture ${facture.numero} ne porte pas le SIREN qu’elle aurait transmis.` }
  }
  if (sirenFige !== lu.siren) {
    return lu.siren === sirenDuDossier
      ? { ecart: 'incoherent', raison: `La facture ${facture.numero} a été émise sous un autre SIREN que celui que le message désigne.` }
      : { ecart: 'autre_vendeur', raison: 'Le message concerne la facture d’une autre entreprise que le dossier.' }
  }
  if (lu.dateObjet !== null && lu.dateObjet.slice(0, 4) !== facture.date_emission.slice(0, 4)) {
    return { ecart: 'incoherent', raison: `Le message désigne une facture ${lu.reference} de ${lu.dateObjet.slice(0, 4)} : celle du dossier est de ${facture.date_emission.slice(0, 4)}.` }
  }
  const typeEmis = typeEmisStatutRecu(facture)
  if (lu.typeObjet !== null && typeEmis === null) {
    return { ecart: 'incoherent', raison: `Le message désigne un document de type ${lu.typeObjet} : la marque d’acompte de ${facture.numero}, qui fait son type, n’est pas lue.` }
  }
  if (lu.typeObjet !== null && lu.typeObjet !== typeEmis) {
    return { ecart: 'incoherent', raison: `Le message désigne un document de type ${lu.typeObjet} : ${facture.numero} est ${NOMS_DES_TYPES_EMIS_RECU[typeEmis as string]}.` }
  }
  return { factureId: facture.id }
}
// ── FIN COPIE cdarRecu ───────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE acheteurRecu ─────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans plateforme-agreee, après le bloc cdarRecu dont il emprunte
// `analyserXmlRecu` et `ElementRecu`, et rien d'autre. acheteurRecuCopie.test.ts compare la copie à ce bloc, l'exécute seule
// avec le bloc cdarRecu de la fonction, et confronte ce qu'elle lit à `lireFactureXml`.

// Les espaces de noms des deux syntaxes : ceux de `NS` (lib/factureElectronique.ts), que le test confronte.
const NS_ACHETEUR = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  facture: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  avoir: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
} as const

/** Ce que la facture dit de son acheteur : sa syntaxe et le SIREN lu (nul quand elle ne le dit pas), ou pourquoi elle ne se lit pas. */
export type AcheteurLu = { syntaxe: 'CII' | 'UBL'; siren: string | null } | { refus: string }

/** La facture désigne-t-elle le dossier comme acheteur ? « inconnue » quand rien ne permet de le dire. */
export type ConcordanceAcheteur = 'concorde' | 'autre' | 'inconnue'

function enfantsAcheteur(el: ElementRecu | null, ns: string, nom: string): ElementRecu[] {
  return el === null ? [] : el.enfants.filter((e) => e.ns === ns && e.nom === nom)
}

function enfantAcheteur(el: ElementRecu | null, ns: string, nom: string): ElementRecu | null {
  return enfantsAcheteur(el, ns, nom)[0] ?? null
}

// Le texte d'un champ, sans ses blancs de bord ; nul quand il est vide — ou quand l'élément porte des éléments : l'analyseur ne
// garde pas l'ordre de leurs textes, et un identifiant ainsi fait ne se lit pas (le côté fermé).
function texteAcheteur(el: ElementRecu | null): string | null {
  if (el === null || el.enfants.length > 0) return null
  const t = el.texte.trim()
  return t === '' ? null : t
}

function attributAcheteur(el: ElementRecu | null, nom: string): string | null {
  const v = el?.attributs.find((a) => a.ns === '' && a.nom === nom)?.valeur.trim() ?? ''
  return v === '' ? null : v
}

// La règle de `sirenDe` (lib/factureElectronique.ts), sur l'arbre de l'analyseur.
function sirenAcheteur(idLegal: ElementRecu | null, tva: string | null): string | null {
  const v = (texteAcheteur(idLegal) ?? '').replace(/\s/g, '')
  const schema = attributAcheteur(idLegal, 'schemeID')
  if ((schema === null || schema === '0002') && /^\d{9}$/.test(v)) return v
  if ((schema === null || schema === '0009') && /^\d{14}$/.test(v)) return v.slice(0, 9)
  const m = /^FR[0-9A-Z]{2}(\d{9})$/.exec((tva ?? '').replace(/\s/g, '').toUpperCase())
  return m ? m[1] : null
}

/** Le SIREN de l'acheteur d'une facture CII, ou d'une facture ou d'un avoir UBL. */
export function acheteurDeLaFacture(xml: string): AcheteurLu {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { refus: 'le XML déclare une DTD ou des entités' }
  const analyse = analyserXmlRecu(xml)
  if ('refus' in analyse) return { refus: analyse.refus }
  const racine = analyse.racine
  const N = NS_ACHETEUR
  if (racine.ns === N.rsm && racine.nom === 'CrossIndustryInvoice') {
    const accord = enfantAcheteur(enfantAcheteur(racine, N.rsm, 'SupplyChainTradeTransaction'), N.ram, 'ApplicableHeaderTradeAgreement')
    const partie = enfantAcheteur(accord, N.ram, 'BuyerTradeParty')
    const organisation = enfantAcheteur(partie, N.ram, 'SpecifiedLegalOrganization')
    const tva = enfantsAcheteur(partie, N.ram, 'SpecifiedTaxRegistration')
      .map((r) => enfantAcheteur(r, N.ram, 'ID'))
      .find((id) => attributAcheteur(id, 'schemeID') === 'VA') ?? null
    return { syntaxe: 'CII', siren: sirenAcheteur(enfantAcheteur(organisation, N.ram, 'ID'), texteAcheteur(tva)) }
  }
  if ((racine.ns === N.facture && racine.nom === 'Invoice') || (racine.ns === N.avoir && racine.nom === 'CreditNote')) {
    const partie = enfantAcheteur(enfantAcheteur(racine, N.cac, 'AccountingCustomerParty'), N.cac, 'Party')
    const legal = enfantAcheteur(partie, N.cac, 'PartyLegalEntity')
    const schemaTva = enfantsAcheteur(partie, N.cac, 'PartyTaxScheme')
      .find((s) => texteAcheteur(enfantAcheteur(enfantAcheteur(s, N.cac, 'TaxScheme'), N.cbc, 'ID')) === 'VAT') ?? null
    return {
      syntaxe: 'UBL',
      siren: sirenAcheteur(enfantAcheteur(legal, N.cbc, 'CompanyID'), texteAcheteur(enfantAcheteur(schemaTva, N.cbc, 'CompanyID'))),
    }
  }
  return { refus: 'ce XML n’est ni une facture CII ni une facture UBL' }
}

/** Le SIREN d'un dossier, tiré de son SIRET (ou d'un SIREN saisi seul) : la règle de `sirenDuDossier`. */
export function sirenDuDossierRecu(siret: unknown): string | null {
  const v = (typeof siret === 'string' ? siret : '').replace(/\s/g, '')
  if (/^\d{14}$/.test(v)) return v.slice(0, 9)
  if (/^\d{9}$/.test(v)) return v
  return null
}

/** Un achat doit avoir le dossier pour acheteur ; ce qui ne se lit pas, ou ne dit pas son acheteur, est « inconnue ». */
export function concordanceDeLAcheteur(lu: AcheteurLu, sirenDossier: string | null): ConcordanceAcheteur {
  if ('refus' in lu || lu.siren === null || sirenDossier === null) return 'inconnue'
  return lu.siren === sirenDossier ? 'concorde' : 'autre'
}
// ── FIN COPIE acheteurRecu ───────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE refusDeLaReservation ─────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans superpdp-emit et plateforme-agreee, auto-portées ; refusDeLaReservationCopie.test.ts compare chaque
// copie à ce bloc, la compile seule et l'exécute contre ce module.
/** Les refus de la garde des transmissions à l'insertion : la raison que lève la base, au mot près, et la phrase rendue en 409. */
export const REFUS_DE_LA_GARDE_DES_TRANSMISSIONS: readonly { raison: string; phrase: string }[] = [
  {
    raison: "Seule une facture validée de son dossier se transmet.",
    phrase: "Seule une facture validée se transmet, et celle-ci ne l'est pas : rien n'a été envoyé.",
  },
  {
    raison: "Une facture rejetée ne repart pas : elle s'annule par un avoir interne, qui ne se transmet pas, puis une nouvelle facture.",
    phrase: "Cette facture a été rejetée par la plateforme qui l'a reçue : elle ne repart pas. Elle s'annule par un avoir interne, "
      + "qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Une facture refusée ou rejetée sur sa plateforme ne part pas : elle s'annule par un avoir interne, qui ne se transmet pas, "
      + "puis une nouvelle facture.",
    phrase: "Cette facture a été refusée par son acheteur, ou rejetée, sur sa plateforme : elle ne repart pas. Elle s'annule par un "
      + "avoir interne, qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, qui ne se transmet pas.",
    phrase: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, il ne se transmet pas. Rien n'a été envoyé.",
  },
]

/**
 * La réponse d'une réservation refusée, hors du 23505 que chaque fonction dit elle-même : un refus connu de la garde (23514 ET sa
 * raison au mot près) en 409 sous sa phrase ; tout autre refus, une panne ou une insertion qui ne rend aucune ligne, en 500 sous le
 * code seul — jamais le message de la base.
 */
export function refusDeLaReservation(erreur: unknown): { statut: 409 | 500; error: string } {
  const { code, message } = (erreur !== null && typeof erreur === "object" ? erreur : {}) as { code?: unknown; message?: unknown }
  if (code === "23514" && typeof message === "string") {
    const connu = REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.find((r) => r.raison === message)
    if (connu) return { statut: 409, error: connu.phrase }
  }
  const cite = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
    ? `code ${code}`
    : erreur !== null && erreur !== undefined ? "erreur sans code" : "aucune ligne rendue"
  return { statut: 500, error: `La transmission n'a pas pu être réservée (${cite}) : rien n'a été envoyé.` }
}
// ── FIN COPIE refusDeLaReservation ───────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE citationDeLErreur ────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans les Edge Functions qui citent une erreur reçue ; citationDeLErreurCopie.test.ts compare chaque copie
// à ce bloc, la compile seule et l'exécute contre ce module.
/** Le code, le statut ou le nom d'une erreur reçue, jamais son message : ce qu'une réponse ou un journal en dit. */
export function citationDeLErreur(erreur: unknown): string {
  if (erreur === null || erreur === undefined) return "aucune erreur rendue"
  if (typeof erreur !== "object") return "erreur sans code"
  const { code, status, statusCode, name } = erreur as { code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const leCode = mot(code)
  const leStatut = [status, statusCode].find((v) => typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599)
  const parties = [leCode === null ? null : `code ${leCode}`, leStatut === undefined ? null : `statut ${leStatut}`]
    .filter((p): p is string => p !== null)
  if (parties.length > 0) return parties.join(", ")
  const leNom = mot(name)
  return leNom !== null && leNom !== "Error" ? `erreur ${leNom}` : "erreur sans code"
}
// ── FIN COPIE citationDeLErreur ──────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CLÉS SUPABASE ─────────────────────────────────────────────────────────────────────────
// Les clés d'API de Supabase, lues dans les variables que la plateforme pose elle-même. Les clés
// historiques (`anon`, `service_role`) étaient des jetons signés du projet, et Supabase les coupe à la
// fin de 2026 ; les nouvelles arrivent dans deux objets JSON « nom → clé », `SUPABASE_PUBLISHABLE_KEYS`
// et `SUPABASE_SECRET_KEYS`, et ce projet se sert de la clé nommée `default`. Une variable absente,
// illisible ou sans clé `default` de la bonne forme LÈVE : une clé vide ferait refuser chaque requête
// pour une raison que personne ne lirait. Le message ne cite jamais la clé.
// Bloc copié à l'identique dans chaque fonction qui parle à la base : `clesSupabase.test.ts` compare
// les copies et exécute celle-ci.
function cleSupabase(variable: "SUPABASE_PUBLISHABLE_KEYS" | "SUPABASE_SECRET_KEYS", brut: string | undefined): string {
  const prefixe = variable === "SUPABASE_SECRET_KEYS" ? "sb_secret_" : "sb_publishable_"
  if (!brut) throw new Error(`${variable} est absente de l'environnement de la fonction.`)
  let cles: unknown
  try {
    cles = JSON.parse(brut)
  } catch {
    throw new Error(`${variable} n'est pas un objet JSON lisible.`)
  }
  const cle = cles !== null && typeof cles === "object" ? (cles as Record<string, unknown>).default : undefined
  if (typeof cle !== "string" || !cle.startsWith(prefixe) || cle.length === prefixe.length) {
    throw new Error(`${variable} ne porte pas de clé « default » de la forme ${prefixe}…`)
  }
  return cle
}
// ── FIN CLÉS SUPABASE ───────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE droitsDeLAppelant ────────────────────────────────────────────────────────────────────────────────────
// Ce que l'appelant peut faire sur ce dossier (espace client, étape P3). Ses droits se lisent par
// `droits_sur_le_dossier` (migration `droits_des_acces_clients`, étape P1) avec SON jeton — sous la clé de service,
// `auth.uid()` serait nul —, avant toute lecture d'un secret et tout appel extérieur. Seul `true` accorde : une erreur,
// une exception, ou une réponse sans ses quatre cases booléennes rendent `illisible`, le côté fermé ; une case de plus
// (un domaine neuf, que la fonction SQL ajoute sans changer de signature) ne ferme rien. Le droit qu'une action exige
// est une DONNÉE de chaque fonction, sa table « qui peut quoi » : « cabinet » (`admin_du_dossier`), ou « ventes »
// (`gere_les_ventes` : le cabinet, ou un accès client qui porte la case « Ventes ») ; une action hors de la table n'est
// permise à personne. Copié à l'identique dans plateforme-agreee, superpdp-emit, superpdp-credentials et send-email :
// `droitsDeLAppelantCopie.test.ts` exécute chaque copie contre sa propre grille.
type DroitExige = "cabinet" | "ventes"
interface Droits { cabinet: boolean; membre: boolean; ventes: boolean; banque: boolean }

async function droitsDeLAppelant(
  appelant: { rpc: (nom: string, args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }> },
  dossierId: string,
): Promise<{ droits: Droits } | { illisible: string }> {
  let lu: unknown
  try {
    const reponse = await appelant.rpc("droits_sur_le_dossier", { p_dossier_id: dossierId })
    if (reponse.error != null) {
      // Le code de l'erreur seul, jamais son message, qui part dans la réponse (la règle du lot 4, 25/12/2026).
      const code = (reponse.error as { code?: unknown }).code
      return { illisible: typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `code ${code}` : "erreur de la base" }
    }
    lu = reponse.data
  } catch {
    return { illisible: "la base n'a pas répondu" }
  }
  if (lu === null || typeof lu !== "object" || Array.isArray(lu)) return { illisible: "réponse d'une autre forme" }
  const cases = lu as Record<string, unknown>
  if (!["cabinet", "membre", "ventes", "banque"].every((c) => typeof cases[c] === "boolean")) {
    return { illisible: "réponse d'une autre forme" }
  }
  const { cabinet, membre, ventes, banque } = cases as unknown as Droits
  return { droits: { cabinet, membre, ventes, banque } }
}

/** L'appelant porte-t-il le droit que la table exige pour cette action ? */
function actionPermise(table: Readonly<Record<string, DroitExige>>, action: string, droits: Droits): boolean {
  const exige = Object.prototype.hasOwnProperty.call(table, action) ? table[action] : null
  return exige === "cabinet" ? droits.cabinet : exige === "ventes" ? droits.ventes : false
}
// ── FIN COPIE droitsDeLAppelant ──────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE retraitDuDepot ───────────────────────────────────────────────────────────────────────────────────────
// UN FICHIER DÉPOSÉ NE SE RETIRE QUE SUR UN REFUS RENDU PAR LA BASE, ET SON RETRAIT SE VÉRIFIE (la règle des écrans depuis le
// 28/11/2026 et DEPOT-CLIENT-Q1 ; portée aux Edge Functions par DEPOT-EDGE-Q1 (A), 01/12/2026, tranchée en autonomie sur la
// recommandation, à la demande du cabinet du 30/11/2026). L'original vit dans src/lib/retraitDuDepot.ts ; il est copié À
// L'IDENTIQUE dans receive-email et plateforme-agreee, auto-portées, et retraitDuDepotCopie.test.ts compare les copies au
// caractère près et les exécute contre l'original.

/**
 * L'erreur est-elle un REFUS que la base a rendu (une erreur PostgREST qui porte un code : 42501, P0001, 23514, 23505…) ? Seule
 * une réponse dit que rien n'a été écrit, et autorise à retirer le fichier déposé juste avant ; une coupure, un délai, une
 * réponse sans code (le client rend alors un code vide) laissent l'écriture incertaine — retirer le fichier risquerait une
 * ligne qui ne désigne plus rien, et un orphelin vaut mieux.
 */
export function refusRenduParLaBase(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== 'object') return false
  const code = (erreur as { code?: unknown }).code
  return typeof code === 'string' && code.trim() !== ''
}

/**
 * Les noms que la réponse d'un retrait rend : le stockage supprime en nommant les objets qu'il a supprimés, sous leur nom
 * entier. Nul quand la réponse n'est pas une liste : rien ne s'y lit retiré.
 */
export function nomsRendusRetires(donnees: unknown): string[] | null {
  if (!Array.isArray(donnees)) return null
  return donnees
    .map((o) => (o !== null && typeof o === 'object' ? (o as { name?: unknown }).name : undefined))
    .filter((n): n is string => typeof n === 'string')
}

/**
 * Les chemins demandés que la réponse NOMME retirés — jamais un succès supposé : un objet que le stockage ne retire pas (sa
 * policy, ou déjà absent) n'est pas rendu, sans erreur ; une erreur ou une réponse illisible (`rendus` nul) n'en nomme aucun.
 */
export function cheminsRetires(demandes: readonly string[], rendus: readonly string[] | null): string[] {
  if (rendus === null) return []
  return demandes.filter((c) => rendus.includes(c))
}
// ── FIN COPIE retraitDuDepot ─────────────────────────────────────────────────────────────────────────────────────────

// LA CLÉ D'UN FICHIER DÉPOSÉ NE REPREND PAS SON NOM (PATIENT-Q2 (A)) : l'original et la version lisible d'un achat reçu par
// `recevoir_achat` se rangent sous `<dossier>/<horodatage>-<aléatoire>.<extension>`, jamais sous le nom que la plateforme
// donne au flux (le nom d'un fichier choisi par l'émetteur, qui peut nommer une personne) ; le nom reste dans la ligne
// (`nom_fichier`). Le bloc de src/lib/cleDuFichier.ts, copié au caractère près : cleDuFichierCopie.test.ts compare la copie.
// ── DÉBUT COPIE cleDuFichier ─────────────────────────────────────────────────────────────────────────────────────────
/** L'extension d'un fichier du seau des pièces, tirée du type décidé par l'application ; `null` pour un type qu'il n'admet pas. */
function extensionDuTypeDeLaPiece(type: string): "pdf" | "jpg" | "png" | "csv" | "txt" | null {
  const sansParametres = type.split(";")[0].trim().toLowerCase()
  if (sansParametres === "application/pdf") return "pdf"
  if (sansParametres === "image/jpeg") return "jpg"
  if (sansParametres === "image/png") return "png"
  if (sansParametres === "text/csv") return "csv"
  if (sansParametres === "text/plain") return "txt"
  return null
}

/** Trente-deux chiffres hexadécimaux tirés au hasard (128 bits), par le générateur cryptographique de la plateforme. */
function identifiantAleatoireDuFichier(): string {
  const octets = new Uint8Array(16)
  crypto.getRandomValues(octets)
  return Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("")
}

/**
 * La clé d'un fichier déposé au seau des pièces : `<dossier>/<sous-dossier>/<horodatage>-<aléatoire>.<extension>`, sans le
 * nom du fichier. `sousDossier` : `documents` pour un avis de cotisation, rien sinon. Un type que le seau n'admet pas LÈVE :
 * la clé ne se compose qu'après les bornes du seau, qui l'ont déjà refusé.
 */
function cleDuFichierDepose(
  dossierId: string, horodatage: number, type: string, sousDossier: "documents" | null = null,
  aleatoire: string = identifiantAleatoireDuFichier(),
): string {
  const extension = extensionDuTypeDeLaPiece(type)
  if (extension === null) throw new Error(`Type de fichier sans extension connue pour le seau des pièces : ${type}`)
  if (!/^[0-9a-f]{32}$/.test(aleatoire)) throw new Error("L'identifiant aléatoire d'un fichier tient en trente-deux chiffres hexadécimaux.")
  if (!Number.isSafeInteger(horodatage) || horodatage < 0) throw new Error("L'horodatage d'un fichier est un entier positif.")
  return `${dossierId}/${sousDossier === null ? "" : `${sousDossier}/`}${horodatage}-${aleatoire}.${extension}`
}
// ── FIN COPIE cleDuFichier ───────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT RÉCEPTION PAR LE CLIENT ────────────────────────────────────────────────────────────────────────────────────
// La réception des factures d'ACHAT par l'accès « Achats » (espace client, ligne 51.5, étape B4r ; B4-Q1 à B4-Q3, tranchées
// par le cabinet le 11/11/2026 à la recommandation). Deux actions hors de `QUI_PEUT_QUOI` (`RECEPTION_PAR_LE_CLIENT`) : elles
// exigent la case « Achats » de la migration B1 (`trois_cases_de_l_acces`), que `droits_sur_le_dossier` ne rend pas avant
// elle — sur une base d'avant B1, la case est absente et personne n'y passe (404), le cabinet compris, qui garde `lister`.
//   - lister_achats   les factures d'ACHAT seules (B4-Q2) : la recherche ne demande que `SupplierInvoice`, et une vente qu'une
//                     plateforme rendrait malgré tout s'écarte comme un autre flux, que la réponse ne compte pas. Elle part
//                     du début, ou du point que l'écran lui repasse au cours d'une même relève (`depuis`, le `jusqua` de
//                     l'appel d'avant), et ne lit ni n'écrit le point de reprise du cabinet (B4-Q3). Chaque facture dit si
//                     elle est déjà au dossier (son flux, lu en base) ;
//   - recevoir_achat  UNE facture : la fonction la relit chez la plateforme (un achat, prêt, en CII ou en UBL), télécharge
//                     son original, vérifie que son acheteur EST le dossier (bloc acheteurRecu, au SIREN du dossier), écarte
//                     un fichier déjà au dossier par son empreinte, dépose ses fichiers et ÉCRIT LA PIÈCE elle-même, à la
//                     clé secrète, après le contrôle (B4-Q1) : « à valider », sans catégorie, sans montants, confiance basse
//                     — le cabinet la lit et la complète. Jamais validée, jamais rangée.
// CE QUI EMPÊCHE UNE FACTURE D'ENTRER DEUX FOIS, sans point de reprise : son flux, cherché en base AVANT tout appel à la
// plateforme, puis la contrainte `pieces_flux_unique` à l'écriture (deux relèves en même temps : la seconde se dit « déjà
// reçue » et retire ses fichiers) ; et l'empreinte de l'original, contre les pièces et les documents du dossier.
// DU CÔTÉ FERMÉ : ce que le serveur ne sait pas vérifier n'entre pas par le client et attend le cabinet (`au_cabinet`) — une
// facture Factur-X (son XML est dans un PDF), un original illisible, une facture qui ne dit pas son acheteur, une syntaxe
// autre que l'annonce ; une facture adressée à une autre entreprise ne s'écrit pas, et la réponse ne dit pas laquelle ; un
// dossier dont la synchronisation Super PDP est configurée ne se relève pas par le client (la même facture entrerait deux
// fois, par les deux chemins qui ne se reconnaissent pas).
// L'AUTEUR DE LA CONNEXION (B4RS-Q1) : la relève par un accès client ne passe que par une connexion dont le cabinet a écrit
// la configuration en vigueur. Tant que la fonction ne lit pas l'auteur (`AUTEUR_DES_CONNEXIONS_EN_BASE` baissée), elle ne
// peut pas le vérifier : un accès client est refusé (409, `auteur_de_la_connexion_non_lu`) aussitôt sa case « Achats » lue,
// avant toute autre lecture, tout secret et tout appel à la plateforme — la règle ne dépend pas de l'ordre des
// déploiements. Le cabinet du dossier n'est pas un accès client : sa réception ne change pas. Levée (depuis le 15/11/2026,
// la migration en base), le refus se juge sur l'auteur lu (`connexion_hors_du_cabinet`).
const TYPES_ACHATS = ["SupplierInvoice"]

const LECTURE_ACHATS: LectureDesFlux<FluxVu> = {
  lire: (brut) => {
    const lu = fluxDeLaListe(brut)
    return "flux" in lu && lu.flux.sens !== "achat" ? { ecarte: "autre_flux", misAJour: instantMs(lu.flux.mis_a_jour) } : lu
  },
  objets: "factures d'achat",
  apresPlafond: "recevez celles-ci, puis relevez de nouveau pour la suite",
  relance: "relevez de nouveau",
  // La relève du client ne retient aucun point de reprise.
  inconnuRetientLaReprise: false,
}

interface ContexteDeLaReception {
  action: string
  payload: Record<string, unknown>
  dossierId: string
  utilisateur: string
  /** L'appelant est le cabinet du dossier (`droits_sur_le_dossier`, case « cabinet ») : tout autre est un accès client. */
  cabinet: boolean
  appelant: { rpc: (nom: string, args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }> }
  admin: ReturnType<typeof createClient>
  debut: number
  /** La plateforme d'une connexion, ouverte par le gestionnaire : le seul accès au réseau. */
  ouvrir: (connexion: ConnexionLue) => ReturnType<typeof clientPlateforme>
}

/**
 * La case « Achats » de l'appelant, lue par `droits_sur_le_dossier` avec SON jeton, comme le bloc droitsDeLAppelant : une
 * erreur, une exception ou une réponse qui n'est pas un objet rendent `illisible` (503) ; seule la case à `true` accorde —
 * absente (une base d'avant B1) ou d'une autre forme, elle n'accorde rien.
 */
async function achatsDeLAppelant(
  appelant: ContexteDeLaReception["appelant"],
  dossierId: string,
): Promise<{ achats: boolean } | { illisible: string }> {
  let lu: unknown
  try {
    const reponse = await appelant.rpc("droits_sur_le_dossier", { p_dossier_id: dossierId })
    if (reponse.error != null) {
      // Le code de l'erreur seul, jamais son message, qui part dans la réponse (la règle du lot 4, 25/12/2026).
      const code = (reponse.error as { code?: unknown }).code
      return { illisible: typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `code ${code}` : "erreur de la base" }
    }
    lu = reponse.data
  } catch {
    return { illisible: "la base n'a pas répondu" }
  }
  if (lu === null || typeof lu !== "object" || Array.isArray(lu)) return { illisible: "réponse d'une autre forme" }
  return { achats: (lu as Record<string, unknown>).achats === true }
}

async function empreinteDe(octets: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(octets))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")
}

// UN FICHIER DÉPOSÉ SANS RÉPONSE DU STOCKAGE (relecture adverse du 26/12/2026, la règle corrigée dans receive-email le 19/12/2026) :
// le stockage peut avoir écrit le fichier et perdu sa réponse. Sur un échec passager — sans statut (le réseau,
// `StorageUnknownError`), ou un statut passager —, ce qui a pu être déposé se retire, le retrait vérifié ; un refus du stockage
// (un autre 4xx) n'a rien écrit. Les deux fonctions, à l'octet celles de receive-email (receiveEmailRejeu.test.ts les éprouve,
// recevoirAchatDepotSansReponse.test.ts garde la copie).
/** Un statut HTTP qui dit « plus tard » : 408, 425, 429, ou une erreur du serveur (5xx). */
function statutPassager(statut: number): boolean {
  return statut === 408 || statut === 425 || statut === 429 || (statut >= 500 && statut <= 599)
}

/** L'erreur du stockage est-elle passagère ? Sans statut (le réseau, `StorageUnknownError`), ou un statut passager. */
function echecPassagerDuStockage(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== "object") return true
  const { status } = erreur as { status?: unknown }
  return !(typeof status === "number" && Number.isInteger(status)) || statutPassager(status)
}

// Le retrait des fichiers déposés, VÉRIFIÉ (DEPOT-EDGE-Q1) : ce que le stockage rend retiré (le bloc retraitDuDepot) ; une
// erreur, une exception ou une réponse qui ne les nomme pas les laissent. Ce qui reste se COMPTE au journal — un nombre,
// jamais un chemin ni un nom — et se rend. Ne lève jamais.
//
// UN FICHIER QUE LE RETRAIT NE NOMME PAS SE CHERCHE AU STOCKAGE (diff-36#3, relecture adverse du 01/01/2027) : le stockage ne
// nomme que ce qu'il supprime, et un objet absent n'y est pas, sans erreur. Un échec passager qui n'avait rien écrit (un 503
// rendu avant l'écriture) faisait donc dire « il reste dans le dossier » d'un fichier qui n'y a jamais été. Seul reste celui que
// le stockage tient encore — la règle de receive-email, où un retrait sans effet (`retirerLeFichierDepose`) n'est pas un fichier
// laissé ; une relecture en erreur, ou une clé qu'elle ne saurait chercher, garde le côté fermé : il reste.
async function encoreAuStockage(admin: ReturnType<typeof createClient>, chemin: string): Promise<boolean> {
  const coupure = chemin.lastIndexOf("/")
  const nom = chemin.slice(coupure + 1)
  // La recherche du stockage est un `ilike` sur le début du nom : un joker (`%`, `_`) ou une barre oblique inverse la fausserait.
  if (coupure < 1 || nom === "" || /[%_\\]/.test(nom)) return true
  try {
    const { data, error } = await admin.storage.from("pieces").list(chemin.slice(0, coupure), { search: nom, limit: 100 })
    if (error || !Array.isArray(data)) return true
    return data.some((o) => o !== null && typeof o === "object" && (o as { name?: unknown }).name === nom)
  } catch {
    return true
  }
}

async function retirerDeposes(admin: ReturnType<typeof createClient>, chemins: string[]): Promise<number> {
  let retires: string[] = []
  try {
    const { data, error } = await admin.storage.from("pieces").remove(chemins)
    retires = error ? [] : cheminsRetires(chemins, nomsRendusRetires(data))
  } catch {
    retires = []
  }
  let restes = 0
  for (const chemin of chemins) {
    if (!retires.includes(chemin) && await encoreAuStockage(admin, chemin)) restes++
  }
  if (restes > 0) console.error(`[plateforme-agreee] recevoir_achat : ${restes} fichier(s) déposé(s) non retiré(s)`)
  return restes
}

async function receptionParLeClient(c: ContexteDeLaReception): Promise<Response> {
  const { action, payload, dossierId, admin } = c
  const achats = await achatsDeLAppelant(c.appelant, dossierId)
  if ("illisible" in achats) return json({ error: `L'accès à ce dossier n'a pas pu être vérifié (${achats.illisible}).` }, 503)
  if (!achats.achats) return json({ error: "Dossier introuvable." }, 404)
  // B4RS-Q1, l'auteur non lu : du côté fermé, avant toute lecture et toute dépense (voir l'en-tête du bloc).
  if (!AUTEUR_DES_CONNEXIONS_EN_BASE && !c.cabinet) {
    return json({
      error: "La relève depuis l'espace client n'est pas encore ouverte : elle ne passe que par une connexion à la plateforme que le cabinet a enregistrée, et cela ne se vérifie pas encore.",
      raison: "auteur_de_la_connexion_non_lu",
    }, 409)
  }
  // Le module « Facture électronique » du cabinet du dossier (bloc OPTION DU CABINET) : après la case « Achats » et le refus
  // de l'auteur non lu, avant toute autre lecture et toute dépense.
  const refusModule = await refusDuModule(c.appelant, dossierId, "facture_electronique")
  if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

  // La demande se juge avant toute lecture : un corps mal formé ne coûte rien.
  let depuis: string | null = null
  let flowId = ""
  if (action === "lister_achats") {
    if (payload.depuis !== undefined && payload.depuis !== null) {
      const ms = instantMs(payload.depuis)
      if (ms === null) return json({ error: "Le point de départ demandé n'est pas une date lisible." }, 400)
      depuis = isoMs(ms)
    }
  } else {
    flowId = typeof payload.flowId === "string" ? payload.flowId : ""
    if (!FLUX_DEMANDE.test(flowId)) return json({ error: "Identifiant de flux illisible." }, 400)
  }

  const { data: lue, error: erreurLecture } = await admin
    .from("connexions_plateformes").select(COLONNES_LUES).eq("dossier_id", dossierId).maybeSingle()
  if (erreurLecture) {
    return json({ error: `La connexion à la plateforme n'a pas pu être lue (${citationDeLErreur(erreurLecture)}).` }, 503)
  }
  const connexion = (lue ?? null) as ConnexionLue | null
  if (!connexion) return json({ error: "Aucune plateforme n'est configurée pour ce dossier.", raison: "sans_plateforme" }, 409)
  // La réception par le client ne passe que par une connexion dont le cabinet a écrit la configuration en vigueur (B4RS-Q1) :
  // la base efface l'auteur à toute écriture et ne le pose que pour le cabinet. Une configuration écrite par un accès client,
  // ou d'avant la migration, n'en porte pas — et un auteur non lu ne vaut pas mieux. Avant tout appel à la plateforme.
  if (AUTEUR_DES_CONNEXIONS_EN_BASE && connexion.ecrite_par == null) {
    return json({
      error: "La connexion à la plateforme n'a pas été enregistrée par le cabinet : la relève depuis l'espace client attend qu'il l'enregistre.",
      raison: "connexion_hors_du_cabinet",
    }, 409)
  }
  const hote = new URL(connexion.url_flux).hostname
  if (action === "recevoir_achat" && payload.version !== connexion.updated_at) {
    return json({ error: "La connexion à la plateforme a changé entre-temps : relancez la récupération.", perimee: true }, 409)
  }
  const { data: superpdp, error: erreurSuperpdp } = await admin
    .from("superpdp_credentials").select("dossier_id").eq("dossier_id", dossierId).maybeSingle()
  if (erreurSuperpdp) {
    return json({ error: `La synchronisation Super PDP du dossier n'a pas pu être lue (${citationDeLErreur(erreurSuperpdp)}).` }, 503)
  }
  if (superpdp) {
    return json({
      error: "La synchronisation Super PDP de ce dossier est configurée : une relève de la plateforme ferait entrer ses factures deux fois.",
      raison: "superpdp",
    }, 409)
  }

  if (action === "lister_achats") return await listerLesAchats(c, connexion, hote, depuis)

  const { data: dossier, error: erreurDossier } = await admin.from("dossiers").select("siret").eq("id", dossierId).maybeSingle()
  if (erreurDossier) return json({ error: `Le dossier n'a pas pu être lu (${citationDeLErreur(erreurDossier)}).` }, 503)
  const sirenDossier = sirenDuDossierRecu((dossier as { siret?: unknown } | null)?.siret)
  if (sirenDossier === null) {
    return json({
      error: "Le dossier n'a pas de SIRET lisible : rien ne vérifierait qu'une facture lui est adressée.", raison: "sans_siret",
    }, 409)
  }
  const { data: deja, error: erreurDeja } = await admin.from("pieces").select("id")
    .eq("dossier_id", dossierId).eq("flux_hote", hote).eq("flux_id", flowId).limit(1)
  if (erreurDeja) return json({ error: `Les factures déjà reçues n'ont pas pu être lues (${citationDeLErreur(erreurDeja)}).` }, 503)
  if (Array.isArray(deja) && deja.length > 0) return json({ hote, flowId, issue: "deja_recue" })
  return await recevoirUnAchat(c, connexion, hote, flowId, sirenDossier)
}

function refusDuJetonDeLaReception(action: string, refus: { refus: string; identifiants: boolean; statut: number }): Response {
  console.error(`[plateforme-agreee] ${action} : jeton refusé (${refus.statut})`)
  return json({ error: refus.refus, identifiants_refuses: refus.identifiants }, refus.statut === 0 ? 504 : 502)
}

async function listerLesAchats(c: ContexteDeLaReception, connexion: ConnexionLue, hote: string, depuis: string | null): Promise<Response> {
  const plateforme = c.ouvrir(connexion)
  const acces = await plateforme.jeton()
  if ("refus" in acces) return refusDuJetonDeLaReception(c.action, acces)
  let recherche: Recherche
  try {
    recherche = await rechercherFlux(async (demande) => {
      const corps = {
        where: { flowType: TYPES_ACHATS, ...(demande.updatedAfter ? { updatedAfter: demande.updatedAfter } : {}) },
        limit: TAILLE_PAGE,
        ...(demande.cursor ? { cursor: demande.cursor } : {}),
      }
      const r = await plateforme.appelJson("POST", "/v1/flows/search", corps)
      if (r.statut < 200 || r.statut >= 300 || r.redirection) throw new ErreurDePage(r)
      return (r.donnees ?? {}) as PageFlux
    }, depuis, {
      taillePage: TAILLE_PAGE, maxFlux: MAX_FLUX, maxPages: MAX_PAGES, echeance: c.debut + BUDGET_RECHERCHE_MS,
      maintenant: () => Date.now(),
    }, LECTURE_ACHATS)
  } catch (e) {
    if (e instanceof ErreurDePage) {
      const erreur = erreurPlateforme("recherche des flux", e.reponse)
      console.error(`[plateforme-agreee] lister_achats : la plateforme a répondu ${e.reponse.statut}`)
      return json({ error: erreur.message, acces_refuse: erreur.acces }, erreur.statut)
    }
    console.error(`[plateforme-agreee] lister_achats : lecture interrompue (${(e as { name?: unknown })?.name ?? "?"})`)
    return json({ error: "La recherche des factures s'est interrompue : réessayez." }, 500)
  }
  // Ce qui est déjà au dossier, lu par lots d'identifiants : une lecture refusée ne laisse rien proposer.
  const recus = new Set<string>()
  const ids = recherche.flux.map((f) => f.id)
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await c.admin.from("pieces").select("flux_id")
      .eq("dossier_id", c.dossierId).eq("flux_hote", hote).in("flux_id", ids.slice(i, i + 50)).limit(50)
    if (error) return json({ error: `Les factures déjà reçues n'ont pas pu être lues (${citationDeLErreur(error)}).` }, 503)
    for (const p of (data ?? []) as { flux_id: string | null }[]) if (p.flux_id) recus.add(p.flux_id)
  }
  console.log(`[plateforme-agreee] lister_achats : ${recherche.pages} page(s), ${recherche.flux.length} facture(s), ` +
    `${recherche.complete ? "complet" : "incomplet"}`)
  const e = recherche.ecartes
  return json({
    hote,
    version: connexion.updated_at,
    depuis,
    // Ni le nom ni la direction du flux (relecture adverse du 26/12/2026, B4RS-Q2 : « Taire le nom ») : la liste vient de la
    // plateforme avant que l'acheteur soit vérifié, et son nom est souvent celui d'un fichier qui nomme une personne.
    flux: recherche.flux.map(({ nom: _nom, direction: _direction, ...f }) => ({ ...f, deja_recue: recus.has(f.id) })),
    ecartes: { illisible: e.illisible, format: e.format, statut_inconnu: e.statut_inconnu, doublons: e.doublons },
    complete: recherche.complete,
    motif: recherche.motif,
    jusqua: recherche.jusqua,
  })
}

async function recevoirUnAchat(
  c: ContexteDeLaReception, connexion: ConnexionLue, hote: string, flowId: string, sirenDossier: string,
): Promise<Response> {
  const plateforme = c.ouvrir(connexion)
  const acces = await plateforme.jeton()
  if ("refus" in acces) return refusDuJetonDeLaReception(c.action, acces)
  const chemin = `/v1/flows/${encodeURIComponent(flowId)}`

  // Ce que la facture EST se relit chez la plateforme, jamais dans ce que le navigateur annonce. Un flux qui n'est pas une
  // facture d'ACHAT lisible se refuse sous les mêmes mots, qu'il soit une vente ou autre chose (B4-Q2).
  const meta = await plateforme.appelJson("GET", `${chemin}?docType=Metadata`)
  if (meta.statut === 404 && !meta.redirection) {
    return json({ error: "Cette facture n'existe plus chez la plateforme.", definitif: true, raison: "introuvable" }, 404)
  }
  if (meta.statut < 200 || meta.statut >= 300 || meta.redirection) {
    const e = erreurPlateforme("description du flux", meta)
    console.error(`[plateforme-agreee] recevoir_achat : description ${meta.statut}`)
    return json({ error: e.message, acces_refuse: e.acces }, e.statut)
  }
  const lu = fluxDeLaListe(meta.donnees)
  if ("ecarte" in lu || lu.flux.id !== flowId || lu.flux.sens !== "achat") {
    return json({ error: "La plateforme ne décrit pas ce flux comme une facture d'achat qu'on sait lire.", definitif: true, raison: "pas_un_achat" }, 422)
  }
  if (lu.flux.etat !== "pret") {
    return json({
      error: lu.flux.etat === "en_attente"
        ? "La plateforme n'a pas fini de traiter cette facture : elle reviendra à une prochaine relève."
        : "La plateforme a rejeté cette facture : elle ne se reçoit pas.",
      definitif: lu.flux.etat === "en_erreur",
      raison: lu.flux.etat,
    }, 409)
  }
  if (lu.flux.syntaxe === "Factur-X") return json({ hote, flowId, issue: "au_cabinet", raison: "factur_x" })

  const original = await plateforme.fichier(`${chemin}?docType=Original`)
  if (original.redirectionRefusee) {
    console.error(`[plateforme-agreee] recevoir_achat : redirection refusée (${original.statut})`)
    return json({ error: "La plateforme renvoie ce document vers une adresse que la fonction ne suit pas.", raison: "redirection" }, 502)
  }
  if (original.tropLourd) {
    return json({
      error: `Ce document dépasse ${MAX_FICHIER_OCTETS / (1024 * 1024)} Mo : récupérez-le sur la plateforme.`,
      definitif: true, raison: "trop_lourd",
    }, 413)
  }
  if (!original.octets) {
    if (original.statut === 404) {
      return json({ error: "La plateforme ne rend pas l'original de cette facture.", definitif: true, raison: "introuvable" }, 404)
    }
    const e = erreurPlateforme("original", { statut: original.statut, donnees: null, redirection: false })
    console.error(`[plateforme-agreee] recevoir_achat : document ${original.statut}`)
    return json({ error: e.message, acces_refuse: e.acces }, e.statut)
  }
  if (natureFichier(original.octets) !== "xml") {
    return json({ error: "L'original rendu n'est pas un XML comme son format l'annonce.", definitif: true, raison: "format_inattendu" }, 422)
  }
  let xml: string
  try {
    xml = new TextDecoder("utf-8", { fatal: true }).decode(original.octets)
  } catch {
    return json({ hote, flowId, issue: "au_cabinet", raison: "illisible" })
  }
  // L'acheteur DOIT être le dossier : une autre entreprise ne s'écrit pas, et la réponse ne la nomme pas.
  const acheteur = acheteurDeLaFacture(xml)
  const concordance = concordanceDeLAcheteur(acheteur, sirenDossier)
  if (concordance === "autre") return json({ hote, flowId, issue: "autre_entreprise" })
  if ("refus" in acheteur) return json({ hote, flowId, issue: "au_cabinet", raison: "illisible" })
  if (concordance === "inconnue") return json({ hote, flowId, issue: "au_cabinet", raison: "sans_acheteur" })
  if (acheteur.syntaxe !== lu.flux.syntaxe) return json({ hote, flowId, issue: "au_cabinet", raison: "syntaxe" })

  const empreinte = await empreinteDe(original.octets)
  for (const table of ["pieces", "documents_divers"]) {
    const { data, error } = await c.admin.from(table).select("id").eq("dossier_id", c.dossierId).eq("storage_hash", empreinte).limit(1)
    if (error) return json({ error: `Les fichiers déjà au dossier n'ont pas pu être lus (${citationDeLErreur(error)}).` }, 503)
    if (Array.isArray(data) && data.length > 0) return json({ hote, flowId, issue: "doublon" })
  }

  // La version lisible : indisponible pour de bon (introuvable, trop lourde, pas un PDF), la pièce entre sans elle, comme à
  // l'import du cabinet ; indisponible pour l'instant, la facture attend la relève suivante.
  let lisible: Uint8Array | null = null
  const versionLisible = await plateforme.fichier(`${chemin}?docType=ReadableView`)
  if (versionLisible.octets) {
    if (natureFichier(versionLisible.octets) === "pdf") lisible = versionLisible.octets
  } else if (versionLisible.redirectionRefusee) {
    console.error(`[plateforme-agreee] recevoir_achat : redirection refusée (${versionLisible.statut})`)
    return json({ error: "La plateforme renvoie ce document vers une adresse que la fonction ne suit pas.", raison: "redirection" }, 502)
  } else if (!versionLisible.tropLourd && versionLisible.statut !== 404) {
    const e = erreurPlateforme("version lisible", { statut: versionLisible.statut, donnees: null, redirection: false })
    console.error(`[plateforme-agreee] recevoir_achat : version lisible ${versionLisible.statut}`)
    return json({ error: e.message, acces_refuse: e.acces }, e.statut)
  }

  // Les fichiers, puis la pièce, à la clé secrète. Un original XML se dépose en TEXTE (servi sous un type XML, il pourrait
  // porter du script) ; le type est porté par le Blob, que le SDK lit.
  const base = (lu.flux.nom ?? `facture ${flowId}`).trim()
  const nomFichier = base.toLowerCase().endsWith(".xml") ? base : `${base}.xml`
  const horodatage = Date.now()
  // La clé ne porte pas le nom du flux (PATIENT-Q2 (A), bloc cleDuFichier) : l'extension suit le type du dépôt.
  const cheminOriginal = cleDuFichierDepose(c.dossierId, horodatage, "text/plain")
  const cheminLisible = lisible ? cleDuFichierDepose(c.dossierId, horodatage, "application/pdf") : null
  const { error: erreurOriginal } = await c.admin.storage.from("pieces").upload(cheminOriginal, new Blob([new Uint8Array(original.octets)], { type: "text/plain; charset=utf-8" }), { upsert: false })
  if (erreurOriginal) {
    // L'original a pu être écrit sans que la réponse revienne : retiré sur un échec passager (voir echecPassagerDuStockage).
    const restes = echecPassagerDuStockage(erreurOriginal) ? await retirerDeposes(c.admin, [cheminOriginal]) : 0
    const laisse = restes === 0 ? "" : " Le fichier envoyé n'a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne."
    return json({ error: `La facture n'a pas pu être déposée (${citationDeLErreur(erreurOriginal)}).${laisse}`, fichiers_laisses: restes }, 500)
  }
  if (lisible && cheminLisible) {
    const { error } = await c.admin.storage.from("pieces").upload(cheminLisible, new Blob([new Uint8Array(lisible)], { type: "application/pdf" }), { upsert: false })
    if (error) {
      // Aucune pièce n'est encore écrite : l'original déposé repart, et la version lisible avec lui quand l'échec est passager
      // (elle a pu être écrite), le retrait vérifié ; ce qui reste se compte et se dit.
      const restes = await retirerDeposes(c.admin, echecPassagerDuStockage(error) ? [cheminOriginal, cheminLisible] : [cheminOriginal])
      const laisse = restes === 0 ? "" : restes === 1
        ? " Un fichier envoyé n'a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne."
        : " Les fichiers envoyés n'ont pas pu être retirés : ils restent dans le dossier, sans pièce qui les désigne."
      return json({ error: `Sa version lisible n'a pas pu être déposée (${citationDeLErreur(error)}).${laisse}`, fichiers_laisses: restes }, 500)
    }
  }
  const fichiers = cheminLisible ? [cheminOriginal, cheminLisible] : [cheminOriginal]
  const { data: piece, error: erreurPiece } = await c.admin.from("pieces").insert({
    dossier_id: c.dossierId,
    uploaded_by: c.utilisateur,
    source: "plateforme",
    storage_path: cheminOriginal,
    storage_hash: empreinte,
    nom_fichier: nomFichier,
    lisible_path: cheminLisible,
    flux_hote: hote,
    flux_id: flowId,
    type_piece: "achat",
    statut: "a_valider",
    confiance: "basse",
  }).select("id").single()
  if (erreurPiece || !piece) {
    // LES FICHIERS NE REPARTENT QUE SUR UN REFUS RENDU PAR LA BASE (DEPOT-EDGE-Q1 (A), 01/12/2026 ; le bloc retraitDuDepot, la
    // règle des écrans). Sans réponse (une coupure, un délai, une erreur sans code, rien de rendu), la pièce a pu être écrite :
    // retirer ses fichiers la laisserait sans fichier. Ils restent, comptés au journal, et la réponse le dit. Rien ne se perd
    // ni ne se double : à la relève suivante, une pièce écrite se reconnaît à son flux (« déjà reçue ») ou à son empreinte
    // (« doublon »), et une pièce qui ne l'a pas été s'écrit cette fois, sous un autre chemin.
    if (!refusRenduParLaBase(erreurPiece)) {
      console.error(`[plateforme-agreee] recevoir_achat : la base n'a pas répondu, ${fichiers.length} fichier(s) déposé(s) laissé(s)`)
      return json({
        error: "La base n'a pas répondu : on ne sait pas si la pièce a été enregistrée, et ses fichiers n'ont pas été retirés. Une nouvelle relève reconnaît une facture déjà reçue.",
        incertaine: true,
      }, 503)
    }
    // Refusée, la pièce n'est pas écrite : rien ne pointe sur les fichiers déposés, ils repartent — et ce qui reste se dit.
    const restes = await retirerDeposes(c.admin, fichiers)
    if (erreurPiece?.code === "23505" && /pieces_flux_unique/.test(erreurPiece.message ?? "")) {
      return json({ hote, flowId, issue: "deja_recue", ...(restes > 0 ? { fichiers_laisses: restes } : {}) })
    }
    if (EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE && restes === 0 && erreurPiece?.code === "23505"
      && /"pieces_empreinte_unique_au_dossier"/.test(erreurPiece.message ?? "")) {
      return json({ hote, flowId, issue: "doublon" })
    }
    const laisses = restes === 0 ? "" : restes === 1
      ? " Le fichier envoyé n'a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne."
      : " Les fichiers envoyés n'ont pas pu être retirés : ils restent dans le dossier, sans pièce qui les désigne."
    return json({ error: `La pièce n'a pas pu être enregistrée (${erreurPiece ? citationDeLErreur(erreurPiece) : "rien de rendu"}).${laisses}`, fichiers_laisses: restes }, 500)
  }
  if (lisible) console.log("[plateforme-agreee] recevoir_achat : reçue")
  else console.log("[plateforme-agreee] recevoir_achat : reçue, sans version lisible")
  return json({ hote, flowId, issue: "recue", piece_id: (piece as { id: string }).id, sans_lisible: lisible === null })
}
// ── FIN RÉCEPTION PAR LE CLIENT ──────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT DEUX FACTEURS ──────────────────────────────────────────────────────────────────────────────────────────────
// La double authentification exigée d'un compte (C7, second temps ; migration `deux_facteurs_exiges`, PRÉPARÉE). Une
// fonction qui lit avec la clé secrète contourne la RLS et la pré-requête de PostgREST : elle refuse donc elle-même, en
// 403 et avant toute dépense, un jeton `aal1` d'un compte que le cabinet a exigé, et tout jeton émis avant le retrait du
// second facteur du compte (l'appareil perdu, `aal2` compris). La base le dit, lue au jeton de l'appelant
// (`deux_facteurs_satisfaits`, que la pré-requête laisse passer) ; une réponse illisible rend 503 (le côté fermé). Le
// drapeau reste baissé tant que la migration n'est pas en base : la fonction SQL n'existerait pas, et chaque appel
// tomberait en 503. Bloc identique dans chaque fonction qui agit pour un compte (edgeFunctionsDeuxFacteurs.test.ts).
const DEUX_FACTEURS_EXIGES_EN_BASE = false

interface AppelantDesDeuxFacteurs {
  rpc: (fonction: "deux_facteurs_satisfaits") => PromiseLike<{ data: unknown; error: unknown }>
}

async function refusDesDeuxFacteurs(appelant: AppelantDesDeuxFacteurs): Promise<Response | null> {
  if (!DEUX_FACTEURS_EXIGES_EN_BASE) return null
  let satisfaite: unknown = null
  try {
    const { data, error } = await appelant.rpc("deux_facteurs_satisfaits")
    satisfaite = error ? null : data
  } catch {
    satisfaite = null
  }
  if (satisfaite === true) return null
  if (satisfaite === false) {
    return json({
      error: "Cette session ne satisfait pas la double authentification de ce compte : donner le code de l'application d'authentification, ou se reconnecter si le second facteur a été retiré, avant de recommencer.",
    }, 403)
  }
  return json({ error: "La double authentification de ce compte n'a pas pu être vérifiée : recommencer dans un instant." }, 503)
}
// ── FIN DEUX FACTEURS ────────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT OPTION DU CABINET ──────────────────────────────────────────────────────────────────────────────────────────
// Les modules du cabinet (conception 56, § 3.2, étage 2 ; OPT5). Une fonction rangée sous un module optionnel
// (src/lib/modulesDuCabinet.ts, `MODULE_DE_LA_FONCTION`) le refuse en 403 quand le cabinet DU DOSSIER ne l'a pas ouvert,
// AVANT toute dépense et toute écriture, et APRÈS le contrôle de son appelant : un appelant qui n'est pas admis au dossier
// garde la réponse d'hier, qui ne dit pas si le dossier existe. Les modules se lisent au jeton de l'APPELANT, par
// `modules_ouverts_du_dossier` (migration `options_des_cabinets`, security definer : le cabinet du dossier et ses accès
// client) ; une réponse illisible, d'une autre forme, ou un module inconnu rend 503 — le côté fermé, comme les droits. Le
// socle ne lit rien. La liste et les mots sont ceux de modulesDuCabinet.ts ; bloc identique dans chaque fonction qui le
// porte, gardé par optionDuCabinetCopie.test.ts, joué en HTTP par edgeFunctionsOptionDuCabinet.test.ts.
const MODULES_DU_CABINET = [
  "tenue", "facturation", "facture_electronique", "assurance_maladie", "espace_client", "assistant", "honoraires",
  "connexion_bancaire",
] as const
type ModuleDuCabinet = typeof MODULES_DU_CABINET[number]
const REFUS_DU_MODULE_FERME = "Ce module n’est pas ouvert au cabinet de ce dossier."
const REFUS_DES_OPTIONS_ILLISIBLES = "Les options du cabinet de ce dossier n’ont pas pu être lues."

interface AppelantDesOptions {
  rpc: (fonction: "modules_ouverts_du_dossier", args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }>
}

/** Les modules ouverts tels que la base les rend — des textes de la liste fermée, chacun une fois —, sinon nul. */
function modulesOuvertsLus(valeur: unknown): ModuleDuCabinet[] | null {
  if (!Array.isArray(valeur)) return null
  const connus: readonly string[] = MODULES_DU_CABINET
  if (!valeur.every((v): v is ModuleDuCabinet => typeof v === "string" && connus.includes(v))) return null
  if (new Set(valeur).size !== valeur.length) return null
  return valeur
}

/** Le refus du module que cet appel exige, ou nul : rien n'est lu pour le socle. */
async function refusDuModule(
  appelant: AppelantDesOptions, dossierId: string, module: ModuleDuCabinet | "socle",
): Promise<{ statut: 403 | 503; error: string } | null> {
  if (module === "socle") return null
  let ouverts: ModuleDuCabinet[] | null = null
  try {
    const { data, error } = await appelant.rpc("modules_ouverts_du_dossier", { p_dossier_id: dossierId })
    ouverts = error ? null : modulesOuvertsLus(data)
  } catch {
    ouverts = null
  }
  if (ouverts === null) return { statut: 503, error: REFUS_DES_OPTIONS_ILLISIBLES }
  return ouverts.includes(module) ? null : { statut: 403, error: REFUS_DU_MODULE_FERME }
}
// ── FIN OPTION DU CABINET ────────────────────────────────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  const debut = Date.now()
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405)
  }

  const authHeader = req.headers.get("Authorization")
  if (!authHeader) {
    return json({ error: "Non authentifié." }, 401)
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!
  const clePublique = cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"))
  const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))

  const supabaseAsCaller = createClient(supabaseUrl, clePublique, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: callerData, error: callerError } = await supabaseAsCaller.auth.getUser()
  if (callerError || !callerData?.user) {
    return json({ error: "Non authentifié." }, 401)
  }
  // La double authentification exigée (bloc DEUX FACTEURS) : refusée avant toute autre lecture.
  const refusDeuxFacteurs = await refusDesDeuxFacteurs(supabaseAsCaller)
  if (refusDeuxFacteurs) return refusDeuxFacteurs
  const utilisateur: string = callerData.user.id

  const admin = createClient(supabaseUrl, cleSecrete)

  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return json({ error: "Corps de requête invalide." }, 400)
  }
  const action = typeof payload?.action === "string" ? payload.action : ""
  const parLaReception = Object.hasOwn(RECEPTION_PAR_LE_CLIENT, action)
  if (!ACTIONS.includes(action) && !parLaReception) {
    return json({ error: `Action inconnue (attendu : ${[...ACTIONS, ...Object.keys(RECEPTION_PAR_LE_CLIENT)].join(", ")}).` }, 400)
  }
  // En minuscules : la base compare un uuid sans égard à la casse, mais un chemin du stockage est un TEXTE. Le premier segment
  // d'un fichier déposé ici (`recevoir_achat`) doit être le dossier tel que la base l'écrit : sous « ABCD… », la suppression
  // du dossier, qui liste « abcd…/ », le laisserait en place (relecture de sécurité de B4r, 12/11/2026).
  const dossierId = typeof payload.dossierId === "string" ? payload.dossierId.trim().toLowerCase() : ""
  if (!UUID.test(dossierId)) return json({ error: "dossierId est requis." }, 400)

  // Les droits de l'appelant, avec SON jeton : rien n'est lu de la connexion, et rien ne part chez la plateforme, avant
  // eux. Sans le droit que l'action exige, la réponse d'avant l'espace client, mot pour mot : elle ne dit pas si le
  // dossier existe.
  const lus = await droitsDeLAppelant(supabaseAsCaller, dossierId)
  if ("illisible" in lus) {
    return json({ error: `L'accès à ce dossier n'a pas pu être vérifié (${lus.illisible}).` }, 503)
  }
  // La plateforme d'une connexion lue, ouverte pour la durée de l'appel : le SEUL accès au réseau de la fonction, que la
  // réception par le client emprunte. Rien ne s'ouvre ici.
  const plateformeDe = (connexion: ConnexionLue) => clientPlateforme(connexion, (url, init) => fetch(url, init), {
    delaiMs: DELAI_APPEL_MS, maxJson: MAX_JSON_OCTETS, maxFichier: MAX_FICHIER_OCTETS, maxRedirections: MAX_REDIRECTIONS,
    echeance: debut + MUR_DU_RESEAU_MS,
  })
  // La réception par l'accès « Achats » (bloc RÉCEPTION PAR LE CLIENT) a sa porte, la case « Achats », lue avant tout le reste.
  if (parLaReception) {
    return await receptionParLeClient({
      action, payload, dossierId, utilisateur, cabinet: lus.droits.cabinet, appelant: supabaseAsCaller, admin, debut, ouvrir: plateformeDe,
    })
  }
  if (!actionPermise(QUI_PEUT_QUOI, action, lus.droits)) return json({ error: "Dossier introuvable." }, 404)
  // Le module « Facture électronique » du cabinet du dossier (bloc OPTION DU CABINET) : après l'appelant, avant toute
  // lecture de la connexion et tout appel à la plateforme. La réception par l'accès « Achats » le juge dans son bloc.
  const refusModule = await refusDuModule(supabaseAsCaller, dossierId, "facture_electronique")
  if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

  const { data: lue, error: erreurLecture } = await admin
    .from("connexions_plateformes").select(COLONNES_LUES).eq("dossier_id", dossierId).maybeSingle()
  // « Aucune plateforme configurée » est une AFFIRMATION : une lecture refusée ne doit pas la produire.
  if (erreurLecture) {
    return json({ error: `La connexion à la plateforme n'a pas pu être lue (${citationDeLErreur(erreurLecture)}).` }, 503)
  }
  const connexion = (lue ?? null) as ConnexionLue | null

  if (action === "statut") {
    return json({ connexion: vuePublique(connexion) })
  }

  if (action === "retirer") {
    if (!connexion) return json({ ok: true })
    const { error } = await admin.from("connexions_plateformes").delete().eq("dossier_id", dossierId)
    if (error) return json({ error: `La connexion n'a pas pu être retirée (${citationDeLErreur(error)}).` }, 500)
    return json({ ok: true })
  }

  if (action === "enregistrer") {
    const saisie = saisieDeConnexion(payload, connexion)
    if ("refus" in saisie) return json({ error: saisie.refus }, 400)
    // L'auteur (B4RS-Q1) : le cabinet du dossier atteste, sous SA session, la configuration qu'il vient d'écrire — la base
    // juge qui il est, et efface l'auteur à toute écriture. Un accès client n'atteste rien : sa configuration reste à personne,
    // et la réception par le client y est refusée. Une attestation qui échoue laisse la connexion écrite, sans auteur : dit.
    const enregistree = async (ecrite: ConnexionLue): Promise<Response> => {
      if (!AUTEUR_DES_CONNEXIONS_EN_BASE || !lus.droits.cabinet) return json({ connexion: vuePublique(ecrite) })
      const { data: attesteeLe, error: erreurAttestation } = await supabaseAsCaller
        .rpc("attester_connexion_plateforme", { p_dossier_id: dossierId, p_version: ecrite.updated_at })
      if (erreurAttestation || typeof attesteeLe !== "string") {
        return json({
          connexion: vuePublique(ecrite),
          avertissement: "La connexion est enregistrée, mais la base ne l'a pas notée écrite par le cabinet : la relève " +
            "depuis l'espace client y reste fermée. Enregistrez-la de nouveau.",
        })
      }
      return json({ connexion: vuePublique({ ...ecrite, ecrite_par: utilisateur, ecrite_le: attesteeLe }) })
    }
    if (connexion) {
      const { data, error } = await admin.from("connexions_plateformes")
        .update({
          ...saisie.valeurs,
          updated_at: new Date().toISOString(),
          ...(saisie.reinitialiser
            ? { recherche_depuis: null, derniere_recuperation: null, cycle_vie_depuis: null, cycle_vie_lu_le: null }
            : {}),
        })
        .eq("dossier_id", dossierId).select(COLONNES_LUES).maybeSingle()
      if (error) return json({ error: `La connexion n'a pas pu être enregistrée (${citationDeLErreur(error)}).` }, 500)
      if (!data) return json({ error: "La connexion a été retirée entre-temps : la page est à recharger." }, 409)
      return await enregistree(data as ConnexionLue)
    }
    const { data, error } = await admin.from("connexions_plateformes")
      .insert({ dossier_id: dossierId, ...saisie.valeurs, created_by: utilisateur })
      .select(COLONNES_LUES).maybeSingle()
    if (error?.code === "23505") {
      return json({ error: "Une connexion vient d'être enregistrée pour ce dossier : la page est à recharger." }, 409)
    }
    if (error) return json({ error: `La connexion n'a pas pu être enregistrée (${citationDeLErreur(error)}).` }, 500)
    if (!data) return json({ connexion: vuePublique(null) })
    return await enregistree(data as ConnexionLue)
  }

  // Les huit dernières actions supposent une connexion.
  if (!connexion) return json({ error: "Aucune plateforme n'est configurée pour ce dossier." }, 409)
  const hote = new URL(connexion.url_flux).hostname
  // Une configuration modifiée entre la liste et l'import désigne peut-être une autre plateforme ou une autre
  // entreprise : un flux listé chez l'une ne se télécharge pas chez l'autre, et son point de reprise ne vaut pas pour
  // elle. Une facture ne part pas non plus chez une autre plateforme que celle que l'écran montrait.
  const versionPerimee = (action === "telecharger" || action === "retenir" || action === "repartir" || action === "deposer") &&
    payload.version !== connexion.updated_at
  if (versionPerimee) {
    return json({ error: "La connexion à la plateforme a changé entre-temps : relancez la récupération.", perimee: true }, 409)
  }

  if (action === "repartir") {
    // Le seul chemin qui RECULE le point de reprise, et il ne touche que lui : la date de la dernière récupération reste
    // ce qu'elle est, et la connexion garde sa version — ce n'est pas une autre configuration.
    const { data, error } = await admin.from("connexions_plateformes")
      .update({ recherche_depuis: null })
      .eq("dossier_id", dossierId).eq("updated_at", connexion.updated_at).select("dossier_id").maybeSingle()
    if (error) return json({ error: `Le point de reprise n'a pas pu être remis au début (${citationDeLErreur(error)}).` }, 500)
    if (!data) return json({ error: "La connexion à la plateforme a changé entre-temps : relancez la récupération.", perimee: true }, 409)
    return json({ recherche_depuis: null })
  }

  if (action === "retenir") {
    const retenu = curseurRetenu(connexion.recherche_depuis, payload.jusqua ?? null, Date.now())
    if ("refus" in retenu) return json({ error: retenu.refus }, 400)
    const derniereRecuperation = new Date().toISOString()
    const { data, error } = await admin.from("connexions_plateformes")
      .update({ recherche_depuis: retenu.curseur, derniere_recuperation: derniereRecuperation })
      .eq("dossier_id", dossierId).eq("updated_at", connexion.updated_at).select("dossier_id").maybeSingle()
    if (error) return json({ error: `Le point de reprise n'a pas pu être enregistré (${citationDeLErreur(error)}).` }, 500)
    if (!data) return json({ error: "La connexion à la plateforme a changé entre-temps : relancez la récupération.", perimee: true }, 409)
    return json({ recherche_depuis: retenu.curseur, derniere_recuperation: derniereRecuperation })
  }

  // La plateforme, ouverte pour la durée de l'appel : tout le réseau passe par ce client, et le jeton s'obtient une fois.
  const ouvrirPlateforme = () => plateformeDe(connexion)
  const refusDuJeton = (refus: { refus: string; identifiants: boolean; statut: number }) => {
    console.error(`[plateforme-agreee] ${action} : jeton refusé (${refus.statut})`)
    return json({ error: refus.refus, identifiants_refuses: refus.identifiants }, refus.statut === 0 ? 504 : 502)
  }

  if (action === "deposer") {
    const factureId = typeof payload.factureId === "string" ? payload.factureId.trim() : ""
    if (!UUID.test(factureId)) return json({ error: "factureId est requis." }, 400)

    // La facture, ses lignes, le statut de TVA du dossier et, pour un avoir, la facture qu'il corrige : relus ici, jamais
    // pris dans ce que le navigateur annonce. Ce qui empêche de la transmettre se dit AVANT tout appel à la plateforme.
    const { data: factureLue, error: erreurFacture } = await admin.from("factures_emises")
      .select(COLONNES_FACTURE).eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
    if (erreurFacture) return json({ error: `La facture n'a pas pu être lue (${citationDeLErreur(erreurFacture)}).` }, 503)
    if (!factureLue) return json({ error: "Facture introuvable." }, 404)
    const facture = factureLue as FactureEnBase & { facture_origine_id: string | null; superpdp_invoice_id: number | null }
    // Partie par l'ancien chemin de Super PDP, avant que chaque envoi ne laisse sa transmission : elle ne repart pas.
    if (facture.superpdp_invoice_id !== null) {
      return json({ error: "Cette facture a déjà été transmise par Super PDP.", deja: true }, 409)
    }
    // Les lignes, EN ENTIER (revue de sécurité du 12/12/2026) : PostgREST plafonne une lecture sans le dire, et une facture
    // déposée sans une partie de ses lignes ne se rattrape pas. Le compte exact le vérifie, sous un tri total.
    const { data: lignesLues, error: erreurLignes, count: lignesComptees } = await admin.from("facture_lignes")
      .select(COLONNES_DES_LIGNES, { count: "exact" }).eq("facture_id", factureId).order("ordre").order("id")
    if (erreurLignes) return json({ error: `Les lignes de la facture n'ont pas pu être lues (${citationDeLErreur(erreurLignes)}).` }, 503)
    if (!Array.isArray(lignesLues) || lignesComptees !== lignesLues.length) {
      return json({ error: "Les lignes de la facture ne se lisent pas en entier : elle n'a pas été déposée." }, 500)
    }
    const { data: dossierLu, error: erreurDossier } = await admin.from("dossiers")
      .select("statut_tva, article_exoneration, numero_tva_attribue").eq("id", dossierId).maybeSingle()
    if (erreurDossier || !dossierLu) {
      return json({ error: `Le statut de TVA du dossier n'a pas pu être lu (${erreurDossier ? citationDeLErreur(erreurDossier) : "dossier introuvable"}).` }, 503)
    }
    let origine: OrigineCii | null = null
    if (facture.type === "avoir" && facture.facture_origine_id) {
      const { data: origineLue, error: erreurOrigine } = await admin.from("factures_emises")
        .select("numero, date_emission").eq("id", facture.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()
      if (erreurOrigine) return json({ error: `La facture que l'avoir corrige n'a pas pu être lue (${citationDeLErreur(erreurOrigine)}).` }, 503)
      origine = origineLue ? { numero: origineLue.numero, date_emission: origineLue.date_emission } : null
    }
    const acompte = await acompteDeLaFacture(admin, dossierId, factureId, facture.type === "avoir" ? facture.facture_origine_id : null)
    if ("erreur" in acompte) return json({ error: acompte.erreur }, 503)
    const donnees = donneesDeLaFacture(facture, (lignesLues ?? []) as LigneCii[], dossierLu, origine, acompte, dateDeParis(Date.now()))
    const refus = refusEmission(donnees)
    if (refus.length > 0) return json({ error: `Cette facture ne peut pas être transmise telle quelle : ${refus.join(" ")}`, refus }, 422)
    const cii = factureCii(donnees)
    if (cii.xml === null) {
      return json({ error: `Cette facture ne peut pas être transmise telle quelle : ${cii.refus.join(" ")}`, refus: cii.refus }, 422)
    }
    const fichier = new TextEncoder().encode(cii.xml)
    const sha256 = await empreinteSha256(fichier)

    const plateforme = ouvrirPlateforme()
    const acces = await plateforme.jeton()
    if ("refus" in acces) return refusDuJeton(acces)

    // La transmission se RÉSERVE avant de partir : une seule active par facture, tous canaux confondus (index unique),
    // si bien que deux clics, deux onglets ou un envoi par Super PDP ne la transmettent pas deux fois. Son identifiant est
    // l'identifiant de suivi du dépôt : c'est lui qui retrouve le flux quand la réponse se perd. Elle garde le compte
    // qui l'a demandée, le cabinet ou le client (`cree_par`, étape P2) : posé ici, à la réservation, puisque la garde
    // de la table refuse qu'il change ensuite.
    const { data: reservee, error: erreurReservation } = await admin.from("transmissions_factures")
      .insert({
        dossier_id: dossierId, facture_id: factureId, canal: "plateforme", hote, sha256, cree_par: utilisateur,
      })
      .select(COLONNES_TRANSMISSION).maybeSingle()
    if (erreurReservation?.code === "23505") {
      return json({ error: "Cette facture a déjà une transmission en cours ou faite : suivez-la plutôt que de la renvoyer.", deja: true }, 409)
    }
    if (erreurReservation || !reservee) {
      // La garde de la table refuse (une facture refusée par son acheteur, rejetée, un avoir interne…) : un refus définitif, en 409
      // sous une phrase d'ici ; tout autre refus, en 500 sous son code. Jamais le texte de la base (règle du lot 4).
      const refus = refusDeLaReservation(erreurReservation)
      console.error(`[plateforme-agreee] deposer : transmission non réservée, ${refus.statut}`)
      return json({ error: refus.error }, refus.statut)
    }
    const transmission = reservee as TransmissionLue
    const depot = corpsDuDepot(
      { flowSyntax: SYNTAXE_DEPOSEE, name: nomDuFichier(facture.numero as string), sha256, trackingId: transmission.id },
      fichier, `jd-precompta-${crypto.randomUUID()}`)
    const reponseDepot = await plateforme.deposer("/v1/flows", depot.corps, depot.typeContenu)
    const issue = issueDuDepot(reponseDepot)
    console.log(`[plateforme-agreee] deposer : ${reponseDepot.statut}, ${issue.etat}`)
    const suivi = issue.etat === "depose"
      ? { etat: issue.etat, flux_id: issue.fluxId, detail: issue.detail }
      : issue.etat === "echec" ? { etat: issue.etat, detail: issue.detail } : { detail: issue.detail }
    const { data: apres, error: erreurSuivi } = await admin.from("transmissions_factures")
      .update(suivi).eq("id", transmission.id).eq("etat", "envoi").select(COLONNES_TRANSMISSION).maybeSingle()
    if (erreurSuivi || !apres) {
      console.error(`[plateforme-agreee] deposer : issue non enregistrée (${reponseDepot.statut}, ${issue.etat})`)
      // Ce que la réponse a appris se dit tel quel — jamais « partie » sur un refus — ; la transmission, elle, reste
      // « envoi » en base, et c'est « Suivre » qui la tranchera.
      const constat = issue.etat === "depose"
        ? "La plateforme a reçu la facture, mais ce dépôt n'a pas pu être enregistré : « Suivre » le retrouvera."
        : issue.etat === "echec"
        ? "La plateforme a refusé la facture, et ce refus n'a pas pu être enregistré : la facture pourra repartir après un « Suivre », passé un quart d'heure."
        : "La facture est peut-être partie, et l'issue de son dépôt n'a pas pu être enregistrée : « Suivre » dira si la plateforme l'a reçue."
      return json({ error: constat, transmission }, 500)
    }
    if (issue.etat === "echec") {
      const e = erreurPlateforme("dépôt de la facture", reponseDepot, "de dépôt des flux")
      return json({ error: e.message, acces_refuse: e.acces, transmission: apres }, e.statut)
    }
    return json({ transmission: apres })
  }

  if (action === "suivre") {
    const transmissionId = typeof payload.transmissionId === "string" ? payload.transmissionId.trim() : ""
    if (!UUID.test(transmissionId)) return json({ error: "transmissionId est requis." }, 400)
    const { data: transmissionLue, error: erreurTransmission } = await admin.from("transmissions_factures")
      .select(COLONNES_TRANSMISSION).eq("id", transmissionId).eq("dossier_id", dossierId).maybeSingle()
    if (erreurTransmission) return json({ error: `La transmission n'a pas pu être lue (${citationDeLErreur(erreurTransmission)}).` }, 503)
    if (!transmissionLue) return json({ error: "Transmission introuvable." }, 404)
    const transmission = transmissionLue as TransmissionLue
    if (transmission.canal !== "plateforme") {
      return json({ error: "Cette facture est partie par Super PDP : son suivi se fait depuis la facture." }, 409)
    }
    if (transmission.hote !== hote) {
      return json({ error: "Cette facture a été déposée chez une autre plateforme que celle que le dossier désigne aujourd'hui : son suivi ne se fait plus d'ici." }, 409)
    }
    if (transmission.etat !== "envoi" && transmission.etat !== "depose") return json({ transmission })

    const plateforme = ouvrirPlateforme()
    const acces = await plateforme.jeton()
    if ("refus" in acces) return refusDuJeton(acces)
    let constat: Constat
    if (transmission.etat === "envoi") {
      // L'issue du dépôt est inconnue : on le cherche par son identifiant de suivi.
      const recherche = await plateforme.appelJson("POST", "/v1/flows/search", { where: { trackingId: transmission.id }, limit: 10 })
      if (recherche.statut < 200 || recherche.statut >= 300 || recherche.redirection) {
        const e = erreurPlateforme("recherche du dépôt", recherche)
        console.error(`[plateforme-agreee] suivre : recherche ${recherche.statut}`)
        return json({ error: e.message, acces_refuse: e.acces }, e.statut)
      }
      constat = constatDeRecherche(recherche.donnees, transmission.id)
    } else {
      const description = await plateforme.appelJson("GET", `/v1/flows/${encodeURIComponent(transmission.flux_id ?? "")}?docType=Metadata`)
      if (description.statut === 404 && !description.redirection) {
        constat = { absent: true }
      } else if (description.statut < 200 || description.statut >= 300 || description.redirection) {
        const e = erreurPlateforme("description du flux", description)
        console.error(`[plateforme-agreee] suivre : description ${description.statut}`)
        return json({ error: e.message, acces_refuse: e.acces }, e.statut)
      } else {
        const accuse = accuseDuFlux(description.donnees)
        constat = accuse ? { accuse } : { indecis: "la plateforme décrit ce flux sans identifiant lisible" }
      }
    }
    const suite = suiteDuSuivi(transmission, constat, Date.now())
    if (!suite.maj) return json({ transmission, message: suite.message })
    // Seulement si personne ne l'a changée entre-temps : un dépôt encore en cours, ou un autre onglet, a pu la faire
    // avancer, et le déclencheur refuse de toute façon un retour en arrière.
    const { data: apres, error: erreurMaj } = await admin.from("transmissions_factures")
      .update(suite.maj).eq("id", transmission.id).eq("etat", transmission.etat).select(COLONNES_TRANSMISSION).maybeSingle()
    if (erreurMaj) return json({ error: `Le suivi n'a pas pu être enregistré (${citationDeLErreur(erreurMaj)}).` }, 500)
    if (!apres) return json({ error: "La transmission a changé entre-temps : rechargez la page.", perimee: true }, 409)
    console.log(`[plateforme-agreee] suivre : ${transmission.etat} → ${suite.maj.etat}`)
    return json({ transmission: apres, message: suite.message })
  }

  const plateforme = ouvrirPlateforme()
  const acces = await plateforme.jeton()
  if ("refus" in acces) return refusDuJeton(acces)

  if (action === "tester") {
    const sante = await plateforme.appelJson("GET", "/v1/healthcheck")
    if (sante.statut < 200 || sante.statut >= 300 || sante.redirection) {
      const e = erreurPlateforme("état du service", sante)
      console.error(`[plateforme-agreee] tester : santé ${sante.statut}`)
      return json({ error: e.message, acces_refuse: e.acces }, e.statut)
    }
    // Une recherche qui ne peut rien rendre — mise à jour après maintenant — éprouve les droits de lecture des flux
    // sans rien lire.
    const essai = await plateforme.appelJson("POST", "/v1/flows/search", {
      where: { flowType: TYPES_RECHERCHES, updatedAfter: isoMs(Date.now()) }, limit: 1,
    })
    const resultats = (essai.donnees as { results?: unknown } | null)?.results
    if (essai.statut < 200 || essai.statut >= 300 || essai.redirection || !Array.isArray(resultats)) {
      const e = essai.statut >= 200 && essai.statut < 300 && !essai.redirection
        ? { message: "La plateforme répond à la recherche des flux, mais pas sous la forme attendue (une liste « results »).", statut: 502, acces: false }
        : erreurPlateforme("recherche des flux", essai)
      console.error(`[plateforme-agreee] tester : recherche ${essai.statut}`)
      return json({ error: e.message, acces_refuse: e.acces }, e.statut)
    }
    console.log("[plateforme-agreee] tester : jeton, santé et recherche acceptés")
    return json({ ok: true })
  }

  if (action === "lister") {
    // Le point de reprise part sous la forme que montrent les plateformes — une date UTC en « …Z », à la milliseconde
    // (pyfrctc l'exige de Super PDP ; le curseur d'exemple de banqup porte « …T03:37:35.687Z ») : il est enregistré
    // tronqué à la milliseconde, donc rien ne se perd.
    const depuis = instantMs(connexion.recherche_depuis)
    let recherche: Recherche
    try {
      recherche = await rechercherFlux(async (demande) => {
        const corps = {
          where: { flowType: TYPES_RECHERCHES, ...(demande.updatedAfter ? { updatedAfter: demande.updatedAfter } : {}) },
          limit: TAILLE_PAGE,
          ...(demande.cursor ? { cursor: demande.cursor } : {}),
        }
        const r = await plateforme.appelJson("POST", "/v1/flows/search", corps)
        if (r.statut < 200 || r.statut >= 300 || r.redirection) throw new ErreurDePage(r)
        return (r.donnees ?? {}) as PageFlux
      }, depuis === null ? null : isoMs(depuis), {
        taillePage: TAILLE_PAGE, maxFlux: MAX_FLUX, maxPages: MAX_PAGES, echeance: debut + BUDGET_RECHERCHE_MS,
        maintenant: () => Date.now(),
      }, LECTURE_FACTURES)
    } catch (e) {
      if (e instanceof ErreurDePage) {
        const erreur = erreurPlateforme("recherche des flux", e.reponse)
        console.error(`[plateforme-agreee] lister : la plateforme a répondu ${e.reponse.statut}`)
        return json({ error: erreur.message, acces_refuse: erreur.acces }, erreur.statut)
      }
      console.error(`[plateforme-agreee] lister : lecture interrompue (${(e as { name?: unknown })?.name ?? "?"})`)
      return json({ error: "La recherche des factures s'est interrompue : réessayez." }, 500)
    }
    console.log(`[plateforme-agreee] lister : ${recherche.pages} page(s), ${recherche.flux.length} facture(s), ` +
      `${Object.values(recherche.ecartes).reduce((a, b) => a + b, 0)} écartée(s), ` +
      `${recherche.complete ? "complet" : "incomplet"}`)
    return json({
      hote,
      version: connexion.updated_at,
      depuis: connexion.recherche_depuis,
      flux: recherche.flux,
      ecartes: recherche.ecartes,
      complete: recherche.complete,
      motif: recherche.motif,
      jusqua: recherche.jusqua,
    })
  }

  if (action === "relever") {
    // Relire depuis le début : le point de reprise des statuts repart de rien, comme « repartir » pour les factures — un
    // statut déjà gardé est reconnu à son flux et ne s'écrit pas deux fois.
    const depuisLeDebut = payload.depuisLeDebut === true
    // Le SIREN du dossier ne sert qu'à dire qu'un statut concerne une autre entreprise : le rattachement compare celui que
    // chaque facture a FIGÉ à sa validation.
    const { data: dossierLu, error: erreurDossier } = await admin.from("dossiers")
      .select("siret").eq("id", dossierId).maybeSingle()
    if (erreurDossier || !dossierLu) {
      return json({ error: `Le dossier n'a pas pu être lu (${erreurDossier ? citationDeLErreur(erreurDossier) : "dossier introuvable"}).` }, 503)
    }
    const actuel = depuisLeDebut ? null : connexion.cycle_vie_depuis
    const depuis = instantMs(actuel)
    let releve: Releve
    try {
      releve = await releverStatuts({
        ...plateformeDuReleve(plateforme, TAILLE_PAGE),
        // Une économie, jamais une garantie : un flux qu'on ne sait pas déjà lu se lit, et la base le reconnaît (23505).
        dejaLus: async (fluxIds) => {
          const { data: lus, error, count } = await admin.from("statuts_factures_recus")
            .select("flux_id", { count: "exact" }).eq("dossier_id", dossierId).eq("hote", hote).in("flux_id", fluxIds)
          if (error || !lus || count !== lus.length) return null
          return new Set((lus as { flux_id: string }[]).map((l) => l.flux_id))
        },
        factureDuNumero: async (numero) => {
          const { data: trouvee, error } = await admin.from("factures_emises")
            .select("id, numero, statut, type, date_emission, emetteur_siret, facture_origine_id")
            .eq("dossier_id", dossierId).eq("numero", numero).maybeSingle()
          if (error) return { erreur: citationDeLErreur(error) }
          if (!trouvee) return { facture: null }
          // Le type transmis (386, 503) tient à la marque d'acompte de la facture, ou à celle de la facture qu'un avoir
          // corrige (`rattacherStatutRecu`, relecture FE2) : relues par la lecture gardée de l'acompte, celle du CII.
          const acompte = await acompteDeLaFacture(admin, dossierId, trouvee.id, trouvee.facture_origine_id)
          if ("erreur" in acompte) return { erreur: acompte.erreur }
          return {
            facture: {
              id: trouvee.id, numero: trouvee.numero, statut: trouvee.statut, type: trouvee.type, date_emission: trouvee.date_emission,
              emetteur_siret: trouvee.emetteur_siret, acompte: acompte.acompte,
              origine_acompte: trouvee.type === "avoir" ? acompte.origineAcompte : false,
            } as FacturePourStatutRecu,
          }
        },
        ecrire: async (ligne) => {
          const { error } = await admin.from("statuts_factures_recus")
            .insert({ ...ligne, dossier_id: dossierId, hote, lu_par: utilisateur })
          if (!error) return "ecrit"
          if (error.code === "23505") return "deja"
          // La garde du statut lu (23514, sa raison au mot près, confrontée à l'export par messagesDesErreursDesFonctions.test.ts)
          // se dit sous une phrase d'ici ; tout autre refus — une contrainte de la table, dont le message cite la ligne refusée,
          // les motifs et le commentaire de la plateforme compris — sous son code seul (la règle du lot 4, 25/12/2026).
          if (error.code === "23514" && error.message === REFUS_DU_STATUT_HORS_DE_SA_FACTURE) {
            return { refus: "Ce statut désigne une facture qui n'est pas validée dans ce dossier : il n'est pas gardé." }
          }
          if (error.code === "23514") return { refus: `La base refuse ce statut (${citationDeLErreur(error)}) : il n'est pas gardé.` }
          return { erreur: citationDeLErreur(error) }
        },
        maintenant: () => Date.now(),
      }, depuis === null ? null : isoMs(depuis), sirenDe(dossierLu.siret), {
        taillePage: TAILLE_PAGE, maxFlux: MAX_FLUX, maxPages: MAX_PAGES, echeanceRecherche: debut + BUDGET_RECHERCHE_STATUTS_MS,
        echeanceTelechargements: debut + BUDGET_TELECHARGEMENTS_STATUTS_MS, maxTelechargements: MAX_STATUTS,
        maxOctets: MAX_STATUT_OCTETS,
      })
    } catch (e) {
      if (e instanceof ErreurDePage) {
        const erreur = erreurPlateforme("recherche des statuts", e.reponse)
        console.error(`[plateforme-agreee] relever : la plateforme a répondu ${e.reponse.statut}`)
        return json({ error: erreur.message, acces_refuse: erreur.acces }, erreur.statut)
      }
      console.error(`[plateforme-agreee] relever : lecture interrompue (${(e as { name?: unknown })?.name ?? "?"})`)
      return json({ error: "La lecture des statuts s'est interrompue : réessayez." }, 500)
    }

    // Le point de reprise, borné comme celui des factures, sur la configuration lue ; les statuts gardés le restent, que
    // l'enregistrement du point réussisse ou non — le relevé suivant les reconnaîtra.
    const retenu = curseurRetenu(actuel, releve.jusqua, Date.now())
    let reprise = { depuis: connexion.cycle_vie_depuis, luLe: connexion.cycle_vie_lu_le, erreur: null as string | null }
    if ("refus" in retenu) {
      reprise = { ...reprise, erreur: retenu.refus }
    } else {
      const luLe = releve.complete ? new Date().toISOString() : null
      const { data: ecrite, error } = await admin.from("connexions_plateformes")
        .update({ cycle_vie_depuis: retenu.curseur, ...(luLe ? { cycle_vie_lu_le: luLe } : {}) })
        .eq("dossier_id", dossierId).eq("updated_at", connexion.updated_at).select("dossier_id").maybeSingle()
      if (error) {
        reprise = { ...reprise, erreur: `Le point de reprise des statuts n'a pas pu être enregistré (${citationDeLErreur(error)}) : la lecture suivante relira ces statuts, et les reconnaîtra.` }
      } else if (!ecrite) {
        reprise = { ...reprise, erreur: "La connexion à la plateforme a changé entre-temps : le point de reprise des statuts n'est pas enregistré." }
      } else {
        reprise = { depuis: retenu.curseur, luLe: luLe ?? reprise.luLe, erreur: null }
      }
    }
    const compte = compteDuReleve(releve)
    console.log(`[plateforme-agreee] relever : ${compte.pages} page(s), ${compte.gardes} gardé(s), ${compte.dejaLus} déjà ` +
      `lu(s), ${compte.ecartes} écarté(s), ${compte.echecs} en échec (${compte.codes}), ${compte.enAttente} en attente, ` +
      `${compte.reportes} reporté(s), ${releve.complete ? "complet" : "incomplet"}`)
    return json({
      hote,
      version: connexion.updated_at,
      depuis: actuel,
      issues: releve.issues,
      ecartes: releve.ecartes,
      en_attente: releve.en_attente,
      en_erreur: releve.en_erreur,
      reportes: releve.reportes,
      complete: releve.complete,
      motif: releve.motif,
      cycle_vie_depuis: reprise.depuis,
      cycle_vie_lu_le: reprise.luLe,
      erreur_reprise: reprise.erreur,
    })
  }

  // action === "telecharger"
  const flowId = typeof payload.flowId === "string" ? payload.flowId : ""
  if (!FLUX_DEMANDE.test(flowId)) return json({ error: "Identifiant de flux illisible." }, 400)
  const document = payload.document === "original" || payload.document === "lisible" ? payload.document : null
  if (!document) return json({ error: "Document inconnu (attendu : original ou lisible)." }, 400)
  const chemin = `/v1/flows/${encodeURIComponent(flowId)}`

  // Ce que la facture EST se relit chez la plateforme, jamais dans ce que le navigateur annonce : son type, son format
  // et son statut décident de ce qu'on télécharge et de la façon de le lire.
  const meta = await plateforme.appelJson("GET", `${chemin}?docType=Metadata`)
  if (meta.statut === 404 && !meta.redirection) {
    return json({ error: "Cette facture n'existe plus chez la plateforme.", definitif: true, raison: "introuvable" }, 404)
  }
  if (meta.statut < 200 || meta.statut >= 300 || meta.redirection) {
    const e = erreurPlateforme("description du flux", meta)
    console.error(`[plateforme-agreee] telecharger : description ${meta.statut}`)
    return json({ error: e.message, acces_refuse: e.acces }, e.statut)
  }
  const lu = fluxDeLaListe(meta.donnees)
  if ("ecarte" in lu || lu.flux.id !== flowId) {
    const raison = "ecarte" in lu ? lu.ecarte : "illisible"
    return json({ error: "La plateforme ne décrit pas ce flux comme une facture qu'on sait lire.", definitif: true, raison }, 422)
  }
  if (lu.flux.etat !== "pret") {
    return json({
      error: lu.flux.etat === "en_attente"
        ? "La plateforme n'a pas fini de traiter cette facture : elle reviendra à une prochaine récupération."
        : "La plateforme a rejeté cette facture : elle ne s'importe pas.",
      definitif: lu.flux.etat === "en_erreur",
      raison: lu.flux.etat,
    }, 409)
  }
  if (document === "lisible" && lu.flux.syntaxe === "Factur-X") {
    return json({ error: "Une facture Factur-X se lit telle quelle : elle n'a pas de version lisible à part." }, 400)
  }

  const telechargement = await plateforme.fichier(`${chemin}?docType=${document === "original" ? "Original" : "ReadableView"}`)
  if (telechargement.redirectionRefusee) {
    console.error(`[plateforme-agreee] telecharger : redirection refusée (${telechargement.statut})`)
    return json({ error: "La plateforme renvoie ce document vers une adresse que la fonction ne suit pas.", raison: "redirection" }, 502)
  }
  if (telechargement.tropLourd) {
    return json({
      error: `Ce document dépasse ${MAX_FICHIER_OCTETS / (1024 * 1024)} Mo : récupérez-le sur la plateforme.`,
      definitif: true, raison: "trop_lourd",
    }, 413)
  }
  if (!telechargement.octets) {
    if (telechargement.statut === 404) {
      return json({
        error: document === "original"
          ? "La plateforme ne rend pas l'original de cette facture."
          : "La plateforme ne rend pas de version lisible de cette facture.",
        definitif: true, raison: "introuvable",
      }, 404)
    }
    const e = erreurPlateforme(document === "original" ? "original" : "version lisible",
      { statut: telechargement.statut, donnees: null, redirection: false })
    console.error(`[plateforme-agreee] telecharger : document ${telechargement.statut}`)
    return json({ error: e.message, acces_refuse: e.acces }, e.statut)
  }
  const nature = natureFichier(telechargement.octets)
  const attendue = document === "lisible" || lu.flux.syntaxe === "Factur-X" ? "pdf" : "xml"
  if (nature !== attendue) {
    return json({
      error: document === "original"
        ? `L'original rendu n'est pas un ${attendue === "pdf" ? "PDF" : "XML"} comme son format l'annonce.`
        : "La version lisible rendue n'est pas un PDF.",
      definitif: true, raison: "format_inattendu",
    }, 422)
  }
  console.log(`[plateforme-agreee] telecharger : ${document}, ${telechargement.octets.length} octet(s)`)
  return json({
    hote,
    flux: lu.flux,
    document,
    nature,
    octets: telechargement.octets.length,
    contenu: base64De(telechargement.octets),
  })
})
