import { useEffect, useState } from 'react'
import { anneeDe } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { NOM_DE_L_AVIS_DU_REGIME_SPECIAL, phraseDuRegimeSpecial } from '../../lib/regimeSpecialBnc'
import { lireLeRegimeSpecialDuDossier } from '../../lib/regimeSpecialBncLecture'
import { NOM_DE_L_AVIS_DE_LA_DATE_DU_RELEVE, phraseDeLaDateDuReleve } from '../../lib/toleranceDuReleve'
import type { DossierDeLaHausse } from '../../lib/hausseDuChiffreDAffairesLecture'

// BNC-138 : L'AVIS DU RÉGIME DÉCLARATIF SPÉCIAL, dans la Vue d'ensemble, hors des anomalies — la tuile « Anomalies » ne le compte
// pas, la validation ne le lit pas, aucun geste. Sa lecture est la sienne (lib/regimeSpecialBncLecture.ts) et ne vaut que pour le
// dossier lu ; muet avant elle, sur une lecture partielle, une année non couverte, un dossier en engagement.
// BNC-136 (lib/toleranceDuReleve.ts) partage sa lecture : la date du relevé au livre-journal, dite à côté quand les recettes de
// l'année et de la précédente passent le seuil de l'art. 99 du CGI ; même forme, même règle (aucun geste, hors des anomalies).

type Lu = Awaited<ReturnType<typeof lireLeRegimeSpecialDuDossier>>

export default function AvisDuRegimeSpecialBnc({ dossier, className }: { dossier: DossierDeLaHausse; className?: string }) {
  const [lu, setLu] = useState<Lu | null>(null)
  const { id, assujetti_tva: assujettiTva, mode_comptable: mode } = dossier
  // L'année en cours, à Paris, relue au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts) : la Vue d'ensemble
  // restée ouverte le 31 décembre juge, en janvier, le régime de la nouvelle année.
  const anneeEnCours = anneeDe(useJourDeParis())

  useEffect(() => {
    let annule = false
    // L'année en cours, à Paris : le régime jugé est le sien.
    lireLeRegimeSpecialDuDossier({ id, assujetti_tva: assujettiTva, mode_comptable: mode }, anneeEnCours)
      .then((lecture) => { if (!annule) setLu(lecture) })
    return () => { annule = true }
  }, [id, assujettiTva, mode, anneeEnCours])

  if (lu === null || lu.dossierId !== id) return null
  const { regime, dateDuReleve } = lu
  if (regime.etat !== 'juge' && dateDuReleve.etat !== 'depassee') return null
  return (
    <>
      {regime.etat === 'juge' && (
        <section className={`avis-rib${className ? ` ${className}` : ''}`} aria-label={NOM_DE_L_AVIS_DU_REGIME_SPECIAL}>
          <span className="check-dot check-neutre" aria-hidden="true" />
          <p className="avis-rib-phrase"><strong>{NOM_DE_L_AVIS_DU_REGIME_SPECIAL}.</strong> {phraseDuRegimeSpecial(regime)}</p>
        </section>
      )}
      {dateDuReleve.etat === 'depassee' && (
        <section className={`avis-rib${className ? ` ${className}` : ''}`} aria-label={NOM_DE_L_AVIS_DE_LA_DATE_DU_RELEVE}>
          <span className="check-dot check-neutre" aria-hidden="true" />
          <p className="avis-rib-phrase"><strong>{NOM_DE_L_AVIS_DE_LA_DATE_DU_RELEVE}.</strong> {phraseDeLaDateDuReleve(dateDuReleve)}</p>
        </section>
      )}
    </>
  )
}
