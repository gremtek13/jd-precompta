import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import ChampNombre from '../../components/ChampNombre'
import { ENTIER_POSITIF, MONTANT_POSITIF, MONTANT_SIGNE, TAUX_AU_CENTIEME, TAUX_SIGNE, nombreAffichable, nombreEnSaisie, nombreSaisi, refusDesSaisies } from '../../lib/saisieDecimale'
import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import { useEcrituresLibres } from '../../lib/useEcrituresLibres'
import { ecrituresLibresPourLesMoteurs, motifDesEcrituresLibres } from '../../lib/ecrituresLibresVue'
import type { EcrituresLibresDesExports } from '../../lib/ecrituresLibresDesExports'
import { banqueDesLecteurs } from '../../lib/banqueDuMouvement'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { colonnesRetenues } from '../../lib/versionTenueParLaBase'
import { lireTout } from '../../lib/lectureComplete'
import { echecDuGeste, messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { motifDeLaLecture } from '../../lib/motifAuClient'
import { ajouterMois, anneeDe, aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { useDateDuJourProposee, useJourDeParis } from '../../lib/jourDeParis'
import { capitalRestantDu, empruntActif, genererEcheancier, type Emprunt } from '../../lib/emprunts'
import { calculerSituationIntermediaire, moisEcoulesDeLAnnee } from '../../lib/situationIntermediaire'
import { SITUATIONS_PUBLIEES_EXPORTEES } from '../../lib/situationsPubliees'
import SituationsPubliees from './SituationsPubliees'
import { PREVISIONS_PUBLIEES_PREVUES } from '../../lib/previsionsPubliees'
import PrevisionsPubliees from './PrevisionsPubliees'
import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { partsDuReleve, type PartDuReleve } from '../../lib/partsDuReleve'
import { calculerPlanTresorerie, dateDuDepart, echeancesCotisations, echeancesEmprunts, reserveSurMoyenne, reserveSurSolde, soldeBanqueADate, type EcheanceConnue, type OuvertureBanque } from '../../lib/planTresorerie'
import { ouvertureBanque } from '../../lib/aNouveaux'
import { calculerRatiosBancaires } from '../../lib/ratiosBancaires'
import { calculerPrevisionnel, type PrevisionnelBancaire } from '../../lib/previsionnel'
import { echeancesOccupees, idsDeblocagesEmprunt } from '../../lib/echeanceEmprunt'
import { idsMouvementsSurUnCompteDeBilan } from '../../lib/compteDeBilan'
import { idsRemboursementsTva } from '../../lib/liquidationTva'
import { paiementsDesPieces, type PaiementsDesPieces } from '../../lib/rattachement'
import { cotisationsComptees, type CotisationComptee } from '../../lib/cotisationRapprochee'
import { lectureDuDossier, lireLesVentesFacturees, type LectureVentesFacturees } from '../../lib/ventesFactureesLecture'
import type { VentesFacturees } from '../../lib/ventesFacturees'
import type { SituationIntermediaire } from '../../lib/situationIntermediaire'
import type { EcrituresDesVentesDeLa2035 } from '../../lib/declaration2035'
import { ecrituresDesVentesPourLa2035 } from '../../lib/ecrituresVentesFactureesEcran'
import { lireLesSourcesDesEcrituresDeVente, type LectureSourcesDesEcrituresDeVente } from '../../lib/ecrituresVentesFactureesLecture'
import type { PlanComptable } from '../../lib/planComptable'
import { lireLaCaisse, type LectureDeLaCaisse } from '../../lib/caisseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import {
  libelleDeLaRecette, lignesDeLaCaissePourLePlan, motifDeLaCaisse, recettesDeCaisseDuDossier, recettesPourLesMoteurs, type RecettesDeCaisse,
} from '../../lib/recettesDeCaisse'
import type {
  ANouveau, Categorie, CotisationDeclaree, Immobilisation, LigneBancaire, ModeComptable, Piece, ReglementGroupe, VentilationBancaire,
} from '../../lib/types'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import FraisSansPosteNonComptes from '../../components/FraisSansPosteNonComptes'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { VERSION_DES_REPERES_PREVUE, enregistrerPrevisionnel } from '../../lib/versionDesReperes'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { partsPersonnellesPourLesMoteurs, type PartsPersonnelles } from '../../lib/partsPersonnellesDesMoteurs'
import { phraseDesInteretsDUnLocalEnConstruction } from '../../lib/interetsDUnLocalEnConstruction'

// `ligne_bancaire_id` : le mouvement du relevé dont l'écriture est la contrepartie — de quoi reconnaître
// celles d'un DÉBLOCAGE d'emprunt, que le solde compte et la moyenne des encaissements non.
// `compte_bancaire_ajoute_id` et `ouverture_compte_bancaire_id` : le solde d'ouverture d'un compte ajouté (la n° 69) et l'ouverture
// éclatée d'un compte au 512 propre (MCB5g), lus pour les écarter du seul rythme ; absents (une ligne de la caisse), ils valent nul.
// `ecriture_libre_id` : une écriture de l'expert-comptable passée au compte de banque (EL2), écartée du rythme de même (R1-libre).
interface LigneBanque {
  date: string; sens: 'debit' | 'credit'; montant: number; ligne_bancaire_id: string | null; piece_id: string | null
  compte_bancaire_ajoute_id?: string | null; ouverture_compte_bancaire_id?: string | null; ecriture_libre_id?: string | null
}

// Première brique du "dossier bancaire automatisé" — l'échéancier des emprunts (voir lib/emprunts.ts),
// avec quelques ratios simples qui ne demandent pas de résoudre au préalable la question, plus large,
// d'un bilan complet par régime (BNC/société) : trésorerie et capacité de remboursement se calculent
// pareil dans les deux cas à partir du compte banque et des mensualités. La balance complète (tous
// comptes) reste dans l'onglet Statistiques plutôt que dupliquée ici — la situation intermédiaire
// ci-dessous s'en distingue : un état "à ce jour" regroupé par poste 2035 (comme Clôture), pas un
// tableau brut par compte.
// `modeComptable` : en engagement, la situation intermédiaire, les ratios et le prévisionnel comptent
// une pièce à la date de sa FACTURE, et non de son paiement (lib/rattachement.ts, `rattachements`).
// `plan` et `ventesParLesFactures` (ligne 28.65, chantier EC-Q3) : pour un dossier qui a basculé, les trois états comptent les
// frais d'un mouvement d'encaissements comme la 2035, au compte des services bancaires du plan — obligatoires, sans valeur
// par défaut, comme pour Clôture.
export default function FinancementTab({ dossierId, assujettiTva, modeComptable, plan, ventesParLesFactures }: {
  dossierId: string; assujettiTva: boolean; modeComptable: ModeComptable; plan: PlanComptable; ventesParLesFactures: boolean
}) {
  // Les banques du dossier (MCB5) : la composition des ventes facturées écrit la jambe de banque au 512 du mouvement.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, plan)
  const [emprunts, setEmprunts] = useState<Emprunt[]>([])
  // LE VIDE EST UNE AFFIRMATION (relecture adverse du 12/12/2026) : une lecture des emprunts refusée ou partielle disait « Aucun
  // emprunt enregistré » et « 0,00 € » de mensualités et de capital restant dû, sur le document qu'on présente à une banque, sous
  // un bandeau commun aux neuf lectures. Non nul, le motif : la liste le dit, les tuiles disent « — ». De même la trésorerie, sur
  // des écritures de banque lues en partie.
  const [empruntsIncomplets, setEmpruntsIncomplets] = useState<string | null>(null)
  const [banqueIncomplete, setBanqueIncomplete] = useState<string | null>(null)
  // Le motif d'une lecture partielle des mouvements RAPPROCHÉS (relecture adverse du 01/01/2027, financement#2) : l'échéancier
  // n'affirme alors pas « aucune échéance rapprochée », et la fiche d'un emprunt ne laisse pas changer sa durée sur une liste
  // qui tait peut-être une échéance payée — la base ne confronte pas `duree_mois` aux mouvements.
  const [rapprochementsIncomplets, setRapprochementsIncomplets] = useState<string | null>(null)
  // UN EMPRUNT PARTI SANS RÉPONSE (connexion coupée) : la fenêtre se ferme, la liste se relit, et l'onglet dit que l'emprunt est
  // peut-être enregistré — rouverte sur sa saisie, la fenêtre aurait laissé renvoyer une création que la base ne dédoublonne pas.
  const [avisDesEmprunts, setAvisDesEmprunts] = useState<string | null>(null)
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [piecesValidees, setPiecesValidees] = useState<Piece[]>([])
  const [categories, setCategories] = useState<Categorie[]>([])
  const [immobilisations, setImmobilisations] = useState<Immobilisation[]>([])
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  const [lignesBanque, setLignesBanque] = useState<LigneBanque[]>([])
  // Les mouvements RAPPROCHÉS d'une pièce, qui la datent (voir lib/rattachement.ts) — à ne pas
  // confondre avec `lignesBanque`, les écritures du compte 512 dont sort la trésorerie.
  const [mouvementsRapproches, setMouvementsRapproches] = useState<LigneBancaire[]>([])
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts) : chacune date sa pièce.
  const [reglements, setReglements] = useState<ReglementGroupe[]>([])
  // Les parts des mouvements ventilés sur plusieurs comptes (lib/ventilationBanque.ts), que la situation
  // intermédiaire, les ratios et le prévisionnel comptent comme la 2035.
  const [ventilations, setVentilations] = useState<VentilationBancaire[]>([])
  // Le solde de la banque à l'ouverture d'un dossier repris d'un autre logiciel (voir
  // lib/aNouveaux.ts) : sans lui, la trésorerie part de zéro à la première écriture.
  const [ouverture, setOuverture] = useState<OuvertureBanque | null>(null)
  // À part de `lectureIncomplete` : une ouverture lue à moitié fausse la trésorerie, et elle seule —
  // le préremplissage du prévisionnel, que l'autre drapeau suspend, ne la lit pas.
  const [ouvertureIncomplete, setOuvertureIncomplete] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Emprunt | 'new' | null>(null)
  const [echeancierDe, setEcheancierDe] = useState<Emprunt | null>(null)
  const [situationOuverte, setSituationOuverte] = useState(false)
  const [tresorerieOuverte, setTresorerieOuverte] = useState(false)
  const [dettesOuvertes, setDettesOuvertes] = useState(false)
  const [previsionnel, setPrevisionnel] = useState<PrevisionnelBancaire | null>(null)
  // Non nul = on ne SAIT PAS s'il existe un prévisionnel enregistré. Distinct de « il n'y en a
  // pas » : l'enregistrement est un upsert qui porte TOUS les champs (voir PrevisionnelModal).
  const [previsionnelIllisible, setPrevisionnelIllisible] = useState<string | null>(null)
  const [previsionnelOuvert, setPrevisionnelOuvert] = useState(false)
  // RETVERS-Q1, le drapeau levé : le prévisionnel changé depuis sa lecture n'est pas écrasé ; la fenêtre se ferme, il se relit, et
  // l'onglet le dit jusqu'à la prochaine ouverture — rouverte, la fenêtre part de ce que la base porte.
  const [avisDuPrevisionnel, setAvisDuPrevisionnel] = useState<string | null>(null)
  // LES VENTES FACTURÉES DU DOSSIER (ligne 28.6, chantier EC-Q3, étape VF3b3 ; lib/ventesFactureesLecture.ts), lues tout ou
  // rien avec le reste : une facture validée SOURCE de sa vente compte dans la situation intermédiaire, les ratios et le
  // préremplissage du prévisionnel, et son exemplaire ne compte plus. Nulles tant qu'elles ne sont pas revenues. Tant qu'elles
  // ne sont pas revenues ENTIÈRES, aucun chiffre de situation : une vente facturée qui manquerait aurait l'air d'une baisse
  // d'activité, sur le document qu'on présente à une banque.
  const [lectureVentes, setLectureVentes] = useState<LectureVentesFacturees | null>(null)
  // LES SOURCES DES ÉCRITURES DES VENTES FACTURÉES d'un dossier qui a basculé (lib/ecrituresVentesFactureesLecture.ts ; ligne
  // 28.65) : la situation en tire les frais d'un mouvement d'encaissements, par la composition même de l'onglet Écritures et
  // de la 2035. Lues tout ou rien avec le reste, gardées AVEC le dossier qui les a demandées, jamais lues pour un dossier qui
  // n'a pas basculé : tant qu'elles ne sont pas revenues entières pour ce dossier, aucun chiffre de situation — des frais
  // bancaires qui manqueraient flatteraient le résultat montré à une banque.
  const [lectureSourcesVentes, setLectureSourcesVentes] = useState<LectureSourcesDesEcrituresDeVente | null>(null)
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3a ; lib/caisseLecture.ts) : ses recettes en espèces comptent dans la situation,
  // les ratios et le préremplissage du prévisionnel comme dans la 2035, et dans le rythme des encaissements du plan de
  // trésorerie. Nulle tant qu'elle n'est pas revenue ; le drapeau baissé, rien n'est lu (la caisse absente, qui ne change
  // rien). Lue en partie : aucun de ces chiffres — une recette en espèces qui manquerait aurait l'air d'une baisse
  // d'activité, sur le document qu'on présente à une banque.
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisse | null>(null)
  // LA DERNIÈRE LECTURE DEMANDÉE ÉCRIT SEULE : celle d'un dossier quitté, ou celle d'avant un enregistrement, ne remplace
  // pas en arrivant après celle qui l'a suivie. Le numéro se prend avant la première attente.
  const derniereLecture = useRef(0)
  const suppressionEnCours = useRef(false)

  async function load() {
    const demande = ++derniereLecture.current
    setLoading(true)
    // Les comptes de la banque du dossier, au moment de la lecture (MCB5, quatrième partie) : le rôle drapeau baissé.
    const banque = banqueDesLecteurs(plan, banques)
    const [
      lectureEmprunts,
      lecturePieces,
      lectureCategories,
      lectureImmobilisations,
      lectureCotisations,
      lectureBanque,
      lectureANouveaux,
      lecturePaiements,
      { data: previsionnelData, error: previsionnelError },
      lectureVentilations,
      lectureReglements,
      ventesLues,
      sourcesLues,
      caisseLue,
    ] = await Promise.all([
      lireTout<Emprunt>((debut, fin) =>
        supabase.from('emprunts').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date_debut', { ascending: false }).order('id').range(debut, fin),
      ),
      // Lues par tranches (voir lib/lectureComplete.ts) : recettes et charges font la situation
      // intermédiaire, les ratios bancaires et le plan de trésorerie — trois chiffres qu'un banquier
      // regarde.
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
      ),
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
      ),
      lireTout<Immobilisation>((debut, fin) =>
        supabase.from('immobilisations').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<CotisationDeclaree>((debut, fin) =>
        supabase.from('cotisations_declarees').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Solde de trésorerie recalculé depuis le détail (pas juste l'agrégat "aujourd'hui") pour
      // pouvoir aussi répondre "à telle date" dans la situation intermédiaire ci-dessous — sur tout
      // l'historique du brouillon d'écritures, comme un relevé, pas borné à l'année en cours. Au compte de la banque DU PLAN
      // (ligne 43, conception § 2.4) : au compte par défaut, sous un plan qui la tient ailleurs, la requête ne rendrait rien.
      // Et au 512 propre de chaque compte bancaire (MCB5, quatrième partie) : la trésorerie est la somme des comptes. Des
      // comptes qui ne se savent pas : la lecture se dit incomplète (elle tairait un compte), sans requête.
      banque === null
        ? Promise.resolve({ lignes: [], complete: false, motif: banques.cas === 'retenu' ? banques.raison : 'comptes bancaires inconnus' })
        : lireTout<{ date: string; sens: string; montant: number; ligne_bancaire_id: string | null }>((debut, fin) => {
          const requete = supabase.from('ecritures_brouillon')
            .select('date, sens, montant, ligne_bancaire_id, piece_id, compte_bancaire_ajoute_id, ouverture_compte_bancaire_id, ecriture_libre_id', { count: 'exact' })
            .eq('dossier_id', dossierId)
          return (banque.size === 1 ? requete.eq('compte', plan.banque) : requete.in('compte', [...banque])).order('id').range(debut, fin)
        }),
      lireTout<ANouveau>((debut, fin) =>
        supabase.from('a_nouveaux').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
      ),
      // Les paiements qui DATENT les pièces de la situation intermédiaire, des ratios et du
      // préremplissage du prévisionnel : une pièce compte dans la période de son paiement, la règle de
      // la 2035. Et les mouvements AFFECTÉS à une catégorie sans justificatif (ligne 26.6), qui comptent
      // eux-mêmes — sans eux, l'état montré à une banque perdait les encaissements sans bordereau. Et
      // les mouvements qui PAIENT une échéance de cotisation, qui la datent comme dans la 2035.
      // Tronquée, cette lecture fausse les mêmes chiffres que les six autres, donc le même drapeau.
      lireTout<LigneBancaire>((debut, fin) =>
        supabase.from('lignes_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'rapprochee')
          .order('id').range(debut, fin),
      ),
      // QUATRIÈME COPIE DE « LECTURE → FORMULAIRE → UPSERT DE TOUS LES CHAMPS », par la porte que
      // le scanner ne regardait pas : une entrée de `Promise.all` s'écrit sans `await`. Les trois
      // premières (InformationsTab, ClientInformations, CabinetBrandingPage) sont corrigées depuis
      // le 21/09/2026 ; celle-ci jetait encore son erreur, donc une lecture refusée rendait
      // `previsionnel` nul — exactement l'écran d'un dossier qui n'a jamais rien enregistré, bouton
      // « Générer » compris — et le premier enregistrement écrasait les deux taux ET
      // `note_hypotheses`, du texte libre que personne ne relit donc que personne ne verrait partir.
      supabase.from('previsionnels_bancaires').select('*').eq('dossier_id', dossierId).maybeSingle(),
      // Les parts des mouvements VENTILÉS : elles vivent dans leur propre table, et comptent dans les
      // mêmes chiffres que les mouvements affectés — donc le même drapeau.
      lireTout<VentilationBancaire>((debut, fin) =>
        supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Les parts des virements qui règlent PLUSIEURS pièces : elles datent leurs pièces comme les
      // paiements ci-dessus, donc le même drapeau.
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
    ])
    if (demande !== derniereLecture.current) return
    setLectureVentes(ventesLues)
    setLectureSourcesVentes(sourcesLues)
    setLectureCaisse(caisseLue)
    setEmprunts(lectureEmprunts.lignes)
    setEmpruntsIncomplets(lectureEmprunts.complete ? null : (lectureEmprunts.motif ?? 'lecture incomplète'))
    setBanqueIncomplete(lectureBanque.complete ? null : (lectureBanque.motif ?? 'lecture incomplète'))
    setPiecesValidees(lecturePieces.lignes)
    setCategories(lectureCategories.lignes)
    setImmobilisations(lectureImmobilisations.lignes)
    setCotisations(lectureCotisations.lignes)
    setLignesBanque(lectureBanque.lignes as LigneBanque[])
    setMouvementsRapproches(lecturePaiements.lignes)
    setRapprochementsIncomplets(lecturePaiements.complete ? null : (lecturePaiements.motif ?? 'lecture incomplète'))
    setVentilations(lectureVentilations.lignes)
    setReglements(lectureReglements.lignes)
    setOuverture(banque === null ? null : ouvertureBanque(lectureANouveaux.lignes, banque))
    // La phrase d'abord, le message de la base entre parenthèses (PRAT3-Q1) : il ne la remplace plus.
    setPrevisionnelIllisible(previsionnelError ? `${motifDeLaLecture("Le prévisionnel enregistré n'a pas pu être lu", previsionnelError)}.` : null)
    setPrevisionnel((previsionnelData ?? null) as PrevisionnelBancaire | null)
    // Neuf lectures, un seul drapeau : l'écran n'a rien de plus utile à dire selon laquelle a
    // manqué, et chacune fausse les mêmes chiffres.
    setLectureIncomplete(
      [
        lectureEmprunts, lecturePieces, lectureCategories, lectureImmobilisations, lectureCotisations, lectureBanque,
        lecturePaiements, lectureVentilations, lectureReglements,
      ].find((l) => !l.complete)?.motif ?? null,
    )
    setOuvertureIncomplete(lectureANouveaux.motif)
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptes()
    setLoading(false)
  }
  // Un dossier qui bascule relit ses ventes facturées, et les sources de leurs écritures.
  useEffect(() => { load() }, [dossierId, ventesParLesFactures, plan, banques])

  // La lecture des ventes facturées de CE dossier, ou rien ; lue entière, ses ventes, sinon nulles et le motif.
  const lectureVentesDuDossier = lectureDuDossier(lectureVentes, dossierId)
  const ventesLues = lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.ventes : null
  // Et ce que les virements mixtes paient de leurs exemplaires (étape VF5h), lu avec elles : une pièce qu'un tel virement
  // paie se date par lui. Sans elles, aucune situation ne se calcule.
  const encaissees = lectureVentesDuDossier?.etat === 'lue' ? lectureVentesDuDossier.encaissees : []
  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (ligne 28.65) : ce que les trois états reçoivent des écritures des ventes
  // facturées, sur les lectures de CE dossier — la règle de Clôture (lib/ecrituresVentesFactureesEcran.ts,
  // `ecrituresDesVentesPourLa2035`). Un dossier basculé dont les sources ne sont pas revenues entières n'a pas de situation,
  // comme sans ses ventes facturées.
  const pourLaSituation = ventesLues === null ? null : ecrituresDesVentesPourLa2035({
    dossierId, ventesParLesFactures, facturesSources: ventesLues.sources, lecture: lectureSourcesVentes, mode: modeComptable, plan, banques,
  })
  const ecrituresDesVentes = pourLaSituation?.etat === 'pret' ? pourLaSituation.ecritures : null
  const ventesFacturees = ecrituresDesVentes === null ? null : ventesLues
  const ventesIncompletes = lectureVentesDuDossier?.etat === 'incomplete' ? lectureVentesDuDossier.motif
    : pourLaSituation?.etat === 'incomplete' ? pourLaSituation.motif : null
  // LES RECETTES DE CAISSE de CE dossier (étape C3a), résolues sur ses catégories : absentes, elles ne changent rien ; pas
  // encore revenues, les « Générer » attendent ; lues en partie, aucun chiffre qui les compte.
  const etatDeLaCaisse = recettesDeCaisseDuDossier(lectureCaisse, dossierId, categories, assujettiTva)
  const recettesDeCaisse = recettesPourLesMoteurs(etatDeLaCaisse)
  const caisseIncomplete = motifDeLaCaisse(etatDeLaCaisse)
  const caisseEnAttente = loading || etatDeLaCaisse.etat === 'en_attente'
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL5), que la situation compte comme la 2035 (conception 54, § 5.3) : le drapeau
  // baissé, l'absence, sans requête ; levées et pas encore revenues ou illisibles, aucun des trois états ne se calcule.
  const { lu: lectureDesLibres } = useEcrituresLibres(dossierId)
  const ecrituresLibres = ecrituresLibresPourLesMoteurs(lectureDesLibres, dossierId)
  // La part personnelle des pièces (conception 64) : nulle tant que la colonne n'est pas lue, le drapeau levé — rien ne se calcule.
  const partsPersonnelles = partsPersonnellesPourLesMoteurs(piecesValidees)
  const libresIncompletes = motifDesEcrituresLibres(lectureDesLibres)
  // Pas encore revenues : la situation, les ratios et le prévisionnel attendent, et le disent (`aria-busy`).
  const ventesEnAttente = loading || lectureVentesDuDossier === null || pourLaSituation?.etat === 'en_attente'

  const soldeBanque = soldeBanqueADate(lignesBanque, ouverture, aujourdHuiAParis())
  // Ce que le relevé ajoute sans pièce aux trois états — mouvements affectés, échéances d'emprunt, parts
  // ventilées (lib/partsDuReleve.ts) —, calculé une fois et passé aux trois fenêtres qui le comptent.
  const partsReleve = partsDuReleve(mouvementsRapproches, categories, ventilations, assujettiTva)
  // Les paiements de chaque pièce, parts des virements groupés et des virements mixtes comprises : ils datent les pièces
  // des trois états comme dans la 2035.
  // Et les paiements de pièces par la caisse (étape C9a), de la même lecture : aucun tant que la migration n'est pas en
  // base. Nuls (la caisse pas revenue, ou lue en partie), les recettes de caisse le sont aussi, et rien de ce qu'ils datent
  // ne se calcule : `?? []` ne sert qu'à ce qui attend déjà.
  const paiements = paiementsDesPieces(mouvementsRapproches, reglements, encaissees,
    paiementsParLaCaisseDuDossier(lectureCaisse, dossierId) ?? [])
  // Les échéances de cotisation à la date et au montant du mouvement qui les paie, sinon à leur échéance
  // (lib/cotisationRapprochee.ts) : la règle de la 2035, pour les trois états qui les comptent.
  const cotisationsDatees = cotisationsComptees(cotisations, mouvementsRapproches, modeComptable)
  // UNE ÉCHÉANCE QUE LE RELEVÉ PAIE N'EST PLUS UNE DETTE, même sans versement saisi : l'échéancier des
  // dettes et le plan de trésorerie ne la comptent plus parmi ce qui reste à payer. Avant, seul un
  // versement saisi la retirait, et une cotisation prélevée restait « due » sur l'état qu'on montre à une
  // banque. Un rapprochement qui ne s'écrit pas (un encaissement sur un appel) ne paie rien. NI UNE ÉCHÉANCE
  // PAYÉE DEPUIS LE COMPTE PERSONNEL de l'exploitant (lib/cotisationPersonnelle.ts) : l'organisme est payé, et
  // l'argent n'est jamais sorti du compte professionnel — le plan de trésorerie n'a rien à en attendre.
  const payees = new Set(cotisationsDatees.flatMap((c) => (c.ligne || c.paiementPersonnel ? [c.cotisation.id] : [])))
  const cotisationsAPayer = cotisations.filter((c) => !payees.has(c.id))
  // LES DÉBLOCAGES D'EMPRUNT NE SONT PAS UN RYTHME D'ACTIVITÉ (lib/echeanceEmprunt.ts) : écrits au 512, ils
  // entreraient dans la moyenne des encaissements du plan de trésorerie et flatteraient le taux
  // d'endettement, sur le document qu'on présente à une banque. Le solde, lui, les compte.
  //
  // NI LE PAIEMENT D'UN BIEN IMMOBILISÉ : son acquisition s'écrit au 512 depuis le 01/10/2026 (ligne 26.6,
  // étape b), et la moyenne des décaissements le projetterait chaque mois, comme si le cabinet achetait un
  // fauteuil ou un ordinateur tous les mois. Un investissement ne se répète pas ; le solde, lui, le compte.
  //
  // NI UN MOUVEMENT ÉCRIT SUR UN COMPTE DE BILAN (ligne 26.7, lib/compteDeBilan.ts) : un virement vers le compte
  // d'épargne ou depuis lui, un dépôt de garantie versé ou rendu. Rapatriée de l'épargne, la somme flatterait le taux
  // d'endettement ; partie vers elle, elle se projetterait chaque mois comme une dépense. Le solde, lui, les compte.
  //
  // NI LE REMBOURSEMENT D'UN CRÉDIT DE TVA (ligne 26.8, lib/liquidationTva.ts) : le Trésor rend, une fois, une TVA payée
  // en trop sur des achats ; dans la moyenne des encaissements, il flatterait le taux d'endettement comme un déblocage.
  // Le prélèvement de la TVA, lui, reste dans le rythme : il revient chaque mois ou chaque trimestre, comme une cotisation.
  //
  // NI LE SOLDE D'OUVERTURE D'UN COMPTE AJOUTÉ (la n° 69, lib/soldeDOuvertureDUnCompteAjoute.ts), NI L'OUVERTURE ÉCLATÉE D'UN COMPTE
  // AU 512 PROPRE (MCB5g) : écrites au 512 sans mouvement ni pièce, aucun des filtres d'au-dessus ne les voyait, et les 12 000 € déjà
  // sur un compte entré au dossier se projetaient comme 2 000 € d'encaissements par mois (relecture adverse du 01/01/2027,
  // financement#1). Elles disent d'où part un compte, pas ce que fait l'activité ; le solde, lui, les compte.
  //
  // NI UNE ÉCRITURE LIBRE PASSÉE AU COMPTE DE BANQUE (EL2, R1-libre) : l'OD de l'expert-comptable qui corrige la banque, sans
  // mouvement ni pièce, passait les mêmes filtres et se projetait chaque mois. Ce qui passe vraiment par la banque est au relevé ;
  // une écriture qui ne s'y trouve pas ne dit rien du rythme de l'activité. Le solde, lui, la compte.
  const deblocages = idsDeblocagesEmprunt(mouvementsRapproches)
  const pieceIdsImmobilisees = new Set(immobilisations.flatMap((i) => (i.piece_id ? [i.piece_id] : [])))
  const surUnCompteDeBilan = idsMouvementsSurUnCompteDeBilan(mouvementsRapproches)
  const remboursementsTva = idsRemboursementsTva(mouvementsRapproches)
  const sansDeblocages = lignesBanque.filter((l) => !l.ligne_bancaire_id || !deblocages.has(l.ligne_bancaire_id))
  const sansAcquisitions = sansDeblocages.filter((l) => !l.piece_id || !pieceIdsImmobilisees.has(l.piece_id))
  const sansBilan = sansAcquisitions.filter((l) => !l.ligne_bancaire_id || !surUnCompteDeBilan.has(l.ligne_bancaire_id))
  const sansRemboursementsTva = sansBilan.filter((l) => !l.ligne_bancaire_id || !remboursementsTva.has(l.ligne_bancaire_id))
  const sansOuvertures = sansRemboursementsTva.filter((l) => !l.compte_bancaire_ajoute_id && !l.ouverture_compte_bancaire_id)
  const lignesDuRythme = sansOuvertures.filter((l) => !l.ecriture_libre_id)
  const deblocagesEcartes = lignesBanque.length - sansDeblocages.length
  const acquisitionsEcartees = sansDeblocages.length - sansAcquisitions.length
  const mouvementsDeBilanEcartes = sansAcquisitions.length - sansBilan.length
  const remboursementsTvaEcartes = sansBilan.length - sansRemboursementsTva.length
  const ouverturesEcartees = sansRemboursementsTva.length - sansOuvertures.length
  const ecrituresLibresEcartees = sansOuvertures.length - lignesDuRythme.length
  // LES RECETTES EN ESPÈCES ENTRENT DANS LE RYTHME (étape C3a ; conception de la caisse, § 5) : sans elles, le taux
  // d'endettement d'un praticien qui encaisse en espèces se calculerait sur la seule banque. Le VERSEMENT d'espèces, un
  // mouvement classé sur le compte de la caisse, est un mouvement écrit sur un compte de bilan, que la moyenne écarte déjà
  // ci-dessus : la même somme n'y entre pas deux fois. Rien de plus quand la caisse est absente.
  const lignesDeLaCaisse: LigneBanque[] = recettesDeCaisse === null ? []
    : lignesDeLaCaissePourLePlan(recettesDeCaisse).map((l) => ({ ...l, ligne_bancaire_id: null, piece_id: null }))
  const lignesDuRythmeEtDeLaCaisse = lignesDeLaCaisse.length === 0 ? lignesDuRythme : [...lignesDuRythme, ...lignesDeLaCaisse]

  // Les mouvements rapprochés de chaque emprunt : ses échéances payées, et son déblocage.
  const rapprochementsDe = (e: Emprunt) => mouvementsRapproches.filter((l) => l.emprunt_id === e.id)

  // Un emprunt dont une échéance est rapprochée ne se supprime pas : la clé du relevé vers l'emprunt est
  // SANS action à la suppression, et c'est voulu — ses écritures et sa part de la 2035 en dépendent. Dit
  // AVANT, plutôt qu'une confirmation suivie d'un refus de la base ; et le refus de la base, s'il vient
  // quand même (une lecture partielle, un autre onglet), est lu et dit.
  // Sous son verrou (relecture adverse du 12/12/2026), posé avant l'envoi et relâché après la relecture : deux clics du même rendu
  // partaient tous deux, et le second, qui ne trouvait plus la ligne, disait « n’a pas pu être supprimé » d'un emprunt supprimé.
  async function supprimer(e: Emprunt) {
    if (suppressionEnCours.current) return
    const rapproches = rapprochementsDe(e)
    if (rapproches.length > 0) {
      window.alert(
        `L’emprunt « ${e.nom} » a ${rapproches.length} mouvement${rapproches.length > 1 ? 's' : ''} du relevé rapproché${rapproches.length > 1 ? 's' : ''} ` +
        '(échéances ou déblocage) : annulez d’abord ces rapprochements dans Banque — ils portent ses écritures et sa part de la 2035.',
      )
      return
    }
    if (!window.confirm(`Supprimer l'emprunt "${e.nom}" ? Cette action est irréversible.`)) return
    suppressionEnCours.current = true
    try {
      const { data: retire, error: erreurRetrait } = await supabase.from('emprunts').delete().eq('id', e.id).select('id').maybeSingle()
      const error = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (error) {
        window.alert('code' in error && error.code === '23503'
          ? `L’emprunt « ${e.nom} » n’a pas été supprimé : des mouvements du relevé y sont rapprochés. Annulez d’abord ces rapprochements dans Banque.`
          : echecDuGeste(`L’emprunt n’a pas pu être supprimé`, error))
      }
      await load()
    } finally {
      suppressionEnCours.current = false
    }
  }

  const empruntsActifs = emprunts.filter((e) => empruntActif(e))
  const mensualiteTotale = empruntsActifs.reduce((s, e) => s + genererEcheancier(e)[0].mensualite, 0)
  const capitalRestantTotal = empruntsActifs.reduce((s, e) => s + capitalRestantDu(e), 0)

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les données du dossier bancaire"
        motif={lectureIncomplete}
        consequence={
          'Trésorerie, échéancier des dettes, ratios et prévisionnel ci-dessous portent donc sur une ' +
          'partie du dossier. C’est le document qu’on présente à une banque — rechargez la page ' +
          'avant de l’éditer.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les à-nouveaux du dossier"
        accord="lus"
        motif={ouvertureIncomplete}
        consequence={
          'La trésorerie ci-dessous — solde actuel, situation intermédiaire, plan — part donc d’une ' +
          'ouverture incomplète. C’est le document qu’on présente à une banque — rechargez la page avant ' +
          'de l’éditer.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les écritures de l’expert-comptable"
        motif={lectureDesLibres?.etat === 'illisibles' ? lectureDesLibres.motif : null}
        consequence="La situation intermédiaire, les ratios bancaires et le préremplissage du prévisionnel attendent leur relecture."
      />
      <BandeauLecturePartielle
        quoi="La caisse du dossier"
        accord="lue"
        motif={caisseIncomplete}
        consequence={
          'La situation intermédiaire, le plan de trésorerie et les ratios bancaires ne se calculent pas sans elle — une ' +
          'recette en espèces qui manquerait aurait l’air d’une baisse d’activité —, et le préremplissage du prévisionnel est ' +
          'suspendu. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les ventes facturées du dossier"
        motif={ventesIncompletes}
        consequence={
          'La situation intermédiaire et les ratios bancaires ne se calculent pas sans elles — une vente facturée qui ' +
          'manquerait aurait l’air d’une baisse d’activité —, et le préremplissage du prévisionnel est suspendu. Rechargez la page.'
        }
      />
      <p className="muted" style={{ marginTop: -8, marginBottom: 20 }}>
        Échéancier des emprunts, situation intermédiaire et quelques ratios utiles pour un dossier
        bancaire. La balance complète (tous comptes, sans regroupement par poste) reste dans l'onglet
        Statistiques — cet écran regroupe plutôt ce qui sert à un banquier.
      </p>

      <div className="cartes-de-chiffres">
        <div className="card">
          <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Trésorerie actuelle (banque)</span>
          <strong style={{ fontSize: '1.3rem' }}>{loading || banqueIncomplete !== null ? '—' : formatMoney(soldeBanque)}</strong>
          {!loading && banqueIncomplete !== null && (
            <span className="muted" style={{ display: 'block', fontSize: '0.78rem' }}>Les écritures de banque n’ont pas pu être lues en entier.</span>
          )}
          {!loading && ouverture && (
            <span className="muted" style={{ display: 'block', fontSize: '0.78rem' }}>
              Depuis l’ouverture du {formatDate(ouverture.date)} (à-nouveaux).
            </span>
          )}
        </div>
        <div className="card">
          <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Mensualités en cours (total)</span>
          {/* Comme la trésorerie : avant la lecture des emprunts, « 0,00 € » se disait d'un dossier qui en rembourse peut-être. */}
          <strong style={{ fontSize: '1.3rem' }}>{loading || empruntsIncomplets !== null ? '—' : formatMoney(Math.round(mensualiteTotale * 100) / 100)}</strong>
        </div>
        <div className="card">
          <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Capital restant dû (total)</span>
          <strong style={{ fontSize: '1.3rem' }}>{loading || empruntsIncomplets !== null ? '—' : formatMoney(Math.round(capitalRestantTotal * 100) / 100)}</strong>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Situation intermédiaire</h3>
        {/* Les quatre « Générer » attendent la lecture : avant elle, la situation, le plan et les ratios se calculeraient sur
            des listes vides — des zéros présentés comme l'état du dossier —, et le prévisionnel s'ouvrirait comme s'il n'en
            existait aucun, alors que son enregistrement remplace tous les champs de celui qui existe peut-être. */}
        {/* Et les ventes facturées, entières : sans elles, la situation montrerait un dossier sans ses ventes facturées. */}
        <button
          className="btn btn-outline btn-sm" disabled={ventesEnAttente || ventesFacturees === null || recettesDeCaisse === null}
          aria-busy={ventesEnAttente || caisseEnAttente || undefined} onClick={() => setSituationOuverte(true)}
        >
          Générer
        </button>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 26 }}>
        Recettes, charges et résultat depuis le 1er janvier jusqu'à une date choisie, regroupés par
        poste 2035 comme dans l'onglet Clôture — un état « à ce jour » sans attendre la fin de
        l'exercice.
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Plan de trésorerie</h3>
        {/* Et la caisse, lue en entier ou absente : ses recettes en espèces font partie du rythme (étape C3a). */}
        <button
          className="btn btn-outline btn-sm" disabled={loading || recettesDeCaisse === null}
          aria-busy={caisseEnAttente && !loading ? true : undefined} onClick={() => setTresorerieOuverte(true)}
        >Générer</button>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 26 }}>
        Projection mensuelle du solde bancaire sur les prochains mois, à partir du rythme réel
        d'encaissements/décaissements observé sur l'historique — « si le rythme actuel se maintient »,
        pas un budget poste par poste.
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Dettes & ratios bancaires</h3>
        {/* La CAF se calcule sur la situation de l'année : elle attend les ventes facturées comme elle. */}
        <button
          className="btn btn-outline btn-sm" disabled={ventesEnAttente || ventesFacturees === null || recettesDeCaisse === null}
          aria-busy={ventesEnAttente || caisseEnAttente || undefined} onClick={() => setDettesOuvertes(true)}
        >
          Générer
        </button>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 26 }}>
        Échéancier consolidé des dettes (emprunts + cotisations sociales) et deux ratios usuels pour
        un dossier bancaire : capacité de remboursement et taux d'endettement mensuel.
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Prévisionnel à 3 ans</h3>
        <button
          className="btn btn-outline btn-sm" onClick={() => { setAvisDuPrevisionnel(null); setPrevisionnelOuvert(true) }}
          // Les ventes facturées revenues, entières ou non : incomplètes, il se saisit à la main, sans préremplissage.
          disabled={ventesEnAttente || caisseEnAttente || !!previsionnelIllisible} aria-busy={ventesEnAttente || caisseEnAttente || undefined}
        >
          {previsionnel ? 'Modifier' : 'Générer'}
        </button>
      </div>
      <p className="muted" style={{ marginTop: -4, marginBottom: 26 }}>
        Projection sur 3 ans par taux de croissance annuel, à partir d'un CA et de charges de
        référence — les hypothèses restent celles du cabinet, jamais devinées par l'application.
        {previsionnel && (
          <> Dernière hypothèse enregistrée : {previsionnel.taux_croissance_ca} % CA / {previsionnel.taux_croissance_charges} % charges par an.</>
        )}
      </p>
      {avisDuPrevisionnel && (
        <p className="error-text" role="status" style={{ marginTop: -20, marginBottom: 26 }}>{avisDuPrevisionnel}</p>
      )}
      {previsionnelIllisible && (
        <p className="error-text" style={{ marginTop: -20, marginBottom: 26 }}>
          {previsionnelIllisible} Le formulaire reste fermé : il s'enregistre en remplaçant tous ses
          champs, note d'hypothèses comprise, donc l'ouvrir sans avoir lu ce qui existe reviendrait à
          l'effacer. Ce n'est pas « aucun prévisionnel », c'est « on ne sait pas ».
        </p>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Emprunts</h3>
        <button className="btn btn-primary btn-sm" onClick={() => { setAvisDesEmprunts(null); setEditing('new') }}>+ Nouvel emprunt</button>
      </div>
      {avisDesEmprunts && <p className="error-text" role="status">{avisDesEmprunts}</p>}
      {/* FRA-066 (comparaison n° 8) : les intérêts de l'emprunt d'un local en construction, en trésorerie
          (BOI-BNC-BASE-40-60-70, § 50 ; lib/interetsDUnLocalEnConstruction.ts). */}
      {phraseDesInteretsDUnLocalEnConstruction(modeComptable) && (
        <p className="muted" style={{ marginTop: -6 }}>{phraseDesInteretsDUnLocalEnConstruction(modeComptable)}</p>
      )}

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : les trois boutons de chaque emprunt — l'échéancier, la
          modification, la suppression — sortaient de la vue, sur téléphone comme, volet de droite ouvert, dans le panneau central.
          Les colonnes masquées sur téléphone le restent. `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans
          marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : emprunts.length === 0 ? (
          <div className="empty-state">
            {empruntsIncomplets !== null ? `Les emprunts n’ont pas pu être lus (${empruntsIncomplets}) : rechargez la page.` : 'Aucun emprunt enregistré.'}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr><th>Nom</th><th className="hide-mobile">Organisme</th><th>Capital initial</th><th className="hide-mobile">Taux</th><th>Mensualité</th><th>Restant dû</th><th></th></tr>
              </thead>
              <tbody>
                {emprunts.map((e) => {
                  const mensualite = genererEcheancier(e)[0].mensualite
                  const restant = capitalRestantDu(e)
                  return (
                    <tr key={e.id}>
                      <td data-libelle="Nom">
                        {/* Une `div` : repliée, la cellule est une rangée flex, et la mention « Soldé » serait une pièce à part. */}
                        <div>
                          {e.nom}
                          {!empruntActif(e) && <div className="muted" style={{ fontSize: '0.78rem' }}>Soldé</div>}
                        </div>
                      </td>
                      <td className="hide-mobile" data-libelle="Organisme">{e.organisme_preteur ?? '—'}</td>
                      <td data-libelle="Capital initial">{formatMoney(e.capital_initial)}</td>
                      <td className="hide-mobile" data-libelle="Taux">{`${String(e.taux_annuel).replace('.', ',')} %`}</td>
                      <td data-libelle="Mensualité">{formatMoney(mensualite)}</td>
                      <td data-libelle="Restant dû">{formatMoney(restant)}</td>
                      <td className="td-actions">
                        <button className="btn btn-outline btn-sm" onClick={() => setEcheancierDe(e)}>Échéancier</button>
                        <button className="btn btn-outline btn-sm" onClick={() => { setAvisDesEmprunts(null); setEditing(e) }}>Modifier</button>
                        <button className="btn btn-danger btn-sm" onClick={() => supprimer(e)}>Supprimer</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <EmpruntFormModal
          dossierId={dossierId}
          emprunt={editing === 'new' ? null : editing}
          rapprochements={editing === 'new' ? [] : rapprochementsDe(editing)}
          rapprochementsIncomplets={editing === 'new' ? null : rapprochementsIncomplets}
          onClose={() => setEditing(null)}
          onSaved={load}
          onReponsePerdue={(avis) => { setAvisDesEmprunts(avis); setEditing(null); load() }}
        />
      )}

      {echeancierDe && (
        <EcheancierModal emprunt={echeancierDe} rapprochements={rapprochementsDe(echeancierDe)} rapprochementsIncomplets={rapprochementsIncomplets} onClose={() => setEcheancierDe(null)} />
      )}

      {situationOuverte && ventesFacturees && ecrituresDesVentes && recettesDeCaisse && ecrituresLibres && partsPersonnelles && (
        <SituationIntermediaireModal
          ecrituresLibres={ecrituresLibres}
          partsPersonnelles={partsPersonnelles}
          dossierId={dossierId}
          ventesFacturees={ventesFacturees}
          recettesDeCaisse={recettesDeCaisse}
          plan={plan}
          ecrituresDesVentes={ecrituresDesVentes}
          assujettiTva={assujettiTva}
          modeComptable={modeComptable}
          piecesValidees={piecesValidees}
          paiements={paiements}
          partsReleve={partsReleve}
          categories={categories}
          immobilisations={immobilisations}
          cotisations={cotisationsDatees}
          lignesBanque={lignesBanque}
          ouverture={ouverture}
          lectureIncomplete={lectureIncomplete ?? ouvertureIncomplete}
          onClose={() => setSituationOuverte(false)}
        />
      )}

      {tresorerieOuverte && recettesDeCaisse && (
        <PlanTresorerieModal
          dossierId={dossierId}
          // La publication au client (C8-Q2) ne part que d'un plan lu en entier : ses écritures, ses mouvements, ses à-nouveaux.
          lectureDuPlan={lectureIncomplete ?? ouvertureIncomplete}
          lignesBanque={lignesBanque}
          lignesDuRythme={lignesDuRythmeEtDeLaCaisse}
          recettesEnEspeces={lignesDeLaCaisse.length}
          deblocagesEcartes={deblocagesEcartes}
          acquisitionsEcartees={acquisitionsEcartees}
          mouvementsDeBilanEcartes={mouvementsDeBilanEcartes}
          remboursementsTvaEcartes={remboursementsTvaEcartes}
          ouverturesEcartees={ouverturesEcartees}
          ecrituresLibresEcartees={ecrituresLibresEcartees}
          ouverture={ouverture}
          soldeActuel={soldeBanque}
          emprunts={emprunts}
          cotisations={cotisationsAPayer}
          onClose={() => setTresorerieOuverte(false)}
        />
      )}

      {dettesOuvertes && ventesFacturees && ecrituresDesVentes && recettesDeCaisse && ecrituresLibres && partsPersonnelles && (
        <DettesRatiosModal
          ecrituresLibres={ecrituresLibres}
          partsPersonnelles={partsPersonnelles}
          ventesFacturees={ventesFacturees}
          recettesDeCaisse={recettesDeCaisse}
          plan={plan}
          ecrituresDesVentes={ecrituresDesVentes}
          assujettiTva={assujettiTva}
          modeComptable={modeComptable}
          piecesValidees={piecesValidees}
          paiements={paiements}
          partsReleve={partsReleve}
          categories={categories}
          immobilisations={immobilisations}
          cotisationsDatees={cotisationsDatees}
          cotisationsAPayer={cotisationsAPayer}
          emprunts={emprunts}
          lignesDuRythme={lignesDuRythmeEtDeLaCaisse}
          deblocagesEcartes={deblocagesEcartes}
          mouvementsDeBilanEcartes={mouvementsDeBilanEcartes}
          remboursementsTvaEcartes={remboursementsTvaEcartes}
          ouverturesEcartees={ouverturesEcartees}
          ecrituresLibresEcartees={ecrituresLibresEcartees}
          capitalRestantTotal={capitalRestantTotal}
          mensualiteTotale={mensualiteTotale}
          lectureIncomplete={lectureIncomplete}
          onClose={() => setDettesOuvertes(false)}
        />
      )}

      {previsionnelOuvert && (
        <PrevisionnelModal
          dossierId={dossierId}
          assujettiTva={assujettiTva}
          modeComptable={modeComptable}
          previsionnel={previsionnel}
          piecesValidees={piecesValidees}
          paiements={paiements}
          partsReleve={partsReleve}
          categories={categories}
          immobilisations={immobilisations}
          cotisations={cotisationsDatees}
          ventesFacturees={ventesFacturees}
          recettesDeCaisse={recettesDeCaisse}
          plan={plan}
          ecrituresDesVentes={ecrituresDesVentes}
          // Les ventes facturées lues en partie suspendent le préremplissage, comme une autre lecture : leur motif nomme la
          // collection qui a manqué. La caisse lue en partie aussi (étape C3a).
          lectureIncomplete={lectureIncomplete ?? ventesIncompletes ?? caisseIncomplete ?? libresIncompletes}
          ecrituresLibres={ecrituresLibres}
          partsPersonnelles={partsPersonnelles}
          onClose={() => setPrevisionnelOuvert(false)}
          onSaved={load}
          onChangeDepuis={(avis) => { setAvisDuPrevisionnel(avis); setPrevisionnelOuvert(false); load() }}
        />
      )}
    </>
  )
}

function DettesRatiosModal({ assujettiTva, modeComptable, piecesValidees, paiements, partsReleve, categories, immobilisations, cotisationsDatees, cotisationsAPayer, emprunts, lignesDuRythme, deblocagesEcartes, mouvementsDeBilanEcartes, remboursementsTvaEcartes, ouverturesEcartees, ecrituresLibresEcartees, capitalRestantTotal, mensualiteTotale, ventesFacturees, recettesDeCaisse, plan, ecrituresDesVentes, ecrituresLibres, partsPersonnelles, lectureIncomplete, onClose }: {
  ecrituresLibres: EcrituresLibresDesExports
  partsPersonnelles: PartsPersonnelles
  assujettiTva: boolean; modeComptable: ModeComptable; piecesValidees: Piece[]; paiements: PaiementsDesPieces; partsReleve: PartDuReleve[]
  ventesFacturees: VentesFacturees; recettesDeCaisse: RecettesDeCaisse; plan: PlanComptable; ecrituresDesVentes: EcrituresDesVentesDeLa2035
  // Les échéances datées au paiement pour la CAF ; celles que rien ne paie encore pour l'échéancier.
  categories: Categorie[]; immobilisations: Immobilisation[]; cotisationsDatees: readonly CotisationComptee[]; cotisationsAPayer: CotisationDeclaree[]
  emprunts: Emprunt[]; lignesDuRythme: LigneBanque[]; deblocagesEcartes: number; mouvementsDeBilanEcartes: number; remboursementsTvaEcartes: number
  ouverturesEcartees: number; ecrituresLibresEcartees: number
  capitalRestantTotal: number; mensualiteTotale: number
  // Le motif d'une lecture incomplète : la fenêtre recouvre le bandeau de l'onglet, elle le redit (relecture adverse du 12/12/2026).
  lectureIncomplete: string | null
  onClose: () => void
}) {
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: false,
    saisieModifiee: null,
  })
  const aujourdHui = aujourdHuiAParis()
  const debutAnnee = `${anneeDe(aujourdHui)}-01-01`
  // Les mois RÉELLEMENT écoulés, et non le numéro du mois courant : c'est le diviseur qui annualise
  // la CAF, et l'étiquette qui l'annonce juste en dessous (voir moisEcoulesDeLAnnee).
  const moisEcoules = moisEcoulesDeLAnnee(aujourdHui)

  const situationAnnee = calculerSituationIntermediaire(piecesValidees, categories, immobilisations, cotisationsDatees, debutAnnee, aujourdHui, assujettiTva, paiements, modeComptable, partsReleve, ventesFacturees, plan, ecrituresDesVentes, recettesDeCaisse, ecrituresLibres, partsPersonnelles)
  // Moyenne sur 6 mois glissants, juste pour disposer d'un rythme d'encaissements de référence — les
  // réglages fins (nombre de mois, projection détaillée) restent dans la modale Plan de trésorerie. Sans raccord : seule
  // la moyenne sert ici.
  const planTresorerie = calculerPlanTresorerie(lignesDuRythme, 0, 6, 1, null)
  const ratios = calculerRatiosBancaires(situationAnnee, moisEcoules, capitalRestantTotal, mensualiteTotale, planTresorerie.moyenneEncaissements)
  // Le « — » du taux d'endettement ne dit pas POURQUOI : sans cette réserve, « pas encore assez
  // d'historique » et « le rythme est à zéro » se lisent pareil, sur un ratio qu'une banque regarde
  // en premier.
  const reserveMoyenne = reserveSurMoyenne(planTresorerie)

  const finPeriode = ajouterMois(aujourdHui, 6)
  const echeances: EcheanceConnue[] = [
    ...echeancesEmprunts(emprunts, aujourdHui, finPeriode),
    ...echeancesCotisations(cotisationsAPayer, aujourdHui, finPeriode),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const totalCotisationsDues = cotisationsAPayer
    .filter((c) => c.montant_verse == null)
    .reduce((s, c) => s + c.montant_appele, 0)

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-dettes-ratios" style={{ width: 'min(640px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-dettes-ratios" style={{ marginTop: 0 }}>Dettes & ratios bancaires</h2>
        <BandeauLecturePartielle quoi="Les données du dossier bancaire" motif={lectureIncomplete} consequence={CONSEQUENCE_DANS_LA_FENETRE} />

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
          <div className="card" style={{ flex: '1 1 170px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Dettes financières (emprunts)</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(Math.round(capitalRestantTotal * 100) / 100)}</strong>
          </div>
          <div className="card" style={{ flex: '1 1 170px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Cotisations sociales dues</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(Math.round(totalCotisationsDues * 100) / 100)}</strong>
          </div>
        </div>
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0, marginBottom: 20 }}>
          CAF annuelle estimée (sur {moisEcoules.toFixed(1).replace('.', ',')} mois écoulés cette année,
          ramenée à 12) : <strong>{ratios.cafAnnuelleEstimee === 0 ? '—' : formatMoney(ratios.cafAnnuelleEstimee)}</strong>
        </p>
        <VentesFactureesDeLaSituation situation={situationAnnee} />

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div className="card" style={{ flex: '1 1 220px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Capacité de remboursement</span>
            <strong style={{ fontSize: '1.2rem' }}>
              {ratios.capaciteRemboursementAnnees === null ? '—' : `${ratios.capaciteRemboursementAnnees} an${ratios.capaciteRemboursementAnnees >= 2 ? 's' : ''}`}
            </strong>
            <div className="muted" style={{ fontSize: '0.78rem' }}>Dettes financières / CAF — souvent souhaité ≤ 3-4 ans, seuil variable selon l'établissement.</div>
          </div>
          <div className="card" style={{ flex: '1 1 220px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Taux d'endettement mensuel</span>
            <strong style={{ fontSize: '1.2rem' }}>{ratios.tauxEndettementMensuel === null ? '—' : `${String(ratios.tauxEndettementMensuel).replace('.', ',')} %`}</strong>
            <div className="muted" style={{ fontSize: '0.78rem' }}>
              Mensualités / moyenne des encaissements mensuels des 6 derniers mois complets.
              {deblocagesEcartes > 0 && ' Les fonds reçus d’un emprunt n’y comptent pas : ils ne disent rien de l’activité.'}
              {mouvementsDeBilanEcartes > 0 && ' Ni un mouvement écrit sur un compte de bilan — un virement depuis l’épargne, un dépôt de garantie rendu.'}
              {remboursementsTvaEcartes > 0 && ' Ni le remboursement d’un crédit de TVA : le Trésor rend une fois ce qu’il a perçu en trop.'}
              {ouverturesEcartees > 0 && ' Ni l’ouverture d’un compte bancaire (son solde d’ouverture, ou son ouverture éclatée) : elle dit d’où part le compte, pas ce qu’encaisse l’activité.'}
              {ecrituresLibresEcartees > 0 && ' Ni une écriture de l’expert-comptable passée au compte de banque sans mouvement du relevé : ce qu’encaisse l’activité est au relevé.'}
              {reserveMoyenne && <span style={{ color: 'var(--color-danger, #c0392b)' }}> {reserveMoyenne}</span>}
            </div>
          </div>
        </div>

        <h3 style={{ marginBottom: 6 }}>Échéances des 6 prochains mois</h3>
        <div className="table-scroll" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          {echeances.length === 0 ? (
            <div className="empty-state">Aucune échéance connue sur la période.</div>
          ) : (
            <table>
              <thead><tr><th>Date</th><th>Libellé</th><th>Montant</th></tr></thead>
              <tbody>
                {echeances.map((e, i) => (
                  <tr key={i}>
                    <td>{formatDate(e.date)}</td>
                    <td>{e.libelle}</td>
                    <td>{formatMoney(e.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

// `recettesEnEspeces` : le nombre de recettes de la caisse que le rythme compte (étape C3a), pour que la phrase le dise.
function PlanTresorerieModal({ dossierId, lectureDuPlan, lignesBanque, lignesDuRythme, recettesEnEspeces, deblocagesEcartes, acquisitionsEcartees, mouvementsDeBilanEcartes, remboursementsTvaEcartes, ouverturesEcartees, ecrituresLibresEcartees, ouverture, soldeActuel, emprunts, cotisations, onClose }: {
  dossierId: string; lectureDuPlan: string | null
  lignesBanque: LigneBanque[]; lignesDuRythme: LigneBanque[]; recettesEnEspeces: number; deblocagesEcartes: number; acquisitionsEcartees: number; mouvementsDeBilanEcartes: number
  remboursementsTvaEcartes: number; ouverturesEcartees: number; ecrituresLibresEcartees: number
  ouverture: OuvertureBanque | null; soldeActuel: number
  emprunts: Emprunt[]; cotisations: CotisationDeclaree[]; onClose: () => void
}) {
  const { ouverts: modulesOuverts } = useModulesOuverts()
  // Le jour de Paris relu au retour sur l'onglet et à minuit (lib/jourDeParis.ts ; relecture adverse du 01/01/2027, sql-19#1) : la fenêtre
  // laissée ouverte se rend de nouveau, son départ, ses mois et la prévision qu'elle publie au jour où l'on revient.
  useJourDeParis()
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: false,
    saisieModifiee: null,
  })
  const [nbMoisHistorique, setNbMoisHistorique] = useState(6)
  const [nbMoisProjection, setNbMoisProjection] = useState(6)

  // Le solde de départ compte tout ; la moyenne, le seul rythme d'activité — sans les déblocages d'emprunt, le
  // paiement des biens immobilisés ni les mouvements écrits sur un compte de bilan. LE RACCORD (C8Q2-Q3) part de la date
  // de ce solde, la dernière écriture de banque comptée : jusqu'à la fin du mois en cours, au prorata des jours.
  const departAu = dateDuDepart(lignesBanque, ouverture, aujourdHuiAParis())
  const plan = calculerPlanTresorerie(lignesDuRythme, soldeActuel, nbMoisHistorique, nbMoisProjection, departAu)
  // Une projection bâtie sur rien a exactement la même tête qu'une projection bâtie sur six mois.
  const reserve = reserveSurMoyenne(plan)
  // Et le solde de DÉPART vient de la même source, sur une fenêtre plus large : tout l'historique.
  const reserveSolde = reserveSurSolde(lignesBanque, ouverture, aujourdHuiAParis())
  // UNE SEULE RÉSERVE À L'ÉCRAN, et l'ordre n'est pas arbitraire : un historique VIDE implique une
  // fenêtre vide, donc les deux se déclenchent ensemble et pour la même cause. Les afficher toutes
  // deux répéterait la même phrase en rouge sous elle-même — et une mise en garde qu'on répète cesse
  // d'être lue. Celle du solde est la plus complète : elle couvre le solde de départ ET la moyenne.
  // Le cas « fenêtre partielle » n'a, lui, aucun équivalent côté solde, donc il reste dit.
  const reserveAffichee = reserveSolde ?? reserve
  // La période du plan commence au raccord quand il y en a un : ses échéances en sont.
  const debutProjection = plan.raccord?.du ?? (plan.lignes[0]?.mois ? `${plan.lignes[0].mois}-01` : aujourdHuiAParis())
  // "-31" plutôt que le vrai dernier jour du mois : comparaison de chaînes (YYYY-MM-DD), pas de
  // date réelle — sert seulement de borne haute, valide même pour un mois de moins de 31 jours.
  const finProjection = plan.lignes.at(-1)?.mois ? `${plan.lignes.at(-1)!.mois}-31` : debutProjection
  const echeances: EcheanceConnue[] = [
    ...echeancesEmprunts(emprunts, debutProjection, finProjection),
    ...echeancesCotisations(cotisations, debutProjection, finProjection),
  ].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-plan-tresorerie" style={{ width: 'min(680px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-plan-tresorerie" style={{ marginTop: 0 }}>Plan de trésorerie</h2>
        <BandeauLecturePartielle quoi="Les données du dossier bancaire" motif={lectureDuPlan} consequence={CONSEQUENCE_DANS_LA_FENETRE} />
        <div className="field-row">
          <div className="field">
            <label htmlFor="tr-historique">Moyenne calculée sur (mois)</label>
            <input id="tr-historique" type="number" min="1" max="24" value={nbMoisHistorique} onChange={(e) => setNbMoisHistorique(Math.max(1, parseInt(e.target.value, 10) || 1))} />
          </div>
          <div className="field">
            <label htmlFor="tr-projection">Projeter sur (mois)</label>
            <input id="tr-projection" type="number" min="1" max="24" value={nbMoisProjection} onChange={(e) => setNbMoisProjection(Math.max(1, parseInt(e.target.value, 10) || 1))} />
          </div>
        </div>
        <p className="muted" style={{ marginTop: -6 }}>
          Moyenne mensuelle observée sur les {nbMoisHistorique} derniers mois complets : {formatMoney(plan.moyenneEncaissements)} d'encaissements,{' '}
          {formatMoney(plan.moyenneDecaissements)} de décaissements — mensualités d'emprunts et cotisations déjà payées comprises, puisqu'elles
          transitent par le même compte banque.
          {deblocagesEcartes > 0 && ' Les fonds reçus d’un emprunt n’entrent pas dans cette moyenne : le solde les compte, mais ils ne disent rien du rythme d’activité.'}
          {acquisitionsEcartees > 0 && ' Le paiement d’un bien immobilisé non plus : un investissement ne se répète pas chaque mois, et le solde le compte déjà.'}
          {mouvementsDeBilanEcartes > 0 && ' Ni un mouvement écrit sur un compte de bilan — un virement vers l’épargne ou depuis elle, un dépôt de garantie : il ne dit rien de l’activité, et le solde le compte.'}
          {remboursementsTvaEcartes > 0 && ' Ni le remboursement d’un crédit de TVA : il ne se répète pas, et le solde le compte. Le prélèvement de la TVA, lui, y reste.'}
          {ouverturesEcartees > 0 && ' Ni l’ouverture d’un compte bancaire (son solde d’ouverture, ou son ouverture éclatée) : elle dit d’où part le compte, pas le rythme de l’activité, et le solde la compte.'}
          {ecrituresLibresEcartees > 0 && ' Ni une écriture de l’expert-comptable passée au compte de banque sans mouvement du relevé : elle ne se répète pas, et le solde la compte.'}
          {recettesEnEspeces > 0 && ' Les recettes en espèces de la caisse y entrent, à leur date, et leur versement en banque n’y entre pas une seconde fois.'}
          {plan.raccord && departAu && ` Le solde de départ est celui des écritures de banque au ${formatDate(departAu)} : la première ligne, le raccord, compte ce rythme au prorata des jours jusqu’à la fin du mois, et les mois complets partent de sa fin.`}
        </p>
        {reserveAffichee && (
          <p className="muted" style={{ marginTop: -4, color: 'var(--color-danger, #c0392b)' }}>{reserveAffichee}</p>
        )}

        {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, les décaissements et le solde de fin de
            chaque mois — ce que le plan dit — sortaient de la vue. */}
        <div className="table-scroll tableau-adaptable" style={{ border: '1px solid var(--color-border)', borderRadius: 8, marginBottom: 20 }}>
          <table className="table-empilable-etroite">
            <thead><tr><th>Mois</th><th>Solde début</th><th>Encaissements</th><th>Décaissements</th><th>Solde fin</th></tr></thead>
            <tbody>
              {plan.raccord && (
                <tr>
                  <td data-libelle="Mois">Du {formatDate(plan.raccord.du)} au {formatDate(plan.raccord.au)}</td>
                  <td data-libelle="Solde début">{formatMoney(plan.raccord.soldeDebut)}</td>
                  <td data-libelle="Encaissements">{formatMoney(plan.raccord.encaissements)}</td>
                  <td data-libelle="Décaissements">{formatMoney(plan.raccord.decaissements)}</td>
                  <td data-libelle="Solde fin" style={plan.raccord.soldeFin < 0 ? { color: 'var(--color-danger, #c0392b)', fontWeight: 600 } : undefined}>{formatMoney(plan.raccord.soldeFin)}</td>
                </tr>
              )}
              {plan.lignes.map((l) => (
                <tr key={l.mois}>
                  <td data-libelle="Mois">{l.mois}</td>
                  <td data-libelle="Solde début">{formatMoney(l.soldeDebut)}</td>
                  <td data-libelle="Encaissements">{formatMoney(l.encaissements)}</td>
                  <td data-libelle="Décaissements">{formatMoney(l.decaissements)}</td>
                  <td data-libelle="Solde fin" style={l.soldeFin < 0 ? { color: 'var(--color-danger, #c0392b)', fontWeight: 600 } : undefined}>{formatMoney(l.soldeFin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 style={{ marginBottom: 6 }}>Échéances connues sur la période</h3>
        <p className="muted" style={{ marginTop: -4, marginBottom: 10, fontSize: '0.85rem' }}>
          À titre indicatif — déjà comprises dans la moyenne ci-dessus si l'emprunt ou la cotisation
          existe depuis plus de {nbMoisHistorique} mois. Utile surtout pour repérer un emprunt qui se
          termine bientôt ou trop récent pour être dans l'historique.
        </p>
        <div className="table-scroll" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          {echeances.length === 0 ? (
            <div className="empty-state">Aucune échéance connue sur la période.</div>
          ) : (
            <table>
              <thead><tr><th>Date</th><th>Libellé</th><th>Montant</th></tr></thead>
              <tbody>
                {echeances.map((e, i) => (
                  <tr key={i}>
                    <td>{formatDate(e.date)}</td>
                    <td>{e.libelle}</td>
                    <td>{formatMoney(e.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* La prévision publiée au client « Banque » (C8-Q2), derrière le drapeau de sa migration : le même plan, au jour de
            Paris, sans les échéances ni le nom d'un emprunt ; sous le module « Espace client de gestion », dont « Ma trésorerie »
            est (relecture du 01/01/2027, le scanner des sections étendu par sql-options-tenue#1). */}
        {PREVISIONS_PUBLIEES_PREVUES && (
          <AvisDuModuleFerme quoi="La publication de la prévision au client" module="espace_client" cadre="dossier" />
        )}
        {PREVISIONS_PUBLIEES_PREVUES && estOuvert('espace_client', modulesOuverts) && (
          <PrevisionsPubliees
            dossierId={dossierId}
            moisAffiches={plan.lignes.map((l) => l.mois)}
            lectureDuPlan={lectureDuPlan}
            entree={{ lignesBanque, ouverture, lignesDuRythme, nbMoisHistorique, nbMoisProjection, avecEspeces: recettesEnEspeces > 0 }}
          />
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

function SituationIntermediaireModal({ dossierId, assujettiTva, modeComptable, piecesValidees, paiements, partsReleve, categories, immobilisations, cotisations, lignesBanque, ouverture, ventesFacturees, recettesDeCaisse, plan, ecrituresDesVentes, ecrituresLibres, partsPersonnelles, lectureIncomplete, onClose }: {
  ecrituresLibres: EcrituresLibresDesExports
  partsPersonnelles: PartsPersonnelles
  dossierId: string; assujettiTva: boolean; modeComptable: ModeComptable; piecesValidees: Piece[]; paiements: PaiementsDesPieces; partsReleve: PartDuReleve[]
  ventesFacturees: VentesFacturees; recettesDeCaisse: RecettesDeCaisse; plan: PlanComptable; ecrituresDesVentes: EcrituresDesVentesDeLa2035
  categories: Categorie[]; immobilisations: Immobilisation[]; cotisations: readonly CotisationComptee[]
  lignesBanque: LigneBanque[]; ouverture: OuvertureBanque | null
  // Le motif d'une lecture incomplète (ou des à-nouveaux) : la fenêtre le redit, et rien ne se publie au client sur lui.
  lectureIncomplete: string | null
  onClose: () => void
}) {
  const { ouverts: modulesOuverts } = useModulesOuverts()
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: false,
    saisieModifiee: null,
  })
  // L'arrêté proposé SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts, 19/12/2026) : la fenêtre ouverte la veille
  // arrêtait encore la situation — et sa publication au client — au jour de son ouverture.
  const [dateFin, setDateFin] = useDateDuJourProposee()
  const periodeDebut = `${anneeDe(dateFin)}-01-01`

  const situation = calculerSituationIntermediaire(piecesValidees, categories, immobilisations, cotisations, periodeDebut, dateFin, assujettiTva, paiements, modeComptable, partsReleve, ventesFacturees, plan, ecrituresDesVentes, recettesDeCaisse, ecrituresLibres, partsPersonnelles)
  const tresorerieADate = soldeBanqueADate(lignesBanque, ouverture, dateFin)
  // « 0,00 € » est juste quand rien n'est comptabilisé, et c'est ce qui le rend dangereux.
  const reserveSolde = reserveSurSolde(lignesBanque, ouverture, dateFin)

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-situation-intermediaire" style={{ width: 'min(600px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-situation-intermediaire" style={{ marginTop: 0 }}>Situation intermédiaire</h2>
        <BandeauLecturePartielle quoi="Les données du dossier bancaire" motif={lectureIncomplete} consequence={CONSEQUENCE_DANS_LA_FENETRE} />
        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="situ-date">À la date du</label>
          <input id="situ-date" type="date" value={dateFin} onChange={(e) => setDateFin(e.target.value)} />
        </div>
        <p className="muted" style={{ marginTop: -6 }}>
          Période du {formatDate(periodeDebut)} au {formatDate(dateFin)} — uniquement les pièces
          validées dont la catégorie a un poste 2035 renseigné (voir onglet Clôture pour compléter les
          postes manquants). La dotation aux amortissements est celle de la période, comptée depuis la
          mise en service de chaque bien : un bien mis en service après cette date n'y figure pas.
        </p>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
          <div className="card" style={{ flex: '1 1 160px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Recettes</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(situation.recettes)}</strong>
          </div>
          <div className="card" style={{ flex: '1 1 160px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Charges</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(situation.charges)}</strong>
          </div>
          <div className="card" style={{ flex: '1 1 160px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Résultat intermédiaire</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(situation.resultat)}</strong>
          </div>
          <div className="card" style={{ flex: '1 1 160px' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Trésorerie à cette date</span>
            <strong style={{ fontSize: '1.2rem' }}>{formatMoney(tresorerieADate)}</strong>
          </div>
        </div>
        {reserveSolde && (
          <p className="muted" style={{ marginTop: -6, marginBottom: 16, color: 'var(--color-danger, #c0392b)' }}>{reserveSolde}</p>
        )}

        <div className="table-scroll" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          {situation.totauxParPoste.length === 0 ? (
            <div className="empty-state">Rien à afficher pour cette période.</div>
          ) : (
            <table>
              <thead><tr><th>Poste 2035</th><th>Total</th></tr></thead>
              <tbody>
                {situation.totauxParPoste.map(([poste, total]) => (
                  <tr key={poste}>
                    <td>{poste}</td>
                    <td>{formatMoney(total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <VentesFactureesDeLaSituation situation={situation} />
        {/* Publier la situation au client « Comptes » (ligne 51.5, étape C4b), avec sa migration seulement : le même calcul,
            à la même date, et sur la même période de l'exercice précédent ; sous le module « Tenue et déclarations », dont la
            case « Comptes » et « Mes comptes » sont et que la base exige à la publication (frontiere_de_la_tenue) : sans lui,
            le refus ne venait qu'après le clic (sql-options-tenue#2, relecture du 01/01/2027). */}
        {SITUATIONS_PUBLIEES_EXPORTEES && (
          <AvisDuModuleFerme quoi="La publication de la situation au client" module="tenue" cadre="dossier" />
        )}
        {SITUATIONS_PUBLIEES_EXPORTEES && estOuvert('tenue', modulesOuverts) && (
          <SituationsPubliees
            dossierId={dossierId} arreteeAu={dateFin} assujettiTva={assujettiTva} lectureDeLaSituation={lectureIncomplete}
            calculer={(debut, fin) => calculerSituationIntermediaire(piecesValidees, categories, immobilisations, cotisations, debut, fin, assujettiTva, paiements, modeComptable, partsReleve, ventesFacturees, plan, ecrituresDesVentes, recettesDeCaisse, ecrituresLibres, partsPersonnelles)}
          />
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

// CE QUE LES VENTES FACTURÉES ONT D'ÉCARTÉ OU DE TROP, et les exemplaires qu'elles retirent du compte des pièces
// (lib/situationIntermediaire.ts) : une ligne discrète chacun, seulement quand il y en a — les mots de Clôture, pour la
// situation. Les écartées et les excédents sont ceux du DOSSIER : le module ne date pas une facture qu'il écarte.
function VentesFactureesDeLaSituation({ situation }: { situation: SituationIntermediaire }) {
  const nom = (v: { numero: string | null; tiers: string }) => `${v.numero ?? 'sans numéro'} (${v.tiers})`
  const { ventesFactureesEcartees: ecartees, ventesFactureesEnExcedent: excedents, exemplairesDeFacturesSources: exemplaires } = situation
  return (
    <>
      <FraisSansPosteNonComptes frais={situation.fraisSansPoste} quoi="la situation" />
      {/* Les recettes de caisse qu'aucune ligne ne porte (étape C3a) : vide tant que la caisse est absente. */}
      {situation.recettesDeCaisseSansPoste.length > 0 && (
        <p className="muted" style={{ marginBottom: 0 }}>
          Recettes de caisse que la situation ne compte pas, leur catégorie n’ayant pas de poste 2035 ou n’étant plus un produit
          ({situation.recettesDeCaisseSansPoste.length}) : {situation.recettesDeCaisseSansPoste.map(libelleDeLaRecette).join(' ; ')}.
        </p>
      )}
      {ecartees.length > 0 && (
        <p className="muted" style={{ marginBottom: 0 }}>
          Ventes facturées que la situation ne compte pas ({ecartees.length}) :{' '}
          {ecartees.map((v) => `${nom(v)} — ${v.detail}`).join(' ; ')}.
        </p>
      )}
      {excedents.length > 0 && (
        <p className="muted" style={{ marginBottom: 0 }}>
          Ventes facturées encaissées au-delà de la facture nette de ses avoirs ({excedents.length}) :{' '}
          {excedents.map((v) => `${nom(v)} à ${String(v.taux).replace('.', ',')} %, ${formatMoney(v.excedentCentimes / 100)} de trop`).join(' ; ')}
          {' '}— comptés, l’argent ayant été reçu ; le trop-perçu reste à rembourser ou à régulariser.
        </p>
      )}
      {exemplaires.length > 0 && (
        <p className="muted nom-fichier" style={{ marginBottom: 0 }}>
          Exemplaires d’une facture source, que la situation ne compte pas — la vente l’est par sa facture
          ({exemplaires.length}) : {exemplaires.map((p) => p.tiers ?? p.nom_fichier).join(', ')}.
        </p>
      )}
    </>
  )
}

function PrevisionnelModal({ dossierId, assujettiTva, modeComptable, previsionnel, piecesValidees, paiements, partsReleve, categories, immobilisations, cotisations, ventesFacturees, recettesDeCaisse, plan, ecrituresDesVentes, lectureIncomplete, ecrituresLibres, partsPersonnelles, onClose, onSaved, onChangeDepuis }: {
  // Nulles quand elles ne sont pas lues en entier (EL5) : le préremplissage est suspendu, comme sans la caisse.
  ecrituresLibres: EcrituresLibresDesExports | null
  partsPersonnelles: PartsPersonnelles | null
  dossierId: string; assujettiTva: boolean; modeComptable: ModeComptable; previsionnel: PrevisionnelBancaire | null
  piecesValidees: Piece[]; paiements: PaiementsDesPieces; partsReleve: PartDuReleve[]
  categories: Categorie[]; immobilisations: Immobilisation[]; cotisations: readonly CotisationComptee[]
  // Nulles quand elles n'ont pas été lues en entier : `lectureIncomplete` le dit alors, et le préremplissage est suspendu.
  ventesFacturees: VentesFacturees | null
  // Les recettes de caisse (étape C3a) : nulles, comme les ventes facturées, quand la caisse n'a pas été lue en entier.
  recettesDeCaisse: RecettesDeCaisse | null
  // Le plan du dossier et les écritures des ventes facturées : les frais d'un mouvement d'encaissements de l'année de
  // référence. Nulles, comme les ventes facturées, quand elles n'ont pas été lues en entier.
  plan: PlanComptable; ecrituresDesVentes: EcrituresDesVentesDeLa2035 | null
  lectureIncomplete: string | null
  onClose: () => void; onSaved: () => void
  // RETVERS-Q1, le drapeau levé : le prévisionnel a changé depuis sa lecture — l'onglet ferme la fenêtre, le relit et le dit.
  onChangeDepuis: (avis: string) => void
}) {
  // L'année de référence proposée (l'année finie) SUIT le jour tant que la saisie ne l'a pas changée (lib/jourDeParis.ts,
  // 19/12/2026) : la fenêtre ouverte le 31 décembre proposait encore, en janvier, l'année d'avant la dernière.
  const anneeParDefaut = anneeDe(useJourDeParis()) - 1
  const [anneeSaisie, setAnneeReference] = useState<number | null>(previsionnel?.annee_reference ?? null)
  const anneeReference = anneeSaisie ?? anneeParDefaut
  const [caReference, setCaReference] = useState(nombreEnSaisie(previsionnel?.ca_reference ?? 0))
  const [chargesReference, setChargesReference] = useState(nombreEnSaisie(previsionnel?.charges_reference ?? 0))
  const [tauxCa, setTauxCa] = useState(nombreEnSaisie(previsionnel?.taux_croissance_ca ?? 0))
  const [tauxCharges, setTauxCharges] = useState(nombreEnSaisie(previsionnel?.taux_croissance_charges ?? 0))
  const [note, setNote] = useState(previsionnel?.note_hypotheses ?? '')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Le verrou d'exécution : le drapeau levé, sans prévisionnel lu, l'enregistrement INSÈRE (RETVERS-Q1), et deux envois du même
  // rendu se heurteraient ; le drapeau baissé, deux upserts du même rendu écrivaient deux fois la même ligne.
  const enregistrementDuPrevisionnel = useRef(false)
  const previsionnelAChange = useSaisieModifiee({ anneeReference: anneeSaisie, caReference, chargesReference, tauxCa, tauxCharges, note }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: previsionnelAChange ? 'le prévisionnel en cours de saisie' : null,
  })

  // Simple point de départ, jamais enregistré tel quel — réutilise le même calcul que la situation
  // intermédiaire (voir plus haut) sur une année civile complète, pour préremplir CA et charges de
  // référence sans resaisir depuis Clôture. Le cabinet reste libre d'ajuster avant d'enregistrer.
  //
  // Suspendu sur une lecture partielle : le préremplissage n'écrit rien lui-même, mais ce qu'il pose
  // dans le formulaire part tel quel au premier « Enregistrer », sur le document qu'on présente à une
  // banque — et la fenêtre recouvre le bandeau qui dirait que la lecture est incomplète.
  //
  // Calculée à chaque rendu, sur l'année de référence affichée : ce que le préremplissage laisserait de côté (les frais d'un
  // mouvement d'encaissements sans poste) se dit AVANT le clic, comme les ventes écartées. Le calcul est celui du clic.
  const situationDeReference = lectureIncomplete || ventesFacturees === null || ecrituresDesVentes === null || recettesDeCaisse === null
    || ecrituresLibres === null || partsPersonnelles === null ? null
    : calculerSituationIntermediaire(piecesValidees, categories, immobilisations, cotisations, `${anneeReference}-01-01`, `${anneeReference}-12-31`, assujettiTva, paiements, modeComptable, partsReleve, ventesFacturees, plan, ecrituresDesVentes, recettesDeCaisse, ecrituresLibres, partsPersonnelles)
  function precharger() {
    if (situationDeReference === null) return
    const situation = situationDeReference
    // Au centime et à la virgule (relecture du 18/12/2026) : la somme d'une année se calcule en nombres flottants, et « 12345.670000000002 »
    // que `String` en écrivait se refusait sous la règle du champ (deux décimales) — le préremplissage retenait l'enregistrement.
    setCaReference(nombreEnSaisie(situation.recettes, 2))
    setChargesReference(nombreEnSaisie(situation.charges, 2))
  }

  const lignes = calculerPrevisionnel(
    anneeReference, nombreAffichable(caReference, MONTANT_SIGNE) ?? 0, nombreAffichable(chargesReference, MONTANT_SIGNE) ?? 0,
    nombreAffichable(tauxCa, TAUX_SIGNE) ?? 0, nombreAffichable(tauxCharges, TAUX_SIGNE) ?? 0,
  )
  // Ce qui part : un champ que la règle commune ne lit pas ne part pas (il se dit sous lui) ; vide, zéro, comme hier.
  const champsDuPrevisionnel = [
    ['CA de référence', caReference, MONTANT_SIGNE], ['Charges de référence', chargesReference, MONTANT_SIGNE],
    ['Croissance du CA', tauxCa, TAUX_SIGNE], ['Croissance des charges', tauxCharges, TAUX_SIGNE],
  ] as const

  async function enregistrer() {
    const refusDesChamps = refusDesSaisies(champsDuPrevisionnel)
    if (refusDesChamps) { setErreur(refusDesChamps); return }
    if (enregistrementDuPrevisionnel.current) return
    enregistrementDuPrevisionnel.current = true
    setSaving(true)
    setErreur(null)
    try {
      if (VERSION_DES_REPERES_PREVUE) {
        // Le prévisionnel lu se modifie en retenant sa version, que la base tient ; sans prévisionnel lu, il s'insère. Changé
        // depuis (un autre onglet), il n'est pas écrasé : l'onglet le relit et le dit.
        const refus = await enregistrerPrevisionnel(dossierId, {
          annee_reference: anneeReference,
          ca_reference: nombreSaisi(caReference, MONTANT_SIGNE) ?? 0,
          charges_reference: nombreSaisi(chargesReference, MONTANT_SIGNE) ?? 0,
          taux_croissance_ca: nombreSaisi(tauxCa, TAUX_SIGNE) ?? 0,
          taux_croissance_charges: nombreSaisi(tauxCharges, TAUX_SIGNE) ?? 0,
          note_hypotheses: note.trim() || null,
        }, previsionnel)
        if (refus?.changee) {
          onChangeDepuis(refus.message)
          return
        }
        if (refus) {
          setErreur(refus.message)
          return
        }
        onSaved()
        onClose()
        return
      }
      const { error } = await supabase.from('previsionnels_bancaires').upsert({
        dossier_id: dossierId,
        annee_reference: anneeReference,
        ca_reference: nombreSaisi(caReference, MONTANT_SIGNE) ?? 0,
        charges_reference: nombreSaisi(chargesReference, MONTANT_SIGNE) ?? 0,
        taux_croissance_ca: nombreSaisi(tauxCa, TAUX_SIGNE) ?? 0,
        taux_croissance_charges: nombreSaisi(tauxCharges, TAUX_SIGNE) ?? 0,
        note_hypotheses: note.trim() || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'dossier_id' })
      if (error) {
        setErreur(messageErreur(error))
        return
      }
      onSaved()
      onClose()
    } catch (err) {
      setErreur(messageErreur(err, 'Le prévisionnel n’a pas pu être enregistré.'))
    } finally {
      enregistrementDuPrevisionnel.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-previsionnel" style={{ width: 'min(680px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-previsionnel" style={{ marginTop: 0 }}>Prévisionnel à 3 ans</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          Projection simple par taux de croissance annuel uniforme, à partir d'une année de référence —
          les hypothèses restent celles du cabinet, jamais devinées par l'application.
        </p>

        <div className="field-row">
          <div className="field">
            <label htmlFor="prev-annee">Année de référence</label>
            <input id="prev-annee" type="number" value={anneeReference} onChange={(e) => setAnneeReference(parseInt(e.target.value, 10) || anneeParDefaut)} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: 14 }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={situationDeReference === null} onClick={precharger}>
              Précharger depuis cette année
            </button>
          </div>
        </div>
        {lectureIncomplete && (
          <p className="error-text" style={{ marginTop: -6 }}>
            Préremplissage suspendu : une lecture est incomplète ({lectureIncomplete}). Le CA et les
            charges seraient calculés sur une partie de l'année — saisissez-les à la main, ou rechargez la
            page.
          </p>
        )}
        {/* Celles du dossier, tous exercices : le module ne date pas une facture qu'il écarte. */}
        {ventesFacturees !== null && ventesFacturees.ecartees.length > 0 && (
          <p className="muted" style={{ marginTop: -6 }}>
            Ventes facturées que le préremplissage ne compte pas ({ventesFacturees.ecartees.length}) :{' '}
            {ventesFacturees.ecartees.map((v) => `${v.numero ?? 'sans numéro'} (${v.tiers}) — ${v.detail}`).join(' ; ')}.
          </p>
        )}
        {situationDeReference !== null && situationDeReference.fraisSansPoste.length > 0 && (
          <div style={{ marginTop: -6, marginBottom: 14 }}>
            <FraisSansPosteNonComptes frais={situationDeReference.fraisSansPoste} quoi="le préremplissage" />
          </div>
        )}

        <div className="field-row">
          <div className="field">
            <label htmlFor="prev-ca">CA de référence (€)</label>
            <ChampNombre id="prev-ca" regles={MONTANT_SIGNE} value={caReference} onChange={(e) => setCaReference(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="prev-charges">Charges de référence (€)</label>
            <ChampNombre id="prev-charges" regles={MONTANT_SIGNE} value={chargesReference} onChange={(e) => setChargesReference(e.target.value)} />
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="prev-taux-ca">Croissance CA (%/an)</label>
            <ChampNombre id="prev-taux-ca" regles={TAUX_SIGNE} value={tauxCa} onChange={(e) => setTauxCa(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="prev-taux-charges">Croissance charges (%/an)</label>
            <ChampNombre id="prev-taux-charges" regles={TAUX_SIGNE} value={tauxCharges} onChange={(e) => setTauxCharges(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="prev-note">Note d'hypothèses</label>
          <textarea
            id="prev-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="ex. Croissance portée par l'ouverture d'un nouveau secteur au T2, hausse tarifaire prévue en année 2…"
          />
        </div>

        {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : le résultat prévisionnel sortait de la vue. */}
        <div className="table-scroll tableau-adaptable" style={{ border: '1px solid var(--color-border)', borderRadius: 8, marginTop: 10, marginBottom: 16 }}>
          <table className="table-empilable-etroite">
            <thead><tr><th>Année</th><th>CA prévisionnel</th><th>Charges prévisionnelles</th><th>Résultat prévisionnel</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.annee}>
                  <td data-libelle="Année">{l.annee}</td>
                  <td data-libelle="CA prévisionnel">{formatMoney(l.ca)}</td>
                  <td data-libelle="Charges prévisionnelles">{formatMoney(l.charges)}</td>
                  <td data-libelle="Résultat prévisionnel">{formatMoney(l.resultat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {erreur && <p className="error-text">{erreur}</p>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Fermer</button>
          <button type="button" className="btn btn-primary" onClick={enregistrer} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer les hypothèses'}
          </button>
        </div>
      </div>
    </div>
  )
}

// `rapprochements` : les mouvements du relevé rapprochés de CET emprunt. Leur découpage est celui que le
// cabinet a validé sur le tableau de la banque, gardé sur le mouvement : modifier l'emprunt ne le change
// pas, seul l'échéancier PROPOSÉ pour les suivantes suit. Une durée plus courte que le numéro d'une
// échéance rapprochée ferait désigner une échéance qui n'existe plus : elle est refusée.
function EmpruntFormModal({ dossierId, emprunt, rapprochements, rapprochementsIncomplets, onClose, onSaved, onReponsePerdue }: {
  dossierId: string; emprunt: Emprunt | null; rapprochements: LigneBancaire[]; onClose: () => void; onSaved: () => void
  // Nul quand les mouvements rapprochés sont lus en entier ; sinon la durée ne change pas (une échéance payée peut manquer).
  rapprochementsIncomplets: string | null
  // L'envoi parti sans réponse (connexion coupée) : l'onglet ferme la fenêtre, relit la liste et dit la phrase.
  onReponsePerdue: (avis: string) => void
}) {
  const [nom, setNom] = useState(emprunt?.nom ?? '')
  const [organisme, setOrganisme] = useState(emprunt?.organisme_preteur ?? '')
  const [capital, setCapital] = useState(emprunt ? nombreEnSaisie(emprunt.capital_initial) : '')
  const [taux, setTaux] = useState(emprunt ? nombreEnSaisie(emprunt.taux_annuel) : '')
  // La date proposée SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts).
  const [dateDebut, setDateDebut, dateDebutSaisie] = useDateDuJourProposee(emprunt?.date_debut)
  const [dureeMois, setDureeMois] = useState(emprunt ? String(emprunt.duree_mois) : '')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution en `useRef` : `setSaving(true)` ne prend effet qu'au rendu suivant, donc `disabled={saving}`
  // laissait passer deux soumissions rapprochées (deux « Entrée » suffisent), et `emprunts` n'a d'unique que son
  // identifiant — deux emprunts, deux capitaux restant dus dans le dossier présenté à la banque. Posé avant le `try`
  // (dedans, le `return` du deuxième envoi relâcherait celui du premier par le `finally`) ; relâché sans attendre la
  // relecture : la fenêtre se referme sur un succès.
  const enregistrementEnCours = useRef(false)
  const empruntAChange = useSaisieModifiee({ nom, organisme, capital, taux, dateDebut: dateDebutSaisie, dureeMois }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: empruntAChange ? "l'emprunt en cours de saisie" : null,
  })

  const derniereRapprochee = rapprochements.reduce((m, l) => Math.max(m, l.emprunt_echeance ?? 0), 0)

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    // Un champ que la règle commune ne lit pas ne part pas (lib/saisieDecimale.ts) : il se dit, rien ne s'écrit.
    const refusDesChamps = refusDesSaisies([['Capital emprunté', capital, MONTANT_POSITIF], ['Taux annuel', taux, TAUX_AU_CENTIEME], ['Durée', dureeMois, ENTIER_POSITIF]])
    if (refusDesChamps) { setErreur(refusDesChamps); return }
    // Les champs prenaient `required` et `min` : un capital ou une durée nuls ne partent pas, un taux vide non plus.
    if (!((nombreSaisi(capital, MONTANT_POSITIF) ?? 0) > 0) || !((nombreSaisi(dureeMois, ENTIER_POSITIF) ?? 0) >= 1) || nombreSaisi(taux, TAUX_AU_CENTIEME) === null) {
      setErreur('Le capital, le taux et la durée sont à renseigner : un capital et une durée supérieurs à zéro.')
      return
    }
    if (rapprochementsIncomplets !== null && emprunt !== null && (nombreSaisi(dureeMois, ENTIER_POSITIF) as number) !== emprunt.duree_mois) {
      setErreur(
        `Les mouvements rapprochés du relevé n’ont été lus qu’en partie (${rapprochementsIncomplets}) : une échéance payée de cet emprunt peut manquer, ` +
        'la durée ne change donc pas. Rechargez la page avant de la modifier.',
      )
      return
    }
    if ((nombreSaisi(dureeMois, ENTIER_POSITIF) as number) < derniereRapprochee) {
      setErreur(`L’échéance n° ${derniereRapprochee} de cet emprunt est rapprochée d’un mouvement du relevé : la durée ne peut pas descendre en dessous de ${derniereRapprochee} mois.`)
      return
    }
    if (enregistrementEnCours.current) return
    enregistrementEnCours.current = true
    setSaving(true)
    setErreur(null)
    try {
      const payload = {
        dossier_id: dossierId,
        nom: nom.trim(),
        organisme_preteur: organisme.trim() || null,
        capital_initial: nombreSaisi(capital, MONTANT_POSITIF) as number,
        taux_annuel: nombreSaisi(taux, TAUX_AU_CENTIEME) as number,
        date_debut: dateDebut,
        duree_mois: nombreSaisi(dureeMois, ENTIER_POSITIF) as number,
      }
      // Une modification RETIENT L'EMPRUNT TEL QUE LU et lit la ligne rendue (audit du 28/11/2026) : ouverte dans un second
      // onglet, la fiche écrasait, champ par champ, un emprunt modifié depuis ; et une mise à jour que la base n'applique pas
      // ne lève rien, la fiche se fermait sur « enregistré ».
      let error: { message: string } | null
      let ecrit = true
      if (emprunt) {
        const { data: modifie, error: erreurModification } = await retenirLaVersionLue(
          supabase.from('emprunts').update(payload).eq('id', emprunt.id), emprunt as unknown as Record<string, unknown>,
          colonnesRetenues('emprunts', ['nom', 'organisme_preteur', 'capital_initial', 'taux_annuel', 'date_debut', 'duree_mois']),
        ).select('id').maybeSingle()
        error = erreurModification
        ecrit = modifie !== null
      } else {
        const { error: erreurCreation } = await supabase.from('emprunts').insert(payload)
        error = erreurCreation
      }
      if (error) {
        const coupe = gesteDuCabinetCoupe(error, emprunt ? 'la modification de l’emprunt est peut-être enregistrée' : 'l’emprunt est peut-être enregistré')
        if (coupe) {
          onReponsePerdue(coupe)
          return
        }
        setErreur(messageErreur(error))
        return
      }
      if (!ecrit) {
        setErreur('L’emprunt n’a pas été modifié : il a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. Fermez la fiche pour relire la liste, puis recommencez.')
        return
      }
      onSaved()
      onClose()
    } finally {
      enregistrementEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-emprunt" style={{ width: 'min(480px, 92vw)' }}>
        <h2 id="fenetre-emprunt" style={{ marginTop: 0 }}>{emprunt ? "Modifier l'emprunt" : 'Nouvel emprunt'}</h2>
        <form onSubmit={enregistrer}>
          <div className="field">
            <label htmlFor="emp-nom">Nom</label>
            <input id="emp-nom" required value={nom} onChange={(e) => setNom(e.target.value)} placeholder="ex. Prêt matériel, Prêt BPI…" />
          </div>
          <div className="field">
            <label htmlFor="emp-organisme">Organisme prêteur (facultatif)</label>
            <input id="emp-organisme" value={organisme} onChange={(e) => setOrganisme(e.target.value)} />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="emp-capital">Capital initial (€)</label>
              <ChampNombre id="emp-capital" regles={MONTANT_POSITIF} required value={capital} onChange={(e) => setCapital(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="emp-taux">Taux annuel (%)</label>
              <ChampNombre id="emp-taux" regles={TAUX_AU_CENTIEME} required value={taux} onChange={(e) => setTaux(e.target.value)} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="emp-date">Date de début</label>
              <input id="emp-date" type="date" required value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="emp-duree">Durée (mois)</label>
              <ChampNombre id="emp-duree" regles={ENTIER_POSITIF} required value={dureeMois} onChange={(e) => setDureeMois(e.target.value)} />
            </div>
          </div>
          <p className="muted" style={{ fontSize: '0.82rem' }}>
            Amortissement à mensualité constante — le calcul le plus courant pour un prêt professionnel.
          </p>
          {rapprochements.length > 0 && (
            <p className="muted" style={{ fontSize: '0.82rem' }}>
              {rapprochements.length} mouvement{rapprochements.length > 1 ? 's' : ''} du relevé {rapprochements.length > 1 ? 'sont rapprochés' : 'est rapproché'} de
              cet emprunt : {rapprochements.length > 1 ? 'leur découpage validé ne change' : 'son découpage validé ne change'} pas si vous le modifiez, seul
              l’échéancier proposé pour les échéances suivantes suit.
            </p>
          )}
          {erreur && <p className="error-text">{erreur}</p>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Annuler</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// `rapprochements` : les mouvements du relevé rapprochés de cet emprunt. Une échéance rapprochée dit le
// jour où elle a été payée ; c'est son découpage VALIDÉ, gardé sur le mouvement, que la 2035 compte — pas
// celui de ce tableau, qui n'est qu'une proposition.
function EcheancierModal({ emprunt, rapprochements, rapprochementsIncomplets, onClose }: {
  emprunt: Emprunt; rapprochements: LigneBancaire[]; rapprochementsIncomplets: string | null; onClose: () => void
}) {
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: false,
    saisieModifiee: null,
  })
  const lignes = genererEcheancier(emprunt)
  const payees = echeancesOccupees(rapprochements, emprunt.id, null)
  const deblocage = rapprochements.find((l) => l.montant > 0) ?? null
  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-echeancier" style={{ width: 'min(640px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-echeancier" style={{ marginTop: 0 }}>Échéancier — {emprunt.nom}</h2>
        {/* La fenêtre recouvre le bandeau de l'onglet : elle le redit, comme les trois autres. */}
        <BandeauLecturePartielle quoi="Les mouvements rapprochés du relevé" accord="lus" motif={rapprochementsIncomplets} consequence={CONSEQUENCE_DANS_LA_FENETRE} />
        <p className="muted" style={{ marginTop: -8 }}>
          {formatMoney(emprunt.capital_initial)} sur {emprunt.duree_mois} mois à {String(emprunt.taux_annuel).replace('.', ',')} %,
          à partir du {formatDate(emprunt.date_debut)}.
          {deblocage && ` Fonds reçus le ${formatDate(deblocage.date)}.`}
          {' '}{rapprochementsIncomplets !== null
            ? 'Les mouvements rapprochés du relevé n’ont été lus qu’en partie : on ne sait pas quelles échéances sont payées, la colonne « Payée le » peut en taire.'
            : payees.size === 0
            ? 'Aucune échéance n’est encore rapprochée d’un mouvement du relevé (Banque) : leurs intérêts ne comptent pas dans la 2035.'
            : `${payees.size} échéance${payees.size > 1 ? 's' : ''} rapprochée${payees.size > 1 ? 's' : ''} d’un mouvement du relevé : la 2035 en compte le découpage validé, qui peut différer de ce tableau.`}
        </p>
        {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sept colonnes de chiffres, dont le capital restant dû et la
            date du paiement, ne tiennent pas dans un téléphone. */}
        <div className="table-scroll tableau-adaptable" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          <table className="table-empilable-etroite">
            <thead><tr><th>#</th><th>Date</th><th>Mensualité</th><th>Intérêts</th><th>Capital remboursé</th><th>Restant dû</th><th>Payée le</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.numero}>
                  <td data-libelle="#">{l.numero}</td>
                  <td data-libelle="Date">{formatDate(l.date)}</td>
                  <td data-libelle="Mensualité">{formatMoney(l.mensualite)}</td>
                  <td data-libelle="Intérêts">{formatMoney(l.interets)}</td>
                  <td data-libelle="Capital remboursé">{formatMoney(l.capitalRembourse)}</td>
                  <td data-libelle="Restant dû">{formatMoney(l.capitalRestant)}</td>
                  <td data-libelle="Payée le">{payees.has(l.numero) ? formatDate(payees.get(l.numero)!) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

// Ce que la fenêtre dit d'une lecture incomplète : elle recouvre le bandeau de l'onglet.
const CONSEQUENCE_DANS_LA_FENETRE = 'Les chiffres de cette fenêtre portent donc sur une partie du dossier : rechargez la page avant de les présenter.'

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
