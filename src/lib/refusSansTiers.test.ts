import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { formatMoney } from './format'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import { paiementsDesPieces } from './rattachement'
import { REFUS_SANS_TIERS_EN_BASE, refusReglementGroupe, refusReglementGroupeSelon, type PartReglement } from './reglementGroupe'
import type { LigneBancaire, Piece } from './types'

// LES DEUX REFUS DU VIREMENT GROUPÉ SANS LE TIERS DE LA PIÈCE (PATIENT-SQL-Q1 (A), la préparée n° 140 `refus_sans_tiers`, PAS
// APPLIQUÉE). Ce que la base fait, l'essai le joue sur une réplique (supabase/essais/refusSansTiers.sql) ; ici, le texte : le
// virement groupé est celui de la production à ses deux sélections du nom près, aucun tiers ni fichier n'y est plus lu, les
// empreintes se tiennent entre la migration, son retour et les essais qui la reconnaissent, le retour rend la fonction d'hier ; et
// l'écran, qui redit ces deux refus avant le clic, sous `REFUS_SANS_TIERS_EN_BASE` par les mots que l'essai attend de la base (au
// format de l'écran), baissé par ceux d'hier.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_tiers'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261226140100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansTiers.sql'), 'utf8')
/** Les essais de production qui jouent ces deux refus et suivent les mots que la base porte. */
const ESSAIS_QUI_LA_RECONNAISSENT = ['reglementGroupe', 'verrouDeLaPieceReglee']
  .map((n) => ({ nom: n, texte: readFileSync(resolve(RACINE, `supabase/essais/${n}.sql`), 'utf8') }))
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
const LE_VIREMENT = definitionsSql('regler_pieces_par_mouvement', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const CELUI_DU_RETOUR = definitionsSql('regler_pieces_par_mouvement', [{ chemin: 'retour', texte: RETOUR }])
const HIER = prosrc(definitionsSql('regler_pieces_par_mouvement', AVANT).at(-1)!.definition)
const NEUF = prosrc(LE_VIREMENT[0]?.definition ?? '')
/** Les deux sélections du nom et leurs refus : du commentaire qui les ouvre à la fin du second `if found`. */
const region = (corps: string) => {
  const debut = corps.indexOf('  -- Une pièce sans montant lu ne se règle pas en partie')
  const fin = corps.indexOf('  end if;\n', corps.indexOf('va dans le mauvais sens')) + '  end if;\n'.length
  return { debut, fin, texte: corps.slice(debut, fin) }
}

describe('le virement groupé sans le tiers de la pièce, en base (la préparée n° 140)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261226140000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LE_VIREMENT).toHaveLength(1)
    expect(CELUI_DU_RETOUR).toHaveLength(1)
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansTiers.sql'))).toBe(true)
  })

  it('le virement groupé est celui de la production à ses deux sélections du nom près', () => {
    const hier = region(HIER)
    const neuf = region(NEUF)
    expect(hier.debut).toBeGreaterThan(0)
    expect(neuf.debut).toBe(hier.debut)
    expect(NEUF.slice(0, neuf.debut) + NEUF.slice(neuf.fin)).toBe(HIER.slice(0, hier.debut) + HIER.slice(hier.fin))
    // Hier, les deux sélections lisaient le tiers et le fichier ; aujourd'hui, ni l'un ni l'autre, nulle part dans le corps.
    expect(sansCommentaires(hier.texte).match(/coalesce\(nullif\(regexp_replace\(trim\(p\.tiers\)/g)).toHaveLength(2)
    expect(sansCommentaires(NEUF)).not.toMatch(/\btiers\b|\bnom_fichier\b/)
    // La date de la pièce dans les deux, son montant TTC dans le second, à l'écriture des autres refus de la base.
    const code = sansCommentaires(neuf.texte)
    expect(code.match(/case when p\.date_piece is null then 'sans date' else 'du ' \|\| to_char\(p\.date_piece, 'DD\/MM\/YYYY'\) end/g))
      .toHaveLength(2)
    expect(code).toContain(`|| ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' into v_nom`)
    // Les deux refus, leurs codes et la fin de leurs phrases comme hier ; la pièce sans guillemets, le nom qu'elle remplace en avait.
    expect(code.match(/raise exception '[^']*(?:''[^']*)*', v_nom\s+using errcode = '22023';/g)).toEqual([
      `raise exception 'La pièce % n''a pas de montant lu : saisis-le avant de la régler avec d''autres.', v_nom
      using errcode = '22023';`,
      `raise exception 'La part de la pièce % va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.', v_nom
      using errcode = '22023';`,
    ])
    // Le nom de la migration dans le corps : les essais la reconnaissent ainsi ; hier ne le portait pas.
    expect(NEUF).toContain(NOM)
    expect(HIER).not.toContain(NOM)
    expect(LE_VIREMENT[0].definition).toMatch(/language plpgsql\s+security invoker\s+set search_path = public/)
  })

  it('la fonction que sa garde de tête suppose est, à l’empreinte de son corps, celle de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/to_regprocedure\('public\.(\w+)\(([^)]*)\)'\)\) is distinct from '([0-9a-f]{32})'/g)]
    expect(supposees.map((m) => m[1])).toEqual(['regler_pieces_par_mouvement'])
    expect(supposees[0][3]).toBe(md5(HIER))
  })

  it('l’empreinte du corps posé est celle que ses gardes, son retour et les essais qui la reconnaissent attendent', () => {
    const pose = md5(NEUF)
    // Deux fois dans la migration : « déjà en base » en tête, la garde de fin.
    expect(sansCommentaires(MIGRATION).split(`'${pose}'`)).toHaveLength(3)
    expect(RETOUR).toContain(`is distinct from '${pose}'`)
    expect(ESSAI).toContain(pose)
    expect(ESSAIS_QUI_LA_RECONNAISSENT.find((e) => e.nom === 'verrouDeLaPieceReglee')!.texte).toContain(pose)
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansTiers', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toContain(`and position('${NOM}' in p.prosrc) > 0`)
    }
  })

  it('le retour rend le virement groupé d’hier, sans rien retirer ; les deux se collent', () => {
    expect(md5(prosrc(CELUI_DU_RETOUR[0].definition))).toBe(md5(HIER))
    expect(prosrc(CELUI_DU_RETOUR[0].definition)).toBe(HIER)
    // Son empreinte en tête (« rien à défaire ») et dans la garde de fin.
    expect(sansCommentaires(RETOUR).split(`'${md5(HIER)}'`)).toHaveLength(3)
    for (const texte of [MIGRATION, RETOUR]) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le corps du virement groupé retire des lignes (`delete`) : la migration et son retour se collent, l'outil les retiendrait.
      expect(texte).toMatch(/\bdelete\b/)
      expect(texte).toContain('À COLLER')
      // Aucun échappement que les outils décoderaient (`\u` suivi de quatre chiffres) ; le `\s+` du corps d'hier reste tel quel.
      expect(texte).not.toMatch(/\\u[0-9a-f]{4}/i)
    }
  })
})

