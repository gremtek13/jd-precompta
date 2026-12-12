import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { compteRendu, fichierReste, journalDuCompteIllisible, type CompteDesDesignations, type TableQuiDesigne } from './fichierEncoreDesigne'

// LA LECTURE DE LA RÈGLE DE lib/fichierEncoreDesigne.ts : le compte, par la base, des lignes d'une table du dossier qui
// désignent encore un chemin, sans en lire aucune (`head`). Ne lève jamais : une erreur ou une coupure rendent un compte
// illisible, que la règle lit « le fichier reste ».

/** Combien de lignes de `table`, dans ce dossier, désignent ce chemin (`storage_path`) ? */
export async function compterLesDesignations(table: TableQuiDesigne, dossierId: string, chemin: string): Promise<CompteDesDesignations> {
  try {
    const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true })
      .eq('dossier_id', dossierId).eq('storage_path', chemin)
    return compteRendu(count, error ? messageErreur(error, 'compte refusé') : null)
  } catch (erreur) {
    return { lu: false, raison: messageErreur(erreur, 'compte interrompu') }
  }
}

/**
 * Une ligne de l'une de ces tables, dans ce dossier, désigne-t-elle encore ce chemin ? `true` aussi quand un compte ne se lit
 * pas : le fichier reste, et le journal le dit. À appeler APRÈS la suppression de la ligne qui part : seules les autres comptent.
 */
export async function fichierEncoreDesigne(
  dossierId: string, chemin: string, par: readonly TableQuiDesigne[], contexte: string,
): Promise<boolean> {
  const comptes: CompteDesDesignations[] = []
  for (const table of par) {
    const compte = await compterLesDesignations(table, dossierId, chemin)
    if (!compte.lu) console.error(journalDuCompteIllisible(contexte, table, compte.raison))
    comptes.push(compte)
  }
  return fichierReste(comptes)
}

/** Les chemins qu'aucune ligne de ces tables ne désigne plus dans le dossier : ceux qu'un retrait peut emporter. */
export async function fichiersQuiPeuventPartir(
  dossierId: string, chemins: readonly string[], par: readonly TableQuiDesigne[], contexte: string,
): Promise<string[]> {
  const libres: string[] = []
  for (const chemin of chemins) {
    if (!(await fichierEncoreDesigne(dossierId, chemin, par, contexte))) libres.push(chemin)
  }
  return libres
}
