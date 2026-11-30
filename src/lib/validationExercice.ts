import type { Declaration2035 } from './declaration2035'
import type { EnteteDeclaration } from './gabarit2035'
import type { NumerotationFec } from './fec'
import { champsDeLaLigneDemandee, type ChampsBncDUneLigne } from './champsBncDesLignes'
import type { EcritureBrouillon, Immobilisation, JournalCode } from './types'
import { anneeDe } from './format'
import { exerciceDeLaLigneDInventaire, referenceDeLInventaire } from './pieceDeLInventaire'

// VALIDER UN EXERCICE (ligne 26.6 de la feuille de route, étape d). « Le caractère définitif des
// enregistrements du livre-journal est assuré, pour les comptabilités tenues au moyen de systèmes
// informatisés, par une procédure de validation, qui interdit toute modification ou suppression de
// l'enregistrement » (PCG, art. 1031-3). La base porte la procédure — `valider_exercice`, ses refus,
// l'intangibilité et les sources figées (supabase/essais/validationExercice.sql) — ; ce module porte ce que
// l'application lui apporte et ce qu'elle doit en dire :
//   - la FRONTIÈRE, et l'exercice qui fige une date, dits avec les mots de la base (`exercice_fige`) ;
//   - les pièces et les biens que la base refusera de modifier, pour que les écrans le disent avant ;
//   - le contrôle de la numérotation, qui nomme une écriture déséquilibrée au lieu du refus général de la
//     base ;
//   - la DEMANDE envoyée à `valider_exercice`, tirée de la numérotation même du FEC ;
//   - l'INSTANTANÉ de la 2035, gardé avec l'exercice pour qu'une évolution du calcul ne la change plus.

// ── La frontière ─────────────────────────────────────────────────────────────────────────────────────

// Le 31 décembre du dernier exercice validé, ou rien. Tout ce qui le précède est figé — y compris ce qui
// précède le PREMIER exercice validé, que la balance reprise ou le premier exercice portent.
export function frontiereDeValidation(anneesValidees: readonly number[]): string | null {
  return anneesValidees.length === 0 ? null : `${Math.max(...anneesValidees)}-12-31`
}

// Ce qu'un refus dit de l'exercice d'une date figée, mot pour mot comme la base (`exercice_fige`) : « validé »
// quand il l'est, sinon l'exercice validé qui le fige — un relevé de 2024 sur un dossier repris en 2025 et validé
// pour 2025 n'est pas « validé », il est figé par 2025. Nul quand l'exercice n'est pas figé.
export function exerciceQuiFige(annee: number, anneesValidees: readonly number[]): string | null {
  if (anneesValidees.includes(annee)) return `L'exercice ${annee} est validé`
  const posterieures = anneesValidees.filter((a) => a > annee)
  if (posterieures.length === 0) return null
  return `L'exercice ${annee} est figé par la validation de l'exercice ${Math.min(...posterieures)}`
}

// UNE DATE QUE LA VALIDATION A FIGÉE : au plus tard à la frontière. Aucune écriture ne s'y passe plus, et celles qui
// y sont ne se modifient ni ne se retirent — les refus de la base (`garder_ecritures_validees`). C'est le seul critère
// des contrôles du brouillon : une part figée ne se compare plus à ce qu'elle devrait être, puisque rien ne la
// réécrira (lib/ecritures.ts, `analyserEcritures`).
export function estFigee(date: string, frontiere: string | null): boolean {
  return frontiere !== null && date <= frontiere
}

// Une date civile (AAAA-MM-JJ) figée par la validation : la phrase de la base, sinon rien.
export function dateFigee(date: string, anneesValidees: readonly number[]): string | null {
  return exerciceQuiFige(anneeDe(date), anneesValidees)
}

// ── Ce que la base refusera de modifier ───────────────────────────────────────────────────────────────

