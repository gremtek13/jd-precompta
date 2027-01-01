import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { ENTIER_POSITIF, MONTANT_POSITIF, nombreEnSaisie } from '../../lib/saisieDecimale'
import { supabase } from '../../lib/supabase'
import { lireTout } from '../../lib/lectureComplete'
import { anneeDe, aujourdHuiAParis, dateLocaleDe, formatDate, formatMoney } from '../../lib/format'
import {
  bienReprisSansPiece, compteAmortissement, dateDeLaDotation, dateDuCumulRepris, dotationDansLeCumulRepris, dotationDeLExercice, dotationsDuRegistre,
  dotationsEnDefaut, montantDeFactureDifferent, refusBien, refusBienRepris, refusNature, valeurSaisie,
  type DotationDuRegistre, type EtatDotation,
} from '../../lib/amortissements'
import { CUMUL_REPRIS_PREVU, champsDuCumulRepris, phraseDuCumulRepris, refusCumulRepris, refusDuCumulFige, refusDuCumulReprisAu } from '../../lib/cumulRepris'
import {
  bienInscritApresLaValidation, ceQueFaitLInscriptionApresLaValidation, ceQueNeFaitPasLInscriptionApresLaValidation, cumulASaisirApresLaValidation,
  champsDuCumulApresLaValidation, dateDuCumulApresLaValidation, refusDuBienReprisApresLaValidation, refusDuCumulDansLaFiche,
} from '../../lib/bienReprisApresLaValidation'
import { PHRASE_DE_L_INSCRIPTION_AU_REGISTRE } from '../../lib/inscriptionAuRegistre'
import { phraseDesSubventionsDEquipement } from '../../lib/subventionsDEquipement'
import { phraseDuLocalEtDuMateriel } from '../../lib/localEtMaterielProfessionnels'
import { achatsAImmobiliser, SEUIL_IMMOBILISATION } from '../../lib/candidatesImmobilisation'
import { immobilisationSansJustificatif } from '../../lib/controles'
import type { PlanComptable } from '../../lib/planComptable'
import type { ANouveau, Categorie, EcritureBrouillon, Immobilisation, ModeComptable, NatureImmobilisation, Piece } from '../../lib/types'
import BrouillonBanner from '../../components/BrouillonBanner'
import AnneeTabs, { type ValeurAnnee } from '../../components/AnneeTabs'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { echecDuGeste, messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { accorderLeGroupe } from '../../lib/pluriel'
import { montantRetenu } from '../../lib/montantRetenu'
import { libelleDUnePiece } from '../../lib/libellesDesVentes'
import { useRegleDuTiersDesPieces } from '../../lib/regleDuTiersDesPiecesLecture'
import { phraseDuTiersNonLu, pieceAuxEcritures } from '../../lib/tiersDesPiecesEnSante'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { biensFiges, dateFigee } from '../../lib/validationExercice'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { SORTIE_D_IMMOBILISATION_PREVUE } from '../../lib/sortieDImmobilisationEnBase'
import {
  lireLesEcrituresDesSorties, lireLesSortiesDImmobilisations, motifDesSorties, sortiesPourLesDotations, type LectureDesEcrituresDesSorties,
  type LectureDesSorties,
} from '../../lib/sortiesDImmobilisationsLecture'
import { ECRITURES_DES_SORTIES_PREVUES } from '../../lib/rolesDeLaSortie'
import { etatDeLaSortieEcrite, type EtatDeLaSortieEcrite } from '../../lib/etatDeLaSortieEcrite'
import { compteDeLaNature } from '../../lib/ecrituresDeLaSortie'
import { dotationDeLExerciceAvecSortie, planAmortissementAvecSortie, SORTIES_ABSENTES } from '../../lib/sortieDImmobilisation'
import SortieDUnBien from './SortieDUnBien'
import PartsProfessionnellesDesBiens from './PartsProfessionnellesDesBiens'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE } from '../../lib/partProfessionnelleDesBiens'
import { lireLesPartsProfessionnelles, type LectureDesPartsProfessionnelles } from '../../lib/partProfessionnelleDesBiensLecture'
import { partsProfessionnellesPourLesMoteurs } from '../../lib/partProfessionnelleDesBiensDesMoteurs'
import { refusDeLaDateDAcquisition } from '../../lib/acquisitionAvantLesPartsDesBiens'
import RecettesDAvantLaReprise from './RecettesDAvantLaReprise'
import { RECETTES_D_AVANT_LA_REPRISE_PREVUES } from '../../lib/recettesDAvantLaReprise'
import { avisDuBienReprisEnDouble } from '../../lib/bienReprisDejaAuRegistre'
import { refusDuBienSorti } from '../../lib/sortieDImmobilisationVue'
import { MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE } from '../../lib/registreSansPartPersonnelle'

const DUREE_DEFAUT_ANNEES = 5
const COMPTE_IMMOBILISATION_DEFAUT = '218000'

const LIBELLE_ETAT: Record<EtatDotation, string> = {
  a_ecrire: 'À écrire',
  a_reecrire: 'À réécrire',
  a_retirer: 'À retirer',
  ecrite: 'Écrite',
  validee: 'Validée, ne suit plus le registre',
}

// Une écriture validée, le temps qu'on la relise : ce qui fige un bien ou une pièce (lib/validationExercice.ts).
type EcritureValidee = Pick<EcritureBrouillon, 'id' | 'statut' | 'date' | 'piece_id' | 'immobilisation_id'>

// La date d'acquisition d'une candidate : celle de sa facture, sinon celle de son dépôt — ce que l'enregistrement écrit.
const dateDAcquisition = (p: Piece) => p.date_piece ?? dateLocaleDe(p.created_at)

// Ce que la base dit d'un bien figé (`garder_bien_valide`), ses deux refus en une phrase : il ne change plus du tout.
const phraseBienFige = (annee: number) =>
  `Ce bien porte une écriture validée de l’exercice ${annee} : sa valeur, ses dates et sa durée ne changent plus, et il ne se retire plus du registre.`

// Ce que la Checklist réclame, dit dans la carte — accordé, la phrase se lisant d'un coup d'œil.
function phraseEnDefaut(n: number): string {
  return n === 1
    ? '1 dotation manque à un exercice fini ou ne suit plus le registre : la Checklist la réclame.'
    : `${n} dotations manquent à un exercice fini ou ne suivent plus le registre : la Checklist les réclame.`
}

interface BienEnEdition {
  libelle: string
  natureId: string
  valeur: string
  dateAcquisition: string
  dateMiseEnService: string
  duree: string
  // Le cumul repris de l'ancien tableau (EXP58-Q5), en texte comme la valeur ; vide, aucun.
  cumulRepris: string
}

const BIEN_REPRIS_VIDE: BienEnEdition = {
  libelle: '', natureId: '', valeur: '', dateAcquisition: '', dateMiseEnService: '', duree: String(DUREE_DEFAUT_ANNEES), cumulRepris: '',
}

// Palier 5, brique 2 — registre des immobilisations. Un achat validé dépassant le seuil est
// proposé comme candidat (lib/candidatesImmobilisation.ts) ; c'est toujours le cabinet qui décide de
// l'enregistrer comme tel (jamais automatique). Un bien d'avant la reprise s'inscrit sans pièce
// (IMMO-Q2, « Ajouter un bien repris »). La nature du bien (téléphone, véhicule...) suggère une durée d'amortissement
// usuelle et donne son COMPTE — d'où vient le compte 28 que la dotation crédite.
//
// LES DOTATIONS S'ÉCRIVENT DEPUIS CET ÉCRAN (ligne 26.6, étape b — lib/amortissements.ts) : chaque bien,
// chaque exercice de son tableau d'amortissement, comparé au brouillon. « Écrire les N » les écrit par la
// fonction de la base, qui refait le calcul et refuse une écriture qui ne vaut pas sa dotation au centime.
// Rien ne s'écrit sans ce clic. L'amortissement est celui de la règle fiscale — prorata temporis depuis la
// mise en service, le reliquat après la durée —, et la colonne « Dotation » le montre : elle affichait
// jusqu'au 01/10/2026 l'annuité pleine dès l'acquisition, sous une réserve qui disait de la reprendre.
// `plan` : le plan comptable du dossier (lib/planComptable.ts) — chaque dotation se compose sur son compte des dotations.
// `mode` : le modèle comptable du dossier — l'écriture d'une sortie porte le prix au 462 en engagement, rien en trésorerie (SORTIE3).

// La suspension d'une inscription — d'une candidate comme d'un bien repris — sur une lecture partielle : une seule phrase.
const PHRASE_DE_L_INSCRIPTION_SUSPENDUE = 'Inscription suspendue : une lecture est partielle (voir plus haut). Rechargez la page.'

