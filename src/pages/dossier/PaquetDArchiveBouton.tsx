import { telechargerLesOctets } from '../../lib/telechargement'
import { useRef, useState } from 'react'
import documentation from '../../../DOCUMENTATION_DES_TRAITEMENTS.md?raw'
import { fabriquerLePaquet, nomDuPaquet, type PisteDuPaquet } from '../../lib/paquetDArchive'
import { COMMIT_DE_L_APPLICATION } from '../../lib/versionDeLApplication'
import { COPIES_DATEES_DE_LA_DOCUMENTATION } from '../../lib/copiesDeLaDocumentation'
import { la2035DuPaquet } from '../../lib/paquetDArchive2035'
import { lireLePaquet } from '../../lib/paquetDArchiveLecture'
import { messageErreur } from '../../lib/messageErreur'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { accorder, accorderLeGroupe, forme } from '../../lib/pluriel'
import { enregistrerLePaquetTelecharge } from '../../lib/departDuClientLecture'

// LE PAQUET D'ARCHIVE D'UN EXERCICE VALIDÉ, SUR UN CLIC DU CABINET (ligne 44, INAL3a). Monté par l'onglet Écritures — un
// onglet du cabinet, que l'espace client ne monte jamais —, à côté de « Exporter FEC (validé) » : c'est là que le FEC de
// l'exercice validé se relit des colonnes figées, et le paquet porte CE fichier-là (`fec`, calculé au clic). La lecture
// (lib/paquetDArchiveLecture.ts) vérifie l'empreinte puis lit tout en entier ; la fabrication (lib/paquetDArchive.ts, pur)
// relit chaque original à son empreinte. Un refus de l'une ou de l'autre se dit, et rien ne se télécharge.
//
// Verrou `useRef` posé avant le `try`, relâché dans le `finally` : deux clics ne fabriquent qu'un paquet.
//
// UNE INSTANCE PAR DOSSIER, L'ISSUE ÉTIQUETÉE DE SON EXERCICE (jour-10#1) : l'onglet change d'exercice validé sans démonter le
// bouton, et une fabrication en cours continue ; son issue ne se dit que sous l'exercice qui l'a produite, et le verrou refuse
// tout autre paquet tant qu'elle court, quel que soit l'exercice affiché.
//
// Une pièce citée sans empreinte de dépôt entre au paquet marquée « non vérifiée » (INAL3-Q1) : le bouton le dit AVANT le
// clic (`sansEmpreinte`, compté par l'onglet sur les pièces qu'il a lues, `piecesSansEmpreinte`), et le message qui suit le
// téléchargement redit le nombre que la fabrication a compté.
//
// La piste d'audit (INAL3c) est celle de l'onglet, produite au clic (`pisteAudit`) : refusée, aucun paquet. Le PDF de la 2035
// se remplit depuis l'instantané relu par la lecture du paquet (lib/paquetDArchive2035.ts) : s'il ne se fait pas, le paquet
// part sans lui, le manifeste le dit, et le message qui suit le téléchargement aussi.

