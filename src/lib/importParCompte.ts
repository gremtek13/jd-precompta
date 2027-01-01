import type { CompteBancaire } from './comptesBancaires'
import { formatDate } from './format'
import { RETRAIT_D_UN_IMPORT_PREVU, type ImportDuReleve } from './retraitDUnImport'
import { accorderLeGroupe, estAuPluriel, formeDuGroupe, nombreEcrit } from './pluriel'

// L'IMPORT D'UN RELEVÉ PAR COMPTE BANCAIRE (ligne 26.6, lot MCB2 ; MCB-Q1 à Q8, tranchées le 11/11/2026). Le récit :
// HISTORIQUE.md, « 11/11/2026 — L'IMPORT D'UN RELEVÉ PAR COMPTE BANCAIRE (MCB2) ». Ce module pur décide, avant le clic :
//   - sous quel compte le relevé entre : un dossier qui en tient deux ou plus n'en prend aucun par défaut ; un seul, il est
//     pris sans rien demander ; aucun (un dossier neuf), la base crée le principal au premier mouvement (MCB1) ;
//   - contre quels mouvements et quels contrôles le fichier se juge : ceux du compte choisi seul — le dédoublonnage par
//     multiplicité, le recouvrement d'une période et la suite des soldes (`lib/importReleve.ts`, `lib/suiteDesReleves.ts`)
//     ne changent pas, ils reçoivent la part du compte. Deux frais de 2,50 € le même jour sur deux comptes ne sont plus
//     des doublons, un mois d'un compte ne recouvre plus le même mois de l'autre ;
//   - le nom du fichier : unique dans le dossier (MCB-Q6, la contrainte `controles_releves_bancaires_fichier_unique`), il
//     se refuse avant le clic quand il est déjà celui d'un relevé d'un AUTRE compte — la base ne le refuserait que si ce
//     relevé avait son contrôle, et la suite des soldes, qui retrouve un fichier par son nom, mêlerait les deux comptes ;
//   - un OFX dont l'identifiant de compte (ses quatre derniers caractères, `releveOfxQif.ts`) contredit le compte choisi :
//     refusé, que le compte choisi en retienne d'autres, ou qu'un autre compte du dossier retienne les siens.
// Drapeau baissé (`COMPTES_BANCAIRES_PREVUS`), l'écran passe `{ etat: 'sans_objet' }` et rien ne change : tout le relevé
// du dossier est un seul compte, comme avant MCB.

/** Ce que les écrans du relevé lisent d'un compte bancaire : l'import (son libellé, la fin de son identifiant), et, depuis
 *  MCB4, la suite des soldes, le 31 décembre et la couverture par compte (lib/releveParCompte.ts) — son 512 et sa date
 *  (`compte`, `compte_propre_depuis`), son ouverture et sa clôture. Une lecture, écrite une fois (lib/comptesBancairesLecture.ts). */
export type CompteDuReleve = Pick<CompteBancaire,
  'id' | 'libelle' | 'principal' | 'fin_d_identifiant' | 'compte' | 'compte_propre_depuis' | 'ouvert_le' | 'clos_le'>

/** La lecture des comptes du dossier, telle que l'écran la tient. `sans_objet` : le drapeau est baissé, la table n'existe
 *  pas encore. */
export type LectureDesComptes =
  | { etat: 'sans_objet' }
  | { etat: 'en_cours' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'lus'; comptes: readonly CompteDuReleve[] }

const CHAMPS_DU_COMPTE = [
  'id', 'libelle', 'principal', 'fin_d_identifiant', 'compte', 'compte_propre_depuis', 'ouvert_le', 'clos_le',
] as const satisfies readonly (keyof CompteDuReleve)[]

/** Deux lectures des comptes disent-elles la même chose ? Le même état, le même motif, les mêmes comptes dans le même ordre
 *  (la lecture les trie), champ par champ. Une relecture égale garde l'objet d'hier (lib/useBanquesDuDossier.ts). */
