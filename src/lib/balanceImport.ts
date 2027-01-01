import { parseMontantBancaire } from './csv'
import { accorder, accorderLeGroupe } from './pluriel'

// Lecture d'une BALANCE comptable venue d'un autre logiciel — la première pièce d'une reprise de
// dossier. Un cabinet qui bascule vers cette application arrive avec l'historique de son logiciel
// précédent, et c'est la balance qui le porte : un compte par ligne, avec son cumul débit et son
// cumul crédit.
//
// CE MODULE NE DEVINE PAS UNE MISE EN PAGE, il reconnaît une STRUCTURE. C'est la différence entre
// cette lecture et un pari : la colonne des comptes est celle dont les valeurs sont des numéros de
// compte du PCG (une classe de 1 à 8, au moins trois chiffres), ce qui est un invariant du plan
// comptable général et non une convention d'éditeur. Même démarche que `lignesDeSolde`, qui
// reconnaît une ligne de solde à sa largeur plutôt qu'à son libellé.
//
// TROIS RÈGLES DU PROJET S'APPLIQUENT ICI SANS DISCUSSION :
//   - **un montant n'est jamais analysé deux fois** : `parseMontantBancaire` est le seul analyseur,
//     jamais une expression régulière parallèle (voir csv.ts, et les 1,23 € pour « 1.234,56 ») ;
//   - **un livrable incomplet le dit** : une balance dont le débit ne boucle pas avec le crédit
//     n'est pas une balance, c'est un fichier amputé — et le cabinet doit l'apprendre AVANT d'y
//     adosser une comptabilité, exactement comme pour un relevé bancaire qui ne boucle pas ;
//   - **rien n'est jamais importé automatiquement** : ce module LIT et CONTRÔLE, il n'écrit rien.

/** Une ligne de balance telle qu'elle est lue, sans interprétation comptable. */
export interface LigneBalance {
  compte: string
  libelle: string
  debit: number
  credit: number
}

export interface ResultatLectureBalance {
  lignes: LigneBalance[]
  /** Index des colonnes retenues, pour que l'écran puisse montrer ce qui a été compris. */
  colonnes: { compte: number; libelle: number; debit: number; credit: number } | null
  /** Lignes écartées et pourquoi — jamais silencieusement : c'est ce qui permet de diagnostiquer. */
  ignorees: { ligne: string[]; motif: MotifIgnore }[]
  /**
   * Une balance qui porte PLUSIEURS paires de colonnes de montants (report, mouvements de la période, solde) sans que son
   * en-tête désigne celle du solde : la lecture se refuse, `colonnes` nul et aucune ligne, plutôt que de choisir une paire
   * par sa position. Nul quand la paire lue est sûre (ou que le fichier n'est pas une balance : `colonnes` nul seul).
   */
  refus: RefusDesColonnes | null
}

export type RefusDesColonnes =
  // L'en-tête nomme plus d'une colonne au débit ou au crédit, aucune paire « solde » ne se désigne seule.
  | { motif: 'plusieurs paires nommées'; debits: number; credits: number }
  // L'en-tête nomme deux colonnes « solde » au débit, ou deux au crédit.
  | { motif: 'plusieurs paires de solde' }
  // Une paire nommée, mais d'autres colonnes portent des montants : un report ou un solde que l'en-tête ne dit pas.
  | { motif: 'montants hors de la paire nommée'; colonnes: number }
  // Sans en-tête, plus de deux colonnes portent des montants : aucune position ne dit laquelle est le solde.
  | { motif: 'plus de deux colonnes de montants'; colonnes: number }

/** La phrase d'un refus de lecture, à l'écran du cabinet. */
export function phraseDuRefusDesColonnes(refus: RefusDesColonnes): string {
  const remede = 'Exportez la balance avec une seule paire de colonnes débit et crédit — le solde de chaque compte, ou ses '
    + 'cumuls report compris —, ou nommez les colonnes du solde « Solde débiteur » et « Solde créditeur » dans l’en-tête, '
    + 'puis redéposez-la.'
  switch (refus.motif) {
    case 'plusieurs paires nommées':
      return `L’en-tête nomme ${accorder(refus.debits, 'colonne')} au débit et ${refus.credits} au crédit (report, période, solde…), `
        + `et aucune paire ne se désigne comme le solde : la lecture s’arrête plutôt que de choisir une paire par sa place. ${remede}`
    case 'plusieurs paires de solde':
      return `L’en-tête nomme plusieurs colonnes de solde au débit ou au crédit : la lecture s’arrête plutôt que d’en choisir une. ${remede}`
    case 'montants hors de la paire nommée':
      return `En plus des colonnes « débit » et « crédit » de l’en-tête, ${accorderLeGroupe(refus.colonnes, 'autre[s] colonne[s] [porte|portent]')} `
        + `des montants (un report ou un solde ?) : on ne sait pas si la `
        + `paire nommée est le solde ou les seuls mouvements de la période. ${remede}`
    case 'plus de deux colonnes de montants':
      return `${refus.colonnes} colonnes portent des montants, sans en-tête qui les nomme : aucune place ne dit laquelle est le `
        + `solde (report, période, solde ?). ${remede}`
  }
}

