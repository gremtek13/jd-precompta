import { telechargerLeBlob } from './telechargement'
import JSZip from 'jszip'
import { supabase } from './supabase'
import { aujourdHuiAParis, nomUnique, slugify } from './format'
import { remplirZipDossier } from './packGenerator'
import { lireTout } from './lectureComplete'
import { MODELE_DU_CABINET_PREVU, csvDuModele } from './modeleDuCabinet'
import { lireLeModeleDuCabinet } from './modeleDuCabinetLecture'

const telechargerBlob = telechargerLeBlob

export interface ResultatExportCabinet {
  nbDossiers: number
  nbPiecesTotal: number
  // Fichiers listés dans les récapitulatifs mais absents de l'archive (voir packGenerator) —
  // préfixés du nom du dossier, un export de cabinet en couvrant plusieurs.
  manquantes: string[]
}

// Export global d'un cabinet (voir SuperAdminPage, "Comptes master") — un seul ZIP téléchargé
// directement dans le navigateur, un sous-dossier par dossier client, chacun rempli exactement comme
// un pack individuel (voir packGenerator.remplirZipDossier) sur toute son histoire (2000-01-01 à
// aujourd'hui, même plage que l'export "avant suppression" d'un dossier seul). Jamais uploadé sur
// Storage ni enregistré dans `packs` — ce n'est pas un pack au sens de l'appli, juste un export
// ponctuel, notamment utile avant de vider un cabinet en vue de sa suppression (voir delete-cabinet,
// qui refuse tant que le cabinet a encore des dossiers).
// LE NOM DU SOUS-DOSSIER D'UN DOSSIER CLIENT (relecture adverse du 12/12/2026). `slugify` garde les points : un dossier
// nommé « .. » écrivait « ../Recap.xlsx » dans l'archive (une extraction hors du répertoire choisi, ou refusée), « . » mêlait
// le dossier à la racine. Les points des bords partent (Windows les retire aussi à l'extraction, « Martin. » y devenant
// « Martin ») ; un nom que Windows réserve (CON, PRN, AUX, NUL, COM1 à COM9, LPT1 à LPT9, avec ou sans extension) s'écrit
// « Dossier_… », sans quoi le dossier entier restait dans l'archive à l'extraction ; un nom qui ne laisse rien, l'identifiant.
const NOM_RESERVE_PAR_WINDOWS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function nomDuSousDossier(nom: string, id: string): string {
  const base = slugify(nom).replace(/^\.+|\.+$/g, '')
  if (base === '') return id
  return NOM_RESERVE_PAR_WINDOWS.test(base) ? `Dossier_${base}` : base
}

export async function genererExportCabinet(
  cabinetId: string,
  cabinetNom: string,
  onProgression?: (fait: number, total: number, dossierNom: string) => void,
): Promise<ResultatExportCabinet> {
  // Cet export produit une ARCHIVE du cabinet entier : tronquée, elle serait cohérente avec
  // elle-même et amputée de quelques clients, sans que rien le dise. Tri TOTAL, `nom` n'étant pas
  // unique — deux clients homonymes existent.
  const lectureDossiers = await lireTout<{ id: string; nom: string }>((debut, fin) =>
    supabase.from('dossiers').select('id, nom', { count: 'exact' })
      .eq('cabinet_id', cabinetId).order('nom').order('id').range(debut, fin),
  )
  if (!lectureDossiers.complete) {
    throw new Error(`La liste des dossiers du cabinet n'a pas pu être lue en entier (${lectureDossiers.motif}). L'export est annulé : une archive amputée est indiscernable d'une archive complète.`)
  }
  const dossiers = lectureDossiers.lignes

  const zip = new JSZip()
  // Le modèle de plan du cabinet (ligne 43, PC5 ; conception, § 3.10 : « L'export d'un cabinet porte son modèle »), sous
  // le drapeau de sa migration : lu en entier, ou l'export s'annule — comme la liste des dossiers.
  if (MODELE_DU_CABINET_PREVU) {
    const { lecture } = await lireLeModeleDuCabinet(cabinetId)
    if (lecture.modele === null) {
      throw new Error(`Le modèle de plan du cabinet n'a pas pu être lu (${lecture.motif}). L'export est annulé : une archive amputée est indiscernable d'une archive complète.`)
    }
    zip.file('Modele_de_plan_du_cabinet.csv', csvDuModele(lecture))
  }
  const periodeDebut = '2000-01-01'
  // Calendrier civil et non UTC : un export lancé peu après minuit s'arrêterait sinon la veille,
  // excluant les pièces du jour et datant le fichier d'hier.
  const periodeFin = aujourdHuiAParis()
  let nbPiecesTotal = 0
  const manquantes: string[] = []

  // Séquentiel plutôt que Promise.all : chaque dossier télécharge potentiellement des dizaines de
  // fichiers depuis Storage — un cabinet avec beaucoup de dossiers exportés tous en parallèle
  // risquerait de saturer la connexion, sans intérêt pour un export ponctuel et rare par nature.
  let fait = 0
  // `slugify` retire les accents et réduit toute ponctuation à « _ » : « Café Martin » et
  // « Cafe Martin », ou « Dupont & Fils » et « Dupont Fils », donnent le même nom de dossier. Deux
  // appels à `zip.folder()` sur ce nom ne lèvent rien — ils pointent le même chemin, si bien que les
  // deux dossiers se mélangeaient et que le second `Recap.xlsx` écrasait le premier. Sur un export
  // fait justement avant de vider un cabinet, c'était la dernière copie des données qui y passait.
  const nomsUtilises = new Set<string>()
  for (const dossier of dossiers) {
    onProgression?.(fait, dossiers.length, dossier.nom)
    const sousDossier = zip.folder(nomUnique(nomDuSousDossier(dossier.nom, dossier.id), '', nomsUtilises))!
    const resultat = await remplirZipDossier(sousDossier, dossier.id, periodeDebut, periodeFin, null)
    nbPiecesTotal += resultat.nbPieces
    manquantes.push(...resultat.manquantes.map((f) => `${dossier.nom} / ${f}`))
    fait += 1
  }
  onProgression?.(fait, dossiers.length, '')

  const zipBlob = await zip.generateAsync({ type: 'blob' })
  telechargerBlob(`Export_${slugify(cabinetNom)}_${periodeFin}.zip`, zipBlob)

  return { nbDossiers: dossiers.length, nbPiecesTotal, manquantes }
}
