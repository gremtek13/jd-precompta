// L'IMPORT D'UN RELEVÉ PAR FICHIER, JOUÉ EN BASE (25/12/2026, la suite de 12r et 12o de enBase.mts) — le cœur du premier dossier
// réel de janvier (un praticien BNC, son relevé importé par fichier), écrit dans une RÉPLIQUE par le chemin EXACT de l'onglet
// Banque : chaque fichier FICTIF lu par `lireLeReleveCommeLOnglet` (fichiersDuPraticien.mts, la suite de BanqueTab.tsx, `handleFile`
// puis `handleImport`), le recouvrement que l'écran fait confirmer (`recouvrements`), puis, sous un chef de cabinet jetable, par le
// PostgREST de poche, l'insertion des lignes en UN lot, le contrôle (`enregistrerControleReleve`, l'upsert sur le nom du fichier),
// la fin d'identifiant d'un OFX (`finAPoser`) — puis ce que la base porte, relu en superutilisateur : les lignes du fichier, leur
// statut et leur date de valeur, le contrôle et sa convention, `couverture_du_releve`, et ce que l'écran dit ne plus tenir
// (`relevesQuiNeTiennentPlus`). Neuf groupes :
//
//   (1) un CSV de chaque forme des exports des banques que src/lib/importReleveBanques.test.ts connaît (ses fichiers, dans leur
//       encodage), et le relevé du Crédit Mutuel remis en UTF-16 ; chacun dans un dossier neuf ;
//   (2) un CSV qui recouvre un mois déjà importé (la confirmation, le dédoublonnage par multiplicité), puis le même mois en OFX
//       après le CSV (les jumeaux probables écartés, les possibles importés) ; deux relevés de mois différents sous le MÊME nom ;
//   (3) un QIF ; un OFX dont `DTSERVER` ne prouve pas le jour clos ; trois OFX refusés (deux comptes, une carte, une autre devise) ;
//   (4) la date de valeur gardée, écartée et comptée ; une opération datée après le jour de Paris ;
//   (5) la convention du solde : le fichier qui la prouve, l'enchaînement, la question au cabinet (ses deux réponses) ; le solde saisi
//       d'un OFX qui ne boucle pas ; « Je n'ai pas ce solde » ;
//   (6) deux comptes : aucun par défaut, un OFX confronté à la fin de son identifiant, un fichier importé sous le mauvais compte, et
//       ce qui s'en retire — la préparée n° 128 en base, « Retirer cet import » puis le même fichier sous le bon compte (IMPORT-COMPTE-Q1) ;
//       une date hors de la période d'un compte ;
//   (7) une règle « Toujours ignorer » et une règle d'affectation au moment d'un import ;
//   (8) un relevé dans un exercice VALIDÉ, à cheval sur le 31/12, puis le mois de janvier suivant ;
//   (9) un import de 3 000 lignes (la durée, le lot unique, le tout ou rien quand la base refuse une ligne au milieu).
//
// Chaque cas rend un verdict, « juste » ou « DÉFAUT » ; chaque verdict s'appuie sur une lecture de la base qui peut le contredire.
// Mode d'emploi, depuis la racine du dépôt (le lanceur de enBase.mts) :
//
//     node outils/repetition/lancer.mjs --imports postgresql://postgres@127.0.0.1:<port>/<base>
//
// Sous l'horloge réelle (le jour de Paris décide de ce qui est « à venir ») ; l'outil REFUSE une base nommée `postgres`. Le récit :
// HISTORIQUE.md, 25/12/2026, « L'IMPORT D'UN RELEVÉ JOUÉ EN BASE ».

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import type { ControleReleveBancaire, LigneBancaire, RegleAffectationBancaire, Categorie } from '../../src/lib/types'
import { aujourdHuiAParis } from '../../src/lib/format'
import { enregistrerControleReleve } from '../../src/lib/controlesReleves'
import { recouvrements } from '../../src/lib/importReleve'
import { phraseDesRelevesControlesAtteints, relevesControlesAtteints } from '../../src/lib/importDansUnMoisCouvert'
import { relevesQuiNeTiennentPlus } from '../../src/lib/relevesQuiNeTiennentPlus'
import { planAffectationParRegles } from '../../src/lib/reglesAffectation'
import { AUCUN_HORS_DES_LOTS } from '../../src/lib/mouvementsDesVentes'
import type { RegleDeSens } from '../../src/lib/sensDesReglesIgnorees'
import type { ReponseDeLaConvention } from '../../src/lib/couvertureRelue'
import type { ReponseDeLOuverture } from '../../src/lib/controleDeLOfxParLEnchainement'
import { retirerLeMouvement } from '../../src/lib/remedeDuReleveLecture'
import { jugerLeRetrait, REFUS_DU_RETRAIT } from '../../src/lib/retraitDUnImport'
import { lireLesCitationsDuRetrait, retirerLImportDuReleve } from '../../src/lib/retraitDUnImportLecture'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { csvCaisseEpargne, enWindows1252, lireLeReleveCommeLOnglet, ofxSgml, type OperationDuFichier, type ReleveLu } from './fichiersDuPraticien.mts'

// ── Les arguments, la base ───────────────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@127.0.0.1:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
let compteur = 0
const nouvelId = (genre: number) => `${RUN}-0000-4000-8${String(genre).padStart(3, '0')}-${String(++compteur).padStart(12, '0')}`
const AUJOURDHUI = aujourdHuiAParis()

function psql(script: string) {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)
/** Un geste sous le chef du cabinet (impersonation, comme supabase/essais/) : nul quand il passe, sinon « code message ». */
function sousLeChef(sql: string): string | null {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: CHEF, role: 'authenticated' }))}, false);\n${sql}`)
  return r.code === 0 ? null : r.erreurs.trim().split('\n')[0]
}

// ── Le compte rendu : un verdict par cas ──────────────────────────────────────────────────────────────────────────────
const verdicts: { cas: string; verdict: string; preuve: string }[] = []
function verdict(cas: string, ok: boolean, preuve: string, sinon: string) {
  verdicts.push({ cas, verdict: ok ? 'juste' : `DÉFAUT : ${sinon}`, preuve })
  console.log(`  ${ok ? '✓' : '✗ DÉFAUT'} ${cas} — ${ok ? preuve : sinon}${ok ? '' : ` (${preuve})`}`)
}
const centimes = (n: number | string) => Math.round(Number(n) * 100)

// ── Le cabinet jetable, ses dossiers ──────────────────────────────────────────────────────────────────────────────────
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid');
insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet des imports ${RUN}');
insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true;`)
/** Un dossier neuf, sous le chef, et son compte principal (sans date d'ouverture, comme la base le crée au premier import). */
function dossier(nom: string, compte: { ouvertLe?: string } = {}): { d: string; principal: string } {
  const d = nouvelId(0)
  const principal = nouvelId(9)
  const refus = sousLeChef(`insert into dossiers (id, nom, code_naf, libelle_naf, cabinet_id) values ('${d}', ${lit(`${nom} ${RUN} ${compteur}`)}, '86.90E', 'Activités des professionnels de la rééducation', '${CABINET}');
insert into comptes_bancaires (id, dossier_id, libelle, principal, ouvert_le) values ('${principal}', '${d}', 'Compte courant', true, ${lit(compte.ouvertLe ?? null)});`)
  if (refus) throw new Error(`le dossier ${nom} : ${refus}`)
  return { d, principal }
}

// ── La lecture d'un dossier, en entier, comme l'onglet Banque ─────────────────────────────────────────────────────────
interface CompteLu { id: string; dossier_id: string; libelle: string; principal: boolean; compte: string | null; compte_propre_depuis: string | null; ouvert_le: string | null; clos_le: string | null; fin_d_identifiant: string | null }
interface Lu { lignes: LigneBancaire[]; controles: ControleReleveBancaire[]; comptes: CompteLu[]; ignorees: RegleDeSens[]; regles: RegleAffectationBancaire[]; frontiere: string | null }
function lire(d: string): Lu {
  const t = (table: string, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where dossier_id = '${d}')`
  const o = JSON.parse(requete(`select json_build_object(${[t('lignes_bancaires', 'date, id'), t('controles_releves_bancaires'), t('comptes_bancaires'),
    t('regles_bancaires_ignorees'), t('regles_affectation_bancaire')].join(', ')}, 'frontiere', frontiere_validation('${d}'))`)) as Record<string, unknown>
  return {
    lignes: (o.lignes_bancaires as LigneBancaire[]).map((l) => ({ ...l, montant: Number(l.montant) })),
    controles: (o.controles_releves_bancaires as ControleReleveBancaire[]).map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements), ecart: Number(k.ecart) })),
    comptes: o.comptes_bancaires as CompteLu[], ignorees: o.regles_bancaires_ignorees as RegleDeSens[], regles: o.regles_affectation_bancaire as RegleAffectationBancaire[],
    frontiere: (o.frontiere as string | null) ?? null,
  }
}
const couverture = (d: string): string[] => {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: CHEF, role: 'authenticated' }))}, false);\nselect couverture_du_releve('${d}');`)
  if (r.code !== 0) return [`REFUS ${r.erreurs.trim()}`]
  return r.sortie.trim().split('\n').at(-1)!.replace(/[{}]/g, '').split(',').filter(Boolean)
}
const sig = (o: { date: string; libelle: string; montant: number | string }) => `${o.date}|${o.libelle}|${Number(o.montant).toFixed(2)}`