// ── L'écran ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// TYPÉS sans `as` : le compilateur confronte chaque champ au type, donc à la table.
function mouvement(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'g', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-15', libelle: 'LIBELLE FICTIF 140', libelle_brut: null, montant: -1100,
    statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
    ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-16T09:00:00Z', encaissements_de_factures: false, ...o,
  }
}

function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/essai-140.pdf',
    nom_fichier: 'essai-140.pdf', storage_hash: null, date_piece: '2026-02-20', tiers: 'TIERS FICTIF 140',
    montant_ht: null, montant_tva: null, montant_ttc: 1200, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null,
    type_piece: 'achat', statut: 'a_valider', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-02-21T09:00:00Z', updated_at: '2026-02-21T09:00:00Z', ...o,
  }
}

// Le jeu de l'essai, pièce pour pièce : le même tiers fictif partout, un fichier chacune.
const PIECES = [
  piece({ id: 'pa', nom_fichier: 'essai-140-a.pdf', tiers: '  TIERS   FICTIF 140 ' }),
  piece({ id: 'pb', nom_fichier: 'essai-140-b.pdf', date_piece: '2026-03-05', montant_ttc: null }),
  piece({ id: 'pc', nom_fichier: 'essai-140-c.pdf', date_piece: null, montant_ttc: null, tiers: null }),
  piece({ id: 'pd', nom_fichier: 'essai-140-d.pdf', date_piece: '2026-03-10', montant_ttc: -100 }),
  piece({ id: 'pe', nom_fichier: 'essai-140-e.pdf', date_piece: null, montant_ttc: 300, type_piece: 'vente', tiers: '   ' }),
  piece({ id: 'pf', nom_fichier: 'essai-140-f.pdf', date_piece: '2026-01-31', montant_ttc: 1234567.89 }),
]
const part = (piece_id: string, montant: number): PartReglement => ({ piece_id, montant })
const refusSelon = (parts: PartReglement[], sansTiers: boolean) =>
  refusReglementGroupeSelon(mouvement(), parts, PIECES, new Map(), sansTiers)

