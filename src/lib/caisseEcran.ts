import {
  ecritureDeLOperation, ensembleDuJour, fluxAvantLOuverture, fluxDeLaCaisse, jourDit, refusDeLaCaisse, refusDeLaSaisie,
  refusDeLaSaisieDUnMois, refusDuRemplacement, refusDuRetrait, remplacanteDe, sansLOperation, soldesDeLaCaisse,
  TAUX_DE_LA_CAISSE, type CategorieDeLaCaisse, type DossierDeLaCaisse, type EncaissementDeLaCaisse, type EtatDeLaCaisse,
  type FactureDeLaCaisse, type FluxDeLaCaisse, type OperationAEcrire, type SaisieDeCaisse,
} from './caisse'
import {
  dossierTientUneCaisse, operationsDeCaisseDuDossier, piecesDeVenteDe, type EspecesDesFactures, type EtatDesOperationsDeCaisse,
  type RepriseEtReleveDeLaCaisse,
} from './controlesDeLaCaisse'
import type { ModeleComptable } from './engagement'
import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { formatMoney } from './format'
import { messageErreur } from './messageErreur'
import { montantsAuFormatDeLApplication, montantsOuRien } from './montantsDesRefus'
import { refusDuMouvementAvantLOuverture } from './paiementParLaCaisse'
import { lireLaSaisie, MONTANT_SIGNE, PRIX_SIGNE } from './saisieDecimale'
import type { CaisseLue } from './recettesDeCaisse'
import type { ANouveau, Categorie, LigneBancaire, OperationCaisse, Piece } from './types'

// CE QUE L'ÉCRAN DE LA CAISSE DIT ET ENVOIE (ligne 26.6, étape C4 ; MVP-D2). La conception : HISTORIQUE.md, « LA CAISSE D'UN
// DOSSIER BNC : LA CONCEPTION », § 4 (le double compte) et § 9 (le lot C4), et « LA CAISSE : LA SAISIE DU PRATICIEN ET LA PIÈCE
// RÉGLÉE PAR LA CAISSE — LA CONCEPTION REPRISE », § 7 (les écrans). Ce module ne recopie AUCUNE règle : les refus des quatre
// fonctions de la base, la composition d'une écriture, les soldes jour par jour, l'ensemble du jour d'une recette sont ceux de
// lib/caisse.ts (C2), que la base rejoue ; il assemble ce que l'écran a lu, compose ce qui part, et dit ce que le module a
// refusé — AVANT le clic, sur la saisie TELLE QU'ELLE PART.
//
// PUR : aucun appel au réseau, et pas même un import de la lecture (lib/caisseDuDossierLecture.ts importe le client ; le scanner
// des écrans qui lisent la base suit les imports — voir lib/recettesDeCaisse.ts).

// ── Ce que l'écran a lu, et la caisse qu'il en rejoue ─────────────────────────────────────────────────────────────────

/** Un mouvement du relevé classé sur un compte de bilan, tel que la caisse le lit (son libellé pour le journal). */
export type MouvementClasse = Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'libelle' | 'compte_bilan'>

/**
 * Une pièce qu'un paiement par la caisse cite, telle que l'onglet Caisse la lit (étape C9b) : son type — une pièce de vente
 * entre dans l'ensemble du jour d'une recette —, et sa date, qui la nomme dans le journal. Jamais son tiers ni son fichier :
 * une caisse ne nomme personne.
 */
export type PieceCiteeParLaCaisse = Pick<Piece, 'id' | 'type_piece' | 'date_piece'>

/** Les espèces des factures telles que l'écran les a lues EN ENTIER : aucune pour un dossier qui n'a pas basculé. */
export type EspecesLues = Exclude<EspecesDesFactures, { etat: 'incomplete' }>

/** Tout ce que l'onglet Caisse lit d'un dossier, chaque collection EN ENTIER. */
export interface DonneesDeLaCaisse {
  /** Les opérations de la caisse, retirées et remplacées comprises. */
  operations: readonly OperationCaisse[]
  /** La reprise ENTIÈRE : l'ouverture du dossier est la plus ancienne date de ses à-nouveaux, tout compte confondu. */
  ouvertures: readonly ANouveau[]
  /** Les mouvements du relevé classés sur un compte de bilan, ceux de la caisse parmi eux. */
  mouvements: readonly MouvementClasse[]
  especes: EspecesLues
  /** Les catégories lues, du dossier et communes. */
  categories: readonly Categorie[]
  /**
   * Les pièces que des paiements par la caisse citent, lues en entier (étape C9b) — aucune tant qu'aucun paiement n'existe :
   * la migration `paiement_par_la_caisse` n'est pas en base. Obligatoires : l'ensemble du jour d'une recette en dépend.
   */
  piecesPayees: readonly PieceCiteeParLaCaisse[]
}

/**
 * La caisse d'un dossier telle que `premier_jour_negatif_de_la_caisse` la rejoue : l'ouverture (le compte de la caisse DU
 * PLAN, jamais en dur), les opérations, les mouvements classés sur ce compte, les espèces des factures sources.
 */
export function etatDeLaCaisseLu(
  modele: ModeleComptable,
  d: Pick<DonneesDeLaCaisse, 'operations' | 'ouvertures' | 'mouvements' | 'especes' | 'piecesPayees'>,
): EtatDeLaCaisse {
  return {
    compteCaisse: modele.plan.caisse,
    ouvertures: d.ouvertures,
    operations: d.operations,
    mouvements: d.mouvements,
    encaissements: d.especes.etat === 'lues' ? d.especes.encaissements : [],
    factures: d.especes.etat === 'lues' ? d.especes.factures : [],
    // L'ÉCRAN PASSE LES PIÈCES DE VENTE (la migration `paiement_par_la_caisse`) : leurs paiements par la caisse entrent dans
    // l'ensemble qu'une recette de leur jour reconnaît, que la base exige à l'identifiant près.
    piecesDeVente: piecesDeVenteDe(d.piecesPayees),
  }
}

/** Une ligne d'ouverture telle que la caisse la compte : son compte, son sens, son montant et sa date. */
export type LigneDOuverture = Pick<ANouveau, 'date' | 'compte' | 'sens' | 'montant'>

