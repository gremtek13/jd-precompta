import { libelleDeLigne, type ColumnMapping } from './csv'
import { formatDate, formatMoney } from './format'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'

// Lignes de solde d'un relevé bancaire, et contrôle de cohérence qui en découle.
//
// Un relevé ne contient pas que des opérations : il porte aussi le solde d'ouverture et le solde de
// clôture de la période. Importées comme des mouvements, ces deux lignes faussent tous les totaux
// bancaires — sur le premier relevé réel, 8 270,84 € et 20 023,55 € comptés comme des encaissements,
// soit 28 000 € de mouvements qui n'existent pas. Elles ne peuvent en plus jamais être rapprochées :
// aucune pièce ne leur correspondra jamais.
//
// **Mais elles valent mieux que d'être jetées.** Ensemble, elles permettent de vérifier le relevé
// lui-même : solde d'ouverture + somme des mouvements doit donner le solde de clôture. Quand ça ne
// tombe pas juste, le relevé est incomplet ou altéré — et c'est exactement ce qu'un cabinet doit
// savoir AVANT de bâtir une comptabilité dessus. Sur le premier relevé réel, le contrôle révèle un
// écart de 5 359,00 € que rien dans les données n'explique.

export type MotifSolde = 'ligne plus courte que les opérations' | 'libellé de solde'

export interface LigneDeSolde {
  // Index de la ligne dans le tableau fourni, pour que l'appelant la retrouve.
  index: number
  motif: MotifSolde
}

// Les mots qu'une banque met autour de « solde » sur une ligne de solde (« SOLDE CREDITEUR AU 28/02/2025 », « Nouveau
// solde », « Solde précédent », « SOLDE INTERMEDIAIRE A REPORTER », « SOLDE EN VOTRE FAVEUR », « Solde à ce jour »,
// « SOLDE AU 31 JANV 2025 », « Page 1/3 » d'une ligne PDF recollée), sans accents ni casse.
const MOTS_D_UN_SOLDE = new Set([
  'solde', 'soldes', 'ancien', 'nouveau', 'precedent', 'anterieur', 'crediteur', 'debiteur', 'initial', 'final', 'finale',
  'ouverture', 'cloture', 'credit', 'debit', 'cr', 'db', 'dr', 'depart', 'debut', 'fin', 'periode', 'comptable',
  'disponible', 'provisoire', 'intermediaire', 'reporte', 'report', 'reporter', 'courant', 'compte', 'releve', 'votre',
  'faveur', 'situation', 'arrete', 'date', 'mois', 'jour', 'veille', 'ce', 'apres', 'operation', 'valeur', 'total',
  'euros', 'euro', 'eur', 'page', 'sur',
  'a', 'au', 'aux', 'du', 'de', 'des', 'd', 'l', 'le', 'la', 'les', 'en', 'n', 'no',
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre',
  'janv', 'fev', 'fevr', 'avr', 'juil', 'sept', 'oct', 'nov', 'dec',
])

// Les mots d'un texte, sans accents ni casse. Un « mot » qui porte un chiffre — une date, un montant, un numéro de compte
// comme « 073921S » — ne compte pas comme un mot : il ne dit rien de la nature de la ligne.
function motsDuTexte(texte: string): string[] {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m && !/\d/.test(m))
}

// Ce qu'un libellé dit d'une ligne :
//   - « solde » : il A LA FORME d'un solde — il dit « solde » et rien d'autre qu'un solde, ses mots tous de ceux qu'une
//     banque met autour (`MOTS_D_UN_SOLDE`) ;
//   - « à trancher » : il dit « solde » sans en avoir la forme. « VIR M DUPONT SOLDE NOTE HONORAIRES » est une recette ;
//     « SOLDE DU COMPTE » ou une formule de banque que la liste ne connaît pas est peut-être un solde. Ni l'un ni l'autre
//     ne se devine : pris pour un solde, une recette disparaît ; pris pour une opération, le solde du compte entre comme un
//     mouvement. Le cabinet tranche, ligne par ligne, avant l'import ;
//   - « operation » : le mot n'y est pas.
// L'ancienne règle, le seul mot « solde » n'importe où, prenait toute ligne qui le porte pour un solde, sans rien dire.
export type NatureDuLibelle = 'solde' | 'a trancher' | 'operation'

