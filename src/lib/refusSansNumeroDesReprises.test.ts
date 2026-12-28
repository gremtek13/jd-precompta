import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codesSql, messagesSql } from '../test/raiseSql'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { REFUS_ENCAISSEMENT_D_UNE_REPRISE } from './encaissementsDesReprises'
import {
  refusDeLaFacture, refusEnregistrementVente, remplirModele, type ContexteFacture, type ContexteVente, type FacturePourEncaissement,
  type LigneDeFacture, type RepriseDeLaFacture, type SaisieEncaissement,
} from './encaissementsFactures'
import { REFUS_DES_REPRISES_QUI_LES_NOMMENT, laRepriseDansSesRefus, type RepriseNommeeDansSesRefus } from './factureRepriseSansSonNumero'
import { REFUS_ENCAISSEMENT_DE_LA_PIECE_CITEE } from './recuParLaPieceCitee'

// LES ONZE AUTRES REFUS SANS LE NUMÉRO D'UNE FACTURE REPRISE (PATIENTSQL-Q5 (A), la préparée n° 216
// `refus_sans_numero_des_reprises`, PAS APPLIQUÉE, écrite sur les corps de la production, indépendante de la n° 205). Ce que la
// base fait, l'essai le joue sur une réplique (supabase/essais/refusSansNumeroDesReprises.sql) ; ici, le texte : chaque corps posé
// est celui de la production à ses valeurs près (le numéro remplacé par la date d'émission et le montant TTC, des commentaires),
// aucun mot de refus ne change, plus aucun numéro de facture reprise n'est dit (l'avoir et la facture de l'application gardent le
// leur), les empreintes se tiennent entre la migration, son retour et les essais, le retour rend les corps de la production, les
// deux se collent ; et la fenêtre des encaissements, seule à redire trois de ces refus avant le clic, sous
// `REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE` (joué dans ses deux états par un accesseur), confrontée mot pour mot à l'essai.
const drapeau = vi.hoisted(() => ({ sansNumero: false }))
vi.mock('./factureRepriseSansSonNumero', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./factureRepriseSansSonNumero')>()
  return { ...reel, get REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE() { return drapeau.sansNumero } }
})

const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_numero_des_reprises'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261228216100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDesReprises.sql'), 'utf8')
/** Les essais qui jouent ces refus et suivent les mots que la base porte : ils reconnaissent la n° 216 à son nom dans le corps. */
const ESSAIS_QUI_LA_RECONNAISSENT = ['facturesImportees', 'encaissementsDesReprises', 'recuParLaPieceCitee']
  .map((n) => ({ nom: n, texte: readFileSync(resolve(RACINE, `supabase/essais/${n}.sql`), 'utf8') }))
const TABLEAU = JSON.parse(readFileSync(resolve(RACINE, 'outils/preparees/tableau.json'), 'utf8')) as {
  preparees: { no: string; fichier: string; apres: string[] }[]
  ordre_de_la_chaine: string[]
}
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const rangee = migrationRangee(NOM)
/** L'export d'avant elle : en entier tant qu'elle est préparée ; rangée, ce qui la précède. */
const AVANT = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])

