import { useEffect, useRef, useState } from 'react'
import { controlerBalance, lireBalance, phraseDuRefusDesColonnes, type ControleBalance, type ResultatLectureBalance } from '../../lib/balanceImport'
import { dateOuverture, preparerANouveaux } from '../../lib/aNouveaux'
import { parseCsv } from '../../lib/csv'
import { decoderUtf8OuWindows1252 } from '../../lib/decodageTexte'
import { hashFichier } from '../../lib/extraction'
import { anneeDe, aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { lireTout } from '../../lib/lectureComplete'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { messageErreur } from '../../lib/messageErreur'
import { supabase } from '../../lib/supabase'
import type { LectureDuPlan } from '../../lib/planComptable'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { CATEGORIES_DU_DOSSIER_PREVUES } from '../../lib/categoriesDuDossier'
import CategoriesDeLaBalance from './CategoriesDeLaBalance'
import { PLAN_DEPUIS_LA_BALANCE_PREVU, planDepuisLaBalance, type ChoixDuPlan, type PlanLu } from '../../lib/planDepuisLaBalance'
import {
  lireLePlanDeLaReprise,
  lireLesComptesDesCategories,
  reglerPuisRelireLePlan,
  type LectureDesComptesDesCategories,
  type LectureDesRolesHorsDuPlan,
} from '../../lib/planDepuisLaBalanceLecture'
import {
  confirmationDuReglage,
  etatDuPlanPropose,
  nomDuRole,
  phraseDesBanquesReunies,
  texteDUnChangement,
  texteDUnEcarte,
} from '../../lib/planDepuisLaBalanceVue'
import type { ANouveau } from '../../lib/types'
import { refusDeLaCaisseALaReprise, type LigneDOuverture } from '../../lib/caisseEcran'
import { lireLaCaisseDuDossier, type LectureDeLaCaisseDuDossier } from '../../lib/caisseDuDossierLecture'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { useRelectureDesAnnees } from '../../context/AnneeContext'
import { exerciceProposeALaReprise, exercicesProposesALaReprise } from '../../lib/premiereAnneeTenue'

// La reprise d'un dossier venu d'un autre logiciel. Deux temps, et c'est ce qui la rend sûre :
//
//   1. LIRE ET CONTRÔLER la balance (`lib/balanceImport.ts`) — « cet export de mon ancien logiciel
//      est-il entier ? » se répond avant tout le reste. Une balance qui ne boucle pas n'est pas une
//      balance, c'est un fichier amputé.
//   2. EN FAIRE LES À-NOUVEAUX du dossier (`lib/aNouveaux.ts`), sur un clic, après avoir montré ce qui
//      sera écrit — décision du cabinet du 26/09/2026 (ligne 29 de la feuille de route). Rien ne part
//      sans ce clic, et l'enregistrement se fait en une transaction qui REMPLACE l'ouverture
//      précédente plutôt que de s'y ajouter : un dossier n'a qu'une ouverture.
//
// L'empreinte du fichier voyage avec les à-nouveaux : elle est leur justificatif dans la piste
// d'audit, comme celle d'une pièce.
//
// UN EXERCICE VALIDÉ FIGE L'OUVERTURE (ligne 26.6, étape d) : dès qu'un exercice du dossier l'est, les à-nouveaux ne
// s'enregistrent, ne se remplacent ni ne se retirent plus — le refus de la base (`garder_a_nouveaux_valides`). La
// balance se lit et se contrôle toujours : c'est une question sur un fichier, pas une écriture.
//
// LA REPRISE PROPOSE LE PLAN (ligne 43, étape PC6), derrière `PLAN_DEPUIS_LA_BALANCE_PREVU`, levé le 04/12/2026 — baissé, la
// carte d'hier à l'identique. Levé, la balance équilibrée s'ouvre en DEUX TEMPS : (1) le plan qu'elle propose, rôle par rôle
// (`planDepuisLaBalance`) — un compte, un choix entre plusieurs, rien —, les comptes écartés et pourquoi ; le cabinet
// choisit là où il y en a plusieurs, et « Régler le plan » envoie le plan ENTIER à `regler_plan_du_dossier`, puis RELIT le
// plan (`plan_du_dossier`), que la page reçoit aussi (`onPlanRelu`) ; (2) les à-nouveaux rangés sur ce plan relu, comme
// hier. Les comptes des catégories du dossier et des communes sont LUS en entier ; lus en partie, aucun geste. Le second
// temps ne s'offre que sur un plan À JOUR : le plan lu tient déjà tout ce que le cabinet retient de la balance.

// Ce que la base dit d'une ouverture figée, mot pour mot.
export const OUVERTURE_FIGEE = 'Un exercice de ce dossier est validé : son ouverture ne change plus.'

// Un export comptable français sort souvent en CP1252, pas en UTF-8 : les libellés sont les NOMS DE
// COMPTES, donc l'essentiel de ce qu'un humain lit sur cet écran. Décoder de travers rendrait
// « Fournisseurs » en « Fournisseurs » et ferait douter du reste. On tente l'UTF-8 en mode strict —
// qui LÈVE sur une séquence invalide, là où le mode indulgent rend un U+FFFD qu'il faudrait ensuite
// aller renifler — et on retombe sur windows-1252, qui ne peut pas échouer (`lib/decodageTexte.ts`, la
// même règle que l'import d'un relevé bancaire).
// Les CHIFFRES, eux, sont de l'ASCII dans les deux cas : le contrôle d'équilibre reste juste même si
// ce repli se trompait.
const decoder = (octets: ArrayBuffer): string => decoderUtf8OuWindows1252(octets).texte

const CAISSE_A_LIRE = 'Lecture de la caisse du dossier…'
const pluriel = (n: number, mot: string, marque = 's') => `${n} ${mot}${n > 1 ? marque : ''}`
// Les comptes de la balance d'où vient un candidat, entre parenthèses, seulement quand ils disent autre chose que lui (un 5120000
// ramené à 512000, deux comptes réunis) : « Retenir 101300 (101300) » répétait le compte (relecture du dossier neuf, 18/12/2026).
const origineDuCandidat = (c: { compte: string; comptesOrigine: readonly string[] }): string =>
  c.comptesOrigine.length === 1 && c.comptesOrigine[0] === c.compte ? '' : ` (${c.comptesOrigine.join(', ')})`

// L'ouverture enregistrée du dossier, lue en entier : à l'ouverture de la carte, puis après chaque geste, sous son verrou.
// Les deux lectures ci-dessous écrivent chacune leur tranche : les scanners des lectures (`triTotal.test.ts`,
// `lecturesSignalees.test.ts`) lisent la table et le tri dans la fermeture même de `lireTout`.

// UNE SUPPRESSION LIT LES LIGNES RETIRÉES (relecture du 12/12/2026, VERS-Q4, la règle d'`AUCUNE_LIGNE_RETIREE`) : le retrait
// vise toutes les lignes d'un dossier dont l'ouverture est lue et montrée ; aucune rendue, rien n'a été retiré par ce geste — la
// RLS refuse sans erreur, ou un autre poste l'avait déjà fait. Au pluriel, puisqu'il en vise plusieurs.
const AUCUN_A_NOUVEAU_RETIRE: { readonly message: string } = { message: 'ils l’étaient déjà, ou la base a refusé de les retirer.' }

// Ce que dit une réponse perdue (connexion coupée), et ce que le cabinet relit : la carte relit l'ouverture elle-même, sous le
// verrou du geste, et la montre — ou dit qu'elle n'a pas pu la lire.
const OUVERTURE_A_RELIRE = 'l’ouverture enregistrée'

// `planLu` : le plan comptable du dossier (lib/planComptable.ts), ses libellés et ses préfixes — la reprise y range la
// banque et la TVA (PC6 levé : tout compte de rôle), et y ouvre le résultat d'avant. `onPlanRelu` : le plan relu après
// « Régler le plan », pour la page, qui le donne à tous les onglets.
// `premiereAnneeTenue` : la première année tenue du dossier telle que la page l'a lue (nulle : non dite ; `undefined` : pas lue),
// l'exercice que la carte propose d'emblée (BAL-EXERCICE-Q1 (A)). Sans valeur par défaut.
export default function BalanceCard({ dossierId, planLu, onPlanRelu, premiereAnneeTenue }: {
  dossierId: string
  planLu: PlanLu
  onPlanRelu: (dossierId: string, lecture: LectureDuPlan) => void
  premiereAnneeTenue: number | null | undefined
}) {
  const [nomFichier, setNomFichier] = useState<string | null>(null)
  const [empreinte, setEmpreinte] = useState<string | null>(null)
  const [lecture, setLecture] = useState<ResultatLectureBalance | null>(null)
  const [controle, setControle] = useState<ControleBalance | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  // L'ouverture déjà enregistrée, gardée avec le dossier pour lequel elle a été lue. Relue après chaque enregistrement ou retrait,
  // AVANT que le verrou du geste se relâche (relecture du 12/12/2026) : relâché plus tôt, le bouton redevenait « Enregistrer » sur
  // l'ouverture d'avant, et un second clic réécrivait sans la confirmation qui la nomme.
  const [ouvertureLue, setOuvertureLue] = useState<{ dossierId: string; lignes: ANouveau[]; motif: string | null } | null>(null)
  const ouvertureChargee = ouvertureLue !== null && ouvertureLue.dossierId === dossierId
  const ouverture = ouvertureChargee ? ouvertureLue.lignes : []
  const ouvertureIllisible = ouvertureChargee ? ouvertureLue.motif : null
  // sql-6#1 : la caisse du dossier, lue en entier avec l'ouverture — remplacer ou retirer les à-nouveaux peut la rendre négative
  // un jour qui suit l'ouverture, ce que la base refuse en fin de transaction. Dit avant le clic ; illisible, le geste se retient.
  const [caisseLue, setCaisseLue] = useState<LectureDeLaCaisseDuDossier | null>(null)
  const caisseDuDossier = caisseLue && caisseLue.dossierId === dossierId ? caisseLue : null
  const commencer = useDerniereLecture()

  // L'exercice qu'ouvrent les soldes : d'ordinaire celui qui suit la balance, donc l'année en cours
  // pour un dossier repris maintenant. Un choix du cabinet, montré avant d'enregistrer. Tant que la carte est VIERGE, l'année en
  // cours SUIT le jour de Paris (lib/jourDeParis.ts) : une carte ouverte le 31 décembre proposait encore, en janvier, l'exercice
  // de l'année finie — et l'écrivait au clic. Dès qu'un fichier est choisi, l'exercice se fige à l'année du geste (relecture
  // adverse du 19/12/2026) : un aperçu préparé le 31 décembre ne passe pas seul à l'autre exercice au retour en janvier.
  const jourDeParis = useJourDeParis()
  const [exerciceChoisi, setExercice] = useState<number | null>(null)
  // La première année tenue, quand elle est dite, plutôt que l'année en cours (BAL-EXERCICE-Q1 (A), lib/premiereAnneeTenue.ts).
  const exercice = exerciceChoisi ?? exerciceProposeALaReprise(anneeDe(jourDeParis), premiereAnneeTenue)
  const [enregistrement, setEnregistrement] = useState(false)
  // Verrou d'exécution : `enregistrement` est un état React, qui ne prend effet qu'au rendu suivant —
  // deux clics du même rendu passeraient tous deux.
  const enregistrementEnCours = useRef(false)
  const [retrait, setRetrait] = useState(false)
  // Verrou d'exécution du retrait (relecture du 12/12/2026 : il n'en avait pas — deux clics du même rendu retiraient deux fois).
  const retraitEnCours = useRef(false)
  const [erreurEnregistrement, setErreurEnregistrement] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const { anneesValidees } = useExercicesValides()
  // Les à-nouveaux enregistrés ou retirés font ou défont une année du dossier : la page la relit (`useRelectureDesAnnees`).
  const relireLesAnnees = useRelectureDesAnnees()
  const ouvertureFigee = anneesValidees.length > 0

  // PC6 : les comptes des catégories, lus avec le dossier pour lequel ils l'ont été ; le plan relu par cette carte après
  // son réglage ; les choix du cabinet, rôle par rôle (remis à zéro avec le fichier).
  const [categoriesLues, setCategoriesLues] = useState<LectureDesComptesDesCategories | null>(null)
  const categories = categoriesLues && categoriesLues.dossierId === dossierId ? categoriesLues : null
  // Les rôles que la base porte hors de la lecture du plan (le personnel des notes de frais) : `enregistrer_a_nouveaux`
  // les juge comme les autres, la carte les lit avec le dossier, à l'ouverture puis à chaque relecture du plan.
  const [horsLus, setHorsLus] = useState<LectureDesRolesHorsDuPlan | null>(null)
  const hors = horsLus && horsLus.dossierId === dossierId ? horsLus : null
  const horsDuDossier = hors?.etat === 'lus' ? hors.roles : null
  const [planRelu, setPlanRelu] = useState<{ dossierId: string; lu: PlanLu } | null>(null)
  const lu: PlanLu = planRelu && planRelu.dossierId === dossierId ? planRelu.lu : planLu
  const plan = lu.plan
  const [choix, setChoix] = useState<ChoixDuPlan>({})
  const [reglage, setReglage] = useState(false)
  // Verrou d'exécution du réglage : posé avant le `try`, relâché dans le `finally`, après la relecture du plan.
  const reglageEnCours = useRef(false)
  const [erreurReglage, setErreurReglage] = useState<string | null>(null)
  const [confirmationReglage, setConfirmationReglage] = useState<string | null>(null)

  // Les comptes des catégories, relus APRÈS que le troisième temps en a créé (relecture adverse du 13/12/2026) : la proposition du plan
  // les ignorait jusqu'au rechargement, et laissait régler un rôle sur le compte d'une catégorie neuve, que la base refuse. Le numéro
  // de lecture fait gagner la dernière partie sur celle de l'ouverture.
  const commencerLesCategories = useDerniereLecture()
  async function relireLesComptesDesCategories(): Promise<void> {
    const courante = commencerLesCategories()
    const lecture = await lireLesComptesDesCategories(dossierId)
    if (!courante()) return
    setCategoriesLues(lecture)
  }
  useEffect(() => {
    if (!PLAN_DEPUIS_LA_BALANCE_PREVU) return
    let annule = false
    void relireLesComptesDesCategories()
    lireLePlanDeLaReprise(dossierId).then((lecture) => {
      if (!annule) setHorsLus(lecture.hors)
    })
    return () => { annule = true }
  }, [dossierId])

  // La caisse se lit avec ses espèces des factures sources, basculé ou non : un dossier qui n'a pas basculé n'a aucune facture
  // source, la lecture n'en rend aucune.
  useEffect(() => {
    const courante = commencer()
    void Promise.all([
      lireTout<ANouveau>((debut, fin) =>
        supabase.from('a_nouveaux').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
      ),
      lireLaCaisseDuDossier(dossierId, true),
    ]).then(([{ lignes, motif }, caisse]) => {
      if (!courante()) return
      setOuvertureLue({ dossierId, lignes, motif })
      setCaisseLue(caisse)
    })
  }, [commencer, dossierId])

  async function relireLOuverture() {
    const courante = commencer()
    const [{ lignes, motif }, caisse] = await Promise.all([
      lireTout<ANouveau>((debut, fin) =>
        supabase.from('a_nouveaux').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
      ),
      lireLaCaisseDuDossier(dossierId, true),
    ])
    if (!courante()) return
    setOuvertureLue({ dossierId, lignes, motif })
    setCaisseLue(caisse)
  }

  async function choisir(e: React.ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0]
    // Réinitialiser AVANT de lire : sans ça, un second fichier illisible laisserait à l'écran le
    // résultat du premier, sous le nom du second — et l'enregistrerait sous l'empreinte du premier.
    setLecture(null)
    setControle(null)
    setErreur(null)
    setEmpreinte(null)
    setConfirmation(null)
    setErreurEnregistrement(null)
    setChoix({})
    setErreurReglage(null)
    setConfirmationReglage(null)
    setNomFichier(fichier?.name ?? null)
    e.target.value = ''
    if (!fichier) return
    // L'exercice ne suit plus le jour : celui que montre l'aperçu est celui qui part au clic, quel que soit le jour du clic.
    setExercice((avant) => avant ?? exerciceProposeALaReprise(anneeDe(aujourdHuiAParis()), premiereAnneeTenue))

    setEnCours(true)
    try {
      const [octets, hash] = await Promise.all([fichier.arrayBuffer(), hashFichier(fichier)])
      const resultat = lireBalance(parseCsv(decoder(octets)))
      setLecture(resultat)
      setControle(controlerBalance(resultat.lignes))
      setEmpreinte(hash)
    } catch (err) {
      setErreur(messageErreur(err, 'Ce fichier n’a pas pu être lu.'))
    } finally {
      setEnCours(false)
    }
  }

  // Seulement sur une balance reconnue ET équilibrée : sur un fichier amputé, préparer des à-nouveaux
  // reviendrait à ouvrir un dossier sur des soldes dont on sait qu'ils sont faux.
  const balanceEquilibree = lecture?.colonnes && controle?.equilibree ? lecture.lignes : null
  // PC6 : le plan que la balance propose, sur des catégories ET des rôles hors du plan lus EN ENTIER — sinon aucune
  // proposition, donc aucun geste.
  const propositions = PLAN_DEPUIS_LA_BALANCE_PREVU && balanceEquilibree && categories?.etat === 'lus' && horsDuDossier !== null
    ? planDepuisLaBalance(balanceEquilibree, lu, categories.comptes) : null
  // Le refus de la caisse pour l'ouverture d'APRÈS le geste, avant le clic (sql-6#1) ; nul quand ni l'ouverture lue ni celle
  // d'après ne touchent le compte de la caisse du plan. Une caisse pas encore lue, ou lue en partie, retient le geste.
  function refusDeLaCaisse(apres: readonly LigneDOuverture[]): string | null {
    if (![...ouverture, ...apres].some((l) => l.compte === plan.caisse)) return null
    if (caisseDuDossier === null) return CAISSE_A_LIRE
    if (caisseDuDossier.etat === 'absente') return null
    if (caisseDuDossier.etat === 'incomplete') {
      return `La caisse du dossier n’a pas pu être lue en entier (${caisseDuDossier.motif}) : on ne sait pas si ce geste la rendrait `
        + 'négative un jour qui suit l’ouverture, ce que la base refuse. Rechargez la page.'
    }
    return refusDeLaCaisseALaReprise(plan.caisse, caisseDuDossier.donnees, ouverture, apres)
  }
  const refusCaisseDuRetrait = ouverture.length > 0 ? refusDeLaCaisse([]) : null
  // Les à-nouveaux pas encore revenus se disent en lecture, jamais comme une lecture partielle (jourd-1#1) ; le remède du refus
  // ne nomme « Retirer les à-nouveaux » que là où la carte l'offre (jourd-1#2).
  const etatDuPlan = propositions && horsDuDossier !== null ? etatDuPlanPropose(propositions, choix, lu, horsDuDossier,
    !ouvertureChargee ? 'a_lire' : ouvertureIllisible === null ? ouverture.length : null,
    !ouvertureFigee && refusCaisseDuRetrait === null) : null
  // Le drapeau levé, les à-nouveaux ne se préparent que sur un plan à jour : rangés sur un autre, la base les refuserait.
  const planPret = !PLAN_DEPUIS_LA_BALANCE_PREVU || etatDuPlan?.etat === 'a_jour'
  const preparation = balanceEquilibree && planPret ? preparerANouveaux(balanceEquilibree, exercice, plan, horsDuDossier) : null
  const anneeCourante = anneeDe(jourDeParis)

  const refusCaisseDeLEnregistrement = preparation && !preparation.refus
    ? refusDeLaCaisse(preparation.lignes.map((l) => ({ date: dateOuverture(exercice), compte: l.compte, sens: l.sens, montant: l.montant })))
    : null
  const exercicesProposes = exercicesProposesALaReprise(anneeCourante, premiereAnneeTenue)

  async function reglerLePlan() {
    if (etatDuPlan?.etat !== 'a_regler') return
    if (reglageEnCours.current) return
    if (!window.confirm(confirmationDuReglage(etatDuPlan.changements))) return
    reglageEnCours.current = true
    setReglage(true)
    setErreurReglage(null)
    setConfirmationReglage(null)
    try {
      const reglageFait = await reglerPuisRelireLePlan(dossierId, etatDuPlan.comptes)
      if (!reglageFait.regle) {
        // Une réponse perdue n'est pas un refus (relecture adverse du 12/12/2026) : la base a peut-être réglé le plan. Il se relit
        // avant que le verrou se relâche, et la page le reçoit — « Régler le plan » ne reste pas offert sur le plan d'avant. Un
        // refus rendu, lui, n'a rien écrit : rien à relire.
        const coupe = gesteDuCabinetCoupe(reglageFait.refus, 'le plan est peut-être réglé', 'le plan du dossier')
        if (coupe === null) { setErreurReglage(reglageFait.refus); return }
        const relu = await lireLePlanDeLaReprise(dossierId)
        setHorsLus(relu.hors)
        if (relu.lecture.plan !== null) {
          setPlanRelu({ dossierId, lu: { plan: relu.lecture.plan, libelles: relu.lecture.libelles, prefixes: relu.lecture.prefixes } })
          onPlanRelu(dossierId, relu.lecture)
        }
        setErreurReglage(coupe)
        return
      }
      const relue = reglageFait.lecture
      setHorsLus(reglageFait.hors)
      if (relue.plan === null) {
        setErreurReglage(`Le plan a été réglé, mais il n’a pas pu être relu (${relue.motif}) : rechargez la page avant d’ouvrir le dossier.`)
        return
      }
      setPlanRelu({ dossierId, lu: { plan: relue.plan, libelles: relue.libelles, prefixes: relue.prefixes } })
      onPlanRelu(dossierId, relue)
      setConfirmationReglage(`Plan réglé et relu : ${etatDuPlan.changements.length > 1 ? `${etatDuPlan.changements.length} comptes changent` : 'un compte change'}.`)
    } finally {
      reglageEnCours.current = false
      setReglage(false)
    }
  }

  async function enregistrer() {
    if (!preparation || preparation.refus || !empreinte || !nomFichier) return
    if (refusCaisseDeLEnregistrement !== null) return
    if (!planPret) return
    // Seconde ceinture : le bouton n'est pas rendu sur une ouverture figée.
    if (ouvertureFigee) {
      setErreurEnregistrement(OUVERTURE_FIGEE)
      return
    }
    // Une lecture partielle ne commande pas d'écriture : ici l'enregistrement REMPLACE une ouverture
    // qu'on n'a pas pu lire, donc qu'on ne peut pas nommer dans la confirmation.
    if (ouvertureIllisible !== null || !ouvertureChargee) return
    if (enregistrementEnCours.current) return
    if (ouverture.length > 0 && !window.confirm(
      `Remplacer les ${pluriel(ouverture.length, 'à-nouveau', 'x')} du ${formatDate(ouverture[0].date)}, `
      + `repris de ${ouverture[0].source_nom} ? Ils seront effacés, et ceux de ${nomFichier} ouvriront `
      + `l’exercice ${exercice} à leur place.`,
    )) return
    enregistrementEnCours.current = true
    setEnregistrement(true)
    setErreurEnregistrement(null)
    setConfirmation(null)
    try {
      const { error } = await supabase.rpc('enregistrer_a_nouveaux', {
        p_dossier_id: dossierId,
        p_date: dateOuverture(exercice),
        p_source_nom: nomFichier,
        p_source_empreinte: empreinte,
        p_lignes: preparation.lignes.map((l) => ({
          compte: l.compte, compte_origine: l.compteOrigine ?? '', libelle: l.libelle, sens: l.sens, montant: l.montant,
        })),
      })
      if (error) throw error
      setConfirmation(`${pluriel(preparation.lignes.length, 'à-nouveau', 'x')} enregistré${preparation.lignes.length > 1 ? 's' : ''} : `
        + `ils ouvrent l’exercice ${exercice}.`)
      await relireLOuverture()
      // Une balance reprise ouvre son exercice, peut-être le premier du dossier : la page relit ses années (`useRelectureDesAnnees`).
      relireLesAnnees()
    } catch (err) {
      // Une réponse perdue n'est pas un refus (relecture du 12/12/2026) : la base a peut-être écrit. L'ouverture se relit avant que
      // le verrou se relâche, et le geste suivant est un remplacement, confirmé. Un refus rendu n'a rien écrit (une transaction).
      const coupe = gesteDuCabinetCoupe(err, 'les à-nouveaux sont peut-être enregistrés', OUVERTURE_A_RELIRE)
      setErreurEnregistrement(coupe ?? messageErreur(err, 'Les à-nouveaux n’ont pas pu être enregistrés.'))
      if (coupe !== null) {
        await relireLOuverture()
        relireLesAnnees()
      }
    } finally {
      enregistrementEnCours.current = false
      setEnregistrement(false)
    }
  }

  async function retirer() {
    if (ouverture.length === 0) return
    if (refusCaisseDuRetrait !== null) return
    // Une lecture partielle ne commande pas d'écriture : la confirmation nommerait une ouverture qu'on n'a pas pu lire.
    if (ouvertureIllisible !== null || !ouvertureChargee) return
    if (retraitEnCours.current) return
    // Seconde ceinture : le bouton n'est pas rendu sur une ouverture figée.
    if (ouvertureFigee) {
      setErreurEnregistrement(OUVERTURE_FIGEE)
      return
    }
    // La confirmation NOMME ce qu'on perd : « Êtes-vous sûr ? » se ferme d'un clic aussi distrait que
    // le premier.
    if (!window.confirm(
      `Retirer les ${pluriel(ouverture.length, 'à-nouveau', 'x')} du ${formatDate(ouverture[0].date)}, `
      + `repris de ${ouverture[0].source_nom} ? La trésorerie, la balance des comptes, le FEC et la piste `
      + `d’audit repartiront de zéro à la première écriture. La balance reprise n’est pas conservée : il `
      + 'faudra la redéposer pour les recréer.',
    )) return
    retraitEnCours.current = true
    setRetrait(true)
    setErreurEnregistrement(null)
    setConfirmation(null)
    try {
      // Le NOMBRE des lignes retirées, pas les lignes : une ouverture en compte des centaines, et seul « aucune » se lit ici.
      const { count, error } = await supabase.from('a_nouveaux').delete({ count: 'exact' }).eq('dossier_id', dossierId)
      const refus = error ?? ((count ?? 0) === 0 ? AUCUN_A_NOUVEAU_RETIRE : null)
      if (refus) {
        setErreurEnregistrement(gesteDuCabinetCoupe(refus, 'les à-nouveaux sont peut-être retirés', OUVERTURE_A_RELIRE)
          ?? `Les à-nouveaux ne sont pas retirés : ${messageErreur(refus, 'refus de la base.')}`)
      }
      // Relue dans tous les cas, avant que le verrou se relâche : retirée, refusée ou partie sans réponse, la carte montre
      // l'ouverture telle que la base la tient.
      await relireLOuverture()
      relireLesAnnees()
    } finally {
      retraitEnCours.current = false
      setRetrait(false)
    }
  }

  // « Ce fichier n'est pas une balance » et « cette balance est vide » ne se disent pas pareil : un
  // relevé bancaire déposé par erreur rend `colonnes: null`, et l'annoncer comme une balance vide
  // enverrait chercher un défaut dans le fichier plutôt que dans le geste. Distinction portée par le
  // module ; l'écran ne doit pas la reperdre.
  const pasUneBalance = lecture !== null && lecture.colonnes === null && lecture.refus === null
  const totalOuverture = ouverture.filter((a) => a.sens === 'debit').reduce((s, a) => s + a.montant, 0)

  return (
    <div className="card" style={{ maxWidth: 640, marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Balance d’un autre logiciel</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Déposez la balance générale exportée du logiciel précédent (CSV) : elle est d’abord lue et
        contrôlée — les colonnes sont reconnues à leur contenu, la colonne des comptes étant celle qui
        porte des numéros du plan comptable. Équilibrée, ses soldes de bilan peuvent devenir les
        à-nouveaux du dossier, sur votre clic et après vous avoir montré ce qui sera écrit.
      </p>

      <BandeauLecturePartielle
        quoi="Les à-nouveaux du dossier"
        accord="lus"
        motif={ouvertureIllisible}
        consequence={
          'L’enregistrement d’une nouvelle ouverture est suspendu : il remplacerait des à-nouveaux qu’on ' +
          'n’a pas pu lire. Rechargez la page.'
        }
      />
      {ouvertureChargee && ouvertureIllisible === null && (ouverture.length > 0 ? (
        <div style={{ marginBottom: 12 }}>
          <p style={{ margin: '0 0 6px' }}>
            <strong>Ouverture enregistrée</strong>{' : '}
            {`${pluriel(ouverture.length, 'à-nouveau', 'x')} au ${formatDate(ouverture[0].date)}, repris de `
              + `${ouverture[0].source_nom} (${formatMoney(totalOuverture)} au débit comme au crédit).`}
          </p>
          <details>
            <summary>Voir les soldes d’ouverture</summary>
            {/* Les trois tableaux « compte, libellé, débit, crédit » de cette carte se replient en fiches sous 520 pixels
                d'enveloppe (08/10/2026) : sur téléphone, le crédit sortait de la vue. La carte a sa marge : pas de jeu. */}
            <div className="table-scroll tableau-adaptable">
              <table className="table-empilable-etroite table-empilable-sans-jeu">
                <thead><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
                <tbody>
                  {ouverture.map((a) => (
                    <tr key={a.id}>
                      <td data-libelle="Compte">{a.compte}{a.compte_origine && a.compte_origine !== a.compte ? ` (${a.compte_origine})` : ''}</td>
                      <td data-libelle="Libellé">{a.libelle}</td>
                      <td data-libelle="Débit">{a.sens === 'debit' ? formatMoney(a.montant) : ''}</td>
                      <td data-libelle="Crédit">{a.sens === 'credit' ? formatMoney(a.montant) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {ouvertureFigee ? (
            <p className="muted" style={{ margin: '8px 0 0' }}>{OUVERTURE_FIGEE}</p>
          ) : (
            <>
              <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: 8 }} onClick={retirer}
                disabled={retrait || refusCaisseDuRetrait !== null}>
                {retrait ? 'Retrait…' : 'Retirer les à-nouveaux'}
              </button>
              {refusCaisseDuRetrait && <p className="error-text" style={{ margin: '6px 0 0' }}>{refusCaisseDuRetrait}</p>}
            </>
          )}
        </div>
      ) : (
        <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 12px' }}>Aucun à-nouveau enregistré pour ce dossier.</p>
      ))}

      {/* Pas de nouveau fichier sous un geste en vol : il remettrait à zéro la balance dont le geste dit l'issue. */}
      <input type="file" accept=".csv,text/csv" onChange={choisir} disabled={enCours || enregistrement || reglage} />
      {enCours && <p className="muted">Lecture…</p>}
      {erreur && <p className="error-text">{erreur}</p>}

      {pasUneBalance && (
        <p className="error-text nom-fichier" style={{ marginTop: 12 }}>
          {nomFichier} ne ressemble pas à une balance : aucune colonne ne porte de numéro de compte du
          plan comptable. Ce n’est pas une balance vide — c’est probablement un autre document.
        </p>
      )}
      {/* balance-reprise#1 : plusieurs paires de colonnes de montants (report, période, solde) sans la paire du solde
          désignée — rien n'est lu, donc rien ne se prépare ni ne s'enregistre, plutôt qu'une paire devinée par sa place. */}
      {lecture?.refus && (
        <p className="error-text" style={{ marginTop: 12 }}>
          <span className="nom-fichier">{nomFichier}</span>{' : '}{phraseDuRefusDesColonnes(lecture.refus)}
        </p>
      )}

      {lecture && controle && lecture.colonnes && (
        <div style={{ marginTop: 16 }}>
          {/* LE contrôle, en tête : une balance dont le débit ne boucle pas avec le crédit n'est pas
              une balance, c'est un fichier amputé — et c'est ce qu'il faut savoir avant tout le
              reste, pas après avoir parcouru deux cents lignes. */}
          <p style={{ margin: '0 0 8px' }}>
            {controle.equilibree ? (
              <span className="badge badge-ok">équilibrée</span>
            ) : (
              <span className="badge badge-danger">écart de {formatMoney(controle.ecart)}</span>
            )}{' '}
            {`${lecture.lignes.length} compte${lecture.lignes.length > 1 ? 's' : ''} `
              + `lu${lecture.lignes.length > 1 ? 's' : ''} — débit ${formatMoney(controle.totalDebit)}, `
              + `crédit ${formatMoney(controle.totalCredit)}.`}
          </p>
          {!controle.equilibree && (
            <p className="error-text" style={{ marginTop: 0 }}>
              {`Débit et crédit diffèrent de ${formatMoney(controle.ecart)} : une balance ne se reprend qu’à écart nul, au centime. `
                + 'Une balance est équilibrée par construction, toute écriture étant passée en partie double. Un écart, même d’un '
                + 'centime, dit que l’export ne contient pas tout : il faut le reprendre avant d’y adosser une comptabilité.'}
            </p>
          )}

          {/* Ce que l'application a COMPRIS du fichier. Sans ça, une colonne mal reconnue ne se voit
              qu'au total, c'est-à-dire trop tard et sans dire pourquoi. */}
          <p className="muted" style={{ fontSize: '0.8rem' }}>
            Colonnes retenues : compte n°{lecture.colonnes.compte + 1}, libellé n°
            {lecture.colonnes.libelle + 1}, débit n°{lecture.colonnes.debit + 1}, crédit n°
            {lecture.colonnes.credit + 1}.
          </p>

          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
              <tbody>
                {lecture.lignes.map((l) => (
                  <tr key={l.compte}>
                    <td data-libelle="Compte">{l.compte}</td>
                    <td data-libelle="Libellé">{l.libelle}</td>
                    <td data-libelle="Débit">{l.debit ? formatMoney(l.debit) : ''}</td>
                    <td data-libelle="Crédit">{l.credit ? formatMoney(l.credit) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Jamais silencieusement : une ligne écartée sans motif se lit comme une ligne perdue, et
              c'est ce qui permet de diagnostiquer un en-tête pris pour un compte — ou l'inverse. */}
          {lecture.ignorees.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary>
                {`${lecture.ignorees.length} ligne${lecture.ignorees.length > 1 ? 's' : ''} `
                  + `écartée${lecture.ignorees.length > 1 ? 's' : ''}`}
              </summary>
              <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                {lecture.ignorees.map((i, n) => (
                  <li key={n} className="muted" style={{ fontSize: '0.85rem' }}>
                    {i.motif} — {i.ligne.filter((c) => c.trim()).join(' | ') || '(ligne vide)'}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {PLAN_DEPUIS_LA_BALANCE_PREVU && balanceEquilibree && (
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--color-border)' }}>
              <h4 style={{ margin: '0 0 6px' }}>1. Le plan que la balance propose</h4>
              <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                Pour chaque rôle que l’application écrit, les comptes de la balance sous sa racine : un seul est proposé
                avec son libellé, plusieurs se choisissent, aucun laisse le plan du dossier. Les à-nouveaux se rangent
                ensuite sur ce plan.
              </p>
              {categories === null && <p className="muted">Lecture des catégories du dossier…</p>}
              {categories?.etat === 'incomplets' && (
                <BandeauLecturePartielle
                  quoi="Les catégories du dossier"
                  accord="lues"
                  motif={categories.motif}
                  consequence={
                    'Le plan ne se propose pas, et les à-nouveaux ne s’enregistrent pas : un compte de la balance pourrait '
                    + 'être celui d’une catégorie, que le plan ne prend pas. Rechargez la page.'
                  }
                />
              )}
              {categories?.etat === 'lus' && hors === null && <p className="muted">Lecture du plan du dossier…</p>}
              {hors?.etat === 'incomplets' && (
                <BandeauLecturePartielle
                  quoi="Le plan du dossier"
                  accord="lu"
                  motif={hors.motif}
                  consequence={
                    'Le plan ne se propose pas, et les à-nouveaux ne s’enregistrent pas : un compte de la balance pourrait '
                    + 'être celui d’un rôle que la base tient hors de cette lecture (le personnel des notes de frais), '
                    + 'qu’elle refuserait. Rechargez la page.'
                  }
                />
              )}
              {propositions && etatDuPlan && (
                <>
                  <div className="table-scroll tableau-adaptable">
                    <table className="table-empilable-etroite table-empilable-sans-jeu">
                      <thead><tr><th>Rôle</th><th>Plan du dossier</th><th>Ce que la balance propose</th></tr></thead>
                      <tbody>
                        {propositions.filter((p) => p.etat !== 'reste' || p.ecartes.length > 0).map((p) => (
                          <tr key={p.role}>
                            <td data-libelle="Rôle">{nomDuRole(p.role)}</td>
                            <td data-libelle="Plan du dossier">{lu.plan[p.role]}{lu.libelles[p.role] ? ` « ${lu.libelles[p.role]} »` : ''}</td>
                            <td data-libelle="Ce que la balance propose">
                              {p.etat === 'propose' && (p.change ? (
                                <label style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                                  <input
                                    type="checkbox"
                                    checked={choix[p.role] !== null}
                                    disabled={reglage}
                                    onChange={(e) => {
                                      const retenir = e.target.checked
                                      setChoix((c) => {
                                        const suite = { ...c }
                                        if (retenir) delete suite[p.role]
                                        else suite[p.role] = null
                                        return suite
                                      })
                                    }}
                                  />
                                  {`Retenir ${p.candidat.compte}${p.candidat.libelle ? ` « ${p.candidat.libelle} »` : ''}`
                                    + origineDuCandidat(p.candidat)}
                                </label>
                              ) : `${p.candidat.compte} : déjà au plan`)}
                              {p.etat === 'au_choix' && (
                                <select
                                  aria-label={`Compte du rôle « ${nomDuRole(p.role)} »`}
                                  value={p.role in choix ? choix[p.role] ?? '' : '…'}
                                  disabled={reglage}
                                  onChange={(e) => {
                                    const valeur = e.target.value
                                    setChoix((c) => ({ ...c, [p.role]: valeur === '' ? null : valeur }))
                                  }}
                                >
                                  <option value="…" disabled>— choisir —</option>
                                  {p.candidats.map((c) => (
                                    <option key={c.compte} value={c.compte}>
                                      {`${c.compte}${c.libelle ? ` « ${c.libelle} »` : ''}${origineDuCandidat(c)}`}
                                    </option>
                                  ))}
                                  <option value="">{`Garder ${lu.plan[p.role]}, le compte du plan`}</option>
                                </select>
                              )}
                              {p.etat === 'reste' && 'Aucun compte à proposer.'}
                              {p.ecartes.length > 0 && (
                                <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: '0.8rem' }} className="muted">
                                  {p.ecartes.map((e) => <li key={e.compteOrigine}>{`Écarté : ${texteDUnEcarte(e)}`}</li>)}
                                </ul>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const restent = propositions.filter((p) => p.etat === 'reste' && p.ecartes.length === 0).length
                    return restent > 0 && (
                      <p className="muted" style={{ fontSize: '0.85rem' }}>
                        {`${pluriel(restent, 'rôle')} sans compte dans la balance : le plan du dossier les garde.`}
                      </p>
                    )
                  })()}
                  {etatDuPlan.etat === 'a_choisir' && (
                    <p className="muted" style={{ margin: '0 0 8px' }}>
                      {`La balance porte plusieurs comptes pour ${etatDuPlan.roles.length > 1 ? 'ces rôles' : 'ce rôle'} : `
                        + `${etatDuPlan.roles.map(nomDuRole).join(', ')}. Choisissez-en un, ou gardez le compte du plan.`}
                    </p>
                  )}
                  {etatDuPlan.etat === 'refus' && <p className="error-text" style={{ margin: '0 0 8px' }}>{etatDuPlan.refus}</p>}
                  {etatDuPlan.etat === 'lecture' && <p className="muted" style={{ margin: '0 0 8px' }}>{etatDuPlan.phrase}</p>}
                  {etatDuPlan.etat === 'a_regler' && (
                    <>
                      <p style={{ margin: '0 0 4px' }}>Ce que le réglage change au plan du dossier :</p>
                      <ul style={{ margin: '0 0 8px', paddingLeft: 20, fontSize: '0.85rem' }}>
                        {etatDuPlan.changements.map((c) => <li key={c.role}>{texteDUnChangement(c)}</li>)}
                      </ul>
                      <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                        Pour garder un compte du plan, décochez sa proposition. Les à-nouveaux se préparent une fois le
                        plan réglé et relu.
                      </p>
                      <button type="button" className="btn btn-primary btn-sm" onClick={reglerLePlan} disabled={reglage}>
                        {reglage ? 'Réglage…' : 'Régler le plan'}
                      </button>
                    </>
                  )}
                  {etatDuPlan.etat === 'a_jour' && (
                    <p style={{ margin: '0 0 8px' }}>
                      Le plan du dossier tient ce que vous retenez de la balance : les à-nouveaux se rangent sur lui.
                    </p>
                  )}
                </>
              )}
              {erreurReglage && <p className="error-text">{erreurReglage}</p>}
              {confirmationReglage && <p className="muted">{confirmationReglage}</p>}
            </div>
          )}

          {preparation && (
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--color-border)' }}>
              <h4 style={{ margin: '0 0 6px' }}>
                {PLAN_DEPUIS_LA_BALANCE_PREVU ? '2. Ouvrir le dossier avec ces soldes, sur ce plan' : 'Ouvrir le dossier avec ces soldes'}
              </h4>
              <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                Seuls les comptes de bilan s’ouvrent. Le résultat de l’exercice précédent est repris en
                120 ou 129, en attente d’affectation : l’application ne décide pas de son affectation.
                Un compte de banque est repris sur le compte banque de l’application ({plan.banque}).
              </p>
              <div className="field" style={{ maxWidth: 220 }}>
                <label htmlFor="an-exercice">Exercice ouvert</label>
                <select id="an-exercice" value={exercice} onChange={(e) => setExercice(Number(e.target.value))}>
                  {exercicesProposes.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>

              {preparation.refus ? (
                <p className="error-text">{preparation.refus}</p>
              ) : (
                <>
                  <p style={{ margin: '0 0 6px' }}>
                    {`${pluriel(preparation.lignes.length, 'à-nouveau', 'x')} au ${formatDate(dateOuverture(exercice))} `
                      + `— ${formatMoney(preparation.totalDebit)} au débit comme au crédit.`}
                  </p>
                  <ul style={{ margin: '0 0 8px', paddingLeft: 20, fontSize: '0.85rem' }}>
                    {preparation.resultat && (
                      <li>
                        {`${preparation.resultat.libelle} : ${formatMoney(preparation.resultat.montant)} `
                          + `au ${preparation.resultat.sens === 'credit' ? 'crédit' : 'débit'} du ${preparation.resultat.compte}.`}
                      </li>
                    )}
                    {preparation.rapproches.length > 0 && (
                      <li>
                        {'Repris sous un compte de l’application : '
                          + preparation.rapproches.map((r) => `${r.compteOrigine}${r.libelle ? ` ${r.libelle}` : ''} → ${r.compte}`).join(', ')
                          + '.'}
                      </li>
                    )}
                    {/* La reprise ne range que la banque, la caisse et deux comptes de TVA (lib/aNouveaux.ts ; PC6, derrière son drapeau : tout compte de rôle à des zéros près) : les autres comptes que
                        l'application écrit elle-même s'ouvrent sous le numéro de la balance, et ses écritures vont ailleurs.
                        Dit avant le clic, sans rien changer à ce qui s'écrit. */}
                    {preparation.nonRanges.length > 0 && (
                      <li>
                        {'Repris sous leur numéro, alors que l’application écrit sous un autre ce qu’ils portent : '
                          + preparation.nonRanges.map((r) => `${r.compteOrigine}${r.libelle ? ` ${r.libelle}` : ''} (l’application : ${r.compte})`).join(', ')
                          + '. Ses écritures — TVA, tiers, emprunt, dotations, report du résultat — n’iront pas sur ces comptes, '
                          + 'dont le solde ne s’y soldera donc pas : quand elle écrit le même rôle, la balance et le FEC en portent '
                          + 'deux comptes.'}
                      </li>
                    )}
                    {PLAN_DEPUIS_LA_BALANCE_PREVU && phraseDesBanquesReunies(preparation.lignes, plan.banque) && (
                      <li>{phraseDesBanquesReunies(preparation.lignes, plan.banque)}</li>
                    )}
                    {preparation.soldes > 0 && (
                      <li>{`${pluriel(preparation.soldes, 'compte')} de bilan soldé${preparation.soldes > 1 ? 's' : ''}, sans à-nouveau.`}</li>
                    )}
                    {preparation.classe8 > 0 && (
                      <li>{`${pluriel(preparation.classe8, 'compte')} de classe 8 écarté${preparation.classe8 > 1 ? 's' : ''} : hors bilan.`}</li>
                    )}
                  </ul>
                  <details style={{ marginBottom: 10 }}>
                    <summary>Voir ce qui sera écrit</summary>
                    <div className="table-scroll tableau-adaptable">
                      <table className="table-empilable-etroite table-empilable-sans-jeu">
                        <thead><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
                        <tbody>
                          {preparation.lignes.map((l, n) => (
                            <tr key={n}>
                              <td data-libelle="Compte">{l.compte}{l.compteOrigine && l.compteOrigine !== l.compte ? ` (${l.compteOrigine})` : ''}</td>
                              <td data-libelle="Libellé">{l.libelle}</td>
                              <td data-libelle="Débit">{l.sens === 'debit' ? formatMoney(l.montant) : ''}</td>
                              <td data-libelle="Crédit">{l.sens === 'credit' ? formatMoney(l.montant) : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                  {/* Une ouverture figée par un exercice validé ne se remplace plus : la carte le dit à la place du bouton. La
                      préparation reste lisible — ce qui aurait été écrit, et que la base refuserait. */}
                  {ouvertureFigee ? (
                    <p className="error-text" style={{ margin: 0 }}>{OUVERTURE_FIGEE}</p>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={enregistrer}
                      disabled={enregistrement || !empreinte || !ouvertureChargee || ouvertureIllisible !== null
                        || refusCaisseDeLEnregistrement !== null}
                    >
                      {enregistrement
                        ? 'Enregistrement…'
                        : ouverture.length > 0 ? 'Remplacer les à-nouveaux' : 'Enregistrer les à-nouveaux'}
                    </button>
                  )}
                  {!ouvertureFigee && refusCaisseDeLEnregistrement && (
                    <p className="error-text" style={{ margin: '6px 0 0' }}>{refusCaisseDeLEnregistrement}</p>
                  )}
                </>
              )}
            </div>
          )}

          {/* PC7 : les catégories que la balance propose, sur le plan prêt (troisième temps), APRÈS le deuxième : posées avant lui,
              « 3. » se lisait au-dessus de « 2. » (relecture du dossier neuf, 18/12/2026). */}
          {CATEGORIES_DU_DOSSIER_PREVUES && PLAN_DEPUIS_LA_BALANCE_PREVU && balanceEquilibree && planPret && (
            <CategoriesDeLaBalance dossierId={dossierId} lignes={balanceEquilibree} plan={lu.plan} apresCreation={relireLesComptesDesCategories} />
          )}
        </div>
      )}

      {erreurEnregistrement &&<p className="error-text">{erreurEnregistrement}</p>}
      {confirmation && <p className="muted">{confirmation}</p>}
    </div>
  )
}
