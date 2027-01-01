import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { blocsDo } from '../test/blocsSql'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// CE QUE RENDENT LES ESSAIS DE LA BASE REJOUÉS EN PRODUCTION — ce que la suite en tient sans base (HISTORIQUE.md, « CE
// QUE RENDENT LES ESSAIS DE LA BASE REJOUÉS EN PRODUCTION »). Les essais de supabase/essais se rejouent en production après
// chaque migration, et ce qu'ils rendent entre dans la conversation de la session : un essai joué en production ne rend
// rien qui dépende d'une ligne hors de ses dossiers fictifs — ni une valeur, ni un compte de toute la base. Le garde entier
// est le banc du leurre (outils/leurre/banc.py), qui rejoue chaque essai sur une réplique, avec et sans quatre dossiers
// « réels » de leurre, et exige la même sortie ; la CI n'a pas de base. Ce fichier tient ce qui se lit dans les textes :
//   1. chaque fichier des essais se classe par sa forme, la règle que le banc lit aussi (outils/leurre/regles.json) —
//      joué en production, de réplique seulement, ou outil — et une autre forme est une faute ;
//   2. les cas particuliers du banc nomment des essais joués en production, chacun avec sa raison et son semis ;
//   3. aucun fichier des essais ne porte un motif du leurre, et le leurre les porte tous ;
//   4. les deux formes des fautes que l'audit du 29/10/2026 a trouvées et corrigées : « le premier » d'une table sans
//      ancre sur une ligne connue de l'essai, et un compte rendu « avant -> après » — chacune éprouvée par un défaut
//      planté. Ce que les textes ne disent pas (un compte de toute la base rendu sous une autre forme, une liste), le banc
//      le voit : la règle de CLAUDE.md veut qu'il se rejoue après tout changement d'un essai.

const RACINE = resolve(process.cwd())
const lire = (chemin: string) => readFileSync(resolve(RACINE, chemin), 'utf8')
const DOSSIER = 'supabase/essais'

interface Regles {
  replique_seulement: { phrase: string; meta_commande: string; raison: string }
  motifs: Record<string, string>
  identifiants_fixes: Record<string, string>
  particuliers: Record<string, { famille?: string; role?: string; attendu?: string; raison: string }>
}
const REGLES = JSON.parse(lire('outils/leurre/regles.json')) as Regles

// ── 1. La classification, celle du banc (`entete_sql`, `classer`) ───────────────────────────────────────────────────────

/** Le premier paragraphe de l'en-tête d'un fichier SQL : ses lignes de commentaire jusqu'à la première vide (« -- »
 * seul) ou à la première instruction, sans leurs « -- », jointes et ramenées à un blanc. Plus bas, un en-tête parle
 * d'AUTRES essais (rls.sql : « la suppression, sur une réplique seulement, par … »). */
function premierParagraphe(texte: string): string {
  const lignes: string[] = []
  for (const ligne of texte.split('\n')) {
    const s = ligne.trim()
    if (!s.startsWith('--') || !s.slice(2).trim()) {
      if (lignes.length > 0 || (s && !s.startsWith('--'))) break
      continue
    }
    lignes.push(s.slice(2))
  }
  return lignes.join(' ').split(/\s+/).filter(Boolean).join(' ')
}

interface Classement {
  production: string[]
  replique: Record<string, string>
  outils: string[]
  inconnus: string[]
}

function classer(fichiers: { nom: string; texte: string | null }[]): Classement {
  const phrase = REGLES.replique_seulement.phrase.toUpperCase()
  const meta = new RegExp(REGLES.replique_seulement.meta_commande, 'm')
  const c: Classement = { production: [], replique: {}, outils: [], inconnus: [] }
  for (const { nom, texte } of fichiers) {
    const m = /^(.*)\.(sql|py|mjs)$/.exec(nom)
    if (texte === null || !m) {
      c.inconnus.push(nom)
      continue
    }
    if (m[2] !== 'sql') c.outils.push(nom)
    else if (premierParagraphe(texte).toUpperCase().includes(phrase)) c.replique[m[1]] = 'son en-tête'
    else if (meta.test(texte)) c.replique[m[1]] = 'une méta-commande de psql'
    else c.production.push(m[1])
  }
  return c
}

const FICHIERS = readdirSync(resolve(RACINE, DOSSIER))
  .sort()
  .map((nom) => {
    const chemin = resolve(RACINE, DOSSIER, nom)
    return { nom, texte: statSync(chemin).isDirectory() ? null : readFileSync(chemin, 'utf8') }
  })
const CLASSEMENT = classer(FICHIERS)

// ── 4a. « Le premier » d'une table : la sélection qui porte un `limit 1`, prise à sa profondeur de parenthèses ─────────

/** Le texte sans ses commentaires `--` (hors des chaînes entre apostrophes) ; les sauts de ligne restent, et les numéros
 * de ligne avec eux. Les corps `$…$` se lisent : ce sont les instructions que l'essai joue. */
function sansCommentaires(t: string): string {
  const morceaux: string[] = []
  let dans = false
  let debut = 0
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (c === "'") dans = !dans
    else if (!dans && c === '-' && t[i + 1] === '-') {
      morceaux.push(t.slice(debut, i))
      const j = t.indexOf('\n', i)
      i = j < 0 ? t.length : j - 1
      debut = j < 0 ? t.length : j
    }
  }
  morceaux.push(t.slice(debut))
  return morceaux.join('')
}

