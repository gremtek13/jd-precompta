import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codesSql, messagesSql } from '../test/raiseSql'
import { formatMoney } from './format'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import {
  REFUS_EXEMPLAIRE_D_UNE_SOURCE, REFUS_EXEMPLAIRE_D_UNE_SOURCE_SANS_NOM_DE_FICHIER, REFUS_VALIDATION_D_UNE_VENTE,
  REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER, refusDeLaModificationMarquee, refusDeLaModificationMarqueeSelon,
  refusDeLaValidationDUneVente, refusDeLaValidationDUneVenteSelon, refusDuLienDeLExemplaire, refusDuLienDeLExemplaireSelon,
  type FacturePourMarquer, type PieceMarquable, type VerdictDuPont,
} from './exemplairesDesFactures'
import {
  REFUS_CITER, REFUS_CITER_SANS_NOM_DE_FICHIER, REFUS_DE_LA_PIECE, REFUS_DE_LA_PIECE_SANS_NOM_DE_FICHIER, REFUS_DU_REGLEMENT,
  REFUS_DU_REGLEMENT_SANS_NOM_DE_FICHIER, REFUS_RETIRER, REFUS_RETIRER_SANS_NOM_DE_FICHIER, laPieceDansLesRefus,
  refusDeLaGardeDesReglementsSelon, refusDeLaPieceSelon, refusDuReglement, remplir, type RefusDeLaBase,
} from './pieceDUneFactureReprise'
import { REFUS_SANS_NOM_DE_FICHIER_EN_BASE, laPieceSansNomDeFichier, type PieceNommee } from './pieceSansNomDeFichier'
import {
  REFUS_CITER_AVEC_LA_PIECE_RECUE, REFUS_CITER_AVEC_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER, REFUS_CITER_DE_LA_PIECE_RECUE,
  REFUS_CITER_DE_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER, refusDeCiterSansNomDeFichierSelon, refusDeLaCitationPourLaPieceRecue,
  refusDeLaCitationPourLaPieceRecueSelon,
} from './recuParLaPieceCitee'

// LES REFUS DE LA BASE SANS LE NOM DE FICHIER D'UNE PIÈCE (PATIENTSQL-Q2, la préparée n° 141 `refus_sans_nom_de_fichier`, PAS
// APPLIQUÉE). Ce que la base fait, l'essai le joue sur une réplique (supabase/essais/refusSansNomDeFichier.sql) ; ici, le texte :
// chaque corps posé est celui de la production à ses refus près (le fichier remplacé par la date et le montant, les guillemets
// retirés, un commentaire), aucun fichier n'y est plus lu, les empreintes se tiennent entre la migration, son retour et les
// essais, le retour rend les corps d'hier ; et les modules qui redisent ces refus, sous `REFUS_SANS_NOM_DE_FICHIER_EN_BASE`,
// confrontés mot pour mot à la préparée et à l'essai, baissés par les mots d'hier.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_nom_de_fichier'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261226141100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansNomDeFichier.sql'), 'utf8')
/** Les essais qui jouent ces refus et suivent les mots que la base porte : leur fonction, celle qui dit la n° 141 en base. */
const ESSAIS_QUI_LA_RECONNAISSENT = [
  'exemplairesDesFactures', 'pieceDUneFactureReprise', 'recuParLaPieceCitee', 'plancherALEcartDAlignement', 'reglementsDeLaPieceCitee',
].map((n) => ({ nom: n, texte: readFileSync(resolve(RACINE, `supabase/essais/${n}.sql`), 'utf8') }))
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

