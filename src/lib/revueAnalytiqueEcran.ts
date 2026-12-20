import { calculerDeclaration2035, type Declaration2035, type EcrituresDesVentesDeLa2035 } from './declaration2035'
import { lireLesCentimes, MONTANT_POSITIF } from './saisieDecimale'
import { cotisationsComptees } from './cotisationRapprochee'
import type { ModeleComptable } from './engagement'
import { libelleCompteTenu, libelleDuPlanComptable } from './comptes'
import { formatMoney } from './format'
import { partsDuReleve } from './partsDuReleve'
import { paiementsDesPieces, type PartEncaissee, type PartPayeeParLaCaisse } from './rattachement'
import type { RecettesDeCaisse } from './recettesDeCaisse'
import {
  LIBELLE_DE_L_ETAT_DE_LA_LIGNE, LIBELLE_DU_TOTAL, type CauseARevoir, type CleDeLigne, type DonneesDeLaRevueAnalytique,
  type EtatDeLaLigne, type ExercicePourLaRevue, type ReperesAnnuels, type TotalDeLa2035,
} from './revueAnalytique'
import type {
  ANouveau, Categorie, CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation, LigneBancaire, Piece, ReglementGroupe,
  RevisionExplication, RevisionSeuil, SoldeReporte, VehiculeDossier, VentilationBancaire,
} from './types'
import type { VentesFacturees } from './ventesFacturees'
import type { EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import { partsPersonnellesPourLesMoteurs } from './partsPersonnellesDesMoteurs'
import type { VehiculesAuReel } from './vehiculesAuReelDeLa2035'
import type { PartsProfessionnellesDesBiens } from './partProfessionnelleDesBiens'

// CE QUE L'ÉCRAN DE LA REVUE ANALYTIQUE (ligne 41, étape R5, phase C) DONNE AU MODULE ET CE QU'IL EN MONTRE. Le calcul, les
// états et les refus sont ceux de `lib/revueAnalytique.ts` : rien ici ne les réécrit. Ce fichier est PUR (il ne lit rien
// en base) et ne fait que deux choses — assembler `DonneesDeLaRevueAnalytique` depuis ce que l'onglet Révision a lu, et
// dire en mots ce que le module rend.

// ── Ce que l'onglet a lu ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Les lectures de la Vue d'ensemble dont la 2035 et le relevé se tirent : tout le dossier, tous exercices. Déclarées ici
 * plutôt que prises à `DonneesDeLaChecklist` : ce module est PUR, et ce fichier-là importe une lecture de la base.
 */
export interface LecturesDuDossierPourLaRevue {
  piecesValidees: Piece[]
  categories: Categorie[]
  immobilisations: Immobilisation[]
  cotisations: CotisationDeclaree[]
  vehicules: VehiculeDossier[]
  lignes: LigneBancaire[]
  ventilations: VentilationBancaire[]
  reglements: ReglementGroupe[]
  declarationsTva: DeclarationTva[]
  ecritures: EcritureBrouillon[]
  // Les sorties du registre (SORTIE6), telles que la 2035 de Clôture les reçoit (`sortiesPourLesMoteurs`) : NULLES illisibles — la
  // 2035 ne se calcule pas (la révision s'est déjà arrêtée sur `lectureIncomplete`).
  sorties: SortiesDuRegistre | null
}

export interface SourcesDeLaRevueAnalytique {
  dossier: LecturesDuDossierPourLaRevue
  reprise: readonly ANouveau[]
  reportes: readonly SoldeReporte[]
  exercicesValides: readonly ExercicePourLaRevue[]
  reperes: ReperesAnnuels
  seuils: readonly RevisionSeuil[]
  explications: readonly RevisionExplication[]
  // Les ventes facturées du dossier (lib/ventesFacturees.ts), que la 2035 compte par leurs encaissements ; NULLES quand
  // leur lecture n'est pas revenue entière — la 2035 ne se calcule alors pas, une 2035 sans ses ventes facturées étant
  // plausible et fausse. L'onglet le dit parmi les lectures de la revue (RevisionTab), qui n'affirme alors rien. Nulle et
  // non absente : l'appelant dit qu'il ne les a pas, il ne les oublie pas.
  ventesFacturees: VentesFacturees | null
  // Ce que les virements mixtes paient de leurs exemplaires (étape VF5h), lu avec les ventes facturées
  // (lib/ventesFactureesLecture.ts, `encaissees`) ; vide tant que celles-ci ne sont pas lues — la 2035 ne se calcule pas.
  encaissees: readonly PartEncaissee[]
  // Ce que la 2035 reçoit des écritures des ventes facturées — les frais d'un mouvement d'encaissements (VF4C3-Q1,
  // `ecrituresDesVentesPourLa2035`) ; NUL tant que, pour un dossier basculé, leurs sources ne sont pas revenues entières :
  // la 2035 ne se calcule pas, comme sans ses ventes facturées, et l'onglet le dit parmi les lectures de la revue.
  ecrituresDesVentes: EcrituresDesVentesDeLa2035 | null
  // Les recettes de caisse du dossier (étape C3a ; lib/recettesDeCaisse.ts), que la 2035 compte à leur date ; NULLES tant
  // que la caisse n'est pas revenue entière pour ce dossier — la 2035 ne se calcule pas, et l'onglet le dit parmi les
  // lectures de la revue. Absente (le drapeau baissé), elle ne change rien.
  recettesDeCaisse: RecettesDeCaisse | null
  // Les paiements de pièces par la caisse (étape C9a ; lib/paiementParLaCaisse.ts, `paiementsParLaCaisseDuDossier`), qui
  // datent ces pièces dans la 2035 comme Clôture ; NULS tant que la caisse n'est pas revenue entière — la 2035 ne se calcule
  // pas. Aucun tant que la migration n'est pas en base.
  paiementsParLaCaisse: readonly PartPayeeParLaCaisse[] | null
  // Les écritures libres de l'expert-comptable (EL4, EL5), que la 2035 compte : NULLES tant que leur lecture n'est pas revenue
  // entière — la 2035 ne se calcule pas, et l'onglet le dit parmi les lectures de la revue. Obligatoires depuis EL8
  // (22/11/2026), comme dans le moteur : une absence se DIT (`ECRITURES_LIBRES_ABSENTES`).
  ecrituresLibres: EcrituresLibresDesExports | null
  // Les véhicules aux frais réels (conception 65 ; lib/vehiculesAuReelDesMoteurs.ts, `vehiculesAuReelDeLa2035`), que la 2035 réintègre en
  // CC : NULS tant que leur lecture n'est pas entière — la 2035 ne se calcule pas, et l'onglet le dit parmi les lectures de la revue.
  // Absents le drapeau baissé : la 2035 d'hier.
  vehiculesAuReel: VehiculesAuReel | null
  // Les parts professionnelles des biens (conception 71, MIXTE3 ; `partsDesBiensDeLaRevue`), que la 2035 réintègre en CC : NULLES tant
  // que leur lecture n'est pas entière — la 2035 ne se calcule pas, et l'onglet le dit parmi les lectures de la revue. Absentes le
  // drapeau baissé : la 2035 d'hier.
  partsDesBiens: PartsProfessionnellesDesBiens | null
}

/**
 * La 2035 de l'exercice TELLE QUE CLÔTURE LA CALCULE (`ClotureTab` : le relevé rapproché seul, les paiements des pièces,
 * les parts du relevé, les échéances de cotisation à leur paiement) — jamais une autre : la revue compare ce que le cabinet
 * voit déjà ailleurs. Nulle pour un dossier tenu en engagement : une 2035 déclare des bénéfices non commerciaux, tenus en
 * trésorerie, et la revue n'en invente pas.
 */
export function declarationPourLaRevue(
  annee: number,
  modele: ModeleComptable,
  assujettiTva: boolean,
  d: LecturesDuDossierPourLaRevue,
  // Obligatoires, comme pour le moteur : la revue compare la 2035 que Clôture montre, ventes facturées comprises, et les
  // exemplaires que les virements mixtes datent (étape VF5h).
  ventesFacturees: VentesFacturees,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  encaissees: readonly PartEncaissee[],
  recettesDeCaisse: RecettesDeCaisse,
  // Les paiements par la caisse (étape C9a), comme Clôture les passe.
  paiementsParLaCaisse: readonly PartPayeeParLaCaisse[],
  // Les écritures libres (EL4) : obligatoires, comme dans le moteur.
  ecrituresLibres: EcrituresLibresDesExports,
  // Les véhicules aux frais réels (conception 65) : obligatoires, comme dans le moteur, et ceux que Clôture passe.
  vehiculesAuReel: VehiculesAuReel,
  // Les parts professionnelles des biens (conception 71) : obligatoires, comme dans le moteur, et celles que Clôture passe.
  partsDesBiens: PartsProfessionnellesDesBiens,
): Declaration2035 | null {
  if (modele.mode === 'engagement' || d.sorties === null) return null
  // La part personnelle des pièces (conception 64), lue sur les pièces mêmes que Clôture passe : sans la colonne (le drapeau
  // levé, une lecture d'avant la migration), la revue n'a pas de 2035 — elle déduirait une dépense personnelle — et l'onglet le
  // dit parmi les lectures de la revue ; le drapeau baissé, les parts absentes : la 2035 d'hier.
  const partsPersonnelles = partsPersonnellesPourLesMoteurs(d.piecesValidees)
  if (partsPersonnelles === null) return null
  const rapprochees = d.lignes.filter((l) => l.statut === 'rapprochee')
  const paiements = paiementsDesPieces(rapprochees, d.reglements, encaissees, paiementsParLaCaisse)
  const parts = partsDuReleve(rapprochees, d.categories, d.ventilations, assujettiTva)
  const comptees = cotisationsComptees(d.cotisations, rapprochees, modele.mode)
  return calculerDeclaration2035(
    annee, d.piecesValidees, d.categories, d.immobilisations, comptees, d.vehicules, assujettiTva, paiements, parts, d.declarationsTva,
    modele.plan, ventesFacturees, ecrituresDesVentes, recettesDeCaisse, ecrituresLibres, partsPersonnelles, d.sorties, vehiculesAuReel,
    partsDesBiens,
  )
}

/** Ce que le module demande, assemblé depuis ce que l'onglet a lu EN ENTIER. */
export function donneesDeLaRevueAnalytique(
  annee: number,
  anneeCourante: number,
  modele: ModeleComptable,
  assujettiTva: boolean,
  s: SourcesDeLaRevueAnalytique,
): DonneesDeLaRevueAnalytique {
  const rapprochees = s.dossier.lignes.filter((l) => l.statut === 'rapprochee')
  return {
    annee,
    anneeCourante,
    ecritures: s.dossier.ecritures,
    reprise: s.reprise,
    reportes: s.reportes,
    declaration: s.ventesFacturees === null || s.ecrituresDesVentes === null || s.recettesDeCaisse === null
      || s.paiementsParLaCaisse === null || s.ecrituresLibres === null || s.vehiculesAuReel === null || s.partsDesBiens === null ? null
      : declarationPourLaRevue(annee, modele, assujettiTva, s.dossier, s.ventesFacturees, s.ecrituresDesVentes, s.encaissees,
        s.recettesDeCaisse, s.paiementsParLaCaisse, s.ecrituresLibres, s.vehiculesAuReel, s.partsDesBiens),
    exercicesValides: s.exercicesValides,
    reperes: s.reperes,
    partsDuReleve: partsDuReleve(rapprochees, s.dossier.categories, s.dossier.ventilations, assujettiTva),
    seuils: s.seuils,
    explications: s.explications,
    plan: modele.plan,
  }
}

// ── Ce qu'on tape ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Un montant tapé en euros, en CENTIMES : « 1 200,50 », « 1200.5 », « 600 », « 1 200,50 € », par la règle commune des nombres
 * saisis (lib/saisieDecimale.ts, `REGLES_DU_SEUIL`). NaN pour tout ce qui n'est pas un montant AU CENTIME — un champ vide, une
 * lettre, un signe, trois décimales, des espaces hors des milliers : le module refuse alors sous les mots de la base (« un
 * montant positif, au centime »), au lieu qu'un arrondi silencieux change ce que le cabinet a tapé.
 */
export function centimesDeLaSaisie(texte: string): number {
  const lu = lireLesCentimes(texte, REGLES_DU_SEUIL)
  return lu.etat === 'lu' ? lu.centimes : Number.NaN
}

/** La règle du champ du seuil de signification : positif, au centime. */
export const REGLES_DU_SEUIL = MONTANT_POSITIF

// ── Ce qu'on dit ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Qui a écrit : « par toi », ou l'identifiant court d'un autre compte — aucune table ne donne son nom au navigateur. */
export function parQui(auteur: string, utilisateur: string | null): string {
  return utilisateur !== null && auteur.toLowerCase() === utilisateur.toLowerCase()
    ? 'par vous'
    : `par un autre compte du cabinet (${auteur.slice(0, 8)})`
}

/** Un montant signé, pour une variation : le plus et le moins se lisent, comme le moins de `formatMoney`. */
function montantSigne(centimes: number): string {
  const euros = formatMoney(Math.abs(centimes) / 100)
  return centimes > 0 ? `+${euros}` : centimes < 0 ? `-${euros}` : euros
}

/** « +12,5 % », « -3 % », « 0 % » : des dixièmes de point, l'entier sans virgule inutile ; le signe moins est celui de `formatMoney`. */
export function pourcentageEnMots(dixiemes: number): string {
  const absolu = Math.abs(dixiemes)
  const entier = Math.floor(absolu / 10)
  const reste = absolu % 10
  const nombre = reste === 0 ? String(entier) : `${entier},${reste}`
  return `${dixiemes > 0 ? '+' : dixiemes < 0 ? '-' : ''}${nombre} %`
}

/**
 * La variation d'une ligne en mots : en euros, et en pourcentage du précédent. Rien (un tiret) sans comparaison ; sur un
 * précédent nul le pourcentage n'existe pas, et la ligne le dit plutôt que d'inventer l'infini. Aucun mot ne qualifie la
 * variation : ni « normale », ni « anormale ».
 */
export function variationEnMots(
  l: { variationCentimes: number | null; variationDixiemesDePourcent: number | null },
): { euros: string; pourcentage: string } {
  if (l.variationCentimes === null) return { euros: '—', pourcentage: '—' }
  return {
    euros: montantSigne(l.variationCentimes),
    pourcentage: l.variationDixiemesDePourcent === null ? 'précédent nul' : pourcentageEnMots(l.variationDixiemesDePourcent),
  }
}

/** L'état d'une ligne sous son libellé, avec la classe de sa pastille — l'attente ou l'absence ne s'alarme pas. */
export const PASTILLE_DE_L_ETAT_DE_LA_LIGNE: Readonly<Record<EtatDeLaLigne, { mot: string; classe: string }>> = {
  'en-attente': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['en-attente'], classe: 'badge-neutral' },
  'sans-comparaison': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['sans-comparaison'], classe: 'badge-neutral' },
  'sans-seuil': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['sans-seuil'], classe: 'badge-neutral' },
  'sous-le-seuil': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['sous-le-seuil'], classe: 'badge-neutral' },
  'a-expliquer': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['a-expliquer'], classe: 'badge-warning' },
  expliquee: { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE.expliquee, classe: 'badge-ok' },
  'a-revoir': { mot: LIBELLE_DE_L_ETAT_DE_LA_LIGNE['a-revoir'], classe: 'badge-warning' },
}