export type MotifIgnore =
  // Pas de numéro de compte reconnaissable : en-tête, titre de section, ligne vide.
  | 'aucun numéro de compte'
  // Un numéro de compte, mais aucun des deux montants n'est lisible.
  | 'aucun montant lisible'

/** Un numéro de compte du PCG : classe 1 à 8, au moins trois chiffres, rien d'autre. */
const NUMERO_DE_COMPTE = /^[1-8]\d{2,}$/

function estNumeroDeCompte(valeur: string): boolean {
  return NUMERO_DE_COMPTE.test(valeur.trim())
}

// La largeur la plus grande des lignes, par une boucle : `Math.max(...lignes.map())` passe chaque ligne en argument et lève
// (« Maximum call stack size exceeded ») au-delà de quelques dizaines de milliers de lignes — le défaut corrigé dans
// contactsImportFichier.ts.
function largeurDes(lignes: readonly (readonly string[])[]): number {
  let largeur = 0
  for (const l of lignes) if (l.length > largeur) largeur = l.length
  return largeur
}

// La colonne des comptes est celle qui porte le PLUS de numéros de compte — pas la première qui en
// porte un. Une colonne « numéro de pièce » peut contenir par hasard des valeurs qui en ont l'air ;
// elle n'en portera pas sur toutes les lignes.
function colonneDesComptes(lignes: string[][]): number {
  let meilleure = -1
  let meilleurCompte = 0
  const largeur = largeurDes(lignes)
  for (let c = 0; c < largeur; c++) {
    const n = lignes.filter((l) => estNumeroDeCompte(l[c] ?? '')).length
    if (n > meilleurCompte) {
      meilleurCompte = n
      meilleure = c
    }
  }
  return meilleurCompte > 0 ? meilleure : -1
}

// Les deux colonnes de montants sont les deux qui portent le plus de nombres lisibles, PARMI les
// lignes qui portent un numéro de compte — une balance a souvent un en-tête et un pied de totaux,
// et les compter fausserait le décompte.
//
// L'ORDRE EST DÉCIDÉ PAR LA POSITION, ET C'EST UN CHOIX. Débit avant crédit : c'est la convention
// de présentation de toute balance française, et aucun signal dans les données ne permettrait de
// les distinguer autrement — les deux colonnes portent des nombres positifs de même nature. Un
// en-tête reconnu tranche quand il existe (voir `colonnesParEntete`), la position sert de repli.
function colonnesDeMontants(lignesDeCompte: string[][], colonneCompte: number): [number, number] | null {
  const largeur = largeurDes(lignesDeCompte)
  const scores: { colonne: number; n: number }[] = []
  for (let c = 0; c < largeur; c++) {
    if (c === colonneCompte) continue
    const n = lignesDeCompte.filter((l) => parseMontantBancaire(l[c] ?? '') !== null).length
    if (n > 0) scores.push({ colonne: c, n })
  }
  // À égalité de densité, la colonne la plus à GAUCHE d'abord : c'est l'ordre de lecture, et c'est
  // ce qui donne débit puis crédit sur une balance normalement présentée.
  scores.sort((a, b) => b.n - a.n || a.colonne - b.colonne)
  if (scores.length < 2) return null
  const [a, b] = [scores[0].colonne, scores[1].colonne]
  return a < b ? [a, b] : [b, a]
}

// Les mots d'un en-tête, sans accents ni ponctuation : « Solde débiteur », « Mouvements débit », « Débit (période) »,
// « Report crédit ». Un en-tête se reconnaît MOT À MOT, jamais par bout de texte.
function motsDeLEntete(texte: string): string[] {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length > 0)
}

const MOTS_DU_DEBIT = new Set(['debit', 'debits', 'debiteur', 'debiteurs'])
const MOTS_DU_CREDIT = new Set(['credit', 'credits', 'crediteur', 'crediteurs'])
const MOTS_DU_SOLDE = new Set(['solde', 'soldes'])

type ColonnesNommees = { debit: number; credit: number; duSolde: boolean } | { refus: RefusDesColonnes }

