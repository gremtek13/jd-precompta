import { DEDUCTIONS_DU_MEDECIN_PREVUES } from './deductionsDuMedecinEnBase'
import { COLONNES_DES_DEDUCTIONS_DU_MEDECIN, deductionsDeLaLigne, type DeductionsDuMedecinEnBase } from './deductionsDuMedecinVue'
import { COLONNES_DU_VOLET_SOCIAL, voletSocialDeLaLigne, type VoletSocialDeLAnnee } from './deductionsDuVoletSocial'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { supabase } from './supabase'

// LA LECTURE DES DONNÉES DES DÉDUCTIONS DU MÉDECIN (conception 67, § 9). Elle ne rejette jamais ; le drapeau
// `DEDUCTIONS_DU_MEDECIN_PREVUES` baissé, elle ne touche pas au réseau (`absentes`) : la table n'est pas en base, et la lire ferait
// échouer l'écran. Lues en entier par `lireTout` (tri total, terminé par la clé primaire), sous une liste de colonnes nommée : les
// lignes du dossier, et, du dossier lui-même, le code NAF (sur quels dossiers la section s'offre) et la forme juridique (le mode
// d'exercice, MEDS2-Q2 (A)). Une ligne d'une forme que la base n'écrit pas, un dossier introuvable, une lecture partielle ou ratée
// rendent la section illisible : aucun geste. Chaque résultat porte le dossier lu : l'écran ne montre que celui qu'il affiche.
// Le volet social du dossier (`volet_social_pamc`, MEDS2-Q1 (A)) se lit avec elles, en entier, pour PROPOSER le secteur et les
// honoraires : sa lecture ratée ne retient aucun geste de la section, elle tait la proposition et le dit (`voletSocial`).

/** Le volet social du dossier, lu en entier pour la proposition, ou illisible avec son motif. */
export type VoletSocialDesDeductions =
  | { etat: 'lu'; annees: VoletSocialDeLAnnee[] }
  | { etat: 'illisible'; motif: string }

export type LectureDesDeductionsDuMedecin =
  | { dossierId: string; etat: 'absentes' }
  | {
    dossierId: string; etat: 'lues'; lignes: DeductionsDuMedecinEnBase[]; codeNaf: string | null; formeJuridique: string | null
    voletSocial: VoletSocialDesDeductions
  }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** Les colonnes du dossier que la section lit, nommées. */
export const COLONNES_DU_DOSSIER = 'id, code_naf, forme_juridique'

/** Les données des déductions du médecin d'un dossier ; ne rejette jamais. */
export function lireLesDeductionsDuMedecin(dossierId: string): Promise<LectureDesDeductionsDuMedecin> {
  return lireLesDeductionsDuMedecinSelon(dossierId, DEDUCTIONS_DU_MEDECIN_PREVUES)
}

const texteOuNul = (v: unknown): v is string | null => v === null || typeof v === 'string'

/** La même lecture, selon que la table est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesDeductionsDuMedecinSelon(dossierId: string, prevues: boolean): Promise<LectureDesDeductionsDuMedecin> {
  if (!prevues) return { dossierId, etat: 'absentes' }
  try {
    const [lignes, dossiers, volets] = await Promise.all([
      lireTout<unknown>((debut, fin) =>
        supabase.from('deductions_du_medecin').select(COLONNES_DES_DEDUCTIONS_DU_MEDECIN, { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('dossiers').select(COLONNES_DU_DOSSIER, { count: 'exact' }).eq('id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('volet_social_pamc').select(COLONNES_DU_VOLET_SOCIAL, { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
      ),
    ])
    if (!lignes.complete) return { dossierId, etat: 'illisibles', motif: `les données : ${lignes.motif ?? 'lecture incomplète'}` }
    if (!dossiers.complete) return { dossierId, etat: 'illisibles', motif: `le dossier : ${dossiers.motif ?? 'lecture incomplète'}` }
    const d = dossiers.lignes.length === 1 ? dossiers.lignes[0] as Record<string, unknown> | null : null
    if (d === null || typeof d !== 'object' || d.id !== dossierId || !texteOuNul(d.code_naf) || !texteOuNul(d.forme_juridique)) {
      return { dossierId, etat: 'illisibles', motif: 'le dossier n’est pas lu sous la forme que la base écrit' }
    }
    const relues = lignes.lignes.map((l) => deductionsDeLaLigne(l, dossierId))
    if (relues.some((l) => l === null)) return { dossierId, etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' }
    if (new Set(relues.map((l) => l!.annee)).size !== relues.length) {
      return { dossierId, etat: 'illisibles', motif: 'deux lignes pour une même année, que la base n’écrit pas' }
    }
    return {
      dossierId, etat: 'lues', lignes: relues as DeductionsDuMedecinEnBase[], codeNaf: d.code_naf, formeJuridique: d.forme_juridique,
      voletSocial: volets.complete ? voletSocialLu(volets.lignes, dossierId) : { etat: 'illisible', motif: volets.motif ?? 'lecture incomplète' },
    }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}

/** Le volet social lu en entier : chaque ligne de la forme que la base écrit, une par année (sa contrainte d'unicité). */
function voletSocialLu(lignes: unknown[], dossierId: string): VoletSocialDesDeductions {
  const annees = lignes.map((v) => voletSocialDeLaLigne(v, dossierId))
  if (annees.some((a) => a === null)) return { etat: 'illisible', motif: 'une ligne n’a pas la forme que la base écrit' }
  if (new Set(annees.map((a) => a!.annee)).size !== annees.length) {
    return { etat: 'illisible', motif: 'deux lignes pour une même année, que la base n’écrit pas' }
  }
  return { etat: 'lu', annees: annees as VoletSocialDeLAnnee[] }
}