// Chaque cas de l'essai : ses parts, et le refus que l'essai attend de la base, EN TOUTES LETTRES (celui que le banc confronte
// à la base) ; puis ce que l'écran disait hier pour les mêmes parts.
const CAS: { essai: string; parts: PartReglement[]; base: string; hier: string }[] = [
  { essai: 'RT-B1', parts: [part('pa', -1000), part('pb', -100)],
    base: 'La pièce du 05/03/2026 n\'a pas de montant lu : saisis-le avant de la régler avec d\'autres.',
    hier: 'La pièce « TIERS FICTIF 140 » n’a pas de montant lu : saisis-le avant de la régler avec d’autres.' },
  { essai: 'RT-B2', parts: [part('pa', -1000), part('pc', -100)],
    base: 'La pièce sans date n\'a pas de montant lu : saisis-le avant de la régler avec d\'autres.',
    hier: 'La pièce « essai-140-c.pdf » n’a pas de montant lu : saisis-le avant de la régler avec d’autres.' },
  { essai: 'RT-B3a', parts: [part('pc', -100), part('pb', -1000)],
    base: 'La pièce sans date n\'a pas de montant lu : saisis-le avant de la régler avec d\'autres.',
    hier: 'La pièce « essai-140-c.pdf » n’a pas de montant lu : saisis-le avant de la régler avec d’autres.' },
  { essai: 'RT-C1', parts: [part('pa', -1000), part('pd', -100)],
    base: 'La part de la pièce du 10/03/2026 (−100,00 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l\'inverse.',
    hier: 'La part de la pièce « TIERS FICTIF 140 » va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l’inverse.' },
  { essai: 'RT-C2', parts: [part('pa', -1000), part('pe', -100)],
    base: 'La part de la pièce sans date (300,00 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l\'inverse.',
    hier: 'La part de la pièce « essai-140-e.pdf » va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l’inverse.' },
  { essai: 'RT-C3', parts: [part('pa', -1200), part('pf', 100)],
    base: 'La part de la pièce du 31/01/2026 (1234567,89 €) va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l\'inverse.',
    hier: 'La part de la pièce « TIERS FICTIF 140 » va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l’inverse.' },
]

describe('l’écran redit les deux refus du virement groupé (REFUS_SANS_TIERS_EN_BASE)', () => {
  it('le drapeau suit l’export : levé le jour où la préparée y entre', () => {
    expect(REFUS_SANS_TIERS_EN_BASE).toBe(migrationRangee(NOM))
  })

  it('le chemin par défaut est celui du drapeau', () => {
    for (const c of CAS) {
      expect(refusReglementGroupe(mouvement(), c.parts, PIECES, new Map()), c.essai).toBe(refusSelon(c.parts, REFUS_SANS_TIERS_EN_BASE))
    }
  })

  it('baissé, les mots d’hier à l’octet : le tiers de la pièce, les blancs réduits, sinon son fichier', () => {
    for (const c of CAS) expect(refusSelon(c.parts, false), c.essai).toBe(c.hier)
  })

  it('levé, les mots que l’essai attend de la base, au format de l’écran, sans le tiers ni le fichier', () => {
    for (const c of CAS) {
      // Le refus attendu est bien celui que l'essai écrit, sous son nom de cas.
      const ligne = ESSAI.split('\n').findIndex((l) => l.includes(`'${c.essai}. `))
      expect(ligne, c.essai).toBeGreaterThan(0)
      expect(ESSAI.split('\n').slice(ligne, ligne + 3).join('\n'), c.essai).toContain(`'22023 ${c.base.replace(/'/g, '\'\'')}'`)
      // L'écran : les mots de la base, ses montants au format de l'application (`messageErreur` les y met), l'apostrophe de l'écran.
      const ecran = refusSelon(c.parts, true)
      expect(ecran, c.essai).toBe(montantsAuFormatDeLApplication(c.base).replace(/'/g, '’'))
      expect(ecran, c.essai).not.toMatch(/TIERS|FICTIF|essai-140/)
    }
  })

  it('le refus que l’écran seul oppose garde le nom de la pièce : il ne quitte pas le navigateur du cabinet', () => {
    // Un acompte de 300 € a déjà payé PA : une part de 1 000 € dépasse son reste, dans les deux états, aux mots d'hier.
    const acompte = paiementsDesPieces([mouvement({ id: 'acompte', piece_id: 'pa', statut: 'rapprochee', montant: -300 })], [], [], [])
    for (const sansTiers of [false, true]) {
      expect(refusReglementGroupeSelon(mouvement(), [part('pa', -1000), part('pd', 100), part('pg', -200)],
        [...PIECES, piece({ id: 'pg', montant_ttc: 200 })], acompte, sansTiers))
        .toBe(`La part de la pièce « TIERS FICTIF 140 » dépasse ce qu’il en reste à régler (${formatMoney(900)}) : une pièce ne se paie pas deux fois.`)
      // Et rien d'autre ne change : la facture et son avoir déduit passent.
      expect(refusReglementGroupeSelon(mouvement(), [part('pa', -1200), part('pd', 100)], PIECES, new Map(), sansTiers)).toBeNull()
    }
  })
})