export function natureDuLibelle(texte: string): NatureDuLibelle {
  const mots = motsDuTexte(texte)
  if (!mots.some((m) => m === 'solde' || m === 'soldes')) return 'operation'
  return mots.every((m) => MOTS_D_UN_SOLDE.has(m)) ? 'solde' : 'a trancher'
}

export function aLaFormeDUnSolde(texte: string): boolean {
  return natureDuLibelle(texte) === 'solde'
}

// Ce que l'écran dit quand les lignes de solde reconnues ne sont pas exactement deux (ouverture et clôture) : le relevé
// s'importe, sans que son arithmétique soit vérifiée. Deux : rien à dire.
export function phraseDesSoldes(nombre: number): string | null {
  if (nombre === 2) return null
  if (nombre === 0) {
    return 'Aucune ligne de solde reconnue : le relevé s’importe sans vérification de son arithmétique (solde d’ouverture + '
      + 'mouvements = solde de clôture).'
  }
  return `${accorderLeGroupe(nombre, 'ligne[s] de solde reconnue[s]')}, alors qu’il en faut exactement deux `
    + `(ouverture et clôture) : le relevé s’importe sans vérification de son arithmétique. ${formeDuGroupe(nombre, '[Cette ligne ne s’importe|Ces lignes ne s’importent]')} pas.`
}

// Repère les lignes qui décrivent un solde plutôt qu'une opération. Deux signaux, volontairement
// conservateurs — un mouvement pris pour un solde disparaîtrait de la comptabilité :
//
//   - le libellé a la forme d'un solde (`aLaFormeDUnSolde` : la plupart des banques françaises écrivent le mot, et rien
//     d'autre qu'un solde autour) ;
//   - la ligne a MOINS de colonnes que les opérations du même fichier. Une banque qui écrit un solde
//     n'a ni type d'opération ni libellé à mettre : elle produit un enregistrement plus court. C'est
//     le seul signal disponible sur le relevé réel, où les deux lignes de solde portent le numéro de
//     compte en guise de libellé, sans jamais écrire le mot « solde ».
//
// Rien n'est supprimé ici : la fonction rend des candidates, l'appelant décide.
export function lignesDeSolde(rows: string[][], mapping: ColumnMapping): LigneDeSolde[] {
  if (rows.length === 0) return []

  // Largeur habituelle d'une opération : la plus fréquente, pas la plus grande. Une seule ligne
  // anormalement longue ne doit pas faire passer toutes les autres pour des soldes.
  const frequences = new Map<number, number>()
  for (const row of rows) frequences.set(row.length, (frequences.get(row.length) ?? 0) + 1)
  const largeurHabituelle = [...frequences.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]
  // Plus courte, une ligne ne l'est que s'il lui manque une colonne que l'import LIT (la date, le libellé, un montant) — le cas
  // du relevé réel, dont les soldes n'ont pas de libellé (28/11/2026). Le Crédit Agricole termine une ligne de crédit par un
  // point-virgule qu'il n'écrit pas après un débit (« …";45,60; » contre « …";;76,00; », OpenFlyers, « Modèle d'import de
  // relevé bancaire CSV Crédit Agricole avec point-virgule ») : quand les crédits étaient les plus nombreux — un praticien
  // payé par ses patients —, chaque débit, plus court d'une cellule vide, était pris pour un solde et ne s'importait pas.
  // Relecture adverse du 12/12/2026 : il lui manque une colonne qu'elle ne peut pas omettre — sa date, son libellé, ou toute
  // colonne de montants. Un débit qui s'arrête après son montant, sans la cellule vide du crédit (« 05/01/2026;CB;12,50 »
  // parmi des crédits « 06/01/2026;VIR;;45,00 »), ne manque que d'une colonne dont il n'a pas besoin : sous l'ancienne règle
  // (une colonne lue au-delà de sa fin), il était pris pour un solde dès que les crédits étaient les plus nombreux.
  const colonnesDesMontants = [mapping.colMontant, ...(mapping.autresMontants ?? [])]
  const manqueUneColonneNecessaire = (row: readonly string[]) => row.length <= mapping.colDate || row.length <= mapping.colLibelle
    || colonnesDesMontants.every((c) => row.length <= c)

  const trouvees: LigneDeSolde[] = []
  rows.forEach((row, index) => {
    if (aLaFormeDUnSolde(libelleDeLigne(row, mapping))) {
      trouvees.push({ index, motif: 'libellé de solde' })
      return
    }
    if (row.length < largeurHabituelle && manqueUneColonneNecessaire(row)) {
      trouvees.push({ index, motif: 'ligne plus courte que les opérations' })
    }
  })
  return trouvees
}

