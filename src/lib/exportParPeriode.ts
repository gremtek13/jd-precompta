import { dernierJourDuMois, formatDate, formatMoney } from './format'
import { accorder } from './pluriel'
import {
  encoderWindows1252, lignesQuiPartent, type CompteDeLExport, type ExportMisEnForme, type JournalDeLExport, type JournauxReunis,
} from './profilsDExport'

// L'EXPORT VERS UN LOGICIEL COMPTABLE PAR PÉRIODE (EXP-Q3 (A), tranchée par le cabinet : « une période choisie, avec un journal
// des exports qui avertit » ; la recherche : docs/conceptions/57-exports-vers-les-logiciels-comptables.md, § 5 et § 11). Un
// cabinet importe au mois ou au trimestre ; le FEC, lui, est annuel (article A47 A-1 du LPF).
//
// LE FICHIER D'UNE PÉRIODE EST UNE TRANCHE DU FICHIER DE L'EXERCICE. Aucun second chemin de composition : le profil met en forme
// le FEC de l'exercice ENTIER, comme hier (`mettreEnFormePourAcd`), et ce module n'en garde que les lignes dont la date
// d'écriture (EcritureDate) tombe dans la période — chacune à l'octet près, dans l'ordre du fichier, sous le même en-tête. D'où :
//
// - LE NUMÉRO CONTINU D'ACD reste celui de l'exercice. ACD numérote ses écritures d'un entier continu sur TOUT l'exercice (le FEC
//   relevé le 17/11/2026, § 3.1) : le fichier de janvier porte 1 à 120, celui de février 121 à 250, et douze fichiers mensuels
//   portent ensemble exactement les numéros du fichier annuel. Repartir de 1 dans chaque fichier aurait donné à deux écritures
//   distinctes, importées à un mois d'écart, le même numéro. Un fichier de période ne commence donc pas à 1 et peut sauter des
//   numéros (ceux des autres périodes, le FEC rangeant ses lignes par journal) ; l'écran le dit. Tant que l'exercice n'est pas
//   validé, une écriture ajoutée avant d'autres décale leurs numéros : c'est le risque « des écritures qui bougent » (§ 5). Le
//   journal des exports (lib/journalDesExports.ts) dit qu'une écriture de la période a changé, jamais qu'un numéro a bougé : son
//   empreinte écarte EcritureNum, que la validation et toute écriture plus ancienne renumérotent. Le numéro de l'exercice est la
//   réponse (A) d'EXPPER-Q2, tranchée le 04/12/2026 ; le premier essai d'import d'ACD dira si ces numéros comptent.
// - LES JOURNAUX, LES COMPTES, LES CODES et l'encodage sont ceux du profil sur l'exercice : un refus du profil — un caractère hors
//   de Windows-1252, un compte trop long, deux comptes confondus —, où qu'il soit dans l'exercice, retient aussi l'export d'une
//   période (le fichier d'une période ne contredit jamais celui de l'exercice ; deux comptes confondus le seraient d'un fichier à
//   l'autre chez le logiciel).
// - UNE ÉCRITURE NE SE COUPE PAS : toutes ses lignes ont une date, la sienne ; une écriture dont des lignes tomberaient de part et
//   d'autre de la période se refuse, et la période doit s'équilibrer au centime (débit = crédit, en centimes entiers).
// - LA PÉRIODE NE SORT JAMAIS DE L'EXERCICE : des bornes hors de lui se refusent ; un export ne couvre jamais deux exercices.
//
// Les dates : le calendrier civil (lib/format.ts), des chaînes AAAA-MM-JJ comparées comme telles, jamais un objet `Date`.
//
// Pur, sans `supabase.ts` : la lecture des mois couverts par un relevé contrôlé vit dans lib/exportParPeriodeLecture.ts.

/**
 * Le drapeau de l'écran : baissé, l'export ne connaît que l'exercice entier, comme hier. LEVÉ le 04/12/2026 : sans migration, le
 * fichier de « Exercice entier » est celui d'hier à l'octet (exportParPeriode.test.ts, ExportVersUnLogiciel.test.tsx), et le
 * fichier d'une période est une tranche de celui-là.
 */
