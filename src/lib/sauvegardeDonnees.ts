import { telechargerLeBlob } from './telechargement'
import { supabase } from './supabase'
import { CASE_DOSSIER_PREVUE } from './caseDossier'
import { LOGO_DES_FACTURES_EXPORTE } from './logoDesFactures'
import { ORIGINAUX_DES_IMPORTS_PREVUS } from './bornesStockage'
import { HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS, refusDesHonorairesALaRestauration } from './honorairesALaRestauration'
import { COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU, refusDesComptesALaRestauration } from './compteAuPlanGeneral'
import { REGISTRE_SANS_PART_EN_BASE_PREVU, refusDesPairesALaRestauration } from './registreSansPartPersonnelle'
import { NATURE_TAXABLE_PREVUE, refusDesNaturesTaxablesALaRestauration } from './franchiseDesRecettesTaxables'
import { EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE, refusDesEmpreintesALaRestauration } from './empreinteUniqueAuDossier'
import {
  categoriesCommunesDeLaSauvegarde, refusDesCategoriesCommunes, type LectureDesCategoriesCommunes,
} from './categoriesCommunesALaRestauration'
import { lireLeLogo } from './logoDesFacturesLecture'
import { deposerLeLogo } from './logoDesFacturesEcriture'
import { finDePhrase, messageErreur } from './messageErreur'
import {
  AFFECTATIONS_HORS_PERIMETRE, marqueDesAffectations, type AuteurDeLaSauvegarde, type MarqueDesAffectations,
} from './affectationsHorsDeLaSauvegarde'
import { estUneCoupureDuReseau } from './coupureDuReseau'
import { CreationDuDossierIncertaine, HORS_PERIMETRE_DES_SECRETS, RestaurationInterrompue, type DossierPartiel } from './restaurationInterrompue'
import {
  EXPLICATION_DEJA_LA, EXPLICATION_REDEPOSE, VERSION_SAUVEGARDE, bilanDesLogos, ecartsDesLogos, explicationDuDepotEchoue,
  logoInclus, logoSauvegarde, logosDesVersions, planDesLogos, type FichierDeSauvegarde, type LogoManquant, type LogoRestaure,
  type LogosDuManifeste,
} from './sauvegardeLogos'
import {
  clePrimaire,
  comptesRequis,
  estLignePartagee,
  identiteLigne,
  identiteRestauree,
  liensPerdus,
  parentsHorsPlan,
  planExportDossier,
  planReinsertion,
  referencesExternes,
  sansAnciennesNotes,
  contenuALaRestauration,
  tablesSansChemin,
  violationsOrdre,
  COLONNES_GENEREES,
  ORDRE_RESTAURATION,
  PARENTS_HORS_PLAN_VOULUS,
  type CheminDossier,
  type ComptesRequis,
  type LienPerdu,
  type ReferenceExterne,
} from './sauvegarde'
import { accorder, accorderLeGroupe, nombreEcrit } from './pluriel'

// La lecture réelle d'un dossier, en face du socle de `sauvegarde.ts` qui, lui, ne parle jamais au
// réseau. La séparation n'est pas de la coquetterie : l'ordre des tables, la carte des chemins et les
// contrôles sont de la logique pure, donc rejoués à chaque exécution de la suite de tests. Ici il n'y
// a que l'accès à la base — et c'est la partie qui se trompe le moins.
//
// Ce que cette sauvegarde contient : les lignes de base d'un dossier, et depuis le format 2 (étape A5c2b) le fichier de
// chaque logo des factures que ses versions des paramètres désignent (src/lib/sauvegardeLogos.ts). Ce qu'elle ne contient
// pas, et qui est dit en toutes lettres dans son manifeste : les autres fichiers du stockage (l'export de pack les couvre
// déjà), les comptes utilisateurs, la ligne `cabinets` du cabinet propriétaire, le catalogue des rôles comptables
// (`roles_comptables`), posé par migration dans toute base, et depuis RESTAU-Q3 (09/11/2026) les connexions et les
// compteurs de numérotation, que leurs tables sans policy rendent vides (src/lib/restaurationInterrompue.ts).

/** Nombre de lignes lues par aller-retour. Voir `lireToutesLesLignes` pour ce qui en dépend. */
export const TAILLE_PAGE = 500

// PostgREST passe les valeurs d'un `in` dans l'URL : une liste trop longue produit une requête que le
// serveur refuse. On la découpe donc, et les tranches se recollent — le découpage ne doit décider de
// rien, pas plus ici que pour la réinsertion.
const TAILLE_TRANCHE_IN = 200

/** Ce qui décrit la sauvegarde sans être la sauvegarde : de quoi la juger avant de la restaurer. */
export interface Manifeste {
  /** Le format de ce fichier. Une sauvegarde plus récente que le code qui la lit doit être refusée. */
  version: number
  dossierId: string
  dossierNom: string
  cabinetId: string
  /** L'instant de la lecture, en ISO — pas une date civile : c'est un instant, pas un jour. */
  faiteLe: string
  /** Le compte de lignes par table, tel que la base l'a annoncé et tel qu'on l'a relu. */
  lignesParTable: Record<string, number>
  comptes: ComptesRequis
  referencesExternes: ReferenceExterne[]
  liensPerdus: LienPerdu[]
  /** Ce que cette sauvegarde ne contient pas, dit plutôt que sous-entendu. */
  horsPerimetre: string[]
  /**
   * Format 2 (étape A5c2b) : les logos des factures que les versions désignent — ceux que la sauvegarde porte (`fichiers`),
   * et ceux qui lui manquent, avec leur raison. Absent d'une sauvegarde au format 1, qui ne porte aucun fichier.
   */
  logos?: LogosDuManifeste
  /**
   * Présent sur une sauvegarde faite par un membre de l'équipe, qui ne lit pas `dossier_assignations` (12/12/2026,
   * lib/affectationsHorsDeLaSauvegarde.ts) : elle ne porte pas les affectations, et la restauration le dit. Facultatif : un
   * fichier d'avant, ou fait par le chef, n'en a pas, et se lit comme hier (`VERSION_SAUVEGARDE` inchangée).
   */
  affectationsDesMembres?: MarqueDesAffectations
}

export interface SauvegardeDossier {
  manifeste: Manifeste
  contenu: Record<string, Record<string, unknown>[]>
  /** Format 2 : le fichier de chaque logo porté, ses octets en base64 ; absent d'une sauvegarde au format 1. */
  fichiers?: FichierDeSauvegarde[]
}

// La version du format : 2 depuis l'étape A5c2b (les fichiers des logos). Elle vit dans le module pur des logos, que la
// lecture du fichier de sauvegarde juge sans importer le client de la base. À incrémenter dès que la forme du fichier change.
export { VERSION_SAUVEGARDE }