/**
 * LE REFUS DE LA CAISSE À LA REPRISE D'UNE BALANCE, AVANT LE CLIC (relecture du 01/01/2027, sql-6#1) : remplacer les à-nouveaux
 * (`enregistrer_a_nouveaux` efface puis réinsère) ou les retirer peut rendre la caisse négative un jour qui suit l'ouverture —
 * des sorties d'espèces déjà saisies sur une caisse reprise plus grosse. La base le refuse en fin de transaction
 * (`a_nouveaux_caisse_jamais_negative_*`, garder_la_caisse) : ici la caisse rejouée avec l'ouverture d'APRÈS le geste, aux mots
 * de `texte_caisse_negative`. `apres` vide : un retrait.
 *
 * Comme la base : rien à juger quand ni l'ouverture d'avant ni celle d'après ne touchent le compte de la caisse. Sinon le geste
 * se juge TOUJOURS, même quand il ne fait que poser une caisse au débit (R2-caisse, 01/01/2027) : depuis `paiement_par_la_caisse`,
 * la base juge toute ouverture de la caisse, parce que la poser, l'avancer ou la retirer déplace la borne de ce que la caisse
 * compte (`premierJourDeLaCaisse`) — une recette d'avant la nouvelle ouverture n'y compte plus. Le geste nommé : le retrait
 * (`retrait_ouverture`, le montant d'avant) quand la caisse ne s'ouvre plus, l'ouverture au crédit, sinon le changement
 * (`ouverture_change`). La base nomme aujourd'hui un remplacement par la suppression qu'il fait d'abord (« Retirer
 * l'ouverture… ») : l'écran dit le geste que le cabinet fait — le jour et le solde, ceux que la base rejoue, sont les mêmes.
 */
export function refusDeLaCaisseALaReprise(
  compteCaisse: string,
  d: Pick<DonneesDeLaCaisse, 'operations' | 'mouvements' | 'especes' | 'piecesPayees'>,
  avant: readonly LigneDOuverture[],
  apres: readonly LigneDOuverture[],
): string | null {
  const centimes = (lignes: readonly LigneDOuverture[]) => lignes.filter((l) => l.compte === compteCaisse)
    .reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0)
  const avantCentimes = centimes(avant)
  const apresCentimes = centimes(apres)
  // Chaque à-nouveau de la caisse, retiré ou posé, déclenche la garde (« Rien de la caisse, ni avant ni après » seul l'en dispense).
  if (![...avant, ...apres].some((l) => l.compte === compteCaisse && Math.round(l.montant * 100) !== 0)) return null
  const geste = apresCentimes < 0 ? 'ouverture_au_credit' : apresCentimes === 0 ? 'retrait_ouverture' : 'ouverture_change'
  const etat: EtatDeLaCaisse = {
    compteCaisse,
    ouvertures: apres,
    operations: d.operations,
    mouvements: d.mouvements,
    encaissements: d.especes.etat === 'lues' ? d.especes.encaissements : [],
    factures: d.especes.etat === 'lues' ? d.especes.factures : [],
    piecesDeVente: piecesDeVenteDe(d.piecesPayees),
  }
  return refusDeLaCaisse(etat, geste, geste === 'retrait_ouverture' ? avantCentimes : apresCentimes)?.message ?? null
}

/** Ce que l'onglet sait du dossier, en plus de sa caisse : de quoi juger comme la base juge. */
export interface ContexteDeLaCaisse {
  modele: ModeleComptable
  assujettiTva: boolean
  /** Le jour à Paris (`aujourdHuiAParis`) : la base date « dans l'avenir » d'après le sien. */
  aujourdhui: string
  /** Les exercices validés : la frontière, au-delà de laquelle rien ne s'écrit ni ne se retire. */
  anneesValidees: readonly number[]
}

/**
 * Le dossier tel que les fonctions de la caisse le lisent, sous le profil du CABINET (le seul qui saisit, CAISSE-Q1 : le
 * droit « Caisse » du client viendra avec C10 à C12). `utilisateur` n'y sert qu'à l'accès d'un client : nul ici.
 */
export function dossierDeLEcran(ctx: ContexteDeLaCaisse, d: DonneesDeLaCaisse): DossierDeLaCaisse {
  const dates = d.ouvertures.map((a) => a.date).sort()
  return {
    quiEcrit: 'cabinet',
    utilisateur: null,
    modele: ctx.modele,
    assujetti: ctx.assujettiTva,
    aujourdhui: ctx.aujourdhui,
    ouverture: dates[0] ?? null,
    anneesValidees: ctx.anneesValidees,
    categories: d.categories as readonly CategorieDeLaCaisse[],
    caisse: etatDeLaCaisseLu(ctx.modele, d),
    // La nature des recettes du CLIENT (la migration `caisse_du_client`) : la saisie du cabinet ne la lit pas.
    natureDesRecettesDuClient: null,
  }
}

// ── Les soldes ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Le solde de la caisse à la fin de ce jour, en centimes : celui du dernier jour qui porte un flux, au plus tard ce jour-là. */
export function soldeAuJour(etat: EtatDeLaCaisse, jour: string): number {
  let solde = 0
  for (const s of soldesDeLaCaisse(etat)) {
    if (s.jour > jour) break
    solde = s.centimes
  }
  return solde
}

/** Les centimes en euros pour l'écran, le signe moins typographique d'un solde négatif comme la base l'écrit (« −160,00 € »). */
export const euros = (centimes: number): string => formatMoney(centimes / 100).replace(/^-/, '−')

// ── Le journal : la caisse jour par jour ──────────────────────────────────────────────────────────────────────────────

export type LigneDuJournal =
  /** L'ouverture : les espèces en main au premier jour tenu, reprises d'une balance. */
  | { nature: 'ouverture'; centimes: number }
  /** Une opération non retirée : une recette, un apport, un prélèvement, ou le paiement d'une pièce — alors `piece`, la pièce
   *  qu'il cite telle que la caisse la lit (nulle si la lecture ne la rend pas). */
  | { nature: 'operation'; centimes: number; operation: OperationCaisse; piece?: PieceCiteeParLaCaisse | null }
  /** Un mouvement du relevé classé sur la caisse : un crédit la vide (le versement), un débit la remplit (le retrait). */
  | { nature: 'mouvement'; centimes: number; mouvement: MouvementClasse }
  /** Les espèces d'une facture source, comptées par son encaissement (ou rendues, par sa contre-passation) : lues, sans geste. */
  | { nature: 'encaissement'; centimes: number; encaissement: EncaissementDeLaCaisse; numero: string | null }