export const EXPORT_PAR_PERIODE_OFFERT: boolean = true

/** Un exercice : son premier et son dernier jour (AAAA-MM-JJ). */
export interface BornesDeLExercice { debut: string; fin: string }

/** L'exercice civil d'une année : le FEC de l'onglet Écritures est un fichier par année civile (`nomFichierFec`). */
export function exerciceCivil(annee: number): BornesDeLExercice {
  return { debut: `${annee}-01-01`, fin: `${annee}-12-31` }
}

/** Ce que le cabinet choisit : l'exercice entier (d'emblée), un mois, un trimestre, ou des bornes saisies. */
export type ChoixDeLaPeriode =
  | { sorte: 'exercice' }
  | { sorte: 'mois'; mois: string }
  | { sorte: 'trimestre'; rang: number }
  | { sorte: 'bornes'; du: string; au: string }

export const EXERCICE_ENTIER: ChoixDeLaPeriode = { sorte: 'exercice' }

/** La période jugée : ses bornes, si elle couvre l'exercice entier, et ses mots. */
export type PeriodeJugee =
  | { ok: true; du: string; au: string; entiere: boolean; libelle: string }
  | { ok: false; refus: string }

const NOMS_DES_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre',
  'novembre', 'décembre'] as const

const FORME_D_UNE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Une date civile qui existe (le 30 février ne passe pas), AAAA-MM-JJ. */
export function dateCivileValide(texte: string): boolean {
  const m = FORME_D_UNE_DATE.exec(texte)
  if (!m) return false
  const mois = Number(m[2])
  if (mois < 1 || mois > 12 || Number(m[3]) < 1) return false
  return texte <= dernierJourDuMois(texte)
}

/** « janvier 2026 », d'un mois AAAA-MM. */
export function nomDuMois(mois: string): string {
  return `${NOMS_DES_MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`
}

/** Le mois qui suit un mois AAAA-MM. */
function moisSuivant(mois: string): string {
  const annee = Number(mois.slice(0, 4))
  const m = Number(mois.slice(5, 7))
  return m === 12 ? `${annee + 1}-01` : `${annee}-${String(m + 1).padStart(2, '0')}`
}

/** Les mois civils que touche l'intervalle [du, au], dans l'ordre (AAAA-MM). */
export function moisTouches(du: string, au: string): string[] {
  const mois: string[] = []
  for (let m = du.slice(0, 7); m <= au.slice(0, 7); m = moisSuivant(m)) mois.push(m)
  return mois
}

/** Les mois que l'exercice propose : chacun réduit à ses jours dans l'exercice (un premier exercice peut commencer en cours de mois). */
export function moisDeLExercice(exercice: BornesDeLExercice): { mois: string; du: string; au: string; libelle: string }[] {
  return moisTouches(exercice.debut, exercice.fin).map((mois) => {
    const du = `${mois}-01` < exercice.debut ? exercice.debut : `${mois}-01`
    const dernier = dernierJourDuMois(`${mois}-01`)
    const au = dernier > exercice.fin ? exercice.fin : dernier
    return { mois, du, au, libelle: nomDuMois(mois) }
  })
}

/**
 * Les trimestres que l'exercice propose : trois mois de suite depuis le premier mois de l'exercice — les trimestres civils pour
 * un exercice civil —, le dernier réduit à la fin de l'exercice.
 */
export function trimestresDeLExercice(exercice: BornesDeLExercice): { rang: number; du: string; au: string; libelle: string }[] {
  const mois = moisDeLExercice(exercice)
  const trimestres: { rang: number; du: string; au: string; libelle: string }[] = []
  for (let i = 0; i < mois.length; i += 3) {
    const groupe = mois.slice(i, i + 3)
    const rang = i / 3 + 1
    const premier = NOMS_DES_MOIS[Number(groupe[0].mois.slice(5, 7)) - 1]
    const dernier = groupe.at(-1)!
    trimestres.push({
      rang, du: groupe[0].du, au: dernier.au,
      libelle: `${rang === 1 ? '1er' : `${rang}e`} trimestre (${premier} à ${nomDuMois(dernier.mois)})`,
    })
  }
  return trimestres
}