// LES PIÈCES FIGÉES, et l'exercice de leur première écriture validée — le critère de `garder_piece_validee` :
// une pièce qui porte une écriture validée, ou qui justifie un bien dont une écriture l'est (sa dotation, son
// acquisition). Ses notes, son sous-dossier et la confiance de sa lecture restent libres, le reste non.
export function piecesFigees(
  ecritures: readonly Pick<EcritureBrouillon, 'statut' | 'date' | 'piece_id' | 'immobilisation_id'>[],
  immobilisations: readonly Pick<Immobilisation, 'id' | 'piece_id'>[],
): Map<string, number> {
  const pieceDuBien = new Map(immobilisations.map((i) => [i.id, i.piece_id]))
  const figees = new Map<string, number>()
  const retenir = (pieceId: string | null | undefined, annee: number) => {
    if (!pieceId) return
    const actuelle = figees.get(pieceId)
    if (actuelle === undefined || annee < actuelle) figees.set(pieceId, annee)
  }
  for (const e of ecritures) {
    if (e.statut !== 'validee') continue
    retenir(e.piece_id, anneeDe(e.date))
    if (e.immobilisation_id) retenir(pieceDuBien.get(e.immobilisation_id), anneeDe(e.date))
  }
  return figees
}

// LES BIENS FIGÉS, et l'exercice de leur première écriture validée — le critère de `garder_bien_valide` : une
// écriture validée qui désigne le bien (une dotation) ou sa pièce (l'acquisition). Un tel bien ne se modifie ni
// ne se retire plus du registre.
export function biensFiges(
  ecritures: readonly Pick<EcritureBrouillon, 'statut' | 'date' | 'piece_id' | 'immobilisation_id'>[],
  immobilisations: readonly Pick<Immobilisation, 'id' | 'piece_id'>[],
): Map<string, number> {
  const anneeParPiece = new Map<string, number>()
  const anneeParBien = new Map<string, number>()
  const plusAncienne = (carte: Map<string, number>, cle: string, annee: number) => {
    const actuelle = carte.get(cle)
    if (actuelle === undefined || annee < actuelle) carte.set(cle, annee)
  }
  for (const e of ecritures) {
    if (e.statut !== 'validee') continue
    if (e.piece_id) plusAncienne(anneeParPiece, e.piece_id, anneeDe(e.date))
    if (e.immobilisation_id) plusAncienne(anneeParBien, e.immobilisation_id, anneeDe(e.date))
  }
  const figes = new Map<string, number>()
  for (const i of immobilisations) {
    const annees = [anneeParBien.get(i.id), i.piece_id ? anneeParPiece.get(i.piece_id) : undefined]
      .filter((a): a is number => a !== undefined)
    if (annees.length > 0) figes.set(i.id, Math.min(...annees))
  }
  return figes
}

// ── La numérotation, contrôlée comme la base la contrôlera ────────────────────────────────────────────

// Ce que `valider_exercice` refusera d'une numérotation, NOMMÉ. La base dit « Une écriture n'est pas équilibrée
// au centime » sans dire laquelle ; l'écran doit pouvoir nommer la pièce. `numeroterFec` produit par construction
// une numérotation qui passe les autres contrôles — ils sont refaits ici quand même, parce qu'une numérotation
// qui les manquerait ferait échouer la validation au clic, sur un message que personne ne saurait relier à rien.
export type DefautDeNumerotation =
  | { type: 'incomplete'; journal: JournalCode; numero: number }
  | { type: 'numeros'; journal: JournalCode }
  | { type: 'ordre'; journal: JournalCode; numero: number }
  | { type: 'desequilibre'; journal: JournalCode; numero: number; pieceRef: string; ecartCentimes: number }
  | { type: 'pieces'; journal: JournalCode; numero: number }
  // Une écriture dont les lignes n'ont pas toutes la même date (lib/fec.ts, « une écriture ne porte qu'une date »).
  | { type: 'dates'; journal: JournalCode; numero: number }
  | { type: 'compte'; compte: string }
  | { type: 'auxiliaire'; compAuxNum: string }
  // UNE LIGNE NUMÉROTÉE DEUX FOIS (lot FEC22c2) : la charge ou la TVA d'une pièce payée le même jour par deux modes, générée
  // d'une seule ligne avant que la génération ne la répartisse entre ses règlements (lib/ecritureParReglement.ts) — le
  // fichier la scinde entre deux écritures sous un seul identifiant (`scinderParMode`, lib/fec.ts). La base ne fige qu'un
  // jeu de valeurs par ligne, et la refuse d'un message général (« La numérotation proposée ne couvre pas exactement les N
  // écritures de l'exercice A. ») : ici, la pièce est nommée, et « Régénérer » la répare. Une fois par ligne, à sa
  // première écriture.
  | { type: 'ligne_numerotee_deux_fois'; journal: JournalCode; numero: number; pieceRef: string; ligneId: string }
  // UNE ÉCRITURE D'INVENTAIRE HORS DE SA FORME (ligne 35, INV3 ; `valider_exercice`, le premier refus de l'inventaire) : une
  // ligne qui cite une régularisation se numérote au journal des opérations diverses, sous la pièce « Inventaire AAAA » du 31
  // décembre de l'exercice de sa régularisation, dans l'écriture de sa régularisation à sa date, qu'elle ne partage avec aucune
  // autre ligne. `numeroterFec` la numérote ainsi par construction (la sorte `inventaire`) ; la base le vérifie, ceci le redit.
  | { type: 'inventaire'; journal: JournalCode; numero: number }