export interface JourDeLaCaisse {
  jour: string
  lignes: LigneDuJournal[]
  /** Ce qui entre et ce qui sort ce jour-là, en centimes positifs. */
  entrees: number
  sorties: number
  /** Le solde à la fin du jour, l'ouverture et tous les jours d'avant compris. */
  solde: number
}

function ligneDuFlux(
  f: FluxDeLaCaisse, etat: EtatDeLaCaisse, operations: readonly OperationCaisse[], mouvements: readonly MouvementClasse[],
  pieces: readonly PieceCiteeParLaCaisse[],
): LigneDuJournal | null {
  switch (f.source) {
    case 'ouverture':
      return { nature: 'ouverture', centimes: f.centimes }
    case 'operation': {
      const operation = operations.find((o) => o.id === f.id)
      if (!operation) return null
      return operation.genre === 'paiement'
        ? { nature: 'operation', centimes: f.centimes, operation, piece: pieces.find((p) => p.id === operation.piece_id) ?? null }
        : { nature: 'operation', centimes: f.centimes, operation }
    }
    case 'mouvement': {
      const mouvement = mouvements.find((m) => m.id === f.id)
      return mouvement ? { nature: 'mouvement', centimes: f.centimes, mouvement } : null
    }
    case 'encaissement': {
      const encaissement = etat.encaissements.find((e) => e.id === f.id)
      if (!encaissement) return null
      const numero = etat.factures.find((x: FactureDeLaCaisse) => x.id === encaissement.facture_id)?.numero ?? null
      return { nature: 'encaissement', centimes: f.centimes, encaissement, numero }
    }
  }
}

/**
 * La caisse jour par jour, du plus ancien au plus récent : chaque flux que `fluxDeLaCaisse` compte (l'ouverture, les
 * opérations non retirées, les mouvements classés sur la caisse, les espèces des factures sources) sous son jour, avec le
 * solde de la fin du jour — le solde que la base garde jamais négatif. Les flux ne sont pas redevinés ici : la liste est celle
 * du calcul des soldes, flux pour flux.
 */
export function journalDeLaCaisse(
  etat: EtatDeLaCaisse, operations: readonly OperationCaisse[], mouvements: readonly MouvementClasse[],
  pieces: readonly PieceCiteeParLaCaisse[],
): JourDeLaCaisse[] {
  const parJour = new Map<string, LigneDuJournal[]>()
  for (const f of fluxDeLaCaisse(etat)) {
    const ligne = ligneDuFlux(f, etat, operations, mouvements, pieces)
    // Un flux dont l'objet n'est pas retrouvé compte tout de même dans le solde : on le garde, sous une ligne d'ouverture
    // neutre plutôt que de l'omettre — un solde qui ne se retrouve pas dans ses lignes serait un défaut silencieux.
    const lue: LigneDuJournal = ligne ?? { nature: 'ouverture', centimes: f.centimes }
    parJour.set(f.jour, [...(parJour.get(f.jour) ?? []), lue])
  }
  const soldes = new Map(soldesDeLaCaisse(etat).map((s) => [s.jour, s.centimes]))
  return [...parJour.keys()].sort().map((jour) => {
    const lignes = parJour.get(jour)!
    return {
      jour,
      lignes,
      entrees: lignes.filter((l) => l.centimes > 0).reduce((s, l) => s + l.centimes, 0),
      sorties: lignes.filter((l) => l.centimes < 0).reduce((s, l) => s - l.centimes, 0),
      solde: soldes.get(jour) ?? 0,
    }
  })
}

export interface TotauxDuJournal {
  /** Les recettes saisies (des espèces rendues en déduction), les apports, les prélèvements, les versements en banque, les
   *  retraits d'espèces pour la caisse, les espèces des factures : en centimes positifs, sauf les recettes (signées). */
  recettes: number
  apports: number
  prelevements: number
  versements: number
  retraits: number
  especesDesFactures: number
}

/** Les totaux des jours qu'on lui donne — l'exercice affiché, jamais ce que la recherche laisse voir. */
export function totauxDuJournal(jours: readonly JourDeLaCaisse[]): TotauxDuJournal {
  const t: TotauxDuJournal = { recettes: 0, apports: 0, prelevements: 0, versements: 0, retraits: 0, especesDesFactures: 0 }
  for (const jour of jours) {
    for (const l of jour.lignes) {
      if (l.nature === 'operation') {
        if (l.operation.genre === 'recette') t.recettes += l.centimes
        else if (l.operation.genre === 'apport') t.apports += l.centimes
        else if (l.operation.genre === 'prelevement') t.prelevements -= l.centimes
      } else if (l.nature === 'mouvement') {
        if (l.centimes < 0) t.versements -= l.centimes
        else t.retraits += l.centimes
      } else if (l.nature === 'encaissement') {
        t.especesDesFactures += l.centimes
      }
    }
  }
  return t
}

/** Le texte d'une ligne du journal, sans nom (une caisse ne nomme personne), pour l'écran et pour la recherche. */
export function libelleDeLaLigne(l: LigneDuJournal, categories: readonly Categorie[]): string {
  switch (l.nature) {
    case 'ouverture':
      return 'Ouverture : les espèces en caisse dans les comptes repris'
    case 'operation': {
      const o = l.operation
      if (o.genre === 'apport') return 'Apport en caisse de l’exploitant'
      if (o.genre === 'prelevement') return 'Prélèvement en espèces de l’exploitant'
      if (o.genre === 'paiement') return libelleDuPaiement(o, l.piece ?? null)
      const categorie = categories.find((c) => c.id === o.categorie_id)?.libelle ?? 'catégorie non lue'
      const taux = o.taux_tva != null ? ` · TVA ${String(o.taux_tva).replace('.', ',')} %` : ''
      return `${o.montant < 0 ? 'Espèces rendues' : 'Recettes en espèces'} — ${categorie}${taux}`
    }
    case 'mouvement':
      return `${l.centimes < 0 ? 'Versement en banque' : 'Retrait d’espèces pour la caisse'} — ${l.mouvement.libelle}`
    case 'encaissement':
      return `${l.encaissement.annule_id != null ? 'Espèces rendues sur' : 'Espèces reçues pour'} la facture ${l.numero ?? '(sans numéro)'}`
  }
}

