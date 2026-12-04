import { useEffect, useState } from 'react'
import { anneeEtMoisEcoules } from '../../lib/format'
import { NOM_DE_L_AVIS_DU_REGIME_SPECIAL, phraseDuRegimeSpecial } from '../../lib/regimeSpecialBnc'
import { lireLeRegimeSpecialDuDossier } from '../../lib/regimeSpecialBncLecture'
import type { DossierDeLaHausse } from '../../lib/hausseDuChiffreDAffairesLecture'

// BNC-138 : L'AVIS DU RÉGIME DÉCLARATIF SPÉCIAL, dans la Vue d'ensemble, hors des anomalies — la tuile « Anomalies » ne le compte
// pas, la validation ne le lit pas, aucun geste. Sa lecture est la sienne (lib/regimeSpecialBncLecture.ts) et ne vaut que pour le
// dossier lu ; muet avant elle, sur une lecture partielle, une année non couverte, un dossier en engagement.

type Lu = Awaited<ReturnType<typeof lireLeRegimeSpecialDuDossier>>

export default function AvisDuRegimeSpecialBnc({ dossier, className }: { dossier: DossierDeLaHausse; className?: string }) {
  const [lu, setLu] = useState<Lu | null>(null)
  const { id, assujetti_tva: assujettiTva, mode_comptable: mode } = dossier

  useEffect(() => {
    let annule = false
    // L'année en cours, à Paris, lue à la lecture : le régime jugé est le sien.
    lireLeRegimeSpecialDuDossier({ id, assujetti_tva: assujettiTva, mode_comptable: mode }, anneeEtMoisEcoules().annee)
      .then((lecture) => { if (!annule) setLu(lecture) })
    return () => { annule = true }
  }, [id, assujettiTva, mode])

  if (lu === null || lu.dossierId !== id || lu.regime.etat !== 'juge') return null
  return (
    <section className={`avis-rib${className ? ` ${className}` : ''}`} aria-label={NOM_DE_L_AVIS_DU_REGIME_SPECIAL}>
      <span className="check-dot check-neutre" aria-hidden="true" />
      <p className="avis-rib-phrase"><strong>{NOM_DE_L_AVIS_DU_REGIME_SPECIAL}.</strong> {phraseDuRegimeSpecial(lu.regime)}</p>
    </section>
  )
}
