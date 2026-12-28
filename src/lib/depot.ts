import { supabase } from './supabase'
import {
  ACHAT_PAR_DEFAUT, fichierDejaPresent, hashFichier, orientationDe, pdfTropLourdPourEtreLu, textractPeutLire,
  type ExtractionResult,
} from './extraction'
import { issueDeLaLecture } from './lectureDesPieces'
import type { CibleCommentaire } from './commentaires'
import {
  cheminDuDepotDuClient, ENREGISTREMENT_INCERTAIN_AU_DEPOT, ENVOI_SANS_REPONSE_AU_DEPOT, ENVOI_SANS_REPONSE_RETIRE_AU_DEPOT, FICHIER_RESTE_AU_DEPOT,
  type FichierLaisse,
} from './orphelinDuDepot'
import { enregistrerTexteOcr } from './texteOcr'
import { montantsPourPiece } from './tauxChange'
import { messageErreur } from './messageErreur'
import { CONNEXION_COUPEE, DEPOT_SANS_CONNEXION, estUneCoupureDuReseau } from './coupureDuReseau'
import { ouvrirApercu } from './apercu'
import { refusRenduParLaBase, retirerEtVerifier, retirerLEnvoiSansReponse } from './stockage'
import { MESSAGE_D_UN_FICHIER_ILLISIBLE, preparerDepotDuPraticien } from './bornesStockage'
import { TYPE_D_UN_RELEVE_OFX_QIF } from './releveOfxQifDuPraticien'
import { fichierADeposer } from './pieceADeposer'
import { REFUS_D_UN_BORDEREAU_AU_CLIENT, REFUS_D_UN_BORDEREAU_LU_AU_CLIENT, type SorteDuRefusDUnBordereau } from './refusDesBordereaux'
import { lireAuDepot } from './lectureAuDepot'
import { REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU_AU_CLIENT } from './refusDesNumerosDeSecuriteSociale'
import { REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT } from './retourDuDepot'
import { confianceDeLExtraction } from './dateDeduite'
import { auteurDuDepot, CASE_DOSSIER_PREVUE, REFUS_VERIFICATION_DU_COMPTE_ECHOUEE, demandeDuDoublonAuDepot, doublonDuRendu } from './caseDossier'
import { EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE, FICHIER_DEJA_AU_DOSSIER, estLeDoublonDeLEmpreinte } from './empreinteUniqueAuDossier'

// LE DOUBLON AU DÉPÔT (B6b, conception 61, § 3.2, point 6). Sous la case « Dossier » (`CASE_DOSSIER_PREVUE`), le client ne
// demande plus le doublon en LISANT les pièces et les documents du dossier — une fois les lectures resserrées (B6c), un accès
// sans « Dossier » ne les lirait plus, et « aucune ligne » se lirait « nouveau fichier » —, mais à `doublon_au_depot`, qui ne
// rend qu'un booléen, pour tout accès client : l'empreinte du fichier seule, comme `fichierDejaPresent` aujourd'hui (le texte
// lu ne se compare pas ici : la lecture vient après, et coûte). Une erreur, un rendu qui n'est pas un booléen : la vérification
// LÈVE, comme `fichierDejaPresent` — jamais « pas de doublon » d'une réponse qu'on n'a pas lue. Baissé, la lecture d'hier.
async function fichierDejaAuDossier(dossierId: string, hash: string): Promise<boolean> {
  if (!CASE_DOSSIER_PREVUE) return fichierDejaPresent(dossierId, hash)
  const demande = demandeDuDoublonAuDepot(dossierId, hash, null)
  if ('refus' in demande) throw new Error(`Vérification des doublons impossible : ${demande.refus}`)
  const { data, error } = await supabase.rpc('doublon_au_depot', demande.demande)
  const rendu = doublonDuRendu(data, error)
  if ('erreur' in rendu) throw new Error(rendu.erreur)
  return rendu.doublon
}

