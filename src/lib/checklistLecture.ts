import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { chargerControlesReleves } from './controlesReleves'
import { lireLesComptesDuDossier } from './comptesBancairesLecture'
import { relevesIncoherentsDe } from './suiteDesReleves'
import { chargerDoublonsDeTexte, type DoublonDeTexte } from './doublonsTexte'
import { lireAnneesCloturees } from './clotureExercice'
import { chargerInformationsDossier } from './informationsDossier'
import { ouvertureBanque } from './aNouveaux'
import { banquesDuDossier, banqueDesLecteurs } from './banqueDuMouvement'
import type { PlanComptable } from './planComptable'
import type { Emprunt } from './emprunts'
import type { DonneesDeLaChecklist } from './pointsDeLaChecklist'
import type { FacturePourJumelle, TransmissionPourJumelle } from './ventesJumelles'
import { lireLesSourcesDesEcrituresDeVente, type LectureSourcesDesEcrituresDeVente } from './ecrituresVentesFactureesLecture'
import { facturesSourcesDe } from './facturesSources'
import { lireLesSoldesReportes } from './soldesReportesLecture'
import { lireLaCaisse, type LectureDeLaCaisse } from './caisseLecture'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE } from './paiementParLaCaisse'
import { lireLInventaireDesControles } from './inventaireLecture'
import { CONTROLES_ASSURANCE_MALADIE_PREVUS, controlesOfferts } from './controlesAssuranceMaladie'
import { lireLesPaiementsAssuranceMaladie } from './paiementsAssuranceMaladieLecture'
import { lireLesNotesDeFraisDesControles } from './notesDeFraisLecture'
import { lireLesDejaPayeesDesControles } from './dejaPayeesSansEncaissementLecture'
import { lireLesEcrituresLibres } from './ecrituresLibresLecture'
import { ecrituresLibresPourLesMoteurs } from './ecrituresLibresVue'
import { lireLesVehiculesAuReelAvecLesSorties } from './vehiculesAuReelLecture'
import { vehiculesAuReelDesControles } from './vehiculesAuReelDesMoteurs'
import { lireLesPartsProfessionnelles } from './partProfessionnelleDesBiensLecture'
import { partsDesBiensDesControles } from './partProfessionnelleDesBiensDesMoteurs'
import { conditionsDesSorties, lireLesSortiesDImmobilisations, motifDesSorties, sortiesPourLesMoteurs } from './sortiesDImmobilisationsLecture'
import { copieDe, dansLOrdreDesId, partageesDu, type LecturesPartagees } from './lecturesPartageesDuDossier'
import type {
  ANouveau, ControleReleveBancaire, Categorie, CotisationDeclaree, DeclarationTva, EcritureBrouillon, FactureEmise, Immobilisation,
  LigneBancaire, LettrageManuel, NatureImmobilisation, Piece, ReglementGroupe, VehiculeDossier, VentilationBancaire,
} from './types'

// CE QUE LA VUE D'ENSEMBLE LIT DU DOSSIER pour dire ses points (lib/pointsDeLaChecklist.ts) — sorti de
// pages/dossier/ChecklistTab.tsx, qui le lisait lui-même, pour que l'onglet de la révision (ligne 41, étape R3) range
// les mêmes points, tirés des mêmes lectures. Les requêtes sont celles de l'écran, dans le même ordre.