export default function ImmobilisationsTab({ dossierId, assujettiTva, plan, mode, codeNaf }: {
  dossierId: string; assujettiTva: boolean; plan: PlanComptable; mode: ModeComptable
  /** `dossiers.code_naf` tel que la page l'a lu (`undefined` : pas encore lu), sans défaut : la règle du tiers d'une pièce « autre »
   *  d'un dossier de santé (PATIENT-FEC-Q1) le lit, le drapeau levé seulement. */
  codeNaf: string | null | undefined
}) {
  // LE NOM DU BIEN INSCRIT DEPUIS SA FACTURE se compose sur la pièce préparée (`pieceAuxEcritures`, PATIENT-FEC-Q1) : sa dotation
  // le recopie dans son libellé, donc au FEC. Le drapeau baissé, la règle d'hier, rien de lu ; levé et pas encore lue, l'inscription
  // depuis une pièce attend.
  const tiersDesPieces = useRegleDuTiersDesPieces(dossierId, codeNaf, null)
  const [piecesValidees, setPiecesValidees] = useState<Piece[]>([])
  // Les catégories du dossier et les communes : le poste d'une pièce dit si elle peut être un bien (lib/candidatesImmobilisation.ts).
  const [categories, setCategories] = useState<Categorie[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [immobilisations, setImmobilisations] = useState<Immobilisation[]>([])
  const [natures, setNatures] = useState<NatureImmobilisation[]>([])
  const [ecrituresDotations, setEcrituresDotations] = useState<EcritureBrouillon[]>([])
  const [ouverture, setOuverture] = useState<string | null>(null)
  // L'ouverture lue en entier (immobilisations#1) : un bien sans pièce n'est « repris » ou « sans justificatif » que par elle ;
  // lue en partie, ni l'un ni l'autre ne se dit.
  const [ouvertureLue, setOuvertureLue] = useState(false)
  // À PART de `lectureIncomplete` : ce sont les dotations écrites, les natures (leurs comptes) et
  // l'ouverture du dossier qui décident de ce que « Écrire les N » écrirait. Lues en partie, l'écriture se
  // suspend — un bandeau ne suffit pas quand un bouton à côté écrit (CLAUDE.md, « une lecture partielle ne
  // commande pas d'écriture »).
  const [dotationsIncompletes, setDotationsIncompletes] = useState<string | null>(null)
  // LES ÉCRITURES VALIDÉES : un bien dont une écriture validée désigne le bien (une dotation) ou sa pièce (son
  // acquisition) ne se modifie ni ne se retire plus, et une pièce qui porte une écriture validée ne devient plus une
  // immobilisation — les refus de la base (`garder_bien_valide`). Lues à part : en partie, un bien figé paraîtrait
  // modifiable, et la base refuserait — un refus, jamais une écriture fausse, d'où un bandeau et non une suspension.
  const [ecrituresValidees, setEcrituresValidees] = useState<EcritureValidee[]>([])
  const [figesIncomplets, setFigesIncomplets] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [naturesChoisies, setNaturesChoisies] = useState<Record<string, string>>({})
  const [durees, setDurees] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [anneeFilter, setAnneeFilter] = useState<ValeurAnnee>('toutes')
  const [recherche, setRecherche] = useState('')
  const [plansOuverts, setPlansOuverts] = useState<Set<string>>(new Set())
  const [edition, setEdition] = useState<{ id: string; bien: BienEnEdition } | null>(null)
  const [nouvelleNature, setNouvelleNature] = useState({ libelle: '', duree: String(DUREE_DEFAUT_ANNEES), compte: COMPTE_IMMOBILISATION_DEFAUT })
  // Le formulaire d'une nouvelle nature s'ouvre là où on l'a demandé : dans la carte des candidates, où
  // l'on cherche la nature d'une pièce, ou dans celle des natures.
  const [natureOuverte, setNatureOuverte] = useState<'candidates' | 'natures' | null>(null)
  // UN verrou pour les gestes qui écrivent le registre ou ses dotations : « Écrire les N », « Retirer » et
  // « Enregistrer » une modification. Retiré ou modifié pendant le lot, un bien verrait sa dotation écrite
  // par le lot, qui l'a composée avant. Un `useRef`, posé avant le premier `await` et relâché dans un
  // `finally`, APRÈS la relecture (voir CLAUDE.md, « un verrou d'exécution »).
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  const natureEnCours = useRef(false)
  // « Enregistrer comme immobilisation » : son verrou à lui (voir `enregistrer`).
  const inscriptionEnCours = useRef(false)
  // LE BIEN REPRIS, INSCRIT SANS PIÈCE (IMMO-Q2) : son formulaire, et son verrou à lui — posé avant le premier `await`,
  // relâché dans un `finally` après la relecture.
  const [bienRepris, setBienRepris] = useState<BienEnEdition | null>(null)
  const bienReprisEnCours = useRef(false)
  const [bienReprisEnregistrement, setBienReprisEnregistrement] = useState(false)
  // CE QU'UN EXERCICE VALIDÉ A FIGÉ (lib/validationExercice.ts) : la frontière décide des dotations qui ne s'écrivent
  // plus et des dates d'acquisition qui ne s'inscrivent plus au registre ; les exercices validés, de la phrase qui le dit.
  // LES SORTIES DU REGISTRE (conception 63, SORTIE2), sous `SORTIE_D_IMMOBILISATION_PREVUE` : baissé, la lecture rend l'absence sans
  // requête, et l'écran ne montre rien de plus.
  const [lectureSorties, setLectureSorties] = useState<LectureDesSorties | null>(null)
  // Les écritures des sorties au brouillon (SORTIE3) : le drapeau `ECRITURES_DES_SORTIES_PREVUES` baissé, `absentes`, sans appel.
  const [lectureEcrituresSorties, setLectureEcrituresSorties] = useState<LectureDesEcrituresDesSorties | null>(null)
  // Les parts professionnelles des biens que la sortie lit (conception 71, R6 ; MIXTE4), la lecture des moteurs : le drapeau
  // `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé, leur absence, sans un appel.
  const [lecturePartsDesBiens, setLecturePartsDesBiens] = useState<LectureDesPartsProfessionnelles | null>(null)
  const [sortieOuverte, setSortieOuverte] = useState<string | null>(null)
  // Le message d'un geste de sortie suivi d'une relecture (une sortie changée depuis sa lecture, une réponse perdue) : porté ici, au-dessus
  // de la fiche, qui se remonte sur la version relue (sa clé suit la version de la sortie) et l'aurait perdu.
  const [messageDeLaSortie, setMessageDeLaSortie] = useState<{ bienId: string; texte: string } | null>(null)
  const { frontiere, anneesValidees } = useExercicesValides()

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // `loading` ne repasse pas à vrai au rechargement : après une écriture, l'écran garde ce qu'il montrait —
  // bouton grisé sous le verrou — jusqu'à ce que la relecture revienne, au lieu de vider la carte qu'on
  // vient d'utiliser. Un autre dossier remonte l'onglet (`AnneeProvider key`), donc repart à vrai.
  async function load() {
    const courante = commencerLecture()
    const [lecturePieces, lectureImmobilisations, lectureNatures, lectureDotations, lectureOuverture, lectureValidees, lectureCategories] = await Promise.all([
      // Lue par tranches (voir lib/lectureComplete.ts) : c'est parmi ces pièces qu'on choisit celle
      // à immobiliser, et une liste tronquée ne paraît pas tronquée.
      // `piecesValidees` et non `pieces` : la lecture ne rend QUE les validées, et le filtre est
      // juste — on immobilise une facture vérifiée, pas une pièce en attente d'arbitrage. C'est le
      // NOM qui mentait. Cet écran est le seul des sept à avoir échappé au renommage de 2026 (voir
      // CLAUDE.md, « un nom qui ment sur son filtre »).
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
      ),
      lireTout<Immobilisation>((debut, fin) =>
        supabase.from('immobilisations').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date_acquisition', { ascending: false }).order('id').range(debut, fin),
      ),
      lireTout<NatureImmobilisation>((debut, fin) =>
        supabase.from('natures_immobilisation').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
      ),
      // Les dotations ÉCRITES au brouillon : celles qu'on compare au tableau d'amortissement.
      lireTout<EcritureBrouillon>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).not('immobilisation_id', 'is', null).order('date').order('id').range(debut, fin),
      ),
      // L'ouverture du dossier : avant elle, l'amortissement est dans les à-nouveaux et ne s'écrit pas.
      lireTout<Pick<ANouveau, 'id' | 'date'>>((debut, fin) =>
        supabase.from('a_nouveaux').select('id, date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
      ),
      // Les écritures VALIDÉES : celles qui figent un bien ou une pièce.
      lireTout<EcritureValidee>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('id, statut, date, piece_id, immobilisation_id', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').order('date').order('id').range(debut, fin),
      ),
      // Les catégories : une pièce rangée sous un loyer, une assurance ou des cotisations n'est pas proposée comme un bien.
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
      ),
    ])
    // Ne rejettent jamais ; leur drapeau baissé, sans un appel.
    const [sortiesLues, partsDesBiensLues] = await Promise.all([lireLesSortiesDImmobilisations(dossierId), lireLesPartsProfessionnelles(dossierId)])
    if (!courante()) return
    const ecrituresSortiesLues = await lireLesEcrituresDesSorties(dossierId)
    if (!courante()) return
    setLectureSorties(sortiesLues)
    setLectureEcrituresSorties(ecrituresSortiesLues)
    setLecturePartsDesBiens(partsDesBiensLues)
    setPiecesValidees(lecturePieces.lignes)
    setCategories(lectureCategories.lignes)
    setImmobilisations(lectureImmobilisations.lignes)
    setNatures(lectureNatures.lignes)
    setEcrituresDotations(lectureDotations.lignes)
    setOuverture(lectureOuverture.lignes[0]?.date ?? null)
    setOuvertureLue(lectureOuverture.complete)
    setLectureIncomplete([lecturePieces, lectureImmobilisations, lectureCategories].find((l) => !l.complete)?.motif ?? null)
    // Les sorties que les dotations lisent (SORTIE5) : illisibles, l'état des dotations peut être faux — une dotation du 31 décembre
    // d'un bien sorti y paraîtrait à écrire —, et aucun geste ne part.
    setDotationsIncompletes(
      [lectureImmobilisations, lectureNatures, lectureDotations, lectureOuverture].find((l) => !l.complete)?.motif
        ?? (sortiesPourLesDotations(sortiesLues, dossierId, ECRITURES_DES_SORTIES_PREVUES) === null ? motifDesSorties(sortiesLues) : null),
    )
    setEcrituresValidees(lectureValidees.lignes)
    setFigesIncomplets(lectureValidees.complete ? null : lectureValidees.motif)
    setLoading(false)
  }

  useEffect(() => { load() }, [dossierId])

  // L'exercice en cours, lu à chaque rendu : un onglet laissé ouvert au passage d'une année doit passer à la
  // nouvelle (voir CLAUDE.md, « maintenant lu au chargement d'un module est figé »).
  const anneeCourante = anneeDe(aujourdHuiAParis())
  const natureParId = new Map(natures.map((n) => [n.id, n]))

  // Les biens qu'un exercice validé a figés, et l'exercice de leur première écriture validée (`biensFiges`) ; les pièces
  // qui portent elles-mêmes une écriture validée — la base refuse d'en faire une immobilisation.
  const figes = biensFiges(ecrituresValidees, immobilisations)
  const piecesAvecEcritureValidee = new Set(ecrituresValidees.flatMap((e) => (e.piece_id ? [e.piece_id] : [])))
  // La valeur d'un bien est celle qui s'amortit : hors taxes pour un dossier redevable, qui récupère la
  // TVA, TVA comprise pour un dossier exonéré ou en franchise, pour qui elle fait partie du prix de revient (voir
  // lib/montantRetenu.ts). Le seuil se juge sur la même valeur que celle qu'on affiche et qu'on
  // enregistre : l'enregistrer au TTC faisait amortir chez un assujetti une TVA qu'il récupère déjà.
  //
  // UNE PIÈCE QUI PORTE UNE ÉCRITURE VALIDÉE N'EST PLUS CANDIDATE : elle a été comptée — en charge — dans un exercice
  // validé, et la base refuse d'en faire une immobilisation. La proposer encore la laisserait dans cette liste de
  // tâches pour toujours, sur un geste refusé : une erreur trouvée après la validation se corrige sur l'exercice suivant.
  //
  // DES ACHATS SEULEMENT (IMMO-Q2, D7) : ni une vente, ni une note de frais, ni une pièce rangée sous un loyer, une assurance,
  // des cotisations… (lib/candidatesImmobilisation.ts) — mêlées au matériel, elles y noyaient le vrai bien.
  const candidates = achatsAImmobiliser(piecesValidees, categories, assujettiTva, new Set([
    ...immobilisations.flatMap((i) => (i.piece_id ? [i.piece_id] : [])), ...piecesAvecEcritureValidee,
  ]))
  // UNE CANDIDATE DATÉE D'UN EXERCICE FIGÉ reste montrée, et dit pourquoi elle ne s'inscrit plus : sa charge s'écrit
  // encore dans un exercice ouvert (une facture de décembre payée en janvier), donc la décision paraît encore à prendre —
  // mais la base refuse d'inscrire au registre un bien acquis dans un exercice validé. Les mots de la base.
  // UNE CANDIDATE QUI PORTE UNE PART PERSONNELLE (conception 64) reste montrée et dit pourquoi elle ne s'inscrit pas : la part
  // se retire de la charge, et un bien ne compte pas en charge — l'inscrire laisserait la part amortie avec lui, la part
  // retranchée d'une charge qui n'existe plus. La base refuse le geste inverse (une part sur un bien du registre) ; celui-ci,
  // l'écran le refuse (PARTND, la relecture adverse du 07/12/2026), et depuis le 09/12/2026 la migration `registre_sans_part_personnelle`
  // (PARTNDR-Q1 (A), la préparée n° 40, 308) aussi, en base, sous les mêmes mots (lib/registreSansPartPersonnelle.ts) : une part posée entre la
  // lecture et le clic y fait refuser l'inscription, son message dit tel quel par `messageErreur`.
  const refusCandidate = (p: Piece): string | null => {
    const fige = dateFigee(dateDAcquisition(p), anneesValidees)
    if (fige) return `${fige} : un bien acquis dans cet exercice ne s’inscrit plus au registre.`
    return p.part_personnelle_raison != null ? MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE : null
  }
  const natureLabel = (id: string | null) => (id ? natureParId.get(id)?.libelle : undefined) ?? '—'

  // L'EXERCICE choisi est celui dont la colonne « Dotation » montre la dotation, et le registre en montre les
  // biens : ceux acquis au plus tard cette année-là, amortis ou non — le tableau des immobilisations d'un
  // exercice, celui que la case CH totalise. Il filtrait jusqu'au 01/10/2026 sur l'année d'ACQUISITION, ce qui
  // ne disait rien d'une dotation : un bien de 2023 a la sienne en 2025. Les candidates restent toujours toutes
  // affichées (une pièce ancienne oubliée reste à traiter quelle que soit l'année sélectionnée).
  const premiereAcquisition = immobilisations.length > 0 ? Math.min(...immobilisations.map((i) => anneeDe(i.date_acquisition))) : null
  const derniereAnnee = Math.max(anneeCourante, ...immobilisations.map((i) => anneeDe(i.date_acquisition)))
  const anneesDisponibles = premiereAcquisition == null
    ? []
    : Array.from({ length: derniereAnnee - premiereAcquisition + 1 }, (_, k) => derniereAnnee - k)
  const immobilisationsFiltrees = anneeFilter === 'toutes'
    ? immobilisations
    : immobilisations.filter((i) => typeof anneeFilter === 'number' && anneeDe(i.date_acquisition) <= anneeFilter)
  // « Toutes » : la colonne montre l'exercice en cours.
  const exerciceAffiche = typeof anneeFilter === 'number' ? anneeFilter : anneeCourante

  // La recherche ne porte que sur le registre, pas sur les candidates : celles-ci sont une liste de
  // tâches à traiter, bornée par le seuil, et en masquer une derrière un filtre de texte reviendrait
  // à la faire oublier.
  const immobilisationsAffichees = immobilisationsFiltrees.filter((i) =>
    correspondALaRecherche(
      [i.libelle, natureLabel(i.nature_id), i.valeur, i.date_acquisition, formatDate(i.date_acquisition), i.duree_annees],
      recherche,
    ),
  )

  // LES DOTATIONS DU REGISTRE, sur le registre ENTIER — jamais sur ce qu'une recherche ou un exercice
  // laisse voir : une dotation à écrire ne disparaît pas d'un mot tapé (la règle « une recherche filtre
  // l'affichage, jamais un total », prise par son côté le plus coûteux).
  //
  // Celles d'un exercice figé par la validation ne sont ni à écrire ni à réclamer : la base n'y écrit plus. Le tableau
  // d'amortissement de chaque bien dit ce qu'il en est (`etatDeLExercice`).
  //
  // UN BIEN SORTI DU REGISTRE (SORTIE5) n'a plus de dotation du 31 décembre l'année de sa sortie ni après : l'écriture de la sortie
  // porte la dotation jusqu'à la veille. Les sorties lues, la migration n° 30 en base ; sinon leur absence, la dotation d'hier. Nulles
  // (une lecture partielle, ou celle d'un autre dossier pendant le rechargement), l'absence calcule, et `dotationsIncompletes` retient
  // déjà tout geste sur les dotations.
  const sortiesDesDotations = sortiesPourLesDotations(lectureSorties, dossierId, ECRITURES_DES_SORTIES_PREVUES)
  const dotations = dotationsDuRegistre(immobilisations, natures, ecrituresDotations, ouverture, anneeCourante, frontiere, plan,
    sortiesDesDotations ?? SORTIES_ABSENTES)
  // La sortie d'un bien, lue (le drapeau levé) ; et pourquoi aucun geste de sortie n'est offert : une lecture partielle.
  const sortiesLues = lectureSorties?.etat === 'lues' && lectureSorties.dossierId === dossierId ? lectureSorties : null
  const sortieDuBien = (id: string) => sortiesLues?.sorties.find((s) => s.immobilisation_id === id) ?? null
  // UN BIEN SORTI ne se modifie ni ne se retire (SORTIE5, règle d'écran : la garde en base attend sa migration) ; une lecture des
  // sorties ratée, ou d'un autre dossier pendant le rechargement, n'en offre sur aucun bien. Le drapeau baissé, rien.
  const refusDuBienSortiIci = (id: string) => refusDuBienSorti(SORTIE_D_IMMOBILISATION_PREVUE,
    sortiesLues ? sortiesLues.sorties : lectureSorties?.etat === 'absentes' ? [] : null, id)
  const gestesDeSortieRetenus = lectureSorties?.etat === 'illisibles'
    ? `Les sorties du registre n’ont pas été lues en entier (${lectureSorties.motif}) : aucun geste. Rechargez la page.`
    : lectureIncomplete ?? dotationsIncompletes ?? figesIncomplets
      ? 'Une lecture est partielle (voir plus haut) : aucun geste de sortie. Rechargez la page.' : null
  // Les parts professionnelles des biens, comme Clôture les passe à la 2035 : l'absence le drapeau baissé (la fiche d'hier) ; levé, les
  // lignes de CE dossier lues en entier, sinon nulles — la fiche ne calcule rien et n'offre aucun geste (son motif s'y dit).
  const partsDesBiens = partsProfessionnellesPourLesMoteurs(lecturePartsDesBiens, dossierId)
  const gestesDeLaFicheRetenus = gestesDeSortieRetenus
    ?? (partsDesBiens === null ? `Les parts professionnelles des biens n’ont pas été lues en entier${lecturePartsDesBiens?.etat === 'illisibles'
      ? ` (${lecturePartsDesBiens.motif})` : ''} : aucun geste de sortie. Rechargez la page.` : null)
  // L'écriture de la sortie d'un bien (SORTIE3) : son état, le drapeau de la migration n° 30 levé et tout ce qui la juge lu en
  // entier — sinon nul, et l'écran ne dit ni n'offre rien de l'écriture (une lecture partielle retient déjà tout geste de sortie).
  const ecrituresSortiesLues = lectureEcrituresSorties?.etat === 'lues' && lectureEcrituresSorties.dossierId === dossierId
    ? lectureEcrituresSorties.lignes : null
  const ecritureDeLaSortieDuBien = (bien: Immobilisation): EtatDeLaSortieEcrite | null => {
    const sortie = sortieDuBien(bien.id)
    if (!sortie || ecrituresSortiesLues === null || gestesDeSortieRetenus) return null
    return etatDeLaSortieEcrite({
      sortie, bien, compteImmobilisation: compteDeLaNature(bien.nature_id, natureParId),
      mode, ouverture, frontiere, aujourdhui: aujourdHuiAParis(), plan, lignesDesSorties: ecrituresSortiesLues,
      dotationsDuBien: ecrituresDotations.filter((e) => e.immobilisation_id === bien.id),
    })
  }
  const ecrituresDesSortiesIllisibles = lectureEcrituresSorties?.etat === 'illisibles'
    ? `Les écritures des sorties n’ont pas été lues en entier (${lectureEcrituresSorties.motif}) : aucun geste d’écriture. Rechargez la page.`
    : null
  const aTraiter = dotations.filter((d) => !d.figee && d.etat !== 'ecrite')
  const aEcrire = aTraiter.filter((d) => d.etat !== 'validee' && !d.refus)
  // Ce que la Checklist réclame : un exercice révolu sans sa dotation, ou une dotation qui ne suit plus le
  // registre. La dotation de l'exercice EN COURS peut s'écrire dès aujourd'hui sans manquer encore : la
  // carte la propose sans s'alarmer, sans quoi elle serait en alerte toute l'année.
  const enDefaut = dotationsEnDefaut(dotations, anneeCourante)
  const ecritureSuspendue = dotationsIncompletes !== null
  // Le bien repris se juge sur l'ouverture et s'ajoute au registre : lus en partie l'un ou l'autre, aucun geste. Une candidate de même
  // (relecture du 12/12/2026 : elle restait offerte) : lus en partie, les pièces, le registre ou les catégories laissent paraître
  // candidate une pièce déjà immobilisée ou rangée sous un poste qui n'est pas un bien — et le geste partait. Une suspension, la même
  // phrase, pas un bandeau seul (CLAUDE.md, « une lecture partielle ne commande aucune écriture »).
  const inscriptionSuspendue = dotationsIncompletes !== null || lectureIncomplete !== null
  // L'inscription DEPUIS UNE PIÈCE attend aussi la règle du tiers (le bien repris ne lit aucune pièce).
  const inscriptionDepuisUnePieceSuspendue = inscriptionSuspendue || tiersDesPieces.nonLue !== null
  const dotationsDuBien = (id: string) => dotations.filter((d) => d.immobilisation.id === id)

  // La valeur d'un bien qui ne suit plus sa FACTURE : l'acquisition s'écrit au montant de la facture, les
  // dotations sur la valeur du registre (lib/amortissements.ts). Comptée sur le registre ENTIER, comme les
  // dotations : un mot tapé dans la recherche ne fait pas disparaître l'écart. Rien pour un bien acquis
  // avant l'ouverture du dossier : son acquisition ne s'écrit pas, la balance reprise porte sa valeur.
  const factureParPiece = new Map(piecesValidees.map((p) => [p.id, p]))
  const factureDifferente = (i: Immobilisation) =>
    i.piece_id ? montantDeFactureDifferent(i, factureParPiece.get(i.piece_id), assujettiTva, ouverture) : null
  const nbValeursHorsFacture = immobilisations.filter((i) => factureDifferente(i) != null).length

  // Changer la nature choisie pré-remplit la durée suggérée, sans écraser une durée déjà modifiée à la
  // main pour cette pièce.
  function choisirNature(pieceId: string, natureId: string) {
    setNaturesChoisies((prev) => ({ ...prev, [pieceId]: natureId }))
    const nature = natureParId.get(natureId)
    if (nature && !durees[pieceId]) {
      setDurees((prev) => ({ ...prev, [pieceId]: String(nature.duree_annees_defaut) }))
    }
  }

  // Une nature PROPRE au dossier, avec son compte : les natures communes portent le leur, et seul un
  // super-administrateur les modifie (policy de `natures_immobilisation`) — elles n'appartiennent à aucun cabinet, la
  // table n'ayant pas de `cabinet_id`, et valent pour les dossiers de tous les cabinets.
  async function ajouterNature(e: FormEvent) {
    e.preventDefault()
    if (natureEnCours.current) return
    const refus = refusNature(nouvelleNature)
    if (refus) {
      setError(refus)
      return
    }
    natureEnCours.current = true
    try {
      const { error: insertError } = await supabase.from('natures_immobilisation').insert({
        dossier_id: dossierId,
        libelle: nouvelleNature.libelle.trim(),
        duree_annees_defaut: Number(nouvelleNature.duree),
        compte_immobilisation: nouvelleNature.compte.trim(),
      })
      if (insertError) {
        // Partie sans réponse (relecture adverse du 12/12/2026), la nature a pu s'écrire : rien n'en refuse une seconde en base, et
        // un second « Ajouter » la doublait. La liste se relit sous le verrou, avant tout second envoi.
        const coupe = gesteDuCabinetCoupe(insertError, 'la nature est peut-être ajoutée')
        setError(coupe ?? echecDuGeste(`La nature n’a pas pu être ajoutée`, insertError, 'raison inconnue'))
        if (coupe) await load()
        return
      }
      setError(null)
      setNouvelleNature({ libelle: '', duree: String(DUREE_DEFAUT_ANNEES), compte: COMPTE_IMMOBILISATION_DEFAUT })
      setNatureOuverte(null)
      await load()
    } finally {
      natureEnCours.current = false
    }
  }

  // LA SAISIE D'UNE CANDIDATE, jugée sur la ligne AVANT le clic (relecture du 12/12/2026 : le refus de la nature ne se disait
  // qu'après) et de nouveau au clic. Un nombre ENTIER d'années, la règle de `refusBien` (relecture adverse du 28/11/2026) :
  // `parseInt` lisait « 2.5 » 2 et « 3 ans » 3, et le bien s'inscrivait sur une durée que personne n'avait saisie.
  function dureeSaisie(piece: Piece): number {
    const texteDuree = (durees[piece.id] ?? String(DUREE_DEFAUT_ANNEES)).trim()
    return /^\d+$/.test(texteDuree) ? Number(texteDuree) : Number.NaN
  }
  function refusDeLaCandidate(piece: Piece): string | null {
    const duree = dureeSaisie(piece)
    if (!Number.isInteger(duree) || duree < 1) return 'La durée d’amortissement est un nombre entier d’années, au moins un.'
    // La nature d'abord : c'est elle qui donne le compte d'amortissement, sans lequel la dotation du bien ne
    // pourrait pas s'écrire. L'oublier laissait le bien sans compte.
    if (!naturesChoisies[piece.id]) return 'Choisissez la nature du bien : c’est elle qui donne son compte d’amortissement.'
    return null
  }

  // SON verrou (relecture du 12/12/2026) : posé avant le premier `await`, relâché dans le `finally` APRÈS la relecture
  // attendue. Sans lui, le second clic d'un double clic partait aussi ; la base le refusait (23505) et l'écran disait
  // « déjà enregistrée » d'une inscription qui venait de réussir ; et le bouton revenait avant la relecture.
  async function enregistrer(piece: Piece) {
    // Seconde ceinture : le bouton est grisé, la suspension dite dans la carte.
    if (inscriptionEnCours.current || inscriptionDepuisUnePieceSuspendue) return
    // Seconde ceinture : le bouton d'une saisie refusée est grisé, sa raison dite sur la ligne.
    const refusSaisie = refusDeLaCandidate(piece)
    if (refusSaisie) {
      setError(refusSaisie)
      return
    }
    // Seconde ceinture : le bouton d'une candidate figée n'est pas rendu.
    const refus = refusCandidate(piece)
    if (refus) {
      setError(refus)
      return
    }
    inscriptionEnCours.current = true
    setSaving(piece.id)
    setError(null)
    try {
      const { error: insertError } = await supabase.from('immobilisations').insert({
        dossier_id: dossierId,
        piece_id: piece.id,
        nature_id: naturesChoisies[piece.id],
        // Le nom du bien, que sa dotation recopie dans son libellé, donc au FEC : le fournisseur lu, sinon « Pièce du
        // JJ/MM/AAAA », jamais le nom du fichier (JJ1Q1-Q2). Le cabinet le renomme dans le registre.
        libelle: libelleDUnePiece(pieceAuxEcritures(piece, tiersDesPieces.regle)),
        valeur: montantRetenu(piece, assujettiTva),
        date_acquisition: dateDAcquisition(piece),
        duree_annees: dureeSaisie(piece),
      })
      if (insertError) throw insertError
      await load()
    } catch (err) {
      // Contrainte unique sur piece_id (voir migration immobilisations_piece_id_unique) : deux onglets
      // ouverts ou une liste d'immobilisations lue à moitié peuvent tenter d'enregistrer la même pièce deux fois
      // (le double clic, lui, s'arrête au verrou).
      //
      // Reconnue à son CODE, jamais à l'héritage : l'erreur arrive ici par `throw insertError`, un
      // objet Postgrest NU, qui n'est pas une instance d'`Error` (voir lib/messageErreur.ts).
      if ((err as { code?: unknown } | null)?.code === '23505') {
        setError('Cette pièce a déjà été enregistrée comme immobilisation.')
        await load()
        return
      }
      // Partie sans réponse (relecture adverse du 12/12/2026), l'inscription a pu aboutir : la phrase le dit, et le registre se relit
      // sous le verrou — sinon la pièce restait candidate, et un second clic se heurtait à « déjà enregistrée ».
      const coupe = gesteDuCabinetCoupe(err, 'le bien est peut-être inscrit au registre')
      setError(coupe ?? messageErreur(err))
      if (coupe) await load()
    } finally {
      inscriptionEnCours.current = false
      setSaving(null)
    }
  }

  // PAR LA BASE, PLUS PAR UNE SUPPRESSION DIRECTE : la clé d'une dotation vers son bien est sans action, et
  // `retirer_immobilisation` retire le bien ET ses dotations écrites en une transaction — elle refuse si
  // l'une est validée. La suppression d'avant jetait son erreur : le bien réapparaissait au rechargement,
  // sans un mot. La confirmation NOMME ce qui part avec lui.
  async function retirer(i: Immobilisation) {
    if (ecritureEnCours.current) return
    // Seconde ceinture : le bouton d'un bien figé n'est pas rendu.
    if (figes.has(i.id)) {
      setError(phraseBienFige(figes.get(i.id)!))
      return
    }
    const sorti = refusDuBienSortiIci(i.id)
    if (sorti) {
      setError(sorti)
      return
    }
    const sesDotations = ecrituresDotations.filter((e) => e.immobilisation_id === i.id)
    // La phrase « la pièce redevient une charge » suppose qu'il RESTE une pièce. Sur une
    // immobilisation dont le justificatif a été supprimé — l'état que signale
    // `immobilisationSansJustificatif`, et dont l'action recommandée EST ce bouton — elle est
    // fausse, et elle rassure à l'envers : rien ne redevient une charge, et le retrait efface la
    // dernière trace comptable de la dépense (plus de pièce, donc plus d'amortissement non plus).
    //
    // Un bien repris, inscrit sans pièce (IMMO-Q2), n'a ni pièce qui redevienne une charge, ni justificatif supprimé : la
    // balance reprise garde sa valeur et son amortissement antérieur, et seules ses dotations quittent la 2035.
    // L'ouverture lue en partie (immobilisations#1) : un bien sans pièce peut être repris ou avoir perdu son justificatif — la
    // confirmation tait ce qu'elle ne sait pas, comme la phrase des dotations.
    const confirmation = !ouvertureLue && i.piece_id == null
      ? 'Retirer cette immobilisation ? Elle n’a pas de pièce, et sa nature n’a pas pu être lue (bien repris ou justificatif '
        + 'supprimé : l’ouverture du dossier n’a pas pu être lue en entier). Ses dotations ne seront plus comptées en case CH.'
      : bienReprisSansPiece(i, ouverture)
      ? 'Retirer ce bien repris ? La balance reprise garde sa valeur et son amortissement antérieur, mais ses dotations ne '
        + 'seront plus comptées en case CH.'
      : immobilisationSansJustificatif(i, ouverture)
        ? 'Retirer cette immobilisation ? Son justificatif a déjà été supprimé : l’amortissement '
          + 'disparaît de la 2035 et rien ne le remplace — cette dépense ne sera plus comptée nulle part.'
        : 'Retirer cette immobilisation ? La pièce redevient une charge courante ordinaire.'
    // Sur une lecture partielle des dotations, la liste des exercices pourrait en oublier : on ne la cite
    // pas, et on dit pourquoi. La base, elle, les retire toutes.
    const exercices = [...new Set(sesDotations.map((e) => anneeDe(e.date)))].sort((a, b) => a - b)
    const dotationsQuiPartent = dotationsIncompletes
      ? ' Ses dotations écrites au brouillon partent avec lui — leur liste n’a pas pu être lue en entier.'
      : exercices.length > 0
        ? ` Ses dotations écrites au brouillon (${exercices.join(', ')}) partent avec lui.`
        : ''
    if (!window.confirm(confirmation + dotationsQuiPartent)) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      const { error: erreurRetrait } = await supabase.rpc('retirer_immobilisation', { p_immobilisation_id: i.id })
      if (erreurRetrait) setError(echecDuGeste(`Le bien n’a pas pu être retiré`, erreurRetrait, 'raison inconnue'))
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Ce que la base refuserait d'une modification, au-delà de `refusBien` : un bien figé ne change plus du tout, et la
  // date d'acquisition d'un autre ne se porte plus dans un exercice figé — « une modification n'est jugée que sur ce
  // qu'elle change » (`garder_bien_valide`) : un bien ancien garde sa date, et le reste se modifie.
  function refusEdition(id: string, dateAcquisition: string): string | null {
    const annee = figes.get(id)
    if (annee !== undefined) return phraseBienFige(annee)
    const origine = immobilisations.find((x) => x.id === id)
    if (!origine || dateAcquisition === origine.date_acquisition) return null
    const fige = dateFigee(dateAcquisition, anneesValidees)
    if (fige) return `${fige} : la date d’acquisition d’un bien ne s’y porte plus.`
    // Un bien repris sans pièce (IMMO-Q2) le reste : porté après l'ouverture, il deviendrait un bien sans justificatif.
    if (ouverture && bienReprisSansPiece(origine, ouverture) && dateAcquisition >= ouverture) {
      return `Ce bien repris n’a pas de pièce : sa date d’acquisition reste avant l’ouverture du dossier, le ${formatDate(ouverture)}.`
    }
    // La préparée 73 (MIXTE5-Q1 (A)) : une date qui passerait après une part professionnelle du bien, aux mots de la base, sous le
    // drapeau de la 65 (`partsDesBiens`, leur absence le drapeau baissé ; nulles, non lues en entier : la date ne change pas).
    return refusDeLaDateDAcquisition(id, origine.date_acquisition, dateAcquisition, partsDesBiens)
  }

  // LE 31 DÉCEMBRE DU CUMUL D'UN BIEN INSCRIT APRÈS LA VALIDATION (BIENREPRIS2-Q1 (B)) : la fin du dernier exercice validé, le
  // drapeau levé et un exercice validé ; nul sinon, le formulaire d'hier.
  const cumulApresLaValidation = dateDuCumulApresLaValidation(ouverture, frontiere)

  // La date du cumul que la fiche d'un bien écrit : celle qu'il porte, pour un bien inscrit après la validation — la n° 142 ne
  // l'admet qu'à elle —, sinon le 31 décembre de la reprise, comme hier.
  function champsDuCumulDeLaFiche(origine: Immobilisation, texte: string) {
    return bienInscritApresLaValidation(origine, ouverture, frontiere)
      ? champsDuCumulApresLaValidation(texte, origine.cumul_repris_au!) : champsDuCumulRepris(texte, ouverture)
  }

  // CE QUE LA BASE REFUSERAIT D'UN BIEN REPRIS, au-delà de `refusBienRepris` : un bien acquis dans un exercice validé ne
  // s'inscrit plus au registre (`garder_bien_valide`) — les mots de la base. Puis, le drapeau levé, ce qu'elle refuserait de son
  // cumul repris (EXP58-Q5) : ses trois contraintes, puis sa garde (`garder_cumul_repris`), sur la saisie telle qu'elle part.
  function refusDuBienRepris(b: BienEnEdition): string | null {
    const refus = refusBienRepris(b, ouverture)
    if (refus) return refus
    const fige = dateFigee(b.dateAcquisition, anneesValidees)
    if (fige) {
      // BIENREPRIS2-Q1 (B), le drapeau levé : un exercice validé, le bien s'inscrit encore, son cumul au dernier 31 décembre validé
      // (la préparée n° 142) ; sans lui, le refus d'hier, aux mots de la base.
      if (cumulApresLaValidation === null) return `${fige} : un bien acquis dans cet exercice ne s’inscrit plus au registre.`
      return refusDuBienReprisApresLaValidation(b, cumulApresLaValidation)
        ?? refusDuCumulFige(null, champsDuCumulApresLaValidation(b.cumulRepris, cumulApresLaValidation), anneesValidees)
    }
    if (!CUMUL_REPRIS_PREVU) return null
    return refusCumulRepris(b, ouverture) ?? refusDuCumulFige(null, champsDuCumulRepris(b.cumulRepris, ouverture), anneesValidees)
  }

  // LE CUMUL REPRIS DANS LA FICHE D'UN BIEN (EXP58-Q5), le drapeau levé : un bien acquis au plus tard le 31 décembre de la reprise
  // peut le porter — avec ou sans pièce : son acquisition est dans la balance reprise ; et un bien qui en porte un le montre
  // toujours, pour qu'il se corrige ou se retire (une ouverture changée depuis, ou plus d'ouverture du tout). Ailleurs, ni champ
  // ni colonne écrite : le bien garde ce qu'il porte.
  function cumulDansLaFiche(origine: Immobilisation, b: BienEnEdition): boolean {
    if (!CUMUL_REPRIS_PREVU) return false
    return origine.cumul_repris_au != null || (ouverture !== null && b.dateAcquisition <= dateDuCumulRepris(ouverture))
  }

  // Ce que la base refuserait du cumul repris de la fiche, dit avant le clic : ses contraintes, sur la valeur, les dates et la
  // durée telles qu'elles partent, puis la garde, qui le fige une fois validé un exercice qui suit sa date.
  function refusDuCumulDeLaFiche(id: string, b: BienEnEdition): string | null {
    const origine = immobilisations.find((x) => x.id === id)
    if (!origine || !cumulDansLaFiche(origine, b)) return null
    const refus = bienInscritApresLaValidation(origine, ouverture, frontiere)
      ? refusDuCumulReprisAu(b, origine.cumul_repris_au!) : refusCumulRepris(b, ouverture)
    // Un bien qui porte une écriture validée : la phrase de `garder_bien_valide`, qui refuse avant la garde du cumul (R2-cumul).
    return refus ?? refusDuCumulDansLaFiche(origine, champsDuCumulDeLaFiche(origine, b.cumulRepris), anneesValidees, figes.get(id))
  }

  // INSCRIRE UN BIEN REPRIS, SANS PIÈCE (IMMO-Q2) : un bien acquis avant l'ouverture, que la balance reprise porte. Rien
  // d'autre ne s'écrit : son acquisition est dans les à-nouveaux, et ses dotations s'écriront par « Écrire les N », comme
  // celles de tout bien. Aucun geste sur une lecture partielle : l'ouverture qui le juge en fait partie.
  async function inscrireBienRepris(e: FormEvent) {
    e.preventDefault()
    if (!bienRepris || bienReprisEnCours.current || inscriptionSuspendue) return
    const refus = refusDuBienRepris(bienRepris)
    if (refus) {
      setError(refus)
      return
    }
    bienReprisEnCours.current = true
    setBienReprisEnregistrement(true)
    try {
      const { error: erreurInscription } = await supabase.from('immobilisations').insert({
        dossier_id: dossierId,
        piece_id: null,
        nature_id: bienRepris.natureId,
        libelle: bienRepris.libelle.trim(),
        valeur: Math.round(valeurSaisie(bienRepris.valeur) * 100) / 100,
        date_acquisition: bienRepris.dateAcquisition,
        date_mise_en_service: bienRepris.dateMiseEnService || null,
        duree_annees: Number(bienRepris.duree),
        // Le drapeau baissé, aucune des deux colonnes : elles n'existent pas encore, et l'insertion entière serait refusée.
        // Un exercice validé, le drapeau de la n° 142 levé : le cumul au dernier 31 décembre validé (BIENREPRIS2-Q1 (B)).
        ...(cumulApresLaValidation !== null ? champsDuCumulApresLaValidation(bienRepris.cumulRepris, cumulApresLaValidation)
          : CUMUL_REPRIS_PREVU ? champsDuCumulRepris(bienRepris.cumulRepris, ouverture) : {}),
      })
      if (erreurInscription) {
        // Partie sans réponse (relecture adverse du 12/12/2026), le bien a pu s'inscrire : sans pièce, rien n'en refuse un second en
        // base, et un second clic l'inscrivait deux fois — ses dotations deux fois en CH. Le registre se relit sous le verrou.
        const coupe = gesteDuCabinetCoupe(erreurInscription, 'le bien repris est peut-être inscrit')
        setError(coupe ?? echecDuGeste(`Le bien repris n’a pas pu être inscrit`, erreurInscription, 'raison inconnue'))
        if (coupe) await load()
        return
      }
      setError(null)
      setBienRepris(null)
      await load()
    } finally {
      bienReprisEnCours.current = false
      setBienReprisEnregistrement(false)
    }
  }

  function ouvrirEdition(i: Immobilisation) {
    // Seconde ceinture : le bouton d'un bien sorti n'est pas rendu.
    const sorti = refusDuBienSortiIci(i.id)
    if (sorti) {
      setError(sorti)
      return
    }
    setError(null)
    setEdition({
      id: i.id,
      bien: {
        libelle: i.libelle, natureId: i.nature_id ?? '', valeur: nombreEnSaisie(i.valeur), dateAcquisition: i.date_acquisition,
        dateMiseEnService: i.date_mise_en_service ?? '', duree: String(i.duree_annees),
        cumulRepris: i.cumul_repris != null ? nombreEnSaisie(i.cumul_repris) : '',
      },
    })
  }

  // Ce que la fiche refuserait de la saisie telle qu'elle partirait, hors du cumul repris (dit dans son bloc) : dit dans la fiche, avant
  // le clic (relecture adverse du 12/12/2026) — après le clic, le message de l'onglet le disait au-dessus de la carte des dotations,
  // loin de la ligne où l'on venait de cliquer.
  const refusDeLaSaisie = (id: string, b: BienEnEdition): string | null =>
    refusBien({ libelle: b.libelle, valeur: b.valeur, dateAcquisition: b.dateAcquisition, dateMiseEnService: b.dateMiseEnService, duree: b.duree })
      ?? refusEdition(id, b.dateAcquisition)

  // Modifier un bien ne réécrit PAS ses dotations : le tableau les dira « à réécrire », et c'est le clic sur
  // « Écrire les N » qui les remplace. Une modification n'écrit rien d'autre que le bien.
  async function enregistrerEdition(e: FormEvent) {
    e.preventDefault()
    if (!edition || ecritureEnCours.current) return
    const b = edition.bien
    const refus = refusDuBienSortiIci(edition.id) ?? refusDeLaSaisie(edition.id, b) ?? refusDuCumulDeLaFiche(edition.id, b)
    if (refus) {
      setError(refus)
      return
    }
    const origine = immobilisations.find((x) => x.id === edition.id)
    // Le bien n'est plus dans la liste relue (retiré depuis) : rien à écrire, et la fiche se ferme sur une liste à jour.
    if (!origine) {
      setError('Ce bien n’est plus au registre : il a été retiré depuis la lecture de la liste.')
      setEdition(null)
      return
    }
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      // LA MISE À JOUR RETIENT LE BIEN TEL QUE LU (relecture adverse du 28/11/2026) : tout ce que la fiche réécrit — libellé,
      // nature, valeur, dates, durée, et le cumul repris quand la fiche le porte. Sans elle, une fiche ouverte dans un second
      // onglet ÉCRASAIT, champ par champ, un bien modifié depuis ; et une mise à jour que la base n'applique pas ne lève rien,
      // la fiche se fermait sur « enregistré ». La ligne rendue dit qu'elle l'a été ; aucune, qu'elle ne l'a pas été.
      const avecCumul = cumulDansLaFiche(origine, b)
      let requete = supabase.from('immobilisations').update({
        libelle: b.libelle.trim(),
        nature_id: b.natureId || null,
        valeur: Math.round(valeurSaisie(b.valeur) * 100) / 100,
        date_acquisition: b.dateAcquisition,
        date_mise_en_service: b.dateMiseEnService || null,
        duree_annees: Number(b.duree),
        // Le cumul repris, quand la fiche le montre (le champ vide le retire) ; sinon rien de lui ne part — le drapeau baissé,
        // les colonnes n'existent pas encore.
        ...(avecCumul ? champsDuCumulDeLaFiche(origine, b.cumulRepris) : {}),
      }).eq('id', origine.id).eq('libelle', origine.libelle).eq('valeur', origine.valeur)
        .eq('date_acquisition', origine.date_acquisition).eq('duree_annees', origine.duree_annees)
      requete = origine.nature_id == null ? requete.is('nature_id', null) : requete.eq('nature_id', origine.nature_id)
      requete = origine.date_mise_en_service == null
        ? requete.is('date_mise_en_service', null)
        : requete.eq('date_mise_en_service', origine.date_mise_en_service)
      // Les deux colonnes du cumul, seulement quand la fiche les écrit et que la lecture les porte.
      if (avecCumul && origine.cumul_repris !== undefined && origine.cumul_repris_au !== undefined) {
        requete = origine.cumul_repris == null ? requete.is('cumul_repris', null) : requete.eq('cumul_repris', origine.cumul_repris)
        requete = origine.cumul_repris_au == null ? requete.is('cumul_repris_au', null) : requete.eq('cumul_repris_au', origine.cumul_repris_au)
      }
      const { data: modifie, error: erreurModification } = await requete.select('id').maybeSingle()
      if (erreurModification) {
        // Partie sans réponse (relecture adverse du 12/12/2026), la modification a pu s'écrire : le registre se relit sous le verrou,
        // la fiche gardée ouverte sur la saisie — un second envoi part alors de la version relue (`origine` se relit au clic), et
        // écrit ce qui manque ou réécrit la même chose, au lieu de se dire « changé depuis sa lecture ».
        const coupe = gesteDuCabinetCoupe(erreurModification, 'le bien est peut-être modifié')
        setError(coupe ?? echecDuGeste(`Le bien n’a pas pu être modifié`, erreurModification, 'raison inconnue'))
        if (coupe) await load()
        return
      }
      if (!modifie) {
        setError('Le bien n’a pas été modifié : il a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. La liste est relue : vérifiez-le, puis recommencez.')
        setEdition(null)
        await load()
        return
      }
      setError(null)
      setEdition(null)
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Chaque dotation par la fonction de la base, une à une : elle refait le calcul, vérifie l'écriture et
  // remplace celle qui ne correspond plus — une dotation à retirer part avec une écriture vide. Un refus
  // n'interrompt pas le lot, et se dit ; une coupure de la connexion l'arrête, et se dit. Le verrou se relâche APRÈS la relecture : relâché avant, la carte
  // montrerait encore « Écrire les N » sur des dotations déjà écrites, le temps qu'elle revienne.
  async function ecrireLesDotations() {
    if (ecritureEnCours.current || ecritureSuspendue || aEcrire.length === 0) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      const echecs: string[] = []
      let ecrites = 0
      let coupure: string | null = null
      for (const d of aEcrire) {
        const { error: erreurEcriture } = await supabase.rpc('ecrire_dotation_amortissement', {
          p_immobilisation_id: d.immobilisation.id,
          p_annee: d.annee,
          p_ecritures: d.attendues ?? [],
        })
        // UNE COUPURE N'EST PAS UN REFUS, ET LE LOT S'ARRÊTE LÀ (relectures adverses des 12 et 13/12/2026, la règle des virements et des
        // forfaits de la carte Véhicules) : la base a pu écrire sans que la réponse revienne, et les suivantes partiraient dans le même vide.
        coupure = erreurEcriture ? gesteDuCabinetCoupe(erreurEcriture, aEcrire.length === 1
          ? 'l’écriture de la dotation est peut-être faite'
          : 'l’écriture de la dotation en cours est peut-être faite, les suivantes n’ont pas été envoyées', 'la carte') : null
        if (coupure !== null) break
        if (erreurEcriture) echecs.push(`${d.immobilisation.libelle} (${d.annee}) : ${messageErreur(erreurEcriture, 'raison inconnue')}`)
        else ecrites += 1
      }
      setError(coupure !== null
        ? `Dotations écrites : ${ecrites} sur ${aEcrire.length} avant la coupure. ${coupure}`
          + (echecs.length > 0 ? ` Avant elle, ${accorderLeGroupe(echecs.length, 'refus')} : ${echecs.join(' ; ')}` : '')
        : echecs.length > 0
          ? `Dotations écrites : ${ecrites} sur ${aEcrire.length}.`
            + ` Refusée${echecs.length > 1 ? 's' : ''} par la base : ${echecs.join(' ; ')}`
          : null)
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  function basculerPlan(id: string) {
    setPlansOuverts((prev) => {
      const suivant = new Set(prev)
      if (suivant.has(id)) suivant.delete(id)
      else suivant.add(id)
      return suivant
    })
  }

  // Ce que dit le tableau d'un exercice de son plan : l'état de son écriture, ou pourquoi il n'en a pas. Un exercice
  // figé par la validation dit ce qui y est — sa dotation validée, ou son absence —, sans mot qui appelle un geste :
  // la base n'y écrit plus (la phrase de la base en infobulle).
  function etatDeLExercice(i: Immobilisation, annee: number): { texte: string; titre?: string } {
    const d = dotationsDuBien(i.id).find((x) => x.annee === annee)
    if (d?.figee) {
      const titre = `${dateFigee(dateDeLaDotation(annee), anneesValidees)} : aucune écriture ne s’y passe plus.`
      if (d.presentes.length === 0) return { texte: 'Non écrite', titre }
      return { texte: d.etat === 'ecrite' ? 'Validée' : LIBELLE_ETAT[d.etat], titre }
    }
    if (d) return { texte: LIBELLE_ETAT[d.etat] }
    if (annee > anneeCourante) return { texte: 'À venir' }
    if (ouverture && dateDeLaDotation(annee) < ouverture) return { texte: 'Dans les à-nouveaux' }
    return { texte: '—' }
  }

  const compteDe = (n: NatureImmobilisation) => `${n.compte_immobilisation} → ${compteAmortissement(n.compte_immobilisation)}`

  const formulaireNature = (
    <form onSubmit={ajouterNature} aria-label="Ajouter une nature" style={{ marginBottom: 12 }}>
      <div className="field-row aligne-bas">
        <label className="field">
          Nom
          <input value={nouvelleNature.libelle} placeholder="Matériel médical, mobilier…" onChange={(e) => setNouvelleNature({ ...nouvelleNature, libelle: e.target.value })} />
        </label>
        <label className="field">
          Durée usuelle (années)
          <ChampNombre regles={ENTIER_POSITIF} value={nouvelleNature.duree} onChange={(e) => setNouvelleNature({ ...nouvelleNature, duree: e.target.value })} />
        </label>
        <label className="field">
          Compte d’immobilisation
          <input inputMode="numeric" value={nouvelleNature.compte} onChange={(e) => setNouvelleNature({ ...nouvelleNature, compte: e.target.value })} />
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary btn-sm">Ajouter</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setNatureOuverte(null)}>Annuler</button>
        </div>
      </div>
    </form>
  )

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les immobilisations, les pièces validées ou les catégories"
        motif={lectureIncomplete}
        consequence={
          'Le tableau d’amortissement et le total des dotations ci-dessous portent donc sur une partie ' +
          'du dossier, une pièce déjà immobilisée peut réapparaître dans les candidates, et ni une candidate ni un bien repris '
          + 'ne s’inscrivent.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les écritures validées du dossier"
        motif={figesIncomplets}
        consequence={
          'Un bien ou une pièce qu’un exercice validé a figés peuvent donc paraître encore modifiables : l’application refusera '
          + 'de les modifier, et le dira.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les dotations écrites au brouillon, les natures, les immobilisations ou l’ouverture du dossier"
        motif={dotationsIncompletes}
        consequence={
          'L’état des dotations ci-dessous peut être faux — une dotation écrite peut y paraître à écrire — : '
          + 'leur écriture est suspendue jusqu’au rechargement de la page.'
        }
      />
      <BrouillonBanner />

      {candidates.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ marginTop: 0 }}>Candidates à l'immobilisation</h3>
            {natureOuverte !== 'candidates' && (
              <button className="btn btn-outline btn-sm" onClick={() => setNatureOuverte('candidates')}>+ Nature</button>
            )}
          </div>
          {natureOuverte === 'candidates' && formulaireNature}
          <p className="muted">
            Achats validés de {formatMoney(SEUIL_IMMOBILISATION)} ou plus — ni ventes, ni notes de frais, ni pièces rangées sous un
            loyer, une assurance, des honoraires, des impôts, des cotisations ou des frais financiers. À vous de décider si c'est un
            investissement (matériel, véhicule…) ou une simple charge importante. La nature suggère une
            durée usuelle, toujours modifiable, et donne le compte du bien. {assujettiTva
              ? 'Montants hors taxes : le dossier est redevable et récupère la TVA.'
              : 'Montants TVA comprise : le dossier ne récupère pas la TVA, elle fait partie du prix.'}
          </p>
          {/* NOT-032 et NOT-033 (comparaison n° 8) : les biens qui doivent, peuvent ou ne peuvent jamais s'inscrire, et ce que
              l'inscription emporte (notice 2035, B ; lib/inscriptionAuRegistre.ts). */}
          <p className="muted">{PHRASE_DE_L_INSCRIPTION_AU_REGISTRE}</p>
          {/* NOT-076, BNC-034 et BNC-035 (comparaisons n° 8 et n° 1) : la subvention d'équipement et l'aide à l'informatisation,
              en trésorerie (BOI-BNC-BASE-20-20 ; lib/subventionsDEquipement.ts). */}
          {phraseDesSubventionsDEquipement(mode) && <p className="muted">{phraseDesSubventionsDEquipement(mode)}</p>}
          {/* FRA-029 et FRA-033 (comparaison n° 8) : le local du propriétaire, le matériel loué, l'entretien et l'amélioration,
              en trésorerie (BOI-BNC-BASE-40-60-30 ; lib/localEtMaterielProfessionnels.ts). */}
          {phraseDuLocalEtDuMateriel(mode) && <p className="muted">{phraseDuLocalEtDuMateriel(mode)}</p>}
          {inscriptionSuspendue && <p className="error-text">{PHRASE_DE_L_INSCRIPTION_SUSPENDUE}</p>}
          {!inscriptionSuspendue && tiersDesPieces.nonLue !== null && <p className="muted">{phraseDuTiersNonLu(tiersDesPieces.nonLue)}</p>}
          {/* Dans un conteneur qui défile, comme les autres tableaux : avec le panneau de droite ouvert,
              la colonne du bouton débordait du panneau central et passait sous le volet. Et
              `table-formulaire` : une ligne se REMPLIT, donc dans une carte étroite — téléphone, volet
              ouvert — elle se replie en fiche empilée (`table-empilable`) au lieu de se comprimer
              jusqu'à couper le bouton. `tableau-adaptable` est l'enveloppe dont la largeur en décide —
              voir index.css. */}
          <div className="table-scroll tableau-adaptable">
            <table className="table-formulaire table-empilable">
              <thead>
                <tr>
                  <th>Pièce</th>
                  <th>Montant</th>
                  <th style={{ width: 200 }}>Nature</th>
                  <th style={{ width: 110 }}>Durée (années)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((p) => (
                  <tr key={p.id}>
                    <td className="nom-fichier" data-libelle="Pièce">{p.tiers ?? p.nom_fichier}</td>
                    <td data-libelle="Montant">{formatMoney(montantRetenu(p, assujettiTva))}</td>
                    <td data-libelle="Nature">
                      <select
                        aria-label={`Nature de ${p.tiers ?? p.nom_fichier}`}
                        style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '5px 8px' }}
                        value={naturesChoisies[p.id] ?? ''}
                        disabled={refusCandidate(p) !== null}
                        onChange={(e) => choisirNature(p.id, e.target.value)}
                      >
                        <option value="">— Choisir —</option>
                        {natures.map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
                      </select>
                    </td>
                    <td data-libelle="Durée (années)">
                      <ChampNombre
                        regles={ENTIER_POSITIF}
                        aria-label={`Durée de ${p.tiers ?? p.nom_fichier}`}
                        style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '5px 8px' }}
                        placeholder={String(DUREE_DEFAUT_ANNEES)}
                        value={durees[p.id] ?? ''}
                        disabled={refusCandidate(p) !== null}
                        onChange={(e) => setDurees((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      />
                    </td>
                    <td className="td-action">
                      {refusCandidate(p) ? (
                        <span className="muted" style={{ fontSize: '0.85em' }}>{refusCandidate(p)}</span>
                      ) : (
                        <>
                          <button className="btn btn-outline btn-sm" disabled={saving !== null || inscriptionDepuisUnePieceSuspendue || refusDeLaCandidate(p) !== null} onClick={() => enregistrer(p)}>
                            {saving === p.id ? 'Enregistrement…' : 'Enregistrer comme immobilisation'}
                          </button>
                          {refusDeLaCandidate(p) && (
                            <div className="muted" style={{ fontSize: '0.85em', marginTop: 4 }}>{refusDeLaCandidate(p)}</div>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LE BIEN REPRIS, SANS PIÈCE (IMMO-Q2) : seulement dans un dossier ouvert par une balance reprise — ailleurs, tout bien
          a sa facture, et s'inscrit depuis elle. */}
      {!loading && ouverture !== null && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ marginTop: 0 }}>Biens d’avant la reprise</h3>
            {bienRepris === null && (
              <button
                className="btn btn-outline btn-sm"
                disabled={inscriptionSuspendue}
                onClick={() => { setError(null); setBienRepris(BIEN_REPRIS_VIDE) }}
              >
                Ajouter un bien repris
              </button>
            )}
          </div>
          <p className="muted">
            Un bien acquis avant l’ouverture du dossier, le {formatDate(ouverture)}, est déjà dans la balance reprise : sa valeur
            et son amortissement antérieur y sont. Il s’inscrit ici sans pièce — sa facture a pu être perdue, ou l’ancien logiciel
            l’a immobilisé sous {formatMoney(SEUIL_IMMOBILISATION)} — et son acquisition ne s’écrit pas : seules ses dotations à
            partir de l’ouverture s’écrivent, et comptent en case CH. Saisissez la valeur, les dates et la durée de l’ancien tableau
            d’amortissement{CUMUL_REPRIS_PREVU
              ? `, et le cumul de ses amortissements au ${formatDate(dateDuCumulRepris(ouverture))} : le plan continue depuis lui`
              : ''}. Un bien acquis depuis l’ouverture s’inscrit depuis sa facture, parmi les candidates.
          </p>
          {inscriptionSuspendue && (
            <p className="error-text">{PHRASE_DE_L_INSCRIPTION_SUSPENDUE}</p>
          )}
          {bienRepris !== null && (
            <form onSubmit={inscrireBienRepris} aria-label="Ajouter un bien repris">
              <div className="field-row">
                <label className="field">
                  Libellé
                  <input value={bienRepris.libelle} onChange={(e) => setBienRepris({ ...bienRepris, libelle: e.target.value })} />
                </label>
                <label className="field">
                  Nature
                  <select value={bienRepris.natureId} onChange={(e) => {
                    const nature = natureParId.get(e.target.value)
                    // La durée usuelle de la nature, sans écraser une durée déjà changée.
                    const duree = nature && bienRepris.duree === BIEN_REPRIS_VIDE.duree ? String(nature.duree_annees_defaut) : bienRepris.duree
                    setBienRepris({ ...bienRepris, natureId: e.target.value, duree })
                  }}>
                    <option value="">— Choisir —</option>
                    {natures.map((n) => <option key={n.id} value={n.id}>{n.libelle} ({n.compte_immobilisation})</option>)}
                  </select>
                </label>
                <label className="field">
                  Valeur brute
                  <ChampNombre regles={MONTANT_POSITIF} value={bienRepris.valeur} onChange={(e) => setBienRepris({ ...bienRepris, valeur: e.target.value })} />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  Acquisition
                  <input type="date" value={bienRepris.dateAcquisition} onChange={(e) => setBienRepris({ ...bienRepris, dateAcquisition: e.target.value })} />
                </label>
                <label className="field">
                  Mise en service
                  <input type="date" value={bienRepris.dateMiseEnService} onChange={(e) => setBienRepris({ ...bienRepris, dateMiseEnService: e.target.value })} />
                </label>
                <label className="field">
                  Durée (années)
                  <ChampNombre regles={ENTIER_POSITIF} value={bienRepris.duree} onChange={(e) => setBienRepris({ ...bienRepris, duree: e.target.value })} />
                </label>
              </div>
              {/* UN EXERCICE VALIDÉ (BIENREPRIS2-Q1 (B)), le drapeau de la n° 142 levé : le cumul au dernier 31 décembre validé,
                  obligatoire, et ce que l'inscription fait et ne fait pas, dit avant le clic. */}
              {cumulApresLaValidation !== null && ouverture !== null && (
                <>
                  <div className="field-row">
                    <label className="field">
                      Amortissements cumulés au {formatDate(cumulApresLaValidation)}
                      <ChampNombre
                        regles={MONTANT_POSITIF} value={bienRepris.cumulRepris} placeholder="Obligatoire"
                        onChange={(e) => setBienRepris({ ...bienRepris, cumulRepris: e.target.value })}
                      />
                    </label>
                  </div>
                  <p className="muted">{cumulASaisirApresLaValidation(cumulApresLaValidation)}</p>
                  <p className="muted" data-bien-repris-apres-la-validation>{ceQueFaitLInscriptionApresLaValidation(cumulApresLaValidation)}</p>
                  <p className="muted">{ceQueNeFaitPasLInscriptionApresLaValidation(ouverture, cumulApresLaValidation)}</p>
                </>
              )}
              {/* LE CUMUL REPRIS (EXP58-Q5), derrière son drapeau : celui de l'ancien tableau, au 31 décembre de la reprise. */}
              {CUMUL_REPRIS_PREVU && cumulApresLaValidation === null && (
                <>
                  <div className="field-row">
                    <label className="field">
                      Amortissements cumulés au {formatDate(dateDuCumulRepris(ouverture))}
                      <ChampNombre
                        regles={MONTANT_POSITIF} value={bienRepris.cumulRepris} placeholder="Vide : recalculé"
                        onChange={(e) => setBienRepris({ ...bienRepris, cumulRepris: e.target.value })}
                      />
                    </label>
                  </div>
                  <p className="muted">{phraseDuCumulRepris(ouverture)}</p>
                </>
              )}
              {refusDuBienRepris(bienRepris) && (
                <p className="muted">{refusDuBienRepris(bienRepris)}</p>
              )}
              {/* Un bien de même libellé, valeur et date déjà au registre lu en entier : une attention, jamais un refus (12/12/2026,
                  lib/bienReprisDejaAuRegistre.ts). Sans pièce, rien ne l'oppose en base, et ses dotations compteraient deux fois. */}
              {avisDuBienReprisEnDouble(bienRepris, inscriptionSuspendue ? null : immobilisations) && (
                <p className="muted" data-avis-du-bien-repris-en-double>{avisDuBienReprisEnDouble(bienRepris, inscriptionSuspendue ? null : immobilisations)}</p>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={bienReprisEnregistrement || inscriptionSuspendue || refusDuBienRepris(bienRepris) !== null}>
                  {bienReprisEnregistrement ? 'Inscription…' : 'Inscrire le bien repris'}
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setBienRepris(null)}>Annuler</button>
              </div>
            </form>
          )}
        </div>
      )}

      {error && <p className="error-text">{error}</p>}

      {!loading && aTraiter.length > 0 && (
        <div className="card" style={{ marginBottom: 20, ...(enDefaut.length > 0 ? { borderLeft: '3px solid var(--color-warning)' } : {}) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ marginTop: 0 }}>Dotations aux amortissements à écrire ({aTraiter.length})</h3>
            {aEcrire.length > 0 && (
              <button
                className="btn btn-primary btn-sm"
                disabled={enCours || ecritureSuspendue}
                onClick={ecrireLesDotations}
              >
                {enCours ? 'Écriture…' : aEcrire.length === 1 ? 'Écrire cette dotation' : `Écrire les ${aEcrire.length}`}
              </button>
            )}
          </div>
          <p className="muted">
            Chaque dotation s’écrit au 31 décembre de son exercice : le compte {plan.dotations_amortissements} au débit, le compte
            d’amortissement du bien au crédit — celui que sa nature donne. Elle compte prorata temporis depuis la
            mise en service{CUMUL_REPRIS_PREVU ? ', ou, pour un bien repris qui le porte, depuis le cumul de l’ancien tableau' : ''},
            et le FEC la porte au journal des opérations diverses. Celle de l’exercice en cours
            peut s’écrire dès aujourd’hui ; la Checklist ne la réclame qu’une fois l’exercice fini. Un exercice
            tenu dans un autre logiciel s’ouvre par une balance reprise (onglet Informations) : ses dotations sont
            alors dans les à-nouveaux, et ne se demandent plus ici.
          </p>
          {enDefaut.length > 0 && (
            <p><strong>{phraseEnDefaut(enDefaut.length)}</strong></p>
          )}
          {ecritureSuspendue && (
            <p className="error-text">Écriture suspendue : une lecture est partielle (voir plus haut). Rechargez la page.</p>
          )}
          {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, l'état de la dotation — ce qui dit si elle
              est à écrire ou à réécrire — sortait de la vue de quelques pixels. La carte a sa marge : les fiches n'ont pas de jeu. */}
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu" aria-label="Dotations à écrire">
              <thead>
                <tr>
                  <th>Bien</th>
                  <th>Exercice</th>
                  <th style={{ textAlign: 'right' }}>Dotation</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                {aTraiter.map((d: DotationDuRegistre) => (
                  <tr key={`${d.immobilisation.id}-${d.annee}`}>
                    <td data-libelle="Bien">{d.immobilisation.libelle}</td>
                    <td data-libelle="Exercice">{d.annee}{d.annee === anneeCourante ? ' (en cours)' : ''}</td>
                    <td data-libelle="Dotation" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(d.montant)}</td>
                    <td data-libelle="État">
                      {/* Une `div` : repliée, la cellule est une rangée flex, et le refus serait une pièce à part. */}
                      <div>
                        {LIBELLE_ETAT[d.etat]}
                        {d.refus && <div className="muted" style={{ fontSize: '0.85em' }}>{d.refus}</div>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnneeTabs annees={anneesDisponibles} valeur={anneeFilter} onChange={setAnneeFilter} />

      {nbValeursHorsFacture > 0 && (
        <p className="muted" style={{ marginTop: 0 }}>
          {nbValeursHorsFacture === 1 ? 'Un bien n’est pas enregistré' : `${nbValeursHorsFacture} biens ne sont pas enregistrés`} au
          montant de {nbValeursHorsFacture === 1 ? 'sa facture' : 'leur facture'} (badge « Facture : … ») : l’acquisition s’écrit au
          montant de la facture{assujettiTva ? ' hors taxe' : ''}, les dotations sur la valeur du registre, et le compte du bien ne se
          recoupe plus avec son amortissement. Corriger la valeur — ou, si la facture porte aussi des charges, savoir qu’elle
          s’écrit en entier sur le compte du bien.
        </p>
      )}

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher un libellé, une nature, un montant…"
          affiches={immobilisationsAffichees.length}
          total={immobilisationsFiltrees.length}
        />
      </div>

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : huit colonnes et trois boutons ne tiennent ni dans un téléphone
          ni, volet de droite ouvert, dans le panneau central — « Tableau », « Modifier » et « Retirer » passaient derrière un
          défilement latéral que rien n'annonce. `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur
          donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : immobilisationsAffichees.length === 0 ? (
          <div className="empty-state">
            {recherche.trim()
              ? `Aucune immobilisation ne correspond à « ${recherche.trim()} ».`
              : "Aucune immobilisation enregistrée pour l'instant."}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte" aria-label="Registre des immobilisations">
              <thead>
                <tr>
                  <th>Libellé</th>
                  <th>Nature</th>
                  <th>Valeur</th>
                  <th>Acquisition</th>
                  <th>Mise en service</th>
                  <th>Durée</th>
                  <th>Dotation {exerciceAffiche}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {immobilisationsAffichees.map((i) => (
                  <Fragment key={i.id}>
                    <tr>
                      {/* Une `div` par cellule qui porte plusieurs éléments : repliée, la cellule est une rangée flex, et chaque
                          enfant direct y serait une pièce à part — le libellé et sa pastille écartés au bout de la rangée. */}
                      <td data-libelle="Libellé">
                        <div>
                          {i.libelle}
                          {/* `piece_id` nul vient d'une pièce supprimée — la dotation, elle, continue de partir en case CH, voir
                              `immobilisationSansJustificatif` —, ou d'un bien repris inscrit sans pièce (IMMO-Q2), acquis avant
                              l'ouverture : la balance reprise porte sa valeur, et rien ne lui manque. */}
                          {ouvertureLue && immobilisationSansJustificatif(i, ouverture) && (
                            <span className="badge badge-danger" style={{ marginLeft: 8 }}>Justificatif supprimé</span>
                          )}
                          {ouvertureLue && bienReprisSansPiece(i, ouverture) && (
                            <span className="badge badge-neutral" style={{ marginLeft: 8 }} title="Acquis avant l’ouverture du dossier : la balance reprise porte sa valeur.">Bien repris, sans pièce</span>
                          )}
                          {/* Le cumul repris (EXP58-Q5) : il n'existe qu'une fois la migration appliquée. */}
                          {i.cumul_repris != null && i.cumul_repris_au != null && (
                            <span className="badge badge-neutral" style={{ marginLeft: 8 }}
                              title={`Amortissements cumulés au ${formatDate(i.cumul_repris_au)} : ${formatMoney(i.cumul_repris)}, ceux de l’ancien tableau — le plan continue depuis eux.`}>
                              Cumul repris
                            </span>
                          )}
                          {/* La sortie du registre (conception 63), le drapeau levé seulement. */}
                          {SORTIE_D_IMMOBILISATION_PREVUE && sortieDuBien(i.id) && (
                            <span className="badge badge-neutral badge-sans-coupure" style={{ marginLeft: 8 }}>Sorti le {formatDate(sortieDuBien(i.id)!.date_sortie)}</span>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Nature">
                        <div>
                          {natureLabel(i.nature_id)}
                          {!i.nature_id && <span className="badge badge-warning" style={{ marginLeft: 8 }}>Nature à choisir</span>}
                        </div>
                      </td>
                      <td data-libelle="Valeur">
                        <div>
                          {formatMoney(i.valeur)}
                          {factureDifferente(i) != null && (
                            <span className="badge badge-warning" style={{ marginLeft: 8 }}>Facture : {formatMoney(factureDifferente(i))}</span>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Acquisition">{formatDate(i.date_acquisition)}</td>
                      <td data-libelle="Mise en service">
                        {i.date_mise_en_service ? formatDate(i.date_mise_en_service) : <span className="muted">à l’acquisition</span>}
                      </td>
                      <td data-libelle="Durée" style={{ whiteSpace: 'nowrap' }}>{i.duree_annees} an{i.duree_annees > 1 ? 's' : ''}</td>
                      {/* Un bien sorti (conception 63) : la dotation de la 2035, arrêtée à la veille de sa sortie, nulle ensuite. */}
                      <td data-libelle={`Dotation ${exerciceAffiche}`} style={{ fontVariantNumeric: 'tabular-nums' }}>{formatMoney(
                        dotationDansLeCumulRepris(i, exerciceAffiche) ? 0 : sortieDuBien(i.id)
                          ? dotationDeLExerciceAvecSortie(i, exerciceAffiche, sortieDuBien(i.id)!.date_sortie) : dotationDeLExercice(i, exerciceAffiche))}</td>
                      <td className="td-boutons">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                          <button className="btn btn-outline btn-sm" aria-expanded={plansOuverts.has(i.id)} onClick={() => basculerPlan(i.id)}>
                            Tableau
                          </button>
                          {SORTIE_D_IMMOBILISATION_PREVUE && sortiesLues && (
                            <button className="btn btn-outline btn-sm" aria-expanded={sortieOuverte === i.id}
                              onClick={() => { setMessageDeLaSortie(null); setSortieOuverte(sortieOuverte === i.id ? null : i.id) }}>
                              {sortieDuBien(i.id) ? 'Sortie' : 'Sortir ce bien'}
                            </button>
                          )}
                          {/* Un bien figé par un exercice validé ne se modifie ni ne se retire plus : sa ligne le dit, au lieu de
                              deux boutons que la base refuserait. */}
                          {figes.has(i.id) ? (
                            <span className="muted" title={phraseBienFige(figes.get(i.id)!)}>Figé</span>
                          ) : refusDuBienSortiIci(i.id) ? (
                            // Un bien sorti (SORTIE5) : ni « Modifier » ni « Retirer », la phrase dit pourquoi.
                            <span className="muted" data-bien-sorti={i.id}>{refusDuBienSortiIci(i.id)}</span>
                          ) : (
                            <>
                              <button className="btn btn-outline btn-sm" disabled={enCours} onClick={() => ouvrirEdition(i)}>Modifier</button>
                              <button className="btn btn-danger btn-sm" disabled={enCours} onClick={() => retirer(i)}>Retirer</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    {edition?.id === i.id && (
                      <tr>
                        <td colSpan={8}>
                          <form onSubmit={enregistrerEdition} aria-label={`Modifier ${i.libelle}`}>
                            <div className="field-row">
                              <label className="field">
                                Libellé
                                <input value={edition.bien.libelle} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, libelle: e.target.value } })} />
                              </label>
                              <label className="field">
                                Nature
                                <select value={edition.bien.natureId} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, natureId: e.target.value } })}>
                                  <option value="">— Choisir —</option>
                                  {natures.map((n) => <option key={n.id} value={n.id}>{n.libelle} ({n.compte_immobilisation})</option>)}
                                </select>
                              </label>
                              <label className="field">
                                Valeur
                                <ChampNombre regles={MONTANT_POSITIF} value={edition.bien.valeur} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, valeur: e.target.value } })} />
                              </label>
                            </div>
                            <div className="field-row">
                              <label className="field">
                                Acquisition
                                <input type="date" value={edition.bien.dateAcquisition} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, dateAcquisition: e.target.value } })} />
                              </label>
                              <label className="field">
                                Mise en service
                                <input type="date" value={edition.bien.dateMiseEnService} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, dateMiseEnService: e.target.value } })} />
                              </label>
                              <label className="field">
                                Durée (années)
                                <ChampNombre regles={ENTIER_POSITIF} value={edition.bien.duree} onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, duree: e.target.value } })} />
                              </label>
                            </div>
                            {/* LE CUMUL REPRIS (EXP58-Q5), derrière son drapeau : la fiche d'un bien acquis au plus tard le 31
                                décembre de la reprise, ou qui en porte déjà un. */}
                            {cumulDansLaFiche(i, edition.bien) && (
                              <>
                                <div className="field-row">
                                  <label className="field">
                                    Amortissements cumulés{ouverture ? ` au ${formatDate(dateDuCumulRepris(ouverture))}` : ' repris'}
                                    <ChampNombre
                                      regles={MONTANT_POSITIF} value={edition.bien.cumulRepris} placeholder="Vide : recalculé"
                                      onChange={(e) => setEdition({ ...edition, bien: { ...edition.bien, cumulRepris: e.target.value } })}
                                    />
                                  </label>
                                </div>
                                {ouverture && <p className="muted">{phraseDuCumulRepris(ouverture)}</p>}
                                {ouverture && i.cumul_repris_au != null && i.cumul_repris_au !== dateDuCumulRepris(ouverture)
                                  && !bienInscritApresLaValidation(i, ouverture, frontiere) && (
                                  <p className="muted">
                                    Ce cumul est daté du {formatDate(i.cumul_repris_au)} : l’ouverture du dossier en demande un
                                    au {formatDate(dateDuCumulRepris(ouverture))}, et aucune dotation ne s’écrit sur lui. Enregistré,
                                    il le sera à cette date — vérifiez son montant sur l’ancien tableau.
                                  </p>
                                )}
                                {refusDuCumulDeLaFiche(i.id, edition.bien) && <p className="muted">{refusDuCumulDeLaFiche(i.id, edition.bien)}</p>}
                              </>
                            )}
                            <p className="muted">
                              L’amortissement part de la mise en service — de l’acquisition quand elle est vide. Les dotations déjà
                              écrites ne changent pas d’elles-mêmes : elles paraîtront « à réécrire » ci-dessus.
                            </p>
                            {/* Un bien sorti depuis l'ouverture de la fiche (SORTIE5) : elle le dit, et rien ne s'enregistre. */}
                            {refusDuBienSortiIci(i.id) && <p className="muted">{refusDuBienSortiIci(i.id)}</p>}
                            {!refusDuBienSortiIci(i.id) && refusDeLaSaisie(i.id, edition.bien) && <p className="muted">{refusDeLaSaisie(i.id, edition.bien)}</p>}
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {!refusDuBienSortiIci(i.id) && (
                                <button type="submit" className="btn btn-primary btn-sm"
                                  disabled={enCours || refusDeLaSaisie(i.id, edition.bien) !== null || refusDuCumulDeLaFiche(i.id, edition.bien) !== null}>
                                  {enCours ? 'Enregistrement…' : 'Enregistrer'}
                                </button>
                              )}
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEdition(null)}>Annuler</button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                    {SORTIE_D_IMMOBILISATION_PREVUE && sortieOuverte === i.id && (sortiesLues || messageDeLaSortie?.bienId === i.id) && (
                      <tr>
                        <td colSpan={8}>
                          {messageDeLaSortie?.bienId === i.id && <p className="error-text" role="alert">{messageDeLaSortie.texte}</p>}
                          {sortiesLues && (
                            <SortieDUnBien
                              key={`${i.id}-${sortieDuBien(i.id)?.modifiee_le ?? 'nouvelle'}`}
                              dossierId={dossierId} bien={i} sortie={sortieDuBien(i.id)} sorties={sortiesLues.sorties}
                              immobilisations={immobilisations} conditions={sortiesLues.conditions} anneesValidees={anneesValidees}
                              gestesRetenus={gestesDeLaFicheRetenus} relire={load} partsDesBiens={partsDesBiens}
                              direDansLOnglet={(texte) => setMessageDeLaSortie(texte === null ? null : { bienId: i.id, texte })}
                              fermer={() => { setMessageDeLaSortie(null); setSortieOuverte(null) }}
                              ecriture={ecritureDeLaSortieDuBien(i)} ecritureIllisible={ecrituresDesSortiesIllisibles}
                            />
                          )}
                          {/* Les recettes d'avant la reprise (SORTIE151-Q1 (A)), hors du formulaire de la sortie : sous leur drapeau, lues
                              avec les conditions de l'exonération ; baissé, `avantLaReprise` n'existe pas et rien ne se monte. */}
                          {RECETTES_D_AVANT_LA_REPRISE_PREVUES && sortiesLues?.conditions.avantLaReprise
                            && sortiesLues.conditions.avantLaReprise.etat !== 'absentes' && (
                            <RecettesDAvantLaReprise
                              dossierId={dossierId} lecture={sortiesLues.conditions.avantLaReprise} anneesValidees={anneesValidees}
                              gestesRetenus={gestesDeSortieRetenus} relire={load}
                            />
                          )}
                        </td>
                      </tr>
                    )}
                    {plansOuverts.has(i.id) && (
                      <tr>
                        <td colSpan={8}>
                          {/* Le tableau d'amortissement se replie lui aussi, dans SA propre enveloppe : c'est la plus proche enveloppe qui
                              décide du repli, et celle du registre ne dirait rien de la place qu'il a une fois le bien replié en fiche.
                              Pas de jeu autour de ses fiches : la fiche du bien a déjà le sien. */}
                          <div className="table-scroll tableau-adaptable">
                            <table className="table-empilable-etroite table-empilable-sans-jeu" aria-label={`Tableau d’amortissement de ${i.libelle}`}>
                              <thead>
                                <tr>
                                  <th>Exercice</th>
                                  <th style={{ textAlign: 'right' }}>Dotation</th>
                                  <th style={{ textAlign: 'right' }}>Amortissement cumulé</th>
                                  <th style={{ textAlign: 'right' }}>Valeur nette</th>
                                  <th>Écriture</th>
                                </tr>
                              </thead>
                              <tbody>
                                {/* Le cumul repris (EXP58-Q5) : l'ancien tableau, résumé en une ligne, d'où le plan continue. */}
                                {i.cumul_repris != null && i.cumul_repris_au != null && (
                                  <tr>
                                    <td data-libelle="Exercice">Repris au {formatDate(i.cumul_repris_au)}</td>
                                    <td data-libelle="Dotation" style={{ textAlign: 'right' }}>—</td>
                                    <td data-libelle="Amortissement cumulé" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(i.cumul_repris)}</td>
                                    <td data-libelle="Valeur nette" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                      {formatMoney((Math.round(i.valeur * 100) - Math.round(i.cumul_repris * 100)) / 100)}
                                    </td>
                                    <td data-libelle="Écriture">Ancien tableau</td>
                                  </tr>
                                )}
                                {/* Un bien sorti (conception 63, 12/12/2026) : le plan arrêté à la veille de la sortie, la dotation de son
                                    année celle de la 2035, puis la ligne de la sortie ; aucune année après. */}
                                {planAmortissementAvecSortie(i, SORTIE_D_IMMOBILISATION_PREVUE ? sortieDuBien(i.id)?.date_sortie ?? null : null).map((a) => (
                                  <tr key={a.annee}>
                                    <td data-libelle="Exercice">{a.annee}</td>
                                    <td data-libelle="Dotation" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(a.dotation)}</td>
                                    <td data-libelle="Amortissement cumulé" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(a.cumul)}</td>
                                    <td data-libelle="Valeur nette" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(a.valeurNette)}</td>
                                    <td data-libelle="Écriture" title={etatDeLExercice(i, a.annee).titre}>{etatDeLExercice(i, a.annee).texte}</td>
                                  </tr>
                                ))}
                                {SORTIE_D_IMMOBILISATION_PREVUE && sortieDuBien(i.id) && (
                                  <tr>
                                    <td data-libelle="Exercice" colSpan={5}>Sorti le {formatDate(sortieDuBien(i.id)!.date_sortie)}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* La part professionnelle des biens à usage mixte (conception 71, MIXTE3), sous son drapeau : baissé, la section ne lit ni ne
          rend rien. L'exercice de l'onglet, jamais un autre ; sous « Toutes », elle demande d'en choisir un. */}
      <PartsProfessionnellesDesBiens dossierId={dossierId} annee={typeof anneeFilter === 'number' ? anneeFilter : null}
        prevues={PART_PROFESSIONNELLE_DES_BIENS_PREVUE} />

      <div className="card" style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ marginTop: 0 }}>Natures et comptes</h3>
          {natureOuverte !== 'natures' && (
            <button className="btn btn-outline btn-sm" onClick={() => setNatureOuverte('natures')}>+ Nature</button>
          )}
        </div>
        <p className="muted">
          La nature d’un bien donne sa durée usuelle et son compte d’immobilisation ; la dotation crédite le compte
          d’amortissement qui s’en déduit (2183 → 28183). Les natures communes à tous les cabinets ne se modifient
          que par l’administrateur de l’application ; une nature propre à ce dossier peut porter un autre compte.
        </p>
        {natureOuverte === 'natures' && formulaireNature}
        {/* Pendant la première lecture, pas de tableau sans ligne : il se lisait comme un dossier sans aucune nature. */}
        {loading ? (
          <p className="muted">Chargement…</p>
        ) : (
          <div className="table-scroll">
            <table aria-label="Natures">
              <thead><tr><th>Nature</th><th>Durée usuelle</th><th>Comptes</th><th></th></tr></thead>
              <tbody>
                {natures.map((n) => (
                  <tr key={n.id}>
                    <td>{n.libelle}</td>
                    <td>{n.duree_annees_defaut} an{n.duree_annees_defaut > 1 ? 's' : ''}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{compteDe(n)}</td>
                    <td className="muted">{n.dossier_id ? 'Propre au dossier' : 'Commune à tous les cabinets'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
