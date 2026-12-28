import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codesSql, messagesSql } from '../test/raiseSql'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import {
  REFUS_QUI_NOMMENT_LA_FACTURE_REPRISE, REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE, laFactureRepriseALaBase, laFactureRepriseDansLesRefus,
  laFactureRepriseSansSonNumero, type FactureRepriseNommee,
} from './factureRepriseSansSonNumero'
import {
  REFUS_DE_LA_PIECE_SANS_NOM_DE_FICHIER, REFUS_DU_REGLEMENT_SANS_NOM_DE_FICHIER, laPieceDansLesRefus, refusDeLaGardeDesReglementsSelon,
  refusDeLaPieceSelon, remplir, type RefusDeLaBase,
} from './pieceDUneFactureReprise'
import { REFUS_SANS_NOM_DE_FICHIER_EN_BASE, type PieceNommee } from './pieceSansNomDeFichier'
import { REFUS_CITER_AVEC_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER, refusDeLaCitationPourLaPieceRecueSelon } from './recuParLaPieceCitee'

// LES REFUS DE LA BASE SANS LE NUMÉRO D'UNE FACTURE REPRISE (PATIENTSQL-Q3 (A), la préparée n° 205 `refus_sans_numero_de_reprise`,
// PAS APPLIQUÉE, écrite sur les corps que pose la n° 141 `refus_sans_nom_de_fichier`). Ce que la base fait, l'essai le joue sur une
// réplique (supabase/essais/refusSansNumeroDeReprise.sql) ; ici, le texte : chaque corps posé est celui de la 141 à sa sélection
// près (le numéro remplacé par la date d'émission et le montant TTC, un commentaire), aucun mot de refus ne change, plus aucun
// numéro de facture reprise n'y est lu, les empreintes se tiennent entre la migration, son retour, la 141 et les essais, le retour
// rend les corps de la 141 ; et le module qui nomme la facture reprise à l'écran, sous `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE`,
// confronté mot pour mot à l'essai par les modules qui redisent ces refus, baissé par le numéro.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_numero_de_reprise'
const NOM_141 = 'refus_sans_nom_de_fichier'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const LA_141 = trouver(NOM_141)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const TEXTE_141 = readFileSync(resolve(RACINE, LA_141[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261228205100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDeReprise.sql'), 'utf8')
/** Les essais qui jouent ces refus et suivent les mots que la base porte : ils reconnaissent la n° 205 à son nom dans le corps. */
const ESSAIS_QUI_LA_RECONNAISSENT = [
  'refusSansNomDeFichier', 'pieceDUneFactureReprise', 'recuParLaPieceCitee', 'plancherALEcartDAlignement', 'reglementsDeLaPieceCitee',
].map((n) => ({ nom: n, texte: readFileSync(resolve(RACINE, `supabase/essais/${n}.sql`), 'utf8') }))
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
const rangee141 = migrationRangee(NOM_141)
/** L'export d'avant elle : en entier tant qu'elle est préparée ; rangée, ce qui la précède. */
const AVANT = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])
/** L'export d'avant la 141 : ce que la production porte tant que la 141 n'y est pas. */
const AVANT_LA_141 = fichiersDuSchema().filter((f) => !rangee141 || f.chemin < LA_141[0])

/** Les trois fonctions : leur signature, leur en-tête ; hier, le corps que pose la 141 (rangée ou non) ; la production d'avant. */
const FONCTIONS = [
  { nom: 'citer_piece_de_facture_reprise', signature: 'uuid, uuid, uuid', entete: '(p_dossier_id uuid, p_facture_id uuid, p_piece_id uuid) returns uuid' },
  { nom: 'garder_reglement_d_une_piece_reprise', signature: '', entete: '() returns trigger' },
  { nom: 'garder_piece_d_une_facture_reprise', signature: '', entete: '() returns trigger' },
].map((f) => {
  const neuves = definitionsSql(f.nom, [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
  const rendues = definitionsSql(f.nom, [{ chemin: 'retour', texte: RETOUR }])
  const de141 = rangee141 ? definitionsSql(f.nom, AVANT).at(-1)! : definitionsSql(f.nom, [{ chemin: LA_141[0], texte: TEXTE_141 }])[0]
  return {
    ...f, neuves, rendues,
    hier: prosrc(de141.definition),
    production: prosrc(definitionsSql(f.nom, AVANT_LA_141).at(-1)!.definition),
    neuf: prosrc(neuves[0]?.definition ?? ''),
  }
})

/** Le commentaire que la n° 205 pose devant chaque sélection qu'elle change : trois lignes ; et une ligne devant la seconde
 *  sélection de la citation. */
const COMMENTAIRE = /\n {2}-- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son\n {2}-- numéro \(refus_sans_numero_de_reprise, la préparée n° 205, PATIENTSQL-Q3\) : ce numéro est un texte libre de l'ancien\n {2}-- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base\. `v_numero` la porte\.\n/g
const UNE_LIGNE = /\n {2}-- L'autre facture reprise qui la cite, nommée de même \(refus_sans_numero_de_reprise, la préparée n° 205\)\.\n/g
/** L'expression qui nomme la facture reprise (l'alias `f` des sélections), les blancs entre ses morceaux libres. */
const EXPRESSION = new RegExp(String.raw`case when f\.date_emission is null then 'sans date' else 'du ' \|\| to_char\(f\.date_emission, 'DD/MM/YYYY'\) end\s+\|\| case when coalesce\(f\.montant_ttc, 0\) = 0 then '' else ' \(' \|\| case when f\.montant_ttc < 0 then '−' else '' end\s+\|\| replace\(to_char\(abs\(f\.montant_ttc\), 'FM999999999990\.00'\), '\.', ','\) \|\| ' €\)' end`, 'g')
/** Un corps de la n° 205 ramené à celui de la 141 : les commentaires retirés, chaque expression rendue au numéro qu'elle remplace. */
const ramene = (neuf: string) => neuf.replace(COMMENTAIRE, '\n').replace(UNE_LIGNE, '\n').replace(EXPRESSION, 'f.numero')
/** Les blancs réduits : une expression sur plusieurs lignes se compare à la colonne qu'elle remplace, sur une seule. */
const blancs = (sql: string) => sql.replace(/\s+/g, ' ').trim()
/** Chaque refus d'un corps : ses mots et ses valeurs (une liste séparée aux virgules de premier niveau). */
const refusDe = (corps: string) => [...corps.matchAll(/raise exception '((?:[^']|'')*)'([\s\S]*?)using errcode/g)].map((m) => {
  const valeurs: string[] = []
  let profondeur = 0
  let chaine = false
  let courant = ''
  for (const car of m[2].replace(/\s+/g, ' ').trim().replace(/^,\s*/, '')) {
    if (car === "'") chaine = !chaine
    if (!chaine && car === '(') profondeur++
    if (!chaine && car === ')') profondeur--
    if (!chaine && profondeur === 0 && car === ',') { valeurs.push(courant.trim()); courant = '' } else courant += car
  }
  if (courant.trim()) valeurs.push(courant.trim())
  return { modele: m[1].replace(/''/g, "'"), valeurs }
})
/** Le rang (à partir de 0) du « % » qui suit « facture reprise », parmi les « % » du modèle ; -1 s'il n'y en a pas. */
const rangDeLaReprise = (modele: string) => {
  const i = modele.indexOf('facture reprise %')
  return i < 0 ? -1 : modele.slice(0, i + 'facture reprise '.length).replace(/%%/g, '').split('%').length - 1
}

