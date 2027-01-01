import { useEffect, useRef, useState, type FormEvent } from 'react'
import { avisDuSiretDuDossier } from '../../lib/siretDuDossier'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { supprimerDossierDefinitivement, messageNettoyage } from '../../lib/suppressionDossier'
import ConfirmationSuppression from '../../components/ConfirmationSuppression'
import ChampNombre from '../../components/ChampNombre'
import type { InformationsDossier, VehiculeType } from '../../lib/types'
import type { ModeleComptable } from '../../lib/engagement'
import type { LectureDuPlan } from '../../lib/planComptable'
import VehiculesCard from './VehiculesCard'
import SauvegardeCard from './SauvegardeCard'
import { auteurDeLaSauvegarde } from '../../lib/affectationsHorsDeLaSauvegarde'
import BalanceCard from './BalanceCard'
import CategoriesDuDossierCard from './CategoriesDuDossierCard'
import SourceDesVentesCard, { type ReglageRendu } from './SourceDesVentesCard'
import NumerotationDesFacturesCard from './NumerotationDesFacturesCard'
import HausseDuChiffreDAffairesCard from './HausseDuChiffreDAffairesCard'
import ComptesBancairesCard from './ComptesBancairesCard'
import PremiereAnneeTenueCard from './PremiereAnneeTenueCard'
import CodeNafCard from './CodeNafCard'
import DossierDuCabinetCard from './DossierDuCabinetCard'
import LettresDeMissionCard from './LettresDeMissionCard'
import MissionsEnVigueurCard from './MissionsEnVigueurCard'
import { useDesignationDuDossier, useFacturesQuiPartent } from '../../lib/dossierDuCabinetLecture'
import { DOSSIER_DU_CABINET_PREVU, ceQuePerdLeDossierDuCabinet, refusDeLaSuppression } from '../../lib/dossierDuCabinet'
import DepartDuClientCard from './DepartDuClientCard'
import { useDepartDuDossier } from '../../lib/departDuClientLecture'
import { DEPART_DU_CLIENT_PREVU, ceQueLaSuppressionPerd, exercicesSansPaquet, refusDeLaSuppressionAuDepart } from '../../lib/departDuClient'
import { aujourdHuiAParis } from '../../lib/format'
import { PREMIERE_ANNEE_TENUE_PREVUE } from '../../lib/premiereAnneeTenue'
import { messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { PAIEMENTS_ASSURANCE_MALADIE_PREVUS } from '../../lib/paiementsAssuranceMaladie'
import { importsDeLaLecture, phraseDeLaSectionAuCabinet, sectionAssuranceMaladie } from '../../lib/sectionAssuranceMaladie'
import type { ExercicesClosOuValides } from '../../lib/phraseDeLaPremiereAnnee'
import { useUnImportDuFacture } from '../../lib/lectureDuFactureAssuranceMaladie'
import { useLesPaiementsAssuranceMaladie } from '../../lib/lecturePaiementsAssuranceMaladie'
import ModeleDuCabinetDossierCarte from './ModeleDuCabinetDossierCarte'
import { PurgeDesConversationsDeLAssistant, PurgeDesEmpreintesAssuranceMaladie } from './PurgesDeMinimisation'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import {
  RENVOI_AVANT_LA_SUPPRESSION, rappelDeLaCopieAvantLaSuppression, rappelDeLaSauvegarde, type SauvegardeDeLOnglet,
} from '../../lib/avantLaSuppression'
import type { LectureDesCopies } from '../../lib/copieDesFichiers'
import { lireLesCopiesDuCabinet } from '../../lib/copieDesFichiersLecture'
import type { DerniereSauvegarde } from '../../lib/sauvegardesTelechargees'
import { lireLaDerniereSauvegardeDuDossier } from '../../lib/sauvegardesTelechargeesLecture'
import {
  chargerInformationsDossier, enregistrerInformationsDossier, INFORMATIONS_PAS_ENCORE_RENSEIGNEES, PHRASE_DU_VEHICULE_DECLARE,
} from '../../lib/informationsDossier'
import {
  IDENTITE_NON_ENREGISTREE, IDENTITE_RELUE, PHRASE_IDENTITE_LEGALE_NON_LUE, saisieRealignee, phraseIdentiteLegale,
  choixDeForme, colonnesEcrites, ecritureQuiPart, estEntrepreneurIndividuel, identiteDepuisLaReponse, identiteLegaleLue,
  phraseDuCapitalRemisANul, propositionDeDenomination, refusDeLIdentite, refusDeLaBase, REGLES_DU_CAPITAL, saisieDepuisLaLigne,
  type IdentiteRendue, type SaisieIdentite,
} from '../../lib/identiteLegaleVue'
import { LIBELLE_ADRESSE_IDENTITE, LIBELLE_DENOMINATION_IDENTITE, LIBELLE_RCS_VILLE_IDENTITE } from '../../lib/droitsAcces'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { COLONNE_DE_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import { typo } from '../../lib/typographie'

// Informations déclaratives saisies une fois par le cabinet (ou récupérées auprès du client) plutôt
// que déduites d'un document — un type de véhicule ou l'existence de tickets-restaurant ne se lit pas
// de manière fiable dans un relevé bancaire. Alimentent la Vue d'ensemble (justificatifs à obtenir) ; les jours travaillés
// (jours_travailles_an) ne servent encore à aucun calcul, et la carte le dit.
//
// Porte aussi la "zone dangereuse" du dossier (ses renvois à la sauvegarde et à la copie des fichiers attestée, SAUV-Q1 (A),
// puis la suppression définitive) — pas un onglet à
// part : une action aussi rare mérite d'être au bout du même écran de réglages plutôt que de justifier
// sa propre entrée de menu.
//
// SIRET/adresse (identité légale du dossier) : jusqu'ici saisis uniquement à la création du dossier
// (voir DossiersList), sans aucun moyen de les corriger ensuite — un vrai manque, découvert quand un
// SIRET manquant a bloqué une émission Super PDP sans qu'il y ait où le renseigner après coup. Vivent
// ici plutôt que dans "Informations du client" ci-dessous (données déclaratives différentes, propre
// table `informations_dossier`) : siret/adresse sont des colonnes de `dossiers` lui-même.
//
// L'identité LÉGALE (espace client, étape A5b2) vit dans la même carte et dans la même écriture : la dénomination imprimée,
// la ville du greffe, la forme juridique de l'INSEE et le capital, que la migration `parametres_facturation` a posés sur
// `dossiers` (lib/identiteLegaleVue.ts dit ce que la carte en montre ; lib/parametresFacturation.ts, ce que la base refuse).
// Une colonne ABSENTE de la lecture du dossier (`undefined`) n'est pas une colonne nulle : les quatre champs ne s'offrent
// pas, et l'écriture ne porte alors que le SIRET et l'adresse.
interface Props {
  dossierId: string
  dossierNom: string
  dossierSiret: string | null
  dossierAdresse: string | null
  // Le cabinet du dossier, tel que la page l'a lu (`null` : pas encore lu) : la carte « Modèle de plan du cabinet » lit son modèle.
  dossierCabinetId: string | null
  // L'identité légale, telle que `DossierDetail` l'a lue : `undefined` quand la lecture ne portait pas la colonne.
  dossierDenomination: string | null | undefined
  dossierRcsVille: string | null | undefined
  dossierFormeJuridique: string | null | undefined
  dossierCapital: number | null | undefined
  // Le code NAF, tel que `DossierDetail` l'a lu (`undefined` : pas lu) : la phrase de la section des paiements de l'assurance
  // maladie, offerte sur un code de santé seulement (NOE4-Q1 (C)), et la carte « Code NAF (APE) », qui ne s'offre pas sans lui.
  dossierCodeNaf: string | null | undefined
  // Le code NAF et son libellé TELS QUE LA BASE LES A RENDUS après leur saisie, et la version du dossier qu'elle a posée (VERS-Q2).
  onCodeNafUpdated: (modification: { code_naf: string | null; libelle_naf: string | null; updated_at?: string }) => void
  // La première année que le cabinet tient pour ce dossier (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts), telle que `DossierDetail` l'a
  // lue : nulle quand il ne l'a pas dite, `undefined` quand la lecture ne portait pas la colonne (le dossier pas encore lu, ou la
  // colonne absente) — la carte ne s'offre pas : nulle, elle écraserait d'une valeur qu'elle ignore. Sans valeur par défaut.
  dossierPremiereAnneeTenue: number | null | undefined
  // Les exercices clos et les exercices validés, à part, tels que `DossierDetail` les a lus : la phrase de la carte « Première année
  // tenue » ne réclame pas l'exercice précédent clos, et dit que le client réclame encore celui qui n'est que validé
  // (an-exercice-propose#1, jourb-2#1). Sans valeur par défaut.
  exercicesClosOuValides: ExercicesClosOuValides
  // Le modèle comptable du dossier : le forfait kilométrique s'écrit face au compte du dirigeant qu'il désigne
  // (voir VehiculesCard).
  modele: ModeleComptable
  // Les colonnes écrites, TELLES QUE LA BASE LES A RENDUES (les six, ou le SIRET et l'adresse seuls).
  // Et la version du dossier que la base a posée en les écrivant (VERS-Q2) : la page la garde, le geste suivant part d'elle.
  onIdentiteUpdated: (identite: Partial<IdentiteRendue> & { updated_at?: string }) => void
  // La première année tenue TELLE QUE LA BASE L'A RENDUE, et la version du dossier qu'elle a posée en l'écrivant (VERS-Q2).
  onPremiereAnneeTenueUpdated: (modification: { premiere_annee_tenue: number | null; updated_at?: string }) => void
  // La version du dossier lu (`updated_at`, tenue par la base, VERS-Q1), que l'enregistrement de l'identité retient (VERS-Q2).
  // Nulle, le dossier n'est pas lu : la base refuse, rien n'est écrasé. Sans valeur par défaut.
  versionDuDossier: string | null
  // Relit la ligne du dossier, quand l'enregistrement de l'identité n'a rien écrit : changée depuis, ou refusée.
  onDossierARelire: () => void
  // La source des ventes, telle que la base l'a rendue après la bascule (carte « Source des ventes », étape VF8b), pour le
  // dossier écrit : la page la fusionne dans sa ligne, et les onglets qui la lisent la voient sans relecture.
  onReglageUpdated: (dossierId: string, reglage: ReglageRendu) => void
  // Le plan comptable relu après son réglage par la reprise d'une balance (carte de la balance, PC6), pour le dossier
  // réglé : la page le prend, et tous les onglets composent sur lui.
  onPlanRelu: (dossierId: string, lecture: LectureDuPlan) => void
  // La conservation posée ou levée par la carte du départ (INAL5) : la coque du dossier relit la sienne, et son avis suit.
  onDepartEcrit: () => void
}

export default function InformationsTab({
  dossierId, dossierNom, dossierSiret, dossierAdresse, dossierCabinetId, dossierDenomination, dossierRcsVille, dossierFormeJuridique, dossierCapital,
  dossierCodeNaf, onCodeNafUpdated, dossierPremiereAnneeTenue, exercicesClosOuValides, modele, onIdentiteUpdated, onPremiereAnneeTenueUpdated, versionDuDossier, onDossierARelire,
  onReglageUpdated, onPlanRelu, onDepartEcrit,
}: Props) {
  const { estChef, isSuperAdmin } = useAuth()
  const navigate = useNavigate()
  // LE DOSSIER DU CABINET (ligne 47, LM2) : lu ici, une fois, pour la carte qui le désigne et pour la zone dangereuse, qui ne
  // l'offre pas à la suppression (lib/dossierDuCabinetLecture.ts ; `null` tant que la lecture n'est pas revenue, et toujours
  // le drapeau baissé). La carte relit après un geste par le compteur.
  const [relectureDesignation, setRelectureDesignation] = useState(0)
  const designation = useDesignationDuDossier(dossierId, relectureDesignation)
  // LE DÉPART D'UN CLIENT (ligne 44, INAL5) : lu ici, une fois, pour la carte du départ et pour la zone dangereuse, qui dit
  // avant le clic la conservation qui court et les paquets d'archive qui manquent, et que la confirmation nomme
  // (lib/departDuClientLecture.ts ; `null` tant que la lecture n'est pas revenue, et toujours le drapeau baissé). La
  // suppression les relit elle-même avant de vider le stockage.
  const [relectureDepart, setRelectureDepart] = useState(0)
  const depart = useDepartDuDossier(dossierId, relectureDepart)
  // LES IMPORTS DES PAIEMENTS DE L'ASSURANCE MALADIE (NOE4Q1-Q2 (A)) : la section reste offerte dès qu'un import existe, quel
  // que soit le code NAF, et la carte de la section le dit. La lecture de l'onglet Banque, la même ; rien sous le drapeau
  // baissé. Pas revenue, refusée ou partielle sans ligne : la phrase dit ce que le code seul décide.
  const paiementsAssuranceMaladie = useLesPaiementsAssuranceMaladie(dossierId, 'cabinet')
  // Les modules du cabinet du dossier : les deux purges de minimisation sont des sections de leurs modules (RGPD5-Q1 et Q2).
  const { ouverts: modulesOuverts } = useModulesOuverts()
  // PURGE-Q1 (A) : un import du facturé LU offre aussi la purge des empreintes, quel que soit le code NAF — jamais lu hors du module.
  const importDuFactureLu = useUnImportDuFacture(dossierId, estOuvert('assurance_maladie', modulesOuverts))
  const departLu = depart?.etat === 'lue' && depart.dossierId === dossierId ? depart : null
  // LM1-Q1 (B) : le chef du cabinet supprime aussi le dossier du cabinet, ses factures avec lui ; la confirmation NOMME ces
  // factures (leur nombre et leurs numéros), lues en entier — sinon la suppression ne s'offre pas. Avant que la désignation
  // soit lue, rien ne s'offre non plus : la confirmation ne saurait pas s'il faut les nommer.
  const designationLue = designation?.etat === 'lue' && designation.dossierId === dossierId ? designation : null
  const estLeDossierDuCabinet = designationLue !== null && designationLue.dossierActuel === dossierId
  const facturesQuiPartent = useFacturesQuiPartent(dossierId, estLeDossierDuCabinet, relectureDesignation)
  const facturesLues = facturesQuiPartent?.etat === 'lue' && facturesQuiPartent.dossierId === dossierId
    ? facturesQuiPartent.factures : null
  const refusDuDossierDuCabinet = !DOSSIER_DU_CABINET_PREVU
    ? null
    : designationLue === null
      ? designation?.etat === 'illisible'
        ? `La désignation du dossier du cabinet n’a pas pu être lue (${designation.motif}) : la suppression attend sa lecture.`
        : 'La désignation du dossier du cabinet se lit : la suppression attend sa lecture.'
      : refusDeLaSuppression({ estLeDossierDuCabinet, chefDuCabinet: estChef || isSuperAdmin })
        ?? (estLeDossierDuCabinet && facturesLues === null
          ? facturesQuiPartent?.etat === 'illisible'
            ? `Les factures du dossier du cabinet n’ont pas pu être lues (${facturesQuiPartent.motif}) : la suppression attend `
              + 'leur lecture, sa confirmation les nomme.'
            : 'Les factures du dossier du cabinet se lisent : la suppression attend leur lecture, sa confirmation les nomme.'
          : null)
  const suppressionRefusee = refusDuDossierDuCabinet
    ?? (departLu !== null
      ? refusDeLaSuppressionAuDepart({
        superAdministrateur: isSuperAdmin, conservation: departLu.conservation, exercices: departLu.exercices,
        paquets: departLu.paquets, jour: aujourdHuiAParis(),
      })
      // Pas encore lu, ou illisible : la suppression ne s'offre pas — sa confirmation ne saurait pas nommer ce qu'elle perd.
      : DEPART_DU_CLIENT_PREVU
        ? depart?.etat === 'illisible'
          ? `Les paquets d’archive et la conservation du dossier n’ont pas pu être lus (${depart.motif}) : la suppression attend leur lecture.`
          : 'Les paquets d’archive et la conservation du dossier se lisent : la suppression attend leur lecture.'
        : null)
  const ceQuePerdLeDossier = estLeDossierDuCabinet && facturesLues !== null ? ceQuePerdLeDossierDuCabinet(facturesLues) : ''
  const ceQuePerdLaSuppression = departLu !== null
    ? ceQueLaSuppressionPerd({
      exercices: departLu.exercices, conservation: departLu.conservation, jour: aujourdHuiAParis(),
      manquants: exercicesSansPaquet(departLu.exercices, departLu.paquets, aujourdHuiAParis()),
    })
    : ''
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // Les quatre colonnes ont-elles été LUES ? Sinon l'écran ne les offre pas et ne les écrit pas.
  const ligneLue = {
    siret: dossierSiret, adresse: dossierAdresse, denomination_imprimee: dossierDenomination, rcs_ville: dossierRcsVille,
    forme_juridique: dossierFormeJuridique, capital: dossierCapital,
  }
  const identiteLue = identiteLegaleLue(ligneLue)
  const [saisie, setSaisie] = useState<SaisieIdentite>(() => saisieDepuisLaLigne(ligneLue))
  // Le capital ENREGISTRÉ, que la carte dit effacer pour un entrepreneur individuel : lu avec le dossier, puis tel que la
  // base l'a rendu après chaque écriture (le parent le fusionne aussi, mais l'écran n'attend pas son rendu pour le dire juste).
  const [capitalEnregistre, setCapitalEnregistre] = useState(dossierCapital)
  const [savingIdentite, setSavingIdentite] = useState(false)
  const [erreurIdentite, setErreurIdentite] = useState<string | null>(null)
  const [identiteEnregistree, setIdentiteEnregistree] = useState(false)
  // Un refus sans ligne fait relire le dossier (informations-dossier#2) : la ligne d'où la saisie partait et la version d'alors se
  // gardent ; la relecture revenue sous une autre version, les champs que le cabinet n'a pas retouchés reprennent la ligne relue
  // (`saisieRealignee`), avant tout autre rendu — un second « Enregistrer » n'écrase plus ce qui a changé ailleurs.
  const [aConfronter, setAConfronter] = useState<{ version: string | null; avant: SaisieIdentite } | null>(null)
  if (aConfronter !== null && versionDuDossier !== aConfronter.version) {
    const relue = saisieDepuisLaLigne(ligneLue)
    setSaisie((s) => saisieRealignee(s, aConfronter.avant, relue))
    setCapitalEnregistre(dossierCapital)
    setAConfronter(null)
    setErreurIdentite(IDENTITE_RELUE)
  }
  // Le verrou d'exécution de l'identité, en `useRef` : `savingIdentite` ne prend effet qu'au rendu suivant, et deux clics du
  // même rendu écrivaient deux fois.
  const identiteEnCours = useRef(false)
  const avisDuSiret = avisDuSiretDuDossier(saisie.siret)

  // SAUV-Q1 (A) : la zone dangereuse renvoie à la sauvegarde et à la copie des fichiers attestée (lib/avantLaSuppression.ts),
  // et la confirmation rappelle leur date. La sauvegarde téléchargée depuis cet onglet, gardée avec son dossier (l'onglet ne se
  // remonte pas d'un dossier à l'autre) : son nom et ses réserves, que la base ne garde pas.
  const [sauvegardeDeLOnglet, setSauvegardeDeLOnglet] = useState<{ dossierId: string; sauvegarde: SauvegardeDeLOnglet } | null>(null)
  const sauvegardeFaite = sauvegardeDeLOnglet !== null && sauvegardeDeLOnglet.dossierId === dossierId ? sauvegardeDeLOnglet.sauvegarde : null
  // SAUVQ1-Q1 (A) : la dernière sauvegarde téléchargée que la base garde, gardée avec le dossier pour lequel elle a été lue ;
  // nulle tant qu'elle n'est pas revenue (le rappel le dit, jamais « aucune »).
  const [derniereLue, setDerniereLue] = useState<{ dossierId: string; derniere: DerniereSauvegarde } | null>(null)
  // La dernière copie des fichiers du cabinet du dossier, gardée avec le cabinet pour lequel elle a été lue ; nulle tant
  // qu'elle n'est pas revenue.
  const [copies, setCopies] = useState<{ cabinetId: string; lecture: LectureDesCopies } | null>(null)
  // Relecture adverse du 30/11/2026 : les deux dates se RELISENT à l'ouverture de la confirmation. Lues une seule fois au
  // montage, elles disaient « aucune sauvegarde gardée en base », ou une date d'avant, alors qu'une sauvegarde avait été
  // téléchargée depuis, d'un autre onglet, par un autre membre ou un autre jour — ce que SAUVQ1-Q1 (A) voulait rappeler.
  const [relectureDesRappels, setRelectureDesRappels] = useState(0)
  const [confirmerSuppression, setConfirmerSuppression] = useState(false)
  const [suppressionEnCours, setSuppressionEnCours] = useState(false)
  const [suppressionErreur, setSuppressionErreur] = useState<string | null>(null)
  // Le verrou d'exécution de la suppression, en `useRef` : l'état ci-dessus ne prend effet qu'au rendu suivant, et deux clics
  // du même rendu passaient. Deux suppressions courent l'une contre l'autre dans le stockage, et la seconde — qui ne trouve
  // plus les fichiers que la première vient de retirer — dit qu'ils sont RESTÉS, sur un dossier proprement supprimé.
  const suppressionEnVol = useRef(false)
  // Ce que le nettoyage du stockage n'a pas su faire. Séparé de `suppressionErreur` : le dossier EST
  // supprimé, ce n'est donc pas un échec à réessayer mais un reste à signaler.
  const [resteStockage, setResteStockage] = useState<string | null>(null)

  const [vehiculeType, setVehiculeType] = useState<VehiculeType>('aucun')
  const [vehiculeLibelle, setVehiculeLibelle] = useState('')
  const [joursTravailles, setJoursTravailles] = useState('')
  const [ticketsRestaurant, setTicketsRestaurant] = useState(false)
  const [chequesVacances, setChequesVacances] = useState(false)
  const [notes, setNotes] = useState('')
  // « On n'a pas pu lire » et « il n'y a rien à lire » donnent le même formulaire vide. Tant que ce
  // drapeau est levé, enregistrer écraserait ce qu'on ignore (voir lib/informationsDossier.ts).
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  // La ligne lue, que l'enregistrement retient (VERS-Q1, lib/informationsDossier.ts) ; nulle, il insère.
  const [informationsLues, setInformationsLues] = useState<InformationsDossier | null>(null)
  const enregistrementEnCours = useRef(false)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // `relecture` : après un enregistrement, l'onglet reste affiché le temps de la relecture. Le « Chargement… » d'une première
  // lecture démontait toutes les cartes de l'onglet — leur saisie en cours perdue, la page ramenée en haut (relecture adverse du
  // 12/12/2026).
  // `garderLaSaisie` : la ligne lue (sa version) se relit, mais le formulaire reste tel que le cabinet l'a tapé (après une réponse perdue).
  async function load(relecture = false, garderLaSaisie = false) {
    const courante = commencerLecture()
    if (!relecture) setLoading(true)
    const { informations, erreur } = await chargerInformationsDossier(dossierId)
    if (!courante()) return
    setErreurChargement(erreur)
    setInformationsLues(informations)
    if (informations && !garderLaSaisie) {
      setVehiculeType(informations.vehicule_type)
      setVehiculeLibelle(informations.vehicule_libelle ?? '')
      setJoursTravailles(informations.jours_travailles_an != null ? String(informations.jours_travailles_an) : '')
      setTicketsRestaurant(informations.tickets_restaurant)
      setChequesVacances(informations.cheques_vacances)
      setNotes(informations.notes ?? '')
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [dossierId])

  // Ce que l'enregistrement refuserait, dit avant le clic (lib/identiteLegaleVue.ts : le module juge, jamais l'écran).
  const refusIdentite = refusDeLIdentite(saisie, identiteLue)
  const proposition = identiteLue ? propositionDeDenomination(dossierNom, saisie) : null
  const phraseCapital = identiteLue ? phraseDuCapitalRemisANul(saisie, capitalEnregistre) : null
  const entrepreneurIndividuel = estEntrepreneurIndividuel(saisie.forme)

  function changerSaisie(modification: Partial<SaisieIdentite>) {
    setSaisie((precedente) => ({ ...precedente, ...modification }))
    setIdentiteEnregistree(false)
  }

  async function enregistrerIdentite(e: FormEvent) {
    e.preventDefault()
    // Posé avant le `try` : dedans, le `return` du deuxième clic sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (identiteEnCours.current) return
    // Seconde ceinture : le bouton est déjà grisé sous un refus.
    if (refusIdentite) return
    identiteEnCours.current = true
    setSavingIdentite(true)
    setErreurIdentite(null)
    setIdentiteEnregistree(false)
    try {
      // Une seule écriture pour les six colonnes, relue avec la ligne modifiée : une policy qui écarte la ligne ne lève rien,
      // et PostgREST rend un succès sur zéro ligne — sans ligne rendue, rien n'est écrit et la carte ne le prétend pas.
      // VERS-Q2 (30/11/2026) : la version du dossier lu se retient — une identité changée depuis, d'un autre onglet, n'est plus
      // écrasée en entier sans un mot — et la ligne rendue porte la nouvelle, que la page garde ; sans ligne, le dossier se relit.
      const { data, error: updateError } = await retenirLaVersionLue(
        supabase.from('dossiers').update(ecritureQuiPart(saisie, identiteLue)).eq('id', dossierId),
        { updated_at: versionDuDossier }, colonnesRetenues('dossiers', []),
      ).select(`${colonnesEcrites(identiteLue)}, ${COLONNE_DE_VERSION}`).maybeSingle()
      if (updateError) {
        setErreurIdentite(refusDeLaBase(updateError, 'L’identité du dossier n’a pas pu être enregistrée.'))
        // Sans réponse revenue (relecture adverse du 12/12/2026), la base a pu écrire, et changer la version du dossier : la page le
        // relit — sinon l'essai suivant partirait d'une version remplacée et serait refusé « changé depuis ».
        if (estUneCoupureDuReseau(updateError)) onDossierARelire()
        return
      }
      if (!data) {
        setErreurIdentite(IDENTITE_NON_ENREGISTREE)
        setAConfronter({ version: versionDuDossier, avant: saisieDepuisLaLigne(ligneLue) })
        onDossierARelire()
        return
      }
      // Écrite, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      if (versionRendue(data) === null) onDossierARelire()
      const rendue = data as unknown as Partial<IdentiteRendue> & { updated_at?: string }
      const relue = identiteDepuisLaReponse(rendue, identiteLue)
      setSaisie(saisieDepuisLaLigne(relue))
      setCapitalEnregistre(relue.capital)
      setIdentiteEnregistree(true)
      onIdentiteUpdated(rendue)
    } catch (err) {
      setErreurIdentite(refusDeLaBase(err, 'L’identité du dossier n’a pas pu être enregistrée.'))
      if (estUneCoupureDuReseau(err)) onDossierARelire()
    } finally {
      identiteEnCours.current = false
      setSavingIdentite(false)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    // Enregistrer ce qu'on n'a pas su lire, c'est l'écraser : l'enregistrement porte tous les champs et le
    // formulaire est resté sur ses valeurs par défaut. Seconde ceinture, le bouton étant déjà grisé.
    if (erreurChargement) return
    // Le verrou d'exécution : sans ligne lue, l'enregistrement INSÈRE (VERS-Q1), et deux envois du même rendu se heurteraient.
    if (enregistrementEnCours.current) return
    enregistrementEnCours.current = true
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const erreur = await enregistrerInformationsDossier(dossierId, {
        vehiculeType, vehiculeLibelle, joursTravailles, ticketsRestaurant, chequesVacances, notes,
      }, informationsLues)
      if (erreur) {
        setError(messageErreur(erreur))
        // Changées depuis la lecture : la ligne se relit, pour que le prochain enregistrement parte de ce que la base porte.
        // Attendue sous le verrou : un second envoi ne part que de la ligne relue.
        if (erreur.changee) await load(true)
        // Réponse perdue (relecture adverse du 13/12/2026) : la base a pu écrire. Sans relecture, la ligne lue serait périmée — le
        // réessai dirait « rien n'est enregistré » d'une saisie écrite, ou, sans ligne lue, heurterait la contrainte unique. La
        // saisie du cabinet n'est pas remplacée : elle reste à lui de la reprendre ou de la garder.
        else if (erreur.coupee) await load(true, true)
        return
      }
      setSaved(true)
      await load(true)
    } catch (err) {
      setError(messageErreur(err))
      if (estUneCoupureDuReseau(err)) await load(true, true)
    } finally {
      enregistrementEnCours.current = false
      setSaving(false)
    }
  }

  // La dernière copie des fichiers du cabinet du dossier (SAUV-Q1 (A)) : lue une fois par cabinet, pour la zone dangereuse et
  // la confirmation. Sans cabinet connu, elle ne se lit pas, et le rappel le dit.
  useEffect(() => {
    if (!dossierCabinetId) return
    let annule = false
    void lireLesCopiesDuCabinet(dossierCabinetId).then((lecture) => {
      if (!annule) setCopies({ cabinetId: dossierCabinetId, lecture })
    })
    return () => { annule = true }
  }, [dossierCabinetId, relectureDesRappels])
  // La dernière sauvegarde gardée en base (SAUVQ1-Q1 (A)) : lue une fois par dossier, pour la zone dangereuse et la
  // confirmation. Le module ne lève jamais : une lecture ratée revient « illisible ».
  useEffect(() => {
    let annule = false
    void lireLaDerniereSauvegardeDuDossier(dossierId).then((derniere) => {
      if (!annule) setDerniereLue({ dossierId, derniere })
    })
    return () => { annule = true }
  }, [dossierId, relectureDesRappels])
  const derniereSauvegarde: DerniereSauvegarde | null = derniereLue !== null && derniereLue.dossierId === dossierId ? derniereLue.derniere : null
  const copiesLues: LectureDesCopies | null = !dossierCabinetId
    ? { lue: false, motif: 'le cabinet du dossier n’est pas connu' }
    : copies !== null && copies.cabinetId === dossierCabinetId ? copies.lecture : null
  const rappelAvantLaSuppression = `${rappelDeLaSauvegarde(sauvegardeFaite, derniereSauvegarde)} ${rappelDeLaCopieAvantLaSuppression(copiesLues)}`

  // La confirmation s'ouvre sur des dates RELUES : « pas encore lue » le temps qu'elles reviennent, jamais celles du montage.
  function ouvrirLaConfirmation() {
    setDerniereLue(null)
    setCopies(null)
    setRelectureDesRappels((n) => n + 1)
    setConfirmerSuppression(true)
  }

  async function confirmerEtSupprimer() {
    if (suppressionEnVol.current) return
    suppressionEnVol.current = true
    setSuppressionEnCours(true)
    setSuppressionErreur(null)
    try {
      // La désignation se relit dans la fonction, avant tout retrait du stockage : ce que la carte a lu peut avoir changé.
      // Les factures que la confirmation a nommées partent avec elle : la fonction les relit et refuse sur un écart.
      const bilan = await supprimerDossierDefinitivement(dossierId, {
        superAdministrateur: isSuperAdmin,
        facturesNommees: estLeDossierDuCabinet && facturesLues !== null ? facturesLues.map((f) => f.id) : undefined,
      })
      // Le dossier est parti ; il ne reste qu'à DIRE ce que le stockage a gardé. Naviguer tout de
      // suite emporterait le message avec l'écran, donc on attend un acquittement — c'est la seule
      // occasion de le lire, plus aucun écran ne pouvant retrouver ces fichiers ensuite.
      const reste = messageNettoyage(bilan)
      if (reste) {
        setConfirmerSuppression(false)
        setResteStockage(reste)
        return
      }
      navigate('/dossiers')
    } catch (err) {
      setSuppressionErreur(messageErreur(err, 'La suppression a échoué.'))
    } finally {
      suppressionEnVol.current = false
      setSuppressionEnCours(false)
    }
  }

  if (loading) return <p className="muted">Chargement…</p>

  return (
    <>
    {resteStockage && (
      <div className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Des fichiers sont restés dans le stockage</h3>
        <p className="error-text">{typo(resteStockage)}</p>
        <button type="button" className="btn" onClick={() => navigate('/dossiers')}>
          J'ai compris — revenir à la liste
        </button>
      </div>
    )}
    <div className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Identité du dossier</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        SIRET et adresse de « {dossierNom} » — repris automatiquement sur chaque nouvelle facture émise
        et requis pour la transmettre par une plateforme agréée.
      </p>
      <p className="muted" style={{ marginTop: -4 }}>
        {typo(identiteLue ? phraseIdentiteLegale() : PHRASE_IDENTITE_LEGALE_NON_LUE)}
      </p>
      <form onSubmit={enregistrerIdentite}>
        <div className="field-row">
          <div className="field">
            <label htmlFor="identite-siret">SIRET</label>
            <input id="identite-siret" value={saisie.siret} onChange={(e) => changerSaisie({ siret: e.target.value })} placeholder="14 chiffres"
              aria-describedby={avisDuSiret ? 'identite-siret-avis' : undefined} />
            {/* Un SIRET mal formé se dit, sans retenir l'enregistrement (lib/siretDuDossier.ts). */}
            {avisDuSiret && <span id="identite-siret-avis" className="error-text" style={{ fontSize: '0.82rem' }}>{avisDuSiret}</span>}
          </div>
        </div>
        <div className="field">
          <label htmlFor="identite-adresse">{LIBELLE_ADRESSE_IDENTITE}</label>
          <textarea id="identite-adresse" rows={2} value={saisie.adresse} onChange={(e) => changerSaisie({ adresse: e.target.value })} />
        </div>
        {identiteLue && (
          <>
            <div className="field">
              <label htmlFor="identite-denomination">{LIBELLE_DENOMINATION_IDENTITE}</label>
              <input
                id="identite-denomination" value={saisie.denomination}
                onChange={(e) => changerSaisie({ denomination: e.target.value })}
              />
            </div>
            {proposition && (
              <div className="note-info">
                <p style={{ margin: '0 0 8px' }}>{proposition.raison}</p>
                <button
                  type="button" className="btn btn-outline btn-sm"
                  onClick={() => changerSaisie({ denomination: proposition.texte })}
                >
                  Utiliser « {proposition.texte} »
                </button>
              </div>
            )}
            <div className="field">
              <label htmlFor="identite-rcs-ville">{LIBELLE_RCS_VILLE_IDENTITE}</label>
              <input id="identite-rcs-ville" value={saisie.rcsVille} onChange={(e) => changerSaisie({ rcsVille: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="identite-forme">Forme juridique</label>
              <select id="identite-forme" value={saisie.forme} onChange={(e) => changerSaisie({ forme: e.target.value })}>
                {choixDeForme(saisie.forme).map((c) => <option key={c.valeur} value={c.valeur}>{c.libelle}</option>)}
              </select>
            </div>
            {!entrepreneurIndividuel && (
              <div className="field">
                <label htmlFor="identite-capital">Capital social (en euros, facultatif)</label>
                <ChampNombre
                  id="identite-capital" regles={REGLES_DU_CAPITAL} value={saisie.capital} placeholder="par exemple 150 000,00"
                  onChange={(e) => changerSaisie({ capital: e.target.value })} style={{ maxWidth: 240 }}
                />
              </div>
            )}
            {phraseCapital && <p className="note-info">{phraseCapital}</p>}
          </>
        )}
        {refusIdentite && <p className="error-text">{typo(refusIdentite.message)}</p>}
        {erreurIdentite && <p className="error-text">{typo(erreurIdentite)}</p>}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button className="btn btn-primary btn-sm" type="submit" disabled={savingIdentite || refusIdentite !== null}>
            {savingIdentite ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {identiteEnregistree && <span className="muted">Enregistré ✓</span>}
        </div>
      </form>
    </div>

    {/* Le code NAF (APE) du dossier, saisi par le cabinet (relecture du 12/12/2026, lib/codeNafSaisi.ts) : SIRENE muet ou faux, le
        cabinet le pose ou le corrige ici. Elle ne s'offre ni sur un code non lu (`undefined`) ni sur une version du dossier non lue :
        elle écraserait d'une valeur qu'elle ignore. Clé par dossier : la page ne se remonte pas d'un dossier à l'autre. */}
    {dossierCodeNaf !== undefined && versionDuDossier !== null && (
      <CodeNafCard
        key={`code-naf-${dossierId}`} dossierId={dossierId} codeNaf={dossierCodeNaf} versionDuDossier={versionDuDossier}
        onCodeNafUpdated={onCodeNafUpdated} onDossierARelire={onDossierARelire}
      />
    )}

    {/* La première année tenue (NEUF3-Q3 (A)) : un réglage du dossier, qui dit à partir de quel exercice la Vue d'ensemble et le
        tableau de bord réclament ses relevés. Sous `PREMIERE_ANNEE_TENUE_PREVUE`, baissé : la carte ne s'offre pas — la colonne
        n'existe pas. Elle ne s'offre pas non plus quand la lecture du dossier ne l'a pas portée (`undefined`) ni tant que sa version
        n'est pas lue. Clé par dossier ET par carte : la page ne se remonte pas d’un dossier à l’autre, et deux cartes de la même liste sous le seul `dossierId` se doublaient au changement de dossier. */}
    {PREMIERE_ANNEE_TENUE_PREVUE && dossierPremiereAnneeTenue !== undefined && versionDuDossier !== null && (
      <PremiereAnneeTenueCard
        key={`premiere-annee-${dossierId}`} dossierId={dossierId} premiereAnnee={dossierPremiereAnneeTenue} versionDuDossier={versionDuDossier}
        onPremiereAnneeUpdated={onPremiereAnneeTenueUpdated} onDossierARelire={onDossierARelire}
        exercicesClosOuValides={exercicesClosOuValides}
      />
    )}

    {/* La source des ventes (chantier EC-Q3, étape VF8b) : un réglage du dossier, comme son identité, et qui commande ce que
        comptent ses factures — juste après elle. La carte lit et écrit seule (SourceDesVentesCard.tsx). */}
    {/* La bascule des ventes et la numérotation appartiennent au module « Facturation » (OPT3) : fermé, aucune des deux cartes
        (la relecture du cabinet neuf, 02/12/2026 : elles offraient « Compter les ventes par les factures » à un cabinet sans
        factures). Aucun dossier n'a alors basculé : la base refuse de fermer la facturation sur un dossier basculé. */}
    {estOuvert('facturation', modulesOuverts) && <SourceDesVentesCard dossierId={dossierId} onReglageRendu={onReglageUpdated} />}

    {/* La numérotation des factures (ligne 51.5, A9b) : le modèle de chaque série, sa suite reprise, ses trous ; derrière
        `CARTE_DE_LA_NUMEROTATION_OFFERTE`, levé le 11/11/2026 sur la décision du cabinet (A9B-Q0 ; la migration d'A9a est en
        base depuis le 10/11/2026). La carte lit et écrit seule. */}
    {estOuvert('facturation', modulesOuverts) && <NumerotationDesFacturesCard dossierId={dossierId} />}

    {/* L'alerte du chiffre d'affaires (la demande du cabinet du 15/11/2026 ; ses réponses du 16/11/2026) : les seuils de hausse
        et de baisse du dossier, que le cabinet décide dossier par dossier et règle chacun à part, et les trimestres vus avec le
        client ; derrière `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE`, baissé : la carte ne rend rien. Elle lit et écrit seule
        (HausseDuChiffreDAffairesCard.tsx). */}
    <HausseDuChiffreDAffairesCard dossierId={dossierId} />

    {/* Les comptes bancaires du dossier (ligne 26.6, MCB6), derrière `COMPTES_BANCAIRES_PREVUS` : baissé, la carte ne rend rien.
        Elle lit et écrit seule (ComptesBancairesCard.tsx). */}
    <ComptesBancairesCard dossierId={dossierId} plan={modele.plan} mode={modele.mode} />

    {/* Les paiements de l'assurance maladie (NOE4-Q1 (C)) : la section de l'onglet Banque ne s'offre que sur un code NAF de
        santé (86…) ; ici, au cabinet seul, la phrase qui dit pourquoi elle s'offre ou non — jamais le silence. Sous le drapeau
        de la section : baissé, elle n'existe nulle part, et rien ne se dit. */}
    {PAIEMENTS_ASSURANCE_MALADIE_PREVUS && estOuvert('assurance_maladie', modulesOuverts) && (
      <div className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Paiements de l’assurance maladie</h3>
        <p className="muted" style={{ marginBottom: 0 }}>
          {typo(phraseDeLaSectionAuCabinet(sectionAssuranceMaladie(dossierCodeNaf, importsDeLaLecture(paiementsAssuranceMaladie.lu, dossierId))))}
        </p>
      </div>
    )}

    {/* Le dossier du cabinet (ligne 47, LM2) : le chef désigne le dossier où le cabinet facture ses propres honoraires. */}
    {/* Module « Honoraires du cabinet » fermé : ni la désignation ni les lettres (relecture du cabinet neuf, 02/12/2026) — sauf
        sur le dossier qui EST encore désigné, dont la carte reste pour qu'on puisse défaire la désignation. */}
    {(estOuvert('honoraires', modulesOuverts) || estLeDossierDuCabinet) && (
      <DossierDuCabinetCard
        dossierId={dossierId} dossierNom={dossierNom} lecture={designation}
        onDesignationEcrite={() => setRelectureDesignation((n) => n + 1)}
      />
    )}

    {/* Les lettres de mission (ligne 47, LM5), derrière `LETTRES_DE_MISSION_PREVUES` : rédigées dans le dossier du cabinet
        seul ; dans le dossier d'un client, ses missions en vigueur, sans montant. Rien tant que la désignation n'est pas lue. */}
    {estOuvert('honoraires', modulesOuverts) && designation?.etat === 'lue' && (
      <>
        <LettresDeMissionCard dossierId={dossierId} estLeDossierDuCabinet={designation.dossierActuel === dossierId} />
        <MissionsEnVigueurCard dossierId={dossierId} estLeDossierDuCabinet={designation.dossierActuel === dossierId} />
      </>
    )}

    <div className="card" style={{ maxWidth: 640 }}>
      <h3 style={{ marginTop: 0 }}>Informations du client</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Renseigné une fois, rarement modifié — sert à savoir quels justificatifs demander (voir la Vue d’ensemble).
        Les jours travaillés ne servent encore à aucun calcul.
      </p>
      {informationsLues === null && erreurChargement === null && (
        <p className="muted" data-informations-non-renseignees="">{typo(INFORMATIONS_PAS_ENCORE_RENSEIGNEES)}</p>
      )}

      <form onSubmit={handleSubmit}>
        <div className="field-row">
          <div className="field">
            <label htmlFor="vehiculeType">Véhicule</label>
            <select id="vehiculeType" aria-describedby="vehiculeTypePortee" value={vehiculeType} onChange={(e) => setVehiculeType(e.target.value as VehiculeType)}>
              <option value="aucun">Aucun</option>
              <option value="personnel_ik">Personnel — indemnités kilométriques (IK)</option>
              <option value="societe">Véhicule de société</option>
            </select>
          </div>
          {vehiculeType !== 'aucun' && (
            <div className="field">
              <label htmlFor="vehiculeLibelle">Véhicule (modèle)</label>
              <input id="vehiculeLibelle" value={vehiculeLibelle} onChange={(e) => setVehiculeLibelle(e.target.value)} placeholder="ex. Peugeot 308" />
            </div>
          )}
        </div>
        <p id="vehiculeTypePortee" className="muted" style={{ marginTop: -4 }}>{typo(PHRASE_DU_VEHICULE_DECLARE)}</p>

        <div className="field">
          <label htmlFor="jours">Jours travaillés dans l'année</label>
          <input id="jours" type="number" min={0} max={366} value={joursTravailles} onChange={(e) => setJoursTravailles(e.target.value)} style={{ maxWidth: 140 }} />
        </div>

        <div className="field">
          <label>
            <input type="checkbox" checked={ticketsRestaurant} onChange={(e) => setTicketsRestaurant(e.target.checked)} style={{ marginRight: 6 }} />
            Tickets restaurant
          </label>
        </div>
        <div className="field">
          <label>
            <input type="checkbox" checked={chequesVacances} onChange={(e) => setChequesVacances(e.target.checked)} style={{ marginRight: 6 }} />
            Chèques vacances
          </label>
        </div>

        <div className="field">
          <label htmlFor="notes">Autres informations (mutuelle, local professionnel…)</label>
          <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {erreurChargement && (
          <p className="error-text">
            {erreurChargement} Le formulaire ci-dessus est donc peut-être vide alors que le dossier
            porte des informations : enregistrer maintenant les écraserait. Rechargez la page avant de
            modifier quoi que ce soit.
          </p>
        )}
        {error && <p className="error-text">{typo(error)}</p>}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button className="btn btn-primary" type="submit" disabled={saving || erreurChargement !== null}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {saved && <span className="muted">Enregistré ✓</span>}
        </div>
      </form>
    </div>

    {/* Cadre 7 du 2035-B : sans le kilométrage, la case BJ (frais de véhicules) reste vide. */}
    <VehiculesCard dossierId={dossierId} modele={modele} />

    {/* Juste avant la zone dangereuse, et pas dedans : sauvegarder n'est pas un geste de dernière
        minute avant une suppression, c'est ce qu'on fait régulièrement pour n'avoir jamais à le
        regretter. Le voisinage suffit à rappeler l'un quand on vient pour l'autre. */}
    <SauvegardeCard
      dossierId={dossierId} dossierNom={dossierNom} auteur={auteurDeLaSauvegarde({ estChef, isSuperAdmin })}
      onSauvegardee={(sauvegarde) => setSauvegardeDeLOnglet({ dossierId, sauvegarde })}
    />

    {/* La reprise d'un dossier venu d'un autre logiciel commence ici, à côté de la sauvegarde : ce
        sont les deux moments où des données ENTRENT et SORTENT de la plateforme en bloc. */}
    {/* Le modèle de plan du cabinet, copié dans le plan de ce dossier (ligne 43, PC5b), derrière MODELE_DU_CABINET_PREVU. */}
    <ModeleDuCabinetDossierCarte key={dossierId} dossierId={dossierId} cabinetId={dossierCabinetId} planLu={modele} onPlanRelu={onPlanRelu} />

    <BalanceCard dossierId={dossierId} planLu={modele} onPlanRelu={onPlanRelu} premiereAnneeTenue={PREMIERE_ANNEE_TENUE_PREVUE ? dossierPremiereAnneeTenue : undefined} />

    {/* Les catégories propres au dossier (ligne 43, PC7), derrière CATEGORIES_DU_DOSSIER_PREVUES. */}
    <CategoriesDuDossierCard dossierId={dossierId} plan={modele.plan} />

    {/* Les purges de minimisation (RGPD5-Q1 et Q2 (A)), au cabinet seul, avant le départ et la zone dangereuse : retirer ce
        qui ne sert plus n'est pas supprimer le dossier. Les empreintes des lots là où la section de l'assurance maladie se montre
        (la règle de lib/sectionAssuranceMaladie.ts, celle de l'onglet Banque) ET dès qu'un import du facturé du dossier est lu,
        quel que soit le code NAF (PURGE-Q1 (A)) ; les conversations sous le module de l'assistant. */}
    {estOuvert('assurance_maladie', modulesOuverts)
      && ((PAIEMENTS_ASSURANCE_MALADIE_PREVUS
        && sectionAssuranceMaladie(dossierCodeNaf, importsDeLaLecture(paiementsAssuranceMaladie.lu, dossierId)).offerte)
        || importDuFactureLu)
      && <PurgeDesEmpreintesAssuranceMaladie key={`empreintes-${dossierId}`} dossierId={dossierId} />}
    {estOuvert('assistant', modulesOuverts) && <PurgeDesConversationsDeLAssistant key={`conversations-${dossierId}`} dossierId={dossierId} />}

    {/* Le départ d'un client (ligne 44, INAL5) : les deux voies, juste avant la zone dangereuse qui porte la suppression. */}
    <DepartDuClientCard
      dossierId={dossierId} dossierNom={dossierNom} lecture={depart} onDepartEcrit={() => { setRelectureDepart((n) => n + 1); onDepartEcrit() }}
    />

    <div className="card" style={{ maxWidth: 640, marginTop: 20 }}>
      <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
        Zone dangereuse <span className="badge badge-danger">irréversible</span>
      </h3>
      <p className="muted" style={{ marginTop: -8 }}>{typo(RENVOI_AVANT_LA_SUPPRESSION)}</p>
      <ul className="muted" data-testid="rappel-avant-la-suppression" style={{ marginTop: 0 }}>
        <li className="nom-fichier">{typo(rappelDeLaSauvegarde(sauvegardeFaite, derniereSauvegarde))}</li>
        <li>{typo(rappelDeLaCopieAvantLaSuppression(copiesLues))}</li>
      </ul>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {estChef && suppressionRefusee === null && (
          <button type="button" className="btn btn-danger" onClick={ouvrirLaConfirmation}>
            Supprimer ce dossier définitivement
          </button>
        )}
      </div>
      {!estChef && (
        <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
          Seul un comptable en chef peut supprimer un dossier.
        </p>
      )}
      {estChef && suppressionRefusee !== null && (
        <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>{typo(suppressionRefusee)}</p>
      )}
    </div>

    {confirmerSuppression && (
      <ConfirmationSuppression
        titre="Supprimer ce dossier"
        description={`Cette action supprime définitivement "${dossierNom}" et tout ce qui lui est rattaché (pièces, écritures, immobilisations, factures, accès client...). Elle est irréversible.${ceQuePerdLeDossier}${ceQuePerdLaSuppression} ${rappelAvantLaSuppression}`}
        nomAttendu={dossierNom}
        boutonLabel="Supprimer définitivement"
        enCours={suppressionEnCours}
        erreur={suppressionErreur}
        onConfirmer={confirmerEtSupprimer}
        onAnnuler={() => { setConfirmerSuppression(false); setSuppressionErreur(null) }}
      />
    )}
    </>
  )
}
