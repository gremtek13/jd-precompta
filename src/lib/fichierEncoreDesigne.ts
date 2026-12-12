// UN FICHIER QUE DEUX LIGNES DÉSIGNENT NE PART QU'AVEC LA DERNIÈRE (relecture du 12/12/2026). Module pur, sans client de la
// base : la règle seule ; la lecture des comptes vit dans lib/fichierEncoreDesigneLecture.ts.
//
// « C'est une facture » (pages/dossier/DocumentsTab.tsx) crée la pièce sur le MÊME chemin de stockage que le document, puis
// retire le document. Quand ce retrait échoue, ou que le texte lu ne se rattache pas à la pièce, les deux lignes désignent un
// seul fichier du seau `pieces`, et l'écran dit « retirez-le à la main ». Supprimer l'une retirait alors le fichier de l'autre,
// qui ne s'ouvrait plus. Les deux sens suivent donc une même règle : le fichier ne part que si l'AUTRE table ne le désigne plus
// dans le dossier, compté par la base ; un compte illisible le garde — un fichier sans ligne part avec son dossier, une ligne
// sans fichier ne se répare pas.

/** Les tables dont une ligne désigne un fichier du seau `pieces` par `storage_path`, et qu'une conversion fait partager. */
export type TableQuiDesigne = 'pieces' | 'documents_divers'

/** Le compte, par la base, des lignes d'une table qui désignent encore un chemin : lu, ou illisible avec sa raison. */
export type CompteDesDesignations = { lu: true; nombre: number } | { lu: false; raison: string }

/** Ce que rend la base, ramené à un compte lu seulement quand c'est un entier positif ou nul, sans erreur. */
export function compteRendu(count: unknown, erreur: string | null): CompteDesDesignations {
  if (erreur !== null) return { lu: false, raison: erreur }
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return { lu: false, raison: 'compte absent' }
  return { lu: true, nombre: count }
}

/** Le fichier reste-t-il ? Oui dès qu'un compte le dit désigné, ou qu'un compte n'a pas pu se lire. */
export function fichierReste(comptes: readonly CompteDesDesignations[]): boolean {
  return comptes.some((c) => !c.lu || c.nombre > 0)
}

/** Ce que le journal dit d'un compte illisible : le fichier gardé, la table nommée, jamais le chemin. */
export function journalDuCompteIllisible(contexte: string, table: TableQuiDesigne, raison: string): string {
  const quoi = table === 'pieces' ? 'les pièces' : 'les documents'
  return `[${contexte}] ${quoi} qui désignent le fichier n’ont pas pu être comptés : le fichier reste au stockage (${raison}).`
}