export function defautsDeNumerotation(n: NumerotationFec): DefautDeNumerotation[] {
  const defauts: DefautDeNumerotation[] = []
  const vide = (v: string | null) => (v ?? '').trim() === ''
  interface Groupe {
    journal: JournalCode; numero: number; premiere: string; centimes: number; refs: Set<string>; dates: Set<string>
    datesEcriture: Set<string>
  }
  const groupes = new Map<string, Groupe>()
  for (const l of n.lignes) {
    if (vide(l.pieceRef) || vide(l.pieceDate) || vide(l.compteLib) || (l.compAuxNum === null) !== (l.compAuxLib === null)
      || (l.compAuxNum !== null && (vide(l.compAuxNum) || vide(l.compAuxLib)))) {
      defauts.push({ type: 'incomplete', journal: l.journal, numero: l.numero })
    }
    const cle = `${l.journal}|${l.numero}`
    const g = groupes.get(cle) ?? {
      journal: l.journal, numero: l.numero, premiere: l.ecriture.date, centimes: 0, refs: new Set(), dates: new Set(),
      datesEcriture: new Set(),
    }
    if (l.ecriture.date < g.premiere) g.premiere = l.ecriture.date
    // EN CENTIMES ENTIERS, comme la base compare des numeric : une somme de flottants laisserait un écart de
    // 1e-13 que la base ne voit pas, ou en masquerait un.
    g.centimes += (l.ecriture.sens === 'debit' ? 1 : -1) * Math.round(l.ecriture.montant * 100)
    g.refs.add(l.pieceRef)
    g.dates.add(l.pieceDate)
    g.datesEcriture.add(l.ecriture.date)
    groupes.set(cle, g)
  }
  const parJournal = new Map<JournalCode, Groupe[]>()
  // Ajoutée en place (CHARGE-Q2, 30/11/2026) : recopier la liste à chaque groupe coûtait le carré des écritures d'un journal.
  for (const g of groupes.values()) {
    const liste = parJournal.get(g.journal)
    if (liste) liste.push(g)
    else parJournal.set(g.journal, [g])
  }
  for (const [journal, liste] of parJournal) {
    const tries = [...liste].sort((a, b) => a.numero - b.numero)
    if (tries.some((g, i) => g.numero !== i + 1)) defauts.push({ type: 'numeros', journal })
    for (let i = 1; i < tries.length; i++) {
      if (tries[i - 1].premiere > tries[i].premiere) defauts.push({ type: 'ordre', journal, numero: tries[i].numero })
    }
  }
  for (const g of groupes.values()) {
    if (g.centimes !== 0) {
      defauts.push({ type: 'desequilibre', journal: g.journal, numero: g.numero, pieceRef: [...g.refs][0], ecartCentimes: g.centimes })
    }
    if (g.refs.size !== 1 || g.dates.size !== 1) defauts.push({ type: 'pieces', journal: g.journal, numero: g.numero })
    if (g.datesEcriture.size !== 1) defauts.push({ type: 'dates', journal: g.journal, numero: g.numero })
  }
  const libellesParCompte = new Map<string, Set<string>>()
  const noter = (compte: string, libelle: string) =>
    libellesParCompte.set(compte, (libellesParCompte.get(compte) ?? new Set()).add(libelle))
  for (const l of n.lignes) noter(l.ecriture.compte, l.compteLib)
  for (const a of n.aNouveaux) noter(a.aNouveau.compte, a.compteLib)
  for (const [compte, libelles] of libellesParCompte) if (libelles.size > 1) defauts.push({ type: 'compte', compte })
  const libellesParAuxiliaire = new Map<string, Set<string>>()
  for (const l of n.lignes) {
    if (l.compAuxNum === null) continue
    libellesParAuxiliaire.set(l.compAuxNum, (libellesParAuxiliaire.get(l.compAuxNum) ?? new Set()).add(l.compAuxLib ?? ''))
  }
  for (const [compAuxNum, libelles] of libellesParAuxiliaire) if (libelles.size > 1) defauts.push({ type: 'auxiliaire', compAuxNum })
  // L'inventaire : chaque écriture qui porte une ligne d'inventaire, une fois, si une de ses lignes est hors de sa forme, si
  // elle mêle deux régularisations, deux dates ou une autre ligne, ou si une régularisation à une date se partage entre deux
  // écritures (lib/inventaireDeLaValidation.ts, `exerciceDeLaLigneDInventaire` : l'exercice lu sur la date, comme la base le tient).
  const sourcesParEcriture = new Map<string, { journal: JournalCode; numero: number; sources: Set<string>; autres: boolean; horsForme: boolean }>()
  const ecrituresParSource = new Map<string, Set<string>>()
  for (const l of n.lignes) {
    const cle = `${l.journal}|${l.numero}`
    const operation = l.ecriture.operation_inventaire_id ?? null
    const s = sourcesParEcriture.get(cle) ?? { journal: l.journal, numero: l.numero, sources: new Set(), autres: false, horsForme: false }
    if (operation === null) s.autres = true
    else {
      const exercice = exerciceDeLaLigneDInventaire(l.ecriture.date)
      const source = `${operation}|${l.ecriture.date}`
      s.sources.add(source)
      if (l.journal !== 'OD' || l.pieceRef !== referenceDeLInventaire(exercice) || l.pieceDate !== `${exercice}-12-31`) s.horsForme = true
      ecrituresParSource.set(source, (ecrituresParSource.get(source) ?? new Set()).add(cle))
    }
    sourcesParEcriture.set(cle, s)
  }
  const partagees = new Set([...ecrituresParSource.values()].filter((e) => e.size > 1).flatMap((e) => [...e]))
  for (const [cle, s] of sourcesParEcriture) {
    if (s.sources.size === 0) continue
    if (s.horsForme || s.sources.size !== 1 || s.autres || partagees.has(cle)) defauts.push({ type: 'inventaire', journal: s.journal, numero: s.numero })
  }
  const vues = new Set<string>()
  const signalees = new Set<string>()
  for (const l of n.lignes) {
    const id = l.ecriture.id
    if (vues.has(id) && !signalees.has(id)) {
      signalees.add(id)
      const premiere = n.lignes.find((x) => x.ecriture.id === id)!
      defauts.push({ type: 'ligne_numerotee_deux_fois', journal: premiere.journal, numero: premiere.numero, pieceRef: premiere.pieceRef, ligneId: id })
    }
    vues.add(id)
  }
  return defauts
}

