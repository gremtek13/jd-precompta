import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { cleDuFichierDepose } from './cleDuFichier'
import {
  ACHAT_PAR_DEFAUT, fichierDejaPresent, hashFichier, LABEL_CLASSIFICATION, orientationDe, pdfTropLourdPourEtreLu, textractPeutLire,
  type ExtractionResult,
} from './extraction'
import { ceQuiManque, LECTURE_RATEE_CABINET, lectureIncompleteCabinet, PDF_NON_LU_CABINET, SI_C_EST_UNE_FACTURE } from './lectureDesPieces'
import { enregistrerTexteOcr } from './texteOcr'
import { montantsPourPiece } from './tauxChange'
import { refusRenduParLaBase, retirerEtVerifier } from './stockage'
import { DepotSansSaLigne, fichierLaisseAuCabinet } from './orphelinDuDepot'
import { EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE, FICHIER_DEJA_AU_DOSSIER, estLeDoublonDeLEmpreinte } from './empreinteUniqueAuDossier'
import { messageErreur } from './messageErreur'
import { preparerPiece } from './bornesStockage'
import { fichierADeposer } from './pieceADeposer'
import { mentionDuFichierConverti } from './conversionHeicRegle'
import { lireAuDepot } from './lectureAuDepot'
import { REFUS_D_UN_BORDEREAU_LU } from './refusDesBordereaux'
import { REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU } from './refusDesNumerosDeSecuriteSociale'
import { confianceDeLExtraction, dateDeduite, DATE_DEDUITE_A_VERIFIER } from './dateDeduite'
import { libelleDeLOnglet } from './ongletsDossier'

// L'onglet où arrive chaque fichier, nommé comme la barre latérale et les onglets du dossier le nomment (lib/ongletsDossier.ts) :
// le message disait « → Pièces » et « → Documents », là où la fenêtre même et la barre disent « Justificatifs » et « Documents
// administratifs » (parcours du banc, 01/12/2026).
const VERS_LES_PIECES = `→ ${libelleDeLOnglet('pieces')}`
const VERS_LES_DOCUMENTS = `→ ${libelleDeLOnglet('documents')}`

// Logique de dépôt de fichier(s) dans un dossier, partagée entre l'import en masse d'une arborescence
// (ImportDossierModal) et l'ajout ponctuel d'un ou plusieurs fichiers (AjouterDocumentsModal) : même
// détection de format supporté, même déduplication par contenu, même tri automatique facture (→
// Pièces) / relevé-cotisation-attestation (→ Documents). Seule la résolution du sous-dossier diffère
// selon l'appelant (structure de dossiers importée, ou un sous-dossier unique choisi pour tout le lot).
//
// Ce que l'import ACCEPTE — l'extension pdf, jpg, jpeg, png ou csv, sinon la signature d'un PDF, d'un JPEG ou d'un
// PNG — et la taille qu'il admet vivent dans lib/bornesStockage.ts (ligne 22.6) : ce sont les bornes du seau `pieces`,
// les mêmes pour tous les chemins qui y déposent. Les fenêtres les disent dès le choix des fichiers (`refusDUnePiece`).

export function extensionDe(nom: string): string {
  return nom.toLowerCase().split('.').pop() ?? ''
}