/** Les quatre fonctions : leur signature, leur en-tête, leurs droits ; la production d'avant elle. */
const FONCTIONS = [
  { nom: 'garder_factures_reprises', signature: '', entete: '() returns trigger', connecte: false },
  { nom: 'garder_lignes_des_factures_reprises', signature: '', entete: '() returns trigger', connecte: false },
  { nom: 'retirer_import', signature: 'uuid, uuid', entete: '(p_dossier_id uuid, p_import_id uuid) returns integer', connecte: true },
  {
    nom: 'enregistrer_encaissement', signature: 'uuid, uuid, date, numeric, text, uuid, jsonb', connecte: true,
    entete: '(p_dossier_id uuid, p_facture_id uuid, p_date date,\n  p_montant numeric, p_moyen text, p_ligne_bancaire_id uuid, p_repartition jsonb)\nreturns public.encaissements_factures',
  },
].map((f) => {
  const neuves = definitionsSql(f.nom, [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
  const rendues = definitionsSql(f.nom, [{ chemin: 'retour', texte: RETOUR }])
  return {
    ...f, neuves, rendues,
    production: prosrc(definitionsSql(f.nom, AVANT).at(-1)!.definition),
    neuf: prosrc(neuves[0]?.definition ?? ''),
  }
})

/** L'expression de la n° 205 qui nomme une facture par sa date d'émission et son montant TTC, sur l'alias `x`, les blancs
 *  réduits à une espace. */
const expression = (x: string) => `case when ${x}.date_emission is null then 'sans date' else 'du ' || to_char(${x}.date_emission, 'DD/MM/YYYY') end`
  + ` || case when coalesce(${x}.montant_ttc, 0) = 0 then '' else ' (' || case when ${x}.montant_ttc < 0 then '−' else '' end`
  + ` || replace(to_char(abs(${x}.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end`
/** La même dans le texte : les seuls blancs libres sont autour des `||` qui commencent une ligne. */
const expressionDansLeTexte = (x: string) => new RegExp(expression(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(' \\|\\| ').join('\\s+\\|\\|\\s+'), 'g')
const ALIAS = ['old', 'f', 'a', 'v_facture']
/** Le commentaire que la n° 216 pose devant le premier refus de chaque fonction (trois lignes), et la ligne devant les autres. */
const COMMENTAIRE = /\n +-- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son\n +-- numéro \(refus_sans_numero_des_reprises, la préparée n° 216, PATIENTSQL-Q5\) : ce numéro est un texte libre de l'ancien\n +-- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base\.\n/g
const UNE_LIGNE = /\n +-- (?:La facture reprise, nommée de même|Nommée de même ; l'avoir de l'application garde son numéro|La facture reprise et l'avoir repris qui la crédite, nommés de même|Nommée de même ; la facture de l'application garde son numéro) \(refus_sans_numero_des_reprises, la préparée n° 216\)\.\n/g
/** Un corps de la n° 216 ramené à celui de la production : les commentaires retirés, chaque expression rendue au numéro qu'elle
 *  remplace. */
const ramene = (neuf: string) => ALIAS.reduce((t, x) => t.replace(expressionDansLeTexte(x), `${x}.numero`), neuf.replace(COMMENTAIRE, '\n').replace(UNE_LIGNE, '\n'))
/** Les blancs réduits : une expression sur plusieurs lignes se compare à la colonne qu'elle remplace, sur une seule. */
const blancs = (sql: string) => sql.replace(/\s+/g, ' ').trim()
/** Une liste séparée aux virgules de premier niveau, hors chaînes, les blancs réduits. */
const elements = (liste: string) => {
  const valeurs: string[] = []
  let profondeur = 0
  let chaine = false
  let courant = ''
  for (const car of blancs(liste)) {
    if (car === "'") chaine = !chaine
    if (!chaine && car === '(') profondeur++
    if (!chaine && car === ')') profondeur--
    if (!chaine && profondeur === 0 && car === ',') { valeurs.push(courant.trim()); courant = '' } else courant += car
  }
  if (courant.trim()) valeurs.push(courant.trim())
  return valeurs
}
/**
 * Chaque refus d'un corps, ses mots et ses valeurs, chaque variable rendue à ce que la dernière sélection qui la pose y met
 * (`select <éléments> into <variables>`, une instruction qui commence une ligne) : ce que le refus dit, où qu'il le lise.
 */
const refusDe = (corps: string) => {
  const texte = sansCommentaires(corps)
  const selections = [...texte.matchAll(/\n\s*select\s+((?:(?!;)[\s\S])*?)\s+into\s+(v_\w+(?:\s*,\s*v_\w+)*)\b/g)]
    .map((m) => ({ position: m.index, elements: elements(m[1]), variables: m[2].split(',').map((v) => v.trim()) }))
  return [...texte.matchAll(/raise exception '((?:[^']|'')*)'([\s\S]*?)using errcode/g)].map((m) => ({
    modele: m[1].replace(/''/g, "'"),
    valeurs: elements(m[2].replace(/^\s*,/, '')).map((v) => {
      const s = selections.filter((x) => x.position < m.index && x.variables.includes(v)).at(-1)
      return s ? s.elements[s.variables.indexOf(v)] : v
    }),
  }))
}