/** Les six fonctions, leur signature, et la variable de la pièce dans leurs refus. */
const FONCTIONS = [
  { nom: 'garder_vente_d_un_dossier_bascule', signature: '' },
  { nom: 'garder_exemplaire_d_une_source', signature: '' },
  { nom: 'citer_piece_de_facture_reprise', signature: 'uuid, uuid, uuid' },
  { nom: 'retirer_piece_de_facture_reprise', signature: 'uuid, uuid' },
  { nom: 'garder_reglement_d_une_piece_reprise', signature: '' },
  { nom: 'garder_piece_d_une_facture_reprise', signature: '' },
].map((f) => {
  const neuves = definitionsSql(f.nom, [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
  const rendues = definitionsSql(f.nom, [{ chemin: 'retour', texte: RETOUR }])
  return {
    ...f, neuves, rendues,
    hier: prosrc(definitionsSql(f.nom, AVANT).at(-1)!.definition),
    neuf: prosrc(neuves[0]?.definition ?? ''),
  }
})

/** Le commentaire que la n° 141 pose dans chaque corps, devant ce qui lisait le fichier : trois lignes. */
const COMMENTAIRE = /\n {2}-- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier\n {2}-- \(refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2\) : un refus part aussi au journal de la base, et le\n {2}-- nom d'un fichier déposé par un praticien peut nommer un patient\.\n/g
/** L'expression qui nomme la pièce `x` (une ligne, ou la variable d'une sélection), les blancs entre ses morceaux libres. */
const expression = (x: string) => new RegExp(String.raw`case when ${x}\.date_piece is null then 'sans date' else 'du ' \|\| to_char\(${x}\.date_piece, 'DD/MM/YYYY'\) end\s+\|\| case when coalesce\(${x}\.montant_ttc, 0\) = 0 then '' else ' \(' \|\| case when ${x}\.montant_ttc < 0 then '−' else '' end\s+\|\| replace\(to_char\(abs\(${x}\.montant_ttc\), 'FM999999999990\.00'\), '\.', ','\) \|\| ' €\)' end`, 'g')
const LIGNES = ['new', 'old', 'p', 'v_piece']
/** Un corps de la n° 141 ramené à celui d'hier : le commentaire retiré, chaque expression rendue au fichier qu'elle remplace. */
const ramene = (neuf: string) => LIGNES.reduce((c, x) => c.replace(expression(x), `${x}.nom_fichier`), neuf.replace(COMMENTAIRE, '\n'))
/** Les blancs réduits : une expression sur plusieurs lignes se compare à la colonne qu'elle remplace, sur une seule. */
const blancs = (sql: string) => sql.replace(/\s+/g, ' ').trim()

describe('les refus sans le nom de fichier d’une pièce, en base (la préparée n° 141)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261226141000|schema/\\d{14})_${NOM}\\.sql$`))
    for (const f of FONCTIONS) {
      expect(f.neuves, f.nom).toHaveLength(1)
      expect(f.rendues, f.nom).toHaveLength(1)
      expect(f.neuves[0].definition, f.nom).toMatch(new RegExp(`^create or replace function public\\.${f.nom}\\(${f.signature.replace(/uuid/g, '\\w+ uuid')}\\)`, 'i'))
    }
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNomDeFichier.sql'))).toBe(true)
  })

  it('chaque corps est celui de la production à ses refus près : le fichier remplacé par la date et le montant, les guillemets retirés', () => {
    for (const f of FONCTIONS) {
      expect(f.hier.length, f.nom).toBeGreaterThan(0)
      // Ramené (le commentaire retiré, chaque expression rendue au fichier), le corps neuf est celui d'hier aux guillemets
      // des refus près, les blancs réduits.
      expect(blancs(ramene(f.neuf)), f.nom).toBe(blancs(f.hier.replace(/« % »/g, '%')))
      // Plus aucun fichier lu, nulle part dans le corps ; hier, il l'était.
      expect(sansCommentaires(f.neuf), f.nom).not.toMatch(/\bnom_fichier\b|« %|% »/)
      expect(sansCommentaires(f.hier), f.nom).toMatch(/\bnom_fichier\b/)
      // Le commentaire, une fois ; le nom de la migration dans le corps (les essais la reconnaissent ainsi), hier ne le portait pas.
      expect(f.neuf.match(COMMENTAIRE), f.nom).toHaveLength(1)
      expect(f.neuf, f.nom).toContain(NOM)
      expect(f.hier, f.nom).not.toContain(NOM)
      // Les mêmes codes, dans le même ordre.
      expect(codesSql(f.neuf), f.nom).toEqual(codesSql(f.hier))
      expect(f.neuves[0].definition, f.nom).toMatch(/language plpgsql\s+security definer\s+set search_path = public/)
    }
    // Quatorze refus nommaient le fichier ; chacun nomme la pièce par l'expression.
    const nommes = FONCTIONS.flatMap((f) => messagesSql(f.hier).filter((m) => m.includes('« % »')))
    expect(nommes).toHaveLength(14)
    expect(FONCTIONS.map((f) => LIGNES.reduce((n, x) => n + (sansCommentaires(f.neuf).match(expression(x))?.length ?? 0), 0)))
      .toEqual([3, 1, 6, 1, 1, 2])
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    for (const f of FONCTIONS) {
      // Le corps d'hier, que la production porte (REPET-Q2), et celui qu'elle pose (« déjà en base »).
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.hier)}')`)
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.neuf)}')`)
    }
  })

  it('l’empreinte de chaque corps posé est celle que ses gardes, son retour et l’essai attendent', () => {
    for (const f of FONCTIONS) {
      const pose = md5(f.neuf)
      // Deux fois dans la migration : « déjà en base » en tête, la garde de fin ; une fois dans le retour (sa garde de tête).
      expect(sansCommentaires(MIGRATION).split(`'${pose}'`), f.nom).toHaveLength(3)
      expect(sansCommentaires(MIGRATION).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(2)
      expect(sansCommentaires(RETOUR).split(`'${pose}'`), f.nom).toHaveLength(2)
      expect(ESSAI, f.nom).toContain(`${f.nom}:true:search_path=public:${pose}:`)
    }
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansNomDeFichier', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`and position\\('${NOM}' in \\w+\\.prosrc\\) > 0`))
    }
  })

  it('le retour rend les six corps d’hier, sans rien retirer ; les deux passent par l’outil', () => {
    for (const f of FONCTIONS) {
      expect(prosrc(f.rendues[0].definition), f.nom).toBe(f.hier)
      // Son empreinte en tête (« rien à défaire ») et dans la garde de fin.
      expect(sansCommentaires(RETOUR).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(3)
    }
    for (const texte of [MIGRATION, RETOUR]) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le mot de la suppression n'y paraît que dans `tg_op = 'DELETE'` (la garde de la pièce citée), que l'outil laisse passer.
      expect(sansCommentaires(texte).replace(/tg_op = 'DELETE'/g, '')).not.toMatch(/\bdelete\b/i)
      expect(texte).toContain("PAR L'OUTIL")
      expect(texte).not.toContain('À COLLER')
      // Aucun échappement que les outils décoderaient (`\u` suivi de quatre chiffres), aucun retour chariot.
      expect(texte).not.toMatch(/\\u[0-9a-f]{4}/i)
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 141')
  })
})