const NOM_DU_TYPE: Readonly<Record<Piece['type_piece'], string>> = {
  achat: 'une pièce d’achat', vente: 'une pièce de vente', note_frais: 'une note de frais', autre: 'une pièce',
}

/**
 * Le paiement d'une pièce par la caisse, dans le journal (étape C9b) : le sens des espèces et la pièce par son TYPE et sa
 * DATE — jamais son tiers ni son fichier, une caisse ne nomme personne (la fiche de la pièce, dans Justificatifs, la montre
 * comme ailleurs). Une pièce que la lecture ne rend pas se dit telle.
 */
export function libelleDuPaiement(o: Pick<OperationCaisse, 'montant'>, piece: PieceCiteeParLaCaisse | null): string {
  const groupe = piece === null ? 'une pièce que la lecture ne rend pas'
    : `${NOM_DU_TYPE[piece.type_piece]}${piece.date_piece ? ` du ${jourDit(piece.date_piece)}` : ' sans date'}`
  return o.montant > 0 ? `Espèces reçues pour ${groupe}` : `Paiement en espèces d’${groupe}`
}

/**
 * Une opération nommée pour une confirmation ou une liste : son genre, son jour, son montant et sa nature — jamais un nom. Avec
 * l'article défini (« la recette du 12/03/2026 de 85,00 € (Honoraires) », « l’apport … »), indéfini (« une recette … »), ou aucun.
 */
export function nomDeLOperation(
  o: Pick<OperationCaisse, 'genre' | 'date' | 'montant' | 'categorie_id'>, categories: readonly Categorie[], article: 'le' | 'un' | null = 'le',
): string {
  const [defini, indefini, nom] = o.genre === 'recette' ? (o.montant < 0 ? ['les', 'des', 'espèces rendues'] : ['la', 'une', 'recette'])
    : o.genre === 'apport' ? ['l’', 'un', 'apport'] : o.genre === 'prelevement' ? ['le', 'un', 'prélèvement'] : ['le', 'un', 'paiement']
  const categorie = o.genre === 'recette' ? categories.find((c) => c.id === o.categorie_id)?.libelle : null
  const groupe = `${nom} du ${jourDit(o.date)} de ${formatMoney(Math.abs(o.montant))}${categorie ? ` (${categorie})` : ''}`
  if (article === null) return groupe
  const mot = article === 'le' ? defini : indefini
  return mot.endsWith('’') ? `${mot}${groupe}` : `${mot} ${groupe}`
}

// ── Les espèces des factures d'un jour ────────────────────────────────────────────────────────────────────────────────

/**
 * Les espèces d'un jour qu'une recette ne compte pas : celles d'une facture source (son encaissement, `numero`), ou — depuis
 * la migration `paiement_par_la_caisse` (étape C9b) — le paiement par la caisse d'une pièce de vente de ce jour (`numero`
 * nul, `paiement` vrai), qui compte sa vente lui-même.
 */
export interface EspeceDeFacture { encaissementId: string; numero: string | null; centimes: number; paiement: boolean }

/** Les espèces que la caisse compte ce jour-là et qu'une recette reconnaît : l'ensemble du jour, chacune nommée. */
export function especesDuJour(etat: EtatDeLaCaisse, jour: string): EspeceDeFacture[] {
  const ids = new Set(ensembleDuJour(etat, jour))
  return [
    ...etat.encaissements.filter((e) => ids.has(e.id)).map((e) => ({
      encaissementId: e.id,
      numero: etat.factures.find((f) => f.id === e.facture_id)?.numero ?? null,
      centimes: Math.round(e.montant * 100),
      paiement: false,
    })),
    ...etat.operations.filter((o) => ids.has(o.id)).map((o) => ({
      encaissementId: o.id, numero: null, centimes: Math.round(o.montant * 100), paiement: true,
    })),
  ].sort((a, b) => (a.encaissementId < b.encaissementId ? -1 : 1))
}

/**
 * La phrase qui NOMME les espèces des factures d'un jour qu'une recette ne compte pas (conception, § 4 b) — « Les 120,00 € de
 * la facture F-2026-0012, reçus ce jour-là, sont déjà dans la caisse : ce total ne les compte pas » —, ou rien quand le jour n'en
 * porte aucune.
 *
 * DES ESPÈCES RENDUES AUSSI (relecture du 01/11/2026, le défaut 7) : la contre-passation en espèces d'un encaissement, ou le
 * paiement par la caisse d'un avoir de vente, sont NÉGATIFS — l'ensemble du jour les reconnaît comme les autres. La phrase
 * d'hier disait « Les −30,00 € …, reçus ce jour-là » : chacune se dit désormais par son montant, sans signe, sous « rendus » ;
 * des espèces toutes reçues gardent la phrase d'hier, au caractère près.
 */