// Ce qu'une sauvegarde de données ne remplace pas. Écrit dans le manifeste, et pas seulement ici :
// une sauvegarde qu'on croit complète est pire qu'une sauvegarde qu'on sait partielle, parce qu'on
// ne prépare rien pour combler ce qu'on ignore.
const HORS_PERIMETRE = [
  // Jusqu'au 28/12/2026 : « ils sont couverts par l’export de pack », ce qui était faux — un pack ne porte que les pièces validées
  // et datées de sa période (relecture adverse du 26/12/2026, sauvegarde#1). Une sauvegarde déjà téléchargée garde son manifeste.
  'Les fichiers eux-mêmes (pièces de tout statut et leurs versions lisibles, documents, packs) restent dans le stockage : cette '
    + 'sauvegarde n’en porte aucun. La copie des fichiers du tableau de bord met à l’abri ceux des pièces et des documents, relus à '
    + 'leur empreinte ; un pack ne porte que les pièces validées et datées de sa période.',
  'Les comptes utilisateurs (auth.users) ne sont ni lus ni restaurés. Voir `comptes` : trois tables en exigent, et refusent NULL.',
  'La ligne du cabinet propriétaire n’est pas incluse : elle doit exister dans la base d’arrivée. Voir `referencesExternes`.',
  'Le catalogue des rôles comptables n’est pas inclus : une migration le pose dans toute base, qui doit connaître chaque rôle que le plan du dossier désigne. Voir `referencesExternes`.',
  // RESTAU-Q3 : les connexions et les compteurs de numérotation, lus à zéro ligne (aucune policy), et ce qu'il faut
  // refaire après une restauration. Une sauvegarde d'avant ne les nomme pas : l'écran de la restauration les ajoute.
  ...HORS_PERIMETRE_DES_SECRETS,
]

// Le logo des factures (seau `ventes`) n'est ni une pièce ni un pack : l'export de pack ne le porte pas. Depuis le format 2
// (étape A5c2b), cette sauvegarde porte le fichier de chaque logo qu'une version désigne ; ce qu'elle ne porte pas du seau —
// un fichier qu'aucune version ne désigne, un logo désigné qui n'a pas pu être lu — se dit ici et dans `logos.manquants`,
// dès que la migration est en base.
export const LOGO_HORS_PERIMETRE = 'Du seau `ventes`, cette sauvegarde ne porte que le logo des factures que les versions des paramètres désignent (`fichiers`, leur empreinte SHA-256 vérifiée à la lecture) : un fichier du seau qu’aucune version ne désigne n’y est pas, et un logo désigné qui n’a pas pu être lu est nommé dans `logos.manquants`, avec sa raison.'

// L'original d'une facture reprise (seau `ventes`, sous `<dossier>/imports/<lot>/`, migration `originaux_des_imports`,
// A8d2a) est un FICHIER : « une sauvegarde n'est pas un pack ». Elle en porte les lignes, avec le chemin et l'empreinte de
// chaque fichier ; la copie des fichiers les porte tous (INAL6), l'export de pack ceux de sa période (A8d2c). Dit dès que la
// migration est en base, comme le logo.
export const ORIGINAUX_HORS_PERIMETRE = 'Les originaux des factures reprises de l’ancien logiciel (seau `ventes`, sous `<dossier>/imports/<lot>/`) ne sont pas inclus : cette sauvegarde porte leurs lignes (`imports_factures`, `factures_importees`), avec le chemin et l’empreinte SHA-256 de chaque fichier ; les fichiers eux-mêmes se mettent à l’abri par la copie des fichiers du tableau de bord, l’export de pack (dossier `Factures_reprises/`) portant ceux de sa période, et se reversent au seau à ces chemins.'

/** Ce qu'une sauvegarde de données ne remplace pas, selon que les migrations du logo et des originaux sont en base. */
export function horsPerimetre(logo: boolean, originaux: boolean): string[] {
  return [...HORS_PERIMETRE, ...(logo ? [LOGO_HORS_PERIMETRE] : []), ...(originaux ? [ORIGINAUX_HORS_PERIMETRE] : [])]
}

// LES LOGOS D'UN DOSSIER, LUS POUR SA SAUVEGARDE (étape A5c2b). Un à un, par la session de qui sauvegarde : le seau ne rend
// un fichier qu'à une session que ses policies admettent (le cabinet du dossier). Chaque logo désigné est relu et vérifié par
// `lireLeLogo` — le même juge que l'écran du logo —, qui ne rejette jamais : un fichier absent, refusé, illisible ou d'une
// autre empreinte devient un MANQUE nommé, et la sauvegarde continue (question A5C2B-Q1).
async function lireLesLogos(contenu: Record<string, Ligne[]>): Promise<{ logos: LogosDuManifeste; fichiers: FichierDeSauvegarde[] }> {
  const fichiers: FichierDeSauvegarde[] = []
  const manquants: LogoManquant[] = []
  for (const logo of logosDesVersions(contenu)) {
    const issue = await logoSauvegarde(logo, await lireLeLogo(logo))
    if ('fichier' in issue) fichiers.push(issue.fichier)
    else manquants.push(issue.manquant)
  }
  return { logos: { inclus: fichiers.map(logoInclus), manquants }, fichiers }
}

/** L'étape des logos, annoncée à la progression après les tables. */
export const ETAPE_DES_LOGOS = 'ventes (logos des factures)'

type Ligne = Record<string, unknown>

