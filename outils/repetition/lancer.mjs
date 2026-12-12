// Lance la répétition EN BASE (enBase.mts) sans `tsx`, qui n'est pas une dépendance : Vite, déjà installé, résout et transpile
// les modules de src/ comme Vitest le fait (la façon de outils/charge/lancer.mjs). Les arguments passent à l'outil. Mode
// d'emploi : l'en-tête de enBase.mts ; `--assujetti` lance celle du dossier assujetti à la TVA (assujettiEnBase.mts) ;
// `--lectures`, les lectures des écrans jouées par profil (lecturesParProfil.mts).
//
// Le client de la base (src/lib/supabase.ts, qui lève sans variables d'environnement) est remplacé, à la résolution, par le
// PostgREST de poche (postgrestDePoche.mts) : la sauvegarde et la restauration de l'application (lib/sauvegardeDonnees.ts)
// parlent alors à la réplique, sous le compte que l'outil branche.
import { runnerImport } from 'vite'

const outil = process.argv.includes('--lectures') ? './lecturesParProfil.mts'
  : process.argv.includes('--assujetti') ? './assujettiEnBase.mts' : './enBase.mts'
const client = new URL('../../src/lib/supabase.ts', import.meta.url).pathname
const poche = new URL('./postgrestDePoche.mts', import.meta.url).pathname
const pocheAuLieuDuClient = {
  name: 'postgrest-de-poche',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!/supabase(\.ts)?$/.test(source)) return null
    const r = await this.resolve(source, importer, { ...options, skipSelf: true })
    return r?.id === client ? poche : null
  },
}
await runnerImport(new URL(outil, import.meta.url).pathname, { configFile: false, logLevel: 'error', plugins: [pocheAuLieuDuClient] })
