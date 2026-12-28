import { useRef, useState, type ChangeEvent } from 'react'
import { dossierEnBase, restaurerSauvegarde, retirerDossierPartiel, verifierRestauration, type SauvegardeDossier } from '../lib/sauvegardeDonnees'
import {
  LIBELLE_RELECTURE_DU_DOSSIER, LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL, avisDeLaCreationIncertaine, avisDuDossierPartiel, creationIncertaineDe,
  descriptionDuRetrait, dossierPartielDe, horsPerimetreAAfficher, messageApresRetrait, messageDossierAbsent, nomDuDossierPartiel,
  relectureImpossible, type DossierPartiel,
} from '../lib/restaurationInterrompue'
import ConfirmationSuppression from '../components/ConfirmationSuppression'
import { useDerniereLecture } from '../lib/derniereLecture'
import { lireSauvegarde } from '../lib/sauvegardeFichier'
import { phrasesDuBilanDesLogos, resumeDesLogos } from '../lib/sauvegardeLogos'
import { messageErreur } from '../lib/messageErreur'
import { accorder, accorderLeGroupe, forme } from '../lib/pluriel'
import { phrasesDesAnciennesNotes, sansAnciennesNotes } from '../lib/sauvegarde'
import { AVIS_A_LA_RESTAURATION, affectationsNonPortees } from '../lib/affectationsHorsDeLaSauvegarde'

