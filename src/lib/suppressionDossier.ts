import { supabase } from './supabase'
import { finDePhrase, messageErreur } from './messageErreur'
import { gesteDuCabinetCoupe } from './coupureDuReseau'
import { LOGO_DES_FACTURES_EXPORTE } from './logoDesFactures'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from './documentsEtDemandes'
import { refusDesFacturesNommees } from './dossierDuCabinet'
import { estDesigneCommeDossierDuCabinet, lireLesFacturesQuiPartent } from './dossierDuCabinetLecture'
import { refusDeLaSuppressionAuDepart } from './departDuClient'
import { lireLeDepartAvantLaSuppression } from './departDuClientLecture'
import { aujourdHuiAParis } from './format'

// Retire tous les fichiers de stockage d'un dossier (pièces + packs, et le logo de ses factures dans le seau `ventes` dès
// que sa migration est en base, étape A5c1, comme l'original d'une facture reprise, sous `imports/<lot>/`, A8d2c) avant
// de supprimer sa ligne —
// la suppression de `dossiers` fait cascader toutes les autres tables (voir migration
// informations_dossier_cascade_suppression, la seule qui manquait), mais Storage n'est pas lié par une
// contrainte de base : sans ce nettoyage explicite, les fichiers resteraient orphelins indéfiniment.
//
// NON BLOQUANT, ET CE N'EST PAS LA MÊME CHOSE QUE MUET. Un échec ici n'empêche pas la suppression du
// dossier — un dossier supprimé sans ses pièces vaut mieux qu'un dossier qui refuse de se supprimer à
// cause d'un fichier récalcitrant. Mais ce qui n'a pas pu être retiré est RENDU, et l'écran le dit :
// jusqu'au 21/09/2026 ni `list()` ni `remove()` ne voyaient leur `{ error }` lu, et un `catch {}`
// avalait le reste. Rien ne recharge le stockage — aucun écran ne le relit jamais — donc l'échec
// n'avait strictement aucun témoin, sur l'action la plus irréversible de l'application.
//
// CE QUE ÇA COÛTE, ET POURQUOI ÇA COMPTE PLUS ICI QU'AILLEURS : les données de patients sont dans les
// FICHIERS, pas dans les tables (RGPD.md §4). « Supprimer un dossier » est le geste auquel se ramène
// une demande d'effacement ; s'il laisse les fichiers en place sans le dire, le cabinet croit avoir
// effacé ce qui est toujours là. Et la ligne `dossiers` venant d'être supprimée, plus aucun écran ne
// peut les retrouver ensuite.
//
// `list()` du client Storage plafonne à 100 entrées par défaut, sans le dire : au-delà, le reste
// serait resté en place indéfiniment. On pagine donc explicitement jusqu'à épuisement.
const TAILLE_PAGE = 100

export interface NettoyageStockage {
  /** Fichiers qu'on a su recenser et tenté de retirer. */
  demandes: number
  /** Fichiers que le stockage confirme avoir retirés. */
  retires: number
  /** Ce que le stockage a refusé de retirer, avec la raison — jamais un simple compte. */
  echecs: { chemin: string; raison: string }[]
  /**
   * L'inventaire lui-même est douteux : une lecture refusée, une exception. **On ne peut pas
   * recenser ce qu'on n'a pas lu** — même arbitrage que le pack, qui REFUSE plutôt que d'annoncer un
   * total bâti sur une lecture partielle. Ici on ne peut pas refuser (le dossier part quand même),
   * alors on dit qu'on ne sait pas.
   */
  inventaireIncomplet: boolean
}

function vide(): NettoyageStockage {
  return { demandes: 0, retires: 0, echecs: [], inventaireIncomplet: false }
}

function fusionner(a: NettoyageStockage, b: NettoyageStockage): NettoyageStockage {
  return {
    demandes: a.demandes + b.demandes,
    retires: a.retires + b.retires,
    echecs: [...a.echecs, ...b.echecs],
    inventaireIncomplet: a.inventaireIncomplet || b.inventaireIncomplet,
  }
}