// ── Les modules qui redisent ces refus ─────────────────────────────────────────────────────────────────────────────────

/** Les refus d'une fonction de la préparée, et ceux d'hier tels que l'export les porte. */
const neufDe = (nom: string) => FONCTIONS.find((f) => f.nom === nom)!.neuf
const hierDe = (nom: string) => FONCTIONS.find((f) => f.nom === nom)!.hier
const modeles = (liste: readonly { modele: string }[]) => liste.map((r) => r.modele)

describe('les modules redisent chaque refus de la n° 141, dans l’ordre de la fonction, sous ses mots et ses codes', () => {
  it('G3 et G4 (exemplairesDesFactures.ts)', () => {
    expect(messagesSql(neufDe('garder_vente_d_un_dossier_bascule'))).toEqual(modeles(REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER))
    expect(codesSql(neufDe('garder_vente_d_un_dossier_bascule'))).toEqual(REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER.map((r) => r.code))
    expect(messagesSql(neufDe('garder_exemplaire_d_une_source'))).toEqual(modeles(REFUS_EXEMPLAIRE_D_UNE_SOURCE_SANS_NOM_DE_FICHIER))
    // Hier, les mots d'hier : les listes d'hier restent celles de l'export d'avant elle.
    expect(messagesSql(hierDe('garder_vente_d_un_dossier_bascule'))).toEqual(modeles(REFUS_VALIDATION_D_UNE_VENTE))
    expect(messagesSql(hierDe('garder_exemplaire_d_une_source'))).toEqual(modeles(REFUS_EXEMPLAIRE_D_UNE_SOURCE))
    expect(REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER.map((r) => r.cle)).toEqual(REFUS_VALIDATION_D_UNE_VENTE.map((r) => r.cle))
  })

  it('la citation, le retrait et les deux gardes de l’original (pieceDUneFactureReprise.ts, recuParLaPieceCitee.ts)', () => {
    const cas: [string, readonly RefusDeLaBase[], readonly RefusDeLaBase[]][] = [
      ['citer_piece_de_facture_reprise', REFUS_CITER_AVEC_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER, REFUS_CITER_AVEC_LA_PIECE_RECUE],
      ['retirer_piece_de_facture_reprise', REFUS_RETIRER_SANS_NOM_DE_FICHIER, REFUS_RETIRER],
      ['garder_reglement_d_une_piece_reprise', [REFUS_DU_REGLEMENT_SANS_NOM_DE_FICHIER], [REFUS_DU_REGLEMENT]],
      ['garder_piece_d_une_facture_reprise', REFUS_DE_LA_PIECE_SANS_NOM_DE_FICHIER, REFUS_DE_LA_PIECE],
    ]
    for (const [nom, sans, avec] of cas) {
      expect(messagesSql(neufDe(nom)), nom).toEqual(modeles(sans))
      expect(codesSql(neufDe(nom)), nom).toEqual(sans.map((r) => r.code))
      expect(messagesSql(hierDe(nom)), nom).toEqual(modeles(avec))
    }
    // Les sélecteurs, sans valeur par défaut.
    expect(refusDeLaPieceSelon('citer', false)).toBe(REFUS_CITER)
    expect(refusDeLaPieceSelon('citer', true)).toBe(REFUS_CITER_SANS_NOM_DE_FICHIER)
    expect(refusDeLaPieceSelon('retirer', true)).toBe(REFUS_RETIRER_SANS_NOM_DE_FICHIER)
    expect(refusDeLaPieceSelon('reglement', true)).toEqual([REFUS_DU_REGLEMENT_SANS_NOM_DE_FICHIER])
    expect(refusDeLaPieceSelon('piece', false)).toBe(REFUS_DE_LA_PIECE)
    expect(refusDeCiterSansNomDeFichierSelon(false)).toBe(REFUS_CITER_AVEC_LA_PIECE_RECUE)
    expect(refusDeCiterSansNomDeFichierSelon(true)).toBe(REFUS_CITER_AVEC_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER)
    expect(REFUS_CITER_DE_LA_PIECE_RECUE_SANS_NOM_DE_FICHIER.map((r) => r.cle)).toEqual(REFUS_CITER_DE_LA_PIECE_RECUE.map((r) => r.cle))
  })
})