export function memeLectureDesComptes(a: LectureDesComptes, b: LectureDesComptes): boolean {
  if (a.etat !== b.etat) return false
  if (a.etat === 'illisible' && b.etat === 'illisible') return a.motif === b.motif
  if (a.etat === 'lus' && b.etat === 'lus') {
    return a.comptes.length === b.comptes.length
      && a.comptes.every((c, i) => CHAMPS_DU_COMPTE.every((k) => c[k] === b.comptes[i][k]))
  }
  return true
}

/** Le compte sous lequel le relevé entre. `tout_le_dossier` : le drapeau baissé, comme avant MCB ; `premier` : le dossier ne
 *  tient encore aucun compte, la base crée le principal au premier mouvement ; `compte` : le seul compte, ou celui choisi ;
 *  `a_choisir` : deux ou plus, aucun choisi ; `retenu` : les comptes ne sont pas lus en entier, l'import attend. */
export type CompteDeLImport =
  | { cas: 'tout_le_dossier' }
  | { cas: 'premier' }
  | { cas: 'compte'; compte: CompteDuReleve; seul: boolean }
  | { cas: 'a_choisir'; comptes: readonly CompteDuReleve[] }
  | { cas: 'retenu'; raison: string }

export function compteDeLImport(lecture: LectureDesComptes, choisi: string | null): CompteDeLImport {
  if (lecture.etat === 'sans_objet') return { cas: 'tout_le_dossier' }
  if (lecture.etat === 'en_cours') {
    return { cas: 'retenu', raison: 'Les comptes bancaires du dossier sont en cours de lecture : l’import attend de savoir sous quel compte le relevé entre.' }
  }
  if (lecture.etat === 'illisible') {
    return { cas: 'retenu', raison: `Les comptes bancaires du dossier n’ont pas été lus en entier (${lecture.motif}) : l’import ne sait pas `
      + 'sous quel compte le relevé entre, ni contre quels mouvements le dédoublonner. Rechargez la page.' }
  }
  const { comptes } = lecture
  if (comptes.length === 0) return { cas: 'premier' }
  if (comptes.length === 1) return { cas: 'compte', compte: comptes[0], seul: true }
  const trouve = choisi === null ? undefined : comptes.find((c) => c.id === choisi)
  return trouve ? { cas: 'compte', compte: trouve, seul: false } : { cas: 'a_choisir', comptes }
}

/** Le refus de l'import tant que le compte n'est pas connu, dit avant le clic ; nul quand le relevé sait où il entre. */
export function refusDuCompte(c: CompteDeLImport): string | null {
  if (c.cas === 'retenu') return c.raison
  if (c.cas === 'a_choisir') {
    return `Ce dossier tient ${c.comptes.length} comptes bancaires : choisissez celui dont ce relevé est l’extrait avant d’importer — `
      + (RETRAIT_D_UN_IMPORT_PREVU
        ? 'aucun n’est pris par défaut, et un relevé importé sous le mauvais compte ne se retire ensuite en entier (carte « Relevés '
          + 'importés ») que tant qu’aucun de ses mouvements n’est rapproché, classé ou écrit.'
        : 'aucun n’est pris par défaut, et un mouvement importé sous le mauvais compte ne se retire pas.')
  }
  return null
}

/** L'identifiant du compte à écrire sur chaque mouvement et sur le contrôle du fichier : celui du compte choisi, ou rien —
 *  drapeau baissé, la colonne n'existe pas ; aucun compte encore, la base pose le principal qu'elle crée. */
export function compteAEcrire(c: CompteDeLImport): string | null {
  return c.cas === 'compte' ? c.compte.id : null
}

/** La part du relevé (mouvements ou contrôles) contre laquelle le fichier se juge : tout le dossier quand il n'y a qu'un
 *  compte à l'ancienne ou aucun encore, celle du compte choisi sinon, rien tant que le compte n'est pas connu (l'import est
 *  alors refusé, et l'aperçu ne dédoublonne contre rien). */
export function partDuCompte<T extends { compte_bancaire_id?: string | null }>(lignes: readonly T[], c: CompteDeLImport): T[] {
  if (c.cas === 'tout_le_dossier' || c.cas === 'premier') return [...lignes]
  if (c.cas === 'compte') return lignes.filter((l) => l.compte_bancaire_id === c.compte.id)
  return []
}

