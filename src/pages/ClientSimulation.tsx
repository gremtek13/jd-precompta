import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { anneeDe, aujourdHuiAParis, formatMoney } from '../lib/format'
import { ecartPct, projectionAnnuelle, SIMULATION_SANS_VENTES_FACTUREES } from '../lib/estimation'
import { CAISSE_EXPORTEE } from '../lib/caisse'
import { recettesDeCaisseDuClient, simulationDitNePasCompterLaCaisse, SIMULATION_SANS_CAISSE } from '../lib/recettesDeCaisse'
import { ECRITURES_LIBRES_DU_CLIENT, PHRASE_DE_LA_SIMULATION, simulationTaitLesEcrituresLibres } from '../lib/ecrituresLibresVue'
import {
  QUOI_DES_VENTES_DE_LA_SIMULATION, SANS_PROJECTION, SIMULATION_VENTES_FACTUREES_EXPORTEE, lectureDeLaSimulation,
  avecLesPiecesCitees, lireLesVentesDeLaSimulation, ventesDeLaSimulation, type LectureDeLaSimulation,
} from '../lib/simulationVentesFacturees'
import { lireLesPiecesCiteesDeLaSimulation, reprisesAuClientPrevues } from '../lib/reprisesAuClient'
import { partsDuReleve } from '../lib/partsDuReleve'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces } from '../lib/rattachement'
import { cotisationsComptees } from '../lib/cotisationRapprochee'
import type {
  Categorie, CotisationDeclaree, LigneBancaire, ModeComptable, Piece, ReferenceAnnuelle, ReferencePosteAnnuel, ReglementGroupe,
  VentilationBancaire,
} from '../lib/types'
import { lireTout } from '../lib/lectureComplete'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import {
  CONSEQUENCE_DE_LA_PROJECTION_MUETTE, phraseDeLAttenteAuClient, phraseDesComptesSansReleveAuClient, CONSEQUENCE_DES_REPERES_PARTIELS, PROJECTION_MUETTE, SIMULATION_SANS_RELEVE_CONTROLE,
  aCeJourOuALaBorne, motifDeLaProjectionMuette, phraseDeLaBorneAuClient,
} from '../lib/projectionDeLaSimulation'
import { messageErreur } from '../lib/messageErreur'
import { useDroitsAffiches } from '../context/OptionsDuCabinetContext'
import {
  COUVERTURE_EXPORTEE, SIMULATION_BANQUE_INVERIFIABLE, SIMULATION_SANS_BANQUE, lireLeDroitBanque, simulationOuverte,
} from '../lib/couvertureReleve'
import { PROJECTION_ATTEND_LE_RELEVE_PREVUE } from '../lib/projectionAttendLeReleveDrapeau'
import { aLaDateDeLaBorne, attenteDeLaProjection, dernierJourCouvertDeLaProjection } from '../lib/projectionAttendLeReleve'
import { lireLesMoisRecusDuReleve, type MoisRecus } from '../lib/exportParPeriodeLecture'