// ── La demande envoyée à `valider_exercice` ───────────────────────────────────────────────────────────

// Une ligne de la numérotation, sous la forme que `valider_exercice` lit (`jsonb_to_recordset`) : celle d'hier, et — la
// numérotation calculant les quatre champs d'un BNC en trésorerie (lot FEC22c2) — leurs cinq clés, que la migration
// `champs_bnc_du_fec` (FEC22b) lit et fige (`COLONNES_CHAMPS_BNC`, lib/champsBncFiges.ts). Sans eux, les clés sont ABSENTES,
// non nulles : la demande d'hier, au caractère près, que la base valide comme hier.
export type LigneDemandee = LigneDemandeeDHier | (LigneDemandeeDHier & ChampsBncDUneLigne)

export interface LigneDemandeeDHier {
  id: string
  journal: JournalCode
  numero: number
  piece_ref: string
  piece_date: string
  compte_lib: string
  comp_aux_num: string | null
  comp_aux_lib: string | null
}

export interface ANouveauDemande {
  id: string
  compte_lib: string
  ecriture_lib: string
}

export interface DemandeDeValidation {
  p_lignes: LigneDemandee[]
  p_a_nouveaux: ANouveauDemande[]
  // La 2035 telle qu'elle est validée (trésorerie), rien en engagement — la base exige l'un ou l'autre selon
  // le modèle du dossier. Toujours une version d'aujourd'hui — la 2, ou la 3 quand la 2035 a lu la caisse : la 1 ne
  // s'écrit plus, elle se relit.
  p_declaration: Instantane2035Ecrit | null
}