// ── Une ligne qui a la forme d'un total (IMPORT-TOTAL-Q1 (A), réponse du cabinet du 12/12/2026) ───────────────────────────
// Certaines banques écrivent sous leurs opérations une ligne DATÉE « Total des opérations », « TOTAL DES MOUVEMENTS DU
// MOIS », « Totaux débits crédits » : seul le mot « solde » était reconnu, et ce total, avec sa date et son montant, entrait
// comme un vrai mouvement (−1 250,00 € de « Total des opérations » faussait le mois). Mais « TOTAL ENERGIES » est une vraie
// dépense : aucun écart automatique. Le libellé qui a la FORME d'un total — il dit « total » ou « totaux », et ses autres
// mots sont tous de ceux qu'une banque met autour (`MOTS_D_UN_TOTAL`) — devient une ligne « à trancher », et le cabinet dit
// avant l'import si c'est un mouvement, un solde, ou une ligne à ignorer. « TOTAL ENERGIES » n'a pas cette forme
// (« energies » n'est pas un mot d'un total) : il s'importe comme hier, sans clic.
const MOTS_D_UN_TOTAL = new Set([
  ...MOTS_D_UN_SOLDE,
  'totaux', 'totalisation', 'general', 'generaux', 'cumul', 'cumule', 'cumules', 'operations', 'mouvement', 'mouvements',
  'debits', 'credits', 'ecritures', 'ecriture', 'sommes', 'somme', 'periode', 'semaine', 'trimestre', 'annee', 'exercice',
  'et', 'pour', 'par',
  // Le total d'une carte à débit différé (« TOTAL CARTE DU MOIS ») est peut-être LE mouvement du compte, peut-être la somme
  // des lignes au-dessus : c'est justement ce que le cabinet tranche.
  'carte', 'cartes', 'cb', 'bancaire', 'bancaires', 'virements', 'prelevements', 'cheques', 'remises', 'frais', 'commissions',
])

export function aLaFormeDUnTotal(texte: string): boolean {
  const mots = motsDuTexte(texte)
  return mots.some((m) => m === 'total' || m === 'totaux') && mots.every((m) => MOTS_D_UN_TOTAL.has(m))
}

// Pourquoi une ligne est à trancher : elle dit « solde » sans en avoir la forme, ou elle a la forme d'un total.
export type GenreATrancher = 'solde' | 'total'

// Les lignes « à trancher » que `lignesDeSolde` n'a pas déjà retenues comme soldes : celles qui disent « solde » sans en
// avoir la forme (`natureDuLibelle`), et celles qui ont la forme d'un total (`aLaFormeDUnTotal`). Le cabinet dit, pour
// chacune, ce qu'elle est, et l'import attend sa réponse.
export function lignesATrancherSelonLeGenre(rows: string[][], mapping: ColumnMapping): { index: number; genre: GenreATrancher }[] {
  const soldes = new Set(lignesDeSolde(rows, mapping).map((l) => l.index))
  return rows.flatMap((row, index): { index: number; genre: GenreATrancher }[] => {
    if (soldes.has(index)) return []
    const libelle = libelleDeLigne(row, mapping)
    if (natureDuLibelle(libelle) === 'a trancher') return [{ index, genre: 'solde' as const }]
    if (aLaFormeDUnTotal(libelle)) return [{ index, genre: 'total' as const }]
    return []
  })
}