/**
 * Liste un chemin en entier, et DIT si elle n'a pas pu.
 *
 * Une lecture refusée rend `data: null`, indiscernable d'un dossier vide : c'est la famille « une
 * lecture dont l'échec ressemble à un résultat vide ». Confondre les deux ferait retirer ZÉRO fichier
 * en annonçant que tout est propre.
 */
// Les seaux qu'un dossier occupe sous `<dossier>/`. Le seau `ventes` (le logo des factures, `<dossier>/logos/…`) n'en est
// que sa migration en base (`LOGO_DES_FACTURES_EXPORTE`) : avant, le lister rendrait une erreur — un seau absent —, et
// chaque suppression dirait un inventaire incomplet. Seul le chef du cabinet du dossier y supprime un fichier — celui qui
// seul supprime un dossier (`dossiers_delete`) : c'est ce geste-ci qui le vide.
// Le seau `documents-cabinet` (B2 : les documents que le cabinet met à disposition, `<dossier>/<document>/<fichier>`) n'en
// est que sa migration en base (`DOCUMENTS_ET_DEMANDES_PREVUS`), pour la même raison ; sa suppression est au même chef.
type SeauDuDossier = 'pieces' | 'packs' | 'ventes' | 'documents-cabinet'

/** Les seaux qu'une suppression de dossier vide, selon les migrations en base : celle du logo, celle des documents (B2). */
export function seauxDuDossier(logoEnBase: boolean, documentsEnBase: boolean): SeauDuDossier[] {
  return [
    'pieces', 'packs', ...(logoEnBase ? ['ventes' as const] : []), ...(documentsEnBase ? ['documents-cabinet' as const] : []),
  ]
}

async function listerTout(
  bucket: SeauDuDossier,
  chemin: string,
): Promise<{ entrees: { name: string; id: string | null }[]; complete: boolean }> {
  const tout: { name: string; id: string | null }[] = []
  for (let offset = 0; ; offset += TAILLE_PAGE) {
    const { data, error } = await supabase.storage.from(bucket).list(chemin, { limit: TAILLE_PAGE, offset })
    if (error) return { entrees: tout, complete: false }
    if (!data || data.length === 0) return { entrees: tout, complete: true }
    tout.push(...data)
    if (data.length < TAILLE_PAGE) return { entrees: tout, complete: true }
  }
}

// Retire des chemins par lots et rend ceux que le stockage n'a PAS confirmés retirés — refusés avec une erreur, ou acceptés
// sans être rendus (une policy écarte une ligne sans rien lever) —, ainsi que les échecs nommés. Lu par les deux passages.
async function retirerParLots(
  bucket: SeauDuDossier,
  chemins: string[],
): Promise<{ retires: number; restants: string[]; echecs: { chemin: string; raison: string }[] }> {
  let retires = 0
  const restants: string[] = []
  const echecs: { chemin: string; raison: string }[] = []
  // Suppression par lots, pour la même raison que la lecture : une liste trop longue passée d'un
  // coup peut être refusée côté serveur. Un lot qui échoue ne fait pas abandonner les suivants —
  // retirer les neuf dixièmes vaut mieux que rien, à condition de nommer le dixième restant.
  for (let i = 0; i < chemins.length; i += TAILLE_PAGE) {
    const lot = chemins.slice(i, i + TAILLE_PAGE)
    const { data, error } = await supabase.storage.from(bucket).remove(lot)
    if (error) {
      const raison = messageErreur(error, 'retrait refusé par le stockage')
      for (const chemin of lot) echecs.push({ chemin, raison })
      restants.push(...lot)
      continue
    }
    // Le stockage rend les objets qu'il a retirés, sous leur nom complet : ce qu'il ne rend pas est resté.
    const rendus = new Set((data ?? []).map((objet) => objet.name))
    retires += lot.filter((chemin) => rendus.has(chemin)).length
    restants.push(...lot.filter((chemin) => !rendus.has(chemin)))
  }
  return { retires, restants, echecs }
}

