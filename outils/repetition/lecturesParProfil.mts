// LES LECTURES DES ÉCRANS, JOUÉES PAR PROFIL SUR LA RÉPLIQUE (12/12/2026) — les modules de lecture de src/lib (chaque `lire…`
// exporté d'un fichier `*Lecture*.ts`, appelé sur le dossier, et une liste écrite à la main pour ceux qui prennent plus d'un
// argument), branchés sur la réplique par le PostgREST de poche (postgrestDePoche.mts), joués sous cinq profils : le
// propriétaire (aucun rôle, la RLS ignorée : la référence), le chef du cabinet, un membre de l'équipe affecté au dossier, un
// client à toutes les cases, un client sans case. Les faux clients des tests ne connaissent ni les droits par colonne, ni la
// RLS, ni les colonnes réelles : ce banc les connaît. Il rend, par profil, chaque requête refusée (42501, 42703, PGRST…) et
// chaque requête qui rend ZÉRO ligne là où le propriétaire en lit (une RLS qui tait), sous la lecture qui l'a composée.
//
// Mode d'emploi, depuis la racine du dépôt, sur une réplique où la répétition en base a laissé son dossier (enBase.mts) et où
// les comptes des profils existent (identifiants en arguments) :
//
//     node outils/repetition/lancer.mjs --lectures postgresql://postgres@127.0.0.1:<port>/<base> \
//       --dossier=<uuid> --cabinet=<uuid> --chef=<uuid> --membre=<uuid> --client=<uuid> --client-nu=<uuid>
//
// Seules des fonctions `lire…` sont appelées, mais rien ne l'impose : le profil du propriétaire joue sans rôle, la RLS ignorée.
// Une réplique seulement, jamais une base qui compte. Ce qu'il ne joue pas : les crochets d'écran (`use…`), les lectures qui
// prennent une requête ou un autre identifiant que le dossier (sauf la liste écrite à la main), le stockage.
import { readdirSync } from 'node:fs'
import { brancherLaPoche, journal, supabase } from './postgrestDePoche.mts'

const argument = (nom: string) => {
  const v = process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3)
  if (!v) throw new Error(`lecturesParProfil : --${nom}= manque`)
  return v
}
const base = process.argv.find((a) => a.startsWith('postgresql://'))
if (!base || /\/postgres(\?|$)/.test(base)) throw new Error('lecturesParProfil : une réplique, jamais une base `postgres`')
const D = argument('dossier')
const C = argument('cabinet')
const PROFILS: { nom: string; compte: string | null }[] = [
  { nom: 'propriétaire', compte: null },
  { nom: 'chef', compte: argument('chef') },
  { nom: 'membre', compte: argument('membre') },
  { nom: 'client', compte: argument('client') },
  { nom: 'client-nu', compte: argument('client-nu') },
]

type Appel = { nom: string; jouer: (moi: string) => Promise<unknown> }

const LIB = new URL('../../src/lib/', import.meta.url).pathname
const modules: Record<string, Record<string, unknown>> = {}
for (const f of readdirSync(LIB).filter((n) => /Lecture.*\.ts$/.test(n) && !/\.test\.ts$/.test(n)).sort()) {
  try { modules[f] = await import(`${LIB}${f}`) as Record<string, unknown> } catch (e) { console.log(`IMPORT ${f} : ${(e as Error).message}`) }
}
for (const f of ['sauvegardeDonnees.ts', 'checklistLecture.ts', 'planComptable.ts']) modules[f] = await import(`${LIB}${f}`) as Record<string, unknown>

const fn = (fichier: string, nom: string) => modules[fichier]?.[nom] as ((...a: unknown[]) => Promise<unknown>) | undefined

