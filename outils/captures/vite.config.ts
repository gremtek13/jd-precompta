// Banc de capture — sert la VRAIE application, avec src/lib/supabase.ts remplacé par un faux client
// chargé de données FICTIVES (fauxSupabase.ts). Mode d'emploi : voir vitrine.mjs.
//
// Le remplacement se fait par alias sur le chemin d'import, pas par une variable d'environnement : le
// vrai client lève au chargement sans VITE_SUPABASE_URL, et aucun écran ne doit toucher la base de
// production pour une capture.
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ici = path.dirname(fileURLToPath(import.meta.url))
const racine = path.resolve(ici, '../..')

// LES POLICES D'UN BANC JOUÉ DANS UNE COPIE ISOLÉE (le worktree d'un agent). Son `node_modules` est un dossier réel dont
// chaque paquet est un LIEN vers le `node_modules` du dépôt principal : Vite résout un lien vers sa cible, hors de la
// racine qu'il sert, et refuse alors les fichiers des polices (« outside of Vite serving allow list », une ligne par fichier
// à son journal). L'application s'affiche dans la police de repli du navigateur, et le banc mesure d'autres largeurs de
// texte que celles du site, SANS échouer. On autorise donc le `node_modules` RÉEL : celui où `realpathSync` trouve Vite
// lui-même — `realpathSync` du dossier ne dirait rien, il est réel, ce sont ses entrées qui sont des liens. Dans un dépôt
// ordinaire ce dossier est déjà sous la racine : rien n'est ajouté, la liste reste celle que Vite choisit.
function nodeModulesReel(): string | null {
  try {
    // Le `node_modules` de la copie peut être vide (les paquets se résolvent alors dans un dossier parent) : on demande à Node où Vite vit.
    const reel = path.dirname(path.dirname(realpathSync(createRequire(import.meta.url).resolve('vite/package.json'))))
    const depuisLaRacine = path.relative(realpathSync(racine), reel)
    return depuisLaRacine.startsWith('..') || path.isAbsolute(depuisLaRacine) ? reel : null
  } catch {
    return null
  }
}

const reel = nodeModulesReel()

// LES COPIES DE TRAVAIL DES AGENTS VIVENT DANS LE DÉPÔT (`.claude/worktrees/…`), donc sous la racine que Vite surveille.
// Qu'une copie se prépare pendant un passage du banc — un `index.html`, un `tsconfig.json` écrits — et le serveur voit le
// fichier changer, invalide tout et recharge la page en entier : le banc lève « Execution context was destroyed » au milieu
// d'une visite. On ne surveille donc pas `.claude`. Il est pris SOUS LA RACINE SERVIE, et non en motif `**/.claude/**` : une
// copie isolée est elle-même sous `.claude/worktrees/`, le motif ignorerait alors tous SES fichiers, et le serveur ne verrait
// plus une source modifiée (il servirait l'ancienne). `**/node_modules/**` est déjà dans la liste de Vite ; il reste écrit
// pour dire ce que la config veut.
const copiesDeTravail = path.join(racine, '.claude')
const sousLesCopiesDeTravail = (chemin: string) => chemin === copiesDeTravail || chemin.startsWith(copiesDeTravail + path.sep)

// LES DRAPEAUX D'UNE MIGRATION QUI ATTEND, LEVÉS DANS LE BANC SEUL (`BANC_DRAPEAUX=DEVIS_EXPORTES npx vite --config …`) : un
// écran derrière son drapeau se mesure avant sa migration, en simulation. La source servie est réécrite à la volée — le
// fichier n'est jamais touché — et seule une déclaration `export const NOM: boolean = false` ou `export const NOM = false` (certains
// drapeaux, comme `SITUATIONS_PUBLIEES_EXPORTEES` ou `SAISIES_2035_EXPORTEES`, n'ont pas d'annotation) se lève ; une autre forme laisse
// le drapeau baissé, et l'écran absent du banc le dit.
const drapeauxLeves = (process.env.BANC_DRAPEAUX ?? '').split(',').map((d) => d.trim()).filter((d) => /^[A-Z_0-9]+$/.test(d))
const leverLesDrapeaux = {
  name: 'drapeaux-du-banc',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (drapeauxLeves.length === 0 || !id.includes('/src/lib/')) return null
    let suite = code
    for (const d of drapeauxLeves) {
      suite = suite.replace(`export const ${d}: boolean = false`, `export const ${d}: boolean = true`)
      suite = suite.replace(`export const ${d} = false`, `export const ${d} = true`)
    }
    return suite === code ? null : suite
  },
  // Les drapeaux levés se DISENT à la page (une balise `banc-drapeaux`) : une visite derrière un drapeau baissé le lit et se dit
  // « non jouée (drapeau baissé) » plutôt que d'attendre un écran qui n'existe pas (debordements.mjs, `drapeau`).
  transformIndexHtml(html: string) {
    return html.replace('</head>', `<meta name="banc-drapeaux" content="${drapeauxLeves.join(',')}"></head>`)
  },
}

export default defineConfig({
  root: racine,
  plugins: [leverLesDrapeaux, react()],
  resolve: {
    alias: [{ find: /^(?:\.\.\/)+lib\/supabase$|^\.\/supabase$/, replacement: path.join(ici, 'fauxSupabase.ts') }],
  },
  server: {
    host: '127.0.0.1',
    // 5199, sauf `BANC_PORT` : un second banc (une autre copie de travail) se sert à côté du premier.
    port: Number(process.env.BANC_PORT ?? 5199),
    strictPort: true,
    watch: { ignored: [sousLesCopiesDeTravail, '**/node_modules/**'] },
    // Une liste posée REMPLACE celle de Vite : la racine de l'espace de travail y revient, avec le dossier réel.
    ...(reel === null ? {} : { fs: { allow: [searchForWorkspaceRoot(racine), reel] } }),
  },
})