// TIRÉE DE LA NUMÉROTATION MÊME DU FEC : ce que la base fige est exactement ce que le fichier imprime, et le FEC
// relu depuis l'exercice validé est celui qu'on aurait exporté la veille. Les quatre champs d'un BNC en trésorerie y entrent
// quand la numérotation les calcule (le drapeau `CHAMPS_BNC_EXPORTES` levé, lot FEC22c2) : chaque ligne, les cinq clés de
// la sienne (`champsDeLaLigneDemandee` : le vide du fichier devient nul, le poste celui que NatOp porte après la nature) ;
// une ligne qui ne les porte pas dans une numérotation qui les calcule ne peut pas exister, et se lève.
export function demandeDeValidation(n: NumerotationFec, declaration: Instantane2035Ecrit | null): DemandeDeValidation {
  return {
    p_lignes: n.lignes.map((l): LigneDemandee => {
      const ligne: LigneDemandeeDHier = {
        id: l.ecriture.id, journal: l.journal, numero: l.numero, piece_ref: l.pieceRef, piece_date: l.pieceDate,
        compte_lib: l.compteLib, comp_aux_num: l.compAuxNum, comp_aux_lib: l.compAuxLib,
      }
      if (n.champsBnc === 'non_calcules') return ligne
      const c = l.champsBnc
      if (c === null) throw new Error(`La ligne ${l.ecriture.id} n'a pas les quatre champs que sa numérotation calcule.`)
      return { ...ligne, ...champsDeLaLigneDemandee({ ...c, natOp: new Map([[l.ecriture.id, c.natOp]]) }, l.ecriture.id) }
    }),
    p_a_nouveaux: n.aNouveaux.map((a) => ({ id: a.aNouveau.id, compte_lib: a.compteLib, ecriture_lib: a.ecritureLib })),
    p_declaration: declaration,
  }
}

// ── L'instantané de la 2035 ───────────────────────────────────────────────────────────────────────────

// LA 2035 TELLE QU'ELLE A ÉTÉ VALIDÉE, gardée avec l'exercice (`exercices_valides.declaration`). La 2035 se
// calcule depuis les sources ; validée, elle ne doit plus suivre une évolution du calcul ni une catégorie
// renommée. L'instantané porte donc ce qui a été déclaré — les montants au centime case par case, ceux que le
// formulaire imprime à l'euro, les postes et l'identité du déclarant — et l'écran d'un exercice validé le relit
// au lieu de recalculer.
//
// DEUX VERSIONS (étape VF7d, ligne 28.65). La 1, écrite jusqu'à VF7d, porte pour chaque poste ses pièces et ses mouvements ;
// la 2, écrite depuis, y ajoute ses encaissements de factures (`nbEncaissements`). Une 2035 validée en version 1 se relit
// TELLE QUELLE — rien ne la réécrit ni ne la complète : le nombre qu'elle ne porte pas se dit « — », jamais un zéro deviné
// (`postesDeLInstantane`). La base n'en lit que les montants (`centimes_de_la_2035_validee`, `lireLa2035Validee`), ni la
// version ni les nombres : `exercices_valides.declaration` est un `jsonb`, et rien n'y change.
//
// LA VERSION 3 (étape C3a, ligne 26.6) y ajoute les opérations de caisse de chaque poste (`nbOperationsDeCaisse`). Elle ne
// s'écrit que d'une 2035 qui a LU la caisse — ses lignes portent ce compte (lib/declaration2035.ts) ; une 2035 d'une caisse
// absente (le drapeau baissé) écrit la version 2 d'hier, au caractère près. La 2 se relit telle quelle, comme la 1 : les
// opérations de caisse qu'elle ne porte pas se disent « — ».
interface PosteDeLInstantaneV1 { poste: string; nature: 'recette' | 'depense'; montant: number; nbPieces: number; nbMouvements: number }
export interface PosteDeLInstantane extends PosteDeLInstantaneV1 { nbEncaissements: number }
export interface PosteDeLInstantaneV3 extends PosteDeLInstantane { nbOperationsDeCaisse: number }
interface Instantane2035Commun {
  annee: number
  // Au centime, toutes les cases du formulaire, calculées comprises (`valeursDesCases`).
  cases: Record<string, number>
  // À l'euro, telles que le formulaire les porte (`arrondirPourFormulaire`) : celles du PDF.
  formulaire: Record<string, number>
  totalRecettes: number
  totalDepenses: number
  resultat: number
  entete: EnteteDeclaration
}
export interface Instantane2035V1 extends Instantane2035Commun { version: 1; postes: PosteDeLInstantaneV1[] }
export interface Instantane2035V2 extends Instantane2035Commun { version: 2; postes: PosteDeLInstantane[] }
export interface Instantane2035V3 extends Instantane2035Commun { version: 3; postes: PosteDeLInstantaneV3[] }
export type Instantane2035 = Instantane2035V1 | Instantane2035V2 | Instantane2035V3
/** Ce que l'application écrit aujourd'hui : la 2, ou la 3 d'une 2035 qui a lu la caisse. */
export type Instantane2035Ecrit = Instantane2035V2 | Instantane2035V3

