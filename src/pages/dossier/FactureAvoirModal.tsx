import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import ChampNombre from '../../components/ChampNombre'
import { PRIX_POSITIF, PRIX_SIGNE, QUANTITE_POSITIVE, TAUX_DE_TVA, nombreAffichable, nombreEnSaisie, refusDesSaisies } from '../../lib/saisieDecimale'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { supabase } from '../../lib/supabase'
import { arrondiDesRemisesAuPlafond, avoirQuiPart, calculerLigne, calculerTotaux, creerAvoir, lignesSaisies, refusAvoir } from '../../lib/factures'
import { formatMoney } from '../../lib/format'
import { useDateDuJourProposee, useJourDeParis } from '../../lib/jourDeParis'
import { avisDeLaDateDEmissionPassee } from '../../lib/dateDEmissionPassee'
import type { Contact, FactureEmise, FactureLigne } from '../../lib/types'
import { messageErreur } from '../../lib/messageErreur'
import { montantsOuRien } from '../../lib/montantsDesRefus'
import { venteCoupee } from '../../lib/venteCoupee'
import { teteDeLaConfirmation } from '../../lib/teteDeLaConfirmation'
import { motifDeLaLecture, motifSelonLEspace } from '../../lib/motifAuClient'
import { LIBELLE_MOTIF_AVOIR, LIBELLE_MOTIF_AVOIR_CLIENT } from '../../lib/droitsAcces'
import { pourLEspace, pourLEspaceSiTexte } from '../../lib/espaceVentes'
import { jugementDeLaValidation, type ReglageDesVentes } from '../../lib/sourceDeLaVente'
import { MENTIONS_FIGEES_EXPORTEES } from '../../lib/mentionsFigees'
import {
  PROVENANCE_VIDE, confirmationDesMentions, jugementDesMentions, provenanceDeLaLigneLue, provenanceQuiPart,
  emetteurDeLAvoir, mentionDeLAvoirProposee, serieDeQuiValide, serieDesAvoirsEnMots, type LectureDeLaValidation, type LectureDuMandataire, type ProvenanceDeLigne,
} from '../../lib/mentionsFigeesVue'
import { lireCeQueLaValidationFige } from '../../lib/mentionsFigeesLecture'
import { lireLesContacts } from '../../lib/contactsLecture'
import { ACOMPTES_PREVUS } from '../../lib/devis'
import {
  refusDeLaDateDEmission, refusDeLaMentionTvaDeLAvoir, statutQueLAvoirFige, type FactureDeLaSerie, type ModeleDeLaSerie,
} from '../../lib/validationDeLaFacture'
import { chronologieDuDossierAvantLeClic } from '../../lib/signeEtChronologieALaValidation'
import { avisDuMandatDeFacturation } from '../../lib/mandatDeFacturation'
import type { LectureDesMissions } from '../../lib/lettresDeMissionVue'
import { avisDeLAvoir, refusDeLAvoir as refusDeLAvoirAvecAcompte, type AcompteDeLaFacture } from '../../lib/acomptesDesFactures'
import { estUneFactureReprise } from '../../lib/facturesReprises'
import {
  CREDITE_D_UNE_REPRISE_INCONNU, avisDeLAvoirDUneReprise, crediteDeLOrigine, retenueDeLaReprise, retenueDeLaRepriseDite, type LectureDeLaRepriseDeLOrigine,
} from '../../lib/avoirDUneFactureReprise'
import { lireCeQueLAvoirDUneRepriseDemande } from '../../lib/avoirDUneFactureRepriseLecture'
import { serieDeLaValidation } from '../../lib/validationDeLaFacture'
import { refusDeLaMentionDuDossierDeLAvoir, regimeQueLAvoirReprend } from '../../lib/factureInternationaleVue'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import {
  REMISES_DES_LIGNES_PREVUES, SANS_REMISE, clesDeLaRemise, montantsEnregistres, refusDesRemisesNumerotees, remiseAuProrata, remiseDeLaSaisie,
  totauxRemises, type RemiseDeLaLigne,
} from '../../lib/remiseParLigne'

// L'unité, la référence et la nature de la ligne créditée (étape A7b) : l'avoir les reprend de la ligne qu'il crédite, et les
// imprime comme elle ; elles ne partent que derrière `MENTIONS_FIGEES_EXPORTEES`.
interface LigneAvoirEdit extends ProvenanceDeLigne {
  designation: string
  // Toujours saisie positive à l'écran ("je crédite 2 unités") — négatée seulement à l'enregistrement
  // (lib/factures.ts:creerAvoir), plus intuitif que de demander de taper un signe négatif à la main.
  quantite: string
  prix_unitaire_ht: string
  taux_tva: string
  // La reprise d'un acompte que porte la ligne de la facture finale (étape P5b5b) : l'avoir la défait, sans la retoucher.
  reprise_facture_id?: string
  // LA REMISE DE LA LIGNE CRÉDITÉE (RL3, RL-Q4 (A)) : celle de la ligne de la facture, et sa quantité ; nulle sur une ligne sans
  // remise, et toujours le drapeau baissé. La ligne créditée en entier la reprend ; en partie, l'écran propose la remise au
  // prorata de la quantité, arrondie au centime et MONTRÉE, modifiable — jusqu'à ce qu'on la retouche (`remiseTouchee`).
  // Le motif de la facture, que la ligne reprend dès que la remise au prorata redevient un montant (avoir#3).
  remiseDOrigine: { centimes: number; quantite: number; motif: string } | null
  remise: string
  remiseMotif: string
  remiseTouchee: boolean
}

// Des centimes en euros, tels qu'un champ numérique les porte (« 12.5 » → « 12.50 ») ; vide sur ce qui n'est pas un nombre.
const champDesEuros = (centimes: number) => (Number.isSafeInteger(centimes) ? nombreEnSaisie(centimes / 100, 2) : '')