// Un chemin compte au plus `PROFONDEUR_MAX` segments sous `<dossier>/`, le fichier compris : une pièce en a un, un pack
// deux (`<période>/<fichier>`), un logo deux (`logos/<fichier>`), l'original d'une facture reprise trois
// (`imports/<lot>/<fichier>`, A8d2a). Elle suit tout sous-dossier que le stockage
// rend, jusqu'au fichier, quel que soit le seau et quel que soit le drapeau d'une migration : jusqu'au 11/11/2026 elle ne
// descendait que d'un niveau, et `imports/<lot>/<fichier>` serait resté en place, le lot compté pour un fichier (A8d2c).
// Plus bas que cette borne, rien de ce que l'application range : un sous-dossier plus profond ne se suit pas, il se DIT
// (inventaire incomplet), comme une lecture refusée.
export const PROFONDEUR_MAX = 6

// Les fichiers sous `chemin`, en profondeur et dans l'ordre que le stockage rend. Un id null signale un sous-dossier
// (convention Supabase Storage) — un pack range son ZIP/Excel sous `dossierId/période-timestamp/` (packGenerator.ts), un
// logo de facture sous `dossierId/logos/` (logoDesFactures.ts), l'original d'une facture reprise sous
// `dossierId/imports/<lot>/` (bornesStockage.ts, `cheminDUnOriginal`) ; une pièce, elle, est un fichier direct.
async function recenser(
  bucket: SeauDuDossier,
  chemin: string,
  profondeur: number,
  resultat: NettoyageStockage,
): Promise<string[]> {
  const { entrees, complete } = await listerTout(bucket, chemin)
  if (!complete) resultat.inventaireIncomplet = true
  const chemins: string[] = []
  for (const entree of entrees) {
    const complet = `${chemin}/${entree.name}`
    if (entree.id !== null) {
      chemins.push(complet)
    } else if (profondeur + 1 >= PROFONDEUR_MAX) {
      resultat.inventaireIncomplet = true
    } else {
      chemins.push(...(await recenser(bucket, complet, profondeur + 1, resultat)))
    }
  }
  return chemins
}

// Le premier passage, avant la ligne du dossier : il rend aussi ce qui est resté, que le second passage reprend.
async function viderDossierDuStockage(
  bucket: SeauDuDossier,
  dossierId: string,
): Promise<NettoyageStockage & { restants: string[] }> {
  const resultat = { ...vide(), restants: [] as string[] }
  try {
    const chemins = await recenser(bucket, dossierId, 0, resultat)
    if (chemins.length === 0) return resultat
    resultat.demandes = chemins.length

    const { retires, restants, echecs } = await retirerParLots(bucket, chemins)
    resultat.retires = retires
    resultat.restants = restants
    resultat.echecs.push(...echecs)
  } catch (err) {
    // Une exception (réseau coupé, etc.) laisse forcément l'inventaire dans le flou : on ne sait plus
    // ce qui a été retiré ni ce qui reste. Elle ne fait pas échouer la suppression du dossier, mais
    // elle ne se tait pas non plus.
    resultat.inventaireIncomplet = true
    resultat.echecs.push({ chemin: `${bucket}/${dossierId}`, raison: messageErreur(err, 'nettoyage interrompu') })
  }
  return resultat
}

/** Ce qu'un refus de la ligne dit du stockage, que le premier passage a déjà vidé (en tout ou en partie, ou sans le savoir). */
export const FICHIERS_PEUT_ETRE_RETIRES = 'Ses fichiers ont pu être retirés du stockage avant ce refus : vérifiez ses pièces avant tout autre geste.'

/** Le refus d'une ligne que la base n'a pas rendue, le stockage déjà vidé : il le dit, sans rien affirmer d'autre. */
export const DOSSIER_NON_RETIRE = 'Le dossier n’a pas été supprimé : la base ne l’a pas laissé retirer (seul le chef du cabinet du '
  + `dossier le supprime). ${FICHIERS_PEUT_ETRE_RETIRES}`

/**
 * Le dossier introuvable avant tout retrait. Ce geste-ci n'a rien retiré, mais un geste PRÉCÉDENT, dont la réponse s'est perdue, a pu
 * retirer la ligne (relecture adverse du 26/12/2026, suppression-dossier#1) : « rien n'a été supprimé » serait faux.
 */
