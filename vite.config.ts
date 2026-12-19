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
  // LES LICENCES DES BIBLIOTHÈQUES INCLUSES DANS LE CODE (relecture de la conversion HEIC, 19/12/2026) : la construction minifie
  // tout et ne garde aucun commentaire de licence ; MIT, BSD et Apache demandent pourtant que leur notice accompagne une copie.
  // Vite écrit, à chaque construction, le nom, la version, la licence déclarée et le fichier LICENSE de chaque paquet dont un
  // module entre dans un morceau, servi à côté des mentions tenues à la main (public/licences/COMPOSANTS.txt). Il ne voit ni
  // les fichiers copiés tels quels (`?url`, les polices) ni ce qu'un paquet a lui-même empaqueté : licencesDesComposants.test.ts.
  build: { license: { fileName: 'licences/DEPENDANCES.md' } },
  // Le commit de l'application, qu'écrit le manifeste du paquet d'archive (DOCV-Q1) : `GITHUB_SHA` sur GitHub Actions
  // (deploy.yml), sinon git, sinon null.
  define: {
    __COMMIT_DE_L_APPLICATION__: JSON.stringify(commitDuBuild(process.env, lireLeCommitDeGit)),
  },
})
