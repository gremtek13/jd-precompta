// LES EXPORTS DE L'EXERCICE 2025 VALIDÉ DU DOSSIER DE DÉMONSTRATION, PAR LES FONCTIONS DE L'APPLICATION (relecture adverse du
// 02/12/2026, avant la rencontre de janvier 2027 avec un autre cabinet) — ce qu'un expert-comptable ouvre d'abord : le FEC
// (dix-huit champs, celui que l'onglet Écritures télécharge aujourd'hui ; vingt-deux, celui du drapeau CHAMPS_BNC_EXPORTES
// levé), l'export vers ACD (le FEC remis en forme, puis l'archive des justificatifs), la piste d'audit et le PDF de la 2035.
//
//     node outils/fec/lancer.mjs demonstration <adresse d'une réplique où la preuve a collé le script> <dossier de sortie>
//
// La réplique : une COPIE où `node outils/demonstration/lancer.mjs preuve …` a collé `demonstration.sql` (le dossier y reste,
// restauré). Lue sous `postgres` (aucune écriture). Le dossier de sortie, HORS du dépôt. Chaque fichier se juge ensuite par le
// contrôleur indépendant (`node outils/fec/controleur.mjs …`, son en-tête).
//
// Le chemin de chaque fichier est celui de l'écran, appel par appel (pages/dossier/EcrituresTab.tsx, ExportVersUnLogiciel.tsx,
// PaquetDArchiveBouton.tsx) : `numerotationValidee` puis `rendreLesBanquesAuFec` et `formaterFec` avec le lettrage ; pour ACD,
// `mettreEnFormePourAcd`, `justificatifsDeLExport` et `fabriquerLArchive` (le stockage ne porte aucun fichier du dossier de
// démonstration, DEMO-Q1 : chaque justificatif est servi ici par un faux stockage, un PDF minimal de quelques octets) ; la piste
// par `pisteAudit`, `citerLesPaiementsDansLaPiste` et `genererPisteAuditCsv` ; le PDF par `la2035DuPaquet` (le modèle lu dans
// public/formulaires, comme le navigateur le télécharge).

import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ANNEE, MODELE, OUVERTURE, PLAN } from '../../src/test/repetitionTiree'
import { formaterFec, nomFichierFec, numeroterFec, numerotationValidee, type ChampsBncDuFec, type NumerotationFec } from '../../src/lib/fec'
import { rendreLesBanquesAuFec, RENDU_DES_BANQUES_AU_FEC } from '../../src/lib/banquesAuFec'
import { lettrages } from '../../src/lib/lettrage'
import { ouvertureDeLExercice } from '../../src/lib/reportDesSoldes'
import { justificatifsDeLExport, mettreEnFormePourAcd, nomDeLArchive, REGLAGES_PROPOSES_ACD } from '../../src/lib/profilsDExport'
import { fabriquerLArchive } from '../../src/lib/exportVersUnLogicielLecture'
import { genererPisteAuditCsv, pisteAudit } from '../../src/lib/pisteAudit'
import { citationsDeLaPiste, citerLesPaiementsDansLaPiste, type LectureDesControles } from '../../src/lib/controlesAssuranceMaladie'
import { anneesDesRattachements, rattachements } from '../../src/lib/rattachement'
import { la2035DuPaquet } from '../../src/lib/paquetDArchive2035'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import type { FactureDuClient } from '../../src/lib/champsBncDuFec'
import { acquisitionsDesBiens } from '../../src/lib/amortissements'
import { DOSSIER, lireLeDossier, moteurs } from '../demonstration/commun.mts'

const [adresse, sortie] = process.argv.slice(2)
if (!adresse || !sortie) throw new Error('Usage : node outils/fec/lancer.mjs demonstration <adresse de la réplique> <dossier de sortie hors du dépôt>')
const base = new URL(adresse).pathname.replace(/^\//, '')
if (base === '' || base === 'postgres') throw new Error(`Base « ${base} » refusée : l'outil ne lit qu'une réplique.`)
const depot = resolve(new URL('../..', import.meta.url).pathname)
if (`${resolve(sortie)}/`.startsWith(`${depot}/`)) throw new Error('Le dossier de sortie est dans le dépôt : choisissez un dossier hors du dépôt.')
mkdirSync(sortie, { recursive: true })

const requete = (sql: string): string => {
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`Requête refusée : ${r.stderr}`)
  return r.stdout.trim()
}
const lu = lireLeDossier(requete, (t) => t)
const ex = lu.exercices.find((e) => e.annee === ANNEE)
if (!ex) throw new Error(`L'exercice ${ANNEE} n'est pas validé dans la réplique.`)
const m = moteurs(lu)
const siret = requete(`select coalesce(siret, '') from dossiers where id = '${DOSSIER}'`) || null
const nomDuFec = nomFichierFec(siret, ANNEE)

