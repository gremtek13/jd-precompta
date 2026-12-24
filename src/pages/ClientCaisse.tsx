import { useEffect, useRef, useState } from 'react'
import { useFocusApresGeste } from '../lib/focusApresGeste'
import ChampNombre from '../components/ChampNombre'
import { RienEncoreCetteAnnee } from '../components/RienEncoreCetteAnnee'
import { anneeVersLaquelleRevenir } from '../lib/rienEncoreCetteAnnee'
import { scinderLeMotif } from '../lib/motifAuClient'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { useJourDeParis } from '../lib/jourDeParis'
import { jourDit, type SaisieDeCaisse } from '../lib/caisse'
import { euros, REGLES_DU_MONTANT_DE_CAISSE } from '../lib/caisseEcran'
import {
  anneeFigee, auteurPourLeClient, caisseRejouee, confirmationDeLaCorrection, confirmationDeLaSaisie, confirmationDuMois,
  confirmationDuRetrait, corrigeableParLeClient, devenirDeLaRetiree, dossierDuClient, GENRES_DU_CLIENT, GESTE_ABSENT_APRES_LA_COUPURE, GESTE_PEUT_ETRE_ENREGISTRE, GESTE_RETROUVE_APRES_LA_COUPURE,
  issueDeLaCoupureDeCaisse, issueDuGesteRefuse, type GesteDeCaisseCoupe, joursDuMois,
  libelleDeLaLigne, ligneVideDuClient, MOIS_DE_L_ANNEE, nomPourLeClient, RAPPEL_DU_BROUILLARD, refusDuGesteDeCaisse, refusDuRetraitDuClient,
  SOLDE_NON_EXPLIQUE,
  retireesDuMois, saisieDuClient, soldeDeLaVeilleDuMois, soldeLuAu, verdictDuFormulaire, verdictDuMoisDuClient,
  type FormulaireDuClient, type GenreDuClient, type OperationDuClient,
} from '../lib/caisseClient'
import { lireLaCaisseDuClient, lireLesDepotsDesPieces, type DepotsDesPieces, type LectureDeLaCaisseDuClient } from '../lib/caisseClientLecture'
import { paiementDansMaCaisse } from '../lib/paiementDeMesPieces'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import { useDerniereLecture } from '../lib/derniereLecture'
import { useAvantDeQuitter } from '../lib/avantDeQuitter'
import { accorder, forme } from '../lib/pluriel'

// « MA CAISSE » (espace client, ligne 26.6, étape C12a ; conception : HISTORIQUE.md, « LA CAISSE : LA SAISIE DU PRATICIEN ET LA
// PIÈCE RÉGLÉE PAR LA CAISSE — LA CONCEPTION REPRISE (CAISSE-Q1 ET Q4) », § 5 et 7). L'écran du praticien qui porte la case
// « Caisse » sur la société AFFICHÉE : sa caisse, mois par mois, jour par jour, le solde LU à la fin de chaque jour ; et ses
// gestes, par les fonctions de la base et elles seules — saisir les recettes en espèces d'un jour (la nature est celle que son
// cabinet a fixée), un apport ou un prélèvement ; corriger ou retirer ce qu'IL a saisi. Ce que son cabinet a saisi se lit, sans
// geste. Jamais une catégorie, un compte, une écriture, ni un nom.
//
// LA CASE SE LIT DEUX FOIS (lib/caisseClientLecture.ts) : à la connexion pour la route, puis à la BASE avec les lectures.
//
// RIEN N'EST AFFIRMÉ NI OFFERT SUR UNE LECTURE ABSENTE, EN COURS OU PARTIELLE : « Chargement… » avant le retour, et à chaque
// changement d'année ; les opérations ou les jours lus en partie ne montrent rien de la caisse et n'offrent rien ; une caisse
// que le module ne recompose pas sur ce qui a été lu (lib/caisseClient.ts, `caisseRejouee`) non plus. Les refus de la base se
// disent AVANT le clic, aux mots du module, sur la saisie TELLE QU'ELLE PART ; chaque geste se confirme, la confirmation nommant
// ce qui part ; un seul verrou `useRef` pour tous, relâché après la relecture.
//
// LA SAISIE D'UN MOIS (C12A-Q1, le 04/11/2026) : plusieurs lignes, tout ou rien, par `enregistrer_operations_de_caisse` — comme
// l'onglet Caisse du cabinet. Le tableau part tel que le module l'a jugé (lib/caisseClient.ts, `verdictDuMoisDuClient`) :
// ni catégorie, ni taux, ni écriture ; la confirmation nomme le nombre d'opérations, ce qui entre et sort, et la caisse du
// dernier jour saisi après elles. Sous le même verrou que les autres gestes.

type Message = { genre: 'ok' | 'erreur'; texte: string }

const FORMULAIRE_VIDE: FormulaireDuClient = { genre: 'recette', date: '', montant: '' }
// Le nombre de lignes de la saisie d'un mois à son ouverture, comme l'onglet Caisse du cabinet.
const LIGNES_DU_MOIS = 3
const MOIS_VIDE = (): FormulaireDuClient[] => Array.from({ length: LIGNES_DU_MOIS }, () => FORMULAIRE_VIDE)