export const DOSSIER_INTROUVABLE = 'Le dossier est introuvable, ou ce compte n’y a pas accès : ce geste n’a rien retiré. Si une '
  + 'suppression précédente est restée sans réponse, il est peut-être déjà supprimé : relisez la liste des dossiers.'

/**
 * L'erreur de la ligne, rendue APRÈS le premier passage du stockage (relecture adverse du 26/12/2026, suppression-dossier#1). Elle
 * partait telle quelle, et l'écran la disait comme un échec simple, à réessayer : elle dit maintenant ce que le stockage a peut-être
 * perdu — des fichiers retirés, ou un inventaire dont on ne sait rien. Une réponse perdue (une coupure, une passerelle) ne dit pas
 * « n'a pas été supprimé » : la ligne est peut-être partie, la liste des dossiers tranche.
 */
export function erreurDeLaLigneApresLeStockage(error: unknown, premiers: readonly NettoyageStockage[]): Error {
  const stockageTouche = premiers.some((p) => p.retires > 0 || p.inventaireIncomplet)
  const coupee = gesteDuCabinetCoupe(
    error,
    stockageTouche ? 'le dossier est peut-être supprimé, et ses fichiers ont pu être retirés du stockage' : 'le dossier est peut-être supprimé',
    'la liste des dossiers',
  )
  if (coupee !== null) return new Error(coupee, { cause: error })
  const raison = finDePhrase(`Le dossier n’a pas été supprimé : ${messageErreur(error, 'la base a refusé la suppression')}`)
  return new Error(stockageTouche ? `${raison} ${FICHIERS_PEUT_ETRE_RETIRES}` : raison, { cause: error })
}

/** Le refus de la suppression lu avant tout retrait (le prédicat de `dossiers_delete`), sinon nul. */
export const SUPPRESSION_AU_CHEF = 'Seul le chef du cabinet du dossier le supprime : rien n’a été supprimé.'

async function refusDeLAppelant(dossierId: string): Promise<string | null> {
  const { data: ligne, error } = await supabase.from('dossiers').select('cabinet_id').eq('id', dossierId).maybeSingle()
  if (error) return `Le dossier n’a pas pu être relu avant sa suppression : rien n’a été supprimé (${messageErreur(error, 'raison inconnue')}).`
  const cabinetId = (ligne as { cabinet_id?: unknown } | null)?.cabinet_id
  if (typeof cabinetId !== 'string') return DOSSIER_INTROUVABLE
  const { data: chef, error: erreurChef } = await supabase.rpc('est_chef_du_cabinet', { p_cabinet_id: cabinetId })
  if (erreurChef) return `Le rôle du compte n’a pas pu être lu avant la suppression : rien n’a été supprimé (${messageErreur(erreurChef, 'raison inconnue')}).`
  return chef === true ? null : SUPPRESSION_AU_CHEF
}

/**
 * Supprime définitivement un dossier et tout ce qui lui est rattaché — pièces, écritures,
 * immobilisations, accès clients, factures, etc. (cascade en base) — plus ses fichiers de stockage.
 *
 * Irréversible : voir ConfirmationSuppression, qui impose de taper le nom du dossier avant d'appeler
 * cette fonction. La ligne `dossiers` elle-même reste protégée par RLS (dossiers_delete =
 * est_chef_du_cabinet) — mais une policy qui écarte une ligne ne lève rien : elle rend ZÉRO ligne. La condition se lit donc
 * AVANT de vider le stockage (`refusDeLAppelant`), et la ligne retirée se lit (`.select('id')`) : aucune ligne rendue lève.
 *
 * REND le bilan du nettoyage de stockage. L'appelant doit le montrer quand il n'est pas propre — voir
 * `nettoyageAMontrer`.
 *
 * LE DOSSIER DU CABINET (ligne 47, LM2) se supprime par le chef de son cabinet, ses factures avec lui (la garde de la
 * migration `dossier_du_cabinet`, LM1-Q1 (B)), après une confirmation qui NOMME ces factures (`facturesNommees`, leurs
 * identifiants). La base ne confirme rien, et le stockage se vide AVANT la ligne : la désignation se lit donc D'ABORD, puis
 * les factures, relues en entier, doivent être exactement celles que la confirmation a nommées ; un écart — ou une lecture
 * qui échoue — lève avant tout retrait. `qui` est obligatoire : un appelant qui
 * l'oublierait ne compile pas.
 */
