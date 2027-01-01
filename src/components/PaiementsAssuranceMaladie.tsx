import { useFocusDeLaFenetre } from '../lib/focusApresGeste'
import { scinderLeMotif } from '../lib/motifAuClient'
import { useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/messageErreur'
import { estUneCoupureDuReseau, gesteDImportCoupe } from '../lib/coupureDuReseau'
import { aujourdHuiAParis, formatDate } from '../lib/format'
import { pourLEspace, type EspaceVentes } from '../lib/espaceVentes'
import {
  LIBELLES_ENCODAGE, LIBELLES_SEPARATEUR, SEPARATEURS, decoderLeFichier, decouperLeFichier, separateurPropose, tableauDuFichier,
  type EncodageDuFichier, type Separateur,
} from '../lib/contactsImportFichier'
import {
  PAIEMENTS_ASSURANCE_MALADIE_PREVUS, REFUS_DE_LA_FONCTION, aLaFormeDUnEnTete, confrontationAuxPaiementsEnBase, genresDesColonnes, importAEnvoyer, lireLesPaiements,
  refusAvantLEnvoi, refusDeLImport, refusDuReglage, type ImportAEnvoyer,
} from '../lib/paiementsAssuranceMaladie'
import {
  EXPLICATION_DES_REJETS_NON_DITS, FICHIER_ILLISIBLE_DIT, FICHIER_SANS_LIGNE_DIT, LIBELLES_DES_PARTS, PRESENTATION_AU_CABINET, REJETS_NON_DITS_COURT, rejetsDuTableauDits, PRESENTATION_AU_CLIENT, RAPPEL_AU_CABINET, SANS_LA_CASE_BANQUE, USAGES, VIDE_DIT,
  confirmationDeLImport, confirmationDuRetrait, ecartsDits, importsDansUnExerciceValide, genreDit, montantDit, organismeDuPaiementDit, phraseApresLImport,
  refusDeLaTailleDesPaiements, reglageChoisi, reglageVide, rejetsDits, totalDesPaiements, type ReglageDUnePartALEcran,
  type UsageDUneColonne, PREMIERE_LIGNE_SANS_EN_TETE,
} from '../lib/paiementsAssuranceMaladieVue'
import {
  REMPLACEMENT_DES_JOURNEES_PREVU, boutonDuRemplacement, confirmationDuRemplacement, journeeARemplacerDite,
  journeesRemplacees, presentationDuRemplacement, refusDeLaJourneeAssociee, refusDeLaJourneeAssocieeDit,
  refusDuRemplacementAvantLEnvoi, remplacementDesJournees,
} from '../lib/remplacementDesJourneesAssuranceMaladie'
import type { PaiementsLus } from '../lib/paiementsAssuranceMaladieLecture'
import { useLesPaiementsAssuranceMaladie } from '../lib/lecturePaiementsAssuranceMaladie'
import { importsAssocies, refusDuRetraitDImportDit } from '../lib/associationsAssuranceMaladieVue'
import { importsDeLaLecture, sectionAssuranceMaladie } from '../lib/sectionAssuranceMaladie'
import BandeauLecturePartielle from './BandeauLecturePartielle'
import type { ImportAssuranceMaladie, PaiementAssuranceMaladie, RemplacementAssuranceMaladie } from '../lib/types'

// LES PAIEMENTS DE L'ASSURANCE MALADIE, À L'ÉCRAN (conception 53, lot NOE4 ; docs/conceptions/53-import-noemie-et-remboursements.md).
// Une section des deux espaces : l'onglet Banque du cabinet, « Ma banque » du praticien sous « Banque » (NOE-Q1). Elle ne se
// monte que sous `PAIEMENTS_ASSURANCE_MALADIE_PREVUS` levé : avant la migration, les deux tables n'existent pas.
//
// LE FICHIER NE PART NULLE PART : il est lu dans ce navigateur, par lib/paiementsAssuranceMaladie.ts (sans sortie) ; seuls les
// AGRÉGATS de l'aperçu partent, au clic, par `importer_paiements_assurance_maladie`, tout ou rien. L'écran ne montre du fichier
// que ses en-têtes et le genre de chaque colonne, jamais une valeur ; rien n'est deviné (NOE1-Q1) : le réglage part vide.
//
// UN VERROU (`ecritureEnCours`) pour les deux gestes, importer et retirer, relâché après la relecture. Une liste lue en partie
// n'offre aucun geste : un paiement déjà en base passerait pour nouveau, et l'aperçu dirait faux.
//
// LA LECTURE PARTAGÉE (NOE5b) : l'onglet Banque tient la lecture (la fiche d'un crédit et les candidats d'une vente la lisent
// aussi) et la passe ici, avec, en `children`, l'association des paiements au relevé ; « Ma banque » ne passe rien, et la
// section lit elle-même. Sous `ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES` levé, les associations se lisent avec les paiements :
// lues en partie, aucun geste ; un import dont un paiement est associé n'offre pas « Retirer », et dit pourquoi.
//
// SUR UN CODE NAF DE SANTÉ SEULEMENT (NOE4-Q1 (C), lib/sectionAssuranceMaladie.ts) : `codeNaf`, la colonne du dossier telle
// que l'écran qui monte la section l'a lue, est obligatoire ; hors de la division 86 et de la liste fermée (NOE4Q1-Q1 (B)),
// absent, illisible ou pas encore lu, la section ne se monte pas — ni ses imports, ni l'association qu'elle porte —, SAUF dès
// qu'un import du dossier est lu (NOE4Q1-Q2 (A)) : la section reste alors offerte, gestes compris. Les imports se lisent donc
// avant la règle ; une lecture partielle, refusée ou pas revenue ne dit pas qu'il n'y en a pas, et le code décide seul.
// L'onglet Informations du cabinet dit pourquoi.
//
// LE REMPLACEMENT D'UNE JOURNÉE (NOE4R-Q2, lib/remplacementDesJourneesAssuranceMaladie.ts), sous
// `REMPLACEMENT_DES_JOURNEES_PREVU` seulement (levé depuis le 29/11/2026, sa migration en production, 266) : là où un paiement en base avec
// d'autres chiffres refuse l'import, l'aperçu nomme chaque journée à remplacer, son total en base et son total après ; une
// journée associée à un crédit du relevé se dit refusée, sans geste ; sinon « Remplacer … et importer », une confirmation qui
// nomme les journées et ce que le geste ne défera pas, puis `remplacer_journees_assurance_maladie`, sous le même verrou, avec
// les identifiants de tous les paiements en base de ces journées tels qu'ils ont été lus (la version que la base vérifie). La
// trace se lit avec les paiements : lue en partie, aucun geste ; la liste des imports montre les journées remplacées, et la
// confirmation du retrait d'un import qui en a remplacé dit qu'ils ne reviennent pas. Baissé : un conflit refuse l'import sous
// les mots d'hier.

export interface LecturePartagee {
  lu: PaiementsLus | null
  relire: () => Promise<void>
}

// Le refus d'un import ou d'un retrait : la base, aux mots de l'espace ; une connexion coupée, sans l'anglais du navigateur et
// sans affirmer que rien n'est parti (relecture adverse de « Ma banque », 12/12/2026).
function refusDuGesteDImport(erreur: unknown, geste: 'import' | 'retrait', espace: EspaceVentes, repli: string): string {
  return estUneCoupureDuReseau(erreur) ? gesteDImportCoupe(geste, espace, erreur) : pourLEspace(espace, messageErreur(erreur, repli))
}

export default function PaiementsAssuranceMaladie({ espace, dossierId, codeNaf, anneesValidees, partagee, children }: {
  espace: EspaceVentes
  dossierId: string
  /** Les exercices validés du dossier, que le cabinet lit : un import qui y tombe ne s'offre plus au retrait, la raison dite
   *  avant le clic (scen-noemie-annee#2). Nul chez le client, qui ne les lit pas : la base tranche. */
  anneesValidees: readonly number[] | null
  /** `dossiers.code_naf` tel que l'écran l'a lu : `undefined` tant qu'il ne l'est pas, `null` quand le dossier n'en a pas. */
  codeNaf: string | null | undefined
  /** La lecture que l'écran qui monte la section tient déjà ; absente, la section lit elle-même. */
  partagee?: LecturePartagee
  /** Ce qui se montre sous les imports, sur des lectures entières (l'association, côté cabinet). */
  children?: ReactNode
}) {
  if (!PAIEMENTS_ASSURANCE_MALADIE_PREVUS) return null
  if (partagee) {
    return (
      <SectionSelonLaRegle key={dossierId} espace={espace} dossierId={dossierId} codeNaf={codeNaf} anneesValidees={anneesValidees} lecture={partagee}>
        {children}
      </SectionSelonLaRegle>
    )
  }
  return <SectionAutonome key={dossierId} espace={espace} dossierId={dossierId} codeNaf={codeNaf} anneesValidees={anneesValidees} />
}

function SectionAutonome({ espace, dossierId, codeNaf, anneesValidees }: {
  espace: EspaceVentes; dossierId: string; codeNaf: string | null | undefined; anneesValidees: readonly number[] | null
}) {
  const lecture = useLesPaiementsAssuranceMaladie(dossierId, espace)
  return <SectionSelonLaRegle espace={espace} dossierId={dossierId} codeNaf={codeNaf} anneesValidees={anneesValidees} lecture={lecture} />
}

/** La règle de lib/sectionAssuranceMaladie.ts, sur le code et sur les imports lus : hors d'elle, rien ne se montre. */
function SectionSelonLaRegle({ espace, dossierId, codeNaf, anneesValidees, lecture, children }: {
  espace: EspaceVentes; dossierId: string; codeNaf: string | null | undefined; anneesValidees: readonly number[] | null
  lecture: LecturePartagee; children?: ReactNode
}) {
  // Un import PROUVÉ pour ce dossier se retient (noemie-ecran#1, relecture adverse du 26/12/2026) : sur un dossier que ses seuls
  // imports rendent éligible, une relecture refusée ou partielle après un geste coupé ne prouvait plus rien, et la section se
  // démontait avec son « peut-être fait ». Seule une lecture ENTIÈRE qui ne rend aucun import l'oublie. L'état se pose pendant
  // le rendu (la forme que React admet pour un état dérivé), jamais dans un effet qui laisserait passer un rendu sans la section.
  const imports = importsDeLaLecture(lecture.lu, dossierId)
  const [prouvePour, setProuvePour] = useState<string | null>(null)
  if (imports === 'au-moins-un' && prouvePour !== dossierId) setProuvePour(dossierId)
  if (imports === 'aucun' && prouvePour !== null) setProuvePour(null)
  const retenus = imports === 'inconnu' && prouvePour === dossierId ? 'au-moins-un' : imports
  if (!sectionAssuranceMaladie(codeNaf, retenus).offerte) return null
  return <Section espace={espace} dossierId={dossierId} anneesValidees={anneesValidees} lecture={lecture}>{children}</Section>
}

function Section({ espace, dossierId, anneesValidees, lecture, children }: {
  espace: EspaceVentes; dossierId: string; anneesValidees: readonly number[] | null; lecture: LecturePartagee; children?: ReactNode
}) {
  const client = espace === 'client'
  const [fenetre, setFenetre] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [apres, setApres] = useState<string | null>(null)
  const [aRetirer, setARetirer] = useState<string | null>(null)
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)

  const relire = lecture.relire
  const lu = lecture.lu?.dossierId === dossierId ? lecture.lu : null
  const entier = lu?.etat === 'lus' && lu.imports.complete && lu.paiements.complete
    && (lu.associations === null || lu.associations.complete)
    && (lu.remplacements === null || lu.remplacements.complete) ? lu : null
  // Les imports dont un paiement est associé à un crédit : leur retrait se refuse, et se dit avant le clic.
  const associes = entier ? importsAssocies(entier.paiements.lignes, entier.associations) : null
  // Les imports qu'un exercice validé retient (scen-noemie-annee#2) : côté cabinet, « Retirer » s'y refuse avant le clic.
  const figes = entier ? importsDansUnExerciceValide(entier.paiements.lignes, anneesValidees) : new Set<string>()
  // Les paiements associés à un crédit (NOE4R-Q2) : une journée qui en porte un ne se remplace pas, et se dit avant le clic.
  // Mémoïsé sur la lecture : un Set neuf à chaque rendu referait tout l'aperçu de la fenêtre d'import.
  const lignesAssociees = entier?.associations?.lignes
  const paiementsAssocies = useMemo(() => new Set(lignesAssociees?.map((a) => a.paiement_id) ?? []), [lignesAssociees])

  // Importer, ou remplacer des journées puis importer (NOE4R-Q2) : un geste, sous le même verrou, relâché après la relecture.
  async function importer(imp: ImportAEnvoyer, paiementsLus: readonly string[] | null) {
    if (ecritureEnCours.current || !entier) return
    ecritureEnCours.current = true
    setEnCours(true)
    setErreur(null)
    setApres(null)
    try {
      const { error } = paiementsLus === null
        ? await supabase.rpc('importer_paiements_assurance_maladie', { p_dossier_id: dossierId, p_import: imp })
        : await supabase.rpc('remplacer_journees_assurance_maladie', { p_dossier_id: dossierId, p_import: imp, p_paiements_lus: [...paiementsLus] })
      if (error) {
        setErreur(refusDuGesteDImport(error, 'import', espace, 'L’import n’a pas pu se faire.'))
        // Un refus du remplacement dit souvent que la base a bougé depuis la lecture (la version, une association) : la
        // relecture refait l'aperçu sur ce qu'elle porte, et une confirmation donnée sur l'ancien ne vaut plus (sa signature).
        // Une connexion coupée aussi : la base a pu prendre l'import sans que sa réponse revienne, et l'écran resterait sur la
        // liste d'avant, la fenêtre ouverte sur un aperçu périmé ; relue, la liste montre l'import s'il est fait, et l'aperçu
        // le dit « déjà tous importés » au lieu de réoffrir « Confirmer l'import » (relecture adverse, 12/12/2026).
        if (paiementsLus !== null || estUneCoupureDuReseau(error)) await relire()
        return
      }
      setFenetre(false)
      setApres(phraseApresLImport(espace))
      await relire()
    } catch (e) {
      setErreur(refusDuGesteDImport(e, 'import', espace, 'L’import n’a pas pu se faire.'))
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  async function retirer(importId: string) {
    if (ecritureEnCours.current || !entier) return
    ecritureEnCours.current = true
    setEnCours(true)
    setErreur(null)
    setApres(null)
    try {
      const { error } = await supabase.rpc('retirer_import_assurance_maladie', { p_import_id: importId })
      if (error) {
        setErreur(refusDuGesteDImport(error, 'retrait', espace, 'Le retrait n’a pas pu se faire.'))
        // Une connexion coupée : le retrait a pu aboutir ; la liste relue ne montre plus l'import, au lieu de réoffrir son retrait.
        if (estUneCoupureDuReseau(error)) await relire()
        return
      }
      setARetirer(null)
      await relire()
    } catch (e) {
      setErreur(refusDuGesteDImport(e, 'retrait', espace, 'Le retrait n’a pas pu se faire.'))
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  // La fenêtre dit l'erreur tant qu'elle se montre ; une relecture qui perd la liste entière la démonte (refusée, partielle), et
  // l'erreur se dit dans la section, sous l'état de la lecture (relecture adverse du câblage, 12/12/2026 : la coupure d'un
  // remplacement, que la relecture suivait sous la même coupure, disparaissait avec sa fenêtre).
  const erreurHorsFenetre = erreur && !(fenetre && entier) ? <p className="error-text" role="alert">{erreur}</p> : null

  return (
    <section className="card" aria-labelledby="paiements-am-titre" style={{ marginBottom: 20 }}>
      <h3 id="paiements-am-titre" tabIndex={-1} style={{ marginTop: 0 }}>Paiements de l’assurance maladie</h3>
      {/* Côté cabinet, la présentation et le rappel de NOE3-Q1 (phrase arrêtée, mot pour mot) se replient sous « En savoir plus » :
          dix lignes avant le bouton cachaient le geste. Repliés, ils restent dans la page avant tout import, à un clic. */}
      {client ? (
        <p className="muted" style={{ marginTop: 0 }}>{PRESENTATION_AU_CLIENT}</p>
      ) : (
        <details className="en-savoir-plus">
          <summary>En savoir plus</summary>
          <p className="muted">{PRESENTATION_AU_CABINET}</p>
          <p className="muted">{RAPPEL_AU_CABINET}</p>
        </details>
      )}

      {lu === null ? (
        <p className="muted">Chargement…</p>
      ) : lu.etat === 'echec' ? (
        <p className="error-text" title={client ? scinderLeMotif(lu.motif).technique ?? undefined : undefined}>
          {client
            ? `Tes paiements de l’assurance maladie ne s’affichent pas : ${scinderLeMotif(lu.motif).phrase}. Rien ne t’est proposé. Recharge la page.`
            : `Les paiements de l’assurance maladie ne s’affichent pas : ${lu.motif}. Aucun import n’est offert.`}
        </p>
      ) : lu.etat === 'sans_banque' ? (
        <p className="muted">{SANS_LA_CASE_BANQUE}</p>
      ) : (
        <>
          <BandeauLecturePartielle
            quoi={client ? 'Tes imports' : 'Les imports'} accord="lus" motif={lu.imports.motif} technique={false}
            consequence={client
              ? 'Ils ne s’affichent pas, et rien ne t’est proposé : un import déjà fait passerait pour absent. Recharge la page.'
              : 'Ils ne s’affichent pas, et aucun geste n’est offert : un import déjà fait passerait pour absent.'}
          />
          <BandeauLecturePartielle
            quoi={client ? 'Tes paiements importés' : 'Les paiements importés'} accord="lus" motif={lu.paiements.motif} technique={false}
            consequence={client
              ? 'Ils ne s’affichent pas, et rien ne t’est proposé : un paiement déjà importé passerait pour nouveau. Recharge la page.'
              : 'Ils ne s’affichent pas, et aucun geste n’est offert : un paiement déjà importé passerait pour nouveau.'}
          />
          {lu.associations && (
            <BandeauLecturePartielle
              quoi={client ? 'Les associations de tes paiements à ton relevé' : 'Les associations des paiements au relevé'} accord="lues"
              motif={lu.associations.motif} technique={false}
              consequence={client
                ? 'Rien ne t’est proposé : un import associé paraîtrait libre. Recharge la page.'
                : 'Aucun geste n’est offert : un import associé paraîtrait libre, un paiement associé se proposerait de nouveau.'}
            />
          )}
          {lu.remplacements && (
            <BandeauLecturePartielle
              quoi={client ? 'Les journées remplacées de tes paiements' : 'Les journées remplacées'} accord="lues"
              motif={lu.remplacements.motif} technique={false}
              consequence={client
                ? 'Rien ne t’est proposé : le retrait d’un import ne dirait pas ce qu’il a remplacé. Recharge la page.'
                : 'Aucun geste n’est offert : le retrait d’un import ne dirait pas ce qu’il a remplacé.'}
            />
          )}
          {apres && <p className="muted" role="status">{apres}</p>}
          {erreurHorsFenetre}
          {entier && (
            <>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <button type="button" className="btn btn-primary" disabled={enCours} onClick={() => { setErreur(null); setApres(null); setFenetre(true) }}>
                  Importer un fichier de paiements
                </button>
              </div>
              <ListeDesImports
                espace={espace} imports={entier.imports.lignes} paiements={entier.paiements.lignes} enCours={enCours}
                associes={associes ?? new Set()} figes={figes} remplacements={entier.remplacements?.lignes ?? []}
                aRetirer={aRetirer} onDemanderRetrait={setARetirer} onRetirer={(id) => { void retirer(id) }}
              />
              {children}
            </>
          )}
        </>
      )}
      {lu?.etat !== 'lus' && erreurHorsFenetre}

      {fenetre && entier && createPortal(
        <FenetreDImport
          espace={espace} enBase={entier.paiements.lignes} associes={paiementsAssocies} occupe={enCours} erreur={erreur}
          onImporter={(imp, paiementsLus) => { void importer(imp, paiementsLus) }} onClose={() => { setErreur(null); setFenetre(false) }}
          onNouveauFichier={() => setErreur(null)}
        />,
        document.body,
      )}
    </section>
  )
}

function ListeDesImports({ espace, imports, paiements, enCours, associes, figes, remplacements, aRetirer, onDemanderRetrait, onRetirer }: {
  espace: EspaceVentes
  imports: readonly ImportAssuranceMaladie[]
  paiements: readonly PaiementAssuranceMaladie[]
  enCours: boolean
  /** Les imports dont un paiement est associé à un crédit du relevé : « Retirer » s'y refuse, avant le clic. */
  associes: ReadonlySet<string>
  /** Les imports dont un paiement tombe dans un exercice validé (côté cabinet seul) : « Retirer » s'y refuse, avant le clic. */
  figes: ReadonlySet<string>
  /** La trace des remplacements (NOE4R-Q2), lue en entier ; vide sous son drapeau baissé. */
  remplacements: readonly RemplacementAssuranceMaladie[]
  aRetirer: string | null
  onDemanderRetrait: (id: string | null) => void
  onRetirer: (id: string) => void
}) {
  if (imports.length === 0) return <p className="muted" style={{ margin: 0 }}>{VIDE_DIT[espace]}</p>
  const recents = [...imports].reverse()
  const enConfirmation = recents.find((i) => i.id === aRetirer && !associes.has(i.id) && !figes.has(i.id)) ?? null
  const remplaceesParJournee = journeesRemplacees(remplacements)
  // Les cellules restent courtes ; ce qu'elles abrègent se dit une fois, sous le tableau (le banc de la démonstration).
  const rejetsNonDits = recents.some((i) => rejetsDuTableauDits({ nombre: i.nombre_de_rejets, montant_centimes: i.montant_rejete_centimes }) === null)
  const unAssocie = recents.some((i) => associes.has(i.id))
  const unFige = recents.some((i) => figes.has(i.id) && !associes.has(i.id))
  return (
    <>
      <h4 style={{ marginBottom: 6 }}>Les imports</h4>
      <div className="table-scroll tableau-adaptable">
        <table className="table-empilable-etroite" aria-label="Imports des paiements de l’assurance maladie">
          <thead><tr><th>Importé le</th><th>Journées</th><th>Paiements</th><th>Total</th><th>Rejets du fichier</th><th></th></tr></thead>
          <tbody>
            {recents.map((i) => {
              const siens = paiements.filter((p) => p.import_id === i.id)
              return (
                <tr key={i.id}>
                  <td data-libelle="Importé le">{formatDate(i.importe_le)}</td>
                  <td data-libelle="Journées">{i.periode_du === i.periode_au ? `le ${formatDate(i.periode_du)}` : `du ${formatDate(i.periode_du)} au ${formatDate(i.periode_au)}`}</td>
                  <td data-libelle="Paiements">{siens.length}</td>
                  <td data-libelle="Total">{montantDit(totalDesPaiements(siens))}</td>
                  <td data-libelle="Rejets du fichier">
                    {rejetsDuTableauDits({ nombre: i.nombre_de_rejets, montant_centimes: i.montant_rejete_centimes })
                      ?? <span className="muted" title={EXPLICATION_DES_REJETS_NON_DITS}>{REJETS_NON_DITS_COURT}</span>}
                  </td>
                  <td data-libelle="">
                    {associes.has(i.id) ? (
                      <span className="muted" title={refusDuRetraitDImportDit(espace)}>Associé au relevé</span>
                    ) : figes.has(i.id) ? (
                      <span className="muted" title={REFUS_DE_LA_FONCTION.retraitExerciceValide}>Exercice validé</span>
                    ) : (
                      <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={() => onDemanderRetrait(i.id)}>
                        Retirer
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rejetsNonDits && <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>{EXPLICATION_DES_REJETS_NON_DITS}</p>}
      {unAssocie && <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>{`Associé au relevé. ${refusDuRetraitDImportDit(espace)}`}</p>}
      {unFige && <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>{`Exercice validé. ${REFUS_DE_LA_FONCTION.retraitExerciceValide}`}</p>}
      {enConfirmation && (
        <div role="alert" style={{ marginTop: 10 }}>
          <p style={{ marginTop: 0 }}>
            {confirmationDuRetrait(enConfirmation, paiements, espace, remplacements.filter((t) => t.import_id === enConfirmation.id).length)}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" disabled={enCours} onClick={() => onDemanderRetrait(null)}>Garder</button>
            <button type="button" className="btn btn-danger" disabled={enCours} onClick={() => onRetirer(enConfirmation.id)}>
              {enCours ? 'Retrait…' : 'Retirer cet import'}
            </button>
          </div>
        </div>
      )}
      {remplaceesParJournee.length > 0 && (
        <>
          <h4 style={{ marginBottom: 6 }}>Les journées remplacées</h4>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite" aria-label="Journées remplacées">
              <thead><tr><th>Journée comptable</th><th>Remplacée le</th><th>Paiements remplacés</th><th>Avant</th><th>Après</th></tr></thead>
              <tbody>
                {remplaceesParJournee.map((r) => (
                  <tr key={`${r.importId}|${r.journee}`}>
                    <td data-libelle="Journée comptable">{formatDate(r.journee)}</td>
                    <td data-libelle="Remplacée le">{formatDate(r.le)}</td>
                    <td data-libelle="Paiements remplacés">{r.paiements}</td>
                    <td data-libelle="Avant">{montantDit(r.avant)}</td>
                    <td data-libelle="Après">{montantDit(r.apres)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h4 style={{ marginBottom: 6 }}>Les paiements importés</h4>
      <TableauDesPaiements paiements={paiements} libelle="Paiements importés" />
    </>
  )
}

function TableauDesPaiements({ paiements, libelle }: {
  paiements: readonly Pick<PaiementAssuranceMaladie, 'date_journee_comptable' | 'regime' | 'caisse' | 'organisme_complementaire' | 'part' | 'montant_centimes' | 'regularisations_centimes' | 'nombre_de_factures'>[]
  libelle: string
}) {
  return (
    <div className="table-scroll tableau-adaptable">
      <table className="table-empilable-etroite" aria-label={libelle}>
        <thead>
          <tr><th>Journée comptable</th><th>Organisme</th><th>Part</th><th>Net payé</th><th>Régularisations</th><th>Factures</th></tr>
        </thead>
        <tbody>
          {paiements.map((p) => (
            <tr key={`${p.date_journee_comptable}|${p.regime}|${p.caisse}|${p.part}|${p.organisme_complementaire}`}>
              <td data-libelle="Journée comptable">{formatDate(p.date_journee_comptable)}</td>
              <td data-libelle="Organisme">{organismeDuPaiementDit(p)}</td>
              <td data-libelle="Part">{LIBELLES_DES_PARTS[p.part]}</td>
              <td data-libelle="Net payé">{montantDit(p.montant_centimes)}</td>
              <td data-libelle="Régularisations">{p.regularisations_centimes === 0 ? '—' : montantDit(p.regularisations_centimes)}</td>
              <td data-libelle="Factures">{p.nombre_de_factures}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── La fenêtre d'import ────────────────────────────────────────────────────────────────────────────────────────────────
// Le fichier lu, gardé avec le choix qui l'a lu (`jeton`) : la lecture d'un fichier remplacé depuis ne s'inscrit pas.
// `nom` : le nom du fichier choisi, montré sous le champ — le champ se vide à chaque choix (`e.target.value = ''`, pour qu'un même
// fichier choisi de nouveau se relise) et disait « Aucun fichier choisi » à côté de l'aperçu (banc, 360 px, 18/12/2026). Lu ici,
// jamais envoyé ni gardé.
type FichierLu = { jeton: number; nom: string; texte: string; encodage: EncodageDuFichier } | { jeton: number; nom: string; refus: string }

// Le réglage, gardé avec la STRUCTURE pour laquelle il a été fait : un autre fichier, un autre séparateur ou l'en-tête changé
// ont d'autres colonnes, et le réglage repart vide.
interface ReglageRetenu { cle: string; parts: ReglageDUnePartALEcran[] }

function FenetreDImport({ espace, enBase, associes, occupe, erreur, onImporter, onClose, onNouveauFichier }: {
  espace: EspaceVentes
  enBase: readonly PaiementAssuranceMaladie[]
  /** Les paiements associés à un crédit du relevé, lus en entier (NOE4R-Q2 : leur journée ne se remplace pas). */
  associes: ReadonlySet<string>
  occupe: boolean
  erreur: string | null
  /** L'import qui part ; avec, pour un remplacement (NOE4R-Q2), les paiements en base de ses journées tels qu'ils ont été lus. */
  onImporter: (imp: ImportAEnvoyer, paiementsLus: readonly string[] | null) => void
  onClose: () => void
  /** Un autre fichier choisi : le refus d'un import d'avant ne se dit plus sous son aperçu. */
  onNouveauFichier: () => void
}) {
  const client = espace === 'client'
  const [fichier, setFichier] = useState<FichierLu | null>(null)
  const [lectureEnCours, setLectureEnCours] = useState(false)
  const [separateur, setSeparateur] = useState<Separateur>(';')
  // La case « en-tête » : nulle, elle suit la forme de la première ligne (`aLaFormeDUnEnTete`) ; cochée ou décochée, le choix.
  const [enTeteChoisi, setEnTeteChoisi] = useState<boolean | null>(null)
  const [reglage, setReglage] = useState<ReglageRetenu | null>(null)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: occupe,
    saisieModifiee: fichier !== null ? 'le fichier lu, pas encore importé' : null,
  })
  // La confirmation, retenue avec la signature de ce qu'elle a nommé : un aperçu qui change ensuite (une relecture après un
  // refus, NOE4R-Q2) la fait tomber, et rien ne part sur des chiffres que la confirmation n'a pas dits.
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const dernierChoix = useRef(0)

  async function choisir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    const jeton = ++dernierChoix.current
    setFichier(null)
    setReglage(null)
    setAConfirmer(null)
    onNouveauFichier()
    if (!f) return
    const refus = refusDeLaTailleDesPaiements(f.size, espace)
    if (refus) {
      setFichier({ jeton, nom: f.name, refus })
      return
    }
    setLectureEnCours(true)
    try {
      const octets = new Uint8Array(await f.arrayBuffer())
      if (dernierChoix.current !== jeton) return
      const lu = decoderLeFichier(octets, espace)
      if ('refus' in lu) {
        setFichier({ jeton, nom: f.name, refus: lu.refus })
        return
      }
      setFichier({ jeton, nom: f.name, texte: lu.texte, encodage: lu.encodage })
      setSeparateur(separateurPropose(lu.texte))
      setEnTeteChoisi(null)
    } catch {
      // Le navigateur n'a pas pu lire le fichier (`NotReadableError`, sous une phrase anglaise) : une phrase fixe, jamais la sienne.
      if (dernierChoix.current === jeton) setFichier({ jeton, nom: f.name, refus: FICHIER_ILLISIBLE_DIT[espace] })
    } finally {
      if (dernierChoix.current === jeton) setLectureEnCours(false)
    }
  }

  const texte = fichier && 'texte' in fichier ? fichier.texte : null
  const decoupe = useMemo(() => (texte == null ? null : decouperLeFichier(texte, separateur, espace)), [texte, separateur, espace])
  const enregistrements = decoupe && 'enregistrements' in decoupe ? decoupe.enregistrements : null
  const enTeteLisible = useMemo(
    () => enregistrements !== null && enregistrements.length > 0 && aLaFormeDUnEnTete(enregistrements[0].cellules),
    [enregistrements],
  )
  const enTete = enTeteChoisi ?? enTeteLisible
  // Une première ligne sans la forme d'un en-tête ne se montre jamais : cochée, elle est ôtée des données, et les colonnes
  // gardent leur rang pour nom.
  const tableau = useMemo(() => {
    if (enregistrements === null) return null
    const t = tableauDuFichier(enregistrements, enTete)
    return enTete && !enTeteLisible ? { ...t, colonnes: t.colonnes.map((_, i) => `Colonne ${i + 1}`) } : t
  }, [enregistrements, enTete, enTeteLisible])
  const genres = useMemo(() => (tableau ? genresDesColonnes(tableau.lignes, tableau.colonnes.length) : []), [tableau])
  const cle = fichier ? `${fichier.jeton}|${separateur}|${enTete}` : ''
  const parts = useMemo(() => (reglage?.cle === cle ? reglage.parts : reglageVide()), [reglage, cle])

  function changer(index: number, change: Partial<ReglageDUnePartALEcran>) {
    setAConfirmer(null)
    setReglage({ cle, parts: parts.map((p, i) => (i === index ? { ...p, ...change } : p)) })
  }
  function choisirColonne(index: number, usage: UsageDUneColonne, valeur: string) {
    const p = parts[index]
    changer(index, { colonnes: { ...p.colonnes, [usage]: valeur === '' ? null : Number(valeur) } })
  }

  // La saisie TELLE QU'ELLE PART : le réglage, puis la lecture, puis l'import et ses refus — mémoïsés sur le fichier découpé,
  // l'en-tête et le réglage (la lecture parcourt tout le fichier : elle ne se refait pas à chaque rendu, un clic sur
  // « Importer » compris) ; une clé qui change les recalcule.
  const choisi = useMemo(() => (tableau ? reglageChoisi(parts, espace) : null), [tableau, parts, espace])
  const reglageRetenu = choisi?.reglage ?? null
  const refusReglage = useMemo(
    () => (tableau && reglageRetenu ? refusDuReglage(reglageRetenu, tableau.colonnes.length) : null), [tableau, reglageRetenu],
  )
  const lecture = useMemo(
    () => (tableau && reglageRetenu && !refusReglage ? lireLesPaiements(tableau.lignes, reglageRetenu) : null),
    [tableau, reglageRetenu, refusReglage],
  )
  const imp = useMemo(() => (lecture ? importAEnvoyer(lecture) : null), [lecture])
  const jour = aujourdHuiAParis()
  const confrontation = useMemo(() => (imp ? confrontationAuxPaiementsEnBase(imp, enBase) : null), [imp, enBase])
  // Le remplacement d'une journée (NOE4R-Q2), sous son drapeau : un import bien formé dont un paiement est en base avec
  // d'autres chiffres ne se refuse plus — il se propose en remplacement, nommé, confirmé.
  const remplacement = useMemo(() => (REMPLACEMENT_DES_JOURNEES_PREVU && imp !== null && refusDeLImport(imp, jour) === null
    && confrontation?.conflit != null ? remplacementDesJournees(imp, enBase, associes) : null), [imp, jour, confrontation, enBase, associes])
  const refus = useMemo(() => (imp === null ? null
    : remplacement ? refusDuRemplacementAvantLEnvoi(imp, jour, remplacement) : refusAvantLEnvoi(imp, jour, enBase)), [imp, jour, remplacement, enBase])
  const journeeAssociee = remplacement?.journees.find((j) => j.associee) ?? null
  const dejaImportes = confrontation?.dejaImportes ?? 0
  const pret = imp !== null && refus === null
  // Ce que la confirmation nomme : l'import qui part, et, pour un remplacement, la version des journées et leurs totaux.
  const signature = useMemo(() => (imp === null ? null : JSON.stringify([imp, remplacement?.paiementsLus ?? null,
    remplacement?.journees.map((j) => [j.totalEnBase, j.totalApres]) ?? null])), [imp, remplacement])
  const confirme = aConfirmer !== null && aConfirmer === signature

  return (
    <div style={overlayStyle}>
      <div ref={fenetre}
        className="card" role="dialog" aria-modal="true" aria-labelledby="paiements-am-import-titre"
        style={{ width: 'min(860px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}
      >
        <h2 id="paiements-am-import-titre" style={{ marginTop: 0 }}>Importer des paiements de l’assurance maladie</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          {client
            ? 'Ton fichier est lu ici, dans ton navigateur : il ne part nulle part. Seuls les chiffres de l’aperçu partiront, au clic.'
            : 'Le fichier est lu ici, dans ce navigateur : il ne part nulle part. Seuls les chiffres de l’aperçu partiront, au clic.'}
        </p>

        <div className="field">
          <label htmlFor="paiements-am-fichier">Fichier CSV (10 Mo au plus)</label>
          <input
            id="paiements-am-fichier" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={choisir}
            disabled={occupe || lectureEnCours}
          />
          {fichier && <p className="muted nom-fichier" style={{ margin: '6px 0 0' }}>{`Fichier choisi : ${fichier.nom}`}</p>}
        </div>

        {lectureEnCours && <p className="muted">Lecture du fichier…</p>}
        {fichier && 'refus' in fichier && <p className="error-text" role="alert">{fichier.refus}</p>}

        {fichier && 'texte' in fichier && (
          <>
            {/* L'encodage dit au cabinet ; au praticien, « marque d'ordre » et « octets » ne disent rien (relecture du parcours du
                praticien à 390 px, 04/12/2026) : les noms des colonnes, montrés juste après, lui disent si son fichier se lit. */}
            {espace === 'cabinet' && <p className="muted" style={{ marginTop: 0 }}>{`Encodage : ${LIBELLES_ENCODAGE[fichier.encodage]}.`}</p>}
            <div className="field-row">
              <div className="field">
                <label htmlFor="paiements-am-separateur">Séparateur des colonnes</label>
                <select
                  id="paiements-am-separateur" value={separateur} disabled={occupe}
                  onChange={(e) => { setAConfirmer(null); setSeparateur(e.target.value as Separateur) }}
                >
                  {SEPARATEURS.map((s) => <option key={s} value={s}>{LIBELLES_SEPARATEUR[s]}</option>)}
                </select>
              </div>
              <div className="field">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={enTete} disabled={occupe} onChange={(e) => { setAConfirmer(null); setEnTeteChoisi(e.target.checked) }} />
                  La première ligne est un en-tête (les noms des colonnes)
                </label>
                {enregistrements !== null && !enTeteLisible && (
                  <p className="muted" style={{ marginTop: 4, fontSize: '0.85rem' }}>
                    {PREMIERE_LIGNE_SANS_EN_TETE}
                  </p>
                )}
              </div>
            </div>

            {decoupe && 'refus' in decoupe && <p className="error-text" role="alert">{decoupe.refus}</p>}

            {tableau && tableau.lignes.length === 0 && <p className="error-text" role="alert">{FICHIER_SANS_LIGNE_DIT[espace]}</p>}
            {tableau && tableau.lignes.length > 0 && (
              <>
                <h3 style={{ marginBottom: 6 }}>Les colonnes du fichier</h3>
                <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                  {`${tableau.lignes.length} ligne${tableau.lignes.length > 1 ? 's' : ''}${enTete ? ', l’en-tête ôté' : ''}. `
                    + 'Chaque colonne se montre par son nom et son genre, jamais par ses valeurs.'}
                </p>
                <div className="table-scroll tableau-adaptable">
                  <table className="table-empilable-etroite" aria-label="Colonnes du fichier">
                    <thead><tr><th>Colonne</th><th>Genre</th></tr></thead>
                    <tbody>
                      {tableau.colonnes.map((nom, i) => (
                        <tr key={i}>
                          <td data-libelle="Colonne">{nom}</td>
                          <td data-libelle="Genre">{genreDit(genres[i])}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h3 style={{ marginBottom: 6 }}>Le réglage des colonnes</h3>
                <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                  {client
                    ? 'Une ligne du fichier est une facture. Pour chaque part que ton fichier porte, choisis sa colonne de journée comptable et de montant, et, si ton fichier les a, celles du statut et de l’organisme. Rien n’est choisi pour toi.'
                    : 'Une ligne du fichier est une facture. Pour chaque part que le fichier porte, choisir sa colonne de journée comptable et de montant, et, si le fichier les a, celles du statut et de l’organisme. Rien n’est choisi d’avance.'}
                </p>
                {parts.map((p, index) => (
                  <fieldset key={p.part} style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', marginBottom: 10 }}>
                    <legend>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={p.retenue} disabled={occupe} onChange={(e) => changer(index, { retenue: e.target.checked })} />
                        {LIBELLES_DES_PARTS[p.part]}
                      </label>
                    </legend>
                    {p.retenue && (
                      <div className="field-row">
                        {USAGES.map((u) => (
                          <div className="field" key={u.usage}>
                            <label htmlFor={`paiements-am-${p.part}-${u.usage}`}>{u.libelle}</label>
                            <select
                              id={`paiements-am-${p.part}-${u.usage}`} value={p.colonnes[u.usage] ?? ''} disabled={occupe}
                              onChange={(e) => choisirColonne(index, u.usage, e.target.value)}
                            >
                              <option value="">{u.obligatoire ? 'À choisir…' : 'Aucune'}</option>
                              {tableau.colonnes.map((nom, i) => <option key={i} value={i}>{nom}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </fieldset>
                ))}

                <h3 style={{ marginBottom: 6 }}>L’aperçu</h3>
                {choisi?.manque ? (
                  <p className="muted" style={{ marginTop: 0 }}>{`L’aperçu attend : ${choisi.manque}`}</p>
                ) : refusReglage ? (
                  <p className="error-text" role="alert">{refusReglage}</p>
                ) : lecture && (
                  <>
                    {ecartsDits(lecture).map((phrase) => <p key={phrase} className="muted" style={{ margin: '0 0 4px' }}>{phrase}</p>)}
                    {imp === null ? (
                      <p className="error-text" role="alert">
                        {client
                          ? 'Aucun paiement ne se lit dans ce fichier avec ce réglage : rien ne peut partir. Vérifie les colonnes choisies.'
                          : 'Aucun paiement ne se lit dans ce fichier avec ce réglage : rien ne peut partir. Vérifier les colonnes choisies.'}
                      </p>
                    ) : (
                      <>
                        <p style={{ margin: '6px 0' }}>
                          {`${imp.paiements.length} paiement${imp.paiements.length > 1 ? 's' : ''}, ${montantDit(totalDesPaiements(imp.paiements))} `
                            + `au total ; ${rejetsDits(imp.rejets)}.`}
                        </p>
                        <TableauDesPaiements paiements={imp.paiements} libelle="Aperçu des paiements" />
                        {remplacement && remplacement.journees.length > 0 && (
                          <>
                            <h3 style={{ marginBottom: 6 }}>Les journées à remplacer</h3>
                            <p className="muted" style={{ marginTop: 0 }}>{presentationDuRemplacement(remplacement.journees.length, espace)}</p>
                            <ul aria-label="Journées à remplacer" style={{ marginTop: 0 }}>
                              {remplacement.journees.map((j) => <li key={j.journee}>{journeeARemplacerDite(j, espace)}</li>)}
                            </ul>
                          </>
                        )}
                        {refus && (
                          <p className="error-text" role="alert">
                            {journeeAssociee && refus === refusDeLaJourneeAssociee(journeeAssociee.journee)
                              ? refusDeLaJourneeAssocieeDit(journeeAssociee.journee, espace)
                              : pourLEspace(espace, refus)}
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}

        {confirme && imp && pret && (
          <p role="status" style={{ marginBottom: 0 }}>
            {remplacement
              ? `${confirmationDuRemplacement(remplacement, espace)} ${confirmationDeLImport(imp, enBase, espace)}`
              : confirmationDeLImport(imp, enBase, espace)}
          </p>
        )}
        {erreur && <p className="error-text" role="alert">{erreur}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={occupe}>Annuler</button>
          {confirme && imp && pret ? (
            <button
              type="button" className="btn btn-primary" disabled={occupe}
              onClick={() => onImporter(imp, remplacement ? remplacement.paiementsLus : null)}
            >
              {occupe ? 'Import…' : remplacement ? 'Confirmer le remplacement' : 'Confirmer l’import'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={occupe || !pret} onClick={() => setAConfirmer(signature)}>
              {imp && pret
                ? remplacement
                  ? boutonDuRemplacement(remplacement.journees.length)
                  : `Importer ${imp.paiements.length - dejaImportes} paiement${imp.paiements.length - dejaImportes > 1 ? 's' : ''}`
                : 'Importer'}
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