export function lignesATrancher(rows: string[][], mapping: ColumnMapping): number[] {
  return lignesATrancherSelonLeGenre(rows, mapping).map((l) => l.index)
}

export interface ControleSolde {
  soldeInitial: number
  soldeFinal: number
  // Dates des deux lignes de solde : c'est ce qui permet de dire QUEL relevé ne boucle pas, une fois
  // le contrôle conservé en base et relu des mois plus tard (voir lib/controlesReleves.ts).
  dateInitiale: string
  dateFinale: string
  sommeMouvements: number
  // Ce que le solde de clôture devrait valoir d'après les mouvements importés.
  attendu: number
  // attendu − soldeFinal. Positif : le relevé porte plus d'entrées que le solde ne le justifie,
  // donc il manque des sorties (ou des entrées sont en double).
  ecart: number
  coherent: boolean
}

// Le contrôle n'a de sens qu'avec DEUX soldes, un d'ouverture et un de clôture. Avec un seul, ou
// aucun, il n'y a rien à vérifier — et prétendre le contraire donnerait un faux résultat rassurant.
//
// ÉCART NUL, EN CENTIMES ENTIERS (IMPORT-CENTIME-Q1 (A), réponse du cabinet du 12/12/2026) : un relevé n'a pas d'arrondi —
// la banque écrit chaque opération et chaque solde au centime. Chaque montant est ramené à ses centimes entiers AVANT la
// somme, comme l'équilibre d'une écriture (`soldeEnCentimes`, BAL-Q1 (A)) : le bruit des flottants (0,10 + 0,20 − 0,30)
// n'existe pas en entiers, et un centime réel d'écart — une opération de 0,01 € manquante — rend le relevé incohérent.
// L'ancienne tolérance de 0,01 € le disait « cohérent ».
export function controlerSolde(
  soldes: { date: string; montant: number }[],
  mouvements: { montant: number }[],
): ControleSolde | null {
  if (soldes.length !== 2) return null

  const [ouverture, cloture] = [...soldes].sort((a, b) => a.date.localeCompare(b.date))
  const sommeCentimes = mouvements.reduce((s, m) => s + centimes(m.montant), 0)
  const attenduCentimes = centimes(ouverture.montant) + sommeCentimes
  const ecartCentimes = attenduCentimes - centimes(cloture.montant)

  return {
    soldeInitial: ouverture.montant,
    soldeFinal: cloture.montant,
    dateInitiale: ouverture.date,
    dateFinale: cloture.date,
    sommeMouvements: sommeCentimes / 100,
    attendu: attenduCentimes / 100,
    ecart: ecartCentimes / 100,
    coherent: ecartCentimes === 0,
  }
}

// ── Un solde de clôture daté après le jour de l'import (IMPORT-FUTUR-Q2 (A), tranchée par le cabinet le 27/12/2026) ─────────
// Un relevé exporté avant la fin du mois imprime parfois le « SOLDE AU 31/12 » alors que ses opérations s'arrêtent au jour de
// l'export : le contrôle bouclait, et il était gardé jusqu'au 31 — décembre entier tenu pour couvert (« Mon année », l'alerte du
// chiffre d'affaires, la projection), le solde lu au 31 décembre peut-être faux. Une opération datée à venir est déjà écartée
// (IMPORT-FUTUR-Q1) ; le solde, lui, entrait au contrôle avec sa date. La fin du contrôle est RAMENÉE au jour de l'import (le
// jour civil de Paris, lu par l'appelant) : le relevé couvre jusqu'à aujourd'hui, pas au-delà, et reste contrôlé — le montant
// du solde ne change pas (au jour de l'export, c'est le solde du jour). Le côté fermé quand les DEUX soldes sont datés après
// aujourd'hui : aucune période du relevé n'est passée, rien ne se contrôle (`sansControle`), et l'aperçu le dit. Rien ne change
// d'un solde daté d'aujourd'hui ou d'avant, ni sans les deux soldes d'un contrôle.
export interface SoldesAuJourDeLImport {
  soldes: { date: string; montant: number }[]
  // La date imprimée du solde de clôture ramené, et le jour où il est ramené ; `null` : rien de ramené.
  ramene: { imprime: string; jour: string } | null
  // Les deux soldes datés après aujourd'hui : écartés du contrôle ; `null` sinon.
  sansControle: { du: string; au: string } | null
}