// Lit une table entière, par tranches, et REFUSE de rendre un résultat qu'elle ne peut pas prouver
// complet.
//
// Deux pièges, tous deux muets :
//
// 1. Une lecture par tranches sans ordre total rend des doublons et des trous. Postgres n'est pas tenu
//    de rendre les lignes dans le même ordre d'une tranche à l'autre, et il ne s'en cache pas : rien
//    ne le signale. D'où le tri sur la clé primaire — la vraie, pas `id`, que six tables n'ont pas.
//
// 2. Le compte annoncé par la base et le nombre de lignes effectivement recollées doivent coïncider.
//    S'ils diffèrent, c'est qu'une écriture a eu lieu pendant la lecture : la sauvegarde serait alors
//    un instantané déchiré, cohérent nulle part. Mieux vaut la refuser et recommencer — une
//    sauvegarde qu'on ne peut pas dire complète ne vaut pas mieux qu'une absence de sauvegarde, à
//    ceci près qu'elle rassure.
async function lireToutesLesLignes(
  table: string,
  colonnes: string,
  filtrer: (requete: ReturnType<typeof requeteDeBase>) => ReturnType<typeof requeteDeBase>,
): Promise<Ligne[]> {
  const tri = clePrimaire(table)
  const lignes: Ligne[] = []
  let annonce: number | null = null
  // LE POINT 2 NE TENAIT PAS SEUL (lectures-socle#1, 01/01/2027) : une écriture passée entre deux tranches, AVANT la position lue,
  // décale les lignes sans rompre l'égalité finale — une insertion fait relire une ligne déjà reçue (un doublon de clé primaire,
  // que la restauration refuse), une suppression en fait sauter une (perdue en silence). Deux indices le disent : le compte annoncé
  // qui change d'une tranche à l'autre, et une clé primaire d'une tranche précédente qui revient (jugée quand la ligne porte
  // toute sa clé). Une suppression avant la position lue et une insertion après elle, au même compte, restent hors de portée :
  // seul un instantané les verrait.
  const clesRecues = new Set<string>()

  for (let debut = 0; ; debut += TAILLE_PAGE) {
    let requete = filtrer(requeteDeBase(table, colonnes))
    for (const colonne of tri) requete = requete.order(colonne) as typeof requete
    const { data, error, count } = await requete.range(debut, debut + TAILLE_PAGE - 1)
    if (error) throw error
    if (count != null) {
      if (annonce != null && count !== annonce) {
        throw new Error(
          `Sauvegarde refusée : la table « ${table} » annonçait ${accorder(annonce, 'ligne')}, puis ${nombreEcrit(count)} pendant sa lecture. ` +
            'Une écriture a eu lieu pendant la lecture — relancer la sauvegarde.',
        )
      }
      annonce = count
    }
    const lot = (data ?? []) as unknown as Ligne[]
    const cles = lot.flatMap((ligne) => (tri.every((c) => ligne[c] !== undefined) ? [JSON.stringify(tri.map((c) => ligne[c]))] : []))
    if (cles.some((cle) => clesRecues.has(cle))) {
      throw new Error(
        `Sauvegarde refusée : une ligne de la table « ${table} » est revenue dans deux tranches de sa lecture. ` +
          'Une écriture a eu lieu pendant la lecture — relancer la sauvegarde.',
      )
    }
    for (const cle of cles) clesRecues.add(cle)
    lignes.push(...lot)
    if (!data || data.length < TAILLE_PAGE) break
  }

  // SANS COMPTE ANNONCÉ, ON NE PEUT PAS DIRE QUE LA LECTURE EST COMPLÈTE — donc on refuse, et c'est
  // ce que le point 2 ci-dessus promettait sans le tenir : le contrôle ne se déclenchait QUE si la
  // base avait annoncé un total. Sans total, la boucle s'arrête sur une tranche plus courte que
  // demandée — le seul indice de fin dont elle dispose, et il est FAIBLE, un plafond serveur plus bas
  // que `TAILLE_PAGE` la produisant aussi (voir le point 1 de `lectureComplete.ts`). La sauvegarde
  // repartait alors amputée, sans un mot, et c'est mot pour mot ce que l'en-tête de cette fonction
  // désigne comme pire qu'une absence de sauvegarde : « à ceci près qu'elle rassure ».
  //
  // `lireTout` tranche déjà ce cas dans l'autre sens (`complete: false`, « la base n'a pas annoncé de
  // total ») : le garde était donc plus strict sur un BANDEAU d'écran que sur le fichier dont on
  // restaure. Ici il n'y a pas d'appelant à qui laisser le choix — une sauvegarde incomplète ne vaut
  // rien —, donc on lève.
  if (annonce == null) {
    throw new Error(
      `Sauvegarde refusée : la table « ${table} » n'a annoncé aucun total, et ${accorderLeGroupe(lignes.length, 'ligne[s] [a|ont] été [lue|lues]')}. ` +
        'Impossible de dire si la lecture est complète — relancer la sauvegarde.',
    )
  }
  if (annonce !== lignes.length) {
    throw new Error(
      `Sauvegarde refusée : la table « ${table} » annonce ${annonce} lignes et ${lignes.length} ont été lues. ` +
        'Une écriture a eu lieu pendant la lecture — relancer la sauvegarde.',
    )
  }
  return lignes
}

// Les colonnes, toujours nommées par l'appelant : `*` pour les lignes d'un dossier, que la sauvegarde emporte entières ; la seule
// clé pour une table que la restauration ne fait que CONSULTER. `cabinets` refuse `*` à un connecté depuis
// `plafonds_hors_du_client` (OPT1-Q3, 245, 20/11/2026) : sa vérification par `*` arrêtait toute restauration (relevé le 12/12/2026).
function requeteDeBase(table: string, colonnes: string) {
  return supabase.from(table).select(colonnes, { count: 'exact' })
}

// Lit les lignes d'une table selon le chemin déclaré pour elle. Le `switch` est exhaustif par
// construction : un accès ajouté à `CheminDossier` sans être traité ici ne compile pas, plutôt que de
// rendre zéro ligne en silence.
async function lireSelonChemin(
  table: string,
  chemin: CheminDossier,
  dossierId: string,
  contenu: Record<string, Ligne[]>,
): Promise<Ligne[]> {
  switch (chemin.acces) {
    case 'le_dossier':
      return lireToutesLesLignes(table, '*', (r) => r.eq('id', dossierId))

    case 'direct':
      return lireToutesLesLignes(table, '*', (r) => r.eq('dossier_id', dossierId))

    case 'partage':
      // Les lignes du dossier ET celles partagées par tout le cabinet (`dossier_id` nul). Un `eq`
      // seul écarterait les secondes sans le dire — c'est ce qui rendait zéro catégorie sur les
      // données réelles, alors que toutes les pièces catégorisées en pointaient une.
      return lireToutesLesLignes(table, '*', (r) => r.or(`dossier_id.eq.${dossierId},dossier_id.is.null`))

    case 'par_parent': {
      // Les identifiants sont ceux du parent DÉJÀ LU : le plan garantit qu'il l'a été avant (voir
      // `tablesSansChemin`, motif `parent_lu_trop_tard`).
      const identifiants = (contenu[chemin.parent] ?? []).map((l) => String(l.id))
      // Pas de garde sur la liste vide : la boucle ci-dessous ne s'exécute alors pas, donc aucune
      // requête ne part — un `in ()` que PostgREST refuserait n'est jamais formé. Un `if` de plus
      // aurait dit la même chose sans rien changer, et aucun test n'aurait pu l'en distinguer.
      const lignes: Ligne[] = []
      for (let i = 0; i < identifiants.length; i += TAILLE_TRANCHE_IN) {
        const tranche = identifiants.slice(i, i + TAILLE_TRANCHE_IN)
        lignes.push(...(await lireToutesLesLignes(table, '*', (r) => r.in(chemin.colonne, tranche))))
      }
      return lignes
    }

    case 'cabinet':
    case 'global':
      // Hors du périmètre d'un dossier — `planExportDossier` ne les propose pas. Le cas est traité
      // pour que le `switch` reste exhaustif, non parce qu'il peut survenir.
      return []
  }
}