describe('la pièce nommée comme la base la nomme (laPieceSansNomDeFichier)', () => {
  it('sa date, puis son montant TTC quand elle en a un, à l’écriture de la base', () => {
    expect(laPieceSansNomDeFichier({ date_piece: '2026-03-14', montant_ttc: 60 })).toBe('du 14/03/2026 (60,00 €)')
    expect(laPieceSansNomDeFichier({ date_piece: null, montant_ttc: null })).toBe('sans date')
    expect(laPieceSansNomDeFichier({ date_piece: null, montant_ttc: 300 })).toBe('sans date (300,00 €)')
    expect(laPieceSansNomDeFichier({ date_piece: '2026-03-10', montant_ttc: -100 })).toBe('du 10/03/2026 (−100,00 €)')
    expect(laPieceSansNomDeFichier({ date_piece: '2026-01-31', montant_ttc: 1234567.89 })).toBe('du 31/01/2026 (1234567,89 €)')
    // Un montant nul ou de zéro n'est pas lu : la date seule (la règle de la n° 140).
    expect(laPieceSansNomDeFichier({ date_piece: '2026-04-02', montant_ttc: 0 })).toBe('du 02/04/2026')
    expect(laPieceSansNomDeFichier({ date_piece: '2026-04-02', montant_ttc: null })).toBe('du 02/04/2026')
    expect(laPieceSansNomDeFichier({ date_piece: '2026-04-02', montant_ttc: 0.1 })).toBe('du 02/04/2026 (0,10 €)')
    // Le plus grand TTC que la colonne porte (numeric(12,2)) : dix chiffres, sous les douze que la base sait écrire.
    expect(laPieceSansNomDeFichier({ date_piece: '2026-04-02', montant_ttc: -9999999999.99 })).toBe('du 02/04/2026 (−9999999999,99 €)')
    // Ni le fichier, ni les guillemets.
    const piece: PieceNommee = { nom_fichier: 'Martin-Dupont.pdf', date_piece: '2026-04-02', montant_ttc: 12.5 }
    expect(laPieceDansLesRefus(piece, true)).toBe('du 02/04/2026 (12,50 €)')
    expect(laPieceDansLesRefus(piece, false)).toBe('Martin-Dupont.pdf')
  })

  // Relecture adverse du 25/12/2026 : ce que l'écran montre de la base (`montantsAuFormatDeLApplication`) est ce que les tests d'écran
  // attendent (src/test/pieceDansLesRefus.ts, `laPieceALEcran`), cas par cas : le montant au format de l'application, le signe gardé
  // devant lui, la date et « sans date » intactes.
  it('l’écran la redit au format de l’application, à l’identique de ce que ses tests attendent', () => {
    const cas: [string | null, number | null][] = [
      ['2026-03-14', 60], [null, null], [null, 300], ['2026-03-10', -100], ['2026-01-31', 1234567.89], ['2026-04-02', 0],
      ['2026-04-02', 0.1], ['2026-04-02', -9999999999.99],
    ]
    for (const [date_piece, montant_ttc] of cas) {
      const jour = date_piece === null ? null : date_piece.split('-').reverse().join('/')
      const attendu = `${jour === null ? 'sans date' : `du ${jour}`}${montant_ttc === null || montant_ttc === 0 ? ''
        : ` (${montant_ttc < 0 ? '−' : ''}${formatMoney(Math.abs(montant_ttc))})`}`
      expect(montantsAuFormatDeLApplication(laPieceSansNomDeFichier({ date_piece, montant_ttc })), `${date_piece} ${montant_ttc}`).toBe(attendu)
    }
  })
})

