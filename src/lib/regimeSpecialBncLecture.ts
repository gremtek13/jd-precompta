import { chiffreDAffairesDesSources, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { lireLaCouvertureDuReleve, lireLesSourcesDuChiffreDAffaires, type DossierDeLaHausse } from './hausseDuChiffreDAffairesLecture'
import { jugerLeRegimeSpecial, SEUILS_DU_REGIME_SPECIAL_BNC, type RegimeSpecialBnc } from './regimeSpecialBnc'

// LA LECTURE DE BNC-138 (lib/regimeSpecialBnc.ts) : les entrées du chiffre d'affaires et la couverture du relevé, lues comme
// l'alerte du chiffre d'affaires les lit (lib/hausseDuChiffreDAffairesLecture.ts), jamais recopiées. Ne rejette jamais : une lecture
// qui n'est pas entière rend l'avis muet. Rien ne se lit pour un dossier en engagement ni pour une année sans seuil.

export async function lireLeRegimeSpecialDuDossier(dossier: DossierDeLaHausse, annee: number):
  Promise<{ dossierId: string; regime: RegimeSpecialBnc }> {
  const muet = { dossierId: dossier.id, regime: { etat: 'muet' } as const }
  if (dossier.mode_comptable !== 'tresorerie' || SEUILS_DU_REGIME_SPECIAL_BNC[annee] === undefined) return muet
  const sources = await lireLesSourcesDuChiffreDAffaires(dossier.id)
  if (sources.etat !== 'lues') return muet
  const chiffre = chiffreDAffairesDesSources(sources.sources, dossier.assujetti_tva, dossier.mode_comptable)
  if (!chiffre.ok) return muet
  const couverture = await lireLaCouvertureDuReleve(dossier.id, sources.sources.lignes)
  if (!couverture.ok) return muet
  return {
    dossierId: dossier.id,
    regime: jugerLeRegimeSpecial({
      annee, mode: dossier.mode_comptable, chiffreDAffaires: chiffre.chiffreDAffaires,
      moisRecu: moisRecusDuReleve(couverture.comptes), releve: sources.sources.lignes,
    }),
  }
}
