import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { supabase } from '../../lib/supabase'
import { aujourdHuiAParis, dateRelative, formatDate } from '../../lib/format'
import { donneesDeLaFacture, refusDuCii, type LigneCii, type OrigineCii } from '../../lib/factureCii'
import { acompteSansLecture, lireLAcompteDeLaFacture } from '../../lib/acompteDeLaFactureLecture'
import {
  ACOMPTE_A_LIRE_AVANT_LA_TRANSMISSION, acompteIllisibleAvantLaTransmission, type LectureAcompte,
} from '../../lib/acompteDeLaFactureVue'
import { appelerPlateforme, lireConnexionPlateforme, type ConnexionPlateformeVue } from '../../lib/receptionPlateforme'
import { lireTout, type LectureComplete } from '../../lib/lectureComplete'
import { extraireErreurFonction } from '../../lib/invokeErreur'
import { messageErreur } from '../../lib/messageErreur'
import { COUPURE_D_UNE_LECTURE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { motifDeLaLecture, motifSelonLEspace } from '../../lib/motifAuClient'
import { REMISES_DES_LIGNES_PREVUES, REMISE_NON_LUE, remiseNonRendue } from '../../lib/remiseParLigne'
import { badgeClasseStatutSuperpdp, libelleStatutSuperpdp } from '../../lib/superpdpStatuts'
import {
  ETATS_TRANSMISSION, REGLE_AVOIR_INTERNE, STATUTS_ANNULATION_PLATEFORME, STATUTS_ANNULATION_SUPERPDP, abandonnable, deposeeSansSuivi,
  annuleeSurSaPlateforme, detailDeLaTransmission, estActive, libelleCanal, transmissionsDe,
} from '../../lib/transmissionsFactures'
import { CONSEQUENCE_ANNULATION, libelleStatutLu, statutsDeLaFacture, type StatutLu } from '../../lib/statutsLus'
import type { ArticleExoneration, FactureEmise, FactureSuperpdpEvent, StatutTva, TransmissionFacture } from '../../lib/types'
import { pourLEspace, pourLEspaceSiTexte } from '../../lib/espaceVentes'
import {
  ACCES_SANS_OBJET, PAR_LE_CLIENT, TITRES_PAR_LE_CLIENT, estLeClient, type AccesDuDossier,
} from '../../lib/auteursVentes'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'

// Ce que la fenêtre lit d'un statut lu sur la plateforme du client : de quoi dire un refus, et où.
type StatutAnnulant = Pick<StatutLu, 'id' | 'facture_id' | 'code' | 'hote' | 'emis_le' | 'lu_le'>

// Qui transmet : le cabinet, ou le client « Ventes » (espace client, étape P4a) — les mêmes fonctions, qui l'acceptent
// depuis P3 ; le client ne RELIE pas de plateforme d'ici (c'est son cabinet), et les mots sont ceux de son espace. Le
// cabinet reçoit de l'onglet les ACCÈS du dossier (étape P4c) pour dire « par le client » d'une transmission que le
// client a déposée ; le client n'en lit aucun, et rien ne s'y dit.
type QuiTransmet = { espace: 'cabinet'; acces: AccesDuDossier } | { espace: 'client' }

type Props = QuiTransmet & {
  dossierId: string
  facture: FactureEmise
  // Le statut de TVA du dossier aujourd'hui : une facture d'avant A7a ne le fige pas, et les fonctions qui la transmettent le
  // relisent ; une facture figée (`mentions_figees`) transmet le sien, et ses refus disent, sous leur cause, ce qu'elle a figé
  // et le remède qui vaut pour elle (cii#1, jourb-14#1, jourb-16#1, jourb-16#2).
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
  numeroTvaAttribue: boolean
  onClose: () => void
  // La liste des factures se relit : l'état de leurs transmissions, et le numéro qu'a rendu Super PDP.
  onUpdated: () => void
}

// Ce qu'une lecture qui lève rend à la fenêtre : un manque, au motif de `lireTout` (une coupure dite comme une lecture à refaire).
function lectureLevee<T>(erreur: unknown): LectureComplete<T> {
  return {
    lignes: [], complete: false,
    motif: `lecture interrompue : ${estUneCoupureDuReseau(erreur) ? COUPURE_D_UNE_LECTURE : messageErreur(erreur, 'erreur inconnue')}`,
  }
}

const COLONNES_TRANSMISSION = 'id, dossier_id, facture_id, canal, hote, flux_id, sha256, etat, detail, cree_par, cree_le, maj_le'

// LA TRANSMISSION D'UNE FACTURE VALIDÉE (ligne 28.5, étape c4) : par la plateforme agréée du client, que la connexion
// de l'onglet Justificatifs désigne (plateforme-agreee, « déposer » puis « suivre »), ou par Super PDP (superpdp-emit,
// « envoyer » puis « actualiser »). Les deux transmettent le même fichier, le CII que l'application écrit, et chacune
// RÉSERVE sa transmission avant de partir : la base n'en admet qu'une active par facture, tous canaux confondus.
//
// CE QUI L'EMPÊCHE DE PARTIR SE DIT AVANT LE CLIC, avec le jugement même des fonctions (`refusEmission`, sur la facture
// assemblée par `donneesDeLaFacture`) ; elles le refont de leur côté, sur la facture relue en base. Et rien n'est
// proposé tant qu'on ne SAIT pas si elle est déjà partie : ses transmissions lues en entier, sinon aucun bouton.
export default function TransmissionFactureModal(props: Props) {
  const { dossierId, espace, facture, statutTva, articleExoneration, numeroTvaAttribue, onClose, onUpdated } = props
  const acces = props.espace === 'cabinet' ? props.acces : ACCES_SANS_OBJET
  const dire = (texte: string) => pourLEspace(espace, texte)
  const [lignes, setLignes] = useState<LigneCii[] | null>(null)
  // Pour un avoir : la facture qu'il corrige, dont il transmet le numéro et la date. `undefined` tant qu'elle n'est pas lue ;
  // nulle pour une facture, et pour un avoir qui n'en cite aucune — `refusEmission` le dit alors.
  const [origine, setOrigine] = useState<OrigineCii | null | undefined>(
    facture.type === 'avoir' && facture.facture_origine_id ? undefined : null,
  )
  // Pour un avoir : la facture qu'il corrige a-t-elle été rejetée par une plateforme, ou refusée par l'acheteur ? Il est
  // alors interne, et ne se transmet pas. `undefined` tant qu'on ne le sait pas.
  const [avoirInterne, setAvoirInterne] = useState<boolean | undefined>(
    facture.type === 'avoir' && facture.facture_origine_id ? undefined : false,
  )
  const [transmissions, setTransmissions] = useState<TransmissionFacture[] | null>(null)
  // L'instant de leur lecture : l'abandon se juge sur lui, la liste qu'on voit étant celle de cet instant.
  const [luesA, setLuesA] = useState(0)
  const [lignesOuOrigineIllisibles, setLectureRatee] = useState<string | null>(null)
  const [transmissionsIllisibles, setTransmissionsIllisibles] = useState<string | null>(null)
  const lectureRatee = lignesOuOrigineIllisibles ?? transmissionsIllisibles
  // `undefined` : pas encore lue ; `null` : aucune plateforme reliée au dossier.
  const [connexion, setConnexion] = useState<ConnexionPlateformeVue | null | undefined>(undefined)
  const [connexionErreur, setConnexionErreur] = useState<string | null>(null)
  const [superpdp, setSuperpdp] = useState<boolean | undefined>(undefined)
  const [superpdpErreur, setSuperpdpErreur] = useState<string | null>(null)
  const [evenements, setEvenements] = useState<FactureSuperpdpEvent[] | null>(null)
  const [evenementsErreur, setEvenementsErreur] = useState<string | null>(null)
  // Les statuts de la facture lus sur la plateforme du client (étape d7) : refusée (210) ou rejetée (213) là-bas, elle
  // ne part pas — la base refuserait sa réservation. `null` tant qu'ils ne sont pas lus en entier.
  const [statuts, setStatuts] = useState<StatutAnnulant[] | null>(null)
  const [statutsErreur, setStatutsErreur] = useState<string | null>(null)
  // L'acompte d'un devis (étape P5b4b, derrière `ACOMPTES_PREVUS`) : la marque, les reprises et ce qu'elles citent, lus pour
  // CETTE facture (lib/acompteDeLaFactureLecture.ts) ; le drapeau baissé, sans lecture, `SANS_ACOMPTE_CII` comme hier.
  const [acompteLu, setAcompteLu] = useState<LectureAcompte | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: enCours != null,
    saisieModifiee: null,
  })
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // Seule la dernière lecture partie de chaque groupe écrit : une relecture plus ancienne, revenue après, ne remplace rien
  // (lib/derniereLecture.ts) ; un compteur par groupe, que les autres ne périment pas.
  const commencerLectureDesTransmissions = useDerniereLecture()
  // Ses transmissions, lues EN ENTIER : une liste tronquée ne dirait pas si la facture est déjà partie.
  // Une lecture qui LÈVE (le constructeur rejette, la connexion coupée) est un manque comme une autre (relecture adverse du
  // 12/12/2026) : elle laissait la liste d'AVANT le geste — celle d'avant un dépôt parti sans réponse, sans sa réservation —, et
  // « Déposer » s'offrait de nouveau sur elle ; la phrase de l'issue inconnue cédait la place à celle de la lecture.
  async function lireTransmissions() {
    const courante = commencerLectureDesTransmissions()
    const lecture = await lireTout<TransmissionFacture>((debut, fin) =>
      supabase.from('transmissions_factures').select(COLONNES_TRANSMISSION, { count: 'exact' })
        .eq('facture_id', facture.id).order('cree_le').order('id').range(debut, fin),
    ).catch((erreur: unknown) => lectureLevee<TransmissionFacture>(erreur))
    if (!courante()) return
    setTransmissions(lecture.complete ? lecture.lignes : null)
    setLuesA(Date.now())
    // Un état à lui (PRAT3-Q1, 02/12/2026) : partagé avec les lignes et la facture corrigée, une lecture des transmissions
    // revenue après effaçait leur refus, et la fenêtre se taisait. La phrase d'abord, le motif de `lireTout` entre parenthèses.
    setTransmissionsIllisibles(lecture.complete ? null : `Les transmissions de la facture n’ont pas pu être lues en entier (${lecture.motif})`)
  }

  const commencerLectureDesEvenements = useDerniereLecture()
  async function lireEvenements() {
    const courante = commencerLectureDesEvenements()
    const { data, error } = await supabase.from('facture_superpdp_events').select('*')
      .eq('facture_id', facture.id).order('occurred_at', { ascending: true })
    if (!courante()) return
    setEvenementsErreur(error ? motifDeLaLecture("L'historique de Super PDP n'a pas pu être lu", error) : null)
    setEvenements(error ? null : (data ?? []) as FactureSuperpdpEvent[])
  }

  const commencerLectureDesStatuts = useDerniereLecture()
  // Les statuts de la facture lus sur la plateforme du client, EN ENTIER : un refus qu'on ne verrait pas laisserait
  // proposer un envoi que la base refuserait. Tri total.
  async function lireStatuts() {
    const courante = commencerLectureDesStatuts()
    const lecture = await lireTout<StatutAnnulant>((debut, fin) =>
      supabase.from('statuts_factures_recus').select('id, facture_id, code, hote, emis_le, lu_le', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('facture_id', facture.id).order('lu_le').order('id').range(debut, fin),
    ).catch((erreur: unknown) => lectureLevee<StatutAnnulant>(erreur))
    if (!courante()) return
    setStatuts(lecture.complete ? lecture.lignes : null)
    setStatutsErreur(lecture.complete ? null : lecture.motif ?? 'lecture incomplète')
  }

  const commencerLectureDeLOrigine = useDerniereLecture()
  // La facture que l'avoir corrige a-t-elle été rejetée (une transmission `rejete`), refusée chez Super PDP (210, 213),
  // ou refusée ou rejetée sur la plateforme du client (210, 213 lus, étape d7) ? Les mêmes questions que la base pose
  // avant toute transmission de l'avoir.
  async function lireAnnulationDeLOrigine(origineId: string) {
    const courante = commencerLectureDeLOrigine()
    const [rejets, refus, statutsLus] = await Promise.all([
      supabase.from('transmissions_factures').select('id', { count: 'exact', head: true })
        .eq('facture_id', origineId).eq('etat', 'rejete'),
      supabase.from('facture_superpdp_events').select('id', { count: 'exact', head: true })
        .eq('facture_id', origineId).in('status_code', [...STATUTS_ANNULATION_SUPERPDP]),
      supabase.from('statuts_factures_recus').select('id', { count: 'exact', head: true })
        .eq('facture_id', origineId).in('code', [...STATUTS_ANNULATION_PLATEFORME]),
    ])
    if (!courante()) return
    const erreur = rejets.error ?? refus.error ?? statutsLus.error
    if (erreur) setLectureRatee(motifDeLaLecture('Les transmissions de la facture corrigée n’ont pas pu être lues', erreur))
    else setAvoirInterne((rejets.count ?? 0) > 0 || (refus.count ?? 0) > 0 || (statutsLus.count ?? 0) > 0)
  }

  const commencerLectureDesCanaux = useDerniereLecture()
  async function lireCanaux() {
    const courante = commencerLectureDesCanaux()
    const [plateforme, statutSuperpdp] = await Promise.all([
      lireConnexionPlateforme(dossierId),
      supabase.functions.invoke<{ configured?: boolean }>('superpdp-credentials', { body: { dossierId, action: 'status' } }),
    ])
    if (!courante()) return
    setConnexion(plateforme.erreur === null ? plateforme.donnees.connexion : undefined)
    setConnexionErreur(plateforme.erreur)
    if (statutSuperpdp.error || !statutSuperpdp.data) {
      setSuperpdp(undefined)
      const motif = await extraireErreurFonction(statutSuperpdp.error, 'La configuration de Super PDP n’a pas pu être lue.')
      if (!courante()) return
      setSuperpdpErreur(motif)
    } else {
      setSuperpdp(statutSuperpdp.data.configured === true)
      setSuperpdpErreur(null)
    }
  }

  useEffect(() => {
    // La fenêtre est clée par facture ; le drapeau couvre sa fermeture pendant la lecture (audit des courses du 28/11/2026).
    let annule = false
    // La remise de chaque ligne (RL5 bis ; lib/remiseParLigne.ts), nommée `REMISES_DES_LIGNES_PREVUES` levé seulement : le
    // jugement d'avant le clic (`refusDuCii`) est celui des fonctions qui transmettent, qui la lisent sous leur constante
    // jumelle. Une ligne rendue sans elle ne se juge pas : l'en-tête, net, ne se retrouverait pas dans des lignes brutes.
    // Une liste que le drapeau compose n'est pas un littéral : le client ne type plus la ligne rendue (d'où la conversion plus
    // bas), mais la lecture reste UNE `.select`, comptée une fois par `lecturesPaginees.test.ts`.
    const colonnes = 'ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference'
      + (REMISES_DES_LIGNES_PREVUES ? ', remise_centimes, remise_motif' : '')
    supabase.from('facture_lignes').select(colonnes).eq('facture_id', facture.id).order('ordre')
      .then(({ data, error }) => {
        if (annule) return
        if (error) setLectureRatee(motifDeLaLecture('Les lignes de la facture n’ont pas pu être lues', error))
        else if (REMISES_DES_LIGNES_PREVUES && remiseNonRendue(data ?? [])) {
          setLectureRatee(motifDeLaLecture('Les lignes de la facture n’ont pas pu être lues', REMISE_NON_LUE))
        } else setLignes((data ?? []) as unknown as LigneCii[])
      })
    if (facture.type === 'avoir' && facture.facture_origine_id) {
      const origineId = facture.facture_origine_id
      supabase.from('factures_emises').select('numero, date_emission').eq('id', origineId).maybeSingle()
        .then(({ data, error }) => {
          if (annule) return
          if (error) setLectureRatee(motifDeLaLecture('La facture que l’avoir corrige n’a pas pu être lue', error))
          else setOrigine(data ? { numero: data.numero, date_emission: data.date_emission } : null)
        })
      lireAnnulationDeLOrigine(origineId)
    }
    lireTransmissions()
    lireStatuts()
    lireCanaux()
    // L'historique de Super PDP se lit toujours : la facture peut y être partie sans en porter le numéro, que sa
    // transmission a gardé si son écriture a échoué après l'envoi. Il ne s'affiche que pour une facture partie par lui.
    lireEvenements()
    return () => { annule = true }
  }, [facture.id])

  useEffect(() => {
    let annule = false
    lireLAcompteDeLaFacture({ id: facture.id, dossier_id: facture.dossier_id, type: facture.type, facture_origine_id: facture.facture_origine_id })
      .then((lu) => { if (!annule) setAcompteLu(lu) })
    return () => { annule = true }
  }, [facture.id, facture.dossier_id, facture.type, facture.facture_origine_id])
  const acompte = (acompteLu?.factureId === facture.id ? acompteLu : null) ?? acompteSansLecture(facture.id)

  // UN SEUL VERROU pour toutes les actions de la fenêtre, posé avant le `try` et relâché dans le `finally`, APRÈS la
  // relecture : un clic pendant qu'elle court repartirait d'un état qu'on n'a pas encore vu. Le doublon, ici, sort de
  // l'application : une facture transmise deux fois à une plateforme agréée ne se reprend pas.
  const appelEnCours = useRef(false)

  async function agir(action: string, appel: () => Promise<void>) {
    if (appelEnCours.current) return
    appelEnCours.current = true
    setEnCours(action)
    setErreur(null)
    setMessage(null)
    try {
      await appel()
    } catch (err) {
      setErreur(messageErreur(err, 'L’appel a échoué.'))
    } finally {
      setEnCours(null)
      appelEnCours.current = false
    }
  }

  const nature = facture.type === 'avoir' ? 'l’avoir' : 'la facture'
  const confirmer = (canal: string) => window.confirm(
    `Transmettre ${nature} ${facture.numero ?? ''} à ${facture.tiers_nom} par ${canal} ?\n\n`
    + 'Une facture transmise ne se reprend pas : seul un avoir la corrige.',
  )

  function deposer() {
    const c = connexion
    if (appelEnCours.current || !c || !confirmer(c.nom)) return
    agir('deposer', async () => {
      const r = await appelerPlateforme<{ transmission: TransmissionFacture }>(
        { action: 'deposer', dossierId, factureId: facture.id, version: c.version },
        'Le dépôt de la facture a échoué.',
      )
      if (r.erreur !== null) {
        setErreur(r.erreur)
        // La connexion a changé depuis l'ouverture : on relit celle d'aujourd'hui, et rien ne part sans un nouveau clic.
        if (r.drapeaux.perimee) await lireCanaux()
      } else {
        setMessage(`${ETATS_TRANSMISSION[r.donnees.transmission.etat].libelle} sur ${c.nom}.`)
      }
      // Dans tous les cas : un refus, une issue inconnue laissent aussi leur transmission.
      await lireTransmissions()
      onUpdated()
    })
  }

  function envoyerSuperPdp() {
    if (appelEnCours.current || !confirmer('Super PDP')) return
    agir('envoyer', async () => {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string; avertissement?: string }>('superpdp-emit', {
        body: { dossierId, factureId: facture.id, action: 'envoyer' },
      })
      if (data?.error || error) setErreur(data?.error ?? await extraireErreurFonction(error, 'L’envoi par Super PDP a échoué.'))
      // Partie, mais son numéro ou son premier statut pas encore notés : la fonction le dit, en succès (relecture adverse du 12/12/2026).
      else setMessage(typeof data?.avertissement === 'string' ? dire(`Envoyée par Super PDP. ${data.avertissement}`) : 'Envoyée par Super PDP.')
      await lireTransmissions()
      await lireEvenements()
      onUpdated()
    })
  }

  function suivre(t: TransmissionFacture) {
    agir(`suivre-${t.id}`, async () => {
      const r = await appelerPlateforme<{ transmission: TransmissionFacture; message?: string | null }>(
        { action: 'suivre', dossierId, transmissionId: t.id },
        'Le suivi de la facture a échoué.',
      )
      if (r.erreur !== null) setErreur(r.erreur)
      else setMessage(r.donnees.message ?? `${ETATS_TRANSMISSION[r.donnees.transmission.etat].libelle}.`)
      await lireTransmissions()
      onUpdated()
    })
  }

  // L'ABANDON D'UNE TRANSMISSION RESTÉE SANS ISSUE CONNUE (`abandonner_transmission`) : elle bloque tout nouvel envoi, et
  // seul le cabinet peut vérifier sur la plateforme que la facture n'y est pas. La confirmation dit quoi vérifier, et ce
  // que coûte une erreur : une facture reçue deux fois.
  function abandonner(t: TransmissionFacture) {
    if (appelEnCours.current) return
    // Seconde ceinture : le bouton n'est pas rendu sur une transmission que Super PDP a reçue (R2-abandon).
    if (deposeeSansSuivi(t, facture) !== null) return
    const ou = t.canal === 'superpdp'
      ? `sur Super PDP que ${nature} ${facture.numero ?? ''} n’y est pas (elle y porterait l’identifiant externe ${facture.id})`
      : `sur la plateforme (${t.hote}) que ${nature} ${facture.numero ?? ''} n’y est pas`
    if (!window.confirm(`Abandonner cette transmission ? ${espace === 'client' ? 'Vérifie' : 'Vérifiez'} d’abord ${ou}.\n\n`
      + 'Si elle y est et qu’elle repart, le client la recevra deux fois.')) return
    agir(`abandonner-${t.id}`, async () => {
      const { error } = await supabase.rpc('abandonner_transmission', { p_transmission_id: t.id })
      if (error) setErreur(messageErreur(error, 'La transmission n’a pas pu être abandonnée.'))
      else setMessage('Transmission abandonnée : la facture peut repartir.')
      await lireTransmissions()
      onUpdated()
    })
  }

  function actualiserSuperPdp() {
    agir('actualiser', async () => {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>('superpdp-emit', {
        body: { dossierId, factureId: facture.id, action: 'actualiser' },
      })
      if (data?.error || error) setErreur(data?.error ?? await extraireErreurFonction(error, 'Le statut de Super PDP n’a pas pu être relu.'))
      await lireEvenements()
      await lireTransmissions()
      onUpdated()
    })
  }

  const siennes = transmissions ? transmissionsDe(transmissions, facture.id) : null
  const active = siennes?.find(estActive) ?? null
  // Partie par Super PDP avant que chaque envoi laisse sa transmission : elle ne repart pas (les fonctions le refusent).
  const avantLesTransmissions = facture.superpdp_invoice_id != null && siennes != null && !siennes.some((t) => t.canal === 'superpdp')
  // Partie par Super PDP : par le numéro qu'elle porte, ou par celui que sa transmission a gardé si son écriture a
  // échoué après l'envoi — superpdp-emit le retrouve, et la suit de même.
  const chezSuperPdp = facture.superpdp_invoice_id != null || (siennes?.some((t) => t.canal === 'superpdp' && t.flux_id != null) ?? false)
  // L'acompte se juge comme le reste, aux mots du générateur : pas lu ou illisible, aucun jugement, donc aucun geste.
  // Le jour est celui de PARIS, comme dans les fonctions qui transmettent : le jour local d'un navigateur en retard sur
  // Paris dirait « pas encore arrivé » une facture validée du jour.
  const refus = lignes != null && origine !== undefined && acompte?.etat === 'lue'
    ? refusDuCii(donneesDeLaFacture(facture, lignes,
      { statut_tva: statutTva, article_exoneration: articleExoneration, numero_tva_attribue: numeroTvaAttribue }, origine,
      acompte.acompte, aujourdHuiAParis()))
    : null
  // Rejetée, elle ne repart pas : elle s'annule par un avoir interne (DGFiP, § 3.6.4). Refusée par l'acheteur chez Super
  // PDP, sa transmission reste acceptée — elle a été reçue —, et c'est l'historique qui le dit.
  const rejet = siennes?.find((t) => t.etat === 'rejete') ?? null
  const refuseeParLeClient = evenements?.some((e) => e.status_code === 'fr:210') ?? false
  // Refusée (210) ou rejetée (213) sur la plateforme du client — une facture qu'il a peut-être déposée lui-même, sans
  // transmission ici : la base refuserait sa réservation. La fenêtre en dit le refus le plus récent.
  const annuleeLa = statuts != null && annuleeSurSaPlateforme(statuts, facture.id)
  const refusLu = annuleeLa && statuts ? statutsDeLaFacture(statuts, facture.id)[0] ?? null : null
  const peutPartir = siennes != null && statuts != null && !annuleeLa && active == null && rejet == null
    && !avantLesTransmissions && avoirInterne === false && refus != null && refus.length === 0

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-transmission" style={{ width: 'min(640px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="fenetre-transmission" style={{ marginTop: 0 }}>Transmettre {nature} {facture.numero}</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          {espace === 'client'
            ? `À ${facture.tiers_nom}, par une plateforme agréée : la tienne, ou Super PDP, que tu relies dans « Tes plateformes ».`
            : `À ${facture.tiers_nom}, par une plateforme agréée : celle du client, que l’onglet Justificatifs relie au dossier, ou Super PDP.`}
          {' '}Une facture transmise ne se reprend pas : seul un avoir la corrige.
        </p>

        {lectureRatee ? (
          // La phrase d'abord, le message de la base entre parenthèses au cabinet, en infobulle au client (PRAT3-Q1, PRAT-Q1).
          <p className="error-text" title={motifSelonLEspace(espace, lectureRatee).infobulle}>
            {dire(motifSelonLEspace(espace, lectureRatee).texte)} On ne sait donc pas si elle est déjà partie : rien n’est proposé. {dire('Rouvrez cette fenêtre.')}
          </p>
        ) : statutsErreur ? (() => {
          // Le motif de la lecture au cabinet, entre parenthèses ; au client, en infobulle (PRAT-Q1) — il le lisait dans la phrase
          // (relecture adverse du 12/12/2026).
          const dit = motifSelonLEspace(espace,
            `${dire('Les statuts de la facture lus sur la plateforme du client')} n’ont pas pu être lus en entier (${statutsErreur})`)
          return (
            <p className="error-text" title={dit.infobulle}>
              {dit.texte} On ne sait donc pas si l’acheteur l’a refusée : rien n’est proposé. {dire('Rouvrez cette fenêtre.')}
            </p>
          )
        })() : siennes == null || statuts == null ? (
          <p className="muted">Chargement…</p>
        ) : (
          <>
            {active && (() => {
              // Partie chez Super PDP sous un numéro que la facture porte, sans que sa transmission l'ait enregistré (R2-abandon) :
              // son issue est connue, et « Actualiser » la reprend ; elle ne s'abandonne pas.
              const numeroRecu = deposeeSansSuivi(active, facture)
              return (
                <p>
                  <span className={`badge ${ETATS_TRANSMISSION[active.etat].badge}`}>{ETATS_TRANSMISSION[active.etat].libelle}</span>{' '}
                  par {dire(libelleCanal(active))}.{' '}
                  {numeroRecu !== null
                    ? `Super PDP l’a reçue sous le numéro ${numeroRecu}, mais sa transmission ne l’a pas encore enregistré : elle ne `
                      + 's’abandonne pas. « Actualiser » la reprend, quelques minutes après son départ.'
                    : <>
                      {ETATS_TRANSMISSION[active.etat].explication}
                      {active.etat === 'envoi' && (active.canal === 'plateforme'
                        ? ' « Suivre » la cherche sur la plateforme ; si elle ne la retrouve pas, elle s’abandonne un quart d’heure après son départ, vérification faite.'
                        : ' Super PDP ne se consulte pas d’ici : un quart d’heure après son départ, elle s’abandonne, vérification faite sur Super PDP.')}
                    </>}
                </p>
              )
            })()}
            {rejet && (
              <p className="alerte-tva" style={{ marginTop: 0 }}>
                Rejetée par {dire(libelleCanal(rejet))} : elle ne repart pas. Elle s’annule par un avoir interne — qui ne se
                transmet pas —, puis une nouvelle facture ({REGLE_AVOIR_INTERNE}).
              </p>
            )}
            {refuseeParLeClient && (
              <p className="alerte-tva" style={{ marginTop: 0 }}>
                Refusée par le client : elle s’annule par un avoir interne — qui ne se transmet pas —, puis une nouvelle
                facture ({REGLE_AVOIR_INTERNE}).
              </p>
            )}
            {refusLu && (
              <p className="alerte-tva" style={{ marginTop: 0 }}>
                {libelleStatutLu(refusLu.code)} sur {dire('la plateforme du client')} ({refusLu.hote}) : elle ne part pas — {CONSEQUENCE_ANNULATION}.
              </p>
            )}
            {avoirInterne === true && (
              <p className="alerte-tva" style={{ marginTop: 0 }}>
                Cet avoir annule une facture rejetée ou refusée : c’est un avoir interne, qui ne se transmet pas
                ({REGLE_AVOIR_INTERNE}).
              </p>
            )}
            {avantLesTransmissions && (
              <p>
                <span className="badge badge-warning">Transmise</span> par Super PDP, avant que l’application garde chaque
                transmission : elle ne repart pas.
              </p>
            )}

            {siennes.length > 0 && (
              <div className="field">
                <label>Transmissions</label>
                {/* Repliées en fiches : la fenêtre mesure au plus 640 pixels, et cinq colonnes y poussaient le détail — au
                    long texte, adresse électronique comprise — par-dessus les boutons « Suivre » et « Abandonner », hors de
                    la vue ; sur téléphone, le détail revenait à la ligne lettre par lettre. Chaque transmission est une fiche
                    où le détail a toute la largeur et les boutons restent visibles (voir `.tableau-adaptable` dans index.css).
                    Les fiches portent leur propre bordure : pas de cadre autour d'elles. */}
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable">
                    <thead><tr><th>Date</th><th>Par</th><th>État</th><th>Détail</th><th></th></tr></thead>
                    <tbody>
                      {siennes.map((t) => (
                        <tr key={t.id}>
                          {/* Une seule pièce dans la rangée de la fiche : sans `span`, la date et son « il y a… » seraient
                              deux éléments écartés l'un de l'autre. */}
                          <td data-libelle="Date"><span>{formatDate(t.cree_le)} <span className="muted">({dateRelative(t.cree_le)})</span></span></td>
                          <td data-libelle="Par">
                            <span>
                              {dire(libelleCanal(t))}
                              {estLeClient(acces, t.cree_par) && (
                                <> <span className="badge badge-neutral badge-une-ligne" title={TITRES_PAR_LE_CLIENT.transmission}>{PAR_LE_CLIENT}</span></>
                              )}
                            </span>
                          </td>
                          <td data-libelle="État"><span className={`badge ${ETATS_TRANSMISSION[t.etat].badge}`}>{ETATS_TRANSMISSION[t.etat].libelle}</span></td>
                          {/* `anywhere` : une adresse de facturation électronique n'a aucune espace (250100021_25010002100014_SSIAD-…),
                              et un mot insécable que `break-word` ne compte pas dans la largeur minimale repoussait la cellule
                              hors de la fiche. */}
                          {/* Au client, une phrase à ses mots, le texte enregistré au dépôt en infobulle (TRANSM-Q1 (A)). */}
                          {(() => {
                            const detail = detailDeLaTransmission(espace, t)
                            return (
                              <td className="muted" data-libelle="Détail" title={detail.infobulle} style={{ fontSize: '0.82rem', overflowWrap: 'anywhere' }}>
                                {detail.texte}
                              </td>
                            )
                          })()}
                          <td className="td-actions">
                            {t.canal === 'plateforme' && (t.etat === 'envoi' || t.etat === 'depose') && (
                              <button type="button" className="btn btn-outline btn-sm" disabled={enCours != null} onClick={() => suivre(t)}>
                                {enCours === `suivre-${t.id}` ? 'Suivi…' : 'Suivre'}
                              </button>
                            )}
                            {abandonnable(t, luesA) && deposeeSansSuivi(t, facture) === null && (
                              <button type="button" className="btn btn-outline btn-sm" disabled={enCours != null} onClick={() => abandonner(t)}>
                                {enCours === `abandonner-${t.id}` ? 'Abandon…' : 'Abandonner'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {chezSuperPdp && (
              <div className="field">
                <label>Historique chez Super PDP</label>
                {evenementsErreur ? (
                  <p className="error-text" title={motifSelonLEspace(espace, evenementsErreur).infobulle}>
                    {motifSelonLEspace(espace, evenementsErreur).texte} On ne peut donc pas dire ce que Super PDP a renvoyé sur cette facture — ne pas en
                    conclure qu’il ne s’est rien passé.
                  </p>
                ) : evenements == null ? (
                  <p className="muted">Chargement…</p>
                ) : evenements.length === 0 ? (
                  // Le cabinet se vouvoie (NEUF-Q4 (A)) : « actualise » ne se dit qu'au client (relecture adverse du 12/12/2026).
                  <p className="muted">
                    {espace === 'client'
                      ? 'Aucun événement pour l’instant : actualise dans quelques instants.'
                      : 'Aucun événement pour l’instant : actualisez dans quelques instants.'}
                  </p>
                ) : (
                  <div className="table-scroll" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
                    <table>
                      <thead><tr><th>Date</th><th>Statut</th><th>Détail</th></tr></thead>
                      <tbody>
                        {[...evenements].reverse().map((e) => (
                          <tr key={e.id}>
                            <td>{formatDate(e.occurred_at)}</td>
                            <td><span className={`badge ${badgeClasseStatutSuperpdp(e.status_code)}`}>{libelleStatutSuperpdp(e.status_code)}</span></td>
                            <td className="muted" style={{ fontSize: '0.82rem' }}>{e.status_text}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {acompte === null && <p className="muted">{ACOMPTE_A_LIRE_AVANT_LA_TRANSMISSION}</p>}
            {acompte?.etat === 'illisible' && <p className="error-text">{dire(acompteIllisibleAvantLaTransmission(acompte.motif))}</p>}

            {active == null && rejet == null && !annuleeLa && avoirInterne === false && !avantLesTransmissions && refus != null && refus.length > 0 && (
              <div className="alerte-tva" style={{ marginTop: 8 }}>
                <strong>Elle ne peut pas partir telle quelle</strong> :
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {refus.map((r) => <li key={r}>{dire(r)}</li>)}
                </ul>
              </div>
            )}

            {peutPartir && (
              <>
                {((connexion === undefined && connexionErreur == null) || (superpdp === undefined && superpdpErreur == null)) && (
                  <p className="muted">Lecture des plateformes reliées au dossier…</p>
                )}
                {connexion === null && superpdp === false && (
                  <p className="muted">
                    {espace === 'client'
                      ? 'Aucune plateforme n’est reliée à ton activité : relie ta plateforme agréée, ou Super PDP, dans « Tes '
                        + 'plateformes », au-dessus de tes factures.'
                      : 'Aucune plateforme n’est reliée à ce dossier : relie celle du client dans l’onglet Justificatifs '
                        + '(« Plateforme du client »), ou configure Super PDP.'}
                  </p>
                )}
                {connexionErreur && <p className="error-text">{dire(connexionErreur)}</p>}
                {superpdpErreur && <p className="error-text">{dire(superpdpErreur)}</p>}
              </>
            )}
          </>
        )}

        {message && <p className="muted" role="status">{dire(message)}</p>}
        {erreur && <p className="error-text">{pourLEspaceSiTexte(espace, erreur)}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={enCours != null}>Fermer</button>
          {chezSuperPdp && (
            <button type="button" className="btn btn-outline" disabled={enCours != null} onClick={actualiserSuperPdp}>
              {enCours === 'actualiser' ? 'Actualisation…' : 'Actualiser le statut Super PDP'}
            </button>
          )}
          {peutPartir && superpdp === true && (
            <button type="button" className="btn btn-outline" disabled={enCours != null} onClick={envoyerSuperPdp}>
              {enCours === 'envoyer' ? 'Envoi…' : 'Envoyer par Super PDP'}
            </button>
          )}
          {peutPartir && connexion != null && (
            <button type="button" className="btn btn-primary" disabled={enCours != null} onClick={deposer}>
              {enCours === 'deposer' ? 'Dépôt…' : `Déposer sur ${connexion.nom}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