// Qui crée l'avoir : le cabinet, ou le client « Ventes » (espace client, étape P4a) — le même geste, par la même
// fonction ; seuls les mots changent (lib/espaceVentes.ts). Le cabinet passe aussi le nom du cabinet du dossier (étape P4 ;
// lib/mandataireLecture.ts), que sa validation fige comme mandataire et que l'avoir imprime : `null` tant que la lecture n'est
// pas revenue, et la validation attend. Le client n'en a pas.
type QuiCree =
  // `missionsDuDossier` : les lettres du dossier, pour l'avis du mandat de facturation (OEC9-Q4 (C)), `null` avant leur retour.
  | { espace: 'cabinet'; mandataire: LectureDuMandataire | null; missionsDuDossier: LectureDesMissions | null }
  | { espace: 'client' }

type Props = QuiCree & {
  dossierId: string
  factureOrigine: FactureEmise
  // Ce que les autres avoirs de cette facture ont déjà crédité (lib/factures.ts:dejaCredite) ; null quand la liste
  // des factures n'a pas été lue en entier — on ne sait pas, et c'est alors la base qui juge du plafond.
  credite: number | null
  // Les factures et les avoirs du dossier tels que l'onglet les a lus, que la date d'émission est jugée contre (rangs 17 et 18 de
  // la garde, lib/validationDeLaFacture.ts) ; null quand la liste n'est pas lue en entier. Sans valeur par défaut : un écran
  // qui l'oublierait ne compile pas, et la base ne dirait ses refus de date qu'au clic.
  facturesDeLaSerie: readonly FactureDeLaSerie[] | null
  // Les modèles de numérotation du dossier (A9a), lus EN ENTIER par l'onglet du cabinet ; null ailleurs — l'espace client ne
  // les lit pas — ou sur une lecture partielle : la date ne se juge alors que contre l'avenir, et la base juge la série au clic.
  modelesDeNumerotation: readonly ModeleDeLaSerie[] | null
  // La source des ventes du dossier et ses exercices validés (étape VF8c ; lib/sourceDeLaVente.ts) : un avoir prend la source
  // de la facture qu'il corrige, et un avoir source ne se valide pas au-delà de la frontière d'un exercice validé.
  reglageDesVentes: ReglageDesVentes
  // Ce qu'est la facture corrigée (étape P5b5b ; lib/acomptesDesFactures.ts) : une facture d'acompte, une finale, ou ni l'une
  // ni l'autre (`SANS_ACOMPTE`, passé explicitement : drapeau baissé, l'onglet le passe pour toute facture). Obligatoire.
  acompte: AcompteDeLaFacture
  onClose: () => void
  // Relit la liste de l'onglet ; attendue avant que la fenêtre ne relâche son verrou après une réponse perdue.
  onCreated: () => void | Promise<unknown>
}