export async function supprimerDossierDefinitivement(
  dossierId: string, qui: { superAdministrateur: boolean; facturesNommees?: readonly string[] },
): Promise<NettoyageStockage> {
  if (await estDesigneCommeDossierDuCabinet(dossierId)) {
    const lues = await lireLesFacturesQuiPartent(dossierId)
    if (lues.etat !== 'lue') {
      throw new Error(`Les factures du dossier du cabinet n’ont pas pu être relues : rien n’a été supprimé (${lues.motif}).`)
    }
    const refus = refusDesFacturesNommees(qui.facturesNommees ?? null, lues.factures)
    if (refus !== null) throw new Error(refus)
  }
  // LE DÉPART D'UN CLIENT (ligne 44, INAL5 : la migration `depart_du_client`). La base refuse la ligne d'un dossier conservé
  // avant son terme, ou qui porte un exercice validé dont le paquet d'archive n'a pas été téléchargé — sauf au
  // super-administrateur. Elle ne refuse que la LIGNE : la condition se lit donc ici, AVANT de vider le stockage, et une
  // lecture qui échoue lève sans rien retirer. Rien ne se lit le drapeau baissé.
  const depart = await lireLeDepartAvantLaSuppression(dossierId)
  if (depart !== null && depart.etat === 'lue') {
    const refusDuDepart = refusDeLaSuppressionAuDepart({
      superAdministrateur: qui.superAdministrateur, conservation: depart.conservation, exercices: depart.exercices,
      paquets: depart.paquets, jour: aujourdHuiAParis(),
    })
    if (refusDuDepart !== null) throw new Error(refusDuDepart)
  }
  // QUI PEUT RETIRER LA LIGNE, LU AVANT LE STOCKAGE (relecture adverse de « créer un dossier et le régler », 12/12/2026). Le
  // stockage d'un dossier s'ouvre à tout compte qui le suit (`admin_du_dossier`), sa ligne au seul chef de son cabinet
  // (`dossiers_delete` = `est_chef_du_cabinet(cabinet_id)`), et une policy qui écarte la ligne ne lève rien : un membre de
  // l'équipe aurait vidé le stockage, la ligne restée, et l'écran aurait navigué comme sur un succès. Le prédicat même de la
  // policy se lit ici, par la fonction de la base, sur le cabinet du dossier relu ; un doute lève sans rien retirer.
  const refus = await refusDeLAppelant(dossierId)
  if (refus !== null) throw new Error(refus)
  const seaux = seauxDuDossier(LOGO_DES_FACTURES_EXPORTE, DOCUMENTS_ET_DEMANDES_PREVUS)
  const premiers = await Promise.all(seaux.map((seau) => viderDossierDuStockage(seau, dossierId)))
  // La ligne retirée se lit : zéro ligne rendue (la policy l'a écartée — un rôle changé entre la lecture et ce geste), c'est un
  // refus, jamais un succès.
  const { data: retiree, error } = await supabase.from('dossiers').delete().eq('id', dossierId).select('id').maybeSingle()
  if (error) throw erreurDeLaLigneApresLeStockage(error, premiers)
  if (!retiree) throw new Error(DOSSIER_NON_RETIRE)
  // LE SECOND PASSAGE (ligne 44, INAL1 : la migration `piece_figee_dans_le_stockage`). Le stockage garde le fichier d'une
  // pièce figée — une écriture validée la cite, ou son bien — et d'une source que la révision cite, tant que sa ligne
  // existe : le premier passage les laisse, sans erreur. La ligne du dossier partie, ses pièces sont parties avec elle, et
  // plus rien ne fige ces fichiers : on les reprend, et seulement eux. Le premier passage reste AVANT la ligne : la lecture
  // et la suppression d'un fichier passent par `admin_du_dossier`, qui lit la ligne du dossier — sans elle, le chef du
  // cabinet ne voit plus rien du dossier ; seul le super-administrateur les atteint encore. Pour un chef qui ne l'est pas,
  // ce second passage ne retire rien, et le bilan compte ce qui reste (question INAL12-Q1). Un fichier qu'une pièce figée
  // d'un AUTRE dossier désigne reste, lui, gardé.
  // LES ORIGINAUX DES FACTURES REPRISES (ligne 51.5, A8D2A-Q1 : la migration `originaux_retenus_par_leur_import`, préparée).
  // Le seau `ventes` retient l'original d'un import qui existe : le premier passage le laisse, sans erreur. Mais là, le
  // second passage n'attend pas le super-administrateur : la ligne du dossier partie, la base a rendu ses originaux au
  // cabinet du dossier (`originaux_liberes`, un déclencheur de la suppression), et la lecture et la suppression du seau les
  // ouvrent à son chef (`original_libere`) — tout chef retire donc le dossier entier d'un seul geste, ce code inchangé.
  // Un second passage qui échoue (le réseau) laisse la libération en base : le bilan le compte, comme tout reste.
  const bilans = await Promise.all(
    premiers.map(async ({ restants, ...premier }, i) => {
      if (restants.length === 0) return premier
      try {
        const second = await retirerParLots(seaux[i], restants)
        const reprises = new Set(restants)
        return {
          ...premier,
          retires: premier.retires + second.retires,
          // Un échec du premier passage que le second a levé n'en est plus un ; ce qui reste porte la raison la plus récente.
          echecs: [...premier.echecs.filter((e) => !reprises.has(e.chemin)), ...second.echecs],
        }
      } catch (err) {
        return { ...premier, inventaireIncomplet: true, echecs: [...premier.echecs, { chemin: `${seaux[i]}/${dossierId}`, raison: messageErreur(err, 'nettoyage interrompu') }] }
      }
    }),
  )
  return bilans.reduce(fusionner, vide())
}

