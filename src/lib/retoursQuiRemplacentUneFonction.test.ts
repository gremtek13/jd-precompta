import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { instructions, type Morceau, morceaux } from '../test/blocsSql'
import { lireLaGarde, lireLeTableau, typesDEntree } from '../test/retoursDesPreparees'
import { fichiersDuSchema } from '../test/schema'

// UN RETOUR QUI REMPLACE UNE FONCTION EN VÉRIFIE LE CORPS (18/12/2026). Le retour d'une migration rend chaque fonction qu'elle
// a remplacée à son corps d'avant elle (`create or replace`). Une migration d'APRÈS qui a repris la même fonction a changé ce
// corps en base : joué tel quel, le retour l'écraserait, et la reprise d'après se perdrait en silence — un drapeau levé dont
// la fonction n'existe plus, une règle de sécurité rendue à hier. Le cas qui l'a révélé : le retour de MCB4
// (`couverture_du_releve_par_compte`, 11/11/2026), sans garde, rendait `couverture_du_releve` au corps de `banque_du_client`
// (10/10/2026), par-dessus B6c (297 : la lecture au seul accès « Dossier ») et la n° 55 (326 : la couverture relue,
// d3e5352f…) ; joué sur une copie de la réplique égale à la production (326), il allait au bout. Deux autres aussi : celui
// d'A8d2a (`originaux_des_imports`) sur l'adresse de réponse (323), celui de LM3 (`fiche_liee_au_dossier_du_client`) sur la
// version lue des fiches (320).
//
// LA RÈGLE, celle de REPET-Q2 pour les préparées (remplacementsDesPreparees.test.ts), retournée : la garde de tête du retour —
// sa première instruction, un bloc `do` — nomme l'empreinte md5 du corps (`prosrc`, les retours chariot écartés) que SA
// migration a posé pour chaque fonction qu'il remplace, hors du texte de ses messages. Tant qu'une migration d'après tient la
// fonction, la garde se refuse : son retour se joue d'abord, qui rend ce corps (la seconde règle, plus bas, le vérifie), puis
// celui-ci. Une fonction que la migration a retirée (le retour la recrée par `create or replace`) : la garde se refuse tant
// qu'elle est en base (`to_regprocedure(…) is not null`). Un `create function` sans `or replace` n'écrase rien (il lève si la
// fonction est là) : il n'est pas jugé.
//
// La migration d'un retour `<version>_retour_<nom>.sql` est `<version>_<nom>.sql`, dans l'export (en production) ou dans
// supabase/preparees (préparée) ; ce que la base porte aujourd'hui, l'export rejoué dans son ordre (confronté fonction par
// fonction à une copie de la réplique égale à la production le 18/12/2026 : 536 fonctions, 536 empreintes égales). Pour une
// fonction posée par une préparée que celle du retour suppose (son « Après », au tableau du banc), le corps d'avant est celui que
// pose celle-là, que l'export ait la fonction ou non : la préparée s'applique après elle (24/12/2026 : le retour de la 73,
// MIXTE5-Q1 (A), rend la garde des parts de la 65, que l'export n'a pas ; 28/12/2026 : celui de la 205, PATIENTSQL-Q3 (A), rend
// les trois corps de la 141, que l'export a sous leur forme de production).
//
// Le scanner part de TOUS les retours (supabase/preparees/retour) ; une exception porte sa raison et se compte ; un plancher
// distingue « zéro faute » d'« aveugle » ; des défauts plantés prouvent qu'il voit.

type Fichier = { chemin: string; texte: string }
const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string): Fichier => ({ chemin, texte: readFileSync(RACINE + chemin, 'utf8') })
const sqlDe = (dossier: string): Fichier[] =>
  readdirSync(RACINE + dossier).filter((n) => n.endsWith('.sql')).sort().map((n) => lire(`${dossier}/${n}`))

// ── Ce qu'un texte fait des fonctions ───────────────────────────────────────────────────────────────────────────────────────

/** Une instruction en texte jusqu'à son premier corps : son code et ses littéraux entre apostrophes, les blancs réduits. */
function tete(ins: Morceau[]): string {
  const fin = ins.findIndex((m) => m.genre === 'corps')
  return ins.slice(0, fin < 0 ? ins.length : fin).map((m) => (m.genre === 'code' ? m.texte : `'${m.texte}'`)).join('').replace(/\s+/g, ' ').trim()
}