// Facture d'avoir — corrige une facture déjà validée (immuable, voir FacturesTab) sans jamais la
// rouvrir, comme l'exige la loi française : un document distinct, avec son propre numéro séquentiel
// dans sa propre série (MA<année>- au cabinet, A<année>- au client), qui référence la facture d'origine. Il
// s'enregistre d'un seul tenant par la base (lib/factures.ts:creerAvoir), qui reprend de la facture
// ses parties et ce qu'elle dit de l'opération.
//
// Toujours créé directement validé, jamais en brouillon — contrairement à une facture normale
// (voir FactureFormModal) : un avoir en attente indéfiniment n'a pas de sens (la correction est
// décidée au moment où on la fait), et ça évite un vrai piège sinon inévitable — FacturesTab route un
// brouillon vers FactureFormModal, qui ne sait rien de la série des avoirs ni de facture_origine_id ; un
// avoir resté en brouillon serait réouvert par le mauvais formulaire.
//
// Pré-rempli avec les lignes de l'origine (équivaut à un avoir total) — reste librement modifiable
// avant validation pour un avoir partiel (une seule ligne sur trois, une quantité réduite...). Les
// montants restent positifs à l'écran ("je crédite 120 €") mais sont stockés négatifs en base (voir
// creerAvoir) : sommer tous les montant_ttc d'un dossier/année annule alors automatiquement l'effet de
// l'avoir sur le total, sans cas particulier à coder ailleurs (FactureApercu, un futur export...).
export default function FactureAvoirModal(props: Props) {
  const { dossierId, espace, factureOrigine, credite, facturesDeLaSerie, modelesDeNumerotation, reglageDesVentes, acompte, onClose, onCreated } = props
  // Le jour de PARIS, celui que la base juge (rang 17) : le jour local d'un navigateur en avance sur Paris serait « à venir ».
  // La date proposée SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts) : une fenêtre ouverte la veille, ou le
  // 31 décembre, ne date pas l'avoir du jour de son ouverture.
  const [dateEmission, setDateEmission, dateEmissionSaisie] = useDateDuJourProposee()
  const jourDeParis = useJourDeParis()
  const [motif, setMotif] = useState('')
  // La mention de la facture, sans la phrase des pénalités quand son client est un particulier (FACT-Q4 (A)) ; modifiable.
  const [mentionsLegales, setMentionsLegales] = useState(
    () => mentionDeLAvoirProposee(factureOrigine.mentions_legales, factureOrigine.type_client, dossierId))
  const [lignes, setLignes] = useState<LigneAvoirEdit[]>([])
  const [chargement, setChargement] = useState(true)
  // Non nul = on ne SAIT PAS ce que la facture d'origine porte. Distinct d'un tableau vide, qui
  // voudrait dire « il n'y a rien à créditer » — voir l'effet ci-dessous.
  const [lignesIllisibles, setLignesIllisibles] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const avoirAChange = useSaisieModifiee({ dateEmission: dateEmissionSaisie, motif, mentionsLegales, lignes }, !chargement && lignesIllisibles === null)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: avoirAChange ? "l'avoir en cours de saisie" : null,
  })
  const [error, setError] = useState<string | null>(null)

  // UNE LECTURE REFUSÉE NE DOIT PAS PASSER POUR « RIEN À CRÉDITER ».
  //
  // L'erreur était jetée, donc `lignes` restait VIDE — et cet écran n'a aucun bouton « + Ligne » :
  // le tableau s'affichait vide sous un paragraphe qui annonce « les lignes ci-dessous sont
  // pré-remplies pour un avoir total », et « Valider l'avoir » répondait « Au moins une ligne avec
  // une quantité doit rester à créditer », c'est-à-dire un reproche à l'opérateur pour une panne
  // de lecture.
  //
  // Rectification de ce que j'avais écrit avant de l'exécuter : cette garde EST en place et elle
  // tient — aucun numéro de la série « A » n'est consommé, aucun avoir vide n'est créé. Ce que ça
  // coûte est plus étroit et reste réel : la seule façon légale de corriger une facture validée
  // (CLAUDE.md) paraît impossible, sur un motif faux, et rien ne dit à l'opérateur de réessayer.
  useEffect(() => {
    // Les lignes d'une facture quittée ne s'écrivent pas sous une autre (audit des courses du 28/11/2026).
    let annule = false
    supabase.from('facture_lignes').select('*').eq('facture_id', factureOrigine.id).order('ordre').then(({ data, error: lectureError }) => {
      if (annule) return
      if (lectureError) {
        setLignesIllisibles(motifDeLaLecture("Les lignes de la facture d'origine n'ont pas pu être lues", lectureError))
        setChargement(false)
        return
      }
      const l = (data ?? []) as FactureLigne[]
      setLignes(l.map((x) => ({
        designation: x.designation,
        // À la virgule : le champ est un texte que la règle commune relit (relecture du 18/12/2026).
        quantite: nombreEnSaisie(x.quantite),
        prix_unitaire_ht: nombreEnSaisie(x.prix_unitaire_ht),
        taux_tva: nombreEnSaisie(x.taux_tva),
        ...(MENTIONS_FIGEES_EXPORTEES ? provenanceDeLaLigneLue(x) : PROVENANCE_VIDE),
        ...(ACOMPTES_PREVUS && typeof (x as { reprise_facture_id?: unknown }).reprise_facture_id === 'string'
          ? { reprise_facture_id: (x as { reprise_facture_id?: unknown }).reprise_facture_id as string } : {}),
        // La remise de la ligne de la facture, reprise en entier (RL-Q4 (A)) ; aucune le drapeau baissé.
        ...(REMISES_DES_LIGNES_PREVUES && typeof x.remise_centimes === 'number'
          ? {
            remiseDOrigine: { centimes: x.remise_centimes, quantite: x.quantite, motif: x.remise_motif ?? '' },
            remise: champDesEuros(x.remise_centimes), remiseMotif: x.remise_motif ?? '', remiseTouchee: false,
          }
          : { remiseDOrigine: null, remise: '', remiseMotif: '', remiseTouchee: false }),
      })))
      setChargement(false)
    })
    return () => { annule = true }
  }, [factureOrigine.id])

  // CE QUE LA VALIDATION DE L'AVOIR FIGE (étape A7b) : l'identité du dossier et les versions de ses paramètres, lues EN ENTIER à
  // l'ouverture ; et, quand la facture vient d'un contact, les contacts du dossier — la base vérifie que celui que l'avoir
  // reprend y est. Rien n'est lu drapeau baissé ; une réponse arrivée après un changement de dossier ne s'inscrit pas.
  const [lectureValidation, setLectureValidation] = useState<{ cle: string; lu: LectureDeLaValidation } | null>(null)
  const [contactsLus, setContactsLus] = useState<{ cle: string; contacts: readonly Contact[] | null } | null>(null)
  const contactDeLOrigine = factureOrigine.contact_id ?? null
  useEffect(() => {
    if (!MENTIONS_FIGEES_EXPORTEES) return
    let annule = false
    lireCeQueLaValidationFige(dossierId).then((lu) => { if (!annule) setLectureValidation({ cle: dossierId, lu }) })
    return () => { annule = true }
  }, [dossierId])
  useEffect(() => {
    if (!MENTIONS_FIGEES_EXPORTEES || contactDeLOrigine === null) return
    let annule = false
    // Une liste lue en partie ou refusée ne juge rien : nulle, elle retient la validation.
    lireLesContacts(dossierId).then(
      (lu) => { if (!annule) setContactsLus({ cle: dossierId, contacts: lu.complete ? lu.lignes : null }) },
      () => { if (!annule) setContactsLus({ cle: dossierId, contacts: null }) },
    )
    return () => { annule = true }
  }, [dossierId, contactDeLOrigine])

  // L'AVOIR D'UNE FACTURE REPRISE DE L'ANCIEN LOGICIEL (étape A8c6 ; lib/avoirDUneFactureReprise.ts) : la date de reprise des
  // factures du dossier et ce que ses avoirs repris ont crédité, lus pour CETTE facture — au cabinet par le registre, au client
  // « Ventes » par `reprise_de_la_facture` (A8C6-Q1, le drapeau de la migration `reprises_au_client` levé ; baissé, le client
  // ne lit que la date, et la base juge seule du plafond). Tant qu'ils ne sont pas
  // revenus, ou lus de travers, l'avoir est retenu. Rien n'est lu pour une autre facture, ni le drapeau baissé.
  const repriseDOrigine = estUneFactureReprise(factureOrigine)
  const [lectureReprise, setLectureReprise] = useState<LectureDeLaRepriseDeLOrigine | null>(null)
  useEffect(() => {
    if (!repriseDOrigine) return
    let annule = false
    lireCeQueLAvoirDUneRepriseDemande(dossierId, factureOrigine.id, espace).then((lu) => { if (!annule) setLectureReprise(lu) })
    return () => { annule = true }
  }, [dossierId, factureOrigine.id, espace, repriseDOrigine])
  const retenueReprise = retenueDeLaReprise(factureOrigine, lectureReprise)
  const crediteEnTout = crediteDeLOrigine(factureOrigine, credite, lectureReprise)

  function majLigne(index: number, patch: Partial<LigneAvoirEdit>) {
    setLignes((prev) => prev.map((l, i) => {
      if (i !== index) return l
      const suivante = { ...l, ...patch }
      // La quantité créditée change, la remise n'a pas été retouchée : la proposition suit, au prorata (RL-Q4 (A)).
      if (patch.quantite !== undefined && suivante.remiseDOrigine !== null && !suivante.remiseTouchee) {
        const q = nombreAffichable(patch.quantite, QUANTITE_POSITIVE) ?? 0
        const prorata = remiseAuProrata(suivante.remiseDOrigine.centimes, q, suivante.remiseDOrigine.quantite)
        // Arrondie à 0,00 €, la remise ne se propose pas : la base refuse une remise de moins d'un centime, et l'écran se
        // refusait lui-même sous « un centime au moins » (avoir#3, relecture du 26/12/2026). La ligne part sans remise, dit
        // sous le champ ; redevenue un montant, la remise reprend le motif de la facture.
        if (prorata === 0) {
          suivante.remise = ''
          suivante.remiseMotif = ''
        } else {
          suivante.remise = champDesEuros(prorata)
          if (suivante.remiseMotif === '') suivante.remiseMotif = suivante.remiseDOrigine.motif
        }
      }
      return suivante
    }))
  }
  function retirerLigne(index: number) {
    setLignes((prev) => prev.filter((_, i) => i !== index))
  }

  // Un champ que la règle commune ne lit pas (lib/saisieDecimale.ts) retient l'avoir, sous sa raison : il ne compte ici que
  // pour zéro, le temps de l'affichage, et l'avoir ne part pas avec lui.
  const refusDesChampsDesLignes = lignes.map((l, i) => refusDesSaisies([
    [`Ligne ${i + 1}, quantité`, l.quantite, QUANTITE_POSITIVE], [`Ligne ${i + 1}, prix unitaire HT`, l.prix_unitaire_ht, PRIX_SIGNE],
    [`Ligne ${i + 1}, taux de TVA`, l.taux_tva, TAUX_DE_TVA],
    ...(l.remiseDOrigine !== null ? [[`Ligne ${i + 1}, remise reprise`, l.remise, PRIX_POSITIF] as const] : []),
  ])).find((r) => r !== null) ?? null
  const lignesNumeriques = lignes.map((l) => ({
    designation: l.designation,
    quantite: nombreAffichable(l.quantite, QUANTITE_POSITIVE) ?? 0,
    prix_unitaire_ht: nombreAffichable(l.prix_unitaire_ht, PRIX_SIGNE) ?? 0,
    taux_tva: nombreAffichable(l.taux_tva, TAUX_DE_TVA) ?? 0,
    ...(acompte.etat === 'finale' && l.reprise_facture_id ? { reprise_facture_id: l.reprise_facture_id } : {}),
  }))
  // Une ligne sans désignation ou sans quantité ne part pas — mettre sa quantité à zéro est la façon d'écarter une
  // ligne d'un avoir partiel. Les TOTAUX sont donc ceux des lignes qui partent, et d'aucun autre jeu : la base stocke
  // l'en-tête tel qu'il est envoyé, et un total qui compterait une ligne écartée contredirait les lignes de l'avoir.
  // Une ligne qui défait une reprise de la finale (étape P5b5b) part toujours, à sa quantité créditée −1.
  const estReprise = (l: { reprise_facture_id?: string }) => l.reprise_facture_id != null
  const saisies = lignesSaisies(lignesNumeriques.filter((l) => !estReprise(l)))
  const lignesValides = lignesNumeriques.filter((l) => estReprise(l) || saisies.valides.includes(l))
  const lignesEcartees = saisies.ecartees
  // LA REMISE REPRISE (RL3, RL-Q4 (A)) : chaque ligne créditée qui en porte une la part TELLE QU'ELLE PART — le montant saisi ou
  // proposé, son motif —, ou le refus de l'écran ; les totaux sont nets d'elle. Sans aucune remise (toujours le drapeau baissé),
  // les totaux d'hier, `calculerTotaux`.
  // Chaque refus nomme la ligne AFFICHÉE (avoir#1, relecture du 26/12/2026) : une ligne écartée (quantité 0) peut précéder une
  // ligne remisée, et le rang parmi les lignes qui partent disait « Ligne 1 » de la ligne affichée en 2.
  const numerosAffiches = lignesValides.map((n) => lignesNumeriques.indexOf(n) + 1)
  const remisesSaisies = lignesValides.map((n, i) => {
    const l = lignes[lignesNumeriques.indexOf(n)]
    return l?.remiseDOrigine != null ? remiseDeLaSaisie({ valeur: l.remise, en: 'euros', motif: l.remiseMotif }, n, false, numerosAffiches[i]) : { remise: SANS_REMISE }
  })
  const remisesQuiPartent: RemiseDeLaLigne[] = remisesSaisies.map((r) => ('remise' in r ? r.remise : SANS_REMISE))
  const avecRemises = lignes.some((l) => l.remiseDOrigine != null)
  const lignesNettes = avecRemises ? lignesValides.map((l, i) => ({ ...l, ...remisesQuiPartent[i] })) : lignesValides
  const totaux = avecRemises ? totauxRemises(lignesNettes, false) : calculerTotaux(lignesValides)
  // L'AVOIR D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF8c ; lib/sourceDeLaVente.ts) : un avoir est source quand la facture
  // qu'il corrige l'est ; il porte sa nature, et seule la frontière d'un exercice validé peut alors le refuser (au cabinet ; le
  // client ne la lit pas, la base la juge). L'avoir d'une facture d'avant la bascule n'est pas source : rien de refusé, un avis.
  const jugementSource = jugementDeLaValidation(
    espace, { type: 'avoir', nature_operation: factureOrigine.nature_operation, date_emission: dateEmission }, reglageDesVentes, factureOrigine,
  )
  // Ce que la base refuserait, dit avant le clic (lib/factures.ts:refusAvoir), puis ce que la source refuserait de plus — la
  // base juge l'avoir, puis fixe sa source.
  // L'AVOIR TEL QU'IL PART (étape A7b) : ses lignes reprennent l'unité, la référence et la nature des lignes qu'elles créditent.
  const lignesQuiPartent = lignes
    .map((l, i) => ({ l, n: lignesNumeriques[i] }))
    .filter(({ n }) => lignesValides.includes(n))
    .map(({ l, n }) => {
      // La remise reprise part avec la ligne, ses deux clés ou aucune (RL3) : sans remise, la ligne d'hier.
      const remise = clesDeLaRemise(remisesQuiPartent[lignesValides.indexOf(n)] ?? SANS_REMISE)
      if (!MENTIONS_FIGEES_EXPORTEES) return { ...n, ...remise }
      const { unite, reference, nature } = provenanceQuiPart(l, null)
      return { ...n, unite, reference, nature, ...remise }
    })
  // L'avoir d'un acompte ou d'une finale (étape P5b5b) : ses refus, ceux d'`enregistrer_facture` remplacée, et ce qu'il défait.
  const avisAcompte = avisDeLAvoir(acompte, lignesQuiPartent)
  // LE MANDAT DE FACTURATION (lib/mandatDeFacturation.ts ; OEC9-Q4 (C)) : l'avoir que le cabinet valide est émis au nom du client,
  // comme la facture. Un avis sous la date, jamais un refus.
  const avisDuMandat = props.espace === 'cabinet'
    ? avisDuMandatDeFacturation({ mandataire: props.mandataire, missions: props.missionsDuDossier, dossierId, dateEmission, piece: 'avoir' })
    : null
  // Une date d'émission passée de plus d'une semaine, ou d'une année antérieure (FACT-ANTIDATE-Q1 (B) ;
  // lib/dateDEmissionPassee.ts) : un avis sous la date, jamais un refus.
  const avisDeLaDatePassee = avisDeLaDateDEmissionPassee({ type: 'avoir', dateEmission, aujourdhui: jourDeParis })
  // Celui d'un acompte le crédite en entier : ses lignes ne se retouchent ni ne se retirent.
  const lignesFigees = acompte.etat === 'acompte'
  const avoirEnvoye = { dateEmission, motif, mentionsLegales, lignes: lignesQuiPartent }
  // Ce que la validation figée dit de l'avoir (lib/mentionsFigeesVue.ts) : les textes de ses lignes et sa mention légale, puis
  // ce que sa validation figerait — de sa facture quand elle les a figés, du jour sinon. Rien drapeau baissé.
  const contactsCourants = contactDeLOrigine === null ? [] : contactsLus?.cle === dossierId ? contactsLus.contacts : null
  const lectureCourante = lectureValidation?.cle === dossierId ? lectureValidation.lu : null
  const jugementMentions = MENTIONS_FIGEES_EXPORTEES
    ? (() => {
      const { entete, lignes: envoyees } = avoirQuiPart(factureOrigine.id, avoirEnvoye)
      return jugementDesMentions({
        espace, dossierId, facture: entete, lignes: envoyees, brouillon: null, origine: factureOrigine,
        listes: { contacts: contactsCourants, articles: [] }, lecture: lectureCourante,
        mandataire: props.espace === 'cabinet' ? props.mandataire : null,
      })
    })()
    : null
  // Ce que la base refuserait, dit avant le clic, dans son ordre : l'avoir (lib/factures.ts:refusAvoir), puis un IBAN dans un
  // texte et la validation figée (étape A7b), puis la source — la base juge l'avoir, puis fixe sa source. Ce qui RETIENT la
  // validation (une lecture qui n'est pas revenue entière) se dit à part, sans être un refus.
  // L'avoir d'une reprise dont la lecture n'est pas revenue : le module rend sa retenue à son rang, dite à part, sans être un refus.
  const refusOuRetenue = acompte.etat === 'acompte' || acompte.etat === 'finale'
    ? refusDeLAvoirAvecAcompte(factureOrigine, acompte, dateEmission, lignesQuiPartent, credite, lectureReprise)
    : refusAvoir(factureOrigine, dateEmission, lignesNettes, credite, lectureReprise)
  // Le plafond dépassé d'un centime par la remise proposée au prorata, après des avoirs partiels (avoir#2) : le refus dit l'arrondi.
  const numerosProposes = lignesValides.flatMap((n, i) => {
    const l = lignes[lignesNumeriques.indexOf(n)]
    return l?.remiseDOrigine != null && !l.remiseTouchee && n.quantite !== l.remiseDOrigine.quantite ? [numerosAffiches[i]] : []
  })
  const refusAvecLArrondi = (r: string | null) => {
    const arrondi = arrondiDesRemisesAuPlafond(r, factureOrigine, lignesNettes, crediteEnTout, numerosProposes)
    return arrondi === null ? r : `${r} ${arrondi}`
  }
  const refusDeLAvoir = refusOuRetenue !== null && refusOuRetenue === retenueReprise ? null : refusAvecLArrondi(refusOuRetenue)
  // LA DATE D'ÉMISSION DE L'AVOIR (rangs 17 et 18 de la garde) : à venir après le jour de Paris, ou antérieure au plus récent de
  // la série où la base le numérotera — celle de QUI valide (A9a : le cabinet, MA ; le client, A), au modèle en vigueur ;
  // l'espace client ne lit pas les modèles, le rang 18 s'y tait et la base le juge au clic. Dite avant le clic, pour tout auteur, sur la date telle qu'elle part. Sur une liste
  // lue en partie, le rang 18 se tait — un avoir plus récent peut manquer, et la base le dira au clic — mais le rang 17 ne
  // dépend d'aucune liste : on le dit encore. Le jour de Paris se lit ici, à chaque rendu, jamais au chargement du module.
  const refusDeLaDate = refusDeLaDateDEmission({
    type: 'avoir', dateEmission, aujourdhui: jourDeParis, factures: facturesDeLaSerie ?? [],
    // Le dossier du cabinet (LM2) numérote dans la série du dossier, même quand le cabinet valide (`serieDeQuiValide`).
    espace: serieDeQuiValide(espace, props.espace === 'cabinet' ? props.mandataire : null), modeles: modelesDeNumerotation,
  // LA CHRONOLOGIE DU DOSSIER (FACT2-Q4), après eux comme dans la base : au client, l'auteur ; muette sur une liste non lue
  // et tant que sa migration n'est pas en base (lib/signeEtChronologieALaValidation.ts).
  })?.message ?? chronologieDuDossierAvantLeClic({ espace, dateEmission, factures: facturesDeLaSerie })?.message ?? null
  // LA MENTION DE TVA (rang 16 de la garde, qui précède la date) : celle du statut que l'avoir figera — de sa facture figée, du
  // dossier lu sinon —, sur les mentions telles qu'elles partent. Le dossier pas encore lu, la base la juge (la retenue le dit).
  // L'avoir d'une opération que la TVA française ne taxe pas (le régime de sa facture, e7a, derrière son drapeau) : la mention
  // du dossier n'est pas exigée, elle est refusée s'il la porte (prep-e7a#1) ; drapeau baissé, le régime est nul, comme hier.
  const statutDeLAvoir = statutQueLAvoirFige(factureOrigine, lectureCourante?.etat === 'lu' ? lectureCourante.identite : null)
  const regimeDeLAvoir = regimeQueLAvoirReprend(factureOrigine)
  const refusDeLaMention = refusDeLaMentionTvaDeLAvoir(statutDeLAvoir, mentionsLegales, regimeDeLAvoir)?.message
    ?? refusDeLaMentionDuDossierDeLAvoir(statutDeLAvoir, regimeDeLAvoir, mentionsLegales)
  const retenue = refusDeLAvoir == null && jugementMentions?.refusDeLEnregistrement == null
    ? retenueReprise ?? jugementMentions?.retenue ?? null : null
  // Ce que l'écran DIT de la retenue : au client, le motif de la base hors de la phrase, en infobulle (PRAT-Q1 (A)) ; au cabinet,
  // la phrase entière, comme hier.
  const repriseDite = retenue !== null && retenue === retenueReprise ? retenueDeLaRepriseDite(factureOrigine, lectureReprise, espace) : null
  const retenueDite = repriseDite?.texte ?? retenue
  const motifDeLaRetenue = repriseDite !== null ? repriseDite.motif : jugementMentions?.motifDeLaRetenue ?? null
  // Ce que la fenêtre dit d'une facture reprise avant le clic : un document de l'application, sa série, ce qu'il fige.
  const anneeDeLAvoir = /^\d{4}-/.test(dateEmission) ? Number(dateEmission.slice(0, 4)) : Number(jourDeParis.slice(0, 4))
  const avisReprise = avisDeLAvoirDUneReprise(
    factureOrigine, espace, serieDeLaValidation(serieDeQuiValide(espace, props.espace === 'cabinet' ? props.mandataire : null), 'avoir', anneeDeLAvoir, modelesDeNumerotation), anneeDeLAvoir, lectureReprise,
  )
  // CE QUE LA BASE REFUSERAIT DES REMISES REPRISES (RL3 ; préparée n° 42) : une saisie qui ne fait pas un montant, puis les refus
  // de la base dans son ordre, sur les lignes TELLES QU'ELLES PARTENT (quantités positives : le brut de l'avoir relu en positif).
  // L'avoir d'un acompte, d'une finale ou d'une facture reprise n'en porte pas (RL-Q3), ce que la base dirait de même. Ses
  // montants, écrits à la manière de la base (« 1234,50 € »), au format de l'écran (`montantsDesRefus.ts`).
  const refusDeLaRemise = avecRemises
    ? (remisesSaisies.map((r) => ('refus' in r ? r.refus : null)).find((r) => r != null)
      ?? montantsOuRien(refusDesRemisesNumerotees(lignesQuiPartent, { avoir: false, chaineDUnDevis: acompte.etat !== 'sans', reprise: repriseDOrigine }, numerosAffiches)))
    : null
  const refus = refusDesChampsDesLignes ?? refusDeLAvoir ?? refusDeLaRemise ?? jugementMentions?.refusDeLEnregistrement
    ?? (retenue != null ? null : jugementMentions?.refusDeLaValidation ?? refusDeLaMention ?? refusDeLaDate ?? jugementSource.refus)

  // Verrou en `useRef`, et POSÉ AVANT LE `try` : dans le `try`, le `return` du deuxième clic
  // sortirait par le `finally`, qui relâcherait le verrou du PREMIER, encore en cours — il faut
  // trois clics pour le voir, et deux suffisent à croire la version fautive correcte (CLAUDE.md).
  //
  // Le doublon ne coûte pas une ligne de trop : la base CONSOMME un numéro de la suite annuelle à
  // chaque avoir qu'elle crée, et cette suite n'admet ni trou ni doublon. Deux clics, ce seraient
  // deux avoirs sur la même facture — la base refuse le second s'il dépasse ce qui reste à créditer,
  // pas s'il en crédite une partie.
  const creationEnCours = useRef(false)
  // Une réponse perdue (relecture adverse du 12/12/2026, lib/venteCoupee.ts) : l'avoir est peut-être créé, la liste relue ; le
  // geste reste retenu tant que la fenêtre est ouverte, pour qu'un second clic ne crée pas un second avoir.
  const [peutEtreCree, setPeutEtreCree] = useState(false)

  async function valider() {
    // Seconde ceinture : le bouton est déjà grisé sur un refus.
    if (refus) {
      setError(refus)
      return
    }
    if (retenueDite) {
      setError(retenueDite)
      return
    }
    if (creationEnCours.current || peutEtreCree) return
    // Un avoir source se confirme, sous la phrase du module : il réduira la vente de sa facture. Depuis l'étape A7b, chaque avoir
    // se confirme, et la confirmation NOMME ce qu'il figera et imprimera, au paragraphe qui précède la question.
    const figer = jugementMentions?.mentions
      // Le nom que l'avoir fige : celui de sa facture ; d'une facture reprise, celui du dossier (A8B-Q2).
      ? pourLEspace(espace, confirmationDesMentions(
        jugementMentions.mentions,
        lectureCourante?.etat === 'lu' ? emetteurDeLAvoir(factureOrigine, lectureCourante.identite).nom : factureOrigine.emetteur_nom,
        true,
      ))
      : null
    const confirmation = [jugementSource.confirmation, figer].filter((x): x is string => x != null)
    // FACT-CONFIRM-Q1 (A) : la confirmation s'ouvre sur l'avoir lui-même — le client de sa facture, son total TTC et sa date, tels
    // qu'ils partent (lib/teteDeLaConfirmation.ts).
    if (confirmation.length > 0) {
      const { entete: quiPart } = avoirQuiPart(factureOrigine.id, avoirEnvoye)
      const piece = teteDeLaConfirmation({
        type: 'avoir', client: factureOrigine.tiers_nom,
        montantTtc: typeof quiPart.montant_ttc === 'number' ? quiPart.montant_ttc : 0,
        dateEmission: typeof quiPart.date_emission === 'string' ? quiPart.date_emission : '',
      })
      if (!window.confirm(`${[piece, ...confirmation].join('\n\n')}\n\nLe valider ?`)) return
    }
    creationEnCours.current = true
    setSaving(true)
    setError(null)
    try {
      await creerAvoir(dossierId, factureOrigine.id, avoirEnvoye)
      onCreated()
      onClose()
    } catch (err) {
      const coupee = venteCoupee(espace, err, 'avoir')
      if (coupee === null) setError(messageErreur(err))
      else {
        setPeutEtreCree(true)
        setError(coupee)
        await onCreated()
      }
    } finally {
      creationEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-avoir" style={{ width: 'min(680px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="fenetre-vente-avoir" style={{ marginTop: 0 }}>Avoir pour la facture {factureOrigine.numero}</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          Client : {factureOrigine.tiers_nom}. Les lignes ci-dessous sont pré-remplies pour un avoir
          total — {espace === 'client' ? 'réduis une quantité ou retire une ligne' : 'réduisez une quantité ou retirez une ligne'} pour un avoir partiel. Un numéro définitif
          ({serieDesAvoirsEnMots(serieDeQuiValide(espace, props.espace === 'cabinet' ? props.mandataire : null))}) est attribué
          dès la création : il n'y a pas de brouillon d'avoir.
        </p>
        {crediteEnTout != null && crediteEnTout > 0 && (
          <p className="muted">
            D'autres avoirs ont déjà crédité {formatMoney(crediteEnTout)} de cette facture : il en reste{' '}
            {formatMoney(Math.max(factureOrigine.montant_ttc - crediteEnTout, 0))} à créditer.
          </p>
        )}
        {repriseDOrigine && credite != null && crediteEnTout == null && lectureReprise?.etat === 'lue' && (
          <p className="muted">{pourLEspace(espace, CREDITE_D_UNE_REPRISE_INCONNU)}</p>
        )}
        {credite == null && (
          <p className="muted">
            La liste des factures n'a pas été lue en entier : ce que d'autres avoirs ont déjà crédité de
            cette facture n'est pas connu ici. L’application refusera un avoir qui créditerait plus que ce qui reste.
          </p>
        )}
        {chargement ? (
          <p className="muted">Chargement…</p>
        ) : lignesIllisibles ? (
          <>
            {/* La phrase d'abord, le message de la base entre parenthèses au cabinet, en infobulle au client (PRAT3-Q1, PRAT-Q1). */}
            <p className="error-text" title={motifSelonLEspace(espace, lignesIllisibles).infobulle}>
              {motifSelonLEspace(espace, lignesIllisibles).texte} Un avoir ne peut pas être créé sans elles : ce n'est pas que cette
              facture n'ait rien à créditer, c'est qu'on ne l'a pas lue. {espace === 'client' ? 'Réessaie.' : 'Réessayez.'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : acompte.etat === 'retenu' ? (
          // L'acompte de la facture n'est pas lu (étape P5b5b) : on ne sait pas ce que la base refuserait de l'avoir.
          <>
            <p className="error-text">{pourLEspace(espace, acompte.avis)}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="avoir-date">Date d'émission</label>
              <input id="avoir-date" type="date" required value={dateEmission} onChange={(e) => setDateEmission(e.target.value)} style={{ maxWidth: 200 }} />
            </div>
            {avisDeLaDatePassee && (
              <p className="alerte-tva" role="status" data-avis="date-d-emission-passee" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDeLaDatePassee)}</p>
            )}
            {avisDuMandat && (
              <p className="alerte-tva" role="status" data-avis="mandat-de-facturation" style={{ marginTop: 0, marginBottom: 12 }}>{avisDuMandat}</p>
            )}

            <div className="field">
              <label>Lignes créditées</label>
              {/* Repliée en fiches sous 860 pixels d'enveloppe (08/10/2026), comme les lignes d'une facture — donc toujours : la
                  fenêtre n'a jamais plus de 680 pixels. La quantité, le prix, le taux et le bouton de retrait passaient derrière un
                  défilement latéral. Le cadre entoure les fiches, qui gardent leur jeu (`table-empilable-en-carte`). */}
              <div className="table-scroll tableau-adaptable" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
                <table className="table-empilable table-empilable-en-carte">
                  <thead>
                    <tr><th>Désignation</th><th>Qté</th><th>PU HT</th><th>TVA %</th>{avecRemises && <th>Remise reprise</th>}<th>Montant TTC</th><th></th></tr>
                  </thead>
                  <tbody>
                    {lignes.map((l, i) => {
                      // Le TTC crédité, net de la remise reprise quand elle part (RL3) ; sans remise, celui d'hier.
                      const n = lignesValides.indexOf(lignesNumeriques[i])
                      const remiseDeLaLigne = n >= 0 ? remisesQuiPartent[n] : SANS_REMISE
                      const brute = { quantite: nombreAffichable(l.quantite, QUANTITE_POSITIVE) ?? 0, prix_unitaire_ht: nombreAffichable(l.prix_unitaire_ht, PRIX_SIGNE) ?? 0, taux_tva: nombreAffichable(l.taux_tva, TAUX_DE_TVA) ?? 0 }
                      const c = remiseDeLaLigne.remise_centimes !== null
                        ? montantsEnregistres({ ...brute, ...remiseDeLaLigne }, false)
                        : calculerLigne(brute.quantite, brute.prix_unitaire_ht, brute.taux_tva)
                      // Une ligne d'acompte, ou la reprise d'un acompte que l'avoir d'une finale défait (étape P5b5b) : pas retouchée.
                      const figee = lignesFigees || (acompte.etat === 'finale' && l.reprise_facture_id != null)
                      return (
                        <tr key={i}>
                          <td data-libelle="Désignation"><input value={l.designation} disabled={figee} onChange={(e) => majLigne(i, { designation: e.target.value })} style={{ minWidth: 160 }} /></td>
                          <td data-libelle="Qté"><ChampNombre aria-label={`Quantité, ligne ${i + 1}`} regles={QUANTITE_POSITIVE} value={l.quantite} disabled={figee} onChange={(e) => majLigne(i, { quantite: e.target.value })} style={{ width: 65 }} /></td>
                          <td data-libelle="PU HT"><ChampNombre aria-label={`Prix unitaire HT, ligne ${i + 1}`} regles={PRIX_SIGNE} value={l.prix_unitaire_ht} disabled={figee} onChange={(e) => majLigne(i, { prix_unitaire_ht: e.target.value })} style={{ width: 85 }} /></td>
                          <td data-libelle="TVA %"><ChampNombre aria-label={`Taux de TVA, ligne ${i + 1}`} regles={TAUX_DE_TVA} value={l.taux_tva} disabled={figee} onChange={(e) => majLigne(i, { taux_tva: e.target.value })} style={{ width: 65 }} /></td>
                          {/* LA REMISE REPRISE (RL-Q4 (A)) : celle de la facture sur une ligne créditée en entier ; au prorata, montrée et
                              modifiable, en partie. Un seul enfant, comme la désignation. */}
                          {avecRemises && (
                            <td data-libelle="Remise reprise">
                              {l.remiseDOrigine === null ? <span className="muted">—</span> : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto', minWidth: 0 }}>
                                  <ChampNombre
                                    aria-label={`Remise reprise en euros, ligne ${i + 1}`} regles={PRIX_POSITIF} value={l.remise} disabled={figee}
                                    onChange={(e) => majLigne(i, { remise: e.target.value, remiseTouchee: true })} style={{ width: 85 }}
                                  />
                                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                                    sur la facture : {formatMoney(l.remiseDOrigine.centimes / 100)} pour {l.remiseDOrigine.quantite}
                                  </span>
                                  {!l.remiseTouchee && l.remise === '' && (nombreAffichable(l.quantite, QUANTITE_POSITIVE) ?? 0) > 0 && (
                                    <span className="muted" style={{ fontSize: '0.8rem' }} data-remise-nulle="">
                                      La remise au prorata s’arrondit à {formatMoney(0)} : la ligne part sans remise.
                                    </span>
                                  )}
                                  <input
                                    aria-label={`Motif de la remise, ligne ${i + 1}`} value={l.remiseMotif} disabled={figee}
                                    onChange={(e) => majLigne(i, { remiseMotif: e.target.value })} style={{ width: 160, maxWidth: '100%' }}
                                  />
                                </div>
                              )}
                            </td>
                          )}
                          <td data-libelle="Montant TTC">{formatMoney(c.montant_ttc)}</td>
                          <td className="td-boutons">{lignesFigees ? null : <button type="button" className="btn btn-outline btn-sm" onClick={() => retirerLigne(i)}>✕</button>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {lignesEcartees > 0 && (
              <p className="muted" style={{ marginTop: 0 }}>
                {lignesEcartees === 1
                  ? 'Une ligne n’est pas créditée'
                  : `${lignesEcartees} lignes ne sont pas créditées`} : une ligne créditée porte une désignation et
                une quantité positive.
              </p>
            )}

            <div style={{ display: 'flex', gap: 24, marginTop: 12, marginBottom: 12, flexWrap: 'wrap' }}>
              <div><span className="muted" style={{ display: 'block' }}>Total HT crédité</span><strong>{formatMoney(totaux.montant_ht)}</strong></div>
              <div><span className="muted" style={{ display: 'block' }}>Total TVA créditée</span><strong>{formatMoney(totaux.montant_tva)}</strong></div>
              <div><span className="muted" style={{ display: 'block' }}>Total TTC crédité</span><strong>{formatMoney(totaux.montant_ttc)}</strong></div>
            </div>

            <div className="field">
              {/* Le motif est rangé dans les notes de l'avoir, que lit le client qui porte la case « Ventes » — et le cabinet,
                  quand c'est le client qui l'écrit. */}
              <label htmlFor="avoir-motif">{espace === 'client' ? LIBELLE_MOTIF_AVOIR_CLIENT : LIBELLE_MOTIF_AVOIR}</label>
              <input id="avoir-motif" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Erreur de quantité, remise commerciale a posteriori…" />
            </div>

            <div className="field">
              <label htmlFor="avoir-mentions">Mentions légales</label>
              <textarea id="avoir-mentions" rows={2} value={mentionsLegales} onChange={(e) => setMentionsLegales(e.target.value)} />
            </div>

            {avisReprise && <p className="note-info" role="note">{pourLEspace(espace, avisReprise)}</p>}
            {avisAcompte && <p className="note-info" role="note">{pourLEspace(espace, avisAcompte)}</p>}
            {jugementSource.avis && <p className="note-info" role="note">{jugementSource.avis}</p>}
            {jugementMentions?.avis.map((a) => <p key={a} className="note-info" role="note">{a}</p>)}
            {retenueDite && !error && <p className="muted" role="status" title={motifDeLaRetenue ?? undefined}>{pourLEspace(espace, retenueDite)}</p>}
            {(error ?? refus) && <p className="error-text">{pourLEspaceSiTexte(espace, error ?? refus)}</p>}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Annuler</button>
              <button
                type="button" className="btn btn-primary" disabled={saving || peutEtreCree || refus != null || retenue != null} onClick={valider}
                title="Attribue un numéro définitif — l'avoir ne sera plus modifiable ensuite"
              >
                {saving ? 'Création…' : "Valider l'avoir"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