const BOOLEEN = /(?:\band|\bor|\bwhere|\bnot|\bon)\s*$/i
// Un identifiant de ligne, de dossier, de compte… — jamais celui du cabinet : le cabinet des dossiers d'essai est celui
// qui recevra le dossier réel, et « le premier dossier du cabinet » le prendrait.
const COLONNE = String.raw`\b(?:[a-z_][a-z0-9_]*\.)?(?!cabinet_id\b)(?:[a-z_]*_id|id)\s*`
/** Une égalité sur un identifiant : à un littéral, à un repère `{X}` de l'essai, à une variable ou une colonne. */
const EGAL = new RegExp(COLONNE + String.raw`=\s*(?:'[^']*'|\{\w+\}|[a-z_][\w.]*\b(?!\s*\())`, 'i')
const NUL = new RegExp(COLONNE + String.raw`is\s+null\b`, 'i')
const DANS = new RegExp(COLONNE + String.raw`(?:in|=)\s*$`, 'i')
const SOURCE = /\b(?:from|join)\s+(?:only\s+)?(?:([a-z_]+)\.)?([a-z_][a-z0-9_]*)\b(\s*\()?/gi
const CTE = /(?:\bwith\s+(?:recursive\s+)?|,\s*)([a-z_][a-z0-9_]*)\s*(?:\([^()]*\))?\s+as\s*(?:materialized\s+)?\(/gi
const CATALOGUE = new Set(['pg_catalog', 'information_schema', 'supabase_migrations'])
const LISTE = /^(?:\s*(?:'[^']*'|\{\w+\}|[a-z_][\w.]*)\s*,?)+$/i

class Lecteur {
  readonly t: string
  readonly paires = new Map<number, number>()
  readonly prof: Int32Array
  readonly ctes: Set<string>

  constructor(t: string) {
    this.t = t
    this.prof = new Int32Array(t.length)
    const pile: number[] = []
    let p = 0
    let dans = false
    for (let i = 0; i < t.length; i++) {
      const c = t[i]
      if (c === "'") dans = !dans
      if (!dans && c === '(') {
        this.prof[i] = p
        pile.push(i)
        p++
        continue
      }
      if (!dans && c === ')') {
        p--
        this.prof[i] = p
        const o = pile.pop()
        if (o !== undefined) this.paires.set(o, i)
        continue
      }
      this.prof[i] = p
    }
    this.ctes = new Set([...t.matchAll(CTE)].map((m) => m[1].toLowerCase()))
  }

  /** Le texte de [debut, fin) à son niveau : un groupe booléen (après and, or, where, not, on) se déplie, tout autre
   * groupe se réduit à « ‹n› », son numéro, pour retrouver une sous-requête. */
  vue(debut: number, fin: number): { v: string; groupes: [number, number][] } {
    let v = ''
    const groupes: [number, number][] = []
    let i = debut
    while (i < fin) {
      const j = this.t[i] === '(' ? this.paires.get(i) : undefined
      if (j !== undefined) {
        if (BOOLEEN.test(v)) {
          const dedans = this.vue(i + 1, Math.min(j, fin))
          const base = groupes.length
          groupes.push(...dedans.groupes)
          v += '(' + dedans.v.replace(/‹(\d+)›/g, (_, n: string) => `‹${Number(n) + base}›`) + ')'
        } else {
          groupes.push([i + 1, Math.min(j, fin)])
          v += `‹${groupes.length - 1}›`
        }
        i = j + 1
        continue
      }
      v += this.t[i]
      i++
    }
    return { v, groupes }
  }

  /** Une ancre : une égalité sur un identifiant, `is null`, ou `in (…)` / `= (…)` d'une liste ou d'une sous-requête
   * elle-même ancrée. */
  ancree(debut: number, fin: number): boolean {
    const { v, groupes } = this.vue(debut, fin)
    if (EGAL.test(v) || NUL.test(v)) return true
    for (const m of v.matchAll(/‹(\d+)›/g)) {
      if (!DANS.test(v.slice(0, m.index))) continue
      const [gd, gf] = groupes[Number(m[1])]
      const contenu = this.t.slice(gd, gf).trim()
      if (/^select\b/i.test(contenu) ? this.ancree(gd, gf) : LISTE.test(contenu)) return true
    }
    return false
  }

  /** Les tables que la sélection lit à son niveau, hors des fonctions, des CTE et du catalogue. */
  sources(debut: number, fin: number): string[] {
    const { v } = this.vue(debut, fin)
    return [...v.matchAll(SOURCE)]
      .filter(([, schema, nom, appel]) => !appel && !this.ctes.has(nom.toLowerCase())
        && !CATALOGUE.has((schema ?? '').toLowerCase()) && !/^pg_/i.test(nom))
      .map(([, , nom]) => nom.toLowerCase())
  }
}

/** Les lectures « le premier » (`limit 1`) d'une table, et celles qui ne s'ancrent à aucune ligne connue de l'essai. */
function premiers(nom: string, texte: string): { lectures: number; fautes: string[] } {
  const t = sansCommentaires(texte)
  const lec = new Lecteur(t)
  const selects = [...t.matchAll(/\bselect\b/gi)].map((m) => m.index)
  let lectures = 0
  const fautes: string[] = []
  for (const m of t.matchAll(/\blimit\s+1\b/gi)) {
    const niveau = lec.prof[m.index]
    let debut: number | undefined
    for (let k = selects.length - 1; k >= 0; k--) {
      const s = selects[k]
      if (s >= m.index || lec.prof[s] !== niveau) continue
      if (!lec.vue(s, m.index).v.includes(';')) debut = s
      break
    }
    if (debut === undefined) continue
    const fin = m.index + m[0].length
    if (lec.sources(debut, fin).length === 0) continue
    lectures++
    if (!lec.ancree(debut, fin)) {
      const ligne = t.slice(0, debut).split('\n').length
      fautes.push(`${nom}:${ligne} : ${lec.vue(debut, fin).v.split(/\s+/).join(' ').slice(0, 160)}`)
    }
  }
  return { lectures, fautes }
}

// ── 4b. Un compte rendu « avant -> après » ──────────────────────────────────────────────────────────────────────────

const FLECHE = /\|\|\s*' -> '\s*\|\|/g
/** Les lignes entièrement en commentaire ne comptent pas : ce dépôt cite la forme fautive pour l'expliquer. */
const sansCommentairesPleins = (texte: string) => texte.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
/** Les flèches qui restent, chacune avec sa raison et son nombre : aucune ne rend un compte de toute la base. */
const FLECHES_ADMISES: Record<string, { nombre: number; raison: string }> = {
  'affectation.sql': { nombre: 1, raison: 'les lignes du relevé du dossier `test` seul, avant et après' },
  'dossierPermanent.sql': { nombre: 2, raison: "ce que deux fonctions prennent et rendent, lu au catalogue" },
  'revisionSoldes.sql': { nombre: 1, raison: "ce qu'une fonction prend et rend, lu au catalogue" },
  'ventesFacturees.sql': { nombre: 1, raison: "le réglage d'un dossier jetable de l'essai, avant et après" },
}
const fleches = (texte: string) => [...sansCommentairesPleins(texte).matchAll(FLECHE)].length

// ── 5. Un geste que l'outil de la production refuse ─────────────────────────────────────────────────────────────────
// L'outil d'exécution de la production joue sous un rôle de l'API qui n'est pas super-utilisateur : un essai qui règle
// `session_replication_role`, désactive TOUS les déclencheurs d'une table (ceux des clés étrangères compris), prend le rôle
// `postgres` ou `supabase_admin`, crée une extension, ouvre une autre session (dblink), touche au réglage du serveur ou
// arrête un processus s'y voit refuser (42501), ou ne s'y joue pas. Le 25/12/2026, gardesDeLaValidation.sql y a été refusé :
// rangé en production, il ne disait pas la phrase de la réplique. Lire un réglage (`current_setting`) reste permis, comme
// l'impersonation (`set local role authenticated`, `request.jwt.claims`) et un `disable trigger` nommé ou `user`, que le
// propriétaire des tables peut. Les commentaires ne comptent pas.
const GESTES_INTERDITS: [string, RegExp][] = [
  ['session_replication_role réglé', /\bset\s+(?:local\s+|session\s+)?session_replication_role\b|set_config\s*\(\s*'session_replication_role'/gi],
  ['tous les déclencheurs désactivés', /\bdisable\s+trigger\s+all\b/gi],
  ['un rôle de super-utilisateur pris', /\bset\s+(?:local\s+|session\s+)?role\s+(?:postgres|supabase_admin)\b|\bsession\s+authorization\b/gi],
  ['une extension créée', /\bcreate\s+extension\b/gi],
  ['une autre session ouverte', /\bdblink\w*\s*\(/gi],
  ['le réglage du serveur', /\balter\s+system\b/gi],
  ['un programme lancé', /\b(?:from|to)\s+program\b/gi],
  ['un processus arrêté', /\bpg_(?:terminate|cancel)_backend\s*\(/gi],
]
function gestesInterdits(nom: string, texte: string): string[] {
  const t = sansCommentaires(texte)
  const fautes: string[] = []
  for (const [geste, r] of GESTES_INTERDITS)
    for (const m of t.matchAll(r)) fautes.push(`${nom}:${t.slice(0, m.index).split('\n').length} : ${geste}`)
  return fautes
}

describe('les essais de la base, rejoués en production', () => {
  it('chaque fichier se classe par sa forme, la règle que le banc lit aussi', () => {
    expect(CLASSEMENT.inconnus).toEqual([])
    // Six essais de réplique seulement : un de plus est un essai que le banc ne rejoue plus — à regarder avant. Le filet de la
    // validation devant la caisse (la relecture du 01/11/2026), rejoué SÛR par le banc le même jour et réécrit dans la forme
    // des essais joués en production, les a quittés (HISTORIQUE.md, « LE BANC DU LEURRE SUR LES ESSAIS DU 01/11/2026 (C8,
    // FEC22B, LE FILET) »). Le sixième, devisSuppression, est entré le 04/11/2026 avec l'épreuve des migrations des devis
    // (étape P5) : il supprime des devis, des liens et un dossier, et porte la garde ESSAI_HORS_REPLIQUE de caisseSuppression.
    // Le septième, traceDesDroitsSuppression, le 05/11/2026 (étape P1-trace) : il retire des accès et un dossier, sous la même
    // garde.
    // Le huitième, situationsPublieesMutations, le 06/11/2026 (étape C4a) : il plante huit défauts dans la migration (deux de
    // plus après la relecture de sécurité du même jour), chacun le temps d'une transaction annulée, et rejoue l'essai par
    // `\ir` — sous la même garde.
    // Le dixième, deuxFacteurs, le 07/11/2026 (C7, second temps, migration `deux_facteurs_exiges`) : il pose des facteurs
    // et des sessions dans auth, et `retirer_second_facteur` en supprime — tout se défait par sous-transaction, mais une
    // suppression jouée en production y serait retenue. Son catalogue se rejoue partout : le bloc DF de rls.sql.
    // Le douzième, dossierDuCabinet, le 11/11/2026 (LM1, migration `dossier_du_cabinet`) : il supprime un dossier jetable (le
    // geste du super-administrateur qui retire un cabinet), sous la garde ESSAI_HORS_REPLIQUE.
    // Le neuvième, droitsHorsRls, le 06/11/2026 (relecture de sécurité, migration `droits_hors_rls`) : il tente, sous chaque
    // profil, de vider chaque table, d'y poser un déclencheur, une clé étrangère et un REINDEX — des verrous forts —, sous
    // la même garde.
    // Le onzième, pieceFigeeDansLeStockage, le 10/11/2026 (ligne 44, INAL1, migration `piece_figee_dans_le_stockage`) : il
    // supprime des lignes de `storage.objects` sous le réglage de l'API et altère la fonction de la policy, sous la même
    // garde. Son catalogue et son prédicat, jugé sans supprimer, se rejouent partout : le bloc PF de rls.sql.
    // Le treizième, comptesBancairesSuppression, le 11/11/2026 (ligne 26.6, MCB1, migration `comptes_bancaires`) : il retire
    // des comptes bancaires et un dossier, sous la même garde.
    // Le quatorzième, lettresDeMission, le 11/11/2026 (LM4, migration `lettres_de_mission`) : il désigne le dossier du
    // cabinet et supprime en dernier un dossier jetable, sous la même garde. Son catalogue se rejoue partout : le bloc LM de rls.sql.
    // Le quinzième, adresseDesAccesRetiresSuppression, le 11/11/2026 (P1T-E2, migration `adresse_des_acces_retires`) : il
    // retire des accès et un dossier, sous la même garde ; son compagnon se joue en production.
    // Le seizième, originalDUnImport, le 11/11/2026 (A8D2A-Q1, migration `originaux_retenus_par_leur_import`) : il supprime
    // des fichiers du seau des ventes et des dossiers, sous la même garde. Ses prédicats se rejouent partout : le bloc OR de rls.sql.
    // Le dix-septième, honorairesFactures, le 11/11/2026 (LM7, migration `honoraires_factures`) : il désigne le dossier du
    // cabinet, y valide des factures et des avoirs, et supprime des brouillons, sous la même garde. Son catalogue se rejoue
    // partout : le bloc HF de rls.sql.
    // Le dix-huitième, departDuClient, le 11/11/2026 (INAL5, migration `depart_du_client`) : il supprime des dossiers
    // jetables, sous la même garde. Son catalogue et ses lectures se rejouent partout : le bloc DP de rls.sql.
    // Le dix-neuvième, depotDesHonoraires, le 11/11/2026 (LM8, migration `depot_des_honoraires`) : il désigne le dossier du
    // cabinet, y valide des factures, range des fichiers dans le seau des pièces, retire une pièce et supprime deux dossiers,
    // sous la même garde. Son catalogue se rejoue partout : le bloc HD de rls.sql.
    // Le vingtième, fichesLieesAuxDossiers, le 11/11/2026 (LM3, migration `fiche_liee_au_dossier_du_client`) : il désigne
    // le dossier du cabinet, crée un cabinet et retire un dossier, sous la même garde. Son catalogue se rejoue partout : le
    // bloc FL de rls.sql.
    // Le vingt et unième, documentsCabinetSuppression, le 11/11/2026 (B2, migration `documents_et_demandes`) : il supprime
    // des fichiers du seau, des pièces, des lignes et un dossier jetable, sous la même garde. documentsCabinet.sql, lui, se
    // joue en production (aucune suppression), et son catalogue aussi : le bloc DM de rls.sql.
    // Le vingt-deuxième, missionsDuClient, le 11/11/2026 (LM5-Q2, migration `missions_du_client`) : il désigne le dossier
    // du cabinet, crée un cabinet et change le cabinet d'un dossier, sous la même garde. Son catalogue et ses profils se
    // rejouent partout : le bloc MV de rls.sql.
    // Le vingt-troisième, saisies2035e, le 11/11/2026 (ligne 48, migration `saisies_2035e`) : il prend le membre d'équipe
    // fictif de la réplique, que la production n'a pas. Son catalogue et ses profils se rejouent partout : le bloc SE de rls.sql.
    // Le vingt-quatrième, lettresDuClient, le 12/11/2026 (LM6, migration `lettres_du_client`) : il désigne le dossier du
    // cabinet, suspend la garde des modèles et change le cabinet d'un dossier, sous la même garde. Son catalogue et ses
    // profils se rejouent partout : le bloc LC de rls.sql.
    // Le vingt-cinquième, modeleDuCabinetSuppression, le 12/11/2026 (PC5, migration `modele_de_plan_du_cabinet`) : il porte
    // des instructions de retrait, que l'outil de la production retient.
    // Le vingt-sixième, operationsDInventaire, le 12/11/2026 (INV2, migration `operations_d_inventaire`) : il crée des
    // dossiers, des pièces, des à-nouveaux et un exercice validé fictifs, et retire ce qu'il a écrit. Son catalogue et ses
    // profils se rejouent partout : le bloc IV de rls.sql.
    // Le vingt-septième, stocks, le 12/11/2026 (LIA2, migration `stocks_de_cloture`) : il change le modèle comptable d'un
    // dossier, écrit des à-nouveaux et mute des fonctions. Son catalogue et ses profils se rejouent partout : le bloc ST de rls.sql.
    // Le vingt-huitième, exercicesDuDossier, le 12/11/2026 (ligne 42, EXD2, migration `exercices_du_dossier`) : il prend le
    // membre d'équipe fictif de la réplique, pose une validation, et sa batterie appelle les lectures dix-huit mille fois. Son
    // catalogue et ses profils se rejouent partout : le bloc EX de rls.sql.
    // Le vingt-neuvième, cheminsDansLeurDossier, le 12/11/2026 (CFCS-Q1, migration `chemin_dans_son_dossier`) : il insère
    // des pièces et des documents sous des chemins fautifs, qu'il annule. Ses trois contraintes se relisent au catalogue
    // partout (signature.sql, famille des contraintes).
    // Le trentième, provisions, le 12/11/2026 (INV4, migration `provisions`) : il écrit des à-nouveaux et un exercice validé,
    // supprime un dossier et mute des fonctions et une policy. Son catalogue et ses profils se rejouent partout : le bloc PV
    // de rls.sql.
    // Le trente et unième, affectationDuResultat, le 12/11/2026 (AFF2, migration `affectation_du_resultat`) : il crée des
    // dossiers, écrit des à-nouveaux, des écritures et des exercices validés, mute des fonctions et un déclencheur. Son
    // catalogue et ses profils se rejouent partout : le bloc AF de rls.sql.
    // Le trente-deuxième, validationDeLInventaire, le 12/11/2026 (ligne 35, INV3, migration `validation_de_l_inventaire`) : il
    // crée des dossiers, des régularisations, des déclarations et des exercices validés, falsifie des écritures et mute des
    // fonctions. Son catalogue et ses profils se rejouent partout : le bloc ID de rls.sql.
    // Le trente-troisième, comptePropreHorsDesExercicesValides, le 15/11/2026 (ligne 26.6, MCB6Q2-Q1, migration
    // `compte_propre_hors_des_exercices_valides`, en production depuis le 27/11/2026, 256) : il crée des dossiers et des exercices validés fictifs, suspend un déclencheur
    // de `dossiers` le temps d'une sous-transaction et mute la fonction du filet. Son catalogue se relit partout (signature.sql,
    // familles des fonctions et des déclencheurs) ; il ne touche à aucune policy.
    // Le trente-quatrième, hausseDuChiffreDAffairesSuppression, le 15/11/2026 (l'alerte de hausse du chiffre d'affaires,
    // migration `hausse_du_chiffre_d_affaires`) : il retire une marque, un seuil et un dossier jetable, sous la garde
    // ESSAI_HORS_REPLIQUE ; son compagnon, hausseDuChiffreDAffaires.sql, se joue en production (aucune suppression).
    // Le trente-cinquième, ecrituresLibres, le 17/11/2026 (EL2, migration `ecritures_libres`) : il crée des dossiers, des pièces,
    // des à-nouveaux et un exercice validé fictifs, et mute des fonctions et une garde. Son catalogue et ses profils se
    // rejoueront partout par le bloc de rls.sql que pose EL8 ; jusque-là, l'essai seul, sur une réplique.
    // Le trente-sixième, associationPaiementsAssuranceMaladieSuppression, le 17/11/2026 (NOE5, la migration de
    // l’association des paiements de l’assurance maladie) : il retire une association en direct, un mouvement, un paiement, un import
    // et un dossier jetable, sous la garde ESSAI_HORS_REPLIQUE ; son compagnon, associationPaiementsAssuranceMaladie.sql, se
    // joue en production (aucune suppression).
    // Le trente-septième, optionsDesCabinetsEnCours, le 19/11/2026 (OPT1, migration `options_des_cabinets`) : il pose, sans
    // leurs gardes (`session_replication_role`), un envoi resté sans issue connue et un paiement de l'assurance maladie associé,
    // pour éprouver l'extinction gardée ; son compagnon, optionsDesCabinets.sql, se joue en production (la migration y est
    // depuis le 19/11/2026, 244), et son catalogue
    // aussi : le bloc OC de rls.sql.
    // Le trente-huitième, facturesAssuranceMaladieSuppression, le 19/11/2026 (BOR3, la migration du facturé à l'assurance
    // maladie) : il retire en direct une clé, une empreinte, un total, un import et un dossier jetable, sous la garde
    // ESSAI_HORS_REPLIQUE ; son compagnon, facturesAssuranceMaladie.sql, se joue en production (aucune suppression).
    // Le trente-neuvième, contrePassationDesEcrituresLibres, le 24/11/2026 (EL7, migration `contre_passation_des_ecritures_libres`,
    // en production depuis le 25/11/2026, 251) : il crée des dossiers, des écritures libres et des exercices validés fictifs, suspend les déclencheurs d'une table
    // le temps d'une sous-transaction, mute des fonctions, une garde et une contrainte. Ce qui contourne la RLS se rejoue partout :
    // le bloc XL de rls.sql.
    // Le quarantième, reglagesDExport, le 24/11/2026 (EXP-Q4, migration `reglages_d_export`, en production depuis le 25/11/2026,
    // 252) : il crée des dossiers
    // fictifs, écrit en direct sous le propriétaire, et mute la fonction, la garde, deux policies et la liste fermée. Son
    // catalogue et ses profils se rejouent partout : le bloc RX de rls.sql.
    // Le quarante et unième, fichierCiteParUneEcritureLibre, le 25/11/2026 (la relecture adverse de 251 à 253, migration
    // `fichier_cite_par_une_ecriture_libre`, en production depuis le 26/11/2026, 254) : il retire des lignes de `storage.objects` comme l'API du stockage, et mute
    // `fichier_fige` ; le catalogue de la fonction se rejoue partout : le bloc PF de rls.sql.
    // Le quarante-deuxième, ouvertureSuivanteALaValidation, le 27/11/2026 (MCBR-Q2, migration `ouverture_suivante_a_la_validation`,
    // en production depuis le 27/11/2026, 261) : il crée des dossiers, des comptes, des relevés et des exercices validés fictifs,
    // rend les contraintes immédiates pour simuler la fin de la transaction, et mute la fonction et le déclencheur du filet. Son catalogue se relit partout
    // (signature.sql, familles des fonctions et des déclencheurs) ; il ne touche à aucune policy.
    // Le quarante-troisième, remplacementDesJourneesAssuranceMaladieSuppression, le 27/11/2026 (NOE4R-Q2, migration
    // `remplacement_des_journees_assurance_maladie`, en production depuis le 29/11/2026, 266) : il retire en direct une trace, un import et un dossier jetable, sous
    // la garde ESSAI_HORS_REPLIQUE ; son compagnon, remplacementDesJourneesAssuranceMaladie.sql, se joue en production (aucune
    // suppression), et la lecture de la trace se rejoue partout : le bloc RJ de rls.sql.
    // Le quarante-quatrième, banquePartageeALaValidation, le 27/11/2026 (MCBR2-Q2, migration `banque_partagee_a_la_validation`,
    // en production depuis le 28/11/2026, 264) : comme celui de MCBR-Q2, il crée des dossiers, des comptes, des relevés et des exercices validés fictifs, rend les
    // contraintes immédiates et mute la fonction et le déclencheur du filet. Son catalogue se relit partout (signature.sql) ; il ne
    // touche à aucune policy.
    // Le quarante-cinquième, honorairesRestaures, le 28/11/2026 (HR-Q1, migration `honoraires_restaures_avant_la_designation`,
    // en production depuis le 29/11/2026, 267) : il insère un dossier, une facture validée, un lien et un dépôt par la porte de la restauration, puis désigne le
    // dossier du cabinet de la réplique, sous la garde ESSAI_HORS_REPLIQUE. Son catalogue se rejoue partout : les blocs HF et HD
    // de rls.sql.
    // Le quarante-sixième, honorairesDeLaChaine, le 29/11/2026 (LM7R-Q1 (A), migration `un_jour_de_forfait_pour_toute_la_chaine`,
    // en production depuis le 29/11/2026, 268) : il désigne le dossier du cabinet de la réplique, y crée des brouillons d'honoraires et en supprime un, sous la
    // garde ESSAI_HORS_REPLIQUE. Son catalogue se rejoue partout : le bloc HF de rls.sql.
    // Les quarante-septième à quarante-neuvième, le 29/11/2026 (VERS-Q1, SAUVQ1-Q1, RGPD5-Q1 et Q2 ; les migrations
    // `sauvegardes_telechargees`, en production depuis le 29/11/2026, 269 ; `purges_de_minimisation`, depuis le 29/11/2026, 270 ;
    // `version_tenue_par_la_base`, depuis le 30/11/2026, 271) : versionTenueParLaBase
    // insère un dossier, ses lignes et une ligne validée du brouillon, ses déclencheurs écartés le temps de l'insérer ;
    // sauvegardesTelechargees insère un dossier et affecte le membre d'essai ; purgesDeMinimisationSuppression insère des
    // exercices validés, des imports et des conversations, puis en retire par les deux purges.
    // Le cinquantième, versionDesReperes, le 30/11/2026 (RETVERS-Q1, la migration préparée
    // `version_tenue_des_reperes_et_du_previsionnel`) : il insère un dossier, ses repères, un poste et un prévisionnel, et un
    // repère dans le dossier du client d'essai, écarte un déclencheur le temps de poser les versions d'hier, et plante une garde
    // le temps d'une mutation ; sans la migration, sa seule ligne 0 dit « EN ATTENTE ».
    // Le cinquante et unième, depotOrphelinDuClient, le 01/12/2026 (DEPOT-CLIENT-Q1 (A), la migration
    // `orphelin_du_depot_du_client`, en production depuis le 01/12/2026, 276, collée) : il retire des lignes de `storage.objects` sous le réglage de l'API, insère un compte jetable
    // dans `auth.users` et mute la policy du déposant et `fichier_designe` ; sans la migration, sa ligne 0 rejoue le défaut (le
    // client ne retire pas son propre orphelin) et dit « EN ATTENTE ». Son catalogue et son prédicat se rejouent partout : le
    // bloc OD de rls.sql.
    // Deux de plus le 02/12/2026 (le contrôle de la sécurité de la base à 277) : fonctionsDuDossierParDAutres sème un cabinet
    // d'ailleurs et son chef (`auth.users`, `cabinet_admins`) et remplace, le temps d'une mutation,
    // `regler_seuil_du_chiffre_d_affaires` et `gere_la_caisse` ; citationsDansLeurDossier (CATDOS-Q1, la migration préparée
    // `citations_dans_leur_dossier`) écrit sur `test` des catégories, une nature, une échéance et une déclaration d'un autre
    // dossier et retire, le temps d'une mutation, la porte de `tiers_categories` et la garde des échéances ; sans la migration, sa seule ligne dit « EN ATTENTE ». Tous deux refusent de se jouer sans
    // le rôle `proprietaire`, que toute réplique porte, et annulent leur transaction.
    // Un de plus le même jour (CATDOS2-Q1) : citationsEntreDossiers part du catalogue (toute clé étrangère simple entre deux
    // tables qui portent un `dossier_id`), retire les contraintes CHECK de public et sème sous `session_replication_role` : il
    // refuse la base `postgres`, une base sans le rôle `proprietaire` et un appelant qui n'est pas superutilisateur, et annule
    // sa transaction.
    // Un de plus le même jour (la relecture adverse du premier jour d'un cabinet neuf) : cabinetNeuf sème un cabinet, son chef
    // et un comptable (`auth.users`, `cabinets`, `cabinet_admins`), crée un dossier sous la session du chef et mute, le temps
    // d'une mutation, une policy de `dossiers`, `plafonds_de_l_assistant`, un déclencheur ou une option ; il refuse de se jouer
    // sans le rôle `proprietaire` et annule sa transaction.
    // Un de plus le 04/12/2026 (EXP-Q3 (A), la migration préparée `exports_vers_un_logiciel`) : exportsVersUnLogiciel sème
    // quatre dossiers, en supprime un (la cascade de ses exports notés) et remplace, le temps d'une mutation, la fonction qui
    // note, sa garde et ses policies ; sans la migration, sa seule ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Deux de plus le 05/12/2026 (conception 63, SORTIE8 et SORTIE9, les préparées 33 et 34) : sortiesALaValidation sème un
    // dossier, son bien et sa sortie, pose des états que les gardes refusent sous `session_replication_role`, valide un exercice et
    // remplace, le temps d'une mutation, le filet ; biensSortisFiges sème deux biens et une sortie, pose un exercice validé,
    // retire la ligne d'un dossier sous `session_replication_role` (l'autre ordre de la cascade) et remplace, le temps d'une
    // mutation, les deux gardes ; sans leur migration, leur seule ligne dit « EN ATTENTE » ; tous deux annulent leur transaction.
    // Un de plus le 06/12/2026 (conception 63, la préparée 30 reprise) : lignesDesSorties sème un dossier, deux biens et leurs
    // sorties, valide un exercice, supprime une sortie et le dossier (les cascades) et remplace, le temps d'une mutation, la garde
    // des lignes d'une sortie, ses déclencheurs et l'écrivain ; sans la migration, sa seule ligne dit « EN ATTENTE » ; il annule
    // sa transaction.
    // Un de plus le 18/12/2026 (la relecture adverse des migrations 315 à 326) : profilsAdversesDesMigrationsRecentes sème un
    // cabinet et son chef (`auth.users`, `cabinets`, `cabinet_admins`), une ligne des contrôles du relevé, des e-mails et des
    // paramètres de facturation dans `test` et le dossier du client, fait entrer le client d'essai dans une équipe, et remplace,
    // le temps d'une mutation, deux fonctions, le déclencheur de la 324 et deux droits ; il refuse de se jouer sans le rôle
    // `proprietaire` et annule sa transaction.
    // Un de plus le 19/12/2026 (VALID-COTIS-Q1, la préparée 59 `cotisations_a_la_validation`) : cotisationsALaValidation sème un
    // dossier, ses échéances, ses mouvements, leurs écritures et des exercices validés, pose des états que les gardes refusent sous
    // `session_replication_role`, valide un exercice et remplace, le temps d'une mutation, le filet et son déclencheur ; sans la
    // migration, sa seule ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (MOUV-DATE-Q1, la préparée 61 `mouvement_ecrit_garde_sa_date`) : mouvementEcritGardeSaDate sème un
    // dossier, ses mouvements, leurs écritures et un exercice validé, pose un état que la garde refuse sous
    // `session_replication_role`, et remplace, le temps d'une mutation, la garde et son déclencheur ; sans la migration, sa seule
    // ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (MOUV-SUPPR-Q1, la préparée 62 `mouvement_lie_ne_se_supprime_pas`) : mouvementLieNeSeSupprimePas
    // sème un dossier, ses mouvements, leurs écritures et un exercice validé, pose des citations sous `session_replication_role`,
    // supprime des mouvements et des dossiers, et remplace, le temps d'une mutation, la garde et son déclencheur ; sans la
    // migration, sa seule ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (P3-INTEG, option A1, la 63 `piece_citee_par_une_ecriture_libre_figee`, préparée, puis collée le
    // 25/12/2026, 335 ; il reste de réplique) :
    // pieceCiteeParUneEcritureLibreFigee sème deux dossiers, leurs pièces et leurs écritures libres et valide un exercice, retire
    // des lignes de `storage.objects` comme l'API du stockage, supprime un dossier (la cascade, puis sous
    // `session_replication_role`), et remplace, le temps d'une mutation, la garde ou suspend son déclencheur ; la préparée 64 en
    // base, il suspend sa tenue de la date de dépôt le temps de juger la garde seule, et, le temps d'une mutation, la remplace ou
    // renomme son déclencheur (la relecture adverse du 20/12/2026) ; sans la migration, sa ligne 0 rejoue le défaut et dit
    // « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (P4-DATE, la 64 `date_de_depot_tenue_par_la_base`, préparée, puis collée le 24/12/2026, 334 ; il reste
    // de réplique) : dateDeDepotTenueParLaBase sème un
    // dossier jetable, ses pièces, ses documents, ses commentaires et leurs fichiers dans `storage.objects`, pose le client
    // d'essai en chef de cabinet, en membre affecté et en accès « Dossier » le temps de chaque étape, fige une pièce par une ligne
    // validée du brouillon (ses déclencheurs écartés le temps de l'insérer), et remplace, le temps d'une mutation, la tenue, un
    // déclencheur et `is_super_admin` ; sans la migration, sa seule ligne dit « EN ATTENTE » ; il refuse de se jouer sans le rôle
    // `proprietaire` et annule sa transaction.
    // Un de plus le 22/12/2026 (BANQUE-NEUF-Q1 (A), la préparée 69 `solde_d_ouverture_d_un_compte_ajoute`) :
    // soldeDOuvertureDUnCompteAjoute sème des dossiers jetables dans le cabinet de `test`, leurs comptes bancaires, leurs relevés
    // contrôlés, des exercices validés et une affectation du membre d'équipe des essais, valide un exercice, supprime un dossier (la
    // cascade), et remplace, le temps d'une mutation, la garde et les deux fonctions de la migration ou retire une de ses
    // contraintes ; sans la migration, sa seule ligne dit « EN ATTENTE » ; chaque étape s'annule dans sa sous-transaction.
    // Un de plus le 24/12/2026 (la préparée 70 `verrou_de_l_ouverture_eclatee`, la course de l'ouverture éclatée) :
    // verrouDeLOuvertureEclatee crée l'extension dblink dans un schéma à lui, ouvre trois sessions de plus, y sème et VALIDE des
    // dossiers jetables dans le cabinet de `test`, y fait cliquer le chef de cabinet sous la RLS dans deux transactions
    // concurrentes, copie un corps muté dans une fonction temporaire de chacune, puis retire les dossiers (la cascade), même sur
    // une partie interrompue ; sans la migration, sa ligne EN ATTENTE joue la course sur le corps d'hier ; il refuse de se jouer
    // sans le rôle `proprietaire` et annule sa propre transaction (ni l'extension ni le schéma ne restent).
    // Un de plus le même jour (COURSES-BASE-Q1 (A), la préparée 72 `empreinte_unique_au_dossier`, la course de deux dépôts du même
    // fichier) : empreinteUniqueAuDossier crée l'extension dblink dans un schéma à lui, ouvre trois sessions de plus, y sème des
    // dossiers jetables dans le cabinet de `test`, leurs pièces et leurs documents, ouvre au client d'essai un accès à l'un d'eux et
    // y pose son fichier dans `storage.objects`, fait déposer le chef de cabinet sous la RLS dans deux transactions concurrentes, joue
    // ses quatre mutations sur des tables d'un schéma jetable, puis retire les dossiers (la cascade) et le schéma, même sur une
    // partie interrompue ; sans la migration, sa ligne EN ATTENTE joue la course sur les tables d'hier ; il refuse de se jouer sans
    // le rôle `proprietaire` et annule sa propre transaction (ni l'extension ni le schéma ne restent).
    // Un de plus le 25/12/2026 (COURSES2-Q1 et Q2, l'établissement des courses de deux sessions, sans migration) :
    // coursesADeuxSessions crée l'extension dblink dans un schéma à lui, ouvre trois sessions de plus, y sème des dossiers jetables
    // dans le cabinet de `test`, leurs pièces, leurs mouvements, leur caisse et un accès « Caisse » du client d'essai, y fait écrire
    // le chef de cabinet et le client sous la RLS dans deux transactions concurrentes, puis retire les dossiers (la cascade), même
    // sur une partie interrompue ; il refuse de se jouer sans le rôle `proprietaire` et annule sa propre transaction (ni
    // l'extension ni le schéma ne restent).
    // Un de plus le même jour (COURSES2-Q1, la n° 74 `caisse_hors_des_pieces_reglees_par_le_releve`, préparée, puis appliquée par
    // l'outil le 27/12/2026, 338 ; il reste de réplique) :
    // caisseHorsDesPiecesRegleesParLeReleve sème un dossier jetable dans le cabinet de `test`, sa caisse, ses pièces, ses mouvements
    // et un accès « Caisse », « Dossier » et « Achats » du client d'essai, fait payer le chef de cabinet et le client sous la RLS,
    // chaque étape dans sa sous-transaction ; sans la migration, sa seule ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (VALID-RAPP-Q1, la 75 `rapprochements_des_pieces_a_la_validation`, préparée, puis appliquée par
    // l'outil le 25/12/2026, 337 ; il reste de réplique) :
    // rapprochementsDesPiecesALaValidation sème un dossier jetable, ses pièces, ses mouvements et ses écritures, valide des exercices,
    // pose une balance reprise, passe outre des gardes pour poser une facture source, un bien sans nature et un bien repris, et
    // falsifie la fonction et le déclencheur du filet.
    // Un de plus le même jour (VALID-RAPP-Q3, la 76 `banque_propre_des_pieces`, préparée, puis appliquée par l'outil le 25/12/2026,
    // 336 ; il reste de réplique) : banquePropreDesPieces sème deux dossiers
    // jetables, leurs comptes bancaires, leurs pièces et leurs mouvements, y fait écrire le chef de cabinet sous la RLS, chaque
    // écriture dans sa sous-transaction, et falsifie la garde pour ses mutations ; sans la migration, sa seule ligne dit « EN ATTENTE ».
    // Un de plus le 25/12/2026 (la préparée 101 `regles_du_cabinet_avec_lui`) : reglesDuCabinetAvecLui crée des cabinets, un dossier et des règles
    // fictifs, supprime des cabinets et falsifie la clé étrangère pour sa mutation ; sans la migration, sa seule
    // ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (la préparée 119 `reprise_d_acompte_differee`) : repriseDAcompteDifferee crée un cabinet, un dossier et deux
    // factures fictifs, leurs gardes suspendues le temps de l'insertion, supprime le dossier et falsifie la clé étrangère pour sa mutation ;
    // sans la migration, il dit « EN ATTENTE » et que le défaut se reproduit ; il annule sa transaction.
    // Un de plus le 25/12/2026 (les courses de deux sessions étendues, et la préparée 122 `courses_de_la_chronologie_et_des_demandes`) :
    // coursesADeuxSessionsEtendues crée l'extension dblink dans un schéma à lui, ouvre trois sessions de plus, y sème des dossiers
    // jetables dans le cabinet de `test`, leurs factures, encaissements, pièces, mouvements, demandes, notes de frais, échéances et un
    // accès du client d'essai, y fait écrire le chef de cabinet et le client sous la RLS dans deux transactions concurrentes, valide
    // des exercices, puis retire les dossiers (la cascade, sous la session du chef super-administrateur), même sur une partie
    // interrompue ; il refuse de se jouer sans le rôle `proprietaire` et annule sa propre transaction (ni l'extension ni le schéma ne
    // restent).
    // Un de plus le même jour (IMPORT-COMPTE-Q1 (A), la préparée 128 `retrait_d_un_import_de_releve`) : retraitDUnImportDeReleve sème un
    // dossier jetable dans le cabinet de `test`, deux comptes, des relevés, leurs mouvements et un exercice validé, y fait retirer le chef
    // de cabinet et un membre de l'équipe sous la RLS, chaque étape dans sa sous-transaction, supprime le dossier, et falsifie la fonction
    // et la garde de sa trace ; sans la migration, sa seule ligne dit « EN ATTENTE » ; il annule sa transaction.
    // Un de plus le même jour (PATIENT-SQL-Q1, la n° 140 `refus_sans_tiers`, préparée, puis collée le 29/12/2026, 343 ; il reste de réplique) : refusSansTiers sème un dossier jetable dans le
    // cabinet de `test`, ses pièces et un mouvement, y fait régler le chef de cabinet sous la RLS, chaque appel dans sa
    // sous-transaction, et falsifie `regler_pieces_par_mouvement` pour ses mutations ; sans la migration, il dit « EN ATTENTE » et que
    // le défaut se reproduit ; il annule sa transaction.
    // Un de plus le 25/12/2026 (l'ordre physique des lignes d'un dossier qu'on supprime, sans migration) :
    // suppressionDUnDossierDansLesDeuxOrdres crée un cabinet et un dossier fictifs, les sème gardes et clés suspendues
    // (`session_replication_role`), réécrit des lignes pour les placer dans l'ordre voulu, supprime le dossier sous la session du
    // super-administrateur et le cabinet sous la clé du service, et falsifie la clé de la reprise d'un acompte pour sa mutation ;
    // sans la 119 ou la 101, il dit « EN ATTENTE » et que leur défaut se reproduit, et lui seul ; il annule sa transaction.
    // Un de plus le même jour (BIENREPRIS-Q1 (C), la n° 131 `paiement_de_la_dette_reprise`, préparée, puis collée le 29/12/2026, 344 ; il reste de réplique) : paiementDeLaDetteReprise sème un
    // dossier jetable dans le cabinet de `test`, sa balance reprise, la facture d'un bien repris, son bien et des mouvements, valide
    // des exercices, passe outre des gardes pour poser un bien et des lignes falsifiées, et falsifie la fonction et le filet ; sans la
    // migration, sa seule ligne dit qu'il attend ; il annule sa transaction.
    // Un de plus le même jour (PATIENTSQL-Q2, la n° 141 `refus_sans_nom_de_fichier`, préparée, puis appliquée par l'outil le 29/12/2026, 345 ; il reste de réplique) : refusSansNomDeFichier sème un dossier
    // jetable dans le cabinet de `test`, ses factures reprises, ses pièces et ses mouvements, y fait jouer le chef de cabinet sous la
    // RLS chaque refus des six fonctions qu'elle remplace, dont la suppression d'une pièce citée, chaque geste dans sa
    // sous-transaction, et les falsifie pour ses mutations ; sans la migration, il dit « EN ATTENTE » et que le défaut se reproduit ;
    // il annule sa transaction.
    // Un de plus le 28/12/2026 (PATIENTSQL-Q3 (A), la n° 205 `refus_sans_numero_de_reprise`, après la 141, préparée, puis appliquée par l'outil le 29/12/2026, 346 ; il reste de réplique) :
    // refusSansNumeroDeReprise sème un dossier jetable basculé dans le cabinet de `test`, y importe quatre factures reprises dont
    // le numéro porte un nom, y fait jouer le chef de cabinet sous la RLS chaque refus des trois fonctions qu'elle remplace, dont la
    // suppression d'une pièce citée, chaque geste dans sa sous-transaction, et les falsifie pour ses mutations ; sans la migration,
    // il dit « EN ATTENTE » et que le défaut se reproduit ; il annule sa transaction.
    // Un de plus le 28/12/2026 (PATIENTSQL-Q5 (A), la n° 216 `refus_sans_numero_des_reprises`, indépendante, préparée, puis collée le 29/12/2026, 351 ; il reste de réplique) :
    // refusSansNumeroDesReprises sème un dossier jetable basculé dans le cabinet de `test` et l'accès « Ventes » du client d'essai,
    // y importe des factures reprises dont le numéro porte un nom, y fait jouer le chef de cabinet sous la RLS (et le client, pour
    // une facture qui continue une série) chaque refus des quatre fonctions qu'elle remplace, dont la suppression d'une facture
    // reprise et le retrait d'un import, chaque geste dans sa sous-transaction, et les falsifie pour ses mutations ; sans la
    // migration, il dit « EN ATTENTE » et que le défaut se reproduit ; il annule sa transaction.
    // Un de plus le 29/12/2026 (PATIENTSQL-Q6 (A), la préparée 217 `refus_sans_numero_des_avoirs_de_reprise`, indépendante) :
    // refusSansNumeroDesAvoirsDeReprise sème un dossier jetable basculé dans le cabinet de `test`, y importe deux factures reprises
    // dont le numéro porte un nom, y fait jouer le chef de cabinet sous la RLS l'avoir de chacune, chaque geste dans sa
    // sous-transaction, et falsifie `enregistrer_facture` pour ses mutations ; sans la migration, il dit « EN ATTENTE » et que le
    // défaut se reproduit ; il annule sa transaction.
    // Un de plus le 01/01/2027 (prep-16#2, la préparée 16 `provisions`, INV4, reprise) : evaluationsDeProvisionADeuxSessions
    // sème, par trois sessions de plus (dblink), des dossiers jetables dans le cabinet de `test`, y fait évaluer une provision et
    // retirer sa précédente par le chef de cabinet sous la RLS dans des transactions concurrentes, copie le corps muté dans une
    // fonction temporaire pour ses mutations, puis retire les dossiers, même sur une partie interrompue ; sans la migration, sa
    // seule ligne dit qu'il attend ; il annule sa propre transaction.
    // Un de plus le 29/12/2026 (PATIENTSQL-Q7 (A), la préparée 218 `refus_sans_numero_au_plafond_d_un_avoir`, après la 217) :
    // refusSansNumeroAuPlafondDUnAvoir sème un dossier jetable basculé dans le cabinet de `test`, y importe une facture reprise dont
    // le numéro porte un nom et son avoir repris, y fait valider une facture de l'application et jouer au chef de cabinet sous la
    // RLS l'avoir de l'une et de l'autre au-delà de ce qui leur reste, chaque geste dans sa sous-transaction, et falsifie
    // `enregistrer_facture` pour ses mutations ; sans la migration, il dit « EN ATTENTE » et que le défaut se reproduit ; il annule
    // sa transaction.
    // Un de plus le 28/12/2026 (PATIENTSQL-Q2 (A), la n° 204 `refus_sans_nom_de_contact`, préparée, puis
    // appliquée par l'outil le même jour, 342 ; il reste de réplique) : refusSansNomDeContact sème trois
    // dossiers jetables dans le cabinet de `test`, désigne l'un dossier du cabinet, y range des contacts sous la session du chef de
    // cabinet, chaque refus provoqué dans sa sous-transaction, et falsifie les deux fonctions pour ses mutations ; sans la migration,
    // il dit « EN ATTENTE » et que le défaut se reproduit ; il annule sa transaction.
    // Un de plus le 28/12/2026 (COURSES3-Q1 (A), la n° 192 `reunion_des_echeances_de_cotisation`, préparée, puis collée le 29/12/2026, 350) :
    // reunionDesEcheancesADeuxSessions sème, par trois sessions de plus (dblink), des dossiers jetables dans le cabinet de `test` et
    // leurs échéances, y fait réunir le chef de cabinet sous la RLS dans des transactions concurrentes, pose deux copies falsifiées de
    // la fonction dans un schéma jetable, puis retire les dossiers et le schéma, même sur une partie interrompue ; sans la migration,
    // sa seule ligne dit qu'il attend ; il annule sa propre transaction. Son jumeau d'une session, reunionDesEcheancesDeCotisation, se
    // joue en production (ses étapes s'annulent, aucune instruction de suppression).
    // Un de plus le 28/12/2026 (COURSES3-Q2 (A), la n° 215 `retrait_d_une_echeance_de_cotisation`, préparée, puis collée le 29/12/2026, 352) :
    // retraitDUneEcheanceADeuxSessions sème, par trois sessions de plus (dblink), des dossiers jetables dans le cabinet de `test`,
    // leurs échéances et un prélèvement, y fait changer, réunir, rapprocher et retirer le chef de cabinet sous la RLS dans des
    // transactions concurrentes, pose deux copies falsifiées de la fonction dans un schéma jetable, puis retire les dossiers et le
    // schéma, même sur une partie interrompue ; sans la migration, sa seule ligne dit qu'il attend ; il annule sa propre transaction.
    // Son jumeau d'une session, retraitDUneEcheanceDeCotisation, se joue en production (ses étapes s'annulent, aucune instruction de
    // suppression).
    // Un de plus le 01/01/2027 (prep-18#1 et prep-18#2, la préparée 18 EXD2 `exercices_du_dossier`, l'ordre de ses verrous) :
    // exercicesDuDossierADeuxSessions crée l'extension dblink dans un schéma à lui, ouvre trois sessions de plus, y sème et VALIDE des
    // dossiers jetables dans le cabinet de `test` et leur premier exercice, y fait basculer, déclarer, supprimer, réécrire et changer
    // une clôture au chef de cabinet sous la RLS dans des transactions concurrentes, remplace le temps de deux mutations la garde de
    // la bascule dans la transaction d'une session, qui l'annule, et copie un corps muté dans une fonction temporaire, puis retire les
    // dossiers (la cascade), même sur une partie interrompue ; sans la préparée, sa ligne EN ATTENTE ; il refuse de se jouer sans le
    // rôle `proprietaire` et annule sa propre transaction (ni l'extension ni le schéma ne restent). Son jumeau d'une session,
    // exercicesDuDossier, reste de réplique (son en-tête).
    // Six de plus le 25/12/2026, rangés par leur en-tête sans changer une instruction : gardesDeLaValidation, joué en production
    // par l'outil, s'y est vu refuser `session_replication_role` (42501) — un réglage que seul le super-utilisateur pose ; les
    // quatre autres qui le règlent (validationExercice, reportDesSoldes, empreinteDesExercices, identifiantDuFichierEreporting)
    // ne s'y jouaient pas davantage, et le banc ne les rejouait que comme cas particuliers « super » ; ecartsDeReglement disait
    // « sur la réplique seulement », une forme que la règle ne lit pas (il retire ce qu'il écrit). Le garde des gestes plus bas
    // tient la règle d'ici.
    expect(Object.entries(CLASSEMENT.replique).map(([e, q]) => `${e} (${q})`)).toEqual([
      'adresseDesAccesRetiresSuppression (son en-tête)', 'affectationDuResultat (son en-tête)', 'associationPaiementsAssuranceMaladieSuppression (son en-tête)', 'banquePartageeALaValidation (son en-tête)', 'banquePropreDesPieces (son en-tête)', 'biensSortisFiges (son en-tête)', 'cabinetNeuf (son en-tête)', 'caisseHorsDesPiecesRegleesParLeReleve (son en-tête)', 'caisseSuppression (son en-tête)', 'cheminsDansLeurDossier (son en-tête)', 'citationsDansLeurDossier (son en-tête)', 'citationsEntreDossiers (son en-tête)', 'comptePropreHorsDesExercicesValides (son en-tête)', 'comptesBancairesSuppression (son en-tête)', 'consommationsDeLAssistantSuppression (son en-tête)', 'contrePassationDesEcrituresLibres (son en-tête)', 'cotisationsALaValidation (son en-tête)', 'coursesADeuxSessions (son en-tête)', 'coursesADeuxSessionsEtendues (son en-tête)', 'dateDeDepotTenueParLaBase (son en-tête)', 'departDuClient (son en-tête)', 'depotDesHonoraires (son en-tête)', 'depotOrphelinDuClient (son en-tête)', 'deuxFacteurs (son en-tête)',
      'devisSuppression (son en-tête)', 'documentsCabinetSuppression (son en-tête)', 'dossierDuCabinet (son en-tête)', 'droitsHorsRls (son en-tête)', 'ecartsDeReglement (son en-tête)', 'ecrituresLibres (son en-tête)', 'empreinteDesExercices (son en-tête)', 'empreinteUniqueAuDossier (son en-tête)', 'evaluationsDeProvisionADeuxSessions (son en-tête)', 'exercicesDuDossier (son en-tête)', 'exercicesDuDossierADeuxSessions (son en-tête)', 'exportsVersUnLogiciel (son en-tête)', 'facturesAssuranceMaladieSuppression (son en-tête)', 'fichesLieesAuxDossiers (son en-tête)', 'fichierCiteParUneEcritureLibre (son en-tête)', 'fonctionsDuDossierParDAutres (son en-tête)',
      'frontiereDesEncaissements (son en-tête)', 'gardesDeLaValidation (son en-tête)', 'hausseDuChiffreDAffairesSuppression (son en-tête)', 'honorairesDeLaChaine (son en-tête)', 'honorairesFactures (son en-tête)', 'honorairesRestaures (son en-tête)', 'identifiantDuFichierEreporting (son en-tête)', 'lettresDeMission (son en-tête)', 'lettresDuClient (son en-tête)', 'lignesDesSorties (son en-tête)',
      'logoDesFacturesSuppression (son en-tête)', 'missionsDuClient (son en-tête)', 'modeleDuCabinetSuppression (son en-tête)', 'mouvementEcritGardeSaDate (son en-tête)', 'mouvementLieNeSeSupprimePas (son en-tête)', 'objetsDAilleurs (son en-tête)', 'operationsDInventaire (son en-tête)', 'optionsDesCabinetsEnCours (son en-tête)', 'originalDUnImport (son en-tête)', 'ouvertureSuivanteALaValidation (son en-tête)', 'paiementDeLaDetteReprise (son en-tête)', 'paiementDeLaDetteRepriseADeuxSessions (son en-tête)', 'pieceCiteeParUneEcritureLibreFigee (son en-tête)', 'pieceFigeeDansLeStockage (son en-tête)',
      'profilsAdversesDesMigrationsRecentes (son en-tête)', 'provisions (son en-tête)', 'purgesDeMinimisationSuppression (son en-tête)',
      'rapprochementsDesPiecesALaValidation (son en-tête)', 'recompositionDesVentes (son en-tête)', 'refusSansNomDeContact (son en-tête)', 'refusSansNomDeFichier (son en-tête)', 'refusSansNumeroAuPlafondDUnAvoir (son en-tête)', 'refusSansNumeroDeReprise (son en-tête)', 'refusSansNumeroDesAvoirsDeReprise (son en-tête)', 'refusSansNumeroDesReprises (son en-tête)', 'refusSansTiers (son en-tête)', 'reglagesDExport (son en-tête)', 'reglesDuCabinetAvecLui (son en-tête)', 'remplacementDesJourneesAssuranceMaladieSuppression (son en-tête)', 'reportDesSoldes (son en-tête)', 'repriseDAcompteDifferee (son en-tête)', 'restauration (une méta-commande de psql)', 'retraitDUnImportDeReleve (son en-tête)', 'retraitDUneEcheanceADeuxSessions (son en-tête)', 'reunionDesEcheancesADeuxSessions (son en-tête)', 'saisies2035e (son en-tête)', 'sauvegardesTelechargees (son en-tête)',
      'situationsPublieesMutations (une méta-commande de psql)', 'soldeDOuvertureDUnCompteAjoute (son en-tête)', 'sortiesALaValidation (son en-tête)', 'stocks (son en-tête)', 'suppressionDUnDossierDansLesDeuxOrdres (son en-tête)', 'traceDesDroitsSuppression (son en-tête)',
      'validationDeLInventaire (son en-tête)', 'validationExercice (son en-tête)', 'verrouDeLOuvertureEclatee (son en-tête)', 'versionDesReperes (son en-tête)',
      'versionTenueParLaBase (son en-tête)',
    ])
    // Les outils ne se rejouent pas ; un outil de plus se lit avant d'entrer (l'audit du 29/10/2026 a lu ces cinq-là ; le
    // sixième, batterieDesLignes.mjs, est entré le 31/10/2026 avec la correction de la facture : il ne lit qu'une fonction
    // immuable, sur une table temporaire, dans une transaction annulée ; batterieDesProrata.mjs, entré le 11/11/2026 avec le
    // prorata des honoraires (LM7-Q4 (C)), lu de même : une fonction immuable, une table temporaire, une transaction annulée ;
    // batterieDesRemises.mjs, entré le 08/12/2026 avec la remise par ligne (RL1, préparée 42), lu de même : deux fonctions
    // immuables, une table temporaire, une transaction annulée).
    expect(CLASSEMENT.outils).toEqual(['allerretour.py', 'batterieDesLignes.mjs', 'batterieDesProrata.mjs', 'batterieDesRemises.mjs',
      'batterieEncaissements.mjs', 'bordures.py', 'inventaire.py', 'socle.py'])
    // Le plancher : 63 essais joués en production le 29/10/2026 ; sous lui, la règle ne verrait plus les essais.
    expect(CLASSEMENT.production.length).toBeGreaterThanOrEqual(63)
  })

  it('un essai rangé en production n’emploie aucun geste que l’outil de la production refuse', () => {
    const fautes: string[] = []
    for (const e of CLASSEMENT.production) fautes.push(...gestesInterdits(`${e}.sql`, lire(`${DOSSIER}/${e}.sql`)))
    expect(fautes).toEqual([])
    // Le plancher : les essais joués en production portent des `disable trigger` de leur propriétaire (permis) — le scanner
    // les lit sans les compter fautes ; sous ce plancher, il ne lirait plus les essais.
    const desactivations = CLASSEMENT.production
      .map((e) => [...sansCommentaires(lire(`${DOSSIER}/${e}.sql`)).matchAll(/\bdisable\s+trigger\b/gi)].length)
      .reduce((a, b) => a + b, 0)
    expect(desactivations).toBeGreaterThanOrEqual(40)
  })

  it('le garde des gestes voit un défaut planté', () => {
    const n = (texte: string) => gestesInterdits('planté.sql', texte).length
    expect(n("do $$ begin perform set_config('session_replication_role', 'replica', true); end $$;")).toBe(1)
    expect(n('set local session_replication_role = replica;')).toBe(1)
    expect(n('alter table pieces disable trigger all;')).toBe(1)
    expect(n('set local role postgres;')).toBe(1)
    expect(n('set role supabase_admin;')).toBe(1)
    expect(n('set session authorization default;')).toBe(1)
    expect(n('create extension if not exists dblink schema essai;')).toBe(1)
    expect(n("select dblink_connect('a', 'dbname=x');")).toBe(1)
    expect(n("alter system set work_mem = '1MB';")).toBe(1)
    expect(n("copy t from program 'id';")).toBe(1)
    expect(n('select pg_terminate_backend(1);')).toBe(1)
    // Les gestes d'un essai de la production : l'impersonation, un déclencheur de son propriétaire, et un commentaire.
    expect(n("set local role authenticated; select set_config('request.jwt.claims', '{}', true); reset role;")).toBe(0)
    expect(n('alter table pieces disable trigger user; alter table pieces enable trigger user;')).toBe(0)
    expect(n("-- session_replication_role, cité pour l'expliquer\nselect 1;")).toBe(0)
    expect(n("select current_setting('session_replication_role');")).toBe(0)
    // Mis dans un fichier rangé en production, le geste se voit : le classement d'abord, le garde ensuite.
    const c = classer([{ nom: 'a.sql', texte: "-- UN ESSAI.\nselect set_config('session_replication_role', 'replica', true);" }])
    expect(c.production).toEqual(['a'])
    expect(gestesInterdits('a.sql', "-- UN ESSAI.\nselect set_config('session_replication_role', 'replica', true);")).toHaveLength(1)
  })

  it('la classification voit un défaut planté', () => {
    const planter = (nom: string, texte: string) => classer([{ nom, texte }])
    expect(planter('a.sql', '-- UN ESSAI — SUR UNE RÉPLIQUE\n-- SEULEMENT, par psql.\nselect 1;').replique).toEqual({ a: 'son en-tête' })
    expect(planter('a.sql', '-- Un essai — sur une réplique seulement.\nselect 1;').replique).toEqual({ a: 'son en-tête' })
    // Plus bas que le premier paragraphe, la phrase parle d'un autre essai : celui-ci se joue en production.
    expect(planter('a.sql', '-- UN ESSAI.\n--\n-- Sa suppression, sur une réplique seulement, par b.sql.\nselect 1;').production).toEqual(['a'])
    expect(planter('a.sql', '-- UN ESSAI.\n\\set ON_ERROR_STOP on\nselect 1;').replique).toEqual({ a: 'une méta-commande de psql' })
    expect(planter('a.sql', '-- UN ESSAI.\n-- \\set ON_ERROR_STOP on\nselect 1;').production).toEqual(['a'])
    expect(planter('a.txt', 'select 1;').inconnus).toEqual(['a.txt'])
    expect(classer([{ nom: 'sous-dossier', texte: null }]).inconnus).toEqual(['sous-dossier'])
  })

  it('les cas particuliers du banc nomment des essais joués en production, chacun avec sa raison et son semis', () => {
    // Les fichiers .sql seuls : le sous-dossier `replique/` porte le semis de la réplique elle-même, qu'aucune famille ne joue.
    const semis = new Set(readdirSync(resolve(RACINE, 'outils/leurre/semis')).filter((n) => n.endsWith('.sql')).map((n) => n.replace(/\.sql$/, '')))
    const familles = new Set([...semis, 'production', 'apres'])
    const cas = Object.entries(REGLES.particuliers)
    // Dix-neuf le 29/10/2026 : dix essais du jeu de départ, quatre autres semis ou rôles, deux par le super-utilisateur,
    // trois après des migrations préparées, un attendu impossible. Dix-huit le 01/11/2026 : `mentionsFigees` et
    // `ibanHorsDesParametres` sortis (leurs migrations sont en production depuis le 29/10/2026), le filet de la validation
    // devant la caisse (`validationDesPaiementsParLaCaisse`) entré, après ses trois migrations préparées. Seize le
    // 02/11/2026 : `caisse` et `validationDesPaiementsParLaCaisse` sortis (C8, FEC22b, le filet et C10 en production le
    // même jour) ; aucun essai n'attend plus une migration préparée (la famille « apres » reste, vide). Dix-sept le même
    // jour : `sensDesReglesIgnorees` entré, après sa migration préparée (REGLES-Q1, `sens_des_regles_ignorees`). Seize le
    // 03/11/2026 : `sensDesReglesIgnorees` sorti (sa migration collée en production le même jour ; l'essai ne cherche aucun
    // semis, il se joue comme un essai de la production) ; la famille « apres » reste, vide. Seize encore le 04/11/2026 :
    // `devis` quitte l'attendu impossible pour la famille « apres », la réplique munie de ses deux migrations préparées
    // (étape P5, `devis_du_client` puis `devis_du_client_suppression`) ; plus aucun essai n'est attendu impossible.
    // Dix-sept le même jour : `envoiDesDevis` entré dans la famille « apres », après sa migration préparée (étape P6c1,
    // `envoi_des_devis`, qui suppose les deux des devis). Quinze le 05/11/2026 : `devis` et `envoiDesDevis` sortis (les
    // trois migrations en production le même jour ; ni l'un ni l'autre ne cherche un semis, ils se jouent comme des essais
    // de la production). Seize le même jour : `acomptesDesDevis` entré dans la famille « apres », après sa migration
    // préparée (étape P5b2, `acomptes_des_devis`, qui suppose les trois des devis). Dix-sept le même jour : `traceDesDroits`
    // entré dans la famille « apres », après sa migration préparée (étape P1-trace, `trace_des_droits`). Seize le 06/11/2026 :
    // `acomptesDesDevis` sorti (sa migration collée en production, 20261105231034 ; l'essai ne cherche aucun semis, il se
    // joue comme un essai de la production). Dix-sept le même jour : `situationsPubliees` entré dans la famille « apres »,
    // après sa migration préparée (étape C4a, `situations_publiees`, que sa garde refuse sur une base qui porte la trace).
    // Dix-huit le même jour : `devisCitentUnContact` entré dans la famille « apres », après sa migration préparée (la
    // liste des clients sans activité depuis trois ans, `devis_citent_un_contact`). Dix-neuf le même jour :
    // `apercuFactureElectronique` entré dans la famille « apres », après sa migration préparée (étape C3,
    // `apercu_facture_electronique`) ; tous deux SÛRS au banc, sur une copie de la réplique mère remontée du catalogue.
    // Vingt-deux le même jour : `phaseDesExercices` (C2, `phase_des_exercices`), `identifiantDuFichierEreporting` (e6b,
    // `identifiant_du_fichier_ereporting`, joué par le super-utilisateur) et `relancesDesFactures` (C5,
    // `relances_des_factures`) entrés dans la famille « apres », après leurs migrations préparées ; tous SÛRS au banc.
    // Vingt-trois le 07/11/2026 : `factureInternationale` (e7a, `facture_internationale`) entré dans la famille « apres »,
    // après sa migration préparée ; SÛR au banc, sur une copie de la réplique mère. Vingt-quatre le même jour :
    // `regularisationDesCotisations` (ligne 27, TNS-Q2, `regularisation_des_cotisations`), après la sienne ; SÛR au banc.
    // Vingt-cinq le même jour : `troisCasesDeLAcces` (B1, `trois_cases_de_l_acces`) entré dans la famille « apres », après
    // sa migration préparée et les deux qu'elle suppose, dans cet ordre (P1-trace, `trace_des_droits` ; C4a, reprise pour
    // exiger la trace et l'étendre à « Comptes ») : un seul modèle « apres » porte les trois ; SÛR au banc.
    // Vingt-trois le même jour : `phaseDesExercices` et `apercuFactureElectronique` sortis (C2 et C3 en production,
    // 20261107145111 et 20261107145209 ; ni l'un ni l'autre ne cherche un semis, ils se jouent comme des essais de la
    // production).
    // Vingt-quatre le même jour : `saisies2035` (étapes 2035S3 à S5, `saisies_2035`), après la sienne ; SÛR au banc, sur une
    // copie de la réplique mère.
    // Vingt-cinq le même jour : `facturesImportees` (A8a, `factures_importees`) entré dans la famille « apres », après sa
    // migration préparée ; SÛR au banc, sur une copie de la réplique mère.
    // Vingt-six le même jour (07/11/2026) : `parametresDesCotisations` (ligne 27, TNS-Q1 et TNS-Q4,
    // `parametres_des_cotisations`) entré dans la famille « apres », après sa migration préparée ; SÛR au banc, sur une copie
    // de la réplique mère.
    // Vingt-sept le même jour : `adresseDuClientExigee` (JJ-Q4 et A7C-Q1, `adresse_du_client_exigee`) entré dans la famille « apres »,
    // après sa migration préparée ; au banc, sur une copie de la réplique mère au niveau de la production.
    // Vingt-trois le même jour : `traceDesDroits`, `relancesDesFactures`, `devisCitentUnContact` et `situationsPubliees`
    // sortis (P1-trace, C5, DEVC et C4a en production, 20261107163158, 20261107163303, 20261107163632 et 20261107164102 ;
    // aucun ne cherche un semis, ils se jouent comme des essais de la production) ; `troisCasesDeLAcces` reste, son modèle
    // « apres » ne portant plus que B1.
    // Vingt-deux le même jour : `saisies2035` sorti (2035S3 à S5 en production, 20261107172059, 2035S3-Q3 ; l'essai ne
    // cherche aucun semis, il se joue comme un essai de la production).
    // Vingt le même jour : `regularisationDesCotisations` et `parametresDesCotisations` sortis (TNS-Q2 et TNS-Q1/Q4 en
    // production, 20261107165415 et 20261107165534 ; ni l'un ni l'autre ne cherche un semis : chacun se joue dans un
    // dossier jetable, comme un essai de la production).
    // Dix-neuf le 08/11/2026 : `adresseDuClientExigee` sorti (JJ-Q4 et A7C-Q1 en production, 20261108190701 ; l'essai ne
    // cherche aucun semis, il se joue dans cinq dossiers jetables, comme un essai de la production).
    // Vingt le 09/11/2026 : `restaurationEtSuppressionDUnDossier` (RESTAU-Q1 et RESTAU-Q4,
    // `restauration_et_suppression_d_un_dossier`) entré dans la famille « apres », après sa migration préparée ; SÛR au
    // banc, sur une copie de la réplique au niveau de la production.
    // Dix-neuf le même jour : `restaurationEtSuppressionDUnDossier` sorti (RESTAU-Q1 et RESTAU-Q4 en production,
    // 20261109193056, collée par le cabinet ; l'essai ne cherche aucun semis, il se joue comme un essai de la production).
    // Vingt le 10/11/2026 : `reglerLePlanDuDossier` (ligne 43, étape PC4, `regler_le_plan_du_dossier`) entré dans la famille
    // « apres », après sa migration préparée ; SÛR au banc, sur une copie de la réplique au niveau de la production.
    // Vingt et un le même jour : `numerotationContinue` (A9a, `numerotation_continue`) entré dans la famille « apres », après sa
    // migration préparée, par-dessus celle d'A8a (le modèle « apres » porte les deux, dans cet ordre) ; SÛR au banc, sur une
    // copie de la réplique au niveau de la production, le complément du leurre portant un modèle et une fin par dossier.
    // Vingt-deux le même jour : `empreinteDesExercices` (ligne 44, INAL2, `empreinte_des_exercices_forme_2`) entré dans la
    // famille « apres », après sa migration préparée, joué par le super-utilisateur ; SÛR au banc, sur une copie de la
    // réplique au niveau de la production. Son pendant d'INAL1, `pieceFigeeDansLeStockage`, est de réplique seulement.
    // Vingt-trois le même jour : `encaissementsDesReprises` (A8b, `factures_reprises_encaissements`) entré dans la famille
    // « apres », après sa migration préparée, par-dessus celles d'A8a et d'A9a (le modèle « apres » porte les trois, dans cet
    // ordre) ; SÛR au banc, sur une copie de la réplique au niveau de la production.
    // Vingt-quatre le 10/11/2026 : `pieceDUneFactureReprise` (A8-Q5, `piece_d_une_facture_reprise`) entré dans la famille
    // « apres », après sa migration préparée, par-dessus celles d'A8a, A9a et A8b.
    // Dix-neuf le même jour, le jour J : les sept migrations en production (INAL1, INAL2, PC4, A8a, A9a, A8b, A8-Q5) ;
    // `facturesImportees`, `reglerLePlanDuDossier`, `numerotationContinue`, `encaissementsDesReprises` et
    // `pieceDUneFactureReprise` sortis (ils ne cherchent aucun semis et se jouent comme des essais de la production) ;
    // `empreinteDesExercices` quitte la famille « apres » et reste un cas particulier, joué par le super-utilisateur.
    // Vingt le 11/11/2026 : `documentsCabinet` (B2, `documents_et_demandes`) entré dans la famille « apres », après sa
    // migration préparée et celle qu'elle suppose (B1) : un seul modèle « apres » porte les deux ; SÛR au banc.
    // Vingt et un le 11/11/2026 : `achatsClient` (B4, `achats_du_client`) entré dans la famille « apres », après sa migration
    // préparée et celle qu'elle suppose (B1) : un seul modèle « apres » porte les deux.
    // Vingt-deux le 11/11/2026 : `notesDeFrais` (B7, `notes_de_frais`) entré dans la famille « apres », après sa migration
    // préparée et celle qu'elle suppose (B1) : un seul modèle « apres » porte les deux.
    // Vingt-trois le 11/11/2026 : `relanceDesDemandesParEmail` (B3b, `relance_des_demandes_par_email`) entré dans la famille
    // « apres », après sa migration préparée et les deux qu'elle suppose (B1, B2) : un seul modèle « apres » porte les trois.
    // Vingt-quatre le 13/11/2026 : `accesAvantLesGardes` (ligne 43, `acces_avant_les_gardes`) entré dans la famille « apres »,
    // après sa migration préparée ; SÛR au banc, sur une copie de la réplique au niveau de l'export.
    // Vingt-cinq le 13/11/2026 : `gardesDeLaValidation` (ligne 28.66, `gardes_de_la_validation_allegees`, en production
    // depuis le 12/11/2026), joué par le super-utilisateur comme son en-tête le veut — sans la règle, le banc complet
    // rendait 2 ; SÛR au banc, sur une copie de la réplique au niveau de la production.
    // Vingt-six le 13/11/2026 : `auteurDesConnexions` (B4RS-Q1, `auteur_des_connexions_plateformes`) entré dans la famille
    // « apres », après sa migration préparée ; SÛR au banc, sur une copie de la réplique au niveau de l'export.
    // Vingt-quatre le 15/11/2026 : `auteurDesConnexions` et `accesAvantLesGardes` sortis (B4RS-Q1 et la porte en production,
    // 20261115074709 et 20261115075431 ; ni l'un ni l'autre ne cherche un semis, ils se jouent comme des essais de la
    // production) ; SÛRS au banc, sur une copie de la réplique au niveau de la production (226 migrations).
    // Vingt-cinq le même jour : `previsionsPubliees` (C8-Q2, `previsions_publiees`) entré dans la famille « apres », après sa
    // migration préparée ; SÛR au banc, sur une copie de la réplique au niveau de la production (226 migrations).
    // Vingt-six le 15/11/2026 : `hausseDuChiffreDAffaires` (l'alerte de hausse du chiffre d'affaires, `hausse_du_chiffre_d_affaires`)
    // entré dans la famille « apres », après sa migration préparée ; SÛR au banc, sur une copie de la réplique à 228.
    // Vingt-neuf le 16/11/2026 : `pieceDUnPaiementDansSonDossier` (A8Q5-Q4), `plancherALEcartDAlignement` (A8Q5Q3Q2-Q3) et
    // `especesDuClientHorsDesReprises` (A8Q5Q3Q2Q2-Q1) entrés dans la famille « apres », après leurs migrations préparées ;
    // SÛRS au banc, sur une copie de la réplique à 229 (228, puis `reglements_de_la_piece_citee`).
    // Trente le même jour : `auteurDesOuvertures` (P1TQ2-Q1, `auteur_des_ouvertures_d_acces`) entré dans la famille
    // « apres », après sa migration préparée ; SÛR au banc, sur une copie de la réplique à 228.
    // Trente et un le même jour : `auteurDeChaqueSeuil` (CA2-Q1, `auteur_de_chaque_seuil`) entré dans la famille « apres »,
    // après sa migration préparée ; SÛR au banc, sur une copie de la réplique à 234.
    // Trente le 17/11/2026 : `auteurDeChaqueSeuil` sorti (CA2-Q1 en production, 20261117133253 ; il ne cherche aucun semis, il se
    // joue comme un essai de la production).
    // Trente et un le même jour : `sousDossierDansSonDossier` (DOCF-Q1-B, `sous_dossier_dans_son_dossier`) entré dans la
    // famille « apres », après sa migration préparée ; joué sur une copie de la réplique à 236 (27 verdicts sur 27), le banc
    // reste à rejouer.
    // Trente-deux le même jour : `dateDeValeurDesMouvements` (EXP58-Q4, `date_de_valeur_des_mouvements`) entré dans la famille
    // « apres », après sa migration préparée ; joué sur une copie de la réplique à 236 (17 verdicts sur 17), le banc reste à
    // rejouer.
    // Trente et un le soir : `dateDeValeurDesMouvements` sorti (EXP58-Q4 en production, 20261117180150).
    // Trente-deux le même soir : `cumulReprisDesBiens` (EXP58-Q5, `cumul_repris_des_biens`) entré dans la famille « apres »,
    // après sa migration préparée ; joué sur une copie de la réplique à 237 (34 verdicts sur 34), le banc reste à rejouer.
    // Trente-trois : `modeDeReglementDesMouvements` (EXP58-Q1, `mode_de_reglement_des_mouvements`) entré dans la
    // famille « apres », après sa migration préparée ; joué sur une copie de la réplique à 237 (28 verdicts sur 28), SÛR au banc.
    // Trente-deux le 18/11/2026 : `previsionsPubliees` sorti (C8-Q2 en production, 20261118154124).
    // Trente et un le 19/11/2026 : `cumulReprisDesBiens` sorti (EXP58-Q5 en production, 20261119080000, collée).
    // Trente-deux le 19/11/2026 : `autresImpotsDesCotisations` (EXP58-Q6, `autres_impots_des_cotisations`) entré dans la famille
    // « apres », après sa migration préparée ; joué sur une copie de la réplique à 241 (27 verdicts sur 27), le banc reste à rejouer.
    // Trente et un le même jour : `autresImpotsDesCotisations` sorti (EXP58-Q6 en production, 20261119120000, collée).
    // Trente-deux le même jour : `optionsDesCabinets` (OPT1, `options_des_cabinets`) entré dans la famille « apres », après sa
    // migration préparée ; joué sur une copie de la réplique à 242 (12 verdicts sur 12), SÛR au banc.
    // Trente-cinq le même jour : `paiementsAssuranceMaladie` (NOE3, amendée), `associationPaiementsAssuranceMaladie` (NOE5)
    // et `facturesAssuranceMaladie` (BOR3, la migration du facturé) entrés dans la famille « apres », après leurs
    // migrations préparées : un seul modèle « apres » porte les trois ; SÛRS au banc, sur une copie de la réplique à 243.
    // Trente-six le même jour : `plafondsHorsDuClient` (OPT1-Q3, `plafonds_hors_du_client`) entré dans la famille « apres »,
    // après sa migration préparée ; joué sur une copie de la réplique à 243 (8 verdicts sur 8, dans les deux ordres avec OPT1).
    // Trente-cinq le même jour : `optionsDesCabinets` sorti (OPT1 en production, 20261119140325, par l'outil ; il ne cherche
    // aucun semis, il se joue comme un essai de la production).
    // Trente-quatre le 20/11/2026 : `plafondsHorsDuClient` sorti (OPT1-Q3 en production, 20261120101707, par l'outil ; il ne
    // cherche aucun semis, il se joue comme un essai de la production).
    // Trente et un le même jour : `paiementsAssuranceMaladie`, `associationPaiementsAssuranceMaladie` et
    // `facturesAssuranceMaladie` sortis (NOE3, NOE5 et BOR3 en production, 20261120110000, 110100 et 110200, collées ; ils ne
    // cherchent aucun semis, ils se jouent comme des essais de la production).
    // Trente-deux le 24/11/2026 : `codesDesClients` (EXP58-Q2, `codes_des_clients`) entré dans la famille « apres », après sa
    // migration préparée ; joué sur une copie de la réplique à 250 (30 verdicts sur 30, seule et après EL7 et EXP-Q4).
    // Trente et un le 25/11/2026 : `codesDesClients` sorti (EXP58-Q2 en production, 20261125124544, par l'outil ; il ne
    // cherche aucun semis, il se joue comme un essai de la production).
    // Vingt-cinq le 26/11/2026 : six entrées périmées sorties, leurs migrations en production depuis longtemps et rangées
    // dans l'export — `hausseDuChiffreDAffaires` (230), `pieceDUnPaiementDansSonDossier`, `plancherALEcartDAlignement`,
    // `especesDuClientHorsDesReprises` et `auteurDesOuvertures` (231 à 234), `modeDeReglementDesMouvements` (240) ; aucun
    // ne cherche un semis ni le super-utilisateur, ils se jouent comme des essais de la production.
    // Vingt-quatre le 27/11/2026 : `sousDossierDansSonDossier` sorti (DOCF-Q1-B en production, 20261127055603, par l'outil ; il
    // ne cherche aucun semis, il se joue comme un essai de la production). Vingt-cinq le même jour :
    // `pieceDUneEcritureLibreDansSonDossier` (SECU4-Q1, `piece_d_une_ecriture_libre_dans_son_dossier`) entré dans la famille
    // « apres », après sa migration préparée ; SÛR au banc, sur une copie de la réplique portée à 259.
    // Vingt-sept le même jour : `periodeDesImportsAssuranceMaladie` (NOE4R-Q1, `periode_des_imports_assurance_maladie`) et
    // `remplacementDesJourneesAssuranceMaladie` (NOE4R-Q2, `remplacement_des_journees_assurance_maladie`, après la première)
    // entrés dans la famille « apres », après leurs migrations préparées : un seul modèle « apres » porte les deux ; joués sur
    // une copie de la réplique à 259 (11 et 35 verdicts justes), SÛRS au banc.
    // Vingt-six le même soir : `pieceDUneEcritureLibreDansSonDossier` sorti (SECU4-Q1 en production, 20261127213748, par l'outil ;
    // il ne cherche aucun semis ni le super-utilisateur — le membre d'essai d'ESSAIS-Q1 est en production —, il se joue comme
    // un essai de la production).
    // Vingt-sept ensuite : `niPieceNiDocumentNeChangeDeDossier` (SECU4-Q2, `ni_piece_ni_document_ne_change_de_dossier`) entré dans
    // la famille « apres », après sa migration préparée ; 16 verdicts justes sur une copie de la réplique portée à 261, SÛR au banc.
    // Vingt-huit le même jour : `consommationsDeLAssistant` (ASSIST-Q1, `consommations_de_l_assistant`) entré dans la famille
    // « apres », après sa migration préparée ; joué sur une copie de la réplique portée à 261 (8 verdicts justes), SÛR au banc.
    // Vingt-six le 28/11/2026 : `periodeDesImportsAssuranceMaladie` et `niPieceNiDocumentNeChangeDeDossier` sortis (NOE4R-Q1 et
    // SECU4-Q2 en production, 20261128112518 et 20261128112611, par l'outil ; ils ne cherchent aucun semis ni le super-utilisateur
    // — le membre d'essai d'ESSAIS-Q1 est en production —, ils se jouent comme des essais de la production) ;
    // `remplacementDesJourneesAssuranceMaladie` reste « apres », sa migration (NOE4R-Q2) préparée après la première.
    // Vingt-cinq ensuite : `consommationsDeLAssistant` sorti (ASSIST-Q1 en production, 265, par l'outil ; il ne cherche aucun
    // semis ni le super-utilisateur, il se joue comme un essai de la production : 8 verdicts justes sur une copie de la
    // réplique portée à 265).
    // Vingt-quatre le 29/11/2026 : `remplacementDesJourneesAssuranceMaladie` sorti (NOE4R-Q2 en production, 266, collée ; il ne
    // cherche aucun semis ni le super-utilisateur, il se joue comme un essai de la production : 35 verdicts justes sur une copie
    // de la réplique portée à 266 par le bloc du collage).
    // Vingt-cinq le 02/12/2026 : `montantsEtTauxALaValidation` (FACT2-Q1 et Q2, `montants_et_taux_a_la_validation`) entré dans
    // la famille « apres », après sa migration préparée ; 33 verdicts justes sur une copie de la réplique à 277, SÛR au banc.
    // Vingt-sept le même jour : `signeEtChronologieALaValidation` (FACT2-Q3 et Q4, `signe_et_chronologie_a_la_validation`) et
    // `lecturesDirectesEtReceptionsReservees` (EDGE-Q1 et Q2, `lectures_directes_et_receptions_reservees`) entrés dans la
    // famille « apres », après leurs migrations préparées — rejoués sur 277, ils ne disaient que leur ligne « EN ATTENTE » ;
    // 20 et 9 verdicts justes sur une copie de la réplique à 277 munie des cinq préparées du jour, SÛRS au banc.
    // Vingt-huit le 03/12/2026 : `premiereAnneeTenue` (NEUF3-Q3 (A), `premiere_annee_tenue`) entré dans la famille « apres », après sa
    // migration préparée ; 26 verdicts justes (27 lignes au banc, l'en-tête de colonne comprise) sur une copie de la réplique à 282,
    // SÛR au banc.
    // Vingt-quatre le même jour : `troisCasesDeLAcces`, `documentsCabinet`, `achatsClient` et `notesDeFrais` sortis (B1, B2, B4
    // et B7 en production, 20261203154947, 155725, 160231 et 160830, par l'outil ; aucun ne cherche un semis ni le
    // super-utilisateur, ils se jouent comme des essais de la production : 16, 81, 63 et 84 verdicts justes en production) ;
    // `relanceDesDemandesParEmail` reste « apres », sa migration (B3b) préparée, à coller.
    // Dix-neuf le 04/12/2026 : cinq entrées « apres » périmées sorties, leurs migrations en production — `montantsEtTauxALaValidation`,
    // `signeEtChronologieALaValidation`, `lecturesDirectesEtReceptionsReservees` et `premiereAnneeTenue` (278, 279, 282, 284, le
    // 03/12/2026) et `relanceDesDemandesParEmail` (B3b, 290, le 04/12/2026) ; aucune ne cherche un semis ni le super-utilisateur, elles
    // se jouent comme des essais de la production. Restent « apres » : `factureInternationale` (e7a) et
    // `identifiantDuFichierEreporting`, préparées, pas appliquées.
    // Vingt le 08/12/2026 : `remisesDesLignes` (RL1, `remises_des_lignes`, préparée 42) entré dans la famille « apres », après sa
    // migration préparée ; 62 verdicts justes sur une copie de la réplique à 307 munie d'elle, sa ligne « EN ATTENTE » seule sans elle.
    // Vingt et un le 09/12/2026 : `natureTaxableDesRecettes` (TVACMP-Q1 (A), `nature_taxable_des_recettes`, préparée 43) entré dans la
    // famille « apres », après sa migration préparée ; 17 verdicts justes sur une copie de la réplique à 309 munie d'elle (13
    // mutations sur 13 qui mordent), sa ligne « EN ATTENTE » seule sans elle, SÛR au banc du leurre.
    // Dix-neuf le 10/12/2026 : `remisesDesLignes` et `natureTaxableDesRecettes` sortis, leurs migrations en production (311 et 310,
    // collées par le cabinet) ; aucun ne cherche un semis ni le super-utilisateur, ils se jouent comme des essais de la production.
    // Restent « apres » : `factureInternationale` (e7a) et `identifiantDuFichierEreporting`, préparées, pas appliquées.
    // Vingt le 10/12/2026 : `factureDejaPayee` (MANQ2-Q1 (A), `facture_deja_payee`, préparée 44) entré dans la famille « apres »,
    // après sa migration préparée ; 26 verdicts justes sur une copie de la réplique à 314 munie d'elle (8 mutations sur 8 qui
    // mordent), sa ligne « EN ATTENTE » seule sans elle.
    // Vingt et un le 12/12/2026 : `dateDEmissionExigee` (DATEEM, `date_d_emission_exigee`, préparée 45) entré dans la famille
    // « apres », après sa migration préparée ; 19 vérifications et 8 mutations sur 8 qui mordent sur une copie de la réplique à 314
    // munie d'elle, sa ligne « EN ATTENTE » seule sans elle. `factureDejaPayee` reste « apres », sa migration (la 44) reprise sur
    // le corps que pose la 45 : le modèle « apres » porte les deux, la 45 d'abord.
    // Vingt-deux le 14/12/2026 : `versionLueDesArticlesEtDesContacts` (VERSART-Q1 (A), `version_lue_des_articles_et_des_contacts`,
    // préparée 47) entré dans la famille « apres », après sa migration préparée ; 26 vérifications et 15 mutations sur 15 qui
    // mordent sur une copie de la réplique à 315 munie d'elle, sa ligne « EN ATTENTE » seule sans elle.
    // Vingt-quatre le même jour : `envoisReservesEtIssueInconnue` (MAIL-PLAFOND-Q1 et MAIL-ISSUE-Q1 (A), préparée 51) et
    // `adresseDeReponse` (MAIL-REPONSE-Q1 (A), préparée 52) entrés dans la famille « apres », après leurs migrations préparées ;
    // justes sur une copie de la réplique à 315 munie de chacune (7 étapes ; 24 contrôles et 4 mutations sur 4 qui mordent), leur
    // ligne « EN ATTENTE » seule sans elle.
    // Vingt-cinq le même jour : `pagesLuesALaReception` (EXTRACT-PAGES-Q1 (B), `pages_lues_a_la_reception`, préparée 53) entré dans
    // la famille « apres », après sa migration préparée ; 6 étapes justes sur une copie de la réplique à 315 munie d'elle (6 mutations
    // sur 6 qui mordent), sa ligne « EN ATTENTE » seule sans elle.
    // Vingt-trois le même jour : `dateDEmissionExigee` et `factureDejaPayee` sortis, leurs migrations en production (la 45 puis la
    // 44, 316 et 317, collées par le cabinet) ; aucun ne cherche un semis ni le super-utilisateur, ils se jouent comme des essais
    // de la production : sur une copie de la réplique portée à 317, `dateDEmissionExigee` 19 vérifications et 8 mutations sur 8,
    // `factureDejaPayee` 18 et 8 sur 8 ; SÛRS au banc du leurre.
    // Vingt-deux le même jour : `versionLueDesArticlesEtDesContacts` sorti, sa migration en production (la 47, 320, par l'outil) ;
    // il ne cherche ni un semis ni le super-utilisateur, et se joue comme un essai de la production : sur une copie de la réplique
    // portée à 320, 26 contrôles et 15 mutations sur 15 qui mordent, sa ligne « 00 » disant la migration présente ; SÛR au banc du
    // leurre, comme `importContacts`, dont un libellé change le même jour.
    // Vingt le même jour : `envoisReservesEtIssueInconnue` et `pagesLuesALaReception` sortis, leurs migrations en production (la 51
    // puis la 53, 321 et 322, par l'outil) ; ils ne cherchent ni un semis ni le super-utilisateur, et se jouent comme des essais de la
    // production : sur une copie de la réplique portée à 322, 7 étapes et 6 étapes justes, aucune « EN ATTENTE » ; SÛRS au banc du
    // leurre. Restent « apres » : `factureInternationale` (e7a), `identifiantDuFichierEreporting` et `adresseDeReponse` (la 52),
    // préparées, pas appliquées.
    // Dix-neuf le même jour : `adresseDeReponse` sorti, sa migration en production (la 52, 323, par l'outil) ; il ne cherche ni un
    // semis ni le super-utilisateur, et se joue comme un essai de la production (le chef de l'essai, super-administrateur de la
    // base, est un compte de la base, pas un rôle de PostgreSQL). Restent « apres » : `factureInternationale` (e7a) et
    // `identifiantDuFichierEreporting`, préparées, pas appliquées.
    // Vingt le 17/12/2026 : `typeDUnePieceReglee` (PIECETYPEQ1-Q1 (A), `type_d_une_piece_reglee`, préparée 54) entré dans la famille
    // « apres », après sa migration préparée ; 22 contrôles justes sur une copie de la réplique à 324 munie d'elle (sa garde de tête
    // et sa garde de fin éprouvées, ses mutations qui mordent), sa ligne « EN ATTENTE » seule sans elle ; SÛR au banc du leurre dans
    // les deux états, comme `caisse`, dont l'étape 214c juge désormais les deux.
    // Dix-neuf le même jour : `typeDUnePieceReglee` sorti, sa migration en production (la 54, 325, par l'outil) ; il ne cherche ni
    // un semis ni le super-utilisateur, et se joue comme un essai de la production : en production le 17/12/2026, 22 contrôles
    // justes, « rien n'est resté » compris ; sur une copie de la réplique portée à 325, de même, et `caisse` (693 justes, 214c dans
    // son état « avec elle ») et `exemplairesDesFactures` (323 justes) aussi. Restent « apres » : `factureInternationale` (e7a) et
    // `identifiantDuFichierEreporting`, préparées, pas appliquées.
    // Vingt le même jour : `conventionDuSoldeEtCouvertureRelue` (REL-BQ1-Q2 (A), `convention_du_solde_et_couverture_relue`,
    // préparée 55) entré dans la famille « apres », après sa migration préparée ; 25 contrôles justes sur une copie de la réplique
    // à 325 munie d'elle (ses gardes de tête et de fin éprouvées, ses mutations qui mordent), sa ligne « EN ATTENTE » seule sans elle.
    // Dix-neuf le 18/12/2026 : `conventionDuSoldeEtCouvertureRelue` sorti, sa migration en production (la 55, 326, par l'outil) ; il
    // ne cherche ni un semis ni le super-utilisateur, et se joue comme un essai de la production : sur une copie de la réplique portée
    // à 326, 25 contrôles justes, « rien n'est resté » compris, et `couvertureDuReleveParCompte` (14), `banqueClient` (86),
    // `caseDossier` (80), `lecturesDuClientResserrees` (100) et `comptesBancaires` (38) aussi, sans EN ATTENTE. Restent « apres » :
    // `factureInternationale` (e7a) et `identifiantDuFichierEreporting`, préparées, pas appliquées.
    // Vingt le même jour : `conventionDuSoldeAuxSeulsVoisins` (REL-BQ1-Q9, `convention_du_solde_aux_seuls_voisins`, préparée 56)
    // entré dans la famille « apres », après sa migration préparée ; 9 contrôles justes sur une copie de la réplique à 326 munie
    // d'elle (ses gardes de tête et de fin éprouvées, ses étapes 4 et 6 en faute sous le corps de la 55), sa ligne « EN ATTENTE »
    // seule sans elle.
    // Vingt et un le même jour : `verrouDeLaPieceReglee` (la course du type d'une pièce réglée, `verrou_de_la_piece_reglee`,
    // préparée 57) entré dans la famille « apres », après sa migration préparée ; 24 lignes justes sur une copie de la réplique à
    // 326 munie d'elle (sept mutations du catalogue et de la fonction qui mordent), sa ligne « EN ATTENTE » seule sans elle.
    // Vingt le 18/12/2026 au soir : `conventionDuSoldeAuxSeulsVoisins` sorti, sa migration en production (la 56, 327, par l'outil) ;
    // il ne cherche ni un semis ni le super-utilisateur, et se joue comme un essai de la production : sur une copie de la réplique
    // portée à 327, 9 contrôles justes, « rien n'est resté » compris, et `conventionDuSoldeEtCouvertureRelue` (25),
    // `couvertureDuReleveParCompte` (14), `banqueClient` (86), `caseDossier` (80), `lecturesDuClientResserrees` (100) et
    // `comptesBancaires` (38) aussi, sans EN ATTENTE. Restent « apres » : `factureInternationale` (e7a),
    // `identifiantDuFichierEreporting` et `verrouDeLaPieceReglee` (57), préparées, pas appliquées.
    // Vingt et un le 22/12/2026 : `partProfessionnelleDesBiens` (MIXTE-Q1 (A) et MIXTE3-Q2 (A), `part_professionnelle_des_biens`,
    // préparée 65) entré dans la famille « apres », après sa migration préparée ; 51 lignes justes sur une copie de la réplique à
    // 332 munie d'elle (les deux côtés de la sortie et du véhicule, six mutations qui mordent), sa ligne « EN ATTENTE » seule sans elle.
    // Vingt le 24/12/2026 : `verrouDeLaPieceReglee` sorti, sa migration en production (la 57, 333, collée par le cabinet) ; il ne
    // cherche ni un semis ni le super-utilisateur, et se joue comme un essai de la production (son dossier jetable, tout annulé) :
    // sur une copie de la réplique portée à 333, ses lignes justes sans EN ATTENTE. Restent « apres » : `factureInternationale`
    // (e7a), `identifiantDuFichierEreporting` et `partProfessionnelleDesBiens` (65), préparées, pas appliquées.
    // Quinze le 25/12/2026 : `validationExercice`, `reportDesSoldes`, `identifiantDuFichierEreporting`, `gardesDeLaValidation` et
    // `empreinteDesExercices` sortis — ils règlent `session_replication_role`, que l'outil de la production refuse (42501) : leur
    // en-tête les dit désormais de réplique seulement, et le banc, qui ne rejoue que les essais de la production, ne les prend plus.
    expect(cas.length).toBe(15)
    for (const [essai, c] of cas) {
      expect(CLASSEMENT.production, essai).toContain(essai)
      expect(c.raison.length, essai).toBeGreaterThan(20)
      expect(familles.has(c.famille ?? 'production'), essai).toBe(true)
      expect(['proprietaire', 'super'], essai).toContain(c.role ?? 'proprietaire')
      expect([undefined, 'impossible'], essai).toContain(c.attendu)
    }
    // Un semis que rien n'appelle est un jeu de départ qui a vieilli.
    for (const f of semis) expect(cas.some(([, c]) => c.famille === f), f).toBe(true)
  })

  it('aucun fichier des essais ne porte un motif du leurre, et le leurre les porte tous', () => {
    const motifs = Object.entries(REGLES.motifs).map(([nom, m]) => [nom, new RegExp(m, 'gi')] as const)
    const trouves: string[] = []
    for (const { nom, texte } of FICHIERS) {
      if (texte === null) continue
      for (const [motif, r] of motifs) for (const m of texte.matchAll(r)) trouves.push(`${nom} : ${motif} « ${m[0]} »`)
    }
    expect(trouves).toEqual([])
    const leurre = ['leurre.sql', 'leurre_complement.sql', 'leurre_facture_zero.sql'].map((f) => lire(`outils/leurre/${f}`)).join('\n')
    for (const [motif, r] of motifs) expect(leurre.match(r)?.length ?? 0, motif).toBeGreaterThan(0)
  })

  it('un essai joué en production ne prend pas « le premier » d’une table sans l’ancrer à une ligne connue de l’essai', () => {
    let lectures = 0
    const fautes: string[] = []
    for (const e of CLASSEMENT.production) {
      const r = premiers(`${e}.sql`, lire(`${DOSSIER}/${e}.sql`))
      lectures += r.lectures
      fautes.push(...r.fautes)
    }
    expect(fautes).toEqual([])
    // Le plancher : 105 sélections lues le 29/10/2026 ; sous lui, le scanner ne les verrait plus.
    expect(lectures).toBeGreaterThanOrEqual(100)
  })

  it('le scanner des « premiers » voit un défaut planté', () => {
    const fautes = (texte: string) => premiers('planté.sql', texte).fautes.length
    // Les fautes que l'audit a trouvées : la première facture validée de la base, l'autre dossier qui la suit, le premier
    // bien de la base.
    expect(fautes("select f.id into facture_v from factures_emises f where f.statut = 'validee' order by f.id limit 1;")).toBe(1)
    expect(fautes('select d.id into autre from dossiers d where d.id <> dossier_f order by d.id limit 1;')).toBe(1)
    expect(fautes('select id from immobilisations order by id limit 1;')).toBe(1)
    // « Un autre dossier du cabinet » : le cabinet n'est pas une ancre, il recevra le dossier réel.
    expect(fautes('select d.id into autre from dossiers d where d.cabinet_id = cabinet and not exists (select 1 from '
      + 'memberships mb where mb.dossier_id = d.id and mb.user_id = client) order by d.id limit 1;')).toBe(1)
    // Une ancre dans un groupe booléen, dans une sous-requête ancrée, ou sur une variable de l'essai : rien à dire.
    expect(fautes("select f.id into v from factures_emises f where f.statut = 'validee' and (f.dossier_id = '{A}' or "
      + 'f.dossier_id in (select m.dossier_id from memberships m where m.user_id = client)) order by f.id limit 1;')).toBe(0)
    expect(fautes('select id into v from pieces where dossier_id = dossier_test order by id limit 1;')).toBe(0)
    expect(fautes('select id into v from categories where dossier_id is null order by code limit 1;')).toBe(0)
    // Une ancre dans une sous-requête qui n'est pas la condition (un `exists`) ne borne pas la sélection.
    expect(fautes('select d.id into v from documents_divers d where exists (select 1 from notes_internes n where '
      + 'n.document_id = d.id) order by d.id limit 1;')).toBe(1)
    // Une CTE et le catalogue ne sont pas des tables de dossier.
    expect(fautes("with recursive chaine(id) as (select 1) select c.id from chaine c order by c.id limit 1;")).toBe(0)
    expect(fautes('select s.name from supabase_migrations.schema_migrations s order by s.version desc limit 1;')).toBe(0)
  })

  it('un essai joué en production ne rend pas un compte « avant -> après » : l’écart seul', () => {
    const trouvees: Record<string, number> = {}
    for (const e of CLASSEMENT.production) {
      const n = fleches(lire(`${DOSSIER}/${e}.sql`))
      if (n > 0) trouvees[`${e}.sql`] = n
    }
    expect(trouvees).toEqual(Object.fromEntries(Object.entries(FLECHES_ADMISES).map(([f, a]) => [f, a.nombre])))
    for (const [f, a] of Object.entries(FLECHES_ADMISES)) expect(a.raison.length, f).toBeGreaterThan(20)
  })

  it('le scanner des flèches voit un défaut planté', () => {
    expect(fleches("  'observe', coalesce(erreur || ' — ', '') || avant || ' -> ' || apres, 'ok', avant = apres);")).toBe(1)
    expect(fleches("  'observe', 'transmissions ' || n_avant || ' -> ' || (select count(*) from transmissions_factures),")).toBe(1)
    expect(fleches("  -- l'ancienne forme : avant || ' -> ' || apres")).toBe(0)
    expect(fleches("  'observe', 'écarts ' || to_char(apres - avant, 'FMSG9999999990'),")).toBe(0)
  })
})

// ── 5. Le complément du leurre, sous condition ────────────────────────────────────────────────────────────────────────
//
// Le complément (outils/leurre/leurre_complement.sql) garnit à la main les tables que le remplisseur du banc ne sait pas
// remplir ; une table qu'une migration PRÉPARÉE créera n'y est garnie que dans un bloc `do` qui la cherche d'abord
// (`to_regclass('public.<table>')`) : sans lui, le leurre ne se monte plus sur la réplique d'aujourd'hui, et le banc ne
// conclut sur rien. Ce que le texte ne dit pas — qu'une table préparée soit garnie du tout —, la couverture du banc le juge
// sur la base qui la porte (toute table de dossier, une ligne de chacun des trois leurres garnis, sinon il s'arrête) : le
// remplisseur en garnit la plupart, et seule la base sait lesquelles il refuse.

const TABLE_CREEE = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*\(/gi
const tablesCreees = (fichiers: { texte: string }[]): Set<string> =>
  new Set(fichiers.flatMap((f) => [...sansCommentaires(f.texte).matchAll(TABLE_CREEE)].map((m) => m[1].toLowerCase())))

/** Les insertions du complément dans une table que l'export ne crée pas, hors d'un bloc qui la cherche d'abord ; et celles
 * dans une table que ni l'export ni une préparée ne créent (une préparée renommée ou retirée). */
function insertionsSansCondition(texte: string, exportees: Set<string>, preparees: Set<string>): { fautes: string[]; conditionnees: number } {
  const sql = sansCommentaires(texte)
  const blocs = blocsDo(sql)
  const fautes: string[] = []
  let conditionnees = 0
  // Les tables temporaires du complément lui-même (`lc`, les valeurs de chaque leurre).
  const temporaires = new Set([...sql.matchAll(/\bcreate\s+temp(?:orary)?\s+table\s+(\w+)/gi)].map((m) => m[1].toLowerCase()))
  for (const m of sql.matchAll(/\binsert\s+into\s+(?:public\.)?(\w+)/gi)) {
    const table = m[1].toLowerCase()
    if (exportees.has(table) || temporaires.has(table)) continue
    if (!preparees.has(table)) {
      fautes.push(`${table} : ni l’export ni une migration préparée ne la créent`)
      continue
    }
    const bloc = blocs.find((b) => b.debut <= m.index && m.index < b.fin)
    if (!bloc || !new RegExp(`to_regclass\\(\\s*'public\\.${table}'\\s*\\)`, 'i').test(bloc.corps)) {
      fautes.push(`${table} : garnie hors d’un bloc qui la cherche par to_regclass`)
      continue
    }
    conditionnees++
  }
  return { fautes, conditionnees }
}

describe('le complément du leurre', () => {
  const exportees = tablesCreees(fichiersDuSchema())
  const preparees = new Set([...tablesCreees(fichiersPrepares())].filter((t) => !exportees.has(t)))

  it('garnit une table qu’une migration préparée créera sous la seule condition qu’elle existe', () => {
    // Le plancher : l'export crée plus de cent tables, les préparées une dizaine de plus (onze le 03/12/2026 : les tables de
    // B2, B4 et B7 rangées dans l'export, 286 à 288, par l'outil ; neuf le 04/12/2026 : les deux d'INAL5, 291, collée).
    expect(exportees.size).toBeGreaterThanOrEqual(100)
    expect(preparees.size).toBeGreaterThanOrEqual(9)
    const r = insertionsSansCondition(lire('outils/leurre/leurre_complement.sql'), exportees, preparees)
    expect(r.fautes).toEqual([])
    // Dix le 14/11/2026 : le document du cabinet et sa lecture (B2), le paquet d'archive et la conservation (INAL5), les
    // régularisations, les provisions, les stocks, la décision d'affectation et sa ligne, la déclaration d'inventaire (INV2,
    // INV4, LIA2, AFF2, INV3) — la répétition générale du 14/11/2026 a trouvé les six dernières absentes, et le banc arrêté.
    // Huit le 03/12/2026 : le document du cabinet et sa lecture (B2, 286, par l'outil) rangés dans l'export, garnis sans
    // condition désormais. Six le 04/12/2026 : le paquet téléchargé et la conservation (INAL5, 291, collée) de même. Sept le
    // même jour : le journal des exports vers un logiciel (EXP-Q3 (A), préparée), dont le logiciel se borne par une fonction.
    // Six le 08/12/2026 : le véhicule aux frais réels (préparée 28) rangé dans l'export avec la 35, garni sans condition
    // désormais, comme le journal des exports et les déductions du médecin le 07/12/2026.
    expect(r.conditionnees).toBeGreaterThanOrEqual(6)
  })

  it('le relevé voit un défaut planté', () => {
    const fautes = (texte: string) => insertionsSansCondition(texte, exportees, preparees).fautes.length
    const garnir = 'insert into public.provisions (dossier_id) select d from lc;'
    expect(fautes(garnir)).toBe(1)
    expect(fautes(`do $p$ begin if to_regclass('public.stocks_de_cloture') is not null then execute $i$${garnir}$i$; end if; end $p$;`)).toBe(1)
    expect(fautes(`do $p$ begin if to_regclass('public.provisions') is not null then execute $i$${garnir}$i$; end if; end $p$;`)).toBe(0)
    // Une table de l'export se garnit sans condition ; une table que rien ne crée est une faute.
    expect(fautes('insert into dossier_permanent (dossier_id) select d from lc;')).toBe(0)
    expect(fautes('insert into public.table_que_rien_ne_cree (dossier_id) select d from lc;')).toBe(1)
  })
})

// ── 6. « Démonstration », que le banc colle d'office ──────────────────────────────────────────────────────────────────────
//
// Depuis le 16/12/2026, la production porte « Démonstration » (outils/demonstration/demonstration.sql), un dossier fictif
// BASCULÉ dont l'exercice 2025 est VALIDÉ — deux états que le leurre ne porte pas (HISTORIQUE.md, « « DÉMONSTRATION » COLLÉ
// EN PRODUCTION »). Le banc le colle sur chaque copie (M, MD) et exige de chaque essai la même sortie que sans lui, et
// aucune écriture dans ses lignes. Ce que la suite en tient sans base : la ligne du paramètre que le banc remplit ;
// l'identifiant du dossier et le préfixe des siens, que le banc garde tels quels et que le détecteur classe à part ; et
// qu'aucun semis du banc ne contredise les catégories communes que le script exige, celles de la production (le jeu de
// départ les réécrivait : le collage s'y refusait, le 17/12/2026, et dix essais n'étaient pas jugés avec lui).

const BANC = lire('outils/leurre/banc.py')
const SCRIPT_DEMONSTRATION = lire('outils/demonstration/demonstration.sql')
/** Une constante texte de banc.py, à sa ligne : `NOM = '…'` ou `NOM = "…"`. */
const constanteDuBanc = (nom: string) => new RegExp(`^${nom} = (['"])(.+?)\\1$`, 'm').exec(BANC)?.[2] ?? null

/** Les catégories communes que le script de « Démonstration » exige avant d'écrire : code → [identifiant, compte]. */
function communesExigees(script: string): Map<string, [string, string]> {
  const liste = /select count\(\*\) into v_communes from \(values (.+?)\) as v\(id, code, compte\)/.exec(script)?.[1] ?? ''
  return new Map([...liste.matchAll(/\('([0-9a-f-]{36})', '(\w+)', '(\d+)'\)/g)].map((m) => [m[2], [m[1], m[3]] as [string, string]]))
}

/** Les comptes qu'un texte donne à une catégorie commune exigée, quand ils diffèrent de ceux du script. */
function contradictions(texte: string, exigees: Map<string, [string, string]>): string[] {
  return [...sansCommentairesPleins(texte).matchAll(/\('(\w+)',\s*'(\d{6})'/g)]
    .filter((m) => exigees.has(m[1]) && exigees.get(m[1])![1] !== m[2])
    .map((m) => `${m[1]} : ${m[2]} au lieu de ${exigees.get(m[1])![1]}`)
}

describe('« Démonstration », que le banc colle d’office', () => {
  it('le banc remplit la ligne du paramètre, garde l’identifiant du dossier et le préfixe des siens, que le détecteur classe', () => {
    const parametre = constanteDuBanc('PARAMETRE_DEMONSTRATION')
    expect(parametre).toContain('ADRESSE DU CHEF DU CABINET')
    expect(SCRIPT_DEMONSTRATION.split(parametre!).length - 1).toBe(1)
    const dossier = constanteDuBanc('DEMONSTRATION')
    const prefixe = constanteDuBanc('PREFIXE_DEMONSTRATION')
    expect(dossier).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(prefixe!.length).toBeGreaterThanOrEqual(12)
    expect(dossier!.startsWith(prefixe!)).toBe(true)
    expect(SCRIPT_DEMONSTRATION).toContain(`insert into dossiers`)
    expect(SCRIPT_DEMONSTRATION).toContain(`'${dossier}'`)
    // Le préfixe ne prend ni un dossier d'essai, ni un leurre : il ne classe que la démonstration.
    for (const fixe of Object.keys(REGLES.identifiants_fixes)) expect(fixe.startsWith(prefixe!), fixe).toBe(false)
    expect(new RegExp(REGLES.motifs.identifiant, 'i').test(dossier!)).toBe(false)
    expect(lire('outils/leurre/detecteur.sql')).toContain(`demonstration constant text := '${prefixe}';`)
  })

  it('aucun semis du banc ne contredit les catégories communes que le script exige, celles de la production', () => {
    const exigees = communesExigees(SCRIPT_DEMONSTRATION)
    expect(exigees.size).toBe(7)
    // Celles de la production : l'identifiant et le compte de chacune, dans la reprise de l'export.
    const reprise = lire('supabase/schema/reprise/categories_communes.sql')
    for (const [code, [id, compte]] of exigees) {
      expect(reprise, code).toMatch(new RegExp(`\\('${id}'::uuid, '${code}', '[^']*', \\d+, '${compte}'`))
    }
    const fautes: string[] = []
    for (const dossier of ['outils/leurre/semis', 'outils/leurre/semis/replique']) {
      for (const n of readdirSync(resolve(RACINE, dossier)).filter((f) => f.endsWith('.sql'))) {
        fautes.push(...contradictions(lire(`${dossier}/${n}`), exigees).map((f) => `${n} : ${f}`))
      }
    }
    expect(fautes).toEqual([])
  })

  it('le relevé des contradictions voit un défaut planté', () => {
    const exigees = communesExigees(SCRIPT_DEMONSTRATION)
    // Le jeu de départ d'avant le 17/12/2026.
    expect(contradictions("update categories set compte_comptable = v.compte from (values ('achats_fournisseurs', '606000', 'Achats'),\n"
      + "  ('assurance', '616000', 'Primes d''assurance')) v(code, compte, poste);", exigees))
      .toEqual(['achats_fournisseurs : 606000 au lieu de 606100', 'assurance : 616000 au lieu de 616100'])
    // Les comptes de la production, une catégorie que le script n'exige pas, un commentaire : rien à dire.
    expect(contradictions("from (values ('achats_fournisseurs', '606100', 'Achats'), ('gains_divers', '758000', 'Gains divers'))", exigees)).toEqual([])
    expect(contradictions("-- ('achats_fournisseurs', '606000', 'Achats')", exigees)).toEqual([])
  })
})
