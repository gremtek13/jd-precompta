import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { anneeDe, formatDate, formatMoney } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { correspondALaRecherche } from '../../lib/recherche'
import { calculerBalance } from '../../lib/ecritures'
import { calculerEvolutionMensuelle } from '../../lib/tableauPilotage'
import { banqueDesLecteurs } from '../../lib/banqueDuMouvement'
import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import type { ModeleComptable } from '../../lib/engagement'
import { messageErreur } from '../../lib/messageErreur'
import type { ANouveau, Categorie, EcritureBrouillon, LettrageManuel, Piece, SoldeReporte } from '../../lib/types'
import { etatDeLOuverture, ouvertureDeLExercice, type EtatDeLOuverture } from '../../lib/reportDesSoldes'
import {
  comptesDeTiers, comptesLettrables, etatsDesLettragesManuels, lettragesProposes, refusLettrageManuel,
  type EtatLettrageManuel,
} from '../../lib/lettrage'
import { useAnnee } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import type { DossierTab } from '../../components/DossierParcours'
import MonthlyBars from '../../components/widgets/MonthlyBars'
import ProgressRing from '../../components/widgets/ProgressRing'
import { pourcentageAffiche } from '../../lib/pourcentageAffiche'
import BarreRecherche from '../../components/BarreRecherche'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { lireTout } from '../../lib/lectureComplete'
import { lireLesSoldesReportes } from '../../lib/soldesReportesLecture'
import ComptesDeTiersCard from './ComptesDeTiersCard'
import { lireLesFacturesDesLignes } from '../../lib/lettragesLecture'
import { porteUneSourceDeVente, type FacturesDesLignes } from '../../lib/ventesFactureesDesExports'
import { useEcrituresLibres } from '../../lib/useEcrituresLibres'
import { ecrituresLibresPourLesMoteurs } from '../../lib/ecrituresLibresVue'
import { marquesDesEcrituresLibres } from '../../lib/ecrituresLibresDuDetail'
import { NumerosEntiers } from '../../components/NumerosEntiers'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { accorderLeGroupe } from '../../lib/pluriel'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'

// Aucune vente facturée à ranger : un dossier en trésorerie, ou dont le brouillon n'en porte aucune.
const SANS_FACTURE: FacturesDesLignes = { factures: [], encaissements: [] }

const NB_MOIS_EVOLUTION = 6

// Ce que l'écran dit de l'ouverture de l'exercice choisi (lib/reportDesSoldes.ts) : d'où viennent les soldes d'ouverture
// compris dans ses totaux, ou pourquoi il n'en a pas encore — décision du cabinet (ligne 34) : tant que l'exercice
// précédent n'est pas validé, le suivant n'a pas d'ouverture, et l'écran le dit, sans quoi ses comptes de bilan
// paraîtraient partir de zéro sans raison.
function phraseDeLOuverture(etat: EtatDeLOuverture, annee: number): string | null {
  switch (etat.type) {
    case 'reprise':
      return `Les à-nouveaux du ${formatDate(etat.date)}, repris de ${etat.source}, `
        + 'sont compris dans les totaux : ils ouvrent l’exercice comme les soldes de la balance reprise.'
    case 'report':
      return etat.lignes === 0
        ? `L’exercice ${etat.depuis} validé n’a rien reporté : tous ses comptes de bilan étaient soldés.`
        : `Les soldes reportés de l’exercice ${etat.depuis} validé sont compris dans les totaux : `
          + `ils ouvrent l’exercice ${annee} au ${formatDate(`${annee}-01-01`)}.`
    case 'en-attente':
      return `L’exercice ${annee} n’a pas encore d’ouverture : elle s’écrira à la validation de l’exercice ${etat.exercice} `
        + '(Clôture). Jusque-là, ses comptes de bilan partent de zéro dans cette balance.'
    case 'sans-objet':
      return null
  }
}