/** Le refus d'un fichier qui porte le nom d'un relevé d'un AUTRE compte du dossier (MCB-Q6 : un nom est unique dans le
 *  dossier), dit avant le clic ; nul sinon. Le même nom sous le MÊME compte reste un relevé redéposé, que le dédoublonnage
 *  reconnaît. `controles` : ceux du dossier lus en entier, ou nul — une lecture ratée refuse l'import sous un compte.
 *  `lignesEnEntier` : les mouvements du dossier sont-ils lus en entier ? Sinon (lecture en cours ou partielle), la phrase ne dit
 *  jamais qu'aucun mouvement du relevé ne reste — le vide ne s'affirme que d'une liste lue en entier.
 *  `importsDeLaCarte` : les imports du dossier tels que la carte « Relevés importés » les liste (`importsDuReleve`), tirés des
 *  mouvements et des contrôles LUS EN ENTIER, ou nul sinon — RETRAITIMPORT-Q7 (A) : plusieurs imports tiennent le nom sous l'autre
 *  compte (une banque qui nomme chaque export pareil, chaque import sans soldes sur sa ligne), la phrase dit combien. */
export function refusDuNomDuFichier(
  nom: string | null,
  c: CompteDeLImport,
  lignes: readonly { source_fichier: string | null; compte_bancaire_id?: string | null }[],
  controles: readonly { source_fichier: string | null; compte_bancaire_id?: string | null }[] | null,
  lecture: LectureDesComptes,
  lignesEnEntier: boolean,
  importsDeLaCarte: readonly Pick<ImportDuReleve, 'compte_bancaire_id' | 'source_fichier'>[] | null,
): string | null {
  if (nom === null || c.cas !== 'compte') return null
  const autre = [...lignes, ...(controles ?? [])].find((l) => l.source_fichier === nom && l.compte_bancaire_id != null
    && l.compte_bancaire_id !== c.compte.id)
  if (!autre) {
    // Les contrôles illisibles (nuls) : le nom n'a été jugé que contre les mouvements, et un relevé de l'autre compte peut n'être
    // connu que par son contrôle — l'import tombe du côté fermé, comme `refusDuNomDUnAutreReleve` (relecture adverse du 25/12/2026 :
    // l'écran passait une liste vide, et l'import restait offert).
    if (controles === null) {
      return 'Les relevés déjà importés n’ont pas été lus en entier : l’import ne sait pas si le nom de ce fichier est déjà celui '
        + 'd’un relevé d’un autre compte du dossier. Rechargez la page.'
    }
    return null
  }
  const libelle = lecture.etat === 'lus' ? lecture.comptes.find((k) => k.id === autre.compte_bancaire_id)?.libelle : undefined
  const sous = libelle === undefined ? 'un autre compte bancaire du dossier' : `le compte « ${libelle} »`
  // IMPORT-COMPTE-Q1 : le remède. Aujourd'hui, renommer le fichier ; la préparée n° 128 en base (`RETRAIT_D_UN_IMPORT_PREVU`), le
  // retrait de l'import sous l'autre compte, puis le même fichier. RETRAITIMPORT-Q7 (A) : quand plusieurs imports de la carte tiennent
  // ce nom sous l'autre compte, le fichier ne s'importe qu'une fois tous retirés — la phrase dit leur nombre ; un seul, ou la carte
  // pas tirée de lectures entières, la phrase d'hier.
  const tenants = importsDeLaCarte === null ? 0 : importsDeLaCarte
    .filter((i) => i.source_fichier === nom && i.compte_bancaire_id === autre.compte_bancaire_id).length
  const aRetirer = estAuPluriel(tenants)
    ? `retirez d’abord les ${accorderLeGroupe(tenants, 'import[s] qui [tient|tiennent] ce nom')} sous ce compte, chacun sur sa ligne de `
      + 'la carte « Relevés importés », plus bas'
    : 'retirez d’abord cet import (carte « Relevés importés », plus bas)'
  const remede = RETRAIT_D_UN_IMPORT_PREVU
    ? `S’il est bien l’extrait de « ${c.compte.libelle} », ${aRetirer}, ou `
      + 'renommez le fichier avant de l’importer ; sinon, choisissez le compte dont il est l’extrait.'
    : `S’il est bien l’extrait de « ${c.compte.libelle} », renommez le fichier avant de l’importer ; sinon, choisissez le compte dont il `
      + 'est l’extrait.'
  // Le nom n'est plus tenu que par le contrôle (ses mouvements retirés un à un, ou tous reconnus comme déjà présents à son import) :
  // l'écran disait « déjà importé », et le cabinet qui venait d'en retirer chaque mouvement ne voyait pas pourquoi (le cas 6d de
  // outils/repetition/importsEnBase.mts, 25/12/2026).
  const parSesMouvements = lignes.some((l) => l.source_fichier === nom && l.compte_bancaire_id === autre.compte_bancaire_id)
  // Le vide ne s'affirme que des mouvements lus en entier (relecture adverse du 25/12/2026, bis) : pendant leur lecture, ou lus en
  // partie, la phrase d'hier, vraie quoi qu'il reste.
  if (!parSesMouvements && lignesEnEntier) {
    return `Aucun mouvement du relevé « ${nom} » ne reste sous ${sous}, mais son contrôle de solde y est encore : le nom d’un fichier `
      + `de relevé est unique dans le dossier, et ce contrôle le garde${RETRAIT_D_UN_IMPORT_PREVU ? ''
        : ' — aucun geste de l’application ne retire aujourd’hui ce contrôle'}. ${remede}`
  }
  return `Le relevé « ${nom} » est déjà importé sous ${sous} : le nom d’un fichier de relevé est unique dans le dossier. ${remede}`
}