export interface LectureDeLaChecklist extends Omit<DonneesDeLaChecklist, 'relevesIncoherents' | 'doublonsTexte' | 'ventesFacturees' | 'caisse'> {
  // Nuls quand leur lecture a échoué — l'échec est journalisé. La Vue d'ensemble les lit alors comme vides, comme elle
  // l'a toujours fait (best-effort) ; la révision, elle, n'affirme rien d'une lecture qu'elle n'a pas.
  relevesIncoherents: ControleReleveBancaire[] | null
  doublonsTexte: DoublonDeTexte[] | null
  // Non nul quand l'une des collections dont dépend un point n'a pas pu être lue en entier : les points portent alors
  // sur une partie du dossier, et leur SILENCE ne prouve plus rien.
  lectureIncomplete: string | null
  // Le motif des seules PIÈCES (validées et à valider) quand leur lecture n'est pas entière : la section « Dossier permanent » de la
  // révision ne dépend que d'elles, des documents et de ses entrées — une autre collection tronquée ne doit pas la taire.
  piecesIncompletes: string | null
  // Les motifs des trois lectures que les tuiles de la Vue d'ensemble comptent seules (relecture adverse du 12/12/2026) : les pièces
  // À VALIDER (« Pièces à valider »), le BROUILLON (« Trésorerie » et le graphique des encaissements), le RELEVÉ (« Relevés »).
  // Une seule tronquée, sa tuile ne dit ni compte, ni montant, ni « aucune » : un compte ne se dit que d'une liste lue en entier.
  piecesAValiderIncompletes: string | null
  ecrituresIncompletes: string | null
  releveIncomplet: string | null
  // Le motif de la seule lecture de l'INVENTAIRE (ligne 35, INV6) quand elle n'est pas entière : la section « Dossier permanent »
  // de la révision ne rapproche ses contrats de l'inventaire (R7) que sur lui — et le dit, sans se taire pour une autre collection.
  inventaireIncomplet: string | null
  // Exercices que le cabinet a marqués clos : une lecture refusée laisse la liste VIDE, donc on continue de réclamer.
  clotureInconnue: string | null
  // Le motif des seuls SOLDES REPORTÉS quand leur lecture n'est pas entière (O33-Q3) : À PART de `lectureIncomplete`, car seul le
  // point de l'ouverture confrontée à la clôture du précédent s'en passe — les autres portent sur tout ce qu'ils lisent —,
  // et son bandeau le dit. La révision y retrouve le motif de ses soldes, sans les relire.
  soldesReportesIncomplets: string | null
  // Les ventes facturées d'un dossier qui a basculé (ligne 28.65, étape VF5f) : la lecture de l'onglet Banque et de l'onglet
  // Écritures, tout ou rien, nulle et jamais faite pour un dossier qui n'a pas basculé. La révision en tire aussi les frais
  // d'un mouvement d'encaissements de sa revue analytique : une lecture que deux écrans comptent s'écrit une fois.
  ventesFacturees: LectureSourcesDesEcrituresDeVente | null
  // Son motif quand elle n'est pas entière : À PART de `lectureIncomplete` — seuls les deux points des ventes facturées se
  // taisent, et leur bandeau le dit ; les autres points portent sur tout ce qu'ils lisent.
  ventesIncompletes: string | null
  // La caisse du dossier (ligne 26.6, étape C3b ; lib/caisseLecture.ts), telle que lue : les points de la caisse s'en tirent,
  // et la révision en tire aussi les recettes de sa revue analytique — une lecture que deux écrans comptent s'écrit une fois.
  // Le drapeau baissé, rien n'est lu (sans appel au réseau) : la caisse est absente.
  caisse: LectureDeLaCaisse
}