// ── L'essai, refus par refus : ce que le module dit, l'essai l'attend en toutes lettres ────────────────────────────────

/** L'essai, la date de la reprise (qui suit le mois où il se joue) rendue à un jeton ; le module la dit par le même jeton. */
const ESSAI_AU_JETON = ESSAI.replace(/'\s*\|\|\s*le_jour\s*\|\|\s*'/g, '{JOUR}')
const JOUR = '2026-12-01'
const auJeton = (message: string) => message.split('01/12/2026').join('{JOUR}')
const attendu = (essai: string, message: string) => {
  const ligne = ESSAI_AU_JETON.split('\n').findIndex((l) => l.includes(`'${essai}. `))
  return { ligne, texte: ESSAI_AU_JETON.split('\n').slice(ligne, ligne + 4).join('\n'), cherche: `'23514 ${auJeton(message).replace(/'/g, '\'\'')}'` }
}

// Les pièces de l'essai, à leur date et leur montant ; leur fichier, le jeton qu'aucun refus ne doit porter.
const pieceE = (lettre: string, date_piece: string | null, montant_ttc: number | null): PieceMarquable => ({
  id: `p${lettre}`, dossier_id: 'd141', type_piece: 'vente', statut: 'a_valider', nom_fichier: `essai-141-jeton141-${lettre}.pdf`,
  date_piece, montant_ttc, facture_id: null, vente_hors_des_factures: false,
})
const FACTURES: FacturePourMarquer[] = [{ id: 'f1411', dossier_id: 'd141', statut: 'validee', numero: 'F2026-1411', source_de_la_vente: true }]
const UNE: VerdictDuPont = { genre: 'une', factureId: 'f1411' }
const g3 = (piece: PieceMarquable, pont: VerdictDuPont, sans: boolean) =>
  refusDeLaValidationDUneVenteSelon(piece, { ...piece, statut: 'validee' }, { factures: FACTURES, basculeDuDossier: true, pont }, sans)?.message ?? null