// ── L'onglet Écritures, l'exercice 2025 affiché ─────────────────────────────────────────────────────────────────────────
const anneeDe = (d: string) => Number(d.slice(0, 4))
const ecrituresFiltrees = lu.brouillon.filter((e) => anneeDe(e.date) === ANNEE)
const aNouveauxExercice = ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes, ANNEE)
const ventesDesExports = { ecritures: m.composition.ecritures, factures: lu.factures, encaissements: lu.encaissements }
const lettrage = lettrages(lu.brouillon, m.validees, [], MODELE, ventesDesExports)
const rendre = (n: NumerotationFec): NumerotationFec => {
  const r = rendreLesBanquesAuFec(n, RENDU_DES_BANQUES_AU_FEC, PLAN, m.banques)
  if ('refus' in r) throw new Error(r.refus)
  return r
}
const ecrire = (nom: string, contenu: string | Uint8Array) => { writeFileSync(join(sortie, nom), contenu); console.log(`${join(sortie, nom)} : ${contenu.length} ${typeof contenu === 'string' ? 'caractères' : 'octets'}`) }

// Le FEC à dix-huit champs : l'exercice validé relu des colonnes figées, le drapeau baissé (`choix` nul), comme aujourd'hui.
const numerotation18 = rendre(numerotationValidee(ecrituresFiltrees, aNouveauxExercice, ex.valide_le, null))
if (numerotation18.horsFec.length > 0) throw new Error(`${numerotation18.horsFec.length} écriture(s) de ${ANNEE} hors du FEC validé.`)
const fec18 = formaterFec(numerotation18, lettrage, MODELE.mode)
mkdirSync(join(sortie, '18-champs'), { recursive: true })
ecrire(`18-champs/${nomDuFec}`, fec18)

// Le FEC à vingt-deux champs : celui que le brouillon rendrait le drapeau levé (FEC22-Q1 « vides ») — l'exercice validé ne
// les a pas figés (le drapeau était baissé), et `numerotationValidee` ne les invente pas.
const facturesDuClient: FactureDuClient[] = lu.factures.map((f) => ({
  id: f.id, numero: f.numero, statut: f.statut, tiers_siret: f.tiers_siret, source_de_la_vente: f.source_de_la_vente, codeDuClient: null,
}))
const exportes: ChampsBncDuFec = {
  etat: 'exportes',
  entrees: {
    choix: { sansReglement: 'vides' }, paiements: m.paiements, registre: lu.encaissements, factures: facturesDuClient, cotisations: lu.cotisations, ventilations: [],
    acquisitions: acquisitionsDesBiens(lu.immobilisations, lu.natures, OUVERTURE), plan: PLAN,
  },
}
const brouillon22 = ecrituresFiltrees.map((e) => ({ ...e, statut: 'proposee' as const, valide_le: null, numero_ecriture: null }))
const numerotation22 = rendre(numeroterFec(brouillon22, m.validees, lu.categories, aNouveauxExercice, MODELE, lu.lignes, m.composition.ecritures,
  m.operationsDeCaisse, exportes, ECRITURES_LIBRES_ABSENTES))
if (numerotation22.horsFec.length > 0) console.log(`  le FEC à vingt-deux champs laisse ${numerotation22.horsFec.length} écriture(s) hors du fichier`)
mkdirSync(join(sortie, '22-champs-vides'), { recursive: true })
ecrire(`22-champs-vides/${nomDuFec}`, formaterFec(numerotation22, lettrage, MODELE.mode))

// Le FEC de l'exercice suivant, EN COURS (l'onglet Écritures, 2026 affiché) : ce qu'un visiteur exporterait d'un clic.
{
  const suivant = ANNEE + 1
  const ecritures = lu.brouillon.filter((e) => anneeDe(e.date) === suivant)
  const n = rendre(numeroterFec(ecritures, m.validees, lu.categories, ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes, suivant), MODELE, lu.lignes,
    m.composition.ecritures, m.operationsDeCaisse, { etat: 'non_exportes' }, ECRITURES_LIBRES_ABSENTES))
  mkdirSync(join(sortie, `en-cours-${suivant}`), { recursive: true })
  ecrire(`en-cours-${suivant}/${nomFichierFec(siret, suivant)}`, formaterFec(n, lettrage, MODELE.mode))
  console.log(`  ${suivant} : ${n.horsFec.length} écriture(s) hors du FEC (proposées, sans pièce validée…)`)
}

// ── L'export vers ACD (ExportVersUnLogiciel.tsx)─────────────────────────────────────────────────────────────────────────
const acd = mettreEnFormePourAcd(fec18, REGLAGES_PROPOSES_ACD)
if (!acd.ok) throw new Error(`L'export ACD se refuse : ${acd.refus.join(' ; ')}`)
const justificatifs = justificatifsDeLExport(DOSSIER, numerotation18, lu.pieces, acd.numeros)
console.log(`  ACD : ${acd.ecritures} écritures, ${acd.lignes} lignes ; ${justificatifs.aJoindre.length} justificatifs à joindre, ${justificatifs.ecartes.length} écartés, `
  + `${justificatifs.ecrituresSansJustificatif} écritures sans justificatif`)