/** Juge le choix contre l'exercice. Des bornes saisies hors de lui, inversées ou qui ne sont pas des dates se refusent. */
export function jugerLaPeriode(choix: ChoixDeLaPeriode, exercice: BornesDeLExercice): PeriodeJugee {
  const entiere = (du: string, au: string) => du === exercice.debut && au === exercice.fin
  switch (choix.sorte) {
    case 'exercice':
      return { ok: true, du: exercice.debut, au: exercice.fin, entiere: true, libelle: 'l’exercice entier' }
    case 'mois': {
      const m = moisDeLExercice(exercice).find((x) => x.mois === choix.mois)
      if (!m) return { ok: false, refus: 'Ce mois n’est pas dans l’exercice : un export ne couvre jamais deux exercices.' }
      return { ok: true, du: m.du, au: m.au, entiere: entiere(m.du, m.au), libelle: m.libelle }
    }
    case 'trimestre': {
      const t = trimestresDeLExercice(exercice).find((x) => x.rang === choix.rang)
      if (!t) return { ok: false, refus: 'Ce trimestre n’est pas dans l’exercice.' }
      return { ok: true, du: t.du, au: t.au, entiere: entiere(t.du, t.au), libelle: `le ${t.libelle}` }
    }
    case 'bornes': {
      if (choix.du === '' || choix.au === '') return { ok: false, refus: 'La période est à saisir : son premier et son dernier jour.' }
      if (!dateCivileValide(choix.du) || !dateCivileValide(choix.au)) {
        return { ok: false, refus: 'Une borne de la période n’est pas une date du calendrier (JJ/MM/AAAA).' }
      }
      if (choix.du > choix.au) return { ok: false, refus: 'Le premier jour de la période vient après le dernier.' }
      if (choix.du < exercice.debut || choix.au > exercice.fin) {
        return {
          ok: false,
          refus: `La période sort de l’exercice (du ${formatDate(exercice.debut)} au ${formatDate(exercice.fin)}) : un export ne `
            + 'couvre jamais deux exercices — exportez chaque exercice à part.',
        }
      }
      return {
        ok: true, du: choix.du, au: choix.au, entiere: entiere(choix.du, choix.au),
        libelle: `la période du ${formatDate(choix.du)} au ${formatDate(choix.au)}`,
      }
    }
  }
}

/** AAAA-MM-JJ → AAAAMMJJ, la forme des dates du FEC. */
function enDateDuFec(date: string): string {
  return date.replaceAll('-', '')
}

/**
 * Le nom du fichier d'une période : celui du FEC de l'exercice, la période en plus — `<SIREN>FEC<AAAAMMJJ>_<du>-<au>.txt`. La
 * date de clôture du nom reste celle de l'exercice (un fichier de janvier ne se fait pas passer pour le FEC d'un exercice clos au
 * 31 janvier). L'exercice entier garde le nom d'hier. Le nom qu'ACD accepte reste à éprouver (EXP-E4).
 */
export function nomDuFichierDeLaPeriode(nomDuFec: string, periode: Extract<PeriodeJugee, { ok: true }>): string {
  if (periode.entiere) return nomDuFec
  return nomDuFec.replace(/(\.txt)?$/, `_${enDateDuFec(periode.du)}-${enDateDuFec(periode.au)}$1`)
}

/** Un montant du FEC (« 1234,56 ») en centimes entiers, ou null s'il n'a pas cette forme. */
export function centimesDuFec(montant: string): number | null {
  const m = /^(-?)(\d+)(?:,(\d{1,2}))?$/.exec(montant)
  if (!m) return null
  const centimes = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))
  return m[1] === '-' ? -centimes : centimes
}

