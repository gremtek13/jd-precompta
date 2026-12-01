// Lance la répétition EN BASE (enBase.mts) sans `tsx`, qui n'est pas une dépendance : Vite, déjà installé, résout et transpile
// les modules de src/ comme Vitest le fait (la façon de outils/charge/lancer.mjs). Les arguments passent à l'outil. Mode
// d'emploi : l'en-tête de enBase.mts ; `--assujetti` lance celle du dossier assujetti à la TVA (assujettiEnBase.mts).
import { runnerImport } from 'vite'

const outil = process.argv.includes('--assujetti') ? './assujettiEnBase.mts' : './enBase.mts'
await runnerImport(new URL(outil, import.meta.url).pathname, { configFile: false, logLevel: 'error' })
