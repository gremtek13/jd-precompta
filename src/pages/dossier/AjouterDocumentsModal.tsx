import { useRef, useState, type ChangeEvent, type CSSProperties, type DragEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { chargerHashsExistants, importerFichierDossier } from '../../lib/importFichiers'
import type { SousDossier } from '../../lib/types'
import { messageErreur } from '../../lib/messageErreur'
import { CONNEXION_COUPEE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { bilanDesRefus, poids, TAILLE_MAX_PIECE, type RefusDuDepot } from '../../lib/bornesStockage'
// Une photo HEIC se juge après sa conversion en JPEG, drapeau levé (lib/pieceADeposer.ts) ; baissé, le refus d'hier.
import { fichierADeposer, refusDUnePieceADeposer } from '../../lib/pieceADeposer'
import { hashFichier, pdfTropLourdPourEtreLu } from '../../lib/extraction'
import { PDF_TROP_LOURD_AVANT_ENVOI } from '../../lib/lectureDesPieces'
import { useFocusApresGeste, useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { accorder, accorderLeGroupe } from '../../lib/pluriel'
import { dontLesFichiersLaisses, fichierLaisseDe, type FichierLaisse } from '../../lib/orphelinDuDepot'
import {
  decisionDeLaReprise, estUnImportCoupe, FICHIER_NON_ENVOYE, FICHIER_PEUT_ETRE_ENVOYE, FICHIER_RETROUVE, phraseDeLImportCoupe,
  type DecisionDeLaReprise, type ListeRelue,
} from '../../lib/importCoupe'
import { erreurRejouable, libelleDuRejeu, phraseDesErreurs, rangsARejouer } from '../../lib/rejeuDuLot'

// `a_completer` : importé, mais la lecture n'a pas rendu sa date ou son montant (relecture du 04/11/2026, D5) — compté et
// marqué à part des imports réussis, jamais confondu avec eux. `peut_etre` et `non_envoye` : le fichier coupé par le réseau et
// ceux qui le suivaient, le lot arrêté (12/12/2026, lib/importCoupe.ts) — ni importés, ni en erreur.
type StatutFichier = 'attente' | 'upload' | 'extraction' | 'ok' | 'a_completer' | 'doublon' | 'erreur' | 'peut_etre' | 'non_envoye'

interface FichierAjout {
  file: File
  statut: StatutFichier
  message?: string
  // Un échec qui a laissé son fichier au stockage, ou peut-être : lu sur l'erreur TYPÉE (lib/orphelinDuDepot.ts), compté au bilan.
  laisse?: FichierLaisse
  // En erreur : un nouvel essai peut-il le faire passer (lib/rejeuDuLot.ts) ? Faux pour un refus qui tient au fichier ou que la
  // base a rendu — « Réessayer les fichiers en erreur » ne le renvoie pas.
  rejouable?: boolean
}

interface Props {
  dossierId: string
  sousDossiers: SousDossier[]
  onClose: () => void
  // La relecture de la liste de l'onglet : attendue avant que le verrou de l'import se relâche (12/12/2026).
  onImported: () => unknown
}

// Point d'entrée unique pour ajouter un ou plusieurs fichiers à un dossier — ouvert aussi bien depuis
// l'onglet Pièces que depuis Documents (voir PiecesTab, DocumentsTab). Inutile de savoir à l'avance si
// un fichier est une facture ou un relevé/attestation avant de choisir le bon onglet : chaque fichier
// est trié automatiquement, comme pour l'import en masse (voir lib/importFichiers), qu'on l'ait déposé
// depuis l'un ou l'autre écran.
export default function AjouterDocumentsModal({ dossierId, sousDossiers, onClose, onImported }: Props) {
  const [fichiers, setFichiers] = useState<FichierAjout[]>([])
  // Les fichiers écartés au choix, sans leur nom : leur raison (le format, ou le poids face à la borne du seau).
  const [ignores, setIgnores] = useState<RefusDuDepot[]>([])
  const [sousDossierId, setSousDossierId] = useState('')
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Ce que la relecture de la liste a décidé après une coupure (12/12/2026, lib/importCoupe.ts) : nulle tant qu'elle n'a pas eu lieu.
  const [reprise, setReprise] = useState<DecisionDeLaReprise | null>(null)
  const [dragOver, setDragOver] = useState(false)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: running,
    saisieModifiee: fichiers.length > 0 && !done ? 'les documents choisis, pas encore ajoutés' : null,
  })
  // Après un geste (l'import, la relecture, le rejeu), son bouton quitte la fenêtre : le focus perdu se rend au bilan du lot
  // (GESTES-Q1, lib/focusApresGeste.ts), au lieu de retomber sur la page masquée.
  const conteneurDuFocus = useFocusApresGeste<HTMLDivElement>(running)

  // Ce que le seau des pièces refuserait — un format qu'il n'admet pas, un fichier plus lourd que sa borne — est écarté
  // DÈS LE CHOIX, avant tout envoi, et compté avec sa raison (lib/bornesStockage.ts, ligne 22.6).
  //
  // LA VÉRIFICATION SE DIT PENDANT QU'ELLE DURE (BOR6, essai du 20/11/2026 dans un vrai navigateur) : un PDF est lu par pdf.js
  // pour y reconnaître un bordereau de télétransmission, page par page ; une facture fictive de 5 Mio et 3 347 pages de texte
  // y a demandé 15 secondes, pendant lesquelles la fenêtre ne montrait rien — ni le fichier, ni une raison d'attendre.
  const [enVerification, setEnVerification] = useState(0)
  async function ajouterFichiers(liste: FileList | File[]) {
    const choisis = Array.from(liste)
    const acceptes: FichierAjout[] = []
    const refuses: RefusDuDepot[] = []
    setEnVerification((n) => n + choisis.length)
    try {
      for (const file of choisis) {
        const refus = await refusDUnePieceADeposer(file)
        if (refus) refuses.push(refus)
        else acceptes.push({ file, statut: 'attente' })
      }
    } finally {
      setEnVerification((n) => n - choisis.length)
    }
    setFichiers((prev) => [...prev, ...acceptes])
    if (refuses.length > 0) setIgnores((prev) => [...prev, ...refuses])
    setDone(false)
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) ajouterFichiers(e.target.files)
    e.target.value = ''
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) ajouterFichiers(e.dataTransfer.files)
  }

  function retirer(index: number) {
    setFichiers((prev) => prev.filter((_, i) => i !== index))
  }

  function setStatutFichier(index: number, statut: StatutFichier, message?: string, laisse?: FichierLaisse, rejouable?: boolean) {
    setFichiers((prev) => prev.map((f, i) => (i === index ? { ...f, statut, message, laisse, rejouable } : f)))
  }

  // Verrou en `useRef`, et POSÉ AVANT LE `try` : `running` est un état React, donc le rendu
  // conditionnel du bouton (`peutImporter && !running`) ne prend effet qu'au rendu SUIVANT et laisse
  // passer deux clics rapprochés (CLAUDE.md). Dans le `try`, le `return` du deuxième sortirait par
  // le `finally`, qui relâcherait le verrou du PREMIER, encore en cours.
  //
  // Le doublon coûte exactement ce qu'il a coûté à l'origine du projet : chaque exécution repart
  // avec SON `chargerHashsExistants`, donc deux boucles parallèles aveugles l'une à l'autre — le
  // dédoublonnage ne rattrape alors que les paires où le minutage joue en sa faveur (141 lignes
  // importées pour 78 fichiers). Ici c'est le point d'entrée quotidien, ouvert depuis Pièces comme
  // depuis Documents, pas l'import d'arborescence.
  const importEnCours = useRef(false)

  // UN IMPORT QUI ÉCHOUE AVANT LA BOUCLE NE DISAIT RIEN, ET SE DÉCLARAIT TERMINÉ.
  //
  // `chargerHashsExistants` LÈVE délibérément quand les empreintes ne peuvent pas se dire complètes
  // (lib/importFichiers : « mieux vaut lever que conclure "pas encore importé" ») — et ce `try`
  // n'avait AUCUN `catch`. L'exception s'échappait donc d'un gestionnaire d'`onClick`, que personne
  // n'attend : rejet non capturé, aucun message, et le `finally` posait quand même `done`, c'est-à-
  // dire l'affichage de fin. L'opérateur voyait une modale terminée, ses fichiers restés « en
  // attente », et aucune raison ; recliquer rendait le même silence (le défaut de
  // `SuperPdpModal.retirer`, CLAUDE.md).
  //
  // `done` ne se pose donc plus que sur un parcours réellement mené à son terme, et la cause est
  // NOMMÉE. `onImported()` reste dans le `finally` : un échec survenu en cours de boucle laisse de
  // vrais imports derrière lui, que l'écran parent doit relire.
  //
  // LA REPRISE (12/12/2026, lib/importCoupe.ts) : `relance` porte les rangs que la relecture de la liste a décidés ; sans elle,
  // seuls partent les fichiers « en attente ». LE REJEU (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts) : les fichiers restés en erreur
  // qu'un nouvel essai peut faire passer, par la même boucle, les empreintes relues en entier avant le premier dépôt ; le bilan du
  // lot reste affiché pendant qu'ils repartent. Jamais un fichier importé, déjà présent ou refusé : chaque rang se rejuge ici.
  async function lancerImport(relance?: { sorte: 'reprise' | 'rejeu'; rangs: readonly number[] }) {
    if (importEnCours.current) return
    importEnCours.current = true
    setRunning(true)
    if (relance?.sorte !== 'rejeu') setDone(false)
    setErreur(null)
    setReprise(null)
    const rangs = relance === undefined
      ? fichiers.flatMap((f, i) => (f.statut === 'attente' ? [i] : []))
      : relance.sorte === 'reprise'
        ? relance.rangs.filter((i) => fichiers[i]?.statut === 'peut_etre' || fichiers[i]?.statut === 'non_envoye')
        : relance.rangs.filter((i) => fichiers[i]?.statut === 'erreur' && fichiers[i]?.rejouable === true)
    try {
      const hashsConnus = await chargerHashsExistants(dossierId)
      // La session relue AVANT la boucle (relecture du 12/12/2026) : sans elle, `userData.user!.id` levait pour chaque
      // fichier, et chaque ligne disait en anglais « Cannot read properties of null ».
      const { data: userData, error: erreurSession } = await supabase.auth.getUser()
      const utilisateur = userData?.user ?? null
      if (erreurSession || utilisateur === null) {
        // Une coupure n'est pas une session perdue (relecture adverse du 12/12/2026) : « reconnectez-vous » ne la répare pas.
        setErreur(erreurSession && estUneCoupureDuReseau(erreurSession)
          ? `L’import n’a pas démarré : ${CONNEXION_COUPEE} avant la relecture de votre session. Recommencez une fois le réseau `
            + 'revenu — aucun fichier n’a été envoyé et rien n’a été créé.'
          : 'L’import n’a pas démarré : votre session n’a pas pu être relue. Reconnectez-vous, puis recommencez — aucun '
            + 'fichier n’a été envoyé et rien n’a été créé.')
        return
      }

      // LE LOT COUPÉ S'ARRÊTE (12/12/2026, lib/importCoupe.ts, la règle des lots du cabinet) : le fichier en cours est peut-être
      // envoyé, les suivants partiraient dans le même vide, et chacun se dirait « en erreur ».
      let importes = fichiers.filter((f) => f.statut === 'ok' || f.statut === 'a_completer').length
      for (let k = 0; k < rangs.length; k++) {
        const i = rangs[k]
        try {
          const resultat = await importerFichierDossier({
            dossierId,
            file: fichiers[i].file,
            sousDossierId: sousDossierId || null,
            hashsConnus,
            userId: utilisateur.id,
            onProgress: (phase) => setStatutFichier(i, phase),
          })
          setStatutFichier(i, resultat.aCompleter ? 'a_completer' : resultat.statut, resultat.message, undefined,
            resultat.statut === 'erreur' ? resultat.definitif !== true : undefined)
          if (resultat.statut === 'ok') importes++
        } catch (err) {
          if (estUnImportCoupe(err)) {
            setStatutFichier(i, 'peut_etre', `${FICHIER_PEUT_ETRE_ENVOYE} : ${messageErreur(err, CONNEXION_COUPEE)}`, fichierLaisseDe(err) ?? undefined)
            for (const j of rangs.slice(k + 1)) setStatutFichier(j, 'non_envoye', FICHIER_NON_ENVOYE)
            setErreur(phraseDeLImportCoupe({ importes, total: fichiers.length, nonEnvoyes: rangs.length - k - 1 }))
            break
          }
          setStatutFichier(i, 'erreur', messageErreur(err, "Échec de l'import"), fichierLaisseDe(err) ?? undefined, erreurRejouable(err))
        }
      }
      setDone(true)
    } catch (err) {
      setErreur(`${messageErreur(err, "L'import n'a pas pu démarrer.")} ${relance === undefined ? 'Aucun fichier' : relance.sorte === 'reprise' ? 'Aucun fichier de la reprise' : 'Aucun fichier réessayé'} n'a été importé et rien n'a été créé : seule `
        + 'la lecture des empreintes déjà connues a échoué, avant le premier dépôt. Réessayez.')
    } finally {
      // La liste relue AVANT de relâcher le verrou (12/12/2026) : un nouveau geste viserait sinon une liste d'avant l'import.
      // Une relecture qui lève se journalise ; l'onglet dit lui-même une lecture partielle.
      try {
        await onImported()
      } catch (relecture) {
        console.error('[AjouterDocumentsModal] relecture de la liste après l’import :', relecture)
      } finally {
        importEnCours.current = false
        setRunning(false)
      }
    }
  }

  // APRÈS UNE COUPURE, LA LISTE RELUE EN ENTIER DÉCIDE DE LA REPRISE (12/12/2026, lib/importCoupe.ts) : le fichier « peut-être
  // envoyé » s'y cherche par son empreinte — trouvé, il est importé ; absent, il repart avec les « non envoyés ». Relue en partie,
  // rien n'est offert, et la fenêtre le dit. Sous le verrou de l'import : une reprise ne part pas pendant la relecture.
  async function relireLaListe() {
    if (importEnCours.current) return
    importEnCours.current = true
    setRunning(true)
    try {
      let liste: ListeRelue
      try {
        liste = { complete: true, empreintes: await chargerHashsExistants(dossierId) }
      } catch (err) {
        console.error('[AjouterDocumentsModal] relecture de la liste après la coupure :', err)
        liste = { complete: false }
      }
      // L'empreinte du fichier DÉPOSÉ, celle que la base garde : le JPEG d'une photo HEIC convertie (drapeau levé,
      // lib/pieceADeposer.ts, la conversion déjà faite rendue telle quelle), jamais celle de la photo choisie.
      const empreintes = await Promise.all(fichiers.map((f) => (f.statut === 'peut_etre'
        ? fichierADeposer(f.file).then((r) => hashFichier(r.fichier)).catch(() => null)
        : null)))
      const decision = decisionDeLaReprise(fichiers.map((f, i) => ({ statut: f.statut, empreinte: empreintes[i] })), liste)
      for (const i of decision.retrouves) setStatutFichier(i, 'ok', FICHIER_RETROUVE)
      // La phrase de la coupure comptait les fichiers d'avant la relecture : la liste relue en entier la remplace.
      if (liste.complete) setErreur(null)
      setReprise(decision)
      // La liste de l'onglet aussi, que la coupure a pu laisser d'avant l'import.
      try {
        await onImported()
      } catch (relecture) {
        console.error('[AjouterDocumentsModal] relecture de la liste de l’onglet :', relecture)
      }
    } finally {
      importEnCours.current = false
      setRunning(false)
    }
  }

  const coupe = fichiers.some((f) => f.statut === 'peut_etre' || f.statut === 'non_envoye')
  const nbOk = fichiers.filter((f) => f.statut === 'ok').length
  const nbACompleter = fichiers.filter((f) => f.statut === 'a_completer').length
  const nbDoublons = fichiers.filter((f) => f.statut === 'doublon').length
  const nbErreur = fichiers.filter((f) => f.statut === 'erreur').length
  const aRejouer = rangsARejouer(fichiers)
  // Ce qui part au clic : les seuls fichiers en attente, jamais ceux que l'import a déjà passés (import-lot-cabinet#2).
  const nbEnAttente = fichiers.filter((f) => f.statut === 'attente').length
  const peutImporter = nbEnAttente > 0

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-ajouter-documents" style={{ width: 'min(560px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-ajouter-documents" style={{ marginTop: 0 }}>Ajouter des documents</h2>
        <p className="muted" style={{ marginTop: -8, marginBottom: 4 }}>
          Déposez une ou plusieurs pièces, photos, relevés ou attestations — chaque fichier est trié
          et extrait automatiquement.
        </p>
        <details className="muted" style={{ marginBottom: 14 }}>
          <summary style={{ cursor: 'pointer' }}>En savoir plus</summary>
          <p style={{ marginTop: 6, marginBottom: 0 }}>
            Une facture atterrit dans Justificatifs (à vérifier avant validation), un relevé
            bancaire, un appel de cotisation ou une attestation atterrit dans Documents
            administratifs. Un fichier déjà présent dans ce dossier (même contenu, même si le nom a
            changé) est repéré et ignoré, pas dupliqué.
          </p>
        </details>

        {!running && (
          <div className="field">
            <label htmlFor="sous-dossier-ajout">Sous-dossier (optionnel, appliqué à tout le lot)</label>
            <select id="sous-dossier-ajout" value={sousDossierId} onChange={(e) => setSousDossierId(e.target.value)}>
              <option value="">— Aucun —</option>
              {sousDossiers.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
            </select>
          </div>
        )}

        {!running && !done && (
          <label
            className="dropzone"
            data-dragover={dragOver || undefined}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            📎 Déposez des fichiers ici, ou cliquez pour choisir (PDF, JPG, PNG, CSV — {poids(TAILLE_MAX_PIECE)} au plus par fichier)
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.csv" className="champ-de-fichier-masque" onChange={handleFileInput} />
          </label>
        )}

        {enVerification > 0 && (
          <p className="muted" role="status" style={{ marginTop: 12, marginBottom: 4 }}>
            Vérification de {accorder(enVerification, 'fichier')} avant l’envoi…
          </p>
        )}

        {fichiers.length === 0 && ignores.length > 0 && (
          <p className="muted" style={{ marginTop: 12, marginBottom: 4 }}>Aucun fichier retenu — {bilanDesRefus('pieces', ignores)}.</p>
        )}

        {fichiers.length > 0 && (
          <div ref={conteneurDuFocus}>
            <p className="muted" data-focus-apres-geste style={{ marginTop: 12, marginBottom: 4 }}>
              {accorder(fichiers.length, 'fichier')}
              {ignores.length > 0 && ` — ${bilanDesRefus('pieces', ignores)}`}
              {/* « 0 importé, 2 importés sans lecture complète » se contredisait : à côté de ceux qui restent à compléter, ceux que la
                  lecture a remplis se disent « importés et lus » (relecture du dossier neuf, 18/12/2026). */}
              {done && ` — ${accorderLeGroupe(nbOk, nbACompleter > 0 ? 'importé[s] et lu[s]' : 'importé[s]')}${nbACompleter > 0 ? `, ${accorderLeGroupe(nbACompleter, 'importé[s]')} sans lecture complète, à compléter` : ''}, ${accorderLeGroupe(nbDoublons, 'déjà présent[s]')}, ${nbErreur} en erreur${dontLesFichiersLaisses(fichiers.map((f) => (f.statut === 'erreur' ? f.laisse : null)))}`}
            </p>

            {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, le statut de chaque fichier et son bouton
                de retrait passaient derrière un défilement latéral, que le nom d'un fichier sans espace allongeait encore. */}
            <div className="table-scroll tableau-adaptable" style={{ maxHeight: 280, border: '1px solid var(--color-border)', borderRadius: 8 }}>
              <table className="table-empilable-etroite">
                <thead>
                  <tr><th>Fichier</th><th>Statut</th><th></th></tr>
                </thead>
                <tbody>
                  {fichiers.map((f, i) => (
                    <tr key={i}>
                      <td data-libelle="Fichier" className="nom-fichier">{f.file.name}</td>
                      <td data-libelle="Statut">
                        {f.statut === 'attente' && (
                          <span className="muted">
                            {pdfTropLourdPourEtreLu(f.file) ? `En attente — ${PDF_TROP_LOURD_AVANT_ENVOI}` : 'En attente'}
                          </span>
                        )}
                        {f.statut === 'upload' && <span className="badge badge-neutral">Envoi…</span>}
                        {f.statut === 'extraction' && <span className="badge badge-neutral">Extraction…</span>}
                        {f.statut === 'ok' && <span className="badge badge-ok">{f.message ?? 'Importé'}</span>}
                        {f.statut === 'a_completer' && <span className="badge badge-warning">{f.message ?? 'Importé, à compléter'}</span>}
                        {f.statut === 'doublon' && <span className="badge badge-neutral">{f.message}</span>}
                        {f.statut === 'erreur' && <span className="badge badge-danger">{f.message ?? 'Erreur'}</span>}
                        {f.statut === 'peut_etre' && <span className="badge badge-warning">{f.message ?? FICHIER_PEUT_ETRE_ENVOYE}</span>}
                        {f.statut === 'non_envoye' && <span className="badge badge-neutral">{f.message ?? FICHIER_NON_ENVOYE}</span>}
                      </td>
                      <td className="td-boutons col-retrait">
                        {/* Hors import seulement, comme la zone de dépôt (import-lot-cabinet#1, relecture adverse du 26/12/2026) : le lot
                            part sur la liste lue au clic, et ses statuts se posent par rang — un fichier retiré pendant l'import partait
                            quand même, et les statuts glissaient d'une ligne. */}
                        {f.statut === 'attente' && !running && (
                          <button type="button" className="btn btn-outline btn-sm" title="Retirer" onClick={() => retirer(i)}>✕</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {erreur && (
          <p className="error-text" style={{ marginTop: 12 }}>{erreur}</p>
        )}

        {reprise && (
          <p className={reprise.offerte || !coupe ? 'muted' : 'error-text'} role="status" style={{ marginTop: 12 }}>{reprise.phrase}</p>
        )}

        {/* Ce qui se réessaie, et pourquoi le reste ne se réessaie pas (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts) : dit après chaque
            lot fini, le rejeu compris, sur ce qui reste en erreur. */}
        {done && !running && !coupe && nbErreur > 0 && (
          <p className="muted" role="status" style={{ marginTop: 12 }}>{phraseDesErreurs(nbErreur, aRejouer.length)}</p>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" disabled={running} onClick={onClose}>
            {done ? 'Fermer' : 'Annuler'}
          </button>
          {peutImporter && !running && (
            <button type="button" className="btn btn-primary" onClick={() => lancerImport()}>
              Importer {accorder(nbEnAttente, 'fichier')}
            </button>
          )}
          {coupe && !running && !reprise?.offerte && (
            <button type="button" className="btn btn-outline" onClick={relireLaListe}>Relire la liste</button>
          )}
          {done && !coupe && !running && aRejouer.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => lancerImport({ sorte: 'rejeu', rangs: aRejouer })}>
              {libelleDuRejeu(aRejouer.length)}
            </button>
          )}
          {coupe && !running && reprise?.offerte && (
            <button type="button" className="btn btn-primary" onClick={() => lancerImport({ sorte: 'reprise', rangs: reprise.aRelancer })}>Reprendre l’import</button>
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
