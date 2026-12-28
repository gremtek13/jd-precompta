import { telechargerLeBlob } from '../../lib/telechargement'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { NumerotationFec } from '../../lib/fec'
import { comptesHorsDuPlanDuFec, phraseDesComptesHorsDuPlan } from '../../lib/compteAuPlanGeneral'
import {
  FORMES_DES_TIERS, justificatifsDeLExport, journauxDuFec, LONGUEUR_DES_COMPTES_MAX, LONGUEUR_DES_COMPTES_MIN,
  avisDesRemplacements, mettreEnFormePourAcd, nomDeLArchive, phraseDesJournauxReunis, phraseDUnRemplacement, PROFILS_D_EXPORT,
  lignesQuiPartent, remplacerHorsDe, remplacerHorsDeWindows1252, type CibleDesRemplacements, QUATRE_CHAMPS_DANS_L_EXPORT, REGLAGES_PROPOSES_ACD,
  type ExportMisEnForme, type PieceDesJustificatifs, type PoidsInconnu, type ProfilDExport, type QuatreChampsDansLExport, type QuiPart,
} from '../../lib/profilsDExport'
import {
  JOURNAUX_DE_L_APPLICATION, memesReglages, phraseDeLEnregistrement, phraseDesReglagesGardes, profilDeLaSaisie,
  REGLAGES_D_EXPORT_PREVUS, REGLAGES_PEUT_ETRE_ENREGISTRES, phraseDeRienAEnregistrer, refusDeLEnregistrement, SAISIE_A_SAISIR,
  saisieDesReglagesGardes,
  type JournalDeLApplication, type LectureDesReglagesDExport, type SaisieDesReglages,
} from '../../lib/reglagesDExport'
import { enregistrerLesReglagesDExport, lireLesReglagesDExport } from '../../lib/reglagesDExportLecture'
import {
  fabriquerLArchive, fabriquerLArchiveNommee, mesurerLesJustificatifs, type PoidsDesJustificatifs,
} from '../../lib/exportVersUnLogicielLecture'
import {
  ENCODAGES_QUADRA, FINS_D_ENREGISTREMENT_QUADRA, justificatifsDeLExportQuadra, LONGUEUR_DES_COMPTES_QUADRA_MAX,
  LONGUEUR_DES_COMPTES_QUADRA_MIN, mettreEnFormePourQuadra, nomDuFichierQuadra, nomDuJustificatifQuadra, PROFIL_QUADRA,
  PROFIL_QUADRA_OFFERT, type EncodageQuadra, type FinDEnregistrementQuadra,
} from '../../lib/profilQuadra'
import {
  ENCODAGES_TRA, FINS_D_ENREGISTREMENT_TRA, JOURNAL_TRA_A_SAISIR, LONGUEUR_DES_COMPTES_TRA_MAX, LONGUEUR_DES_COMPTES_TRA_MIN,
  mettreEnFormePourTra, NATURES_A_CONTREPARTIE, NATURES_DE_JOURNAL_TRA, nomDeLArchiveTra, nomDuFichierTra, nomDuJustificatifTra,
  NOUVELLES_ANALYTIQUES_TRA, NUMEROS_DE_PIECE_TRA, ORIGINES_TRA, PRODUITS_TRA, PROFIL_TRA, PROFIL_TRA_OFFERT, TYPES_DE_PIECE_TRA,
  type EncodageTra, type FinDEnregistrementTra, type JournalTra, type NouvelleAnalytiqueTra,
  type NumeroDePieceTra, type OrigineTra, type ProduitTra,
} from '../../lib/profilTra'
import { messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import {
  EXERCICE_ENTIER, EXPORT_PAR_PERIODE_OFFERT, jugerLaPeriode, moisDeLExercice, moisNonCouverts, nomDuFichierDeLaPeriode,
  phraseDeLaPeriode, phraseDesMoisNonCouverts, phraseDesNumeros, restreindreALaPeriode, trimestresDeLExercice,
  type BornesDeLExercice, type ChoixDeLaPeriode, type ExportDeLaPeriode,
} from '../../lib/exportParPeriode'
import { lireLesMoisRecusDuReleve, type MoisRecus } from '../../lib/exportParPeriodeLecture'
import {
  A_EPROUVER, CATALOGUE_DES_COLONNES, colonne, ENCODAGES_DELIMITE, FINS_DE_LIGNE, FORMATS_DE_DATE, FORMES_DES_MONTANTS, GUILLEMETS,
  LIGNES_DE_L_APERCU, mettreEnFormeDelimite, nomDeLArchiveDelimitee, nomDuFichierDelimite, nomDuJustificatifDelimite, phraseDuResume,
  PREREGLAGES_DELIMITE, PROFIL_DELIMITE, PROFIL_DELIMITE_OFFERT, refusDesReglages, SEPARATEURS, SEPARATEURS_DECIMAUX, typeDuFichierDelimite,
  type ColonneChoisie, type ColonneDelimitee, type EncodageDelimite, type ExportDelimite, type FinDeLigneDelimite, type FormatDeDate,
  type FormeDesMontants, type Guillemets, type ReglagesDelimite, type SeparateurDecimal, type SeparateurDelimite,
} from '../../lib/profilDelimite'
import {
  attentionsDuJournal, empreinteDesLignes, EXPORT_NOTE, EXPORT_PEUT_ETRE_NOTE, JOURNAL_DES_EXPORTS_PREVU, noteDeLExport, phraseDeLExportNonNote,
  type EmpreintesDuJour, type LectureDuJournal,
} from '../../lib/journalDesExports'
import { lireLeJournalDesExports, noterLExport } from '../../lib/journalDesExportsLecture'
import { accorder, accorderLeGroupe } from '../../lib/pluriel'

// « EXPORTER VERS UN LOGICIEL COMPTABLE » (EXP1, demande du cabinet du 17/11/2026), à côté du FEC dans l'onglet Écritures —
// un onglet du cabinet, que l'espace client ne monte jamais — et derrière `EXPORT_VERS_UN_LOGICIEL_OFFERT`. Le fichier part
// du FEC que « Exporter FEC » télécharge (`fec`, calculé à l'ouverture) ; le profil le met en forme (lib/profilsDExport.ts)
// et l'écran dit, AVANT le clic, les comptes et les journaux tels qu'ils partiront, ce qui se refuse, combien de
// justificatifs partent et pèsent combien. L'exercice entier, comme le FEC (EXP-Q3, pour le MVP).
//
// LES RÉGLAGES GARDÉS DU DOSSIER (EXP-Q4 (A), derrière `REGLAGES_D_EXPORT_PREVUS`) : baissé, l'écran est celui d'hier — les
// réglages proposés (`REGLAGES_PROPOSES_ACD`), ressaisis à chaque export. Levé, l'ouverture LIT les réglages que le dossier
// garde pour le logiciel (lib/reglagesDExportLecture.ts), « Lecture… » tant qu'ils ne sont pas revenus ; lus, ils
// préremplissent le formulaire, et ce qui manque reste « à saisir » — aucune valeur par défaut, ni huit chiffres, ni nos codes
// de journaux — ; l'export se refuse alors en nommant ce qui manque (`profilDeLaSaisie`). « Enregistrer ces réglages » écrit
// la saisie d'un seul geste contre la version lue (`enregistrer_reglages_d_export`), son refus dit avant le clic sous les mots
// de la base (`refusDeLEnregistrement`), puis relit. Une lecture ratée ou partielle ne préremplit rien, le dit, et n'offre pas
// l'enregistrement : l'export à la main reste possible, les réglages saisis ici.
//
// LA PÉRIODE (EXP-Q3 (A), lib/exportParPeriode.ts), derrière `EXPORT_PAR_PERIODE_OFFERT` : « Exercice entier » d'emblée — le
// fichier, son nom et ses justificatifs sont ceux d'hier, à l'octet, pour qui n'y touche pas. Un mois, un trimestre ou des bornes
// saisies DANS l'exercice : le profil met en forme l'exercice entier comme hier, puis n'en garde que les lignes de la période
// (`restreindreALaPeriode`) — le numéro continu d'ACD celui de l'exercice, les refus du profil ceux de l'exercice —, le nom du
// fichier porte la période, le ZIP ne porte que les pièces que citent ses écritures. Avant le clic : les écritures, les lignes, le
// total au débit et au crédit, et, en attention, les mois qu'aucun relevé contrôlé ne couvre (lus au choix d'une période, jamais
// au chargement ; illisibles, l'écran dit qu'il n'en sait rien). Quadra et le TRA, derrière leurs drapeaux baissés, restent à
// l'exercice entier : la période s'y ajoutera avec leur essai.
//
// LE JOURNAL DES EXPORTS (EXP-Q3 (A), lib/journalDesExports.ts), derrière `JOURNAL_DES_EXPORTS_PREVU`, LEVÉ le 07/12/2026 (298) : baissé, l'écran
// d'hier, qui dit que l'application ne garde pas la trace des périodes exportées. Levé, l'ouverture lit les exports notés du
// dossier pour le logiciel sur l'exercice (« Lecture du journal des exports… » tant qu'ils ne sont pas revenus) ; pour la période
// choisie, l'exercice entier compris, chaque export noté qui la recoupe d'un jour se dit en attention — « déjà exportée le … par
// … », puis ce que les lignes du FEC d'aujourd'hui disent de son empreinte : « une écriture de cette période a changé depuis »,
// ou rien n'a changé — ; jamais un refus, le bouton reste ce qu'il était. Un journal illisible se dit et ne dit rien des périodes.
// Après chaque téléchargement, sous le verrou de l'export, l'export parti se note (`noter_export_vers_un_logiciel`), puis le
// journal se relit ; une note refusée ne défait rien et se dit (le fichier est parti). ACD seul : Quadra, le TRA et le texte
// délimité, que la base ne connaît pas, ne se notent pas (`estAPart`), et le journal ne se lit pas pour eux.
//
// LE PROFIL CEGID QUADRA (EXP3, lib/profilQuadra.ts), derrière `PROFIL_QUADRA_OFFERT` BAISSÉ : levé, le choix du logiciel
// l'offre, et sa section (`ExportVersQuadra`, plus bas) prend la place de celle d'ACD. Ses réglages ne se gardent pas — la
// base n'en accepte que pour ACD (`logiciels_d_export()`) — : ils se saisissent à chaque export, tous « à saisir », aucun
// préchoisi.
//
// LE PROFIL TRA (EXP4, lib/profilTra.ts), derrière `PROFIL_TRA_OFFERT` BAISSÉ, sur le modèle de Quadra : levé, le choix du
// logiciel l'offre et sa section (`ExportVersTra`, plus bas) prend la place de celle d'ACD ; ses réglages — l'en-tête, la
// description de chacun de nos journaux dans le dossier Cegid, le chemin des justificatifs — se saisissent à chaque export,
// tous « à saisir », aucun préchoisi.
//
// LE PROFIL « TEXTE DÉLIMITÉ PARAMÉTRABLE » (EXP5, lib/profilDelimite.ts), derrière `PROFIL_DELIMITE_OFFERT` LEVÉ : le choix du
// logiciel l'offre et sa section (`ExportVersDelimite`, plus bas) prend la place de celle d'ACD ; ses réglages se choisissent à
// chaque export, sauf les codes des journaux, lus des réglages que le dossier garde pour ACD (la même lecture que plus haut, sans
// rien préremplir de la saisie d'ACD). La période comme ACD.
//
// Verrous `useRef` posés avant le `try`, relâchés dans le `finally` (après la relecture pour l'enregistrement) : deux clics ne
// font qu'un export, qu'un enregistrement.

type EtatDeLaLecture = { etat: 'en_cours' } | LectureDesReglagesDExport
type EtatDuJournal = { etat: 'en_cours' } | LectureDuJournal

/** Le FEC que les profils mettent en forme, et, d'un exercice validé, le FEC d'avant les remplacements (null sinon) : chaque
 *  profil y compte ce que remplacent les lignes qui partent dans SON fichier (REVUE-Q2 (A)). */
type FecDesProfils = { contenu: string; numerotation: NumerotationFec; brutValide: string | null }

/** Les caractères remplacés d'un exercice validé, nommés avant le clic, sur les seules lignes qui partent (REVUE-Q2 (A)), vers
 *  l'encodage du fichier (EXPACD2-Q1 (A) : l'ASCII strict de Quadra et du TRA) : rien d'un exercice non validé, rien quand
 *  aucune ligne qui part n'en porte. */
function CaracteresRemplaces({ brutValide, partent, cible }: {
  brutValide: string | null
  partent: QuiPart
  cible: CibleDesRemplacements
}) {
  const remplacements = useMemo(
    () => brutValide === null ? [] : remplacerHorsDe(brutValide, cible, partent).remplacements, [brutValide, partent, cible])
  if (remplacements.length === 0) return null
  return (
    <div role="note" aria-label="Caractères remplacés" style={{ flexBasis: '100%' }}>
      <p className="alerte-tva">{avisDesRemplacements(cible)}</p>
      <ul>{remplacements.map((r) => <li key={r.caractere}>{phraseDUnRemplacement(r)}</li>)}</ul>
    </div>
  )
}

/** Les profils dont la base ne garde pas les réglages (`logiciels_d_export()` ne rend qu'`acd`) : rien ne se lit ni ne s'enregistre pour eux. */
type ProfilAPart = typeof PROFIL_QUADRA.id | typeof PROFIL_TRA.id | typeof PROFIL_DELIMITE.id
function estAPart(p: ProfilDExport | ProfilAPart): p is ProfilAPart {
  return p === PROFIL_QUADRA.id || p === PROFIL_TRA.id || p === PROFIL_DELIMITE.id
}

export default function ExportVersUnLogiciel({ dossierId, nomDuFec, fec, pieces, indisponible, exerciceValide, exercice, utilisateur }: {
  dossierId: string
  /** Le compte de la session, ou nul : le journal des exports dit « vous » de ses propres exports. Sans défaut. */
  utilisateur: string | null
  /** Le premier et le dernier jour de l'exercice du FEC : une période n'en sort jamais (EXP-Q3 (A)). */
  exercice: BornesDeLExercice
  /** `<SIREN>FEC<AAAAMMJJ>.txt`, comme le FEC (`nomFichierFec`). */
  nomDuFec: string
  /** Le FEC de l'exercice tel que « Exporter FEC » le télécharge, et sa numérotation ; nul s'il ne peut pas se calculer. */
  fec: () => { contenu: string; numerotation: NumerotationFec } | null
  /** Les pièces que l'onglet a lues : le chemin de leur fichier, jamais leur nom. */
  pieces: readonly PieceDesJustificatifs[]
  /** Pourquoi le FEC ne peut pas encore se calculer (une lecture partielle de l'onglet), ou nul. */
  indisponible: string | null
  /** L'exercice est-il figé par une validation ? Ses libellés ne se corrigent plus : un caractère hors de Windows-1252 se remplace,
   *  nommé avant le clic, au lieu de se refuser (EXPACD-Q2 (A)). Sans défaut. */
  exerciceValide: boolean
}) {
  const exportEnCours = useRef(false)
  const enregistrementEnCours = useRef(false)
  const lectureDemandee = useRef(0)
  const journalDemande = useRef(0)
  // La mesure du poids des justificatifs prend un numéro : celle d'une période quittée, revenue après, n'écrit rien.
  const mesureDemandee = useRef(0)
  const [ouvert, setOuvert] = useState(false)
  const [instantane, setInstantane] = useState<FecDesProfils | null>(null)
  const [profil, setProfil] = useState<ProfilDExport | ProfilAPart>('acd')
  // Le drapeau baissé : les réglages proposés, ressaisis à chaque export (l'écran d'hier).
  const [longueur, setLongueur] = useState(String(REGLAGES_PROPOSES_ACD.longueurDesComptes))
  const [journaux, setJournaux] = useState<Record<string, string>>({})
  // Le drapeau levé : la saisie des réglages du dossier, préremplie de ceux qu'il garde.
  const [lecture, setLecture] = useState<EtatDeLaLecture | null>(null)
  const [saisie, setSaisie] = useState<SaisieDesReglages>(SAISIE_A_SAISIR)
  const [enregistrement, setEnregistrement] = useState<{ enCours: boolean; fait: string | null; erreur: string | null }>(
    { enCours: false, fait: null, erreur: null })
  const [quatreChamps, setQuatreChamps] = useState<QuatreChampsDansLExport>(REGLAGES_PROPOSES_ACD.quatreChamps)
  const [sansANouveaux, setSansANouveaux] = useState(REGLAGES_PROPOSES_ACD.sansANouveaux)
  const partentAcd = useMemo(() => lignesQuiPartent(sansANouveaux), [sansANouveaux])
  const [avecJustificatifs, setAvecJustificatifs] = useState(false)
  const [poids, setPoids] = useState<PoidsDesJustificatifs | PoidsInconnu>('a_mesurer')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)
  // La période (EXP-Q3 (A)) : l'exercice entier d'emblée ; les mois couverts par un relevé contrôlé, lus au choix d'une période.
  const [choixDeLaPeriode, setChoixDeLaPeriode] = useState<ChoixDeLaPeriode>(EXERCICE_ENTIER)
  const [couverture, setCouverture] = useState<{ etat: 'en_cours' } | MoisRecus | null>(null)
  // Le journal des exports (EXP-Q3 (A)) : lu à l'ouverture et au changement de logiciel, relu après une note ; et les empreintes
  // des lignes d'aujourd'hui, une par export noté, calculées pour CE journal et CE FEC (une valeur d'avant ne se montre pas).
  const [journal, setJournal] = useState<EtatDuJournal | null>(null)
  const [empreintesDuJour, setEmpreintesDuJour] = useState<{ journal: LectureDuJournal; fec: string; valeurs: EmpreintesDuJour } | null>(null)

  /** Le journal des exports du dossier pour un logiciel, relu. Une réponse dépassée n'écrit rien. */
  async function lireLeJournal(logiciel: ProfilDExport) {
    const demande = ++journalDemande.current
    const lu = await lireLeJournalDesExports(dossierId, logiciel, exercice)
    if (demande !== journalDemande.current) return
    setJournal(lu)
  }

  /** Les réglages gardés, relus ; la saisie préremplie d'eux seulement si on le demande. Une réponse dépassée n'écrit rien. */
  async function lireLesReglages(logiciel: ProfilDExport, preremplir: (lu: LectureDesReglagesDExport) => boolean) {
    const demande = ++lectureDemandee.current
    const lu = await lireLesReglagesDExport(dossierId, logiciel)
    if (demande !== lectureDemandee.current) return
    setLecture(lu)
    if (preremplir(lu)) setSaisie(lu.etat === 'lus' ? saisieDesReglagesGardes(lu.gardes) : SAISIE_A_SAISIR)
  }

  /** Le FEC tel que les profils le reçoivent : celui de l'onglet ; d'un exercice validé, ses caractères hors de Windows-1252
   *  remplacés et nommés (EXPACD-Q2 (A)). Le même remplacement à chaque appel : la comparaison avant le téléchargement tient. */
  function fecDesProfils(): FecDesProfils | null {
    // Une relecture de l'onglet revenue en partie (relecture adverse du 12/12/2026) : le FEC qu'elle calculerait est amputé, et
    // rien ne s'en tire — ni un aperçu, ni la comparaison d'avant le téléchargement, ni le fichier d'un profil.
    if (indisponible !== null) return null
    const brut = fec()
    if (brut === null) return null
    if (!exerciceValide) return { ...brut, brutValide: null }
    return { contenu: remplacerHorsDeWindows1252(brut.contenu).texte, numerotation: brut.numerotation, brutValide: brut.contenu }
  }

  function ouvrir() {
    if (ouvert) { setOuvert(false); return }
    setErreur(null)
    setFait(null)
    const calcule = fecDesProfils()
    if (calcule === null) { setErreur('Le FEC de l’exercice ne peut pas encore se calculer : rien ne peut partir.'); return }
    setInstantane(calcule)
    setAvecJustificatifs(false)
    setPoids('a_mesurer')
    setOuvert(true)
    if (REGLAGES_D_EXPORT_PREVUS && !estAPart(profil)) {
      setLecture({ etat: 'en_cours' })
      setSaisie(SAISIE_A_SAISIR)
      setEnregistrement({ enCours: false, fait: null, erreur: null })
      void lireLesReglages(profil, () => true)
    }
    if (REGLAGES_D_EXPORT_PREVUS && profil === PROFIL_DELIMITE.id) lireLesCodesDesJournaux()
    if (JOURNAL_DES_EXPORTS_PREVU && !estAPart(profil)) {
      setJournal({ etat: 'en_cours' })
      void lireLeJournal(profil)
    }
  }

  /** Le texte délimité prend les codes des journaux que le dossier garde pour ACD : relus, sans toucher à la saisie d'ACD. */
  function lireLesCodesDesJournaux() {
    setLecture({ etat: 'en_cours' })
    void lireLesReglages('acd', () => false)
  }

  const codes = useMemo(() => instantane === null ? [] : journauxDuFec(instantane.contenu), [instantane])
  // LPF-014 : les comptes du FEC dont les trois premiers chiffres ne sont pas au plan comptable général, dits avant le clic
  // pour tous les profils ; rien ne se refuse (une subdivision ouverte par le dossier reste permise, art. 1131-1 du PCG).
  const horsDuPlan = useMemo(
    () => instantane === null ? null : phraseDesComptesHorsDuPlan(comptesHorsDuPlanDuFec(instantane.contenu)), [instantane])
  const reglagesALaMain = useMemo(() => ({
    longueurDesComptes: Number(longueur), journaux, quatreChamps, sansANouveaux, formeDesTiers: REGLAGES_PROPOSES_ACD.formeDesTiers,
  }), [longueur, journaux, quatreChamps, sansANouveaux])
  const profilGarde = useMemo(
    () => profilDeLaSaisie(saisie, codes.map((c) => c.code), { quatreChamps, sansANouveaux }),
    [saisie, codes, quatreChamps, sansANouveaux],
  )
  const misEnForme = useMemo((): ExportMisEnForme | null => {
    if (instantane === null) return null
    if (!REGLAGES_D_EXPORT_PREVUS) return mettreEnFormePourAcd(instantane.contenu, reglagesALaMain)
    if (lecture === null || lecture.etat === 'en_cours') return null
    return profilGarde.ok ? mettreEnFormePourAcd(instantane.contenu, profilGarde.reglages) : { ok: false, refus: profilGarde.aSaisir }
  }, [instantane, reglagesALaMain, lecture, profilGarde])
  // Les bornes gardées tant qu'elles ne changent pas : l'onglet en compose un objet neuf à chaque rendu.
  const { debut: debutDeLExercice, fin: finDeLExercice } = exercice
  const bornes = useMemo(() => ({ debut: debutDeLExercice, fin: finDeLExercice }), [debutDeLExercice, finDeLExercice])
  const periode = useMemo(() => jugerLaPeriode(EXPORT_PAR_PERIODE_OFFERT ? choixDeLaPeriode : EXERCICE_ENTIER, bornes),
    [choixDeLaPeriode, bornes])
  const deLaPeriode = periode.ok && !periode.entiere
  // Ce qui part : le fichier de l'exercice, ou sa tranche de la période — jamais un second calcul.
  const laTranche = useMemo((): ExportDeLaPeriode | null => {
    if (misEnForme === null || !misEnForme.ok || instantane === null || !periode.ok || periode.entiere) return null
    return restreindreALaPeriode(instantane.contenu, misEnForme, sansANouveaux, periode)
  }, [misEnForme, instantane, periode, sansANouveaux])
  const aExporter = useMemo((): ExportMisEnForme | null => misEnForme === null || !misEnForme.ok ? misEnForme
    : !periode.ok ? { ok: false, refus: [periode.refus] } : laTranche ?? misEnForme, [misEnForme, periode, laTranche])
  const nomDuFichier = periode.ok ? nomDuFichierDeLaPeriode(nomDuFec, periode) : nomDuFec
  const justificatifs = useMemo(
    () => instantane === null || aExporter === null || !aExporter.ok ? null
      : justificatifsDeLExport(dossierId, instantane.numerotation, pieces, aExporter.numeros),
    [dossierId, instantane, aExporter, pieces],
  )
  useCaseQuiSuitLesJustificatifs(justificatifs, () => {
    setAvecJustificatifs(false)
    setPoids('a_mesurer')
  })
  const tranche = laTranche !== null && laTranche.ok ? laTranche : null
  // Le fichier d'une période ne porte que ses écritures : ses caractères remplacés se disent sur elles seules (export-logiciel#3).
  const partentDuFichier = useMemo((): QuiPart => tranche === null ? partentAcd
    : (journal, numero) => partentAcd(journal) && tranche.numeros.has(numero), [partentAcd, tranche])
  const nonCouverts = periode.ok && deLaPeriode && couverture !== null && 'ok' in couverture && couverture.ok
    ? moisNonCouverts(periode, couverture.recu) : []

  // Le FEC réglementaire de l'aperçu — celui d'avant les remplacements d'un exercice validé —, sur lequel se calcule l'empreinte
  // des lignes (lib/journalDesExports.ts) ; et, pour chaque export noté, celle d'aujourd'hui sur ses jours et son écart des
  // à-nouveaux. Un calcul plus lent ne pose rien sur un journal relu ou un aperçu recalculé depuis.
  const fecReglementaire = instantane === null ? null : instantane.brutValide ?? instantane.contenu
  useEffect(() => {
    if (!JOURNAL_DES_EXPORTS_PREVU || journal === null || journal.etat !== 'lu' || fecReglementaire === null) return
    let annule = false
    void (async () => {
      const valeurs = new Map<string, string | null>()
      const parPeriode = new Map<string, string | null>()
      for (const e of journal.exports) {
        const cle = `${e.du}|${e.au}|${e.sans_a_nouveaux}`
        if (!parPeriode.has(cle)) {
          parPeriode.set(cle, await empreinteDesLignes(fecReglementaire, { du: e.du, au: e.au, sansANouveaux: e.sans_a_nouveaux }))
        }
        valeurs.set(e.id, parPeriode.get(cle) ?? null)
      }
      if (annule) return
      setEmpreintesDuJour({ journal, fec: fecReglementaire, valeurs })
    })()
    return () => { annule = true }
  }, [journal, fecReglementaire])
  const empreintesCourantes = empreintesDuJour !== null && empreintesDuJour.journal === journal && empreintesDuJour.fec === fecReglementaire
    ? empreintesDuJour.valeurs : null

  /** Change la période ; la case des justificatifs se décoche (leur poids était celui d'une autre période), et les mois couverts
   *  se lisent une fois, au premier choix d'une période. */
  function changerLaPeriode(choix: ChoixDeLaPeriode) {
    setChoixDeLaPeriode(choix)
    setAvecJustificatifs(false)
    mesureDemandee.current++
    setPoids('a_mesurer')
    setFait(null)
    // Une lecture, pas une écriture : deux choix rapprochés liraient deux fois, sans rien écrire — aucun verrou.
    if (choix.sorte === 'exercice' || couverture !== null) return
    setCouverture({ etat: 'en_cours' })
    void lireLesMoisRecusDuReleve(dossierId, 'cabinet').then(setCouverture)
  }

  const lus = lecture !== null && lecture.etat === 'lus' ? lecture : null
  const refusDeLaSaisie = refusDeLEnregistrement(saisie)
  const rienAEnregistrer = lus !== null && memesReglages(saisie, lus.gardes)

  function changerLaSaisie(changement: (s: SaisieDesReglages) => SaisieDesReglages) {
    setSaisie(changement)
    setEnregistrement((e) => ({ ...e, fait: null, erreur: null }))
  }

  async function enregistrerLesReglages() {
    // Quadra et le TRA n'ont pas de réglages gardés (la base ne connaît qu'ACD) : rien ne s'enregistre pour eux.
    if (enregistrementEnCours.current || lus === null || refusDeLaSaisie !== null || rienAEnregistrer || estAPart(profil)) return
    enregistrementEnCours.current = true
    const versionLue = lus.gardes?.version ?? null
    setEnregistrement({ enCours: true, fait: null, erreur: null })
    try {
      const issue = await enregistrerLesReglagesDExport(dossierId, profil, saisie, versionLue)
      // Une réponse perdue (connexion coupée) : peut-être enregistrés, jamais « n'ont pas pu l'être » (relecture du 12/12/2026).
      setEnregistrement({
        enCours: true, fait: issue.ok ? phraseDeLEnregistrement(issue.version) : null,
        erreur: issue.ok ? null : estUneCoupureDuReseau(issue.erreur) ? REGLAGES_PEUT_ETRE_ENREGISTRES : issue.erreur,
      })
      // La liste relue : la saisie se recale sur ce que la base garde quand la ligne a changé — l'écriture faite, ou celle d'un
      // autre compte qui l'a précédée (la version refusée) ; un échec qui n'a rien changé garde ce qui est tapé.
      await lireLesReglages(profil, (lu) => lu.etat === 'lus' && (lu.gardes?.version ?? null) !== versionLue)
    } catch (e) {
      setEnregistrement({
        enCours: true, fait: null,
        erreur: estUneCoupureDuReseau(e) ? REGLAGES_PEUT_ETRE_ENREGISTRES : messageErreur(e, 'l’enregistrement a été interrompu.'),
      })
    } finally {
      enregistrementEnCours.current = false
      setEnregistrement((e) => ({ ...e, enCours: false }))
    }
  }

  async function cocherLesJustificatifs(coche: boolean) {
    setAvecJustificatifs(coche)
    const demande = ++mesureDemandee.current
    if (!coche || justificatifs === null) return
    setPoids('en_cours')
    const mesure = await mesurerLesJustificatifs(dossierId, justificatifs.aJoindre)
    if (demande === mesureDemandee.current) setPoids(mesure)
  }

  /**
   * Note dans le journal du dossier l'export qui vient de partir (EXP-Q3 (A)), puis relit le journal ; rend ce que le bilan de
   * l'export en dit, précédé d'une espace, ou rien (le drapeau baissé, Quadra et le TRA, un fichier sans écriture). Appelée par
   * `exporter` seul, APRÈS le téléchargement, sous son verrou. Ne lève jamais : le fichier est parti, une note ratée se dit.
   */
  async function noterLExportParti(parti: { ecritures: number; lignes: number; octets: Uint8Array }): Promise<string> {
    if (!JOURNAL_DES_EXPORTS_PREVU || estAPart(profil) || fecReglementaire === null || !periode.ok || parti.ecritures === 0) return ''
    try {
      const composee = await noteDeLExport({
        logiciel: profil, exercice, periode: { du: periode.du, au: periode.au, sansANouveaux },
        ecritures: parti.ecritures, lignes: parti.lignes, octets: parti.octets, fecReglementaire,
      })
      const issue = composee.ok ? await noterLExport(dossierId, composee.note) : { ok: false as const, erreur: composee.motif }
      // Une note restée sans réponse (connexion coupée, relecture adverse du 12/12/2026) a pu s'écrire : « peut-être notée », et
      // le journal se relit — sans réseau, il se dit illisible plutôt que de taire la période. La phrase de la coupure se
      // reconnaît sur le motif que la lecture a rendu (`messageErreur` l'y a déjà mise en français).
      if (!issue.ok && estUneCoupureDuReseau(issue.erreur)) {
        await lireLeJournal(profil)
        return ` ${EXPORT_PEUT_ETRE_NOTE}`
      }
      if (!issue.ok) return ` ${phraseDeLExportNonNote(issue.erreur)}`
      await lireLeJournal(profil)
      return ` ${EXPORT_NOTE}`
    } catch (e) {
      return ` ${estUneCoupureDuReseau(e) ? EXPORT_PEUT_ETRE_NOTE : phraseDeLExportNonNote(messageErreur(e, 'la note a été interrompue'))}`
    }
  }

  async function exporter() {
    if (exportEnCours.current || instantane === null || aExporter === null || !aExporter.ok) return
    exportEnCours.current = true
    setErreur(null)
    setFait(null)
    setEnCours(true)
    try {
      if (indisponible !== null) { setErreur(`Rien ne peut partir : ${indisponible}.`); return }
      // Les écritures ont-elles bougé depuis l'aperçu ? Le fichier ne part que tel que l'écran l'a montré.
      const maintenant = fecDesProfils()
      if (maintenant === null || maintenant.contenu !== instantane.contenu) {
        if (maintenant !== null) setInstantane(maintenant)
        setErreur('Les écritures ont changé depuis l’aperçu : relisez-le, puis relancez l’export.')
        return
      }
      const pourLaPeriode = periode.ok && deLaPeriode ? ` — ${periode.libelle}` : ''
      if (!avecJustificatifs) {
        await telecharger(nomDuFichier, aExporter.octets, 'text/plain;charset=windows-1252')
        const note = await noterLExportParti(aExporter)
        setFait(`Fichier téléchargé : ${accorder(aExporter.ecritures, 'écriture')}, ${accorder(aExporter.lignes, 'ligne')}, en Windows-1252${pourLaPeriode}.${note}`)
        return
      }
      if (justificatifs === null) return
      const issue = await fabriquerLArchive(dossierId, { nom: nomDuFichier, octets: aExporter.octets }, justificatifs.aJoindre, new Date())
      if (!issue.ok) { setErreur(issue.message); return }
      await telecharger(nomDeLArchive(nomDuFichier), issue.bilan.zip, 'application/zip')
      const note = await noterLExportParti(aExporter)
      const manquants = issue.bilan.manquants.length + justificatifs.ecartes.length
      setFait(`Archive téléchargée : le fichier d’écritures et ${accorder(issue.bilan.joints, 'justificatif')}`
        + (manquants > 0 ? ` — ${accorderLeGroupe(manquants, 'justificatif[s] [n’y est|n’y sont] PAS')} : ${[...justificatifs.ecartes, ...issue.bilan.manquants].join(' ')}` : '.')
        + note)
    } catch (e) {
      setErreur(`Rien n’est parti : ${messageErreur(e, 'l’export a été interrompu.')}`)
    } finally {
      exportEnCours.current = false
      setEnCours(false)
    }
  }

  const enLecture = REGLAGES_D_EXPORT_PREVUS && !estAPart(profil) && (lecture === null || lecture.etat === 'en_cours')

  const choixDuLogiciel = (
    <label className="field choix-du-logiciel">
      <span>Logiciel</span>
      <select value={profil} onChange={(e) => {
        if (e.target.value === PROFIL_QUADRA.id) { setProfil(PROFIL_QUADRA.id); return }
        if (e.target.value === PROFIL_TRA.id) { setProfil(PROFIL_TRA.id); return }
        if (e.target.value === PROFIL_DELIMITE.id) {
          setProfil(PROFIL_DELIMITE.id)
          if (REGLAGES_D_EXPORT_PREVUS) lireLesCodesDesJournaux()
          return
        }
        const logiciel = e.target.value as ProfilDExport
        setProfil(logiciel)
        // Les réglages gardés sont ceux d'UN logiciel : un autre se relit, sa saisie repart de ce qu'il garde.
        if (REGLAGES_D_EXPORT_PREVUS) {
          setLecture({ etat: 'en_cours' })
          setSaisie(SAISIE_A_SAISIR)
          setEnregistrement({ enCours: false, fait: null, erreur: null })
          void lireLesReglages(logiciel, () => true)
        }
        // Le journal aussi : un export noté est celui d'UN logiciel.
        if (JOURNAL_DES_EXPORTS_PREVU) {
          setJournal({ etat: 'en_cours' })
          void lireLeJournal(logiciel)
        }
      }}>
        {PROFILS_D_EXPORT.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
        {PROFIL_QUADRA_OFFERT && <option value={PROFIL_QUADRA.id}>{PROFIL_QUADRA.libelle}</option>}
        {PROFIL_TRA_OFFERT && <option value={PROFIL_TRA.id}>{PROFIL_TRA.libelle}</option>}
        {PROFIL_DELIMITE_OFFERT && <option value={PROFIL_DELIMITE.id}>{PROFIL_DELIMITE.libelle}</option>}
      </select>
    </label>
  )

  return (
    <>
      <button
        className="btn btn-outline btn-sm"
        disabled={indisponible !== null}
        title={indisponible ?? 'Le FEC de l’exercice mis en forme pour le logiciel de l’expert-comptable, avec ou sans les justificatifs.'}
        onClick={ouvrir}
        aria-expanded={ouvert}
      >
        Exporter vers un logiciel comptable
      </button>
      {erreur && <p className="error-text" role="alert" style={{ flexBasis: '100%' }}>{erreur}</p>}
      {/* L'aperçu ouvert, une relecture de l'onglet revenue en partie : rien ne part tant qu'elle n'est pas refaite en entier. */}
      {ouvert && indisponible !== null && erreur === null && (
        <p className="error-text" role="alert" style={{ flexBasis: '100%' }}>Rien ne peut partir : {indisponible}.</p>
      )}
      {ouvert && horsDuPlan !== null && <p className="alerte-tva" role="note" style={{ flexBasis: '100%' }}>{horsDuPlan}</p>}
      {/* D'un exercice validé, chaque caractère remplacé se nomme avant le clic (EXPACD-Q2 (A)), sur les lignes qui partent dans
          le fichier d'ACD (REVUE-Q2 (A)) ; Quadra et le TRA nomment les leurs. */}
      {ouvert && instantane !== null && !estAPart(profil) && (
        <CaracteresRemplaces brutValide={instantane.brutValide} partent={partentDuFichier} cible="windows-1252" />
      )}
      {ouvert && instantane !== null && enLecture && (
        <div className="card carte-export-logiciel" aria-label="Export vers un logiciel comptable">
          <p className="muted" role="status">Lecture des réglages que le dossier garde pour ce logiciel…</p>
        </div>
      )}
      {ouvert && instantane !== null && profil === PROFIL_QUADRA.id && (
        <ExportVersQuadra dossierId={dossierId} nomDuFec={nomDuFec} instantane={instantane} fec={fecDesProfils} pieces={pieces}
          choixDuLogiciel={choixDuLogiciel} />
      )}
      {ouvert && instantane !== null && profil === PROFIL_TRA.id && (
        <ExportVersTra dossierId={dossierId} nomDuFec={nomDuFec} instantane={instantane} fec={fecDesProfils} pieces={pieces}
          choixDuLogiciel={choixDuLogiciel} />
      )}
      {ouvert && instantane !== null && profil === PROFIL_DELIMITE.id && (
        <ExportVersDelimite dossierId={dossierId} nomDuFec={nomDuFec} instantane={instantane} fec={fecDesProfils} pieces={pieces}
          choixDuLogiciel={choixDuLogiciel} exercice={bornes} gardes={REGLAGES_D_EXPORT_PREVUS ? lecture : null}
          exerciceValide={exerciceValide} />
      )}
      {ouvert && instantane !== null && !estAPart(profil) && misEnForme !== null && aExporter !== null && (
        <div className="card carte-export-logiciel" aria-label="Export vers un logiciel comptable">
          <div className="field-row aligne-bas" style={{ flexWrap: 'wrap', gap: 12 }}>
            {choixDuLogiciel}
            {REGLAGES_D_EXPORT_PREVUS ? (
              <label className="field">
                <span>Longueur des comptes ({LONGUEUR_DES_COMPTES_MIN} à {LONGUEUR_DES_COMPTES_MAX})</span>
                <input type="number" min={LONGUEUR_DES_COMPTES_MIN} max={LONGUEUR_DES_COMPTES_MAX} value={saisie.longueurDesComptes}
                  placeholder="à saisir" onChange={(e) => { const v = e.target.value; changerLaSaisie((s) => ({ ...s, longueurDesComptes: v })) }} />
              </label>
            ) : (
              <label className="field">
                <span>Longueur des comptes ({LONGUEUR_DES_COMPTES_MIN} à {LONGUEUR_DES_COMPTES_MAX})</span>
                <input type="number" min={LONGUEUR_DES_COMPTES_MIN} max={LONGUEUR_DES_COMPTES_MAX} value={longueur}
                  onChange={(e) => setLongueur(e.target.value)} />
              </label>
            )}
          </div>
          {REGLAGES_D_EXPORT_PREVUS ? (
            <>
              {lecture !== null && lecture.etat !== 'en_cours' && <p className="muted" role="note">{phraseDesReglagesGardes(lecture)}</p>}
              <p className="muted">La longueur des comptes est celle du dossier chez l’expert-comptable : le nombre de chiffres des comptes de son FEC.</p>
            </>
          ) : (
            <p className="muted">Huit caractères sont proposés, comme le FEC qu’ACD produit pour un BNC : réglez-les sur ceux du dossier chez l’expert-comptable.</p>
          )}

          <fieldset>
            <legend>Les journaux (nos codes → ceux du logiciel)</legend>
            <div className="field-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              {codes.map(({ code, libelle }) => REGLAGES_D_EXPORT_PREVUS ? (
                JOURNAUX_DE_L_APPLICATION.some((j) => j.code === code) && (
                  <label key={code} className="field">
                    <span>{code} — {libelle}</span>
                    <input value={saisie.journaux[code as JournalDeLApplication]} placeholder="à saisir"
                      aria-label={`Code du journal ${code} dans le logiciel`}
                      onChange={(e) => { const v = e.target.value; changerLaSaisie((s) => ({ ...s, journaux: { ...s.journaux, [code]: v } })) }} />
                  </label>
                )
              ) : (
                <label key={code} className="field">
                  <span>{code} — {libelle}</span>
                  <input value={journaux[code] ?? code} aria-label={`Code du journal ${code} dans le logiciel`}
                    onChange={(e) => setJournaux((j) => ({ ...j, [code]: e.target.value }))} />
                </label>
              ))}
            </div>
          </fieldset>

          {REGLAGES_D_EXPORT_PREVUS && (
            <fieldset>
              <legend>Les comptes de tiers{saisie.formeDesTiers === null ? ' — à saisir' : ''}</legend>
              {FORMES_DES_TIERS.map((f) => (
                <label key={f.id} style={{ display: 'block' }}>
                  <input type="radio" name="forme-des-tiers" checked={saisie.formeDesTiers === f.id}
                    onChange={() => changerLaSaisie((s) => ({ ...s, formeDesTiers: f.id }))} /> {f.libelle}
                </label>
              ))}
            </fieldset>
          )}

          {/* L'issue d'un enregistrement se dit même quand la relecture qui le suit ne revient pas (le bouton part alors avec
              elle) : une réponse perdue reste « peut-être enregistrés » (relecture adverse du 12/12/2026). */}
          {REGLAGES_D_EXPORT_PREVUS && (lus !== null || enregistrement.erreur !== null || enregistrement.fait !== null) && (
            <div className="enregistrement-des-reglages">
              {lus !== null && (
                <button className="btn btn-outline btn-sm" disabled={enregistrement.enCours || refusDeLaSaisie !== null || rienAEnregistrer}
                  onClick={() => { void enregistrerLesReglages() }}>
                  {enregistrement.enCours ? 'Enregistrement…' : 'Enregistrer ces réglages'}
                </button>
              )}
              {lus !== null && refusDeLaSaisie !== null && <p className="error-text">{refusDeLaSaisie}</p>}
              {/* Juste après un enregistrement réussi, « Réglages enregistrés » suffit (EXPQ4E-Q1). */}
              {refusDeLaSaisie === null && rienAEnregistrer && !enregistrement.fait && lus !== null
                && <p className="muted">{phraseDeRienAEnregistrer(lus.gardes)}</p>}
              {enregistrement.erreur && <p className="error-text" role="alert">{enregistrement.erreur}</p>}
              {enregistrement.fait && <p className="muted" role="status">{enregistrement.fait}</p>}
            </div>
          )}

          {misEnForme.ok && misEnForme.vingtDeux && (
            <fieldset>
              <legend>DateRglt, ModeRglt, NatOp et IdClient</legend>
              {QUATRE_CHAMPS_DANS_L_EXPORT.map((o) => (
                <label key={o.id} style={{ display: 'block' }}>
                  <input type="radio" name="quatre-champs" checked={quatreChamps === o.id} onChange={() => setQuatreChamps(o.id)} /> {o.libelle}
                </label>
              ))}
              <p className="muted">ModeRglt reste en toutes lettres : la table des lettres d’ACD n’est pas publiée, elle ne se devine pas.</p>
            </fieldset>
          )}

          {EXPORT_PAR_PERIODE_OFFERT && (
            <ChoixDeLaPeriodeExportee exercice={bornes} choix={choixDeLaPeriode} changer={changerLaPeriode} />
          )}
          {deLaPeriode && couverture !== null && (
            'etat' in couverture ? <p className="muted" role="status">Lecture des relevés contrôlés…</p>
              : !couverture.ok ? (
                <p role="note" className="alerte-tva">
                  Les relevés contrôlés n’ont pas pu se lire ({couverture.motif}) : rien n’est dit des mois que le relevé couvre.
                </p>
              ) : nonCouverts.length > 0 && <p role="note" className="alerte-tva">{phraseDesMoisNonCouverts(nonCouverts)}</p>
          )}
          <label style={{ display: 'block' }}>
            <input type="checkbox" checked={sansANouveaux} onChange={(e) => setSansANouveaux(e.target.checked)} /> Sans le journal des à-nouveaux
          </label>
          <label style={{ display: 'block' }}>
            <input type="checkbox" checked={avecJustificatifs} disabled={justificatifs === null}
              onChange={(e) => { void cocherLesJustificatifs(e.target.checked) }} /> Avec les justificatifs (une archive ZIP)
          </label>

          <p role="note">Un fichier importé deux fois double les écritures dans le logiciel : il ne détecte pas les doublons.</p>
          {/* Le journal des exports (EXP-Q3 (A)) : des attentions, jamais un refus ; drapeau baissé, la phrase d'hier. */}
          {JOURNAL_DES_EXPORTS_PREVU ? periode.ok && (
            <div aria-label="Le journal des exports">
              {journal === null || journal.etat === 'en_cours'
                ? <p className="muted" role="status">Lecture du journal des exports…</p>
                : attentionsDuJournal(journal, periode, empreintesCourantes, utilisateur).map((a) => (
                  <p key={a.cle} role="note" className={a.attention ? 'alerte-tva' : 'muted'}>{a.texte}</p>
                ))}
            </div>
          ) : deLaPeriode && (
            <p role="note">L’application ne garde pas encore la trace des périodes déjà exportées : notez celle-ci, et n’importez pas deux fois une même période.</p>
          )}
          <p role="note">Les à-nouveaux du fichier peuvent doubler ceux que le logiciel tient déjà : cochez « Sans le journal des à-nouveaux » s’il les a.</p>

          {!aExporter.ok ? (
            <div role="alert">
              <p className="error-text">Rien ne peut partir :</p>
              <ul>{aExporter.refus.map((r) => <li key={r} className="error-text">{r}</li>)}</ul>
            </div>
          ) : (
            <>
              <p>{accorder(aExporter.ecritures, 'écriture')}, {accorder(aExporter.lignes, 'ligne')}, {aExporter.vingtDeux ? 'vingt-deux' : 'dix-huit'} colonnes, en Windows-1252.</p>
              {tranche !== null && periode.ok && (
                <div aria-label="La période exportée">
                  <p>{phraseDeLaPeriode(periode.libelle, tranche)}</p>
                  <p className="muted">{phraseDesNumeros(tranche, exerciceValide)}</p>
                  <p className="muted">Le fichier : {nomDuFichier}</p>
                </div>
              )}
              <div className="table-scroll">
                <table>
                  <caption>Les journaux tels qu’ils partiront</caption>
                  <thead><tr><th>Dans l’application</th><th>Dans le fichier</th><th>Libellé</th></tr></thead>
                  <tbody>{aExporter.journaux.map((j) => <tr key={j.nous}><td>{j.nous}</td><td>{j.eux}</td><td>{j.libelle}</td></tr>)}</tbody>
                </table>
              </div>
              {/* Plusieurs de nos journaux sous un même code : un seul libellé dans le fichier, dit avant le clic (EXPACD-Q1 (A)). */}
              {aExporter.reunis.map((r) => <p key={r.eux} role="note">{phraseDesJournauxReunis(r)}</p>)}
              <div className="table-scroll">
                <table>
                  <caption>Les comptes tels qu’ils partiront</caption>
                  <thead><tr><th>Dans l’application</th><th>Dans le fichier</th></tr></thead>
                  <tbody>{aExporter.comptes.map((c) => <tr key={c.nous}><td>{c.nous}</td><td>{c.eux}</td></tr>)}</tbody>
                </table>
              </div>
              {avecJustificatifs && justificatifs !== null && (
                <div>
                  <p>
                    {accorderLeGroupe(justificatifs.aJoindre.length, 'justificatif[s] [part|partent]')}, chacun sous la référence de sa pièce ;
                    {' '}{accorderLeGroupe(justificatifs.ecrituresSansJustificatif, 'écriture[s] [n’en a|n’en ont] pas')} (le relevé, la caisse, une dotation…) ;
                    {' '}{phraseDuPoids(poids)}
                  </p>
                  {justificatifs.ecartes.length > 0 && (
                    <ul>{justificatifs.ecartes.map((e) => <li key={e}>{e}</li>)}</ul>
                  )}
                </div>
              )}
            </>
          )}

          <button className="btn btn-primary btn-sm"
            disabled={enCours || indisponible !== null || !aExporter.ok || (avecJustificatifs && poids === 'en_cours')} onClick={exporter}>
            {enCours ? 'Export…' : avecJustificatifs ? 'Télécharger l’archive' : 'Télécharger le fichier'}
          </button>
        </div>
      )}
      {fait && <p className="muted" role="status" style={{ flexBasis: '100%' }}>{fait}</p>}
    </>
  )
}

