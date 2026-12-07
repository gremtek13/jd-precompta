import react from '@vitejs/plugin-react'
import { execFileSync } from 'node:child_process'
import { defineConfig } from 'vite'
import { commitDuBuild } from './src/lib/versionDeLApplication.ts'

// Le commit de git, s'il répond, et seulement si l'arbre suivi est propre : construit depuis des modifications non commitées, le
// code n'est celui d'aucun commit (DOCV-Q1, lib/versionDeLApplication.ts). Aucun appel réseau ; git absent, la lecture lève, et
// `commitDuBuild` rend rien.
function lireLeCommitDeGit(): string | null {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  if (git('status', '--porcelain', '--untracked-files=no').trim() !== '') return null
  return git('rev-parse', 'HEAD')
}

// https://vite.dev/config/
export default defineConfig({
  // Servi depuis la racine de compta.jdarnis.fr (domaine personnalisé, voir public/CNAME) —
  // plus depuis un sous-chemin GitHub Pages, d'où base '/' et non '/jd-precompta/'.
  base: '/',
  plugins: [react()],
  // Le commit de l'application, qu'écrit le manifeste du paquet d'archive (DOCV-Q1) : `GITHUB_SHA` sur GitHub Actions
  // (deploy.yml), sinon git, sinon null.
  define: {
    __COMMIT_DE_L_APPLICATION__: JSON.stringify(commitDuBuild(process.env, lireLeCommitDeGit)),
  },
})