// ── Un import, comme le bouton « Importer » ──────────────────────────────────────────────────────────────────────────
interface Options {
  choisi?: string | null
  reponseOuverture?: ReponseDeLOuverture | null
  reponseConvention?: ReponseDeLaConvention | null
  jumeauxChanges?: ReadonlySet<number>
  /** Le cabinet confirme le recouvrement et l'avis d'un relevé contrôlé atteint (les fenêtres de l'écran) : vrai d'emblée. */
  confirme?: boolean
}
interface Issue {
  lecture: ReleveLu
  /** Le texte de la confirmation du recouvrement, s'il y en a une. */
  recouvre: string[]
  /** IMPORT-TARDIF-Q1 (A) : l'avis des opérations qui tombent dans les jours d'un relevé contrôlé qui tient (la confirmation de l'écran). */
  dansUnReleveControle: string | null
  /** L'erreur de l'insertion des lignes (code message), ou du contrôle. */
  erreurLignes: string | null; erreurControle: string | null
  /** Ce que la base porte du fichier, après. */
  lignes: LigneBancaire[]; controle: ControleReleveBancaire | undefined; controles: number
  /** Ce que l'import a changé au dossier : lignes et contrôles, avant et après. */
  avant: { lignes: number; controles: number }; apres: { lignes: number; controles: number }
  neTiennentPlus: string[] | null
  couverture: string[]
  duree: number
}
async function importer(d: string, nom: string, octets: Uint8Array, o: Options = {}): Promise<Issue> {
  const lu = lire(d)
  const lecture = lireLeReleveCommeLOnglet(octets, {
    dossierId: d, nom, lignes: lu.lignes, controles: lu.controles, comptes: { etat: 'lus', comptes: lu.comptes as never }, choisi: o.choisi ?? null,
    regles: lu.ignorees, frontiere: lu.frontiere, aujourdhui: AUJOURDHUI, reponseOuverture: o.reponseOuverture ?? null,
    jumeauxChanges: o.jumeauxChanges, reponseConvention: o.reponseConvention ?? null,
  })
  let erreurLignes: string | null = null
  let erreurControle: string | null = null
  let recouvre: string[] = []
  let dansUnReleveControle: string | null = null
  const debut = Date.now()
  if (lecture.refus === null) {
    const duCompte = lecture.compteEcrit === null ? lu.lignes : lu.lignes.filter((l) => l.compte_bancaire_id === lecture.compteEcrit)
    recouvre = recouvrements(lecture.aInserer.map((l) => l.date), duCompte).map((r) => `« ${r.source} » ${r.mouvements} mvt ${r.du} → ${r.au}`)
    const controlesDuCompte = lecture.compteEcrit === null ? lu.controles : lu.controles.filter((k) => k.compte_bancaire_id === lecture.compteEcrit)
    dansUnReleveControle = phraseDesRelevesControlesAtteints(relevesControlesAtteints(lecture.aInserer.map((l) => l.date), controlesDuCompte, duCompte, nom))
    if ((recouvre.length === 0 && dansUnReleveControle === null) || o.confirme !== false) {
      brancherLaPoche(adresse!, CHEF)
      const { error } = await poche.from('lignes_bancaires').insert(lecture.aInserer)
      if (error) erreurLignes = `${error.code} ${error.message}`
      else {
        if (lecture.controle !== null) erreurControle = await enregistrerControleReleve(d, nom, lecture.controle, lecture.compteEcrit, lecture.conventionGardee)
        if (lecture.finAPoser !== null && lecture.compteEcrit !== null) {
          await poche.from('comptes_bancaires').update({ fin_d_identifiant: lecture.finAPoser }).eq('id', lecture.compteEcrit).is('fin_d_identifiant', null).select('id').maybeSingle()
        }
      }
    }
  }
  const duree = Date.now() - debut
  const apres = lire(d)
  const parCompte = new Map<string, { lignes: LigneBancaire[]; controles: ControleReleveBancaire[] }>()
  for (const c of apres.comptes) parCompte.set(c.id, { lignes: apres.lignes.filter((l) => l.compte_bancaire_id === c.id), controles: apres.controles.filter((k) => k.compte_bancaire_id === c.id) })
  const dits = relevesQuiNeTiennentPlus([...parCompte.values()].map((p) => ({ nom: null, lignes: p.lignes, controles: p.controles })))
  return {
    lecture, recouvre, dansUnReleveControle, erreurLignes, erreurControle, duree,
    avant: { lignes: lu.lignes.length, controles: lu.controles.length }, apres: { lignes: apres.lignes.length, controles: apres.controles.length },
    lignes: apres.lignes.filter((l) => l.source_fichier === nom), controle: apres.controles.find((k) => k.source_fichier === nom), controles: apres.controles.length,
    neTiennentPlus: dits === null ? null : dits.map((r) => r.controle.source_fichier ?? r.controle.id), couverture: couverture(d),
  }
}

/** Les verdicts communs d'un import accepté : la base a reçu ce que l'écran annonçait (lignes, statuts, dates de valeur), le contrôle
 *  qu'il a calculé, et ce contrôle boucle sur les lignes en base ; un import refusé n'a rien écrit. */
function verdictsCommuns(cas: string, i: Issue, attendu: { refus?: RegExp; entrent?: number; coherent?: boolean | null; convention?: string | null; tiennent?: boolean } = {}) {
  const l = i.lecture
  if (l.refus !== null) {
    console.log(`  ${cas} : l’écran retient l’import — « ${l.refus.slice(0, 260)} »`)
    verdict(`${cas} (refus avant le clic)`, attendu.refus !== undefined && attendu.refus.test(l.refus) && i.avant.lignes === i.apres.lignes && i.avant.controles === i.apres.controles,
      `écran : « ${l.refus.slice(0, 120)} » ; base : ${i.apres.lignes - i.avant.lignes} ligne(s) et ${i.apres.controles - i.avant.controles} contrôle(s) de plus`, attendu.refus ? 'refus autre qu’attendu, ou la base a reçu quelque chose' : 'refus inattendu')
    return
  }
  if (attendu.refus) { verdict(cas, false, `écran : ${l.aInserer.length} à importer`, `l’écran importe, un refus était attendu (${attendu.refus})`); return }
  console.log(`  ${cas} : ${l.format}, ${l.aInserer.length} à importer, ${l.doublons} double(s), ${l.jumeaux.length} jumeau(x) dont ${l.jumeauxRetenus} retenu(s), ${l.figees} d’un exercice validé ; `
    + `contrôle ${l.controle ? `${l.controle.dateInitiale} → ${l.controle.dateFinale} ${l.controle.coherent ? 'cohérent' : `écart ${l.controle.ecart}`} (${l.conventionGardee ?? 'sans convention'})` : 'aucun'}`
    + `${l.phraseEcartees ? ` ; ${l.phraseEcartees.slice(0, 160)}` : ''}${i.recouvre.length ? ` ; RECOUVRE ${i.recouvre.join(' ; ')}` : ''}${i.dansUnReleveControle ? ' ; DANS UN RELEVÉ CONTRÔLÉ' : ''} ; ${i.duree} ms`)
  if (i.erreurLignes) { verdict(cas, false, `insertion : ${i.erreurLignes}`, `la base refuse les lignes que l’écran envoie (${i.erreurLignes})`); return }
  const recues = i.lignes.map((x) => `${sig(x)}|${x.statut}|${x.date_valeur ?? ''}`).sort()
  const annoncees = l.aInserer.map((x) => `${sig(x)}|${x.statut}|${x.date_valeur ?? ''}`).sort()
  // Les lignes du fichier déjà en base (un fichier repris sous le même nom) ne sont pas de cet import.
  const nouvelles = recues.length >= annoncees.length
  verdict(`${cas} : les lignes`, nouvelles && annoncees.every((a) => recues.includes(a)) && (attendu.entrent === undefined || l.aInserer.length === attendu.entrent),
    `base ${recues.length} ligne(s) du fichier, écran ${annoncees.length}${attendu.entrent === undefined ? '' : `, attendu ${attendu.entrent}`}`, 'la base ne porte pas ce que l’écran annonçait')
  const k = i.controle
  if (l.controle === null) verdict(`${cas} : le contrôle`, k === undefined && (attendu.coherent ?? null) === null, `aucun contrôle calculé ; en base ${k ? 'UN' : 'aucun'}`, 'contrôle inattendu')
  else {
    const egal = k !== undefined && centimes(k.solde_initial) === centimes(l.controle.soldeInitial) && centimes(k.solde_final) === centimes(l.controle.soldeFinal)
      && k.periode_debut === l.controle.dateInitiale && k.periode_fin === l.controle.dateFinale && k.coherent === l.controle.coherent
      && (k.convention_du_solde ?? null) === (l.conventionGardee ?? null)
    // L'arithmétique, relue en base : le solde initial et la somme gardée font le solde final, si le contrôle se dit cohérent.
    const boucle = k !== undefined && (centimes(k.solde_initial) + centimes(k.somme_mouvements) === centimes(k.solde_final)) === k.coherent
    verdict(`${cas} : le contrôle`, egal && boucle && i.erreurControle === null && (attendu.coherent === undefined || attendu.coherent === k!.coherent)
      && (attendu.convention === undefined || attendu.convention === (k!.convention_du_solde ?? null)),
      `en base ${k ? `${k.periode_debut} → ${k.periode_fin}, ${k.coherent ? 'cohérent' : 'incohérent'}, ${k.convention_du_solde ?? 'sans convention'}` : 'AUCUN'}${i.erreurControle ? `, refusé : ${i.erreurControle}` : ''}`,
      'le contrôle en base n’est pas celui que l’écran a calculé, ou ne boucle pas comme il le dit')
  }
  const tient = i.neTiennentPlus !== null && i.neTiennentPlus.length === 0
  verdict(`${cas} : tout tient`, tient === (attendu.tiennent ?? true), `ne tiennent plus : ${i.neTiennentPlus === null ? 'muet' : i.neTiennentPlus.join(', ') || 'aucun'} ; couverture ${i.couverture.join(', ') || '—'}`, 'l’écran dit un relevé qui ne tient plus')
}