// En cas de succès, la ligne créée est nommée : c'est ce qui permet à l'écran de proposer au client
// d'y ajouter une précision tout de suite, au seul moment où il sait encore pourquoi la dépense a été
// faite (voir lib/commentaires.ts). Sans elle, il faudrait deviner laquelle des lignes rechargées est
// la sienne — et sur deux photos de la même enseigne prises à une minute d'intervalle, c'est faux.
//
// `lectureNonAboutie` (relecture du 04/11/2026, D5) : la pièce est déposée, mais la lecture n'a pas rendu sa date ou son
// montant — ratée, incomplète, ou pas tentée sur un PDF de plus de 10 Mo. Le dépôt reste réussi (le fichier est au
// dossier, le cabinet le complétera), et l'écran le dit au lieu de le taire (`LECTURE_NON_ABOUTIE_CLIENT`). Absent d'un
// document rangé dans Documents : il n'a ni date ni montant à lire.
// `convertie` : la photo HEIC déposée a été convertie en JPEG avant l'envoi (lib/pieceADeposer.ts, drapeau
// `CONVERSION_HEIC_PREVUE`) — son nom d'origine, que l'écran dit (`avisDeConversion`).
// Ce que « Mes pièces » dit du jumeau d'un fichier en vol (depot-praticien#1) : jamais « déjà déposé », que l'original peut
// encore démentir.
export const JUMEAU_D_UN_FICHIER_EN_VOL = 'même contenu qu’un autre fichier de cet envoi : il ne part qu’une fois.'

export type ResultatDepot =
  | { statut: 'ok'; cible: CibleCommentaire; lectureNonAboutie?: true; convertie?: string }
  // `enVol` : le même contenu qu'un autre fichier de cet envoi, encore en cours (le registre `hashsEnVol`) — il ne part qu'une
  // fois, mais rien ne dit encore qu'il est au dossier : l'original peut échouer (depot-praticien#1, relecture adverse du
  // 26/12/2026). Absent : la base connaît déjà le fichier, il EST déposé.
  | { statut: 'doublon'; enVol?: true }
  // `bordereau` : un refus de bordereau de télétransmission (BOR6), sa sorte ; le message est alors la version SANS renvoi à
  // « Ma banque », le côté fermé, que l'écran qui a relu la case remplace (`refusDUnBordereauAuClient`, BOR6TQ1Q1-Q2 (A)).
  // `fichierLaisse` : la ligne n'a pas été écrite et le fichier déposé n'est pas parti (DEPOT-CLIENT-Q1) — `reste` quand la
  // base a refusé la ligne et que le stockage n'a pas rendu le fichier retiré, `incertain` quand la base n'a pas répondu (la
  // ligne a peut-être été écrite : le fichier n'est pas retiré), `envoi_sans_reponse` quand l'envoi au stockage est resté sans
  // réponse (le fichier a pu arriver, aucune pièce n'est tentée). Le message le dit (`FICHIER_RESTE_AU_DEPOT`,
  // `ENREGISTREMENT_INCERTAIN_AU_DEPOT`, `ENVOI_SANS_REPONSE_AU_DEPOT`).
  // `coupure` : la connexion s'est coupée pendant ce dépôt (le message le dit) ; l'écran d'un lot en tire l'avis qui dit combien
  // sont arrivés et que le lot se redépose sans doublon (`avisDeLaCoupure`, lib/retourDuDepot.ts).
  | { statut: 'erreur'; message: string; bordereau?: SorteDuRefusDUnBordereau; fichierLaisse?: FichierLaisse; coupure?: true }