const CAS: { essai: string; module: (sans: boolean) => string | null }[] = [
  { essai: 'RF-B1', module: (s) => g3(pieceE('s', '2026-03-14', 60), UNE, s) },
  { essai: 'RF-B2', module: (s) => g3(pieceE('x', '2026-03-15', 60), { genre: 'contraires' }, s) },
  { essai: 'RF-B3', module: (s) => g3(pieceE('c', null, null), { genre: 'aucune' }, s) },
  { essai: 'RF-B4', module: (s) => g3(pieceE('d', '2026-03-10', -100), { genre: 'aucune' }, s) },
  { essai: 'RF-B5', module: (s) => g3(pieceE('e', '2026-01-31', 1234567.89), { genre: 'aucune' }, s) },
  { essai: 'RF-B6', module: (s) => g3(pieceE('z', '2026-04-02', 0), { genre: 'aucune' }, s) },
  // La pièce telle qu'elle serait : la date et le montant que la mise à jour lui donne, pas ceux d'avant.
  { essai: 'RF-B7', module: (s) => refusDeLaValidationDUneVenteSelon(pieceE('d', '2026-03-10', -100),
    { ...pieceE('d', '2026-02-01', 42), statut: 'validee' }, { factures: FACTURES, basculeDuDossier: true, pont: { genre: 'aucune' } }, s)?.message ?? null },
  { essai: 'RF-C1', module: (s) => refusDuLienDeLExemplaireSelon({ ...pieceE('g', '2026-03-14', 60), facture_id: 'f1411' }, FACTURES, s)?.message ?? null },
  { essai: 'RF-D1', module: (s) => remplir(refusDeLaPieceSelon('citer', s)[2].modele, 'R-141-1', laPieceDansLesRefus(pieceE('a', '2026-02-20', 120), s)) },
  { essai: 'RF-D2', module: (s) => remplir(refusDeLaPieceSelon('citer', s)[5].modele, laPieceDansLesRefus(pieceE('g', '2026-03-14', 60), s), 'F2026-1411') },
  { essai: 'RF-D3', module: (s) => remplir(refusDeLaPieceSelon('citer', s)[6].modele, laPieceDansLesRefus(pieceE('a', '2026-02-20', 120), s), 'R-141-1') },
  { essai: 'RF-D4', module: (s) => remplir(refusDeLaPieceSelon('citer', s)[7].modele, laPieceDansLesRefus(pieceE('b', '2026-03-05', 60), s),
    '01/12/2026', '01/12/2026', 'R-141-2') },
  { essai: 'RF-D5', module: (s) => refusDeLaCitationPourLaPieceRecueSelon({ piece: pieceE('q', '2026-02-12', 120), numero: 'R-141-3',
    recuCentimes: 12000, declareCentimes: 0, dejaCentimes: 1000, netCentimes: 12000, nombreDeTaux: 1 }, s)?.message ?? null },
  { essai: 'RF-D6', module: (s) => refusDeLaCitationPourLaPieceRecueSelon({ piece: pieceE('r', '2026-02-13', 230), numero: 'R-141-4',
    recuCentimes: 3000, declareCentimes: 0, dejaCentimes: 1000, netCentimes: 23000, nombreDeTaux: 2 }, s)?.message ?? null },
  { essai: 'RF-E1', module: (s) => remplir(refusDeLaPieceSelon('retirer', s)[2].modele, laPieceDansLesRefus(pieceE('f', '2026-02-10', 50), s), '2026') },
  { essai: 'RF-F1', module: (s) => refusDeLaGardeDesReglementsSelon(pieceE('a', '2026-02-20', 120), 'R-141-1', JOUR, JOUR, s) },
  { essai: 'RF-G1', module: (s) => remplir(refusDeLaPieceSelon('piece', s)[0].modele, laPieceDansLesRefus(pieceE('a', '2026-02-20', 120), s), 'R-141-1') },
  { essai: 'RF-G2', module: (s) => remplir(refusDeLaPieceSelon('piece', s)[1].modele, laPieceDansLesRefus(pieceE('a', '2026-02-20', 120), s), 'R-141-1') },
]