// Le nom d'une ligne d'opération dans le jour : son genre seulement (le jour et le montant sont dans leurs colonnes) ; le
// paiement d'une pièce, par le jour de dépôt de sa pièce (étape C12b), jamais par un fournisseur, un fichier ni un libellé —
// sans ce jour lu, par son sens seul.
function genreDit(o: Pick<OperationDuClient, 'genre' | 'montant' | 'piece_id'>, depots: ReadonlyMap<string, string> | null): string {
  if (o.genre === 'recette') return o.montant < 0 ? 'Espèces rendues' : 'Recettes en espèces'
  if (o.genre === 'apport') return 'Apport de ta poche'
  if (o.genre === 'prelevement') return 'Prélèvement pour toi'
  return paiementDansMaCaisse(o, (o.piece_id != null ? depots?.get(o.piece_id) : null) ?? null)
}

export default function ClientCaisse() {
  const commencerRelire = useDerniereLecture()
  const { dossierActifId, session } = useAuth()
  const dossierId = dossierActifId
  const moi = session?.user.id ?? null
  // « Maintenant » se lit au rendu, jamais au chargement du module, et se relit quand l'application revient au premier plan ou
  // que minuit passe (lib/jourDeParis.ts) : le téléphone posé puis repris le lendemain rend aussitôt l'écran du jour, avant
  // toute frappe — le jour proposé d'une saisie ne part plus de la veille.
  const aujourdhui = useJourDeParis()
  const anneeEnCours = Number(aujourdhui.slice(0, 4))
  // L'année affichée suit l'année en cours tant que le praticien n'en a pas choisi une (passage d'année, 19/12/2026) : rangée au
  // montage, elle se figeait — la page ouverte le 31 décembre et reprise passé minuit restait sur décembre de l'année finie, sans
  // jour proposé, quand celle d'aujourd'hui s'ouvre sur janvier. Comme le jour proposé (`jourDuPraticien`, plus bas).
  const [anneeChoisie, setAnneeChoisie] = useState<number | null>(null)
  const annee = anneeChoisie ?? anneeEnCours
  const [mois, setMois] = useState<number | null>(null)
  const [lecture, setLecture] = useState<LectureDeLaCaisseDuClient | null>(null)
  // Le jour de la saisie, proposé à aujourd'hui (jour de Paris) sur le mois en cours (parcours du praticien, 18/12/2026) : le
  // praticien saisit d'abord la recette du jour, et retapait la date à chaque fois. Un autre mois ne propose rien.
  const jourPropose = (a: number, m: number | null) =>
    (a === anneeEnCours && (m ?? Number(aujourdhui.slice(5, 7))) === Number(aujourdhui.slice(5, 7)) ? aujourdhui : '')
  const [formulaire, setFormulaire] = useState<FormulaireDuClient>(FORMULAIRE_VIDE)
  // Le jour PROPOSÉ ne se range pas dans le formulaire : il se recalcule à chaque rendu tant que le praticien n'a pas choisi le
  // sien (relecture adverse du 18/12/2026). Rangé au montage, il se figeait : la page restée ouverte passé minuit (le téléphone
  // posé, l'application reprise le lendemain sans rechargement) proposait la veille, et chaque enregistrement le gardait.
  const [jourDuPraticien, setJourDuPraticien] = useState(false)
  // L'opération que la saisie corrige : la version qu'elle remplace, retenue avec elle.
  const [remplace, setRemplace] = useState<string | null>(null)
  // Le formulaire tel qu'il s'affiche et part : le jour proposé tant que le praticien n'en a pas choisi un (une correction porte le sien).
  const formulaireVu: FormulaireDuClient = jourDuPraticien || remplace != null ? formulaire : { ...formulaire, date: jourPropose(annee, mois) }
  const [message, setMessage] = useState<Message | null>(null)
  // La saisie d'un mois : repliée tant qu'on ne l'ouvre pas, ses lignes telles que tapées.
  const [moisOuvert, setMoisOuvert] = useState(false)
  const [lignesDuMois, setLignesDuMois] = useState<FormulaireDuClient[]>(MOIS_VIDE)
  // UN verrou pour tous les gestes : ils relisent tous la même caisse, et un geste parti pendant la relecture d'un autre
  // s'appuierait sur une caisse pas encore revenue. Relâché après la relecture.
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  // L'issue d'un geste se dit AU-DESSUS du formulaire, sous le tableau du mois : au téléphone (parcours du praticien à 390 px,
  // 18/12/2026), « Enregistrer » touché, la confirmation acceptée, la page restait sur le formulaire et « Enregistré : … » (ou le
  // refus) tombait sous la barre du haut — le praticien ne voyait que le montant vidé. Le geste fini (relecture comprise, le
  // tableau ayant repris sa hauteur), le message se ramène à la vue ; `?.` : jsdom ne connaît pas `scrollIntoView`.
  const issueALaVue = useRef<HTMLParagraphElement>(null)
  // Le focus perdu après un geste se rend à son message de résultat (GESTES-Q1 (A), lib/focusApresGeste.ts) : « Enregistrer » part
  // sous un verrou, le bouton se désactive, et le focus retombait sur la page entière.
  const conteneurDuFocus = useFocusApresGeste<HTMLDivElement>(enCours)
  // Au téléphone, le formulaire du jour tombe sous le tableau du mois, des écrans plus bas : un bouton au-dessus du tableau y
  // mène et donne la main au montant (le jour est déjà proposé). Sur ordinateur, il ne s'affiche pas (`.caisse-acces-saisie`).
  const formulaireDuJour = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (message !== null && !enCours) issueALaVue.current?.scrollIntoView?.({ block: 'nearest' })
  }, [message, enCours])

  useEffect(() => {
    if (!dossierId) return
    // La coque remonte l'écran à chaque changement de société (`<Outlet key>`) ; une année changée relit : une réponse arrivée
    // après coup ne s'écrit pas.
    // La lecture de l'effet prend son numéro comme `relire` (relecture adverse du 12/12/2026, lot 1212-66) : « Relire ma caisse »
    // relancée puis l'année changée, la relecture de l'année quittée revenait après celle-ci et l'écrasait — « Chargement… »
    // pour toujours. Le numéro le plus récent seul écrit, quel que soit celui des deux chemins qui l'a pris.
    let annule = false
    const courante = commencerRelire()
    lireLaCaisseDuClient(dossierId, annee, anneeEnCours).then((l) => { if (!annule && courante()) setLecture(l) })
    return () => { annule = true }
  }, [dossierId, annee, anneeEnCours, commencerRelire])

  // Le jour de dépôt des pièces que ses paiements citent : lu après les opérations, gardé avec la société lue.
  const [depots, setDepots] = useState<DepotsDesPieces | null>(null)
  const piecesCitees = lecture?.etat === 'lue'
    ? [...new Set(lecture.operations.lignes.flatMap((o) => (o.genre === 'paiement' && o.piece_id != null ? [o.piece_id] : [])))].sort().join(',')
    : ''
  useEffect(() => {
    if (!dossierId || piecesCitees === '') return
    let annule = false
    lireLesDepotsDesPieces(dossierId, piecesCitees.split(',')).then((d) => { if (!annule) setDepots(d) })
    return () => { annule = true }
  }, [dossierId, piecesCitees])
  const depotsLus = depots?.dossierId === dossierId && depots.etat === 'lus' ? depots.depots : null
  // Une ligne du mois tapée et pas encore partie : quitter la page la perdrait, le navigateur demande d'abord (PRAT-Q3 (A)). Rien
  // n'est stocké ; les lignes repartent vides après l'enregistrement, et la mise en garde tombe avec elles.
  useAvantDeQuitter(lignesDuMois.some((l) => !ligneVideDuClient(l)))

  // Rend la lecture posée (nulle si une plus récente l'a devancée) : un geste coupé la compare à ce qu'il a envoyé.
  async function relire(): Promise<LectureDeLaCaisseDuClient | null> {
    const courante = commencerRelire()
    if (!dossierId) return null
    const l = await lireLaCaisseDuClient(dossierId, annee, anneeEnCours)
    if (!courante()) return null
    setLecture(l)
    return l
  }

  if (!dossierId || !moi) {
    return <p className="muted">Aucune activité ne t’est encore rattachée — contacte ton cabinet comptable.</p>
  }

  // La lecture n'est montrée que pour la société et l'année qu'elle a lues : une autre clé repart en « Chargement… ».
  const lue = lecture && lecture.dossierId === dossierId && lecture.annee === annee ? lecture : null

  // ── Ce qui se rejoue, et ce qui s'offre ─────────────────────────────────────────────────────────────────────────────
  const entiere = lue?.etat === 'lue' && lue.operations.complete && lue.jours.complete ? lue : null
  const rejouee = entiere ? caisseRejouee(entiere.jours.lignes, entiere.operations.lignes, annee) : null
  const ouverture = entiere ? saisieDuClient(entiere.dossier, entiere.nature) : null
  const figee = entiere ? anneeFigee(entiere.jours.lignes, annee) : null
  const dossier = entiere && rejouee?.etat
    ? dossierDuClient({ dossier: entiere.dossier, moi, aujourdhui }, entiere.nature, rejouee.etat) : null
  // Les gestes : sur une caisse lue en entier et recomposée, une saisie ouverte, une année que la lecture ne dit pas figée.
  const gestes = dossier !== null && ouverture?.ouverte === true && figee !== true
  const verdict = gestes && entiere ? verdictDuFormulaire(formulaireVu, annee, entiere.jours.lignes, dossier, remplace) : null
  const operationsDuMois = lignesDuMois.filter((l) => !ligneVideDuClient(l)).length
  const verdictMois = gestes && entiere ? verdictDuMoisDuClient(lignesDuMois, annee, entiere.jours.lignes, dossier) : null

  // ── Les gestes ──────────────────────────────────────────────────────────────────────────────────────────────────────

  // Un geste : le verrou, l'appel, la relecture (même sur un refus : la base répond souvent « relis ta caisse »), le message.
  // `appel` rend le refus de la base aux mots du client, ou rien quand elle a écrit.
  // `coupure` : ce que le geste envoie, pour trancher une coupure sur la caisse relue (CAISSE-COUPE-Q1 (A), COUP-Q2 (A)).
  async function agir(appel: () => Promise<string | null>, reussite: string, echec: string, apres: (() => void) | undefined, coupure: GesteDeCaisseCoupe) {
    // Le verrou est lu ET posé ici, avant le premier `await`.
    if (ecritureEnCours.current) return
    ecritureEnCours.current = true
    setEnCours(true)
    setMessage(null)
    // Les opérations connues avant le geste : une neuve, après la relecture, est la sienne.
    const avant = new Set(entiere?.operations.lignes.map((o) => o.id) ?? [])
    try {
      const refus = await appel()
      if (refus !== null) {
        setMessage({ genre: 'erreur', texte: issueDuGesteRefuse(echec, refus) })
      } else {
        apres?.()
        setMessage({ genre: 'ok', texte: reussite })
      }
      const relue = await relire()
      if (refus === GESTE_PEUT_ETRE_ENREGISTRE && moi) {
        const entiereRelue = relue?.etat === 'lue' && relue.operations.complete ? relue.operations.lignes : null
        const issue = issueDeLaCoupureDeCaisse(coupure, avant, entiereRelue, moi)
        if (issue === 'fait') {
          apres?.()
          setMessage({ genre: 'ok', texte: `${reussite} ${GESTE_RETROUVE_APRES_LA_COUPURE}` })
        } else if (issue === 'pas-fait') {
          setMessage({ genre: 'erreur', texte: GESTE_ABSENT_APRES_LA_COUPURE })
        }
      }
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // Chaque fonction par son propre appel, son `{ error }` lu et rendu aux mots du client : jamais une écriture supposée
  // réussie. Le client n'envoie ni catégorie, ni taux, ni écriture : la base les pose.
  async function appelerEnregistrer(s: SaisieDeCaisse): Promise<string | null> {
    const { error } = await supabase.rpc('enregistrer_operation_caisse', {
      p_dossier_id: dossierId, p_genre: s.genre, p_date: s.date, p_montant: s.montant, p_categorie_id: null,
      p_taux_tva: null, p_encaissements_du_jour: s.encaissements_du_jour, p_ecritures: null,
    })
    return error ? refusDuGesteDeCaisse(error) : null
  }

  async function appelerRemplacer(operationId: string, s: SaisieDeCaisse): Promise<string | null> {
    const { error } = await supabase.rpc('remplacer_operation_caisse', {
      p_dossier_id: dossierId, p_operation_id: operationId, p_genre: s.genre, p_date: s.date, p_montant: s.montant,
      p_categorie_id: null, p_taux_tva: null, p_encaissements_du_jour: s.encaissements_du_jour, p_ecritures: null,
    })
    return error ? refusDuGesteDeCaisse(error) : null
  }

  async function appelerEnregistrerLeMois(operations: Record<string, unknown>[]): Promise<string | null> {
    const { error } = await supabase.rpc('enregistrer_operations_de_caisse', { p_dossier_id: dossierId, p_operations: operations })
    return error ? refusDuGesteDeCaisse(error) : null
  }

  async function appelerRetirer(operationId: string): Promise<string | null> {
    const { error } = await supabase.rpc('retirer_operation_caisse', { p_dossier_id: dossierId, p_operation_id: operationId })
    return error ? refusDuGesteDeCaisse(error) : null
  }

  function remettreLeFormulaire() {
    // Un jour proposé le reste (il suivra le jour de Paris) ; un jour choisi, ou celui d'une correction, se garde.
    setFormulaire((f) => ({ ...FORMULAIRE_VIDE, genre: f.genre, date: f.date }))
    setRemplace(null)
  }

  async function enregistrer() {
    if (ecritureEnCours.current || !entiere || verdict === null || verdict.etat !== 'permis') return
    const s = verdict.saisie
    const ancienne = remplace == null ? null : entiere.operations.lignes.find((o) => o.id === remplace) ?? null
    if (remplace != null && ancienne == null) return
    const question = ancienne == null ? confirmationDeLaSaisie(s, verdict.soldeApres) : confirmationDeLaCorrection(ancienne, s, verdict.soldeApres)
    if (!window.confirm(question)) return
    const cible = remplace
    // Ce qui part, tel que le geste coupé le relira : un verdict permis a toujours un genre (jamais « nul »).
    const envoyee = { genre: s.genre ?? '', date: s.date, montant: s.montant }
    await agir(
      () => (cible == null ? appelerEnregistrer(s) : appelerRemplacer(cible, s)),
      `${cible == null ? 'Enregistré' : 'Corrigé'} : ${nomPourLeClient({ genre: s.genre as OperationDuClient['genre'], date: s.date ?? '', montant: s.montant ?? 0 }, 'un')}.`,
      cible == null ? 'Ta saisie n’a pas été enregistrée' : 'Ta correction n’a pas été enregistrée',
      remettreLeFormulaire,
      cible == null ? { geste: 'saisie', operations: [envoyee] } : { geste: 'correction', remplace: cible, operation: envoyee },
    )
  }

  // Le mois, rejugé au clic sur les lignes telles qu'elles sont : rien ne part sans un verdict permis, ni sans la confirmation.
  async function enregistrerLeMois() {
    if (ecritureEnCours.current || !entiere || !gestes || dossier === null) return
    const v = verdictDuMoisDuClient(lignesDuMois, annee, entiere.jours.lignes, dossier)
    if (v.etat !== 'permis') return
    if (!window.confirm(confirmationDuMois(v.resume))) return
    const n = v.operations.length
    await agir(
      () => appelerEnregistrerLeMois(v.operations),
      `${forme(n, 'Enregistrée', 'Enregistrées')} : ${accorder(n, 'opération')}.`,
      'Ton mois n’a pas été enregistré (rien n’est écrit : tout part ensemble, ou rien)',
      () => setLignesDuMois(MOIS_VIDE()),
      { geste: 'saisie', operations: v.operations.map((o) => ({ genre: String(o.genre), date: o.date as string, montant: o.montant as number })) },
    )
  }

  function champDuMois(i: number, cle: keyof FormulaireDuClient, valeur: string) {
    setLignesDuMois((lignes) => lignes.map((l, j) => (j === i ? { ...l, [cle]: valeur } : l)))
  }

  async function retirer(o: OperationDuClient) {
    if (ecritureEnCours.current || !rejouee?.etat) return
    if (!window.confirm(confirmationDuRetrait(o, rejouee.etat))) return
    await agir(
      () => appelerRetirer(o.id),
      `Retiré : ${nomPourLeClient(o)}.`,
      'Ta saisie n’a pas été retirée',
      () => { if (remplace === o.id) remettreLeFormulaire() },
      { geste: 'retrait', operationId: o.id },
    )
  }

  function preparerLaCorrection(o: OperationDuClient) {
    if (ecritureEnCours.current) return
    setRemplace(o.id)
    setMessage(null)
    setJourDuPraticien(true)
    setFormulaire({
      genre: o.genre === 'apport' || o.genre === 'prelevement' ? o.genre : 'recette',
      date: o.date,
      montant: String(o.montant).replace('.', ','),
    })
  }

  // ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const anneesOffertes = (() => {
    const lues = lue?.etat === 'lue' ? lue.operations.lignes.map((o) => Number(o.date.slice(0, 4))) : []
    const premiere = Math.min(anneeEnCours - 1, annee, ...lues)
    return Array.from({ length: anneeEnCours - premiere + 1 }, (_, i) => anneeEnCours - i)
  })()
  const changerDAnnee = (a: number) => {
    setAnneeChoisie(a); setMois(null); setRemplace(null); setFormulaire(FORMULAIRE_VIDE); setJourDuPraticien(false); setLignesDuMois(MOIS_VIDE())
    setMessage(null)
  }
  // CLI6-Q1 (B) : l'année en cours gardée ; sans aucune opération (lues en entier), elle le dit et mène à l'année d'avant.
  const operationsEntieres = entiere ? entiere.operations.lignes : null
  const porte = (a: number) => operationsEntieres !== null && operationsEntieres.some((o) => o.date.startsWith(`${a}-`))
  const retourVers = operationsEntieres === null ? null
    : anneeVersLaquelleRevenir({ annee, anneeEnCours, vide: !porte(annee), anneePrecedentePorteDesDonnees: porte(annee - 1) })
  const moisAffiche = mois ?? (annee === anneeEnCours ? Number(aujourdhui.slice(5, 7)) : 12)
  // Revenir au mois en cours repropose aujourd'hui, si le jour est vide et qu'aucune correction n'est en cours ; un jour proposé
  // ne suit pas un autre mois (il n'y propose rien), un jour choisi par le praticien reste le sien.
  const changerDeMois = (m: number) => {
    setMois(m)
    if (remplace == null && formulaireVu.date === '') setJourDuPraticien(false)
  }
  const allerALaSaisie = () => {
    formulaireDuJour.current?.scrollIntoView?.({ block: 'start' })
    document.getElementById('caisse-montant')?.focus({ preventScroll: true })
  }
  const prefixeDuMois = `${annee}-${String(moisAffiche).padStart(2, '0')}`
  const finDuMois = `${prefixeDuMois}-31`

  // L'issue du dernier geste, sous son genre, dite dans chacun des trois états de la lecture qui le suit.
  const issueDuGeste = message && (
    <p ref={issueALaVue} className={message.genre === 'erreur' ? 'error-text' : 'muted'} role={message.genre === 'erreur' ? 'alert' : 'status'} data-focus-apres-geste="">
      {message.texte}
    </p>
  )

  return (
    <div ref={conteneurDuFocus}>
      <div className="topbar"><h1>Ma caisse</h1></div>
      <p className="muted" style={{ marginTop: 0 }}>
        Tes espèces, jour par jour : ce que tu saisis ici, ton cabinet le retrouve dans ta caisse.
        {' '}{RAPPEL_DU_BROUILLARD}
      </p>

      <div className="field-row" style={{ marginBottom: 12 }}>
        <div className="field">
          <label htmlFor="caisse-annee">Année</label>
          <select
            id="caisse-annee"
            value={String(annee)}
            disabled={enCours}
            onChange={(e) => changerDAnnee(Number(e.target.value))}
          >
            {anneesOffertes.map((a) => <option key={a} value={String(a)}>{a}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="caisse-mois">Mois</label>
          <select id="caisse-mois" value={String(moisAffiche)} onChange={(e) => changerDeMois(Number(e.target.value))}>
            {MOIS_DE_L_ANNEE.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
          </select>
        </div>
      </div>

      {retourVers !== null && (
        <RienEncoreCetteAnnee annee={annee} vers={retourVers} aller={changerDAnnee} desactive={enCours} />
      )}

      {lue === null ? (
        <p className="muted">Chargement…</p>
      ) : lue.etat === 'echec' ? (
        <>
          <p className="error-text" title={scinderLeMotif(lue.motif).technique ?? undefined}>Ta caisse ne s’affiche pas : {scinderLeMotif(lue.motif).phrase}. Sans elle, rien ne t’est montré ni proposé. Relis ta caisse ; si elle ne s’affiche toujours pas, recharge la page.</p>
          {/* Relire sans recharger (relecture adverse du 12/12/2026) : recharger perdait les lignes du mois tapées, et le message
              du geste qui vient d'échouer — une connexion coupée rate aussi la relecture qui le suit — restait dit ici ; celui
              d'un geste réussi aussi, sous son genre (il se disait en rouge, comme une erreur). */}
          {issueDuGeste}
          <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={() => { void relire() }}>
            Relire ma caisse
          </button>
        </>
      ) : lue.etat === 'sans_caisse' ? (
        <>
          <p className="muted">
            Ton cabinet n’a pas ouvert « Ma caisse » dans ton espace pour cette société : demande-lui de l’ouvrir.
          </p>
          {/* La case retirée pendant un geste : la relecture rend « sans caisse », et l'issue du geste reste dite. */}
          {issueDuGeste}
        </>
      ) : (
        <>
          <BandeauLecturePartielle
            quoi="Tes opérations de caisse" accord="lues" motif={lue.operations.motif} technique={false}
            consequence="Ta caisse ne s’affiche pas, et rien ne t’est proposé : une opération manquante fausserait ton solde. Recharge la page."
          />
          <BandeauLecturePartielle
            quoi="Les jours de ta caisse" accord="lus" motif={lue.jours.motif} technique={false}
            consequence="Ta caisse ne s’affiche pas, et rien ne t’est proposé : un jour manquant fausserait ton solde. Recharge la page."
          />
          {entiere && rejouee && rejouee.etat === null && (
            <p className="error-text">
              Ta caisse ne se recompose pas sur ce qui a été lu ({rejouee.motif}) : rien ne t’est proposé. Recharge la page ; si
              cela dure, dis-le à ton cabinet.
            </p>
          )}
          {gestes && entiere && (
            <p className="caisse-acces-saisie">
              <button type="button" className="btn btn-primary btn-sm" disabled={enCours} onClick={allerALaSaisie}>
                Saisir dans ta caisse
              </button>
            </p>
          )}
          {entiere && (
            <Caisse
              lecture={entiere}
              annee={annee}
              anneeEnCours={anneeEnCours}
              aujourdhui={aujourdhui}
              prefixeDuMois={prefixeDuMois}
              finDuMois={finDuMois}
              moisAffiche={moisAffiche}
              moi={moi}
              gestes={gestes}
              enCours={enCours}
              raisonFermee={ouverture && !ouverture.ouverte ? ouverture.raison : null}
              nonRecomposee={rejouee !== null && rejouee.etat === null}
              etatRejoue={rejouee?.etat ?? null}
              figee={figee === true}
              dossierRejoue={dossier}
              onCorriger={preparerLaCorrection}
              onRetirer={retirer}
              depots={depotsLus}
            />
          )}
          {issueDuGeste}
          {gestes && entiere && (
            <div className="card" style={{ marginTop: 16 }} ref={formulaireDuJour}>
              <h3 style={{ marginTop: 0 }}>{remplace == null ? 'Saisir dans ta caisse' : 'Corriger ta saisie'}</h3>
              {remplace != null && (
                <p className="muted" style={{ marginTop: 0 }}>
                  Tu corriges {nomPourLeClient(entiere.operations.lignes.find((o) => o.id === remplace) ?? { genre: formulaire.genre, date: formulaire.date, montant: 0 })} :
                  l’ancienne restera dans l’historique de ta caisse, retirée.
                </p>
              )}
              <div className="field-row aligne-bas">
                <div className="field">
                  <label htmlFor="caisse-genre">Quoi</label>
                  <select
                    id="caisse-genre"
                    value={formulaire.genre}
                    disabled={enCours}
                    onChange={(e) => setFormulaire((f) => ({ ...f, genre: e.target.value as GenreDuClient }))}
                  >
                    {GENRES_DU_CLIENT.map((g) => <option key={g.genre} value={g.genre}>{g.libelle}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="caisse-date">Jour</label>
                  <input
                    id="caisse-date"
                    type="date"
                    value={formulaireVu.date}
                    min={`${annee}-01-01`}
                    max={annee === anneeEnCours ? aujourdhui : `${annee}-12-31`}
                    disabled={enCours}
                    onChange={(e) => { setJourDuPraticien(true); setFormulaire((f) => ({ ...f, date: e.target.value })) }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="caisse-montant">Montant (€)</label>
                  <ChampNombre
                    id="caisse-montant"
                    regles={REGLES_DU_MONTANT_DE_CAISSE}
                    value={formulaire.montant}
                    placeholder="125,50"
                    disabled={enCours}
                    onChange={(e) => setFormulaire((f) => ({ ...f, montant: e.target.value }))}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={enCours || verdict?.etat !== 'permis'}
                  onClick={() => { void enregistrer() }}
                >
                  {remplace == null ? 'Enregistrer' : 'Remplacer'}
                </button>
                {remplace != null && (
                  <button type="button" className="btn btn-outline" disabled={enCours} onClick={remettreLeFormulaire}>
                    Annuler la correction
                  </button>
                )}
              </div>
              {formulaire.genre === 'recette' && (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Le total des espèces reçues ce jour-là, sans les espèces de tes factures que ta caisse compte déjà.
                </p>
              )}
              {(verdict?.etat === 'refuse' || verdict?.etat === 'illisible') && (
                <p className="error-text" role="alert">{verdict.message}</p>
              )}
            </div>
          )}
          {gestes && entiere && (
            <div className="card" style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                {/* Le titre ne redit pas son bouton (« Saisir un mois… », juste à côté) : il dit ce que la carte permet. */}
                <h3 style={{ margin: 0 }}>Plusieurs jours d’un coup</h3>
                <button type="button" className="btn btn-outline btn-sm" aria-expanded={moisOuvert} onClick={() => setMoisOuvert((o) => !o)}>
                  {moisOuvert ? 'Replier' : 'Saisir un mois…'}
                </button>
              </div>
              {moisOuvert && (
                <>
                  <p className="muted" style={{ margin: '8px 0' }}>
                    Depuis ton cahier de recettes : tout part ensemble, ou rien. Si une ligne est refusée, aucune
                    n’est enregistrée, et le refus dit son numéro et son jour.
                  </p>
                  <div className="tableau-adaptable">
                    <table className="table-formulaire table-empilable">
                      <thead><tr><th>N°</th><th>Quoi</th><th>Jour</th><th>Montant (€)</th><th></th></tr></thead>
                      <tbody>
                        {lignesDuMois.map((l, i) => (
                          <tr key={i}>
                            {/* Le rang que le refus nomme (« Opération n° 2, du … ») : repliée en fiche, la ligne ne le montrait nulle part. */}
                            <td data-libelle="Opération n°">{i + 1}</td>
                            {/* Sous son libellé, à toute la largeur de la fiche : à côté, à 62 %, « Recettes en espèces du jour » se coupait. */}
                            <td data-libelle="Quoi" className="champ-sous-son-libelle">
                              <select
                                aria-label={`Quoi, ligne ${i + 1}`} value={l.genre} disabled={enCours}
                                onChange={(e) => champDuMois(i, 'genre', e.target.value)}
                              >
                                {GENRES_DU_CLIENT.map((g) => <option key={g.genre} value={g.genre}>{g.libelle}</option>)}
                              </select>
                            </td>
                            <td data-libelle="Jour">
                              <input
                                aria-label={`Jour, ligne ${i + 1}`} type="date" value={l.date} disabled={enCours}
                                min={`${annee}-01-01`} max={annee === anneeEnCours ? aujourdhui : `${annee}-12-31`}
                                onChange={(e) => champDuMois(i, 'date', e.target.value)}
                              />
                            </td>
                            <td data-libelle="Montant (€)">
                              <ChampNombre
                                aria-label={`Montant, ligne ${i + 1}`} regles={REGLES_DU_MONTANT_DE_CAISSE} placeholder="125,50"
                                value={l.montant} disabled={enCours} onChange={(e) => champDuMois(i, 'montant', e.target.value)}
                              />
                            </td>
                            <td className="td-boutons">
                              <button
                                type="button" className="btn btn-outline btn-sm" disabled={enCours || lignesDuMois.length === 1}
                                onClick={() => setLignesDuMois((lignes) => lignes.filter((_, j) => j !== i))}
                              >
                                Retirer la ligne
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(verdictMois?.etat === 'refuse' || verdictMois?.etat === 'illisible') && (
                    <p className="error-text" role="alert">{verdictMois.message}</p>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button
                      type="button" className="btn btn-outline btn-sm" disabled={enCours}
                      onClick={() => setLignesDuMois((lignes) => [...lignes, { ...FORMULAIRE_VIDE, genre: lignes.at(-1)?.genre ?? 'recette', date: lignes.at(-1)?.date ?? '' }])}
                    >
                      Ajouter une ligne
                    </button>
                    <button
                      type="button" className="btn btn-primary btn-sm"
                      disabled={enCours || verdictMois?.etat !== 'permis'}
                      onClick={() => { void enregistrerLeMois() }}
                    >
                      {`Enregistrer le mois (${accorder(operationsDuMois, 'opération')})`}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

interface ProprietesCaisse {
  lecture: Extract<LectureDeLaCaisseDuClient, { etat: 'lue' }>
  annee: number
  anneeEnCours: number
  aujourdhui: string
  prefixeDuMois: string
  finDuMois: string
  moisAffiche: number
  moi: string
  gestes: boolean
  enCours: boolean
  raisonFermee: string | null
  figee: boolean
  /** La caisse ne se recompose pas sur ce qui a été lu (RACLI-Q2 (A)) : le solde reste, la phrase le dit. */
  nonRecomposee: boolean
  /** La caisse rejouée et confrontée au solde de la base ; nulle quand elle ne se recompose pas. */
  etatRejoue: NonNullable<ReturnType<typeof caisseRejouee>['etat']> | null
  dossierRejoue: ReturnType<typeof dossierDuClient> | null
  onCorriger: (o: OperationDuClient) => void
  onRetirer: (o: OperationDuClient) => void
  /** Le jour de dépôt des pièces que les paiements citent, lu ; nul tant qu'il ne l'est pas. */
  depots: ReadonlyMap<string, string> | null
}

// La caisse lue en entier : le solde, le mois jour par jour, ce qui a été retiré ; et les gestes sur ce que le praticien a saisi.
function Caisse(p: ProprietesCaisse) {
  const jours = p.lecture.jours.lignes
  const operations = p.lecture.operations.lignes
  const duMois = joursDuMois(jours, operations, p.prefixeDuMois)
  const retirees = retireesDuMois(operations, p.prefixeDuMois)
  const veilleDuMois = soldeDeLaVeilleDuMois(p.etatRejoue, jours, p.prefixeDuMois)
  const jourDuSolde = p.annee === p.anneeEnCours ? p.aujourdhui : `${p.annee}-12-31`
  const nomDuMois = `${MOIS_DE_L_ANNEE[p.moisAffiche - 1]} ${p.annee}`
  // « d’août », « d’avril », « d’octobre » : la préposition élidée devant une voyelle (« à la fin de août » se lisait à 390 px).
  const deMois = /^[aeiou]/.test(nomDuMois) ? `d’${nomDuMois}` : `de ${nomDuMois}`

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Ta caisse</h3>
        <p style={{ margin: 0 }}>
          Au {jourDit(jourDuSolde)} : <strong>{euros(soldeLuAu(jours, jourDuSolde))}</strong>
          {' '}· à la fin {deMois} : {euros(soldeLuAu(jours, p.finDuMois))}
        </p>
        {p.nonRecomposee && <p className="muted" data-testid="solde-non-explique" style={{ marginBottom: 0 }}>{SOLDE_NON_EXPLIQUE}</p>}
        {p.raisonFermee && <p className="muted" style={{ marginBottom: 0 }}>{p.raisonFermee}</p>}
        {p.figee && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Ton cabinet a validé tes comptes de {p.annee} : ta caisse de cette année ne change plus.
          </p>
        )}
      </div>

      <h3>{nomDuMois.charAt(0).toUpperCase() + nomDuMois.slice(1)}</h3>
      {veilleDuMois && (
        <p data-testid="caisse-veille-du-mois" style={{ marginTop: 0 }}>
          Caisse au soir du {jourDit(veilleDuMois.veille)} : <strong>{euros(veilleDuMois.centimes)}</strong>
        </p>
      )}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {duMois.length === 0 ? (
          <div className="empty-state">Ta caisse n’a bougé aucun jour {deMois}.</div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte">
              <thead><tr><th>Jour</th><th>Quoi</th><th>Montant</th><th>Caisse le soir</th><th>Actions</th></tr></thead>
              <tbody>
                {duMois.flatMap((j) => j.lignes.map((l, i) => {
                  const derniere = i === j.lignes.length - 1
                  const o = l.nature === 'operation' ? l.operation : null
                  const refusDuRetrait = o && p.gestes && p.dossierRejoue && corrigeableParLeClient(o, p.moi) && !j.fige
                    ? refusDuRetraitDuClient(o.id, p.dossierRejoue) : null
                  return (
                    <tr key={`${j.jour}-${o?.id ?? `${l.nature}-${i}`}`}>
                      <td data-libelle="Jour">{jourDit(j.jour)}</td>
                      <td data-libelle="Quoi">
                        {/* Un seul bloc : la fiche du téléphone fait de la cellule une rangée libellé / valeur, et le genre et son
                            auteur s'y écartaient en deux colonnes (vu au parcours du client, 04/12/2026). */}
                        <span>
                          {o ? genreDit(o, p.depots) : libelleDeLaLigne(l as Exclude<typeof l, { nature: 'operation' }>, j.jour)}
                          {o && <span className="muted"> · {auteurPourLeClient(o, p.moi)}</span>}
                        </span>
                      </td>
                      <td data-libelle="Montant" style={{ whiteSpace: 'nowrap' }}>{euros(l.centimes)}</td>
                      <td data-libelle="Caisse le soir" style={{ whiteSpace: 'nowrap' }}>{derniere ? euros(j.solde) : ''}</td>
                      <td className="td-boutons">
                        {o && p.gestes && corrigeableParLeClient(o, p.moi) && !j.fige && (
                          <>
                            <button type="button" className="btn btn-outline btn-sm" disabled={p.enCours} onClick={() => p.onCorriger(o)}>
                              Corriger
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={p.enCours || refusDuRetrait !== null}
                              title={refusDuRetrait ?? undefined}
                              onClick={() => { void p.onRetirer(o) }}
                            >
                              Retirer
                            </button>
                          </>
                        )}
                        {refusDuRetrait && <span className="error-text" style={{ display: 'block' }}>{refusDuRetrait}</span>}
                      </td>
                    </tr>
                  )
                }))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {retirees.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary>Retirées ou remplacées en {nomDuMois} ({retirees.length})</summary>
          <ul>
            {retirees.map((o) => (
              <li key={o.id}>
                {nomPourLeClient(o).replace(/^./, (c) => c.toUpperCase())}, {auteurPourLeClient(o, p.moi)} : {devenirDeLaRetiree(o, operations)}.
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
