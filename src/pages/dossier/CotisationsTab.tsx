import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { typo } from '../../lib/typographie'
import { cleDuFichierDepose } from '../../lib/cleDuFichier'
import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { planDuMouvement } from '../../lib/banqueDuMouvement'
import { supabase } from '../../lib/supabase'
import { lireTout } from '../../lib/lectureComplete'
import { ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE, memesEcheances, phraseDeLaRelectureIncomplete, type EcheanceRelue } from '../../lib/relectureAvantDEcrire'
import { anneeDe, aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { fichierDejaPresent, hashFichier, pdfTropLourdPourEtreLu } from '../../lib/extraction'
import { lireAvantLeStockage } from '../../lib/lectureAuDepot'
import { REFUS_D_UN_BORDEREAU_LU } from '../../lib/refusDesBordereaux'
import { consigneDesAvisPortantUnNumero, REFUS_D_UN_AVIS_PORTANT_UN_NUMERO_DE_SECURITE_SOCIALE } from '../../lib/refusDesNumerosDeSecuriteSociale'
import type { ANouveau, CotisationDeclaree, DocumentDivers, EcritureBrouillon, LigneBancaire, OrganismeCotisation } from '../../lib/types'
import BrouillonBanner from '../../components/BrouillonBanner'
import AnneeTabs, { type ValeurAnnee } from '../../components/AnneeTabs'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import { messageErreur } from '../../lib/messageErreur'
import { montantsAuFormatDeLApplication } from '../../lib/montantsDesRefus'
import { CONNEXION_COUPEE, CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
// Les taux CSG-CRDS vivaient ici, en dur dans ce composant — donc hors de portée des tests, et
// invisibles pour le moteur de la 2035, qui déduisait la CSG-CRDS ENTIÈRE. Ils sont désormais au
// même endroit que le contrôle qui s'en sert (voir `partCsgNonDeductible`) : une règle recopiée
// deux fois n'attend pas de diverger, elle attend un troisième appelant.
import { csgDeductible as partDeductible } from '../../lib/declaration2035'
import {
  avertissementRetraitEcheance, cotisationsAEcrire, csgDansLeSensDe, ecritureDeLaCotisation, montantDeLEcheance,
  rapprochementsCotisationRefuses, refusMontantsDuPaiementPersonnel,
} from '../../lib/cotisationRapprochee'
import {
  argumentsDeLaDeclaration, avertissementRetraitPaiementPersonnel, avertissementSuppressionEcheancePayee,
  paiementsPersonnelsAReprendre, refusPaiementPersonnel, refusRetraitPaiementPersonnel, RETRAIT_EXPORTE,
} from '../../lib/cotisationPersonnelle'
import type { ModeleComptable } from '../../lib/engagement'
import PaiementPersonnelModal from './PaiementPersonnelModal'
import { ouvrirApercu } from '../../lib/apercu'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { dateFigee } from '../../lib/validationExercice'
import { preparerPiece } from '../../lib/bornesStockage'
import { fichierADeposer } from '../../lib/pieceADeposer'
import { avisDeConversion } from '../../lib/conversionHeicRegle'
import { refusRenduParLaBase, retirerEtVerifier } from '../../lib/stockage'
import { avecLeFichierLaisse, fichierLaisseAuCabinet } from '../../lib/orphelinDuDepot'
import { EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE, estLeDoublonDeLEmpreinte } from '../../lib/empreinteUniqueAuDossier'
import {
  remplacementsDesPrevisionnelles, sortDeLaProposee, sortsDesProposees, texteDeLAmbiguite, texteDuRemplacement, texteDuSort,
} from '../../lib/previsionnelles'
import {
  candidatesALaReunion, changeeDepuisSaLecture, jugerLaModification, saisieDe, raisonDeNePasReunir, refusDeLaReunion, refusDesMontantsDeLEcheance,
  avisDuChangementDExercice, exercicesDesEcheances, refusDuRetrait, reunionInacheveeDite, valeursReunies, type ContexteDesGestes, type ReunionInachevee, type SaisieDeLEcheance,
  type ValeursDeLEcheance,
} from '../../lib/gestesDesEcheances'
import {
  FONCTION_DE_LA_REUNION, REUNION_DES_ECHEANCES_EN_BASE_PREVUE, issueDeLaReunionCoupee, parametresDeLaReunion, refusDeLaReunionDit,
  type EcheanceRelueApresLaCoupure,
} from '../../lib/reunionDesEcheancesEnBase'
import {
  FONCTION_DU_RETRAIT, RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU, parametresDuRetrait, refusDuRetraitDit,
  retraitSuspenduSurDesPaiementsLusEnPartie,
} from '../../lib/retraitDUneEcheanceEnBase'
import ModifierEcheanceModal from './ModifierEcheanceModal'
import ChampNombre from '../../components/ChampNombre'
import { MONTANT_POSITIF, MONTANT_SIGNE, nombreAffichable, nombreSaisi, refusDesSaisies } from '../../lib/saisieDecimale'
import ChampsDeLaDescription from './ChampsDeLaDescription'
import {
  LIBELLES_ORGANISME, ORGANISMES, REGULARISATION_DES_COTISATIONS_EXPORTEE, lireLaDescription, saisieDeLaDescription,
} from '../../lib/regularisationDesCotisations'
import { avisRedevenuNonRattache, lueAvecSaDescription, lueAvecSaPart } from '../../lib/gestesDesEcheances'
import { AIDE_DE_LA_PART, AUTRES_IMPOTS_DES_COTISATIONS_PREVUS, lireLaPartAutresImpots } from '../../lib/autresImpotsDesCotisations'
import ReunirEcheancesModal from './ReunirEcheancesModal'
import ParametresDesCotisationsDeLOnglet from './ParametresDesCotisationsDeLOnglet'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { accorderLeGroupe } from '../../lib/pluriel'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import {
  avisDuTotalDecoche, basculer, libelleDeLaCreation, lignesRetenues, LIGNE_NON_RETENUE, MENTION_DU_TOTAL, peutEtreLeTotal,
  lignesFigees, raisonDeLaLigneFigee, selectionInitiale, totalDesRetenues,
} from '../../lib/selectionDesEcheancesProposees'
import { PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS } from '../../lib/conditionsDesContratsFacultatifs'
import { PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR } from '../../lib/cotisationsDuConjointCollaborateur'

// Palier 5, brique 4 — suivi des cotisations sociales. Saisie manuelle des appels et versements
// URSSAF (montants connus tardivement, jamais déductibles d'un relevé bancaire seul) et calcul
// proposé de la répartition CSG déductible/non déductible — uniquement sur la part CSG-CRDS
// explicitement renseignée, jamais sur le montant appelé total qui cumule d'autres cotisations.
//
// LIGNE 26.6, ÉTAPE (b) : une échéance rapprochée d'un mouvement S'ÉCRIT (lib/cotisationRapprochee.ts).
// La colonne « Paiement » dit quel mouvement la paie et si son écriture est au brouillon ; « Écrire les
// N » écrit celles qu'un rapprochement d'avant le 01/10/2026 a laissées sans écriture. Le mode comptable
// décide de la CSG-CRDS : au 108000 en trésorerie, au 646000 avec le reste en engagement.
//
// UN EXERCICE VALIDÉ FIGE SES ÉCHÉANCES (ligne 26.6, étape d) : une échéance compte à la date du mouvement qui la paie,
// sinon à celle de son paiement depuis le compte personnel, sinon à son échéance, et c'est cette date qui dit si elle
// appartient à un exercice validé. Figée, elle ne change plus,
// ne se supprime plus et ne s'écrit plus ; et une échéance ne s'ajoute plus dans un exercice validé — les refus de la
// base (`garder_cotisation_valide`). L'écran le dit avant le clic, avec ses mots.
//
// UNE ÉCHÉANCE PAYÉE DEPUIS LE COMPTE PERSONNEL DE L'EXPLOITANT (ligne 26.6, phase C ; lib/cotisationPersonnelle.ts) : la
// colonne « Paiement » offre de la déclarer sur une échéance que rien ne paie, dans une fenêtre où la date n'est jamais
// proposée, et la dit ensuite payée, avec l'état de son écriture. Le modèle comptable ENTIER entre ici : en engagement,
// l'écriture se passe face au compte choisi pour le dirigeant (455, 108 ou 467). Elle se retire tant que son exercice
// n'est pas validé (« Retirer ce paiement », `retirer_paiement_personnel_cotisation`, en base depuis le 10/10/2026 :
// `RETRAIT_EXPORTE`).
//
// « MODIFIER » ET « RÉUNIR » (COT-Q3 et COT-Q1, 04/11/2026 ; lib/gestesDesEcheances.ts) : une échéance que la validation n'a
// pas figée se corrige en place — sa CSG-CRDS connue après coup, un 0 sur une caisse de retraite, un versé de 0 € —, et
// deux échéances qu'un même prélèvement paie deviennent une seule, à leur somme, avant le rapprochement. Les deux gestes
// passent par une mise à jour qui RETIENT la version lue (rien n'est écrit sur une échéance changée depuis), sous le verrou
// des écritures du brouillon, et ne sont offerts que sur ce que l'onglet a lu en entier.
// `exerciceReclame` : l'exercice que le cabinet clôt encore (JANV-Q3, `exerciceEncoreReclame`, calculé par la page du dossier avec
// les clôtures, les exercices validés et la première année tenue) — SANS valeur par défaut : la carte des paramètres le prend sous
// « Toutes », et l'oublier rendrait l'année en cours d'hier au moment où le cabinet clôt la précédente.
/**
 * La phrase qui suit un avis déposé : ce que la lecture y a trouvé, à vérifier dans la carte qui suit — ou qu'elle n'a pas abouti
 * (relecture du 25/12/2026 : une lecture RATÉE — extract-piece qui refuse, répond en erreur ou sans réponse, un plafond, un
 * délai — se disait « Aucune échéance n'y a été reconnue », comme un avis lu et vide ; « une lecture ratée se dit au dépôt »,
 * lib/lectureDesPieces.ts). `lues` est nul quand la lecture n'a rien rendu ; `pdfTropLourd`, la seule cause connue d'avance.
 * L'onglet n'offre pas de relecture : le remède est la saisie à la main, ou l'avis attaché à une échéance.
 */
function issueDUnAvisDepose(lues: number | null, pdfTropLourd: boolean): string {
  const remede = 'saisissez-les ci-dessus, ou attachez l’avis à une échéance par la colonne « Pièce jointe » du tableau.'
  if (lues === null) {
    return pdfTropLourd
      ? typo(`L’avis est déposé sans lecture — PDF de plus de 10 Mo : ses échéances n’ont pas été cherchées ; ${remede}`)
      : typo(`L’avis est déposé, mais la lecture n’a pas abouti : ses échéances n’ont pas pu être cherchées ; ${remede}`)
  }
  return lues === 0
    ? typo(`L’avis est déposé et lu. Aucune échéance n’y a été reconnue : ${remede}`)
    : typo(`L’avis est déposé : ${accorderLeGroupe(lues, 'échéance[s] trouvée[s], à vérifier ci-dessous avant de [la|les] créer')}.`)
}

// Ce que la confirmation de « Retirer » dit quand les avis rattachés n'ont pas été lus en entier (jour-15#1).
const AVIS_RATTACHES_LUS_EN_PARTIE = 'Les avis rattachés n’ont pas été lus en entier : si un avis est rattaché à cette échéance, '
  + 'il redevient non rattaché.'

export default function CotisationsTab({ dossierId, modele, exerciceReclame }: {
  dossierId: string; modele: ModeleComptable; exerciceReclame: number
}) {
  const modeComptable = modele.mode
  // La banque de chaque mouvement qui paie une échéance (MCB5, lib/banqueDuMouvement.ts) : le 512 de son compte bancaire.
  // Drapeau baissé, le plan lui-même, sans attente ; comptes en cours de lecture ou illisibles, les gestes se suspendent.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, modele.plan)
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  // Les mouvements rapprochés d'une échéance, et les écritures sans pièce du dossier : ce qui dit quelle
  // échéance est payée, et si son paiement est écrit. Chacune son drapeau : leurs conséquences diffèrent.
  const [paiements, setPaiements] = useState<LigneBancaire[]>([])
  const [paiementsIncomplets, setPaiementsIncomplets] = useState<string | null>(null)
  const [ecritures, setEcritures] = useState<EcritureBrouillon[]>([])
  const [ecrituresIncompletes, setEcrituresIncompletes] = useState<string | null>(null)
  // UN verrou pour les deux gestes qui écrivent le relevé : « Écrire les N » et « Retirer ». Retirée pendant
  // que le lot tourne, une échéance serait réécrite par le lot, qui l'a prise avant. Un `useRef`, posé
  // avant le premier `await` (voir CLAUDE.md, « un verrou d'exécution »).
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // À part de `lectureIncomplete`, qui couvre aussi les justificatifs : ce sont les ÉCHÉANCES lues
  // qui dédoublonnent la création ci-dessous, et un justificatif manquant n'y change rien.
  const [cotisationsIncompletes, setCotisationsIncompletes] = useState<string | null>(null)
  const [documentsCotisation, setDocumentsCotisation] = useState<DocumentDivers[]>([])
  // Les avis rattachés à une échéance, de TOUTE catégorie (jour-15#1) : un avis reclassé dans Documents (en courrier) garde son
  // rattachement, que « Retirer » et « Réunir » défont (`on delete set null`) ; la liste des justificatifs, elle, reste aux
  // documents de la catégorie « cotisation ». Nul : lus en entier.
  const [avisRattaches, setAvisRattaches] = useState<Pick<DocumentDivers, 'id' | 'nom_fichier' | 'attached_to_cotisation_id'>[]>([])
  const [avisRattachesIncomplets, setAvisRattachesIncomplets] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Un « Ajouter » dont la réponse s'est perdue et que la relecture n'a pas pu trancher : l'échéance est peut-être en base, et rien
  // ne l'y dédoublonne — le bouton attend une lecture complète (relecture adverse du 12/12/2026).
  const [ajoutIncertain, setAjoutIncertain] = useState(false)
  const [echeance, setEcheance] = useState('')
  const [montantAppele, setMontantAppele] = useState('')
  const [montantVerse, setMontantVerse] = useState('')
  const [montantCsgCrds, setMontantCsgCrds] = useState('')
  // La part « autres impôts » (la CFP et la CURPS, EXP58-Q6), sous `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS` seulement.
  const [montantAutresImpots, setMontantAutresImpots] = useState('')
  const [previsionnel, setPrevisionnel] = useState(false)
  // L'organisme, l'année payée et la nature (TNS-Q2), sous `REGULARISATION_DES_COTISATIONS_EXPORTEE` seulement.
  const [description, setDescription] = useState(() => saisieDeLaDescription({}))
  // Verrou d'exécution de l'échéance saisie à la main, en `useRef` : `setSaving(true)` ne prend effet qu'au rendu suivant,
  // donc `disabled={saving}` laissait passer deux soumissions rapprochées (deux « Entrée » suffisent), et
  // `cotisations_declarees` n'a d'unique que son identifiant — une cotisation comptée deux fois en case BK de la 2035.
  const saisieEnCours = useRef(false)
  const [uploading, setUploading] = useState(false)
  // La consigne du dépôt d'un avis (PATIENT-DOC-Q2 (D)) : un avis qui porte un numéro de sécurité sociale se refuse, levé le
  // refus d'extract-piece ; le drapeau se lit au rendu, nulle tant qu'il est baissé.
  const consigneDesAvis = consigneDesAvisPortantUnNumero()
  // Celui du dépôt d'un avis : deux dépôts du même rendu envoyaient deux fichiers, créaient deux documents et payaient
  // deux lectures de l'avis — la vérification de l'empreinte en base ne voit pas un dépôt parti en même temps.
  const depotEnCours = useRef(false)
  // LE DÉPÔT AU CLAVIER (relevé au banc, 25/12/2026) : le champ, désactivé pendant l'envoi, perdait le focus, qui retombait sur la
  // page entière. À la fin du dépôt (relecture comprise), il se rend au message de résultat de la carte — l'issue du dépôt ou son
  // refus (`data-focus-apres-geste`), sinon le titre (lib/focusApresGeste.ts, GESTES-Q1 (A)).
  const carteDuDepot = useFocusApresGeste<HTMLDivElement>(uploading)
  const [issueDuDepot, setIssueDuDepot] = useState<string | null>(null)
  // Distinct de "uploading" : celui-ci ne bloque plus rien (dépôt d'un autre fichier, navigation...),
  // juste un indicateur pendant que Textract analyse le document en arrière-plan.
  const [analyseEnCours, setAnalyseEnCours] = useState(false)
  const [echeancesProposees, setEcheancesProposeesSeules] = useState<{ date: string; montant: number; previsionnel: boolean }[]>([])
  // UNE CASE PAR LIGNE (25/12/2026, lib/selectionDesEcheancesProposees.ts) : la lecture d'un avis peut prendre une ligne de total
  // ou une date limite pour une échéance. Posée avec les propositions, toutes cochées sauf le total probable de l'avis.
  const [cochees, setCochees] = useState<readonly boolean[]>([])
  const setEcheancesProposees = (lues: { date: string; montant: number; previsionnel: boolean }[]) => {
    setEcheancesProposeesSeules(lues)
    setCochees(selectionInitiale(lues, figeeParLaValidation))
  }
  // COTISR-Q3 (A) : l'organisme de l'avis, demandé avant de créer — jamais préchoisi, remis à vide avec chaque avis lu.
  const [organismeDeLAvis, setOrganismeDeLAvis] = useState<OrganismeCotisation | ''>('')
  const [diagCotisation, setDiagCotisation] = useState<string[] | undefined>(undefined)
  // L'avis d'appel photographié en HEIC, converti en JPEG avant l'envoi (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts).
  const [avisDuFichierConverti, setAvisDuFichierConverti] = useState<string | null>(null)
  const [creantEcheances, setCreantEcheances] = useState(false)
  const creationEnCours = useRef(false)
  // Celui du rattachement et du détachement d'un avis : relâché après la relecture, comme les autres gestes.
  const rattachementEnCours = useRef(false)
  const [anneeFilter, setAnneeFilter] = useState<ValeurAnnee>('toutes')
  const [recherche, setRecherche] = useState('')
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  const { frontiere, anneesValidees } = useExercicesValides()
  // Une ligne proposée datée d'un exercice validé ne se coche pas (lib/selectionDesEcheancesProposees.ts) : jugée sur les exercices
  // validés que la page du dossier a lus EN ENTIER avant de monter l'onglet (DossierDetail ne le monte pas sur une lecture ratée).
  const figeeParLaValidation = (date: string) => dateFigee(date, anneesValidees)
  const { ouverts: modulesOuverts } = useModulesOuverts()
  // L'ouverture d'un dossier repris (la plus ancienne date de ses à-nouveaux) : un paiement d'avant est dans les comptes
  // repris, et la base le refuse. `undefined` tant qu'elle n'a pas été lue EN ENTIER : le geste n'est pas offert.
  const [ouverture, setOuverture] = useState<string | null | undefined>(undefined)
  const [ouvertureIncomplete, setOuvertureIncomplete] = useState<string | null>(null)
  // L'échéance dont la fenêtre « Payée depuis le compte personnel » est ouverte : son IDENTIFIANT, relu dans la liste à
  // chaque rendu — une relecture qui la change ou la retire change ce que la fenêtre dit.
  const [paiementPersonnelDe, setPaiementPersonnelDe] = useState<string | null>(null)
  const [erreurPaiementPersonnel, setErreurPaiementPersonnel] = useState<string | null>(null)
  // Les fenêtres « Modifier » et « Réunir » : l'IDENTIFIANT de l'échéance, relu dans la liste à chaque rendu.
  const [modificationDe, setModificationDe] = useState<string | null>(null)
  const [erreurModification, setErreurModification] = useState<string | null>(null)
  const [reunionAvec, setReunionAvec] = useState<string | null>(null)
  const [erreurReunion, setErreurReunion] = useState<string | null>(null)
  // Ce qu'un geste n'a fait qu'à moitié, dit au-dessus du tableau après la relecture : une réécriture d'écriture qui a
  // échoué après la modification, ou une réunion arrêtée entre ses deux écritures (voir lib/gestesDesEcheances.ts).
  const [erreurGeste, setErreurGeste] = useState<string | null>(null)
  const [reunionInachevee, setReunionInachevee] = useState<ReunionInachevee | null>(null)

  // La lecture de l'ouverture et celles d'après chaque geste se chevauchent (un rattachement de document n'attend pas la
  // sienne) : seule la dernière partie écrit (lib/derniereLecture.ts, audit des courses du 28/11/2026).
  const commencerLecture = useDerniereLecture()
  // Rend les échéances lues quand la lecture est COMPLÈTE et la dernière, sinon nul : un geste dont la réponse s'est perdue y juge
  // ce que la base porte (« Ajouter », ci-dessous).
  async function load(): Promise<CotisationDeclaree[] | null> {
    const courante = commencerLecture()
    setLoading(true)
    const [lectureCotisations, lectureDocuments, lecturePaiements, lectureEcritures, lectureOuverture, lectureAvisRattaches] = await Promise.all([
      // Tri TOTAL : `echeance` n'est pas unique, donc `id` départage — sans lui, deux tranches
      // se recouvrent ou sautent des lignes, et rien ne le signale.
      lireTout<CotisationDeclaree>((debut, fin) =>
        supabase.from('cotisations_declarees').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('echeance', { ascending: false }).order('id').range(debut, fin),
      ),
      // Uniquement les appels de cotisation classés dans l'archive Documents (voir DocumentsTab) — le
      // rattachement se fait ici, pas là-bas, pour rester à côté du montant qu'ils justifient.
      lireTout<DocumentDivers>((debut, fin) =>
        supabase.from('documents_divers').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('categorie', 'cotisation').order('id').range(debut, fin),
      ),
      // Les mouvements qui paient une échéance : rapprochés, portant une échéance.
      lireTout<LigneBancaire>((debut, fin) =>
        supabase.from('lignes_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'rapprochee').not('cotisation_id', 'is', null)
          .order('date', { ascending: false }).order('id').range(debut, fin),
      ),
      // Les écritures SANS PIÈCE du dossier : celles des mouvements écrits depuis le relevé, dont les
      // échéances payées. Lues pour savoir lesquelles ont la leur.
      lireTout<EcritureBrouillon>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).is('piece_id', null)
          .order('id').range(debut, fin),
      ),
      // L'ouverture du dossier : la date de ses à-nouveaux, la plus ancienne en tête.
      lireTout<Pick<ANouveau, 'id' | 'date'>>((debut, fin) =>
        supabase.from('a_nouveaux').select('id, date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
      ),
      lireTout<Pick<DocumentDivers, 'id' | 'nom_fichier' | 'attached_to_cotisation_id'>>((debut, fin) =>
        supabase.from('documents_divers').select('id, nom_fichier, attached_to_cotisation_id', { count: 'exact' })
          .eq('dossier_id', dossierId).not('attached_to_cotisation_id', 'is', null).order('id').range(debut, fin),
      ),
    ])
    if (!courante()) return null
    setCotisations(lectureCotisations.lignes)
    setCotisationsIncompletes(lectureCotisations.complete ? null : lectureCotisations.motif)
    setDocumentsCotisation(lectureDocuments.lignes)
    setAvisRattaches(lectureAvisRattaches.lignes)
    setAvisRattachesIncomplets(lectureAvisRattaches.complete ? null : lectureAvisRattaches.motif)
    setPaiements(lecturePaiements.lignes)
    setPaiementsIncomplets(lecturePaiements.complete ? null : lecturePaiements.motif)
    setEcritures(lectureEcritures.lignes)
    setEcrituresIncompletes(lectureEcritures.complete ? null : lectureEcritures.motif)
    setOuverture(lectureOuverture.complete ? (lectureOuverture.lignes[0]?.date ?? null) : undefined)
    setOuvertureIncomplete(lectureOuverture.complete ? null : lectureOuverture.motif)
    setLectureIncomplete(
      [lectureCotisations, lectureDocuments, lecturePaiements, lectureAvisRattaches]
        .find((l) => !l.complete)?.motif ?? null,
    )
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptes()
    setLoading(false)
    // Une lecture complète a relu ce qu'un « Ajouter » sans réponse laissait incertain : la liste se juge de nouveau.
    if (lectureCotisations.complete) setAjoutIncertain(false)
    return lectureCotisations.complete ? lectureCotisations.lignes : null
  }

  useEffect(() => { load() }, [dossierId])

  // LE PAIEMENT D'UNE ÉCHÉANCE RELU JUSTE AVANT UN GESTE QUI EN DÉPEND (relecture adverse du 28/11/2026). `rapprocher_cotisation`
  // n'exige pas que le mouvement paie DÉJÀ l'échéance (c'est la fonction du rapprochement de l'onglet Banque) : « Écrire les N » ou
  // la réécriture de « Modifier », partis d'une liste lue avant qu'une autre session annule ce rapprochement, le RÉTABLISSAIENT en
  // silence — ou ramenaient sur l'échéance un mouvement rapproché d'une autre depuis. Et `supprimer_echeance_cotisation` ne prend
  // pas de version : « Retirer » ou la seconde écriture de « Réunir » défaisaient un rapprochement posé depuis, que la
  // confirmation n'avait pas nommé. Le geste part donc seulement si les mouvements rapprochés de l'échéance sont, à l'identifiant
  // près, ceux que l'onglet a lus (`lu` : celui qui la paie, ou aucun) ; sinon il ne part pas, le dit, et la liste se relit. Il
  // reste la fenêtre de la relecture à l'appel, quelques millisecondes : la fermer demanderait une version dans les deux
  // fonctions (COTR-migration). Rend nul quand rien n'a changé, sinon la raison.
  async function paiementChangeDepuisLaLecture(c: CotisationDeclaree, lu: LigneBancaire | null): Promise<string | null> {
    const relu = await lireTout<Pick<LigneBancaire, 'id'>>((debut, fin) =>
      supabase.from('lignes_bancaires').select('id', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'rapprochee').eq('cotisation_id', c.id)
        .order('id').range(debut, fin),
    )
    if (!relu.complete) return `le mouvement qui la paie n’a pas pu être relu (${relu.motif}) ; rechargez la page`
    const ids = relu.lignes.map((l) => l.id)
    if (ids.length === (lu ? 1 : 0) && (lu === null || ids[0] === lu.id)) return null
    return lu
      ? `son rapprochement du ${lu.montant > 0 ? 'remboursement' : 'prélèvement'} du ${formatDate(lu.date)} a changé depuis la lecture de la liste, relue depuis ; vérifiez-le, puis recommencez`
      : 'un mouvement la paie depuis la lecture de la liste, relue depuis ; vérifiez-le, puis recommencez'
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    // Seconde ceinture : le bouton est grisé sur une échéance d'un exercice figé, et la raison déjà dite au-dessus.
    if (refusAjout || refusDescription || refusPart || refusMontantsAjout) return
    // Un montant que la règle commune ne lit pas ne part pas : il se dit, et rien ne s'écrit (lib/saisieDecimale.ts).
    const refusDesChamps = refusDesSaisies([
      ['Montant appelé', montantAppele, MONTANT_SIGNE], ['Montant versé', montantVerse, MONTANT_SIGNE], ['dont CSG-CRDS', montantCsgCrds, MONTANT_SIGNE],
    ])
    if (refusDesChamps) { setError(refusDesChamps); return }
    if (nombreSaisi(montantAppele, MONTANT_SIGNE) === null) { setError('Le montant appelé est à renseigner.'); return }
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (saisieEnCours.current || ajoutIncertain) return
    saisieEnCours.current = true
    setSaving(true)
    setError(null)
    // Les échéances identiques à celle qui part, déjà lues : après une réponse perdue, la relecture en compte-t-elle une de plus ?
    // Sans unicité en base, un second « Ajouter » compterait la cotisation deux fois en BK. Jugé seulement sur une liste lue en
    // entier avant le clic.
    const appele = nombreSaisi(montantAppele, MONTANT_SIGNE) as number
    const verse = nombreSaisi(montantVerse, MONTANT_SIGNE)
    const csg = nombreSaisi(montantCsgCrds, MONTANT_SIGNE)
    const semblables = (liste: readonly CotisationDeclaree[]) => liste.filter((c) => c.echeance === echeance
      && c.montant_appele === appele && (c.montant_verse ?? null) === verse && (c.montant_csg_crds ?? null) === csg
      && c.previsionnel === previsionnel).length
    const avant = cotisationsIncompletes === null && !loading ? semblables(cotisations) : null
    try {
      const { error: insertError } = await supabase.from('cotisations_declarees').insert({
        dossier_id: dossierId,
        echeance,
        montant_appele: appele,
        montant_verse: verse,
        montant_csg_crds: csg,
        previsionnel,
        ...(descriptionLue && 'valeurs' in descriptionLue ? descriptionLue.valeurs : {}),
        ...(partLue?.ok && partLue.valeur !== null ? { montant_autres_impots: partLue.valeur } : {}),
      })
      if (insertError) throw insertError
      viderLeFormulaire()
      // L'onglet reste ouvert sur ce qu'il écrit : le verrou attend la relecture, sans quoi un nouvel envoi partirait
      // pendant que la liste ne porte pas encore l'échéance qui vient d'être écrite.
      await load()
    } catch (err) {
      // Partie sans réponse (connexion coupée), l'échéance a pu s'écrire : la phrase le dit, en français, et la liste se relit avant
      // tout second « Ajouter », sous le verrou — un second envoi la compterait deux fois en BK (relecture adverse du 12/12/2026).
      // La relecture TRANCHE quand elle revient complète : une échéance de plus, le formulaire est vidé comme après un succès ;
      // aucune, la phrase dit qu'elle n'est pas enregistrée ; illisible, « Ajouter » attend une lecture complète.
      const coupe = gesteDuCabinetCoupe(err, 'l’échéance est peut-être enregistrée')
      setError(coupe ?? messageErreur(err))
      if (coupe) {
        const relues = await load()
        if (relues === null) {
          setAjoutIncertain(true)
          setError(`${coupe} La liste n’a pas pu être relue : « Ajouter » attend qu’elle le soit.`)
        } else if (avant !== null) {
          if (semblables(relues) > avant) {
            viderLeFormulaire()
            setError(`${CONNEXION_COUPEE_EN_TETE} avant la réponse, mais la relecture montre l’échéance enregistrée : elle est dans la liste.`)
          } else {
            setError(`${CONNEXION_COUPEE_EN_TETE} avant la réponse, et la relecture ne montre pas l’échéance : elle n’est pas enregistrée, vous pouvez recommencer.`)
          }
        }
      }
    } finally {
      saisieEnCours.current = false
      setSaving(false)
    }
  }

  function viderLeFormulaire() {
    setDescription(saisieDeLaDescription({}))
    setMontantAutresImpots('')
    setEcheance('')
    setMontantAppele('')
    setMontantVerse('')
    setMontantCsgCrds('')
    setPrevisionnel(false)
  }

  // `lignes_bancaires.cotisation_id` est en `ON DELETE SET NULL` : une suppression directe laisserait le
  // prélèvement qui la paie « rapproché » sans plus rien qui le justifie, et son écriture au brouillon.
  // `supprimer_echeance_cotisation` remet ce mouvement à traiter et retire son écriture, puis l'échéance,
  // dans une transaction — et refuse sur une écriture validée (le drapeau de la préparée 215 levé, `retirer_echeance_de_cotisation`
  // fait de même sur la version lue et le mouvement lu, et refuse une échéance changée, partie, ou payée par un autre mouvement que
  // le lu depuis). La confirmation NOMME le mouvement : une confirmation nomme ce qu'on perd. Sous le verrou des écritures du relevé,
  // et son refus se dit : un retrait qui échoue sans un mot laisserait recliquer pour le même silence.
  async function supprimer(c: CotisationDeclaree) {
    if (ecritureEnCours.current) return
    // Seconde ceinture : le bouton d'une échéance figée n'est pas rendu.
    // Figée, ou datée d'un exercice validé où le retrait la ramènerait (`refusDuRetrait`, relecture adverse du 02/12/2026).
    const refusRetrait = refusDuRetrait(c, contexteDesGestes)
    if (refusRetrait) {
      setError(refusRetrait)
      return
    }
    // La préparée 215 levée, la base retire sur le mouvement que la liste a lu (COURSES3-Q3 (A)) : sur des paiements lus en partie,
    // l'onglet n'a lu celui d'aucune échéance — rien ne part (seconde ceinture : la raison remplace le bouton).
    if (RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU && paiementsIncomplets !== null) {
      setError(retraitSuspenduSurDesPaiementsLusEnPartie(paiementsIncomplets))
      return
    }
    // Payée depuis le compte personnel, elle emporte son paiement et son écriture (la clé est en cascade) : la
    // confirmation le nomme.
    // L'avis rattaché redevient libre (`on delete set null`) : la confirmation le nomme, comme celle de la réunion
    // (scen-cotisations-annee#1), de quelque catégorie qu'il soit ; « Retirer » reste offert sur des avis lus en partie, et la
    // confirmation dit alors qu'elle ne les a pas lus en entier (jour-15#1).
    const avis = avisDe(c)
    const message = [avertissementRetraitEcheance(paiementDe.get(c.id) ?? null, paiementsIncomplets === null), avertissementSuppressionEcheancePayee(c),
      avis !== null ? avisRedevenuNonRattache(avis) : avisRattachesIncomplets !== null ? AVIS_RATTACHES_LUS_EN_PARTIE : null]
      .filter((m) => m !== null).join(' ')
    // La question nomme l'échéance (sa date, son appelé) : « Retirer cette échéance ? » ne disait pas laquelle (banc du 18/12/2026).
    if (!window.confirm(`Retirer l’échéance du ${formatDate(c.echeance)} (${formatMoney(c.montant_appele)} appelés) ?\n\n${message}`)) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      if (RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU) {
        // La préparée 215 (COURSES3-Q2 et Q3 (A)) : l'échéance telle que la liste l'a lue, payée par le mouvement qu'elle a lu (ou par
        // aucun), ce que la confirmation a nommé ; la base le juge sous ses verrous — changée, partie, ou payée autrement depuis, elle
        // ne retire rien, et la liste relue ci-dessous montre ce qui a changé. Aucune relecture ici : elle laisserait sa fenêtre.
        const { error: erreurRetrait } = await supabase.rpc(FONCTION_DU_RETRAIT, parametresDuRetrait(dossierId, c, paiementDe.get(c.id) ?? null))
        if (erreurRetrait) {
          setError(gesteDuCabinetCoupe(erreurRetrait, 'le retrait est peut-être fait')
            ?? refusDuRetraitDit(messageErreur(erreurRetrait, 'raison inconnue')))
        }
      } else {
        // La confirmation a nommé le mouvement LU (ou aucun) : un rapprochement posé ou défait depuis ne se défait pas sans elle.
        // Sur un relevé lu en partie, elle n'en a nommé aucun avec certitude : rien à retenir.
        const change = paiementsIncomplets === null ? await paiementChangeDepuisLaLecture(c, paiementDe.get(c.id) ?? null) : null
        if (change) {
          setError(`L’échéance n’a pas été retirée : ${change}.`)
        } else {
          const { error: erreurRetrait } = await supabase.rpc('supprimer_echeance_cotisation', { p_cotisation_id: c.id })
          if (erreurRetrait) {
            setError(gesteDuCabinetCoupe(erreurRetrait, 'le retrait est peut-être fait')
              ?? `L’échéance n’a pas pu être retirée : ${messageErreur(erreurRetrait, 'raison inconnue')}`)
          }
        }
      }
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Chaque échéance par la même fonction de la base que le rapprochement de l'onglet Banque : elle vérifie
  // l'écriture et l'écrit avec le rapprochement, et remplace celle qui ne correspond plus. Un refus
  // n'interrompt pas le lot, et se dit ; une coupure de la connexion l'arrête, et se dit. Le verrou se relâche APRÈS la relecture : relâché avant, la liste
  // montrerait encore « Écrire les N » sur des échéances déjà écrites, le temps qu'elle revienne.
  async function ecrireLesEcheances() {
    if (ecritureEnCours.current || echeancesSuspendues || aEcrire.length === 0) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      const echecs: string[] = []
      let ecrites = 0
      let coupure: string | null = null
      for (const { ligne, cotisation } of aEcrire) {
        const duMouvement = planDuMouvement(modele.plan, ligne, banques)
        if ('refus' in duMouvement) { echecs.push(duMouvement.refus); continue }
        // Le rapprochement encore tel que lu : sinon la fonction le RÉTABLIRAIT (voir `paiementChangeDepuisLaLecture`).
        const change = await paiementChangeDepuisLaLecture(cotisation, ligne)
        if (change) { echecs.push(`l’échéance du ${formatDate(cotisation.echeance)} ne s’écrit pas : ${change}`); continue }
        const { error: erreurEcriture } = await supabase.rpc('rapprocher_cotisation', {
          p_ligne_bancaire_id: ligne.id,
          p_cotisation_id: cotisation.id,
          p_ecritures: ecritureDeLaCotisation(ligne, cotisation, modeComptable, duMouvement.plan),
        })
        // UNE COUPURE N'EST PAS UN REFUS, ET LE LOT S'ARRÊTE LÀ (relectures adverses des 12 et 13/12/2026, la règle des virements) : la base
        // a pu écrire sans que la réponse revienne, et les suivantes partiraient dans le même vide.
        coupure = erreurEcriture ? gesteDuCabinetCoupe(erreurEcriture, aEcrire.length === 1
          ? 'l’écriture de l’échéance est peut-être faite'
          : 'l’écriture de l’échéance en cours est peut-être faite, les suivantes n’ont pas été envoyées') : null
        if (coupure !== null) break
        if (erreurEcriture) echecs.push(messageErreur(erreurEcriture, 'raison inconnue'))
        else ecrites += 1
      }
      if (echecs.length > 0 || coupure !== null) {
        // Accordé (lib/pluriel.ts) : « 1 n’ont pas pu l’être » se lisait sur un seul échec (relecture adverse du 12/12/2026).
        window.alert(
          `${accorderLeGroupe(ecrites, 'échéance[s] écrite[s]')} sur ${aEcrire.length}`
          + (coupure !== null
            ? ` avant la coupure. ${coupure}`
              + (echecs.length > 0 ? ` Avant elle, ${accorderLeGroupe(echecs.length, '[n’a|n’ont] pas pu l’être')} : ${echecs[0]}` : '')
            : `. ${accorderLeGroupe(echecs.length, '[n’a|n’ont] pas pu l’être')} : ${echecs[0]}`),
        )
      }
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // DÉCLARER UNE ÉCHÉANCE PAYÉE DEPUIS LE COMPTE PERSONNEL : la base vérifie l'écriture composée par le module et l'écrit
  // avec la date du paiement, d'un seul tenant. Sous le verrou des écritures du relevé : ces gestes écrivent le même
  // brouillon, et « Écrire les N » ou « Retirer » partis pendant celui-ci liraient une échéance qui change sous eux. Le
  // verrou se relâche APRÈS la relecture : relâché avant, la ligne offrirait encore de déclarer l'échéance déjà payée.
  async function declarerPaiementPersonnel(c: CotisationDeclaree, date: string) {
    if (ecritureEnCours.current) return
    // Seconde ceinture : le bouton est grisé sur un refus, et la raison dite au-dessus — la base reste juge.
    if (ecritureSuspendue || ouverture === undefined || loading) return
    if (refusPaiementPersonnel(c, date, contextePaiementPersonnel(c))) return
    ecritureEnCours.current = true
    setEnCours(true)
    setErreurPaiementPersonnel(null)
    try {
      const { error: erreurDeclaration } = await supabase.rpc(
        'enregistrer_paiement_personnel_cotisation', argumentsDeLaDeclaration(dossierId, c, date, modele),
      )
      if (erreurDeclaration) {
        setErreurPaiementPersonnel(gesteDuCabinetCoupe(erreurDeclaration, 'le paiement est peut-être déclaré')
          ?? `Le paiement n’a pas pu être déclaré : ${messageErreur(erreurDeclaration, 'raison inconnue')}`)
      } else {
        setPaiementPersonnelDe(null)
      }
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // LE RETRAIT D'UN PAIEMENT PERSONNEL — offert seulement quand sa fonction est en base (`RETRAIT_EXPORTE`) : il défait
  // le paiement et son écriture ensemble, et l'échéance compte de nouveau à son échéance. Même verrou, même relecture. La
  // confirmation nomme les lignes du brouillon telles qu'elles sont — sur un brouillon lu en partie, sans les détailler.
  async function retirerPaiementPersonnel(c: CotisationDeclaree) {
    if (!RETRAIT_EXPORTE || ecritureEnCours.current) return
    const refus = refusRetraitPaiementPersonnel(c, anneesValidees)
    if (refus) {
      setError(refus.message)
      return
    }
    if (!window.confirm(`Retirer ce paiement ?\n\n${avertissementRetraitPaiementPersonnel(c, modele, ecrituresIncompletes ? null : ecritures)}`)) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      const { error: erreurRetrait } = await supabase.rpc('retirer_paiement_personnel_cotisation', {
        p_dossier_id: dossierId, p_cotisation_id: c.id,
      })
      if (erreurRetrait) {
        setError(gesteDuCabinetCoupe(erreurRetrait, 'le retrait du paiement est peut-être fait')
          ?? `Le paiement n’a pas pu être retiré : ${messageErreur(erreurRetrait, 'raison inconnue')}`)
      }
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // UNE MISE À JOUR QUI RETIENT LA VERSION LUE : l'échéance n'est écrite que si elle est encore telle que l'onglet l'a lue
  // — ses montants, sa date, son marqueur, son paiement personnel (aucun, ou le même : la description seule d'une échéance
  // payée depuis le compte personnel se dit encore, TNS-Q2). Une ligne rendue dit qu'elle l'a été ; aucune, qu'elle a
  // changé depuis, ou que la base ne l'a pas laissée écrire (une mise à jour que la policy écarte ne lève rien).
  // Partie sans réponse (connexion coupée), elle a pu s'écrire : `coupe`, la phrase que l'appelant dit telle quelle (`peutEtre`), jamais
  // « n’a pas été modifiée » (relecture adverse du 12/12/2026) ; `refus`, ce que la base a dit ou n'a pas écrit.
  async function mettreAJourLEcheance(
    c: CotisationDeclaree, valeurs: ValeursDeLEcheance, peutEtre: string,
  ): Promise<{ refus: string } | { coupe: string } | null> {
    let requete = supabase.from('cotisations_declarees').update(valeurs)
      .eq('id', c.id).eq('echeance', c.echeance).eq('montant_appele', c.montant_appele).eq('previsionnel', c.previsionnel)
    requete = c.paiement_personnel_le == null
      ? requete.is('paiement_personnel_le', null)
      : requete.eq('paiement_personnel_le', c.paiement_personnel_le)
    requete = c.montant_verse == null ? requete.is('montant_verse', null) : requete.eq('montant_verse', c.montant_verse)
    requete = c.montant_csg_crds == null ? requete.is('montant_csg_crds', null) : requete.eq('montant_csg_crds', c.montant_csg_crds)
    // La description lue se retient aussi (TNS-Q2), quand les colonnes sont dans la lecture : une échéance décrite autrement
    // depuis ne s'écrase pas.
    if (lueAvecSaDescription(c)) {
      requete = c.organisme == null ? requete.is('organisme', null) : requete.eq('organisme', c.organisme)
      requete = c.annee_payee == null ? requete.is('annee_payee', null) : requete.eq('annee_payee', c.annee_payee)
      requete = c.nature == null ? requete.is('nature', null) : requete.eq('nature', c.nature)
      requete = c.part_regularisation == null
        ? requete.is('part_regularisation', null)
        : requete.eq('part_regularisation', c.part_regularisation)
    }
    // La part « autres impôts » lue se retient de même (EXP58-Q6), quand sa colonne est dans la lecture.
    if (lueAvecSaPart(c)) {
      requete = c.montant_autres_impots == null
        ? requete.is('montant_autres_impots', null)
        : requete.eq('montant_autres_impots', c.montant_autres_impots)
    }
    const { data, error: erreurMaj } = await requete.select('id').maybeSingle()
    if (erreurMaj) {
      const coupe = gesteDuCabinetCoupe(erreurMaj, peutEtre)
      return coupe ? { coupe } : { refus: messageErreur(erreurMaj, 'raison inconnue') }
    }
    if (!data) return { refus: 'elle a changé depuis sa lecture, ou la base ne l’a pas laissée écrire ; relisez la liste et recommencez' }
    return null
  }

  // « MODIFIER » (COT-Q3). Rejugée ici sur la liste telle qu'elle est au clic : la fenêtre a pu rester ouverte pendant une
  // relecture. Sur une échéance rapprochée dont l'écriture change (sa CSG-CRDS, en trésorerie), la base la réécrit APRÈS la
  // mise à jour, par la fonction de « Écrire les N » : un échec laisse l'échéance modifiée et son écriture « À réécrire »,
  // ce que l'onglet montre, et le message nomme le bouton qui la réécrit.
  async function modifier(c: CotisationDeclaree, saisie: SaisieDeLEcheance) {
    if (ecritureEnCours.current) return
    if (gestesSuspendus || loading) return
    const jugement = jugerLaModification(c, saisie, contexteDesGestes)
    if ('refus' in jugement) {
      setErreurModification(jugement.refus.message)
      return
    }
    ecritureEnCours.current = true
    setEnCours(true)
    setErreurModification(null)
    setErreurGeste(null)
    try {
      // Le jugement (ses effets, sa réécriture) a lu le mouvement qui la paie : encore lui, ou rien n'est écrit.
      const paiementChange = await paiementChangeDepuisLaLecture(c, paiementDe.get(c.id) ?? null)
      const refusMaj = paiementChange
        ? { refus: paiementChange }
        : await mettreAJourLEcheance(c, jugement.valeurs, 'la modification est peut-être enregistrée')
      if (refusMaj) {
        setErreurModification('coupe' in refusMaj ? refusMaj.coupe : `L’échéance n’a pas été modifiée : ${refusMaj.refus}.`)
        await load()
        return
      }
      setModificationDe(null)
      if (jugement.reecriture) {
        const { ligne, ecritures: lignesEcriture } = jugement.reecriture
        const { error: erreurEcriture } = await supabase.rpc('rapprocher_cotisation', {
          p_ligne_bancaire_id: ligne.id, p_cotisation_id: c.id, p_ecritures: lignesEcriture,
        })
        if (erreurEcriture && estUneCoupureDuReseau(erreurEcriture)) {
          // Une coupure n'affirme pas l'échec de la réécriture : sa réponse seule a pu se perdre.
          setErreurGeste(
            `L’échéance du ${formatDate(jugement.valeurs.echeance)} est modifiée, mais ${CONNEXION_COUPEE} avant la réponse de la `
            + `réécriture de son prélèvement du ${formatDate(ligne.date)} : elle est peut-être faite. Relisez la liste une fois le `
            + 'réseau revenu ; « Écrire cette échéance », ci-dessus, la réécrit au besoin.',
          )
        } else if (erreurEcriture) {
          setErreurGeste(
            `L’échéance du ${formatDate(jugement.valeurs.echeance)} est modifiée, mais l’écriture de son prélèvement du `
            + `${formatDate(ligne.date)} n’a pas pu être réécrite : ${messageErreur(erreurEcriture, 'raison inconnue')}. `
            + '« Écrire cette échéance », ci-dessus, la réécrit.',
          )
        }
      }
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // L'ÉCHÉANCE RELUE, COMPARÉE À CE QUE L'ONGLET A LU (`changeeDepuisSaLecture`) : nul quand rien n'a changé, sinon la raison. Il
  // reste la fenêtre de la relecture à l'appel, quelques millisecondes, comme pour le rapprochement relu ci-dessus.
  async function echeanceChangeeDepuisLaLecture(c: CotisationDeclaree): Promise<string | null> {
    const { data, error: erreurRelecture } = await supabase.from('cotisations_declarees').select('*')
      .eq('id', c.id).eq('dossier_id', dossierId).maybeSingle()
    if (erreurRelecture) return `elle n’a pas pu être relue (${messageErreur(erreurRelecture, 'raison inconnue')}) ; rechargez la page`
    const relue: CotisationDeclaree | null = data
    if (!changeeDepuisSaLecture(c, relue)) return null
    return relue
      ? 'elle a changé depuis la lecture de la liste, relue depuis ; vérifiez-la, puis recommencez'
      : 'elle a été retirée depuis la lecture de la liste, relue depuis'
  }

  // L'ÉCHÉANCE RELUE TELLE QUE LA BASE LA PORTE : la ligne, nulle si elle est partie, ou nul si la relecture n'a pas pu se faire.
  async function relireLEcheance(id: string): Promise<CotisationDeclaree | null> {
    const { data, error: erreurRelecture } = await supabase.from('cotisations_declarees').select('*')
      .eq('id', id).eq('dossier_id', dossierId).maybeSingle()
    return erreurRelecture ? null : data
  }

  // L'ÉCHÉANCE RELUE APRÈS UNE RÉPONSE PERDUE DE LA RÉUNION EN BASE (COURSES3-Q1) : la ligne, nulle si elle est partie, « illisible » si
  // la relecture n'a pas pu se faire — jamais l'une pour l'autre.
  async function relireLEcheanceOuIllisible(id: string): Promise<EcheanceRelueApresLaCoupure> {
    const { data, error: erreurRelecture } = await supabase.from('cotisations_declarees').select('*')
      .eq('id', id).eq('dossier_id', dossierId).maybeSingle()
    return erreurRelecture ? 'illisible' : data
  }

  // « RÉUNIR » (COT-Q1). Deux écritures, dans l'ordre que lib/gestesDesEcheances.ts justifie : la gardée portée à la somme
  // d'abord, l'autre retirée ensuite, par la fonction de « Retirer ». La première refusée, rien n'est écrit ; la seconde
  // refusée, la réunion est INACHEVÉE — dite au-dessus du tableau après la relecture, avec le geste qui la finit. Jamais
  // « réunies » sur un échec.
  async function reunir(gardee: CotisationDeclaree, retiree: CotisationDeclaree) {
    if (ecritureEnCours.current) return
    if (gestesSuspendus || loading) return
    const refus = refusDeLaReunion(gardee, retiree, contexteDesGestes)
    if (refus) {
      setErreurReunion(refus)
      return
    }
    ecritureEnCours.current = true
    setEnCours(true)
    setErreurReunion(null)
    setErreurGeste(null)
    try {
      const valeurs = valeursReunies(gardee, retiree)
      // COURSES3-Q1 (A), la préparée 192 : la réunion d'un seul tenant, par la fonction en base — ses verrous dans un ordre total, les
      // versions lues, les refus de l'écran et la somme nommée tenus par elle (lib/reunionDesEcheancesEnBase.ts) ; tout ou rien, ni
      // « inachevée » ni second appel. Une réponse perdue se tranche par la relecture des deux. Le drapeau baissé, comme hier.
      if (REUNION_DES_ECHEANCES_EN_BASE_PREVUE) {
        const { error: erreurDeLaReunion } = await supabase.rpc(FONCTION_DE_LA_REUNION, parametresDeLaReunion(dossierId, gardee, retiree, valeurs))
        if (erreurDeLaReunion && estUneCoupureDuReseau(erreurDeLaReunion)) {
          const gardeeRelue = await relireLEcheanceOuIllisible(gardee.id)
          const retireeRelue = await relireLEcheanceOuIllisible(retiree.id)
          const issue = issueDeLaReunionCoupee(gardee, retiree, valeurs, gardeeRelue, retireeRelue)
          if (issue === 'rien') {
            setErreurReunion(`Rien n’a été réuni : ${CONNEXION_COUPEE} avant la réponse, mais la relecture montre les deux échéances telles que vous les aviez lues. Vous pouvez recommencer.`)
          } else {
            setReunionAvec(null)
            if (issue === 'incertaine') {
              setErreurGeste(gesteDuCabinetCoupe(erreurDeLaReunion, 'la réunion est peut-être faite') ?? CONNEXION_COUPEE)
            }
          }
        } else if (erreurDeLaReunion) {
          setErreurReunion(refusDeLaReunionDit(messageErreur(erreurDeLaReunion, 'raison inconnue')))
        } else {
          setReunionAvec(null)
        }
        await load()
        return
      }
      // Ni l'une ni l'autre n'était payée à la lecture : un mouvement rapproché de l'une depuis arrête la réunion AVANT toute
      // écriture — sinon le retrait de la seconde défaisait ce rapprochement, que la confirmation n'avait pas nommé.
      for (const c of [gardee, retiree]) {
        const change = await paiementChangeDepuisLaLecture(c, null)
        if (change) {
          setErreurReunion(`Rien n’a été réuni : l’échéance du ${formatDate(c.echeance)} — ${change}.`)
          await load()
          return
        }
      }
      // L'échéance à retirer TELLE QUE LUE (relecture adverse du 12/12/2026) : la gardée retient sa version, mais
      // `supprimer_echeance_cotisation` n'en prend pas — changée depuis, elle serait sommée sur ses montants d'avant, puis retirée
      // avec ses montants neufs, que la confirmation n'a pas nommés. Relue avant la première écriture, et encore avant son retrait.
      const retireeChangee = await echeanceChangeeDepuisLaLecture(retiree)
      if (retireeChangee) {
        setErreurReunion(`Rien n’a été réuni : l’échéance du ${formatDate(retiree.echeance)} — ${retireeChangee}.`)
        await load()
        return
      }
      // Partie sans réponse, la gardée porte peut-être déjà la somme, l'autre restant : la phrase dit comment le voir et le finir.
      let refusMaj = await mettreAJourLEcheance(gardee, valeurs,
        `l’échéance du ${formatDate(gardee.echeance)} porte peut-être déjà la somme des deux ; si c’est le cas, retirez celle du ${formatDate(retiree.echeance)}`)
      // LA GARDÉE RELUE APRÈS UNE RÉPONSE PERDUE (relecture adverse du 12/12/2026) : la fenêtre restait ouverte sur la même paire, et
      // le clic suivant, jugé sur la gardée relue — déjà à la somme —, la sommait une seconde fois avant de retirer l'autre : la
      // cotisation comptée deux fois en BK. La gardée se relit donc : à la somme, la mise à jour est faite et le geste se finit ;
      // inchangée, rien n'est réuni, dit net ; autrement (relecture coupée, ou changée par une autre session), l'incertitude se dit
      // et la fenêtre se ferme — elle ne propose plus de sommer.
      if (refusMaj && 'coupe' in refusMaj) {
        const relue = await relireLEcheance(gardee.id)
        if (relue && !changeeDepuisSaLecture({ ...gardee, ...valeurs }, relue)) {
          refusMaj = null
        } else if (relue && !changeeDepuisSaLecture(gardee, relue)) {
          setErreurReunion(`Rien n’a été réuni : ${CONNEXION_COUPEE} avant la réponse, mais la relecture montre que l’échéance du ${formatDate(gardee.echeance)} n’a pas changé. Vous pouvez recommencer.`)
          await load()
          return
        } else {
          setReunionAvec(null)
          setErreurGeste(refusMaj.coupe)
          await load()
          return
        }
      }
      if (refusMaj) {
        // Une coupure est sortie plus haut (relue, ou dite) : il ne reste ici qu'un refus rendu ; le type le redit.
        setErreurReunion('coupe' in refusMaj
          ? String(refusMaj.coupe)
          : `Rien n’a été réuni : l’échéance du ${formatDate(gardee.echeance)} n’a pas été modifiée — ${refusMaj.refus}.`)
        await load()
        return
      }
      setReunionAvec(null)
      // Changée entre les deux écritures : elle reste, et la réunion se dit inachevée — le retrait se décide de nouveau, sur la
      // confirmation de « Retirer », qui la nomme telle qu'elle est.
      const changeeEntreDeux = await echeanceChangeeDepuisLaLecture(retiree)
      if (changeeEntreDeux) {
        setReunionInachevee({ gardee, retiree, raison: changeeEntreDeux })
        await load()
        return
      }
      const { error: erreurRetrait } = await supabase.rpc('supprimer_echeance_cotisation', { p_cotisation_id: retiree.id })
      setReunionInachevee(erreurRetrait
        // La gardée telle qu'elle était lue : l'avis recalcule la somme qu'elle porte désormais (`reunionInacheveeDite`).
        ? { gardee, retiree, raison: estUneCoupureDuReseau(erreurRetrait) ? CONNEXION_COUPEE : messageErreur(erreurRetrait, 'raison inconnue') }
        : null)
      await load()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // LE RATTACHEMENT D'UN AVIS RETIENT CE QU'IL A LU (relecture adverse du 12/12/2026) : l'avis libre pour « Attacher… », rattaché
  // à CETTE échéance pour « Détacher » — un avis rattaché ailleurs depuis par une autre session y était déplacé, ou en était
  // détaché, sans un mot. La ligne rendue dit qu'il l'a été ; aucune, qu'il a changé depuis (ou que la base ne l'a pas laissé
  // écrire). Refusé, le geste se DIT : la relecture laisse l'avis sans son document, et sans un mot on le croirait joint.
  async function changerLeRattachement(documentId: string, lu: string | null, vers: string | null) {
    if (rattachementEnCours.current) return
    rattachementEnCours.current = true
    const geste = vers ? 'rattaché' : 'détaché'
    try {
      let requete = supabase.from('documents_divers').update({ attached_to_cotisation_id: vers }).eq('id', documentId)
      requete = lu === null ? requete.is('attached_to_cotisation_id', null) : requete.eq('attached_to_cotisation_id', lu)
      const { data, error: erreurRattachement } = await requete.select('id').maybeSingle()
      setError(erreurRattachement
        ? gesteDuCabinetCoupe(erreurRattachement, `le document est peut-être ${geste}`)
          ?? `Le document n’a pas pu être ${geste} : ${messageErreur(erreurRattachement, 'refus de la base')}`
        : !data
          ? `Le document n’a pas été ${geste} : il a changé depuis la lecture de la liste, relue depuis, ou la base ne l’a pas laissé écrire.`
          : null)
      await load()
    } finally {
      rattachementEnCours.current = false
    }
  }

  async function attacherDocument(cotisationId: string, documentId: string) {
    if (!documentId) return
    await changerLeRattachement(documentId, null, cotisationId)
  }

  async function detacherDocument(cotisationId: string, documentId: string) {
    await changerLeRattachement(documentId, cotisationId, null)
  }

  // Upload direct depuis cet onglet, sans passer par Documents — pratique pour les vieux appels de
  // cotisation (années précédentes) qu'on n'a pas forcément fait passer par un import en masse.
  // Catégorie forcée à "cotisation" (contexte de l'onglet). L'extraction (jusqu'à 50s sur un multi-pages) se fait AVANT
  // l'envoi depuis le 27/11/2026 (BOR6 : un bordereau reconnu à sa lecture ne se dépose pas) — un avis d'appel réel a un échéancier de plusieurs
  // mensualités (pas "un montant + une date"), proposées ci-dessous dès qu'elles arrivent, jamais
  // créées automatiquement sans confirmation.
  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const choisi = e.target.files?.[0]
    if (!choisi) return
    if (depotEnCours.current) return
    depotEnCours.current = true
    setUploading(true)
    setError(null)
    setIssueDuDepot(null)
    setAvisDuFichierConverti(null)
    setEcheancesProposees([])
    setOrganismeDeLAvis('')
    setDiagCotisation(undefined)
    try {
      // Une photo HEIC se convertit en JPEG avant tout le reste (drapeau levé ; lib/pieceADeposer.ts) : le fichier qui suit est
      // le JPEG ; baissé, ou pour tout autre fichier, le fichier choisi.
      const { fichier: file, convertie, refus: refusDeLaConversion } = await fichierADeposer(choisi)
      // Les bornes du seau des pièces (ligne 22.6) avant toute lecture et tout envoi : le refus se dit avec le poids et
      // la borne, et l'avis part RÉÉTIQUETÉ du type que le seau admet (lib/bornesStockage.ts). Avant elles, le décodeur des
      // photos HEIC qui n'a pas pu se charger, dit comme tel (jamais « format non pris en charge »).
      if (refusDeLaConversion) {
        setError(`Ce fichier n’est pas déposé : ${refusDeLaConversion.message}.`)
        return
      }
      const pret = await preparerPiece(file)
      if ('refus' in pret) {
        setError(`Ce fichier n’est pas déposé : ${pret.refus.message}.`)
        return
      }
      const hash = await hashFichier(file)
      if (await fichierDejaPresent(dossierId, hash)) {
        setError('Ce fichier est déjà présent dans ce dossier (Pièces ou Documents) — pas réajouté.')
        return
      }
      // LA LECTURE AVANT LE STOCKAGE (BOR6, troisième partie, ce qui restait, 27/11/2026) : une photo d'un bordereau de
      // télétransmission, ou un PDF numérisé, ne se reconnaît qu'à la lecture d'extract-piece ; reconnu, rien ne part. La même
      // lecture propose ensuite les échéances : elle ne tourne plus en arrière-plan après le dépôt, et le dépôt l'attend.
      setAnalyseEnCours(true)
      const lecture = await lireAvantLeStockage(file).finally(() => setAnalyseEnCours(false))
      if (lecture.etat === 'bordereau') {
        setError(`Ce fichier n’est pas déposé : ${REFUS_D_UN_BORDEREAU_LU}.`)
        return
      }
      // PATIENT-DOC-Q1 (A) : un numéro de sécurité sociale lu (extract-piece levée) ne part pas non plus ; l'avis porte le plus
      // souvent celui du praticien, et l'échéancier se saisit alors à la main (PATIENT-DOC-Q2 (D)).
      if (lecture.etat === 'numero_de_securite_sociale') {
        setError(`Ce fichier n’est pas déposé : ${REFUS_D_UN_AVIS_PORTANT_UN_NUMERO_DE_SECURITE_SOCIALE}.`)
        return
      }
      // La clé sans le nom du fichier (PATIENT-Q2 (A)) : le nom reste dans la ligne.
      const path = cleDuFichierDepose(dossierId, Date.now(), pret.type, 'documents')
      const { error: uploadError } = await supabase.storage.from('pieces').upload(path, pret.corps)
      if (uploadError) {
        // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot, lib/importFichiers.ts) : le fichier a pu
        // arriver sans que sa réponse revienne, et aucune ligne ne le désigne — « Relisez la liste » renvoyait où il n'est pas.
        // Rien ne le retire (une issue inconnue), et l'erreur le dit par la phrase commune du dépôt du cabinet.
        if (estUneCoupureDuReseau(uploadError)) {
          console.error(`[CotisationsTab] l'envoi de ${path} est resté sans réponse : le fichier a peut-être été reçu, sans ligne qui le désigne`)
          throw new Error(avecLeFichierLaisse(CONNEXION_COUPEE_EN_TETE, fichierLaisseAuCabinet('envoi_sans_reponse', 1)))
        }
        throw new Error(messageErreur(uploadError))
      }
      const { error: insertError } = await supabase.from('documents_divers').insert({
        dossier_id: dossierId,
        storage_path: path,
        storage_hash: hash,
        nom_fichier: file.name,
        categorie: 'cotisation',
      })
      if (insertError) {
        // Le fichier vient d'être déposé et la base refuse la ligne qui le désigne : il est retiré, comme aux autres dépôts
        // (relecture adverse du chemin d'une pièce, 28/11/2026) — sur une réponse de la base seulement (`refusRenduParLaBase`).
        // Le retrait se VÉRIFIE sur ce que le stockage rend retiré (`retirerEtVerifier`), et l'erreur dit le fichier resté, ou
        // l'issue incertaine d'une insertion sans réponse (DEPOT-EDGE-Q1, comme lib/importFichiers.ts).
        if (refusRenduParLaBase(insertError)) {
          const bilan = await retirerEtVerifier('pieces', [path], 'CotisationsTab', dossierId)
          // Le même avis déposé par une autre session entre la relecture et l'insertion (COURSES-BASE-Q1, la préparée n° 72) :
          // la phrase de la relecture, le fichier de ce dépôt retiré.
          const doublon = estLeDoublonDeLEmpreinte(insertError, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)
          if (bilan.restes.length === 0 && doublon) {
            setError('Ce fichier est déjà présent dans ce dossier (Pièces ou Documents) — pas réajouté.')
            // La relecture attendue AVANT que le verrou se relâche (relecture du 25/12/2026).
            await load()
            return
          }
          if (bilan.restes.length === 0) throw insertError
          throw new Error(avecLeFichierLaisse(doublon ? 'Ce fichier est déjà présent dans ce dossier (Pièces ou Documents)' : messageErreur(insertError),
            fichierLaisseAuCabinet('reste', 1)))
        }
        throw new Error(avecLeFichierLaisse(messageErreur(insertError), fichierLaisseAuCabinet('incertain', 1)))
      }
      if (convertie !== null) setAvisDuFichierConverti(avisDeConversion([convertie.nomOriginal]))
      const extraction = lecture.etat === 'lue' ? lecture.extraction : null
      const lues = extraction?.lecture_cotisation.echeances ?? []
      setEcheancesProposees(lues)
      setOrganismeDeLAvis('')
      setIssueDuDepot(issueDUnAvisDepose(extraction ? lues.length : null, pdfTropLourdPourEtreLu(file)))
      // Toujours affiché (pas seulement à zéro résultat) : un document peut manquer une partie de
      // ses échéances (ex. l'année suivante) alors que le reste a bien été trouvé — invisible
      // autrement.
      setDiagCotisation(extraction?.lecture_cotisation._diag_cotisation)
      // La relecture ATTENDUE avant que le verrou se relâche (relecture du 25/12/2026) : non attendue, un second avis déposé
      // pendant elle partait sur la liste d'avant. Lancée après les propositions, qui s'affichent dès maintenant, sous
      // « en cours de lecture » tant qu'elle n'est pas revenue (la création l'attend, `loading`).
      await load()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      // Relâché à la fin du dépôt, lecture comprise : depuis le 27/11/2026, elle précède l'envoi (un bordereau ne part pas).
      depotEnCours.current = false
      setUploading(false)
      e.target.value = ''
    }
  }

  // Une échéance "prévisionnelle" (CARPIMKO, année suivante) déjà créée peut être re-proposée plus
  // tard par l'appel définitif, à la même date mais avec le vrai montant — on corrige alors la ligne
  // existante (montant + retrait du marqueur) plutôt que de créer un doublon. Une échéance déjà
  // définitive n'est en revanche jamais réécrite automatiquement (un montant déjà confirmé/vérifié ne
  // doit pas être silencieusement remplacé).
  //
  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE : le dédoublonnage compare aux échéances LUES.
  // Sur une liste tronquée, une échéance déjà créée le serait une seconde fois, et la cotisation
  // compterait double dans la 2035 (case BK). La création se suspend donc, comme l'import d'un relevé.
  // Et le verrou est un `useRef` : `creantEcheances`, un état, laissait passer deux clics du même
  // rendu, qui créaient chacun tout l'échéancier.
  //
  // UNE LISTE PAS ENCORE REVENUE NE COMMANDE PAS D'ÉCRITURE NON PLUS : pendant la lecture (`loading`, à la première comme
  // à chaque relecture), `cotisations` est vide ou d'avant la dernière écriture — toutes les échéances proposées
  // paraîtraient nouvelles. La création attend la fin de la lecture, et le dit.
  //
  // L'APPEL DÉFINITIF D'UNE AUTRE DATE REMPLACE LA PRÉVISIONNELLE DU MÊME MOIS (étape 2035S2, 2035S-Q4 (A) ;
  // lib/previsionnelles.ts) : sans paiement qui la date, elle comptait à côté de lui dans la 2035. La ligne le dit avant le
  // clic ; le clic porte sur elle la date, le montant et le marqueur définitif. Sur des paiements lus en partie, une
  // prévisionnelle prélevée paraîtrait impayée : la création se suspend quand l'une pourrait se remplacer.
  async function creerEcheancesProposees() {
    if (proposeesOuvertes.length === 0 || cotisationsIncompletes !== null || remplacementsInconnus || loading || organismeAttendu || creationEnCours.current) return
    creationEnCours.current = true
    setCreantEcheances(true)
    setError(null)
    // L'insertion, puis les mises à jour une à une : un échec au milieu laisse en base ce qui est déjà écrit. Sans relecture,
    // la liste d'avant ne le porte pas, et un second clic RÉINSÉRERAIT les échéances créées — sans unicité (dossier,
    // échéance) en base, la cotisation compterait deux fois dans la 2035.
    let ecrit = false
    try {
      // Seules les échéances d'un exercice ouvert : une seule date figée ferait refuser toute l'insertion, qui est d'un
      // seul tenant — et une prévisionnelle figée ne se corrige plus.
      const aInserer = proposeesOuvertes
        .filter((e, i) => sortDeLAvis(e).sort === 'nouvelle' && !planDesRemplacements.remplacements.has(i))
        .map((e) => ({
          dossier_id: dossierId, echeance: e.date, montant_appele: e.montant, previsionnel: e.previsionnel,
          ...(organismeRetenu ? { organisme: organismeRetenu } : {}),
        }))
      // Les prévisionnelles que l'appel définitif d'une autre date du même mois remplace, dites sur leur ligne.
      const aRemplacer = [...planDesRemplacements.remplacements].map(([i, prevue]) => ({ e: proposeesOuvertes[i], prevue }))

      // Une prévisionnelle que le document confirme prend son montant — sauf figée : payée dans un exercice validé, elle se
      // juge à la date de son paiement, et la base refuserait. Comptée alors avec les figées, pas « déjà à jour » : son
      // montant reste celui de la prévision.
      const aConfirmer = proposeesOuvertes
        .map((e) => { const s = sortDeLAvis(e); return { e, existante: s.sort === 'confirme' ? s.prevue : undefined } })
        .filter((x): x is { e: { date: string; montant: number; previsionnel: boolean }; existante: CotisationDeclaree } => !!x.existante)
      // Payée depuis le compte personnel, ses montants ne changent plus tant que le paiement tient (la base le refuse) :
      // écartée, et dite à part.
      const payeesPersonnellement = aConfirmer.filter((x) => !figeeDe(x.existante) && x.existante.paiement_personnel_le)
      const aMettreAJour = aConfirmer.filter((x) => !figeeDe(x.existante) && !x.existante.paiement_personnel_le)

      if (aInserer.length > 0) {
        // LES ÉCHÉANCES RELUES JUSTE AVANT DE CRÉER (24/12/2026, lib/relectureAvantDEcrire.ts) : le sort de chaque échéance de
        // l'avis se juge sur la liste que l'onglet a lue ; un autre onglet, ou un autre membre du cabinet, qui a créé le même
        // échéancier depuis, laissait toutes ses échéances « nouvelles » ici, et chaque cotisation entrait deux fois en BT et BK.
        // Changée depuis, rien n'est créé, la liste se relit et le dit ; relue en partie ou coupée, rien non plus.
        const relue = await lireTout<EcheanceRelue>((debut, fin) =>
          supabase.from('cotisations_declarees').select('id, echeance, organisme, montant_appele, previsionnel', { count: 'exact' })
            .eq('dossier_id', dossierId).order('echeance', { ascending: false }).order('id').range(debut, fin),
        )
        if (!relue.complete) { setError(phraseDeLaRelectureIncomplete('creer-echeances', relue.motif ?? '')); return }
        if (!memesEcheances(cotisations, relue.lignes)) {
          setError(ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE)
          await load()
          return
        }
        const { error: insertError } = await supabase.from('cotisations_declarees').insert(aInserer)
        if (insertError) throw insertError
        ecrit = true
      }
      // LA MISE À JOUR RETIENT LA PRÉVISIONNELLE TELLE QUE LUE (relecture adverse du 28/11/2026) : sa date, son montant, son
      // marqueur, et — pour un remplacement, que le plan ne propose que sur une prévisionnelle sans versé ni paiement
      // personnel — leur absence. Sans elle, une prévisionnelle corrigée ou rendue définitive dans une autre session depuis la
      // lecture était écrasée par le montant de l'avis ; et une mise à jour que la base n'applique pas ne lève rien. La ligne
      // rendue dit qu'elle l'a été ; aucune, qu'elle n'est pas écrite — comptée, et dite.
      let nonEcrites = 0
      const mettreAJourSiInchangee = async (
        existante: CotisationDeclaree, valeur: Partial<CotisationDeclaree>, sansVerseNiPaiement: boolean,
      ) => {
        let requete = supabase.from('cotisations_declarees').update(valeur)
          .eq('id', existante.id).eq('echeance', existante.echeance).eq('montant_appele', existante.montant_appele)
          .eq('previsionnel', true)
        if (sansVerseNiPaiement) requete = requete.is('montant_verse', null).is('paiement_personnel_le', null)
        const { data, error: updateError } = await requete.select('id').maybeSingle()
        if (updateError) throw updateError
        if (data) ecrit = true
        else nonEcrites += 1
      }
      for (const { e, existante } of aMettreAJour) {
        await mettreAJourSiInchangee(existante, { montant_appele: e.montant, previsionnel: false }, false)
      }
      for (const { e, prevue } of aRemplacer) {
        await mettreAJourSiInchangee(prevue, { echeance: e.date, montant_appele: e.montant, previsionnel: false }, true)
      }

      const figees = aConfirmer.length - aMettreAJour.length - payeesPersonnellement.length
      const ignorees = proposeesOuvertes.length - aInserer.length - aConfirmer.length - aRemplacer.length
      // Les ignorées, sous leur vrai sort (relecture adverse du 02/12/2026) : celles dont ce jour porte déjà le montant, et celles
      // dont ce jour porte un AUTRE montant, que rien n'a reporté — jamais « déjà à jour ».
      const differentes = proposeesOuvertes.filter((e, i) => !planDesRemplacements.remplacements.has(i)
        && sortDeLAvis(e).sort === 'montant-different').length
      const sansOrganisme = proposeesOuvertes.filter((e) => sortDeLAvis(e).sort === 'sans-organisme').length
      const partagees = proposeesOuvertes.filter((e) => sortDeLAvis(e).sort === 'confirmation-partagee').length
      const dejaEnregistrees = ignorees - differentes - sansOrganisme - partagees
      setEcheancesProposees([])
      setOrganismeDeLAvis('')
      // La phrase du dépôt renvoyait à ces propositions (« à vérifier ci-dessous ») : elle part avec elles.
      setIssueDuDepot(null)
      // Relue AVANT de relâcher le verrou : un second clic sur une liste d'avant réinsérerait ce qui vient d'être créé.
      await load()
      if (ignorees > 0 || figees > 0 || payeesPersonnellement.length > 0 || nonEcrites > 0) {
        window.alert(
          accorderLeGroupe(aInserer.length + aMettreAJour.length + aRemplacer.length - nonEcrites, 'échéance[s] prise[s] en compte')
          + (nonEcrites > 0
            ? `, ${accorderLeGroupe(nonEcrites, 'prévisionnelle[s] non mise[s] à jour : changée[s] depuis la lecture, ou refusée[s] par la base — vérifiez-[la|les] dans la liste, et corrigez-[la|les] avec « Modifier »')}`
            : '')
          + (dejaEnregistrees > 0 ? `, ${accorderLeGroupe(dejaEnregistrees, 'déjà enregistrée[s] à cette date, pour ce montant (ignorée[s])')}` : '')
          + (differentes > 0
            ? `, ${accorderLeGroupe(differentes, 'à une date où une échéance d’un autre montant existe déjà : ni créée[s], ni reportée[s] — corrigez-[la|les] avec « Modifier », ou ajoutez-[la|les] à la main si [elle vient|elles viennent] d’un autre organisme')}`
            : '')
          + (partagees > 0
            ? `, ${accorderLeGroupe(partagees, 'tomb[e|ent] sur une prévisionnelle qu’une autre ligne de l’avis confirmerait aussi : ni créée[s], ni reportée[s] — corrigez la prévisionnelle avec « Modifier », et ajoutez à la main ce qu’elle ne porte pas')}`
            : '')
          + (sansOrganisme > 0
            ? `, ${accorderLeGroupe(sansOrganisme, 'à une date où une échéance sans organisme existe déjà : ni créée[s], ni reportée[s] — dites [son|leur] organisme avec « Modifier », puis déposez l’avis de nouveau')}`
            : '')
          + (figees > 0 ? `, ${accorderLeGroupe(figees, 'd’un exercice validé (ignorée[s]) : une échéance ne s’y ajoute plus')}` : '')
          + (payeesPersonnellement.length > 0
            ? `, ${accorderLeGroupe(payeesPersonnellement.length, 'payée[s] depuis le compte personnel (ignorée[s]) : [son montant ne change|ses montants ne changent] plus tant que [ce paiement tient|ces paiements tiennent]')}`
            : '')
          + '.',
        )
      }
    } catch (err) {
      // Partie sans réponse (connexion coupée), une insertion a pu s'écrire sans que `ecrit` le sache : relue de même — sinon un
      // second clic, jugé sur la liste d'avant, réinsérait l'échéancier, compté deux fois en BK (relecture adverse du 12/12/2026).
      const coupe = gesteDuCabinetCoupe(err, 'les échéances sont peut-être créées')
      setError(coupe ?? messageErreur(err))
      // Un échec PARTIEL : la liste se relit avant tout second geste, sous le verrou — relâché après elle.
      if (ecrit || coupe) await load()
    } finally {
      creationEnCours.current = false
      setCreantEcheances(false)
    }
  }

  // Un verrou à lui : deux clics du même rendu n'ouvrent pas deux onglets.
  const ouvertureDuDocumentEnCours = useRef(false)
  async function voirDocument(storagePath: string) {
    if (ouvertureDuDocumentEnCours.current) return
    ouvertureDuDocumentEnCours.current = true
    try {
      const resultat = await ouvrirApercu('pieces', storagePath, 300, dossierId)
      if (!resultat.ok) window.alert(resultat.message)
    } finally {
      ouvertureDuDocumentEnCours.current = false
    }
  }

  // Une cotisation sans ventilation saisie n'a pas « zéro » de CSG déductible : on ne sait pas.
  // D'où `null` plutôt que 0 — c'est ce que la colonne affiche en « — ».
  //
  // DANS LE SENS DE L'ÉCHÉANCE, comme la 2035 la compte en BV (`csgDansLeSensDe`, lib/cotisationRapprochee.ts) : le
  // décompte imprime la CSG-CRDS d'un remboursement en positif, et la prendre telle quelle AUGMENTAIT le total de la CSG
  // déductible quand BV le diminue (31/10/2026).
  function csgDeductible(c: CotisationDeclaree): number | null {
    const csg = csgDansLeSensDe(montantDeLEcheance(c), c)
    return csg == null ? null : partDeductible(csg)
  }

  const documentsNonRattaches = documentsCotisation.filter((d) => !d.attached_to_cotisation_id)

  // Le mouvement qui paie chaque échéance — un au plus (contrainte `lignes_bancaires_cotisation_unique`).
  const paiementDe = new Map(paiements.flatMap((l) => (l.cotisation_id ? [[l.cotisation_id, l] as const] : [])))
  // L'exercice validé qui fige une échéance, dit avec les mots de la base : sa date est celle du mouvement qui la paie,
  // sinon celle de son paiement depuis le compte personnel, sinon son échéance (`garder_cotisation_valide`). Sur un relevé
  // lu en partie, un paiement non lu fait juger l'échéance à sa date à elle : la base reste juge, et son refus se dit.
  // La règle, écrite une fois pour cet onglet et la fiche d'un mouvement (`exercicesDesEcheances`).
  const exercicesDesGestes = exercicesDesEcheances((c) => paiementDe.get(c.id) ?? null, anneesValidees)
  const figeeDe = exercicesDesGestes.figee
  // Ceux qu'on peut écrire : pas d'un exercice validé, où la base refuse d'écrire. La colonne « Paiement » dit pourtant
  // ce qu'il en est de CHAQUE échéance, figée comprise (`idsSansEcritureJuste`) : une échéance figée sans écriture
  // manque au FEC de son exercice, et le dire vaut mieux que de le taire — sans la compter dans un geste refusé.
  const aEcrire = cotisationsAEcrire(ecritures, paiements, cotisations, modeComptable, frontiere, modele.plan, banques)
  const idsSansEcritureJuste = new Set(cotisationsAEcrire(ecritures, paiements, cotisations, modeComptable, null, modele.plan, banques).map((r) => r.cotisation.id))
  const lignesEcrites = new Set(ecritures.map((e) => e.ligne_bancaire_id))
  // Un rapprochement qui ne PEUT pas s'écrire — un encaissement rapproché d'un appel : sa raison, montrée
  // sur la ligne. Le geste est d'annuler ce rapprochement dans l'onglet Banque. Lu sans la frontière : c'est un fait,
  // qui décide aussi du versé, et il se montre même figé — sans le conseil d'un geste que la base refuserait.
  const refuses = new Map(rapprochementsCotisationRefuses(paiements, cotisations, modeComptable, null).map((r) => [r.cotisation.id, r.raison]))
  // Une échéance saisie dans un exercice figé ne s'ajoute plus ; une proposée par un document non plus.
  // La description telle qu'elle part, jugée avant le clic sous les règles des contraintes de la base.
  // La part (TNS-Q2-B) se borne sous le montant appelé tel qu'il partirait (lu par la règle commune, comme l'insertion) ;
  // illisible, la borne attend : l'insertion ne part pas.
  const appeleQuiPartirait = nombreAffichable(montantAppele, MONTANT_SIGNE) ?? Number.NaN
  const descriptionLue = REGULARISATION_DES_COTISATIONS_EXPORTEE
    ? lireLaDescription(description, echeance, Number.isFinite(appeleQuiPartirait) ? appeleQuiPartirait : null)
    : null
  const refusDescription = descriptionLue && 'refus' in descriptionLue ? descriptionLue.refus : null
  // La part « autres impôts » telle qu'elle partirait (EXP58-Q6), jugée avant le clic ; le drapeau baissé, rien.
  const partLue = AUTRES_IMPOTS_DES_COTISATIONS_PREVUS ? lireLaPartAutresImpots(montantAutresImpots) : null
  const refusPart = partLue && !partLue.ok ? partLue.message : null
  // Les montants tels qu'ils partiraient (lus par la règle commune, comme l'insertion), sous la règle de « Modifier » : une
  // CSG-CRDS, ou une part « autres impôts » avec elle, plus forte que l'échéance se refuse avant le clic (relecture adverse du
  // 28/11/2026). Un appelé illisible : rien à juger, le champ le dit sous lui.
  const montantLu = (texte: string) => nombreAffichable(texte, MONTANT_SIGNE)
  const refusMontantsAjout = Number.isFinite(appeleQuiPartirait)
    ? refusDesMontantsDeLEcheance({
      montant_appele: appeleQuiPartirait, montant_verse: montantLu(montantVerse), montant_csg_crds: montantLu(montantCsgCrds),
      montant_autres_impots: partLue?.ok ? partLue.valeur : null,
    }, modeComptable)
    : null
  const refusAjout = echeance && dateFigee(echeance, anneesValidees)
    ? `${dateFigee(echeance, anneesValidees)} : une échéance ne s’y ajoute plus.`
    : null
  // Les seules lignes cochées partent : créées, confirmant ou remplaçant une prévisionnelle — le plan des remplacements et le sort
  // de chaque ligne se jugent sur elles, avant le clic comme au clic.
  // Une ligne d'un exercice figé n'en est jamais, même cochée.
  const proposeesOuvertes = lignesRetenues(echeancesProposees, cochees, figeeParLaValidation)
  const totauxProbables = peutEtreLeTotal(echeancesProposees)
  const nombreDeFigees = lignesFigees(echeancesProposees, figeeParLaValidation)
  // COTISR-Q3 (A) : l'organisme de l'avis se dit avant de créer (sous la migration des organismes ; avant elle, la date seule).
  const organismeRetenu: OrganismeCotisation | null = REGULARISATION_DES_COTISATIONS_EXPORTEE && organismeDeLAvis !== '' ? organismeDeLAvis : null
  const organismeAttendu = REGULARISATION_DES_COTISATIONS_EXPORTEE && organismeDeLAvis === ''
  // Le sort d'une ligne retenue se juge avec les autres lignes retenues : deux lignes du même jour ne confirment pas la même
  // prévisionnelle (`sortsDesProposees`). Une ligne non retenue ne dit pas de sort ; jugée seule, à défaut.
  const sortsOuverts = sortsDesProposees(proposeesOuvertes, cotisations, organismeRetenu)
  const sortDeLAvis = (e: (typeof echeancesProposees)[number]) => {
    const i = proposeesOuvertes.indexOf(e)
    return i >= 0 ? sortsOuverts[i] : sortDeLaProposee(e, cotisations, organismeRetenu)
  }
  // Tant que l'organisme n'est pas dit, aucune ligne ne dit son sort : il se jugerait à la date seule.
  const sortDit = (e: (typeof echeancesProposees)[number]) => (organismeAttendu ? null : texteDuSort(e, sortDeLAvis(e)))
  // La prévisionnelle que l'avis CONFIRMERAIT (le sort, lu comme la création le lit : relecture adverse du 12/12/2026 — une
  // prévisionnelle parmi d'autres le même jour ne se confirme pas, et ne se dit pas écartée).
  const prevuePayeePersonnellement = (e: (typeof echeancesProposees)[number]) => {
    const s = sortDeLAvis(e)
    return s.sort === 'confirme' && !!s.prevue.paiement_personnel_le
  }
  // Les prévisionnelles que les appels définitifs proposés remplacent (étape 2035S2), par indice dans `proposeesOuvertes`.
  const planDesRemplacements = remplacementsDesPrevisionnelles(proposeesOuvertes, cotisations, {
    payeeParUnMouvement: (c) => paiementDe.has(c.id), paiementsLus: paiementsIncomplets === null, figee: (c) => figeeDe(c) !== null,
  }, organismeRetenu)
  const remplacementsInconnus = planDesRemplacements.inconnues.size > 0
  const indiceOuvert = (e: (typeof echeancesProposees)[number]) => proposeesOuvertes.indexOf(e)
  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE (voir CLAUDE.md) : une échéance dont le paiement ou
  // l'écriture n'a pas été lu paraîtrait à écrire, ou écrite ; et un échéancier lu à moitié en cacherait.
  const ecritureSuspendue = cotisationsIncompletes ?? paiementsIncomplets ?? ecrituresIncompletes
  // « Écrire les N » compose au 512 du compte de chaque mouvement (MCB5) : des comptes illisibles le suspendent aussi.
  const echeancesSuspendues = ecritureSuspendue ?? (banques.cas === 'retenu' ? banques.raison : null)

  // LES PAIEMENTS DEPUIS LE COMPTE PERSONNEL. Ce que l'écran sait du dossier pour juger une déclaration, lu en entier.
  const contextePaiementPersonnel = (c: CotisationDeclaree) => ({
    modele, mouvement: paiementDe.get(c.id) ?? null, anneesValidees, ouverture: ouverture ?? null, aujourdHui: aujourdHuiAParis(),
  })
  // Le geste n'est offert que sur ce que tout l'onglet a lu : une échéance que rien ne paie, ni mouvement ni compte
  // personnel, qui n'est pas figée — sur une lecture partielle, un paiement non lu la ferait paraître impayée.
  const declarationOfferte = (c: CotisationDeclaree) =>
    !ecritureSuspendue && ouverture !== undefined && !paiementDe.has(c.id) && !c.paiement_personnel_le && !figeeDe(c)
  // L'état de leur écriture : à reprendre (absente, différente, ou qui ne peut pas s'écrire), hors exercice figé ; et,
  // pour dire ce qu'il en est d'une échéance figée, le même contrôle sans la frontière.
  const aReprendre = new Map(paiementsPersonnelsAReprendre(ecritures, cotisations, modele, frontiere).map((p) => [p.cotisation.id, montantsAuFormatDeLApplication(p.raison)]))
  const aReprendreSansFrontiere = new Set(paiementsPersonnelsAReprendre(ecritures, cotisations, modele, null).map((p) => p.cotisation.id))
  const cotisationsEcrites = new Set(ecritures.flatMap((e) => (e.cotisation_id ? [e.cotisation_id] : [])))
  const echeanceDeLaFenetre = paiementPersonnelDe === null ? null : cotisations.find((c) => c.id === paiementPersonnelDe) ?? null

  // « MODIFIER » ET « RÉUNIR » : sur ce que l'onglet a lu en entier — les échéances, leurs avis, leurs paiements, le
  // brouillon. Lu en partie, un paiement non lu ferait paraître une échéance libre, ou un avis non lu la confirmation fausse.
  const gestesSuspendus = lectureIncomplete ?? ecritureSuspendue
  const contexteDesGestes: ContexteDesGestes = {
    mode: modeComptable, plan: modele.plan, banques, ...exercicesDesGestes, ecritures,
  }
  const echeanceAModifier = modificationDe === null ? null : cotisations.find((c) => c.id === modificationDe) ?? null
  const echeanceGardee = reunionAvec === null ? null : cotisations.find((c) => c.id === reunionAvec) ?? null
  function avisDe(c: CotisationDeclaree): string | null {
    return avisRattaches.find((d) => d.attached_to_cotisation_id === c.id)?.nom_fichier ?? null
  }
  // La réunion inachevée tient tant que l'échéance à retirer est encore là ; retirée (par le bouton qui la finit ou par
  // « Retirer »), l'avis se tait.
  const inachevee = reunionInachevee && cotisations.some((c) => c.id === reunionInachevee.retiree.id) ? reunionInachevee : null
  // L'échéance qu'une réunion inachevée doit retirer n'entre dans AUCUNE autre réunion (relecture adverse du 28/11/2026) : la
  // gardée porte déjà sa somme, et la lui réunir de nouveau la compterait une fois de plus. Son seul geste est « Retirer ».
  const candidatesDe = (c: CotisationDeclaree) => (c.id === inachevee?.retiree.id
    ? []
    : candidatesALaReunion(c, cotisations.filter((x) => x.id !== inachevee?.retiree.id), contexteDesGestes))
  const retireeInachevee = inachevee ? cotisations.find((c) => c.id === inachevee.retiree.id) ?? null : null
  const attenteDesGestes = loading
    ? 'Les échéances du dossier sont en cours de lecture : le geste attend leur retour.'
    : gestesSuspendus
      ? `Suspendu : la lecture est partielle (${gestesSuspendus}). Rechargez la page.`
      : null

  // Le versé d'une échéance : le montant saisi, sinon celui du mouvement rapproché qui la paie, quand ce
  // rapprochement s'écrit. Une échéance prélevée sans versement saisi n'est plus « à verser » — le relevé
  // fait foi, comme dans la 2035 et l'échéancier des dettes de Financement.
  // Payée depuis le compte personnel, l'échéance est versée : son montant (`montantDeLEcheance`) — sauf si ses montants ne
  // peuvent pas s'écrire, ce que la colonne « Paiement » dit.
  function verseDe(c: CotisationDeclaree): number | null {
    if (c.montant_verse != null) return c.montant_verse
    if (c.paiement_personnel_le) return refusMontantsDuPaiementPersonnel(c, modeComptable) ? null : montantDeLEcheance(c)
    const paiement = paiementDe.get(c.id)
    return paiement && !refuses.has(c.id) ? -paiement.montant : null
  }

  const anneesDisponibles = [...new Set(cotisations.map((c) => anneeDe(c.echeance)))].sort((a, b) => b - a)
  // L'année choisie que plus aucune échéance ne porte (sa dernière retirée, réunie ou déplacée) revient à « Toutes » : le sélecteur
  // ne l'offre plus — retiré même, sous deux années —, et l'onglet cachait les autres sous « Aucune échéance enregistrée »
  // (relecture adverse du 12/12/2026).
  const anneeRetenue: ValeurAnnee = typeof anneeFilter === 'number' && !anneesDisponibles.includes(anneeFilter) ? 'toutes' : anneeFilter
  const cotisationsFiltrees = anneeRetenue === 'toutes' ? cotisations : cotisations.filter((c) => anneeDe(c.echeance) === anneeRetenue)
  // L'exercice de l'ACRE et du taux dentiste dans la carte des paramètres : celui choisi, sinon, sous « Toutes », l'exercice que le
  // cabinet clôt encore (JANV-Q3, décision du 19/12/2026 : le 12 janvier, l'année d'avant tant qu'elle n'est ni close ni validée).
  const anneeDesParametres = typeof anneeRetenue === 'number' ? anneeRetenue : exerciceReclame

  // La recherche ne filtre QUE les lignes affichées : les quatre totaux ci-dessous restent calculés
  // sur `cotisationsFiltrees`. Les brancher sur la recherche ferait varier le « reste à verser » et la
  // CSG déductible au fil de la frappe, alors que ce sont des montants d'exercice, pas des sous-totaux
  // de sélection.
  const cotisationsAffichees = cotisationsFiltrees.filter((c) =>
    correspondALaRecherche(
      [c.echeance, formatDate(c.echeance), c.montant_appele, c.montant_verse, c.montant_csg_crds,
        c.previsionnel ? 'prévisionnel' : null,
        paiementDe.has(c.id) ? formatDate(paiementDe.get(c.id)!.date) : null,
        c.paiement_personnel_le ? formatDate(c.paiement_personnel_le) : null,
        documentsCotisation.find((d) => d.attached_to_cotisation_id === c.id)?.nom_fichier],
      recherche,
    ),
  )
  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026) : il n'ordonne que les lignes dessinées ; les totaux ci-dessous restent
  // sur `cotisationsFiltrees`.
  const colonnesTri: ColonneTriable<CotisationDeclaree>[] = [
    { cle: 'echeance', libelle: 'Échéance', type: 'date', valeur: (c) => c.echeance },
    { cle: 'appele', libelle: 'Appelé', type: 'montant', valeur: (c) => c.montant_appele },
    { cle: 'verse', libelle: 'Versé', type: 'montant', valeur: (c) => verseDe(c) },
    { cle: 'csgCrds', libelle: 'dont CSG-CRDS', type: 'montant', valeur: (c) => c.montant_csg_crds },
    { cle: 'csgDeductible', libelle: 'CSG déductible', type: 'montant', valeur: (c) => csgDeductible(c) },
    // La part « autres impôts » (EXP58-Q6), le drapeau levé seulement.
    ...(AUTRES_IMPOTS_DES_COTISATIONS_PREVUS
      ? [{ cle: 'autresImpots', libelle: 'dont autres impôts', type: 'montant' as const, valeur: (c: CotisationDeclaree) => c.montant_autres_impots ?? null }]
      : []),
    { cle: 'paiement', libelle: 'Paiement', type: 'date', valeur: (c) => c.paiement_personnel_le ?? paiementDe.get(c.id)?.date ?? null },
    { cle: 'pieceJointe', libelle: 'Pièce jointe', type: 'texte', valeur: (c) => documentsCotisation.find((d) => d.attached_to_cotisation_id === c.id)?.nom_fichier },
  ]
  const cotisationsTriees = trierLignes(cotisationsAffichees, colonnesTri, tri)

  const totalAppele = cotisationsFiltrees.reduce((sum, c) => sum + c.montant_appele, 0)
  const totalVerse = cotisationsFiltrees.reduce((sum, c) => sum + (verseDe(c) ?? 0), 0)
  // LA PART DÉDUCTIBLE DU TOTAL, arrondie une fois, comme BV (`partCsgNonDeductible`, lib/declaration2035.ts) : la somme des
  // parts arrondies ligne à ligne s'en écartait de quelques centimes (relecture adverse du 12/12/2026). Le total de CSG-CRDS
  // s'additionne en centimes entiers, dans le sens de chaque échéance ; une CSG-CRDS non saisie n'y entre pas.
  const totalCsgDeductible = partDeductible(cotisationsFiltrees.reduce(
    (centimes, c) => centimes + Math.round((csgDansLeSensDe(montantDeLEcheance(c), c) ?? 0) * 100), 0) / 100)

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les cotisations, leurs justificatifs et leurs paiements"
        accord="lus"
        motif={lectureIncomplete}
        consequence={
          'Les totaux appelé et versé ci-dessous portent donc sur une partie de l’exercice, un appel ' +
          'peut paraître sans justificatif ou sans paiement alors qu’il en a un, et l’écriture des ' +
          'échéances payées est suspendue.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les écritures des échéances payées"
        accord="lues"
        motif={ecrituresIncompletes}
        consequence="Une échéance payée peut paraître sans écriture alors qu’elle en a une : leur écriture est suspendue."
      />
      <BandeauLecturePartielle
        quoi="L’ouverture du dossier"
        accord="lue"
        motif={ouvertureIncomplete}
        consequence="Une échéance payée depuis le compte personnel ne se déclare pas : un paiement d’avant l’ouverture, dans les comptes repris, ne serait pas dit avant le clic."
      />
      <BrouillonBanner />

      {/* Le début d'activité et l'ACRE (COT-DEBUT-Q1 (A)) : la carte du volet social de Clôture, montée ici même sans 2035, pour
          l'exercice choisi, sinon l'année en cours. */}
      {estOuvert('tenue', modulesOuverts) && (
        <ParametresDesCotisationsDeLOnglet dossierId={dossierId} annee={anneeDesParametres}
          exerciceValide={anneesValidees.includes(anneeDesParametres)} />
      )}

      <div className="card" style={{ marginBottom: 20 }} ref={carteDuDepot}>
        <h3 style={{ marginTop: 0 }}>Ajouter une échéance</h3>
        {/* La 2035 range une échéance de cet onglet en BT ; un contrat facultatif saisi ici y passerait à tort au lieu de BZ ou BU,
            que seul le poste de la catégorie d'un mouvement classé depuis Banque atteint (lib/cases2035.ts). */}
        <p className="muted">
          Les échéances de cet onglet sont celles des régimes obligatoires (Urssaf, caisse de retraite) : elles comptent en BT,
          « dont charges sociales personnelles obligatoires » de la ligne 25 de la 2035. Un contrat facultatif (Madelin, plan
          d’épargne retraite) ne se saisit pas ici : il se classe depuis Banque, dans une catégorie dont le poste de la 2035 est
          « Cotisations facultatives Madelin » (case BZ) ou « Plan d’épargne retraite » (case BU).
        </p>
        {/* NOT-103 et NOT-104 (comparaison n° 8) : les conditions de déduction, lib/conditionsDesContratsFacultatifs.ts. */}
        <p className="muted">{PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS}</p>
        {/* SOC-097 (comparaison n° 6) : les cotisations du conjoint collaborateur, lib/cotisationsDuConjointCollaborateur.ts. */}
        <p className="muted">{PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR}</p>
        <form onSubmit={handleSubmit}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="echeance">Échéance</label>
              <input id="echeance" type="date" required value={echeance} onChange={(e) => setEcheance(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="appele">Montant appelé</label>
              <ChampNombre id="appele" regles={MONTANT_SIGNE} required value={montantAppele} onChange={(e) => setMontantAppele(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="verse">Montant versé</label>
              <ChampNombre id="verse" regles={MONTANT_SIGNE} value={montantVerse} onChange={(e) => setMontantVerse(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="csg">dont CSG-CRDS</label>
              <ChampNombre id="csg" regles={MONTANT_SIGNE} value={montantCsgCrds} onChange={(e) => setMontantCsgCrds(e.target.value)} />
            </div>
          </div>
          <p className="muted" style={{ marginTop: -8 }}>
            « dont CSG-CRDS » : uniquement la part CSG-CRDS visible sur le décompte Urssaf, pas le montant
            appelé total — c'est la seule part sur laquelle la déductibilité peut être calculée. Zéro pour un organisme
            qui n'en prélève pas (une caisse de retraite) : laissée vide, elle reste « non saisie », et la Clôture le dit.
          </p>
          {AUTRES_IMPOTS_DES_COTISATIONS_PREVUS && (
            <>
              <div className="field">
                <label htmlFor="autres-impots">dont autres impôts (CFP, CURPS)</label>
                <ChampNombre id="autres-impots" regles={MONTANT_POSITIF} value={montantAutresImpots}
                  onChange={(e) => setMontantAutresImpots(e.target.value)} />
              </div>
              <p className="muted" style={{ marginTop: -8 }}>{AIDE_DE_LA_PART}</p>
            </>
          )}
          <div className="field">
            <label>
              <input type="checkbox" checked={previsionnel} onChange={(e) => setPrevisionnel(e.target.checked)} style={{ marginRight: 6 }} />
              Prévisionnel (estimation, pas encore un appel définitif)
            </label>
          </div>
          {REGULARISATION_DES_COTISATIONS_EXPORTEE && (
            <ChampsDeLaDescription valeur={description} onChange={setDescription} disabled={saving} prefixe="ajout" />
          )}
          {refusDescription && <p className="error-text">{refusDescription}</p>}
          {refusPart && <p className="error-text">{refusPart}</p>}
          {refusMontantsAjout && <p className="error-text">{refusMontantsAjout}</p>}
          {refusAjout && <p className="error-text">{refusAjout}</p>}
          {error && <p className="error-text" data-focus-apres-geste>{error}</p>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" type="submit" disabled={saving || ajoutIncertain || refusAjout !== null || refusDescription !== null || refusPart !== null || refusMontantsAjout !== null}>
              {saving ? 'Enregistrement…' : 'Ajouter'}
            </button>
          </div>
          {/* LE DÉPÔT D'UN AVIS AU CLAVIER (25/12/2026) : le champ natif sous son libellé, comme le dépôt des bordereaux et l'import
              d'un relevé — un champ masqué (`display: none`) sous un libellé en forme de bouton ne se joignait pas par Tab. Le
              navigateur le dit désactivé pendant l'envoi (`.field input:disabled`), et `aria-busy` l'annonce occupé. */}
          <div className="field" style={{ marginTop: 14, marginBottom: 0 }}>
            <label htmlFor="avis-de-cotisation">Ou déposez un appel de cotisation (PDF, JPG ou PNG)</label>
            <input id="avis-de-cotisation" type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={uploading}
              aria-busy={uploading || undefined} onChange={handleUpload} />
          </div>
          {consigneDesAvis !== null && <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>{typo(consigneDesAvis)}</p>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
            {uploading && <span className="muted" role="status">Envoi de l’avis…</span>}
            {analyseEnCours && <span className="badge badge-neutral">Analyse du document en cours…</span>}
            {avisDuFichierConverti && <span className="muted">{avisDuFichierConverti}</span>}
          </div>
          {issueDuDepot && !error && <p className="muted" role="status" data-focus-apres-geste style={{ marginBottom: 0 }}>{issueDuDepot}</p>}
        </form>
        <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
          {typo('Utile pour les papiers des années précédentes : déposez-le ici directement, l’application essaie d’y '
            + 'reconnaître l’échéancier — sinon la colonne « Pièce jointe » du tableau ci-dessous le propose, '
            + 'pour l’attacher à une échéance saisie à la main.')}
        </p>
        {diagCotisation && diagCotisation.length > 0 && (
          <details style={{ marginTop: 10 }}>
            <summary className="muted" style={{ cursor: 'pointer' }}>
              Texte brut lu sur le document (diagnostic, temporaire) — utile si une échéance manque, cliquez pour copier
            </summary>
            <pre style={{ fontSize: '0.75rem', background: 'var(--color-bg)', padding: 8, borderRadius: 8, overflowX: 'auto', userSelect: 'all' }}>
              {diagCotisation.join('\n')}
            </pre>
          </details>
        )}
      </div>

      {echeancesProposees.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Échéances trouvées sur ce document ({echeancesProposees.length})</h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Vérifiez avant de créer — rien n'est encore enregistré. Une échéance "Prévisionnel" vient
            d'une section estimée du document (pas encore un appel définitif) — l'appel définitif que vous
            déposerez plus tard la remplace, à la même date ou dans le même mois, tant qu'aucun paiement
            ne la date : sa ligne le dit avant le clic.
          </p>
          {REGULARISATION_DES_COTISATIONS_EXPORTEE && (
            <div className="field" style={{ maxWidth: 420 }}>
              <label htmlFor="organisme-de-l-avis">Organisme de cet avis</label>
              <select
                id="organisme-de-l-avis"
                value={organismeDeLAvis}
                onChange={(ev) => setOrganismeDeLAvis(ev.target.value as OrganismeCotisation | '')}
              >
                <option value="">— à choisir —</option>
                {ORGANISMES.map((o) => <option key={o} value={o}>{LIBELLES_ORGANISME[o]}</option>)}
              </select>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {organismeAttendu
                  ? 'À dire avant de créer : un avis ne confirme ni ne remplace que les échéances de son organisme. Le sort de chaque ligne ci-dessous se juge une fois l’organisme choisi.'
                  : 'Seules les échéances de cet organisme sont confirmées ou remplacées ; celles d’un autre organisme aux mêmes dates ne changent pas.'}
              </p>
            </div>
          )}
          <div className="table-scroll">
            <table>
              <thead><tr><th>Créer</th><th>Échéance</th><th>Montant appelé</th><th>Statut</th></tr></thead>
              <tbody>
                {echeancesProposees.map((e, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        type="checkbox"
                        checked={cochees[i] === true && raisonDeLaLigneFigee(e.date, figeeParLaValidation) === null}
                        disabled={creantEcheances || raisonDeLaLigneFigee(e.date, figeeParLaValidation) !== null}
                        aria-label={`Créer l’échéance du ${formatDate(e.date)} (${formatMoney(e.montant)})`}
                        onChange={() => setCochees((avant) => basculer(avant, i))}
                      />
                    </td>
                    <td>{formatDate(e.date)}</td>
                    <td>
                      {formatMoney(e.montant)}
                      {totauxProbables.has(i) && <span className="badge badge-warning" style={{ marginLeft: 8 }}>{MENTION_DU_TOTAL}</span>}
                    </td>
                    <td>
                      {raisonDeLaLigneFigee(e.date, figeeParLaValidation) !== null
                        ? <span className="muted">{raisonDeLaLigneFigee(e.date, figeeParLaValidation)}</span>
                        : cochees[i] !== true
                        ? <span className="muted">{LIGNE_NON_RETENUE}</span>
                        : !e.previsionnel && prevuePayeePersonnellement(e)
                          // La prévisionnelle qu'il confirmerait est payée depuis le compte personnel : la base refuse d'en
                          // changer les montants tant que ce paiement tient. Dit avant le clic ; le clic l'écarte.
                          ? (
                            <span className="muted" title="Ses montants ne changent plus tant que ce paiement tient : elle ne sera pas mise à jour.">
                              Payée depuis le compte personnel
                            </span>
                          )
                          : e.previsionnel
                          ? (
                            <>
                              <span className="badge badge-warning">Prévisionnel</span>
                              {sortDit(e) && (
                                <span className="muted" style={{ marginLeft: 8 }}>{sortDit(e)}</span>
                              )}
                            </>
                          )
                          : (
                            <>
                              <span className="badge badge-ok">Définitif</span>
                              {sortDit(e) && (
                                <span className="muted" style={{ marginLeft: 8 }}>{sortDit(e)}</span>
                              )}
                              {!organismeAttendu && planDesRemplacements.remplacements.has(indiceOuvert(e)) && (
                                <span className="muted" style={{ marginLeft: 8 }}>
                                  {texteDuRemplacement(planDesRemplacements.remplacements.get(indiceOuvert(e))!)}
                                </span>
                              )}
                              {!organismeAttendu && planDesRemplacements.ambigues.has(indiceOuvert(e)) && (
                                <span className="muted" style={{ marginLeft: 8 }}>
                                  {texteDeLAmbiguite(planDesRemplacements.ambigues.get(indiceOuvert(e))!)}
                                </span>
                              )}
                            </>
                          )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totauxProbables.size > 0 && (
            <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>{avisDuTotalDecoche(totauxProbables.size)}</p>
          )}
          <p style={{ marginTop: 8, marginBottom: 0 }}>
            Total des lignes cochées : <strong>{formatMoney(totalDesRetenues(proposeesOuvertes))}</strong>
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={creantEcheances || cotisationsIncompletes !== null || remplacementsInconnus || loading || organismeAttendu || proposeesOuvertes.length === 0}
              onClick={creerEcheancesProposees}
            >
              {creantEcheances ? 'Création…' : libelleDeLaCreation(proposeesOuvertes.length)}
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => { setEcheancesProposees([]); setOrganismeDeLAvis(''); setIssueDuDepot(null) }}>Ignorer</button>
          </div>
          {nombreDeFigees > 0 && (
            <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
              {nombreDeFigees === 1
                ? '1 échéance est datée d’un exercice validé : elle ne s’y ajoute plus, et ne sera pas créée.'
                : `${nombreDeFigees} échéances sont datées d’un exercice validé : elles ne s’y ajoutent plus, et ne seront pas créées.`}
            </p>
          )}
          {loading && (
            <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
              Les échéances du dossier sont en cours de lecture : la création attend la fin de la lecture, pour ne pas
              créer deux fois une échéance déjà enregistrée.
            </p>
          )}
          {!cotisationsIncompletes && remplacementsInconnus && (
            <p className="error-text" style={{ marginTop: 8, marginBottom: 0 }}>
              Création suspendue : les paiements des échéances n'ont pas pu être lus en entier ({paiementsIncomplets}).
              Une prévisionnelle du même mois qu'un appel définitif paraîtrait impayée et serait remplacée, ou
              resterait comptée à côté de lui sur la 2035. Rechargez la page.
            </p>
          )}
          {cotisationsIncompletes && (
            <p className="error-text" style={{ marginTop: 8, marginBottom: 0 }}>
              Création suspendue : les échéances déjà enregistrées n'ont pas pu être lues en entier
              ({cotisationsIncompletes}). Une échéance déjà créée le serait une seconde fois, et la
              cotisation compterait double sur la 2035. Rechargez la page.
            </p>
          )}
        </div>
      )}

      {documentsNonRattaches.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Appels de cotisation non rattachés ({documentsNonRattaches.length})</h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Déposés mais pas encore attachés à une échéance — créez ou choisissez l'échéance correspondante
            dans le tableau ci-dessous, la colonne « Pièce jointe » les propose.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {documentsNonRattaches.map((d) => (
              <li key={d.id}>
                <a href="#" className="nom-fichier" onClick={(e) => { e.preventDefault(); voirDocument(d.storage_path) }}>{d.nom_fichier}</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {aEcrire.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <strong>
            {aEcrire.length === 1
              ? '1 échéance payée dont l’écriture manque ou n’est plus à jour'
              : `${aEcrire.length} échéances payées dont l’écriture manque ou n’est plus à jour`}
          </strong>
          <p className="muted" style={{ margin: '6px 0 10px' }}>
            Une échéance rapprochée de son prélèvement avant que ce rapprochement s’écrive n’a pas d’écriture :
            elle manque au FEC, et la trésorerie de l’application ne retrouve pas le relevé. Une CSG-CRDS saisie
            depuis change aussi l’écriture. Le bouton écrit chacune
            {modeComptable === 'tresorerie'
              ? ` au compte ${modele.plan.cotisations_exploitant}, sa CSG-CRDS au ${modele.plan.exploitant},`
              : ` au compte ${modele.plan.cotisations_exploitant},`} face à
            la banque.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={enCours || !!echeancesSuspendues}
            onClick={ecrireLesEcheances}
          >
            {enCours ? 'Écriture…' : aEcrire.length === 1 ? 'Écrire cette échéance' : `Écrire les ${aEcrire.length}`}
          </button>
          {echeancesSuspendues && (
            <p className="muted" style={{ margin: '8px 0 0' }}>
              Suspendu : la lecture est partielle ({echeancesSuspendues}), et ce compte peut être faux. Rechargez la page.
            </p>
          )}
        </div>
      )}

      {(erreurGeste || inachevee) && (
        <div className="card" style={{ marginBottom: 20 }}>
          {erreurGeste && <p className="error-text" style={{ marginTop: 0 }}>{erreurGeste}</p>}
          {inachevee && (
            <>
              <p className="error-text" style={{ marginTop: 0 }}>{reunionInacheveeDite(inachevee)}</p>
              {retireeInachevee && (
                <button type="button" className="btn btn-danger btn-sm" disabled={enCours} onClick={() => supprimer(retireeInachevee)}>
                  Retirer l’échéance du {formatDate(retireeInachevee.echeance)}
                </button>
              )}
            </>
          )}
        </div>
      )}

      <AnneeTabs annees={anneesDisponibles} valeur={anneeRetenue} onChange={setAnneeFilter} />

      {cotisationsFiltrees.length > 0 && (
        <div className="card" style={{ marginBottom: 20, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div>
            <span className="muted" style={{ display: 'block' }}>Total appelé</span>
            <strong>{formatMoney(totalAppele)}</strong>
          </div>
          <div>
            <span className="muted" style={{ display: 'block' }}>Total versé</span>
            <strong>{formatMoney(totalVerse)}</strong>
          </div>
          <div>
            <span className="muted" style={{ display: 'block' }}>Reste à verser</span>
            <strong>{formatMoney(totalAppele - totalVerse)}</strong>
          </div>
          <div>
            <span className="muted" style={{ display: 'block' }}>CSG déductible (proposée)</span>
            <strong>{formatMoney(totalCsgDeductible)}</strong>
          </div>
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher une échéance, un montant…"
          affiches={cotisationsAffichees.length}
          total={cotisationsFiltrees.length}
        />
      </div>

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : huit colonnes, dont le paiement, la pièce jointe et le bouton
          « Retirer », ne tiennent ni dans un téléphone ni, volet de droite ouvert, dans le panneau central — « Retirer » passait derrière
          un défilement latéral que rien n'annonce, et le choix de la pièce jointe, large comme son nom de fichier, élargissait la ligne.
          `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : cotisationsAffichees.length === 0 ? (
          <div className="empty-state">
            {/* Le vide ne s'affirme que d'une liste lue en entier : lue en partie, ou refusée, elle n'en dit rien (relecture adverse
                du 12/12/2026). */}
            {cotisationsIncompletes !== null
              ? `Les échéances n’ont pas pu être lues en entier : aucune ne se montre ici, ce qui ne dit pas qu’il n’y en a pas (${cotisationsIncompletes}). Rechargez la page.`
              : recherche.trim()
                ? `Aucune échéance ne correspond à « ${recherche.trim()} ».`
                : "Aucune échéance enregistrée pour l'instant."}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <SelecteurDeTri colonnes={colonnesTri} etat={tri} onChoisir={choisirTri} />
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <EnTeteTriable colonne="echeance" etat={tri} onTrier={trierPar}>Échéance</EnTeteTriable>
                  <EnTeteTriable colonne="appele" etat={tri} onTrier={trierPar}>Appelé</EnTeteTriable>
                  <EnTeteTriable colonne="verse" etat={tri} onTrier={trierPar}>Versé</EnTeteTriable>
                  <EnTeteTriable colonne="csgCrds" etat={tri} onTrier={trierPar}>dont CSG-CRDS</EnTeteTriable>
                  <EnTeteTriable colonne="csgDeductible" etat={tri} onTrier={trierPar}>CSG déductible</EnTeteTriable>
                  {AUTRES_IMPOTS_DES_COTISATIONS_PREVUS && (
                    <EnTeteTriable colonne="autresImpots" etat={tri} onTrier={trierPar}>dont autres impôts</EnTeteTriable>
                  )}
                  <EnTeteTriable colonne="paiement" etat={tri} onTrier={trierPar}>Paiement</EnTeteTriable>
                  <EnTeteTriable colonne="pieceJointe" etat={tri} onTrier={trierPar}>Pièce jointe</EnTeteTriable>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cotisationsTriees.map((c) => {
                  const documentAttache = documentsCotisation.find((d) => d.attached_to_cotisation_id === c.id)
                  const documentsDisponibles = documentsNonRattaches
                  const paiement = paiementDe.get(c.id)
                  const refus = refuses.get(c.id)
                  const verse = verseDe(c)
                  const figee = figeeDe(c)
                  // COTISR-Q1 (B) : l'échéance datée d'un exercice validé, qu'un rapprochement fait ou défait dans l'onglet Banque ferait
                  // changer d'exercice de compte — dit avant le clic, jamais refusé ; sur un relevé et des exercices lus en entier.
                  const changementDExercice = paiementsIncomplets === null && lectureIncomplete === null
                    ? avisDuChangementDExercice(c, contexteDesGestes)
                    : null
                  return (
                    <tr key={c.id}>
                      {/* Une `div` par cellule qui porte plusieurs éléments : repliée, la cellule est une rangée flex, et chaque
                          enfant direct y serait une pièce à part. */}
                      <td data-libelle="Échéance">
                        <div>
                          {formatDate(c.echeance)}
                          {c.previsionnel && <span className="badge badge-warning" style={{ marginLeft: 8 }}>Prévisionnel</span>}
                          {inachevee?.retiree.id === c.id && (
                            <span className="badge badge-danger" style={{ marginLeft: 8 }}>
                              À retirer : réunie à l’échéance du {formatDate(inachevee.gardee.echeance)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Appelé">{formatMoney(c.montant_appele)}</td>
                      <td data-libelle="Versé">
                        <div>
                          {verse == null
                            ? '—'
                            : c.montant_verse != null
                              ? formatMoney(verse)
                              // Le montant du mouvement qui la paie, ou de l'échéance payée depuis le compte personnel, faute
                              // de versement saisi : dit d'où il vient.
                              : <>{formatMoney(verse)} <span className="muted">{c.paiement_personnel_le ? '(compte personnel)' : '(relevé)'}</span></>}
                        </div>
                      </td>
                      <td data-libelle="dont CSG-CRDS">{c.montant_csg_crds != null ? formatMoney(c.montant_csg_crds) : '—'}</td>
                      <td data-libelle="CSG déductible">{csgDeductible(c) != null ? formatMoney(csgDeductible(c)) : '—'}</td>
                      {AUTRES_IMPOTS_DES_COTISATIONS_PREVUS && (
                        <td data-libelle="dont autres impôts">{c.montant_autres_impots != null ? formatMoney(c.montant_autres_impots) : '—'}</td>
                      )}
                      <td data-libelle="Paiement">
                        <div>
                        {/* Payée depuis le compte personnel : un fait de la ligne elle-même, dit même sur un relevé lu en
                            partie ; l'état de son écriture, seulement sur un brouillon lu en entier. */}
                        {c.paiement_personnel_le ? (
                          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            <span>Payée depuis le compte personnel le {formatDate(c.paiement_personnel_le)}</span>
                            {ecrituresIncompletes
                              ? null
                              : figee
                                // Figée : la base n'y écrit plus. Dit en clair, sans badge qui appellerait un geste.
                                ? aReprendreSansFrontiere.has(c.id)
                                  ? (
                                    <span className="muted" title={`${figee} : aucune écriture ne s’y passe plus.`}>
                                      {cotisationsEcrites.has(c.id) ? 'Écriture différente' : 'Sans écriture'}
                                    </span>
                                  )
                                  : <span className="badge badge-ok">Écrite</span>
                                : aReprendre.has(c.id)
                                  ? <span className="badge badge-warning" title={aReprendre.get(c.id)}>À reprendre</span>
                                  : <span className="badge badge-ok">Écrite</span>}
                            {!ecrituresIncompletes && !figee && aReprendre.has(c.id) && (
                              <span className="muted" style={{ flexBasis: '100%', fontSize: '0.85rem' }}>{aReprendre.get(c.id)}</span>
                            )}
                            {RETRAIT_EXPORTE && (() => {
                              const refusRetrait = refusRetraitPaiementPersonnel(c, anneesValidees)
                              return refusRetrait
                                ? <span className="muted" title={refusRetrait.message}>Ne se retire plus</span>
                                : (
                                  <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={() => retirerPaiementPersonnel(c)}>
                                    Retirer ce paiement
                                  </button>
                                )
                            })()}
                          </span>
                        ) : declarationOfferte(c) ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={enCours}
                            onClick={() => { setErreurPaiementPersonnel(null); setPaiementPersonnelDe(c.id) }}
                          >
                            Payée depuis le compte personnel…
                          </button>
                        ) : paiementsIncomplets || !paiement
                          /* Sur une lecture partielle du relevé, on ne sait pas : on ne dit rien plutôt que
                             d'annoncer « — » sur une échéance dont le paiement n'a pas été lu. */
                          ? <span className="muted">—</span>
                          : (
                            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              <span>{paiement.montant > 0 ? 'Remboursée' : 'Prélevée'} le {formatDate(paiement.date)}</span>
                              {figee
                                // Figée : la base n'y écrit plus. Dit en clair, sans badge qui appellerait un geste.
                                ? refus
                                  ? <span className="muted" title={refus}>Ne s’écrit pas</span>
                                  : ecrituresIncompletes
                                    ? null
                                    : idsSansEcritureJuste.has(c.id)
                                      ? (
                                        <span className="muted" title={`${figee} : aucune écriture ne s’y passe plus.`}>
                                          {lignesEcrites.has(paiement.id) ? 'Écriture différente' : 'Sans écriture'}
                                        </span>
                                      )
                                      : <span className="badge badge-ok">Écrite</span>
                                : refus
                                  ? <span className="badge badge-danger" title={refus}>Ne s’écrit pas</span>
                                  : ecrituresIncompletes
                                    ? null
                                    : idsSansEcritureJuste.has(c.id)
                                      ? <span className="badge badge-warning">{lignesEcrites.has(paiement.id) ? 'À réécrire' : 'Sans écriture'}</span>
                                      : <span className="badge badge-ok">Écrite</span>}
                              {refus && !figee && <span className="muted" style={{ flexBasis: '100%', fontSize: '0.85rem' }}>{refus} Annulez ce rapprochement dans l’onglet Banque.</span>}
                            </span>
                          )}
                        {changementDExercice && (
                          <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>{changementDExercice}</span>
                        )}
                        </div>
                      </td>
                      <td data-libelle="Pièce jointe" onClick={(e) => e.stopPropagation()}>
                        {documentAttache ? (
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <a href="#" className="nom-fichier" onClick={(e) => { e.preventDefault(); voirDocument(documentAttache.storage_path) }}>
                              {documentAttache.nom_fichier}
                            </a>
                            <button className="btn btn-outline btn-sm" onClick={() => detacherDocument(c.id, documentAttache.id)}>Détacher</button>
                          </span>
                        ) : documentsDisponibles.length > 0 ? (
                          <select
                            // 200 pixels au plus : un `select` prend la largeur de son option la plus longue — un nom de fichier de 53
                            // caractères, 480 pixels —, et le tableau, plus large que sa carte, passait « Retirer » hors de vue.
                            style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '4px 6px', maxWidth: 200 }}
                            // Contrôlée, toujours sur « Attacher… » : un rattachement refusé, ou arrêté par le verrou d'un autre en cours,
                            // laissait le nom de l'avis affiché comme s'il était joint (relecture adverse du 12/12/2026). Accepté, la ligne
                            // passe au lien et à « Détacher ».
                            value=""
                            onChange={(e) => attacherDocument(c.id, e.target.value)}
                          >
                            <option value="" disabled>Attacher…</option>
                            {documentsDisponibles.map((d) => <option key={d.id} value={d.id}>{d.nom_fichier}</option>)}
                          </select>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="td-boutons" onClick={(e) => e.stopPropagation()}>
                        {figee
                          ? (
                            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              <span className="muted" title={`${figee} : cette échéance ne se supprime plus.`}>Figée</span>
                              {/* Sa description seule se dit encore (TNS-Q2) : sous le drapeau, sur une échéance lue avec ses
                                  colonnes ; « Modifier » n'y admet rien d'autre. */}
                              {!gestesSuspendus && REGULARISATION_DES_COTISATIONS_EXPORTEE && lueAvecSaDescription(c) && (
                                <button
                                  type="button" className="btn btn-outline btn-sm" disabled={enCours || loading}
                                  onClick={() => { setErreurModification(null); setModificationDe(c.id) }}
                                >
                                  Décrire
                                </button>
                              )}
                            </span>
                          )
                          : (
                            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {/* Offerts sur ce que l'onglet a lu en entier seulement, comme le paiement personnel. */}
                              {!gestesSuspendus && (
                                <button
                                  type="button" className="btn btn-outline btn-sm" disabled={enCours || loading}
                                  onClick={() => { setErreurModification(null); setModificationDe(c.id) }}
                                >
                                  Modifier
                                </button>
                              )}
                              {!gestesSuspendus && raisonDeNePasReunir(c, contexteDesGestes) === null && candidatesDe(c).length > 0 && (
                                <button
                                  type="button" className="btn btn-outline btn-sm" disabled={enCours || loading}
                                  onClick={() => { setErreurReunion(null); setReunionAvec(c.id) }}
                                >
                                  Réunir…
                                </button>
                              )}
                              {refusDuRetrait(c, contexteDesGestes)
                                ? <span className="muted" style={{ fontSize: 12 }}>{refusDuRetrait(c, contexteDesGestes)}</span>
                                : RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU && paiementsIncomplets !== null
                                  ? <span className="muted" style={{ fontSize: 12 }}>{retraitSuspenduSurDesPaiementsLusEnPartie(paiementsIncomplets)}</span>
                                  : <button className="btn btn-danger btn-sm" disabled={enCours} onClick={() => supprimer(c)}>Retirer</button>}
                            </span>
                          )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Hors de la carte du tableau, dont l'enveloppe est un conteneur de requêtes : voir PaiementPersonnelModal. */}
      {echeanceDeLaFenetre && (
        <PaiementPersonnelModal
          key={echeanceDeLaFenetre.id}
          cotisation={echeanceDeLaFenetre}
          contexte={{ modele, mouvement: paiementDe.get(echeanceDeLaFenetre.id) ?? null, anneesValidees, ouverture: ouverture ?? null }}
          enCours={enCours}
          attente={
            loading
              ? 'Les échéances du dossier sont en cours de lecture : la déclaration attend leur retour.'
              : ecritureSuspendue
                ? `Suspendu : la lecture est partielle (${ecritureSuspendue}). Rechargez la page.`
                : ouverture === undefined
                  ? 'Suspendu : l’ouverture du dossier n’a pas pu être lue en entier. Rechargez la page.'
                  : null
          }
          erreur={erreurPaiementPersonnel}
          onDeclarer={(date) => declarerPaiementPersonnel(echeanceDeLaFenetre, date)}
          onFermer={() => setPaiementPersonnelDe(null)}
        />
      )}
      {echeanceAModifier && (
        <ModifierEcheanceModal
          // Clée aussi par la saisie qu'elle tire de l'échéance (relecture adverse du 12/12/2026) : relue autre — après le refus
          // « elle a changé depuis sa lecture » —, la fenêtre repart d'elle ; sinon le clic suivant, jugé et écrit en retenant la
          // version relue, réécrivait les valeurs d'avant par-dessus celles de l'autre session, sans qu'on les ait vues.
          key={`${echeanceAModifier.id}:${JSON.stringify(saisieDe(echeanceAModifier))}`}
          cotisation={echeanceAModifier}
          contexte={contexteDesGestes}
          enCours={enCours}
          attente={attenteDesGestes}
          erreur={erreurModification}
          onEnregistrer={(saisie) => modifier(echeanceAModifier, saisie)}
          onFermer={() => setModificationDe(null)}
        />
      )}
      {echeanceGardee && (
        <ReunirEcheancesModal
          key={echeanceGardee.id}
          gardee={echeanceGardee}
          candidates={candidatesDe(echeanceGardee)}
          avisDe={avisDe}
          contexte={contexteDesGestes}
          enCours={enCours}
          attente={attenteDesGestes}
          erreur={erreurReunion}
          onReunir={(retiree) => reunir(echeanceGardee, retiree)}
          onFermer={() => setReunionAvec(null)}
        />
      )}
    </>
  )
}
