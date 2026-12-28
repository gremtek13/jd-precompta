import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import ChampNombre from '../../components/ChampNombre'
import { MONTANT_SIGNE, nombreSaisi, refusDesSaisies } from '../../lib/saisieDecimale'
import { useEcrituresLibres } from '../../lib/useEcrituresLibres'
import { ecrituresLibresPourLesMoteurs, motifDesEcrituresLibres } from '../../lib/ecrituresLibresVue'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { anneeDe, aujourdHuiAParis, formatMoney } from '../../lib/format'
import { extractPiece } from '../../lib/extraction'
import {
  chargesParPostePourAnnee, ecartPct, fraisSansPosteDeLAnnee, projectionAnnuelle, recettesFactureesDuDossier, totauxPourAnnee,
} from '../../lib/estimation'
import { partsDuReleve } from '../../lib/partsDuReleve'
import { paiementsDesPieces } from '../../lib/rattachement'
import { cotisationsComptees } from '../../lib/cotisationRapprochee'
import type {
  Categorie, CotisationDeclaree, LigneBancaire, ModeComptable, Piece, ReferenceAnnuelle, ReferencePosteAnnuel, ReglementGroupe,
  VentilationBancaire,
} from '../../lib/types'
import { lireTout } from '../../lib/lectureComplete'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import FraisSansPosteNonComptes from '../../components/FraisSansPosteNonComptes'
import { echecDuGeste, finDePhrase, messageErreur } from '../../lib/messageErreur'
import { lectureDuDossier, lireLesVentesFacturees, type LectureVentesFacturees } from '../../lib/ventesFactureesLecture'
import { lireLaCaisse, type LectureDeLaCaisse } from '../../lib/caisseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import { motifDeLaCaisse, recettesDeCaisseDuDossier, recettesPourLesMoteurs } from '../../lib/recettesDeCaisse'
import { ecrituresDesVentesPourLa2035 } from '../../lib/ecrituresVentesFactureesEcran'
import { lireLesSourcesDesEcrituresDeVente, type LectureSourcesDesEcrituresDeVente } from '../../lib/ecrituresVentesFactureesLecture'
import type { PlanComptable } from '../../lib/planComptable'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import {
  VERSION_DES_REPERES_PREVUE, enregistrerPosteAnnuel, enregistrerPostesCalcules, enregistrerRepereAnnuel, phraseDesPostesRefuses, posteLu,
  repereLu,
} from '../../lib/versionDesReperes'
import { PROJECTION_ATTEND_LE_RELEVE_PREVUE } from '../../lib/projectionAttendLeReleveDrapeau'
import {
  PROJECTION_AVANT_LES_RELEVES, PROJECTION_SANS_RELEVE_CONTROLE, PROJECTION_SANS_RELEVES_LUS, aLaDateDeLaBorne, attenteDeLaProjection,
  dernierJourCouvertDeLaProjection, moisNonRecusDeLAnnee, phraseDeLaBorneAuCabinet, phraseDeLAttenteAuCabinet,
  phraseDesComptesSansReleveAuCabinet, phraseDesMoisNonRecusDuRepere,
} from '../../lib/projectionAttendLeReleve'
import { lireLesMoisRecusDuReleve, type MoisRecus } from '../../lib/exportParPeriodeLecture'
import { MOTIF_DES_PARTS_PERSONNELLES, partsPersonnellesPourLesMoteurs, phraseDesPartsNonPartagees } from '../../lib/partsPersonnellesDesMoteurs'

// L'exercice qui précède, lu à l'appel : la valeur initiale des formulaires de repère. Une constante
// de module le figerait pour toute la session (voir src/lib/maintenantFige.test.ts).
function anneePrecedente(): string {
  return String(anneeDe(aujourdHuiAParis()) - 1)
}

