// Lance la répétition EN BASE (enBase.mts) sans `tsx`, qui n'est pas une dépendance : Vite, déjà installé, résout et transpile
// les modules de src/ comme Vitest le fait (la façon de outils/charge/lancer.mjs). Les arguments passent à l'outil. Mode
// d'emploi : l'en-tête de enBase.mts ; `--assujetti` lance celle du dossier assujetti à la TVA (assujettiEnBase.mts) ;
// `--lectures`, les lectures des écrans jouées par profil (lecturesParProfil.mts) ; `--deux-comptes`, les trois chemins d'un second
// compte au 512 propre que enBase.mts ne joue pas (deuxComptesEnBase.mts) ; `--fonctions`, la vraie source des Edge Functions
// jouée sur la réplique (fonctionsEnBase.mts) ; `--praticien`, le parcours du praticien sous la session de ses accès
// clients (praticienEnBase.mts) ; `--imports`, l'import d'un relevé par fichier, cas par cas, par le chemin de l'onglet Banque
// (importsEnBase.mts) ; `--revision`, les écritures libres et la révision des comptes sous la session de chaque compte
// (revisionEnBase.mts) ; `--facturation`, la facturation, l'écran contre la base, geste par geste (facturationEnBase.mts) ;
// `--deux-facteurs`, le second temps de la double authentification éprouvé sur une copie (deuxFacteursEnBase.mts) ;
// `--espace-client`, les domaines de l'espace client case par case, sur deux sociétés (espaceClientEnBase.mts) ;
// `--cotisations-et-biens`, l'étape 12k d'enBase.mts : les cotisations et le registre d'un BNC en trésorerie, la 2035 recalculée à
// la main (cotisationsEtBiensEnBase.mts), sous une horloge après le 31/12/2026 (faketime, la base et node) ;
// `--sauvegarde`, chaque dossier de la base sauvegardé, supprimé, restauré et comparé table par table (sauvegardeEnBase.mts) ;
// `--ereporting`, l'e-reporting d'un redevable, l'écran contre la base, sous libfaketime au 05/11/2027 (ereportingEnBase.mts) ;
// `--jour-j`, le document du jour J rejoué étape par étape (jourJEnBase.mts) ; `--bien-repris-et-deux-comptes`, le bien repris d'un
// praticien et deux comptes au 512 partagé dès 2025, de la reprise à la validation de 2026 (bienReprisEtDeuxComptesEnBase.mts) ;
// `--assurance-maladie`, les paiements NOEMIE, leur association au relevé, le facturé des bordereaux et les contrôles d'un
// praticien de santé, de l'import à la restauration, sous libfaketime en février 2027 (assuranceMaladieEnBase.mts).
// Toutes les passes d'un coup, chacune sur une copie neuve et sous l'horloge voulue : veille.sh (mode d'emploi en tête).
// `--lever=NOM[,NOM…]` lève, le temps de la passe, un drapeau baissé de src/lib/ (plus bas, « LES DRAPEAUX LEVÉS ») ;
// `--parcours=B4,…` ne joue que ces parcours de `--bien-repris-et-deux-comptes` (A, B, B2, B3, B4, D, E, F).
//
// Le client de la base (src/lib/supabase.ts, qui lève sans variables d'environnement) est remplacé, à la résolution, par le
// PostgREST de poche (postgrestDePoche.mts) : la sauvegarde et la restauration de l'application (lib/sauvegardeDonnees.ts)
// parlent alors à la réplique, sous le compte que l'outil branche.
import { pathToFileURL } from 'node:url'
import { runnerImport } from 'vite'

