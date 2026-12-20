import { useEffect, useRef, useState } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { ENTIER_POSITIF, lireLaSaisie, MONTANT_POSITIF, nombreEnSaisie } from '../../lib/saisieDecimale'
import { supabase } from '../../lib/supabase'
import { lireTout } from '../../lib/lectureComplete'
import { anneeDe, aujourdHuiAParis, formatMoney } from '../../lib/format'
import {
  amortissementsSaisis, avisDuBaremeAConfirmer, carburantApplicable, completerModificationVehicule, exercicesProposables,
  totalIndemnitesKilometriques, vehiculeDuDossier,
} from '../../lib/baremeKilometrique'
import { avisAuDelaDesLignes } from '../../lib/cadre7'
import type { TypeVehicule } from '../../lib/baremeKilometrique'
import type { ModeleComptable } from '../../lib/engagement'
import {
  dateDuForfait, forfaitsDuCadre7, forfaitsEnDefaut, nomDuVehicule, type EtatForfait, type ForfaitDuVehicule,
} from '../../lib/forfaitKilometrique'
import { compteDuDirigeant } from '../../lib/virementPersonnel'
import { echecDuGeste, messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { accorderLeGroupe } from '../../lib/pluriel'
import type { ANouveau, EcritureBrouillon, VehiculeDossier } from '../../lib/types'
import { useAnnee } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { exerciceQuiFige } from '../../lib/validationExercice'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { colonnesDe, retenirLaVersionLue } from '../../lib/versionLue'
import { LIGNE_ECRITE_ET_SA_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import { VEHICULES_AU_REEL_PREVUS } from '../../lib/vehiculesAuReelEnBase'
import VehiculesAuReel from './VehiculesAuReel'
import { phraseDuTrajetDuDomicile } from '../../lib/trajetDuDomicile'
import { phraseDuCovoiturage } from '../../lib/covoiturageProfessionnel'
import { phraseDuVehiculeElectrique } from '../../lib/vehiculeElectriqueSousLeBareme'

// Cadre 7 du 2035-B, « Barèmes kilométriques ». Sans ces lignes, la case BJ du 2035-A (ligne 23,
// frais de véhicules) reste vide alors que le bas du 2035-B dit « Total A à reporter ligne 23 de
// l'annexe 2035 A ».
//
// Le kilométrage est par EXERCICE, pas par véhicule : l'option pour le forfait se prend au 1er
// janvier et vaut pour l'année entière (notice 2035-NOT-SD, renvoi 12). Un même véhicule a donc une
// ligne par année, et l'écran suit l'exercice choisi en en-tête du dossier.
//
// Quand l'en-tête est sur « toutes années », l'écran ne saisit RIEN et propose de choisir. Il
// retombait auparavant sur l'année civile en cours : des kilomètres partaient alors sur un exercice
// que personne n'avait demandé, et l'indemnité revenait en « barème non renseigné » sans que le lien
// avec l'année soit visible. C'est le cas qui a fait perdre du temps en production.
//
// LE FORFAIT S'ÉCRIT DEPUIS CETTE CARTE (ligne 26.6, étape b — lib/forfaitKilometrique.ts) : chaque ligne du
// cadre 7 est comparée au brouillon, et « Écrire les N » écrit son forfait par la fonction de la base, qui
// refait le calcul du barème et refuse une écriture qui ne vaut pas son indemnité au centime. Le retrait d'un
// véhicule passe par la base aussi, qui emporte son forfait.
//
// UN EXERCICE VALIDÉ FIGE SON CADRE 7 (ligne 26.6, étape d) : ses lignes ne changent plus, ne se retirent plus et ne
// s'ajoutent plus, et son forfait ne s'écrit plus — les refus de la base (`garder_vehicule_valide`, et aucune écriture
// au plus tard à la frontière). La carte le montre en lecture seule et le dit, au lieu de champs que la base refuserait.

const TYPES: { valeur: TypeVehicule; libelle: string }[] = [
  { valeur: 'voiture', libelle: 'Voiture (tourisme)' },
  { valeur: 'moto', libelle: 'Moto (> 50 cm³)' },
  { valeur: 'cyclomoteur', libelle: 'Cyclomoteur (< 50 cm³)' },
]

const MOTORISATIONS = ['thermique', 'hydrogene', 'hybride', 'electrique'] as const
const CARBURANTS = ['diesel', 'super_sans_plomb', 'gpl'] as const

const LIBELLE_MOTORISATION: Record<(typeof MOTORISATIONS)[number], string> = {
  thermique: 'Thermique', hydrogene: 'À hydrogène', hybride: 'Hybride', electrique: 'Électrique',
}
const LIBELLE_CARBURANT: Record<(typeof CARBURANTS)[number], string> = {
  diesel: 'Diesel', super_sans_plomb: 'Super sans plomb', gpl: 'GPL',
}

const LIBELLE_ETAT: Record<EtatForfait, string> = {
  a_ecrire: 'À écrire',
  a_reecrire: 'À réécrire',
  a_retirer: 'À retirer',
  ecrit: 'Écrit',
  valide: 'Validé, ne suit plus le cadre 7',
  rien: 'Rien à écrire',
}

// Ce que la Checklist réclame, dit dans la carte — accordé, la phrase se lisant d'un coup d'œil.
function phraseEnDefaut(n: number): string {
  return n === 1
    ? '1 forfait manque à un exercice fini ou ne suit plus le cadre 7 : la Checklist le réclame.'
    : `${n} forfaits manquent à un exercice fini ou ne suivent plus le cadre 7 : la Checklist les réclame.`
}

// Le kilométrage ou la puissance fiscale tels que le champ les donne : un nombre ENTIER, la colonne l'étant en base, lu par la
// règle de tout champ de nombre (lib/saisieDecimale.ts : « 12 500 » se lit). Un champ vidé vaut zéro ; « 12,5 » se refuse —
// jusqu'au 18/12/2026, la partie entière en était gardée sans le dire, et un « 1.234 » tapé pour 1 234 km en devenait 1.
function entierSaisi(texte: string): { valeur: number } | { refus: string } {
  const lu = lireLaSaisie(texte, ENTIER_POSITIF)
  return lu.etat === 'refusee' ? { refus: lu.raison } : { valeur: lu.etat === 'lu' ? lu.valeur : 0 }
}

export default function VehiculesCard({ dossierId, modele }: { dossierId: string; modele: ModeleComptable }) {
  const { annee, setAnnee } = useAnnee()
  const [vehicules, setVehicules] = useState<VehiculeDossier[]>([])
  const [ecrituresForfaits, setEcrituresForfaits] = useState<EcritureBrouillon[]>([])
  const [ouverture, setOuverture] = useState<string | null>(null)
  // Deux drapeaux, deux conséquences : une liste de véhicules lue en partie fausse le TOTAL de la ligne 23 ;
  // une lecture partielle des véhicules, de leurs forfaits écrits ou de l'ouverture fausse l'ÉTAT des forfaits,
  // et un bouton à côté écrit — leur écriture se suspend (CLAUDE.md, « une lecture partielle ne commande pas
  // d'écriture »).
  const [vehiculesIncomplets, setVehiculesIncomplets] = useState<string | null>(null)
  const [forfaitsIncomplets, setForfaitsIncomplets] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [chargement, setChargement] = useState(true)
  // UN verrou pour les gestes qui écrivent un forfait ou ce dont il dépend : « Écrire les N », « Retirer » et
  // la modification d'une ligne. Modifié ou retiré pendant le lot, un véhicule verrait son forfait écrit
  // d'après ce que le lot a lu avant. Un `useRef`, posé avant le premier `await` et relâché dans un `finally`,
  // APRÈS la relecture (voir CLAUDE.md, « un verrou d'exécution »).
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  const { frontiere, anneesValidees } = useExercicesValides()
  // VERS-Q2 (30/11/2026) : chaque modification retient aussi la version du véhicule (`updated_at`, tenue par la base, VERS-Q1).
  // La version de chaque ligne, telle que la base l'a rendue en dernier — à la lecture, puis à chaque écriture : dans un `useRef`
  // et non dans l'état, parce que la modification suivante de la file part dès que la précédente revient, avant le rendu qui
  // poserait l'état. La réponse de l'écriture la porte : aucune relecture de plus.
  const versionsLues = useRef(new Map<string, string>())
  // La file des modifications : une seule en vol, chacune partant de la version que la précédente a rendue. Deux champs quittés
  // coup sur coup partaient ensemble de la même version, et la base aurait refusé le second comme « changé depuis ».
  const fileDesModifications = useRef<Promise<void>>(Promise.resolve())

  // Null quand l'en-tête est sur « toutes années » : un kilométrage se rattache forcément à un
  // exercice précis, et la carte n'en choisit PAS un à la place de l'utilisateur. Elle retombait
  // auparavant sur l'année civile en cours — elle enregistrait alors des kilomètres sur un exercice
  // que personne n'avait demandé, et l'indemnité repartait en « barème non renseigné » sans que le
  // lien avec l'année saute aux yeux.
  const exercice = typeof annee === 'number' ? annee : null

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // Tous les exercices du dossier en une requête, filtrés ensuite en mémoire : quelques véhicules par
  // dossier, et cela donne gratuitement la liste des exercices déjà pourvus, qu'il faut de toute
  // façon proposer — et les forfaits de TOUS les exercices, que la carte écrit d'un coup.
  //
  // `chargement` ne repasse pas à vrai au rechargement : après une écriture, la carte garde ce qu'elle montrait
  // — boutons grisés sous le verrou — jusqu'à ce que la relecture revienne, au lieu de se vider.
  async function charger() {
    const courante = commencerLecture()
    const [lectureVehicules, lectureEcritures, lectureOuverture] = await Promise.all([
      // Tri TOTAL : ni `annee` ni `created_at` ne sont uniques, donc `id` départage.
      lireTout<VehiculeDossier>((debut, fin) =>
        supabase.from('vehicules').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee', { ascending: false }).order('created_at').order('id').range(debut, fin),
      ),
      // Les forfaits ÉCRITS au brouillon : ceux qu'on compare au cadre 7.
      lireTout<EcritureBrouillon>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).not('vehicule_id', 'is', null).order('date').order('id').range(debut, fin),
      ),
      // L'ouverture du dossier : avant elle, l'exercice est dans les comptes repris, et son forfait avec lui.
      lireTout<Pick<ANouveau, 'id' | 'date'>>((debut, fin) =>
        supabase.from('a_nouveaux').select('id, date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
      ),
    ])
    if (!courante()) return
    versionsLues.current = new Map(lectureVehicules.lignes.map((v) => [v.id, v.updated_at]))
    setVehicules(lectureVehicules.lignes)
    setEcrituresForfaits(lectureEcritures.lignes)
    setOuverture(lectureOuverture.lignes[0]?.date ?? null)
    setVehiculesIncomplets(lectureVehicules.complete ? null : lectureVehicules.motif)
    setForfaitsIncomplets([lectureVehicules, lectureEcritures, lectureOuverture].find((l) => !l.complete)?.motif ?? null)
    setChargement(false)
  }

  useEffect(() => { charger() }, [dossierId])

  // L'exercice en cours, lu à chaque rendu : une carte laissée ouverte au passage d'une année doit passer à la
  // nouvelle (voir CLAUDE.md, « maintenant lu au chargement d'un module est figé »).
  const anneeCourante = anneeDe(aujourdHuiAParis())
  const vehiculesDeLExercice = vehicules.filter((v) => v.annee === exercice)
  const anneesAvecVehicules = [...new Set(vehicules.map((v) => v.annee))]
  const exercicesAuChoix = exercicesProposables(anneesAvecVehicules)
  const nbVehiculesDe = (a: number) => vehicules.filter((v) => v.annee === a).length

  // LES FORFAITS DU CADRE 7, sur TOUS les exercices — jamais sur celui que l'en-tête laisse voir : un forfait à
  // écrire ne disparaît pas parce qu'on regarde une autre année.
  //
  // Ceux d'un exercice figé par la validation ne sont ni à écrire ni à réclamer : la base n'y écrit plus. La colonne
  // « Forfait » de leur ligne dit ce qu'il en est (`etatDuForfait`).
  const forfaits = forfaitsDuCadre7(vehicules, ecrituresForfaits, modele, ouverture, anneeCourante, frontiere)
  const forfaitDe = (id: string) => forfaits.find((f) => f.vehicule.id === id)
  const aTraiter = forfaits.filter((f) => !f.fige && f.etat !== 'ecrit' && f.etat !== 'rien')
  const aEcrire = aTraiter.filter((f) => f.etat !== 'valide' && !f.refus)
  const enDefaut = forfaitsEnDefaut(forfaits, anneeCourante)
  const ecritureSuspendue = forfaitsIncomplets !== null

  // L'exercice choisi, s'il est figé par la validation : la phrase de la base (`exercice_fige`), sinon rien.
  const exerciceFige = exercice === null ? null : exerciceQuiFige(exercice, anneesValidees)
  const phraseFige = (annee: number) => `${exerciceQuiFige(annee, anneesValidees)} : son cadre 7 ne change plus.`

  // Verrou posé avant tout `await` : un double clic créerait deux véhicules vides.
  const ajoutEnCours = useRef(false)
  // UN VÉHICULE AUX FRAIS RÉELS DANS L'EXERCICE (relecture adverse du 12/12/2026), appris de la section qui les lit : il exclut le
  // barème pour tous les véhicules de l'année, et la base refuse tout kilomètre au cadre 7 (`garder_bareme_hors_des_vehicules_au_reel`).
  // Le champ s'offrait, et le refus ne venait qu'à la sortie du champ. Nul (lecture en cours ou ratée), la base juge seule.
  const [anneeAuReel, setAnneeAuReel] = useState<boolean | null>(null)

  async function ajouter() {
    if (exercice === null || ajoutEnCours.current) return
    // Seconde ceinture : le bouton d'un exercice figé n'est pas rendu.
    if (exerciceFige) { setErreur(phraseFige(exercice)); return }
    ajoutEnCours.current = true
    try {
      const { error } = await supabase.from('vehicules').insert({ dossier_id: dossierId, annee: exercice })
      if (error) {
        // Parti sans réponse (relecture adverse de la Clôture, 12/12/2026), le véhicule a pu être ajouté : la carte se relit sous le
        // verrou, sinon un second clic en ajouterait un autre.
        const coupe = gesteDuCabinetCoupe(error, 'le véhicule est peut-être ajouté')
        setErreur(coupe ?? messageErreur(error, 'Le véhicule n’a pas pu être ajouté.'))
        if (coupe) await charger()
        return
      }
      setErreur(null)
      await charger()
    } finally {
      ajoutEnCours.current = false
    }
  }

  // Écriture immédiate sur changement de champ : une modale de plus pour six champs ferait perdre
  // plus de temps qu'elle n'en fait gagner. L'échec est dit, jamais avalé. Une modification n'écrit que la
  // ligne : son forfait, s'il est écrit, paraît alors « à réécrire », et c'est « Écrire les N » qui le remplace.
  function modifier(id: string, demande: Partial<VehiculeDossier>): Promise<void> {
    if (ecritureEnCours.current) return fileDesModifications.current
    // Seconde ceinture : les champs d'un exercice figé sont grisés.
    const ligne = vehicules.find((x) => x.id === id)
    if (ligne && exerciceQuiFige(ligne.annee, anneesValidees)) { setErreur(phraseFige(ligne.annee)); return fileDesModifications.current }
    // Passe systématiquement par la règle de cohérence : un champ devenu sans objet est remis à zéro
    // dans la MÊME écriture (voir completerModificationVehicule). Le faire ici plutôt qu'au cas par cas
    // dans chaque `onChange` garantit qu'aucun champ ajouté plus tard n'y échappera par oubli.
    const champs = completerModificationVehicule(demande)
    if (!ligne) return fileDesModifications.current
    // Les valeurs LUES des colonnes écrites, prises avant l'affichage optimiste : celles que la base doit encore porter.
    const valeurs: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(ligne))
    const lues = Object.fromEntries(colonnesDe(champs).map((c) => [c, valeurs[c]]))
    // Un geste neuf efface le refus d'avant ; jamais le succès d'une écriture de la file, qui tairait le refus d'une autre.
    setErreur(null)
    setVehicules((v) => v.map((x) => (x.id === id ? { ...x, ...champs } : x)))
    const suite = fileDesModifications.current.then(() => ecrireLaModification(id, champs, lues))
    fileDesModifications.current = suite
    return suite
  }

  // La ligne rendue se lit (audit du 28/11/2026) : une mise à jour que la base n'applique pas ne lève rien, et le champ
  // gardait sa valeur saisie. VERS-Q2 (A), 29/11/2026 : un champ de saisie n'écrit plus à chaque frappe mais à sa sortie
  // (une écriture par champ quitté, une seule en vol : la file), et la valeur LUE de chaque colonne écrite est retenue, avec la
  // version du véhicule (30/11/2026) : une autre session qui l'a changé entre-temps fait refuser l'écriture, qui se dit et relit
  // la liste, au lieu de l'écraser. Elle ne rejette jamais : la file continue après un échec.
  // La relecture d'après un échec, AU BOUT de la file (relecture adverse du 30/11/2026) : partie aussitôt, elle revenait avant
  // les écritures encore en attente, et la carte montrait la valeur d'avant d'une saisie pourtant écrite ensuite — et la version
  // relue, plus ancienne que celle que cette écriture rendait, pouvait la remplacer. Elle ne rejette jamais : la file continue.
  function relireApresLaFile() {
    fileDesModifications.current = fileDesModifications.current.then(() => charger()).catch(() => undefined)
  }

  async function ecrireLaModification(id: string, champs: Partial<VehiculeDossier>, lues: Record<string, unknown>) {
    try {
      const { data: modifie, error } = await retenirLaVersionLue(
        supabase.from('vehicules').update(champs).eq('id', id),
        { ...lues, updated_at: versionsLues.current.get(id) ?? null }, colonnesRetenues('vehicules', colonnesDe(champs)),
      ).select(LIGNE_ECRITE_ET_SA_VERSION).maybeSingle()
      if (error) { setErreur(messageErreur(error, 'Le véhicule n’a pas pu être modifié.')); relireApresLaFile(); return }
      if (!modifie) {
        setErreur('Le véhicule n’a pas été modifié : il a changé depuis sa lecture, la base ne l’a pas laissé écrire, ou il a été retiré. La liste est relue.')
        relireApresLaFile()
        return
      }
      const version = versionRendue(modifie)
      // Écrit, mais sans sa version rendue : la liste se relit, plutôt que de garder une version que la base a remplacée.
      if (version === null) { relireApresLaFile(); return }
      versionsLues.current.set(id, version)
      setVehicules((v) => v.map((x) => (x.id === id ? { ...x, updated_at: version } : x)))
    } catch (err) {
      setErreur(messageErreur(err, 'Le véhicule n’a pas pu être modifié.'))
      relireApresLaFile()
    }
  }

  // PAR LA BASE, PLUS PAR UNE SUPPRESSION DIRECTE : la clé d'un forfait vers son véhicule est sans action, et
  // `retirer_vehicule` retire la ligne ET son forfait écrit en une transaction — elle refuse si le forfait est
  // validé.
  async function retirer(v: VehiculeDossier) {
    if (ecritureEnCours.current) return
    // Seconde ceinture : le bouton d'un exercice figé n'est pas rendu.
    if (exerciceQuiFige(v.annee, anneesValidees)) { setErreur(phraseFige(v.annee)); return }
    const sonForfait = ecrituresForfaits.filter((e) => e.vehicule_id === v.id)
    if (sonForfait.some((e) => e.statut !== 'proposee')) {
      setErreur('Le forfait de ce véhicule est validé : il ne se retire plus.')
      return
    }
    // Le bouton « Retirer » vit dans la MÊME ligne que le champ des kilomètres qu'on vient
    // d'éditer : un clic distrait effaçait le véhicule, sa puissance fiscale et son kilométrage,
    // tous saisis à la main, et rien ne le demandait. Ces kilomètres décident de la case BJ de la
    // 2035 — la déduction disparaît alors sans que personne ne la cherche.
    // Le message NOMME ce qui part, comme partout ailleurs dans ce projet : « Êtes-vous sûr ? » ne
    // dit pas ce qu'on perd, et se ferme en un clic aussi distrait que le premier.
    // Le modèle est facultatif : sans lui, on nomme le véhicule par ce que le barème en sait.
    const montantEcrit = sonForfait.filter((e) => e.sens === 'debit').reduce((s, e) => s + e.montant, 0)
    // Sur une lecture partielle des forfaits, on ne sait pas s'il en est un : on le dit plutôt que de se taire.
    const forfaitQuiPart = forfaitsIncomplets
      ? ' Son forfait écrit au brouillon, s’il en est un, part avec lui — la liste des forfaits n’a pas pu être lue en entier.'
      : sonForfait.length > 0
        ? ` Son forfait écrit au brouillon (${formatMoney(montantEcrit)}) part avec lui.`
        : ''
    if (!window.confirm(
      `Retirer « ${nomDuVehicule(v)} » de l'exercice ${v.annee} ? Ses ${v.km_professionnel} km professionnels `
      + 'seront perdus, et l\'indemnité kilométrique de cet exercice recalculée sans lui.' + forfaitQuiPart,
    )) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      // Les modifications déjà parties s'achèvent d'abord : le retrait ne croise pas l'écriture d'un champ de la ligne.
      await fileDesModifications.current
      const { error } = await supabase.rpc('retirer_vehicule', { p_vehicule_id: v.id })
      setErreur(error ? echecDuGeste(`Le véhicule n’a pas pu être retiré`, error, 'raison inconnue') : null)
      await charger()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Chaque forfait par la fonction de la base, un à un : elle refait le calcul du barème, vérifie l'écriture et
  // remplace celle qui ne correspond plus — un forfait à retirer part avec une écriture vide. Un refus
  // n'interrompt pas le lot, et se dit ; une coupure de la connexion l'arrête, et se dit. Le verrou se relâche APRÈS la relecture : relâché avant, la carte
  // montrerait encore « Écrire les N » sur des forfaits déjà écrits, le temps qu'elle revienne.
  async function ecrireLesForfaits() {
    if (ecritureEnCours.current || ecritureSuspendue || aEcrire.length === 0) return
    ecritureEnCours.current = true
    setEnCours(true)
    try {
      // Les modifications déjà parties s'achèvent d'abord : un forfait ne s'écrit pas pendant que sa ligne change.
      await fileDesModifications.current
      const echecs: string[] = []
      let ecrits = 0
      let coupure: string | null = null
      for (const f of aEcrire) {
        const { error } = await supabase.rpc('ecrire_forfait_kilometrique', {
          p_vehicule_id: f.vehicule.id,
          p_ecritures: f.attendues ?? [],
        })
        // UNE COUPURE N'EST PAS UN REFUS, ET LE LOT S'ARRÊTE LÀ (relectures adverses des 12 et 13/12/2026, la règle des virements) : la
        // base a pu écrire sans que la réponse revienne, et les suivants partiraient dans le même vide.
        coupure = error ? gesteDuCabinetCoupe(error, aEcrire.length === 1
          ? 'l’écriture du forfait est peut-être faite'
          : 'l’écriture du forfait en cours est peut-être faite, les suivants n’ont pas été envoyés', 'la carte') : null
        if (coupure !== null) break
        if (error) echecs.push(`${nomDuVehicule(f.vehicule)} (${f.vehicule.annee}) : ${messageErreur(error, 'raison inconnue')}`)
        else ecrits += 1
      }
      setErreur(coupure !== null
        ? `Forfaits écrits : ${ecrits} sur ${aEcrire.length} avant la coupure. ${coupure}`
          + (echecs.length > 0 ? ` Avant elle, ${accorderLeGroupe(echecs.length, 'refus')} : ${echecs.join(' ; ')}` : '')
        : echecs.length > 0
          ? `Forfaits écrits : ${ecrits} sur ${aEcrire.length}. Refusé${echecs.length > 1 ? 's' : ''} par la base : ${echecs.join(' ; ')}`
          : null)
      await charger()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Ce que dit la colonne « Forfait » d'une ligne : l'état de son écriture, ou pourquoi il n'y en a pas. Un exercice figé
  // par la validation dit ce qui y est — son forfait validé, ou son absence —, sans mot qui appelle un geste : la base n'y
  // écrit plus.
  function etatDuForfait(f: ForfaitDuVehicule | undefined): { texte: string; refus: string | null } {
    if (!f) return { texte: '—', refus: null }
    if (f.etat === 'rien' && ouverture && dateDuForfait(f.vehicule.annee) < ouverture) return { texte: 'Dans les à-nouveaux', refus: null }
    if (f.fige) {
      if (f.etat === 'rien') return { texte: LIBELLE_ETAT.rien, refus: null }
      if (f.presentes.length === 0) return { texte: 'Non écrit', refus: null }
      return { texte: f.etat === 'ecrit' ? 'Validé' : LIBELLE_ETAT[f.etat], refus: null }
    }
    return { texte: LIBELLE_ETAT[f.etat], refus: f.etat === 'ecrit' || f.etat === 'rien' ? null : f.refus }
  }

  const { total, nonCalcules } = exercice === null
    ? { total: 0, nonCalcules: [] }
    : totalIndemnitesKilometriques(vehiculesDeLExercice.map(vehiculeDuDossier), exercice)
  const baremeManquant = nonCalcules.some((n) => n.motif === 'barème non renseigné pour cet exercice')

  // Les trois phrases qui citent le BOFiP des BNC (la batterie, le trajet depuis le domicile, le covoiturage) ne valent que pour
  // un dossier en trésorerie : en engagement (BIC, IS), leur source n'est pas celle du dossier, elles se taisent. Le mode se lit
  // du modèle comptable, prop obligatoire de la carte, comme le crédit du forfait (compteDuDirigeant).
  const enTresorerie = modele.mode === 'tresorerie'

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>
        Véhicules et barème kilométrique{exercice !== null && ` — exercice ${exercice}`}
      </h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Cadre 7 du 2035-B. Le total des indemnités se reporte ligne 23 du 2035-A (case BJ, frais de
        véhicules). Le kilométrage est propre à chaque exercice : l'option pour le forfait se prend
        au 1<sup>er</sup> janvier et vaut pour l'année entière et pour l'ensemble des véhicules de l'activité — voitures de
        tourisme, motos, vélomoteurs, scooters ; qui utilise aussi un véhicule d'une autre catégorie ne peut pas employer le
        barème, même pour ses seules voitures (notice de la 2035, renvoi 12). Le forfait de chaque véhicule s'écrit au
        brouillon au 31 décembre : les indemnités au compte {modele.plan.indemnites_kilometriques}, face au compte du dirigeant
        ({compteDuDirigeant(modele)}) — c'est lui qui a supporté les frais du véhicule.
      </p>
      {/* Un barème repris de l'année d'avant, pas encore confronté à sa publication (lib/baremeKilometrique.ts,
          `BAREMES_A_CONFIRMER`, inventaire des millésimes du 19/12/2026) : dit là où ses indemnités se lisent. */}
      {exercice !== null && avisDuBaremeAConfirmer(exercice) !== null && (
        <p className="muted" data-bareme-a-confirmer="">{avisDuBaremeAConfirmer(exercice)}</p>
      )}
      {/* VEH-Q1 (04/11/2026, sur la recommandation) : ce que le barème couvre, dit là où l'option se prend — le carburant rangé
          sous la catégorie commune « Carburant / déplacements » s'ajoutait au forfait en case BJ sans un mot
          (BOI-BNC-BASE-40-60-40-20, § 120 ; notice 2035, renvoi 12). Clôture et la validation le signalent aussi. */}
      <p className="muted">
        Le barème couvre le carburant, l'entretien, les pneus, l'assurance et les réparations du véhicule : l'année où il est
        retenu, ces dépenses ne sont pas des charges — leurs paiements par le compte professionnel se classent en prélèvement de
        l'exploitant. Il ne couvre ni les péages ni le stationnement, qui restent déductibles en frais de déplacement
        (ligne 24), hors du cadre 7.
      </p>
      {/* FRA-021 (comparaison n° 8) : la recharge et la location de la batterie d'un véhicule électrique sont du carburant
          (BOI-BNC-BASE-40-60-40-20, § 125), dites l'année où un véhicule de l'exercice en a une (lib/vehiculeElectriqueSousLeBareme.ts). */}
      {enTresorerie && phraseDuVehiculeElectrique(vehiculesDeLExercice) && <p className="muted">{phraseDuVehiculeElectrique(vehiculesDeLExercice)}</p>}
      {/* NOT-098 et BNC-069 (comparaisons n° 8 et n° 1) : les quarante premiers kilomètres du trajet depuis le domicile (notice
          2035, renvoi 12 ; BOI-BNC-BASE-40-60-40-10, § 40), dits l'année où l'exercice a un véhicule ; aucune distance n'est en
          base (lib/trajetDuDomicile.ts). NOT-099 : le covoiturage d'un déplacement professionnel, dans le même paragraphe pour
          ne pas alourdir la carte (notice 2035, renvoi 12 ; lib/covoiturageProfessionnel.ts). */}
      {enTresorerie && phraseDuTrajetDuDomicile(vehiculesDeLExercice) && (
        <p className="muted">
          {phraseDuTrajetDuDomicile(vehiculesDeLExercice)} <span>{phraseDuCovoiturage(vehiculesDeLExercice)}</span>
        </p>
      )}
      {/* CADRE7-Q2 (A), 17/11/2026 : ce que les deux colonnes « Au registre » et « Amort. à réintégrer » portent. */}
      <p className="muted">
        Un véhicule inscrit au registre des immobilisations a ses amortissements de l'année à réintégrer, le barème couvrant
        déjà l'amortissement : leur total B du cadre 7 se reporte en ligne (B) du tableau des immobilisations de la 2035-SD.
        Tant qu'un véhicule inscrit n'a pas son montant, le total B reste « à saisir ».
      </p>
      {exercice !== null && avisAuDelaDesLignes(vehicules, exercice) && (
        // CADRE7-Q3 (« à déconseiller », 17/11/2026) : dit en attention, rien n'est refusé.
        <p style={{ color: 'var(--color-warning)' }}>⚠ {avisAuDelaDesLignes(vehicules, exercice)}</p>
      )}

      <BandeauLecturePartielle
        quoi="Les véhicules du dossier"
        accord="lus"
        motif={vehiculesIncomplets}
        consequence="Le total de la ligne 23 ci-dessous peut donc être faux : un véhicule non lu n’y est pas compté."
      />
      <BandeauLecturePartielle
        quoi="Les véhicules, leurs forfaits écrits au brouillon ou l’ouverture du dossier"
        accord="lus"
        motif={forfaitsIncomplets}
        consequence={
          'L’état des forfaits ci-dessous peut être faux — un forfait écrit peut y paraître à écrire — : '
          + 'leur écriture est suspendue jusqu’au rechargement de la page.'
        }
      />

      {erreur && <p className="error-text">{erreur}</p>}

      {chargement ? (
        <p className="muted">Chargement…</p>
      ) : exercice === null ? (
        /* L'en-tête du dossier est sur « toutes années ». La carte ne choisit PAS un exercice à la
           place de l'utilisateur : des kilomètres enregistrés sur une année que personne n'a
           demandée sont une donnée fausse, et le calcul qui échoue derrière ne dit pas pourquoi.
           Les exercices sont proposés ici même plutôt que par un renvoi vers l'en-tête — le choix se
           fait là où la question se pose. */
        <div style={{ padding: '4px 0 8px' }}>
          <p style={{ marginTop: 0 }}>
            Choisissez l'exercice à renseigner : un kilométrage se rattache à une année précise, et
            l'option pour le forfait vaut pour l'année entière.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {exercicesAuChoix.map((a) => (
              <button key={a} className="btn btn-outline btn-sm" onClick={() => setAnnee(a)}>
                {a}
                {nbVehiculesDe(a) > 0 && (
                  <span className="muted" style={{ marginLeft: 6 }}>
                    · {nbVehiculesDe(a)} véhicule{nbVehiculesDe(a) > 1 ? 's' : ''}
                  </span>
                )}
              </button>
            ))}
          </div>
          {anneesAvecVehicules.length === 0 && (
            <p className="muted" style={{ marginBottom: 0, marginTop: 10, fontSize: '0.85rem' }}>
              Aucun véhicule déclaré sur ce dossier, quel que soit l'exercice.
            </p>
          )}
        </div>
      ) : vehiculesDeLExercice.length === 0 ? (
        <div className="empty-state" style={{ padding: 16 }}>
          Aucun véhicule déclaré sur l'exercice {exercice}.
          {anneesAvecVehicules.length > 0 && (
            /* Dit où sont les véhicules plutôt que de laisser croire que le dossier n'en a aucun :
               c'est exactement la confusion qui fait ressaisir des kilomètres déjà enregistrés. */
            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <span className="muted">Déjà renseignés sur :</span>
              {anneesAvecVehicules.map((a) => (
                <button key={a} className="btn btn-outline btn-sm" onClick={() => setAnnee(a)}>
                  {a} · {nbVehiculesDe(a)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="table-scroll tableau-adaptable">
          {/* `table-formulaire` : une ligne de ce tableau est un FORMULAIRE, pas une donnée à lire.
              Dans une carte étroite — téléphone, 1 024 pixels, volet ouvert —, elle se replie en fiche
              empilée libellé/champ plutôt que de se comprimer (`table-empilable`) ; `tableau-adaptable`
              est l'enveloppe dont la largeur en décide — voir index.css. Onze colonnes : il se replie dès
              1 000 pixels de cette enveloppe (`table-empilable-large`, VEH-TABLE-Q1 (A)), sans quoi « Retirer »
              sortait de vue à 1 280 pixels. */}
          <table className="table-formulaire table-empilable table-empilable-large">
            <thead>
              <tr>
                <th>Modèle</th>
                <th>Type</th>
                <th style={{ width: 90 }}>Puiss. fisc.</th>
                <th>Motorisation</th>
                <th>Carburant</th>
                <th style={{ width: 120 }}>Km pro</th>
                <th style={{ textAlign: 'right' }}>Indemnité</th>
                <th>Au registre</th>
                <th style={{ width: 130 }}>Amort. à réintégrer</th>
                <th>Forfait</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {vehiculesDeLExercice.map((v) => {
                const indemnite = totalIndemnitesKilometriques([vehiculeDuDossier(v)], exercice)
                const etat = etatDuForfait(forfaitDe(v.id))
                return (
                  <tr key={v.id}>
                    <td data-libelle="Modèle">
                      <input
                        key={`${v.id}-modele-${v.modele ?? ''}`}
                        aria-label={`Modèle de ${nomDuVehicule(v)}`}
                        defaultValue={v.modele ?? ''}
                        placeholder="ex. Peugeot 308"
                        disabled={enCours || !!exerciceFige}
                        onBlur={(e) => { const modele = e.target.value || null; if (modele !== v.modele) modifier(v.id, { modele }) }}
                      />
                    </td>
                    <td data-libelle="Type">
                      <select value={v.type} disabled={enCours || !!exerciceFige} onChange={(e) => modifier(v.id, { type: e.target.value as TypeVehicule })}>
                        {TYPES.map((t) => <option key={t.valeur} value={t.valeur}>{t.libelle}</option>)}
                      </select>
                    </td>
                    <td data-libelle="Puiss. fisc.">
                      <ChampNombre
                        regles={ENTIER_POSITIF}
                        key={`${v.id}-puissance-${v.puissance_fiscale}`}
                        aria-label={`Puissance fiscale de ${nomDuVehicule(v)}`}
                        defaultValue={String(v.puissance_fiscale)}
                        // Le cyclomoteur n'a pas de puissance fiscale au sens du barème.
                        disabled={enCours || !!exerciceFige || v.type === 'cyclomoteur'}
                        onBlur={(e) => {
                          const cv = entierSaisi(e.target.value)
                          if ('refus' in cv) { setErreur(`Puissance fiscale de « ${nomDuVehicule(v)} » : ${cv.refus}`); return }
                          if (cv.valeur !== v.puissance_fiscale) modifier(v.id, { puissance_fiscale: cv.valeur })
                        }}
                      />
                    </td>
                    <td data-libelle="Motorisation">
                      <select
                        value={v.motorisation ?? ''}
                        disabled={enCours || !!exerciceFige}
                        onChange={(e) => modifier(v.id, { motorisation: (e.target.value || null) as VehiculeDossier['motorisation'] })}
                      >
                        <option value="">—</option>
                        {MOTORISATIONS.map((m) => <option key={m} value={m}>{LIBELLE_MOTORISATION[m]}</option>)}
                      </select>
                    </td>
                    <td data-libelle="Carburant">
                      <select
                        value={v.carburant ?? ''}
                        // Un véhicule électrique ou à hydrogène ne consomme aucun des carburants du
                        // formulaire : le champ est grisé plutôt que masqué, parce que la colonne
                        // existe sur le 2035-B et qu'une colonne absente passerait pour un oubli.
                        disabled={enCours || !!exerciceFige || !carburantApplicable(v.motorisation)}
                        title={carburantApplicable(v.motorisation) ? undefined : 'Sans objet pour cette motorisation'}
                        onChange={(e) => modifier(v.id, { carburant: (e.target.value || null) as VehiculeDossier['carburant'] })}
                      >
                        <option value="">{carburantApplicable(v.motorisation) ? '—' : 'Sans objet'}</option>
                        {CARBURANTS.map((c) => <option key={c} value={c}>{LIBELLE_CARBURANT[c]}</option>)}
                      </select>
                    </td>
                    <td data-libelle="Km pro">
                      <ChampNombre
                        regles={ENTIER_POSITIF}
                        key={`${v.id}-km-${v.km_professionnel}`}
                        aria-label={`Kilomètres professionnels de ${nomDuVehicule(v)}`}
                        defaultValue={String(v.km_professionnel)}
                        disabled={enCours || !!exerciceFige || anneeAuReel === true}
                        // Un nombre ENTIER de kilomètres : la colonne l'est en base, et « 12,5 » y serait refusé.
                        onBlur={(e) => {
                          const km = entierSaisi(e.target.value)
                          if ('refus' in km) { setErreur(`Kilomètres professionnels de « ${nomDuVehicule(v)} » : ${km.refus}`); return }
                          if (km.valeur !== v.km_professionnel) modifier(v.id, { km_professionnel: km.valeur })
                        }}
                      />
                    </td>
                    <td data-libelle="Indemnité" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {indemnite.nonCalcules.length > 0
                        ? <span className="muted" title={indemnite.nonCalcules[0].motif}>—</span>
                        : formatMoney(indemnite.total)}
                    </td>
                    {/* CADRE7-Q2 (A) : inscrit au registre des immobilisations, et le montant à réintégrer (lib/cadre7.ts). */}
                    <td data-libelle="Au registre">
                      <input
                        type="checkbox"
                        aria-label={`${nomDuVehicule(v)} inscrit au registre des immobilisations`}
                        checked={v.inscrit_immobilisations}
                        disabled={enCours || !!exerciceFige}
                        onChange={(e) => modifier(v.id, { inscrit_immobilisations: e.target.checked })}
                      />
                    </td>
                    <td data-libelle="Amort. à réintégrer">
                      {/* Écrit à la sortie du champ, pas à chaque touche : « 12, » se lirait 12 et la virgule se perdrait. La clé
                          suit la valeur en base : relu après l'écriture, le champ montre ce que la base garde. Lu par la règle
                          commune (VEH-AMORT-Q1 (A)) : une saisie refusée (une troisième décimale, un signe) se dit sous le champ
                          et rien ne s'écrit. */}
                      <ChampNombre
                        key={`${v.id}-${v.amortissements_a_reintegrer ?? ''}`}
                        regles={MONTANT_POSITIF}
                        aria-label={`Amortissements à réintégrer de ${nomDuVehicule(v)}`}
                        defaultValue={v.amortissements_a_reintegrer === null ? '' : nombreEnSaisie(v.amortissements_a_reintegrer)}
                        placeholder={v.inscrit_immobilisations ? 'à saisir' : ''}
                        disabled={enCours || !!exerciceFige || !v.inscrit_immobilisations}
                        title={v.inscrit_immobilisations ? undefined : 'Sans objet : le véhicule n’est pas inscrit au registre'}
                        onBlur={(e) => {
                          // Refusée par la règle commune : le champ le dit sous lui, rien ne s'écrit.
                          if (lireLaSaisie(e.target.value, MONTANT_POSITIF).etat === 'refusee') return
                          const montant = amortissementsSaisis(e.target.value)
                          if (montant === undefined) {
                            setErreur(`Montant à réintégrer trop grand pour « ${nomDuVehicule(v)} ».`)
                            return
                          }
                          if (montant !== v.amortissements_a_reintegrer) modifier(v.id, { amortissements_a_reintegrer: montant })
                        }}
                      />
                    </td>
                    <td data-libelle="Forfait">
                      {/* D'un seul tenant : « À réécrire » se coupait en deux lignes dans la colonne étroite. */}
                      <span style={{ whiteSpace: 'nowrap' }}>{etat.texte}</span>
                      {etat.refus && <div className="muted" style={{ fontSize: '0.85em' }}>{etat.refus}</div>}
                    </td>
                    <td className="td-action">
                      {exerciceFige
                        ? <span className="muted" title={phraseFige(v.annee)}>Figé</span>
                        : <button className="btn btn-outline btn-sm" disabled={enCours} onClick={() => retirer(v)}>Retirer</button>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6} style={{ textAlign: 'right', fontWeight: 600 }}>
                  Total à reporter ligne 23 (case BJ)
                </td>
                <td data-libelle="Total ligne 23 (case BJ)" style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {baremeManquant ? '—' : formatMoney(total)}
                </td>
                <td></td>
                <td></td>
                <td></td>
                <td className="td-action"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {baremeManquant && (
        // Dit franchement pourquoi rien n'est calculé, plutôt que d'afficher un zéro qui passerait
        // pour un montant. Un barème kilométrique est publié chaque année par l'administration ;
        // appliquer celui d'une autre année produirait une déduction fausse.
        <p style={{ color: 'var(--color-warning)', marginBottom: 0 }}>
          ⚠ Le barème kilométrique {exercice} n'est pas encore renseigné dans l'application : les
          kilomètres sont bien enregistrés, mais l'indemnité ne peut pas être calculée. Rien n'est
          reporté ligne 23 tant que le barème officiel n'a pas été saisi.
        </p>
      )}

      {/* Rien à ajouter tant qu'aucun exercice n'est choisi : le véhicule serait rattaché à une année
          devinée. Le bouton disparaît plutôt que d'être grisé — grisé, il laisserait chercher ce qui
          le débloque, alors que la réponse est juste au-dessus. */}
      {/* Un exercice figé par la validation ne reçoit plus de ligne : la carte le dit à la place du bouton. */}
      {exercice !== null && anneeAuReel === true && (
        <p className="muted" style={{ marginTop: 12, marginBottom: 0 }} data-bareme-exclu="">
          Le dossier tient en {exercice} un véhicule aux frais réels (plus bas), ce qui exclut le barème kilométrique pour tous ses
          véhicules (cadre 7 de la 2035) : les kilomètres de l’année ne se saisissent pas. Retirez-le des frais réels pour en saisir.
        </p>
      )}
      {exercice !== null && (exerciceFige ? (
        <p className="muted" style={{ marginTop: 12, marginBottom: 0 }}>{phraseFige(exercice)}</p>
      ) : (
        <button className="btn btn-outline btn-sm" style={{ marginTop: 12 }} onClick={ajouter}>
          + Ajouter un véhicule sur {exercice}
        </button>
      ))}

      {/* Les forfaits de TOUS les exercices, et pas seulement celui de l'en-tête : la carte les écrit d'un coup,
          et un forfait à écrire ne se cache pas derrière une autre année. */}
      {!chargement && aTraiter.length > 0 && (
        <div style={{ marginTop: 20, paddingTop: 12, borderTop: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <h4 style={{ margin: 0 }}>Forfaits kilométriques à écrire ({aTraiter.length})</h4>
            {aEcrire.length > 0 && (
              <button className="btn btn-primary btn-sm" disabled={enCours || ecritureSuspendue} onClick={ecrireLesForfaits}>
                {enCours ? 'Écriture…' : aEcrire.length === 1 ? 'Écrire ce forfait' : `Écrire les ${aEcrire.length}`}
              </button>
            )}
          </div>
          <p className="muted">
            Chaque forfait s’écrit au 31 décembre de son exercice, sur le kilométrage du cadre 7 : le FEC le porte au
            journal des opérations diverses, le barème pour pièce. Celui de l’exercice en cours peut s’écrire dès
            aujourd’hui sur le kilométrage saisi ; la Checklist ne le réclame qu’une fois l’exercice fini.
          </p>
          {enDefaut.length > 0 && <p><strong>{phraseEnDefaut(enDefaut.length)}</strong></p>}
          {ecritureSuspendue && (
            <p className="error-text">Écriture suspendue : une lecture est partielle (voir plus haut). Rechargez la page.</p>
          )}
          <div className="table-scroll tableau-adaptable">
            <table aria-label="Forfaits à écrire" className="table-empilable-etroite table-empilable-sans-jeu">
              <thead>
                <tr>
                  <th>Véhicule</th>
                  <th>Exercice</th>
                  <th style={{ textAlign: 'right' }}>Forfait</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                {aTraiter.map((f) => (
                  <tr key={f.vehicule.id}>
                    <td data-libelle="Véhicule">{nomDuVehicule(f.vehicule)}</td>
                    <td data-libelle="Exercice">{f.vehicule.annee}{f.vehicule.annee === anneeCourante ? ' (en cours)' : ''}</td>
                    <td data-libelle="Forfait" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {f.centimes === null ? '—' : formatMoney(Number(f.centimes) / 100)}
                    </td>
                    <td data-libelle="État">
                      <span style={{ whiteSpace: 'nowrap' }}>{LIBELLE_ETAT[f.etat]}</span>
                      {f.refus && <div className="muted" style={{ fontSize: '0.85em' }}>{f.refus}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Le véhicule aux frais réels (conception 65), sous son drapeau : l'année du cadre 7 tenue au barème le refuse pour tous les
          véhicules — dit d'après le cadre 7 lu en entier, sinon inconnu (aucun geste). */}
      <VehiculesAuReel dossierId={dossierId} prevus={VEHICULES_AU_REEL_PREVUS} surLAnneeAuReel={setAnneeAuReel}
        auBareme={chargement || vehiculesIncomplets !== null ? null : vehiculesDeLExercice.some((v) => v.km_professionnel > 0)} />
    </div>
  )
}