// Empreintes déjà présentes dans ce dossier (Pièces + Documents) — sert à ignorer un fichier déjà
// importé plutôt que de le dupliquer. Comparaison par contenu, pas par nom de fichier : un nom peut se
// répéter sans être le même document (ou l'inverse, après un renommage).
//
// Lève si l'une des deux lectures échoue, au lieu de rendre un ensemble vide. Un `data` nul est
// indiscernable d'un « aucune empreinte connue » : une lecture refusée faisait donc conclure que rien
// n'était encore importé, et tout un dossier repartait en double. C'est le même piège que
// `fichierDejaPresent`, mais sur un import en masse — donc à l'échelle du dossier entier.
export async function chargerHashsExistants(dossierId: string): Promise<Set<string>> {
  // Lues PAR TRANCHES, et refusées si elles ne peuvent pas se dire complètes : c'est ici que le
  // plafond de PostgREST (voir lib/lectureComplete.ts) ferait le plus de dégâts. Une liste
  // d'empreintes tronquée n'est pas une liste plus courte — c'est un dédoublonnage qui laisse
  // passer tout ce qu'elle ne contient pas, sur un import en masse, donc à l'échelle du dossier.
  // Même raisonnement qu'au-dessus : mieux vaut lever que conclure « pas encore importé ».
  const [pieces, documents] = await Promise.all([
    lireTout<{ storage_hash: string | null }>((debut, fin) =>
      supabase.from('pieces').select('storage_hash', { count: 'exact' })
        .eq('dossier_id', dossierId).not('storage_hash', 'is', null).order('id').range(debut, fin),
    ),
    lireTout<{ storage_hash: string | null }>((debut, fin) =>
      supabase.from('documents_divers').select('storage_hash', { count: 'exact' })
        .eq('dossier_id', dossierId).not('storage_hash', 'is', null).order('id').range(debut, fin),
    ),
  ])
  const motif = [pieces, documents].find((l) => !l.complete)?.motif
  if (motif) throw new Error(`Empreintes des fichiers déjà importés illisibles : ${motif}`)
  const hashs = new Set<string>()
  for (const p of pieces.lignes) if (p.storage_hash) hashs.add(p.storage_hash)
  for (const d of documents.lignes) if (d.storage_hash) hashs.add(d.storage_hash)
  return hashs
}

export type StatutImportFichier = 'ok' | 'doublon' | 'erreur'

export interface ResultatImportFichier {
  statut: StatutImportFichier
  message?: string
  // Importée, mais la lecture n'a pas rendu sa date ou son montant (relecture du 04/11/2026, D5) : la fenêtre la compte à
  // part des imports réussis et la marque d'un badge d'attention, au lieu de « Classé « Facture » → Pièces ».
  aCompleter?: true
  // Un refus qui tient au FICHIER — un format ou un poids que le seau n'admet pas, un bordereau de télétransmission reconnu à la
  // lecture : un nouvel essai le rendrait à l'identique, et « Réessayer les fichiers en erreur » ne le propose pas (lib/rejeuDuLot.ts).
  definitif?: true
}

// Traite un fichier : déduplication, upload, puis extraction + tri automatique. hashsConnus est muté
// (le hash du fichier traité y est ajouté avant de continuer) — à réutiliser tel quel entre plusieurs
// appels successifs du même lot pour repérer aussi un doublon entre deux fichiers identiques déposés
// ensemble. onProgress est appelé juste avant chaque étape lente (upload, puis extraction), pour
// afficher une progression sans que l'appelant ait à deviner le déroulé interne.
interface ParametresDeLImport {
  dossierId: string
  file: File
  sousDossierId: string | null
  hashsConnus: Set<string>
  userId: string
  onProgress?: (phase: 'upload' | 'extraction') => void
}

