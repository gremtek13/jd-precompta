import { useRef, useState } from 'react'
import { exporterDossier, telechargerSauvegarde, type SauvegardeDossier } from '../../lib/sauvegardeDonnees'
import { phraseDesLogosManquants } from '../../lib/sauvegardeLogos'
import { messageErreur } from '../../lib/messageErreur'
import type { SauvegardeDeLOnglet } from '../../lib/avantLaSuppression'
import { ATTESTATION_COUPEE, raisonDeNePasAttester, type Attestation } from '../../lib/sauvegardesTelechargees'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { attesterLaSauvegardeDuDossier } from '../../lib/sauvegardesTelechargeesLecture'
import { accorderLeGroupe } from '../../lib/pluriel'
import {
  AVIS_APRES_LA_SAUVEGARDE, AVIS_AVANT_LA_SAUVEGARDE, affectationsNonPortees, type AuteurDeLaSauvegarde,
} from '../../lib/affectationsHorsDeLaSauvegarde'

// La sauvegarde des données d'un dossier, sous forme de fichier qui QUITTE la plateforme.
//
// Elle vit à côté de la zone dangereuse parce qu'on y vient pour la même raison — mettre quelque chose à
// l'abri avant qu'il arrive malheur — mais elle ne protège pas tout, et l'écran doit le dire : la copie
// des fichiers attestée (tableau de bord, INAL6) porte les FICHIERS (les justificatifs, de tout statut ;
// un pack n'en porte que les pièces validées et datées), une sauvegarde porte les LIGNES (catégories,
// écritures, rapprochements, factures). Ni l'une ni l'autre ne suffit seule (SAUV-Q1 (A)), et c'est la
// confusion la plus coûteuse qu'on puisse laisser s'installer ici.
// Depuis l'étape A5c2b, la sauvegarde porte aussi le logo des factures (le seau `ventes`, qu'aucun pack ne porte) ; un
// logo qu'elle n'a pas pu lire se dit en clair sous le nom du fichier téléchargé, jamais seulement dans le repli.
// `onSauvegardee` : la zone dangereuse de l'onglet rappelle, à la confirmation de la suppression, la sauvegarde téléchargée
// d'ici (SAUV-Q1 (A), lib/avantLaSuppression.ts). Depuis SAUVQ1-Q1 (A) (`sauvegardes_telechargees`, 269), la carte atteste
// aussi chaque téléchargement réussi en base (`attester_sauvegarde_telechargee`, le nombre de lignes du fichier) : la
// confirmation la rappelle alors quel que soit l'onglet ou le jour. Une attestation refusée se DIT, sans rien défaire — le
// fichier est déjà chez le cabinet. Depuis SAUVQ1-R1 (A) (30/11/2026), seule une sauvegarde restaurable et complète s'atteste
// (`raisonDeNePasAttester`) : une autre se télécharge comme hier, et la carte dit pourquoi sa date n'est pas gardée.
// `auteur` (12/12/2026, lib/affectationsHorsDeLaSauvegarde.ts) : un membre de l'équipe ne lit pas les affectations ; la carte
// le lui dit avant le clic et sous le fichier, la sauvegarde le note, et elle ne s'atteste pas comme complète.
export default function SauvegardeCard({ dossierId, dossierNom, auteur, onSauvegardee }: {
  dossierId: string
  dossierNom: string
  auteur: AuteurDeLaSauvegarde
  onSauvegardee: (s: SauvegardeDeLOnglet) => void
}) {
  const [enCours, setEnCours] = useState(false)
  const [progression, setProgression] = useState<{ fait: number; total: number; table: string } | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [resultat, setResultat] = useState<{ nom: string; sauvegarde: SauvegardeDossier } | null>(null)
  // L'issue de l'attestation du dernier téléchargement ; nulle tant qu'aucun n'a réussi. « non_attestee » : la sauvegarde n'est
  // pas restaurable ou pas complète, rien n'est parti vers la base (SAUVQ1-R1 (A)).
  const [attestation, setAttestation] = useState<Attestation | { etat: 'non_attestee'; raison: string } | null>(null)
  // Un verrou d'exécution est un ref, jamais un état : `setEnCours(true)` ne prend effet qu'au rendu
  // suivant, si bien que deux clics rapprochés entreraient tous deux dans le traitement.
  const verrou = useRef(false)

  async function sauvegarder() {
    if (verrou.current) return
    verrou.current = true
    setEnCours(true)
    setErreur(null)
    setResultat(null)
    setAttestation(null)
    try {
      const sauvegarde = await exporterDossier(dossierId, auteur, (fait, total, table) =>
        setProgression({ fait, total, table }),
      )
      const nom = await telechargerSauvegarde(sauvegarde)
      setResultat({ nom, sauvegarde })
      const deLOnglet: SauvegardeDeLOnglet = {
        nom, faiteLe: new Date().toISOString(), restaurable: sauvegarde.manifeste.liensPerdus.length === 0,
        logosManquants: phraseDesLogosManquants(sauvegarde.manifeste.logos) !== null,
        affectationsNonPortees: affectationsNonPortees(sauvegarde.manifeste),
      }
      onSauvegardee(deLOnglet)
      // Le fichier est remis au navigateur : la base l'atteste (elle pose l'auteur et l'instant) s'il est restaurable et complet,
      // sinon la carte dit pourquoi elle ne l'atteste pas. Ne lève jamais ; un refus se dit sous le nom du fichier, et le
      // téléchargement reste fait.
      const raison = raisonDeNePasAttester(deLOnglet)
      setAttestation(raison === null
        ? await attesterLaSauvegardeDuDossier(dossierId, totalDesLignes(sauvegarde))
        : { etat: 'non_attestee', raison })
    } catch (err) {
      setErreur(messageErreur(err, 'La sauvegarde a échoué.'))
    } finally {
      verrou.current = false
      setEnCours(false)
      setProgression(null)
    }
  }

  const manifeste = resultat?.sauvegarde.manifeste
  const totalLignes = resultat ? totalDesLignes(resultat.sauvegarde) : 0
  const logosManquants = manifeste ? phraseDesLogosManquants(manifeste.logos) : null

  return (
    <div className="card" style={{ maxWidth: 640, marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Sauvegarde des données</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Téléchargez sur votre ordinateur toutes les LIGNES de "{dossierNom}" — catégories, pièces,
        mouvements bancaires, écritures, factures, cotisations, rapprochements — et, s'il en a un, le
        logo de ses factures, dans un seul fichier JSON lisible tel quel. C'est ce qui permettrait de
        reconstruire le dossier si ce compte Supabase devenait inaccessible.
      </p>
      <p className="muted">
        <strong>À ne pas confondre avec les fichiers.</strong> Les fichiers (les justificatifs
        eux-mêmes) se mettent à l'abri par la copie des fichiers, sur le tableau de bord — un pack n'en
        porte que les pièces validées et datées ; cette sauvegarde contient les données qui les relient,
        et le seul fichier que ni la copie ni un pack ne portent : le logo des factures. Il faut les deux
        pour repartir de zéro.
      </p>
      {/* Le fichier porte le texte OCR intégral des pièces, qui sur un dossier de santé contient des
          noms de patients et des numéros de sécurité sociale. Le dire ici, au moment du
          téléchargement, plutôt que dans une documentation que personne n'ouvre juste avant de
          déposer le fichier quelque part.
          Il ne porte PAS les identifiants Super PDP ni la connexion bancaire, contrairement à ce que ce
          paragraphe affirmait jusqu'au 30/09/2026 : la sauvegarde se lit avec la session du navigateur,
          et leurs tables n'ont aucune policy (PLAN_DE_REPRISE.md, §3, point 7). Le dire aussi : une
          restauration les perd, et il faut les refaire. */}
      <p className="muted">
        <strong>Ce fichier est confidentiel.</strong> Il contient le texte intégral lu sur chaque pièce
        — donc, sur un dossier de santé, des données de patients — et le logo des factures, qui peut
        porter le nom d'un entrepreneur individuel. Il se range comme se rangerait le dossier papier du
        client. Il ne contient ni les identifiants Super PDP ni la connexion bancaire du dossier :
        après une restauration, ils se refont.
      </p>

      {auteur === 'membre_de_l_equipe' && (
        <p className="alerte-tva" data-testid="affectations-avant-la-sauvegarde">{AVIS_AVANT_LA_SAUVEGARDE}</p>
      )}

      {erreur && <p className="error-text">{erreur}</p>}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline" onClick={sauvegarder} disabled={enCours}>
          {enCours ? 'Sauvegarde…' : 'Télécharger la sauvegarde'}
        </button>
        {progression && (
          <span className="muted">
            {progression.fait} / {progression.total}
            {progression.table && ` — ${progression.table}`}
          </span>
        )}
      </div>

      {manifeste && (
        <div style={{ marginTop: 14 }}>
          <p style={{ marginBottom: 6 }}>
            <strong className="nom-fichier">{resultat!.nom}</strong> — {totalLignes.toLocaleString('fr-FR')} ligne
            {totalLignes > 1 ? 's' : ''} sur {Object.keys(manifeste.lignesParTable).length} tables.
          </p>

          {attestation?.etat === 'attestee' && (
            <p className="muted" data-testid="attestation-de-la-sauvegarde">
              Sa date est gardée en base : la confirmation d’une suppression de ce dossier la rappellera.
            </p>
          )}
          {attestation?.etat === 'refusee' && estUneCoupureDuReseau(attestation.message) && (
            <p className="alerte-tva" data-testid="attestation-de-la-sauvegarde">{ATTESTATION_COUPEE}</p>
          )}
          {attestation?.etat === 'refusee' && !estUneCoupureDuReseau(attestation.message) && (
            <p className="error-text" data-testid="attestation-de-la-sauvegarde">
              La sauvegarde est téléchargée, mais sa date n’a pas pu être gardée en base : {attestation.message} La confirmation
              d’une suppression ne la rappellera que depuis cet onglet.
            </p>
          )}
          {attestation?.etat === 'non_attestee' && (
            <p className="alerte-tva" data-testid="attestation-de-la-sauvegarde">{attestation.raison}</p>
          )}

          {/* Un liens perdu n'empêche pas d'écrire le fichier, mais il empêchera de le restaurer :
              autant l'apprendre maintenant, tant qu'il est encore temps de comprendre pourquoi. */}
          {manifeste.liensPerdus.length > 0 && (
            <p className="error-text">
              {accorderLeGroupe(manifeste.liensPerdus.length, 'lien[s] de cette sauvegarde [pointe|pointent] une ligne qu\'elle ne')}{' '}
              contient pas — elle ne pourra pas être restaurée en l'état. Premier :{' '}
              {manifeste.liensPerdus[0].table}.{manifeste.liensPerdus[0].colonne} →{' '}
              {manifeste.liensPerdus[0].parent}.
            </p>
          )}

          {/* Un logo des factures que la sauvegarde n'a pas pu lire : elle est faite, et elle le dit ici, en clair — une
              sauvegarde qu'on croirait complète ne ferait rien préparer pour la reprise (question A5C2B-Q1). */}
          {logosManquants && <p className="alerte-tva" role="status">{logosManquants}</p>}
          {affectationsNonPortees(manifeste) && (
            <p className="alerte-tva" data-testid="affectations-apres-la-sauvegarde">{AVIS_APRES_LA_SAUVEGARDE}</p>
          )}

          <details>
            <summary className="muted">Ce que ce fichier ne contient pas</summary>
            <ul className="muted" style={{ marginTop: 8 }}>
              {manifeste.horsPerimetre.map((ligne) => (
                <li key={ligne}>{ligne}</li>
              ))}
              {manifeste.comptes.obligatoires.length > 0 && (
                <li>
                  La restauration exigera {accorderLeGroupe(manifeste.comptes.obligatoires.length, 'compte[s] utilisateur[s] existant[s] : sans [lui|eux]')}, les accès clients, les affectations d'équipe et
                  l'historique des packs ne se réinsèrent pas.
                </li>
              )}
            </ul>
          </details>
        </div>
      )}
    </div>
  )
}

/** Le nombre de lignes du fichier : la somme de ses tables, celle que la carte affiche et que la base atteste. */
function totalDesLignes(sauvegarde: SauvegardeDossier): number {
  return Object.values(sauvegarde.manifeste.lignesParTable).reduce((s, n) => s + n, 0)
}