// Palier 6 — estimation indicative des charges sociales de l'année en cours, pour que le client ne
// découvre pas un gros appel de cotisation en fin d'année. Volontairement limitée aux charges
// sociales (URSSAF/CARPIMKO) : une estimation d'impôt sur le revenu dépendrait du foyer fiscal entier
// (hors du champ de ce dossier) et se rapprocherait bien plus du conseil fiscal — hors de portée d'un
// brouillon de précomptabilité. Simulateur officiel des impôts déjà disponible pour ce volet.
// `modeComptable` : en engagement, les repères et la projection comptent une pièce à la date de sa
// FACTURE, et non de son encaissement (lib/rattachement.ts, `rattachements`).
// `plan` et `ventesParLesFactures` (ligne 28.65, chantier EC-Q3, étape VF8g) : pour un dossier qui a basculé, le détail par
// poste compte les frais d'un mouvement d'encaissements comme la 2035 et la situation intermédiaire, au compte des services
// bancaires du plan — obligatoires, sans valeur par défaut, de la page du dossier.
export default function EstimationTab({ dossierId, assujettiTva, modeComptable, plan, ventesParLesFactures }: {
  dossierId: string; assujettiTva: boolean; modeComptable: ModeComptable; plan: PlanComptable; ventesParLesFactures: boolean
}) {
  // Les banques du dossier (MCB5) : la composition des ventes facturées écrit la jambe de banque au 512 du mouvement.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, plan)
  // Les écritures libres de l'expert-comptable (EL5) : le drapeau baissé, l'absence, sans requête.
  const { lu: lectureDesLibres } = useEcrituresLibres(dossierId)
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  // Deux jeux, deux filtres, et les noms le disent désormais. `recettesValidees` est restreint aux
  // pièces de VENTE validées, `piecesValidees` à toutes les validées. Le second s'appelait
  // `piecesToutes` — un nom qui affirmait le contraire de ce que la requête demande, puisqu'il
  // exclut tout ce qui est encore à valider.
  const [recettesValidees, setRecettesValidees] = useState<Piece[]>([])
  const [piecesValidees, setPiecesValidees] = useState<Piece[]>([])
  // Les mouvements rapprochés, qui DATENT chaque pièce comme dans la 2035 (lib/rattachement.ts), et les
  // parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts), qui en datent aussi.
  const [mouvementsRapproches, setMouvementsRapproches] = useState<LigneBancaire[]>([])
  const [reglements, setReglements] = useState<ReglementGroupe[]>([])
  // Les parts des mouvements ventilés (lib/ventilationBanque.ts), que l'estimation compte comme la 2035.
  const [ventilations, setVentilations] = useState<VentilationBancaire[]>([])
  const [categories, setCategories] = useState<Categorie[]>([])
  const [immobilisationPieceIds, setImmobilisationPieceIds] = useState<Set<string>>(new Set())
  const [references, setReferences] = useState<ReferenceAnnuelle[]>([])
  const [referencesPostes, setReferencesPostes] = useState<ReferencePosteAnnuel[]>([])
  const [loading, setLoading] = useState(true)
  // Non nul quand recettes ou dépenses n'ont pas pu être lues en entier : l'estimation porte alors
  // sur une partie du dossier, et une assiette de cotisations sous-évaluée a l'air normale.
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // À part : une liste vide lue en entier dit « aucun repère », une liste vide faute de lecture ne
  // dit rien — et l'affirmer inviterait à ressaisir ce qui existe déjà.
  const [referencesIncompletes, setReferencesIncompletes] = useState(false)
  const [postesIncomplets, setPostesIncomplets] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [calculating, setCalculating] = useState(false)
  const [calculatingPostes, setCalculatingPostes] = useState(false)
  const [savingPoste, setSavingPoste] = useState(false)
  const [anneePoste, setAnneePoste] = useState(anneePrecedente)
  const [libellePoste, setLibellePoste] = useState('')
  const [montantPoste, setMontantPoste] = useState('')
  const [lecture2035Loading, setLecture2035Loading] = useState(false)
  // Verrou d'exécution de la lecture d'une ancienne 2035, en `useRef` : `disabled={lecture2035Loading}` ne prend effet
  // qu'au rendu suivant, et deux dépôts du même rendu payaient deux lectures FACTURÉES du même formulaire — la plus lente
  // réécrivant le CA et les cotisations déjà corrigés d'après la première.
  const lecture2035EnCours = useRef(false)
  // UN SEUL VERROU POUR LES QUATRE ÉCRITURES DES REPÈRES (RETVERS-Q1, lib/versionDesReperes.ts) : le repère saisi, le repère
  // calculé, le détail calculé et le poste saisi écrivent les mêmes deux tables, et, le drapeau levé, chacun choisit entre la
  // modification d'une ligne lue et une insertion d'après les repères relus — deux envois du même rendu se heurteraient, et un
  // second geste parti avant la relecture du premier partirait de lignes déjà remplacées. Posé avant le `try`, relâché dans le
  // `finally`, après la relecture quand elle est attendue.
  const ecritureDesReperes = useRef(false)
  const [lecture2035Error, setLecture2035Error] = useState<string | null>(null)
  const [lecture2035Diag, setLecture2035Diag] = useState<string[] | undefined>(undefined)
  const [diagResultat, setDiagResultat] = useState<string[] | undefined>(undefined)

  const [anneeSaisie, setAnneeSaisie] = useState(anneePrecedente)
  const [resultatSaisi, setResultatSaisi] = useState('')
  const [caSaisi, setCaSaisi] = useState('')
  const [cotisationsSaisies, setCotisationsSaisies] = useState('')
  const [anneeACalculer, setAnneeACalculer] = useState(anneePrecedente)
  // LES VENTES FACTURÉES DU DOSSIER (ligne 28.6, chantier EC-Q3, étape VF3b3 ; lib/ventesFactureesLecture.ts), lues tout ou
  // rien avec le reste : une facture validée SOURCE de sa vente compte dans la projection et le repère calculé, et son
  // exemplaire ne compte plus. Nulles tant qu'elles ne sont pas revenues : l'onglet attend. Lues en partie, ni projection ni
  // repère calculé : une assiette sans ses ventes facturées a l'air d'une bonne nouvelle.
  const [lectureVentes, setLectureVentes] = useState<LectureVentesFacturees | null>(null)
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3a ; lib/caisseLecture.ts) : ses recettes en espèces entrent dans le chiffre
  // d'affaires de la projection et d'un repère calculé, comme dans la 2035. Nulle tant qu'elle n'est pas revenue ; le drapeau
  // baissé, rien n'est lu (la caisse absente, qui ne change rien) ; lue en partie, la projection et ce calcul sont suspendus.
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisse | null>(null)
  // LES SOURCES DES ÉCRITURES DES VENTES FACTURÉES (étape VF8g ; lib/ecrituresVentesFactureesLecture.ts), lues avec le reste
  // pour un dossier basculé seulement : le détail par poste en tire les frais d'un mouvement d'encaissements, par la
  // composition, comme la 2035. Nulles tant qu'elles ne sont pas revenues, ou pour un dossier qui n'a pas basculé.
  const [lectureSourcesVentes, setLectureSourcesVentes] = useState<LectureSourcesDesEcrituresDeVente | null>(null)
  // LA DERNIÈRE LECTURE DEMANDÉE ÉCRIT SEULE : celle d'un dossier quitté, ou celle d'avant un enregistrement, ne remplace
  // pas en arrivant après celle qui l'a suivie. Le numéro se prend avant la première attente.
  const derniereLecture = useRef(0)
  // LES MOIS REÇUS DU RELEVÉ (SIM-COUV-Q1 (A), lib/projectionAttendLeReleve.ts), lus avec le reste, gardés avec leur dossier : la
  // règle de « Mon année ». Le drapeau `PROJECTION_ATTEND_LE_RELEVE_PREVUE` baissé, rien n'est demandé, et la projection est celle
  // d'hier.
  const [moisRecus, setMoisRecus] = useState<{ dossierId: string; lecture: MoisRecus } | null>(null)

  async function load() {
    const demande = ++derniereLecture.current
    setLoading(true)
    const [
      lectureCotisations,
      lectureRecettes,
      lecturePieces,
      lectureCategories,
      lectureImmobilisations,
      lectureReferences,
      lectureReferencesPostes,
      lecturePaiements,
      lectureVentilations,
      lectureReglements,
      ventesLues,
      sourcesLues,
      caisseLue,
      moisRecusLus,
    ] = await Promise.all([
      lireTout<CotisationDeclaree>((debut, fin) =>
        supabase.from('cotisations_declarees').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Lues par tranches (voir lib/lectureComplete.ts) : recettes et dépenses FONT le résultat
      // estimé, donc l'assiette des cotisations. Tronquées, elles rendent une estimation plausible.
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').eq('type_piece', 'vente')
          .order('id').range(debut, fin),
      ),
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
      ),
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
      ),
      lireTout<{ piece_id: string | null }>((debut, fin) =>
        supabase.from('immobilisations').select('piece_id, id', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<ReferenceAnnuelle>((debut, fin) =>
        supabase.from('references_annuelles').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee', { ascending: false }).order('id').range(debut, fin),
      ),
      lireTout<ReferencePosteAnnuel>((debut, fin) =>
        supabase.from('references_postes_annuels').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee', { ascending: false }).order('poste').order('id').range(debut, fin),
      ),
      // Ce qui date une recette ou une dépense : son paiement rapproché, sa date de facture à défaut.
      // Et les mouvements AFFECTÉS à une catégorie sans justificatif (ligne 26.6), qui comptent
      // eux-mêmes : pour un infirmier, les encaissements de l'Assurance maladie sont presque tout son
      // chiffre d'affaires. Et les mouvements qui paient une échéance de cotisation, qui la datent.
      lireTout<LigneBancaire>((debut, fin) =>
        supabase.from('lignes_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'rapprochee')
          .order('id').range(debut, fin),
      ),
      // Les parts des mouvements VENTILÉS sur plusieurs comptes : elles vivent dans leur propre table.
      lireTout<VentilationBancaire>((debut, fin) =>
        supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Les parts des virements qui règlent PLUSIEURS pièces : chacune date sa pièce comme un paiement.
      lireTout<ReglementGroupe>((debut, fin) =>
        supabase.from('reglements_groupes').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Ne rejette jamais : refusée ou partielle, elle revient « incomplète », avec son motif.
      lireLesVentesFacturees(dossierId),
      // Ne rejette jamais non plus ; jamais lue pour un dossier qui n'a pas basculé.
      ventesParLesFactures ? lireLesSourcesDesEcrituresDeVente(dossierId) : Promise.resolve(null),
      // Ne rejette jamais ; le drapeau baissé, ne touche pas au réseau.
      lireLaCaisse(dossierId),
      // Ne rejette jamais non plus (SIM-COUV-Q1 (A)) ; le drapeau baissé, rien n'est demandé.
      PROJECTION_ATTEND_LE_RELEVE_PREVUE ? lireLesMoisRecusDuReleve(dossierId, 'cabinet') : Promise.resolve(null),
    ])
    if (demande !== derniereLecture.current) return
    setLectureVentes(ventesLues)
    setMoisRecus(moisRecusLus === null ? null : { dossierId, lecture: moisRecusLus })
    setLectureCaisse(caisseLue)
    setLectureSourcesVentes(sourcesLues)
    setCotisations(lectureCotisations.lignes)
    setRecettesValidees(lectureRecettes.lignes)
    setPiecesValidees(lecturePieces.lignes)
    setMouvementsRapproches(lecturePaiements.lignes)
    setVentilations(lectureVentilations.lignes)
    setReglements(lectureReglements.lignes)
    // Les NEUF collections qui entrent dans l'estimation, pas seulement les pièces : les catégories
    // décident du poste 2035 de chaque dépense, les immobilisations de quelles pièces n'en sont pas
    // une, les cotisations et les références de l'assiette. Tronquée, n'importe laquelle rend une
    // estimation plausible et BASSE — ce que le bandeau nomme déjà comme « l'air d'une bonne nouvelle ».
    // Les paiements aussi : tronqués, ils font retomber sur leur date de facture des pièces réglées
    // une autre année, donc les comptent dans la mauvaise — les parts des virements groupés de même. Et
    // les parts ventilées : tronquées, elles retirent de l'estimation ce qu'elles y mettent.
    setLectureIncomplete(
      [
        lectureCotisations, lectureRecettes, lecturePieces, lectureCategories, lectureImmobilisations,
        lectureReferences, lectureReferencesPostes, lecturePaiements, lectureVentilations, lectureReglements,
      ].find((l) => !l.complete)?.motif ?? null,
    )
    setCategories(lectureCategories.lignes)
    setImmobilisationPieceIds(new Set(lectureImmobilisations.lignes.map((i) => i.piece_id).filter((id): id is string => !!id)))
    setReferences(lectureReferences.lignes)
    setReferencesPostes(lectureReferencesPostes.lignes)
    setReferencesIncompletes(!lectureReferences.complete)
    setPostesIncomplets(!lectureReferencesPostes.complete)
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptes()
    setLoading(false)
  }

  // Un dossier qui bascule relit ses ventes facturées, et les sources de leurs écritures.
  useEffect(() => { load() }, [dossierId, ventesParLesFactures])

  // Règle usuelle simple : ce qui est déjà là cette année, ramené à 12 mois. Pas de lissage saisonnier
  // ni de logique de régularisation URSSAF (calcul provisionnel réel bien plus complexe) — juste un
  // repère pour anticiper. Relue à chaque rendu, d'UNE date du jour : l'année et les mois écoulés
  // viennent du même instant, et le calcul est celui de la Simulation client (lib/estimation.ts).
  const parts = partsDuReleve(mouvementsRapproches, categories, ventilations, assujettiTva)
  // Les échéances de cotisation à la date et au montant du mouvement qui les paie, sinon à leur échéance
  // (lib/cotisationRapprochee.ts) : la règle de la 2035.
  const comptees = cotisationsComptees(cotisations, mouvementsRapproches, modeComptable)
  // Les ventes facturées de CE dossier, ou rien ; lues entières, leurs recettes mois par mois (lib/estimation.ts,
  // `RecettesFacturees`) — la forme que « Ma simulation » recevra à VF8 —, sinon nulles et le motif.
  const lectureVentesDuDossier = lectureDuDossier(lectureVentes, dossierId)
  // Les paiements des pièces, et ce que les virements mixtes paient de leurs exemplaires (étape VF5h), lu avec les ventes
  // facturées : sans elles, le chiffre d'affaires ne se projette pas ; le détail par poste ne lit que des charges, qu'aucun
  // virement mixte ne paie.
  //
  // Et les paiements de pièces par la caisse (étape C9a), de la même lecture de la caisse : AUCUN tant que la migration n'est
  // pas en base. Nuls — la caisse pas encore revenue pour ce dossier, ou lue en partie —, la projection l'est déjà (ses
  // recettes en espèces manquent), et le détail par poste, qui date les charges qu'ils paient, se suspend aussi.
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(lectureCaisse, dossierId)
  const paiements = paiementsDesPieces(mouvementsRapproches, reglements,
    lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.encaissees : [], paiementsDeLaCaisse ?? [])
  const ventesFacturees = lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.ventes : null
  const ventesIncompletes = lectureVentesDuDossier?.etat === 'incomplete' ? lectureVentesDuDossier.motif : null
  const recettesFacturees = ventesFacturees === null ? null : recettesFactureesDuDossier(ventesFacturees, modeComptable)
  // Les recettes de caisse de CE dossier (étape C3a), résolues sur ses catégories : absentes, elles ne changent rien ; lues en
  // partie, ni projection ni chiffre d'affaires calculé.
  const etatDeLaCaisse = recettesDeCaisseDuDossier(lectureCaisse, dossierId, categories, assujettiTva)
  const recettesDeCaisse = recettesPourLesMoteurs(etatDeLaCaisse)
  const caisseIncomplete = motifDeLaCaisse(etatDeLaCaisse)
  // Les écritures libres de l'expert-comptable (EL4, EL5) : leurs recettes comptées entrent au chiffre d'affaires. Le drapeau
  // baissé, l'absence ; levées et pas encore revenues ou illisibles, ni projection ni chiffre calculé.
  const ecrituresLibres = ecrituresLibresPourLesMoteurs(lectureDesLibres, dossierId)
  const libresIncompletes = motifDesEcrituresLibres(lectureDesLibres)
  // SIM-COUV-Q1 (A) : un mois écoulé de l'année sans relevé contrôlé tait les quatre chiffres (la règle de « Mon année »). Le
  // drapeau baissé, rien ne se tait ; levé, en trésorerie, des mois reçus pas encore revenus pour ce dossier ou illisibles
  // suspendent la projection (en engagement, rien n'attend le relevé).
  const moisRecusDuDossier = moisRecus?.dossierId === dossierId ? moisRecus.lecture : null
  const suspensionDuReleve = !PROJECTION_ATTEND_LE_RELEVE_PREVUE || modeComptable !== 'tresorerie' ? null
    : moisRecusDuDossier === null ? PROJECTION_AVANT_LES_RELEVES
      : !moisRecusDuDossier.ok ? PROJECTION_SANS_RELEVES_LUS
        : null
  // SIM-COUV-Q2 (A), derrière `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` : chaque compte attendu depuis SON premier relevé contrôlé.
  const attente = moisRecusDuDossier?.ok ? attenteDeLaProjection(aujourdHuiAParis(), modeComptable, moisRecusDuDossier) : null
  // SIM-MOIS-Q1 (A) : en trésorerie, la projection compte et annualise jusqu'au dernier jour couvert par un relevé contrôlé, sur
  // chaque compte attendu, et le dit ; nul (le drapeau de la règle du relevé baissé, l'engagement, aucun relevé contrôlé), jusqu'au
  // jour même, comme hier.
  const couvertJusquAu = moisRecusDuDossier?.ok
    ? dernierJourCouvertDeLaProjection(aujourdHuiAParis(), modeComptable, moisRecusDuDossier.parCompte) : null
  const projection = recettesFacturees === null || recettesDeCaisse === null || ecrituresLibres === null
    ? null
    : projectionAnnuelle(recettesValidees, comptees, aujourdHuiAParis(), assujettiTva, paiements, modeComptable, parts, recettesFacturees, recettesDeCaisse, ecrituresLibres, couvertJusquAu)
  const referenceN1 = projection === null ? null : references.find((r) => r.annee === projection.annee - 1) ?? null
  const attendLeReleve = attente?.etat === 'attend' ? attente : null
  // Aucun relevé contrôlé au dossier (la précision du 24/12/2026) : la projection se calcule, sous une phrase qui le dit.
  const sansReleveControle = attente?.etat === 'sans_releve'
  // Le calcul du chiffre d'affaires d'un repère est suspendu sur une lecture partielle, celle des ventes facturées comprise ;
  // le détail par poste ne lit que des charges, et ne suit que les autres.
  const calculDuCaSuspendu = lectureIncomplete ?? ventesIncompletes ?? caisseIncomplete ?? libresIncompletes
  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (étape VF8g) : ce que le détail par poste reçoit des écritures des ventes
  // facturées, sur les lectures de CE dossier — la règle de Clôture et du Financement (lib/ecrituresVentesFactureesEcran.ts,
  // `ecrituresDesVentesPourLa2035`). Un dossier qui n'a pas basculé : `sans_bascule`, et le détail d'hier, que des ventes
  // facturées lues en partie ne suspendent pas (elles ne lui apportent rien) ; lues entières, elles ne peuvent compter une
  // facture source, sinon les lectures ne se tiennent pas. Basculé : les sources lues EN ENTIER pour ce dossier ; pas
  // revenues, le détail attend ; partielles, refusées ou qui ne se composent pas, il est suspendu, avec le motif.
  const pourLeDetail = ecrituresDesVentesPourLa2035({
    dossierId, ventesParLesFactures, facturesSources: ventesFacturees?.sources ?? new Set<string>(), lecture: lectureSourcesVentes,
    mode: modeComptable, plan, banques,
  })
  const ecrituresDuDetail = pourLeDetail.etat === 'pret' ? pourLeDetail.ecritures : null
  const ecrituresIncompletes = pourLeDetail.etat === 'incomplete' ? pourLeDetail.motif : null
  const detailEnAttente = pourLeDetail.etat === 'en_attente'
  // Ce que le détail de l'année à calculer ne range sur aucun poste, dit AVANT le clic, pour l'année saisie.
  const anneeDuDetail = parseInt(anneeACalculer, 10)
  const fraisSansPoste = ecrituresDuDetail === null || !anneeDuDetail ? []
    : fraisSansPosteDeLAnnee(categories, anneeDuDetail, plan, ecrituresDuDetail)
  // estimation-tab#2 : les mois finis de l'année à calculer que le relevé ne couvre pas, dits AVANT le clic — un avertissement, le
  // calcul reste offert (la saisie à la main de la 2035 déposée aussi).
  const avisDesMoisNonRecus = !anneeDuDetail || !moisRecusDuDossier?.ok ? null
    : phraseDesMoisNonRecusDuRepere(anneeDuDetail, moisNonRecusDeLAnnee(anneeDuDetail, aujourdHuiAParis(), modeComptable, moisRecusDuDossier))

  // Préremplit le formulaire de saisie manuelle depuis une ancienne 2035 (PDF) plutôt que d'obliger à
  // ressaisir les chiffres à la main — jamais un enregistrement automatique, juste un préremplissage
  // que l'utilisateur vérifie et complète avant de cliquer sur "Enregistrer ce repère". Moins fiable
  // que le reste de l'extraction (formulaire administratif dense), d'où l'avertissement affiché.
  async function importerDepuis2035(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    // Posé avant le `try` : dedans, le `return` du deuxième dépôt sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (lecture2035EnCours.current) return
    lecture2035EnCours.current = true
    setLecture2035Loading(true)
    setLecture2035Error(null)
    setLecture2035Diag(undefined)
    setDiagResultat(undefined)
    try {
      const result = await extractPiece(file, file.name)
      const { recettes, charges_sociales_personnelles: cotisations, resultat, _diag_2035, _diag_resultat } = result.lecture_2035
      if (recettes != null) setCaSaisi(String(recettes))
      if (cotisations != null) setCotisationsSaisies(String(cotisations))
      if (resultat != null) setResultatSaisi(String(resultat))
      if (recettes == null && cotisations == null) {
        setLecture2035Error("Aucun montant reconnu automatiquement sur ce document — vérifiez et complétez les champs à la main ci-dessous.")
      }
      if (_diag_2035) setLecture2035Diag(_diag_2035)
      // Le bénéfice n'est jamais deviné pour l'instant (4 zones possibles sur le formulaire) — le
      // diagnostic ci-dessous sert justement à identifier la bonne avant d'écrire le motif définitif.
      if (_diag_resultat) setDiagResultat(_diag_resultat)
    } catch (err) {
      setLecture2035Error(messageErreur(err, "L'extraction a échoué — saisissez les montants à la main."))
    } finally {
      lecture2035EnCours.current = false
      setLecture2035Loading(false)
      e.target.value = ''
    }
  }

  async function enregistrerReference(e: FormEvent) {
    e.preventDefault()
    // Un montant que la règle commune ne lit pas ne part pas (lib/saisieDecimale.ts) : il se dit, rien ne s'écrit.
    const refusDesChamps = refusDesSaisies([
      ['Chiffre d’affaires', caSaisi, MONTANT_SIGNE], ['Total cotisations sociales', cotisationsSaisies, MONTANT_SIGNE], ['Bénéfice déclaré (2035)', resultatSaisi, MONTANT_SIGNE],
    ])
    if (refusDesChamps) { setError(refusDesChamps); return }
    if (ecritureDesReperes.current) return
    ecritureDesReperes.current = true
    setSaving(true)
    setError(null)
    try {
      if (VERSION_DES_REPERES_PREVUE) {
        // Le repère de l'année, s'il est parmi ceux que l'onglet a lus, se modifie en retenant sa version ; sinon il s'insère.
        // Refusé parce qu'il a changé depuis, il se relit, et la saisie reste pour être reprise sur lui.
        const annee = parseInt(anneeSaisie, 10)
        const refus = await enregistrerRepereAnnuel(dossierId, {
          annee,
          chiffre_affaires: nombreSaisi(caSaisi, MONTANT_SIGNE),
          total_cotisations_sociales: nombreSaisi(cotisationsSaisies, MONTANT_SIGNE),
          resultat_net: nombreSaisi(resultatSaisi, MONTANT_SIGNE),
          source: 'saisie_manuelle',
        }, repereLu(references, annee))
        if (refus) {
          setError(refus.message)
          if (refus.changee) await load()
          return
        }
        setResultatSaisi('')
        setCaSaisi('')
        setCotisationsSaisies('')
        await load()
        return
      }
      const { error: upsertError } = await supabase.from('references_annuelles').upsert(
        {
          dossier_id: dossierId,
          annee: parseInt(anneeSaisie, 10),
          chiffre_affaires: nombreSaisi(caSaisi, MONTANT_SIGNE),
          total_cotisations_sociales: nombreSaisi(cotisationsSaisies, MONTANT_SIGNE),
          resultat_net: nombreSaisi(resultatSaisi, MONTANT_SIGNE),
          source: 'saisie_manuelle',
        },
        { onConflict: 'dossier_id,annee' },
      )
      if (upsertError) throw upsertError
      setResultatSaisi('')
      setCaSaisi('')
      setCotisationsSaisies('')
      load()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      ecritureDesReperes.current = false
      setSaving(false)
    }
  }

  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. Les deux calculs ci-dessous ENREGISTRENT leur
  // résultat comme repère : faits sur une partie des recettes ou des dépenses, ils graveraient un
  // chiffre trop bas — l'« air d'une bonne nouvelle » que le bandeau nomme, qui survivrait cette fois
  // au rechargement de la page.
  async function calculerDepuisAppli() {
    const annee = parseInt(anneeACalculer, 10)
    if (!annee || calculDuCaSuspendu || recettesFacturees === null || recettesDeCaisse === null || ecrituresLibres === null) return
    if (ecritureDesReperes.current) return
    ecritureDesReperes.current = true
    setCalculating(true)
    setError(null)
    try {
      const { ca, cotis } = totauxPourAnnee(recettesValidees, comptees, annee, assujettiTva, paiements, modeComptable, parts, recettesFacturees, recettesDeCaisse, ecrituresLibres)
      if (VERSION_DES_REPERES_PREVUE) {
        // Le repère calculé remplace le chiffre d'affaires et les cotisations du repère lu de l'année, jamais son bénéfice
        // déclaré ; changé depuis, il se refuse et se relit.
        const refus = await enregistrerRepereAnnuel(dossierId, {
          annee, chiffre_affaires: ca || null, total_cotisations_sociales: cotis || null, source: 'calculee',
        }, repereLu(references, annee))
        if (refus) setError(refus.message)
        if (!refus || refus.changee) await load()
        return
      }
      const { error: upsertError } = await supabase.from('references_annuelles').upsert(
        {
          dossier_id: dossierId,
          annee,
          chiffre_affaires: ca || null,
          total_cotisations_sociales: cotis || null,
          source: 'calculee',
        },
        { onConflict: 'dossier_id,annee' },
      )
      if (upsertError) throw upsertError
      load()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      ecritureDesReperes.current = false
      setCalculating(false)
    }
  }

  // LES DEUX RETRAITS PASSENT LE VERROU DES REPÈRES (relecture adverse du 12/12/2026) : ils écrivent les mêmes tables, et un second
  // clic du même rendu envoyait une seconde suppression, qui, ne trouvant plus la ligne, faisait dire « n’a pas pu être retiré »
  // d'un repère parti. Le verrou se prend après la confirmation (une confirmation refusée ne retient rien) et se relâche après la
  // relecture. La confirmation nomme ce qui part.
  async function supprimerReference(r: ReferenceAnnuelle) {
    if (ecritureDesReperes.current) return
    if (!window.confirm(`Retirer le repère annuel de ${r.annee} ? Son chiffre d’affaires, ses cotisations et son bénéfice déclaré ne serviront plus de comparaison à la projection.`)) return
    ecritureDesReperes.current = true
    setError(null)
    try {
      // Refusé, le retrait se DIT : la relecture remet le repère dans la liste, et sans un mot on le croirait parti.
      const { data: retire, error: erreurDuRetrait } = await supabase.from('references_annuelles').delete().eq('id', r.id).select('id').maybeSingle()
      const erreurRetrait = erreurDuRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      setError(erreurRetrait ? finDePhrase(echecDuGeste(`Le repère annuel n’a pas pu être retiré`, erreurRetrait, 'refus de la base')) : null)
      await load()
    } catch (err) {
      setError(finDePhrase(echecDuGeste(`Le repère annuel n’a pas pu être retiré`, err, 'refus de la base')))
    } finally {
      ecritureDesReperes.current = false
    }
  }

  async function calculerPostesDepuisAppli() {
    const annee = parseInt(anneeACalculer, 10)
    if (!annee || lectureIncomplete || ecrituresDuDetail === null || paiementsDeLaCaisse === null) return
    // La part personnelle des pièces (conception 64) : sans la colonne, le drapeau levé, le repère déduirait une dépense personnelle.
    const partsPersonnelles = partsPersonnellesPourLesMoteurs(piecesValidees)
    if (partsPersonnelles === null) {
      setError(MOTIF_DES_PARTS_PERSONNELLES)
      return
    }
    if (ecritureDesReperes.current) return
    ecritureDesReperes.current = true
    setCalculatingPostes(true)
    setError(null)
    try {
      const totaux = chargesParPostePourAnnee(
        piecesValidees, categories, immobilisationPieceIds, annee, assujettiTva, paiements, modeComptable, parts, plan, ecrituresDuDetail, partsPersonnelles,
      )
      if (totaux.size === 0) {
        setError("Aucune pièce ni aucun mouvement affecté avec un poste 2035 renseigné pour cette année — complétez d'abord les postes manquants dans l'onglet Clôture.")
        return
      }
      if (VERSION_DES_REPERES_PREVUE) {
        // Poste par poste, chacun contre la ligne lue de son poste ; le premier refus arrête la suite, ce qui est écrit le
        // reste et se dit, puis le détail se relit.
        const issue = await enregistrerPostesCalcules(dossierId, annee, totaux, referencesPostes)
        setError(phraseDesPostesRefuses(issue, totaux.size))
        await load()
        return
      }
      for (const [poste, montant] of totaux) {
        const { error: upsertError } = await supabase.from('references_postes_annuels').upsert(
          { dossier_id: dossierId, annee, poste, montant },
          { onConflict: 'dossier_id,annee,poste' },
        )
        if (upsertError) throw upsertError
      }
      load()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      ecritureDesReperes.current = false
      setCalculatingPostes(false)
    }
  }

  async function enregistrerPoste(e: FormEvent) {
    e.preventDefault()
    if (!libellePoste.trim() || !montantPoste) return
    const refusDuMontant = refusDesSaisies([['Montant', montantPoste, MONTANT_SIGNE]])
    if (refusDuMontant) { setError(refusDuMontant); return }
    if (ecritureDesReperes.current) return
    ecritureDesReperes.current = true
    setSavingPoste(true)
    setError(null)
    try {
      if (VERSION_DES_REPERES_PREVUE) {
        // Le poste de l'année au même libellé, s'il est parmi ceux que l'onglet a lus, se modifie en retenant sa version ;
        // sinon il s'insère. Refusé parce qu'il a changé depuis, le détail se relit, et la saisie reste.
        const annee = parseInt(anneePoste, 10)
        const poste = libellePoste.trim()
        const refus = await enregistrerPosteAnnuel(dossierId, { annee, poste, montant: nombreSaisi(montantPoste, MONTANT_SIGNE) as number }, posteLu(referencesPostes, annee, poste))
        if (refus) {
          setError(refus.message)
          if (refus.changee) await load()
          return
        }
        setLibellePoste('')
        setMontantPoste('')
        await load()
        return
      }
      const { error: upsertError } = await supabase.from('references_postes_annuels').upsert(
        {
          dossier_id: dossierId,
          annee: parseInt(anneePoste, 10),
          poste: libellePoste.trim(),
          montant: nombreSaisi(montantPoste, MONTANT_SIGNE) as number,
        },
        { onConflict: 'dossier_id,annee,poste' },
      )
      if (upsertError) throw upsertError
      setLibellePoste('')
      setMontantPoste('')
      load()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      ecritureDesReperes.current = false
      setSavingPoste(false)
    }
  }

  async function supprimerPoste(r: ReferencePosteAnnuel) {
    if (ecritureDesReperes.current) return
    if (!window.confirm(`Retirer le poste « ${r.poste} » de ${r.annee} (${formatMoney(r.montant)}) ? Il ne comptera plus dans le détail par poste de cette année.`)) return
    ecritureDesReperes.current = true
    setError(null)
    try {
      const { data: retire, error: erreurDuRetrait } = await supabase.from('references_postes_annuels').delete().eq('id', r.id).select('id').maybeSingle()
      const erreurRetrait = erreurDuRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      setError(erreurRetrait ? finDePhrase(echecDuGeste(`Le poste n’a pas pu être retiré`, erreurRetrait, 'refus de la base')) : null)
      await load()
    } catch (err) {
      setError(finDePhrase(echecDuGeste(`Le poste n’a pas pu être retiré`, err, 'refus de la base')))
    } finally {
      ecritureDesReperes.current = false
    }
  }

  // Les ventes facturées font partie de la lecture : avant leur retour, l'onglet attend.
  // PARTNDM-Q4 (B) : les pièces que leur part personnelle écarte de tout calcul, dites sous le détail par poste.
  const partsNonPartagees = phraseDesPartsNonPartagees(piecesValidees, partsPersonnellesPourLesMoteurs(piecesValidees), assujettiTva)
  if (loading || lectureVentesDuDossier === null || etatDeLaCaisse.etat === 'en_attente') return <p className="muted">Chargement…</p>

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les recettes et dépenses validées"
        motif={lectureIncomplete}
        consequence={
          'L’estimation ci-dessous porte donc sur une partie du dossier : une assiette de ' +
          'cotisations sous-évaluée a exactement l’air d’une bonne nouvelle.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les ventes facturées du dossier"
        motif={ventesIncompletes}
        consequence={
          'La projection et le calcul du chiffre d’affaires d’un repère sont suspendus : sans elles, une assiette de ' +
          'cotisations sous-évaluée aurait l’air d’une bonne nouvelle. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="La caisse du dossier"
        accord="lue"
        motif={caisseIncomplete}
        consequence={
          'La projection et le calcul du chiffre d’affaires d’un repère sont suspendus : sans elle, une recette en espèces ' +
          'manquerait, et une assiette de cotisations sous-évaluée aurait l’air d’une bonne nouvelle. Rechargez la page.'
        }
      />
      {/* Les sources des écritures relisent les mêmes tables : quand les ventes facturées manquent déjà, leur bandeau suffit. */}
      <BandeauLecturePartielle
        quoi="Les écritures des ventes facturées du dossier"
        motif={ventesIncompletes === null ? ecrituresIncompletes : null}
        consequence={
          'Le calcul du détail par poste est suspendu : sans elles, il oublierait les frais que la banque retient sur les ' +
          'encaissements des factures. Rechargez la page.'
        }
      />

      <div className="brouillon-banner">
        <strong>Estimation indicative</strong> — une projection pour anticiper, pas un calcul officiel de
        régularisation URSSAF ni un substitut à l'avis de l'expert-comptable. Limitée aux charges
        sociales : pour l'impôt sur le revenu, le simulateur des impôts reste plus fiable (il connaît le
        foyer fiscal entier, que ce dossier ne voit jamais).
      </div>

      {projection === null ? (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Projection</h3>
          {/* CE qui la suspend, et lui seul (relecture adverse du 12/12/2026) : la carte disait les ventes facturées « pas lues
              en entier » sur une caisse lue en partie, ou sur des écritures de l'expert-comptable illisibles ou pas encore revenues. */}
          <p className="muted" style={{ marginBottom: 0 }}>
            {ventesIncompletes !== null
              ? 'La projection attend les ventes facturées du dossier, qui n’ont pas pu être lues en entier.'
              : caisseIncomplete !== null
                ? 'La projection attend la caisse du dossier, qui n’a pas pu être lue en entier.'
                : libresIncompletes !== null
                  ? `La projection est suspendue : ${finDePhrase(libresIncompletes)}`
                  : 'La projection attend la lecture des écritures de l’expert-comptable.'}
          </p>
        </div>
      ) : suspensionDuReleve !== null || attendLeReleve !== null ? (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Projection {projection.annee}</h3>
          <p className="muted" data-testid="projection-attend-le-releve" style={{ marginBottom: 0 }}>
            {suspensionDuReleve ?? (attendLeReleve === null ? null : phraseDeLAttenteAuCabinet(attendLeReleve))}
          </p>
        </div>
      ) : (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Projection {projection.annee}</h3>
          {sansReleveControle && <p className="muted" data-testid="projection-sans-releve-controle">{PROJECTION_SANS_RELEVE_CONTROLE}</p>}
          {attente !== null && attente.comptesSansReleve.length > 0 && (
            <p className="muted" data-testid="projection-comptes-sans-releve">{phraseDesComptesSansReleveAuCabinet(attente.comptesSansReleve)}</p>
          )}
          <p className="muted" style={{ marginTop: -8 }} data-testid="projection-periode">
            {/* SIM-MOIS-Q1 (A) : la borne posée, la phrase dit jusqu'à quel jour la projection compte. */}
            {projection.couvertJusquAu !== null
              ? phraseDeLaBorneAuCabinet(projection.annee, projection.couvertJusquAu, projection.moisEcoules, projection.caProjete !== null)
              : projection.caProjete === null
                ? "Moins d'un mois écoulé depuis le 1er janvier : la projection attend la fin janvier — ramener "
                  + 'quelques jours à douze mois ferait bouger le chiffre à chaque pièce saisie.'
                : `D'après les ${projection.moisEcoules.toFixed(1).replace('.', ',')} mois écoulés cette année, `
                  + 'ramenés à 12 mois — une règle simple, pas une prévision fine.'}
          </p>
          {/* Rien de l'année n'est encore compté — ni recette, ni cotisation : quatre « 0,00 € », dont un chiffre d'affaires et des
              cotisations PROJETÉS, se lisaient comme une estimation d'un dossier où rien n'est encore entré (relecture du dossier
              neuf, 18/12/2026). Le zéro reste vrai et reste affiché ; la phrase dit d'où viendront les chiffres. */}
          {projection.ca === 0 && projection.cotis === 0 && (
            <p className="muted" data-projection-vide>
              Aucune recette ni aucune cotisation de {projection.annee} n’est encore comptée dans le dossier : la projection se remplira
              avec les recettes du relevé importé (onglet Banque), les pièces de vente validées et les échéances de l’onglet Cotisations.
            </p>
          )}
          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            <div>
              {/* En engagement, la facture fait le chiffre d'affaires, encaissée ou non : « encaissé » y
                  serait faux (lib/rattachement.ts). */}
              <span className="muted" style={{ display: 'block' }}>{modeComptable === 'engagement' ? 'CA facturé à date' : `CA encaissé ${aLaDateDeLaBorne(projection.annee, projection.couvertJusquAu)}`}</span>
              <strong>{formatMoney(projection.ca)}</strong>
            </div>
            <div>
              <span className="muted" style={{ display: 'block' }}>CA projeté sur l'année</span>
              <strong>{projection.caProjete === null ? '—' : formatMoney(projection.caProjete)}</strong>
              {projection.caProjete !== null && referenceN1?.chiffre_affaires != null && (
                <span className="muted" style={{ marginLeft: 8 }}>({ecartPct(projection.caProjete, referenceN1.chiffre_affaires)} vs {projection.annee - 1})</span>
              )}
            </div>
            <div>
              <span className="muted" style={{ display: 'block' }}>Cotisations appelées {aLaDateDeLaBorne(projection.annee, projection.couvertJusquAu)}</span>
              <strong>{formatMoney(projection.cotis)}</strong>
              {/* EL4-Q1 : ce total mêle l'échéancier et les écritures libres de l'expert sous le poste des cotisations ; leur
                  part se dit, seulement quand le module la rend (non nulle). */}
              {projection.cotisDontEcrituresLibres !== undefined && (
                <span className="muted" style={{ display: 'block' }}>
                  dont {formatMoney(projection.cotisDontEcrituresLibres)} par une écriture de l’expert-comptable
                </span>
              )}
            </div>
            <div>
              <span className="muted" style={{ display: 'block' }}>Cotisations projetées sur l'année</span>
              <strong>{projection.cotisationsProjetees === null ? '—' : formatMoney(projection.cotisationsProjetees)}</strong>
              {projection.cotisationsProjetees !== null && referenceN1?.total_cotisations_sociales != null && (
                <span className="muted" style={{ marginLeft: 8 }}>({ecartPct(projection.cotisationsProjetees, referenceN1.total_cotisations_sociales)} vs {projection.annee - 1})</span>
              )}
            </div>
          </div>
          {/* Celles du dossier, tous exercices : le module ne date pas une facture qu'il écarte. Une ligne, seulement quand il y
              en a. */}
          {ventesFacturees !== null && ventesFacturees.ecartees.length > 0 && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Ventes facturées que l’estimation ne compte pas ({ventesFacturees.ecartees.length}) :{' '}
              {ventesFacturees.ecartees.map((v) => `${v.numero ?? 'sans numéro'} (${v.tiers}) — ${v.detail}`).join(' ; ')}.
            </p>
          )}
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Repères annuels</h3>
        <p className="muted" style={{ marginTop: -8 }}>
          Un repère annuel sert de comparaison à la projection ci-dessus. Calculez-le depuis les données déjà dans ce
          dossier si l'année y est en entier, ou saisissez les chiffres de la 2035 réellement déposée si ce
          dossier n'a pas (encore) cette année-là.
        </p>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', marginBottom: 16, flexWrap: 'wrap' }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="anneeCalc">Année à calculer depuis ce dossier</label>
            <input id="anneeCalc" type="number" style={{ width: 100 }} value={anneeACalculer} onChange={(e) => setAnneeACalculer(e.target.value)} />
          </div>
          <button
            className="btn btn-outline btn-sm" onClick={calculerDepuisAppli}
            disabled={calculating || calculDuCaSuspendu !== null || recettesFacturees === null || recettesDeCaisse === null || ecrituresLibres === null}
          >
            {calculating ? 'Calcul…' : 'Calculer CA + cotisations'}
          </button>
          <button
            className="btn btn-outline btn-sm" disabled={calculatingPostes || lectureIncomplete !== null || ecrituresDuDetail === null || paiementsDeLaCaisse === null}
            aria-busy={detailEnAttente || undefined} onClick={calculerPostesDepuisAppli}
          >
            {calculatingPostes ? 'Calcul…' : 'Calculer le détail par poste'}
          </button>
        </div>
        {lectureIncomplete && (
          <p className="error-text" style={{ marginTop: -8 }}>
            Calcul suspendu : une lecture est incomplète ({lectureIncomplete}). Un repère calculé sur une
            partie du dossier serait enregistré trop bas. Rechargez la page — la saisie à la main reste
            possible ci-dessous.
          </p>
        )}
        {lectureIncomplete === null && ventesIncompletes !== null && (
          <p className="error-text" style={{ marginTop: -8 }}>
            Calcul du chiffre d’affaires suspendu : les ventes facturées du dossier n’ont pas pu être lues en entier
            ({ventesIncompletes}). Un repère calculé sans elles serait enregistré trop bas. Rechargez la page — la saisie à la
            main reste possible ci-dessous.
          </p>
        )}
        {lectureIncomplete === null && ventesIncompletes === null && caisseIncomplete !== null && (
          <p className="error-text" style={{ marginTop: -8 }}>
            Calcul du chiffre d’affaires suspendu : la caisse du dossier n’a pas pu être lue en entier ({caisseIncomplete}). Un
            repère calculé sans ses recettes en espèces serait enregistré trop bas. Rechargez la page — la saisie à la main
            reste possible ci-dessous.
          </p>
        )}
        {lectureIncomplete === null && ventesIncompletes === null && caisseIncomplete === null && libresIncompletes !== null && (
          <p className="error-text" style={{ marginTop: -8 }}>
            Calcul du chiffre d’affaires suspendu : {libresIncompletes}. Un repère calculé sans les recettes que
            l’expert-comptable compte serait faux. Rechargez la page — la saisie à la main reste possible ci-dessous.
          </p>
        )}
        {lectureIncomplete === null && ecrituresIncompletes !== null && (
          <p className="error-text" style={{ marginTop: -8 }}>
            Calcul du détail par poste suspendu : les écritures des ventes facturées du dossier ne se lisent pas en entier
            ({ecrituresIncompletes}). Un détail calculé sans elles oublierait les frais que la banque retient sur leurs
            encaissements. Rechargez la page — la saisie à la main reste possible ci-dessous.
          </p>
        )}
        {calculDuCaSuspendu === null && avisDesMoisNonRecus !== null && (
          <p className="muted" style={{ marginTop: -8 }} data-testid="mois-non-recus-du-repere">{avisDesMoisNonRecus}</p>
        )}
        {lectureIncomplete === null && fraisSansPoste.length > 0 && (
          <div style={{ marginTop: -8, marginBottom: 16 }}>
            <FraisSansPosteNonComptes frais={fraisSansPoste} quoi="le détail par poste" />
          </div>
        )}
        {lectureIncomplete === null && partsNonPartagees !== null && (
          <p className="muted" style={{ marginTop: -8 }}>{partsNonPartagees}</p>
        )}

        <div className="field" style={{ marginBottom: 16 }}>
          <label htmlFor="lecture2035">Importer depuis une ancienne 2035 (PDF)</label>
          <input id="lecture2035" type="file" accept=".pdf" disabled={lecture2035Loading} onChange={importerDepuis2035} />
          <span className="muted">
            Préremplit le CA et les cotisations ci-dessous — l'extraction sur ce type de formulaire est
            moins fiable que sur une facture (grille administrative dense) : vérifiez toujours contre le
            document avant d'enregistrer.
          </span>
        </div>
        {lecture2035Loading && <p className="muted" style={{ marginTop: -8 }}>Lecture en cours…</p>}
        {lecture2035Error && <p className="error-text" style={{ marginTop: -8 }}>{lecture2035Error}</p>}
        {lecture2035Diag && lecture2035Diag.length > 0 && (
          <details style={{ marginTop: -8, marginBottom: 16 }}>
            <summary className="muted" style={{ cursor: 'pointer' }}>Diagnostic CA/cotisations (temporaire) — cliquez pour copier</summary>
            <pre style={{ fontSize: '0.75rem', background: 'var(--color-bg)', padding: 8, borderRadius: 8, overflowX: 'auto', userSelect: 'all' }}>
              {lecture2035Diag.join('\n')}
            </pre>
          </details>
        )}
        {diagResultat && diagResultat.length > 0 && (
          <details style={{ marginTop: -8, marginBottom: 16 }}>
            <summary className="muted" style={{ cursor: 'pointer' }}>
              Diagnostic bénéfice (temporaire, pas encore préremplissable) — cliquez pour copier
            </summary>
            <pre style={{ fontSize: '0.75rem', background: 'var(--color-bg)', padding: 8, borderRadius: 8, overflowX: 'auto', userSelect: 'all' }}>
              {diagResultat.join('\n')}
            </pre>
          </details>
        )}

        <form onSubmit={enregistrerReference}>
          <div className="field-row aligne-bas">
            <div className="field">
              <label htmlFor="annee">Année (saisie manuelle, ex. depuis la 2035)</label>
              <input id="annee" type="number" required value={anneeSaisie} onChange={(e) => setAnneeSaisie(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="caSaisi">Chiffre d'affaires</label>
              <ChampNombre id="caSaisi" regles={MONTANT_SIGNE} value={caSaisi} onChange={(e) => setCaSaisi(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cotisSaisies">Total cotisations sociales</label>
              <ChampNombre id="cotisSaisies" regles={MONTANT_SIGNE} value={cotisationsSaisies} onChange={(e) => setCotisationsSaisies(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="resultatSaisi">Bénéfice déclaré (2035)</label>
              <ChampNombre id="resultatSaisi" regles={MONTANT_SIGNE} value={resultatSaisi} onChange={(e) => setResultatSaisi(e.target.value)} />
            </div>
          </div>
          <p className="muted" style={{ marginTop: -8 }}>
            « Bénéfice déclaré » : uniquement le chiffre déjà officiellement déclaré sur une 2035 réelle —
            jamais calculé par l'application, à saisir à la main pour l'instant (le préremplissage depuis une ancienne
            2035 n'est pas encore fiable sur ce champ : son diagnostic paraît sous l'import, après la lecture du PDF).
          </p>
          {error && <p className="error-text">{error}</p>}
          <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer ce repère'}
          </button>
        </form>
      </div>

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : la source du repère et son bouton « Retirer » passaient derrière
          un défilement latéral que rien n'annonce — sur téléphone, et volet de droite ouvert dans le panneau central.
          `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {references.length === 0 ? (
          <div className="empty-state">
            {referencesIncompletes ? "Les repères annuels n'ont pas pu être lus." : "Aucun repère annuel enregistré pour l'instant."}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <th>Année</th>
                  <th>Chiffre d'affaires</th>
                  <th>Cotisations sociales</th>
                  <th>Bénéfice déclaré</th>
                  <th>Source</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {references.map((r) => (
                  <tr key={r.id}>
                    <td data-libelle="Année">{r.annee}</td>
                    <td data-libelle="Chiffre d'affaires">{r.chiffre_affaires != null ? formatMoney(r.chiffre_affaires) : '—'}</td>
                    <td data-libelle="Cotisations sociales">{r.total_cotisations_sociales != null ? formatMoney(r.total_cotisations_sociales) : '—'}</td>
                    <td data-libelle="Bénéfice déclaré">{r.resultat_net != null ? formatMoney(r.resultat_net) : '—'}</td>
                    <td data-libelle="Source">
                      <span className={`badge ${r.source === 'calculee' ? 'badge-ok' : 'badge-neutral'}`}>
                        {r.source === 'calculee' ? 'Calculée' : 'Saisie manuelle'}
                      </span>
                    </td>
                    <td className="td-boutons" onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-danger btn-sm" onClick={() => supprimerReference(r)}>Retirer</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 20, marginTop: 20 }}>
        <h3 style={{ marginTop: 0 }}>Détail par poste (autres charges)</h3>
        <p className="muted" style={{ marginTop: -8 }}>
          Achats, loyer, assurance... — le bouton "Calculer le détail par poste" ci-dessus reprend le
          regroupement par poste 2035 de l'onglet Clôture pour l'année choisie. Sans cette année dans le
          dossier, ajoutez les postes à la main depuis la 2035 réelle — pas de lecture automatique ligne
          par ligne pour l'instant, trop de postes à vérifier un par un.
        </p>

        <form onSubmit={enregistrerPoste}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="anneePoste">Année</label>
              <input id="anneePoste" type="number" required style={{ width: 100 }} value={anneePoste} onChange={(e) => setAnneePoste(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="libellePoste">Poste</label>
              <input id="libellePoste" placeholder="ex. Achats, Loyer, Assurance..." required value={libellePoste} onChange={(e) => setLibellePoste(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="montantPoste">Montant</label>
              <ChampNombre id="montantPoste" regles={MONTANT_SIGNE} required value={montantPoste} onChange={(e) => setMontantPoste(e.target.value)} />
            </div>
          </div>
          <button className="btn btn-primary btn-sm" type="submit" disabled={savingPoste}>
            {savingPoste ? 'Enregistrement…' : 'Ajouter ce poste'}
          </button>
        </form>
      </div>

      <div className="card table-scroll" style={{ padding: 0 }}>
        {referencesPostes.length === 0 ? (
          <div className="empty-state">
            {postesIncomplets ? "Le détail par poste n'a pas pu être lu." : "Aucun détail par poste enregistré pour l'instant."}
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Année</th>
                <th>Poste</th>
                <th>Montant</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {referencesPostes.map((r) => (
                <tr key={r.id}>
                  <td>{r.annee}</td>
                  <td>{r.poste}</td>
                  <td>{formatMoney(r.montant)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-danger btn-sm" onClick={() => supprimerPoste(r)}>Retirer</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
