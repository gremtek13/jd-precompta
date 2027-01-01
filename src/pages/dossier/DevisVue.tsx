import { useEffect, useRef, useState } from 'react'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { formatDate, formatMoney } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { motifDeLaLecture, motifSelonLEspace, scinderLeMotif } from '../../lib/motifAuClient'
import { FENETRE_RETENUE_APRES_UNE_COUPURE, pourLEspace, refusDUnGesteDesVentes, type EspaceVentes } from '../../lib/espaceVentes'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import {
  ACOMPTES_PREVUS, DEVIS_EXPORTES, ENVOI_DES_DEVIS_OFFERT, confirmationDeLEnvoiDuDevis, refusDeLEnvoiDuDevis,
  LIBELLES_ETAT_DEVIS, avisDeLApercuDuDevis, ceQueLeDevisImprime, champsDeRechercheDuDevis, confirmationDeLaFacturation, confirmationDeLaReponse, confirmationDeLEmission,
  confirmationDeLaSuppressionDevis, decisionDeLaSaisie, ecritureDuDevis, etatDuDevis, factureDuDevis, factureTireeDe,
  libelleDeLaFactureTiree, lignesSaisiesDuDevis, refusDeLaReponse, refusDeLaSaisieDevis, refusFacturationDevis, refusSuppressionDevis,
  saisieDuDevis, type CibleDevis, type EmissionAJuger, type EtatDevis, type SaisieDevis, type SaisieReponseDevis,
} from '../../lib/devis'
import { lireLesDevis, type LectureDesDevis } from '../../lib/devisLecture'
import { deciderDevis, enregistrerDevis, facturerAcompteDevis, facturerDevis, supprimerBrouillonDevis } from '../../lib/devisEcriture'
import {
  confirmationDeLAcompte, confirmationDuSolde, etatDesAcomptes, jugerLAcompte, libelleDesFacturesDuDevis, refusDuSolde,
  type EtatAcomptesDuDevis, type SaisieAcompte,
} from '../../lib/acomptesDuDevis'
import { lireLesAcomptesDesDevis, type LectureDesAcomptes } from '../../lib/acomptesDuDevisLecture'
import { envoyerDevisParEmail, estUnEnvoiSansIssueConnue } from '../../lib/devisEnvoi'
import type { ArticleExoneration, Devis, StatutTva } from '../../lib/types'
import DevisAcompteModal from './DevisAcompteModal'
import DevisApercu from './DevisApercu'
import DevisEmailModal from './DevisEmailModal'
import DevisReponseModal from './DevisReponseModal'
import DevisSaisieModal from './DevisSaisieModal'
import { useDerniereLecture } from '../../lib/derniereLecture'