// Lit tout un dossier et rend une sauvegarde accompagnée de son verdict.
//
// L'ordre des contrôles compte : ceux qui portent sur le PLAN (l'ordre des tables, la carte des
// chemins, les parents hors plan) sont vérifiés AVANT de lire quoi que ce soit. Ils ne dépendent pas
// des données, donc les laisser pour la fin ferait payer une lecture complète avant d'apprendre que
// le plan lui-même était faux.
//
// `auteur` est OBLIGATOIRE (12/12/2026) : un membre de l'équipe lit zéro affectation, la base lui annonçant un compte exact de
// zéro, et rien d'autre ne le distingue d'un dossier sans membre affecté. Le rôle vient de l'écran, jamais d'un compte de lignes.
export async function exporterDossier(
  dossierId: string,
  auteur: AuteurDeLaSauvegarde,
  onProgression?: (fait: number, total: number, table: string) => void,
): Promise<SauvegardeDossier> {
  const defautsDuPlan = [
    ...violationsOrdre(ORDRE_RESTAURATION).map((v) => `${v.enfant} → ${v.parent} (${v.motif})`),
    ...tablesSansChemin().map((t) => `${t.table} (${t.motif})`),
    ...parentsHorsPlan()
      .filter((p) => !PARENTS_HORS_PLAN_VOULUS.includes(p.parent))
      .map((p) => `${p.parent}, pointée par ${p.pointeePar.join(', ')}, est hors du plan`),
  ]
  if (defautsDuPlan.length > 0) {
    throw new Error(`Sauvegarde refusée, le plan lui-même est en faute :\n${defautsDuPlan.join('\n')}`)
  }

  const { data: dossier, error: erreurDossier } = await supabase
    .from('dossiers')
    .select('id, nom, cabinet_id')
    .eq('id', dossierId)
    .maybeSingle()
  if (erreurDossier) throw erreurDossier
  // Une lecture refusée par RLS rend `null` sans erreur, exactement comme un dossier inexistant :
  // sans ce test, l'export produirait un fichier vide en se disant réussi.
  if (!dossier) throw new Error(`Dossier introuvable ou inaccessible : ${dossierId}`)

  const plan = planExportDossier()
  const contenu: Record<string, Ligne[]> = {}
  const lignesParTable: Record<string, number> = {}
  // Les tables, puis une étape de plus : les logos des factures que les versions lues désignent.
  const total = plan.length + 1

  let fait = 0
  for (const etape of plan) {
    onProgression?.(fait, total, etape.table)
    const lignes = await lireSelonChemin(etape.table, etape.chemin, dossierId, contenu)
    contenu[etape.table] = lignes
    lignesParTable[etape.table] = lignes.length
    fait += 1
  }
  onProgression?.(fait, total, ETAPE_DES_LOGOS)
  // Après les tables : ce sont les versions LUES qui disent quels fichiers emporter.
  const { logos, fichiers } = await lireLesLogos(contenu)
  fait += 1
  onProgression?.(fait, total, '')

  return {
    manifeste: {
      version: VERSION_SAUVEGARDE,
      dossierId,
      dossierNom: String((dossier as { nom?: unknown }).nom ?? ''),
      cabinetId: String((dossier as { cabinet_id?: unknown }).cabinet_id ?? ''),
      // Un instant, pas une date civile : deux sauvegardes du même jour doivent pouvoir se départager.
      faiteLe: new Date().toISOString(),
      lignesParTable,
      comptes: comptesRequis(contenu),
      referencesExternes: referencesExternes(contenu),
      liensPerdus: liensPerdus(contenu),
      horsPerimetre: [
        ...horsPerimetre(LOGO_DES_FACTURES_EXPORTE, ORIGINAUX_DES_IMPORTS_PREVUS),
        ...(auteur === 'membre_de_l_equipe' ? [AFFECTATIONS_HORS_PERIMETRE] : []),
      ],
      logos,
      ...marqueDesAffectations(auteur),
    },
    contenu,
    fichiers,
  }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// La restauration.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Nombre de lignes écrites par aller-retour. Voir la double passe : ce nombre ne décide de rien. */
export const TAILLE_LOT_ECRITURE = 200

export interface ResultatRestauration {
  lignesParTable: Record<string, number>
  /** Lignes partagées trouvées déjà en base, laissées telles quelles plutôt que réécrites. */
  partageesConservees: number
  /** Liens auto-référencés reposés au second passage (les avoirs vers leur facture d'origine). */
  liensReposes: number
  /**
   * Les logos des factures (étape A5c2b), chacun avec son issue : redéposé, déjà là, non redéposé et pourquoi, ou absent de
   * la sauvegarde — rangés par chemin. Un logo qui n'a pas pu revenir se dit ici, jamais en silence.
   */
  logos: LogoRestaure[]
}

/**
 * Un écart entre ce que la sauvegarde contenait et ce que la base contient après restauration. Pour un fichier de logo
 * (`fichier_absent`), `table` est le seau (`ventes`) et `identite` son chemin.
 */
export interface EcartRestauration {
  table: string
  motif: 'ligne_absente' | 'ligne_en_trop' | 'lien_non_repose' | 'valeur_changee' | 'fichier_absent'
  identite: string
}

// UNE LIGNE PRÉSENTE N'EST PAS UNE LIGNE RESTAURÉE (relecture adverse du 27/11/2026). Le verdict ne comparait que la
// PRÉSENCE de chaque ligne, et le lien que la seconde passe repose : une valeur que la base aurait changée à la réinsertion —
// un déclencheur qui pose l'auteur ou l'instant de l'appelant (le super-administrateur qui restaure, « maintenant »), une
// colonne qu'une garde recalcule, une valeur par défaut prise à la place de la sauvegardée — passait au vert, la ligne
// étant là. C'est précisément ce que les gardes des tables récentes évitent une à une (`is_super_admin()` : la ligne
// « telle qu'elle a été écrite ») ; rien ne vérifiait qu'elles l'évitent toutes, ni que la prochaine le fera.
//
// D'où la comparaison, colonne par colonne, de chaque ligne attendue à la ligne relue, sur les colonnes que la SAUVEGARDE
// porte (une colonne née après elle prend sa valeur par défaut : ce n'est pas un écart). Ne se comparent pas : les colonnes
// que la base calcule (`COLONNES_GENEREES`, recalculées, et une sauvegarde d'avant un changement de leur calcul les porte
// autrement) ; le lien de la seconde passe (`lien_non_repose` le dit déjà) ; une ligne PARTAGÉE du cabinet, que la
// restauration laisse telle que la base d'arrivée la porte, par décision (voir `restaurerSauvegarde`). La valeur se compare
// sous sa forme JSON : les deux lignes viennent de PostgREST, la sauvegarde et la relecture, par le même `select('*')`.
export function valeursChangees(
  table: string,
  attendues: ReadonlyMap<string, Record<string, unknown>>,
  trouvees: ReadonlyMap<string, Record<string, unknown>>,
  horsComparaison: ReadonlySet<string> = new Set(),
): EcartRestauration[] {
  const generees = new Set(COLONNES_GENEREES[table] ?? [])
  const ecarts: EcartRestauration[] = []
  for (const [identite, attendue] of attendues) {
    const trouvee = trouvees.get(identite)
    if (!trouvee || estLignePartagee(table, attendue)) continue
    for (const colonne of Object.keys(attendue)) {
      if (generees.has(colonne) || horsComparaison.has(colonne) || attendue[colonne] === undefined) continue
      if (JSON.stringify(attendue[colonne] ?? null) !== JSON.stringify(trouvee[colonne] ?? null)) {
        ecarts.push({ table, motif: 'valeur_changee', identite: `${identite} · ${colonne}` })
      }
    }
  }
  return ecarts
}

// LES COLONNES QU'UNE LIGNE NOMME (défaut relevé le 11/10/2026). Pour un lot, postgrest-js passe à PostgREST l'UNION des
// clés de ses lignes (`columns=`), et PostgREST met NULL dans toute colonne de cette union qu'une ligne omet — pas la
// valeur par défaut que Postgres donne à une colonne absente de la liste d'un INSERT. Une note interne déjà sauvegardée
// (avec son `id`) et une note recopiée d'une ancienne colonne (sans, voir `sansAnciennesNotes`) partaient ensemble : la
// seconde recevait un identifiant NULL, la base refusait le lot (23502), et la restauration s'arrêtait au milieu, les
// tables d'avant déjà écrites.
//
// Une écriture ne porte donc que des lignes qui nomment EXACTEMENT les mêmes colonnes : `columns=` est alors la liste de
// chacune, et ce qu'une ligne omet prend sa valeur par défaut, comme si elle partait seule. Une colonne à `undefined`
// n'est pas nommée, et la ligne part sans elle : JSON ne transmet pas la valeur, mais `Object.keys` mettrait la colonne
// dans `columns=`, donc à NULL. Les lignes d'une sauvegarde (`select('*')`) nomment toutes les mêmes colonnes : leurs
// écritures sont celles d'avant, tranche pour tranche. Les formes partent dans l'ordre où elles paraissent, chacune par
// tranches ; comme la taille du lot, ce découpage ne décide de rien (la seconde passe, les vagues).
//
// Écarté : `defaultToNull: false` (`Prefer: missing=default`). PostgREST passe alors le corps en `jsonb` et fusionne
// CHAQUE ligne de CHAQUE lot avec toutes les valeurs par défaut des colonnes nommées (`fromJsonBodyF`, v12.2.3) : toutes
// les écritures de toutes les restaurations changeraient de chemin — un chemin que l'application n'emprunte nulle part —
// pour un lot que seule une conversion fabrique. Inoffensif sur le catalogue du 11/10/2026 (ni séquence, ni domaine, ni
// colonne `json`) ; une colonne ajoutée demain n'a pas cette garantie.
export function lotsDEcriture(lignes: Record<string, unknown>[]): Record<string, unknown>[][] {
  const parForme = new Map<string, Ligne[]>()
  for (const ligne of lignes) {
    const nommees = Object.keys(ligne).filter((colonne) => ligne[colonne] !== undefined)
    // Une copie pour la seule ligne qui porte un `undefined` : toutes les autres partent telles quelles.
    const envoyee = nommees.length === Object.keys(ligne).length
      ? ligne
      : Object.fromEntries(nommees.map((colonne) => [colonne, ligne[colonne]]))
    const forme = JSON.stringify([...nommees].sort())
    const memeForme = parForme.get(forme)
    if (memeForme) memeForme.push(envoyee)
    else parForme.set(forme, [envoyee])
  }
  const lots: Ligne[][] = []
  for (const memeForme of parForme.values()) {
    for (let i = 0; i < memeForme.length; i += TAILLE_LOT_ECRITURE) lots.push(memeForme.slice(i, i + TAILLE_LOT_ECRITURE))
  }
  return lots
}

// Le motif d'une lecture faite pendant une restauration, sans les mots de la sauvegarde que `lireToutesLesLignes` porte
// (« Sauvegarde refusée : … — relancer la sauvegarde. ») : ce n'est pas une sauvegarde qui se refuse ici.
function motifDUneLectureALaRestauration(e: unknown): string {
  return messageErreur(e, 'la base n’a pas répondu').replace(/^Sauvegarde refusée : /, '').replace(/ — relancer la sauvegarde\.$/, '.')
}

// L'erreur d'une écriture de la restauration, sous le nom de sa table. Son texte passe par `messageErreur` (relecture adverse du
// 26/12/2026, restauration#1) : le message brut d'une erreur de passerelle (« error code: 502 », la page du relais) enchâssé dans
// le nôtre n'était plus reconnu — `estUneErreurDePasserelle` lit le corps du relais EN ENTIER —, et une création du dossier dont la
// réponse s'était perdue passait pour un refus, sans relecture ni retrait proposés ; la phrase française, elle, se reconnaît encore
// enchâssée. L'erreur d'origine reste en `cause`.
function interruption(debut: string, error: unknown): Error {
  return new Error(`${debut} : ${messageErreur(error, 'la base a refusé l’écriture')}`, { cause: error })
}

// `apresLot` est appelé après chaque lot que la base a accepté, et avant le suivant (relecture adverse du 26/12/2026,
// restauration#3) : un arrêt au milieu d'une étape compte ce que ses premiers lots ont écrit.
async function ecrireParLots(table: string, lignes: Ligne[], apresLot: (lot: Ligne[]) => void): Promise<void> {
  for (const lot of lotsDEcriture(lignes)) {
    const { error } = await supabase.from(table).insert(lot)
    // Jamais un `await` sans destructuration : `supabase.from(...)` ne lève pas, l'erreur se lit dans
    // `{ error }`. Une restauration qui avale ses erreurs est une restauration qui rend une base
    // amputée en se disant réussie — c'est précisément ce contre quoi tout ce chantier existe.
    if (error) throw interruption(`Restauration interrompue sur « ${table} »`, error)
    apresLot(lot)
  }
}

/**
 * Le dossier que le manifeste nomme est-il le seul que le contenu porte ? (SAUV2, relecture adverse du 02/12/2026.)
 * L'empreinte du fichier ne couvre que le contenu : un manifeste qui nomme un autre dossier passerait la lecture, puis la
 * restauration jugerait « déjà là » le dossier du manifeste, écrirait celui du contenu, et, sur un arrêt après sa création,
 * ne reconnaîtrait pas le dossier à moitié écrit (`dossierCree`) — l'écran n'en proposerait pas le retrait (RESTAU-Q2), et
 * la vérification relirait le dossier du manifeste. Vide quand tout concorde.
 */
export function refusDuDossierDuManifeste(dossierId: string, contenu: Record<string, Record<string, unknown>[]>): string[] {
  const dossiers = Array.isArray(contenu.dossiers) ? contenu.dossiers : []
  if (dossiers.length === 1 && String(dossiers[0].id) === dossierId) return []
  const portes = dossiers.map((d) => `« ${String(d.id)} »`).join(', ') || 'aucun'
  return [
    `La sauvegarde ne porte pas le seul dossier que son manifeste nomme (« ${dossierId} ») : son contenu en porte ${portes}. `
      + 'Le fichier a été modifié ou mal écrit ; il ne se restaure pas.',
  ]
}

// Remet une sauvegarde en base.
//
// Tout ce qui peut être refusé l'est AVANT la première écriture, et c'est le cœur du dessin. Une
// restauration n'est pas atomique : quarante tables, des milliers de lignes, aucune transaction
// englobante possible depuis un client REST. Un refus à mi-chemin laisse une base à moitié peuplée
// qu'il faut vider à la main, de nuit, sans savoir ce qui est passé. Chaque contrôle déplacé en
// amont est une nuit en moins.
//
// Ce qui n'est JAMAIS fait : écraser une ligne existante, et effacer un lien perdu pour que ça
// passe. Les deux feraient aboutir la restauration, et les deux détruiraient du travail sans le dire.
//
// Ni écrire une colonne que la base calcule (`COLONNES_GENEREES`, l'empreinte du texte lu) : Postgres refuserait le lot
// entier, et la restauration s'arrêterait au milieu — ce qu'elle faisait jusqu'au 11/10/2026 sur tout dossier qui avait
// un texte lu. Le plan de réinsertion la retire de chaque ligne envoyée, et la base la recalcule de ce qui est restauré ;
// une sauvegarde d'avant, qui la porte, se restaure donc telle quelle.
export async function restaurerSauvegarde(
  sauvegarde: SauvegardeDossier,
  onProgression?: (fait: number, total: number, table: string) => void,
): Promise<ResultatRestauration> {
  const { manifeste, contenu } = sauvegarde
  const refus: string[] = []

  if (manifeste.version > VERSION_SAUVEGARDE) {
    refus.push(
      `Cette sauvegarde est au format ${manifeste.version}, ce code n'en connaît que ${VERSION_SAUVEGARDE}. ` +
        'Elle contient peut-être des tables que cette version ne saurait pas réinsérer.',
    )
  }

  refus.push(...refusDuDossierDuManifeste(manifeste.dossierId, contenu))

  const plan = planReinsertion(contenu)
  for (const table of plan.tablesIgnorees) {
    refus.push(`La table « ${table} » est dans la sauvegarde mais pas dans l'ordre de restauration : elle ne serait écrite nulle part.`)
  }
  // Une note des anciennes colonnes que `notes_internes` ne peut pas recevoir (celle d'un dossier) : la restauration ne
  // l'écrit plus nulle part, donc elle la perdrait — elle se refuse (voir `sansAnciennesNotes`).
  refus.push(...sansAnciennesNotes(contenu).refus)
  // Les honoraires d'un dossier du cabinet (HR-Q1) : sans la migration qui ouvre leurs gardes à la restauration, la base les
  // refuserait dans un dossier qu'elle ne désigne pas encore — la restauration s'arrêterait à eux, le dossier à moitié écrit.
  refus.push(...refusDesHonorairesALaRestauration(contenu, HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS))
  // Les lignes du brouillon dont le compte ne commence pas par trois chiffres d'une classe 1 à 8, que la base ne réinsère
  // plus depuis `compte_au_plan_general` (PCG3-Q4, 302, 08/12/2026) : refusées ici, avant toute écriture, plutôt qu'au milieu
  // du dossier.
  refus.push(...refusDesComptesALaRestauration(contenu, COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU))
  // Les biens du registre qui citent une pièce portant une part personnelle, que la base ne réinsère plus sous
  // `registre_sans_part_personnelle` (PARTNDR-Q1, la préparée n° 40, en production depuis le 09/12/2026, 308 ; son drapeau levé) : refusés
  // ici, avant toute écriture — une sauvegarde prise avant la garde peut porter un tel couple, écrit sans l'écran.
  refus.push(...refusDesPairesALaRestauration(contenu, REGISTRE_SANS_PART_EN_BASE_PREVU))
  // Les natures « taxable » d'une catégorie de recette (TVACMP-Q1 (A)), que la base d'arrivée refuse sans la migration
  // `nature_taxable_des_recettes` (la préparée 43, en production depuis 310, son drapeau levé) : refusées ici, avant toute écriture, plutôt qu'à la
  // contrainte de la table, le dossier à moitié écrit. La migration en base, rien.
  refus.push(...refusDesNaturesTaxablesALaRestauration(contenu, NATURE_TAXABLE_PREVUE))
  // Deux pièces, ou deux documents, d'une même empreinte dans le dossier (COURSES-BASE-Q1, la préparée n° 72) : une sauvegarde
  // prise avant `empreinte_unique_au_dossier` peut en porter, et la base d'arrivée refuserait le second au milieu du dossier —
  // refusés ici, avant toute écriture. La migration pas en base, rien.
  refus.push(...refusDesEmpreintesALaRestauration(contenu, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE))

  // Le refus qui compte le plus. Un lien perdu sur une colonne nullable peut être « corrigé » en y
  // mettant NULL, et la restauration aboutit — en ayant défait le rapprochement bancaire ou orphelin
  // les écritures, sans une alerte. On ne le fait pas, et on ne le propose pas.
  for (const perdu of liensPerdus(contenu)) {
    refus.push(
      `${perdu.table}.${perdu.colonne} pointe ${perdu.parent} « ${perdu.valeur} », absent de la sauvegarde` +
        (perdu.effacable ? ' (le lien pourrait être effacé pour passer — on ne le fera pas).' : '.'),
    )
  }

  // Les lignes que la base d'arrivée doit déjà porter : on va VOIR si elles y sont, plutôt que de
  // l'espérer. Sans cette lecture, l'absence du cabinet se découvrirait sur la première écriture.
  for (const externe of referencesExternes(contenu)) {
    const cle = clePrimaire(externe.parent)
    if (cle.length !== 1) continue
    // Par le même chemin paginé que tout le reste, et pas par un `select` nu : une lecture non
    // paginée est plafonnée par PostgREST sans le dire. Ici le plafond ferait refuser une
    // restauration parfaitement valide — l'erreur va du bon côté, mais un refus qu'on ne s'explique
    // pas finit par être contourné, et c'est alors le contrôle entier qu'on perd.
    const presentes = await lireToutesLesLignes(externe.parent, cle[0], (r) => r.in(cle[0], externe.valeurs))
    const presents = new Set(presentes.map((l) => String(l[cle[0]])))
    for (const attendu of externe.valeurs) {
      if (!presents.has(attendu)) {
        refus.push(`${externe.parent} « ${attendu} » doit exister dans la base d'arrivée (pointé par ${externe.table}.${externe.colonne}) et n'y est pas.`)
      }
    }
  }

  // Les catégories communes que la réinsertion doublerait sous un autre identifiant (REVUE-Q1, voir
  // `categoriesCommunesALaRestauration.ts`) : jugées sur une lecture faite en entier, et, lue en partie ou refusée, refus.
  const communesSauvegardees = categoriesCommunesDeLaSauvegarde(contenu)
  if (communesSauvegardees.length > 0) {
    let lecture: LectureDesCategoriesCommunes
    try {
      lecture = { lue: true, lignes: await lireToutesLesLignes('categories', '*', (r) => r.is('dossier_id', null)) }
    } catch (e) {
      lecture = { lue: false, raison: motifDUneLectureALaRestauration(e) }
    }
    refus.push(...refusDesCategoriesCommunes(communesSauvegardees, lecture))
  }

  // Ne jamais restaurer par-dessus. Un dossier déjà présent signifie soit qu'on se trompe de base,
  // soit que quelqu'un a recréé le dossier entre-temps : dans les deux cas, écrire dessus détruirait
  // ce qui existe, et c'est irréversible.
  const { data: dejaLa, error: erreurDeja } = await supabase
    .from('dossiers').select('id').eq('id', manifeste.dossierId).maybeSingle()
  if (erreurDeja) throw erreurDeja
  // La première moitié de la preuve qu'un dossier partiel vient de CETTE tentative (RESTAU-Q2) : il était absent ici.
  const absentAvant = !dejaLa
  if (dejaLa) refus.push(`Le dossier « ${manifeste.dossierId} » existe déjà dans cette base. La restauration n'écrase jamais.`)

  if (refus.length > 0) {
    throw new Error(`Restauration refusée, rien n'a été écrit :\n- ${refus.join('\n- ')}`)
  }

  // Les logos des factures (format 2, étape A5c2b), jugés AVANT la première écriture et sans réseau : chaque fichier porté
  // se décode, est un logo que le seau admet, a l'empreinte de la version qui le désigne et se range au chemin qu'elle
  // désigne — sinon il ne sera pas redéposé, et le bilan dira pourquoi. Aucun n'arrête la restauration (question A5C2B-Q2).
  const logosPrevus = await planDesLogos(sauvegarde)

  const resultat: ResultatRestauration = { lignesParTable: {}, partageesConservees: 0, liensReposes: 0, logos: [] }
  // Les étapes des tables, puis celle des logos.
  const total = plan.etapes.length + 1
  let fait = 0
  // La seconde moitié de la preuve (RESTAU-Q2) : la ligne du dossier, et elle seule, écrite sans erreur par cette tentative.
  // Tant qu'elle est fausse, un arrêt ne laisse aucun dossier en base, et rien ne se propose de retirer.
  let dossierCree = false
  // La création du dossier envoyée (RESTAU-COUP-Q1) : une coupure pendant elle la laisse incertaine, à relire.
  let creationDuDossierEnvoyee = false
  let partageesEcrites = 0

  try {
    for (const etape of plan.etapes) {
      onProgression?.(fait, total, etape.table)

      // Une ligne partagée appartient à tout le cabinet : si elle est déjà là, on la laisse. Une
      // catégorie renommée depuis la sauvegarde, ou dont le compte comptable a été corrigé, sert tous
      // les dossiers — restaurer un client n'est pas une raison de la ramener en arrière pour eux.
      const partagees = etape.lignes.filter((l) => estLignePartagee(etape.table, l))
      let aEcrire = etape.lignes
      if (partagees.length > 0) {
        // Une lecture coupée ou partielle des lignes communes NOMME l'étape où la restauration s'arrête (relecture adverse du
        // 12/12/2026) : l'erreur de la base partait seule, sans la table, et l'écran ne disait pas où elle s'était arrêtée.
        let dejaEnBase: Ligne[]
        try {
          dejaEnBase = await lireToutesLesLignes(etape.table, '*', (r) => r.is('dossier_id', null))
        } catch (e) {
          throw new Error(`Restauration interrompue sur « ${etape.table} », à la lecture des lignes communes déjà en base : ${motifDUneLectureALaRestauration(e)}`)
        }
        const presentes = new Set(dejaEnBase.map((l) => identiteLigne(etape.table, l)))
        const conservees = partagees.filter((l) => presentes.has(identiteLigne(etape.table, l)))
        resultat.partageesConservees += conservees.length
        aEcrire = etape.lignes.filter((l) => !presentes.has(identiteLigne(etape.table, l)))
      }

      const creeLeDossier =
        absentAvant && etape.table === 'dossiers' && aEcrire.length === 1 && String(aEcrire[0].id) === manifeste.dossierId
      if (creeLeDossier) creationDuDossierEnvoyee = true
      // Compté LOT PAR LOT, après chacun que la base a accepté (relecture adverse du 26/12/2026, restauration#3) : un arrêt au
      // milieu d'une étape compte ce que ses premiers lots ont écrit, et les lignes communes qu'ils portaient — elles restent en
      // base après le retrait du dossier partiel, que la confirmation dit. Une ligne commune de `aEcrire` n'est pas déjà en base.
      // Additionné et non remplacé : une table auto-référencée par vagues (TABLES_AUTO_REFERENCEES_PAR_VAGUES) a
      // plusieurs étapes, et la dernière ne dit que ses propres lignes.
      await ecrireParLots(etape.table, aEcrire, (lot) => {
        resultat.lignesParTable[etape.table] = (resultat.lignesParTable[etape.table] ?? 0) + lot.length
        partageesEcrites += lot.filter((l) => estLignePartagee(etape.table, l)).length
      })
      if (creeLeDossier) dossierCree = true
      // Une étape sans ligne à écrire se dit à zéro, comme hier.
      resultat.lignesParTable[etape.table] = resultat.lignesParTable[etape.table] ?? 0
      fait += 1
    }

    // La seconde passe : les liens auto-référencés, reposés une fois toutes les lignes en place. Une
    // mise à jour par ligne, et c'est assez — ces liens sont des avoirs, il y en a un par facture
    // corrigée, pas un par facture.
    for (const passe of plan.secondePasse) {
      for (const { id, valeur } of passe.valeurs) {
        const { error } = await supabase.from(passe.table).update({ [passe.colonne]: valeur }).eq('id', id)
        if (error) throw interruption(`Seconde passe interrompue sur ${passe.table}.${passe.colonne}`, error)
        resultat.liensReposes += 1
      }
    }
  } catch (erreur) {
    // Un arrêt APRÈS la création du dossier le laisse en base, à moitié restauré : il se dit, avec ce que la tentative a
    // écrit, et l'écran en propose le retrait sur confirmation (RESTAU-Q2). Avant, l'erreur part telle quelle. L'étape des
    // logos, qui suit, ne lève jamais : un arrêt survient donc toujours avant tout dépôt dans le stockage.
    const partiel: DossierPartiel = {
      id: manifeste.dossierId, nom: manifeste.dossierNom, lignesEcrites: { ...resultat.lignesParTable }, partageesEcrites,
    }
    // La création du dossier coupée par le réseau (RESTAU-COUP-Q1 (A)) : peut-être faite ; l'écran relira avant de rien proposer.
    if (!dossierCree && creationDuDossierEnvoyee && estUneCoupureDuReseau(erreur)) {
      throw new CreationDuDossierIncertaine(messageErreur(erreur, 'La restauration s’est interrompue.'), partiel)
    }
    if (!dossierCree) throw erreur
    throw new RestaurationInterrompue(messageErreur(erreur, 'La restauration s’est interrompue.'), partiel)
  }

  // LES FICHIERS DES LOGOS, APRÈS TOUTES LES LIGNES (question A5C2B-Q4). Le dossier existe donc, et ses versions des
  // paramètres aussi : les policies du seau passent par `gere_les_ventes`, que le super-administrateur qui restaure satisfait
  // (`admin_du_dossier` → `is_super_admin`, migration `logo_des_factures`). Un dépôt refusé ne défait rien de ce qui précède
  // et n'arrête pas les autres : il se dit au bilan, et la vérification le compte. Le dépôt est celui de l'écran du logo
  // (`deposerLeLogo`) : le fichier rejugé à sa signature, son empreinte exigée, jamais d'écrasement (`upsert: false`), et un
  // nom déjà pris relu — la même empreinte n'est pas un échec.
  onProgression?.(fait, total, ETAPE_DES_LOGOS)
  const logos: LogoRestaure[] = [...logosPrevus.nonRedeposes]
  for (const logo of logosPrevus.aRedeposer) {
    try {
      const depot = await deposerLeLogo(logo.dossierId, logo.corps, logo.empreinte)
      logos.push({
        chemin: logo.chemin, empreinte: logo.empreinte, issue: depot.dejaLa ? 'deja_la' : 'redepose',
        explication: depot.dejaLa ? EXPLICATION_DEJA_LA : EXPLICATION_REDEPOSE,
      })
    } catch (e) {
      logos.push({
        chemin: logo.chemin, empreinte: logo.empreinte, issue: 'non_redepose',
        explication: explicationDuDepotEchoue(messageErreur(e, 'le stockage n’a pas répondu')),
      })
    }
  }
  resultat.logos = bilanDesLogos(logos)
  fait += 1

  onProgression?.(fait, total, '')
  return resultat
}

// LA RELECTURE D'UNE CRÉATION INCERTAINE (RESTAU-COUP-Q1 (A)) : le dossier est-il en base ? Une erreur lève (l'écran la dit, rien
// ne se propose) ; seule une réponse revenue tranche.
export async function dossierEnBase(id: string): Promise<boolean> {
  const { data, error } = await supabase.from('dossiers').select('id').eq('id', id).maybeSingle()
  if (error) throw error
  return data !== null
}

// LE RETRAIT D'UN DOSSIER PARTIEL (RESTAU-Q2), sur la confirmation de l'écran, jamais seul. Il ne prend qu'un
// `DossierPartiel`, que seule une `RestaurationInterrompue` porte. La ligne du dossier se supprime, la base fait cascader
// ce que la tentative a écrit ; la base doit RENDRE la ligne supprimée — une suppression que la RLS refuse rend zéro ligne
// sans erreur, et l'écran dirait « retiré » d'un dossier resté en place. Le stockage n'est pas touché : voir
// src/lib/restaurationInterrompue.ts, la tentative n'y a rien déposé et ce qui s'y trouve est ce qu'elle vient rejoindre.
export async function retirerDossierPartiel(partiel: DossierPartiel): Promise<void> {
  const { data, error } = await supabase.from('dossiers').delete().eq('id', partiel.id).select('id').maybeSingle()
  if (error) throw new Error(`Le dossier partiel n’a pas été retiré : ${finDePhrase(messageErreur(error, 'la base a refusé la suppression'))}`)
  if (!data) {
    throw new Error(
      'Le dossier partiel n’a pas été retiré : la base n’a rendu aucune ligne supprimée (droit refusé, ou dossier déjà parti). Relisez la base avant de relancer la restauration.',
    )
  }
}

// Le verdict, et il n'est pas rendu par la restauration elle-même : on relit le dossier avec l'export,
// puis on compare à la sauvegarde d'origine.
//
// Pourquoi ce détour plutôt qu'un compteur tenu pendant l'écriture : un compteur ne peut mesurer que
// ce que le code croit avoir fait. Relire par le chemin d'export mesure ce que la base contient — et
// c'est la même lecture qui servira à la prochaine sauvegarde, donc si elle se trompe, elle se
// trompera là aussi et le dira.
//
// Le lien auto-référencé est comparé à part : c'est le seul que la première passe écrit à NULL, donc
// le seul qu'une seconde passe oubliée laisserait vide sans que le compte de lignes bouge d'un iota.
export async function verifierRestauration(
  sauvegarde: SauvegardeDossier,
): Promise<EcartRestauration[]> {
  // La restauration est au super-administrateur seul (RestaurationCard.tsx) : sa relecture lit les affectations.
  const relu = await exporterDossier(sauvegarde.manifeste.dossierId, 'chef_ou_super_administrateur')
  const ecarts: EcartRestauration[] = []
  const auto = planReinsertion(sauvegarde.contenu).secondePasse
  // Ce que la restauration a ÉCRIT, et non la sauvegarde telle quelle : les notes des anciennes colonnes sont passées
  // dans `notes_internes` (voir `sansAnciennesNotes`), et s'y attendent — une note recopiée se reconnaît à sa cible.
  const ecrit = contenuALaRestauration(sauvegarde.contenu, CASE_DOSSIER_PREVUE)

  for (const table of Object.keys(ecrit)) {
    const attendues = new Map(ecrit[table].map((l) => [identiteRestauree(table, l), l]))
    const trouvees = new Map((relu.contenu[table] ?? []).map((l) => [identiteRestauree(table, l), l]))

    for (const identite of attendues.keys()) {
      if (!trouvees.has(identite)) ecarts.push({ table, motif: 'ligne_absente', identite })
    }
    // Une ligne PARTAGÉE (une catégorie, une nature commune à tous les cabinets, `dossier_id` nul) que la sauvegarde n'avait
    // pas n'est pas « en trop » : la relecture lit toutes les communes de la base d'arrivée, et le catalogue a pu grandir
    // depuis la sauvegarde ; la restauration n'en a écrit aucune (relecture adverse du 27/11/2026).
    for (const [identite, ligne] of trouvees) {
      if (!attendues.has(identite) && !estLignePartagee(table, ligne)) ecarts.push({ table, motif: 'ligne_en_trop', identite })
    }
    const passes = auto.filter((p) => p.table === table)
    for (const passe of passes) {
      for (const { id, valeur } of passe.valeurs) {
        const ligne = trouvees.get(identiteRestauree(table, { id }))
        if (ligne && ligne[passe.colonne] !== valeur) {
          ecarts.push({ table, motif: 'lien_non_repose', identite: id })
        }
      }
    }
    ecarts.push(...valeursChangees(table, attendues, trouvees, new Set(passes.map((p) => p.colonne))))
  }
  // Les fichiers des logos (étape A5c2b) : chacun de ceux que la sauvegarde porte doit se relire dans le seau, à son chemin,
  // de la même empreinte — la relecture les vérifie comme la sauvegarde les a vérifiés (`lireLeLogo`).
  ecarts.push(...ecartsDesLogos(sauvegarde, relu))
  return ecarts
}

// Fait sortir la sauvegarde de la plateforme : un fichier sur la machine de qui la déclenche.
//
// C'est la partie la plus simple du chantier et la seule qui compte vraiment le jour venu. Une
// sauvegarde qui reste chez l'hébergeur ne protège que d'une erreur de manipulation ; elle ne protège
// ni d'un compte fermé, ni d'un projet supprimé, ni d'un prestataire qui disparaît. Où le fichier va
// ensuite — disque externe, coffre, service tiers — est une décision du cabinet, pas de l'application.
//
// Rend le nom du fichier écrit, pour que l'écran puisse le dire : une sauvegarde dont on ne sait pas
// où elle est atterri n'en est pas tout à fait une.
export async function telechargerSauvegarde(sauvegarde: SauvegardeDossier): Promise<string> {
  const { nomFichierSauvegarde, serialiserSauvegarde } = await import('./sauvegardeFichier')
  const nom = nomFichierSauvegarde(sauvegarde.manifeste)
  telechargerLeBlob(nom, new Blob([await serialiserSauvegarde(sauvegarde)], { type: 'application/json' }))
  return nom
}