export function instantane2035(
  declaration: Declaration2035,
  // `valeursDesCases(declaration).valeurs` et `arrondirPourFormulaire(valeurs, annee)` : passés plutôt que
  // recalculés ici, pour que l'instantané soit ce que l'écran montre et ce que le PDF imprime.
  valeurs: ReadonlyMap<string, number>,
  formulaire: ReadonlyMap<string, number>,
  entete: EnteteDeclaration,
): Instantane2035Ecrit {
  const commun = {
    annee: declaration.annee,
    cases: Object.fromEntries([...valeurs].sort(([a], [b]) => a.localeCompare(b))),
    formulaire: Object.fromEntries([...formulaire].sort(([a], [b]) => a.localeCompare(b))),
    totalRecettes: declaration.totalRecettes,
    totalDepenses: declaration.totalDepenses,
    resultat: declaration.resultat,
  }
  const lignes = [...declaration.recettes, ...declaration.depenses]
  const entete2035 = { nom: entete.nom, activite: entete.activite, siret: entete.siret }
  const poste = (l: (typeof lignes)[number]): PosteDeLInstantane => ({
    poste: l.poste, nature: l.nature, montant: l.montant, nbPieces: l.nbPieces, nbMouvements: l.nbMouvements,
    nbEncaissements: l.nbEncaissements,
  })
  // La 3 quand la 2035 a compté la caisse : toutes ses lignes portent alors leurs opérations de caisse (une 2035 sans aucune
  // ligne ne dit pas si elle a lu la caisse, et s'écrit en version 2 — elle n'a rien à en compter).
  if (lignes.length > 0 && lignes.every((l) => l.nbOperationsDeCaisse !== undefined)) {
    return {
      version: 3, ...commun,
      postes: lignes.map((l) => ({ ...poste(l), nbOperationsDeCaisse: l.nbOperationsDeCaisse ?? 0 })),
      entete: entete2035,
    }
  }
  return { version: 2, ...commun, postes: lignes.map(poste), entete: entete2035 }
}

