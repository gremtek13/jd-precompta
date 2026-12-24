import { useEffect, useMemo, useState } from 'react'
import { useDerniereLecture } from './derniereLecture'
import { type ImportsDeLaSection } from './sectionAssuranceMaladie'
import { compterLesImportsDuDossier } from './santeDuDossierLecture'
import { regleDuTiersLue, TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU, type RegleDuTiersLue } from './tiersDesPiecesEnSante'

// LA RÈGLE DU TIERS DES PIÈCES EN SANTÉ, LUE PAR UN ÉCRAN QUI COMPOSE OU EXPORTE LES ÉCRITURES D'UNE PIÈCE (PATIENT-FEC-Q1 ; la
// règle : lib/tiersDesPiecesEnSante.ts). Le code NAF vient de la page (la ligne du dossier qu'elle a lue, comme la section des
// paiements de l'assurance maladie le reçoit) ; les imports se COMPTENT comme l'assistant les compte, par la seule lecture des
// imports de l'application (`compterLesImportsDuDossier`, lib/santeDuDossierLecture.ts : les paiements et le facturé, une ligne
// d'en-tête chacun, `count` seul), la règle même de `dossierDeSanteAuModele`.
//
// LE DRAPEAU BAISSÉ, RIEN NE SE LIT : la règle d'hier, connue d'emblée (tiersDesPiecesEnSanteLecture.test.ts le vérifie, aucune
// requête ne part). Levé : jusqu'au retour des comptes, la règle n'est pas lue (`nonLue`), et l'écran ne compose rien ; un compte
// refusé ou en échec rend `inconnu`, le côté fermé. La lecture se garde avec le dossier lu (`useDerniereLecture`, et le dossier
// gardé avec la réponse : une réponse arrivée pour un autre dossier ne s'écrit pas). Elle ne rejette jamais.

/**
 * La règle de l'écran : `codeNaf` tel que la page l'a lu (`undefined` pas encore lu), `importsDeLEcran` ce que l'écran sait déjà
 * de ses imports (`null` s'il n'en lit pas), sans défaut. Le drapeau baissé : la règle d'hier, sans rien lire.
 */
export function useRegleDuTiersDesPieces(
  dossierId: string, codeNaf: string | null | undefined, importsDeLEcran: ImportsDeLaSection | null,
): RegleDuTiersLue {
  const [lus, setLus] = useState<{ dossierId: string; imports: ImportsDeLaSection } | null>(null)
  const commencer = useDerniereLecture()
  useEffect(() => {
    if (!TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) return
    const courante = commencer()
    void compterLesImportsDuDossier(dossierId).then((imports) => { if (courante()) setLus({ dossierId, imports }) })
  }, [dossierId, commencer])
  const comptes = lus !== null && lus.dossierId === dossierId ? lus.imports : null
  // Le même objet tant que rien ne change : les calculs de l'écran qui en dépendent ne se refont pas à chaque rendu.
  return useMemo(() => regleDuTiersLue(codeNaf, comptes, importsDeLEcran), [codeNaf, comptes, importsDeLEcran])
}