describe('les refus sans le numéro d’une facture reprise, en base (la préparée n° 205)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261228205000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LA_141).toHaveLength(1)
    for (const f of FONCTIONS) {
      expect(f.neuves, f.nom).toHaveLength(1)
      expect(f.rendues, f.nom).toHaveLength(1)
      expect(f.neuves[0].definition, f.nom).toContain(`create or replace function public.${f.nom}${f.entete}\nlanguage plpgsql\nsecurity definer\nset search_path = public\nas $$`)
    }
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNumeroDeReprise.sql'))).toBe(true)
  })

  it('chaque corps est celui de la 141 à sa sélection près : la facture reprise nommée par sa date et son montant, aucun mot changé', () => {
    for (const f of FONCTIONS) {
      expect(f.hier.length, f.nom).toBeGreaterThan(0)
      // La 141 a changé ce corps (le nom de la pièce) : la 205 part du sien, jamais de celui de la production.
      expect(f.hier, f.nom).toContain(NOM_141)
      expect(md5(f.hier), f.nom).not.toBe(md5(f.production))
      // Ramené (les commentaires retirés, l'expression rendue au numéro), le corps neuf est celui de la 141, les blancs réduits.
      expect(blancs(ramene(f.neuf)), f.nom).toBe(blancs(f.hier))
      // Les mêmes mots, les mêmes codes, dans le même ordre : seule la valeur change.
      expect(messagesSql(f.neuf), f.nom).toEqual(messagesSql(f.hier))
      expect(codesSql(f.neuf), f.nom).toEqual(codesSql(f.hier))
      // Le nom de la migration dans le corps (les essais la reconnaissent ainsi) ; la 141 ne le portait pas.
      expect(f.neuf, f.nom).toContain(NOM)
      expect(f.hier, f.nom).not.toContain(NOM)
      expect(f.neuf.match(COMMENTAIRE), f.nom).toHaveLength(1)
    }
    expect(FONCTIONS[0].neuf.match(UNE_LIGNE)).toHaveLength(1)
    // Le numéro d'une facture reprise n'est plus lu : il ne reste que celui de l'exemplaire d'une facture de l'application.
    const numeros = (corps: string) => sansCommentaires(corps).match(/\bf\.numero\b/g)?.length ?? 0
    expect(FONCTIONS.map((f) => numeros(f.hier))).toEqual([3, 1, 1])
    expect(FONCTIONS.map((f) => numeros(f.neuf))).toEqual([1, 0, 0])
    expect(sansCommentaires(FONCTIONS[0].neuf)).toContain("coalesce((select f.numero from public.factures_emises f where f.id = v_piece.facture_id), '(sans numéro)')")
    expect(FONCTIONS.map((f) => sansCommentaires(f.neuf).match(EXPRESSION)?.length ?? 0)).toEqual([2, 1, 1])
  })

  it('les huit refus qui disent « facture reprise % » la nomment par la variable de la sélection changée ; le module les liste', () => {
    const vus = FONCTIONS.flatMap((f) => refusDe(f.neuf).filter((r) => rangDeLaReprise(r.modele) >= 0)
      .map((r) => ({ fonction: f.nom, modele: r.modele, valeur: r.valeurs[rangDeLaReprise(r.modele)] })))
    expect(vus).toHaveLength(8)
    expect(vus.map((v) => v.fonction)).toEqual(REFUS_QUI_NOMMENT_LA_FACTURE_REPRISE.map((r) => r.fonction))
    // La valeur à la place de la facture reprise est celle que la sélection nomme : `v_numero`, ou `v_autre` pour l'autre facture.
    expect(vus.map((v) => v.valeur)).toEqual(['v_numero', 'v_autre', 'v_numero', 'v_numero', 'v_numero', 'v_numero', 'v_numero', 'v_numero'])
    // Chaque entrée de la liste est un refus d'un module, sous sa clé, au même rang, aux mots de la base.
    const modules: Record<string, readonly RefusDeLaBase[]> = {
      citer_piece_de_facture_reprise: REFUS_CITER_AVEC_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER,
      garder_reglement_d_une_piece_reprise: [REFUS_DU_REGLEMENT_SANS_NOM_DE_FICHIER],
      garder_piece_d_une_facture_reprise: REFUS_DE_LA_PIECE_SANS_NOM_DE_FICHIER,
    }
    REFUS_QUI_NOMMENT_LA_FACTURE_REPRISE.forEach((r, i) => {
      const du = modules[r.fonction].find((x) => x.cle === r.cle)
      expect(du, r.cle).toBeDefined()
      expect(du!.modele, r.cle).toBe(vus[i].modele)
      expect(rangDeLaReprise(du!.modele), r.cle).toBe(r.rang)
    })
    // L'exemplaire d'une facture de l'application n'en est pas : son numéro reste.
    expect(rangDeLaReprise(modules.citer_piece_de_facture_reprise.find((x) => x.cle === 'exemplaire')!.modele)).toBe(-1)
  })

  it('sa garde de tête suppose la 141 : les corps qu’elle pose, le refus devant ceux de la production, le sien « déjà en base »', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    for (const f of FONCTIONS) {
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.hier)}')`)
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.production)}')`)
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.neuf)}')`)
    }
    expect(tete).toContain("suppose la préparée n° 141 (refus_sans_nom_de_fichier), pas encore en base")
    expect(tete).toContain("Coller la 141 d''abord.")
    // Au banc : elle suit la 141, dans « apres » comme dans l'ordre de la chaîne.
    const ligne = TABLEAU.preparees.find((p) => p.fichier === LA_MIGRATION[0].split('/').pop())
    if (!rangee) {
      expect(ligne?.apres).toEqual(['141'])
      expect(TABLEAU.ordre_de_la_chaine.indexOf(ligne!.no)).toBeGreaterThan(TABLEAU.ordre_de_la_chaine.indexOf('141'))
    }
  })

  it('l’empreinte de chaque corps posé est celle que ses gardes, son retour et l’essai attendent', () => {
    for (const f of FONCTIONS) {
      const pose = md5(f.neuf)
      // Deux fois dans la migration : « déjà en base » en tête, la garde de fin ; une fois dans le retour (sa garde de tête).
      expect(sansCommentaires(MIGRATION).split(`'${pose}'`), f.nom).toHaveLength(3)
      expect(sansCommentaires(MIGRATION).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(2)
      expect(sansCommentaires(MIGRATION).split(`'${md5(f.production)}'`), f.nom).toHaveLength(2)
      expect(sansCommentaires(RETOUR).split(`'${pose}'`), f.nom).toHaveLength(2)
      expect(ESSAI, f.nom).toContain(`${f.nom}:true:search_path=public:${pose}:`)
    }
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansNumeroDeReprise', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`and position\\('${NOM}' in \\w+\\.prosrc\\) > 0`))
    }
  })

  it('le retour rend les trois corps de la 141, sans rien retirer ; les deux passent par l’outil', () => {
    for (const f of FONCTIONS) {
      expect(prosrc(f.rendues[0].definition), f.nom).toBe(f.hier)
      // Son empreinte en tête (« rien à défaire ») et dans la garde de fin ; celle de la production, « rien à défaire » aussi.
      expect(sansCommentaires(RETOUR).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(3)
      expect(sansCommentaires(RETOUR).split(`'${md5(f.production)}'`), f.nom).toHaveLength(2)
    }
    for (const texte of [MIGRATION, RETOUR]) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le mot de la suppression n'y paraît que dans `tg_op = 'DELETE'` (la garde de la pièce citée), que l'outil laisse passer.
      expect(sansCommentaires(texte).replace(/tg_op = 'DELETE'/g, '')).not.toMatch(/\bdelete\b/i)
      expect(texte).toContain("PAR L'OUTIL")
      expect(texte).not.toContain('À COLLER')
      expect(texte).not.toMatch(/\\u[0-9a-f]{4}/i)
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 205')
    // Sans elle, le défaut se reproduit : le refus d'hier nomme la facture reprise par son numéro.
    expect(ESSAI).toContain("issue like '23514 La facture reprise JETON205 DUPONT Jean 1 cite déjà la pièce %'")
  })
})

