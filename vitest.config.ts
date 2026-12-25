import react from '@vitejs/plugin-react'
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { searchForWorkspaceRoot } from 'vite'
import { defineConfig } from 'vitest/config'

// LE `node_modules` D'UNE COPIE DE TRAVAIL FAITE DE LIENS (le worktree d'un agent ; la même règle que outils/captures/vite.config.ts).
// Chaque paquet y est un LIEN vers le `node_modules` du dépôt principal, que Vite résout vers sa cible, HORS de la racine qu'il
// sert : un fichier importé par `?url` (lib/conversionHeic.ts, libheif-js) y est refusé (« Denied ID »), et chaque écran qui
// l'atteint échoue avant son premier test. On autorise le `node_modules` RÉEL, celui où vit Vite ; dans un dépôt ordinaire (la
// CI), il est déjà sous la racine : rien n'est ajouté, la liste reste celle de Vite.
const racine = path.dirname(fileURLToPath(import.meta.url))
function nodeModulesReel(): string | null {
  try {
    const reel = path.dirname(path.dirname(realpathSync(createRequire(import.meta.url).resolve('vite/package.json'))))
    const depuisLaRacine = path.relative(realpathSync(racine), reel)
    return depuisLaRacine.startsWith('..') || path.isAbsolute(depuisLaRacine) ? reel : null
  } catch {
    return null
  }
}
const reel = nodeModulesReel()
const serveur = reel === null ? {} : { server: { fs: { allow: [searchForWorkspaceRoot(racine), reel] } } }

// Deux projets, et la séparation est délibérée.
//
// « logique » couvre src/lib : des calculs purs, sans JSX ni DOM. Rien à charger, donc rien qui
// ralentisse — c'est la suite qui tourne quatre fois de suite dans `test:fuseaux`.
//
// « écrans » couvre les composants (*.test.tsx) : plugin React pour le JSX, jsdom pour le DOM. Elle
// existe parce qu'un défaut d'écran ne se voit dans aucun test de src/lib — le verrou d'exécution
// qui a laissé passer deux clics rapprochés (141 lignes importées pour 78 fichiers) vivait dans un
// composant, et toute la logique appelée derrière était juste.
//
// Le fuseau est délibérément absent d'ici. Il a d'abord été épinglé via `env: { TZ: ... }`, ce qui
// écrasait silencieusement la variable passée par le shell : `test:fuseaux` rejouait quatre fois la
// même suite sous Europe/Paris en affichant les étiquettes des quatre fuseaux. Le fuseau est donc
// porté par les scripts npm, seuls maîtres de la valeur, et `fuseau.test.ts` vérifie à chaque
// exécution que celle demandée est bien celle appliquée.
//
// LES DÉLAIS SONT CEUX DE VITEST (5 s par test, 10 s par crochet), et aucun ne se relève ici : la mise en ligne de `main` a
// échoué le 25/12/2026 sur un test de 5,2 s, la machine d'Actions étant plus lente et chargée. Un test de plus de 2 000 ms
// ici est à risque : son calcul commun passe dans un `beforeAll` au délai propre et large, ou le test se scinde, chaque
// attente gardée. Le rapport des durées, par test :
//   TZ=Europe/Paris npx vitest run --pool=forks --maxWorkers=2 --reporter=json --outputFile=durees.json
export default defineConfig({
  test: {
    projects: [
      {
        ...serveur,
        test: {
          name: 'logique',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        ...serveur,
        test: {
          name: 'écrans',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['src/test/ecrans.ts'],
        },
      },
    ],
  },
})