/** Le fichier d'une période, tiré de celui de l'exercice. */
export type ExportDeLaPeriode =
  | {
    ok: true
    texte: string
    octets: Uint8Array
    ecritures: number
    lignes: number
    /** Les EcritureNum du FEC qui partent, avec leur numéro continu (celui de l'exercice) : les justificatifs de la période. */
    numeros: ReadonlyMap<string, number>
    comptes: CompteDeLExport[]
    journaux: JournalDeLExport[]
    reunis: JournauxReunis[]
    vingtDeux: boolean
    /** Le premier et le dernier numéro continu de la période, ou null sans écriture. */
    premierNumero: number
    dernierNumero: number
    /** Le total des débits et celui des crédits de la période, en centimes : égaux. */
    debit: number
    credit: number
  }
  | { ok: false; refus: string[] }

/**
 * Les lignes du fichier de l'exercice (`exercice`, la mise en forme d'ACD du texte `fec`) dont la date d'écriture tombe dans
 * [du, au]. Chaque ligne du fichier se relit contre la ligne du FEC dont le profil l'a tirée — les mêmes, dans le même ordre, à
 * celles du journal des à-nouveaux près (`lignesQuiPartent`, la règle même du profil) — pour dire nos journaux, nos comptes et
 * les pièces de la période. Une période qui couvre tout l'exercice rend le fichier de l'exercice à l'octet.
 */
export function restreindreALaPeriode(
  fec: string,
  exercice: Extract<ExportMisEnForme, { ok: true }>,
  sansANouveaux: boolean,
  periode: { du: string; au: string },
): ExportDeLaPeriode {
  const sortie = exercice.texte.split('\r\n')
  if (sortie.at(-1) === '') sortie.pop()
  const entete = sortie[0].split('\t')
  const iDate = entete.indexOf('EcritureDate')
  const iNum = entete.indexOf('EcritureNum')
  const iDebit = entete.indexOf('Debit')
  const iCredit = entete.indexOf('Credit')
  const lignesDuFec = fec.split('\r\n')
  const enteteDuFec = (lignesDuFec[0] ?? '').split('\t')
  const iJournalDuFec = enteteDuFec.indexOf('JournalCode')
  const iNumDuFec = enteteDuFec.indexOf('EcritureNum')
  const iCompteDuFec = enteteDuFec.indexOf('CompteNum')
  const illisible = { ok: false as const, refus: ['Le fichier de l’exercice ne se relit pas contre le FEC : rien ne part.'] }
  if ([iDate, iNum, iDebit, iCredit, iJournalDuFec, iNumDuFec, iCompteDuFec].some((i) => i < 0)) return illisible
  const partent = lignesQuiPartent(sansANouveaux)
  const sources = lignesDuFec.slice(1).filter((l) => l !== '').map((l) => l.split('\t'))
    .filter((c) => partent(c[iJournalDuFec] ?? ''))
  if (sources.length !== sortie.length - 1) return illisible

  const du = enDateDuFec(periode.du)
  const au = enDateDuFec(periode.au)
  const gardees: string[] = []
  const numeros = new Map<string, number>()
  const nosComptes = new Set<string>()
  const nosJournaux = new Set<string>()
  const dedans = new Map<string, boolean>()
  const coupees: string[] = []
  const illisibles: string[] = []
  let debit = 0
  let credit = 0
  for (let i = 1; i < sortie.length; i++) {
    const champs = sortie[i].split('\t')
    const source = sources[i - 1]
    const date = champs[iDate]
    const numero = champs[iNum]
    const dans = date >= du && date <= au
    const avant = dedans.get(numero)
    if (avant === undefined) dedans.set(numero, dans)
    else if (avant !== dans && !coupees.includes(numero)) coupees.push(numero)
    if (!dans) continue
    const d = centimesDuFec(champs[iDebit])
    const c = centimesDuFec(champs[iCredit])
    if (d === null || c === null) { illisibles.push(`Ligne ${i + 1} du fichier (écriture ${numero}) : un montant ne se lit pas.`); continue }
    debit += d
    credit += c
    gardees.push(sortie[i])
    numeros.set(source[iNumDuFec], Number(numero))
    nosComptes.add(source[iCompteDuFec])
    nosJournaux.add(source[iJournalDuFec])
  }

  const refus = [
    ...coupees.map((n) => `L’écriture ${n} a des lignes de part et d’autre de la période : une écriture ne se coupe pas — `
      + 'choisissez des bornes qui la gardent entière.'),
    ...illisibles,
  ]
  if (refus.length > 0) return { ok: false, refus }
  if (gardees.length === 0) return { ok: false, refus: ['Aucune écriture dans cette période : rien à exporter.'] }
  if (debit !== credit) {
    return {
      ok: false,
      refus: [`La période ne s’équilibre pas : ${formatMoney(debit / 100)} au débit, ${formatMoney(credit / 100)} au crédit — rien ne part.`],
    }
  }

  const texte = [sortie[0], ...gardees].join('\r\n') + '\r\n'
  const numerosContinus = [...numeros.values()]
  const reunis = exercice.reunis
    .map((r) => ({ ...r, journaux: r.journaux.filter((j) => nosJournaux.has(j.nous)) }))
    .filter((r) => r.journaux.length > 1)
  return {
    ok: true,
    texte,
    octets: texte === exercice.texte ? exercice.octets : encoderWindows1252(texte),
    ecritures: new Set(numerosContinus).size,
    lignes: gardees.length,
    numeros,
    comptes: exercice.comptes.filter((c) => nosComptes.has(c.nous)),
    journaux: exercice.journaux.filter((j) => nosJournaux.has(j.nous)),
    reunis,
    vingtDeux: exercice.vingtDeux,
    premierNumero: Math.min(...numerosContinus),
    dernierNumero: Math.max(...numerosContinus),
    debit,
    credit,
  }
}