export function soldesAuJourDeLImport(soldes: readonly { date: string; montant: number }[], aujourdhui: string): SoldesAuJourDeLImport {
  if (soldes.length !== 2) return { soldes: [...soldes], ramene: null, sansControle: null }
  const [ouverture, cloture] = [...soldes].sort((a, b) => a.date.localeCompare(b.date))
  if (cloture.date <= aujourdhui) return { soldes: [...soldes], ramene: null, sansControle: null }
  if (ouverture.date > aujourdhui) return { soldes: [], ramene: null, sansControle: { du: ouverture.date, au: cloture.date } }
  // Seule la date du solde de clôture change ; les soldes se rendent dans l'ordre ouverture puis clôture, jamais dans celui du
  // fichier : une ouverture datée du jour même finit à la même date que la clôture ramenée, et le tri stable de `controlerSolde`
  // prendrait, d'un fichier antichronologique, la clôture pour l'ouverture (diff-11#2).
  return {
    soldes: [{ ...ouverture }, { date: aujourdhui, montant: cloture.montant }],
    ramene: { imprime: cloture.date, jour: aujourdhui },
    sansControle: null,
  }
}

// Ce que l'aperçu d'un import dit, avant le clic, d'un solde ramené au jour de l'import, ou de deux soldes datés à venir.
export function phraseDuSoldeAuJourDeLImport(r: Pick<SoldesAuJourDeLImport, 'ramene' | 'sansControle'>): string | null {
  if (r.ramene) {
    return `Le solde de clôture du fichier est daté du ${formatDate(r.ramene.imprime)}, après aujourd’hui (${formatDate(r.ramene.jour)}) : `
      + `le contrôle s’arrête à aujourd’hui, et ce relevé ne couvre que jusqu’au ${formatDate(r.ramene.jour)}. Les jours qui suivent `
      + 'attendent le relevé suivant.'
  }
  if (r.sansControle) {
    return `Les deux soldes du fichier sont datés après aujourd’hui (du ${formatDate(r.sansControle.du)} au ${formatDate(r.sansControle.au)}) : `
      + 'aucune période de ce relevé n’est encore passée, et aucun contrôle de solde n’est gardé pour lui.'
  }
  return null
}

// La phrase de `phraseDesSoldes` pour les soldes du contrôle d'un import. Les deux soldes datés après aujourd'hui sont écartés du
// contrôle, pas manquants : `phraseDuSoldeAuJourDeLImport` en dit la raison, et « Aucune ligne de solde reconnue » la
// contredirait (diff-11#1, diff-22#1).
export function phraseDesSoldesDuControle(r: {
  soldesDuControle: readonly unknown[]; soldesAuJour: Pick<SoldesAuJourDeLImport, 'sansControle'>
}): string | null {
  if (r.soldesAuJour.sansControle) return null
  return phraseDesSoldes(r.soldesDuControle.length)
}

function centimes(n: number): number {
  return Math.round(n * 100)
}

// LE RELEVÉ QUI NE BOUCLE PAS, DIT APRÈS L'IMPORT (CSV et PDF, BanqueTab), ses montants comme tout l'écran les écrit (`formatMoney`) :
// l'alerte les écrivait par `toFixed(2)`, à l'anglaise — « Solde d'ouverture 1000.00 € » (vu au banc des gestes, 28/11/2026).
export function phraseDuReleveQuiNeBouclePas(controle: ControleSolde): string {
  return `⚠ Ce relevé ne boucle pas.\nSolde d'ouverture ${formatMoney(controle.soldeInitial)} + mouvements ${formatMoney(controle.sommeMouvements)} `
    + `= ${formatMoney(controle.attendu)}, alors que le solde de clôture indique ${formatMoney(controle.soldeFinal)}.\n`
    + `Écart de ${formatMoney(Math.abs(controle.ecart))} : il manque probablement des opérations dans le fichier.`
}