// Quand une ligne d'en-tête nomme les colonnes, elle fait foi : c'est la seule source qui distingue
// vraiment un débit d'un crédit. Cherchée dans les cinq premières lignes seulement — au-delà, ce
// n'est plus un en-tête mais du contenu qui y ressemble.
//
// UNE BALANCE PORTE SOUVENT TROIS PAIRES (relecture du 01/01/2027, balance-reprise#1) : « Report débit ; Report crédit ;
// Débit ; Crédit ; Solde débiteur ; Solde créditeur », ou « Mouvements débit … Solde débit … ». Hier la PREMIÈRE colonne
// nommée l'emportait : la période, sans le report — et ses deux colonnes s'équilibrent par la partie double, si bien que le
// contrôle disait « équilibrée » sur des à-nouveaux tous faux. La paire du SOLDE l'emporte quand l'en-tête la nomme, seule ;
// une seule paire nommée se lit comme hier ; plusieurs sans solde désigné se REFUSENT (la règle des imports de relevé : ce
// qui n'est pas sûr se refuse), jamais une paire devinée par sa place. Une cellule qui dit à la fois débit et crédit
// (« Solde D/C », « Solde débit/crédit ») ne désigne ni l'un ni l'autre.
function colonnesParEntete(lignes: string[][]): ColonnesNommees | null {
  for (const ligne of lignes.slice(0, 5)) {
    const debits: number[] = []
    const credits: number[] = []
    const soldesDebit: number[] = []
    const soldesCredit: number[] = []
    ligne.forEach((v, i) => {
      const mots = motsDeLEntete(v)
      const auDebit = mots.some((m) => MOTS_DU_DEBIT.has(m))
      const auCredit = mots.some((m) => MOTS_DU_CREDIT.has(m))
      if (auDebit === auCredit) return
      const solde = mots.some((m) => MOTS_DU_SOLDE.has(m))
      if (auDebit) { debits.push(i); if (solde) soldesDebit.push(i) }
      else { credits.push(i); if (solde) soldesCredit.push(i) }
    })
    if (debits.length === 0 || credits.length === 0) continue
    if (soldesDebit.length > 1 || soldesCredit.length > 1) return { refus: { motif: 'plusieurs paires de solde' } }
    if (soldesDebit.length === 1 && soldesCredit.length === 1) return { debit: soldesDebit[0], credit: soldesCredit[0], duSolde: true }
    if (debits.length === 1 && credits.length === 1) return { debit: debits[0], credit: credits[0], duSolde: false }
    return { refus: { motif: 'plusieurs paires nommées', debits: debits.length, credits: credits.length } }
  }
  return null
}

// Les colonnes qui ne portent QUE des montants (ou des vides, ou « - » pour zéro) sur les lignes de compte, au moins un :
// c'est ce qui compte les paires d'une balance. Une colonne de texte (un libellé, un numéro de pièce « AB12 ») n'en est pas.
function colonnesDeMontantsPurs(lignesDeCompte: string[][], colonneCompte: number): number[] {
  const largeur = largeurDes(lignesDeCompte)
  const pures: number[] = []
  for (let c = 0; c < largeur; c++) {
    if (c === colonneCompte) continue
    let lus = 0
    let pure = true
    for (const l of lignesDeCompte) {
      const v = (l[c] ?? '').trim()
      if (v === '' || v === '-') continue
      if (parseMontantBancaire(v) === null) { pure = false; break }
      lus++
    }
    if (pure && lus > 0) pures.push(c)
  }
  return pures
}

// La colonne du libellé est celle qui porte le plus de texte non numérique, hors comptes et montants
// — même critère de DENSITÉ que pour le libellé d'un relevé bancaire, et pour la même raison : une
// moyenne de longueur ferait gagner une colonne presque toujours vide dès que ses rares valeurs sont
// longues (voir csv.ts).
function colonneDuLibelle(lignesDeCompte: string[][], exclues: number[]): number {
  const largeur = largeurDes(lignesDeCompte)
  let meilleure = -1
  let meilleurCompte = 0
  for (let c = 0; c < largeur; c++) {
    if (exclues.includes(c)) continue
    const n = lignesDeCompte.filter((l) => {
      const v = (l[c] ?? '').trim()
      return v.length > 0 && parseMontantBancaire(v) === null
    }).length
    if (n > meilleurCompte) {
      meilleurCompte = n
      meilleure = c
    }
  }
  return meilleure
}

