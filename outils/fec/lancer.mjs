// Lance les outils du FEC sans `tsx`, qui n'est pas une dépendance : Vite, déjà installé, résout et transpile les modules de
// src/ comme Vitest le fait (la façon de outils/charge/lancer.mjs). Les arguments passent à l'outil :
//
//     node outils/fec/lancer.mjs <dossier de sortie> <vides | date_de_l_ecriture>       le FEC fictif (fecFictif.mts)
//     node outils/fec/lancer.mjs demonstration <adresse d'une réplique> <dossier>        les exports de la démonstration
//     node outils/fec/lancer.mjs constats                                                 les constats du contre-calcul de la 2035
//
// Mode d'emploi : l'en-tête de chaque outil. Les modules de l'application lisent `import.meta.env` au chargement
// (src/lib/supabase.ts lève sans adresse) : on leur donne une adresse et une clé FACTICES — aucun outil d'ici n'appelle le réseau.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { runnerImport } from 'vite'

process.env.VITE_SUPABASE_URL ??= 'http://127.0.0.1:9'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??= 'sb_publishable_factice'
const OUTILS = { demonstration: './exportDemonstration.mts', constats: './constatsDuContreCalcul.mts' }
const outil = OUTILS[process.argv[2]] ?? './fecFictif.mts'
if (outil !== './fecFictif.mts') process.argv.splice(2, 1)
// pdf.js sous Node : sa version « legacy » et son worker, comme src/lib/remplir2035.test.ts les donne (le PDF de la 2035).
const requis = createRequire(import.meta.url)
const VIRTUEL = '\0worker-pdfjs'
const pdfjsSousNode = {
  name: 'pdfjs-sous-node',
  enforce: 'pre',
  resolveId: (id) => (id === 'pdfjs-dist/build/pdf.worker.min.mjs?url' ? VIRTUEL : undefined),
  load: (id) => (id === VIRTUEL ? `export default ${JSON.stringify(pathToFileURL(requis.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href)}` : undefined),
}
await runnerImport(new URL(outil, import.meta.url).pathname, {
  configFile: false, logLevel: 'error', plugins: [pdfjsSousNode],
  resolve: { alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }] },
})