/**
 * Le bilan mérite-t-il d'être montré ?
 *
 * Fonction pure, à part de l'écran, pour la même raison que `detailPiecesSansDate` : un avertissement
 * permanent cesse d'être lu et emporte ses voisins dans son discrédit. Celui-ci ne paraît que quand
 * il apprend quelque chose — un fichier resté en place, ou un inventaire dont on ne sait rien.
 */
export function nettoyageAMontrer(bilan: NettoyageStockage): boolean {
  return bilan.inventaireIncomplet || bilan.echecs.length > 0 || bilan.retires < bilan.demandes
}

/**
 * Ce qu'on dit au cabinet, en clair. Rendu vide quand il n'y a rien à dire.
 *
 * Nomme la CONSÉQUENCE et pas seulement le fait : « des fichiers sont restés » ne dit pas qu'ils ne
 * sont plus rattachés à rien, ni que c'est le geste d'effacement qui vient d'être incomplet.
 */
export function messageNettoyage(bilan: NettoyageStockage): string {
  if (!nettoyageAMontrer(bilan)) return ''
  const restes = bilan.demandes - bilan.retires
  // L'accord suit le compte, et quand on ne SAIT PAS il reste au générique : « 1 fichier … ces
  // fichiers » se lit comme une phrase mal relue, et on n'écoute pas longtemps un avertissement mal
  // relu.
  const pluriel = bilan.inventaireIncomplet || restes > 1
  const debut = bilan.inventaireIncomplet
    ? "Le dossier est supprimé, mais le stockage n'a pas pu être inventorié en entier : on ne sait pas combien de fichiers y restent"
    : `Le dossier est supprimé, mais ${restes} fichier${restes > 1 ? 's' : ''} n'${restes > 1 ? 'ont' : 'a'} pas pu être retiré${restes > 1 ? 's' : ''} du stockage`
  const raisons = [...new Set(bilan.echecs.map((e) => e.raison))].slice(0, 3)
  const detail = raisons.length > 0 ? ` (${raisons.join(' ; ')})` : ''
  const suite = pluriel
    ? "Ces fichiers ne sont plus rattachés à aucun dossier et aucun écran ne peut les montrer"
    : "Ce fichier n'est plus rattaché à aucun dossier et aucun écran ne peut le montrer"
  return `${debut}${detail}. ${suite} — prévenez l'administrateur pour qu'il ${pluriel ? 'les retire' : 'le retire'} à la main.`
}