const appels: Appel[] = []
// Chaque `lire…` à un argument : le dossier.
for (const [fichier, m] of Object.entries(modules)) {
  for (const [nom, v] of Object.entries(m)) {
    if (typeof v === 'function' && /^lire/.test(nom) && v.length === 1 && !['lireLePlanDuDossier', 'lireLeDroitCaisse'].includes(nom)) {
      appels.push({ nom: `${fichier.replace(/\.ts$/, '')}.${nom}(D)`, jouer: () => (v as (d: string) => Promise<unknown>)(D) })
    }
  }
}
// Ceux qui prennent plus : écrits à la main.
const A = (fichier: string, nom: string, ...args: unknown[]) => {
  const f = fn(fichier, nom)
  if (f) appels.push({ nom: `${fichier.replace(/\.ts$/, '')}.${nom}`, jouer: (moi) => f(...args.map((a) => (a === '§moi' ? moi : a))) })
  else console.log(`ABSENTE ${fichier}.${nom}`)
}
A('optionsDuCabinetLecture.ts', 'lireLesModulesDuCabinet', C)
A('naturesDeRecetteLecture.ts', 'lireLesNaturesDeRecette', D, true)
A('banqueClientLecture.ts', 'lireLesControlesDuClient', D, true)
A('caisseClientLecture.ts', 'lireLaCaisseDuClient', D, 2026, 2026)
A('echeancierClientLecture.ts', 'lireLEcheancier', D, true)
A('echeancierClientLecture.ts', 'lireLEcheancierDuClient', D, true)
A('tresorerieClientLecture.ts', 'lireLaTresorerie', D, true)
A('analyseClientLecture.ts', 'lireLAnalyse', D, { ventes: true, banque: true, caisse: true }, '2026-12-12', true)
A('journalDesExportsLecture.ts', 'lireLeJournalDesExports', D, 'acd', { debut: '2026-01-01', fin: '2026-12-31' })
A('categoriesCouvertesLecture.ts', 'lireLesCategoriesCouvertes', D, 2025)
A('notesDeFraisLecture.ts', 'lireMesNotesDeFrais', D, '§moi')
A('documentsEtDemandesLecture.ts', 'lireMesDemandes', D, '§moi')
A('achatsClientLecture.ts', 'lireMesAchats', D, '§moi')
A('reglagesDExportLecture.ts', 'lireLesReglagesDExport', D, 'acd')
A('dossiersOuvertsLecture.ts', 'lireLesAccesDuCompte', '§moi')
appels.push({
  nom: 'checklistLecture.lireLaChecklist (plan par plan_du_dossier)',
  jouer: async () => {
    const plan = await fn('planComptable.ts', 'lireLePlanDuDossier')!(supabase.rpc('plan_du_dossier', { p_dossier_id: D })) as { etat?: string; plan?: unknown }
    if (!plan || !('plan' in plan) || !plan.plan) return { plan }
    return fn('checklistLecture.ts', 'lireLaChecklist')!(D, true, plan.plan, null)
  },
})
appels.push({ nom: 'sauvegardeDonnees.exporterDossier', jouer: async () => { const s = await fn('sauvegardeDonnees.ts', 'exporterDossier')!(D) as Record<string, unknown>; return { cles: Object.keys(s) } } })

/** Une ligne qui dit la forme rendue : l'état et son motif, sinon le début du JSON. */
function resume(v: unknown): string {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    const motif = o.motif ?? o.erreur ?? o.raison
    if ('etat' in o) return `etat=${String(o.etat)}${motif ? ` — ${String(motif)}` : ''}`
    if ('complete' in o && o.complete === false) return `partielle — ${String(motif)}`
    if ('ok' in o && o.ok === false) return `refus — ${String(motif)}`
  }
  const j = JSON.stringify(v) ?? String(v)
  return j.length > 160 ? `${j.slice(0, 160)}…` : j
}

const parProfil = new Map<string, Map<string, { resultat: string; requetes: typeof journal }>>()
for (const p of PROFILS) {
  brancherLaPoche(base, p.compte)
  const rendus = new Map<string, { resultat: string; requetes: typeof journal }>()
  for (const a of appels) {
    const depuis = journal.length
    let resultat: string
    try { resultat = resume(await a.jouer(p.compte ?? '00000000-0000-0000-0000-000000000000')) } catch (e) { resultat = `LÈVE ${(e as Error).message.slice(0, 200)}` }
    rendus.set(a.nom, { resultat, requetes: journal.slice(depuis) })
  }
  parProfil.set(p.nom, rendus)
}

const reference = parProfil.get('propriétaire')!
console.log(`${appels.length} lectures, ${PROFILS.length} profils`)
for (const a of appels) {
  const ref = reference.get(a.nom)!
  const lignesDeRef = new Map(ref.requetes.filter((r) => r.code === null).map((r) => [r.sql, r.lignes]))
  const notes: string[] = []
  for (const p of PROFILS) {
    const r = parProfil.get(p.nom)!.get(a.nom)!
    const refus = r.requetes.filter((q) => q.code !== null).map((q) => `${q.cible} ${q.code} ${q.message}`)
    const tues = r.requetes.filter((q) => q.code === null && q.lignes === 0 && (lignesDeRef.get(q.sql) ?? 0) > 0).map((q) => `${q.cible} 0 ligne (propriétaire ${lignesDeRef.get(q.sql)})`)
    notes.push(`  ${p.nom.padEnd(13)} ${r.resultat.slice(0, 150)}${refus.length ? `\n      REFUS ${[...new Set(refus)].join(' | ').slice(0, 600)}` : ''}${tues.length ? `\n      TAIT ${[...new Set(tues)].join(' | ').slice(0, 400)}` : ''}`)
  }
  console.log(`\n${a.nom} (${ref.requetes.length} requêtes)\n${notes.join('\n')}`)
}