/** Le refus d'un fichier dont le nom est déjà celui d'un AUTRE relevé contrôlé du dossier (la répétition en base, 25/12/2026). Le
 *  contrôle d'un import s'écrit par un upsert sur (dossier_id, source_fichier) (lib/controlesReleves.ts) : réimporter le même relevé
 *  remplace son contrôle, et c'est voulu. Mais une banque qui nomme chaque export pareil (« telechargement.csv ») faisait remplacer
 *  le contrôle de janvier par celui de février, sans un mot : les jours de janvier n'étaient plus prouvés par aucun relevé, « Mon
 *  année », l'alerte du chiffre d'affaires et la validation les lisaient non couverts. Le remplacement ne passe donc que si le
 *  contrôle du fichier couvre toute la période de celui qu'il remplace (le même relevé repris, ou plus long) ; sinon le fichier
 *  se renomme. `periode` : celle du contrôle que l'import écrira, nulle s'il n'en écrit aucun (l'upsert n'a pas lieu). `controles` :
 *  ceux du dossier lus en entier, ou nul — une lecture ratée ne commande aucune écriture (relecture adverse du 25/12/2026 : l'écran
 *  passait une liste vide, et l'upsert remplaçait le contrôle d'hier sans que rien ne l'ait jugé). */
export function refusDuNomDUnAutreReleve(
  nom: string | null,
  periode: { du: string; au: string } | null,
  controles: readonly { source_fichier: string | null; periode_debut: string | null; periode_fin: string | null }[] | null,
): string | null {
  if (nom === null || periode === null) return null
  if (controles === null) {
    return 'Les relevés déjà importés n’ont pas été lus en entier : l’import ne sait pas si le contrôle de ce fichier remplacerait '
      + 'celui d’un autre relevé du même nom. Rechargez la page.'
  }
  const du = periode.du.slice(0, 10)
  const au = periode.au.slice(0, 10)
  const pris = controles.find((k) => k.source_fichier === nom && k.periode_debut !== null && k.periode_fin !== null
    && (k.periode_debut.slice(0, 10) < du || k.periode_fin.slice(0, 10) > au))
  if (!pris) return null
  return `Un relevé est déjà importé sous le nom « ${nom} », du ${formatDate(pris.periode_debut)} au ${formatDate(pris.periode_fin)} : `
    + `son contrôle serait remplacé par celui de ce fichier, du ${formatDate(du)} au ${formatDate(au)}, et les jours qu’il prouvait ne `
    + 'le seraient plus. S’il s’agit d’un autre relevé, renommez le fichier avant de l’importer.'
}