// « DEVIS » (espace client, étape P6a1 ; conception : HISTORIQUE.md, « L'ESPACE CLIENT DEVIENT LE LOGICIEL DE GESTION DU
// CLIENT : LA CONCEPTION », §2.3 et §4.3) : la liste des devis du dossier et les gestes d'un brouillon — créer, modifier,
// émettre, supprimer. La vue « Devis » de l'onglet Factures, au cabinet dans l'onglet, au client « Ventes » dans « Mes
// ventes », offerte seulement quand les migrations des devis sont en base (`DEVIS_EXPORTES`, FacturesTab). Puis (étape P6a2) :
// répondre à un devis émis (`decider_devis`), transformer un devis accepté en facture (`facturer_devis`) — l'onglet ouvre alors
// le brouillon tiré (`onOuvrirFacture`) —, la facture tirée dite dans la liste, et une recherche qui ne filtre que l'affichage.
// Puis (étape P6b) : l'aperçu imprimable de chaque devis (DevisApercu, `ceQueLeDevisImprime`), offert sur une liste lue en
// entier comme tout le reste — lue en partie, l'état qu'il dirait pourrait être faux. Puis (étape P6c3) : « Envoyer par e-mail »
// un devis ÉMIS (`send-email`, lib/devisEnvoi.ts), jamais un brouillon, derrière `ENVOI_DES_DEVIS_OFFERT` (la migration
// `envoi_des_devis` et le déploiement de la fonction d'abord) : la confirmation nomme le devis, son client, son total et l'adresse,
// et dit un devis expiré, répondu ou facturé, qui part tel quel. Puis (étape P5b5a), derrière `ACOMPTES_PREVUS` (la migration
// `acomptes_des_devis` préparée) : sur un devis accepté, « Facturer un acompte » (`facturer_acompte_devis`, DevisAcompteModal)
// et « Facturer le solde » (`facturer_devis` remplacée, la finale qui reprend les acomptes) à la place de « Transformer en
// facture », sur les acomptes lus en entier avec les devis (lib/acomptesDuDevisLecture.ts) ; leurs refus et leurs mots dans
// lib/acomptesDuDevis.ts. Drapeau baissé, rien de neuf n'est lu et la vue est celle d'hier au caractère près
// (DevisVueAcomptes.test.tsx).
//
// QUI ÉCRIT : le cabinet ET le client « Ventes », par les mêmes fonctions (`enregistrer_devis`, `supprimer_brouillon_devis`,
// `decider_devis`, `facturer_devis`) ;
// ce qu'elles refuseraient se dit avant le clic par lib/devis.ts, et la base juge encore — son refus se dit sous ses mots,
// réécrits pour le client (`pourLEspace`).
//
// RIEN AVANT LA LECTURE, RIEN SUR UNE LECTURE PARTIELLE : « Chargement… » tant que les devis ne sont pas revenus ; un vide ne
// se dit que d'une liste lue en entier ; lue en partie, refusée ou rompue, la vue le dit et n'offre AUCUN geste.
//
// UN SEUL VERROU POUR LES GESTES (`gesteEnCours`, un `useRef` posé AVANT le `try`), relâché dans le `finally` APRÈS la
// relecture : un second clic pendant qu'elle court écrirait sur ce que la liste montrait avant.
type Props = {
  espace: EspaceVentes
  dossierId: string
  // Le dossier, tel que l'onglet le lit ; l'émetteur d'un devis, la base le pose à l'émission (lu avec les devis).
  dossierNom: string
  dossierSiret: string | null
  dossierAdresse: string | null
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
  // Avec le statut de TVA, décide du numéro de TVA que l'aperçu imprime sous l'émetteur, comme sur une facture.
  numeroTvaAttribue: boolean
  // Mène au brouillon de facture tiré d'un devis, par le chemin que l'onglet Factures offre pour ouvrir une facture.
  onOuvrirFacture: (factureId: string) => void
}

// La fenêtre ouverte : un devis neuf (`devis` nul) ou le brouillon tel que la liste l'a lu.
type Fenetre = { devis: Devis | null }

const CONSEQUENCE_PARTIELLE = 'Aucun geste n’est donc offert : un devis qu’on n’a pas lu, ou la facture tirée d’un devis, '
  + 'manquerait à la liste, et son état se dirait faux.'

const CLASSE_ETAT: Readonly<Record<EtatDevis, string>> = {
  brouillon: 'badge-warning',
  en_attente: 'badge-neutral',
  expire: 'badge-neutral',
  accepte: 'badge-ok',
  refuse: 'badge-neutral',
  facture: 'badge-ok',
}