/** Les refus que la n° 216 change : pour chaque fonction, chaque refus dont une valeur était le numéro d'un alias et dit
 *  désormais l'expression sur le même ; le rang de ces valeurs. Toute autre différence lève (dans le test qui le lit). */
const vus = () => FONCTIONS.flatMap((f) => {
  const hier = refusDe(f.production)
  const neufs = refusDe(f.neuf)
  if (hier.length !== neufs.length) throw new Error(`${f.nom} : ${hier.length} refus hier, ${neufs.length} sous la n° 216`)
  return neufs.flatMap((r, i) => {
    const rangs = r.valeurs.flatMap((v, j) => {
      const avant = hier[i].valeurs[j]
      if (v === avant) return []
      const alias = /^(\w+)\.numero$/.exec(avant)?.[1]
      if (!alias || v !== expression(alias)) throw new Error(`${f.nom}, refus ${i} : « ${avant} » devenu « ${v} »`)
      return [j]
    })
    return rangs.length ? [{ fonction: f.nom, modele: r.modele, rangs }] : []
  })
})

describe('les onze refus sans le numéro d’une facture reprise, en base (la préparée n° 216)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261228216000|schema/\\d{14})_${NOM}\\.sql$`))
    for (const f of FONCTIONS) {
      expect(f.neuves, f.nom).toHaveLength(1)
      expect(f.rendues, f.nom).toHaveLength(1)
      expect(f.neuves[0].definition, f.nom).toContain(`create or replace function public.${f.nom}${f.entete}\nlanguage plpgsql\nsecurity definer\nset search_path = public\nas $$`)
      expect(f.rendues[0].definition, f.nom).toContain(`create or replace function public.${f.nom}${f.entete}\nlanguage plpgsql\nsecurity definer\nset search_path = public\nas $$`)
    }
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDesReprises.sql'))).toBe(true)
  })

  it('chaque corps est celui de la production à ses valeurs près : la facture reprise nommée par sa date et son montant, aucun mot changé', () => {
    for (const f of FONCTIONS) {
      expect(f.production.length, f.nom).toBeGreaterThan(0)
      // Ramené (les commentaires retirés, l'expression rendue au numéro), le corps neuf est celui de la production, les blancs réduits.
      expect(blancs(ramene(f.neuf)), f.nom).toBe(blancs(f.production))
      // Les mêmes mots, les mêmes codes, dans le même ordre : seule la valeur change.
      expect(messagesSql(f.neuf), f.nom).toEqual(messagesSql(f.production))
      expect(codesSql(f.neuf), f.nom).toEqual(codesSql(f.production))
      expect(codesSql(f.neuf).length, f.nom).toBe(messagesSql(f.neuf).length)
      // Le nom de la migration dans le corps (les essais la reconnaissent ainsi) ; la production ne le portait pas, ni celui de la 205.
      expect(f.neuf, f.nom).toContain(NOM)
      expect(f.production, f.nom).not.toContain(NOM)
      expect(f.neuf, f.nom).not.toContain('refus_sans_numero_de_reprise,')
      expect(f.neuf.match(COMMENTAIRE), f.nom).toHaveLength(1)
    }
    expect(FONCTIONS.map((f) => f.neuf.match(UNE_LIGNE)?.length ?? 0)).toEqual([1, 1, 3, 2])
    // Les numéros lus : hier, ceux des sélections et des valeurs des refus ; sous elle, ceux des tris et des filtres seuls, et ceux
    // de l'avoir et de la facture de l'application (`a.numero`, `v.numero`, deux sélections du retrait).
    const numeros = (corps: string) => sansCommentaires(corps).match(/\b\w+\.numero\b/g) ?? []
    expect(FONCTIONS.map((f) => numeros(f.production).length)).toEqual([2, 2, 17, 3])
    expect(FONCTIONS.map((f) => numeros(f.neuf).length)).toEqual([0, 0, 12, 0])
    expect(FONCTIONS.map((f) => sansCommentaires(f.neuf).match(expressionDansLeTexte(ALIAS[0]))?.length ?? 0)).toEqual([2, 0, 0, 0])
    expect(FONCTIONS.map((f) => sansCommentaires(f.neuf).match(expressionDansLeTexte('f'))?.length ?? 0)).toEqual([0, 2, 4, 0])
    expect(FONCTIONS.map((f) => sansCommentaires(f.neuf).match(expressionDansLeTexte('a'))?.length ?? 0)).toEqual([0, 0, 1, 0])
    expect(FONCTIONS.map((f) => sansCommentaires(f.neuf).match(expressionDansLeTexte('v_facture'))?.length ?? 0)).toEqual([0, 0, 0, 3])
  })

  it('les onze refus nomment la facture reprise par sa date et son montant ; l’avoir et la facture de l’application gardent leur numéro ; le module les liste', () => {
    const VUS = vus()
    expect(VUS).toHaveLength(11)
    expect(VUS.map((v) => ({ fonction: v.fonction, rangs: v.rangs })))
      .toEqual(REFUS_DES_REPRISES_QUI_LES_NOMMENT.map((r) => ({ fonction: r.fonction, rangs: [...r.rangs] })))
    expect(new Set(REFUS_DES_REPRISES_QUI_LES_NOMMENT.map((r) => `${r.fonction}:${r.cle}`)).size).toBe(11)
    // Plus aucune valeur d'un refus ne dit un numéro, sauf l'avoir de l'application et la facture qui continue la série.
    const restants = FONCTIONS.flatMap((f) => refusDe(f.neuf).flatMap((r) => r.valeurs.filter((v) => /\bnumero\b/.test(v))
      .map((v) => `${f.nom} : ${v} — ${r.modele.slice(0, 50)}`)))
    expect(restants).toEqual([
      'retirer_import : a.numero — La facture reprise % a un avoir de l\'application (',
      'retirer_import : v.numero — L\'application a continué la série de la facture re',
    ])
    // Les trois refus de l'encaissement sont ceux que la fenêtre des encaissements redit, sous leur clé, aux mots de la base.
    const duModule = [...REFUS_ENCAISSEMENT_D_UNE_REPRISE, ...REFUS_ENCAISSEMENT_DE_LA_PIECE_CITEE]
    REFUS_DES_REPRISES_QUI_LES_NOMMENT.forEach((r, i) => {
      if (r.fonction !== 'enregistrer_encaissement') return
      expect(duModule.find((x) => x.cle === r.cle)?.modele, r.cle).toBe(VUS[i].modele)
    })
  })

  it('sa garde de tête part des corps de la production, et dit le sien « déjà en base » ; elle ne suppose aucune autre préparée', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const fin = /\bdo\s+\$fin\$([\s\S]*?)\$fin\$/.exec(sansCommentaires(MIGRATION))![1]
    for (const f of FONCTIONS) {
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.production)}')`)
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.neuf)}')`)
      // La garde de fin relit le corps posé et les droits d'hier : le retrait et l'encaissement à authenticated, aucune à anon.
      expect(fin, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.neuf)}', ${f.connecte}, false)`)
    }
    expect(tete).toContain('est déjà en base : elle ne s\'\'applique pas deux fois.')
    expect(tete).toContain("n''est plus ce que cette migration remplace (le corps de la production)")
    // Au banc : sans dépendance, dans l'ordre de la chaîne avant la double authentification.
    const ligne = TABLEAU.preparees.find((p) => p.fichier === LA_MIGRATION[0].split('/').pop())
    if (!rangee) {
      expect(ligne?.apres).toEqual([])
      expect(TABLEAU.ordre_de_la_chaine).toContain(ligne!.no)
      expect(TABLEAU.ordre_de_la_chaine.indexOf(ligne!.no)).toBeLessThan(TABLEAU.ordre_de_la_chaine.indexOf('20'))
    }
  })

  it('l’empreinte de chaque corps posé est celle que ses gardes, son retour et l’essai attendent', () => {
    for (const f of FONCTIONS) {
      const pose = md5(f.neuf)
      // Deux fois dans la migration : « déjà en base » en tête, la garde de fin ; une fois dans le retour (sa garde de tête).
      expect(sansCommentaires(MIGRATION).split(`'${pose}'`), f.nom).toHaveLength(3)
      expect(sansCommentaires(MIGRATION).split(`'${md5(f.production)}'`), f.nom).toHaveLength(2)
      expect(sansCommentaires(RETOUR).split(`'${pose}'`), f.nom).toHaveLength(2)
      expect(ESSAI, f.nom).toContain(`${f.nom}:true:search_path=public:${pose}:`)
    }
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansNumeroDesReprises', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`and position\\('${NOM}' in \\w+\\.prosrc\\) > 0`))
    }
  })

  it('le retour rend les quatre corps de la production ; les deux se collent, le mot de la suppression dans le seul retrait', () => {
    for (const f of FONCTIONS) {
      expect(prosrc(f.rendues[0].definition), f.nom).toBe(f.production)
      // Son empreinte en tête (« rien à défaire ») et dans la garde de fin.
      expect(sansCommentaires(RETOUR).split(`'${md5(f.production)}'`), f.nom).toHaveLength(3)
    }
    const retrait = FONCTIONS.find((f) => f.nom === 'retirer_import')!
    const suppressions = (texte: string) => sansCommentaires(texte).replace(/'DELETE'/g, '').match(/\bdelete\b/gi)?.length ?? 0
    for (const [texte, corps] of [[MIGRATION, retrait.neuf], [RETOUR, retrait.production]] as const) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le mot de la suppression : les trois `delete from` du retrait d'un import (les factures et le lot, hier comme sous elle),
      // et `tg_op` dans les gardes ; il retient l'outil, d'où le collage.
      expect(suppressions(corps)).toBe(3)
      expect(suppressions(texte)).toBe(3)
      expect(texte).toContain('À COLLER')
      expect(texte).not.toContain("PAR L'OUTIL")
      expect(texte).not.toMatch(/\\u[0-9a-f]{4}/i)
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 216')
    // Sans elle, le défaut se reproduit : le refus d'hier nomme la facture reprise par son numéro.
    expect(ESSAI).toContain("issue = '23514 La facture JETON216 DUPONT Jean 1 est reprise de l''ancien logiciel : ses lignes ne changent pas.'")
  })
})

