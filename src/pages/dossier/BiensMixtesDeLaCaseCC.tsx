import type { ReintegrationsDesBiensMixtes } from '../../lib/partProfessionnelleDesBiens'
import { phrasesDesBiensMixtesDeCC } from '../../lib/partProfessionnelleDesBiensDesMoteurs'

// CE QUE LES BIENS DU REGISTRE À USAGE MIXTE AJOUTENT À LA CASE CC (conception 71, R3 ; MIXTE3) : la 2035 AJOUTE la part personnelle de
// leurs dotations à la saisie du cabinet (`valeursDesCases`), qui ne doit donc pas la porter une seconde fois ; le détail bien par
// bien est celui de la note annexe (NOT-111). Dit sous la saisie de CC (la carte des saisies, si elle est offerte), sinon sous la
// 2035 de l'exercice, à côté des véhicules aux frais réels. Rien sans part de l'exercice — et toujours rien le drapeau
// `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé : la 2035 n'en calcule aucune.
export default function BiensMixtesDeLaCaseCC({ reintegrations, enCarte }: {
  reintegrations: ReintegrationsDesBiensMixtes | undefined
  enCarte: boolean
}) {
  const phrases = phrasesDesBiensMixtesDeCC(reintegrations)
  if (phrases === null) return null
  return (
    <div className={enCarte ? 'card muted' : 'muted'} data-biens-mixtes-de-cc="">
      <p style={{ margin: '4px 0' }}>{phrases.titre}</p>
      {phrases.details.length > 0 && (
        <ul style={{ margin: '0 0 4px', paddingLeft: 20 }}>
          {phrases.details.map((d) => <li key={d}>{d}</li>)}
        </ul>
      )}
    </div>
  )
}