for (const e of justificatifs.ecartes) console.log(`    écarté : ${e}`)
// Le faux stockage : un PDF minimal pour chaque objet demandé, et le modèle de la 2035 lu dans public/.
const PDF_MINIMAL = new TextEncoder().encode('%PDF-1.4\n%fictif\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const vraiFetch = globalThis.fetch
globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof entree === 'string' ? entree : entree instanceof URL ? entree.href : entree.url
  if (url.includes('/storage/v1/object/')) return new Response(PDF_MINIMAL, { status: 200, headers: { 'content-type': 'application/pdf' } })
  if (url.startsWith('/')) return new Response(readFileSync(join(depot, 'public', url)), { status: 200 })
  return vraiFetch(entree, init)
}) as typeof fetch
const archive = await fabriquerLArchive(DOSSIER, { nom: nomDuFec, octets: acd.octets }, justificatifs.aJoindre, new Date('2026-12-02T10:00:00Z'))
if (!archive.ok) throw new Error(archive.message)
mkdirSync(join(sortie, 'acd'), { recursive: true })
ecrire(`acd/${nomDuFec}`, acd.octets)
ecrire(`acd/${nomDeLArchive(nomDuFec)}`, archive.bilan.zip)
console.log(`  archive : ${archive.bilan.joints} justificatifs joints, ${archive.bilan.manquants.length} manquants`)

// ── La piste d'audit (EcrituresTab.tsx, `contenuDeLaPisteAudit`) ────────────────────────────────────────────────────────
const piecesExercice = m.validees.filter((p) => {
  const parts = rattachements(p, m.paiements.get(p.id) ?? [], MODELE.mode)
  return parts.some((r) => r.date === null) || anneesDesRattachements(parts).includes(ANNEE)
})
const paiementsAm = JSON.parse(requete(`select coalesce(json_agg(x), '[]') from paiements_assurance_maladie x where dossier_id = '${DOSSIER}'`))
const associationsAm = JSON.parse(requete(`select coalesce(json_agg(x), '[]') from paiements_assurance_maladie_mouvements x where dossier_id = '${DOSSIER}'`))
const luAm: LectureDesControles = {
  etat: 'lus', imports: { lignes: [], complete: true, motif: null },
  paiements: { lignes: paiementsAm, complete: true, motif: null }, associations: { lignes: associationsAm, complete: true, motif: null },
}
const citations = citationsDeLaPiste(true, true, luAm)
if (citations.etat === 'refusee') throw new Error(citations.motif)
const piste = genererPisteAuditCsv(citerLesPaiementsDansLaPiste(pisteAudit(ecrituresFiltrees, piecesExercice, lu.lignes, aNouveauxExercice, {
  ouverture: lu.aNouveaux[0]?.date ?? null, immobilisations: lu.immobilisations, factures: m.validees, vehicules: lu.vehicules,
  ventes: { ...ventesDesExports, exemplaires: [], transmissions: [], piecesCitees: AUCUNE_PIECE_CITEE },
  caisse: m.operationsDeCaisse, plan: PLAN, banques: m.banques, ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
}), ecrituresFiltrees, citations))
ecrire(`piste-audit-${ANNEE}.csv`, piste)

// ── Le PDF de la 2035 validée (PaquetDArchiveBouton.tsx) ─────────────────────────────────────────────────────────────────
const pdf = await la2035DuPaquet(ex.declaration, ANNEE)
if (pdf.etat !== 'rempli') throw new Error(`Le PDF de la 2035 ne se fait pas : ${pdf.motif}`)
ecrire(`2035-${ANNEE}.pdf`, pdf.octets)
console.log(`  PDF : ${pdf.casesNonPlacees.length} cases non placées${pdf.casesNonPlacees.length ? ` (${pdf.casesNonPlacees.join(', ')})` : ''} ; avertissement : ${pdf.avertissement ?? 'aucun'}`)

// ── Ce que le contrôleur confronte : la 2035 validée et le relevé du 31/12 ──────────────────────────────────────────────
const instantane = ex.declaration as { totalRecettes?: number; totalDepenses?: number; resultat?: number; formulaire?: unknown; cases?: Record<string, number> }
const fin = lu.controles.filter((k) => k.periode_fin === `${ANNEE}-12-31`).map((k) => k.solde_final)
writeFileSync(join(sortie, 'reference.json'), JSON.stringify({
  annee: ANNEE, banque: PLAN.banque, soldeReleve3112: fin, declaration: ex.declaration, instantaneResume: {
    totalRecettes: instantane.totalRecettes, totalDepenses: instantane.totalDepenses, resultat: instantane.resultat,
  },
}, null, 1))
console.log(`${join(sortie, 'reference.json')} : solde du relevé au 31/12/${ANNEE} ${fin.join(', ')}`)
