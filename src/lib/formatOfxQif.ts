// LA RECONNAISSANCE D'UN RELEVÉ OFX OU QIF À SON CONTENU : une feuille, sans import, que lisent l'import du relevé de l'onglet
// Banque (lib/releveOfxQif.ts, qui la réexporte sous le même nom) et le dépôt du praticien (lib/releveOfxQifDuPraticien.ts,
// PRAT-OFX-Q1 (A), décision du cabinet du 20/12/2026). Une seule règle pour les deux : un fichier que « Mes pièces » range
// comme un relevé OFX ou QIF est un fichier que l'onglet Banque lit comme tel. Une feuille, pour que le dépôt du praticien —
// l'accueil de son téléphone le tire (accueilSansModuleLourd.test.ts) — ne charge pas la lecture entière du relevé.
//
// Jamais à l'extension : un « .ofx » qui est un CSV, ou un export sans extension, se lisent pour ce qu'ils sont.

// ── DÉBUT COPIE formatOfxQif ─────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans receive-email (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026 : un relevé reçu par e-mail se
// reconnaît par la même règle) ; releveOfxQifALaReceptionCopie.test.ts compare la copie au caractère près et l'exécute.
export type FormatOfxQif = 'ofx-sgml' | 'ofx-xml' | 'qif'

/**
 * Le format d'un relevé d'après le début de son texte : l'en-tête d'un OFX 1.x (`OFXHEADER:100`), la déclaration d'un OFX 2.x
 * (`<?OFX`, après une éventuelle déclaration XML et des commentaires), la première ligne d'un QIF (`!Type`, `!Account`,
 * `!Option`, `!Clear`) — sinon null.
 */
export function formatOfxQif(texte: string): FormatOfxQif | null {
  const t = texte.replace(/^\uFEFF/, '').trimStart()
  if (/^OFXHEADER\s*:\s*100\b/i.test(t)) return 'ofx-sgml'
  // Le corps d'un commentaire ne franchit jamais un « --> » : un seul découpage d'une suite de commentaires, donc un temps
  // linéaire. Le corps paresseux d'hier pouvait s'étendre jusqu'au « --> » suivant, et une suite de k commentaires non suivie
  // de « <?OFX » essayait ses 2^(k-1) découpages : quarante commentaires, 321 octets, ne se jugeaient pas en une minute
  // (relecture du 01/01/2027, nl-11#1). Seul un « --> » orphelin entre deux commentaires, hors de la syntaxe XML, cesse de passer.
  if (/^(<\?xml[^>]*\?>\s*)?(<!--(?:(?!-->)[\s\S])*-->\s*)*<\?OFX\b/i.test(t)) return 'ofx-xml'
  if (/^!(Type|Account|Option|Clear)\b/i.test(t)) return 'qif'
  return null
}
// ── FIN COPIE formatOfxQif ───────────────────────────────────────────────────────────────────────────────────────────