// Dépose un seul fichier pour un dossier client : hash anti-doublon, upload storage, extraction
// automatique (sauf un relevé CSV, OFX ou QIF, classé direct en relevé bancaire), puis insertion en pieces ou
// documents_divers selon le résultat. Extrait de ClientUpload pour être partagé avec la prise de
// photo directe sur l'accueil (ClientHome) — un seul endroit à faire évoluer si le pipeline change,
// peu importe d'où vient le fichier (glisser-déposer, sélecteur, appareil photo).
//
// Comme dans ClientUpload, l'extraction se fait AVANT l'écriture en base, jamais en correction après
// coup : le client n'a pas le droit de modifier une pièce une fois déposée, donc le classement et les
// montants lus doivent être connus dès l'unique insertion.
//
// Pipeline volontairement jumeau de `importerFichierDossier` (lib/importFichiers.ts), qui fait la
// même chose côté cabinet : hash, anti-doublon, envoi, raccourci CSV, extraction, aiguillage
// Pièces/Documents. Les deux existent parce que les contrats diffèrent (le cabinet importe un lot et
// laisse remonter ses erreurs, le client dépose un fichier et reçoit un statut), mais toute
// correction apportée à l'un doit être portée à l'autre — c'est ainsi que le nettoyage de l'orphelin
// ci-dessous a manqué ici pendant un temps alors qu'il existait déjà là-bas. Et ce nettoyage, porté
// ici, ne retirait rien : sous la session du client, aucune policy du seau ne lui ouvrait la
// suppression, et le stockage rendait zéro objet sans erreur (relecture adverse de l'espace du
// praticien, 30/11/2026 ; DEPOT-CLIENT-Q1, la policy du déposant, préparée le 01/12/2026). Le jumeau
// du cabinet, lui, retire : `pieces_storage_delete` le lui ouvre.
//
// `hashsEnVol` est l'équivalent du `hashsConnus` du cabinet, mais il n'a pas le même rôle et ne peut
// pas avoir la même mécanique : le cabinet traite ses fichiers en série et n'y note un fichier
// qu'une fois écrit, alors que le client les dépose en parallèle (trois à la fois dans ClientUpload, et
// des lots lancés coup sur coup). Deux fichiers de contenu identique — le cas courant étant la même
// facture téléchargée deux fois depuis un portail fournisseur, « facture.pdf » et « facture (1).pdf »
// — passent donc tous deux la vérification en base avant que l'un ait écrit sa ligne, et repartent en
// double sans que rien ne les arrête : il n'y a pas d'index unique sur (dossier_id, storage_hash).
// Le paramètre est requis, et non optionnel avec un Set vide par défaut, pour qu'aucun appelant ne
// retombe dans ce trou sans l'avoir décidé.
//
// Ce Set note ce qui est EN VOL, jamais ce qui est écrit : l'empreinte y entre avant toute attente et
// en sort à la FIN du dépôt, réussi ou non. Réussi, la base fait foi dès que la ligne y est (le même
// fichier redéposé plus tard s'y heurte) ; raté, un nouvel essai doit rester possible. C'est ce qui
// permet à un écran de partager UN seul Set entre tous ses lots (un `useRef`), là où un Set neuf par
// lot laissait deux lots lancés coup sur coup déposer deux fois le même fichier (ligne 28.8).
export async function deposerFichier(dossierId: string, fichierChoisi: File, hashsEnVol: Set<string>): Promise<ResultatDepot> {
  // UNE PHOTO HEIC SE CONVERTIT EN JPEG AVANT TOUT LE RESTE (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts) : les bornes,
  // l'empreinte, la lecture, le nom et le fichier au stockage sont ceux du JPEG. Baissé, ou pour tout autre fichier, `file` est
  // le fichier choisi, à l'octet. Une conversion ratée rend la photo telle quelle, que les bornes refusent comme hier.
  const { fichier: file, convertie, refus: refusDeLaConversion } = await fichierADeposer(fichierChoisi)
  const siConvertie = convertie === null ? {} : { convertie: convertie.nomOriginal }
  // Le décodeur des photos HEIC qui n'a pas pu se charger (la connexion coupée) : dit comme tel, jamais « format non pris en charge ».
  // Une photo trop grande pour être convertie sur cet appareil : sa phrase, puis le remède du client, comme au refus du format.
  if (refusDeLaConversion) {
    return { statut: 'erreur', message: refusDeLaConversion.photoHeic ? `${refusDeLaConversion.message}, ${REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT}` : refusDeLaConversion.message }
  }
  // LES BORNES DU SEAU D'ABORD (ligne 22.6), avant toute lecture et tout envoi : le glisser-déposer de « Mes pièces » et
  // l'appareil photo (`image/*`) laissaient partir n'importe quel fichier, de n'importe quel poids. Le refus est dit au
  // client avec le poids et la borne ; le fichier part RÉÉTIQUETÉ du type que le seau admet (voir lib/bornesStockage.ts).
  // Le préparateur du PRATICIEN (PRAT-OFX-Q1 (A), 20/12/2026) : celui d'une pièce, et un relevé OFX ou QIF en plus, en texte brut
  // (lib/releveOfxQifDuPraticien.ts) — ce dépôt est celui de l'espace client seul ; le cabinet garde `preparerPiece`.
  const pret = await preparerDepotDuPraticien(file)
  // Un bordereau de télétransmission (BOR6) : refusé avant tout envoi, aux mots du client — ce dépôt est celui de l'espace
  // client seul (ClientUpload, ClientHome, ClientBanque).
  if ('refus' in pret) {
    return pret.refus.raison === 'bordereau'
      ? { statut: 'erreur', message: REFUS_D_UN_BORDEREAU_AU_CLIENT, bordereau: 'forme' }
      // Une photo HEIC : le refus de format, puis le remède que l'espace client offre seul, son bouton « Prendre une photo ».
      : { statut: 'erreur', message: pret.refus.photoHeic ? `${pret.refus.message}, ${REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT}` : pret.refus.message }
  }
  // L'empreinte relit le fichier entier : sa lecture peut lever comme celle des premiers octets (un fichier changé depuis son
  // choix, `NotReadableError`), et le dépôt rend alors son erreur au lieu de rejeter (relecture du 02/12/2026).
  const hash = await hashFichier(file).catch(() => null)
  if (hash === null) return { statut: 'erreur', message: MESSAGE_D_UN_FICHIER_ILLISIBLE }
  // Une photo convertie réserve AUSSI l'empreinte de son original : deux copies de la même photo HEIC dans un lot se heurtent
  // ainsi, même si leurs deux JPEG différaient d'un octet. La base, elle, ne connaît que l'empreinte du JPEG déposé.
  const empreinteDeLOriginal = convertie === null ? null : await hashFichier(convertie.original).catch(() => null)
  const reservees = empreinteDeLOriginal === null ? [hash] : [hash, empreinteDeLOriginal]
  // Ce `return` vient AVANT le `try` : l'empreinte appartient alors à un autre dépôt en vol, que le `finally` plus bas ne
  // doit surtout pas libérer à sa place.
  if (reservees.some((h) => hashsEnVol.has(h))) return { statut: 'doublon', enVol: true }
  // Réservation immédiate : aucun `await` entre le test et l'ajout, donc rien ne peut s'intercaler
  // (JavaScript est mono-thread). Elle est relâchée à la fin du dépôt, quelle qu'en soit l'issue : un fichier dont
  // l'envoi a raté serait sinon annoncé « déjà déposé » et ne repartirait jamais.
  for (const h of reservees) hashsEnVol.add(h)
  // Ce qu'est devenu le fichier déposé quand sa ligne n'a pas été écrite : posé par `enregistrer`, lu par le `catch` (un
  // objet, que le contrôle de flux du compilateur ne fige pas à sa valeur initiale). `doublonDeLaBase` : la base a refusé la
  // ligne au nom de l'empreinte unique au dossier (COURSES-BASE-Q1, la préparée n° 72) — un autre onglet a déposé le même
  // fichier entre la relecture et l'insertion ; le fichier retiré, le dépôt se dit « doublon », comme la relecture l'aurait dit.
  const issue: { fichierLaisse: FichierLaisse | null; doublonDeLaBase: boolean } = { fichierLaisse: null, doublonDeLaBase: false }

  try {
    if (await fichierDejaAuDossier(dossierId, hash)) return { statut: 'doublon' }

    // Un format que Textract ne lit pas n'est pas envoyé : il rendrait un 400 et l'on retomberait de
    // toute façon sur `ACHAT_PAR_DEFAUT` ci-dessous. Même issue, un aller-retour en moins — et
    // surtout la règle est désormais NOMMÉE (voir `textractPeutLire`) au lieu d'être un `.csv` écrit
    // en dur ici et dans `importFichiers.ts`, que la relecture n'avait pas hérité.
    // Un PDF de plus de 10 Mo non plus (relecture du 04/11/2026, D5) : la lecture le refuse, et l'envoyer coûtait dix
    // mégaoctets de plus pour un 400. L'écran l'a dit avant l'envoi (`conseilPdfTropLourd`) ; la pièce arrive sans rien de lu.
    // LA LECTURE AVANT LE STOCKAGE (BOR6, troisième partie, 27/11/2026) : une photo d'un bordereau de télétransmission, ou un
    // PDF numérisé, ne se reconnaît qu'à la lecture d'extract-piece (lib/lectureAuDepot.ts) ; lue après l'envoi, elle aurait
    // laissé le fichier au stockage. Reconnu, rien ne part ; une lecture ratée reste tolérée, la pièce arrive sans rien de lu.
    // Un relevé CSV, ou un relevé OFX ou QIF que les bornes ont reconnu (son type, le texte brut, n'est rendu que pour lui) : rangé
    // en relevé bancaire, sans lecture — Textract ne lit ni l'un ni l'autre ; l'onglet Banque du cabinet l'importe à son contenu.
    const estUnReleve = file.name.toLowerCase().endsWith('.csv') || pret.type === TYPE_D_UN_RELEVE_OFX_QIF
    let extraction: ExtractionResult | null = null
    // Le PDF se juge au type que les bornes ont décidé, sa signature comprise (relecture adverse du 12/12/2026) : un PDF sans
    // extension, que le navigateur laisse sans type, partait à la lecture au-delà de ses 10 Mo — quinze mégaoctets envoyés pour
    // un refus, et une pièce dite lue en vain.
    if (!estUnReleve && textractPeutLire(file.name) && !pdfTropLourdPourEtreLu({ name: file.name, size: file.size, type: pret.type })) {
      const lecture = await lireAuDepot(file, file.name)
      if (lecture.etat === 'bordereau') return { statut: 'erreur', message: REFUS_D_UN_BORDEREAU_LU_AU_CLIENT, bordereau: 'lecture' }
      // Un numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) : extract-piece n'a rien cité ni rendu, et rien ne part au stockage.
      if (lecture.etat === 'numero_de_securite_sociale') return { statut: 'erreur', message: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU_AU_CLIENT }
      extraction = lecture.etat === 'lue' ? lecture.extraction : null // best-effort : à compléter par le cabinet si ratée
    }

    // L'AUTEUR EXIGÉ (B6b) : sous la case « Dossier », une pièce du client porte le compte de sa session, jamais nul — sans
    // « Dossier », c'est par lui qu'il relira son dépôt, et B6c l'exigera en base. Lu AVANT l'envoi : sans session lisible,
    // rien ne part, aucun fichier ne reste. Baissé, l'auteur se lit après, et nul passe, comme hier.
    let auteurExige: string | null = null
    if (CASE_DOSSIER_PREVUE) {
      const { data: session, error: erreurDuCompte } = await supabase.auth.getUser()
      if (erreurDuCompte) return { statut: 'erreur', message: REFUS_VERIFICATION_DU_COMPTE_ECHOUEE }
      const auteur = auteurDuDepot(session.user?.id)
      if ('refus' in auteur) return { statut: 'erreur', message: auteur.refus }
      auteurExige = auteur.auteur
    }

    // CE QUI PEUT ENCORE ÉCHOUER SE FAIT AVANT L'ENVOI (relecture adverse du 12/12/2026) : le classement, et pour une pièce les
    // montants convertis en euros, qui lisent le cache des taux de change — illisible, il LÈVE. Calculés après l'envoi, ils
    // laissaient le fichier au stockage, ni retiré ni dit, et chaque nouvel essai en déposait un de plus.
    const orientation = estUnReleve ? null : extraction ? orientationDe(extraction.classification) : ACHAT_PAR_DEFAUT
    const montants = orientation !== null && orientation.destination !== 'documents'
      ? await montantsPourPiece(extraction ?? {}, extraction?.date_piece ?? null)
      : null

    const path = cheminDuDepotDuClient(dossierId, Date.now(), pret.type)
    const { error: uploadError } = await supabase.storage.from('pieces').upload(path, pret.corps)
    if (uploadError) {
      // UN ENVOI COUPÉ AU MILIEU (relecture adverse de l'import en lot, 12/12/2026) : le fichier a pu arriver sans que sa réponse
      // revienne ; aucune ligne n'est tentée, et rien ne le retire (jamais de retrait sur une issue inconnue). L'écran le dit.
      // DEPOT-PERDU (A), 14/12/2026 : le stockage se relit par le retrait vérifié ; le fichier arrivé est retiré, et c'est dit.
      if (estUneCoupureDuReseau(uploadError)) {
        if (await retirerLEnvoiSansReponse('pieces', path, 'depot', dossierId)) {
          return { statut: 'erreur', message: `${CONNEXION_COUPEE} ; ${ENVOI_SANS_REPONSE_RETIRE_AU_DEPOT}`, coupure: true }
        }
        issue.fichierLaisse = 'envoi_sans_reponse'
        console.error(`[depot] l'envoi de ${path} est resté sans réponse : le fichier a peut-être été reçu, sans pièce qui le désigne`)
      }
      throw uploadError
    }

    // Le fichier est dans le stockage mais rien ne pointe encore dessus : si la base REFUSE la ligne,
    // on le retire avant de remonter l'erreur ; sans cela il resterait orphelin, qu'aucun écran ne
    // montre, jusqu'à la suppression du dossier entier. Ce retrait n'existe sous la session du client
    // qu'avec la policy du déposant (DEPOT-CLIENT-Q1, préparée le 01/12/2026, pas appliquée) : son
    // propre fichier, dans un dossier dont il est membre, sous la forme du chemin ci-dessus, déposé
    // depuis moins d'un quart d'heure, qu'aucune ligne ne désigne. Sans elle, le stockage ne retire
    // rien et ne rend aucune erreur — l'écran le dit (`fichierLaisse`), comme avec elle s'il échoue.
    //
    // Deux règles, qui ne dépendent pas de la migration (aucun drapeau : le geste et sa lecture sont
    // les mêmes, seul le stockage répond autrement) :
    //   - on ne retire que sur un REFUS que la base a rendu (`refusRenduParLaBase`, la règle de la
    //     fiche et des cotisations, 28/11/2026) : une coupure, ou une insertion acceptée dont la
    //     relecture est vide, laisse la ligne peut-être écrite — retirer le fichier risquerait une
    //     pièce sans fichier, pire qu'un orphelin ; la policy le refuserait d'ailleurs si la ligne
    //     était déjà là, mais pas si elle s'écrivait après ;
    //   - LE RETRAIT LUI-MÊME SE VÉRIFIE, sur ce que le stockage rend : un retrait sans erreur n'est
    //     pas un retrait (une policy qui ne l'ouvre pas rend une liste vide). `retirerEtVerifier` ne
    //     LÈVE jamais — l'erreur remontée reste celle de l'INSERTION, la seule qui explique ce qui
    //     s'est passé — et journalise le chemin resté ; l'écran, lui, dit qu'un fichier reste.
    // Rend l'identifiant de la ligne écrite : l'écran en a besoin pour proposer tout de suite une
    // précision sur CE dépôt-là.
    const enregistrer = async (table: 'pieces' | 'documents_divers', ligne: Record<string, unknown>): Promise<string> => {
      const { data, error } = await supabase.from(table).insert(ligne).select('id').single()
      if (error || !data) {
        if (refusRenduParLaBase(error)) {
          const bilan = await retirerEtVerifier('pieces', [path], 'depot', dossierId)
          issue.fichierLaisse = bilan.restes.length > 0 ? 'reste' : null
          issue.doublonDeLaBase = estLeDoublonDeLEmpreinte(error, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)
        } else {
          issue.fichierLaisse = 'incertain'
          console.error(`[depot] la base n'a pas rendu de refus : le fichier ${path} n'est pas retiré, sa ligne a peut-être été écrite`)
        }
        throw error ?? new Error("l'enregistrement n'a rien rendu")
      }
      return data.id as string
    }

    if (orientation === null) {
      const id = await enregistrer('documents_divers', {
        dossier_id: dossierId, storage_path: path, storage_hash: hash, nom_fichier: file.name, categorie: 'releve_bancaire',
      })
      return { statut: 'ok', cible: { type: 'document', id }, ...siConvertie }
    }

    if (orientation.destination === 'documents') {
      const id = await enregistrer('documents_divers', {
        dossier_id: dossierId, storage_path: path, storage_hash: hash, nom_fichier: file.name,
        categorie: orientation.categorie,
      })
      // Le texte lu vaut pour un document autant que pour une pièce : Textract a déjà tourné, il est
      // déjà payé. Le jeter ici rendait illisible tout ce qui part en archive — relevés, cotisations,
      // et les SNIR qui portent les honoraires de l'année.
      await enregistrerTexteOcr(dossierId, { type: 'document', id }, extraction?.texte_ocr)
      return { statut: 'ok', cible: { type: 'document', id }, ...siConvertie }
    } else {
      const uploadedBy = CASE_DOSSIER_PREVUE ? auteurExige : (await supabase.auth.getUser()).data.user?.id ?? null
      // Conversion en euros AVANT l'insertion (et, depuis le 12/12/2026, avant l'envoi, plus haut), comme le classement et les
      // montants lus : le client n'a pas le droit de modifier une pièce déposée, donc rien ne peut être corrigé après coup.
      const id = await enregistrer('pieces', {
        dossier_id: dossierId, uploaded_by: uploadedBy, storage_path: path, storage_hash: hash,
        nom_fichier: file.name, type_piece: orientation.type_piece, statut: 'a_valider',
        date_piece: extraction?.date_piece ?? null,
        tiers: extraction?.tiers ?? null,
        ...montants,
        // Une date DÉDUITE (la première du document, faute de libellé) plafonne la confiance à « moyenne » : c'est la seule
        // trace qui survive au dépôt (lib/dateDeduite.ts). Le même plafond au cabinet et dans la fiche.
        confiance: extraction ? confianceDeLExtraction(extraction) : null,
      })
      // Après l'insertion, jamais avant : la policy exige que la pièce existe déjà. N'échoue jamais
      // le dépôt — ce texte est un confort de relecture, et perdre le document du client pour ça
      // serait sans commune mesure (voir lib/texteOcr.ts).
      await enregistrerTexteOcr(dossierId, { type: 'piece', id }, extraction?.texte_ocr)
      // Déposée, mais sans date ou sans montant : le praticien le lit, au lieu d'un « ok » muet (D5).
      return issueDeLaLecture(extraction) === 'lue'
        ? { statut: 'ok', cible: { type: 'piece', id }, ...siConvertie }
        : { statut: 'ok', cible: { type: 'piece', id }, lectureNonAboutie: true, ...siConvertie }
    }
  } catch (err) {
    // Une connexion coupée se dit en français (lib/coupureDuReseau.ts), jamais par le message du navigateur ; l'incertitude d'une
    // insertion partie sans réponse reste dite, elle, par `ENREGISTREMENT_INCERTAIN_AU_DEPOT`.
    const coupure = estUneCoupureDuReseau(err)
    const message = coupure ? CONNEXION_COUPEE : issue.doublonDeLaBase ? FICHIER_DEJA_AU_DOSSIER : messageErreur(err, "l'envoi a échoué")
    const siCoupure = coupure ? { coupure: true as const } : {}
    // Le même fichier, déposé par une autre session entre la relecture et l'insertion : le fichier de CE dépôt retiré (sa clé est
    // à lui, celui de l'autre reste), c'est un doublon ; resté, l'erreur le dit, sous la phrase du doublon.
    if (issue.doublonDeLaBase && issue.fichierLaisse === null) return { statut: 'doublon' }
    if (issue.fichierLaisse === 'reste') {
      return { statut: 'erreur', message: `${message} ; ${FICHIER_RESTE_AU_DEPOT}`, fichierLaisse: 'reste', ...siCoupure }
    }
    if (issue.fichierLaisse === 'incertain') {
      return { statut: 'erreur', message: `${message} ; ${ENREGISTREMENT_INCERTAIN_AU_DEPOT}`, fichierLaisse: 'incertain', ...siCoupure }
    }
    if (issue.fichierLaisse === 'envoi_sans_reponse') {
      return { statut: 'erreur', message: `${message} ; ${ENVOI_SANS_REPONSE_AU_DEPOT}`, fichierLaisse: 'envoi_sans_reponse', ...siCoupure }
    }
    return { statut: 'erreur', message: coupure ? DEPOT_SANS_CONNEXION : message, ...siCoupure }
  } finally {
    // Réussi, doublon de la base ou raté : l'empreinte n'est plus en vol. La ligne écrite, s'il y en a une, l'est avant
    // d'arriver ici — le même fichier redéposé ensuite se heurte à la base.
    for (const h of reservees) hashsEnVol.delete(h)
  }
}

