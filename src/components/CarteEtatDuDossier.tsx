// LA CARTE « TON DOSSIER CHEZ TON CABINET » DE L'ACCUEIL DU CLIENT (ligne 51.5, étape C2 ; MEG3-Q6). Par exercice, sa
// phase dite aux mots du client — jamais un montant, un compte, un nombre, un libellé ni un nom. Drapeau baissé : ni
// lecture, ni carte. Avant la lecture : un squelette, jamais une liste vide. Lue en partie : la carte le dit, sans
// exercice. Rien ne s'écrit d'ici.
import Widget from './widgets/Widget'
import {
  ETAT_DU_DOSSIER_EXPORTE, exercicesMontres, phraseDeLExerciceAuJour, phraseSansExerciceMontre, SI_LA_LECTURE_MANQUE, statutDeLExercice,
  statutDeLExerciceAuJour, TITRE_DE_LA_CARTE,
} from '../lib/etatDuDossier'
import { useJourDeParis } from '../lib/jourDeParis'
import { useEtatDuDossier } from '../lib/etatDuDossierLecture'

// La pastille d'un exercice : pièces attendues en orange, validé dans la couleur du cabinet, le reste (en cours chez le cabinet) en gris.
const CLASSE_DE_LA_PASTILLE: Record<ReturnType<typeof statutDeLExercice>, string> = {
  warning: 'check-attention', ok: '', neutral: 'check-neutre',
}

// `premiereAnneeTenue` : celle du dossier AFFICHÉ, que l'accueil lit déjà (nulle sur une lecture ratée ou une autre société) ;
// obligatoire, pour qu'aucun montage n'oublie la règle de NEUF3Q3-Q1 (A) (lib/etatDuDossier.ts, `exercicesMontres`).
export default function CarteEtatDuDossier({ dossierId, premiereAnneeTenue }: { dossierId: string | null; premiereAnneeTenue: number | null }) {
  const lecture = useEtatDuDossier(dossierId)
  // Le jour de Paris, relu à minuit et au retour sur l'onglet : l'exercice qui commence se dit jusqu'au 31 janvier inclus.
  const jour = useJourDeParis()
  if (!ETAT_DU_DOSSIER_EXPORTE || !dossierId) return null
  if (lecture === null) {
    return <div className="skeleton skeleton-widget span-5" aria-busy="true" aria-label="Chargement de l’état de ton dossier" />
  }
  return (
    <Widget className="span-5" titre={TITRE_DE_LA_CARTE} sousTitre={lecture.complete ? 'Où en est chaque exercice.' : undefined}>
      {lecture.complete && premiereAnneeTenue !== null && exercicesMontres(lecture.exercices, premiereAnneeTenue).length === 0 ? (
        <p className="check-ligne-detail">{phraseSansExerciceMontre(premiereAnneeTenue)}</p>
      ) : lecture.complete ? (
        <ul className="liste-etat-dossier" aria-label="Où en est chaque exercice">
          {exercicesMontres(lecture.exercices, premiereAnneeTenue).map((e) => (
            <li key={e.annee} className="check-ligne" data-statut={statutDeLExerciceAuJour(e, jour)}>
              {/* Le statut se lit à une pastille (28/11/2026) : calculé, il n'était porté que par `data-statut`, qu'aucun style ne
                  lisait — et la puce par défaut de la liste, retirée, laissait à sa place un retrait vide de quarante pixels. */}
              <span className={`check-dot ${CLASSE_DE_LA_PASTILLE[statutDeLExerciceAuJour(e, jour)]}`} aria-hidden="true" />
              <div className="check-ligne-corps">
                <div className="check-ligne-libelle">Exercice {e.annee}</div>
                <div className="check-ligne-detail">{phraseDeLExerciceAuJour(e, jour)}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="check-ligne-detail" role="status">{SI_LA_LECTURE_MANQUE}</p>
      )}
    </Widget>
  )
}
