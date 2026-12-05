import { deboursEtRetrocessionsDesSources } from './deboursEtRetrocessions'
import { chiffreDAffairesDesSources, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { lireTout } from './lectureComplete'
import { supabase } from './supabase'
import type { Piece } from './types'
import { lireLaCouvertureDuReleve, lireLesSourcesDuChiffreDAffaires, type DossierDeLaHausse } from './hausseDuChiffreDAffairesLecture'
import { lireLesParametresDesCotisations } from './parametresDesCotisationsLecture'
import { debutDeLActiviteLu, jugerLeRegimeSpecial, SEUILS_DU_REGIME_SPECIAL_BNC, type RegimeSpecialBnc } from './regimeSpecialBnc'
import { jugerLaDateDuReleve, type DateDuReleve } from './toleranceDuReleve'

// LA LECTURE DE BNC-138 (lib/regimeSpecialBnc.ts) ET DE BNC-136 (lib/toleranceDuReleve.ts) : les entrées du chiffre d'affaires et
// la couverture du relevé, lues comme l'alerte du chiffre d'affaires les lit (lib/hausseDuChiffreDAffairesLecture.ts), jamais
// recopiées ; le début d'activité par la lecture de l'onglet Cotisations (`lireLesParametresDesCotisations`, qui ne rejette
// jamais). Ne rejette jamais : une lecture des sources qui n'est pas entière rend les deux avis muets ; une couverture illisible ne
// fait taire que le régime (la date du relevé n'exige aucune couverture) ; un début illisible ne fait taire rien, la phrase le
// dit. Rien ne se lit pour un dossier en engagement.

const MUET = { etat: 'muet' } as const

export async function lireLeRegimeSpecialDuDossier(dossier: DossierDeLaHausse, annee: number):
  Promise<{ dossierId: string; regime: RegimeSpecialBnc; dateDuReleve: DateDuReleve }> {
  const muet = { dossierId: dossier.id, regime: MUET, dateDuReleve: MUET }
  if (dossier.mode_comptable !== 'tresorerie') return muet
  const [sources, parametres] = await Promise.all([
    lireLesSourcesDuChiffreDAffaires(dossier.id), lireLesParametresDesCotisations(dossier.id),
  ])
  if (sources.etat !== 'lues') return muet
  const chiffre = chiffreDAffairesDesSources(sources.sources, dossier.assujetti_tva, dossier.mode_comptable)
  if (!chiffre.ok) return muet
  const dateDuReleve = jugerLaDateDuReleve({ annee, mode: dossier.mode_comptable, chiffreDAffaires: chiffre.chiffreDAffaires })
  if (SEUILS_DU_REGIME_SPECIAL_BNC[annee] === undefined) return { ...muet, dateDuReleve }
  const couverture = await lireLaCouvertureDuReleve(dossier.id, sources.sources.lignes)
  if (!couverture.ok) return { ...muet, dateDuReleve }
  // Les débours et les rétrocessions (MIC-015) : les pièces validées qui ne sont pas des ventes, lues en entier ; sinon le régime se
  // tait, comme sur toute lecture partielle.
  const depenses = await lireLesDepensesValidees(dossier.id)
  if (depenses === null) return { ...muet, dateDuReleve }
  const retranchements = deboursEtRetrocessionsDesSources(sources.sources, depenses, dossier.assujetti_tva)
  if (!retranchements.ok) return { ...muet, dateDuReleve }
  return {
    dossierId: dossier.id,
    dateDuReleve,
    regime: jugerLeRegimeSpecial({
      annee, mode: dossier.mode_comptable, chiffreDAffaires: chiffre.chiffreDAffaires, retranchements: retranchements.retranchements,
      moisRecu: moisRecusDuReleve(couverture.comptes), releve: sources.sources.lignes,
      debutActivite: debutDeLActiviteLu(dossier.id, parametres),
    }),
  }
}

// Les pièces validées du dossier qui ne sont pas des ventes, lues en entier ; `null` sur une lecture partielle ou refusée.
async function lireLesDepensesValidees(dossierId: string): Promise<Piece[] | null> {
  try {
    const lues = await lireTout<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'validee').neq('type_piece', 'vente').order('id').range(debut, fin),
    )
    return lues.complete ? lues.lignes : null
  } catch {
    return null
  }
}