const outil = process.argv.includes('--assurance-maladie') ? './assuranceMaladieEnBase.mts'
  : process.argv.includes('--bien-repris-et-deux-comptes') ? './bienReprisEtDeuxComptesEnBase.mts'
  : process.argv.includes('--imports') ? './importsEnBase.mts'
  : process.argv.includes('--revision') ? './revisionEnBase.mts'
  : process.argv.includes('--facturation') ? './facturationEnBase.mts'
  : process.argv.includes('--deux-facteurs') ? './deuxFacteursEnBase.mts'
  : process.argv.includes('--espace-client') ? './espaceClientEnBase.mts'
  : process.argv.includes('--sauvegarde') ? './sauvegardeEnBase.mts'
  : process.argv.includes('--ereporting') ? './ereportingEnBase.mts'
  : process.argv.includes('--jour-j') ? './jourJEnBase.mts'
  : process.argv.includes('--lectures') ? './lecturesParProfil.mts'
  : process.argv.includes('--praticien') ? './praticienEnBase.mts'
  : process.argv.includes('--fonctions') ? './fonctionsEnBase.mts'
  : process.argv.includes('--assujetti') ? './assujettiEnBase.mts'
    : process.argv.includes('--deux-comptes') ? './deuxComptesEnBase.mts' : './enBase.mts'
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
// LE TRAVAILLEUR DE PDF.JS (25/12/2026, les gestes de janvier). Les écrans le nomment par `pdfjs-dist/build/pdf.worker.min.mjs?url` ;
// hors du navigateur, Vite rend une adresse de son serveur (`/@fs/…`) que pdf.js ne sait pas importer, et toute lecture d'un PDF
// (le refus d'un bordereau au dépôt, BOR6) rendait « illisible ». L'adresse du fichier lui-même, que Node importe.
const travailleurDePdfJs = {
  name: 'travailleur-de-pdfjs',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (source !== 'pdfjs-dist/build/pdf.worker.min.mjs?url') return null
    const r = await this.resolve('pdfjs-dist/build/pdf.worker.min.mjs', importer, { ...options, skipSelf: true })
    return r ? `\0travailleur-de-pdfjs:${r.id}` : null
  },
  load(id) {
    if (!id.startsWith('\0travailleur-de-pdfjs:')) return null
    return `export default ${JSON.stringify(pathToFileURL(id.slice('\0travailleur-de-pdfjs:'.length)).href)}`
  },
}
// LES DRAPEAUX LEVÉS POUR UNE PASSE (25/12/2026, la préparée n° 128 éprouvée dans une année) : `--lever=NOM[,NOM…]` lève, le temps de
// la passe, un drapeau BAISSÉ de src/lib/ (`export const NOM: boolean = false`, sa seule forme admise), comme le commit qui suivra le
// collage de sa migration le lèvera : la base de la réplique porte la préparée, l'application la lit. Un nom qui ne se trouve pas une
// fois et une seule dans les modules chargés fait sortir la passe en 2 : un drapeau renommé ne passe pas pour levé.
const leves = process.argv.filter((a) => a.startsWith('--lever=')).flatMap((a) => a.slice('--lever='.length).split(',')).filter(Boolean)
const trouves = new Map(leves.map((n) => [n, 0]))
const leverLesDrapeaux = {
  name: 'drapeaux-leves',
  enforce: 'pre',
  transform(code, id) {
    if (leves.length === 0 || !id.includes('/src/lib/')) return null
    let rendu = code
    for (const nom of leves) {
      const baisse = `export const ${nom}: boolean = false`
      if (!rendu.includes(baisse)) continue
      trouves.set(nom, trouves.get(nom) + rendu.split(baisse).length - 1)
      rendu = rendu.replaceAll(baisse, `export const ${nom}: boolean = true`)
    }
    return rendu === code ? null : rendu
  },
}
if (leves.length > 0) console.log(`Drapeaux levés pour la passe : ${leves.join(', ')}.`)
await runnerImport(new URL(outil, import.meta.url).pathname, { configFile: false, logLevel: 'error', plugins: [pocheAuLieuDuClient, travailleurDePdfJs, leverLesDrapeaux] })
const malLeves = [...trouves].filter(([, n]) => n !== 1)
if (malLeves.length > 0) {
  console.log(`Drapeaux à lever introuvables, ou trouvés plusieurs fois : ${malLeves.map(([n, k]) => `${n} (${k})`).join(', ')}.`)
  process.exitCode = 2
}