export function phraseDesEspecesDuJour(especes: readonly EspeceDeFacture[]): string | null {
  if (especes.length === 0) return null
  const nom = (e: EspeceDeFacture) => (e.paiement
    ? `${euros(Math.abs(e.centimes))} d’une pièce de vente réglée par la caisse`
    : `${euros(Math.abs(e.centimes))} de la facture ${e.numero ?? '(sans numéro)'}`)
  const liste = (noms: readonly string[]) => (noms.length === 1 ? noms[0] : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`)
  const recus = especes.filter((e) => e.centimes > 0).map(nom)
  const rendus = especes.filter((e) => e.centimes < 0).map(nom)
  if (rendus.length === 0) return `Les ${liste(recus)}, reçus ce jour-là, sont déjà dans la caisse : ce total ne les compte pas.`
  if (recus.length === 0) return `Les ${liste(rendus)}, rendus ce jour-là, sont déjà sortis de la caisse : ce total ne les compte pas.`
  return `Les ${liste(recus)}, reçus ce jour-là, et les ${liste(rendus)}, rendus ce jour-là, sont déjà comptés par la caisse : ce total ne les compte pas.`
}

// ── Les flux d'avant l'ouverture (étape C9b) ──────────────────────────────────────────────────────────────────────────

/** Un flux d'avant l'ouverture du dossier, tel que l'onglet le dit : son jour, ses espèces, son texte, et s'il compte. */
export interface FluxDAvantLOuverture { jour: string; centimes: number; libelle: string; compte: boolean }

/**
 * Ce que la caisse lit et qui précède l'ouverture du dossier (`fluxAvantLOuverture`, lib/caisse.ts), nommé comme le journal
 * nomme ses lignes : un flux que la caisse ne compte pas (le 53 repris le porte déjà), ou qu'elle compte faute d'une ligne
 * de caisse dans la reprise — à retirer. Le journal, lui, ne montre que ce que la caisse compte (`fluxDeLaCaisse`) : ces flux
 * s'y disent à part, pour qu'un solde ne paraisse pas faux sans raison.
 */
export function fluxDAvantLOuvertureDits(
  etat: EtatDeLaCaisse, d: Pick<DonneesDeLaCaisse, 'operations' | 'mouvements' | 'categories' | 'piecesPayees'>,
): FluxDAvantLOuverture[] {
  return fluxAvantLOuverture(etat).map((f) => {
    const ligne = ligneDuFlux(f, etat, d.operations, d.mouvements, d.piecesPayees)
    return {
      jour: f.jour, centimes: f.centimes, compte: f.compte,
      libelle: ligne === null ? 'Un flux que la lecture ne rend pas' : libelleDeLaLigne(ligne, d.categories),
    }
  })
}

/** La phrase d'un flux d'avant l'ouverture : ce qu'il est, et ce qu'on en fait. */
export function phraseDuFluxDAvantLOuverture(f: FluxDAvantLOuverture, ouverture: string): string {
  const quoi = `${jourDit(f.jour)} — ${f.libelle} (${euros(Math.abs(f.centimes))})`
  return f.compte
    ? `${quoi} : précède l’ouverture du dossier, le ${jourDit(ouverture)}, et la caisse le compte, faute d’une ligne de caisse dans la reprise — il est déjà dans les comptes repris : à retirer.`
    : `${quoi} : précède l’ouverture de la caisse, le ${jourDit(ouverture)} — il est déjà dans le solde repris, et la caisse ne le compte pas.`
}

// ── Le formulaire, et ce qui en part ──────────────────────────────────────────────────────────────────────────────────

export type GenreSaisi = 'recette' | 'apport' | 'prelevement'

/** Ce que le cabinet a tapé, tel quel : des textes (un champ vide est ''). */
export interface FormulaireDeCaisse {
  genre: GenreSaisi
  date: string
  categorieId: string
  taux: string
  montant: string
}

export const FORMULAIRE_VIDE: FormulaireDeCaisse = { genre: 'recette', date: '', categorieId: '', taux: '', montant: '' }

/**
 * Un montant tapé : « 125,50 », « 125.5 », « 1 250 », « -12 », « 12 € ». Vide : nul. Illisible : `'illisible'`. Il se lit par la
 * règle commune des nombres saisis (lib/saisieDecimale.ts), signé et sans borne de décimales : au plus deux décimales sont jugées
 * par le module (`centimesDe`), sous ses mots, pas ici. Le champ (`ChampNombre`, `REGLES_DU_MONTANT_DE_CAISSE`) dit déjà le
 * centime sous lui-même.
 */
export function lireLeMontantSaisi(texte: string): number | null | 'illisible' {
  const lu = lireLaSaisie(texte, PRIX_SIGNE)
  return lu.etat === 'vide' ? null : lu.etat === 'refusee' ? 'illisible' : lu.valeur
}

/** La règle du champ d'un montant de caisse, signé comme le relevé, au centime. */
export const REGLES_DU_MONTANT_DE_CAISSE = MONTANT_SIGNE

// Le montant illisible aux mots du CABINET, qui se vouvoie (celui du client, tutoyé : `MONTANT_ILLISIBLE_DU_CLIENT`, lib/caisseClient.ts) (NEUF-Q4 (A)) : l'onglet Caisse et la fiche d'une pièce disaient « écris par
// exemple » au cabinet (relecture adverse du 12/12/2026 ; `registreDuCabinet.test.ts` ne voit pas les impératifs).
export const MONTANT_ILLISIBLE_AU_CABINET = 'Le montant n’est pas un nombre : écrivez par exemple 125,50 (négatif pour des espèces rendues).'

// UNE CONNEXION COUPÉE AVANT LA RÉPONSE, AU CABINET (relecture adverse du 12/12/2026). Une requête partie sans que sa réponse
// revienne ne porte aucun refus de la base, mais le message du navigateur (« TypeError: Failed to fetch ») : l'onglet Caisse et
// la fiche d'une pièce le recopiaient sous « n'a pas été enregistrée » — de l'anglais, et faux : la base a pu écrire, et la
// relecture qui suit le geste pouvait montrer l'opération que le message disait absente. La phrase dit ce qu'on sait.
export const GESTE_DE_CAISSE_PEUT_ETRE_FAIT = `${CONNEXION_COUPEE.charAt(0).toUpperCase()}${CONNEXION_COUPEE.slice(1)} avant la réponse`

/**
 * Le message d'un geste de caisse du cabinet que la base n'a pas accepté : « <ce qui n'a pas été fait> : <son refus> », aux mots
 * de la base ; une connexion coupée se dit seule — le geste est peut-être fait —, sans le message du navigateur. `quoi` nomme ce
 * qui est peut-être fait (« l’opération est peut-être enregistrée »).
 */
export function issueDuGesteDeCaisse(erreur: unknown, echec: string, quoi: string): string {
  return estUneCoupureDuReseau(erreur)
    ? `${GESTE_DE_CAISSE_PEUT_ETRE_FAIT} : ${quoi}. Relisez la caisse avant de refaire le geste, pour ne rien saisir deux fois.`
    : `${echec} : ${montantsAuFormatDeLApplication(messageErreur(erreur, 'raison inconnue'))}`
}

/** Les taux qu'une recette porte, pour la liste de choix : ceux du module, jamais une liste recopiée. */
export const TAUX_PROPOSES: readonly { valeur: number; libelle: string }[] = TAUX_DE_LA_CAISSE.map((valeur) => ({
  valeur,
  libelle: valeur === 0 ? '0 % (exonérée)' : `${String(valeur).replace('.', ',')} %`,
}))

function categorieDe(id: string, categories: readonly Categorie[]): OperationAEcrire['categorie'] {
  const c = id === '' ? undefined : categories.find((x) => x.id === id)
  return c ? { libelle: c.libelle, compte_comptable: c.compte_comptable } : null
}

/**
 * La saisie telle qu'elle PART à `enregistrer_operation_caisse` : le genre, la date, le montant, la catégorie et le taux d'une
 * recette, l'ensemble des espèces des factures de son jour que la lecture a montrées (`ensembleDuJour`, CAISSE-Q2), et
 * l'écriture que compose `ecritureDeLOperation` au plan du dossier. Un montant vide ou illisible n'a pas d'écriture.
 */
export function saisieDuFormulaire(f: FormulaireDeCaisse, ctx: ContexteDeLaCaisse, categories: readonly Categorie[], caisse: EtatDeLaCaisse): SaisieDeCaisse {
  const recette = f.genre === 'recette'
  const lu = lireLeMontantSaisi(f.montant)
  const montant = typeof lu === 'number' ? lu : null
  const categorie = recette ? categorieDe(f.categorieId, categories) : null
  const taux = recette && ctx.assujettiTva && f.taux !== '' ? Number(f.taux) : null
  const ecritures = montant == null || (recette && categorie == null)
    ? []
    : ecritureDeLOperation({ genre: f.genre, date: f.date, montant, taux_tva: taux, categorie }, ctx.modele)
  return {
    genre: f.genre,
    date: f.date === '' ? null : f.date,
    montant,
    categorie_id: recette && f.categorieId !== '' ? f.categorieId : null,
    taux_tva: taux,
    encaissements_du_jour: recette ? ensembleDuJour(caisse, f.date) : null,
    ecritures,
  }
}

/** Ce que le formulaire dit avant le clic. */
export type VerdictDeLaSaisie =
  /** Rien de tapé qui permette de juger (la date ou le montant manque) : le bouton attend, sans reproche. */
  | { etat: 'vide' }
  /** Le montant n'est pas un nombre. */
  | { etat: 'illisible'; message: string }
  /** Ce que la base refuserait, dans son ordre et sous ses mots. */
  | { etat: 'refuse'; message: string; saisie: SaisieDeCaisse }
  | { etat: 'permis'; saisie: SaisieDeCaisse }

/**
 * Le verdict du formulaire : le refus d'`enregistrer_operation_caisse` — ou, pour un remplacement (`remplace` : l'opération
 * qu'il remplace), celui de `remplacer_operation_caisse` — sur la saisie TELLE QU'ELLE PART. Rien de tapé n'est pas un refus.
 */
export function verdictDuFormulaire(
  f: FormulaireDeCaisse, ctx: ContexteDeLaCaisse, d: DonneesDeLaCaisse, remplace: string | null = null,
): VerdictDeLaSaisie {
  if (f.date === '' || f.montant.trim() === '') return { etat: 'vide' }
  if (lireLeMontantSaisi(f.montant) === 'illisible') return { etat: 'illisible', message: MONTANT_ILLISIBLE_AU_CABINET }
  const dossier = dossierDeLEcran(ctx, d)
  const saisie = saisieDuFormulaire(f, ctx, d.categories, dossier.caisse)
  const refus = remplace == null ? refusDeLaSaisie(saisie, dossier) : refusDuRemplacement(remplace, saisie, dossier)
  return refus ? { etat: 'refuse', message: montantsAuFormatDeLApplication(refus.message), saisie } : { etat: 'permis', saisie }
}

// ── La saisie d'un mois ───────────────────────────────────────────────────────────────────────────────────────────────

/** Une ligne du mois entièrement vide : rien de tapé, rien à envoyer. */
export function ligneVide(l: FormulaireDeCaisse): boolean {
  return l.date === '' && l.montant.trim() === '' && l.categorieId === '' && l.taux === ''
}

export type VerdictDuMois =
  | { etat: 'vide' }
  | { etat: 'illisible'; message: string }
  | { etat: 'refuse'; message: string; operations: SaisieDeCaisse[] }
  | { etat: 'permis'; operations: SaisieDeCaisse[] }

/**
 * Le verdict de la saisie d'un mois : le tableau JSON tel qu'il part à `enregistrer_operations_de_caisse` (les lignes vides EN FIN
 * de saisie écartées — une ligne vide au milieu est une ligne, que son rang nomme), jugé par le module, tout ou rien : le
 * premier refus repart sous son rang et son jour (« Opération n° 3, du 12/03/2026 : … »), la caisse jamais négative à la fin.
 */
export function verdictDuMois(lignes: readonly FormulaireDeCaisse[], ctx: ContexteDeLaCaisse, d: DonneesDeLaCaisse): VerdictDuMois {
  let n = lignes.length
  while (n > 0 && ligneVide(lignes[n - 1])) n--
  if (n === 0) return { etat: 'vide' }
  const dossier = dossierDeLEcran(ctx, d)
  const operations: SaisieDeCaisse[] = []
  for (let i = 0; i < n; i++) {
    if (lireLeMontantSaisi(lignes[i].montant) === 'illisible') {
      return { etat: 'illisible', message: `Opération n° ${i + 1} : ${MONTANT_ILLISIBLE_AU_CABINET}` }
    }
    operations.push(saisieDuFormulaire(lignes[i], ctx, d.categories, dossier.caisse))
  }
  const refus = refusDeLaSaisieDUnMois(operations, dossier)
  return refus ? { etat: 'refuse', message: montantsAuFormatDeLApplication(refus.message), operations } : { etat: 'permis', operations }
}

// ── Le retrait ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Le refus de `retirer_operation_caisse` pour cette opération — la frontière, la caisse qui passerait sous zéro —, ou rien. */
export function refusDuRetraitDeLOperation(operationId: string, ctx: ContexteDeLaCaisse, d: DonneesDeLaCaisse): string | null {
  const r = refusDuRetrait(operationId, dossierDeLEcran(ctx, d))
  return r ? montantsAuFormatDeLApplication(r.message) : null
}

/**
 * La confirmation d'un retrait : elle NOMME ce qui part — l'opération et son écriture — et dit ce que devient la caisse de son
 * jour (« Retirer la recette du 12/03/2026 de 85,00 € (Honoraires) ? Son écriture est retirée avec elle ; la caisse de ce
 * jour-là passera à 40,00 €. »).
 */
export function confirmationDuRetrait(o: OperationCaisse, ctx: ContexteDeLaCaisse, d: DonneesDeLaCaisse): string {
  const etat = etatDeLaCaisseLu(ctx.modele, d)
  const apres = soldeAuJour(sansLOperation(etat, o.id, 'maintenant'), o.date)
  return `Retirer ${nomDeLOperation(o, d.categories)} ? Son écriture est retirée avec elle ; la caisse du ${jourDit(o.date)} `
    + `passera à ${euros(apres)}.`
}

/** La confirmation d'un remplacement : l'ancienne qui part avec son écriture, la nouvelle qui la remplace. */
export function confirmationDuRemplacement(
  ancienne: OperationCaisse, saisie: SaisieDeCaisse, d: Pick<DonneesDeLaCaisse, 'categories'>,
): string {
  const nouvelle = nomDeLOperation({
    genre: saisie.genre as OperationCaisse['genre'], date: saisie.date ?? '', montant: saisie.montant ?? 0, categorie_id: saisie.categorie_id,
  }, d.categories, 'un')
  return `Remplacer ${nomDeLOperation(ancienne, d.categories)} par ${nouvelle} ? L’ancienne est retirée avec son écriture ; `
    + 'la nouvelle est écrite à sa place, et la caisse se rejoue.'
}

// ── Les versions et l'origine ─────────────────────────────────────────────────────────────────────────────────────────

/** Les opérations retirées ou remplacées, de la plus récente à la plus ancienne retirée : le journal ne les compte pas. */
export function operationsRetirees(operations: readonly OperationCaisse[]): OperationCaisse[] {
  return operations.filter((o) => o.retire_le != null)
    .sort((a, b) => ((a.retire_le ?? '') < (b.retire_le ?? '') ? 1 : (a.retire_le ?? '') > (b.retire_le ?? '') ? -1 : 0))
}

/** L'état d'une opération retirée, en clair : remplacée (par quoi) ou simplement retirée. */
export function etatDUneOperationRetiree(o: OperationCaisse, operations: readonly OperationCaisse[]): string {
  const remplacante = remplacanteDe(o.id, operations)
  return remplacante
    ? `remplacée par ${remplacante.retire_le == null ? 'l’opération du ' : 'une version retirée du '}${jourDit(remplacante.date)}`
    : 'retirée'
}

// ── La caisse dans la fiche d'un mouvement du relevé (Banque) ─────────────────────────────────────────────────────────

/**
 * Ce que la fiche d'un mouvement dit de la caisse, quand la caisse est en base :
 *   - `absente` : la table n'est pas en base — la fiche est celle d'hier, au caractère près ;
 *   - `pas_lue` : la caisse, le relevé ou l'une de leurs entrées n'est pas lu en entier (ou pas encore revenu) — la fiche ne
 *     classe rien sur la caisse, et le dit ;
 *   - `lue` : le solde de la caisse ce jour-là, avant et après ce mouvement, et les refus que la base opposerait.
 */
export type CaisseDeLaFiche =
  | { etat: 'absente'; tenue: 'non' }
  | { etat: 'pas_lue'; tenue: 'oui' | 'non' | 'peut_etre'; motif: string }
  | {
    etat: 'lue'
    tenue: 'oui' | 'non' | 'peut_etre'
    /** Le mouvement est déjà classé sur la caisse. */
    surLaCaisse: boolean
    /** Le solde de la caisse à la fin du jour du mouvement, sans lui, puis avec lui — en centimes. */
    soldeSans: number
    soldeAvec: number
    /**
     * Ce que la base refuserait si on le classait sur la caisse — un mouvement d'avant l'ouverture du dossier, déjà dans les
     * comptes repris ; un versement qui la rendrait négative —, ou rien.
     */
    refusDuClassement: string | null
    /** Ce qu'elle refuserait si on le retirait de la caisse (un retrait d'espèces déjà dépensées), ou rien. */
    refusDuRetrait: string | null
  }

export const CAISSE_ABSENTE_DE_LA_FICHE: CaisseDeLaFiche = { etat: 'absente', tenue: 'non' }

/** Le mouvement, tel que la caisse le lit une fois classé sur son compte. */
function classe(m: Pick<LigneBancaire, 'id' | 'date' | 'montant'>, compte: string) {
  return { id: m.id, date: m.date, montant: m.montant, compte_bilan: compte }
}

/**
 * La caisse pour la fiche d'un mouvement : le mouvement CLASSÉ sur la caisse (ou DÉCLASSÉ, s'il l'est déjà) comparé à la
 * caisse lue, jugé par le module sous les mots de la base (`texte_caisse_negative` : « versement » pour un crédit,
 * « retrait_d_especes_retire » pour un débit qu'on retire). Un débit qu'on classe sur la caisse l'alimente : la base ne le
 * refuse pas. `etat` nul : la caisse n'est pas lue en entier. « Tenue » se juge sur les opérations, les espèces des factures,
 * la reprise et le relevé (`horsDesOperations`, la relecture du 31/10/2026) : une caisse qui n'existe que par sa reprise est
 * tenue, et la fiche dit le libellé d'un versement.
 *
 * UN MOUVEMENT D'AVANT L'OUVERTURE du dossier ne se classe pas sur la caisse, crédit comme débit : il est déjà dans les
 * comptes repris (la relecture du 31/10/2026 ; `garder_caisse_depuis_l_ouverture`, la migration `paiement_par_la_caisse`),
 * et ce refus passe avant celui de la caisse négative, comme en base. L'écran le dit avant le clic DÈS AUJOURD'HUI, la
 * migration pas encore appliquée : il cesse d'offrir le geste avant que la base ne le refuse. Déjà classé, il se retire.
 */
export function caisseDeLaFiche(
  ligne: Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'compte_bilan'>,
  lecture: EtatDeLaCaisseDeBanque,
  operations: EtatDesOperationsDeCaisse,
  especes: EspecesDesFactures,
  horsDesOperations: RepriseEtReleveDeLaCaisse,
): CaisseDeLaFiche {
  if (lecture.etat === 'absente') return CAISSE_ABSENTE_DE_LA_FICHE
  const tenue = dossierTientUneCaisse(operations, especes, horsDesOperations)
  if (lecture.etat === 'pas_lue') return { etat: 'pas_lue', tenue, motif: lecture.motif }
  const etat = lecture.caisse
  const compte = etat.compteCaisse
  const surLaCaisse = ligne.compte_bilan === compte
  // La caisse SANS ce mouvement, puis AVEC lui classé sur la caisse.
  const sans: EtatDeLaCaisse = { ...etat, mouvements: etat.mouvements.filter((m) => m.id !== ligne.id) }
  const avec: EtatDeLaCaisse = { ...sans, mouvements: [...sans.mouvements, classe(ligne, compte)] }
  const centimes = Math.round(Math.abs(ligne.montant) * 100)
  return {
    etat: 'lue',
    tenue,
    surLaCaisse,
    soldeSans: soldeAuJour(sans, ligne.date),
    soldeAvec: soldeAuJour(avec, ligne.date),
    // D'avant l'ouverture, il ne s'y classe pas. Sinon, un crédit classé sur la caisse en sort des espèces : `versement`. Un
    // débit y en met : aucun refus.
    refusDuClassement: montantsOuRien(refusDuMouvementAvantLOuverture(ligne, compte, etat)?.message
      ?? (ligne.montant > 0 ? refusDeLaCaisse(avec, 'versement', centimes)?.message ?? null : null)),
    // Retirer de la caisse un débit déjà classé lui enlève ces espèces : `retrait_d_especes_retire`. Un crédit retiré lui en rend.
    refusDuRetrait: surLaCaisse && ligne.montant < 0
      ? montantsOuRien(refusDeLaCaisse(sans, 'retrait_d_especes_retire', centimes)?.message ?? null) : null,
  }
}

/** Ce que l'onglet Banque tient de la caisse pour juger un mouvement : absente, pas lue en entier, ou la caisse rejouée. */
export type EtatDeLaCaisseDeBanque =
  | { etat: 'absente' }
  | { etat: 'pas_lue'; motif: string }
  | { etat: 'lue'; caisse: EtatDeLaCaisse }

/** Les entrées que l'onglet Banque a lues, chacune avec son état de lecture. */
export interface EntreesDeLaCaisseDeBanque {
  dossierId: string
  /** La caisse (ses opérations), telle que `lireLaCaisse` l'a rendue, ou nulle tant qu'elle n'est pas revenue. */
  caisse: CaisseLue | null
  /** La reprise : lue en entier ou non, avec son dossier. */
  ouvertures: { dossierId: string; lignes: readonly ANouveau[]; complete: boolean; motif: string | null } | null
  /** Le relevé ENTIER de l'onglet : son motif quand il n'a pas pu être lu jusqu'au bout. */
  releve: readonly MouvementClasse[]
  releveIncomplet: string | null
  /** Les espèces des factures : `null` pour un dossier qui n'a pas basculé ; sinon ce que les ventes lues en rendent. */
  especes: EspecesDesFactures
  modele: ModeleComptable
}

/**
 * La caisse que l'onglet Banque juge, ou ce qui l'en empêche. Drapeau baissé (la table n'est pas en base) : `absente`, et rien
 * de plus ne se calcule. Sinon, tout doit être lu en entier ET venir de CE dossier — la caisse, la reprise, le relevé, les espèces
 * des factures — : une seule entrée manquante, et la fiche ne classe rien sur la caisse (« une lecture partielle ne commande
 * aucune écriture »).
 */
export function caisseDeBanque(e: EntreesDeLaCaisseDeBanque): EtatDeLaCaisseDeBanque {
  const operations = operationsDeCaisseDuDossier(e.caisse, e.dossierId)
  if (operations.etat === 'absente') return { etat: 'absente' }
  if (operations.etat === 'en_attente') return { etat: 'pas_lue', motif: 'la caisse du dossier n’est pas encore lue' }
  if (operations.etat === 'incomplete') return { etat: 'pas_lue', motif: operations.motif }
  if (e.ouvertures === null || e.ouvertures.dossierId !== e.dossierId) return { etat: 'pas_lue', motif: 'la reprise du dossier n’est pas encore lue' }
  if (!e.ouvertures.complete) return { etat: 'pas_lue', motif: `la reprise du dossier : ${e.ouvertures.motif ?? 'lecture incomplète'}` }
  if (e.releveIncomplet) return { etat: 'pas_lue', motif: `le relevé : ${e.releveIncomplet}` }
  if (e.especes.etat === 'incomplete') return { etat: 'pas_lue', motif: `les espèces des factures : ${e.especes.motif}` }
  return {
    etat: 'lue',
    // Sans les pièces payées : la fiche d'un mouvement juge les SOLDES de la caisse, que l'ensemble du jour d'une recette ne
    // change pas — elle ne saisit aucune recette.
    caisse: etatDeLaCaisseLu(e.modele, {
      operations: operations.operations, ouvertures: e.ouvertures.lignes, mouvements: e.releve, especes: e.especes, piecesPayees: [],
    }),
  }
}

/**
 * La reprise et le relevé que l'onglet Banque a lus, tels que « le dossier tient-il une caisse ? » les reçoit (la relecture du
 * 31/10/2026) : le compte de la caisse DU PLAN ; la reprise de CE dossier lue en entier, sinon nulle ; le relevé lu en entier,
 * sinon nul. Les mêmes entrées que `caisseDeBanque` : les lots et la fiche jugent la même caisse.
 */
export function repriseEtReleveDeBanque(
  e: Pick<EntreesDeLaCaisseDeBanque, 'dossierId' | 'ouvertures' | 'releve' | 'releveIncomplet' | 'modele'>,
): RepriseEtReleveDeLaCaisse {
  return {
    compteCaisse: e.modele.plan.caisse,
    ouvertures: e.ouvertures !== null && e.ouvertures.dossierId === e.dossierId && e.ouvertures.complete ? e.ouvertures.lignes : null,
    mouvements: e.releveIncomplet ? null : e.releve,
  }
}