describe('la facture reprise nommée dans ces refus (laRepriseDansSesRefus)', () => {
  it('selon l’état, sans valeur par défaut : sa date et son montant, ou son numéro (« <NULL> » nul, comme la base) ', async () => {
    const f: RepriseNommeeDansSesRefus = { numero: 'DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 120 }
    expect(laRepriseDansSesRefus(f, true)).toBe('du 01/02/2026 (120,00 €)')
    expect(laRepriseDansSesRefus(f, false)).toBe('DUPONT Jean 1')
    expect(laRepriseDansSesRefus({ ...f, montant_ttc: -60 }, true)).toBe('du 01/02/2026 (−60,00 €)')
    expect(laRepriseDansSesRefus({ ...f, numero: null }, false)).toBe('<NULL>')
    expect(laRepriseDansSesRefus({ ...f, numero: null }, true)).toBe('du 01/02/2026 (120,00 €)')
    // Le chemin par défaut est celui du drapeau (lu sur le module réel, que l'accesseur ci-dessus ne touche pas).
    const reel = await vi.importActual<typeof import('./factureRepriseSansSonNumero')>('./factureRepriseSansSonNumero')
    expect(reel.laRepriseDansSesRefusALaBase(f)).toBe(reel.laRepriseDansSesRefus(f, reel.REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE))
  })
})

// ── L'essai, refus par refus : ce que la base dit (ses mots, la facture nommée comme le module la nomme), l'essai l'attend ──

/** L'essai, la date de la reprise et le numéro de l'avoir de l'application (qui suivent le mois où il se joue) rendus à des jetons. */
const ESSAI_AU_JETON = ESSAI.replace(/'\s*\|\|\s*le_jour\s*\|\|\s*'/g, '{JOUR}').replace(/'\s*\|\|\s*l_avoir\s*\|\|\s*'/g, '{AVOIR}')
const auJeton = (message: string) => message.split('01/12/2026').join('{JOUR}')
const attendu = (essai: string, code: string, message: string) => {
  const ligne = ESSAI_AU_JETON.split('\n').findIndex((l) => l.includes(`'${essai}. `))
  return { ligne, texte: ESSAI_AU_JETON.split('\n').slice(ligne, ligne + 4).join('\n'), cherche: `'${code} ${auJeton(message).replace(/'/g, "''")}'` }
}
// Les factures reprises de l'essai, à leur numéro, leur date et leur montant.
const R1: RepriseNommeeDansSesRefus = { numero: 'JETON216 DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 120 }
const R2: RepriseNommeeDansSesRefus = { numero: 'JETON216 MARTIN Paule 2', date_emission: '2026-02-03', montant_ttc: 600 }
const AVOIR_REPRIS: RepriseNommeeDansSesRefus = { numero: 'JETON216 AVOIR 5', date_emission: '2026-02-20', montant_ttc: -60 }
const SERIE: RepriseNommeeDansSesRefus = { numero: 'F2026-0042', date_emission: '2026-02-10', montant_ttc: 60 }
const modeleDe = (cle: string) => vus()[REFUS_DES_REPRISES_QUI_LES_NOMMENT.findIndex((r) => r.cle === cle)].modele
const base = (cle: string, ...valeurs: string[]) => remplirModele(modeleDe(cle), valeurs)

// La fenêtre des encaissements, sur les factures reprises R3 (biens et services), R1 et R4 (deux taux) de l'essai, reprise le
// 01/12/2026 ; la date du jour fixée.
const D = 'd1'
const AUJOURD_HUI = '2026-12-28'
const VENTE: ContexteVente = { anneesValidees: [], factures: [] }
const ligne = (ordre: number, prix: number, taux: number): LigneDeFacture =>
  ({ facture_id: 'r1', ordre, designation: `Prestation ${ordre}`, quantite: 1, prix_unitaire_ht: prix, taux_tva: taux })
function contexte(r: RepriseNommeeDansSesRefus, lignes: LigneDeFacture[], o: Partial<RepriseDeLaFacture> = {}): ContexteFacture {
  const ht = lignes.reduce((t, l) => t + l.prix_unitaire_ht, 0)
  const tva = lignes.reduce((t, l) => t + (l.prix_unitaire_ht * l.taux_tva) / 100, 0)
  const facture = {
    id: 'r1', dossier_id: D, statut: 'importee' as FacturePourEncaissement['statut'], type: 'facture', numero: r.numero,
    date_emission: r.date_emission, emetteur_siret: null, montant_ht: ht, montant_tva: tva, montant_ttc: r.montant_ttc,
    superpdp_invoice_id: null, tiers_nom: 'Client 216', source_de_la_vente: true,
  } as FacturePourEncaissement
  const reprise: RepriseDeLaFacture = {
    factureId: 'r1', repriseLe: '2026-12-01', natureOperation: 'services', encaisseAvantRepriseCentimes: 0,
    encaisseParTaux: [...new Set(lignes.map((l) => l.taux_tva))].map((taux) => ({ taux, encaisseCentimes: 0 })),
    crediteParLesReprisCentimes: 0, crediteParLesReprisParTaux: [], ...o,
  }
  return { dossierId: D, facture, lignes, transmissions: [], evenementsSuperpdp: [], statutsRecus: [], encaissements: [], parts: [], reprise }
}
const saisie = (date: string): SaisieEncaissement =>
  ({ date, montant: 10, moyen: 'virement', ligneBancaireId: null, repartition: [{ taux: 20, montant: 10 }] })
const juger = (c: ContexteFacture, date: string) => refusEnregistrementVente(c, saisie(date), [], AUJOURD_HUI, true, VENTE)
const R3: RepriseNommeeDansSesRefus = { numero: 'JETON216 3', date_emission: '2026-02-05', montant_ttc: 360 }
const R4: RepriseNommeeDansSesRefus = { numero: 'JETON216 4', date_emission: '2026-02-07', montant_ttc: 230 }
const ECRAN = {
  'RN-E1': () => refusDeLaFacture(contexte(R3, [ligne(1, 100, 20), ligne(2, 200, 20)], { natureOperation: 'mixte' })),
  'RN-E2': () => juger(contexte(R1, [ligne(1, 100, 20)]), '2026-11-30'),
  'RN-E3': () => juger(contexte(R4, [ligne(1, 100, 20), ligne(2, 100, 10)], { recuParSaPieceCentimes: 3000 }), '2026-12-01'),
} as const

beforeEach(() => {
  drapeau.sansNumero = false
})

describe('chaque refus que l’essai provoque, la base le dit sans le numéro, et la fenêtre des encaissements à l’octet', () => {
  it('les huit refus des gardes et du retrait : les mots de la base, la facture nommée comme le module la nomme, en toutes lettres', () => {
    const n = (r: RepriseNommeeDansSesRefus) => laRepriseDansSesRefus(r, true)
    const CAS: [string, string][] = [
      ['RN-B1', base('suppression', n(R1))],
      ['RN-B2', base('modification', n(R1))],
      ['RN-C1', base('lignes_existantes', n(R1))],
      ['RN-C2', base('lignes_neuves', n(R1))],
      ['RN-D1', base('encaissement', n(R1))],
      ['RN-D2', base('avoir_de_l_application', n(R2), '{AVOIR}')],
      ['RN-D3', base('avoir_repris_d_un_autre_import', n(R1), n(AVOIR_REPRIS))],
      ['RN-D4', base('serie_continuee', n(SERIE), 'F2026-0043')],
    ]
    for (const [essai, message] of CAS) {
      const a = attendu(essai, '23514', message)
      expect(a.ligne, essai).toBeGreaterThan(0)
      expect(a.texte, essai).toContain(a.cherche)
      expect(message, essai).not.toMatch(/JETON216|DUPONT|MARTIN|F2026-0042/)
    }
  })

  it('levé : la fenêtre des encaissements dit les trois refus de l’encaissement comme l’essai les attend de la base', () => {
    drapeau.sansNumero = true
    expect(ECRAN['RN-E1']()?.cle).toBe('reprise_mixte')
    expect(ECRAN['RN-E2']()?.cle).toBe('avant_la_reprise')
    expect(ECRAN['RN-E3']()?.cle).toBe('reprise_piece_plusieurs_taux')
    for (const [essai, juge] of Object.entries(ECRAN)) {
      const message = juge()!.message
      const a = attendu(essai, '22023', message)
      expect(a.ligne, essai).toBeGreaterThan(0)
      expect(a.texte, essai).toContain(a.cherche)
      expect(message, essai).not.toMatch(/JETON216|DUPONT|MARTIN/)
    }
  })

  it('baissé : le numéro de la facture reprise, comme hier', () => {
    expect(ECRAN['RN-E1']()?.message).toMatch(/^La facture JETON216 3 est reprise/)
    expect(ECRAN['RN-E2']()?.message).toMatch(/^La facture JETON216 DUPONT Jean 1 est reprise/)
    expect(ECRAN['RN-E3']()?.message).toMatch(/^La pièce citée par la facture reprise JETON216 4 a reçu/)
  })
})

describe('le drapeau REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre', async () => {
    const reel = await vi.importActual<typeof import('./factureRepriseSansSonNumero')>('./factureRepriseSansSonNumero')
    expect(reel.REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE).toBe(migrationRangee(NOM))
  })
})
