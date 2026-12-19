import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { supabase } from '../../lib/supabase'
import { chargerHashsExistants, importerFichierDossier } from '../../lib/importFichiers'
import type { SousDossier } from '../../lib/types'
import { messageErreur } from '../../lib/messageErreur'
import { bilanDesRefus, poids, TAILLE_MAX_PIECE, type RefusDuDepot } from '../../lib/bornesStockage'
// Une photo HEIC se juge après sa conversion en JPEG, drapeau levé (lib/pieceADeposer.ts) ; baissé, le refus d'hier.
import { fichierADeposer, refusDUnePieceADeposer } from '../../lib/pieceADeposer'
import { hashFichier, pdfTropLourdPourEtreLu } from '../../lib/extraction'
import { PDF_TROP_LOURD_AVANT_ENVOI } from '../../lib/lectureDesPieces'
import { useFocusApresGeste, useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { accorder, accorderLeGroupe } from '../../lib/pluriel'
import { dontLesFichiersLaisses, fichierLaisseDe, type FichierLaisse } from '../../lib/orphelinDuDepot'
import { CONNEXION_COUPEE } from '../../lib/coupureDuReseau'
import {
  decisionDeLaReprise, estUnImportCoupe, FICHIER_NON_ENVOYE, FICHIER_PEUT_ETRE_ENVOYE, FICHIER_RETROUVE, phraseDeLImportCoupe,
  type DecisionDeLaReprise, type ListeRelue,
} from '../../lib/importCoupe'
import { erreurRejouable, libelleDuRejeu, phraseDesErreurs, rangsARejouer } from '../../lib/rejeuDuLot'

// `a_completer` : importé, mais la lecture n'a pas rendu sa date ou son montant (relecture du 04/11/2026, D5) — compté et
// marqué à part des imports réussis, jamais confondu avec eux. `peut_etre` et `non_envoye` : le fichier coupé par le réseau et
// ceux qui le suivaient, le lot arrêté (12/12/2026, lib/importCoupe.ts, comme « Ajouter des documents ») — ni importés, ni en erreur.
type StatutFichier = 'attente' | 'upload' | 'extraction' | 'ok' | 'a_completer' | 'doublon' | 'erreur' | 'peut_etre' | 'non_envoye'

interface FichierImport {
  file: File
  // Chemin de sous-dossier, dossier racine sélectionné inclus (sans le nom de fichier), ex.
  // "facturation 2023 / Transmedical". Jamais vide : au minimum le nom du dossier sélectionné.
  cheminDossier: string
  statut: StatutFichier
  message?: string
  // Un échec qui a laissé son fichier au stockage, ou peut-être (lib/orphelinDuDepot.ts) : lu sur l'erreur TYPÉE, jamais sur
  // son texte, pour que le bilan du haut les compte (relecture adverse de l'import en lot, 12/12/2026).
  laisse?: FichierLaisse
  // En erreur : un nouvel essai peut-il le faire passer (lib/rejeuDuLot.ts) ? Faux pour un refus qui tient au fichier ou que la
  // base a rendu — « Réessayer les fichiers en erreur » ne le renvoie pas.
  rejouable?: boolean
}

// webkitRelativePath ressemble à "DossierChoisi/2023/Achats/facture1.pdf" : le dernier segment est le
// nom du fichier, tout le reste (dossier racine sélectionné inclus) devient le chemin de sous-dossier
// — un sous_dossiers étant une table plate (pas d'arborescence), plusieurs niveaux sont aplatis en un
// seul nom. Le dossier racine est gardé (pas juste les niveaux en dessous) : si l'utilisateur importe
// directement un dossier précis (ex. sélectionner "Transmedical" plutôt qu'un gros dossier parent),
// c'est ce nom-là qui doit devenir le sous-dossier, pas être perdu.
function cheminSousDossier(relativePath: string): string {
  const segments = relativePath.split('/')
  return segments.slice(0, -1).join(' / ')
}

interface Props {
  dossierId: string
  sousDossiers: SousDossier[]
  onClose: () => void
  // La relecture de la liste de l'onglet : attendue avant que le verrou de l'import se relâche (12/12/2026).
  onImported: () => unknown
}

// Import en masse d'un dossier de fichiers complet : sélection d'une arborescence locale, création
// automatique des sous-dossiers manquants d'après la structure de fichiers, puis upload + extraction
// OCR séquentielle de chaque pièce (une par une — Textract a des quotas de débit, et ça permet un
// suivi de progression lisible plutôt qu'un mur d'attente). Chaque pièce arrive en statut "à valider" :
// l'extraction automatique reste à vérifier avant validation, comme pour un ajout à l'unité.
export default function ImportDossierModal({ dossierId, sousDossiers, onClose, onImported }: Props) {
  const [fichiers, setFichiers] = useState<FichierImport[]>([])
  // Les fichiers écartés au choix du dossier, sans leur nom : leur raison (le format, ou le poids face à la borne).
  const [ignores, setIgnores] = useState<RefusDuDepot[]>([])
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Ce que la relecture de la liste a décidé après une coupure (12/12/2026, lib/importCoupe.ts) : nulle tant qu'elle n'a pas eu lieu.
  const [reprise, setReprise] = useState<DecisionDeLaReprise | null>(null)
  // Verrou d'exécution, volontairement un ref et non l'état `running` : `setRunning(true)` ne prend
  // effet qu'au rendu suivant, donc `disabled={running}` laisse passer deux clics rapprochés. Les
  // deux appels entraient alors dans lancerImport(), chacun repartant avec SON ensemble d'empreintes
  // (chargerHashsExistants est appelé une fois par exécution) : deux boucles parallèles aveugles
  // l'une à l'autre, réimportant chaque fichier. Constaté sur un import réel — 141 lignes pour 78
  // fichiers, le dédoublonnage ne rattrapant que les paires où le minutage jouait en sa faveur.
  // Un ref s'écrit et se lit de façon synchrone : le second clic voit le verrou déjà posé.
  const enCours = useRef(false)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: running,
    saisieModifiee: fichiers.length > 0 && !done ? 'les fichiers choisis, pas encore importés' : null,
  })
  // Après un geste (l'import, la relecture, le rejeu), son bouton quitte la fenêtre : le focus perdu se rend au bilan du lot
  // (GESTES-Q1, lib/focusApresGeste.ts), au lieu de retomber sur la page masquée.
  const conteneurDuFocus = useFocusApresGeste<HTMLDivElement>(running)

  // Ce que le seau des pièces refuserait — un format qu'il n'admet pas, un fichier plus lourd que sa borne — est écarté
  // DÈS LE CHOIX du dossier, avant tout envoi, et compté avec sa raison (lib/bornesStockage.ts, ligne 22.6).
  async function handleFolderChange(e: ChangeEvent<HTMLInputElement>) {
    const liste = Array.from(e.target.files ?? [])
    const retenus: FichierImport[] = []
    const rejetes: RefusDuDepot[] = []
    for (const file of liste) {
      const relatif = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
      const refus = await refusDUnePieceADeposer(file)
      if (refus) {
        rejetes.push(refus)
        continue
      }
      retenus.push({ file, cheminDossier: cheminSousDossier(relatif), statut: 'attente' })
    }
    setFichiers(retenus)
    setIgnores(rejetes)
    setDone(false)
  }

  async function resoudreSousDossiers(): Promise<Map<string, string>> {
    const cheminsNecessaires = [...new Set(fichiers.map((f) => f.cheminDossier).filter(Boolean))]
    const map = new Map<string, string>()
    for (const s of sousDossiers) map.set(s.nom, s.id)
    for (const chemin of cheminsNecessaires) {
      if (map.has(chemin)) continue
      const { data, error } = await supabase.from('sous_dossiers').insert({ dossier_id: dossierId, nom: chemin }).select().single()
      if (!error && data) {
        map.set(chemin, data.id)
        continue
      }
      // UN SOUS-DOSSIER QUE LA BASE A DÉJÀ (relecture adverse du 12/12/2026, lot 35) : la liste de l'onglet peut ne pas le
      // porter — créé depuis par un autre onglet, par un essai précédent dont la relecture n'est pas revenue, ou lue en partie.
      // L'index unique (dossier_id, nom) refusait alors l'insertion (23505), et tout le lot s'arrêtait « sans avoir démarré ».
      // Il se relit par son nom, et le lot le reprend.
      if (error?.code === '23505') {
        const { data: existant, error: erreurRelue } = await supabase.from('sous_dossiers').select('id')
          .eq('dossier_id', dossierId).eq('nom', chemin).maybeSingle()
        if (erreurRelue) throw erreurRelue
        if (existant) {
          map.set(chemin, existant.id as string)
          continue
        }
      }
      throw error ?? new Error(`le sous-dossier « ${chemin} » n’a pas été créé`)
    }
    return map
  }

  function setStatutFichier(index: number, statut: StatutFichier, message?: string, laisse?: FichierLaisse, rejouable?: boolean) {
    setFichiers((prev) => prev.map((f, i) => (i === index ? { ...f, statut, message, laisse, rejouable } : f)))
  }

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
  // Ici la fausse bonne nouvelle était ÉCRITE : le résumé ne s'affiche que si `done`, et il annonçait
  // « 0 importé(s), 0 déjà importé(s), 0 en erreur » — zéro erreur, précisément quand tout avait
  // échoué.
  //
  // LA REPRISE (12/12/2026, lib/importCoupe.ts) : `relance` porte les rangs que la relecture de la liste a décidés ; sans elle,
  // seuls partent les fichiers « en attente ». LE REJEU (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts) : les fichiers restés en erreur
  // qu'un nouvel essai peut faire passer, par la même boucle, les empreintes relues en entier avant le premier dépôt ; le bilan du
  // lot reste affiché pendant qu'ils repartent. Jamais un fichier importé, déjà importé ou refusé : chaque rang se rejuge ici.
  async function lancerImport(relance?: { sorte: 'reprise' | 'rejeu'; rangs: readonly number[] }) {
    // Posé avant tout `await` : c'est ce qui rend le verrou effectif contre un double clic.
    if (enCours.current) return
    enCours.current = true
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
      // LA SESSION ET LES EMPREINTES D'ABORD, LES SOUS-DOSSIERS ENSUITE (relecture adverse du 12/12/2026, lot 35) : rien ne se
      // crée tant que le lot peut encore s'arrêter sans avoir rien envoyé. La session relue avant la boucle, comme dans
      // « Ajouter des documents » : sans elle, `userData.user!.id` levait pour chaque fichier, et chacune des deux cents
      // lignes disait en anglais « Cannot read properties of null », après que les sous-dossiers avaient été créés.
      const hashsConnus = await chargerHashsExistants(dossierId)
      const { data: userData, error: erreurSession } = await supabase.auth.getUser()
      const utilisateur = userData?.user ?? null
      if (erreurSession || utilisateur === null) {
        setErreur('L’import n’a pas démarré : votre session n’a pas pu être relue. Reconnectez-vous, puis recommencez — aucun '
          + 'fichier n’a été envoyé et rien n’a été créé.')
        return
      }
      const sousDossierParChemin = await resoudreSousDossiers()

      // LE LOT COUPÉ S'ARRÊTE (12/12/2026, lib/importCoupe.ts, la règle des lots du cabinet) : le fichier en cours est peut-être
      // envoyé, les suivants partiraient dans le même vide, et chacun des deux cents se dirait « en erreur ».
      let importes = fichiers.filter((f) => f.statut === 'ok' || f.statut === 'a_completer').length
      for (let k = 0; k < rangs.length; k++) {
        const i = rangs[k]
        const { file, cheminDossier } = fichiers[i]
        try {
          const resultat = await importerFichierDossier({
            dossierId,
            file,
            sousDossierId: sousDossierParChemin.get(cheminDossier) ?? null,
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
      setErreur(`${messageErreur(err, "L'import n'a pas pu démarrer.")} ${relance === undefined ? 'Aucun fichier' : relance.sorte === 'reprise' ? 'Aucun fichier de la reprise' : 'Aucun fichier réessayé'} `
        + 'n\'a été importé. Des sous-dossiers ont pu être créés au passage : un nouvel essai les reprend, sans les doubler.')
    } finally {
      // La liste relue AVANT de relâcher le verrou (12/12/2026, comme « Ajouter des documents ») : un nouveau geste viserait sinon
      // une liste d'avant l'import. Une relecture qui lève se journalise ; l'onglet dit lui-même une lecture partielle.
      try {
        await onImported()
      } catch (relecture) {
        console.error('[ImportDossierModal] relecture de la liste après l’import :', relecture)
      } finally {
        enCours.current = false
        setRunning(false)
      }
    }
  }

  // APRÈS UNE COUPURE, LA LISTE RELUE EN ENTIER DÉCIDE DE LA REPRISE (12/12/2026, lib/importCoupe.ts) : le fichier « peut-être
  // envoyé » s'y cherche par son empreinte — trouvé, il est importé ; absent, il repart avec les « non envoyés ». Relue en partie,
  // rien n'est offert, et la fenêtre le dit. Sous le verrou de l'import : une reprise ne part pas pendant la relecture.
  async function relireLaListe() {
    if (enCours.current) return
    enCours.current = true
    setRunning(true)
    try {
      let liste: ListeRelue
      try {
        liste = { complete: true, empreintes: await chargerHashsExistants(dossierId) }
      } catch (err) {
        console.error('[ImportDossierModal] relecture de la liste après la coupure :', err)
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
        console.error('[ImportDossierModal] relecture de la liste de l’onglet :', relecture)
      }
    } finally {
      enCours.current = false
      setRunning(false)
    }
  }

  const coupe = fichiers.some((f) => f.statut === 'peut_etre' || f.statut === 'non_envoye')
  const nbOk = fichiers.filter((f) => f.statut === 'ok').length
  const nbACompleter = fichiers.filter((f) => f.statut === 'a_completer').length
  const nbDoublons = fichiers.filter((f) => f.statut === 'doublon').length
  const nbErreur = fichiers.filter((f) => f.statut === 'erreur').length
  const aRejouer = rangsARejouer(fichiers)

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-import-dossier" style={{ width: 'min(640px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-import-dossier" style={{ marginTop: 0 }}>Importer un dossier complet</h2>
        <p className="muted" style={{ marginTop: -8, marginBottom: 4 }}>
          Sélectionnez le dossier de fichiers racine sur votre ordinateur — chaque sous-dossier devient
          un sous-dossier ici, chaque fichier est trié et extrait automatiquement.
        </p>
        <details className="muted" style={{ marginBottom: 14 }}>
          <summary style={{ cursor: 'pointer' }}>En savoir plus</summary>
          <p style={{ marginTop: 6, marginBottom: 0 }}>
            Chaque PDF/JPG/PNG passe par l'extraction, qui trie aussi le document : une facture
            atterrit dans Pièces (à vérifier avant validation, comme d'habitude), un relevé bancaire /
            appel de cotisation / attestation atterrit dans l'onglet Documents — reclassable à la main
            si le tri automatique s'est trompé. Un CSV est classé directement en relevé bancaire
            (Textract ne sait pas le lire), à importer ensuite depuis l'onglet Banque. Un fichier déjà
            importé dans ce dossier (même contenu, même si le nom a changé) est repéré et ignoré, pas
            dupliqué. Un autre format, ou un fichier de plus de {poids(TAILLE_MAX_PIECE)}, est écarté dès le choix du
            dossier, et compté.
          </p>
        </details>

        {fichiers.length === 0 && (
          <div className="field">
            <label htmlFor="dossier">Dossier</label>
            <input
              id="dossier"
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              onChange={handleFolderChange}
            />
          </div>
        )}

        {fichiers.length === 0 && ignores.length > 0 && (
          <p className="muted" style={{ marginTop: -4 }}>Aucun fichier à importer dans ce dossier — {bilanDesRefus('pieces', ignores)}.</p>
        )}

        {fichiers.length > 0 && (
          <div ref={conteneurDuFocus}>
            <p className="muted" data-focus-apres-geste style={{ marginTop: -4 }}>
              {accorder(fichiers.length, 'fichier')} à importer
              {ignores.length > 0 && ` — ${bilanDesRefus('pieces', ignores)}`}
              {/* « 0 importé, 2 importés sans lecture complète » se contredisait : à côté de ceux qui restent à compléter, ceux que la
                  lecture a remplis se disent « importés et lus » (relecture du dossier neuf, 18/12/2026). */}
              {done && ` — ${accorderLeGroupe(nbOk, nbACompleter > 0 ? 'importé[s] et lu[s]' : 'importé[s]')}${nbACompleter > 0 ? `, ${accorderLeGroupe(nbACompleter, 'importé[s]')} sans lecture complète, à compléter` : ''}, ${accorderLeGroupe(nbDoublons, 'déjà importé[s]')}, ${nbErreur} en erreur${dontLesFichiersLaisses(fichiers.map((f) => (f.statut === 'erreur' ? f.laisse : null)))}`}
            </p>

            {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, le statut de chaque fichier passait
                derrière un défilement latéral, que le nom d'un fichier sans espace allongeait encore. */}
            <div className="table-scroll tableau-adaptable" style={{ maxHeight: 320, border: '1px solid var(--color-border)', borderRadius: 8 }}>
              <table className="table-empilable-etroite">
                <thead>
                  <tr><th>Fichier</th><th>Sous-dossier</th><th>Statut</th></tr>
                </thead>
                <tbody>
                  {fichiers.map((f, i) => (
                    <tr key={i}>
                      <td className="nom-fichier" data-libelle="Fichier">{f.file.name}</td>
                      <td data-libelle="Sous-dossier">{f.cheminDossier || '—'}</td>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {erreur && <p className="error-text" role="alert" style={{ marginTop: 12 }}>{erreur}</p>}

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
          {fichiers.length > 0 && !done && !coupe && (
            <button type="button" className="btn btn-primary" disabled={running} onClick={() => lancerImport()}>
              {running ? 'Import en cours…' : `Importer ${accorder(fichiers.length, 'fichier')}`}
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
