import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codesSql, messagesSql } from '../test/raiseSql'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { SANS_ACOMPTE, refusDeLAvoir } from './acomptesDesFactures'
import type { LectureDeLaRepriseDeLOrigine } from './avoirDUneFactureReprise'
import { REFUS_AVOIR_D_UNE_REPRISE } from './encaissementsDesReprises'
import { remplirModele } from './encaissementsFactures'
import { REFUS_DES_AVOIRS_DE_REPRISE_QUI_LES_NOMMENT, lAvoirDeRepriseDansSesRefus, type RepriseNommeeDansSesRefus } from './factureRepriseSansSonNumero'
import { refusAvoir } from './factures'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'

// LES DEUX REFUS DE L'AVOIR D'UNE FACTURE REPRISE SANS SON NUMÉRO (PATIENTSQL-Q6 (A), la préparée n° 217
// `refus_sans_numero_des_avoirs_de_reprise`, PAS APPLIQUÉE, écrite sur le corps de la production d'`enregistrer_facture`,
// indépendante des n° 205 et 216). Ce que la base fait, l'essai le joue sur une réplique
// (supabase/essais/refusSansNumeroDesAvoirsDeReprise.sql) ; ici, le texte : le corps posé est celui de la production à ses valeurs
// près (le numéro remplacé par la date d'émission et le montant TTC, deux commentaires), aucun mot de refus ne change, plus aucun
// numéro de facture reprise n'est dit dans ces deux refus, les empreintes se tiennent entre la migration, son retour et les essais,
// le retour rend le corps de la production, les deux se collent ; et la fenêtre d'un avoir, qui redit ces deux refus avant le clic,
// sous `REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE` (joué dans ses deux états par un accesseur), confrontée mot pour mot à
// l'essai, ses montants au format de l'application (celui que `messageErreur` donne au refus rendu).
const drapeau = vi.hoisted(() => ({ sansNumero: false }))
vi.mock('./factureRepriseSansSonNumero', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./factureRepriseSansSonNumero')>()
  return { ...reel, get REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE() { return drapeau.sansNumero } }
})
vi.mock('./supabase', () => ({ supabase: {} }))

const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_numero_des_avoirs_de_reprise'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261229217100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDesAvoirsDeReprise.sql'), 'utf8')
/** L'essai qui joue ces refus et suit les mots que la base porte : il reconnaît la n° 217 à son nom dans le corps. */
const ESSAIS_QUI_LA_RECONNAISSENT = ['encaissementsDesReprises']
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
const SIGNATURE = 'uuid, uuid, jsonb, jsonb, boolean'
const ENTETE = '(p_dossier_id uuid, p_facture_id uuid, p_facture jsonb, p_lignes jsonb,\n  p_valider boolean default false)\n'
  + 'returns table(facture_id uuid, numero text)\nlanguage plpgsql\nsecurity definer\nset search_path = public\nas $$'