/** Ce qui fait qu'une explication est « à revoir », en mots. */
export const CAUSES_A_REVOIR_DE_LA_LIGNE: Readonly<Record<CauseARevoir, string>> = {
  'montant-change': 'le montant de l’exercice n’est plus celui qu’elle commente',
  'precedent-change': 'le montant de l’exercice précédent n’est plus celui qu’elle commente',
  'source-changee': 'la source de la comparaison n’est plus celle qu’elle commente',
  'chaine-illisible': 'les explications de cette ligne ne se relisent pas en chaîne',
}

const MOIS_EN_MOTS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
] as const

/** « juin 2026 » depuis `2026-06` : le calendrier civil, aucun fuseau. */
export function moisEnMots(mois: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mois)
  const nom = m === null ? undefined : MOIS_EN_MOTS[Number(m[2]) - 1]
  return m === null || nom === undefined ? mois : `${nom} ${m[1]}`
}

/** Le titre d'une ligne : le poste avec sa nature, le total, le compte avec son nom quand le plan le connaît. */
export function titreDeLaLigne(cle: CleDeLigne): string {
  if (cle.objet_type === 'poste_2035') return `${cle.objet} (${cle.nature === 'recette' ? 'recette' : 'dépense'})`
  if (cle.objet_type === 'total_2035') return LIBELLE_DU_TOTAL[cle.objet as TotalDeLa2035] ?? cle.objet
  const nom = libelleCompteTenu(cle.objet) ?? libelleDuPlanComptable(cle.objet)
  return nom === null ? `Compte ${cle.objet}` : `Compte ${cle.objet} — ${nom}`
}

/** Deux lignes sont la même quand le type, l'objet et la nature (nulle hors d'un poste) le sont. */
export function memeCleDeLigne(a: CleDeLigne, b: CleDeLigne): boolean {
  return a.objet_type === b.objet_type && a.objet === b.objet && (a.nature ?? null) === (b.nature ?? null)
}

/** Une clé stable pour un `key` React ou un identifiant de panneau. */
export function identifiantDeLaLigne(cle: CleDeLigne): string {
  return `${cle.objet_type}|${cle.objet}|${cle.nature ?? ''}`
}
