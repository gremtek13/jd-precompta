import JSZip from 'jszip'
import ExcelJS from 'exceljs'
import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { cheminDuDossier, MOTIF_CHEMIN_HORS_DU_DOSSIER } from './cheminDuDossier'
import { nomUnique, slugify } from './format'
import type { Categorie, Piece } from './types'
import { ORIGINAUX_DES_IMPORTS_PREVUS, poidsFaceALaBorne, preparerContenu, TAILLE_MAX } from './bornesStockage'
import { retirerEtVerifier } from './stockage'
import { messageErreur } from './messageErreur'
import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { PACK_SANS_NOM_DE_PATIENT_PREVU } from './packSansNomDePatientDrapeau'
import { tiersDuPack, tiersTuDansLePack } from './tiersDuPack'
import { regleDeSante, TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'
import { lireLaSanteDuDossier } from './santeDuDossierLecture'

const FOLDER_BY_TYPE: Record<string, string> = {
  achat: '01_Achats',
  vente: '02_Ventes',
  note_frais: '03_Notes_de_frais',
  autre: '04_Autres',
}

// Racine et extension séparées : le nom final est décidé par `nommerPieces`, qui doit pouvoir
// insérer un suffixe avant l'extension. `lastIndexOf` et non `split('.').pop()`, qui rend le nom
// entier quand il n'y a pas de point — un fichier nommé « scan » serait devenu « ….scan ».
//
// L'extension n'est retenue que si elle a la FORME d'une extension (la règle du paquet d'archive) : elle vient du nom que
// le déposant a donné au fichier, et « x./evil » y créait un sous-dossier, « y.pdf:secret*? » un nom que Windows refuse à
// l'extraction. Sinon celle du chemin du stockage, que l'application a décidée, sinon « pdf » comme hier. Le tiers, lu
// par l'OCR, se borne à 60 caractères (un nom de fichier n'en tient que 255, et le chemin entier 260 sous Windows) ; un
// tiers qui ne laisse aucun caractère se dit « Inconnu » (relecture adverse du pack, 12/12/2026).
const EXTENSION = /\.([A-Za-z0-9]{1,5})$/
const LONGUEUR_DU_TIERS = 60

function pieceFileName(p: Piece, regle: TiersDesPiecesEnSante): { racine: string; extension: string } {
  const ext = (EXTENSION.exec(p.nom_fichier)?.[1] ?? EXTENSION.exec(p.storage_path)?.[1] ?? 'pdf').toLowerCase()
  // Le tiers que le pack écrit (PATIENT-PACK-Q1, lib/tiersDuPack.ts) : le tiers lu, sauf, le drapeau levé, celui que le FEC tait.
  const tiers = slugify(tiersDuPack(p, regle) ?? '').slice(0, LONGUEUR_DU_TIERS).replace(/_$/, '') || 'Inconnu'
  const montant = p.montant_ttc != null ? `${p.montant_ttc.toFixed(2)}€` : 'montant_inconnu'
  const date = p.date_piece ?? 'sans_date'
  return { racine: `${date}_${tiers}_${montant}`, extension: `.${ext}` }
}

// Un nom de fichier par pièce, unique dans tout le pack, décidé une fois pour toutes avant d'écrire
// quoi que ce soit — l'archive et le récapitulatif doivent désigner le même fichier.
//
// Le nom ne tient qu'à la date, au tiers et au montant : deux pièces qui partagent les trois
// portaient le même, et JSZip écrase la précédente sans rien dire (vérifié par exécution). Le cas
// n'a rien de théorique dès qu'un fournisseur récurrent facture le même montant le même jour —
// livraisons multiples, péages, carburant. L'Excel les listait toutes et le total les comptait
// toutes, pendant que l'archive n'en gardait qu'une.
//
// L'unicité est établie sur le pack entier, pas seulement sur le sous-dossier de type : c'est la
// colonne « Fichier » du récapitulatif qui doit rester sans ambiguïté, et elle ne dit pas le type.
//
// Une facture reçue en XML de la plateforme du client (voir lib/fichiersPiece.ts) part avec sa VERSION
// LISIBLE, que le comptable ouvre là où il ne lirait pas le XML : sous le nom de l'original suivi de
// « _lisible », décidé dans la même passe et sur le même ensemble, pour qu'elle n'écrase rien et que rien
// ne l'écrase.
function nommerPieces(
  pieces: Piece[], regle: TiersDesPiecesEnSante, utilises: Set<string>,
): Map<string, { original: string; lisible: string | null }> {
  return new Map(pieces.map((p) => {
    const { racine, extension } = pieceFileName(p, regle)
    const original = nomUnique(racine, extension, utilises)
    const lisible = p.lisible_path
      ? nomUnique(`${original.slice(0, original.length - extension.length)}_lisible`, '.pdf', utilises)
      : null
    return [p.id, { original, lisible }]
  }))
}

// Équivalent de XLSX.utils.json_to_sheet (xlsx) avec exceljs : une ligne d'en-têtes d'après les clés
// du premier objet, puis une ligne par entrée dans le même ordre. Ne fait rien de plus — pas de mise
// en forme, comme l'ancien export.
function ajouterFeuille<T extends Record<string, unknown>>(wb: ExcelJS.Workbook, nom: string, rows: T[]): void {
  const feuille = wb.addWorksheet(nom)
  if (rows.length === 0) return
  const entetes = Object.keys(rows[0])
  feuille.addRow(entetes)
  for (const row of rows) feuille.addRow(entetes.map((e) => row[e]))
}

// LES ORIGINAUX DES FACTURES REPRISES (A8d2c, ligne 51.5). « Une sauvegarde n'est pas un pack » (PLAN_DE_REPRISE.md §4,
// point 6) : la sauvegarde porte les lignes `imports_factures` et `factures_importees`, avec le chemin et l'empreinte
// SHA-256 de leur fichier ; le pack porte les FICHIERS, que la migration `originaux_des_imports` range dans le seau
// `ventes` sous `<dossier>/imports/<lot>/<empreinte>.<pdf|xml|csv>`. Un pack porte l'original d'un lot dont une facture est
// datée dans sa période (`date_emission`, comme une pièce l'est par `date_piece`), et celui d'une facture de la période
// qui a le sien, sous `Factures_reprises/<lot>/<fichier>` — le chemin du seau sans le dossier, pour qu'une reprise le
// reverse là où ses lignes le désignent. Les lectures se font en entier ou refusent le pack, comme celles des pièces ; un
// fichier qui ne se télécharge pas se dit dans le récapitulatif et à l'appelant. `ORIGINAUX_DES_IMPORTS_PREVUS` baissé :
// le pack d'hier, sans une lecture de plus.
export const DOSSIER_DES_ORIGINAUX = 'Factures_reprises'

/** Un lot de factures reprises, tel que le pack le lit. */
export interface LotDuPack { id: string; fichier_chemin: string | null }
/** Une facture reprise, telle que le pack la lit. */
export interface RepriseDuPack { facture_id: string; import_id: string; fichier_chemin: string | null }

/**
 * Les chemins (seau `ventes`) des originaux qu'un pack porte : celui d'un lot dont une facture est de la période, puis
 * celui d'une facture de la période qui a le sien — dans l'ordre des lots, puis des factures, chacun une fois.
 */
export function originauxDeLaPeriode(
  lots: readonly LotDuPack[],
  reprises: readonly RepriseDuPack[],
  facturesDeLaPeriode: ReadonlySet<string>,
): string[] {
  const dansLaPeriode = reprises.filter((r) => facturesDeLaPeriode.has(r.facture_id))
  const lotsDeLaPeriode = new Set(dansLaPeriode.map((r) => r.import_id))
  const chemins: string[] = []
  for (const lot of lots) if (lot.fichier_chemin !== null && lotsDeLaPeriode.has(lot.id)) chemins.push(lot.fichier_chemin)
  for (const r of dansLaPeriode) if (r.fichier_chemin !== null) chemins.push(r.fichier_chemin)
  return [...new Set(chemins)]
}

/** Le nom d'un original dans le pack : son chemin du seau, sans `<dossier>/imports/`. */
export function nomDeLOriginalDansLePack(dossierId: string, chemin: string): string {
  const prefixe = `${dossierId}/imports/`
  return `${DOSSIER_DES_ORIGINAUX}/${chemin.startsWith(prefixe) ? chemin.slice(prefixe.length) : chemin}`
}

// Les originaux de la période, lus en entier ou refusés. Aucun lot : aucune autre lecture.
async function lireLesOriginaux(dossierId: string, periodeDebut: string, periodeFin: string): Promise<string[]> {
  const lectureLots = await lireTout<LotDuPack>((debut, fin) =>
    supabase.from('imports_factures').select('id, fichier_chemin', { count: 'exact' })
      .eq('dossier_id', dossierId)
      .order('id').range(debut, fin),
  )
  if (!lectureLots.complete) throw new Error(refusLecture('les factures reprises (leurs lots)', lectureLots.motif))
  if (lectureLots.lignes.length === 0) return []
  const lectureReprises = await lireTout<RepriseDuPack>((debut, fin) =>
    supabase.from('factures_importees').select('facture_id, import_id, fichier_chemin', { count: 'exact' })
      .eq('dossier_id', dossierId)
      .order('facture_id').range(debut, fin),
  )
  if (!lectureReprises.complete) throw new Error(refusLecture('les factures reprises', lectureReprises.motif))
  const lectureDates = await lireTout<{ id: string }>((debut, fin) =>
    supabase.from('factures_emises').select('id', { count: 'exact' })
      .eq('dossier_id', dossierId)
      .gte('date_emission', periodeDebut)
      .lte('date_emission', periodeFin)
      .order('id').range(debut, fin),
  )
  if (!lectureDates.complete) throw new Error(refusLecture('les factures de la période', lectureDates.motif))
  return originauxDeLaPeriode(lectureLots.lignes, lectureReprises.lignes, new Set(lectureDates.lignes.map((f) => f.id)))
}

interface RemplissageResult {
  nbPieces: number
  totalTtc: number
  excelBlob: Blob
  // Pièces listées dans l'Excel mais dont le fichier n'a pas pu être téléchargé, donc absentes du
  // ZIP — et, depuis A8d2c, les originaux des factures reprises dans le même cas, sous leur nom dans le pack. Remontée jusqu'à l'écran : sans elle, le comptable recevait un récapitulatif annonçant
  // N pièces pour X € avec moins de fichiers dans l'archive, sans que rien ne le signale.
  manquantes: string[]
  // Pièces validées sans date : elles n'entrent dans aucune période, donc dans aucun pack. Remontée
  // pour la même raison — un manque tu qui ne se voit qu'en recomptant les pièces du dossier.
  sansDate: string[]
}

// Remplit `destination` (le zip lui-même, ou un sous-dossier obtenu via zip.folder(...) — même API
// JSZip dans les deux cas) avec les pièces validées d'un dossier sur une période, plus son Excel
// récapitulatif — extrait de generatePack, pour que son test
// le joue seul, sans le téléversement du pack.
// Un seul libellé pour les trois lectures : ce qui manquait, et pourquoi on n'a pas produit un pack
// quand même. Le refus est délibéré — voir le commentaire de la première lecture.
function refusLecture(quoi: string, motif: string | null): string {
  return `Pack non généré : ${quoi} n'ont pas pu être lues en entier (${motif}). ` +
    'Un pack amputé serait cohérent avec lui-même et faux — ZIP, récapitulatif et total ensemble. Relancer la génération.'
}

// LE POIDS DES FICHIERS, COMPTÉ AU FIL DES TÉLÉCHARGEMENTS (relecture adverse du 12/12/2026). JSZip garde chaque fichier
// qu'on lui confie jusqu'à la génération, puis fabrique l'archive : une seconde copie. Le pack d'un dossier ne part que sous la
// borne de son seau (50 Mo) ; sans compte, 300 pièces d'un Mio étaient téléchargées, gardées, l'archive fabriquée (600 Mio
// tenus), puis refusée. L'archive est écrite sans compression (le défaut de JSZip, `STORE`) : elle pèse au moins la somme de
// ses fichiers, et le refus anticipé ne refuse donc aucun pack qui serait passé. `null` : aucun plafond (un remplissage que rien ne borne).
function refusDuPoids(plafond: number): string {
  return `Le pack n’est pas enregistré : ses fichiers pèsent déjà plus que les ${poidsFaceALaBorne([], plafond).borne} qu’un pack peut peser — choisissez une période plus courte.`
}

/** Le poids d'un fichier rendu par le stockage : un Blob dans le navigateur (les faux clients des tests rendent des octets). */
function poidsDuFichier(fichier: Blob): number {
  return typeof fichier.size === 'number' ? fichier.size : (fichier as unknown as Uint8Array).byteLength ?? 0
}

async function remplirZipDossier(
  destination: JSZip,
  dossierId: string,
  periodeDebut: string,
  periodeFin: string,
  plafondDesFichiers: number | null,
): Promise<RemplissageResult> {
  let poids = 0
  const compter = (fichier: Blob) => {
    poids += poidsDuFichier(fichier)
    if (plafondDesFichiers !== null && poids > plafondDesFichiers) throw new Error(refusDuPoids(plafondDesFichiers))
  }
  // Lecture PAR TRANCHES, et refusée si elle ne peut pas se dire complète : PostgREST plafonne le
  // nombre de lignes rendues par requête sans le signaler (voir lib/lectureComplete.ts). Un pack est
  // envoyé au comptable — s'il manque un tiers des pièces, le ZIP, le récapitulatif et le total
  // seront cohérents ENTRE EUX et faux tous les trois, ce que personne ne peut voir. On ne peut même
  // pas les recenser comme les pièces sans date : on ignore ce qu'on n'a pas lu. D'où le refus.
  const lecturePieces = await lireTout<Piece>((debut, fin) =>
    supabase.from('pieces').select('*', { count: 'exact' })
      .eq('dossier_id', dossierId)
      .gte('date_piece', periodeDebut)
      .lte('date_piece', periodeFin)
      .order('id').range(debut, fin),
  )
  if (!lecturePieces.complete) throw new Error(refusLecture('les pièces de la période', lecturePieces.motif))

  // Erreur vérifiée : sans catégories, `categorieLabel` retomberait sur « — » pour toutes les lignes
  // et le résumé par catégorie n'aurait plus qu'une seule entrée — un récapitulatif silencieusement
  // vidé de son classement, envoyé tel quel au comptable.
  const lectureCategories = await lireTout<Categorie>((debut, fin) =>
    supabase.from('categories').select('*', { count: 'exact' })
      .or(`dossier_id.eq.${dossierId},dossier_id.is.null`)
      .order('id').range(debut, fin),
  )
  if (!lectureCategories.complete) throw new Error(refusLecture('les catégories', lectureCategories.motif))

  const categories = lectureCategories.lignes
  const categorieLabel = (id: string | null) => categories.find((c) => c.id === id)?.libelle ?? '—'

  // Une pièce validée sans date n'appartient à aucune période : le filtre `gte`/`lte` ci-dessus
  // écarte les NULL (une comparaison SQL avec NULL n'est jamais vraie), si bien qu'elle est absente
  // de *tous* les packs — du ZIP, du récapitulatif et du total — sans que rien ne le signale. Un
  // dossier réel en comptait 18 sur 22, pour 1 697,39 €, invisibles à la génération comme au
  // comptable qui la reçoit. On ne peut pas la rattacher à cette période pour autant : elle est
  // recensée à part, pour que le manque soit dit et qu'on puisse lui donner une date.
  const lectureSansDate = await lireTout<Piece>((debut, fin) =>
    supabase.from('pieces').select('*', { count: 'exact' })
      .eq('dossier_id', dossierId)
      .eq('statut', 'validee')
      .is('date_piece', null)
      .order('id').range(debut, fin),
  )
  if (!lectureSansDate.complete) throw new Error(refusLecture('les pièces sans date', lectureSansDate.motif))
  const sansDate = lectureSansDate.lignes

  const originaux = ORIGINAUX_DES_IMPORTS_PREVUS ? await lireLesOriginaux(dossierId, periodeDebut, periodeFin) : []

  // LE PACK SANS NOM DE PATIENT (PATIENT-PACK-Q1 (A), lib/tiersDuPack.ts) : le drapeau levé, le code NAF et les imports de
  // l'assurance maladie du dossier se lisent (une lecture ratée tient le dossier pour un dossier de santé, le côté fermé) ; baissé,
  // rien ne se lit, et la règle d'hier écrit le pack à l'octet.
  const regle: TiersDesPiecesEnSante = PACK_SANS_NOM_DE_PATIENT_PREVU
    ? await lireLaSanteDuDossier(dossierId).then(({ codeNaf, imports }) => regleDeSante(codeNaf, imports))
    : TIERS_DES_PIECES_COMME_HIER

  const allPieces = lecturePieces.lignes
  const included = allPieces.filter((p) => p.statut === 'validee')
  const pending = allPieces.filter((p) => p.statut === 'a_valider')

  // --- ZIP : pièces classées par type ---
  const piecesFolder = destination.folder('Pieces')!
  // Un seul ensemble de noms pour tout le pack : ceux de l'archive d'abord, comme hier, puis les noms bâtis des pièces hors de
  // l'archive dont le pack tait le nom déposé — aucun ne désigne un fichier de l'archive qu'il n'est pas.
  const nomsUtilises = new Set<string>()
  const nomDeLaPiece = nommerPieces(included, regle, nomsUtilises)
  const manquantes: string[] = []
  // La raison de chaque manque, que la feuille « Pièces manquantes » écrit : un chemin hors du dossier n'est pas un fichier
  // introuvable, et le comptable ne doit pas chercher un fichier perdu là où il faut corriger un chemin.
  const horsDuDossier = new Set<string>()
  for (const p of included) {
    const noms = nomDeLaPiece.get(p.id)!
    const folder = piecesFolder.folder(FOLDER_BY_TYPE[p.type_piece] ?? '04_Autres')!
    const fichiers: [string | null, string | null][] = [[p.storage_path, noms.original], [p.lisible_path, noms.lisible]]
    for (const [chemin, nom] of fichiers) {
      if (!chemin || !nom) continue
      // Un chemin qu'un client a pu poser hors de ce dossier ne se demande pas aux droits du cabinet (CFCS-Q1) : le
      // fichier est manquant, sous le nom que le pack lui donne, jamais sous son chemin.
      if (!cheminDuDossier(chemin, dossierId)) {
        manquantes.push(nom)
        horsDuDossier.add(nom)
        continue
      }
      const { data: blob, error } = await supabase.storage.from('pieces').download(chemin)
      // Une pièce introuvable ne fait pas échouer tout le pack — mais elle n'est plus passée sous
      // silence : elle est recensée, écrite dans l'Excel et remontée à l'appelant.
      if (error || !blob) {
        manquantes.push(nom)
        continue
      }
      compter(blob)
      folder.file(nom, blob)
    }
  }

  // --- ZIP : les originaux des factures reprises de la période (A8d2c) ---
  const originauxPortes: { Fichier: string; Statut: string }[] = []
  const originauxManquants: string[] = []
  for (const chemin of originaux) {
    // Hors du dossier (CFCS-Q1) : ni demandé au stockage, ni nommé par son chemin, qui nommerait un autre dossier.
    if (!cheminDuDossier(chemin, dossierId)) {
      const nom = `${DOSSIER_DES_ORIGINAUX}/(original hors du dossier ${originauxManquants.length + 1})`
      originauxManquants.push(nom)
      originauxPortes.push({ Fichier: nom, Statut: `Absent de l'archive — ${MOTIF_CHEMIN_HORS_DU_DOSSIER}` })
      continue
    }
    const nom = nomDeLOriginalDansLePack(dossierId, chemin)
    const { data: blob, error } = await supabase.storage.from('ventes').download(chemin)
    if (error || !blob) {
      originauxManquants.push(nom)
      originauxPortes.push({ Fichier: nom, Statut: "Absent de l'archive — fichier introuvable au moment de la génération" })
      continue
    }
    compter(blob)
    destination.file(nom, blob)
    originauxPortes.push({ Fichier: nom, Statut: "Dans l'archive" })
  }

  // --- Excel récapitulatif ---
  // La colonne des versions lisibles n'apparaît que si le pack en porte une : un récapitulatif ordinaire
  // garde la forme que le comptable connaît.
  const avecLisible = included.some((p) => nomDeLaPiece.get(p.id)!.lisible !== null)
  const recapRows: { Date: string; Tiers: string; Type: string; Catégorie: string; 'Montant HT': number | string; TVA: number | string; 'Montant TTC': number | string; Fichier: string; 'Version lisible'?: string }[] = included.map((p) => ({
    Date: p.date_piece ?? '',
    Tiers: tiersDuPack(p, regle) ?? '',
    Type: p.type_piece,
    Catégorie: categorieLabel(p.categorie_id),
    'Montant HT': p.montant_ht ?? '',
    TVA: p.montant_tva ?? '',
    'Montant TTC': p.montant_ttc ?? '',
    Fichier: nomDeLaPiece.get(p.id)!.original,
    ...(avecLisible ? { 'Version lisible': nomDeLaPiece.get(p.id)!.lisible ?? '' } : {}),
  }))
  // En centimes entiers, comme la Balance et le FEC : une somme de flottants écrivait 0,30000000000000004 dans la cellule.
  const centimes = (montant: number | null) => Math.round((montant ?? 0) * 100)
  const totalTtc = included.reduce((sum, p) => sum + centimes(p.montant_ttc), 0) / 100
  recapRows.push({
    Date: '', Tiers: '', Type: '', Catégorie: 'TOTAL',
    'Montant HT': '', TVA: '', 'Montant TTC': totalTtc, Fichier: '',
  })

  const parCategorie = new Map<string, number>()
  for (const p of included) {
    const label = categorieLabel(p.categorie_id)
    parCategorie.set(label, (parCategorie.get(label) ?? 0) + centimes(p.montant_ttc))
  }
  const resumeRows = [...parCategorie.entries()].map(([categorie, total]) => ({ Catégorie: categorie, 'Total TTC': total / 100 }))

  // Hors de l'archive, le nom DÉPOSÉ d'une pièce dont le pack tait le tiers laisse la place au nom bâti, sur la règle de l'archive
  // (la date, le mot, le montant ; unique et triable) ; toute autre garde le sien, comme hier.
  const nomHorsDeLArchive = (() => {
    const bati = nommerPieces([...pending, ...sansDate].filter((p) => tiersTuDansLePack(p, regle)), regle, nomsUtilises)
    return (p: Piece) => bati.get(p.id)?.original ?? p.nom_fichier
  })()

  const wb = new ExcelJS.Workbook()
  ajouterFeuille(wb, 'Récap', recapRows)
  ajouterFeuille(wb, 'Résumé par catégorie', resumeRows)
  if (pending.length > 0) {
    const pendingRows = pending.map((p) => ({
      Date: p.date_piece ?? '', Tiers: tiersDuPack(p, regle) ?? '', Fichier: nomHorsDeLArchive(p),
      Statut: 'À valider — non inclus dans ce pack',
    }))
    ajouterFeuille(wb, 'Pièces à valider', pendingRows)
  }

  // Écrite avant l'Excel lui-même : le récapitulatif doit porter la trace des fichiers absents,
  // c'est lui que le comptable lit, pas l'écran de celui qui a généré le pack.
  if (manquantes.length > 0) {
    ajouterFeuille(wb, 'Pièces manquantes', manquantes.map((fichier) => ({
      Fichier: fichier,
      Statut: horsDuDossier.has(fichier)
        ? `Listée dans le récapitulatif mais absente de l'archive — ${MOTIF_CHEMIN_HORS_DU_DOSSIER}`
        : "Listée dans le récapitulatif mais absente de l'archive — fichier introuvable au moment de la génération",
    })))
  }

  // L'original d'une facture reprise n'est pas une pièce : il a sa feuille, ce qui est dans l'archive et ce qui y manque.
  if (originauxPortes.length > 0) ajouterFeuille(wb, 'Factures reprises', originauxPortes)

  // Même principe que la feuille ci-dessus : ce qui manque au livrable est écrit dans le livrable.
  // Ces pièces-là ne manquent pas à cette période en particulier, elles manquent à toutes.
  if (sansDate.length > 0) {
    ajouterFeuille(wb, 'Pièces sans date', sansDate.map((p) => ({
      Tiers: tiersDuPack(p, regle) ?? '', Fichier: nomHorsDeLArchive(p), 'Montant TTC': p.montant_ttc ?? '',
      Statut: "Validée mais sans date : rattachable à aucune période, donc absente de ce pack comme de tous les autres. Lui donner une date pour qu'elle y entre.",
    })))
  }

  const excelBuffer = await wb.xlsx.writeBuffer()
  const excelBlob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  // Le buffer, pas le Blob : JSZip accepte les deux dans un navigateur, mais seul le buffer partout
  // (il lui faut un FileReader pour un Blob, absent de Node — ce qui rendait ce chemin inexécutable
  // en test). Le Blob reste utile tel quel pour l'envoi séparé vers Storage.
  destination.file('Recap.xlsx', excelBuffer)

  return {
    nbPieces: included.length, totalTtc, excelBlob, manquantes: [...manquantes, ...originauxManquants],
    sansDate: sansDate.map((p) => `${tiersDuPack(p, regle) ?? 'Tiers inconnu'} — ${nomHorsDeLArchive(p)}`),
  }
}

interface GenerateResult {
  nbPieces: number
  totalTtc: number
  storagePathZip: string
  storagePathExcel: string
  manquantes: string[]
  sansDate: string[]
}

/**
 * Le stockage a-t-il RÉPONDU par un refus ? Son erreur d'API porte alors le statut HTTP de la réponse (`StorageApiError`) ;
 * une requête qui n'a pas abouti — une coupure, un délai — rend une erreur sans statut, et l'issue du dépôt reste inconnue.
 */
function refusRenduParLeStockage(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== 'object') return false
  const statut = (erreur as { status?: unknown }).status
  return typeof statut === 'number' && statut > 0
}