const NEUVES = definitionsSql('enregistrer_facture', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const RENDUES = definitionsSql('enregistrer_facture', [{ chemin: 'retour', texte: RETOUR }])
const PRODUCTION = prosrc(definitionsSql('enregistrer_facture', AVANT).at(-1)!.definition)
const NEUF = prosrc(NEUVES[0]?.definition ?? '')

/** L'expression des n° 205 et 216 qui nomme une facture par sa date d'émission et son montant TTC, sur l'alias `x`, les blancs
 *  réduits à une espace. */
const expression = (x: string) => `case when ${x}.date_emission is null then 'sans date' else 'du ' || to_char(${x}.date_emission, 'DD/MM/YYYY') end`
  + ` || case when coalesce(${x}.montant_ttc, 0) = 0 then '' else ' (' || case when ${x}.montant_ttc < 0 then '−' else '' end`
  + ` || replace(to_char(abs(${x}.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end`
/** La même dans le texte : les seuls blancs libres sont autour des `||` qui commencent une ligne. */
const expressionDansLeTexte = (x: string) => new RegExp(expression(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(' \\|\\| ').join('\\s+\\|\\|\\s+'), 'g')
/** Le commentaire que la n° 217 pose devant le premier des deux refus (trois lignes), et la ligne devant le second. */
const COMMENTAIRE = /\n +-- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son\n +-- numéro \(refus_sans_numero_des_avoirs_de_reprise, la préparée n° 217, PATIENTSQL-Q6\) : ce numéro est un texte libre de\n +-- l'ancien logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base\.\n/g
const UNE_LIGNE = /\n +-- La facture reprise, nommée de même \(refus_sans_numero_des_avoirs_de_reprise, la préparée n° 217\)\.\n/g
/** Le corps de la n° 217 ramené à celui de la production : les commentaires retirés, chaque expression rendue au numéro. */
const ramene = (neuf: string) => neuf.replace(COMMENTAIRE, '\n').replace(UNE_LIGNE, '\n').replace(expressionDansLeTexte('v_origine'), 'v_origine.numero')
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
/** Chaque refus d'un corps, ses mots et ses valeurs telles que le corps les écrit. */
const refusDe = (corps: string) => [...sansCommentaires(corps).matchAll(/raise exception '((?:[^']|'')*)'([\s\S]*?)using errcode/g)]
  .map((m) => ({ modele: m[1].replace(/''/g, "'"), valeurs: elements(m[2].replace(/^\s*,/, '')) }))

/** Les refus que la n° 217 change : chacun dont une valeur était `v_origine.numero` et dit désormais l'expression sur le même ; le
 *  rang de ces valeurs. Toute autre différence lève (dans le test qui le lit). */
const vus = () => {
  const hier = refusDe(PRODUCTION)
  const neufs = refusDe(NEUF)
  if (hier.length !== neufs.length) throw new Error(`${hier.length} refus hier, ${neufs.length} sous la n° 217`)
  return neufs.flatMap((r, i) => {
    const rangs = r.valeurs.flatMap((v, j) => {
      const avant = hier[i].valeurs[j]
      if (v === avant) return []
      if (avant !== 'v_origine.numero' || v !== expression('v_origine')) throw new Error(`refus ${i} : « ${avant} » devenu « ${v} »`)
      return [j]
    })
    return rangs.length ? [{ fonction: 'enregistrer_facture', modele: r.modele, rangs }] : []
  })
}

describe('les deux refus de l’avoir d’une facture reprise sans son numéro, en base (la préparée n° 217)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261229217000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(NEUVES).toHaveLength(1)
    expect(RENDUES).toHaveLength(1)
    expect(NEUVES[0].definition).toContain(`create or replace function public.enregistrer_facture${ENTETE}`)
    expect(RENDUES[0].definition).toContain(`create or replace function public.enregistrer_facture${ENTETE}`)
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDesAvoirsDeReprise.sql'))).toBe(true)
  })

  it('le corps est celui de la production à ses valeurs près : la facture reprise nommée par sa date et son montant, aucun mot changé', () => {
    expect(PRODUCTION.length).toBeGreaterThan(50_000)
    // Ramené (les commentaires retirés, l'expression rendue au numéro), le corps neuf est celui de la production, les blancs réduits.
    expect(blancs(ramene(NEUF))).toBe(blancs(PRODUCTION))
    // Les mêmes mots, les mêmes codes, dans le même ordre : seule la valeur change.
    expect(messagesSql(NEUF)).toEqual(messagesSql(PRODUCTION))
    expect(codesSql(NEUF)).toEqual(codesSql(PRODUCTION))
    expect(codesSql(NEUF).length).toBe(messagesSql(NEUF).length)
    // Le nom de la migration dans le corps (les essais la reconnaissent ainsi) ; la production ne le portait pas, ni ceux des 205
    // et 216 (leurs essais les reconnaissent au leur).
    expect(NEUF).toContain(NOM)
    expect(PRODUCTION).not.toContain(NOM)
    expect(NEUF).not.toMatch(/refus_sans_numero_de_reprise\b|refus_sans_numero_des_reprises/)
    expect(NEUF.match(COMMENTAIRE)).toHaveLength(1)
    expect(NEUF.match(UNE_LIGNE)).toHaveLength(1)
    expect(sansCommentaires(NEUF).match(expressionDansLeTexte('v_origine'))).toHaveLength(2)
    // Les numéros lus : `v_origine.numero` quitte ces deux refus, et reste dans ceux qui citent une facture de l'application ou un
    // acompte (le plafond, la finale, l'acompte).
    const numeros = (corps: string) => sansCommentaires(corps).match(/\bv_origine\.numero\b/g)?.length ?? 0
    expect(numeros(NEUF)).toBe(numeros(PRODUCTION) - 2)
  })

  it('les deux refus nomment la facture reprise par sa date et son montant ; le module les liste, et les redit sous leur clé', () => {
    const VUS = vus()
    expect(VUS.map((v) => ({ fonction: v.fonction, rangs: v.rangs })))
      .toEqual(REFUS_DES_AVOIRS_DE_REPRISE_QUI_LES_NOMMENT.map((r) => ({ fonction: r.fonction, rangs: [...r.rangs] })))
    REFUS_DES_AVOIRS_DE_REPRISE_QUI_LES_NOMMENT.forEach((r, i) => {
      expect(REFUS_AVOIR_D_UNE_REPRISE.find((x) => x.cle === r.cle)?.modele, r.cle).toBe(VUS[i].modele)
    })
    // Les autres refus qui disent un numéro le gardent, et ne nomment pas une facture reprise SEULE : le plafond (une facture
    // reprise ou de l'application), un acompte, une facture finale — « les autres relevés un par un » (PATIENTSQL-Q5 (A)).
    const restants = refusDe(NEUF).flatMap((r) => r.valeurs.filter((v) => /\bnumero\b/.test(v)).map(() => r.modele))
    expect(restants.length).toBeGreaterThan(0)
    expect(restants.some((m) => /est reprise de l'ancien logiciel/.test(m))).toBe(false)
  })

  it('sa garde de tête part du corps de la production, et dit le sien « déjà en base » ; elle ne suppose aucune autre préparée', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const fin = /\bdo\s+\$fin\$([\s\S]*?)\$fin\$/.exec(sansCommentaires(MIGRATION))![1]
    expect(md5(PRODUCTION)).toBe('ff8f1dd6c498b3c88c4b7163af77bda8')
    expect(tete).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(PRODUCTION)}')`)
    expect(tete).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(NEUF)}')`)
    // La garde de fin relit le corps posé et les droits d'hier : authenticated l'exécute, anon non.
    expect(fin).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(NEUF)}', true, false)`)
    expect(tete).toContain('est déjà en base : elle ne s\'\'applique pas deux fois.')
    expect(tete).toContain("n''est plus ce que cette migration remplace (le corps de la production)")
    // Au banc : sans dépendance, dans l'ordre de la chaîne après la n° 216 et avant la double authentification.
    const ligne = TABLEAU.preparees.find((p) => p.fichier === LA_MIGRATION[0].split('/').pop())
    if (!rangee) {
      expect(ligne?.apres).toEqual([])
      expect(TABLEAU.ordre_de_la_chaine).toContain(ligne!.no)
      expect(TABLEAU.ordre_de_la_chaine.indexOf(ligne!.no)).toBeLessThan(TABLEAU.ordre_de_la_chaine.indexOf('20'))
    }
  })

  it('l’empreinte du corps posé est celle que ses gardes, son retour et l’essai attendent', () => {
    const pose = md5(NEUF)
    // Deux fois dans la migration : « déjà en base » en tête, la garde de fin ; une fois dans le retour (sa garde de tête).
    expect(sansCommentaires(MIGRATION).split(`'${pose}'`)).toHaveLength(3)
    expect(sansCommentaires(MIGRATION).split(`'${md5(PRODUCTION)}'`)).toHaveLength(2)
    expect(sansCommentaires(RETOUR).split(`'${pose}'`)).toHaveLength(2)
    expect(ESSAI).toContain(`enregistrer_facture:true:search_path=public:${pose}:true:false`)
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansNumeroDesAvoirsDeReprise', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`and position\\('${NOM}' in \\w+\\.prosrc\\) > 0`))
    }
  })

  it('le retour rend le corps de la production ; les deux se collent, le mot de la suppression dans le seul corps', () => {
    expect(prosrc(RENDUES[0].definition)).toBe(PRODUCTION)
    // Son empreinte en tête (« rien à défaire ») et dans la garde de fin.
    expect(sansCommentaires(RETOUR).split(`'${md5(PRODUCTION)}'`)).toHaveLength(3)
    const suppressions = (texte: string) => sansCommentaires(texte).match(/\bdelete\b/gi)?.length ?? 0
    expect(suppressions(PRODUCTION)).toBeGreaterThan(0)
    for (const [texte, corps] of [[MIGRATION, NEUF], [RETOUR, PRODUCTION]] as const) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le mot de la suppression : celui du corps seul (les lignes du brouillon qu'il réécrit), hier comme sous elle ; il retient
      // l'outil, d'où le collage.
      expect(suppressions(corps)).toBe(suppressions(PRODUCTION))
      expect(suppressions(texte)).toBe(suppressions(PRODUCTION))
      expect(texte).toContain('À COLLER')
      expect(texte).not.toContain("PAR L'OUTIL")
      expect(texte).not.toContain('\\')
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 217')
    // Sans elle, le défaut se reproduit : le refus d'hier nomme la facture reprise par son numéro.
    expect(ESSAI).toContain("issue = '22023 La facture JETON217 MARTIN Paule 2 est reprise de l''ancien logiciel et mêle biens et services")
  })
})