// La restauration d'une sauvegarde, réservée au super-admin.
//
// Pourquoi ici et pas dans l'écran d'un dossier : on restaure un dossier qui n'existe plus, donc il
// n'y a aucun écran de dossier où mettre le bouton. Et pourquoi réservée : c'est la seule action de
// l'application qui écrive des milliers de lignes d'un coup, dans une base dont on n'a pas forcément
// vérifié que c'est la bonne.
//
// Le fichier est LU et VÉRIFIÉ avant d'offrir quoi que ce soit — empreinte, cohérence avec son
// manifeste, liens, comptes exigés. Ce que l'écran montre alors n'est pas un résumé décoratif : c'est
// ce qui permet de reconnaître qu'on tient le bon fichier et la bonne base avant d'écrire.
//
// Les logos des factures (étape A5c2b) : ce qu'une sauvegarde au format 2 porte se redépose après les lignes, et le bilan
// dit chaque logo — redéposé, déjà là, non redéposé et pourquoi, absent de la sauvegarde —, que la relecture soit juste ou non.
//
// Une restauration arrêtée APRÈS avoir créé le dossier (RESTAU-Q2) : la carte le dit et propose « Retirer le dossier
// partiel », sur une confirmation qui le nomme et dit ce qui part — jamais seule, et seulement sur le dossier que
// l'erreur de CETTE tentative désigne (`dossierPartielDe`) ; un autre fichier choisi, ou une nouvelle tentative, l'oublie.
// Ce que la sauvegarde ne porte pas, et ce qu'il faut refaire après, se lit avant le clic (RESTAU-Q3) ; une sauvegarde faite
// par un membre de l'équipe, sans les affectations, le dit en clair, sans refuser (lib/affectationsHorsDeLaSauvegarde.ts).
export default function RestaurationCard() {
  const [sauvegarde, setSauvegarde] = useState<SauvegardeDossier | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<string | null>(null)
  // Ce que la restauration a fait des logos, une ligne par logo : dit dans les deux issues de la relecture.
  const [bilanDesLogos, setBilanDesLogos] = useState<string[]>([])
  const verrou = useRef(false)
  // Le dossier que la tentative a créé puis laissé inachevé, tel que l'erreur de la restauration le désigne.
  const [dossierPartiel, setDossierPartiel] = useState<DossierPartiel | null>(null)
  const [confirmerRetrait, setConfirmerRetrait] = useState(false)
  const [retraitEnCours, setRetraitEnCours] = useState(false)
  const [retraitErreur, setRetraitErreur] = useState<string | null>(null)
  const verrouRetrait = useRef(false)
  // La création du dossier coupée par le réseau (RESTAU-COUP-Q1 (A)) : le candidat, à relire avant que rien ne se propose.
  const [creationIncertaine, setCreationIncertaine] = useState<DossierPartiel | null>(null)
  const [relectureErreur, setRelectureErreur] = useState<string | null>(null)
  const verrouRelecture = useRef(false)
  const [relectureEnCours, setRelectureEnCours] = useState(false)
  // La lecture du DERNIER fichier choisi écrit seule (relecture adverse du 26/12/2026, restauration#2) : deux fichiers choisis l'un
  // après l'autre, la lecture la plus lente revenait en dernier, et la carte proposait de restaurer le premier.
  const commencerLaLecture = useDerniereLecture()

  async function choisirFichier(e: ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0]
    // Réinitialiser AVANT toute attente : sans ça, un second fichier refusé laisserait à l'écran le
    // résumé du premier, et on croirait tenir une sauvegarde valide.
    setSauvegarde(null)
    setErreur(null)
    setResultat(null)
    setBilanDesLogos([])
    setDossierPartiel(null)
    setCreationIncertaine(null)
    setRelectureErreur(null)
    setConfirmerRetrait(false)
    // Le numéro pris avant toute attente, et un champ vidé aussi : il périme la lecture d'un fichier choisi avant lui.
    const courante = commencerLaLecture()
    if (!fichier) return
    try {
      const texte = await fichier.text()
      if (!courante()) return
      const lue = await lireSauvegarde(texte)
      if (!courante()) return
      setSauvegarde(lue)
    } catch (err) {
      if (!courante()) return
      setErreur(messageErreur(err, 'Ce fichier ne peut pas être lu.'))
    }
  }

  async function restaurer() {
    if (!sauvegarde || verrou.current) return
    verrou.current = true
    setEnCours(true)
    setErreur(null)
    setResultat(null)
    setBilanDesLogos([])
    setDossierPartiel(null)
    setCreationIncertaine(null)
    setRelectureErreur(null)
    try {
      const bilan = await restaurerSauvegarde(sauvegarde)
      setBilanDesLogos(phrasesDuBilanDesLogos(bilan.logos))
      const ecrites = Object.values(bilan.lignesParTable).reduce((s, n) => s + n, 0)
      // Le verdict ne vient pas du compteur d'écriture mais d'une RELECTURE du dossier restauré :
      // un compteur ne mesure que ce que le code croit avoir fait.
      // Une relecture qui échoue (une connexion coupée, une table lue en partie) ne dit pas « la restauration a échoué » : toutes
      // les lignes sont écrites et le dossier est en base ; un nouvel essai serait refusé. Elle se dit à part (relecture adverse
      // du 12/12/2026), le dossier nommé, et ce qu'il reste à faire.
      let ecarts: Awaited<ReturnType<typeof verifierRestauration>>
      try {
        ecarts = await verifierRestauration(sauvegarde)
      } catch (err) {
        setErreur(relectureImpossible(sauvegarde.manifeste.dossierNom || sauvegarde.manifeste.dossierId, ecrites, messageErreur(err, 'raison inconnue')))
        return
      }
      setResultat(
        ecarts.length === 0
          ? `Restauration vérifiée : ${accorderLeGroupe(ecrites, 'ligne[s] réinsérée[s]')}, ${accorderLeGroupe(bilan.partageesConservees, 'ligne[s] partagée[s] déjà présente[s] laissée[s] telle[s] quelle[s]')}, ${accorderLeGroupe(bilan.liensReposes, 'lien[s] reposé[s]')}. La relecture du dossier correspond exactement à la sauvegarde.`
          : null,
      )
      if (ecarts.length > 0) {
        setErreur(
          `Restauration terminée mais INCOMPLÈTE : ${accorder(ecarts.length, 'écart')} à la relecture. ` +
            ecarts.slice(0, 3).map((e) => `${e.table} ${e.motif} (${e.identite})`).join(', ') +
            (ecarts.length > 3 ? '…' : ''),
        )
      }
    } catch (err) {
      setErreur(messageErreur(err, 'La restauration a échoué.'))
      setDossierPartiel(dossierPartielDe(err))
      setCreationIncertaine(creationIncertaineDe(err))
    } finally {
      verrou.current = false
      setEnCours(false)
    }
  }

  // Relit une fois si le dossier dont la création est incertaine est en base : présent, son retrait se propose comme celui d'un
  // dossier partiel ; absent, la restauration peut repartir ; une relecture ratée se dit, et le bouton reste.
  async function relireLaCreation() {
    if (!creationIncertaine || verrouRelecture.current) return
    verrouRelecture.current = true
    setRelectureEnCours(true)
    setRelectureErreur(null)
    try {
      const present = await dossierEnBase(creationIncertaine.id)
      setCreationIncertaine(null)
      if (present) {
        setDossierPartiel(creationIncertaine)
      } else {
        setErreur(null)
        setResultat(messageDossierAbsent(creationIncertaine))
      }
    } catch (err) {
      setRelectureErreur(messageErreur(err, 'La relecture du dossier a échoué.'))
    } finally {
      verrouRelecture.current = false
      setRelectureEnCours(false)
    }
  }

  async function retirerLeDossierPartiel() {
    if (!dossierPartiel || verrouRetrait.current) return
    verrouRetrait.current = true
    setRetraitEnCours(true)
    setRetraitErreur(null)
    try {
      await retirerDossierPartiel(dossierPartiel)
      setDossierPartiel(null)
      setConfirmerRetrait(false)
      setErreur(null)
      setResultat(messageApresRetrait(dossierPartiel))
    } catch (err) {
      setRetraitErreur(messageErreur(err, 'Le retrait du dossier partiel a échoué.'))
    } finally {
      verrouRetrait.current = false
      setRetraitEnCours(false)
    }
  }

  const m = sauvegarde?.manifeste
  const total = m ? Object.values(m.lignesParTable).reduce((s, n) => s + n, 0) : 0
  const logos = sauvegarde ? resumeDesLogos(sauvegarde) : null
  // Ce que deviennent les notes des anciennes colonnes d'une sauvegarde d'avant leur suppression (P0, EC-Q7), dit avant
  // le clic : gardées, recopiées, remplacées ou perdues.
  const anciennesNotes = sauvegarde ? phrasesDesAnciennesNotes(sansAnciennesNotes(sauvegarde.contenu).bilan) : []

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Restaurer une sauvegarde</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Réinsérez les lignes d'un dossier depuis un fichier de sauvegarde. La restauration refuse
        d'écrire par-dessus un dossier existant, refuse un fichier abîmé, et refuse d'effacer un lien
        pour aboutir — un rapprochement bancaire perdu en silence coûte plus cher qu'un refus.
      </p>

      <input type="file" accept="application/json,.json" onChange={choisirFichier} disabled={enCours} />

      {erreur && <p className="error-text" style={{ whiteSpace: 'pre-wrap' }}>{erreur}</p>}
      {creationIncertaine && (
        <div style={{ marginTop: 8 }}>
          <p>{avisDeLaCreationIncertaine(creationIncertaine)}</p>
          {relectureErreur && <p className="error-text">{relectureErreur}</p>}
          <button type="button" className="btn btn-outline" disabled={relectureEnCours} onClick={() => { void relireLaCreation() }}>
            {relectureEnCours ? 'Relecture…' : LIBELLE_RELECTURE_DU_DOSSIER}
          </button>
        </div>
      )}
      {dossierPartiel && (
        <div style={{ marginTop: 8 }}>
          <p>{avisDuDossierPartiel(dossierPartiel)}</p>
          <button type="button" className="btn btn-danger" onClick={() => { setRetraitErreur(null); setConfirmerRetrait(true) }}>
            {LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL}
          </button>
        </div>
      )}
      {resultat && <p style={{ color: 'var(--color-success, inherit)' }}>{resultat}</p>}
      {bilanDesLogos.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <p style={{ marginBottom: 4 }}><strong>Logos des factures</strong></p>
          <ul aria-label="Bilan des logos des factures" className="nom-fichier" style={{ marginTop: 0 }}>
            {bilanDesLogos.map((ligne) => <li key={ligne}>{ligne}</li>)}
          </ul>
        </div>
      )}

      {m && (
        <div style={{ marginTop: 14 }}>
          <p style={{ marginBottom: 6 }}>
            <strong>{m.dossierNom || m.dossierId}</strong> — sauvegarde du{' '}
            {new Date(m.faiteLe).toLocaleString('fr-FR')}, {total.toLocaleString('fr-FR')} {forme(total, 'ligne')} sur{' '}
            {accorder(Object.keys(m.lignesParTable).length, 'table')}.
          </p>
          <p className="muted" style={{ marginTop: 0 }}>
            Cabinet {m.cabinetId} — il doit déjà exister dans cette base, la sauvegarde ne le contient
            pas.
          </p>

          {m.comptes.obligatoires.length > 0 && (
            <p className="muted">
              {accorderLeGroupe(m.comptes.obligatoires.length, 'compte[s] utilisateur[s] [doit|doivent] exister : sans [lui|eux],')} la
              restauration s'arrêtera sur les accès clients, les affectations d'équipe ou les packs.
            </p>
          )}

          {logos && <p className="muted nom-fichier">{logos}</p>}

          {affectationsNonPortees(m) && (
            <p className="alerte-tva" data-testid="affectations-a-la-restauration">{AVIS_A_LA_RESTAURATION}</p>
          )}

          {anciennesNotes.length > 0 && (
            <ul aria-label="Anciennes notes de la sauvegarde" className="muted" style={{ marginTop: 0 }}>
              {anciennesNotes.map((ligne) => <li key={ligne}>{ligne}</li>)}
            </ul>
          )}

          <details>
            <summary className="muted">Ce que la sauvegarde ne contient pas, et ce qu'il faudra refaire</summary>
            <ul aria-label="Hors périmètre de la sauvegarde" className="muted" style={{ marginTop: 8 }}>
              {horsPerimetreAAfficher(m).map((ligne) => <li key={ligne}>{ligne}</li>)}
            </ul>
          </details>

          <details>
            <summary className="muted">Le détail, table par table</summary>
            <ul className="muted" style={{ marginTop: 8, columns: 2 }}>
              {Object.entries(m.lignesParTable)
                .filter(([, n]) => n > 0)
                .map(([table, n]) => (
                  <li key={table}>
                    {table} : {n}
                  </li>
                ))}
            </ul>
          </details>

          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 10 }}
            onClick={restaurer}
            disabled={enCours || dossierPartiel !== null || creationIncertaine !== null}
          >
            {enCours ? 'Restauration…' : `Restaurer « ${m.dossierNom || m.dossierId} » dans cette base`}
          </button>
          {dossierPartiel && (
            <p className="muted" style={{ marginTop: 6 }}>
              Retirez d'abord le dossier partiel : la restauration n'écrit jamais par-dessus un dossier existant.
            </p>
          )}
        </div>
      )}

      {confirmerRetrait && dossierPartiel && (
        <ConfirmationSuppression
          titre={LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL}
          description={descriptionDuRetrait(dossierPartiel)}
          nomAttendu={nomDuDossierPartiel(dossierPartiel)}
          boutonLabel="Retirer définitivement"
          enCours={retraitEnCours}
          erreur={retraitErreur}
          onConfirmer={retirerLeDossierPartiel}
          onAnnuler={() => { setConfirmerRetrait(false); setRetraitErreur(null) }}
        />
      )}
    </div>
  )
}
