import type { ReintegrationsDesVehicules } from '../../lib/vehiculesAuReelDeLa2035'
import { phrasesDesVehiculesDeCC } from '../../lib/vehiculesAuReelDesMoteurs'

// CE QUE LES VÉHICULES AUX FRAIS RÉELS AJOUTENT À LA CASE CC (conception 65, § 5 ; VEH2035-Q3 (A)) : la 2035 AJOUTE leur
// réintégration à la saisie du cabinet (`valeursDesCases`), qui ne doit donc pas la porter une seconde fois. Dit sous la saisie de
// CC (la carte des saisies, si elle est offerte), sinon sous la 2035 de l'exercice. Rien sans véhicule de l'exercice — et toujours
// rien le drapeau `VEHICULES_AU_REEL_PREVUS` baissé : la 2035 n'en calcule aucun.
// `enCarte` : seule sous la 2035 (sa propre carte), ou dans la carte des saisies, sous le champ de CC.
export default function VehiculesDeLaCaseCC({ reintegrations, enCarte }: {
  reintegrations: ReintegrationsDesVehicules | undefined
  enCarte: boolean
}) {
  const phrases = phrasesDesVehiculesDeCC(reintegrations)
  if (phrases === null) return null
  return (
    <div className={enCarte ? 'card muted' : 'muted'} data-vehicules-de-cc="">
      <p style={{ margin: '4px 0' }}>{phrases.titre}</p>
      {phrases.details.length > 0 && (
        <ul style={{ margin: '0 0 4px', paddingLeft: 20 }}>
          {phrases.details.map((d) => <li key={d}>{d}</li>)}
        </ul>
      )}
    </div>
  )
}