// ── L'essai, refus par refus : ce que la base dit, la fenêtre d'un avoir le dit avant le clic, ses montants au format de l'écran ──

/** L'essai, la date de la reprise (qui suit le mois où il se joue) rendue à un jeton. */
const ESSAI_AU_JETON = ESSAI.replace(/'\s*\|\|\s*le_jour\s*\|\|\s*'/g, '{JOUR}')
// Les factures reprises de l'essai, à leur numéro, leur date et leur montant ; la reprise le 01/12/2026 (le jeton de l'essai).
const R1 = { id: 'r1', type: 'facture' as const, statut: 'importee' as never, numero: 'JETON217 DUPONT Jean 1', date_emission: '2026-02-01',
  montant_ttc: 120, nature_operation: 'services' as 'services' | 'mixte' }
const R2 = { ...R1, id: 'r2', numero: 'JETON217 MARTIN Paule 2', date_emission: '2026-02-05', montant_ttc: 360, nature_operation: 'mixte' as const }
const LUE: LectureDeLaRepriseDeLOrigine = { etat: 'lue', factureId: 'r1', repriseLe: '2026-12-01', crediteParLesRepris: 0 }
const LIGNES = [{ designation: 'Retour', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]
const ECRAN = {
  'RA-B1': () => refusAvoir(R2, '2026-12-29', LIGNES, 0, null),
  'RA-B2': () => refusAvoir(R1, '2026-11-30', LIGNES, 0, LUE),
} as const
/** Le refus de la base que l'essai attend, au format de l'écran : celui que `messageErreur` donne au refus rendu. */
const versLaBase = (texte: string) => texte.split('01/12/2026').join('{JOUR}')

beforeEach(() => {
  drapeau.sansNumero = false
})

describe('chaque refus que l’essai provoque, la base le dit sans le numéro, et la fenêtre d’un avoir le redit', () => {
  it('levé : la fenêtre dit les deux refus comme la base les rend, ses montants au format de l’application', () => {
    drapeau.sansNumero = true
    expect(ECRAN['RA-B1']()).toBe(remplirModele(REFUS_AVOIR_D_UNE_REPRISE[0].modele, ['du 05/02/2026 (360,00\u00a0€)']))
    expect(ECRAN['RA-B2']()).toBe(remplirModele(REFUS_AVOIR_D_UNE_REPRISE[1].modele, ['du 01/02/2026 (120,00\u00a0€)', '01/12/2026']))
    for (const [essai, juge] of Object.entries(ECRAN)) {
      const message = juge()!
      expect(message, essai).not.toMatch(/JETON217|DUPONT|MARTIN/)
      // L'essai écrit les mots de la base (« 360,00 € », une espace ordinaire) : remis au format de l'écran, ceux de la fenêtre.
      const ligne = ESSAI_AU_JETON.split('\n').findIndex((l) => l.includes(`'${essai}. `))
      expect(ligne, essai).toBeGreaterThan(0)
      const bloc = ESSAI_AU_JETON.split('\n').slice(ligne, ligne + 4).join('\n')
      const deLaBase = /= '22023 ((?:[^']|'')*)'/.exec(bloc)?.[1].replace(/''/g, "'") ?? ''
      expect(deLaBase, essai).toMatch(/^La facture du \d{2}\/\d{2}\/2026 \(\d+,\d{2} €\) est reprise de l'ancien logiciel/)
      expect(montantsAuFormatDeLApplication(deLaBase), essai).toBe(versLaBase(message))
    }
    // La copie de `refusAvoir` (lib/acomptesDesFactures.ts) rend les mêmes.
    expect(refusDeLAvoir(R2, SANS_ACOMPTE, '2026-12-29', LIGNES, 0, null)).toBe(ECRAN['RA-B1']())
    expect(refusDeLAvoir(R1, SANS_ACOMPTE, '2026-11-30', LIGNES, 0, LUE)).toBe(ECRAN['RA-B2']())
  })

  it('baissé : le numéro de la facture reprise, comme hier', () => {
    expect(ECRAN['RA-B1']()).toMatch(/^La facture JETON217 MARTIN Paule 2 est reprise de l'ancien logiciel et mêle biens et services/)
    expect(ECRAN['RA-B2']()).toMatch(/^La facture JETON217 DUPONT Jean 1 est reprise de l'ancien logiciel : son avoir se date du jour de la reprise des factures, le 01\/12\/2026,/)
    expect(refusDeLAvoir(R2, SANS_ACOMPTE, '2026-12-29', LIGNES, 0, null)).toBe(ECRAN['RA-B1']())
  })
})

describe('la facture reprise nommée dans ces refus (lAvoirDeRepriseDansSesRefus)', () => {
  it('selon l’état, sans valeur par défaut : sa date et son montant au format de l’écran, ou son numéro (rien s’il manque, comme hier)', () => {
    const f: RepriseNommeeDansSesRefus = { numero: 'DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 1200 }
    expect(lAvoirDeRepriseDansSesRefus(f, true)).toBe('du 01/02/2026 (1\u202f200,00\u00a0€)')
    expect(lAvoirDeRepriseDansSesRefus(f, false)).toBe('DUPONT Jean 1')
    expect(lAvoirDeRepriseDansSesRefus({ ...f, montant_ttc: -60 }, true)).toBe('du 01/02/2026 (−60,00\u00a0€)')
    expect(lAvoirDeRepriseDansSesRefus({ ...f, montant_ttc: 0 }, true)).toBe('du 01/02/2026')
    expect(lAvoirDeRepriseDansSesRefus({ ...f, numero: null }, false)).toBe('')
    expect(lAvoirDeRepriseDansSesRefus({ ...f, numero: null }, true)).toBe('du 01/02/2026 (1\u202f200,00\u00a0€)')
  })
})

describe('le drapeau REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre', async () => {
    const reel = await vi.importActual<typeof import('./factureRepriseSansSonNumero')>('./factureRepriseSansSonNumero')
    expect(reel.REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE).toBe(migrationRangee(NOM))
  })
})
