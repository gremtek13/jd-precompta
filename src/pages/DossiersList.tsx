import { useFocusDeLaFenetre } from '../lib/focusApresGeste'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { estOuvert } from '../lib/modulesDuCabinet'
import DossiersSansLettreDuCabinet from '../components/DossiersSansLettreDuCabinet'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { rechercherCodeNaf } from '../lib/sirene'
import { avisDuSiretDuDossier, siretDuDossierAEnregistrer } from '../lib/siretDuDossier'
import { correspondALaRecherche } from '../lib/recherche'
import { anneeEtMoisEcoules, aujourdHuiAParis, dateRelative, jourEnLettresAParis, moisDe } from '../lib/format'
import { useJourDeParis } from '../lib/jourDeParis'
import { AUCUN_EXERCICE_CLOS_NI_VALIDE, phraseDeLaPremiereAnnee } from '../lib/phraseDeLaPremiereAnnee'
import { PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE } from '../lib/premiereAnneeEnJanvierDrapeau'
import { INTRODUCTION_DES_PREMIERS_PAS, TITRE_DES_PREMIERS_PAS, premiersPasDuCabinet } from '../lib/premiersPasDuCabinet'
import { accorder, accorderLeGroupe, forme } from '../lib/pluriel'
import type { Dossier } from '../lib/types'
import KpiTile from '../components/widgets/KpiTile'
import Widget from '../components/widgets/Widget'
import Avatar from '../components/widgets/Avatar'
import { IconChevron, IconPieces } from '../components/icons'
import { EnTeteTriable } from '../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../lib/triDesTableaux'
import { useTriDuTableau } from '../lib/useTriDuTableau'
import { etatDuLienDeLaPriorite, ongletDeLaPriorite } from '../lib/ongletDeLaPriorite'
import { lireTout } from '../lib/lectureComplete'
import { signalerMajDossiers } from '../lib/listeDossiers'
import { useAuth } from '../context/AuthContext'
import { useDossiersAuRibAConfirmer } from '../lib/dossiersAuRibAConfirmerLecture'
import { garderLesDossiersOuverts, lireLesAccesDuCompte } from '../lib/dossiersOuvertsLecture'
import RibsAConfirmer from '../components/RibsAConfirmer'
import LimiteDuChargement from '../components/LimiteDuChargement'
import CopieDesFichiers from '../components/CopieDesFichiers'
import ReceptionDesDossiers from '../components/ReceptionDesDossiers'
import { TITRE_MON_CABINET, separerLeDossierDuCabinet } from '../lib/dossierDuCabinet'
import { lireLesDossiersDesCabinets } from '../lib/dossierDuCabinetLecture'
import { MODELE_DU_CABINET_PREVU, modeleALaCreation, phraseDuModeleNonApplique, type LectureDuModele } from '../lib/modeleDuCabinet'
import { appliquerLeModeleAuDossier, lireLeModeleDuCabinet } from '../lib/modeleDuCabinetLecture'
import { messageErreur } from '../lib/messageErreur'
import { estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { useDerniereLecture } from '../lib/derniereLecture'
import { exercicesAReclamer } from '../lib/resteAEnvoyer'
import {
  anneeDesCotisationsReclamees, badgeDesRelevesPrecedents, relevesPrecedentsManquants, type RelevesPrecedents,
} from '../lib/exercicePrecedentDuTableauDeBord'
import {
  PREMIERE_ANNEE_MAXIMALE, PREMIERE_ANNEE_MINIMALE, PREMIERE_ANNEE_TENUE_PREVUE, lireLaSaisieDeLaPremiereAnnee, premiereAnneeALaCreation,
  premiereAnneeProposeeLe, premiereAnneeTenueDe,
} from '../lib/premiereAnneeTenue'

// L'alerte du chiffre d'affaires se charge à part (`lazy`) : elle tire le jugement de la Vue d'ensemble — l'estimation, la revue
// analytique, la révision, l'inventaire, la caisse —, plus lourd à lui seul que le reste du tableau de bord, pour une carte qui ne
// rend rien avant le retour de ses propres lectures. Son morceau est demandé au premier rendu de la page, en parallèle de la liste
// des dossiers ; d'ici son arrivée, rien ne se rend, comme elle-même avant ses lectures (tableauDeBordSansModuleLourd.test.ts).
const chargerLesHausses = () => import('../components/HaussesDuChiffreDAffaires')
const HaussesDuChiffreDAffaires = lazy(chargerLesHausses)

interface DossierRow extends Dossier {
  nbAValider: number
  // Les mois ÉCOULÉS de l'année qui portent un relevé (1 à `moisEcoules`), jamais le mois en cours : une ligne de décembre ne
  // comble pas un mars absent (la relecture adverse du 12/12/2026).
  moisCouverts: ReadonlySet<number>
  moisPresents: number
  // Les mois de l'année qui attendent un relevé : les mois écoulés, aucun pour une tenue qui commence plus tard (CABNEUF-Q5,
  // `exercicesAReclamer`, la règle de la Vue d'ensemble), alors dite par `tenueDes`.
  moisEcoules: number
  tenueDes: number | null
  cotisationsOk: boolean
  // L'année dont les cotisations se réclament : l'exercice précédent tant qu'il se réclame, sinon l'année en cours
  // (COTIS-1ERJANV-Q1 (B), `anneeDesCotisationsReclamees`) — après son premier mois seulement : nulle en janvier, rien n'est
  // réclamé, et `cotisationsOk` ne lève aucune alerte (JANV-Q5).
  anneeDesCotisations: number | null
  // L'exercice précédent encore réclamé et ses relevés manquants (VUE-Q2 (A), lib/exercicePrecedentDuTableauDeBord.ts), ou nul.
  relevesPrecedents: RelevesPrecedents | null
}

interface DepotRecent {
  dossier_id: string
  nom_fichier: string
  created_at: string
  statut: string
}

// Les sources des indicateurs, chacune lue en entier ou non.
interface SourcesLues { pieces: boolean; releves: boolean; cotisations: boolean; depots: boolean; exercices: boolean }
const TOUT_LU: SourcesLues = { pieces: true, releves: true, cotisations: true, depots: true, exercices: true }

const NB_SEMAINES_TENDANCE = 12
const NB_PRIORITES = 6
const NB_ACTIVITES = 8

function debutSemaine(d: Date): Date {
  const r = new Date(d)
  r.setHours(0, 0, 0, 0)
  // Semaine lundi → dimanche (getDay() renvoie 0 pour dimanche).
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}

// Dépôts par semaine sur les N dernières semaines (la dernière = semaine en cours) — alimente la
// tendance de la tuile "Pièces à valider" et son delta par rapport à la semaine précédente.
function depotsParSemaine(depots: DepotRecent[], nbSemaines: number): number[] {
  const debutCourante = debutSemaine(new Date()).getTime()
  const semaine = 7 * 24 * 3600 * 1000
  const compteurs = new Array<number>(nbSemaines).fill(0)
  for (const d of depots) {
    const index = nbSemaines - 1 - Math.floor((debutCourante - debutSemaine(new Date(d.created_at)).getTime()) / semaine)
    if (index >= 0 && index < nbSemaines) compteurs[index] += 1
  }
  return compteurs
}

// Dashboard cabinet : ce qui a besoin d'attention sur l'ensemble des dossiers, sans avoir à ouvrir
// chacun pour le savoir. Requêtes globales (pas une par dossier) puis agrégation côté client —
// mêmes signaux que la Checklist de chaque dossier (relevés bancaires de l'année en cours, appels de
// cotisation), volontairement réduits aux deux qui s'appliquent à tous les dossiers sans configuration
// préalable (véhicule, tickets restaurant... restent spécifiques à la Checklist du dossier).
// Présenté en tableau de bord (tuiles chiffrées, priorités, activité récente) puis la liste complète.
// LE CABINET SANS DOSSIER (02/12/2026, la relecture du premier jour d'un cabinet neuf) : « Tous les dossiers sont à jour — beau
// travail » se disait de zéro dossier, un état atteint affirmé sur rien. La liste n'arrive ici que lue (sinon la panne se dit).
export const INDICATEURS_LUS_EN_PARTIE = 'indicateurs lus en partie'
export const PRIORITES_LUES_EN_PARTIE = 'Des indicateurs n’ont pas pu être lus en entier : d’autres dossiers peuvent demander une intervention'
export const DEPOTS_LUS_EN_PARTIE = 'Les derniers dépôts n’ont pas pu être lus en entier.'
export const PRIORITES_SANS_DOSSIER = 'Aucun dossier client pour l’instant : « Nouveau dossier » crée le premier.'
// UN MEMBRE DE L'ÉQUIPE SANS DOSSIER (la relecture adverse du 12/12/2026) : la phrase du chef lui renvoyait à « Nouveau dossier »,
// un bouton qu'il n'a pas (seul le chef crée un dossier, `CREATION_AU_CHEF_SEUL`). Il lit la sienne, dans les priorités comme dans
// la liste. Le rôle est connu quand la page se monte (`App.tsx` attend `loading`) ; tant qu'il ne l'est pas, aucune des deux phrases
// ne se dit, seulement le vide (`phraseSansDossier`).
export const PRIORITES_SANS_DOSSIER_OUVERT = 'Aucun dossier ne vous est encore ouvert : le chef du cabinet les crée et vous les ouvre.'
export const LISTE_SANS_DOSSIER = 'Aucun dossier pour l’instant : « Nouveau dossier » crée le premier.'
const SANS_DOSSIER_ROLE_INCONNU = 'Aucun dossier pour l’instant.'
export function phraseSansDossier(lieu: 'priorites' | 'liste', role: { estChef: boolean; loading?: boolean }): string {
  if (role.loading) return SANS_DOSSIER_ROLE_INCONNU
  if (!role.estChef) return PRIORITES_SANS_DOSSIER_OUVERT
  return lieu === 'priorites' ? PRIORITES_SANS_DOSSIER : LISTE_SANS_DOSSIER
}
// La phrase des tuiles d'un cabinet sans dossier, celle du sous-titre des priorités (02/12/2026) : « aucun point ouvert » sous une
// pastille verte affirmait un état atteint sur rien (la relecture du tableau de bord, 12/12/2026).
export const TUILES_SANS_DOSSIER = 'aucun dossier suivi'
// UNE CONNEXION COUPÉE PENDANT LA CRÉATION (la relecture adverse des premiers écrans, 12/12/2026). La fenêtre recopiait le message du
// navigateur (« TypeError: Load failed », celui de l'iPhone) et laissait « Créer » : la base a pu créer le dossier sans que la
// réponse revienne, et un second clic en créait un second (rien n'en dédoublonne). La phrase dit l'incertitude, « Créer » ne
// s'offre plus, et la liste derrière la fenêtre se relit. Le modèle sans réponse, de même : il est peut-être appliqué, et la carte
// du plan du dossier le dit — jamais « son plan reste celui de l'application ».
export const CREATION_SANS_REPONSE = 'La connexion à internet s’est coupée avant la réponse : le dossier est peut-être créé. '
  + 'Fermez cette fenêtre et regardez la liste des dossiers une fois le réseau revenu, avant de le recréer.'
// UN MEMBRE DE L'ÉQUIPE NE CRÉE PAS DE DOSSIER : la base ne le laisse qu'au chef du cabinet (la policy `dossiers_write`,
// `est_chef_du_cabinet`, le super-administrateur compris, comme `estChef`). Le tableau de bord offrait « Nouveau dossier » à tout compte
// du cabinet, et le formulaire rempli finissait sur le refus brut de la base, en anglais. Le geste ne s'offre plus ; l'adresse
// `?nouveau=1` (le lien de la barre latérale) dit pourquoi, sans formulaire.
export const CREATION_AU_CHEF_SEUL = 'Seul le chef du cabinet crée un dossier : demandez-lui de le créer et de vous l’ouvrir.'
const PROFESSION_INTROUVABLE_A_LA_CREATION = 'Profession introuvable pour ce SIRET (réseau indisponible ou SIRET non reconnu '
  + 'par la base SIRENE) : le code NAF se saisira dans l’onglet Informations du dossier.'
export const MODELE_SANS_REPONSE = 'Le dossier est créé, mais la connexion à internet s’est coupée avant la réponse sur le modèle de plan '
  + 'du cabinet : il est peut-être appliqué. La carte du plan, dans l’onglet Informations du dossier, le dira une fois le réseau revenu.'


export default function DossiersList() {
  // Les RIB proposés qui attendent le cabinet (étape A5b3d) : une lecture à part, gardée avec le compte connecté — un autre compte
  // repart de « en cours » —, que le tableau de bord n'attend pas et que la panne de ses autres lectures ne tait pas (ni
  // l'inverse). `null` sans session : aucun appel.
  const { session, estChef, loading: roleEnChargement } = useAuth()
  // Le compte connecté : le tableau de bord ne montre que les dossiers que le cabinet lui ouvre (23Q2Q2Q1-Q1, voir
  // lib/dossiersOuverts.ts) — la base rend aussi ceux où il a un accès client. Passé à `load`, qui ne lit rien du rendu.
  const compte = session?.user.id ?? null
  // Les RIB à confirmer appartiennent à la facturation (conception 56, OPT3) : module fermé, aucune lecture, aucune carte. Le
  // drapeau baissé : la lecture d'hier.
  const { ouverts } = useModulesOuverts()
  const facturationOuverte = estOuvert('facturation', ouverts)
  const ribsAConfirmer = useDossiersAuRibAConfirmer(facturationOuverte ? compte : null)
  const [dossiers, setDossiers] = useState<DossierRow[]>([])
  // LE DOSSIER DU CABINET (ligne 47, LM2) n'est pas un client : il se range à part (« Mon cabinet »), hors des tuiles, des
  // priorités et de la liste des dossiers, qui ne comptent que des clients. `designes` : les dossiers désignés, lus avec la liste
  // (vides le drapeau baissé : l'écran est celui d'hier). Une désignation illisible se dit, et le dossier reste compté.
  const [duCabinet, setDuCabinet] = useState<DossierRow[]>([])
  const [designes, setDesignes] = useState<ReadonlySet<string>>(() => new Set())
  const [designationIllisible, setDesignationIllisible] = useState<string | null>(null)
  const [depotsRecents, setDepotsRecents] = useState<DepotRecent[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  // « Nouveau dossier » s'ouvre depuis l'URL (`?nouveau=1`) plutôt que depuis un état local : c'est ce
  // qui permet à la barre latérale de l'ouvrir de n'importe quel écran (voir Layout), et au bouton
  // retour du navigateur de le refermer — même principe que l'onglet d'un dossier, qui vit dans l'URL.
  const [parametres, setParametres] = useSearchParams()
  const showNew = parametres.get('nouveau') === '1'
  // Distingue deux pannes possibles (voir audit ergonomie) : la liste des dossiers elle-même
  // (indispensable, rien de fiable à afficher sans elle) et les requêtes d'indicateurs secondaires
  // (pièces à valider, mois couverts, cotisations, dépôts récents) — un échec sur ces dernières ne doit
  // pas cacher la liste, mais ne doit surtout pas non plus se lire comme des zéros rassurants.
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  const [erreurIndicateurs, setErreurIndicateurs] = useState(false)
  // CE QUI N'A PAS ÉTÉ LU EN ENTIER NE S'AFFIRME PAS (la relecture adverse du 12/12/2026). Le bandeau ci-dessous se rend sous la
  // grille : les tuiles, les priorités et les colonnes d'une source lue en partie le disent elles-mêmes, au lieu d'afficher
  // « 0 », « à jour » ou « aucun dépôt ». Les exercices clos ou validés illisibles restent du côté qui réclame (plus bas).
  const [sourcesLues, setSourcesLues] = useState<SourcesLues>(TOUT_LU)
  const navigate = useNavigate()
  // L'année des en-têtes VOYAGE AVEC les chiffres qu'elle étiquette. Les lectures de `load()` sont
  // filtrées sur l'année (elles portent sur tout le cabinet, voir plus bas) : l'année et le compte de
  // mois se lisent donc là, au même instant que les données, et l'année est gardée avec elles.
  // Calculée à chaque rendu, elle passait à la nouvelle année au premier rendu qui suivait le Nouvel
  // An — une recherche tapée suffit — au-dessus des chiffres de l'année finie : « Relevés 2027 » sur
  // « 11/11 mois ». C'est le défaut d'APPARIEMENT de `ClientHome`, que le passage au calcul par rendu
  // avait fait revenir ici. Les trois écrans de « ce qu'il reste à envoyer » calculent bien à chaque
  // rendu, eux : ils lisent tout le dossier, sans filtre d'année. Figée au chargement du MODULE
  // (l'état d'avant), l'année ne changeait plus du tout de la session — `HashRouter` ne recharge
  // jamais ; gardée dans l'état, elle suit chaque rechargement de la liste.
  const [anneeChargee, setAnneeChargee] = useState(() => anneeEtMoisEcoules().annee)
  // Le tri choisi d'un clic sur un en-tête du tableau « Tous les dossiers » (lib/triDesTableaux.ts) : un état d'écran, qui ordonne
  // l'affichage seul, remis à l'ordre habituel quand le compte change.
  const { tri, trierPar } = useTriDuTableau(compte)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load(userId: string | null) {
    const courante = commencerLecture()
    setLoading(true)
    setErreurChargement(null)
    setErreurIndicateurs(false)
    // Lus une seule fois : « 8 mois écoulés » ne désigne des mois que rapporté à SON année.
    const { annee, moisEcoules } = anneeEtMoisEcoules()
    const debutAnnee = `${annee}-01-01`
    // L'exercice précédent se réclame aussi, comme dans la Vue d'ensemble (VUE-Q2 (A)) : ses relevés, ses marques de clôture et
    // ses exercices validés se lisent avec le reste.
    const debutAnneePrecedente = `${annee - 1}-01-01`
    const debutTendance = new Date(debutSemaine(new Date()).getTime() - (NB_SEMAINES_TENDANCE - 1) * 7 * 24 * 3600 * 1000).toISOString()

    const [dossiersRes, piecesRes, lignesRes, cotisationsRes, depotsRes, accesRes, designation, cloturesRes, validesRes] = await Promise.all([
      // LA LISTE ELLE-MÊME, qui manquait : les trois lectures satellites ci-dessous avaient été
      // portées, pas celle-ci — alors que c'est elle que CLAUDE.md désignait comme « la première
      // qui touchera le plafond ». Tri TOTAL : `nom` n'est unique que par hasard.
      lireTout<Dossier>((debut, fin) =>
        supabase.from('dossiers').select('*', { count: 'exact' })
          .eq('archive', false).order('nom').order('id').range(debut, fin),
      ),
      // Ces trois lectures sont les seules du projet à porter sur TOUT LE CABINET, dossiers
      // confondus : c'est donc ici que le plafond de PostgREST (voir lib/lectureComplete.ts) sera
      // franchi le premier — dix clients à mille mouvements par an y suffisent. Tronquées, elles ne
      // vident pas un compteur : elles en faussent quelques-uns, ceux des dossiers qui tombent
      // au-delà de la coupure, ce qui est bien plus difficile à voir.
      lireTout<{ dossier_id: string }>((debut, fin) =>
        supabase.from('pieces').select('dossier_id', { count: 'exact' })
          .eq('statut', 'a_valider').order('id').range(debut, fin),
      ),
      lireTout<{ dossier_id: string; date: string }>((debut, fin) =>
        supabase.from('lignes_bancaires').select('dossier_id, date', { count: 'exact' })
          .gte('date', debutAnneePrecedente).order('id').range(debut, fin),
      ),
      // Depuis le 1er janvier d'avant : les cotisations de l'exercice précédent se réclament tant qu'il n'est pas clos
      // (COTIS-1ERJANV-Q1 (B)).
      lireTout<{ dossier_id: string; echeance: string }>((debut, fin) =>
        supabase.from('cotisations_declarees').select('dossier_id, echeance', { count: 'exact' })
          .gte('echeance', debutAnneePrecedente).order('id').range(debut, fin),
      ),
      lireTout<DepotRecent>((debut, fin) =>
        supabase.from('pieces').select('dossier_id, nom_fichier, created_at, statut', { count: 'exact' })
          .gte('created_at', debutTendance).order('created_at', { ascending: false }).order('id').range(debut, fin),
      ),
      userId ? lireLesAccesDuCompte(userId) : Promise.resolve({ illisibles: 'aucun compte connecté' }),
      lireLesDossiersDesCabinets(),
      lireTout<{ dossier_id: string; annee: number }>((debut, fin) =>
        supabase.from('exercices_clotures').select('dossier_id, annee', { count: 'exact' })
          .eq('annee', annee - 1).order('id').range(debut, fin),
      ),
      lireTout<{ dossier_id: string; annee: number }>((debut, fin) =>
        supabase.from('exercices_valides').select('dossier_id, annee', { count: 'exact' })
          .eq('annee', annee - 1).order('dossier_id').order('annee').range(debut, fin),
      ),
    ])
    // Les dossiers que le cabinet ouvre au compte, eux seuls : leurs lignes, leurs chiffres et leurs dépôts. Ce qui n'a pas
    // pu être vérifié manque — la panne se dit comme une liste incomplète, et rien ne s'affirme.
    const ouverts = await garderLesDossiersOuverts(dossiersRes.lignes, accesRes)
    if (!courante()) return
    const idsOuverts = new Set(ouverts.dossiers.map((d) => d.id))

    // Une lecture incomplète mène au MÊME avertissement qu'une lecture en échec : dans les deux cas
    // les chiffres affichés sont partiels, et c'est la seule chose que le cabinet doit savoir.
    // La liste des DOSSIERS y est désormais incluse — et c'est le cas le plus grave des cinq :
    // tronquée, elle ne fausse pas un compteur, elle fait DISPARAÎTRE des clients de l'écran.
    if (!dossiersRes.complete) {
      // Rien ne s'affiche sous la panne : la phrase ne renvoie à aucune liste « ci-dessous » (la relecture du 12/12/2026).
      setErreurChargement(`elle n’a pas pu être lue en entier (${dossiersRes.motif}) — des clients manqueraient, rien ne s’affiche`)
    } else if (ouverts.motif) {
      // Le motif dit ce qui manque ; rien ne s'affiche sous lui : les chiffres du cabinet ne se disent que de dossiers tous
      // vérifiés, comme d'une liste lue en entier.
      setErreurChargement(ouverts.motif)
    }
    if (![piecesRes, lignesRes, cotisationsRes, depotsRes, cloturesRes, validesRes].every((r) => r.complete)) {
      setErreurIndicateurs(true)
    }
    setSourcesLues({
      pieces: piecesRes.complete, releves: lignesRes.complete, cotisations: cotisationsRes.complete, depots: depotsRes.complete,
      exercices: cloturesRes.complete && validesRes.complete,
    })

    const aValider = new Map<string, number>()
    for (const p of piecesRes.lignes) aValider.set(p.dossier_id, (aValider.get(p.dossier_id) ?? 0) + 1)

    // Les mois couverts de l'année en cours, et ceux de l'année précédente, à part : la lecture part du 1er janvier d'avant.
    const moisParDossier = new Map<string, Set<number>>()
    const moisPrecedentsParDossier = new Map<string, Set<number>>()
    for (const l of lignesRes.lignes) {
      const parDossier = l.date >= debutAnnee ? moisParDossier : moisPrecedentsParDossier
      const set = parDossier.get(l.dossier_id) ?? new Set<number>()
      set.add(moisDe(l.date))
      parDossier.set(l.dossier_id, set)
    }
    // Une marque ou une validation illisible ne fait rien taire : l'exercice reste réclamé (le côté qui demande), et le
    // bandeau des indicateurs partiels le dit.
    const anneesDe = (lignes: readonly { dossier_id: string; annee: number }[]) => {
      const parDossier = new Map<string, number[]>()
      for (const l of lignes) parDossier.set(l.dossier_id, [...(parDossier.get(l.dossier_id) ?? []), l.annee])
      return parDossier
    }
    const cloturees = anneesDe(cloturesRes.lignes)
    const validees = anneesDe(validesRes.lignes)

    // Les années où chaque dossier a au moins une échéance (l'année précédente et l'année en cours).
    const anneesDesCotisations = new Map<string, Set<number>>()
    for (const c of cotisationsRes.lignes) {
      const anneeDeLEcheance = Number(c.echeance.slice(0, 4))
      const annees = anneesDesCotisations.get(c.dossier_id)
      if (annees) annees.add(anneeDeLEcheance)
      else anneesDesCotisations.set(c.dossier_id, new Set([anneeDeLEcheance]))
    }

    // Posée dans le même lot que les lignes : l'en-tête et les chiffres changent d'année ensemble.
    setAnneeChargee(annee)
    const lignes = ouverts.dossiers.map((d) => {
      const anneeDesCotisations = anneeDesCotisationsReclamees(
        annee, moisEcoules, cloturees.get(d.id) ?? [], validees.get(d.id) ?? [], PREMIERE_ANNEE_TENUE_PREVUE ? premiereAnneeTenueDe(d) : null,
      )
      const exercices = exercicesAReclamer(annee, moisEcoules, [], PREMIERE_ANNEE_TENUE_PREVUE ? premiereAnneeTenueDe(d) : null)
      const courant = exercices[exercices.length - 1]
      const moisAttendus = courant.moisAttendus.length
      const moisCouverts = new Set([...(moisParDossier.get(d.id) ?? [])].filter((m) => m >= 1 && m <= moisAttendus))
      return {
        ...d,
        nbAValider: aValider.get(d.id) ?? 0,
        moisCouverts,
        moisPresents: moisCouverts.size,
        moisEcoules: moisAttendus,
        tenueDes: courant.tenueDes ?? null,
        cotisationsOk: anneeDesCotisations === null || (anneesDesCotisations.get(d.id)?.has(anneeDesCotisations) ?? false),
        anneeDesCotisations,
        // NEUF3-Q3 (A) : la première année que le cabinet tient pour CE dossier — l'exercice précédent qui lui est antérieur ne se réclame
        // pas, comme à sa Vue d'ensemble. Sous le drapeau (baissé jusqu'à la migration : nulle, la règle d'hier) ; une colonne absente
        // de la lecture ou nulle se lit « non dite ».
        relevesPrecedents: relevesPrecedentsManquants(
          annee, moisPrecedentsParDossier.get(d.id) ?? new Set(), cloturees.get(d.id) ?? [], validees.get(d.id) ?? [],
          PREMIERE_ANNEE_TENUE_PREVUE ? premiereAnneeTenueDe(d) : null,
        ),
      }
    })
    const lus = designation.etat === 'lue' ? designation.designes : new Set<string>()
    const { clients, duCabinet: duCabinetLus } = separerLeDossierDuCabinet(lignes, lus)
    setDossiers(clients)
    setDuCabinet(duCabinetLus)
    setDesignes(lus)
    setDesignationIllisible(designation.etat === 'illisible' ? designation.motif : null)
    setDepotsRecents(depotsRes.lignes.filter((p) => idsOuverts.has(p.dossier_id)))
    setLoading(false)
  }

  // Le mois de Paris, relu au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts) : la liste restée ouverte le
  // 31 décembre se recharge en janvier, et l'année des en-têtes change AVEC les chiffres qu'elle étiquette (`load` les lit
  // ensemble) ; l'année et le compte de mois ne dépendent que du mois.
  const moisDeParis = useJourDeParis().slice(0, 7)
  useEffect(() => {
    load(compte)
  }, [compte, moisDeParis])

  // Même moteur de recherche que partout ailleurs (lib/recherche) : insensible aux accents et aux
  // majuscules, et multi-termes. Cherche aussi sur le SIRET et le contact, pas seulement le nom —
  // c'est souvent par là qu'on retrouve un dossier dont on n'a pas l'intitulé exact en tête.
  const filtered = dossiers.filter((d) =>
    correspondALaRecherche([d.nom, d.siret, d.contact_nom, d.contact_email, d.libelle_naf], search),
  )

  // Un dossier avec au moins un point à régler remonte en premier — inutile de parcourir toute la
  // liste pour repérer ce qui a besoin d'attention.
  // Une source lue en partie ne lève ni ne tait une alerte : ce qu'elle dirait n'est pas su (sauf les exercices clos ou validés,
  // dont l'illisible laisse l'exercice réclamé). Les dossiers en alerte sont alors un minimum, et l'écran le dit.
  const lu = sourcesLues
  // Les premiers pas (CABNEUF-Q3) : la liste lue en entier et vide, jamais sur une lecture partielle, refusée ou pas revenue. Vide
  // de TOUT dossier, le dossier du cabinet compris (relecture adverse du 19/12/2026) : `dossiers` ne compte que les clients, et un
  // cabinet qui n'avait que le sien s'entendait dire « Votre cabinet n'a pas encore de dossier » sous sa carte « Mon cabinet ».
  const premiersPas = premiersPasDuCabinet({
    listeLueEnEntier: !loading && erreurChargement === null, nombreDeDossiers: dossiers.length + duCabinet.length, estChef, roleEnChargement,
  })
  const alertesLuesEnEntier = lu.pieces && lu.releves && lu.cotisations && lu.exercices
  const alerte = (d: DossierRow) => (lu.pieces && d.nbAValider > 0) || (lu.releves && d.moisPresents < d.moisEcoules)
    || (lu.cotisations && !d.cotisationsOk) || (lu.releves && d.relevesPrecedents !== null)
  const trie = [...filtered].sort((a, b) => Number(alerte(b)) - Number(alerte(a)) || a.nom.localeCompare(b.nom))
  // LE TRI PAR UN CLIC SUR L'EN-TÊTE (la relecture du tableau de bord, 12/12/2026) : l'ordre d'origine est celui d'au-dessus — en
  // alerte d'abord, puis par nom —, un tri choisi ne fait qu'ordonner les lignes dessinées (jamais un compteur ni un total). Une
  // colonne dont la source n'a pas été lue en entier se lit VIDE, en fin dans les deux sens : un « non lu » n'est pas un zéro. Le
  // tableau ne se replie pas en fiches (ses en-têtes restent visibles sur téléphone) : pas de sélecteur « Trier par ».
  const colonnesTri: ColonneTriable<DossierRow>[] = [
    { cle: 'nom', libelle: 'Dossier', type: 'texte', valeur: (d) => d.nom },
    { cle: 'pieces', libelle: 'Pièces', type: 'montant', valeur: (d) => (lu.pieces ? d.nbAValider : null) },
    // Les mois reçus : aucun mois écoulé (en janvier), rien à comparer — vide, comme un relevé non lu.
    { cle: 'releves', libelle: 'Relevés', type: 'montant', valeur: (d) => (lu.releves && d.moisEcoules > 0 ? d.moisPresents : null) },
    {
      cle: 'cotisations', libelle: 'Cotisations', type: 'rang', ordre: ['aucune', 'enregistrees'],
      valeur: (d) => (!lu.cotisations || d.anneeDesCotisations === null ? null : d.cotisationsOk ? 'enregistrees' : 'aucune'),
    },
  ]
  const lignesAffichees = trierLignes(trie, colonnesTri, tri)
  // Sur `dossiers` et NON sur `filtered` : ce compte alimente trois chiffres qui décrivent le
  // CABINET — les tuiles « À examiner » et « À jour », et le sous-titre des priorités — tous rendus
  // au-dessus de la liste, donc au-dessus de sa recherche. Branché sur l'ensemble cherché, il
  // mentait dans le sens le plus dangereux : « À jour » valant `dossiers.length - nbAvecAlerte`,
  // une recherche sans résultat affichait TOUS les dossiers à jour, et le widget des priorités en
  // listait cinq sous un sous-titre annonçant « 0 dossier(s) avec un point ouvert ». Les deux
  // tuiles totalisaient pourtant toujours « Dossiers suivis » : cohérentes entre elles, fausses
  // toutes les deux — et personne ne va vérifier une bonne nouvelle.
  const nbAvecAlerte = dossiers.filter(alerte).length
  const totalAValider = dossiers.reduce((s, d) => s + d.nbAValider, 0)

  // Priorités : les dossiers en alerte, les plus chargés d'abord (pièces à valider, puis mois manquants).
  const poids = (d: DossierRow) => (lu.pieces ? d.nbAValider * 3 : 0)
    + (lu.releves ? Math.max(0, d.moisEcoules - d.moisPresents) * 2 + (d.relevesPrecedents?.manquants ?? 0) * 2 : 0)
    + (lu.cotisations && !d.cotisationsOk ? 1 : 0)
  const priorites = dossiers.filter(alerte).sort((a, b) => poids(b) - poids(a) || a.nom.localeCompare(b.nom)).slice(0, NB_PRIORITES)

  const tendanceDepots = depotsParSemaine(depotsRecents, NB_SEMAINES_TENDANCE)
  const semaineCourante = tendanceDepots[tendanceDepots.length - 1] ?? 0
  const semainePrecedente = tendanceDepots[tendanceDepots.length - 2] ?? 0
  const deltaSemaine = semaineCourante - semainePrecedente
  const nomDossier = new Map([...duCabinet, ...dossiers].map((d) => [d.id, d.nom]))
  const activite = depotsRecents.slice(0, NB_ACTIVITES)

  // La majuscule du seul premier mot : `text-transform: capitalize` en mettait une à chaque mot, et le mois s'écrivait
  // « Décembre » (la relecture du cabinet neuf, 02/12/2026) — un nom de mois ne prend pas de majuscule en français.
  const jourLong = jourEnLettresAParis(new Date())
  const aujourdhui = jourLong.charAt(0).toUpperCase() + jourLong.slice(1)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>Tableau de bord</h1>
          <p className="page-sous-titre" data-aujourdhui>{aujourdhui}</p>
        </div>
        <div className="page-entete-actions">
          {estChef && <button className="btn btn-primary" onClick={() => setParametres({ nouveau: '1' })}>+ Nouveau dossier</button>}
        </div>
      </div>

      {/* Hors de la grille, au-dessus d'elle et de toute sa largeur : elle ne dépend d'aucune des lectures du tableau de bord (ni
          chargement, ni panne ne la retardent ou ne la taisent), et ce qu'elle dit vaut pour tous les dossiers. */}
      {facturationOuverte && <RibsAConfirmer lecture={ribsAConfirmer} dossiersDuCabinet={designes} className="ribs-a-confirmer-tete" />}

      {/* L'alerte du chiffre d'affaires, à la hausse et à la baisse, des dossiers que le compte suit (la demande du cabinet du
          15/11/2026 ; ses réponses du 16/11/2026) : hors de la grille aussi, sous le drapeau de sa migration ; lue une fois la
          liste revenue, ses dossiers seuls — ceux du client et le dossier du cabinet. Sa lecture est la sienne : sa panne ne tait
          qu'elle. */}
      <LimiteDuChargement>
        <Suspense fallback={null}>
          <HaussesDuChiffreDAffaires
            dossiers={[...dossiers, ...duCabinet]} dossiersDuCabinet={designes}
            cle={loading || erreurChargement !== null ? null : compte} className="ribs-a-confirmer-tete"
          />
        </Suspense>
      </LimiteDuChargement>

      {/* Les dossiers sans lettre de mission en vigueur (OEC9-Q3 (A)) : hors de la grille aussi, sous le module des honoraires,
          lus une fois la liste revenue, par la lecture de l'écran des lettres. */}
      <DossiersSansLettreDuCabinet
        dossiersDuCabinet={[...designes]} className="ribs-a-confirmer-tete"
        actif={estOuvert('honoraires', ouverts) && !loading && erreurChargement === null}
      />

      {/* La copie des fichiers sur un support du cabinet (INAL6) : hors de la grille aussi, sous le drapeau de sa migration. */}
      <CopieDesFichiers className="copie-des-fichiers-tete" />

      {erreurChargement && (
        <div className="card">
          <div className="empty-state">
            Données indisponibles — impossible de charger la liste des dossiers : {erreurChargement}.
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => load(compte)}>Réessayer</button>
            </div>
          </div>
        </div>
      )}

      {loading && !erreurChargement && (
        <div className="bento" aria-busy="true" aria-label="Chargement">
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-widget span-8" />
          <div className="skeleton skeleton-widget span-4" />
        </div>
      )}

      {!loading && !erreurChargement && (
        <>
          {premiersPas && (
            <div className="card premiers-pas" data-premiers-pas style={{ marginBottom: 20 }}>
              <h2 style={{ marginTop: 0 }}>{TITRE_DES_PREMIERS_PAS}</h2>
              <p className="muted" style={{ marginTop: 0 }}>{INTRODUCTION_DES_PREMIERS_PAS}</p>
              <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {premiersPas.map((geste) => (
                  <li key={geste.id}><Link to={geste.chemin}>{geste.libelle}</Link> : {geste.aide}</li>
                ))}
              </ol>
            </div>
          )}
          <div className="bento">
            <div className="span-3">
              <KpiTile libelle="Dossiers suivis" valeur={dossiers.length} detail="hors archivés" />
            </div>
            <div className="span-3">
              {alertesLuesEnEntier ? (
                <KpiTile
                  libelle="À examiner"
                  valeur={nbAvecAlerte}
                  statut={nbAvecAlerte > 0 ? 'warning' : dossiers.length === 0 ? 'neutral' : 'ok'}
                  detail={nbAvecAlerte > 0 ? `${forme(nbAvecAlerte, 'dossier')} avec un point ouvert` : dossiers.length === 0 ? TUILES_SANS_DOSSIER : 'aucun point ouvert'}
                />
              ) : (
                <KpiTile libelle="À examiner" valeur="—" detail={INDICATEURS_LUS_EN_PARTIE} />
              )}
            </div>
            <div className="span-3">
              {alertesLuesEnEntier ? (
                <KpiTile
                  libelle="À jour" valeur={dossiers.length - nbAvecAlerte} statut={dossiers.length === 0 ? 'neutral' : 'ok'}
                  detail={dossiers.length === 0 ? TUILES_SANS_DOSSIER : 'relevés et cotisations reçus'}
                />
              ) : (
                <KpiTile libelle="À jour" valeur="—" detail={INDICATEURS_LUS_EN_PARTIE} />
              )}
            </div>
            <div className="span-3">
              <KpiTile
                libelle="Pièces à valider"
                valeur={lu.pieces ? totalAValider : '—'}
                statut={lu.pieces && totalAValider > 0 ? 'warning' : 'neutral'}
                delta={
                  !lu.depots ? undefined
                    : deltaSemaine === 0
                      ? { texte: 'stable cette semaine' }
                      : { texte: `${deltaSemaine > 0 ? '+' : ''}${accorder(deltaSemaine, 'dépôt')} vs sem. passée`, positif: deltaSemaine > 0 }
                }
                detail={!lu.pieces ? 'pièces à valider lues en partie' : lu.depots ? `${accorder(semaineCourante, 'dépôt')} cette semaine` : 'dépôts récents lus en partie'}
                tendance={lu.depots ? tendanceDepots : undefined}
              />
            </div>

            {duCabinet.length > 0 && (
              <Widget
                className="span-12" titre={TITRE_MON_CABINET}
                sousTitre="Le dossier où le cabinet facture ses propres honoraires — il n’est pas compté parmi les clients" plein
              >
                <div className="liste-priorites">
                  {duCabinet.map((d) => (
                    <Link key={d.id} to={`/dossiers/${d.id}/factures`} className="ligne-priorite">
                      <Avatar nom={d.nom} />
                      <div className="ligne-priorite-corps">
                        <div className="ligne-priorite-nom">{d.nom}</div>
                        <div className="ligne-priorite-raisons">
                          <span className="badge badge-neutral">ses factures</span>
                          {/* Comme sur la ligne d'un client : un compte ne se dit que des pièces lues en entier. */}
                          {lu.pieces && d.nbAValider > 0 && <span className="badge badge-warning">{accorder(d.nbAValider, 'pièce')} à valider</span>}
                        </div>
                      </div>
                      <IconChevron width={18} height={18} className="ligne-chevron" />
                    </Link>
                  ))}
                </div>
              </Widget>
            )}

            <Widget
              className="span-8"
              titre="À traiter en priorité"
              sousTitre={
                !alertesLuesEnEntier && dossiers.length > 0 ? PRIORITES_LUES_EN_PARTIE
                  : priorites.length > 0 ? `${accorder(nbAvecAlerte, 'dossier')} avec un point ouvert — les plus chargés d'abord`
                    : dossiers.length === 0 ? 'Aucun dossier suivi' : 'Tous les dossiers sont à jour'
              }
              plein
            >
              {priorites.length === 0 ? (
                <p className="widget-vide" style={{ padding: '10px 20px 20px' }}>
                  {dossiers.length === 0 ? phraseSansDossier('priorites', { estChef, loading: roleEnChargement })
                    : alertesLuesEnEntier ? 'Aucun dossier ne demande d’intervention.'
                      : 'Aucun point ouvert parmi ce qui a été lu — rien ne permet de dire les dossiers à jour.'}
                </p>
              ) : (
                <div className="liste-priorites">
                  {/* Toute la ligne est le lien, pas un bouton "Ouvrir" en bout de ligne : sur une
                      largeur de téléphone ce bouton n'a pas la place et se retrouvait masqué, ce qui
                      laissait la ligne sans aucune zone cliquable. */}
                  {priorites.map((d) => {
                    const raisons = {
                      pieces: lu.pieces && d.nbAValider > 0,
                      relevesManquants: lu.releves && d.moisEcoules > 0 && d.moisPresents < d.moisEcoules,
                      relevesPrecedents: lu.releves && d.relevesPrecedents !== null,
                      cotisations: lu.cotisations && !d.cotisationsOk,
                    }
                    // Le lien des pièces porte sa demande : « À valider » sur tous les exercices (nl-15#1).
                    return (
                    <Link
                      key={d.id} className="ligne-priorite"
                      to={`/dossiers/${d.id}/${ongletDeLaPriorite(raisons)}`} state={etatDuLienDeLaPriorite(raisons)}
                    >
                      <Avatar nom={d.nom} />
                      <div className="ligne-priorite-corps">
                        <div className="ligne-priorite-nom">{d.nom}</div>
                        <div className="ligne-priorite-raisons">
                          {lu.pieces && d.nbAValider > 0 && <span className="badge badge-warning">{accorder(d.nbAValider, 'pièce')} à valider</span>}
                          {lu.releves && d.moisEcoules > 0 && d.moisPresents < d.moisEcoules && (
                            <span className="badge badge-warning">{accorderLeGroupe(d.moisEcoules - d.moisPresents, 'relevé[s] manquant[s]')}</span>
                          )}
                          {lu.releves && d.relevesPrecedents && (
                            <span className="badge badge-warning">{badgeDesRelevesPrecedents(d.relevesPrecedents)}</span>
                          )}
                          {lu.cotisations && !d.cotisationsOk && <span className="badge badge-neutral">cotisations {d.anneeDesCotisations} absentes</span>}
                        </div>
                      </div>
                      <IconChevron width={18} height={18} className="ligne-chevron" />
                    </Link>
                    )
                  })}
                </div>
              )}
            </Widget>

            <Widget className="span-4" titre="Activité récente" sousTitre={lu.depots ? 'Derniers dépôts de pièces' : 'Derniers dépôts de pièces — lus en partie'} plein>
              {activite.length === 0 ? (
                <p className="widget-vide" style={{ padding: '10px 20px 20px' }}>
                  {lu.depots ? `Aucun dépôt ces ${NB_SEMAINES_TENDANCE} dernières semaines.` : DEPOTS_LUS_EN_PARTIE}
                </p>
              ) : (
                <div className="feed">
                  {/* Chaque dépôt renvoie vers les pièces du dossier concerné — une ligne qui nomme un
                      dossier doit y mener, surtout sur mobile où c'est la seule zone tactile. */}
                  {activite.map((p, i) => (
                    <Link key={`${p.created_at}-${i}`} to={`/dossiers/${p.dossier_id}/pieces`} className="feed-item">
                      <span className="feed-icone"><IconPieces width={16} height={16} /></span>
                      <div className="feed-texte">
                        <strong>{nomDossier.get(p.dossier_id) ?? 'Dossier'}</strong>
                        <span className="feed-fichier">{p.nom_fichier}</span>
                      </div>
                      <span className="feed-date">{dateRelative(p.created_at)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </Widget>

            {/* La réception des factures électroniques, dossier par dossier (FE-013) : l'obligation est au socle, la carte aussi. Elle
                ne se monte qu'ici, la liste revenue en entier ; sa lecture est la sienne, au plus dix dossiers à la fois. */}
            <ReceptionDesDossiers dossiers={[...dossiers, ...duCabinet]} dossiersDuCabinet={designes} cle={compte} />
          </div>

          {designationIllisible && (
            <p className="error-text" style={{ marginBottom: 14 }} title={designationIllisible}>
              Le dossier du cabinet n’a pas pu être distingué des dossiers des clients : il peut être compté parmi eux ci-dessus.{' '}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => load(compte)}>Réessayer</button>
            </p>
          )}

          {erreurIndicateurs && (
            <p className="error-text" style={{ marginBottom: 14 }}>
              Certains indicateurs (pièces, relevés bancaires, cotisations ou activité) n'ont pas pu être chargés —
              les chiffres concernés peuvent être incomplets le temps de ce chargement.{' '}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => load(compte)}>Réessayer</button>
            </p>
          )}

          <Widget
            titre="Tous les dossiers"
            sousTitre={`${accorder(filtered.length, 'dossier')}${search ? ' correspondant à la recherche' : ''}`}
            action={<input className="recherche" placeholder="Rechercher un dossier…" value={search} onChange={(e) => setSearch(e.target.value)} />}
            plein
          >
            <div className="table-scroll">
              {filtered.length === 0 ? (
                <div className="empty-state">{search ? 'Aucun dossier ne correspond.' : phraseSansDossier('liste', { estChef, loading: roleEnChargement })}</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <EnTeteTriable colonne="nom" etat={tri} onTrier={trierPar}>Dossier</EnTeteTriable>
                      <EnTeteTriable colonne="pieces" etat={tri} onTrier={trierPar}>Pièces</EnTeteTriable>
                      <EnTeteTriable colonne="releves" etat={tri} onTrier={trierPar} className="hide-mobile">Relevés {anneeChargee}</EnTeteTriable>
                      <EnTeteTriable colonne="cotisations" etat={tri} onTrier={trierPar} className="hide-mobile">Cotisations {anneeChargee}</EnTeteTriable>
                      <th className="col-ouvrir"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lignesAffichees.map((d) => (
                      <tr key={d.id} className="clickable" onClick={() => navigate(`/dossiers/${d.id}`)}>
                        <td>
                          <div className="cellule-identite">
                            <Avatar nom={d.nom} taille={32} />
                            <span className="cellule-identite-nom">{d.nom}</span>
                          </div>
                        </td>
                        <td>
                          {!lu.pieces ? (
                            <span className="badge badge-neutral">non lues</span>
                          ) : d.nbAValider > 0 ? (
                            <span className="badge badge-warning">{d.nbAValider} à valider</span>
                          ) : (
                            <span className="badge badge-ok">à jour</span>
                          )}
                        </td>
                        <td className="hide-mobile">
                          {/* En janvier, moisEcoules vaut 0 (aucun mois révolu pour l'instant) — pas de division
                              par zéro à afficher, juste rien à attendre encore. */}
                          {!lu.releves ? (
                            <span className="badge badge-neutral">non lus</span>
                          ) : d.tenueDes !== null ? (
                            <span className="muted" style={{ fontSize: '0.8rem' }}>Tenue à partir de {d.tenueDes}</span>
                          ) : d.moisEcoules === 0 ? (
                            <span className="muted" style={{ fontSize: '0.8rem' }}>Aucun mois écoulé</span>
                          ) : (
                            <div className="jauge" style={{ maxWidth: 160 }}>
                              <div className="jauge-segments">
                                {Array.from({ length: d.moisEcoules }, (_, i) => (
                                  <span key={i} className={`jauge-segment ${d.moisCouverts.has(i + 1) ? 'ok' : 'manque'}`} />
                                ))}
                              </div>
                              <div className="jauge-legende"><span>{d.moisPresents}/{d.moisEcoules} mois</span></div>
                            </div>
                          )}
                          {/* L'exercice précédent encore réclamé, sous un badge à part (VUE-Q2 (A)). */}
                          {lu.releves && d.relevesPrecedents && (
                            <div><span className="badge badge-warning">{badgeDesRelevesPrecedents(d.relevesPrecedents)}</span></div>
                          )}
                        </td>
                        <td className="hide-mobile">
                          {!lu.cotisations ? (
                            <span className="badge badge-neutral">non lues</span>
                          ) : d.anneeDesCotisations === null ? (
                            <span className="badge badge-neutral">pas encore réclamées</span>
                          ) : d.cotisationsOk ? (
                            <span className="badge badge-ok">enregistrées{d.anneeDesCotisations !== anneeChargee ? ` en ${d.anneeDesCotisations}` : ''}</span>
                          ) : (
                            <span className="badge badge-warning">aucune{d.anneeDesCotisations !== anneeChargee ? ` en ${d.anneeDesCotisations}` : ''}</span>
                          )}
                        </td>
                        <td className="col-ouvrir">
                          {/* Bouton sur ordinateur, simple chevron sur mobile (voir index.css) : la
                              ligne entière reste cliquable dans les deux cas, mais un bouton "Ouvrir"
                              mangerait un tiers de la largeur d'un téléphone. */}
                          <Link to={`/dossiers/${d.id}`} className="btn btn-outline btn-sm" onClick={(e) => e.stopPropagation()}>
                            Ouvrir
                          </Link>
                          <IconChevron width={18} height={18} className="ligne-chevron chevron-mobile" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Widget>
        </>
      )}

      {showNew && !estChef && <CreationAuChefSeul onClose={() => setParametres({}, { replace: true })} />}
      {showNew && estChef && (
        <NewDossierModal
          onClose={() => setParametres({}, { replace: true })}
          // La barre latérale tient sa propre liste des dossiers : la création reste sur le tableau de
          // bord, donc ne l'y ramène pas — sans ce signal, le nouveau dossier n'y apparaîtrait qu'au
          // prochain rechargement de la page.
          onCreated={() => { load(compte); signalerMajDossiers() }}
        />
      )}
    </>
  )
}

// La fenêtre que `?nouveau=1` ouvre à un compte qui n'est pas chef du cabinet : la raison, et « Fermer » seul.
function CreationAuChefSeul({ onClose }: { onClose: () => void }) {
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({ fermer: onClose, enCours: false, saisieModifiee: null })
  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-creation-au-chef-seul" style={{ width: 'min(420px, 92vw)' }}>
        <h2 id="fenetre-creation-au-chef-seul" style={{ marginTop: 0 }}>Nouveau dossier</h2>
        <p>{CREATION_AU_CHEF_SEUL}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

function NewDossierModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { monCabinetId } = useAuth()
  const [nom, setNom] = useState('')
  const [siret, setSiret] = useState('')
  const [contactNom, setContactNom] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const nomNet = nom.trim()
  // LA PREMIÈRE ANNÉE TENUE (PREMIERE-ANNEE-Q1 (A), 18/12/2026) : la fenêtre la DEMANDE, l'année en cours proposée (au jour de Paris,
  // lue à l'ouverture de la fenêtre, jamais au chargement du module). Jugée par le module de la carte « Changer l'année »
  // (`lireLaSaisieDeLaPremiereAnnee`) : mêmes bornes, mêmes mots, aucune règle recopiée ; vidée, elle part « non dite » (nulle).
  // L'année proposée, gardée telle qu'elle a été lue : la saisie qui s'en écarte est une saisie à perdre (Échap la demande).
  // PREMIERE-ANNEE-JANV-Q1 (B), derrière `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (levé le 25/12/2026) : en janvier, au jour de Paris, l'année
  // PRÉCÉDENTE (`premiereAnneeProposeeLe`), et la proposition suit le jour (la fenêtre restée ouverte du 31 janvier au 1er février)
  // tant que le cabinet n'a rien tapé, comme une date proposée (`useDateDuJourProposee`). Baissé : l'année lue à l'ouverture, d'hier.
  const jourDeParis = useJourDeParis()
  const [premiereAnneeALOuverture] = useState(() => String(premiereAnneeALaCreation()))
  const premiereAnneeProposee = PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE ? String(premiereAnneeProposeeLe(jourDeParis)) : premiereAnneeALOuverture
  const [premiereAnneeTapee, setPremiereAnneeSaisie] = useState<string | null>(null)
  const premiereAnneeSaisie = premiereAnneeTapee ?? premiereAnneeProposee
  const lectureDeLAnnee = lireLaSaisieDeLaPremiereAnnee(premiereAnneeSaisie)
  const refusDeLAnnee = PREMIERE_ANNEE_TENUE_PREVUE && lectureDeLAnnee.etat === 'refusee' ? lectureDeLAnnee.motif : null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // La profession détectée, gardée AVEC le SIRET pour lequel elle a été lue (relecture adverse du 12/12/2026) : un SIRET changé
  // puis validé par Entrée, sans quitter le champ, partait avec la profession de l'ancien — et le cockpit n'offre plus la détection
  // à un dossier qui a déjà un code NAF. Elle ne vaut que pour le SIRET saisi.
  const [nafDetecte, setNafDetecte] = useState<{ siret: string; codeNaf: string; libelleNaf: string | null } | null>(null)
  const siretSaisi = siretDuDossierAEnregistrer(siret)
  const nafDuSiret = nafDetecte !== null && nafDetecte.siret === siretSaisi ? nafDetecte : null
  const codeNaf = nafDuSiret?.codeNaf ?? null
  const libelleNaf = nafDuSiret?.libelleNaf ?? null
  const avisDuSiret = avisDuSiretDuDossier(siret)
  // La détection en cours ou son issue, gardée avec son SIRET comme la profession.
  const [detection, setDetection] = useState<{ siret: string; issue: 'en_cours' | 'detectee' | 'introuvable' } | null>(null)
  const detectionDuSiret = detection !== null && detection.siret === siretSaisi ? detection.issue : null
  // Le numéro de la dernière détection partie : la réponse d'une détection dépassée (un SIRET changé entre-temps) ne s'écrit pas.
  const derniereDetection = useRef(0)
  const detectionEnVol = useRef<string | null>(null)

  // Verrou d'exécution en `useRef`, pas en état React : `setSaving(true)` ne prend effet qu'au rendu suivant, donc
  // `disabled={saving}` laisse passer deux soumissions rapprochées — sur un FORMULAIRE le déclencheur n'est même pas le double
  // clic mais deux « Entrée » (CLAUDE.md, motif déjà vu sur AccesTab et FactureAvoirModal). Posé AVANT le `try` : dedans, le
  // `return` de la deuxième soumission sortirait par le `finally`, qui relâcherait le verrou de la PREMIÈRE, encore en cours.
  //
  // Le doublon ne coûte pas qu'une ligne de trop : la base n'en dédoublonne aucune (`dossiers` n'a d'unique que le code e-mail que
  // ses déclencheurs fabriquent pour chaque ligne), donc deux dossiers de même nom, dont le second est à repérer puis à supprimer.
  // Le verrou se relâche dans le `finally` sans attendre la relecture de la liste : le formulaire se referme sur un succès, et la
  // liste relue (`onCreated`) est celle du tableau de bord derrière lui, pas la sienne.
  const creationEnCours = useRef(false)
  // Ce que le modèle n'a pas fait, le dossier créé (phraseDuModeleNonApplique, MODELE_SANS_REPONSE), nul sinon.
  const [modeleNonApplique, setModeleNonApplique] = useState<string | null>(null)
  // La création partie sans réponse (CREATION_SANS_REPONSE) : « Créer » ne s'offre plus.
  const [creationIncertaine, setCreationIncertaine] = useState(false)
  // Une issue que la fenêtre dit et qu'un second « Créer » doublerait : le dossier créé (modèle refusé) ou peut-être créé.
  const creationJouee = modeleNonApplique !== null || creationIncertaine
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    // Le dossier créé (le modèle seul refusé), ou peut-être créé (la réponse perdue, que la fenêtre dit de fermer), n'est plus une
    // saisie à perdre : Échap ferme sans la question.
    saisieModifiee: !creationJouee && (nom !== '' || siret !== '' || contactNom !== '' || contactEmail !== ''
      || (PREMIERE_ANNEE_TENUE_PREVUE && premiereAnneeSaisie !== premiereAnneeProposee))
      ? 'le dossier en cours de saisie' : null,
  })
  // Le modèle de plan du cabinet (ligne 43, PC5), sous le drapeau de sa migration : lu à l'ouverture, pour DIRE avant le
  // clic ce que « Créer » en fera — l'appliquer s'il règle au moins un rôle, sinon rien. Lu en partie ou refusé, le
  // dossier se crée sans lui, et la fenêtre l'a dit ; tant qu'il n'est pas revenu, « Créer » attend.
  const [modele, setModele] = useState<{ cabinetId: string; lecture: LectureDuModele } | null>(null)
  useEffect(() => {
    if (!MODELE_DU_CABINET_PREVU || !monCabinetId) return
    let annule = false
    void lireLeModeleDuCabinet(monCabinetId).then((lu) => { if (!annule) setModele(lu) })
    return () => { annule = true }
  }, [monCabinetId])
  const modeleLu = modele !== null && modele.cabinetId === monCabinetId ? modele.lecture : null
  const modeleEnLecture = MODELE_DU_CABINET_PREVU && monCabinetId !== null && modeleLu === null
  const aLaCreation = MODELE_DU_CABINET_PREVU
    ? modeleALaCreation(monCabinetId ? modeleLu : { modele: null, motif: 'le cabinet du compte n’est pas connu' })
    : null

  // La profession se détecte sur un clic (CLAUDE.md, RGPD.md : toute API tierce part d'un clic), jamais à la sortie du champ.
  // Jamais bloquant : un SIRET introuvable se dit, et le code NAF se saisit plus tard (lib/sirene.ts).
  async function detecterNaf() {
    const pour = siretSaisi
    if (pour === null || !/^\d{14}$/.test(pour) || detectionEnVol.current === pour) return
    detectionEnVol.current = pour
    const numero = ++derniereDetection.current
    setDetection({ siret: pour, issue: 'en_cours' })
    const infos = await rechercherCodeNaf(pour)
    if (numero !== derniereDetection.current) return
    detectionEnVol.current = null
    setDetection({ siret: pour, issue: infos ? 'detectee' : 'introuvable' })
    if (infos) setNafDetecte({ siret: pour, codeNaf: infos.codeNaf, libelleNaf: infos.libelleNaf })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (creationEnCours.current || modeleEnLecture || creationJouee) return
    // `required` laisse passer un nom fait de blancs : le dossier se serait créé sans nom lisible.
    if (nomNet === '') {
      setError('Saisissez le nom du client.')
      return
    }
    // Le refus de la première année se dit avant tout envoi, sous son champ, aux mots de la carte (la base redirait la même borne) ;
    // rien ne part.
    if (refusDeLAnnee !== null) return
    creationEnCours.current = true
    setSaving(true)
    setError(null)
    // La réponse n'est pas revenue : le dossier est peut-être créé. La liste et la barre latérale se relisent.
    const coupee = () => {
      setCreationIncertaine(true)
      onCreated()
    }
    try {
      // LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts ; PREMIERE-ANNEE-Q1 (A)) : celle que le cabinet a choisie dans la
      // fenêtre — l'année en cours AU JOUR DE PARIS proposée, modifiable —, jamais posée par la base (aucun défaut : une restauration
      // d'avant y aurait posé l'année du jour) ; vidée, nulle (« non dite », tout se réclame comme hier). Sous le drapeau, baissé
      // jusqu'à la migration : la colonne n'existe pas, et l'insertion part exactement comme hier.
      const premiereAnnee = PREMIERE_ANNEE_TENUE_PREVUE
        ? { premiere_annee_tenue: lectureDeLAnnee.etat === 'dite' ? lectureDeLAnnee.annee : null }
        : {}
      if (aLaCreation !== null) {
        // Le dossier, puis le modèle : la base rend l'identifiant du dossier créé, et un refus du modèle laisse le
        // dossier tel qu'il est (le plan de l'application), dit dans la fenêtre restée ouverte.
        const { data, error } = await supabase.from('dossiers').insert({
          nom: nomNet,
          siret: siretSaisi,
          contact_nom: contactNom.trim() || null,
          contact_email: contactEmail.trim() || null,
          code_naf: codeNaf,
          libelle_naf: libelleNaf,
          ...premiereAnnee,
        }).select('id').single()
        if (error && estUneCoupureDuReseau(error)) {
          coupee()
          return
        }
        if (error || !data) {
          setError(error ? messageErreur(error, 'Le dossier n’a pas pu être créé.') : 'Le dossier n’a pas pu être créé.')
          return
        }
        if (aLaCreation.applique) {
          const issue = await appliquerLeModeleAuDossier(data.id)
          if (!issue.applique) {
            setModeleNonApplique(estUneCoupureDuReseau(issue.refus) ? MODELE_SANS_REPONSE : phraseDuModeleNonApplique(issue.refus))
            onCreated()
            return
          }
        }
        onCreated()
        onClose()
        return
      }
      const { error } = await supabase.from('dossiers').insert({
        nom: nomNet,
        siret: siretSaisi,
        contact_nom: contactNom.trim() || null,
        contact_email: contactEmail.trim() || null,
        code_naf: codeNaf,
        libelle_naf: libelleNaf,
        ...premiereAnnee,
      })
      if (error && estUneCoupureDuReseau(error)) {
        coupee()
        return
      }
      if (error) {
        setError(messageErreur(error, 'Le dossier n’a pas pu être créé.'))
        return
      }
      onCreated()
      onClose()
    } finally {
      creationEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-nouveau-dossier" style={{ width: 'min(420px, 92vw)' }}>
        <h2 id="fenetre-nouveau-dossier" style={{ marginTop: 0 }}>Nouveau dossier</h2>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="nom">Nom du client</label>
            <input id="nom" required value={nom} onChange={(e) => setNom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="siret">SIRET</label>
            {/* La frappe n'efface que ce qui porte sur le SIRET — son avis, recalculé à chaque frappe — : un refus de la base ou
                « Saisissez le nom du client. » restent jusqu'au prochain envoi (12/12/2026). */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input id="siret" value={siret} onChange={(e) => setSiret(e.target.value)} style={{ flex: '1 1 180px', minWidth: 0 }}
                aria-describedby={avisDuSiret ? 'siret-avis' : undefined} />
              {siretSaisi !== null && /^\d{14}$/.test(siretSaisi) && !nafDuSiret && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={detectionDuSiret === 'en_cours'}
                  onClick={() => { void detecterNaf() }}>
                  Détecter la profession
                </button>
              )}
            </div>
            {avisDuSiret && <span id="siret-avis" className="error-text" style={{ fontSize: '0.82rem' }}>{avisDuSiret}</span>}
            {detectionDuSiret === 'en_cours' && <span className="muted" style={{ fontSize: '0.82rem' }}>Détection de la profession…</span>}
            {detectionDuSiret === 'introuvable' && <span className="muted" style={{ fontSize: '0.82rem' }}>{PROFESSION_INTROUVABLE_A_LA_CREATION}</span>}
            {(libelleNaf || codeNaf) && (
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                Profession détectée : {libelleNaf ?? `code NAF ${codeNaf}`}
              </span>
            )}
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="contactNom">Contact</label>
              <input id="contactNom" value={contactNom} onChange={(e) => setContactNom(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="contactEmail">E-mail du contact</label>
              <input id="contactEmail" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
            </div>
          </div>
          {PREMIERE_ANNEE_TENUE_PREVUE && (
            <div className="field">
              <label htmlFor="premiereAnneeNouveauDossier">Première année tenue</label>
              <input
                id="premiereAnneeNouveauDossier" type="text" inputMode="numeric" maxLength={4} autoComplete="off" value={premiereAnneeSaisie}
                placeholder={`${PREMIERE_ANNEE_MINIMALE} à ${PREMIERE_ANNEE_MAXIMALE}`} disabled={saving}
                // La frappe ne touche qu'à ce qui porte sur l'année (son refus, sous le champ) : un refus de la base reste jusqu'au
                // prochain envoi, comme pour le SIRET (12/12/2026 ; relecture adverse du 18/12/2026).
                onChange={(e) => setPremiereAnneeSaisie(e.target.value)}
                aria-invalid={refusDeLAnnee !== null}
                aria-describedby="premiere-annee-nouveau-dossier-aide"
              />
              <span id="premiere-annee-nouveau-dossier-aide" className={refusDeLAnnee ? 'error-text' : 'muted'} style={{ fontSize: '0.82rem' }}>
                {refusDeLAnnee ?? (lectureDeLAnnee.etat === 'dite'
                  ? phraseDeLaPremiereAnnee(lectureDeLAnnee.annee, aujourdHuiAParis(), PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE, AUCUN_EXERCICE_CLOS_NI_VALIDE)
                  : 'Vide, la première année reste « non dite » et tout se réclame comme avant.')}
              </span>
            </div>
          )}
          {aLaCreation && <p className="muted" style={{ fontSize: '0.85rem' }}>{aLaCreation.phrase}</p>}
          {error && <p className="error-text">{error}</p>}
          {creationIncertaine && <p className="error-text" role="alert">{CREATION_SANS_REPONSE}</p>}
          {modeleNonApplique && <p className="error-text">{modeleNonApplique}</p>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" className="btn btn-outline" onClick={onClose}>{creationJouee ? 'Fermer' : 'Annuler'}</button>
            {!creationJouee && (
              <button type="submit" className="btn btn-primary"
                disabled={saving || modeleEnLecture || refusDeLAnnee !== null}>{saving ? 'Création…' : 'Créer'}</button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
}
