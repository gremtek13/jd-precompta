import { CODES_HORS_DE_LA_DIVISION, DIVISION_DE_LA_SANTE, codeNafLu } from './sectionAssuranceMaladie'

// LE CODE NAF (APE) D'UN DOSSIER, SAISI PAR LE CABINET (relecture du 12/12/2026 : les premières minutes d'un dossier réel).
//
// Jusqu'ici le code ne venait que de SIRENE (lib/sirene.ts : à la création, ou par « Détecter la profession (SIRET) » en tête du
// dossier). Un annuaire qui ne répond pas, un SIRET qu'il ne connaît pas, ou un code qu'il rend faux laissaient le cabinet sans
// moyen de le poser ni de le corriger — alors que ce code décide des règles « santé » (lib/sectionAssuranceMaladie.ts : la section
// des paiements de l'assurance maladie, le facturé, la consigne des bordereaux au client, ce que l'assistant tait au modèle) et des
// déductions du médecin conventionné (lib/deductionsDuMedecinVue.ts).
//
// LA FORME ENREGISTRÉE est celle que SIRENE rend et que tout le reste de l'application lit : « 86.90D » (deux chiffres, un point,
// deux chiffres, une lettre majuscule) — `codeNafLu`, la règle même de la section, qui admet « 8690d » et « 86.90D » et rien
// d'autre. Vide : la colonne revient à nul. Le LIBELLÉ lu de SIRENE n'appartient qu'au code pour lequel il a été lu : un code
// changé à la main remet le libellé à nul, et la pastille du dossier dit alors « NAF <code> ».
//
// Un module PUR : ni base, ni horloge. L'écran (pages/dossier/CodeNafCard.tsx) juge la saisie ici, avant le clic.

/** Ce que la saisie dit : rien (la colonne revient à nul), un code sous la forme enregistrée, ou un refus aux mots qui disent pourquoi. */
export type LectureDuCodeNafSaisi =
  | { etat: 'vide' }
  | { etat: 'lu'; code: string }
  | { etat: 'refuse'; motif: string }

export const REFUS_DU_CODE_NAF = 'Un code NAF s’écrit de deux chiffres, d’un point facultatif, de deux chiffres et d’une lettre '
  + '(par exemple « 86.90D » ou « 8690D ») : tel quel, il ne s’enregistre pas.'

/** La saisie du cabinet, jugée avant le clic. */
export function lireLeCodeNafSaisi(saisie: string): LectureDuCodeNafSaisi {
  if (saisie.trim() === '') return { etat: 'vide' }
  const code = codeNafLu(saisie)
  return code === null ? { etat: 'refuse', motif: REFUS_DU_CODE_NAF } : { etat: 'lu', code }
}

/** Ce qui part en base pour cette saisie, ou nul quand rien ne change (ou sous un refus) : le code et son libellé — gardé quand le
 *  code est celui qui est enregistré, nul sinon (le libellé de SIRENE n'appartient qu'à son code). */
export function ecritureDuCodeNaf(
  lecture: LectureDuCodeNafSaisi, enregistre: string | null,
): { code_naf: string | null; libelle_naf: null } | null {
  if (lecture.etat === 'refuse') return null
  const prevu = lecture.etat === 'lu' ? lecture.code : null
  // La forme exacte compte : un code enregistré « 8690D » (d'avant) se réécrit « 86.90D », la forme que le reste lit.
  if (prevu === (enregistre === null || enregistre.trim() === '' ? null : enregistre)) return null
  return { code_naf: prevu, libelle_naf: null }
}

/** Ce que le code décide, en une ligne neutre, aux mots de la section de l'assurance maladie. */
export const PHRASE_DE_CE_QUE_DECIDE_LE_CODE = `Un code de la division ${DIVISION_DE_LA_SANTE} (activités pour la santé humaine) `
  + `ou de la liste fermée (${CODES_HORS_DE_LA_DIVISION.join(', ')}) ouvre les paiements de l’assurance maladie de l’onglet Banque `
  + 'et le facturé ; un code de médecin (86.21Z, 86.22A à 86.22C), les déductions du médecin conventionné.'

/** Ce que change un code remis à nul, dit sous le champ vidé, avant le clic. */
export const PHRASE_DU_CODE_REMIS_A_NUL = 'Vide, le code NAF est remis à nul : les paiements de l’assurance maladie ne s’offriront '
  + 'plus par le code — des imports déjà faits les gardent offerts.'

/** Ce que change un code saisi à la place de celui que SIRENE a rendu, avec son libellé. */
export const PHRASE_DU_LIBELLE_RETIRE = 'Le libellé lu de SIRENE ne vaut que pour son code : changé, le code s’enregistre sans '
  + 'libellé, et le dossier dira « NAF » suivi du code.'