/** Le refus des opérations d'un fichier datées hors de la période du compte choisi (avant `ouvert_le`, après `clos_le`), dit avant
 *  le clic (la répétition en base, 25/12/2026) : la base refuse le lot entier (`poser_compte_bancaire`, 23514), rien n'entre, mais
 *  l'écran ne le disait qu'après. `dates` : celles des lignes que l'import enverra. */
export function refusDesDatesHorsDuCompte(dates: readonly string[], c: CompteDeLImport): string | null {
  const hors = datesHorsDuCompte(dates, c)
  if (hors === null) return null
  return `Le compte « ${hors.libelle} » est tenu ${hors.periode} : ${accorderLeGroupe(hors.nombre, 'opération[s] de ce fichier [tombe|tombent]')} `
    + `hors de cette période (${hors.lesquelles}), et la base refuserait tout le relevé. Importez-le `
    + 'sous le compte dont il est l’extrait, ou corrigez les dates du compte dans la carte « Comptes bancaires » de l’onglet Informations.'
}

/** Le même refus pour l'import par la connexion bancaire d'un dossier d'un seul compte (relecture adverse du 01/01/2027,
 *  banque-connexion#2) : la base refuse le lot qui porte une date hors de la période du compte, après le clic, et l'import
 *  s'arrête en partie. `dates` : celles des mouvements que l'import enverra. */
export function refusDesDatesHorsDuCompteALaConnexion(dates: readonly string[], lecture: LectureDesComptes): string | null {
  if (lecture.etat !== 'lus' || lecture.comptes.length !== 1) return null
  const hors = datesHorsDuCompte(dates, { cas: 'compte', compte: lecture.comptes[0], seul: true })
  if (hors === null) return null
  return `Le compte « ${hors.libelle} » est tenu ${hors.periode} : `
    + `${accorderLeGroupe(hors.nombre, 'opération[s] récupérée[s] de la banque [tombe|tombent]')} hors de cette période `
    + `(${hors.lesquelles}), et la base refuserait l’import. Récupérez une période qui reste dans la sienne, ou corrigez les dates du `
    + 'compte dans la carte « Comptes bancaires » de l’onglet Informations.'
}

function datesHorsDuCompte(dates: readonly string[], c: CompteDeLImport): { libelle: string; periode: string; nombre: number; lesquelles: string } | null {
  if (c.cas !== 'compte') return null
  const { ouvert_le: ouvert, clos_le: clos, libelle } = c.compte
  if (ouvert === null && clos === null) return null
  const lus = dates.map((d) => d.slice(0, 10))
  const avant = lus.filter((d) => ouvert !== null && d < ouvert).sort()
  const apres = lus.filter((d) => clos !== null && d > clos).sort()
  const nombre = avant.length + apres.length
  if (nombre === 0) return null
  const periode = ouvert !== null && clos !== null ? `du ${formatDate(ouvert)} au ${formatDate(clos)}`
    : ouvert !== null ? `depuis le ${formatDate(ouvert)}` : `jusqu’au ${formatDate(clos)}`
  // Relecture adverse du 25/12/2026 : des opérations des deux côtés s'écrivaient « du <la plus ancienne> au <la plus récente> », un
  // intervalle qui englobait toute la période du compte ; deux opérations du même jour, « du X au X ». Chaque côté se dit à part.
  const etendue = (ds: readonly string[]) => ds[0] === ds[ds.length - 1] ? `le ${formatDate(ds[0])}` : `du ${formatDate(ds[0])} au ${formatDate(ds[ds.length - 1])}`
  const lesquelles = avant.length > 0 && apres.length > 0
    ? `${nombreEcrit(avant.length)} avant son ouverture, ${formeDuGroupe(avant.length, `[|la plus ancienne ]le ${formatDate(avant[0])}`)} ; `
      + `${nombreEcrit(apres.length)} après sa clôture, ${formeDuGroupe(apres.length, `[|la plus récente ]le ${formatDate(apres[apres.length - 1])}`)}`
    : etendue(avant.length > 0 ? avant : apres)
  return { libelle, periode, nombre, lesquelles }
}