// LE CHOIX DE LA PÉRIODE (EXP-Q3 (A)) : l'exercice entier, un de ses mois, un de ses trimestres, ou des bornes saisies — jugées
// par `jugerLaPeriode`, leur refus dit par l'aperçu. Une seule liste, l'exercice entier en tête.
function ChoixDeLaPeriodeExportee({ exercice, choix, changer }: {
  exercice: BornesDeLExercice
  choix: ChoixDeLaPeriode
  changer: (choix: ChoixDeLaPeriode) => void
}) {
  const mois = useMemo(() => moisDeLExercice(exercice), [exercice])
  const trimestres = useMemo(() => trimestresDeLExercice(exercice), [exercice])
  const valeur = choix.sorte === 'mois' ? `mois:${choix.mois}` : choix.sorte === 'trimestre' ? `trimestre:${choix.rang}` : choix.sorte
  function choisir(v: string) {
    if (v === 'exercice') changer({ sorte: 'exercice' })
    else if (v === 'bornes') changer({ sorte: 'bornes', du: '', au: '' })
    else if (v.startsWith('mois:')) changer({ sorte: 'mois', mois: v.slice(5) })
    else if (v.startsWith('trimestre:')) changer({ sorte: 'trimestre', rang: Number(v.slice(10)) })
  }
  return (
    <fieldset>
      <legend>La période</legend>
      <div className="field-row aligne-bas" style={{ flexWrap: 'wrap', gap: 12 }}>
        <label className="field">
          <span>Écritures exportées</span>
          <select value={valeur} onChange={(e) => choisir(e.target.value)}>
            <option value="exercice">Exercice entier</option>
            {trimestres.map((t) => <option key={t.rang} value={`trimestre:${t.rang}`}>{t.libelle}</option>)}
            {mois.map((m) => <option key={m.mois} value={`mois:${m.mois}`}>{m.libelle}</option>)}
            <option value="bornes">Du … au … (dans l’exercice)</option>
          </select>
        </label>
        {choix.sorte === 'bornes' && (
          <>
            <label className="field">
              <span>Du</span>
              <input type="date" min={exercice.debut} max={exercice.fin} value={choix.du}
                onChange={(e) => changer({ sorte: 'bornes', du: e.target.value, au: choix.au })} />
            </label>
            <label className="field">
              <span>Au</span>
              <input type="date" min={exercice.debut} max={exercice.fin} value={choix.au}
                onChange={(e) => changer({ sorte: 'bornes', du: choix.du, au: e.target.value })} />
            </label>
          </>
        )}
      </div>
      <p className="muted">Une période reste dans l’exercice ; ses écritures partent telles que dans le fichier de l’exercice entier.</p>
    </fieldset>
  )
}