const texteDuDepot = (nom: string) => readFileSync(new URL(`../../src/lib/relevesDesBanques/${nom}`, import.meta.url), 'utf8')
type Encodage = 'windows-1252' | 'iso-8859-15' | 'utf-8' | 'utf-8-bom' | 'utf-16le'
/** Les octets d'un jeu d'essai dans l'encodage de sa banque (la fonction `octets` de importReleveBanques.test.ts). */
function octets(nom: string, encodage: Encodage): Uint8Array {
  const texte = texteDuDepot(nom)
  if (encodage === 'utf-8') return new TextEncoder().encode(texte)
  if (encodage === 'utf-8-bom') return new TextEncoder().encode(`\ufeff${texte}`)
  if (encodage === 'utf-16le') {
    const o = new Uint8Array(2 + texte.length * 2)
    o.set([0xff, 0xfe])
    for (let i = 0; i < texte.length; i++) o.set([texte.charCodeAt(i) & 0xff, texte.charCodeAt(i) >> 8], 2 + 2 * i)
    return o
  }
  return Uint8Array.from([...texte].map((c) => (c === '€' ? (encodage === 'windows-1252' ? 0x80 : 0xa4) : c.charCodeAt(0))))
}

console.log(`Base « ${nomDeLaBase} », exécution ${RUN}, jour de Paris ${AUJOURDHUI}.`)

// ══ 1. LES EXPORTS DES BANQUES ═══════════════════════════════════════════════════════════════════════════════════════
console.log('\n1. Un CSV de chaque forme des exports des banques')
// Le fichier de la Caisse d’Épargne 2024 porte trois opérations du 28/12/2026 au 02/01/2027 : avant le 28/12/2026, toutes
// sont à venir et l’écran les écarte (« rien n’entre ») ; à partir de ce jour, elles entrent. L’attendu suit le jour de
// Paris, pour que l’outil se rejoue la veille du premier dossier réel (mi-janvier 2027) sans faux défaut.
const CAISSE_EPARGNE_2024: { refus?: RegExp } = AUJOURDHUI < '2026-12-28' ? { refus: /rien n’entre/ } : {}
const FORMES: [string, Encodage, { refus?: RegExp; coherent?: boolean | null; reponseConvention?: ReponseDeLaConvention }][] = [
  ['banque-populaire.csv', 'windows-1252', {}], ['bnp-paribas.csv', 'windows-1252', {}], ['bnp-professionnel.csv', 'iso-8859-15', {}],
  ['boursobank.csv', 'utf-8', {}], ['boursorama-tabulations.csv', 'windows-1252', {}], ['caisse-epargne-2020.csv', 'windows-1252', { reponseConvention: 'matin' }],
  ['caisse-epargne-2024.csv', 'windows-1252', CAISSE_EPARGNE_2024], ['cic-virgule.csv', 'windows-1252', {}], ['cmso-tabulations.csv', 'iso-8859-15', {}],
  ['credit-agricole-2020.csv', 'iso-8859-15', {}], ['credit-agricole-date-valeur.csv', 'windows-1252', {}],
  ['credit-agricole-deux-comptes.csv', 'windows-1252', { refus: /comptes?|en-tête/i }], ['credit-mutuel.csv', 'utf-8-bom', {}], ['credit-mutuel.csv', 'utf-16le', {}],
  ['fortuneo.csv', 'iso-8859-15', {}], ['la-banque-postale-tabulations.csv', 'windows-1252', {}], ['la-banque-postale.csv', 'windows-1252', {}],
  ['lcl.csv', 'windows-1252', { reponseConvention: 'veille_au_soir' }], ['qonto.csv', 'utf-8', {}], ['societe-generale-2020.csv', 'windows-1252', {}],
  ['societe-generale-dollars.csv', 'utf-8', { refus: /devise|USD|euro/i }], ['societe-generale-sans-guillemets.csv', 'windows-1252', {}],
  ['solde-courant-decroissant.csv', 'windows-1252', {}], ['solde-courant-rompu.csv', 'utf-8', {}], ['solde-courant-solde-precedent.csv', 'windows-1252', { reponseConvention: 'veille_au_soir' }],
]
for (const [fichier, encodage, attendu] of FORMES) {
  const { d } = dossier(`Banque ${fichier}`)
  const i = await importer(d, fichier, octets(fichier, encodage), { reponseConvention: attendu.reponseConvention ?? null })
  verdictsCommuns(`1. ${fichier} (${encodage})${attendu.reponseConvention ? ` (la convention répondue « ${attendu.reponseConvention} »)` : ''}`, i, attendu)
}