// UNE PHOTO HEIC SE CONVERTIT EN JPEG AVANT L'IMPORT (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts) : les bornes,
// l'empreinte, la lecture, le nom et le fichier au stockage sont ceux du JPEG, et le message du fichier le dit. L'empreinte de
// l'original se retient aussi dans le lot (après une écriture réussie, comme celle du JPEG) : une seconde copie de la même photo
// s'y heurte, même si son JPEG différait. Baissé, ou pour tout autre fichier, l'import d'hier, sur le fichier reçu.
/** Le doublon que la base a vu (COURSES-BASE-Q1) : dit comme celui que la relecture voit avant l'envoi. */
const DOUBLON_DE_LA_BASE: ResultatImportFichier = { statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' }

export async function importerFichierDossier(params: ParametresDeLImport): Promise<ResultatImportFichier> {
  const { fichier, convertie, refus } = await fichierADeposer(params.file)
  // Le décodeur des photos HEIC qui n'a pas pu se charger (la connexion coupée) : dit comme tel, et rejouable — un nouvel essai
  // retente la conversion (lib/pieceADeposer.ts).
  // Une photo trop grande pour être convertie sur cet appareil (`photoHeic`) : définitif, comme le refus du format — un nouvel
  // essai sur le même appareil dirait le même.
  if (refus) return { statut: 'erreur', message: `Non importé : ${refus.message}`, ...(refus.photoHeic ? { definitif: true as const } : {}) }
  if (convertie === null) return importerLeFichier({ ...params, file: fichier })
  const empreinteDeLOriginal = await hashFichier(convertie.original).catch(() => null)
  if (empreinteDeLOriginal !== null && params.hashsConnus.has(empreinteDeLOriginal)) {
    return { statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' }
  }
  const issue = await importerLeFichier({ ...params, file: fichier })
  if (issue.statut !== 'ok') return issue
  if (empreinteDeLOriginal !== null) params.hashsConnus.add(empreinteDeLOriginal)
  return { ...issue, message: `${issue.message ?? 'Importé'} — ${mentionDuFichierConverti(convertie.nomOriginal)}` }
}

async function importerLeFichier(params: ParametresDeLImport): Promise<ResultatImportFichier> {
  const { dossierId, file, sousDossierId, hashsConnus, userId, onProgress } = params

  // Les fenêtres écartent déjà ce que le seau refuserait, au choix des fichiers ; jugé ici aussi, avant tout envoi, pour
  // tout appelant — et c'est d'ici que part le corps RÉÉTIQUETÉ du type que le seau admet.
  const pret = await preparerPiece(file)
  if ('refus' in pret) return { statut: 'erreur', message: `Non importé : ${pret.refus.message}`, definitif: true }

  const hash = await hashFichier(file)
  if (hashsConnus.has(hash)) {
    return { statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' }
  }

  // L'extraction peut échouer pièce par pièce (page illisible, format refusé...) sans faire échouer
  // l'import : le fichier est quand même archivé, à compléter à la main ensuite. Sans extraction, on
  // ne peut pas savoir si c'est une facture ou autre chose — on part du principe que c'en est une
  // (même repli par défaut que côté extract-piece).
  // Un format que Textract ne lit pas n'est pas envoyé du tout : la lecture ratée l'aurait ramené ici avec
  // la même valeur, après un aller-retour et un 400 (voir `textractPeutLire`) ; un CSV non plus.
  // Ni un PDF de plus de 10 Mo (relecture du 04/11/2026, D5) : la lecture le refuse, et la fenêtre l'a dit avant l'envoi.
  // LA LECTURE AVANT LE STOCKAGE (BOR6, troisième partie, 27/11/2026) : une photo d'un bordereau de télétransmission, ou un
  // PDF numérisé, ne se reconnaît qu'à la lecture d'extract-piece (lib/lectureAuDepot.ts) ; reconnu, rien ne part.
  const estCsv = extensionDe(file.name) === 'csv'
  // Au type que les bornes ont décidé, sa signature comprise : un PDF sans extension n'a pas de type au navigateur (12/12/2026).
  const tropLourd = pdfTropLourdPourEtreLu({ name: file.name, size: file.size, type: pret.type })
  let extraction: ExtractionResult | null = null
  if (!estCsv && textractPeutLire(file.name) && !tropLourd) {
    onProgress?.('extraction')
    const lecture = await lireAuDepot(file, file.name)
    if (lecture.etat === 'bordereau') return { statut: 'erreur', message: `Non importé : ${REFUS_D_UN_BORDEREAU_LU}`, definitif: true }
    // PATIENT-DOC-Q1 (A) : un numéro de sécurité sociale lu, rien ne part au stockage ; un refus définitif, que le lot ne rejoue pas.
    if (lecture.etat === 'numero_de_securite_sociale') {
      return { statut: 'erreur', message: `Non importé : ${REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU}`, definitif: true }
    }
    extraction = lecture.etat === 'lue' ? lecture.extraction : null
  }

  // CE QUI PEUT ENCORE ÉCHOUER SE FAIT AVANT L'ENVOI (relecture adverse du dépôt du praticien, 12/12/2026, portée ici depuis
  // lib/depot.ts) : le classement, et pour une pièce les montants convertis en euros, qui lisent le cache des taux de change —
  // illisible, il LÈVE. Calculés après l'envoi, ils laissaient le fichier au stockage sans le retirer ni le dire.
  const orientation = estCsv ? null : extraction ? orientationDe(extraction.classification) : ACHAT_PAR_DEFAUT
  const montants = orientation !== null && orientation.destination !== 'documents'
    ? await montantsPourPiece(extraction ?? {}, extraction?.date_piece ?? null)
    : null

  // L'EMPREINTE RELUE EN BASE JUSTE AVANT L'ENVOI (24/12/2026, le balayage des insertions du navigateur ; la règle de
  // lib/relectureAvantDEcrire.ts) : `hashsConnus` est lu UNE fois, au départ du lot, et un lot de cent fichiers lus un à un dure
  // des minutes. Rien en base n'est unique sur (dossier_id, storage_hash) : le même dossier importé de deux onglets, ou un
  // fichier déposé entre-temps par le client ou reçu par e-mail, entrait deux fois — deux pièces que la 2035 compte chacune
  // une fois validées. Relue ici, après la lecture (le plus long) et avant l'envoi, l'empreinte déjà au dossier écarte le
  // fichier comme un doublon ; une vérification illisible LÈVE (`fichierDejaPresent`) : le fichier est en erreur, rejouable,
  // jamais importé sur une réponse qu'on n'a pas lue. Reste la fenêtre de l'envoi lui-même, que seule la base fermerait.
  // RENDUE, JAMAIS LEVÉE (24/12/2026) : rien n'est parti. Levée, une coupure portait « Failed to fetch », qu'`estUnImportCoupe`
  // prenait pour un envoi resté sans réponse (« Peut-être envoyé », le lot arrêté) ; une erreur d'avant l'envoi, comme la lecture
  // ratée : « non envoyé », rejouable, et le lot continue.
  let dejaPresent: boolean
  try {
    dejaPresent = await fichierDejaPresent(dossierId, hash)
  } catch (erreur) {
    const cause = estUneCoupureDuReseau(erreur)
      ? `${CONNEXION_COUPEE} pendant la vérification des doublons, rien n’est parti`
      : messageErreur(erreur, 'Vérification des doublons impossible')
    return { statut: 'erreur', message: `Non envoyé : ${cause}` }
  }
  if (dejaPresent) {
    hashsConnus.add(hash)
    return { statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' }
  }

  onProgress?.('upload')
  // La clé sans le nom du fichier (PATIENT-Q2 (A)) : le nom reste dans la ligne.
  const path = cleDuFichierDepose(dossierId, Date.now(), pret.type)
  const { error: uploadError } = await supabase.storage.from('pieces').upload(path, pret.corps)
  if (uploadError) {
    // UN ENVOI COUPÉ AU MILIEU (relecture adverse de l'import en lot, 12/12/2026) : le fichier a pu arriver sans que sa réponse
    // revienne, et aucune ligne ne le désigne. Rien ne le retire — on ne retire jamais sur une issue inconnue —, et l'erreur le dit.
    if (estUneCoupureDuReseau(uploadError)) {
      console.error(`[importFichiers] l'envoi de ${path} est resté sans réponse : le fichier a peut-être été reçu, sans ligne qui le désigne`)
      throw new DepotSansSaLigne(`${CONNEXION_COUPEE} ; ${fichierLaisseAuCabinet('envoi_sans_reponse', 1)}`, 'envoi_sans_reponse')
    }
    throw uploadError
  }

  // Le fichier est dans le stockage mais rien ne pointe encore dessus : si la base REFUSE la ligne, on le
  // retire avant de remonter l'erreur, sinon il y resterait orphelin jusqu'à la suppression du
  // dossier entier. L'empreinte n'est retenue qu'une fois la ligne écrite — l'ajouter avant faisait
  // passer pour « déjà présent » un fichier dont l'import venait en réalité d'échouer.
  //
  // LA RÈGLE DU DÉPÔT DU CLIENT (DEPOT-CABINET-Q1 (A), 01/12/2026 ; lib/depot.ts) :
  //   - on ne retire que sur un REFUS que la base a rendu (`refusRenduParLaBase`) : une coupure, ou une insertion
  //     acceptée dont la relecture est vide, laisse la ligne peut-être écrite — retirer le fichier risquerait une pièce
  //     sans fichier, pire qu'un orphelin ;
  //   - LE RETRAIT LUI-MÊME SE VÉRIFIE, sur ce que le stockage rend (`retirerEtVerifier`, qui journalise le chemin resté
  //     et ne LÈVE jamais) : une compensation dont on jette le résultat laisse exactement l'orphelin qu'elle existe pour
  //     éviter, sans témoin — rien ne relit le STOCKAGE, et chaque nouvel essai déposerait un fichier de plus (le chemin
  //     porte un horodatage). L'erreur remontée reste celle de l'INSERTION, la seule qui explique ce qui s'est passé, et
  //     dit en plus le fichier resté ou l'issue incertaine (`fichierLaisseAuCabinet`), porté TYPÉ par `DepotSansSaLigne` pour le
  //     bilan du lot.
  // Rend l'identifiant écrit : il sert à rattacher le texte OCR à la pièce (voir lib/texteOcr.ts),
  // dont la policy exige que la pièce existe déjà. Rend `null` quand la base a vu le même fichier déjà au dossier
  // (COURSES-BASE-Q1, la préparée n° 72 : une autre session l'a déposé entre la relecture et l'insertion) et que le fichier
  // de CET import est retiré : un doublon, que l'appelant dit comme sa relecture.
  const enregistrer = async (table: 'pieces' | 'documents_divers', ligne: Record<string, unknown>): Promise<string | null> => {
    const { data, error } = await supabase.from(table).insert(ligne).select('id').single()
    if (error || !data) {
      if (refusRenduParLaBase(error)) {
        const bilan = await retirerEtVerifier('pieces', [path], 'importFichiers', dossierId)
        const doublon = estLeDoublonDeLEmpreinte(error, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)
        if (bilan.restes.length === 0 && doublon) {
          hashsConnus.add(hash)
          return null
        }
        if (bilan.restes.length === 0) throw error
        const raison = doublon ? FICHIER_DEJA_AU_DOSSIER : messageErreur(error, 'refus de la base')
        throw new DepotSansSaLigne(`${raison} ; ${fichierLaisseAuCabinet('reste', 1)}`, 'reste')
      }
      console.error(`[importFichiers] la base n'a pas rendu de refus : le fichier ${path} n'est pas retiré, sa ligne a peut-être été écrite`)
      // Une coupure : la suite dit déjà l'issue inconnue, la phrase longue de `messageErreur` la redirait.
      const raison = estUneCoupureDuReseau(error) ? CONNEXION_COUPEE : messageErreur(error, "l'enregistrement n'a rien rendu")
      throw new DepotSansSaLigne(`${raison} ; ${fichierLaisseAuCabinet('incertain', 1)}`, 'incertain')
    }
    hashsConnus.add(hash)
    return data.id as string
  }

  // Un CSV n'est ni un PDF ni une image : Textract ne peut pas l'analyser, donc pas d'extraction à
  // tenter. Dans ce contexte, un CSV est presque toujours un export de relevé bancaire — classé
  // directement sur la foi de l'extension plutôt que laissé de côté comme "format non pris en charge".
  if (orientation === null) {
    const releveId = await enregistrer('documents_divers', {
      dossier_id: dossierId,
      sous_dossier_id: sousDossierId,
      storage_path: path,
      storage_hash: hash,
      nom_fichier: file.name,
      categorie: 'releve_bancaire',
    })
    if (releveId === null) return DOUBLON_DE_LA_BASE
    return { statut: 'ok', message: `Classé « ${LABEL_CLASSIFICATION.releve_bancaire} » ${VERS_LES_DOCUMENTS}` }
  }

  if (orientation.destination === 'documents') {
    // Ni une facture ni un justificatif de recette : relevé bancaire, appel de cotisation, attestation
    // ou relevé d'activité — archivé dans Documents plutôt que dans Pièces, faute de montant
    // HT/TVA/TTC à faire vérifier.
    const documentId = await enregistrer('documents_divers', {
      dossier_id: dossierId,
      sous_dossier_id: sousDossierId,
      storage_path: path,
      storage_hash: hash,
      nom_fichier: file.name,
      categorie: orientation.categorie,
    })
    if (documentId === null) return DOUBLON_DE_LA_BASE
    // Porté ici comme dans lib/depot.ts, son jumeau côté client — le texte est déjà extrait et déjà
    // facturé, le jeter pour un document n'économise rien et rend l'archive illisible.
    await enregistrerTexteOcr(dossierId, { type: 'document', id: documentId }, extraction?.texte_ocr)
    // Rangé PAR LA LECTURE, et le message le dit avec le geste qui le reprend (relecture du 04/11/2026, D4) : une facture
    // qu'un mot croisé y aurait envoyée sort de la 2035, et rien ne pousse à regarder Documents.
    return { statut: 'ok', message: `Classé « ${LABEL_CLASSIFICATION[orientation.categorie]} » ${VERS_LES_DOCUMENTS} par la lecture — ${SI_C_EST_UNE_FACTURE}` }
  }

  // Même conversion que côté client (lib/depot.ts), faite plus haut, avant l'envoi : la devise du document ne dépend pas de qui
  // le dépose, et une règle appliquée à un seul des deux chemins d'entrée ne tient jamais longtemps.
  const pieceId = await enregistrer('pieces', {
    dossier_id: dossierId,
    uploaded_by: userId,
    storage_path: path,
    storage_hash: hash,
    nom_fichier: file.name,
    sous_dossier_id: sousDossierId,
    type_piece: orientation.type_piece,
    statut: 'a_valider',
    date_piece: extraction?.date_piece ?? null,
    tiers: extraction?.tiers ?? null,
    ...montants,
    // Une date DÉDUITE plafonne la confiance à « moyenne », comme au dépôt du client (lib/dateDeduite.ts) ; le message le dit.
    confiance: extraction ? confianceDeLExtraction(extraction) : null,
  })
  if (pieceId === null) return DOUBLON_DE_LA_BASE
  // Porté ici comme dans lib/depot.ts, son jumeau côté client : une correction apportée à l'un doit
  // l'être à l'autre, et le texte lu n'a aucune raison d'exister d'un seul côté du pipeline.
  await enregistrerTexteOcr(dossierId, { type: 'piece', id: pieceId }, extraction?.texte_ocr)
  // UNE LECTURE RATÉE OU INCOMPLÈTE NE SE DIT PLUS COMME UN SUCCÈS (relecture du 04/11/2026, D5) : le modèle tombé ou hors
  // délai rendait une pièce sans montant sous « Classé « Facture » → Pièces ». Le message dit ce qui reste à saisir, et la
  // fenêtre compte la pièce à part (`aCompleter`).
  if (!extraction) return { statut: 'ok', message: tropLourd ? PDF_NON_LU_CABINET : LECTURE_RATEE_CABINET, aCompleter: true }
  const classe = orientation.type_piece === 'vente'
    ? `Classé « Justificatif de recette » ${VERS_LES_PIECES}`
    : `Classé « Facture » ${VERS_LES_PIECES}`
  const manque = ceQuiManque(extraction)
  if (manque !== null) return { statut: 'ok', message: lectureIncompleteCabinet(classe, manque), aCompleter: true }
  return { statut: 'ok', message: dateDeduite(extraction) ? `${classe} — ${DATE_DEDUITE_A_VERIFIER}` : classe }
}