// `ventesParLesFactures` : le réglage du dossier, sans valeur par défaut — un dossier qui a basculé lit aussi ses ventes
// facturées (étape VF5f) ; un autre, rien de plus. `plan` : le plan du dossier (ligne 43, conception § 2.4), obligatoire —
// l'ouverture de la banque se cherche au compte de SA banque. `partagees` : les lectures que l'onglet Révision prend une fois pour la
// Vue d'ensemble et Clôture (lib/lecturesPartageesDuDossier.ts), sans valeur par défaut — nulles, la liste lit tout elle-même,
// comme dans la Vue d'ensemble ; d'un autre dossier, jamais prises.
export async function lireLaChecklist(
  dossierId: string,
  ventesParLesFactures: boolean,
  plan: PlanComptable,
  partageesDemandees: LecturesPartagees | null,
): Promise<LectureDeLaChecklist> {
  const partagees = partageesDu(partageesDemandees, dossierId)
  const [
    lectureValidees,
    lectureAValider,
    lectureCotisations,
    lectureLignes,
    lectureImmobilisations,
    lectureNatures,
    lectureCategories,
    lectureEcritures,
    lectureInfos,
    clotures,
    lectureANouveaux,
    lectureEmprunts,
    lectureVentilations,
    lectureReglements,
    lectureVehicules,
    lectureLettrages,
    lectureDeclarations,
    lectureFacturesEmises,
    lectureTransmissions,
    lectureReportes,
    ventesFacturees,
    lectureCaisse,
    lectureInventaire,
    lectureAssuranceMaladie,
  ] = await Promise.all([
    // Les quatre grosses collections sont lues par tranches, triées sur un ordre TOTAL : le
    // plafond de PostgREST ne se signale pas (voir lib/lectureComplete.ts), et cet écran est
    // précisément celui qui prétend dire ce qui MANQUE. Un contrôle qui ne voit qu'une partie du
    // dossier se tait sur le reste — et se taire est exactement ce qu'on attend de lui quand tout
    // va bien : la panne est indiscernable du succès.
    // Partagées dans l'onglet Révision : la lecture même, prise une fois pour Clôture et pour cette liste (sa copie).
    partagees !== null ? copieDe(partagees.piecesValidees) : lireTout<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.piecesAValider) : lireTout<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'a_valider').order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.cotisations) : lireTout<CotisationDeclaree>((debut, fin) =>
      supabase.from('cotisations_declarees').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.lignes) : lireTout<LigneBancaire>((debut, fin) =>
      supabase.from('lignes_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.immobilisations) : lireTout<Immobilisation>((debut, fin) =>
      supabase.from('immobilisations').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.natures) : lireTout<NatureImmobilisation>((debut, fin) =>
      supabase.from('natures_immobilisation').select('*', { count: 'exact' })
        .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
    ),
    lireTout<Categorie>((debut, fin) =>
      supabase.from('categories').select('*', { count: 'exact' })
        .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
    ),
    // Partagé, il part dans l'ordre de Clôture : retrié ici dans celui de cette liste.
    partagees !== null ? copieDe(partagees.brouillon).then(dansLOrdreDesId) : lireTout<EcritureBrouillon>((debut, fin) =>
      supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Par le module partagé, qui REND son erreur : c'est la troisième copie de cette lecture
    // (InformationsTab et ClientInformations sont les deux autres), et la seule qui la jetait
    // encore — parce qu'une entrée de `Promise.all` s'écrit sans `await`, donc hors de portée du
    // scanner qui a corrigé les deux premières.
    chargerInformationsDossier(dossierId),
    partagees !== null ? copieDe(partagees.clotures) : lireAnneesCloturees(dossierId),
    lireTout<ANouveau>((debut, fin) =>
      supabase.from('a_nouveaux').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.emprunts) : lireTout<Emprunt>((debut, fin) =>
      supabase.from('emprunts').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date_debut').order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.ventilations) : lireTout<VentilationBancaire>((debut, fin) =>
      supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.reglements) : lireTout<ReglementGroupe>((debut, fin) =>
      supabase.from('reglements_groupes').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<VehiculeDossier>((debut, fin) =>
      supabase.from('vehicules').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
    ),
    lireTout<LettrageManuel>((debut, fin) =>
      supabase.from('lettrages_manuels').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.declarationsTva) : lireTout<DeclarationTva>((debut, fin) =>
      supabase.from('declarations_tva').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('periode_debut').order('id').range(debut, fin),
    ),
    // Avec la source de leur vente (étape VF6a) : l'exemplaire d'une facture source ne compte nulle part, et les points qui
    // jugent une pièce l'écartent. La même lecture que le pont : une lecture que deux points comptent s'écrit une fois. Et
    // leur montant (étape VF6e) : le symptôme d'une pièce déclarée à tort compare son TTC à celui d'une facture source.
    lireTout<FacturePourJumelle & Pick<FactureEmise, 'source_de_la_vente' | 'montant_ttc'>>((debut, fin) =>
      supabase.from('factures_emises').select('id, dossier_id, statut, type, numero, date_emission, emetteur_siret, superpdp_invoice_id, source_de_la_vente, montant_ttc', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
    ),
    partagees !== null ? copieDe(partagees.transmissions) : lireTout<TransmissionPourJumelle & { id: string }>((debut, fin) =>
      supabase.from('transmissions_factures').select('id, facture_id, canal, hote, flux_id', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Les soldes reportés de chaque exercice validé : l'ouverture de l'exercice qui suit le dernier validé s'y lit, et se
    // confronte à la clôture du précédent (O33-Q3). La lecture de l'onglet Bilan, écrite une fois.
    partagees !== null ? copieDe(partagees.soldesReportes) : lireLesSoldesReportes(dossierId),
    // Ne rejette jamais : refusée, partielle ou d'un autre dossier, elle revient « incomplète », avec son motif.
    ventesParLesFactures ? lireLesSourcesDesEcrituresDeVente(dossierId) : Promise.resolve(null),
    // Ne rejette jamais non plus ; le drapeau baissé, ne touche pas au réseau (la caisse absente).
    partagees !== null ? copieDe(partagees.caisse) : lireLaCaisse(dossierId),
    // L'inventaire (ligne 35, INV6) : ne rejette jamais ; le drapeau `INVENTAIRE_EXPORTE` baissé, sans objet, sans un appel.
    lireLInventaireDesControles(dossierId),
    // Les paiements de l'assurance maladie et leurs associations (NOE6) : ne rejette jamais ; les drapeaux baissés, sans un appel.
    controlesOfferts(CONTROLES_ASSURANCE_MALADIE_PREVUS) ? lireLesPaiementsAssuranceMaladie(dossierId, 'cabinet') : Promise.resolve(null),
  ])
  // Best-effort, comme dans BanqueTab : l'échec est journalisé, et rendu NUL — jamais lu ici comme « aucun écart ».
  // TOUS les contrôles, lus une fois (RELEVE-Q1) : ceux qui ne bouclent pas s'en tirent, et la suite des soldes d'un relevé à
  // l'autre aussi.
  const controlesReleves = await (partagees !== null ? copieDe(partagees.controlesReleves) : chargerControlesReleves(dossierId)).catch((err) => {
    console.error(err)
    return null
  })
  const relevesIncoherents = controlesReleves === null ? null : relevesIncoherentsDe(controlesReleves)
  // Les comptes bancaires du dossier (MCB4) : ne rejette jamais ; le drapeau baissé, `sans_objet`, sans toucher au réseau.
  const comptesBancaires = await lireLesComptesDuDossier(dossierId)
  // Les comptes de la banque du dossier (MCB5, quatrième partie) : le rôle, et le 512 propre de chaque compte bancaire.
  const banque = banqueDesLecteurs(plan, banquesDuDossier(comptesBancaires, plan))
  // Même posture : journalisé, rendu nul.
  const doublonsTexte = await (partagees !== null ? copieDe(partagees.doublonsTexte) : chargerDoublonsDeTexte(dossierId)).catch((err) => {
    console.error(err)
    return null
  })
  // Les notes de frais du client (L3-Q3 (A)) : ne rejette jamais ; le drapeau baissé, sans un appel (sans objet).
  const notesDeFrais = await (partagees !== null ? copieDe(partagees.notesDeFrais) : lireLesNotesDeFraisDesControles(dossierId))
  // Les factures déjà payées à leur émission et leur registre (MANQ2Q1-Q5 (A)) : ne rejette jamais ; le drapeau baissé, sans un
  // appel (sans objet) ; lues en partie, leur point se tait.
  const facturesDejaPayees = await (partagees !== null ? copieDe(partagees.facturesDejaPayees) : lireLesDejaPayeesDesControles(dossierId))
  // Les écritures libres de l'expert-comptable (REL2035-Q3 (A)), pour le point d'un compte sur plusieurs postes : ne rejette
  // jamais ; le drapeau baissé, absentes sans un appel ; illisibles, nulles, et ce point se tait.
  const ecrituresLibres = ecrituresLibresPourLesMoteurs(await (partagees !== null ? copieDe(partagees.ecrituresLibres) : lireLesEcrituresLibres(dossierId)), dossierId)
  // Les sorties du registre (SORTIE6), pour le point des dotations et la 2035 de la revue analytique : ne rejette jamais ; le
  // drapeau baissé, absentes sans un appel ; illisibles, nulles, et `lectureIncomplete` le dit.
  const sortiesLues = lireLesSortiesDImmobilisations(dossierId)
  // Les véhicules aux frais réels (conception 65) : ne rejette jamais ; le drapeau `VEHICULES_AU_REEL_PREVUS` baissé, absents sans un
  // appel. Leur point et la 2035 de la revue analytique s'en tirent ; illisibles, ils le disent, sans suspendre le reste. Ils
  // reçoivent la lecture des sorties ci-dessus, jamais une seconde (SORTIE7) : un seul état des sorties pour toute la liste.
  // Et les parts professionnelles des biens (conception 71, MIXTE3) : ne rejette jamais ; le drapeau baissé, absentes sans un appel.
  const [lectureDesSorties, lectureDesVehicules, lectureDesParts] = await Promise.all([
    sortiesLues, lireLesVehiculesAuReelAvecLesSorties(dossierId, sortiesLues), lireLesPartsProfessionnelles(dossierId),
  ])
  const vehiculesAuReel = vehiculesAuReelDesControles(lectureDesVehicules)
  return {
    notesDeFrais,
    facturesDejaPayees,
    ecrituresLibres,
    vehiculesAuReel,
    partsDesBiens: lectureDesParts.dossierId === dossierId ? partsDesBiensDesControles(lectureDesParts)
      : { etat: 'illisibles', motif: 'les parts professionnelles des biens d’un autre dossier' },
    sorties: sortiesPourLesMoteurs(lectureDesSorties, dossierId),
    conditionsDesSorties: conditionsDesSorties(lectureDesSorties, dossierId),
    // Les bordereaux déjà déposés (BOR6T-Q2 (A)) ne se cherchent qu'au clic du cabinet, dans la Vue d'ensemble : jamais ici.
    bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null,
    // Les fiches des achats hors de France (TVACMP-Q2 (B)) : lues par la Vue d'ensemble seule (pages/dossier/ChecklistTab.tsx).
    fichesHorsDeFrance: null,
    piecesValidees: lectureValidees.lignes,
    piecesAValider: lectureAValider.lignes,
    cotisations: lectureCotisations.lignes,
    lignes: lectureLignes.lignes,
    relevesIncoherents,
    // Une rupture se calcule sur les contrôles ET le relevé : l'un des deux lu en partie, le point se tait.
    controlesReleves: lectureLignes.complete ? controlesReleves : null,
    comptesBancaires,
    doublonsTexte,
    // TOUTES les collections dont dépend un point de cette liste, pas seulement les quatre grosses.
    // `categoriesSansCompte` et `categoriesSansPoste` partent des CATÉGORIES, `ecrituresSansObjet` des
    // IMMOBILISATIONS : une seule tronquée et le point
    // correspondant se TAIT — or se taire est exactement ce que cet écran fait quand tout va bien.
    // C'est le défaut de `ClotureTab`, qui refusait la 2035 « en n'ayant vérifié QUE les pièces ».
    lectureIncomplete: [
      lectureValidees, lectureAValider, lectureCotisations, lectureLignes, lectureImmobilisations,
      lectureNatures, lectureCategories, lectureEcritures, lectureEmprunts, lectureVentilations, lectureReglements,
      lectureVehicules, lectureLettrages, lectureDeclarations, lectureFacturesEmises, lectureTransmissions,
    ].find((l) => !l.complete)?.motif
      // Les comptes bancaires illisibles (MCB4) : les mois manquants suivent la règle du dossier, les ruptures se taisent.
      ?? (comptesBancaires.etat === 'illisible' ? `les comptes bancaires du dossier : ${comptesBancaires.motif}` : null)
      // L'inventaire lu en partie (INV6) : ses points se taisent, la révision n'en propose aucune preuve, et la liste le dit.
      ?? (lectureInventaire.etat === 'incomplete' ? `l’inventaire du dossier : ${lectureInventaire.motif}` : null)
      // Les sorties du registre illisibles (SORTIE6) : le point des dotations se tait, et la révision ne prouve pas le compte 28.
      ?? motifDesSorties(lectureDesSorties),
    // Les paiements de l'assurance maladie (NOE6) n'entrent PAS ici (relecture du 24/11/2026) : refusés ou lus en partie, ils ne
    // taisent que leurs cinq points, que `phraseDuSilence` dit à part — et rien d'un dossier que la section n'offre pas. Ici,
    // ils suspendaient la révision entière et la Vue d'ensemble de tout dossier, même sans activité de santé.
    // L'inventaire lu en entier, ou sans objet (le drapeau baissé, ou lu en partie : le motif est dit au-dessus).
    inventaire: lectureInventaire.etat === 'lu' ? lectureInventaire.inventaire : { etat: 'sans_objet' },
    // Nuls les drapeaux baissés : aucun point de plus. Le relevé lu en entier, ou le rapprochement se tait.
    assuranceMaladie: lectureAssuranceMaladie === null ? null : { lu: lectureAssuranceMaladie, releveComplet: lectureLignes.complete },
    inventaireIncomplet: lectureInventaire.etat === 'incomplete' ? lectureInventaire.motif : null,
    piecesIncompletes: (() => {
      const partielle = [lectureValidees, lectureAValider].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    piecesAValiderIncompletes: lectureAValider.complete ? null : lectureAValider.motif ?? 'lecture incomplète',
    ecrituresIncompletes: lectureEcritures.complete ? null : lectureEcritures.motif ?? 'lecture incomplète',
    releveIncomplet: lectureLignes.complete ? null : lectureLignes.motif ?? 'lecture incomplète',
    facturesEmises: lectureFacturesEmises.lignes,
    // Lues en partie, `lectureIncomplete` le dit : les points se signalent partiels, et la révision se tait.
    facturesSources: facturesSourcesDe(lectureFacturesEmises.lignes),
    transmissions: lectureTransmissions.lignes,
    jumellesPartielles: [lectureValidees, lectureAValider, lectureFacturesEmises, lectureTransmissions].some((l) => !l.complete),
    declarationsTva: lectureDeclarations.lignes,
    declarationsPartielles: !lectureDeclarations.complete,
    lettragesManuels: lectureLettrages.lignes,
    vehicules: lectureVehicules.lignes,
    reglements: lectureReglements.lignes,
    reglementsPartiels: !lectureReglements.complete,
    paiementsPartiels: !lectureLignes.complete || !lectureReglements.complete,
    emprunts: lectureEmprunts.lignes,
    ventilations: lectureVentilations.lignes,
    ventilationsPartielles: !lectureVentilations.complete,
    immobilisations: lectureImmobilisations.lignes,
    natures: lectureNatures.lignes,
    categories: lectureCategories.lignes,
    ecritures: lectureEcritures.lignes,
    info: lectureInfos.informations,
    infoInconnue: lectureInfos.erreur,
    anneesCloturees: clotures.annees,
    clotureInconnue: clotures.erreur,
    // Une ouverture lue à moitié donnerait un solde de départ faux : on n'en tire rien. Ni sur des comptes bancaires qui ne
    // se savent pas (MCB5, quatrième partie) : elle tairait le 512 propre d'un compte.
    ouverture: lectureANouveaux.complete && banque !== null ? ouvertureBanque(lectureANouveaux.lignes, banque) : null,
    ouvertureIncomplete: lectureANouveaux.motif
      ?? (banque === null && comptesBancaires.etat === 'illisible' ? `les comptes bancaires du dossier : ${comptesBancaires.motif}` : null),
    aNouveaux: lectureANouveaux.lignes,
    soldesReportes: lectureReportes.lignes,
    soldesReportesIncomplets: lectureReportes.complete ? null : lectureReportes.motif ?? 'lecture incomplète',
    // Les six lectures dont la confrontation de l'ouverture ne se juge qu'entières : le brouillon, les catégories, les pièces
    // (leur tiers), la reprise et les soldes reportés. Une seule tronquée et un « aucun écart » ne prouverait rien : le point se
    // tait (jamais « pas d'écart » sur une lecture partielle), et les bandeaux de l'écran le disent.
    entreesDeLOuvertureIncompletes: (() => {
      const partielle = [
        lectureEcritures, lectureCategories, lectureValidees, lectureAValider, lectureANouveaux, lectureReportes,
      ].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    // Les deux lectures dont l'état de la DAS2 dépend en plus du relevé et de la caisse : les pièces validées et les catégories (le
    // poste qui fait une pièce d'honoraires). Une seule tronquée et le point de la DAS2 se tait.
    entreesDeLaDas2Incompletes: (() => {
      const partielle = [lectureValidees, lectureCategories].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    // Les lectures dont le point des mouvements rapprochés sans contrepartie dépend (BANQUE-SANSCONTRE-Q1 (A)) : le relevé, les
    // pièces (validées et à valider), le brouillon et les factures émises (les exemplaires des sources). Une seule tronquée et il se tait.
    entreesDesRapprochementsIncompletes: (() => {
      const partielle = [lectureLignes, lectureValidees, lectureAValider, lectureEcritures, lectureFacturesEmises].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    // Les trois lectures dont la confrontation de la reprise au registre dépend (IMMO-Q1) : le registre, les natures (le compte
    // de chaque bien) et la reprise. Une seule tronquée et ses deux points se taisent.
    entreesDeLaRepriseDesBiensIncompletes: (() => {
      const partielle = [lectureImmobilisations, lectureNatures, lectureANouveaux].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    // Et, pour le cumul d'un bien oublié à la reprise confronté au compte 28 (BIENREPRIS4-Q1 (A)), le brouillon aussi.
    entreesDesCumulsApresLaValidationIncompletes: (() => {
      const partielle = [lectureImmobilisations, lectureNatures, lectureANouveaux, lectureEcritures].find((l) => !l.complete)
      return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
    })(),
    ventesFacturees,
    ventesIncompletes: ventesFacturees?.etat === 'incomplete' ? ventesFacturees.motif : null,
    caisse: lectureCaisse,
    // Les lectures dont les points de la caisse ne se jugent qu'entières : ses opérations, le brouillon (leurs écritures), les
    // catégories (le compte d'une recette), le relevé (les versements, les mouvements classés sur la caisse), la reprise (son
    // ouverture) et les ventilations (un versement ventilé en recette). Une caisse absente n'en attend aucune.
    entreesDeLaCaisseIncompletes: !lectureCaisse.enBase ? null
      : !lectureCaisse.complete ? lectureCaisse.motif ?? 'lecture incomplète'
        : (() => {
          // Et, la migration `paiement_par_la_caisse` en base (étape C9b), les pièces des deux piles : l'ensemble du jour d'une
          // recette compte les paiements par la caisse de pièces de VENTE — une pièce non lue ferait paraître une recette « à
          // revoir ». Le drapeau baissé, la liste d'hier.
          const partielle = [lectureEcritures, lectureCategories, lectureLignes, lectureANouveaux, lectureVentilations,
            ...(PAIEMENT_PAR_LA_CAISSE_EXPORTE ? [lectureValidees, lectureAValider] : [])]
            .find((l) => !l.complete)
          return partielle === undefined ? null : partielle.motif ?? 'lecture incomplète'
        })(),
  }
}