/** Ce qu'on sait d'un dépôt sans réponse : la coupure dite en français, sinon le message de l'erreur. */
function sansReponse(erreur: unknown): string {
  return estUneCoupureDuReseau(erreur)
    ? `${CONNEXION_COUPEE} avant la réponse`
    : `le stockage n’a pas répondu (${messageErreur(erreur, 'sans motif')})`
}

export async function generatePack(
  dossierId: string,
  dossierNom: string,
  periodeDebut: string,
  periodeFin: string,
): Promise<GenerateResult> {
  const zip = new JSZip()
  const { nbPieces, totalTtc, excelBlob, manquantes, sansDate } = await remplirZipDossier(zip, dossierId, periodeDebut, periodeFin, TAILLE_MAX.packs)
  const zipBlob = await zip.generateAsync({ type: 'blob' })

  // Les bornes du seau des packs (ligne 22.6), jugées pour les DEUX fichiers avant d'en déposer un : un récapitulatif
  // refusé après l'archive laisserait une archive que rien ne désigne. Un pack plus lourd que la borne (le plafond du
  // plan gratuit) ne passait déjà pas : il est dit ici, en français, avant l'envoi.
  const zipPret = preparerContenu('packs', zipBlob, 'application/zip')
  const excelPret = preparerContenu('packs', excelBlob, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  if ('refus' in zipPret) throw new Error(`Le pack n’est pas enregistré : ${zipPret.refus.message} — choisissez une période plus courte.`)
  if ('refus' in excelPret) throw new Error(`Le pack n’est pas enregistré : son récapitulatif ne passe pas (${excelPret.refus.message}).`)

  const basePath = `${dossierId}/${periodeDebut}_${periodeFin}-${Date.now()}`
  const zipPath = `${basePath}/Pack_${slugify(dossierNom)}_${periodeDebut}_${periodeFin}.zip`
  const excelPath = `${basePath}/Recap.xlsx`

  const { error: zipUploadError } = await supabase.storage.from('packs').upload(zipPath, zipPret.corps)
  if (zipUploadError) {
    throw new Error(refusRenduParLeStockage(zipUploadError)
      ? `Le pack n’est pas enregistré : l’archive a été refusée par le stockage (${messageErreur(zipUploadError, 'sans motif')}).`
      : `Le pack n’est pas enregistré : ${sansReponse(zipUploadError)}, on ne sait pas si l’archive a été déposée, et elle n’a pas été retirée.`)
  }
  const { error: excelUploadError } = await supabase.storage.from('packs').upload(excelPath, excelPret.corps)
  if (excelUploadError) {
    // L'ARCHIVE EST DÉJÀ DÉPOSÉE, et aucune ligne `packs` ne la désignera (relecture adverse du 12/12/2026) : elle restait au
    // stockage sans un mot. La règle des dépôts du cabinet (lib/retraitDuDepot.ts, DEPOT-CABINET-Q1) : retirée sur un refus
    // RENDU par le stockage, le retrait vérifié (`retirerEtVerifier`) et dit ; sans réponse — une coupure —, le récapitulatif a
    // pu partir, rien n'est retiré, et le message le dit.
    if (!refusRenduParLeStockage(excelUploadError)) {
      throw new Error(`Le pack n’est pas enregistré : ${sansReponse(excelUploadError)}, on ne sait pas si le récapitulatif a été déposé. L’archive et le récapitulatif n’ont pas été retirés.`)
    }
    const bilan = await retirerEtVerifier('packs', [zipPath], 'packGenerator', dossierId)
    throw new Error(`Le pack n’est pas enregistré : le récapitulatif a été refusé par le stockage (${messageErreur(excelUploadError, 'sans motif')}). ${
      bilan.restes.length === 0
        ? 'L’archive déposée a été retirée.'
        : 'L’archive déposée n’a pas pu être retirée : elle reste dans le stockage, sans pack qui la désigne.'}`)
  }

  return { nbPieces, totalTtc, storagePathZip: zipPath, storagePathExcel: excelPath, manquantes, sansDate }
}

// Exporté pour son test : le remplissage seul, dans un zip que l'appelant fournit.
export { remplirZipDossier }