describe('chaque refus que l’essai provoque, le module le dit à l’octet (le drapeau levé), et sans le fichier', () => {
  it('levé : les mots que l’essai attend de la base, en toutes lettres', () => {
    for (const c of CAS) {
      const message = c.module(true)
      expect(message, c.essai).not.toBeNull()
      const a = attendu(c.essai, message!)
      expect(a.ligne, c.essai).toBeGreaterThan(0)
      expect(a.texte, c.essai).toContain(a.cherche)
      expect(message, c.essai).not.toMatch(/jeton141|essai-141|\.pdf|«|»/)
    }
  })

  it('baissé : les mots d’hier, le fichier entre guillemets, à l’octet des fonctions d’hier', () => {
    for (const c of CAS) {
      const message = c.module(false)
      expect(message, c.essai).toMatch(/« essai-141-jeton141-[a-z]\.pdf »/)
      expect(message, c.essai).not.toMatch(/\bdu \d{2}\/\d{2}\/\d{4} \(/)
    }
    // Les fonctions d'hier, gardées : le même refus que sous leur nouveau nom, baissé.
    expect(refusDeLaGardeDesReglementsSelon(pieceE('a', '2026-02-20', 120), 'R-141-1', JOUR, JOUR, false))
      .toBe(refusDuReglement('essai-141-jeton141-a.pdf', 'R-141-1', JOUR, JOUR))
    const recu = { numero: 'R-141-3', recuCentimes: 12000, declareCentimes: 0, dejaCentimes: 1000, netCentimes: 12000, nombreDeTaux: 1 }
    expect(refusDeLaCitationPourLaPieceRecueSelon({ ...recu, piece: pieceE('q', '2026-02-12', 120) }, false))
      .toEqual(refusDeLaCitationPourLaPieceRecue({ ...recu, nomFichier: 'essai-141-jeton141-q.pdf' }))
  })
})

describe('le drapeau REFUS_SANS_NOM_DE_FICHIER_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre', () => {
    expect(REFUS_SANS_NOM_DE_FICHIER_EN_BASE).toBe(migrationRangee(NOM))
  })

  it('le chemin par défaut des trois fonctions de la jumelle est celui du drapeau', () => {
    const piece = pieceE('s', '2026-03-14', 60)
    const contexte = { factures: FACTURES, basculeDuDossier: true, pont: UNE }
    expect(refusDeLaValidationDUneVente(piece, { ...piece, statut: 'validee' }, contexte))
      .toEqual(refusDeLaValidationDUneVenteSelon(piece, { ...piece, statut: 'validee' }, contexte, REFUS_SANS_NOM_DE_FICHIER_EN_BASE))
    expect(refusDeLaModificationMarquee(piece, { statut: 'validee' }, contexte))
      .toEqual(refusDeLaModificationMarqueeSelon(piece, { statut: 'validee' }, contexte, REFUS_SANS_NOM_DE_FICHIER_EN_BASE))
    const exemplaire = { ...pieceE('g', '2026-03-14', 60), facture_id: 'f1411' }
    expect(refusDuLienDeLExemplaire(exemplaire, FACTURES)).toEqual(refusDuLienDeLExemplaireSelon(exemplaire, FACTURES, REFUS_SANS_NOM_DE_FICHIER_EN_BASE))
    // Levé, la modification marquée dit la pièce comme G3 : sa date et son montant, pas son fichier.
    expect(refusDeLaModificationMarqueeSelon(piece, { statut: 'validee' }, contexte, true)?.message)
      .toBe("La pièce du 14/03/2026 (60,00 €) est la facture F2026-1411 émise dans l'application, revenue comme pièce : désignez-la exemplaire de cette facture avant de la valider.")
  })
})