/** Le refus d'un OFX dont l'identifiant de compte (ses quatre derniers caractères) contredit le compte choisi : un autre
 *  compte du dossier retient ces caractères, ou le compte choisi en retient d'autres. Nul pour un CSV, un QIF, un OFX qui
 *  ne dit pas son compte, et un dossier sans compte encore. */
export function refusDeLIdentifiant(fin: string | null, c: CompteDeLImport, lecture: LectureDesComptes): string | null {
  if (fin === null || c.cas !== 'compte') return null
  const comptes = lecture.etat === 'lus' ? lecture.comptes : [c.compte]
  const autre = comptes.find((k) => k.id !== c.compte.id && k.fin_d_identifiant === fin)
  if (autre) {
    return `Ce relevé OFX est celui du compte « ${autre.libelle} » : l’identifiant de compte qu’il porte finit comme celui des `
      + `relevés OFX déjà importés sous lui. Choisissez ce compte, plutôt que « ${c.compte.libelle} ».`
  }
  if (c.compte.fin_d_identifiant !== null && c.compte.fin_d_identifiant !== fin) {
    return `Ce relevé OFX n’est pas celui du compte « ${c.compte.libelle} » : l’identifiant de compte qu’il porte ne finit pas `
      + 'comme celui des relevés OFX déjà importés sous lui. '
      + (c.seul ? 'S’il est l’extrait d’un autre compte du dossier, ce compte se crée d’abord, puis le relevé s’importe sous lui.'
        : 'Choisissez le compte dont il est l’extrait.')
  }
  return null
}

/** Les quatre caractères à retenir sur le compte après l'import d'un OFX : ceux du fichier, quand le compte n'en retient
 *  encore aucun ; nul sinon (rien à écrire). */
export function finAPoser(fin: string | null, c: CompteDeLImport): string | null {
  return fin !== null && c.cas === 'compte' && c.compte.fin_d_identifiant === null ? fin : null
}

/** L'import par la connexion bancaire (ligne 24), devant les comptes du dossier : `offert`, en `attente` des comptes, ou
 *  `refuse`. La connexion n'écrit aucun compte bancaire sur ses mouvements ; la base pose le seul compte d'un dossier qui
 *  n'en tient qu'un (ou crée le principal), et refuse dès deux un mouvement sans compte (23502 : `compte_bancaire_id` non
 *  nul, MCB1) — elle ne devine jamais sous quel compte il entre. L'écran le dit donc AVANT le clic, sur des comptes lus en
 *  entier (relecture adverse du 27/11/2026), au lieu de laisser la base refuser le lot. Drapeau baissé (`sans_objet`) :
 *  offert, comme hier. */
export type ImportDeLaConnexion =
  | { cas: 'offert' }
  | { cas: 'attente'; raison: string }
  | { cas: 'refuse'; raison: string }

export function importDeLaConnexion(lecture: LectureDesComptes): ImportDeLaConnexion {
  if (lecture.etat === 'sans_objet') return { cas: 'offert' }
  if (lecture.etat === 'en_cours') {
    return { cas: 'attente', raison: 'Les comptes bancaires du dossier sont en cours de lecture : l’import attend de savoir combien le '
      + 'dossier en tient.' }
  }
  if (lecture.etat === 'illisible') {
    return { cas: 'refuse', raison: `Les comptes bancaires du dossier n’ont pas été lus en entier (${lecture.motif}) : l’import par la `
      + 'connexion ne sait pas si le dossier en tient plusieurs. Rechargez la page.' }
  }
  if (lecture.comptes.length < 2) return { cas: 'offert' }
  return { cas: 'refuse', raison: `Le dossier tient ${lecture.comptes.length} comptes bancaires : la connexion bancaire ne dit pas sous `
    + 'lequel ses mouvements entrent, et l’application refuse un mouvement sans compte. Importez le relevé de chaque compte par fichier, '
    + 'en choisissant son compte.' }
}