// Ouvre le justificatif d'une pièce dans un nouvel onglet via une URL signée temporaire (le bucket
// "pieces" n'est pas public) — même mécanisme que l'aperçu de FichePiece, réutilisé pour
// consulter un justificatif sans quitter l'écran de rapprochement bancaire (voir BanqueTab) : on n'y
// affichait jusqu'ici que le tiers et le montant, jamais le document lui-même.
// Un justificatif déjà en cours d'ouverture ne s'ouvre pas une seconde fois (double clic : trois écrans l'appellent, la fonction
// n'a pas de rendu où poser un `useRef`) ; la clé se libère dans le `finally`.
const justificatifsEnCours = new Set<string>()

export async function ouvrirJustificatif(storagePath: string, dossierId: string): Promise<void> {
  const cle = `${dossierId}/${storagePath}`
  if (justificatifsEnCours.has(cle)) return
  justificatifsEnCours.add(cle)
  try {
    await ouvrirLeJustificatif(storagePath, dossierId)
  } finally {
    justificatifsEnCours.delete(cle)
  }
}

async function ouvrirLeJustificatif(storagePath: string, dossierId: string): Promise<void> {
  // Passe par le point unique (lib/apercu.ts) : la version locale disait « Aperçu indisponible »
  // sans la raison, et son `noopener` rendait par-dessus le marché un blocage de fenêtre
  // indiscernable d'une réussite.
  const resultat = await ouvrirApercu('pieces', storagePath, 300, dossierId)
  if (!resultat.ok) window.alert(resultat.message)
}