// Vue client, lecture seule, de l'estimation indicative que le cabinet tient dans EstimationTab —
// mêmes chiffres, mêmes règles de calcul (lib/estimation.ts, un seul endroit si elles changent), mais
// sans les formulaires de saisie manuelle, l'import de 2035 ni les panneaux de diagnostic : ce sont
// des outils de travail du cabinet, pas quelque chose à manipuler depuis le téléphone d'un client. Le
// client voit où il en est, il ne modifie rien ici — cohérent avec le reste de l'app côté client
// (dépôt de pièces mis à part, rien ne s'écrit sans un clic explicite du cabinet).
//
// SOUS LA CASE « BANQUE » (espace client, étape P7 ; EC-Q1, décidée). La simulation se calcule SUR LA BANQUE — le chiffre
// d'affaires encaissé, les cotisations prélevées —, et la base ne rend plus les mouvements qu'à un accès qui porte la
// case. Une lecture que la RLS refuse rend ZÉRO ligne, sans erreur : sans la case, l'écran calculerait une simulation
// plausible et basse. Dès que la couverture du relevé est en base (`COUVERTURE_EXPORTEE`), il se TAIT donc, en le
// disant, et ne lit rien. La case se lit deux fois : à la connexion (AuthContext), pour ne rien demander sans elle ; puis
// à la base, dans la même vague de lectures (`droits_sur_le_dossier`), parce qu'une application installée reste ouverte
// des jours et qu'une case retirée entre-temps ne se verrait qu'à la connexion suivante.
export default function ClientSimulation() {
  const { dossierActifId } = useAuth()
  // Les cases masquées par leur module (conception 56, OPT3) : le drapeau baissé, les droits d'hier.
  const droits = useDroitsAffiches()
  const dossierId = dossierActifId
  // `?? {}` : une doublure de contexte sans droits n'en accorde aucun (seul `true` accorde, lib/droitsAcces.ts).
  const ouverte = simulationOuverte(COUVERTURE_EXPORTEE, droits.banque)
  // Non nul quand la BASE dit que la case manque, ou qu'elle n'a pas pu le dire : la simulation se tait, avec sa raison.
  const [fermee, setFermee] = useState<string | null>(null)
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // RACLI-Q1 (A) : non nul quand une lecture DONT LA PROJECTION SE CALCULE n'est pas entière — ses quatre chiffres se taisent
  // alors (lib/projectionDeLaSimulation.ts) ; les repères annuels restent.
  const [projectionMuette, setProjectionMuette] = useState<string | null>(null)
  // À part : « aucun repère » ne se dit que d'une liste lue en entier. Vide faute de lecture, elle ne
  // dit rien, et l'affirmer contredirait le bandeau juste au-dessus.
  const [referencesIncompletes, setReferencesIncompletes] = useState(false)
  const [recettesValidees, setRecettesValidees] = useState<Piece[]>([])
  // Les encaissements rapprochés, qui datent chaque recette comme dans l'Estimation du cabinet :
  // « CA encaissé à date » ne compte que ce qui est entré (lib/rattachement.ts).
  const [mouvementsRapproches, setMouvementsRapproches] = useState<LigneBancaire[]>([])
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts) : une recette réglée
  // avec d'autres par un seul virement est encaissée à la date de ce virement. Le client les lit — sa
  // policy le lui permet sur ses dossiers — et n'en voit que le total.
  const [reglements, setReglements] = useState<ReglementGroupe[]>([])
  // Les catégories, qui disent quels mouvements AFFECTÉS sont des recettes (ligne 26.6) : les
  // encaissements de l'Assurance maladie sans bordereau, que l'Estimation du cabinet compte aussi. La
  // simulation n'en montre rien d'autre que le total — le client ne voit pas les catégories.
  const [categories, setCategories] = useState<Categorie[]>([])
  // Les parts des mouvements VENTILÉS sur plusieurs comptes (lib/ventilationBanque.ts) : une remise de
  // carte bancaire en recette brute et commission, que l'Estimation du cabinet compte aussi. Le client
  // les lit — sa policy le lui permet sur ses dossiers — et n'en voit que le total.
  const [ventilations, setVentilations] = useState<VentilationBancaire[]>([])
  const [references, setReferences] = useState<ReferenceAnnuelle[]>([])
  const [referencesPostes, setReferencesPostes] = useState<ReferencePosteAnnuel[]>([])
  // Décide du montant de chaque recette, comme dans l'Estimation du cabinet : TVA comprise pour un
  // dossier exonéré, hors taxes pour un assujetti (voir lib/montantRetenu.ts).
  const [assujettiTva, setAssujettiTva] = useState(false)
  // Le modèle comptable du dossier : en engagement, une recette compte à la date de sa facture, et
  // non de son encaissement (lib/rattachement.ts). Lu sur la même ligne que le statut TVA.
  const [modeComptable, setModeComptable] = useState<ModeComptable>('tresorerie')
  // LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b3 ; EC3-Q11) : la session du client ne lit pas les
  // factures — sans « Ventes », aucune —, donc ni lesquelles sont sources ni quelle pièce en est l'exemplaire. Avant VF8e,
  // la simulation ne les comptait pas, et le DISAIT quand le dossier a basculé : le réglage se lit sur la même ligne que le
  // statut TVA, que sa policy lui ouvre déjà. Nul tant qu'il n'est pas lu. C'est encore ce qu'elle fait tant que
  // `SIMULATION_VENTES_FACTUREES_EXPORTEE` est faux.
  const [ventesParLesFactures, setVentesParLesFactures] = useState<boolean | null>(null)
  // DEPUIS L'ÉTAPE VF8e (VF8-Q2), le drapeau levé : la base lui rend, d'un dossier basculé, le total hors taxe de chaque mois
  // de l'année et les factures et avoirs sources (lib/simulationVentesFacturees.ts), dans la même vague de lectures. La
  // lecture porte le dossier et l'année qu'elle a lus : elle ne vaut que pour eux (`lectureDeLaSimulation`).
  const [lectureVentes, setLectureVentes] = useState<LectureDeLaSimulation | null>(null)
  // LES MOIS REÇUS DU RELEVÉ (SIM-COUV-Q1 (A), lib/projectionAttendLeReleve.ts) : la règle de « Mon année », lue avec le reste, le
  // drapeau `PROJECTION_ATTEND_LE_RELEVE_PREVUE` levé ; baissé, rien n'est demandé, et la projection est celle d'hier.
  const [moisRecus, setMoisRecus] = useState<MoisRecus | null>(null)
  const [loading, setLoading] = useState(true)
  // Relue à chaque rendu, d'UNE date du jour : l'année et les mois écoulés de la projection viennent du même instant, et
  // l'année des ventes facturées lues aussi — l'écran resté ouvert au passage d'une année relit les siennes. Le jour de PARIS,
  // comme tout l'espace client (relecture adverse du 12/12/2026) : celui de l'appareil changeait d'année hors de France.
  const dateDuJour = aujourdHuiAParis()
  const annee = anneeDe(dateDuJour)

  useEffect(() => {
    // Sans la case « Banque », rien n'est demandé à la base : l'écran le dit (plus bas).
    if (!dossierId || !ouverte) return
    // Le dossier et l'année que la vague lit : les ventes facturées les portent (`lectureDeLaSimulation`).
    const dossierLu = dossierId
    // Une lecture plus lente, celle d'une année passée, n'écrit pas après celle qui l'a remplacée ; ni après un démontage.
    let annule = false
    async function load() {
      const [
        lectureCotisations, lectureRecettes, lectureReferences, lectureReferencesPostes, lectureDossier, lecturePaiements,
        lectureCategories, lectureVentilations, lectureReglements, droitDeLaBase, lectureDesVentes, lectureDesPiecesCitees,
        lectureDesMoisRecus,
      ] = await Promise.all([
        lireTout<CotisationDeclaree>((debut, fin) =>
          supabase.from('cotisations_declarees').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
        ),
        // Lues par tranches : ces recettes FONT le chiffre d'affaires simulé (voir
        // lib/lectureComplete.ts). Tronquées, elles produisent une simulation plausible et basse.
        lireTout<Piece>((debut, fin) =>
          supabase.from('pieces').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).eq('statut', 'validee').eq('type_piece', 'vente')
            .order('id').range(debut, fin),
        ),
        lireTout<ReferenceAnnuelle>((debut, fin) =>
        supabase.from('references_annuelles').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee', { ascending: false }).order('id').range(debut, fin),
      ),
        lireTout<ReferencePosteAnnuel>((debut, fin) =>
        supabase.from('references_postes_annuels').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee', { ascending: false }).order('poste').order('id').range(debut, fin),
      ),
        supabase.from('dossiers').select('assujetti_tva, mode_comptable, ventes_par_les_factures').eq('id', dossierId).maybeSingle(),
        // Tous les rapprochés : ceux d'une pièce ou d'une échéance de cotisation la datent, ceux affectés
        // à une catégorie comptent eux-mêmes (voir `categories` plus haut).
        lireTout<LigneBancaire>((debut, fin) =>
          supabase.from('lignes_bancaires').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).eq('statut', 'rapprochee')
            .order('id').range(debut, fin),
        ),
        lireTout<Categorie>((debut, fin) =>
          supabase.from('categories').select('*', { count: 'exact' })
            .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
        ),
        lireTout<VentilationBancaire>((debut, fin) =>
          supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
        ),
        lireTout<ReglementGroupe>((debut, fin) =>
          supabase.from('reglements_groupes').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
        ),
        // La case « Banque » vue par la BASE, dans la même vague que les lectures qu'elle autorise.
        COUVERTURE_EXPORTEE
          ? lireLeDroitBanque(supabase.rpc('droits_sur_le_dossier', { p_dossier_id: dossierId }))
          : Promise.resolve({ banque: true, motif: null }),
        // Les ventes facturées de l'année (étape VF8e), sous la même case : la fonction refuse qui ne la porte pas.
        SIMULATION_VENTES_FACTUREES_EXPORTEE
          ? lireLesVentesDeLaSimulation(dossierLu, annee,
            supabase.rpc('ventes_facturees_de_la_simulation', { p_dossier_id: dossierLu, p_annee: annee }))
          : Promise.resolve(null),
        // Les pièces qui sont l'original d'une facture reprise (A8Q5-Q2), sous la même case, le drapeau de la migration
        // `reprises_au_client` levé : en trésorerie, elles ne comptent que leurs paiements. Baissé, rien n'est demandé.
        SIMULATION_VENTES_FACTUREES_EXPORTEE && reprisesAuClientPrevues()
          ? lireLesPiecesCiteesDeLaSimulation(supabase.rpc('pieces_citees_de_la_simulation', { p_dossier_id: dossierLu }))
          : Promise.resolve(null),
        // Les mois qu'un relevé contrôlé couvre (SIM-COUV-Q1 (A)), sous la même case : les comptes, les mouvements et les relevés
        // contrôlés du dossier, par la lecture de l'export par période. Ne rejette jamais. Baissé, rien n'est demandé.
        PROJECTION_ATTEND_LE_RELEVE_PREVUE ? lireLesMoisRecusDuReleve(dossierLu, 'client') : Promise.resolve(null),
      ])
      if (annule) return
      if (!droitDeLaBase.banque) {
        // Ce qui a été lu n'est pas montré : sans la case, la base a pu rendre un relevé vide sans le dire.
        setFermee(droitDeLaBase.motif ? SIMULATION_BANQUE_INVERIFIABLE : SIMULATION_SANS_BANQUE)
        setLoading(false)
        return
      }
      setFermee(null)
      setCotisations(lectureCotisations.lignes)
      setRecettesValidees(lectureRecettes.lignes)
      setMouvementsRapproches(lecturePaiements.lignes)
      setReglements(lectureReglements.lignes)
      setCategories(lectureCategories.lignes)
      setVentilations(lectureVentilations.lignes)
      setReferences(lectureReferences.lignes)
      setReferencesPostes(lectureReferencesPostes.lignes)
      setReferencesIncompletes(!lectureReferences.complete)
      setAssujettiTva(lectureDossier.data?.assujetti_tva ?? false)
      setModeComptable(lectureDossier.data?.mode_comptable ?? 'tresorerie')
      setVentesParLesFactures(lectureDossier.data?.ventes_par_les_factures ?? null)
      setLectureVentes(lectureDesVentes === null ? null : avecLesPiecesCitees(lectureDesVentes, lectureDesPiecesCitees))
      setMoisRecus(lectureDesMoisRecus)
      // Jumelle d'`EstimationTab` : tronquées, ces lectures rendent une simulation plausible et BASSE.
      // Le statut TVA non lu la rend incertaine aussi — il décide du montant de chaque recette — et
      // le dire vaut mieux que de supposer : le repli « exonéré » est le cas de la plupart des
      // dossiers, pas une certitude. Même chose pour le modèle comptable, dont le repli est la
      // trésorerie : c'est le même bandeau qui le dit.
      const motifDossier = lectureDossier.error
        ? messageErreur(lectureDossier.error, 'lecture refusée')
        : lectureDossier.data ? null : 'dossier introuvable'
      const muette = motifDeLaProjectionMuette(
        [
          lectureCotisations.motif, lectureRecettes.motif, lecturePaiements.motif, lectureCategories.motif, lectureVentilations.motif,
          lectureReglements.motif,
          // Les mois reçus illisibles, en trésorerie : rien ne dit qu'un mois manque, ni qu'il ne manque pas — la projection se
          // tait. En engagement, rien n'attend le relevé.
          lectureDesMoisRecus !== null && !lectureDesMoisRecus.ok && (lectureDossier.data?.mode_comptable ?? 'tresorerie') === 'tresorerie'
            ? lectureDesMoisRecus.motif : null,
        ],
        motifDossier,
      )
      setProjectionMuette(muette)
      setLectureIncomplete(muette ?? [lectureReferences, lectureReferencesPostes].find((l) => !l.complete)?.motif ?? null)
      setLoading(false)
    }
    load()
    return () => { annule = true }
  }, [dossierId, ouverte, annee])

  if (!dossierId) {
    return <p className="muted">Aucun dossier ne t’est encore rattaché — contacte ton cabinet comptable.</p>
  }
  // Fermée par la case lue à la connexion (rien n'a été demandé), ou par la base au moment de la lecture.
  const raisonDeSeTaire = !ouverte ? SIMULATION_SANS_BANQUE : fermee
  if (raisonDeSeTaire) {
    return (
      <>
        <div className="topbar"><h1>Ma simulation</h1></div>
        <div className="card"><p style={{ margin: 0 }}>{raisonDeSeTaire}</p></div>
      </>
    )
  }
  if (loading) return <p className="muted">Chargement…</p>
  // Les ventes facturées (étape VF8e) : comptées, la lecture revenue entière pour ce dossier et cette année ; non comptées,
  // le drapeau baissé, comme avant ; ou manquantes — le bandeau, aucune projection, et la phrase d'aujourd'hui. Pas encore
  // revenues pour cette année (l'écran resté ouvert au passage d'une année) : l'écran attend leur relecture.
  const ventes = ventesDeLaSimulation(
    SIMULATION_VENTES_FACTUREES_EXPORTEE, lectureDeLaSimulation(lectureVentes, dossierId, annee), ventesParLesFactures,
  )
  if (ventes === null) return <p className="muted">Chargement…</p>

  // LA CAISSE (ligne 26.6, étape C3a) : la session du client ne la lit pas — sa lecture viendra avec son droit (CAISSE-Q1),
  // une migration présentée au cabinet. Le drapeau baissé, elle est absente et rien ne change ; levé, la simulation ne compte
  // pas ses recettes en espèces, et le dit (`SIMULATION_SANS_CAISSE`), pour un dossier en trésorerie, le seul qui en tienne.
  const caisse = recettesDeCaisseDuClient(CAISSE_EXPORTEE)
  // Un mois écoulé de l'année sans relevé contrôlé (SIM-COUV-Q1 (A)) : les quatre chiffres se taisent, la phrase dit le mois
  // attendu et le dernier couvert. Baissé (`moisRecus` nul), rien n'attend. SIM-COUV-Q2 (A), derrière
  // `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` : chaque compte attendu depuis SON premier relevé contrôlé, ceux qui n'en ont aucun nommés.
  const attente = moisRecus?.ok ? attenteDeLaProjection(dateDuJour, modeComptable, moisRecus) : null
  const attendLeReleve = attente?.etat === 'attend' ? attente : null
  // Aucun relevé contrôlé au dossier (la précision du 24/12/2026) : la projection se calcule, sous une phrase qui le dit.
  const sansReleveControle = attente?.etat === 'sans_releve'
  // SIM-MOIS-Q1 (A) : en trésorerie, la simulation compte et annualise jusqu'au dernier jour couvert par un relevé contrôlé, comme
  // l'Estimation du cabinet, et le dit ; nul, jusqu'au jour même, comme hier.
  const couvertJusquAu = moisRecus?.ok ? dernierJourCouvertDeLaProjection(dateDuJour, modeComptable, moisRecus.parCompte) : null
  // Le calcul est celui de l'Estimation du cabinet (lib/estimation.ts) — mêmes chiffres des deux côtés.
  // Les cotisations comptent à la date du prélèvement qui les paie, sinon à leur échéance — comme au cabinet.
  const projection = ventes.recettes === null ? null : projectionAnnuelle(
    recettesValidees, cotisationsComptees(cotisations, mouvementsRapproches, modeComptable), dateDuJour, assujettiTva,
    // Ni ce que les virements mixtes paient de leurs exemplaires (étape VF5h) : la session du client ne lit ni les factures
    // ni leurs encaissements, et l'exemplaire d'une facture d'avant qu'un tel virement paie s'y date à sa facture, au lieu
    // du virement — EC3-Q11 et VF5-Q3 : le total mensuel seul, rien de plus pour « Banque ». Un virement mixte n'existe que
    // sur un dossier basculé, dont la simulation compte les ventes facturées par mois (VF8e) ou dit qu'elle ne les compte
    // pas (`SIMULATION_SANS_VENTES_FACTUREES`). Ni les paiements de pièces par la caisse (étape C9a) : la session du client ne
    // lit pas la caisse (CAISSE-Q1 : sa lecture viendra avec son droit, une migration présentée au cabinet), et la
    // simulation ne compte déjà pas ses recettes en espèces (`SIMULATION_SANS_CAISSE`) ; une pièce qu'elles paient s'y date
    // à sa facture.
    paiementsDesPieces(mouvementsRapproches, reglements, [], AUCUN_PAIEMENT_PAR_LA_CAISSE), modeComptable,
    partsDuReleve(mouvementsRapproches, categories, ventilations, assujettiTva),
    // Un état choisi, et dit plus bas : pas une valeur par défaut.
    ventes.recettes,
    caisse,
    // LES ÉCRITURES LIBRES DU CABINET (EL5-Q1, le côté fermé) : la session du client ne lit pas leur table (sa policy est au
    // cabinet), et aucune fonction ne lui en rend les totaux. Jamais comptées ici ; le drapeau levé, en trésorerie, la
    // simulation le dit (`PHRASE_DE_LA_SIMULATION`).
    ECRITURES_LIBRES_DU_CLIENT,
    couvertJusquAu,
  )
  const referenceN1 = references.find((r) => r.annee === annee - 1) ?? null

  return (
    <>
      {/* Le titre d'abord, puis ce qui n'a pas pu être lu : l'ordre des autres écrans du client (« Ma banque », « Ma caisse »). */}
      <div className="topbar"><h1>Ma simulation</h1></div>
      <BandeauLecturePartielle
        quoi="Tes données"
        motif={lectureIncomplete}
        technique={false}
        consequence={projectionMuette ? CONSEQUENCE_DE_LA_PROJECTION_MUETTE : CONSEQUENCE_DES_REPERES_PARTIELS}
      />
      <BandeauLecturePartielle
        quoi={QUOI_DES_VENTES_DE_LA_SIMULATION}
        motif={ventes.motif}
        technique={false}
        consequence={SANS_PROJECTION}
      />

      <div className="brouillon-banner">
        <strong>Estimation indicative</strong> — une projection pour anticiper, pas un calcul officiel de
        régularisation URSSAF ni un substitut à l’avis de ton cabinet. Limitée aux charges
        sociales : pour l’impôt sur le revenu, le simulateur des impôts reste plus fiable (il connaît le
        foyer fiscal entier, que ton cabinet ne voit pas ici).
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Projection {annee}</h3>
        {projectionMuette !== null && <p className="muted" data-testid="projection-muette" style={{ marginBottom: 0 }}>{PROJECTION_MUETTE}</p>}
        {projection && projectionMuette === null && attendLeReleve !== null && (
          <p className="muted" data-testid="projection-attend-le-releve" style={{ marginBottom: 0 }}>{phraseDeLAttenteAuClient(attendLeReleve)}</p>
        )}
        {projection && projectionMuette === null && attendLeReleve === null && (
          <>
            {sansReleveControle && <p className="muted" data-testid="projection-sans-releve-controle">{SIMULATION_SANS_RELEVE_CONTROLE}</p>}
            {attente !== null && attente.comptesSansReleve.length > 0 && (
              <p className="muted" data-testid="projection-comptes-sans-releve">{phraseDesComptesSansReleveAuClient(attente.comptesSansReleve)}</p>
            )}
            <p className="muted" style={{ marginTop: -8 }} data-testid="projection-periode">
              {/* SIM-MOIS-Q1 (A) : la borne posée, la phrase dit jusqu'à quel jour la simulation compte. */}
              {projection.couvertJusquAu !== null
                ? phraseDeLaBorneAuClient(projection.annee, projection.couvertJusquAu, projection.moisEcoules, projection.caProjete !== null)
                : projection.caProjete === null
                  ? 'Moins d’un mois s’est écoulé depuis le 1er janvier : la projection s’affichera à la fin janvier.'
                  : `D’après les ${projection.moisEcoules.toFixed(1).replace('.', ',')} mois écoulés cette année, `
                    + 'ramenés à 12 mois — une règle simple, pas une prévision fine.'}
            </p>
            <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
              <div>
                {/* En engagement, la facture fait le chiffre d'affaires, encaissée ou non : « encaissé » y
                    serait faux (lib/rattachement.ts). « CA » est un mot du cabinet : au praticien, ce qu'il a encaissé ou
                    facturé (relecture du parcours du praticien à 390 px, 04/12/2026). */}
                <span className="muted" style={{ display: 'block' }}>{modeComptable === 'engagement' ? 'Facturé à ce jour' : `Recettes encaissées ${aCeJourOuALaBorne(projection.annee, projection.couvertJusquAu)}`}</span>
                <strong>{formatMoney(projection.ca)}</strong>
              </div>
              <div>
                <span className="muted" style={{ display: 'block' }}>Recettes projetées sur l’année</span>
                <strong>{projection.caProjete === null ? '—' : formatMoney(projection.caProjete)}</strong>
                {projection.caProjete !== null && referenceN1?.chiffre_affaires != null && (
                  <span className="muted" style={{ marginLeft: 8 }}>({ecartPct(projection.caProjete, referenceN1.chiffre_affaires)} vs {annee - 1})</span>
                )}
              </div>
              <div>
                <span className="muted" style={{ display: 'block' }}>Cotisations appelées {aLaDateDeLaBorne(projection.annee, projection.couvertJusquAu)}</span>
                <strong>{formatMoney(projection.cotis)}</strong>
              </div>
              <div>
                <span className="muted" style={{ display: 'block' }}>Cotisations projetées sur l’année</span>
                <strong>{projection.cotisationsProjetees === null ? '—' : formatMoney(projection.cotisationsProjetees)}</strong>
                {projection.cotisationsProjetees !== null && referenceN1?.total_cotisations_sociales != null && (
                  <span className="muted" style={{ marginLeft: 8 }}>({ecartPct(projection.cotisationsProjetees, referenceN1.total_cotisations_sociales)} vs {annee - 1})</span>
                )}
              </div>
            </div>
          </>
        )}
        {ventes.phrase && (
          <p className="muted" style={{ marginBottom: 0, fontSize: '0.85rem' }}>{SIMULATION_SANS_VENTES_FACTUREES}</p>
        )}
        {simulationDitNePasCompterLaCaisse(caisse, modeComptable) && (
          <p className="muted" style={{ marginBottom: 0, fontSize: '0.85rem' }}>{SIMULATION_SANS_CAISSE}</p>
        )}
        {simulationTaitLesEcrituresLibres(modeComptable) && (
          <p className="muted" style={{ marginBottom: 0, fontSize: '0.85rem' }}>{PHRASE_DE_LA_SIMULATION}</p>
        )}
      </div>

      <h3>Repères annuels</h3>
      <div className="card table-scroll" style={{ padding: 0, marginBottom: 20 }}>
        {references.length === 0 ? (
          <div className="empty-state">
            {referencesIncompletes ? 'Tes repères n’ont pas pu être affichés.' : 'Ton cabinet n’a encore enregistré les chiffres d’aucune année passée.'}
          </div>
        ) : (
          <table>
            <thead>
              <tr><th>Année</th><th>Chiffre d’affaires</th><th>Cotisations sociales</th><th>Bénéfice déclaré</th></tr>
            </thead>
            <tbody>
              {references.map((r) => (
                <tr key={r.id}>
                  <td>{r.annee}</td>
                  <td>{r.chiffre_affaires != null ? formatMoney(r.chiffre_affaires) : '—'}</td>
                  <td>{r.total_cotisations_sociales != null ? formatMoney(r.total_cotisations_sociales) : '—'}</td>
                  <td>{r.resultat_net != null ? formatMoney(r.resultat_net) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {referencesPostes.length > 0 && (
        <>
          <h3>Détail par poste</h3>
          <div className="card table-scroll" style={{ padding: 0 }}>
            <table>
              <thead><tr><th>Année</th><th>Poste</th><th>Montant</th></tr></thead>
              <tbody>
                {referencesPostes.map((r) => (
                  <tr key={r.id}>
                    <td>{r.annee}</td>
                    <td>{r.poste}</td>
                    <td>{formatMoney(r.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
