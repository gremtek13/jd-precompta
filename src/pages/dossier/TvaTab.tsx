import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import ChampNombre from '../../components/ChampNombre'
import { MONTANT_POSITIF, MONTANT_SIGNE, nombreAffichable, nombreEnSaisie, refusDesSaisies, type ReglesDeSaisie } from '../../lib/saisieDecimale'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { estOuvert } from '../../lib/modulesDuCabinet'
import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { LIGNE_ECRITE_ET_SA_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import { lireTout } from '../../lib/lectureComplete'
import { messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { anneeDe, aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { useDateDuJourProposee } from '../../lib/jourDeParis'
import {
  calculerCa3,
  comparerDeclarations,
  creditReporte,
  declarationPrecedente,
  dePeriode,
  dernierePeriodeClose,
  libellePeriode,
  LIGNES_CA3,
  periodesDeLAnnee,
  type CasesCa3,
  type DonneesTva,
  type LigneAffichee,
  type MotifNonPlacee,
} from '../../lib/declarationTva'
import {
  arrondiDeLaLiquidation,
  declarationDeLaCa3,
  ecritureDeLaLiquidation,
  parametresEnregistrement,
  phraseDuPaiement,
  phraseDuRemboursement,
  refusEnregistrement,
  remboursementSousLeSeuil,
  type EcrituresDesVentesDeLaCa3,
  seSaisitALaMain,
  seuilRemboursement,
  suiviDesDeclarations,
  type DemandeDeDeclaration,
  type SuiviDeDeclaration,
} from '../../lib/liquidationTva'
import { libelleCompteTenu } from '../../lib/comptes'
import type { PlanComptable } from '../../lib/planComptable'
import { etatsDesVentesFacturees } from '../../lib/ecrituresVentesFactureesEcran'
import { lireLesEcrituresDesVentes, type LectureDesEcrituresDeVente } from '../../lib/ecrituresVentesFactureesLecture'
import { estFigee } from '../../lib/validationExercice'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { partsDuReleve, type PartDuReleve } from '../../lib/partsDuReleve'
import { paiementsDesPieces } from '../../lib/rattachement'
import { horsTaxeEtTva, libelleTaux } from '../../lib/tvaDuReleve'
import { declarationDuNonRedevable } from '../../lib/statutTva'
import { lectureDuDossier, lireLesVentesFacturees, type LectureVentesFacturees } from '../../lib/ventesFactureesLecture'
import { lireLaCaisse, type LectureDeLaCaisse } from '../../lib/caisseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import { libelleDeLaRecette, motifDeLaCaisse, recettesDeCaisseDuDossier, recettesPourLesMoteurs } from '../../lib/recettesDeCaisse'
import type { ExigibiliteVenteFacturee } from '../../lib/ventesFacturees'
import type {
  ANouveau, ArticleExoneration, Categorie, DeclarationTva, LigneBancaire, ModeComptable, PeriodiciteTva, Piece, ReglementGroupe,
  StatutTva, VentilationBancaire,
} from '../../lib/types'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import BrouillonBanner from '../../components/BrouillonBanner'
import StatutTvaCard, { FacturationElectroniqueCard, type ModificationStatutTva } from './StatutTvaCard'
import SeuilsPropresDeLaFranchise from './SeuilsPropresDeLaFranchise'
import { NATURES_ET_SEUILS_PROPRES_PREVUS } from '../../lib/franchiseParNature'
import EreportingCard from './EreportingCard'
import { accorderLeGroupe, forme } from '../../lib/pluriel'
import { partsPersonnellesPourLesMoteurs } from '../../lib/partsPersonnellesDesMoteurs'

// LA DÉCLARATION DE TVA (CA3), PRÉPARÉE CASE PAR CASE — ligne 28 de la feuille de route, étape 1.
//
// Le calcul vit dans lib/declarationTva.ts ; cet écran en montre le résultat, dit ce qu'il a écarté,
// et enregistre ce qui a été déposé. La transmission elle-même (un partenaire EDI) est l'étape 2 : en
// attendant, les cases se reportent à la main dans l'espace professionnel.
//
// C'est AUSSI ici que les déclarations déposées s'enregistrent et se comparent. Une déclaration se compare au
// calcul de SA période, avec la même règle que celle qui l'a préparée.
//
// ENREGISTRÉE, ELLE LIQUIDE LA TVA DE SA PÉRIODE (ligne 26.8, lib/liquidationTva.ts) : la base l'écrit avec son
// écriture de liquidation dans une transaction (`enregistrer_declaration_tva`) — la TVA collectée et déductible
// soldée au centime, ce qui se paie au 445510, le crédit au 445670, le remboursement demandé au 445830, l'arrondi à
// l'euro au 658000 ou au 758000. L'écran la montre avant le clic, et dit ce que la base refuserait. Une période
// antérieure à l'ouverture d'un dossier repris se saisit à la main, sans liquidation : sa TVA est dans les
// à-nouveaux. Le paiement d'une déclaration se rapproche dans Banque ; l'historique dit ce qui en reste dû.
//
// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b2 ; lib/ventesFactureesLecture.ts) : une facture SOURCE de sa
// vente compte dans la CA3 par ses exigibilités, et son exemplaire ne compte plus. Lues tout ou rien à côté des autres
// entrées, et gardées AVEC le dossier qui les a demandées : tant qu'elles ne sont pas revenues entières pour ce dossier,
// ni CA3, ni enregistrement, ni comparaison des déclarations déposées. LEURS ÉCRITURES (étape VF4c3) : pour un dossier qui a
// basculé, l'onglet lit aussi, ensemble, les sources de ces écritures et le brouillon entier
// (lib/ecrituresVentesFactureesLecture.ts, `lireLesEcrituresDesVentes`), et en tire l'état de chaque source
// (lib/ecrituresVentesFactureesEcran.ts) ; la déclaration d'une période ne s'enregistre que quand celles de ses ventes
// facturées sont à jour (lib/liquidationTva.ts, `refusDesVentesFacturees`), dit avant le clic. Elles se lisent dans la même
// relecture que le reste : tant qu'elles ne sont pas revenues, l'onglet attend tout.

interface Props {
  dossierId: string
  // Le plan comptable du dossier (lib/planComptable.ts) : la liquidation d'une déclaration se compose à ses comptes, et
  // ce que l'écran en dit les nomme.
  plan: PlanComptable
  assujettiTva: boolean
  // Le statut de TVA du dossier, qui fait foi — `assujettiTva` en est déduit (lib/statutTva.ts). Il se règle ici.
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
  // La case du numéro de TVA d'un dossier en franchise ou exonéré, et le SIRET dont il se calcule.
  numeroTvaAttribue: boolean
  siret: string | null
  /** La dénomination du dossier (« Identité du dossier »), telle quelle : la raison sociale du fichier d'e-reporting (E6-Q5). */
  denomination?: string | null
  onStatutUpdated: (modification: ModificationStatutTva) => void
  periodicite: PeriodiciteTva
  surDebits: boolean
  onRegimeUpdated: (modification: { tva_periodicite?: PeriodiciteTva; tva_sur_debits?: boolean; updated_at?: string }) => void
  /**
   * La version du dossier lu (`updated_at`, tenue par la base, VERS-Q1), que les gestes de cet onglet sur `dossiers` retiennent
   * (VERS-Q2) ; la page la remplace par celle que chaque écriture rend. Sans valeur par défaut.
   */
  versionDuDossier: string
  /** Relit la ligne du dossier, quand un geste qui retenait sa version n'a rien écrit : changée depuis, ou refusée. */
  onDossierARelire: () => void | Promise<void>
  // Le modèle comptable du dossier : les écritures d'une vente facturée se composent selon lui. Sans valeur par défaut.
  modeComptable: ModeComptable
  // Le réglage du dossier (`ventes_par_les_factures`) : basculé, ses factures sont la source de leur vente, et la
  // liquidation attend leurs écritures. Sans valeur par défaut.
  ventesParLesFactures: boolean
}

const LIBELLE_NON_PLACEE: Record<MotifNonPlacee, string> = {
  non_rapprochee: 'aucun paiement rapproché',
  sans_date: 'sans date',
}

const CADRES: { cadre: LigneAffichee['cadre']; titre: string }[] = [
  { cadre: 'operations', titre: 'Montant des opérations réalisées (cadre A)' },
  { cadre: 'brute', titre: 'TVA brute' },
  { cadre: 'deductible', titre: 'TVA déductible' },
  { cadre: 'solde', titre: 'TVA due ou crédit' },
]
// Les totaux se montrent toujours, même nuls ; le reste seulement quand il porte un montant : une
// liste de zéros à recopier cache les deux ou trois cases qui comptent.
const TOUJOURS_AFFICHEES = new Set(['16', '23', '28', '32'])

const nomPiece = (p: Piece) => p.tiers ?? p.nom_fichier
const pourcentage = (part: number) => `${Math.round(part * 100)} %`
// Une recette du relevé se reconnaît à sa catégorie et au libellé du mouvement.
const nomRecette = (p: PartDuReleve) => `${p.libelle} — ${p.ligne.libelle}`
// Une vente facturée se reconnaît à son numéro et à son client.
const nomDeLaFacture = (v: { numero: string | null; tiers: string }) => `${v.numero ?? 'sans numéro'} (${v.tiers})`
const ORIGINE_EXIGIBILITE: Record<ExigibiliteVenteFacturee['origine'], string> = {
  encaissement: 'encaissement',
  livraison: 'livraison',
  facture: 'facture (option pour les débits)',
  avoir: 'avoir',
}
const tauxEnClair = (taux: number) => `${String(taux).replace('.', ',')} %`

interface Lu {
  // Le dossier pour lequel ces lignes ont été lues : celles d'un autre dossier ne valent jamais pour celui qui est ouvert.
  dossierId: string
  pieces: Piece[]
  lignesBancaires: LigneBancaire[]
  // Les parts des virements qui règlent PLUSIEURS pièces (lib/reglementGroupe.ts) : chacune rend sa pièce
  // exigible ou déductible à la date du virement, pour sa part.
  reglements: ReglementGroupe[]
  pieceIdsImmobilisees: ReadonlySet<string>
  declarations: DeclarationTva[]
  // Ce qui range les RECETTES DU RELEVÉ — encaissées sans facture, affectées ou ventilées
  // (lib/tvaDuReleve.ts) : leurs catégories, et les parts des mouvements ventilés.
  categories: Categorie[]
  ventilations: VentilationBancaire[]
  // La date des à-nouveaux d'un dossier repris : une période qui la précède se saisit à la main.
  ouverture: string | null
  // Le motif de chaque lecture restée incomplète, nul quand elle est entière.
  lectures: {
    pieces: string | null; lignes: string | null; reglements: string | null; immobilisations: string | null; declarations: string | null
    categories: string | null; ventilations: string | null; ouverture: string | null
  }
}

// Lues par tranches (voir lib/lectureComplete.ts) : une déclaration bâtie sur une partie des pièces ou
// des paiements a exactement l'air d'une déclaration juste.
async function lireDonnees(dossierId: string): Promise<Lu> {
  const [
    lecturePieces, lectureLignes, lectureReglements, lectureImmobilisations, lectureDeclarations, lectureCategories, lectureVentilations,
    lectureOuverture,
  ] = await Promise.all([
    lireTout<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Tous les RAPPROCHÉS, et non plus ceux qui portent une pièce : un virement qui règle plusieurs
    // pièces n'en porte aucune — ses pièces sont dans ses parts, et ce filtre l'aurait écarté en silence.
    lireTout<LigneBancaire>((debut, fin) =>
      supabase.from('lignes_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'rapprochee').order('id').range(debut, fin),
    ),
    lireTout<ReglementGroupe>((debut, fin) =>
      supabase.from('reglements_groupes').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<{ piece_id: string | null; id: string }>((debut, fin) =>
      supabase.from('immobilisations').select('piece_id, id', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<DeclarationTva>((debut, fin) =>
      supabase.from('declarations_tva').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('periode_debut', { ascending: false }).order('id').range(debut, fin),
    ),
    // Les catégories du dossier ET celles du cabinet : c'est la classe de leur compte qui dit qu'un
    // mouvement affecté est une recette.
    lireTout<Categorie>((debut, fin) =>
      supabase.from('categories').select('*', { count: 'exact' })
        .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
    ),
    lireTout<VentilationBancaire>((debut, fin) =>
      supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // L'ouverture du dossier : une période qui la précède se saisit à la main, sa TVA étant dans les à-nouveaux.
    lireTout<Pick<ANouveau, 'id' | 'date'>>((debut, fin) =>
      supabase.from('a_nouveaux').select('id, date', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
    ),
  ])
  return {
    dossierId,
    pieces: lecturePieces.lignes,
    lignesBancaires: lectureLignes.lignes,
    reglements: lectureReglements.lignes,
    pieceIdsImmobilisees: new Set(lectureImmobilisations.lignes.map((i) => i.piece_id).filter((id): id is string => !!id)),
    declarations: lectureDeclarations.lignes,
    categories: lectureCategories.lignes,
    ventilations: lectureVentilations.lignes,
    ouverture: lectureOuverture.lignes[0]?.date ?? null,
    lectures: {
      pieces: lecturePieces.motif,
      lignes: lectureLignes.motif,
      reglements: lectureReglements.motif,
      immobilisations: lectureImmobilisations.motif,
      declarations: lectureDeclarations.motif,
      categories: lectureCategories.motif,
      ventilations: lectureVentilations.motif,
      ouverture: lectureOuverture.motif,
    },
  }
}

// Un montant saisi, lu par la règle de tout champ de nombre (lib/saisieDecimale.ts) ; nul quand le champ est vide ou
// illisible — et l'illisible retient l'enregistrement sous sa raison (`refusDesChampsTva`), jamais compté pour zéro.
function montantSaisi(texte: string, regles: ReglesDeSaisie): number | null {
  return nombreAffichable(texte, regles)
}

// Le crédit reporté (ligne 22) et le remboursement demandé (ligne 26) ne sont jamais négatifs (TVA-SIGNE-Q1 (A), 20/12/2026) :
// un signe moins se refuse dès le champ, sous lui, et le téléphone ouvre le pavé décimal. Seule la TVA nette d'une période
// saisie à la main reste signée (un crédit s'y écrit en négatif).
const REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT = MONTANT_POSITIF

// Ce que la déclaration fait payer et ce que le relevé en porte (`suiviDesDeclarations`), en une phrase.
// Les pastilles de l'historique : le texte vient du module, qui le partage avec la fiche d'un mouvement ; le ton est d'ici.
function etatDuPaiement(s: SuiviDeDeclaration<DeclarationTva, LigneBancaire>): { texte: string; classe: string } {
  const classe = s.etatPaiement === 'payee' ? 'badge-ok'
    : s.etatPaiement === 'payee_en_trop' ? 'badge-danger'
      : s.etatPaiement === 'rien_a_payer' ? 'badge-neutral' : 'badge-warning'
  return { texte: phraseDuPaiement(s), classe }
}

function etatDuRemboursement(s: SuiviDeDeclaration<DeclarationTva, LigneBancaire>): { texte: string; classe: string } | null {
  const texte = phraseDuRemboursement(s)
  if (texte === null) return null
  const classe = s.etatRemboursement === 'recu' ? 'badge-ok' : s.etatRemboursement === 'recu_en_trop' ? 'badge-danger' : 'badge-warning'
  return { texte, classe }
}

export default function TvaTab({
  dossierId, plan, assujettiTva, statutTva, articleExoneration, numeroTvaAttribue, siret, denomination = null, onStatutUpdated, periodicite, surDebits,
  onRegimeUpdated, versionDuDossier, onDossierARelire, modeComptable, ventesParLesFactures,
}: Props) {
  // Les exercices validés : une déclaration dont la période y tombe est figée avec eux, et ne s'y enregistre plus.
  // Les banques du dossier (MCB5) : la composition des ventes facturées écrit la jambe de banque au 512 du mouvement.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, plan)
  // LES MODULES DU CABINET (conception 56, § 1.5, OPT3) : l'onglet se monte toujours, le statut de TVA du dossier est du socle ;
  // la CA3 suit la tenue, l'e-reporting le module « Facture électronique » ; l'obligation de facture électronique est du socle
  // (OPT3-Q2 (A)). Les modules sont ceux du cabinet du dossier (OPT3-Q1 (A)). Le drapeau baissé : tout s'affiche comme hier.
  const { ouverts: modulesOuverts } = useModulesOuverts()
  const ca3Offerte = estOuvert('tenue', modulesOuverts)
  const ereportingOffert = estOuvert('facture_electronique', modulesOuverts)
  const { anneesValidees, frontiere } = useExercicesValides()
  // Nul tant que la première lecture n'est pas revenue : l'écran montre alors ses squelettes.
  const [lu, setLu] = useState<Lu | null>(null)
  // Les ventes facturées du dossier, lues tout ou rien (lib/ventesFactureesLecture.ts) : nulles tant qu'elles ne sont pas
  // revenues.
  const [lectureVentes, setLectureVentes] = useState<LectureVentesFacturees | null>(null)
  // Les écritures des ventes facturées d'un dossier qui a basculé, avec le brouillon entier, lues ensemble (étape VF4c3) :
  // nulles tant qu'elles ne sont pas revenues, et jamais lues pour un dossier qui n'a pas basculé.
  const [lectureEcrituresVentes, setLectureEcrituresVentes] = useState<LectureDesEcrituresDeVente | null>(null)
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3a ; lib/caisseLecture.ts) : ses recettes en espèces comptent à leur date et à
  // leur taux. Nulle tant qu'elle n'est pas revenue ; le drapeau baissé, rien n'est lu (la caisse absente, qui ne change
  // rien). Lue en partie : ni CA3, ni enregistrement, ni comparaison, et l'écran le dit.
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisse | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [erreurRegime, setErreurRegime] = useState<string | null>(null)
  // La période choisie, AVEC la périodicité pour laquelle elle l'a été : passer de trimestrielle à
  // mensuelle ramène à la dernière période close de la nouvelle périodicité au lieu de garder un
  // indice qui désignerait un tout autre intervalle.
  const [choix, setChoix] = useState<{ periodicite: PeriodiciteTva; annee: number; index: number } | null>(null)
  // Saisies propres à une période (crédit reporté, remboursement demandé, TVA nette d'une période saisie à la
  // main), clées par son début : changer de période repart de ce que le calcul propose pour elle.
  const [saisieCredit, setSaisieCredit] = useState<Record<string, string>>({})
  const [saisieRemboursement, setSaisieRemboursement] = useState<Record<string, string>>({})
  const [saisieMontant, setSaisieMontant] = useState<Record<string, string>>({})
  // La date de dépôt proposée SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts) : l'onglet reste monté des jours
  // durant, et un onglet ouvert le 31 décembre enregistrait la déclaration de janvier datée du 31 décembre.
  const [dateDepot, setDateDepot] = useDateDuJourProposee()
  const [ecritureEnCours, setEcritureEnCours] = useState(false)
  // Verrou d'exécution : un `useRef`, jamais un état React — deux clics du même rendu enregistreraient deux fois la
  // même déclaration (voir CLAUDE.md, « un verrou d'exécution »). UN seul pour l'enregistrement et le retrait : ils
  // écrivent la même table, et l'un pendant l'autre partirait d'une liste que l'autre est en train de changer.
  const ecriture = useRef(false)
  // Le statut de TVA ou le régime de la CA3 vient d'être changé dans cet onglet : la carte de l'e-reporting dit alors que le
  // régime se reconfirme à partir du jour du changement (étape e5c ; hypothèse E5-Q2).
  const [statutChange, setStatutChange] = useState(false)

  // LA DERNIÈRE LECTURE DEMANDÉE ÉCRIT SEULE : une lecture plus lente — celle d'un dossier quitté, ou celle d'avant un
  // enregistrement — ne remplace pas, en arrivant après, celle qui l'a suivie. Le numéro se prend avant la première attente :
  // un dossier changé relance une lecture, qui l'avance.
  const derniereLecture = useRef(0)

  // `bascule` : le réglage du dossier lu, passé par l'appelant — un dossier qui n'a pas basculé ne lit pas ses écritures.
  async function lire(dossier: string, bascule: boolean) {
    const demande = ++derniereLecture.current
    // `lireLesVentesFacturees` ne rejette jamais : refusée ou partielle, elle revient « incomplète », avec son motif.
    // `lireLesEcrituresDesVentes` non plus.
    // `lireLaCaisse` non plus, et le drapeau baissé, elle ne touche pas au réseau.
    const [donnees, ventes, ecrituresVentes, caisse] = await Promise.all([
      lireDonnees(dossier), lireLesVentesFacturees(dossier),
      bascule ? lireLesEcrituresDesVentes(dossier) : Promise.resolve(null),
      lireLaCaisse(dossier),
    ])
    if (demande !== derniereLecture.current) return
    setLu(donnees)
    setLectureVentes(ventes)
    setLectureEcrituresVentes(ecrituresVentes)
    setLectureCaisse(caisse)
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptes()
  }

  useEffect(() => {
    if (!assujettiTva) return
    void lire(dossierId, ventesParLesFactures)
    // Un dossier qui bascule relit ses écritures.
  }, [dossierId, assujettiTva, ventesParLesFactures])

  // Après une écriture : l'écran garde ses chiffres pendant la relecture, puis les remplace.
  async function recharger() {
    await lire(dossierId, ventesParLesFactures)
  }

  // Le verrou du régime, posé avant le premier `await` et relâché dans un `finally` : la mise à jour retient la version du dossier
  // (VERS-Q2), et un second changement parti avant le retour du premier — de la même version — serait refusé par la base après
  // que le premier l'a changée. Les deux listes se grisent le temps de l'écriture (`regimeEnCours`).
  const ecritureRegime = useRef(false)
  const [regimeEnCours, setRegimeEnCours] = useState(false)
  // LE RÉGIME À VÉRIFIER (relecture adverse de « créer un dossier et le régler », 12/12/2026). Une connexion coupée perd la réponse
  // de la mise à jour, pas forcément la mise à jour : la base a peut-être écrit le nouveau régime. Rétablir l'ancien l'affirmait,
  // garder le nouveau aussi. L'écran ne dit plus ni l'un ni l'autre (les deux listes « à vérifier », grisées), demande la relecture
  // du dossier à la page, et retient la CA3, son enregistrement et les cartes qui lisent le régime jusqu'à ce qu'elle revienne. Le
  // retour se reconnaît aux valeurs du dossier : `attendu` est ce que la page tient depuis le geste (le régime choisi, la version
  // d'avant) ; relu, l'un des trois a changé — la version si la base a écrit, le régime sinon. Une relecture ratée, la page ne se
  // montre plus (son identité illisible) : aucun geste ne part d'un régime que personne n'a relu.
  const [regimeARelire, setRegimeARelire] = useState<{
    attendu: { periodicite: PeriodiciteTva; surDebits: boolean; version: string }
    choisi: { periodicite: PeriodiciteTva; surDebits: boolean }
  } | null>(null)
  const regimeAVerifier = regimeARelire !== null

  useEffect(() => {
    if (regimeARelire === null) return
    const { attendu, choisi } = regimeARelire
    if (periodicite === attendu.periodicite && surDebits === attendu.surDebits && versionDuDossier === attendu.version) return
    const enregistre = versionDuDossier !== attendu.version && periodicite === choisi.periodicite && surDebits === choisi.surDebits
    setRegimeARelire(null)
    if (enregistre) setStatutChange(true)
    setErreurRegime(enregistre
      ? 'La réponse s’était perdue : le dossier relu porte le régime choisi, il est enregistré.'
      : 'La réponse s’était perdue : le dossier relu ne porte pas le régime choisi, qui n’a pas été enregistré. Recommencez si besoin.')
  }, [regimeARelire, periodicite, surDebits, versionDuDossier])

  async function changerRegime(modification: { tva_periodicite?: PeriodiciteTva; tva_sur_debits?: boolean }) {
    if (ecritureRegime.current || regimeAVerifier) return
    ecritureRegime.current = true
    setRegimeEnCours(true)
    const avant = { tva_periodicite: periodicite, tva_sur_debits: surDebits }
    // Ce que la page tient une fois le geste posé (optimiste) : le régime choisi, la version d'avant.
    const choisi = { periodicite: modification.tva_periodicite ?? periodicite, surDebits: modification.tva_sur_debits ?? surDebits }
    // Une coupure : ni l'ancien régime ni le nouveau, le dossier relu (voir `regimeARelire`).
    const issueInconnue = () => {
      setRegimeARelire({ attendu: { ...choisi, version: versionDuDossier }, choisi })
      setErreurRegime('La connexion à internet s’est coupée avant la réponse : le régime de TVA a peut-être été enregistré. Il est à vérifier : le dossier se relit, et la CA3 attend qu’il revienne.')
      onDossierARelire()
    }
    setErreurRegime(null)
    onRegimeUpdated(modification) // optimiste, annulé si l'enregistrement échoue
    try {
      // Le régime tel que lu se retient, et la ligne rendue se lit (audit du 28/11/2026) : réglé depuis un autre onglet, il était
      // remplacé sans un mot ; une mise à jour que la base n'applique pas ne lève rien, et l'écran le croyait enregistré.
      // VERS-Q2 : la version du dossier se retient aussi, et celle que la base rend se garde — le changement suivant part d'elle.
      const { data: regle, error } = await retenirLaVersionLue(
        supabase.from('dossiers').update(modification).eq('id', dossierId), { ...avant, updated_at: versionDuDossier },
        colonnesRetenues('dossiers', Object.keys(modification)),
      ).select(LIGNE_ECRITE_ET_SA_VERSION).maybeSingle()
      if (error && estUneCoupureDuReseau(error)) {
        issueInconnue()
        return
      }
      if (error || !regle) {
        onRegimeUpdated(avant)
        setErreurRegime(error
          ? messageErreur(error, "Le régime de TVA n'a pas pu être enregistré.")
          : 'Le régime de TVA n’a pas été enregistré : le dossier a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. Il est relu : recommencez.')
        if (!error) onDossierARelire()
        return
      }
      const version = versionRendue(regle)
      if (version !== null) onRegimeUpdated({ ...modification, updated_at: version })
      // Écrit, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      else onDossierARelire()
      setStatutChange(true)
    } catch (err) {
      if (estUneCoupureDuReseau(err)) {
        issueInconnue()
        return
      }
      onRegimeUpdated(avant)
      setErreurRegime(messageErreur(err, "Le régime de TVA n'a pas pu être enregistré."))
    } finally {
      ecritureRegime.current = false
      setRegimeEnCours(false)
    }
  }

  // La case « profession à seuils propres » (TVA4-Q1 (A)) suit la carte du statut, derrière NATURES_ET_SEUILS_PROPRES_PREVUS :
  // baissé, elle ne rend ni ne lit rien.
  const statut = (
    <>
    <StatutTvaCard
      dossierId={dossierId}
      statut={statutTva}
      article={articleExoneration}
      numeroTvaAttribue={numeroTvaAttribue}
      siret={siret}
      versionDuDossier={versionDuDossier}
      onDossierARelire={onDossierARelire}
      onStatutUpdated={(modification) => {
        setStatutChange(true)
        onStatutUpdated(modification)
      }}
    />
    <SeuilsPropresDeLaFranchise dossierId={dossierId} statut={statutTva} prevus={NATURES_ET_SEUILS_PROPRES_PREVUS} />
    </>
  )
  // L'information sur l'obligation de facture électronique est du SOCLE (OPT3-Q2 (A), 19/11/2026) : elle dit ce que le statut fait
  // devoir au dossier, quel que soit le logiciel qui l'émettra ; seule la carte de l'e-reporting (sa déclaration, son fichier)
  // reste sous le module « Facture électronique ».
  const facturationElectronique = (
    <FacturationElectroniqueCard statut={statutTva} article={articleExoneration} periodicite={periodicite} surDebits={surDebits} />
  )
  // La carte de l'e-reporting vit dans les DEUX branches : un dossier exonéré ou en franchise y est tenu de ses achats à
  // l'étranger comme un redevable (étape e1).
  // Fermée, la carte dit son module et qui l'ouvre (NEUF-Q2 (A), components/AvisDuModuleFerme.tsx).
  const ereporting = ereportingOffert ? (
    <EreportingCard
      dossierId={dossierId} statutChange={statutChange} denomination={denomination}
      dossier={{
        id: dossierId, siret, statut_tva: statutTva, article_exoneration: articleExoneration, numero_tva_attribue: numeroTvaAttribue,
        tva_periodicite: periodicite, tva_sur_debits: surDebits,
      }}
    />
  ) : (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>E-reporting</h3>
      <AvisDuModuleFerme quoi="La déclaration d’e-reporting" module="facture_electronique" cadre="dossier" />
    </div>
  )

  if (!assujettiTva) {
    return (
      <>
        {statut}
        {/* Ni « pas de déclaration » sans réserve : un franchisé ou un exonéré qui achète un service à l'étranger en
            doit la TVA (lib/statutTva.ts, `declarationDuNonRedevable`), et l'onglet ne prépare pas cette déclaration. */}
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Déclaration de TVA</h3>
          <p className="muted" style={{ marginBottom: 0 }}>{declarationDuNonRedevable(statutTva)}</p>
        </div>
        {facturationElectronique}
        {ereporting}
      </>
    )
  }

  // La CA3 hors des modules du cabinet du dossier : le statut, et ce qui le dit — le module et qui l'ouvre (NEUF-Q2 (A)).
  if (!ca3Offerte) {
    return (
      <>
        {statut}
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Déclaration de TVA</h3>
          <AvisDuModuleFerme quoi="La préparation de la CA3" module="tenue" cadre="dossier" />
        </div>
        {facturationElectronique}
        {ereporting}
      </>
    )
  }

  // Les lignes lues pour CE dossier, ou rien : celles d'un dossier quitté ne valent pas pour celui qui est ouvert.
  const luDuDossier = lu?.dossierId === dossierId ? lu : null
  const loading = luDuDossier === null
  // La lecture des ventes facturées de CE dossier, ou rien ; lue entière, ses ventes, sinon nulles et le motif.
  const lectureVentesDuDossier = lectureDuDossier(lectureVentes, dossierId)
  const ventesFacturees = lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.ventes : null
  // Et ce que les virements mixtes paient de leurs exemplaires (étape VF5h), lu avec elles : la TVA d'une telle pièce est
  // exigible au paiement que ce virement fait. Sans elles, aucune CA3 ne se calcule.
  const encaissees = lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.encaissees : []
  const ventesIncompletes = lectureVentesDuDossier?.etat === 'incomplete' ? lectureVentesDuDossier.motif : null
  // LES RECETTES DE CAISSE de CE dossier (étape C3a), résolues sur ses catégories : absentes, elles ne changent rien ; pas
  // encore revenues, l'onglet attend ; lues en partie, aucune CA3 — une déclaration sans la TVA d'une recette en espèces
  // serait plausible, fausse et déposée.
  const etatDeLaCaisse = recettesDeCaisseDuDossier(lectureCaisse, dossierId, luDuDossier?.categories ?? [], assujettiTva)
  const caisse = recettesPourLesMoteurs(etatDeLaCaisse)
  const caisseIncomplete = motifDeLaCaisse(etatDeLaCaisse)
  // Tant que l'une ou l'autre n'est pas revenue, l'onglet attend : ni CA3, ni enregistrement, ni comparaison.
  const enAttente = loading || lectureVentesDuDossier === null || etatDeLaCaisse.etat === 'en_attente'
  const pieces = luDuDossier?.pieces ?? []
  const lignesBancaires = luDuDossier?.lignesBancaires ?? []
  const declarations = luDuDossier?.declarations ?? []
  const ouverture = luDuDossier?.ouverture ?? null
  const lectures = luDuDossier?.lectures ?? {
    pieces: null, lignes: null, reglements: null, immobilisations: null, declarations: null, categories: null, ventilations: null,
    ouverture: null,
  }
  const periodeParDefaut = dernierePeriodeClose(aujourdHuiAParis(), periodicite)
  const selection = choix && choix.periodicite === periodicite
    ? choix
    : {
        periodicite,
        annee: anneeDe(periodeParDefaut.debut),
        index: periodesDeLAnnee(anneeDe(periodeParDefaut.debut), periodicite).findIndex((p) => p.debut === periodeParDefaut.debut),
      }
  const periodes = periodesDeLAnnee(selection.annee, periodicite)
  const periode = periodes[selection.index]
  // L'année qui précède l'ouverture d'un dossier repris est proposée : la déclaration de son dernier trimestre se
  // paie le plus souvent après la reprise, et se saisit donc ici pour que son paiement se rapproche.
  const anneesProposees = [...new Set([
    selection.annee,
    anneeDe(aujourdHuiAParis()),
    ...(ouverture ? [anneeDe(ouverture) - 1] : []),
    ...declarations.map((d) => anneeDe(d.periode_debut)),
    ...pieces.map((p) => p.date_piece).filter((d): d is string => !!d).map(anneeDe),
    ...lignesBancaires.map((l) => anneeDe(l.date)),
    // Et une année qui n'a que des exigibilités de factures sources : un acompte, une livraison.
    ...(ventesFacturees?.exigibilites ?? []).map((e) => anneeDe(e.date)),
  ])].sort((a, b) => b - a)

  // Sans les ventes facturées du dossier lues en entier, AUCUNE CA3 : une déclaration sans elles serait plausible, fausse et
  // déposée, et le moteur n'a pas de valeur par défaut à leur donner.
  // Ni sans sa caisse, lue en entier ou absente.
  // Ni sans la part personnelle des pièces (conception 64) : sans la colonne, le drapeau levé, une TVA personnelle se déduirait.
  const partsPersonnelles = partsPersonnellesPourLesMoteurs(pieces)
  const donnees: DonneesTva | null = ventesFacturees === null || caisse === null || partsPersonnelles === null ? null : {
    pieces,
    // Les paiements de pièces par la caisse (étape C9a) rendent la TVA d'une pièce exigible ou déductible à leur date, selon
    // le régime : aucun tant que la migration n'est pas en base ; nuls, la caisse ne l'est pas non plus, et aucune CA3.
    paiements: paiementsDesPieces(lignesBancaires, luDuDossier?.reglements ?? [], encaissees,
      paiementsParLaCaisseDuDossier(lectureCaisse, dossierId) ?? []),
    pieceIdsImmobilisees: luDuDossier?.pieceIdsImmobilisees ?? new Set(),
    releve: partsDuReleve(lignesBancaires, luDuDossier?.categories ?? [], luDuDossier?.ventilations ?? [], assujettiTva),
    ventesFacturees,
    caisse, partsPersonnelles,
  }
  // Une période antérieure à l'ouverture d'un dossier repris se saisit à la main : sa TVA est dans les à-nouveaux,
  // et le calcul n'a rien à en dire.
  const aLaMain = seSaisitALaMain(periode, ouverture)
  const precedente = declarationPrecedente(declarations, periode.debut)
  const creditPropose = precedente ? creditReporte(precedente) : 0
  // Le crédit proposé, à la virgule et sans le bruit du calcul en flottant (relecture du 18/12/2026) : 300,30 − 100,10 vaut
  // 200.20000000000002, que la règle du champ refusait (« 2 décimales au plus ») et qui retenait l'enregistrement d'un champ qu'on
  // n'a pas touché. Dix décimales gardent tout ce que la base porte ; au-delà du centime, le champ le dit encore.
  const creditTexte = saisieCredit[periode.debut] ?? nombreEnSaisie(Number(creditPropose.toFixed(10)))
  const creditLu = montantSaisi(creditTexte, REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT)
  const creditValide = creditLu !== null && creditLu >= 0
  const remboursementTexte = saisieRemboursement[periode.debut] ?? '0'
  const remboursementLu = montantSaisi(remboursementTexte, REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT)
  const ca3 = donnees === null ? null : calculerCa3(
    donnees, periode, surDebits, creditValide ? creditLu : 0, remboursementLu !== null && remboursementLu > 0 ? remboursementLu : 0,
  )
  const montantTexte = saisieMontant[periode.debut] ?? ''
  const dejaDeposees = declarations.filter((d) => d.periode_debut === periode.debut && d.periode_fin === periode.fin)
  // Le recalcul des déclarations déposées lit les ventes facturées comme la CA3 qu'il refait : sans elles, aucun.
  const comparees = donnees === null ? [] : comparerDeclarations(declarations, donnees, surDebits)
  const suivis = suiviDesDeclarations(declarations, lignesBancaires)

  // CE QUE L'ENREGISTREMENT ÉCRIRA, et ce que la base refuserait — dit avant le clic, dans son ordre
  // (`refusEnregistrement`). Une CA3 préparée s'enregistre telle qu'elle est ; une période saisie à la main porte les
  // trois montants tapés.
  // Sans crédit dans la période (ligne 25), le champ du remboursement n'est pas proposé : ce qu'il gardait d'une saisie
  // antérieure ne compte plus.
  // Rien à enregistrer tant que les ventes facturées ne sont pas revenues entières : ni CA3, ni saisie à la main.
  const demande: DemandeDeDeclaration | null = ca3 === null ? null : aLaMain
    ? { periode, ca3: null, remboursement: remboursementLu, tvaDeclaree: montantSaisi(montantTexte, MONTANT_SIGNE), credit: creditValide ? creditLu : null }
    : { periode, ca3, remboursement: ca3.cases.l25 > 0 ? remboursementLu : 0, tvaDeclaree: null, credit: null }
  // LES ÉCRITURES DES VENTES FACTURÉES, telles que la liquidation les attend (étape VF4c3) : pour un dossier qui a basculé,
  // l'état de chaque source, calculé sur les lectures de CE dossier, revenues en entier ; sinon ce qui manque, que le refus
  // dit. Le calcul est celui de la section « Ventes facturées » de l'onglet Écritures, sur les mêmes lectures.
  const lectureEcrituresDuDossier = lectureEcrituresVentes?.dossierId === dossierId ? lectureEcrituresVentes : null
  const ecrituresDesVentes: EcrituresDesVentesDeLaCa3 = !ventesParLesFactures ? { etat: 'sans_bascule' }
    : lectureEcrituresDuDossier === null ? { etat: 'en_attente' }
      : lectureEcrituresDuDossier.etat === 'incomplete' ? { etat: 'incomplete', motif: lectureEcrituresDuDossier.motif }
        : {
          etat: 'lue',
          etats: etatsDesVentesFacturees({
            sources: lectureEcrituresDuDossier.sources, brouillon: lectureEcrituresDuDossier.brouillon, mode: modeComptable, plan, banques,
            anneesValidees, ventesParLesFactures,
          }),
        }
  // Seuls les champs montrés se jugent (relecture du 18/12/2026) : sans crédit dans la période (ligne 25), le remboursement n'est pas
  // proposé et ce qu'il gardait ne compte plus — une saisie illisible qu'il gardait retenait l'enregistrement sous un champ absent.
  const remboursementMontre = aLaMain || (ca3 !== null && ca3.cases.l25 > 0)
  const refusDesChampsTva = refusDesSaisies([
    ['Crédit reporté', creditTexte, REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT],
    ...(remboursementMontre ? [['Remboursement demandé', remboursementTexte, REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT] as const] : []),
    ...(aLaMain ? [['TVA nette de la période', montantTexte, MONTANT_SIGNE] as const] : []),
  ])
  const refus = demande === null ? null : refusEnregistrement(demande, {
    assujettiTva, aujourdhui: aujourdHuiAParis(), declarations, ouverture, anneesValidees, ventesFacturees: ecrituresDesVentes,
  })
  const liquidee = aLaMain || ca3 === null ? null : declarationDeLaCa3(ca3, periode)
  const liquidation = liquidee ? ecritureDeLaLiquidation(liquidee, plan) : []
  const arrondi = liquidee ? arrondiDeLaLiquidation(liquidee) : 0
  // Le remboursement que la déclaration demandera : borné au crédit de la période pour une CA3 préparée.
  const remboursementDemande = aLaMain ? (remboursementLu ?? 0) : (ca3?.cases.l26 ?? 0)
  const piecesHorsDeLaDeclaration = ca3 === null ? 0
    : ca3.ecartees.length + ca3.releveEcartees.length + ca3.caisseEcartees.length + ca3.aValider.length

  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE : la déclaration proposée vient d'un calcul qui ne voit qu'une
  // partie des pièces, le crédit proposé d'un historique qui peut en manquer une, et l'ouverture décide de ce qui se
  // saisit à la main.
  const lectureIncomplete = lectures.pieces ?? lectures.lignes ?? lectures.reglements ?? lectures.immobilisations ?? lectures.declarations
    ?? lectures.categories ?? lectures.ventilations ?? lectures.ouverture

  async function enregistrer() {
    if (ecriture.current || regimeAVerifier || lectureIncomplete || !creditValide || refusDesChampsTva || refus || demande === null) return
    ecriture.current = true
    setEcritureEnCours(true)
    setErreur(null)
    try {
      const { error } = await supabase.rpc('enregistrer_declaration_tva', parametresEnregistrement(dossierId, demande, dateDepot || null, plan))
      if (error) throw error
      // Les montants saisis pour cette période ont servi : la prochaine visite repart du calcul.
      const oublier = (s: Record<string, string>) => {
        const copie = { ...s }
        delete copie[periode.debut]
        return copie
      }
      setSaisieMontant(oublier)
      setSaisieRemboursement(oublier)
      // Le verrou tient jusqu'à la relecture : relâché avant, un second clic enregistrerait la même
      // déclaration une seconde fois, la mention « déjà déposée » n'étant pas encore revenue.
      await recharger()
    } catch (err) {
      // Partie sans réponse (relecture adverse de la Clôture et de la TVA, 12/12/2026), la déclaration et sa liquidation ont pu
      // s'écrire : « n'a pas pu » serait faux, et le bouton resterait offert sur une période peut-être déjà déclarée. L'onglet se
      // relit sous le verrou.
      const coupe = gesteDuCabinetCoupe(err, 'la déclaration est peut-être enregistrée, avec sa liquidation')
      setErreur(coupe ?? messageErreur(err, "La déclaration n'a pas pu être enregistrée."))
      if (coupe) await recharger()
    } finally {
      ecriture.current = false
      setEcritureEnCours(false)
    }
  }

  async function retirer(d: DeclarationTva) {
    if (ecriture.current) return
    const libelle = libellePeriode(d.periode_debut, d.periode_fin)
    const paiements = suivis.find((s) => s.declaration.id === d.id)?.mouvements.length ?? 0
    // Ce qui part avec elle, nommé : sa liquidation, les mouvements qui la paient — dont le nombre ne se dit que d'un
    // relevé lu en entier, une lecture partielle pouvant en manquer un — et le crédit qu'elle reporte.
    const consequences = [
      ...(d.cases ? ['son écriture de liquidation part avec elle'] : []),
      ...(lectures.lignes
        ? ['les mouvements qui la paient, s’il y en a, retournent à traiter sans leur écriture']
        : paiements > 0 ? [`${accorderLeGroupe(paiements, 'mouvement[s] qui la [paie|paient] [retourne|retournent] à traiter sans leur écriture')}`] : []),
      'le crédit qu’elle reporte ne sera plus proposé sur la déclaration suivante',
    ]
    const phrase = consequences.length > 1
      ? `${consequences.slice(0, -1).join(', ')} et ${consequences[consequences.length - 1]}`
      : consequences[0]
    if (!window.confirm(`Retirer la déclaration ${dePeriode(libelle)} ? ${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`)) return
    ecriture.current = true
    setEcritureEnCours(true)
    setErreur(null)
    try {
      const { error } = await supabase.rpc('retirer_declaration_tva', { p_declaration_id: d.id })
      if (error) throw error
      await recharger()
    } catch (err) {
      const coupe = gesteDuCabinetCoupe(err, 'la déclaration est peut-être retirée, avec sa liquidation')
      setErreur(coupe ?? messageErreur(err, "La déclaration n'a pas pu être retirée."))
      if (coupe) await recharger()
    } finally {
      ecriture.current = false
      setEcritureEnCours(false)
    }
  }

  const lignesAffichees = (cadre: LigneAffichee['cadre'], cases: CasesCa3) =>
    LIGNES_CA3.filter((l) => l.cadre === cadre && (TOUJOURS_AFFICHEES.has(l.ligne) || cases[l.montant] !== 0))

  const champCredit = (
    <div className="field">
      <label htmlFor="tva-credit">Crédit reporté de la déclaration précédente (ligne 22)</label>
      <ChampNombre
        id="tva-credit"
        regles={REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT}
        value={creditTexte}
        onChange={(e) => setSaisieCredit((s) => ({ ...s, [periode.debut]: e.target.value }))}
        style={{ width: 140 }}
      />
    </div>
  )
  const noteCredit = (
    <>
      <p className="muted" style={{ marginTop: 4 }}>
        {precedente
          ? `Repris de la déclaration ${dePeriode(libellePeriode(precedente.periode_debut, precedente.periode_fin))}, sa ligne 27.`
          : 'Aucune déclaration enregistrée pour la période précédente : si elle reportait un crédit (sa ligne 27), saisissez-le ici.'}
      </p>
      {refusDesChampsTva !== null
        ? <p className="error-text">{refusDesChampsTva}</p>
        : !creditValide && <p className="error-text">Le crédit reporté doit être un montant positif ou nul.</p>}
    </>
  )
  const champRemboursement = (
    <div className="field">
      <label htmlFor="tva-remboursement">Remboursement demandé (ligne 26)</label>
      <ChampNombre
        id="tva-remboursement"
        regles={REGLES_DU_CREDIT_ET_DU_REMBOURSEMENT}
        value={remboursementTexte}
        onChange={(e) => setSaisieRemboursement((s) => ({ ...s, [periode.debut]: e.target.value }))}
        style={{ width: 140 }}
      />
    </div>
  )
  const champDate = (
    <div className="field">
      <label htmlFor="tva-date-depot">Déposée le</label>
      <input id="tva-date-depot" type="date" value={dateDepot} onChange={(e) => setDateDepot(e.target.value)} />
    </div>
  )
  const boutonEnregistrer = (libelle: string) => (
    <button
      className="btn btn-primary btn-sm"
      onClick={enregistrer}
      disabled={ecritureEnCours || !!lectureIncomplete || !creditValide || refusDesChampsTva !== null || refus !== null || demande === null}
    >
      {ecritureEnCours ? 'Enregistrement…' : libelle}
    </button>
  )
  const suiteEnregistrement = (
    <>
      {remboursementSousLeSeuil(periode.fin, remboursementDemande) && (
        <p className="muted" style={{ color: 'var(--color-danger)' }}>
          Un remboursement de crédit n’est accordé qu’à partir de {formatMoney(seuilRemboursement(periode.fin))}
          {periode.fin.slice(5) === '12-31' ? ' au titre du 31 décembre' : ' en cours d’année (150\u00a0€ au titre du 31 décembre)'} :
          l’administration peut refuser celui-ci, qui reste alors à reporter.
        </p>
      )}
      {lectureIncomplete && (
        <p className="error-text">
          Enregistrement suspendu : une lecture est incomplète, donc la déclaration et le crédit proposés
          peuvent être faux. Rechargez la page.
        </p>
      )}
      {!lectureIncomplete && refus && <p className="error-text">{refus}</p>}
      {erreur && <p className="error-text">{erreur}</p>}
    </>
  )

  return (
    <>
      <BrouillonBanner />

      <BandeauLecturePartielle
        quoi="Les justificatifs"
        accord="lus"
        motif={lectures.pieces}
        consequence="La déclaration ci-dessous porte sur une partie d’entre eux : ne la déposez pas en l’état."
      />
      <BandeauLecturePartielle
        quoi="Les paiements rapprochés"
        accord="lus"
        motif={lectures.lignes ?? lectures.reglements}
        consequence="Une pièce dont le paiement n’a pas été lu ne compte dans aucune période, et ce qui reste à payer d’une déclaration peut être faux."
      />
      <BandeauLecturePartielle
        quoi="Les immobilisations"
        motif={lectures.immobilisations}
        consequence="La TVA d’un bien immobilisé peut figurer en ligne 20 au lieu de 19."
      />
      <BandeauLecturePartielle
        quoi="Les déclarations déposées"
        motif={lectures.declarations}
        consequence="Le crédit à reporter proposé et l’historique ci-dessous peuvent en manquer une."
      />
      <BandeauLecturePartielle
        quoi="Les catégories et les parts ventilées"
        accord="lues"
        motif={lectures.categories ?? lectures.ventilations}
        consequence="Une recette encaissée sans facture, affectée ou ventilée depuis le relevé, peut manquer à la déclaration."
      />
      <BandeauLecturePartielle
        quoi="La caisse du dossier"
        accord="lue"
        motif={caisseIncomplete}
        consequence="Aucune déclaration ne se prépare ni ne s’enregistre sans elle : une recette en espèces y manquerait. Rechargez la page."
      />
      <BandeauLecturePartielle
        quoi="L’ouverture du dossier"
        accord="lue"
        motif={lectures.ouverture}
        consequence="Une période antérieure à la reprise du dossier se saisit à la main : sans l’ouverture, l’écran ne sait pas lesquelles."
      />

      {statut}

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Régime de TVA</h3>
        <div className="field-row aligne-bas">
          <div className="field">
            <label htmlFor="tva-periodicite">Déclaration CA3</label>
            <select
              id="tva-periodicite"
              value={regimeAVerifier ? '' : periodicite}
              disabled={regimeEnCours || regimeAVerifier}
              onChange={(e) => changerRegime({ tva_periodicite: e.target.value as PeriodiciteTva })}
            >
              {regimeAVerifier && <option value="" disabled>À vérifier</option>}
              <option value="trimestrielle">Trimestrielle</option>
              <option value="mensuelle">Mensuelle</option>
            </select>
          </div>
          <div className="field champ-a-son-texte">
            <label htmlFor="tva-exigibilite">TVA des recettes due</label>
            <select
              id="tva-exigibilite"
              value={regimeAVerifier ? '' : surDebits ? 'debits' : 'encaissements'}
              disabled={regimeEnCours || regimeAVerifier}
              onChange={(e) => changerRegime({ tva_sur_debits: e.target.value === 'debits' })}
            >
              {regimeAVerifier && <option value="" disabled>À vérifier</option>}
              <option value="encaissements">À l’encaissement (prestations de services)</option>
              <option value="debits">Sur les débits (option)</option>
            </select>
          </div>
        </div>
        {erreurRegime && <p className="error-text">{erreurRegime}</p>}
        <p className="muted" style={{ marginBottom: 0 }}>
          Une recette compte à la date de son encaissement, c’est-à-dire du mouvement bancaire rapproché
          — ou à la date de sa facture sur option pour les débits. Une recette encaissée sans facture,
          affectée ou ventilée depuis le relevé, compte à la date du mouvement, au taux choisi en
          l’affectant. Une facture émise dans l’application, source de sa vente, suit le régime qu’elle a
          figé à sa validation, quel que soit ce choix aujourd’hui. Un achat compte à la date de son paiement ;
          une note de frais, payée hors du compte professionnel, à sa date. À partir du 1er janvier 2027 le régime simplifié disparaît :
          la CA3 devient trimestrielle, mensuelle sur demande.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="field-row aligne-bas">
          <div className="field">
            <label htmlFor="tva-annee">Année</label>
            <select
              id="tva-annee"
              value={selection.annee}
              onChange={(e) => setChoix({ periodicite, annee: Number(e.target.value), index: Math.min(selection.index, periodes.length - 1) })}
            >
              {anneesProposees.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tva-periode">Période</label>
            <select
              id="tva-periode"
              value={selection.index}
              onChange={(e) => setChoix({ periodicite, annee: selection.annee, index: Number(e.target.value) })}
            >
              {periodes.map((p, i) => <option key={p.debut} value={i}>{p.libelle}</option>)}
            </select>
          </div>
        </div>

        {regimeAVerifier ? (
          // Le régime n'est pas relu : la période proposée et l'exigibilité en dépendent. Ni cases, ni enregistrement.
          <p className="muted" style={{ marginTop: 16 }}>
            Le régime de TVA est à vérifier : la CA3 ne se calcule ni ne s’enregistre tant que le dossier n’est pas relu.
          </p>
        ) : enAttente ? (
          <div style={{ marginTop: 16 }} aria-busy="true">
            <div className="skeleton skeleton-ligne" style={{ width: '60%' }} />
            <div className="skeleton skeleton-ligne" style={{ width: '40%' }} />
            <div className="skeleton skeleton-ligne" style={{ width: '50%' }} />
          </div>
        ) : ca3 === null && caisseIncomplete !== null ? (
          // La caisse de ce dossier n'est pas revenue entière (étape C3a) : rien ne se calcule, et rien ne s'offre — le
          // bandeau du haut de l'onglet le dit.
          <p className="muted" style={{ marginTop: 16 }}>
            La CA3 ne se calcule pas sans la caisse du dossier : ni ses cases, ni son enregistrement, ni la comparaison des
            déclarations déposées ne s’affichent.
          </p>
        ) : ca3 === null ? (
          // Les ventes facturées de ce dossier ne sont pas revenues entières : rien ne se calcule, et rien ne s'offre.
          <div style={{ marginTop: 16 }}>
            <BandeauLecturePartielle
              quoi="Les ventes facturées du dossier"
              accord="lues"
              motif={ventesIncompletes}
              consequence={
                'La CA3 ne se calcule pas sans elles : ni ses cases, ni son enregistrement, ni la comparaison des déclarations '
                + 'déposées ne s’affichent. Rechargez la page.'
              }
            />
          </div>
        ) : aLaMain ? (
          <>
            <h3 style={{ marginBottom: 4 }}>Déclaration {dePeriode(periode.libelle)}</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Cette période précède l’ouverture du dossier ({formatDate(ouverture)}) : sa TVA est dans les
              à-nouveaux, au {plan.tva_a_decaisser} ou au {plan.credit_tva_a_reporter}. Sa déclaration se saisit telle qu’elle a été déposée, sans
              liquidation : elle sert à rapprocher son paiement ou son remboursement dans Banque, et à reporter
              son crédit sur la déclaration suivante.
            </p>

            {dejaDeposees.map((d) => (
              <p key={d.id} className="muted">
                <span className="badge badge-neutral">déjà déposée</span>{' '}
                Une déclaration est enregistrée pour cette période
                {d.date_declaration ? `, déposée le ${formatDate(d.date_declaration)}` : ''} : TVA nette
                de {formatMoney(d.tva_declaree)}.
              </p>
            ))}

            <div className="field-row aligne-bas" style={{ marginTop: 16 }}>
              <div className="field">
                <label htmlFor="tva-montant">TVA nette de la période (ligne 16 moins lignes 19 à 21)</label>
                <ChampNombre
                  id="tva-montant"
                  regles={MONTANT_SIGNE}
                  value={montantTexte}
                  onChange={(e) => setSaisieMontant((s) => ({ ...s, [periode.debut]: e.target.value }))}
                  style={{ width: 140 }}
                />
              </div>
              {champCredit}
              {champRemboursement}
              {champDate}
              {boutonEnregistrer('Enregistrer la déclaration')}
            </div>
            {noteCredit}
            {suiteEnregistrement}
          </>
        ) : (
          <>
            <h3 style={{ marginBottom: 4 }}>CA3 — {periode.libelle}</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Du {formatDate(periode.debut)} au {formatDate(periode.fin)}. Montants en euros, arrondis ligne
              par ligne à l’euro le plus proche, comme l’exige la notice.
            </p>

            {dejaDeposees.map((d) => (
              <p key={d.id} className="muted">
                <span className="badge badge-neutral">déjà déposée</span>{' '}
                Une déclaration est enregistrée pour cette période
                {d.date_declaration ? `, déposée le ${formatDate(d.date_declaration)}` : ''} : TVA nette
                de {formatMoney(d.tva_declaree)}.
              </p>
            ))}

            {ca3.neant && lectureIncomplete ? (
              // Le vide est une affirmation (relecture adverse du 12/12/2026) : sur une lecture partielle, « néant » dirait de la
              // période ce que la lecture ne prouve pas — le bandeau du haut dit laquelle manque.
              <p className="error-text">
                Aucune case ne porte de montant dans ce qui a pu être lu : une lecture est incomplète, ce n’est pas une
                déclaration « néant ». Rechargez la page.
              </p>
            ) : ca3.neant ? (
              <p><strong>Déclaration « néant »</strong> : aucune case à remplir (cochez la case néant, 0010).</p>
            ) : (
              // Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, la colonne du montant — ce qu'on
              // reporte sur le formulaire — sortait de la vue de quelques pixels. La carte a sa marge : les fiches n'ont pas de jeu.
              <div className="table-scroll tableau-adaptable">
                <table className="table-empilable-etroite table-empilable-sans-jeu">
                  <thead>
                    <tr><th>Ligne</th><th>Libellé</th><th>Code</th><th>Base hors taxe</th><th>Montant</th></tr>
                  </thead>
                  <tbody>
                    {CADRES.map(({ cadre, titre }) => {
                      const lignes = lignesAffichees(cadre, ca3.cases)
                      if (lignes.length === 0) return null
                      return [
                        <tr key={`titre-${cadre}`}><td colSpan={5}><strong>{titre}</strong></td></tr>,
                        ...lignes.map((l) => (
                          <tr key={l.ligne}>
                            <td data-libelle="Ligne">{l.ligne}</td>
                            <td data-libelle="Libellé">{l.libelle}</td>
                            <td data-libelle="Code" className="muted">{l.code}</td>
                            <td data-libelle="Base hors taxe">{l.base ? formatMoney(ca3.cases[l.base]) : ''}</td>
                            <td data-libelle="Montant"><strong>{formatMoney(ca3.cases[l.montant])}</strong></td>
                          </tr>
                        )),
                      ]
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="field-row aligne-bas" style={{ marginTop: 16 }}>
              {champCredit}
              {ca3.cases.l25 > 0 && champRemboursement}
            </div>
            {noteCredit}
            {ca3.cases.l25 > 0 && (
              <p className="muted" style={{ marginTop: 4 }}>
                La période se solde par un crédit de {formatMoney(ca3.cases.l25)} (ligne 25). Ce dont vous
                demandez le remboursement (formulaire 3519, en euros entiers) ne se reporte pas : le Trésor le
                rembourse, et son virement se rapproche de la déclaration dans Banque.
              </p>
            )}

            {ca3.ecartees.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p className="error-text" style={{ marginBottom: 6 }}>
                  {accorderLeGroupe(ca3.ecartees.length, 'pièce[s] de la période [n’est|ne sont] pas dans les cases ci-dessus')} : on ne sait pas{' '}
                  {ca3.ecartees.length === 1 ? 'la' : 'les'} y placer sans deviner. {ca3.ecartees.length === 1 ? 'Corrigez-la' : 'Corrigez-les'} dans Justificatifs, ou reportez-les à la main.
                </p>
                {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026), comme les deux tableaux d'écartées qui suivent et celui des
                    pièces non rattachées : « Pourquoi » — une phrase — est la colonne qui dit quoi corriger, et elle passait derrière
                    un défilement latéral. La carte a sa marge : les fiches n'ont pas de jeu. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Date</th><th>Pièce</th><th>HT</th><th>TVA</th><th>Pourquoi</th></tr></thead>
                    <tbody>
                      {ca3.ecartees.map((e) => (
                        <tr key={e.piece.id}>
                          <td data-libelle="Date">{formatDate(e.piece.date_piece)}</td>
                          <td data-libelle="Pièce">{nomPiece(e.piece)}{e.part < 1 ? ` (part payée : ${pourcentage(e.part)})` : ''}</td>
                          <td data-libelle="HT">{formatMoney(e.piece.montant_ht)}</td>
                          <td data-libelle="TVA">{formatMoney(e.piece.montant_tva)}</td>
                          <td data-libelle="Pourquoi">{e.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {ca3.releveEcartees.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p className="error-text" style={{ marginBottom: 6 }}>
                  {accorderLeGroupe(ca3.releveEcartees.length, 'recette[s] du relevé encaissée[s] dans la période [n’est|ne sont] pas dans les')}{' '}
                  cases ci-dessus. {ca3.releveEcartees.length === 1 ? 'Corrigez-la' : 'Corrigez-les'} dans Banque, ou {ca3.releveEcartees.length === 1 ? 'reportez-la' : 'reportez-les'} à la main.
                </p>
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Date</th><th>Recette</th><th>Montant</th><th>Pourquoi</th></tr></thead>
                    <tbody>
                      {ca3.releveEcartees.map((e, i) => (
                        <tr key={`${e.part.ligne.id}-${i}`}>
                          <td data-libelle="Date">{formatDate(e.part.ligne.date)}</td>
                          <td data-libelle="Recette">{nomRecette(e.part)}</td>
                          <td data-libelle="Montant">{formatMoney(e.part.montantReleve)}</td>
                          <td data-libelle="Pourquoi">{e.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {ca3.caisseEcartees.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p className="error-text" style={{ marginBottom: 6 }}>
                  {accorderLeGroupe(ca3.caisseEcartees.length, 'recette[s] de caisse de la période [n’est|ne sont] pas dans les cases ci-dessus')}.{' '}
                  {ca3.caisseEcartees.length === 1 ? 'Reprenez-la' : 'Reprenez-les'} dans la caisse, ou {ca3.caisseEcartees.length === 1 ? 'reportez-la' : 'reportez-les'} à la main.
                </p>
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Date</th><th>Recette</th><th>Montant</th><th>Pourquoi</th></tr></thead>
                    <tbody>
                      {ca3.caisseEcartees.map((e) => (
                        <tr key={e.recette.operationId}>
                          <td data-libelle="Date">{formatDate(e.recette.date)}</td>
                          <td data-libelle="Recette">{libelleDeLaRecette(e.recette)}</td>
                          <td data-libelle="Montant">{formatMoney(e.recette.centimes / 100)}</td>
                          <td data-libelle="Pourquoi">{e.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {ca3.exigibilitesEcartees.length > 0 && (
              <p className="error-text">
                {accorderLeGroupe(ca3.exigibilitesEcartees.length, 'vente[s] facturée[s] de la période [n’est|ne sont] pas dans les cases ci-dessus')},
                faute de ligne certaine pour {forme(ca3.exigibilitesEcartees.length, 'son', 'leur')} taux — {ca3.exigibilitesEcartees.length === 1 ? 'reportez-la' : 'reportez-les'} à la main :{' '}
                {ca3.exigibilitesEcartees.map(({ exigibilite: e, detail }) =>
                  `${nomDeLaFacture(e)} à ${tauxEnClair(e.taux)}, ${formatMoney(e.baseCentimes / 100)} hors taxe et ${formatMoney(e.tvaCentimes / 100)} de TVA (${detail})`).join(' ; ')}.
              </p>
            )}

            {ca3.ventesFactureesEcartees.length > 0 && (
              <p className="error-text">
                Ventes facturées que la CA3 ne compte pas ({ca3.ventesFactureesEcartees.length}) :{' '}
                {ca3.ventesFactureesEcartees.map((v) => `${nomDeLaFacture(v)} — ${v.detail}`).join(' ; ')}.
              </p>
            )}

            {ca3.exemplairesDeFacturesSources.length > 0 && (
              <p className="muted">
                Exemplaires d’une facture source, que la CA3 ne compte pas — la vente l’est par sa facture
                ({ca3.exemplairesDeFacturesSources.length}) : {ca3.exemplairesDeFacturesSources.map(nomPiece).join(', ')}.
              </p>
            )}

            {ca3.aValider.length > 0 && (
              <p className="error-text">
                {accorderLeGroupe(ca3.aValider.length, 'pièce[s] encore à valider [tombe|tombent] dans cette période et [n’est|ne sont] pas')}{' '}
                {forme(ca3.aValider.length, 'comptée', 'comptées')} : {ca3.aValider.map(nomPiece).join(', ')}. {ca3.aValider.length === 1 ? 'Validez-la' : 'Validez-les'} avant de déposer.
              </p>
            )}

            {ca3.cases.E2 > 0 && (
              <p className="muted" style={{ color: 'var(--color-danger)' }}>
                Une partie des recettes n’est pas taxée (ligne E2). Si elle relève d’une activité exonérée,
                la TVA des dépenses communes n’est déductible qu’en partie (coefficient de déduction), ce
                que ce calcul n’applique pas.
              </p>
            )}

            {ca3.achatsEnDeviseSansTva.length > 0 && (
              <p className="muted" style={{ color: 'var(--color-danger)' }}>
                {accorderLeGroupe(ca3.achatsEnDeviseSansTva.length, 'achat[s] en devise sans TVA [est payé|sont payés] dans la période')}{' '}
                ({ca3.achatsEnDeviseSansTva.map(nomPiece).join(', ')}). S’il s’agit de services achetés à un
                fournisseur établi hors de France, la TVA est à autoliquider (ligne A3), ce que ce calcul ne
                fait pas.
              </p>
            )}

            {ca3.nonPlacees.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>
                  {accorderLeGroupe(ca3.nonPlacees.length, 'pièce[s] [n’est|ne sont] rattachée[s] à aucun paiement')} : {forme(ca3.nonPlacees.length, 'elle ne compte', 'elles ne comptent')} dans
                  aucune déclaration tant qu’on ne les rapproche pas
                </summary>
                <p className="muted">
                  Une recette encaissée en espèces, ou réglée avec d’autres par un seul virement, n’est
                  rattachée à aucun mouvement : elle se reporte à la main. Un achat payé hors du compte
                  professionnel se classe en note de frais, qui compte à sa date.
                </p>
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Date</th><th>Pièce</th><th>TTC</th><th>TVA</th><th>Pourquoi</th></tr></thead>
                    <tbody>
                      {ca3.nonPlacees.map(({ piece, motif }) => (
                        <tr key={piece.id}>
                          <td data-libelle="Date">{formatDate(piece.date_piece)}</td>
                          <td data-libelle="Pièce">{nomPiece(piece)}</td>
                          <td data-libelle="TTC">{formatMoney(piece.montant_ttc)}</td>
                          <td data-libelle="TVA">{formatMoney(piece.montant_tva)}</td>
                          <td data-libelle="Pourquoi">{LIBELLE_NON_PLACEE[motif]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            {ca3.retenues.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>{accorderLeGroupe(ca3.retenues.length, 'pièce[s] retenue[s]')}, ligne par ligne</summary>
                {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, la TVA — et le HT de quelques
                    pixels — sortaient de la vue. La carte a sa marge : les fiches n'ont pas de jeu. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Ligne</th><th>Date</th><th>Pièce</th><th>Part</th><th>HT</th><th>TVA</th></tr></thead>
                    <tbody>
                      {ca3.retenues.map((r) => (
                        <tr key={r.piece.id}>
                          <td data-libelle="Ligne">{r.ligne}</td>
                          <td data-libelle="Date">{formatDate(r.piece.date_piece)}</td>
                          <td data-libelle="Pièce">{nomPiece(r.piece)}</td>
                          <td data-libelle="Part">{pourcentage(r.part)}</td>
                          <td data-libelle="HT">{formatMoney(r.piece.montant_ht)}</td>
                          <td data-libelle="TVA">{formatMoney(r.piece.montant_tva)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            {ca3.releveRetenues.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>{accorderLeGroupe(ca3.releveRetenues.length, 'recette[s] du relevé retenue[s]')}, ligne par ligne</summary>
                {/* Repliée en fiches, comme les pièces retenues plus haut. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Ligne</th><th>Date</th><th>Recette</th><th>Taux</th><th>HT</th><th>TVA</th></tr></thead>
                    <tbody>
                      {ca3.releveRetenues.map((r, i) => {
                        const { ht, tva } = horsTaxeEtTva(r.part.montantReleve, r.part.taux)
                        return (
                          <tr key={`${r.part.ligne.id}-${i}`}>
                            <td data-libelle="Ligne">{r.ligne}</td>
                            <td data-libelle="Date">{formatDate(r.part.ligne.date)}</td>
                            <td data-libelle="Recette">{nomRecette(r.part)}</td>
                            <td data-libelle="Taux">{r.part.taux == null ? '' : libelleTaux(r.part.taux)}</td>
                            <td data-libelle="HT">{formatMoney(r.part.montantReleve < 0 ? -ht : ht)}</td>
                            <td data-libelle="TVA">{formatMoney(r.part.montantReleve < 0 ? -tva : tva)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            {ca3.caisseRetenues.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>{accorderLeGroupe(ca3.caisseRetenues.length, 'recette[s] de caisse retenue[s]')}, ligne par ligne</summary>
                {/* Repliée en fiches, comme les recettes du relevé. Des espèces rendues se lisent en négatif. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Ligne</th><th>Date</th><th>Recette</th><th>Taux</th><th>HT</th><th>TVA</th></tr></thead>
                    <tbody>
                      {ca3.caisseRetenues.map(({ recette: r, ligne }) => (
                        <tr key={r.operationId}>
                          <td data-libelle="Ligne">{ligne}</td>
                          <td data-libelle="Date">{formatDate(r.date)}</td>
                          <td data-libelle="Recette">{libelleDeLaRecette(r)}</td>
                          <td data-libelle="Taux">{r.taux == null ? '' : libelleTaux(r.taux)}</td>
                          <td data-libelle="HT">{formatMoney(r.htCentimes / 100)}</td>
                          <td data-libelle="TVA">{formatMoney(r.tvaCentimes / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            {ca3.exigibilitesRetenues.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>{accorderLeGroupe(ca3.exigibilitesRetenues.length, 'vente[s] facturée[s] retenue[s]')}, ligne par ligne</summary>
                {/* Repliée en fiches, comme les pièces retenues plus haut. Une régularisation se lit en négatif. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite table-empilable-sans-jeu">
                    <thead><tr><th>Ligne</th><th>Date</th><th>Facture</th><th>Exigible à</th><th>Taux</th><th>HT</th><th>TVA</th></tr></thead>
                    <tbody>
                      {ca3.exigibilitesRetenues.map(({ exigibilite: e, ligne }, i) => (
                        <tr key={`${e.factureId}-${e.encaissementId ?? e.avoirId ?? e.origine}-${e.taux}-${i}`}>
                          <td data-libelle="Ligne">{ligne}</td>
                          <td data-libelle="Date">{formatDate(e.date)}</td>
                          <td data-libelle="Facture">{nomDeLaFacture(e)}</td>
                          <td data-libelle="Exigible à">{ORIGINE_EXIGIBILITE[e.origine]}</td>
                          <td data-libelle="Taux">{tauxEnClair(e.taux)}</td>
                          <td data-libelle="HT">{formatMoney(e.baseCentimes / 100)}</td>
                          <td data-libelle="TVA">{formatMoney(e.tvaCentimes / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            <details style={{ marginTop: 12 }}>
              <summary>Ce que ce calcul ne fait pas</summary>
              <ul className="muted">
                <li>L’autoliquidation : services achetés à un fournisseur établi hors de France (lignes A3, B2 et B4).</li>
                <li>Le coefficient de déduction d’une activité en partie exonérée.</li>
                <li>
                  Les exclusions du droit à déduction : véhicule de tourisme et son entretien, part du carburant
                  qui n’est pas déductible, cadeaux au-delà de 73&nbsp;€ TTC, logement.
                </li>
                <li>Les taux particuliers : 2,1 %, la Corse (le 10 % d’un dossier corse est porté ici en 9B).</li>
                <li>Le formulaire 3519 qui accompagne une demande de remboursement (ligne 26) : il se dépose à part.</li>
                <li>Les taxes assimilées (ligne 29, annexe 3310-A).</li>
                <li>La régularisation d’une période déjà déposée (lignes 5B et 2C).</li>
                <li>
                  Les factures émises dans l’application qui ne sont pas sources de leur vente : une recette n’est
                  comptée que si son justificatif est dans Justificatifs, ou si son encaissement est affecté ou
                  ventilé depuis le relevé, comme pour la 2035.
                </li>
                <li>
                  L’enregistrement d’une période qui compte une facture source de sa vente à un taux qu’aucune ligne
                  ne range (2,1 %, la Corse, l’outre-mer) : son écriture porte sa TVA au compte de la TVA collectée,
                  et aucune ligne de cette déclaration ne peut la solder.
                </li>
                <li>La dernière CA12 (régime simplifié, exercice 2026), à déposer au plus tard le 4 mai 2027.</li>
              </ul>
            </details>

            <h3 style={{ marginTop: 24 }}>Enregistrer la déclaration déposée</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Une fois la CA3 déposée, enregistrez-la telle qu’elle est ci-dessus : elle liquide la TVA de la
              période au brouillon par l’écriture ci-dessous, propose son crédit à la déclaration suivante, et
              son paiement se rapproche ensuite dans Banque. Elle permet aussi de voir, plus tard, qu’une pièce
              de la période a changé depuis.
            </p>
            <div className="table-scroll">
              <table>
                <caption className="muted" style={{ textAlign: 'left', captionSide: 'top' }}>
                  Écriture de liquidation, au {formatDate(periode.fin)}
                </caption>
                <thead><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
                <tbody>
                  {liquidation.length === 0 ? (
                    <tr><td colSpan={4} className="muted">
                      {lectureIncomplete
                        ? 'Aucune TVA à liquider dans ce qui a pu être lu : une lecture est incomplète.'
                        : 'Rien à liquider : la période ne porte aucune TVA.'}
                    </td></tr>
                  ) : liquidation.map((l) => (
                    <tr key={l.compte}>
                      <td>{l.compte}</td>
                      <td>{libelleCompteTenu(l.compte) ?? ''}</td>
                      <td>{l.sens === 'debit' ? formatMoney(l.montant) : ''}</td>
                      <td>{l.sens === 'credit' ? formatMoney(l.montant) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {arrondi !== 0 && (
              <p className="muted" style={{ marginTop: 4 }}>
                L’arrondi à l’euro des lignes de la CA3 fait {formatMoney(Math.abs(arrondi))}
                {arrondi > 0
                  ? ` de charge (${plan.arrondi_charge}), que la 2035 compte en frais divers de gestion.`
                  : ` de produit (${plan.arrondi_produit}), que la 2035 compte en gains divers.`}
              </p>
            )}
            {piecesHorsDeLaDeclaration > 0 && (
              <p className="muted" style={{ color: 'var(--color-danger)' }}>
                Les pièces écartées ou à valider ci-dessus ne sont pas dans la déclaration qui sera enregistrée :
                leur TVA restera aux comptes 4456 et 4457, et rien ne la soldera. Si vous les avez reportées à la
                main sur la déclaration déposée, corrigez-les avant de l’enregistrer.
              </p>
            )}
            <div className="field-row aligne-bas">
              {champDate}
              {boutonEnregistrer('Enregistrer comme déposée')}
            </div>
            {suiteEnregistrement}
          </>
        )}
      </div>

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : huit colonnes ne tiennent ni dans un téléphone ni, volet de droite
          ouvert, dans le panneau central — l'écart, l'état du paiement et le bouton « Retirer » passaient derrière un défilement
          latéral que rien n'annonce. `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        <h3 style={{ margin: 16 }}>Déclarations déposées</h3>
        {/* Pendant la première lecture, ni « Aucune déclaration » ni un tableau sans ligne — qui se lisait de même : les
            squelettes de la carte d'au-dessus. */}
        {enAttente ? (
          <div style={{ margin: 16 }} aria-busy="true">
            <div className="skeleton skeleton-ligne" style={{ width: '60%' }} />
            <div className="skeleton skeleton-ligne" style={{ width: '40%' }} />
          </div>
        ) : ventesIncompletes ? (
          // Le recalcul de chaque déclaration lit les ventes facturées : lues en partie, ni recalcul ni écart, et aucun geste.
          <p className="muted" style={{ margin: 16 }}>
            Les déclarations déposées ne se comparent pas au calcul sans les ventes facturées du dossier, qui n’ont pas pu être
            lues en entier : rechargez la page.
          </p>
        ) : caisseIncomplete !== null ? (
          // Et la caisse (étape C3a) : le recalcul compte ses recettes ; lue en partie, ni recalcul ni écart, et aucun geste.
          <p className="muted" style={{ margin: 16 }}>
            Les déclarations déposées ne se comparent pas au calcul sans la caisse du dossier, qui n’a pas pu être lue en
            entier : rechargez la page.
          </p>
        ) : declarations.length === 0 ? (
          <div className="empty-state">
            {lectures.declarations ? 'Les déclarations déposées n’ont pas pu être lues.' : 'Aucune déclaration enregistrée pour ce dossier.'}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <th>Période</th><th>Déposée le</th><th>Crédit reçu</th><th>TVA nette déposée</th><th>Recalculée aujourd’hui</th>
                  <th>Écart</th><th>Paiement</th><th></th>
                </tr>
              </thead>
              <tbody>
                {comparees.map(({ declaration: d, recalcul, ecart, enEcart }) => {
                  const suivi = suivis.find((s) => s.declaration.id === d.id)
                  const paiement = suivi ? etatDuPaiement(suivi) : null
                  const remboursement = suivi ? etatDuRemboursement(suivi) : null
                  const figee = estFigee(d.periode_fin, frontiere)
                  return (
                    <tr key={d.id}>
                      <td data-libelle="Période">{libellePeriode(d.periode_debut, d.periode_fin)}</td>
                      <td data-libelle="Déposée le">{d.date_declaration ? formatDate(d.date_declaration) : '—'}</td>
                      <td data-libelle="Crédit reçu">{formatMoney(d.credit_anterieur)}</td>
                      <td data-libelle="TVA nette déposée">{formatMoney(d.tva_declaree)}</td>
                      {d.cases ? (
                        <>
                          <td data-libelle="Recalculée aujourd’hui">{formatMoney(recalcul)}</td>
                          <td data-libelle="Écart">
                            {enEcart
                              ? <span className="badge badge-danger" title="Une pièce de la période a changé depuis le dépôt : à régulariser sur une déclaration suivante (ligne 5B si le calcul a augmenté, 2C s'il a baissé).">{formatMoney(ecart)}</span>
                              : <span className="badge badge-ok">aucun</span>}
                          </td>
                        </>
                      ) : (
                        <td colSpan={2} className="muted">saisie à la main, avant l’ouverture</td>
                      )}
                      <td data-libelle="Paiement">
                        {/* Sur un relevé lu en partie, ce qui reste dû serait faux : on ne le dit pas. Une `div` : repliée, la
                            cellule est une rangée flex, et chaque pastille y serait une pièce à part. */}
                        <div>
                          {lectures.lignes ? '—' : (
                            <>
                              {paiement && <span className={`badge ${paiement.classe}`}>{paiement.texte}</span>}
                              {remboursement && <> <span className={`badge ${remboursement.classe}`}>{remboursement.texte}</span></>}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="td-boutons">
                        {figee
                          ? <span className="badge badge-neutral" title="Sa période tombe dans un exercice validé : elle est figée avec lui.">figée</span>
                          : <button className="btn btn-danger btn-sm" onClick={() => retirer(d)} disabled={ecritureEnCours}>Retirer</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {regimeAVerifier ? (
        // Les deux cartes lisent le régime du dossier (la fréquence proposée, le régime d'e-reporting à confirmer) : elles
        // attendent qu'il soit relu.
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Facture électronique et e-reporting</h3>
          <p className="muted" style={{ marginBottom: 0 }}>Le régime de TVA est à vérifier : ces cartes reviennent une fois le dossier relu.</p>
        </div>
      ) : (
        <>
          {facturationElectronique}
          {ereporting}
        </>
      )}
    </>
  )
}