export default function DevisVue(props: Props) {
  const commencerRelire = useDerniereLecture()
  const { espace, dossierId, statutTva, articleExoneration } = props
  const dire = (texte: string) => pourLEspace(espace, texte)
  const [lecture, setLecture] = useState<LectureDesDevis | null>(null)
  // Les acomptes des devis (étape P5b5a) : « sans » drapeau baissé, sans rien lire.
  const [acomptes, setAcomptes] = useState<LectureDesAcomptes | null>(null)
  // Le devis dont la fenêtre de l'acompte est ouverte, par son identifiant.
  const [acompteDe, setAcompteDe] = useState<string | null>(null)
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)
  // Le devis auquel on répond, tel que la liste l'a lu.
  const [reponseA, setReponseA] = useState<Devis | null>(null)
  // Le devis dont l'aperçu est ouvert, par son identifiant : l'aperçu montre la ligne telle que la dernière lecture l'a rendue.
  const [apercuDe, setApercuDe] = useState<string | null>(null)
  // Le devis dont la fenêtre d'envoi par e-mail est ouverte, par son identifiant, sur le même principe.
  const [envoiDe, setEnvoiDe] = useState<string | null>(null)
  const [recherche, setRecherche] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [erreurFenetre, setErreurFenetre] = useState<string | null>(null)
  // DEVQ-1 (B) : un geste d'une fenêtre parti sans réponse (émettre, facturer un acompte, envoyer) a peut-être été fait ; le bouton
  // de la fenêtre reste grisé tant qu'elle est ouverte, la saisie gardée, et la fenêtre dit de relire la liste. Levé à sa fermeture.
  const [fenetreRetenue, setFenetreRetenue] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const gesteEnCours = useRef(false)
  // Le dossier que la vue affiche, pour qu'une relecture lancée sous un dossier quitté depuis ne s'inscrive pas.
  const dossierAffiche = useRef(dossierId)

  // La lecture ne rejette jamais ; une réponse arrivée après un changement de dossier ne s'inscrit pas.
  useEffect(() => {
    let annule = false
    dossierAffiche.current = dossierId
    lireLesDevis(dossierId).then((lu) => { if (!annule) setLecture(lu) })
    lireLesAcomptesDesDevis(dossierId).then((lu) => { if (!annule) setAcomptes(lu) })
    return () => { annule = true }
  }, [dossierId])

  async function relire() {
    const courante = commencerRelire()
    const [lu, luAcomptes] = await Promise.all([lireLesDevis(dossierId), lireLesAcomptesDesDevis(dossierId)])
    if (!courante()) return
    if (dossierAffiche.current === dossierId) {
      setLecture(lu)
      setAcomptes(luAcomptes)
    }
  }

  // Le jour à Paris, lu au rendu : l'état « expiré » et le refus d'une émission datée de l'avenir le jugent comme la base. Relu
  // au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts) : la vue reste montée des jours durant.
  const aujourdHui = useJourDeParis()
  const courante = lecture?.dossierId === dossierId ? lecture : null
  // Drapeau levé, les acomptes se lisent avec les devis : rien ne s'affiche avant eux.
  const acomptesCourants = acomptes?.dossierId === dossierId ? acomptes : null
  // UNE FENÊTRE DEMANDÉE, que la vue peut ne plus offrir (relecture adverse du câblage des devis, 12/12/2026) : un geste parti
  // d'une fenêtre sans réponse (connexion coupée) se relit, souvent sous le même réseau coupé ; la relecture revient alors en
  // partie, ou en échec, et la vue n'offre plus la fenêtre — avec elle se perdait la phrase de la coupure, le geste peut-être
  // fait sans un mot. Le refus d'une fenêtre encore demandée mais plus montrée se dit dans la vue ; une fenêtre fermée à la main
  // n'est plus demandée, son refus ne la suit pas.
  const fenetreDemandee = fenetre != null || reponseA != null || envoiDe != null || acompteDe != null
  const refusDuGeste = (fenetreMontree: boolean) => erreur ?? (fenetreDemandee && !fenetreMontree ? erreurFenetre : null)
  if (courante == null || (ACOMPTES_PREVUS && acomptesCourants == null)) return <p className="muted">Chargement…</p>
  if (courante.etat === 'echec') {
    // Le motif de la lecture (`motifDeLaLecture`) porte le message de la base dans sa parenthèse finale : repris sous la phrase de
    // l'espace, dit au cabinet, en infobulle au client (PRAT4-Q1).
    const dit = motifSelonLEspace(espace, motifDeLaLecture(
      espace === 'client' ? 'Tes devis ne s’affichent pas' : 'Les devis ne s’affichent pas',
      scinderLeMotif(courante.motif).technique ?? '',
    ))
    // Le cabinet se vouvoie, le client se tutoie (NEUF4-Q1 (A)).
    const remede = espace === 'client' ? 'Rouvre cette vue pour les relire.' : 'Rouvrez cette vue pour les relire.'
    // Le refus du geste qui a précédé cette relecture, s'il y en a un (aucune fenêtre ne se montre ici).
    const duGeste = refusDuGeste(false)
    return (
      <>
        {duGeste && <p className="error-text" role="alert">{duGeste}</p>}
        <p className="error-text" title={dit.infobulle}>{dit.texte} {remede}</p>
      </>
    )
  }

  const { devis, liens, factures, complete, motif } = courante
  // L'état d'acompte de chaque devis, sur les acomptes lus en entier (drapeau levé) ; un manque rend la vue partielle.
  const acomptesLus = ACOMPTES_PREVUS && acomptesCourants?.etat === 'lue' ? acomptesCourants : null
  const etatsAcomptes = new Map<string, EtatAcomptesDuDevis>()
  let motifAcomptes: string | null = ACOMPTES_PREVUS && acomptesCourants?.etat === 'illisible' ? acomptesCourants.motif : null
  if (acomptesLus) {
    for (const d of devis) {
      const e = etatDesAcomptes(d.id, acomptesLus)
      if (e.ok) etatsAcomptes.set(d.id, e.etat)
      else motifAcomptes ??= e.motif
    }
  }
  // Aucun geste ne part d'une liste lue en partie : ni des devis, ni, drapeau levé, de leurs acomptes.
  const peutEcrire = complete && (!ACOMPTES_PREVUS || (acomptesLus != null && motifAcomptes == null))
  // L'émetteur que la base lira, lu avec les devis (une lecture complète le porte), et qui émet : le cabinet du dossier
  // (`admin_du_dossier`), ou un accès « Ventes ».
  const emission: EmissionAJuger | null = lecture?.etat === 'lue' && lecture.complete && lecture.emetteur
    ? { dossier: lecture.emetteur, cabinet: espace === 'cabinet' } : null
  // Le plus récent d'abord : la date du devis, puis sa création.
  const tries = [...devis].sort((a, b) =>
    b.date_emission.localeCompare(a.date_emission) || b.cree_le.localeCompare(a.cree_le) || b.id.localeCompare(a.id))
  // Chaque devis avec son état et la facture tirée de lui (la première, comme la base la nomme).
  // Drapeau levé, un devis n'est « facturé » que par sa facture finale ACTIVE (P5B-Q4) : ses acomptes le laissent accepté.
  const lignes = tries.map((d) => {
    const etatA = etatsAcomptes.get(d.id) ?? null
    return {
      d, facture: factureDuDevis(d.id, liens, factures),
      etat: etatDuDevis(d, etatA ? etatA.finaleActive != null : factureTireeDe(d.id, liens), aujourdHui),
      etatA,
      libelleAcomptes: etatA && acomptesLus ? libelleDesFacturesDuDevis(d.id, acomptesLus, etatA) : null,
      // Le refus du solde se dit AVANT le clic, jugé sur les données mêmes du clic (`etatA` n'existe que sur des listes lues en entier).
      refusDuSolde: etatA ? refusDuSolde(dossierId, d, etatA) : null,
    }
  })
  // La recherche ne filtre que l'AFFICHAGE : le compte de la barre et tout jugement lisent la liste entière.
  // L'aperçu ouvert, sur la liste ENTIÈRE (une recherche ne le ferme pas) ; un devis disparu de la relecture le ferme.
  const apercu = apercuDe === null ? null : lignes.find(({ d }) => d.id === apercuDe) ?? null
  // L'envoi par e-mail, lu au rendu : il ne s'offre que les deux drapeaux levés, sur une liste lue en entier.
  const envoiOffert = DEVIS_EXPORTES && ENVOI_DES_DEVIS_OFFERT && peutEcrire
  const envoi = envoiDe === null ? null : lignes.find(({ d }) => d.id === envoiDe) ?? null
  // La fenêtre de l'acompte, sur le devis relu ; elle se ferme s'il disparaît ou perd son état d'acompte.
  const acompte = acompteDe === null ? null : lignes.find(({ d }) => d.id === acompteDe) ?? null
  // Une fenêtre se montre-t-elle ? Les conditions mêmes du rendu, plus bas : sinon son refus se dit dans la vue (`refusDuGeste`).
  const fenetreMontree = (fenetre != null && peutEcrire && emission != null)
    || (envoi != null && envoiOffert && envoi.d.statut === 'emis')
    || (acompte != null && acompte.etatA != null && acomptesLus != null && peutEcrire && ACOMPTES_PREVUS)
    || (reponseA != null && peutEcrire)
  const refusAffiche = refusDuGeste(fenetreMontree)
  const affiches = lignes.filter(({ d, etat, facture }) =>
    correspondALaRecherche(champsDeRechercheDuDevis(d, etat, facture), recherche))

  // Le verrou des gestes. Posé avant le `try` : dans le `try`, le `return` du deuxième clic sortirait par le `finally` et
  // relâcherait le verrou du PREMIER, encore en cours.
  async function sousVerrou(
    repli: string, ecrire: () => Promise<string>, surErreur: (texte: string) => void, retenirLaFenetre = false,
  ): Promise<boolean> {
    if (gesteEnCours.current) return false
    gesteEnCours.current = true
    setOccupe(true)
    setErreur(null)
    setErreurFenetre(null)
    setMessage(null)
    let reussi = false
    try {
      setMessage(await ecrire())
      reussi = true
    } catch (e) {
      // Une connexion coupée se dit telle : le geste a pu aboutir sans que sa réponse revienne (`refusDUnGesteDesVentes`).
      surErreur(dire(refusDUnGesteDesVentes(e, repli)))
      if (retenirLaFenetre && (estUneCoupureDuReseau(e) || estUnEnvoiSansIssueConnue(e))) setFenetreRetenue(true)
    } finally {
      await relire()
      gesteEnCours.current = false
      setOccupe(false)
    }
    return reussi
  }

  async function enregistrer(saisie: SaisieDevis, emettre: boolean, vise: Devis | null, contactsDuDossier: readonly { id: string }[] | null) {
    if (gesteEnCours.current) return
    const cible: CibleDevis = vise ? { nouveau: false, devis: vise } : { nouveau: true }
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    if (!emission) return
    const refus = refusDeLaSaisieDevis(dossierId, cible, saisie, emettre, aujourdHui, emission, contactsDuDossier)
    if (refus) {
      setErreurFenetre(dire(refus))
      return
    }
    if (emettre && !window.confirm(dire(confirmationDeLEmission(saisie)))) return
    const fait = await sousVerrou(
      emettre ? 'Le devis n’a pas pu être émis.' : 'Le brouillon n’a pas pu être enregistré.',
      async () => {
        const ecrit = await enregistrerDevis(dossierId, vise?.id ?? null, ecritureDuDevis(saisie, emettre))
        return emettre ? `Devis ${ecrit.numero ?? ''} émis.` : 'Brouillon de devis enregistré.'
      },
      setErreurFenetre,
      true,
    )
    if (fait) setFenetre(null)
  }

  async function supprimer(d: Devis) {
    if (gesteEnCours.current) return
    const refus = refusSuppressionDevis(dossierId, d)
    if (refus) {
      setErreur(dire(refus.message))
      return
    }
    if (!window.confirm(dire(confirmationDeLaSuppressionDevis(d)))) return
    await sousVerrou('Le brouillon n’a pas pu être supprimé.', async () => {
      await supprimerBrouillonDevis(dossierId, d.id)
      return 'Brouillon de devis supprimé.'
    }, setErreur)
  }

  async function repondre(d: Devis, saisie: SaisieReponseDevis) {
    if (gesteEnCours.current) return
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLaReponse(dossierId, d, saisie, aujourdHui)
    if (refus || saisie.reponse === '') {
      if (refus) setErreurFenetre(dire(refus))
      return
    }
    const reponse = saisie.reponse
    if (!window.confirm(dire(confirmationDeLaReponse(d, { ...saisie, reponse })))) return
    // `p_hors_validite` part à vrai pour une acceptation datée après la validité, que la confirmation a dite — là seulement.
    const { horsValidite } = decisionDeLaSaisie(d, saisie)
    const fait = await sousVerrou('La réponse au devis n’a pas pu être enregistrée.', async () => {
      await deciderDevis(dossierId, d.id, reponse, saisie.dateReponse, horsValidite)
      return `Réponse au devis ${d.numero ?? ''} enregistrée : ${reponse === 'acceptee' ? 'accepté' : 'refusé'} le `
        + `${formatDate(saisie.dateReponse)}.`
    }, setErreurFenetre)
    if (fait) setReponseA(null)
  }

  async function transformer(d: Devis, facture: { numero: string | null } | null) {
    if (gesteEnCours.current) return
    const refus = refusFacturationDevis(dossierId, d, facture)
    if (refus) {
      setErreur(dire(refus.message))
      return
    }
    if (!window.confirm(dire(confirmationDeLaFacturation(d, aujourdHui)))) return
    const tiree: { factureId: string | null } = { factureId: null }
    const fait = await sousVerrou('Le devis n’a pas pu être transformé en facture.', async () => {
      tiree.factureId = await facturerDevis(dossierId, d.id)
      return `Brouillon de facture tiré du devis ${d.numero ?? ''}.`
    }, setErreur)
    // Relue, la liste dit le devis facturé ; puis le brouillon s'ouvre, par le chemin de l'onglet — sous le même dossier.
    if (fait && tiree.factureId != null && dossierAffiche.current === dossierId) props.onOuvrirFacture(tiree.factureId)
  }

  // L'acompte d'un devis accepté (étape P5b5a) : la saisie rejugée sur la liste relue (seconde ceinture : le bouton de la
  // fenêtre est déjà grisé sous ce refus), la confirmation qui nomme ce qui part, puis `facturer_acompte_devis` seule.
  async function facturerUnAcompte(d: Devis, etatA: EtatAcomptesDuDevis, saisie: SaisieAcompte) {
    if (gesteEnCours.current) return
    if (!acomptesLus) return
    const jugement = jugerLAcompte({ dossierId, devis: d, etat: etatA, mode: acomptesLus.mode, saisie, aujourdHui })
    if (!jugement.ok) {
      setErreurFenetre(dire(jugement.refus))
      return
    }
    if (!window.confirm(dire(confirmationDeLAcompte(d, jugement, aujourdHui)))) return
    const fait = await sousVerrou('L’acompte n’a pas pu être facturé.', async () => {
      await facturerAcompteDevis(dossierId, d.id, jugement.demande, jugement.dateVersement)
      return `Brouillon de facture d’acompte tiré du devis ${d.numero ?? ''} : ${formatMoney(jugement.prepare.totaux.montant_ttc)} TTC.`
    }, setErreurFenetre, true)
    if (fait) setAcompteDe(null)
  }

  // Le solde : la facture finale, qui reprend les acomptes en vigueur (`facturer_devis` remplacée), puis le brouillon ouvert.
  async function facturerLeSolde(d: Devis, etatA: EtatAcomptesDuDevis) {
    if (gesteEnCours.current) return
    const refus = refusDuSolde(dossierId, d, etatA)
    if (refus) {
      setErreur(dire(refus))
      return
    }
    if (!window.confirm(dire(confirmationDuSolde(d, etatA, aujourdHui)))) return
    const tiree: { factureId: string | null } = { factureId: null }
    const fait = await sousVerrou('Le solde du devis n’a pas pu être facturé.', async () => {
      tiree.factureId = await facturerDevis(dossierId, d.id)
      return `Brouillon de facture finale tiré du devis ${d.numero ?? ''}.`
    }, setErreur)
    if (fait && tiree.factureId != null && dossierAffiche.current === dossierId) props.onOuvrirFacture(tiree.factureId)
  }

  function ouvrirLAcompte(d: Devis) {
    setErreur(null)
    setErreurFenetre(null)
    setMessage(null)
    setFenetreRetenue(false)
    setAcompteDe(d.id)
  }

  async function envoyer(d: Devis, etat: EtatDevis, destinataire: string, messagePerso: string) {
    if (gesteEnCours.current) return
    const adresse = destinataire.trim()
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLEnvoiDuDevis(dossierId, d, adresse)
    if (refus) {
      setErreurFenetre(dire(refus))
      return
    }
    if (!window.confirm(dire(confirmationDeLEnvoiDuDevis(d, etat, adresse)))) return
    const fait = await sousVerrou('Le devis n’a pas pu être envoyé.', async () => {
      await envoyerDevisParEmail(dossierId, d.id, adresse, messagePerso)
      return `Devis ${d.numero ?? ''} envoyé à ${adresse}.`
    }, setErreurFenetre, true)
    if (fait) setEnvoiDe(null)
  }

  function ouvrirLEnvoi(d: Devis) {
    setErreur(null)
    setErreurFenetre(null)
    setMessage(null)
    setFenetreRetenue(false)
    setEnvoiDe(d.id)
  }

  function ouvrir(d: Devis | null) {
    setErreur(null)
    setErreurFenetre(null)
    setMessage(null)
    setFenetreRetenue(false)
    setFenetre({ devis: d })
  }

  function ouvrirLaReponse(d: Devis) {
    setErreur(null)
    setErreurFenetre(null)
    setMessage(null)
    setReponseA(d)
  }

  const defauts = { aujourdHui, statutTva, articleExoneration }

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        {espace === 'client'
          ? 'Tes devis : un brouillon se modifie, puis s’émet — il prend alors son numéro et ne se modifie plus. Ton cabinet les '
            + 'lit aussi, et les tient avec toi.'
          : 'Les devis du dossier : un brouillon se modifie, puis s’émet — il prend alors son numéro et ne se modifie plus. Le '
            + 'client qui porte la case « Ventes » les lit et les tient avec vous.'}
      </p>

      <BandeauLecturePartielle
        quoi={espace === 'client' ? 'Tes devis' : 'Les devis du dossier'} accord="lus" motif={complete ? motifAcomptes : (motif ?? 'lecture incomplète')}
        consequence={CONSEQUENCE_PARTIELLE} technique={espace === 'cabinet'}
      />

      {peutEcrire && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => ouvrir(null)}>+ Nouveau devis</button>
        </div>
      )}

      {lignes.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <BarreRecherche
            valeur={recherche}
            onChange={setRecherche}
            placeholder="Numéro, client ou montant…"
            affiches={affiches.length}
            total={lignes.length}
          />
        </div>
      )}

      {refusAffiche && <p className="error-text" role="alert">{refusAffiche}</p>}
      {message && <p className="muted" role="status">{message}</p>}

      <div className="card table-scroll" style={{ padding: 0 }}>
        {affiches.length === 0 ? (
          <div className="empty-state">
            {lignes.length > 0 ? 'Aucun devis ne correspond à la recherche.'
              : !complete ? 'La liste des devis n’a pas pu être lue en entier.'
                : espace === 'client' ? 'Tu n’as encore aucun devis.' : 'Aucun devis pour ce dossier.'}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte" aria-label="Devis">
              <thead>
                <tr>
                  <th>Numéro</th><th>Date</th><th>Client</th><th>Montant TTC</th><th>État</th><th>Facture</th>
                  {peutEcrire && <th></th>}
                </tr>
              </thead>
              <tbody>
                {affiches.map(({ d, etat, facture, etatA, libelleAcomptes, refusDuSolde: refusSolde }) => {
                  const brouillon = d.statut === 'brouillon'
                  const sansReponse = etat === 'en_attente' || etat === 'expire'
                  return (
                    <tr key={d.id}>
                      {/* Un numéro (« D2026-0002 ») ne se coupe pas à son trait d'union : la colonne des boutons l'étroitait à deux lignes. */}
                      <td data-libelle="Numéro">{d.numero ? <span className="numero-entier">{d.numero}</span> : 'Brouillon'}</td>
                      <td data-libelle="Date">{formatDate(d.date_emission)}</td>
                      {/* Le nom d'un client se coupe entre ses mots : `.nom-fichier` (`anywhere`) le coupait au milieu d'un mot, « Imagina|ire »
                          à 1 280 px (démonstration rejouée, 17/12/2026) ; `break-word` ne coupe qu'un mot plus large que la case. */}
                      <td data-libelle="Client" style={{ overflowWrap: 'break-word' }}>{d.tiers_nom}</td>
                      <td data-libelle="Montant TTC">{formatMoney(d.montant_ttc)}</td>
                      <td data-libelle="État">
                        <span className={`badge badge-une-ligne ${CLASSE_ETAT[etat]}`}>{LIBELLES_ETAT_DEVIS[etat]}</span>
                      </td>
                      <td data-libelle="Facture">{etatA ? (libelleAcomptes && /^[\w-]+$/.test(libelleAcomptes) ? <span className="numero-entier">{libelleAcomptes}</span> : (libelleAcomptes ?? '—')) : facture ? (facture.numero ? <span className="numero-entier">{libelleDeLaFactureTiree(facture)}</span> : libelleDeLaFactureTiree(facture)) : '—'}</td>
                      {peutEcrire && (
                        <td className="td-actions">
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setApercuDe(d.id)}>Aperçu</button>
                          {brouillon && (
                            <>
                              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => ouvrir(d)}>Modifier</button>
                              <button type="button" className="btn btn-danger btn-sm" disabled={occupe} onClick={() => supprimer(d)}>
                                Supprimer le brouillon
                              </button>
                            </>
                          )}
                          {envoiOffert && !brouillon && (
                            <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => ouvrirLEnvoi(d)}>
                              Envoyer par e-mail
                            </button>
                          )}
                          {sansReponse && (
                            <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => ouvrirLaReponse(d)}>
                              Enregistrer la réponse
                            </button>
                          )}
                          {etat === 'accepte' && !ACOMPTES_PREVUS && (
                            <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => transformer(d, facture)}>
                              Transformer en facture
                            </button>
                          )}
                          {etat === 'accepte' && ACOMPTES_PREVUS && etatA && (
                            <>
                              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => ouvrirLAcompte(d)}>
                                Facturer un acompte
                              </button>
                              <button type="button" className="btn btn-primary btn-sm" disabled={occupe || refusSolde != null} onClick={() => facturerLeSolde(d, etatA)}>
                                Facturer le solde
                              </button>
                              {refusSolde && <span className="muted" data-refus-solde>{dire(refusSolde)}</span>}
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {fenetre && peutEcrire && emission && (
        <DevisSaisieModal
          key={fenetre.devis?.id ?? 'nouveau'}
          espace={espace}
          dossierId={dossierId}
          statutTva={statutTva}
          articleExoneration={articleExoneration}
          cible={fenetre.devis ? { nouveau: false, devis: fenetre.devis } : { nouveau: true }}
          depart={saisieDuDevis(fenetre.devis, defauts)}
          lignesDeDepart={lignesSaisiesDuDevis(fenetre.devis, statutTva)}
          aujourdHui={aujourdHui}
          emission={emission}
          occupe={occupe}
          erreur={erreurFenetre}
          onClose={() => { setFenetre(null); setFenetreRetenue(false) }}
          retenue={fenetreRetenue ? dire(FENETRE_RETENUE_APRES_UNE_COUPURE) : null}
          onEnregistrer={(saisie, emettre, contacts) => enregistrer(saisie, emettre, fenetre.devis, contacts)}
        />
      )}

      {apercu && peutEcrire && (
        <DevisApercu
          key={apercu.d.id}
          espace={espace}
          apercu={ceQueLeDevisImprime(apercu.d, courante.emetteur, {
            statut_tva: statutTva, article_exoneration: articleExoneration, numero_tva_attribue: props.numeroTvaAttribue,
          })}
          avis={avisDeLApercuDuDevis(apercu.d, apercu.etat)}
          onClose={() => setApercuDe(null)}
        />
      )}

      {envoi && envoiOffert && envoi.d.statut === 'emis' && (
        <DevisEmailModal
          key={envoi.d.id}
          espace={espace}
          dossierId={dossierId}
          devis={envoi.d}
          etat={envoi.etat}
          occupe={occupe}
          erreur={erreurFenetre}
          onClose={() => { setEnvoiDe(null); setFenetreRetenue(false) }}
          retenue={fenetreRetenue ? dire(FENETRE_RETENUE_APRES_UNE_COUPURE) : null}
          onEnvoyer={(destinataire, messagePerso) => envoyer(envoi.d, envoi.etat, destinataire, messagePerso)}
        />
      )}

      {acompte && acompte.etatA && acomptesLus && peutEcrire && ACOMPTES_PREVUS && (
        <DevisAcompteModal
          key={acompte.d.id}
          espace={espace}
          dossierId={dossierId}
          devis={acompte.d}
          etat={acompte.etatA}
          mode={acomptesLus.mode}
          aujourdHui={aujourdHui}
          occupe={occupe}
          erreur={erreurFenetre}
          onClose={() => { setAcompteDe(null); setFenetreRetenue(false) }}
          retenue={fenetreRetenue ? dire(FENETRE_RETENUE_APRES_UNE_COUPURE) : null}
          onFacturer={(saisie) => { if (acompte.etatA) void facturerUnAcompte(acompte.d, acompte.etatA, saisie) }}
        />
      )}

      {reponseA && peutEcrire && (
        <DevisReponseModal
          key={reponseA.id}
          espace={espace}
          dossierId={dossierId}
          devis={reponseA}
          aujourdHui={aujourdHui}
          occupe={occupe}
          erreur={erreurFenetre}
          onClose={() => setReponseA(null)}
          onRepondre={(saisie) => repondre(reponseA, saisie)}
        />
      )}
    </>
  )
}