// Relit un instantané gardé en base, et le REFUSE plutôt que de deviner : un instantané illisible ne doit pas
// s'afficher comme une 2035 vide, et l'écran le dit. La base ne garantit que « un objet ». La version 1 se juge comme
// avant VF7d, et se rend telle quelle ; la 2 exige en plus, à chaque poste, ses trois nombres, des comptes.
export function lireInstantane2035(valeur: unknown): Instantane2035 | null {
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return null
  const v = valeur as Record<string, unknown>
  const nombres = (o: unknown): o is Record<string, number> =>
    !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every((x) => typeof x === 'number' && Number.isFinite(x))
  const texteOuNul = (x: unknown) => x === null || typeof x === 'string'
  const entete = v.entete as Record<string, unknown> | null | undefined
  if ((v.version !== 1 && v.version !== 2 && v.version !== 3) || typeof v.annee !== 'number' || !nombres(v.cases) || !nombres(v.formulaire)) return null
  if (![v.totalRecettes, v.totalDepenses, v.resultat].every((x) => typeof x === 'number' && Number.isFinite(x))) return null
  if (!Array.isArray(v.postes) || !v.postes.every((p) => !!p && typeof p === 'object'
    && typeof (p as Record<string, unknown>).poste === 'string'
    && ((p as Record<string, unknown>).nature === 'recette' || (p as Record<string, unknown>).nature === 'depense')
    && typeof (p as Record<string, unknown>).montant === 'number')) return null
  if (v.version === 2 && !v.postes.every((p) => ['nbPieces', 'nbMouvements', 'nbEncaissements']
    .every((cle) => estUnCompte((p as Record<string, unknown>)[cle])))) return null
  // La 3 exige en plus, à chaque poste, ses opérations de caisse (étape C3a).
  if (v.version === 3 && !v.postes.every((p) => ['nbPieces', 'nbMouvements', 'nbEncaissements', 'nbOperationsDeCaisse']
    .every((cle) => estUnCompte((p as Record<string, unknown>)[cle])))) return null
  if (!entete || typeof entete !== 'object' || !texteOuNul(entete.nom) || !texteOuNul(entete.activite) || !texteOuNul(entete.siret)) {
    return null
  }
  return valeur as Instantane2035
}

function estUnCompte(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0
}

// LES POSTES D'UNE 2035 VALIDÉE, avec ce que chacun compte, pour son récapitulatif (Clôture). Un nombre que l'instantané ne
// porte pas est nul, et l'écran le dit « — » : les encaissements d'une version 1, toujours — même si un poste en portait un,
// ce n'est pas sa forme —, et ses pièces ou ses mouvements quand ils ne se lisent pas comme des comptes (la version 1 ne les
// vérifiait pas). Jamais un zéro deviné : un exercice validé en version 1 pouvait compter des encaissements.
export interface PosteRelu {
  poste: string
  nature: 'recette' | 'depense'
  montant: number
  nbPieces: number | null
  nbMouvements: number | null
  nbEncaissements: number | null
  // Les opérations de caisse (étape C3a) : PRÉSENTES pour une version 3 seulement — nulles quand elles ne se lisent pas comme
  // un compte —, absentes d'une 1 ou d'une 2, qui ne les portent pas : leur récapitulatif reste celui d'hier, sans colonne.
  nbOperationsDeCaisse?: number | null
}
export function postesDeLInstantane(instantane: Instantane2035): PosteRelu[] {
  return instantane.postes.map((p) => {
    const lu = p as unknown as Record<string, unknown>
    const compte = (cle: string) => (estUnCompte(lu[cle]) ? lu[cle] : null)
    return {
      poste: p.poste, nature: p.nature, montant: p.montant, nbPieces: compte('nbPieces'), nbMouvements: compte('nbMouvements'),
      nbEncaissements: instantane.version >= 2 ? compte('nbEncaissements') : null,
      ...(instantane.version === 3 ? { nbOperationsDeCaisse: compte('nbOperationsDeCaisse') } : {}),
    }
  })
}

// Une Map de cases, pour les fonctions du formulaire (`remplir2035`, `FormulaireAnnuel`).
export function casesDeLInstantane(cases: Readonly<Record<string, number>>): Map<string, number> {
  return new Map(Object.entries(cases))
}

// LES CASES OÙ LA 2035 RECALCULÉE AUJOURD'HUI NE RETROUVE PLUS LA 2035 VALIDÉE, au centime. Les sources de
// l'exercice sont figées par la base, mais pas tout ce dont le calcul dépend : le poste d'une catégorie reste
// libre, et le calcul de l'application peut évoluer. C'est la 2035 validée qui fait foi ; l'écran dit l'écart
// au lieu de le taire, dans l'ordre des codes. Une case absente d'un côté vaut zéro.
export function casesQuiDifferent(instantane: Instantane2035, valeurs: ReadonlyMap<string, number>): string[] {
  const codes = new Set([...Object.keys(instantane.cases), ...valeurs.keys()])
  const centimes = (n: number | undefined) => Math.round((n ?? 0) * 100)
  return [...codes].filter((code) => centimes(instantane.cases[code]) !== centimes(valeurs.get(code))).sort()
}
