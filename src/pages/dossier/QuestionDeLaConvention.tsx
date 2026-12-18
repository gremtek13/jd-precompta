import { formatDate } from '../../lib/format'
import { choixDeLaConvention, type ReponseDeLaConvention } from '../../lib/couvertureRelue'

// LA DATE DU SOLDE D'OUVERTURE, DEMANDÉE À L'IMPORT D'UN RELEVÉ (REL-BQ1-Q3 (A), décision du cabinet du 17/12/2026 : « une
// information gardée avec le contrôle […] ; l'import vous la demande seulement quand le fichier ne la prouve pas » ; REL-BQ1-Q6
// (A), le même jour : « Ne demander que si ni le fichier ni l'enchaînement des relevés ne le prouvent »). Le fichier la prouve
// quand une opération du jour du solde d'ouverture, au total non nul, entre dans un relevé qui boucle ; l'enchaînement, quand
// le relevé précédent du compte se termine, sur ce solde, la veille ou le jour même (lib/couvertureRelue.ts,
// `conventionALImport`) ; sinon le cabinet répond, « je ne sais pas » compris (gardée nulle : la suite des relevés la dira à la
// lecture). Aucun choix d'emblée : l'import attend une réponse, et le dit avant le clic.
//
// DERRIÈRE `COUVERTURE_RELUE_PREVUE`, que l'écran d'import lit : baissé, la question ne se pose jamais.

export function QuestionDeLaConvention({ jour, nom, reponse, onRepondre }: {
  /** Le jour du solde d'ouverture du fichier (AAAA-MM-JJ). */
  jour: string
  /** Le nom du groupe de boutons : un par écran d'import (CSV, PDF). */
  nom: string
  reponse: ReponseDeLaConvention | null
  onRepondre: (reponse: ReponseDeLaConvention) => void
}) {
  return (
    <fieldset className="field" style={{ margin: '12px 0', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', minWidth: 0 }}>
      <legend>Le solde d’ouverture de ce relevé, au {formatDate(jour)} : celui du matin, ou celui du soir ?</legend>
      <p className="muted" style={{ marginTop: 0 }}>
        Ni le fichier ni l’enchaînement avec les relevés déjà importés de ce compte ne le prouvent. Cette date se garde avec le
        contrôle du relevé ; elle sert à le revérifier plus tard, si un mouvement de sa période change.
      </p>
      {choixDeLaConvention(jour).map((c) => (
        <label key={c.valeur} style={{ display: 'block', marginBottom: 4 }}>
          <input type="radio" name={nom} value={c.valeur} checked={reponse === c.valeur} onChange={() => onRepondre(c.valeur)} />{' '}
          {c.libelle}
        </label>
      ))}
    </fieldset>
  )
}