describe('la facture reprise nommée comme la base la nomme (laFactureRepriseSansSonNumero)', () => {
  it('sa date d’émission, puis son montant TTC quand il n’est pas zéro, comme la pièce', () => {
    expect(laFactureRepriseSansSonNumero({ date_emission: '2026-02-01', montant_ttc: 120 })).toBe('du 01/02/2026 (120,00 €)')
    expect(laFactureRepriseSansSonNumero({ date_emission: '2026-02-03', montant_ttc: 0 })).toBe('du 03/02/2026')
    expect(laFactureRepriseSansSonNumero({ date_emission: '2026-02-03', montant_ttc: null })).toBe('du 03/02/2026')
    expect(laFactureRepriseSansSonNumero({ date_emission: '2026-02-05', montant_ttc: -60.5 })).toBe('du 05/02/2026 (−60,50 €)')
    expect(laFactureRepriseSansSonNumero({ date_emission: '2026-02-07', montant_ttc: 1234567.89 })).toBe('du 07/02/2026 (1234567,89 €)')
  })

  it('selon l’état, sans valeur par défaut ; le chemin par défaut est celui du drapeau', () => {
    const f: FactureRepriseNommee = { numero: 'DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 120 }
    expect(laFactureRepriseDansLesRefus(f, true)).toBe('du 01/02/2026 (120,00 €)')
    expect(laFactureRepriseDansLesRefus(f, false)).toBe('DUPONT Jean 1')
    expect(laFactureRepriseALaBase(f)).toBe(laFactureRepriseDansLesRefus(f, REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE))
  })
})

// ── L'essai, refus par refus : ce que les modules disent, l'essai l'attend en toutes lettres ─────────────────────────────

/** L'essai, la date de la reprise (qui suit le mois où il se joue) rendue à un jeton ; le module la dit par le même jeton. */
const ESSAI_AU_JETON = ESSAI.replace(/'\s*\|\|\s*le_jour\s*\|\|\s*'/g, '{JOUR}')
const JOUR = '2026-12-01'
const auJeton = (message: string) => message.split('01/12/2026').join('{JOUR}')
const attendu = (essai: string, message: string) => {
  const ligne = ESSAI_AU_JETON.split('\n').findIndex((l) => l.includes(`'${essai}. `))
  return { ligne, texte: ESSAI_AU_JETON.split('\n').slice(ligne, ligne + 4).join('\n'), cherche: `'23514 ${auJeton(message).replace(/'/g, '\'\'')}'` }
}
// Les factures reprises et les pièces de l'essai, à leur date et leur montant.
const R1: FactureRepriseNommee = { numero: 'JETON205 DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 120 }
const R2: FactureRepriseNommee = { numero: 'JETON205 MARTIN Paule 2', date_emission: '2026-02-03', montant_ttc: 60 }
const R3: FactureRepriseNommee = { numero: 'JETON205 3', date_emission: '2026-02-05', montant_ttc: 120 }
const R4: FactureRepriseNommee = { numero: 'JETON205 4', date_emission: '2026-02-07', montant_ttc: 230 }
const piece = (lettre: string, date_piece: string, montant_ttc: number): PieceNommee => ({ nom_fichier: `essai-205-${lettre}.pdf`, date_piece, montant_ttc })
const PA = piece('a', '2026-02-20', 120)
const P = (p: PieceNommee) => laPieceDansLesRefus(p, true)

const CAS: { essai: string; module: (sans: boolean) => string | null }[] = [
  { essai: 'RN-B1', module: (s) => remplir(refusDeLaPieceSelon('citer', true)[2].modele, laFactureRepriseDansLesRefus(R1, s), P(PA)) },
  { essai: 'RN-B2', module: (s) => remplir(refusDeLaPieceSelon('citer', true)[6].modele, P(PA), laFactureRepriseDansLesRefus(R1, s)) },
  { essai: 'RN-B3', module: (s) => remplir(refusDeLaPieceSelon('citer', true)[7].modele, P(piece('b', '2026-03-05', 60)), '01/12/2026', '01/12/2026',
    laFactureRepriseDansLesRefus(R2, s)) },
  { essai: 'RN-B4', module: (s) => refusDeLaCitationPourLaPieceRecueSelon({ piece: piece('q', '2026-02-12', 120), numero: laFactureRepriseDansLesRefus(R3, s),
    recuCentimes: 12000, declareCentimes: 0, dejaCentimes: 1000, netCentimes: 12000, nombreDeTaux: 1 }, true)?.message ?? null },
  { essai: 'RN-B5', module: (s) => refusDeLaCitationPourLaPieceRecueSelon({ piece: piece('r', '2026-02-13', 230), numero: laFactureRepriseDansLesRefus(R4, s),
    recuCentimes: 3000, declareCentimes: 0, dejaCentimes: 1000, netCentimes: 23000, nombreDeTaux: 2 }, true)?.message ?? null },
  { essai: 'RN-C1', module: (s) => refusDeLaGardeDesReglementsSelon(PA, laFactureRepriseDansLesRefus(R1, s), JOUR, JOUR, true) },
  { essai: 'RN-D1', module: (s) => remplir(refusDeLaPieceSelon('piece', true)[0].modele, P(PA), laFactureRepriseDansLesRefus(R1, s)) },
  { essai: 'RN-D2', module: (s) => remplir(refusDeLaPieceSelon('piece', true)[1].modele, P(PA), laFactureRepriseDansLesRefus(R1, s)) },
]

describe('chaque refus que l’essai provoque, les modules le disent à l’octet (le drapeau levé), et sans le numéro', () => {
  it('levé : les mots que l’essai attend de la base, en toutes lettres, sans aucun numéro de facture reprise', () => {
    for (const c of CAS) {
      const message = c.module(true)
      expect(message, c.essai).not.toBeNull()
      const a = attendu(c.essai, message!)
      expect(a.ligne, c.essai).toBeGreaterThan(0)
      expect(a.texte, c.essai).toContain(a.cherche)
      expect(message, c.essai).not.toMatch(/JETON205|DUPONT|MARTIN|essai-205/)
    }
    // L'exemplaire d'une facture de l'application : le même refus dans les deux états, son numéro gardé.
    const exemplaire = remplir(refusDeLaPieceSelon('citer', true)[5].modele, P(piece('g', '2026-03-14', 60)), 'F2026-2051')
    const a = attendu('RN-B6', exemplaire)
    expect(a.texte).toContain(a.cherche)
  })

  it('baissé : le numéro de la facture reprise, comme hier', () => {
    for (const c of CAS) {
      expect(c.module(false), c.essai).toMatch(/JETON205 (DUPONT Jean 1|MARTIN Paule 2|3|4)/)
    }
  })
})

describe('le drapeau REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre, jamais avant celui de la 141', () => {
    expect(REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE).toBe(migrationRangee(NOM))
    expect(!REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE || REFUS_SANS_NOM_DE_FICHIER_EN_BASE).toBe(true)
  })
})