// ══ 2. LE RECOUVREMENT, LE MÊME MOIS SOUS DEUX FORMATS, LE MÊME NOM ═══════════════════════════════════════════════════
console.log('\n2. Le recouvrement d’un mois déjà importé, puis le même mois en OFX après le CSV')
{
  const { d } = dossier('Recouvrement')
  const nov: OperationDuFichier[] = [
    { date: '2026-11-01', libelle: 'VIR SEPA CPAM DES HAUTS DE SEINE REMBOURSEMENTS SOINS', montant: 812.4 },
    { date: '2026-11-07', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-11-07', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-11-15', libelle: 'PRLV SEPA URSSAF ILE DE FRANCE COTISATIONS', montant: -310 },
    { date: '2026-11-20', libelle: 'FRAIS TENUE DE COMPTE', montant: -6.5 },
  ]
  const somme = (ops: readonly OperationDuFichier[]) => ops.reduce((t, x) => t + centimes(x.montant), 0)
  const i1 = await importer(d, 'releve-2026-11.csv', csvCaisseEpargne({ du: '2026-11-01', au: '2026-11-30', soldeDebut: 1000, soldeFin: (100000 + somme(nov)) / 100, operations: nov }))
  verdictsCommuns('2a. novembre en CSV', i1, { entrent: 5, coherent: true, convention: 'matin' })
  // Du 15/11 au 15/12 : trois passages à la pharmacie le 07/11 au lieu de deux — un seul entre, par multiplicité.
  const chevauche: OperationDuFichier[] = [
    { date: '2026-11-07', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-11-07', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-11-07', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-11-15', libelle: 'PRLV SEPA URSSAF ILE DE FRANCE COTISATIONS', montant: -310 },
    { date: '2026-11-20', libelle: 'FRAIS TENUE DE COMPTE', montant: -6.5 },
    { date: '2026-12-02', libelle: 'VIR SEPA CPAM DES HAUTS DE SEINE REMBOURSEMENTS SOINS', montant: 640.1 },
    { date: '2026-12-09', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-12-09', libelle: 'CB PHARMACIE CENTRALE', montant: -12.5 },
    { date: '2026-12-11', libelle: 'PRLV SEPA LOGICIEL TELETRANSMISSION ABONNEMENT MENSUEL', montant: -39.9 },
  ]
  const solde1514 = 100000 + centimes(812.4)
  const solde1215 = solde1514 + somme(chevauche)
  const i2r = await importer(d, 'releve-2026-11-15-au-12-15.csv', csvCaisseEpargne({ du: '2026-11-07', au: '2026-12-15', soldeDebut: solde1514 / 100, soldeFin: solde1215 / 100, operations: chevauche }), { confirme: false })
  verdict('2b. le recouvrement se confirme avant d’écrire', i2r.recouvre.length === 1 && i2r.lignes.length === 0, `confirmation : ${i2r.recouvre.join(' ; ') || 'AUCUNE'} ; refusée, la base porte ${i2r.lignes.length} ligne(s)`, 'pas de confirmation, ou une écriture sans elle')
  const i2 = await importer(d, 'releve-2026-11-15-au-12-15.csv', csvCaisseEpargne({ du: '2026-11-07', au: '2026-12-15', soldeDebut: solde1514 / 100, soldeFin: solde1215 / 100, operations: chevauche }))
  // Le fichier qui recouvre porte trois passages le 07/11, novembre deux : le relevé de novembre ne tient plus, l'écran le dit et la base
  // retire novembre de la couverture.
  verdictsCommuns('2b. le CSV qui recouvre novembre, confirmé', i2, { entrent: 5, coherent: true, tiennent: false })
  verdict('2b. novembre ne tient plus, des deux côtés', JSON.stringify(i2.neTiennentPlus) === JSON.stringify(['releve-2026-11.csv']) && !i2.couverture.includes('2026-11-01'), `écran : ${i2.neTiennentPlus?.join(', ')} ; couverture en base ${i2.couverture.join(', ')}`, 'l’écran et la base ne disent pas la même chose')
  verdict('2b. dédoublonnage par multiplicité', i2.lecture.refus === null && i2.lecture.doublons === 4 && i2.lignes.filter((l) => l.date === '2026-11-07').length === 1, `${i2.lecture.refus === null ? i2.lecture.doublons : '?'} double(s) écarté(s), 4 attendus ; le troisième passage du 07/11 entré : ${i2.lignes.filter((l) => l.date === '2026-11-07').length}`, 'le dédoublonnage ne compte pas ce qui est déjà au relevé')
  // Décembre en OFX (du 01/12 au 15/12), NAME tronqué à 32 caractères : les deux libellés longs sont des jumeaux probables (le CSV
  // contrôlé couvre le jour) — le seul libellé de plus de 32 caractères qui reste —, une opération du même jour et du même montant au libellé d'un autre tiers, un jumeau possible.
  const ofxDec: OperationDuFichier[] = chevauche.filter((x) => x.date >= '2026-12-01').map((x) => ({ ...x, libelle: x.libelle.slice(0, 32) }))
  ofxDec[3] = { ...ofxDec[3], libelle: 'PRLV SEPA EDITEUR LOGICIEL AUTRE' }
  const finDec = solde1215
  const i3 = await importer(d, 'releve-2026-12-01-au-15.ofx', ofxSgml({ du: '2026-12-01', au: '2026-12-15', serveur: '2026-12-16', acctid: '00099990001', soldeFin: finDec / 100, operations: ofxDec }), { reponseOuverture: { choix: 'sans_controle' } })
  const probables = i3.lecture.refus === null ? i3.lecture.jumeaux.filter((j) => j.nature === 'probable') : []
  const possibles = i3.lecture.refus === null ? i3.lecture.jumeaux.filter((j) => j.nature === 'possible') : []
  console.log(`  2c. jumeaux : ${probables.length} probable(s) ${probables.map((j) => (j.importee ? 'importé' : 'retenu')).join(',')}, ${possibles.length} possible(s) ${possibles.map((j) => (j.importee ? 'importé' : 'retenu')).join(',')}`)
  verdictsCommuns('2c. décembre en OFX après le CSV', i3, { tiennent: false })
  const lignesDec = lire(d).lignes.filter((l) => l.date >= '2026-12-01')
  verdict('2c. le jumeau probable écarté, le possible importé', probables.length === 1 && probables.every((j) => !j.importee) && possibles.length === 1 && possibles[0].importee
    && lignesDec.length === 5, `base : ${lignesDec.length} mouvement(s) de décembre (4 du CSV + le possible attendu) ; probables ${probables.length}, possibles ${possibles.length}`, 'les jumeaux ne sont pas jugés comme attendu')
}

console.log('\n2d. Deux relevés de mois différents sous le MÊME nom de fichier (l’export que la banque nomme toujours pareil)')
{
  const { d } = dossier('Même nom')
  const jan: OperationDuFichier[] = [{ date: '2026-01-01', libelle: 'VIR CPAM', montant: 500 }, { date: '2026-01-20', libelle: 'PRLV URSSAF', montant: -200 }]
  const fev: OperationDuFichier[] = [{ date: '2026-02-01', libelle: 'VIR CPAM', montant: 450 }, { date: '2026-02-20', libelle: 'PRLV URSSAF', montant: -200 }]
  const a = await importer(d, 'telechargement.csv', csvCaisseEpargne({ du: '2026-01-01', au: '2026-01-31', soldeDebut: 1000, soldeFin: 1300, operations: jan }))
  verdictsCommuns('2d. janvier sous « telechargement.csv »', a, { entrent: 2, coherent: true })
  const b = await importer(d, 'telechargement.csv', csvCaisseEpargne({ du: '2026-02-01', au: '2026-02-28', soldeDebut: 1300, soldeFin: 1550, operations: fev }))
  if (b.lecture.refus === null) console.log(`  2d. février sous le même nom : l’écran importe (${b.lecture.aInserer.length} ligne(s)), sans rien dire du contrôle de janvier`)
  else console.log(`  2d. février sous le même nom : l’écran retient — « ${b.lecture.refus.slice(0, 200)} »`)
  const ks = lire(d).controles
  const janvierGarde = ks.some((k) => k.periode_debut === '2026-01-01' && k.periode_fin === '2026-01-31')
  verdict('2d. le contrôle de janvier survit à l’import de février sous le même nom', janvierGarde && b.lecture.refus !== null && b.apres.lignes === b.avant.lignes,
    `contrôles en base : ${ks.map((k) => `${k.source_fichier} ${k.periode_debut} → ${k.periode_fin}`).join(' ; ')}`,
    'l’upsert sur le nom du fichier REMPLACE le contrôle de janvier par celui de février, sans un mot : janvier n’est plus prouvé par aucun relevé contrôlé')
  const renomme = await importer(d, 'telechargement-2026-02.csv', csvCaisseEpargne({ du: '2026-02-01', au: '2026-02-28', soldeDebut: 1300, soldeFin: 1550, operations: fev }))
  verdictsCommuns('2d. février renommé', renomme, { entrent: 2, coherent: true })
  verdict('2d. les deux contrôles en base, l’un après l’autre', lire(d).controles.length === 2, `contrôles : ${lire(d).controles.map((k) => `${k.source_fichier} ${k.periode_debut} → ${k.periode_fin}`).join(' ; ')}`, 'il manque un contrôle')
}

// ══ 3. LE QIF, L'OFX D'UN JOUR NON CLOS, LES OFX REFUSÉS ══════════════════════════════════════════════════════════════
console.log('\n3. Un QIF ; un OFX dont DTSERVER ne prouve pas le jour clos ; trois OFX refusés')
{
  const { d } = dossier('QIF et OFX')
  const qif = enWindows1252(['!Type:Bank', 'D03/10/2026', 'T-45,90', 'PCB FOURNITURES BUREAU', '^', 'D05/10/2026', 'T1 250,00', 'PVIR CPAM REMBOURSEMENTS', '^', 'D25/10/2026', 'T-12,50', 'PCB PHARMACIE', '^', ''].join('\r\n'))
  const q = await importer(d, 'releve-2026-10.qif', qif)
  verdictsCommuns('3a. un QIF', q, { entrent: 3, coherent: null })
  // Un OFX dont DTSERVER est le jour même de DTEND : le dernier jour n'est pas tenu pour clos. Enchaîné avec le précédent ? Le QIF
  // n'a pas de contrôle : le solde d'ouverture est demandé ; le cabinet le saisit.
  const ops: OperationDuFichier[] = [{ date: '2026-11-04', libelle: 'VIR CPAM', montant: 300 }, { date: '2026-11-30', libelle: 'CB PHARMACIE', montant: -20 }]
  const o1 = await importer(d, 'releve-2026-11.ofx', ofxSgml({ du: '2026-11-01', au: '2026-11-30', serveur: '2026-11-30', acctid: '00011112222', soldeFin: 1480, operations: ops }), { reponseOuverture: { choix: 'saisi', texte: '1 200,00' } })
  verdictsCommuns('3b. un OFX téléchargé le jour de sa fin (DTSERVER = DTEND), le solde d’ouverture saisi', o1, { entrent: 2 })
  const k = o1.controle
  console.log(`  3b. le contrôle va jusqu’au ${k?.periode_fin ?? '—'} (le 30/11 n’est pas prouvé clos par DTSERVER)`)
  verdict('3b. le jour non clos hors du contrôle, ou dit', k === undefined || k.periode_fin! <= '2026-11-30', `contrôle ${k ? `${k.periode_debut} → ${k.periode_fin}, ${k.coherent}` : 'aucun'}`, 'le contrôle couvre un jour que DTSERVER ne prouve pas clos')
  const enveloppe = (corps: string) => enWindows1252(`OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\nCOMPRESSION:NONE\r\nOLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n\r\n<OFX>\r\n<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261202<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>\r\n${corps}\r\n</OFX>\r\n`)
  const stmt = (acct: string, devise = 'EUR') => `<STMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS><STMTRS><CURDEF>${devise}<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>${acct}<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>20261201<DTEND>20261201<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201<TRNAMT>-10.00<FITID>X${acct}<NAME>CB TEST</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>100.00<DTASOF>20261201</LEDGERBAL></STMTRS></STMTTRNRS>`
  const deux = await importer(d, 'deux-comptes.ofx', enveloppe(`<BANKMSGSRSV1>${stmt('00011112222')}${stmt('00033334444')}</BANKMSGSRSV1>`))
  verdictsCommuns('3c. un OFX de deux comptes', deux, { refus: /comptes?/i })
  const carte = await importer(d, 'carte.ofx', enveloppe(`<CREDITCARDMSGSRSV1><CCSTMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS><CCSTMTRS><CURDEF>EUR<CCACCTFROM><ACCTID>4970000000000000</CCACCTFROM><BANKTRANLIST><DTSTART>20261201<DTEND>20261201<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201<TRNAMT>-10.00<FITID>C1<NAME>CB TEST</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>-10.00<DTASOF>20261201</LEDGERBAL></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>`))
  verdictsCommuns('3d. un OFX de carte', carte, { refus: /carte/i })
  const usd = await importer(d, 'dollars.ofx', enveloppe(`<BANKMSGSRSV1>${stmt('00011112222', 'USD')}</BANKMSGSRSV1>`))
  verdictsCommuns('3e. un OFX dans une autre devise', usd, { refus: /devise|USD|euro/i })
}

// ══ 4. LA DATE DE VALEUR, LE JOUR DE PARIS ═══════════════════════════════════════════════════════════════════════════
console.log('\n4. La date de valeur gardée, écartée et comptée ; une opération datée après le jour de Paris')
{
  const { d } = dossier('Date de valeur')
  const csv = new TextEncoder().encode(['Date;Date de valeur;Libellé;Montant', '02/12/2026;03/12/2026;VIR CPAM;250,00', '05/12/2026;05/06/2026;CB PHARMACIE;-12,50',
    '06/12/2026;31/02/2026;PRLV URSSAF;-98,00', '10/12/2026;;FRAIS;-6,50', `${AUJOURDHUI.slice(8, 10)}/${AUJOURDHUI.slice(5, 7)}/${Number(AUJOURDHUI.slice(0, 4)) + 1};${AUJOURDHUI.slice(8, 10)}/${AUJOURDHUI.slice(5, 7)}/${Number(AUJOURDHUI.slice(0, 4)) + 1};VIR A VENIR;100,00`, ''].join('\r\n'))
  const i = await importer(d, 'valeurs.csv', csv)
  verdictsCommuns('4. la date de valeur et l’opération à venir', i, { entrent: 4, coherent: null })
  const parLib = new Map(i.lignes.map((l) => [l.libelle, l.date_valeur ?? null]))
  const dv = i.lecture.refus === null ? i.lecture.interpretation.datesDeValeur : null
  verdict('4a. gardée, écartée, comptée', parLib.get('VIR CPAM') === '2026-12-03' && parLib.get('CB PHARMACIE') === null && parLib.get('PRLV URSSAF') === null && parLib.get('FRAIS') === null
    && dv != null && dv.gardees === 1 && dv.eloignees === 1 && dv.illisibles === 1,
    `base : ${[...parLib].map(([k, v]) => `${k} ${v ?? '—'}`).join(', ')} ; compte de l’écran ${JSON.stringify(dv)}`, 'la date de valeur en base n’est pas celle que l’écran annonce')
  verdict('4b. l’opération à venir ni au relevé ni au contrôle', !i.lignes.some((l) => l.libelle === 'VIR A VENIR') && i.lecture.refus === null && i.lecture.interpretation.operationsAVenir.length === 1,
    `base : ${i.lignes.some((l) => l.libelle === 'VIR A VENIR') ? 'PORTE' : 'ne porte pas'} l’opération ; écran : ${i.lecture.refus === null ? i.lecture.interpretation.operationsAVenir.length : '?'} à venir écartée(s)`, 'une opération à venir est entrée')
  // La base, elle, refuse-t-elle une date de valeur trop loin ? Un mouvement écrit directement sous le chef, la valeur à 120 jours.
  const refus = sousLeChef(`insert into lignes_bancaires (dossier_id, date, libelle, montant, statut, date_valeur) values ('${d}', '2026-12-01', 'ESSAI', -1, 'non_rapprochee', '2027-04-30');`)
  verdict('4c. la base refuse une date de valeur à plus de 92 jours (la borne de l’écran)', refus !== null && /date_valeur_proche/.test(refus), `refus : ${refus ?? 'AUCUN'}`, 'la base accepte ce que l’écran écarte')
}

// ══ 5. LA CONVENTION DU SOLDE ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n5. La convention du solde : le fichier, l’enchaînement, la question, le solde saisi, « Je n’ai pas ce solde »')
{
  const { d } = dossier('Convention')
  // Le préambule de la Caisse d'Épargne date ses soldes : le fichier prouve la convention.
  const sept: OperationDuFichier[] = [{ date: '2026-09-01', libelle: 'VIR CPAM', montant: 400 }, { date: '2026-09-25', libelle: 'PRLV URSSAF', montant: -150 }]
  const a = await importer(d, 'releve-2026-09.csv', csvCaisseEpargne({ du: '2026-09-01', au: '2026-09-30', soldeDebut: 2000, soldeFin: 2250, operations: sept }))
  verdictsCommuns('5a. le fichier prouve la convention (une opération au jour du solde d’ouverture)', a, { coherent: true, convention: 'matin' })
  console.log(`  5a. convention ${a.lecture.refus === null ? JSON.stringify(a.lecture.convention) : '?'}`)
  // Octobre : deux soldes dans les lignes (« SOLDE PRECEDENT » au 01/10), sans préambule : la convention par l'enchaînement avec septembre.
  const oct = new TextEncoder().encode(['Date;Libellé;Débit;Crédit;Solde', '01/10/2026;SOLDE PRECEDENT;;;2 250,00', '02/10/2026;VIR CPAM;;300,00;2 550,00', '20/10/2026;PRLV URSSAF;-150,00;;2 400,00', '31/10/2026;SOLDE AU 31/10;;;2 400,00', ''].join('\r\n'))
  const b = await importer(d, 'releve-2026-10.csv', oct)
  verdictsCommuns('5b. l’enchaînement avec le relevé précédent', b, {})
  console.log(`  5b. convention ${b.lecture.refus === null ? JSON.stringify(b.lecture.convention) : '?'}`)
  // Un relevé isolé (un autre dossier), ses soldes datés dans les lignes : la question au cabinet, puis ses deux réponses.
  for (const [rep, attendue] of [['veille_au_soir', 'veille_au_soir'], ['inconnue', null]] as const) {
    const { d: d2 } = dossier(`Question ${rep}`)
    const sansReponse = await importer(d2, 'releve-isole.csv', oct)
    verdictsCommuns(`5c. la question de la convention, sans réponse (${rep})`, sansReponse, { refus: /convention|question/i })
    const avec = await importer(d2, 'releve-isole.csv', oct, { reponseConvention: rep })
    verdictsCommuns(`5c. la réponse « ${rep} »`, avec, { convention: attendue })
  }
  // Novembre en OFX, le solde comptable du 30 seul : enchaîné sur octobre ; puis un OFX sans relevé qui le précède, le solde saisi
  // qui ne boucle pas (retenu), le bon solde, et « Je n'ai pas ce solde ».
  const nov: OperationDuFichier[] = [{ date: '2026-11-03', libelle: 'VIR CPAM', montant: 120 }, { date: '2026-11-28', libelle: 'CB PHARMACIE', montant: -20 }]
  const c = await importer(d, 'releve-2026-11.ofx', ofxSgml({ du: '2026-11-01', au: '2026-11-30', serveur: '2026-12-01', acctid: '00055556666', soldeFin: 2500, operations: nov }))
  verdictsCommuns('5d. un OFX enchaîné sur le CSV d’octobre', c, { coherent: true })
  const { d: d3 } = dossier('OFX isolé')
  const isole = ofxSgml({ du: '2026-11-01', au: '2026-11-30', serveur: '2026-12-01', acctid: '00055557777', soldeFin: 2500, operations: nov })
  const e0 = await importer(d3, 'isole.ofx', isole)
  verdictsCommuns('5e. un OFX sans relevé précédent, sans réponse', e0, { refus: /solde d’ouverture/i })
  const e1 = await importer(d3, 'isole.ofx', isole, { reponseOuverture: { choix: 'saisi', texte: '2 400,01' } })
  verdictsCommuns('5e. le solde saisi qui ne boucle pas', e1, { refus: /boucle|écart|ne tombe pas/i })
  const e2 = await importer(d3, 'isole.ofx', isole, { reponseOuverture: { choix: 'saisi', texte: '2 400,00' } })
  verdictsCommuns('5e. le bon solde saisi', e2, { coherent: true })
  const { d: d4 } = dossier('OFX sans solde')
  const e3 = await importer(d4, 'isole.ofx', isole, { reponseOuverture: { choix: 'sans_controle' } })
  verdictsCommuns('5f. « Je n’ai pas ce solde »', e3, { coherent: null })
}

// ══ 6. DEUX COMPTES ═══════════════════════════════════════════════════════════════════════════════════════════════════
console.log('\n6. Deux comptes : aucun par défaut, la fin d’identifiant d’un OFX, le mauvais compte, une date hors du compte')
{
  const { d, principal } = dossier('Deux comptes')
  const second = nouvelId(9)
  const r0 = sousLeChef(`insert into comptes_bancaires (id, dossier_id, libelle, principal, ouvert_le, compte, compte_propre_depuis) values ('${second}', '${d}', 'Compte épargne', false, '2026-06-01', '512200', '2026-01-01');`)
  if (r0) throw new Error(`le second compte : ${r0}`)
  const ops: OperationDuFichier[] = [{ date: '2026-10-05', libelle: 'VIR CPAM', montant: 200 }]
  const f = (acct: string) => ofxSgml({ du: '2026-10-01', au: '2026-10-31', serveur: '2026-11-02', acctid: acct, soldeFin: 1200, operations: ops })
  const a = await importer(d, 'principal-10.ofx', f('00012340001'), { reponseOuverture: { choix: 'saisi', texte: '1 000,00' } })
  verdictsCommuns('6a. aucun compte par défaut', a, { refus: /choisissez/i })
  // Sans compte : la base refuse elle aussi un mouvement qui ne dit pas le sien.
  const base = sousLeChef(`insert into lignes_bancaires (dossier_id, date, libelle, montant, statut) values ('${d}', '2026-10-05', 'SANS COMPTE', 1, 'non_rapprochee');`)
  verdict('6a. la base refuse un mouvement sans compte dès deux comptes', base !== null && /plusieurs comptes/.test(base), `refus : ${base ?? 'AUCUN'}`, 'la base accepte')
  const b = await importer(d, 'principal-10.ofx', f('00012340001'), { choisi: principal, reponseOuverture: { choix: 'saisi', texte: '1 000,00' } })
  verdictsCommuns('6b. sous le principal choisi', b, { coherent: true })
  const fin = lire(d).comptes.find((c) => c.id === principal)?.fin_d_identifiant ?? null
  verdict('6b. la fin de l’identifiant retenue sur le compte', fin === '0001', `fin_d_identifiant ${fin ?? 'nulle'}`, 'la fin n’est pas posée')
  const c = await importer(d, 'epargne-10.ofx', f('00012340001'), { choisi: second, reponseOuverture: { choix: 'saisi', texte: '1 000,00' } })
  verdictsCommuns('6c. l’OFX du principal choisi sous le second compte', c, { refus: /celui du compte « Compte courant »/ })
  // Un CSV sans identifiant, importé sous le mauvais compte : l'écran l'accepte (rien ne le dit) ; puis ce qui s'en retire.
  const csv = csvCaisseEpargne({ du: '2026-10-05', au: '2026-10-31', soldeDebut: 1000, soldeFin: 1200, operations: ops })
  const mauvais = await importer(d, 'releve-csv-10.csv', csv, { choisi: second })
  verdictsCommuns('6d. le CSV du principal importé sous le second compte', mauvais, { coherent: true })
  const bon = await importer(d, 'releve-csv-10.csv', csv, { choisi: principal })
  verdictsCommuns('6d. le même fichier sous le bon compte', bon, { refus: /déjà importé sous le compte « Compte épargne »/ })
  // Le retrait. La carte « Un relevé ne tient plus » n'offre rien (le relevé du second compte tient). La préparée n° 128 en base
  // (IMPORT-COMPTE-Q1 (A), `retirer_import_de_releve`) : « Retirer cet import », jugé avant le clic par l'écran (`jugerLeRetrait`, ce
  // qui cite ses mouvements lu comme au clic), le contrôle et ses mouvements d'un seul geste, la trace écrite ; un second appel sur
  // la même lecture refusé ; puis le même fichier sous le bon compte, SANS le renommer. Sans elle, le chemin d'aujourd'hui : le
  // mouvement retiré un à un (`retirerLeMouvement`), le contrôle qui reste, et la phrase qui dit de renommer le fichier.
  const avecLaPreparee = requete(`select to_regprocedure('public.retirer_import_de_releve(uuid, uuid, date, date, integer)') is not null`) === 't'
  brancherLaPoche(adresse!, CHEF)
  if (avecLaPreparee) {
    /** « Retirer cet import » du fichier `nom` sous le second compte, comme la carte : jugé avant le clic (ce qui cite ses mouvements
     *  lu comme au clic), puis la fonction ; rend le jugement, la réponse et ce que la base porte après. */
    const retirerSousLeSecond = async (nom: string) => {
      const lu = lire(d)
      const k = lu.controles.find((x) => x.source_fichier === nom && x.compte_bancaire_id === second)!
      const duFichier = lu.lignes.filter((x) => x.source_fichier === nom && x.compte_bancaire_id === second)
      const juge = jugerLeRetrait(k, { controles: lu.controles, lignes: lu.lignes, frontiere: lu.frontiere },
        await lireLesCitationsDuRetrait(d, duFichier.map((x) => x.id)))
      const reponse = juge.refus === null ? await retirerLImportDuReleve(d, juge.controle, juge.mouvements.length) : null
      const apres = lire(d)
      const trace = JSON.parse(requete(`select coalesce(json_agg(json_build_object('compte', compte_bancaire_id, 'mouvements', mouvements,
        'du', periode_debut, 'au', periode_fin, 'par', retire_par)), '[]') from retraits_d_imports_de_releve where dossier_id = '${d}'
        and source_fichier = ${lit(nom)}`)) as { compte: string; mouvements: number; par: string }[]
      const parti = reponse !== null && reponse.error === null && reponse.data?.mouvements === duFichier.length
        && !apres.controles.some((x) => x.source_fichier === nom) && !apres.lignes.some((x) => x.source_fichier === nom)
        && trace.length === 1 && trace[0].compte === second && trace[0].par === CHEF && trace[0].mouvements === duFichier.length
      return { juge, reponse, parti, preuve: `écran : ${juge.refus ?? `retrait offert, ${juge.mouvements.length} mouvement(s), citations ${juge.citationsLues ? 'lues' : 'NON lues'}`} ; `
        + `fonction : ${reponse === null ? 'non appelée' : reponse.error ? `${reponse.error.code} ${reponse.error.message}` : JSON.stringify(reponse.data)} ; trace : ${JSON.stringify(trace)}` }
    }
    const octobre = await retirerSousLeSecond('releve-csv-10.csv')
    verdict('6d. « Retirer cet import » (préparée n° 128) : offert avant le clic, le contrôle et ses mouvements retirés d’un geste, la trace écrite',
      octobre.juge.refus === null && octobre.parti, octobre.preuve, 'le retrait est retenu, n’a pas eu lieu, ou laisse un reste')
    const encore = await retirerLImportDuReleve(d, octobre.juge.controle, octobre.juge.mouvements.length)
    verdict('6d. la même lecture une seconde fois : refusée, aux mots que l’écran redit', encore.error !== null
      && encore.error.message === REFUS_DU_RETRAIT.plusCeluiLu.replaceAll('’', "'"), `refus : ${encore.error?.message ?? 'AUCUN'}`, 'la base accepte deux fois')
    // Son nom ne retient plus le fichier : il se juge sur ses mouvements — l'opération d'octobre est déjà au relevé du principal
    // (l'OFX de 6b), rien n'entre, et la phrase le dit.
    const reimport = await importer(d, 'releve-csv-10.csv', csv, { choisi: principal })
    verdict('6d. après le retrait, le même fichier sous le bon compte : son nom ne le retient plus, ses mouvements le jugent',
      reimport.lecture.refus !== null && !/déjà importé sous|Aucun mouvement du relevé/.test(reimport.lecture.refus) && /1 déjà au relevé/.test(reimport.lecture.refus),
      `écran : « ${reimport.lecture.refus ?? `${reimport.lecture.aInserer.length} à importer`} »`, 'le nom retient encore le fichier, ou son mouvement n’est pas reconnu')
    // Novembre, que le principal n'a pas encore : sous le second compte par erreur, retiré, puis sous le bon compte sans le renommer.
    const nov = csvCaisseEpargne({ du: '2026-11-01', au: '2026-11-30', soldeDebut: 1200, soldeFin: 1150, operations: [{ date: '2026-11-03', libelle: 'PRLV URSSAF', montant: -50 }] })
    // Sous le second compte, rien n'enchaîne novembre : le cabinet dit la date du solde d'ouverture (la question de l'écran).
    verdictsCommuns('6d. novembre importé sous le second compte', await importer(d, 'releve-csv-11.csv', nov, { choisi: second, reponseConvention: 'matin' }), { coherent: true })
    const novembre = await retirerSousLeSecond('releve-csv-11.csv')
    verdict('6d. novembre retiré d’un geste', novembre.juge.refus === null && novembre.parti, novembre.preuve, 'le retrait est retenu, ou laisse un reste')
    verdictsCommuns('6d. novembre sous le bon compte, sans le renommer', await importer(d, 'releve-csv-11.csv', nov, { choisi: principal }), { coherent: true })
    const sous = lire(d).controles.filter((x) => x.source_fichier === 'releve-csv-11.csv').map((x) => x.compte_bancaire_id)
    verdict('6d. le contrôle de novembre est celui du compte principal', sous.length === 1 && sous[0] === principal,
      `contrôle(s) sous ${sous.join(', ') || 'aucun compte'}`, 'le contrôle n’est pas sous le principal')
  } else {
    const l = lire(d).lignes.find((x) => x.source_fichier === 'releve-csv-10.csv')!
    const { data } = await retirerLeMouvement(d, { id: l.id, statut: l.statut } as never)
    const apres = lire(d)
    verdict('6d. ce qui reste d’un import sous le mauvais compte, retiré mouvement par mouvement', data !== null && apres.controles.some((k) => k.source_fichier === 'releve-csv-10.csv' && k.compte_bancaire_id === second),
      `mouvement ${data ? 'retiré' : 'NON retiré'} ; le contrôle du fichier reste sous le second compte (${apres.controles.filter((k) => k.source_fichier === 'releve-csv-10.csv').length})`, 'inattendu')
    const reimport = await importer(d, 'releve-csv-10.csv', csv, { choisi: principal })
    // La phrase dit pourquoi (le contrôle reste) et le seul remède d'aujourd'hui (renommer le fichier).
    verdictsCommuns('6d. après le retrait, le même fichier sous le bon compte', reimport,
      { refus: /Aucun mouvement du relevé « releve-csv-10\.csv » ne reste sous le compte « Compte épargne », mais son contrôle de solde y est encore.*renommez le fichier/ })
  }
  // Une date avant l'ouverture du second compte (le 01/06/2026).
  const avant = await importer(d, 'epargne-05.csv', csvCaisseEpargne({ du: '2026-05-01', au: '2026-06-30', soldeDebut: 0, soldeFin: 300, operations: [{ date: '2026-05-01', libelle: 'VIR INITIAL', montant: 100 }, { date: '2026-06-10', libelle: 'VIR EPARGNE', montant: 200 }] }), { choisi: second })
  console.log(`  6e. l’écran ${avant.lecture.refus === null ? `envoie ${avant.lecture.aInserer.length} ligne(s)` : `retient (« ${avant.lecture.refus} »)`} ; la base : ${avant.lecture.refus !== null ? 'rien reçu' : avant.erreurLignes ?? 'accepte'}`)
  verdict('6e. un mouvement daté avant l’ouverture du compte : le refus dit avant le clic', avant.lecture.refus !== null && avant.apres.lignes === avant.avant.lignes,
    `écran : ${avant.lecture.refus ?? 'importe'} ; base : ${avant.lecture.refus !== null ? 'rien reçu' : avant.erreurLignes ?? 'accepte'}, ${avant.apres.lignes - avant.avant.lignes} ligne(s) de plus`, `l’écran ne prévoit pas le refus de la base (${avant.erreurLignes ?? 'aucun'})`)
}

// ══ 7. LES RÈGLES AU MOMENT D'UN IMPORT ═══════════════════════════════════════════════════════════════════════════════
console.log('\n7. Une règle « Toujours ignorer » et une règle d’affectation au moment d’un import')
{
  const { d } = dossier('Règles')
  const categorie = JSON.parse(requete(`select row_to_json(c) from categories c where dossier_id is null and code = 'fournitures' limit 1`) || 'null') as Categorie | null
    ?? JSON.parse(requete(`select row_to_json(c) from categories c where dossier_id is null limit 1`)) as Categorie
  const r = sousLeChef(`insert into regles_bancaires_ignorees (dossier_id, motif, sens) values ('${d}', 'VIREMENT INTERNE EPARGNE', 'decaissement');
insert into regles_affectation_bancaire (dossier_id, motif, sens, categorie_id) values ('${d}', 'orange', 'decaissement', '${categorie.id}');`)
  if (r) throw new Error(`les règles : ${r}`)
  const ops: OperationDuFichier[] = [{ date: '2026-08-03', libelle: 'VIREMENT INTERNE EPARGNE', montant: -500 }, { date: '2026-08-04', libelle: 'VIREMENT INTERNE EPARGNE', montant: 500 },
    { date: '2026-08-10', libelle: 'PRLV ORANGE FACTURE MOBILE', montant: -29.99 }, { date: '2026-08-12', libelle: 'VIR CPAM', montant: 640 }]
  const i = await importer(d, 'releve-2026-08.csv', csvCaisseEpargne({ du: '2026-08-03', au: '2026-08-31', soldeDebut: 100, soldeFin: 710.01, operations: ops }))
  verdictsCommuns('7. l’import sous les deux règles', i, { entrent: 4, coherent: true })
  const st = (lib: string, m: number) => i.lignes.find((l) => l.libelle === lib && Number(l.montant) === m)?.statut
  verdict('7a. « Toujours ignorer » : le débit ignoré, le crédit du même libellé à traiter (le sens de la règle)', st('VIREMENT INTERNE EPARGNE', -500) === 'ignoree' && st('VIREMENT INTERNE EPARGNE', 500) === 'non_rapprochee',
    `base : débit ${st('VIREMENT INTERNE EPARGNE', -500)}, crédit ${st('VIREMENT INTERNE EPARGNE', 500)}`, 'le statut écrit n’est pas celui de la règle')
  const lu = lire(d)
  const cats = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null or dossier_id = '${d}'`)) as Categorie[]
  const plan = planAffectationParRegles(lu.lignes, lu.regles, cats, false, () => null, AUCUN_HORS_DES_LOTS)
  const propose = JSON.stringify(plan).includes(i.lignes.find((l) => l.libelle.startsWith('PRLV ORANGE'))?.id ?? '§')
  verdict('7b. la règle d’affectation propose après l’import, n’écrit rien', st('PRLV ORANGE FACTURE MOBILE', -29.99) === 'non_rapprochee' && i.lignes.every((l) => l.categorie_id === null) && propose,
    `base : ${st('PRLV ORANGE FACTURE MOBILE', -29.99)}, aucune catégorie ; le lot ${propose ? 'le propose' : 'NE le propose PAS'}`, 'la règle d’affectation n’est pas proposée, ou a écrit')
}

// ══ 8. L'EXERCICE VALIDÉ, LE 31/12, JANVIER ═══════════════════════════════════════════════════════════════════════════
console.log('\n8. Un relevé dans un exercice validé, à cheval sur le 31/12, puis janvier')
{
  const { d } = dossier('Exercice validé')
  // Décembre 2025 importé AVANT la validation, comme le cabinet le fait ; puis 2025 validé, posé en superutilisateur (comme la
  // restauration) : la frontière de la base est le 31/12/2025.
  const dec25: OperationDuFichier[] = [{ date: '2025-12-01', libelle: 'VIR CPAM', montant: 300 }, { date: '2025-12-20', libelle: 'VIR CPAM', montant: 300 }, { date: '2025-12-31', libelle: 'FRAIS', montant: -6.5 }]
  const fichierDec = csvCaisseEpargne({ du: '2025-12-01', au: '2025-12-31', soldeDebut: 500, soldeFin: 1093.5, operations: dec25 })
  const avant = await importer(d, 'releve-2025-12.csv', fichierDec)
  verdictsCommuns('8. décembre 2025, avant la validation', avant, { entrent: 3, coherent: true })
  requete(`insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte, declaration)
    values ('${d}', 2025, now(), '${CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('0', 64), '{}'::jsonb);`)
  const a = await importer(d, 'releve-2025-12-repris.csv', fichierDec)
  verdictsCommuns('8a. le relevé de décembre repris après la validation', a, { refus: /rien n’entre \(3 déjà au relevé/ })
  const base = sousLeChef(`insert into lignes_bancaires (dossier_id, date, libelle, montant, statut) values ('${d}', '2025-12-10', 'VIR CPAM', 300, 'non_rapprochee');`)
  verdict('8a. la base refuse un mouvement de l’exercice validé', base !== null && /ne s'importe plus|ne s’importe plus/.test(base), `refus : ${base ?? 'AUCUN'}`, 'la base accepte un mouvement d’un exercice validé')
  const cheval: OperationDuFichier[] = [{ date: '2025-12-20', libelle: 'VIR CPAM', montant: 300 }, { date: '2025-12-31', libelle: 'FRAIS', montant: -6.5 }, { date: '2026-01-02', libelle: 'CB PHARMACIE', montant: -12.5 }, { date: '2026-01-09', libelle: 'VIR CPAM', montant: 410 }]
  const b = await importer(d, 'releve-2025-12-15-au-2026-01-15.csv', csvCaisseEpargne({ du: '2025-12-15', au: '2026-01-15', soldeDebut: 800, soldeFin: 1491, operations: cheval }), { reponseConvention: 'matin' })
  verdictsCommuns('8b. à cheval sur le 31/12', b, { entrent: 2, coherent: true })
  verdict('8b. décembre reconnu au relevé, janvier seul entre, le relevé tient', b.lecture.refus === null && b.lecture.doublons === 2 && b.lecture.figees === 0 && b.lignes.every((l) => l.date >= '2026-01-01'),
    `${b.lecture.refus === null ? `${b.lecture.doublons} double(s), ${b.lecture.figees} d’un exercice validé` : '?'} ; base : ${b.lignes.map((l) => l.date).join(', ')}`, 'l’écran ou la base mêle les deux exercices')
  const jan: OperationDuFichier[] = [{ date: '2026-01-02', libelle: 'CB PHARMACIE', montant: -12.5 }, { date: '2026-01-09', libelle: 'VIR CPAM', montant: 410 }, { date: '2026-01-20', libelle: 'PRLV URSSAF', montant: -150 }, { date: '2026-01-26', libelle: 'VIR CPAM', montant: 80 }]
  const c = await importer(d, 'releve-2026-01.csv', csvCaisseEpargne({ du: '2026-01-01', au: '2026-01-31', soldeDebut: 1093.5, soldeFin: 1421, operations: jan }), { reponseConvention: 'matin' })
  verdictsCommuns('8c. le mois de janvier suivant', c, { entrent: 2, coherent: true })
  verdict('8c. janvier couvert en base', c.couverture.includes('2026-01-01'), `couverture ${c.couverture.join(', ')}`, 'janvier n’est pas couvert')
  // L'opération de décembre découverte après coup, dans un relevé qui porte aussi une opération de janvier pas encore importée : la
  // première ne s'importe pas (l'exercice est validé, l'écran le dit), la seconde entre, et le contrôle du fichier, qui compte les
  // deux, ne tient plus dès son import.
  const tardif: OperationDuFichier[] = [{ date: '2025-12-28', libelle: 'FRAIS OUBLIES', montant: -1 }, { date: '2025-12-31', libelle: 'FRAIS', montant: -6.5 },
    ...jan, { date: '2026-02-03', libelle: 'CB CARBURANT', montant: -40 }]
  const e = await importer(d, 'releve-2025-12-28-au-2026-02-05.csv', csvCaisseEpargne({ du: '2025-12-28', au: '2026-02-05', soldeDebut: 1100, soldeFin: 1380, operations: tardif }))
  verdictsCommuns('8d. une opération de 2025 découverte après la validation, avec une de janvier', e, { entrent: 1, coherent: true, tiennent: false })
  verdict('8d. ce que la base retire de la couverture : les seuls jours qu’aucun relevé qui tient ne couvre (février)', JSON.stringify(e.neTiennentPlus) === JSON.stringify(['releve-2025-12-28-au-2026-02-05.csv']) && e.couverture.includes('2026-01-01') && !e.couverture.includes('2026-02-01'), `figées ${e.lecture.refus === null ? e.lecture.figees : '?'} ; ne tiennent plus : ${e.neTiennentPlus?.join(', ')} ; couverture en base : ${e.couverture.join(', ') || 'aucun mois'} (janvier ${e.couverture.includes('2026-01-01') ? 'gardé' : 'RETIRÉ'}, février ${e.couverture.includes('2026-02-01') ? 'gardé' : 'RETIRÉ'})`, 'la couverture ne suit pas la règle')
}
// ══ 9. TROIS MILLE LIGNES ═════════════════════════════════════════════════════════════════════════════════════════════
console.log('\n9. Un import de 3 000 lignes : la durée, le lot, le tout ou rien')
{
  const libelles = ['VIR CPAM', 'CB PHARMACIE', 'PRLV URSSAF', 'CB CARBURANT', 'VIR MUTUELLE', 'FRAIS', 'CHQ REMIS', 'PRLV ORANGE']
  const ops: OperationDuFichier[] = Array.from({ length: 3000 }, (_, n) => {
    const jour = new Date(Date.UTC(2026, 0, 1 + Math.floor(n / 9))).toISOString().slice(0, 10)
    return { date: jour, libelle: `${libelles[n % libelles.length]} ${String(n).padStart(4, '0')}`, montant: ((n % 7) - 3) * 11.11 + (n % 2 ? 0.01 : 0) || 1 }
  })
  const fin = ops.reduce((t, x) => t + centimes(x.montant), 100000)
  const du = ops[0].date
  const au = ops.at(-1)!.date
  const { d } = dossier('Trois mille')
  const i = await importer(d, 'releve-3000.csv', csvCaisseEpargne({ du, au, soldeDebut: 1000, soldeFin: fin / 100, operations: ops }))
  verdictsCommuns('9a. 3 000 lignes', i, { entrent: 3000, coherent: true })
  // Le même fichier, une ligne au milieu refusée par la base : le compte ouvert après elle (la garde de la période du compte).
  const { d: d2, principal } = dossier('Trois mille refusé')
  requete(`update comptes_bancaires set clos_le = '${ops[1500].date}' where id = '${principal}'`)
  const j = await importer(d2, 'releve-3000.csv', csvCaisseEpargne({ du, au, soldeDebut: 1000, soldeFin: fin / 100, operations: ops }))
  console.log(`  9b. l’écran ${j.lecture.refus === null ? `envoie ${j.lecture.aInserer.length} lignes` : `retient (« ${j.lecture.refus.slice(0, 120)} »)`} ; la base : ${j.lecture.refus !== null ? 'rien reçu' : j.erreurLignes ?? 'accepte'}`)
  verdict('9b. le refus de la période du compte dit AVANT le clic', j.lecture.refus !== null, `écran : ${j.lecture.refus ?? 'importe, la base refuse au clic'}`, `l’écran ne prévoit pas le refus de la base (${j.erreurLignes ?? '?'})`)
  // Le tout ou rien de la base, sans le refus de l'écran (un écran d'avant, un autre onglet resté ouvert) : le même lot de 3 000 lignes
  // envoyé tel quel, en une requête, les 1 497 dernières hors de la période du compte (clos le jour de la 1 501e).
  let refusDuLot: string | null = j.erreurLignes
  if (j.lecture.refus !== null && i.lecture.refus === null) {
    brancherLaPoche(adresse!, CHEF)
    const { error } = await poche.from('lignes_bancaires').insert(i.lecture.aInserer.map((l) => ({ ...l, dossier_id: d2, compte_bancaire_id: principal })))
    refusDuLot = error ? `${error.code} ${error.message}` : null
  }
  const reste = lire(d2)
  verdict('9b. une ligne refusée au milieu : rien ne reste, ni ligne ni contrôle', refusDuLot !== null && reste.lignes.length === 0 && reste.controles.length === 0,
    `base : ${reste.lignes.length} ligne(s), ${reste.controles.length} contrôle(s) ; refus ${refusDuLot ?? 'AUCUN'}`, 'un import partiel est resté, ou la base a tout accepté')
}

// ── Le compte rendu ──────────────────────────────────────────────────────────────────────────────────────────────────
const defauts = verdicts.filter((v) => v.verdict !== 'juste')
console.log(`\n══ ${verdicts.length} verdict(s), ${defauts.length} DÉFAUT(S) ══`)
for (const v of defauts) console.log(`  ✗ ${v.cas} — ${v.verdict} (${v.preuve})`)
process.exitCode = defauts.length > 0 ? 1 : 0