/** La parenthèse fermante qui répond à celle ouverte en `ouvrante`, les apostrophes sautées. */
function fermante(texte: string, ouvrante: number): number {
  let profondeur = 0
  let cite = false
  for (let i = ouvrante; i < texte.length; i++) {
    const c = texte[i]
    if (c === "'") cite = !cite
    else if (cite) continue
    else if (c === '(') profondeur++
    else if (c === ')' && --profondeur === 0) return i
  }
  throw new Error(`parenthèse jamais refermée : ${texte.slice(ouvrante, ouvrante + 80)}`)
}

/** Ce qu'une instruction fait d'une fonction de `public` : la définir (son corps), ou la retirer. */
type Geste =
  | { genre: 'definition'; identite: string; empreinte: string; remplace: boolean }
  | { genre: 'retrait'; identite: string }

const DEFINITION = /^create\s+(or\s+replace\s+)?function\s+(?:("?)(\w+)\2\.)?("?)(\w+)\4\s*\(/i
const RETRAIT = /^drop\s+function\s+(?:if\s+exists\s+)?([\s\S]*?)(?:\s+(?:cascade|restrict))?$/i

/** Les gestes d'un texte sur les fonctions, dans son ordre ; l'identité comme `to_regprocedure` la rend (`public.f(uuid,integer)`). */
function gestes(texte: string): Geste[] {
  const res: Geste[] = []
  for (const ins of instructions(texte)) {
    const t = tete(ins)
    const d = DEFINITION.exec(t)
    if (d) {
      if ((d[3] ?? 'public').toLowerCase() !== 'public') continue
      const ouvrante = d[0].length - 1
      const identite = `public.${d[5].toLowerCase()}(${typesDEntree(t.slice(ouvrante + 1, fermante(t, ouvrante)))})`
      const corps = ins.find((m) => m.genre === 'corps')
      if (!corps) throw new Error(`le corps de ${identite} ne s'ouvre pas par un délimiteur $…$`)
      // Le corps tel que la base le garde (`prosrc`), les retours chariot écartés comme les gardes les écartent.
      res.push({ genre: 'definition', identite, empreinte: md5(corps.texte.replace(/\r/g, '')), remplace: !!d[1] })
      continue
    }
    const r = RETRAIT.exec(t)
    if (!r) continue
    // Une ou plusieurs fonctions, séparées par des virgules hors des parenthèses.
    let profondeur = 0
    let debut = 0
    for (let i = 0; i <= r[1].length; i++) {
      const c = r[1][i]
      if (c === '(') profondeur++
      else if (c === ')') profondeur--
      else if (i === r[1].length || (c === ',' && profondeur === 0)) {
        const une = r[1].slice(debut, i).trim()
        debut = i + 1
        const m = /^(?:public\.)?(\w+)\s*\(([\s\S]*)\)$/i.exec(une)
        if (!m) throw new Error(`retrait de fonction illisible : « ${une} »`)
        res.push({ genre: 'retrait', identite: `public.${m[1].toLowerCase()}(${typesDEntree(m[2])})` })
      }
    }
  }
  return res
}

// ── Ce que la base porte : l'export rejoué ──────────────────────────────────────────────────────────────────────────────────

/**
 * L'export dans l'ordre où la base l'a reçu : chaque migration, précédée des objets d'hier que `rejouer.py` pose avant elle
 * (supabase/schema/reprise/objets_d_hier.sql, un bloc par « -- avant <version>_<nom> » : le corps d'hier de
 * `generate_code_email`, que le socle ne porte plus), puis le socle (sa forme d'aujourd'hui).
 */
function exportRejoue(): Fichier[] {
  const hier = new Map<string, Fichier>()
  const chemin = 'supabase/schema/reprise/objets_d_hier.sql'
  if (existsSync(RACINE + chemin)) {
    const texte = readFileSync(RACINE + chemin, 'utf8')
    const titres = [...texte.matchAll(/^-- avant (\d{14}_\w+)$/gm)]
    titres.forEach((t, k) => hier.set(t[1], { chemin: `${chemin}#${t[1]}`, texte: texte.slice(t.index, titres[k + 1]?.index ?? texte.length) }))
  }
  return fichiersDuSchema().flatMap((f) => {
    const avant = hier.get(f.chemin.replace(/^.*\//, '').replace(/\.sql$/, ''))
    return avant ? [avant, f] : [f]
  })
}

/** Les corps que la base porte après `fichiers` (identité → empreinte), une fonction retirée oubliée ; partie de `depart`. */
function corpsApres(fichiers: Fichier[], depart: Map<string, string> = new Map()): Map<string, string> {
  const corps = new Map(depart)
  for (const f of fichiers) {
    for (const g of gestes(f.texte)) {
      if (g.genre === 'definition') corps.set(g.identite, g.empreinte)
      else corps.delete(g.identite)
    }
  }
  return corps
}

// ── La garde de tête d'un retour ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le texte de la garde de tête — la première instruction du retour, un bloc `do` — sans ses commentaires ni le texte de ses
 * messages (`raise … '…'`) : son code et ses autres littéraux, ceux de ses corps imbriqués compris. Nul sans garde de tête.
 */
function texteDeLaGarde(retour: string): string | null {
  const premiere = instructions(retour)[0] ?? []
  const code = premiere.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ').trim()
  const corps = premiere.filter((m) => m.genre === 'corps')
  if (!/^do(?:\s+language\s+plpgsql)?$/i.test(code) || corps.length !== 1) return null
  const aplatir = (t: string): string => morceaux(t)
    .map((m) => (m.genre === 'code' ? m.texte : m.genre === 'litteral' ? `'${m.texte}'` : ` ${aplatir(m.texte)} `)).join('')
  return aplatir(corps[0].texte).replace(/\braise\s+(?:exception|notice|warning|info|log|debug)?\s*'(?:[^']|'')*'/gi, ' raise ')
}

// ── Le relevé ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Remplacement {
  /** `<nom de la migration>:<identité>` */
  cle: string
  retour: string
  identite: string
  /** Où vit la migration du retour : l'export (en production) ou supabase/preparees ; nulle si elle ne se trouve pas. */
  aller: 'production' | 'preparee' | null
  /** Le corps que la migration laisse à la fonction (son empreinte), `retiree` si elle la retire ; nul si elle n'y touche pas. */
  pose: string | null
  /** Le corps que la base porte aujourd'hui ; nul si elle n'a pas la fonction. */
  production: string | null
  /** Le corps que le retour rend. */
  rendu: string
  /** Le corps d'avant la migration : l'export rejoué jusqu'à elle ; pour une préparée, celui d'aujourd'hui, puis les préparées
   *  qu'elle suppose (« Après »), rejouées dans l'ordre de leurs noms : un corps qu'elles posent l'emporte. */
  avant: string | null
  /** La garde de tête se refuse dès que la base ne porte plus ce que la migration a posé. */
  verifiee: boolean
}

/** Les préparées qu'une préparée suppose : son « Après » au tableau du banc, dans l'ordre de leurs noms ; aucune hors du tableau. */
function prepareesSupposees(p: Fichier | undefined, preparees: Fichier[]): Fichier[] {
  if (!p) return []
  const tableau = lireLeTableau().preparees
  const apres = tableau.find((x) => p.chemin.endsWith(`/${x.fichier}`))?.apres ?? []
  const fichiers = apres.map((no) => tableau.find((x) => x.no === no)?.fichier)
  return preparees.filter((f) => fichiers.some((n) => n !== undefined && f.chemin.endsWith(`/${n}`)))
}

function releve(retours: Fichier[], preparees: Fichier[], exporte: Fichier[],
  supposees: (p: Fichier | undefined) => Fichier[] = (p) => prepareesSupposees(p, preparees)): Remplacement[] {
  const aujourdhui = corpsApres(exporte)
  return retours.flatMap((r) => {
    const fichier = r.chemin.replace(/^.*\//, '')
    const nom = /^\d{14}_retour_(\w+)\.sql$/.exec(fichier)?.[1]
    if (!nom) throw new Error(`nom de retour illisible : ${fichier}`)
    const motif = new RegExp(`(?:^|/)\\d{14}_${nom}\\.sql$`)
    const rang = exporte.findIndex((f) => motif.test(f.chemin))
    const preparee = preparees.find((f) => motif.test(f.chemin))
    const migration = rang >= 0 ? exporte[rang] : preparee
    const gestesDeLAller = migration ? gestes(migration.texte) : []
    // Une préparée : la base d'aujourd'hui, puis les préparées qu'elle suppose, qui s'appliquent avant elle.
    const avantLAller = rang >= 0 ? corpsApres(exporte.slice(0, rang)) : corpsApres(supposees(preparee), aujourdhui)
    const garde = texteDeLaGarde(r.texte)
    const marqueurs = garde === null ? new Set<string>() : lireLaGarde(r.texte).marqueurs
    return gestes(r.texte).flatMap((g) => {
      if (g.genre !== 'definition' || !g.remplace) return []
      const derniers = gestesDeLAller.filter((x) => x.identite === g.identite)
      const dernier = derniers[derniers.length - 1]
      const pose = dernier === undefined ? null : dernier.genre === 'definition' ? dernier.empreinte : 'retiree'
      const verifiee = garde !== null && pose !== null && (pose === 'retiree'
        ? marqueurs.has(g.identite)
        : /\bprosrc\b/i.test(garde) && new RegExp(`\\b${pose}\\b`).test(garde))
      return [{
        cle: `${nom}:${g.identite}`, retour: fichier, identite: g.identite, aller: rang >= 0 ? 'production' : preparee ? 'preparee' : null,
        pose, production: aujourdhui.get(g.identite) ?? null, rendu: g.empreinte,
        avant: avantLAller.get(g.identite) ?? null, verifiee,
      } satisfies Remplacement]
    })
  })
}

const RETOURS = sqlDe('supabase/preparees/retour')
const PREPAREES = sqlDe('supabase/preparees')
const EXPORT = exportRejoue()

/** Les retours qui ne rendent pas le corps d'avant leur migration, chacun avec sa raison. */
const RENDUS_D_UN_AUTRE_CORPS: Record<string, string> = {
  'facture_internationale:public.enregistrer_facture(uuid,uuid,jsonb,jsonb,boolean)': 'e7a (préparée, « refusee » au tableau du banc) '
    + 'part du corps d’enregistrer_facture d’acomptes_des_devis (6dc9348c…), repris depuis par A8a, LM1, RL, la 45 et la 44 : sa garde '
    + 'nomme ce corps d’hier et la migration refuse au collage (REPET-Q1) ; son retour, qui rend ce même corps, se récrit avec elle',
}

describe('un retour qui remplace une fonction en vérifie le corps : celui que sa migration a posé (18/12/2026)', () => {
  const liste = releve(RETOURS, PREPAREES, EXPORT)

  it('chaque remplacement : la garde de tête nomme l’empreinte du corps que sa migration a posé — aucune exception', () => {
    expect(liste.filter((r) => !r.verifiee).map((r) => `${r.cle} (${r.aller ?? 'migration introuvable'})`)).toEqual([])
  })

  it('chaque retour rend le corps d’avant sa migration — une exception, nommée', () => {
    const fautes = liste.filter((r) => r.aller !== null && r.rendu !== r.avant).map((r) => r.cle)
    expect(fautes.sort()).toEqual(Object.keys(RENDUS_D_UN_AUTRE_CORPS).sort())
    for (const raison of Object.values(RENDUS_D_UN_AUTRE_CORPS)) expect(raison.length).toBeGreaterThan(60)
  })

  it('le plancher : les retours lus, les remplacements périmés vus, les trois qui écrasaient refusés', () => {
    // 127 remplacements dans 61 retours le 18/12/2026 (ceux des préparées 56 et 57 compris), dont 39 périmés : une migration
    // d'après a repris la fonction ; 40 depuis la n° 56 rangée (327), qui reprend la fonction de la 55. Un retour reste quand sa
    // migration s'applique : ces nombres ne font que croître.
    expect(new Set(liste.map((r) => r.retour)).size).toBeGreaterThanOrEqual(61)
    expect(liste.length).toBeGreaterThanOrEqual(127)
    const perimes = liste.filter((r) => r.aller === 'production' && r.pose !== r.production)
    expect(perimes.length).toBeGreaterThanOrEqual(30)
    expect(liste.filter((r) => r.aller === 'production' && r.pose === r.production).length).toBeGreaterThanOrEqual(60)
    // Le cas qui l'a révélé : MCB4, `couverture_du_releve` reprise par B6c (297), par la n° 55 (326), puis par la n° 56 (327).
    const mcb4 = liste.find((r) => r.cle === 'couverture_du_releve_par_compte:public.couverture_du_releve(uuid)')
    expect(mcb4).toMatchObject({ aller: 'production', pose: '31448c136edc143091570bb674456444', production: '76d212d379d12db05759647f1114c66c', verifiee: true })
    // Les deux autres qui allaient au bout sur la copie de la réplique : périmés, désormais gardés.
    for (const cle of ['originaux_des_imports:public.enregistrer_parametres_facturation(uuid,uuid,jsonb)',
      'fiche_liee_au_dossier_du_client:public.enregistrer_contact(uuid,uuid,jsonb)']) {
      const r = liste.find((x) => x.cle === cle)
      expect(r, cle).toBeDefined()
      expect(r!.pose, cle).not.toBe(r!.production)
      expect(r!.verifiee, cle).toBe(true)
    }
    // Le retour de la n° 55 lui-même : périmé depuis la n° 56 (327), qui a repris la fonction ; sa garde, au corps que la 55 a posé,
    // se refuse tant que le retour de la 56 ne l'a pas rendu.
    expect(liste.find((r) => r.cle === 'convention_du_solde_et_couverture_relue:public.couverture_du_releve(uuid)'))
      .toMatchObject({ aller: 'production', pose: 'd3e5352f10209e09bd6a928ddc7118be', production: '76d212d379d12db05759647f1114c66c', verifiee: true })
    // Les préparées aussi : INV3 (`validation_de_l_inventaire`) rend valider_exercice au corps de production (65df5e35…). Ni ici ni
    // pour la n° 57, `aller` n'est retenu : le jour où la migration s'applique, elle passe dans l'export et le reste tient (la n° 56,
    // ci-dessous, l'a fait).
    expect(liste.find((r) => r.cle === 'validation_de_l_inventaire:public.valider_exercice(uuid,integer,jsonb,jsonb,jsonb)'))
      .toMatchObject({ rendu: '65df5e35dc5d0d82534a9e22eaaa8429', verifiee: true })
    // La n° 56 (`convention_du_solde_aux_seuls_voisins`, REL-BQ1-Q9, préparée le même jour, appliquée par l'outil le soir même,
    // 327) : son retour rend `couverture_du_releve` au corps de la 55 (d3e5352f…), gardé par le corps qu'elle pose (76d212d3…),
    // celui de la production.
    expect(liste.find((r) => r.cle === 'convention_du_solde_aux_seuls_voisins:public.couverture_du_releve(uuid)'))
      .toMatchObject({ aller: 'production', pose: '76d212d379d12db05759647f1114c66c', production: '76d212d379d12db05759647f1114c66c',
        rendu: 'd3e5352f10209e09bd6a928ddc7118be', avant: 'd3e5352f10209e09bd6a928ddc7118be', verifiee: true })
    // La n° 57 (`verrou_de_la_piece_reglee`, préparée le même jour) : son retour rend le virement groupé au corps de production
    // (fd756733…), gardé par le corps qui verrouille (321cc58c…).
    expect(liste.find((r) => r.cle === 'verrou_de_la_piece_reglee:public.regler_pieces_par_mouvement(uuid,jsonb)'))
      .toMatchObject({ pose: '321cc58c4280cfd53e1e644185e1eb36', rendu: 'fd756733e5a0a65ee90c8a68ede0ca49',
        avant: 'fd756733e5a0a65ee90c8a68ede0ca49', verifiee: true })
    // La 73 (`acquisition_avant_les_parts_des_biens`, MIXTE5-Q1 (A), préparée le 24/12/2026) : son retour rend la garde des parts
    // au corps que pose la 65 (94f65129…), que l'export n'a pas encore, gardé par le corps qu'elle pose (4c7163c1…).
    expect(liste.find((r) => r.cle === 'acquisition_avant_les_parts_des_biens:public.garder_parts_professionnelles_des_biens()'))
      .toMatchObject({ aller: 'preparee', pose: '4c7163c1166f21ba92324c5fd3f8d3e8', production: null,
        rendu: '94f651290bee1cb429961e23c7a4d3c6', avant: '94f651290bee1cb429961e23c7a4d3c6', verifiee: true })
    // La 205 (`refus_sans_numero_de_reprise`, PATIENTSQL-Q3 (A), préparée le 28/12/2026, après la 141 ; les deux par l'outil le
    // 29/12/2026, 345 et 346, rangées dans l'export) : son retour rend chacune des trois fonctions au corps que pose la 141, gardé
    // par le corps qu'elle pose, celui de la production. Le quatrième nombre, l'empreinte de production d'avant les deux.
    for (const [identite, pose, rendu] of [
      ['public.citer_piece_de_facture_reprise(uuid,uuid,uuid)', 'ff5a50d77c85d740f8dc683b6c7e26dc', '7cc303cf321e972a978e1c12caa6db17', '77a922ef4f1ab85dfe523f892debea98'],
      ['public.garder_reglement_d_une_piece_reprise()', '3497c53b5f8ac79e325d6510d2a39fc2', 'e7f1a5a6c3743839e0922ab9d46245ac', '60d15a7bc182bd7f9422d708e617ddd7'],
      ['public.garder_piece_d_une_facture_reprise()', 'c94a41b062a08e3775157d59b0235058', '95c91bf6e7d79ba795b9d3cb6790ad8a', 'cacad8a40eed2d998eee2f48ac5aa806'],
    ]) {
      expect(liste.find((r) => r.cle === `refus_sans_numero_de_reprise:${identite}`), identite)
        .toMatchObject({ aller: 'production', pose, production: pose, rendu, avant: rendu, verifiee: true })
    }
    // La 216 (`refus_sans_numero_des_reprises`, PATIENTSQL-Q5 (A), préparée le 28/12/2026, indépendante ; collée le 29/12/2026, 351,
    // rangée dans l'export) : son retour rend chacune des quatre fonctions au corps de la production d'avant elle, gardé par le corps
    // qu'elle pose, celui de la production. Le troisième nombre, l'empreinte d'avant.
    for (const [identite, pose, production] of [
      ['public.enregistrer_encaissement(uuid,uuid,date,numeric,text,uuid,jsonb)', 'f3ae6cf184912f829ee87e532053efd8', '4eac3326dfb077ade4ddade6c2efdbd1'],
      ['public.garder_factures_reprises()', '8c95d7b7b3109f49d11a9004dfeef33a', '0279817aa28a725d82f2661a5d0150ab'],
      ['public.garder_lignes_des_factures_reprises()', '7794ee18bb3216b680a7bf81dc564941', 'aec1413ddc51c8c91ceef395849efab2'],
      ['public.retirer_import(uuid,uuid)', 'cacd10ecb2b130bc51ccc2aad55ad03f', '80996ae447e3ac734e14e266332948fb'],
    ]) {
      expect(liste.find((r) => r.cle === `refus_sans_numero_des_reprises:${identite}`), identite)
        .toMatchObject({ aller: 'production', pose, production: pose, rendu: production, avant: production, verifiee: true })
    }
    // La 217 (`refus_sans_numero_des_avoirs_de_reprise`, PATIENTSQL-Q6 (A), préparée le 29/12/2026, indépendante) : son retour
    // rend `enregistrer_facture` au corps de la production (celui de la n° 44), que l'export porte.
    expect(liste.find((r) => r.cle === 'refus_sans_numero_des_avoirs_de_reprise:public.enregistrer_facture(uuid,uuid,jsonb,jsonb,boolean)'))
      .toMatchObject({ aller: 'preparee', pose: 'fb9190b91b6c8f798b161d30644aa464', production: 'ff8f1dd6c498b3c88c4b7163af77bda8',
        rendu: 'ff8f1dd6c498b3c88c4b7163af77bda8', avant: 'ff8f1dd6c498b3c88c4b7163af77bda8', verifiee: true })
    // La 218 (`refus_sans_numero_au_plafond_d_un_avoir`, PATIENTSQL-Q7 (A), préparée le 29/12/2026, après la 217) : son retour rend
    // `enregistrer_facture` au corps que pose la n° 217 (« avant » elle, par son « Après »), jamais à celui de la production.
    expect(liste.find((r) => r.cle === 'refus_sans_numero_au_plafond_d_un_avoir:public.enregistrer_facture(uuid,uuid,jsonb,jsonb,boolean)'))
      .toMatchObject({ aller: 'preparee', pose: '87c73055223cdfc1c9746e7262b2cd32', production: 'ff8f1dd6c498b3c88c4b7163af77bda8',
        rendu: 'fb9190b91b6c8f798b161d30644aa464', avant: 'fb9190b91b6c8f798b161d30644aa464', verifiee: true })
    // Le corps d'hier de `generate_code_email` (objets_d_hier) : le retour de CODEMAIL le rend.
    expect(liste.find((r) => r.cle === 'adresse_de_collecte_sans_accents:public.generate_code_email()'))
      .toMatchObject({ rendu: '990ac43ef6ed06d4516fcb67eecc512d', avant: '990ac43ef6ed06d4516fcb67eecc512d', verifiee: true })
    // Une signature surchargée se lit à part : les trois formes de changer_droits_acces de B1.
    expect(liste.filter((r) => r.retour.endsWith('_retour_trois_cases_de_l_acces.sql') && r.identite.startsWith('public.changer_droits_acces(')))
      .toHaveLength(3)
  })

  it('le scanner voit un défaut planté : sans garde, l’empreinte en commentaire, dans un message, d’hier ou d’aujourd’hui', () => {
    const exporte: Fichier[] = [
      { chemin: 'supabase/schema/20260101000000_f.sql', texte: 'create function public.f(p uuid) returns int language sql as $$ select 1 $$;' },
      { chemin: 'supabase/schema/20260102000000_pose.sql', texte: 'create or replace function public.f(p uuid) returns int language sql as $$ select 2 $$;' },
      { chemin: 'supabase/schema/20260103000000_apres.sql', texte: 'create or replace function public.f(p uuid) returns int language sql as $$ select 3 $$;' },
    ]
    const pose = md5(' select 2 ')
    const apres = md5(' select 3 ')
    const corps = 'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'
    const retour = (texte: string): Fichier => ({ chemin: 'supabase/preparees/retour/20260102000100_retour_pose.sql', texte })
    const verdict = (texte: string) => releve([retour(texte)], [], exporte)[0]
    const si = (empreinte: string) =>
      `do $garde$\nbegin\n  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.f(uuid)'))\n`
      + `     is distinct from '${empreinte}' then raise exception 'non'; end if;\nend\n$garde$;\n`
    // Le retour juste : la garde au corps que la migration a posé ; périmé, puisqu'une migration d'après l'a repris.
    expect(verdict(si(pose) + corps)).toMatchObject({ verifiee: true, pose, production: apres, rendu: md5(' select 1 '), avant: md5(' select 1 ') })
    expect(verdict(corps).verifiee).toBe(false)
    expect(verdict(`do $garde$ begin perform 1; end $garde$;\n${corps}`).verifiee).toBe(false)
    expect(verdict(`do $garde$ begin\n  -- '${pose}' prosrc\n  perform 1; end $garde$;\n${corps}`).verifiee).toBe(false)
    expect(verdict(`do $garde$ begin perform p.prosrc from pg_proc p; raise exception 'attendu ${pose}'; end $garde$;\n${corps}`).verifiee).toBe(false)
    // L'empreinte du corps d'aujourd'hui : la garde passerait, et le retour écraserait la reprise d'après.
    expect(verdict(si(apres) + corps).verifiee).toBe(false)
    // La garde après le remplacement ne garde rien : le corps est déjà écrasé quand elle se refuse.
    expect(verdict(corps + '\n' + si(pose)).verifiee).toBe(false)
    // Une surcharge : l'empreinte d'une autre signature ne vaut pas pour celle-ci.
    const surcharge = [...exporte, { chemin: 'supabase/schema/20260102000001_pose.sql', texte: 'create function public.f(p uuid, q int) returns int language sql as $$ select 9 $$;' }]
    const autre = `create or replace function public.f(p uuid, q integer) returns int language sql as $$ select 8 $$;\n`
    expect(releve([retour(si(pose) + autre)], [], surcharge)[0]).toMatchObject({ identite: 'public.f(uuid,integer)', verifiee: false })
    // Un `create function` sans `or replace` lève si la fonction est là : il n'est pas jugé.
    expect(releve([retour(corps.replace('or replace ', ''))], [], exporte)).toEqual([])
    // Une fonction que la migration retire : la garde se refuse tant qu'elle est en base.
    const retrait = [...exporte, { chemin: 'supabase/schema/20260104000000_retrait.sql', texte: 'drop function public.f(uuid);' }]
    const recree = (g: string) => releve([{ chemin: 'supabase/preparees/retour/20260104000100_retour_retrait.sql', texte: g + corps }], [], retrait)[0]
    expect(recree(`do $garde$ begin if to_regprocedure('public.f(uuid)') is not null then raise exception 'là'; end if; end $garde$;\n`))
      .toMatchObject({ pose: 'retiree', verifiee: true })
    expect(recree(`do $garde$ begin if to_regprocedure('public.f(uuid)') is null then raise exception 'là'; end if; end $garde$;\n`).verifiee).toBe(false)
    // Une migration introuvable : rien ne dit ce qu'elle a posé.
    expect(releve([{ chemin: 'supabase/preparees/retour/20260105000100_retour_inconnue.sql', texte: si(pose) + corps }], [], exporte)[0])
      .toMatchObject({ aller: null, pose: null, verifiee: false })
    // Une préparée qui reprend une fonction que l'export n'a pas, posée par une préparée qu'elle suppose : le corps d'avant est
    // celui de celle-là ; sans elle, nul (et le retour se met en faute) ; une fonction de l'export qu'une supposée reprend : le corps
    // de la supposée (28/12/2026, la 205 sur la 141), et le retour qui rendrait la production se met en faute ; une fonction de
    // l'export qu'aucune supposée ne reprend garde la production pour avant.
    const posee: Fichier = { chemin: 'supabase/preparees/20260106000000_posee.sql', texte: 'create function public.g() returns int language sql as $$ select 4 $$;' }
    const reprise: Fichier = { chemin: 'supabase/preparees/20260107000000_reprise.sql', texte: 'create or replace function public.g() returns int language sql as $$ select 5 $$;' }
    const siG = si(md5(' select 5 ')).replace("'public.f(uuid)'", "'public.g()'")
    const rendG = 'create or replace function public.g() returns int language sql as $$ select 4 $$;'
    const retourDeLaReprise = (texte: string): Fichier => ({ chemin: 'supabase/preparees/retour/20260107000100_retour_reprise.sql', texte })
    expect(releve([retourDeLaReprise(siG + rendG)], [posee, reprise], exporte, () => [posee])[0])
      .toMatchObject({ aller: 'preparee', pose: md5(' select 5 '), production: null, rendu: md5(' select 4 '), avant: md5(' select 4 '), verifiee: true })
    expect(releve([retourDeLaReprise(siG + rendG)], [posee, reprise], exporte, () => [])[0]).toMatchObject({ avant: null })
    const repriseDeF: Fichier = { chemin: 'supabase/preparees/20260107000000_reprise.sql', texte: corps.replace('select 1', 'select 7') }
    const autreF: Fichier = { chemin: 'supabase/preparees/20260106000000_posee.sql', texte: corps.replace('select 1', 'select 6') }
    expect(releve([retourDeLaReprise(si(md5(' select 7 ')) + corps.replace('select 1', 'select 6'))], [autreF, repriseDeF], exporte, () => [autreF])[0])
      .toMatchObject({ production: apres, avant: md5(' select 6 '), rendu: md5(' select 6 '), verifiee: true })
    expect(releve([retourDeLaReprise(si(md5(' select 7 ')) + corps.replace('select 1', 'select 3'))], [autreF, repriseDeF], exporte, () => [autreF])[0])
      .toMatchObject({ production: apres, avant: md5(' select 6 '), rendu: apres })
    expect(releve([retourDeLaReprise(si(md5(' select 7 ')) + corps.replace('select 1', 'select 3'))], [autreF, repriseDeF], exporte, () => [])[0])
      .toMatchObject({ production: apres, avant: apres, rendu: apres })
  })
})
