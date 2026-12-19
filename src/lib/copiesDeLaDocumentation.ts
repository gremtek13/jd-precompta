// LES COPIES DATÉES DE LA DOCUMENTATION DES TRAITEMENTS, DANS LE DÉPÔT (DOCV-Q2 (A), réponse du cabinet du 07/12/2026 : « Une
// copie datée dans le dépôt, à chaque version. »). Le paquet d'archive joint DOCUMENTATION_DES_TRAITEMENTS.md du jour de sa
// fabrication ; l'éditeur garde la documentation de toutes ses versions successives (BOI-CF-COM-10-10-30, § 60 ; LPF, art. L102 B),
// et l'historique de git seul la rendait à qui sait le lire. Chaque version a donc sa copie, sans outil de plus, dans
// `docs/documentation-des-traitements/`, sous le jour (de Paris) où elle est entrée dans le dépôt et les huit premiers chiffres de
// son SHA-256 ; elle ne se réécrit jamais. `copiesDeLaDocumentation.test.ts` exige que la documentation du jour soit la dernière
// copie, octet pour octet, que chaque copie garde son SHA-256, et que le dossier n'en porte aucune qui ne soit listée ici. Le
// manifeste du paquet nomme la copie de la documentation jointe et celle en vigueur à la validation (lib/paquetDArchive.ts).
//
// UNE VERSION DE PLUS : copier DOCUMENTATION_DES_TRAITEMENTS.md sous son nom daté, et ajouter sa ligne à la FIN de la liste, dans
// le même commit que la documentation changée.

/** Une copie datée de la documentation des traitements, dans le dépôt. */
export interface CopieDateeDeLaDocumentation {
  /** Le chemin depuis la racine du dépôt. */
  chemin: string
  /** Le jour (de Paris) où cette version est entrée dans le dépôt. */
  date: string
  sha256: string
}

export const DOSSIER_DES_COPIES_DE_LA_DOCUMENTATION = 'docs/documentation-des-traitements'

const copie = (date: string, sha256: string): CopieDateeDeLaDocumentation =>
  ({ chemin: `${DOSSIER_DES_COPIES_DE_LA_DOCUMENTATION}/${date}-${sha256.slice(0, 8)}.md`, date, sha256 })

// De la plus ancienne à la plus récente ; la dernière est celle du jour. Les cinq premières sont tirées de l'historique du dépôt
// le 07/12/2026, chacune au jour de Paris du commit qui l'a fait entrer sur `main` (b48236d4, e40e3b44, 9ec179d7, 6ba90a58,
// 6da495b1).
export const COPIES_DATEES_DE_LA_DOCUMENTATION: readonly CopieDateeDeLaDocumentation[] = [
  copie('2026-11-12', '0f0c1bd407c88d1cb3991d53e63d6ef2e05083ba996bc8d4549e6d9d4bd2d4f6'),
  copie('2026-11-24', '598bacdcf37eedcc8bfc541b220bb574b48d49fa642131335ee39b4e31935f7a'),
  copie('2026-11-25', '07fdcf7db64ae1bad6a8729a0230143efb0733cc8dde9e2b4df947bbfe314e0a'),
  copie('2026-12-04', '1799a3024396afc643a2bf60d0bbbef4847065d50bd64ceda5d7fbd747e2689c'),
  copie('2026-12-05', 'a7b229f8a0e16e2967bb3bba608c3ee881c41cab6305cea6461e7f0836ce1db6'),
  copie('2026-12-12', '12904f5838f06a6d1637cab6562c1e8f0493b97592a55f7a70c134c94f1e72d9'),
  copie('2026-12-19', '53e773f6db172fba03dc529814e297fc55ebb30a1fc8b689598b03e02c30df44'),
]

/** La copie datée qui porte ce SHA-256, ou rien. */
export function copieDateeDe(
  sha256: string, copies: readonly CopieDateeDeLaDocumentation[],
): CopieDateeDeLaDocumentation | null {
  return copies.find((c) => c.sha256 === sha256) ?? null
}

/** La copie en vigueur à ce jour (AAAA-MM-JJ) : la plus récente datée de ce jour ou avant ; rien si toutes sont plus récentes. */
export function copieEnVigueurAu(
  jour: string, copies: readonly CopieDateeDeLaDocumentation[],
): CopieDateeDeLaDocumentation | null {
  return copies.filter((c) => c.date <= jour).at(-1) ?? null
}
