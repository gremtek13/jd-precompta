// LA VERSION DE L'APPLICATION, INJECTÉE À LA CONSTRUCTION (DOCV-Q1 (A), réponse du cabinet du 07/12/2026 : « Le commit de
// l'application, injecté au build, entre au manifeste. »). Le paquet d'archive d'un exercice joint la documentation des
// traitements du jour de sa fabrication et la nomme par son SHA-256 (LPF-030, lib/paquetDArchive.ts) ; en cas de contrôle,
// l'administration peut demander la documentation de la version en service à l'époque (BOI-CF-COM-10-10-30, § 60). Le manifeste
// écrit donc le commit de l'application qui l'a fabriqué, injecté par le `define` de vite.config.ts, sans appel réseau : sur
// GitHub Actions (deploy.yml), `GITHUB_SHA` le donne ; ailleurs, git, s'il répond et si l'arbre suivi est propre ; sinon RIEN —
// un identifiant qui ne désignerait pas le code construit mentirait, et le manifeste dit alors qu'il n'en porte pas.

/** Un commit de git écrit en entier : quarante chiffres hexadécimaux en minuscules. */
export const FORME_D_UN_COMMIT = /^[0-9a-f]{40}$/

/**
 * Le commit à injecter à la construction, ou rien. `GITHUB_SHA` d'abord (la construction de deploy.yml), puis ce que rend
 * `lireLeCommitDeGit` (null quand l'arbre suivi n'est pas propre) ; une lecture qui lève — git absent, hors d'un dépôt — ou une
 * valeur qui n'a pas la forme d'un commit ne donnent rien. Ne lève jamais : une construction ne s'arrête pas pour ça.
 */
export function commitDuBuild(
  env: Readonly<Record<string, string | undefined>>,
  lireLeCommitDeGit: () => string | null,
): string | null {
  const deGithub = env.GITHUB_SHA?.trim().toLowerCase()
  if (deGithub !== undefined && FORME_D_UN_COMMIT.test(deGithub)) return deGithub
  try {
    const deGit = lireLeCommitDeGit()?.trim().toLowerCase()
    return deGit !== undefined && FORME_D_UN_COMMIT.test(deGit) ? deGit : null
  } catch {
    return null
  }
}

/** La valeur injectée relue : un commit de la bonne forme, sinon rien (une construction sans `define`, les tests). */
export function commitInjecte(valeur: unknown): string | null {
  return typeof valeur === 'string' && FORME_D_UN_COMMIT.test(valeur) ? valeur : null
}

// Remplacé à la construction par vite.config.ts (`define`) ; absent sous Vitest, qui ne lit pas vite.config.ts : `typeof` le
// garde d'une erreur de référence.
declare const __COMMIT_DE_L_APPLICATION__: unknown

/** Le commit de l'application construite, ou rien. */
export const COMMIT_DE_L_APPLICATION: string | null = commitInjecte(
  typeof __COMMIT_DE_L_APPLICATION__ === 'undefined' ? undefined : __COMMIT_DE_L_APPLICATION__,
)