// Balance des comptes (anciennement "Statistiques", renommé pour dire ce que l'écran affiche
// réellement — voir audit ergonomie comparatif) — vue transversale sur tout le brouillon (voir
// EcrituresTab, qui ne montre le journal que ligne à ligne, pièce par pièce) : un compte par ligne,
// avec son nombre d'écritures et ses totaux débit/crédit, pour repérer d'un coup d'œil un solde
// anormal (une charge créditrice, un compte oublié...) sans dérouler tout le journal. Toujours
// calculée depuis le même brouillon que EcrituresTab, jamais une comptabilité tenue à part (voir
// BrouillonBanner ailleurs dans l'onglet Écritures — même statut ici, juste pas répété pour ne pas
// surcharger un onglet de lecture).
export default function StatistiquesTab({ dossierId, onNavigate, modele }: {
  dossierId: string
  onNavigate: (tab: DossierTab) => void
  // Le modèle du dossier. En engagement, l'écran porte en plus les comptes de tiers à une date (lib/lettrage.ts). Sans
  // valeur par défaut : oublié, un dossier en engagement perdrait sa balance âgée sans que rien le dise. Son plan (ligne
  // 43, conception § 2.4) : la tendance de trésorerie se lit au compte de SA banque, et les comptes de tiers sont les siens.
  modele: ModeleComptable
}) {
  const { mode: modeComptable, plan } = modele
  const [ecritures, setEcritures] = useState<EcritureBrouillon[]>([])
  const [categories, setCategories] = useState<Categorie[]>([])
  const [pieces, setPieces] = useState<Piece[]>([])
  // L'ouverture d'un dossier repris d'un autre logiciel (voir lib/aNouveaux.ts).
  const [aNouveaux, setANouveaux] = useState<ANouveau[]>([])
  // Les soldes REPORTÉS d'un exercice validé (ligne 34) : ils ouvrent l'exercice suivant, et sa balance les compte comme
  // la balance de l'exercice repris compte la reprise. Jamais toutes années confondues : ils reprennent les soldes des
  // écritures de l'exercice validé, que cette vue compte déjà.
  const [soldesReportes, setSoldesReportes] = useState<SoldeReporte[]>([])
  const [loading, setLoading] = useState(true)
  // Non nul quand le brouillon n'a pas pu être lu en entier — les totaux affichés portent alors sur une partie du
  // dossier (voir lib/lectureComplete.ts).
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // À part, parce que la conséquence n'est pas la même : les pièces ne servent qu'à l'avancement de l'année et, en
  // engagement, au nom des tiers. Elles étaient fondues dans le drapeau du brouillon, dont le bandeau disait alors que
  // les ÉCRITURES n'avaient pas pu être lues quand c'étaient les pièces.
  const [lecturePiecesIncomplete, setLecturePiecesIncomplete] = useState<string | null>(null)
  // À part, parce que la conséquence n'est pas la même : les catégories ne donnent que les LIBELLÉS
  // des comptes, aucun montant n'en dépend.
  const [lectureCategoriesIncomplete, setLectureCategoriesIncomplete] = useState<string | null>(null)
  // À part encore : ce n'est pas le brouillon qui manque, c'est l'ouverture — le bandeau doit dire
  // laquelle des deux on n'a pas pu lire.
  const [lectureANouveauxIncomplete, setLectureANouveauxIncomplete] = useState<string | null>(null)
  // À part encore : ce sont les soldes reportés qui manquent, et ils ne touchent que la balance d'un exercice qui suit
  // un exercice validé — pas les comptes de tiers, qui lisent tout le brouillon et la seule reprise.
  const [lectureReportesIncomplete, setLectureReportesIncomplete] = useState<string | null>(null)
  // Les lettrages faits à la main (ligne 32, seconde brique) : une facture et l'avoir qui la solde, sans mouvement
  // bancaire. Lus en partie, la carte des comptes de tiers ne conclut pas — une facture lettrée y paraîtrait ouverte.
  const [lettragesManuels, setLettragesManuels] = useState<LettrageManuel[]>([])
  const [lectureLettragesIncomplete, setLectureLettragesIncomplete] = useState<string | null>(null)
  // Les factures d'où viennent les lignes d'une vente facturée (ligne 28.6, chantier EC-Q3, étape VF4c2) : la carte des
  // comptes de tiers les range sous leur facture, chez leur client. Lues en partie, la carte ne conclut pas — une ligne
  // sans sa facture retomberait parmi les « écritures sans pièce ».
  const [facturesDesLignes, setFacturesDesLignes] = useState<FacturesDesLignes>(SANS_FACTURE)
  const [lectureFacturesIncomplete, setLectureFacturesIncomplete] = useState<string | null>(null)
  // Verrou d'exécution du lettrage à la main et de son retrait : un état React ne prend effet qu'au rendu suivant, et
  // deux clics du même rendu enverraient deux fois le même lettrage — le second refusé par la base, avec un message
  // d'erreur sur un lettrage bien enregistré. Relâché APRÈS la relecture : avant, les pièces qu'on vient de lettrer
  // paraîtraient encore ouvertes, et un clic de plus les relettrerait.
  const lettrageEnCours = useRef(false)
  const [lettrageOccupe, setLettrageOccupe] = useState(false)
  const [erreurLettrage, setErreurLettrage] = useState<string | null>(null)
  // Exercice partagé avec Pièces/Banque/Écritures/Clôture, sélectionné dans l'en-tête du dossier
  // (voir AnneeContext) — pas de sélecteur local ici.
  const { annee: anneeFilter } = useAnnee()
  const { anneesValidees } = useExercicesValides()
  const [recherche, setRecherche] = useState('')

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // Le premier rendu porte déjà `loading` ; une relecture après un lettrage garde la vue affichée le temps qu'elle
  // revienne, le verrou retenant tout geste jusque-là. L'onglet se remonte d'un dossier à l'autre (`key` du dossier).
  const charger = useCallback(async () => {
    const courante = commencerLecture()
    const [brouillon, lectureCategories, lecturePieces, lectureANouveaux, lectureLettrages, lectureReportes] = await Promise.all([
      // Lues par tranches, triées sur un ordre TOTAL : PostgREST plafonne le nombre de lignes
      // rendues sans le signaler, et cet écran affiche des TOTAUX (voir lib/lectureComplete.ts).
      // Une balance calculée sur une partie du brouillon serait déséquilibrée sans raison visible —
      // exactement le badge rouge « écart … » qu'on a déjà appris à ne pas fabriquer par accident.
      lireTout<EcritureBrouillon>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
      ),
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<ANouveau>((debut, fin) =>
        supabase.from('a_nouveaux').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
      ),
      lireTout<LettrageManuel>((debut, fin) =>
        supabase.from('lettrages_manuels').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireLesSoldesReportes(dossierId),
    ])
    if (!courante()) return
    // Seulement en engagement — la carte n'existe qu'en engagement — et seulement si le brouillon porte une ligne d'une
    // facture ou d'un encaissement : un dossier qui n'a pas basculé n'en a aucune, et rien n'est relu pour rien.
    const lectureFactures = modeComptable === 'engagement' && brouillon.lignes.some(porteUneSourceDeVente)
      ? await lireLesFacturesDesLignes(dossierId)
      : { etat: 'lue' as const, ventes: SANS_FACTURE }
    if (!courante()) return
    setFacturesDesLignes(lectureFactures.etat === 'lue' ? lectureFactures.ventes : SANS_FACTURE)
    setLectureFacturesIncomplete(lectureFactures.etat === 'lue' ? null : lectureFactures.motif)
    setEcritures(brouillon.lignes)
    setCategories(lectureCategories.lignes)
    setPieces(lecturePieces.lignes)
    setANouveaux(lectureANouveaux.lignes)
    setSoldesReportes(lectureReportes.lignes)
    setLettragesManuels(lectureLettrages.lignes)
    setLectureIncomplete(brouillon.motif)
    setLecturePiecesIncomplete(lecturePieces.motif)
    setLectureANouveauxIncomplete(lectureANouveaux.motif)
    setLectureReportesIncomplete(lectureReportes.motif)
    setLectureCategoriesIncomplete(lectureCategories.motif)
    setLectureLettragesIncomplete(lectureLettrages.motif)
    setLoading(false)
  }, [dossierId, modeComptable, commencerLecture])

  useEffect(() => { charger() }, [charger])

  const ecrituresFiltrees = anneeFilter === 'toutes' ? ecritures : ecritures.filter((e) => anneeDe(e.date) === anneeFilter)
  // L'ouverture appartient à l'exercice qu'elle ouvre, comme toute écriture à celui de sa date : la reprise, ou les
  // soldes reportés de l'exercice validé qui le précède (lib/reportDesSoldes.ts). Toutes années confondues, la seule
  // reprise : les soldes reportés reprennent ceux des écritures de l'exercice validé, que cette vue compte déjà.
  const aNouveauxFiltres = useMemo(
    () => (anneeFilter === 'toutes' ? aNouveaux
      : typeof anneeFilter === 'number' ? ouvertureDeLExercice(aNouveaux, soldesReportes, anneeFilter) : []),
    [aNouveaux, soldesReportes, anneeFilter],
  )
  // Ce que l'écran dit de cette ouverture. Sur une lecture partielle de l'une ou l'autre, rien : un état tiré d'une
  // lecture amputée pourrait être faux, et le bandeau le dit.
  const phraseOuverture = lectureANouveauxIncomplete !== null || lectureReportesIncomplete !== null ? null
    : typeof anneeFilter === 'number'
      ? phraseDeLOuverture(
        etatDeLOuverture(anneeFilter, { reprise: aNouveaux, reportes: soldesReportes, anneesValidees, ecritures }),
        anneeFilter,
      )
      : aNouveaux.length > 0
        ? `Les à-nouveaux du ${formatDate(aNouveaux[0].date)}, repris de ${aNouveaux[0].source_nom}, `
          + 'sont compris dans les totaux : ils ouvrent l’exercice comme les soldes de la balance reprise.'
        : null
  const ouverture = aNouveaux[0]?.date ?? null
  // Toutes années confondues, une écriture ANTÉRIEURE à l'ouverture est déjà dans les soldes repris :
  // la vue la compterait deux fois sur les comptes de bilan. Dit seulement quand c'est le cas — une
  // mise en garde permanente cesse d'être lue.
  const anterieuresALOuverture = anneeFilter === 'toutes' && ouverture
    ? ecritures.filter((e) => e.date < ouverture).length
    : 0

  // Tableau de pilotage (voir audit ergonomie comparatif) — deux repères qui manquaient à cet onglet :
  // une tendance de trésorerie récente (indépendante de l'exercice sélectionné, comme le plan de
  // trésorerie de Financement) et un avancement grossier du dossier en cours. Le détail complet de
  // l'avancement (points à traiter, documents attendus) reste dans Vue d'ensemble — pas dupliqué ici,
  // juste un chiffre de synthèse avec un renvoi.
  // Toute la banque du dossier (MCB5, quatrième partie) : le rôle et le 512 propre de chaque compte bancaire. Des comptes
  // qui ne se savent pas : aucune tendance (elle tairait un compte), et l'écran dit pourquoi.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, plan)
  // Les comptes se relisent avec le brouillon, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
  useEffect(() => { relireLesComptes() }, [ecritures, relireLesComptes])
  const evolutionMensuelle = useMemo(() => {
    const banque = banqueDesLecteurs(plan, banques)
    return banque === null ? null : calculerEvolutionMensuelle(ecritures, NB_MOIS_EVOLUTION, banque)
  }, [ecritures, plan, banques])
  // Le jour de Paris, lu à chaque rendu et relu au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts) : l'onglet
  // resté ouvert d'une année à l'autre compte l'avancement de la nouvelle année et arrête les comptes de tiers au jour même.
  const jourDeParis = useJourDeParis()
  const anneeCourante = anneeDe(jourDeParis)
  const piecesAnnee = pieces.filter((p) => p.date_piece && anneeDe(p.date_piece) === anneeCourante)
  const piecesValideesAnnee = piecesAnnee.filter((p) => p.statut === 'validee')
  // Le ratio exact à l'anneau, le statut tiré des comptes, le pourcentage plafonné à 99 tant qu'une pièce reste (nl-2#1).
  const avancementRatio = piecesAnnee.length > 0 ? piecesValideesAnnee.length / piecesAnnee.length : null
  const avancementPct = avancementRatio === null ? null : pourcentageAffiche(avancementRatio)
  const avancementComplet = piecesValideesAnnee.length === piecesAnnee.length

  const balance = useMemo(
    () => calculerBalance(ecrituresFiltrees, categories, aNouveauxFiltres),
    [ecrituresFiltrees, categories, aNouveauxFiltres],
  )
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL6 ; lib/ecrituresLibresDuDetail.ts) : la balance les compte déjà — elle lit
  // tout le brouillon ; la ligne d'un compte dit la part qui en vient, sous leurs numéros. Lues à part (le drapeau baissé,
  // l'absence sans requête) ; pas encore revenues ou illisibles, la part se dit quand même, « numéro non lu » — jamais une ligne
  // venue de nulle part, et les montants n'en dépendent pas.
  const { lu: lectureDesLibres } = useEcrituresLibres(dossierId)
  const marquesLibres = useMemo(
    () => marquesDesEcrituresLibres(ecrituresFiltrees, ecrituresLibresPourLesMoteurs(lectureDesLibres, dossierId)),
    [ecrituresFiltrees, lectureDesLibres, dossierId],
  )

  // LES COMPTES DE TIERS (lib/lettrage.ts), en engagement seulement : arrêtés au 31 décembre de l'exercice choisi
  // quand il est fini, sinon à aujourd'hui — un exercice en cours, ou toutes années confondues, se lit au jour où on le
  // regarde. Sur TOUT le brouillon et toute l'ouverture, pas sur l'exercice : une facture d'un exercice précédent encore
  // ouverte reste due, et `comptesDeTiers` ne garde d'elle-même que ce qui est daté jusqu'à l'arrêté.
  const aujourdHui = jourDeParis
  const finExercice = typeof anneeFilter === 'number' ? `${anneeFilter}-12-31` : null
  const dateArrete = finExercice !== null && finExercice < aujourdHui ? finExercice : aujourdHui
  const soldesDeTiers = useMemo(
    () => comptesDeTiers(ecritures, pieces, aNouveaux, lettragesManuels, modele, dateArrete, facturesDesLignes),
    [ecritures, pieces, aNouveaux, lettragesManuels, modele, dateArrete, facturesDesLignes],
  )
  // LE LETTRAGE FAIT À LA MAIN (lib/lettrage.ts) : sur l'état d'aujourd'hui, TOUT le brouillon — c'est ce que la base
  // vérifie au clic. Il ne s'offre que sur la vue arrêtée à aujourd'hui, et seulement quand tout ce dont il dépend a été
  // lu : une pièce non lue n'a pas de tiers connu, et le cabinet lettrerait sur une vue fausse.
  const etatsLettrages = useMemo(
    () => etatsDesLettragesManuels(ecritures, pieces, lettragesManuels, modele),
    [ecritures, pieces, lettragesManuels, modele],
  )
  const propositions = useMemo(
    () => lettragesProposes(ecritures, pieces, lettragesManuels, modele),
    [ecritures, pieces, lettragesManuels, modele],
  )
  const nomDesPieces = useMemo(() => new Map(pieces.map((p) => [p.id, p.nom_fichier])), [pieces])
  const lettrageSuspendu = dateArrete !== aujourdHui
    ? 'Le lettrage à la main se fait sur la vue arrêtée à aujourd’hui : choisissez l’exercice en cours, ou toutes les années, en tête du dossier.'
    : lecturePiecesIncomplete
      ? `Les pièces n’ont pas pu être lues en entier (${lecturePiecesIncomplete}) : le tiers d’une pièce non lue n’est pas connu, et le lettrage à la main attend une lecture complète. Rechargez la page.`
      : null

  async function lettrer(compte: string, pieceIds: string[]): Promise<boolean> {
    if (lettrageEnCours.current) return false
    lettrageEnCours.current = true
    setLettrageOccupe(true)
    setErreurLettrage(null)
    try {
      // Refait au clic : la carte a pu changer depuis que le bouton s'est offert.
      const refus = lettrageSuspendu ?? refusLettrageManuel(compte, pieceIds, ecritures, pieces, lettragesManuels, modele)
      if (refus) {
        setErreurLettrage(refus)
        return false
      }
      const { error } = await supabase.rpc('lettrer_pieces', { p_dossier_id: dossierId, p_compte: compte, p_pieces: pieceIds })
      if (error) {
        // Une coupure n'est pas un refus : la base a pu enregistrer le lettrage sans que la réponse revienne. La vue se relit
        // avant que le verrou se relâche (relecture du 12/12/2026) : elle montre le lettrage s'il est fait, et un second clic ne
        // part pas sur des pièces qui ne sont plus ouvertes. Un refus rendu n'a rien écrit : la sélection reste, à corriger.
        const coupe = gesteDuCabinetCoupe(error, 'le lettrage est peut-être enregistré')
        setErreurLettrage(coupe ?? messageErreur(error, 'Le lettrage n’a pas pu être enregistré.'))
        if (coupe !== null) await charger()
        return false
      }
      await charger()
      return true
    } finally {
      lettrageEnCours.current = false
      setLettrageOccupe(false)
    }
  }

  // DÉFAIRE retire les lignes du lettrage, sous la policy de la table : aucune écriture n'en dépend, et rien du brouillon
  // ne bouge. La confirmation nomme ce qu'on perd.
  async function defaire(etat: EtatLettrageManuel) {
    if (lettrageEnCours.current) return
    const n = etat.pieceIds.length
    if (!window.confirm(
      `Défaire ce lettrage fait à la main ? ${n > 1 ? `Les ${n} pièces` : 'La pièce'} de ${etat.libelle} `
        + `${n > 1 ? 'redeviennent ouvertes' : 'redevient ouverte'} dans les comptes de tiers, et le FEC ne `
        + `${n > 1 ? 'les' : 'la'} lettrera plus. Aucune écriture n’est modifiée.`,
    )) return
    lettrageEnCours.current = true
    setLettrageOccupe(true)
    setErreurLettrage(null)
    try {
      const { error, count } = await supabase.from('lettrages_manuels').delete({ count: 'exact' })
        .eq('dossier_id', dossierId).eq('groupe', etat.groupe)
      if (error) {
        setErreurLettrage(gesteDuCabinetCoupe(error, 'le lettrage est peut-être défait')
          ?? messageErreur(error, 'Le lettrage n’a pas pu être défait.'))
      }
      // Une suppression qui ne touche aucune ligne ne lève rien : sans ce compte, un refus passerait pour un succès.
      else if (!count) setErreurLettrage('Rien n’a été défait : ce lettrage n’existe plus, ou la base l’a refusé. La vue est relue.')
      await charger()
    } finally {
      lettrageEnCours.current = false
      setLettrageOccupe(false)
    }
  }
  // Ce qu'il faut pour que la carte distingue « tout est soldé » de « rien n'est écrit », et dise les lignes d'un compte
  // de tiers antérieures à l'ouverture d'un dossier repris — que la vue compte une seconde fois quand l'arrêté la suit.
  const lettrables = new Set(comptesLettrables(plan))
  const lignesDeTiers = ecritures.filter((e) => lettrables.has(e.compte) && e.date <= dateArrete).length
    + aNouveaux.filter((a) => lettrables.has(a.compte) && a.date <= dateArrete).length
  const tiersAvantOuverture = ouverture && ouverture <= dateArrete
    ? ecritures.filter((e) => lettrables.has(e.compte) && e.date < ouverture).length
    : 0

  const lignesAffichees = balance.filter((l) =>
    correspondALaRecherche([l.compte, l.libelle, l.totalDebit, l.totalCredit, l.solde], recherche),
  )

  // Totaux calculés sur `balance` entière, jamais sur les lignes trouvées par la recherche. Une
  // balance n'est équilibrée que prise en entier : sommer un sous-ensemble (« 606 ») donne forcément
  // un écart, et le badge ci-dessous passait alors au rouge — le même badge qui signale un vrai
  // brouillon cassé. La recherche ne doit jamais fabriquer cette alerte.
  // EN CENTIMES ENTIERS, AU CENTIME (relecture adverse du 28/11/2026). Le badge comparait deux sommes de flottants sous la
  // tolérance de deux centimes d'analyserEcritures : une balance qui portait un ou deux centimes de plus d'un côté se disait
  // « équilibrée », quand le FEC de ces écritures ne l'est pas. Chaque ligne a deux décimales (`numeric` en base) : le total
  // d'un compte, rendu en centimes, est exact, et le bruit des flottants (0,10 + 0,20) ne fabrique aucun écart.
  const totalDebitCentimes = balance.reduce((sum, l) => sum + Math.round(l.totalDebit * 100), 0)
  const totalCreditCentimes = balance.reduce((sum, l) => sum + Math.round(l.totalCredit * 100), 0)
  const totalDebit = totalDebitCentimes / 100
  const totalCredit = totalCreditCentimes / 100
  const desequilibre = totalDebitCentimes !== totalCreditCentimes
  // UNE LECTURE PARTIELLE N'AFFIRME PAS L'ÉQUILIBRE : le brouillon, la reprise ou les soldes reportés lus en partie, les totaux
  // portent sur une partie du dossier — « équilibré » rassurerait à tort, comme « écart » alarmerait. Le badge ne juge pas, et
  // les bandeaux disent ce qui manque.
  // L'ouverture que la balance de l'exercice choisi compte, quand elle n'a pas pu être lue : la reprise, ou, pour un exercice,
  // les soldes reportés de celui qui le précède (toutes années confondues, la vue ne les lit pas).
  const ouvertureIllisible = lectureANouveauxIncomplete ?? (typeof anneeFilter === 'number' ? lectureReportesIncomplete : null)
  const equilibreNonJuge = lectureIncomplete !== null || lectureANouveauxIncomplete !== null || lectureReportesIncomplete !== null

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les écritures du brouillon"
        motif={lectureIncomplete}
        consequence={
          'Les totaux débit/crédit et le badge d’équilibre ci-dessous portent donc sur une partie ' +
          'des écritures : un écart affiché ici ne prouverait rien.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les pièces du dossier"
        motif={lecturePiecesIncomplete}
        consequence={
          'L’avancement de l’année porte donc sur une partie des pièces.'
            + (modeComptable === 'engagement'
              ? ' Dans les comptes de tiers, un fournisseur ou un client peut s’afficher sous « divers », faute du nom lu sur sa pièce ; les montants, eux, viennent des écritures.'
              : '')
        }
      />
      <BandeauLecturePartielle
        quoi="Les à-nouveaux du dossier"
        accord="lus"
        motif={lectureANouveauxIncomplete}
        consequence={
          'Les totaux ci-dessous portent donc sur une ouverture incomplète : un écart affiché ici ne ' +
          'prouverait rien, et le solde des comptes de bilan est faux.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les soldes reportés des exercices validés"
        accord="lus"
        motif={lectureReportesIncomplete}
        consequence={
          'La balance d’un exercice qui suit un exercice validé porte donc sur une ouverture incomplète : un écart ' +
          'affiché ici ne prouverait rien, et le solde de ses comptes de bilan est faux.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les catégories du cabinet"
        motif={lectureCategoriesIncomplete}
        consequence={
          'Un compte peut donc s’afficher sans son libellé (« — »), et une recherche par le nom de sa ' +
          'catégorie ne pas le trouver. Les montants, eux, ne dépendent pas de cette lecture.'
        }
      />

      <p className="muted" style={{ marginTop: -8, marginBottom: 20 }}>
        Balance de tous les comptes utilisés dans le brouillon d'écritures — même donnée que l'onglet
        Écritures, regroupée par compte plutôt que par pièce. Chaque solde se lit débiteur ou créditeur.
      </p>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Tableau de pilotage</h3>
        <p className="muted" style={{ marginTop: -8, fontSize: '0.82rem' }}>
          Encaissements/décaissements calculés depuis le compte banque (512) du brouillon
          d'écritures — nécessite que les écritures correspondantes aient déjà été générées (voir
          l'onglet Écritures). Indépendant de l'exercice sélectionné ci-dessus : une tendance
          récente reste utile même en consultant une année passée.
        </p>

        {loading ? (
          <div className="skeleton skeleton-widget" style={{ height: 180 }} />
        ) : lectureIncomplete !== null ? (
          // Le brouillon lu en partie (ou refusé), une tendance tirée de lui se tromperait de mois en mois, et son vide
          // affirmerait qu'aucune écriture bancaire n'est générée : le bandeau du haut dit ce qui manque.
          <p className="muted">Le brouillon n’a pas pu être lu en entier : aucune tendance ne s’affiche.</p>
        ) : evolutionMensuelle === null ? (
          <p className="muted">{banques.cas === 'retenu' ? banques.raison : ''}</p>
        ) : evolutionMensuelle.length === 0 ? (
          <p className="muted">
            Aucune écriture bancaire générée pour l'instant — ce tableau se remplira au fil des
            écritures (voir l'onglet Écritures).
          </p>
        ) : (
          <div style={{ marginBottom: 20 }}>
            <MonthlyBars mois={evolutionMensuelle} />
          </div>
        )}

        {avancementPct !== null && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <ProgressRing ratio={avancementRatio ?? 0} taille={64} epaisseur={7} statut={avancementComplet ? 'ok' : 'warning'} libelle={`Avancement ${anneeCourante} : ${avancementPct} %`} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 700 }}>Avancement {anneeCourante}</div>
              <div className="muted">
                {accorderLeGroupe(piecesValideesAnnee.length, 'pièce[s] validée[s]')} sur {accorderLeGroupe(piecesAnnee.length, 'déposée[s]')} cette année.
              </div>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => onNavigate('checklist')}>
              Voir la vue d'ensemble
            </button>
          </div>
        )}
      </div>

      {phraseOuverture && (
        <p className="muted" style={{ fontSize: '0.85rem', marginBottom: 10 }}>{phraseOuverture}</p>
      )}
      {anterieuresALOuverture > 0 && (
        <p className="error-text" style={{ fontSize: '0.85rem', marginTop: 0, marginBottom: 10 }}>
          {`${anterieuresALOuverture} écriture${anterieuresALOuverture > 1 ? 's' : ''} du brouillon `
            + `précède${anterieuresALOuverture > 1 ? 'nt' : ''} l’ouverture du ${formatDate(ouverture)} : `
            + 'leur effet est déjà dans les soldes repris, et cette vue toutes années confondues le compte '
            + 'une seconde fois sur les comptes de bilan. Choisissez un exercice pour lire une balance juste.'}
        </p>
      )}

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher un numéro, un libellé de compte, un montant…"
          affiches={lignesAffichees.length}
          total={balance.length}
        />
      </div>

      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : balance.length === 0 && lectureIncomplete !== null ? (
          // LE VIDE EST UNE AFFIRMATION : un brouillon refusé rend une liste vide, et « aucun compte » dirait vide un dossier
          // tenu. Le bandeau du haut dit le motif.
          <div className="empty-state">Le brouillon n’a pas pu être lu : aucun compte ne s’affiche.</div>
        ) : balance.length === 0 && ouvertureIllisible !== null ? (
          // Le même vide, de l'ouverture : un brouillon vide et des à-nouveaux (ou des soldes reportés) refusés, « aucun
          // compte » dirait vide un dossier repris dont l'ouverture porte peut-être tous les comptes.
          <div className="empty-state">L’ouverture n’a pas pu être lue : aucun compte ne s’affiche.</div>
        ) : lignesAffichees.length === 0 ? (
          <div className="empty-state">
            {recherche.trim()
              ? `Aucun compte ne correspond à « ${recherche.trim()} ».`
              : "Aucun compte pour l'instant — générez des écritures depuis l'onglet Écritures."}
          </div>
        ) : (
          // Replié en fiches sur téléphone seulement (`table-empilable-etroite`, voir index.css) : six colonnes dans
          // une carte de 360 pixels coupaient les mots en leur milieu.
          <div className="tableau-adaptable">
          <table className="table-empilable-etroite">
            <thead>
              <tr>
                <th>Compte</th>
                <th>Libellé</th>
                <th>Écritures</th>
                <th>Débit</th>
                <th>Crédit</th>
                <th>Solde</th>
              </tr>
            </thead>
            <tbody>
              {lignesAffichees.map((l) => (
                <tr key={l.compte}>
                  <td data-libelle="Compte" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{l.compte}</td>
                  <td data-libelle="Libellé">
                    {l.libelle}
                    {marquesLibres.has(l.compte) && <div className="cellule-suite muted"><NumerosEntiers texte={marquesLibres.get(l.compte) ?? ''} /></div>}
                  </td>
                  <td data-libelle="Écritures">{l.nbEcritures}</td>
                  <td data-libelle="Débit">{formatMoney(l.totalDebit)}</td>
                  <td data-libelle="Crédit">{formatMoney(l.totalCredit)}</td>
                  <td data-libelle="Solde">
                    {l.solde >= 0
                      ? <span>{formatMoney(l.solde)} <span className="muted">débiteur</span></span>
                      : <span>{formatMoney(-l.solde)} <span className="muted">créditeur</span></span>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={3}>{recherche.trim() ? 'Total (tous les comptes)' : 'Total'}</td>
                <td data-libelle={recherche.trim() ? 'Total débit (tous les comptes)' : 'Total débit'}>{formatMoney(totalDebit)}</td>
                <td data-libelle={recherche.trim() ? 'Total crédit (tous les comptes)' : 'Total crédit'}>{formatMoney(totalCredit)}</td>
                <td data-libelle="Équilibre">
                  {equilibreNonJuge
                    ? <span className="badge badge-neutral">non jugé (lecture partielle)</span>
                    : desequilibre
                    ? <span className="badge badge-danger">écart {formatMoney((totalDebitCentimes - totalCreditCentimes) / 100)}</span>
                    : <span className="badge badge-ok">équilibré</span>}
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        )}
      </div>

      {modeComptable === 'engagement' && (
        <ComptesDeTiersCard
          modele={modele}
          soldes={soldesDeTiers}
          dateArrete={dateArrete}
          finExercice={dateArrete === finExercice}
          lectureIncomplete={lectureIncomplete ?? lectureANouveauxIncomplete ?? lectureLettragesIncomplete ?? lectureFacturesIncomplete}
          lignesDeTiers={lignesDeTiers}
          anterieuresALOuverture={tiersAvantOuverture}
          ouverture={ouverture}
          loading={loading}
          lettrage={{
            suspendu: lettrageSuspendu,
            etats: etatsLettrages,
            propositions,
            nomDesPieces,
            refus: (compte, pieceIds) => refusLettrageManuel(compte, pieceIds, ecritures, pieces, lettragesManuels, modele),
            occupe: lettrageOccupe,
            erreur: erreurLettrage,
            onLettrer: lettrer,
            onDefaire: defaire,
          }}
        />
      )}
    </>
  )
}
