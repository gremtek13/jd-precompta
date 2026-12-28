import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import type { LectureComplete } from '../lib/lectureComplete'
import {
  ceQueTuPeuxFaire, dOuEllesViennent, ECARTEES_EN_LECTURE, phraseDeLaRaison, quandPourLeClient, SI_LA_LECTURE_MANQUE,
  titreDuSignalement,
} from '../lib/piecesJointesEcarteesClient'
import { typo } from '../lib/typographie'
import type { PieceJointeEcarteeDuClient } from '../lib/types'

// LES PIÈCES JOINTES ÉCARTÉES, DANS « MES PIÈCES », SOUS LE DÉPÔT ET REPLIÉES (ligne 22.9). L'écran du client les LIT (ClientUpload, par
// `pieces_jointes_ecartees_du_client`) et passe la lecture ici, qui ne fait que la dire — sans nom de fichier : la base
// n'en garde pas. Le jour, la raison et le poids ; ce qu'il peut faire ; rien à cocher ni à marquer : son geste est de
// renvoyer la pièce jointe, plus bas, ou par e-mail.
//
// Tant que la lecture n'est pas revenue, l'attente seule se dit (une alerte qui n'a pas lu ne peut rien affirmer, ni le
// vide) ; lue EN ENTIER et vide, rien ; lue en partie, refusée ou illisible, le bandeau, dans ses mots, sans compte.
// Les mêmes classes que la carte de l'onglet Justificatifs (index.css) : la même alerte, de l'autre côté.

// `adresse` : l'adresse de collecte du dossier affiché, lue par l'écran (ligne 22.93) — nulle tant qu'elle n'est pas revenue,
// quand sa lecture a échoué ou que le dossier n'en a pas : la carte dit alors « la même adresse », comme avant. Obligatoire :
// un appelant qui l'oublierait ne dirait jamais l'adresse, sans qu'aucun test ne le voie.
// `renvoi` : le renvoi à « Ma banque » que la consigne du bordereau décide pour la société affichée (`renvoiDuBordereau`,
// ClientUpload) — obligatoire, faux tant que rien n'est relu (mes-pieces-liste#1).
export default function PiecesJointesEcarteesClient({ lecture, adresse, renvoi }: {
  lecture: LectureComplete<PieceJointeEcarteeDuClient> | null
  adresse: string | null
  renvoi: boolean
}) {
  if (lecture === null) {
    return <p className="muted pieces-jointes-ecartees-attente" aria-busy="true">{ECARTEES_EN_LECTURE}</p>
  }
  if (!lecture.complete) {
    return (
      <BandeauLecturePartielle
        quoi="Les pièces jointes reçues par e-mail" accord="lues" motif={lecture.motif ?? 'lecture incomplète'}
        technique={false} consequence={SI_LA_LECTURE_MANQUE}
      />
    )
  }
  if (lecture.lignes.length === 0) return null
  return (
    <section className="card pieces-jointes-ecartees" aria-label="Pièces jointes reçues par e-mail et non déposées">
      {/* Repliée (relecture à 390 px, 04/12/2026) : dépliée, la carte faisait près de 800 px et repoussait le dépôt hors de
          l'écran du téléphone. Le résumé dit le nombre — jamais « 0 » : la carte n'existe que lue en entier et non vide. */}
      <details className="pieces-jointes-ecartees-details">
        <summary><h3>{titreDuSignalement(lecture.lignes.length)}</h3></summary>
        <p className="muted">{dOuEllesViennent(lecture.lignes.length)}</p>
        <ul className="pieces-jointes-ecartees-liste">
          {/* Rien ne distingue deux pièces jointes d'un même jour, d'une même raison et d'un même poids : la clé prend aussi
              leur rang, la liste étant relue d'un bloc et jamais réordonnée sur place. */}
          {lecture.lignes.map((e, i) => (
            <li key={`${i}-${e.jour}-${e.raison}-${e.octets ?? 'inconnu'}`}>
              <span className="pieces-jointes-ecartees-quand">{quandPourLeClient(e.jour)}</span> — {phraseDeLaRaison(e)}
            </li>
          ))}
        </ul>
        {ceQueTuPeuxFaire(lecture.lignes, adresse, renvoi).map((phrase) => <p key={phrase}>{typo(phrase)}</p>)}
      </details>
    </section>
  )
}