/** La phrase du résumé d'une période, dite avant le clic. */
export function phraseDeLaPeriode(libelle: string, p: Extract<ExportDeLaPeriode, { ok: true }>): string {
  return `Pour ${libelle} : ${accorder(p.ecritures, 'écriture')}, ${accorder(p.lignes, 'ligne')} ; `
    + `${formatMoney(p.debit / 100)} au débit et autant au crédit.`
}

/** La phrase des numéros d'une période : ceux de l'exercice, pas une suite qui repart de 1. */
export function phraseDesNumeros(p: Extract<ExportDeLaPeriode, { ok: true }>, exerciceValide: boolean): string {
  // « à-nouveaux compris » : la numérotation les compte toujours, qu'on les écarte ou non (EXPPER-Q4 (A)).
  return `Les écritures gardent le numéro qu’elles ont dans le fichier de l’exercice entier, à-nouveaux compris (de ${p.premierNumero} à ${p.dernierNumero}, `
    + 'sans ceux des autres périodes) : deux fichiers de périodes différentes ne portent jamais le même numéro.'
    + (exerciceValide ? '' : ' L’exercice n’est pas validé : une écriture ajoutée ou retirée avant elles décalera ces numéros, '
      + 'et une écriture déjà exportée peut encore changer.')
}

/**
 * Les mois de la période qu'aucun relevé contrôlé ne couvre (la règle de « Mon année », `moisRecusDuReleve`) : une attention,
 * jamais un refus — des écritures de banque peuvent y manquer encore.
 */
export function moisNonCouverts(periode: { du: string; au: string }, recu: (mois: string) => boolean): string[] {
  return moisTouches(periode.du, periode.au).filter((m) => !recu(m))
}

/** La phrase de l'attention des mois non couverts. */
export function phraseDesMoisNonCouverts(mois: readonly string[]): string {
  const noms = mois.map(nomDuMois)
  const liste = noms.length === 1 ? noms[0] : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`
  return `${mois.length === 1 ? 'Le mois de' : 'Les mois de'} ${liste} ${mois.length === 1 ? 'n’est' : 'ne sont'} pas `
    + `${mois.length === 1 ? 'couvert' : 'couverts'} jusqu’à ${mois.length === 1 ? 'sa' : 'leur'} fin par un relevé contrôlé : `
    + 'des écritures de banque peuvent y manquer encore.'
}