export default function PaquetDArchiveBouton({ dossierId, dossierSiret, annee, fec, pisteAudit, indisponible, sansEmpreinte }: {
  dossierId: string
  dossierSiret: string | null
  annee: number
  // Le FEC de l'exercice validé, tel que « Exporter FEC (validé) » le télécharge ; nul s'il ne peut pas se calculer.
  fec: () => { nom: string; contenu: string } | null
  // La piste d'audit de l'exercice, telle que « Exporter la piste d'audit » la télécharge ; ne lève pas (un refus est un état).
  pisteAudit: () => Promise<PisteDuPaquet>
  // Pourquoi le FEC ne peut pas encore se calculer (une lecture partielle de l'onglet), ou nul.
  indisponible: string | null
  // Le nombre de pièces citées par l'exercice qui n'ont pas d'empreinte de dépôt, sans valeur par défaut.
  sansEmpreinte: number
}) {
  const fabricationEnCours = useRef(false)
  // L'exercice dont le paquet se fabrique, ou nul.
  const [enCours, setEnCours] = useState<number | null>(null)
  const [issue, setIssue] = useState<{
    annee: number
    erreur: string | null
    fait: { fichiers: number; nonVerifiees: number; empreinte: string; avis2035: string | null } | null
  } | null>(null)
  const erreur = issue !== null && issue.annee === annee ? issue.erreur : null
  const fait = issue !== null && issue.annee === annee ? issue.fait : null

  async function fabriquer() {
    if (fabricationEnCours.current || indisponible !== null) return
    fabricationEnCours.current = true
    // L'exercice du clic : l'issue est la sienne, quel que soit l'exercice affiché quand elle revient.
    const setErreur = (e: string) => setIssue((avant) => ({ annee, erreur: e, fait: avant?.annee === annee ? avant.fait : null }))
    const setFait = (f: NonNullable<typeof fait>) => setIssue({ annee, erreur: null, fait: f })
    setIssue(null)
    setEnCours(annee)
    try {
      const leFec = fec()
      if (leFec === null) {
        setErreur('Aucun paquet d’archive : le FEC de l’exercice ne peut pas encore se calculer.')
        return
      }
      const lecture = await lireLePaquet(dossierId, annee)
      if (lecture.etat === 'refusee') {
        setErreur(`Aucun paquet d’archive : ${lecture.motif}`)
        return
      }
      const piste = await pisteAudit()
      const pdf2035 = await la2035DuPaquet(lecture.exercice.declaration, annee)
      const paquet = await fabriquerLePaquet({
        exercice: lecture.exercice, piecesCitees: lecture.piecesCitees, originaux: lecture.originaux,
        fec: leFec, pisteAudit: piste, pdf2035, documentation, fabriqueLe: new Date(), commitDeLApplication: COMMIT_DE_L_APPLICATION,
        copiesDeLaDocumentation: COPIES_DATEES_DE_LA_DOCUMENTATION,
      })
      if (!paquet.ok) {
        setErreur(paquet.message)
        return
      }
      telechargerOctets(nomDuPaquet(dossierSiret, annee), paquet.zip)
      setFait({
        fichiers: paquet.fichiers.length, nonVerifiees: paquet.nonVerifiees, empreinte: paquet.empreinteDuManifeste,
        avis2035: paquet.avisDuPdf2035,
      })
      // Le téléchargement s'enregistre APRÈS la remise au navigateur (ligne 44, INAL5) : la suppression du dossier l'exige,
      // exercice par exercice, à l'empreinte que le paquet scelle. Un enregistrement refusé se dit : le fichier est là, mais
      // la base ne le sait pas. Rien ne s'écrit le drapeau `DEPART_DU_CLIENT_PREVU` baissé.
      const enregistre = await enregistrerLePaquetTelecharge({
        dossierId, annee, empreinteExercice: lecture.exercice.empreinte, empreinteDuManifeste: paquet.empreinteDuManifeste,
        fichiers: paquet.fichiers.length + 1, nonVerifiees: paquet.nonVerifiees,
      })
      if (!enregistre.ok && estUneCoupureDuReseau(enregistre.message)) {
        // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : l'enregistrement est peut-être fait — « la base ne l’a pas
        // enregistré » le niait, et « Relancez le paquet » en faisait refabriquer un sans raison.
        setErreur(`Le paquet est téléchargé. ${CONNEXION_COUPEE_EN_TETE} avant la réponse : son téléchargement est peut-être enregistré. `
          + 'Relisez la carte du départ du client une fois le réseau revenu, avant de relancer le paquet.')
      } else if (!enregistre.ok) {
        setErreur(`Le paquet est téléchargé, mais la base ne l’a pas enregistré (${enregistre.message}) : la suppression du dossier `
          + 'l’attendra. Relancez le paquet.')
      }
    } catch (e) {
      // Une fabrication qui lève (le FEC, JSZip, le navigateur) se dit : sans ce `catch`, le clic n'aurait rien montré.
      setErreur(`Aucun paquet d’archive : ${messageErreur(e, 'la fabrication a été interrompue.')}`)
    } finally {
      fabricationEnCours.current = false
      setEnCours(null)
    }
  }

  return (
    <>
      <button
        className="btn btn-outline btn-sm"
        disabled={enCours !== null || indisponible !== null}
        title={indisponible ?? 'Le FEC, la piste d’audit, la 2035 validée (en JSON et en PDF), les originaux des pièces citées (chacun relu à son empreinte), la documentation des traitements et un manifeste, dans un ZIP à garder hors de l’application.'}
        onClick={fabriquer}
      >
        {enCours === annee ? 'Paquet en cours…' : enCours !== null ? `Paquet d’archive ${enCours} en cours…` : `Paquet d’archive ${annee}`}
      </button>
      {sansEmpreinte > 0 && !fait && (
        <p className="muted" style={{ flexBasis: '100%' }}>
          {accorderLeGroupe(sansEmpreinte, 'pièce[s] citée[s]')} par l’exercice {annee} {forme(sansEmpreinte, 'n’a pas', 'n’ont pas')} d’empreinte de dépôt : {forme(sansEmpreinte, 'elle entrera', 'elles entreront')} au paquet
          d’archive {forme(sansEmpreinte, 'marquée', 'marquées')} « non vérifiée », {forme(sansEmpreinte, 'son original n’étant pas relu', 'leur original n’étant pas relu')} à une empreinte.
        </p>
      )}
      {erreur && <p className="error-text" role="alert" style={{ flexBasis: '100%' }}>{erreur}</p>}
      {fait && (
        <p className="muted" style={{ flexBasis: '100%' }}>
          Paquet d’archive téléchargé : {accorder(fait.fichiers, 'fichier')}
          {fait.nonVerifiees > 0 ? `, dont ${accorderLeGroupe(fait.nonVerifiees, 'origin[al|aux] non vérifié[s]')} (sans empreinte de dépôt)` : ` ${forme(fait.fichiers, 'vérifié', 'vérifiés')}`},
          manifeste d’empreinte
          {' '}<span style={{ fontFamily: 'monospace' }}>{fait.empreinte.slice(0, 16)}…</span>
        </p>
      )}
      {fait?.avis2035 && (
        <p role="status" style={{ flexBasis: '100%', color: 'var(--color-warning)' }}>Attention : {fait.avis2035}</p>
      )}
    </>
  )
}

function telechargerOctets(nomFichier: string, octets: Uint8Array) {
  telechargerLesOctets(nomFichier, octets, 'application/zip')
}