// LA SECTION DU PROFIL QUADRA (EXP3). Chaque réglage part « à saisir » — ni encodage, ni fin d'enregistrement, ni longueur,
// ni code de journal préchoisi : la fiche de Cegid ne les fixe pas (lib/profilQuadra.ts) — et l'export se refuse en nommant
// ce qui manque. L'aperçu dit avant le clic ce que la largeur fixe coupe et ce que l'enregistrement `M` ne porte pas. Avec
// les justificatifs, leur nom s'écrit dans le fichier une fois leur type lu : l'archive les télécharge, puis compose.
function ExportVersQuadra({ dossierId, nomDuFec, instantane, fec, pieces, choixDuLogiciel }: {
  dossierId: string
  nomDuFec: string
  instantane: FecDesProfils
  fec: () => { contenu: string; numerotation: NumerotationFec } | null
  pieces: readonly PieceDesJustificatifs[]
  choixDuLogiciel: ReactNode
}) {
  const exportQuadraEnCours = useRef(false)
  const [encodage, setEncodage] = useState<EncodageQuadra | null>(null)
  const [finDEnregistrement, setFinDEnregistrement] = useState<FinDEnregistrementQuadra | null>(null)
  const [longueur, setLongueur] = useState('')
  const [journaux, setJournaux] = useState<Record<string, string>>({})
  const [sansANouveaux, setSansANouveaux] = useState(false)
  const partent = useMemo(() => lignesQuiPartent(sansANouveaux), [sansANouveaux])
  // D'un exercice validé, en ASCII strict, le texte se remplace vers l'ASCII depuis le FEC d'avant tout remplacement (EXPACD2-Q1
  // (A)) ; sinon celui de l'onglet, déjà sans caractère hors de Windows-1252. Le même calcul à chaque rendu : l'aperçu est le fichier.
  const cible: CibleDesRemplacements = encodage === 'ascii' ? 'ascii' : 'windows-1252'
  const texte = useMemo(
    () => instantane.brutValide !== null && cible === 'ascii' ? remplacerHorsDe(instantane.brutValide, 'ascii').texte : instantane.contenu,
    [instantane, cible])
  const [avecJustificatifs, setAvecJustificatifs] = useState(false)
  const [poids, setPoids] = useState<PoidsDesJustificatifs | PoidsInconnu>('a_mesurer')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)

  const codes = useMemo(() => journauxDuFec(instantane.contenu), [instantane])
  const reglages = useMemo(() => {
    const t = longueur.trim()
    return {
      encodage, finDEnregistrement, journaux, sansANouveaux,
      longueurDesComptes: t === '' ? null : /^[0-9]{1,2}$/.test(t) ? Number(t) : Number.NaN,
    }
  }, [encodage, finDEnregistrement, journaux, sansANouveaux, longueur])
  const misEnForme = useMemo(() => mettreEnFormePourQuadra(texte, reglages), [texte, reglages])
  const justificatifs = useMemo(
    () => misEnForme.ok ? justificatifsDeLExportQuadra(dossierId, instantane.numerotation, pieces, misEnForme.numeros) : null,
    [dossierId, instantane, misEnForme, pieces],
  )
  const nomDuFichier = nomDuFichierQuadra(nomDuFec)

  async function cocherLesJustificatifs(coche: boolean) {
    setAvecJustificatifs(coche)
    if (!coche || justificatifs === null) return
    setPoids('en_cours')
    setPoids(await mesurerLesJustificatifs(dossierId, justificatifs.aJoindre))
  }

  async function exporter() {
    if (exportQuadraEnCours.current || !misEnForme.ok) return
    exportQuadraEnCours.current = true
    setErreur(null)
    setFait(null)
    setEnCours(true)
    try {
      // Les écritures ont-elles bougé depuis l'aperçu ? Le fichier ne part que tel que l'écran l'a montré.
      const maintenant = fec()
      if (maintenant === null || maintenant.contenu !== instantane.contenu) {
        setErreur('Les écritures ont changé depuis l’aperçu : refermez puis rouvrez l’export, et relancez-le.')
        return
      }
      if (!avecJustificatifs) {
        await telecharger(nomDuFichier, misEnForme.octets, 'text/plain')
        setFait(`Fichier téléchargé : ${accorder(misEnForme.ecritures, 'écriture')}, ${accorder(misEnForme.lignes, 'ligne')}.`)
        return
      }
      if (justificatifs === null) return
      const issue = await fabriquerLArchiveNommee(dossierId, justificatifs.aJoindre, nomDuJustificatifQuadra, (noms) => {
        const avecNoms = mettreEnFormePourQuadra(texte, reglages, noms)
        return avecNoms.ok ? { ok: true, nom: nomDuFichier, octets: avecNoms.octets } : { ok: false, message: avecNoms.refus.join(' ') }
      }, new Date(), 'son nom ne tient pas en huit caractères et une extension de trois.')
      if (!issue.ok) { setErreur(issue.message); return }
      await telecharger(nomDeLArchive(nomDuFichier), issue.bilan.zip, 'application/zip')
      const manquants = [...justificatifs.ecartes, ...issue.bilan.manquants]
      setFait(`Archive téléchargée : le fichier d’écritures et ${accorder(issue.bilan.joints, 'justificatif')}, chacun nommé dans le fichier`
        + (manquants.length > 0 ? ` — ${accorderLeGroupe(manquants.length, 'justificatif[s] [n’y est|n’y sont] PAS')} : ${manquants.join(' ')}` : '.'))
    } catch (e) {
      setErreur(`Rien n’est parti : ${messageErreur(e, 'l’export a été interrompu.')}`)
    } finally {
      exportQuadraEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <>
    <CaracteresRemplaces brutValide={instantane.brutValide} partent={partent} cible={cible} />
    <div className="card carte-export-logiciel" aria-label="Export vers un logiciel comptable">
      <div className="field-row aligne-bas" style={{ flexWrap: 'wrap', gap: 12 }}>
        {choixDuLogiciel}
        <label className="field">
          <span>Longueur des comptes ({LONGUEUR_DES_COMPTES_QUADRA_MIN} à {LONGUEUR_DES_COMPTES_QUADRA_MAX})</span>
          <input type="number" min={LONGUEUR_DES_COMPTES_QUADRA_MIN} max={LONGUEUR_DES_COMPTES_QUADRA_MAX} value={longueur}
            placeholder="à saisir" onChange={(e) => setLongueur(e.target.value)} />
        </label>
      </div>
      <p className="muted">Ces réglages ne sont pas mémorisés pour ce logiciel (seul ACD les mémorise). Aucun choix n’est rempli d’avance — la fiche de Cegid ne fixe ni l’encodage, ni la fin d’enregistrement.</p>

      <fieldset>
        <legend>L’encodage{encodage === null ? ' — à saisir' : ''}</legend>
        {ENCODAGES_QUADRA.map((o) => (
          <label key={o.id} style={{ display: 'block' }}>
            <input type="radio" name="encodage-quadra" checked={encodage === o.id} onChange={() => setEncodage(o.id)} /> {o.libelle}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>La fin d’enregistrement{finDEnregistrement === null ? ' — à saisir' : ''}</legend>
        {FINS_D_ENREGISTREMENT_QUADRA.map((o) => (
          <label key={o.id} style={{ display: 'block' }}>
            <input type="radio" name="fin-quadra" checked={finDEnregistrement === o.id} onChange={() => setFinDEnregistrement(o.id)} /> {o.libelle}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Les journaux (nos codes → ceux du dossier Quadra, une ou deux lettres ou chiffres)</legend>
        <div className="field-row" style={{ flexWrap: 'wrap', gap: 12 }}>
          {codes.filter((c) => !(sansANouveaux && c.code === 'AN')).map(({ code, libelle }) => (
            <label key={code} className="field">
              <span>{code} — {libelle}</span>
              <input value={journaux[code] ?? ''} placeholder="à saisir" aria-label={`Code du journal ${code} dans le dossier Quadra`}
                onChange={(e) => { const v = e.target.value; setJournaux((j) => ({ ...j, [code]: v })) }} />
            </label>
          ))}
        </div>
      </fieldset>

      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={sansANouveaux} onChange={(e) => setSansANouveaux(e.target.checked)} /> Sans le journal des à-nouveaux
      </label>
      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={avecJustificatifs} onChange={(e) => { void cocherLesJustificatifs(e.target.checked) }} /> Avec les justificatifs (une archive ZIP)
      </label>

      <p role="note">Un fichier importé deux fois double les écritures dans le logiciel.</p>
      <p role="note">Les comptes auxiliaires, le lettrage, DateRglt, ModeRglt, NatOp et IdClient n’ont pas de place dans l’enregistrement d’écriture de Quadra : ils ne partent pas.</p>

      {!misEnForme.ok ? (
        <div role="alert">
          <p className="error-text">Rien ne peut partir :</p>
          <ul>{misEnForme.refus.map((r) => <li key={r} className="error-text">{r}</li>)}</ul>
        </div>
      ) : (
        <>
          <p>{accorder(misEnForme.ecritures, 'écriture')}, {accorder(misEnForme.lignes, 'ligne')}, à largeur fixe, en {encodage === 'ascii' ? 'ASCII strict' : 'Windows-1252'}.</p>
          <ul>
            <li>{accorderLeGroupe(misEnForme.libellesCoupes, 'libellé[s] coupé[s]')} à trente caractères, {accorder(misEnForme.piecesCoupees, 'numéro')} de pièce à vingt.</li>
            {/* EXPR-Q1 (A) : la forme courte de la pièce du compte personnel, propre à ce profil ; le FEC garde la sienne. */}
            {misEnForme.referencesPersonnellesRaccourcies > 0 && (
              <li>
                {accorderLeGroupe(misEnForme.referencesPersonnellesRaccourcies, 'ligne[s] d’une cotisation payée du compte personnel : [sa|leur] pièce')}
                {' '}« Compte personnel du JJ/MM/AAAA » s’écrit « Perso du JJ/MM/AAAA » dans ce fichier ; le FEC et la piste d’audit
                {' '}gardent la référence d’origine.
              </li>
            )}
            <li>{accorderLeGroupe(misEnForme.auxiliairesNonRepris, 'ligne[s] [perd son|perdent leur] compte auxiliaire et [reste|restent] sur [son|leur] compte collectif')} ; {accorderLeGroupe(misEnForme.lettragesNonRepris, 'ligne[s] lettrée[s] [part|partent] sans [son|leur] lettrage')}.</li>
          </ul>
          <div className="table-scroll">
            <table>
              <caption>Les journaux tels qu’ils partiront</caption>
              <thead><tr><th>Dans l’application</th><th>Dans le fichier</th><th>Libellé</th></tr></thead>
              <tbody>{misEnForme.journaux.map((j) => <tr key={j.nous}><td>{j.nous}</td><td>{j.eux}</td><td>{j.libelle}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-scroll">
            <table>
              <caption>Les comptes tels qu’ils partiront</caption>
              <thead><tr><th>Dans l’application</th><th>Dans le fichier</th></tr></thead>
              <tbody>{misEnForme.comptes.map((c) => <tr key={c.nous}><td>{c.nous}</td><td>{c.eux}</td></tr>)}</tbody>
            </table>
          </div>
          {avecJustificatifs && justificatifs !== null && (
            <div>
              <p>
                {accorderLeGroupe(justificatifs.aJoindre.length, 'justificatif[s] [part|partent]')} à côté du fichier, chacun sous l’empreinte courte de sa pièce,
                {' '}son nom écrit dans le fichier une fois son type lu ;
                {' '}{accorderLeGroupe(justificatifs.ecrituresSansJustificatif, 'écriture[s] [n’en a|n’en ont] pas')} ; {phraseDuPoids(poids)}
              </p>
              {justificatifs.ecartes.length > 0 && <ul>{justificatifs.ecartes.map((e) => <li key={e}>{e}</li>)}</ul>}
            </div>
          )}
        </>
      )}

      <button className="btn btn-primary btn-sm" disabled={enCours || !misEnForme.ok || (avecJustificatifs && poids === 'en_cours')} onClick={exporter}>
        {enCours ? 'Export…' : avecJustificatifs ? 'Télécharger l’archive' : 'Télécharger le fichier'}
      </button>
      {erreur && <p className="error-text" role="alert">{erreur}</p>}
      {fait && <p className="muted" role="status">{fait}</p>}
    </div>
    </>
  )
}

// LA SECTION DU PROFIL TRA (EXP4). Chaque réglage part « à saisir » — ni encodage, ni fin d'enregistrement, ni longueur, ni
// produit, ni origine, ni analytique, ni numéro de pièce, ni rien de nos journaux dans le dossier Cegid : la description de
// Cegid ne les fixe pas (lib/profilTra.ts) — et l'export se refuse en nommant ce qui manque. L'aperçu dit avant le clic ce que
// la largeur fixe coupe et ce que l'enregistrement d'écriture ne porte pas. Avec les justificatifs, leur chemin se demande, et
// leur nom s'écrit dans le fichier une fois leur type lu : l'archive les télécharge, puis compose.
function ExportVersTra({ dossierId, nomDuFec, instantane, fec, pieces, choixDuLogiciel }: {
  dossierId: string
  nomDuFec: string
  instantane: FecDesProfils
  fec: () => { contenu: string; numerotation: NumerotationFec } | null
  pieces: readonly PieceDesJustificatifs[]
  choixDuLogiciel: ReactNode
}) {
  const exportTraEnCours = useRef(false)
  const [encodage, setEncodage] = useState<EncodageTra | null>(null)
  const [finDEnregistrement, setFinDEnregistrement] = useState<FinDEnregistrementTra | null>(null)
  const [longueur, setLongueur] = useState('')
  const [produit, setProduit] = useState<ProduitTra | null>(null)
  const [origine, setOrigine] = useState<OrigineTra | null>(null)
  const [nouvelleAnalytique, setNouvelleAnalytique] = useState<NouvelleAnalytiqueTra | null>(null)
  const [numeroDePiece, setNumeroDePiece] = useState<NumeroDePieceTra | null>(null)
  const [journaux, setJournaux] = useState<Record<string, JournalTra>>({})
  const [sansANouveaux, setSansANouveaux] = useState(false)
  const partent = useMemo(() => lignesQuiPartent(sansANouveaux), [sansANouveaux])
  // D'un exercice validé, en ASCII strict, le texte se remplace vers l'ASCII depuis le FEC d'avant tout remplacement (EXPACD2-Q1
  // (A)) ; sinon celui de l'onglet, déjà sans caractère hors de Windows-1252. Le même calcul à chaque rendu : l'aperçu est le fichier.
  const cible: CibleDesRemplacements = encodage === 'ascii' ? 'ascii' : 'windows-1252'
  const texte = useMemo(
    () => instantane.brutValide !== null && cible === 'ascii' ? remplacerHorsDe(instantane.brutValide, 'ascii').texte : instantane.contenu,
    [instantane, cible])
  const [modeDuChemin, setModeDuChemin] = useState<'nom_seul' | 'dossier' | null>(null)
  const [dossierDesJustificatifs, setDossierDesJustificatifs] = useState('')
  const [avecJustificatifs, setAvecJustificatifs] = useState(false)
  const [poids, setPoids] = useState<PoidsDesJustificatifs | PoidsInconnu>('a_mesurer')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)

  const codes = useMemo(() => journauxDuFec(instantane.contenu), [instantane])
  const reglages = useMemo(() => {
    const t = longueur.trim()
    return {
      encodage, finDEnregistrement, produit, origine, nouvelleAnalytique, numeroDePiece, journaux, sansANouveaux,
      longueurDesComptes: t === '' ? null : /^[0-9]{1,2}$/.test(t) ? Number(t) : Number.NaN,
      cheminDesJustificatifs: modeDuChemin === null ? null
        : modeDuChemin === 'nom_seul' ? { mode: 'nom_seul' as const } : { mode: 'dossier' as const, dossier: dossierDesJustificatifs },
    }
  }, [encodage, finDEnregistrement, produit, origine, nouvelleAnalytique, numeroDePiece, journaux, sansANouveaux, longueur, modeDuChemin,
    dossierDesJustificatifs])
  const misEnForme = useMemo(() => mettreEnFormePourTra(texte, reglages, { avecJustificatifs }), [texte, reglages, avecJustificatifs])
  // Les justificatifs du profil commun : chaque pièce citée, une fois, sous sa référence neutre.
  const justificatifs = useMemo(
    () => misEnForme.ok ? justificatifsDeLExport(dossierId, instantane.numerotation, pieces, misEnForme.numeros) : null,
    [dossierId, instantane, misEnForme, pieces],
  )
  const nomDuFichier = nomDuFichierTra(nomDuFec)

  function changerLeJournal(code: string, changement: Partial<JournalTra>) {
    setJournaux((j) => ({ ...j, [code]: { ...(j[code] ?? JOURNAL_TRA_A_SAISIR), ...changement } }))
  }

  async function cocherLesJustificatifs(coche: boolean) {
    setAvecJustificatifs(coche)
    if (!coche) return
    // Le poids se mesure sur les justificatifs que l'aperçu sans eux désigne déjà : le chemin à saisir ne les change pas.
    const sansEux = mettreEnFormePourTra(texte, reglages, { avecJustificatifs: false })
    if (!sansEux.ok) return
    setPoids('en_cours')
    setPoids(await mesurerLesJustificatifs(dossierId, justificatifsDeLExport(dossierId, instantane.numerotation, pieces, sansEux.numeros).aJoindre))
  }

  async function exporter() {
    if (exportTraEnCours.current || !misEnForme.ok) return
    exportTraEnCours.current = true
    setErreur(null)
    setFait(null)
    setEnCours(true)
    try {
      // Les écritures ont-elles bougé depuis l'aperçu ? Le fichier ne part que tel que l'écran l'a montré.
      const maintenant = fec()
      if (maintenant === null || maintenant.contenu !== instantane.contenu) {
        setErreur('Les écritures ont changé depuis l’aperçu : refermez puis rouvrez l’export, et relancez-le.')
        return
      }
      if (!avecJustificatifs) {
        await telecharger(nomDuFichier, misEnForme.octets, 'text/plain')
        setFait(`Fichier téléchargé : ${accorder(misEnForme.ecritures, 'écriture')}, ${accorder(misEnForme.lignes, 'ligne')}.`)
        return
      }
      if (justificatifs === null) return
      const issue = await fabriquerLArchiveNommee(dossierId, justificatifs.aJoindre, nomDuJustificatifTra, (noms) => {
        const avecNoms = mettreEnFormePourTra(texte, reglages, { avecJustificatifs: true, joints: noms })
        return avecNoms.ok ? { ok: true, nom: nomDuFichier, octets: avecNoms.octets } : { ok: false, message: avecNoms.refus.join(' ') }
      }, new Date(), 'son nom ne se compose pas de la référence de sa pièce et d’une extension de trois caractères.')
      if (!issue.ok) { setErreur(issue.message); return }
      await telecharger(nomDeLArchiveTra(nomDuFec), issue.bilan.zip, 'application/zip')
      const manquants = [...justificatifs.ecartes, ...issue.bilan.manquants]
      setFait(`Archive téléchargée : le fichier d’écritures et ${accorder(issue.bilan.joints, 'justificatif')}, chacun nommé dans le fichier`
        + (manquants.length > 0 ? ` — ${accorderLeGroupe(manquants.length, 'justificatif[s] [n’y est|n’y sont] PAS')} : ${manquants.join(' ')}` : '.'))
    } catch (e) {
      setErreur(`Rien n’est parti : ${messageErreur(e, 'l’export a été interrompu.')}`)
    } finally {
      exportTraEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <>
    <CaracteresRemplaces brutValide={instantane.brutValide} partent={partent} cible={cible} />
    <div className="card carte-export-logiciel" aria-label="Export vers un logiciel comptable">
      <div className="field-row aligne-bas" style={{ flexWrap: 'wrap', gap: 12 }}>
        {choixDuLogiciel}
        <label className="field">
          <span>Longueur des comptes ({LONGUEUR_DES_COMPTES_TRA_MIN} à {LONGUEUR_DES_COMPTES_TRA_MAX})</span>
          <input type="number" min={LONGUEUR_DES_COMPTES_TRA_MIN} max={LONGUEUR_DES_COMPTES_TRA_MAX} value={longueur}
            placeholder="à saisir" onChange={(e) => setLongueur(e.target.value)} />
        </label>
        <label className="field">
          <span>Produit qui génère le fichier</span>
          <select aria-label="Produit qui génère le fichier" value={produit ?? ''}
            onChange={(e) => setProduit(PRODUITS_TRA.find((o) => o.id === e.target.value)?.id ?? null)}>
            <option value="">à saisir</option>
            {PRODUITS_TRA.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Origine du fichier</span>
          <select aria-label="Origine du fichier" value={origine ?? ''}
            onChange={(e) => setOrigine(ORIGINES_TRA.find((o) => o.id === e.target.value)?.id ?? null)}>
            <option value="">à saisir</option>
            {ORIGINES_TRA.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Gestion de l’analytique du dossier</span>
          <select aria-label="Gestion de l’analytique du dossier" value={nouvelleAnalytique ?? ''}
            onChange={(e) => setNouvelleAnalytique(NOUVELLES_ANALYTIQUES_TRA.find((o) => o.id === e.target.value)?.id ?? null)}>
            <option value="">à saisir</option>
            {NOUVELLES_ANALYTIQUES_TRA.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
          </select>
        </label>
      </div>
      <p className="muted">Ces réglages ne sont pas mémorisés pour ce logiciel (seul ACD les mémorise). Aucun choix n’est rempli d’avance — la description du fichier TRA de Cegid ne fixe ni l’encodage, ni la fin d’enregistrement, ni ce que l’application est pour le logiciel.</p>

      <fieldset>
        <legend>L’encodage{encodage === null ? ' — à saisir' : ''}</legend>
        {ENCODAGES_TRA.map((o) => (
          <label key={o.id} style={{ display: 'block' }}>
            <input type="radio" name="encodage-tra" checked={encodage === o.id} onChange={() => setEncodage(o.id)} /> {o.libelle}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>La fin d’enregistrement{finDEnregistrement === null ? ' — à saisir' : ''}</legend>
        {FINS_D_ENREGISTREMENT_TRA.map((o) => (
          <label key={o.id} style={{ display: 'block' }}>
            <input type="radio" name="fin-tra" checked={finDEnregistrement === o.id} onChange={() => setFinDEnregistrement(o.id)} /> {o.libelle}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Le numéro de pièce des écritures{numeroDePiece === null ? ' — à saisir' : ''}</legend>
        {NUMEROS_DE_PIECE_TRA.map((o) => (
          <label key={o.id} style={{ display: 'block' }}>
            <input type="radio" name="numero-de-piece-tra" checked={numeroDePiece === o.id} onChange={() => setNumeroDePiece(o.id)} /> {o.libelle}
          </label>
        ))}
      </fieldset>
      {codes.filter((c) => !(sansANouveaux && c.code === 'AN')).map(({ code, libelle }) => {
        const j = journaux[code] ?? JOURNAL_TRA_A_SAISIR
        return (
          <fieldset key={code}>
            <legend>Le journal {code} — {libelle}, dans le dossier Cegid</legend>
            <div className="field-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <label className="field">
                <span>Code (une à trois lettres ou chiffres)</span>
                <input value={j.code} placeholder="à saisir" aria-label={`Code du journal ${code} dans le dossier Cegid`}
                  onChange={(e) => changerLeJournal(code, { code: e.target.value })} />
              </label>
              <label className="field">
                <span>Libellé</span>
                <input value={j.libelle} placeholder="à saisir" aria-label={`Libellé du journal ${code} dans le dossier Cegid`}
                  onChange={(e) => changerLeJournal(code, { libelle: e.target.value })} />
              </label>
              <label className="field">
                <span>Nature</span>
                <select value={j.nature ?? ''} aria-label={`Nature du journal ${code} dans le dossier Cegid`}
                  onChange={(e) => changerLeJournal(code, { nature: NATURES_DE_JOURNAL_TRA.find((o) => o.id === e.target.value)?.id ?? null })}>
                  <option value="">à saisir</option>
                  {NATURES_DE_JOURNAL_TRA.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Nature du mouvement de ses écritures</span>
                <select value={j.typeDePiece ?? ''} aria-label={`Nature du mouvement des écritures du journal ${code}`}
                  onChange={(e) => changerLeJournal(code, { typeDePiece: TYPES_DE_PIECE_TRA.find((o) => o.id === e.target.value)?.id ?? null })}>
                  <option value="">à saisir</option>
                  {TYPES_DE_PIECE_TRA.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
                </select>
              </label>
              {j.nature !== null && NATURES_A_CONTREPARTIE.includes(j.nature) && (
                <label className="field">
                  <span>Compte de contrepartie automatique</span>
                  <input value={j.contrepartie} placeholder="à saisir" aria-label={`Compte de contrepartie du journal ${code}`}
                    onChange={(e) => changerLeJournal(code, { contrepartie: e.target.value })} />
                </label>
              )}
            </div>
          </fieldset>
        )
      })}

      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={sansANouveaux} onChange={(e) => setSansANouveaux(e.target.checked)} /> Sans le journal des à-nouveaux
      </label>
      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={avecJustificatifs} onChange={(e) => { void cocherLesJustificatifs(e.target.checked) }} /> Avec les justificatifs (une archive ZIP)
      </label>
      {avecJustificatifs && (
        <fieldset>
          <legend>Le chemin des justificatifs dans le fichier{modeDuChemin === null ? ' — à saisir' : ''}</legend>
          <label style={{ display: 'block' }}>
            <input type="radio" name="chemin-tra" checked={modeDuChemin === 'nom_seul'} onChange={() => setModeDuChemin('nom_seul')} /> Le nom du fichier seul
          </label>
          <label style={{ display: 'block' }}>
            <input type="radio" name="chemin-tra" checked={modeDuChemin === 'dossier'} onChange={() => setModeDuChemin('dossier')} /> Un dossier, puis le nom du fichier
          </label>
          {modeDuChemin === 'dossier' && (
            <label className="field">
              <span>Le dossier où l’archive sera décompressée, terminé par son séparateur</span>
              <input value={dossierDesJustificatifs} placeholder="à saisir" aria-label="Dossier des justificatifs"
                onChange={(e) => setDossierDesJustificatifs(e.target.value)} />
            </label>
          )}
        </fieldset>
      )}

      <p role="note">Un fichier importé deux fois double les écritures dans le logiciel.</p>
      <p role="note">Les comptes auxiliaires, le lettrage, DateRglt, ModeRglt, NatOp et IdClient n’ont pas de place dans l’écriture du fichier TRA : ils ne partent pas.</p>

      {!misEnForme.ok ? (
        <div role="alert">
          <p className="error-text">Rien ne peut partir :</p>
          <ul>{misEnForme.refus.map((r) => <li key={r} className="error-text">{r}</li>)}</ul>
        </div>
      ) : (
        <>
          <p>{accorder(misEnForme.ecritures, 'écriture')}, {accorder(misEnForme.lignes, 'ligne')}, à largeur fixe, en {encodage === 'ascii' ? 'ASCII strict' : 'Windows-1252'}.</p>
          <ul>
            <li>{accorderLeGroupe(misEnForme.libellesCoupes, 'libellé[s] coupé[s]')} à trente-cinq caractères, {accorder(misEnForme.piecesCoupees, 'pièce')} aussi.</li>
            <li>{accorderLeGroupe(misEnForme.auxiliairesNonRepris, 'ligne[s] [perd son|perdent leur] compte auxiliaire et [reste|restent] sur [son|leur] compte collectif')} ; {accorderLeGroupe(misEnForme.lettragesNonRepris, 'ligne[s] lettrée[s] [part|partent] sans [son|leur] lettrage')}.</li>
          </ul>
          <div className="table-scroll">
            <table>
              <caption>Les journaux tels qu’ils partiront</caption>
              <thead><tr><th>Dans l’application</th><th>Dans le fichier</th><th>Libellé</th><th>Nature</th><th>Mouvement</th></tr></thead>
              <tbody>{misEnForme.journaux.map((j) => <tr key={j.nous}><td>{j.nous}</td><td>{j.eux}</td><td>{j.libelle}</td><td>{j.nature}</td><td>{j.typeDePiece}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-scroll">
            <table>
              <caption>Les comptes tels qu’ils partiront</caption>
              <thead><tr><th>Dans l’application</th><th>Dans le fichier</th></tr></thead>
              <tbody>{misEnForme.comptes.map((c) => <tr key={c.nous}><td>{c.nous}</td><td>{c.eux}</td></tr>)}</tbody>
            </table>
          </div>
          {avecJustificatifs && justificatifs !== null && (
            <div>
              <p>
                {accorderLeGroupe(justificatifs.aJoindre.length, 'justificatif[s] [part|partent]')} à côté du fichier, chacun sous la référence de sa pièce,
                {' '}son chemin écrit dans le fichier une fois son type lu ;
                {' '}{accorderLeGroupe(justificatifs.ecrituresSansJustificatif, 'écriture[s] [n’en a|n’en ont] pas')} ; {phraseDuPoids(poids)}
              </p>
              {justificatifs.ecartes.length > 0 && <ul>{justificatifs.ecartes.map((e) => <li key={e}>{e}</li>)}</ul>}
            </div>
          )}
        </>
      )}

      <button className="btn btn-primary btn-sm" disabled={enCours || !misEnForme.ok || (avecJustificatifs && poids === 'en_cours')} onClick={exporter}>
        {enCours ? 'Export…' : avecJustificatifs ? 'Télécharger l’archive' : 'Télécharger le fichier'}
      </button>
      {erreur && <p className="error-text" role="alert">{erreur}</p>}
      {fait && <p className="muted" role="status">{fait}</p>}
    </div>
    </>
  )
}

// LA SECTION DU PROFIL « TEXTE DÉLIMITÉ PARAMÉTRABLE » (EXP5, lib/profilDelimite.ts). Chaque réglage part « à choisir » ; un
// préréglage en remplit une partie d'après la documentation publique d'un éditeur, modifiable, sous la phrase « à éprouver » ;
// la longueur des comptes reste à saisir ; les codes des journaux viennent des réglages que le dossier garde pour ACD (EXP-Q4),
// lus par la section parente, sinon « à saisir » — jamais les nôtres. Avant le clic : les refus, ou l'aperçu des cinq premières
// lignes, le résumé (écritures, lignes, totaux) et le nom du fichier. La période comme ACD (`ChoixDeLaPeriodeExportee`). Les
// justificatifs dans une archive ZIP comme ACD ; avec la colonne « Justificatif », le nom de chacun s'écrit dans le fichier une
// fois son type lu (`fabriquerLArchiveNommee`). Rien ne se garde : ni en base (la table ne connaît qu'ACD), ni dans le navigateur.
function ExportVersDelimite({ dossierId, nomDuFec, instantane, fec, pieces, choixDuLogiciel, exercice, gardes, exerciceValide }: {
  dossierId: string
  nomDuFec: string
  instantane: FecDesProfils
  fec: () => { contenu: string; numerotation: NumerotationFec } | null
  pieces: readonly PieceDesJustificatifs[]
  choixDuLogiciel: ReactNode
  exercice: BornesDeLExercice
  /** Les réglages gardés pour ACD, d'où viennent les codes des journaux ; nul quand la base n'en garde pas (le drapeau baissé). */
  gardes: EtatDeLaLecture | null
  exerciceValide: boolean
}) {
  const exportDelimiteEnCours = useRef(false)
  // La mesure du poids des justificatifs prend un numéro : celle d'une période quittée, revenue après, n'écrit rien.
  const mesureDelimiteDemandee = useRef(0)
  const [prereglage, setPrereglage] = useState('')
  const [separateur, setSeparateur] = useState<SeparateurDelimite | null>(null)
  const [encodage, setEncodage] = useState<EncodageDelimite | null>(null)
  const [finDeLigne, setFinDeLigne] = useState<FinDeLigneDelimite | null>(null)
  const [entete, setEntete] = useState<boolean | null>(null)
  const [formatDeDate, setFormatDeDate] = useState<FormatDeDate | null>(null)
  const [separateurDecimal, setSeparateurDecimal] = useState<SeparateurDecimal | null>(null)
  const [montants, setMontants] = useState<FormeDesMontants | null>(null)
  const [guillemets, setGuillemets] = useState<Guillemets | null>(null)
  const [colonnes, setColonnes] = useState<ColonneChoisie[]>([])
  const [longueur, setLongueur] = useState('')
  // Les codes saisis ici ; un code jamais touché suit ceux que le dossier garde pour ACD.
  const [journauxSaisis, setJournauxSaisis] = useState<Record<string, string>>({})
  const [sansANouveaux, setSansANouveaux] = useState(false)
  const [choixDeLaPeriode, setChoixDeLaPeriode] = useState<ChoixDeLaPeriode>(EXERCICE_ENTIER)
  const [couverture, setCouverture] = useState<{ etat: 'en_cours' } | MoisRecus | null>(null)
  const [avecJustificatifs, setAvecJustificatifs] = useState(false)
  const [poids, setPoids] = useState<PoidsDesJustificatifs | PoidsInconnu>('a_mesurer')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)

  const partent = useMemo(() => lignesQuiPartent(sansANouveaux), [sansANouveaux])
  // En Windows-1252, le FEC de l'onglet (déjà remplacé d'un exercice validé, EXPACD-Q2 (A)) ; en UTF-8, le FEC d'avant tout
  // remplacement : rien n'y est hors de l'encodage.
  const texte = encodage === 'windows-1252' ? instantane.contenu : instantane.brutValide ?? instantane.contenu
  const vingtDeux = useMemo(() => instantane.contenu.split('\r\n', 1)[0].split('\t').length === 22, [instantane])
  const catalogue = useMemo(() => CATALOGUE_DES_COLONNES.filter((c) => vingtDeux || !c.bnc), [vingtDeux])
  const codes = useMemo(() => journauxDuFec(instantane.contenu), [instantane])
  const journauxGardes = useMemo((): Record<string, string> => {
    if (gardes === null || gardes.etat !== 'lus' || gardes.gardes === null) return {}
    const g = gardes.gardes
    return Object.fromEntries(JOURNAUX_DE_L_APPLICATION.map((j) => [j.code, g[j.colonne] ?? '']))
  }, [gardes])
  const journaux = useMemo(() => ({ ...journauxGardes, ...journauxSaisis }), [journauxGardes, journauxSaisis])
  const reglages = useMemo((): ReglagesDelimite => {
    const t = longueur.trim()
    return {
      separateur, encodage, finDeLigne, entete, formatDeDate, separateurDecimal, montants, guillemets, colonnes, journaux, sansANouveaux,
      longueurDesComptes: t === '' ? null : /^[0-9]{1,2}$/.test(t) ? Number(t) : Number.NaN,
    }
  }, [separateur, encodage, finDeLigne, entete, formatDeDate, separateurDecimal, montants, guillemets, colonnes, journaux, sansANouveaux, longueur])
  const periode = useMemo(() => jugerLaPeriode(EXPORT_PAR_PERIODE_OFFERT ? choixDeLaPeriode : EXERCICE_ENTIER, exercice),
    [choixDeLaPeriode, exercice])
  const deLaPeriode = periode.ok && !periode.entiere
  const bornesDeLaPeriode = useMemo(() => periode.ok && !periode.entiere ? { du: periode.du, au: periode.au } : null, [periode])
  // Ce qui part : les refus des réglages d'abord (sans lire le fichier), puis la mise en forme — le même calcul que le clic.
  const misEnForme = useMemo((): ExportDelimite => {
    const refus = refusDesReglages(reglages)
    if (refus.length > 0) return { ok: false, refus }
    if (!periode.ok) return { ok: false, refus: [periode.refus] }
    return mettreEnFormeDelimite(texte, reglages, bornesDeLaPeriode, null)
  }, [reglages, periode, texte, bornesDeLaPeriode])
  const nomDuFichier = nomDuFichierDelimite(periode.ok ? nomDuFichierDeLaPeriode(nomDuFec, periode) : nomDuFec, separateur)
  const justificatifs = useMemo(
    () => misEnForme.ok ? justificatifsDeLExport(dossierId, instantane.numerotation, pieces, misEnForme.numeros) : null,
    [dossierId, instantane, misEnForme, pieces],
  )
  useCaseQuiSuitLesJustificatifs(justificatifs, () => {
    setAvecJustificatifs(false)
    setPoids('a_mesurer')
  })
  const avecLaColonneDesJustificatifs = colonnes.some((c) => c.id === 'justificatif')
  const nonCouverts = periode.ok && deLaPeriode && couverture !== null && 'ok' in couverture && couverture.ok
    ? moisNonCouverts(periode, couverture.recu) : []
  const prereglageChoisi = PREREGLAGES_DELIMITE.find((p) => p.id === prereglage) ?? null
  // Le fichier d'une période ne porte que ses écritures : ses caractères remplacés se disent sur elles seules (export-logiciel#3).
  const partentDuFichier = useMemo((): QuiPart => !deLaPeriode || !misEnForme.ok ? partent
    : (journal, numero) => partent(journal) && misEnForme.numeros.has(numero), [partent, deLaPeriode, misEnForme])
  const numerosDeLaPeriode = misEnForme.ok && deLaPeriode && misEnForme.numeros.size > 0
    ? { premier: Math.min(...misEnForme.numeros.values()), dernier: Math.max(...misEnForme.numeros.values()) } : null

  function oublierLeFait() { setFait(null); setErreur(null) }

  /** Un préréglage remplit la forme et les colonnes — ce que sa source ne dit pas redevient « à choisir » ; la longueur, les
   *  journaux et la période restent ceux du cabinet. Tout reste modifiable. */
  function appliquerLePrereglage(id: string) {
    setPrereglage(id)
    oublierLeFait()
    const p = PREREGLAGES_DELIMITE.find((x) => x.id === id)
    if (!p) return
    setSeparateur(p.forme.separateur)
    setEncodage(p.forme.encodage)
    setFinDeLigne(p.forme.finDeLigne)
    setEntete(p.forme.entete)
    setFormatDeDate(p.forme.formatDeDate)
    setSeparateurDecimal(p.forme.separateurDecimal)
    setMontants(p.forme.montants)
    setGuillemets(p.forme.guillemets)
    setColonnes(p.forme.colonnes.map((c) => ({ ...c })))
  }

  function changerLesColonnes(changement: (c: ColonneChoisie[]) => ColonneChoisie[]) {
    setColonnes((c) => changement([...c]))
    oublierLeFait()
  }
  function deplacer(i: number, vers: number) {
    changerLesColonnes((c) => {
      if (vers < 0 || vers >= c.length) return c
      const [col] = c.splice(i, 1)
      c.splice(vers, 0, col)
      return c
    })
  }

  function changerLaPeriode(choix: ChoixDeLaPeriode) {
    setChoixDeLaPeriode(choix)
    setAvecJustificatifs(false)
    mesureDelimiteDemandee.current++
    setPoids('a_mesurer')
    oublierLeFait()
    // Une lecture, pas une écriture : deux choix rapprochés liraient deux fois, sans rien écrire — aucun verrou.
    if (choix.sorte === 'exercice' || couverture !== null) return
    setCouverture({ etat: 'en_cours' })
    void lireLesMoisRecusDuReleve(dossierId, 'cabinet').then(setCouverture)
  }

  async function cocherLesJustificatifs(coche: boolean) {
    setAvecJustificatifs(coche)
    const demande = ++mesureDelimiteDemandee.current
    if (!coche || justificatifs === null) return
    setPoids('en_cours')
    const mesure = await mesurerLesJustificatifs(dossierId, justificatifs.aJoindre)
    if (demande === mesureDelimiteDemandee.current) setPoids(mesure)
  }

  async function exporter() {
    if (exportDelimiteEnCours.current || !misEnForme.ok || encodage === null) return
    exportDelimiteEnCours.current = true
    setErreur(null)
    setFait(null)
    setEnCours(true)
    try {
      // Les écritures ont-elles bougé depuis l'aperçu ? Le fichier ne part que tel que l'écran l'a montré.
      const maintenant = fec()
      if (maintenant === null || maintenant.contenu !== instantane.contenu) {
        setErreur('Les écritures ont changé depuis l’aperçu : refermez puis rouvrez l’export, et relancez-le.')
        return
      }
      const pourLaPeriode = periode.ok && deLaPeriode ? ` — ${periode.libelle}` : ''
      if (!avecJustificatifs) {
        await telecharger(nomDuFichier, misEnForme.octets, typeDuFichierDelimite(encodage))
        setFait(`Fichier téléchargé : ${accorder(misEnForme.ecritures, 'écriture')}, ${accorder(misEnForme.lignes, 'ligne')}${pourLaPeriode}.`)
        return
      }
      if (justificatifs === null) return
      const issue = avecLaColonneDesJustificatifs
        ? await fabriquerLArchiveNommee(dossierId, justificatifs.aJoindre, nomDuJustificatifDelimite, (noms) => {
          const avecNoms = mettreEnFormeDelimite(texte, reglages, bornesDeLaPeriode, noms)
          return avecNoms.ok ? { ok: true, nom: nomDuFichier, octets: avecNoms.octets } : { ok: false, message: avecNoms.refus.join(' ') }
        }, new Date(), 'sa référence n’a pas la forme neutre (date et empreinte).')
        : await fabriquerLArchive(dossierId, { nom: nomDuFichier, octets: misEnForme.octets }, justificatifs.aJoindre, new Date())
      if (!issue.ok) { setErreur(issue.message); return }
      await telecharger(nomDeLArchiveDelimitee(nomDuFichier), issue.bilan.zip, 'application/zip')
      const manquants = [...justificatifs.ecartes, ...issue.bilan.manquants]
      setFait(`Archive téléchargée : le fichier d’écritures et ${accorder(issue.bilan.joints, 'justificatif')}${pourLaPeriode}`
        + (manquants.length > 0 ? ` — ${accorderLeGroupe(manquants.length, 'justificatif[s] [n’y est|n’y sont] PAS')} : ${manquants.join(' ')}` : '.'))
    } catch (e) {
      setErreur(`Rien n’est parti : ${messageErreur(e, 'l’export a été interrompu.')}`)
    } finally {
      exportDelimiteEnCours.current = false
      setEnCours(false)
    }
  }

  function choixParBoutons<T extends string>(nom: string, legende: string, options: readonly { id: T; libelle: string }[], valeur: T | null,
    changer: (v: T) => void) {
    return (
      <fieldset>
        <legend>{legende}{valeur === null ? ' — à choisir' : ''}</legend>
        <div className="field-row" style={{ flexWrap: 'wrap', gap: 12 }}>
          {options.map((o) => (
            <label key={o.id}>
              <input type="radio" name={nom} checked={valeur === o.id} onChange={() => { changer(o.id); oublierLeFait() }} /> {o.libelle}
            </label>
          ))}
        </div>
      </fieldset>
    )
  }

  return (
    <>
    {encodage === 'windows-1252' && <CaracteresRemplaces brutValide={instantane.brutValide} partent={partentDuFichier} cible="windows-1252" />}
    <div className="card carte-export-logiciel" aria-label="Export vers un logiciel comptable">
      <div className="field-row aligne-bas" style={{ flexWrap: 'wrap', gap: 12 }}>
        {choixDuLogiciel}
        <label className="field">
          <span>Préréglage</span>
          <select value={prereglage} onChange={(e) => appliquerLePrereglage(e.target.value)}>
            <option value="">Aucun — tout à choisir</option>
            {PREREGLAGES_DELIMITE.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Longueur des comptes ({LONGUEUR_DES_COMPTES_MIN} à {LONGUEUR_DES_COMPTES_MAX})</span>
          <input type="number" min={LONGUEUR_DES_COMPTES_MIN} max={LONGUEUR_DES_COMPTES_MAX} value={longueur}
            placeholder="à saisir" onChange={(e) => { setLongueur(e.target.value); oublierLeFait() }} />
        </label>
      </div>
      <p className="muted">Ces réglages ne sont pas mémorisés : ils se choisissent à chaque export (seuls ceux d’ACD se gardent pour le dossier, et les codes des journaux en viennent).</p>
      {prereglageChoisi !== null && (
        <div role="note" aria-label="Le préréglage">
          <p className="alerte-tva">{A_EPROUVER}</p>
          <p className="muted">Source : {prereglageChoisi.source}</p>
        </div>
      )}

      {choixParBoutons('separateur-delimite', 'Le séparateur des colonnes', SEPARATEURS, separateur, setSeparateur)}
      {choixParBoutons('encodage-delimite', 'L’encodage', ENCODAGES_DELIMITE, encodage, setEncodage)}
      {choixParBoutons('fin-delimite', 'La fin de ligne', FINS_DE_LIGNE, finDeLigne, setFinDeLigne)}
      {choixParBoutons('entete-delimite', 'La ligne d’en-tête', REPONSES_DE_L_ENTETE, entete === null ? null : entete ? 'oui' : 'non',
        (v) => setEntete(v === 'oui'))}
      {choixParBoutons('date-delimite', 'Le format des dates', FORMATS_DE_DATE, formatDeDate, setFormatDeDate)}
      {choixParBoutons('decimale-delimite', 'Le séparateur décimal', SEPARATEURS_DECIMAUX, separateurDecimal, setSeparateurDecimal)}
      {choixParBoutons('montants-delimite', 'La forme des montants', FORMES_DES_MONTANTS, montants, setMontants)}
      {choixParBoutons('guillemets-delimite', 'Les guillemets', GUILLEMETS, guillemets, setGuillemets)}

      <fieldset>
        <legend>Les colonnes, dans l’ordre que l’import attend{colonnes.length === 0 ? ' — à choisir' : ''}</legend>
        {colonnes.length > 0 && (
          <div className="tableau-adaptable">
            <table className="table-empilable table-formulaire">
              <thead><tr><th>Rang</th><th>Ce qu’elle porte</th><th>Titre dans l’en-tête</th><th>Ordre</th></tr></thead>
              <tbody>
                {colonnes.map((c, i) => (
                  <tr key={i}>
                    <td data-libelle="Rang">{i + 1}</td>
                    <td data-libelle="Ce qu’elle porte">
                      <select aria-label={`Colonne ${i + 1}`} value={c.id}
                        onChange={(e) => { const id = e.target.value as ColonneDelimitee; changerLesColonnes((l) => { l[i] = colonne(id); return l }) }}>
                        {catalogue.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
                      </select>
                    </td>
                    <td data-libelle="Titre dans l’en-tête">
                      <input aria-label={`Titre de la colonne ${i + 1}`} value={c.titre}
                        onChange={(e) => { const titre = e.target.value; changerLesColonnes((l) => { l[i] = { ...l[i], titre }; return l }) }} />
                    </td>
                    <td data-libelle="Ordre">
                      <div className="field-row" style={{ flexWrap: 'wrap', gap: 4 }}>
                        <button className="btn btn-outline btn-sm" disabled={i === 0} onClick={() => deplacer(i, i - 1)} aria-label={`Monter la colonne ${i + 1}`}>Monter</button>
                        <button className="btn btn-outline btn-sm" disabled={i === colonnes.length - 1} onClick={() => deplacer(i, i + 1)} aria-label={`Descendre la colonne ${i + 1}`}>Descendre</button>
                        <button className="btn btn-outline btn-sm" onClick={() => changerLesColonnes((l) => l.filter((_, j) => j !== i))} aria-label={`Retirer la colonne ${i + 1}`}>Retirer</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <label className="field">
          <span>Ajouter une colonne</span>
          <select value="" onChange={(e) => { const id = e.target.value as ColonneDelimitee; if (id) changerLesColonnes((l) => [...l, colonne(id)]) }}>
            <option value="">Choisir…</option>
            {catalogue.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}
          </select>
        </label>
        {avecLaColonneDesJustificatifs && (
          <p className="muted">La colonne « Justificatif » ne se remplit que dans l’archive, avec les justificatifs : dans le fichier seul, elle part vide.</p>
        )}
      </fieldset>

      <fieldset>
        <legend>Les journaux (nos codes → ceux du logiciel, 1 à 20 lettres ou chiffres)</legend>
        {gardes !== null && gardes.etat === 'en_cours' && <p className="muted" role="status">Lecture des codes que le dossier garde pour ACD…</p>}
        {gardes !== null && gardes.etat === 'illisibles' && (
          <p className="alerte-tva" role="note">Les réglages gardés n’ont pas pu se lire ({gardes.motif}) : les codes sont à saisir ici.</p>
        )}
        <div className="field-row" style={{ flexWrap: 'wrap', gap: 12 }}>
          {codes.filter((c) => !(sansANouveaux && c.code === 'AN')).map(({ code, libelle }) => (
            <label key={code} className="field">
              <span>{code} — {libelle}</span>
              <input value={journaux[code] ?? ''} placeholder="à saisir" aria-label={`Code du journal ${code} dans le logiciel`}
                onChange={(e) => { const v = e.target.value; setJournauxSaisis((j) => ({ ...j, [code]: v })); oublierLeFait() }} />
            </label>
          ))}
        </div>
      </fieldset>

      {EXPORT_PAR_PERIODE_OFFERT && <ChoixDeLaPeriodeExportee exercice={exercice} choix={choixDeLaPeriode} changer={changerLaPeriode} />}
      {deLaPeriode && couverture !== null && (
        'etat' in couverture ? <p className="muted" role="status">Lecture des relevés contrôlés…</p>
          : !couverture.ok ? (
            <p role="note" className="alerte-tva">
              Les relevés contrôlés n’ont pas pu se lire ({couverture.motif}) : rien n’est dit des mois que le relevé couvre.
            </p>
          ) : nonCouverts.length > 0 && <p role="note" className="alerte-tva">{phraseDesMoisNonCouverts(nonCouverts)}</p>
      )}
      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={sansANouveaux} onChange={(e) => { setSansANouveaux(e.target.checked); oublierLeFait() }} /> Sans le journal des à-nouveaux
      </label>
      <label style={{ display: 'block' }}>
        <input type="checkbox" checked={avecJustificatifs} disabled={justificatifs === null}
          onChange={(e) => { void cocherLesJustificatifs(e.target.checked) }} /> Avec les justificatifs (une archive ZIP)
      </label>

      <p role="note">Un fichier importé deux fois double les écritures dans le logiciel : il ne détecte pas les doublons.</p>

      {!misEnForme.ok ? (
        <div role="alert">
          <p className="error-text">Rien ne peut partir :</p>
          <ul>{misEnForme.refus.map((r) => <li key={r} className="error-text">{r}</li>)}</ul>
        </div>
      ) : (
        <>
          <p>{periode.ok && deLaPeriode ? `Pour ${periode.libelle} : ` : ''}{phraseDuResume(misEnForme, colonnes.length)}</p>
          {numerosDeLaPeriode !== null && (
            <p className="muted">
              Les écritures gardent le numéro continu qu’elles ont dans le fichier de l’exercice entier, à-nouveaux compris (de {numerosDeLaPeriode.premier} à {numerosDeLaPeriode.dernier}).
              {exerciceValide ? '' : ' L’exercice n’est pas validé : une écriture ajoutée ou retirée avant elles décalera ces numéros.'}
            </p>
          )}
          <p className="muted">Le fichier : <span className="nom-fichier">{nomDuFichier}</span></p>
          <div className="table-scroll">
            <table aria-label="L’aperçu du fichier">
              <caption>Les {Math.min(LIGNES_DE_L_APERCU, misEnForme.lignes)} premières lignes, telles qu’elles partiront</caption>
              {misEnForme.apercu.titres !== null && (
                <thead><tr>{misEnForme.apercu.titres.map((t, i) => <th key={i}>{t}</th>)}</tr></thead>
              )}
              <tbody>{misEnForme.apercu.lignes.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div className="table-scroll">
            <pre aria-label="Le texte brut du début du fichier">{misEnForme.apercu.brut.join('\n')}</pre>
          </div>
          <div className="table-scroll">
            <table>
              <caption>Les journaux tels qu’ils partiront</caption>
              <thead><tr><th>Dans l’application</th><th>Dans le fichier</th><th>Libellé</th></tr></thead>
              <tbody>{misEnForme.journaux.map((j) => <tr key={j.nous}><td>{j.nous}</td><td>{j.eux}</td><td>{j.libelle}</td></tr>)}</tbody>
            </table>
          </div>
          {misEnForme.reunis.map((r) => <p key={r.eux} role="note">{phraseDesJournauxReunis(r)}</p>)}
          {avecJustificatifs && justificatifs !== null && (
            <div>
              <p>
                {accorderLeGroupe(justificatifs.aJoindre.length, 'justificatif[s] [part|partent]')}, chacun sous la référence de sa pièce ;
                {' '}{accorderLeGroupe(justificatifs.ecrituresSansJustificatif, 'écriture[s] [n’en a|n’en ont] pas')} ; {phraseDuPoids(poids)}
              </p>
              {justificatifs.ecartes.length > 0 && <ul>{justificatifs.ecartes.map((e) => <li key={e}>{e}</li>)}</ul>}
            </div>
          )}
        </>
      )}

      <button className="btn btn-primary btn-sm" disabled={enCours || !misEnForme.ok || (avecJustificatifs && poids === 'en_cours')} onClick={exporter}>
        {enCours ? 'Export…' : avecJustificatifs ? 'Télécharger l’archive' : 'Télécharger le fichier'}
      </button>
      {erreur && <p className="error-text" role="alert">{erreur}</p>}
      {fait && <p className="muted" role="status">{fait}</p>}
    </div>
    </>
  )
}

const REPONSES_DE_L_ENTETE = [
  { id: 'oui', libelle: 'Oui, les titres des colonnes en première ligne' }, { id: 'non', libelle: 'Non' },
] as const


/**
 * La case des justificatifs suit ce qui part (export-logiciel#1, relecture du 26/12/2026) : cochée pendant un refus, elle ne mesurait
 * jamais rien, et un poids d'avant restait sous elle quand d'autres justificatifs partaient. Elle se décoche, et son poids se remet à
 * mesurer, dès que les justificatifs désignés changent ; l'écran ne l'offre que sur des justificatifs connus.
 */
function useCaseQuiSuitLesJustificatifs(justificatifs: { aJoindre: readonly { chemin: string }[] } | null, decocher: () => void): void {
  const cle = justificatifs === null ? null : justificatifs.aJoindre.map((j) => j.chemin).join('\n')
  const [vue, setVue] = useState(cle)
  if (vue !== cle) {
    setVue(cle)
    decocher()
  }
}

function phraseDuPoids(poids: PoidsDesJustificatifs | PoidsInconnu): string {
  if (poids === 'a_mesurer') return 'poids pas encore mesuré : décochez puis cochez la case pour le mesurer.'
  if (poids === 'en_cours') return 'poids en cours de mesure.'
  const mio = (poids.octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
  return `${mio} Mio${poids.inconnus > 0 ? `, plus ${accorderLeGroupe(poids.inconnus, 'fichier[s] de taille inconnue')}` : ''}.`
}

// Le fichier remis au navigateur est d'abord RELU, octet par octet, contre ce que l'aperçu a mis en forme : un Blob tronqué
// ou réencodé ne part pas. C'est aussi ce qui fait de l'export un geste asynchrone, que le verrou tient jusqu'au bout.
async function telecharger(nomFichier: string, octets: Uint8Array, type: string) {
  const blob = new Blob([octets as Uint8Array<ArrayBuffer>], { type })
  const relu = new Uint8Array(await blob.arrayBuffer())
  if (relu.length !== octets.length || relu.some((o, i) => o !== octets[i])) {
    throw new RangeError('le fichier remis au navigateur ne relit pas ce que l’aperçu a mis en forme.')
  }
  telechargerLeBlob(nomFichier, blob)
}