export function lireBalance(rows: string[][]): ResultatLectureBalance {
  const vide: ResultatLectureBalance = { lignes: [], colonnes: null, ignorees: [], refus: null }
  const colonneCompte = colonneDesComptes(rows)
  if (colonneCompte === -1) {
    // Aucun numéro de compte nulle part : ce fichier n'est pas une balance. Le dire ainsi plutôt que
    // de rendre une liste vide, qui se lirait « balance vide » — ce n'est pas la même information.
    return { ...vide, ignorees: rows.map((ligne) => ({ ligne, motif: 'aucun numéro de compte' as const })) }
  }

  const lignesDeCompte = rows.filter((l) => estNumeroDeCompte(l[colonneCompte] ?? ''))
  const parEntete = colonnesParEntete(rows)
  if (parEntete && 'refus' in parEntete) return { ...vide, refus: parEntete.refus }
  const pures = colonnesDeMontantsPurs(lignesDeCompte, colonneCompte)
  if (parEntete && !parEntete.duSolde) {
    // Une paire nommée qui n'est pas celle du solde, à côté d'autres colonnes de montants : le report, ou un solde que
    // l'en-tête tait. La paire nommée peut n'être que la période : rien ne le dit, la lecture se refuse.
    const horsDeLaPaire = pures.filter((c) => c !== parEntete.debit && c !== parEntete.credit).length
    if (horsDeLaPaire > 0) return { ...vide, refus: { motif: 'montants hors de la paire nommée', colonnes: horsDeLaPaire } }
  } else if (!parEntete && pures.length > 2) {
    return { ...vide, refus: { motif: 'plus de deux colonnes de montants', colonnes: pures.length } }
  }
  const parPosition = colonnesDeMontants(lignesDeCompte, colonneCompte)
  const montants = parEntete ? { debit: parEntete.debit, credit: parEntete.credit } : (parPosition ? { debit: parPosition[0], credit: parPosition[1] } : null)
  if (!montants) return { ...vide, ignorees: rows.map((ligne) => ({ ligne, motif: 'aucun montant lisible' as const })) }

  const libelle = colonneDuLibelle(lignesDeCompte, [colonneCompte, montants.debit, montants.credit])
  const colonnes = { compte: colonneCompte, libelle, debit: montants.debit, credit: montants.credit }

  const lignes: LigneBalance[] = []
  const ignorees: ResultatLectureBalance['ignorees'] = []
  for (const ligne of rows) {
    if (!estNumeroDeCompte(ligne[colonneCompte] ?? '')) {
      ignorees.push({ ligne, motif: 'aucun numéro de compte' })
      continue
    }
    const debit = parseMontantBancaire(ligne[montants.debit] ?? '')
    const credit = parseMontantBancaire(ligne[montants.credit] ?? '')
    if (debit === null && credit === null) {
      ignorees.push({ ligne, motif: 'aucun montant lisible' })
      continue
    }
    lignes.push({
      compte: (ligne[colonneCompte] ?? '').trim(),
      libelle: libelle === -1 ? '' : (ligne[libelle] ?? '').trim(),
      debit: debit ?? 0,
      credit: credit ?? 0,
    })
  }

  return { lignes, colonnes, ignorees, refus: null }
}

export interface ControleBalance {
  totalDebit: number
  totalCredit: number
  /** Débit − crédit. Zéro sur une balance complète ; tout le reste est un fichier amputé. */
  ecart: number
  equilibree: boolean
}

// Une balance équilibrée est la définition même d'une balance : toute écriture ayant été passée en
// partie double, la somme des débits égale la somme des crédits. Un écart ne se discute donc pas —
// il dit que le fichier ne contient pas tout, et il faut le savoir AVANT d'adosser une comptabilité
// dessus. C'est mot pour mot le contrôle du relevé bancaire, sur un autre document.
//
// AU CENTIME, EN CENTIMES ENTIERS (BAL-REPRISE-CENTIME (A), réponse du cabinet du 14/12/2026), comme l'équilibre d'une
// écriture (`soldeEnCentimes`, BAL-Q1 (A)), la Balance des comptes et le FEC : chaque montant ramené à ses centimes AVANT la
// somme. Hier, un centime d'écart passait pour un arrondi d'export et la balance se disait « équilibrée » ; ses à-nouveaux,
// eux, devaient l'être exactement (lib/aNouveaux.ts, et `enregistrer_a_nouveaux` en base) : l'écran ouvrait un dossier sur des
// soldes que la base refusait. Les sommes de flottants (0,1 + 0,2 ≠ 0,3) ne font aucun écart en centimes entiers.
export function controlerBalance(lignes: LigneBalance[]): ControleBalance {
  const debit = lignes.reduce((s, l) => s + enCentimes(l.debit), 0)
  const credit = lignes.reduce((s, l) => s + enCentimes(l.credit), 0)
  return { totalDebit: debit / 100, totalCredit: credit / 100, ecart: (debit - credit) / 100, equilibree: debit === credit }
}

function enCentimes(n: number): number {
  return Math.round(n * 100)
}

/** Classe du PCG (1 à 8) d'un numéro de compte — le premier chiffre, et rien d'autre. */
export function classeDuCompte(compte: string): number | null {
  const c = compte.trim()
  return NUMERO_DE_COMPTE.test(c) ? Number(c[0]) : null
}
